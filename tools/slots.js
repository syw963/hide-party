// 물건을 놓을 자리를 맵에서 찾아 public/slots.json으로 적음: node tools/slots.js   (맵 · 물건 크기 · 아래 숫자를 고쳤을 때만 다시. 늘 같은 결과가 나옴)
// 방마다 벽 · 구석 · 가구 옆 · 화단 옆 · 책상 앞 · 마당 가운데를 훑어서 어울리는 물건 종류와 함께 고름. 아래는 어기지 않음:
//  · 벽 · 가구 · 덤불 · 다른 자리와 안 겹치고, 문 앞 · 계단 · 다리 · 연못에는 안 둠
//  · 모든 자리에 물건이 다 놓여도 옆으로 1.1m(원래 좁은 곳은 0.88m)가 남아 길이 안 끊김. 봇이 다니는 길(nav.js의 이음)도 안 가로막음
//  · 두 건물이 거울처럼 같으므로 오른쪽 절반에서 고른 자리를 왼쪽에도 똑같이 둠 (벽에 그려진 문이 서로 달라 안 되는 몇 곳만 따로)
'use strict';
const fs = require('fs'), path = require('path');
const R = require('../public/rules.js'), N = require('../nav.js'), LAY = require('../layout.js'), { placeSlot } = LAY;
const { TYPES, TYPE } = R, map = require('../public/map.json'), W = R.makeWorld(map), nav = N.build(W), rnd = R.rng(20260718);
const F = 3.6, GAP = 0.25, B = map.boxes.map((b) => ({ k: b.kind, e: b.kind === 'hedge' || b.kind === 'boxwood' ? 0.17 : 0, b })) /* e: 산울타리 · 회양목의 잎이 상자 밖으로 나온 만큼 */.map(({ k, e, b }) => ({ k, x0: b.x - b.sx / 2 - e, x1: b.x + b.sx / 2 + e, z0: b.z - b.sz / 2 - e, z1: b.z + b.sz / 2 + e, y0: b.y0, y1: b.y0 + b.h })), near0 = (v) => (Math.abs(v) < 1e-9 ? 0 : v);
const rad = (T) => Math.max(...T.map((t) => TYPES[t].r)), tall = (T) => Math.max(...T.map((t) => TYPES[t].h)), ids = (s) => s.split(' ').map((k) => { if (TYPE[k] === undefined) throw new Error(k); return TYPE[k]; });

