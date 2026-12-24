'use strict';
/*
 * Babi Ngepet multiplayer server.
 *  - HTTP: serves the static game from the repo root (http://localhost:8787)
 *  - WebSocket at /ws: matchmaking (4 players -> 1 Babi, 1 Penjaga Lilin, 2 Hunters),
 *    private rooms, chat, WebRTC voice signaling relay, candle/oil/trap/dash/cloak mechanics, rounds & series score.
 * Run: node server/server.js   (env PORT overrides the port, default 8787)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
// .env support: server/.env (next to this file) and the default cwd .env (repo root); real env vars win.
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config();
const WORLD = require('../js/layout');
const MP = WORLD.MP;

const PORT = Number(process.env.PORT) || 8787;
const ROOT = path.resolve(__dirname, '..');
const ROOM_SIZE = 4;
const COUNTDOWN_MS = 3000;
const ROUND_BREAK_MS = 6000;
const ROUND_SECONDS = 240;
const MP_QUOTA = 5;
const CHAT_MAX = 160;
const TICK_MS = 50;

// movement / detection
const SPEED = { babi: 8.1, hunter: 4.56, penjaga: 4.32 }; // pig walk/run x1.5; villagers/humans x1.2 (hunter 3.8->4.56, keeper 3.6->4.32)
const FRENZY_MULT = 1.25;
const DASH_MULT = 2.0;
const DASH_MS = 420; // longer dash burst (~4.5 m)
const DASH_CD = 4000;
const DASH_CD_FRENZY = 2500;
const ALARM_SEEN = 0.42;
const ALARM_HEARD = 0.22;
const ALARM_DECAY = 0.32;
const SIGHT_RANGE = 6.5;
const SIGHT_COS = Math.cos(0.55);
const NEAR_SIGHT = 1.2;
const CLOAK_DELAY = 1.1;       // seconds standing still before disguising as a shadow (then invisible to hunters)
const HEAR_RANGE = 6;
const NEAR_DIST = 1.3;
const STEAL_SECONDS = 3;

const envNum = (key, def) => { const v = Number(process.env[key]); return process.env[key] !== undefined && Number.isFinite(v) ? v : def; };
// pig sprint stamina (must match the client): 5s of running, then locked until fully recovered (10s)
const PIG_STAMINA_SPRINT_SEC = Math.max(0.2, envNum('BN_STAMINA_SPRINT', 5));
const PIG_STAMINA_RECOVER_SEC = Math.max(0.2, envNum('BN_STAMINA_RECOVER', 10));
const PIG_WALK_SPEED = 3.6;

// ---- Cloudflare Realtime TURN (optional, for voice chat across strict NATs/firewalls) ----
// Env vars (server/.env or host env): CLOUDFLARE_TURN_TOKEN_ID + CLOUDFLARE_TURN_API_TOKEN.
// The TURN key secret stays on the server; clients fetch short-lived credentials from /turn-credentials.
const TURN_KEY_ID = String(process.env.CLOUDFLARE_TURN_TOKEN_ID || process.env.TURN_KEY_ID || '').trim();
const TURN_API_TOKEN = String(process.env.CLOUDFLARE_TURN_API_TOKEN || process.env.TURN_KEY_API_TOKEN || '').trim();
const TURN_TTL = Math.max(60, Math.min(172800, Number(process.env.CLOUDFLARE_TURN_TTL) || 3600));
let turnCache = { servers: [], expiresAt: 0, nextTryAt: 0, pending: null };
async function getTurnIceServers() {
  if (!TURN_KEY_ID || !TURN_API_TOKEN) return [];
  const t = Date.now();
  if (turnCache.servers.length && turnCache.expiresAt > t) return turnCache.servers;
  if (turnCache.pending) return turnCache.pending;
  if (turnCache.nextTryAt > t) return turnCache.servers;
  turnCache.pending = (async () => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      let res;
      try {
        res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(TURN_KEY_ID)}/credentials/generate-ice-servers`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${TURN_API_TOKEN}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ttl: TURN_TTL }),
          signal: ctrl.signal
        });
      } finally { clearTimeout(timer); }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      const list = Array.isArray(json && json.iceServers) ? json.iceServers : (json && json.iceServers ? [json.iceServers] : []);
      if (!list.length) throw new Error('empty iceServers response');
      turnCache.servers = list;
      turnCache.expiresAt = Date.now() + Math.max(60, TURN_TTL - Math.min(300, Math.floor(TURN_TTL * 0.2))) * 1000;
      turnCache.nextTryAt = 0;
      return list;
    } catch (e) {
      console.error('[turn] gagal mengambil kredensial Cloudflare TURN:', e && e.message ? e.message : e);
      turnCache.nextTryAt = Date.now() + 30000;
      return turnCache.servers;
    } finally { turnCache.pending = null; }
  })();
  return turnCache.pending;
}

// candle / oil / gust / frenzy (Penjaga Lilin loop)
const CANDLE_MAX = 100;
const CANDLE_START = 100;
const CANDLE_BURN = envNum('BN_CANDLE_BURN', 0.55);      // ~180s of base burn
const GUST_BURN_MULT = 3;      // wind gust burn unless the keeper calms the candle
const GUST_MS = envNum('BN_GUST_MS', 6000);
const GUST_FIRST_MIN = envNum('BN_GUST_FIRST', 12000);
const GUST_FIRST_VAR = envNum('BN_GUST_FIRST_VAR', 8000);
const GUST_GAP_MIN = envNum('BN_GUST_GAP', 16000);
const GUST_GAP_VAR = envNum('BN_GUST_GAP_VAR', 10000);
const OIL_FLAME = 45;
const OIL_START = 1;
const OIL_MAX = 4;
const OIL_RESPAWN_MS = 15000;
const OIL_DESTROY_RESPAWN_MS = 22000; // hunters smash oil cans: slower respawn makes refills harder
const OIL_DELIVER_RADIUS = 2.1;
const FRENZY_GRACE_MS = envNum('BN_FRENZY_GRACE', 10000); // candle out this long -> Babi frenzy

// hunter salt traps
const TRAP_CD = 7000;
const TRAP_LIFE = 25000;
const TRAP_MAX = 6;
const TRAP_STUN_MS = 1200;
const TRAP_ALARM = 0.18;
const TRAP_SITE_CLEARANCE = MP.trapSiteClearance || 2.2; // no traps on/around a house's Ngepet capture mark

// mystic trace pings
const TRACE_THRESHOLD = 0.45;
const TRACE_PING_MS = 2600;
const TRACE_PING_INTERVAL = 5000;

const PIG_SPAWNS = [[-8, -20], [9, -21], [-10, -28], [10, -30], [0, -35], [0, -18]];
const HUNTER_SPAWNS = [[-12, 3], [12, 3], [0, 3], [-7, 3], [8, 3], [0, 4], [-9, -6], [7, -7]];
const HUNTER_COLORS = [0x46607a, 0x7a4a46, 0x4f6b45, 0xd8d8d8];
// default player look (matches PIG_COLORS[0].tint / SHIRT_COLORS[0] in src/game.ts)
const DEFAULT_PIG_COLOR = 0x605149;
const DEFAULT_SHIRT_COLOR = 0xf0eee8;
const MP_LEVELS = [0, 1, 2];

const queue = [];
const rooms = new Map();
let nextId = 1;

const now = () => Date.now();
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const round3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const roleLabel = (role) => (role === 'babi' ? 'babi' : role === 'penjaga' ? 'penjaga lilin' : 'hunter');

function send(ws, obj) {
  if (ws && ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch (_) {}
  }
}
function hitSolid(solids, x, z, r) {
  for (const b of solids) if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) return true;
  return false;
}
function clearLos(solids, ax, az, bx, bz) {
  for (let k = 0.1; k < 1; k += 0.05) if (hitSolid(solids, ax + (bx - ax) * k, az + (bz - az) * k, 0)) return false;
  return true;
}
const cleanColor = (v, def) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 0xffffff ? n : def; };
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
  let keeper = MP.keeperSpawn;
  if (!safe(keeper.x, keeper.z) || Math.hypot(keeper.x - pig[0], keeper.z - pig[1]) < 12) {
    const alt = HUNTER_SPAWNS.find(([x, z]) => safe(x, z) && Math.hypot(x - pig[0], z - pig[1]) > 12) || [0, 3];
    keeper = { x: alt[0], z: alt[1] };
  }
  const pool = HUNTER_SPAWNS.filter(([x, z]) => safe(x, z) && Math.hypot(x - pig[0], z - pig[1]) > 12 && Math.hypot(x - keeper.x, z - keeper.z) > 4);
  const hunters = [];
  for (const c of pool) if (hunters.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) > 4)) hunters.push(c);
  for (const c of pool) if (hunters.length < 2 && !hunters.includes(c)) hunters.push(c);
  for (let z = 3; hunters.length < 2 && z > B.z; z -= 3) for (let x = -B.x + 1; hunters.length < 2 && x < B.x; x += 3) {
    if (Math.hypot(x - pig[0], z - pig[1]) > 12 && Math.hypot(x - keeper.x, z - keeper.z) > 4 && safe(x, z) && hunters.every((p) => Math.hypot(p[0] - x, p[1] - z) > 4)) hunters.push([x, z]);
  }
  while (hunters.length < 2) hunters.push([0, 3]);
  return { pig: { x: pig[0], z: pig[1] }, keeper: { x: keeper.x, z: keeper.z }, hunters: hunters.slice(0, 2).map(([x, z]) => ({ x, z })) };
}

function startRound(room) {
  room.round = (room.round || 0) + 1;
  if (!room.score) room.score = { babi: 0, hunter: 0 };
  room.layout = WORLD.generate(MP_LEVELS[Math.floor(Math.random() * MP_LEVELS.length)], WORLD.randomSeed()); // fresh procedural map each round
  room.quota = Math.min(MP_QUOTA, room.layout.houses.length);
  room.status = 'countdown';
  room.startAt = now() + COUNTDOWN_MS;
  room.startedAt = 0;
  room.lastTick = 0;
  room.nextRoundAt = 0;
  room.time = 0;
  room.alarm = 0;
  room.prog = 0;
  room.stealHouse = -1;
  room.got = 0;
  room.sight = [0, 0, 0, 0];
  room.hear = [0, 0, 0, 0];
  room.stolen = room.layout.houses.map(() => false);
  // candle / oil / traps / trace
  room.flame = CANDLE_START;
  room.oil = OIL_START;
  room.oilSpots = MP.oilSpots.map((s) => ({ x: s.x, z: s.z, active: true, respawnAt: 0 }));
  room.gustUntil = 0;
  room.nextGustAt = now() + GUST_FIRST_MIN + Math.random() * GUST_FIRST_VAR;
  room.candleOutSince = 0;
  room.frenzy = false;
  room.traps = [];
  room.ping = null;
  room.nextPingAt = 0;
  room.trace = 0;

  const spawns = pickSpawns(room.layout);
  const slots = room.players.map((_, i) => i);
  // randomize the pig every round, never the same player twice in a row
  const pigChoices = slots.filter((i) => i !== room.lastPigSlot);
  const pigSlot = (pigChoices.length ? pigChoices : slots)[Math.floor(Math.random() * (pigChoices.length || slots.length))];
  room.lastPigSlot = pigSlot;
  // randomize the candle keeper among the remaining players (avoid repeating when possible)
  const keepChoices = slots.filter((i) => i !== pigSlot && i !== room.lastKeeperSlot);
  const keeperSlot = (keepChoices.length ? keepChoices : slots.filter((i) => i !== pigSlot))[Math.floor(Math.random() * (keepChoices.length || Math.max(1, slots.length - 1)))];
  room.lastKeeperSlot = keeperSlot;
  let hunterNo = 0;
  room.players.forEach((p, slot) => {
    p.slot = slot;
    p.role = slot === pigSlot ? 'babi' : slot === keeperSlot ? 'penjaga' : 'hunter';
    const sp = p.role === 'babi' ? spawns.pig : p.role === 'penjaga' ? spawns.keeper : spawns.hunters[hunterNo++];
    p.color = p.role === 'babi' ? 0xf2a6aa : p.role === 'penjaga' ? 0xe6c36a : HUNTER_COLORS[(slot + 1) % HUNTER_COLORS.length];
    p.x = p.spawnX = sp.x;
    p.z = p.spawnZ = sp.z;
    p.r = 0;
    p.act = false;
    p.actPrev = false;
    p.run = false;
    p.moving = false;
    p.lastInput = 0;
    p.carry = 0;
    p.still = 0;
    p.hidden = false;
    p.dashUntil = 0;
    p.dashReadyAt = 0;
    p.stunUntil = 0;
    p.trapReadyAt = 0;
    p.stamina = 1;
    p.sprintLock = false;
  });
  const roster = room.players.map((p) => ({ id: p.id, slot: p.slot, name: p.name, role: p.role, color: p.color, pig: p.pigColor, shirt: p.shirtColor, spawn: { x: p.spawnX, z: p.spawnZ } }));
  for (const p of room.players) {
    send(p.ws, {
      t: 'start', code: room.code, level: room.layout.index, seed: room.layout.seed, quota: room.quota, duration: ROUND_SECONDS, countdown: COUNTDOWN_MS,
      round: room.round, score: { babi: room.score.babi, hunter: room.score.hunter },
      players: roster, you: { id: p.id, slot: p.slot, role: p.role }
    });
  }
  console.log(`[room ${room.code}] round ${room.round} started (level ${room.layout.index}, seed ${room.layout.seed}, quota ${room.quota}) - babi: ${room.players[pigSlot].name}, penjaga: ${room.players[keeperSlot].name} | score babi ${room.score.babi} - ${room.score.hunter} hunter`);
}

function tryMatch() {
  while (queue.length >= ROOM_SIZE) {
    const ps = queue.splice(0, ROOM_SIZE);
    const room = { code: makeCode(), status: 'lobby', players: ps, hostId: ps[0].id, createdAt: now(), round: 0, score: { babi: 0, hunter: 0 }, lastPigSlot: -1, lastKeeperSlot: -1 };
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
  const t = now();
  const ps = [];
  for (let slot = 0; slot < ROOM_SIZE; slot++) {
    const p = room.players.find((q) => q.slot === slot);
    if (!p) { ps.push(null); continue; }
    ps.push([
      round2(p.x), round2(p.z), round3(p.r), p.act ? 1 : 0, p.run ? 1 : 0, p.moving ? 1 : 0,
      p.carry ? 1 : 0, p.hidden ? 1 : 0, round1(Math.max(0, (p.stunUntil - t) / 1000))
    ]);
  }
  const msg = {
    t: 'snap', tm: round2(room.time), al: round3(room.alarm), got: room.got, pr: round3(room.prog), nh: room.stealHouse >= 0 ? room.stealHouse : -1,
    st: room.stolen, si: room.sight, he: room.hear, p: ps,
    sta: round3((room.players.find((q) => q.role === 'babi') || {}).stamina != null ? room.players.find((q) => q.role === 'babi').stamina : 1),
    fl: round1(room.flame), ol: room.oil, of: room.oilSpots.map((s) => (s.active ? 1 : 0)),
    gu: room.gustUntil > t ? 1 : 0, gx: round1(Math.max(0, (room.gustUntil - t) / 1000)),
    fz: room.frenzy ? 1 : 0, tc: round2(room.trace),
    tr: room.traps.map((tr) => [round2(tr.x), round2(tr.z)]),
    pg: room.ping && t < room.ping.until ? [round2(room.ping.x), round2(room.ping.z)] : null
  };
  for (const p of room.players) send(p.ws, msg);
}

function leaveRoom(player) {
  const room = player.room;
  if (!room) return;
  // tell the rest of the room this player left voice (closes their WebRTC peer connections cleanly)
  for (const q of room.players) if (q !== player) send(q.ws, { t: 'voice', from: player.id, d: { st: 'off' } });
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
    // leaver forfeits the round for their team & the series can't continue with 3 players
    // (Penjaga Lilin is on the pig's team, so only a Hunter leaving awards the point to Babi)
    const i = room.players.indexOf(player);
    if (i >= 0) room.players.splice(i, 1);
    player.role = null; player.slot = -1;
    endRound(room, wasRole === 'hunter' ? 'babi' : 'hunter', `${name} (${roleLabel(wasRole)}) keluar — seri selesai.`, true);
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
      player.pigColor = cleanColor(m.pig, DEFAULT_PIG_COLOR);
      player.shirtColor = cleanColor(m.shirt, DEFAULT_SHIRT_COLOR);
      queue.push(player);
      tryMatch();
      break;
    case 'create': {
      leaveAll(player);
      player.name = cleanName(m.name, player.id);
      player.pigColor = cleanColor(m.pig, DEFAULT_PIG_COLOR);
      player.shirtColor = cleanColor(m.shirt, DEFAULT_SHIRT_COLOR);
      const room = { code: makeCode(), status: 'lobby', players: [player], hostId: player.id, createdAt: now(), round: 0, score: { babi: 0, hunter: 0 }, lastPigSlot: -1, lastKeeperSlot: -1 };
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
      player.pigColor = cleanColor(m.pig, DEFAULT_PIG_COLOR);
      player.shirtColor = cleanColor(m.shirt, DEFAULT_SHIRT_COLOR);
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
    case 'voice': {
      // WebRTC signaling relay (SDP/ICE) between players of the same room + tiny mute-state broadcast.
      // The server never inspects media; audio flows peer-to-peer (DTLS-SRTP).
      const room = player.room;
      if (!room) break;
      const d = m.d;
      if (!d || typeof d !== 'object') break;
      if (typeof d.st === 'string') {
        if (d.st !== 'on' && d.st !== 'muted' && d.st !== 'off') break;
        const evt = { t: 'voice', from: player.id, d: { st: d.st } };
        for (const p of room.players) if (p !== player) send(p.ws, evt);
        break;
      }
      const target = room.players.find((p) => p !== player && p.id === String(m.to || ''));
      if (!target) break;
      let out = null;
      if (d.sdp && (d.sdp.type === 'offer' || d.sdp.type === 'answer') && typeof d.sdp.sdp === 'string' && d.sdp.sdp.length > 0 && d.sdp.sdp.length <= 16000) {
        out = { sdp: { type: d.sdp.type, sdp: d.sdp.sdp } };
      } else if (d.ice && typeof d.ice === 'object') {
        const ic = d.ice;
        const cand = typeof ic.candidate === 'string' ? ic.candidate.slice(0, 700) : '';
        if (!cand) break;
        const mline = Number(ic.sdpMLineIndex);
        out = {
          ice: {
            candidate: cand,
            sdpMid: ic.sdpMid == null ? null : String(ic.sdpMid).slice(0, 32),
            sdpMLineIndex: Number.isFinite(mline) ? clamp(Math.floor(mline), 0, 64) : 0,
            usernameFragment: ic.usernameFragment == null ? null : String(ic.usernameFragment).slice(0, 128)
          }
        };
      }
      if (!out) break;
      send(target.ws, { t: 'voice', from: player.id, d: out });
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
      x = clamp(x, -B.x, B.x);
      z = clamp(z, B.z, 6);
      // Babi dash request (server owns cooldown/duration)
      if (player.role === 'babi' && m.d && t >= player.dashReadyAt) {
        player.dashUntil = t + DASH_MS;
        player.dashReadyAt = t + (room.frenzy ? DASH_CD_FRENZY : DASH_CD);
      }
      const dt = Math.min(0.5, Math.max(0.001, (t - (player.lastInput || t)) / 1000));
      const acting = !!m.a, wantRun = !!m.run;
      if (!player.lastInput) {
        player.lastInput = t;
        player.x = x; player.z = z; player.r = r;
        player.act = acting; player.run = false; player.moving = false;
        break;
      }
      const isBabi = player.role === 'babi';
      const stunned = isBabi && player.stunUntil > t;
      const dashing = isBabi && player.dashUntil > t;
      // empty stamina locks sprint until it has fully recovered (10s); otherwise run intent drains 5s of sprint
      if (player.stamina <= 0) player.sprintLock = true;
      else if (player.sprintLock && player.stamina >= 0.999) player.sprintLock = false;
      const canSprint = isBabi && wantRun && !player.sprintLock && player.stamina > 0 && !acting && !stunned;
      let maxSpeed = SPEED[player.role] || 3;
      if (isBabi) {
        if (dashing) maxSpeed = (room.frenzy ? SPEED.babi * FRENZY_MULT : SPEED.babi) * DASH_MULT;
        else if (canSprint) { if (room.frenzy) maxSpeed *= FRENZY_MULT; }
        else maxSpeed = PIG_WALK_SPEED; // walking / exhausted: no sprint speed even while holding run
        if (stunned) { x = player.x; z = player.z; }
      }
      const dx = x - player.x, dz = z - player.z, dist = Math.hypot(dx, dz);
      const maxStep = maxSpeed * dt * 1.45 + 0.42;
      if (dist > maxStep && dist > 0) { x = player.x + (dx / dist) * maxStep; z = player.z + (dz / dist) * maxStep; }
      player.moving = Math.hypot(x - player.x, z - player.z) > 0.015;
      player.x = x; player.z = z; player.r = r;
      player.act = acting;
      const sprinting = canSprint && player.moving;
      if (isBabi) {
        if (sprinting) player.stamina = Math.max(0, player.stamina - dt / PIG_STAMINA_SPRINT_SEC);
        else player.stamina = Math.min(1, player.stamina + dt / PIG_STAMINA_RECOVER_SEC);
        if (player.stamina <= 0) player.sprintLock = true;
        else if (player.sprintLock && player.stamina >= 0.999) player.sprintLock = false;
      }
      // Babi: run flag only while actually sprinting (cleared when stamina-locked). Humans/villagers: forward run intent.
      player.run = isBabi ? (sprinting && !player.sprintLock) : wantRun;
      player.lastInput = t;
      break;
    }
  }
}

function onClose(player) {
  leaveAll(player);
  queueStatus();
}

// ---- total online players count (open WebSocket connections) ----
function onlineCount() {
  let n = 0;
  for (const c of wss.clients) if (c.readyState === 1) n++;
  return n;
}
function broadcastOnline() {
  const count = onlineCount();
  const msg = JSON.stringify({ t: 'online', count });
  for (const c of wss.clients) {
    if (c.readyState === 1) { try { c.send(msg); } catch (_) {} }
  }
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
        for (const p of room.players) { p.lastInput = 0; p.act = false; p.actPrev = false; p.run = false; p.moving = false; }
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
    const keeper = room.players.find((p) => p.role === 'penjaga');
    const hunters = room.players.filter((p) => p.role === 'hunter');
    if (!pig) { endRound(room, 'hunter', 'Babi tidak ditemukan.'); continue; }
    const nearCandle = (p, r) => !!p && Math.hypot(p.x - MP.candle.x, p.z - MP.candle.z) < r;

    // ---- wind gusts (gangguan angin) ----
    if (t >= room.nextGustAt && t >= room.gustUntil) {
      room.gustUntil = t + GUST_MS;
      room.nextGustAt = room.gustUntil + GUST_GAP_MIN + Math.random() * GUST_GAP_VAR;
    }
    const gust = t < room.gustUntil;

    // ---- oil pickups respawn ----
    for (const s of room.oilSpots) if (!s.active && t >= s.respawnAt) s.active = true;

    // ---- candle tending (Penjaga Lilin only — only the keeper may spend oil to relight/refuel) ----
    const keeperCalming = !!(keeper && keeper.role === 'penjaga' && keeper.act && nearCandle(keeper, MP.candleRadius));
    if (keeper && keeper.role === 'penjaga' && keeper.act && !keeper.actPrev && nearCandle(keeper, MP.candleRadius) && room.oil > 0 && room.flame < 95) {
      room.oil--;
      room.flame = Math.min(CANDLE_MAX, room.flame + OIL_FLAME);
      if (room.flame > 0) { room.candleOutSince = 0; room.frenzy = false; }
    }
    const burn = CANDLE_BURN * (gust ? (keeperCalming ? 1 : GUST_BURN_MULT) : 1);
    room.flame = Math.max(0, room.flame - burn * dt);
    if (room.flame <= 0) {
      if (!room.candleOutSince) room.candleOutSince = t;
      if (t - room.candleOutSince >= FRENZY_GRACE_MS) room.frenzy = true;
    } else {
      room.candleOutSince = 0;
      room.frenzy = false;
    }

    // ---- hunter salt traps ----
    if (room.traps.length) room.traps = room.traps.filter((tr) => tr.expiresAt > t);
    for (const h of hunters) {
      if (h.act && !h.actPrev && t >= h.trapReadyAt && room.traps.length < TRAP_MAX) {
        // Hunters may not place salt traps on the capture site (yellow circle) of an un-stolen house.
        const onSite = room.layout.houses.some((hs, i) => !room.stolen[i] && Math.hypot(hs.x - h.x, hs.z - h.z) < TRAP_SITE_CLEARANCE);
        if (onSite) {
          send(h.ws, { t: 'trapno' });
        } else {
          room.traps.push({ x: h.x, z: h.z, owner: h.id, expiresAt: t + TRAP_LIFE });
          h.trapReadyAt = t + TRAP_CD;
        }
      }
    }

    // ---- oil: Penjaga Lilin collects & delivers to the altar; Hunters destroy cans instead ----
    for (const p of room.players) {
      if (p.role === 'babi') continue;
      if (p.role === 'hunter') {
        p.carry = false; // hunters cannot carry/deliver oil anymore
        for (const s of room.oilSpots) {
          if (s.active && Math.hypot(p.x - s.x, p.z - s.z) < MP.oilRadius) {
            s.active = false; s.respawnAt = t + OIL_DESTROY_RESPAWN_MS;
            const evt = { t: 'oilbust', x: round2(s.x), z: round2(s.z), by: p.id };
            for (const q of room.players) send(q.ws, evt);
            break;
          }
        }
      } else if (p.role === 'penjaga') {
        if (!p.carry) {
          for (const s of room.oilSpots) {
            if (s.active && Math.hypot(p.x - s.x, p.z - s.z) < MP.oilRadius) {
              s.active = false; s.respawnAt = t + OIL_RESPAWN_MS; p.carry = true;
              break;
            }
          }
        } else if (nearCandle(p, OIL_DELIVER_RADIUS)) {
          p.carry = false;
          room.oil = Math.min(OIL_MAX, room.oil + 1);
        }
      }
    }

    // ---- pig shadow cloak ----
    if (pig.moving || pig.act) pig.still = 0; else pig.still += dt;
    pig.hidden = !pig.moving && !pig.act && pig.still >= CLOAK_DELAY && !(pig.stunUntil > t);

    // ---- stealing (hold Ngepet while standing near an un-stolen house) ----
    // room.stealHouse = index of the house currently being robbed (sent to hunters as ritual indicator nh)
    if (pig.act && !pig.moving && !(pig.stunUntil > t)) {
      const hi = room.layout.houses.findIndex((h, i) => !room.stolen[i] && Math.hypot(h.x - pig.x, h.z - pig.z) < NEAR_DIST);
      room.stealHouse = hi;
      if (hi >= 0) {
        room.prog += dt / STEAL_SECONDS;
        if (room.prog >= 1) { room.prog = 0; room.stolen[hi] = true; room.got++; room.stealHouse = -1; }
      } else room.prog = 0;
    } else { room.prog = 0; room.stealHouse = -1; }

    // ---- salt trap triggers ----
    if (room.traps.length) {
      const hitIdx = room.traps.findIndex((tr) => Math.hypot(tr.x - pig.x, tr.z - pig.z) < MP.trapRadius);
      if (hitIdx >= 0) {
        const tr = room.traps.splice(hitIdx, 1)[0];
        room.alarm = Math.min(1, room.alarm + TRAP_ALARM);
        pig.stunUntil = t + TRAP_STUN_MS;
        pig.dashUntil = 0;
        room.ping = { x: pig.x, z: pig.z, until: t + 3000 };
        const by = room.players.find((p) => p.id === tr.owner);
        const evt = { t: 'trap', x: round2(pig.x), z: round2(pig.z), by: by ? by.name : '' };
        for (const p of room.players) send(p.ws, evt);
      }
    }

    // ---- mystic trace ping ----
    room.trace = Math.min(1, (room.got / room.quota) * 0.7 + (room.time / ROUND_SECONDS) * 0.5);
    if (room.trace >= TRACE_THRESHOLD && t >= room.nextPingAt) {
      const jx = clamp(pig.x + (Math.random() * 2 - 1) * 2.4, -room.layout.bounds.x, room.layout.bounds.x);
      const jz = clamp(pig.z + (Math.random() * 2 - 1) * 2.4, room.layout.bounds.z, 6);
      room.ping = { x: jx, z: jz, until: t + TRACE_PING_MS };
      room.nextPingAt = t + TRACE_PING_INTERVAL;
    }
    if (room.ping && t >= room.ping.until) room.ping = null;

    // ---- sight & hearing: only Hunters detect the pig (the Penjaga Lilin is on the pig's team) ----
    const sight = [0, 0, 0, 0], hear = [0, 0, 0, 0];
    let seen = false, heard = false;
    for (const h of room.players) {
      if (h.role !== 'hunter') continue;
      const dx = pig.x - h.x, dz = pig.z - h.z, d = Math.hypot(dx, dz);
      let s = false;
      // Shadow cloak: while active the pig is completely invisible to hunters (no sight, no proximity sense).
      if (!pig.hidden) {
        if (d < NEAR_SIGHT) s = true;
        else if (d <= SIGHT_RANGE) {
          const dot = (-Math.sin(h.r) * dx - Math.cos(h.r) * dz) / (d || 1);
          if (dot >= SIGHT_COS && clearLos(room.layout.solids, h.x, h.z, pig.x, pig.z)) s = true;
        }
      }
      const hrd = !pig.hidden && !!(pig.run && pig.moving && d < HEAR_RANGE);
      sight[h.slot] = s ? 1 : 0;
      hear[h.slot] = hrd ? 1 : 0;
      if (s) seen = true;
      if (hrd) heard = true;
    }
    room.sight = sight;
    room.hear = hear;
    room.alarm = clamp(room.alarm + (seen ? ALARM_SEEN : heard ? ALARM_HEARD : -ALARM_DECAY) * dt, 0, 1);

    if (room.got >= room.quota) { endRound(room, 'babi', `Babi berhasil mencuri ${room.got} rumah!`); continue; }
    if (room.alarm >= 1) { endRound(room, 'hunter', 'Babi tertangkap basah oleh cahaya senter!'); continue; }
    if (room.time >= ROUND_SECONDS) { endRound(room, 'hunter', 'Waktu habis! Babi gagal menyelesaikan ngepet.'); continue; }
    sendSnapshot(room);
    for (const p of room.players) p.actPrev = p.act;
  }
}, TICK_MS);

/* ---------- HTTP static files + websocket upgrade ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8',
  '.glb': 'model/gltf-binary', '.webp': 'image/webp'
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
    res.end(JSON.stringify({ ok: true, queue: queue.length, rooms: rooms.size, clients: wss.clients.size, online: onlineCount() }));
    return;
  }
  if (u.pathname === '/online') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: 'Method not allowed' })); return; }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ online: onlineCount() }));
    return;
  }
  if (u.pathname === '/turn-credentials') {
    if (req.method !== 'GET') { res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: 'Method not allowed' })); return; }
    getTurnIceServers().then((iceServers) => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ iceServers, ttl: TURN_TTL, configured: !!(TURN_KEY_ID && TURN_API_TOKEN) }));
    }).catch(() => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ iceServers: [], ttl: TURN_TTL, configured: !!(TURN_KEY_ID && TURN_API_TOKEN) }));
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { 'Content-Type': 'text/plain' }); res.end('Method not allowed'); return; }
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

const wss = new WebSocketServer({ noServer: true, maxPayload: 24576 }); // SDP offers/answers can exceed 2 KB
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
    x: 0, z: 0, r: 0, spawnX: 0, spawnZ: 0, act: false, actPrev: false, run: false, moving: false,
    lastInput: 0, lastChat: 0, lastVoice: 0, color: 0, pigColor: DEFAULT_PIG_COLOR, shirtColor: DEFAULT_SHIRT_COLOR, carry: 0, still: 0, hidden: false,
    stamina: 1, sprintLock: false,
    dashUntil: 0, dashReadyAt: 0, stunUntil: 0, trapReadyAt: 0
  };
  ws.isAlive = true;
  ws.player = player;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data) => { try { onMessage(player, data); } catch (e) { console.error('message error:', e); } });
  ws.on('close', () => { onClose(player); broadcastOnline(); });
  ws.on('error', () => {});
  broadcastOnline();
});

server.listen(PORT, () => {
  console.log(`Babi Ngepet server listening on http://localhost:${PORT} (WebSocket: ws://localhost:${PORT}/ws)`);
  console.log(TURN_KEY_ID && TURN_API_TOKEN ? 'Cloudflare TURN credentials: configured (/turn-credentials)' : 'Cloudflare TURN credentials: not configured (STUN only; set CLOUDFLARE_TURN_TOKEN_ID & CLOUDFLARE_TURN_API_TOKEN in server/.env)');
});
