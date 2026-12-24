// HIDE PARTY 봇의 머리. sim.js가 한 칸(1/60초)마다 tick()을 불러요. 봇도 사람과 똑같은 규칙(Rules.moveBody · tag · morph)으로만 움직여요.
// 봇은 다 알지 못해요: 벽 · 덤불 뒤는 안 보이고, 등 뒤도 안 보이고, 소리는 사람과 똑같이 어긋난 자리로 들려요. 변신한 사람도 진짜 물건과 섞어 놓고 '수상한지'만 따져서 가끔 땡을 맞아요.
'use strict';
const R = require('./public/rules.js'), N = require('./nav.js'), Lay = require('./layout.js');
const { P, TYPES, clamp, wrap } = R;
const TAU = Math.PI * 2;
let A = null; // 봇이 할 수 있는 일 (sim.js가 넘겨줌): tag · morph · unmorph · rot · whistle · bodyR · bodyH
const use = (a) => { A = a; };

// react: 판단 간격(초) · turn: 고개를 돌리는 빠르기(rad/초) · run: 뛰는 속도(배) · see: 사람을 알아보는 빠르기(배) · miss: 달아나는 사람을 놓치는 비율 · press: 누르기까지 망설이는 시간
// poke: 진짜 물건을 괜히 찔러 볼 확률 · spot: 변신한 사람을 수상하게 볼 확률 (물건 하나를 지나칠 때마다 한 번) · hear: 소리가 난 곳으로 가 볼 확률 · recall: 아까와 다른 자리에 있는 물건을 알아챌 확률 · mem: 놓친 사람을 기억하는 시간 · pace: 순찰할 때의 빠르기(배, 둘러보는 시간도)
// disg: 변신해서 숨을 확률 · far · camo · low · rand: 숨을 자리를 고를 때 먼 곳 · 같은 물건이 많은 곳 · 구석진 곳 · 아무 데나 를 얼마나 치는지
// scare: 이 안에서 술래와 눈이 마주치면 달아남 · panic: 변신한 채로 들킬까 봐 뛰쳐나갈 확률 · reloc: 재채기한 뒤 자리를 옮길 확률 · whistle: 술래가 가까울 때(점수가 있을 때) 1초에 휘파람을 불 확률 · trick: 달아나다 물건으로 변할 확률
const LEVELS = {
  easy: { react: 0.42, turn: 3.6, run: 0.88, see: 0.55, miss: 0.4, press: 0.55, poke: 0.045, spot: 0.09, hear: 0.5, recall: 0.2, mem: 3, pace: 0.7, disg: 0.7, far: 0.3, camo: 0.1, low: 0.2, rand: 1.4, scare: 6, panic: 0.3, reloc: 0.5, whistle: 0.03, trick: 0.15 },
  normal: { react: 0.28, turn: 5, run: 0.95, see: 0.85, miss: 0.22, press: 0.36, poke: 0.03, spot: 0.18, hear: 0.82, recall: 0.5, mem: 5, pace: 0.8, disg: 0.82, far: 0.6, camo: 0.4, low: 0.4, rand: 0.8, scare: 9, panic: 0.08, reloc: 0.3, whistle: 0.03, trick: 0.45 },
  hard: { react: 0.17, turn: 7, run: 1, see: 1.3, miss: 0.1, press: 0.22, poke: 0.018, spot: 0.18, hear: 0.88, recall: 0.9, mem: 7, pace: 0.95, disg: 0.92, far: 1, camo: 0.8, low: 0.6, rand: 0.45, scare: 12, panic: 0.02, reloc: 0.22, whistle: 0.05, trick: 0.8 },
};
const levelOf = (v) => (LEVELS[v] ? v : 'normal');
function newBot(level) { return { level: levelOf(level), L: LEVELS[levelOf(level)], how: '', stat: { stuck: 0, jump: 0, walk: 0, how: {} } }; }
function setLevel(b, level) { b.level = levelOf(level); b.L = LEVELS[b.level]; }
// 태어나거나 잡혔을 때: 하던 생각을 버림
function reset(w, f) {
  Object.assign(f.bot, {
    t: 0.2 + w.rnd() * 0.9, st: '', goal: null, want: false, path: null, pi: 0, eps: 0.3, k: 1, fail: false,
    yaw: f.yaw, pitch: 0, face: null, glance: 0, glanceT: 1 + w.rnd() * 2, scan: null, scanT: 0,
    wx: f.x, wz: f.z, wt: 0, jam: 0, side: 0, sx: 0, sz: 0,
    plan: null, fear: 0, meet: null, calm: 0, moveAt: 0, noisy: -1e9, runT: 0, till: 0,
    note: new Map(), pos: new Map(), rolled: new Map(), known: new Set(), tgt: null, last: null, ins: null, cue: null, spot: -1, pressT: 0, skip: new Map(), chaseT: 0,
  });
  if (w.mind) w.mind.claims.delete(f.id);
}

