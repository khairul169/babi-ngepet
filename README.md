# Babi Ngepet

3D stealth game: play a pig at night in a village, steal money from houses with the Ngepet ritual and avoid flashlight beams. Single-player campaign + **4-player online multiplayer** with asymmetric horror roles.

## Play locally

Static client only:

```bash
npx serve .        # or: python3 -m http.server 8000
```

Do not open `index.html` directly from disk: textures and the GLB character models need a server (`fetch`).

Multiplayer server (also serves the static game + WebSocket on one port):

```bash
cd server
npm install
npm start          # or: node server/server.js   -> http://localhost:8787
```

Open `http://localhost:8787` — the page served by the node server automatically connects to `ws://localhost:8787/ws`.
If you serve the client separately on localhost (e.g. `npx serve .` on port 3000), it defaults to `ws://localhost:8787/ws`.

## Multiplayer

**4 players per room — two teams:**
- **Tim Babi:** 1 **Babi Ngepet** (pig) + 1 **Penjaga Lilin** (candle keeper) — **same team / allies**.
- **Tim Hunter:** 2 **Hunter**.

- **Matchmaking**: "Cari Lawan (Matchmaking)" queues until 4 players are found. Private rooms: "Buat Room Privat" creates a 4-letter code; others join with it.
- **Rounds / series**: every room is a series. The winner of each round scores a point for their team (`Tim Babi` or `Tim Hunter`). When a round ends, the result screen shows the series score, then the next round starts automatically after 6 seconds in the same room. Roles are re-randomized every round; the pig is never the same player twice in a row. No new matchmaking is needed between rounds. Leaving mid-series ends the series for everyone: a Hunter leaving awards the round to Tim Babi; Babi or Penjaga leaving awards it to Tim Hunter.
- **Chat**: chat history is drawn directly over the scene at the bottom-left (text + text-shadow, **no panel/background box**). The `💬 Chat [T]` button (top-right, below the objective/alarm HUD) opens a compact input row and shows an unread count `(N)`; on desktop the **`T` key** opens chat (Esc closes, Enter sends), on mobile tap the button. Sending closes it again. Messages are relayed within the room and tagged by role color.
- **Voice chat (WebRTC)**: peer-to-peer audio full mesh between the 4 players in a room, with signaling relayed through the existing WebSocket server (audio never passes through it). Mic is **off by default** — press `🎙️ Suara [V]` (top-right, next to `💬 Chat`) to enable (browser asks for mic permission), click again to latch mute/unmute, `✕` stops and disconnects voice. On **desktop, hold `V` for Push-to-talk**: it temporarily unmutes (auto-enabling the mic if it was off) and re-mutes on release; the top-right buttons and a small `T Chat · tahan V Push-to-talk · F Dash · Spasi Aksi` hint row show the key bindings. A small status line under the buttons shows connection count. Echo cancellation/noise suppression/AGC are enabled; mute state is shared with peers. Uses Cloudflare STUN plus short-lived **Cloudflare Realtime TURN** credentials for strict NATs/firewalls — generated server-side via `CLOUDFLARE_TURN_TOKEN_ID` / `CLOUDFLARE_TURN_API_TOKEN` in `.env` and served at `/turn-credentials` (the TURN secret never leaves the server). Voice requires HTTPS or localhost (GitHub Pages is HTTPS).

### Roles & mechanics

The top-right objective box is role-specific in multiplayer: Babi keeps `Hindari ketahuan sampai berhasil ngepet!`, Penjaga shows `Jaga lilin tetap menyala! Isi minyak & redam angin.` (🕯️), and Hunter shows `Gagalkan Ngepet! Senter Babi, pasang garam & hancurkan minyak.` (🔦). Role objectives use a slightly smaller fitted font (21u / 19u) so they stay inside the HUD box on mobile and desktop.

