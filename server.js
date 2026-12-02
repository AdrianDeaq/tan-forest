const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

const CHAR_KEYS = ['md', 'da', 'gn', 'ch'];
const players = new Map(); // socketId -> { id, name, roomId }
const rooms = new Map();   // roomId -> roomState

function getPublicRooms() {
  const list = [];
  for (const r of rooms.values()) {
    if (!r.started && r.members.length < 4) {
      list.push({
        id: r.id,
        hostName: r.hostName,
        count: r.members.length
      });
    }
  }
  return list;
}

function getServerPlayers() {
  return Array.from(players.values()).map(p => ({
    id: p.id,
    name: p.name,
    inRoom: !!p.roomId
  }));
}

function broadcastLobbyState() {
  io.emit('lobby:update', {
    rooms: getPublicRooms(),
    players: getServerPlayers()
  });
}

function broadcastRoomState(room) {
  io.to(room.id).emit('room:update', {
    id: room.id,
    hostId: room.hostId,
    hostName: room.hostName,
    members: room.members,
    started: room.started
  });
  broadcastLobbyState();
}

function startCountdown(room) {
  if (room.timer) return;
  let sec = 5;
  io.to(room.id).emit('room:countdown', sec);
  room.timer = setInterval(() => {
    sec--;
    if (room.members.length < 4) {
      clearInterval(room.timer);
      room.timer = null;
      io.to(room.id).emit('room:countdown', null);
      return;
    }
    if (sec > 0) {
      io.to(room.id).emit('room:countdown', sec);
    } else {
      clearInterval(room.timer);
      room.timer = null;
      room.started = true;
      // Assign distinct characters (md, da, gn, ch) to the 4 players
      room.members.forEach((m, idx) => {
        m.charKey = CHAR_KEYS[idx];
      });
      // Pick random scout for Chapter 2
      const randomScout = room.members[Math.floor(Math.random() * 4)];
      room.gameState = {
        chapter: 1,
        scoutId: randomScout.id,
        scoutName: randomScout.name,
        scoutChar: randomScout.charKey,
        woodCollected: [],
        phoneUsedBy: null,
        ch6Collected: []
      };
      io.to(room.id).emit('game:start', {
        members: room.members,
        gameState: room.gameState
      });
      broadcastLobbyState();
    }
  }, 1000);
}

function leaveRoom(socket) {
  const p = players.get(socket.id);
  if (!p || !p.roomId) return;
  const room = rooms.get(p.roomId);
  p.roomId = null;
  socket.leave(room?.id);
  if (!room) return;

  room.members = room.members.filter(m => m.id !== socket.id);
  if (room.members.length === 0) {
    if (room.timer) clearInterval(room.timer);
    rooms.delete(room.id);
  } else {
    if (room.hostId === socket.id) {
      room.hostId = room.members[0].id;
      room.hostName = room.members[0].name;
    }
    if (room.started) {
      io.to(room.id).emit('game:player_left', { id: socket.id, name: p.name });
    }
    broadcastRoomState(room);
  }
  broadcastLobbyState();
}