// ---------- 방과 거기 어울리는 물건 ----------
// { 이름, 네모 [x0, x1, z0, z1] (오른쪽 절반), 바닥 높이 y, 자리 수 n, w: 벽에 붙일 것, t: 탁자 앞, f: 아무 데나 서 있는 것, row: 나란히 놓는 묶음 수, pair: 책상+의자 수, free: 벽에서 떨어진 자리 수 }
const SEAT = 'chair roller stool', AREAS = [
  // 1층 안
  { a: '뒤채', q: [19.5, 28.5, -15.5, -6.5], y: 0, n: 9, w: 'chair roller desk stool books box boxes bag plant fire locker globe', f: 'chair stool bag box', row: 2, pair: 1, free: 1 },
  { a: '우편함', q: [21.1, 26.9, -6.5, -2.9], y: 0, n: 4, w: 'bin box boxes umbrella fire bag plant stool', row: 1 },
  { a: '뒤 복도 안쪽', q: [13.5, 21.1, -6.5, -2.9], y: 0, n: 5, w: 'fire bin umbrella water plant locker box boxes chair stool', row: 1 },
  { a: '뒤 복도 바깥쪽', q: [26.9, 34.5, -6.5, -2.9], y: 0, n: 5, w: 'fire bin umbrella water plant locker boxes box bag', row: 1 },
  { a: '서쪽 방', q: [13.5, 19.2, -2.9, 8], y: 0, n: 7, w: 'plant bin stool water umbrella chair bag fire box boxes locker', t: SEAT + ' bag', f: 'stool chair bag', row: 1, free: 1 },
  { a: '로비', q: [19.2, 28.8, 1.2, 8], y: 0, n: 8, w: 'plant umbrella bin chair stool bag fire water globe books', t: SEAT + ' bag', f: 'stool chair', row: 1 },
  { a: '도서관', q: [28.8, 34.5, -2.9, 8], y: 0, n: 7, w: 'books chair stool globe bag plant box boxes bin roller desk', t: SEAT + ' books bag', f: 'stool books chair', row: 1, free: 1 },
  { a: '안쪽 날개채', q: [8, 13.5, -2.5, 6.5], y: 0, n: 7, w: 'chair books bag globe locker plant bin box boxes desk umbrella', t: 'chair roller stool bag', row: 1 },
  { a: '바깥쪽 날개채', q: [34.5, 40, -2.5, 6.5], y: 0, n: 7, w: 'chair desk roller books bag globe locker boxes plant bin', f: 'chair stool', row: 2, pair: 1 },
  // 2층
  { a: '2층 뒤 복도', q: [13.5, 34.5, -6.5, -2.9], y: F, n: 7, w: 'fire bin plant locker water umbrella box boxes chair stool books', row: 2 },
  { a: '2층 홀', q: [19.2, 28.8, -2.9, 5], y: F, n: 6, w: 'plant chair stool bin water bag globe books fire', f: 'stool chair plant', row: 1 },
  { a: '2층 안쪽 방', q: [13.5, 19.2, -2.9, 5], y: F, n: 6, w: 'locker books globe boxes box water plant roller bag', t: SEAT + ' box', row: 1 },
  { a: '2층 교실', q: [28.8, 34.5, -2.9, 5], y: F, n: 6, w: 'chair books bag globe locker plant bin boxes desk', t: 'chair roller stool bag', row: 1 },
  // 3층
  { a: '3층', q: [13.5, 34.5, -6.5, 3.6], y: 2 * F, n: 14, w: 'chair roller desk stool boxes box books locker globe bag plant water bin fire', t: SEAT + ' bag books box', f: 'chair stool plant box roller', row: 3, pair: 2, free: 3 },
  // 2층 바깥: 테라스 · 날개채 옥상
  { a: '테라스', q: [13.5, 34.5, 5, 8], y: F, n: 7, out: 1, w: 'plant jar cone bag bin topiary', row: 2 },
  { a: '날개채 옥상', q: [8, 13.5, -2.5, 6.5], y: F, n: 5, out: 1, w: 'plant jar cone bin topiary bag', f: 'cone plant jar', row: 1, free: 1 },
  // 마당 (쉼터와 골목은 가운데에 걸쳐 있어 x 0 ~ 8만 적음)
  { a: '쉼터', q: [0, 8, 3, 19], y: 0, n: 13, out: 1, w: 'lantern topiary rock jar plant bag bin cone', t: 'bag bin plant cone', f: 'lantern topiary rock cone jar', row: 2, free: 5 },
  { a: '골목', q: [0, 8, -9, 3], y: 0, n: 6, out: 1, w: 'jar plant bin topiary cone bag rock', f: 'topiary cone rock lantern', row: 1, free: 1 },
  { a: '안쪽 앞마당', q: [8, 22, 6.5, 13.4], y: 0, n: 6, out: 1, w: 'topiary plant jar bin bag cone lantern rock', f: 'lantern topiary rock', row: 1, free: 2 },
  { a: '바깥쪽 앞마당', q: [26, 40, 6.5, 13.4], y: 0, n: 6, out: 1, w: 'topiary plant jar bin bag cone lantern rock', f: 'lantern topiary rock cone', row: 1, free: 2 },
  { a: '연못가', q: [8, 40, 12, 18.8], y: 0, n: 6, out: 1, w: 'rock lantern topiary jar plant bag cone', f: 'lantern rock topiary', free: 2 },
  { a: '좌대길', q: [0, 40, 18.8, 22], y: 0, n: 5, out: 1, w: 'topiary plant lantern bag bin cone rock', f: 'lantern topiary cone', free: 2 },
  { a: '뒤뜰 안쪽', q: [8, 19.4, -15.5, -2.6], y: 0, n: 6, out: 1, w: 'jar rock topiary plant lantern bin cone bag', f: 'rock topiary lantern', row: 1, free: 2 },
  { a: '뒤뜰 바깥쪽', q: [28.6, 40, -15.5, -2.6], y: 0, n: 6, out: 1, w: 'jar rock topiary plant lantern bin cone bag', f: 'rock topiary lantern', row: 1, free: 2 },
  { a: '주차장', q: [0, 40, -22, -15.5], y: 0, n: 7, out: 1, w: 'cone bin bag plant topiary rock', f: 'cone topiary', row: 1, free: 3 },
];
for (const A of AREAS) for (const k of ['w', 't', 'f']) { A[k] = A[k] ? ids(A[k]) : []; for (const t of A[k]) if (!(A.out ? TYPES[t].out : TYPES[t].inn)) throw new Error(A.a + ' ' + TYPES[t].k); }

