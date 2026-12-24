// HIDE PARTY(민사고 숨바꼭질) 서버: 폰마다 1인칭 3D 화면으로 숨고 찾고, 컴퓨터는 서버 겸 큰 화면.
// - 큰 화면(이 컴퓨터): http://localhost:PORT/host
// - 폰: http://<컴퓨터 주소>:PORT/
// - 내 움직임은 내 폰이 계산해서 자리를 알려 주고(그래야 조작이 바로 먹음), 찾았는지는 서버가 정함.
// - 숫자 · 부딪힘은 public/rules.js, 판정 · 점수는 sim.js, 봇은 bots.js에 모여 있어요.
// - 숨바꼭질이라 '누구에게 무엇을 안 보내는지'가 중요함: 숨는 시간에 술래 폰에는 숨는 사람 자리를 안 보내고, 큰 화면에는 숨어 있는 사람의 자리 · 물건 · 구역을 절대 안 보냄 (아래 '화면에 보낼 것').
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { exec } = require('child_process');
const { WebSocketServer } = require('ws');
const qrcode = require('qrcode-generator');
const R = require('./public/rules.js');
const S = require('./sim.js');

const PUBLIC_DIR = path.join(__dirname, 'public');
let port = Number(process.env.PORT) || 3007;
const MAX_PLAYERS = 8;
const TICK_MS = 1000 / 60, STEP = 1 / 60;
const GONE_MS = 30000;      // 끊긴 폰을 이만큼 기다렸다가 뺌 (대기실)
const AWAY_MS = Number(process.env.AWAY_MS) || 10000;      // 판과 판 사이에 이만큼 끊겨 있으면 다음 판에서 뺌 (끊긴 폰이 술래로 뽑히지 않게). 다시 들어오면 점수는 그대로. 판 중간에 끊긴 폰은 sim.js가 알아서 '없는 사람'으로 침
const EMPTY_MS = 60000;     // 사람이 모두 끊긴 채로 이만큼 지나면 대기실로
const NET_STEPS = [[4, 33], [Infinity, 50]]; // 폰 수별로 자리를 주고받는 간격(ms). 와이파이는 보내는 '횟수'가 많으면 막혀서, 폰이 많으면 덜 자주
const NET_MS = Number(process.env.NET_MS) || 0; // (시험할 때만: NET_MS=33처럼 켜면 폰 수와 상관없이 이 간격)
const LEVELS = ['easy', 'normal', 'hard'];
const OPTS = { // 큰 화면에서 고를 수 있는 값. 이 밖의 것은 안 받음. 판 수 · 술래 수의 0 = 자동
  rounds: [0, ...R.ROUNDS], seek: [90, 120, 150, 180, 240], hide: [20, 30, 45], seekers: [0, 1, 2, 3], zone: ['auto', 'half', 'all'], morph: [true, false], lite: [true, false],
};
const BOT_NAMES = ['번개', '도토리', '망고', '콩떡', '호떡', '감자', '치즈', '모찌', '쿠키', '두부', '라떼', '젤리', '만두', '누룽지'];
const COLORS = ['#2f8bff', '#ff3d5a', '#37c95a', '#ffc21a', '#a45cff', '#ff8a1a', '#1fcfc4', '#ff6cc4'];

// ---------- 허브(party-hub) ----------
// 허브로 켜지면 HUB_URL이 넘어옴. 로그인은 허브에서 하고, 여기는 폰이 가져온 표(token)를 허브에 물어 누구인지 앎.
const HUB_URL = process.env.HUB_URL || null, HUB_PORT = Number(process.env.HUB_PORT) || 0, HUB_DIR = process.env.HUB_DIR || null;
function hubWho(token, cb) {
  if (!HUB_URL || typeof token !== 'string' || token.length < 10 || token.length > 100) return cb(null);
  let done = false; const fin = (v) => { if (!done) { done = true; cb(v); } };
  const req = http.get(HUB_URL + '/api/who?t=' + encodeURIComponent(token), (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => { try { const j = JSON.parse(b); fin(typeof j.id === 'string' ? j.id : null); } catch { fin(null); } }); });
  req.on('error', () => fin(null)); req.setTimeout(3000, () => { req.destroy(); fin(null); });
}

// 빠른 길 (party-hub/link/server.js): 자리처럼 새것이 오면 옛것은 쓸모없는 것은 이 길로 → 하나가 사라져도 뒤의 것이 기다리지 않음. 허브 없이 켰으면 없음
// (밖에서 문을 거쳐 온 폰의 진짜 주소(x-party-out)도 여기서 되돌려 놓음 → http 서버를 만들기 전에 불러야 함)
const LINK = (() => { try { return require(path.join(HUB_DIR, 'link', 'server.js')); } catch { return null; } })();
// 폰에 판 모습을 보냄. 못 받고 있는 폰에는 건너뜀 (쌓이면 점점 더 늦어짐. 다음 것이 더 새것이라 괜찮음)
function fast(ws, s) { if (LINK) LINK.fast(ws, s); else if (ws.readyState === 1 && ws.bufferedAmount < 20000) ws.send(s); }

