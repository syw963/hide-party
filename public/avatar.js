// 캐릭터 모양 — 꼬리잡기 파티의 avatar.js를 가져와 자세(앉기 · 어질어질 · 머쓱 · 만세)와 술래 표시를 더한 것
//  makeCharacter(info, color, { lite }) → { group, mat, look, lite, animate(dt, moved, st, far), setRole(role), dispose() }
//   group : 발끝이 0인 캐릭터 전체 (앞 = -z, 오른쪽 = +x). 보는 방향 yaw로 돌리려면 group.rotation.y = yaw + π
//   mat   : 번쩍이는 재질 (emissive). 캐릭터 한 명에 재질 하나
//   animate(dt, moved, st, far) : 매 프레임. moved = 이번 프레임에 움직인 거리(m), far = 멀면 면을 줄여 그림
//     st = 'run' 서기 · 뛰기 | 'sit' 쪼그려 앉기(키 약 1m) | 'turn' 방금 잡혀 어질어질(별) | 'stun' 땡! 머리 긁적 | 'cheer' 만세
//   setRole('hide' | 'seek') : 술래는 빨간 머리띠(술) · 조끼 · 완장 · 호루라기 · 큰 돋보기. 멀리서도 모양으로 알아봄
//  makeShadows(max) → 발밑 그림자 모두를 한 번에 그리는 판 { mesh, begin(), add(x, y, z), end() }
//  옷은 플레이어 색이고 머리 모양 · 머리색 · 피부색은 이름으로 정해짐 → 같은 이름이면 어느 게임에서 봐도 같은 모습.
//  그리기 부담: 캐릭터 한 명 = 그리기 한 번. 부품이 움직이는 것은 셰이더가 부품마다 자세 행렬(uPart)을 곱해서 그림. 술래 장식 · 별도 같은 덩어리에 들어 있고, 안 쓸 때는 크기 0으로 접어 둠.
import * as THREE from './vendor/three.module.min.js';

// ----- 고치기 쉬운 숫자 -----
export const STYLES = ['cap', 'beanie', 'spiky', 'helmet', 'cat', 'buns', 'bucket', 'pony'];
export const STYLE_LABEL = { cap: '야구모자', beanie: '방울 비니', spiky: '삐죽머리 + 고글', helmet: '페인트볼 헬멧', cat: '고양이 후드', buns: '양갈래 똥머리', bucket: '벙거지', pony: '포니테일' };
const HAIR = ['#2b2320', '#4a2f1e', '#7a4a26', '#e3b75c', '#c9673a', '#f29ab8', '#79a8f0', '#c9c7d6'];
const SKIN = ['#ffe3cc', '#f8d2b3', '#eebd98', '#d39a72', '#a8714f'];
const PANTS = '#3b4058', DARK = '#2a2c38', SHOE = '#f6f6f8';
const RED = '#e8262f', WHITE = '#ffffff', GOLD = '#ffc93c'; // 술래 장식
const HEAD_Y = 1.47, HEAD_R = 0.27;   // 머리 가운데 높이·반지름
const SHOULDER_Y = 1.1, SHOULDER_X = 0.245; // 팔이 기우는 축 높이 · 어깨 너비
const HIP_Y = 0.6, HIP_X = 0.11;      // 다리가 흔들리는 축
const THIGH = 0.24;                   // 엉덩이에서 무릎까지
const ELBOW = [0.05, -0.23, 0.02], HAND = [0.02, -0.43, -0.09]; // 어깨에서 본 팔꿈치 · 손 (오른팔 기준)
const STRIDE = 4.2;                   // 걸음: 1m 움직일 때 다리가 흔들리는 각도(라디안). 클수록 종종걸음
const SWING = 0.72;                   // 걸을 때 다리 최대 각도
const KNEE = 0.95;                    // 뛸 때 무릎이 굽는 각도
const BOB = 0.025;                    // 걸을 때 몸이 튀는 높이(m)
const LEAN = 0.07;                    // 달릴 때 몸을 앞으로 숙이는 각도

