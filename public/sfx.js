// 소리: 파일 없이 웹 오디오로 만듦. 브라우저 규칙 때문에 화면을 한 번 눌러야 켜짐 (폰 · 큰 화면이 같이 씀)
//  const s = makeSfx();  s.unlock() 화면을 누를 때마다 불러도 됨 · s.mute(true) · s.muted() · s.ready()
//  s.sneeze()                          바로 앞에서 나는 소리
//  s.from(크기 0~1, 왼오른쪽 -1~1, 가림 0~1).sneeze()   멀리서 나는 소리. 작을수록 먹먹해지고, 가림(벽 뒤)이 크면 더 먹먹함
//  어떤 일이 있어도 오류를 밖으로 던지지 않음. 소리 하나하나는 끝나면 저절로 치워짐
//  시험용: makeSfx({ ctx: OfflineAudioContext })
const VOL = 0.75;          // 전체 크기
const GAP = { step: 0.05, drag: 0.1, tick: 0.04, sneeze: 0.12, wrong: 0.08, poke: 0.05 }; // 멀리서 나는 같은 소리가 이보다 촘촘하면 건너뜀 (느린 폰)
// 휘파람 가락 [음(Hz), 시작(초), 길이(초)] 여럿 중 하나
const TUNES = [
  [[1175, 0, 0.16], [1568, 0.19, 0.3], [1319, 0.54, 0.13], [1175, 0.7, 0.4]],
  [[1047, 0, 0.13], [1319, 0.15, 0.13], [1568, 0.3, 0.26], [1319, 0.6, 0.12], [1568, 0.75, 0.38]],
  [[1568, 0, 0.2], [1319, 0.24, 0.12], [1319, 0.4, 0.12], [1760, 0.56, 0.42]],
];
// 재채기 목소리: 목소리 높이(Hz) · 입 크기(울림 배) · '에'를 몇 번 · 터지는 세기
const NOSES = [{ f: 330, m: 1.16, ah: 1, k: 1 }, { f: 235, m: 1, ah: 2, k: 1 }, { f: 430, m: 1.3, ah: 2, k: 0.85 }, { f: 185, m: 0.9, ah: 1, k: 1.1 }];

