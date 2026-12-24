// 충무관(레드, +x) 실내: 받은 원본 3D 파일의 충무관 1 · 2 · 3층(in_chungmu1 · in_chungmu2 · furniture)에서 색 · 재질 · 가구 · 글씨를 가져와 게임 방에 입힌 것.
// 원본의 특징: 갈색 나무 벽 사이 흰 판 · 회색 화강석 바닥의 분홍 띠 · 우물천장 · 로비 가운데 청록 천 · 계단 양옆 진열장 · 층계참 붓글씨 · 뒤 복도 우편함 · 3층 단풍 마루와 기운 천장.
// 벽 · 문 · 부딪히는 상자 자리는 kmladeco.js와 maps.json이 정하고, 여기서는 겉모습만 그려요. 좌표: 건물 가운데가 x 0, 층 바닥이 y 0, z는 맵과 같음.
import * as K from './kmlakit.js';
const { lerp, rnd, rr, pk, FX } = K, PI = Math.PI, L = PI / 2, R = -PI / 2;

// ---------- 원본 색 ----------
// 원본 1층의 나무는 광택이 거의 없는데 게임 나무(wd)는 광택이 섞여 잿빛이 돎 → 그만큼(o) 미리 빼서 화면에 보이는 색을 원본과 맞춤
const dry = (h, o = 0.022) => '#' + K.Col(h).map((v) => { const c = Math.max(0.002, v * 1.03 - o); return Math.round(255 * (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('');
const C1 = { wd: dry('#8d5f3e'), wl: dry('#9b6c46'), wk: dry('#815637'), wg: dry('#50311d'), sk: dry('#925b36'), wh: '#dcdee1', dr: '#bfb5a2', gy: '#a7aca8', gd: '#a6a89f', pk: '#a28e80', hr: dry('#9c5526'), ce: '#e4e3de', cb: '#6c5839', ci: '#51422c' };
const C2 = { W: '#ebe8e2', T: '#bd7c45', D: '#b3743e', N: '#9d6232', L: '#5f3a1b', K: '#b0723f', B: '#8f572d', G: '#c1c5bf', P: '#cfac95', cream: '#cdc5af', grey: '#8b8c92', wood: '#e8b872', maple: '#e0ad5e', cb: '#715c3a', ci: '#57472c', ce: '#d5d2cb', BR: '#7c4524', c3: '#cfc6b6' };
const P1 = 2.2, HL = 2.98, H2 = 3.04, H3 = 3.38; // 1층 흰 판 윗줄 · 1층 우물천장 살 밑 · 2층 우물천장 살 밑 · 3층 평평한 천장 (kmladeco의 ceilY가 꺾이는 곳)

// ---------- 벽 ----------
// 가볍게(LITE)면 가는 줄을 빼요. 그래픽 설정이 맵마다 바뀌어서 쓸 때마다 읽음
const wall = (full, lite) => ({ get w() { return K.LITE ? lite : full; } });
// 위쪽 나무 띠: 밝은 윗줄 · 가는 홈 · 천장 테
const upW = (y0, y1, line, crown, ch, gap) => { const o = [[y0, y0 + 0.08, 'wd', crown]]; for (let y = y0 + 0.08 + gap; y < y1 - ch - 0.08; y += gap) o.push([y, y + 0.016, 'cm', line]); o.push([y1 - ch, y1 + 0.3, 'wd', crown]); return o; };
// 1층: 나무 허리벽(움푹한 판) · 벽기둥 · 흰 판 · 위쪽 나무 (바탕을 나무로 하고 흰 판을 얹음)
const w1 = { mat: 'wd', col: C1.wd, base: [0.15, C1.sk], band: [[0.22, 0.715, 'wd', C1.wk], [0.715, 0.745, 'wd', C1.wg], [0.8, 0.86, 'wd', C1.wl], [0.86, P1, 'gp', C1.wh], ...upW(P1, 3.3, '#4f2f1a', C1.wl, 0.09, 0.3)], strips: [1.12, 0.12, 0.15, P1, 'wd', C1.wl] };
const w1l = { mat: 'wd', col: C1.wd, band: [[0.24, 0.72, 'wd', C1.wk], [0.86, P1, 'gp', C1.wh]], strips: [1.68, 0.12, 0, P1, 'wd', C1.wl] };
// 2층: 나무 징두리 0.9m · 흰 벽 · 윗단 나무
const w2 = { mat: 'wd', col: C2.D, base: [0.13, C2.B], band: [[0.2, 0.7, 'wd', C2.N], [0.7, 0.73, 'wd', C2.L], [0.84, 0.9, 'wd', C2.T], [0.9, 2.5, 'pl', C2.W], ...upW(2.5, 3.3, C2.L, C2.T, 0.12, 0.26)], strips: [1.4, 0.12, 0.13, 2.5, 'wd', C2.T] };
const w2l = { mat: 'wd', col: C2.D, band: [[0.21, 0.72, 'wd', C2.N], [0.9, 2.5, 'pl', C2.W]], strips: [2.1, 0.12, 0, 2.5, 'wd', C2.T] };
// 3층: 흰 벽 + 징두리 (벽이 낮음). 끝벽은 징두리와 굽도리만 그려져서, 움푹한 판과 세로 나무는 three()에서 따로 붙임
const w3 = { mat: 'pl', col: C2.W, base: [0.13, C2.B], dado: [0.84, 'wd', C2.D, C2.T] }, w3l = { mat: 'pl', col: C2.W, dado: [0.84, 'wd', C2.D, C2.T] };
// 뒤채: 3층과 같은 색에 벽이 높음 (바탕을 나무로 하고 흰 판을 얹음)
const wr = { mat: 'wd', col: C2.D, base: [0.13, C2.B], band: [[0.2, 0.65, 'wd', C2.N], [0.65, 0.68, 'wd', C2.L], [0.79, 0.84, 'wd', C2.T], [0.84, 2.5, 'pl', C2.W], [2.5, 2.58, 'wd', C2.T], [2.58, 4.6, 'pl', C2.W], [4.6, 5, 'wd', C2.BR]], strips: [2.2, 0.14, 0.13, 4.6, 'wd', C2.T] }, wrl = { mat: 'wd', col: C2.D, band: [[0.2, 0.67, 'wd', C2.N], [0.84, 4.6, 'pl', C2.W], [4.6, 5, 'wd', C2.BR]], strips: [2.2, 0.14, 0, 4.6, 'wd', C2.T] };
const wc = { mat: 'pl', col: '#eceae6', base: [0.1, '#2e2f30'] }; // 교실
// 계단실: 온통 나무
const ws = { mat: 'wd', col: C1.wd, base: [0.15, C1.sk], band: [[0.22, 0.715, 'wd', C1.wk], [0.715, 0.745, 'wd', C1.wg], [0.8, 0.87, 'wd', C1.wl], [1.03, 1.6, 'wd', C1.wk], [1.6, 1.63, 'wd', C1.wg], [3.1, 3.3, 'wd', C1.wl]], strips: [1.0, 0.1, 0.15, 3.1, 'wd', C1.wd] };
const wsl = { mat: 'wd', col: C1.wd, band: [[0.24, 0.72, 'wd', C1.wk], [0.8, 0.87, 'wd', C1.wl]] };

const def = (ww, f, c) => Object.assign(Object.create(ww), { f, c });
const A1 = wall(w1, w1l), A2 = wall(w2, w2l), A3 = wall(w3, w3l), AR = wall(wr, wrl), AC = wall(wc, wc), cor = def(A1, ['gr', C1.gd], ['pl', C1.ce]);
export const ROOM = {
  rear: def(AR, ['mp', C2.maple, 1.5], ['pl', C2.c3]), wingA: cor, wingB: cor, backA: cor, mail: cor, backB: cor, west: def(A1, ['gr', C1.gd], ['pl', '#dcdbd5']), lobby: def(A1, ['gr', C1.gy], ['pl', C1.ci]), lib: cor,
  back2: def(A2, ['gr', C2.G], ['pl', C2.ce]), hall2: def(A2, ['gr', C2.G], ['pl', C2.ci]), roomA: def(A2, ['gr', C2.G], ['pl', C2.ci]), roomB: def(AC, ['vn', '#6e7070'], ['ti', '#e9e8e4']),
  top: def(A3, ['mp', C2.maple, 1.5], ['pl', C2.c3]),
};
export const LUM = { 0: 0.6, 1: 0.6, 2: 0.71 }, DAY = { 0: 0.3, 1: 0.3, 2: 0.4 };

// ---------- 작은 도구 ----------
// 보이는 면만 그리는 상자. f 앞(+z) b 뒤 r(+x) l(-x) t 위 d 밑. 길쭉하게 선 나무는 결을 세움
function bx(b, k, x0, x1, y0, y1, z0, z1, col, f = 'fblrt') {
  const s = b.uvs(k), v = k === 'wd' && y1 - y0 > 1.2 * Math.max(x1 - x0, z1 - z0), o = (x0 * 1.7 + z0 * 2.3) % 3, q = (a, c, d, e, u0, u1, w0, w1) => { const U = [[u0, w0], [u1, w0], [u1, w1], [u0, w1]].map(([i, j]) => (v ? [j / s + o, i / s + o] : [i / s + o, j / s])); b.quad(k, a, c, d, e, col, U); };
  if (f.includes('f')) q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], x0, x1, y0, y1); if (f.includes('b')) q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], -x1, -x0, y0, y1);
  if (f.includes('r')) q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], -z1, -z0, y0, y1); if (f.includes('l')) q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], z0, z1, y0, y1);
  if (f.includes('t')) q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], x0, x1, -z1, -z0); if (f.includes('d')) q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], x0, x1, z0, z1);
}
const fl = (b, k, x0, x1, y0, y1, z, col) => bx(b, k, x0, x1, y0, y1, z, z, col, 'f'); // 벽에 붙은 판 한 장
const fl2 = (b, x0, x1, y0, y1, z, col) => bx(b, 'wd', x0, x1, y0, y1, z, z, col, z > 0 ? 'f' : 'b'); // 앞이나 뒤를 보는 나무 판
const pan = (b, x0, x1, y0, y1, z, c0, c1) => { if (!K.LITE) fl(b, 'wd', x0, x1, y0, y1, z, c0); fl(b, 'wd', x0 + 0.022, x1 - 0.014, y0 + 0.016, y1 - 0.022, z + 0.006, c1); }; // 움푹한 나무 판
const hz = (b, x0, x1, z0, z1, col, y = 0.02) => b.hor('gr', x0, x1, z0, z1, y, col); // 바닥 띠
// 같은 그림은 큰 종이에 한 번만 그리고 다시 씀
let ART = { p: null, m: null };
function art(b, key, x, y, w, h, z, draw, ppm = 100) {
  if (ART.p !== b.B) ART = { p: b.B, m: {} }; let a = ART.m[key]; if (!a) { const W = Math.ceil(w * ppm), H = Math.ceil(h * ppm), A = b.B.atlasFor(W, H); a = ART.m[key] = [A.key, A.n, A.put(W, H, draw)]; }
  const [k, N, r] = a, u0 = r[0] / N, u1 = (r[0] + r[2]) / N, v0 = 1 - (r[1] + r[3]) / N, v1 = 1 - r[1] / N; b.quad(k, [x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], '#fff', [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
}
// 천장등: 흰 테와 빛나는 판만 (원본 ib.light보다 가벼움)
const lamp = (b, x, z, w, d, { y = b.H, k = 0.8, o = 0.02 } = {}) => { if (!K.LITE) b.hor('cm', x - w / 2 - 0.04, x + w / 2 + 0.04, z - d / 2 - 0.04, z + d / 2 + 0.04, y - o, '#e6e6e4', -1); b.hor('em', x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - o - 0.012, '#fffdf4', -1); b.lights.push([x, z, w, d, y, k]); };
const poly = (b, k, P, col, want) => { const [a, c, , d] = P, u = c.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]), n = (u[1] * w[2] - u[2] * w[1]) * want[0] + (u[2] * w[0] - u[0] * w[2]) * want[1] + (u[0] * w[1] - u[1] * w[0]) * want[2], s = b.uvs(k), Q = n < 0 ? [P[1], P[0], P[3], P[2]] : P; b.quad(k, ...Q, col, Q.map((p) => (Math.abs(want[1]) > 0.5 ? [p[0] / s, p[2] / s] : Math.abs(want[0]) > 0.5 ? [p[2] / s, p[1] / s] : [p[0] / s, p[1] / s]))); };