// ---------- 네트워크 주소 ----------
const isV4 = (a) => a.family === 'IPv4' || a.family === 4;
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces() || {})) for (const a of list || []) if (isV4(a) && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, address: a.address });
  // 맥이 인터넷 공유로 와이파이를 직접 만들면 폰들은 bridge100(보통 192.168.2.1) 쪽에 있음 → 맨 앞. (192.168.64부터는 가상 컴퓨터가 쓰는 자리라 뺌)
  // 아이폰을 USB로 꽂은 쪽(172.20.10.x)은 다른 폰이 닿을 수 없으니 뒤로. 단, en0이면 맥이 아이폰 핫스팟에 붙은 것이라 그대로
  const rank = ({ name: n, address: a }) => (/^bridge1\d\d$/.test(n) && /^192\.168\.([2-9]|[1-5]\d|6[0-3])\./.test(a) ? 0 : n === 'en0' ? 1 : a.startsWith('172.20.10.') ? 4 : /^en\d+$/.test(n) ? 2 : /^(eth|wl)/.test(n) ? 3 : 5);
  return out.sort((a, b) => rank(a) - rank(b));
}
function joinUrl() {
  const lan = lanAddresses();
  return `http://${process.env.HOST_IP || (lan[0] && lan[0].address) || 'localhost'}:${HUB_PORT || port}/`; // (허브로 켰으면 QR은 허브 주소)
}
function isLocal(req) { // 이 컴퓨터에서 연 화면인지 (큰 화면은 이 컴퓨터에서만)
  if (req.headers['x-party-out']) return false; // 허브의 문을 거쳐 온 사람 (빠른 길 부품이 없어서 진짜 주소로 못 바꿨을 때도 큰 화면 자격은 안 줌)
  const a = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (!a) return false;
  if (a === '127.0.0.1' || a === '::1') return true;
  for (const list of Object.values(os.networkInterfaces() || {})) for (const i of list || []) if (i.address === a) return true;
  return false;
}

// ---------- 사람 · 봇 ----------
// 사람도 봇도 참가자 목록에 똑같이 들어가요 (봇은 연결만 없음). 참가자 id = 판 위의 참가자 id.
const players = new Map(); // key(폰이 만든 비밀 값) → { key, id, name, color, ws, up, acct, bot, lostAt, kept }
const world = S.createWorld(JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'map.json'), 'utf8')));
const settings = { bots: 0, level: 'normal', rounds: 0, seek: R.P.SEEK, hide: R.P.HIDE, seekers: 0, zone: 'auto', morph: true, lite: false };
const hosts = new Set();
let nextId = 1;
let lastResult = null;      // 직전 경기 결과 (결과 화면 · 대기실에서 보여 줌)
let founds = [];            // 이번 판에 찾은 순서 [{ id, by, as, place }]
let replay = null;          // 이번 판 다시 보기 (판이 끝났을 때만. 큰 화면을 새로 열어도 이어서 보게)
const gone = new Map();     // 나간 사람 id → [색, 이름] (결과 · 다시 보기에 아직 나올 수 있어서)
const byId = (id) => { for (const p of players.values()) if (p.id === id) return p; return null; };
const cleanName = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
const validKey = (k) => typeof k === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(k);
const humans = () => { let n = 0; for (const p of players.values()) if (!p.bot) n++; return n; };
function freeColor() { const used = new Set([...players.values()].map((p) => p.color)); return COLORS.find((c) => !used.has(c)) || COLORS[nextId % COLORS.length]; }
function send(ws, m) { if (ws && ws.readyState === 1) ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }

function remove(p) { players.delete(p.key); gone.set(p.id, [p.color, p.name]); S.remove(world, p.id); }
// 봇 수 맞추기. 대기실에서는 고른 수대로, 경기 중에는 사람이 들어와 자리가 모자랄 때 빼기만 함
function syncBots() {
  const bots = [...players.values()].filter((p) => p.bot), lobby = world.mode === 'lobby';
  const want = Math.max(0, Math.min(settings.bots, MAX_PLAYERS - humans()));
  while (bots.length > (lobby ? want : MAX_PLAYERS - humans())) remove(lobby ? bots.pop() : spare(bots));
  while (lobby && bots.length < want) {
    const id = nextId++, used = new Set([...players.values()].map((p) => p.name)), free = BOT_NAMES.filter((n) => !used.has('🤖 ' + n));
    const b = { key: 'bot:' + id, id, name: '🤖 ' + free[Math.floor(Math.random() * free.length)], color: freeColor(), ws: null, up: true, acct: null, bot: true, lostAt: 0, kept: null };
    players.set(b.key, b); bots.push(b);
    S.add(world, id, { bot: settings.level });
  }
}
// 경기 중에 빠질 봇: 들어올 사람과 같은 편(숨는 시간이면 숨는 사람, 숨을 틈이 없거나 찾는 시간이면 술래)에서. 그 편이 하나뿐이면 다른 편에서 → 술래나 숨은 사람이 갑자기 아무도 없어지지 않게
function spare(bots) {
  const role = (p) => { const f = S.get(world, p.id); return !f ? 'wait' : f.role === 'turn' ? 'seek' : f.role; }, n = { hide: 0, seek: 0, wait: 9 }; for (const f of world.list) n[f.role === 'turn' ? 'seek' : f.role]++;
  const side = S.joinRole(world) === 'hide' ? 'hide' : 'seek', rank = (p) => { const r = role(p); return (n[r] > 1 ? 0 : 2) + (r === side || r === 'wait' ? 0 : 1); };
  let k = 0; for (let i = 1; i < bots.length; i++) if (rank(bots[i]) < rank(bots[k])) k = i;
  return bots.splice(k, 1)[0];
}
function dropPlayer(p) {
  remove(p);
  if (p.ws) { p.ws.player = null; send(p.ws, { t: 'you', id: null }); }
  if (world.mode !== 'lobby' && !humans()) return backToLobby(); // 사람이 다 나가면 대기실로
  syncBots(); pushAll();
}

// ---------- 진행 ----------
let lastReal = performance.now(), acc = 0, oops = 0;
function tick() {
  const now = performance.now(), ms = now - lastReal; lastReal = now;
  acc += Math.min(250, ms) / 1000; if (ms > 250) S.skip(world, ms - 250); // (컴퓨터가 잠깐 멈췄다 돌아오면 판은 멈춘 데서 이어 가고, 폰들이 맞춰 둔 시계는 어긋나지 않게)
  try {
    while (acc >= STEP) { acc -= STEP; S.step(world); }
    if (world.ev.length) { const l = world.ev; world.ev = []; events(l); }
    roles(); frames(now); oops = Math.max(0, oops - 0.01);
  } catch (e) { // 판 계산이 잘못돼도 서버는 계속. 자꾸 그러면 대기실로 돌아가 새로 시작
    acc = 0; world.ev.length = 0; if (oops < 3) console.error('판 계산 오류:', e && e.stack); if (++oops > 30) { oops = 0; try { backToLobby(); } catch { /* 무시 */ } }
  }
}
const clock = () => world.now + acc * 1000 + performance.now() - lastReal; // 서버 시각 (ms). world.now는 1/60초씩 뛰므로 그 사이까지 셈
setInterval(tick, TICK_MS);

// 끊긴 폰 살피기 (1초마다)
let emptyAt = 0;
setInterval(() => {
  const t = Date.now(), off = [...players.values()].filter((p) => !p.bot && !p.up);
  for (const p of off) {
    if (world.mode === 'lobby') { if (t - p.lostAt > GONE_MS) { console.log(`  - ${p.name} (연결 끊김)`); dropPlayer(p); } }
    else if (world.mode === 'reveal' && world.round < world.rounds && t - p.lostAt > AWAY_MS && S.get(world, p.id)) bench(p); // (마지막 판 뒤에는 그대로 둠: 결과에 나와야 함)
  }
  if (world.mode === 'lobby' || !off.length || off.length < humans()) emptyAt = 0; // 모두 끊긴 채로 오래면 대기실로
  else if (!emptyAt) emptyAt = t; else if (t - emptyAt > EMPTY_MS) { emptyAt = 0; backToLobby(); }
}, 1000).unref();
// 판에서만 뺌 (목록에는 '연결 끊김'으로 남음). 점수는 적어 두었다가 돌아오면 돌려줌
const KEEP = ['score', 'finds', 'lives', 'firsts', 'lastFirst'];
function bench(p) { const f = S.get(world, p.id); p.kept = {}; for (const k of KEEP) p.kept[k] = f[k]; S.remove(world, p.id); pushAll(); }
function enter(p) { // 판에 넣기 (경기 중이면 맡을 역할은 sim의 joinRole이 정함)
  S.add(world, p.id, {}); const f = S.get(world, p.id);
  if (f && p.kept && world.mode !== 'lobby') Object.assign(f, p.kept); p.kept = null; return f;
}