// ---------- 두면 안 되는 곳 ----------
// 부딪힘 상자에는 없고 그림에만 있는 닫힌 문 (다산관 = kmladasan.js의 dr, 충무관 = kmlachung.js의 door): [층, x, z, 문이 보는 쪽 x, z, 너비]
const DOORS = [[0, -27.1, -0.9, -1, 0, 0.95], [0, -20.9, -0.9, 1, 0, 0.95], [0, -22.85, -6.25, 0, 1, 0.9], [0, -25.15, -6.25, 0, 1, 0.9], [0, -13.75, 2.7, -1, 0, 0.95], [0, -28.9, -0.9, -1, 0, 0.95], [0, -34.5, -1.2, -1, 0, 0.95], [0, -9.3, -2.25, 0, 1, 0.85], [1, -19.3, -1.75, -1, 0, 1.5], [1, -26.35, -6.25, 0, 1, 0.95], [1, -23.65, -6.25, 0, 1, 0.95], [1, -21.25, -6.25, 0, 1, 1.5], [1, -14.55, -6.25, 0, 1, 0.95], [1, -33.4, -6.25, 0, 1, 0.95], [1, -34.25, -3.7, 1, 0, 0.95], [1, -28.9, -0.9, -1, 0, 1.5], [0, 28.7, -1.9, -1, 0, 0.96], [0, 27.1, -0.9, 1, 0, 0.96], [0, 22.65, -6.25, 0, 1, 0.96], [0, 24.1, -6.25, 0, 1, 0.96], [0, 33.3, -3, 0, -1, 0.96], [0, 19.1, 0.45, -1, 0, 0.96], [0, 13.75, 6.5, 1, 0, 0.96], [0, 13.5, 2.4, -1, 0, 0.96], [0, 34.5, 5.4, 1, 0, 0.96], [0, 39.96, -1.2, -1, 0, 0.96], [1, 28.7, 0.35, -1, 0, 0.96], [1, 19.3, 2.25, 1, 0, 0.96], [1, 25, -6.25, 0, 1, 0.96], [1, 26.25, -6.25, 0, 1, 0.96], [1, 30.1, -2.8, 0, 1, 0.96], [0, 25, -6.5, 0, -1, 0.96], [0, 23.8, -6.5, 0, -1, 0.96]];
const ODD = [[0, 34.4, 8.33]]; // 그림에만 있는 돌단이 튀어나온 곳 [층, |x|, z]
const BAN = { 0: [], [F]: [], [2 * F]: [] }, levels = [0, F, 2 * F];
for (const Y of levels) {
  for (const b of B) {
    if (['ihead', 'transom'].includes(b.k) && b.y0 > Y + 2 && b.y0 < Y + 3 && !R.bodyHit(W, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, Y, 0.3)) { const a = b.x1 - b.x0 > b.z1 - b.z0, p = 1.15, s = 0.1; BAN[Y].push([b.x0 - (a ? s : p), b.x1 + (a ? s : p), b.z0 - (a ? p : s), b.z1 + (a ? p : s)]); } // 문 앞뒤
    if (['step', 'ostep', 'bridge', 'landing'].includes(b.k) && b.y0 < Y + 0.4 && b.y1 > Y - 0.4 && (b.y1 < Y + 0.4 || b.k === 'bridge')) BAN[Y].push([b.x0 - 1, b.x1 + 1, b.z0 - 1, b.z1 + 1]); // 계단 · 다리 끝
  }
  for (const [k, x, z, nx, nz, w] of DOORS) if (levels[k] === Y) { const b = x + nx * 0.95, c = z + nz * 0.95, h = w / 2 + 0.1; BAN[Y].push(nx ? [Math.min(x, b), Math.max(x, b), z - h, z + h] : [x - h, x + h, Math.min(z, c), Math.max(z, c)]); }
  for (const [k, x, z] of ODD) if (levels[k] === Y) for (const s of [-1, 1]) BAN[Y].push([s * x - 0.3, s * x + 0.3, z - 0.3, z + 0.3]);
  for (const d of map.deco) { if (d.t === 'exit' && Math.abs(d.y - Y) < 0.1) BAN[Y].push([d.x0 - 0.9, d.x1 + 0.9, d.z0 - 0.9, d.z1 + 0.9]); if (d.t === 'pond' && !Y) BAN[Y].push([d.x0, d.x1, d.z0, d.z1]); }
}
const inRect = (q, x, z, r) => Math.hypot(x - R.clamp(x, q[0], q[1]), z - R.clamp(z, q[2], q[3])) < r;
const boxGap = (b, x, z) => Math.hypot(x - R.clamp(x, b.x0, b.x1), z - R.clamp(z, b.z0, b.z1));
// 벽 · 가구 · 문 · 계단 · 덤불에 안 걸리고 바닥이 평평한지
function still(Y, x, z, r, h) {
  if (Math.abs(x) > 40 - r || Math.abs(z) > 22 - r || no.some((q) => q[0] === Y && Math.hypot(Math.abs(q[1]) - Math.abs(x), q[2] - z) < 0.7) || BAN[Y].some((q) => inRect(q, x, z, r))) return false;
  if (R.bodyHit(W, x, z, Y, r, h)) return false; for (const b of B) if (b.y0 < Y + h && b.y1 > Y + 0.02 && boxGap(b, x, z) < r + 0.008) return false;
  for (let i = 0; i < 9; i++) { const a = i / 8 * R.TAU, q = i < 8 ? r + 0.05 : 0; if (Math.abs(R.floorAt(W, x + Math.sin(a) * q, z + Math.cos(a) * q, Y) - Y) > 0.005) return false; }
  return Y > 1 || !map.bushes.some((u) => Math.hypot(u.x - x, u.z - z) < u.r * 0.85 + r + 0.05);
}