// ---------- 학교를 미리 익힘 (맵마다 한 번) ----------
// open: 그 자리가 얼마나 트였는지(m) · home: 쉼터에서의 길이(m) · spots: 술래가 둘러볼 자리 (서로 안 보이거나 4.5m 넘게 떨어진 곳들 + 덤불)
function know(nav) {
  if (nav.know) return nav.know;
  const W = nav.W, L = nav.nodes, n = L.length, open = new Float32Array(n), spots = [];
  for (const q of L) { let s = 0; for (let a = 0; a < 10; a++) s += R.cast(W, q.x, q.y + 0.85, q.z, Math.sin(a * TAU / 10), 0, Math.cos(a * TAU / 10), 10); open[q.k] = s / 10; }
  let c = L[0]; for (const q of L) if (q.y < 0.1 && Math.hypot(q.x, q.z - 7) < Math.hypot(c.x, c.z - 7)) c = q;
  const off = nav.off.slice(); nav.off.fill(0); const home = flood(nav, c.k).slice(); nav.off.set(off);
  let step = 1009; while (n % step === 0) step += 2;
  for (let i = 0, k = 0; i < n; i++, k = (k + step) % n) {
    const q = L[k]; if (spots.some((s) => { const d = Math.hypot(s.x - q.x, s.z - q.z); return Math.abs(s.y - q.y) < 1.5 && (d < 2 || (d < 4.5 && R.clear(W, s.x, s.y + 1.4, s.z, q.x, q.y + 1.4, q.z))); })) continue;
    spots.push({ x: q.x, y: q.y, z: q.z, k: q.k, bush: -1 });
  }
  W.map.bushes.forEach((b, i) => { let q = null, d = 1; for (const m of L) if (m.y < 0.1 && Math.hypot(m.x - b.x, m.z - b.z) < d) { d = Math.hypot(m.x - b.x, m.z - b.z); q = m; } if (q) spots.push({ x: q.x, y: 0, z: q.z, k: q.k, bush: i }); });
  return (nav.know = { open, home, spots, D: null });
}
// 자리 k에서 모든 자리까지의 길이. 돌려주는 배열은 다음에 부를 때 다시 씀
let FD = null, hf = new Float64Array(4096), hi = new Int32Array(4096);
function flood(nav, k) {
  const { nodes, eS, eT, eC, off } = nav; if (!FD || FD.length !== nodes.length) FD = new Float32Array(nodes.length); const D = FD; D.fill(Infinity); let hn = 0;
  const put = (f, v) => { if (hn === hf.length) { const F = new Float64Array(hn * 2), I = new Int32Array(hn * 2); F.set(hf); I.set(hi); hf = F; hi = I; } let c = hn++; while (c > 0) { const p = (c - 1) >> 1; if (hf[p] <= f) break; hf[c] = hf[p]; hi[c] = hi[p]; c = p; } hf[c] = f; hi[c] = v; };
  D[k] = 0; put(0, k);
  while (hn) {
    const d = hf[0], v = hi[0], f = hf[--hn], u = hi[hn]; let c = 0; for (;;) { let l = 2 * c + 1; if (l >= hn) break; if (l + 1 < hn && hf[l + 1] < hf[l]) l++; if (hf[l] >= f) break; hf[c] = hf[l]; hi[c] = hi[l]; c = l; } hf[c] = f; hi[c] = u;
    if (d > D[v] + 1e-4) continue;
    for (let e = eS[v]; e < eS[v + 1]; e++) { const t = eT[e], q = d + eC[e]; if (!off[t] && q < D[t] - 1e-4) { D[t] = q; put(q, t); } }
  }
  return D;
}
// 가까운 자리 번호 (걸어 보지 않고 거리만). 없으면 -1
function cellNode(nav, x, y, z, far) {
  const ci = Math.floor(x + nav.W.hw), cj = Math.floor(z + nav.W.hd), q = far || 1; let best = -1, bd = 1e9;
  for (let j = cj - q; j <= cj + q; j++) for (let i = ci - q; i <= ci + q; i++) { if (i < 0 || j < 0 || i >= nav.nx || j >= nav.nz) continue; for (const n of nav.cell[j * nav.nx + i]) { if (nav.off[n.k] || Math.abs(n.y - y) > 0.7) continue; const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = n.k; } } }
  return best;
}
// 새 판: 이번에 비어 있는 자리 · 물건 종류별 목록 · 둘러볼 자리마다 볼 만한 정도
function round(w) {
  const K = know(w.nav), M = w.mind = { hv: -1, free: [], by: TYPES.map(() => []), claims: new Map(), done: new Float64Array(K.spots.length).fill(-1e9), worth: new Float32Array(K.spots.length) };
  if (w.mode === 'lobby') return;
  M.free = Lay.free(w.W, w.props).map((s) => ({ type: s.type, x: s.x, y: s.y, z: s.z, rot: s.rot, k: cellNode(w.nav, s.x, s.y, s.z) })).filter((s) => s.k >= 0);
  for (const p of w.props) M.by[p.type].push({ p, k: cellNode(w.nav, p.x, p.y, p.z) });
  K.spots.forEach((s, i) => { if (w.nav.off[s.k]) return; let n = 0; for (const p of w.props) if (Math.abs(p.y - s.y) < 1.3 && Math.hypot(p.x - s.x, p.z - s.z) < 5) n++; M.worth[i] = s.bush >= 0 ? 1.4 : 1 + Math.min(n, 6) * 0.3; });
}
// 오래 걸리는 계산(길 찾기 등)은 한 칸에 봇 하나만
const heavy = (w) => { if (w.mind.hv === w.tick) return false; w.mind.hv = w.tick; return true; };

