// HIDE PARTY 판 진행 · 판정. 서버(server.js)와 시험 도구(tools/botsim.js)가 같이 써요. 숫자는 public/rules.js, 물건 자리는 layout.js, 봇의 머리는 bots.js.
// 여기에는 통신이 없고 계산만 있어요. step()을 부르면 1/60초씩 흘러가요.
// 사람의 움직임은 저마다 자기 폰이 계산해서 자리를 알려 줌(move) → 조작이 늦게 느껴지지 않음. 찾았는지 · 땡인지 · 변신은 전부 여기서 정함.
//
// 시간 값: w.now · w.t0 · f.at · f.noiseAt 는 서버 시계(ms). f.stun · f.cd · f.turn · f.morphCd · f.whisCd 는 '남은 초'(0보다 크면 아직). f.foundT 는 찾기가 시작된 뒤 버틴 초.
// 빈자리 규칙 (누가 나가거나 폰이 끊겼을 때)
//  - 숨은 사람이 나가면 그 판에서 빠짐. 10초 넘게 소식이 없으면(off) 자리는 그대로 두되(찾을 수도 있고, 돌아오면 이어서 숨음) '남은 사람'으로 안 침 → 그 사람 때문에 판이 안 끝나는 일이 없음
//  - 끊긴 사람만 숨어 있으면 25초까지는 기다려 보고(전화 한 통 · 화면 잠금), 그래도 안 오면 '연결이 끊겨서 끝남'(gone). 정말로 다 찾은 것(all)과 다르고 '모두 찾음' 점수도 없음
//  - 술래가 한 명도 안 남으면 숨은 사람 하나가 대신 술래가 됨: 봇이 있으면 봇, 없으면 처음 술래를 가장 덜 해 본 사람. 그때까지 버틴 점수는 그대로 받고, 3초 뒤에 움직임
//  - 대신할 사람이 없으면(숨은 사람이 한 명뿐) 그 판은 거기서 끝나고(술래 폰이 끊긴 것이면 25초까지 기다려 봄) 남은 사람은 끝까지 버틴 것으로 침
//  - 모두가 한꺼번에 조용하면 와이파이 탓이라 누구를 술래로 바꾸지 않고 기다림
'use strict';
const R = require('./public/rules.js'), N = require('./nav.js'), Lay = require('./layout.js'), B = require('./bots.js');
const { P, TYPES, clamp, wrap } = R;
const H = 1 / 60, HIST = 64, BACK_MS = 800; // 계산 간격 · 되감기용 기록(1초 남짓) · 판정할 때 되감는 한계
const OFF_MS = 10000;   // 이만큼 소식이 없는 폰은 없는 사람으로 침
const LONE_MS = 25000;  // 그 폰이 없으면 판이 끝나 버릴 때는 이만큼까지 기다려 봄
const LOAD_MS = 5000;   // 막 접속한 폰은 학교를 짓느라 자리를 못 보내므로 이만큼 더 봐 줌
const QUIET_MS = 3000;  // 이만큼 조용한 폰은 지금 못 하고 있는 것으로 보고 술래로 안 뽑음
const LATE = 8;         // 숨는 시간이 이만큼(초)도 안 남았을 때 들어오면 숨을 틈이 없으므로 술래로 (숨는 시간이 아주 짧은 판에서는 그 0.4배)
const GRACE = 350;      // 멈춤(땡 · 잡힘)이 폰에 전해지기까지 걸어간 만큼은 봐 줌 (ms)
const REC = 15;         // 다시 보기 기록: 15칸마다 = 1초에 4번
const TAU = Math.PI * 2, r2 = (v) => Math.round(v * 100) / 100;