// ---------- 길이 남는지: 10cm 칸마다 가장 가까운 벽까지의 거리 ----------
const S = 0.1, GX = 800, GZ = 440, D = {}; const gi = (x) => Math.floor((x + 40) / S), gz = (z) => Math.floor((z + 22) / S);
for (const Y of levels) {
  const d = (D[Y] = new Float32Array(GX * GZ).fill(1.2)), put = (x0, x1, z0, z1, f) => { for (let j = Math.max(0, gz(z0)); j <= Math.min(GZ - 1, gz(z1)); j++) for (let i = Math.max(0, gi(x0)); i <= Math.min(GX - 1, gi(x1)); i++) { const v = f((i + 0.5) * S - 40, (j + 0.5) * S - 22); if (v < d[j * GX + i]) d[j * GX + i] = v; } };
  for (const b of B) if (b.y0 < Y + R.P.H && b.y1 > Y + R.P.STEP + 0.001) put(b.x0 - 1.2, b.x1 + 1.2, b.z0 - 1.2, b.z1 + 1.2, (x, z) => boxGap(b, x, z));
  put(-40, 40, -22, 22, (x, z) => (Math.abs(R.floorAt(W, x, z, Y) - Y) > 0.46 ? 0 : Math.min(40 - Math.abs(x), 22 - Math.abs(z))));
}
const D0 = Object.fromEntries(levels.map((Y) => [Y, D[Y].slice()]));
// (x, z)에 반지름 r을 놓아도, 놓기 전에 이어져 있던 자리들이 여전히 이어지는지 (둘레 몇 m만 봄)
function open(Y, x, z, r, c) {
  const d = D[Y], K = r + c + 1.5, i0 = Math.max(0, gi(x - K)), i1 = Math.min(GX - 1, gi(x + K)), j0 = Math.max(0, gz(z - K)), j1 = Math.min(GZ - 1, gz(z + K)), w = i1 - i0 + 1, n = w * (j1 - j0 + 1), st = new Uint8Array(n), rim = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (d[j * GX + i] >= c) st[(j - j0) * w + i - i0] = Math.hypot((i + 0.5) * S - 40 - x, (j + 0.5) * S - 22 - z) - r < c ? 2 : 1; // 1 남는 칸 · 2 새로 막히는 칸
  for (let k = 0; k < n; k++) if (st[k] === 1) { const a = k % w; if ((a && st[k - 1] === 2) || (a < w - 1 && st[k + 1] === 2) || (k >= w && st[k - w] === 2) || (k < n - w && st[k + w] === 2)) rim.push(k); }
  let big = 0; for (const s of rim) { if (st[s] !== 1) continue; let q = 0; const L = [s]; st[s] = 3; while (L.length) { const k = L.pop(), a = k % w; q++; for (const m of [a ? k - 1 : -1, a < w - 1 ? k + 1 : -1, k - w, k + w]) if (m >= 0 && m < n && st[m] === 1) { st[m] = 3; L.push(m); } } if (q > 6 && ++big > 1) return false; }
  return true;
}
function take(Y, x, z, r) { const d = D[Y], K = r + 1.2; for (let j = Math.max(0, gz(z - K)); j <= Math.min(GZ - 1, gz(z + K)); j++) for (let i = Math.max(0, gi(x - K)); i <= Math.min(GX - 1, gi(x + K)); i++) { const v = Math.hypot((i + 0.5) * S - 40 - x, (j + 0.5) * S - 22 - z) - r; if (v < d[j * GX + i]) d[j * GX + i] = Math.max(0, v); } }
// 봇의 길: 이 물건을 놓아도 남은 자리 사이의 이음이 물건을 뚫고 지나가지 않는지. 그리고 1m 안에 설 자리가 있는지
const off = new Uint8Array(nav.nodes.length), seg = (px, pz, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1, t = R.clamp(((px - a.x) * dx + (pz - a.z) * dz) / l, 0, 1); return Math.hypot(a.x + dx * t - px, a.z + dz * t - pz); };
function lanes(Y, x, z, r) {
  let by = false; for (const n of nav.nodes) { if (Math.abs(n.y - Y) > 0.7 || off[n.k]) continue; const d = Math.hypot(n.x - x, n.z - z); if (d > r + 2 || d < r + 0.42) continue; if (!by && d < 2.3 && Math.abs(n.y - Y) < 0.1) { const k = Math.min(1, 0.92 / d); by = N.walk(W, n.x, n.z, n.y, x + (n.x - x) * k, z + (n.z - z) * k, false) !== null; }
    for (let e = nav.eS[n.k]; e < nav.eS[n.k + 1]; e++) { const m = nav.nodes[nav.eT[e]]; if (!off[m.k] && Math.hypot(m.x - x, m.z - z) >= r + 0.42 && seg(x, z, n, m) < r + 0.4) return false; } }
  return by;
}

