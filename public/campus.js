// 민사고 캠퍼스 한 채를 장면(scene)에 짓는 곳: 하늘 · 안개 · 빛 · 땅 · 건물 둘 · 쉼터, 그리고 구역 경계(깃발 줄). 폰(play.js)과 큰 화면(stage.js)이 같이 씀.
// 보이는 모양은 kmladeco.js · kmlakit.js · kmlachung.js · kmladasan.js가 정하고(페인트볼에서 그대로 가져옴), 여기는 짓는 순서 · 미리 올리기 · 치우기만 함.
//
//  const C = makeCampus({ renderer, scene, camera, map, lite, zone })   그림판(WebGL)이 없으면 바로 오류를 던짐 (반쯤 짓다 멈추지 않게)
//  C.steps()     조금씩 짓기(function*). yield = 쉬어도 되는 곳, yield 숫자 = 그만큼(ms) 기다리기. 한 번에 다 돌려도 됨. 중간에 다시 부르면 남은 것부터 이어서 지음
//  C.warm(objs)  셰이더 · 무늬 · 모양을 그래픽 카드에 미리 올림(function*). 하는 동안 화면이 지워지니 3D 화면을 가려 둘 것. 장면에 있는 것(숨긴 것도)은 다 하고, objs = 아직 장면에 안 넣은, 게임 중에 처음 나올 것들
//  C.tick(dt)    매 화면. C.indoor = 카메라가 실내인지 (소리 울림)
//  C.setZone(z)  'dasan' → x = 7.8, 'chungmu' → x = -7.8에 깃발 줄 · 'all' → 없음
//  C.dispose()   모두 치움. 짓는 중이어도 됨. 그 뒤에 다시 만들 수 있음 (꾸미는 파일들이 하나뿐이라, 한 번에 한 채만)
import * as THREE from './vendor/three.module.min.js';
import * as Deco from './kmladeco.js';
import { seededG } from './kmlakit.js';

// 맑은 봄 아침 (sunPos를 바꾸면 kmlakit.js의 해 방향도 같이)
const SKY = '#dbe9f3', FOG = [95, 330], HEMI = ['#f3f8ff', '#c4b79c', 2.0], SUN = ['#fff0d8', 2.5], SUN_POS = [6, 22, 15], FAR = 260;
const EDGE = 7.8;    // 구역 경계의 |x| (rules.js의 ZONES와 같게)
const WARM = 31;     // 미리 그릴 것만 고르는 층(layers) 번호
const SEED = -6 / 7919; // kmlakit의 난수를 처음 켰을 때(7)로 → 몇 번을 다시 지어도, 어느 기기에서도 똑같은 모양

let alive = null; // 지금 지어 둔 캠퍼스