function createWorld(map) {
  const W = R.makeWorld(map), w = {
    W, nav: N.build(W),
    mode: 'lobby',   // lobby(대기실) → hide(숨기) → seek(찾기) → reveal(숨은 자리 보기) → hide … → over(결과)
    now: 0, t0: 0, dur: 0, // 서버 시계(ms) · 지금 단계가 시작된 때 · 지금 단계의 길이(초, 대기실 · 결과는 0)
    tick: 0, rnd: Math.random, // rnd를 R.rng(번호)로 바꾸면 똑같은 판이 다시 나옴 (시험용)
    set: { rounds: 3, hide: P.HIDE, seek: P.SEEK, seekers: 0, zone: 'auto', morph: true },
    list: [], props: [], zone: 'all', half: null, len: P.SEEK, round: 0, rounds: 0, order: 0,
    blocks: [],      // 물건처럼 길을 막는 사람들 (변신한 사람)
    rows: null, spots: null, why: null, rec: null, next: null, ev: [],
  };
  ground(w, 'all', Lay.lobby(W)); return w;
}
// 이번 판의 구역과 물건을 놓음
function ground(w, zone, props) {
  R.setZone(w.W, zone); w.zone = w.W.zone; R.setProps(w.W, []);
  w.props = props;
  R.setProps(w.W, w.props); N.mark(w.nav); w.byId = new Map(w.props.map((p) => [p.id, p])); w.seat = null; w.blocks = [];
  B.round(w);
}
const playing = (w) => w.mode === 'hide' || w.mode === 'seek';
const human = (f) => !f.bot, quiet = (w, f, ms) => !f.bot && w.now - f.heard > ms;
// 지금 들어오는 사람이 맡을 역할
const joinRole = (w) => (w.mode === 'lobby' ? 'hide' : w.mode === 'hide' ? (w.dur - since(w) < Math.min(LATE, w.dur * 0.4) ? 'seek' : 'hide') : w.mode === 'seek' ? 'seek' : 'wait');
function add(w, id, opt) {
  const f = {
    id, bot: opt && opt.bot ? B.newBot(opt.bot) : null,
    role: 'hide', first: false, // hide · seek · turn(방금 잡힘) · wait(다음 판부터)
    s: 0,              // 태어난 번호. 폰이 보낸 것이 이 번호가 아니면 버림
    x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, air: false, yaw: 0, pitch: 0, sit: false,
    as: -1, rot: 0,    // 변신한 물건 종류 · 물건 방향
    stun: 0, cd: 0, turn: 0, morphCd: 0, whisCd: 0, noiseAt: 0, warned: false,
    miss: 0, missT: -1e9, // 땡을 잇달아 맞은 수 · 마지막으로 맞은 때
    score: 0, gain: 0, finds: 0, lives: 0, // 점수 · 이번 판 점수 · 찾은 수 · 끝까지 안 들킨 판 수 (한 경기 동안)
    alive: false, foundT: null, by: null, spot: null, hid: false,
    firsts: w.list.length ? Math.min(...w.list.map((o) => o.firsts)) : 0, lastFirst: -1, // 처음 술래를 한 횟수 (경기가 바뀌어도 이어짐) · 마지막으로 한 판. 늦게 온 사람이 연달아 걸리지 않게 남들만큼 한 것으로 침
    off: false, offT: 0, at: 0, heard: w.now, // off: 폰 소식이 끊김 · at: 지금 자리를 잰 때 · heard: 마지막 소식이 온 때
    lock: 0, tagT: 0, bad: 0, hist: [],
  };
  w.list.push(f);
  f.role = joinRole(w); if (w.mode === 'hide' && f.role === 'hide') hideIn(f);
  seat(w, f, f.role === 'seek');
  if (playing(w)) w.ev.push({ k: 'role', id: f.id, role: f.role });
  return f;
}
function remove(w, id) {
  const i = w.list.findIndex((f) => f.id === id); if (i < 0) return; w.list.splice(i, 1);
  if (w.rec) delete w.rec.tracks[id];
  if (!w.list.length && w.mode !== 'lobby') return toLobby(w); // 다 나감
  if (playing(w)) check(w);
}
const get = (w, id) => w.list.find((f) => f.id === id) || null;
const hideIn = (f) => { f.hid = f.alive = true; f.foundT = f.by = f.spot = null; };
function setBotLevel(f, level) { if (f && f.bot) B.setLevel(f.bot, level); }

// ---------- 태어나는 자리: 소나무 쉼터 ----------
// 숨는 사람은 쉼터 가운데에 흩어져 바깥을 보고, 술래는 몇 m 떨어진 나무 옆에. taken: 이미 선 사람들
function seat(w, f, seek, taken) {
  if (!w.seat) w.seat = w.nav.nodes.filter((n) => n.y < 0.1 && !w.nav.off[n.k] && Math.abs(n.x) < 7 && n.z > 4 && n.z < 18.4 && R.bushAt(w.W, n.x, n.z, 0) < 0);
  const cz = seek ? 14.8 : 7.2, T = taken || w.list.filter((o) => o !== f && o.y < 1); let best = null, bs = -1e9;
  for (const n of w.seat) {
    if (seek ? n.z < 11.8 || Math.abs(n.x) > 5 : n.z > 11.5) continue;
    let d = 3.2; for (const o of T) d = Math.min(d, Math.hypot(o.x - n.x, o.z - n.z)); // 서로 3m쯤 떨어지면 충분
    const s = d * 2 - Math.hypot(n.x, n.z - cz) * 0.3 + w.rnd() * 0.6; if (s > bs) { bs = s; best = n; }
  }
  if (!best) best = { x: 0, y: 0, z: 7 };
  put(w, f, best.x, 0, best.z, openYaw(w, best.x, best.z, cz));
}
// 처음 보는 방향: 바깥쪽이면서 앞이 트인 쪽. 절반만 쓰는 판에서는 건물 쪽으로 조금 더
function openYaw(w, x, z, cz) {
  const side = w.zone === 'dasan' ? -2.5 : w.zone === 'chungmu' ? 2.5 : 0, home = Math.atan2(x + side + 0.01, z - cz); let best = home, bs = -1;
  for (let k = 0; k < 16; k++) { const a = home + k * TAU / 16, v = R.cast(w.W, x, 1.2, z, Math.sin(a), 0, Math.cos(a), 12) + 5 * Math.cos(a - home); if (v > bs + 1e-9) { bs = v; best = a; } }
  return wrap(best);
}
function put(w, f, x, y, z, yaw) {
  f.x = x; f.y = y; f.z = z; f.yaw = yaw; f.pitch = 0; f.vx = f.vz = f.vy = 0; f.air = false; f.sit = false; f.as = -1; f.rot = 0;
  f.stun = f.cd = f.turn = f.morphCd = f.whisCd = 0; f.s++; f.at = w.now; f.bad = 0; f.hist.length = 0; mark(f, w.now);
  if (f.bot) B.reset(w, f); else w.ev.push({ k: 'spawn', id: f.id, s: f.s, x: r2(x), y: r2(y), z: r2(z), yaw: r2(yaw) });
}

