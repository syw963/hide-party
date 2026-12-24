# HIDE PARTY (민사고 숨바꼭질) — build contract

Seventh game of the "party" family (Node + ws + qrcode-generator + three.js vendored, no build step, no TypeScript, no CDN). A Mac runs the server and shows the big screen `/host`; up to 8 phones join by QR and play in first person. Port **3007**. Repo: `/home/user/hide-party`. Everything the players read is **Korean, short, plain 해요체**. Code comments are Korean too, in the style of the sibling repos (short "why" comments). Dense but readable code like the siblings.

Closest sibling = `/home/user/tail-party` (same architecture: every phone simulates its own body, server judges with rewind; copy its structure and proven code wherever it fits). Campus map + multi-floor engine = `/home/user/Paintball-party` (READ ONLY; never modify siblings). Never run `git commit/push`; never touch files owned by another module; do not install anything globally. `require('playwright')` works out of the box (never `playwright install`; `chromium.launch()` needs no options; WebGL works in software and is slow).

Already written and tested — read them first, do not change them (if you find a bug or need a new number, say so in your final report; small additive fixes to rules.js are allowed only if you state them):
- `public/rules.js` — UMD (`window.Rules` / `require`). Numbers `P`, prop `TYPES` (k, name, r, h), `ZONES`, collision (`moveBody`, `push`, `floorAt`, `bodyHit`), sight (`cast`, `clear`, `bushAt`), aiming (`aim`, `shapeOf`, `shapeProp`), place names (`placeOf`, `areaOf`).
- `public/map.json` — the campus (다산관 -x, 충무관 +x, 소나무 쉼터 centre, 3 floors 0/3.6/7.2 m, 80×44 m).
- `nav.js` — server-side multi-floor path finding (`build`, `mark`, `path`, `randomNode`, `nodeAt`).
Axes: forward = (sin yaw, cos yaw), right = (-cos yaw, sin yaw), pitch + is up. (three.js camera: rotation order 'YXZ', rotation.y = yaw + π, rotation.x = pitch.) NOTE paintball uses forward = (-sin,-cos).

## The game
Classic hide and seek on the real campus, with optional disguise as an object.
- Modes: `lobby` (everyone roams freely in the 쉼터 with some practice props and can try disguising) → per round `hide` (P.HIDE s; seekers see a black "눈 감고 세는 중" screen and cannot move; hiders run) → `seek` (setting, default P.SEEK) → `reveal` (P.REVEAL s, where everybody was hiding) → next round's `hide` … → `over` (final ranking; host presses 다시 하기 / 대기실로).
- Roles: `hide`, `seek`, `turn` (just caught, frozen P.TURN seconds, then becomes `seek` and helps until the round ends), `wait` (joined during reveal/over). First seekers rotate: whoever has been first seeker least (ties random). Number: setting 0 = auto `seekersFor(n)`, or 1..3 (always leaves ≥1 hider).
- Zone: setting `auto` (≤4 people → one random building + 쉼터, alternating between rounds; more → all) / `half` / `all`.
- Hider: runs (V_HIDE), can sit (앉기: height SIT_H, eye SIT_EYE, V_SIT) behind furniture or in a bush; can **변신**: look at an object within P.COPY and press the button → takes that object's type and rot. As an object: third-person orbit camera, V_PROP speed, body radius = max(object r, 0.3) for movement, 돌리기 rotates by ROT, 풀기 turns back (MORPH_CD before morphing again). Setting `morph` can turn disguise off (pure body hiding; then far fewer/no difference otherwise).
- Sneeze: while mode is `seek`, every hider sneezes after P.NOISE s (P.NOISE_LAST during the last P.LAST s), with a private warning P.NOISE_WARN s before. Seekers hear it from the (fuzzed by P.FUZZ) position and get a short on-screen direction arc plus rough area text (`areaOf`). Nobody is told who. Whistling (휘파람, +PT_WHISTLE, cooldown) is a voluntary noise that also resets the sneeze timer.
- Seeker: button **찾았다!** acts on the thing under the crosshair (Rules.aim over all real props + all hiders, reach P.REACH). Real prop → "땡!" and stunned P.STUN (cannot move or press; can still look around). A hider (in any form) → found. Nothing there → P.POKE cooldown only. Phones cannot tell a disguised player from a real prop — nothing in the UI may leak it (no name tags on hiders for seekers, same shadow, same highlight, same collision, no wobble).
- Disguised players block other people exactly like real props (pass them in `more` of moveBody as `{x,y,z,r}`); undisguised players do not block each other.
- Round ends when time is up or no `hide` role remains.
- Score per round: a hider gets `round(150 × survived/seek duration × PT_SEC)` for the time it stayed unfound, +PT_LIVE if never found, +PT_WHISTLE per whistle; a seeker +PT_FIND per find; if everybody was found, each FIRST seeker +PT_ALL. Total over rounds decides the ranking.
- Late join: during `hide` → hider, during `seek` → seeker (not "first"), otherwise `wait` until the next round. Disconnected humans: follow tail-party's behaviour (short grace, then removed; a missing hider must not keep a round alive forever: after ~10 s without news a hider is treated as gone).
- Bots fill in, levels easy / normal / hard.