**🐷 Babi Ngepet (Tim Babi)**
- **Pig speed (×1.5)**: walk 3.3 m/s single-player / 3.6 m/s multiplayer, run 6.9 m/s single-player / 8.1 m/s multiplayer (frenzy +25% still applies; dash is 2× run speed). Villager/human speed ×1.2: single-player guards walk at 1.26 / 1.62 / 2.1 m/s (Mudah/Normal/Sulit); multiplayer Penjaga runs 4.32 m/s (walks 3.0) and Hunters run 4.56 m/s (walk 3.12).
- **Pig stamina (5s run / 10s recovery)**: holding sprint (`Lari` toggle / `Shift`) is limited to **5 seconds** of continuous running. A stamina bar at the bottom center drains from 100% to 0%; when it empties the pig drops to walk speed (3.3 m/s single-player / 3.6 m/s multiplayer), the `Lari` button unlights/dims (intent is kept) and a `Stamina habis!` hint appears. Stamina then recovers over **10 seconds**; sprint is locked until it is 100% full, after which it auto-resumes if Lari/Shift is still held. Dash remains available. In multiplayer the server is authoritative: it drains/caps sprint speed, includes `sta` (0..1) in snapshots, clears the snapshot run flag once exhausted, and resets stamina each round (`BN_STAMINA_SPRINT` / `BN_STAMINA_RECOVER` env overrides, defaults 5 / 10).
- Steal 5 houses by standing in the yellow circles and holding `Ngepet` (Space / button) for 3 seconds each, within 4 minutes.
- **Dash** (`F` key / Dash button, 4s cooldown; 2.5s during frenzy): fast ~6.8 m burst (420 ms at 2× pig run speed, server-validated), can also be used while idle to dash toward your facing direction. Can't steal while dashing.
- **Menyamar jadi bayangan**: stand still (not moving, not performing Ngepet) for ~1.1s to turn into a shadow. While the cloak is active the pig is **completely invisible to Hunters**: no flashlight/cone detection, no proximity detection, no hearing, and the pig avatar is hidden from Hunter clients. Moving, performing Ngepet, or getting stunned breaks the disguise. Salt traps and mystic trace pings still reveal it (those are not hunter vision).
- **Jejak mistis**: as you steal houses and time passes, your mystic trace rises. Above 45% trace the server periodically emits a blurred red ping on the hunters' radar and in the world for ~2.6s.
- If the candle stays out for 10s → **FRENZY**: +25% speed, reduced dash cooldown, and the pig's radar reveals all Hunters everywhere. Relighting the candle ends frenzy.

**🕯️ Penjaga Lilin (Tim Babi — ally of the pig)**
- Guards the candle altar at the center of the village (near the entrance).
- **Does not detect the pig and never adds alarm** — the lantern is just a warm decorative light; only Hunters' flashlights/noise raise the alarm. Penjaga wins when the pig steals 5 houses.
- The flame burns continuously; **Angin kencang** (wind gust) events triple the burn rate unless the keeper is calming it.
- Hold `Rawat` (Space / button) near the altar to **calm the candle** during gusts. Pressing `Rawat` with oil reserve > 0 while the flame is below 95 consumes 1 oil to refill/relight the candle (+45 flame).
- **Only the Penjaga Lilin can relight/refuel the candle and pick up/deliver oil cans — Hunters cannot.**
- **Oil loop**: jerrycans spawn at the 4 green-marked oil spots. **Only the Penjaga** picks one up on touch (HUD hint) and carries it to the altar (max 1 carried; picked cans respawn after 15s) to add to the shared reserve (max 4). Delivering oil only fills the reserve; it never lights the flame by itself.

**🔦 Hunter (2 players, Tim Hunter)**
- Flashlight cone (range 6.5, aimed by the camera) raises the alarm while on the pig; running noise within 6 also contributes. Alarm full = Tim Hunter wins; 5 stolen houses or timeout = Tim Babi wins.
- **Jebakan garam** (salt trap): press `Garam` (Space / button) to place a trap at your feet (7s cooldown, up to 6 active, lasts 25s). A pig stepping on it is stunned for 1.2s, breaks its shadow cloak, takes +0.18 alarm, and is pinged to the team for 3s. Only Hunters can place traps. **Traps cannot be placed on/around the yellow Ngepet capture circle** of an un-stolen house (`trapSiteClearance` 2.2 m from the house mark; server rejects with `trapno` and the HUD shows `Tidak bisa pasang garam di dekat lingkaran rumah!`).
- **Oil sabotage**: Hunters cannot carry/deliver oil; walking over an active oil can destroys it (HUD alert/sound/ring effect, `oilbust` event, can stays gone for 22s) so the Penjaga runs out of refills. Hunter HUD hints guide you to nearby cans (`Dekati kaleng minyak untuk menghancurkannya!`).
- **Indikator ritual Ngepet**: while the pig is performing Ngepet at a house, Hunters see a pulsing crimson beacon at that house (ground rings + vertical light pillar, world marker at the house), a pulsing red ring on their radar, and a flashing HUD badge `🩸 RITUAL NGEPET! NN% · cari sumbernya!` with a red screen-edge glow. It disappears as soon as Ngepet stops or completes.
- **Reduced vision / more fog of war for hunters**: hunters get a much shorter 3D fog distance (near 4.5 / far 19 vs 9 / 32 for Tim Babi), a stronger vignette, a smaller radar reveal radius (house range 18 vs 27, teammate range 11 vs 18). Pig and Penjaga never appear on hunter radar except via trace/trap pings. Nametags are hidden for the pig and only show up close for teammates (occluded by walls).

