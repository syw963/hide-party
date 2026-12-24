// 큰 화면 3D: 경기 중에는 캠퍼스를 천천히 도는 영상(아무도 안 나옴), 판이 끝나면 '어디 숨었는지' 다시 보기, 마지막엔 다 같이 만세.
//  const G = makeStage(root, { map, Rules, sfx })     sfx(소리)는 없어도 됨
//  await G.prepare(lite, onProgress(0~1))  캠퍼스를 조금씩 지음. 3D를 못 쓰면 false (오류를 밖으로 던지지 않음)
//  G.idle({ zone })                        구역 안을 도는 영상. 물건 · 사람은 절대 안 나옴 (숨은 자리가 새면 안 되니까)
//  G.replay(data, { onCaption(글|null), onShot(id|null), onDone })   한 사람에 한 장면씩, 끝까지 안 들킨 사람이 맨 뒤 → 마지막에 다 같이. 무슨 일이 있어도 onDone은 한 번 꼭 불림 (stop · idle로 끊으면 안 불림)
//      data = 서버의 'replay' + sec(이 화면에 남은 시간, 초) · fin(마지막 장면에 쓸 글). onShot: 그 사람이 뿅 나타난 순간, null은 마지막 장면
//  G.podium(rows)                          다 같이 만세 (rows의 rank 차례). 멈출 때까지 계속
//  G.stop() · G.resize() · G.setLite(b) · G.ok(지금 3D가 보이는지)
//  모양은 폰과 같은 파일(campus.js · props.js · avatar.js). 무거운 파일은 prepare 때 불러옴 → 하나가 고장 나도 큰 화면(host.js)은 그대로 돌아감

// ---------- 고치기 쉬운 숫자 ----------
const SEC = 13, TAIL = 0.8;        // 다시 보기 길이 (초): 서버가 준 시간(data.sec, 안 알려 주면 SEC)보다 TAIL만큼 일찍 끝냄
const ONE = [2, 6];             // 한 사람 장면의 가장 짧은 · 가장 긴 길이. 시간이 모자라면 더 짧게 하지 않고 장면 수를 줄임 (글을 읽을 수 있게)
const FIN = [4.6, 4.6, 3.4, 2.9, 2.6, 2.6, 2.2]; // 마지막 '다 같이' 장면 길이 (숨은 사람 0 · 1 · 2 … 명일 때)
const POP = 0.46, READ = [0.85, 1.5]; // 장면의 이쯤에서 물건 → 사람. 짧은 장면에서는 앞을 READ[0]초까지 줄여서 나타난 뒤 글 읽을 시간 READ[1]초를 남김
const POD = [[5.3, 1.72], [5.3, 1.72], [6.5, 1.4], [7.2, 1.2]]; // 시상대 카메라: [거리, 보는 높이]. 1 · 2 · 3명 · 넷부터. 이름표는 위의 큰 이름 밑에, 시상대는 아래 순위표 위에 (순위표는 넷까지 길어짐)
const FADE = [900, 240];          // 장면이 겹쳐 넘어가는 시간 (ms): 도는 영상 · 다시 보기
const IDLE_FPS = 30, MAX_PX = 2.3e6, LITE_PX = 1.1e6; // 도는 영상은 30장이면 충분 (맥북이 안 뜨거워지게) · 한 번에 그리는 점 수
const CENTER = 0.36;              // 다시 보기의 주인공이 오는 가로 자리 (0 왼쪽 ~ 1 오른쪽). 오른쪽에 결과 칸이 있어서 왼쪽으로 치우침

// ---------- 도는 영상의 카메라 길 ----------
// side: 0 = 가운데(언제나), 1 = 건물마다 한 번씩(다산관은 좌우를 뒤집음), 'c' 충무관만 · 'd' 다산관만 · 'all' 전체 구역만. s 초, p 카메라가 지나는 점, l 바라보는 점 (둘 다 부드럽게 이음)
export const SHOTS = [
  { k: '하늘에서', side: 'all', out: 1, s: 11, fov: 46, p: [[-10, 13.5, 37], [0, 11, 34], [9, 8.5, 30]], l: [[-1, 4, 0], [0, 4, 0], [1, 4, 0]] },
  { k: '정문', side: 1, out: 1, s: 11, fov: 50, p: [[33, 8.5, 31], [27, 6.4, 27.5], [22, 4.6, 24.5]], l: [[24, 4.4, 2], [24, 4.2, 2], [24, 4, 2]] },
  { k: '다리 건너 로비', side: 1, out: 1, s: 13, fov: 56, p: [[24, 2.7, 20.6], [24, 2.6, 16], [24, 2, 10.5], [24, 1.75, 6]], l: [[24, 2.7, 8], [24, 2.3, 2], [24, 2, -3], [24, 2, -4]] },
  { k: '로비', side: 1, s: 10, fov: 58, p: [[20.2, 1.75, 7.1], [20.1, 1.7, 5], [20.3, 1.65, 2.6]], l: [[26.5, 1.4, 0], [28, 1.4, 2.4], [29, 1.4, 4.2]] },
  { k: '도서관', side: 1, s: 10, fov: 58, p: [[29.5, 1.7, 7.2], [29.45, 1.6, 5], [29.5, 1.55, 2.6]], l: [[33.4, 1.3, 1.5], [33.8, 1.25, -0.5], [33.6, 1.2, -1.8]] },
  { k: '계단', side: 1, s: 10, fov: 62, p: [[23, 3.5, -1.5], [21.95, 4.6, 0.2], [21.6, 5.4, 2.6], [19.8, 5.5, 4.1]], l: [[21.6, 4.7, 1.2], [21.9, 5.5, 4], [23.6, 5.2, 6.6], [26.6, 4.9, 3.4]] },
  { k: '2층 홀', side: 1, s: 11, fov: 58, p: [[19.9, 5.5, 4], [20, 5.7, 1.4], [19.9, 5.6, -1.6]], l: [[26, 4.7, -1], [27, 4.6, 0.4], [27, 4.6, 2]] },
  { k: '3층', side: 1, s: 11, fov: 56, p: [[14.7, 9, 0.8], [18.5, 8.9, -0.2], [22.5, 8.8, -0.6]], l: [[25, 8.5, -0.5], [29, 8.4, -1], [33, 8.3, -1.4]] },
  { k: '테라스', side: 1, out: 1, s: 10, fov: 56, p: [[20.5, 5.4, 6.7], [18, 5.4, 6.7], [15.4, 5.4, 6.6]], l: [[13, 4.4, 16], [9, 3.6, 15], [4, 3, 13]] },
  { k: '솔밭', side: 0, out: 1, s: 11, fov: 54, p: [[-4.9, 2.3, 7.2], [0, 1.9, 6.4], [4.9, 2.2, 7.2]], l: [[0, 1.5, 11.5], [0, 1.5, 11.5], [0, 1.6, 11.5]] },
  { k: '쉼터 앞', side: 0, out: 1, s: 10, fov: 50, p: [[-3.4, 3.9, 21], [0, 3.6, 21], [3.4, 3.3, 21]], l: [[-0.8, 2, 8], [0, 2, 8], [0.8, 2.1, 8]] },
  { k: '쉼터 길', side: 0, out: 1, s: 11, fov: 54, p: [[1.7, 2, 12.6], [1.7, 1.9, 8], [1.7, 1.9, 3]], l: [[2, 1.9, 4], [2.2, 1.9, -2], [1.6, 2, -9]] },
  { k: '뒤뜰', side: 1, out: 1, s: 11, fov: 54, p: [[13.2, 3.4, -20.6], [16.5, 3.6, -20.8], [20, 4, -20.9]], l: [[19, 3.2, -9], [21, 3.4, -9], [24, 3.8, -9]] },
];
// 부드러운 길 (Catmull-Rom). u 0~1
export function along(P, u, out) {
  const n = P.length - 1, f = Math.max(0, Math.min(1, u)) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)];
  for (let k = 0; k < 3; k++) out[k] = 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
  return out;
}
// 이 구역에서 쓸 장면들. 다산관 쪽은 x를 뒤집은 것
export function shotsFor(zone) {
  const L = [], flip = (P) => P.map(([x, y, z]) => [-x, y, z]);
  for (const s of SHOTS) {
    if (s.side === 'all' && zone !== 'all') continue;
    if (s.side !== 'd' && (s.side === 0 || s.side === 'all' || zone !== 'dasan')) L.push(Object.assign({}, s, { area: s.side === 1 || s.side === 'c' ? '충무관' : '' }));
    if ((s.side === 1 || s.side === 'd') && zone !== 'chungmu') L.push(Object.assign({}, s, { area: '다산관', p: flip(s.p), l: flip(s.l) }));
  }
  return L;
}