// ---------- 고르기 ----------
const slots = [], no = [], gapTo = (Y, x, z, r, mates) => { let g = 9; for (const s of slots) if (s.y === Y && !(mates && mates.includes(s))) g = Math.min(g, Math.hypot(s.X - x, s.Z - z) - r - s.r); return g; };
const okAt = (Y, x, z, T, mates) => { const r = rad(T); return still(Y, x, z, r, tall(T)) && gapTo(Y, x, z, r, mates) >= GAP && open(Y, x, z, r, 0.55) && open(Y, x, z, r, 0.44) && lanes(Y, x, z, r); };
// 자리 하나 (s)를 놓음. s = { a, y, x, z (벽에 닿는 점 또는 가운데), rot, on(벽 · 탁자에서 떨어지는 만큼을 물건 크기로), k, t } → 가장 큰 물건이 놓이는 자리 X · Z · r도 기억
function spot(s) { const big = s.t.reduce((a, b) => (TYPES[b].r > TYPES[a].r ? b : a)), p = placeSlot([s.x, s.y, s.z, s.rot, s.k], big); return Object.assign(s, { X: p.x, Z: p.z, r: TYPES[big].r }); }
const fits = (s, mates) => okAt(s.y, s.X, s.Z, s.t, mates);
function commit(s) { slots.push(s); take(s.y, s.X, s.Z, s.r); for (const n of nav.nodes) if (Math.abs(n.y - s.y) <= 1 && Math.hypot(n.x - s.X, n.z - s.Z) < s.r + 0.42) off[n.k] = 1; }
const undo = []; // 여럿을 한꺼번에 놓아 보다가 안 되면 되돌림
const save = () => undo.push([slots.length, Object.fromEntries(levels.map((Y) => [Y, D[Y].slice()])), off.slice()]), back = () => { const [n, d, o] = undo.pop(); slots.length = n; for (const Y of levels) D[Y].set(d[Y]); off.set(o); }, keep = () => undo.pop();
const mirror = (s) => spot({ ...s, x: near0(-s.x), rot: near0(R.wrap(-s.rot)) });
// 지금까지 놓은 물건을 피해 쉼터에서 갈 수 없는 자리들
function strays() { const root = nav.nodes.filter((n) => !off[n.k] && n.y === 0).reduce((a, b) => (Math.hypot(b.x, b.z - 7) < Math.hypot(a.x, a.z - 7) ? b : a)), seen = new Uint8Array(nav.nodes.length), st = [root.k]; seen[root.k] = 1; while (st.length) { const c = st.pop(); for (let e = nav.eS[c]; e < nav.eS[c + 1]; e++) { const t = nav.eT[e]; if (!off[t] && !seen[t]) { seen[t] = 1; st.push(t); } } } return nav.nodes.filter((n) => !off[n.k] && !seen[n.k]); }
// 여러 자리를 양쪽 건물에 함께 놓기. 하나라도 안 되면 모두 없던 일로. 가운데(x≈0)에 걸치거나 one이면 이것만
let gid = 0;
function placeAll(L, one) {
  save(); const mid = one || L.some((s) => Math.abs(s.X) < s.r + 0.45), side = mid ? [L] : [L, L.map(mirror)];
  for (const G of side) { const g = L.length > 1 ? ++gid : 0; for (const s of G) { s.g = g; const mates = slots.filter((q) => g && q.g === g && (s.pair || q.pair)); if (!fits(s, mates)) { back(); return false; } commit(s); } }
  if (strays().length) { back(); return false; } keep(); return true;
}
const ENDS = new Set(['bench', 'sofa', 'pew', 'obench', 'mailbox', 'vend', 'podium', 'postbox', 'crate', 'locker', 'stele', 'board']); // 앞을 가리면 이상한 것: 옆구리에만 붙임
const TABLE = new Set(['table', 'desk', 'labtable', 'picnic', 'chairs', 'drum', 'mat', 'piano']), FACE = [[0, 1], [0, -1], [1, 0], [-1, 0]];
// 방 안의 벽면 · 가구 옆면을 따라가며 놓을 수 있는 자리 찾기
function faces(A, side = 1) { // side -1: 왼쪽 건물에서
  const [x0, x1, z0, z1] = A.q, Y = A.y, out = [];
  for (const b of B) {
    if (b.y0 > Y + 0.15 || b.y1 < Y + 0.7 || b.x1 < x0 - 0.5 || b.x0 > x1 + 0.5 || b.z1 < z0 - 0.5 || b.z0 > z1 + 0.5 || ['rail', 'srail', 'brail', 'car', 'cabin', 'bridge', 'step', 'ostep', 'swall'].includes(b.k)) continue; const tb = TABLE.has(b.k), T = tb && A.t.length ? A.t : A.w; if (!T.length) continue;
    const long = b.x1 - b.x0 > b.z1 - b.z0; for (const [nx, nz] of FACE) {
      if (ENDS.has(b.k) && (nz !== 0) === long) continue;
      const lo = nx ? b.z0 : b.x0, hi = nx ? b.z1 : b.x1, at = nx ? (nx > 0 ? b.x1 : b.x0) : nz > 0 ? b.z1 : b.z0, rot = Math.atan2(nx, nz), mk = (u) => { const s = spot({ a: A.a, y: Y, x: nx ? at : u, z: nx ? u : at, rot, k: tb ? 2 : 1, t: T }); return side < 0 ? mirror(s) : s; }, good = (u) => { const s = mk(u), X = s.X * side; return X >= x0 && X <= x1 && s.Z >= z0 && s.Z <= z1 && still(Y, s.X, s.Z, s.r, tall(T)); };
      let from = null; for (let u = lo + 0.1; u <= hi - 0.1 + 1e-6 || from !== null; u += 0.1) { const v = u <= hi - 0.1 + 1e-6 && good(u); if (v && from === null) from = u; if (!v && from !== null) { const to = u - 0.1; for (let p = from; p <= to + 1e-6; p += 0.1) { const end = Math.min(p - from, to - p), hug = end < 0.05 && !(end === 0 && (p <= lo + 0.11 || p >= hi - 0.11)); out.push({ mk, u: p, s: mk(p), v: (hug ? 0.55 : end < 0.05 ? 0.2 : 0) + (tb ? 0.25 : 0), lo: from, hi: to, wall: !tb }); } from = null; } }
    }
  }
  return out;
}
const spread = (A, s, d) => slots.every((q) => q.y !== s.y || Math.hypot(q.X - s.X, q.Z - s.Z) >= d); // 자리끼리 너무 몰리지 않게
function fill(A) {
  const [x0, x1, z0, z1] = A.q, area = (x1 - x0) * (z1 - z0), base = Math.sqrt(area / A.n), cnt = () => slots.filter((s) => s.a === A.a && s.X > -0.5).length, F0 = faces(A);
  const order = (L) => L.map((c) => ({ c, v: c.v + rnd() })).sort((p, q) => q.v - p.v).map((q) => q.c);
  // 1) 나란히 놓는 묶음 2) 책상 + 의자 3) 벽에서 떨어진 자리 4) 나머지는 벽 · 가구 옆
  const small = A.w.filter((t) => TYPES[t].r <= 0.36); let rows = 0, pairs = 0, free = 0;
  for (const c of order(F0.filter((c) => c.wall))) { if (rows >= (A.row || 0) || cnt() + 2 > A.n) break; if (!spread(A, c.s, base * 0.8)) continue; const st = 2 * rad(small) + GAP + 0.01, n = rnd() < 0.55 && cnt() + 3 <= A.n ? 3 : 2, L = Array.from({ length: n }, (_, i) => c.u + st * i); if (L[n - 1] > c.hi + 1e-6) continue; if (placeAll(L.map((u) => spot({ ...c.mk(u), t: small })))) rows++; }
  for (const c of order(F0.filter((c) => c.wall))) { if (pairs >= (A.pair || 0) || cnt() + 2 > A.n) break; if (!spread(A, c.s, base * 0.6)) continue; const d = spot({ ...c.s, t: [TYPE.desk], pair: 1 }), n = [Math.sin(d.rot), Math.cos(d.rot)], e = spot({ a: A.a, y: A.y, x: d.X + n[0] * 0.82, z: d.Z + n[1] * 0.82, rot: R.wrap(d.rot + Math.PI), k: 0, t: ids(SEAT), pair: 1 }); if (placeAll([d, e])) pairs++; }
  const G = []; for (let x = Math.max(x0, 0) + 0.4; x < x1; x += 0.4) for (let z = z0 + 0.4; z < z1; z += 0.4) { const i = gz(z) * GX + gi(x); if (A.f.length && D[A.y][i] > rad(A.f) + 0.62) G.push({ s: spot({ a: A.a, y: A.y, x: +x.toFixed(2), z: +z.toFixed(2), rot: 0, k: 0, t: A.f }), v: 0 }); }
  for (const c of order(G)) { if (free >= (A.free || 0) || cnt() >= A.n) break; if (spread(A, c.s, base) && placeAll([c.s])) free++; }
  for (const k of [1, 0.85, 0.7, 0.55, 0.42]) for (const c of order(F0)) { if (cnt() >= A.n) break; if (!spread(A, c.s, base * k)) continue; if (placeAll([c.s])) continue; const s = spot({ ...c.s, t: c.s.t.filter((t) => TYPES[t].r <= 0.3) }); if (s.t.length > 1 && placeAll([s])) continue; }
  for (const c of order(G)) { if (cnt() >= A.n) break; if (spread(A, c.s, base * 0.5)) placeAll([c.s]); }
  // 5) 두 건물의 꾸밈(그려진 문)이 달라 한쪽에만 놓을 수 있는 자리로 모자란 만큼
  for (const side of [1, -1]) { const num = () => slots.filter((s) => s.a === A.a && s.X * side > -0.5).length; if (num() >= A.n) continue; const L = faces(A, side); for (const k of [0.8, 0.55, 0.4]) for (const c of order(L)) { if (num() >= A.n) break; if (!spread(A, c.s, base * k)) continue; if (placeAll([c.s], true)) continue; const s = spot({ ...c.s, t: c.s.t.filter((t) => TYPES[t].r <= 0.3) }); if (s.t.length > 1) placeAll([s], true); } }
}
// 5m 안에 자리가 하나도 없는 데를 찾아 메움
function patch() {
  const bare = () => nav.nodes.filter((n) => !off[n.k] && !slots.some((s) => Math.abs(s.y - n.y) < 1.7 && Math.hypot(s.X - n.x, s.Z - n.z) < 5)); let L = null, B1 = bare();
  while (B1.length) {
    L = L || AREAS.flatMap((A) => { const o = faces(A).concat(faces(A, -1)).map((c) => ({ A, s: c.s })); for (let x = Math.max(A.q[0], 0) + 0.4; x < A.q[1]; x += 0.4) for (let z = A.q[2] + 0.4; z < A.q[3]; z += 0.4) if (A.f.length && D[A.y][gz(z) * GX + gi(x)] > rad(A.f) + 0.62) for (const e of [1, -1]) o.push({ A, s: spot({ a: A.a, y: A.y, x: +(x * e).toFixed(2), z: +z.toFixed(2), rot: 0, k: 0, t: A.f }) }); return o; });
    const val = (c) => { let v = 0; for (const n of B1) if (Math.abs(c.s.y - n.y) < 1.7 && Math.hypot(c.s.X - n.x, c.s.Z - n.z) < 5) v++; return v; }; L = L.map((c) => ({ ...c, v: val(c) })).filter((c) => c.v > 3).sort((a, b) => b.v - a.v || a.s.X - b.s.X || a.s.Z - b.s.Z); const hit = L.find((c) => placeAll([c.s], true)); if (!hit) break; L.splice(L.indexOf(hit), 1); B1 = bare();
  }
}
for (const A of AREAS) fill(A);
patch();

