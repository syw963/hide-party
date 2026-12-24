// 변신할 수 있는 물건 20가지의 모양 + 한 판의 물건들을 그리는 곳. 폰(play.js)과 큰 화면(stage.js)이 같이 써요. 종류 · 크기는 rules.js의 TYPES.
//  · 의자 · 바퀴 의자 · 책상 · 분리수거통 · 상자 · 소화기 · 사물함 · 책은 정우가 준 캠퍼스 3D 파일의 가구(페인트볼 파티 kmlachung.js · kmladasan.js의 wch · och · table2 · bin · carton · ext · cab · books)를
//    그 색 그대로, 숨바꼭질 크기(반지름 r, 키 h)에 맞춰 옮긴 것. 나머지는 같은 색으로 새로 만듦
//  · 무늬 그림은 안 쓰고 꼭짓점 색만 씀. 땅에 가까울수록 어둡게, 윗면은 밝게 미리 칠해 둠 (그림자 없이도 바닥에 놓여 보이게)
//  · 같은 종류는 한 번에 그림(InstancedMesh). 변신한 사람도 같은 묶음에 넣으므로 진짜와 조금도 다르지 않음
import * as THREE from './vendor/three.module.min.js';
const { TYPES, clamp } = globalThis.Rules;
const PI = Math.PI, TAU = PI * 2, lerp = (a, b, t) => a + (b - a) * t, sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const colC = new Map(), Col = (c) => { let q = colC.get(c); if (!q) { const k = new THREE.Color(c); q = [k.r, k.g, k.b]; colC.set(c, q); } return q; };
const hash = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

// ---------- 만들기 도구 (원본 Builder를 꼭짓점 색만 쓰게 줄인 것) ----------
class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.M = new THREE.Matrix4(); this.st = []; }
  // (x, y, z)로 옮기고 ry만큼 돌린(필요하면 rx · rz로 기울인) 자리에서 그리기
  at(x, y, z, ry, f, rx = 0, rz = 0) { this.st.push(this.M.clone()); this.M.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z)); f(this); this.M = this.st.pop(); return this; }
  v(p, n, c) { const a = V(...p).applyMatrix4(this.M), q = V(...n).transformDirection(this.M); this.p.push(a.x, a.y, a.z); this.n.push(q.x, q.y, q.z); this.c.push(c[0], c[1], c[2]); return this.p.length / 3 - 1; }
  poly(P, col) { const a = V(...P[0]), n = V(0, 0, 0); for (let i = 1; i + 1 < P.length; i++) n.add(V(...P[i]).sub(a).cross(V(...P[i + 1]).sub(a))); n.normalize(); const c = Array.isArray(col) ? col : Col(col), id = P.map((p) => this.v(p, [n.x, n.y, n.z], c)); for (let i = 1; i + 1 < P.length; i++) this.i.push(id[0], id[i], id[i + 1]); return this; }
  quad(a, b, c, d, col) { return this.poly([a, b, c, d], col); }
  two(a, b, c, d, col, back) { this.quad(a, b, c, d, col); return this.quad(b, a, d, c, back || col); } // 앞뒤 다 보이는 얇은 판
  // f 앞(+z) b 뒤 r(+x) l(-x) t 위 d 밑
  box(x0, x1, y0, y1, z0, z1, col, f = 'fblrt') {
    if (f.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col); if (f.includes('b')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
    if (f.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col); if (f.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
    if (f.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col); if (f.includes('d')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col); return this;
  }
  // 돌려 깎은 모양. prof = [[반지름, 높이, 색?], …] 아래 → 위. 색이 바뀌거나 hard면 모가 짐. sq: 각기둥처럼 면을 평평하게
  lathe(prof, seg, col, { hard, flat, cap = 1, bot, turn = 0 } = {}) {
    const m = prof.length - 1, dir = (i) => { const a = turn - i / seg * TAU; return [Math.sin(a), Math.cos(a)]; };
    const nr = (k) => { const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1; return [(y1 - y0) / l, (r0 - r1) / l]; };
    const ns = (k, up) => { const a = nr(k); if (hard || flat) return a; const o = k + (up ? 1 : -1); if (o < 0 || o >= m) return a; const b = nr(o), d = a[0] * b[0] + a[1] * b[1]; if (d < 0.55) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
    for (let k = 0; k < m; k++) {
      const [r0, y0] = prof[k], [r1, y1, c1] = prof[k + 1], c = Col(c1 || col), A = ns(k, 0), B = ns(k, 1);
      if (flat) { for (let i = 0; i < seg; i++) { const [s, z] = dir(i + 1), [u, w] = dir(i), P = [[s * r0, y0, z * r0], [u * r0, y0, w * r0], [u * r1, y1, w * r1], [s * r1, y1, z * r1]]; this.poly(r0 < 1e-4 ? [P[1], P[2], P[3]] : r1 < 1e-4 ? [P[0], P[1], P[2]] : P, c); } continue; }
      const lo = [], hi = []; for (let i = 0; i <= seg; i++) { const [s, z] = dir(i); lo.push(this.v([s * r0, y0, z * r0], [s * A[0], A[1], z * A[0]], c)); hi.push(this.v([s * r1, y1, z * r1], [s * B[0], B[1], z * B[0]], c)); }
      for (let i = 0; i < seg; i++) { if (r0 > 1e-4) this.i.push(lo[i + 1], lo[i], hi[i]); if (r1 > 1e-4) this.i.push(lo[i + 1], hi[i], hi[i + 1]); }
    }
    const lid = (r, y, up, c) => { if (r < 1e-4) return; const P = []; for (let i = 0; i < seg; i++) { const [s, z] = dir(up ? seg - i : i); P.push([s * r, y, z * r]); } this.poly(P, c); };
    if (cap) lid(prof[m][0], prof[m][1], 1, typeof cap === 'string' ? cap : prof[m][2] || col); if (bot) lid(prof[0][0], prof[0][1], 0, col); return this;
  }
  // 점을 따라가는 각재 · 둥근 관 (n = 면 수)
  bar(P, r, col, n = 4, { end = 1 } = {}) {
    const A = P.map((p) => V(...p)), m = A.length - 1, C = Col(col), R = (i) => (Array.isArray(r) ? r[i] : r), T = A.map((_, i) => A[Math.min(m, i + 1)].clone().sub(A[Math.max(0, i - 1)]).normalize());
    let s = Math.abs(T[0].y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), ring = [];
    for (let i = 0; i <= m; i++) { s = s.clone().addScaledVector(T[i], -s.dot(T[i])).normalize(); const u = T[i].clone().cross(s); ring.push(Array.from({ length: n }, (_, k) => { const a = (k + 0.5) / n * TAU; return s.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a)); })); }
    for (let i = 0; i < m; i++) for (let k = 0; k < n; k++) { const q = (k + 1) % n, P0 = (j, w) => { const o = ring[j][w]; return [A[j].x + o.x * R(j), A[j].y + o.y * R(j), A[j].z + o.z * R(j)]; }; if (n < 5) this.quad(P0(i, k), P0(i, q), P0(i + 1, q), P0(i + 1, k), C); else { const N = (j, w) => { const o = ring[j][w]; return [o.x, o.y, o.z]; }, a = this.v(P0(i, k), N(i, k), C), b = this.v(P0(i, q), N(i, q), C), c = this.v(P0(i + 1, q), N(i + 1, q), C), d = this.v(P0(i + 1, k), N(i + 1, k), C); this.i.push(a, b, c, a, c, d); } }
    if (end) for (const j of end === 2 ? [m] : [0, m]) { const L = ring[j].map((o) => [A[j].x + o.x * R(j), A[j].y + o.y * R(j), A[j].z + o.z * R(j)]); this.poly(j ? L : L.reverse(), C); }
    return this;
  }
  // 공 모양에서 빚기. f(방향) → 자리, col(방향, 면 가운데) → 색. 면마다 한 색 (모난 느낌)
  ball(detail, f, col, soft) {
    const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, d = (i) => V(P.getX(i), P.getY(i), P.getZ(i)).normalize();
    for (let i = 0; i < P.count; i += 3) { const D = [d(i), d(i + 1), d(i + 2)], Q = D.map((q) => f(q)), m = D[0].clone().add(D[1]).add(D[2]).normalize(), c = col(m, [0, 1, 2].map((k) => (Q[0][k] + Q[1][k] + Q[2][k]) / 3));
      if (!c) continue; if (!soft) { this.poly(Q, c); continue; } const C = Array.isArray(c) ? c : Col(c), id = Q.map((q, k) => this.v(q, [D[k].x, D[k].y, D[k].z], C)); this.i.push(...id); }
    g.dispose(); return this;
  }
  // 둥글린 네모 덩이 (가방): 반폭 a · 높이 h · 반깊이 c. e가 작을수록 네모에 가까움
  pillow(a, h, c, col, { e = 0.42, nu = 12, nv = 6, taper = 0, sole } = {}) {
    const sp = (v) => Math.sign(v) * Math.pow(Math.abs(v), e), C = Col(col), S = Col(sole || col), id = [], pt = (i, j) => { const u = i / nu * TAU, v = (j / nv - 0.5) * PI, k = sp(Math.cos(v)), y = (sp(Math.sin(v)) + 1) / 2, t = 1 - taper * y; return [sp(Math.sin(u)) * k * a * t, y * h, sp(Math.cos(u)) * k * c * t]; };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = pt(i, j), q = V(...pt(i + 0.35, j)).sub(V(...pt(i - 0.35, j))), w = V(...pt(i, Math.min(nv, j + 0.35))).sub(V(...pt(i, Math.max(0, j - 0.35)))), n = j === 0 ? V(0, -1, 0) : j === nv ? V(0, 1, 0) : q.cross(w).normalize(); id.push(this.v(p, [n.x, n.y, n.z], j < 1 || (sole && j < 2) ? S : C)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const o = j * (nu + 1) + i, k = o + nu + 1; if (j) this.i.push(id[o], id[o + 1], id[k + 1]); if (j < nv - 1) this.i.push(id[o], id[k + 1], id[k]); } return this;
  }
}

