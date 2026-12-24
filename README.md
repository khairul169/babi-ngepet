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
- **Chat**: in-game chat box (bottom-left), visible during rounds and the result screen; messages are relayed within the room and tagged by role color.

### Roles & mechanics

**🐷 Babi Ngepet (Tim Babi)**
- Steal 5 houses by standing in the yellow circles and holding `Ngepet` (Space / button) for 3 seconds each, within 4 minutes.
- **Dash** (`F` key / Dash button, 4s cooldown; 2.5s during frenzy): short burst of speed, can also be used while idle to dash toward your facing direction. Can't steal while dashing.
- **Menyamar jadi bayangan**: stand still (not moving, not performing Ngepet) for ~1.1s to turn into a shadow. While the cloak is active the pig is **completely invisible to Hunters**: no flashlight/cone detection, no proximity detection, no hearing, and the pig avatar is hidden from Hunter clients. Moving, performing Ngepet, or getting stunned breaks the disguise. Salt traps and mystic trace pings still reveal it (those are not hunter vision).
- **Jejak mistis**: as you steal houses and time passes, your mystic trace rises. Above 45% trace the server periodically emits a blurred red ping on the hunters' radar and in the world for ~2.6s.
- If the candle stays out for 10s → **FRENZY**: +25% speed, reduced dash cooldown, and the pig's radar reveals all Hunters everywhere. Relighting the candle ends frenzy.

**🕯️ Penjaga Lilin (Tim Babi — ally of the pig)**
- Guards the candle altar at the center of the village (near the entrance).
- **Does not detect the pig and never adds alarm** — the lantern is just a warm decorative light; only Hunters' flashlights/noise raise the alarm. Penjaga wins when the pig steals 5 houses.
- The flame burns continuously; **Angin kencang** (wind gust) events triple the burn rate unless the keeper is calming it.
- Hold `Rawat` (Space / button) near the altar to **calm the candle** during gusts. Pressing `Rawat` with oil reserve > 0 while the flame is below 95 consumes 1 oil to refill/relight the candle (+45 flame).
- **Only the Penjaga Lilin can relight or refuel the candle with oil — Hunters cannot relight it.**
- **Oil loop**: jerrycans spawn at the 4 green-marked oil spots (15s respawn). Non-pig players pick one up on touch (HUD hint) and deliver it near the altar to add to the shared reserve (max 4). Delivering oil only fills the reserve; it never lights the flame by itself.

**🔦 Hunter (2 players, Tim Hunter)**
- Flashlight cone (range 6.5, aimed by the camera) raises the alarm while on the pig; running noise within 6 also contributes. Alarm full = Tim Hunter wins; 5 stolen houses or timeout = Tim Babi wins.
- **Jebakan garam** (salt trap): press `Garam` (Space / button) to place a trap at your feet (7s cooldown, up to 6 active, lasts 25s). A pig stepping on it is stunned for 1.2s, breaks its shadow cloak, takes +0.18 alarm, and is pinged to the team for 3s. Only Hunters can place traps.
- **Oil runner**: can carry oil cans to the altar reserve, but cannot relight the candle.
- **Reduced vision / more fog of war for hunters**: hunters get a much shorter 3D fog distance (near 4.5 / far 19 vs 9 / 32 for Tim Babi), a stronger vignette, a smaller radar reveal radius (house range 18 vs 27, teammate range 11 vs 18). Pig and Penjaga never appear on hunter radar except via trace/trap pings. Nametags are hidden for the pig and only show up close for teammates (occluded by walls).

### Controls

