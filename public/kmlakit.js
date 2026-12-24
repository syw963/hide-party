// 민사고 맵의 그리기 도구. 정우가 준 캠퍼스 3D 파일(민사고-캠퍼스-3D)의 도구를 그대로 옮긴 것: 기와지붕 · 창문 · 돌벽 · 나무 · 실내 벽 · 가구 · 재질 · 빛.
// 원본과 같은 모양 · 색 · 무늬가 나오게, 식과 숫자는 바꾸지 않았어요. 게임에 맞춘 것은 아래 셋뿐이에요.
//  · 무늬들을 한 묶음(텍스처 배열)에 넣고 면을 한 덩어리로 합쳐서, 폰이 그리기 명령 몇 번으로 끝내게 함
//  · 원본의 실시간 빛(해 · 하늘 · 주변 반사 · 필름 색감)을 같은 값의 가벼운 셰이더로 계산. 그림자는 맵을 처음 그릴 때 한 번만 찍음
//  · 실내 빛 지도(등 · 창에서 바닥으로 퍼지는 빛, 가구 밑 그늘)는 두 건물 × 세 층을 한 장에 구움
// 쓰는 곳: kmladeco.js(바깥 · 뼈대), kmlachung.js(충무관 안), kmladasan.js(다산관 안) · 민족교육관 맵 minjokdeco.js와 그 굽는 도구 tools/minjok
import * as THREE from './vendor/three.module.min.js';

export let LITE = false;
export const FONT = '"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif', SERIF = '"Nanum Myeongjo","AppleMyungjo","Noto Serif KR",Batang,serif';
export const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const sstep = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
let seed = 7;
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + rnd() * (b - a), pk = (a) => a[rnd() * a.length | 0];
export const seeded = (k, f) => { const o = seed; seed = k * 7919 + 13; f(); seed = o; }; // 구역별로 난수를 따로 돌림 (한 곳을 고쳐도 다른 곳이 안 바뀌게)
export function* seededG(k, it) { const o = seed; seed = k * 7919 + 13; try { yield* it; } finally { seed = o; } } // 쉬엄쉬엄 짓는 것(function*)용
export const hash2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
export function vnoise(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v); }
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const colC = new Map(), _co = new THREE.Color();
export const Col = (c) => { let q = colC.get(c); if (!q) { _co.set(c); q = [_co.r, _co.g, _co.b]; colC.set(c, q); } return q; };
export const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const texOf = (c, rep, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
export const path = (g, P, close = true) => { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
// 가장자리를 번지게 그리기: 작게 그렸다가 두 번에 나눠 키움 (사파리 · 아이폰은 그림판의 filter가 안 돼서)
export function softly(g, r, al, f) {
  const W = g.canvas.width, H = g.canvas.height, k = Math.max(1, r * 1.3), big = cv(Math.ceil(W / k) + 1, Math.ceil(H / k) + 1), a = big.getContext('2d'), j = Math.max(1, k / 3), mid = cv(Math.ceil(W / j) + 3, Math.ceil(H / j) + 3), b = mid.getContext('2d');
  a.scale(1 / k, 1 / k); f(a); b.imageSmoothingQuality = 'high'; b.drawImage(big, 0, 0, big.width * k / j, big.height * k / j);
  g.save(); g.globalAlpha = al; g.imageSmoothingQuality = 'high'; g.drawImage(mid, 0, 0, mid.width * j, mid.height * j); g.restore(); big.width = mid.width = 1;
}
const paint = (n, f, h = n) => { const c = cv(n, h), g = c.getContext('2d', { willReadFrequently: true }); f(g, n, h); return c; };

// ───────── 바깥 무늬 (원본 그대로) ─────────
const OT = {
  tile: () => paint(256, (g, n) => { g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) { const x = i * 64, gr = g.createLinearGradient(x, 0, x + 64, 0); [[0, '#4c4c4c'], [.1, '#8a8a8a'], [.26, '#f6f6f6'], [.42, '#c2c2c2'], [.52, '#555'], [.62, '#6e6e6e'], [.8, '#8f8f8f'], [1, '#4c4c4c']].forEach(([a, b]) => gr.addColorStop(a, b)); g.fillStyle = gr; g.fillRect(x, 0, 64, 256); for (let j = 0; j < 4; j++) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, j * 64, 64, 5); g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(x, j * 64 + 5, 64, 7); } } }),
  raft: () => paint(64, (g, n) => { g.fillStyle = '#8f8f8f'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.fillRect(8, 0, 26, 64); g.fillStyle = '#c8c8c8'; g.fillRect(34, 0, 6, 64); }),
  brick: () => paint(256, (g, n) => { g.fillStyle = '#cfc4ba'; g.fillRect(0, 0, 256, 256); for (let j = 0; j < 16; j++) for (let i = -1; i < 8; i++) { const v = 200 + rnd() * 55 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14); } }),
  stone: () => paint(256, (g, n) => { g.fillStyle = '#ddd'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 1500; i++) { const v = 170 + rnd() * 85 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(rnd() * 256, rnd() * 256, rr(1, 9), rr(4, 60)); } }),
  rub: () => paint(512, (g, n) => { g.fillStyle = '#6f6c64'; g.fillRect(0, 0, n, n); let y = 0; const hs = [70, 60, 66, 58, 72, 62, 64, 60]; hs.forEach((h, j) => { let x = -((j * 37) % 60); while (x < n) { const w = rr(46, 104); for (const X of [x, x - n, x + n]) { const v = 176 + rnd() * 62 | 0, q = () => rr(-4, 4); g.fillStyle = `rgb(${v},${v - 2},${v - 8})`; g.beginPath(); g.moveTo(X + 4 + q(), y + 4 + q() * .6); g.lineTo(X + w - 4 + q(), y + 4 + q() * .6); g.lineTo(X + w - 4 + q(), y + h - 4 + q() * .6); g.lineTo(X + 4 + q(), y + h - 4 + q() * .6); g.closePath(); g.fill(); g.strokeStyle = 'rgba(255,255,250,.35)'; g.lineWidth = 2; g.stroke(); } x += w; } y += h; }); for (let i = 0; i < 2600; i++) { const v = rnd() < .5 ? 60 : 235; g.fillStyle = `rgba(${v},${v},${v - 10},.13)`; g.beginPath(); g.arc(rnd() * n, rnd() * n, rr(.6, 5), 0, 7); g.fill(); } }),
  plain: () => paint(8, (g, n) => { g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); }),
};
// ───────── 만들기 도구 (원본 그대로) ─────────
export class Builder { constructor() { this.b = {}; this.M = new THREE.Matrix4(); this.st = []; }
  buf(k) { return this.b[k] || (this.b[k] = { p: [], n: [], c: [], u: [], l: [], i: [], v: 0 }); }
  at(x, y, z, r, f) { this.st.push(this.M.clone()); this.M.multiply(new THREE.Matrix4().makeRotationY(r).setPosition(x, y, z)); f(this); this.M = this.st.pop(); return this; }
  vert(B, p, n, c, u, l) { const a = V(...p).applyMatrix4(this.M), q = V(...n).transformDirection(this.M); B.p.push(a.x, a.y, a.z); B.n.push(q.x, q.y, q.z); B.c.push(...c); B.u.push(...u); B.l.push(...l); return B.v++; }
  quad(k, a, b, c, d, col, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], l = [0, 1]) { const B = this.buf(k), n = V(...b).sub(V(...a)).cross(V(...d).sub(V(...a))); if (n.lengthSq() < 1e-9) n.copy(V(...c).sub(V(...b)).cross(V(...d).sub(V(...b)))); n.normalize(); const N = [n.x, n.y, n.z], C = Array.isArray(col) ? col : Col(col), i = [a, b, c, d].map((p, j) => this.vert(B, p, N, C, uv[j], l)); B.i.push(i[0], i[1], i[2], i[0], i[2], i[3]); return this; }
  box(k, x0, x1, y0, y1, z0, z1, col, s = 1, o = {}) { const C = Col(col), q = (a, b, c, d, w, h) => this.quad(k, a, b, c, d, C, [[0, 0], [w / s, 0], [w / s, h / s], [0, h / s]]); const X = x1 - x0, Y = y1 - y0, Z = z1 - z0;
    q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], X, Y); q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], X, Y); q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], Z, Y); q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], Z, Y); if (!o.noTop) q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], X, Z); if (o.bottom) q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], X, Z); return this; }
  grid(k, nu, nv, f, uvf, col, flip = false) { const B = this.buf(k), C = Array.isArray(col) ? col : Col(col), id = [], e = 1e-3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = f(u, v), pu = V(...f(Math.min(1, u + e), v)).sub(V(...f(Math.max(0, u - e), v))), pv = V(...f(u, Math.min(1, v + e))).sub(V(...f(u, Math.max(0, v - e)))); let n = pu.cross(pv); if (n.lengthSq() < 1e-14) n.set(0, 1, 0); n.normalize(); if (flip) n.negate(); id.push(this.vert(B, p, [n.x, n.y, n.z], C, uvf(u, v), [0, 1])); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = id[j * (nu + 1) + i], b = id[j * (nu + 1) + i + 1], c = id[(j + 1) * (nu + 1) + i], d = id[(j + 1) * (nu + 1) + i + 1]; flip ? B.i.push(a, c, b, b, c, d) : B.i.push(a, b, c, b, d, c); } return this; }
  // 폴리라인을 따라 각재(용마루·추녀마루)
  sweep(k, P, w, h, col) { const A = P.map(p => V(...p)), up = V(0, 1, 0); for (let i = 0; i < A.length - 1; i++) { const a = A[i], b = A[i + 1], t = b.clone().sub(a).normalize(), s = t.clone().cross(up).normalize().multiplyScalar(w / 2), n = s.clone().cross(t).normalize().multiplyScalar(h), q = (p, x, y) => { const r = p.clone().addScaledVector(s, x).addScaledVector(n, y); return [r.x, r.y, r.z]; };
      this.quad(k, q(a, 1, -.4), q(b, 1, -.4), q(b, 1, 1), q(a, 1, 1), col); this.quad(k, q(b, -1, -.4), q(a, -1, -.4), q(a, -1, 1), q(b, -1, 1), col); this.quad(k, q(a, 1, 1), q(b, 1, 1), q(b, -1, 1), q(a, -1, 1), col); if (i === 0) this.quad(k, q(a, -1, -.4), q(a, 1, -.4), q(a, 1, 1), q(a, -1, 1), col); if (i === A.length - 2) this.quad(k, q(b, 1, -.4), q(b, -1, -.4), q(b, -1, 1), q(b, 1, 1), col); } return this; }
  cyl(k, x, z, y0, y1, r0, r1, col, n = 10) { const C = Col(col); return this.grid(k, n, 1, (u, v) => { const a = -u * Math.PI * 2, r = lerp(r0, r1, v); return [x + Math.cos(a) * r, lerp(y0, y1, v), z + Math.sin(a) * r]; }, (u, v) => [u * 2, v], C).cap(k, x, z, y1, r1, C, n); }
  cap(k, x, z, y, r, C, n) { const B = this.buf(k), c = this.vert(B, [x, y, z], [0, 1, 0], C, [.5, .5], [0, 1]), id = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; id.push(this.vert(B, [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [0, 1, 0], C, [.5, .5], [0, 1])); } for (let i = 0; i < n; i++) B.i.push(c, id[i + 1], id[i]); return this; }
  tri(k, a, b, c, col, uv) { return this.quad(k, a, b, c, c, col, uv || [[0, 0], [1, 0], [.5, 1], [.5, 1]]); }
}
Builder.prototype.disc = function (k, x, y, z, r, col) { const B = this.buf(k), C = Col(col), n = 20, c = this.vert(B, [x, y, z], [0, 0, 1], C, [0, 0], [0, 1]), id = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; id.push(this.vert(B, [x + Math.cos(a) * r, y + Math.sin(a) * r, z], [0, 0, 1], C, [0, 0], [0, 1])); } for (let i = 0; i < n; i++) B.i.push(c, id[i], id[i + 1]); return this; };
export const NAVY = '#2c4866', CHAR = '#3a3b40', TEAL = '#2b536d', WHITE = '#e9e8e3', GL = '#33424f';
/* 한식 지붕.  L,W: 처마 절반 길이·폭 / G: 합각까지 절반 길이 / f: 합각이 시작되는 높이 비율(1=우진각·모임)
   H: 높이, lift: 추녀 들림, cut: 중간까지만(눈썹지붕), wall: 벽선까지 들어간 거리 */
export function giwa(b, { L, W, G, H: hh, f = .32, y = 0, lift = .8, rl = .55, cut = 1, col = NAVY, ridge = '#eef0f0', soff = '#efeee9', gable = '#e6cf9c', over = 1.9, emblem = 0, rw = .5, gwin = 0, cu = .42, gab = 1 }) {
  const pr = t => hh * ((1 - cu) * t + cu * t * t), Lx = t => f >= 1 ? L - (L - G) * t : t <= f ? L - (L - G) * t / f : G;
  const up = (u, t) => lift * Math.pow(Math.abs(u), 3.2) * (1 - t) * (1 - t) + rl * Math.pow(Math.abs(u), 4) * t;
  const F = (s, u, t) => { const q = 2 * u - 1; return [s * q * Lx(t), y + pr(t) + up(q, t), s * W * (1 - t)]; }, S = (s, u, t) => { const q = 2 * u - 1; return [s * Lx(t), y + pr(t) + up(q, t), -s * q * W * (1 - t)]; };
  const fh2 = .3, C = Col(col), sl = Math.hypot(W, hh), sT = Math.min(cut, f >= 1 ? 1 : f), nT = Math.max(2, Math.round((LITE ? 6 : 9) * cut));
  for (const s of [1, -1]) { b.grid('roof', LITE ? 10 : 18, nT, (u, v) => F(s, u, v * cut), (u, v) => [(2 * u - 1) * Lx(v * cut) / 1.5, v * cut * sl / 1.7], C);
    b.grid('roof', LITE ? 8 : 14, Math.max(2, Math.round(nT * sT / cut)), (u, v) => S(s, u, v * sT), (u, v) => [(2 * u - 1) * W * (1 - v * sT) / 1.5, v * sT * sl / 1.7], C);
    // 처마 끝·서까래
    const fh = .34, inF = (u, v) => { const p = F(s, u, 0), q = 2 * u - 1; return [lerp(p[0], s * q * (L - over), v), lerp(p[1] - fh, y - .12, v), lerp(p[2], s * (W - over), v)]; }, inS = (u, v) => { const p = S(s, u, 0), q = 2 * u - 1; return [lerp(p[0], s * (L - over), v), lerp(p[1] - fh, y - .12, v), lerp(p[2], -s * q * (W - over), v)]; };
    b.grid('raft', LITE ? 10 : 18, 1, inF, (u, v) => [(2 * u - 1) * L / .62, v], soff, true); b.grid('raft', LITE ? 8 : 14, 1, inS, (u, v) => [(2 * u - 1) * W / .62, v], soff, true);
    const fc = C.map(v => v * .55 + .1); b.grid('wall', LITE ? 10 : 18, 1, (u, v) => { const p = F(s, u, 0); return [p[0], p[1] - fh * (1 - v), p[2]]; }, () => [0, 0], fc); b.grid('wall', LITE ? 8 : 14, 1, (u, v) => { const p = S(s, u, 0); return [p[0], p[1] - fh * (1 - v), p[2]]; }, () => [0, 0], fc); }
  // 마루
  const hipTop = Math.min(cut, f), R = (fn, a, z, n) => Array.from({ length: n + 1 }, (_, i) => fn(lerp(a, z, i / n)));
  for (const sx of [1, -1]) for (const sz of [1, -1]) { const pt = t => { const X = Lx(t); return [sx * X, y + pr(t) + up(1, t) + .04, sz * W * (1 - t)]; }; b.sweep('wall', R(pt, 0, hipTop, 6), rw, rw * 1.05, ridge); if (cut === 1 && f < 1) b.sweep('wall', R(pt, f, 1, 7), rw * 1.1, rw * 1.25, ridge); }
  if (cut === 1 && G > .2) { b.sweep('wall', R(u => { const p = F(1, u, 1); return [p[0], p[1] + .05, 0]; }, 0, 1, 12), rw * 1.35, rw * 1.9, ridge); if (f < 1) for (const s of [1, -1]) { const p = F(1, s > 0 ? 1 : 0, 1); b.box('wall', p[0] - .3, p[0] + .3, p[1] + rw * 1.5, p[1] + rw * 1.5 + .62 * rw * 1.8, -.3, .3, '#2c2f34'); b.box('wall', Math.min(p[0] - s * .62, p[0] - s * .1), Math.max(p[0] - s * .62, p[0] - s * .1), p[1] + rw * 1.6, p[1] + rw * 1.6 + .5 * rw * 1.8 * .7, -.22, .22, '#2c2f34'); } }
  if (cut === 1 && G <= .2) b.cyl('wall', 0, 0, y + hh, y + hh + 1.1, .42, .12, ridge, 8);
  // 합각
  if (gab && cut === 1 && f < 1) for (const s of [1, -1]) { const x = s * (G - .75), w = W * (1 - f), y0 = y + pr(f) - .5, n = 8; for (let i = 0; i < n; i++) for (const q of [1, -1]) { const a = i / n, c = (i + 1) / n, ta = f + (1 - f) * a, tc = f + (1 - f) * c, za = q * w * (1 - a), zc = q * w * (1 - c), ya = y + pr(ta) - .05, yc = y + pr(tc) - .05; const P = [[x, y0, za], [x, y0, zc], [x, yc, zc], [x, ya, za]]; s * q > 0 ? b.quad('wall', P[0], P[1], P[2], P[3], gable) : b.quad('wall', P[1], P[0], P[3], P[2], gable); }
    const gh = pr(1) - pr(f), ey = y + pr(f) + gh * .42; if (emblem) b.at(x, ey, 0, s * Math.PI / 2, b => { b.disc('wall', 0, 0, .06, emblem, '#5b5b58'); b.disc('wall', 0, 0, .1, emblem * .72, '#d8c690'); b.disc('wall', 0, 0, .13, emblem * .34, '#5b5b58'); });
    if (gwin) b.at(x, y + pr(f) + .25, 0, s * Math.PI / 2, b => { for (let i = -gwin; i <= gwin; i++) if (i) pane(b, i * w * .2 / 1, .55, .9, 1.1, 0, 1, '#4a5058'); }); }
  return b; }
