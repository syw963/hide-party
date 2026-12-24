// 민사고 맵의 그림: 다산관(블루, -x) · 충무관(레드, +x) · 그 사이 소나무 쉼터.
// 모양 · 색 · 무늬 · 빛은 정우가 준 캠퍼스 3D 파일(민사고-캠퍼스-3D)의 것을 그대로 옮겨 씀. 그 파일의 도구 = kmlakit.js, 두 건물 실내 = kmlachung.js(충무관) · kmladasan.js(다산관).
// 게임 규칙(충돌 · 시야 · 봇 길)은 maps.json의 상자가 정하고, 여기서는 그 상자 크기에 맞춰 원본 모습을 입혀요. (건물은 원본의 절반쯤, 층 높이는 게임에 맞게 높임)
//
// game.js에서 부르는 곳: begin(맵 만들기 시작), paintGround(마당 바닥 그림), box(상자마다), build(마무리), tick(매 화면). ownWalls = 바깥 담을 여기서 그림.
// 담 밖 풍경은 원본 3D의 두 건물 사이에 서서 둘레를 찍은 그림(kmla-view.webp) 한 장. 지도 자료: © OpenStreetMap 기여자, 고도 SRTM
// 숫자는 tools/kmla-map.js와 같게 유지할 것.
import * as THREE from './vendor/three.module.min.js';
import * as K from './kmlakit.js';
import * as Chung from './kmlachung.js';
import * as Dasan from './kmladasan.js';
const { Builder, V, Col, lerp, clamp, rnd, rr, pk, seeded, hash2, giwa, pane, car, pour, cutRect, cardGeo, GEO } = K;

export const ownWalls = true, ownBush = true; // 담과 덤불을 여기서 그림 (game.js의 기본 모양은 안 그림)
let LITE = false, MAP = null, SOLID = [], live = null;
let OUT = null, IBS = null; // 바깥 도구 [왼쪽 절반, 오른쪽 절반] · 실내 도구 IBS[건물][층] (+ rear = 뒤채)

const F = 3.6, CEIL = 3.3, TRANS = 2.8, HEAD = 2.6, SILL = 0.85, RISE = 0.3, RUN = 0.45;
const CX = 24, X0 = 13.5, X1 = 34.5, Z0 = -6.5, Z1 = 8, ZT = 5, ZA = 3.6, WX = 8, WZ0 = -2.5, WZ1 = 6.5, HX = 4.5, HZ = -15.5, HTOP = 4.8, RX = 4.8, RZ = -2.9;
const RC = -1.45, RH = 7.4, RY0 = 7.25, RY1 = 13.6, RCU = 0.3; // 큰 지붕: 용마루 z, 앞 처마까지 반폭, 처마 · 용마루 높이, 휘는 정도
const roofY = (d) => { const t = (RH - d) / RH; return RY0 + (RY1 - RY0) * ((1 - RCU) * t + RCU * t * t); };
const ceilY = (z) => Math.min(10.7, roofY(Math.abs(z - RC)) - 0.16); // 3층 천장 (지붕 밑을 따라 기울다가 가운데는 평평)
// 원본 색 이름 (hall_ext.js)
const ST = '#dedbd2', CO = '#eceae3', BASE = '#bdb9ae', DECK = '#d9d9d4', FR = '#c9ccce', GL1 = '#2f4a48', GL2 = '#33424f', RAIL = '#f0f0ec', CREAM = '#e6cf9c';
const MOD = [Dasan, Chung], side = (x) => (x > 0 ? 1 : 0); // 0 다산관(블루) · 1 충무관(레드)
const O = (x) => OUT[side(x)];

// ---------- 어디인지 ----------
// 그 높이에서 실내인지 (y: 바닥이 아니라 보는 점의 높이)
export function inside(x, z, y) {
  const a = Math.abs(x);
  if (Math.abs(a - CX) < HX && z > HZ && z <= Z0 && y < HTOP + 0.2) return true;
  if (y < 3.45) return (a > X0 && a < X1 && z > Z0 && z < Z1) || (a > WX && a < 40.02 && z > WZ0 && z < WZ1);
  if (y < 7.05) return a > X0 && a < X1 && z > Z0 && z < ZT;
  return y < 11 && a > X0 && a < X1 && z > Z0 && z < ZA;
}
const floorOf = (y) => Math.max(0, Math.min(2, Math.floor((y + 0.05) / F)));
// 방 이름. u = 건물 가운데에서 잰 가로 자리 (마당 쪽이 -). [이름, u0, u1, z0, z1]
export const ROOMS = [
  [['rear', -HX, HX, HZ, Z0], ['wingA', WX - CX, X0 - CX, WZ0, WZ1], ['wingB', X1 - CX, 16, WZ0, WZ1], ['backA', -10.5, -3.1, Z0, RZ], ['mail', -3.1, 3.1, Z0, RZ], ['backB', 3.1, 10.5, Z0, RZ], ['west', -10.5, -RX, RZ, Z1], ['lobby', -RX, RX, RZ, Z1], ['lib', RX, 10.5, RZ, Z1]],
  [['back2', -10.5, 10.5, Z0, RZ], ['hall2', -RX, RX, RZ, ZT], ['roomA', -10.5, -RX, RZ, ZT], ['roomB', RX, 10.5, RZ, ZT]],
  [['top', -10.5, 10.5, Z0, ZA]],
];
const roomAt = (x, z, k) => { const u = Math.abs(x) - CX, r = ROOMS[k].find((q) => u >= q[1] && u <= q[2] && z >= q[3] && z <= q[4]) || ROOMS[k][k === 0 ? 7 : k === 1 ? 1 : 0]; return r[0]; };
const style = (x, z, k) => { const R = MOD[side(x)].ROOM; return R[roomAt(x, z, k)] || R.lobby; };
const ibAt = (x, z, k) => { const q = IBS[side(x)]; return k === 0 && z < Z0 ? q.rear : q[k]; };
const LX = (x) => x - (x > 0 ? CX : -CX); // 월드 x → 건물 안 x

// ---------- 시작 ----------
export function begin(opt = {}) {
  K.dispose(); Chung.reset(); LITE = !!opt.lite; MAP = opt.map; K.begin(LITE); live = { dim: [1, 1] };
  OUT = [new Builder(), new Builder()]; IBS = [0, 1].map((i) => { const q = [K.newIB(i, 0, CEIL), K.newIB(i, 1, CEIL), K.newIB(i, 2, 3.5)]; q.rear = K.newIB(i, 0, HTOP); return q; });
  const no = new Set(['rail', 'srail', 'transom', 'canopy', 'trunk', 'brail', 'proof', 'wroof', 'hroof', 'col']);
  SOLID = MAP.boxes.filter((b) => !b.bars && !no.has(b.kind)).map((b) => ({ b, x0: b.x - b.sx / 2, x1: b.x + b.sx / 2, y0: b.y0, y1: b.y0 + b.h, z0: b.z - b.sz / 2, z1: b.z + b.sz / 2 }));
}
export function active() { return !!live; }
export function tree() { return new THREE.Group(); }

