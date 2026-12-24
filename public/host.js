// 큰 화면: 대기실(QR · 설정 · 봇 · 자리) → 숨는 시간(카운트다운) → 찾는 시간(남은 시간 · 숨은 사람 카드) → 숨은 자리 다시 보기 → … → 결과.
// 모두가 같이 보는 화면이라 서버는 '지금 누가 어디에 무엇으로 숨어 있는지'를 여기에 안 보내 줌 (판이 끝나야 'replay'로 한꺼번에 옴).
// 뒤에 깔리는 3D는 stage.js(없거나 안 되면 map.json으로 그린 도면), 소리는 sfx.js(없으면 조용히). 둘 다 문제가 생겨도 화면은 그대로 돌아감.
const Rules = globalThis.Rules, $ = (id) => document.getElementById(id), all = (q) => [...document.querySelectorAll(q)];
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 무시 */ } } };
if (window.HUB) document.body.classList.add('hub'); // 왼쪽 위 '게임 고르기' 버튼 자리를 비워 둠
let state = null, shown = '';        // state: 서버가 알려 준 지금 상태, shown: 지금 화면(lobby · hide · seek · reveal · over)
const people = new Map();            // id → { name, color, bot } (중간에 나간 사람도)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const who = (id) => people.get(id) || { id, name: '?', color: '#999999' };
const tag = (id) => `<b style="color:${who(id).color}">${esc(who(id).name)}</b>`;
const clockText = (sec) => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
const long = (sec) => { const m = Math.floor(sec / 60), s = Math.round(sec % 60); return (m ? m + '분' : '') + (m && s ? ' ' : '') + (s || !m ? s + '초' : ''); };
const put = (el, html) => { if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; } }; // 바뀌었을 때만 그림

// ---------- 소리 ----------
let real = null, muted = store.get('hide_mute') === '1';
const sfx = new Proxy({}, { get: (_, k) => (...a) => { try { if (real && real[k]) return real[k](...a); } catch (e) { console.warn('소리:', e && e.message); } } });
import('./sfx.js').then((m) => { real = m.makeSfx(); real.mute(muted); }).catch((e) => console.warn('소리를 켤 수 없음:', e && e.message));
const muteLabel = () => { $('mute').textContent = muted ? '🔇 소리 꺼짐' : '🔊 소리 켜짐'; };
$('mute').onclick = () => { muted = !muted; sfx.unlock(); sfx.mute(muted); store.set('hide_mute', muted ? '1' : '0'); muteLabel(); }; muteLabel();
addEventListener('pointerdown', () => sfx.unlock()); addEventListener('keydown', () => sfx.unlock());

// ---------- 전체 화면 ----------
const root = document.documentElement, inFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
if (!(root.requestFullscreen || root.webkitRequestFullscreen)) $('full').style.display = 'none';
$('full').onclick = () => { try { const d = document, r = inFull() ? (d.exitFullscreen || d.webkitExitFullscreen).call(d) : (root.requestFullscreen || root.webkitRequestFullscreen).call(root); if (r && r.catch) r.catch(() => {}); } catch { /* 무시 */ } };
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { $('full').textContent = inFull() ? '창으로' : '전체 화면'; });

