# Babi Ngepet

3D stealth game: play a pig at night in a village, steal money from houses with the Ngepet ritual and avoid flashlight beams. Single-player campaign + **4-player online multiplayer** with asymmetric horror roles.

## Play locally

Static client only:

```bash
npx serve .        # or: python3 -m http.server 8000
```

Do not open `index.html` directly from disk: textures need a server.

Multiplayer server (also serves the static game + WebSocket on one port):

```bash
cd server
npm install
npm start          # or: node server/server.js   -> http://localhost:8787
```

Open `http://localhost:8787` — the page served by the node server automatically connects to `ws://localhost:8787/ws`.
If you serve the client separately on localhost (e.g. `npx serve .` on port 3000), it defaults to `ws://localhost:8787/ws`.

## Multiplayer

**4 players per room:** 1 **Babi Ngepet**, 1 **Penjaga Lilin** (candle keeper), and 2 **Hunter** (warga/patroli).

- **Matchmaking**: "Cari Lawan (Matchmaking)" queues until 4 players are found. Private rooms: "Buat Room Privat" creates a 4-letter code; others join with it.
- **Rounds / series**: every room is a series. The winner of each round scores a point for their side (`🐷 Babi` or `🔦 Hunter`). When a round ends, the result screen shows the series score, then the next round starts automatically after 6 seconds in the same room. Roles are re-randomized every round; the pig is never the same player twice in a row. No new matchmaking is needed between rounds. Leaving mid-series ends the series for everyone.
- **Chat**: in-game chat box (bottom-left), visible during rounds and the result screen; messages are relayed within the room and tagged by role color.

### Roles & mechanics

**🐷 Babi Ngepet (pig)**
- Steal 5 houses by standing in the yellow circles and holding `Ngepet` (Space / button) for 3 seconds each, within 4 minutes.
- **Dash** (`F` key / Dash button, 4s cooldown; 2.5s during frenzy): short burst of speed, can also be used while idle to dash toward your facing direction. Can't steal while dashing.
- **Menyamar jadi bayangan**: stand still (not moving, not performing Ngepet) for ~1.1s to turn into a shadow — hunters can only spot you with their flashlight within 2.8 units (or point-blank under 1.2), instead of the normal 6.5. Moving or acting breaks the disguise.
- **Jejak mistis**: as you steal houses and time passes, your mystic trace rises. Above 45% trace the server periodically emits a blurred red ping on the hunters' radar and in the world for ~2.6s.

**🕯️ Penjaga Lilin (candle keeper — team anchor)**
- Guards the candle altar at the center of the village (near the entrance).
- The flame burns continuously; **Angin kencang** (wind gust) events triple the burn rate unless the keeper is calming it.
- Hold `Rawat` (Space / button) near the altar to **calm the candle** during gusts. Pressing `Rawat` with oil reserve > 0 while the flame is below 95 consumes 1 oil to refill/relight the candle (+45 flame).
- **Oil loop**: only oil keeps the candle alive. Hunters (or the keeper) collect jerrycans at the 4 green-marked oil spots (respawn 15s) — carrying at most one — and deliver them to the altar to add to the shared reserve (max 4).
- If the flame hits 0 and stays out for 10 seconds, the pig enters **FRENZY**: +25% speed, reduced dash cooldown, and the pig's radar reveals all Hunters everywhere. Relighting the candle ends frenzy.
- The keeper also has a small lantern aura that detects the pig within 3.2 units (line of sight), and can hear running steps nearby.

**🔦 Hunter (2 players)**
- Flashlight cone (range 6.5, aimed by the camera) raises the alarm while on the pig; proximity or running noise (within 6) also contributes. Alarm full = Hunters win; 5 stolen houses or timeout = Babi wins.
- **Jebakan garam** (salt trap): press `Garam` (Space / button) to place a trap at your feet (7s cooldown, up to 6 active, lasts 25s). A pig stepping on it is stunned for 1.2s, takes +0.18 alarm, and is pinged to the team for 3s. Only Hunters can place traps.
- **Oil runner**: walk over a glowing oil can to pick it up (HUD hint), then walk near the altar to deposit it automatically for the keeper.
- **More limited vision / fog of war for hunters**: hunters get a much shorter 3D fog distance (near 4.5 / far 19 vs 9 / 32 for pig and keeper), a stronger vignette, a smaller radar reveal radius (house range 18 vs 27, teammate range 11 vs 18), and the pig never appears on their radar except via trace/trap pings. Nametags are hidden for the pig and only show up close for teammates (occluded by walls).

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
- Snapshots carry positions/roles, per-slot act/run/carry/hidden/stun, stolen houses, alarm, per-player sight/hear flags, candle flame, oil reserve, oil-spot availability, gust state, frenzy, trace, traps and ping position.
- The server is authoritative for round rules: steal progress, alarm, line-of-sight raycasts against the shared deterministic layout (`js/layout.js` — used by both the browser renderer and Node), candle/oil/gust/frenzy, salt traps, dash/stun speed caps, scoring, round transitions and role randomization.

## Build (TypeScript → js/game.js)

```bash
npx -p typescript@5.6.3 tsc src/game.ts --target es2019 --lib dom,es2019 --strict --outDir js
```