// ---------- 색 (두 건물 실내의 것) ----------
const OAK = '#dcb87e', PLY = '#4b2a22', WINE = '#6b2f3f', TQ = '#8ccbd6', NAVY = '#40587c', INK = '#24262a', STEEL = '#a3a9ad', KRAFT = '#c1955a', KRAFT2 = '#b98d5c', TAPE = '#e0cda6', ST = ['#c9c6bc', '#bdb9ae', '#d8d5cb'], BK8 = ['#7a2f2a', '#2f4d7a', '#3f6b4a', '#d9d2bd', '#b98a2e', '#5a3f6e', '#8d5b3a', '#4f7f8c'];
const LEAF = ['#446a3a', '#4e7a3b', '#3d6236', '#5a8745'];

// ---------- 물건 20가지 ---------- (+z가 앞, 가운데가 원점, 바닥이 0)
const MAKE = {
  // 다산관 로비의 나무 의자 (wch): 휜 등받이 · 초록 방석
  chair(b) {
    const c = OAK, k = 0.84 / 0.82, y = (v) => v * k, w = 0.95, Z = 0.035;
    for (const s of [-1, 1]) { b.bar([[s * 0.185 * w, 0, 0.18 + Z - 0.02], [s * 0.18 * w, y(0.43), 0.165 + Z - 0.02]], 0.023, c); b.bar([[s * 0.185 * w, 0, -0.215 + Z], [s * 0.18 * w, y(0.45), -0.18 + Z], [s * 0.19 * w, y(0.76), -0.225 + Z]], 0.022, c); b.box(s * 0.17 - 0.01, s * 0.17 + 0.01, y(0.35), y(0.4), -0.16 + Z, 0.14 + Z, c, 'lrd'); b.box(s * 0.17 - 0.008, s * 0.17 + 0.008, y(0.16), y(0.185), -0.18 + Z, 0.14 + Z, c, 'lrt'); }
    b.box(-0.2, 0.2, y(0.4), y(0.43), -0.185 + Z, 0.185 + Z, c, 'fblrd'); b.box(-0.195, 0.195, y(0.43), y(0.475), -0.17 + Z, 0.18 + Z, '#525f38');
    for (const [u0, u1, z0, z1] of [[-0.225, -0.1, -0.175, -0.232], [-0.1, 0.1, -0.232, -0.232], [0.1, 0.225, -0.232, -0.175]]) { const l = y(0.62), h = y(0.82), a = z0 + Z, d = z1 + Z; b.quad([u0, l, a], [u1, l, d], [u1, h, d - 0.02], [u0, h, a - 0.02], c); b.quad([u1, l, d - 0.022], [u0, l, a - 0.022], [u0, h, a - 0.042], [u1, h, d - 0.042], c); b.quad([u0, h, a - 0.02], [u1, h, d - 0.02], [u1, h, d - 0.042], [u0, h, a - 0.042], '#ecd09c'); b.quad([u1, l, d], [u0, l, a], [u0, l, a - 0.022], [u1, l, d - 0.022], c); }
    for (const s of [-1, 1]) { const u = s * 0.225, P = [[u, y(0.62), -0.175 + Z], [u, y(0.62), -0.197 + Z], [u, y(0.82), -0.217 + Z], [u, y(0.82), -0.195 + Z]]; b.poly(s > 0 ? P : P.reverse(), c); }
  },
  // 교실의 성형합판 회전의자 (och) + 바퀴 다섯
  roller(b) {
    const sh = 0.47, w = 0.215;
    for (let i = 0; i < 5; i++) b.at(0, 0, 0, i / 5 * TAU + PI, (q) => { q.bar([[0, 0.115, 0.02], [0, 0.075, 0.275]], [0.026, 0.018], INK); q.box(-0.021, 0.021, 0, 0.056, 0.245, 0.301, '#0f1012'); q.box(-0.028, 0.028, 0.045, 0.07, 0.25, 0.285, '#3a3d42', 'flrt'); });
    b.lathe([[0.045, 0.07], [0.034, 0.13], [0.034, 0.26, INK], [0.02, 0.265, STEEL], [0.02, sh - 0.05, STEEL]], 8, INK, { cap: 0 }); b.box(-0.1, 0.1, sh - 0.055, sh - 0.02, -0.12, 0.12, INK, 'fblrd');
    b.box(-w, w, sh - 0.02, sh + 0.012, -0.185, 0.2, PLY, 'fblrtd'); b.quad([-w, sh - 0.02, 0.2], [w, sh - 0.02, 0.2], [w, sh - 0.045, 0.222], [-w, sh - 0.045, 0.222], PLY); b.quad([w, sh + 0.012, 0.2], [-w, sh + 0.012, 0.2], [-w, sh - 0.045, 0.222], [w, sh - 0.045, 0.222], PLY); b.box(-0.188, 0.188, sh + 0.012, sh + 0.045, -0.15, 0.185, WINE);
    const B = [[sh - 0.005, -0.175, 0.2], [sh + 0.13, -0.195, 0.195], [sh + 0.3, -0.225, 0.215], [sh + 0.44, -0.25, 0.2], [0.95, -0.262, 0.15]]; // 등받이: 허리가 들어가고 위가 넓음
    for (let i = 0; i < 4; i++) { const [y, z, a] = B[i], [Y, Z, A] = B[i + 1], t = 0.02; b.quad([-a, y, z], [a, y, z], [A, Y, Z], [-A, Y, Z], PLY); b.quad([a, y, z - t], [-a, y, z - t], [-A, Y, Z - t], [A, Y, Z - t], PLY); for (const s of [-1, 1]) { const P = [[s * a, y, z], [s * a, y, z - t], [s * A, Y, Z - t], [s * A, Y, Z]]; b.poly(s > 0 ? P : P.reverse(), '#8a6448'); } }
    b.quad([-0.15, 0.95, -0.262], [0.15, 0.95, -0.262], [0.15, 0.95, -0.282], [-0.15, 0.95, -0.282], '#8a6448');
    for (const [y0, z0, y1, z1, a0, a1] of [[sh + 0.16, -0.196, sh + 0.3, -0.221, 0.165, 0.178], [sh + 0.3, -0.221, sh + 0.42, -0.241, 0.178, 0.168]]) b.quad([-a0, y0, z0 + 0.012], [a0, y0, z0 + 0.012], [a1, y1, z1 + 0.012], [-a1, y1, z1 + 0.012], WINE);
  },
  // 연구실 책상 (table2): 나무 상판 · 회색 가림판 · 가는 다리 + 책상 속
  desk(b) {
    const a = 0.345, c = 0.235, h = 0.75, leg = '#8d9398'; b.box(-a, a, h - 0.032, h, -c, c, '#d3a675', 'fblrtd'); b.box(-a - 0.003, a + 0.003, h - 0.024, h - 0.01, -c - 0.003, c + 0.003, '#8f6a42', 'fblr');
    for (const s of [-1, 1]) { const x = s * (a - 0.045); for (const q of [-1, 1]) b.box(x - 0.017, x + 0.017, 0.012, h - 0.032, q * (c - 0.05) - 0.017, q * (c - 0.05) + 0.017, leg, 'fblr'); b.box(x - 0.02, x + 0.02, 0, 0.03, -c + 0.01, c - 0.01, '#4a4f54'); b.box(x - 0.012, x + 0.012, 0.2, 0.225, -c + 0.05, c - 0.05, leg, 'lrtd'); }
    b.box(-a + 0.045, a - 0.045, 0.3, h - 0.032, -c + 0.028, -c + 0.044, '#a9afb2', 'fbd');
    b.box(-0.25, 0.25, 0.57, 0.582, -c + 0.05, c - 0.05, STEEL, 'fbtd'); for (const s of [-1, 1]) b.box(s * 0.25 - 0.006, s * 0.25 + 0.006, 0.57, h - 0.032, -c + 0.05, c - 0.05, '#8d9398', 'flr'); b.quad([-0.25, 0.58, -0.18], [0.25, 0.58, -0.18], [0.25, 0.72, -0.18], [-0.25, 0.72, -0.18], '#4d5257');
    b.box(-0.2, 0.0, 0.582, 0.615, -0.1, 0.165, '#2f4d7a', 'flrt'); b.box(-0.19, -0.02, 0.615, 0.64, -0.1, 0.15, '#7a2f2a', 'flrt'); b.box(0.05, 0.2, 0.582, 0.605, -0.1, 0.15, '#d9d2bd', 'flrt'); b.at(0.1, h, -0.13, 0.12, (q) => { q.box(-0.09, 0.09, 0, 0.004, -0.06, 0.06, '#f3f3f0', 'fblrt'); });
  },
  // 로비의 동그란 의자
  stool(b) {
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, (i + 0.5) / 4 * TAU, (q) => { q.bar([[0, 0, 0.185], [0, 0.42, 0.115]], [0.016, 0.019], OAK); q.box(-0.02, 0.02, 0, 0.012, 0.168, 0.205, INK, 'fblr'); });
    b.lathe([[0.166, 0.15], [0.166, 0.172]], 12, '#c79b5c', { cap: 0 }); b.lathe([[0.148, 0.172], [0.148, 0.15]], 12, '#c79b5c', { cap: 0 }); b.lathe([[0.166, 0.172], [0.148, 0.172]], 12, '#c79b5c', { cap: 0 }); // 발걸이 고리
    b.lathe([[0.19, 0.4, '#b98a50'], [0.2, 0.408, OAK], [0.2, 0.43, OAK], [0.198, 0.432, '#5b7f86'], [0.204, 0.452, '#5b7f86'], [0.19, 0.474, '#6b949c'], [0.12, 0.48, '#6b949c']], 14, OAK, { bot: 1, cap: '#6b949c' });
  },
  // 충무관 뒤 복도의 뚜껑 달린 분리수거통 (bin)
  bin(b) {
    const k = 0.78 / 0.82, m = 0.93, c = '#12525a', f = (y0, y1, a, e, col) => { a *= m; e *= m; const d0 = a * 0.85, d1 = e * 0.85; for (let j = 0; j < 4; j++) b.at(0, 0, 0, j * PI / 2, (q) => { const [w0, w1, z0, z1] = j % 2 ? [d0, d1, a, e] : [a, e, d0, d1]; q.quad([-w0, y0 * k, z0], [w0, y0 * k, z0], [w1, y1 * k, z1], [-w1, y1 * k, z1], col); }); };
    f(0, 0.05, 0.178, 0.172, '#0a3338'); f(0.05, 0.54, 0.172, 0.21, c); f(0.47, 0.55, 0.225, 0.225, '#1d3f74'); f(0.54, 0.61, 0.234, 0.234, '#dfe2e2'); f(0.61, 0.8, 0.234, 0.135, '#eceeee'); f(0.8, 0.82, 0.135, 0.12, '#eceeee'); const T = 0.12 * m; b.quad([-T, 0.78, T * 0.85], [T, 0.78, T * 0.85], [T, 0.78, -T * 0.85], [-T, 0.78, -T * 0.85], '#f4f5f4');
    const z = (y) => lerp(0.234, 0.135, (y - 0.61) / 0.19) * 0.85 * m + 0.004; b.quad([-0.105, 0.635 * k, z(0.635)], [0.105, 0.635 * k, z(0.635)], [0.075, 0.785 * k, z(0.785)], [-0.075, 0.785 * k, z(0.785)], '#12494c'); // 넣는 구멍
    for (let i = 0; i < 3; i++) b.at(0, 0.29, 0.183, 0, (q) => { const a = i / 3 * TAU + PI / 2, P = (r, t) => [Math.cos(a + t) * r, Math.sin(a + t) * r, Math.sin(a + t) * r * 0.07]; q.poly([P(0.085, 0.95), P(0.045, 0.95), P(0.045, -0.35), P(0.085, -0.35)], '#eef1f0'); q.poly([P(0.108, 0.85), P(0.022, 0.85), P(0.066, 1.42)], '#eef1f0'); }); // 재활용 표시
    b.quad([-0.09, 0.4 * k, 0.1935], [0.09, 0.4 * k, 0.1935], [0.09, 0.45 * k, 0.1965], [-0.09, 0.45 * k, 0.1965], '#e0a03a'); for (const s of [-1, 1]) b.box(s * 0.21 - 0.012, s * 0.21 + 0.012, 0.5 * k, 0.54 * k, -0.06, 0.06, '#0a3338', 'fblrd');
  },
  // 흰 화분에 심은 잎 넓은 나무
  plant(b) {
    b.lathe([[0.175, 0, '#cfcac0'], [0.185, 0.03, '#cfcac0'], [0.15, 0.032, '#e9e6df'], [0.205, 0.34, '#e9e6df'], [0.222, 0.342, '#f3f1ec'], [0.226, 0.4, '#f3f1ec'], [0.196, 0.4, '#f3f1ec'], [0.188, 0.35, '#8d7a66']], 12, '#e9e6df', { cap: '#4a3527' });
    for (const [x, z, h] of [[0, 0, 1.02], [0.05, 0.03, 0.74], [-0.05, -0.02, 0.86]]) b.bar([[x * 0.6, 0.34, z * 0.6], [x * 1.1, h * 0.7, z], [x * 0.5, h, z * 0.4]], [0.016, 0.013, 0.008], '#6d5a3c', 4, { end: 0 });
    const L = [[1.03, 0.3, 0.34, 0.95], [1.02, 2.4, 0.34, 0.9], [1.0, 4.5, 0.35, 0.92], [1.04, 1.4, 0.25, 1.25], [0.9, 1.3, 0.4, 0.62], [0.88, 3.4, 0.4, 0.6], [0.84, 5.4, 0.41, 0.62], [0.72, 0.4, 0.42, 0.34], [0.7, 2.2, 0.42, 0.36], [0.68, 3.9, 0.42, 0.32], [0.6, 5.1, 0.4, 0.2], [0.53, 1.2, 0.4, 0.12]];
    L.forEach(([y, a, len, up], i) => b.at(0, y, 0, a, (q) => { // 잎: 가운데가 접히고 끝이 처짐
      const w = len * 0.3, c = [LEAF[1], LEAF[3], '#6f9f52'][i % 3], d = LEAF[(i % 2) * 2], R = 0.285, E = (t) => { const r = 0.03 + (R - 0.03) * Math.sin(Math.min(1, t) * PI / 2 * lerp(1, 0.62, Math.min(1, up))) * (up > 0.8 ? 0.98 : 1), h = len * up * t * 0.92 - t * t * len * 0.42 * (up > 0.8 ? 0.55 : 1); return [Math.min(R, r), h]; }, W = [0, 0.95, 0.8, 0], T = [0.12, 0.42, 0.74, 1];
      for (let k = 0; k < 3; k++) { const [r0, h0] = E(T[k]), [r1, h1] = E(T[k + 1]), a0 = w * W[k], a1 = w * W[k + 1]; for (const s of [-1, 1]) { const P = [[0, h0, r0], [s * a0, h0 + a0 * 0.35, r0 - a0 * 0.12], [s * a1, h1 + a1 * 0.35, r1 - a1 * 0.12], [0, h1, r1]].filter((p, n, A) => n === 0 || Math.hypot(p[0] - A[n - 1][0], p[1] - A[n - 1][1], p[2] - A[n - 1][2]) > 1e-4); q.poly(s > 0 ? P.slice().reverse() : P, s > 0 ? c : d); q.poly(s > 0 ? P : P.slice().reverse(), '#5d7f4c'); } }
      q.bar([[0, -0.12, 0], [0, E(T[0])[1], E(T[0])[0]]], 0.007, '#6f8a4a', 3, { end: 0 }); }));
  },
  box(b) { carton(b, 0, 0, 0, 0.5, 0.48, 0.42, 0, KRAFT, 1); },
  // 겹쳐 쌓은 상자 셋 (carton)
  boxes(b) { carton(b, 0, 0, 0, 0.56, 0.42, 0.48, 0.03, KRAFT2, 2); carton(b, 0.01, 0.42, -0.005, 0.48, 0.36, 0.42, -0.13, '#c89a52', 1); carton(b, -0.02, 0.78, 0.01, 0.38, 0.27, 0.32, 0.22, '#d8cdb8', 3); },
  // 소화기 (ext): 받침 위에 세움
  fire(b) {
    const R = '#c5202a'; b.lathe([[0.17, 0, '#3a3d42'], [0.175, 0.02, '#4a4e54'], [0.15, 0.045, '#4a4e54'], [0.122, 0.05, '#2b2d31']], 12, '#4a4e54');
    b.lathe([[0.104, 0.045, '#8f141c'], [0.108, 0.07, R], [0.108, 0.4, R], [0.1, 0.44, R], [0.074, 0.475, '#d2303a'], [0.036, 0.495, '#d2303a'], [0.03, 0.51, '#b9bcbd'], [0.03, 0.535, '#b9bcbd']], 12, R);
    for (const i of [-1, 0]) { const P = (k, y, r = 0.1095) => [Math.sin(k * TAU / 12) * r, y, Math.cos(k * TAU / 12) * r], Q = (y0, y1, c, r, a = 0) => b.quad(P(i + (i ? a : 0), y0, r), P(i + 1 - (i ? 0 : a), y0, r), P(i + 1 - (i ? 0 : a), y1, r), P(i + (i ? a : 0), y1, r), c); Q(0.15, 0.36, '#f1efe8'); Q(0.29, 0.345, '#c5202a', 0.1105, 0.14); Q(0.235, 0.255, '#6d7072', 0.1105, 0.14); Q(0.185, 0.205, '#6d7072', 0.1105, 0.3); }
    b.box(-0.022, 0.022, 0.52, 0.565, -0.03, 0.045, '#222428'); b.bar([[0, 0.548, 0.03], [0, 0.56, 0.12]], [0.014, 0.012], '#222428'); b.bar([[0, 0.575, -0.01], [0, 0.605, 0.05], [0, 0.6, 0.125]], 0.013, '#17181a'); b.lathe([[0.02, 0], [0.02, 0.012]], 8, '#d8b23a'); // 손잡이
    b.at(0.024, 0.54, 0.005, PI / 2, (q) => { q.lathe([[0.02, 0, '#e8e8e4'], [0.02, 0.014, '#e8e8e4']], 8, '#e8e8e4', { cap: '#3f9a58' }); }, PI / 2);
    b.bar([[-0.02, 0.54, 0], [-0.075, 0.535, 0.01], [-0.128, 0.46, 0.03], [-0.135, 0.3, 0.04], [-0.13, 0.17, 0.042]], 0.0115, '#1c1c1c', 5); b.bar([[-0.13, 0.19, 0.042], [-0.13, 0.09, 0.042]], [0.014, 0.026], '#111214', 6);
  },
  // 쌓아 둔 책
  books(b) {
    const H = [0.062, 0.05, 0.07, 0.045, 0.058, 0.048, 0.066, 0.042, 0.054], K = 0.5 / H.reduce((p, q) => p + q, 0); let y = 0;
    H.forEach((v, i) => { const h = v * K, w = lerp(0.36, 0.27, i / 8) + (hash(i, 3) - 0.5) * 0.03, d = w * 0.72, r = (hash(i, 7) - 0.5) * 0.55 + (i === 5 ? 0.4 : 0), c = BK8[(i * 3 + 1) % 8], a = w / 2, e = d / 2, t = 0.007, pg = '#efe8d6'; b.at((hash(i, 1) - 0.5) * 0.03, y, (hash(i, 2) - 0.5) * 0.03, r, (q) => { // 책등이 앞
      q.box(-a, a, h - t, h, -e, e, c, 'fblrtd'); q.box(-a, a, 0, t, -e, e, c, i ? 'fblrt' : 'blrt'); q.box(-a, a, t, h - t, e - 0.012, e, c, 'f'); q.box(-a + 0.01, a - 0.01, t, h - t, -e + 0.01, e - 0.012, pg, 'blr'); q.quad([-a * 0.62, h * 0.3, e + 0.0015], [a * 0.35, h * 0.3, e + 0.0015], [a * 0.35, h * 0.7, e + 0.0015], [-a * 0.62, h * 0.7, e + 0.0015], c === '#d9d2bd' ? '#8a6b3a' : '#ead9a8'); }); y += h; });
  },
  // 우산꽂이: 둥근 통에 접은 우산 넷
  umbrella(b) {
    b.lathe([[0.2, 0, '#2f4260'], [0.2, 0.025, '#2f4260'], [0.172, 0.04, NAVY], [0.172, 0.4, NAVY], [0.172, 0.402, '#dfe3e6'], [0.18, 0.41, '#dfe3e6'], [0.18, 0.435, '#dfe3e6'], [0.165, 0.435, '#dfe3e6'], [0.162, 0.36, '#1d2a3e']], 12, NAVY, { cap: '#141c29' });
    for (const y of [0.13, 0.3]) b.lathe([[0.1735, y], [0.1735, y + 0.018]], 12, '#5f7aa3', { cap: 0 });
    for (const [x, z, c, d, tx, tz, a] of [[0.065, 0.055, '#c8443c', '#a8342e', 0.17, 0.16, 0.6], [-0.075, 0.03, '#e3b13c', '#c4922a', 0.1, -0.2, 2.6], [0.03, -0.075, '#3f8f8a', '#2f736f', -0.2, 0.05, 4.4], [-0.02, 0.09, '#e6e3dc', '#c6c2b8', 0.14, 0.02, 5.5]]) b.at(x, 0.1, z, a, (q) => {
      q.lathe([[0.044, 0.27, c], [0.045, 0.44, c], [0.026, 0.5, d], [0.018, 0.52, c]], 5, c, { flat: 1, cap: 0 }); q.bar([[0, 0.5, 0], [0, 0.63, 0]], 0.0095, STEEL, 3, { end: 0 }); const h = hash(a) * 0.035; q.bar([[0, 0.61, 0], [0, 0.69 + h, 0], [0, 0.722 + h, 0.02], [0, 0.722 + h, 0.05], [0, 0.69 + h, 0.066]], 0.014, '#7a4a28', 3, { end: 2 }); }, tz * 0.55, -tx * 0.55);
  },
  // 생수통을 얹은 정수기
  water(b) {
    const W = '#e9ebea', a = 0.168, c = 0.165, y = 0.9; b.box(-a + 0.015, a - 0.015, 0, 0.04, -c + 0.02, c - 0.015, '#54585a', 'fblr'); b.box(-a, a, 0.04, y, -c, c - 0.03, W, 'blr'); b.box(-a, a, 0.04, 0.5, c - 0.03, c, W, 'flrt'); b.box(-a, a, 0.76, y, c - 0.03, c, W, 'flrd'); b.box(-a, a, y - 0.001, y, -c, c, '#f6f7f6', 't');
    b.quad([-a, 0.5, c - 0.03], [a, 0.5, c - 0.03], [a, 0.76, c - 0.03], [-a, 0.76, c - 0.03], '#5e8fa8'); for (const s of [-1, 1]) b.box(s * a - (s > 0 ? 0.018 : 0), s * a + (s > 0 ? 0 : 0.018), 0.5, 0.76, c - 0.03, c, W, 'flr');
    b.quad([-0.13, 0.09, c + 0.002], [0.13, 0.09, c + 0.002], [0.13, 0.44, c + 0.002], [-0.13, 0.44, c + 0.002], '#d5dadb'); b.box(0.085, 0.1, 0.25, 0.33, c, c + 0.012, STEEL, 'flrtd'); b.box(-0.12, 0.12, 0.5, 0.515, c - 0.028, c + 0.03, '#7d8588', 'flrtd'); // 문 · 물받이
    for (const [s, q] of [[-1, '#d23b34'], [1, '#2f6fae']]) { b.box(s * 0.06 - 0.018, s * 0.06 + 0.018, 0.665, 0.7, c - 0.03, c + 0.012, '#f3f4f3', 'flrtd'); b.box(s * 0.06 - 0.02, s * 0.06 + 0.02, 0.7, 0.725, c - 0.03, c + 0.018, q, 'flrt'); b.quad([s * 0.06 - 0.018, 0.8, c + 0.002], [s * 0.06 + 0.018, 0.8, c + 0.002], [s * 0.06 + 0.018, 0.836, c + 0.002], [s * 0.06 - 0.018, 0.836, c + 0.002], q); }
    b.lathe([[0.075, y, '#dfe6ea'], [0.07, y + 0.035, '#a9d3e8'], [0.125, y + 0.075, '#7dbbe0'], [0.13, y + 0.1, '#7dbbe0'], [0.13, y + 0.165, '#7dbbe0'], [0.122, y + 0.175, '#6fb0d8'], [0.13, y + 0.187, '#7dbbe0'], [0.13, y + 0.25, '#a4d3ec'], [0.13, y + 0.31, '#bfe2f3'], [0.11, y + 0.34, '#d2ecf7'], [0.05, 1.25, '#d2ecf7']], 12, '#7dbbe0');
  },
  // 나무 사물함 (cab): 청록 문 여섯
  locker(b) {
    const a = 0.255, h = 1.3, d = 0.235, W = '#b99762', T = '#c9a873'; b.box(-a + 0.02, a - 0.02, 0, 0.06, -d + 0.02, d - 0.03, '#4a3420', 'fblr'); b.box(-a, a, 0.05, h - 0.03, -d, d - 0.012, W, 'fblrd'); b.box(-a - 0.008, a + 0.008, h - 0.032, h, -d, d, T, 'fblrtd');
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) { const x0 = (i ? 0.006 : -a + 0.014), x1 = (i ? a - 0.014 : -0.006), y0 = 0.075 + j * 0.397, y1 = y0 + 0.383, c = (i + j) % 2 ? TQ : '#7fbfcb', x = i ? x0 + 0.032 : x1 - 0.032; b.box(x0, x1, y0, y1, d - 0.012, d, c, 'flrt'); // 문 · 통풍구 · 이름표 · 손잡이
      const m = (x0 + x1) / 2; for (let k = 0; k < 3; k++) b.quad([m - 0.055, y1 - 0.052 - k * 0.022, d + 0.0015], [m + 0.055, y1 - 0.052 - k * 0.022, d + 0.0015], [m + 0.055, y1 - 0.042 - k * 0.022, d + 0.0015], [m - 0.055, y1 - 0.042 - k * 0.022, d + 0.0015], '#3f6a74'); b.quad([m - 0.04, y1 - 0.165, d + 0.002], [m + 0.04, y1 - 0.165, d + 0.002], [m + 0.04, y1 - 0.125, d + 0.002], [m - 0.04, y1 - 0.125, d + 0.002], '#f3efe2'); b.box(x - 0.009, x + 0.009, y0 + 0.11, y0 + 0.18, d, d + 0.02, '#e0c060', 'flrtd'); }
  },
  // 지구본: 나무 받침 · 놋쇠 고리
  globe(b) {
    const cy = 0.445, R = 0.205; b.lathe([[0.17, 0, '#7a4a28'], [0.175, 0.02, '#8a5530'], [0.13, 0.045, '#8a5530'], [0.045, 0.06, '#8a5530'], [0.028, 0.09, '#7a4a28'], [0.03, 0.2, '#8a5530']], 10, '#8a5530');
    const land = (la, lo) => { const E = [[45, 95, 30, 58], [22, 80, 14, 26], [50, 20, 16, 30], [2, 22, 32, 20], [22, 5, 14, 22], [47, -100, 20, 34], [66, -110, 10, 44], [18, -98, 9, 12], [-12, -60, 24, 17], [-38, -68, 16, 7], [-25, 134, 11, 20], [74, -40, 9, 18], [62, 105, 12, 60]]; for (const [a, o, p, q] of E) { let d = lo - o; if (d > 180) d -= 360; if (d < -180) d += 360; if (((la - a) / p) ** 2 + (d / q) ** 2 < 1) return 1; } return 0; };
    b.at(0, cy, 0, 0, (g) => { g.at(0, 0, 0, -1.75, (q) => { q.ball(3, (d) => [d.x * R, d.y * R, d.z * R], (m) => { const la = Math.asin(m.y) * 180 / PI, lo = Math.atan2(m.x, m.z) * 180 / PI; return Math.abs(la) > 76 ? '#eef3f2' : land(la, lo) ? (Math.abs(la) < 26 && hash(la, lo) < 0.8 ? '#7fa650' : Math.abs(la) > 56 ? '#b9c27a' : hash(lo, la) < 0.4 ? '#d2b45e' : '#8fae55') : Math.abs(la) > 50 ? '#4f94bd' : '#3f86b8'; }, 1); });
      const P = []; for (let i = 0; i <= 10; i++) { const t = -PI / 2 + i / 10 * PI; P.push([Math.cos(t) * 0.232, Math.sin(t) * 0.232, 0]); } g.bar(P, 0.0125, '#d0a548', 3); g.bar([[0, -0.262, 0], [0, -0.2, 0]], 0.014, '#d0a548', 4); g.bar([[0, 0.2, 0], [0, 0.262, 0]], [0.014, 0.016], '#d0a548', 5); }, 0, -0.3);
  },
  // 책가방: 앞주머니 · 어깨끈 · 손잡이
  bag(b) {
    const N = '#33517d', D = '#27406a', O = '#d98a34'; b.at(0, 0, -0.02, 0, (q) => { q.pillow(0.17, 0.465, 0.108, N, { e: 0.5, taper: 0.1, sole: '#1f3253', nu: 12, nv: 7 });
      q.at(0, 0.035, 0.1, 0, (g) => { g.pillow(0.125, 0.215, 0.052, D, { e: 0.45, nu: 12, nv: 5 }); }); q.box(-0.085, 0.085, 0.193, 0.203, 0.145, 0.153, O, 'flrtd'); q.box(0.075, 0.088, 0.16, 0.2, 0.148, 0.158, '#e8e6de', 'flrtd'); });
    const zip = []; for (let i = 0; i <= 8; i++) { const t = i / 8 * PI; zip.push([Math.cos(t) * 0.135, 0.29 + Math.sin(t) * 0.135, 0.083 - Math.sin(t) * 0.018]); } b.bar(zip, 0.0075, O, 3, { end: 0 });
    b.bar([[-0.05, 0.445, -0.045], [-0.042, 0.487, -0.045], [0.042, 0.487, -0.045], [0.05, 0.445, -0.045]], 0.012, '#1f3253', 4); b.quad([-0.045, 0.33, 0.0925], [0.045, 0.33, 0.0925], [0.045, 0.37, 0.0905], [-0.045, 0.37, 0.0905], '#ece8dc');
    for (const s of [-1, 1]) { b.bar([[s * 0.07, 0.42, -0.105], [s * 0.085, 0.38, -0.155], [s * 0.095, 0.24, -0.17], [s * 0.115, 0.09, -0.135], [s * 0.12, 0.05, -0.105]], [0.02, 0.022, 0.02, 0.011, 0.009], '#1f3253', 4); }
    b.at(0.186, 0, -0.02, 0, (q) => { q.lathe([[0.034, 0.03, '#1f3253'], [0.036, 0.12, '#1f3253'], [0.03, 0.121, TQ], [0.03, 0.2, TQ], [0.017, 0.225, '#e8e6de'], [0.017, 0.25, '#e8e6de']], 7, TQ); }); // 옆주머니의 물병
  },
  // 고깔
  cone(b) {
    const O = '#ee6526', W = '#f4f1ea', r = (y) => lerp(0.128, 0.03, (y - 0.03) / 0.66); b.box(-0.163, 0.163, 0, 0.03, -0.163, 0.163, '#d9551c', 'fblr'); b.box(-0.163, 0.163, 0.029, 0.03, -0.163, 0.163, O, 't'); for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * PI / 2 + PI / 4, (q) => { q.box(-0.035, 0.035, 0, 0.036, 0.175, 0.212, '#b8430f', 'fblrt'); });
    const P = [[0.145, 0.03, O], [r(0.05), 0.05, O]]; for (const [y, c] of [[0.23, O], [0.34, W], [0.43, O], [0.52, W], [0.66, O]]) P.push([r(P[P.length - 1][1]) + (c === W ? 0.0015 : 0), P[P.length - 1][1] + 0.0005, c], [r(y) + (c === W ? 0.0015 : 0), y, c]); P.push([0.032, 0.7, O], [0.02, 0.7, O]); b.lathe(P, 14, O, { cap: '#5a2410' });
  },
  // 석등: 받침 · 기둥 · 불 켜는 칸 · 지붕돌 · 꼭지
  lantern(b) {
    const o = { flat: 1, turn: PI / 8 }, G = '#f3c56a'; b.lathe([[0.3, 0, ST[1]], [0.3, 0.075, ST[1]], [0.285, 0.085, ST[0]], [0.225, 0.1, ST[0]], [0.215, 0.13, ST[0]], [0.12, 0.185, ST[1]], [0.09, 0.2, ST[1]]], 8, ST[0], { ...o, cap: 0 });
    b.lathe([[0.088, 0.19, ST[0]], [0.08, 0.36, ST[0]], [0.098, 0.37, ST[2]], [0.098, 0.4, ST[2]], [0.08, 0.41, ST[2]], [0.088, 0.56, ST[0]]], 8, ST[0], { ...o, cap: 0 }); b.lathe([[0.09, 0.55, ST[1]], [0.2, 0.62, ST[1]], [0.215, 0.665, ST[0]], [0.19, 0.68, ST[2]], [0.15, 0.68, ST[2]]], 8, ST[0], o);
    b.lathe([[0.15, 0.68, '#4a3c2c'], [0.15, 0.9, '#4a3c2c']], 8, '#4a3c2c', { ...o, cap: 0 }); // 불 켜는 칸: 네 면은 창, 네 면은 돌
    for (let i = 0; i < 8; i++) b.at(0, 0, 0, i * PI / 4, (q) => { const z = 0.15 * Math.cos(PI / 8), w = 0.15 * Math.sin(PI / 8); if (i % 2) q.quad([-w, 0.68, z + 0.006], [w, 0.68, z + 0.006], [w, 0.9, z + 0.006], [-w, 0.9, z + 0.006], ST[0]); else { q.quad([-w + 0.014, 0.71, z + 0.002], [w - 0.014, 0.71, z + 0.002], [w - 0.014, 0.87, z + 0.002], [-w + 0.014, 0.87, z + 0.002], G); q.box(-w, w, 0.68, 0.71, z - 0.01, z + 0.008, ST[2], 'ft'); q.box(-w, w, 0.87, 0.9, z - 0.01, z + 0.008, ST[2], 'fd'); for (const s of [-1, 1]) q.box(s * w - 0.013, s * w + 0.013, 0.68, 0.9, z - 0.01, z + 0.008, ST[2], 'flr'); } });
    b.lathe([[0.15, 0.895, ST[1]], [0.3, 0.915, ST[1]], [0.318, 0.96, ST[0]], [0.24, 0.985, ST[2]], [0.14, 1.055, ST[2]], [0.085, 1.12, ST[2]]], 8, ST[0], o); b.lathe([[0.05, 1.115, ST[1]], [0.075, 1.15, ST[0]], [0.05, 1.18, ST[0]], [0.072, 1.215, ST[2]], [0.06, 1.255, ST[2]], [0.0, 1.3, ST[2]]], 6, ST[0], { cap: 0 });
  },
  // 동글동글 다듬은 나무
  topiary(b) {
    b.bar([[0.01, 0, 0.0], [-0.015, 0.12, 0.01], [0.01, 0.3, 0]], [0.062, 0.045, 0.05], '#6a4f38', 6, { end: 0 }); for (const a of [0.5, 2.7, 4.6]) b.bar([[Math.sin(a) * 0.1, 0.0, Math.cos(a) * 0.1], [0, 0.09, 0]], [0.012, 0.03], '#5d4431', 4, { end: 0 });
    const S = (d, o = 0) => [d.x * (0.4 + o), 0.62 + d.y * (0.385 + o), d.z * (0.4 + o)], C = ['#2c5226', '#356030', '#27491f', '#3f6d35'], tone = (y, h, k) => Col(C[h * 4 | 0]).map((v) => v * (0.5 + 0.75 * sstep(-0.9, 0.95, y)) * k);
    b.ball(2, (d) => S(d, -0.012 + 0.03 * hash(d.x * 9, d.y * 9, d.z * 9)), (m, c) => tone(m.y, hash(c[0] * 9, c[1] * 9, c[2] * 9), 0.62)); // 속은 어둡게, 겉에는 잎 뭉치를 비늘처럼
    for (let i = 0; i < 132; i++) { const y = 1 - 2 * (i + 0.5) / 132, r = Math.sqrt(1 - y * y), a = i * 2.39996 + hash(i, 1) * 0.5, d = V(Math.sin(a) * r, y, Math.cos(a) * r), u = V(Math.cos(a), 0, -Math.sin(a)), w = d.clone().cross(u).multiplyScalar(d.clone().cross(u).y < 0 ? -1 : 1), t = (hash(i, 2) - 0.5) * 1.6, e = 0.06 + hash(i, 3) * 0.035, q = S(d, 0.012), P = (s, v, o) => { const x = (s * Math.cos(t) - v * Math.sin(t)) * e, z = (s * Math.sin(t) + v * Math.cos(t)) * e; return [q[0] + u.x * x + w.x * z + d.x * o, Math.min(1.05, q[1] + u.y * x + w.y * z + d.y * o), q[2] + u.z * x + w.z * z + d.z * o]; }; b.poly([P(-0.95, -0.8, -0.03), P(0.95, -0.8, -0.03), P(0.55, 0.75, 0.026), P(-0.55, 0.75, 0.026)], tone(y, hash(i, 4), 0.9 + 0.75 * hash(i, 5))); }
  },
  // 이끼 낀 바위
  rock(b) {
    const n = (d) => 0.9 + 0.13 * Math.sin(d.x * 2.6 + 0.7) * Math.cos(d.z * 2.9 - 0.4) + 0.06 * Math.sin(d.y * 4 + d.x * 3) + (hash(Math.round(d.x * 40), Math.round(d.y * 40), Math.round(d.z * 40)) - 0.5) * 0.1;
    b.ball(2, (d) => { const k = Math.min(1, n(d)), l = Math.hypot(d.x, d.z) || 1, w = d.y < 0.1 ? lerp(1, 0.93, clamp(-d.y * 1.6, 0, 1)) / l : Math.pow(l, 0.8) / l; return [d.x * 0.475 * k * w, clamp(0.16 + d.y * 0.46 * (0.8 + 0.25 * k + 0.12 * d.x), 0, 0.6), d.z * 0.45 * k * w]; }, (m, c) => { if (c[1] < 0.004) return null; const h = hash(c[0] * 5, c[1] * 9, c[2] * 5), g = Math.sin(c[0] * 8 + 1) + Math.cos(c[2] * 9 - 0.5) + m.y * 1.6, q = Col(g > 1.75 && m.y > 0.2 ? (h < 0.5 ? '#7c8c56' : '#8a9861') : ['#a29e93', '#9b978c', '#aaa69a'][h * 3 | 0]); return q.map((v) => v * (0.94 + 0.12 * hash(c[2] * 8, c[0] * 3))); });
  },
  // 장독: 통통한 몸통 · 뚜껑 · 손가락으로 그린 줄무늬
  jar(b) {
    const A = '#6b3a22', B = '#7d4729', L = '#8a5233'; b.lathe([[0.2, 0, '#4f2a18'], [0.235, 0.05, A], [0.315, 0.2, A], [0.352, 0.36, B], [0.354, 0.44, B], [0.33, 0.545, B], [0.285, 0.62, L], [0.262, 0.67, A]], 14, A, { cap: 0 });
    b.lathe([[0.3575, 0.388], [0.358, 0.404]], 14, '#a06a42', { cap: 0 }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, p = (t, y) => { const r = 0.349 - (y - 0.46) * 0.24 + 0.006; return [Math.sin(a + t) * r, y, Math.cos(a + t) * r]; }; b.poly([p(-0.27, 0.5), p(0, 0.468), p(0, 0.484), p(-0.27, 0.516)], '#a87448'); b.poly([p(0, 0.468), p(0.27, 0.5), p(0.27, 0.516), p(0, 0.484)], '#a87448'); }
    b.lathe([[0.285, 0.655, '#5a2f1b'], [0.315, 0.668, B], [0.318, 0.695, B], [0.24, 0.73, L], [0.07, 0.752, L], [0.062, 0.775, B], [0.075, 0.79, L], [0.05, 0.8, L]], 14, B);
  },
};
// 종이 상자: 테이프 · 접힌 날개 · 붙임 종이
function carton(b, x, y, z, w, h, d, r, col, look) {
  b.at(x, y, z, r, (e) => { const a = w / 2, c = d / 2, q = Col(col), lt = q.map((v) => v * 1.14); e.box(-a, a, 0, h, -c, c, q, 'fblr'); e.quad([-a, h, c], [a, h, c], [a, h, 0.0035], [-a, h, 0.0035], lt); e.quad([-a, h, -0.0035], [a, h, -0.0035], [a, h, -c], [-a, h, -c], lt); e.quad([-a, h - 0.004, 0.0035], [a, h - 0.004, 0.0035], [a, h - 0.004, -0.0035], [-a, h - 0.004, -0.0035], '#5f4427');
    const t = 0.028; for (const s of [-1, 1]) e.at(0, 0, 0, s * PI / 2, (f) => { f.quad([-t, h * 0.72, a + 0.002], [t, h * 0.72, a + 0.002], [t, h + 0.002, a + 0.002], [-t, h + 0.002, a + 0.002], TAPE); }); e.quad([-a - 0.002, h + 0.002, t], [a + 0.002, h + 0.002, t], [a + 0.002, h + 0.002, -t], [-a - 0.002, h + 0.002, -t], TAPE);
    const k = c + 0.002, dk = q.map((v) => v * 0.45); if (look === 1 || look === 3) { e.quad([a * 0.18, h * 0.42, k], [a * 0.8, h * 0.42, k], [a * 0.8, h * 0.78, k], [a * 0.18, h * 0.78, k], '#f3efe4'); e.quad([a * 0.25, h * 0.64, k + 0.001], [a * 0.65, h * 0.64, k + 0.001], [a * 0.65, h * 0.71, k + 0.001], [a * 0.25, h * 0.71, k + 0.001], look === 1 ? '#c5402f' : '#2f6fae'); e.quad([a * 0.25, h * 0.5, k + 0.001], [a * 0.72, h * 0.5, k + 0.001], [a * 0.72, h * 0.55, k + 0.001], [a * 0.25, h * 0.55, k + 0.001], '#8d8a80'); }
    if (look !== 3) for (const s of look === 1 ? [-0.72, -0.42] : [0.5, 0.76]) { const u = s * a; e.poly([[u - 0.012, h * 0.2, k], [u + 0.012, h * 0.2, k], [u + 0.012, h * 0.36, k], [u - 0.012, h * 0.36, k]], dk); e.poly([[u - 0.034, h * 0.34, k], [u + 0.034, h * 0.34, k], [u, h * 0.47, k]], dk); } // 위로 놓으라는 화살표
    for (const s of [0, PI]) e.at(0, 0, 0, s, (f) => { f.quad([-0.045, h * (look === 1 ? 0.84 : 0.8), k], [0.045, h * (look === 1 ? 0.84 : 0.8), k], [0.045, h * (look === 1 ? 0.9 : 0.87), k], [-0.045, h * (look === 1 ? 0.9 : 0.87), k], dk); }); }); // 손잡이 구멍
}

