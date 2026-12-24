// 폰 화면: 1인칭으로 캠퍼스를 돌아다니며 숨고(앉기 · 덤불 · 물건으로 변신), 술래가 되면 수상한 것을 가운데에 두고 '찾았다!'.
// 내 움직임은 여기서 바로 계산하고(rules.js의 숫자 · 부딪힘) 자리를 서버에 알려 줌. 찾았는지 · 변신이 됐는지는 서버가 정해서 알려 줌. 다른 사람은 조금 전(0.05~0.1초) 자리를 부드럽게 이어서 그림.
// 서버와는 길이 둘: 자리처럼 새것이 오면 옛것은 쓸모없는 것은 빠른 길(허브의 PartyLink, 가끔 빠짐), 나머지는 확실한 길(웹소켓). 두 길 사이에는 순서가 뒤바뀔 수 있음
// ★ 술래 화면에 변신한 사람을 티 내지 않기: 이름표 · 소리 · 반짝임 · 조준점 · 부딪힘이 모두 진짜 물건과 같아야 함 (sideOf · drawOthers · aimList · onEvent의 '변신' 부분)
import * as THREE from './vendor/three.module.min.js';
import { makeCampus } from './campus.js';
import { makeProps } from './props.js';
import { makeCharacter, makeShadows, lookOf, STYLES } from './avatar.js';
import { makeSfx } from './sfx.js';
const R = globalThis.Rules, { P, TYPES, ROT, clamp, wrap } = R;

// ---------- 조작감 숫자 ----------
const LOOK = 0.0054, MOUSE = 0.0022, PITCH = 1.25; // 둘러보기: 폰(rad/px) · 마우스 · 위아래 한계
const STICK = 52;                                 // 스틱 최대 반경 (px)
const FOV = 64;                                   // 시야각
const EARLY = 220;                                // 다시 누를 수 있기 직전(ms)에 미리 누른 것도 받아 줌
const BACKOFF = 2.7, LIFT = 0.7, TILT = 0.3;      // 물건일 때 카메라: 뒤로 물러나는 거리 · 벽에 막혀 다가왔을 때 물건 위로 높아지고(m) 내려다보는 만큼(rad)
const FAR_AIM = 9;                                // 누른 곳에 손은 안 닿지만 물건이 있는지 보는 거리 (m): '조금 더 가까이'
const TAG_FAR = 32, TAG_PROP = 8;                 // 같은 편 이름표가 보이는 거리 (m): 사람 · 물건으로 변신한 사람 (멀리서도 보이면, 그 사람이 잡혀 술래가 됐을 때 숨은 자리를 다 앎)
const SLEEPY = 20000;                             // 이만큼(ms) 화면을 안 누르면 폰이 곧 잠들 수 있음 (자동 잠금은 짧으면 30초)
const HEAR = 13, HEAR_DRAG = 6;                   // 발소리 · 물건 끄는 소리가 들리는 거리 (m)
const NOISE_SHOW = 2600;                          // 재채기 방향을 보여 주는 시간 (ms)
// 다른 사람을 얼마나 과거로 그릴지(ms). 사람마다 '평소' 소식이 늦는 만큼만: 최근 72번 가운데 65%가 안 끊길 폭. 나머지는 마지막 속도로 잠깐 이어 그리고, 틀린 만큼은 FIX초에 걸쳐 맞춤
const LAG_MIN = 30, LAG_MAX = 110, AGES = 72, AGE_Q = 0.65, FIX = 0.1, AHEAD = 110;
const MAX_PIXELS = 1.4e6;                         // 한 번에 그리는 점 개수 상한
const SLICE = 9;                                  // 학교를 지을 때 한 번에 쓰는 시간 (ms). 그사이에도 화면을 누르고 볼 수 있게

const $ = (id) => document.getElementById(id);
const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 무시 */ } } };
let key = store.get('hide_key');
if (!key) { const cs = 'abcdefghijklmnopqrstuvwxyz0123456789'; key = ''; for (let i = 0; i < 24; i++) key += cs[Math.floor(Math.random() * cs.length)]; store.set('hide_key', key); }
const HUB = window.HUB || null, PC = !('ontouchstart' in window) && !!(window.matchMedia && matchMedia('(pointer: fine)').matches);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lerp = (a, b, k) => a + (b - a) * k, svg = (id) => `<svg class="ic"><use href="#i-${id}"/></svg>`;
const bat = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c < 0 || c > 11171 ? 0 : c % 28; }, ye = (w) => w + (bat(w) ? '이에요' : '예요'), ro = (w) => w + (bat(w) && bat(w) !== 8 ? '으로' : '로'); // 받침에 맞는 말끝
const sfx = (() => { try { return makeSfx(); } catch (e) { console.warn('소리를 못 켜요', e); const q = new Proxy({}, { get: (o, k) => (k === 'from' ? () => q : () => {}) }); return q; } })();

// ---------- 서버 ----------
let ws = null, retry = 0, retryT = 0, my = null, state = null, autoJoin = !!(HUB && HUB.name), heardAt = 0; // heardAt: 마지막으로 판 소식을 들은 때
let round = null, mode = 'lobby', T0 = 0, dur = 0, net = 50, spots = null, rows = null; // 이번 판(물건 · 구역) · 단계 · 단계가 시작한 서버 시각 · 길이(초) · 자리 보내는 간격
const people = new Map(), colors = new Map(), names = new Map(), colorOf = (id) => colors.get(id) || '#999999', nameOf = (id) => names.get(id) || '?';
const tag = (id) => `<b style="color:${colorOf(id)}">${esc(nameOf(id))}</b>`;
$('name').value = (HUB && HUB.name) || store.get('hide_name');
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function sendFast(m) { if (!ws || ws.readyState !== 1) return false; const s = JSON.stringify(m); return ws.fast ? ws.fast(s) : (ws.send(s), true); } // 못 보냈으면(길이 밀려 있으면) false
// 같은 폰에서 QR을 또 찍어 탭이 둘이면 서버가 앞의 것을 끊음(4001). 뒤에 숨은 탭까지 바로 다시 붙으면 둘이 1초마다 서로를 끊으니, 숨은 쪽은 다시 보일 때 이음
function whenSeen(f) { document.addEventListener('visibilitychange', function on() { if (document.hidden) return; document.removeEventListener('visibilitychange', on); f(); }); }
function connect() {
  clearTimeout(retryT); retryT = 0;
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; let c; try { c = window.PartyLink ? window.PartyLink.open(url) : new WebSocket(url); } catch { return; } ws = c;
  c.onopen = () => { retry = 0; heardAt = performance.now(); $('net').classList.remove('on'); if (HUB && HUB.token) send({ t: 'auth', hub: HUB.token }); send({ t: 'hello', key }); };
  c.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } onMsg(m); };
  c.onclose = (ev) => { if (c !== ws) return; $('net').classList.add('on'); clock.reset(); resetInput(); if (ev && ev.code === 4001 && document.hidden) return whenSeen(connect); retry = Math.min(retry + 1, 6); clearTimeout(retryT); retryT = setTimeout(connect, 400 * retry); };
  c.onerror = () => { try { c.close(); } catch { /* 무시 */ } };
}
function reconnect() { const c = ws; ws = null; if (c) { c.onclose = c.onmessage = c.onerror = null; try { c.close(); } catch { /* 무시 */ } } $('net').classList.add('on'); clock.reset(); connect(); } // (폰이 잠들었다 깨면 연결이 끊긴 줄 모르고 있을 때가 있음 → 버리고 새로)
const ERR = { full: '자리가 다 찼어요 (최대 8명)', bad_name: '닉네임을 적어 주세요', acct_in_use: '이 계정은 다른 폰에서 이미 참가 중이에요' };
function onMsg(m) {
  if (m.t === 'f') return onFrame(m);
  if (m.t === 'ev') return onEvent(m);
  if (m.t === 'me') return onMe(m);
  if (m.t === 'round') return onRound(m);
  if (m.t === 'mode') return onMode(m);
  if (m.t === 'state') return onState(m);
  if (m.t === 'you') {
    if (m.id == null) { // 아직 참가 전 (또는 빠짐)
      my = null; me.on = false; show('join');
      if (m.full) $('msg').textContent = ERR.full; else if (autoJoin && $('name').value.trim()) { autoJoin = false; join(); } // 허브에서 닉네임을 갖고 넘어왔으면 바로 참가
      return;
    }
    if (my && my.id !== m.id && others.has(m.id)) dropOther(m.id);
    my = m; document.documentElement.style.setProperty('--me', m.color); show('game'); layout(); paintHand(m.color); if (ready) makeSelf(); return;
  }
  if (m.t === 'error') { $('msg').textContent = ERR[m.code] || '참가하지 못했어요'; show('join'); }
}
function join() {
  const n = $('name').value.trim(); if (!n) { $('msg').textContent = ERR.bad_name; return; }
  $('msg').textContent = ''; store.set('hide_name', n); if (HUB && HUB.setName) HUB.setName(n);
  sfx.unlock(); keepAwake(); if (!ws || ws.readyState !== 1) { autoJoin = true; return; } // (아직 연결 전이면 연결되는 대로 참가)
  send({ t: 'join', key, name: n });
}
$('go').onclick = () => { fullOnce(); join(); };
$('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
function show(w) { $('join').classList.toggle('on', w === 'join'); $('game').classList.toggle('on', w === 'game'); if (w === 'join') { letSleep(); $('menu').classList.remove('on'); if (document.pointerLockElement) document.exitPointerLock(); } else if (document.activeElement === $('name')) $('name').blur(); }
// 화면이 꺼지지 않게. wakeLock은 https에만 있는데 폰은 http로 들어오므로, 없으면 아무것도 안 보이고 안 들리는 작은 동영상을 틀어 둠: 재생하는 동안은 폰이 화면을 안 끔
// 아이폰은 소리 줄도 있고 되풀이(loop)가 아닌 영상만 쳐 줌 → 끝나기 전에 앞으로 되감음. 재생은 화면을 누른 순간에만 허락되므로 누를 때마다 확인함
const FILM = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAXFbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAD6AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAApd0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAD6AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAA+gAAAAAAABAAAAAAIPbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAABAABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABum1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAXpzdGJsAAAAunN0c2QAAAAAAAAAAQAAAKphdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABDExhdmMgbGlieDI2NAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAAMGF2Y0MBQsAe/+EAF2dCwB6mEXsBEAAAAwAQAAADAEDxYuEYAQAGaMhCDyyAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAAANoAAADaAAAAGHN0dHMAAAAAAAAAAQAAAAgAACAAAAAAIHN0c3MAAAAAAAAABAAAAAEAAAADAAAABQAAAAcAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAEAAAABAAAANHN0c3oAAAAAAAAAAAAAAAgAAAAPAAAACgAAABIAAAAKAAAAEgAAAAoAAAASAAAACgAAADBzdGNvAAAAAAAAAAgAAAX5AAAGKAAABlIAAAaEAAAGrgAABuAAAAcGAAAHOAAAAn10cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAACAAAAAAAAD6AAAAAAAAAAAAAAAAEBAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAA+gAAAEAAABAAAAAAH1bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAA+gAAA/gBVxAAAAAAALWhkbHIAAAAAAAAAAHNvdW4AAAAAAAAAAAAAAABTb3VuZEhhbmRsZXIAAAABoG1pbmYAAAAQc21oZAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABZHN0YmwAAAB+c3RzZAAAAAAAAAABAAAAbm1wNGEAAAAAAAAAAQAAAAAAAAAAAAEAEAAAAAA+gAAAAAAANmVzZHMAAAAAA4CAgCUAAgAEgICAF0AVAAAAAAAfQAAAAfcFgICABRQIVuUABoCAgAECAAAAFGJ0cnQAAAAAAAAfQAAAAfcAAAAgc3R0cwAAAAAAAAACAAAAPwAABAAAAAABAAACAAAAAEBzdHNjAAAAAAAAAAQAAAABAAAAAQAAAAEAAAACAAAACAAAAAEAAAAHAAAABwAAAAEAAAAIAAAACAAAAAEAAAAUc3RzegAAAAAAAAAEAAAAQAAAADRzdGNvAAAAAAAAAAkAAAX1AAAGCAAABjIAAAZkAAAGjgAABsAAAAbqAAAHGAAAB0IAAAAac2dwZAEAAAByb2xsAAAAAgAAAAH//wAAABxzYmdwAAAAAHJvbGwAAAABAAAAQAAAAAEAAAA9dWR0YQAAADVtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAAAhpbHN0AAAACGZyZWUAAAF1bWRhdAEYIAcAAAALZYiCAp5MUAAf38ABGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwAAAAZBmhwFPUABGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwAAAA5liIEAt///4eigACnv8AEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHAAAABkGaHAU9QAEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHAAAADmWIggLf//+HooAAp7/AARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcAAAAGQZocBT1AARggBwEYIAcBGCAHARggBwEYIAcBGCAHARggBwAAAA5liIEAt///4eigACnv8AEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAHAAAABkGaHAS9QAEYIAcBGCAHARggBwEYIAcBGCAHARggBwEYIAcBGCAH'; // 4초 (5초가 넘으면 안드로이드가 음악처럼 여겨 알림을 띄우고 다른 앱의 음악을 끔)
let lock = null, film = null, touchAt = performance.now(), stayUp = false, dozed = false; // lock: 화면 잠금 막기(요청 중이면 true) · stayUp: 게임 중이라 켜 둘지 · touchAt: 마지막으로 누른 때 · dozed: 그래도 잠든 적이 있는 폰
function keepAwake() {
  stayUp = true; if (document.hidden || lock) return; if (!navigator.wakeLock) return playFilm();
  lock = true; navigator.wakeLock.request('screen').then((l) => { lock = l; l.addEventListener('release', () => { lock = null; }); if (!stayUp) letSleep(); }, () => { lock = null; playFilm(); });
}
function playFilm() {
  if (!film) {
    film = document.createElement('video'); film.id = 'film'; for (const k of ['playsinline', 'webkit-playsinline', 'disableremoteplayback']) film.setAttribute(k, ''); film.src = FILM;
    film.addEventListener('timeupdate', () => { if (film.currentTime > 2) film.currentTime = 0; }); film.addEventListener('ended', () => { if (stayUp) playFilm(); }); document.body.appendChild(film);
  }
  if (film.paused || film.ended) { const p = film.play(); if (p) p.catch(() => {}); } // (거절되면 다음에 누를 때 다시)
}
function letSleep() { stayUp = false; if (lock && lock.release) lock.release().catch(() => {}); if (film) film.pause(); }
for (const n of ['touchend', 'pointerup', 'click', 'keydown']) document.addEventListener(n, () => { touchAt = performance.now(); if (my) { sfx.unlock(); keepAwake(); } }, true); // (손가락은 뗄 때라야 소리 · 재생이 허락됨: 허브에서 바로 들어왔거나 새로고침한 뒤의 첫 터치)
const drowsy = () => !PC && !stick && !looks.size && performance.now() - touchAt > SLEEPY && (dozed || !(lock || (film && !film.paused))); // 곧 잠들지도 모르는 폰인지
document.addEventListener('visibilitychange', () => { // 뒤로 갔다가 돌아옴
  if (document.hidden && my && performance.now() - touchAt > SLEEPY) dozed = true;
  resetInput(); if (document.hidden) return; heardAt = performance.now() - 2500; // (1.5초 안에 소식이 없으면 끊긴 것으로 봄: watch)
  if (my) { keepAwake(); sfx.unlock(); } if (ws && ws.readyState === 3 && retryT) connect();
});
setInterval(() => { if (my && !document.hidden && ws && ws.readyState === 1 && performance.now() - heardAt > 4000) { heardAt = performance.now(); reconnect(); } }, 500);

// 서버 시계 맞추기: 최근 소식 가운데 가장 빨리 온 것을 기준으로 삼음 (off = 내 시계 - 서버 시계). 내 자리를 잰 시각도, 남을 그릴 시각도, 남은 시간도 이 시계로
const clock = {
  L: [], off: null, want: 0, last: -1, odd: 0,
  reset() { this.L.length = 0; this.last = -1; }, // 연결이 끊겼을 때 (서버를 다시 켰으면 시계도 처음부터 감)
  got(T) { // 새 소식이면 true, 뒤늦게 온 옛것이면 false
    if (T <= this.last) return false; this.last = T; const d = performance.now() - T;
    if (d - this.want < 1500) this.odd = 0; else if (++this.odd > 20) this.L.length = this.odd = 0; // (계속 1.5초 넘게 어긋나면 컴퓨터가 잠들었다 깬 것 → 새로 맞춤)
    this.L.push(d); if (this.L.length > 160) this.L.shift(); this.want = Math.min(...this.L);
    if (this.off === null || this.L.length < 20 || Math.abs(this.want - this.off) > 250) this.off = this.want; return true;
  },
  tick(dt) { if (this.off !== null) this.off += clamp(this.want - this.off, -50 * dt, 50 * dt); }, // 기준이 바뀌면 천천히 옮김 (남들이 한꺼번에 튀지 않게)
  of(t) { return this.off === null ? 0 : t - this.off; }, // 내 시계의 t는 서버 시계로 언제인지
};
const left = () => (clock.off === null ? dur : Math.max(0, dur - (clock.of(performance.now()) - T0) / 1000)); // 이 단계가 끝날 때까지 (초)

// ---------- 화면 준비 ----------
const root = $('game'), dprHi = (window.devicePixelRatio || 1) >= 1.5;
let renderer = null; try { renderer = new THREE.WebGLRenderer({ canvas: $('cv'), antialias: !dprHi, powerPreference: 'high-performance' }); } catch (e) { console.warn('WebGL을 못 켜요', e); } // (촘촘한 폰 화면은 계단 현상이 잘 안 보여서 끔 → 훨씬 가벼움)
const scene = new THREE.Scene(), front = new THREE.Scene(); // front: 내 손 (벽을 뚫지 않게 따로 겹쳐 그림)
const camera = new THREE.PerspectiveCamera(FOV, 2, 0.06, 300), handCam = new THREE.PerspectiveCamera(56, 2, 0.05, 5); camera.rotation.order = 'YXZ';
front.add(new THREE.HemisphereLight('#f3f8ff', '#c4b79c', 2.2)); { const l = new THREE.DirectionalLight('#fff0d8', 2); l.position.set(-1, 3, 2); front.add(l); }
const shadows = makeShadows(10); scene.add(shadows.mesh);

// 모양 여럿을 색까지 한 덩어리로 (그리기 한 번)
function merge(list) {
  const pos = [], nor = [], col = [], ix = [], c = new THREE.Color(); let mark = 0;
  for (const [g0, color] of list) { const g = g0, n = g.attributes.position.count, o = pos.length / 3; if (color) c.set(color); else mark = o + n; for (let i = 0; i < n * 3; i++) { pos.push(g.attributes.position.array[i]); nor.push(g.attributes.normal.array[i]); } for (let i = 0; i < n; i++) col.push(c.r, c.g, c.b); for (const i of g.index.array) ix.push(i + o); g0.dispose(); }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); b.setIndex(ix); b.userData.mine = mark; return b; // mine: 앞에서부터 이만큼은 내 색으로 칠하는 소매
}
// 술래의 오른손과 돋보기 (숨는 사람은 화면을 안 가리게 손을 안 그림)
const handMat = new THREE.MeshLambertMaterial({ vertexColors: true }), hand = new THREE.Mesh((() => {
  const T = (g) => g.rotateX(-0.3).translate(0, 0, -0.03);
  return merge([[new THREE.CapsuleGeometry(0.05, 0.3, 3, 10).rotateX(Math.PI / 2).translate(0, 0, 0.21), null], [new THREE.SphereGeometry(0.07, 14, 10).scale(0.9, 0.8, 1.15), '#ffffff'], [new THREE.SphereGeometry(0.03, 8, 6).translate(-0.055, 0.025, -0.025), '#ffffff'],
    [T(new THREE.CylinderGeometry(0.014, 0.018, 0.14, 10).translate(0, 0.09, 0)), '#8a5a33'], [T(new THREE.TorusGeometry(0.074, 0.011, 8, 28).translate(0, 0.23, 0)), '#f1c14b'], [T(new THREE.TorusGeometry(0.056, 0.004, 5, 10, 1.1).rotateZ(1.9).translate(0, 0.23, 0)), '#ffffff']]);
})(), handMat); front.add(hand);
function paintHand(color) { const c = new THREE.Color(color), a = hand.geometry.attributes.color; for (let i = 0; i < hand.geometry.userData.mine; i++) a.setXYZ(i, c.r, c.g, c.b); a.needsUpdate = true; }