### Controls

**Desktop (mouse + keyboard):** WASD move, **mouse-look when the pointer is locked** (click the game view to lock; `Esc` releases the lock and pauses single-player; in MP the first `Esc` unlocks for chat/UI and a second `Esc` leaves), wheel zoom, Q/E camera, Shift run, Space act (Ngepet / Rawat / Garam), F dash (pig only), **`T` opens chat** (Enter sends, Esc closes), **hold `V` for Push-to-talk** (temporarily unmutes the mic; auto-enables voice if needed; release to stop), clicking `🎙️ Suara` latches mute/unmute. Touch controls (joystick + Lari/Ngepet/Dash buttons) are hidden on desktop, and the HUD uses a smaller desktop scale (`--u: min(.052vw, .094vh, .8px)`). The game automatically requests fullscreen whenever the window regains focus, on the first tap/click/key press, and explicitly when starting a level, joining matchmaking / creating or joining a room, or when a multiplayer round starts (if not already fullscreen; failures are ignored silently and retried on the next click/tap). **Note:** chat, voice chat and the Babi Dash ability are multiplayer-only — single-player mode has no chat/voice buttons and no Dash button.

**Mobile (touch):** on-screen joystick; **Lari is a toggle** (tap once to sprint — highlighted — tap again to walk), tap **Dash** (Babi MP), and **hold** Ngepet/Rawat/Garam to capture/act. Drag the screen to orbit the camera; tap `💬 Chat` / `🎙️ Suara`; chat history stays transparent at bottom-left. Long-press context menus/callouts are suppressed on controls and the canvas so holding the capture button never opens the browser menu.

**Cursor / pointer lock:** desktop pointer lock hides the cursor only while playing; it is released automatically and the cursor shown whenever a menu appears (pause, round-over/final result) or when a text/chat input needs the mouse. On dual-input laptops the layout follows the primary pointer (`body.desktop` / `body.touch`).

### World, atmosphere & single-player bots

