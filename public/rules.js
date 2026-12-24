// HIDE PARTY(민사고 숨바꼭질) 공통 규칙: 숫자 · 물건 종류 · 부딪힘 · 시야 · 조준. 서버(sim.js · nav.js)와 폰(play.js) · 큰 화면(host.js)이 똑같이 써요.
// 좌표: x · z는 땅, y는 위(발밑 높이). 1층 0 · 2층 3.6 · 3층 7.2. 보는 방향 = (sin yaw, cos yaw), 오른쪽 = (-cos yaw, sin yaw). pitch는 위가 +. 거리는 m, 시간은 초.
'use strict';
(function () {
// ---------- 숫자 (해 보면서 여기만 고치면 돼요) ----------
const P = {
  R: 0.4, H: 1.7,        // 사람 몸 반지름 · 키 (부딪힘)
  EYE: 1.6,              // 서 있을 때 눈높이
  SIT_H: 1.0, SIT_EYE: 0.85, // 앉았을 때 키 · 눈높이
  V_HIDE: 5.2, V_SEEK: 5.9,  // 뛰는 속도: 숨는 사람 · 술래
  V_SIT: 2.2, V_PROP: 2.4,   // 앉아서 · 물건인 채로 움직이는 속도
  BACK: 0.75, SIDE: 0.9,     // 뒷걸음 · 옆걸음 (배)
  ACC: 40, G: 22, STEP: 0.45, FOOT: 0.24, // 가속 · 중력 · 저절로 올라서는 높이 · 발 반지름
  HIDE: 20,              // 숨는 시간 (술래는 눈을 감고 셈). 가장 먼 자리까지 뛰어서 11초
  SEEK: 150,             // 찾는 시간
  BODY_K: 0.45,          // '물건 변신'을 끄면 숨을 곳이 적어서 찾는 시간을 이만큼으로 줄임 (배)
  REVEAL: 13, REVEAL_TOP: 22, // 판이 끝나고 숨은 자리를 보여 주는 시간: 가장 짧게 · 가장 길게 (숨은 사람이 많으면 길어짐)
  LAST: 30,              // 마지막 이만큼은 재채기가 잦아짐
  REACH: 3.4,            // '찾았다!'가 닿는 거리 (눈에서 물건 겉까지)
  COPY: 4.2,             // 변신할 물건을 고를 수 있는 거리
  ASSIST: 0.13,          // 화면 가운데에서 이 각도(rad) 안이면 겨눈 것으로 봐 줌
  STUN: 2.6,             // 엉뚱한 물건을 찌르면 멈추는 시간
  MISS: 25, STUN_UP: 1.5, STUN_MAX: 11.6, // 이 시간 안에 또 틀리면 틀릴 때마다 이만큼씩 더 오래 · 가장 길어도 이만큼
  POKE: 0.55,            // 허공을 찔렀을 때 다시 누를 수 있을 때까지
  TURN: 3,               // 잡힌 뒤 술래가 되어 다시 움직일 때까지
  MORPH: 0.45, MORPH_CD: 3, // 변신하는 데 걸리는 시간 · 다시 변신할 수 있을 때까지
  NOISE: 40, NOISE_LAST: 16, NOISE_WARN: 3, // 재채기 간격 · 마지막 30초 간격 · 미리 알려 주는 시간
  WHISTLE_CD: 14,        // 휘파람 다시 불 수 있을 때까지
  FUZZ: 5,               // 술래에게 알려 주는 소리 자리의 어긋남 (m). 작으면 소리만 쫓아다녀도 다 찾게 되어 변신이 소용없어짐
  NEAR: 9,               // 술래가 이 안에 오면 심장이 뜀. 그때 휘파람을 불면 점수
  PT_SEC: 1,             // 들키지 않고 버틴 1초마다 (찾는 시간 150초 기준으로 맞춤: 버틴 비율 × 150)
  PT_LIVE: 50,           // 끝까지 안 들킴
  PT_WHISTLE: 10,        // 심장이 뛸 때 휘파람 한 번
  PT_FIND: 100,          // 한 명 찾음
  PT_ALL: 60,            // 모두 찾음 (처음 술래에게)
};
const ROUNDS = [1, 2, 3, 4, 5];
const seekersFor = (n) => (n >= 6 ? 2 : 1); // 처음 술래 수 (자동)
// 판 수 (자동): 3~5판 중 모두가 처음 술래를 똑같은 횟수로 하게 되는 수 (한 번 더 한 사람이 유리하지 않게). 없으면 되도록 모두 한 번씩. s = 고른 술래 수 (0 = 자동)
const revealFor = (n) => Math.max(P.REVEAL, Math.min(P.REVEAL_TOP, Math.round(5 + 2.4 * n))); // 숨은 사람이 n명일 때 다시 보기 길이: 한 사람에 2초 넘게 + 마지막에 다 같이 (stage.js의 ONE · FIN)
const roundsFor = (n, s) => { s = clamp(s || seekersFor(n), 1, Math.max(1, n - 1)); return [3, 4, 5].find((k) => k * s % n === 0) || clamp(Math.ceil(n / s), 3, 5); };
const halfFor = (n) => n <= 5;                 // 이 인원까지는 건물 한 채와 쉼터만 (자동). 5명이 전체를 쓰면 술래 하나로는 너무 넓음
// 절반만 쓸 때: [이름, x0, x1]. 가운데 소나무 쉼터는 늘 들어감
const ZONES = { all: ['다산관 · 충무관', -40, 40], dasan: ['다산관', -40, 7.8], chungmu: ['충무관', -7.8, 40] };

// ---------- 변신할 수 있는 물건 ----------
// r: 바닥 반지름, h: 키 (부딪힘 · 조준은 이 원기둥으로. 진짜 물건과 변신한 사람이 똑같음), out: 실외에도 어울림, inn: 실내에 어울림
const TYPES = [
  { k: 'chair', name: '의자', r: 0.3, h: 0.84, inn: 1 },
  { k: 'roller', name: '바퀴 의자', r: 0.33, h: 0.96, inn: 1 },
  { k: 'desk', name: '책상', r: 0.42, h: 0.75, inn: 1 },
  { k: 'stool', name: '동그란 의자', r: 0.22, h: 0.48, inn: 1 },
  { k: 'bin', name: '분리수거통', r: 0.26, h: 0.78, inn: 1, out: 1 },
  { k: 'plant', name: '화분', r: 0.32, h: 1.3, inn: 1, out: 1 },
  { k: 'box', name: '종이 상자', r: 0.34, h: 0.48, inn: 1 },
  { k: 'boxes', name: '쌓아 둔 상자', r: 0.38, h: 1.05, inn: 1 },
  { k: 'fire', name: '소화기', r: 0.2, h: 0.62, inn: 1 },
  { k: 'books', name: '책 더미', r: 0.25, h: 0.5, inn: 1 },
  { k: 'umbrella', name: '우산꽂이', r: 0.22, h: 0.85, inn: 1 },
  { k: 'water', name: '정수기', r: 0.25, h: 1.25, inn: 1 },
  { k: 'locker', name: '사물함', r: 0.36, h: 1.3, inn: 1 },
  { k: 'globe', name: '지구본', r: 0.26, h: 0.72, inn: 1 },
  { k: 'bag', name: '책가방', r: 0.24, h: 0.5, inn: 1, out: 1 },
  { k: 'cone', name: '고깔', r: 0.24, h: 0.7, out: 1 },
  { k: 'lantern', name: '석등', r: 0.32, h: 1.3, out: 1 },
  { k: 'topiary', name: '동글 나무', r: 0.45, h: 1.05, out: 1 },
  { k: 'rock', name: '바위', r: 0.48, h: 0.6, out: 1 },
  { k: 'jar', name: '장독', r: 0.36, h: 0.8, out: 1 },
];
const TYPE = Object.fromEntries(TYPES.map((t, i) => [t.k, i]));
const ROT = Math.PI / 4; // '돌리기' 한 번

// ---------- 계산 도구 ----------
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
const rng = (seed) => { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---------- 맵 ----------
// W = 맵 하나(부딪힘 칸 · 시야 칸 · 방) + 이번 판의 구역(zone)과 물건(props). 폰과 서버가 저마다 하나씩 만들어 둠
function makeWorld(map) {
  const C = 2, nx = Math.ceil(map.w / C), nz = Math.ceil(map.d / C), hw = map.w / 2, hd = map.d / 2, pad = 0.6;
  const cells = Array.from({ length: nx * nz }, () => []), see = Array.from({ length: nx * nz }, () => []);
  const cl = (v, n) => clamp(v, 0, n - 1), bb = [];
  map.boxes.forEach((b) => {
    const q = [b.x - b.sx / 2, b.x + b.sx / 2, b.z - b.sz / 2, b.z + b.sz / 2, b.y0, b.y0 + b.h];
    for (let j = cl(Math.floor((q[2] - pad + hd) / C), nz); j <= cl(Math.floor((q[3] + pad + hd) / C), nz); j++)
      for (let i = cl(Math.floor((q[0] - pad + hw) / C), nx); i <= cl(Math.floor((q[1] + pad + hw) / C), nx); i++) cells[j * nx + i].push(q);
    if (b.bars) return; // 파이프 난간: 몸만 막고 눈길은 지나감
    const k = bb.length / 6; bb.push(q[0], q[1], q[4], q[5], q[2], q[3]);
    for (let j = cl(Math.floor((q[2] + hd) / C), nz); j <= cl(Math.floor((q[3] + hd) / C), nz); j++)
      for (let i = cl(Math.floor((q[0] + hw) / C), nx); i <= cl(Math.floor((q[1] + hw) / C), nx); i++) see[j * nx + i].push(k);
  });
  const W = { map, C, nx, nz, hw, hd, cells: cells.map((c) => Float64Array.from(c.flat())), see: see.map((c) => Int32Array.from(c)), bb: Float64Array.from(bb), st: new Int32Array(bb.length / 6), stamp: 0,
    x0: -hw, x1: hw, props: [], pcell: null };
  setProps(W, []);
  return W;
}
const cellOf = (W, x, z) => { const i = Math.floor((x + W.hw) / W.C), j = Math.floor((z + W.hd) / W.C); return i < 0 || j < 0 || i >= W.nx || j >= W.nz ? -1 : j * W.nx + i; };
// 이번 판에 쓰는 구역 ('all' · 'dasan' · 'chungmu')
function setZone(W, zone) { const z = ZONES[zone] || ZONES.all; W.zone = ZONES[zone] ? zone : 'all'; W.x0 = z[1]; W.x1 = z[2]; }
// 이번 판에 놓인 진짜 물건들. list = [{ id, type, x, y, z, rot }]
function setProps(W, list) {
  W.props = list; W.pcell = new Map();
  for (const p of list) { const r = TYPES[p.type].r + 0.65; for (let j = Math.floor((p.z - r + W.hd) / W.C); j <= Math.floor((p.z + r + W.hd) / W.C); j++) for (let i = Math.floor((p.x - r + W.hw) / W.C); i <= Math.floor((p.x + r + W.hw) / W.C); i++) { const k = j * W.nx + i; if (!W.pcell.has(k)) W.pcell.set(k, []); W.pcell.get(k).push(p); } }
}
const NONE = [];
const propsNear = (W, x, z) => W.pcell.get(cellOf(W, x, z)) || NONE;

// ---------- 부딪힘 ----------
// 높이 y에 있는 사람의 발밑: 올라설 수 있는 윗면 중 가장 높은 곳 (없으면 땅 0). 물건 위에는 못 올라감
function floorAt(W, x, z, y) {
  const c = cellOf(W, x, z); if (c < 0) return 0;
  const b = W.cells[c], top = y + P.STEP + 0.01, F = P.FOOT; let best = 0;
  for (let q = 0; q < b.length; q += 6) { const y1 = b[q + 5]; if (y1 > best && y1 <= top && x > b[q] - F && x < b[q + 1] + F && z > b[q + 2] - F && z < b[q + 3] + F) best = y1; }
  return best;
}
// 높이 y에 선 몸(반지름 r, 키 h)이 벽 · 가구에 막히는지
function bodyHit(W, x, z, y, r, h) {
  if (x < W.x0 + r || x > W.x1 - r || Math.abs(z) > W.hd - r) return true;
  const c = cellOf(W, x, z); if (c < 0) return true;
  const b = W.cells[c], hi = y + (h || P.H), lo = y + P.STEP + 0.001;
  for (let q = 0; q < b.length; q += 6) if (b[q + 4] < hi && b[q + 5] > lo && x > b[q] - r && x < b[q + 1] + r && z > b[q + 2] - r && z < b[q + 3] + r) return true;
  return false;
}
// 물건에 막히는지 (skip: 이 번호는 빼고)
function propHit(W, x, z, y, r, skip) {
  for (const p of propsNear(W, x, z)) { if (p.id === skip || Math.abs(p.y - y) > 1) continue; const d = r + TYPES[p.type].r; if ((x - p.x) * (x - p.x) + (z - p.z) * (z - p.z) < d * d) return true; }
  return false;
}
// 벽 · 가구 · 물건 밖으로 밀어냄. more = 물건처럼 막는 다른 것 [{ x, y, z, r }] (변신한 사람). 결과는 out[0], out[1]
const tmp = [0, 0];
function push(W, x, z, y, r, h, more, out) {
  out = out || tmp;
  const hi = y + h, lo = y + P.STEP;
  for (let it = 0; it < 4; it++) {
    x = clamp(x, W.x0 + r, W.x1 - r); z = clamp(z, -W.hd + r, W.hd - r);
    let hit = false; const c = cellOf(W, x, z), b = W.cells[c];
    for (let q = 0; q < b.length; q += 6) {
      if (b[q + 4] >= hi || b[q + 5] <= lo) continue;
      const x0 = b[q], x1 = b[q + 1], z0 = b[q + 2], z1 = b[q + 3], cx = clamp(x, x0, x1), cz = clamp(z, z0, z1), dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r - 1e-9) continue;
      hit = true;
      if (d2 > 1e-9) { const d = Math.sqrt(d2); x = cx + dx / d * r; z = cz + dz / d * r; }
      else { const l = x - x0, rt = x1 - x, t = z - z0, bt = z1 - z, m = Math.min(l, rt, t, bt); if (m === l) x = x0 - r; else if (m === rt) x = x1 + r; else if (m === t) z = z0 - r; else z = z1 + r; }
    }
    const circ = (px, py, pz, pr) => { if (Math.abs(py - y) > 1) return; const dx = x - px, dz = z - pz, R = r + pr, d2 = dx * dx + dz * dz; if (d2 >= R * R - 1e-9) return; hit = true; const d = Math.sqrt(d2) || 1e-4; x = px + (d2 ? dx / d : 1) * R; z = pz + (d2 ? dz / d : 0) * R; };
    for (const p of propsNear(W, x, z)) circ(p.x, p.y, p.z, TYPES[p.type].r);
    if (more) for (const p of more) circ(p.x, p.y, p.z, p.r);
    if (!hit) break;
  }
  out[0] = x; out[1] = z; return out;
}
// 좁은 틈: 폭 0.55m까지는 비집고 지나갈 수 있음 (몸이 물건이어도 같음 → 작은 물건으로 들어간 곳에서 사람으로도 나올 수 있음)
const SLIM = P.R * 0.69;
// 그 자리에 서면 벽 · 물건과 너무 깊이 겹치는지
function tight(W, x, z, y, h, more) { return bodyHit(W, x, z, y, SLIM - 0.01, h) || propHit(W, x, z, y, SLIM - 0.01) || (!!more && more.some((p) => Math.abs(p.y - y) <= 1 && Math.hypot(x - p.x, z - p.z) < SLIM - 0.01 + p.r)); }
// 틈에 끼었는지: 서로 마주 보는 두 면이 몸 너비보다 가까움 (평평한 벽이나 직각인 방 구석은 아님)
function pinched(W, x, z, y, r, h, more) {
  const N = [], add = (dx, dz, R) => { const m = Math.hypot(dx, dz) || 1e-6, d = m - R; if (d < r + 0.15) N.push([dx / m, dz / m, d]); }, b = W.cells[cellOf(W, x, z)] || NONE;
  for (let q = 0; q < b.length; q += 6) if (b[q + 4] < y + h && b[q + 5] > y + P.STEP) add(x - clamp(x, b[q], b[q + 1]), z - clamp(z, b[q + 2], b[q + 3]), 0);
  for (const p of propsNear(W, x, z)) if (Math.abs(p.y - y) <= 1) add(x - p.x, z - p.z, TYPES[p.type].r);
  if (more) for (const p of more) if (Math.abs(p.y - y) <= 1) add(x - p.x, z - p.z, p.r);
  add(x - W.x0, 0, 0); add(x - W.x1, 0, 0); add(0, z - W.hd, 0); add(0, z + W.hd, 0);
  return N.some((p, i) => N.some((q, j) => j < i && p[2] + q[2] < 2 * r + 0.05 && p[0] * q[0] + p[1] * q[1] < -0.2));
}
// 한 걸음. b = { x, y, z, vx, vz, vy, air }, (wx, wz) = 가고 싶은 속도, r · h = 몸 크기. 폰의 내 움직임과 봇이 같이 씀
function moveBody(W, b, wx, wz, dt, r, h, more) {
  const a = P.ACC * dt, ax = wx - b.vx, az = wz - b.vz, m = Math.hypot(ax, az), k = m > a ? a / m : 1; b.vx += ax * k; b.vz += az * k;
  const L = Math.hypot(b.vx, b.vz) * dt, n = Math.max(1, Math.ceil(L / 0.12)), x0 = b.x, z0 = b.z, sy = b.y, vy = b.vy, air = b.air;
  const go = (r) => {
    for (let i = 0; i < n; i++) {
      push(W, b.x + b.vx * dt / n, b.z + b.vz * dt / n, b.y, r, h, more, tmp); const x = tmp[0], z = tmp[1];
      if (bodyHit(W, x, z, b.y, r * 0.69, h) || (tight(W, x, z, b.y, h, more) && !tight(W, b.x, b.z, b.y, h, more))) break; // (둥근 몸이 모서리에 닿는 만큼은 괜찮음) 못 나올 만큼 좁은 틈에는 밀려 들어가지 않게
      b.x = x; b.z = z;
      const f = floorAt(W, b.x, b.z, b.y);
      if (f >= b.y || (!b.air && b.y - f <= P.STEP)) { b.y = f; b.vy = 0; b.air = false; } else b.air = true;
    }
  };
  go(r);
  // 거의 못 갔고 틈에 낀 것이면 몸을 움츠리고 다시 → 뛰어서 들어간 틈은 언제나 걸어서 나올 수 있음
  if (L > 0 && (b.x - x0) * b.vx + (b.z - z0) * b.vz < 0.15 * L * L / dt && pinched(W, x0, z0, sy, r, h, more)) { b.x = x0; b.z = z0; b.y = sy; b.vy = vy; b.air = air; go(Math.max(r * 0.69, SLIM)); }
  if (b.air) { b.vy = (b.vy || 0) - P.G * dt; b.y += b.vy * dt; const f = floorAt(W, b.x, b.z, Math.max(b.y, 0)); if (b.y <= f) { b.y = f; b.vy = 0; b.air = false; } }
  if (dt > 0) { const rx = (b.x - x0) / dt, rz = (b.z - z0) / dt; if (Math.hypot(rx, rz) < Math.hypot(b.vx, b.vz)) { b.vx = rx; b.vz = rz; } } // 벽에 막히면 그만큼 느려짐
  return b.y - sy;
}

// ---------- 시야 ----------
// 선(o + d*t)이 벽 · 가구 · 바닥에 처음 닿는 거리 (안 닿으면 len). 물건과 덤불은 안 봄
function cast(W, ox, oy, oz, dx, dy, dz, len) {
  const { C, nx, nz, hw, hd, bb, st, see } = W, stamp = ++W.stamp; let best = len;
  if (dy < -1e-6) { const t = -oy / dy; if (t > 0 && t < best) best = t; }
  const gx = ox + hw, gz = oz + hd; let i = Math.floor(gx / C), j = Math.floor(gz / C);
  const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, tdx = Math.abs(dx) > 1e-9 ? C / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? C / Math.abs(dz) : Infinity;
  let tx = tdx === Infinity ? Infinity : (si > 0 ? (i + 1) * C - gx : gx - i * C) / Math.abs(dx), tz = tdz === Infinity ? Infinity : (sj > 0 ? (j + 1) * C - gz : gz - j * C) / Math.abs(dz);
  for (let n = 0; n < 200; n++) {
    if (i >= 0 && j >= 0 && i < nx && j < nz) for (const k of see[j * nx + i]) {
      if (st[k] === stamp) continue; st[k] = stamp;
      const q = k * 6; let t0 = 0, t1 = best, a, c, u;
      if (Math.abs(dy) < 1e-9) { if (oy < bb[q + 2] || oy > bb[q + 3]) continue; } else { a = (bb[q + 2] - oy) / dy; c = (bb[q + 3] - oy) / dy; if (a > c) { u = a; a = c; c = u; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue; }
      if (Math.abs(dx) < 1e-9) { if (ox < bb[q] || ox > bb[q + 1]) continue; } else { a = (bb[q] - ox) / dx; c = (bb[q + 1] - ox) / dx; if (a > c) { u = a; a = c; c = u; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue; }
      if (Math.abs(dz) < 1e-9) { if (oz < bb[q + 4] || oz > bb[q + 5]) continue; } else { a = (bb[q + 4] - oz) / dz; c = (bb[q + 5] - oz) / dz; if (a > c) { u = a; a = c; c = u; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) continue; }
      if (t0 < best) best = t0;
    }
    const tn = tx < tz ? tx : tz; if (tn > best) break;
    if (tx < tz) { tx += tdx; i += si; } else { tz += tdz; j += sj; }
    if ((i < 0 && si < 0) || (i >= nx && si > 0) || (j < 0 && sj < 0) || (j >= nz && sj > 0)) break;
  }
  return best;
}
// 두 점 사이가 벽 · 가구로 안 막혔는지
function clear(W, ax, ay, az, bx, by, bz) { const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz); return l < 0.01 || cast(W, ax, ay, az, dx / l, dy / l, dz / l, l) >= l - 0.02; }
// 덤불 속인지 (속에서는 밖이 보이고, 밖에서는 안 보임)
function bushAt(W, x, z, y) { if (y > 1.5) return -1; const B = W.map.bushes; for (let i = 0; i < B.length; i++) if (Math.hypot(x - B[i].x, z - B[i].z) < B[i].r * 0.85) return i; return -1; }

// ---------- 조준: 화면 가운데에 무엇이 있나 ----------
// 물건과 사람은 모두 세로 원기둥 { id, x, y, z, r, h }. 진짜 물건인지 변신한 사람인지는 여기서 구별이 안 됨 (폰도 모름)
function rayCyl(ox, oy, oz, dx, dy, dz, c, pad) {
  const fx = ox - c.x, fz = oz - c.z, r = c.r + pad, a = dx * dx + dz * dz, b = fx * dx + fz * dz, q = fx * fx + fz * fz - r * r; let t0 = 0, t1 = Infinity;
  if (a < 1e-9) { if (q > 0) return Infinity; } else { const s = b * b - a * q; if (s < 0) return Infinity; const e = Math.sqrt(s); t0 = Math.max(0, (-b - e) / a); t1 = (-b + e) / a; if (t1 < 0) return Infinity; }
  const y0 = c.y - pad, y1 = c.y + c.h + pad;
  if (Math.abs(dy) < 1e-9) { if (oy < y0 || oy > y1) return Infinity; } else { let u = (y0 - oy) / dy, v = (y1 - oy) / dy; if (u > v) { const w = u; u = v; v = w; } t0 = Math.max(t0, u); t1 = Math.min(t1, v); }
  return t0 <= t1 ? t0 : Infinity;
}
const dirOf = (yaw, pitch) => { const c = Math.cos(pitch); return [Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c]; };
// 눈 자리와 방향에서 reach 안의 목표 하나 (없으면 null). list = [{ id, x, y, z, r, h }]
function aim(W, ox, oy, oz, yaw, pitch, list, reach) {
  const [dx, dy, dz] = dirOf(yaw, pitch), wall = cast(W, ox, oy, oz, dx, dy, dz, reach); let best = null, bt = Infinity;
  for (const c of list) {
    if (Math.abs(c.x - ox) > reach + 1 || Math.abs(c.z - oz) > reach + 1) continue;
    const t = rayCyl(ox, oy, oz, dx, dy, dz, c, 0.04); if (t < bt && t <= Math.min(reach, wall + 0.05)) { bt = t; best = c; }
  }
  if (best) return best;
  let ba = P.ASSIST; // 살짝 빗나간 것도 봐 줌: 물건의 가까운 점까지의 각도로
  for (const c of list) {
    if (Math.abs(c.x - ox) > reach + 1 || Math.abs(c.z - oz) > reach + 1) continue;
    const ex = c.x - ox, ez = c.z - oz, k = Math.max(0.05, ex * dx + ez * dz + (clamp(oy, c.y, c.y + c.h) - oy) * dy); // 시선 위에서 가장 가까운 자리
    const px = ox + dx * k, py = oy + dy * k, pz = oz + dz * k, hx = px - c.x, hz = pz - c.z, m = Math.hypot(hx, hz) || 1e-6, s = Math.min(1, c.r / m);
    const qx = c.x + hx * s, qy = clamp(py, c.y, c.y + c.h), qz = c.z + hz * s, vx = qx - ox, vy = qy - oy, vz = qz - oz, l = Math.hypot(vx, vy, vz) || 1e-6;
    if (l > reach) continue;
    const an = Math.acos(clamp((vx * dx + vy * dy + vz * dz) / l, -1, 1)); if (an < ba && clear(W, ox, oy, oz, ox + vx * 0.98, oy + vy * 0.98, oz + vz * 0.98)) { ba = an; best = c; }
  }
  return best;
}
// 사람 하나의 조준용 원기둥: 변신했으면 그 물건 크기, 아니면 몸 크기
const shapeOf = (f) => (f.as >= 0 ? { id: f.id, x: f.x, y: f.y, z: f.z, r: TYPES[f.as].r, h: TYPES[f.as].h } : { id: f.id, x: f.x, y: f.y, z: f.z, r: P.R, h: f.sit ? P.SIT_H : P.H });
const shapeProp = (p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, r: TYPES[p.type].r, h: TYPES[p.type].h });

// ---------- 자리 이름 ----------
const levelOf = (y) => (y > 6.3 ? 2 : y > 2.7 ? 1 : 0);
const LV = ['1층', '2층', '3층'];
function placeOf(W, x, y, z) { // 자세히: '충무관 만경도서관'
  const k = levelOf(y), R = W.map.rooms; for (const r of R) if (r[5] === k && x >= r[1] && x <= r[2] && z >= r[3] && z <= r[4]) return r[0];
  return Math.abs(x) > 8 && Math.abs(x) < 40 && k ? (x > 0 ? '충무관 ' : '다산관 ') + LV[k] : W.map.outName;
}
function areaOf(W, x, y, z) { // 대충 (재채기 알림): '충무관 2층' · '소나무 쉼터' · '충무관 앞마당'
  const k = levelOf(y), a = Math.abs(x), b = x > 0 ? '충무관' : '다산관';
  if (k) return b + ' ' + LV[k];
  if ((a > 8 && z > -2.6 && z < 6.6) || (a > 13.4 && a < 34.6 && z > -6.6 && z < 8.1) || (a > 19.4 && a < 28.6 && z > -15.6 && z < 0)) return b + ' 1층';
  if (a < 8) return z > 3 ? '소나무 쉼터' : z > -9 ? '건물 사이 골목' : '뒤뜰';
  return b + (z > 0 ? ' 앞마당' : ' 뒤뜰');
}

const R = { P, ROUNDS, seekersFor, roundsFor, revealFor, halfFor, ZONES, TYPES, TYPE, ROT, TAU, clamp, wrap, rng, makeWorld, setZone, setProps, propsNear, cellOf, floorAt, bodyHit, propHit, push, moveBody, cast, clear, bushAt, rayCyl, dirOf, aim, shapeOf, shapeProp, levelOf, placeOf, areaOf };
if (typeof module !== 'undefined' && module.exports) module.exports = R; else window.Rules = R;
})();