// ---------- 진행 ----------
const setMode = (w, mode, dur) => { w.mode = mode; w.t0 = w.now; w.dur = dur; w.ev.push({ k: 'mode', mode }); };
function toLobby(w) {
  w.mode = 'lobby'; w.round = 0; w.rows = w.spots = w.why = w.rec = w.next = null; ground(w, 'all', Lay.lobby(w.W));
  w.ev.push({ k: 'round' }); setMode(w, 'lobby', 0);
  const T = []; for (const f of w.list) { f.role = 'hide'; f.first = f.off = f.alive = f.hid = false; f.score = f.gain = f.finds = f.lives = 0; f.foundT = f.by = f.spot = null; seat(w, f, false, T); T.push(f); }
}
function startMatch(w) {
  if (w.list.length < 2 || (w.mode !== 'lobby' && w.mode !== 'over')) return false;
  w.round = 0; w.rounds = w.set.rounds || R.roundsFor(w.list.length, w.set.seekers); w.half = w.next = w.rows = null;
  for (const f of w.list) f.score = f.gain = f.finds = f.lives = 0;
  startRound(w); return true;
}
// 구역. 자동: 5명까지는 건물 한 채씩 번갈아(half), 더 많으면 전부
const zoneKind = (w) => { const z = w.set.zone; return z === 'all' || (z === 'auto' && !R.halfFor(w.list.length)) ? 'all' : z !== 'auto' && z !== 'half' && R.ZONES[z] ? z : 'half'; };
// 다음 판의 구역과 물건을 고름. 물건 고르기는 0.1초쯤 걸려서, 아무도 안 움직이는 '숨은 자리 보기' 때 미리 해 둠
function draw(w) {
  const kind = zoneKind(w), zone = kind !== 'half' ? kind : (w.half = w.half ? (w.half === 'dasan' ? 'chungmu' : 'dasan') : w.rnd() < 0.5 ? 'dasan' : 'chungmu');
  return { kind, zone, props: Lay.pick(w.W, w.rnd, { zone }) };
}
function startRound(w) {
  const n = w.list.length, q = w.next && w.next.kind === zoneKind(w) ? w.next : draw(w); w.next = null;
  w.len = Math.round(w.set.seek * (w.set.morph ? 1 : P.BODY_K)); // 이번 판의 찾는 시간
  w.round++; w.order++; w.mode = 'hide'; w.spots = w.why = null; ground(w, q.zone, q.props);
  const L = w.list.map((f) => ({ f, q: quiet(w, f, QUIET_MS) ? 1 : 0, r: w.rnd() + (f.lastFirst === w.order - 1 ? 1 : 0) })).sort((a, b) => a.q - b.q || a.f.firsts - b.f.firsts || a.r - b.r); // 덜 해 본 사람부터 (같으면 지난 판에 안 한 사람). 폰이 조용한 사람은 맨 뒤 → 아무도 안 찾는 판이 없게
  const k = clamp(w.set.seekers || R.seekersFor(n), 1, Math.max(1, L.filter((o) => !o.q).length - 1));
  L.forEach(({ f }, i) => { f.first = i < k; f.role = f.first ? 'seek' : 'hide'; if (f.first) { f.firsts++; f.lastFirst = w.order; } });
  w.ev.push({ k: 'round' }); setMode(w, 'hide', w.set.hide);
  w.rec = { t0: w.now, tracks: {}, ev: [] };
  const T = [];
  for (const { f } of L) { f.gain = f.miss = 0; f.missT = -1e9; f.off = false; f.heard = Math.max(f.heard, w.now); f.alive = f.hid = false; f.foundT = f.by = f.spot = null; if (!f.first) hideIn(f); seat(w, f, f.first, T); T.push(f); }
  record(w, true);
}
function startSeek(w) {
  setMode(w, 'seek', w.len);
  for (const f of w.list) { f.heard = Math.max(f.heard, w.now); if (f.role === 'hide') { f.warned = false; f.noiseAt = w.now + P.NOISE * 1000 * (0.55 + w.rnd() * 0.6); } } // 첫 재채기는 저마다 다른 때에
  if (w.dur <= P.LAST) last(w);
  check(w);
}
const every = (w, late) => (late || w.dur - since(w) <= P.LAST ? P.NOISE_LAST : P.NOISE) * 1000 * (0.9 + w.rnd() * 0.2);
const since = (w) => (w.now - w.t0) / 1000;
function last(w) { // 막판: 재채기가 잦아짐. 이미 정해진 것도 당기되, 미리 알려 줄 시간은 남김
  w.ev.push({ k: 'last' });
  for (const f of w.list) if (f.role === 'hide' && !f.warned) f.noiseAt = Math.min(f.noiseAt, w.now + (P.NOISE_WARN + 0.5 + w.rnd() * (P.NOISE_LAST - 1)) * 1000);
}
const hiders = (w) => w.list.filter((f) => f.role === 'hide' && !f.off);
const left = (w) => hiders(w).length || w.list.filter((f) => f.role === 'hide').length; // 화면에 보여 줄 남은 사람 수 (끊긴 사람만 남아서 기다리는 동안은 그 사람들)
// 누가 잡히거나 나가거나 끊겼을 때, 그리고 찾는 동안 0.5초마다: 판이 계속될 수 있는지
function check(w) {
  if (!playing(w)) return; const h = hiders(w), its = w.list.filter((f) => f.role === 'seek' || f.role === 'turn'), back = (L) => L.some((f) => f.off && !quiet(w, f, LONE_MS)); // back: 곧 돌아올지도 모르는 끊긴 폰이 있는지
  if (!h.length) { // 끊긴 사람만 남았으면 조금 기다려 봄. 정말로 다 찾았을 때만 'all'
    if (its.length && back(w.list.filter((f) => f.role === 'hide'))) return;
    const H = w.list.filter((f) => f.hid); return endRound(w, H.length && H.every((f) => !f.alive) ? 'all' : 'gone');
  }
  if (its.some((f) => !f.off)) return;
  const here = h.filter((f) => !quiet(w, f, QUIET_MS)); if (back(its) && (h.length < 2 || !here.length)) return; // (대신할 사람이 없거나, 모두 한꺼번에 조용함)
  if (h.length < 2) return endRound(w, 'time');
  const bots = h.filter((f) => f.bot), L = bots.length ? bots : here.length ? here : h, least = Math.min(...L.map((f) => f.firsts)), C = L.filter((f) => f.firsts === least), f = C[Math.floor(w.rnd() * C.length)];
  f.firsts++; f.lastFirst = w.order; f.first = true; f.hid = f.alive = false; if (w.mode === 'seek') survive(w, f, since(w));
  if (w.mode === 'hide') { f.role = 'seek'; seat(w, f, true); } else caught(w, f); w.ev.push({ k: 'role', id: f.id, role: f.role });
}
const earn = (f, n) => { f.gain += n; f.score += n; };
// 버틴 만큼 점수
const survive = (w, f, sec) => { f.foundT = Math.round(clamp(sec, 0, w.len) * 10) / 10; earn(f, Math.round(150 * clamp(sec / w.len, 0, 1) * P.PT_SEC)); };
const placeOf = (W, x, y, z) => { const p = R.placeOf(W, x, y, z); return p === W.map.outName ? R.areaOf(W, x, y, z) : p; }; // 방 이름, 밖이면 '다산관 앞마당'처럼
const spotOf = (w, f, as) => ({ id: f.id, as, place: placeOf(w.W, f.x, f.y, f.z), x: r2(f.x), y: r2(f.y), z: r2(f.z) });
function endRound(w, why) {
  const sec = w.mode === 'seek' ? (why === 'time' ? w.len : since(w)) : 0;
  for (const f of w.list) if (f.role === 'hide' && f.hid) {
    f.spot = spotOf(w, f, f.as); if (!f.off) { f.lives++; if (sec) earn(f, P.PT_LIVE); } if (sec) survive(w, f, f.off ? f.offT : sec); else f.foundT = 0;
  }
  if (why === 'all') for (const f of w.list) if (f.first) earn(f, P.PT_ALL);
  // t = 찾기가 시작된 뒤 버틴 초 · off = 들킨 것이 아니라 폰이 끊겨서 빠진 사람
  w.spots = w.list.filter((f) => f.hid && f.spot).map((f) => Object.assign({}, f.spot, { alive: f.alive && !f.off, off: f.alive && f.off, t: f.foundT, by: f.by })).sort((a, b) => a.t - b.t);
  w.why = why; w.rows = table(w); if (w.rec) { record(w, true); w.rec.len = r2((w.now - w.rec.t0) / 1000); }
  w.ev.push({ k: 'end', why, spots: w.spots, rows: w.rows }); setMode(w, 'reveal', R.revealFor(w.spots.length));
}
function afterReveal(w) {
  if (w.round < w.rounds && w.list.length >= 2) return startRound(w);
  w.rows = table(w); setMode(w, 'over', 0); w.ev.push({ k: 'over', rows: w.rows });
}
// 순위: 점수 순, 같으면 같은 등수. gain = 이번 판 점수, finds · live = 이번 경기에서 찾은 사람 수 · 끝까지 버틴 판 수
const table = (w) => rank(w.list.map((f) => ({ id: f.id, score: f.score, gain: f.gain, finds: f.finds, live: f.lives })));
function rank(rows) {
  rows.sort((a, b) => b.score - a.score || b.gain - a.gain);
  rows.forEach((r, i) => { const q = rows[i - 1]; r.rank = q && q.score === r.score ? q.rank : i + 1; });
  return rows;
}