export function makeSfx(opt = {}) {
  let ac = null, master = null, white = null, muted = false, kick = false; const lastAt = {};
  // 아이폰 · 아이패드: 다른 앱이나 전화에 다녀오면 켜져 있다고 하면서 소리만 안 나는 일이 있음 → 돌아온 뒤 처음 누를 때 껐다 켬 (카트와 같은 방식)
  if (!opt.ctx && (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1))) document.addEventListener('visibilitychange', () => { if (!document.hidden) kick = true; });
  function init() {
    if (ac) return ac;
    const AC = window.AudioContext || window.webkitAudioContext; if (!opt.ctx && !AC) return null;
    try { if (!opt.ctx && navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* 아이폰 무음 스위치가 켜져 있어도 들리게 (되는 iOS에서만) */ }
    const c = opt.ctx || new AC();
    const g = c.createGain(), lim = c.createDynamicsCompressor(); g.gain.value = muted ? 0 : VOL; // 여러 소리가 겹쳐도 찢어지지 않게 눌러 줌
    lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.16; g.connect(lim); lim.connect(c.destination);
    const n = Math.floor(c.sampleRate * 1.5), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; // 기기의 샘플레이트 그대로 (사파리)
    ac = c; master = g; white = b; return ac;
  }
  const ready = () => !!ac && !!master && !muted && (!!opt.ctx || ac.state === 'running');

  // 소리 하나가 나가는 길: 크기 → (먹먹하게) → 왼오른쪽 → 전체
  function out(o, vol) {
    const g = ac.createGain(); g.gain.value = vol * o.k; let e = g;
    if (o.cut < 15000) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.cut; f.Q.value = 0.3; e.connect(f); e = f; }
    if (o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = o.pan; e.connect(p); e = p; }
    e.connect(master); return g;
  }
  // 크기 곡선: 0 → a초 만에 peak → 이어지다가 → 끝에서 0
  function env(p, t, a, peak, dur, hold = 0) { p.setValueAtTime(0.0001, t); p.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); if (hold) p.setValueAtTime(Math.max(0.0002, peak), t + a + hold); p.exponentialRampToValueAtTime(0.0001, t + Math.max(a + hold + 0.01, dur)); }
  function tone(dst, type, f0, f1, at, dur, vol, a = 0.005, hold = 0) {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g.gain, t, a, vol, dur, hold); o.connect(g); g.connect(dst); o.start(t); o.stop(t + dur + 0.03); return o;
  }
  function noise(dst, type, f0, f1, q, at, dur, vol, a = 0.003, hold = 0) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime + at; s.buffer = white; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g.gain, t, a, vol, dur, hold); s.connect(f); f.connect(g); g.connect(dst); s.start(t, Math.random() * 1.2); s.stop(t + dur + 0.03);
  }
  // 사람 목소리 한 마디: 톱니파 + 숨소리를 입 모양(울림 셋)에 통과시킴. pts = [[초, 높이, F1, F2, 크기], …]
  function voice(dst, at, pts, breath, vol) {
    const t = ac.currentTime + at, end = pts[pts.length - 1][0], o = ac.createOscillator(), n = ac.createBufferSource(), ng = ac.createGain(), mixIn = ac.createGain(), sum = ac.createGain();
    o.type = 'sawtooth'; n.buffer = white; n.loop = true; ng.gain.value = breath; o.connect(mixIn); n.connect(ng); ng.connect(mixIn);
    const f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), f3 = ac.createBiquadFilter(), g2 = ac.createGain(), g3 = ac.createGain();
    for (const [f, q] of [[f1, 5], [f2, 9], [f3, 9]]) { f.type = 'bandpass'; f.Q.value = q; mixIn.connect(f); } g2.gain.value = 0.8; g3.gain.value = 0.35; f1.connect(sum); f2.connect(g2); g2.connect(sum); f3.connect(g3); g3.connect(sum); sum.connect(dst);
    f3.frequency.value = Math.min(3600, ac.sampleRate * 0.4);
    pts.forEach(([s, hz, a, b, v], i) => { const T = t + s, L = Math.max(0.0001, v * vol); if (!i) { o.frequency.setValueAtTime(hz, T); f1.frequency.setValueAtTime(a, T); f2.frequency.setValueAtTime(b, T); sum.gain.setValueAtTime(L, T); } else { o.frequency.exponentialRampToValueAtTime(hz, T); f1.frequency.linearRampToValueAtTime(a, T); f2.frequency.linearRampToValueAtTime(b, T); sum.gain.exponentialRampToValueAtTime(L, T); } });
    o.start(t); n.start(t, Math.random()); o.stop(t + end + 0.02); n.stop(t + end + 0.02);
  }
  const arp = (d, type, list, gap, dur, vol, at = 0) => list.forEach((f, i) => tone(d, type, f, f, at + i * gap, i === list.length - 1 ? dur * 2.4 : dur, vol));
  // 휘파람 한 음: 살짝 아래에서 밀어 올리고, 떨림과 바람 소리를 섞음
  function blow(d, f, at, dur, vol) {
    const o = ac.createOscillator(), v = ac.createOscillator(), vg = ac.createGain(), g = ac.createGain(), t = ac.currentTime + at;
    o.type = 'sine'; o.frequency.setValueAtTime(f * 0.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.045); if (dur > 0.25) o.frequency.exponentialRampToValueAtTime(f * 0.94, t + dur); v.frequency.value = 6.5; vg.gain.value = f * 0.011; v.connect(vg); vg.connect(o.frequency);
    env(g.gain, t, 0.025, vol, dur + 0.05, dur * 0.55); o.connect(g); g.connect(d); o.start(t); v.start(t); o.stop(t + dur + 0.08); v.stop(t + dur + 0.08);
    noise(d, 'bandpass', f, f, 14, at, dur, vol * 0.5, 0.02, dur * 0.5);
  }

  // ---------- 소리들 ----------
  // o = 어디서 나는 소리인지 { k 크기, pan, cut 먹먹함 }
  const S = {
    // 발소리. floor: 'wood' 실내 마루 · 'stone' 돌바닥(기본) · 'grass' 풀밭
    step(o, run, floor) {
      const d = out(o, run ? 0.9 : 0.5), r = 0.9 + Math.random() * 0.2;
      if (floor === 'wood') { tone(d, 'sine', 190 * r, 84, 0, 0.12, 0.62, 0.002, 0.012); noise(d, 'bandpass', 950 * r, 380, 1.2, 0, 0.09, 1.1, 0.002, 0.008); }
      else if (floor === 'grass') noise(d, 'bandpass', 2300 * r, 1100, 0.7, 0, 0.13, 0.75, 0.014, 0.02);
      else { noise(d, 'lowpass', 1500 * r, 420, 0.8, 0, 0.1, 1.5, 0.002, 0.01); noise(d, 'highpass', 3000, 0, 0.6, 0.004, 0.035, 0.3, 0.002, 0.004); }
    },
    // 에… 에-취!
    sneeze(o, kind) {
      const v = NOSES[kind >= 0 ? kind % NOSES.length : Math.floor(Math.random() * NOSES.length)], d = out(o, 0.95), j = 0.95 + Math.random() * 0.1, f = v.f * j, m = v.m; let t = 0;
      for (let i = 0; i < v.ah; i++) { const last = i === v.ah - 1, L = last ? 0.3 : 0.17; voice(d, t, [[0, f * 0.86, 480 * m, 1850 * m, 0.001], [0.05, f * 0.92, 520 * m, 1900 * m, 0.5], [L * 0.75, f * (last ? 1.42 : 1.16), 600 * m, 2050 * m, last ? 0.85 : 0.6], [L, f * (last ? 1.5 : 1.18), 560 * m, 2050 * m, 0.001]], 0.22, 0.95); t += L + (last ? 0.055 : 0.09); }
      // '취': ㅊ 파열음 → 바람 → 짧게 떨어지는 '위'
      noise(d, 'highpass', 2600, 4200, 0.7, t, 0.12, 0.85 * v.k, 0.003, 0.02); noise(d, 'bandpass', 3400 * m, 1500, 1.1, t + 0.01, 0.34, 0.8 * v.k, 0.006, 0.03); noise(d, 'lowpass', 700, 160, 0.8, t, 0.12, 0.6 * v.k, 0.003);
      voice(d, t + 0.045, [[0, f * 1.75, 330 * m, 1500 * m, 0.001], [0.025, f * 1.8, 330 * m, 2000 * m, 1], [0.1, f * 1.3, 310 * m, 2150 * m, 0.7], [0.27, f * 0.62, 290 * m, 1900 * m, 0.001]], 0.5, 1.25 * v.k);
      return t + 0.4;
    },
    // 재채기 3초 전, 그 사람에게만: 코가 간질간질
    tickle(o) { const d = out(o, 0.85); for (let i = 0; i < 3; i++) { noise(d, 'bandpass', 2100, 3300, 2.5, i * 0.17, 0.12, 0.34, 0.05); tone(d, 'triangle', 700 + i * 130, 860 + i * 150, i * 0.17, 0.11, 0.24, 0.02); } },
    whistle(o, kind) { const T = TUNES[kind >= 0 ? kind % TUNES.length : Math.floor(Math.random() * TUNES.length)], d = out(o, 0.62); for (const [f, at, L] of T) blow(d, f, at, L, 0.55); },
    // 허공 찌르기
    poke(o) { const d = out(o, 0.85); noise(d, 'bandpass', 900, 2600, 1.4, 0, 0.17, 0.85, 0.035, 0.03); tone(d, 'sine', 420, 250, 0.02, 0.14, 0.36, 0.01, 0.02); },
    // 땡! 진짜 물건이었음
    wrong(o) { const d = out(o, 0.6); for (const at of [0, 0.2]) { const L = at ? 0.42 : 0.15; tone(d, 'square', 175, 168, at, L, 0.3, 0.004, L * 0.6); tone(d, 'sawtooth', 131, 124, at, L, 0.34, 0.004, L * 0.6); tone(d, 'sine', 88, 82, at, L, 0.4, 0.004, L * 0.5); } },
    // 찾았다! (술래 쪽)
    found(o) { const d = out(o, 0.6); noise(d, 'highpass', 4200, 0, 0.6, 0, 0.1, 0.22); arp(d, 'square', [659, 784, 988, 1319], 0.085, 0.13, 0.2); arp(d, 'triangle', [330, 392, 494, 659], 0.085, 0.16, 0.42); for (const f of [1319, 1661, 1976]) tone(d, 'triangle', f, f, 0.34, 0.6, 0.14, 0.01, 0.1); },
    // 들켰다! (숨은 쪽): 삑 놀라고 뿅뿅 떨어짐
    caught(o) { const d = out(o, 0.6); tone(d, 'triangle', 520, 1500, 0, 0.12, 0.5, 0.004, 0.05); [880, 698, 554, 415].forEach((f, i) => tone(d, 'square', f, f * 0.94, 0.16 + i * 0.11, 0.12, 0.2)); tone(d, 'sine', 330, 90, 0.6, 0.42, 0.5, 0.01, 0.05); },
    // 펑! 물건으로 변신
    morph(o) { const d = out(o, 1); noise(d, 'lowpass', 2600, 300, 0.8, 0, 0.3, 0.62, 0.006, 0.02); tone(d, 'sine', 190, 60, 0, 0.18, 0.55, 0.003); arp(d, 'triangle', [784, 1047, 1319, 1760], 0.045, 0.1, 0.26, 0.05); },
    unmorph(o) { const d = out(o, 0.95); noise(d, 'bandpass', 700, 2400, 0.9, 0, 0.22, 0.5, 0.02); arp(d, 'triangle', [1319, 988, 740], 0.05, 0.1, 0.28); tone(d, 'sine', 150, 260, 0.02, 0.14, 0.4, 0.006); },
    // 물건인 채로 움직일 때: 드르륵 (움직이는 동안 0.25초쯤마다)
    drag(o) { const d = out(o, 0.75), r = 0.85 + Math.random() * 0.3; noise(d, 'bandpass', 420 * r, 330 * r, 1.6, 0, 0.3, 0.75, 0.07, 0.09); noise(d, 'bandpass', 1500 * r, 1150 * r, 3, 0.02, 0.24, 0.24, 0.06, 0.06); for (let i = 0; i < 3; i++) tone(d, 'triangle', 92 * r, 74 * r, 0.03 + i * 0.075 + Math.random() * 0.02, 0.05, 0.22, 0.006); },
    // 두근. k: 술래가 얼마나 가까운지 0~1
    heart(o, k = 0.5) { k = Math.max(0, Math.min(1, +k || 0)); const d = out(o, 0.5 + 0.5 * k), g = 0.2 - 0.05 * k; tone(d, 'sine', 78, 46, 0, 0.15, 0.95, 0.006); tone(d, 'triangle', 118, 60, 0, 0.08, 0.34, 0.004); tone(d, 'sine', 68, 42, g, 0.14, 0.7, 0.006); tone(d, 'triangle', 102, 54, g, 0.07, 0.24, 0.004); },
    // 세는 소리 (숨는 시간 · 마지막 몇 초)
    tick(o) { const d = out(o, 0.62); tone(d, 'triangle', 988, 940, 0, 0.13, 0.6, 0.002, 0.03); noise(d, 'highpass', 5000, 0, 0.7, 0, 0.025, 0.2, 0.001, 0.004); },
    // 찾는다~! (찾기 시작)
    go(o) { const d = out(o, 0.62); blow(d, 2350, 0, 0.12, 0.34); blow(d, 2350, 0.17, 0.42, 0.4); [392, 523, 659, 784].forEach((f) => tone(d, 'square', f, f, 0.18, 0.5, 0.09, 0.01, 0.2)); tone(d, 'sine', 131, 98, 0.18, 0.4, 0.5, 0.005, 0.1); },
    // 마지막 30초
    last(o) { const d = out(o, 0.55); for (let i = 0; i < 4; i++) { const f = i % 2 ? 740 : 988; tone(d, 'square', f, f, i * 0.19, 0.17, 0.2, 0.005, 0.09); tone(d, 'triangle', f / 2, f / 2, i * 0.19, 0.17, 0.4, 0.005, 0.09); } tone(d, 'sine', 98, 60, 0.76, 0.5, 0.6, 0.008, 0.08); },
    // 이제 술래: 어질어질 → 두둥
    turn(o) { const d = out(o, 0.6); for (let i = 0; i < 4; i++) tone(d, 'triangle', 620 + (i % 2) * 190, 560 + (i % 2) * 170, i * 0.1, 0.11, 0.26, 0.012); tone(d, 'sawtooth', 147, 147, 0.44, 0.13, 0.26, 0.006, 0.05); tone(d, 'sawtooth', 220, 220, 0.6, 0.45, 0.26, 0.006, 0.15); tone(d, 'sine', 73, 73, 0.44, 0.6, 0.55, 0.006, 0.2); },
    win(o) { const d = out(o, 0.62); [[523, 0, 0.13], [523, 0.14, 0.13], [659, 0.28, 0.13], [784, 0.42, 0.24], [659, 0.68, 0.13], [784, 0.82, 0.15], [1047, 0.98, 0.95]].forEach(([f, at, L]) => { tone(d, 'triangle', f, f, at, L + 0.06, 0.46, 0.006, L * 0.4); tone(d, 'square', f, f, at, L, 0.12, 0.006, L * 0.4); }); for (const f of [659, 784, 1319]) tone(d, 'triangle', f, f, 0.98, 1.0, 0.16, 0.02, 0.3); tone(d, 'sine', 131, 131, 0.98, 0.9, 0.4, 0.01, 0.2); },
    lose(o) { const d = out(o, 0.55); [494, 466, 440].forEach((f, i) => { tone(d, 'triangle', f, f * 0.985, i * 0.24, 0.22, 0.46, 0.01, 0.1); tone(d, 'square', f / 2, f / 2, i * 0.24, 0.2, 0.09, 0.01, 0.08); }); const w = tone(d, 'triangle', 392, 349, 0.72, 0.85, 0.5, 0.012, 0.3), v = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + 0.72; v.frequency.value = 5.5; g.gain.value = 13; v.connect(g); g.connect(w.frequency); v.start(t); v.stop(t + 0.9); },
    ui(o) { const d = out(o, 0.5); tone(d, 'triangle', 620, 880, 0, 0.1, 0.5, 0.003, 0.025); },
  };

  // 소리 묶음 하나: 크기 · 왼오른쪽 · 먹먹함을 기억함. from()은 이걸 새로 하나 만들어 줌
  function Set(k, pan, cut, near) { this.k = k; this.pan = pan; this.cut = cut; this.near = near; }
  for (const n in S) Set.prototype[n] = function (a, b) {
    try {
      if (!ready() || this.k < 0.004) return;
      if (!this.near && GAP[n]) { const t = ac.currentTime; if (lastAt[n] !== undefined && t - lastAt[n] < GAP[n]) return; lastAt[n] = t; }
      S[n](this, a, b);
    } catch { /* 소리 때문에 게임이 멈추면 안 됨 */ }
  };
  const num = (v, a, b, d) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : d), here = new Set(1, 0, 20000, true);
  const api = {
    unlock() {
      try {
        if (!init() || opt.ctx || (ac.state === 'running' && !kick)) return;
        const on = () => { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); };
        if (ac.state === 'running') { kick = false; ac.suspend().then(on, on); return; }
        kick = false; on();
        const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, ac.sampleRate); s.connect(ac.destination); s.start(0); // 옛 아이폰: 누른 순간에 뭐라도 내야 켜짐
      } catch { /* 소리가 안 되는 기기 */ }
    },
    mute(b) { muted = !!b; try { if (master) master.gain.setTargetAtTime(muted ? 0 : VOL, ac.currentTime, 0.02); } catch { /* 무시 */ } },
    muted: () => muted, ready,
    from(gain, pan, wall) {
      const k = num(gain, 0, 1, 1), w = num(wall, 0, 1, 0);
      return new Set(k * (1 - w * 0.35), num(pan, -1, 1, 0), k > 0.97 && !w ? 20000 : (1300 + 13000 * Math.pow(k, 0.8)) * Math.pow(0.12, w), false); // 멀수록 · 벽 뒤일수록 높은 소리가 깎임
    },
  };
  for (const n in S) api[n] = here[n].bind(here);
  return api;
}