// ---------- 벽 ----------
// 보는 쪽 → [도는 각, 면을 따라 재는 법(월드 x 또는 z → 로컬 x), 로컬 x가 월드에서 커지는지]
const DIR = { s: [0, 1], n: [Math.PI, -1], e: [Math.PI / 2, -1], w: [-Math.PI / 2, 1] };
const onFace = (b, dir, at, f, dx = 0) => b.at(dir === 'e' || dir === 'w' ? at - dx : 0, 0, dir === 's' || dir === 'n' ? at : 0, DIR[dir][0], f);
const along = (dir, a, c) => (DIR[dir][1] > 0 ? [a, c] : [-c, -a]);
// 바깥 돌벽 한 조각 (원본: 'stone' 무늬 4m 한 칸 → 절반 크기라 2m)
function stone(b, u0, u1, y0, y1, col = ST, s = 2, z = 0) { b.quad('stone', [u0, y0, z], [u1, y0, z], [u1, y1, z], [u0, y1, z], col, [[u0 / s, y0 / s], [u1 / s, y0 / s], [u1 / s, y1 / s], [u0 / s, y1 / s]]); }
// 실내 벽 한 조각. st = { mat, col, base:[높이, 색], dado:[높이, 재질, 색, 윗단색], band:[[아래, 위, 재질, 색]...], strips:[간격, 너비, 아래, 위, 재질, 색] }
export function wallSt(b, st, u0, u1, ya, yb, y = 0, e0 = 1, e1 = 1) { // e0 · e1: 양 끝에서 튀어나온 띠를 늘림(1 바깥 모서리) · 그대로(0) · 줄임(-1 안쪽 구석)
  const q = (k, lo, hi, col, o = 0, a = u0 - o * e0, c = u1 + o * e1) => { /* 튀어나온 띠는 모서리에서 틈이 안 보이게 그만큼 길게 */ lo = Math.max(lo + y, ya); hi = Math.min(hi + y, yb); if (hi - lo < 0.002 || c - a < 0.002) return; const s = b.uvs(k); b.quad(k, [a, lo, o], [c, lo, o], [c, hi, o], [a, hi, o], col, [[a / s, lo / s], [c / s, lo / s], [c / s, hi / s], [a / s, hi / s]]); };
  const d = st.dado ? st.dado[0] : 0; q(st.mat || 'pl', d && d - 0.05, 99, st.col || '#f3f2ee');
  if (st.dado) { q(st.dado[1], 0, d, st.dado[2], 0.012); if (st.dado[3]) q(st.dado[1], d - 0.05, d, st.dado[3], 0.03); }
  for (const [lo, hi, k, col] of st.band || []) q(k, lo, hi, col, 0.014);
  if (st.strips) { const [step, w, lo, hi, k, col] = st.strips; for (let i = Math.ceil((u0 - w) / step); i * step < u1 + w; i++) { const a = Math.max(u0, i * step - w / 2), c = Math.min(u1, i * step + w / 2); q(k, lo, hi, col, 0.022, a, c); } }
  if (st.base) q('cm', 0, st.base[0], st.base[1], 0.026);
}
const OX = [8, 13.5, 19.5, 28.5, 34.5].flatMap((v) => [v, -v]).concat([-CX - RX, -CX + RX, CX - RX, CX + RX, -CX - 3.1, -CX + 3.1, CX - 3.1, CX + 3.1]), OZ = [-15.5, -6.5, -2.9, -2.5, 3.6, 5, 6.5, 8]; // 실내 · 실외, 방과 방이 갈리는 줄
// 상자의 네 옆면: 다른 상자에 붙어 안 보이는 데는 빼고, 실외 쪽은 돌벽 · 실내 쪽은 그 방의 벽으로. o = { out: 바깥 색, st: 실내 모양을 이걸로, k: 층 }
const solidAt = (x, z, y) => SOLID.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && y > q.y0 && y < q.y1);
function skin(b, o = {}) {
  const x0 = b.x - b.sx / 2, x1 = b.x + b.sx / 2, z0 = b.z - b.sz / 2, z1 = b.z + b.sz / 2, y0 = b.y0, y1 = b.y0 + b.h, ym = (y0 + y1) / 2, k = o.k ?? floorOf(y0 + 0.01);
  for (const [dir, at, a, c, ax, s] of [['e', x1, z0, z1, 'x', 1], ['w', x0, z0, z1, 'x', -1], ['s', z1, x0, x1, 'z', 1], ['n', z0, x0, x1, 'z', -1]]) {
    const near = []; for (const q of SOLID) { if (q.b === b || q.y0 > y0 + 0.03 || q.y1 < y1 - 0.03) continue; if (ax === 'x' ? q.x0 < at + s * 0.02 && q.x1 > at + s * 0.02 && q.z1 > a && q.z0 < c : q.z0 < at + s * 0.02 && q.z1 > at + s * 0.02 && q.x1 > a && q.x0 < c) near.push(ax === 'x' ? [q.z0, q.z1] : [q.x0, q.x1]); }
    const cut = [...new Set([a, c, ...near.flat(), ...(ax === 'x' ? OZ : OX)].filter((v) => v >= a && v <= c))].sort((p, q) => p - q);
    for (let i = 0; i + 1 < cut.length; i++) {
      const p = cut[i], q = cut[i + 1], m = (p + q) / 2; if (q - p < 0.012 || near.some((e) => e[0] < m && e[1] > m)) continue;
      const P = (d) => (ax === 'x' ? [at + s * d, m] : [m, at + s * d]), [px, pz] = P(0.07), inn = inside(px, pz, ym), [u0, u1] = along(dir, p, q);
      if (!inn) { onFace(O(b.x), dir, at, (B) => { if (y0 < 0.05 && y1 > 0.4 && b.kind !== 'sill' || b.kind === 'sill' && k === 0) { stone(B, u0, u1, 0, 0.25, BASE, 1.5, 0.004); stone(B, u0, u1, 0.25, y1, o.out || ST); } else stone(B, u0, u1, y0, y1, o.out || ST); }); continue; }
      const ib = ibAt(px, pz, k), [bx, bz] = P(-0.75), jamb = !o.st && (b.kind === 'pier' || b.kind === 'ipier' || c - a < 0.3) && inside(...P(0.9), ym) && inside(bx, bz, ym) && b.kind !== 'iwall';
      const E = (v) => { const [ex, ez] = ax === 'x' ? [at + s * 0.04, v] : [v, at + s * 0.04]; return solidAt(ex, ez, y0 + 0.1) ? -1 : inside(ex, ez, ym) ? 1 : 0; }, ee = [E(p - 0.04), E(q + 0.04)]; if (DIR[dir][1] < 0) ee.reverse();
      world(ib, (w) => onFace(w, dir, at, (B) => { if (jamb) stoneIn(B, u0, u1, y0 - k * F, y1 - k * F); else wallSt(B, o.st || style(px, pz, k).w, u0, u1, y0 - k * F, y1 - k * F, o.y || 0, ...ee); }));
    }
  }
}
function stoneIn(B, u0, u1, y0, y1) { B.quad('pl', [u0, y0, 0], [u1, y0, 0], [u1, y1, 0], [u0, y1, 0], '#dddbd5', [[u0 / 2, y0 / 2], [u1 / 2, y0 / 2], [u1 / 2, y1 / 2], [u0 / 2, y1 / 2]]); }
// 실내 도구의 좌표는 건물 가운데 기준이라, 월드 좌표로 그릴 때 옮겨 줌
function world(ib, f) { ib.at(ib.bi ? -CX : CX, 0, 0, 0, f); }
function onIB(x, z, k, f) { world(ibAt(x, z, k), (b) => b.at(0, -k * F, 0, 0, f)); }