// ---------- 나무 기둥 ----------
// 층마다 다른 띠: [아래, 위, 불룩한 만큼, 색]
const LV = (S, H) => (S === 1 ? [[0, H, 0, C1.wd], [0, 0.17, 0.03, C1.sk], [0.78, 0.88, 0.02, C1.wl], [P1 + 0.02, P1 + 0.1, 0.027, C1.wl], [H - 0.2, H, 0.035, C1.wl]] : [[0, H, 0, C2.T], [0, 0.14, 0.03, C2.B], [0.82, 0.94, 0.025, C2.T], [H - 0.56, H - 0.46, 0.035, C2.B], [H - 0.2, H, 0.03, C2.T]]);
function ring(b, P, y0, y1, col, H, close) { // P: 돌아가는 꼭짓점 [x, z] (위에서 보아 시계 반대)
  const n = P.length; let u = 0; for (let i = 0; i < (close ? n : n - 1); i++) { const p = P[i], q = P[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.2; b.quad('wd', [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], col, [[y0 / 1.2, u], [y0 / 1.2, u + l], [y1 / 1.2, u + l], [y1 / 1.2, u]]); u += l + 0.21; }
  const cap = (y, up) => { for (let i = 0; 2 * i + 2 < n - 1 || i < (n - 2) / 2; i++) { const a = P[i], c = P[i + 1], d = P[n - 2 - i], e = P[n - 1 - i], Q = [a, c, d, e].map(([x, z]) => [x, y, z]); b.quad('wd', ...(up ? Q : [Q[3], Q[2], Q[1], Q[0]]), col); } };
  if (K.LITE) return; if (y1 < 1.7) cap(y1, true); if (y0 > 1.7) cap(y0, false); // 눈에 보이는 쪽만
}
// 벽에 붙은 모깎은 기둥 (벽에서 12cm)
function pil(b, x, z, r, { w = 0.4, H = 3.3, S = 1, back = 0, lo = K.LITE } = {}) {
  b.at(x, 0, z, r, (b) => { const lv = LV(S, H); if (back) lv[0][1] = 3.3; /* 창가 기둥은 천장까지 (뒤의 흰 벽 기둥을 덮음) */ if (K.LITE) { for (const [y0, y1, g, col] of [lv[0], lv[2]]) { const h = w / 2 + g, d = 0.085 + g, c = back ? 0 : 0.06; ring(b, [[-h, -back], [-h + c, d], [h - c, d], [h, -back]], y0, y1, col, H, false); } return; } for (const [y0, y1, g, col] of lo ? [lv[0], lv[2], lv[4]] : lv) { const h = w / 2 + g, d = 0.085 + g, c = 0.075; ring(b, [[-h, -back], [-h, d - c], [-h + c, d], [h - c, d], [h, d - c], [h, -back]], y0, y1, col, H, false); } });
}
// 벽 끝 · 모서리의 모깎은 기둥. side: 벽 속에 묻혀 안 보이는 모서리 [x쪽, z쪽] → 그 세 면은 빼고 나머지 다섯 면만 (속이 비치거나 벽 뒤로 나오지 않게)
function post(b, x, z, { w = 0.44, H = 3.3, S = 1, ch = w * 0.24, side } = {}) {
  const lv = LV(S, H); for (const [y0, y1, g, col] of K.LITE ? [lv[0], lv[2]] : lv) { const h = w / 2 + g - 0.02, k = h - ch, P = [[-k, h], [k, h], [h, k], [h, -k], [k, -h], [-k, -h], [-h, -k], [-h, k]].map(([p, q]) => [x + p, z + q]), m = side ? (side[0] > 0 ? (side[1] > 0 ? 1 : 3) : side[1] > 0 ? 7 : 5) : 0; ring(b, side ? [2, 3, 4, 5, 6, 7].map((i) => P[(m + i) % 8]) : P, y0, y1, col, H, !side); }
}

// ---------- 계단 · 난간 ----------
const wood = (y) => y < 3; // 1층 계단은 나무 손잡이, 2 → 3층은 크림색 쇠 손잡이
export const STAIR = {
  mat: 'tz', col: '#c6c8c3', nose: '#55443a', riser: '#b6b8b2', side: C1.wd, top: C1.wl, edge: '#a76b3f', get wall() { return K.LITE ? wsl : ws; },
  rail(ib, p, q) {
    const n = K.LITE ? 1 : 2, at = (t, y) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t) + y, lerp(p[2], q[2], t)];
    if (wood(p[1])) { ib.sweep('wd', [at(0, 0.98), at(1, 0.98)], 0.075, 0.06, C1.hr); ib.sweep('wd', [at(0, 0.12), at(1, 0.12)], 0.05, 0.05, C1.wl); for (let i = 0; i <= n * 2; i++) { const a = at(i / (n * 2), 0), t = i === 0 ? 0.05 : 0.022; bx(ib, 'wd', a[0] - t, a[0] + t, a[1] - (i ? 0 : 0.3), a[1] + (i ? 0.96 : 1.04), a[2] - t, a[2] + t, i ? C1.wl : C1.wd, i ? 'fblr' : 'fblrt'); } return; }
    const c = '#ddd6c0'; ib.sweep('cm', [at(0, 0.98), at(1, 0.98)], 0.055, 0.045, c); ib.sweep('cm', [at(0, 0.48), at(1, 0.48)], 0.03, 0.03, c); const m = Math.max(2, Math.round(Math.abs(q[0] - p[0] + q[2] - p[2]) / (K.LITE ? 1.6 : 0.9))); for (let i = 0; i <= m; i++) { const a = at(i / m, 0); bx(ib, 'cm', a[0] - 0.02, a[0] + 0.02, a[1] - 0.28, a[1] + 0.96, a[2] - 0.02, a[2] + 0.02, c, 'fblr'); }
  },
};
const line = (ib, p, q, f) => { const x = p[0] !== q[0]; ib.at((p[0] + q[0]) / 2, p[1], (p[2] + q[2]) / 2, x ? 0 : L, (b) => f(b, Math.hypot(q[0] - p[0], q[2] - p[2]))); };
// 살 난간: 2층은 나무 손잡이와 나무 살, 3층은 원본의 쇠 난간
export function rail(ib, p, q, h) {
  line(ib, p, q, (b, len) => {
    const a = len / 2;
    if (p[1] > 7) { const c = '#c9ccc6'; bx(b, 'cm', -a, a, h - 0.05, h, -0.028, 0.028, c, 'fbtd'); for (const y of [0.5]) bx(b, 'cm', -a, a, y - 0.015, y + 0.015, -0.015, 0.015, c, 'fbtd'); const n = Math.max(1, Math.round(len / (K.LITE ? 1.6 : 0.85))); for (let i = 0; i <= n; i++) { const u = lerp(-a + 0.025, a - 0.025, i / n); bx(b, 'cm', u - 0.022, u + 0.022, 0, h - 0.04, -0.022, 0.022, c, 'fblr'); } return; }
    bx(b, 'wd', -a, a, h - 0.06, h, -0.05, 0.05, C2.T, 'fbtdlr'); bx(b, 'wd', -a, a, 0.06, 0.14, -0.03, 0.03, C2.B, 'fbtd'); const n = Math.max(1, Math.round(len / (K.LITE ? 0.75 : 0.3))); for (let i = 0; i <= n; i++) { const e = i === 0 || i === n, t = e ? 0.04 : 0.018, u = lerp(-a + 0.04, a - 0.04, i / n); bx(b, 'wd', u - t, u + t, e ? 0 : 0.14, h - 0.06, -t, t, e ? C2.D : C2.T, K.LITE && !e ? 'fb' : 'fblr'); }
  });
}
// 속이 찬 나무 난간벽: 움푹한 판 + 윗단. 원본에서 로비 위 구멍을 덮은 청록 천은, 게임에선 뚫려 있어야 해서 구멍 안쪽 면에 두름
export function para(ib, p, q, h, t) {
  const mx = (p[0] + q[0]) / 2 - 24, mz = (p[2] + q[2]) / 2, void1 = p[1] > 3 && p[1] < 4 && Math.abs(mx) < 2.3 && mz > 2.8 && mz < 4.9, alongX = p[0] !== q[0], inn = (s) => (alongX ? (s ? -1 : 1) * (3.92 - mz) : (s ? -1 : 1) * -mx) > 0; // 구멍 쪽을 보는 면인가
  line(ib, p, q, (b, len) => {
    const a = len / 2, T = t / 2; bx(b, 'wd', -a, a, 0, h - 0.05, -T, T, C2.D, 'fblr'); bx(b, 'wd', -a - 0.02, a + 0.02, h - 0.05, h + 0.03, -T - 0.035, T + 0.035, C2.T, 'fbtdlr');
    for (const s of [0, PI]) b.at(0, 0, 0, s, (b) => { if (void1 && inn(s)) { fl(b, 'ct', -a, a, 0, h - 0.05, T + 0.012, '#3fb3a0'); return; } bx(b, 'wd', -a, a, 0, 0.13, T, T + 0.02, C2.B, 'ft'); if (!K.LITE) bx(b, 'wd', -a, a, h - 0.16, h - 0.05, T, T + 0.02, C2.T, 'fd'); const n = Math.max(1, Math.round(len / 1.05)), w = len / n; for (let i = 0; i < n; i++) pan(b, -a + i * w + 0.07, -a + i * w + w - 0.07, 0.2, h - 0.22, T + 0.007, C2.L, C2.N); });
  });
}
// 방 사이 뚫린 곳: 나무 문틀 (가운데는 비워 둠)
export function opening(ib, kind, len, y0, y1, { k = 0, a, b } = {}) {
  const c = k ? C2.T : C1.wl, d = 0.14, h = len / 2;
  if (K.LITE) { for (const s of [-1, 1]) bx(ib, 'wd', s > 0 ? h - 0.09 : -h - 0.07, s > 0 ? h + 0.07 : -h + 0.09, y0, y1 + 0.1, -d, d, c, s > 0 ? 'fbl' : 'fbr'); bx(ib, 'wd', -h, h, y1 - 0.08, y1 + 0.1, -d + 0.006, d - 0.006, c, 'fbd'); if (kind === 'win') for (const s of [-1, 1]) fl2(ib, -h - 0.07, h + 0.07, y0 - 0.21, y0, s * d, c); return; }
  for (const s of [-1, 1]) { const x = s * (h - 0.045); bx(ib, 'wd', x - 0.045, x + 0.045, y0, y1 - 0.08, -d, d, c, s > 0 ? 'fbl' : 'fbr'); bx(ib, 'wd', s > 0 ? h : -h - 0.07, s > 0 ? h + 0.07 : -h, y0, y1 + 0.1, 0.1, d, c, s > 0 ? 'fr' : 'fl'); bx(ib, 'wd', s > 0 ? h : -h - 0.07, s > 0 ? h + 0.07 : -h, y0, y1 + 0.1, -d, -0.1, c, s > 0 ? 'br' : 'bl'); }
  bx(ib, 'wd', -h, h, y1 - 0.08, y1 + 0.1, -d, d, c, 'fbtd'); if (kind === 'win') for (const s of [-1, 1]) bx(ib, 'wd', -h - 0.07, h + 0.07, y0 - 0.21, y0 - 0.008, s > 0 ? 0.1 : -d, s > 0 ? d : -0.1, c, s > 0 ? 'ft' : 'bt');
}