// ---------- 움직이기 ----------
function go(w, f, x, y, z, o) { // o: { skip 목표 옆의 물건 번호, eps 이만큼 가까우면 도착, k 빠르기 }
  const b = f.bot, g = b.goal; b.eps = (o && o.eps) || 0.3; b.k = (o && o.k) || 1;
  if (g && (b.path || b.want) && Math.hypot(g.x - x, g.z - z) < 0.3 && Math.abs(g.y - y) < 0.5) return;
  b.goal = { x, y, z, skip: o && o.skip }; b.want = true; b.fail = false;
}
const stop = (f) => { const b = f.bot; b.path = b.goal = null; b.want = false; };
const moving = (f) => !!(f.bot.path || f.bot.want);
// 길 찾기. 변신한 사람도 진짜 물건처럼 길을 막는 것으로 침 (봇에게도 구별이 안 됨)
function route(w, f, g) {
  const W = w.W, nav = w.nav, un = [], shut = [];
  for (const c of w.blocks) {
    if (c.id === f.id) continue; const p = { id: 'b' + c.id, type: c.as, x: c.x, y: c.y, z: c.z, rot: 0 }, r = c.r + 0.65;
    for (let j = Math.floor((c.z - r + W.hd) / W.C); j <= Math.floor((c.z + r + W.hd) / W.C); j++) for (let i = Math.floor((c.x - r + W.hw) / W.C); i <= Math.floor((c.x + r + W.hw) / W.C); i++) { const k = j * W.nx + i; let l = W.pcell.get(k); if (!l) W.pcell.set(k, l = []); l.push(p); un.push(l); }
    for (let j = Math.floor(c.z + W.hd) - 1; j <= Math.floor(c.z + W.hd) + 1; j++) for (let i = Math.floor(c.x + W.hw) - 1; i <= Math.floor(c.x + W.hw) + 1; i++) { if (i < 0 || j < 0 || i >= nav.nx || j >= nav.nz) continue; for (const n of nav.cell[j * nav.nx + i]) if (!nav.off[n.k] && Math.abs(n.y - c.y) < 1 && Math.hypot(n.x - c.x, n.z - c.z) < c.r + 0.42) { nav.off[n.k] = 1; shut.push(n.k); } }
  }
  const skip = typeof g.skip === 'number' ? 'b' + g.skip : g.skip, p = N.path(nav, f, g, skip);
  for (const l of un) l.pop(); for (const k of shut) nav.off[k] = 0;
  return p;
}
const speedOf = (f) => (f.role !== 'hide' ? P.V_SEEK : f.as >= 0 ? P.V_PROP : f.sit ? P.V_SIT : P.V_HIDE);
function drive(w, f, h) {
  const b = f.bot, W = w.W; let wx = 0, wz = 0, go1 = false;
  if (b.want && heavy(w)) { b.want = false; b.path = route(w, f, b.goal); b.pi = 0; b.wt = 0; b.wx = f.x; b.wz = f.z; if (!b.path) b.fail = true; }
  if (b.path) {
    let q = b.path[b.pi], d = 0, end = false;
    while (q) { end = b.pi === b.path.length - 1; d = Math.hypot(q[0] - f.x, q[1] - f.z); if (d < (end ? b.eps : 0.32) && Math.abs(q[2] - f.y) < 0.8) q = b.path[++b.pi]; else break; }
    if (!q) b.path = null;
    else {
      const ux = (q[0] - f.x) / (d || 1), uz = (q[1] - f.z) / (d || 1), a = Math.abs(wrap(Math.atan2(ux, uz) - f.yaw)); go1 = true;
      let v = speedOf(f) * b.L.run * b.k; if (f.as < 0) v *= a < Math.PI / 2 ? 1 - (1 - P.SIDE) * a / (Math.PI / 2) : P.SIDE - (P.SIDE - P.BACK) * (a / (Math.PI / 2) - 1); // (옆걸음 · 뒷걸음은 사람처럼 느림)
      if (end) v = Math.min(v, d * 8 + 0.2); wx = ux * v; wz = uz * v;
      for (const c of w.blocks) { // 앞을 막는 '물건'은 옆으로 돌아감
        if (c.id === f.id || Math.abs(c.y - f.y) > 1) continue; const cx = c.x - f.x, cz = c.z - f.z, m = Math.hypot(cx, cz); if (m > c.r + 1 || cx * ux + cz * uz < 0) continue;
        const s = cx * uz - cz * ux > 0 ? -1 : 1, k = 1.1 * (1 - (m - c.r) / 1.0); wx += uz * s * v * k; wz -= ux * s * v * k;
      }
    }
  }
  if (b.side > 0) { b.side -= h; wx = b.sx * speedOf(f) * 0.8; wz = b.sz * speedOf(f) * 0.8; go1 = true; }
  if (f.as < 0) for (const o of w.list) { // 사람끼리 완전히 겹쳐 서지 않게 (막지는 않음)
    if (o === f || o.as >= 0 || Math.abs(o.y - f.y) > 1) continue; const dx = f.x - o.x, dz = f.z - o.z, d2 = dx * dx + dz * dz; if (d2 > 0.42) continue; const d = Math.sqrt(d2) || 0.01, k = (0.65 - d) * 3; wx += (dx / d || (f.id > o.id ? 1 : -1)) * k; wz += dz / d * k;
  }
  if (!wx && !wz && !f.air && Math.abs(f.vx) + Math.abs(f.vz) < 0.01) { b.wt = 0; return; }
  const L = Math.hypot(wx, wz), top = speedOf(f) * b.L.run; if (L > top) { wx *= top / L; wz *= top / L; }
  const x0 = f.x, z0 = f.z; R.moveBody(W, f, wx, wz, h, A.bodyR(f), A.bodyH(f), w.blocks.length ? w.blocks.filter((c) => c.id !== f.id) : null); b.stat.walk += Math.hypot(f.x - x0, f.z - z0);
  // 끼었는지 살피기: 0.5초 동안 거의 못 갔으면 옆으로 비키며 길을 다시 찾고, 이어지면 목표를 버림
  if (!go1) { b.wt = 0; return; }
  b.wt += h; if (b.wt < 0.5) return;
  const s = Math.hypot(f.x - b.wx, f.z - b.wz), slow = b.path && b.pi === b.path.length - 1 && Math.hypot(b.path[b.pi][0] - f.x, b.path[b.pi][1] - f.z) < 0.5; b.wt = 0; b.wx = f.x; b.wz = f.z;
  if (s > speedOf(f) * 0.12) { b.jam = 0; return; }
  if (slow && !f.air) { b.path = null; b.jam = 0; return; } // 다 왔는데 벽 때문에 더 못 붙음 → 도착한 것으로
  b.jam++; b.stat.stuck++;
  const a = w.rnd() * TAU; b.sx = Math.sin(a); b.sz = Math.cos(a);
  if (b.jam <= 3) { b.side = 0.2 + w.rnd() * 0.25; if (b.goal) { b.want = true; b.path = null; } }
  else if (b.jam <= 6) { b.side = 0.5; stop(f); b.fail = true; }
  else { const n = N.nodeAt(w.nav, f.x, f.y, f.z); if (n) { f.x = n.x; f.y = n.y; f.z = n.z; f.vx = f.vz = f.vy = 0; f.air = false; } b.jam = 0; b.stat.jump++; stop(f); b.fail = true; } // 그래도 안 되면 가장 가까운 설 수 있는 자리로
}
// 고개 돌리기: 노리는 것이 있으면 그쪽, 뛰는 중이면 가는 쪽(가끔 옆을 흘끗), 서 있으면 둘러봄
function look(w, f, h) {
  const b = f.bot; let to = b.yaw, pt = 0;
  if (b.face) { const dx = b.face.x - f.x, dz = b.face.z - f.z; to = Math.atan2(dx, dz); pt = Math.atan2(b.face.y - f.y - P.EYE, Math.max(0.4, Math.hypot(dx, dz))); }
  else if (b.path && b.path[b.pi]) {
    const q = b.path[Math.min(b.pi + (Math.hypot(b.path[b.pi][0] - f.x, b.path[b.pi][1] - f.z) < 0.9 ? 1 : 0), b.path.length - 1)]; to = Math.atan2(q[0] - f.x, q[1] - f.z);
    b.glanceT -= h; if (b.glanceT <= 0) { if (b.glance) { b.glance = 0; b.glanceT = 0.9 + w.rnd() * 1.8; } else { b.glance = (w.rnd() < 0.5 ? -1 : 1) * (0.5 + w.rnd() * 0.6); b.glanceT = 0.3 + w.rnd() * 0.35; } } to += b.glance; pt = -0.08;
  } else if (b.scan) { to = b.scan[0]; b.scanT -= h; if (b.scanT <= 0) { b.scan.shift(); b.scanT = (0.28 + w.rnd() * 0.3) / (b.L.pace * b.L.pace); if (!b.scan.length) { b.scan = null; b.yaw = to; } } pt = -0.12; }
  const d = wrap(to - f.yaw), m = b.L.turn * h; f.yaw = wrap(f.yaw + clamp(d * Math.min(1, h * 12), -m, m)); f.pitch += clamp((pt - f.pitch) * Math.min(1, h * 9), -m, m);
}
// 둘러볼 방향 n개: 트인 쪽부터, 서로 다른 쪽으로
function scanFrom(w, f, n) {
  const L = []; for (let k = 0; k < 8; k++) { const a = f.yaw + k * TAU / 8; L.push([R.cast(w.W, f.x, f.y + 1.4, f.z, Math.sin(a), 0, Math.cos(a), 9) + w.rnd() * 3 - (k === 0 ? 4 : 0), a]); }
  L.sort((p, q) => q[0] - p[0]); const out = []; for (const [, a] of L) { if (out.length < n && out.every((o) => Math.abs(wrap(o - a)) > 1)) out.push(a); } return out;
}