// ---------- 상자마다 ----------
export function box(b) { shape(b); return new THREE.Group(); }
const longX = (b) => b.sx >= b.sz;
function shape(b) {
  const { x, z, sx, sz, h, y0 } = b, k = floorOf(y0), i = side(x), M = MOD[i], x0 = x - sx / 2, x1 = x + sx / 2, z0 = z - sz / 2, z1 = z + sz / 2, isIn = inside(x, z, y0 + 0.4), B = O(x);
  if (y0 > 7.1 && ['wall', 'pier', 'sill', 'transom', 'roof'].includes(b.kind)) return; // 3층 벽은 지붕과 함께 attic에서
  switch (b.kind) {
    case 'proof': case 'hroof': case 'wroof': case 'roof': case 'srail': case 'transom': case 'under': case 'step': case 'ostep': case 'canopy': case 'trunk': case 'hedge': case 'boxwood': case 'cabin': return; // build에서 (cabin = 승용차 지붕 칸: car가 함께 그림)
    case 'wall': skin(b); return;
    case 'pier': { // 기둥: 벽보다 조금 나온 밝은 돌 (원본의 창 사이 기둥)
      skin(b, { out: CO }); const c = [[x1 + 0.1, z, 'e', z0, z1, x1], [x0 - 0.1, z, 'w', z0, z1, x0], [x, z1 + 0.1, 's', x0, x1, z1], [x, z0 - 0.1, 'n', x0, x1, z0]];
      for (const [px, pz, d, a, e, at] of c) if (!inside(px, pz, y0 + 1) && inside(2 * x - px, 2 * z - pz, y0 + 1)) onFace(B, d, at, (q) => { const [u0, u1] = along(d, a, e); q.box('wall', u0 - 0.02, u1 + 0.02, y0, y0 + h, 0, 0.12, CO); }); return;
    }
    case 'sill': skin(b); if (longX(b)) B.box('wall', x0, x1, y0 + h - 0.05, y0 + h, z0 - 0.04, z1 + 0.04, '#e4e2dc', 1, { bottom: true }); else B.box('wall', x0 - 0.04, x1 + 0.04, y0 + h - 0.05, y0 + h, z0, z1, '#e4e2dc', 1, { bottom: true }); return;
    case 'iwall': case 'ipier': skin(b); return;
    case 'ihead': skin(b); onIB(x, z, k, (q) => q.hor('pl', x0, x1, z0, z1, y0, '#dddbd5', -1)); return;
    case 'isill': skin(b); onIB(x, z, k, (q) => q.box('wd', x0 - (longX(b) ? 0 : 0.03), x1 + (longX(b) ? 0 : 0.03), y0 + h - 0.04, y0 + h + 0.004, z0 - (longX(b) ? 0.03 : 0), z1 + (longX(b) ? 0.03 : 0), M.STAIR.top)); return;
    case 'swall': skin(b, { st: M.STAIR.wall }); return;
    case 'landing': skin(b, { st: M.STAIR.wall }); onIB(x, z, 0, (q) => q.hor(M.STAIR.mat, x0, x1, z0, z1, y0 + h, M.STAIR.col)); return;
    case 'slab': { // 바닥판 옆면 (윗면 · 밑면은 floors에서)
      skin(b, { out: DECK, st: { mat: 'wd', col: M.STAIR.edge }, k: k }); return;
    }
    case 'rail': case 'para': {
      const P = longX(b) ? [[x0, y0, z], [x1, y0, z]] : [[x, y0, z0], [x, y0, z1]], L = Math.max(sx, sz);
      if (!isIn) { // 바깥 난간: 흰 손잡이와 살 (판 난간은 돌판)
        const n = Math.max(1, Math.round(L / 0.75)), w = longX(b) ? [0, 0.03] : [0.03, 0]; void w;
        if (b.kind === 'para') { B.box('stone', x0, x1, y0, y0 + h - 0.06, z0, z1, CO, 2); B.box('wall', x0 - (longX(b) ? 0 : 0.03), x1 + (longX(b) ? 0 : 0.03), y0 + h - 0.08, y0 + h, z0 - (longX(b) ? 0.03 : 0), z1 + (longX(b) ? 0.03 : 0), RAIL, 1, { bottom: true }); return; }
        const bar = (lo, hi, t) => (longX(b) ? B.box('wall', x0, x1, y0 + lo, y0 + hi, z - t, z + t, RAIL, 1, { bottom: true }) : B.box('wall', x - t, x + t, y0 + lo, y0 + hi, z0, z1, RAIL, 1, { bottom: true }));
        bar(h - 0.08, h, 0.04); bar(0.5, 0.54, 0.02); for (let j = 0; j <= n; j++) { const q = lerp(-L / 2 + 0.03, L / 2 - 0.03, j / n), cx = longX(b) ? x + q : x, cz = longX(b) ? z : z + q; B.box('wall', cx - 0.03, cx + 0.03, y0, y0 + h - 0.06, cz - 0.03, cz + 0.03, RAIL); }
        return;
      }
      onIB(x, z, k, (q) => { if (b.kind === 'para') M.para(q, P[0], P[1], h, Math.min(sx, sz)); else M.rail(q, P[0], P[1], h); }); return;
    }
    case 'col': { // 현관의 둥근 기둥 (받침돌과 머릿돌)
      B.cyl('stone', x, z, 0.3, h - 0.3, 0.24, 0.22, CO, LITE ? 9 : 14); B.box('stone', x - 0.36, x + 0.36, h - 0.32, h, z - 0.3, z + 0.3, CO, 1, { bottom: true }); B.box('stone', x - 0.36, x + 0.36, 0, 0.3, z - 0.36, z + 0.36, '#cfcabf', 1); return;
    }
    case 'bridge': case 'brail': case 'curb': return; // 연못과 돌다리: yard
    case 'chimney': // 네모난 검은 벽돌 굴뚝
      B.at(x, 0, z, 0, (q) => { q.box('stone', -1.38, 1.38, -0.5, 0.6, -1.38, 1.38, '#8f8c84', 1.5); q.box('brick', -1.3, 1.3, 0.6, h - 0.5, -1.3, 1.3, '#4a4d52', 1.6); q.box('brick', -1.15, 1.15, h - 0.5, h + 0.5, -1.15, 1.15, '#3f4247', 1.6); q.at(0, h + 0.4, 0, 0, (g) => giwa(g, { L: 1.95, W: 1.95, G: 0.15, H: 1.5, f: 1, y: 0, lift: 0.25, rl: 0, over: 0.8, col: K.CHAR, ridge: '#c9ccd0', rw: 0.16 })); }); return;
    case 'car': { // 차. 키가 2m 넘으면 학교 버스 (원본 버스를 줄인 것)
      const L = Math.max(sx, sz), W = Math.min(sx, sz), r = longX(b) ? 0 : Math.PI / 2, col = ['#f0f1f2', '#2b3f5c', '#b52f2c', '#8f959b', '#8f959b', '#24282d', '#eceded', '#3f5f86'][b.c || 0];
      scaled(B, x, 0, z, r, h > 2 ? [L / 10.84, h / 3.1, W / 2.56] : [L / 4.4, h / 0.95, W / 1.86], (q) => car(q, 0, 0, 0, col, h > 2)); return;
    }
    case 'statue': { // 동상: 이순신(칼) · 정약용(갓과 책)
      const armor = b.look === 'yi', c = '#4d5a4c', s = 0.63; scaled(B, x, 0, z, 0, [sx / 3, h / 2.7, sz / 3], (q) => { q.box('stone', -1.5, 1.5, -0.3, 0.5, -1.5, 1.5, '#a9a69c', 2); q.box('stone', -1.35, 1.35, 0.5, 2.7, -1.35, 1.35, '#bcb9b0', 2); });
      scaled(B, x, h - 2.7 * s, z, 0, [s, s, s], (q) => { q.cyl('wall', 0, 0, 2.7, 4.7, armor ? 0.72 : 0.8, 0.4, c, 12); q.cyl('wall', 0, 0, 4.7, 5.1, 0.46, 0.3, c, 12); q.cyl('wall', 0, 0, 5.1, 5.65, 0.24, 0.24, c, 10); if (armor) { q.cyl('wall', 0, 0, 5.6, 6.1, 0.32, 0.06, c, 10); q.box('wall', 0.56, 0.66, 2.7, 4.7, 0.3, 0.42, c); q.box('wall', 0.48, 0.74, 4.2, 4.28, 0.2, 0.52, c); } else { q.cyl('wall', 0, 0, 5.6, 5.66, 0.62, 0.62, c, 14); q.cyl('wall', 0, 0, 5.66, 6.05, 0.26, 0.22, c, 10); q.box('wall', -0.3, 0.3, 4.1, 4.5, 0.36, 0.5, c); } for (const e of [1, -1]) q.box('wall', e * 0.5 - 0.16, e * 0.5 + 0.16, 3.6, 4.75, -0.12, 0.2, c); }); return;
    }
    case 'pedestal': scaled(B, x, 0, z, 0, [sx / 1.6, h / 1.95, sz / 1.6], (q) => { q.box('stone', -0.8, 0.8, -0.2, 0.3, -0.8, 0.8, '#c9c6bc', 1); q.box('stone', -0.72, 0.72, 0.3, 1.75, -0.72, 0.72, '#e4e1d8', 1); q.box('stone', -0.8, 0.8, 1.75, 1.95, -0.8, 0.8, '#d8d5cb', 1, { bottom: true }); for (const s of [1, -1]) q.box('wall', -0.3, 0.3, 0.8, 1.25, s > 0 ? 0.72 : -0.74, s > 0 ? 0.74 : -0.72, '#5a5249'); }); return; // 노벨상 좌대
    case 'picnic': { // 등나무 쉼터의 탁자
      B.box('wall', -sx * 0.45 + x, sx * 0.45 + x, h - 0.08, h, z - 0.4, z + 0.4, '#7c8a4b', 1, { bottom: true }); for (const s of [-1, 1]) { B.box('wall', x - sx * 0.45, x + sx * 0.45, 0.4, 0.47, z + s * (sz / 2 - 0.16) - 0.15, z + s * (sz / 2 - 0.16) + 0.15, ['#c23f38', '#2f6fae', '#d9a928'][Math.abs(Math.round(x + z)) % 3], 1, { bottom: true }); B.box('wall', x + s * 0.5 - 0.05, x + s * 0.5 + 0.05, 0.05, h - 0.08, z - sz / 2 + 0.05, z + sz / 2 - 0.05 - sz * 0.0, '#3a3d40'); } return;
    }
    case 'obench': for (const s of [0]) { void s; B.box('wall', x0, x1, 0.4, 0.47, z - 0.22, z + 0.3, '#75604c', 1, { bottom: true }); B.box('wall', x0, x1, 0.55, h, z0, z0 + 0.06, '#6b5644', 1, { bottom: true }); for (const e of [-1, 1]) B.box('wall', x + e * (sx / 2 - 0.12) - 0.04, x + e * (sx / 2 - 0.12) + 0.04, 0, 0.6, z0 + 0.02, z1 - 0.04, '#3a3d40'); } return;
    case 'postbox': B.box('wall', x0, x1, 0, h, z0, z1, '#b8232a'); B.box('wall', x0 - 0.02, x1 + 0.02, h - 0.1, h, z0 - 0.02, z1 + 0.02, '#8f1a20', 1, { bottom: true }); return;
    case 'stele': B.box('stone', x0, x1, 0, 0.66, z0, z1, '#c9c6bc', 1); B.box('stone', x - 0.72, x + 0.72, 0.66, h, z - 0.14, z + 0.14, '#5b5b58', 1); return;
    case 'board': { const w = 0.05; B.box('wall', x - w, x + w, y0, y0 + h, z0, z1, '#d9dcde', 1, { bottom: true }); for (const s of [-1, 1]) { B.box('wall', x + s * w - 0.006, x + s * w + 0.006, y0 + 0.06, y0 + h - 0.06, z0 + 0.06, z1 - 0.06, '#f7f8f8'); B.box('wall', x - 0.04, x + 0.04, 0, y0 + 0.1, z + s * (sz / 2 - 0.12) - 0.04, z + s * (sz / 2 - 0.12) + 0.04, '#9aa0a4'); } return; }
  }
  if (isIn) {
    const hc = k === 2 ? Math.min(h, ceilY(z0) - y0, ceilY(z1) - y0) : h; // 3층은 기운 천장 밑까지만
    onIB(x, z, k, (q) => q.at(x, y0, z, 0, (p) => { M.prop(p, { kind: b.kind, look: b.look || b.kind, w: sx, d: sz, h: hc, lx: LX(x), z, k, room: roomAt(x, z, k) });
      if (b.kind === 'pillar3' && h - hc > 0.03) { const w = sx / 2 - 0.02, d = sz / 2 - 0.02, a = ceilY(z - d) - y0 + 0.03, c = ceilY(z + d) - y0 + 0.03, e = hc - 0.05, col = M.ROOM.top.c[1]; p.quad('pl', [-w, e, d], [w, e, d], [w, c, d], [-w, c, d], col); p.quad('pl', [w, e, -d], [-w, e, -d], [-w, a, -d], [w, a, -d], col); p.quad('pl', [w, e, d], [w, e, -d], [w, a, -d], [w, c, d], col); p.quad('pl', [-w, e, -d], [-w, e, d], [-w, c, d], [-w, a, -d], col); } })); // 기둥머리에서 기운 천장까지
    return;
  }
  if (b.kind === 'planter') { // 테라스 화분
    B.box('wall', x0, x1, y0, y0 + 0.5, z0, z1, '#8a5a3c'); live.leaf = live.leaf || []; leafBox(x0 + 0.05, x1 - 0.05, y0 + 0.45, y0 + h, z0 + 0.05, z1 - 0.05, BOXW, 0.42); return;
  }
  B.box('wall', x0, x1, y0, y0 + h, z0, z1, '#b9b6aa');
}
// 로컬 도구를 크기까지 바꿔서 놓음
function scaled(b, x, y, z, r, s, f) { b.st.push(b.M.clone()); b.M.multiply(new THREE.Matrix4().makeRotationY(r).setPosition(x, y, z)).multiply(new THREE.Matrix4().makeScale(...s)); f(b); b.M = b.st.pop(); return b; }

// ---------- 나뭇잎 덩어리 (회양목 · 산울타리 · 철쭉) ----------
const BOXW = ['#3f5e36', '#466834', '#385832'], AZ = ['#b5207c', '#a81b74', '#c22e88'], PN = ['#36502f', '#3e5834', '#2f4729'];
const leafs = () => (live.leaf = live.leaf || []);
// 네모로 다듬은 나무: 겉에 원본의 잎 그림을 붙이고 속은 어둡게
function leafBox(x0, x1, y0, y1, z0, z1, cols, s = 0.62, gain = 1.3) {
  const L = [], C = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], put = (p, d) => L.push({ p, d, s: s * rr(0.9, 1.25), sh: (0.55 + 0.5 * clamp((p[1] - y0) / (y1 - y0))) * rr(0.85, 1.1), flat: 1 }), st = s * (LITE ? 0.78 : 0.58), e = s * 0.12;
  const face = (na, nb, f) => { for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) f((i + rr(0.3, 0.7)) / na, (j + rr(0.3, 0.7)) / nb); }, n = (l) => Math.max(1, Math.round(l / st));
  for (const q of [-1, 1]) { face(n(x1 - x0), n(y1 - y0), (u, v) => put([lerp(x0, x1, u), lerp(y0, y1, v), q > 0 ? z1 - e : z0 + e], [0, 0.25, q])); face(n(z1 - z0), n(y1 - y0), (u, v) => put([q > 0 ? x1 - e : x0 + e, lerp(y0, y1, v), lerp(z0, z1, u)], [q, 0.25, 0])); }
  face(n(x1 - x0), n(z1 - z0), (u, v) => put([lerp(x0, x1, u), y1 - e, lerp(z0, z1, v)], [0, 1, 0])); leafs().push([cardGeo(L), Col(pk(cols)).map((c) => c * gain), [C, [(x1 - x0) / 2 - s * 0.2, (y1 - y0) / 2 - s * 0.14, (z1 - z0) / 2 - s * 0.2], Col(cols[0]).map((c) => c * 0.35)]]);
}
// 덤불: 철쭉(앞마당) · 회양목. 게임이 만든 초록 덩어리를 원본의 둥근 잎 덩어리로 덮음
export function bushFlowers(world, b) { live.mound = live.mound || []; live.mound.push([b.x, 0.62, b.z, b.r * 1.02, 1.1 + b.r * 0.62, b.z > 15 ? AZ : BOXW]); }