io.on('connection', (socket) => {
  // 1. Register unique player name
  socket.on('player:register', (rawName, cb) => {
    const name = String(rawName || '').trim().slice(0, 18);
    if (!name) return cb({ ok: false, err: 'Vui lòng nhập tên!' });

    for (const p of players.values()) {
      if (p.name.toLowerCase() === name.toLowerCase()) {
        return cb({ ok: false, err: 'Tên này đã tồn tại, hãy dùng tên khác!' });
      }
    }

    players.set(socket.id, { id: socket.id, name, roomId: null });
    cb({ ok: true, name });
    broadcastLobbyState();
  });

  socket.on('lobby:refresh', () => {
    socket.emit('lobby:update', {
      rooms: getPublicRooms(),
      players: getServerPlayers()
    });
  });

  // 2. Create Lobby
  socket.on('room:create', (cb) => {
    const p = players.get(socket.id);
    if (!p) return;
    if (p.roomId) leaveRoom(socket);

    const roomId = 'room_' + Math.random().toString(36).slice(2, 8);
    const room = {
      id: roomId,
      hostId: p.id,
      hostName: p.name,
      members: [{ id: p.id, name: p.name, x: 0, z: 0, yaw: 0 }],
      started: false,
      timer: null,
      gameState: null
    };
    rooms.set(roomId, room);
    p.roomId = roomId;
    socket.join(roomId);
    cb({ ok: true });
    broadcastRoomState(room);
  });

  // 3. Join Lobby
  socket.on('room:join', (roomId, cb) => {
    const p = players.get(socket.id);
    const room = rooms.get(roomId);
    if (!p || !room) return cb?.({ ok: false, err: 'Phòng không tồn tại!' });
    if (room.started || room.members.length >= 4) {
      return cb?.({ ok: false, err: 'Phòng đã đầy hoặc đã bắt đầu!' });
    }

    if (p.roomId) leaveRoom(socket);
    p.roomId = roomId;
    room.members.push({ id: p.id, name: p.name, x: 0, z: 0, yaw: 0 });
    socket.join(roomId);
    cb?.({ ok: true });
    broadcastRoomState(room);

    if (room.members.length === 4) {
      startCountdown(room);
    }
  });

  // 4. Invite Player from Server List
  socket.on('room:invite', (targetId) => {
    const sender = players.get(socket.id);
    const target = players.get(targetId);
    if (!sender || !target || !sender.roomId) return;
    const room = rooms.get(sender.roomId);
    if (!room || room.started || room.members.length >= 4) return;

    io.to(targetId).emit('room:invited', {
      roomId: room.id,
      hostName: room.hostName
    });
  });

  socket.on('room:leave', () => leaveRoom(socket));

  // 5. In-Game Movement & State Sync
  socket.on('game:move', (pos) => {
    const p = players.get(socket.id);
    if (!p || !p.roomId) return;
    socket.to(p.roomId).emit('game:moved', {
      id: socket.id,
      x: pos.x,
      z: pos.z,
      yaw: pos.yaw,
      inTent: pos.inTent
    });
  });

  // 6. In-Game Bottom-Left Chat
  socket.on('game:chat', (msg) => {
    const p = players.get(socket.id);
    if (!p || !p.roomId) return;
    const clean = String(msg || '').trim().slice(0, 140);
    if (!clean) return;
    io.to(p.roomId).emit('game:chat', {
      name: p.name,
      text: clean
    });
  });

  // 7. Shared World Events (Chapter 2 Scout, Chapter 3 Wood & Phone, Chapter 6 Items)
  socket.on('game:event', (ev) => {
    const p = players.get(socket.id);
    if (!p || !p.roomId) return;
    const room = rooms.get(p.roomId);
    if (!room || !room.gameState) return;
    const gs = room.gameState;

    if (ev.type === 'wood:collect') {
      if (!gs.woodCollected.includes(ev.index)) {
        gs.woodCollected.push(ev.index);
        io.to(room.id).emit('game:event', {
          type: 'wood:collected',
          index: ev.index,
          total: gs.woodCollected.length,
          by: p.name
        });
      }
    } else if (ev.type === 'phone:pickup') {
      if (!gs.phoneUsedBy) {
        gs.phoneUsedBy = p.name;
        io.to(room.id).emit('game:event', {
          type: 'phone:picked',
          by: p.name
        });
      }
    } else if (ev.type === 'ch6:collect') {
      if (!gs.ch6Collected.includes(ev.index)) {
        gs.ch6Collected.push(ev.index);
        io.to(room.id).emit('game:event', {
          type: 'ch6:collected',
          index: ev.index,
          total: gs.ch6Collected.length,
          by: p.name
        });
      }
    } else if (ev.type === 'ch2:scout_returned') {
      io.to(room.id).emit('game:event', {
        type: 'ch2:scout_returned',
        by: p.name
      });
    } else if (ev.type === 'chapter:sync') {
      if (ev.chapter > gs.chapter) {
        gs.chapter = ev.chapter;
        io.to(room.id).emit('game:event', {
          type: 'chapter:advance',
          chapter: ev.chapter
        });
      }
    }
  });

  socket.on('disconnect', () => {
    leaveRoom(socket);
    players.delete(socket.id);
    broadcastLobbyState();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Tan Forest MP Server listening on port ${PORT}`));