// 뽀얀 연기 (변신 · 들켰을 때). 숨는 사람의 변신 연기는 술래에게는 안 보임
const puff = (() => {
  const MAX = 48, m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#777777', transparent: true, opacity: 0.72, depthWrite: false }), MAX), M4 = new THREE.Matrix4(), L = Array.from({ length: MAX }, () => ({ t: 9, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0 })); let i = 0, live = false; m.count = 0; m.frustumCulled = false; scene.add(m);
  return {
    m, at(x, y, z, r, h) { for (let k = 0; k < 14; k++) { const b = L[i++ % MAX], a = Math.random() * 6.28, u = Math.random(); b.t = 0; b.life = 0.45 + Math.random() * 0.3; b.x = x + Math.sin(a) * r; b.z = z + Math.cos(a) * r; b.y = y + 0.1 + u * h; b.vx = Math.sin(a) * 1.2; b.vz = Math.cos(a) * 1.2; b.vy = 0.5 + Math.random(); b.r = 0.1 + Math.random() * 0.1; } live = true; },
    tick(dt) { if (!live) return; let n = 0; for (const b of L) { if (b.t >= b.life) continue; b.t += dt; const k = b.t / b.life; if (k >= 1) continue; const e = 1 - dt * 3; b.vx *= e; b.vz *= e; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const s = b.r * Math.sin(Math.min(1, k * 3) * 1.57) * (1 - k * k); m.setMatrixAt(n++, M4.makeScale(s, s, s).setPosition(b.x, b.y, b.z)); } m.count = n; m.instanceMatrix.needsUpdate = true; live = n > 0; },
  };
})();
// 이름표
function label(name, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56; const x = c.getContext('2d'), F = '800 30px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif'; x.font = F; x.textBaseline = 'middle'; x.textAlign = 'center';
  const w = Math.min(200, x.measureText(name).width) + 34; x.fillStyle = 'rgba(18,24,30,.74)'; x.beginPath(); if (x.roundRect) x.roundRect(128 - w / 2, 6, w, 44, 22); else x.rect(128 - w / 2, 6, w, 44); x.fill(); x.lineWidth = 4; x.strokeStyle = color; x.stroke(); x.fillStyle = '#fff'; x.fillText(name, 128, 30, 200);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, fog: false })); s.renderOrder = 10; s.visible = false; return s;
}

let rotated = false, gw = 1, gh = 1, quality = 1, half = 0; // half: 지난 그림에서 이만큼(ms) 안 지났으면 건너뜀 (0 = 끔. 아래 tune)
function layout() {
  const w = innerWidth, h = innerHeight; rotated = !PC && h > w; root.classList.toggle('rot', rotated); gw = rotated ? h : w; gh = rotated ? w : h;
  root.style.width = gw + 'px'; root.style.height = gh + 'px'; root.style.transform = rotated ? 'rotate(90deg) translateY(-100%)' : ''; root.style.setProperty('--H', gh + 'px');
  camera.aspect = handCam.aspect = gw / gh; camera.updateProjectionMatrix(); handCam.updateProjectionMatrix(); resize(); restStick();
}
function resize() { if (!renderer) return; const cap = Math.sqrt(MAX_PIXELS / Math.max(1, gw * gh)); renderer.setDrawingBufferSize(gw, gh, Math.max(0.4, Math.min(window.devicePixelRatio || 1, 2, cap) * quality)); }
// 1초마다 평균 간격을 재서 느리면 선명도를 낮추고, 여유가 이어지면 한 칸 올려 봄 (페인트볼 · 카트와 같은 방식)
// n · sum: 재는 중인 1초, skip: 이때까지는 안 잼, slow · ok: 느림 · 여유가 이어진 초, wait: 올려 보기까지 기다릴 초, probe: 올려 보는 중(back = 되돌아갈 값), from: 낮추기 시작한 때의 값과 속도, hold: 이때까지는 안 낮춤, fast · beat: 아주 짧았던 장면의 수 · 간격 합, mix: 들쭉날쭉이 이어진 초
const Q_MIN = 0.4, qt = { n: 0, sum: 0, fast: 0, beat: 0, mix: 0, skip: 0, slow: 0, ok: 0, wait: 6, probe: null, from: null, hold: 0, holdSec: 120 };
function tune(ms, t) {
  if (ms > 250) { qt.n = qt.sum = qt.fast = qt.beat = 0; qt.skip = t + 500; return; } if (t < qt.skip) return;
  qt.n++; qt.sum += ms; if (ms < 9.6) { qt.fast++; qt.beat += ms; } if (qt.sum < 1000) return;
  const a = qt.sum / qt.n, mix = qt.fast / qt.n, beat = qt.beat / qt.fast; qt.n = qt.sum = qt.fast = qt.beat = 0;
  if (!half) { qt.mix = mix > 0.08 && mix < 0.8 ? qt.mix + 1 : 0; if (qt.mix > 2) { half = (Math.ceil(11 / beat) - 0.5) * beat; qt.skip = t + 400; return; } } // 120Hz 화면을 다 못 채우는 폰: 8ms와 16ms가 섞이면 떨려 보이니 두 번에 한 번만 그려 고르게 60장
  const slow = a > 20, set = (q) => { quality = q; resize(); qt.skip = t + 400; qt.slow = qt.ok = 0; };
  if (qt.probe) { // 올려 보고 3초 안에 느려지면 되돌리고, 다음에는 두 배 더 기다렸다가
    if (slow) { const q = qt.probe.back; qt.probe = null; qt.wait = Math.min(96, qt.wait * 2); set(q); } else if (--qt.probe.left <= 0) { qt.probe = null; qt.wait = 6; }
  } else if (slow) {
    qt.ok = 0; if (++qt.slow < 2 || t < qt.hold) return;
    if (quality > Q_MIN) { if (!qt.from) qt.from = { q: quality, a }; set(Math.max(Q_MIN, quality - (a > 27 ? 0.24 : 0.12))); }
    else if (qt.from) { const f = qt.from; qt.from = null; if (a > f.a * 0.92) { qt.hold = t + qt.holdSec * 1000; qt.holdSec = Math.min(600, qt.holdSec * 2); set(f.q); } } // 바닥까지 낮춰도 안 빨라졌으면 선명도 탓이 아님 (아이폰 저전력 모드는 초당 30장에 묶임) → 처음 값으로 되돌리고 한동안 그대로
  } else { qt.slow = 0; qt.from = null; if (a >= 17.8) qt.ok = 0; else if (++qt.ok >= qt.wait && quality < 1) { qt.probe = { back: quality, left: 3 }; set(Math.min(1, quality + 0.1)); } }
}
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 220));
if (renderer) { // 폰이 그림판을 빼앗아 갔을 때(뒤로 오래 갔다 옴): 돌려받으면 three가 다시 올림. 3초 안에 못 받으면 새로 엶
  let lost = 0; $('cv').addEventListener('webglcontextlost', (e) => { e.preventDefault(); clearTimeout(lost); const again = () => { if (document.hidden) whenSeen(() => { lost = setTimeout(again, 3000); }); else location.reload(); }; lost = setTimeout(again, 3000); });
  $('cv').addEventListener('webglcontextrestored', () => { clearTimeout(lost); if (!job) return; dropJob(); build(); });
}