// ---------- 마당 바닥 ----------
export function paintGround(g, map, x0, x1, S) {
  const W = g.canvas.width, H = g.canvas.height, X = (x) => (x - x0) * S, Z = (z) => (z + map.d / 2) * S, rect = (c, a, b, p, q) => { g.fillStyle = c; g.fillRect(X(Math.min(a, b)), Z(p), Math.abs(b - a) * S, (q - p) * S); };
  seeded(17, () => {
    g.fillStyle = '#8b9550'; g.fillRect(0, 0, W, H); // 원본 풀밭 색과 얼룩 (절반 크기)
    for (let i = 0; i < 420; i++) { const r = rr(1.4, 6) * S; g.fillStyle = ['#98a350', '#7e8c47', '#a19a5c', '#8d8a52', '#a6ab5a'][i % 5]; g.globalAlpha = 0.2; g.beginPath(); g.ellipse(rnd() * W, rnd() * H, r, r * rr(0.4, 1), rr(0, 3), 0, 7); g.fill(); }
    const blob = (P, col, al, bl = 0.5) => K.softly(g, bl * S, al, (q) => { q.fillStyle = col; q.beginPath(); P.forEach(([x, z], i) => (i ? q.lineTo(X(x), Z(z)) : q.moveTo(X(x), Z(z)))); q.fill(); });
    g.globalAlpha = 1; blob([[-40, -16], [40, -16], [40, 13], [-40, 13]], '#9a9058', 0.55, 2);
    blob([[-7.6, 2.6], [-2, 2], [5, 2.4], [7.7, 4], [8, 12], [6.6, 18.4], [0, 19], [-6.6, 18.4], [-8, 12]], '#a4875a', 0.85, 0.8); blob([[-6, 6], [2, 4], [6.4, 8], [4, 16], [-4, 16.4]], '#8f6a48', 0.5, 1.2); blob([[-7.4, -9], [7.4, -9], [7.4, 2], [-7.4, 2]], '#a98f62', 0.6, 0.7); // 소나무 밑 흙
    for (let i = 0; i < 2600; i++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()); g.fillStyle = pk(['rgba(92,58,38,.5)', 'rgba(70,44,30,.4)', 'rgba(150,112,72,.45)']); g.save(); g.translate(X(Math.cos(a) * q * 8), Z(10.4 + Math.sin(a) * q * 8.6)); g.rotate(rnd() * 3.1); g.fillRect(-3, -0.6, 6, 1.2); g.restore(); }
    // 돌 깐 길 (원본 현관 앞 길의 색): 건물 둘레 · 연못 다리로 가는 길
    const slab = (a, b, p, q, col = '#c9c1b0', t = 0.9) => { const lo = Math.min(a, b), hi = Math.max(a, b); rect(col, lo, hi, p, q); for (let u = lo; u < hi - 0.01; u += t) for (let v = p; v < q - 0.01; v += t / 2) { const m = Math.min(t, hi - u), n = Math.min(t / 2, q - v); g.fillStyle = `rgba(${rnd() < 0.5 ? '255,250,238' : '96,88,74'},${rr(0.02, 0.13).toFixed(3)})`; g.fillRect(X(u), Z(v), m * S, n * S); } g.strokeStyle = 'rgba(90,82,68,.22)'; g.lineWidth = 1; for (let v = p; v <= q; v += t / 2) { g.beginPath(); g.moveTo(X(lo), Z(v)); g.lineTo(X(hi), Z(v)); g.stroke(); } for (let i = 0; i < (hi - lo) * (q - p) * 5; i++) { const l = rr(0.1, 0.5); g.fillStyle = 'rgba(120,112,98,.12)'; g.fillRect(X(rr(lo, hi - l)), Z(rr(p, q)), l * S, 1.4); } };
    rect('#6f7176', -40, 40, -22, -15.9); for (let i = 0; i < 1600; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.06)'; g.fillRect(rnd() * W, rnd() * 6 * S, 2 + rnd() * 4, 2 + rnd() * 3); } rect('#c4c1b4', -40, 40, -15.95, -15.75);
    rect('#a3a19a', -40, 40, 19.1, 22); rect('#c4c1b4', -40, 40, 19.0, 19.14); for (let i = 0; i < 900; i++) { g.fillStyle = i % 2 ? 'rgba(60,58,52,.08)' : 'rgba(255,255,255,.07)'; g.fillRect(rnd() * W, Z(rr(19.2, 22)), 2 + rnd() * 5, 2 + rnd() * 3); }
    for (const s of [1, -1]) { slab(s * 11.6, s * 38, 8, 9.6, '#bdb9ae'); slab(s * 19.4, s * 28.6, 8, 13.3, '#c9c5ba', 1.2); slab(s * 22.2, s * 25.8, 18.7, 19.1); slab(s * 18.4, s * 40, -9.0, -6.4, '#bdb9ae'); slab(s * 7.4, s * 13.6, -8.2, -2.4, '#bdb9ae'); slab(s * 7.4, s * 12.8, 6.4, 12.6, '#bdb9ae'); slab(s * 34.4, s * 40, 6.4, 8.2, '#bdb9ae'); slab(s * 5.9, s * 8, -2.4, 6.4, '#bdb9ae'); }
    g.fillStyle = '#f1f1ee'; for (let x = -39; x <= 39; x += 2.6) g.fillRect(X(x) - 1.6, Z(-21.9), 3.2, 4.6 * S); // 주차선
    rect('#175840', 21, 27, 8.4, 12.55); rect('#d9b222', 21.2, 26.8, 12.7, 12.86); // 충무관 현관: 초록 깔개와 노란 점자블록
    K.softly(g, 0.5 * S, 0.42, (q) => { q.fillStyle = '#1e1c14'; for (const s of [1, -1]) for (const [a, b, p, e] of [[X0, X1, Z0, Z1], [WX, X0, WZ0, WZ1], [X1, 40, WZ0, WZ1], [CX - HX, CX + HX, HZ, Z0]]) q.fillRect(X(Math.min(s * a, s * b) - 0.3), Z(p - 0.3), (b - a + 0.6) * S, (e - p + 0.6) * S); // 건물이 땅에 닿는 그늘
    for (const b of map.boxes) if (b.y0 < 0.05 && ['hedge', 'boxwood', 'trunk', 'chimney', 'car', 'statue', 'pedestal', 'stele', 'picnic'].includes(b.kind)) q.fillRect(X(b.x - b.sx / 2 - 0.1), Z(b.z - b.sz / 2 - 0.1), (b.sx + 0.2) * S, (b.sz + 0.2) * S); });
  });
}

// ---------- 층 바닥 · 천장 ----------
function* floors(map) {
  const cut = (x0, x1, z0, z1, k, f) => { const s = x0 + x1 > 0 ? 1 : -1; for (const [name, u0, u1, a, b] of ROOMS[k]) { const p = s > 0 ? [CX + u0, CX + u1] : [-CX - u1, -CX - u0], q = [Math.max(x0, p[0]), Math.min(x1, p[1]), Math.max(z0, a), Math.min(z1, b)]; if (q[1] - q[0] > 0.004 && q[3] - q[2] > 0.004) f(name, ...q); } };
  for (const s of [-1, 1]) for (const [name, u0, u1, a, b] of ROOMS[0]) { const st = MOD[side(s)].ROOM[name].f, p = s > 0 ? [CX + u0, CX + u1] : [-CX - u1, -CX - u0]; onIB(s * CX, name === 'rear' ? -10 : 0, 0, (q) => q.hor(st[0], p[0], p[1], a, b, 0.012, st[1], 1, st[2])); }
  for (const b of map.boxes) {
    if (b.kind !== 'slab') continue; yield;
    const k = Math.round((b.y0 + b.h) / F), y = b.y0 + b.h, x0 = b.x - b.sx / 2, x1 = b.x + b.sx / 2, z0 = b.z - b.sz / 2, z1 = b.z + b.sz / 2, M = MOD[side(b.x)], a = Math.abs(b.x), ob = O(b.x);
    const deck = (p, q, c, d) => { if (q - p > 0.01 && d - c > 0.01) ob.quad('stone', [p, y, d], [q, y, d], [q, y, c], [p, y, c], DECK, [[p / 2.5, -d / 2.5], [q / 2.5, -d / 2.5], [q / 2.5, -c / 2.5], [p / 2.5, -c / 2.5]]); };
    if (a > X1 || a < X0) deck(x0, x1, z0, z1); else { cut(x0, x1, z0, z1, k, (name, p, q, c, d) => { const st = M.ROOM[name].f; onIB(b.x, 0, k, (ib) => ib.hor(st[0], p, q, c, d, y, st[1], 1, st[2])); }); if (k === 1) deck(x0, x1, Math.max(z0, ZT), z1); }
    cut(x0, x1, z0, z1, k - 1, (name, p, q, c, d) => { const st = M.ROOM[name].c; onIB(b.x, 0, k - 1, (ib) => ib.hor(st[0], p, q, c, d, b.y0, st[1], -1, st[2])); }); // 밑면 = 아래층 천장
  }
  for (const s of [-1, 1]) { // 뒤채 · 현관 천장
    const M = MOD[side(s)], c = M.ROOM.rear.c, b = O(s), x = s * CX; onIB(x, -10, 0, (ib) => ib.hor(c[0], x - HX, x + HX, HZ, Z0, HTOP, c[1], -1, c[2]));
    b.quad('wall', [x - 4.3, 3.28, 8], [x + 4.3, 3.28, 8], [x + 4.3, 3.28, 12.1], [x - 4.3, 3.28, 12.1], '#efeee9'); for (const u of [-2.1, -0.7, 0.7, 2.1]) b.quad('lamp', [x + u - 0.35, 3.27, 10.6], [x + u + 0.35, 3.27, 10.6], [x + u + 0.35, 3.27, 10.9], [x + u - 0.35, 3.27, 10.9], '#ffffff');
  }
}