export function makeCampus({ renderer, scene, camera, map, lite = false, zone = 'all' }) {
  const gl = renderer && renderer.getContext && renderer.getContext();
  if (!gl || typeof gl.texImage3D !== 'function') throw new Error('캠퍼스: WebGL2 그림판이 없어요');
  if (gl.isContextLost()) throw new Error('캠퍼스: WebGL 그림판이 끊겨 있어요');
  if (!map || !map.boxes || !map.deco) throw new Error('캠퍼스: 맵(map.json)이 없어요');
  if (alive) alive.dispose();

  const world = new THREE.Group(), hemi = new THREE.HemisphereLight(HEMI[0], HEMI[1], HEMI[2]), sun = new THREE.DirectionalLight(SUN[0], SUN[1]);
  sun.position.set(...SUN_POS);
  const sky = new THREE.Color(SKY), fog = new THREE.Fog(SKY, FOG[0], FOG[1]);
  let it = null, dead = false, fence = null;

  function* build() {
    scene.background = sky; scene.fog = fog; scene.add(hemi, sun, world);
    if (camera && camera.far < FAR) { camera.far = FAR; camera.updateProjectionMatrix(); } // 하늘과 먼 산까지
    yield* Deco.preload(lite);
    Deco.begin({ lite, map }); yield;
    world.add(ground(map)); yield;
    for (const b of map.boxes) { Deco.box(b); yield; }
    for (const b of map.bushes) Deco.bushFlowers(world, b);
    yield* Deco.build(world, map);
    fence = makeFence(map); world.add(fence.group); C.setZone(C.zone);
    world.traverse((o) => { if (o.isMesh) { o.matrixAutoUpdate = false; o.updateMatrix(); } }); // 움직이지 않음 → 매 화면 자리 계산을 건너뜀
    world.updateMatrixWorld(true);
  }

  const C = {
    ready: false, indoor: false, lite: !!lite, zone,
    *steps() {
      if (!it) it = seededG(SEED, build());
      while (!dead && !C.ready) {
        let r; try { r = it.next(); } catch (e) { C.dispose(); throw e; } // 짓다 잘못되면 반쪽을 남기지 않고 모두 치움
        if (r.done) C.ready = true; else yield r.value;
      }
    },
    *warm(objs = []) {
      yield* C.steps();
      if (dead) return;
      const all = new Set(), seen = new Set(), tex = new Set(), live = () => { if (gl.isContextLost()) throw new Error('캠퍼스: 준비하는 중에 WebGL 그림판이 끊겼어요'); return !dead; };
      for (const top of [scene, ...objs]) if (top) top.traverse((o) => { if (o.isMesh || o.isLine || o.isPoints || o.isSprite) all.add(o); }); // (장면에 이미 넣어 둔 물건 · 사람도)
      scene.traverse((o) => { if (o.isLight) o.layers.enable(WARM); }); // 빛이 같아야 같은 셰이더가 됨
      const list = [...all].sort((a, b) => a.renderOrder - b.renderOrder); // 그리는 차례대로 (맨 먼저 그림자를 찍어 두는 것이 있음)
      for (const o of list) for (const m of [].concat(o.material)) if (!seen.has(m)) { seen.add(m); if (!live()) return; renderer.compile(o, camera, scene); yield; }
      yield 200; // 셰이더는 그래픽 카드가 따로 만드니 잠깐 기다림
      for (let i = 0; i < 80 && !dead && Deco.pending(); i++) yield 100; // 아직 받는 중인 풍경 그림도
      for (const m of seen) for (const t of texturesOf(m)) if (!tex.has(t) && t.image && !t.isDepthTexture) { tex.add(t); if (!live()) return; renderer.initTexture(t); yield; } // 무늬는 한 장씩 따로 올려야 한 번에 길게 멈추지 않음
      for (const o of list) { if (!live()) return; drawTiny(o); yield; }
    },
    tick(dt) {
      if (!C.ready || dead) return;
      const p = camera.position; C.indoor = Deco.inside(p.x, p.z, p.y);
      Deco.tick(dt, camera);
      if (fence.group.visible) fence.time.value = (fence.time.value + dt) % 1000;
    },
    setZone(z) {
      C.zone = z; if (!fence) return;
      const s = z === 'dasan' ? 1 : z === 'chungmu' ? -1 : 0;
      fence.group.visible = !!s; if (s) { fence.group.position.x = s * EDGE; fence.group.updateMatrixWorld(true); }
    },
    dispose() {
      if (dead) return; dead = true; C.ready = C.indoor = false;
      if (it) it.return(); // 짓다 만 것도 난수를 제자리로 돌려놓고 끝냄
      world.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) for (const m of [].concat(o.material)) { for (const t of texturesOf(m)) t.dispose(); m.dispose(); } });
      Deco.end(); scene.remove(world, hemi, sun); sun.dispose(); world.clear();
      if (scene.background === sky) scene.background = null;
      if (scene.fog === fog) scene.fog = null;
      renderer.renderLists.dispose(); // 지난 화면의 '그릴 것 목록'이 치운 캠퍼스를 붙들고 있지 않게
      if (alive === C) alive = null;
    },
  };

  // 하나만 구석 2×2점에 그려 봄: 셰이더 만들기 · 그래픽 카드로 보내기가 여기서 끝남. 숨겨 둔 것 · 아직 0개인 것도 이번 한 장만 그림
  const eye = new THREE.PerspectiveCamera(60, 2, 0.05, FAR), view = new THREE.Vector4(), cut = new THREE.Vector4(); eye.layers.set(WARM);
  function drawTiny(o) {
    const undo = []; let top = o;
    for (let p = o; p && p !== scene; p = p.parent) { if (!p.visible) { p.visible = true; undo.push(() => { p.visible = false; }); } top = p; }
    if (!top.parent) { scene.add(top); undo.push(() => scene.remove(top)); }
    const { frustumCulled, count } = o; o.frustumCulled = false; o.layers.enable(WARM); if (o.isInstancedMesh && !count) o.count = 1;
    renderer.getViewport(view); renderer.getScissor(cut); const test = renderer.getScissorTest(), rt = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(null); renderer.setViewport(0, 0, 2, 2); renderer.setScissor(0, 0, 2, 2); renderer.setScissorTest(true);
      renderer.render(scene, eye);
    } finally {
      renderer.setScissorTest(test); renderer.setScissor(cut); renderer.setViewport(view); renderer.setRenderTarget(rt);
      o.frustumCulled = frustumCulled; o.layers.disable(WARM); if (o.isInstancedMesh) o.count = count;
      for (const f of undo) f();
    }
  }
  return (alive = C);
}