// ---------- 어디에 서도 가까이에 물건이 있는지 볼 점들 (layout.js가 씀) ----------
const pts = []; for (const n of nav.nodes) if (!pts.some((p) => p[1] === n.y && Math.hypot(p[0] - n.x, p[2] - n.z) < 1.9)) pts.push([n.x, n.y, n.z]);

const names = AREAS.map((A) => A.a), f2 = (v) => +near0(v).toFixed(2), pack = () => slots.map((s) => [f2(s.x), f2(s.y), f2(s.z), +near0(s.rot).toFixed(4), s.k, names.indexOf(s.a), s.g || 0, s.t.map((t) => TYPES[t].k).join(' ')]);
// 실제로 판을 많이 뽑아 봄: 작은 물건이 놓이거나 구역이 반쪽일 때도 못 가는 데가 안 생기고, 빈 자리마다 1m 안까지 걸어갈 수 있는지. 생기면 그 옆 자리를 빼고 다른 데서 채움
const lvl = (y) => levels.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
for (let it = 0; it < 12; it++) {
  LAY.use({ slots: pack(), pts, lobby: [], areas: names }); const hit = new Set();
  for (const zone of ['all', 'dasan', 'chungmu']) for (let s = 1; s <= 150; s++) { R.setZone(W, zone); const P = LAY.pick(W, R.rng(s * 131 + it), { zone }); R.setProps(W, P); for (const n of nav.nodes) off[n.k] = n.x < W.x0 + 0.5 || n.x > W.x1 - 0.5 || R.propHit(W, n.x, n.z, n.y, 0.42) ? 1 : 0; for (const n of strays()) { let b = null, bd = 2.2; for (const q of slots) if (q.y === lvl(n.y)) { const d = Math.hypot(q.X - n.x, q.Z - n.z); if (d < bd && P.some((p) => p.y === q.y && Math.hypot(p.x - q.X, p.z - q.Z) < 0.4)) { bd = d; b = q; } } if (b) hit.add(b); }
    for (const f of LAY.free(W, P)) if (!nav.nodes.some((m) => { if (off[m.k] || Math.abs(m.y - f.y) > 0.5) return false; const d = Math.hypot(m.x - f.x, m.z - f.z), k = Math.min(1, 0.95 / d); return d < 2.4 && N.walk(W, m.x, m.z, m.y, f.x + (m.x - f.x) * k, f.z + (m.z - f.z) * k, false, true) !== null; })) hit.add(slots.find((q) => q.y === f.y && Math.hypot(q.X - f.x, q.Z - f.z) < 0.3)); }
  R.setZone(W, 'all'); R.setProps(W, []); console.log(`뽑아 보기 ${it + 1}: 길을 막는 자리 ${hit.size}`); if (!hit.size) break;
  hit.delete(undefined); for (const q of hit) no.push([q.y, q.X, q.Z]); const left = slots.filter((q) => !no.some((e) => e[0] === q.y && Math.hypot(Math.abs(e[1]) - Math.abs(q.X), e[2] - q.Z) < 0.7)); slots.length = 0; for (const Y of levels) D[Y].set(D0[Y]); off.fill(0); for (const q of left) commit(q); for (const A of AREAS) fill(A); patch();
}