// ---------- 창문 · 문 ----------
const mulls = (L, n = Math.max(1, Math.round(L / 1.0))) => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
function* windows(map) {
  for (const d of map.deco) {
    if (d.t !== 'win' && d.t !== 'iwin') continue; yield;
    const k = floorOf(d.y), L = d.b - d.a, mid = (d.a + d.b) / 2, wx = d.ax === 'x' ? d.at : mid, wz = d.ax === 'x' ? mid : d.at, i = side(wx), M = MOD[i];
    if (d.t === 'iwin') { onIB(wx, wz, k, (ib) => ib.at(wx, d.y, wz, d.ax === 'z' ? 0 : Math.PI / 2, (q) => M.opening(q, d.s === 'C' ? 'win' : 'door', L, d.s === 'C' ? 1.05 : 0, HEAD, { k, a: roomAt(d.ax === 'x' ? d.at - 0.4 : mid, d.ax === 'x' ? mid : d.at - 0.4, k), b: roomAt(d.ax === 'x' ? d.at + 0.4 : mid, d.ax === 'x' ? mid : d.at + 0.4, k) }))); continue; }
    const dir = d.ax === 'x' ? (d.in > 0 ? 'w' : 'e') : d.in > 0 ? 'n' : 's', [u0, u1] = along(dir, d.a, d.b), um = (u0 + u1) / 2, B = O(wx), rear = wz < Z0 - 0.5, y = d.y, gl = k ? GL2 : GL1;
    if (d.s === 'W') { // 막힌 벽: 원본처럼 어두운 유리창을 줄지어 붙임 (바깥 면에만)
      if (k === 2 || L < 2.6 || inside(...(d.ax === 'x' ? [d.at - d.in * 0.1, mid] : [mid, d.at - d.in * 0.1]), y + 1)) continue;
      const n = Math.max(1, Math.round(L / 2.6)), p = L / n; onFace(B, dir, d.at, (q) => { for (let j = 0; j < n; j++) { const c = u0 + p * (j + 0.5), w = c * (dir === 'n' ? -1 : 1); if (k === 1 && Math.abs(Math.abs(w) - CX) < 5.4) continue; for (const [yy, h] of rear ? [[0.75, 1.3], [2.8, 1.3]] : [[y + 1.0, 2.0]]) scaled(q, c, yy, 0, 0, [0.5, 0.5, 0.5], (e) => pane(e, 0, 0, p * 0.74 / 0.5, h / 0.5, 0, 0, FR, gl, 2)); } if (rear || k === 1) for (let j = 0; j <= n; j++) { const c = clamp(u0 + p * j, u0 + 0.16, u1 - 0.16); q.box('wall', c - 0.16, c + 0.16, y, rear ? HTOP : y + 3.6, 0, 0.1, CO); } }); continue;
    }
    const io = d.ax === 'x' && inside(d.at + 0.5, mid, d.y + 1) && inside(d.at - 0.5, mid, d.y + 1), door = d.s === 'D', attic = k === 2, top = rear ? HTOP : attic ? 2.8 : CEIL, yb = door || d.s === 'O' ? 0 : d.s === 'B' ? 0 : SILL, hd = door ? HEAD : TRANS, fr = attic ? '#4a5058' : FR;
    { const n = [d.ax === 'x' ? d.in : 0, d.ax === 'z' ? d.in : 0]; ibAt(wx, wz + (rear ? 0 : 0), k).wins.push([LX(d.ax === 'x' ? d.at + d.in * 0.12 : mid), d.ax === 'z' ? d.at + d.in * 0.12 : mid, n[0], n[1], L, top - yb, M.DAY?.[k] ?? 1]); }
    onFace(B, dir, d.at, (q) => { // 틀: 원본 창틀처럼 옅은 회색. 열린 창이라 유리는 위쪽 띠에만 있음
      const z0 = -0.14, z1 = -0.02, v = (c, a, b, t = 0.035) => q.box('wall', c - t, c + t, y + a, y + b, z0, z1, fr), h = (c, t = 0.035, a = u0, b = u1) => q.box('wall', a, b, y + c - t, y + c + t, z0, z1, fr, 1, { bottom: true });
      v(u0 + 0.035, yb, top); v(u1 - 0.035, yb, top); h(hd + 0.02, 0.04); if (!attic) h(top - 0.04, 0.04); if (d.s === 'S') { h(yb + 0.03, 0.03); for (const t of mulls(L)) v(lerp(u0, u1, t), yb, attic ? hd : top, 0.025); } else if (!attic) for (const t of mulls(L)) v(lerp(u0, u1, t), hd, top, 0.025);
      if (!attic && !io) q.quad('glass', [u0, y + hd, -0.09], [u1, y + hd, -0.09], [u1, y + top, -0.09], [u0, y + top, -0.09], gl);
      if (rear) { stone(q, u0, u1, y + 3.3, y + top, ST, 2, 0); }
    });
    if (io) onIB(wx, wz, k, (ib) => onFace(ib, dir, d.at + d.in * 0.09, (q) => q.quad('em', [u0, y + hd, 0], [u1, y + hd, 0], [u1, y + top, 0], [u0, y + top, 0], '#dfe5e6'))); // 실내와 실내 사이 문 위: 젖빛 유리
    if (!attic) onIB(wx, wz, k, (ib) => onFace(ib, { s: 'n', n: 's', e: 'w', w: 'e' }[dir], d.at + d.in * 0.15, (q) => { const [a, b] = along({ s: 'n', n: 's', e: 'w', w: 'e' }[dir], d.a, d.b); q.quad('em', [a, y + hd, 0], [b, y + hd, 0], [b, y + top, 0], [a, y + top, 0], io ? '#dfe5e6' : '#8fb4d2'); for (const t of mulls(L)) { const c = lerp(a, b, t); q.box('cm', c - 0.025, c + 0.025, y + hd, y + top, 0, 0.03, FR); } q.box('cm', a, b, y + hd - 0.02, y + hd + 0.05, -0.02, 0.05, FR); }));
    if (door && L < 6 && !(wx < 0 && d.ax === 'z' && d.at === Z0 && !k)) /* 다산관 소강당 문은 금빛 만자살 문짝이 따로 있음 */ onIB(wx, wz, k, (ib) => onFace(ib, dir, d.at, (q) => q.at(um, y, -0.1, 0, (e) => { e.door(0, 0, { w: L - 0.1, h: HEAD - 0.04, leaf: 2, type: 'glass', open: 0.98, col: '#c9cccd', fw: 0.001, ft: 0.01, al: 0.2 }); }))); // 밖으로 활짝 연 유리문
  }
  for (const s of [-1, 1]) onIB(s * 37, 0, 0, (ib) => onFace(ib, s > 0 ? 'w' : 'e', s * 39.985, (q) => { const [a, b] = along(s > 0 ? 'w' : 'e', WZ0, WZ1); wallSt(q, MOD[side(s)].ROOM.wingB.w, a, b, 0, CEIL); })); // 시작 방 끝 벽 (맵 담 자리)
  for (const s of [-1, 1]) onFace(O(s), s > 0 ? 'e' : 'w', s * 40.3, (q) => stone(q, -WZ1 - 0.3, WZ1 + 0.3, 0, 3.8));
}

// ---------- 계단 ----------
function* stairs(map) {
  for (const d of map.deco) {
    if (d.t !== 'stair') continue; yield;
    const out = d.k === 'ostep', x = d.ax === 'x' ? d.at + d.dir * 1 : (d.w0 + d.w1) / 2, S = MOD[side(x)].STAIR, n = d.n - 1, len = n * RUN, e = d.at + d.dir * len, lo = Math.min(d.at, e), hi = Math.max(d.at, e), sg = (d.dir > 0 ? '+' : '-') + d.ax, k = floorOf(d.y), R = d.ax === 'x' ? [lo, hi, d.w0, d.w1] : [d.w0, d.w1, lo, hi];
    const rails = (f) => { for (const r of d.rails) { const w = r === 'a' ? d.w0 + 0.04 : d.w1 - 0.04, p = (u, y) => (d.ax === 'x' ? [d.at + d.dir * u, y, w] : [w, y, d.at + d.dir * u]), l = (d.rn - 1) * RUN; f(p(0, d.y + RISE), p(l, d.y + RISE + (d.rn - 1) * RISE)); } };
    if (out) { // 바깥 비상계단: 옥상 난간과 같은 흰 난간, 돌 디딤판
      const b = O(x); for (let i = 0; i < n; i++) { const a = d.at + d.dir * i * RUN, c = a + d.dir * RUN, y = d.y + (i + 1) * RISE; b.box('stone', d.w0, d.w1, y - RISE, y, Math.min(a, c), Math.max(a, c), '#d0ccc2', 1, { bottom: true }); }
      rails((p, q) => { b.sweep('wall', [[p[0], p[1] + 0.98, p[2]], [q[0], q[1] + 0.98, q[2]]], 0.07, 0.07, RAIL); b.sweep('wall', [[p[0], p[1] + 0.48, p[2]], [q[0], q[1] + 0.48, q[2]]], 0.035, 0.035, RAIL); for (let i = 0; i <= 6; i++) { const t = i / 6, c = p.map((v, j) => lerp(v, q[j], t)); b.box('wall', c[0] - 0.03, c[0] + 0.03, c[1] - 0.12, c[1] + 1.0, c[2] - 0.03, c[2] + 0.03, RAIL); } }); continue;
    }
    const full = d.y < 0.1 && n < 8; onIB(x, 0, k, (ib) => { ib.stairs(...R, d.y, d.y + n * RISE, sg, n, { mat: S.mat, col: S.col, nose: S.nose, riser: S.riser, side: S.side, under: !full && d.y > 2 }); rails((p, q) => S.rail(ib, p, q)); });
  }
  for (const b of map.boxes) if (b.kind === 'under') { /* 되돌아 오르는 단 밑: 앞면과 가운데 단 쪽 옆면 */ const S = MOD[side(b.x)].STAIR; onIB(b.x, 0, 0, (ib) => { const x0 = b.x - b.sx / 2, x1 = b.x + b.sx / 2, z0 = b.z - b.sz / 2, z1 = b.z + b.sz / 2; onFace(ib, 's', z1, (q) => wallSt(q, S.wall, x0, x1, 0, F)); const e = b.x < (b.x > 0 ? CX : -CX) ? 1 : -1; onFace(ib, e < 0 ? 'w' : 'e', e < 0 ? x0 : x1, (q) => { const [m, n] = along(e < 0 ? 'w' : 'e', z0, z1); wallSt(q, S.wall, m, n, 0, b.h); }); }); }
}

