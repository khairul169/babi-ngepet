'use strict';
/*
 * Babi Ngepet multiplayer server.
 *  - HTTP: serves the static game from the repo root (http://localhost:8787)
 *  - WebSocket at /ws: matchmaking (4 players -> 1 babi + 3 hunters), private rooms,
 *    and the authoritative round simulation (steal progress, alarm, win/lose).
 * Run: node server/server.js   (env PORT overrides the port, default 8787)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const WORLD = require('../js/layout');

const PORT = Number(process.env.PORT) || 8787;
const ROOT = path.resolve(__dirname, '..');
const ROOM_SIZE = 4;
const COUNTDOWN_MS = 3000;
const ROUND_BREAK_MS = 6000;
const ROUND_SECONDS = 240;
const MP_QUOTA = 5;
const CHAT_MAX = 160;
const TICK_MS = 50;
const SPEED = { babi: 5.4, hunter: 3.8 }; // pig is faster (run); hunter only needs to sweep with flashlight
const ALARM_SEEN = 0.42;   // ~2.4s of continuous sight to get caught (was 0.55)
const ALARM_HEARD = 0.22;  // running noise raises alarm slowly
const ALARM_DECAY = 0.32;  // alarm drops faster while hidden
const SIGHT_RANGE = 6.5;   // flashlight reach (matches client cone radius)
const SIGHT_COS = Math.cos(0.55);
const NEAR_SIGHT = 1.2;
const HEAR_RANGE = 6;
const NEAR_DIST = 1.3;
const STEAL_SECONDS = 3;
const PIG_SPAWNS = [[-8, -20], [9, -21], [-10, -28], [10, -30], [0, -35], [0, -18]];
const HUNTER_SPAWNS = [[-12, 3], [0, 3], [12, 3], [-7, 3], [8, 3], [0, 4], [-9, -6], [7, -7]];
const HUNTER_COLORS = [0xd8d8d8, 0x46607a, 0x7a4a46, 0x4f6b45];
const MP_LEVELS = [0, 1, 2];

const queue = [];
const rooms = new Map();
let nextId = 1;

const now = () => Date.now();
const round2 = (n) => Math.round(n * 100) / 100;
const round3 = (n) => Math.round(n * 1000) / 1000;

function send(ws, obj) {
  if (ws && ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch (_) {}
  }
}
function hitSolid(solids, x, z, r) {
  for (const b of solids) if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) return true;
  return false;
}
function cleanName(name, id) {
  const s = String(name == null ? '' : name).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  return s || 'Pemain' + id;
}
function makeCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 50; tries++) {
    let c = '';
    const b = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) c += abc[b[i] % abc.length];
    if (!rooms.has(c)) return c;
  }
  return 'R' + (rooms.size + 1);
}

/* ---------- queue / rooms ---------- */

function queueStatus() {
  for (const p of queue) send(p.ws, { t: 'queued', count: queue.length, needed: ROOM_SIZE });
}
function removeFromQueue(player) {
  const i = queue.indexOf(player);
  if (i >= 0) queue.splice(i, 1);
}
function roomRoster(room) {
  return room.players.map((p) => ({ id: p.id, slot: p.slot, name: p.name, role: p.role, color: p.color }));
}
function broadcastRoom(room) {
  if (!room || room.status !== 'lobby') return;
  for (const p of room.players) {
    send(p.ws, { t: 'room', code: room.code, host: room.hostId || room.players[0].id, you: p.id, needed: ROOM_SIZE, players: room.players.map((x) => ({ id: x.id, name: x.name })) });
  }
}
function pickSpawns(layout) {
  const B = layout.bounds;
  const safe = (x, z) => Math.abs(x) < B.x - 0.8 && z > B.z + 1 && z < 5.5 && !hitSolid(layout.solids, x, z, 0.6);
  const pigs = PIG_SPAWNS.filter(([x, z]) => safe(x, z));
  const pig = pigs[Math.floor(Math.random() * pigs.length)] || [0, Math.max(B.z + 4, -20)];
  const pool = HUNTER_SPAWNS.filter(([x, z]) => safe(x, z) && Math.hypot(x - pig[0], z - pig[1]) > 12);
  const hunters = [];
  for (const c of pool) if (hunters.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) > 5)) hunters.push(c);
  for (const c of pool) if (hunters.length < 3 && !hunters.includes(c)) hunters.push(c);
  // fallbacks if a layout ever blocks the fixed pools
  for (let z = 3; hunters.length < 3 && z > B.z; z -= 3) for (let x = -B.x + 1; hunters.length < 3 && x < B.x; x += 3) {
    if (Math.hypot(x - pig[0], z - pig[1]) > 12 && safe(x, z) && hunters.every((p) => Math.hypot(p[0] - x, p[1] - z) > 4)) hunters.push([x, z]);
  }
  while (hunters.length < 3) hunters.push([0, 3]);
  return { pig: { x: pig[0], z: pig[1] }, hunters: hunters.slice(0, 3).map(([x, z]) => ({ x, z })) };
}