// ---------- 학교 짓기: 대기 화면을 보여 주는 동안 조금씩. 다 지으면 대기 화면이 걷힘 ----------
let W = null, view = null, map = null, C = null, S = null, job = null, jobT = 0, jobN = 0, known = 0, ready = false, seenN = 0, liteOn = store.get('hide_lite') === '1', built = null, plain = null;
const wantLite = () => liteOn || !!(state && state.lite), icons = [], picOf = (i) => { if (!icons[i]) try { icons[i] = S.icon(i) || ''; } catch { icons[i] = ''; } return icons[i]; };
fetch('/map.json').then((r) => r.json()).then((m) => { map = m; W = R.makeWorld(m); view = R.makeWorld({ ...m, boxes: [...m.boxes.map((b) => b.kind === 'sill' || b.kind === 'isill' ? { ...b, h: 2.8 } : b), ...[-1, 1].flatMap((s) => [{ x: s * (m.w / 2 - 0.1), z: 0, sx: 0.2, sz: m.d }, { x: 0, z: s * (m.d / 2 - 0.1), sx: m.w, sz: 0.2 }]).map((b) => ({ ...b, y0: 0, h: 30 }))] }); /* 카메라용: 유리창과 바깥 담도 막힌 벽으로 침 (방 안의 물건을 창밖에서, 담 앞의 물건을 담 밖에서 보지 않게) */ if (round) onRound(round); build(); }).catch((e) => { console.warn('맵을 못 받음', e); setTimeout(() => location.reload(), 4000); });
function build() {
  if (!renderer) { $('loadT').textContent = '이 브라우저에서는 3D 화면을 켤 수 없어요. 크롬이나 사파리로 열어 주세요'; return; }
  ready = false; seenN = 0; half = 0; built = wantLite(); $('wait').classList.remove('off', 'gone'); if (plain) { scene.remove(plain); plain = null; }
  if (S) { try { S.dispose(); } catch { /* 무시 */ } S = null; icons.length = 0; } for (const o of others.values()) o.inS = false; if (C) { try { C.dispose(); } catch { /* 무시 */ } C = null; }
  jobN = 0; known = Number(store.get('hide_steps' + (built ? 'L' : ''))) || 0; job = steps(built); jobT = setTimeout(pump, 0);
}
function* steps(lite) {
  const had = new Set(scene.children); S = makeProps(scene, { lite }); yield; for (let i = 0; i < TYPES.length; i++) { picOf(i); yield; } S.set(W.props); const propObjs = scene.children.filter((o) => !had.has(o)); yield; // (물건 모양은 하나씩 나눠서 만들고)
  try { C = makeCampus({ renderer, scene, camera, map, lite, zone: W.zone }); yield* C.steps(); C.setZone(W.zone); } catch (e) { console.warn('학교를 못 지어서 상자로만 그려요', e); try { if (C) C.dispose(); } catch { /* 무시 */ } C = null; plainWorld(); }
  yield; const heads = []; for (let i = 0, left = new Set(STYLES); left.size && i < 400; i++) if (left.delete(lookOf({ name: 'a' + i }).style)) { heads.push(makeCharacter({ name: 'a' + i }, '#ffffff', { lite })); yield; } // 머리 모양 여덟을 미리 (경기 중에 처음 보는 모양이 들어와도 멈칫하지 않게). 하나는 남겨 둠: 다 치우면 셰이더도 같이 지워짐
  for (const id of people.keys()) if (my && id !== my.id) { otherOf(id); yield; }
  makeSelf(); yield; if (C) try { yield* C.warm([...propObjs, self && self.group, shadows.mesh, puff.m, ...heads.map((a) => a.group), ...[...others.values()].flatMap((o) => [o.av.group, o.lb])]); } catch (e) { console.warn('미리 그리기를 못 함', e); }
  for (const a of heads.slice(1)) a.dispose(); renderer.compile(front, handCam); yield 30;
}
function pump() {
  if (!job) return; const until = performance.now() + SLICE; let r;
  try { do { r = job.next(); jobN++; } while (!r.done && !r.value && performance.now() < until); } catch (e) { console.warn('학교를 짓다가 멈춤', e); r = { done: true }; }
  if (r.done) { job = null; ready = true; makeSelf(); store.set('hide_steps' + (built ? 'L' : ''), jobN); layout(); if (S && W && round) S.set(W.props); qt.skip = performance.now() + 1500; paintLoad(1); if (wantLite() !== built && mode === 'lobby') build(); return; }
  jobT = setTimeout(pump, r.value || 2); paintLoad(known ? Math.min(0.98, jobN / known) : 1 - Math.exp(-jobN / 1500));
}
function dropJob() { clearTimeout(jobT); if (job) try { job.return(); } catch { /* 무시 */ } job = null; }
let loadK = -1; function paintLoad(k) { const n = Math.round(k * 50); if (n === loadK) return; loadK = n; $('loadP').style.transform = `scaleX(${k.toFixed(2)})`; $('loadT').textContent = k >= 1 ? '다 됐어요' : `학교를 짓는 중 ${Math.round(k * 100)}%`; }
function plainWorld() { // 학교 그림을 못 쓸 때: 부딪히는 상자들만이라도
  const g = plain = new THREE.Group(), m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), map.boxes.length), M4 = new THREE.Matrix4(), c = new THREE.Color();
  map.boxes.forEach((b, i) => { m.setMatrixAt(i, M4.makeScale(b.sx, b.h, b.sz).setPosition(b.x, b.y0 + b.h / 2, b.z)); m.setColorAt(i, c.setHSL(0.08 + (i % 7) * 0.012, 0.22, 0.62 + (i % 5) * 0.05)); }); m.frustumCulled = false; g.add(m);
  const f = new THREE.Mesh(new THREE.PlaneGeometry(map.w, map.d).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#b9cf95' })); g.add(f); for (const b of map.bushes) { const s = new THREE.Mesh(new THREE.SphereGeometry(b.r, 12, 8), new THREE.MeshLambertMaterial({ color: '#4f9a4a' })); s.position.set(b.x, 0.3, b.z); g.add(s); }
  g.add(new THREE.HemisphereLight('#f3f8ff', '#c4b79c', 2)); const l = new THREE.DirectionalLight('#fff0d8', 2.2); l.position.set(6, 22, 15); g.add(l); scene.background = new THREE.Color('#dbe9f3'); scene.fog = new THREE.Fog('#dbe9f3', 40, 160); scene.add(g);
}

// ---------- 나 ----------
const me = { on: false, s: -1, role: 'hide', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, vy: 0, air: false, sit: false, low: false, as: -1, rot: 0, rotA: 0, k: 1, stun: 0, stunMax: P.STUN, cd: 0, morphCd: 0, whistleCd: 0, wait: 0, want: 0, dip: 0, dipV: 0, eye: P.EYE, tp: 0, back: BACKOFF, bob: 0, shake: 0, kick: 0, poke: 0, mv: 0, turnEnd: 0, warnEnd: 0, bush: -1 };
const isSeek = () => me.role === 'seek' || me.role === 'turn', eyesShut = () => mode === 'hide' && me.role === 'seek';
const stuck = () => !ready || !me.on || me.stun > 0 || me.role === 'turn' || me.role === 'wait' || eyesShut() || mode === 'reveal' || mode === 'over';
const bodyR = () => (me.as >= 0 ? Math.max(TYPES[me.as].r, 0.3) : P.R), bodyH = () => (me.as >= 0 ? TYPES[me.as].h : me.low ? P.SIT_H : P.H);
let born = true; // 새 판이라 새 자리에 서는 것인지
function onMe(m) { // 태어남 · 역할이 바뀜 · 자리를 바로잡음
  const now = clock.of(performance.now()), rest = (T) => (T && clock.off !== null ? clamp((T - now) / 1000, 0, 20) : 0), far = Math.hypot(m.x - me.x, m.z - me.z) > 1.5 || Math.abs(m.y - me.y) > 1.5;
  if (!me.on || m.s !== me.s || far) {
    me.x = m.x; me.y = m.y; me.z = m.z; me.vx = me.vz = me.vy = 0; me.air = false; me.dip = me.dipV = 0; me.stun = rest(m.stunT); me.stunMax = Math.max(P.STUN, me.stun); me.morphCd = rest(m.morphT); me.whistleCd = rest(m.whistleT);
    if (born || !me.on) { born = false; me.yaw = m.yaw; me.pitch = 0; me.sit = me.low = false; me.shake = me.kick = me.cd = me.warnEnd = 0; } // (경기 중에 자리만 바로잡은 것이면 보던 방향 · 앉은 것은 그대로)
  }
  me.on = true; me.s = m.s; setAs(m.as === undefined ? -1 : m.as, m.rot || 0, true); setRole(m.role || 'hide');
  nextAt = 0;
}
function setAs(as, rot, quick) {
  if (as === me.as) { me.rot = rot; return; }
  const was = me.as; me.as = as; me.rot = rot; me.wait = 0;
  if (as >= 0) { me.k = quick ? 1 : 0; me.rotA = rot; me.sit = me.low = false; if (was < 0) me.pitch = -0.42; } else { if (S && my) S.drop(my.id); me.pitch = clamp(me.pitch, -0.3, 0.3); }
}
function standIn() { if (performance.now() - foundAt < 4000) return; $('caughtT').textContent = '이번엔 술래!'; $('caughtBy').textContent = '술래가 나가서 대신 맡아요'; } // (들킨 게 아니라 나간 술래의 자리를 이어받음)
function setRole(r) {
  const was = me.role; if (was === r) return; me.role = r;
  if (r !== 'hide') { setAs(-1, 0); me.sit = false; me.warnEnd = 0; }
  if (r === 'turn') { hush(); me.turnEnd = performance.now() + P.TURN * 1000; sfx.caught(); flash('#ff4257'); vibe([200, 60, 120]); resetInput(); }
  else if (was === 'turn' && r === 'seek' && mode === 'seek') { sfx.turn(); vibe([40, 40, 80]); toast('이제 술래예요!<small>남은 사람을 찾아요</small>', '#ff8b98', 2600); }
}
// 내 자리 알리기. '지난번에서 얼마 지났나'가 아니라 정해 둔 시각표(nextAt)대로 → 화면이 초당 30 · 45 · 90번 그려지는 폰도 똑같은 횟수로 보냄
let nextAt = 0, drawnAt = 0; // 다음에 보낼 시각 · 지금 화면(= 지금 내 자리)의 시각
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
function sendPos() {
  const t = drawnAt; if (!me.on || clock.off === null || t < nextAt - 4) return;
  if (sendFast({ t: 'p', s: me.s, T: Math.round(clock.of(t)), x: r2(me.x), y: r2(me.y), z: r2(me.z), yaw: r2(wrap(me.yaw)), pitch: r2(me.pitch), sit: me.low ? 1 : 0 })) { nextAt += net; if (nextAt < t) nextAt = t + net; } // (밀렸다고 몰아서 보내지 않음)
}
function views() { const v = []; for (const o of others.values()) if (o.on && Math.hypot(o.x - me.x, o.z - me.z) < 9) v.push(o.id, Math.round(o.lag)); return v; } // 가까운 사람마다 얼마나 과거로 그리고 있는지 → 서버가 내 화면에 보이던 자리로 판정