// ---------- 기와지붕 (원본 giwa에 게임 치수를 넣음) ----------
const at = (b, x, y, z, r, k, f) => scaled(b, x, y, z, r, [k, k, k], f);
function* roofs() {
  for (const s of [-1, 1]) {
    const B = O(s), X = (a, b) => (s > 0 ? [a, b] : [-b, -a]), cut = (T, a, b, ...q) => cutRect(T, ...X(a, b), ...q), put = (f, g) => { const T = new Builder(); f(T); if (g) g(T); pour(B, T); };
    yield; { const k = 0.55, D = (v) => v / k; put((T) => at(T, s * CX, RY0, RC, 0, k, (b) => giwa(b, { L: D(11.6), W: D(RH), G: D(10.5) + 0.42, H: D(RY1 - RY0), f: 0.15, y: 0, lift: 1.1, rl: 1, over: D(1.15), rw: 0.62, cu: RCU, gab: 0 })), (T) => cut(T, 12, X0 + 0.02, -1.72, 0.12, 5, 9.6));
      const a = s * CX - 10.45, b = s * CX + 10.45, y = RY0 - 0.066, u = 11.6 / 0.341; B.quad('raft', [a, y, -7.72], [b, y, -7.72], [b, y, Z0], [a, y, Z0], '#efeee9', [[-u, 0], [u, 0], [u, 1], [-u, 1]]);
      for (const [z, d] of [[-1.72, 1], [0.12, -1]]) { const P = [[12.4, 7.06], [X0, 7.18], [X0, 7.96], [13.27, 7.96], [12.4, 7.25]].map(([x, h]) => [s * x, h, z]); for (const q of [[0, 1, 2, 3], [0, 3, 4, 4]]) B.quad('wall', ...(s * d > 0 ? q : [...q].reverse()).map((i) => P[i]), '#c9c6bc'); }
      for (const [p, q] of [[-4.5, -1.72], [0.12, 2]]) { const [m, n] = X(13.25, X0); B.quad('wall', [m, 7.97, q], [n, 7.97, q], [n, 7.97, p], [m, 7.97, p], '#2c4866'); } } // 큰 지붕. 마당 쪽 뛰어내리는 창 앞은 처마를 비움
    yield; { const k = 0.52, D = (v) => v / k; put((T) => at(T, s * CX, 3.62, 9.6, Math.PI / 2, k, (b) => giwa(b, { L: D(3.55), W: D(4.95), G: D(2.75), H: D(2.55), f: 0.36, y: 0, lift: 0.75, rl: 0.3, over: 2.4, emblem: 1, gable: '#efeee8', rw: 0.46 })), (T) => cut(T, 15, 33, 0, Z1 + 0.02));
      const x = s * CX, Yp = (v) => { const t = (4.95 - Math.abs(v)) / 4.95; return 3.62 + 2.55 * (0.58 * t + 0.42 * t * t); }; for (let i = 0; i < 8; i++) { const a = -4.6 + 9.2 * i / 8, b = a + 1.15; B.quad('wall', [x + b, 3.6, Z1 + 0.03], [x + a, 3.6, Z1 + 0.03], [x + a, Yp(a), Z1 + 0.03], [x + b, Yp(b), Z1 + 0.03], '#efeee8'); } B.box('wall', x - 4.95, x + 4.95, 3.5, 3.64, Z1 - 0.01, Z1 + 0.05, '#efeee8'); // 테라스에서 보이는 현관 지붕 뒷면
      B.at(x, 4.75, Z1 + 0.03, Math.PI, (b) => { b.disc('wall', 0, 0, 0.03, 0.45, '#5b5b58'); b.disc('wall', 0, 0, 0.05, 0.324, '#d8c690'); b.disc('wall', 0, 0, 0.07, 0.153, '#5b5b58'); });
      B.box('stone', x - 4.3, x + 4.3, 3.26, 3.64, 11.35, 11.95, CO, 1, { bottom: true }); for (const e of [-1, 1]) B.box('stone', x + e * 4.05 - 0.25, x + e * 4.05 + 0.25, 3.26, 3.64, 8, 11.6, CO, 1, { bottom: true }); }
    yield; { const k = 0.5, D = (v) => v / k; put((T) => at(T, s * 36.2, 3.64, 2, 0, k, (b) => giwa(b, { L: D(4.5), W: D(5.15), G: D(3.0), H: D(2.8), f: 0.36, y: 0, lift: 0.85, rl: 0.45, over: 1.4, emblem: 0.7, gable: '#eadfc0' })), (T) => { cut(T, 25, X1, -9, 12); cut(T, X1 - 0.1, 36.68, -9, -0.5); }); // 바깥쪽 날개채 (계단참 자리는 비움)
      const [a, b] = X(X1, 36.76), p = s * 36.72; B.box('stone', a, b, 3.6, 5.2, -0.56, -0.42, ST, 2); B.box('stone', p - 0.07, p + 0.07, 3.6, 4.9, WZ0, -0.5, ST, 2); B.box('wall', a, b, 5.18, 5.26, -0.6, -0.38, CO, 1, { bottom: true }); B.box('wall', p - 0.11, p + 0.11, 4.88, 4.96, WZ0, -0.4, CO, 1, { bottom: true }); }
    yield; { const k = 0.5, D = (v) => v / k; put((T) => at(T, s * CX, HTOP - 0.05, -10, Math.PI / 2, k, (b) => giwa(b, { L: D(6.7), W: D(5.6), G: D(4.9), H: D(2.8), f: 0.34, y: 0, lift: 0.9, rl: 0.5, over: 2.5, emblem: 0.8, gable: '#eadfc0' })), (T) => cut(T, 15, 33, Z0 - 0.02, 3)); } // 뒤채
    yield; // 1층 위 눈썹지붕: 앞쪽과 안쪽 날개채 둘레
    const brow = (dir, at0, a, b, y = 3.6, w = 0.75, dr = 0.5) => onFace(B, dir, at0, (q) => { const [u0, u1] = along(dir, a, b), L = u1 - u0, n = Math.max(1, Math.round(L / 2.4)), P = (u, v) => [lerp(u0, u1, u), y - dr * (1 - (0.7 * v + 0.3 * v * v)), w * (1 - v)]; q.grid('roof', n, 2, P, (u, v) => [lerp(u0, u1, u) / 0.75, v * 0.55], K.NAVY); q.grid('raft', n, 1, (u, v) => [lerp(u0, u1, u), y - dr - 0.17 + v * 0.02, lerp(w, 0, v)], (u, v) => [lerp(u0, u1, u) / 0.31, v], '#efeee9', true); q.quad('wall', [u0, y - dr - 0.17, w], [u1, y - dr - 0.17, w], [u1, y - dr, w], [u0, y - dr, w], '#262b33'); for (const u of [u0, u1]) q.sweep('wall', [[u, y - dr + 0.02, w], [u, y - 0.02, 0.02]], 0.2, 0.2, '#eef0f0'); q.box('wall', u0, u1, y - 0.04, y + 0.05, -0.02, 0.1, '#eef0f0', 1, { bottom: true }); });
    for (const [a, b] of [[X0, 19.3], [28.7, X1]]) brow('s', Z1, ...X(a, b)); brow('s', WZ1, ...X(10.05, X0)); brow('n', WZ0, ...X(10.05, X0)); brow(s > 0 ? 'w' : 'e', s * WX, WZ0, WZ1); brow('n', Z0, ...X(X0, 18.4)); brow('n', Z0, ...X(29.6, 34.4));
    for (const u of [-1.1, 0, 1.1]) B.cyl('wall', s * CX + u, 7.0, 3.6, 8.0, 0.045, 0.03, '#e6e6e6', 6); // 흰 깃대 셋
    // 앞면의 둥근 기둥과 머릿돌
    for (const u of [-10.3, -7, -4.75, 4.75, 7, 10.3]) { const x = s * CX + u; B.cyl('stone', x, Z1 + 0.12, 0.2, 3.0, 0.2, 0.185, CO, LITE ? 8 : 12); B.box('stone', x - 0.34, x + 0.34, 2.86, 3.12, Z1, Z1 + 0.42, CO, 1, { bottom: true }); B.box('stone', x - 0.26, x + 0.26, 0, 0.22, Z1, Z1 + 0.36, '#cfcabf', 1); }
  }
}

// ---------- 3층: 지붕 속 큰 방 ----------
function* attic() {
  const top = (z) => roofY(Math.abs(z - RC)) - 0.05, y3 = 2 * F, C0 = Z0 + 0.25, C1 = ZA - 0.25, dz = 2.81; // dz: 천장이 평평한 반폭
  const poly = (b, k, P, want, col, s = 2) => { const a = V(...P[0]), n = V(...P[1]).sub(a).cross(V(...P[2]).sub(a)); if (n.dot(V(...want)) < 0) P = [...P].reverse(); const uv = (p) => (Math.abs(want[0]) > 0.5 ? [p[2] / s, p[1] / s] : Math.abs(want[2]) > 0.5 ? [p[0] / s, p[1] / s] : [p[0] / s, p[2] / s]); b.quad(k, ...P, col, P.map(uv)); };
  for (const s of [-1, 1]) {
    yield; const R = MOD[side(s)].ROOM.top, X = (a) => s * a, B = O(s), w = R.w;
    onIB(s * CX, 0, 2, (ib) => {
      for (const [a, o, holes] of [[X0, -1, [[-4.4, -1.7, 0.85], [-1.7, 0.1, 0], [0.1, 1.9, 0.85]]], [X1, 1, []]]) { // 합각벽 (o: 바깥쪽 방향)
        const cut = [...new Set([-7.72, Z0, -5.4, -4.4, RC - dz, RC + dz, RC - 0.8, RC, -1.7, 0.1, 1.1, 1.9, 2.8, ZT, C0, C1])].sort((p, q) => p - q), xo = X(a + o * 0.02), xi = X(a - o * 0.25), wo = [s * o, 0, 0], wi = [-s * o, 0, 0];
        for (let i = 0; i + 1 < cut.length; i++) {
          const p = cut[i], q = cut[i + 1], m = (p + q) / 2, h = holes.find((v) => m > v[0] && m < v[1]), lo = h ? 10 : y3 - 0.02;
          poly(B, 'wall', [[xo, lo, p], [xo, lo, q], [xo, top(q), q], [xo, top(p), p]], wo, CREAM);
          if (p >= C0 - 0.01 && q <= C1 + 0.01) { const T = (z) => ceilY(z) + 0.02, band = (b0, b1, k, col, off) => { const l = Math.max(lo, y3 + b0), t = (z) => Math.min(T(z), y3 + b1); if (t(m) > l + 0.01) poly(ib, k, [[xi - s * o * off, l, p], [xi - s * o * off, l, q], [xi - s * o * off, Math.max(l, t(q)), q], [xi - s * o * off, Math.max(l, t(p)), p]], wi, col, ib.uvs(k)); }; const d = w.dado ? w.dado[0] : 0; band(d && d - 0.05, 9, w.mat || 'pl', w.col, 0); if (w.dado) { band(0, d, w.dado[1], w.dado[2], 0.012); band(d - 0.05, d, w.dado[1], w.dado[3] || w.dado[2], 0.03); } if (w.base) band(0, w.base[0], 'cm', w.base[1], 0.026); }
        }
        for (const [p, q, h] of holes) if (h) { const x = [X(a) + s * o * 0.02, xi].sort((m, n) => m - n); wallFaceIn(ib, xi, p, q, y3, y3 + h, w, wi); poly(B, 'wall', [[xo, y3, p], [xo, y3, q], [xo, y3 + h, q], [xo, y3 + h, p]], wo, CREAM); B.box('wall', x[0] - 0.04, x[1] + 0.04, y3 + h - 0.05, y3 + h, p, q, '#e4e2dc', 1, { bottom: true }); }
        if (holes.length) { poly(ib, 'pl', [[X(a), 10, -4.4], [xi, 10, -4.4], [xi, 10, 1.9], [X(a), 10, 1.9]], [0, -1, 0], '#dddbd5'); for (const [z, n] of [[-4.4, 1], [1.9, -1]]) poly(ib, 'pl', [[X(a), y3 + 0.85, z], [xi, y3 + 0.85, z], [xi, 10, z], [X(a), 10, z]], [0, 0, n], '#dddbd5'); for (const [z, n] of [[-1.7, 1], [0.1, -1]]) poly(ib, 'pl', [[X(a), y3, z], [xi, y3, z], [xi, y3 + 0.85, z], [X(a), y3 + 0.85, z]], [0, 0, n], '#dddbd5'); }
        B.at(xo, a === X0 ? 11.35 : 11.3, RC, s * o * Math.PI / 2, (b) => { const e = a === X0 ? 0.66 : 0.8; b.disc('wall', 0, 0, 0.03, e, '#5b5b58'); b.disc('wall', 0, 0, 0.05, e * 0.72, '#d8c690'); b.disc('wall', 0, 0, 0.07, e * 0.34, '#5b5b58'); });
        if (a === X1) B.at(xo, 9.0, RC, s * o * Math.PI / 2, (b) => { for (const j of [-3, -2, -1, 1, 2, 3]) scaled(b, j * 1.15, 0, 0, 0, [0.62, 0.8, 0.6], (q) => pane(q, 0, 0, 0.9, 1.1, 0, 1, '#4a5058')); }); // 바깥 합각의 작은 창 여섯
      }
      for (const [z, dir] of [[C1, 'n'], [C0, 's']]) onFace(ib, dir, z, (q) => { const p = [X(X0 + 0.25), X(X1 - 0.25)].sort((m, n) => m - n), [a, b] = along(dir, p[0], p[1]); q.at(0, y3, 0, 0, (e) => wallSt(e, w, a, b, 0, ceilY(z) + 0.02 - y3)); });
      const p = [X(X0 + 0.25), X(X1 - 0.25)].sort((m, n) => m - n), zs = [C0, -5.4, RC - dz, RC + dz, 2.5, C1]; for (let i = 0; i + 1 < zs.length; i++) poly(ib, R.c[0], [[p[0], ceilY(zs[i]), zs[i]], [p[1], ceilY(zs[i]), zs[i]], [p[1], ceilY(zs[i + 1]), zs[i + 1]], [p[0], ceilY(zs[i + 1]), zs[i + 1]]], [0, -1, 0], R.c[1]);
    });
    const p = [X(X0), X(X1)].sort((q, m) => q - m); onFace(B, 's', ZT, (b) => stone(b, p[0], p[1], y3 - 0.02, 7.6)); onFace(B, 'n', Z0, (b) => stone(b, -p[1], -p[0], y3 - 0.02, 8)); // 2층 벽 위 처마 밑
  }
}
function wallFaceIn(ib, xi, p, q, y0, y1, st, want) { const dir = want[0] > 0 ? 'e' : 'w'; onFace(ib, dir, xi, (b) => { const [a, c] = along(dir, p, q); b.at(0, y0, 0, 0, (e) => wallSt(e, st, a, c, 0, y1 - y0)); }); }