- **Horror atmosphere**: dark desaturated night lighting and deep blue-black fog, a blood-tinted moon with halo, gradient sky dome with twinkling stars, drifting ground-mist sprites, fireflies, flickering warm point lights, occasional distant lightning flashes, plus a CSS vignette/film-grain overlay. Audio is layered: eerie wind + low drone (`assets/sfx/night.wav`) sits under the crickets, and a heartbeat loop (`assets/sfx/heartbeat.wav`) rises with alarm or while a Ngepet ritual is underway. Multiplayer role fog distances (hunter 4.5/19 vs Tim Babi 9/32) are unchanged.
- **Radar / minimap**: circular local radar that rotates with the camera yaw (camera forward = up). The local player is always centered as a bright blue pulsing marker with a translucent blue FOV wedge/triangle (~63°, matching the flashlight/detection cone half-angle) and range rings. Houses, guards, roles, traps, oil spots, candle, ritual marker and trace pings are projected in rotated radar space around the player; hunters keep their reduced reveal radii and heavier rim fog.
- **Ritual awareness in single-player**: while the pig is performing Ngepet, the same crimson ritual beacon appears at the target house and patrol guards sense the ritual — their flashlight cone turns orange, they walk toward the house to investigate, and the hint shows `Warga mendekat!`. Guards still only raise the alarm when they actually see or hear the pig.
- **Procedural village (randomized every spawn/round)**: the map is re-rolled from a fresh seed on every single-player start and every multiplayer round. Lots are laid out on a 10.5 m grid (levels 1–4: 4×3, levels 5–8: 5×4, `Z0 = -25`), but **house positions are jittered inside each lot, orientations are random (0/90/180/270°), and kinds/materials** (plaster house vs log cabin, porch houses, gardens, clothes-line lots) vary per seed. Entrance landmarks (porch house, blue shed, side houses, garden, clothes line) are also jittered, extra free-standing concrete wall segments with optional pillars are placed randomly, and yard props (fences, mopeds, clothes lines, trees, ferns, mushrooms) follow each house's actual randomized position/rotation. Placement uses collision checks + a BFS reachability check so every capture mark, the candle altar, oil spots and spawns stay reachable. The MP server sends the round seed in `start`; clients build the identical map from it.
- **Vegetation, grass & props**: grass uses a cut-out tuft sprite (`assets/textures/grass_tuft.webp`) on crossed alpha-tested cards in a single `InstancedMesh`; scattered fences, walls, trees, ferns and mushrooms are batched into InstancedMeshes as well (one draw call per model primitive). Trees are kept clear of house roofs, and grass is filtered out of building/wall footprints.
- **Desktop UI / input**: desktop browsers get a smaller HUD scale (capped at 0.8 px per unit), no touch joystick/action buttons, pointer-lock third-person mouse-look (click view; Esc unlocks and pauses single-player; cursor returns on all menus/end screens), `T` chat key and hold-`V` push-to-talk; mobile keeps the touch joystick/buttons and drag-to-look unchanged.
- **Portrait rotate guide (mobile)**: on touch phones held upright (`innerHeight > innerWidth`), a full-screen guide (`#rotate`: animated rotating phone icon, `Putar HP ke Lanskap`) asks the player to rotate the device to landscape; it hides automatically in landscape, re-arms for the next portrait session, and has a `Tetap Lanjut` button to dismiss it for the current portrait session. Desktop / narrow desktop windows never show it.
- **Babi hutan (wild boar) look & custom colors**: `pig.glb` is now a dark wild boar (babi hutan) with a smooth charcoal-brown hide, curved ivory tusks (taring), a dorsal mane crest and male anatomy, while keeping the money sack; the fur is a pale detail map tinted in-engine via the `BoarFur` material, with sack/rope/tusks/mane on `BoarGear`. `villager.glb` splits its tank top into a tintable `Shirt` material. The main menu has a **Kustomisasi** screen with pig-fur colours (10 palette swatches + colour picker) and human shirt colours (12 palette swatches + colour picker), saved in `localStorage['babi-look']`: the pig colour previews in the menu and applies to the pig in single-player, the shirt colour is worn by single-player guards, and in multiplayer every player's `pig`/`shirt` colours are sent with `queue`/`create`/`join`, kept in the server roster and applied on all clients (Babi fur on the shared pig, each human's shirt on their villager).
- **Online player count**: the main menu, Kustomisasi and multiplayer/lobby screens show the **total players online** (`N pemain online` with a green status dot) under the title. On menu entry the client polls `GET /online` on the WebSocket server (derived from the active `?ws=` / `MP_PROD_WS_URL` URL, CORS-enabled, `no-store`), refreshes it every 8 s while on a menu, and updates instantly from `{ t: 'online', count }` WebSocket broadcasts whenever a player connects or disconnects while in multiplayer. If the server endpoint is missing/unreachable the row stays hidden until a count is available (no broken placeholder).
- **Performance & loading**: boot and every level/round start show a full-screen loading overlay ("Memuat model 3D…" with `n/16` model progress, then "Menyiapkan kampung…") while the map builds and shader programs/textures are warmed up (`renderer.compile` + one off-screen warm-up render), so the first visible frame doesn't hitch. The main loop pauses rendering behind the overlay, and grass texture/geometry/material are cached and reused across rounds.
- **Graphics quality (Pengaturan → Kualitas grafis)**: **Tinggi (High)** is the default on desktop and **Rendah (Low)** is the default on mobile; the choice is saved in `localStorage['babi-quality']` and switching reloads the page (antialias/shadows are set at boot).
  - **High**: shadow map on (2048², desktop updates throttled to ~20 fps), DPR cap 2, antialias on, anisotropy 4, full grass/trees/fences/ferns, 18 mist sprites & 46 fireflies.
  - **Low**: **no shadows** (`shadowMap.enabled=false`, `sun.castShadow=false`), DPR cap 1, antialias off, anisotropy 1, ~1/3 of the grass density, 42% fewer trees, 30% fewer fences, 32% fewer ferns/mushrooms, no random extra yard mopeds, fewer extra clotheslines/fences, 10 mist & 22 fireflies, and distant guard animation updates skipped.
  - **Low-end phones** (≤4 cores or ≤4 GB RAM, on Low) drop further: DPR 0.85, ~1/5 grass, 35% trees, 45% fences/ferns. `?lowfx=1` (or legacy `localStorage['babi-lowfx']='1'`) forces this lowest tier for testing; choosing a quality in Pengaturan clears the override.