function prune() { for (const p of [...players.values()]) if (!p.bot && !p.up && Date.now() - p.lostAt > GONE_MS) { remove(p); console.log(`  - ${p.name} (연결 끊김)`); } }
function rules() { Object.assign(world.set, { rounds: settings.rounds, hide: Number(process.env.HIDE_SEC) || settings.hide, seek: Number(process.env.SEEK_SEC) || settings.seek, seekers: settings.seekers, zone: settings.zone, morph: settings.morph }); } // (HIDE_SEC · SEEK_SEC · REVEAL_SEC: 시험할 때만 짧게)
if (Number(process.env.REVEAL_SEC)) R.P.REVEAL = R.P.REVEAL_TOP = Number(process.env.REVEAL_SEC);
function toLobby() { prune(); rules(); founds = []; replay = null; S.toLobby(world); for (const p of players.values()) { p.kept = null; if (!S.get(world, p.id)) S.add(world, p.id, p.bot ? { bot: settings.level } : {}); } syncBots(); }
function backToLobby() { toLobby(); gone.clear(); pushAll(); } // (연습 물건 · 단계 · 자리는 sim이 'round' · 'mode' · 'spawn'으로 알려 줌)
function startMatch() {
  if (world.mode !== 'lobby' && world.mode !== 'over') return;
  if (world.mode === 'over') toLobby(); // 결과 화면에서 '다시 하기'
  if (players.size < 2) return backToLobby();
  lastResult = null; gone.clear(); founds = []; replay = null; rules();
  for (const p of players.values()) if (!p.up) S.remove(world, p.id); // 지금 끊겨 있는 폰은 빼고 시작 (술래로 뽑히면 아무도 안 찾으러 옴). 돌아오면 attach가 넣어 줌
  if (!S.startMatch(world)) return backToLobby();
  console.log(`  경기 시작: ${world.list.length}명, ${world.rounds}판`);
  pushAll();
}
const who = (id) => { const p = byId(id), g = gone.get(id); return { id, name: p ? p.name : g ? g[1] : '?', color: p ? p.color : g ? g[0] : '#888888', bot: !!(p && p.bot) }; };
// 끊겨서 판에서 빠져 있는 사람도 그때까지 모은 점수로 순위에 넣음
const finalRows = (rows) => S.rank(rows.concat([...players.values()].filter((p) => p.kept && !S.get(world, p.id)).map((p) => ({ id: p.id, score: p.kept.score, gain: 0, finds: p.kept.finds, live: p.kept.lives }))));
function finishMatch(rows) {
  const list = rows.map((r) => Object.assign(who(r.id), { score: r.score, gain: r.gain, finds: r.finds, live: r.live, rank: r.rank }));
  const top = list.filter((r) => r.rank === 1);
  lastResult = { winner: top.map((r) => r.name).join(' · '), color: top[0] ? top[0].color : '#ffffff', rows: list };
  console.log(`  경기 끝: ${lastResult.winner} 우승 (${top[0] ? top[0].score : 0}점)`);
}