// ---------- 몸 크기 ----------
const bodyR = (f) => (f.as >= 0 ? Math.max(TYPES[f.as].r, 0.3) : P.R), bodyH = (f) => (f.as >= 0 ? TYPES[f.as].h : f.sit ? P.SIT_H : P.H);
const eyeH = (f) => (f.sit ? P.SIT_EYE : P.EYE);
const others = (w, f) => w.blocks.filter((b) => b.id !== f.id);
// 몸 크기가 바뀔 때: 그 자리에 안 들어가면 살짝 밀어낸 자리 [x, z] (아무 데도 안 되면 null)
function fit(w, f, r, h) {
  const W = w.W, more = others(w, f), ok = (x, z) => { const o = R.push(W, x, z, f.y, r, h, more, [0, 0]); return !R.bodyHit(W, o[0], o[1], f.y, r * 0.69, h) && Math.hypot(o[0] - f.x, o[1] - f.z) < 1.3 && Math.abs(R.floorAt(W, o[0], o[1], f.y) - f.y) <= P.STEP && R.clear(W, f.x, f.y + 0.6, f.z, o[0], f.y + 0.6, o[1]) ? o : null; };
  let o = ok(f.x, f.z); if (o) return o;
  for (let q = 0.25; q <= 1; q += 0.25) for (let k = 0; k < 8; k++) if ((o = ok(f.x + Math.sin(k * TAU / 8) * q, f.z + Math.cos(k * TAU / 8) * q))) return o;
  return null;
}
function resize(w, f, as) { // 몸을 바꿈. 멀리 밀렸을 때만 폰에 자리를 다시 알려 줌 (조금은 폰도 똑같이 스스로 밀려남)
  const r = as >= 0 ? Math.max(TYPES[as].r, 0.3) : P.R, h = as >= 0 ? TYPES[as].h : P.H, o = fit(w, f, r, h); if (!o && as >= 0) return false;
  const d = o ? Math.hypot(o[0] - f.x, o[1] - f.z) : 0; if (o) { f.x = o[0]; f.z = o[1]; }
  f.as = as; f.sit = false; f.vx = f.vz = 0; mark(f, Math.max(w.now, f.at));
  if (d > 0.25 && human(f)) w.ev.push({ k: 'spawn', id: f.id, s: ++f.s, x: r2(f.x), y: r2(f.y), z: r2(f.z), yaw: r2(f.yaw) });
  return true;
}