### Server tuning (optional env vars)

Useful for local testing or customizing the candle pacing:

```
PORT=8787
BN_CANDLE_BURN=0.55        # flame %/s base burn (default 0.55)
BN_FRENZY_GRACE=10000      # ms candle must stay out before frenzy
BN_GUST_FIRST=12000        # ms until first wind gust (min)
BN_GUST_FIRST_VAR=8000
BN_GUST_MS=6000            # gust duration
BN_GUST_GAP=16000          # ms between gusts (min)
BN_GUST_GAP_VAR=10000

# Cloudflare Realtime TURN for voice chat (optional; STUN only works without it)
CLOUDFLARE_TURN_TOKEN_ID=...     # TURN key ID (uid) from Cloudflare Dashboard > Realtime > TURN Server
CLOUDFLARE_TURN_API_TOKEN=...    # TURN key secret (k1...) - keep server-side only!
CLOUDFLARE_TURN_TTL=3600         # short-lived credential lifetime in seconds (60..172800)
```

The server loads env vars from `server/.env` (recommended) or a repo-root `.env` via **dotenv**; real environment variables always take precedence. Copy `server/.env.example` to `server/.env` and fill the Cloudflare TURN values. `.env` is gitignored. Without TURN env vars the server still runs and voice chat falls back to STUN only.

## Deploy: frontend on GitHub Pages, server on another host

The WebSocket server supports CORS from any origin (`Access-Control-Allow-Origin: *` on HTTP endpoints + OPTIONS preflight, and WebSocket handshakes accept any `Origin`). Deploy `server/` (with `js/layout.js`, `server/package.json`, `server/package-lock.json`, Node 18+) to any host that runs Node (Render, Railway, Fly.io, VPS, etc.) and run `npm install` there (includes `ws` + `dotenv`). The server listens on `process.env.PORT || 8787`, exposes WebSocket at `/ws`, a health check at `/health`, and `/turn-credentials` for short-lived Cloudflare TURN credentials (cached server-side; returns `{ iceServers: [] }` when TURN env vars are not set). For voice chat across strict NATs set `CLOUDFLARE_TURN_TOKEN_ID` and `CLOUDFLARE_TURN_API_TOKEN` in the host's environment variables (or `server/.env` from `server/.env.example`); never commit `.env`. Use TLS (`wss://`) in production — browsers also require HTTPS (or localhost) for microphone access.

Point the GitHub Pages client at your server in one of these ways:

1. **Build-time constant (recommended)**: the prod URL is set at the top of `src/game.ts` and rebuilt:

   ```ts
   const MP_PROD_WS_URL = 'wss://babi-ngepet-game.rul.sh/ws';
   ```

   ```bash
   npx -p typescript@5.6.3 tsc src/game.ts --target es2019 --lib dom,es2019 --strict --outDir js
   ```

   (Or edit the same `MP_PROD_WS_URL` constant near the top of the compiled `js/game.js` directly.)
2. **One-time URL override**: open `https://khairul169.github.io/babi-ngepet/?ws=wss://your-server.example.com/ws` — the value is saved to `localStorage` for later visits.
3. If `MP_PROD_WS_URL` is empty and there is no `?ws=` parameter, the client falls back to local defaults on localhost, and on GitHub Pages shows a message that the multiplayer server is not configured yet.

Resolution order: `?ws=` query → `MP_PROD_WS_URL` → `localStorage` → local default (`ws://localhost:8787/ws`).

## Server protocol (summary)