// 이름 → 0 이상 정수 (어느 폰에서나 같은 값)
function hash(s) {
  let h = 2166136261;
  for (const ch of String(s || '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}
export function lookOf(info) {
  const h = hash(info && info.name);
  return { style: STYLES[h % STYLES.length], hair: HAIR[(h >>> 4) % HAIR.length], skin: SKIN[(h >>> 9) % SKIN.length] };
}

// ----- 부품을 모아 한 덩어리로 -----
// 색 섞기 mix = [옷색, 머리색, 피부색] 비율. 바탕색(c)에 곱해짐 → 흰색 + 옷색 1 = 옷색, 회색 + 옷색 1 = 진한 옷색, 흰색 + 옷색 0.4 = 연한 옷색
const T = [1, 0, 0], HR = [0, 1, 0], SK = [0, 0, 1], NO = [0, 0, 0];
// 부품 번호: 꼭짓점마다 적어 두고, 셰이더가 번호에 맞는 자세 행렬을 곱함. 번호 + ONLY = 술래일 때만 보이는 장식
const P_BODY = 0, P_HEAD = 1, P_THIGH_L = 2, P_THIGH_R = 3, P_SHIN_L = 4, P_SHIN_R = 5, P_ARM_L = 6, P_ARM_R = 7, P_FORE_L = 8, P_FORE_R = 9;
const P_EYE = 10, P_DIZ = 11, P_SQZ = 12, P_STAR = 13, P_DROP = 14, P_TAIL = 15, PARTS = 16, ONLY = 16; // 눈 · 어질어질 눈 · 질끈 감은 눈 · 도는 별 · 땀방울 · 머리띠 끝
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
class Kit {
  constructor(lite = false, low = lite) { this.parts = []; this.part = 0; this.oy = 0; this.lite = lite; this.low = low; } // part: 지금 넣는 부품 번호 (P_BODY …), oy: 부품 축의 높이(뺌), lite: 잔장식 뺌, low: 면을 덜 촘촘하게
  add(geo, { p = [0, 0, 0], r = null, q = null, s = 1, c = '#ffffff', m = NO } = {}) {
    if (q) _q.copy(q); else _q.setFromEuler(_e.set(...(r || [0, 0, 0])));
    _s.set(...(typeof s === 'number' ? [s, s, s] : s));
    geo.applyMatrix4(_m.compose(_v.set(p[0], p[1] - this.oy, p[2]), _q, _s));
    if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    this.parts.push({ geo, c: _c.set(c).toArray(), m, part: this.part });
    return this;
  }
  // a → b 로 이어진 둥근 막대
  limb(a, b, rad, o = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    const geo = new THREE.CapsuleGeometry(rad, Math.max(0.001, len), 3, seg(12));
    return this.add(geo, Object.assign({}, o, { p: A.add(B).multiplyScalar(0.5).toArray(), q: new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()) }));
  }
  build() {
    let nv = 0, ni = 0;
    for (const { geo } of this.parts) { nv += geo.attributes.position.count; ni += geo.index.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), mix = new Float32Array(nv * 4);
    const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
    let ov = 0, oi = 0;
    for (const { geo, c, m, part } of this.parts) {
      const n = geo.attributes.position.count;
      pos.set(geo.attributes.position.array, ov * 3);
      nor.set(geo.attributes.normal.array, ov * 3);
      for (let i = 0; i < n; i++) { col.set(c, (ov + i) * 3); mix.set(m, (ov + i) * 4); mix[(ov + i) * 4 + 3] = part; }
      const ix = geo.index.array;
      for (let i = 0; i < ix.length; i++) idx[oi + i] = ix[i] + ov;
      ov += n; oi += ix.length;
      geo.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setAttribute('aMix', new THREE.BufferAttribute(mix, 4)); // 색 섞기 셋 + 부품 번호
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    out.userData.shared = true; // 여러 캐릭터가 같이 씀 → 캐릭터가 사라져도 지우지 않음
    return out;
  }
}
// 둥근 부품의 면 개수. 1이면 매끈하지만 무거움. 0.7 → 캐릭터 하나 약 6천 삼각형 (예전 원통 캐릭터는 약 7백)
const DETAIL = 0.7, DETAIL_LITE = 0.45; // 가벼운 디자인은 면을 더 줄임
let detail = DETAIL;
const seg = (n) => Math.max(4, Math.round(n * detail));
function withDetail(d, fn) { const old = detail; detail = d; try { return fn(); } finally { detail = old; } }
const sphere = (r, w = 18, h = 12, ...a) => new THREE.SphereGeometry(r, seg(w), seg(h), ...a);
const cyl = (rt, rb, h, n = 18, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg(n), 1, open);
const torus = (r, tube, rs, ts, arc) => new THREE.TorusGeometry(r, tube, Math.max(4, seg(rs)), seg(ts), arc);

// 머리 겉면(반지름 rad)의 한 점: 얼굴 앞(-z)을 보고 dx(오른쪽) · dy(위) 만큼 → [자리, 겉면을 향하는 방향]
function onHead(dx, dy, rad = HEAD_R, lift = 0) {
  const z = -Math.sqrt(Math.max(0.0001, rad * rad - dx * dx - dy * dy));
  const n = new THREE.Vector3(dx, dy, z).normalize();
  const p = n.clone().multiplyScalar(rad + lift);
  return { p: p.toArray(), q: new THREE.Quaternion().setFromUnitVectors(FWD, n.clone().negate()) };
}

// ----- 몸통 (모든 캐릭터 같음) -----
function bodyParts(k) {
  // 유니폼 몸통: 아래가 살짝 좁고 가슴이 둥근 모양, 앞뒤로 조금 납작
  const prof = [[0.2, 0.6], [0.245, 0.66], [0.275, 0.8], [0.29, 0.94], [0.282, 1.05], [0.245, 1.13], [0.16, 1.185], [0.07, 1.205], [0.001, 1.21]].map(([r, y]) => new THREE.Vector2(r, y));
  k.add(new THREE.LatheGeometry(prof, seg(22)), { s: [1, 1, 0.82], m: T });
  // 가슴 줄무늬 (연한 옷색)
  k.add(cyl(0.294, 0.296, 0.06, 22, true), { p: [0, 0.9, 0], s: [1, 1, 0.83], m: [0.35, 0, 0] });
  // 목둘레 (흰 칼라)
  k.add(torus(0.105, 0.028, 8, 20), { p: [0, 1.175, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.85, 1] });
  // 가슴 무늬: 흰 동그라미 안에 옷색 물감 방울
  if (!k.lite) {
    k.add(sphere(0.06, 14, 8), { p: [-0.11, 1.0, -0.222], s: [1, 1, 0.25] });
    k.add(sphere(0.032, 12, 8), { p: [-0.11, 0.995, -0.236], s: [1, 1.15, 0.3], m: T, c: '#d8d8d8' });
  }
  // 목
  k.add(cyl(0.085, 0.09, 0.12, 12), { p: [0, 1.22, 0], m: SK });
  // 어깨 (둥글게)
  for (const sx of [-1, 1]) k.add(sphere(0.085, 14, 10), { p: [sx * SHOULDER_X, SHOULDER_Y - 0.01, 0], s: [1, 0.85, 1], m: T });
  // 허리띠 + 버클
  k.add(cyl(0.252, 0.252, 0.07, 22), { p: [0, 0.645, 0], s: [1, 1, 0.86], c: DARK });
  if (!k.lite) k.add(new THREE.BoxGeometry(0.09, 0.06, 0.03), { p: [0, 0.645, -0.218], c: '#f2c14e' });
  // 엉덩이 (바지)
  k.add(cyl(0.225, 0.2, 0.16, 18), { p: [0, 0.55, 0], s: [1, 1, 0.86], c: PANTS });
  k.add(sphere(0.2, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), { p: [0, 0.48, 0], s: [1.1, 0.5, 0.95], c: PANTS });
}

// ----- 다리: 허벅지(엉덩이 축 기준) · 정강이(무릎 축 기준) -----
function thighParts(k) { k.limb([0, 0, 0], [0, -THIGH, 0], 0.088, { c: PANTS }); }
function shinParts(k) {
  k.limb([0, 0, 0], [0, -0.22, 0], 0.085, { c: PANTS });
  if (!k.lite) k.add(sphere(0.064, 12, 8), { p: [0, -0.05, -0.066], s: [1.05, 1.1, 0.5], m: T, c: '#d6d6d6' }); // 무릎 보호대 (옷색)
  k.add(sphere(0.1, 16, 10), { p: [0, -0.295, -0.045], s: [0.95, 0.62, 1.42], c: SHOE }); // 운동화
  k.add(new THREE.BoxGeometry(0.17, 0.032, 0.27), { p: [0, -0.345, -0.045], m: T, c: '#c8c8c8' }); // 옷색 밑창
}

// ----- 팔: 위팔(어깨 축 기준) · 아래팔(팔꿈치 축 기준). 아래로 늘어뜨린 모양 → animate가 돌림 -----
function armParts(k, sx) {
  const e = [sx * ELBOW[0], ELBOW[1], ELBOW[2]];
  k.limb([0, 0, 0], e, 0.066, { m: T });
  if (!k.lite) k.add(sphere(0.066, 12, 10), { p: e, m: T });
}
function foreParts(k, sx) {
  const h = [sx * (HAND[0] - ELBOW[0]), HAND[1] - ELBOW[1], HAND[2] - ELBOW[2]];
  k.limb([0, 0, 0], h, 0.058, { m: T, c: '#e2e2e2' });
  k.add(sphere(0.082, 14, 10), { p: [h[0], h[1] - 0.03, h[2] - 0.02], s: [0.9, 1.1, 1], c: '#ffffff' }); // 하얀 장갑
  if (!k.lite) k.add(sphere(0.034, 10, 8), { p: [h[0] - sx * 0.07, h[1], h[2] - 0.05], c: '#ffffff' });
}

// ----- 머리 (머리 가운데 기준) -----
function face(k) {
  k.add(sphere(HEAD_R, 24, 18), { m: SK });
  // 귀
  if (!k.lite) for (const sx of [-1, 1]) k.add(sphere(0.058, 10, 8), { p: [sx * 0.262, -0.035, 0.01], s: [0.55, 1, 0.8], m: SK, c: '#f0f0f0' });
  // 볼 터치
  for (const sx of [-1, 1]) { const b = onHead(sx * 0.17, -0.085, HEAD_R, -0.004); k.add(sphere(0.045, 12, 8), { p: b.p, q: b.q, s: [1.25, 0.72, 0.3], c: '#ff9fb2' }); }
  // 웃는 입
  const mo = onHead(0, -0.105, HEAD_R, 0.002);
  const smile = torus(0.03, 0.0085, 6, 12, Math.PI);
  smile.rotateZ(Math.PI);
  k.add(smile, { p: mo.p, q: mo.q, c: '#7a3340' });
}
// 눈 세 가지: 보통 눈(까만 타원 + 반짝이) · 어질어질(빙글빙글) · 질끈(> <). animate가 하나만 보이게 함
function eyeParts(k) {
  for (const sx of [-1, 1]) {
    const e = onHead(sx * 0.098, -0.02);
    k.add(sphere(0.05, 14, 10), { p: e.p, q: e.q, s: [0.8, 1.12, 0.32], c: '#1e2030' });
    const h1 = onHead(sx * 0.098 - 0.016, 0.006, HEAD_R, 0.012);
    k.add(sphere(0.016, 8, 6), { p: h1.p, q: h1.q, s: [1, 1, 0.5] });
    if (k.lite) continue;
    const h2 = onHead(sx * 0.098 + 0.014, -0.04, HEAD_R, 0.01);
    k.add(sphere(0.008, 6, 4), { p: h2.p, q: h2.q, s: [1, 1, 0.5] });
  }
}
function dizzyParts(k) {
  for (const sx of [-1, 1]) {
    const e = onHead(sx * 0.1, -0.015), at = (l) => onHead(sx * 0.1, -0.015, HEAD_R, l).p;
    k.add(sphere(0.066, 14, 8), { p: e.p, q: e.q, s: [1, 1, 0.3] });
    k.add(torus(0.05, 0.0085, 5, 18), { p: at(0.013), q: e.q, c: '#1e2030' });
    k.add(torus(0.026, 0.0085, 5, 14, Math.PI * 1.6), { p: at(0.02), q: e.q, c: '#1e2030' });
    k.add(sphere(0.01, 6, 5), { p: at(0.022), q: e.q, c: '#1e2030' });
  }
}
function squeezeParts(k) {
  for (const sx of [-1, 1]) for (const up of [-1, 1]) {
    const e = onHead(sx * 0.1, -0.02 + up * 0.02, HEAD_R, 0.006);
    k.add(new THREE.BoxGeometry(0.085, 0.02, 0.022), { p: e.p, q: e.q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, sx * up * 0.5))), c: '#1e2030' });
  }
}
// 머리 위를 도는 별 넷 (납작한 별: 앞뒤 삼각형만)
function starGeo(r) {
  const p = [], ix = [], n = 10;
  for (const s of [1, -1]) { const o = p.length / 3; p.push(0, 0, s * r * 0.32); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.PI / 2, q = i % 2 ? r * 0.46 : r; p.push(Math.cos(a) * q, Math.sin(a) * q, 0); } for (let i = 0; i < n; i++) { const a = o + 1 + i, b = o + 1 + (i + 1) % n; if (s > 0) ix.push(o, a, b); else ix.push(o, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
function starParts(k) { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.add(starGeo(i % 2 ? 0.075 : 0.1), { p: [Math.sin(a) * 0.36, (i % 2) * 0.05, Math.cos(a) * 0.36], r: [0, a, 0.2], c: i % 2 ? '#fff2a8' : '#ffd21f' }); } }
function dropParts(k) { k.add(sphere(0.045, 12, 8), { c: '#7fd0ff' }); k.add(new THREE.ConeGeometry(0.041, 0.08, seg(12), 1, true), { p: [0, 0.055, 0], c: '#a9e2ff' }); }

// 짧은 머리: 정수리 + 뒤통수 + 옆머리. front=true면 이마에 앞머리
function hair(k, { top = true, back = 0.78, fringe = true, r = HEAD_R * 1.055 } = {}) {
  if (top) k.add(sphere(r, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.36), { m: HR, p: [0, 0.004, 0] });
  k.add(sphere(r, 24, 10, -0.32, Math.PI + 0.64, Math.PI * 0.3, Math.PI * (back - 0.3)), { m: HR, p: [0, 0.004, 0] });
  if (fringe && !k.lite) {
    for (const [dx, dy, sc, rz] of [[-0.15, 0.115, 1.05, 0.5], [-0.07, 0.135, 1.15, 0.2], [0.02, 0.14, 1.2, -0.1], [0.1, 0.13, 1.1, -0.35], [0.17, 0.1, 0.95, -0.6]]) {
      const f = onHead(dx, dy, r, -0.006);
      const q = f.q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)));
      k.add(sphere(0.06, 12, 8), { p: f.p, q, s: [0.95 * sc, 1.25 * sc, 0.5], m: HR });
    }
  }
}
// 이마에 올려 쓴 고글: 옷색 테 + 까만 렌즈 + 반짝이 + 까만 끈
function goggles(k, rad, dy = 0.15, strapTilt = 0.42) {
  k.add(torus(rad + 0.008, 0.017, 6, 28), { r: [Math.PI / 2 + strapTilt, 0, 0], c: DARK, p: [0, dy * 0.4, 0] });
  const g = onHead(0, dy, rad, 0.03);
  const pill = (r, len) => { const geo = new THREE.CapsuleGeometry(r, len, 3, seg(14)); geo.rotateZ(Math.PI / 2); return geo; };
  k.add(pill(0.06, 0.2), { p: g.p, q: g.q, s: [1, 1, 0.55], m: T, c: '#bdbdbd' });
  const l = onHead(0, dy, rad, 0.05);
  k.add(pill(0.044, 0.19), { p: l.p, q: l.q, s: [1, 1, 0.45], c: '#2b3654' });
  const sh = onHead(-0.07, dy + 0.018, rad, 0.066);
  k.add(sphere(0.014, 8, 6), { p: sh.p, q: sh.q, s: [1.6, 1, 0.5] });
}
function headParts(k, style) {
  face(k);
  const R = HEAD_R;
  if (style === 'cap') {
    hair(k, { top: false, fringe: false });
    k.add(sphere(R * 1.1, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.43), { p: [0, 0.015, 0], m: T });
    k.add(cyl(0.21, 0.21, 0.022, 24), { p: [0, 0.095, -0.2], r: [-0.14, 0, 0], s: [1, 1, 1.1], m: T, c: '#b0b0b0' });
    k.add(sphere(0.028, 10, 6), { p: [0, R * 1.1 + 0.01, 0], m: T, c: '#c8c8c8' });
    const lg = onHead(0, 0.17, R * 1.1, 0.004);
    k.add(sphere(0.045, 12, 8), { p: [lg.p[0], lg.p[1] + 0.015, lg.p[2]], q: lg.q, s: [1, 1, 0.25] });
  } else if (style === 'beanie') {
    hair(k, { top: false });
    k.add(sphere(R * 1.1, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.44), { p: [0, 0.03, 0], s: [1, 1.08, 1], m: T });
    k.add(cyl(0.292, 0.3, 0.075, 26, true), { p: [0, 0.09, 0], m: [0.3, 0, 0] });
    k.add(torus(0.296, 0.018, 6, 26), { p: [0, 0.055, 0], r: [Math.PI / 2, 0, 0], m: [0.3, 0, 0] });
    k.add(sphere(0.085, 14, 10), { p: [0, R * 1.18 + 0.07, 0.01], m: [0.25, 0, 0] });
  } else if (style === 'spiky') {
    hair(k, { fringe: true });
    for (const [x, z, rx, rz, h] of [[0, -0.08, -0.6, 0, 0.17], [-0.12, -0.02, -0.25, 0.5, 0.15], [0.12, -0.02, -0.25, -0.5, 0.15], [0, 0.06, 0.3, 0, 0.18], [-0.1, 0.12, 0.7, 0.4, 0.14], [0.1, 0.12, 0.7, -0.4, 0.14]]) {
      k.add(new THREE.ConeGeometry(0.075, h, seg(10)), { p: [x, 0.26, z], r: [rx, 0, rz], m: HR });
    }
    goggles(k, R * 1.06, 0.15);
  } else if (style === 'helmet') {
    const HR2 = R * 1.12;
    hair(k, { top: false, fringe: false, back: 0.74 });
    k.add(sphere(HR2, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.4), { m: T });
    k.add(sphere(HR2, 24, 10, -0.45, Math.PI + 0.9, Math.PI * 0.4 - 0.001, Math.PI * 0.24), { m: T });
    for (const x of [-0.07, 0, 0.07]) k.add(new THREE.BoxGeometry(0.03, 0.03, 0.2), { p: [x, HR2 + 0.004, 0.02], m: T, c: '#a8a8a8' });
    for (const sx of [-1, 1]) k.add(cyl(0.1, 0.1, 0.05, 18), { p: [sx * 0.285, -0.035, 0.02], r: [0, 0, Math.PI / 2], m: T, c: '#a8a8a8' });
    goggles(k, HR2, 0.15, 0.25);
  } else if (style === 'cat') {
    hair(k, { top: false, back: 0.5 });
    const CR = R * 1.13;
    k.add(sphere(CR, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.4), { m: T });
    k.add(sphere(CR, 24, 12, -0.6, Math.PI + 1.2, Math.PI * 0.4 - 0.001, Math.PI * 0.45), { m: T });
    k.add(torus(0.2, 0.03, 8, 24, Math.PI * 1.25), { p: [0, -0.01, -0.21], r: [0.25, 0, -Math.PI * 1.125 + Math.PI / 2], s: [1.2, 1.25, 1], m: [0.4, 0, 0] });
    for (const sx of [-1, 1]) {
      k.add(new THREE.ConeGeometry(0.09, 0.16, 4), { p: [sx * 0.16, 0.27, 0.0], r: [0, Math.PI / 4, sx * -0.45], s: [1, 1, 0.55], m: T });
      k.add(new THREE.ConeGeometry(0.05, 0.1, 4), { p: [sx * 0.155, 0.26, -0.03], r: [0, Math.PI / 4, sx * -0.45], s: [1, 1, 0.4], c: '#ffb3c4' });
    }
  } else if (style === 'buns') {
    hair(k);
    for (const sx of [-1, 1]) {
      k.add(sphere(0.1, 16, 12), { p: [sx * 0.18, 0.22, 0.05], m: HR });
      k.add(torus(0.07, 0.022, 6, 16), { p: [sx * 0.15, 0.18, 0.04], r: [Math.PI / 2 + 0.2, sx * 0.6, 0], m: T });
    }
  } else if (style === 'bucket') {
    hair(k, { top: false });
    k.add(cyl(0.235, 0.29, 0.15, 24), { p: [0, 0.2, 0.01], m: T });
    k.add(sphere(0.235, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2), { p: [0, 0.275, 0.01], s: [1, 0.25, 1], m: T });
    k.add(cyl(0.3, 0.4, 0.07, 28, true), { p: [0, 0.105, 0.01], m: T, c: '#c4c4c4' });
    k.add(cyl(0.3, 0.4, 0.07, 28, true), { p: [0, 0.103, 0.01], r: [Math.PI, 0, 0], s: [1, -1, 1], m: T, c: '#a0a0a0' }); // 챙 안쪽
    k.add(cyl(0.292, 0.292, 0.035, 24, true), { p: [0, 0.145, 0.01], c: '#ffffff' });
  } else { // pony
    hair(k);
    k.limb([0, 0.16, 0.24], [0, -0.06, 0.37], 0.075, { m: HR });
    k.add(sphere(0.085, 12, 10), { p: [0, -0.1, 0.38], s: [1, 1.2, 1], m: HR });
    k.add(torus(0.06, 0.022, 6, 16), { p: [0, 0.15, 0.26], r: [0.9, 0, 0], m: T });
  }
}

