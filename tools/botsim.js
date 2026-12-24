// 봇끼리만 여러 판을 빠르게 돌려 보는 시험 (화면 없이 계산만). 몇 명이나 안 들키는지, 술래와 숨는 사람의 점수가 비슷한지 숫자로 봐요.
//   node tools/botsim.js                     → 8명 보통 봇으로 30판
//   node tools/botsim.js 60 4                → 4명으로 60판 (건물 한 채)
//   node tools/botsim.js 60 8 hard           → 모두 어려움 봇 (easy · normal · hard · mix)
//   node tools/botsim.js 60 8 normal dasan   → 구역 고르기 (auto · half · all · dasan · chungmu)
//   node tools/botsim.js 60 8 normal auto nomorph → 변신 없이
//   node tools/botsim.js test                → 판정 · 점수 · 나가기 · 늦게 오기 … 가 맞는지 검사
'use strict';
const fs = require('fs'), path = require('path'), S = require('../sim.js'), { R, P, H } = S;
const map = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'map.json'), 'utf8'));
// 이 프로그램이 실제로 계산한 시간. 4ms씩 뛰어 세므로, 시계로 잰 시간과 (이것 + 4ms) 중 작은 쪽을 씀 → 컴퓨터가 다른 일로 바빠서 멈춘 것은 빼고 셈. 첫 판은 몸풀기라 안 잼
const cpu = () => { const c = process.threadCpuUsage ? process.threadCpuUsage() : process.cpuUsage(); return (c.user + c.system) / 1000; };
if (process.argv[2] === 'test') test(); else sim();