// ---------- 마당: 연못 · 돌다리 · 나무 · 돌담 ----------
function* yard(map) {
  for (const s of [-1, 1]) { // 연못과 돌다리 (세심교 · 승창교)
    yield; const B = O(s), cx = s * CX, z0 = 13.2, z1 = 18.8, ar = (t) => 1.2 * (1 - Math.pow(Math.abs(2 * t - 1), 2.6)), Z = (t) => lerp(z1, z0, t);
    for (const e of [-1, 1]) { const a = cx + e * 1.6, b = cx + e * 7.6, x0 = Math.min(a, b), x1 = Math.max(a, b); B.quad('stone', [x0, 0.32, 18.2], [x1, 0.32, 18.2], [x1, 0.32, 13.8], [x0, 0.32, 13.8], '#6f7a76', [[x0 / 1.5, 0], [x1 / 1.5, 0], [x1 / 1.5, 3], [x0 / 1.5, 3]]); for (const [p, q, c, d] of [[x0, x1, 13.5, 13.9], [x0, x1, 18.1, 18.5], [Math.min(b, b - e * 0.4), Math.max(b, b - e * 0.4), 13.5, 18.5]]) B.box('stone', p, q, 0, 0.85, c, d, '#e4e2dc', 1); }
    B.grid('stone', 2, LITE ? 9 : 14, (u, v) => [cx + lerp(-1.6, 1.6, u), 0.02 + ar(v), Z(v)], (u, v) => [u * 1.6, v * 3.5], '#dedcd4');
    for (const e of [-1, 1]) { const x = cx + e * 1.6; B.grid('stone', LITE ? 9 : 14, 1, (u, v) => [x, lerp(0, 0.02 + ar(u), v), e > 0 ? Z(u) : Z(1 - u)], (u, v) => [u * 3.5, v], '#e6e4de'); const P = Array.from({ length: 11 }, (_, i) => [x - e * 0.05, 0.94 + ar(i / 10), Z(i / 10)]); B.sweep('wall', P, 0.2, 0.12, '#f0efea'); const n = LITE ? 12 : 20; for (let i = 0; i <= n; i++) { const t = i / n, y = ar(t), z = Z(t); B.box('wall', x - e * 0.05 - 0.06, x - e * 0.05 + 0.06, y, 0.95 + y, z - 0.07, z + 0.07, '#efeee9'); } B.box('stone', x - e * 0.2 + (e > 0 ? 0 : -0.0) - (e < 0 ? 0 : 0), x + (e < 0 ? 0.2 : 0), 1.2, 2.14, 14.8, 17.2, '#e6e4de', 1); }
  }
  // 돌담: 기와 얹은 막돌담 (원본 dam)
  const hw = map.w / 2, hd = map.d / 2, dam = (P, h = 1.95) => { const TL = '#2b536d', sgn = P[0][0] + P[1][0]; const b = O(sgn || 1); for (let i = 0; i < P.length - 1; i++) { const a = P[i], c = P[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, q = (p, d, y) => [p[0] + nx * d, y, p[1] + nz * d], u = l / 2.2, t = 0.2, uv = [[0, 0], [u, 0], [u, h / 2.2], [0, h / 2.2]]; b.quad('rub', q(a, t, 0), q(c, t, 0), q(c, t, h), q(a, t, h), '#d3d0c6', uv); b.quad('rub', q(c, -t, -3), q(a, -t, -3), q(a, -t, h), q(c, -t, h), '#d3d0c6', uv); const e = 0.44, r = 0.3, U = [[0, 0], [u * 2.3, 0], [u * 2.3, 0.4], [0, 0.4]]; b.quad('roof', q(a, e, h), q(c, e, h), q(c, 0, h + r), q(a, 0, h + r), TL, U); b.quad('roof', q(c, -e, h), q(a, -e, h), q(a, 0, h + r), q(c, 0, h + r), TL, U); for (const f of [1, -1]) { const m = f > 0 ? [a, c] : [c, a]; b.quad('wall', q(m[0], f * e, h - 0.1), q(m[1], f * e, h - 0.1), q(m[1], f * e, h), q(m[0], f * e, h), '#22363f'); b.quad('wall', q(m[0], f * e * 0.4, h - 0.08), q(m[1], f * e * 0.4, h - 0.08), q(m[1], f * e, h - 0.1), q(m[0], f * e, h - 0.1), '#3a4a50'); } b.sweep('wall', [q(a, 0, h + r - 0.02), q(c, 0, h + r - 0.02)], 0.17, 0.11, '#39586a'); } };
  const e = 0.2; for (const s of [-1, 1]) { const line = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 10); dam(Array.from({ length: n + 1 }, (_, i) => [lerp(x0, x1, i / n), lerp(z0, z1, i / n)])); }; const L = s > 0 ? [[0, -hd - e, hw + e, -hd - e], [hw + e, hd + e, 0, hd + e], [hw + e, -hd - e, hw + e, WZ0 - 0.2], [hw + e, WZ1 + 0.2, hw + e, hd + e]] : [[-hw - e, -hd - e, 0, -hd - e], [0, hd + e, -hw - e, hd + e], [-hw - e, WZ0 - 0.2, -hw - e, -hd - e], [-hw - e, hd + e, -hw - e, WZ1 + 0.2]]; L.forEach((q) => line(...q)); }
}
function* trees(world, map, casters) {
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = V(0, 1, 0), C = new THREE.Color();
  const inst = (geo, mat, L, solid) => { if (!L.length) return; const m = new THREE.InstancedMesh(geo, mat, L.length); L.forEach(([x, y, z, sx, sy, r, c, g], i) => { m.setMatrixAt(i, M.compose(V(x, y, z), Q.setFromAxisAngle(U, r), V(sx, sy, sx))); m.setColorAt(i, C.setRGB(...Col(c).map((v) => v * g), THREE.LinearSRGBColorSpace)); }); casters.push(m); const t = K.planted(m); t.matrixAutoUpdate = false; t.userData.keep = true; t.userData.solid = !!solid; world.add(t); };
  const need = K.leafMat('needle');
  // 소나무: 원본의 굽은 줄기 + 솔잎 뭉치 (밑에 서서 보니 줄기는 둥글게, 솔잎은 잘게)
  const P = []; for (const b of map.boxes) if (b.kind === 'canopy') { const h = (b.y0 + b.h) / 0.94, r = hash2(b.x, b.z) * 6.28, s = b.sx * 1.55 / 0.78, C = '#8d6249', D = '#74503d'; P.push([b.x, 0, b.z, s, h, r, pk(PN), 2.2]);
    O(b.x).at(b.x, 0, b.z, r, (q) => { K.trunk(q, 'stone', [[0, -0.1, 0], [h * 0.012, h * 0.12, 0.004 * h], [h * 0.014, h * 0.32, 0.012 * h], [-h * 0.01, h * 0.56, 0], [0, h * 0.85, 0]], [0.34, 0.27, 0.24, 0.19, 0.08], C, LITE ? 6 : 9); for (const [x, y, z] of [[0.26, 0.69, 0.08], [-0.24, 0.65, -0.12], [0.02, 0.61, 0.27], [0.08, 0.55, -0.28]]) K.trunk(q, 'stone', [[0, h * (y - 0.17), 0], [x * s * 0.45, h * (y - 0.07), z * s * 0.45], [x * s, y * h, z * s]], [0.13, 0.1, 0.05], D, LITE ? 4 : 6); }); }
  yield; inst(GEO.near(), need, P, true); yield;
  // 네모로 다듬은 산울타리 · 회양목 (상자 크기 그대로)
  for (const b of map.boxes) if (b.kind === 'hedge' || b.kind === 'boxwood') leafBox(b.x - b.sx / 2, b.x + b.sx / 2, 0, b.h, b.z - b.sz / 2, b.z + b.sz / 2, BOXW, 0.7);
  yield; if (live.leaf) { // 한 덩어리로
    let nv = 0, ni = 0; const BX = new THREE.BoxGeometry(2, 2, 2); for (const [g] of live.leaf) { nv += g.attributes.position.count + 24; ni += g.index.count + 36; } const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), c = new Float32Array(nv * 3), ix = []; let v = 0;
    for (const [g, t, [o, h, dk]] of live.leaf) { yield; const a = g.attributes; p.set(a.position.array, v * 3); n.set(a.normal.array, v * 3); u.set(a.uv.array, v * 2); for (let i = 0; i < a.color.count * 3; i++) c[v * 3 + i] = a.color.array[i] * t[i % 3]; for (const i of g.index.array) ix.push(i + v); v += a.position.count; const q = BX.attributes; for (let i = 0; i < 24; i++) { for (let j = 0; j < 3; j++) { p[(v + i) * 3 + j] = o[j] + q.position.array[i * 3 + j] * h[j]; n[(v + i) * 3 + j] = q.normal.array[i * 3 + j]; c[(v + i) * 3 + j] = dk[j]; } u[(v + i) * 2] = 0.01; u[(v + i) * 2 + 1] = 0.98; } for (const i of BX.index.array) ix.push(i + v); v += 24; g.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(ix); BX.dispose(); yield* K.cells(g, 8, 99); const m = K.culled(new THREE.Mesh(g, K.leafMat('small'))); m.matrixAutoUpdate = false; m.userData.keep = true; m.userData.solid = true; world.add(m); casters.push(m);
  }
  yield; if (live.mound) inst(GEO.bush(), K.leafMat('small', true), live.mound.map(([x, y, z, r, v, c], i) => [x, y, z, r, v, i * 1.7, c[i % 3], c === AZ ? 1.35 : 1.3]), true);
  // 담 바로 밖 나무: 풍경 그림과 이어지게
  const YG = ['#9db23c', '#8aa73a', '#7b9c38', '#b0b448', '#6f9038', '#a3a84a', '#86a94a'], CD = [], CN = []; seeded(55, () => { const put = (L, x, z, h, w, cols, g) => L.push([x, -0.6, z, h * w, h, rnd() * 6.28, pk(cols), g * rr(0.9, 1.15)]); const n = LITE ? 0.5 : 1;
    for (let i = 0; i < 9 * n; i++) put(CD, 44 + rr(0, 8), -20 + i / n * 4.8 + rr(-1, 1), rr(5, 7.5), rr(1, 1.25), YG, 1.2); for (let i = 0; i < 8 * n; i++) put(CD, -30 + i / n * 9 + rr(-2, 2), -28 - rr(0, 6), rr(4.5, 6.5), rr(1, 1.2), YG, 1.2); for (let i = 0; i < 8 * n; i++) put(CN, -44 - rr(0, 6), -18 + i / n * 5 + rr(-1, 1), rr(3.5, 5), rr(1, 1.3), PN, 1.9); for (let i = 0; i < 7 * n; i++) put(CN, -36 + i / n * 12 + rr(-3, 3), 25.5 + rr(0, 3), rr(3, 4.2), rr(1, 1.3), PN, 1.9); });
  yield; inst(LITE ? GEO.dec() : GEO.big(), K.leafMat('small'), CD); yield; inst(GEO.con(), need, CN);
}
// 담 밖: 잔디 자락 + 원본 3D에서 찍은 둘레 풍경 + 원본 하늘
function outside(world) {
  const R = 118, g = new THREE.RingGeometry(1, 1.4, 4); g.dispose();
  { const N = 48, p = [], c = [], ix = [], A = Col('#8b9550'), rg = [[40.35, 22.35, 1], [52, 34, 1], [R + 2, R + 2, 1]]; const P = (a, r) => { const x = Math.cos(a), z = Math.sin(a), k = r[0] === r[1] ? r[0] : Math.min(r[0] / Math.abs(x || 1e-9), r[1] / Math.abs(z || 1e-9)); return [x * k, z * k]; }; rg.forEach((r, j) => { for (let i = 0; i <= N; i++) { const [x, z] = P(i / N * 6.28319, r); p.push(x, -0.3 - (j ? 0.5 : 0), z); c.push(...A); if (j && i) { const a = (j - 1) * (N + 1) + i, b = j * (N + 1) + i; ix.push(a - 1, a, b - 1, a, b, b - 1); } } });
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); q.setIndex(ix); const m = new THREE.Mesh(q, K.skirtMat()); m.userData.keep = true; m.renderOrder = 3; world.add(m); }
  // kmla-view.webp: 위 줄 = 서 → 북 → 동, 아래 줄 = 동 → 남 → 서. 세로는 원통에 비춘 높이(tan): 아래 끝 VLO, 한 줄의 높이 VH
  const VLO = -0.12, VH = 704 / 1304, EYE = 3.4, N = 32, t = view();
  const p = [], u = [], ix = []; for (let r = 0; r < 2; r++) for (let i = 0; i <= N; i++) { const a = -(r * Math.PI + i / N * Math.PI), x = Math.sin(a) * R, z = Math.cos(a) * R; for (const v of [0.0016, 0.98]) { p.push(x, EYE + (VLO + VH * v) * R, z); u.push(i / N, (r ? 0 : 0.5) + v * 0.5); } if (i) { const k = (r * (N + 1) + i) * 2; ix.push(k - 2, k, k - 1, k - 1, k, k + 1); } }
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); q.setIndex(ix); const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.04, transparent: true, fog: false, side: THREE.DoubleSide, forceSinglePass: true })); m.userData.keep = true; m.frustumCulled = false; m.renderOrder = -20; world.add(m);
  live.sky = K.sky(); world.add(live.sky);
}