// ---------- 그림 조각 ----------
const DARK = '#23242e';
// 얼굴 하나. mood: 'count' 눈 가리고 세는 술래 · 'found' 들켜서 깜짝
function face(color, mood) {
  const seek = mood === 'count';
  return `<svg viewBox="0 0 100 100"><path d="M14 100c0-21 14-31 36-31s36 10 36 31z" fill="${seek ? color : 'rgba(255,255,255,.92)'}"/><circle cx="50" cy="44" r="29" fill="#ffe0c2"/><path d="M20 45a30 30 0 0 1 60 0c-9-12-20-16-30-16s-21 4-30 16z" fill="#3a2a24"/>`
    + (seek ? `<path d="M22 32h56v9H22z" fill="#ff4d5e"/><path d="M77 32l12-5-2 9 5 6-14-1z" fill="#ff4d5e"/><path d="M16 96C12 74 20 58 34 50M84 96c4-22-4-38-18-46" fill="none" stroke="${color}" stroke-width="13" stroke-linecap="round"/><ellipse cx="38" cy="49" rx="12" ry="9" fill="#ffd0a8" stroke="#eab183" stroke-width="1.6"/><ellipse cx="62" cy="49" rx="12" ry="9" fill="#ffd0a8" stroke="#eab183" stroke-width="1.6"/><path d="M45 64q5 4 10 0" fill="none" stroke="${DARK}" stroke-width="3" stroke-linecap="round"/>`
      : `<path d="M35 42l8 5-8 5M65 42l-8 5 8 5" fill="none" stroke="${DARK}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="50" cy="61" rx="5.5" ry="6.5" fill="${DARK}"/>`) + '</svg>';
}
const SHADE = '<svg viewBox="0 0 100 100"><path d="M8 100c0-24 16-35 42-35s42 11 42 35z" fill="#3b3f55"/><circle cx="50" cy="38" r="29" fill="#3b3f55"/></svg>';
// 물건 그림: props.js가 그린 진짜 모양. 아직 없거나 안 되면 비슷한 그림 글자
const EMOJI = { chair: '🪑', roller: '🪑', desk: '🧑‍💻', stool: '🪑', bin: '🗑️', plant: '🪴', box: '📦', boxes: '📦', fire: '🧯', books: '📚', umbrella: '☂️', water: '🚰', locker: '🗄️', globe: '🌐', bag: '🎒', cone: '🚧', lantern: '🏮', topiary: '🌳', rock: '🪨', jar: '🏺' };
let props = null; const iconOf = new Map();
function icon(as) {
  const T = Rules.TYPES[as]; if (!T) return '🙂';
  if (!iconOf.has(as)) { let u = null; try { u = props && props.icon(as); } catch { /* 아래 글자로 */ } if (!u) return EMOJI[T.k] || '❓'; iconOf.set(as, u); }
  return `<img src="${iconOf.get(as)}" alt="">`;
}