function startRound(room) {
  room.round = (room.round || 0) + 1;
  if (!room.score) room.score = { babi: 0, hunter: 0 };
  room.layout = WORLD.generate(MP_LEVELS[Math.floor(Math.random() * MP_LEVELS.length)]);
  room.quota = Math.min(MP_QUOTA, room.layout.houses.length);
  room.status = 'countdown';
  room.startAt = now() + COUNTDOWN_MS;
  room.startedAt = 0;
  room.lastTick = 0;
  room.nextRoundAt = 0;
  room.time = 0;
  room.alarm = 0;
  room.prog = 0;
  room.got = 0;
  room.sight = [0, 0, 0, 0];
  room.hear = [0, 0, 0, 0];
  room.stolen = room.layout.houses.map(() => false);
  const spawns = pickSpawns(room.layout);
  // randomize the pig every round, never the same player twice in a row
  const choices = room.players.map((_, i) => i).filter((i) => i !== room.lastPigSlot);
  const pigSlot = (choices.length ? choices : room.players.map((_, i) => i))[Math.floor(Math.random() * (choices.length || room.players.length))];
  room.lastPigSlot = pigSlot;
  let hunterNo = 0;
  room.players.forEach((p, slot) => {
    p.slot = slot;
    p.role = slot === pigSlot ? 'babi' : 'hunter';
    const sp = p.role === 'babi' ? spawns.pig : spawns.hunters[Math.min(2, hunterNo++)];
    p.color = p.role === 'babi' ? 0xf2a6aa : HUNTER_COLORS[(slot + 1) % HUNTER_COLORS.length];
    p.x = p.spawnX = sp.x;
    p.z = p.spawnZ = sp.z;
    p.r = 0;
    p.act = false;
    p.run = false;
    p.moving = false;
    p.lastInput = 0;
  });
  const roster = room.players.map((p) => ({ id: p.id, slot: p.slot, name: p.name, role: p.role, color: p.color, spawn: { x: p.spawnX, z: p.spawnZ } }));
  for (const p of room.players) {
    send(p.ws, {
      t: 'start', code: room.code, level: room.layout.index, quota: room.quota, duration: ROUND_SECONDS, countdown: COUNTDOWN_MS,
      round: room.round, score: { babi: room.score.babi, hunter: room.score.hunter },
      players: roster, you: { id: p.id, slot: p.slot, role: p.role }
    });
  }
  console.log(`[room ${room.code}] round ${room.round} started (level ${room.layout.index}, quota ${room.quota}) - babi: ${room.players[pigSlot].name} | score babi ${room.score.babi} - ${room.score.hunter} hunter`);
}

function tryMatch() {
  while (queue.length >= ROOM_SIZE) {
    const ps = queue.splice(0, ROOM_SIZE);
    const room = { code: makeCode(), status: 'lobby', players: ps, hostId: ps[0].id, createdAt: now(), round: 0, score: { babi: 0, hunter: 0 }, lastPigSlot: -1 };
    rooms.set(room.code, room);
    for (const p of ps) p.room = room;
    startRound(room);
  }
  queueStatus();
}