// ---------- 보기 ----------
const HT = [0.92, 0.45];
const eyeOf = (f) => f.y + (f.sit ? P.SIT_EYE : P.EYE);
function sees(w, f, c, h) { for (const k of HT) if (R.clear(w.W, f.x, eyeOf(f), f.z, c.x, c.y + h * k, c.z)) return true; return false; }
const facing = (f, x, z) => Math.abs(wrap(Math.atan2(x - f.x, z - f.z) - f.yaw));
function speed(o) { if (o.bot) return Math.hypot(o.vx, o.vz); const L = o.hist, e = L[L.length - 1], a = L[Math.max(0, L.length - 18)]; return e && e.t > a.t ? Math.hypot(e.x - a.x, e.z - a.z) * 1000 / (e.t - a.t) : 0; }
// 1초 동안 얼마나 알아보는지 (0 = 안 보임, 쌓여서 1이 되면 알아챔). 변신한 사람은 움직일 때만 눈에 띔
function sight(w, f, o, v) {
  const d = Math.hypot(o.x - f.x, o.z - f.z, o.y - f.y); if (d > 32 || (d > 1.3 && facing(f, o.x, o.z) > 0.85)) return 0;
  if (o.as >= 0 && v < 0.3) return 0;
  const q = R.bushAt(w.W, o.x, o.z, o.y); if (q >= 0 && d > 1.7 && R.bushAt(w.W, f.x, f.z, f.y) !== q) return 0;
  if (!sees(w, f, o, o.as >= 0 ? TYPES[o.as].h : o.sit ? P.SIT_H : P.H)) return 0;
  const L = f.bot.L; return o.as >= 0 ? 2 * clamp(1.25 - d / 18, 0, 1) * L.see : (v > 0.5 ? 5 : o.sit ? 1.3 : 2.5) * clamp(1.4 - d / 25, 0.1, 1) * L.see;
}