// ---------- 모양 하나 굽기 ----------
const GEO = [], HULL = [];
function geoOf(type) {
  if (GEO[type]) return GEO[type];
  const T = TYPES[type], b = new Kit(); MAKE[T.k](b);
  const { p, n, c } = b, h = T.h; // 땅 가까이는 어둡게, 윗면은 밝게, 밑을 보는 면은 더 어둡게
  for (let i = 1; i < p.length; i += 3) if (p[i] < 0) p[i] = 0;
  for (let i = 0; i < p.length; i += 3) { const y = p[i + 1], ny = n[i + 1], r = Math.hypot(p[i], p[i + 2]) / T.r, k = lerp(0.5, 1, sstep(-0.05, Math.min(0.42, h * 0.55), y)) * (ny > 0.5 ? 1.05 : ny < -0.4 ? 0.62 : 1) * lerp(0.9, 1, sstep(0.1, 0.8, r + (y / h - 0.5) * 0.6)); c[i] *= k; c[i + 1] *= k; c[i + 2] *= k; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(b.i); g.computeBoundingSphere(); g.name = T.k; g.userData.shared = true;
  return (GEO[type] = g);
}
// 테두리용: 같은 자리의 꼭짓점끼리 방향(swell)을 고르게 해서, 부풀려도 모서리가 안 벌어지게. 잎처럼 앞뒤가 겹친 얇은 판은 부풀 데가 없으니 판을 따라 바깥으로 넓힘
function hullOf(type) {
  if (HULL[type]) return HULL[type];
  const s = geoOf(type), P = s.attributes.position, N = s.attributes.normal, I = s.index.array, m = new Map(), key = (i) => Math.round(P.getX(i) * 500) + ',' + Math.round(P.getY(i) * 500) + ',' + Math.round(P.getZ(i) * 500), K = Array.from({ length: P.count }, (_, i) => key(i)), n = new Float32Array(P.count * 3), q = V(0, 0, 0), c = V(0, 0, 0);
  for (let i = 0; i < P.count; i++) { let a = m.get(K[i]); if (!a) m.set(K[i], (a = { n: V(0, 0, 0), L: [], c: V(0, 0, 0), k: 0 })); q.fromBufferAttribute(N, i); if (!a.L.some((e) => e.distanceToSquared(q) < 0.002)) { a.L.push(q.clone()); a.n.add(q); } }
  for (let t = 0; t < I.length; t += 3) { c.set(0, 0, 0); for (let e = 0; e < 3; e++) c.add(q.fromBufferAttribute(P, I[t + e])); c.multiplyScalar(1 / 3); for (let e = 0; e < 3; e++) { const a = m.get(K[I[t + e]]); a.c.add(c); a.k++; } }
  for (let i = 0; i < P.count; i++) { const a = m.get(K[i]); if (a.n.length() < 0.35) a.n.copy(q.fromBufferAttribute(P, i)).addScaledVector(a.c, -1 / Math.max(1, a.k)); a.n.normalize(); n[i * 3] = a.n.x; n[i * 3 + 1] = a.n.y; n[i * 3 + 2] = a.n.z; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setAttribute('normal', N); g.setAttribute('swell', new THREE.BufferAttribute(n, 3)); g.setIndex(s.index); return (HULL[type] = g);
}
// 물건 하나의 재질. 한꺼번에 그리는 것(InstancedMesh)과 따로 그리는 것(Mesh)은 재질을 나눠 씀 (같이 쓰면 셰이더를 번갈아 다시 만듦)
let LOOSE = null; const looseMat = () => (LOOSE = LOOSE || new THREE.MeshLambertMaterial({ vertexColors: true }));

// ---------- 작은 그림 (HUD 단추 · 결과 목록) ----------
// 그래픽 칩을 안 쓰고 직접 그림: WebGL을 하나 더 열지 않아도 되고(아이폰은 몇 개까지만 됨), 3D가 안 되는 큰 화면에서도 나옴. 하나에 몇 ms, 한 번 그린 것은 다시 씀
const ICON = [], IN = 192, IO = 128;
function icon(type) {
  if (ICON[type]) return ICON[type]; if (!TYPES[type] || typeof document === 'undefined') return '';
  try {
    const g = geoOf(type), P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, I = g.index.array, n = P.count, ya = 0.52, pi = 0.36, cy = Math.cos(ya), sy = Math.sin(ya), cp = Math.cos(pi), sp = Math.sin(pi), q = new Float32Array(n * 3), c = new Float32Array(n * 3); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < n; i++) { const x = P.getX(i) * cy + P.getZ(i) * sy, z = -P.getX(i) * sy + P.getZ(i) * cy, y = P.getY(i), Y = y * cp - z * sp, Z = y * sp + z * cp; q[i * 3] = x; q[i * 3 + 1] = Y; q[i * 3 + 2] = Z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      const nx = N.getX(i) * cy + N.getZ(i) * sy, nz = -N.getX(i) * sy + N.getZ(i) * cy, ny = N.getY(i), l = 0.55 + 0.2 * ny + 0.62 * Math.max(0, nx * 0.42 + ny * 0.62 + nz * 0.66); c[i * 3] = C.getX(i) * l * 1.08; c[i * 3 + 1] = C.getY(i) * l * 1.04; c[i * 3 + 2] = C.getZ(i) * l; }
    const k = (IN - 26) / Math.max(x1 - x0, y1 - y0), ox = IN / 2 - (x0 + x1) / 2 * k, oy = IN / 2 + (y0 + y1) / 2 * k, zb = new Float32Array(IN * IN).fill(-99), cv = document.createElement('canvas'); cv.width = cv.height = IN; const x = cv.getContext('2d'), im = x.createImageData(IN, IN), D = im.data, gam = (v) => 255 * Math.pow(Math.min(1, v), 1 / 2.2);
    for (let t = 0; t < I.length; t += 3) { const [a, b, d] = [I[t], I[t + 1], I[t + 2]], ax = ox + q[a * 3] * k, ay = oy - q[a * 3 + 1] * k, bx = ox + q[b * 3] * k, by = oy - q[b * 3 + 1] * k, dx = ox + q[d * 3] * k, dy = oy - q[d * 3 + 1] * k, A = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax); if (A > -1e-6) continue; // 뒤를 보는 면
      for (let j = Math.max(0, Math.ceil(Math.min(ay, by, dy) - 0.5)); j <= Math.min(IN - 1, Math.floor(Math.max(ay, by, dy) - 0.5)); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, dx) - 0.5)); i <= Math.min(IN - 1, Math.floor(Math.max(ax, bx, dx) - 0.5)); i++) {
        const X = i + 0.5, Y = j + 0.5, w1 = ((X - ax) * (dy - ay) - (Y - ay) * (dx - ax)) / A, w2 = ((bx - ax) * (Y - ay) - (by - ay) * (X - ax)) / A, w0 = 1 - w1 - w2; if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const z = w0 * q[a * 3 + 2] + w1 * q[b * 3 + 2] + w2 * q[d * 3 + 2], o = j * IN + i; if (z <= zb[o]) continue; zb[o] = z; for (let e = 0; e < 3; e++) D[o * 4 + e] = gam(w0 * c[a * 3 + e] + w1 * c[b * 3 + e] + w2 * c[d * 3 + e]); D[o * 4 + 3] = 255; } }
    x.putImageData(im, 0, 0); // 흰 테두리를 둘러 어떤 바탕에서도 보이게
    const w = document.createElement('canvas'); w.width = w.height = IN; const g2 = w.getContext('2d'); g2.drawImage(cv, 0, 0); g2.globalCompositeOperation = 'source-in'; g2.fillStyle = '#fff'; g2.fillRect(0, 0, IN, IN);
    const out = document.createElement('canvas'); out.width = out.height = IO; const h = out.getContext('2d'); h.imageSmoothingQuality = 'high'; h.scale(IO / IN, IO / IN); for (let i = 0; i < 16; i++) h.drawImage(w, Math.cos(i / 16 * TAU) * 5, Math.sin(i / 16 * TAU) * 5); h.drawImage(cv, 0, 0); ICON[type] = out.toDataURL('image/png');
  } catch { ICON[type] = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; }
  return ICON[type];
}
// 따로 놓을 한 개 (결과 다시 보기 · 손에 든 것 · 변신 효과). 모양과 재질은 같이 쓰므로 버릴 때 dispose 하지 않아도 됨
const mesh = (type) => { const m = new THREE.Mesh(geoOf(type), looseMat()); m.name = 'prop-' + TYPES[type].k; m.userData.keep = true; return m; };
export { icon, mesh, geoOf };

