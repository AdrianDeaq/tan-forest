'use strict';
/**
 * Tan Forest - multiplayer server (lobby + relay).
 * Static files from ./public, WebSocket on /ws.
 * Env: PORT, MAX_CLIENTS (default 150), MAX_LOBBIES (default 35), COUNTDOWN (default 10 s)
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const express = require('express');
const compression = require('compression');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const MAX_CLIENTS = +process.env.MAX_CLIENTS || 150;
const MAX_LOBBIES = +process.env.MAX_LOBBIES || 35;
const COUNTDOWN = +process.env.COUNTDOWN || 10;
const CHARS = ['md', 'da', 'gn', 'ch'];
const PUB = path.join(__dirname, 'public');

// Build public/index.html from tan-forest.html on first boot if it is missing.
if (!fs.existsSync(path.join(PUB, 'index.html'))) {
  try { require('./convert.js').convert(); } catch (e) { console.error('[convert] failed:', e.message); }
}

const app = express();
app.use(compression());
app.get('/health', (q, s) => s.send('ok'));
app.use(express.static(PUB, { maxAge: '1h', setHeaders: (res, f) => { if (f.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
app.use((req, res) => res.status(503).type('text').send('public/index.html chưa được tạo. Hãy đặt tan-forest.html cạnh server.js rồi chạy: npm run build'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });

const clients = new Map();   // ws -> client
const names = new Map();     // lowercase name -> client
const lobbies = new Map();   // id -> lobby
let nextId = 1;

const send = (c, o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
const num = v => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : 0);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---- menu lists (coalesced) ------------------------------------------------
let menuTimer = null;
function scheduleMenu() {
  if (menuTimer) return;
  menuTimer = setTimeout(() => {
    menuTimer = null;
    const open = [...lobbies.values()].filter(l => !l.started && l.players.length < 4)
      .map(l => ({ id: l.id, host: l.host, n: l.players.length }));
    const online = [...clients.values()].filter(c => c.name && !c.lobby).map(c => c.name);
    for (const c of clients.values()) {
      if (!c.name) continue;
      send(c, { t: 'lobbies', list: open });
      send(c, { t: 'online', list: online });
    }
  }, 150);
}

// ---- lobbies ---------------------------------------------------------------
const lobbyInfo = l => ({ t: 'lobby', id: l.id, host: l.host, players: l.players.map(p => p.name), n: l.players.length, count: l.count });
const broadcastLobby = l => { const m = lobbyInfo(l); l.players.forEach(p => send(p, m)); };

function joinLobby(c, l) {
  if (c.lobby || l.started || l.players.length >= 4) return false;
  l.players.push(c); c.lobby = l;
  if (l.players.length === 4) startCountdown(l); else broadcastLobby(l);
  scheduleMenu();
  return true;
}
function cancelCountdown(l, silent) {
  if (l.timer) { clearInterval(l.timer); l.timer = null; }
  if (l.count != null) { l.count = null; if (!silent) l.players.forEach(p => send(p, { t: 'count', n: -1 })); }
}
function startCountdown(l) {
  cancelCountdown(l, true);
  l.count = COUNTDOWN;
  broadcastLobby(l);
  l.timer = setInterval(() => {
    l.count--;
    if (l.count <= 0) { cancelCountdown(l, true); startGame(l); return; }
    l.players.forEach(p => send(p, { t: 'count', n: l.count }));
  }, 1000);
}
function startGame(l) {
  l.started = true; l.claims = {}; l.bars = {};
  const chars = shuffle(CHARS.slice());
  const roster = l.players.map((p, i) => ({ name: p.name, char: chars[i] }));
  l.players.forEach((p, i) => send(p, { t: 'start', you: chars[i], roster, host: l.host, seed: l.id * 7919 }));
  scheduleMenu();
}
function checkBars(l) {
  for (const id of Object.keys(l.bars)) {
    if (l.players.every(p => l.bars[id].has(p.name))) { delete l.bars[id]; l.players.forEach(p => send(p, { t: 'go', id })); }
  }
}
function leaveLobby(c) {
  const l = c.lobby; if (!l) return;
  c.lobby = null;
  l.players = l.players.filter(p => p !== c);
  if (l.started) {
    // free parts the leaver was still holding, tell the others, hand over host
    for (const k of Object.keys(l.claims)) {
      const cl = l.claims[k];
      if (cl.by === c.name && cl.hold && !cl.delivered) { delete l.claims[k]; l.players.forEach(p => send(p, { t: 'released', key: k })); }
    }
    l.players.forEach(p => send(p, { t: 'left', n: c.name }));
    if (l.host === c.name && l.players.length) { l.host = l.players[0].name; l.players.forEach(p => send(p, { t: 'host', n: l.host })); }
    checkBars(l);
  } else {
    cancelCountdown(l);
    if (l.host === c.name && l.players.length) l.host = l.players[0].name;
    if (l.players.length) broadcastLobby(l);
  }
  if (!l.players.length) { cancelCountdown(l, true); lobbies.delete(l.id); }
  scheduleMenu();
}

// ---- message handling ------------------------------------------------------
function handle(c, m) {
  if (!m || typeof m.t !== 'string') return;
  switch (m.t) {
    case 'name': {
      const n = String(m.name || '').trim().replace(/\s+/g, ' ').slice(0, 16);
      if (n.length < 2) return send(c, { t: 'name_bad' });
      const k = n.toLowerCase();
      if (names.has(k)) return send(c, { t: 'name_taken' });
      if (c.name) names.delete(c.name.toLowerCase());
      c.name = n; names.set(k, c);
      send(c, { t: 'name_ok', name: n });
      scheduleMenu(); return;
    }
    case 'create': {
      if (!c.name || c.lobby) return;
      if (lobbies.size >= MAX_LOBBIES) return send(c, { t: 'err', msg: 'Server đang đầy sảnh, hãy thử lại sau.' });
      const l = { id: nextId++, host: c.name, players: [], started: false, claims: {}, bars: {}, count: null, timer: null };
      lobbies.set(l.id, l); joinLobby(c, l); return;
    }
    case 'join': {
      const l = lobbies.get(m.id);
      if (!c.name || !l || !joinLobby(c, l)) send(c, { t: 'err', msg: 'Không vào được sảnh (đã đầy hoặc đã bắt đầu).' });
      return;
    }
    case 'leave': if (c.lobby && !c.lobby.started) leaveLobby(c); return;
    case 'invite': {
      const l = c.lobby; if (!l || l.started || l.players.length >= 4) return;
      const t = names.get(String(m.to || '').toLowerCase());
      if (!t || t.lobby || t === c) return;
      send(t, { t: 'invited', lobby: l.id, host: l.host, from: c.name }); return;
    }
    case 'invite_reply': {
      if (!m.accept) return;
      const l = lobbies.get(m.lobby);
      if (!l || c.lobby || !joinLobby(c, l)) send(c, { t: 'err', msg: 'Sảnh đã đầy hoặc đã bắt đầu.' });
      return;
    }
    default: if (c.lobby && c.lobby.started) game(c, m);
  }
}
function game(c, m) {
  const l = c.lobby, others = l.players.filter(p => p !== c);
  switch (m.t) {
    case 'pos': others.forEach(p => send(p, { t: 'pos', n: c.name, x: num(m.x), z: num(m.z), yaw: num(m.yaw), run: m.run ? 1 : 0, mv: m.mv ? 1 : 0 })); break;
    case 'mon': if (c.name === l.host) others.forEach(p => send(p, { t: 'mon', x: num(m.x), z: num(m.z) })); break;
    case 'chat': {
      const now = Date.now(); if (now - c.lastChat < 400) break; c.lastChat = now;
      const msg = String(m.msg || '').trim().slice(0, 140);
      if (msg) l.players.forEach(p => send(p, { t: 'chat', n: c.name, msg })); break;
    }
    case 'ev': l.players.forEach(p => send(p, { t: 'ev', n: c.name, k: String(m.k).slice(0, 24), d: m.d })); break;   // echoed to everyone incl. sender
    case 'bar': { const id = String(m.id).slice(0, 40); (l.bars[id] = l.bars[id] || new Set()).add(c.name); checkBars(l); break; }
    case 'claim': {      // first come, first served; hold:true = can be released (compass parts)
      const k = String(m.key).slice(0, 24); if (l.claims[k]) break;
      l.claims[k] = { by: c.name, hold: !!m.hold, delivered: !m.hold };
      l.players.forEach(p => send(p, { t: 'claimed', key: k, by: c.name })); break;
    }
    case 'release': {
      const k = String(m.key), cl = l.claims[k];
      if (cl && cl.by === c.name && cl.hold && !cl.delivered) { delete l.claims[k]; l.players.forEach(p => send(p, { t: 'released', key: k })); } break;
    }
    case 'deliver': {
      const k = String(m.key), cl = l.claims[k];
      if (cl && cl.by === c.name && cl.hold && !cl.delivered) { cl.delivered = true; l.players.forEach(p => send(p, { t: 'delivered', key: k, by: c.name })); } break;
    }
  }
}

wss.on('connection', ws => {
  if (clients.size >= MAX_CLIENTS) { try { ws.send(JSON.stringify({ t: 'full' })); } catch (e) {} ws.close(); return; }
  const c = { ws, name: '', lobby: null, lastChat: 0, alive: true };
  clients.set(ws, c);
  ws.on('pong', () => { c.alive = true; });
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch (e) { return; } handle(c, m); });
  ws.on('close', () => { leaveLobby(c); if (c.name && names.get(c.name.toLowerCase()) === c) names.delete(c.name.toLowerCase()); clients.delete(ws); scheduleMenu(); });
  ws.on('error', () => {});
});
// keep-alive for proxies (Render closes idle sockets) + drop dead sockets
setInterval(() => { for (const c of clients.values()) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; try { c.ws.ping(); } catch (e) {} } }, 25000);

server.listen(PORT, () => console.log(`Tan Forest MP listening on :${PORT} (max ${MAX_CLIENTS} clients, ${MAX_LOBBIES} lobbies)`));