// ---------- 술래 ----------
const press = (w, f, id) => A.tag(w, f, { s: f.s, T: w.now, x: f.x, y: f.y, z: f.z, yaw: f.yaw, pitch: f.pitch, id, see: null }, w.now);
const reachTo = (f, c, r, h) => Math.hypot(Math.max(0, Math.hypot(c.x - f.x, c.z - f.z) - r), Math.max(0, c.y - eyeOf(f), eyeOf(f) - c.y - h));
function seeker(w, f, dt) {
  const b = f.bot, L = b.L, M = w.mind; let best = null, bd = 1e9;
  for (const o of w.list) {
    if (o.role !== 'hide') continue; const v = speed(o), s = sight(w, f, o, v); let n = clamp((b.note.get(o.id) || 0) + (s > 0 ? s * dt : -dt * 0.5), 0, 1);
    if (o.as >= 0 && Math.hypot(o.x - f.x, o.z - f.z) < 12 && facing(f, o.x, o.z) < 0.85 && Math.abs(o.y - f.y) < 2.5) { // 아까 저기 있던 물건이 여기 있네?
      const q = b.pos.get(o.id), far = q && q.as === o.as && Math.hypot(q.x - o.x, q.z - o.z) > 0.6; if (!q || far) if (sees(w, f, o, TYPES[o.as].h)) { if (far && w.rnd() < L.recall && !b.ins) b.ins = { id: o.id, t: w.now, how: '옮겨 있어서' }; b.pos.set(o.id, { x: o.x, z: o.z, as: o.as }); }
    }
    b.note.set(o.id, n); if (n < 1 || !s || (b.skip.get(o.id) || 0) > w.now) continue;
    const d = Math.hypot(o.x - f.x, o.z - f.z, (o.y - f.y) * 2) * (b.tgt === o.id ? 0.7 : 1); if (d < bd) { bd = d; best = o; }
  }
  if (best) return chase(w, f, best, dt);
  b.pressT = 0;
  if (b.tgt !== null) { b.tgt = null; if (b.last) b.last.x += b.last.vx * 0.5, b.last.z += b.last.vz * 0.5; }
  // 놓침: 마지막으로 본 자리까지 가서 그 둘레를 뒤짐
  if (b.last) {
    if (w.now - b.last.t > L.mem * 1000 || (b.fail && !moving(f))) { b.last = null; stop(f); } else if (Math.hypot(b.last.x - f.x, b.last.z - f.z) < 1.4) { b.cue = { x: b.last.x, y: b.last.y, z: b.last.z, t: w.now, at: w.now, lost: true, list: null }; b.last = null; stop(f); } else { b.face = null; return go(w, f, b.last.x, b.last.y, b.last.z); }
  }
  if (b.ins && inspect(w, f)) return;
  b.face = null;
  const c = b.cue, near = c && Math.hypot(c.x - f.x, c.z - f.z) < 7 && Math.abs(c.y - f.y) < 2;
  if (!b.ins) { const id = suspect(w, f, near ? c : null); if (id !== null) { b.ins = { id, t: w.now, how: near ? (c.lost ? '놓친 곳에서' : '소리 난 곳에서') : '수상해서' }; stop(f); b.scan = null; return; } }
  if (c && w.now >= c.at) {
    if (w.now - c.t > 26000) b.cue = null;
    else if (!c.list) { // 소리 난 곳까지
      if (Math.hypot(c.x - f.x, c.z - f.z) < 1.8 && Math.abs(c.y - f.y) < 1.5 || (c.went && !moving(f))) { // 둘레의 구석 몇 군데
        const K = know(w.nav); c.list = K.spots.filter((s) => Math.abs(s.y - c.y) < 1.5 && !w.nav.off[s.k] && Math.hypot(s.x - c.x, s.z - c.z) < 6).sort((p, q) => Math.hypot(p.x - f.x, p.z - f.z) - Math.hypot(q.x - f.x, q.z - f.z)).slice(0, 3); b.scan = scanFrom(w, f, 3); stop(f); return;
      }
      c.went = true; b.spot = -1; return go(w, f, c.x, c.y, c.z);
    } else { if (moving(f) || b.scan) return; const s = c.list.shift(); if (!s) b.cue = null; else { c.look = !c.look; if (c.look) { c.list.unshift(s); b.scan = scanFrom(w, f, 1); return; } return go(w, f, s.x, s.y, s.z); } }
  }
  patrol(w, f);
}
function chase(w, f, o, dt) {
  const b = f.bot, L = b.L, h = o.as >= 0 ? TYPES[o.as].h : o.sit ? P.SIT_H : P.H, r = o.as >= 0 ? TYPES[o.as].r : P.R, v = speed(o), e = o.hist[Math.max(0, o.hist.length - 1 - Math.round(L.react * 40))] || o; // (조금 전에 본 자리)
  if (b.tgt !== o.id) { b.tgt = o.id; b.chaseT = 0; b.pressT = 0; } b.chaseT += dt; b.scan = b.ins = null; b.spot = -1;
  const p = o.hist[Math.max(0, o.hist.length - 12)] || o; b.last = { x: o.x, y: o.y, z: o.z, vx: clamp((o.x - p.x) * 5.5, -6, 6), vz: clamp((o.z - p.z) * 5.5, -6, 6), t: w.now };
  b.face = { x: (e.x + o.x) / 2, y: o.y + h * 0.6, z: (e.z + o.z) / 2 };
  if (b.chaseT > 14) { b.skip.set(o.id, w.now + 6000); b.note.set(o.id, 0); b.last = null; b.tgt = null; stop(f); return; } // 닿을 수 없는 곳에 있으면 그만둠
  if (reachTo(f, o, r, h) < P.REACH - 0.15 && sees(w, f, o, h)) {
    if (!b.pressT) b.pressT = w.now + L.press * (0.6 + w.rnd() * 0.8) * 1000;
    else if (w.now >= b.pressT && facing(f, o.x, o.z) < 0.35 && f.cd <= 0) { b.pressT = w.now + (P.POKE + L.press * w.rnd()) * 1000; b.how = o.as >= 0 ? '움직여서' : '맨몸이라'; press(w, f, v > 1 && w.rnd() < L.miss ? null : o.id); return; }
    if (reachTo(f, o, r, h) < 1.2) { stop(f); return; }
  } else b.pressT = 0;
  // 곧장 갈 수 있으면 곧장, 아니면 길을 찾아서
  const y = N.walk(w.W, f.x, f.z, f.y, o.x, o.z, true, true, o.as >= 0 ? 'b' + o.id : undefined);
  if (y !== null && Math.abs(y - o.y) < 0.6) { b.path = [[o.x, o.z, o.y]]; b.pi = 0; b.goal = null; b.want = false; b.eps = 0.5; b.k = 1; }
  else if (!b.goal || !moving(f) || Math.hypot(b.goal.x - o.x, b.goal.z - o.z, b.goal.y - o.y) > 1.4) go(w, f, o.x, o.y, o.z, { skip: o.as >= 0 ? o.id : undefined });
}
// 눈앞의 물건들 중 찔러 볼 것 (진짜든 변신한 사람이든 같은 방법으로 훑고, 확률만 다름). 물건 하나는 한동안 한 번만 따짐. 소리가 난 곳 둘레는 더 의심함
function suspect(w, f, cue) {
  if (!w.set.morph) return null;
  const b = f.bot, L = b.L, hot = w.dur - (w.now - w.t0) / 1000 < P.LAST ? 1.3 : 1; let got = null, gd = 1e9;
  const roll = (id, c, type, p) => {
    const dx = c.x - f.x, dz = c.z - f.z, d = Math.hypot(dx, dz); if (d > 6.5 || Math.abs(c.y - f.y) > 2.2 || (d > 1 && facing(f, c.x, c.z) > 0.8) || b.known.has(id)) return;
    const hot2 = cue && Math.hypot(c.x - cue.x, c.z - cue.z) < P.FUZZ + 1.6, t = b.rolled.get(id); if (t !== undefined && (hot2 ? t >= cue.t : w.now - t < 55000)) return;
    if (!sees(w, f, c, TYPES[type].h)) return; b.rolled.set(id, w.now);
    if (w.rnd() < p * hot * (hot2 ? 1.5 : 1) && d < gd) { gd = d; got = id; }
  };
  for (const p of w.props) if (Math.abs(p.x - f.x) < 6.5 && Math.abs(p.z - f.z) < 6.5) roll(p.id, p, p.type, L.poke);
  for (const o of w.list) {
    if (o.role !== 'hide' || o.as < 0) continue; const q = R.bushAt(w.W, o.x, o.z, o.y); if (q >= 0 && R.bushAt(w.W, f.x, f.z, f.y) !== q) continue;
    roll(o.id, o, o.as, Math.min(0.8, L.spot * odd(w, o)));
  }
  return got;
}
// 변신한 물건이 얼마나 어색하게 놓였는지 (1 = 그럴듯함): 물건이 있을 만한 자리가 아님 · 길 한가운데 · 안팎이 안 맞음
function odd(w, o) {
  let k = 1, d = 9; const T = TYPES[o.as]; for (const s of w.mind.free) if (Math.abs(s.y - o.y) < 1) d = Math.min(d, Math.hypot(s.x - o.x, s.z - o.z)); for (const p of w.props) if (Math.abs(p.y - o.y) < 1) d = Math.min(d, Math.hypot(p.x - o.x, p.z - o.z) - 0.6);
  if (d > 1) k *= 1.35; const n = cellNode(w.nav, o.x, o.y, o.z); if (n >= 0 && know(w.nav).open[n] > 6.5) k *= 1.25;
  const roof = R.cast(w.W, o.x, o.y + 1.5, o.z, 0, 1, 0, 6) < 5.9; if (roof ? !T.inn : !T.out) k *= 1.5; return k;
}
// 물건 하나를 살펴봄: 다가가서, 잠깐 들여다보고, 누름. 끝났으면 false
function inspect(w, f) {
  const b = f.bot, q = b.ins, p = w.byId.get(q.id), o = p ? null : w.list.find((x) => x.id === q.id && x.role === 'hide' && x.as >= 0);
  if ((!p && !o) || w.now - q.t > 9000 || (b.fail && !moving(f) && reachTo(f, p || o, 0.3, 1) > P.REACH)) { b.ins = null; b.fail = false; stop(f); return false; }
  const c = p || o, T = TYPES[p ? p.type : o.as]; b.face = { x: c.x, y: c.y + T.h * 0.5, z: c.z };
  if (reachTo(f, c, T.r, T.h) < P.REACH - 0.7 && sees(w, f, c, T.h)) {
    stop(f); if (!q.at) q.at = w.now + (0.25 + b.L.press * (0.5 + w.rnd())) * 1000;
    if (w.now >= q.at && facing(f, c.x, c.z) < 0.2 && f.cd <= 0) { b.ins = null; if (p) b.known.add(q.id); b.how = q.how; press(w, f, q.id); b.face = null; }
    return true;
  }
  go(w, f, c.x, c.y, c.z, { skip: q.id, eps: 0.5 }); return true;
}
// 순찰: 아직 안 본 곳 · 가까운 곳 · 볼 것이 많은 곳부터. 다른 술래가 있는 쪽은 피해서 흩어짐
function patrol(w, f) {
  const b = f.bot, L = b.L, K = know(w.nav), M = w.mind;
  K.spots.forEach((s, i) => { if (Math.abs(s.x - f.x) < 2.2 && Math.abs(s.z - f.z) < 2.2 && Math.abs(s.y - f.y) < 1.2 && (s.bush < 0 || R.bushAt(w.W, f.x, f.z, f.y) === s.bush)) M.done[i] = w.now; }); // 지나온 곳도 본 것
  if (b.scan) return;
  if (b.spot >= 0) {
    const s = K.spots[b.spot]; if (moving(f) && M.done[b.spot] < w.now - 1500) return;
    if (!b.fail && !b.looked && (M.worth[b.spot] > 1.2 || w.rnd() < 0.5) && Math.hypot(s.x - f.x, s.z - f.z) < 2.5) { b.looked = true; if (s.bush < 0 || !moving(f)) { stop(f); b.scan = scanFrom(w, f, b.level === 'easy' ? 1 : 2); return; } }
    if (moving(f) && !b.looked && !b.fail) return; M.done[b.spot] = w.now; b.spot = -1;
  }
  if (!heavy(w)) { b.t = 0; return; }
  const n0 = N.nodeAt(w.nav, f.x, f.y, f.z); if (!n0) return; const D = flood(w.nav, n0.k), O = w.list.filter((o) => o !== f && o.role === 'seek'); let best = -1, bv = 0;
  K.spots.forEach((s, i) => {
    const d = D[s.k]; if (!M.worth[i] || d === Infinity || d < 0.5) return; const age = (w.now - M.done[i]) / 1000, fresh = age > 1e5 ? 1 : clamp((age - 12) / 110, 0, 0.75); if (!fresh) return;
    let v = M.worth[i] * fresh / (4 + d) * (0.75 + w.rnd() * 0.5);
    for (const o of O) { const g = o.bot && o.bot.goal ? o.bot.goal : o, q = Math.hypot(g.x - s.x, g.z - s.z) + Math.abs(g.y - s.y) * 2; if (q < 8) v *= 0.3; else if (q < 18) v *= 0.65; }
    if (v > bv) { bv = v; best = i; }
  });
  if (best < 0) { const n = N.randomNode(w.nav, w.rnd); return go(w, f, n.x, n.y, n.z); }
  b.spot = best; b.looked = false; b.fail = false; const s = K.spots[best]; go(w, f, s.x, s.y, s.z, { eps: 0.5, k: L.pace });
}