// ----- 술래 장식 (빨간 머리띠 · 조끼 · 완장 · 호루라기 · 돋보기). 술래일 때만 보임 -----
// 머리 모양마다 띠가 지나가는 자리: [아래 높이, 아래 반지름, 위 높이, 위 반지름]
const BAND = { cap: [0.125, 0.303, 0.235, 0.243], beanie: [0.13, 0.318, 0.24, 0.282], spiky: [0.08, 0.35, 0.2, 0.315], helmet: [0.09, 0.372, 0.21, 0.335], cat: [0.095, 0.342, 0.205, 0.3], buns: [0.085, 0.327, 0.195, 0.283], bucket: [0.135, 0.312, 0.245, 0.272], pony: [0.085, 0.327, 0.195, 0.283] };
// 띠 가운데 흰 동그라미에 쓴 '술' (막대로 쓴 글자: [x, y, 길이, 기울기])
const SUL = [[-0.017, 0.037, 0.048, 1.0], [0.017, 0.037, 0.048, -1.0], [0, 0.008, 0.092, 0], [0, -0.005, 0.024, Math.PI / 2], [0, -0.018, 0.062, 0], [0.026, -0.027, 0.02, Math.PI / 2], [0, -0.036, 0.062, 0], [-0.026, -0.045, 0.02, Math.PI / 2], [0, -0.054, 0.062, 0]];
function bandParts(k, style) {
  const [y0, r0, y1, r1] = BAND[style], ym = (y0 + y1) / 2, rm = (r0 + r1) / 2, tilt = Math.atan2(r0 - r1, y1 - y0);
  k.part = P_HEAD + ONLY;
  k.add(new THREE.LatheGeometry([[r0 - 0.05, y0 - 0.004], [r0, y0], [r1, y1], [r1 - 0.075, y1 + 0.012]].map(([r, y]) => new THREE.Vector2(r, y)), seg(28)), { c: RED }); // 위아래를 안쪽으로 접어 머리와의 틈을 가림
  for (const [y, r] of [[y0, r0], [y1, r1]]) k.add(torus(r - 0.003, 0.0095, 5, 28), { p: [0, y, 0], r: [Math.PI / 2, 0, 0], c: WHITE }); // 흰 테두리: 빨간 옷 · 빨간 모자여도 보이게
  // 앞의 흰 동그라미 + '술'
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0)), n = new THREE.Vector3(0, 0, -1).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), at = (x, y, l) => [-x, ym + up.y * y + n.y * l, -rm + up.z * y + n.z * l];
  k.add(cyl(0.088, 0.088, 0.02, 24), { p: at(0, 0, 0.004), q: q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))), c: WHITE });
  if (!k.low) for (const [x, y, l, a] of SUL) k.add(new THREE.BoxGeometry(l, 0.0125, 0.01), { p: at(x, y, 0.017), q: q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -a))), c: '#d3121c' });
  // 뒤의 매듭 + 늘어진 두 끝 (끝은 뛸 때 나풀거림)
  for (const sx of [-1, 1]) k.add(sphere(0.06, 10, 8), { p: [sx * 0.055, ym, r0 + 0.02], s: [1.15, 0.9, 0.7], r: [0, 0, sx * 0.4], c: RED });
  k.part = P_TAIL + ONLY; k.oy = 0;
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) k.add(new THREE.BoxGeometry(0.095, 0.17, 0.014), { p: [sx * (0.05 + i * 0.022), -0.08 - i * 0.145, 0.035 + i * 0.03 + (i === 1 ? 0.012 : 0)], r: [-0.2 - (i === 1 ? -0.12 : 0.05), 0, sx * 0.15], c: i === 2 ? '#ff4a50' : RED });
}
function badgeParts(k) {
  // 완장 (왼팔 위쪽)
  k.part = P_ARM_L + ONLY;
  k.add(cyl(0.088, 0.09, 0.15, 16, true), { p: [-0.024, -0.12, 0.01], r: [0, 0, -0.2], c: RED });
  for (const y of [-0.048, -0.192]) k.add(torus(0.088, 0.012, 5, 16), { p: [-0.024 + (y + 0.12) * 0.2, y, 0.01], r: [Math.PI / 2, 0.2, 0], c: WHITE });
  // 빨간 조끼 (멀리서 가장 잘 보임) + 흰 밑단 + 등의 '술'
  k.part = P_BODY + ONLY; k.oy = HIP_Y;
  k.add(new THREE.LatheGeometry([[0.25, 0.715], [0.276, 0.72], [0.291, 0.8], [0.305, 0.94], [0.297, 1.05], [0.262, 1.13], [0.17, 1.19]].map(([r, y]) => new THREE.Vector2(r, y)), seg(22)), { s: [1, 1, 0.83], c: RED });
  k.add(cyl(0.29, 0.281, 0.045, 22, true), { p: [0, 0.752, 0], s: [1, 1, 0.835], c: WHITE });
  k.add(cyl(0.1, 0.1, 0.02, 20), { p: [0, 0.965, 0.248], r: [Math.PI / 2, 0, 0], c: WHITE });
  if (!k.low) for (const [x, y, l, a] of SUL) k.add(new THREE.BoxGeometry(l * 1.2, 0.015, 0.01), { p: [x * 1.2, 0.975 + y * 1.2, 0.26], r: [0, 0, a], c: '#d3121c' });
  // 목에 건 호루라기
  for (const sx of [-1, 1]) k.limb([sx * 0.1, 1.165, -0.1], [sx * 0.012, 0.93, -0.252], 0.011, { c: WHITE });
  k.add(cyl(0.042, 0.042, 0.05, 14), { p: [0.012, 0.9, -0.268], r: [0, 0, Math.PI / 2], c: GOLD });
  k.add(new THREE.BoxGeometry(0.04, 0.03, 0.075), { p: [0.012, 0.925, -0.3], c: GOLD });
  // 오른손에 든 큰 돋보기
  k.part = P_FORE_R + ONLY; k.oy = 0;
  const hx = HAND[0] - ELBOW[0], hy = HAND[1] - ELBOW[1] - 0.03, hz = HAND[2] - ELBOW[2] - 0.02;
  k.limb([hx, hy, hz + 0.05], [hx, hy, hz - 0.17], 0.026, { c: '#5b3a24' });
  k.add(torus(0.155, 0.026, 7, 26), { p: [hx, hy, hz - 0.345], r: [0, Math.PI / 2, 0], q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), c: GOLD });
  k.add(cyl(0.142, 0.142, 0.012, 24), { p: [hx, hy, hz - 0.345], c: '#bfeaff' });
  if (!k.low) for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.03, 0.004, 0.13), { p: [hx - 0.05, hy + s * 0.008, hz - 0.36], r: [0, 0.6, 0], c: WHITE });
}