// ---------- 어디에서 안 보이는지 ----------
// 건물 안인지: 0 밖(마당 · 테라스 · 옥상) · ±(1 + 층). 부호 = 어느 건물 (kmladeco.js의 inside와 같은 자리)
function roomOf(x, y, z) {
  const a = Math.abs(x), s = x > 0 ? 1 : -1; if (Math.abs(a - 24) < 4.5 && z > -15.5 && z <= -6.5 && y < 4.6) return s;
  if (y < 3.3) return (a > 13.5 && a < 34.5 && z > -6.5 && z < 8) || (a > 8 && a < 40 && z > -2.5 && z < 6.5) ? s : 0;
  if (y < 6.9) return a > 13.5 && a < 34.5 && z > -6.5 && z < 5 ? s * 2 : 0; return y < 11 && a > 13.5 && a < 34.5 && z > -6.5 && z < 3.6 ? s * 3 : 0;
}

// ---------- 한 판의 물건들 ----------
const FAR = 60, FAR_LITE = 46, SPARE = 10, SILL = 0.55; // 이보다 먼 것은 안 그림 · 변신한 사람 몫으로 비워 두는 자리 · 위층 창턱 높이(조금 낮게)
const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), CP = new THREE.Vector3();
const popIn = (k) => { if (k >= 1) return 1; if (k <= 0) return 0.001; const q = k - 1; return Math.max(0.001, 1 + 2.4 * q * q * q + 1.4 * q * q); }; // 톡 튀어나오듯 살짝 커졌다가 제 크기로
function blobTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); [[0, 0.62], [0.45, 0.56], [0.7, 0.3], [0.88, 0.08], [1, 0]].forEach(([a, v]) => q.addColorStop(a, `rgba(22,18,16,${v})`)); g.fillStyle = q; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
export function makeProps(scene, { lite = false } = {}) {
  const group = new THREE.Group(); group.name = 'props'; scene.add(group);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), items = new Map(), far = lite ? FAR_LITE : FAR;
  const kinds = TYPES.map(() => ({ m: null, list: [], dirty: false })); // 종류마다 { 묶음, 거기 든 물건들, 다시 올려야 하는지 }
  // 그림자: 모두를 한 판에
  const sg = new THREE.PlaneGeometry(2, 2); sg.rotateX(-PI / 2); const sm = new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); let shade = null, shadeDirty = false;
  // 겨눈 것: 부풀린 테두리 + 밝은 덧칠
  const lineMat = new THREE.MeshBasicMaterial({ color: '#3fe0ff', side: THREE.BackSide, fog: false }), glazeMat = new THREE.MeshBasicMaterial({ color: '#9ff0ff', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  lineMat.onBeforeCompile = (q) => { q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 swell;').replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );\nfloat wd = clamp( -mvPosition.z, .7, 9. ) * .0085; mvPosition.xyz += normalize( normalMatrix * swell + vec3( 0., 0., 1e-5 ) ) * wd; mvPosition.xyz *= 1. + .025 / max( .3, -mvPosition.z );\ngl_Position = projectionMatrix * mvPosition;'); }; // 멀어도 같은 굵기로 보이게 거리만큼 부풀리고, 물건 뒤로 살짝 밀어 물건을 안 덮게
  lineMat.customProgramCacheKey = () => 'prop-line';
  const line = new THREE.Mesh(hullOf(0), lineMat), glaze = new THREE.Mesh(geoOf(0), glazeMat); line.visible = glaze.visible = false; line.renderOrder = 1; glaze.renderOrder = 2; for (const m of [line, glaze]) { m.matrixAutoUpdate = false; m.frustumCulled = false; group.add(m); }
  let lit = null, room = NaN, lx = 1e9, ly = 1e9, lz = 1e9, stale = true, sees = 0;

  function make(type, cap) { const k = kinds[type]; if (k.m) { group.remove(k.m); k.m.dispose(); } const m = (k.m = new THREE.InstancedMesh(geoOf(type), mat, cap)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.name = 'props-' + TYPES[type].k; group.add(m); k.dirty = true; }
  function makeShade(cap) { if (shade) { group.remove(shade); shade.dispose(); } shade = new THREE.InstancedMesh(sg, sm, cap); shade.instanceMatrix.setUsage(THREE.DynamicDrawUsage); shade.count = 0; shade.visible = false; shade.frustumCulled = false; shade.matrixAutoUpdate = false; shade.renderOrder = -1; group.add(shade); shadeDirty = true; }
  // 물건 하나를 넣음. 자리가 모자라면 묶음을 늘림
  function put(id, type, x, y, z, rot, k) { const o = { id, type, x, y, z, rot, k, on: true, room: roomOf(x, y + 0.3, z), mt: new Float32Array(16) }; items.set(id, o); const q = kinds[type]; q.list.push(o); if (q.list.length > q.m.instanceMatrix.count) make(type, q.list.length + SPARE); if (items.size > shade.instanceMatrix.count) makeShade(items.size + SPARE * 3); pose(o); stale = true; return o; }
  function pose(o) { const s = popIn(o.k); M4.compose(P3.set(o.x, o.y, o.z), QT.setFromAxisAngle(UP, o.rot), S3.set(s, s, s)).toArray(o.mt); kinds[o.type].dirty = shadeDirty = true; if (lit === o) lightUp(); }
  function out(o) { items.delete(o.id); const L = kinds[o.type].list, i = L.indexOf(o); if (i >= 0) { L[i] = L[L.length - 1]; L.pop(); } kinds[o.type].dirty = shadeDirty = true; if (lit === o) { lit = null; lightUp(); } }
  function lightUp() { line.visible = glaze.visible = !!lit && lit.on; if (!lit) return; const g = hullOf(lit.type); if (line.geometry !== g) { line.geometry = g; glaze.geometry = geoOf(lit.type); } line.matrix.fromArray(lit.mt); glaze.matrix.copy(line.matrix); line.matrixWorldNeedsUpdate = glaze.matrixWorldNeedsUpdate = true; }
  // 눈에서 (dx, dz)만큼 떨어진 물건까지 가는 길의 어디쯤(0..1)에서 위층 바깥벽을 지나는지
  function enter(dx, dz, z1) { const s = CP.x + dx > 0 ? 1 : -1, ax = CP.x * s, vx = dx * s; let t = 0; if (vx > 0.01) t = Math.max(t, (13.5 - ax) / vx); else if (vx < -0.01) t = Math.max(t, (34.5 - ax) / vx); if (dz > 0.01) t = Math.max(t, (-6.5 - CP.z) / dz); else if (dz < -0.01) t = Math.max(t, (z1 - CP.z) / dz); return Math.min(1, t); }
  // 안 보이는 것이 분명한 물건: 너무 멀거나, 벽과 바닥에 다 가려지는 다른 층
  function seen(o, r) {
    const dx = o.x - CP.x, dz = o.z - CP.z; if (dx * dx + dz * dz > far * far) return false; const q = o.room; if (q === r || !q) return true; const a = Math.abs(q), c = Math.abs(r);
    if (q * r > 0) return Math.abs(a - c) < 2 || (CP.y > 2.4 && CP.y < 8.2); // 같은 건물: 바로 위 · 아래 층은 계단 구멍으로 보일 수 있음. 계단에 서 있을 때도
    if (a === 1 || c > 1 || CP.y > 3.2) return true; const f = (a - 1) * 3.6, top = o.y + TYPES[o.type].h, t = enter(dx, dz, a === 2 ? 5 : 3.6); // 밖이나 다른 건물의 1층에서 위층 안을 올려다볼 때: 물건 꼭대기로 가는 눈길이 창턱 아래를 지나면 안 보임
    return CP.y + (top - CP.y) * t > f + SILL;
  }
  TYPES.forEach((_, i) => make(i, 16)); makeShade(64); // 스무 종류를 미리 만들어 둠 (C.warm이 그래픽 카드에 올려 두게). 모자라면 set · move가 늘림
  const api = {
    group, // C.warm([S.group])처럼 미리 준비시킬 때
    // 이번 판의 진짜 물건들로 갈아 끼움. list = [{ id, type, x, y, z, rot }]
    set(list) {
      items.clear(); lit = null; lightUp(); const n = new Array(TYPES.length).fill(0); for (const p of list) n[p.type]++; kinds.forEach((k, i) => { k.list.length = 0; k.dirty = true; if (n[i] + 6 > k.m.instanceMatrix.count) make(i, n[i] + SPARE); });
      if (list.length + SPARE > shade.instanceMatrix.count) makeShade(list.length + SPARE * 3); shadeDirty = true; for (const p of list) put(p.id, p.type, p.x, p.y, p.z, p.rot || 0, 1); stale = true;
    },
    // 움직이는 물건(변신한 사람)을 넣거나 옮김. k: 나타나는 크기 0..1
    move(id, type, x, y, z, rot, k = 1) {
      let o = items.get(id); if (o && o.type !== type) { const l = lit === o; out(o); o = null; if (l) { o = put(id, type, x, y, z, rot, k); lit = o; lightUp(); return; } }
      if (!o) { put(id, type, x, y, z, rot, k); return; } if (o.x === x && o.y === y && o.z === z && o.rot === rot && o.k === k) return;
      o.x = x; o.y = y; o.z = z; o.rot = rot; o.k = k; const r = roomOf(x, y + 0.3, z); if (r !== o.room) { o.room = r; stale = true; } pose(o);
    },
    drop(id) { const o = items.get(id); if (o) out(o); },
    has: (id) => items.has(id),
    // 매 화면: 보이는 것만 골라, 바뀐 묶음만 다시 올림
    tick(camera) {
      CP.setFromMatrixPosition(camera.matrixWorld); const r = roomOf(CP.x, CP.y, CP.z);
      if (stale || r !== room || Math.abs(CP.x - lx) + Math.abs(CP.y - ly) + Math.abs(CP.z - lz) > 0.8) { stale = false; room = r; lx = CP.x; ly = CP.y; lz = CP.z; for (const o of items.values()) { const v = seen(o, r); if (v !== o.on) { o.on = v; kinds[o.type].dirty = shadeDirty = true; if (lit === o) lightUp(); } } }
      for (let i = 0; i < kinds.length; i++) { const k = kinds[i]; if (!k.dirty) continue; k.dirty = false; const a = k.m.instanceMatrix, A = a.array, L = k.list; let n = 0; for (let j = 0; j < L.length; j++) if (L[j].on) { A.set(L[j].mt, n * 16); n++; } k.m.count = n; k.m.visible = n > 0; if (n) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true; } }
      if (shadeDirty) { shadeDirty = false; const a = shade.instanceMatrix, A = a.array; let n = 0; for (const o of items.values()) { if (!o.on) continue; const s = TYPES[o.type].r * 1.42 * popIn(o.k), j = n++ * 16; A.fill(0, j, j + 16); A[j] = A[j + 5] = A[j + 10] = s; A[j + 12] = o.x; A[j + 13] = o.y + 0.036; A[j + 14] = o.z; A[j + 15] = 1; } shade.count = n; shade.visible = n > 0; if (n) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true; } sees = n; }
      if (line.visible) { const t = performance.now() * 0.005, w = 0.5 + 0.5 * Math.sin(t); glazeMat.opacity = 0.05 + 0.09 * w; lineMat.color.setRGB(0.06 + 0.4 * w, 0.8 + 0.2 * w, 1); }
    },
    // 화면 가운데에 든 것을 밝힘 (진짜와 변신한 사람이 똑같음). null이면 끔
    glow(id) { const o = id === null || id === undefined ? null : items.get(id) || null; if (o === lit) return; lit = o; lightUp(); },
    icon, mesh,
    get count() { return sees; }, // 지금 그리는 물건 수
    dispose() { scene.remove(group); items.clear(); for (const k of kinds) k.m.dispose(); shade.dispose(); mat.dispose(); sm.map.dispose(); sm.dispose(); sg.dispose(); lineMat.dispose(); glazeMat.dispose(); GEO.forEach((g) => g && g.dispose()); HULL.forEach((g) => g && g.dispose()); }, // (모양은 다시 쓰면 저절로 다시 올라감)
  };
  return api;
}