// ---------- 숨는 사람 ----------
// 숨을 자리 고르기. sec = 쓸 수 있는 시간. 변신: 비어 있는 물건 자리 + 그 물건을 베낄 진짜 물건(가는 길에 있는 것) · 몸으로 숨기: 구석이나 덤불
function plan(w, f, sec) {
  const b = f.bot, L = b.L, nav = w.nav, K = know(nav), M = w.mind, n0 = N.nodeAt(nav, f.x, f.y, f.z); if (!n0) return; const D = flood(nav, n0.k), seek = w.mode === 'seek';
  const taken = (x, y, z, r) => { for (const [id, c] of M.claims) if (id !== f.id && Math.abs(c.y - y) < 2 && Math.hypot(c.x - x, c.z - z) < r) return true; return false; };
  const old = (x, y, z) => { if (!seek || b.level !== 'hard') return 0; let v = 0; K.spots.forEach((s, i) => { if (Math.abs(s.y - y) < 1.5 && Math.hypot(s.x - x, s.z - z) < 4 && w.now - M.done[i] < 40000) v = 1; }); return v; }; // 술래가 방금 훑고 간 곳은 한동안 안전함 (어려움 봇만 눈여겨봄)
  let best = null, bv = -1e9;
  if (w.set.morph && f.as < 0 && f.morphCd < 2 && w.rnd() < L.disg) for (const s of M.free) {
    if (D[s.k] === Infinity || nav.off[s.k] || taken(s.x, s.y, s.z, 3)) continue; let src = null, st = sec;
    for (const q of M.by[s.type]) { if (q.k < 0) continue; const t = D[q.k] / (P.V_HIDE * L.run) + (Math.max(0, Math.hypot(q.p.x - s.x, q.p.z - s.z) * 1.25 - 1.5) + Math.abs(q.p.y - s.y) * 4) / P.V_PROP + 1.2; if (t < st) { st = t; src = q; } }
    if (!src) continue; let camo = 0; for (const q of M.by[s.type]) if (Math.abs(q.p.y - s.y) < 1 && Math.hypot(q.p.x - s.x, q.p.z - s.z) < 7) camo++;
    const v = L.far * Math.min(1, K.home[s.k] / 55) + L.camo * Math.min(1, camo / 3) + L.low * (1 - K.open[s.k] / 10) + L.rand * w.rnd() + 0.5 * old(s.x, s.y, s.z); if (v > bv) { bv = v; best = { kind: 'prop', x: s.x, y: s.y, z: s.z, rot: s.rot, type: s.type, src: src.p }; }
  }
  const C = []; if (!best) for (let i = 0; i < 260; i++) { // 몸으로 숨기
    let n, bush = -1; if (i < 12) { const s = K.spots.filter((q) => q.bush >= 0)[i]; if (!s) continue; n = nav.nodes[s.k]; bush = s.bush; } else n = nav.nodes[Math.floor(w.rnd() * nav.nodes.length)];
    if (nav.off[n.k] || D[n.k] === Infinity || D[n.k] / (P.V_HIDE * L.run) > sec - 0.8 || taken(n.x, n.y, n.z, 3)) continue;
    const v = L.far * Math.min(1, K.home[n.k] / 55) * 0.7 + 1.6 * (1 - K.open[n.k] / 10) + (bush >= 0 ? 0.4 : 0) + L.rand * 0.6 * w.rnd(); C.push({ v, kind: 'body', x: n.x, y: n.y, z: n.z, bush });
  }
  for (const c of C.sort((p, q) => q.v - p.v).slice(0, 24)) { const v = c.v + 0.4 * old(c.x, c.y, c.z) - (c.bush >= 0 ? 0 : (L.low + 0.3) * exposed(w, c)); if (v > bv) { bv = v; best = c; } } // 그중 앉으면 덜 보이는 곳
  f.sit = false; b.plan = best; if (!best) { b.st = 'still'; stop(f); return; }
  M.claims.set(f.id, best); b.till = w.now + sec * 1000;
  if (best.kind === 'prop') { b.st = 'src'; go(w, f, best.src.x, best.src.y, best.src.z, { skip: best.src.id }); } else { b.st = 'body'; go(w, f, best.x, best.y, best.z); }
}
// 그 자리에 앉으면 술래가 다니는 길목에서 얼마나 보이는지 (0~3쯤)
function exposed(w, c) { let v = 0; for (const s of know(w.nav).spots) { const d = Math.hypot(s.x - c.x, s.z - c.z); if (d > 11 || Math.abs(s.y - c.y) > 2) continue; if (R.clear(w.W, s.x, s.y + P.EYE, s.z, c.x, c.y + 0.9, c.z) || R.clear(w.W, s.x, s.y + P.EYE, s.z, c.x, c.y + 0.45, c.z)) v += 0.6 / (1 + d * 0.25); } return Math.min(3, v); }
const copy = (w, f, p) => A.morph(w, f, { s: f.s, id: p.id }, w.now);
const copyable = (w, f, p) => reachTo(f, p, TYPES[p.type].r, TYPES[p.type].h) < P.COPY - 0.3 && Math.abs(p.y - f.y) < 3 && sees(w, f, p, TYPES[p.type].h);
// 급할 때: 손 닿는 아무 물건이나 베껴서 그 옆 구석에
function grab(w, f) {
  if (!w.set.morph || f.morphCd > 0) return false; const C = w.props.filter((p) => Math.abs(p.x - f.x) < 5 && Math.abs(p.z - f.z) < 5 && copyable(w, f, p)); if (!C.length) return false;
  const p = C[Math.floor(w.rnd() * C.length)]; if (!copy(w, f, p)) return false;
  const K = know(w.nav); let best = null, bv = 1e9; for (const n of w.nav.nodes) { const d = Math.hypot(n.x - f.x, n.z - f.z); if (d > 3 || Math.abs(n.y - f.y) > 0.5 || w.nav.off[n.k]) continue; const v = K.open[n.k] + d * 0.8 + w.rnd(); if (v < bv) { bv = v; best = n; } }
  f.bot.plan = { kind: 'prop', x: best ? best.x : f.x, y: f.y, z: best ? best.z : f.z, rot: null, type: p.type }; f.bot.st = 'slot'; f.bot.till = w.now + 2500; if (best) go(w, f, best.x, best.y, best.z, { eps: 0.1 }); return true;
}
function hider(w, f, dt) {
  const b = f.bot, L = b.L, seek = w.mode === 'seek', left = w.dur - (w.now - w.t0) / 1000;
  // 가장 위험한 술래: 보이는 술래 중 가까운 쪽. near: 안 보여도 심장 소리로 아는 거리
  let thr = null, td = 1e9, near = 1e9, who = null;
  if (seek) for (const s of w.list) {
    if (s.role !== 'seek' && s.role !== 'turn') continue; const d = Math.hypot(s.x - f.x, s.y - f.y, s.z - f.z); if (d < near) { near = d; who = s; } if (d > 24 || s.role === 'turn' || !R.clear(w.W, f.x, eyeOf(f), f.z, s.x, s.y + 1.4, s.z)) continue;
    if (d < td) { td = d; thr = s; }
  }
  if (b.st === 'flee') return flee(w, f, thr, dt);
  if (thr) {
    const at = facing(thr, f.x, f.z), bush = R.bushAt(w.W, f.x, f.z, f.y) >= 0;
    if (f.as < 0) { b.fear = (at < 0.7 && td < L.scare && !(bush && td > 1.5)) || (td < 3 && !bush) ? b.fear + dt : 0; if (b.fear > L.react * (td < 6 ? 0.7 : 1.6)) return startFlee(w, f, thr); }
    else if (td < 3 && at < 0.5) { if (b.meet !== thr.id) { b.meet = thr.id; b.fear = w.rnd() < L.panic ? 0.01 : -99; } if (b.fear > 0) { b.fear += dt; if (b.fear > 0.7) return startFlee(w, f, thr); } }
    else if (td > 6) b.meet = null;
  } else { b.fear = 0; b.meet = null; }
  if (!b.st) { if (heavy(w)) plan(w, f, seek ? 9 : Math.max(2, left - 1)); else b.t = 0; return; }
  if (b.st === 'src') { // 베낄 물건으로
    const p = b.plan.src, late = w.now > b.till - 2500 || (!seek && left < 3);
    if (copyable(w, f, p) && f.morphCd <= 0) { b.face = { x: p.x, y: p.y + 0.4, z: p.z }; if (facing(f, p.x, p.z) < 0.35) { stop(f); if (copy(w, f, p)) { b.face = null; b.st = 'slot'; b.till = Math.max(b.till, w.now + 4000); go(w, f, b.plan.x, b.plan.y, b.plan.z, { eps: 0.12 }); } else b.st = ''; } return; }
    if (late && grab(w, f)) { b.face = null; return; }
    if (b.fail || !moving(f) || (seek && w.now > b.till + 3000)) { b.face = null; b.st = ''; b.fail = false; stop(f); }
    return;
  }
  if (b.st === 'slot') { // 변신한 채로 자리까지
    const q = b.plan, d = Math.hypot(q.x - f.x, q.z - f.z);
    if (moving(f) && (d > 0.12) && w.now < b.till + 6000 && !(seek && thr && td < 14 && d > 0.7 && w.rnd() < 0.8 * dt / L.react)) return; // (자리로 가다 술래가 보이면 그 자리에 멈춤)
    if (d < 1.2 && d > 0.12 && !q.close) { q.close = true; b.path = [[q.x, q.z, f.y]]; b.pi = 0; b.want = false; b.goal = null; b.eps = 0.08; return; } // 마지막은 벽에 붙여서
    stop(f); b.st = 'still'; const to = q.rot === null || q.rot === undefined ? scanFrom(w, f, 1)[0] || 0 : q.rot, k = Math.round(wrap(to - f.rot) / R.ROT); if (k && w.rnd() < 0.4 + L.camo) A.rot(w, f, k); return;
  }
  if (b.st === 'body') { if (moving(f)) return; if (b.fail && w.mode === 'hide' && left > 4) { b.st = ''; b.fail = false; return; } f.sit = true; b.st = 'still'; b.yaw = scanFrom(w, f, 1)[0] || f.yaw; return; }
  // 가만히 있기
  if (!seek) { if (f.as < 0 && left > 5 && w.set.morph && b.plan && b.plan.kind === 'prop') b.st = ''; return; }
  if (f.as < 0 && !b.face && !moving(f) && w.rnd() < dt * 0.4) b.yaw = scanFrom(w, f, 1)[0] || f.yaw;
  if (f.as < 0 && near < 7.5 && w.now - b.noisy < 12000 && !thr && w.rnd() < dt * 1.5) return startFlee(w, f, { x: who.x + w.rnd() * 6 - 3, y: who.y, z: who.z + w.rnd() * 6 - 3 }); // 소리를 냈는데 심장이 뜀 → 이쪽으로 오는 것. 들키기 전에 (대충 짐작한 쪽의 반대로) 빠져나감
  if (b.moveAt && w.now > b.moveAt) { b.moveAt = 0; if (near > (f.as < 0 ? 6 : P.NEAR + 2) && !thr) return relocate(w, f); }
  if (near < P.NEAR && near > 4 && !thr && f.whisCd <= 0 && w.rnd() < L.whistle * dt) A.whistle(w, f);
}
// 자리 옮기기: 변신한 채로 가까운 빈자리로 슬금슬금, 맨몸이면 새로 숨을 곳을 찾음
function relocate(w, f) {
  const b = f.bot; if (f.as < 0) { f.sit = false; b.st = ''; return; }
  const C = w.mind.free.filter((s) => { const d = Math.hypot(s.x - f.x, s.z - f.z); return d > 3 && d < 11 && Math.abs(s.y - f.y) < 0.6 && (TYPES[s.type].inn === TYPES[f.as].inn || TYPES[s.type].out === TYPES[f.as].out); }); if (!C.length) return;
  C.sort((p, q) => (p.type === f.as ? 0 : 5) + Math.hypot(p.x - f.x, p.z - f.z) - (q.type === f.as ? 0 : 5) - Math.hypot(q.x - f.x, q.z - f.z)); const s = C[Math.floor(w.rnd() * Math.min(3, C.length))];
  b.plan = { kind: 'prop', x: s.x, y: s.y, z: s.z, rot: s.rot, type: f.as }; b.st = 'slot'; b.till = w.now + 6000; w.mind.claims.set(f.id, b.plan); go(w, f, s.x, s.y, s.z, { eps: 0.12 });
}
function startFlee(w, f, s) { const b = f.bot; if (f.as >= 0) A.unmorph(w, f); f.sit = false; b.st = 'flee'; b.calm = 0; b.runT = 0; b.fear = 0; b.face = null; stop(f); w.mind.claims.delete(f.id); flee(w, f, s, 0); }
function flee(w, f, s, dt) {
  const b = f.bot, L = b.L; b.runT -= dt; if (s) b.calm = 0; else b.calm += dt; if (s) b.from = { x: s.x, y: s.y, z: s.z };
  if (b.calm > 0.5 && b.from && w.rnd() < L.trick * dt * 1.2 && grab(w, f)) return; // 모퉁이를 돌자마자 물건으로
  if (b.calm > 2.4) { b.st = ''; stop(f); return; }
  if (moving(f) && b.runT > 0) return;
  if (!heavy(w)) { b.t = 0; return; }
  const o = b.from || f; let best = null, bv = -1e9; const ax = f.x - o.x, az = f.z - o.z, am = Math.hypot(ax, az) || 1;
  for (let i = 0; i < 26; i++) {
    const n = N.randomNode(w.nav, w.rnd), dx = n.x - f.x, dz = n.z - f.z, m = Math.hypot(dx, dz, (n.y - f.y) * 2); if (m < 6 || m > 26) continue;
    const v = Math.hypot(n.x - o.x, n.z - o.z) * 0.6 - m * 0.25 + (dx * ax + dz * az) / m / am * 6 + (R.clear(w.W, o.x, o.y + 1.5, o.z, n.x, n.y + 1, n.z) ? 0 : 6) + w.rnd() * 3; if (v > bv) { bv = v; best = n; }
  }
  if (best) go(w, f, best.x, best.y, best.z); b.runT = 1.6 + w.rnd();
}