let THREE, AV, CAMPUS, PROPS, loading = null;
function load() {
  loading = loading || (async () => {
    [THREE, AV, CAMPUS] = await Promise.all([import('./vendor/three.module.min.js'), import('./avatar.js'), import('./campus.js')]);
    PROPS = await import('./props.js').catch((e) => { console.warn('물건 그림을 못 불러옴:', e); return null; }); // 물건이 없어도 사람만으로 보여 줌
  })();
  loading.catch(() => { loading = null; }); // 다음에 다시 해 볼 수 있게
  return loading;
}
// 눈에 보이는 모양(삼각형)으로 따지는 시야. 규칙의 부딪힘 상자에는 없는 비스듬한 지붕 · 난간 살 · 나뭇잎 · 기둥 장식까지 봄. 칸(1.5m)마다 지나는 삼각형을 적어 둠
//  이 단계는 조금씩 나눠 함(function*). 끝나면 hit(a → b)이 가리는지 알려 줌 (유리처럼 비치는 것은 안 가림)
function* makeSight(scene) {
  const X0 = -42, Z0 = -24, S = 1.5, NX = 56, NZ = 32, NY = 5, YS = 2.6, M = [], P = []; scene.updateMatrixWorld(true);
  scene.traverse((o) => { const m = o.material, g = o.geometry; if (o.isMesh && !o.isInstancedMesh && m && !Array.isArray(m) && !m.transparent && m.side !== THREE.BackSide && g && g.attributes.position && !g.attributes.sway) M.push(o); });
  const v = new THREE.Vector3(); let k = 0;
  for (const o of M) { const a = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : a.count; for (let i = 0; i + 2 < n; i += 3) { const at = P.length; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(a, ix ? ix.getX(i + j) : i + j).applyMatrix4(o.matrixWorld); P.push(v.x, v.y, v.z); } if (Math.min(P[at], P[at + 3], P[at + 6]) > 42 || Math.max(P[at], P[at + 3], P[at + 6]) < X0 || Math.min(P[at + 2], P[at + 5], P[at + 8]) > 24 || Math.max(P[at + 2], P[at + 5], P[at + 8]) < Z0 || Math.max(P[at + 1], P[at + 4], P[at + 7]) < 0.03) P.length = at; if (++k % 3000 === 0) yield; } }
  const T = Float32Array.from(P), n = T.length / 9, cells = Array.from({ length: NX * NZ * NY }, () => []), c = (q, a) => Math.max(0, Math.min(a - 1, q)), ci = (x) => c(Math.floor((x - X0) / S), NX), cj = (z) => c(Math.floor((z - Z0) / S), NZ), ck = (y) => c(Math.floor(y / YS), NY); yield;
  for (let t = 0; t < n; t++) { const q = t * 9, lo = (d) => Math.min(T[q + d], T[q + 3 + d], T[q + 6 + d]), hi = (d) => Math.max(T[q + d], T[q + 3 + d], T[q + 6 + d]); for (let y = ck(lo(1)); y <= ck(hi(1)); y++) for (let j = cj(lo(2)); j <= cj(hi(2)); j++) for (let i = ci(lo(0)); i <= ci(hi(0)); i++) cells[(y * NZ + j) * NX + i].push(t); if (t % 5000 === 0) yield; }
  const stamp = new Uint32Array(n); let now = 0;
  function hit(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz); if (l < 1e-6) return false; const m = Math.ceil(l / 0.35); let was = -1; now++;
    for (let s = 0; s <= m; s++) {
      const u = s / m, id = (ck(ay + dy * u) * NZ + cj(az + dz * u)) * NX + ci(ax + dx * u); if (id === was) continue; was = id;
      for (const t of cells[id]) {
        if (stamp[t] === now) continue; stamp[t] = now; const q = t * 9, x0 = T[q], y0 = T[q + 1], z0 = T[q + 2], e1x = T[q + 3] - x0, e1y = T[q + 4] - y0, e1z = T[q + 5] - z0, e2x = T[q + 6] - x0, e2y = T[q + 7] - y0, e2z = T[q + 8] - z0;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
        const f = 1 / det, sx = ax - x0, sy = ay - y0, sz = az - z0, U = f * (sx * px + sy * py + sz * pz); if (U < 0 || U > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, V = f * (dx * qx + dy * qy + dz * qz); if (V < 0 || U + V > 1) continue;
        const w = f * (e2x * qx + e2y * qy + e2z * qz); if (w > 0.002 && w < 0.998) return true;
      }
    }
    return false;
  }
  return { hit, n };
}
const rest = (ms) => new Promise((ok) => setTimeout(ok, ms || 0));

