// 서버 시험: 진짜 서버를 빈 포트에 켜고, 가짜 폰(웹소켓)과 가짜 큰 화면으로 처음부터 끝까지 해 봐요 (약 2분).
// 참가 · 연습 변신 · 설정 · 시작 · 숨는 시간에 술래에게 안 새는지 · 땡 · 찾았다 · 술래로 바뀜 · 끼어들기 · 다시 접속 · 탭 둘 · 판 끝 · 다시 보기(큰 화면에만) · 다음 판 · 결과 · 대기실 · 나가기 · 엉터리 메시지.
//   node tools/servercheck.js        (자세히: node tools/servercheck.js -v)
'use strict';
const { spawn } = require('child_process'), http = require('http'), net = require('net'), path = require('path'), WebSocket = require('ws');
const R = require('../public/rules.js'), N = require('../nav.js'), { P } = R;
const HIDE = 10, SEEK = 24, REVEAL = 3, V = process.argv.includes('-v');
let PORT = 0, srv = null, bad = 0, total = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), tx = (w, m) => { if (w.readyState === 1) w.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const ok = (name, v, x) => { total++; if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', name, (!v || V) && x !== undefined ? JSON.stringify(x).slice(0, 400) : ''); };
async function until(f, ms = 3000) { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) return null; await wait(20); } }
const key = (k) => k.padEnd(12, 'x');

// ---------- 가짜 폰 · 가짜 큰 화면 ----------
function open(opt = {}) {
  return new Promise((ok_, no) => {
    const w = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: opt.headers }); Object.assign(w, { id: null, all: [], ev: [], me: null, st: null, round: null, mode: null, f: null, off: Infinity, shut: null, L: new Map() });
    w.on('message', (raw) => {
      const s = String(raw), m = JSON.parse(s); w.all.push([w.mode ? w.mode.mode : '', s, m]);
      if (m.t === 'f') { w.f = m; w.off = Math.min(w.off, performance.now() - m.T); w.L = new Map(m.L.map((a) => [a[0], a])); }
      else if (m.t === 'state') w.st = m; else if (m.t === 'you') w.id = m.id; else if (m.t === 'round') w.round = m; else if (m.t === 'mode') w.mode = m; else if (m.t === 'ev') w.ev.push(m); else if (m.t === 'replay') w.rep = m; else if (m.t === 'error') w.err = m.code;
      else if (m.t === 'me') { w.me = m; w.x = m.x; w.y = m.y; w.z = m.z; w.yaw = m.yaw; }
    });
    w.on('close', (code) => { w.shut = code; }); w.on('error', no); w.on('open', () => { if (opt.first) tx(w, opt.first); ok_(w); });
  });
}
async function join(k, name) { const w = await open({ first: { t: 'join', key: key(k), name } }); await until(() => w.id && w.me && w.round && w.f); return w; }
const now = (w) => Math.round(performance.now() - w.off), r2 = (v) => Math.round(v * 100) / 100;
const pos = (w, more) => tx(w, Object.assign({ t: 'p', s: w.me.s, T: now(w), x: r2(w.x), y: r2(w.y), z: r2(w.z), yaw: r2(R.wrap(w.yaw)), pitch: 0, sit: 0 }, more));
const evs = (w, k) => w.ev.filter((e) => e.k === k), hostEv = (h, k) => h.ev.filter((e) => e.k === k);
const W = R.makeWorld(require('../public/map.json')), nav = N.build(W); // (걸어갈 길 찾기용. 서버의 것과 따로)
function ground(w) { R.setZone(W, w.round.zone); R.setProps(W, w.round.props.map((a, i) => ({ id: 'p' + i, type: a[0], x: a[1], y: a[2], z: a[3], rot: a[4] }))); N.mark(nav); return W.props; }
// 진짜 폰처럼 걸어감. 가는 동안에도 0.03초마다 자리를 보냄. stop: 이만큼 앞에서 멈춤
async function walk(w, to, stop = 0, skip) {
  const L = N.path(nav, { x: w.x, y: w.y, z: w.z }, to, skip); if (!L) return false; const v = (w.me.role === 'seek' ? P.V_SEEK : P.V_HIDE) * 0.033;
  for (const [x, z, y] of L) for (;;) { const d = Math.hypot(x - w.x, z - w.z); if (Math.hypot(to.x - w.x, to.z - w.z) <= stop) return true; if (d < 0.02) break; const k = Math.min(1, v / d); w.yaw = Math.atan2(x - w.x, z - w.z); w.x += (x - w.x) * k; w.z += (z - w.z) * k; w.y += (y - w.y) * k; pos(w); await wait(33); }
  return true;
}
const look = (w, c) => { w.yaw = Math.atan2(c.x - w.x, c.z - w.z); };
// 가까운 진짜 물건 하나 앞으로 감 (눈에서 보이는 것만)
async function toProp(w, props, reach) {
  const L = props.filter((p) => Math.abs(p.y - w.y) < 0.3).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z));
  for (const p of L.slice(0, 12)) { if (!(await walk(w, p, R.TYPES[p.type].r + 0.9, p.id))) continue; look(w, p); if (Math.hypot(p.x - w.x, p.z - w.z) < reach && R.clear(W, w.x, w.y + P.EYE, w.z, p.x, p.y + R.TYPES[p.type].h * 0.9, p.z)) { pos(w); await wait(60); return p; } }
  return null;
}
const tag = (w, id, see) => tx(w, { t: 'tag', s: w.me.s, T: now(w), x: r2(w.x), y: r2(w.y), z: r2(w.z), yaw: r2(R.wrap(w.yaw)), pitch: -0.2, id, see: see || [] });
const at = (w, id) => { const a = w.L.get(id); return a && { x: a[2], y: a[3], z: a[4] }; };
const get = (p, headers) => new Promise((r, no) => http.get({ host: '127.0.0.1', port: PORT, path: p, headers: headers || {} }, (q) => { const b = []; q.on('data', (c) => b.push(c)); q.on('end', () => r({ code: q.statusCode, h: q.headers, b: Buffer.concat(b) })); }).on('error', no));
// 메시지 안에 있으면 안 되는 이름이 있는지 (속까지 다 봄)
function leaks(m, names, where = '') { const out = []; if (m && typeof m === 'object') for (const k of Object.keys(m)) { if (!Array.isArray(m) && names.includes(k)) out.push(where + k); out.push(...leaks(m[k], names, where + (Array.isArray(m) ? '' : k + '.'))); } return out; }