// ---------- 화면에 보낼 것 ----------
const r2 = (v) => Math.round((v || 0) * 100) / 100, ms = (v) => Math.round(v || 0);
const CODE = { hide: 0, seek: 1, turn: 2 };
// 한 명: [id, 역할(0 숨음 · 1 술래 · 2 잡혀서 어질어질 · 3 땡 맞고 멈춘 술래), x, y, z, 방향, 위아래, 앉음, 변신한 물건(-1 = 내 몸), 물건 방향, 이 자리를 잰 지 몇 ms 됐는지, 태어난 번호]
// (잰 시각이 있어야 화면이 자리를 그 시각에 놓음 → 폰이 보내는 박자와 서버 박자가 어긋나거나 몇 개 빠져도 가다 서다 하지 않음)
const code = (f) => (f.role === 'seek' && f.stun > 0 ? 3 : CODE[f.role] || 0);
const out = (f, T) => [f.id, code(f), r2(f.x), r2(f.y), r2(f.z), r2(f.yaw), r2(f.pitch), f.sit ? 1 : 0, f.as, r2(f.rot), Math.max(0, T - ms(f.at)), f.s];
let frameAt = 0; // 다음에 보낼 시각
const netStep = () => { let n = 0; for (const p of players.values()) if (p.ws) n++; return NET_MS || NET_STEPS.find(([k]) => n <= k)[1]; };
function frames(now) { // 폰에만. 큰 화면에는 자리를 안 보냄
  if (now < frameAt - TICK_MS / 2) return;
  const net = netStep(); frameAt += net; if (frameAt < now) frameAt = now + net;
  const T = Math.round(clock()), on = world.list.filter((f) => f.role !== 'wait'), pack = (l) => JSON.stringify({ t: 'f', T, net, L: l.map((f) => out(f, T)) });
  let every = null, blind = null; // blind: 숨는 시간에 눈을 감은 술래용 (숨는 사람은 아예 없음)
  for (const p of players.values()) {
    if (!p.ws) continue; const f = S.get(world, p.id);
    if (world.mode === 'hide' && !(f && f.role === 'hide')) fast(p.ws, blind || (blind = pack(on.filter((q) => q.role !== 'hide')))); // (술래뿐 아니라 '숨는 사람이 아닌' 모두: 빠졌다 돌아오는 폰으로 엿보지 못하게)
    else fast(p.ws, every || (every = pack(on)));
  }
}
const rounds = () => (world.mode === 'lobby' ? settings.rounds || R.roundsFor(Math.max(2, [...players.values()].filter((p) => p.up).length), settings.seekers) : world.rounds); // 이번 경기의 판 수 (대기실에서는 지금 시작하면 몇 판인지)
function roundMsg() { return JSON.stringify({ t: 'round', n: world.mode === 'lobby' ? 0 : world.round, of: rounds(), zone: world.zone, props: (world.props || []).map((p) => [p.type, r2(p.x), r2(p.y), r2(p.z), r2(p.rot)]), seekers: world.mode === 'lobby' ? [] : world.list.filter((f) => f.first).map((f) => f.id), hide: world.set.hide, seek: world.len, morph: world.set.morph }); }
function modeMsg() { return JSON.stringify({ t: 'mode', mode: world.mode, T0: ms(world.t0), dur: world.dur || 0 }); }
// 내 자리 · 역할 (태어남 · 역할이 바뀜 · 자리를 바로잡음). …T는 그것이 끝나는 서버 시각(ms), 지났으면 0
function sendMe(p) {
  const f = p.ws && S.get(world, p.id); if (!f) return; const till = (sec) => (sec > 0 ? ms(clock() + sec * 1000) : 0);
  send(p.ws, { t: 'me', s: f.s, role: f.role, x: r2(f.x), y: r2(f.y), z: r2(f.z), yaw: r2(f.yaw), as: f.as, rot: r2(f.rot), stunT: till(f.stun), morphT: till(f.morphCd), whistleT: till(f.whisCd) });
}
function common() {
  return { t: 'state', mode: world.mode, T0: ms(world.t0), dur: world.dur || 0, now: ms(clock()), round: world.mode === 'lobby' ? 0 : world.round, rounds: rounds(), zone: world.zone, lite: settings.lite,
    set: { rounds: settings.rounds, seek: settings.seek, hide: settings.hide, seekers: settings.seekers, zone: settings.zone, morph: settings.morph },
    last: lastResult, gone: [...gone].map(([id, [c, n]]) => [id, c, n]), players: [...players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, bot: !!p.bot, up: !!p.up })) };
}
// 큰 화면: 누가 술래인지 · 몇 명 숨었는지 · 누가 찾혔는지까지만. 숨어 있는 사람의 자리 · 물건 · 구역은 여기 없음
function hostState() {
  const s = common(); let seekers = 0;
  for (const p of s.players) { const f = S.get(world, p.id); p.role = f ? f.role : 'out'; p.first = !!(f && f.first); p.score = f ? f.score || 0 : 0; p.finds = f ? f.finds || 0 : 0; if (f && (f.role === 'seek' || f.role === 'turn')) seekers++; }
  return Object.assign(s, { bots: settings.bots, level: settings.level, max: MAX_PLAYERS, url: joinUrl(), opts: OPTS, hidden: S.left(world), seekers, found: founds.length, founds });
}
let pushTimer = null;
function pushAll() { // 참가자 · 단계가 바뀌었을 때 (모아서)
  if (pushTimer) return;
  pushTimer = setTimeout(() => { pushTimer = null; const s = JSON.stringify(hostState()), q = JSON.stringify(common()); for (const ws of hosts) send(ws, s); for (const p of players.values()) if (p.ws) send(p.ws, q); }, 30);
}
setInterval(() => { if (hosts.size) { const s = JSON.stringify({ t: 'now', T: ms(clock()) }); for (const ws of hosts) send(ws, s); } }, 1000).unref(); // 큰 화면의 시계 맞추기

