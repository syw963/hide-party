// 물건 놓기 시험: 구역마다 30판을 뽑아서 벽 · 가구와 안 겹치는지, 물건 때문에 갈 수 없는 데가 안 생기는지, 종류가 고른지, 실제로 걸어 다녀도 안 끼고 좁은 틈에 갇히지 않는지 봄 (약 10초)
//   node tools/slotcheck.js [판 수]      하나라도 틀리면 1로 끝남
'use strict';
const R = require('../public/rules.js'), N = require('../nav.js'), L = require('../layout.js'), J = require('../public/slots.json');
const { TYPES, P } = R, map = require('../public/map.json'), W = R.makeWorld(map), nav = N.build(W), SEEDS = +process.argv[2] || 30, bad = [], t0 = Date.now();
const fail = (zone, seed, msg) => bad.push(`${zone} ${seed}번: ${msg}`), name = (p) => `${TYPES[p.type].name} (${p.x}, ${p.y}, ${p.z})`;
const solidGap = (p, h) => { let g = 9; for (const b of map.boxes) if (b.y0 < p.y + h && b.y0 + b.h > p.y + 0.02) g = Math.min(g, Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.sx / 2), Math.max(0, Math.abs(p.z - b.z) - b.sz / 2))); return g; };
const hold = (p) => { const r = TYPES[p.type].r; for (let i = 0; i < 8; i++) if (Math.abs(R.floorAt(W, p.x + Math.sin(i * 0.785) * r, p.z + Math.cos(i * 0.785) * r, p.y) - p.y) > 0.01) return false; return true; };
// 쉼터에서 물건을 피해 갈 수 있는 자리들
function flood() { const root = N.nodeAt(nav, 0, 0, 7), seen = new Uint8Array(nav.nodes.length), st = [root.k]; seen[root.k] = 1; while (st.length) { const c = st.pop(); for (let e = nav.eS[c]; e < nav.eS[c + 1]; e++) { const t = nav.eT[e]; if (!nav.off[t] && !seen[t]) { seen[t] = 1; st.push(t); } } } return seen; }
// 길을 따라 실제로 걸어 보기. 1.5초 동안 다음 점에 가까워지지 않으면 낀 것 → 그 자리를 돌려줌
function walk(way, a) {
  const b = { x: a.x, y: a.y, z: a.z, vx: 0, vz: 0, vy: 0, air: false }, dt = 1 / 60; let i = 0, best = 1e9, still = 0, sec = 0;
  while (i < way.length) { const [x, z] = way[i], dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), last = i === way.length - 1; if (d < (last ? 0.12 : 0.3) && Math.abs(way[i][2] - b.y) < 0.7) { i++; best = 1e9; still = 0; continue; } const v = Math.min(P.V_HIDE, d / dt / 2); R.moveBody(W, b, dx / d * v, dz / d * v, dt, P.R, P.H); if (d < best - 0.02) { best = d; still = 0; } else if ((still += dt) > 1.5) return { at: b, sec }; if ((sec += dt) > 90) return { at: b, sec }; }
  return { sec };
}
// 물건 둘레의 좁은 틈: 뛰어 들어간 데서는 걸어서 나올 수 있어야 함 (작은 물건으로 비집고 들어가 사람으로 돌아왔을 때도). 갇힌 자리들을 돌려줌
function pockets(props, rnd) {
  const out = [], run = (b, a, n, v, r, h) => { for (let i = 0; i < n; i++) R.moveBody(W, b, Math.sin(a) * v, Math.cos(a) * v, 1 / 60, r, h); }, near = (b, r) => R.bodyHit(W, b.x, b.z, b.y, r) || R.propHit(W, b.x, b.z, b.y, r);
  const shut = (b) => { for (let k = 0; k < 16; k++) { const e = { ...b, vx: 0, vz: 0 }; run(e, k * Math.PI / 8, 40, P.V_SEEK, P.R, P.H); if (Math.hypot(e.x - b.x, e.z - b.z) > 0.4) return false; } return true; };
  for (const p of props) for (let q = 0; q < 16; q++) {
    const small = q % 2, r = small ? 0.3 : P.R, a = rnd() * 6.283, d = 1.2 + rnd() * 0.9, b = { x: p.x + Math.sin(a) * d, y: p.y, z: p.z + Math.cos(a) * d, vx: 0, vz: 0, vy: 0, air: false }; if (Math.abs(R.floorAt(W, b.x, b.z, p.y) - p.y) > 0.01 || near(b, P.R)) continue;
    const x = p.x + (rnd() - 0.5) * 1.6, z = p.z + (rnd() - 0.5) * 1.6; for (let i = 0; i < 6; i++) run(b, Math.atan2(x - b.x, z - b.z) + (rnd() - 0.5) * 0.8, 12, small ? P.V_PROP : P.V_SEEK, r, small ? 0.6 : P.H);
    if (b.y !== p.y || !near(b, 0.5)) continue; if (small) { const o = R.push(W, b.x, b.z, b.y, P.R, P.H, null, [0, 0]); if (R.bodyHit(W, o[0], o[1], b.y, P.R * 0.69)) continue; b.x = o[0]; b.z = o[1]; } if (shut(b)) out.push({ b, p });
  }
  return out;
}
function check(zone, seed, props, S) {
  R.setZone(W, zone); R.setProps(W, props); N.mark(nav); const rnd = R.rng(seed * 977 + 5), z = R.ZONES[zone], seen = flood(), on = nav.nodes.filter((n) => !nav.off[n.k]), ok = on.filter((n) => seen[n.k]);
  const reach = ok.length / on.length; S.reach = Math.min(S.reach, reach); if (reach < 0.99) fail(zone, seed, `갈 수 있는 자리 ${(reach * 100).toFixed(1)}%`);
  const cnt = new Array(TYPES.length).fill(0); let wall = 0;
  props.forEach((p, i) => {
    cnt[p.type]++; const T = TYPES[p.type], g = solidGap(p, T.h), rm = Math.max(T.r, 0.3); S.wall = Math.min(S.wall, g - T.r);
    if (R.bodyHit(W, p.x, p.z, p.y, T.r, T.h) || g < T.r) { wall++; fail(zone, seed, '벽에 겹침 ' + name(p)); } if (R.bodyHit(W, p.x, p.z, p.y, rm, T.h)) fail(zone, seed, '변신한 몸은 못 서는 자리 ' + name(p)); if (!hold(p)) fail(zone, seed, '바닥이 안 평평함 ' + name(p)); if (p.x - T.r < z[1] || p.x + T.r > z[2]) fail(zone, seed, '구역 밖 ' + name(p)); if (R.bushAt(W, p.x, p.z, p.y) >= 0) fail(zone, seed, '덤불 속 ' + name(p));
    for (let j = 0; j < i; j++) { const q = props[j]; if (Math.abs(q.y - p.y) > 1) continue; const d = Math.hypot(p.x - q.x, p.z - q.z) - T.r - TYPES[q.type].r; S.gap = Math.min(S.gap, d); if (d < 0.03) fail(zone, seed, `서로 겹침 ${name(p)} · ${name(q)}`); }
  });
  const n = props.length, top = Math.max(...cnt), kinds = cnt.filter(Boolean).length; S.n += n; S.top = Math.max(S.top, top / n); S.kinds = Math.min(S.kinds, kinds); cnt.forEach((v, i) => { S.cnt[i] += v; }); if (top / n > 0.14) fail(zone, seed, `한 종류가 너무 많음 ${TYPES[cnt.indexOf(top)].name} ${top}/${n}`); if (kinds < 18) fail(zone, seed, `종류가 적음 ${kinds}`);
  const bare = on.filter((a) => !props.some((p) => Math.abs(p.y - a.y) < 2 && Math.hypot(p.x - a.x, p.z - a.z) < 6)).length / on.length; S.bare = Math.max(S.bare, bare); if (bare > 0.02) fail(zone, seed, `6m 안에 물건이 없는 자리 ${(bare * 100).toFixed(1)}%`);
  let trio = 0; props.forEach((p, i) => { if (props.some((q, j) => j < i && q.type === p.type && q.y === p.y && Math.hypot(q.x - p.x, q.z - p.z) < 1.3)) trio++; }); S.trio += trio; // 같은 물건이 나란히 있는 곳
  // 비어 있는 자리: 실제로 그 앞까지 걸어가 보고, 그 종류로 서 있을 수 있는지
  const F = L.free(W, props); S.free += F.length; let far = 0;
  for (const f of F) { const T = TYPES[f.type], rm = Math.max(T.r, 0.3); if (R.propHit(W, f.x, f.z, f.y, rm) || R.bodyHit(W, f.x, f.z, f.y, rm, T.h)) fail(zone, seed, '빈 자리에 못 섬 ' + name(f)); if (!nav.nodes.some((a) => { if (!seen[a.k] || Math.abs(a.y - f.y) > 0.5) return false; const d = Math.hypot(a.x - f.x, a.z - f.z), k = Math.min(1, 0.95 / d); return d < 2.4 && N.walk(W, a.x, a.z, a.y, f.x + (a.x - f.x) * k, f.z + (a.z - f.z) * k, false, true) !== null; })) { far++; fail(zone, seed, '갈 수 없는 빈 자리 ' + name(f)); } } S.far += far;
  for (const { b, p } of pockets(props, rnd)) { S.shut++; fail(zone, seed, `갇힘 (${b.x.toFixed(2)}, ${b.y.toFixed(1)}, ${b.z.toFixed(2)}) ${name(p)} 옆`); }
  // 아무 데서 아무 데로, 그리고 빈 자리로 걸어 보기
  const go = (a, b, what) => { const w = N.path(nav, a, b); S.walks++; if (!w) { S.none++; fail(zone, seed, `길이 없음 ${what} (${a.x.toFixed(1)}, ${a.y}, ${a.z.toFixed(1)}) → (${b.x.toFixed(1)}, ${b.y}, ${b.z.toFixed(1)})`); return; } const q = walk(w, a); S.sec += q.sec; if (q.at) { S.stuck++; fail(zone, seed, `끼임 ${what} (${q.at.x.toFixed(2)}, ${q.at.y.toFixed(1)}, ${q.at.z.toFixed(2)})`); } };
  for (let i = 0; i < 14; i++) { const a = N.randomNode(nav, rnd), b = N.randomNode(nav, rnd); go(a, b, '걷기'); } for (let i = 0; i < 6 && F.length; i++) { const f = F[Math.floor(rnd() * F.length)]; go(N.randomNode(nav, rnd), f, '빈 자리로'); }
}
const rows = [], total = new Array(TYPES.length).fill(0), fresh = () => ({ reach: 1, wall: 9, gap: 9, n: 0, top: 0, kinds: 99, bare: 0, free: 0, far: 0, trio: 0, walks: 0, none: 0, stuck: 0, shut: 0, sec: 0, cnt: new Array(TYPES.length).fill(0) });
for (const zone of ['all', 'dasan', 'chungmu']) {
  const S = fresh(); R.setZone(W, zone); let same = 0, last = null;
  for (let s = 1; s <= SEEDS; s++) { const p = L.pick(W, R.rng(s * 7919), { zone }), want = zone === 'all' ? L.N_ALL : L.N_HALF; if (p.length !== want) fail(zone, s, `물건 수 ${p.length}`); if (JSON.stringify(p) !== JSON.stringify(L.pick(W, R.rng(s * 7919), { zone }))) fail(zone, s, '같은 씨앗인데 다름'); const k = new Set(p.map((q) => `${q.type} ${q.x} ${q.z} ${q.y}`)); if (last) same += [...k].filter((q) => last.has(q)).length / k.size; last = k; check(zone, s, p, S); }
  rows.push([zone, (S.n / SEEDS).toFixed(0), (S.free / SEEDS).toFixed(0), (S.reach * 100).toFixed(2) + '%', (S.wall * 100).toFixed(0) + 'cm', (S.gap * 100).toFixed(0) + 'cm', S.kinds, (S.top * 100).toFixed(1) + '%', (S.bare * 100).toFixed(1) + '%', (S.trio / SEEDS).toFixed(1), `${S.walks} / ${S.none} / ${S.stuck} / ${S.shut}`, (same / Math.max(1, SEEDS - 1) * 100).toFixed(0) + '%']); S.cnt.forEach((v, i) => { total[i] += v; });
}
{ const S = fresh(), p = L.lobby(W); R.setZone(W, 'all'); R.setProps(W, p); const B0 = bad.length; const ok = p.length >= 12 && p.every((q) => !R.bodyHit(W, q.x, q.z, q.y, TYPES[q.type].r, TYPES[q.type].h) && Math.abs(q.x) < 8 && q.z > 3); if (!ok) fail('대기실', 0, '연습 물건 자리가 이상함'); N.mark(nav); const seen = flood(), on = nav.nodes.filter((n) => !nav.off[n.k]); S.reach = on.filter((n) => seen[n.k]).length / on.length; if (S.reach < 0.99) fail('대기실', 0, '길이 막힘'); rows.push(['대기실', p.length, L.free(W, p).length, (S.reach * 100).toFixed(2) + '%', '', '', new Set(p.map((q) => q.type)).size, '', '', '', bad.length > B0 ? '틀림' : '', '']); }
const head = ['구역', '물건', '빈 자리', '갈 수 있음(최저)', '벽까지(최소)', '서로(최소)', '종류(최소)', '한 종류(최대)', '6m 안에 없음', '나란히 같은 것', '걷기 / 길 없음 / 끼임 / 갇힘', '앞 판과 같은 것'], wide = (s) => [...String(s)].reduce((a, c) => a + (c > 'ᄀ' ? 2 : 1), 0), pad = (s, w) => String(s) + ' '.repeat(Math.max(0, w - wide(s))), ws = head.map((h, i) => Math.max(wide(h), ...rows.map((r) => wide(r[i]))));
for (const r of [head, ...rows]) console.log(r.map((c, i) => pad(c, ws[i])).join('  '));
console.log('종류(판마다 평균): ' + TYPES.map((t, i) => `${t.name} ${(total[i] / SEEDS / 3).toFixed(1)}`).join(' · ')); console.log(`자리 ${J.slots.length} · ${SEEDS}판씩 · ${((Date.now() - t0) / 1000).toFixed(1)}초`);
if (bad.length) { console.log(`틀린 것 ${bad.length}:`); for (const b of bad.slice(0, 25)) console.log('  ' + b); process.exit(1); } console.log('모두 맞음');