let self = null, selfKey = ''; // 내 캐릭터 (물건에서 풀릴 때 · 판이 끝난 뒤에만 보임)
function makeSelf() { const k = my ? my.name + my.color + built : ''; if (k === selfKey) return; selfKey = k; if (self) self.dispose(); self = my ? makeCharacter({ name: my.name }, my.color, { lite: !!built }) : null; if (self) { self.group.visible = false; scene.add(self.group); } }
let ropeT = 0; const block = []; // 물건처럼 막는 사람들 (변신한 사람)
function moveMe(dt) {
  if (me.want) { if (performance.now() > me.want) me.want = 0; else if (me.stun <= 0 && me.cd <= 0) { me.want = 0; tagIt(); } }
  const still = stuck(); let x = still ? 0 : input.x, y = still ? 0 : input.y; const q = Math.hypot(x, y); if (q > 1) { x /= q; y /= q; }
  // 앉아 있다가 일어나려는데 머리 위가 막혔으면 앉은 채로
  if (me.as >= 0) me.low = false; else me.low = me.sit || (me.low && R.bodyHit(W, me.x, me.z, me.y, P.R * 0.69, P.H));
  const v = me.as >= 0 ? P.V_PROP : me.low ? P.V_SIT : isSeek() ? P.V_SEEK : P.V_HIDE, one = me.as >= 0, f = y * v * (y < 0 && !one ? P.BACK : 1), s = x * v * (one ? 1 : P.SIDE), sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
  const x0 = me.x, z0 = me.z, air = me.air, dy = R.moveBody(W, me, sy * f - cy * s, cy * f + sy * s, dt, bodyR(), bodyH(), block);
  if (!air && !me.air && dy) me.dip = clamp(me.dip - dy, -0.7, 0.7); else if (air && !me.air && dy < -0.05) me.kick = Math.max(me.kick, 0.4); // 계단 한 칸(0.3m)을 툭툭 오르내리지 않고 미끄러지듯
  { const w = 20, q = Math.exp(-w * dt), u = (me.dipV + w * me.dip) * dt; me.dipV = (me.dipV - w * u) * q; me.dip = (me.dip + u) * q; } const mv = Math.hypot(me.x - x0, me.z - z0); me.mv += mv; if (mv > 0) coach.did('move', mv);
  if (W.zone !== 'all' && (W.zone === 'dasan' ? me.x > W.x1 - bodyR() - 0.03 && sy * f - cy * s > 0.5 : me.x < W.x0 + bodyR() + 0.03 && sy * f - cy * s < -0.5) && performance.now() > ropeT) { ropeT = performance.now() + 5000; toast('<small>깃발 줄 너머로는 못 가요</small>', '#fff', 1400); } // (줄이 눈 아래에 있어서 보이지 않는 벽 같지 않게)
  const b = Math.floor(me.bob / Math.PI); me.bob += mv * (me.low ? 2.4 : 1.75); if (Math.floor(me.bob / Math.PI) !== b) { if (me.as >= 0) drag(sfx.from(0.35, 0)); else sfx.from(me.low ? 0.12 : 0.34, 0).step(!me.low, floorOf(me.y)); }
}
const drag = (s) => s.drag(); // 물건 끄는 소리: 발소리보다 작고 부드럽게
const floorOf = (y) => (y > 2 || (C && C.indoor) ? 'wood' : 'stone'); // 발밑이 마루인지 (다른 사람 것도 내가 있는 곳으로 어림)

// ---------- 누른 것 ----------
const canMorph = () => !round || round.morph !== false;
function act1() { // 큰 버튼
  if (isSeek()) { me.want = performance.now() + EARLY; if (me.stun <= 0 && me.cd <= 0) { me.want = 0; tagIt(); } return; }
  if (stuck()) return;
  if (me.as >= 0) { me.rot = wrap(me.rot + ROT); send({ t: 'rot', d: 1 }); sfx.ui(); vibe(10); coach.did('spin'); return; }
  if (!canMorph()) return act2();
  if (me.morphCd > 0 || me.wait > 0) return;
  if (!aimAt) { toast(`<small>${aimIn(aimList, FAR_AIM) ? '조금 더 가까이 가요' : '테두리가 빛나는 물건만 변신할 수 있어요'}</small>`, '#fff', 1400); return; }
  me.wait = 0.5; send({ t: 'morph', s: me.s, id: aimAt.id }); vibe(15);
}
function act2() { // 앉기 · 일어서기 / 풀기
  if (isSeek() || stuck()) return;
  if (me.as >= 0) { if (me.wait > 0) return; me.wait = 0.4; send({ t: 'un' }); return; }
  me.sit = !me.sit; sfx.ui(); vibe(10); coach.did('sit');
  if (!me.sit && R.bodyHit(W, me.x, me.z, me.y, P.R * 0.69, P.H)) { me.sit = true; toast('<small>머리 위가 막혀서 못 일어나요</small>', '#fff', 1100); }
}
function act3() { if (isSeek() || stuck() || (mode !== 'seek' && mode !== 'lobby') || me.whistleCd > 0) return; me.whistleCd = P.WHISTLE_CD; send({ t: 'whistle' }); vibe(20); if (mode === 'seek') coach.did('whistle'); }
let missT = ''; // 허공을 찔렀다는 답이 왔을 때 띄울 말 (겨눈 것이 있었으면 없음)
function tagIt() {
  if (stuck() || mode !== 'seek') return; me.cd = P.POKE; me.poke = 1;
  send({ t: 'tag', s: me.s, T: Math.round(clock.of(drawnAt)), x: r2(me.x), y: r2(me.y), z: r2(me.z), yaw: r3(wrap(me.yaw)), pitch: r3(me.pitch), id: aimAt ? aimAt.id : blindAt ? blindAt.id : null, see: views() }); sfx.poke(); vibe(15); if (aimAt) coach.did('find');
  missT = aimAt ? '' : aimIn(aimList, FAR_AIM) ? '조금 더 가까이 가서 눌러요' : '여기엔 아무도 없어요';
}
// 가운데에 무엇이 있나. 술래: 진짜 물건과 숨은 사람 모두(변신했든 아니든 똑같이), 숨는 사람: 베껴 변신할 진짜 물건
const aimList = [], veiled = []; let nReal = 0, aimAt = null, blindAt = null; // veiled: 덤불에 가려 안 보이는 사람들, blindAt: 그 가운데 가운데에 있는 사람
const aimIn = (list, reach) => R.aim(W, me.x, me.y + (me.low ? P.SIT_EYE : P.EYE), me.z, me.yaw, me.pitch, list, reach);
function aim() {
  const seek = isSeek(); let reach = 0; aimList.length = nReal; veiled.length = 0;
  if (!stuck() && me.as < 0 && (seek ? mode === 'seek' : canMorph())) { reach = seek ? P.REACH : P.COPY; for (const o of others.values()) if (o.on && o.role === 0 && (seek || o.as >= 0)) (o.gone ? veiled : aimList).push(shape(o)); }
  const was = aimAt; aimAt = reach ? aimIn(aimList, reach) : null; blindAt = veiled.length && !aimAt ? aimIn(veiled, reach) : null; // (덤불 속 사람: 고리도 버튼도 진동도 빈 덤불과 똑같이 두고, 그래도 찌르면 찾아냄)
  if (S) S.glow(aimAt ? aimAt.id : null); if (aimAt && !was) vibe(8);
}
function shape(o) { const s = o.shp; s.x = o.x; s.y = o.y; s.z = o.z; s.type = o.as; if (o.as >= 0) { s.r = TYPES[o.as].r; s.h = TYPES[o.as].h; } else { s.r = P.R; s.h = o.sit ? P.SIT_H : P.H; } return s; }

// ---------- 판 · 단계 ----------
function onRound(m) {
  born = born || !round || round.n !== m.n; round = m; $('morphTip').hidden = !canMorph(); $('findTip').textContent = canMorph() ? '수상한 물건을' : '숨은 사람을'; if (!W) return;
  R.setZone(W, m.zone); R.setProps(W, (m.props || []).map((a, i) => ({ id: 'p' + i, type: a[0], x: a[1], y: a[2], z: a[3], rot: a[4] })));
  aimList.length = 0; for (const p of W.props) aimList.push(Object.assign(R.shapeProp(p), { type: p.type })); nReal = aimList.length; aimAt = null;
  if (S) { S.glow(null); S.set(W.props); } if (C) C.setZone(W.zone);
}
const zoneName = () => (round && round.n && round.zone !== 'all' ? R.ZONES[round.zone][0] : ''); // 절반만 쓰는 판이면 어느 건물 쪽인지
function onMode(m) {
  const was = mode; mode = m.mode; T0 = m.T0; dur = m.dur; if (was === mode) return;
  if (mode === 'hide' || mode === 'lobby') { spots = rows = null; allFound = lostAll = false; cardAt = 0; me.warnEnd = 0; clearNoise(); $('over').classList.remove('on'); }
  if (mode === 'hide' && round && my && !round.seekers.includes(my.id)) toast(`${zoneName() ? `이번 판은 ${zoneName()} 쪽만!` : '흩어져 숨어요!'}<small>술래는 ${round.seekers.map((id) => esc(nameOf(id))).join(', ')}${zoneName() ? ' · 깃발 줄 너머로는 못 가요' : ''}</small>`, '#fff', 3200);
  if (mode === 'seek' && state && state.mode) { sfx.go(); if (me.role === 'hide') { vibe(60); toast('쉿! 술래가 와요<small>들키지 말고 버텨요</small>', '#fff', 2200); } else if (me.role === 'seek') { flash('#ffffff'); vibe([60, 40, 60]); toast(`찾으러 가요!<small>${canMorph() ? '수상한 물건은 찾았다!로 확인해요' : '덤불 속과 가구 뒤를 살펴봐요'}</small>`, '#fff', 2200); } }
  if (mode === 'reveal' || mode === 'over') { me.warnEnd = 0; resetInput(); clearNoise(); if (!allFound) hush(); if (mode === 'reveal' && spots && allFound) { cardAt = performance.now() + 2300; card(); } else { cardAt = 0; card(); } }
  if (document.pointerLockElement && (mode === 'reveal' || mode === 'over')) document.exitPointerLock();
}