// 발밑 동그란 그림자
function shadowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(0.6, 'rgba(0,0,0,.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

let SH = null;
function shared() {
  if (SH) return SH;
  const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2); shadowGeo.userData.shared = true;
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); shadowMat.userData.shared = true;
  SH = { chars: {}, shadowGeo, shadowMat };
  return SH;
}
// 캐릭터 한 명의 모양 (머리 모양마다 · 종류마다 하나씩, 처음 쓸 때 만듦). 부품은 저마다 제 축(엉덩이 · 어깨 · 머리 가운데)을 원점으로 둔 채 합침
//  kind: 'full' 가까이서 보는 모양 / 'far' 멀리서 보는 모양(부품은 같고 면만 덜 촘촘) / 'lite' 가벼운 그래픽(잔장식도 뺌)
function charGeo(style, kind) {
  const S = shared(), key = style + '|' + kind;
  if (S.chars[key]) return S.chars[key];
  const geo = withDetail(kind === 'full' ? DETAIL : DETAIL_LITE, () => {
    const k = new Kit(kind === 'lite', kind !== 'full');
    k.part = P_BODY; k.oy = HIP_Y; bodyParts(k); k.oy = 0;
    k.part = P_HEAD; headParts(k, style);
    k.part = P_EYE; eyeParts(k);
    k.part = P_DIZ; dizzyParts(k);
    k.part = P_SQZ; squeezeParts(k);
    k.part = P_STAR; starParts(k);
    k.part = P_DROP; dropParts(k);
    k.part = P_THIGH_L; thighParts(k); k.part = P_SHIN_L; shinParts(k);
    k.part = P_THIGH_R; thighParts(k); k.part = P_SHIN_R; shinParts(k);
    k.part = P_ARM_L; armParts(k, -1); k.part = P_FORE_L; foreParts(k, -1);
    k.part = P_ARM_R; armParts(k, 1); k.part = P_FORE_R; foreParts(k, 1);
    bandParts(k, style); badgeParts(k);
    return k.build();
  });
  geo.boundingSphere.set(new THREE.Vector3(0, 0.95, 0), 1.45); // 부품을 제자리에 놓았을 때의 크기 (뻗은 팔 · 모자 · 돋보기 끝까지 넉넉하게)
  return (S.chars[key] = geo);
}

