// 여러 층 길 찾기 (봇 · 물건 자리 고르기). 페인트볼 파티 server.js의 buildNavFloors를 옮긴 것. 서버에서만 써요.
// 1m 칸마다 '설 수 있는 자리'를 높이별로 둠(1층 · 계단 · 2층 …). 이웃 자리로 실제로 걸어 보고 갈 수 있으면 이음. 난간 없는 가장자리는 아래로만 가는 한쪽 길.
'use strict';
const R = require('./public/rules.js');
const { floorAt, bodyHit, propHit, cellOf } = R;
const BODY = 0.44, DROP = 0.65; // 벽에서 떨어지는 거리 · 이보다 낮아지면 뛰어내림
const DIR8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// (ax, az, ay)에서 (bx, bz)로 똑바로 걸어 보기. 막히면 null, 갈 수 있으면 도착한 발밑 높이. drop: 뛰어내려도 되는지. props: 놓인 물건도 볼지, skip: 이 물건은 빼고
function walk(W, ax, az, ay, bx, bz, drop, props, skip) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.18)); let y = ay;
  for (let k = 1; k <= n; k++) {
    const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
    if (bodyHit(W, x, z, y, BODY) || (props && propHit(W, x, z, y, 0.41, skip))) return null;
    const f = floorAt(W, x, z, y); if (f < y - DROP && (!drop || bodyHit(W, x, z, f, BODY))) return null;
    y = f;
  }
  return y;
}
function build(W) {
  const map = W.map, nx = map.w, nz = map.d, spots = [[0, 0], [0.33, 0], [-0.33, 0], [0, 0.33], [0, -0.33], [0.33, 0.33], [-0.33, 0.33], [0.33, -0.33], [-0.33, -0.33]];
  let nodes = [], cell = Array.from({ length: nx * nz }, () => []);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) for (const [sx, sz] of spots) {
    const x = -W.hw + i + 0.5 + sx, z = -W.hd + j + 0.5 + sz, list = cell[j * nx + i], b = W.cells[cellOf(W, x, z)], tops = [0];
    for (let q = 0; q < b.length; q += 6) if (!tops.includes(b[q + 5])) tops.push(b[q + 5]);
    for (const y of tops) {
      if (list.some((n) => Math.abs(n.y - y) < 1.2) || Math.abs(floorAt(W, x, z, y) - y) > 0.001 || bodyHit(W, x, z, y, BODY + 0.06)) continue;
      const n = { x, y, z, i, j, out: [] }; list.push(n); nodes.push(n);
    }
  }
  for (const a of nodes) for (const [di, dj] of DIR8) {
    const i = a.i + di, j = a.j + dj; if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
    for (const b of cell[j * nx + i]) { if (b.y - a.y > 1.3) continue; const down = b.y < a.y - DROP, y = walk(W, a.x, a.z, a.y, b.x, b.z, down); if (y !== null && Math.abs(y - b.y) < 0.05) a.out.push([b, Math.hypot(b.x - a.x, b.z - a.z) + (down ? 1 : 0)]); }
  }
  // 쉼터에서 갈 수 있고 다시 돌아올 수도 있는 자리만 남김 → 남은 자리끼리는 언제나 길이 있음
  let root = null; for (const n of nodes) if (n.y === 0 && (!root || Math.hypot(n.x, n.z - 6) < Math.hypot(root.x, root.z - 6))) root = n;
  const flood = (next) => { const seen = new Set([root]), st = [root]; while (st.length) for (const m of next(st.pop())) if (!seen.has(m)) { seen.add(m); st.push(m); } return seen; };
  const inn = new Map(nodes.map((n) => [n, []])); for (const a of nodes) for (const [b] of a.out) inn.get(b).push(a);
  const fw = flood((n) => n.out.map((e) => e[0])), bw = flood((n) => inn.get(n)); nodes = nodes.filter((n) => fw.has(n) && bw.has(n));
  const keep = new Set(nodes); nodes.forEach((n, k) => { n.k = k; }); cell = cell.map((l) => l.filter((n) => keep.has(n)));
  const N = nodes.length, eS = new Int32Array(N + 1), eT = [], eC = [];
  nodes.forEach((n, k) => { for (const [b, c] of n.out) if (keep.has(b)) { eT.push(b.k); eC.push(c); } eS[k + 1] = eT.length; n.out = null; });
  return { W, nx, nz, nodes, cell, eS, eT: Int32Array.from(eT), eC: Float32Array.from(eC), gs: new Float32Array(N), from: new Int32Array(N), shut: new Uint8Array(N), off: new Uint8Array(N) };
}
// 이번 판의 구역 · 물건에 맞춰 못 쓰는 자리를 표시 (setZone · setProps 뒤에 한 번)
function mark(nav) { const W = nav.W; for (const n of nav.nodes) nav.off[n.k] = n.x < W.x0 + 0.5 || n.x > W.x1 - 0.5 || propHit(W, n.x, n.z, n.y, 0.42) ? 1 : 0; }
// (x, y, z)에서 가장 가까운 자리. 같은 높이에서 바로 걸어갈 수 있는 것이 먼저
function nodeAt(nav, x, y, z, skip) {
  const W = nav.W, ci = Math.floor(x + W.hw), cj = Math.floor(z + W.hd); let best = null, bd = Infinity, any = null, ad = Infinity;
  for (let r = 0; r <= 7; r++) {
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= nav.nx || j >= nav.nz) continue;
      for (const n of nav.cell[j * nav.nx + i]) { if (nav.off[n.k]) continue; const dy = Math.abs(n.y - y), d = Math.hypot(n.x - x, n.z - z) + dy * 2; if (d < ad) { ad = d; any = n; } if (r < 3 && dy < 1.3 && d < bd) { const e = walk(W, x, z, y, n.x, n.z, false, true, skip); if (e !== null && Math.abs(e - n.y) < 0.1) { bd = d; best = n; } } }
    }
    if (best && r >= 1) return best; if (any && r >= 3) return any;
  }
  return best || any;
}
let hf = new Float64Array(1024), hi = new Int32Array(1024);
// 길 = [[x, z, y], …] (못 가면 null). a · b = { x, y, z }. skip: 목표가 물건 옆이면 그 물건 번호
function path(nav, a, b, skip) {
  const W = nav.W, s = nodeAt(nav, a.x, a.y, a.z, skip), g = nodeAt(nav, b.x, b.y, b.z, skip); if (!s || !g) return null;
  const { nodes, eS, eT, eC, gs, from, shut, off } = nav; gs.fill(Infinity); from.fill(-1); shut.fill(0); let hn = 0;
  const put = (f, k) => { if (hn === hf.length) { const F = new Float64Array(hn * 2), I = new Int32Array(hn * 2); F.set(hf); I.set(hi); hf = F; hi = I; } let c = hn++; while (c > 0) { const p = (c - 1) >> 1; if (hf[p] <= f) break; hf[c] = hf[p]; hi[c] = hi[p]; c = p; } hf[c] = f; hi[c] = k; };
  const pop = () => { const top = hi[0], f = hf[--hn], k = hi[hn]; let c = 0; for (;;) { let l = 2 * c + 1; if (l >= hn) break; if (l + 1 < hn && hf[l + 1] < hf[l]) l++; if (hf[l] >= f) break; hf[c] = hf[l]; hi[c] = hi[l]; c = l; } hf[c] = f; hi[c] = k; return top; };
  const h = (k) => Math.hypot(nodes[k].x - g.x, nodes[k].z - g.z, nodes[k].y - g.y);
  gs[s.k] = 0; put(h(s.k), s.k);
  while (hn) { const c = pop(); if (shut[c]) continue; if (c === g.k) break; shut[c] = 1; for (let e = eS[c]; e < eS[c + 1]; e++) { const t = eT[e]; if (off[t]) continue; const v = gs[c] + eC[e]; if (v < gs[t]) { gs[t] = v; from[t] = c; put(v + h(t), t); } } }
  if (from[g.k] === -1 && g !== s) return null;
  const list = []; for (let k = g.k; k !== -1; k = from[k]) list.push(nodes[k]); list.reverse();
  const out = []; let { x, y, z } = a, k = 0; // 다듬기: 똑바로 걸어갈 수 있는 데까지는 건너뜀
  while (k < list.length) { let far = k; for (let m = Math.min(list.length - 1, k + 20); m > k; m--) { const e = walk(W, x, z, y, list[m].x, list[m].z, false, true, skip); if (e !== null && Math.abs(e - list[m].y) < 0.05) { far = m; break; } } ({ x, y, z } = list[far]); out.push([x, z, y]); k = far + 1; }
  const e = walk(W, x, z, y, b.x, b.z, false, true, skip); if (e !== null && Math.abs(e - b.y) < 0.5 && Math.hypot(b.x - x, b.z - z) > 0.15) out.push([b.x, b.z, e]);
  return out;
}
// 구역 안 아무 자리
function randomNode(nav, rnd) { const L = nav.nodes; for (let i = 0; i < 60; i++) { const n = L[Math.floor((rnd || Math.random)() * L.length)]; if (!nav.off[n.k]) return n; } return L[0]; }
module.exports = { build, mark, nodeAt, path, walk, randomNode, BODY, DROP };