// ---------- 다른 사람 ----------
const others = new Map(), CODE = ['hide', 'seek', 'turn', 'seek'];
function otherOf(id) {
  let o = others.get(id); if (o) return o; const p = people.get(id); if (!p) return null;
  const av = makeCharacter({ name: p.name }, p.color, { lite: !!built }), lb = label(p.name, p.color); av.group.visible = false; scene.add(av.group, lb);
  o = { id, av, lb, name: p.name, color: p.color, S: [], life: -1, seen: 0, ages: [], want: 60, lag: 0, cx: 0, cy: 0, cz: 0, cr: 0, on: false, gone: false, x: 0, y: 0, z: 0, yaw: 0, role: 0, sit: false, as: -1, rot: 0, rotA: 0, k: 1, sawX: 1e9, sawY: 0, sawZ: 0, inS: false, look: '', step: 0, mv: 0, blk: { x: 0, y: 0, z: 0, r: 0 }, shp: { id, type: -1, x: 0, y: 0, z: 0, r: 0, h: 0 } };
  others.set(id, o); return o;
}
function dropOther(id) { const o = others.get(id); if (!o) return; hideOther(o); scene.remove(o.av.group, o.lb); o.av.dispose(); o.lb.material.map.dispose(); o.lb.material.dispose(); others.delete(id); }
function hideOther(o) { o.on = false; o.sawX = 1e9; o.S.length = 0; o.cx = o.cy = o.cz = o.cr = 0; o.av.group.visible = o.lb.visible = false; if (o.inS) { o.inS = false; if (S) S.drop(o.id); } }
function onFrame(m) {
  heardAt = performance.now(); if (clock.last < 0) for (const o of others.values()) o.S.length = 0; // (새로 연결됨)
  if (!clock.got(m.T)) return; if (m.net) net = m.net; if (!my || !W) return; const now = clock.of(performance.now());
  let fresh = 0; for (const a of m.L) { // a = [id, 역할, x, y, z, 방향, 위아래, 앉음, 물건, 물건 방향, 잰 지 몇 ms, 태어난 번호] (server.js의 out)
    if (a[0] === my.id) { own(a); continue; }
    if (!others.has(a[0]) && fresh++) continue; const o = otherOf(a[0]); if (!o) continue; // (새 사람은 소식 하나에 한 명씩만 만듦: 봇이 한꺼번에 들어와도 멈칫하지 않게)
    if (o.life !== a[11]) { o.life = a[11]; hideOther(o); } // (새로 태어났으면 옛 자리에서 미끄러져 오지 않게)
    arrive(o, m.T - (a[10] || 0), a, now); o.seen = m.T;
  }
  for (const o of others.values()) if (o.seen !== m.T && (o.on || o.S.length)) hideOther(o); // (숨는 시간의 술래에게는 숨는 사람이 아예 안 옴)
}
// 서버가 아는 내 모습과 계속 다르면(소식 하나가 샜거나, 술래가 나가서 내가 대신 맡았거나) 서버 쪽을 따름
let odd = 0;
function own(a) {
  const r = CODE[a[1]], same = a[11] === me.s && a[8] === me.as && (r === me.role || (r === 'seek' && me.role === 'turn')) && (me.as < 0 || Math.abs(wrap(a[9] - me.rot)) < 0.05); if (same || a[11] !== me.s || !me.on) { odd = 0; return; }
  if (++odd < 12) return; odd = 0; if (r !== me.role) { if (r === 'turn') standIn(); setRole(r); } setAs(a[8], a[9], true);
}
// 새 자리 s = [잰 시각, x, y, z, 방향, 받은 것]을 넣음. 자리를 '온 때'가 아니라 '잰 때'에 놓으므로 들쭉날쭉 와도 고르게 움직임. now = 지금 서버 시각
const qa = [0, 0, 0, 0, null], qb = [0, 0, 0, 0, null];
function arrive(o, T, a, now) {
  const L = o.S, last = L[L.length - 1]; if (last && T <= last[0]) { last[5] = a; return; } // 이미 받은 자리 (상태만 바뀌었을 수 있음)
  if (last && now - last[0] < 2000) { // 새것이 오기 직전까지 가진 것이 얼마나 묵어 있었나 → 이 사람을 얼마나 과거로 그릴지
    o.ages.push(now - last[0]); if (o.ages.length > AGES) o.ages.shift(); if (!(o.n = (o.n | 0) + 1 & 7) || o.ages.length < 9) o.want = o.ages.slice().sort((x, y) => x - y)[Math.floor(o.ages.length * AGE_Q)];
  }
  const t = now - o.lag, fix = last && o.on && t > last[0]; if (fix) spotAt(L, t, qa); L.push([T, a[2], a[3], a[4], a[5], a]); if (L.length > 24) L.shift();
  if (fix) { spotAt(L, t, qb); o.cx += qa[0] - qb[0]; o.cy += qa[1] - qb[1]; o.cz += qa[2] - qb[2]; o.cr += wrap(qa[3] - qb[3]); if (Math.hypot(o.cx, o.cz) > 2.5 || Math.abs(o.cy) > 1.5) o.cx = o.cy = o.cz = 0; } // 이어 그리던 자리와 실제 자리의 차이는 한 번에 옮기지 않고 서서히 줄임 (너무 멀면 그냥 옮김)
}
function spotAt(L, t, q) { // 그 시각의 자리. 가장 새 자리보다 뒤면 마지막 속도로 잠깐 더 (점점 느려지게)
  let i = L.length - 1; while (i > 0 && L[i][0] > t) i--; const a = L[i], b = L[i + 1], p = L[i - 1]; q[4] = a[5];
  if (b) { const k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); q[0] = a[1] + (b[1] - a[1]) * k; q[1] = a[2] + (b[2] - a[2]) * k; q[2] = a[3] + (b[3] - a[3]) * k; q[3] = a[4] + wrap(b[4] - a[4]) * k; return q; }
  let e = 0; if (p && a[0] - p[0] < 220 && t > a[0] && a[5][1] < 2) { const d = Math.min(AHEAD, t - a[0]); e = (d - d * d / (2 * AHEAD)) / (a[0] - p[0]); }
  q[0] = a[1] + (e ? (a[1] - p[1]) * e : 0); q[1] = a[2] + (e ? clamp(a[2] - p[2], -0.05, 0.05) * e : 0); q[2] = a[3] + (e ? (a[3] - p[3]) * e : 0); q[3] = a[4]; return q;
}
function sample(o, now, dt) { // 지금 화면에 그릴 자리
  if (!o.S.length) return false; const want = clamp(o.want, LAG_MIN, LAG_MAX); o.lag = o.lag ? o.lag + clamp(want - o.lag, -60 * dt, 200 * dt) : want; // (늘릴 때는 빨리, 줄일 때는 천천히)
  const q = Math.exp(-dt / FIX); spotAt(o.S, now - o.lag, qa); o.cx *= q; o.cy *= q; o.cz *= q; o.cr *= q; const x = qa[0] + o.cx, z = qa[2] + o.cz, a = qa[4], d = Math.hypot(x - o.x, z - o.z), jump = !o.on || d > 2.5;
  o.mv = jump ? 0 : d; o.x = x; o.z = z; o.y = jump ? qa[1] + o.cy : lerp(o.y, qa[1] + o.cy, 1 - Math.exp(-dt * 16)); if (Math.abs(o.y - qa[1]) < 0.004) o.y = qa[1]; o.yaw = wrap(qa[3] + o.cr);
  if (a[8] !== o.as) { o.k = o.on && a[8] >= 0 ? 0 : 1; o.rotA = a[9]; if (o.on && sideOf(o)) puffAt(o.x, o.y, o.z, a[8] >= 0 ? a[8] : o.as); } // (처음 보이는 것은 커지는 모습 없이 바로: 찾기가 시작될 때 티가 나지 않게)
  o.role = a[1]; o.sit = !!a[7]; o.as = a[8]; o.rot = a[9]; o.on = true; return true;
}
const puffAt = (x, y, z, as) => puff.at(x, y, z, as >= 0 ? TYPES[as].r : 0.35, as >= 0 ? TYPES[as].h : 1.4);
const sideOf = (o) => mode === 'lobby' || mode === 'reveal' || mode === 'over' || (o.role === 0) === !isSeek(); // 이름표를 볼 수 있는 사이: 같은 편끼리만 (대기실 · 판이 끝난 뒤는 모두)
let danger = 0, hidden = 0, peekT = 0; // 가장 가까운 술래가 얼마나 가까운지 (0~1) · 아직 숨어 있는 사람 수
function drawOthers(dt) {
  const now = clock.of(drawnAt), after = mode === 'reveal' || mode === 'over', orbit = isAfter(); let near = 99; block.length = 0; hidden = me.role === 'hide' ? 1 : 0; shadows.begin();
  const peek = me.role === 'hide' && mode !== 'lobby' && (peekT -= dt) < 0; if (peek) peekT = 0.4; // 이따금: 같은 편이 지금 내 자리를 볼 수 있는지 (그 사람이 잡히면 알려 주려고)
  for (const o of others.values()) {
    const av = o.av.group, lb = o.lb; if (!sample(o, now, dt)) { if (av.visible || lb.visible) av.visible = lb.visible = false; continue; }
    const dx = o.x - me.x, dy = o.y - me.y, dz = o.z - me.z, d = Math.hypot(dx, dz), side = sideOf(o), bush = R.bushAt(W, o.x, o.z, o.y); if (o.role === 0) hidden++; let top;
    o.gone = !side && bush >= 0 && bush !== me.bush && d > 2.4; // 덤불 속은 밖에서 안 보임 (물건이면 잎 위로 나온 만큼은 보이지만 조준점은 모른 척: aim)
    if (o.as >= 0) { // 물건이 된 사람: 진짜 물건과 똑같이
      if (o.k < 1) o.k = Math.min(1, o.k + dt / P.MORPH); const r = wrap(o.rot - o.rotA); o.rotA = Math.abs(r) < 0.01 ? o.rot : o.rotA + r * (1 - Math.exp(-dt * 16));
      av.visible = false; if (S) S.move(o.id, o.as, o.x, o.y, o.z, o.rotA, o.k); o.inS = true; const b = o.blk; b.x = o.x; b.y = o.y; b.z = o.z; b.r = TYPES[o.as].r; block.push(b); top = TYPES[o.as].h + 0.3;
      o.step += o.mv; if (o.step > 0.6) { o.step = 0; if (d < HEAR_DRAG && Math.abs(dy) < 2) drag(sfx.from(0.6 * (1 - d / HEAR_DRAG), panOf(dx, dz))); }
    } else {
      if (o.inS) { o.inS = false; if (S) S.drop(o.id); }
      av.visible = !o.gone && (d > 0.7 || Math.abs(dy) > 1.5); top = o.sit ? 1.45 : 2.05;
      av.position.set(o.x, o.y, o.z); av.rotation.y = o.yaw + Math.PI; o.av.setRole(o.role ? 'seek' : 'hide'); o.av.animate(dt, o.mv, o.role === 2 ? 'turn' : o.role === 3 ? 'stun' : after && o.role === 0 ? 'cheer' : o.sit ? 'sit' : 'run', d > 15); if (!o.gone) shadows.add(o.x, o.y, o.z);
      o.step += o.mv; if (o.step > 1.9) { o.step = 0; if (d < HEAR && !o.sit && !after) { const wall = Math.abs(dy) > 2 || R.cast(W, me.x, me.y + 1.5, me.z, dx / (d || 1), 0, dz / (d || 1), d) < d - 0.3; sfx.from(1.2 * (1 - d / HEAR), panOf(dx, dz), wall ? 0.7 : 0).step(true, floorOf(o.y)); } }
    }
    lb.visible = side && d < (after ? 60 : o.as >= 0 && mode !== 'lobby' ? TAG_PROP : TAG_FAR) && (d > 0.6 || top < 1.6); if (lb.visible) { const s = 0.62 + d * 0.05; lb.position.set(o.x, o.y + top + d * 0.012, o.z); lb.scale.set(s * 1.75, s * 0.383, 1); const see = !after; if (lb.material.depthTest !== see) lb.material.depthTest = see; }
    if (peek && side && o.role === 0 && d < (me.as >= 0 ? TAG_PROP : TAG_FAR) && R.clear(W, o.x, o.y + (o.sit ? P.SIT_EYE : P.EYE), o.z, me.x, me.y + 0.5, me.z)) { o.sawX = me.x; o.sawY = me.y; o.sawZ = me.z; }
    if (o.role & 1) near = Math.min(near, Math.hypot(d, dy * 1.6));
  }
  // 내가 물건일 때 내 모습
  if (me.as >= 0 && my && S) { if (me.k < 1) me.k = Math.min(1, me.k + dt / P.MORPH); const r = wrap(me.rot - me.rotA); me.rotA = Math.abs(r) < 0.01 ? me.rot : me.rotA + r * (1 - Math.exp(-dt * 16)); S.move(my.id, me.as, me.x, me.y + me.dip, me.z, me.rotA, me.k); }
  if (self) { const on = me.as < 0 && me.tp > 0.12 && me.back > 0.9; self.group.visible = on; if (on) { self.group.position.set(me.x, me.y + me.dip, me.z); self.group.rotation.y = me.yaw + Math.PI + (orbit ? 2.6 : 0); self.setRole(isSeek() ? 'seek' : 'hide'); self.animate(dt, me.mv, me.role === 'turn' ? 'turn' : after && (me.role === 'hide' || allFound) ? 'cheer' : 'run', false); shadows.add(me.x, me.y, me.z); } }
  shadows.end(); danger = me.role === 'hide' && mode === 'seek' && near < P.NEAR ? 1 - near / P.NEAR : 0;
}
const panOf = (dx, dz) => clamp((-dx * Math.cos(me.yaw) + dz * Math.sin(me.yaw)) / (Math.hypot(dx, dz) || 1), -1, 1) * 0.8;

// ---------- 일어난 일 ----------
const canVibe = typeof navigator.vibrate === 'function' ? () => !navigator.userActivation || navigator.userActivation.hasBeenActive : () => false; // 아이폰은 진동이 없어서 화면 번쩍임 · 소리로
function vibe(p) { if (canVibe()) try { navigator.vibrate(p); } catch { /* 무시 */ } }
function flash(color) { const f = $('flash'); f.style.background = color; f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 90); }
let toastT = 0; function toast(html, color, ms) { const t = $('toast'); t.innerHTML = html; t.style.color = color || '#fff'; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); root.classList.add('loud'); clearTimeout(toastT); toastT = setTimeout(() => { t.classList.remove('on'); root.classList.remove('loud'); }, ms || 1400); }
const hush = () => { clearTimeout(toastT); $('toast').classList.remove('on'); root.classList.remove('loud'); }; // 큰 글씨를 바로 지움
function feed(html) { const d = document.createElement('div'); d.innerHTML = html; $('feed').appendChild(d); setTimeout(() => d.remove(), 5000); while ($('feed').children.length > (gh < 340 ? 2 : 3)) $('feed').firstChild.remove(); }
function heard(x, y, z, far = 30) { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz, (y - me.y) * 1.5); return sfx.from(clamp(1.1 - d / far, 0.12, 1), panOf(dx, dz)); }
const bits = $('confetti'); for (let i = 0; i < 44; i++) bits.appendChild(document.createElement('i'));
function confetti() {
  const L = [...bits.children]; L.forEach((b, i) => { const a = Math.random() * 6.28, r = 60 + Math.random() * gh * 0.75; b.className = ''; b.style.cssText = `background:${['#ffd23a', '#ff4257', '#35d39a', '#2f8bff', '#ff8a1a', '#ffffff'][i % 6]};--x:${Math.round(Math.cos(a) * r * 1.4)}px;--y:${Math.round(Math.sin(a) * r * 0.7 - gh * 0.12)}px;--r:${Math.round(Math.random() * 900 - 450)}deg;animation-delay:${Math.round(Math.random() * 90)}ms`; });
  void bits.offsetWidth; for (const b of L) b.className = 'go'; // (화면 계산은 한 번만)
}
let foundAt = -1e9, subEnd = 0; // subEnd: 숨는 시간에 술래가 나가서 대신 술래가 됐다고 알리는 글이 끝날 때
function onEvent(e) {
  if (!my) return; const mine = e.id === my.id, o = mine ? null : others.get(e.id);
  if (e.k === 'morph') { if (mine) { setAs(e.as, e.rot || 0); me.morphCd = P.MORPH_CD; sfx.morph(); vibe([20, 30, 40]); puffAt(me.x, me.y, me.z, e.as); coach.did('morph'); } else if (o && o.on && mode !== 'seek') heard(o.x, o.y, o.z, 14).morph(); } // (찾는 동안에는 남의 변신 소리를 안 냄: 어디서 변신했는지 새지 않게)
  else if (e.k === 'unmorph') { if (mine) { if (me.as >= 0) puffAt(me.x, me.y, me.z, me.as); setAs(-1, 0); me.morphCd = P.MORPH_CD; sfx.unmorph(); } else if (o && o.on && mode !== 'seek') heard(o.x, o.y, o.z, 14).unmorph(); }
  else if (e.k === 'rot') { if (mine) { if (Math.abs(wrap(e.rot - me.rot)) > ROT * 1.5) me.rot = e.rot; } }
  else if (e.k === 'warn') { me.warnEnd = performance.now() + P.NOISE_WARN * 1000; sfx.tickle(); vibe([25, 60, 25]); coach.show('sneeze'); }
  else if (e.k === 'noise') onNoise(e, mine);
  else if (e.k === 'poke') { if (mine) { if (missT) toast(`<small>${missT}</small>`, '#fff', 1100); } else if (o && o.on) heard(o.x, o.y, o.z, 16).poke(); }
  else if (e.k === 'wrong') {
    if (mine) { me.stun = me.stunMax = e.sec || P.STUN; me.shake = 1; me.want = 0; hush(); sfx.wrong(); flash('#ff4257'); vibe([120, 50, 120]); const it = ye(TYPES[e.type] ? TYPES[e.type].name : '물건'); $('dingT').textContent = me.stun > P.STUN + 0.1 ? `${it}. 또 틀려서 ${Math.round(me.stun)}초!` : '그냥 ' + it; } else { if (o && o.on) heard(o.x, o.y, o.z, 22).wrong(); feed(`${tag(e.id)} 땡!`); }
  } else if (e.k === 'found') {
    const what = e.as >= 0 && TYPES[e.as] ? TYPES[e.as].name : ''; puffAt(e.x, e.y, e.z, e.as);
    if (mine) { $('caughtT').textContent = '들켰어요!'; $('caughtBy').innerHTML = `${tag(e.by)} 술래가 찾았어요`; foundAt = performance.now(); setRole('turn'); }
    else if (e.by === my.id) { confetti(); sfx.found(); flash('#ffd23a'); vibe([40, 30, 40, 30, 120]); toast(`찾았다! ${esc(nameOf(e.id))}<small>${what ? ro(what) + ' 변신해 있었어요 · ' : ''}+${P.PT_FIND}점</small>`, '#ffd23a', 2300); }
    else { heard(e.x, e.y, e.z).found(); feed(`${tag(e.by)} → ${tag(e.id)} 찾음`); const knows = me.role === 'hide' && o && Math.hypot(o.sawX - me.x, o.sawZ - me.z) < 2 && Math.abs(o.sawY - me.y) < 1.5; // 내가 지금 있는 자리를 그 사람이 봤음
      if (me.role === 'hide' && e.left === 1) toast(`나만 남았어요!<small>${knows ? `${esc(nameOf(e.id))}도 내 자리를 봤어요. 옮겨요!` : '끝까지 버텨요'}</small>`, '#ffd23a', knows ? 2800 : 2000); else if (knows) toast(`${esc(nameOf(e.id))}도 이제 술래예요<small>내 자리를 봤어요. 옮겨요!</small>`, '#ffd23a', 2800); }
  } else if (e.k === 'last') { toast('마지막 30초!<small>재채기가 잦아져요</small>', '#ffd23a', 2200); sfx.last(); vibe([60, 60, 60]); }
  else if (e.k === 'end') { spots = e.spots; rows = e.rows; allFound = e.why === 'all'; lostAll = e.why === 'gone'; if (allFound) cardAt = performance.now() + 2300; // (마지막 사람을 찾은 순간을 보여 주고 나서 결과)
    const r = rows && rows.find((q) => q.id === my.id); if (allFound ? isSeek() : r && spots.some((q) => q.id === my.id && q.alive)) sfx.win(); else sfx.lose(); card(); }
  else if (e.k === 'over') { rows = e.rows; mode = 'over'; card(); }
  else if (e.k === 'role' && mine) { if (e.role === 'turn' && me.role !== 'turn') standIn(); if (e.role === 'seek' && mode === 'hide') { subEnd = performance.now() + 5000; $('toast').classList.remove('on'); vibe([60, 40, 60]); } setRole(e.role); }
}