// ---------- 벽에 붙는 것 ----------
const lines = (n, bg = '#eef1f3') => (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(40,48,60,.7)'; g.fillRect(W * 0.36, H * 0.07, W * 0.28, H * 0.06); g.fillStyle = 'rgba(50,56,66,.5)'; for (let i = 0; i < n; i++) { let u = 0.1; while (u < 0.86) { const w = rr(0.03, 0.1); g.fillRect(W * u, H * (0.22 + i * 0.7 / n), W * w, H * 0.3 / n); u += w + 0.02; } } };
const paperT = (col) => (g, W, H) => { g.fillStyle = col; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(40,44,60,.75)'; g.fillRect(W * 0.15, H * 0.08, W * 0.7, H * 0.07); g.fillStyle = 'rgba(60,60,70,.4)'; for (let i = 0; i < 9; i++) g.fillRect(W * 0.1, H * (0.22 + i * 0.075), W * rr(0.4, 0.8), H * 0.025); };
const PCOL = ['#fdfdfb', '#fbf3c9', '#dcebf7', '#f7dfe4'];
const paper = (b, x, y, z = 0.03, i = 0, w = 0.21, h = 0.3) => art(b, 'pp' + (i % 4), x, y, w, h, z, paperT(PCOL[i % 4]), 110);
const PST = [['#231a2b', '#3b2a3c', '#c9812e'], ['#e68fae', '#f3dfe6', '#e0567f'], ['#dfe6ef', '#eef1f5', '#3b62a8'], ['#2b4d9a', '#6f93cf', '#ffffff'], ['#b9c7e6', '#d9703f', '#4a3f7a'], ['#e8a640', '#f2dfae', '#d9622e']];
const poster = (b, x, y, i = 0, w = 0.4, h = 0.58, z = 0.03) => { const c = PST[i % 6]; art(b, 'ps' + (i % 6), x, y, w, h, z, (g, W, H) => { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, c[0]); q.addColorStop(1, c[1]); g.fillStyle = q; g.fillRect(0, 0, W, H); g.fillStyle = c[2]; g.beginPath(); g.arc(W * rr(0.3, 0.7), H * rr(0.35, 0.6), W * rr(0.15, 0.3), 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(W * 0.1, H * 0.08, W * 0.8, H * 0.07); g.fillRect(W * 0.1, H * 0.82, W * 0.5, H * 0.04); }, 120); };
// 닫힌 문 (원본 c1Door · 2층 크림 문). x = 가운데
function door(b, x, { w = 0.96, col = C1.dr, S = 1, win = 1, vent = 0, sign = '', pad = 0, notes = 0 } = {}) {
  b.at(x, 0, 0, 0, (b) => {
    const a = w / 2, c = S === 1 ? C1.wl : C2.T; if (K.LITE) { fl(b, 'wd', -a - 0.09, a + 0.09, 0, 2.21, 0.034, c); fl(b, 'gp', -a, a, 0.02, 2.11, 0.041, col); if (win) fl(b, 'gp', -0.12, 0.12, 1.42, 1.77, 0.048, '#232b2c'); fl(b, 'st', a - 0.2, a - 0.06, 0.91, 0.945, 0.048, '#6f7476'); if (vent) fl(b, 'cm', -a + 0.08, a - 0.08, 0.28, 1.18, 0.048, '#8b9093'); if (!sign) return; } else for (const s of [-1, 1]) bx(b, 'wd', s > 0 ? a : -a - 0.09, s > 0 ? a + 0.09 : -a, 0, 2.2, 0, 0.055, c, 'flr'); if (!K.LITE) {
    bx(b, 'wd', -a - 0.09, a + 0.09, 2.11, 2.21, 0, 0.055, c, 'ftd'); fl(b, 'gp', -a, a, 0.01, 2.11, 0.034, col); fl(b, 'cm', -a, a, 0, 0.025, 0.04, '#33302b');
    if (win) { fl(b, 'st', -0.14, 0.14, 1.4, 1.79, 0.041, '#8b8a84'); fl(b, 'gp', -0.11, 0.11, 1.43, 1.76, 0.048, '#232b2c'); } if (vent) art(b, 'vent', -a + 0.08, 0.28, w - 0.16, 0.9, 0.042, (g, W, H) => { g.fillStyle = col; g.fillRect(0, 0, W, H); g.fillStyle = '#7d8184'; for (let j = 0; j < 18; j++) g.fillRect(0, H * j / 18, W, H * 0.024); }, 70);
    fl(b, 'cm', -0.07, 0.07, 1.89, 1.95, 0.041, '#4a443a'); if (pad) bx(b, 'gp', a - 0.14, a - 0.07, 0.95, 1.2, 0.034, 0.06, '#17191b', 'flrt'); bx(b, 'st', a - 0.2, a - 0.06, 0.915, 0.94, 0.075, 0.095, '#c4c7c8', 'ftd'); bx(b, 'st', a - 0.11, a - 0.06, 0.9, 0.955, 0.034, 0.08, '#c4c7c8', 'flt');
    }
    if (sign) art(b, 'sg' + sign, -0.22, 2.24, 0.44, 0.15, 0.06, (g, W, H) => { g.fillStyle = '#efeee9'; g.fillRect(0, 0, W, H); if (sign === 1) { g.fillStyle = 'rgba(50,56,70,.6)'; for (let i = 0; i < 4; i++) g.fillRect(W * (0.2 + i * 0.16), H * 0.32, W * 0.11, H * 0.36); return; } g.fillStyle = '#20252b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${H * 0.6}px ${K.FONT}`; g.fillText(sign, W / 2, H * 0.54); }, 160); for (let i = 0; i < notes; i++) paper(b, -a + 0.14 + (i % 3) * 0.23, 1.02 + (i > 2 ? 0.3 : 0) + (i % 2) * 0.05, 0.05, i, 0.17, 0.22);
  });
}
// 어두운 방 쪽 창 (검은 틀 + 나무 테)
function dark(b, x, w, y0, y1, { mull = 1, col = '#1b2322', S = 2, z = 0.03 } = {}) {
  b.at(x, 0, 0, 0, (b) => { const a = w / 2, c = S === 1 ? C1.wl : C2.T, k = 0.08, k0 = S === 1 ? 0.13 : k, k1 = S === 1 ? 0.11 : k; if (K.LITE) { fl(b, 'wd', -a - k, a + k, y0 - k0, y1 + k1, z, c); fl(b, 'cm', -a, a, y0, y1, z + 0.007, '#1d2021'); for (let i = 0; i <= mull; i++) fl(b, 'gp', lerp(-a, a, i / (mull + 1)) + 0.03, lerp(-a, a, (i + 1) / (mull + 1)) - 0.03, y0 + 0.045, y1 - 0.045, z + 0.014, col); return; } fl(b, 'gp', -a, a, y0, y1, z, col); const m = '#1d2021', B = (p, q, r, s) => bx(b, 'cm', p, q, r, s, z, z + 0.028, m, K.LITE ? 'f' : 'flrtd'); B(-a, a, y0, y0 + 0.045); B(-a, a, y1 - 0.045, y1); for (let i = 0; i <= mull + 1; i++) { const u = lerp(-a + 0.022, a - 0.022, i / (mull + 1)); B(u - 0.022, u + 0.022, y0 + 0.045, y1 - 0.045); }
    bx(b, 'wd', -a - k, a + k, y0 - k0, y0, 0, 0.065, c, 'ftlrd'); bx(b, 'wd', -a - k, a + k, y1, y1 + k1, 0, 0.06, c, 'fdlrt'); for (const s of [-1, 1]) bx(b, 'wd', s > 0 ? a : -a - k, s > 0 ? a + k : -a, y0, y1, 0, 0.06, c, 'flr'); });
}
const tv = (b, x, y, w, h) => { bx(b, 'cm', x - w / 2, x + w / 2, y, y + h, 0.02, 0.075, '#16181a', 'flrtd'); fl(b, 'gp', x - w / 2 + 0.02, x + w / 2 - 0.02, y + 0.03, y + h - 0.02, 0.081, '#23282c'); };
const board = (b, x, y, w, h, key, n, ppm = 80) => { bx(b, 'gp', x, x + w, y, y + h, 0.012, 0.04, '#f2f4f4', 'flrtd'); art(b, key, x + 0.04, y + 0.04, w - 0.08, h - 0.08, 0.046, lines(n), ppm); };
// 벽에 건 소화기 · 소화전 · 화재 종
const ext = (b, x, y = 0.35) => { b.cyl('cm', x, 0.062, y, y + 0.38, 0.052, 0.052, '#c5202a', K.LITE ? 6 : 9); if (!K.LITE) b.cyl('cm', x, 0.062, y + 0.38, y + 0.46, 0.04, 0.02, '#a81820', 6); bx(b, 'cm', x - 0.045, x + 0.045, y + 0.46, y + 0.49, 0.04, 0.11, '#222222'); };
const bell = (b, x) => { bx(b, 'st', x - 0.14, x + 0.14, 1.35, 2.12, 0, 0.03, '#8f8a88', 'flrtd'); b.at(x, 1.97, 0.031, 0, (b) => { b.box('em', -0.035, 0.035, -0.035, 0.035, 0, 0.02, '#ff2a20'); }); if (!K.LITE) b.disc('cm', x, 1.52, 0.037, 0.075, '#c01722'); };
const fire = (b, x) => { bx(b, 'st', x - 0.36, x + 0.36, 0.55, 1.8, 0, 0.05, '#a9acab', 'flrtd'); fl(b, 'cm', x - 0.32, x + 0.32, 0.6, 1.32, 0.056, '#b9bcba'); art(b, 'fire', x - 0.2, 0.92, 0.4, 0.13, 0.064, (g, W, H) => { g.fillStyle = '#b9bcba'; g.fillRect(0, 0, W, H); g.fillStyle = '#aa1111'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${H * 0.6}px ${K.FONT}`; g.fillText('소 화 전', W / 2, H * 0.54); }, 160); b.box('em', x - 0.04, x + 0.04, 1.56, 1.62, 0.05, 0.08, '#ff2a20'); };
const exit = (b, x, y, z, r) => b.at(x, y, z, r, (b) => { bx(b, 'em', -0.21, 0.21, 0, 0.17, -0.03, 0.03, '#0a8f4e', K.LITE ? 'fb' : 'fblrd'); for (const s of [0, PI]) b.at(0, 0, 0, s, (b) => { fl(b, 'em', -0.13, -0.04, 0.05, 0.12, 0.037, '#e9fff2'); if (!K.LITE) fl(b, 'em', 0, 0.15, 0.06, 0.11, 0.037, '#e9fff2'); }); }); // 비상구 등
// 책이 꽂힌 책장 면: 앞 +z, 그림 속 책 + 진짜 선반
const spines = (n) => (g, W, H) => { g.fillStyle = '#33241a'; g.fillRect(0, 0, W, H); const r = H / n; for (let j = 0; j < n; j++) { let u = W * 0.01; const base = (j + 1) * r; while (u < W * 0.985) { if (rnd() < 0.05) { u += rr(0.02, 0.05) * W; continue; } const w = rr(0.011, 0.024) * W, h = r * rr(0.6, 0.84); g.fillStyle = ['#7a2f2a', '#2f4d7a', '#3f6b4a', '#d9d2bd', '#b98a2e', '#444444', '#e6e6e2', '#5a3f6e', '#8d5b3a'][rnd() * 9 | 0]; g.fillRect(u, base - h, w, h); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(u + w * 0.2, base - h * 0.8, w * 0.6, h * 0.12); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(u + w - 1, base - h, 1, h); u += w + 0.6; } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, j * r, W, r * 0.12); } };
function books(b, w, h, z0, d, { n = 5, col = '#b58a54', v = 0, ends = 'lr' } = {}) { // 가운데 x 0, 뒤 z0, 깊이 d
  const a = w / 2, z1 = z0 + d; art(b, 'bk' + v, -a, 0.06, w, h - 0.1, z0 + (K.LITE ? d - 0.012 : d * 0.35), spines(n), 84);
  for (const s of [-1, 1]) bx(b, 'wd', s > 0 ? a - 0.03 : -a, s > 0 ? a : -a + 0.03, 0, h, z0, z1, col, 'f' + (K.LITE ? '' : s > 0 ? 'l' : 'r') + (ends.includes(s > 0 ? 'r' : 'l') ? (s > 0 ? 'r' : 'l') : '')); if (w > 1.5) bx(b, 'wd', -0.02, 0.02, 0.06, h - 0.04, z0, z1 - 0.004, col, K.LITE ? 'f' : 'flr');
  for (let j = K.LITE ? n : 0; j <= n; j++) { const y = j === n ? h - 0.04 : 0.06 + (h - 0.1) * j / n - 0.03; bx(b, 'wd', -a + 0.03, a - 0.03, y, y + 0.035, z0, z1 - 0.002, col, K.LITE ? 'f' : j === n ? 'fd' : 'ft'); } bx(b, 'wd', -a, a, h - 0.005, h, z0, z1, col, 't');
}
// 바깥 창 · 문 위 유리띠를 원본처럼 나무 윗단으로 덮음 (교실은 블라인드)
// 끝이 비면 비스듬히 볼 때 바깥이 새어 보임 → 보통은 옆면까지 그리고, LITE는 벽과 같은 면에 맞춰 틈을 없앰
function lintel(b, k, H) {
  for (const [x, z, nx, nz, len, hh] of b.wins) {
    if (Math.abs(nx) + Math.abs(nz) < 0.5) continue; const y0 = hh > (k === 'rear' ? 4.5 : 3) ? 2.6 : 2.8, a = len / 2 + 0.001, cls = k === 1 && x > 4.9;
    b.at(x + nx * 0.13, 0, z + nz * 0.13, Math.atan2(nx, nz), (b) => {
      if (cls) { bx(b, 'pl', -a, a, y0 + 0.1, H, -0.07, 0, '#eceae6', 'fd'); art(b, 'blind', -a + 0.02, y0 - 0.32, len - 0.04, 0.8, 0.03, (g, W, h) => { for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#d2d0ca' : '#ebe9e4'; g.fillRect(0, h * i / 10, W, h / 10); g.fillStyle = 'rgba(90,90,86,.5)'; g.fillRect(0, h * i / 10, W, 1.5); } }, 34); if (K.LITE) return; bx(b, 'cm', -a + 0.02, a - 0.02, y0 - 0.35, y0 - 0.32, 0, 0.05, '#c4c2bc', 'ftd'); bx(b, 'cm', -a + 0.02, a - 0.02, y0 + 0.48, y0 + 0.5, 0, 0.05, '#c4c2bc', 'fd'); return; }
      const [w, l, d] = k === 0 ? [C1.wd, C1.wl, '#4f2f1a'] : [k === 'rear' ? C2.W : C2.D, C2.T, C2.L]; if (K.LITE) { fl(b, k === 'rear' ? 'pl' : 'wd', -a, a, y0 + 0.1, H, 0, w); bx(b, 'wd', -a, a, y0, y0 + 0.1, -0.08, 0, l, 'fd'); if (k === 'rear') dark(b, 0, Math.min(len - 0.3, 1.5), 3.25, 4.25, { mull: 0, col: '#3a4a4c' }); return; } bx(b, k === 'rear' ? 'pl' : 'wd', -a, a, y0 + 0.02, H, -0.08, 0.008, w, 'fdlr'); bx(b, 'wd', -a, a, y0, y0 + 0.09, -0.08, 0.04, l, 'fdt');
      if (k === 'rear') { dark(b, 0, Math.min(len - 0.3, 1.5), 3.25, 4.25, { mull: 1, S: 2, z: 0.03, col: '#3a4a4c' }); bx(b, 'wd', -a, a, 4.6, H, 0, 0.02, C2.BR, 'f'); } else { bx(b, 'wd', -a, a, H - 0.1, H, 0, 0.04, l, 'fd'); for (let y = y0 + 0.2; y < H - 0.14; y += 0.16) fl(b, 'cm', -a, a, y, y + 0.014, 0.014, d); }
    });
  }
}

// ---------- 우물천장 ----------
// 살(x · z로 놓인 보)만 그림. 속은 방 천장 색. hole: 비워 둘 네모
function coffer(b, x0, x1, z0, z1, y, H, s, bw, col, hole = []) {
  const nx = Math.max(1, Math.round((x1 - x0) / s)), nz = Math.max(1, Math.round((z1 - z0) / s)), dx = (x1 - x0) / nx, dz = (z1 - z0) / nz, w = bw / 2;
  const run = (a, c, at, ax) => { let P = [[a, c]]; for (const h of hole) { const [h0, h1, g0, g1] = ax ? [h[0], h[1], h[2], h[3]] : [h[2], h[3], h[0], h[1]]; if (at <= h0 + 0.01 || at >= h1 - 0.01) continue; P = P.flatMap(([p, q]) => (g1 <= p || g0 >= q ? [[p, q]] : [[p, Math.min(q, g0)], [Math.max(p, g1), q]].filter(([m, n]) => n - m > 0.02))); } return P; };
  const beam = (ax, at, a, c, o = 0) => (ax ? bx(b, 'pl', at - w, at + w, y + o, H, a, c, col, 'lrd') : bx(b, 'pl', a, c, y + o, H, at - w, at + w, col, 'fbd'));
  for (let i = 0; i <= nx; i++) for (const [a, c] of run(z0, z1, x0 + i * dx, true)) beam(true, x0 + i * dx, a, c); for (let j = 0; j <= nz; j++) for (const [a, c] of run(x0, x1, z0 + j * dz, false)) beam(false, z0 + j * dz, a, c, 0.004);
  for (const [a, c, d, e] of hole) { for (const x of [a, c]) if (x > x0 + 0.05 && x < x1 - 0.05) beam(true, x + (x === a ? -w : w), Math.max(z0, d - bw), Math.min(z1, e + bw), 0.008); for (const z of [d, e]) if (z > z0 + 0.05 && z < z1 - 0.05) beam(false, z + (z === d ? -w : w), a - bw, c + bw, 0.012); }
  return [dx, dz];
}

// ---------- 가구 ----------
// 밝은 나무 의자 + 초록 방석 (원본 c1Ch)
function chair1(b, x, z, r) {
  b.at(x, 0, z, r, (b) => { const w = '#d2ab6c'; if (K.LITE) { for (const s of [-1, 1]) { bx(b, 'wd', s * 0.2 - 0.018, s * 0.2 + 0.018, 0, 0.42, 0.17, 0.2, w, s > 0 ? 'fr' : 'fl'); bx(b, 'wd', s * 0.2 - 0.018, s * 0.2 + 0.018, 0, 0.66, -0.23, -0.2, w, s > 0 ? 'br' : 'bl'); } bx(b, 'gp', -0.215, 0.215, 0.38, 0.46, -0.2, 0.21, '#3d4a30', 'fblrt'); bx(b, 'wd', -0.24, 0.24, 0.62, 0.79, -0.24, -0.215, w, 'fb'); return; }
    for (const s of [-1, 1]) { b.sweep('wd', [[s * 0.2, 0.44, 0.19], [s * 0.22, 0, 0.22]], 0.035, 0.035, w); b.sweep('wd', [[s * 0.19, 0.78, -0.23], [s * 0.19, 0.44, -0.18], [s * 0.21, 0, -0.24]], 0.035, 0.035, w); } bx(b, 'wd', -0.21, 0.21, 0.4, 0.43, -0.2, 0.2, w, 'fblr'); bx(b, 'gp', -0.215, 0.215, 0.43, 0.475, -0.19, 0.215, '#3d4a30');
    for (const [p, q, zp, zq] of [[-0.25, -0.1, -0.17, -0.25], [-0.1, 0.1, -0.25, -0.25], [0.1, 0.25, -0.25, -0.17]]) { b.quad('wd', [p, 0.62, zp], [q, 0.62, zq], [q, 0.79, zq - 0.01], [p, 0.79, zp - 0.01], w); b.quad('wd', [q, 0.62, zq - 0.025], [p, 0.62, zp - 0.025], [p, 0.79, zp - 0.035], [q, 0.79, zq - 0.035], w); b.quad('wd', [p, 0.79, zp - 0.01], [q, 0.79, zq - 0.01], [q, 0.79, zq - 0.035], [p, 0.79, zp - 0.035], w); } });
}
function table1(b, w, d, h) { bx(b, 'wd', -w / 2, w / 2, h - 0.03, h, -d / 2, d / 2, '#dcb67c', 'fblrtd'); for (const s of w > 1 ? [-0.28, 0.28] : [0]) { b.cyl('cm', s, 0, 0.03, h - 0.03, 0.035, 0.035, '#1b1c1e', K.LITE ? 5 : 6); b.cyl('cm', s, 0, 0, 0.03, 0.24, 0.2, '#1b1c1e', K.LITE ? 7 : 10); } if (!K.LITE) bx(b, 'cm', -0.004, 0.004, h, h + 0.001, -d / 2, d / 2, '#8a6a3c', 't'); }
// 회색 통의자 줄 (원본 c1Seat). 앞 +z, 가운데 원점
function seats(b, n, { p = 0.5, top = 0.8, d = 0.52, plinth = 1 } = {}) {
  const W = n * p, col = '#6f7a77', dk = '#59625f', zb = -d / 2; for (let i = 0; i < n; i++) { const c = -W / 2 + p / 2 + i * p, a = p / 2 - 0.012;
    if (K.LITE) { const e = (i ? '' : 'l') + (i < n - 1 ? '' : 'r'); bx(b, 'gp', c - a, c + a, 0.37, 0.45, zb + 0.06, d / 2, col, 'ft' + e); bx(b, 'gp', c - a, c + a, 0.4, top, zb, zb + 0.07, col, 'fbt' + e); continue; }
    const bz = (q, v) => zb + 0.14 - v * 0.1 + q * q * 0.035, hw = (v) => a * Math.sqrt(1 - Math.pow(Math.max(0, (v - 0.5) / 0.5), 2.4) * 0.8);
    b.grid('gp', 2, 2, (u, v) => { const q = 2 * u - 1; return [c + q * a, 0.445 + q * q * 0.018 - Math.pow(v, 5) * 0.035 - 0.012 * Math.sin(v * 3), lerp(zb + 0.1, d / 2, v)]; }, (u, v) => [u, v], col, true); bx(b, 'gp', c - a + 0.01, c + a - 0.01, 0.35, 0.43, zb + 0.08, d / 2 - 0.02, dk, 'flr');
    for (const [o, f, cc] of [[0, false, col], [0.05, true, dk]]) b.grid('gp', 2, 4, (u, v) => { const q = 2 * u - 1; return [c + q * hw(v), 0.43 + v * (top - 0.43), bz(q, v) - o]; }, (u, v) => [u, v], cc, f);
    b.grid('gp', 6, 1, (u, v) => { const y = u < 0.3 ? u / 0.3 * 0.8 : u > 0.7 ? (1 - u) / 0.3 * 0.8 : 0.8 + 0.2 * Math.sin((u - 0.3) / 0.4 * PI), q = u < 0.3 ? -1 : u > 0.7 ? 1 : (u - 0.5) / 0.2; return [c + q * hw(y), 0.43 + y * (top - 0.43), bz(q, y) - 0.05 * v]; }, (u, v) => [u, v], '#646e6b', true); }
  if (plinth) { bx(b, 'st', -W / 2 + 0.06, W / 2 - 0.06, 0.05, 0.36, zb + 0.1, d / 2 - 0.1, '#8d9091', 'fblr'); bx(b, 'cm', -W / 2 + 0.1, W / 2 - 0.1, 0, 0.05, zb + 0.13, d / 2 - 0.13, '#4c5152', 'fblr'); }
}
// 뚜껑 달린 분리수거통 (원본 c1Bin)
function bin(b, x, z, r, i, k) { // k: 키 (부딪히는 상자 높이에 맞춤)
  b.at(x, 0, z, r, (b) => { const c = i % 2 ? '#0f4a4e' : '#12525a', f = (y0, y1, a, e, col) => { const d0 = a * 0.85, d1 = e * 0.85; for (let j = 0; j < 4; j++) b.at(0, 0, 0, j * L, (b) => { const [w0, w1, z0, z1] = j % 2 ? [d0, d1, a, e] : [a, e, d0, d1]; b.quad('gp', [-w0, y0 * k, z0], [w0, y0 * k, z0], [w1, y1 * k, z1], [-w1, y1 * k, z1], col); }); };
    f(0, 0.54, 0.17, 0.21, c); if (!K.LITE) f(0.48, 0.55, 0.225, 0.225, '#1d3f74'); if (!K.LITE) f(0.54, 0.61, 0.23, 0.23, '#eceeee'); f(K.LITE ? 0.54 : 0.61, 0.82, 0.23, 0.13, '#eceeee'); b.hor('gp', -0.13, 0.13, -0.11, 0.11, 0.82 * k, '#eceeee'); b.quad('gp', [-0.12, 0.635 * k, 0.196], [0.12, 0.635 * k, 0.196], [0.08, 0.79 * k, 0.129], [-0.08, 0.79 * k, 0.129], '#12494c'); if (!K.LITE) fl(b, 'cm', -0.09, 0.09, 0.38 * k, 0.44 * k, 0.187, '#5a4f96'); });
}
// 검은 바퀴 의자 (3층, 원본 c2Ch)
function chair3(b, x, z, r) {
  b.at(x, 0, z, r, (b) => { const k = '#1e2124', g = '#8d9093', w = 0.22; bx(b, 'gp', -w, w, 0.42, 0.47, -0.2, 0.21, '#262b31', 'fblrtd'); b.quad('gp', [-w, 0.52, -0.2], [w, 0.52, -0.2], [w * 0.9, 0.88, -0.27], [-w * 0.9, 0.88, -0.27], k); b.quad('gp', [w, 0.52, -0.22], [-w, 0.52, -0.22], [-w * 0.9, 0.88, -0.29], [w * 0.9, 0.88, -0.29], k);
    for (const s of [-1, 1]) if (K.LITE) bx(b, 'cm', s * 0.22 - 0.012, s * 0.22 + 0.012, 0, 0.6, -0.2, 0.2, g, s > 0 ? 'r' : 'l'); else { b.sweep('cm', [[s * 0.22, 0.84, -0.26], [s * 0.22, 0.45, -0.18], [s * 0.23, 0.05, 0.22]], 0.022, 0.02, g); b.sweep('cm', [[s * 0.22, 0.44, 0.16], [s * 0.23, 0.05, -0.22]], 0.022, 0.02, g); for (const q of [-0.22, 0.22]) bx(b, 'cm', s * 0.23 - 0.02, s * 0.23 + 0.02, 0, 0.05, q - 0.025, q + 0.025, '#111111', s > 0 ? 'fr' : 'fl'); } });
}
// 자주색 합판 의자 (2층 · 교실)
function chair2(b, x, z, r, col) {
  b.at(x, 0, z, r, (b) => { const g = '#a4964e'; bx(b, 'gp', -0.2, 0.2, 0.37, 0.4, -0.18, 0.2, col, K.LITE ? 'ft' : 'flrt'); b.quad('gp', [-0.2, 0.4, -0.18], [0.2, 0.4, -0.18], [0.19, 0.78, -0.25], [-0.19, 0.78, -0.25], col); b.quad('gp', [0.2, 0.39, -0.2], [-0.2, 0.39, -0.2], [-0.19, 0.78, -0.27], [0.19, 0.78, -0.27], col); b.quad('gp', [-0.19, 0.78, -0.25], [0.19, 0.78, -0.25], [0.19, 0.78, -0.27], [-0.19, 0.78, -0.27], col);
    if (K.LITE) { for (const s of [-1, 1]) { bx(b, 'cm', s * 0.18 - 0.014, s * 0.18 + 0.014, 0, 0.37, 0.16, 0.19, g, 'fb'); bx(b, 'cm', s * 0.18, s * 0.18, 0, 0.03, -0.2, 0.17, g, 'lr'); } return; }
    for (const s of [-1, 1]) { bx(b, 'cm', s * 0.18 - 0.014, s * 0.18 + 0.014, 0, 0.37, 0.16, 0.19, g, 'fblr'); bx(b, 'cm', s * 0.18 - 0.014, s * 0.18 + 0.014, 0, 0.025, -0.2, 0.16, g, 'lrt'); } });
}
const stand = (b, x, z, r, h) => b.at(x, 0, z, r, (b) => { const k = '#1c1e21'; bx(b, 'cm', -0.012, 0.012, 0.05, h - 0.1, -0.012, 0.012, k, 'fblr'); for (let i = 0; i < 3; i++) b.sweep('cm', [[0, 0.16, 0], [Math.cos(i * 2.094) * 0.2, 0.01, Math.sin(i * 2.094) * 0.2]], 0.025, 0.015, k); const P = [[-0.25, h - 0.12, 0.09], [0.25, h - 0.12, 0.09], [0.25, h + 0.17, -0.05], [-0.25, h + 0.17, -0.05]]; b.quad('gp', ...P, '#23272d'); b.quad('gp', P[1], P[0], P[3], P[2], '#23272d'); });
const mags = (b, w, d, y, n) => { if (K.LITE) n = Math.min(n, 2); for (let i = 0; i < n; i++) { const x = lerp(-w / 2 + 0.16, w / 2 - 0.16, n > 1 ? (i >> 1) / Math.max(1, (n - 1) >> 1) : 0.5), z = i % 2 ? d * 0.22 : -d * 0.22; b.at(x + rr(-0.03, 0.03), y, z, rr(-0.25, 0.25), (b) => bx(b, 'cm', -0.1, 0.1, 0, rr(0.012, 0.03), -0.13, 0.13, ['#3f6fae', '#e8e6de', '#6aa9b8', '#d9d2ae', '#5c4f9a', '#7fae6a', '#eceff1'][rnd() * 7 | 0], 'flrt')); } };

let turn = 0; // 같은 가구가 여러 번 나올 때 번갈아 조금씩 다르게
export const reset = () => { turn = 0; }; // 짓기 시작할 때 (짓다 만 것이 있어도 늘 같은 색)
export function prop(ib, o) {
  const { w, d, h, look, lx, z, room } = o, a = w / 2, c = d / 2; turn++;
  switch (o.kind) {
    case 'table': {
      if (room === 'west') { // 책 놓인 철제 책상 (앞 왼쪽 복도)
        bx(ib, 'gp', -a + 0.06, a - 0.06, 0.04, h - 0.04, -c + 0.05, c - 0.05, '#54575b', 'fblr'); bx(ib, 'wd', -a, a, h - 0.04, h, -c, c, '#a9682f', 'fblrtd'); for (const s of [-1, 1]) { for (const x of [-0.35, 0.35]) ib.at(0, 0, 0, s > 0 ? 0 : PI, (b) => bx(b, 'cm', x - 0.004, x + 0.004, 0.08, h - 0.08, c - 0.05, c - 0.044, '#3a3c40', 'f')); } mags(ib, w, d, h, K.LITE ? 6 : 12); return;
      }
      const four = room === 'lib'; table1(ib, four ? w : 1.3, four ? 0.6 : 0.66, h); const q = four ? [[-0.45, 1], [0.45, 1], [-0.45, -1], [0.45, -1]] : [[-0.33, 1], [0.33, 1], [-0.33, -1], [0.33, -1]]; for (const [x, s] of q) chair1(ib, x + rr(-0.02, 0.02), s * (c - 0.255), (s > 0 ? PI : 0) + rr(-0.1, 0.1));
      bx(ib, 'cm', -a + 0.4, a - 0.4, 0.05, h - 0.08, -0.02, 0.02, '#2a2018', 'fblr'); if (four) mags(ib, 1.2, 0.5, h, 4); return;
    }
    case 'vend': { // 현금인출기 + 이온음료 자판기 (벽을 등지고 +x를 봄)
      const back = -a; ib.at(back, 0, 0, L, (b) => { // 로컬 +z = 월드 +x, 로컬 x = 월드 -z
        const B = '#1487cc'; b.at(-0.57, 0, 0, 0, (b) => { // 현금자동지급기
          bx(b, 'gp', -0.47, 0.47, 0, 1.75, 0, 0.46, '#eef0f1', 'f'); for (const s of [-1, 1]) bx(b, 'gp', s > 0 ? 0.46 : -0.5, s > 0 ? 0.5 : -0.46, 0, 1.72, 0, 0.67, B, 'flr'); bx(b, 'gp', -0.5, 0.5, 1.72, h, 0, 0.69, '#eef0f1', 'fdtlr'); b.text(-0.38, 1.77, 0.76, 0.14, 0.697, '현금자동지급기', { bg: '#eef0f1', fg: '#1b3f8f' }, 150); bx(b, 'gp', -0.46, 0.46, 0, 0.8, 0.46, 0.64, '#f2f3f4', 'ft'); bx(b, 'cm', -0.46, 0.46, 0.8, 0.87, 0.42, 0.7, '#2a2d31', 'ftd'); b.quad('gp', [-0.46, 0.875, 0.68], [0.46, 0.875, 0.68], [0.46, 0.99, 0.47], [-0.46, 0.99, 0.47], '#53585d');
          bx(b, 'gp', -0.33, 0.22, 1.05, 1.44, 0.46, 0.49, '#6f757a', 'flrtd'); fl(b, 'em', -0.28, 0.17, 1.1, 1.39, 0.497, '#8aa6c4'); fl(b, 'gp', 0.27, 0.38, 1.1, 1.42, 0.47, '#2f4b60'); fl(b, 'cm', -0.32, 0.32, 1.52, 1.67, 0.47, '#2a3136'); b.at(-0.501, 0, 0, R, (b) => art(b, 'atm24', 0.05, 1.45, 0.56, 0.16, 0.006, (g, W, H) => { g.fillStyle = B; g.fillRect(0, 0, W, H); g.fillStyle = '#e9f4fb'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${H * 0.6}px ${K.FONT}`; g.fillText('24시간 코너', W / 2, H * 0.54); }, 130)); });
        b.at(0.55, 0, 0, 0, (b) => { bx(b, 'gp', -0.54, 0.54, 0, h, 0, 0.68, '#1d4fa3', 'flrt'); fl(b, 'em', -0.46, 0.24, 0.72, 1.62, 0.687, '#c9d6dc'); for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const x = -0.4 + i * 0.115, y = 0.77 + j * 0.29; (K.LITE ? fl(b, 'cm', x - 0.035, x + 0.035, y, y + 0.18, 0.694, ['#cc3333', '#22aa77', '#3377cc', '#e8b52a', '#eeeeee', '#aa44aa'][(i + j * 2) % 6]) : bx(b, 'cm', x - 0.035, x + 0.035, y, y + 0.18, 0.687, 0.702, ['#cc3333', '#22aa77', '#3377cc', '#e8b52a', '#eeeeee', '#aa44aa'][(i + j * 2) % 6], 'flrt')); } b.text(-0.44, 1.68, 0.88, 0.18, 0.69, '이온음료', { bg: '#1d4fa3', fg: '#ffffff' }, 130); fl(b, 'cm', -0.42, 0.22, 0.2, 0.42, 0.69, '#15181a'); fl(b, 'st', 0.3, 0.47, 0.85, 1.35, 0.69, '#cfd2d3'); }); }); return;
    }
    case 'sofa': { // 파란 칸막이를 사이에 두고 등을 맞댄 회색 통의자
      bx(ib, 'fb', -0.03, 0.03, 0.08, h, -c, c, '#6d86a6', 'lrt'); for (const s of [-1, 1]) bx(ib, 'cm', -0.04, 0.04, 0, h + 0.02, s > 0 ? c - 0.04 : -c, s > 0 ? c : -c + 0.04, '#8d9194'); for (const s of [-1, 1]) ib.at(s * 0.215, 0, 0, s * L, (b) => seats(b, 4, { p: 0.535, d: 0.37, top: 0.86 })); return;
    }
    case 'bench': ib.at(0, 0, 0, z < -5 ? 0 : PI, (b) => seats(b, 4, { p: w / 4, d, top: 0.83 })); return;
    case 'mailbox': for (let i = 0; i < 7; i++) bin(ib, lerp(a - 0.21, -a + 0.21, i / 6), -0.01, PI + rr(-0.05, 0.05), i, (h - 0.04) / 0.82); return;
    case 'shelf': for (const s of [0, PI]) ib.at(0, 0, 0, s, (b) => books(b, w, h, 0, c, { v: s ? 1 : 0 })); return;
    case 'crate': { // 베이지 캐비닛 (날개채 복도). 양쪽 다 문
      const c0 = '#b9aea0'; bx(ib, 'gp', -a, a, 0.05, h, -c, c, c0, 'fblrt'); bx(ib, 'cm', -a + 0.03, a - 0.03, 0, 0.05, -c + 0.03, c - 0.03, '#4c4a46', 'fblr'); for (const s of [L, R]) ib.at(0, 0, 0, s, (b) => { for (let i = 1; i < 5; i++) fl(b, 'cm', -c + i * d / 5 - 0.004, -c + i * d / 5 + 0.004, 0.1, h - 0.05, a + 0.007, '#6e675c'); if (!K.LITE) for (let i = 0; i < 5; i++) { const x = -c + (i + 0.5) * d / 5; bx(b, 'st', x + 0.12, x + 0.145, 0.95, 1.12, a, a + 0.03, '#d5d8d9', 'flrt'); fl(b, 'cm', x - 0.1, x + 0.04, 1.62, 1.7, a + 0.007, '#e8e6de'); } fl(b, 'cm', -c, c, 0.93, 0.938, a + 0.007, '#6e675c'); }); return;
    }
    case 'desk': {
      if (room === 'roomB') { // 교실: 책상 둘과 자주색 의자
        for (const s of [-1, 1]) { const x = s * 0.275; ib.at(x, 0, 0.17, 0, (b) => { const t = 0.255; bx(b, 'wd', -t, t, h - 0.03, h, -0.27, 0.27, '#e2b272', K.LITE ? 'fblrt' : 'fblrtd'); bx(b, 'gp', -t + 0.03, t - 0.03, h - 0.15, h - 0.03, -0.24, 0.2, '#c9c2a8', 'fblr'); bx(b, 'gp', -t + 0.04, t - 0.04, 0.12, h - 0.15, 0.17, 0.2, '#c9c2a8', 'fb'); for (const q of [-1, 1]) { if (!K.LITE) bx(b, 'gp', q * (t - 0.05) - 0.008, q * (t - 0.05) + 0.008, 0.14, h - 0.14, -0.2, 0.17, '#c9c2a8', q > 0 ? 'rb' : 'lb'); for (const e of [-0.2, 0.22]) bx(b, 'cm', q * (t - 0.035) - 0.016, q * (t - 0.035) + 0.016, 0, h - 0.03, e - 0.016, e + 0.016, '#a4964e', K.LITE ? (e > 0 ? 'f' : 'b') + (q > 0 ? 'r' : 'l') : e > 0 ? 'flr' : 'blr'); } }); chair2(ib, x, -0.2, rr(-0.08, 0.08), ['#4a1d1a', '#5a2620', '#451a1c'][(turn + (s > 0 ? 1 : 0)) % 3]); } return;
      }
      const v = turn % 3; bx(ib, 'wd', -a, a, h - 0.04, h, -c, c, v === 1 ? '#a9682f' : '#dcb67c', 'fblrtd'); bx(ib, 'gp', -a + 0.05, a - 0.05, 0.06, h - 0.04, -c + 0.05, c - 0.05, v === 1 ? '#54575b' : v === 2 ? '#c3bcab' : '#ddd8bf', 'fblr'); bx(ib, 'cm', -a + 0.08, a - 0.08, 0, 0.06, -c + 0.08, c - 0.08, '#33302b', 'fblr'); // 앞 왼쪽 복도의 책상
      ib.at(0, 0, 0, 0, (b) => { for (let j = 0; j < 3; j++) { bx(b, 'gp', a - 0.45, a - 0.1, 0.12 + j * 0.19, 0.28 + j * 0.19, c - 0.05, c - 0.035, v === 1 ? '#5f6367' : '#eceae3', 'ftl'); if (!K.LITE) bx(b, 'cm', a - 0.33, a - 0.22, 0.2 + j * 0.19, 0.215 + j * 0.19, c - 0.035, c - 0.02, '#9a9c9a', 'ft'); } }); mags(ib, w, d, h, K.LITE ? 3 : 6); return;
    }
    case 'stage': { // 단: 단풍 마루 + 나무 앞판
      bx(ib, 'mp', -a, a, h - 0.03, h, -c, c, C2.maple, 't'); bx(ib, 'wd', -a, a, 0, h, -c, c, C2.D, 'flr'); bx(ib, 'wd', -a - 0.01, a + 0.01, h - 0.07, h, -c, c + 0.02, C2.T, 'flrd'); const n = Math.round(w / 1.08), s = w / n; for (let i = 0; i < n; i++) pan(ib, -a + i * s + 0.07, -a + i * s + s - 0.07, 0.1, h - 0.13, c + 0.007, C2.L, C2.N); return;
    }
    case 'podium': bx(ib, 'wd', -a, a, 0, h - 0.12, -c, c, '#a45d2a', 'fblr'); bx(ib, 'wd', -a - 0.02, a + 0.02, 0, 0.1, -c - 0.02, c + 0.02, C2.B, 'fblrt'); pan(ib, -a + 0.09, a - 0.09, 0.2, h - 0.25, c + 0.007, C2.L, C2.N); ib.quad('wd', [-a - 0.03, h - 0.14, c + 0.03], [a + 0.03, h - 0.14, c + 0.03], [a + 0.03, h, -c], [-a - 0.03, h, -c], C2.T); bx(ib, 'wd', -a - 0.03, a + 0.03, h - 0.18, h - 0.14, -c, c + 0.03, C2.T, 'flr'); poly(ib, 'wd', [[-a, h - 0.12, -c], [a, h - 0.12, -c], [a, h, -c], [-a, h, -c]], C2.T, [0, 0, -1]); return;
    case 'pew': { // 나무 긴 의자. 단(-z)을 봄
      const m = '#a9682f'; bx(ib, 'wd', -a + 0.012, a - 0.012, 0.38, 0.44, -c + 0.008, c - 0.05, m, 'fbt'); bx(ib, 'wd', -a + 0.05, a - 0.05, 0.02, 0.38, -c + 0.08, c - 0.1, '#8a4f24', 'fblr'); bx(ib, 'wd', -a + 0.012, a - 0.012, 0.5, h, c - 0.07, c - 0.02, m, 'fbtlrd'); for (let i = 0; i < 4; i++) { if (K.LITE && i % 3) continue; const x = lerp(-a + 0.03, a - 0.03, i / 3); bx(ib, 'wd', x - 0.03, x + 0.03, 0, h - 0.04, c - 0.05, c, C2.B, 'fblrt'); } for (const s of [-1, 1]) bx(ib, 'wd', s > 0 ? a - 0.05 : -a, s > 0 ? a : -a + 0.05, 0, 0.62, -c, c, C2.B, 'fblrt'); return;
    }
    case 'labtable': {
      if (look === 'greensofa') { // 초록 소파, 등받이는 노랑과 분홍. 뒤 복도 쪽(-z)을 봄
        ib.at(0, 0, 0, PI, (b) => { const f = '#1d4a36'; bx(b, 'gp', -a, a, 0.05, 0.42, -c, c, f, 'fblr'); bx(b, 'gp', -a, a, 0, 0.05, -c + 0.05, c - 0.05, '#17191a', 'fblr'); const y = 0.5, q = a / 3; for (let i = 0; i < 3; i++) bx(b, 'gp', -a + 0.14 + i * (w - 0.28) / 3 + 0.008, -a + 0.14 + (i + 1) * (w - 0.28) / 3 - 0.008, 0.42, y, -c + 0.2, c - 0.01, '#22553e', 'ftlr'); bx(b, 'gp', -a, q, 0.42, h, -c, -c + 0.24, '#e2c21d', 'fbtl'); bx(b, 'gp', q, a, 0.42, h, -c, -c + 0.24, '#d39d78', 'fbtr'); for (const s of [-1, 1]) bx(b, 'gp', s > 0 ? a - 0.14 : -a, s > 0 ? a : -a + 0.14, 0.42, 0.64, -c + 0.24, c, f, 'flrt'); }); return;
      }
      bx(ib, 'wd', -a, a, h - 0.05, h - 0.01, -0.12, c, C2.wood, 'fblrtd'); bx(ib, 'cm', -a, a, h - 0.05, h - 0.015, c, c + 0.006, '#a9aeb0', 'f'); bx(ib, 'wd', -a + 0.05, a - 0.05, 0.1, h - 0.05, 0.28, 0.32, '#c98f51', 'fb'); for (const s of [-1, 0, 1]) bx(ib, 'cm', s * (a - 0.05) - 0.03, s * (a - 0.05) + 0.03, 0, h - 0.05, -0.06, c - 0.05, '#8f959b', 'fblr'); // 긴 책상과 의자
      for (let i = 0; i < 4; i++) chair2(ib, -a + 0.3 + i * (w - 0.6) / 3, -0.2, rr(-0.12, 0.12), ['#5d2824', '#6d2f26', '#8a4526', '#7a2440'][i]); mags(ib, w, 0.4, h - 0.01, 2); bx(ib, 'gp', -0.35, 0.05, h - 0.01, h + 0.04, 0.0, 0.34, '#eceeee'); bx(ib, 'cm', 0.3, 0.75, h - 0.01, h + 0.01, 0.04, 0.2, '#26282b'); return;
    }
    case 'chairs': { // 겹쳐 놓은 바퀴 의자 + 보면대
      const n = K.LITE ? 3 : 4; for (let i = 0; i < n; i++) chair3(ib, -a + 0.26 + i * (K.LITE ? 0.5 : 0.36), 0.13, PI + 0.02); for (let i = 0; i < n - 1; i++) chair3(ib, -a + 0.4 + i * (K.LITE ? 0.5 : 0.36), -0.13, 0); stand(ib, a - 0.27, 0.1, 0.35, 0.84); stand(ib, a - 0.3, -0.16, PI - 0.3, 0.8); return;
    }
    case 'drum': { // 북 셋
      const m = K.LITE ? 7 : 14, dr = (x, q, r, y0, y1, col) => { ib.cyl('wd', x, q, y0, y1, r * 0.92, r, col, m); ib.cyl('cm', x, q, y1, y1 + 0.02, r, r, '#e6dcc4', m); if (!K.LITE) ib.cyl('cm', x, q, y1 - 0.06, y1 - 0.02, r + 0.012, r + 0.012, '#2a2624', m); if (y0 > 0.2 || !K.LITE) for (let i = 0; i < 3; i++) { const e = i * 2.094 + 0.4; bx(ib, 'cm', x + Math.cos(e) * r * 0.75 - 0.018, x + Math.cos(e) * r * 0.75 + 0.018, 0, y0 + 0.05, q + Math.sin(e) * r * 0.75 - 0.018, q + Math.sin(e) * r * 0.75 + 0.018, '#3a3a3c', 'fblr'); } };
      dr(-0.3, -0.3, 0.38, K.LITE ? 0 : 0.12, h - 0.02, '#a5532e'); dr(0.34, -0.32, 0.33, 0.3, 0.88, '#8d3a2e'); dr(-0.3, 0.38, 0.3, 0.3, 0.84, '#a5532e'); ib.cyl('wd', 0.32, 0.34, 0, 0.72, 0.31, 0.31, '#7d2f2a', m); ib.cyl('cm', 0.32, 0.34, 0.72, 0.76, 0.33, 0.33, '#e6dfcf', m); if (!K.LITE) for (let i = 0; i < 10; i++) { const e = i * 6.2832 / 10; bx(ib, 'cm', 0.32 + Math.cos(e) * 0.305 - 0.02, 0.32 + Math.cos(e) * 0.305 + 0.02, 0.02, 0.7, 0.34 + Math.sin(e) * 0.305 - 0.02, 0.34 + Math.sin(e) * 0.305 + 0.02, '#d8d0bf', 'fblr'); } return;
    }
    case 'locker': // 창고의 초록 장 (-x를 봄)
      bx(ib, 'gp', -a, a, 0, h, -c, c, '#0f9a48', 'fblrt'); ib.at(0, 0, 0, R, (b) => { for (let i = 1; i < 5; i++) fl(b, 'cm', -c + i * d / 5 - 0.005, -c + i * d / 5 + 0.005, 0.03, h - 0.02, a + 0.007, '#0a5f2e'); for (let j = 1; j < 5; j++) fl(b, 'cm', -c, c, h * j / 5 - 0.005, h * j / 5 + 0.005, a + 0.007, '#0a5f2e'); if (!K.LITE) for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) fl(b, 'cm', -c + i * d / 5 + 0.3, -c + i * d / 5 + 0.34, h * (j + 0.45) / 5, h * (j + 0.45) / 5 + 0.05, a + 0.01, '#d9dcd6'); }); return;
    case 'mat': {
      if (look === 'gigbag') { // 악기 가방: 눕혀 쌓은 더미 + 세워 둔 둘
        const bag = (x0, x1, y0, y1, z0, z1, col) => { const t = 0.06; if (K.LITE) return bx(ib, 'ct', x0, x1, y0, y1, z0, z1, col); bx(ib, 'ct', x0, x1, y0, y1 - t, z0, z1, col, 'fblr'); ib.quad('ct', [x0, y1 - t, z1], [x1, y1 - t, z1], [x1 - t, y1, z1 - t], [x0 + t, y1, z1 - t], col); ib.quad('ct', [x1, y1 - t, z0], [x0, y1 - t, z0], [x0 + t, y1, z0 + t], [x1 - t, y1, z0 + t], col); ib.quad('ct', [x1, y1 - t, z1], [x1, y1 - t, z0], [x1 - t, y1, z0 + t], [x1 - t, y1, z1 - t], col); ib.quad('ct', [x0, y1 - t, z0], [x0, y1 - t, z1], [x0 + t, y1, z1 - t], [x0 + t, y1, z0 + t], col); bx(ib, 'ct', x0 + t, x1 - t, y1, y1, z0 + t, z1 - t, col, 't'); bx(ib, 'cm', (x0 + x1) / 2 - 0.06, (x0 + x1) / 2 + 0.06, y1, y1 + 0.03, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02, '#8a2352', 'fblrt'); };
        bag(-a, a, 0, 0.34, -c, 0.3, '#22242a'); bag(-a + 0.03, a - 0.05, 0.34, 0.66, -c + 0.05, 0.18, '#2a2c34'); bag(-a + 0.08, a - 0.1, 0.66, 0.92, -c + 0.1, 0.05, '#1f2630'); bag(-a + 0.02, a - 0.02, 0, 0.93, 0.33, 0.58, '#2b2024'); bag(-a, a - 0.04, 0, 0.88, 0.6, c, '#232a3a'); return;
      }
      const cs = ['#1f3fb0', '#1b7a5a', '#2347bd', '#1b7a5a', '#1f3fb0', '#2347bd', '#1b7a5a']; for (let i = 0; i < 7; i++) { const j = (i % 3) * 0.02; bx(ib, 'fb', -a + j, a - ((i + 1) % 3) * 0.02, i * h / 7 + 0.004, (i + 1) * h / 7, -c + ((i + 2) % 3) * 0.02, c - j, cs[i], 'fblrt'); } return; // 파랑 · 초록 매트
    }
    case 'piano': { // 검은 업라이트 피아노. 건반은 -x 쪽
      ib.at(0, 0, 0, R, (b) => { const k = '#0f0e10', e = c - 0.02; bx(b, 'gp', -e, e, 0, h - 0.04, -a, 0.03, k, 'fblr'); bx(b, 'gp', -c, c, h - 0.04, h, -a, 0.06, k, 'fblrtd'); bx(b, 'gp', -e, e, 0.6, 0.73, 0.03, a, k, 'flrd'); bx(b, 'gp', -e, e, 0.73, 0.735, 0.03, a, k, 't'); bx(b, 'cm', -e + 0.08, e - 0.08, 0.735, 0.752, 0.08, a - 0.03, '#f1f0ea', 'ft'); const n = K.LITE ? 0 : 26; for (let i = 0; i < n; i++) if (![2, 6].includes(i % 7)) { const x = lerp(-e + 0.1, e - 0.1, (i + 0.5) / n); bx(b, 'cm', x - 0.011, x + 0.011, 0.752, 0.765, 0.08, 0.21, '#121212', 'ft'); } for (const s of [-1, 1]) bx(b, 'gp', s > 0 ? e - 0.08 : -e, s > 0 ? e : -e + 0.08, 0, 0.6, 0.03, a - 0.02, k, 'flr'); bx(b, 'gp', -e + 0.08, e - 0.08, 0.05, 0.6, 0.03, 0.1, '#17161a', 'f'); fl(b, 'gp', -0.27, 0.27, 0.84, 1.12, 0.042, '#2c5f8e'); bx(b, 'st', -0.12, 0.12, 0.04, 0.07, 0.1, 0.22, '#c9b45a', 'ft'); }); return;
    }
    case 'pillar3': { // 흰 기둥 + 나무 밑동 · 모서리 · 머리
      const h = Math.min(o.h, H3), e = a - 0.055, f = 'fblrt', q = K.LITE ? e + 0.029 : e; bx(ib, 'pl', -q, q, 0.9, h, -q, q, C2.W, 'fblr'); bx(ib, 'wd', -a + 0.02, a - 0.02, 0, 0.9, -a + 0.02, a - 0.02, C2.D, 'fblr'); if (!K.LITE) bx(ib, 'wd', -a, a, 0, 0.13, -a, a, C2.B, f); bx(ib, 'wd', -a - 0.01, a + 0.01, 0.84, 0.93, -a - 0.01, a + 0.01, C2.T, K.LITE ? f : f + 'd'); if (!K.LITE) for (const r of [0, L, PI, R]) ib.at(0, 0, 0, r, (b) => pan(b, -a + 0.1, a - 0.1, 0.2, 0.78, a - 0.012, C2.L, C2.N));
      for (const s of [-1, 1]) for (const q of [-1, 1]) bx(ib, 'wd', s * e - 0.035, s * e + 0.035, 0.93, h - 0.15, q * e - 0.035, q * e + 0.035, C2.T, K.LITE ? (s > 0 ? 'r' : 'l') + (q > 0 ? 'f' : 'b') : 'fblr'); bx(ib, 'wd', -a, a, h - 0.15, h, -a, a, C2.BR, 'fblrd'); if (!K.LITE) bx(ib, 'cm', -0.11, 0.11, 2.43, 2.76, z < 0 ? e : -e - 0.1, z < 0 ? e + 0.1 : -e, '#17181a', 'fblrdt'); return; // 기둥에 단 스피커
    }
  }
  bx(ib, 'wd', -a, a, 0, h, -c, c, '#a9682f');
}