// 캐릭터마다 재질 하나: 바탕색 × (옷색 · 머리색 · 피부색을 부품마다 섞음) + 가장자리를 살짝 밝게 (배경에서 잘 보이게)
// + 부품마다 자세 행렬(uPart)을 곱해 다리 · 팔 · 고개를 움직임. 
function makeMat(color, look) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const pose = Array.from({ length: PARTS }, () => new THREE.Matrix4());
  const u = mat.userData.u = { uTint: { value: new THREE.Color(color) }, uHair: { value: new THREE.Color(look.hair) }, uSkin: { value: new THREE.Color(look.skin) }, uPart: { value: pose }, uSeek: { value: 0 } }; // uSeek: 술래 장식 크기 (0이면 안 보임)
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMix;\nuniform mat4 uPart[' + PARTS + '];\nuniform float uSeek;\nvarying vec4 vMix;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nfloat only = step(' + (ONLY - 0.5).toFixed(1) + ', aMix.w);\nmat4 partM = uPart[int(aMix.w - only * ' + ONLY.toFixed(1) + ' + 0.5)];\nobjectNormal = mat3(partM) * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (partM * vec4(transformed * mix(1.0, uSeek, only), 1.0)).xyz;\nvMix = vec4(aMix.xyz, 1.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTint;\nuniform vec3 uHair;\nuniform vec3 uSkin;\nvarying vec4 vMix;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), uTint, vMix.x) * mix(vec3(1.0), uHair, vMix.y) * mix(vec3(1.0), uSkin, vMix.z);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vMix.w;')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * (0.55 * vMix.w) * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'hp-avatar-1'; // 모든 캐릭터가 같은 셰이더를 같이 씀 (보통 재질과는 섞이지 않게 이름을 따로)
  return mat;
}