## Files and owners
| file | module |
|---|---|
| `public/props.js`, `layout.js`, `tools/slots.js`, `public/slots.json`, `tools/slotcheck.js` | PROPS |
| `public/campus.js`, `public/kmladeco.js`, `kmlakit.js`, `kmlachung.js`, `kmladasan.js`, `geocache.js`, `kmla-view.webp`, `public/vendor/*` | CAMPUS |
| `sim.js`, `bots.js`, `tools/botsim.js` | SIM |
| `server.js`, `public/host.html`, `public/host.js`, `tools/servercheck.js`, `package.json`, `package-lock.json`, `start.command`, `.gitignore`, `README.md` | SERVER |
| `public/play.html`, `public/play.js` | PHONE |
| `public/stage.js`, `public/avatar.js`, `public/sfx.js` | STAGE |
Dev-only test pages/screens go to the scratch folder, not the repo. If another module's file is not there yet, code against the contract below with a tiny local stub in scratch, and re-test with the real one when it appears (modules are being written at the same time; check again before you finish).

## Contract: layout.js (PROPS, node)
`pick(W, rnd, { zone, n }) → [{ id:'p0', type, x, y, z, rot }]` real props for one round inside the zone (about 85 for a half map, 150 for the full map), chosen from the authored slots in `public/slots.json`, rounded to cm. `lobby(W) → [...]` ~14 practice props around the 쉼터. `free(W, props) → [{type,x,y,z,rot}]` = slots in the zone left empty this round (bots disguise there).

## Contract: props.js (PROPS, browser ES module)
```
const S = makeProps(scene, { lite })         // InstancedMesh per type (+ blob shadow)
S.set(list)                                   // real props of this round
S.move(id, type, x, y, z, rot, k = 1)         // add/update a moving instance = a disguised player (k: 0..1 pop-in scale). Must look exactly like a real one
S.drop(id)
S.tick(camera)                                // every frame: cull by distance/floor, upload only when changed
S.glow(id | null)                             // highlight the thing under the crosshair (same for real and disguised)
S.icon(type) → dataURL (small transparent PNG for HUD buttons/result lists)
S.mesh(type) → THREE.Mesh                     // a loose copy (stage/replay/first-person effects)
S.dispose()
```
## Contract: campus.js (CAMPUS, browser ES module)
```
const C = makeCampus({ renderer, scene, camera, map, lite, zone })
C.steps()        // generator that builds everything; every `yield` is a rest point, `yield <ms>` = wait that long. Callers pump it in ~7 ms slices in the lobby, or run it dry
C.ready          // true when finished
C.tick(dt)       // every frame (uses camera)
C.setZone(zone)  // draws/removes the soft border at x = ±7.8 ('all' → none)
C.warm(objs)     // generator: compile/upload shaders + textures for the world and the given extra objects, a few per yield
C.dispose()
```
Same light, fog, sky as paintball's THEMES.kmla. It sets scene.background/fog and adds its own lights (which also light avatars and props).

## Contract: avatar.js + sfx.js + stage.js (STAGE, browser ES modules)
avatar.js is tail-party's file plus: `const A = makeCharacter({name, ...}, color, {lite})` → `{ group, animate(dt, moved, st, far), setRole('hide'|'seek'), dispose }`; `st` = `'run' | 'sit' | 'turn'(caught, dizzy) | 'stun'(땡) | 'cheer'`. A seeker is recognisable at a glance (e.g. red 술래 headband/armband + whistle), readable at 25 m. `makeShadows(n)` kept.
sfx.js: tail-party's synth style, no audio files, must respect `ctx.sampleRate` (create every buffer at ctx.sampleRate) and never throw. `makeSfx()` → `{ unlock(), mute(b), from(gain, pan) → same set, step(run), sneeze(), whistle(), poke(), wrong(), found(), caught(), morph(), unmorph(), heart(k), tick(), go(), last(), turn(), win(), lose(), ui() }`.
stage.js (big screen 3D): 
```
const G = makeStage(root, { map, Rules })
await G.prepare(lite, onProgress)     // builds the campus in slices; resolves when it can be shown. Must survive WebGL failure (resolve false)
G.idle({ zone })                      // slow cinematic flight through the zone, WITHOUT props or players (nothing may leak)
G.replay(data, { onCaption(text|null), onDone })   // see "replay" message: show where everybody hid and how they were found, 10–13 s total, last-hidden/most fun first
G.podium?(rows)                       // optional
G.stop(); G.resize(); G.setLite(b)
```