// ---------- 사람: 폰이 알려 준 자리 ----------
// 자리는 빠른 길로 와서 가끔 빠지고, 버튼(확실한 길)과 순서가 뒤바뀔 수 있음 → 자리마다 폰이 잰 시각 T(서버 시계에 맞춘 것)가 있어서 옛것은 버리고, 띄엄띄엄 와도 그 사이를 시각대로 이음.
// now = 이 소식이 온 서버 시각
function move(w, f, m, now) {
  hear(w, f); if (m.s !== f.s || f.role === 'wait') return false; // (자리는 버려도 폰이 살아 있다는 소식이기는 함)
  return take(w, f, m, now);
}
const hear = (w, f) => { f.heard = w.now; f.off = false; };
const hello = (w, f) => { hear(w, f); f.heard += LOAD_MS; }; // 폰이 (다시) 접속함
// 컴퓨터가 ms만큼 멈췄다 깨어남. 시계는 그만큼 건너뛰되(폰들이 맞춰 둔 시계와 어긋나지 않게) 판은 멈춘 데서 이어 감 → 그동안 모두가 조용했던 것 · 지나가 버린 시간으로 안 침
function skip(w, ms) {
  w.now += ms; w.t0 += ms; if (w.rec) w.rec.t0 += ms;
  for (const f of w.list) { f.heard += ms; f.noiseAt += ms; f.missT += ms; } if (w.dur > 0) w.ev.push({ k: 'mode', mode: w.mode });
}
// 움직일 수 없는 때 (보는 방향만 바뀜). 잡히거나 땡인 것을 폰이 알기 전에 걸어간 만큼은 봐 줌
const frozen = (w, f, T) => (w.mode === 'hide' && f.role === 'seek') || ((f.stun > 0 || f.role === 'turn') && T > f.lock);
// 그 시각에 거기 있을 수 있는지: 뛰는 속도 + 넉넉히 2m. 위로는 계단만큼, 아래로는 떨어질 수 있으니 상관없음
const near = (f, x, y, z, T) => { const d = Math.abs(T - f.at); return Math.hypot(x - f.x, z - f.z) <= 2 + 0.0078 * d && y - f.y <= 1.2 + 0.006 * d; };
function take(w, f, m, now) {
  const T = Math.min(m.T, now), W = w.W; if (!(T > f.at)) return false;
  const t0 = f.at, x0 = f.x, y0 = f.y, z0 = f.z, w0 = f.yaw, p0 = f.pitch; let x = m.x, y = m.y, z = m.z;
  if (m.sit !== undefined) f.sit = f.as < 0 && !!m.sit; // (버튼 소식에는 앉았는지가 없음)
  if (frozen(w, f, T)) { x = x0; y = y0; z = z0; }
  else {
    const r = bodyR(f), out = Math.max(W.x0 - x, x - W.x1, Math.abs(z) - W.hd); y = Math.max(0, y);
    if (out > 0.6 || !near(f, x, y, z, T)) { f.at = T; f.bad = 0; w.ev.push({ k: 'spawn', id: f.id, s: ++f.s, x: r2(x0), y: r2(y0), z: r2(z0), yaw: r2(m.yaw) }); return false; } // 말이 안 되는 자리면 제자리로
    x = clamp(x, W.x0 + r * 0.9, W.x1 - r * 0.9); z = clamp(z, -W.hd + r * 0.9, W.hd - r * 0.9);
    if (R.bodyHit(W, x, z, y + 0.1, r * 0.5, Math.min(0.9, bodyH(f)))) { // 벽 속: 잠깐이면 그 자리는 못 본 것으로 하고, 이어지면 제자리로
      x = x0; y = y0; z = z0; if (++f.bad > 25) { f.bad = 0; f.at = T; w.ev.push({ k: 'spawn', id: f.id, s: ++f.s, x: r2(x), y: r2(y), z: r2(z), yaw: r2(m.yaw) }); return false; }
    } else f.bad = 0;
  }
  const n = clamp(Math.ceil((T - t0) / (H * 1000)), 1, HIST), dy = wrap(m.yaw - w0), pitch = clamp(m.pitch || 0, -1.55, 1.55);
  for (let i = 1; i <= n; i++) { const k = i / n; f.x = x0 + (x - x0) * k; f.y = y0 + (y - y0) * k; f.z = z0 + (z - z0) * k; f.yaw = wrap(w0 + dy * k); f.pitch = p0 + (pitch - p0) * k; mark(f, t0 + (T - t0) * k); }
  f.at = T; return true;
}
function mark(f, t) { const L = f.hist, e = L.length >= HIST ? L.shift() : {}; e.t = t; e.x = f.x; e.y = f.y; e.z = f.z; e.as = f.as; e.sit = f.sit; e.id = f.id; L.push(e); }
// 그 시각에 있던 자리. 소식이 거기까지 안 왔으면 폰들이 그리는 것처럼 마지막 속도로 잠깐 더 나아간 자리
function at(o, t) {
  const L = o.hist, e = L[L.length - 1]; if (!e) return o;
  if (t < e.t) { let i = L.length - 1; while (i > 0 && L[i - 1].t + L[i].t > 2 * t) i--; return L[i]; }
  const b = L[Math.max(0, L.length - 5)], d = e.t - b.t, k = d > 1 ? Math.min(t - e.t, 160) / d : 0; if (o.bot || k <= 0) return e;
  return { t, id: o.id, x: e.x + (e.x - b.x) * k, y: e.y, z: e.z + (e.z - b.z) * k, as: e.as, sit: e.sit };
}