function cancelRoom(room, reason) {
  if (rooms.get(room.code) === room) rooms.delete(room.code);
  room.status = 'closed';
  const payload = { t: 'cancelled', reason: reason + (room.score ? ` (Skor 🐷 ${room.score.babi} - ${room.score.hunter} 🔦)` : ''), score: room.score || null, round: room.round || 0 };
  for (const p of room.players) {
    if (p.room === room) p.room = null;
    p.role = null;
    p.slot = -1;
    send(p.ws, payload);
  }
}

function endRound(room, winner, reason, final = false) {
  if (room.status !== 'playing') return;
  room.status = final ? 'final' : 'roundover';
  room.overAt = now();
  room.nextRoundAt = final ? 0 : room.overAt + ROUND_BREAK_MS;
  if (room.score && room.score[winner] != null) room.score[winner]++;
  const msg = {
    t: 'over', winner, reason, got: room.got, quota: room.quota, time: Math.round(room.time),
    score: { babi: room.score.babi, hunter: room.score.hunter }, round: room.round,
    breakMs: final ? 0 : ROUND_BREAK_MS, final: !!final
  };
  for (const p of room.players) send(p.ws, msg);
  console.log(`[room ${room.code}] round ${room.round} over: ${winner} - ${reason} | score babi ${room.score.babi} - ${room.score.hunter} hunter${final ? ' (series final)' : ''}`);
}

function sendSnapshot(room) {
  const ps = [];
  for (let slot = 0; slot < ROOM_SIZE; slot++) {
    const p = room.players.find((q) => q.slot === slot);
    if (!p) { ps.push(null); continue; }
    ps.push([round2(p.x), round2(p.z), round3(p.r), p.act ? 1 : 0, p.run ? 1 : 0, p.moving ? 1 : 0]);
  }
  const msg = {
    t: 'snap', tm: round2(room.time), al: round3(room.alarm), got: room.got, pr: round3(room.prog),
    st: room.stolen, si: room.sight, he: room.hear, p: ps
  };
  for (const p of room.players) send(p.ws, msg);
}

function leaveRoom(player) {
  const room = player.room;
  if (!room) return;
  const name = player.name;
  const wasRole = player.role;
  player.room = null;
  player.act = false;
  player.run = false;

  if (room.status === 'lobby') {
    const i = room.players.indexOf(player);
    if (i >= 0) room.players.splice(i, 1);
    if (!room.players.length) rooms.delete(room.code);
    else { if (room.hostId === player.id) room.hostId = room.players[0].id; broadcastRoom(room); }
    player.role = null; player.slot = -1;
    return;
  }
  if (room.status === 'countdown') {
    const ci = room.players.indexOf(player);
    if (ci >= 0) room.players.splice(ci, 1);
    player.role = null; player.slot = -1;
    cancelRoom(room, `${name} keluar sebelum permainan dimulai.`);
    return;
  }
  if (room.status === 'playing') {
    // leaver forfeits the round & the series can't continue with 3 players
    const i = room.players.indexOf(player);
    if (i >= 0) room.players.splice(i, 1);
    player.role = null; player.slot = -1;
    endRound(room, wasRole === 'babi' ? 'hunter' : 'babi', `${name} (${wasRole === 'babi' ? 'babi' : 'hunter'}) keluar — seri selesai.`, true);
    return;
  }
  if (room.status === 'roundover') {
    const i = room.players.indexOf(player);
    if (i >= 0) room.players.splice(i, 1);
    player.role = null; player.slot = -1;
    cancelRoom(room, `${name} keluar. Seri selesai.`);
    return;
  }
  // 'final' result screen: just drop the player; delete the room once empty
  const i = room.players.indexOf(player);
  if (i >= 0) room.players.splice(i, 1);
  if (!room.players.length && rooms.get(room.code) === room) rooms.delete(room.code);
  player.role = null; player.slot = -1;
}

function leaveAll(player) {
  removeFromQueue(player);
  leaveRoom(player);
}

/* ---------- websocket handlers ---------- */