## Contract: sim.js (SIM, node, no networking; bots.js holds the bot brains)
```
const S = require('./sim.js')
const w = S.createWorld(map)     // w.W (Rules world), w.nav, w.mode, w.now (ms server clock), w.t0 (now when the current mode began), w.dur (length of current mode in s), w.list, w.props, w.zone, w.round, w.rounds, w.ev[]
w.set = { rounds:3, hide:30, seek:150, seekers:0, zone:'auto', morph:true }   // server writes these before startMatch
S.add(w, id, { bot:'easy'|'normal'|'hard'|undefined }) ; S.remove(w, id) ; S.get(w, id) ; S.setBotLevel(f, level)
S.startMatch(w) → bool (needs ≥2) ; S.toLobby(w) ; S.step(w)  // exactly 1/60 s
S.move(w, f, { s, T, x, y, z, yaw, pitch, sit }, now)
S.tag(w, f, { s, T, x, y, z, yaw, pitch, id, see }, now)   // id = what the phone says is under its crosshair (or null). Server re-checks: role seek, not stunned/cooling, real prop or a hider rewound to T - lag(see) within reach + tolerance and in clear sight from the given eye. Claims that fail the check count as a poke
S.morph(w, f, { s, id }, now) ; S.unmorph(w, f) ; S.rot(w, f, d) ; S.whistle(w, f)
S.table(w) → rows [{ id, score, gain, finds, live, rank }]
S.replay(w) → object of the "replay" message
```
Fighter `f`: `{ id, bot, role, first, s(spawn seq), x, y, z, yaw, pitch, sit, as (-1 = own body, else TYPES index), rot, stun, cd, noiseAt, score, gain, finds, alive, foundT, by, off }`.
`w.ev` entries (server forwards them): `{k:'round'}` `{k:'mode', mode}` `{k:'spawn', id, s, x,y,z,yaw}` `{k:'last'}` `{k:'morph', id, as, rot}` `{k:'unmorph', id}` `{k:'rot', id, rot}` `{k:'warn', id}` (only to that phone) `{k:'noise', id, kind:'sneeze'|'whistle', x,y,z, area}` (x,y,z already fuzzed; `id` only sent to the maker) `{k:'poke', id}` `{k:'wrong', id, pid, type}` `{k:'found', id, by, as, x,y,z, place, left}` `{k:'turn', id}` (now a seeker) `{k:'role', id, role}` `{k:'end', why:'all'|'time', spots:[{ id, as, place, x,y,z, alive, t, by }], rows}` `{k:'over', rows}`.

## Protocol (SERVER ↔ PHONE), JSON objects with `t`
Handshake, profile/colour/name, hub login, reconnect, clock sync, duplicate tab 4001, PartyLink fast path: same as tail-party (`onPhone`, `common()`, `state`, ping…); keep message names from tail-party for those. New ones:
- phone → server, fast: `{t:'p', s, T, x, y, z, yaw, pitch, sit}` at the frame rate the server announces (NET_STEPS 33/50 ms), numbers rounded (cm, 0.01 rad). Sent also when disguised.
- phone → server, reliable: `{t:'tag', s, T, x, y, z, yaw, pitch, id, see:[id, ms, …]}`, `{t:'morph', s, id}`, `{t:'un'}`, `{t:'rot', d}`, `{t:'whistle'}`.
- server → phone, fast frame: `{t:'f', T, L:[[id, role, x, y, z, yaw, pitch, sit, as, rot], …]}`; role code 0 hide, 1 seek, 2 turn, 3 stunned seeker. During `hide`, seekers get no hiders at all. In `seek` everybody gets everybody.
- server → phone, reliable: `{t:'round', n, of, zone, props:[[type, x, y, z, rot], …] (ids 'p0','p1',… by index), seekers:[ids], hide, seek, morph}` (also sent to anyone who joins/reconnects mid-round and in the lobby with the practice props, n:0), `{t:'mode', mode, T0, dur}`, `{t:'ev', …one of w.ev}`; plus tail-party's `state`.
- phone receives `{t:'me', s, role, x, y, z, yaw, as, rot, stunT, morphT, whistleT}` on (re)spawn, role change or correction.
## Protocol (SERVER ↔ BIG SCREEN)
Same as tail-party's host state/commands (start, lobby, settings, bots, kick…) with the settings above + `lite`. During play the host gets only: mode, T0, dur, round n/of, counts (hidden / found / seekers), and a feed of `found` (names + place) and `wrong` ("○○ 땡!") — never positions, disguises or areas of living hiders (sneeze: only "어디선가 에취!" without the area). At `end`: `{t:'replay', zone, props:[[type,x,y,z,rot]…], players:[{id,name,color}], hide, seek, len, tracks:{ id:[[t, x, y, z, yaw, as, rot, role, sit], …] }, ev:[found/wrong/noise/morph with t], spots, rows, why}` where t = seconds from the start of `hide`, sampled at 4 Hz and only when something changed.

## Quality bar
- Must feel great on iPhone Safari and Android Chrome, portrait-held phones get the rotated layout as in tail-party (`.rot`), safe areas (`--sl/--sr/--st/--sb`), no element cut off at 568×320 … 932×430, start buttons always visible.
- 60 fps on phones: pooled objects, no per-frame allocations in hot loops, resolution auto-tune from tail-party, few draw calls, no shared material between InstancedMesh and Mesh, `lite` option.
- Big screen works in Safari with a 48000 Hz audio context; sound/3D wrapped so that a failure never blanks the page.
- No console errors. Personal data: no real persons' names or faces.