const _pe = new THREE.Euler(), _ps = new THREE.Vector3();
// out = 부모 × (자리로 옮기고, 돌리고, 크기 바꾸기). 부모가 없으면 null
function joint(out, parent, x, y, z, ax, ay, az, s = 1, sy = s) {
  out.makeRotationFromEuler(_pe.set(ax, ay, az));
  if (s !== 1 || sy !== 1) out.scale(_ps.set(s, sy, s));
  out.setPosition(x, y, z);
  return parent ? out.premultiply(parent) : out;
}
const _frame = new THREE.Matrix4(); // 몸통 축 (납작해지기 전)
const mix = (a, b, k) => a + (b - a) * k;

export function makeCharacter(info, color, opt = {}) {
  const look = lookOf(info), lite = !!opt.lite;
  const mat = makeMat(color, look);
  const U = mat.userData.u, pose = U.uPart.value;
  const near = charGeo(look.style, lite ? 'lite' : 'full');
  const farGeo = lite ? null : charGeo(look.style, 'far'); // 지금 같이 만들어 둠 (경기 중 처음 멀어질 때 만들면 그 화면이 멈칫함. 머리 모양마다 한 번만 만들고 같이 씀)
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(near, mat); // 걸을 때 통통 튀고 앞으로 숙이는 것은 이 덩어리를 통째로 움직임
  group.add(mesh);
  const B = BAND[look.style], tailY = (B[0] + B[2]) / 2, tailZ = B[1] + 0.03;
  let phase = 0, walk = 0, t = Math.random() * 10, isFar = false, blink = 1 + Math.random() * 3;
  let sit = 0, turn = 0, stun = 0, cheer = 0, seek = false, mark = 0; // 자세마다 얼마나 들어갔는지 (0~1, 부드럽게 바뀜)
  const av = {
    group, mat, mesh, look, lite,
    get role() { return seek ? 'seek' : 'hide'; },
    setRole(role) { seek = role === 'seek'; },
    dispose() { if (group.parent) group.parent.remove(group); mat.dispose(); }, // 모양(geometry)은 여럿이 같이 쓰므로 그대로 둠
    animate(dt, moved, st = 'run', far = false) {
      if (!lite && far !== isFar) { isFar = far; mesh.geometry = far ? farGeo : near; } // 멀면 면이 적은 모양
      t += dt;
      const sp = dt > 0 && moved < 1 ? moved / dt : 0; // 1m 넘게 한 번에 옮겨진 것(순간 보정)은 걸음으로 치지 않음
      const k = dt > 0 ? Math.min(1, dt * 13) : 1, go = st === 'turn' || st === 'stun' ? 0 : 1;
      walk += ((sp > 0.5 ? go : 0) - walk) * Math.min(1, dt * 10);
      sit += ((st === 'sit' ? 1 : 0) - sit) * k; turn += ((st === 'turn' ? 1 : 0) - turn) * k; stun += ((st === 'stun' ? 1 : 0) - stun) * k; cheer += ((st === 'cheer' ? 1 : 0) - cheer) * k;
      mark += ((seek ? 1 : 0) - mark) * (dt > 0 ? Math.min(1, dt * 8) : 1); if (mark < 0.004) mark = 0; U.uSeek.value = mark > 0.98 ? 1 : mark;
      if (sp > 0.5) phase += moved * STRIDE * (1 + sit * 1.1); else phase += (Math.round(phase / Math.PI) * Math.PI - phase) * Math.min(1, dt * 8); // 멈추면 다리를 모음
      const sn = Math.sin(phase), cs = Math.cos(phase), s = sn * SWING * walk, up = 1 - sit, breathe = Math.sin(t * 2.4);
      const sway = turn * Math.sin(t * 3.1), sway2 = turn * Math.cos(t * 3.1), hop = cheer * Math.abs(Math.sin(t * 7.5)), wav = Math.sin(t * 15) * cheer; // 비틀비틀 · 폴짝폴짝
      const sz = 1 - sit * 0.04;
      mesh.position.set(0, Math.abs(cs) * BOB * walk + hop * 0.17, sit * 0.06);
      mesh.rotation.set(-LEAN * walk * up + sway2 * 0.09, sway * 0.12, sway * 0.12 + sn * 0.07 * walk * sit); // 앉아서 걸을 때는 뒤뚱뒤뚱
      mesh.scale.setScalar(sz);
      // 몸통: 앉으면 엉덩이를 낮추고 앞으로 웅크림
      const hy = HIP_Y - sit * 0.375 - stun * 0.03 - turn * 0.04, lean = sit * 0.46 + stun * 0.1 + turn * 0.1 - cheer * 0.06, sq = 1 - sit * 0.2 + breathe * 0.008 * (1 - walk);
      joint(_frame, null, 0, hy, sit * 0.09, -lean, -s * 0.12 * up, stun * 0.06);
      pose[P_BODY].copy(_frame).scale(_ps.set(1, sq, 1));
      // 머리: 웅크려도 앞을 봄. 어질어질하면 빙글빙글, 머쓱하면 갸우뚱
      const look0 = sit * Math.sin(t * 0.9) * 0.35 * (1 - walk), hx = lean * 0.92 - stun * 0.22 - cheer * 0.2 + sway2 * 0.2, hz = sn * 0.05 * walk + Math.sin(t * 1.7) * 0.015 + sway * 0.22 - stun * (0.24 + Math.sin(t * 5) * 0.03), hw = look0 + stun * 0.2 * Math.sin(t * 2.2);
      const H = joint(pose[P_HEAD], _frame, 0, (HEAD_Y - HIP_Y) * sq - sit * 0.13, -sit * 0.02, hx, hw, hz);
      // 눈: 보통 눈은 가끔 깜빡임
      blink -= dt; if (blink < -0.12) blink = 1.6 + Math.random() * 3.4;
      const dz = turn > 0.35 ? 1 : 0, qz = !dz && (stun > 0.35 || cheer > 0.35) ? 1 : 0;
      const ey = blink < 0 ? 0.12 : 1, ev = dz || qz ? 0 : 1;
      joint(pose[P_EYE], H, 0, -0.02 * (1 - ey), 0, 0, 0, 0, ev, ev * ey);
      joint(pose[P_DIZ], H, 0, 0, 0, 0, 0, 0, dz); joint(pose[P_SQZ], H, 0, 0, 0, 0, 0, 0, qz);
      joint(pose[P_STAR], H, 0, 0.36 + Math.sin(t * 5) * 0.02, 0, 0.16, t * 4.2, 0.1, turn < 0.02 ? 0 : turn);
      joint(pose[P_DROP], H, -0.26, 0.16 - ((t * 0.55) % 1) * 0.16, -0.17, 0, 0, -0.25, stun < 0.02 ? 0 : stun);
      joint(pose[P_TAIL], H, 0, tailY, tailZ, 0.12 + walk * (0.75 + Math.sin(t * 17) * 0.16) + Math.sin(t * 2.1) * 0.05 + hop * 0.9, Math.sin(t * 1.3) * 0.08, Math.sin(t * 13) * 0.1 * walk);
      // 다리: 뛸 때 뒤로 가는 다리는 무릎을 굽힘. 앉으면 무릎을 접음
      const bL = Math.max(0, cs) * KNEE * walk * up, bR = Math.max(0, -cs) * KNEE * walk * up, st0 = 1.98 + sn * 0.12 * walk, st1 = 1.98 - sn * 0.12 * walk, lx = HIP_X + sit * 0.035, sp0 = sit * 0.3 + stun * 0.05 + cheer * 0.16 + turn * 0.12;
      const tL = mix(s, st0, sit) + turn * (0.12 + sway * 0.12), tR = mix(-s, st1, sit) + turn * (0.12 - sway * 0.12) + stun * 0.08;
      joint(pose[P_THIGH_L], null, -lx, hy, sit * 0.09, tL, 0, -sp0); joint(pose[P_THIGH_R], null, lx, hy, sit * 0.09, tR, 0, sp0);
      joint(pose[P_SHIN_L], pose[P_THIGH_L], 0, -THIGH, 0, -bL - sit * 2.13 - turn * 0.24, 0, sit * 0.24, 1, 1 - sit * 0.1); joint(pose[P_SHIN_R], pose[P_THIGH_R], 0, -THIGH, 0, -bR - sit * 2.13 - turn * 0.24 - stun * 0.16, 0, -sit * 0.24, 1, 1 - sit * 0.1);
      // 팔: 뛰면 앞뒤로, 앉으면 입을 가리고, 어질어질하면 축 늘어져 흔들, 땡이면 오른손으로 머리 긁적, 만세
      const hold = mark * (1 - sit) * (1 - turn) * (1 - stun) * (1 - cheer); // 술래: 돋보기를 앞으로 듦
      let aL = -s * 1.1, aR = mix(s * 1.1, 0.5 + s * 0.25 + Math.sin(t * 1.9) * 0.05, hold), zL = -0.02 - walk * 0.05, zR = 0.02 + walk * 0.05 + hold * 0.42, fL = 0.1 + walk * 0.75, fR = mix(0.1 + walk * 0.75, 1.28, hold), wR = 0;
      aL = mix(aL, 1.5, sit); aR = mix(aR, 1.5, sit); zL = mix(zL, 0.12, sit); zR = mix(zR, -0.12, sit); fL = mix(fL, 1.55, sit); fR = mix(fR, 1.55, sit);
      aL = mix(aL, 0.5 + sway * 0.4, turn); aR = mix(aR, 0.5 - sway * 0.4, turn); zL = mix(zL, -0.5 - sway2 * 0.2, turn); zR = mix(zR, 0.5 - sway2 * 0.2, turn); fL = mix(fL, 0.5, turn); fR = mix(fR, 0.5, turn);
      aR = mix(aR, 2.35, stun); zR = mix(zR, 0.6, stun); fR = mix(fR, 1.5 + Math.sin(t * 17) * 0.2, stun); wR = stun * 0.9; aL = mix(aL, -0.25, stun); zL = mix(zL, -0.45, stun); fL = mix(fL, 1.0, stun);
      aL = mix(aL, 2.95 + wav * 0.12, cheer); aR = mix(aR, 2.95 - wav * 0.12, cheer); zL = mix(zL, -0.5 + wav * 0.18, cheer); zR = mix(zR, 0.5 + wav * 0.18, cheer); fL = mix(fL, 0.05, cheer); fR = mix(fR, 0.05, cheer);
      const ay = (SHOULDER_Y - HIP_Y) * sq;
      joint(pose[P_ARM_L], _frame, -SHOULDER_X, ay, 0, aL + lean * 0.3 * sit, 0, zL); joint(pose[P_ARM_R], _frame, SHOULDER_X, ay, 0, aR + lean * 0.3 * sit, 0, zR);
      joint(pose[P_FORE_L], pose[P_ARM_L], -ELBOW[0], ELBOW[1], ELBOW[2], fL, sit * 0.5, 0); joint(pose[P_FORE_R], pose[P_ARM_R], ELBOW[0], ELBOW[1], ELBOW[2], fR, wR - sit * 0.5, 0);
    },
  };
  av.animate(0, 0);
  return av;
}

// 발밑 그림자: 캐릭터마다 따로 그리지 않고 한 판(InstancedMesh)에 모아 한 번에 그림
//  매 프레임 begin() → 보이는 캐릭터마다 add(x, 발 높이, z) → end()
const _sm = new THREE.Matrix4();
export function makeShadows(max = 16) {
  const S = shared();
  const mesh = new THREE.InstancedMesh(S.shadowGeo, S.shadowMat, max);
  mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = -1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.userData.keep = true;
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    add(x, y, z) { if (n < max) mesh.setMatrixAt(n++, _sm.makeTranslation(x, y + 0.02, z)); },
    end() { if (n || mesh.count) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; } },
  };
}