// 판에서 일어난 일을 알림 (소리 · 연출은 화면마다 알아서). 폰마다 알아도 되는 것만 골라서 보냄
function events(list) {
  const phones = [...players.values()].filter((p) => p.ws);
  for (const e of list) {
    if (e.k === 'round') { founds = []; replay = null; const s = roundMsg(); for (const p of phones) send(p.ws, s); pushAll(); continue; }
    if (e.k === 'mode') { const s = modeMsg(); for (const p of phones) send(p.ws, s); pushAll(); continue; }
    if (e.k === 'spawn') { const p = byId(e.id); if (p) sendMe(p); continue; }
    if (e.k === 'warn') { const p = byId(e.id); if (p) send(p.ws, { t: 'ev', k: 'warn' }); continue; }
    if (e.x !== undefined) { e.x = r2(e.x); e.y = r2(e.y); e.z = r2(e.z); }
    if (e.k === 'over') e.rows = finalRows(e.rows);
    const s = JSON.stringify(Object.assign({ t: 'ev' }, e, e.k === 'noise' ? { id: undefined, pt: undefined } : null)), full = e.k === 'noise' ? JSON.stringify(Object.assign({ t: 'ev' }, e)) : s, h = e.id === undefined ? null : S.get(world, e.id);
    const secret = world.mode === 'hide' && h && h.role === 'hide' && e.k !== 'role'; // 숨는 시간에 숨는 사람이 한 일(변신 · 돌리기 …)은 숨는 사람끼리만 앎
    for (const p of phones) { if (secret) { const f = S.get(world, p.id); if (!f || f.role !== 'hide') continue; } send(p.ws, p.id === e.id ? full : s); }
    if (e.k === 'found') { founds.push({ id: e.id, by: e.by, as: e.as, place: e.place }); toHosts({ t: 'ev', k: 'found', id: e.id, by: e.by, as: e.as, place: e.place, left: e.left }); pushAll(); }
    else if (e.k === 'wrong') toHosts({ t: 'ev', k: 'wrong', id: e.id });
    else if (e.k === 'noise') toHosts({ t: 'ev', k: 'noise', kind: e.kind }); // (누가 · 어디서는 큰 화면에 안 알려 줌)
    else if (e.k === 'last') toHosts({ t: 'ev', k: 'last' });
    else if (e.k === 'end') { replay = Object.assign({}, S.replay(world), { t: 'replay', why: e.why, spots: e.spots, rows: e.rows }); replay.players = replayPeople(replay); toHosts(replay); pushAll(); }
    else if (e.k === 'over') { finishMatch(e.rows); pushAll(); }
  }
}
// 역할이 바뀐 사람에게 알려 줌 (잡힘 · 술래가 됨 · 술래가 나가서 대신 술래가 됨 …). sim이 무엇을 알리든 상관없이 지난번과 견줘 봄
const roleOf = new Map();
function roles() {
  if (roleOf.size > 40) roleOf.clear();
  for (const f of world.list) { if (roleOf.get(f.id) === f.role) continue; roleOf.set(f.id, f.role); const p = byId(f.id); if (p) sendMe(p); pushAll(); }
}
function replayPeople(m) { const ids = new Set(world.list.map((f) => f.id)); for (const id of Object.keys(m.tracks || {})) ids.add(Number(id)); for (const s of m.spots || []) ids.add(s.id); return [...ids].map(who); } // (중간에 나간 사람도 이름 · 색이 나오게)
function toHosts(m) { if (!hosts.size) return; const s = JSON.stringify(m); for (const ws of hosts) send(ws, s); }