// ---------- 모두 모아 그리기 ----------
// function* = 'yield'마다 쉬었다 갈 수 있음 (대기실에서 조금씩 지음. game.js의 worldSteps 참고)
export function* build(world, map) {
  if (!live) begin({ map });
  yield* K.seededG(77, (function* () { yield* floors(map); yield* windows(map); yield* stairs(map); yield* roofs(); yield* attic(); yield* yard(map); })());
  for (const s of [0, 1]) { const M = MOD[s]; yield* K.seededG(90 + s, (function* () { for (const k of [0, 1, 2]) { yield; yield* M.decor(IBS[s][k], k); } yield; yield* M.decor(IBS[s].rear, 'rear'); })()); }
  yield; const casters = []; yield* K.seededG(33, trees(world, map, casters)); const out = yield* K.finishOut(world, OUT.map((b) => [{ b }])); casters.push(...out);
  // 실내: 층마다 빛을 막는 벽과 바닥에 닿은 물건을 모아 빛 지도를 구움
  const fl = []; for (const i of [0, 1]) for (const k of [0, 1, 2]) {
    const occ = [], low = [], y = k * F, c = i ? CX : -CX; for (const b of map.boxes) { if (side(b.x) !== i || b.bars || b.y0 > y + 0.05 || b.y0 + b.h < y + 0.3) continue; const q = [b.x - b.sx / 2 - c, b.x + b.sx / 2 - c, b.z - b.sz / 2, b.z + b.sz / 2]; if (b.y0 + b.h > y + 2.2 && !['slab', 'col'].includes(b.kind)) occ.push(q); if (!['slab', 'step', 'landing'].includes(b.kind)) low.push(q); }
    fl.push({ i, k, ibs: k ? [[IBS[i][k], k === 2 ? 3.5 : CEIL]] : [[IBS[i][0], CEIL], [IBS[i].rear, HTOP]], occ, low, lum: MOD[i].LUM?.[k], inside: (x, z) => inside(x + c, z, y + 1) });
  }
  live.rooms = yield* K.finishIn(world, fl); live.shell = out; yield; outside(world); yield;
  for (const o of world.children) if (o.isMesh && o.material.userData.last) { const m = K.groundMat(o.material.map); m.userData.last = true; o.material.dispose(); o.material = m; m.map = m.uniforms.uMap.value; o.userData.keep = true; o.renderOrder = 1; o.updateMatrix(); }
  K.shadowOnce(casters, world);
  OUT = IBS = null; live.leaf = live.mound = null; SOLID = [];
}

// ---------- 매 화면 ----------
// 밖에서 보면 실내는 원본의 창처럼 어둡게, 들어가면 원본 실내 밝기로
// 대기실에서 이 맵을 고르면 미리: 풍경 그림을 받고 무늬를 그려 둠 (시작할 때 덜 멈춤) · 다른 맵으로 바꾸면 그래픽 메모리를 비움
let VIEW = null;
function view() { if (!VIEW) { VIEW = new THREE.TextureLoader().load(new URL('./kmla-view.webp', import.meta.url).href, undefined, undefined, () => { VIEW = null; }); VIEW.colorSpace = THREE.SRGBColorSpace; VIEW.anisotropy = 4; } return VIEW; }
export const pending = () => !!(live && VIEW && !VIEW.image); // 풍경 그림을 아직 받는 중 (다 받은 뒤에 그래픽 카드로 보내려고 game.js가 기다림)
export function* preload(lite) { view(); if (!live) yield* K.prewarm(lite); }
export function end() { K.dispose(); live = null; OUT = IBS = null; SOLID = []; } // (짓다 만 것도 비움)
export const splatPull = true; // 물감 자국을 눈 쪽으로 조금 당김: 상자보다 조금 튀어나온 문짝 · 게시판에도 자국이 보이게
export function tick(dt, camera) {
  if (!live || !K.dim()) return; const p = camera.position;
  for (const i of [0, 1]) { const on = side(p.x) === i && inside(p.x, p.z, p.y), k = live.dim[i], t = on ? 1 : 0.42; live.dim[i] = Math.abs(t - k) < 0.004 ? t : k + (t - k) * Math.min(1, dt * 5); }
  K.dim().set(live.dim[0], live.dim[1]);
  // 그리는 차례: 가까운 것부터 (가려진 곳의 색을 계산하지 않아서 폰이 덜 바쁨). 실내면 그 층 → 그 건물 → 나머지, 바깥이면 가까운 건물 겉 → 실내
  const s = side(p.x), k = floorOf(p.y - 0.3), inn = inside(p.x, p.z, p.y), far = inn && p.y > 8.5 ? 0 : -1, key = s * 8 + (inn ? 4 : 0) + k + far * 100; if (key === live.key) return; live.key = key;
  for (const r of live.rooms) if (!r.paper) r.mesh.visible = !(r.i === s && r.k === far); // far: 여기서는 절대 안 보이는 같은 건물의 층 (3층에 서면 1층. 1층에서는 계단 구멍으로 3층이 보임)
  for (const r of live.rooms) r.mesh.renderOrder = r.paper ? (r.i === s && inn ? -10 : 0) : r.i === s && inn ? -9 + Math.abs(r.k - k) : r.i === s ? -4 : -3; // paper: 벽보 · 책상 위 종이 (바로 앞을 가려 줌)
  live.shell.forEach((m, i) => { m.renderOrder = (inn ? -6 : -8) + (i === s ? 0 : 1); });
}