// ---------- 대기실 연습 물건: 쉼터에 여러 종류를 하나씩 (실내 물건도 섞어서) ----------
const LOBBY = ids('chair roller desk bin plant box books globe bag cone lantern topiary rock jar umbrella'), lob = [], keepS = slots.slice(); slots.length = 0;
{ const inn = keepS.filter((s) => s.a === '쉼터' && s.r <= 0.5 && s.Z < 17 && s.Z > 4), L = LOBBY.map((t) => [t, rnd()]).sort((a, b) => TYPES[b[0]].r - TYPES[a[0]].r || a[1] - b[1]).map((q) => q[0]), used = new Set();
  for (const t of L) { const c = inn.filter((s) => !used.has(s) && s.r + 1e-6 >= TYPES[t].r).map((s) => ({ s, v: Math.min(3, ...lob.map((p) => Math.hypot(p.x - s.X, p.z - s.Z))) + rnd() * 0.8 })).sort((a, b) => b.v - a.v)[0]; if (!c || lob.length >= 14) continue; used.add(c.s); const p = placeSlot([c.s.x, c.s.y, c.s.z, c.s.rot, c.s.k], t); lob.push({ type: t, x: +p.x.toFixed(2), y: 0, z: +p.z.toFixed(2), rot: +R.wrap(p.rot).toFixed(2) }); } }