// ---------- 부딪히지 않는 장식 ----------
export function* decor(ib, k) { turn = 0; yield* (k === 'rear' ? rear : [one, two, three][k])(ib); }
const on = (b, x, z, r, f) => b.at(x, 0, z, r, f); // 벽에 붙이기: 로컬 +z가 방 안쪽

// 세계지도판 (원본 c1Map)
const worldMap = (g, W, H) => { g.fillStyle = '#eceff0'; g.fillRect(0, 0, W, H); const bl = (x, y, r, c, q) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 14; i++) { const a = i / 14 * 6.283, s = r * rr(0.7, 1.25); g.lineTo(W * x + Math.cos(a) * s * W * q, H * y + Math.sin(a) * s * H); } g.fill(); }; bl(0.2, 0.36, 0.16, '#d4d3a6', 0.6); bl(0.27, 0.66, 0.14, '#d8cf9e', 0.32); bl(0.5, 0.3, 0.1, '#cfd8bd', 0.7); bl(0.52, 0.56, 0.17, '#ddd6ac', 0.4); bl(0.68, 0.3, 0.19, '#d3dab4', 0.8); bl(0.8, 0.7, 0.08, '#dcd2a0', 0.7); bl(0.9, 0.4, 0.03, '#c9b45a', 0.5); g.fillStyle = 'rgba(50,56,66,.6)'; g.fillRect(W * 0.33, H * 0.05, W * 0.34, H * 0.06); g.fillStyle = 'rgba(60,66,76,.45)'; for (let i = 0; i < 18; i++) g.fillRect(W * (i % 2 ? 0.04 : 0.78) + W * rr(0, 0.06), H * (0.14 + (i >> 1) * 0.09), W * rr(0.06, 0.13), H * 0.018); };
// 우편함 벽 17 × 6칸
const mailT = (g, W, H) => { g.fillStyle = '#b9b5a8'; g.fillRect(0, 0, W, H); const a = 17, c = 6; for (let j = 0; j < c; j++) for (let i = 0; i < a; i++) { const x = i * W / a, y = j * H / c, w = W / a, h = H / c; g.strokeStyle = '#69665c'; g.lineWidth = 1.4; g.strokeRect(x + 1, y + 1, w - 2, h - 2); g.fillStyle = '#7e7a6e'; g.fillRect(x + w * 0.08, y + h * 0.08, w * 0.84, h * 0.05); g.fillStyle = '#e4e4de'; g.fillRect(x + w * 0.3, y + h * 0.18, w * 0.4, h * 0.22); g.fillStyle = '#6a74a8'; g.fillRect(x + w * 0.34, y + h * 0.24, w * 0.32, h * 0.09); g.fillStyle = '#23262a'; g.beginPath(); g.arc(x + w * 0.82, y + h * 0.62, h * 0.14, 0, 7); g.fill(); g.fillStyle = '#4d4a43'; g.fillRect(x + w * 0.1, y + h * 0.58, w * 0.55, h * 0.1); } };
// 진열장 속 (패 · 액자)
const caseT = (g, W, H) => { g.fillStyle = '#5a3828'; g.fillRect(0, 0, W, H); for (let j = 0; j < 5; j++) { const y1 = H * (j + 1) / 5 - 2; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, H * j / 5, W, H * 0.035); for (let i = 0; i < 4; i++) { const w = W * rr(0.12, 0.19), h = H * rr(0.09, 0.155), x = W * (0.05 + (i + (i > 1 ? 0.12 : 0)) * 0.235) + W * rr(-0.01, 0.01); g.fillStyle = pk(['#dedbd0', '#c7b06a', '#e6e6e2', '#e0ddd2', '#cfd4d6', '#d9c27a']); g.fillRect(x, y1 - h, w, h); g.fillStyle = pk(['#f0efe8', '#b8a25a', '#87909a', '#8fa8a0']); g.fillRect(x + w * 0.14, y1 - h * 0.78, w * 0.72, h * 0.5); } } };
const brush = (t) => (g, W, H) => { g.fillStyle = '#e9e9e4'; g.fillRect(0, 0, W, H); g.save(); g.translate(W / 2, H * 0.53); g.transform(1, -0.05, -0.12, 1, 0, 0); g.fillStyle = g.strokeStyle = '#16171a'; g.lineWidth = H * 0.022; g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${H * 0.8}px "Nanum Myeongjo","Noto Serif KR","Noto Serif CJK KR",serif`; g.fillText(t, 0, 0); g.strokeText(t, 0, 0); g.restore(); };

function* one(b) {
  lintel(b, 0, 3.3);
  // ── 로비 천장: 우물천장 테두리 + 가운데 빛나는 청록 천 (위층으로 뚫린 구멍은 비움)
  const T = [-3.2, 3.2, 1.72, 7.1], hole = [-1.9, 1.9, 3.1, 4.75]; coffer(b, -4.7, 4.7, 1.2, 7.75, HL, 3.3, K.LITE ? 1.3 : 0.85, 0.12, C1.cb, [T]); for (const s of [-1, 1]) coffer(b, Math.min(s * 3.1, s * 4.7), Math.max(s * 3.1, s * 4.7), -2.9, 1.2, HL, 3.3, K.LITE ? 1.3 : 0.85, 0.12, C1.cb);
  yield; { const y = 3.262, Z = [T[2], 1.88, 2.1, 2.45, 2.95, 3.1, 4.75, 4.95, 5.6, 6.15, 6.55, 6.88, T[3]], C = ['#3fae9b', '#239483', '#157a6d', '#0e6459', '#239483', '#0e6459', '#239483', '#0b564c', '#0e6459', '#157a6d', '#239483', '#3fae9b'], q = (x0, x1, z0, z1, c, o = 0) => b.quad('em', [x0, y - o, z0], [x1, y - o, z0], [x1, y - o, z1], [x0, y - o, z1], c);
    C.forEach((c, i) => { const [z0, z1] = [Z[i], Z[i + 1]]; if (z0 >= hole[2] - 0.01 && z1 <= hole[3] + 0.01) { q(T[0], hole[0], z0, z1, c); q(hole[1], T[1], z0, z1, c); } else q(T[0], T[1], z0, z1, c); }); for (const s of [-1, 1]) { q(s > 0 ? T[1] - 0.14 : T[0], s > 0 ? T[1] : T[0] + 0.14, T[2], T[3], '#239483', 0.006); q(s > 0 ? hole[1] : hole[0] - 0.12, s > 0 ? hole[1] + 0.12 : hole[0], hole[2], hole[3], '#239483', 0.006); } }
  yield; for (const [x, z] of [[-3.95, 2.4], [-3.95, 4.95], [-3.95, 7.4], [3.95, 2.4], [3.95, 4.95], [3.95, 7.4], [-1.3, 7.4], [1.3, 7.4]]) lamp(b, x, z, 0.5, 0.5, { y: 3.18, o: 0.05, k: 0.75 }); for (const s of [-1, 1]) for (const z of [-1.7, 0.2]) lamp(b, s * 3.95, z, 0.5, 0.5, { y: 3.18, o: 0.05, k: 0.8 });
  // ── 로비 바닥: 원본의 엇갈린 분홍 띠
  yield; { const xs = [-4.7, -4.42, -2.78, -2.5, -1.2, -0.92, 0.92, 1.2, 2.5, 2.78, 4.42, 4.7], zs = [1.2, 1.48, 2.3, 2.58, 3.15, 3.43, 4.35, 4.63, 5.2, 5.48, 6.4, 6.68, 7.25, 7.75], rows = []; for (let j = 0; j < zs.length - 1; j++) { const zb = !(j % 2); let s = null; for (let i = 0; i < xs.length; i++) { const last = i === xs.length - 1, m = last ? 0 : (xs[i] + xs[i + 1]) / 2, nar = !(i % 2), on = !last && ((nar && (zb || Math.abs(m) > 4 || (i + j) % 4 !== 1)) || (zb && (j % 4 === 0 || Math.abs(m) < 2.5))); if (on && s === null) s = xs[i]; if (!on && s !== null) { rows.push([s, xs[i], zs[j], zs[j + 1]]); s = null; } } } for (const r of rows) hz(b, ...r, C1.pk); }
  FX.tac(b, -1, 1, 1.5, 1.8, 0.02);
  // ── 복도 바닥: 가장자리 분홍 띠
  yield; for (const [x0, x1, z0, z1] of [[-10.25, 10.25, -6.25, -5.97], [-10.25, -4.8, -3.28, -3], [4.8, 10.25, -3.28, -3], [-3.1, 3.1, -3.33, -3.05], [-10.25, -9.97, -2.8, 7.75], [-5.18, -4.9, -2.8, 1.2], [-10.25, -4.9, -2.8, -2.52], [-10.25, -4.9, 7.47, 7.75], [4.9, 5.18, -2.8, 1.2], [9.97, 10.25, -2.8, 7.75], [4.9, 10.25, -2.8, -2.52], [4.9, 10.25, 7.47, 7.75], [-15.7, -10.5, 5.97, 6.25], [-15.7, -10.5, -2.25, -1.97], [10.5, 15.95, 5.97, 6.25], [10.5, 15.95, -2.25, -1.97], [10.5, 10.78, -2, 6], [15.67, 15.95, -2, 6], [-10.78, -10.5, -2, 6], [-15.75, -15.47, -2, 6]]) hz(b, x0, x1, z0, z1, C1.pk);
  yield; for (const s of [-1, 1]) for (const x of [3.24, 4.56]) hz(b, s * x - 0.14, s * x + 0.14, -5.97, 1.2, C1.pk);
  // ── 천장등
  yield; for (const x of [-8.6, -5.6, -2, 2, 5.6, 8.6]) lamp(b, x, -4.6, 1.2, 0.3, { k: 0.8 }); for (const [x, z] of [[-7.6, -0.8], [-7.6, 2.4], [-7.6, 5.6], [7.6, -1.9], [7.6, 1], [7.6, 4.6], [-13, -0.4], [-13, 2.6], [-13, 5.2], [13.2, -0.6], [13.2, 2.2], [13.2, 5]]) lamp(b, x, z, 1.2, 0.3, { k: 0.8 });
  yield; for (const s of [-1, 1]) exit(b, s * 3.9, 2.72, -3.2, 0); exit(b, 0, 2.72, 7.5, PI); exit(b, -3.7, 2.72, -6, 0); exit(b, 13.9, 2.72, -2, 0);
  yield; b.lights.push([0, 0.3, 1.2, 0.3, 3, 0.7], [0, -2.1, 1.2, 0.3, 3, 1], [-2.05, -0.3, 1.2, 0.3, 3, 0.9], [2.05, -0.3, 1.2, 0.3, 3, 0.9]); // 계단실 빛 (원본도 등 없이 빛만 있음)
  // ── 기둥
  const F = { H: HL }; for (const s of [-1, 1]) { pil(b, s * 2.8, 7.6, PI, { H: HL, w: 0.46, back: 0.16 }); pil(b, s * 4.7, 1.22, -s * L, F); post(b, s * 4.825, -2.875, { ch: 0.125, side: [s, 1] }); post(b, s * 3.0, -2.95, { w: 0.42, side: [-s, 1] }); post(b, s * 3.0, 1.1, { w: 0.42, H: HL, side: [-s, -1] }); for (const [x, z, r] of [[7, 7.6, PI], [7, -6.1, 0]]) pil(b, s * x, z, r, { w: 0.46, back: 0.16 }); } pil(b, -4.7, 6.6, L, { H: HL, w: 0.3 }); pil(b, -10.25, 3.45, L, { lo: 1 }); // 도서관 쪽은 문과 책장이 있어 기둥을 안 세움
  pil(b, -15.6, 3.8, L, { w: 0.46, back: 0.16 }); for (const [x, z, r] of [[-10.5, 1.6, R], [10.5, 4.2, L], [15.96, 2, R], [-10.25, -3.4, L], [10.25, -3.4, R]]) pil(b, x, z, r, { lo: 1 });
  // ── 가운데 계단: 양옆 진열장, 층계참 붓글씨 넷
  yield; for (const s of [-1, 1]) on(b, s * 2.02, 1.2, 0, (b) => { const w = 0.82, h = 2.4, c = '#4c2c1c', d = 0.115; art(b, 'case', -w + 0.03, 0.14, 2 * w - 0.06, h - 0.24, 0.032, caseT, 120); for (const e of [-1, 1]) bx(b, 'wd', e > 0 ? w - 0.05 : -w, e > 0 ? w : -w + 0.05, 0, h, 0, d, c, 'flrt'); bx(b, 'wd', -0.025, 0.025, 0.1, h, 0, d - 0.005, c, 'flr'); bx(b, 'wd', -w, w, 0, 0.14, 0, d, c, 'ft'); bx(b, 'wd', -w, w, h - 0.1, h, 0, d, c, 'ftd'); for (let j = 1; j < 5; j++) { const y = 0.14 + j * (h - 0.24) / 5; bx(b, 'wd', -w + 0.05, w - 0.05, y - 0.025, y, 0.02, d - 0.02, c, K.LITE ? 'f' : 'ftd'); } b.glass(-w + 0.05, w - 0.05, 0.14, h - 0.1, d - 0.012, '#b9cbc8', 0.12); });
  yield; on(b, 2.02, 1.2, 0, (b) => { bx(b, 'cm', -0.2, 0.2, 2.56, 2.73, 0, 0.06, '#141414', K.LITE ? 'fd' : 'flrtd'); fl(b, 'em', -0.14, 0.14, 2.61, 2.68, 0.067, '#e0261c'); }); // 오른쪽 진열장 위 전광 표시
  yield; on(b, 0, -2.85, 0, (b) => { fl(b, 'wd', -2.9, 2.9, 2.2, 3.18, 0.03, C1.wd); bx(b, 'wd', -2.9, 2.9, 2.2, 2.26, 0, 0.05, '#c39a55', 'ft'); bx(b, 'wd', -2.9, 2.9, 3.13, 3.19, 0, 0.06, '#c39a55', 'fd'); ['身', '檀', '化', '燭'].forEach((t, i) => { const x = -2.12 + i * 1.413; bx(b, 'wd', x - 0.67, x + 0.67, 2.31, 3.08, 0.03, 0.055, C1.wl, 'flrtd'); art(b, 'cal' + i, x - 0.63, 2.35, 1.26, 0.69, 0.062, brush(t), 140); }); });
  // 가운데 단과 옆 단 사이의 막힌 옆면: 원본처럼 나무 판
  yield; for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) { const z0 = -1.05 + i * 0.45; poly(b, 'wd', [[s * 1.19, 0, z0], [s * 1.19, 0, z0 + 0.45], [s * 1.19, 1.8 + (i + 1) * 0.3, z0 + 0.45], [s * 1.19, 1.8 + (i + 1) * 0.3, z0]], C1.wd, [-s, 0, 0]); } }
  // ── 로비 벽
  yield; on(b, -4.7, -0.75, L, (b) => { bx(b, 'st', -1.72, 0.38, 0.98, 2.0, 0.012, 0.035, '#c3c7c8', 'flrtd'); art(b, 'map', -1.69, 1.01, 2.04, 0.96, 0.042, worldMap, 90); for (let i = 0; i < 6; i++) poster(b, 0.5 + (i % 3) * 0.48, i > 2 ? 1.6 : 0.96, i, 0.4, 0.55); });
  yield; on(b, 4.7, -0.8, R, (b) => { door(b, -1.1, { win: 0, pad: 1, notes: 1, sign: 1 }); ext(b, -0.34); paper(b, 0, 1.35, 0.03, 0); paper(b, 0.3, 1.5, 0.03, 2); board(b, 0.6, 1.0, 1.15, 0.95, 'txtA', 9); });
  yield; on(b, -4.7, 7.27, L, (b) => tv(b, 0, 1.16, 0.84, 0.56)); on(b, 4.7, 7.28, R, (b) => { poster(b, -0.32, 1.05, 2, 0.6, 0.9); });
  yield; on(b, 4.7, 5.44, R, (b) => { bx(b, 'wd', -0.95, 0.95, 2.61, 2.97, 0.03, 0.1, '#5b3a1c', 'flrtd'); b.text(-0.9, 2.635, 1.8, 0.31, 0.107, '萬頃圖書館', { bg: '#b39a63', fg: '#22170c', font: '900', family: '"Nanum Myeongjo","Noto Serif KR","Noto Serif CJK KR",serif', k: 0.76 }, 150); });
  // ── 계단 덩어리 옆 · 뒤: 흰 판, 문, 우편함
  yield; for (const s of [-1, 1]) on(b, s * 3.1, -0.9, s * L, (b) => { if (s < 0) fl(b, 'gp', -1.72, 1.72, 0.9, P1, 0.032, C1.wh); else for (const e of [-1, 1]) fl(b, 'gp', e > 0 ? 0.57 : -1.72, e > 0 ? 1.72 : -0.57, 0.9, P1, 0.032, C1.wh); for (const x of [-0.6, 0.6]) bx(b, 'wd', x - 0.06, x + 0.06, 0.87, P1, 0, 0.045, C1.wl, 'flr'); bx(b, 'wd', -1.85, 1.85, P1, P1 + 0.08, 0, 0.05, C1.wl, 'fd'); if (s < 0) paper(b, -1.35, 1.3, 0.04, 0); else { door(b, 0, { win: 0, notes: 1 }); } });
  yield; on(b, 0, -3.05, PI, (b) => { fl(b, 'gp', -2.75, 2.75, 0.88, P1, 0.032, C1.wh); bx(b, 'wd', -2.8, 2.8, P1, P1 + 0.08, 0, 0.05, C1.wl, 'fd'); bx(b, 'gp', -2.72, 2.72, 0.95, 2.04, 0, 0.11, '#aaa698', 'flrtd'); art(b, 'mail', -2.72, 0.95, 5.44, 1.09, 0.117, mailT, 125); });
  yield; on(b, 0, -6.25, 0, (b) => { door(b, -1.35, { win: 0, vent: 1, col: '#a9adaf' }); door(b, 0.1, { win: 0, vent: 1, col: '#a9adaf', sign: '화장실' }); ext(b, 0.95); bx(b, 'gp', 1.25, 1.98, 0.3, 1.8, 0, 0.11, '#7f8285', 'flrtd'); fl(b, 'gp', 1.5, 1.7, 1.42, 1.62, 0.117, '#101214'); paper(b, 1.5, 0.95, 0.118, 3, 0.24, 0.26); });
  yield; on(b, -5.7, -3, PI, (b) => { poster(b, 0.1, 1.2, 5, 0.42, 0.6); paper(b, -0.5, 1.3, 0.03, 0); }); on(b, 5.7, -3, PI, (b) => paper(b, -0.1, 1.4, 0.03, 2)); on(b, 9.3, -3, PI, (b) => door(b, 0, { pad: 1 })); on(b, -9.3, -3, PI, (b) => { poster(b, -0.5, 1.15, 3, 0.44, 0.62); poster(b, 0.05, 1.15, 0, 0.44, 0.62); });
  // ── 현금인출기 앞: 청록 유리문 다섯 짝, 포스터 판
  yield; on(b, -10.25, 1.62, L, (b) => { fl(b, 'gp', -1.55, 1.55, 0, 2.3, 0.035, '#17393a'); for (let i = 0; i < 5; i++) { const x = -1.42 + i * 0.57; bx(b, 'gp', x + 0.02, x + 0.55, 0.1, 2.18, 0.03, 0.05, i % 4 ? '#2c7f86' : '#1f8f78', 'f'); bx(b, 'st', x - 0.02, x + 0.02, 0, 2.25, 0.03, 0.07, '#b9bcbd', 'flr'); if (i === 1 || i === 2) bx(b, 'st', x + (i === 1 ? 0.45 : 0.06), x + (i === 1 ? 0.51 : 0.12), 0.95, 1.1, 0.05, 0.1, '#d5d8d9'); } bx(b, 'st', 1.41, 1.45, 0, 2.25, 0.03, 0.07, '#b9bcbd', 'flr'); bx(b, 'st', -1.45, 1.45, 2.18, 2.28, 0.03, 0.08, '#b9bcbd', 'fd'); bx(b, 'st', -1.45, 1.45, 0, 0.1, 0.03, 0.08, '#b9bcbd', 'ft'); paper(b, -0.7, 1.42, 0.06, 0); paper(b, 0.1, 1.5, 0.06, 1, 0.3, 0.2); });
  yield; on(b, -4.9, -0.7, R, (b) => { bx(b, 'cm', -1.5, 0.2, 0.95, 2.05, 0.012, 0.04, '#16181a', 'flrtd'); fl(b, 'gp', -1.45, 0.15, 1.0, 2.0, 0.047, '#dfe5e8'); for (let i = 0; i < 12; i++) poster(b, -1.4 + (i % 6) * 0.255, 1.05 + (i / 6 | 0) * 0.47, i + (i / 6 | 0), 0.22, 0.4, 0.054); door(b, 1.15, { pad: 1, notes: 2, sign: 1 }); });
  yield; on(b, -5.75, -2.8, 0, (b) => { bell(b, -0.35); paper(b, 0.1, 1.35, 0.03, 1); }); on(b, -9.3, -2.8, 0, (b) => paper(b, 0.2, 1.4, 0.03, 0)); on(b, -4.9, 7.1, R, (b) => paper(b, -0.1, 1.3, 0.03, 2)); on(b, -10.25, 6.5, L, (b) => door(b, 0, { win: 0, col: '#e2e3e3', pad: 1, sign: 1 }));
  // ── 만경도서관: 벽 책장
  yield; for (const [z, v] of [[2.95, 0], [4.85, 1], [6.75, 0]]) on(b, 10.25, z, R, (b) => books(b, 1.8, 2.2, 0, 0.115, { v, n: 5 })); on(b, 10.25, -1.55, R, (b) => books(b, 1.8, 2.2, 0, 0.115, { v: 1, n: 5 })); on(b, 5.72, -2.8, 0, (b) => books(b, 1.5, 2.2, 0, 0.115, { v: 0, n: 5 })); on(b, 9.35, -2.8, 0, (b) => books(b, 1.5, 2.2, 0, 0.115, { v: 1, n: 5 }));
  yield; on(b, 4.9, -0.7, L, (b) => { board(b, -1.3, 1.0, 1.3, 0.98, 'txtB', 6); paper(b, 0.3, 1.35, 0.03, 0); paper(b, 0.6, 1.5, 0.03, 1); ext(b, 1.35); });
  // ── 날개채: 검은 틀 안창 · 베이지 캐비닛 · 문
  yield; on(b, -10.5, 0.2, R, (b) => { dark(b, -0.64, 3.36, 0.98, 2.1, { mull: 3, S: 1, col: '#2b3634' }); door(b, 2.2, { pad: 1 }); }); on(b, -14.6, -2.25, 0, (b) => cab(b, 1.7)); on(b, -10.5, 5.95, R, (b) => paper(b, -0.1, 1.3, 0.03, 0));
  yield; on(b, 10.5, 3.0, L, (b) => { dark(b, 0, 1.66, 0.98, 2.1, { mull: 1, S: 1, col: '#2b3634' }); }); on(b, 10.5, 5.4, L, (b) => { door(b, 0, { pad: 1 }); }); on(b, 10.5, -1.2, L, (b) => { poster(b, -0.6, 1.1, 5); poster(b, -0.1, 1.1, 2); });
  yield; on(b, 15.96, 4.2, R, (b) => cab(b, 2.7)); on(b, 15.96, -0.3, R, (b) => { door(b, -0.9, {}); board(b, 0.1, 1.0, 1.3, 0.98, 'txtB', 6); }); on(b, 11.7, -2.25, 0, (b) => { bell(b, 0.75); poster(b, -0.75, 1.15, 0); poster(b, -0.25, 1.15, 3); }); on(b, 15.35, -2.25, 0, (b) => { paper(b, -0.2, 1.4, 0.03, 0); ext(b, 0.3); });
}
// 벽에 붙은 베이지 캐비닛 (얇게)
const cab = (b, w) => { const n = Math.round(w / 0.45), s = w / n; bx(b, 'gp', -w / 2, w / 2, 0.05, 1.85, 0, 0.115, '#b9aea0', 'flrt'); for (let i = 0; i < n; i++) { if (i) fl(b, 'cm', -w / 2 + i * s - 0.004, -w / 2 + i * s + 0.004, 0.08, 1.8, 0.121, '#6e675c'); if (!K.LITE) fl(b, 'st', -w / 2 + i * s + (i % 2 ? 0.05 : s - 0.075), -w / 2 + i * s + (i % 2 ? 0.075 : s - 0.05), 0.95, 1.12, 0.124, '#e4e7e8'); } };

function* two(b) {
  lintel(b, 1, 3.3);
  const S = 2; coffer(b, -4.7, 4.7, -2.9, 4.75, H2, 3.3, 1.1, 0.14, C2.cb); coffer(b, -10.25, -4.9, -2.8, 4.75, H2, 3.3, 1.1, 0.14, C2.cb);
  yield; { const cx = (x0, x1, n, i) => lerp(x0, x1, (i + 0.5) / n); for (const i of [1, 4, 7]) for (const j of [1, 3, 5]) lamp(b, cx(-4.7, 4.7, 9, i), cx(-2.9, 4.75, 7, j), 0.72, 0.72, { y: 3.2, o: 0.05, k: 0.7 }); for (const i of [1, 3]) for (const j of [1, 3, 5]) lamp(b, cx(-10.25, -4.9, 5, i), cx(-2.8, 4.75, 7, j), 0.72, 0.72, { y: 3.2, o: 0.05, k: 0.7 }); }
  yield; for (const x of [-9.4, -6, -1.8, 1.8, 6.2, 9.4]) lamp(b, x, -4, 1.2, 0.3, { k: 0.8 }); for (const x of [6.3, 8.9]) for (const z of [-1.4, 1, 3.4]) lamp(b, x, z, 0.6, 0.6, { k: 0.85 });
  yield; b.lights.push([-6.3, -5.5, 1.2, 0.3, 3, 0.8], [5.9, -5.5, 1.2, 0.3, 3, 0.8]); // 3층으로 오르는 계단
  // 바닥 분홍 띠
  yield; for (const [x0, x1, z0, z1] of [[-4.7, -4.38, -2.9, 4.75], [4.38, 4.7, -2.9, 4.75], [-4.7, 4.7, 2.2, 2.5], [-10.25, -9.93, -2.8, 4.75], [-5.22, -4.9, -2.8, 4.75], [-10.25, -4.9, -2.8, -2.48], [-10.25, -4.8, -3.32, -3], [4.8, 10.25, -3.32, -3], [-3.6, 3.2, -6.25, -5.93], [-10.25, 10.25, -4.72, -4.42]]) hz(b, x0, x1, z0, z1, C2.P); for (const s of [-1, 1]) for (const x of [4.54]) hz(b, s * x - 0.16, s * x + 0.16, -4.42, -2.9, C2.P);
  yield; for (const s of [-1, 1]) FX.tac(b, s * 2.05 - 0.8, s * 2.05 + 0.8, 1.3, 1.6, 0.012);
  // 팔각 나무 기둥 (벽 끝 · 문 옆)
  yield; for (const s of [-1, 1]) { post(b, s * 4.825, -2.875, { S, H: H2, ch: 0.125, side: [s, 1] }); for (const x of [2.1, 5.5]) if (!(s > 0 && x > 5)) pil(b, s * x, 4.6, PI, { S, H: H2, w: 0.46, back: 0.16 }); pil(b, s * 4.7, 1.4, -s * L, { S, H: H2, w: 0.3 }); } pil(b, 4.7, 3.6, R, { S, H: H2, w: 0.3 }); pil(b, -4.7, -0.78, L, { S, H: H2, w: 0.3 }); for (const z of [-2.8, -0.4, 2.4]) pil(b, -10.1, z, L, { S, H: H2, w: 0.46, back: 0.16 });  for (const x of [-3.62, 3.18]) pil(b, x, -6.25, 0, { S, w: 0.3 });
  // 홀 벽
  yield; on(b, 4.7, -0.7, R, (b) => { dark(b, -0.95, 1.7, 0.98, 2.2, { mull: 2 }); door(b, 1.05, { S, col: C2.cream }); }); on(b, -4.7, -1.85, L, (b) => { bell(b, 0.4); paper(b, -0.6, 1.3, 0.03, 0); paper(b, -0.3, 1.55, 0.03, 1); }); on(b, -4.7, 2.3, L, (b) => { door(b, 0.05, { S, col: C2.cream }); }); on(b, 4.7, 4.2, R, (b) => paper(b, -0.1, 1.4, 0.03, 2));
  yield; b.box('em', -4.55, -4.15, 2.62, 2.7, 4.68, 4.71, '#ff2a20'); exit(b, 0, 2.7, -3.1, 0); exit(b, -6.3, 2.72, 4.5, PI);
  // 뒤 복도: 화장실 문 둘, 배전반, 어두운 창
  const pict = (b, x, f) => art(b, 'wc' + f, x, 1.56, 0.17, 0.225, 0.05, (g, W, h) => { g.fillStyle = '#f7f7f5'; g.fillRect(0, 0, W, h); g.fillStyle = f ? '#c81e32' : '#24406e'; g.beginPath(); g.arc(W / 2, h * 0.2, W * 0.13, 0, 7); g.fill(); g.beginPath(); if (f) { g.moveTo(W * 0.5, h * 0.28); g.lineTo(W * 0.8, h * 0.68); g.lineTo(W * 0.2, h * 0.68); } else g.rect(W * 0.33, h * 0.32, W * 0.34, h * 0.36); g.fill(); g.fillRect(W * 0.36, h * 0.66, W * 0.1, h * 0.24); g.fillRect(W * 0.54, h * 0.66, W * 0.1, h * 0.24); }, 260);
  yield; on(b, 0, -6.25, 0, (b) => { door(b, 1.0, { S, win: 0, col: C2.cream }); pict(b, 0.915, 1); door(b, 2.25, { S, win: 0, col: C2.cream }); pict(b, 2.165, 0); dark(b, -2.5, 1.5, 0.98, 2.25, { mull: 1 }); bx(b, 'st', -1.35, -0.55, 0.78, 2.2, 0, 0.06, '#a6a8a7', 'flrtd'); art(b, 'pan', -1.07, 2.02, 0.24, 0.08, 0.067, (g, W, H) => { g.fillStyle = '#e9e9e4'; g.fillRect(0, 0, W, H); g.fillStyle = '#333333'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${H * 0.7}px ${K.FONT}`; g.fillText('배전반', W / 2, H * 0.54); }, 200); ext(b, 0.1); });
  yield; on(b, 6.1, -3, PI, (b) => { dark(b, 0, 1.9, 0.98, 2.25, { mull: 2, col: '#6e7566' }); }); on(b, 9.75, -3, PI, (b) => paper(b, -0.1, 1.4, 0.03, 0));
  yield; for (const [x, r] of [[-4.7, L], [-4.9, R]]) on(b, x, 3.49, r, (b) => { fl(b, 'wd', -0.115, 0.115, 0, 1.05, 0.02, C2.T); fl(b, 'wd', -0.115, 0.115, 2.6, 3.3, 0.02, C2.T); }); // 안창 옆 좁은 틈을 나무로 덮음
  // 북쪽 방: 원본 앞 왼쪽 자리의 어두운 창 · 소화전
  yield; on(b, -4.9, 2.3, R, (b) => { dark(b, 0, 1.7, 0.98, 2.2, { mull: 1, col: '#41615a' }); }); on(b, -4.9, -1.8, R, (b) => fire(b, 0));
  // 교실: 화이트보드 · 게시판
  yield; on(b, 10.25, 1.9, R, (b) => { bx(b, 'cm', -1.55, 1.55, 0.92, 2.12, 0.005, 0.03, '#c7cacb', 'flrt'); fl(b, 'gp', -1.5, 1.5, 0.97, 2.08, 0.037, '#f2f4f3'); bx(b, 'wd', -1.55, 1.55, 0.86, 0.92, 0, 0.1, '#b98a55', 'flrtd'); }); on(b, 4.9, -0.6, L, (b) => { bx(b, 'cm', -0.93, 0.93, 0.92, 2.08, 0, 0.018, '#9a7a4a', 'flrtd'); fl(b, 'fb', -0.9, 0.9, 0.95, 2.05, 0.026, '#c9b48a'); for (let i = 0; i < 5; i++) paper(b, -0.85 + i * 0.35, 1.05 + (i % 2) * 0.42, 0.034, i); }); on(b, 6.1, -2.8, 0, (b) => door(b, 0, { S, col: C2.cream })); on(b, 4.9, 4.1, L, (b) => paper(b, -0.1, 1.4, 0.03, 0));
}