// ---------- 찾았다! ----------
// 눈에서 물건까지 손이 닿는지: 겉까지의 거리 · 보는 쪽 · 가려지지 않았는지. loose = 움직이는 사람에게 봐 주는 폭(m)
function touch(W, ex, ey, ez, yaw, c, reach, loose) {
  const dx = c.x - ex, dz = c.z - ez, m = Math.hypot(dx, dz) || 1e-6, hd = Math.max(0, m - c.r), vy = Math.max(0, c.y - ey, ey - c.y - c.h);
  if (Math.hypot(hd, vy) > reach) return false;
  if (m > 0.9 && Math.abs(wrap(Math.atan2(dx, dz) - yaw)) > 0.4 + Math.atan2(c.r + loose, m)) return false;
  const px = -dz / m, pz = dx / m, W0 = c.r * 0.85, W1 = c.r + loose;
  for (const o of loose ? [0, W0, -W0, W1, -W1] : [0, W0, -W0]) for (const h of [0.9, 0.5, 0.12]) if (R.clear(W, ex, ey, ez, c.x + px * o, c.y + c.h * h, c.z + pz * o)) return true;
  return false;
}
// 폰이 '이것을 겨누고 눌렀다'고 알림. id = 물건 번호('p3') · 사람 번호 · null. see = 그 폰이 상대마다 얼마나(ms) 늦춰서 그리고 있었는지 [id, ms, …] → 그때 그 화면에 보이던 자리로 되감아 판정
// 폰과 서버가 어긋난 것은 술래 탓이 아님: 사람을 겨눴는데 안 맞으면 허공(poke)일 뿐 땡이 아님. 땡은 진짜 물건이 정말로 닿는 거리에 있을 때만
function tag(w, f, m, now) {
  if (m.s !== f.s || w.mode !== 'seek' || f.role !== 'seek') return null;
  hear(w, f);
  const T = Math.min(m.T, now); if (!(T > f.tagT)) return null; // (같은 것이 두 번 오거나 뒤바뀌어 온 것)
  if (f.stun > 0.12 || (f.tagT && T - f.tagT < P.POKE * 800)) return null; // 누르는 간격은 폰이 잰 시각으로 (와이파이가 두 번을 붙여 보내도 괜찮게)
  if (!f.bot) { take(w, f, m, now); if (m.s !== f.s) return null; }
  f.tagT = T;
  const sure = f.bot || near(f, m.x, m.y, m.z, T), me = sure ? m : f, ex = me.x, ez = me.z, ey = me.y + eyeH(f), id = m.id;
  const poke = () => { f.cd = P.POKE; w.ev.push({ k: 'poke', id: f.id }); return 'poke'; };
  if (id === null || id === undefined) return poke();
  const q = w.byId.get(id);
  if (q) {
    if (!sure || !touch(w.W, ex, ey, ez, m.yaw, R.shapeProp(q), P.REACH + 0.25, 0)) return poke();
    f.miss = w.now - f.missT < P.MISS * 1000 ? f.miss + 1 : 0; f.missT = w.now; const sec = r2(P.STUN + Math.min(f.miss * P.STUN_UP, P.STUN_MAX - P.STUN)); // 아무거나 마구 찌르면 점점 오래 멈춤
    f.stun = f.cd = sec; f.lock = w.now + GRACE; f.vx = f.vz = 0; log(w, { k: 'wrong', id: f.id, pid: q.id, type: q.type }); w.ev.push({ k: 'wrong', id: f.id, pid: q.id, type: q.type, sec }); return 'wrong';
  }
  const o = get(w, id); if (!o || o === f || o.role !== 'hide') return poke(); // (조금 전에 다른 술래가 먼저 찾은 사람도 여기로)
  let lag = 80; const v = m.see || []; for (let i = 0; i + 1 < v.length; i += 2) if (v[i] === o.id) lag = v[i + 1];
  const t = clamp(T - clamp(lag, 0, BACK_MS), now - BACK_MS, now), hit = (p) => touch(w.W, ex, ey, ez, m.yaw, R.shapeOf(p), P.REACH + 0.6, 0.45);
  if (!(hit(at(o, t)) || hit(at(o, t - 70)) || hit(at(o, t + 70)))) return poke();
  f.cd = P.POKE; found(w, f, o); return 'found';
}
function found(w, f, o) {
  const as = o.as; o.spot = spotOf(w, o, as); o.alive = false; o.by = f.id; survive(w, o, since(w)); f.finds++; earn(f, P.PT_FIND);
  caught(w, o);
  const e = { k: 'found', id: o.id, by: f.id, as, x: o.spot.x, y: o.spot.y, z: o.spot.z, place: o.spot.place, left: left(w) };
  w.ev.push(e); log(w, { k: 'found', id: o.id, by: f.id, as, x: e.x, y: e.y, z: e.z, place: e.place });
  if (f.bot) B.found(w, f, o); check(w);
}
// 잡힘: 제 모습으로 돌아와 3초 멈췄다가 술래가 됨
function caught(w, o) { o.role = 'turn'; o.turn = P.TURN; o.lock = w.now + GRACE; if (o.as >= 0) resize(w, o, -1); o.sit = false; o.vx = o.vz = 0; if (o.bot) B.reset(w, o); }