// 재채기 · 휘파람: 소리가 난 쪽을 화면 가운데를 두른 부채꼴로, 어디쯤인지는 글자로 (술래에게만)
const arcs = [...document.querySelectorAll('.arc')].map((el) => { const w = (r, a, t) => { const x = Math.sin(a) * r, y = -Math.cos(a) * r; return `<path d="M${-x} ${y}A${r} ${r} 0 0 1 ${x} ${y}" stroke-width="${t}"/>`; }; el.innerHTML = `<svg viewBox="-50 -50 100 100">${w(36, 0.2, 3)}${w(41.5, 0.27, 3.4)}${w(47.5, 0.33, 3.8)}</svg>`; return { el, end: 0, x: 0, z: 0, a: 9 }; }); let arcN = 0, lineN = 0;
const lines = [...$('noise').children].map((el) => ({ el, end: 0 }));
function onNoise(e, mine) {
  const w = e.kind === 'whistle';
  if (mine) { me.warnEnd = 0; if (w) { sfx.whistle(); if (e.pt) feed(`<b style="color:var(--gold)">+${e.pt}</b> 휘파람`); } else { sfx.sneeze(); me.kick = 1; vibe(70); toast('에취!', '#fff', 1000); } return; }
  const s = heard(e.x, e.y, e.z, 60); if (w) s.whistle(); else s.sneeze(); if (!isSeek() || mode !== 'seek') return;
  const t = performance.now(), a = arcs[arcN++ % arcs.length]; a.x = e.x; a.z = e.z; a.end = t + NOISE_SHOW; a.a = 9; a.el.classList.add('on'); a.el.style.opacity = 1;
  const l = lines[lineN++ % lines.length], up = R.levelOf(e.y) - R.levelOf(me.y); l.end = t + NOISE_SHOW; l.el.innerHTML = `${esc(e.area)}에서 ${w ? '휘파람!' : '에취!'}${up ? `<u>${up > 0 ? '▲ 위층' : '▼ 아래층'}</u>` : ''}`; vibe(25);
}
function clearNoise() { for (const a of arcs) if (a.end) { a.end = 0; a.el.classList.remove('on'); a.el.style.opacity = 0; } for (const l of lines) if (l.end) { l.end = 0; l.el.textContent = ''; } }
function noiseFrame(t) {
  for (const a of arcs) { if (!a.end) continue; if (t > a.end) { a.end = 0; a.el.classList.remove('on'); a.el.style.opacity = 0; continue; } if (t > a.end - 400) a.el.style.opacity = ((a.end - t) / 400).toFixed(2); const r = Math.round(-wrap(Math.atan2(a.x - me.x, a.z - me.z) - me.yaw) * 57.3); if (r !== a.a) { a.a = r; a.el.style.transform = `rotate(${r}deg)`; } }
  for (const l of lines) if (l.end && t > l.end) { l.end = 0; l.el.textContent = ''; }
}

function onState(m) {
  state = m; people.clear(); for (const [id, c, n] of m.gone || []) { colors.set(id, c); if (n) names.set(id, n); } for (const p of m.players) { people.set(p.id, p); colors.set(p.id, p.color); names.set(p.id, p.name); }
  for (const [id, o] of others) { const p = people.get(id); if (!p || p.name !== o.name || p.color !== o.color || (my && id === my.id)) dropOther(id); } // (이름 · 색이 바뀌면 다시 만듦)
  if (built !== null && !job && ready && wantLite() !== built && mode === 'lobby') build(); // (큰 화면에서 '가벼운 그래픽'을 바꿈)
  $('who').innerHTML = m.players.map((p) => `<span class="${my && p.id === my.id ? 'me' : ''}"><i class="blob" style="background:${p.color}"></i>${esc(p.name)}</span>`).join('');
  $('lobby').innerHTML = `${m.players.length}명 모였어요<small>${canMorph() ? '시작할 때까지 변신을 연습해 봐요' : '시작할 때까지 둘러봐요'}</small>`; if (mode === 'over') card();
}

// ---------- 결과 ----------
const isAfter = () => (mode === 'reveal' && !cardAt) || mode === 'over'; // 판이 끝나고 내 둘레를 도는 카메라 (마지막 사람을 찾은 순간은 눈앞 그대로 보고 나서)
let cardOf = ''; let cardAt = 0, cardW = 0, allFound = false, lostAll = false; // 결과를 띄울 때 · 결과 카드 너비(px) · 숨은 사람을 모두 찾은 판인지 · 숨은 사람의 연결이 끊겨서 끝난 판인지
const secs = (t) => { t = Math.round(t); return (t >= 60 ? Math.floor(t / 60) + '분 ' : '') + t % 60 + '초'; }; // (큰 화면과 같은 숫자가 나오게 반올림)
function card() {
  const el = $('over'), last = mode === 'over'; cardW = Math.min(430, gw * 0.62) + 14; if ((mode !== 'reveal' && !last) || performance.now() < cardAt) return el.classList.remove('on');
  const rk = (rows || (last && state && state.last && state.last.rows) || []).slice().sort((a, b) => a.rank - b.rank || b.score - a.score), mine = my && rk.find((r) => r.id === my.id); let h = '';
  if (last) {
    const win = mine && mine.rank === 1; h = `<small>${rk.length ? esc(rk.filter((r) => r.rank === 1).map((r) => nameOf(r.id)).join(' · ')) + ' 우승' : ''}</small><h2 style="color:${win ? 'var(--gold)' : '#fff'}">${win ? '1등이에요!' : mine ? mine.rank + '등' : '경기 끝'}</h2><p>${mine ? mine.score + '점 · ' : ''}큰 화면에서 다시 할 수 있어요</p>`
      + rk.map((r) => `<div class="r${my && r.id === my.id ? ' me' : ''}"><u>${r.rank}</u><i class="blob" style="background:${colorOf(r.id)}"></i><span class="nm">${esc(nameOf(r.id))}</span><span class="p">${r.score}점</span></div>`).join('');
  } else {
    const isMe = (q) => my && q.id === my.id, s = (spots || []).slice().sort((a, b) => isMe(b) - isMe(a) || (b.alive ? 1e6 : b.t || 0) - (a.alive ? 1e6 : a.t || 0)), all = s.length && s.every((q) => !q.alive);
    h = `<small>${round && round.n ? round.n + '번째 판' : '판'} 끝</small><h2>${lostAll ? '연결이 끊겨서 끝났어요' : all ? '모두 찾았어요!' : s.length ? `${s.filter((q) => q.alive).length}명이 끝까지 숨었어요` : '다음 판을 준비해요'}</h2>${mine ? `<p>이번 판에 얻은 점수 <b style="color:var(--gold)">+${mine.gain}점</b>${mine.finds ? ` · ${mine.finds}명 찾음` : ''}</p>` : ''}`
      + (s.length ? '<div class="hd">여기 숨어 있었어요</div>' : '') + s.map((q) => { const pic = q.as >= 0 ? picOf(q.as) : ''; return `<div class="r spot${my && q.id === my.id ? ' me' : ''}"><div class="im">${pic ? `<img src="${pic}" alt="">` : svg('sit')}</div><div class="tx"><div><b style="color:${colorOf(q.id)}">${esc(nameOf(q.id))}</b>${q.as >= 0 ? ` · ${TYPES[q.as].name}` : ''}</div><div>${esc(W && q.place === W.map.outName ? R.areaOf(W, q.x, q.y, q.z) : q.place || '')}</div></div>${q.alive ? '<em class="live">끝까지<br>숨음!</em>' : q.off ? '<em>중간에<br>나감</em>' : `<em>${q.t != null ? secs(q.t) + ' 만에<br>' : ''}${q.by ? esc(nameOf(q.by)) : '들킴'}</em>`}</div>`; }).join('')
      + (rk.length ? '<div class="hd">지금까지 순위</div>' : '') + rk.map((r) => `<div class="r${my && r.id === my.id ? ' me' : ''}"><u>${r.rank}</u><i class="blob" style="background:${colorOf(r.id)}"></i><span class="nm">${esc(nameOf(r.id))}</span><span class="d">${r.gain ? '+' + r.gain : ''}</span><span class="p">${r.score}점</span></div>`).join('');
  }
  const top = cardOf === mode ? $('overIn').scrollTop : 0; cardOf = mode; $('overIn').innerHTML = h; $('overIn').scrollTop = top; el.classList.add('on');
}

// ---------- 처음 하는 사람에게 한 줄 도움말: 알맞은 때에 하나씩, 해 보면 사라짐. 한 번 익힌 것은 다시 안 나옴 (설정에서 다시 볼 수 있음) ----------
const coach = {
  L: [ // when: 띄울 때, need: 이만큼 하면 익힌 것, auto: 이 시간(초)만 보여 주면 됨
    { k: 'move', need: 3, el: 'base', when: () => !stuck() && me.as < 0, t: PC ? '<b>W A S D</b>로 걸어 봐요' : '<b>왼쪽 엄지</b>로 걸어 봐요' },
    { k: 'look', need: 2, el: null, when: () => !stuck(), t: PC ? '<b>마우스</b>로 둘러봐요' : '<b>오른쪽</b>을 밀어 둘러봐요' },
    { k: 'morph', need: 1, el: 'b1', when: () => !stuck() && me.role === 'hide' && me.as < 0 && canMorph(), t: '물건을 가운데에 두고 <b>변신</b>을 눌러요' },
    { k: 'spin', need: 1, auto: 7, el: 'b1', when: () => me.as >= 0 && me.role === 'hide' && !stuck(), t: '<b>돌리기</b>로 방향을 맞춰요. 가만히 있으면 진짜 물건 같아요' },
    { k: 'sneeze', auto: 6, hold: true, when: () => me.role === 'hide' && mode === 'seek', t: '재채기하면 술래가 <b>방향</b>을 알아요. 불안하면 자리를 옮겨요' },
    { k: 'whistle', need: 1, auto: 7, el: 'b3', when: () => coach.done.has('sneeze') && me.role === 'hide' && mode === 'seek' && !stuck() && me.whistleCd <= 0, t: `심장이 뛸 때 <b>휘파람</b>을 불면 +${P.PT_WHISTLE}점! 대신 술래가 방향을 알아요` },
    { k: 'find', need: 1, el: 'b1', when: () => me.role === 'seek' && mode === 'seek' && !stuck(), t: () => `${canMorph() ? '수상한 물건을' : '숨은 사람을'} 가운데에 두고 <b>찾았다!</b>` },
  ],
  done: new Set(store.get('hide_coach').split(',').filter(Boolean)), now: null, t: 0, got: {}, rest: 1.5, // rest: 다음 도움말까지 쉬는 시간
  save() { store.set('hide_coach', [...this.done].join(',')); },
  did(k, v = 1) { // 아직 안 띄운 것도 이미 해 봤으면 익힌 것으로 (아는 사람에게는 안 나옴)
    if (this.done.has(k)) return; const s = this.L.find((q) => q.k === k), n = this.got[k] = (this.got[k] || 0) + v; if (!s || !s.need || n < s.need) return;
    if (this.now === s) { sfx.ui(); this.end(true); } else { this.done.add(k); this.save(); }
  },
  end(ok) { const s = this.now; if (!s) return; if (ok) { this.done.add(s.k); this.save(); } this.now = null; this.rest = ok ? 1.2 : 12; $('hint').classList.remove('on'); root.classList.remove('busy'); if (s.el) $(s.el).classList.remove('tip'); },
  put(s) { this.now = s; this.t = 0; $('hint').innerHTML = typeof s.t === 'function' ? s.t() : s.t; $('hint').classList.add('on'); root.classList.add('busy'); if (s.el) $(s.el).classList.add('tip'); },
  show(k) { const s = this.L.find((q) => q.k === k); if (!s || this.done.has(k)) return; this.end(false); this.put(s); }, // 일이 일어난 바로 그때 띄우는 것 (재채기)
  tick(dt) {
    const s = this.now; if (s) { this.t += dt; if (!s.when()) this.end(this.t > 3 && !!s.auto); else if (s.auto && this.t > s.auto) this.end(true); else if (this.t > 20) this.end(false); return; }
    if ((this.rest -= dt) > 0) return; const q = this.L.find((c) => !c.hold && !this.done.has(c.k) && c.when()); if (q) this.put(q); else this.rest = 0.4;
  },
  again() { this.end(false); this.done.clear(); this.got = {}; this.save(); this.rest = 0.3; },
};