function onMessage(player, raw) {
  let m;
  try { m = JSON.parse(String(raw)); } catch (_) { return; }
  if (!m || typeof m !== 'object') return;
  switch (m.t) {
    case 'ping':
      send(player.ws, { t: 'pong', ts: m.ts });
      break;
    case 'queue':
      leaveAll(player);
      player.name = cleanName(m.name, player.id);
      queue.push(player);
      tryMatch();
      break;
    case 'create': {
      leaveAll(player);
      player.name = cleanName(m.name, player.id);
      const room = { code: makeCode(), status: 'lobby', players: [player], hostId: player.id, createdAt: now(), round: 0, score: { babi: 0, hunter: 0 }, lastPigSlot: -1 };
      player.room = room;
      rooms.set(room.code, room);
      broadcastRoom(room);
      break;
    }
    case 'join': {
      const code = String(m.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room || room.status !== 'lobby') { send(player.ws, { t: 'error', msg: 'Room tidak ditemukan atau sudah mulai.' }); break; }
      if (room.players.length >= ROOM_SIZE) { send(player.ws, { t: 'error', msg: 'Room sudah penuh.' }); break; }
      leaveAll(player);
      player.name = cleanName(m.name, player.id);
      room.players.push(player);
      player.room = room;
      broadcastRoom(room);
      if (room.players.length >= ROOM_SIZE) startRound(room);
      break;
    }
    case 'chat': {
      const room = player.room;
      if (!room) break;
      const text = String(m.text == null ? '' : m.text).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, CHAT_MAX);
      if (!text) break;
      const ct = now();
      if (ct - (player.lastChat || 0) < 120) break;
      player.lastChat = ct;
      const msg = { t: 'chat', id: player.id, name: player.name, role: player.role || '', text };
      for (const p of room.players) send(p.ws, msg);
      break;
    }
    case 'leave':
      leaveAll(player);
      queueStatus();
      send(player.ws, { t: 'left' });
      break;
    case 'input': {
      const room = player.room;
      if (!room || room.status !== 'playing' || player.slot < 0) break;
      let x = Number(m.x), z = Number(m.z), r = Number(m.r);
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) break;
      const B = room.layout.bounds;
      const t = now();
      const dt = Math.min(0.5, Math.max(0.001, (t - (player.lastInput || t)) / 1000));
      x = Math.max(-B.x, Math.min(B.x, x));
      z = Math.max(B.z, Math.min(6, z));
      if (!player.lastInput) {
        player.lastInput = t;
        player.x = x; player.z = z; player.r = r;
        player.act = !!m.a; player.run = !!m.run; player.moving = false;
        break;
      }
      const dx = x - player.x, dz = z - player.z, dist = Math.hypot(dx, dz);
      const maxStep = SPEED[player.role] * dt * 1.4 + 0.4;
      if (dist > maxStep && dist > 0) { x = player.x + (dx / dist) * maxStep; z = player.z + (dz / dist) * maxStep; }
      player.moving = Math.hypot(x - player.x, z - player.z) > 0.015;
      player.x = x; player.z = z; player.r = r;
      player.act = !!m.a; player.run = !!m.run;
      player.lastInput = t;
      break;
    }
  }
}

function onClose(player) {
  leaveAll(player);
  queueStatus();
}

/* ---------- game tick ---------- */

setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (_) {}
  }
}, 30000);