// ---------- 메시지 ----------
function onHost(ws, m) {
  if (m.t === 'start') return startMatch();
  if (m.t === 'stop') { if (world.mode !== 'lobby') { if (world.mode !== 'over') lastResult = null; backToLobby(); } return; }
  if (m.t === 'bots') { if (Number.isInteger(m.n) && m.n >= 0 && m.n < MAX_PLAYERS) { settings.bots = m.n; syncBots(); pushAll(); } return; }
  if (m.t === 'level') { if (LEVELS.includes(m.v)) { settings.level = m.v; for (const p of players.values()) if (p.bot) S.setBotLevel(S.get(world, p.id), m.v); pushAll(); } return; }
  if (m.t === 'set') { // 설정 하나: { k, v }. 경기 중에 바꾼 것은 다음 경기부터 (가벼운 그래픽은 바로)
    if (typeof m.k !== 'string' || !Object.hasOwn(OPTS, m.k) || !OPTS[m.k].includes(m.v)) return; settings[m.k] = m.v;
    if (world.mode === 'lobby') { rules(); if (m.k === 'morph') { const s = roundMsg(); for (const p of players.values()) send(p.ws, s); } } pushAll(); return;
  }
  if (m.t === 'kick') { const p = byId(m.id); if (!p) return; if (p.bot) settings.bots = Math.max(0, settings.bots - 1); console.log(`  - ${p.name} (내보냄)`); dropPlayer(p); }
}
const fin = Number.isFinite, seen = (v) => (Array.isArray(v) && v.length <= 32 && v.every(fin) ? v : []); // see: 상대마다 얼마나 과거로 그리고 있는지 [id, ms, …]
const body = (m) => fin(m.s) && fin(m.T) && fin(m.x) && fin(m.y) && fin(m.z) && fin(m.yaw) && fin(m.pitch);
const target = (v) => (fin(v) || (typeof v === 'string' && v.length < 12) ? v : null); // 겨눈 것: 물건 'p12' · 사람 7 · 없음 null
function onPhone(ws, m) {
  if (m.t === 'auth' && HUB_URL) return hubWho(m.hub, (id) => { ws.acct = id || null; if (ws.player) ws.player.acct = ws.acct; send(ws, { t: 'acct', ok: !!id, id: id || null }); });
  if (m.t === 'hello') {
    const p = validKey(m.key) ? players.get(m.key) : null;
    if (p && !p.bot) attach(ws, p); else send(ws, { t: 'you', id: null, full: humans() >= MAX_PLAYERS });
    return;
  }
  if (m.t === 'join') {
    if (!validKey(m.key) || m.key.startsWith('bot')) return;
    const name = cleanName(m.name);
    if (!name) return send(ws, { t: 'error', code: 'bad_name' });
    let p = players.get(m.key);
    if (!p) {
      if (humans() >= MAX_PLAYERS) return send(ws, { t: 'error', code: 'full' });
      if (ws.acct) for (const q of players.values()) if (q.acct === ws.acct && q.up) return send(ws, { t: 'error', code: 'acct_in_use' });
      if (ws.player) dropPlayer(ws.player); // (한 연결이 이름표를 바꿔 여러 자리를 차지하지 않게)
      p = { key: m.key, id: nextId++, name, color: '', ws: null, up: false, acct: ws.acct || null, bot: false, lostAt: 0, kept: null };
      players.set(m.key, p); syncBots();   // 자리가 모자라면 봇이 빠짐
      p.color = freeColor(); enter(p);     // 경기 중이어도 바로 끼어듦
      console.log(`  + ${name}`);
    } else p.name = name;
    attach(ws, p); return;
  }
  const p = ws.player; if (!p) return;
  if (m.t === 'leave') { console.log(`  - ${p.name}`); return dropPlayer(p); }
  const f = S.get(world, p.id); if (!f) return;
  // 자리(p, 빠른 길)와 누른 것들(확실한 길). 자세한 것은 sim.js의 '폰이 알려 준 것'
  if (m.t === 'p') { if (body(m)) S.move(world, f, { s: m.s, T: m.T, x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: m.pitch, sit: !!m.sit }, clock()); return; }
  if (m.t === 'tag') { if (body(m)) S.tag(world, f, { s: m.s, T: m.T, x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: m.pitch, id: target(m.id), see: seen(m.see) }, clock()); return; }
  if (m.t === 'morph') { if (fin(m.s) && target(m.id) !== null) S.morph(world, f, { s: m.s, id: m.id }, clock()); return; }
  if (m.t === 'un') { S.unmorph(world, f); return; }
  if (m.t === 'rot') { if (fin(m.d)) S.rot(world, f, m.d); return; }
  if (m.t === 'whistle') S.whistle(world, f);
}
function attach(ws, p) {
  if (p.ws && p.ws !== ws) { p.ws.player = null; try { p.ws.close(4001); } catch { /* 무시 */ } } // (같은 폰에서 탭이 둘이면 새것만)
  if (ws.player && ws.player !== p) { ws.player.ws = null; ws.player.up = false; ws.player.lostAt = Date.now(); }
  p.ws = ws; p.up = true; ws.player = p;
  if (ws.acct) p.acct = ws.acct;
  if (!S.get(world, p.id)) enter(p); // 오래 끊겨서 이번 판에서 빠졌던 사람
  S.hello(world, S.get(world, p.id));
  send(ws, { t: 'you', id: p.id, name: p.name, color: p.color });
  send(ws, common()); send(ws, roundMsg()); send(ws, modeMsg()); sendMe(p); // (물건 · 구역을 먼저 알아야 내 자리를 그릴 수 있음)
  pushAll();
}

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
// 글자 파일은 gzip으로 줄여 보내고, 폰은 받은 것을 갖고 있다가 다음에 열 때 '그대로인지'만 물어봄(ETag) → 경기 중에 누가 새로 열어도 와이파이를 덜 붙잡음
// no-cache = 늘 물어보고 쓰라는 뜻이라, 파일을 고치면 바로 새것이 나감
const zipped = new Map(); // 파일 → { tag, gz: 줄인 것(Promise) }
const ZIP = /^(text|application\/json)|svg/;
function sendFile(req, res, file) {
  const no = () => { res.writeHead(404); res.end(); };
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) return no();
    const type = TYPES[path.extname(file)] || 'application/octet-stream', tag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"';
    const head = { 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: tag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); return res.end(); }
    const plain = () => fs.readFile(file, (err, buf) => { if (err) return no(); res.writeHead(200, head); res.end(buf); });
    if (!ZIP.test(type) || !/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return plain();
    let z = zipped.get(file); if (!z && zipped.size >= 100) zipped.clear(); // (대소문자를 안 가리는 컴퓨터에서 이름을 이리저리 바꿔 불러도 끝없이 쌓이지 않게)
    if (!z || z.tag !== tag) zipped.set(file, z = { tag, gz: new Promise((ok, bad) => fs.readFile(file, (err, buf) => (err ? bad(err) : zlib.gzip(buf, (er, gz) => (er ? bad(er) : ok(gz)))))) });
    z.gz.then((gz) => { res.writeHead(200, Object.assign({ 'Content-Encoding': 'gzip' }, head)); res.end(gz); }, () => { zipped.delete(file); plain(); });
  });
}
const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (p.includes('\0')) { res.writeHead(400); return res.end(); }
  if (p === '/') return sendFile(req, res, path.join(PUBLIC_DIR, 'play.html'));
  if (p === '/host') {
    if (!isLocal(req)) { res.writeHead(302, { Location: '/' }); return res.end(); }
    return sendFile(req, res, path.join(PUBLIC_DIR, 'host.html'));
  }
  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (p === '/hub.js') { // 허브 연결 스크립트 (허브 없이 켰으면 window.HUB = null)
    res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
    if (!HUB_URL) return res.end('window.HUB = null;');
    let boot = ''; try { boot = fs.readFileSync(path.join(HUB_DIR || '', 'public', 'hubboot.js'), 'utf8'); } catch { /* 허브 파일을 못 찾음 */ }
    return res.end('window.HUB_CFG = ' + JSON.stringify({ port: HUB_PORT, game: process.env.HUB_GAME || 'hide' }) + ';\n' + (boot || 'window.HUB = null;'));
  }
  if (p === '/qr.svg') {
    const qr = qrcode(0, 'M'); qr.addData(joinUrl()); qr.make();
    res.writeHead(200, { 'Content-Type': TYPES['.svg'], 'Cache-Control': 'no-store' });
    return res.end(qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true }));
  }
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  sendFile(req, res, file);
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });
wss.on('error', () => {});
wss.on('connection', (ws, req) => {
  if (LINK) LINK.attach(ws, req); // (빠른 길로 온 것도 아래 'message'로 똑같이 들어옴)
  ws.local = isLocal(req); ws.isAlive = true; ws.player = null; ws.role = null; ws.acct = null;
  try { req.socket.setNoDelay(true); } catch { /* 무시 */ }
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(String(raw)); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    try { // 메시지 하나가 잘못돼도 서버는 계속
      if (m.t === 'host') { if (!ws.local) return send(ws, { t: 'error', code: 'host_local_only' }); ws.role = 'host'; hosts.add(ws); send(ws, hostState()); if (replay && world.mode === 'reveal') send(ws, replay); return; }
      if (ws.role === 'host') onHost(ws, m); else onPhone(ws, m);
    } catch (e) { console.error('메시지 처리 오류:', e && e.message); }
  });
  ws.on('close', () => {
    hosts.delete(ws);
    const p = ws.player;
    if (!p || p.ws !== ws) return;
    p.ws = null; p.up = false; p.lostAt = Date.now(); // (캐릭터는 그 자리에 서 있음. 오래 안 돌아오면 위의 '끊긴 폰 살피기'가 뺌)
    pushAll();
  });
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch { /* 무시 */ } } }, 5000).unref();

// ---------- 시작 ----------
rules(); S.toLobby(world); world.ev.length = 0; // (대기실의 연습 물건 놓기)
let tries = 0;
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && tries < 10) { tries++; port++; server.listen(port, '0.0.0.0'); }
  else { console.error('서버를 켤 수 없어요:', err.message); process.exit(1); }
});
server.on('listening', () => {
  const hostUrl = `http://localhost:${port}/host`;
  console.log('');
  console.log('  HIDE PARTY · 민사고 숨바꼭질 서버가 켜졌어요');
  console.log('');
  console.log(`  큰 화면 (이 컴퓨터) : ${hostUrl}`);
  console.log(`  폰 접속 주소        : ${joinUrl()}`);
  if (!lanAddresses().length) console.log('  ! 와이파이 주소를 찾지 못했어요. 와이파이에 연결돼 있는지 확인해 주세요.');
  console.log('  끄려면 Ctrl + C');
  console.log('');
  if (process.platform === 'darwin' && !process.env.NO_OPEN) exec(`open "${hostUrl}"`);
});
server.listen(port, '0.0.0.0');