// ---------- 글자 · 버튼 (바뀐 것만 고침) ----------
const was = {}, set = (k, v, f) => { if (was[k] !== v) { was[k] = v; f(v); } }, cls = (el, c, v) => set(el + '.' + c, !!v, (x) => (el === 'game' ? root : $(el)).classList.toggle(c, x)), text = (el, v) => set(el, v, (x) => { $(el).textContent = x; });
const TIPS = ['재채기 소리가 나면 노란 물결이 그쪽을 가리켜요', '엉뚱한 물건을 찌르면 땡! 자꾸 틀리면 더 오래 멈춰요', '덤불 속과 책상 뒤도 살펴봐요', '찾은 사람은 술래가 되어 함께 찾아요'], TIPS_M = [...TIPS, '스르륵 움직이는 물건은 사람이에요', '혼자 어색하게 놓인 물건을 의심해 봐요']; let tipN = Math.floor(Math.random() * 6); // TIPS_M: 물건 변신을 켰을 때
function btn(id, d) { // d = { pic, txt, ok, dim, k } · null이면 숨김. k: 다시 누를 수 있을 때까지 (0~1)
  cls(id, 'off', !d); if (!d) return; set(id + 'p', d.pic, (v) => { $(id).firstElementChild.innerHTML = v; }); set(id + 't', d.txt, (v) => { $(id).children[1].innerHTML = v; }); cls(id, 'ok', d.ok); cls(id, 'dim', d.dim); cls(id, 'cool', d.k > 0); set(id + 'k', Math.round((d.k || 0) * 40) / 40, (v) => $(id).style.setProperty('--k', v));
}
const B1 = { pic: '', txt: '', ok: false, dim: false, k: 0 }, B2 = { ...B1 }, B3 = { ...B1 }, put = (b, pic, txt, ok, dim, k) => { b.pic = pic; b.txt = txt; b.ok = ok; b.dim = dim; b.k = k; return b; };
const PIC = { find: svg('find'), turn: svg('turn'), stand: svg('stand'), sit: svg('sit'), whistle: svg('whistle'), morph: svg('morph') };
let secWas = -1, areaT = 0, areaWas = '', areaOff = 0, heartT = 0, heartK = 0;
function ui(dt, t) {
  const L = left(), sec = Math.ceil(L), seek = isSeek(), play = mode === 'hide' || mode === 'seek', shut = eyesShut() && ready, caught = me.role === 'turn' && (mode === 'seek' || (mode === 'reveal' && t < cardAt)), after = mode === 'reveal' || mode === 'over';
  if (!ready || seenN < 3 || !me.on) text('waitT', play ? (mode === 'hide' ? `${round && round.n ? round.n + '번째 판 · ' : ''}숨는 시간 ${sec}초` : `찾는 중 · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} 남음`) : mode === 'lobby' ? `${state ? state.players.length : 1}명 모였어요` : '다음 판을 기다려요');
  else if (!$('wait').classList.contains('off')) { $('wait').classList.add('off'); setTimeout(() => { if (ready) $('wait').classList.add('gone'); }, 500); }
  const as = play && me.role === 'hide' ? me.as : -1; cls('game', 'seek', seek); cls('game', 'hear', lines.some((l) => l.end)); cls('game', 'wait', me.role === 'wait'); cls('game', 'noctl', !ready || !me.on || shut || caught || after || me.role === 'wait');
  text('badgeT', mode === 'lobby' ? '대기실' : me.role === 'wait' ? '다음 판부터 함께해요' : seek ? '술래' : as >= 0 ? TYPES[as].name : '숨는 사람'); text('badgeN', play && round && round.n && as < 0 ? `${round.n}/${round.of}판` : ''); set('bi', seek ? '#i-find' : '#i-sit', (v) => $('badgeI').setAttribute('href', v));
  set('badgeP', as >= 0 ? picOf(as) : '', (v) => { $('badgeP').hidden = !v; if (v) $('badgeP').src = v; }); // (벽에 붙어 내 물건이 안 보일 때도 지금 무엇인지 보이게)
  // 시간
  cls('time', 'hide', mode === 'hide'); cls('time', 'last', mode === 'seek' && L <= P.LAST); set('timeOn', play && !shut, (v) => { $('time').style.display = v ? '' : 'none'; });
  text('clock', mode === 'hide' ? String(sec) : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`); set('leftH', mode === 'hide' ? '숨으세요!' : hidden + '|' + seek, (v) => { $('left').innerHTML = v === '숨으세요!' ? v : `숨은 사람 <em>${hidden}</em>`; });
  if (sec !== secWas) { secWas = sec; if (play && sec > 0 && sec <= (mode === 'hide' ? 3 : 5) && !caught) sfx.tick(); if (shut) { text('eyesN', String(sec)); if (sec % 5 === 0 || !$('eyesT').firstChild) { const T = canMorph() ? TIPS_M : TIPS; $('eyesT').innerHTML = `<span>${T[tipN++ % T.length]}</span>`; } } }
  cls('eyes', 'on', shut); if (shut) text('eyesP', t < subEnd ? '이번엔 술래! 술래가 나가서 대신 맡아요' : `눈을 꼭 감고 세는 중이에요${zoneName() ? ` · 이번 판은 ${zoneName()} 쪽만` : ''}`); cls('lobby', 'on', mode === 'lobby');
  cls('caught', 'on', caught); if (caught) { text('caughtN', String(clamp(Math.ceil((me.turnEnd - t) / 1000), 1, 3))); cls('caught', 'end', mode === 'reveal'); } if (cardAt && t > cardAt) { cardAt = 0; card(); }
  if (!ready || !me.on) return;
  // 조준점 · 땡
  const cross = me.as < 0 && !stuck() && (seek ? mode === 'seek' : canMorph()); cls('cross', 'off', !cross); cls('cross', 'get', !!aimAt && cross && (seek || me.morphCd <= 0)); const ding = me.stun > 0 && seek && mode === 'seek'; cls('stun', 'on', ding); cls('ding', 'on', ding && me.stun > me.stunMax - 1.8); if (ding) set('stunK', Math.round(me.stun / me.stunMax * 100), (v) => { $('stunR').style.strokeDashoffset = 100 - v; });
  // 버튼
  if (seek) { btn('b1', put(B1, PIC.find, '찾았다!', !!aimAt && me.cd <= 0 && me.stun <= 0, false, me.stun > 0 ? me.stun / me.stunMax : me.cd > 0 ? me.cd / P.POKE : 0)); btn('b2', null); btn('b3', null); }
  else {
    if (me.as >= 0) { btn('b1', put(B1, PIC.turn, '돌리기', false, false, 0)); btn('b2', put(B2, PIC.stand, '풀기', false, false, 0)); }
    else if (!canMorph()) { btn('b1', put(B1, me.low ? PIC.stand : PIC.sit, me.low ? '일어서기' : '앉기', false, false, 0)); btn('b2', null); }
    else { const i = aimAt ? aimAt.type : -1, a = TYPES[i], pic = a && picOf(i); if (a && me.morphCd <= 0) btn('b1', put(B1, pic ? (was['pic' + i] || (was['pic' + i] = `<img src="${pic}" alt="">`)) : PIC.morph, `${a.name}<br>변신`, true, false, 0)); else btn('b1', put(B1, PIC.morph, '변신', false, true, me.morphCd / P.MORPH_CD)); btn('b2', put(B2, me.low ? PIC.stand : PIC.sit, me.low ? '서기' : '앉기', false, false, 0)); }
    btn('b3', mode === 'seek' || mode === 'lobby' ? put(B3, PIC.whistle, danger > 0 ? `휘파람<br><span class="plus">+${P.PT_WHISTLE}</span>` : '휘파람', false, false, me.whistleCd / P.WHISTLE_CD) : null);
  }
  // 재채기 알림
  const w = me.warnEnd > t && me.role === 'hide' && mode === 'seek' ? (me.warnEnd - t) / 1000 : 0; cls('warn', 'on', w > 0); if (w > 0) { text('warnT', `${Math.ceil(w)}초 뒤 재채기!`); set('warnK', Math.round(w / P.NOISE_WARN * 60), (v) => { $('warnR').style.strokeDashoffset = 100 - v / 60 * 100; }); }
  noiseFrame(t); cls('hid', 'on', me.bush >= 0 && me.as < 0 && !seek && !after);
  // 어디인지: 바뀔 때만 잠깐
  if ((areaT -= dt) < 0) { areaT = 0.35; let n = R.placeOf(W, me.x, me.y, me.z); if (n === W.map.outName) n = R.areaOf(W, me.x, me.y, me.z); if (n !== areaWas) { areaWas = n; areaOff = t + 2400; $('area').textContent = n; } } cls('area', 'on', t < areaOff && !shut && !after && mode !== 'lobby');
  // 술래가 가까우면 심장이 뜀
  if (danger > 0 && (heartT -= dt) <= 0) { heartT = lerp(1.05, 0.46, danger); heartK = 1; sfx.heart(danger); vibe(danger > 0.55 ? [45, 90, 35] : 30); } heartK = Math.max(0, heartK - dt * 2.2); set('heart', danger > 0 ? Math.round((0.18 + danger * 0.42 + heartK * (0.12 + danger * 0.26)) * 50) / 50 : 0, (v) => { $('heart').style.opacity = v; });
  coach.tick(dt);
}

// ---------- 카메라 ----------
let sway = 0, spin = 0, shift = 0; const SHRUB = { x: 0, y: 0, z: 0, r: 1, h: 2.2 }; // SHRUB: 덤불 하나 (잎이 무성한 만큼)
// 축에서 카메라까지 얼마나 트였는지: 가운데와 양옆 세 줄기 중 가장 짧은 것 (옆 벽이 화면을 가리지 않게)
function room3(x, y, z, dx, dy, dz, want) {
  let m = R.cast(view, x, y, z, dx, dy, dz, want + 0.3) - 0.24; const h = Math.hypot(dx, dz) || 1, w = 0.26 / h;
  if (y < 3) for (let i = 0; i < map.bushes.length; i++) if (i !== me.bush) { const b = map.bushes[i]; SHRUB.x = b.x; SHRUB.z = b.z; SHRUB.r = b.r; m = Math.min(m, R.rayCyl(x, y, z, dx, dy, dz, SHRUB, 0) - 0.24); }
  for (const s of [-w, w]) { const a = dx * want - dz * s, b = dy * want, c = dz * want + dx * s, l = Math.hypot(a, b, c) || 1, t = R.cast(view, x, y, z, a / l, b / l, c / l, l + 0.05); if (t < l) m = Math.min(m, t * want / l - 0.1); }
  return clamp(m, 0, want);
}
function placeCamera(dt, T) {
  const e = 1 - Math.exp(-11 * dt), after = isAfter(); me.eye = lerp(me.eye, me.low ? P.SIT_EYE : P.EYE, e); me.tp += clamp((me.as >= 0 || after ? 1 : 0) - me.tp, -dt * 3.6, dt * (after ? 1.4 : 3.6));
  me.shake = Math.max(0, me.shake - dt * 1.7); me.kick = Math.max(0, me.kick - dt * 3.2); spin = after ? spin + dt * 0.16 : 0; if (after && !looks.size) me.pitch = lerp(me.pitch, -0.26, 1 - Math.exp(-2.5 * dt)); // (판이 끝나면 내 둘레를 천천히 돎)
  const run = Math.min(1, Math.hypot(me.vx, me.vz) / P.V_HIDE) * (1 - me.tp), y = me.y + me.dip, sh = me.shake * me.shake, k = me.tp * me.tp * (3 - 2 * me.tp), yaw = me.yaw + spin, pitch = me.pitch;
  let tilt = 0, px = me.x, pz = me.z, py = y + me.eye + Math.abs(Math.sin(me.bob)) * 0.05 * run;
  if (k > 0) { // 물건일 때 · 판이 끝났을 때: 내 위쪽을 축으로 뒤에서 봄. 벽에 막히면 그만큼 다가오고 축이 높아짐 (내 물건 속으로 안 들어가게)
    const far = after && me.as < 0 ? 3.5 : BACKOFF, h = me.as >= 0 ? TYPES[me.as].h * 0.85 : 1.15, up = LIFT * (1 - clamp(me.back / (far * 0.75), 0, 1)); py = lerp(py, y + h + up + 0.06, k); const cp = Math.cos(pitch), dx = -Math.sin(yaw) * cp, dy = -Math.sin(pitch), dz = -Math.cos(yaw) * cp, want = far * k, hit = room3(px, py, pz, dx, dy, dz, want);
    me.back = hit < me.back ? lerp(me.back, hit, 1 - Math.exp(-30 * dt)) : lerp(me.back, hit, 1 - Math.exp(-7 * dt)); px += dx * me.back; py = Math.max(py + dy * me.back, me.y + 0.12); pz += dz * me.back;
    if (me.as >= 0) tilt = TILT * k * (1 - clamp(me.back / 1.2, 0, 1)); // (등을 벽에 붙여도 내 물건이 화면 아래쪽에 보이게)
  } else me.back = 0;
  const want = after && $('over').classList.contains('on') ? cardW / 2 * (swap() ? -1 : 1) : 0; if (shift || want) { shift = Math.abs(want - shift) < 1 ? want : lerp(shift, want, 1 - Math.exp(-4 * dt)); if (shift) camera.setViewOffset(gw, gh, shift, 0, gw, gh); else camera.clearViewOffset(); } // (결과가 한쪽을 덮으니 가운데를 남는 쪽으로 옮김)
  camera.position.set(px, py, pz); const q = Math.sin(me.kick * 3.1) * -0.14;
  camera.rotation.set(pitch - tilt + q + Math.sin(T * 61) * 0.05 * sh, yaw + Math.PI + Math.sin(T * 47) * 0.04 * sh, Math.sin(me.bob) * 0.006 * run + Math.sin(T * 53) * 0.07 * sh); camera.updateMatrixWorld();
  // 술래의 돋보기: 달리면 흔들리고, 무언가 닿으면 살짝 들고, 누르면 앞으로 콕
  hand.visible = me.role === 'seek' && me.on && k < 0.05; if (!hand.visible) return;
  me.poke = Math.max(0, me.poke - dt * 3.4); const jab = Math.sin(Math.min(1, me.poke) * Math.PI), w = Math.sin(me.bob) * 0.03 * run; sway = lerp(sway, aimAt && me.stun <= 0 ? 1 : 0, e);
  hand.position.set(0.27 - jab * 0.13, -0.36 + w + sway * 0.045 + jab * 0.12, -0.6 - sway * 0.04 - jab * 0.22); hand.rotation.set(0.22 - jab * 0.35, 0.2, 0.14);
}

// ---------- 매 화면 ----------
let lastT = performance.now(); const WAITS = ['stun', 'cd', 'morphCd', 'whistleCd', 'wait']; // 줄어드는 시간들 (초)
function frame(now) {
  requestAnimationFrame(frame); const ms = now - lastT; if (ms < half) return; lastT = now; if (!my || window.__hold) return; const dt = Math.min(0.15, Math.max(0, ms / 1000)); clock.tick(dt);
  if (ready && W && me.on && clock.off !== null) draw(dt, now / 1000, ms); ui(dt, performance.now());
}
function draw(dt, T, ms) {
  drawnAt = T * 1000; keyMove(); drawOthers(dt); me.mv = 0;
  for (const k of WAITS) if (me[k] > 0) me[k] = Math.max(0, me[k] - (ms === undefined ? dt : ms / 1000)); // (느린 폰이나 잠깐 멈춘 폰에서도 진짜 시간대로)
  for (let q = dt; q > 1e-6; q -= 0.05) moveMe(Math.min(q, 0.05)); me.bush = R.bushAt(W, me.x, me.z, me.y); aim(); sendPos(); placeCamera(dt, T); puff.tick(dt);
  const dark = eyesShut() && left() > 1.5; if (dark) { qt.skip = drawnAt + 600; return; } // (눈을 감고 있는 동안은 안 그림: 배터리. 눈뜨기 직전부터 미리 그려 둠)
  if (ms !== undefined) tune(ms, drawnAt); if (C) C.tick(dt); if (S) S.tick(camera);
  renderer.autoClear = true; renderer.render(scene, camera); if (hand.visible) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(front, handCam); } if (seenN < 9) seenN++;
}

// ---------- 조작: 왼쪽 엄지 = 스틱, 오른쪽 엄지 = 둘러보기, 버튼은 누르는 순간 바로, 누른 채 밀면 둘러보기 ----------
const input = { x: 0, y: 0 }, looks = new Map(), keys = {}; let stick = null, sens = Number(store.get('hide_sens')) || 1, kb = false;
const swap = () => root.classList.contains('swap');
function local(e) { return rotated ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY }; } // 화면 좌표 → 게임 화면 안의 좌표
function placeStick(x, y, dx, dy) { const b = $('base').style; b.left = x + 'px'; b.top = y + 'px'; $('knob').style.transform = `translate(${dx}px,${dy}px)`; }
function restStick() { if (!stick) placeStick(swap() ? gw - 106 : 106, gh - 100, 0, 0); }
function look(dx, dy, k) { if (!me.on || !ready || eyesShut() || me.role === 'turn') return; const z = k * sens; coach.did('look', Math.abs(dx * z)); me.yaw = wrap(me.yaw - dx * z); me.pitch = clamp(me.pitch - dy * z, me.as >= 0 ? -1.35 : -PITCH, me.as >= 0 ? 0.7 : PITCH); }
const BTN = { b1: act1, b2: act2, b3: act3 };
root.addEventListener('touchstart', (e) => { if (!e.target.closest('button, .card')) e.preventDefault(); }, { passive: false }); // (사파리의 '옆으로 밀어 뒤로 가기'를 막음: 눕혀 그린 화면에서는 스틱을 앞으로 미는 것이 바로 그 손짓)
root.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.cover .card') || e.target.closest('button') || e.target.closest('#menu')) return; e.preventDefault();
  if (PC && e.pointerType === 'mouse') { if (document.pointerLockElement === root) { if (e.button === 0) act1(); else act2(); } else if (root.requestPointerLock && !$('over').classList.contains('on') && ready) { const r = root.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } return; }
  const p = local(e), b = e.target.closest('.btn'); try { root.setPointerCapture(e.pointerId); } catch { /* 일부 브라우저 */ }
  if (b) { b.classList.add('down'); looks.set(e.pointerId, { x: p.x, y: p.y, b }); BTN[b.id](); return; }
  if (!stick && !stuck() && (swap() ? p.x > gw * 0.55 : p.x < gw * 0.45)) { stick = { id: e.pointerId, x: p.x, y: p.y }; placeStick(p.x, p.y, 0, 0); return; }
  looks.set(e.pointerId, { x: p.x, y: p.y });
});
root.addEventListener('pointermove', (e) => {
  const l = looks.get(e.pointerId); if (!l && !(stick && e.pointerId === stick.id)) return; const p = local(e);
  if (!l) { let dx = p.x - stick.x, dy = p.y - stick.y; const d = Math.hypot(dx, dy); if (d > STICK) { dx *= STICK / d; dy *= STICK / d; } const q = Math.hypot(dx, dy) / STICK, k = q < 0.12 ? 0 : 1; input.x = dx / STICK * k; input.y = -dy / STICK * k; placeStick(stick.x, stick.y, dx, dy); return; }
  look(p.x - l.x, p.y - l.y, LOOK); l.x = p.x; l.y = p.y;
});
function up(e) { if (stick && e.pointerId === stick.id) { stick = null; input.x = input.y = 0; restStick(); return; } const l = looks.get(e.pointerId); if (l) { looks.delete(e.pointerId); if (l.b) l.b.classList.remove('down'); } if (e.type === 'pointerup' && !e.target.closest('button')) fullOnce(); }
root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
function resetInput() { stick = null; input.x = input.y = 0; for (const l of looks.values()) if (l.b) l.b.classList.remove('down'); looks.clear(); me.want = 0; for (const k in keys) keys[k] = false; restStick(); }
document.addEventListener('touchmove', (e) => { if (my && !(e.target.closest && e.target.closest('.card'))) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());
// 컴퓨터: 마우스로 둘러보고 클릭 · 스페이스 = 큰 버튼, Q(오른쪽 클릭 · C) = 둘째, E = 휘파람, WASD
document.addEventListener('mousemove', (e) => { if (document.pointerLockElement === root) look(e.movementX || 0, e.movementY || 0, MOUSE); });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== root) resetInput(); });
if (PC) root.classList.add('pc');
setInterval(() => { if (!PC) text('lockS', dozed ? '폰 설정에서 자동 잠금을 길게 해 둬요' : '폰이 잠들지 않게요'); cls('lock', 'on', ready && me.on && (PC ? document.pointerLockElement !== root && !$('over').classList.contains('on') && !eyesShut() && me.role !== 'turn' && me.stun <= 0 : (mode === 'hide' || mode === 'seek') && me.role !== 'turn' && drowsy())); }, 300);
addEventListener('keydown', (e) => { if (!my || e.target === $('name')) return; if (e.code === 'Space') e.preventDefault(); if (!e.repeat) { if (e.code === 'Space') act1(); else if (e.code === 'KeyQ' || e.code === 'KeyC') act2(); else if (e.code === 'KeyE') act3(); } keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', resetInput);
function keyMove() { const x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), y = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0); if (x || y) { input.x = x; input.y = y; kb = true; } else if (kb) { input.x = input.y = 0; kb = false; } }

// ---------- 설정 ----------
let muted = store.get('hide_mute') === '1'; if (muted) sfx.mute(true);
$('menuBtn').onclick = () => { resetInput(); paintSet(); $('menu').classList.add('on'); if (document.pointerLockElement) document.exitPointerLock(); };
$('menuX').onclick = () => $('menu').classList.remove('on');
$('coachBtn').onclick = () => { coach.again(); $('menu').classList.remove('on'); };
$('leave').onclick = () => { autoJoin = false; $('menu').classList.remove('on'); send({ t: 'leave' }); };
function paintSet() { for (const b of $('sens').querySelectorAll('button')) b.classList.toggle('on', +b.dataset.v === sens); $('sndBtn').textContent = muted ? '꺼짐' : '켜짐'; $('liteBtn').textContent = wantLite() ? '가볍게' : '보통'; $('liteBtn').disabled = !!(state && state.lite); }
for (const b of $('sens').querySelectorAll('button')) b.onclick = () => { sens = +b.dataset.v; store.set('hide_sens', sens); paintSet(); };
$('sndBtn').onclick = () => { muted = !muted; store.set('hide_mute', muted ? '1' : '0'); sfx.mute(muted); paintSet(); };
$('liteBtn').onclick = () => { liteOn = !liteOn; store.set('hide_lite', liteOn ? '1' : '0'); paintSet(); if (W && !job) { $('menu').classList.remove('on'); build(); } }; // (학교를 다시 지음. 몇 초 걸림)
if (store.get('hide_swap') === '1') root.classList.add('swap');
$('swapBtn').onclick = () => { store.set('hide_swap', root.classList.toggle('swap') ? '1' : '0'); restStick(); };
paintSet();
// 전체화면: 안드로이드 · 패드는 브라우저 기능으로(처음 누를 때 저절로). 아이폰 사파리는 '홈 화면에 추가'로 연 경우에만
const FS = (() => {
  const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen, ex = document.exitFullscreen || document.webkitExitFullscreen, alone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches), now = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const land = () => { try { const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (p && p.catch) p.catch(() => {}); } catch { /* 지원 안 함 */ } };
  return { ok: !!req, alone, now, enter() { if (!req || now()) return; try { const p = req.call(el, { navigationUI: 'hide' }); if (p && p.then) p.then(land, () => {}); else land(); } catch { /* 거절됨 */ } }, exit() { if (ex && now()) try { const p = ex.call(document); if (p && p.catch) p.catch(() => {}); } catch { /* 무시 */ } } };
})();
const touchPhone = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches); let fsTried = false;
function fullOnce() { if (fsTried || !touchPhone || FS.alone || !FS.ok) return; fsTried = true; FS.enter(); } // (전체화면은 손가락을 뗄 때만 허락됨)
$('fsRow').style.display = FS.alone || !FS.ok ? 'none' : '';
if (touchPhone) $('tip').innerHTML = '화면이 저절로 꺼지면 폰 설정에서 <b>자동 잠금</b>을 길게 해 두세요.' + (FS.ok || FS.alone ? '' : ' 아이폰 사파리는 <b>공유</b> → <b>홈 화면에 추가</b>로 만든 아이콘으로 열면 주소창 없이 전체화면이 돼요.');
$('fsBtn').onclick = () => { fsTried = true; if (FS.now()) FS.exit(); else FS.enter(); };
for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => { $('fsBtn').textContent = FS.now() ? '끄기' : '켜기'; setTimeout(layout, 150); });

window.__hide = { me, get my() { return my; }, others, input, clock, renderer, scene, camera, draw, act1, act2, act3, look, coach, onMsg, reconnect, left, get aimAt() { return aimAt; }, get W() { return W; }, get S() { return S; }, get C() { return C; }, get ready() { return ready; }, get mode() { return mode; }, get round() { return round; }, get ws() { return ws; }, get quality() { return quality; }, get jobN() { return jobN; }, get hidden() { return hidden; }, get danger() { return danger; } }; // (화면 시험용)
layout(); connect(); requestAnimationFrame(frame);