setInterval(() => {
  const t = now();
  for (const room of Array.from(rooms.values())) {
    if (room.status === 'countdown') {
      if (t >= room.startAt) {
        room.status = 'playing';
        room.startedAt = t;
        room.lastTick = t;
        for (const p of room.players) { p.lastInput = 0; p.act = false; p.run = false; p.moving = false; }
        sendSnapshot(room);
      }
      continue;
    }
    if (room.status === 'roundover') {
      if (t >= room.nextRoundAt) {
        if (room.players.length >= ROOM_SIZE) startRound(room);
        else cancelRoom(room, 'Pemain tidak lengkap.');
      }
      continue;
    }
    if (room.status === 'final') {
      if (t - (room.overAt || t) > 60000) {
        for (const p of room.players) if (p.room === room) p.room = null;
        if (rooms.get(room.code) === room) rooms.delete(room.code);
      }
      continue;
    }
    if (room.status !== 'playing') continue;

    const dt = Math.min(0.25, Math.max(0.001, (t - room.lastTick) / 1000));
    room.lastTick = t;
    room.time = (t - room.startedAt) / 1000;
    const pig = room.players.find((p) => p.role === 'babi');
    if (!pig) { endRound(room, 'hunter', 'Babi tidak ditemukan.'); continue; }

    // stealing (hold Ngepet while standing near an un-stolen house)
    if (pig.act && !pig.moving) {
      const hi = room.layout.houses.findIndex((h, i) => !room.stolen[i] && Math.hypot(h.x - pig.x, h.z - pig.z) < NEAR_DIST);
      if (hi >= 0) {
        room.prog += dt / STEAL_SECONDS;
        if (room.prog >= 1) { room.prog = 0; room.stolen[hi] = true; room.got++; }
      } else room.prog = 0;
    } else room.prog = 0;

    // hunters' flashlights + pig noise (per-hunter for fog-of-war intel)
    const sight = [0, 0, 0, 0], hear = [0, 0, 0, 0];
    let seen = false, heard = false;
    for (const h of room.players) {
      if (h.role !== 'hunter') continue;
      const dx = pig.x - h.x, dz = pig.z - h.z, d = Math.hypot(dx, dz);
      let s = false;
      if (d < NEAR_SIGHT) s = true;
      else if (d <= SIGHT_RANGE) {
        const dot = (-Math.sin(h.r) * dx - Math.cos(h.r) * dz) / (d || 1);
        if (dot >= SIGHT_COS) {
          let blocked = false;
          for (let k = 0.1; k < 1; k += 0.05) {
            if (hitSolid(room.layout.solids, h.x + dx * k, h.z + dz * k, 0)) { blocked = true; break; }
          }
          if (!blocked) s = true;
        }
      }
      const hrd = !!(pig.run && pig.moving && d < HEAR_RANGE);
      sight[h.slot] = s ? 1 : 0; hear[h.slot] = hrd ? 1 : 0;
      if (s) seen = true; if (hrd) heard = true;
    }
    room.sight = sight;
    room.hear = hear;
    room.alarm = Math.max(0, Math.min(1, room.alarm + (seen ? ALARM_SEEN : heard ? ALARM_HEARD : -ALARM_DECAY) * dt));

    if (room.got >= room.quota) { endRound(room, 'babi', `Babi berhasil mencuri ${room.got} rumah!`); continue; }
    if (room.alarm >= 1) { endRound(room, 'hunter', 'Babi tertangkap basah oleh cahaya senter!'); continue; }
    if (room.time >= ROUND_SECONDS) { endRound(room, 'hunter', 'Waktu habis! Babi gagal menyelesaikan ngepet.'); continue; }
    sendSnapshot(room);
  }
}, TICK_MS);

/* ---------- HTTP static files + websocket upgrade ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8'
};

const server = http.createServer((req, res) => {
  // CORS: frontend may live on any host (e.g. GitHub Pages) while this server runs elsewhere.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, queue: queue.length, rooms: rooms.size, clients: wss.clients.size }));
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('Method not allowed'); return; }
  let rel;
  try { rel = decodeURIComponent(u.pathname); } catch (_) { res.writeHead(400); res.end('Bad request'); return; }
  if (rel === '/') rel = '/index.html';
  const parts = rel.split('/').filter(Boolean);
  if (!rel.startsWith('/') || parts.some((s) => s === '..' || s.startsWith('.'))) { res.writeHead(403); res.end('Forbidden'); return; }
  const file = path.resolve(ROOT, parts.join(path.sep));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size, 'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
// WebSockets are not subject to browser CORS; ws accepts handshakes from any Origin by default.
server.on('upgrade', (req, socket, head) => {
  let pathname = '';
  try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (_) {}
  if (pathname !== '/ws') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});
wss.on('connection', (ws) => {
  const player = {
    id: 'p' + nextId++, ws, name: '', room: null, slot: -1, role: null,
    x: 0, z: 0, r: 0, spawnX: 0, spawnZ: 0, act: false, run: false, moving: false, lastInput: 0, lastChat: 0, color: 0
  };
  ws.isAlive = true;
  ws.player = player;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data) => { try { onMessage(player, data); } catch (e) { console.error('message error:', e); } });
  ws.on('close', () => onClose(player));
  ws.on('error', () => {});
});

server.listen(PORT, () => {
  console.log(`Babi Ngepet server listening on http://localhost:${PORT} (WebSocket: ws://localhost:${PORT}/ws)`);
});