slots.push(...keepS);

fs.writeFileSync(path.join(__dirname, '..', 'public', 'slots.json'), `{\n"note": "tools/slots.js가 만든 파일. slots = [x, y, z, rot, k(0 그 자리 · 1 벽에서 물건 크기만큼 · 2 탁자에서 떨어짐), 구역, 묶음, 어울리는 물건]",\n"areas": ${JSON.stringify(names)},\n"slots": [\n${pack().map((s) => JSON.stringify(s)).join(',\n')}\n],\n"lobby": ${JSON.stringify(lob.map((p) => [TYPES[p.type].k, p.x, p.y, p.z, p.rot]))},\n"pts": ${JSON.stringify(pts.map((p) => p.map((v) => +v.toFixed(1))))}\n}\n`);
console.log('자리', slots.length, '· 연습 물건', lob.length, '· 점', pts.length);
for (const A of AREAS) { const L = slots.filter((s) => s.a === A.a), r = L.filter((s) => s.X > 0.01).length, l = L.filter((s) => s.X < -0.01).length; console.log(' ', A.a.padEnd(10, '　'), '바란 수', String(A.n).padStart(2), ' 오른쪽', r, '왼쪽', l, '가운데', L.length - r - l, ' 묶음', new Set(L.map((s) => s.g).filter(Boolean)).size); }