async function start() {
  PORT = await new Promise((r) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), HIDE_SEC: String(HIDE), SEEK_SEC: String(SEEK), REVEAL_SEC: String(REVEAL), AWAY_MS: '1500', NO_OPEN: '1', HUB_URL: '', HUB_DIR: '', HUB_PORT: '' } });
  srv.errs = ''; srv.stderr.on('data', (d) => { srv.errs += d; console.log('서버:', String(d).trim()); }); srv.log = ''; srv.stdout.on('data', (d) => { srv.log += d; });
  await until(() => srv.log.includes('켜졌어요') || srv.exitCode !== null, 15000);
}
async function main() {
  await start();
  // ---------- 파일 ----------
  { const a = await get('/host'), b = await get('/'), c = await get('/rules.js', { 'accept-encoding': 'gzip' }), d = await get('/rules.js', { 'accept-encoding': 'gzip', 'if-none-match': c.h.etag }), e = await get('/qr.svg'), f = await get('/../server.js'), g = await get('/%2e%2e/server.js'), h = await get('/hub.js'), i = await get('/host', { 'x-party-out': '8.8.8.8' });
    ok('화면 · 규칙 · QR 파일', a.code === 200 && b.code === 200 && c.code === 200 && e.code === 200 && /<svg/.test(e.b), [a.code, b.code, c.code, e.code]);
    ok('줄여서 보내고, 그대로면 다시 안 보냄', c.h['content-encoding'] === 'gzip' && c.b.length < 12000 && d.code === 304 && d.b.length === 0, [c.b.length, d.code]);
    ok('공개 폴더 밖은 안 보냄 · 허브 없이도 켜짐', f.code !== 200 && g.code !== 200 && /window\.HUB = null/.test(h.b), [f.code, g.code]);
    ok('밖에서 온 사람은 큰 화면을 못 엶', i.code === 302); }
  { const x = await open({ headers: { 'x-party-out': '8.8.8.8' }, first: { t: 'host' } }); await until(() => x.err); ok('밖에서 온 연결도 큰 화면이 못 됨', x.err === 'host_local_only' && !x.st); x.close(); }

  // ---------- 대기실 ----------
  const h = await open({ first: { t: 'host' } }); await until(() => h.st); ok('큰 화면 상태', h.st.mode === 'lobby' && h.st.max === 8 && h.st.players.length === 0 && h.st.set.rounds === 0 && h.st.rounds === R.roundsFor(2, 0) && /^http/.test(h.st.url), h.st);
  const x = await open({ first: { t: 'hello', key: key('zz') } }); await until(() => x.all.length); ok('처음 온 폰은 참가 전', x.id === null && x.all[0][2].t === 'you'); tx(x, { t: 'join', key: key('zz'), name: ' <> ' }); await until(() => x.err); ok('빈 닉네임은 안 받음', x.err === 'bad_name'); x.close();
  const a = await join('aaaa', '가온'), b = await join('bbbb', '나래'); await until(() => h.st.players.length === 2);
  ok('두 명 참가', h.st.players.length === 2 && a.id !== b.id && h.st.players[0].color !== h.st.players[1].color && h.st.players[0].name === '가온');
  ok('대기실: 연습 물건 · 단계 · 내 자리를 받음', a.round.n === 0 && a.round.props.length >= 5 && a.mode.mode === 'lobby' && a.me.role === 'hide' && a.L.has(a.id) && a.L.has(b.id), a.me);
  { const props = ground(a), p = await toProp(a, props, 3); ok('걸어서 연습 물건 앞으로', !!p && Math.hypot(a.L.get(a.id)[2] - a.x, a.L.get(a.id)[4] - a.z) < 0.3, [a.L.get(a.id), a.x, a.z]);
    if (p) { tx(a, { t: 'morph', s: a.me.s, id: p.id }); const e = await until(() => evs(a, 'morph')[0]); ok('대기실에서 변신', e && e.id === a.id && e.as === p.type && (await until(() => a.L.get(a.id)[8] === p.type)), e); await until(() => evs(b, 'morph')[0]); ok('대기실에서는 옆 사람도 봄', evs(b, 'morph').length === 1);
      tx(a, { t: 'rot', d: 1 }); ok('돌리기', !!(await until(() => evs(a, 'rot')[0]))); tx(a, { t: 'un' }); ok('풀기', !!(await until(() => evs(a, 'unmorph')[0])) && !!(await until(() => a.L.get(a.id)[8] === -1))); }
    pos(a, { x: 300, z: -300 }); const s0 = a.me.s; ok('순간 이동은 제자리로', !!(await until(() => a.me.s > s0)) && Math.abs(a.me.x) < 40); }
  for (const [k, v] of [['rounds', 9], ['seek', 61], ['hide', '30'], ['zone', 'moon'], ['morph', 1], ['__proto__', {}], ['constructor', 1], ['bots', 3]]) tx(h, { t: 'set', k, v }); tx(h, { t: 'set', k: 'rounds', v: 3 }); tx(h, { t: 'set', k: 'seekers', v: 1 }); tx(h, { t: 'set', k: 'zone', v: 'half' }); tx(h, { t: 'set', k: 'lite', v: true }); tx(h, { t: 'level', v: 'hard' }); tx(h, { t: 'level', v: 'god' });
  await until(() => h.st.level === 'hard'); ok('설정: 고를 수 있는 값만', JSON.stringify(h.st.set) === JSON.stringify({ rounds: 3, seek: P.SEEK, hide: P.HIDE, seekers: 1, zone: 'half', morph: true }) && h.st.lite === true && a.st.lite === true && h.st.level === 'hard', h.st.set);
  tx(a, { t: 'start' }); tx(a, { t: 'set', k: 'rounds', v: 5 }); await wait(120); ok('폰은 시작 · 설정을 못 함', h.st.mode === 'lobby' && h.st.set.rounds === 3);
  const c = await join('cccc', '다솜');

  // ---------- 첫 판: 숨는 시간 ----------
  tx(h, { t: 'start' }); await until(() => a.mode.mode === 'hide' && b.mode.mode === 'hide' && c.mode.mode === 'hide'); await until(() => h.st.mode === 'hide');
  const all = [a, b, c], S = all.find((w) => w.id === a.round.seekers[0]), H = all.filter((w) => w !== S);
  ok('시작: 판 알림', a.round.n === 1 && a.round.of === 3 && a.round.seekers.length === 1 && a.round.props.length >= 60 && ['dasan', 'chungmu'].includes(a.round.zone) && a.mode.dur === HIDE, [a.round.n, a.round.props.length, a.round.zone]);
  ok('역할과 자리', S.me.role === 'seek' && H.every((w) => w.me.role === 'hide'), all.map((w) => w.me.role));
  ok('큰 화면: 술래 이름과 숨는 사람 수', h.st.hidden === 2 && h.st.seekers === 1 && h.st.players.find((p) => p.id === S.id).first === true, [h.st.hidden, h.st.seekers]);
  S.ev.length = 0; const props = ground(a), sx = S.x, sz = S.z; await wait(150); // (직전 대기실 소식이 섞이지 않게)
  const from = S.all.length; let mine = null; // 숨는 사람 하나는 변신, 하나는 맨몸
  await Promise.all([(async () => { mine = await toProp(H[0], props, 3); if (mine) { tx(H[0], { t: 'morph', s: H[0].me.s, id: mine.id }); await until(() => H[0].L.get(H[0].id)[8] >= 0); tx(H[0], { t: 'rot', d: 1 }); } })(), (async () => { for (let i = 0; i < 40; i++) { pos(H[1]); await wait(50); } })(), (async () => { for (let i = 0; i < 30; i++) { S.z += 0.15; pos(S); await wait(40); } })()]);
  ok('숨는 사람은 변신하고, 서로 봄', !!mine && H[0].L.get(H[0].id)[8] === mine.type && H[1].L.has(H[0].id) && H[1].L.get(H[0].id)[8] === mine.type);
  { const got = S.all.slice(from), F = got.filter((q) => q[2].t === 'f'), others = F.filter((q) => q[2].L.some((q2) => q2[0] !== S.id)), ev = got.filter((q) => q[2].t === 'ev');
    ok('숨는 시간: 술래 폰에는 숨는 사람 자리가 하나도 안 감', F.length > 20 && others.length === 0 && F.every((q) => q[2].L.length === 1), [F.length, others.length]);
    ok('숨는 시간: 술래 폰은 누가 변신했는지도 모름', ev.length === 0 && !got.some((q) => q[2].t === 'me' && q[2].role !== 'seek'), ev.map((q) => q[1])); }
  ok('숨는 시간에는 술래가 못 움직임', Math.hypot(S.L.get(S.id)[2] - sx, S.L.get(S.id)[4] - sz) < 0.1, S.L.get(S.id)); S.x = sx; S.z = sz;
  const d = await join('dddd', '라온'); ok('숨는 시간에 끼어들면 숨는 사람', d.me.role === 'hide' && d.round.n === 1 && d.round.props.length === a.round.props.length && d.mode.mode === 'hide', d.me); await until(() => h.st.hidden === 3); ok('큰 화면 숫자도 늘어남', h.st.hidden === 3);
  { const y = await open({ first: { t: 'hello', key: key('spy') } }); await wait(200); ok('참가 안 한 폰에는 판을 안 보냄', !y.f && !y.round); y.close(); }

  // ---------- 첫 판: 찾는 시간 ----------
  await until(() => S.mode.mode === 'seek', HIDE * 1000 + 3000); await until(() => S.L.size === 4 && h.st.mode === 'seek'); ok('찾는 시간: 모두의 자리를 받음', S.L.size === 4 && S.mode.dur === SEEK, S.L.size);
  const keep = setInterval(() => { for (const w of [...H, d]) if (w.readyState === 1 && w.me) pos(w); }, 100); // (숨은 폰들도 계속 소식을 보냄)
  tag(S, null); ok('허공을 찌르면 헛손질', !!(await until(() => evs(S, 'poke')[0]))); tag(S, 'p9999'); await wait(700);
  { const p = await toProp(S, props, 3); S.ev.length = h.ev.length = 0; tag(S, p && p.id); const e = await until(() => evs(S, 'wrong')[0]); ok('진짜 물건을 찌르면 땡', e && e.id === S.id && e.pid === p.id && e.sec === P.STUN, e); ok('땡 맞은 술래는 멈춤으로 보임', !!(await until(() => a.L.get(S.id)[1] === 3)), a.L.get(S.id));
    await until(() => hostEv(h, 'wrong')[0]); ok('큰 화면에는 누가 땡인지만', hostEv(h, 'wrong').length === 1 && Object.keys(hostEv(h, 'wrong')[0]).sort().join() === 'id,k,t', hostEv(h, 'wrong')[0]); tx(S, { t: 'morph', s: S.me.s, id: p.id }); await wait(P.STUN * 1000 + 100); ok('술래는 변신 못 함', S.L.get(S.id)[8] === -1); }
  const hunt = async (o) => { for (let i = 0; i < 4; i++) { const q = at(S, o.id); if (!q) return null; await walk(S, q, 1.6); const g = at(S, o.id); if (!g) return null; look(S, g); pos(S); await wait(40); S.ev.length = 0; tag(S, o.id, [o.id, 60]); const e = await until(() => evs(S, 'found')[0] || evs(S, 'poke')[0], 1500); if (e && e.k === 'found') return e; await wait(650); } return null; };
  { const e = await hunt(H[0]); ok('변신한 사람을 찾음', e && e.id === H[0].id && e.by === S.id && e.as === mine.type && e.left === 2 && !!e.place, e); await until(() => H[0].me.role === 'turn'); ok('잡힌 폰은 바로 앎', H[0].me.role === 'turn' && H[0].me.as === -1, H[0].me);
    await until(() => h.st.found === 1); ok('큰 화면: 누가 어디서 들켰는지', h.st.found === 1 && h.st.hidden === 2 && h.st.founds[0].id === H[0].id && hostEv(h, 'found')[0].place === e.place && hostEv(h, 'found')[0].x === undefined, hostEv(h, 'found')[0]);
    await until(() => H[0].me.role === 'seek', P.TURN * 1000 + 1500); ok('3초 뒤에는 술래가 되어 도움', H[0].me.role === 'seek' && evs(b, 'turn').some((q) => q.id === H[0].id) && !!(await until(() => H[1].L.get(H[0].id)[1] === 1)), [H[0].me, H[1].L.get(H[0].id)]); }
  const e1 = await join('eeee', '마루'); ok('찾는 시간에 끼어들면 술래', e1.me.role === 'seek' && e1.mode.mode === 'seek', e1.me);
  // 다시 접속: 자리와 점수가 그대로
  { const was = at(a, d.id) || at(S, d.id), s0 = d.me.s; d.terminate(); await until(() => h.st.players.find((p) => p.id === d.id).up === false); ok('끊기면 목록에 끊김', h.st.players.find((p) => p.id === d.id).up === false);
    const d2 = await open({ first: { t: 'hello', key: key('dddd') } }); await until(() => d2.me && d2.f); ok('다시 접속하면 그 자리에 이어서', d2.id === d.id && d2.me.role === 'hide' && d2.me.s === s0 && d2.round.n === 1 && Math.hypot(d2.me.x - was.x, d2.me.z - was.z) < 0.3, [d2.me, was]);
    const d3 = await open({ first: { t: 'hello', key: key('dddd') } }); await until(() => d2.shut !== null && d3.me); ok('탭을 둘 열면 앞의 것이 닫힘 (4001)', d2.shut === 4001 && d3.id === d.id && d3.me.role === 'hide', d2.shut); await wait(150); ok('새 탭으로 계속', h.st.players.find((p) => p.id === d.id).up === true); Object.assign(d, { me: d3.me }); all.d = d3; }
  const dd = all.d; clearInterval(keep); const keep2 = setInterval(() => { for (const w of [...H, dd]) if (w.readyState === 1 && w.me) pos(w); }, 100);
  tx(H[1], { t: 'whistle' }); { const e = await until(() => evs(H[1], 'noise').find((q) => q.kind === 'whistle')), o = await until(() => evs(S, 'noise').find((q) => q.kind === 'whistle')); ok('휘파람: 분 사람만 자기인 줄 앎 (점수를 받았는지도)', e && e.id === H[1].id && Number.isFinite(e.pt) && o && o.id === undefined && o.pt === undefined && !!o.area && o.x !== undefined, [e, o]); await until(() => hostEv(h, 'noise').length); ok('큰 화면은 어디서 났는지 모름', hostEv(h, 'noise').every((q) => Object.keys(q).sort().join() === 'k,kind,t'), hostEv(h, 'noise')[0]); }
  { const e = await hunt(H[1]); ok('맨몸으로 숨은 사람을 찾음', e && e.id === H[1].id && e.as === -1, e); const g = await hunt(dd); ok('마지막 사람까지 찾음', g && g.left === 0, g); }

  // ---------- 판 끝 · 다시 보기 ----------
  await until(() => h.rep && h.st.mode === 'reveal' && evs(a, 'end')[0]); clearInterval(keep2);
  { const r = h.rep || { tracks: {}, spots: [], players: [], props: [], ev: [] }, e = evs(a, 'end')[0] || {}; ok('모두 찾으면 바로 끝', e.why === 'all' && r.why === 'all', e.why);
    ok('다시 보기: 움직임 · 숨은 자리 · 이름', r.props.length === a.round.props.length && r.spots.length === 3 && Object.keys(r.tracks).length >= 4 && Object.values(r.tracks).every((t) => t.length && t.every((q) => q.length === 9)) && r.players.some((p) => p.name === '나래' && p.color) && r.len > HIDE && r.ev.some((q) => q.k === 'found'), [r.props.length, r.spots.length, Object.keys(r.tracks)]);
    ok('폰에는 숨은 자리와 점수만 (움직임 기록은 큰 화면에만)', e.spots && e.spots.length === 3 && e.rows.length === 5 && [a, b, c, dd, e1].every((w) => !w.rep && !w.all.some((q) => q[1].includes('"tracks"'))));
    const seekRow = e.rows && e.rows.find((q) => q.id === S.id); ok('점수: 찾은 만큼 · 모두 찾은 덤', seekRow && seekRow.finds === 3 && seekRow.gain === 3 * P.PT_FIND + P.PT_ALL && e.rows[0].rank === 1, e.rows); }
  { const f = await join('ffff', '바다'); ok('다시 보기 중에 오면 다음 판부터', f.me.role === 'wait' && f.mode.mode === 'reveal', f.me); f.terminate(); await until(() => h.st.players.some((p) => p.name === '바다' && !p.up)); all.f = h.st.players.find((p) => p.name === '바다').id; }
  // 지금까지 큰 화면이 받은 것에 숨은 사람의 자리 · 물건 · 구역이 한 번도 없었는지
  { const got = h.all.map((q) => q[2]).filter((m) => m.t !== 'replay'), k = got.flatMap((m) => leaks(m, ['x', 'y', 'z', 'yaw', 'rot', 'area', 'props', 'tracks', 'spots', 'L', 'pid', 'type'])), as = got.flatMap((m) => leaks(m, ['as'])).filter((q) => q !== 'as' && q !== 'founds.as'), as2 = got.filter((m) => m.t === 'ev' && m.as !== undefined && m.k !== 'found');
    ok('큰 화면에는 숨어 있는 사람의 자리 · 물건 · 구역이 안 감', !k.length && !as.length && !as2.length && got.length > 20, [k.slice(0, 5), as.slice(0, 5), as2.slice(0, 2)]); }

  // ---------- 둘째 판: 시간이 다 됨 ----------
  await until(() => a.round.n === 2 && a.mode.mode === 'hide', REVEAL * 1000 + 3000); await until(() => h.st.round === 2);
  ok('저절로 다음 판, 술래는 다른 사람', a.round.n === 2 && a.round.seekers.length === 1 && a.round.seekers[0] !== S.id && a.round.zone !== h.rep.zone && h.st.found === 0, [a.round.n, a.round.seekers, a.round.zone]);
  { const h2 = await open({ first: { t: 'host' } }); await until(() => h2.st); await wait(200); ok('큰 화면을 새로 열어도 이어짐 (판이 도는 중엔 다시 보기 없음)', h2.st.mode === 'hide' && h2.st.round === 2 && !h2.rep); h2.close(); }
  for (const w of [a, b, c, dd, e1]) w.ev.length = 0; h.rep = null; const alive = setInterval(() => { for (const w of [a, b, c, dd, e1]) if (w.readyState === 1) pos(w); }, 100);
  await until(() => a.mode.mode === 'seek', HIDE * 1000 + 3000); garbage(a, b); const k1 = await join('kkkk', '하루'); k1.terminate(); await until(() => evs(a, 'end')[0], SEEK * 1000 + 4000); clearInterval(alive);
  { const e = evs(a, 'end')[0] || { spots: [], rows: [] }; ok('시간이 다 되면 숨은 사람이 이김', e.why === 'time' && e.spots.length >= 3 && e.spots.filter((q) => q.alive).length >= 3 && e.rows.some((q) => q.live >= 1), [e.why, e.spots.length]);
    const five = [a, b, c, dd, e1], noise = five.flatMap((w) => evs(w, 'noise')), own = noise.filter((q) => q.id !== undefined), warn = five.map((w) => [w.id, evs(w, 'warn').length]), hid = new Set(e.spots.map((q) => q.id));
    ok('재채기: 미리 알림은 그 폰에만, 누구인지는 본인만', own.length > 0 && noise.length === own.length * 5 && five.every((w) => evs(w, 'noise').every((q) => q.id === undefined || q.id === w.id)) && warn.every(([id, n]) => (hid.has(id) ? n > 0 : n === 0)), [noise.length, own.length, warn]);
    ok('마지막 알림', evs(a, 'last').length === 1 && hostEv(h, 'last').length >= 1); }

  // ---------- 셋째 판 · 결과 ----------
  await until(() => a.round.n === 3, REVEAL * 1000 + 3000); ok('오래 끊긴 폰은 다음 판에서 빠짐', !a.round.seekers.includes(all.f) && h.st.players.find((p) => p.id === all.f).role === 'out' && h.st.players.find((p) => p.id === k1.id).role === 'out', h.st.players);
  { const w = await open({ first: { t: 'hello', key: key('ffff') } }); await until(() => w.me && w.f); ok('돌아오면 다시 판으로', w.me.role === 'hide' && w.round.n === 3, w.me); tx(w, { t: 'leave' }); await until(() => w.id === null); ok('나가기', w.id === null && !!(await until(() => !h.st.players.some((p) => p.id === all.f)))); w.close(); }
  const k2 = await join('llll', '노을'), t3 = setInterval(() => { for (const w of [a, b, c, dd, e1, k2]) if (w.readyState === 1) pos(w); }, 100); await until(() => a.mode.mode === 'seek', HIDE * 1000 + 3000); await wait(SEEK * 500); k2.terminate(); await until(() => h.st.mode === 'over', (HIDE + SEEK + REVEAL) * 1000 + 6000); clearInterval(t3); await until(() => a.st.mode === 'over' && a.st.last);
  { const L = h.st.last, o = evs(a, 'over')[0], one = (q) => q && q.rows.filter((r) => r.id === k2.id && r.score > 50).length === 1 && q.rows.filter((r) => r.id === k1.id).length === 1; ok('끊긴 채로 끝난 사람도 모은 점수대로 결과에 나옴 (폰에도)', one(L) && one(o) && JSON.stringify(o.rows.map((r) => [r.id, r.score, r.rank])) === JSON.stringify(L.rows.map((r) => [r.id, r.score, r.rank])), [L, o]);
    ok('결과: 순위 · 이름 · 점수', h.st.mode === 'over' && L && L.rows.length === 7 && L.rows[0].rank === 1 && L.rows.every((r, i) => r.name !== '?' && Number.isFinite(r.score) && (!i || r.score <= L.rows[i - 1].score)) && !!L.winner && a.st.last.winner === L.winner && evs(a, 'over').length === 1, L); }
  for (const w of [k1, k2]) tx(h, { t: 'kick', id: w.id }); await until(() => h.st.players.length === 5);
  const z = await join('gggg', '사랑'); ok('결과 화면에서 들어오면 기다림', z.me.role === 'wait' && z.mode.mode === 'over', z.me);
  tx(h, { t: 'start' }); await until(() => h.st.mode === 'hide' && z.round.n === 1); ok('다시 하기: 0점부터 모두 같이', h.st.mode === 'hide' && h.st.round === 1 && h.st.players.every((p) => p.score === 0) && ['hide', 'seek'].includes(z.me.role) && !h.st.last, h.st.players);
  tx(h, { t: 'stop' }); await until(() => h.st.mode === 'lobby' && a.round.n === 0); ok('대기실로', h.st.mode === 'lobby' && a.round.n === 0 && a.round.props.length >= 5 && a.me.role === 'hide', [h.st.mode, a.round.n]);

  { const v = await join('mmmm', '이슬'); v.terminate(); await until(() => h.st.players.some((p) => p.id === v.id && !p.up)); tx(h, { t: 'set', k: 'seekers', v: 3 }); tx(h, { t: 'start' }); await until(() => h.st.mode === 'hide' && a.round.n === 1); ok('꺼진 폰은 빼고 시작 (술래로 안 뽑힘)', !a.round.seekers.includes(v.id) && a.round.seekers.length >= 1 && h.st.players.find((p) => p.id === v.id).role === 'out', [a.round.seekers, h.st.players]);
    const v2 = await open({ first: { t: 'hello', key: key('mmmm') } }); await until(() => v2.me); ok('돌아오면 바로 끼어듦', v2.id === v.id && v2.me.role === 'hide', v2.me); tx(v2, { t: 'leave' }); await until(() => v2.id === null); v2.close(); tx(h, { t: 'set', k: 'seekers', v: 1 }); tx(h, { t: 'stop' }); await until(() => h.st.mode === 'lobby' && a.round.n === 0); }

  // ---------- 봇 · 자리 ----------
  tx(h, { t: 'bots', n: 7 }); await until(() => h.st.players.length === 8); ok('봇을 채워도 8명, 색이 안 겹침', h.st.players.length === 8 && h.st.players.filter((p) => p.bot).length === 2 && new Set(h.st.players.map((p) => p.color)).size === 8, h.st.players.length);
  tx(h, { t: 'start' }); await until(() => h.st.mode === 'hide'); const g = await join('hhhh', '아라'); await until(() => h.st.players.some((p) => p.name === '아라')); ok('경기 중에 사람이 오면 봇이 자리를 내줌', h.st.players.length === 8 && h.st.players.filter((p) => p.bot).length === 1 && g.me.role === 'hide' && h.st.seekers >= 1, h.st.players.map((p) => p.name + p.role));
  tx(h, { t: 'stop' }); await until(() => h.st.mode === 'lobby'); const i8 = await join('iiii', '자두'); await until(() => h.st.players.filter((p) => !p.bot).length === 8); const x9 = await open({ first: { t: 'join', key: key('jjjj'), name: '차차' } }); await until(() => x9.err); ok('아홉째는 자리가 없음', x9.err === 'full' && h.st.players.length === 8, x9.err); x9.close();
  tx(h, { t: 'kick', id: i8.id }); await until(() => i8.id === null); ok('내보내기', i8.id === null && !!(await until(() => !h.st.players.some((p) => p.name === '자두'))));
  garbage(a, b); garbage(h); await wait(400); tx(h, { t: 'stop' }); ok('엉터리 메시지에도 살아 있음', srv.exitCode === null && a.readyState === 1 && !!(await until(() => a.f && now(a) - a.f.T < 300)), srv.exitCode);
  ok('서버 오류가 없음', !srv.errs, srv.errs.slice(0, 300));
  tx(h, { t: 'bots', n: 0 }); await until(() => h.st.mode === 'lobby' && !h.st.players.some((p) => p.bot)); tx(h, { t: 'start' }); await until(() => h.st.mode === 'hide');
  for (const w of [a, b, c, dd, e1, z, g]) tx(w, { t: 'leave' }); await until(() => h.st.mode === 'lobby' && !h.st.players.length); ok('사람이 다 나가면 대기실로', h.st.mode === 'lobby' && h.st.players.length === 0, h.st.players);
}
// 아무 말이나 마구 보냄 (폰 · 큰 화면 가리지 않고)
function garbage(...list) {
  const junk = [null, true, -1, 0, 1e308, -1e9, NaN, '', 'x', 'p0', '__proto__', [], [1], [null, 'a', {}], {}, { a: 1 }, 'ㅋ'.repeat(300)], pick = () => junk[Math.floor(Math.random() * junk.length)], T = ['p', 'tag', 'morph', 'un', 'rot', 'whistle', 'hello', 'auth', 'set', 'level', 'bots', 'kick', 'link', 'rtc', 'f', 'me', 'toString', '__proto__', '']; // ('leave' · 'join' · 'start' · 'stop' · 'host'는 시험이 엉키니 뺌)
  for (const w of list) {
    for (const s of ['', '{', '{{', 'null', '[]', '1', '"p"', '{"t":null}', '{"t":{"t":1}}', '\u00021,0|{"t":"p"}', '\u00031|{"t":"p"}', '{"t":"p","x":1e999}', '['.repeat(4000)]) tx(w, s); w.send(Buffer.from([0, 255, 1, 2, 3])); w.send(Buffer.alloc(3000, 123));
    const s = w.me ? w.me.s : 1;
    for (let i = 0; i < 400; i++) { const m = { t: T[Math.floor(Math.random() * T.length)] }; for (const k of ['s', 'T', 'x', 'y', 'z', 'yaw', 'pitch', 'sit', 'id', 'd', 'see', 'key', 'k', 'v', 'n']) if (Math.random() < 0.7) m[k] = pick(); if (Math.random() < 0.5) m.s = s; if (w.st && w.st.url && (m.t === 'bots' || m.t === 'kick')) continue; if (m.t === 'hello') m.key = 'junk' + i; if (m.t === 'set' && typeof m.v === 'boolean') continue; if (m.t === 'hello' && w.id) continue; tx(w, m); }
    if (w.me) { const base = { s, T: now(w), x: w.x, y: w.y, z: w.z, yaw: 0, pitch: 0 }; for (const m of [{ x: 1e9 }, { y: -1e9 }, { y: 1e9 }, { T: 1e15 }, { T: -1e15 }, { yaw: 1e9 }, { pitch: 1e9 }, { s: 1e9 }, { see: [1, 2, 3] }, { id: {} }, { see: Array(33).fill(1) }]) { tx(w, { t: 'p', ...base, ...m }); tx(w, { t: 'tag', ...base, ...m }); } }
  }
}
const stop = (n) => { try { if (srv) srv.kill(); } catch { /* 이미 꺼짐 */ } process.exit(n); };
main().then(() => { console.log(bad ? `${total}개 중 ${bad}개 실패` : `모두 통과 (${total}개)`); stop(bad ? 1 : 0); }, (e) => { console.error('시험이 멈춤:', e); stop(1); });
