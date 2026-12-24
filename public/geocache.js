// 둥근 다면체(나뭇잎 · 자갈 · 수풀)를 가볍게 만드는 곳. three.js의 다면체는 삼각형마다 꼭짓점을 따로 두고
// 만들 때마다 처음부터 다시 나누는데, 여기서는 겹치는 꼭짓점을 하나로 모은 틀을 한 번만 만들어 두고 크기만 바꿔 씀.
// 면이 각지게 보이는 재질(flatShading)은 면의 방향을 그릴 때 계산하므로 법선은 자리만 채움 → 부드러운 재질에는 쓰지 말 것.
import * as THREE from './vendor/three.module.min.js';

const templates = new Map();
function template(kind, detail) { // kind: 'i' 정이십면체, 'd' 정십이면체
  const key = kind + detail;
  let t = templates.get(key);
  if (t) return t;
  const p = (kind === 'i' ? new THREE.IcosahedronGeometry(1, detail) : new THREE.DodecahedronGeometry(1, detail)).attributes.position.array;
  const seen = new Map(), pos = [], index = [];
  for (let i = 0; i < p.length; i += 3) {
    const k = p[i].toFixed(5) + ',' + p[i + 1].toFixed(5) + ',' + p[i + 2].toFixed(5);
    let v = seen.get(k);
    if (v === undefined) { v = pos.length / 3; seen.set(k, v); pos.push(p[i], p[i + 1], p[i + 2]); }
    index.push(v);
  }
  t = {
    pos: new Float32Array(pos),
    normal: new THREE.BufferAttribute(new Float32Array(pos), 3),
    index: new THREE.BufferAttribute(new Uint16Array(index), 1)
  };
  templates.set(key, t);
  return t;
}
export function poly(kind, r, detail) {
  const t = template(kind, detail), g = new THREE.BufferGeometry(), pos = new Float32Array(t.pos);
  if (r !== 1) for (let i = 0; i < pos.length; i++) pos[i] *= r;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', t.normal);
  g.setIndex(t.index);
  return g;
}