function* three(b) {
  const roof = (z) => { const RC = -1.45, d = Math.abs(z - RC), t = (7.4 - d) / 7.4; return Math.min(H3, 7.25 + 6.35 * (0.7 * t + 0.3 * t * t) - 0.16 - 7.2); }, zs = [-6.25, -5.4, -4.26, 1.36, 2.5, 3.35], ce = (z) => { for (let i = 0; i < 5; i++) if (z <= zs[i + 1] + 0.001) return lerp(roof(zs[i]), roof(zs[i + 1]), (z - zs[i]) / (zs[i + 1] - zs[i])); return roof(3.35); };
  // 갈색 천장 테: 꺾이는 줄, 아래 끝, 합각벽을 따라
  const X = 10.25, S = (P, w = 0.1, h = 0.09) => b.sweep('wd', P, w, h, C2.BR), y = H3 - 0.05; for (const z of [-4.26, 1.36]) S([[-X, y, z], [X, y, z]], 0.12, 0.11); for (const z of [-6.2, 3.3]) S([[-X, ce(z) - 0.09, z], [X, ce(z) - 0.09, z]]); if (!K.LITE) S([[-X, H3 - 0.012, -1.45], [X, H3 - 0.012, -1.45]], 0.055, 0.03); for (const x of [-X + 0.05, X - 0.05]) S((K.LITE ? [-6.2, -4.26, 1.36, 3.3] : [-6.2, -5.4, -4.26, 1.36, 2.5, 3.3]).map((z) => [x, ce(z) - 0.08, z]));
  // 등: 평평한 천장 세 줄 + 기운 천장 한 줄씩
  yield; for (let i = 0; i < 7; i++) for (const z of [-3.4, -1.0, 0.75]) lamp(b, -8.9 + i * 2.97, z, 1.2, 0.3, { y: H3, k: z === -1 ? 0.9 : 0.5 });
  const sl = (x, z0, z1) => { const o = 0.05, P = (e) => [[x - 0.6 + e, ce(z0 + e) - o - e * 0.1, z0 + e], [x + 0.6 - e, ce(z0 + e) - o - e * 0.1, z0 + e], [x + 0.6 - e, ce(z1 - e) - o - e * 0.1, z1 - e], [x - 0.6 + e, ce(z1 - e) - o - e * 0.1, z1 - e]]; b.quad('cm', ...P(-0.03), '#ecebe7'); b.quad('em', ...P(0.01).map(([p, q, r]) => [p, q - 0.007, r]), '#fffdf4'); b.lights.push([x, (z0 + z1) / 2, 1.2, 0.3, 2.6, 0.22]); }; for (let i = 0; i < 5; i++) { sl(-8.4 + i * 4.2, -5.15, -4.85); sl(-8.4 + i * 4.2, 1.95, 2.25); }
  // 벽: 나무 기둥, 거울 창, 문, 소화전함
  const pp = (x, z, r, h, w = 0.16) => on(b, x, z, r, (b) => bx(b, 'wd', -w, w, 0, h, 0, 0.09, C2.D, 'flr')); for (const x of [-9.2, -2.4, 3.4, 8.9]) pp(x, 3.35, PI, ce(3.35)); for (const x of [-9.4, -3.3, 0.2, 3.1, 8.9]) pp(x, -6.25, 0, ce(-6.25));
  // 징두리의 움푹한 판과 세로 나무. 자리는 건물 x (긴 벽) · z (끝벽). 벽 바탕 0.012 → 판 0.018 → 세로 나무 0.024 → 윗단 0.03으로 6mm씩 띄움
  const lat = (x, z, r, sg, P, h) => on(b, x, z, r, (b) => { P.forEach(([m, n, open], i) => { const [p, q] = sg > 0 ? [m, n] : [-n, -m]; if (!open) pan(b, p + 0.07, q - 0.07, 0.19, 0.73, 0.018, C2.L, C2.N); if (h && i && P[i - 1][1] === m && !(open || P[i - 1][2])) fl(b, 'wd', (sg > 0 ? m : -m) - 0.05, (sg > 0 ? m : -m) + 0.05, 0.13, h, 0.024, C2.T); }); });
  const seg = (...v) => v.slice(1).map((q, i) => [v[i], q]);
  lat(0, 3.35, PI, -1, [...seg(-10.2, -9.36), [-9.04, -8.2], [-3.4, -2.56], ...seg(-2.24, -0.4, 1.4, 3.24), ...seg(3.56, 5.2, 6.95, 8.74), [9.06, 10.2]], ce(3.35)); lat(0, -6.25, 0, 1, [[-10.2, -9.56], ...seg(-9.24, -7.9, -6.4, -4.9, -3.46), ...seg(-3.14, -1.55, 0.04), ...seg(0.36, 1.65, 2.94), ...seg(3.26, 4.6, 5.95, 7.3, 8.74), [9.06, 10.2]], ce(-6.25));
  lat(-X, 0, L, -1, [[-6.1, -4.42], [-4.38, -3.06], [-3.04, -1.72], [0.12, 1.88], [1.92, 3.2]]); lat(X, 0, R, 1, [[-6.1, -4.85], [-4.85, -3.6], [0.1, 1.2]]);
  // 끝벽 윗선이 꺾이는 천장보다 낮은 네 모서리 · 2층 벽과 3층 벽 사이 틈 (계단 자리): 하늘이 새지 않게 막음
  yield; for (const s of [-1, 1]) { for (const [z0, z1, y0] of [[-4.45, -3.4, 3.1], [1.2, 1.88, 2.84]]) poly(b, 'pl', [[s * (X - 0.007), y0, z0], [s * (X - 0.007), y0, z1], [s * (X - 0.007), H3 + 0.01, z1], [s * (X - 0.007), H3 + 0.01, z0]], C2.W, [-s, 0, 0]); on(b, s * 6.1, -6.25, 0, (b) => bx(b, 'wd', -2.3, 2.3, -0.1, 0.03, 0, 0.045, C2.T, 'ftd')); }
  yield; on(b, -5.8, 3.35, PI, (b) => dark(b, 0, 4.6, 0.3, 1.5, { mull: 3, col: '#232c2f', z: 0.04 })); for (const [x, z, r] of [[6.1, 3.35, PI], [0.95, -6.25, 0]]) on(b, x, z, r, (b) => { bx(b, 'st', -0.16, 0.16, 0.92, 1.56, 0, 0.05, '#8b8f8c', 'flrtd'); fl(b, 'em', -0.04, 0.04, 1.44, 1.5, 0.057, '#ff2a20'); fl(b, 'gp', -0.13, 0.13, 0.95, 1.22, 0.057, '#b9bcba'); });
  yield; on(b, -0.6, 3.35, PI, (b) => { paper(b, 0, 1.0, 0.03, 0); paper(b, 0.3, 1.05, 0.03, 1); }); on(b, 1.85, -6.25, 0, (b) => paper(b, 0, 1.0, 0.03, 2));
  // 바깥쪽 끝벽: 초록 미닫이문 세 짝 (가운데만 닫힘, 양옆은 어두운 창고가 보임)
  yield; on(b, X, -1.75, R, (b) => { const F = '#c4915a', t = 2.25; for (const x of [-1.8, -0.6, 0.6, 1.8]) bx(b, 'wd', x - 0.04, x + 0.04, 0, t, 0, 0.09, F, 'flr'); bx(b, 'wd', -1.84, 1.84, t, t + 0.1, 0, 0.1, F, 'ftd'); fl(b, 'wd', -1.84, 1.84, t + 0.1, 3.0, 0.03, '#8a4a24'); for (let i = 0; i < 3; i++) fl(b, 'gp', -1.6 + i * 1.15, -0.7 + i * 1.15, t + 0.22, t + 0.55, 0.04, '#6d3a1c');
    // 문 안쪽 판들은 징두리 윗단(0.03)보다 앞에
    for (const s of [-1, 1]) { const p = s > 0 ? 0.64 : -1.76; fl(b, 'cm', p, p + 1.12, 0.3, t, 0.037, '#2a2723'); fl(b, 'wd', p, p + 1.12, 0, 0.3, 0.037, '#6f5a3c'); } fl(b, 'gp', 0.74, 1.62, 0.3, 1.95, 0.046, '#0c7a39'); for (let i = 1; i < 4; i++) { fl(b, 'cm', 0.74 + i * 0.22 - 0.004, 0.74 + i * 0.22 + 0.004, 0.3, 1.95, 0.053, '#084a23'); fl(b, 'cm', 0.74, 1.62, 0.3 + i * 0.41, 0.308 + i * 0.41, 0.053, '#084a23'); } b.grid('cl', K.LITE ? 5 : 9, 1, (u, v) => [lerp(-1.72, -1.15, u), lerp(0.05, 2.1, v), 0.068 + Math.sin(u * 22) * 0.018], (u, v) => [u, v], '#a51222');
    bx(b, 'wd', -0.56, 0.56, 0, 0.75, 0, 0.05, F, 'f'); fl(b, 'gp', -0.5, 0.5, 0.82, 2.14, 0.05, '#1f8f4c'); for (const s of [-1, 1]) bx(b, 'wd', s > 0 ? 0.5 : -0.56, s > 0 ? 0.56 : -0.5, 0.75, t, 0, 0.06, F, 'flr'); bx(b, 'wd', -0.5, 0.5, 0.75, 0.83, 0, 0.06, F, 'ft'); bx(b, 'wd', -0.5, 0.5, 2.13, t, 0, 0.06, F, 'fd'); paper(b, -0.1, 1.42, 0.058, 0); });
  exit(b, X - 0.09, 2.5, -4.35, R); on(b, X, -4.9, R, (b) => { paper(b, -0.3, 1.2, 0.03, 3); });
}