// 재질에 딸린 그림들 (map과, 직접 쓴 셰이더의 uniform)
function texturesOf(m) {
  const L = []; if (m.map) L.push(m.map);
  for (const k in m.uniforms) { const v = m.uniforms[k].value; if (v && v.isTexture) L.push(v); }
  return L;
}

// 마당 바닥 한 장 (그림은 kmladeco가 그림). userData.last: build가 이 표시를 보고 원본의 땅 재질로 바꾸고 맨 나중에 그림
function ground(map) {
  const S = 16, c = document.createElement('canvas'); c.width = map.w * S; c.height = map.d * S; // 1m = 16점
  Deco.paintGround(c.getContext('2d'), map, -map.w / 2, map.w / 2, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(map.w, map.d), new THREE.MeshLambertMaterial({ map: t })); m.material.userData.last = true;
  m.rotation.x = -Math.PI / 2; return m;
}

// ---------- 구역 경계 ----------
// 얇은 말뚝 사이로 늘어진 줄과 세모 깃발(1번) + 낮고 비치는 줄무늬 띠(1번) = 그리기 두 번. 좌우가 똑같은 맵이라 한 벌을 만들어 x만 옮김
function makeFence(map) {
  // 날개채 벽(|x| = 8)이 이미 막는 곳은 빼고, 트인 마당과 날개채 문 앞에만
  let open = [[-map.d / 2 + 0.06, map.d / 2 - 0.06]];
  for (const b of map.boxes) {
    if (b.x - b.sx / 2 > 8.05 || b.x + b.sx / 2 < EDGE || b.y0 > 0.5 || b.y0 + b.h < 0.8) continue;
    const a = b.z - b.sz / 2, c = b.z + b.sz / 2; open = open.flatMap(([p, q]) => (c <= p || a >= q ? [[p, q]] : [[p, a], [c, q]])).filter(([p, q]) => q - p > 0.5);
  }
  const pos = [], nor = [], col = [], sway = [], ix = [], hex = new THREE.Color();
  const put = (x, y, z, nx, ny, nz, w) => { pos.push(x, y, z); nor.push(nx, ny, nz); col.push(hex.r, hex.g, hex.b); sway.push(w); return pos.length / 3 - 1; };
  const tube = (P, r, n) => P.forEach(([y, z, R = r, w = 0], j) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, c = Math.cos(a), s = Math.sin(a), up = P[1][1] === P[0][1]; const v = up ? put(c * R, y, z + s * R, c, 0, s, 0) : put(c * R, y + s * R, z, c, s, 0, w); if (j) { const m = v - n, k = i === n - 1 ? 1 - n : 1; ix.push(m, m + k, v, v, m + k, v + k); } } });
  const TOP = 1.12, SAG = 0.13, CLOTH = ['#e2574a', '#f5bb3d', '#3fa58f', '#fbf5e6', '#4a78bd']; let n = 0;
  for (const [a, c] of open) {
    const bays = Math.max(1, Math.round((c - a) / 2.5)), L = (c - a) / bays;
    for (let i = 0; i <= bays; i++) { const z = a + i * L; hex.set('#b98d5e'); tube([[0, z, 0.034], [TOP, z, 0.03]], 0, 7); hex.set('#fbf5e6'); tube([[TOP, z, 0.05], [TOP + 0.05, z, 0.05], [TOP + 0.08, z, 0.001]], 0, 7); }
    const at = (z) => { const t = ((z - a) / L) % 1; return TOP - 0.03 - SAG * 4 * t * (1 - t); }, slack = (z) => { const t = ((z - a) / L) % 1; return 4 * t * (1 - t) * 0.35; };
    hex.set('#fdf9ee'); const rope = []; for (let i = 0; i <= bays * 8; i++) { const z = Math.min(c, a + i * L / 8); rope.push([i % 8 ? at(z) : TOP - 0.03, z, 0.011, i % 8 ? slack(z) : 0]); } tube(rope, 0, 4);
    const flags = Math.max(1, Math.floor(L / 0.31)), W = L / flags;
    for (let i = 0; i < bays; i++) for (let j = 0; j < flags; j++) { const m = a + i * L + (j + 0.5) * W, p = m - W * 0.4, q = m + W * 0.4; hex.set(CLOTH[n++ % 5]); ix.push(put(0, at(p), p, 1, 0, 0, slack(p)), put(0, at(q), q, 1, 0, 0, slack(q)), put(0, at(m) - 0.27, m, 1, 0, 0, 1)); }
  }
  const attr = (g, k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)), time = { value: 0 }, sun = new THREE.Vector3(...SUN_POS).normalize();
  const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'normal', nor, 3); attr(g, 'tint', col, 3); attr(g, 'sway', sway, 1); g.setIndex(ix); g.computeBoundingSphere();
  const flags = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: time, uSun: { value: sun } },
    vertexShader: `attribute vec3 tint; attribute float sway; uniform float uT; uniform vec3 uSun; varying vec3 vC;
void main() { float z = position.z, k = sin(uT * 2.1 + z * 1.3) * .6 + sin(uT * 3.7 + z * 4.1) * .4; vec3 p = position; p.x += k * sway * .075; p.y += abs(k) * sway * .012;
  vC = tint * (.74 + .3 * abs(dot(normal, uSun)) + .1 * k * sway); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.);\n#include <colorspace_fragment>\n}' }));
  // 띠: 빗금 줄무늬. 가까우면 또렷하고 멀면 옅게, 위로 갈수록 사라짐
  const H = 0.78, bp = [], bi = []; for (const [a, c] of open) { const v = bp.length / 3; bp.push(0, 0.02, a, 0, 0.02, c, 0, H, c, 0, H, a); bi.push(v, v + 1, v + 2, v, v + 2, v + 3); }
  const bg = new THREE.BufferGeometry(); attr(bg, 'position', bp, 3); bg.setIndex(bi); bg.computeBoundingSphere();
  const band = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { uT: time },
    vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT; varying vec3 vP;
void main() { float u = (vP.z + vP.y) * 1.6 + uT * .12, d = distance(cameraPosition, vP), f = abs(fract(u) - .5) * 2., e = fwidth(u) * 1.5 + .01, s = mix(smoothstep(.5 - e, .5 + e, f), .5, clamp(e - .4, 0., 1.)), h = 1. - vP.y / ${H.toFixed(2)};
  gl_FragColor = vec4(mix(vec3(1., .97, .88), vec3(1., .52, .08), s), h * (.35 + .65 * h) * mix(.16, .62, smoothstep(15., 2.5, d)));
  #include <colorspace_fragment>
}` }));
  band.renderOrder = 6; // 창유리(5)보다 나중
  const group = new THREE.Group(); group.visible = false; group.add(flags, band);
  return { group, time };
}
