// 한 판에 물건을 어디에 무엇으로 놓을지. 자리(public/slots.json)는 tools/slots.js가 미리 골라 둔 것이고, 여기서는 판마다 그중 절반쯤을 뽑아 종류를 정해요. 서버에서만 써요.
//  pick(W, rnd, { zone, n }) → [{ id: 'p0', type, x, y, z, rot }] · lobby(W) → 쉼터 연습 물건 · free(W, props) → 이번 판에 비어 있는 자리 (봇이 거기서 변신함)
//  · 같은 물건이 나란히 있는 묶음(의자 셋, 분리수거통 둘)을 일부러 섞음: '저 셋 중 하나가 사람인가?' 하는 재미
//  · 한 종류가 너무 많지 않게(MAXPART), 어디에 서도 6m 안에 물건이 있게
'use strict';
const R = require('./public/rules.js'), { TYPES, TYPE, ZONES, wrap } = R;
const MAXPART = 0.12, NEAR = 5.6; // 한 종류가 차지하는 가장 큰 몫 · 물건 하나가 맡는 거리 (m)
const N_HALF = 85, N_ALL = 150;
const LOOSE = { chair: 0.16, roller: 0.5, stool: 3.2, desk: 0.04, bin: 0.05, plant: 3.2, box: 0.2, boxes: 0.12, books: 0.5, umbrella: 3.2, globe: 0.5, bag: 0.25, cone: 0.3, lantern: 0, topiary: 3.2, rock: 3.2, jar: 3.2, fire: 0.1, water: 0, locker: 0 }; // 놓을 때 비뚤어지는 만큼 (rad)
const SEATS = new Set([TYPE.chair, TYPE.roller, TYPE.stool]);

// 자리 s = [x, y, z, rot, k, …]에 그 종류를 놓으면 어디에 서는지. k 1: 벽에 닿는 점이라 물건 크기만큼 떨어짐, 2: 탁자에 닿는 점(의자는 탁자를 봄), 0: 그 자리 그대로
// 작은 물건도 벽에서 0.3m는 띄움: 변신한 사람의 몸이 그보다 벽에 붙을 수 없어서, 진짜만 바짝 붙어 있으면 티가 남
function placeSlot(s, type) {
  const [x, y, z, rot, k] = s, r = TYPES[type].r, d = k ? Math.max(r, 0.3) + (k === 2 ? 0.05 : 0.03) : 0;
  return { x: x + Math.sin(rot) * d, y, z: z + Math.cos(rot) * d, rot: wrap(rot + (k === 2 && SEATS.has(type) ? Math.PI : 0)) };
}
let DATA = null, GIVEN = null; // GIVEN: tools/slots.js가 적기 전에 뽑아 볼 때
function data() {
  if (DATA) return DATA; const J = GIVEN || require('./public/slots.json');
  const slots = J.slots.map((s, i) => { const t = s[7].split(' ').map((k) => TYPE[k]), rmax = Math.max(...t.map((k) => TYPES[k].r)), p = placeSlot(s, t.find((k) => TYPES[k].r === rmax)); return { i, s, area: s[5], g: s[6], t, r: rmax, x: p.x, y: s[1], z: p.z }; });
  const see = slots.map((q) => { const o = []; J.pts.forEach((p, i) => { if (Math.abs(p[1] - q.y) < 1.7 && Math.hypot(p[0] - q.x, p[2] - q.z) < NEAR) o.push(i); }); return o; }); // 자리마다 가까이 있는 점들
  const rare = TYPES.map((_, t) => { const c = slots.filter((q) => q.t.includes(t)).length; return c ? Math.pow(60 / c, 0.7) : 0; }); // 놓일 수 있는 자리가 적은 종류는 그만큼 더 자주
  return (DATA = { slots, see, rare, pts: J.pts, lobby: J.lobby, areas: J.areas });
}
// 구역 안에 온전히 들어가고, 구역 끝(보이지 않는 벽)과의 사이로 사람이 지나갈 수 있는 자리들
function inZone(zone) { const z = ZONES[zone] || ZONES.all; return data().slots.filter((q) => q.x - q.r > z[1] + (z[1] > -40 ? 0.95 : 0) && q.x + q.r < z[2] - (z[2] < 40 ? 0.95 : 0)); }
const cm = (v) => Math.round(v * 100) / 100 || 0;
function put(q, type, rnd) { const p = placeSlot(q.s, type), l = LOOSE[TYPES[type].k] || 0; return { type, x: cm(p.x), y: cm(p.y), z: cm(p.z), rot: cm(wrap(p.rot + (rnd() * 2 - 1) * l)) }; }
const shuffle = (L, rnd) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };

function pick(W, rnd, { zone = (W && W.zone) || 'all', n = zone === 'all' ? N_ALL : N_HALF } = {}) {
  const L = inZone(zone), z = ZONES[zone] || ZONES.all; n = Math.min(n, L.length); const on = new Map(), count = new Array(TYPES.length).fill(0), cap = Math.max(2, Math.floor(n * MAXPART));
  // 1) 구역마다 자리 수에 맞춰 나눔 (판마다 조금씩 다르게)
  const by = new Map(); for (const q of L) { const k = q.area * 4 + (q.y > 5 ? 2 : 0) + (q.x < 0 ? 1 : 0); if (!by.has(k)) by.set(k, []); by.get(k).push(q); }
  const want = [...by.values()].map((G) => ({ G, w: G.length * (0.85 + rnd() * 0.3), n: 0 })), sum = want.reduce((a, q) => a + q.w, 0); let left = n;
  for (const q of want) { q.x = n * q.w / sum; q.n = Math.min(q.G.length, Math.floor(q.x)); left -= q.n; }
  for (const q of want.slice().sort((a, b) => (b.x - Math.floor(b.x)) - (a.x - Math.floor(a.x)))) if (left > 0 && q.n < q.G.length) { q.n++; left--; }
  // 2) 구역 안에서: 묶음은 통째로 뽑거나 한둘만, 나머지는 아무 자리나
  for (const q of want) {
    const units = new Map(); for (const s of q.G) { const k = s.g ? 'g' + s.g : 's' + s.i; if (!units.has(k)) units.set(k, []); units.get(k).push(s); } let m = q.n;
    for (const U of shuffle([...units.values()], rnd)) { if (m <= 0) break; if (U.length > 1 && U.length <= m && rnd() < 0.78) { for (const s of U) on.set(s, 1); m -= U.length; } else { on.set(U[Math.floor(rnd() * U.length)], 0); m--; } }
    if (m > 0) for (const s of shuffle(q.G.filter((s) => !on.has(s)), rnd).slice(0, m)) on.set(s, 0);
  }
  // 3) 물건이 멀리까지 없는 곳이 있으면, 빠져도 되는 붐비는 데서 하나를 옮겨 옴. num[점] = 그 점을 맡은 물건 수
  const { pts, see } = data(), num = new Uint8Array(pts.length), inn = pts.map((p) => p[0] > z[1] + 0.5 && p[0] < z[2] - 0.5), add = (q, v) => { for (const p of see[q.i]) num[p] += v; }; for (const q of on.keys()) add(q, 1);
  for (let it = 0; it < 40; it++) {
    let best = null, bv = 0; for (const q of L) if (!on.has(q)) { let v = 0; for (const p of see[q.i]) if (inn[p] && !num[p]) v++; if (v > bv) { bv = v; best = q; } } if (!best) break; add(best, 1);
    let worst = null, wv = 0; for (const q of on.keys()) { let c = 0, need = false; for (const p of see[q.i]) if (inn[p]) { if (num[p] < 2) { need = true; break; } c += num[p]; } if (!need && c > wv) { wv = c; worst = q; } } if (worst) { on.delete(worst); add(worst, -1); } on.set(best, 0); if (!worst) break;
  }
  // 4) 종류 정하기: 드문 것이 더 잘 뽑힘. 통째로 뽑힌 묶음은 거의 같은 종류로
  const { rare } = data(), out = [], done = new Set(), choose = (T, more) => { let s = 0; const w = T.map((t) => { const v = count[t] + more > cap ? 0 : rare[t] * (0.35 + rnd()) / Math.pow(1 + count[t] * (150 / n), 1.25); s += v; return v; }); if (s <= 0) return T.reduce((a, b) => (count[b] < count[a] ? b : a)); let u = rnd() * s; for (let i = 0; i < T.length; i++) if ((u -= w[i]) <= 0) return T[i]; return T[T.length - 1]; };
  const give = (s, t) => { count[t]++; done.add(s); out.push({ s, t }); };
  for (const s of shuffle([...on.keys()], rnd).sort((a, b) => a.t.length - b.t.length)) { // 고를 것이 적은 자리부터
    if (done.has(s)) continue; const mates = s.g ? [...on.keys()].filter((q) => q.g === s.g && !done.has(q)) : [s];
    const same = mates.length > 1 && mates.every((q) => q.t.length === s.t.length && q.t.every((t) => s.t.includes(t))) && rnd() < 0.85; if (same) { const t = choose(s.t, mates.length); for (const q of mates) give(q, count[t] < cap ? t : choose(q.t, 1)); } else give(s, choose(s.t, 1));
  }
  out.sort((a, b) => a.s.i - b.s.i); return shuffle(out, rnd).map((o, i) => ({ id: 'p' + i, ...put(o.s, o.t, rnd) }));
}

// 이번 판에 비어 있는 자리마다 어울리는 종류 하나. 둘레에 놓인 것과 섞이도록, 근처에 있는 종류를 먼저 고름 (같은 판이면 늘 같은 답)
function free(W, props) {
  const z = (W && W.zone) || 'all', rnd = R.rng(Math.round(props.reduce((a, p, i) => a + (p.x * 100 + p.z * 37 + p.type * 11) * (i + 1), 17)) >>> 0), out = [];
  for (const q of inZone(z)) {
    let taken = false; const n = new Array(TYPES.length).fill(0); for (const p of props) { if (Math.abs(p.y - q.y) > 1) continue; const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < Math.max(q.r, TYPES[p.type].r) + 0.1) { taken = true; break; } if (d < 9) n[p.type] += d < 3 ? 2 : 1; } if (taken) continue;
    const T = q.t, w = T.map((t) => 0.25 + Math.min(3, n[t])); let u = rnd() * w.reduce((a, b) => a + b, 0), k = T.length - 1; for (let i = 0; i < T.length; i++) if ((u -= w[i]) <= 0) { k = i; break; }
    out.push(put(q, T[k], rnd));
  }
  return out;
}
// 대기실: 쉼터에 여러 종류를 하나씩 놓아 변신을 연습하게 함
const lobby = () => data().lobby.map(([k, x, y, z, rot], i) => ({ id: 'p' + i, type: TYPE[k], x, y, z, rot }));
module.exports = { pick, free, lobby, placeSlot, inZone, N_HALF, N_ALL, use(J) { GIVEN = J; DATA = null; } };