// 창 하나 (면을 +z로 보고, 아래 가운데가 x,y)
export function pane(b, x, y, w, h, z = 0, litK = 1, fr = '#c9ccce', gl = GL, mull = 0) { b.quad('wall', [x - w / 2 - .1, y - .1, z + .04], [x + w / 2 + .1, y - .1, z + .04], [x + w / 2 + .1, y + h + .1, z + .04], [x - w / 2 - .1, y + h + .1, z + .04], fr); b.quad('glass', [x - w / 2, y, z + .08], [x + w / 2, y, z + .08], [x + w / 2, y + h, z + .08], [x - w / 2, y + h, z + .08], gl, undefined, [rnd(), litK]);
  for (let i = 1; i <= mull; i++) { const X = x - w / 2 + w * i / (mull + 1); b.quad('wall', [X - .05, y, z + .1], [X + .05, y, z + .1], [X + .05, y + h, z + .1], [X - .05, y + h, z + .1], fr); } }
// 상자의 네 면 중 하나에 창 띠를 단다. face: f(+z) b(-z) r(+x) l(-x)
export function face(b, B, fc, fn) { const [x0, x1, z0, z1] = B, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; const A = { f: [cx, z1, 0, x1 - x0], b: [cx, z0, Math.PI, x1 - x0], r: [x1, cz, Math.PI / 2, z1 - z0], l: [x0, cz, -Math.PI / 2, z1 - z0] }[fc]; b.at(A[0], 0, A[1], A[2], b => fn(b, A[3])); }
export const row = (b, B, fcs, y, h, bay, wr, o = {}) => [...fcs].forEach(fc => face(b, B, fc, (b, len) => { const n = Math.max(1, Math.round((len - (o.m || 0) * 2) / bay)), p = (len - (o.m || 0) * 2) / n; for (let i = 0; i < n; i++) { const x = -len / 2 + (o.m || 0) + p * (i + .5); if (o.skip && o.skip(i, n, fc)) continue; pane(b, x, y, p * wr, h, 0, o.lit ?? 1, o.fr, o.gl, o.mull || 0); } if (o.col) for (let i = 0; i <= n; i++) { const x = -len / 2 + (o.m || 0) + p * i; b.box('wall', x - o.cw / 2, x + o.cw / 2, o.c0, o.c1, 0, .28, o.col); } }));
export function car(b, x, z, r, col, bus) { b.at(x, 0, z, r, b => { if (bus) { b.box('wall', -5.4, 5.4, .45, 3.1, -1.25, 1.25, '#f0f1f2'); row(b, [-5.4, 5.4, -1.25, 1.25], 'fblr', 1.6, .95, 1.5, .88, { fr: '#22282e', gl: '#22303a', lit: 0 }); b.box('wall', -5.42, 5.42, .8, 1.1, -1.27, 1.27, '#2f6fae'); } else { b.box('wall', -2.2, 2.2, .35, .95, -.9, .9, col); b.box('wall', -1.35, 1.25, .95, 1.45, -.78, .78, '#20282f'); b.box('wall', -1.05, .95, 1.42, 1.5, -.74, .74, col); } for (const X of bus ? [-3.6, 3.4] : [-1.4, 1.4]) b.box('wall', X - .33, X + .33, 0, .62, bus ? -1.28 : -.93, bus ? 1.28 : .93, '#15171a'); }); }
// ───────── 나무 (원본 그대로, 봄) ─────────
const leafTex = kind => { const small = kind === 'small', c = cv(small && !LITE ? 512 : 256), g = c.getContext('2d'); if (small) { // 가까이서 보는 산울타리 · 덤불용: 원본 잎 그림을 더 잘고 빽빽하게
    g.scale(c.width / 256, c.width / 256); for (let i = 0; i < 1500; i++) { const a = rnd() * 6.3, r = Math.sqrt(rnd()) * 112, v = (i < 500 ? 90 : 130) + rnd() * 120 | 0; g.fillStyle = `rgb(${v},${v},${v * .9 | 0})`; g.beginPath(); g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, rr(3, 6.4), rr(1.8, 3.6), rnd() * 6, 0, 7); g.fill(); } }
  else if (kind === 'leaf') for (let i = 0; i < 210; i++) { const a = rnd() * 6.3, r = Math.sqrt(rnd()) * 106, v = 120 + rnd() * 135 | 0; g.fillStyle = `rgb(${v},${v},${v * .92 | 0})`; g.beginPath(); g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, rr(6, 13), rr(4, 8), rnd() * 6, 0, 7); g.fill(); }
  else for (let i = 0; i < 620; i++) { const a = rnd() * 6.3, r = Math.sqrt(rnd()) * 86, v = 105 + rnd() * 150 | 0, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, b = a + rr(-.7, .7); g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = rr(1.6, 3.8); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * 28, y + Math.sin(b) * 28); g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(0, 0, 14, 14); return texOf(c); };
export function cardGeo(list, trunk, core) { const p = [], n = [], u = [], c = [], ix = []; let v = 0; const up = V(0, 1, 0);
  list.forEach(({ p: q, s, d, sh, t = 1, a = 0, flat }) => { const D = V(...d).normalize(), F = D.clone().add(V(rr(-.5, .5), rr(-.5, .5), rr(-.5, .5)).multiplyScalar(flat ? .35 : 1)).normalize(), R = F.clone().cross(Math.abs(F.y) > .95 ? V(1, 0, 0) : up).normalize(), T = R.clone().cross(F), ro = rnd() * 6.3, r2 = R.clone().multiplyScalar(Math.cos(ro)).addScaledVector(T, Math.sin(ro)), t2 = R.clone().multiplyScalar(-Math.sin(ro)).addScaledVector(T, Math.cos(ro)); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => { const P = V(...q).addScaledVector(r2, x * s / 2).addScaledVector(t2, y * s / 2 * t), nn = D.clone().multiplyScalar(1.1).addScaledVector(r2, x * .35).addScaledVector(t2, y * .35).normalize(); p.push(P.x, P.y, P.z); n.push(nn.x, nn.y, nn.z); u.push(.06 + (x + 1) * .216 + a * .5, (y + 1) / 2); c.push(sh, sh, sh); }); ix.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; });
  const add = (g, f) => { const P = g.attributes.position, N = g.attributes.normal, I = g.index ? [...g.index.array] : Array.from({ length: P.count }, (_, i) => i); for (let i = 0; i < P.count; i++) { p.push(P.getX(i), P.getY(i), P.getZ(i)); n.push(N.getX(i), N.getY(i), N.getZ(i)); u.push(.01, .98); c.push(...f(P.getY(i))); } I.forEach(i => ix.push(i + v)); v += P.count; };
  if (trunk) { const g = new THREE.CylinderGeometry(trunk[1] * .6, trunk[1], trunk[0], 5, 1, true); g.translate(0, trunk[0] / 2, 0); add(g, () => [.2, .16, .24]); } (core || []).forEach(([x, y, z, a, b, sh]) => { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(a, b, a); g.translate(x, y, z); add(g, () => [sh, sh, sh]); });
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); G.setIndex(ix); return G; }
export const ball = (n, cx, cy, cz, a, b, s, dk = .5) => Array.from({ length: n }, (_, i) => { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), f = i * 2.39996 + rnd() * .5, k = rr(.72, 1), d = [Math.cos(f) * r, y, Math.sin(f) * r]; return { p: [cx + d[0] * a * k, cy + d[1] * b * k, cz + d[2] * a * k], d: [d[0], d[1] * a / b + .25, d[2]], s: s * rr(.85, 1.2), sh: dk + (1 - dk) * (y * .5 + .5) * rr(.85, 1.1) }; });
export const GEO = {
  dec: () => cardGeo(ball(LITE ? 14 : 22, 0, .62, 0, .36, .34, .4), [.5, .035], [[0, .6, 0, .27, .26, .32]]),
  big: () => cardGeo([...ball(30, 0, .66, 0, .34, .28, .3), ...ball(14, .22, .52, .1, .22, .18, .27), ...ball(14, -.2, .5, -.12, .23, .19, .27), ...ball(10, .02, .5, .26, .2, .16, .25)], [.5, .032], [[0, .64, 0, .27, .22, .34], [.2, .52, .1, .15, .12, .3], [-.18, .5, -.1, .16, .13, .3]]),
  con: w => { let L = []; for (let i = 0; i < 8; i++) { const t = i / 8, r = .25 * (1 - t) + .02, n = Math.max(3, Math.round(7 * (1 - t))), y = .14 + t * .8; for (let j = 0; j < n; j++) { const a = j / n * 6.28 + i * .9; L.push({ p: [Math.cos(a) * r * .7, y, Math.sin(a) * r * .7], d: [Math.cos(a), .75, Math.sin(a)], s: .13 + .23 * (1 - t), sh: (.62 + .38 * t) * rr(.8, 1.1) }); } } return cardGeo(L, [.9, .022], [[0, .4, 0, .12, .3, .3]]); },
  col: w => { let L = []; for (let i = 0; i < 10; i++) { const t = i / 10, r = .17 * (1 - t * t) + .02, n = Math.max(3, Math.round(6 * (1 - t * .7))), y = .12 + t * .84; for (let j = 0; j < n; j++) { const a = j / n * 6.28 + i * 1.1; L.push({ p: [Math.cos(a) * r * .65, y, Math.sin(a) * r * .65], d: [Math.cos(a), .4, Math.sin(a)], s: .1 + .17 * (1 - t), sh: (.65 + .35 * t) * rr(.8, 1.1) }); } } return cardGeo(L, [.95, .016], [[0, .4, 0, .08, .32, .36]]); },
  pine: w => { let L = [...ball(14, 0, .86, 0, .3, .1, .26, .55), ...ball(12, .27, .7, .08, .23, .08, .24, .5), ...ball(12, -.25, .66, -.12, .25, .08, .24, .5), ...ball(10, .02, .62, .28, .2, .07, .22, .5), ...ball(9, .08, .56, -.3, .2, .07, .22, .45)]; L.forEach(c => c.sh = Math.min(1.1, c.sh + .15)); return cardGeo(L, null, [[0, .85, 0, .2, .06, .35], [.26, .69, .08, .15, .045, .3], [-.24, .65, -.12, .16, .045, .3]]); },
  // 나무 바로 밑에서 보는 소나무: 원본과 같은 다섯 뭉치를 더 잘고 빽빽한 솔잎으로
  near: () => { const q = LITE ? .55 : 1, e = LITE ? 1.35 : 1, n = v => Math.round(v * q), L = [...ball(n(56), 0, .86, 0, .3, .1, .16 * e, .55), ...ball(n(44), .27, .7, .08, .23, .08, .15 * e, .5), ...ball(n(44), -.25, .66, -.12, .25, .08, .15 * e, .5), ...ball(n(36), .02, .62, .28, .2, .07, .14 * e, .5), ...ball(n(34), .08, .56, -.3, .2, .07, .14 * e, .45)]; L.forEach(c => c.sh = Math.min(1.1, c.sh + .15)); return cardGeo(L, null, [[0, .85, 0, .2, .06, .35], [.26, .69, .08, .15, .045, .3], [-.24, .65, -.12, .16, .045, .3], [.02, .61, .27, .13, .04, .3], [.08, .55, -.28, .13, .04, .28]]); },
  // 숨는 덤불: 겉잎만 보이게 (안에 들어간 사람은 밖이 보이고, 밖에서는 안이 안 보임)
  bush: () => { const L = [...ball(LITE ? 70 : 150, 0, .02, 0, .98, .94, LITE ? .5 : .4, .6), ...ball(LITE ? 30 : 60, 0, 0, 0, .84, .8, .5, .4)].filter(c => c.p[1] > -.5), g = cardGeo(L, null, [[0, -.02, 0, .8, .8, .2]]), I = g.index.array; for (let i = 0; i < L.length * 6; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } return g; },
  // 가지가 빽빽한 잣나무(사진 속 큰 나무)
  fat: w => { let L = [...ball(46, 0, .58, 0, .34, .4, .2, .5), ...ball(16, .16, .42, .12, .24, .2, .18, .5), ...ball(16, -.15, .4, -.12, .24, .2, .18, .5)]; return cardGeo(L, [.4, .03], [[0, .56, 0, .26, .32, .32]]); },
  mound: w => { let L = [...ball(110, 0, .02, 0, 1, .96, .42, .66), ...ball(40, 0, 0, 0, .8, .78, .5, .4)].filter(c => c.p[1] > -.4); return cardGeo(L, null, [[0, -.12, 0, .66, .62, .22]]); },
  puff: w => { let L = [...ball(90, 0, 0, 0, .98, .92, .34, .5), ...ball(26, 0, -.1, 0, .72, .6, .4, .35)]; return cardGeo(L, null, [[0, -.05, 0, .74, .62, .2]]); },
};