WASD / joystick move, drag or Q/E camera, Shift run, Space / act button (context: Ngepet / Rawat / Garam), F or Dash button (pig only), Esc leaves an active multiplayer round. Chat input takes keyboard focus while typing.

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
```

## Deploy: frontend on GitHub Pages, server on another host

The WebSocket server supports CORS from any origin (`Access-Control-Allow-Origin: *` on HTTP endpoints + OPTIONS preflight, and WebSocket handshakes accept any `Origin`). Deploy `server/` (with `js/layout.js`, `server/package.json`, `server/package-lock.json`, Node 18+) to any host that runs Node (Render, Railway, Fly.io, VPS, etc.). The server listens on `process.env.PORT || 8787`, exposes WebSocket at `/ws`, and has a health check at `/health`. Use TLS (`wss://`) in production.

Point the GitHub Pages client at your server in one of these ways:

1. **Build-time constant (recommended)**: set the prod URL at the top of `src/game.ts` and rebuild:

   ```ts
   const MP_PROD_WS_URL = 'wss://your-server.example.com/ws';
   ```

   ```bash
   npx -p typescript@5.6.3 tsc src/game.ts --target es2019 --lib dom,es2019 --strict --outDir js
   ```

   (Or edit the same `MP_PROD_WS_URL` constant near the top of the compiled `js/game.js` directly.)
2. **One-time URL override**: open `https://khairul169.github.io/babi-ngepet/?ws=wss://your-server.example.com/ws` — the value is saved to `localStorage` for later visits.
3. If `MP_PROD_WS_URL` is empty and there is no `?ws=` parameter, the client falls back to local defaults on localhost, and on GitHub Pages shows a message that the multiplayer server is not configured yet.

Resolution order: `?ws=` query → `MP_PROD_WS_URL` → `localStorage` → local default (`ws://localhost:8787/ws`).

## Server protocol (summary)

- Client → server: `queue`, `create`, `join`, `leave`, `input`, `chat`, `ping`. Inputs carry `x, z, r, a (act), run, d (pig dash request)`.
- Server → client: `queued`, `room`, `start`, `snap`, `over`, `cancelled`, `chat`, `trap`, `error`, `pong`.
- Snapshots carry positions/roles, per-slot act/run/carry/hidden/stun, stolen houses, alarm, per-player sight/hear flags (hunters only), candle flame, oil reserve, oil-spot availability, gust state, frenzy, trace, traps and ping position.
- The server is authoritative for round rules: steal progress, alarm, line-of-sight raycasts against the shared deterministic layout (`js/layout.js` — used by both the browser renderer and Node), candle/oil/gust/frenzy, salt traps, dash/stun speed caps, scoring, round transitions and role randomization.

## 3D models (rigged, animated, mobile-optimized)

Characters are real skinned GLB models loaded at runtime by `js/glb.js` (small dependency-free glTF-binary loader on top of the bundled three.js r149: skinning, WebP textures, `AnimationMixer` clips). The old procedural models (`js/models.js`) are gone.

| File | Used for | Rig | Clips | Mesh | Textures | Size |
|---|---|---|---|---|---|---|
| `assets/models/pig.glb` | Babi Ngepet | 17 joints (spine, head, ears, tail, 4 legs) | `Idle`, `Walk`, `Run`, `Act` (Ngepet ritual) | ~4.2k tris | 512² WebP basecolor + normal | ~312 KB |
| `assets/models/villager.glb` | Warga (single-player), Hunter, Penjaga Lilin | 23 joints (Mixamo/UAL-style humanoid) | `Idle`, `Walk`, `Run` | ~3.3k tris | 512² WebP basecolor + normal | ~295 KB |
| `assets/models/house.glb` | All village houses (grid + porch/shed landmarks), scaled 6.5× | static mesh | — | ~3.5k tris | 512² WebP basecolor + normal | ~230 KB |
| `assets/models/tree.glb` | Trees: boundary, garden and house-side trees (height 5–8 m) | static mesh | — | 816 tris | 256² WebP RGBA cutout (alphaTest) | ~74 KB |

