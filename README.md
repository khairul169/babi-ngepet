# Babi Ngepet

3D stealth game: play a pig at night in a village, steal money from houses with the Ngepet ritual and avoid flashlight beams. Single-player campaign + **4-player online multiplayer** (1 Babi vs 3 Hunters).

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

- **4 players per room**: 1 Babi (pig) vs 3 Hunter (villagers with flashlights).
- **Matchmaking**: "Cari Lawan (Matchmaking)" queues until 4 players are found.
- **Private rooms**: "Buat Room Privat" creates a 4-letter code; others join with it.
- **Rounds / series**: every room is a series of rounds. The winner of each round scores a point for their side (`🐷 Babi` or `🔦 Hunter`). When a round ends, the series score + result screen is shown, then the next round starts automatically after 6 seconds in the same room with the pig re-randomized (never the same pig twice in a row). No new matchmaking is needed between rounds. Leaving mid-series ends the series for everyone.
- **Chat**: in-game chat box (bottom-left) visible during rounds and the result screen; the server relays messages within the room.
- **Controls**: WASD/joystick move, drag or Q/E camera (hunters aim their flashlight with the camera), Shift run, Space/Ngepet hold for the pig. Chat input takes keyboard focus while typing.
- **Balance & fog of war**:
  - Pig run speed `5.4` vs Hunter run `3.8`; steal 5 houses (hold Ngepet for 3s each) within 240s.
  - Flashlight range `6.5` and half-angle `0.55` rad; alarm +0.42/s while seen, +0.22/s while hearing the pig run nearby, -0.32/s when hidden.
  - Pig spawns deep in the village; hunters spawn far away near the entrance (`> 12` units apart).
  - Per-hunter sight/hearing intel (hunters only get their own detection hints), radar fog-of-war (enemies only show within range, houses faded by distance, hunters never see the pig on radar), shorter 3D fog, vignette overlay, no floating nametag for the pig (hunter nametags only show up close and are occluded by walls).

## Deploy: frontend on GitHub Pages, server on another host

The WebSocket server supports CORS from any origin (`Access-Control-Allow-Origin: *` on HTTP endpoints, and WebSocket handshakes accept any `Origin`). Deploy `server/` (with `js/layout.js` and `server/package.json`, Node 18+) to any host that runs Node (Render, Railway, Fly.io, VPS, etc.). The server listens on `process.env.PORT || 8787`, exposes WebSocket at `/ws`, and has a health check at `/health`. Use TLS (`wss://`) in production.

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

- Client → server: `queue`, `create`, `join`, `leave`, `input`, `chat`, `ping`
- Server → client: `queued`, `room`, `start`, `snap`, `over`, `cancelled`, `chat`, `error`, `pong`
- Server is authoritative for round rules: steal progress, alarm, line-of-sight raycasts against the shared deterministic layout (`js/layout.js` — used by both the browser renderer and Node), scoring, round transitions and role randomization.

## Build (TypeScript → js/game.js)

```bash
npx -p typescript@5.6.3 tsc src/game.ts --target es2019 --lib dom,es2019 --strict --outDir js
```