// ---------- 대기실 ----------
const NAMES = { zone: { auto: '자동', half: '건물 한 채', all: '전체' } };
const SETS = [ // [이름, 화면 글자, 값을 보여 주는 법]. 켜고 끄는 것은 셋째가 없음
  ['rounds', '판 수', (v) => v + '판'], ['seekers', '술래 수', (v, s) => (v ? v + '명' : `자동<i>${Rules.seekersFor(Math.max(2, s.players.length))}명</i>`)],
  ['hide', '숨는 시간', (v) => v + '초'], ['seek', '찾는 시간', (v) => long(v)],
  ['zone', '구역', (v, s) => (v === 'auto' ? `자동<i>${Rules.halfFor(s.players.length) ? '한 채' : '전체'}</i>` : NAMES.zone[v])], ['morph', '물건 변신'],
  ['lite', '가벼운 그래픽<small>폰이나 이 컴퓨터가 버벅이면 켜세요</small>'],
];
$('sets').innerHTML = SETS.map(([k, name, show]) => { const bare = name.replace(/<small.*/, ''); return `<div class="opt${k === 'lite' ? ' wide' : ''}"><b>${name}</b>${show ? `<div class="step"><button data-k="${k}" data-d="-1" aria-label="${bare} 앞으로">‹</button><b id="v-${k}"></b><button data-k="${k}" data-d="1" aria-label="${bare} 다음으로">›</button></div>` : `<button class="sw" id="v-${k}" data-k="${k}" role="switch" aria-label="${bare}"></button>`}</div>`; }).join('');
const val = (k) => (k === 'lite' ? state.lite : state.set[k]);
for (const b of all('.step button')) b.onclick = () => { if (!state) return; const L = state.opts[b.dataset.k], v = L[L.indexOf(val(b.dataset.k)) + Number(b.dataset.d)]; if (v !== undefined) { sfx.ui(); send({ t: 'set', k: b.dataset.k, v }); } };
for (const b of all('.sw')) b.onclick = () => { if (state) { sfx.ui(); send({ t: 'set', k: b.dataset.k, v: !val(b.dataset.k) }); } };
const seen = new Set();
function paintLobby() {
  const s = state, n = s.players.length, bots = s.players.filter((p) => p.bot).length;
  const u = s.url.replace(/^http:\/\//, '').replace(/\/$/, ''); if ($('url').textContent !== u) { $('url').textContent = u; $('qr').src = '/qr.svg?u=' + encodeURIComponent(u); }
  $('n').textContent = n; $('max').textContent = s.max;
  for (const [k, , show] of SETS) { const v = val(k); if (show) put($('v-' + k), show(v, s)); else { $('v-' + k).classList.toggle('on', v); $('v-' + k).setAttribute('aria-checked', v); } }
  for (const b of all('.step button')) { const L = s.opts[b.dataset.k]; b.disabled = L[L.indexOf(val(b.dataset.k)) + Number(b.dataset.d)] === undefined; }
  $('how-morph').style.opacity = s.set.morph ? '' : '.3';
  put($('champ'), s.last && s.last.rows.length ? `지난 경기 우승 <b style="color:${s.last.color}">${esc(s.last.winner)}</b>` : '');
  $('bot-n').textContent = bots; $('bot-minus').disabled = !bots; $('bot-plus').disabled = n >= s.max || bots >= s.max - 1; for (const b of all('.botbar .lv')) b.classList.toggle('on', b.dataset.lv === s.level);
  const box = $('slots'); box.textContent = '';
  for (let i = 0; i < s.max; i++) {
    const p = s.players[i], el = document.createElement('div'); el.className = 'slot'; box.appendChild(el);
    if (!p) { el.innerHTML = '<i class="blob"></i>빈 자리'; continue; }
    el.className = 'slot on' + (p.up ? '' : ' off'); if (seen.has(p.id)) el.style.animation = 'none'; seen.add(p.id);
    el.innerHTML = `<i class="blob" style="background:${p.color}"></i><div class="nm cut">${esc(p.name)}</div>${p.bot ? '<span class="aitag">AI</span>' : p.up ? '' : '<span class="st">연결 끊김</span>'}<button class="kick" title="내보내기" aria-label="${esc(p.name)} 내보내기">×</button>`;
    fit(el.querySelector('.nm'), 1.24, 0.92); el.lastChild.onclick = () => send({ t: 'kick', id: p.id });
  }
  $('start').disabled = n < 2; $('start').textContent = n < 1 ? '플레이어를 기다리는 중' : n < 2 ? '한 명 더 필요해요 (봇도 괜찮아요)' : `${n}명으로 시작하기`;
}
for (const b of all('.botbar .lv')) b.onclick = () => send({ t: 'level', v: b.dataset.lv });
$('bot-minus').onclick = () => state && send({ t: 'bots', n: Math.max(0, state.players.filter((p) => p.bot).length - 1) });
$('bot-plus').onclick = () => state && send({ t: 'bots', n: Math.min(state.max - 1, state.players.filter((p) => p.bot).length + 1) });
$('start').onclick = $('again').onclick = () => { sfx.unlock(); send({ t: 'start' }); };
$('back').onclick = $('back2').onclick = () => send({ t: 'stop' });

// ---------- 경기 중 ----------
let bannerT = 0;
function fit(el, max, min) { let z = max; el.style.fontSize = ''; while (z > min && el.scrollWidth > el.clientWidth + 1) el.style.fontSize = (z *= 0.93) + 'rem'; } // 긴 이름은 들어갈 때까지 작게
function banner(html, ms, color) { const b = $('banner'); b.innerHTML = html; fit(b.firstChild, 4.4, 1.6); b.firstChild.style.color = color || '#fff'; b.classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('on'), ms); }
function feed(html) { const d = document.createElement('div'); d.className = 'cut'; d.innerHTML = html; $('feed').appendChild(d); while ($('feed').children.length > 5) $('feed').firstChild.remove(); }
// 숨은 사람 카드: 찾은 사람은 앞에서부터 차례로 뒤집힘 (누가 아직 숨어 있는지는 카드 자리로 알 수 없음)
const cards = []; let cardRound = '';
function paintCards() {
  const s = state, key = s.round + '/' + (s.mode === 'hide' ? 'h' : 's') + '/' + s.T0, total = s.hidden + s.found;
  if (key !== cardRound && s.mode === 'hide') { cardRound = key; cards.length = 0; $('cards').textContent = ''; }
  while (cards.length > total) cards.pop().el.remove(); // (중간에 나감)
  while (cards.length < total) { const el = document.createElement('div'); el.className = 'card'; el.innerHTML = `<div class="f">${SHADE}<i>?</i></div><div class="b"></div>`; $('cards').appendChild(el); cards.push({ el, id: null }); }
  cards.forEach((c, i) => {
    const f = s.founds[i], id = f ? f.id : null; if (c.id === id) return; c.id = id;
    if (f) { const p = who(id), back = c.el.lastChild; back.style.setProperty('--c', p.color); back.innerHTML = `${face(p.color, 'found')}<p><b class="cut">${esc(p.name)}</b><small class="cut">${f.as >= 0 && Rules.TYPES[f.as] ? Rules.TYPES[f.as].name : '맨몸'}</small></p>`; fit(back.querySelector('b'), 1.12, 0.82); }
    c.el.classList.toggle('open', !!f);
  });
  put($('hidn'), s.mode === 'hide' ? `숨는 사람 <b>${s.hidden}</b>명` : s.hidden ? `숨은 사람 <b>${s.hidden}</b>명` : '모두 찾았어요!');
}
function paintSeekers() {
  const L = state.players.filter((p) => p.role === 'seek' || p.role === 'turn').sort((a, b) => b.first - a.first || b.finds - a.finds || a.id - b.id);
  put($('its'), L.map((p) => `<div class="it">${face(p.color, 'count')}<b class="cut">${esc(p.name)}</b></div>`).join('')); for (const b of all('.it b')) fit(b, 1.55, 1);
  put($('seekers'), '<h4>술래</h4>' + L.map((p) => { const n = state.founds.filter((f) => f.by === p.id).length; return `<div class="sk${p.up ? '' : ' off'}"><i class="blob" style="background:${p.color}"></i><span class="cut">${esc(p.name)}</span>${p.first ? '<em>첫 술래</em>' : ''}<u class="${n ? '' : 'no'}">${n ? n + '명 찾음' : p.role === 'turn' ? '방금 잡힘' : '-'}</u></div>`; }).join(''));
}
const OUT = 1500; // 서버 시계 맞추기: 가장 빨리 온 소식을 기준으로 (같은 컴퓨터라 거의 안 늦음)
const clock = { off: null, odd: 0, got(T) { const d = performance.now() - T; if (this.off === null || d < this.off) { this.off = d; this.odd = 0; } else if (d - this.off > OUT) { if (++this.odd > 1) { this.off = d; this.odd = 0; } } else { this.odd = 0; this.off += (d - this.off) * 0.1; } }, now() { return this.off === null ? 0 : performance.now() - this.off; } };
const leftSec = () => (state ? Math.max(0, state.T0 / 1000 + state.dur - clock.now() / 1000) : 0);
let secShown = '';
function paintTime() {
  if (!state || state.mode === 'lobby' || state.mode === 'over') return;
  const sec = Math.ceil(leftSec() - 0.02), k = shown + sec; if (k === secShown) return; secShown = k;
  if (shown === 'hide') { const el = $('cn'); el.textContent = sec; el.classList.toggle('hot', sec <= 5); if (sec <= 10) { el.classList.remove('beat'); void el.offsetWidth; el.classList.add('beat'); if (sec > 0 && sec <= 5) sfx.tick(); } }
  else if (shown === 'seek') { const el = $('time'); el.textContent = clockText(sec); el.classList.toggle('last', sec <= Rules.P.LAST); el.classList.toggle('end', sec <= 10); if (sec <= 5 && sec > 0) sfx.tick(); }
  else if (shown === 'reveal') $('nextin').textContent = state.round < state.rounds ? `${sec}초 뒤 ${state.round + 1}번째 판` : `${sec}초 뒤 결과`;
}
function onEvent(e) {
  if (e.k === 'found') { const p = who(e.id), T = Rules.TYPES[e.as]; sfx.found(); banner(`<b>찾았다! <i style="color:${p.color}">${esc(p.name)}</i></b><span>${tag(e.by)} 술래가 찾음 · ${T ? `<i style="color:var(--gold)">${T.name}</i>${end(T.name) ? '으로' : '로'} 변신해 있었어요` : esc(e.place || '')}</span>`, 2600); feed(`${tag(e.by)} → ${tag(e.id)} 찾았다!<small>${esc(e.place || '')}</small>`); }
  else if (e.k === 'wrong') { sfx.wrong(); feed(`${tag(e.id)} <b style="color:var(--red)">땡!</b><small>진짜 물건이었어요</small>`); }
  else if (e.k === 'noise') { if (e.kind === 'whistle') { sfx.whistle(); feed('어디선가 <b>휘파람</b> 소리가…'); } else { sfx.sneeze(); feed('어디선가 <b>에취!</b>'); } }
  else if (e.k === 'last') { sfx.last(); banner(`<b>마지막 ${Rules.P.LAST}초!</b><span>재채기가 잦아져요</span>`, 2400, 'var(--gold)'); }
}
const end = (s) => { const c = s.charCodeAt(s.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 > 0 && c % 28 !== 8; }; // 받침이 있는지 (ㄹ은 '로')

// ---------- 숨은 자리 다시 보기 ----------
let rep = null;
function paintReveal() {
  if (!rep) return;
  const n = rep.spots.length, live = rep.spots.filter((s) => s.alive).length, gain = new Map((rep.rows || []).map((r) => [r.id, r.gain]));
  put($('why'), rep.why === 'all' ? '모두 찾았다!' : live ? `시간 끝! <span style="color:var(--main)">${live}명</span>은 끝까지 안 들켰어요` : '판이 끝났어요');
  const L = rep.spots.slice().sort((a, b) => b.alive - a.alive || (b.t || 0) - (a.t || 0)); // 오래 버틴 사람부터
  put($('spots'), L.map((s, i) => { const p = who(s.id), T = Rules.TYPES[s.as]; return `<div class="spot${s.alive ? ' live' : ''}" style="animation-delay:${(0.25 + i * 0.12).toFixed(2)}s"><div class="ic">${T ? icon(s.as) : `<svg viewBox="0 0 100 100"><path d="M14 100c0-21 14-31 36-31s36 10 36 31z" fill="${p.color}"/><circle cx="50" cy="42" r="27" fill="${p.color}"/></svg>`}</div><div class="cut"><b class="cut" style="color:${p.color}">${esc(p.name)}</b><small>${T ? T.name : '맨몸'} · ${esc(s.place || '')}</small></div><div class="t">${s.alive ? '끝까지!' : long(Math.round(s.t || 0)) + ' 버팀'}<small>${gain.has(s.id) ? '+' + gain.get(s.id) + '점' : ''}</small></div></div>`; }).join('') || '<div class="spot"><div class="ic">🙂</div><div class="cut"><b>숨은 사람이 없었어요</b></div></div>');
  if (!n) $('nextin').textContent = '';
  drawPlan();
}
function caption(t) { const c = $('caption'); if (t) c.textContent = t; c.classList.toggle('on', !!t); }

// ---------- 마지막 결과 ----------
let overKey = '';
function paintOver() {
  const L = state.last; if (!L || !L.rows.length) return; const key = JSON.stringify(L); if (key === overKey) return; overKey = key;
  const all1 = L.rows, top = all1[0], best = (k) => all1.reduce((a, b) => (b[k] > a[k] ? b : a), top), nm = (r) => `<b style="color:${r.color}">${esc(r.name)}</b>`, fun = [], f = best('finds'), h = best('live');
  const tops = all1.filter((r) => r.rank === 1); $('mvpk').textContent = tops.length > 1 ? '공동 우승' : '우승'; // (여럿이면 저마다 제 색으로, 길면 아래에서 작게)
  put($('mvpname'), tops.map((r) => `<span style="color:${r.color}">${esc(r.name)}</span>`).join(' · ')); $('mvpstat').textContent = `${top.score}점`;
  put($('final'), all1.map((r) => `<div class="row${r.rank === 1 ? ' first' : ''}"><span class="rk">${r.rank}</span><i class="blob" style="background:${r.color}"></i><span class="cut">${esc(r.name)}</span><small>${[r.finds ? `${r.finds}명 찾음` : '', r.live ? `끝까지 숨음 ${r.live}번` : ''].filter(Boolean).join(' · ')}</small><span class="pt">${r.score}점</span></div>`).join(''));
  fit($('mvpname'), 4.9, 1.8);
  if (f.finds) fun.push(`가장 많이 찾은 사람 ${nm(f)} ${f.finds}명`); if (h.live) fun.push(`가장 잘 숨은 사람 ${nm(h)} ${h.live}번 안 들킴`); put($('fun'), fun.map((t) => `<div>${t}</div>`).join(''));
}
function confetti(on) {
  const c = $('confetti'); if (!on) { c.textContent = ''; return; } if (c.firstChild) return;
  const cols = ['#4fe0b0', '#2f8bff', '#ffd23a', '#ff6cc4', '#a45cff', '#ff8a1a']; c.innerHTML = Array.from({ length: 70 }, (_, i) => `<i style="left:${(Math.random() * 100).toFixed(1)}%;background:${cols[i % 6]};animation-duration:${(3 + Math.random() * 3).toFixed(2)}s;animation-delay:${(-Math.random() * 6).toFixed(2)}s"></i>`).join('');
}

// ---------- 도면: 3D가 없을 때의 배경 · 숨은 자리 지도 ----------
let map = null;
function sketch(g, x0, x1, dim) { // 학교를 위에서 본 그림. 좌표는 m, x0~x1만
  const { rooms, boxes, bushes } = map, b0 = boxes.filter((b) => b.y0 < 1 && b.y0 + b.h > 1), rect = (b) => g.rect(b.x - b.sx / 2, b.z - b.sz / 2, b.sx, b.sz);
  g.save(); g.beginPath(); g.rect(x0, -map.d / 2, x1 - x0, map.d); g.clip();
  g.fillStyle = dim ? '#1a2029' : '#1d2a2c'; g.fillRect(x0, -map.d / 2, x1 - x0, map.d);
  for (const r of rooms) if (r[5] === 0) { g.fillStyle = r[0].includes('연못') ? '#1d3a52' : r[6] ? '#1f2f2e' : '#2b3044'; g.fillRect(r[1], r[3], r[2] - r[1], r[4] - r[3]); }
  g.fillStyle = '#275244'; for (const b of bushes) { g.beginPath(); g.arc(b.x, b.z, b.r, 0, 7); g.fill(); }
  g.fillStyle = '#3a4058'; g.beginPath(); for (const b of b0) if (!/wall|pier|col|pillar|trunk|hedge/.test(b.kind)) rect(b); g.fill();
  g.fillStyle = '#2f6350'; g.beginPath(); for (const b of b0) if (/hedge|boxwood|trunk/.test(b.kind)) rect(b); g.fill();
  g.fillStyle = dim ? '#5b627f' : '#7a82a4'; g.beginPath(); for (const b of b0) if (/wall|pier|col|pillar/.test(b.kind)) rect(b); g.fill();
  if (!dim) { g.fillStyle = 'rgba(244,242,234,.5)'; g.font = '900 1.7px ui-rounded, "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [t, x, z] of [['다산관', -24, 0.6], ['충무관', 24, 0.6], ['소나무 쉼터', 0, 11]]) g.fillText(t, x, z); }
  g.restore();
}
function fitCanvas(c) { const r = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * r), h = Math.round(c.clientHeight * r); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); return { g, w, h }; }
let planKey = '';
function drawPlan() {
  if (!map || shown === 'lobby' || document.body.classList.contains('s3d')) return;
  try {
    const key = [innerWidth, innerHeight, devicePixelRatio].join();
    if (key !== planKey) { planKey = key; const { g, w, h } = fitCanvas($('plan')), k = Math.max(w / map.w, h / map.d); g.translate(w / 2, h / 2); g.scale(k, k); sketch(g, -map.w / 2, map.w / 2, true); }
    if (shown !== 'reveal' || !rep) return;
    const { g, w, h } = fitCanvas($('spotmap')), z = Rules.ZONES[rep.zone] || Rules.ZONES.all, zw = z[2] - z[1], k = Math.min(w / zw, h / map.d), cx = (z[1] + z[2]) / 2, X = (x) => w / 2 + (x - cx) * k, Y = (y) => h / 2 + y * k, u = parseFloat(getComputedStyle(root).fontSize) * w / Math.max(1, $('spotmap').clientWidth);
    g.save(); g.translate(w / 2 - cx * k, h / 2); g.scale(k, k); sketch(g, z[1], z[2], false); g.restore();
    g.strokeStyle = 'rgba(79,224,176,.5)'; g.lineWidth = u * 0.14; g.strokeRect(X(z[1]), Y(-map.d / 2), zw * k, map.d * k);
    const F = (px) => `900 ${Math.round(px * u)}px ui-rounded, "SF Pro Rounded", "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const drawn = []; // 이름표가 겹치지 않게 아래로 조금씩 밀기
    for (const s of rep.spots) {
      const p = who(s.id), x = X(s.x), y = Y(s.z); g.beginPath(); g.arc(x, y, u * 0.62, 0, 7); g.fillStyle = p.color; g.fill(); g.lineWidth = u * 0.2; g.strokeStyle = s.alive ? '#4fe0b0' : '#fff'; g.stroke();
      const name = `${p.name}  ${Rules.levelOf(s.y) + 1}층`; g.font = F(1.05); const tw = g.measureText(name).width + u * 1.2, th = u * 1.75, lx = Math.max(tw / 2 + 2, Math.min(w - tw / 2 - 2, x)); let ly = y - u * 1.75; if (ly < th) ly = y + u * 1.75;
      for (let i = 0; i < 8 && drawn.some((q) => Math.abs(q[0] - lx) < (q[2] + tw) / 2 && Math.abs(q[1] - ly) < th * 1.05); i++) ly += th * 1.1; drawn.push([lx, ly, tw]);
      g.fillStyle = 'rgba(14,15,21,.86)'; g.beginPath(); if (g.roundRect) g.roundRect(lx - tw / 2, ly - th / 2, tw, th, u * 0.5); else g.rect(lx - tw / 2, ly - th / 2, tw, th); g.fill(); g.fillStyle = p.color; g.fillText(name, lx, ly + u * 0.06);
    }
  } catch (e) { console.warn('도면을 그릴 수 없음:', e && e.message); }
}

// ---------- 3D 무대 (stage.js) ----------
let G = null, ready = false, act = ''; // act: 지금 무대가 하고 있는 일
function flat(why) { if (why) console.warn('3D 대신 도면으로:', why); const g = G; G = null; ready = false; document.body.classList.remove('s3d'); try { if (g) g.stop(); } catch { /* 무시 */ } caption(null); drawPlan(); }
const call = (k, ...a) => { try { if (G && G[k]) return G[k](...a); } catch (e) { flat(e); } };
async function loadStage() {
  try { map = await (await fetch('/map.json')).json(); drawPlan(); } catch (e) { return console.warn('지도를 못 읽음:', e && e.message); }
  import('./props.js').then((m) => { props = m; iconOf.clear(); if (shown === 'reveal') { delete $('spots').dataset.h; paintReveal(); } }).catch((e) => console.warn('물건 그림 없이:', e && e.message));
  if (new URLSearchParams(location.search).has('flat')) return; // (시험용: /host?flat)
  try {
    const m = await import('./stage.js'); G = m.makeStage($('stage'), { map, Rules, sfx });
    if ((await G.prepare(!!(state && state.lite))) === false) return flat('준비 실패');
    ready = true; direct();
  } catch (e) { flat(e); }
}
// 3D가 보이는 동안만 도면을 감춤 (무대가 중간에 꺼지면 도면으로, 스스로 되살아나면 다시 3D로)
function paint3d() { const on = !!G && ready && act !== 'stop' && act !== '' && G.ok !== false, b = document.body.classList; if (on === b.contains('s3d')) return; b.toggle('s3d', on); call('resize'); drawPlan(); }
// 지금 단계에 맞는 장면. 숨고 찾는 동안에는 물건도 사람도 없는 학교 풍경만 (아무것도 새어 나가지 않게)
function direct() {
  if (!G || !ready || !state) return; const zone = state.zone;
  const want = shown === 'lobby' ? 'stop' : shown === 'reveal' && rep ? 'replay' + state.round + '/' + state.T0 : shown === 'over' ? 'over' : 'idle ' + zone; if (want === act) return; act = want;
  paint3d(); caption(null);
  if (want === 'stop') return call('stop');
  call('resize');
  if (want.startsWith('replay') && leftSec() > 4) { const mine = act; return call('replay', rep, { onCaption: (t) => { if (act === mine) caption(t); }, onDone: () => { if (act === mine) caption(null); } }); }
  if (want === 'over' && G.podium && state.last) return call('podium', state.last.rows);
  call('idle', { zone });
}
addEventListener('resize', () => { call('resize'); drawPlan(); });

// ---------- 서버 ----------
let ws = null, retry = 0, booted = false, lite = null;
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws.onopen = () => { retry = 0; $('net').classList.remove('on'); clock.off = null; send({ t: 'host' }); };
  ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } try { handle(m); } catch (e) { console.error(e); } };
  ws.onclose = () => { $('net').classList.add('on'); retry = Math.min(retry + 1, 6); setTimeout(connect, 500 * retry); };
  ws.onerror = () => { try { ws.close(); } catch { /* 무시 */ } };
}
function handle(m) {
  if (m.t === 'now') return clock.got(m.T);
  if (m.t === 'ev') return onEvent(m);
  if (m.t === 'replay') { rep = m; for (const p of m.players) if (!people.has(p.id)) people.set(p.id, p); if (shown === 'reveal') { paintReveal(); direct(); } return; }
  if (m.t !== 'state') return;
  state = m; clock.got(m.now); people.clear(); for (const [id, color, name] of m.gone) people.set(id, { id, color, name }); for (const p of m.players) people.set(p.id, p);
  if (m.mode !== shown) change(m.mode);
  if (m.mode === 'lobby') paintLobby(); else if (m.mode === 'over') paintOver(); else { paintSeekers(); paintCards(); if (m.mode === 'reveal') paintReveal(); }
  if (m.mode !== 'lobby') drawPlan();
  put($('roundn'), `${m.round} / ${m.rounds}판`); put($('zonen'), m.zone === 'all' ? '학교 전체' : esc((Rules.ZONES[m.zone] || [''])[0]) + ' 쪽');
  if (lite !== m.lite) { lite = m.lite; if (ready) call('setLite', lite); }
  if (!booted) { booted = true; setTimeout(loadStage, 300); } // (QR과 자리부터 보여 준 다음에)
  direct(); paintTime();
}
function change(mode) { // 단계가 바뀜
  const was = shown; shown = mode; secShown = ''; document.body.className = document.body.className.replace(/\bm-\w+/, 'm-' + mode); document.body.classList.toggle('ingame', mode !== 'lobby');
  $('banner').classList.remove('on'); confetti(mode === 'over');
  if (mode !== 'reveal') { rep = null; caption(null); }
  if (mode === 'hide' || mode === 'lobby') { $('feed').textContent = ''; overKey = ''; }
  if (!was) return; // (화면을 막 열었을 때는 소리 · 글자 없이)
  if (mode === 'hide') sfx.ui(); else if (mode === 'seek') { sfx.go(); banner('<b>찾으러 간다!</b><span>이제 술래가 눈을 떴어요</span>', 2000, 'var(--main)'); } else if (mode === 'reveal') { if (state.hidden) sfx.lose(); else sfx.win(); } else if (mode === 'over') sfx.win();
}
connect();
setInterval(() => { paintTime(); paint3d(); }, 50); // (화면 그리기와 따로: 3D가 느려도 시계는 제때)
window.__hide = { get state() { return state; }, get G() { return G; }, get rep() { return rep; }, get act() { return act; }, send, handle, flat, clock }; // (화면 시험용)