export function makeStage(root, opt = {}) {
  const { map, sfx } = opt, R = opt.Rules || globalThis.Rules; if (!globalThis.Rules) globalThis.Rules = R; // props.js가 전역에서 찾음
  const { P, TYPES, TAU, clamp, wrap } = R, clock = opt.clock || (() => performance.now());
  const lerp = (a, b, k) => a + (b - a) * k, ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }, spring = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.pow(2, -9 * k) * Math.cos(k * 11)); // 뿅 하고 튀어나오는 크기
  const say = (n) => { try { if (sfx) (sfx.from ? sfx.from(0.6, 0) : sfx)[n](); } catch { /* 소리는 없어도 됨 */ } };

  let ok = false, lite = false, gen = 0, tries = 0, last = null; // last: 지금(또는 마지막으로) 시킨 일 → 다시 지은 뒤 이어서 함
  let cv, ghost, gctx, renderer, scene, camera, C, S, W, FX, sight, shades, raf = 0, W0 = 0, H0 = 0, quality = 1, view = null;
  let mode = null, prev = 0, slow = 0, frames = 0, sum = 0, pace = 0, base = 0, full = 1, zone = 'all', doomed = null, later = null; // later: 다시 보기 중에 바꾼 '가벼운 그래픽' (끝난 뒤에 다시 지음)

  // ---------- 준비 ----------
  function canvas() { const c = document.createElement('canvas'); Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', opacity: '0', pointerEvents: 'none' }); root.appendChild(c); return c; }
  async function prepare(lt = lite, onProgress) {
    const my = ++gen, tell = (k) => { try { if (onProgress) onProgress(clamp(k, 0, 1)); } catch { /* 무시 */ } }; clear(); lite = !!lt; ok = false;
    try {
      tell(0); await load(); if (my !== gen) return false; tell(0.06);
      if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
      cv = canvas(); ghost = canvas(); gctx = ghost.getContext('2d');
      const context = cv.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: !lite, powerPreference: 'high-performance' }); if (!context) throw new Error('WebGL2를 못 쓰는 브라우저');
      renderer = new THREE.WebGLRenderer({ canvas: cv, context, antialias: !lite });
      const mine = renderer; cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (mine === renderer) die('WebGL 그림판이 끊김'); });
      scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300); W = W || R.makeWorld(map); size(true);
      C = CAMPUS.makeCampus({ renderer, scene, camera, map, lite, zone: 'all' });
      const pump = async (it, from, to, about) => { let n = 0, t = performance.now(); for (const w of it) { if (my !== gen) return; n++; if (typeof w === 'number' && w > 0) await rest(w); else if (performance.now() - t < 9) continue; else await rest(); if (my !== gen) return; tell(from + (to - from) * (1 - Math.exp(-2.2 * n / about))); t = performance.now(); } };
      await pump(C.steps(), 0.06, 0.6, 1500); if (my !== gen) return false;
      await pump((function* () { sight = yield* makeSight(scene); })(), 0.6, 0.68, 60); if (my !== gen) return false;
      if (PROPS) try { S = PROPS.makeProps(scene, { lite }); } catch (e) { S = null; console.warn('물건을 못 만듦:', e); }
      FX = effects(); shades = AV.makeShadows(16); shades.mesh.visible = false; scene.add(shades.mesh); const show = [FX.bits, FX.arrow, FX.podium, shades.mesh, card('가', '#ffffff', 'name')]; if (S && S.group) show.push(S.group);
      for (let i = 0, left = new Set(AV.STYLES); left.size && i < 400; i++) { const name = 'a' + i, st = AV.lookOf({ name }).style; if (!left.delete(st)) continue; const a = AV.makeCharacter({ name }, '#ffffff', { lite }); if (left.size) a.dispose(); else show.push(a.group); await rest(); if (my !== gen) return false; } // 머리 모양 여덟을 미리 만들어 둠
      await pump(C.warm(show), 0.68, 0.99, 700); if (my !== gen) return false; // (이름표 하나는 셰이더를 만들어 두려고 넣은 것. 치우면 셰이더도 같이 버려져서 그대로 둠)
      camera.near = 0.1; camera.updateProjectionMatrix(); renderer.info.autoReset = true; pace = await beat(); if (my !== gen) return false; ok = true; doomed = null; tell(1); return true;
    } catch (e) { if (my === gen) { console.warn('큰 화면 3D를 켤 수 없음:', e); clear(); } return false; }
  }
  function clear() {
    cancelAnimationFrame(raf); raf = 0; mode = null; ok = false; endRun(false);
    const free = (f) => { try { f(); } catch { /* 이미 끊긴 그림판 */ } };
    if (S) free(() => S.dispose()); if (FX) free(() => FX.dispose()); if (C) free(() => C.dispose()); if (renderer) free(() => { renderer.dispose(); if (!renderer.getContext().isContextLost()) renderer.forceContextLoss(); });
    if (cv) cv.remove(); if (ghost) ghost.remove(); S = FX = C = sight = renderer = scene = camera = cv = ghost = gctx = shades = null; W0 = H0 = 0; quality = 1; pace = base = 0; view = null;
  }
  // 3D가 고장 남: 다시 보기 중이었으면 바로 끝난 것으로 하고, 화면을 비운 뒤 두 번까지 다시 지어 봄
  function die(why) {
    if (!renderer && !ok) return; console.warn('큰 화면 3D 멈춤:', why); const fin = run, lt = lite; run = null; clear(); if (fin) fin.end();
    if (last && tries++ < 2 && !doomed) doomed = setTimeout(async () => { doomed = null; const want = last; if (await prepare(lt) && last === want && want && want.k !== 'replay') (want.k === 'idle' ? idle : podium)(want.a); }, 1500);
  }

  // '가벼운 그래픽'을 바꿈: 다시 지은 뒤 하던 일을 이어서 함 (그동안은 도면이 보임). 다시 보기는 처음부터 할 수 없으니 끝난 뒤에
  function rebuild(b) { const want = last; lite = b; if (ok) prepare(lite).then((y) => { if (y && last === want && want && want.k !== 'replay') (want.k === 'idle' ? idle : podium)(want.a); }); }
  function relite() { const b = later; later = null; if (b === null || b === lite) return false; rebuild(b); return true; }

  // ---------- 크기 ----------
  function size(force) {
    if (!renderer) return; const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight; if (!w || !h || (!force && w === W0 && h === H0)) return;
    W0 = w; H0 = h; const pr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((lite ? LITE_PX : MAX_PX) / (w * h))) * quality;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); ghost.width = Math.round(w * Math.min(1, pr)); ghost.height = Math.round(h * Math.min(1, pr)); lens();
  }
  // 화면 가운데를 옆으로 옮김 (오른쪽 결과 칸을 피해)
  function lens() { camera.aspect = W0 / H0; if (view) camera.setViewOffset(W0, H0, Math.round(W0 * (0.5 - view)), 0, W0, H0); else if (camera.view) camera.clearViewOffset(); camera.updateProjectionMatrix(); }
  // 이 화면이 원래 몇 ms마다 한 장을 보여 주는지 (아무것도 안 그리면서 잼). 초당 30장짜리 TV나 절전 중인 맥북은 33 → 느려도 그림 탓이 아님
  const beat = () => new Promise((yes) => { const L = []; let p = 0; const f = (t) => { if (p) L.push(t - p); p = t; if (L.length < 15) requestAnimationFrame(f); else yes(L.sort((a, b) => a - b)[3]); }; requestAnimationFrame(f); setTimeout(() => yes(0), 1500); }); // (가려진 창에서는 안 재짐)
  // 버거우면 선명도를 한 칸씩 낮춤. 두 칸을 낮춰도 빨라지지 않으면 그림 탓이 아니라 화면이 느려진 것이니 되돌리고, 그때부터는 그 빠르기를 보통으로 침 (흐리게만 되니까)
  function tune(gap, want) {
    if (gap > 400 || document.hidden) return; frames++; sum += gap; if (gap > Math.max(want, pace) * 1.5) slow++; if (frames < 45) return;
    const avg = sum / frames, bad = slow > 22; frames = slow = sum = 0; pace = Math.min(pace, avg); if (!bad) { base = 0; return; }
    if (!base) { base = avg; full = quality; } else if (quality < full - 0.3 && avg > base * 0.9) { quality = full; pace = avg; base = 0; return size(true); }
    if (quality > 0.5) { quality = Math.max(0.5, quality - 0.16); size(true); }
  }
  // 새 장면을 시작할 때만 한 칸 올려 봄 (잠깐 버벅인 것 때문에 끝까지 흐리지 않게. 보는 중에 왔다 갔다 하면 더 거슬림)
  function fresh() { frames = slow = sum = base = 0; if (quality < 1) { quality = Math.min(1, quality + 0.16); size(true); } }

  // ---------- 돌리기 ----------
  function start(m) { mode = m; if (!raf) { prev = clock(); raf = requestAnimationFrame(loop); } }
  function loop() {
    raf = requestAnimationFrame(loop); const now = clock(), gap = now - prev, want = mode === 'idle' || mode === 'podium' ? 1000 / IDLE_FPS : 1000 / 60; if (gap < want - 3) return; prev = now;
    try { if (renderer) tune(gap, want); frame(now, Math.min(0.1, gap / 1000)); } catch (e) { die(e); }
  }
  function frame(now, dt) {
    if (!ok || !mode) return; size();
    if (mode === 'idle') fly(now); else if (mode === 'replay') run.step(now, dt); else if (mode === 'podium') party(now, dt);
    if (ok && mode) paint(dt);
  }
  function paint(dt) { camera.updateMatrixWorld(); C.tick(dt); if (S && mode !== 'idle') S.tick(camera); renderer.render(scene, camera); if (cv.style.opacity !== '1') { cv.style.transition = 'opacity .5s'; cv.style.opacity = '1'; } }
  // 지금 보이는 그림을 한 장 찍어 덮어 두고 서서히 걷음 → 다음 장면과 겹쳐 넘어감
  function dissolve(ms) {
    if (cv.style.opacity !== '1' || !camera) return;
    try { renderer.render(scene, camera); gctx.drawImage(cv, 0, 0, ghost.width, ghost.height); } catch { return; } // (그린 바로 그 순간에만 옮겨 담을 수 있음)
    ghost.style.transition = 'none'; ghost.style.opacity = '1'; void ghost.offsetWidth; ghost.style.transition = `opacity ${ms}ms ease-in-out`; ghost.style.opacity = '0';
  }
  const aimAt = (x, y, z) => { camera.up.set(0, 1, 0); camera.lookAt(x, y, z); };
  function setFov(f) { if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); } }

  // ---------- 도는 영상 ----------
  const I = { list: [], left: [], cur: null, t0: 0, len: [] }, A = [0, 0, 0], B = [0, 0, 0];
  function idle(a) {
    last = { k: 'idle', a }; endRun(false); if (relite() || !ok) return; const z = a && R.ZONES[a.zone] ? a.zone : 'all';
    try { if (mode !== 'idle') fresh(); if (mode && mode !== 'idle') dissolve(FADE[0]); hideAll(); if (view) { view = null; lens(); } camera.near = 0.1; if (z !== zone || !I.list.length || mode !== 'idle') { zone = z; C.setZone(z); I.list = shotsFor(z); I.left = []; I.cur = null; } start('idle'); } catch (e) { die(e); }
  }
  function nextShot(now) {
    if (!I.left.length) { I.left = I.list.slice(); for (let i = I.left.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [I.left[i], I.left[j]] = [I.left[j], I.left[i]]; } }
    const c = I.cur; let j = I.left.findIndex((s) => (c ? s.k !== c.k && !!s.out !== !!c.out : s.out)); if (j < 0) j = I.left.findIndex((s) => !c || s.k !== c.k); if (j < 0) j = 0; // 안과 밖을 번갈아
    if (c) dissolve(FADE[0]); const s = I.cur = I.left.splice(j, 1)[0]; I.t0 = now; setFov(s.fov);
    I.len = [0]; let q = along(s.p, 0, []).slice(); for (let i = 1; i <= 60; i++) { const e = along(s.p, i / 60, A); I.len.push(I.len[i - 1] + Math.hypot(e[0] - q[0], e[1] - q[1], e[2] - q[2])); q = e.slice(); } // 어디서나 같은 빠르기로
  }
  function fly(now) {
    if (!I.cur || now - I.t0 > I.cur.s * 1000) nextShot(now);
    const s = I.cur, L = I.len, d = clamp((now - I.t0) / (s.s * 1000), 0, 1) * L[60]; let i = 0; while (i < 59 && L[i + 1] < d) i++;
    const u = (i + (d - L[i]) / (L[i + 1] - L[i] || 1)) / 60; along(s.p, u, A); along(s.l, u, B); camera.position.set(A[0], A[1], A[2]); aimAt(B[0], B[1], B[2]);
  }

  // ---------- 글자 · 반짝이 ----------
  const cutName = (s, n) => { const a = [...String(s === undefined || s === null || s === '' ? '?' : s).replace(/\s+/g, ' ')]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };
  const FONT = 'system-ui, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  // 알약 모양 글자판. kind: 'name' 이름표(플레이어 색) · 'say' 말풍선
  function card(text, color, kind) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), H = 112, M = 760; let fs = 62; g.font = `900 ${fs}px ${FONT}`; let w = g.measureText(text).width;
    if (w > M) { fs = Math.max(44, Math.floor(fs * M / w)); g.font = `900 ${fs}px ${FONT}`; w = g.measureText(text).width; if (w > M) { let a = [...text]; while (a.length > 2 && g.measureText(a.join('') + '…').width > M) a.pop(); text = a.join('') + '…'; w = g.measureText(text).width; } }
    const pad = 34, tw = Math.ceil(w) + pad * 2; c.width = tw + 12; c.height = H + 30; g.font = `900 ${fs}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const box = (x, y, ww, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + h, r); g.arcTo(x + ww, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); }, mid = c.width / 2;
    const tail = (y, s) => { g.beginPath(); g.moveTo(mid - s, y); g.lineTo(mid + s, y); g.lineTo(mid, y + s * 1.05); g.closePath(); g.fill(); };
    if (kind === 'say') { g.fillStyle = '#14151c'; box(2, 2, c.width - 4, H - 2, 34); g.fill(); tail(H - 6, 22); g.fillStyle = '#fff'; box(9, 9, c.width - 18, H - 16, 28); g.fill(); tail(H - 12, 15); g.fillStyle = '#d3121c'; g.fillText(text, mid, H / 2 + 5); }
    else { g.fillStyle = 'rgba(16,17,24,.9)'; box(2, 2, c.width - 4, H - 2, 54); g.fill(); tail(H - 6, 20); g.lineWidth = 7; g.strokeStyle = color; box(7, 7, c.width - 14, H - 12, 49); g.stroke(); g.fillStyle = '#fff'; g.fillText(text, mid, H / 2 + 5); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false })); s.center.set(0.5, 0.02); s.renderOrder = kind === 'say' ? 52 : 50; s.visible = false; s.userData.as = c.width / c.height;
    s.userData.at = (x, y, z, h, k, wide = 9) => { const d = Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z), wh = Math.min(h * 2 * d * Math.tan(camera.fov * Math.PI / 360), wide / s.userData.as) * k; s.visible = k > 0.01; s.position.set(x, y, z); s.scale.set(wh * s.userData.as, wh, 1); }; // h: 화면 높이의 몇 배, wide: 이보다 넓어지지 않게 (m)
    s.userData.free = () => { if (s.parent) s.parent.remove(s); t.dispose(); s.material.dispose(); };
    return s;
  }
  function effects() {
    const N = 170, geo = new THREE.IcosahedronGeometry(1, 1), mat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#555555' }), bits = new THREE.InstancedMesh(geo, mat, N), p = Array.from({ length: N }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, t: 0, life: 1, g: 0, a: 0, flat: 0 })), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Z = new THREE.Vector3(), K = new THREE.Color(); let n = 0;
    bits.setColorAt(0, K.set('#ffffff')); bits.frustumCulled = false; bits.count = 0; bits.visible = false; bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(bits);
    const put = (x, y, z, vx, vy, vz, s, life, g, flat, col) => { const o = p[n = (n + 1) % N]; Object.assign(o, { on: true, x, y, z, vx, vy, vz, s, t: 0, life, g, flat, a: Math.random() * 9 }); o.col = o.col || new THREE.Color(); o.col.set(col); };
    // 여기 있다는 화살표
    const sh = new THREE.Shape([[0, 0], [0.3, 0.36], [0.13, 0.36], [0.13, 0.72], [-0.13, 0.72], [-0.13, 0.36], [-0.3, 0.36]].map(([x, y]) => new THREE.Vector2(x, y))), arrow = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }).translate(0, 0, -0.06), new THREE.MeshLambertMaterial({ color: '#ffc21a', emissive: '#8a5a00' })); arrow.visible = false; scene.add(arrow);
    // 시상대: 금 · 은 · 동 (공동 등수가 있으면 같은 것이 여럿이라 넉넉히)
    const podium = new THREE.Group(); podium.visible = false; scene.add(podium); const bg = new THREE.CylinderGeometry(0.62, 0.68, 1, 28).translate(0, 0.5, 0), medal = ['#ffcf3f', '#d5dbe6', '#d9965a'].map((c) => new THREE.MeshLambertMaterial({ color: c })); for (let i = 0; i < 8; i++) podium.add(new THREE.Mesh(bg, medal[i % 3]));
    return {
      bits, arrow, podium, medal,
      puff(x, y, z, r, col = '#ffffff') { for (let i = 0; i < 20; i++) { const a = Math.random() * TAU, v = 0.8 + Math.random() * 1.5; put(x + Math.cos(a) * r * 0.5, y + Math.random() * 0.9, z + Math.sin(a) * r * 0.5, Math.cos(a) * v, 0.3 + Math.random() * 1.1, Math.sin(a) * v, 0.1 + Math.random() * 0.13, 0.4 + Math.random() * 0.3, -0.6, 0, i % 4 ? '#ffffff' : col); } },
      confetti(x, y, z, num = 34, wide = 0.5) { const L = ['#ff5a59', '#ffc21a', '#3ddc5b', '#46a0ff', '#b06cff', '#ffffff']; for (let i = 0; i < num; i++) { const a = Math.random() * TAU, v = 0.4 + Math.random() * 1.5; put(x + Math.cos(a) * wide * Math.random(), y, z + Math.sin(a) * wide * Math.random(), Math.cos(a) * v, 2.2 + Math.random() * 2.4, Math.sin(a) * v, 0.045 + Math.random() * 0.03, 1.3 + Math.random() * 0.9, 5.2, 1, L[i % 6]); } },
      tick(dt) {
        let c = 0; for (const o of p) { if (!o.on) continue; o.t += dt; if (o.t >= o.life) { o.on = false; continue; } const dr = Math.exp(-(o.flat ? 1.5 : 3.2) * dt); o.vx *= dr; o.vz *= dr; o.vy = (o.vy - o.g * dt) * (o.flat ? Math.exp(-0.9 * dt) : dr); o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; const k = o.t / o.life, s = o.s * (o.flat ? (k > 0.8 ? (1 - k) * 5 : 1) : Math.sin(Math.min(1, k * 1.25 + 0.22) * Math.PI)); if (s <= 0) continue;
          M.compose(V.set(o.x, o.y, o.z), Q.setFromEuler(E.set(o.a + o.t * 5 * o.flat, o.a * 2 + o.t * 7 * o.flat, 0)), Z.set(s, o.flat ? s * 0.12 : s, s)); bits.setMatrixAt(c, M); bits.setColorAt(c++, o.col); }
        bits.count = c; bits.visible = c > 0; if (c) { bits.instanceMatrix.needsUpdate = true; bits.instanceColor.needsUpdate = true; }
      },
      clear() { for (const o of p) o.on = false; bits.count = 0; bits.visible = arrow.visible = podium.visible = false; },
      dispose() { bits.dispose(); geo.dispose(); mat.dispose(); arrow.geometry.dispose(); arrow.material.dispose(); bg.dispose(); for (const m of medal) m.dispose(); },
    };
  }

  // ---------- 사람들 ----------
  const folk = new Map(); // 지금까지 나온 사람의 이름 · 색 (시상대는 번호만 올 때가 있음)
  let cast = new Map(); // id → { av, tag, … }
  function people(players) {
    clearCast(); const seen = new Set();
    for (const p of players || []) { if (!p || p.id === undefined || seen.has(String(p.id))) continue; seen.add(String(p.id)); folk.set(String(p.id), { name: p.name, color: p.color }); const color = /^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : '#8a93a8', av = AV.makeCharacter({ name: p.name }, color, { lite }), tag = card(cutName(p.name, 12), color, 'name'); av.group.visible = false; scene.add(av.group, tag); cast.set(String(p.id), { id: String(p.id), name: p.name, color, av, tag, x: null, y: 0, z: 0, as: -1 }); }
  }
  function clearCast() { for (const o of cast.values()) { o.av.dispose(); o.tag.userData.free(); if (S) S.drop('u' + o.id); } cast = new Map(); }
  function hideAll() { clearCast(); if (S) { S.set([]); S.glow(null); if (S.group) S.group.visible = false; } if (FX) FX.clear(); if (shades) shades.mesh.visible = false; }
  // 사람 하나를 세움. face: 카메라 쪽을 봄
  function stand(o, x, y, z, yaw, st, seek, dt, scale = 1) {
    const mv = o.x === null || !o.av.group.visible ? 0 : Math.hypot(x - o.x, z - o.z); o.x = x; o.y = y; o.z = z; const g = o.av.group; g.visible = scale > 0.01; g.position.set(x, y, z); g.rotation.y = yaw + Math.PI; g.scale.setScalar(Math.max(0.01, scale)); o.av.setRole(seek ? 'seek' : 'hide'); o.av.animate(dt, mv, st, false); if (g.visible) shades.add(x, R.floorAt(W, x, z, y + 0.1), z);
  }
  const faceCam = (x, z) => Math.atan2(camera.position.x - x, camera.position.z - z);

  // ---------- 카메라 자리 고르기 ----------
  // 카메라가 (x, y, z)에 있어도 되는지: 벽 · 가구와 떨어져 있고 바닥 위
  const roomy = (x, y, z, r = 0.3) => Math.abs(x) < W.hw - 0.5 && Math.abs(z) < W.hd - 0.4 && y > 0.3 && !R.bodyHit(W, x, z, y - 0.7, r, 1);
  // 카메라 바로 앞뒤 좌우에 벽 · 나뭇잎이 없는지
  const airy = (x, y, z) => !(sight.hit(x - 0.4, y, z, x + 0.4, y, z) || sight.hit(x, y, z - 0.4, x, y, z + 0.4) || sight.hit(x, y - 0.3, z, x, y + 0.3, z));
  // 주인공 (x, y, z)이 잘 보이는 자리. own: 들어가 있는 덤불 번호(-1 없음), withs: 같이 보이면 좋은 사람들 [{ x, y, z, k }] (k: 얼마나 보이면 좋은지, 0이면 가리지만 않으면 됨)
  //  먼저 규칙의 상자로 대충 걸러 점수를 매기고, 점수가 높은 것부터 실제 모양으로 가리는지 봄
  function pickCam(x, y, z, h, own, withs) {
    const Y = y + Math.min(1.05, Math.max(0.45, h * 0.75)), D = [0, 0, 0], at = (az, el, d) => { const c = Math.cos(el); D[0] = Math.sin(az) * c; D[1] = Math.sin(el); D[2] = Math.cos(az) * c; return [x + D[0] * d, Y + D[1] * d, z + D[2] * d]; };
    const fits = (az, el, d) => { const q = at(az, el, d); return R.cast(W, x, Y, z, D[0], D[1], D[2], d + 0.35) >= d + 0.33 && roomy(q[0], q[1], q[2]) ? q : null; }, bush = own >= 0 ? map.bushes[own] : null;
    // 몸의 몇 군데가 가리는지. 덤불에 숨었으면 뛰어나올 자리를 봄
    const HS = bush ? [0.9, 1.5] : [0.12, Math.min(h * 0.6, 0.8), h > 0.9 ? 0.95 : h * 0.85, 1.5], hid = (q) => {
      const l = Math.hypot(q[0] - x, q[2] - z) || 1, ux = (q[0] - x) / l, uz = (q[2] - z) / l, k = bush ? bush.r + 0.55 : 0; let n = 0;
      const see1 = (o, H) => { if (sight.hit(q[0], q[1], q[2], x + ux * k + uz * o, y + H, z + uz * k - ux * o)) n++; }; for (const H of HS) { see1(-0.27, H); see1(0.27, H); } see1(-0.46, 1.4); see1(0.46, 1.4); return n; // (마지막 둘: 만세 한 팔)
    };
    const near = W.props.filter((p) => Math.abs(p.y - y) < 1.5 && Math.hypot(p.x - x, p.z - z) < 6), out = !indoor(x, y, z), want = bush ? 6.2 : out ? 4.8 : 4, all = [];
    const look = (els, ds, extra) => {
      for (const d of ds) for (const el of els) for (let i = 0; i < 30; i++) {
        const az = i / 30 * TAU, q = fits(az, el, d); if (!q) continue; let s = extra - Math.abs(d - want) * 0.55 - Math.abs(el - 0.3) * 1.3; const dx = x - q[0], dy = Y - q[1], dz = z - q[2], l = Math.hypot(dx, dy, dz);
        for (const p of near) { const cyl = { x: p.x, y: p.y, z: p.z, r: TYPES[p.type].r, h: TYPES[p.type].h }; if (R.rayCyl(q[0], q[1], q[2], dx / l, dy / l, dz / l, cyl, 0.12) < l - 0.2) s -= 1.6; if (Math.hypot(p.x - q[0], p.z - q[2]) < cyl.r + 0.7 && q[1] < p.y + cyl.h + 0.3) s -= 1.2; }
        s += Math.min(7, R.cast(W, x, y + 1.6, z, dx / l, 0, dz / l, 7)) / 7 * 0.7; if (out) s += Math.cos(az - 0.38) * 0.35; // 뒤가 트인 쪽 · 밖에서는 해를 등진 쪽
        for (const w of withs) { const wx = w.x - q[0], wz = w.z - q[2], wl = Math.hypot(wx, wz), a = wrap(Math.atan2(wx, wz) - Math.atan2(dx, dz)); if (wl < 1.1) { s -= 3; continue; } if (wl < l * Math.cos(el) && Math.abs(Math.sin(a)) * wl < 0.75) { s -= 2.6; continue; } if (w.k && Math.abs(a) < 0.5 && !sight.hit(q[0], q[1], q[2], w.x, w.y + 1.35, w.z)) s += ((wl < l * 0.8 ? 0.5 : 1.4) - Math.abs(a) * 0.8) * w.k; } // 술래가 앞을 가리지 않고 같이 보이게
        all.push({ az, el, d, s, q });
      }
    };
    let best = null; const see = () => {
      all.sort((a, b) => b.s - a.s); let n = 0;
      for (const c of all) {
        if (best && c.s <= best.score) break; if (++n > 90) break; if (!airy(c.q[0], c.q[1], c.q[2])) continue; c.s -= hid(c.q) * 1.1; if (best && c.s <= best.score) continue;
        const ok = (a, d) => { const q = fits(a, c.el, d); return q && airy(q[0], q[1], q[2]) && hid(q) <= (bush ? 0 : 1); }; let turn = 0; // 도는 동안에도 내내 보이는지
        for (const t of [0.24, -0.24, 0.12, -0.12]) { const g = Math.sign(t), m = Math.abs(t); if ([-1, -0.7, -0.4, 0.4, 0.7, 1].every((u) => ok(c.az + g * m * u, c.d))) { turn = t; break; } } if (!turn) c.s -= 0.6; if (best && c.s <= best.score) continue;
        best = { az: c.az, el: c.el, d: c.d, turn, wide: [-1, -0.6].every((u) => ok(c.az + turn * u, c.d * 1.14)) && ok(c.az - turn, c.d * 1.07), near: 0.1, fov: out ? 48 : 54, score: c.s };
      }
    };
    look([0.3, 0.14, 0.52, 0.8], bush ? [6.2, 5.4, 7] : [4, 4.8, 3.3, 5.8], 0); see(); if (!best || best.score < -2) { look([0.3, 0.6, 0.95, 1.25], [2.6, 2.1], -1.2); see(); }
    if (!best) best = { az: 0.4, el: 0.95, d: 3.8, turn: 0.1, wide: false, near: 2.2, fov: 54, cut: true, score: -99 }; // 도무지 자리가 없으면 벽을 잘라 내고 위에서 봄
    best.at = at; best.Y = Y; return best;
  }
  const indoor = (x, y, z) => R.cast(W, x, y + 1.7, z, 0, 1, 0, 9) < 8.9;

  // ---------- 다시 보기 ----------
  let run = null;
  function endRun(call) { const r = run; run = null; if (r) r.end(call); }
  // 그때 그 사람의 모습. L = [[t, x, y, z, yaw, as, rot, role, sit], …]
  function sample(L, t, o) {
    if (!L || !L.length || t < L[0][0] - 0.3) return null; let a = 0, b = L.length - 1; if (t >= L[b][0]) a = b; else { while (b - a > 1) { const m = (a + b) >> 1; if (L[m][0] <= t) a = m; else b = m; } }
    const p = L[a], q = L[Math.min(L.length - 1, a + 1)], far = Math.hypot(q[1] - p[1], q[3] - p[3]) > 3 || q === p; let k = far ? 0 : clamp((t - p[0]) / (q[0] - p[0] || 1), 0, 1); if (q[0] - p[0] > 0.6) k = clamp((t - q[0] + 0.25) / 0.25, 0, 1); // 한참 가만히 있던 것
    o.x = lerp(p[1], q[1], k); o.y = lerp(p[2], q[2], k); o.z = lerp(p[3], q[3], k); o.yaw = p[4] + wrap(q[4] - p[4]) * k; o.as = p[5]; o.rot = p[6]; o.role = p[7]; o.sit = p[8]; return TYPES[o.as] || o.as === -1 ? o : ((o.as = -1), o);
  }
  const tie = (t) => t.split(' · ').map((q) => q.replace(/ /g, '\u00a0')).join(' · '); // 줄이 바뀌면 가운뎃점에서만
  const long = (v) => (v < 60 ? v + '초' : Math.floor(v / 60) + '분' + (v % 60 ? ' ' + v % 60 + '초' : ''));
  const num = (...a) => a.every((v) => typeof v === 'number' && Number.isFinite(v));
  function replay(data, cb = {}) {
    last = { k: 'replay' }; endRun(false); let done = false, dog = 0;
    const caption = (t) => { try { if (cb.onCaption) cb.onCaption(t); } catch (e) { console.warn(e); } }, me = {
      step: null, sec: clamp((data && num(data.sec) ? data.sec : SEC) - TAIL, 3, 30),
      shot(id) { try { if (cb.onShot) cb.onShot(id); } catch (e) { console.warn(e); } },
      tell() { if (done) return; done = true; clearTimeout(dog); caption(null); try { if (cb.onDone) cb.onDone(); } catch (e) { console.warn(e); } }, // 다 보여 줌. 그림은 마지막 장면을 이어 감 (다음 지시가 올 때까지 멈춰 보이지 않게)
      end(call = true) { clearTimeout(dog); if (run === me) run = null; if (mode === 'replay') mode = null; if (call) me.tell(); else if (!done) { done = true; caption(null); } },
    };
    run = me; if (!ok) { setTimeout(() => me.end(), 0); return; }
    if (!opt.clock) dog = setTimeout(() => me.tell(), (me.sec + 1.6) * 1000); // 창이 가려져 그림이 멈춰도 제때 끝냄
    try { fresh(); if (mode) dissolve(FADE[1] * 2); direct(data || {}, me, caption); start('replay'); } catch (e) { die(e); }
  }
  function direct(d, me, caption) {
    const tracks = d.tracks || {}, ev = Array.isArray(d.ev) ? d.ev.filter((e) => e && num(e.t)) : [], hide = num(d.hide) ? d.hide : P.HIDE, names = new Map((d.players || []).filter(Boolean).map((p) => [String(p.id), p]));
    const props = (d.props || []).filter((p) => p && TYPES[p[0]] && num(p[1], p[2], p[3])).map((p, i) => ({ id: 'p' + i, type: p[0], x: p[1], y: p[2], z: p[3], rot: p[4] || 0 }));
    let end = num(d.len) ? d.len : 0; for (const id in tracks) { const L = tracks[id]; if (L && L.length) end = Math.max(end, L[L.length - 1][0]); }
    for (const id of new Set([...Object.keys(tracks), ...(d.spots || []).map((s) => String(s && s.id))])) if (!names.has(id) && id !== 'undefined') names.set(id, { id, name: '?', color: '#8a93a8' });
    hideAll(); zone = R.ZONES[d.zone] ? d.zone : 'all'; C.setZone(zone); I.cur = null; I.list = []; R.setProps(W, props); if (S) { S.set(props); if (S.group) S.group.visible = true; } shades.mesh.visible = true; people([...names.values()]);
    view = num(d.center) ? d.center : CENTER; lens();

    // 장면 짜기: 들킨 사람(들킨 차례) → 끝까지 안 들킨 사람
    const st = {}, list = (d.spots || []).filter((s) => s && cast.has(String(s.id)) && num(s.x, s.y, s.z)).map((s) => {
      const id = String(s.id), f = ev.filter((e) => e.k === 'found' && String(e.id) === id).pop(), by = s.by !== null && s.by !== undefined && names.has(String(s.by)) ? String(s.by) : null, live = !!s.alive, t = f ? f.t : live ? end : Math.min(end, hide + (num(s.t) ? s.t : 0));
      return { id, live, by, t, sec: Math.max(0, Math.round(num(s.t) ? s.t : t - hide)), as: TYPES[s.as] ? s.as : -1, x: s.x, y: s.y, z: s.z, place: s.place || R.placeOf(W, s.x, s.y, s.z) };
    });
    let shots = list.filter((s) => !s.live).sort((a, b) => a.t - b.t).concat(list.filter((s) => s.live).sort((a, b) => (b.as >= 0) - (a.as >= 0) || a.x - b.x));
    // 저마다 ONE[0]초는 보이게. 시간이 모자라면 일찍 들킨 사람부터, 모두 안 들켰으면 변신 안 한 사람부터 뺌 (옆의 결과 칸에는 다 나옴)
    let n, fin, unit, T = 0; for (;;) {
      n = shots.length; fin = Math.min(FIN[Math.min(n, FIN.length - 1)], me.sec * 0.45); const low = n && shots[0].live ? 1.2 : 1; // 가장 짧은 장면
      unit = Math.min(ONE[1] / (n === 1 ? low : 1), (me.sec - fin) / (shots.reduce((a, s) => a + (s.live ? 1.2 : 1), 0) || 1)); if (n < 2 || unit * low >= ONE[0]) break; if (shots[0].live) shots.pop(); else shots.shift();
    }
    for (const s of shots) { s.t0 = T; s.dur = unit * (s.live ? 1.2 : 1); s.pop = Math.min(s.dur * POP, Math.max(READ[0], s.dur - READ[1])); T += s.dur; }
    const total = T + fin, alive = list.filter((s) => s.live).length;
    const found = card('찾았다!', '', 'say'), hi = card('메롱~', '', 'say'), phew = card('코앞이었는데!', '', 'say'); scene.add(found, hi, phew); const quit = me.end; me.end = (c) => { me.end = quit; found.userData.free(); hi.userData.free(); phew.userData.free(); if (S) S.glow(null); quit(c); };

    let t0 = null, cur = -1, popped = false; const o = {}, w1 = {}, fx = { x: 0, y: 0, z: 0 };
    function cutTo(i) {
      if (cur >= 0) dissolve(FADE[1]); cur = i; popped = false; found.visible = hi.visible = phew.visible = FX.arrow.visible = false; if (S) S.glow(null); for (const c of cast.values()) { c.tag.visible = false; c.x = null; c.av.group.scale.setScalar(1); }
      if (i >= n) { G.fin = fin; group(order(), false, zone === 'dasan' ? -1 : zone === 'chungmu' ? 1 : shots.length && shots[n - 1].x < 0 ? -1 : 1); me.shot(null); caption(d.fin ? tie(d.fin) : null); if (list.some((s) => s.live || s.by)) { confetti(40, 1.2); say('found'); } return; }
      const s = shots[i], h = s.as >= 0 ? TYPES[s.as].h : (sample(tracks[s.id], s.t - 0.05, o) || {}).sit ? P.SIT_H : P.H, withs = [];
      if (!s.live && s.by) for (const back of [0.05, 0.7]) if (sample(tracks[s.by], s.t - back, w1) && Math.hypot(w1.x - s.x, w1.z - s.z) < 9 && Math.abs(w1.y - s.y) < 2) withs.push({ x: w1.x, y: w1.y, z: w1.z, k: 1 });
      for (const p of cast.values()) if (p.id !== s.id && p.id !== s.by && sample(tracks[p.id], s.t, w1) && w1.as < 0 && Math.hypot(w1.x - s.x, w1.z - s.z) < 7 && Math.abs(w1.y - s.y) < 2) withs.push({ x: w1.x, y: w1.y, z: w1.z, k: w1.role === 1 && s.live ? 0.5 : 0 });
      s.h = h; s.bush = R.bushAt(W, s.x, s.z, s.y); s.up = s.as >= 0 ? h : s.bush >= 0 ? 2.15 : h + 0.15; s.cam = pickCam(s.x, s.y, s.z, h, s.bush, withs); fx.x = fx.y = fx.z = 0; camera.near = s.cam.near; caption(s.place); st.last = s;
    }
    // 끝까지 안 들킨 사람에게 술래가 가장 가까이 왔을 때의 거리 (숨은 자리에 있는 동안)
    function closest(s) { const L = tracks[s.id], a = {}, b = {}; if (!L || !L.length) return 99; let m = 99; for (let t = Math.max(hide, L[0][0]); t <= end; t += 0.25) { if (!sample(L, t, a) || Math.hypot(a.x - s.x, a.z - s.z) > 0.8) continue; for (const id in tracks) if (id !== s.id && sample(tracks[id], t, b) && b.role === 1 && Math.abs(b.y - a.y) < 1.5) m = Math.min(m, Math.hypot(b.x - a.x, b.z - a.z)); } return m; }
    // 마지막 장면의 차례: 안 들킨 사람(다 들켰으면 술래)이 가운데
    function order() { const hid = new Set(list.map((s) => s.id)), up = new Set(list.filter((s) => s.live).map((s) => s.id)), rk = (c) => (up.has(c.id) ? 0 : !hid.has(c.id) ? (alive ? 2 : 0) : alive ? 1 : 2); return [...cast.values()].map((c) => Object.assign(c, { fun: rk(c) === 0 ? 'cheer' : !hid.has(c.id) || alive ? 'run' : 'stun', seek: !hid.has(c.id) })).sort((a, b) => rk(a) - rk(b)); }
    st.shots = shots; me.info = st;

    me.step = (now, dt) => {
      if (t0 === null) t0 = now; const T1 = (now - t0) / 1000; if (T1 >= total) me.tell(); if (T1 > total + 20) { last = null; idle({ zone }); return; }
      let i = 0; while (i < n && T1 >= shots[i].t0 + shots[i].dur) i++; if (i !== cur) cutTo(i); st.i = i; shades.begin();
      if (i >= n) { sweep(T1 - T, now, dt); FX.tick(dt); shades.end(); return; }
      const s = shots[i], u = T1 - s.t0, k = u - s.pop, t = s.live ? s.t : Math.min(s.t - 0.02, s.t + k), hero = cast.get(s.id); st.k = k;
      // 카메라: 살짝 돌면서 다가가다가, 나타나는 순간 확 당김
      const c = s.cam, e = u / s.dur, q = c.at(c.az + c.turn * (e * 2 - 1), c.el, c.wide ? c.d * lerp(1.14, 1, ease(e * 1.4)) : c.d), punch = k > 0 ? spring(k / 0.5) : 0; camera.position.set(q[0], q[1], q[2]); setFov(c.fov * (1 - 0.05 * punch));
      const hd = Math.hypot(q[0] - s.x - fx.x, q[2] - s.z - fx.z), z1 = Math.max(0.5, c.d / 6), cy = q[1] - s.y - fx.y, ly = lerp(Math.max(Math.min(1, s.h * 0.55 + 0.25), under(s.up + 0.38 + 0.75 * z1, hd, cy, 0.17, c.fov)), Math.max(1, under(2.22, hd, cy, 0.26, c.fov * 0.95)), ease(k / 0.25)); // 화살표와 이름표가 위 제목에 안 닿게
      aimAt(s.x + fx.x, s.y + fx.y + ly, s.z + fx.z);
      // 다른 사람들은 그때 있던 자리에
      for (const p of cast.values()) {
        if (p === hero) continue; const f = sample(tracks[p.id], t, o), near = f && Math.hypot(f.x - s.x, f.z - s.z) < 30 && Math.hypot(f.x - camera.position.x, f.z - camera.position.z) > 0.9; if (!near) { p.av.group.visible = false; if (S) S.drop('u' + p.id); p.x = null; continue; }
        if (f.as >= 0 && S) { p.av.group.visible = false; p.x = null; S.move('u' + p.id, f.as, f.x, f.y, f.z, f.rot, 1); continue; } if (S) S.drop('u' + p.id);
        const win = p.id === s.by && k > 0; stand(p, f.x, f.y, f.z, f.yaw, win && k > 0.35 ? 'cheer' : f.role === 2 ? 'turn' : f.role === 3 ? 'stun' : f.sit ? 'sit' : 'run', f.role === 1 || f.role === 3, dt);
      }
      // 주인공
      const f = s.live || k > 0 ? null : sample(tracks[s.id], t, o), hx = f ? f.x : s.x, hy = f ? f.y : s.y, hz = f ? f.z : s.z, far = Math.hypot(hx - s.x, hz - s.z), g = k > 0 && s.bush >= 0 ? leap(s) : null, e6 = Math.min(1, dt * 6); // 움직이면 조금 따라가고, 덤불에서 뛰어나오면 그 자리를 봄
      fx.x += ((g ? g[0] - s.x : far < 6 ? (hx - s.x) * 0.5 : 0) - fx.x) * e6; fx.z += ((g ? g[1] - s.z : far < 6 ? (hz - s.z) * 0.5 : 0) - fx.z) * e6; fx.y += ((far < 6 ? hy - s.y : 0) - fx.y) * e6;
      if (k > 0 && !popped) { popped = true; me.shot(s.id); if (s.as >= 0 || s.bush >= 0) FX.puff(s.x, s.y + 0.1, s.z, 0.5, hero.color); if (s.live) FX.confetti(s.x, s.y + 1.5, s.z); if (S) S.glow(null); caption(tie(`${s.place} · ${s.as >= 0 ? TYPES[s.as].name : s.bush >= 0 ? '덤불 속' : '변신 없이'} · ${s.live ? '끝까지 안 들킴!' : s.by ? `${long(s.sec)} 만에 ${cutName(names.get(s.by).name, 8)}에게 들킴` : '중간에 나갔어요'}`)); if (s.as >= 0) say('unmorph'); say(s.live ? 'found' : 'caught'); }
      const as = f ? f.as : s.as, pre = k <= 0;
      if (as >= 0 && S && (pre || k < 0.1)) S.move('u' + s.id, as, hx, hy, hz, f ? f.rot : rotOf(tracks[s.id], s.t), pre ? 1 : 1 - k / 0.1); else if (S) S.drop('u' + s.id);
      const tease = pre && u > s.pop * 0.4; if (S && as >= 0) S.glow(tease ? 'u' + s.id : null); const ah = as >= 0 ? TYPES[as].h : f && !f.sit ? P.H + 0.15 : s.up; FX.arrow.visible = tease; if (tease) { FX.arrow.position.set(hx, hy + ah + 0.18 + Math.abs(Math.sin(u * 7)) * 0.2, hz); FX.arrow.rotation.y = Math.atan2(camera.position.x - hx, camera.position.z - hz) + Math.sin(u * 3) * 0.3; FX.arrow.scale.setScalar(z1); }
      if (pre && as >= 0 && S) { hero.av.group.visible = false; hero.x = null; }
      else {
        let x = hx, z = hz; if (g) { x = lerp(hx, g[0], ease(k / 0.3)); z = lerp(hz, g[1], ease(k / 0.3)); } // 덤불에서는 카메라 쪽으로 뛰어나옴
        const back = pre && f ? f.yaw : pre ? yawOf(tracks[s.id], s.t) : faceCam(x, z); hero.face = pre ? back : hero.face === undefined ? back : hero.face + wrap(back - hero.face) * Math.min(1, dt * 14);
        stand(hero, x, hy, z, hero.face, pre ? (f ? f.sit : s.h < 1.2) ? 'sit' : 'run' : s.live ? 'cheer' : s.by ? 'turn' : 'run', false, dt, k > 0 && s.as >= 0 ? spring((k + 0.02) / 0.42) : 1);
        if (k > 0) { hero.tag.userData.at(x, hy + 2.02 + (s.live ? 0.12 : 0.2), z, 0.088, spring((k - 0.06) / 0.4)); }
      }
      const who = s.by && !s.live ? cast.get(s.by) : null; if (who && who.av.group.visible && k > 0 && s.dur > 1 && s.bub === undefined) s.bub = bubble(who, s, 0.085 * found.userData.as, 0.088 * hero.tag.userData.as);
      if (who && who.av.group.visible && k > 0 && s.bub) found.userData.at(s.bub[0], who.y + 2.0, s.bub[1], 0.085, k < 1.1 ? spring(k / 0.3) : 0); else found.visible = false;
      if (s.live && k > 0.45 && s.dur > 1.6) { if (s.close === undefined) s.close = closest(s); const g = Math.atan2(camera.position.x - hero.x, camera.position.z - hero.z), side = s.x1 || (s.x1 = sight.hit(hero.x, hero.y + 1.4, hero.z, hero.x + Math.cos(g) * 1.6, hero.y + 1.4, hero.z - Math.sin(g) * 1.6) ? -1 : 1); (s.close < 1.9 ? phew : hi).userData.at(hero.x + Math.cos(g) * side * 1.02, hero.y + 1.5, hero.z - Math.sin(g) * side * 1.02, 0.075, spring((k - 0.45) / 0.3)); } // 머리 옆에
      FX.tick(dt); shades.end();
    };
  }
  // 높이 y인 것이 화면 위에서 at(0~1)만큼 내려온 곳에 보이려면 카메라가 볼 높이. d: 카메라까지 가로 거리, cy: 카메라 높이
  const under = (y, d, cy, at, fov) => cy + d * Math.tan(Math.atan2(y - cy, d) - Math.atan((1 - 2 * at) * Math.tan(fov * Math.PI / 360)));
  const rotOf = (L, t) => { const o = {}; return sample(L, t - 0.05, o) ? o.rot : 0; }, yawOf = (L, t) => { const o = {}; return sample(L, t, o) ? o.yaw : 0; };
  // 술래 말풍선을 띄울 자리 [x, z]: 술래가 안 가리고 화면 왼쪽(결과 칸 밖)에 있을 때만. 이름표와 겹치면 옆으로 조금 비키고, 많이 비켜야 하면 안 띄움(null)
  const _p = [0, 0]; function spot(x, y, z) { const v = B3 || (B3 = new THREE.Vector3()); v.set(x, y, z).project(camera); _p[0] = (v.x + 1) / 2; _p[1] = v.z; return _p; }
  let B3 = null; function bubble(w, s, say, tag) { // say · tag: 말풍선 · 이름표의 너비 (화면 높이의 몇 배)
    camera.updateMatrixWorld(); const c = camera.position; if (sight.hit(c.x, c.y, c.z, w.x, w.y + 1.45, w.z) || Math.hypot(w.x - c.x, w.z - c.z) < 1.6) return null; let [a, z] = spot(w.x, w.y + 1.9, w.z); const b = spot(s.x, s.y + 1.9, s.z)[0], asp = W0 / H0, half = say / asp / 2, need = half + tag / asp / 2 + 0.006, d = Math.hypot(w.x - c.x, w.z - c.z), m = 2 * d * Math.tan(camera.fov * Math.PI / 360) * asp; // m: 화면 너비만큼이 그 거리에서 몇 m인지
    const go = Math.abs(a - b) < need ? (a < b ? b - need : b + need) - a : 0; a += go; if (z >= 1 || a - half < 0.01 || a + half > (view ? 0.68 : 0.99) || Math.abs(go * m) > 0.8) return null; const e = camera.matrixWorld.elements, l = Math.hypot(e[0], e[2]) || 1; return [w.x + e[0] / l * go * m, w.z + e[2] / l * go * m]; }
  // 덤불 밖으로 뛰어나올 자리 (카메라 쪽부터)
  function leap(s) { if (s.out) return s.out; const b = map.bushes[s.bush], a0 = Math.atan2(camera.position.x - b.x, camera.position.z - b.z); for (const a of [0, 0.4, -0.4, 0.9, -0.9]) { const x = b.x + Math.sin(a0 + a) * (b.r + 0.55), z = b.z + Math.cos(a0 + a) * (b.r + 0.55); if (!R.bodyHit(W, x, z, s.y, 0.35) && R.clear(W, s.x, s.y + 1, s.z, x, s.y + 1, z)) return (s.out = [x, z]); } return (s.out = [s.x, s.z]); }

  // ---------- 다 같이 ----------
  const G = { list: [], pod: false, t0: 0, side: 1, z: 2.5 };
  // 로비의 큰 계단 앞에 가운데부터 좌우로 늘어섬. side: 1 충무관 · -1 다산관, pod: 1 · 2 · 3등은 시상대에
  function group(list, pod, side) {
    if (S) S.set([]); G.list = []; G.pod = pod; G.t0 = clock(); G.side = side; camera.near = 0.1; const n = list.length, row = n > 8 ? Math.ceil(n / 2) : n, gap = G.gap = Math.min(1.25, 6.5 / Math.max(1, row - 1)), cx = side * 24; BACK[0][2] = G.z + clamp(3.4 + row * 0.36, 4.3, 6.2) + (n > row && !pod ? 1 : 0); // 적으면 더 가까이서
    list.forEach((c, i) => { const r = Math.floor(i / row), m = r ? n - row : row, j = i % row, x = (j % 2 ? -1 : 1) * Math.ceil(j / 2) * gap + (m % 2 ? 0 : gap / 2); G.list.push({ c, x: cx + x, y: 0, z: G.z - 0.15 * Math.abs(x) + r * 1.15, i, up: (r ? -2.36 : 0) + (n > 5 && Math.ceil(j / 2) % 2 ? (r ? -0.27 : 0.32) : 0), sit: r > 0 }); /* 앞줄은 앉아서 (단체 사진처럼) · 이름은 발밑에 */ });
    FX.podium.visible = pod; for (const m of FX.podium.children) m.visible = false;
    if (pod) G.list.forEach((g, i) => {
      // 높이와 색은 자리가 아니라 등수대로 (공동 1등은 모두 금). 바닥에 선 사람들은 좁게 서므로 이름표를 엇갈리게
      const m = g.c.rank <= 3 && FX.podium.children[i], q = i - 3, k = Math.floor(q / 2); g.x = cx + (i < 3 ? [0, -1.5, 1.5][i] : (q % 2 ? -1 : 1) * (2.95 + k * 0.95)); g.z = G.z + (i < 3 ? 0.5 : 0.1 - k * 0.1); g.up = k > 0 ? 0.38 * (k % 2) : 0;
      if (m) { g.y = [0.8, 0.55, 0.35][g.c.rank - 1]; m.visible = true; m.material = FX.medal[g.c.rank - 1]; m.position.set(g.x, 0, g.z); m.scale.y = g.y; }
    });
    for (const c of cast.values()) if (!list.includes(c)) { c.av.group.visible = false; c.tag.visible = false; }
  }
  function pose(now, dt) { const t = (now - G.t0) / 1000, far = Math.abs(camera.position.z - G.z), show = 1 - ease((far - 11) / 4); for (const g of G.list) { const k = t * 2.6 - g.i * 0.13; stand(g.c, g.x, g.y, g.z, lerp(faceCam(g.x, g.z), 0, 0.35), g.sit && !G.pod ? 'sit' : k > 0.4 ? g.c.fun || 'cheer' : 'run', g.c.seek, dt, spring(k)); g.c.tag.userData.at(g.x, g.y + 2.02 + (g.sit && !G.pod ? 0 : 0.16) + g.up, g.z, G.list.length > (G.pod ? 3 : 5) ? 0.046 : 0.06, k > 0.5 ? spring(k - 0.5) * show : 0, G.gap * 1.8); } }
  // 로비에서 문을 지나 다리 위로 물러나며 건물이 다 보이게
  const BACK = [[24, 1.9, 8.7], [24, 1.95, 10.8], [24, 2.6, 16], [24, 5.2, 22], [24, 8.6, 28]], EYE = [[24, 1.4, 2.5], [24, 1.5, 2.5], [24, 2.2, 2.5], [24, 3.6, 2], [24, 4.4, 0]];
  function sweep(sec, now, dt) { const u = sec < 0.55 * G.fin ? 0.09 * sec / (0.55 * G.fin) : 0.09 + 0.91 * Math.pow(clamp((sec / G.fin - 0.55) / 0.5, 0, 1), 1.6), p = along(BACK, u, A); camera.position.set(G.side * p[0], p[1] + 0, p[2]); const l = along(EYE, u, B); setFov(lerp(58, 50, u)); aimAt(G.side * l[0], l[1], l[2]); if (u >= 1) camera.position.y += 0.35 * (sec - G.fin * 1.05); pose(now, dt); }
  function confetti(n, w) { FX.confetti(G.side * 24 - 2.2, 2.3, G.z + 0.6, n, w); FX.confetti(G.side * 24 + 2.2, 2.3, G.z + 0.6, n, w); }
  function party(now, dt) { const t = (now - G.t0) / 1000, [d, y] = POD[clamp(G.list.length, 1, POD.length) - 1], a = Math.sin(t * 0.22) * 1.6 / d; camera.position.set(G.side * 24 + Math.sin(a) * d, 1.95 + Math.sin(t * 0.31) * 0.3, G.z + Math.cos(a) * d); setFov(58); aimAt(G.side * 24, y, G.z); shades.begin(); pose(now, dt); if (t > (G.fx || 0)) { G.fx = t + 2.4; confetti(26, 1); } FX.tick(dt); shades.end(); }
  function podium(rows) {
    last = { k: 'podium', a: rows }; endRun(false); if (relite() || !ok) return;
    try {
      const L = (Array.isArray(rows) ? rows : []).filter((r) => r && r.id !== undefined).slice().sort((a, b) => (a.rank || 99) - (b.rank || 99) || (b.score || 0) - (a.score || 0)).slice(0, 12).map((r) => { const c = folk.get(String(r.id)) || {}; return { id: r.id, rank: r.rank || 99, name: r.name || c.name, color: r.color || c.color }; });
      fresh(); if (mode) dissolve(FADE[0]); hideAll(); zone = 'all'; C.setZone('all'); I.cur = null; I.list = []; view = null; lens(); people(L); for (const r of L) Object.assign(cast.get(String(r.id)), { fun: 'cheer', seek: false, rank: r.rank }); shades.mesh.visible = true; group([...cast.values()], true, 1); G.fx = 0; start('podium');
    } catch (e) { die(e); }
  }

  function stop() { last = null; endRun(false); mode = null; cancelAnimationFrame(raf); raf = 0; if (doomed) { clearTimeout(doomed); doomed = null; tries--; } relite(); }
  const api = {
    prepare: (l, f) => { tries = 0; return prepare(l, f); }, idle, replay, podium, stop,
    resize() { try { size(); } catch (e) { die(e); } },
    setLite(b) { later = null; if (!!b === lite) return; if (run) later = !!b; else rebuild(!!b); },
    get ok() { return ok && !!mode; }, // 지금 무언가 보여 주고 있는지 (다시 짓는 중이거나, 지었지만 아직 시킨 일이 없으면 아님)
    get debug() { return { renderer, scene, camera, C, S, W, cast, run, mode, I, G, quality, cv, ghost, sight, pickCam, die, paint, frame }; },
  };
  return api;
}