// ---------- 대기실 ----------
// 쉼터를 어슬렁거리고, 가끔 연습 물건으로 변신해 봄
function lounge(w, f, dt) {
  const b = f.bot; if (moving(f)) return;
  if (b.st === 'toy') { if (w.now > b.till) { A.unmorph(w, f); b.st = ''; } else if (w.rnd() < dt * 0.3) A.rot(w, f, 1); return; }
  if (b.st !== 'idle') { b.st = 'idle'; b.till = w.now + 800 + w.rnd() * 3500; b.scan = scanFrom(w, f, 2); f.sit = w.rnd() < 0.12; return; }
  if (w.now < b.till) return; b.st = ''; f.sit = false;
  if (w.set.morph && f.morphCd <= 0 && w.rnd() < 0.3) { const p = w.props.find((q) => copyable(w, f, q)); if (p && copy(w, f, p)) { b.st = 'toy'; b.till = w.now + 3000 + w.rnd() * 5000; return; } }
  for (let i = 0; i < 40; i++) { const n = N.randomNode(w.nav, w.rnd); if (n.y < 0.1 && Math.abs(n.x) < 7.5 && n.z > 3.5 && n.z < 18.5) return go(w, f, n.x, n.y, n.z, { k: 0.6 }); }
}

// ---------- sim이 부르는 것 ----------
function tick(w, f, h) {
  const b = f.bot, stuck = f.stun > 0 || f.role === 'turn' || f.role === 'wait' || (w.mode === 'hide' && f.role === 'seek') || w.mode === 'reveal' || w.mode === 'over';
  if (stuck) { if (b.path || b.want) stop(f); b.scan = b.face = null; b.t = Math.max(b.t, 0.25); if (f.air) R.moveBody(w.W, f, 0, 0, h, A.bodyR(f), A.bodyH(f), null); else f.vx = f.vz = 0; return; }
  b.t -= h;
  if (b.t <= 0) { const dt = b.L.react * (0.8 + w.rnd() * 0.4); b.t = dt; if (w.mode === 'lobby') lounge(w, f, dt); else if (f.role === 'hide') hider(w, f, dt); else seeker(w, f, dt); }
  if (f.stun > 0) return;
  look(w, f, h); drive(w, f, h);
}
// 소리가 남 (e = 사람 폰에 가는 것과 똑같은, 조금 어긋난 자리). src: 소리를 낸 사람
function hear(w, e, src) {
  if (w.mode !== 'seek') return; if (src.bot) { const b = src.bot, body = src.as < 0; b.noisy = w.now; if (w.rnd() < b.L.reloc * (body ? 2.4 : 1)) b.moveAt = w.now + (body ? 300 : 900) + w.rnd() * (body ? 900 : 2500); } // (맨몸이면 얼른, 변신했으면 눈치를 보고)
  const S = w.list.filter((o) => o.role === 'seek').map((o) => ({ o, d: Math.hypot(o.x - e.x, o.z - e.z) + Math.abs(o.y - e.y) * 3 })).sort((a, b) => a.d - b.d);
  S.forEach(({ o, d }, i) => { const b = o.bot; if (!b || b.tgt !== null || b.last) return; if (w.rnd() < b.L.hear * clamp(1.25 - d / 55, 0.2, 1) * (i ? 0.3 : 1) * (b.cue ? 0.35 : 1)) b.cue = { x: e.x, y: e.y, z: e.z, t: w.now, at: w.now + 350 + w.rnd() * 900, list: null }; });
}
function found(w, f) { const b = f.bot; b.stat.how[b.how] = (b.stat.how[b.how] || 0) + 1; b.tgt = b.last = b.ins = b.face = null; b.spot = -1; stop(f); b.t = 0.5 + w.rnd() * 0.5; }

module.exports = { LEVELS, use, newBot, setLevel, reset, round, tick, hear, found, know };