- Client → server: `queue`, `create`, `join`, `leave` (the first three also carry the player's custom `pig`/`shirt` colours as 24-bit RGB ints, sanitised by the server; defaults `0x5f5048` / `0xf0eee8`), `input`, `chat`, `voice`, `ping`. Inputs carry `x, z, r, a (act), run, d (pig dash request)`. `voice` is either directed `{ to, d: { sdp } | { ice } }` signaling for WebRTC or a room broadcast `{ d: { st: 'on' | 'muted' | 'off' } }`; the server validates room membership, caps SDP/ICE sizes (WS max payload 24 KB) and drops unknown/oversized targets.
- Server → client: `queued`, `room`, `online` (`{ count }` broadcast on connect/disconnect), `start` (includes the procedural map `seed` + `level`; each roster entry carries the player's custom `pig`/`shirt` colours), `snap`, `over`, `cancelled`, `chat`, `voice` (`{ from, d }` relayed signaling/state, plus `st: 'off'` when a player leaves), `trap`, `trapno` (trap rejected on a capture site), `oilbust` (`{ x, z, by }` when a Hunter destroys an oil can), `error`, `pong`.
- HTTP: `GET /health` (includes `online`), `GET /online` (`{ online }`, no-store) and `GET /turn-credentials` (CORS-enabled JSON `{ iceServers, ttl, configured }`; credentials are generated from `CLOUDFLARE_TURN_TOKEN_ID` / `CLOUDFLARE_TURN_API_TOKEN` via Cloudflare's `generate-ice-servers` API and cached until shortly before expiry).
- Snapshots carry positions/roles, per-slot act/run/carry/hidden/stun, pig stamina (`sta`, 0..1), stolen houses, the house index currently being robbed (`nh`, `-1` when none — drives the hunter ritual indicator), alarm, per-player sight/hear flags (hunters only), candle flame, oil reserve, oil-spot availability, gust state, frenzy, trace, traps and ping position.
- The server is authoritative for round rules: steal progress, alarm, line-of-sight raycasts against the shared seeded procedural layout (`js/layout.js` — server picks a random level + seed per round and sends the seed in `start`; both Node and the browser generate the identical houses, props, walls and colliders from it), candle/oil/gust/frenzy, salt traps, dash/stun speed caps, scoring, round transitions and role randomization.

## 3D models (rigged, animated, mobile-optimized)

Characters and world props are real skinned/static GLB models loaded at runtime by `js/glb.js` (small dependency-free glTF-binary loader on top of the bundled three.js r149: skinning, multi-material static meshes, WebP textures, alpha cutout/blend, `AnimationMixer` clips). The old procedural models (`js/models.js`) are gone.

| File | Used for | Details | Mesh | Textures | Size |
|---|---|---|---|---|---|
| `assets/models/pig.glb` | Babi Ngepet (wild boar / babi hutan) | 17-joint rig, clips `Idle`/`Walk`/`Run`/`Act`; 2 materials `BoarFur` (smooth tintable hide) + `BoarGear`; tusks, dorsal mane, male anatomy | ~4.8k tris | 512x WebP basecolor + normal | ~350 KB |
| `assets/models/villager.glb` | Warga (single-player), Hunter, Penjaga Lilin | 23-joint rig, clips `Idle`/`Walk`/`Run`; 2 materials `Body` + `Shirt` (tintable tank top) | ~3.3k tris | 512x WebP basecolor + normal | ~301 KB |
| `assets/models/house.glb` | Plaster village house (grid `wall` houses + porch landmarks), 6.5× | static, 1 material | ~3.5k tris | 512² WebP basecolor + normal | ~230 KB |
| `assets/models/cabin.glb` | Wooden log cabin — grid `cream` houses, 1.1× | static, 7 materials (incl. glass) | 4.2k tris | 6× 256² WebP basecolor | ~491 KB |
| `assets/models/shed.glb` | Blue worn shed — `shedHouse` landmark, 1.1× | static, 6 materials (incl. glass) | 2.1k tris | 5× 256² WebP basecolor | ~188 KB |
| `assets/models/scooter.glb` | Suzuki PV 50 moped under the shed lean-to | static, 1 material | 3.7k tris | 512² WebP basecolor + normal | ~167 KB |
| `assets/models/clothesline.glb` | Old metal clothes line with rags at the laundry spot | static, 1 material, normalized 1.9 m tall | 2.8k tris | 512² WebP basecolor | ~130 KB |
| `assets/models/fence.glb` | Tall wooden plank fence section (garden/yards, batched) | static, 2.30 m long × 1.62 m tall | 305 tris | 512² WebP basecolor | ~56 KB |
| `assets/models/fence_long.glb` | Long wooden fence section (garden/yards, batched) | static, 2.27 m long × 1.25 m tall | 694 tris | 512² WebP basecolor | ~83 KB |
| `assets/models/wall.glb` / `wall_pillar.glb` | Concrete perimeter/backyard walls & pillars (`data.walls`, batched) | static, 5.0×3.07×0.42 m panel / 0.75×3.06×0.81 m pillar | 20 / 52 tris | 512² WebP basecolor + normal | ~79 / ~81 KB |
| `assets/models/tree.glb` | Tree variant A (boundary / garden / house-side trees) | static, normalized height 1.0 | 816 tris | 256² WebP RGBA cutout | ~74 KB |
| `assets/models/tree2.glb` | Tree variant B (mixed ~38% into all trees) | static, 2 materials (bark + cutout leaves), height 1.0 | 1.1k tris | 512² WebP bark + 512×256 RGBA leaves | ~215 KB |
| `assets/models/fern.glb` / `fern2.glb` | Ferns scattered around trees, garden and houses | static, alpha-cutout | 116 / 162 tris | 512×256 / 256×512 WebP RGBA | ~52 / 44 KB |
| `assets/models/mushroom.glb` | Tiny mushroom clusters near trees/houses | static, alpha-cutout | 4 tris | 256² WebP RGBA | ~15 KB |

How they are optimized for mobile:
- Raw sources live in `assets/models/src/` (gitignored): pig/villager/house (~13.5/9.4/15.8 MB Meshy GLBs), plus Sketchfab/user packs — `wooden_log_cabin` 14.0 MB, `worn_shed` 13.3 MB, `low_poly_vegetation_for_games` 5.8 MB (17 objects / 17 materials), `mobile_optimized_suzuki_pv_50` 2.0 MB, `Old_cloth_Line_game_asset` 18.4 MB, `Modular_fence_sections_of_wooden_planks` 5.0 MB, `tree_low_poly_lowpoly` 0.17 MB, `wall_low_poly` 4.0 MB (panel + pillars). The build bakes node transforms, welds/decimates where needed (cabin 8.8k→4.2k tris, clothesline 4.6k→2.8k, pig/villager/house as before), drops metallicRoughness/AO textures, keeps only basecolor (+ normal for pig/villager/house/scooter/wall), resizes textures (256² for multi-material buildings, 512² for single-material props/foliage/walls) and encodes everything as WebP.
- Multi-material meshes (cabin 7 mats, shed 6, tree2 2) are joined into one mesh with multiple primitives; `js/glb.js` clones materials per instance and shares geometry/textures across instances. Glass stays `BLEND`; foliage uses `alphaTest` `MASK` (cutoff 0.4). Skinned characters may also be multi-primitive (`pig.glb` 2 mats, `villager.glb` 2 mats): `js/glb.js` merges the primitives into one skinned geometry with groups + a material array, and spawned instances expose `inst.materials` and `inst.mat(name)` so the game can tint `BoarFur` / `Shirt` independently.
- Runtime: all 16 GLB models total ~2.5 MB, plus the standalone grass sprite `assets/textures/grass_tuft.webp` (~28 KB, keyed out of the supplied grass PNG by `tools/build_grass.py`); the loading overlay shows model progress (`n/16`) until ready, then warms up the first world behind the overlay.
- House sizes / procedural layout (`js/layout.js`): `generate(index, seed?)` uses a fresh random seed by default (or a given seed for reproducible maps / MP sync). Lots use spacing `S = 10.5` m starting at `Z0 = -25` — levels 1–4 are 4×3, levels 5–8 are 5×4 (`bounds = { x: cols*S/2, z: Z0 - (rows-1)*S - 6 }`, `cellSize: S`). House centres are jittered inside each lot (up to ±2 m, with retries/smaller fallbacks), orientations are chosen from 0/90/180/270°, and kinds/materials from plaster house or log cabin; entrance landmarks, gardens and clothes lines are jittered too. `house.glb` at 6.5× → 5.1×5.1 m collider, steal mark 3.75 m in front; `cabin.glb` at 1.1× → 5.2×3.8 m collider, mark 2.95 m in front; `shed.glb` at 1.1× → 6.0×4.0 m collider, mark 3.15 m in front. Grid houses with `cream` material use the log cabin; `wall` houses use the plaster house. Each solid placement checks collisions, mark clearance, keep-clear zones (spawn/candle/oil/guard start) and free approach spots; random walls also pass a BFS reachability test.
- Concrete walls: `js/layout.js` generates perimeter side walls at `x = ±(bounds.x - 0.5)`, a back wall at `bounds.z + 1.2` and corner/front pillars, plus 3–6 random free-standing backyard/compound wall segments (`z < -17.5`) with optional end pillars chosen by rejection sampling; their colliders are added to `solids` so server and client agree, and any candidate that would cut off a mark/oil spot/candle is rejected. The client renders all entries of `data.walls` as batched `wall.glb` / `wall_pillar.glb` instances at `WALL_SCALE = 0.85`.
- Props: the Suzuki PV 50 sits under the shed lean-to and at extra yard spots; the old metal clothes line is placed at randomized `clothes` spots (entrance yard + random lots) and some yards; modular plank fences (tall + long) follow each house's actual position/rotation; ferns, mushrooms and the second tree variant from the vegetation pack are scattered around yards, alleys, houses and boundary trees. Scattered fences, walls, trees, ferns and mushrooms are collected into `batchRecs` and flushed into `InstancedMesh` batches (one draw call per model primitive).
- Trees: both tree GLBs are normalized to height 1.0 with trunk base at origin; boundary/garden trees are 5–8 m and yard trees are capped at ~3.5–4.5 m, mixing variants deterministically (~38% `tree2`). Every tree goes through `treeClear()`/`houseRoofHalf()`, which reject positions whose canopy radius (`height * 0.35` for `tree.glb`, `height * 0.42` for `tree2.glb`, + 0.2 m) would overlap any house roof or leave the playable bounds, so trees never clip into houses.

Animation:
- **Villager**: retargeted from the CC0 **Universal Animation Library** by Quaternius (`Idle_Loop` → `Idle`, `Walk_Loop` → `Walk`, `Jog_Fwd_Loop` → `Run`). Torso/head copy world rest-deltas (keeps hip/shoulder twist), limbs aim along the source bone directions, then baked to keyframes on the villager rig. Source: `UAL1_Standard.glb` (see below).
- **Pig**: authored procedurally on its own rig in `tools/build_models.py` (trot walk with diagonal leg pairs, bouncy dash run, idle breathing/ear/tail motion, rooting `Act` with snout down and hind wiggle).
- Game logic picks clips per state: pig → `Idle` / `Walk` / `Run` (running/dash/frenzy) / `Act` (holding Ngepet); villagers → `Idle` when standing/looking, `Walk` when patrolling, `Run` for Shift-run Hunters/keepers (single-player guards always use `Walk`).

Rebuilding the models (optional, needs Blender 5.2+):
```bash
# 1. Download the CC0 UAL1 source (7.6 MB) from the NafisRayan/Animate-Rigged-Humanoid-No-Blender repo:
#    "Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb"
# 2. Keep the raw source GLBs in assets/models/src/.
blender -b --factory-startup --python tools/build_models.py -- --ual /path/to/UAL1_Standard.glb
# options: --only pig | villager | house | tree | cabin | shed | scooter | clothesline | fence | wall | vegetation | props (all new props incl. wall) | both | all
# (--only pig/house/tree/props/... do not need the UAL file)
# standalone assets:
python tools/build_grass.py    # keyed grass tuft -> assets/textures/grass_tuft.webp
python tools/gen_audio.py      # eerie ambience night.wav + heartbeat.wav -> assets/sfx/
```
Details and credits: `assets/models/README.md`. Asset credit summary: tree by 00amza (CC-BY-4.0), cabin & shed by donnichols (CC-BY-4.0), vegetation by denoises (CC-BY-4.0), Suzuki PV 50 by Jorma Rysky (CC-BY-4.0), Wall low poly by adventurer (CC-BY-4.0) — all via Sketchfab; clothes line, modular fence and grass sprite sources were supplied without embedded license metadata.

Lighting note: the directional shadow uses `bias` + `normalBias` (`PCFSoftShadowMap`) to avoid shadow-acne banding on the pig's skin and clothes; atmosphere layers (sky dome, stars, mist, fireflies, lightning, flicker, heartbeat) are all cheap CPU/Points/Sprite updates with no extra render passes, and grass/props are GPU-instanced.

## Build (TypeScript → js/game.js)

```bash
npx -p typescript@5.6.3 tsc src/game.ts --target es2019 --lib dom,es2019 --strict --outDir js
```

`js/glb.js` is plain ES5 JavaScript (no build step). The multiplayer server's static file handler includes `.glb` (`model/gltf-binary`) and `.webp` MIME types.

**Cache busting:** `index.html` loads local CSS/JS with a version query (`style.css?v=20261225-9`, `js/layout.js?v=20261225-9`, `js/glb.js?v=20261225-9`, `js/game.js?v=20261225-9`), and `bootModels()` appends `?v=20261225-5` (`MODEL_V`) to every model GLB URL so updated models/textures are not served from the HTTP cache. Bump the CSS/JS `?v=` value (currently `20261225-9`) when shipping client changes and `MODEL_V` (currently `20261225-5`) when model GLBs change so GitHub Pages/browser caches pick up the new files immediately.