// ---------- 변신 · 소리 ----------
const canMorph = (w, f) => f.role === 'hide' && (playing(w) || w.mode === 'lobby');
// m.id = 베낄 진짜 물건 번호 또는 변신해 있는 다른 사람 번호
function morph(w, f, m, now) {
  if (m.s !== f.s || !canMorph(w, f) || !w.set.morph || f.morphCd > 0.15) return false; hear(w, f);
  const p = w.byId.get(m.id), o = p ? null : get(w, m.id); if (!p && (!o || o === f || o.as < 0 || o.role !== 'hide')) return false;
  const c = p ? R.shapeProp(p) : R.shapeOf(o), as = p ? p.type : o.as, slack = p ? 0.5 : 1; // (움직이는 사람을 베낄 때는 조금 더 봐 줌)
  if (Math.hypot(Math.max(0, Math.hypot(c.x - f.x, c.z - f.z) - c.r), Math.max(0, c.y - f.y - P.EYE, f.y - c.y - c.h)) > P.COPY + slack) return false;
  const yaw = Math.atan2(c.x - f.x, c.z - f.z); if (![P.EYE, P.SIT_EYE].some((h) => touch(w.W, f.x, f.y + h, f.z, yaw, c, P.COPY + 2, 0.2))) return false;
  if (!resize(w, f, as)) return false;
  f.rot = wrap(p ? p.rot : o.rot); f.morphCd = P.MORPH_CD; w.blocks = blocks(w);
  const e = { k: 'morph', id: f.id, as, rot: r2(f.rot) }; w.ev.push(e); log(w, e); return true;
}
function unmorph(w, f) {
  if (f.as < 0 || !canMorph(w, f)) return false; hear(w, f);
  resize(w, f, -1); f.morphCd = P.MORPH_CD; w.blocks = blocks(w); w.ev.push({ k: 'unmorph', id: f.id }); log(w, { k: 'unmorph', id: f.id }); return true;
}
function rot(w, f, d) {
  if (f.as < 0 || !canMorph(w, f) || !Number.isFinite(d) || !d) return false; hear(w, f);
  f.rot = wrap(f.rot + clamp(Math.round(d) || Math.sign(d), -4, 4) * R.ROT); w.ev.push({ k: 'rot', id: f.id, rot: r2(f.rot) }); return true;
}
// 휘파람: 찾는 동안 술래가 가까이 있을 때(= 심장이 뛸 때) 불어야 점수가 있음. 멀리서 · 대기실에서는 그냥 불어 보기. 재채기는 그것대로 남 → 틈날 때마다 부는 것은 손해, 용감하게 부는 것만 조금 이득
// (폰의 심장 소리와 같은 거리 재기. 술래가 폰에 조금 늦게 보이는 만큼 1m 봐 줌)
const heartbeat = (w, f) => w.list.some((o) => o.role === 'seek' && Math.hypot(o.x - f.x, o.z - f.z, o.y - f.y, (o.y - f.y) * 1.6) < P.NEAR + 1);
function whistle(w, f) {
  if (f.role !== 'hide' || f.whisCd > 0.15 || (w.mode !== 'seek' && w.mode !== 'lobby')) return false; hear(w, f);
  f.whisCd = P.WHISTLE_CD; const pt = w.mode === 'seek' && heartbeat(w, f) ? P.PT_WHISTLE : 0; if (pt) earn(f, pt);
  noise(w, f, 'whistle', pt); return true;
}
// 소리: 술래에게는 조금 어긋난 자리로. 높이(층)와 '충무관 2층' 같은 이름은 맞게, 자리는 구역 안에
function noise(w, f, kind, pt) { // pt: 받은 점수 (낸 사람만 앎)
  const W = w.W, a = w.rnd() * TAU, d = Math.sqrt(w.rnd()) * P.FUZZ, x = clamp(f.x + Math.sin(a) * d, W.x0 + 0.5, W.x1 - 0.5), z = clamp(f.z + Math.cos(a) * d, -W.hd + 0.5, W.hd - 0.5);
  const e = { k: 'noise', id: f.id, kind, x: r2(x), y: r2(f.y), z: r2(z), area: R.areaOf(W, f.x, f.y, f.z), pt }; w.ev.push(e);
  log(w, { k: 'noise', id: f.id, kind, x: r2(f.x), y: r2(f.y), z: r2(f.z) }); B.hear(w, e, f);
}