// ---------- 뒤채 강당 ----------
function* rear(b) {
  lintel(b, 'rear', 4.8);
  yield; for (const z of [-14, -12, -10, -8]) for (const x of [-2.4, 0, 2.4]) lamp(b, x, z, 1.2, 0.3, { y: 4.8, k: 0.35 }); // 3층 강당과 같은 등과 갈색 테
  yield; for (const x of [-1.42, 1.42]) b.sweep('wd', [[x, 4.74, -15.25], [x, 4.74, -6.5]], 0.09, 0.06, C2.BR); for (const z of [-12.3, -9.4]) b.sweep('wd', [[-4.25, 4.74, z], [4.25, 4.74, z]], 0.09, 0.06, C2.BR);
  const P = { S: 2, H: 4.6 }; for (const s of [-1, 1]) { pil(b, s * 4.25, -12.42, -s * L, P); pil(b, s * 4.25, -7.25, -s * L, P); pil(b, s * 4.25, -15.05, -s * L, { ...P, w: 0.3 }); }
  // 무대 뒤: 나무 판 · 화이트보드 · 붉은 커튼
  yield; on(b, 0, -15.25, 0, (b) => { fl(b, 'wd', -2.7, 2.7, 0.8, 3.5, 0.034, C2.D); bx(b, 'wd', -2.75, 2.75, 3.42, 3.56, 0, 0.09, C2.T, 'ftdlr'); for (let i = 0; i < 4; i++) pan(b, -2.6 + i * 1.32, -1.36 + i * 1.32, 0.9, 1.5, 0.041, C2.L, C2.N); bx(b, 'cm', -1.55, 1.55, 1.72, 3.1, 0.03, 0.06, '#c7cacb', 'flrtd'); fl(b, 'gp', -1.5, 1.5, 1.77, 3.05, 0.067, '#f2f4f3'); for (const s of [-1, 1]) b.grid('cl', K.LITE ? 7 : 14, 1, (u, v) => [s * lerp(1.75, 2.75, u), lerp(0.82, 3.42, v), 0.088 + Math.sin(u * 40) * 0.03], (u, v) => [u * 1.4, v], '#a51222', s < 0); });
  yield; on(b, 0, -6.5, PI, (b) => { fl(b, 'pl', -4.25, 4.25, 3.6, 4.6, 0.012, C2.W); fl(b, 'wd', -4.25, 4.25, 4.6, 4.8, 0.012, C2.BR); for (const x of [-2.4, -0.2, 2]) fl(b, 'wd', x - 0.07, x + 0.07, 3.6, 4.6, 0.022, C2.T); }); // 문 위: 2층 바깥 돌벽이 보이던 자리
  yield; on(b, 0, -6.5, PI, (b) => { door(b, -1.0, { S: 2, col: C2.cream }); door(b, 0.2, { S: 2, col: C2.cream }); fire(b, 1.45); }); for (const s of [-1, 1]) exit(b, s * 3, 2.75, -6.75, PI); on(b, -4.25, -13.7, L, (b) => dark(b, 0, 1.7, 1.0, 2.2, { mull: 1 })); on(b, 4.25, -13.7, R, (b) => dark(b, 0, 1.7, 1.0, 2.2, { mull: 1 }));
}