How they are optimized for mobile:
- Raw sources live in `assets/models/src/` (gitignored): 14 MB pig (59k verts / 20k tris), 9.8 MB villager (26k verts / 8.8k tris), 16.6 MB house (35.5k verts / 13k tris) — each with 3×2048² PNG textures — and a 0.17 MB tree pack (two 816/813-tri trees, 256² RGBA PNG). The build welds duplicate vertices, decimates characters/house with Blender's collapse decimator, keeps only what's needed (basecolor + normal for opaque meshes; basecolor with alpha cutout for the tree; metallicRoughness dropped), and encodes textures as WebP (`export_image_format=WEBP`).
- One material per model. Character geometry/textures/clips are shared between instances (each guard/hunter/penjaga gets its own bones + mixer; pig rig is persistent). Houses and trees are static `Mesh` instances from their GLB (geometry + textures shared; cream houses get a warm material tint; tree material uses `alphaTest` cutout, double-sided).
- Runtime: all three model downloads total ~0.9 MB (vs ~40 MB raw); boot screen shows "Memuat model 3D…" until ready.
- House size: `house.glb` is normalized (footprint ~1.0, height 0.77) and rendered at `HOUSE_SCALE = 6.5` → ~5 m tall, ~6.5 m roof footprint; the model walls/veranda (~5.1 m square) are centered on the house origin and the shared layout collider/mark matches that (`w=d=5.1`, steal mark 3.75 m in front of the house origin).
- Trees: `tree.glb` (Tree 1 from the low-poly pack) is normalized to height 1.0 with trunk base at origin; game scales 5–8 m per tree. `js/glb.js` supports static meshes and `MASK`/`BLEND` alpha modes.

Animation:
- **Villager**: retargeted from the CC0 **Universal Animation Library** by Quaternius (`Idle_Loop` → `Idle`, `Walk_Loop` → `Walk`, `Jog_Fwd_Loop` → `Run`). Torso/head copy world rest-deltas (keeps hip/shoulder twist), limbs aim along the source bone directions, then baked to keyframes on the villager rig. Source: `UAL1_Standard.glb` (see below).
- **Pig**: authored procedurally on its own rig in `tools/build_models.py` (trot walk with diagonal leg pairs, bouncy dash run, idle breathing/ear/tail motion, rooting `Act` with snout down and hind wiggle).
- **Tree**: low-poly tree model static mesh; leaves use an alpha-cutout WebP texture (`alphaMode: MASK`, cutoff 0.4) so foliage blends into the night scene and casts leafy shadows.
- Game logic picks clips per state: pig → `Idle` / `Walk` / `Run` (running/dash/frenzy) / `Act` (holding Ngepet); villagers → `Idle` when standing/looking, `Walk` when patrolling, `Run` for Shift-run Hunters/keepers (single-player guards always use `Walk`).

Rebuilding the models (optional, needs Blender 5.2+):
```bash
# 1. Download the CC0 UAL1 source (7.6 MB) from the NafisRayan/Animate-Rigged-Humanoid-No-Blender repo:
#    "Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb"
# 2. Keep the raw source GLBs in assets/models/src/ (pig, villager, house, tree_low_poly_lowpoly.glb).
blender -b --factory-startup --python tools/build_models.py -- --ual /path/to/UAL1_Standard.glb
# options: --only pig | --only villager | --only house | --only tree | --only both (pig+villager) | --only all
# (--only pig, --only house and --only tree do not need the UAL file)
```
Details and credits: `assets/models/README.md`. Tree asset credit: "Tree low poly lowpoly" by **00amza** (Sketchfab, CC-BY-4.0).

Lighting note: the directional shadow now uses `bias` + `normalBias` (`PCFSoftShadowMap`) to avoid shadow-acne banding on the pig's skin and clothes.

## Build (TypeScript → js/game.js)

```bash
npx -p typescript@5.6.3 tsc src/game.ts --target es2019 --lib dom,es2019 --strict --outDir js
```

`js/glb.js` is plain ES5 JavaScript (no build step). The multiplayer server's static file handler includes `.glb` (`model/gltf-binary`) and `.webp` MIME types.