// ---------- 한 칸 진행 ----------
const blocks = (w) => w.list.filter((f) => f.as >= 0 && f.role === 'hide').map((f) => ({ id: f.id, as: f.as, x: f.x, y: f.y, z: f.z, r: TYPES[f.as].r }));
function step(w) {
  const h = H; w.now += h * 1000; w.tick++;
  if (w.dur > 0) {
    const t = since(w), t1 = t - h;
    if (w.mode === 'seek' && t >= w.dur - P.LAST && t1 < w.dur - P.LAST && w.dur > P.LAST) last(w);
    if (t >= w.dur - 1e-6) { if (w.mode === 'hide') startSeek(w); else if (w.mode === 'seek') endRound(w, 'time'); else if (w.mode === 'reveal') afterReveal(w); }
    else if (w.mode === 'reveal' && t > 1.5 && !w.next && w.round < w.rounds && w.list.length > 1) w.next = draw(w);
  }
  w.blocks = blocks(w);
  for (const f of w.list.slice()) {
    if (f.stun > 0) f.stun -= h; if (f.cd > 0) f.cd -= h; if (f.morphCd > 0) f.morphCd -= h; if (f.whisCd > 0) f.whisCd -= h;
    if (f.role === 'turn' && playing(w)) { f.turn -= h; if (f.turn <= 0) { f.role = 'seek'; f.turn = 0; f.tagT = 0; w.ev.push({ k: 'turn', id: f.id }); } }
    if (w.mode === 'seek' && f.role === 'hide') {
      if (!f.warned && f.noiseAt - w.now <= P.NOISE_WARN * 1000) { f.warned = true; w.ev.push({ k: 'warn', id: f.id }); }
      if (w.now >= f.noiseAt) { f.noiseAt = w.now + every(w); f.warned = false; noise(w, f, 'sneeze'); }
    }
    if (f.bot) { B.tick(w, f, h); f.at = f.heard = w.now; mark(f, w.now); }
    else silent(w, f, h);
  }
  if (w.mode === 'seek' && w.tick % 30 === 0) check(w); // (끊긴 폰을 기다리던 것이 다 됐는지)
  if (w.rec && playing(w) && w.tick % REC === 0) record(w);
}
// 소식이 끊긴 폰
function silent(w, f, h) {
  const q = w.now - f.heard; if (q < 1500) return;
  const fl = R.floorAt(w.W, f.x, f.z, f.y); if (f.y > fl + 0.02) f.y = Math.max(fl, f.y - 6 * h); // 공중에 떠 있지 않게
  if (q > OFF_MS && !f.off && w.mode === 'seek') { f.off = true; f.offT = Math.max(0, since(w) - OFF_MS / 1000); check(w); }
}

// ---------- 다시 보기 ----------
// 1초에 4번, 바뀐 것만. 오래 가만히 있다가 움직이면 그 직전 모습도 한 번 더 적음 (사이를 이을 때 천천히 미끄러지지 않게)
const CODE = { hide: 0, seek: 1, turn: 2, wait: 0 };
function record(w, force) {
  const t = r2((w.now - w.rec.t0) / 1000);
  for (const f of w.list) {
    if (f.role === 'wait') continue;
    const L = w.rec.tracks[f.id] || (w.rec.tracks[f.id] = []), a = L[L.length - 1], e = [t, r2(f.x), r2(f.y), r2(f.z), r2(f.yaw), f.as, r2(f.rot), f.stun > 0 ? 3 : CODE[f.role], f.sit ? 1 : 0];
    if (a && !force && Math.abs(a[1] - e[1]) + Math.abs(a[2] - e[2]) + Math.abs(a[3] - e[3]) < 0.03 && (f.as >= 0 || Math.abs(wrap(a[4] - e[4])) < 0.05) && a[5] === e[5] && a[6] === e[6] && a[7] === e[7] && a[8] === e[8]) continue;
    if (a && t - a[0] < 0.01) { L[L.length - 1] = e; continue; }
    if (a && t - a[0] > 0.3) { const c = a.slice(); c[0] = r2(t - 0.25); L.push(c); }
    L.push(e);
  }
}
const log = (w, e) => { if (w.rec && playing(w)) w.rec.ev.push(Object.assign({ t: r2((w.now - w.rec.t0) / 1000) }, e)); };
// 큰 화면의 '다시 보기' 메시지 (players = 이름 · 색은 서버가 채움). t는 모두 숨기 시작부터 잰 초, spots의 t만 찾기 시작부터 버틴 초
function replay(w) {
  if (!w.rec || !w.spots) return null;
  return { t: 'replay', zone: w.zone, props: w.props.map((p) => [p.type, p.x, p.y, p.z, p.rot]), players: [], hide: w.set.hide, seek: w.len, len: w.rec.len, tracks: w.rec.tracks, ev: w.rec.ev, spots: w.spots, rows: w.rows, why: w.why };
}

B.use({ tag, morph, unmorph, rot, whistle, bodyR, bodyH });
module.exports = { R, P, H, createWorld, add, remove, get, joinRole, hello, skip, left, rank, setBotLevel, startMatch, toLobby, step, move, tag, morph, unmorph, rot, whistle, table, replay, BOT_LEVELS: B.LEVELS };