// ───────── 게임 맵에 맞추는 도구 ─────────
// 굽은 둥근 줄기: 점 P를 따라 굵기 R[i]
export function trunk(b, k, P, R, col, n = 8) { const m = P.length - 1, at = v => { const q = Math.min(m - 1e-6, v * m), i = q | 0, t = q - i, a = P[Math.max(0, i - 1)], p = P[i], c = P[i + 1], d = P[Math.min(m, i + 2)], cr = j => .5 * (2 * p[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * p[j] + 4 * c[j] - d[j]) * t * t + (3 * p[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); return [cr(0), cr(1), cr(2), lerp(R[i], R[i + 1], t)]; }; return b.grid(k, n, m * 2, (u, v) => { const q = at(v), e = 1e-2, w = at(Math.min(1, v + e)), o = at(Math.max(0, v - e)), T = V(w[0] - o[0], w[1] - o[1], w[2] - o[2]).normalize(), X = (Math.abs(T.y) > .5 ? V(1, 0, 0) : V(0, 1, 0)).cross(T).normalize(), Y = T.clone().cross(X), a = -u * 6.28319, c = Math.cos(a) * q[3], d = Math.sin(a) * q[3]; return [q[0] + X.x * c + Y.x * d, q[1] + X.y * c + Y.y * d, q[2] + X.z * c + Y.z * d]; }, (u, v) => [u, v * m * .8], col); }
// 다른 도구 상자 T의 것을 b에 옮겨 담음
export function pour(b, T) { for (const k in T.b) { const s = T.b[k], d = b.buf(k), v = d.v; for (const q of ['p', 'n', 'c', 'u', 'l']) for (const x of s[q]) d[q].push(x); for (const i of s.i) d.i.push(i + v); d.v += s.v; } return b; }
// 위에서 본 네모 [x0, x1, z0, z1] 안에 든 것을 잘라 냄 (높이 y0 ~ y1 안의 것만): 옆 건물에 파묻히는 지붕, 뛰어내리는 창 앞의 처마
export function cutRect(b, x0, x1, z0, z1, y0 = -99, y1 = 99) {
  const PL = [[0, 1, x0], [0, -1, x1], [2, 1, z0], [2, -1, z1]]; // [축, 부호, 자리]: 부호 × (값 - 자리) < 0 이면 바깥
  for (const k in b.b) { const B = b.b[k], n = B.i.length, I = [], cn = B.c.length / Math.max(1, B.v);
    const get = (i) => [B.p[i * 3], B.p[i * 3 + 1], B.p[i * 3 + 2], B.n[i * 3], B.n[i * 3 + 1], B.n[i * 3 + 2], B.u[i * 2], B.u[i * 2 + 1], ...B.c.slice(i * cn, i * cn + cn), B.l[i * 2], B.l[i * 2 + 1]];
    const put = (v) => { B.p.push(v[0], v[1], v[2]); B.n.push(v[3], v[4], v[5]); B.u.push(v[6], v[7]); for (let q = 0; q < cn; q++) B.c.push(v[8 + q]); B.l.push(v[8 + cn], v[9 + cn]); return B.v++; };
    const split = (P, [ax, s, at]) => { const A = [], C = []; for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length], da = s * (a[ax] - at), dc = s * (c[ax] - at); (da < 0 ? A : C).push(a); if (da < 0 !== dc < 0) { const t = da / (da - dc), m = a.map((v, q) => v + (c[q] - v) * t); A.push(m); C.push(m); } } return [A, C]; };
    for (let i = 0; i < n; i += 3) { const id = [B.i[i], B.i[i + 1], B.i[i + 2]], X = id.map((q) => B.p[q * 3]), Y = id.map((q) => B.p[q * 3 + 1]), Z = id.map((q) => B.p[q * 3 + 2]);
      if (Math.max(...X) <= x0 || Math.min(...X) >= x1 || Math.max(...Z) <= z0 || Math.min(...Z) >= z1 || Math.min(...Y) > y1 || Math.max(...Y) < y0) { I.push(...id); continue; }
      let P = id.map(get); for (const pl of PL) { if (P.length < 3) break; const [A, C] = split(P, pl); if (A.length >= 3) { const v = A.map(put); for (let q = 1; q + 1 < v.length; q++) I.push(v[0], v[q], v[q + 1]); } P = C; } }
    B.i = I; }
  return b;
}
const speck = (g, n, h, k, a, b, r0, r1, al) => { for (let i = 0; i < k; i++) { const v = rr(a, b) | 0; g.fillStyle = `rgba(${v},${v},${v},${al})`; g.beginPath(); g.arc(rnd() * n, rnd() * h, rr(r0, r1), 0, 7); g.fill(); } };
const IT = {
  plain: () => paint(8, (g, n) => { g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); }),
  plaster: () => paint(256, (g, n) => { g.fillStyle = '#f7f7f7'; g.fillRect(0, 0, n, n); speck(g, n, n, 900, 215, 255, 1, 7, .10); }),
  rough: () => paint(256, (g, n) => { g.fillStyle = '#ececec'; g.fillRect(0, 0, n, n); speck(g, n, n, 5200, 170, 255, .6, 2.6, .30); }),
  wood: () => paint(512, (g, n) => { g.fillStyle = '#e2e2e2'; g.fillRect(0, 0, n, n); for (let i = 0; i < 420; i++) { const y = rnd() * n, v = rr(150, 250) | 0, a = rr(2, 9), p = rnd() * 6, w = rr(.5, 2.6); g.strokeStyle = `rgba(${v},${v - 6},${v - 14},.30)`; g.lineWidth = w; for (const o of [-n, 0, n]) { g.beginPath(); for (let x = 0; x <= n; x += 32) g.lineTo(x, y + o + Math.sin(x / n * 6.2832 + p) * a); g.stroke(); } } }),
  strip: () => paint(512, (g, n) => { for (let j = 0; j < 16; j++) { let x = -rr(0, 200); while (x < n) { const w = rr(120, 330), v = rr(206, 250) | 0; g.fillStyle = `rgb(${v},${v - 5},${v - 14})`; g.fillRect(x, j * 32, w, 32); for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(110,80,40,.07)`; g.fillRect(x, j * 32 + rnd() * 30, w, 1.5); } g.fillStyle = 'rgba(60,40,20,.35)'; g.fillRect(x, j * 32, 1.5, 32); x += w; } g.fillStyle = 'rgba(60,40,20,.30)'; g.fillRect(0, j * 32, n, 1.4); } }),
  terrazzo: () => paint(512, (g, n) => { g.fillStyle = '#d9d8d3'; g.fillRect(0, 0, n, n); speck(g, n, n, 5200, 120, 255, .7, 3.4, .55); g.fillStyle = 'rgba(70,68,64,.55)'; g.fillRect(0, 0, n, 2); g.fillRect(0, 0, 2, n); }),
  granite: () => paint(512, (g, n) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const v = 214 + (i * 3 + j * 5) % 4 * 6; g.fillStyle = `rgb(${v},${v},${v - 2})`; g.fillRect(i * 256, j * 256, 256, 256); } speck(g, n, n, 9000, 90, 255, .5, 1.7, .40); g.fillStyle = 'rgba(60,60,58,.55)'; for (const p of [0, 256]) { g.fillRect(0, p, n, 2); g.fillRect(p, 0, 2, n); } }),
  vinyl: () => paint(256, (g, n) => { g.fillStyle = '#ededed'; g.fillRect(0, 0, n, n); speck(g, n, n, 1600, 200, 255, 1, 6, .12); }),
  carpet: () => paint(256, (g, n) => { g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, n, n); speck(g, n, n, 15000, 140, 255, .5, 1.4, .35); }),
  tile: () => paint(256, (g, n) => { g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, n, n); speck(g, n, n, 1500, 120, 190, .6, 1.3, .35); g.fillStyle = 'rgba(120,120,118,.45)'; g.fillRect(0, 0, n, 2); g.fillRect(0, 0, 2, n); }),
  brick: () => paint(256, (g, n) => { g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const v = rr(66, 104) | 0; g.fillStyle = `rgb(${v},${v - 2},${v - 1})`; g.fillRect(i * 64 + (j % 2) * 32 + 3, j * 32 + 3, 58, 26); } }),
  redbrick: () => paint(256, (g, n) => { g.fillStyle = '#cdc4ba'; g.fillRect(0, 0, n, n); for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const v = rr(.78, 1.08); g.fillStyle = `rgb(${150 * v | 0},${82 * v | 0},${66 * v | 0})`; g.fillRect(i * 64 + (j % 2) * 32 + 2, j * 32 + 2, 60, 28); } }),
  brushed: () => paint(256, (g, n) => { g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, n, n); for (let i = 0; i < 700; i++) { const v = rr(190, 255) | 0; g.fillStyle = `rgba(${v},${v},${v},.25)`; g.fillRect(rnd() * n, 0, rr(.5, 1.6), n); } }),
  cloth: () => paint(256, (g, n) => { const q = g.createLinearGradient(0, 0, n, 0); for (let i = 0; i <= 16; i++) { const v = i % 2 ? 250 : 168; q.addColorStop(i / 16, `rgb(${v},${v},${v})`); } g.fillStyle = q; g.fillRect(0, 0, n, n); }),
};
// [그림, 한 칸(m), 반사 F0, 광택(0 무광~1 거울), 금속]
export const IM = {
  pl: ['plaster', 2, .02, .10, 0], gp: ['plaster', 3, .045, .55, 0], ro: ['rough', 1.2, .02, .05, 0], wd: ['wood', 1.2, .04, .35, 0], mp: ['strip', 1.6, .05, .62, 0], tz: ['terrazzo', .9, .05, .75, 0], gr: ['granite', 1.2, .05, .72, 0], vn: ['vinyl', 2, .045, .60, 0],
  ct: ['carpet', 1, .0, 0, 0], ti: ['tile', .6, .01, .05, 0], bk: ['brick', .8, .02, .15, 0], rb: ['redbrick', .8, .02, .10, 0], st: ['brushed', .6, .55, .85, 1], fb: ['carpet', .3, .0, 0, 0], cl: ['cloth', 1.6, .01, .05, 0], cm: ['plain', 1, .04, .45, 0], em: ['plain', 1, 0, 0, 0], sg: [null, 1, .03, .25, 0], gs: ['plain', 1, .06, 1, 0],
};
export class IB extends Builder {
  constructor(B, k, H = 3.3) { super(); this.B = B; this.k = k; this.H = H; this.solids = []; this.grounds = []; this.lights = []; this.wins = []; }
  // 천장에 붙는 것(층별 보기에서 숨김)
  up(f) { f(this); return this; }
  uvs(k) { return IM[k]?.[1] || 1; }
  box(k, x0, x1, y0, y1, z0, z1, col, s, o) { return super.box(k, x0, x1, y0, y1, z0, z1, col, s ?? this.uvs(k), o ?? (y0 > .02 ? { bottom: true } : {})); }
  // 로컬 틀 안에서도 충돌이 맞게: 현재 행렬로 옮겨 AABB로
  _aabb(x0, x1, z0, z1) { const P = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => V(x, 0, z).applyMatrix4(this.M)); return [Math.min(...P.map(p => p.x)), Math.max(...P.map(p => p.x)), Math.min(...P.map(p => p.z)), Math.max(...P.map(p => p.z)), this.M.elements[13]]; }
  solid(x0, x1, z0, z1, y0 = 0, y1 = 1, occ) { const a = this._aabb(x0, x1, z0, z1); this.solids.push([a[0], a[1], a[2], a[3], y0 + a[4], y1 + a[4], occ ?? (y0 < .4 && y1 > 1.9 ? 1 : 0)]); return this; }
  // 걸을 수 있는 바닥. y1을 주면 경사: axis 'x'|'z' 의 작은 쪽이 y, 큰 쪽이 y1
  ground(x0, x1, z0, z1, y = 0, y1 = y, axis = 'z') { this.grounds.push([x0, x1, z0, z1, y, y1, axis]); return this; }
  hor(k, x0, x1, z0, z1, y, col, up = 1, s) { const u = s || this.uvs(k), U = [[x0 / u, -z1 / u], [x1 / u, -z1 / u], [x1 / u, -z0 / u], [x0 / u, -z0 / u]]; return up > 0 ? this.quad(k, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], col, U) : this.quad(k, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], col, [U[3], U[2], U[1], U[0]]); }
  floor(k, x0, x1, z0, z1, col, { y = 0, s, walk = true } = {}) { this.hor(k, x0, x1, z0, z1, y, col, 1, s); if (walk) this.ground(x0, x1, z0, z1, y); return this; }
  ceil(k, x0, x1, z0, z1, y, col, { s } = {}) { return this.hor(k, x0, x1, z0, z1, y, col, -1, s); }
  // 천장등: 가운데 (x,z), 크기 w×d, 세기 k. on:0 이면 꺼진 등
  light(x, z, w = .6, d = .6, { y = this.H, k = 1, col = '#fffdf4', on = 1, frame = '#e6e6e4', drop = .02 } = {}) { const p = V(x, y, z).applyMatrix4(this.M); this.up(c => { c.box('cm', x - w / 2 - .04, x + w / 2 + .04, y - drop, y + .03, z - d / 2 - .04, z + d / 2 + .04, frame, 1, { bottom: true, noTop: true }); c.quad(on ? 'em' : 'cm', [x - w / 2, y - drop - .004, z - d / 2], [x + w / 2, y - drop - .004, z - d / 2], [x + w / 2, y - drop - .004, z + d / 2], [x - w / 2, y - drop - .004, z + d / 2], on ? col : '#cfd2d2'); }); if (on) { const a = this._aabb(x - w / 2, x + w / 2, z - d / 2, z + d / 2); this.lights.push([p.x, p.z, a[1] - a[0], a[3] - a[2], p.y, k]); } return this; }
  // 벽. (x0,z0)-(x1,z1) 축에 나란한 중심선, 두께 t. p = +쪽(+z 또는 +x) 면, n = -쪽 면 꾸밈 {mat,col,base:[높이,색],dado:[높이,mat,색,윗단색],band:[y0,y1,mat,색]}
  // open: [{at: 시작점부터 중심까지 거리, w, y0, y1, kind:'void'|'door'|'win', ...}] kind win이면 유리와 틀, 낮빛. solid:false 면 충돌 없음
  wall(x0, z0, x1, z1, { h = this.H, y = 0, t = .16, p = {}, n = {}, open = [], ends = true, solid = true, top = '#8d8a84' } = {}) {
    const ax = Math.abs(x1 - x0) >= Math.abs(z1 - z0), L = ax ? Math.abs(x1 - x0) : Math.abs(z1 - z0), s0 = ax ? Math.min(x0, x1) : Math.min(z0, z1), c = ax ? (z0 + z1) / 2 : (x0 + x1) / 2, rev = ax ? x1 < x0 : z1 < z0; const O = open.map(o => ({ y0: 0, y1: 2.1, ...o, at: rev ? L - o.at : o.at })).sort((a, b) => a.at - b.at);
    const P = (u, yy, side) => ax ? [s0 + u, yy, c + side * t / 2] : [c + side * t / 2, yy, s0 + u];
    const face = (a, b, ya, yb, side, st) => { if (b - a < .002 || yb - ya < .002) return; const F = (k, yl, yh, col, o = 0) => { yl = Math.max(yl, ya); yh = Math.min(yh, yb); if (yh - yl < .002) return; const u = this.uvs(k), q = [[a, yl], [b, yl], [b, yh], [a, yh]], f = (ax ? side > 0 : side < 0), pt = ([w, yy]) => { const r = P(w, yy, side); r[ax ? 2 : 0] += side * o; return r; }, uv = q.map(([w, yy]) => [(f ? w : -w) / u, yy / u]); f ? this.quad(k, pt(q[0]), pt(q[1]), pt(q[2]), pt(q[3]), col, uv) : this.quad(k, pt(q[1]), pt(q[0]), pt(q[3]), pt(q[2]), col, [uv[1], uv[0], uv[3], uv[2]]); };
      const d = st.dado ? y + st.dado[0] : -9; if (st.dado) { F(st.dado[1], y, d, st.dado[2], .012); if (st.dado[3]) F(st.dado[1], d - .05, d, st.dado[3], .03); } F(st.mat || 'pl', st.dado ? d : y, y + h, st.col || '#f3f2ee'); if (st.base) F('cm', y, y + st.base[0], st.base[1], .016); (st.band ? (Array.isArray(st.band[0]) ? st.band : [st.band]) : []).forEach(([l, u, k, col]) => F(k, y + l, y + u, col, .014)); };
    const seg = (a, b, ya, yb) => { face(a, b, ya, yb, 1, p); face(a, b, ya, yb, -1, n); if (b - a > .002) { const q0 = P(a, yb, -1), q1 = P(b, yb, 1); this.hor('cm', q0[0], q1[0], q0[2], q1[2], yb, top, 1); if (ya > y + .02) this.hor('pl', q0[0], q1[0], q0[2], q1[2], ya, p.col || '#eceae4', -1); if (solid) this.solid(Math.min(q0[0], q1[0]), Math.max(q0[0], q1[0]), Math.min(q0[2], q1[2]), Math.max(q0[2], q1[2]), ya, yb); } };
    const jamb = (u, ya, yb, dir, col) => { const a = P(u, ya, -1), b = P(u, ya, 1); const A = [a, b, [b[0], yb, b[2]], [a[0], yb, a[2]]]; (ax ? dir > 0 : dir < 0) ? this.quad('pl', A[1], A[0], A[3], A[2], col) : this.quad('pl', A[0], A[1], A[2], A[3], col); };
    let u = 0; for (const o of O) { const a = Math.max(0, o.at - o.w / 2), b = Math.min(L, o.at + o.w / 2); seg(u, a, y, y + h); if (o.y0 > .001) seg(a, b, y, y + o.y0); if (o.y1 < h - .001) seg(a, b, y + o.y1, y + h); const jc = o.jamb || '#dddbd5'; jamb(a, y + o.y0, y + o.y1, 1, jc); jamb(b, y + o.y0, y + o.y1, -1, jc); u = b;
      const m = P((a + b) / 2, 0, 0), dirR = ax ? 0 : Math.PI / 2; if (o.kind === 'win') this.at(m[0], y, m[2], dirR, w => { w.window(0, o.y0, b - a, o.y1 - o.y0, o); }); else if (o.kind === 'door') this.at(m[0], y, m[2], dirR + (o.flip ? Math.PI : 0), w => w.door(0, 0, { w: b - a, h: o.y1, ...o })); }
    seg(u, L, y, y + h); if (ends) { jamb(0, y, y + h, -1, p.col || '#eceae4'); jamb(L, y, y + h, 1, p.col || '#eceae4'); } return this; }
  // 창(벽 가운데 z=0). day: 낮빛 세기, 바깥이 어느 쪽인지는 outs(+1/-1, 기본 -1: 로컬 -z가 바깥)
  window(x, y0, w, h, { fr = '#c9ccce', mull = 1, trans = 0, day = 1, glass = '#a9c4c4', al = .16, outs = -1, d = .05, ft = .05, latt = 0, solid = true } = {}) { const X0 = x - w / 2, X1 = x + w / 2, Y1 = y0 + h, B = (a, b, c, e) => this.box('cm', a, b, c, e, -d, d, fr); B(X0, X0 + ft, y0, Y1); B(X1 - ft, X1, y0, Y1); B(X0 + ft, X1 - ft, y0, y0 + ft); B(X0 + ft, X1 - ft, Y1 - ft, Y1); for (let i = 1; i <= mull; i++) { const c = X0 + w * i / (mull + 1); B(c - ft * .5, c + ft * .5, y0 + ft, Y1 - ft); } if (trans) B(X0 + ft, X1 - ft, y0 + trans - ft / 2, y0 + trans + ft / 2);
    if (latt) for (let i = 1; i * latt < w; i++) this.box('cm', X0 + i * latt - .008, X0 + i * latt + .008, y0, Y1, -.012, .012, fr); if (latt) for (let i = 1; i * latt < h; i++) this.box('cm', X0, X1, y0 + i * latt - .008, y0 + i * latt + .008, -.012, .012, fr);
    this.glass(X0, X1, y0, Y1, 0, glass, al); if (solid) this.solid(X0, X1, -.06, .06, y0, Y1, 0); if (day) { const p = V(x, y0 + h / 2, 0).applyMatrix4(this.M), q = V(0, 0, -outs).transformDirection(this.M); this.wins.push([p.x, p.z, q.x, q.z, w, h, day]); } return this; }
  glass(x0, x1, y0, y1, z, col = '#a9c4c4', al = .16) { const C = [...Col(col), al]; return this.quad('gs', [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], C); }
  // 문짝(로컬 z=0 벽 가운데, +z 쪽이 앞). kind2: flat|steel|glass, leaf 1|2, open 0~1(열린 정도), shut면 충돌
  door(x, z, { w = .95, h = 2.1, leaf = 1, col = '#cfc8b8', mat = 'gp', frame = '#8f8d88', fw = .06, ft = .2, type = 'flat', open = 0, knob = '#b9bcbe', win = null, glass = '#8fa3a3', al = .28, solid = true, hinge = -1 } = {}) { const X0 = x - w / 2, X1 = x + w / 2; this.box('cm', X0 - fw, X0, 0, h + fw, z - ft / 2, z + ft / 2, frame); this.box('cm', X1, X1 + fw, 0, h + fw, z - ft / 2, z + ft / 2, frame); this.box('cm', X0, X1, h, h + fw, z - ft / 2, z + ft / 2, frame);
    const lw = w / leaf; for (let i = 0; i < leaf; i++) { const left = leaf === 2 ? i === 0 : hinge < 0, hx = left ? X0 : X1, a = open * 1.5 * (left ? -1 : 1); this.at(hx, 0, z, a, b => { const q = left ? [0, lw] : [-lw, 0], y0 = .01; if (type === 'glass') { const f = .06; b.box('st', q[0], q[0] + f, y0, h, -.025, .025, col); b.box('st', q[1] - f, q[1], y0, h, -.025, .025, col); b.box('st', q[0] + f, q[1] - f, y0, y0 + .12, -.025, .025, col); b.box('st', q[0] + f, q[1] - f, h - .07, h, -.025, .025, col); b.glass(q[0] + f, q[1] - f, y0 + .12, h - .07, 0, glass, al); const hxx = left ? q[1] - .14 : q[0] + .14; for (const s of [1, -1]) b.box('st', hxx - .015, hxx + .015, .75, 1.35, s * .06 - .015, s * .06 + .015, '#d8dadb'); }
      else { b.box(mat, q[0] + .004, q[1] - .004, y0, h - .004, -.022, .022, col); const kx = left ? q[1] - .08 : q[0] + .08; for (const s of [1, -1]) { b.box('st', kx - .03, kx + .03, .93, 1.07, s * .028 - .008, s * .028 + .008, knob); b.box('st', kx - (left ? .11 : -.0), kx + (left ? 0 : .11), 1.0, 1.025, s * .06 - .012, s * .06 + .012, knob); if (win) { const [wx, wy0, wy1, ww] = win; b.box('cm', (q[0] + q[1]) / 2 + wx - ww / 2, (q[0] + q[1]) / 2 + wx + ww / 2, wy0, wy1, s * .024 - .003, s * .024 + .003, '#3c4648'); } } } }); }
    if (solid && open < .3) this.solid(X0, X1, z - .06, z + .06, 0, h); return this; }
  // 벽면 위 그림·글자: (x, y)=왼쪽 아래, +z 를 보는 면. draw(g, W, H) 는 캔버스 픽셀
  pic(x, y, w, h, z, draw, ppm = 160) { const A = this.B.atlasFor(w * ppm, h * ppm), r = A.put(Math.ceil(w * ppm), Math.ceil(h * ppm), draw), N = A.n; this.quad(A.key, [x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], '#fff', [[r[0] / N, 1 - (r[1] + r[3]) / N], [(r[0] + r[2]) / N, 1 - (r[1] + r[3]) / N], [(r[0] + r[2]) / N, 1 - r[1] / N], [r[0] / N, 1 - r[1] / N]]); return this; }
  text(x, y, w, h, z, t, { bg = '#f4f3ee', fg = '#20252b', font = '600', family = FONT, k = .6, bd = '' } = {}, ppm = 200) { return this.pic(x, y, w, h, z, (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); if (bd) { g.strokeStyle = bd; g.lineWidth = 4; g.strokeRect(2, 2, W - 4, H - 4); } const L = [].concat(t); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = H / L.length * k; g.font = `${font} ${s}px ${family}`; const m = Math.max(...L.map(q => g.measureText(q).width)); if (m > W * .92) { s *= W * .92 / m; g.font = `${font} ${s}px ${family}`; } L.forEach((q, i) => g.fillText(q, W / 2, H * (i + .53) / L.length)); }, ppm); }
  label() { return this; }
  // 계단: 올라가는 방향 dir('+x','-x','+z','-z'), 범위 x0..x1, z0..z1, 높이 ya→yb, 단수 n. 옆막이 side(색) 없으면 생략
  stairs(x0, x1, z0, z1, ya, yb, dir, n, { mat = 'tz', col = '#d5d2ca', nose = '#4a4844', riser = '#c4c1b8', side = '#b9b6ad', under = true } = {}) { const X = dir[1] === 'x', s = dir[0] === '+' ? 1 : -1, L = X ? x1 - x0 : z1 - z0, d = L / n, r = (yb - ya) / n; for (let i = 0; i < n; i++) { const u0 = s > 0 ? i * d : L - (i + 1) * d, y = ya + r * (i + 1), a = X ? [x0 + u0, x0 + u0 + d, z0, z1] : [x0, x1, z0 + u0, z0 + u0 + d]; this.hor(mat, a[0], a[1], a[2], a[3], y, col); const f = X ? [s > 0 ? a[0] : a[1]] : [s > 0 ? a[2] : a[3]], q = f[0], N = .05;
        const Rr = (yl, yh, c, o, k) => { const e = q - s * o; X ? (s > 0 ? this.quad(k, [e, yl, z0], [e, yl, z1], [e, yh, z1], [e, yh, z0], c) : this.quad(k, [e, yl, z1], [e, yl, z0], [e, yh, z0], [e, yh, z1], c)) : (s > 0 ? this.quad(k, [x1, yl, e], [x0, yl, e], [x0, yh, e], [x1, yh, e], c) : this.quad(k, [x0, yl, e], [x1, yl, e], [x1, yh, e], [x0, yh, e], c)); }; Rr(y - r, y, riser, 0, mat); if (nose) { Rr(y - .035, y + .002, nose, .012, 'cm'); const e0 = q - s * .012, e1 = q + s * N; X ? this.hor('cm', Math.min(e0, e1), Math.max(e0, e1), z0, z1, y + .002, nose) : this.hor('cm', x0, x1, Math.min(e0, e1), Math.max(e0, e1), y + .002, nose); }
        if (side) { const yb0 = under ? Math.max(ya, y - r - .22) : ya; X ? (this.quad('pl', [a[0], yb0, z1], [a[1], yb0, z1], [a[1], y, z1], [a[0], y, z1], side), this.quad('pl', [a[1], yb0, z0], [a[0], yb0, z0], [a[0], y, z0], [a[1], y, z0], side)) : (this.quad('pl', [x1, yb0, a[3]], [x1, yb0, a[2]], [x1, y, a[2]], [x1, y, a[3]], side), this.quad('pl', [x0, yb0, a[2]], [x0, yb0, a[3]], [x0, y, a[3]], [x0, y, a[2]], side)); } }
    if (under) { const o = .24, A = s > 0 ? ya - o : yb - o, Bb = s > 0 ? yb - o : ya - o; X ? this.quad('pl', [x0, A, z0], [x1, Bb, z0], [x1, Bb, z1], [x0, A, z1], side || '#d8d6cf') : this.quad('pl', [x0, A, z0], [x1, A, z0], [x1, Bb, z1], [x0, Bb, z1], side || '#d8d6cf'); }
    return this.ground(x0, x1, z0, z1, s > 0 ? ya : yb, s > 0 ? yb : ya, X ? 'x' : 'z'); }
  // 난간: 점열 P=[[x,y,z]...] (바닥 높이), 높이 h, 살 간격 gap, solid 면 충돌
  rail(P, { h = .95, col = '#c9cccd', mat = 'st', bar = '#c9cccd', gap = .14, tw = .06, bw = .02, solid = true, mid = 0, post = 1.6 } = {}) { for (let i = 0; i < P.length - 1; i++) { const [a, c] = [P[i], P[i + 1]], L = Math.hypot(c[0] - a[0], c[2] - a[2]), at = t => [lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t)]; this.sweep(mat, [[a[0], a[1] + h - tw * .6, a[2]], [c[0], c[1] + h - tw * .6, c[2]]], tw, tw * .6, col); if (mid) this.sweep(mat, [[a[0], a[1] + mid, a[2]], [c[0], c[1] + mid, c[2]]], tw * .6, tw * .4, col); if (gap) { const n = Math.max(1, Math.round(L / gap)); for (let k = 0; k <= n; k++) { const q = at(k / n); this.box(mat, q[0] - bw / 2, q[0] + bw / 2, q[1], q[1] + h - .03, q[2] - bw / 2, q[2] + bw / 2, bar); } } if (post) { const n = Math.max(1, Math.round(L / post)); for (let k = 0; k <= n; k++) { const q = at(k / n), w = tw * .8; this.box(mat, q[0] - w / 2, q[0] + w / 2, q[1], q[1] + h, q[2] - w / 2, q[2] + w / 2, col); } }
      if (solid) { const n = Math.max(1, Math.ceil(Math.abs(c[1] - a[1]) / .5)); for (let k = 0; k < n; k++) { const q = at(k / n), r = at((k + 1) / n); this.solid(Math.min(q[0], r[0]) - .04, Math.max(q[0], r[0]) + .04, Math.min(q[2], r[2]) - .04, Math.max(q[2], r[2]) + .04, Math.min(q[1], r[1]), Math.max(q[1], r[1]) + h, 0); } } } return this; }
  prop(x, z, r, f, sol, h = 1) { this.at(x, 0, z, r, b => { f(b); if (sol) b.solid(-sol[0], sol[0], -sol[1], sol[1], 0, h); }); return this; }
}

class Atlas { constructor(key, n = 2048) { this.key = key; this.n = n; this.c = cv(LITE ? n / 2 : n); this.g = this.c.getContext('2d'); if (LITE) this.g.scale(.5, .5); this.x = this.y = this.h = 0; this.g.fillStyle = '#888'; this.g.fillRect(0, 0, n, n); }
  fits(w, h) { const x = this.x + w + 2 > this.n ? 0 : this.x, y = this.x + w + 2 > this.n ? this.y + this.h : this.y; return x + w + 2 <= this.n && y + h + 2 <= this.n; }
  put(w, h, f) { if (this.x + w + 2 > this.n) { this.x = 0; this.y += this.h; this.h = 0; } const g = this.g, r = [this.x + 1, this.y + 1, w, h]; g.save(); g.beginPath(); g.rect(r[0], r[1], w, h); g.clip(); g.translate(r[0], r[1]); f(g, w, h); g.restore(); this.x += w + 2; this.h = Math.max(this.h, h + 2); this.dirty = true; return r; } }

// ───────── 실내 가구 모음 ─────────
// FX.이름(b, x, z, r, 옵션): r = 로컬 +z(앞)가 향할 회전. 벽에 붙는 것은 벽 앞면에 원점, +z가 방 안쪽
export const FX = {
  // 소화기 (벽 옆 바닥)
  ext: (b, x, z, r = 0) => b.prop(x, z, r, b => { b.cyl('cm', 0, .1, .02, .42, .075, .075, '#c5202a', 10); b.cyl('cm', 0, .1, .42, .5, .06, .025, '#a81820', 8); b.box('cm', -.05, .05, .5, .53, .07, .14, '#222'); b.sweep('cm', [[.05, .5, .1], [.1, .38, .13], [.08, .16, .14]], .02, .02, '#1c1c1c'); }, null),
  // 소화전함
  fire: (b, x, z, r = 0, { y = .55, w = .75, h = 1.25, lamp = 1 } = {}) => b.prop(x, z, r, b => { b.box('st', -w / 2, w / 2, y, y + h, 0, .05, '#a9acab'); b.box('cm', -w / 2 + .04, w / 2 - .04, y + .05, y + h * .62, .05, .056, '#b9bcba'); b.text(-.2, y + h * .3, .4, .13, .058, '소 화 전', { bg: '#b9bcba', fg: '#a11' }); if (lamp) { b.cyl('cm', 0, .06, y + h * .8, y + h * .8 + .08, .05, .05, '#d22', 10); b.box('em', -.04, .04, y + h * .8 + .01, y + h * .8 + .07, .09, .11, '#ff2a20'); } }),
  // 비상구 표시등 (천장 또는 문 위)
  exit: (b, x, y, z, r = 0, { w = .42 } = {}) => b.up(c => c.at(x, y, z, r, c => { c.box('em', -w / 2, w / 2, 0, .17, -.03, .03, '#0a8f4e'); for (const s of [1, -1]) { c.box('em', -w * .32, -w * .1, .05, .12, Math.min(s * .031, s * .034), Math.max(s * .031, s * .034), '#e9fff2'); c.box('em', 0, w * .36, .06, .11, Math.min(s * .031, s * .034), Math.max(s * .031, s * .034), '#e9fff2'); } })),
  // 3인용 대기 의자. col 좌판색, fr 프레임
  bench: (b, x, z, r = 0, { n = 3, col = '#23262b', fr = '#c7cacb' } = {}) => b.prop(x, z, r, b => { const W = n * .56, a = W / 2; b.box('st', -a, a, .33, .38, -.03, .03, fr); for (let i = 0; i < n; i++) { const c = -a + .28 + i * .56; b.box('gp', c - .25, c + .25, .41, .45, -.22, .24, col); b.at(c, .44, -.22, 0, b => { b.quad('gp', [-.25, 0, .03], [.25, 0, .03], [.25, .42, -.09], [-.25, .42, -.09], col); b.quad('gp', [.25, 0, 0], [-.25, 0, 0], [-.25, .42, -.12], [.25, .42, -.12], col); }); } for (const s of [-1, 1]) { b.sweep('st', [[s * (a - .1), .33, 0], [s * (a - .06), .02, .24]], .05, .03, fr); b.sweep('st', [[s * (a - .1), .33, 0], [s * (a - .06), .02, -.24]], .05, .03, fr); b.sweep('st', [[s * a, .42, -.2], [s * a, .64, -.2], [s * a, .66, .16], [s * a, .5, .24]], .04, .03, fr); b.box('cm', s * a - .03, s * a + .03, .66, .69, -.16, .18, '#1d1f22'); } }, [n * .28, .28], .8),
  // 책상·탁자. legs: 'h'(ㄷ자) '4'(네 다리) 't'(가운데 기둥)
  table: (b, x, z, r = 0, { w = 1.2, d = .6, h = .73, top = '#d8bd8f', tk = 'wd', th = .03, leg = '#c9b45a', legs = '4', edge = null, solid = true } = {}) => b.prop(x, z, r, b => { const a = w / 2, c = d / 2; b.box(tk, -a, a, h - th, h, -c, c, top); if (edge) b.box('cm', -a - .006, a + .006, h - th, h - .004, -c - .006, c + .006, edge); if (legs === '4') for (const s of [-1, 1]) for (const q of [-1, 1]) b.box('cm', s * (a - .05) - .018, s * (a - .05) + .018, 0, h - th, q * (c - .05) - .018, q * (c - .05) + .018, leg); else if (legs === 'h') for (const s of [-1, 1]) { b.box('cm', s * (a - .09) - .02, s * (a - .09) + .02, 0, h - th, -c * .55 - .025, -c * .55 + .025, leg); b.box('cm', s * (a - .09) - .02, s * (a - .09) + .02, 0, .035, -c + .03, c - .03, leg); b.box('cm', s * (a - .09) - .015, s * (a - .09) + .015, h - th - .04, h - th, -c + .06, c - .06, leg); } else { b.cyl('cm', 0, 0, .03, h - th, .035, .035, leg, 8); b.box('cm', -.28, .28, 0, .03, -.03, .03, leg); b.box('cm', -.03, .03, 0, .03, -.28, .28, leg); } }, solid ? [w / 2, d / 2] : null, h),
  // 성형합판 의자. base: 'star'(회전, 바퀴) 'cant'(뒤가 트인 ㄷ자) '4'(네 다리)
  chair: (b, x, z, r = 0, { col = '#6d2f26', mat = 'gp', base = 'star', leg = '#2a2c2f', sh = .44, solid = true, arm = 0 } = {}) => b.prop(x, z, r, b => { const w = .22; b.box(mat, -w, w, sh - .015, sh + .012, -.18, .21, col); b.quad(mat, [-w, sh, -.18], [w, sh, -.18], [w * .95, sh + .40, -.27], [-w * .95, sh + .40, -.27], col); b.quad(mat, [w, sh - .01, -.20], [-w, sh - .01, -.20], [-w * .95, sh + .40, -.29], [w * .95, sh + .40, -.29], col); b.quad(mat, [-w * .95, sh + .40, -.27], [w * .95, sh + .40, -.27], [w * .95, sh + .40, -.29], [-w * .95, sh + .40, -.29], col); if (base === 'star') { b.cyl('cm', 0, 0, .07, sh - .01, .028, .028, leg, 6); for (let i = 0; i < 5; i++) { const a = i * 1.2566; b.sweep('cm', [[0, .09, 0], [Math.cos(a) * .25, .06, Math.sin(a) * .25]], .04, .03, leg); b.box('cm', Math.cos(a) * .25 - .022, Math.cos(a) * .25 + .022, 0, .05, Math.sin(a) * .25 - .022, Math.sin(a) * .25 + .022, '#17181a'); } } else if (base === 'cant') for (const s of [-1, 1]) b.sweep('cm', [[s * .2, sh - .02, -.16], [s * .2, sh - .02, .19], [s * .2, .02, .21], [s * .2, .02, -.2]], .028, .022, leg); else for (const s of [-1, 1]) for (const q of [-.17, .18]) b.box('cm', s * .18 - .013, s * .18 + .013, 0, sh - .015, q - .013, q + .013, leg); if (arm) for (const s of [-1, 1]) { b.box('cm', s * .25 - .02, s * .25 + .02, sh + .2, sh + .23, -.15, .15, leg); b.box('cm', s * .25 - .012, s * .25 + .012, sh, sh + .2, -.02, .02, leg); } }, solid ? [.22, .24] : null, .8),
  bin: (b, x, z, r = 0, { col = '#2f8f86', w = .42, d = .36, h = .7, lid = '#e9e9e6' } = {}) => b.prop(x, z, r, b => { b.box('gp', -w / 2, w / 2, 0, h, -d / 2, d / 2, col); b.box('gp', -w / 2 - .015, w / 2 + .015, h, h + .09, -d / 2 - .015, d / 2 + .015, lid); b.box('cm', -w * .3, w * .3, h - .13, h - .03, d / 2, d / 2 + .004, '#24282a'); }, [w / 2, d / 2], h),
  // 정수기
  water: (b, x, z, r = 0, { col = '#bcd6e4' } = {}) => b.prop(x, z, r, b => { b.box('gp', -.17, .17, 0, 1.2, 0, .34, '#eef0f0'); b.box('gp', -.171, .171, .78, 1.18, .02, .345, col); b.box('cm', -.12, .12, .68, .98, .3, .347, '#39434a'); b.box('st', -.12, .12, .66, .69, .26, .42, '#aeb3b5'); for (const s of [-.05, .05]) b.box('cm', s - .015, s + .015, .9, .94, .34, .38, s < 0 ? '#c33' : '#36c'); }, [.18, .2], 1.2),
  // 자판기
  vend: (b, x, z, r = 0, { col = '#2f6fc0', w = 1.1, d = .75, h = 1.83 } = {}) => b.prop(x, z, r, b => { b.box('gp', -w / 2, w / 2, 0, h, 0, d, col); b.box('em', -w / 2 + .08, w / 2 - .28, .72, h - .12, d, d + .006, '#c9d6dc'); for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const c = -w / 2 + .15 + i * .125, y = .8 + j * .32; b.box('cm', c - .035, c + .035, y, y + .18, d + .006, d + .02, ['#c33', '#2a7', '#37c', '#e8b52a', '#eee', '#a4a'][(i + j * 2) % 6]); } b.box('cm', -w / 2 + .1, w / 2 - .3, .2, .42, d, d + .008, '#15181a'); b.box('st', w / 2 - .23, w / 2 - .06, .85, 1.35, d, d + .01, '#cfd2d3'); }, [w / 2, d], h),
  // 사물함: n칸 × m단
  locker: (b, x, z, r = 0, { n = 4, m = 5, w = .32, h = 1.8, d = .45, col = '#ddd6c4', lock = '#e8c22e' } = {}) => b.prop(x, z, r, b => { const W = n * w, a = W / 2; b.box('gp', -a, a, 0, h, 0, d, col); for (let i = 1; i < n; i++) b.box('cm', -a + i * w - .004, -a + i * w + .004, .03, h - .02, d, d + .003, '#8e897c'); for (let j = 1; j < m; j++) b.box('cm', -a, a, h * j / m - .004, h * j / m + .004, d, d + .003, '#8e897c'); if (lock) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) b.box('cm', -a + i * w + w - .07, -a + i * w + w - .035, h * (j + .45) / m, h * (j + .45) / m + .045, d, d + .025, lock); }, [n * w / 2, d], h),
  // 책장·선반
  shelf: (b, x, z, r = 0, { w = .9, h = 1.8, d = .3, n = 5, col = '#caa873', books = 1, mat = 'wd', back = 1 } = {}) => b.prop(x, z, r, b => { const a = w / 2; for (const s of [-1, 1]) b.box(mat, s * a - .012, s * a + .012, 0, h, 0, d, col); if (back) b.quad(mat, [-a, 0, .01], [a, 0, .01], [a, h, .01], [-a, h, .01], col); for (let j = 0; j <= n; j++) b.box(mat, -a, a, h * j / n - (j ? .02 : 0), h * j / n + (j ? 0 : .04), 0, d, col); if (books) for (let j = 0; j < n; j++) { let u = -a + .03; while (u < a - .06) { if (rnd() < .12) { u += rr(.05, .2); continue; } const bw = rr(.02, .05), bh = h / n * rr(.6, .85); b.box('cm', u, u + bw, h * j / n + .03, h * j / n + bh, .03, d * rr(.6, .85), ['#7a2f2a', '#2f4d7a', '#3f6b4a', '#d9d2bd', '#b98a2e', '#444', '#e6e6e2', '#5a3f6e'][rnd() * 8 | 0]); u += bw + .003; } } }, [w / 2, d], h),
  // 벽 게시판·화이트보드: notes 장의 종이
  board: (b, x, z, r = 0, { y = .95, w = 1.8, h = 1.1, col = '#c9b48a', fr = '#9a7a4a', notes = 6, mat = 'fb' } = {}) => b.at(x, 0, z, r, b => { b.box('cm', -w / 2 - .03, w / 2 + .03, y - .03, y + h + .03, 0, .02, fr); b.quad(mat, [-w / 2, y, .024], [w / 2, y, .024], [w / 2, y + h, .024], [-w / 2, y + h, .024], col, [[0, 0], [w / .3, 0], [w / .3, h / .3], [0, h / .3]]); for (let i = 0; i < notes; i++) FX.paper(b, -w / 2 + .05 + (i % Math.ceil(w / .32)) * .32 + rr(0, .05), y + .06 + Math.floor(i / Math.ceil(w / .32)) * .38, .028); }),
  // 글자가 흐릿한 종이 한 장 (왼쪽 아래)
  paper: (b, x, y, z, { w = .21, h = .3, col } = {}) => b.pic(x, y, w, h, z, (g, W, H) => { g.fillStyle = col || pk_(['#fdfdfb', '#fdfdfb', '#fbf3c9', '#dcebf7', '#f7dfe4']); g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(40,44,60,.75)'; g.fillRect(W * .15, H * .08, W * .7, H * .07); g.fillStyle = 'rgba(60,60,70,.4)'; for (let i = 0; i < 9; i++) g.fillRect(W * .1, H * (.22 + i * .075), W * rr(.4, .8), H * .025); }, 110),
  poster: (b, x, y, z, w, h, cols = ['#2a5d9c', '#e8d9b0', '#c04a3a']) => b.pic(x, y, w, h, z, (g, W, H) => { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, cols[0]); q.addColorStop(1, cols[1]); g.fillStyle = q; g.fillRect(0, 0, W, H); g.fillStyle = cols[2]; g.beginPath(); g.arc(W * rr(.3, .7), H * rr(.35, .6), W * rr(.15, .3), 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(W * .1, H * .08, W * .8, H * .07); g.fillRect(W * .1, H * .82, W * .5, H * .04); }, 120),
  tv: (b, x, z, r = 0, { y = 1.3, w = 1.2, h = .7, on = 0 } = {}) => b.at(x, y, z, r, b => { b.box('cm', -w / 2, w / 2, 0, h, .02, .07, '#16181a'); b.box(on ? 'em' : 'gp', -w / 2 + .02, w / 2 - .02, .03, h - .02, .07, .074, on || '#23282c'); }),
  pc: (b, x, y, z, r = 0) => b.at(x, y, z, r, b => { b.box('cm', -.26, .26, .12, .44, -.02, .02, '#1b1d20'); b.box('gp', -.245, .245, .135, .43, .02, .023, '#2b3238'); b.box('cm', -.03, .03, 0, .14, -.03, .0, '#222'); b.box('cm', -.11, .11, 0, .012, -.09, .07, '#222'); b.box('cm', -.2, .2, 0, .02, .16, .3, '#26282b'); }),
  // 기둥: 둥근 r, 또는 네모 w
  col: (b, x, z, { r = 0, w = .5, d = w, h = b.H, col = '#efede8', mat = 'pl', base = [.12, '#8a8882'], dado } = {}) => { if (r) { b.cyl(mat, x, z, 0, h, r, r, col, 18); if (base) b.cyl('cm', x, z, 0, base[0], r + .015, r + .015, base[1], 18); b.solid(x - r * .9, x + r * .9, z - r * .9, z + r * .9, 0, h); } else { b.box(mat, x - w / 2, x + w / 2, 0, h, z - d / 2, z + d / 2, col); if (base) b.box('cm', x - w / 2 - .012, x + w / 2 + .012, 0, base[0], z - d / 2 - .012, z + d / 2 + .012, base[1]); if (dado) b.box(dado[1], x - w / 2 - .01, x + w / 2 + .01, 0, dado[0], z - d / 2 - .01, z + d / 2 + .01, dado[2]); b.solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h); } },
  mat: (b, x, z, w, d, col = '#3a3d40', k = 'ct') => b.box(k, x - w / 2, x + w / 2, 0, .012, z - d / 2, z + d / 2, col),
  // 점자블록 띠
  tac: (b, x0, x1, z0, z1, y = 0) => b.box('gp', x0, x1, y, y + .008, z0, z1, '#e3bd1e'),
  cctv: (b, x, y, z) => b.up(c => { c.cyl('cm', x, z, y - .05, y, .07, .08, '#eceded', 12); c.cyl('gp', x, z, y - .11, y - .05, .02, .06, '#1c1f22', 12); }),
  plant: (b, x, z, { h = 1.2, pot = '#8a5a3c' } = {}) => { b.cyl('gp', x, z, 0, .28, .13, .17, pot, 12); for (let i = 0; i < 22; i++) { const a = rnd() * 6.28, r = rr(.08, .34), y = rr(.4, h), s = rr(.10, .2); b.quad('gp', [x, .3, z], [x + Math.cos(a) * r * .6 + .02, y * .8, z + Math.sin(a) * r * .6], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(a + .5) * r * .7, y * .85, z + Math.sin(a + .5) * r * .7], ['#3f7038', '#4f8443', '#2f5c30'][i % 3]); b.quad('gp', [x + Math.cos(a + .5) * r * .7, y * .85, z + Math.sin(a + .5) * r * .7], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(a) * r * .6 + .02, y * .8, z + Math.sin(a) * r * .6], [x, .3, z], '#376433'); } b.solid(x - .17, x + .17, z - .17, z + .17, 0, .9); },
  // 공조기 토출구, 스피커 등 천장 부속
  vent: (b, x, z, w = .6, d = .6, y = b.H) => b.up(c => { c.box('cm', x - w / 2, x + w / 2, y - .012, y + .01, z - d / 2, z + d / 2, '#dcdcd8', 1, { bottom: true }); for (let i = 1; i < 6; i++) c.box('cm', x - w / 2 + .04, x + w / 2 - .04, y - .016, y - .012, z - d / 2 + d * i / 6 - .008, z - d / 2 + d * i / 6 + .008, '#7d7f7e', 1, { bottom: true }); }),
  // 우물천장: 칸 크기 s, 깊이 h, 칸마다 켜진 등은 lit(i,j) 로
  coffer: (b, x0, x1, z0, z1, y, { s = 1.2, h = .4, col = '#a59a6a', in_ = '#8f8558', bw = .16, lit = null, lw = .8, ld = .8 } = {}) => { const nx = Math.round((x1 - x0) / s), nz = Math.round((z1 - z0) / s), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz; b.ceil('pl', x0, x1, z0, z1, y + h, in_); b.up(c => { for (let i = 0; i <= nx; i++) c.box('pl', x0 + i * sx - bw / 2, x0 + i * sx + bw / 2, y, y + h, z0, z1, col, 2, { bottom: true, noTop: true }); for (let j = 0; j <= nz; j++) c.box('pl', x0, x1, y + .002, y + h, z0 + j * sz - bw / 2, z0 + j * sz + bw / 2, col, 2, { bottom: true, noTop: true }); }); if (lit) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (lit(i, j)) b.light(x0 + (i + .5) * sx, z0 + (j + .5) * sz, lw, ld, { y: y + h * .55, drop: .05 }); },
};
const pk_ = pk;

// ───────── 재질표 ─────────
// 바깥: [무늬, 울퉁불퉁(bump), 유리 1 · 스스로 빛남 2]. 숫자는 원본 MAT와 같은 뜻
const OM = { wall: ['plain', 0, 0], stone: ['stone', 0, 0], rub: ['rub', 1.6, 0], brick: ['brick', 0, 0], roof: ['tile', 2.2, 0], raft: ['raft', 0, 0], glass: ['plain', 0, 1], lamp: ['plain', 0, 2] };
const BOTH = { raft: 1, cl: 1 }; // 양쪽에서 보이는 것
let KO = [], KI = [], TX = null; // 재질 이름 → 번호, 이 맵에서 만든 그림들
// 무늬들을 한 묶음으로 (폰이 재질마다 바꿔 끼우지 않아도 됨)
const DONE = new Map(); // 한 번 그린 무늬는 다음 판에 다시 씀 (늘 똑같은 그림이라)
function* arrayDraw(list, n, key) { // 장마다 쉬어 감. 다 그린 것만 DONE에 넣음
  const id = key + n; if (DONE.has(id)) return; const d = new Uint8Array(n * n * 4 * list.length), c = cv(n), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  for (let i = 0; i < list.length; i++) { const s = list[i](); g.setTransform(1, 0, 0, -1, 0, n); g.drawImage(s, 0, 0, n, n); d.set(g.getImageData(0, 0, n, n).data, i * n * n * 4); s.width = s.height = 1; yield; }
  DONE.set(id, d);
}
function arrayTex(list, n, key) {
  for (const _ of arrayDraw(list, n, key)); const d = DONE.get(key + n);
  const t = new THREE.DataArrayTexture(d, n, n, list.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = LITE ? 1 : 4; t.needsUpdate = true; return t;
}
class Shared { // 글씨 · 그림을 모으는 큰 종이 (모자라면 한 장 더)
  constructor() { this.atl = []; this.k = LITE ? 0.5 : 1; }
  atlasFor(w, h) { let A = this.atl[this.atl.length - 1]; if (!A || !A.fits(Math.ceil(w), Math.ceil(h))) { A = new Atlas('sg' + this.atl.length); IM[A.key] = IM.sg; this.atl.push(A); } return A; }
}
export let PAPER = null;

// ───────── 셰이더 ─────────
// 원본의 필름 색감 (ACES, 노출 1.06 × 1.04)
const FILM = `vec3 film(vec3 c){ c*=1.1024/.6; c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081; c=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
float p5(float x){ float y=x*x; return y*y*x; }
// 화면 색으로 바꾸기: pow 대신 제곱근 (눈으로 구별되지 않고 폰에서 훨씬 쌈)
vec3 out3(vec3 c){ c=film(c); return max(1.13005*sqrt(abs(c-.00228))-.13448*c+.005719,0.); }
`;
const LIN = 'vec3 lin(vec3 c){ return mix(pow(c*.9478672986+.0521327014,vec3(2.4)),c*.0773993808,vec3(lessThanEqual(c,vec3(.04045)))); }\n';
const sl = (h) => { const c = Col(h); return `vec3(${c.map((v) => v.toFixed(4)).join(',')})`; };
// 원본 봄 낮 하늘 (SKY.spring[0]): 해 · 하늘 · 땅 반사
const mixc = (a, b, k) => Col(a).map((v, i) => lerp(v, (typeof b === 'string' ? Col(b) : b)[i], k)), v3 = (a) => `vec3(${a.map((v) => v.toFixed(4)).join(',')})`;
const TOP = '#2f6fc6', MID = '#86b6e6', HOR = '#dceaf3', SUNC = '#fff3e0';
const hemiS = mixc(MID, HOR, .4).map((v) => lerp(v, 1, .45)), hemiG = Col('#8a7f5a');
export const LIGHT = () => {
  const P = Math.PI, sun = Col(SUNC).map((v) => v * 3.1 / P), env = [[.40, .56, .80], [.30, .39, .45], [.153, .159, .08]].map((q) => q.map((v) => v * .42)), h = 1.15 / P;
  return { sun, up: hemiS.map((v, i) => v * h + env[0][i]), side: hemiS.map((v, i) => (v + hemiG[i]) / 2 * h + env[1][i]), dn: hemiG.map((v, i) => v * h + env[2][i]) };
};
const SKYF = `vec3 skyc(vec3 v){ float y=max(v.y,0.); vec3 c=mix(${sl(HOR)},${sl(MID)},smoothstep(0.,.2,y)); return mix(c,${sl(TOP)},smoothstep(.12,.75,y)); }\n`;
const amb = () => { const L = LIGHT(); return `vec3 amb(vec3 n){ return n.y>0.?mix(${v3(L.side)},${v3(L.up)},n.y):mix(${v3(L.side)},${v3(L.dn)},-n.y); }\nconst vec3 SUNC=${v3(L.sun)};\n`; };
const SHADE = () => `uniform sampler2DShadow uSh; uniform mat4 uSM; uniform vec3 uSun; uniform float uShOn;
float shd(vec3 p,vec3 n){ if(uShOn<.5) return 1.; vec3 c=(uSM*vec4(p+n*.06,1.)).xyz*.5+.5; if(c.x<=0.||c.x>=1.||c.y<=0.||c.y>=1.||c.z>=1.) return 1.; c.z-=.0006;
return texture(uSh,c); }
`;
const VERT = `attribute vec4 col; attribute vec4 aI; uniform vec4 uKP[KN]; varying vec3 vP,vN; varying vec4 vC; varying vec2 vU; varying vec4 vK;
`;
const outUni = () => ({ uT: { value: TX.out }, uSh: TX.sh, uSM: TX.sm, uSun: TX.sun, uShOn: TX.shOn });

export function outMat() { // (begin에 ao를 주면 꼭짓점 색의 네 번째 칸 = 미리 구운 그늘)
  return new THREE.ShaderMaterial({ defines: { KN: KO.length }, uniforms: { ...outUni(), uKP: { value: KO.map((k) => new THREE.Vector4(...TX.okp[k])) } },
    vertexShader: LIN + VERT + 'void main(){ vP=position; vN=normal; vC=vec4(lin(col.rgb),col.a); vU=uv; vK=uKP[int(aI.x+.5)]; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2DArray uT; varying vec3 vP,vN; varying vec4 vC; varying vec2 vU; varying vec4 vK;\n` + FILM + SKYF + amb() + SHADE() + (TX.ao ? '#define AMB(n) (amb(n)*vC.a)' : '#define AMB(n) amb(n)') + `
    void main(){ vec3 n=normalize(vN),V=normalize(cameraPosition-vP); if(!gl_FrontFacing) n=-n; vec3 tx=texture(uT,vec3(vU,vK.x)).rgb, base=tx*vC.rgb; float sh=shd(vP,n);
      if(vK.z>1.5){ gl_FragColor=vec4(out3(base),1.); return; }
      if(vK.z>.5){ vec3 F0=mix(vec3(.04),base,.55); float f=p5(1.-max(dot(n,V),0.)); vec3 R=reflect(-V,n); vec3 c=base*.45*(SUNC*max(dot(n,uSun),0.)*sh+AMB(n))+mix(skyc(R),vec3(.153,.159,.08),smoothstep(.02,-.12,R.y))*(F0+(1.-F0)*f*.8)*.42; float s=pow(max(dot(R,uSun),0.),220.)*sh; gl_FragColor=vec4(out3(c+SUNC*s*.8),1.); return; }
      ${LITE ? '' : `if(vK.y>0.){ vec2 ux=dFdx(vU),uy=dFdy(vU); vec3 sx=dFdx(vP),sy=dFdy(vP); float fd=length(sx)+length(sy); /* 멀면 올록볼록함이 사라지므로 무늬를 더 읽지 않음 */ if(fd<.12){ vec2 dh=(vec2(textureGrad(uT,vec3(vU+ux,vK.x),ux,uy).g,textureGrad(uT,vec3(vU+uy,vK.x),ux,uy).g)-tx.g)*vK.y; vec3 r1=cross(sy,n),r2=cross(n,sx); float d=dot(sx,r1); n=normalize(mix(normalize(abs(d)*n-sign(d)*(dh.x*r1+dh.y*r2)*.55),n,smoothstep(.02,.12,fd))); } }`}
      vec3 c=base*(SUNC*max(dot(n,uSun),0.)*sh+AMB(n)); float f=p5(1.-max(dot(n,V),0.)); c+=skyc(reflect(-V,n))*(.012+f*.10)*(vK.y>2.?1.:.4)*(.4+.6*sh)${TX.ao ? '*vC.a' : ''};
      gl_FragColor=vec4(out3(c),1.); }` });
}
// 땅: 게임이 만든 마당 그림 + 원본의 잔 얼룩
export function groundMat(map) {
  const u = { ...outUni(), uMap: { value: map }, uNo: { value: TX.noise } }; delete u.uT;
  const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform sampler2D uMap,uNo; varying vec3 vP; varying vec2 vU;\n' + FILM + amb() + SHADE() + 'void main(){ vec3 b=texture2D(uMap,vU).rgb; float dn=texture2D(uNo,vP.xz*.36).r*.5+texture2D(uNo,vP.xz*.071).r*.5; b*=.62+.62*dn; vec3 n=vec3(0.,1.,0.); gl_FragColor=vec4(out3(b*(SUNC*uSun.y*shd(vP,n)+amb(n))),1.); }' });
  return m;
}
// 담 밖 잔디 자락: 땅과 같은 빛, 색은 꼭짓점마다 (그림자는 안 받음)
export function skirtMat() {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uSun: TX.sun, uNo: { value: TX.noise } }, vertexShader: 'attribute vec3 color; varying vec3 vP,vC; void main(){ vC=color; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform sampler2D uNo; uniform vec3 uSun; varying vec3 vP,vC;\n' + FILM + amb() + 'void main(){ float dn=texture2D(uNo,vP.xz*.071).r*.5+texture2D(uNo,vP.xz*.013).r*.5; vec3 b=vC*(.62+.62*dn); gl_FragColor=vec4(out3(b*(SUNC*uSun.y+amb(vec3(0.,1.,0.)))),1.); }' });
}
// 그림 한 장짜리 판 (현판). n: 보는 쪽
export function flatMat(map, n) {
  const u = { ...outUni(), uMap: { value: map } }; delete u.uT;
  return new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vU=uv; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform sampler2D uMap; varying vec3 vP; varying vec2 vU;\n' + FILM + amb() + SHADE() + `void main(){ vec3 n=${v3(n)}; gl_FragColor=vec4(out3(texture2D(uMap,vU).rgb*(SUNC*max(dot(n,uSun),0.)*shd(vP,n)+amb(n))),1.); }` });
}
// 나뭇잎 카드 (가운데가 뚫린 그림). inst: 인스턴스마다 색
export function leafMat(kind, front) {
  return new THREE.ShaderMaterial({ side: front ? THREE.FrontSide : THREE.DoubleSide, uniforms: { ...outUni(), uMap: { value: TX[kind] || (TX[kind] = leafT(kind)) } },
    vertexShader: 'attribute vec3 color; varying vec3 vP,vN,vC; varying vec2 vU; void main(){ mat4 M=modelMatrix; vC=color;\n#ifdef USE_INSTANCING\nM=M*instanceMatrix;\n#endif\n#ifdef USE_INSTANCING_COLOR\nvC*=instanceColor;\n#endif\nvU=uv; vec4 w=M*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(M)*normal); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform sampler2D uMap; varying vec3 vP,vN,vC; varying vec2 vU;\n' + FILM + amb() + 'uniform vec3 uSun;\n' + 'void main(){ vec4 t=texture2D(uMap,vU); if(t.a<.42) discard; vec3 n=normalize(vN); gl_FragColor=vec4(out3(t.rgb*vC*(SUNC*max(dot(n,uSun),0.)+amb(n))),1.); }' });
}
const leafT = (kind) => { let t; seeded({ leaf: 31, needle: 32, small: 33 }[kind], () => { t = leafTex(kind); }); return t; };
// 실내: 원본의 실내 셰이더 (등 · 창 빛 지도, 구석 그늘, 반들반들한 바닥에 비친 등)
function inMat(paper) {
  const glass = paper === 'gs';
  return new THREE.ShaderMaterial({ transparent: glass, depthWrite: !glass, side: glass ? THREE.DoubleSide : THREE.FrontSide, forceSinglePass: true, polygonOffset: !!paper && !glass, polygonOffsetFactor: -1, polygonOffsetUnits: -2, defines: { KN: KI.length, ...(paper && !glass ? { PAPER: 1 } : {}) },
    uniforms: { uT: { value: paper && !glass ? null : TX.inn }, uMap: { value: paper && !glass ? paper : null }, uIrr: { value: TX.irr }, uEm: { value: TX.em }, uDim: TX.dim, uKP: { value: KI.map((k) => new THREE.Vector4(...TX.ikp[k])) } },
    vertexShader: LIN + VERT + `varying vec4 vT; uniform vec2 uDim; void main(){ vP=position; vN=normal; vC=vec4(lin(col.rgb),col.a); vU=uv; vK=uKP[int(aI.x+.5)]; float r=step(.5,aI.z); vT=vec4(r,aI.y,mix(uDim.x,uDim.y,r),aI.w/50.); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `#ifdef PAPER\nuniform sampler2D uMap;\n#else\nuniform sampler2DArray uT;\n#endif\nuniform sampler2D uIrr,uEm; varying vec3 vP,vN; varying vec4 vC,vK,vT; varying vec2 vU;\n` + FILM + `
    vec2 at(vec2 p){ return (vec2(vT.x,vT.y)+clamp((p-vec2(mix(-${CX}.,${CX}.,vT.x)+${T0[0]},${T0[2].toFixed(1)}))/vec2(${(T0[1] - T0[0]).toFixed(2)},${(T0[3] - T0[2]).toFixed(2)}),.006,.994))*vec2(.5,.333333); }
    vec4 irr(vec2 p){ return texture2D(uIrr,at(p))*vec4(${IRS}.,${IRS}.,1.,1.); }
    void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; vec3 V=normalize(cameraPosition-vP); float hy=vP.y-vT.y*3.6;
      #ifdef PAPER
      vec3 base=texture2D(uMap,vU).rgb*vC.rgb;
      #else
      vec3 base=texture(uT,vec3(vU,vK.x)).rgb*vC.rgb;
      #endif
      if(vK.w>1.5){ gl_FragColor=vec4(out3(base*1.5*mix(1.,vT.z,.5)),1.); return; }
      vec2 q=vP.xz+n.xz*.22; vec4 I=irr(q); const vec3 DAY=vec3(.93,.96,.98); float gd=0.;
      ${LITE ? '' : 'float l0=I.r+I.g; if(abs(n.y)<.7) gd=dot(n.xz,vec2(dot(irr(q+vec2(.45,0.)).rg,vec2(1.))-l0,dot(irr(q+vec2(0.,.45)).rg,vec2(1.))-l0))*2.;'}
      float up=n.y,wall=1.-abs(up),H=vT.w; float dirl=mix(.86+clamp(gd*.55,-.28,.30)+n.z*.035-abs(n.x)*.03,up>0.?1.:.80,abs(up)); float ao=1.-wall*(.30*exp(-max(hy,0.)*5.)+.16*exp(-max(H-hy,0.)*7.)); if(up>.5&&hy<.09) ao*=mix(.42,1.,I.b);
      vec3 E=(vec3(I.r)+I.g*DAY)*dirl+.10; E*=ao; vec3 c=base*E;
      if(vK.z>.01){ vec3 R=reflect(-V,n); float ndv=max(dot(n,V),0.); float F=vK.y+(1.-vK.y)*p5(1.-ndv)*vK.z; vec3 lo=E*mix(.55,.30,clamp(-R.y,0.,1.)),hi=lo;
        ${LITE ? '' : `if(R.y>.0&&vK.z>.3){ float t=(H-hy)/max(R.y,.03); vec2 p=vP.xz+R.xz*t; vec4 m=textureLod(uEm,at(p),mix(4.5,1.2,vK.z)+log2(1.+t*.35)); hi=vec3(m.r*2.6+m.g*.75*E.r); }`}
        vec3 rf=mix(lo,hi,smoothstep(.0,.16,R.y)); c=mix(c*(1.-vK.w*.82),rf*mix(vec3(1.),base,vK.w),F); if(vK.w>.5) c+=base*E*.16; }
      gl_FragColor=vec4(out3(c*1.016*vT.z),${glass ? 'vC.a' : '1.'}); }` });
}

// ───────── 빛 지도 굽기 (원본 bake와 같은 식) ─────────
const CX = 24, T0 = [-16.6, 16.6, -16, 8.6], IRS = 3; // 건물 가운데에서 잰 그림 범위(m), 밝기 배율
// F: 여섯 층 [{ i: 0 다산관 · 1 충무관, k: 층, ibs: [[IB, 천장 높이]...], occ: [[x0, x1, z0, z1]...] 빛을 막는 벽, low: [...] 바닥에 닿은 물건, inside(x, z) }]
function* bakeLight(F) {
  const W = T0[1] - T0[0], D = T0[3] - T0[2], k = LITE ? 2 : 3, nx = Math.ceil(W * k), nz = Math.ceil(D * k), kk = 2, Tx = nx * kk, Tz = nz * kk, out = new Uint8Array(Tx * 2 * Tz * 3 * 4), x0 = T0[0], z0 = T0[2], kx = nx / W, kz = nz / D;
  const m = LITE ? 7 : 14, ew = Math.ceil(W * m), eh = Math.ceil(D * m), ec = cv(ew * 2, eh * 3), eg = ec.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, 9999, 9999);
  const ac = cv(Tx, Tz), ag = ac.getContext('2d', { willReadFrequently: true });
  for (const f of F) {
    yield; const oc = new Uint8Array(nx * nz), E = new Float32Array(nx * nz), Y = new Float32Array(nx * nz), inn = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (f.inside(x0 + (i + .5) / kx, z0 + (j + .5) / kz)) inn[j * nx + i] = 1;
    for (const s of f.occ) for (let j = Math.max(0, Math.floor((s[2] - z0) * kz + .3)); j < nz && (j < (s[3] - z0) * kz - .3 || j === Math.floor(((s[2] + s[3]) / 2 - z0) * kz)); j++) for (let i = Math.max(0, Math.floor((s[0] - x0) * kx + .3)); i < nx && (i < (s[1] - x0) * kx - .3 || i === Math.floor(((s[0] + s[1]) / 2 - x0) * kx)); i++) oc[j * nx + i] = 1;
    const vis = (ax, az, i, j) => { const dx = i + .5 - ax, dz = j + .5 - az, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) * 1.1); for (let q = 1; q < n; q++) { const t = q / n; if (oc[((az + dz * t) | 0) * nx + ((ax + dx * t) | 0)]) return false; } return true; };
    const splat = (x, z, R, fn, A) => { const ax = (x - x0) * kx, az = (z - z0) * kz, r = R * k; if (ax < 0 || az < 0 || ax >= nx || az >= nz) return; for (let j = Math.max(0, az - r | 0); j < Math.min(nz, az + r); j++) for (let i = Math.max(0, ax - r | 0); i < Math.min(nx, ax + r); i++) { const o = j * nx + i; if (!inn[o] || oc[o]) continue; const dx = (i + .5 - ax) / k, dz = (j + .5 - az) / k; if (dx * dx + dz * dz > R * R) continue; const v = fn(dx, dz); if (v > .003 && vis(ax, az, i, j)) A[o] += v; } };
    for (const [x, z, w, d, y, I] of f.ibs.flatMap((q) => q[0].lights)) { const h2 = y * y, a = Math.min(3, .25 + w * d) * I, mm = Math.max(1, Math.round(Math.max(w, d) / 1.8)); for (let q = 0; q < mm; q++) { const o = (q + .5) / mm - .5; splat(x + (w >= d ? o * w : 0), z + (w < d ? o * d : 0), Math.min(9, 3.6 * y), (dx, dz) => { const r = dx * dx + dz * dz; return a / mm * h2 / ((h2 + r) * (h2 + r)) * h2 * Math.max(0, 1 - r / (12.96 * h2)); }, E); } }
    for (const [x, z, ax, az, w, h, I] of f.ibs.flatMap((q) => q[0].wins)) splat(x + ax * .35, z + az * .35, 9, (dx, dz) => { const c = dx * ax + dz * az + .35; if (c < 0) return 0; const r = dx * dx + dz * dz; return I * w * h * .30 * (c + .3) / Math.sqrt(r + .3) / (2.2 + r * .55); }, Y);
    yield; const grow = (A) => { for (let p = 0; p < 2; p++) { const Q = A.slice(); for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i; if ((!oc[o] && inn[o]) || Q[o]) continue; let s = 0, n = 0; for (const e of [-1, 1, -nx, nx]) if (Q[o + e] > 0) { s += Q[o + e]; n++; } if (n) A[o] = s / n; } } };
    const blur = (A, r) => { let P = A; for (let p = 0; p < 2; p++) for (const [st, a, bb] of [[1, nx, nz], [nx, nz, nx]]) { const Q = new Float32Array(A.length); for (let l = 0; l < bb; l++) { const of = st === 1 ? l * nx : l; let s = 0, n = 0; for (let i = -r; i < a; i++) { if (i + r < a) { const o = of + (i + r) * st; if (!oc[o] && inn[o]) { s += P[o]; n++; } } if (i - r - 1 >= 0) { const o = of + (i - r - 1) * st; if (!oc[o] && inn[o]) { s -= P[o]; n--; } } if (i >= 0) Q[of + i * st] = n ? s / n : 0; } } P = Q; } return P; };
    let sm = 0, n = 0; for (let o = 0; o < E.length; o++) if (inn[o] && !oc[o]) { sm += E[o]; n++; }
    const gain = f.ibs.some((q) => q[0].lights.length) ? (f.lum ?? .66) / Math.max(1e-4, sm / Math.max(1, n)) : 1, be = blur(E, Math.round(1.6 * k)), by = blur(Y, Math.round(2.2 * k));
    for (let o = 0; o < E.length; o++) { E[o] = (E[o] * .55 + be[o] * .45) * gain; Y[o] = Math.min(1.1, Y[o] * .5 + by[o] * .4); } grow(E); grow(Y);
    yield; ag.fillStyle = '#fff'; ag.fillRect(0, 0, 9999, 9999); const kp = kx * kk, rect = (s, e) => ag.fillRect((s[0] - x0 - e) * kp, (s[2] - z0 - e) * kp, (s[1] - s[0] + 2 * e) * kp, (s[3] - s[2] + 2 * e) * kp);
    ag.shadowColor = 'rgba(0,0,0,.6)'; ag.fillStyle = 'rgba(0,0,0,.35)'; ag.shadowBlur = .9 * kp; for (const s of f.low) rect(s, .04); ag.shadowBlur = 0; ag.shadowColor = 'transparent'; const ad = ag.getImageData(0, 0, Tx, Tz).data;
    const sam = (A, i, j) => { const u = clamp((i + .5) / kk - .5, 0, nx - 1.001), v = clamp((j + .5) / kk - .5, 0, nz - 1.001), a = u | 0, c = v | 0, p = u - a, g = v - c, o = c * nx + a; return (A[o] * (1 - p) + A[o + 1] * p) * (1 - g) + (A[o + nx] * (1 - p) + A[o + nx + 1] * p) * g; };
    for (let j = 0; j < Tz; j++) for (let i = 0; i < Tx; i++) { const o = ((f.k * Tz + j) * Tx * 2 + f.i * Tx + i) * 4; out[o] = Math.min(255, sam(E, i, j) * 255 / IRS); out[o + 1] = Math.min(255, sam(Y, i, j) * 255 / IRS); out[o + 2] = ad[(j * Tx + i) * 4]; out[o + 3] = 255; }
    const ox = f.i * ew, oy = f.k * eh, em = (c, s) => { eg.fillStyle = c; eg.fillRect(ox + (s[0] - x0) * m, oy + (s[2] - z0) * m, (s[1] - s[0]) * m, (s[3] - s[2]) * m); };
    eg.save(); eg.beginPath(); eg.rect(ox, oy, ew, eh); eg.clip(); em('#0f0', T0); for (const [x, z, w, d] of f.ibs.flatMap((q) => q[0].lights)) em('#ff0', [x - w / 2, x + w / 2, z - d / 2, z + d / 2]); eg.restore();
  }
  const t = new THREE.DataTexture(out, Tx * 2, Tz * 3); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  const e = new THREE.CanvasTexture(ec); e.flipY = false; e.minFilter = THREE.LinearMipmapLinearFilter; return [t, e];
}

// ───────── 모아서 한 덩어리로 ─────────
// parts: [{ b: Builder, x, y, z(옮길 만큼), i(건물), k(층), H(천장 높이) }], pick(재질 이름) → 넣을지
const srgb8 = (v) => { v = clamp(v); return Math.round((v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055) * 255); };
function* merge(parts, kinds, pick) { let tick = 0;
  let nv = 0, ni = 0; const L = []; for (const p of parts) for (const k in p.b.b) { const B = p.b.b[k]; if (!B || !B.i.length || !pick(k)) continue; let id = kinds.indexOf(k); if (id < 0) { console.error('모르는 재질 ' + k); id = 0; } const both = BOTH[k]; L.push([p, B, id, both]); nv += B.v * (both ? 2 : 1); ni += B.i.length * (both ? 2 : 1); }
  if (!nv) return null; const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), C = new Uint8Array(nv * 4), U = new Float32Array(nv * 2), A = new Uint8Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, w = 0;
  for (const [p, B, id, both] of L) for (let side = 0; side < (both ? 2 : 1); side++) { const s = side ? -1 : 1, cn = B.c.length / B.v;
    for (let i = 0; i < B.v; i++) { if (!(++tick & 2047)) yield; const a = v + i; P[a * 3] = B.p[i * 3] + (p.x || 0); P[a * 3 + 1] = B.p[i * 3 + 1] + (p.y || 0); P[a * 3 + 2] = B.p[i * 3 + 2] + (p.z || 0); for (let q = 0; q < 3; q++) N[a * 4 + q] = Math.round(clamp(B.n[i * 3 + q] * s, -1, 1) * 127); for (let q = 0; q < 3; q++) C[a * 4 + q] = srgb8(B.c[i * cn + q]); C[a * 4 + 3] = cn > 3 ? Math.round(B.c[i * cn + 3] * 255) : 255; U[a * 2] = B.u[i * 2]; U[a * 2 + 1] = B.u[i * 2 + 1]; A[a * 4] = id; A[a * 4 + 1] = p.k || 0; A[a * 4 + 2] = p.i || 0; A[a * 4 + 3] = Math.round((p.H || 3.3) * 50); }
    for (let i = 0; i < B.i.length; i += 3) { I[w++] = v + B.i[i]; I[w++] = v + B.i[i + (side ? 2 : 1)]; I[w++] = v + B.i[i + (side ? 1 : 2)]; } v += B.v; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('col', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('aI', new THREE.BufferAttribute(A, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}
// ───────── 보이는 칸만 그리기 ─────────
// 건물 하나를 통째로 그리면 등 뒤와 옆까지 다 그리게 됨. 그래서 덩어리는 하나로 두되 삼각형을 칸(가로 · 세로 cell m, 높이 tall m)별로 모아 놓고,
// 매 화면 보이는 칸만 가까운 것부터 한 번의 명령(multi draw)으로 그림. 한 칸 안에서는 작은 면(살림) 먼저, 큰 면(벽 · 바닥) 나중 → 가려진 곳의 색을 계산하지 않게.
// 모양은 그대로이고 그리는 순서만 바뀜 (똑같은 평면에 겹친 면끼리는 원래 순서: ties)
export function* cells(g, cell, tall) {
  const P = g.attributes.position.array, I = g.index.array, n = I.length / 3, code = new Int32Array(n), ids = new Map(), box = [];
  for (let t = 0; t < n; t++) {
    if (!(t & 2047)) yield;
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, k = Math.floor((P[a] + P[b] + P[c]) / 3 / cell) * 1e6 + Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / cell) * 1e3 + Math.floor((P[a + 1] + P[b + 1] + P[c + 1]) / 3 / tall);
    let q = ids.get(k); if (q === undefined) { ids.set(k, q = box.length); box.push(new THREE.Box3()); }
    for (const v of [a, b, c]) box[q].expandByPoint(_v.set(P[v], P[v + 1], P[v + 2]));
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    code[t] = q * 16 + clamp(Math.floor(Math.log2(Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) + 1e-9)) + 9, 0, 15);
  }
  if (g.attributes.col) yield* ties(g, code, box);
  const at = new Int32Array(box.length * 16 + 1); for (let t = 0; t < n; t++) at[code[t] + 1]++; for (let i = 1; i < at.length; i++) at[i] += at[i - 1];
  g.userData.parts = box.map((b, i) => ({ start: at[i * 16] * 3, count: (at[i * 16 + 16] - at[i * 16]) * 3, box: b })); yield;
  const J = new I.constructor(I.length); for (let t = 0; t < n; t++) { const w = at[code[t]]++ * 3; J[w] = I[t * 3]; J[w + 1] = I[t * 3 + 1]; J[w + 2] = I[t * 3 + 2]; }
  g.index.array.set(J); return g;
}
const _v = new THREE.Vector3(), _pv = new THREE.Matrix4(), _fr = new THREE.Frustum();
// 똑같은 평면에 색이 다른 면이 겹쳐 있으면 나중에 그린 쪽이 보임 → 그런 면끼리는 같은 칸 · 같은 크기로 묶어서 원래 순서를 지킴 (안 그러면 겹친 곳의 색이 바뀌거나 얼룩짐)
function* ties(g, code, box) {
  const P = g.attributes.position.array, C = g.attributes.col.array, A = g.attributes.aI.array, I = g.index.array, n = code.length, planes = new Map(), up = new Int32Array(n).fill(-1);
  const root = (t) => { while (up[t] >= 0) t = up[t]; return t; };
  const look = (t) => { const i = I[t * 3] * 4; return ((C[i] << 16) | (C[i + 1] << 8) | C[i + 2]) * 256 + A[i]; }; // 색 + 재질
  for (let t = 0; t < n; t++) {
    if (!(t & 2047)) yield;
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const l = Math.hypot(x, y, z); if (l < 1e-7) continue; x /= l; y /= l; z /= l;
    const k = ((Math.round(x * 400) + 400) * 801 + Math.round(y * 400) + 400) * 801 + Math.round(z * 400) + 400, d = Math.round((x * P[a] + y * P[a + 1] + z * P[a + 2]) * 2000) + 1e6, key = k * 2e6 + d;
    const q = planes.get(key); if (q) q.push(t); else planes.set(key, [t]);
  }
  let work = 0;
  for (const L of planes.values()) {
    if (L.length < 2 || L.every((t) => look(t) === look(L[0]))) continue;
    const t0 = L[0] * 3, n0 = [0, 1, 2].map((q) => P[I[t0 + 1] * 3 + q] - P[I[t0] * 3 + q]), n1 = [0, 1, 2].map((q) => P[I[t0 + 2] * 3 + q] - P[I[t0] * 3 + q]), nx = Math.abs(n0[1] * n1[2] - n0[2] * n1[1]), ny = Math.abs(n0[2] * n1[0] - n0[0] * n1[2]), nz = Math.abs(n0[0] * n1[1] - n0[1] * n1[0]);
    const u = nx >= ny && nx >= nz ? 1 : 0, v = nz >= nx && nz >= ny ? 1 : 2; // 가장 크게 보이는 쪽에서 본 평면 좌표
    const T = L.map((t) => { const p = [0, 1, 2].map((j) => I[t * 3 + j] * 3), q = p.flatMap((i) => [P[i + u], P[i + v]]); return { t, q, x0: Math.min(q[0], q[2], q[4]), x1: Math.max(q[0], q[2], q[4]), y0: Math.min(q[1], q[3], q[5]), y1: Math.max(q[1], q[3], q[5]), c: look(t) }; }).sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < T.length; i++) for (let j = i + 1, a = T[i]; j < T.length && T[j].x0 < a.x1 - 5e-4; j++) {
      if (!(++work & 4095)) yield;
      const b = T[j]; if (a.c === b.c || b.y0 > a.y1 - 5e-4 || a.y0 > b.y1 - 5e-4) continue; // (색 · 재질이 같으면 어느 쪽이 보여도 같음)
      if (apart(a.q, b.q) || apart(b.q, a.q)) continue;
      const r = root(a.t), s = root(b.t); if (r !== s) up[Math.max(r, s)] = Math.min(r, s);
    }
  }
  yield;
  const top = new Map(); for (let t = 0; t < n; t++) { const r = root(t); if (r !== t) top.set(r, Math.max(top.get(r) ?? code[r] % 16, code[t] % 16)); }
  for (let t = 0; t < n; t++) { const r = root(t), k = top.get(r); if (k === undefined) continue; const q = Math.floor(code[r] / 16); if (t !== r) for (let j = 0; j < 3; j++) { const i = I[t * 3 + j] * 3; box[q].expandByPoint(_v.set(P[i], P[i + 1], P[i + 2])); } code[t] = q * 16 + k; }
}
// 평면 위의 두 삼각형이 a의 한 변을 사이에 두고 떨어져 있는지 (0.5mm보다 얇게 겹친 것은 떨어진 것으로 봄)
function apart(a, b) { for (let i = 0; i < 6; i += 2) { const j = (i + 2) % 6, o = (i + 4) % 6, ex = a[j] - a[i], ey = a[j + 1] - a[i + 1], l = Math.hypot(ex, ey) || 1, f = (x, y) => (ex * (y - a[i + 1]) - ey * (x - a[i])) / l, s = Math.sign(f(a[o], a[o + 1])); if (Math.max(s * f(b[0], b[1]), s * f(b[2], b[3]), s * f(b[4], b[5])) < 5e-4) return true; } return false; }
// geometry.userData.parts가 있는 메시를 보이는 칸만 그리게 바꿈 (three.js의 BatchedMesh가 쓰는 길을 빌림. 재질은 이런 메시끼리만 같이 쓸 것)
export function culled(m) {
  const L = m.geometry.userData.parts, all = m.geometry.index.count, by = m.geometry.index.array.BYTES_PER_ELEMENT, st = new Int32Array(L.length), ct = new Int32Array(L.length), see = [];
  Object.assign(m, { isBatchedMesh: true, _multiDrawInstances: null, _multiDrawStarts: st, _multiDrawCounts: ct, _multiDrawCount: 1, _matricesTexture: null, _indirectTexture: null, _colorsTexture: null, colorTexture: null }); ct[0] = all;
  m.onBeforeRender = (r, s, cam) => {
    if (!m.frustumCulled) { st[0] = 0; ct[0] = all; m._multiDrawCount = 1; return; } // 미리 그려 두는 중(game.js의 warm…): 모두 그림
    _fr.setFromProjectionMatrix(_pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); _v.setFromMatrixPosition(cam.matrixWorld); see.length = 0;
    for (const q of L) if (_fr.intersectsBox(q.box)) { q.d = q.box.distanceToPoint(_v); let i = see.length; while (i && see[i - 1].d > q.d) { see[i] = see[i - 1]; i--; } see[i] = q; }
    for (let i = 0; i < see.length; i++) { const q = see[i], k = q.skip && q.d > (LITE ? 9 : 22) ? q.skip : 0; st[i] = (q.start + k) * by; ct[i] = q.count - k; } // skip: 멀면 안 그려도 되는 잔 삼각형 수 (민족교육관의 창살 · 서까래 끝)
    m._multiDrawCount = see.length;
  };
  return m;
}
// 같은 모양을 여러 번 찍은 나무(InstancedMesh)를 한 덩어리로 풀어 놓음: 한 그루가 한 칸 → 안 보이는 나무는 안 그림
export function planted(o) {
  const a = o.geometry.attributes, nv = a.position.count, n = o.count, ix = o.geometry.index, ni = ix ? ix.count : nv, P = new Float32Array(nv * n * 3), N = new Float32Array(nv * n * 3), U = new Float32Array(nv * n * 2), C = new Float32Array(nv * n * 3), I = nv * n > 65535 ? new Uint32Array(ni * n) : new Uint16Array(ni * n), M = new THREE.Matrix4(), c = new THREE.Color(), parts = [];
  for (let k = 0; k < n; k++) { o.getMatrixAt(k, M); o.getColorAt(k, c); const e = M.elements, box = new THREE.Box3();
    for (let i = 0; i < nv; i++) { const v = k * nv + i, x = a.normal.getX(i), y = a.normal.getY(i), z = a.normal.getZ(i); _v.fromBufferAttribute(a.position, i).applyMatrix4(M); box.expandByPoint(_v); _v.toArray(P, v * 3); _v.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z).normalize().toArray(N, v * 3); U[v * 2] = a.uv.getX(i); U[v * 2 + 1] = a.uv.getY(i); C[v * 3] = a.color.getX(i) * c.r; C[v * 3 + 1] = a.color.getY(i) * c.g; C[v * 3 + 2] = a.color.getZ(i) * c.b; }
    for (let i = 0; i < ni; i++) I[k * ni + i] = (ix ? ix.getX(i) : i) + k * nv; parts.push({ start: k * ni, count: ni, box }); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.userData.parts = parts;
  return culled(new THREE.Mesh(g, o.material));
}
const keep = (m, solid = true) => { m.matrixAutoUpdate = false; m.userData.keep = true; m.userData.solid = solid; return m; }; // keep: mergeStatic이 다시 안 합침 · solid: 큰 화면 카메라(caster)는 가리는 것으로 봄

// ───────── 시작과 끝 ─────────
export function begin(lite, opt = {}) { // opt: sun 해 방향 · ao 구운 그늘을 씀 (민족교육관)
  LITE = !!lite; for (const k in IM) if (/^sg\d/.test(k)) delete IM[k];
  PAPER = new Shared(); KO = Object.keys(OM);
  const dim = { value: new THREE.Vector2(1, 1) }, ol = [...new Set(KO.map((k) => OM[k][0]))];
  TX = { sh: { value: null }, sm: { value: new THREE.Matrix4() }, sun: { value: V(...(opt.sun || [6, 22, 15])).normalize() }, ao: !!opt.ao, shOn: { value: 0 }, dim, okp: Object.fromEntries(KO.map((k) => [k, [ol.indexOf(OM[k][0]), OM[k][1], OM[k][2], 0]])) };
  seeded(3, () => { TX.out = arrayTex(ol.map((t) => OT[t]), LITE ? 256 : 512, 'out'); });
  TX.noise = (() => { const n = 256, c = cv(n), g = c.getContext('2d'), d = g.createImageData(n, n); seeded(5, () => { for (let i = 0; i < n * n; i++) { const v = 110 + rnd() * 90 + (rnd() < .06 ? 50 : 0); d.data.set([v, v, v, 255], i * 4); } }); g.putImageData(d, 0, 0); const o = cv(n); o.getContext('2d').drawImage(c, 0, 0); for (let i = 0; i < 8; i++) { g.globalAlpha = .05 / (.65 + .05 * i); const q = i * .785, m = i % 2 ? 2 : 1.2; g.drawImage(o, Math.cos(q) * m, Math.sin(q) * m); } return texOf(c, true, false); })();
}
// 대기실에서 미리: 무늬 묶음을 그려 둠 (begin · finishIn이 다시 씀)
export function* prewarm(lite) { if (TX) return; LITE = !!lite; const a = [...new Set(Object.keys(OM).map((k) => OM[k][0]))], b = [...new Set(Object.keys(IM).filter((k) => !/^sg\d/.test(k)).map((k) => IM[k][0] || 'plain'))]; yield* seededG(3, arrayDraw(a.map((t) => OT[t]), LITE ? 256 : 512, 'out')); yield* seededG(4, arrayDraw(b.map((t) => IT[t]), LITE ? 128 : 256, b.join())); }
export const dim = () => TX && TX.dim.value;
export const newIB = (i, k, H) => { const b = new IB(PAPER, k, H); b.bi = i; return b; };
// 아래 둘과 merge · bakeLight · prewarm은 큰 일이라 'yield'마다 쉬었다 갈 수 있음 (대기실에서 조금씩. game.js의 worldSteps 참고)
// 바깥 덩어리들 [이름별 Builder 목록] → 메시
export function* finishOut(world, groups) { const m = outMat(), out = []; for (const g of groups) { const q = yield* merge(g, KO, () => true); if (!q) continue; yield* cells(q, 10, 3.4); const o = keep(culled(new THREE.Mesh(q, m))); out.push(o); world.add(o); } return out; }
// 실내 여섯 층 → 건물마다 (벽 · 가구) + 종이 + 유리
export function* finishIn(world, floors) {
  KI = Object.keys(IM).filter((k) => !/^sg\d/.test(k)); const lay = [...new Set(KI.map((k) => IM[k][0] || 'plain'))]; for (const k of Object.keys(IM)) if (/^sg\d/.test(k)) KI.push(k);
  TX.ikp = Object.fromEntries(KI.map((k) => { const [t, , f0, gl, me] = IM[k]; return [k, [lay.indexOf(t || 'plain'), f0, gl, k === 'em' ? 2 : me]]; }));
  seeded(4, () => { TX.inn = arrayTex(lay.map((t) => IT[t]), LITE ? 128 : 256, lay.join()); }); yield; [TX.irr, TX.em] = yield* bakeLight(floors); yield;
  const main = inMat(), gl = inMat('gs'), pap = PAPER.atl.map((a) => { a.tex = texOf(a.c); return [a.key, inMat(a.tex)]; });
  const out = [];
  for (const i of [0, 1]) { const P = floors.filter((f) => f.i === i).flatMap((f) => f.ibs.map(([b, H]) => ({ b, x: i ? CX : -CX, y: f.k * 3.6, z: 0, i, k: f.k, H }))); const add = function* (L, pick, m, o = 0) { yield; const g = yield* merge(L, KI, pick); if (!g) return null; if (m === main) yield* cells(g, 6, 9); const q = keep(m === main ? culled(new THREE.Mesh(g, m)) : new THREE.Mesh(g, m), m !== gl); if (o) q.renderOrder = o; world.add(q); return q; };
    for (const k of [0, 1, 2]) { const q = yield* add(P.filter((f) => f.k === k), (n) => n !== 'gs' && !/^sg\d/.test(n), main); if (q) out.push({ i, k, mesh: q }); } // 층마다 따로: 지금 있는 층부터 그려서, 벽에 가려질 것의 색을 계산하지 않게
    yield* add(P, (n) => n === 'gs', gl, 5); for (const [key, m] of pap) { const q = yield* add(P, (n) => n === key, m); if (q) out.push({ i, paper: true, mesh: q }); } }
  for (const f of floors) for (const q of f.ibs) q[0].b = {};
  return out;
}
// 그림자: 맵을 처음 그리는 순간, 해가 보는 쪽에서 한 번만 찍음
export function shadowOnce(casters, world, box = [-46, 46, -1, 15, -27, 27]) {
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); const trigger = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); trigger.frustumCulled = false; trigger.renderOrder = -99; trigger.userData.keep = true; world.add(trigger); // 맨 먼저 그려지는 빈 점: 이때 그림자를 찍고 사라짐
  const [ax, bx, ay, by, az, bz] = box, sun = TX.sun.value, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); cam.position.copy(sun).multiplyScalar(80); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
  const inv = cam.matrixWorldInverse, b = new THREE.Box3(); for (const x of [ax, bx]) for (const y of [ay, by]) for (const z of [az, bz]) b.expandByPoint(V(x, y, z).applyMatrix4(inv)); Object.assign(cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: -b.max.z - 1, far: -b.min.z + 1 }); cam.updateProjectionMatrix();
  const n = LITE ? 1024 : 2048; let done = false; const tx = TX, again = () => { tx.shOn.value = 0; tx.sh.value = null; done = false; trigger.visible = true; };
  trigger.onBeforeRender = (r) => { if (done) return; done = true; trigger.visible = false; if (tx.off) tx.off(); const el = r.domElement; el.addEventListener('webglcontextrestored', again); tx.off = () => el.removeEventListener('webglcontextrestored', again); // (맵을 치울 때 떼어야 지난 맵이 메모리에 남지 않음)
    const rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true, generateMipmaps: false, format: THREE.RedFormat }); rt.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); rt.depthTexture.compareFunction = THREE.LessEqualCompare; rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.LinearFilter;
    const sc = new THREE.Scene(), solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); for (const c of casters) { let m; if (c.isInstancedMesh) { m = new THREE.InstancedMesh(c.geometry, new THREE.MeshBasicMaterial({ map: c.material.uniforms.uMap.value, alphaTest: .42, side: THREE.DoubleSide, colorWrite: false }), c.count); m.instanceMatrix = c.instanceMatrix; } else m = new THREE.Mesh(c.geometry, c.userData.cut ? new THREE.MeshBasicMaterial({ map: c.material.uniforms.uMap.value, alphaTest: .42, side: THREE.DoubleSide, colorWrite: false }) : solid); m.matrixAutoUpdate = false; m.matrix.copy(c.matrix); m.frustumCulled = false; sc.add(m); }
    const old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = true; r.setRenderTarget(rt); r.render(sc, cam); r.setRenderTarget(old); r.autoClear = ac;
    for (const m of sc.children) { m.material.dispose(); if (m.isInstancedMesh) { m.geometry.dispose(); m.dispose(); } } // (나무 틀은 그림자를 찍을 때만 씀)
    if (tx.rt) { tx.rt.depthTexture.dispose(); tx.rt.dispose(); } tx.sm.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); tx.sh.value = rt.depthTexture; tx.shOn.value = 1; tx.rt = rt; };
}
export function dispose() { if (!TX) return; if (TX.off) TX.off(); for (const k of ['out', 'inn', 'irr', 'em', 'noise', 'leaf', 'needle', 'small']) if (TX[k]) TX[k].dispose(); if (TX.rt) { TX.rt.depthTexture.dispose(); TX.rt.dispose(); } if (PAPER) for (const a of PAPER.atl) if (a.tex) a.tex.dispose(); PAPER = null; TX = null; }

// 하늘: 원본의 하늘 셰이더 (봄 낮)
export function sky() {
  const L = TX.sun.value, m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: L } }, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 uSun; ${SKYF}
    float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){ float s=n(p)*.5+n(p*2.1)*.27; return s<.32?0.:s+n(p*4.3)*.15+n(p*8.9)*.08; } // (.32 아래면 나머지를 더해도 구름이 안 됨)
    void main(){ vec3 v=normalize(d); vec3 c=skyc(v); float s=max(dot(v,uSun),0.); c+=${sl(SUNC)}*.5*(pow(s,60.)*.35+pow(s,900.)*1.2)+${sl(SUNC)}*smoothstep(.99985,.99993,s)*6.;
      if(v.y>.02){ vec2 p=v.xz/(v.y+.12); float a=fb(p*.55+3.); float m=smoothstep(.56,.8,a)*smoothstep(.02,.25,v.y)*.55; c=mix(c,mix(vec3(1.),${sl(HOR)},.35),m); }
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), m); o.frustumCulled = false; o.renderOrder = 9; o.userData.keep = true; return o;
}