function sim() {
  const rounds = Math.max(1, Number(process.argv[2]) || 30), n = Math.max(2, Math.min(8, Number(process.argv[3]) || 8)), level = process.argv[4] || 'normal', zone = process.argv[5] || 'auto', ORDER = ['easy', 'normal', 'hard'];
  const w = S.createWorld(map); w.rnd = R.rng(Number(process.env.SEED) || 7); Object.assign(w.set, { rounds, zone, morph: !process.argv.includes('nomorph') }); if (process.env.SEEKERS) w.set.seekers = Number(process.env.SEEKERS);
  for (let i = 0; i < n; i++) S.add(w, i + 1, { bot: level === 'mix' ? ORDER[i % 3] : level });
  S.startMatch(w);
  const c = { hid: 0, live: 0, t: 0, found: 0, wrong: 0, poke: 0, sneeze: 0, whistle: 0, morph: 0, all: 0, firstPts: 0, firstN: 0, hidePts: 0, byFirst: 0, byTurned: 0, as: 0, asLive: 0, body: 0, bodyLive: 0 }, by = {}, when = new Array(10).fill(0); let steps = 0, sum = 0, max = 0, slow = 0, drawMax = 0; const real = performance.now(), cost = [];
  while (w.mode !== 'over') {
    const on = w.mode === 'hide' || w.mode === 'seek', t = performance.now(), u = cpu(); S.step(w); const d = Math.min(performance.now() - t, cpu() - u + 4); if (on && (w.round > 1 || rounds === 1) && (w.mode === 'hide' || w.mode === 'seek')) { steps++; sum += d; if (d > max) max = d; if (d > 12) slow++; if (cost.length < 4e6) cost.push(d); } else if (w.mode === 'reveal' && d > drawMax) drawMax = d;
    for (const e of w.ev) {
      if (e.k === 'wrong') c.wrong++; else if (e.k === 'poke') c.poke++; else if (e.k === 'morph') c.morph++; else if (e.k === 'noise') c[e.kind]++;
      if (e.k === 'found') { const f = S.get(w, e.by); if (f && f.first) c.byFirst++; else c.byTurned++; }
      if (e.k === 'end') {
        if (e.why === 'all') c.all++;
        for (const s of e.spots) { c.hid++; if (s.alive) c.live++; else { c.found++; c.t += s.t; when[Math.min(9, Math.floor(s.t / w.len * 10))]++; } if (s.as >= 0) { c.as++; if (s.alive) c.asLive++; } else { c.body++; if (s.alive) c.bodyLive++; } }
        for (const f of w.list) { const L = by[f.bot.level] = by[f.bot.level] || { hid: 0, live: 0, pts: 0, n: 0, finds: 0 }; L.n++; L.pts += f.gain; if (f.hid) { L.hid++; if (f.alive) L.live++; } if (f.first) { c.firstPts += f.gain; c.firstN++; } else c.hidePts += f.gain; }
      }
    }
    w.ev.length = 0;
  }
  const pct = (v) => Math.round(v * 100) + '%', f1 = (v) => v.toFixed(1), st = w.list.reduce((a, f) => ({ stuck: a.stuck + f.bot.stat.stuck, jump: a.jump + f.bot.stat.jump, walk: a.walk + f.bot.stat.walk }), { stuck: 0, jump: 0, walk: 0 }), hN = c.hid;
  cost.sort((a, b) => a - b);
  console.log(`${n}명 × ${rounds}판, ${level} 봇, 구역 ${zone}, 찾는 시간 ${w.len}초 (${f1((performance.now() - real) / 1000)}초 걸림)`);
  console.log(`끝까지 안 들킴 ${pct(c.live / c.hid)} (변신 ${pct(c.asLive / (c.as || 1))} · 맨몸 ${pct(c.bodyLive / (c.body || 1))}, 변신한 채로 끝난 비율 ${pct(c.as / c.hid)}), 모두 찾은 판 ${pct(c.all / rounds)}`);
  console.log(`찾힌 때 평균 ${f1(c.t / (c.found || 1))}초, 찾는 시간 10칸으로 나눠 ${when.join(' ')}`);
  console.log(`처음 술래 한 명이 한 판에 ${f1(c.byFirst / c.firstN)}명 찾음 (잡혀서 술래가 된 사람이 찾은 것 ${pct(c.byTurned / (c.found || 1))}), 땡 한 판에 ${f1(c.wrong / rounds)}번, 헛손질 ${f1(c.poke / rounds)}번`);
  console.log(`한 판 점수: 처음 술래 ${f1(c.firstPts / c.firstN)}점, 숨은 사람 ${f1(c.hidePts / hN)}점 (술래/숨은 사람 ${f1(c.firstPts / c.firstN / (c.hidePts / hN) * 100)}%)`);
  console.log(`한 판에 재채기 ${f1(c.sneeze / rounds)} · 휘파람 ${f1(c.whistle / rounds)} · 변신 ${f1(c.morph / rounds)}번. 끼어서 길을 다시 찾음 ${f1(st.stuck / rounds)}번 (1km에 ${f1(st.stuck / st.walk * 1000)}번), 자리를 옮겨 줌 ${st.jump}번`);
  console.log(`계산: 한 칸 평균 ${(sum / steps).toFixed(3)}ms, 99.9% ${cost[Math.floor(cost.length * 0.999)].toFixed(2)}ms, 최대 ${max.toFixed(2)}ms, 12ms 넘은 칸 ${slow} / ${steps}. 물건 고르기(숨은 자리를 보는 동안) 최대 ${drawMax.toFixed(0)}ms`);
  const how = {}; for (const f of w.list) for (const k in f.bot.stat.how) how[k] = (how[k] || 0) + f.bot.stat.how[k]; console.log('어떻게 찾았나: ' + Object.entries(how).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v / (c.found || 1))}`).join(', '));
  if (level === 'mix') for (const k of ORDER) { const L = by[k]; if (L) console.log(`${k}: 안 들킴 ${pct(L.live / (L.hid || 1))}, 한 판 평균 ${f1(L.pts / L.n)}점`); }
}

// ---------- 검사 ----------
function test() {
  let bad = 0, n = 0; const ok = (c, name, more) => { n++; if (!c) { bad++; console.log('  ✗ ' + name + (more === undefined ? '' : ' → ' + JSON.stringify(more))); } };
  const part = (name, fn) => { const b = bad, t = performance.now(); fn(); console.log(`${bad === b ? '✓' : '✗'} ${name} (${Math.round(performance.now() - t)}ms)`); };
  const base = S.createWorld(map), fresh = (people, bots, set) => { // 새 세상 (길 찾기 지도는 다시 만들지 않음)
    const w = base; for (const f of w.list.slice()) S.remove(w, f.id); S.toLobby(w); w.rnd = R.rng(11); w.half = null; w.set = Object.assign({ rounds: 3, hide: 5, seek: 60, seekers: 1, zone: 'all', morph: true }, set); let id = 1;
    for (let i = 0; i < people; i++) S.add(w, id++); for (let i = 0; i < bots; i++) S.add(w, id++, { bot: 'normal' }); for (const f of w.list) f.firsts = 0; w.ev.length = 0; return w;
  };
  const run = (w, sec, each) => { for (let i = 0; i < sec * 60; i++) { S.step(w); if (each) each(); } }, evs = (w, k) => w.ev.filter((e) => e.k === k);
  const until = (w, mode, lim = 400) => { for (let i = 0; i < lim * 60 && w.mode !== mode; i++) { alive(w); S.step(w); } return w.mode === mode; };
  const alive = (w) => { for (const f of w.list) if (!f.bot) f.heard = w.now; }; // 폰이 살아 있다고만 알림
  const put = (w, f, x, y, z) => { f.x = x; f.y = y; f.z = z; f.at = w.now; f.hist.length = 0; f.hist.push({ t: w.now, id: f.id, x, y, z, as: f.as, sit: f.sit }); };
  const tag = (w, f, o, more) => S.tag(w, f, Object.assign({ s: f.s, T: w.now, x: f.x, y: f.y, z: f.z, yaw: Math.atan2(o.x - f.x, o.z - f.z), pitch: 0, id: o.id, see: [o.id, 0] }, more), w.now);
  const first = (w) => w.list.find((f) => f.first), hid = (w) => w.list.filter((f) => f.role === 'hide');
  const seekNow = (w) => { S.startMatch(w); until(w, 'seek'); for (const f of w.list) if (f.role === 'hide') { f.noiseAt = 1e12; } w.ev.length = 0; };
  const YARD = [0, 0, 7]; // 쉼터 가운데 (둘레가 트임)

  part('판 진행 · 구역 · 술래 차례', () => {
    let w = fresh(1, 0); ok(!S.startMatch(w), '혼자서는 시작 안 됨'); ok(w.mode === 'lobby', '그대로 대기실');
    w = fresh(0, 4, { rounds: 4, zone: 'auto', seekers: 0, hide: 5, seek: 60 }); S.startMatch(w); const zones = [], who = {};
    for (let r = 1; r <= 4; r++) {
      ok(w.mode === 'hide' && w.round === r && w.dur === 5, '숨기 단계', [w.mode, w.round, w.dur]); zones.push(w.zone); const s = w.list.filter((f) => f.first); ok(s.length === 1 && s[0].role === 'seek', '술래 한 명'); who[s[0].id] = (who[s[0].id] || 0) + 1;
      ok(w.props.length > 50 && w.props.every((p) => p.x > w.W.x0 && p.x < w.W.x1), '물건이 구역 안', w.props.length);
      ok(w.list.every((f) => Math.abs(f.x) < 7.5 && f.z > 3 && f.z < 19 && !R.bodyHit(w.W, f.x, f.z, 0, 0.39) && !R.propHit(w.W, f.x, f.z, 0, 0.35)), '쉼터에서 시작'); let near = 99; for (const a of w.list) for (const b of w.list) if (a !== b) near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z)); ok(near > 1.2, '서로 떨어져서 시작', near);
      const sx = s[0].x; run(w, 4.9); ok(s[0].x === sx, '술래는 숨는 동안 못 움직임'); ok(w.list.every((f) => f.first || Math.hypot(f.x, f.z - 7) > 1), '숨는 봇은 흩어짐'); until(w, 'seek'); ok(Math.abs(w.now - w.t0) < 20 && w.dur === 60, 'T0 · dur');
      until(w, 'reveal'); ok(evs(w, 'end').length === r, '끝 알림 한 번'); if (r < 4) until(w, 'hide'); else until(w, 'over');
    }
    ok(zones[0] !== 'all' && zones[0] !== zones[1] && zones[0] === zones[2] && zones[1] === zones[3], '건물을 번갈아', zones); ok(Object.keys(who).length === 4, '술래를 돌아가며', who); ok(evs(w, 'over').length === 1 && w.rows.length === 4, '결과');
    w = fresh(0, 5, { zone: 'auto', seekers: 0 }); S.startMatch(w); ok(w.zone !== 'all', '5명이면 건물 한 채'); w = fresh(0, 6, { zone: 'auto', seekers: 0 }); S.startMatch(w); ok(w.zone === 'all', '6명이면 학교 전체'); w = fresh(0, 3, { seekers: 3, zone: 'half' }); S.startMatch(w); ok(w.zone !== 'all' && w.list.filter((f) => f.first).length === 2, '숨는 사람은 적어도 한 명');
    w = fresh(0, 7, { seekers: 0 }); S.startMatch(w); ok(w.list.filter((f) => f.first).length === 2, '6명부터 술래 둘');
    ok([2, 3, 4, 5, 6, 8].every((n) => R.roundsFor(n, 0) * R.seekersFor(n) % n === 0) && [2, 3, 4, 5, 6, 7, 8].every((n) => [0, 1, 2, 3].every((s) => R.ROUNDS.includes(R.roundsFor(n, s)))), '판 수 자동: 모두 술래를 똑같은 횟수로', [2, 3, 4, 5, 6, 7, 8].map((n) => R.roundsFor(n, 0))); w = fresh(0, 5, { rounds: 0, seekers: 0 }); S.startMatch(w); ok(w.rounds === 5, '5명이면 5판', w.rounds);
  });
  part('폰이 알려 준 자리', () => {
    const w = fresh(3, 0); S.startMatch(w); const h = hid(w)[0], s = first(w); w.ev.length = 0; const mv = (f, x, y, z, T, q) => S.move(w, f, { s: f.s, T, x, y, z, yaw: 1, pitch: 0, sit: false, ...q }, w.now);
    run(w, 0.5); let x = h.x, z = h.z; ok(mv(h, x + 0.3, 0, z, w.now - 40) && Math.abs(h.x - x - 0.3) < 1e-9, '걸어감'); ok(!mv(h, x + 9, 0, z, w.now - 60), '늦게 온 옛 자리는 버림'); ok(!S.move(w, h, { s: h.s - 1, T: w.now, x, y: 0, z, yaw: 0, pitch: 0 }, w.now), '태어나기 전 자리는 버림');
    const s0 = h.s; run(w, 0.05); mv(h, h.x + 12, 0, h.z, w.now); ok(h.s === s0 + 1 && evs(w, 'spawn').length === 1 && Math.abs(h.x - x - 0.3) < 0.01, '순간 이동은 제자리로'); ok(mv(s, s.x + 0.5, 0, s.z, w.now) && s.x !== s.x + 0.5 && s.yaw === 1, '술래는 눈 감은 동안 고개만');
    const px = s.x; mv(s, px + 1, 0, s.z, w.now + 1); ok(s.x === px, '술래는 못 움직임'); run(w, 2); mv(h, x - 6.5, 0, z, w.now); ok(Math.abs(h.x - x + 6.5) < 0.01, '몇 초 끊겼다 와도 받아 줌'); // 2초 × 5.2m
    put(w, h, 24, 3.6, 6.6); run(w, 0.4); ok(mv(h, 24, 1, 8.7, w.now) && h.y === 1, '테라스에서 떨어지기'); w.ev.length = 0; put(w, h, 0, 0, 9.8); run(w, 0.05); mv(h, 0, 0, 10.9, w.now); ok(h.z === 9.8 && !evs(w, 'spawn').length, '벽 속 자리는 못 본 것으로'); for (let i = 0; i < 40; i++) { run(w, 0.04); mv(h, 0, 0, 10.9, w.now); } ok(evs(w, 'spawn').length >= 1, '계속 벽 속이면 제자리로');
    for (let i = 0; i < 300; i++) { S.step(w); if (i % 3 === 0) mv(h, h.x + (Math.random() - 0.5) * 0.2, 0, h.z, w.now); } ok(h.hist.length <= 64 && h.hist.every((e, i, L) => !i || e.t >= L[i - 1].t), '기록은 시각 순서');
  });
  part('느린 와이파이 (150~250ms, 15% 잃음, 순서 뒤바뀜)로 학교를 뛰어다님', () => {
    const w = fresh(3, 0, { hide: 10, seek: 100 }), rnd = R.rng(3); S.startMatch(w); until(w, 'seek'); const h = hid(w)[0], N = require('../nav.js'), b = { x: h.x, y: h.y, z: h.z, vx: 0, vz: 0, vy: 0, air: false }, mail = []; let path = null, k = 0, sent = 0, far = 0, up = 0; w.ev.length = 0;
    for (let i = 0; i < 60 * 95; i++) {
      alive(w); S.step(w); if (!path || !path[k]) { const g = N.randomNode(w.nav, rnd); path = N.path(w.nav, b, g); k = 0; if (g.y > 3) up++; } const q = path && path[k]; let wx = 0, wz = 0; if (q) { const dx = q[0] - b.x, dz = q[1] - b.z, d = Math.hypot(dx, dz); if (d < 0.35 && Math.abs(q[2] - b.y) < 0.8) k++; else { wx = dx / d * P.V_HIDE; wz = dz / d * P.V_HIDE; } }
      R.moveBody(w.W, b, wx, wz, H, P.R, P.H, null); if (i % 200 === 199) { b.vx = b.vz = 0; path = null; }
      if (i % 3 === 0) { sent++; if (rnd() > 0.15) mail.push({ at: w.now + 150 + rnd() * 100, m: { s: h.s, T: w.now, x: Math.round(b.x * 100) / 100, y: Math.round(b.y * 100) / 100, z: Math.round(b.z * 100) / 100, yaw: 0, pitch: 0, sit: false } }); }
      for (let j = 0; j < mail.length; j++) if (mail[j].at <= w.now) { S.move(w, h, mail[j].m, w.now); mail.splice(j--, 1); } far = Math.max(far, Math.hypot(h.x - b.x, h.z - b.z));
    }
    ok(!evs(w, 'spawn').length, '제자리로 되돌린 일이 없음', evs(w, 'spawn').length); ok(far < 3.2 && up > 1, '서버가 아는 자리도 늘 가까움 (계단 포함)', [far, up]);
  });
  part('찾았다! (되감기 · 땡 · 헛손질)', () => {
    const w = fresh(4, 0); seekNow(w); const s = first(w), [a, b, c] = hid(w); put(w, s, YARD[0], 0, YARD[2]); put(w, b, 30, 0, -18); put(w, c, 33, 0, -18);
    // a가 옆으로 5m/s로 달림. 술래의 폰은 150ms + 와이파이 60ms 전 모습을 봄
    put(w, a, -3, 0, 9.8); const T0 = w.now, path = (t) => -3 + (t - T0) * 0.005; for (let i = 0; i < 60; i++) { S.step(w); if (i % 3 === 0 && w.now - 60 > a.at) S.move(w, a, { s: a.s, T: w.now - 60, x: path(w.now - 60), y: 0, z: 9.8, yaw: 0, pitch: 0 }, w.now); }
    const T = w.now - 60, sx = path(T - 210); ok(Math.abs(a.x - sx) > 0.6, '화면에 보이던 자리와 지금 자리가 다름', a.x - sx);
    ok(S.tag(w, s, { s: s.s, T, x: s.x, y: 0, z: s.z, yaw: Math.atan2(sx - s.x, 9.8 - s.z), pitch: 0, id: a.id, see: [b.id, 100, a.id, 210] }, w.now) === 'found', '보이던 자리로 되감아 찾음'); ok(a.role === 'turn' && a.by === s.id && s.finds === 1 && s.gain === P.PT_FIND, '찾은 점수', s.gain);
    ok(evs(w, 'found').length === 1 && evs(w, 'found')[0].left === 2, '남은 사람 수'); ok(S.tag(w, s, { s: s.s, T, x: s.x, y: 0, z: s.z, yaw: 0, pitch: 0, id: b.id, see: [] }, w.now) === null, '같은 소식 두 번은 무시');
    run(w, 1); alive(w); ok(tag(w, s, a) === 'poke' && s.stun <= 0, '이미 잡힌 사람을 누르면 땡이 아니라 헛손질'); ok(tag(w, s, b, { T: w.now + 5 }) === null, '너무 빨리 또 누름');
    run(w, 1); alive(w); ok(tag(w, s, b) === 'poke' && s.stun <= 0 && b.role === 'hide', '멀리 있는 사람은 헛손질'); run(w, 1); alive(w); ok(tag(w, s, { x: 0, z: 9, id: null }) === 'poke' && s.cd > 0.5, '허공');
    run(w, 1); alive(w); put(w, b, 0, 0, 12.2); put(w, s, 0, 0, 9.6); ok(R.clear(w.W, 0, 1.6, 9.6, 0, 1.6, 12.2), '비석 너머 머리는 보임'); ok(tag(w, s, b) === 'found', '머리만 보여도 찾음'); 
    run(w, 1); alive(w); ok(w.mode === 'seek', '한 명 남음'); put(w, c, 31, 3.6, 1); put(w, s, 31, 0, 2); ok(tag(w, s, c) === 'poke', '위층 사람은 안 닿음'); 
    const p = w.props.find((q) => q.y === 0 && !R.bodyHit(w.W, q.x + 1.4, q.z, 0, 0.4) && R.clear(w.W, q.x + 1.4, 1.6, q.z, q.x, 0.4, q.z)); run(w, 1); alive(w); put(w, s, p.x + 1.4, 0, p.z); ok(tag(w, s, p, { x: p.x + 9 }) === 'poke', '말이 안 되는 눈 자리'); run(w, 1); alive(w); s.at = w.now - 1; put(w, s, p.x + 1.4, 0, p.z);
    ok(tag(w, s, p) === 'wrong' && s.stun > 2 && evs(w, 'wrong')[0].pid === p.id, '진짜 물건이면 땡'); run(w, 1); alive(w); ok(tag(w, s, p) === null, '땡 맞은 동안은 못 누름'); const x0 = s.x; S.move(w, s, { s: s.s, T: w.now, x: x0 + 0.5, y: 0, z: s.z, yaw: 2, pitch: 0 }, w.now); ok(s.x === x0 && s.yaw === 2, '땡 맞은 동안은 고개만');
    run(w, 2); alive(w); const far = w.props.find((q) => Math.hypot(q.x - s.x, q.z - s.z) > 6); ok(tag(w, s, far) === 'poke' && s.stun <= 0, '멀리 있는 진짜 물건은 땡이 아님'); run(w, 1); alive(w); ok(tag(w, s, { x: 0, z: 0, id: 'p999' }) === 'poke', '없는 물건');
    { const sec = []; for (let i = 0; i < 9; i++) { run(w, i === 8 ? P.MISS : 1); alive(w); s.stun = s.cd = 0; put(w, s, p.x + 1.4, 0, p.z); tag(w, s, p); sec.push(s.stun); } ok(sec.slice(0, 3).every((v, i) => Math.abs(v - P.STUN - (i + 1) * P.STUN_UP) < 0.01) && sec[7] === P.STUN_MAX && sec[8] === P.STUN && evs(w, 'wrong').slice(-1)[0].sec === P.STUN, '잇달아 틀리면 점점 오래 멈추고, 한동안 안 틀리면 처음부터', sec); } ok(tag(w, c, s) === null, '숨는 사람은 못 누름');
  });
  part('변신', () => {
    const w = fresh(4, 0); const f = w.list[0], q = w.props[0]; const beside = (p, d) => { for (let k = 0; k < 16; k++) { const x = p.x + Math.sin(k * 0.393) * d, z = p.z + Math.cos(k * 0.393) * d; if (!R.bodyHit(w.W, x, z, p.y, 0.45) && !R.propHit(w.W, x, z, p.y, 0.45) && R.clear(w.W, x, p.y + 1.6, z, p.x, p.y + 0.4, p.z) && Math.abs(R.floorAt(w.W, x, z, p.y) - p.y) < 0.01) return [x, z]; } return null; };
    const by = (g, p, d) => { const o = beside(p, d); if (!o) return false; put(w, g, o[0], p.y, o[1]); return true; }, mo = (g, id) => S.morph(w, g, { s: g.s, id }, w.now);
    by(f, q, 2); ok(mo(f, q.id) && f.as === q.type && f.rot === R.wrap(q.rot), '대기실에서 연습'); ok(S.rot(w, f, 1) && Math.abs(R.wrap(f.rot - q.rot - R.ROT)) < 1e-9, '돌리기'); ok(S.unmorph(w, f) && f.as === -1, '풀기'); ok(!mo(f, q.id), '풀고 바로는 안 됨'); run(w, P.MORPH_CD); ok(mo(f, q.id), '조금 뒤에는 됨');
    seekNow(w); const s = first(w), [a, b, c] = hid(w), p = w.props.find((g) => g.y === 3.6 && beside(g, 3)); put(w, c, 30, 0, -18); ok(a.as === -1, '판이 시작되면 제 모습'); by(a, p, 3); ok(mo(a, p.id) && a.y === 3.6 && a.as === p.type, '2층에서도'); w.blocks = []; S.step(w); alive(w); ok(w.blocks.length === 1, '길을 막음');
    if (by(b, a, 2.4)) ok(mo(b, a.id) && b.as === a.as && b.rot === a.rot, '변신한 사람을 베낌'); run(w, 3.1); alive(w); ok(!mo(b, c.id), '맨몸인 사람은 못 베낌'); ok(!mo(s, p.id), '술래는 변신 못 함'); by(c, p, 3); put(w, c, c.x, 0, c.z); ok(!mo(c, p.id), '아래층에서는 못 베낌'); const far = w.props.find((g) => Math.hypot(g.x - c.x, g.z - c.z) > 7); ok(!mo(c, far.id), '멀면 안 됨'); ok(!S.morph(w, c, { s: c.s + 1, id: p.id }, w.now), '번호가 다르면 버림');
    let tight = 0, tries = 0; const W = w.W; for (const g of w.props) { if (tries > 60) break; for (const d of [0.75, 1.1]) if (by(c, g, d)) { tries++; c.morphCd = 0; c.as = -1; if (mo(c, g.id)) { const r = Math.max(R.TYPES[c.as].r, 0.3); if (R.bodyHit(W, c.x, c.z, c.y, r * 0.69, R.TYPES[c.as].h) || R.propHit(W, c.x, c.z, c.y, r - 0.03)) tight++; } } } ok(tries > 40 && !tight, '변신한 몸이 벽 · 물건에 안 박힘', [tight, tries]);
    ok(tag(w, s, a) === 'poke', '멀리서는 못 찾음'); run(w, 1); alive(w); const o = beside(a, 2); put(w, s, o[0], a.y, o[1]); ok(tag(w, s, a) === 'found' && a.as === -1 && evs(w, 'found')[0].as === p.type, '변신한 사람을 찾음: 무엇이었는지 알려 줌'); ok(!S.unmorph(w, a) && !mo(a, p.id), '잡힌 뒤에는 변신 못 함');
    const v = fresh(2, 0, { morph: false }), g = v.list[0], h = v.props[0]; const z = beside(h, 2); put(v, g, z[0], 0, z[1]); ok(!S.morph(v, g, { s: g.s, id: h.id }, v.now), '변신 끄기');
  });
  part('재채기 · 휘파람', () => {
    const w = fresh(0, 0, { seek: 150, zone: 'dasan' }); for (let i = 1; i < 6; i++) S.add(w, i); S.startMatch(w); until(w, 'seek'); w.ev.length = 0; const H1 = hid(w), warn = {}, made = {}; H1.forEach((f, i) => put(w, f, [7.4, -24, -39, -30, 0][i], [0, 7.2, 0, 3.6, 0][i], [12, 0, 21, -4, 7][i]));
    let badF = 0, badW = 0, over = 0, floor = 0; while (w.mode === 'seek') { alive(w); S.step(w); for (const e of w.ev) { if (e.k === 'warn') warn[e.id] = w.now; if (e.k === 'noise') { const f = S.get(w, e.id); (made[e.id] = made[e.id] || []).push(w.now - w.t0); if (Math.hypot(e.x - f.x, e.z - f.z) > P.FUZZ + 0.02) badF++; if (e.y !== Math.round(f.y * 100) / 100 || e.area !== R.areaOf(w.W, f.x, f.y, f.z)) floor++; if (e.x < w.W.x0 || e.x > w.W.x1 || Math.abs(e.z) > w.W.hd) over++; if (!(w.now - warn[e.id] >= P.NOISE_WARN * 1000 - 20 && w.now - warn[e.id] < P.NOISE_WARN * 1000 + 40)) badW++; } } w.ev = w.ev.filter((e) => e.k === 'last' || e.k === 'end'); }
    ok(!badF && !over && !floor, `어긋난 자리: ${P.FUZZ}m 안 · 구역 안 · 층은 그대로`, [badF, over, floor]); ok(!badW, '3초 전에 미리 알려 줌', badW); const L = Object.values(made); ok(L.length === H1.length && L.every((t) => t.length >= 4 && t.length <= 6), '한 판에 재채기 수', L.map((t) => t.length)); ok(evs(w, 'last').length === 1, '마지막 30초 알림'); ok(H1.every((f) => f.gain === 150 + P.PT_LIVE && f.alive), '끝까지 버틴 점수', H1.map((f) => f.gain));
    const v = fresh(3, 0); ok(S.whistle(v, v.list[0]) && !v.list[0].score, '대기실 휘파람은 점수 없음'); S.startMatch(v); const h = hid(v)[0]; ok(!S.whistle(v, h), '숨는 동안은 못 붊'); until(v, 'seek'); h.noiseAt = v.now + 9e6; const at = h.noiseAt, s = first(v); put(v, h, 0, 0, 7); put(v, s, 0, 0, 7 + P.NEAR + 4); v.ev.length = 0; ok(S.whistle(v, h) && !h.gain && h.noiseAt === at && !evs(v, 'noise')[0].pt, '휘파람: 술래가 멀면 점수 없음, 재채기는 그대로'); ok(!S.whistle(v, h) && !S.whistle(v, s), '잇달아 · 술래는 안 됨');
    run(v, P.WHISTLE_CD); put(v, h, 0, 0, 7); put(v, s, 0, 0, 7 + P.NEAR - 1); ok(S.whistle(v, h) && h.gain === P.PT_WHISTLE && evs(v, 'noise').slice(-1)[0].pt === P.PT_WHISTLE, '심장이 뛸 때 불면 점수', h.gain); run(v, P.WHISTLE_CD); put(v, h, -24, 0, 0); put(v, s, -24, 7.2, 0); ok(S.whistle(v, h) && h.gain === P.PT_WHISTLE, '위층 술래는 가까운 것이 아님', h.gain);
  });
  part('점수 · 순위 · 다시 보기', () => {
    const w = fresh(4, 0, { seek: 60, rounds: 2 }); S.startMatch(w); until(w, 'seek'); for (const f of w.list) f.noiseAt = 1e12; const s = first(w), [a, b, c] = hid(w), go = (f) => { put(w, f, 0, 0, 9.5); put(w, s, 0, 0, 7); return tag(w, s, f); };
    const wait = (sec) => { for (let i = 0; i < sec * 60; i++) { alive(w); S.step(w); } }; put(w, b, 30, 0, -18); put(w, c, -30, 0, -18); wait(15); ok(go(a) === 'found' && Math.abs(a.gain - 37.5) < 1, '1/4을 버티면 38점쯤', a.gain); const G = a.gain; wait(3.2); ok(a.role === 'seek' && !a.first && evs(w, 'turn').length === 1, '3초 뒤 술래가 됨'); put(w, a, 2, 0, 7); put(w, b, 2, 0, 9); ok(tag(w, a, b) === 'found' && a.gain === G + P.PT_FIND, '잡힌 사람도 찾으면 점수'); wait(1); ok(go(c) === 'found', '마지막 사람'); ok(w.mode === 'reveal' && w.why === 'all', '모두 찾으면 바로 끝'); ok(s.gain === 2 * P.PT_FIND + P.PT_ALL && a.gain === G + P.PT_FIND, '모두 찾음 점수는 처음 술래만', [s.gain, a.gain]);
    const e = evs(w, 'end')[0]; ok(e.spots.length === 3 && e.spots.every((q) => !q.alive && q.place && q.by) && e.spots[0].id === a.id && Math.abs(e.spots[0].t - 15) < 0.2, '숨었던 자리', e.spots); ok(e.rows[0].rank === 1 && e.rows.every((r, i, L) => !i || r.score <= L[i - 1].score), '순위');
    const r = S.replay(w); ok(r.t === 'replay' && r.props.length === w.props.length && Object.keys(r.tracks).length === 4 && r.ev.filter((q) => q.k === 'found').length === 3 && Math.abs(r.len - 24.2) < 0.4, '다시 보기', [r.len, r.ev.length]); ok(Object.values(r.tracks).every((L) => L.every((q, i) => q.length === 9 && q.every(Number.isFinite) && (!i || q[0] >= L[i - 1][0]))), '기록은 시각 순서');
    until(w, 'hide'); ok(w.round === 2 && a.score === G + P.PT_FIND && a.gain === 0 && !s.first && w.list.filter((f) => f.role === 'hide').length === 3, '점수는 이어지고 역할은 새로'); const v = fresh(3, 0); v.list.forEach((f, i) => { f.score = [50, 90, 50][i]; }); ok(S.table(v).map((q) => q.rank).join() === '1,2,2', '같은 점수는 같은 등수');
  });
  part('나가기 · 늦게 오기 · 끊긴 폰', () => {
    let w = fresh(3, 2); S.startMatch(w); let s = first(w); S.remove(w, s.id); ok(w.mode === 'hide' && w.list.filter((f) => f.role === 'seek').length === 1 && first(w).bot && evs(w, 'role').length === 1, '숨는 동안 술래가 나가면 봇이 대신'); s = first(w); until(w, 'seek'); w.ev.length = 0; S.remove(w, s.id); ok(w.mode === 'seek' && w.list.filter((f) => f.role === 'turn').length === 1, '찾는 동안에도 대신할 사람', w.list.map((f) => f.role)); run(w, 3.2, () => alive(w)); ok(first(w).role === 'seek' && evs(w, 'turn').length === 1, '3초 뒤부터 술래');
    const late = S.add(w, 77); ok(late.role === 'seek' && !late.first && evs(w, 'role').some((e) => e.id === 77), '찾는 동안 오면 술래'); for (const f of hid(w)) S.remove(w, f.id); ok(w.mode === 'reveal' && w.why === 'gone' && w.list.every((f) => f.gain < 150), '숨은 사람이 다 나가면 끝 (모두 찾은 것은 아님)', [w.mode, w.why, w.list.map((f) => f.gain)]); const x = S.add(w, 78); ok(x.role === 'wait', '숨은 자리 볼 때 오면 기다림'); until(w, 'hide'); ok(x.role !== 'wait', '다음 판부터'); const y = S.add(w, 79); ok(y.role === 'hide' && y.alive, '숨는 동안 오면 숨음'); run(w, 3.5); const z = S.add(w, 80); ok(w.mode === 'hide' && z.role === 'seek' && !z.first && !z.hid, '숨을 틈이 없으면 술래', [w.mode, z.role]);
    for (const f of w.list.slice()) S.remove(w, f.id); ok(w.mode === 'lobby' && !w.list.length, '모두 나가면 대기실'); run(w, 1);
    w = fresh(2, 0); S.startMatch(w); until(w, 'seek'); const h = hid(w)[0]; S.remove(w, first(w).id); ok(w.mode === 'reveal' && w.why === 'time' && h.alive && h.lives === 1, '둘 중 술래가 나가면 버틴 것으로'); until(w, 'over'); ok(w.mode === 'over' && w.rows.length === 1, '혼자 남으면 결과로'); S.remove(w, h.id); ok(w.mode === 'lobby', '결과에서 다 나감');
    w = fresh(4, 0); seekNow(w); s = first(w); const [a, b, c] = hid(w); for (let i = 0; i < 11 * 60; i++) { for (const f of w.list) if (f !== a) f.heard = w.now; S.step(w); } ok(a.off && !b.off && w.mode === 'seek', '10초 소식이 없으면 없는 사람'); put(w, b, 0, 0, 9.5); put(w, s, 0, 0, 7); tag(w, s, b); ok(evs(w, 'found')[0].left === 1, '남은 수에서 빠짐'); S.move(w, a, { s: a.s, T: w.now, x: a.x, y: a.y, z: a.z, yaw: 0, pitch: 0 }, w.now); ok(!a.off && a.role === 'hide', '돌아오면 이어서 숨음');
    for (let i = 0; i < 11 * 60; i++) { for (const f of w.list) if (f !== a) f.heard = w.now; S.step(w); } put(w, c, 0, 0, 9.5); put(w, s, 0, 0, 7); w.ev.length = 0; ok(tag(w, s, c) === 'found' && w.mode === 'seek' && evs(w, 'found')[0].left === 1, '끊긴 사람만 남으면 조금 기다려 봄', w.mode); const sg = s.gain;
    for (let i = 0; i < 15 * 60 && w.mode === 'seek'; i++) { for (const f of w.list) if (f !== a) f.heard = w.now; S.step(w); } const e = evs(w, 'end')[0]; ok(w.mode === 'reveal' && w.why === 'gone' && s.gain === sg, '25초 넘게 안 오면 끝: 모두 찾은 것이 아니고 덤도 없음', [w.mode, w.why, s.gain - sg]); ok(e && e.spots.find((q) => q.id === a.id).off && !e.spots.find((q) => q.id === c.id).off && !e.spots.some((q) => q.alive), '끊긴 사람 표시', e && e.spots); ok(!a.lives && a.gain < 150 * 0.4, '끊긴 사람은 끊긴 때까지만', a.gain);
    const mute = (w, sec, who) => { for (let i = 0; i < sec * 60 && w.mode === 'seek'; i++) { for (const f of w.list) if (!who.includes(f)) f.heard = w.now; S.step(w); } }; // who만 조용함
    w = fresh(2, 0); seekNow(w); { const f = hid(w)[0], g = first(w); mute(w, 20, [f]); ok(w.mode === 'seek' && f.off && S.left(w) === 1, '둘 중 숨은 사람 폰이 20초 잠겨도 안 끝남', [w.mode, f.off]); S.move(w, f, { s: f.s, T: w.now, x: f.x, y: f.y, z: f.z, yaw: 0, pitch: 0 }, w.now); ok(!f.off && f.role === 'hide', '돌아와서 이어서'); mute(w, 11, [f]); put(w, f, 0, 0, 9.5); put(w, g, 0, 0, 7); ok(tag(w, g, f) === 'found' && w.why === 'all' && g.gain === P.PT_FIND + P.PT_ALL, '끊긴 사람도 찾으면 찾은 것', [w.why, g.gain]); }
    w = fresh(2, 0); seekNow(w); { const f = hid(w)[0], g = first(w); mute(w, 20, [g]); ok(w.mode === 'seek' && f.role === 'hide', '둘 중 술래 폰이 20초 잠겨도 안 끝남'); mute(w, 6, [g]); ok(w.mode === 'reveal' && w.why === 'time' && f.lives === 1, '25초 넘으면 버틴 것으로', [w.mode, w.why]); }
    w = fresh(4, 0); seekNow(w); { const g = first(w); mute(w, 12, w.list); ok(w.mode === 'seek' && g.role === 'seek' && hid(w).length === 3 && w.list.every((f) => f.off), '모두 한꺼번에 조용하면 와이파이 탓: 기다림', [w.mode, w.list.map((f) => f.role)]); mute(w, 1, []); for (const f of w.list) S.move(w, f, { s: f.s, T: w.now, x: f.x, y: f.y, z: f.z, yaw: 0, pitch: 0 }, w.now); ok(w.list.every((f) => !f.off) && hid(w).length === 3, '그대로 이어짐'); mute(w, 26, w.list); ok(w.mode === 'reveal' && w.why === 'gone', '끝내 안 돌아오면 끝', [w.mode, w.why]); }
    w = fresh(3, 0); until(w, 'x', 5); w.list[1].heard -= 4000; w.list[1].firsts = -5; ok(S.startMatch(w) && !w.list[1].first && w.list.filter((f) => f.first).length === 1, '조용한 폰은 술래로 안 뽑음', w.list.map((f) => f.first)); w = fresh(4, 0, { seekers: 3 }); w.list[0].heard -= 4000; w.list[1].heard -= 4000; S.startMatch(w); ok(w.list.filter((f) => f.first).length === 1 && w.list.some((f) => f.role === 'hide' && f.id > 2), '깨어 있는 사람 중 하나는 숨음', w.list.map((f) => f.role));
    w = fresh(3, 0); seekNow(w); { const f = hid(w)[0], q = w.now - w.t0, n = f.noiseAt - w.now; run(w, 5, () => alive(w)); S.skip(w, 60000); ok(evs(w, 'mode').length === 1 && Math.abs(w.now - w.t0 - q - 5000) < 20 && Math.abs(f.noiseAt - w.now - n + 5000) < 20, '컴퓨터가 멈췄다 깨면 멈춘 데서 이어짐', [w.now - w.t0 - q]); run(w, 5); ok(w.mode === 'seek' && w.list.every((g) => !g.off), '그동안 조용했던 것으로 안 침'); S.hello(w, f); run(w, 14, () => { for (const g of w.list) if (g !== f) g.heard = w.now; }); ok(!f.off, '막 접속한 폰은 학교를 짓는 동안 기다려 줌'); run(w, 2, () => { for (const g of w.list) if (g !== f) g.heard = w.now; }); ok(f.off, '그래도 조용하면 없는 사람'); }
    w = fresh(3, 0); seekNow(w); s = first(w); for (let i = 0; i < 11 * 60; i++) { for (const f of w.list) if (f !== s) f.heard = w.now; S.step(w); } ok(s.off && w.list.some((f) => f !== s && (f.role === 'turn' || f.role === 'seek')), '술래 폰이 끊기면 다른 사람이 대신');
    w = fresh(2, 2); S.startMatch(w); until(w, 'seek'); S.toLobby(w); ok(w.mode === 'lobby' && w.list.every((f) => f.role === 'hide' && f.as === -1 && !f.score) && w.zone === 'all' && w.props.length < 40, '경기 중에 대기실로'); ok(S.startMatch(w), '다시 시작');
  });
  part('봇: 끼지 않음 · 벽 속에 안 들어감 · 같은 씨앗이면 같은 판', () => {
    const play = (seed) => { const w = fresh(0, 8, { rounds: 2, hide: 30, seek: 90, seekers: 0, zone: 'auto' }); w.list.forEach((f, i) => S.setBotLevel(f, ['easy', 'normal', 'hard'][i % 3])); w.rnd = R.rng(seed); w.order = w.now = w.tick = 0; for (const f of w.list) { f.firsts = 0; f.lastFirst = -1; } S.startMatch(w); let wall = 0, out = 0, nan = 0; while (w.mode !== 'over') { S.step(w); if (w.tick % 7 === 0) for (const f of w.list) { if (!Number.isFinite(f.x + f.y + f.z + f.yaw + f.pitch)) nan++; if (R.bodyHit(w.W, f.x, f.z, f.y + 0.05, 0.2, 0.8)) wall++; if (f.x < w.W.x0 || f.x > w.W.x1) out++; } } return { sig: JSON.stringify(w.rows) + w.list.map((f) => f.x.toFixed(3)).join(), wall, out, nan, jump: w.list.reduce((a, f) => a + f.bot.stat.jump, 0) }; };
    const a = play(5), b = play(5), c = play(6); ok(a.sig === b.sig, '같은 씨앗 = 같은 결과'); ok(a.sig !== c.sig, '다른 씨앗 = 다른 결과'); ok(!a.wall && !a.out && !a.nan && !c.wall && !c.out, '벽 · 구역', [a.wall, a.out, a.nan, c.wall]); ok(a.jump + c.jump <= 1, '자리를 옮겨 줘야 했던 일이 없음', a.jump + c.jump);
  });
  part('마구 섞기: 사람 흉내 · 드나들기 · 이상한 값', () => {
    const w = fresh(3, 3, { rounds: 3, hide: 8, seek: 40, seekers: 0 }), rnd = R.rng(99); S.startMatch(w); let id = 100, err = 0; const pick = (L) => L[Math.floor(rnd() * L.length)];
    for (let i = 0; i < 60 * 240; i++) {
      S.step(w); if (w.ev.length > 200) w.ev.length = 0; if (w.mode === 'over' || w.mode === 'lobby') { if (w.list.length > 1) S.startMatch(w); }
      for (const f of w.list.slice()) { if (f.bot || rnd() < 0.7) continue; const u = rnd(), any = rnd() < 0.5 && w.list.length ? pick(w.list).id : 'p' + Math.floor(rnd() * 160), m = { s: rnd() < 0.05 ? f.s - 1 : f.s, T: w.now - rnd() * 250 + (rnd() < 0.01 ? 1e5 : 0), x: f.x + (rnd() - 0.5) * (rnd() < 0.01 ? 40 : 0.3), y: f.y + (rnd() < 0.02 ? 5 : 0), z: f.z + (rnd() - 0.5) * 0.3, yaw: rnd() * 6, pitch: rnd() - 0.5, sit: rnd() < 0.1, id: any, see: [1, rnd() * 900, 2] };
        if (u < 0.9) S.move(w, f, m, w.now); else if (u < 0.94) S.tag(w, f, m, w.now); else if (u < 0.97) S.morph(w, f, m, w.now); else if (u < 0.98) S.unmorph(w, f); else if (u < 0.99) S.rot(w, f, rnd() * 9 - 4); else S.whistle(w, f); if (!Number.isFinite(f.x + f.y + f.z + f.yaw + f.pitch + f.rot + f.score)) err++; }
      if (rnd() < 0.002 && w.list.length < 8) S.add(w, id++, rnd() < 0.5 ? { bot: 'easy' } : undefined); if (rnd() < 0.002 && w.list.length) S.remove(w, pick(w.list).id); if (w.list.length < 2) S.add(w, id++, { bot: 'hard' });
      if ((w.mode === 'seek' || w.mode === 'hide') && !w.list.some((f) => f.role === 'seek' || f.role === 'turn')) err++; if (w.mode === 'seek' && !w.list.some((f) => f.role === 'hide')) err++;
    }
    ok(!err, '망가진 값 · 술래 없는 판이 없음', err);
  });
  console.log(bad ? `\n${n}개 중 ${bad}개가 틀렸어요` : `\n${n}개 모두 맞아요`); process.exit(bad ? 1 : 0);
}
