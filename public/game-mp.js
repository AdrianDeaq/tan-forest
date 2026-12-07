/* Tan Forest - multiplayer layer (4 players, co-op).
 * Loaded by public/index.html (made by convert.js) AFTER the single-player script, so every global of the
 * single-player game (P, S, bots, item, chap, sg, ...) is available here. */
(function () {
'use strict';
const WS_URL = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
const COL = { md: '#8fc6ff', da: '#ffd36b', gn: '#9be28f', ch: '#ff9c9c', nt: '#dddddd' };
window.ROLE = null;
const MP = window.MP = {
  ws: null, name: '', char: '', roster: [], host: '', lobby: null, lobbies: [], online: [], invited: {}, inGame: false,
  gone: new Set(), bar: {}, evs: {}, items: {}, claimed: {}, deliv: {}, pos: {}, monT: null, monMode: 'off', hold: 0,
  freezeNet: false, snap: false, onClaim: null, onRelease: null, onDeliver: null, catchOn: false, caughtBusy: false,
  respawn: null, home: [0, 0], dngR: 45, acc: 0, macc: 0
};

/* ------------------------------------------------------------------ DOM helpers + styles */
const el = (t, a, ...k) => { const e = document.createElement(t); for (const x in (a || {})) { if (x === 'on') Object.assign(e, a[x]); else if (x === 'class') e.className = a[x]; else e.setAttribute(x, a[x]); } k.flat().forEach(c => e.append(c)); return e; };
document.head.append(el('style', {}, `
#mpl{position:fixed;inset:0;z-index:70;display:none;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 30%,#1c0d10,#050507);color:#e8e8e8;font:16px/1.5 "Courier New",monospace}
.mps{display:none;flex-direction:column;align-items:stretch;gap:12px;width:min(540px,92vw);max-height:92vh;overflow:auto;padding:22px;border:2px solid #7a2a2a;background:#0b0b0fe6;box-shadow:inset 0 0 40px #4a0000}
.mps h1{margin:0;color:#c33;text-align:center;font-size:30px;letter-spacing:3px}.mps h2{margin:0;color:#e55;text-align:center;letter-spacing:2px;font-size:20px}
.mps input{font:inherit;padding:10px;background:#000;color:#fff;border:2px solid #888;text-align:center}
.mps button,#mppick button,.toast button{font:inherit;background:#000;color:#eee;border:2px solid #999;padding:8px 16px;cursor:pointer;margin:0}
.mps button:hover,#mppick button:hover,.toast button:hover{background:#3a1010;border-color:#e55}.mps button:disabled{opacity:.4;cursor:default}
.mps .row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 10px;border:1px solid #444;background:#12121a}
.mps .dim{color:#888;text-align:center;font-size:14px}.mps .err{color:#f66;text-align:center;min-height:1.4em}.mps .big{font-size:22px;color:#ffd36b;text-align:center}
#mpinv{position:fixed;right:14px;top:calc(14px + env(safe-area-inset-top,0px));z-index:90;display:flex;flex-direction:column;gap:8px;font:15px/1.4 "Courier New",monospace}
.toast{background:#0b0b0ff2;border:2px solid #e55;padding:12px 14px;color:#fff;max-width:340px;box-shadow:0 0 18px #000}.toast .r2{display:flex;gap:8px;margin-top:8px}
#mpchat{position:fixed;left:12px;bottom:12px;z-index:27;width:min(400px,62vw);display:none;font:14px/1.35 "Courier New",monospace;pointer-events:none}
#mplog{max-height:170px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end}
#mplog div{background:#000a;padding:2px 7px;margin-top:2px;text-shadow:1px 1px #000;word-break:break-word}
#mpin{display:none;pointer-events:auto;width:100%;box-sizing:border-box;margin-top:4px;background:#000e;color:#fff;border:2px solid #ccc;padding:6px;font:inherit}
#mpchat .hint{color:#999;font-size:12px;margin-top:3px;text-shadow:1px 1px #000}
#mpwait{position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:28;background:#000c;border:1px solid #888;padding:6px 14px;color:#ffe;display:none;font:15px "Courier New",monospace}
#mppick{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#000b;color:#fff;font:17px "Courier New",monospace}
#mppick h2{color:#e55;margin:0 0 8px}#mppick button{min-width:300px;font-size:18px}#mppick .rnd{border-color:#ffd36b;color:#ffd36b}
`));
const root = el('div', { id: 'mpl' }); document.body.append(root);
document.body.append(el('div', { id: 'mpinv' }), el('div', { id: 'mpwait' }));
const UI = {}, scr = {};
function show(name) { Object.values(scr).forEach(s => s.style.display = 'none'); if (name) { scr[name].style.display = 'flex'; root.style.display = 'flex'; } else root.style.display = 'none'; }
const mk = (name, ...kids) => { scr[name] = el('div', { class: 'mps' }, ...kids); root.append(scr[name]); return scr[name]; };

mk('conn', el('h1', {}, 'TAN FOREST'), UI.connMsg = el('div', { class: 'dim' }, 'Đang kết nối server… (nếu server đang ngủ có thể mất tới ~1 phút)'),
   UI.connBtn = el('button', { on: { onclick: () => startConnect() } }, 'THỬ LẠI'));
UI.connBtn.style.display = 'none';
mk('name', el('h1', {}, 'TAN FOREST'), el('h2', {}, 'CO-OP 4 NGƯỜI'), el('div', { class: 'dim' }, 'Nhập tên của bạn (mỗi tên chỉ dùng được một lần trên server)'),
   UI.nameIn = el('input', { maxlength: 16, placeholder: 'Tên của bạn', autocomplete: 'off' }), UI.nameErr = el('div', { class: 'err' }),
   el('button', { on: { onclick: submitName } }, 'XÁC NHẬN'));
UI.nameIn.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') submitName(); };
UI.nameIn.onkeyup = e => e.stopPropagation();
mk('menu', el('h1', {}, 'SẢNH CHỜ'), UI.hello = el('div', { class: 'dim' }, ''),
   el('button', { on: { onclick: () => send({ t: 'create' }) } }, '➕  TẠO SẢNH'),
   el('button', { on: { onclick: () => { show('join'); renderJoin(); } } }, '🚪  VÀO SẢNH'));
mk('join', el('h2', {}, 'DANH SÁCH SẢNH (chưa đủ 4 người)'), UI.joinList = el('div', { style: 'display:flex;flex-direction:column;gap:8px' }),
   el('button', { on: { onclick: () => show('menu') } }, '← QUAY LẠI'));
mk('lobby', UI.lTitle = el('h2', {}, ''), UI.lCount = el('div', { class: 'big' }, ''), UI.lPlayers = el('div', { style: 'display:flex;flex-direction:column;gap:6px' }),
   UI.lStatus = el('div', { class: 'dim' }, ''), el('div', { class: 'dim' }, '— Người chơi trong server (có thể mời) —'),
   UI.lOnline = el('div', { style: 'display:flex;flex-direction:column;gap:6px;max-height:190px;overflow:auto' }),
   el('button', { on: { onclick: () => { send({ t: 'leave' }); MP.lobby = null; show('menu'); } } }, 'RỜI SẢNH'));

function submitName() { const n = UI.nameIn.value.trim(); if (n.length < 2) { UI.nameErr.textContent = 'Tên phải có ít nhất 2 ký tự.'; return; } UI.nameErr.textContent = ''; send({ t: 'name', name: n }); }
function renderJoin() {
  const b = UI.joinList; b.innerHTML = '';
  if (!MP.lobbies.length) b.append(el('div', { class: 'dim' }, 'Chưa có sảnh nào đang chờ. Hãy quay lại và tạo sảnh mới!'));
  MP.lobbies.forEach(l => b.append(el('div', { class: 'row' }, el('span', {}, `Sảnh của ${l.host}  (${l.n}/4)`), el('button', { on: { onclick: () => send({ t: 'join', id: l.id }) } }, 'VÀO'))));
}
function renderLobby() {
  const l = MP.lobby; if (!l) return;
  UI.lTitle.textContent = `Sảnh của ${l.host}`; UI.lCount.textContent = `Người chơi: ${l.n}/4`;
  UI.lPlayers.innerHTML = ''; l.players.forEach(n => UI.lPlayers.append(el('div', { class: 'row' }, el('span', {}, (n === l.host ? '👑 ' : '👤 ') + n + (n === MP.name ? '  (bạn)' : '')))));
  for (let i = l.n; i < 4; i++) UI.lPlayers.append(el('div', { class: 'row dim' }, '… đang chờ người chơi …'));
  UI.lStatus.textContent = l.count != null ? `Đủ 4 người! Game bắt đầu sau ${l.count} giây…` : 'Đang chờ đủ 4 người…';
  UI.lStatus.style.color = l.count != null ? '#ffd36b' : '#888';
  UI.lOnline.innerHTML = '';
  if (!MP.online.length) UI.lOnline.append(el('div', { class: 'dim' }, 'Hiện không có ai rảnh để mời.'));
  MP.online.forEach(n => { const b = el('button', { on: { onclick: () => { send({ t: 'invite', to: n }); b.disabled = true; b.textContent = 'ĐÃ MỜI'; setTimeout(() => { b.disabled = false; b.textContent = 'MỜI'; }, 15000); } } }, 'MỜI'); UI.lOnline.append(el('div', { class: 'row' }, el('span', {}, n), b)); });
}
function inviteToast(m) {
  if (MP.lobby || MP.inGame) return;
  const id = 'i' + m.lobby; if (MP.invited[id]) return; MP.invited[id] = 1;
  const rm = () => { box.remove(); delete MP.invited[id]; };
  const box = el('div', { class: 'toast' }, el('div', {}, `📨 ${m.from} mời bạn vào sảnh của ${m.host}`),
    el('div', { class: 'r2' }, el('button', { on: { onclick: () => { send({ t: 'invite_reply', lobby: m.lobby, accept: true }); rm(); } } }, 'THAM GIA'), el('button', { on: { onclick: rm } }, 'TỪ CHỐI')));
  $('mpinv').append(box); setTimeout(rm, 20000);
}
function toast(msg) { const box = el('div', { class: 'toast' }, msg); $('mpinv').append(box); setTimeout(() => box.remove(), 4500); }

/* ------------------------------------------------------------------ networking */
const send = o => { try { if (MP.ws && MP.ws.readyState === 1) MP.ws.send(JSON.stringify(o)); } catch (e) {} };
function connect() {
  return new Promise((res, rej) => {
    const ws = new WebSocket(WS_URL); let opened = false; MP.ws = ws;
    ws.onopen = () => { opened = true; res(); };
    ws.onerror = () => { if (!opened) rej(); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } onMsg(m); };
    ws.onclose = () => { if (!opened) rej(); else if (MP.inGame) lostConn(); else if (MP.ws === ws) { show('conn'); UI.connMsg.textContent = 'Mất kết nối server.'; UI.connBtn.style.display = ''; } };
  });
}
async function startConnect() {
  show('conn'); UI.connBtn.style.display = 'none'; UI.connMsg.textContent = 'Đang kết nối server… (nếu server đang ngủ có thể mất tới ~1 phút)';
  for (let i = 0; i < 22; i++) { try { await connect(); show('name'); UI.nameIn.focus(); return; } catch (e) { await sleep(4000); } }
  UI.connMsg.textContent = 'Không kết nối được server.'; UI.connBtn.style.display = '';
}
function lostConn() { document.body.append(el('div', { style: 'position:fixed;inset:0;z-index:99;background:#000d;color:#fff;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;font:20px "Courier New"' }, 'Mất kết nối với server.', el('button', { style: 'font:inherit;padding:8px 18px;background:#000;color:#fff;border:2px solid #fff;cursor:pointer', on: { onclick: () => location.reload() } }, 'TẢI LẠI TRANG'))); }

function onMsg(m) {
  switch (m.t) {
    case 'name_ok': MP.name = m.name; UI.hello.textContent = `Xin chào, ${m.name}!`; show('menu'); break;
    case 'name_taken': UI.nameErr.textContent = 'Tên này đã có người dùng, hãy chọn tên khác.'; break;
    case 'name_bad': UI.nameErr.textContent = 'Tên phải có ít nhất 2 ký tự.'; break;
    case 'full': show('conn'); UI.connMsg.textContent = 'Server đang đầy người chơi, hãy thử lại sau.'; UI.connBtn.style.display = ''; break;
    case 'lobbies': MP.lobbies = m.list; if (scr.join.style.display === 'flex') renderJoin(); break;
    case 'online': MP.online = m.list.filter(n => n !== MP.name); if (MP.lobby) renderLobby(); break;
    case 'lobby': MP.lobby = m; show('lobby'); renderLobby(); break;
    case 'count': if (MP.lobby) { MP.lobby.count = m.n < 0 ? null : m.n; renderLobby(); } break;
    case 'invited': inviteToast(m); break;
    case 'err': toast(m.msg); break;
    case 'start': onStart(m); break;
    // ---- in game
    case 'pos': MP.pos[m.n] = { x: m.x, z: m.z, yaw: m.yaw, run: m.run, mv: m.mv }; break;
    case 'mon': MP.monT = { x: m.x, z: m.z }; break;
    case 'chat': chatLine(m.n, m.msg); break;
    case 'ev': MP.evs[m.k] = { d: m.d, n: m.n }; if (m.k === 'caught') hostOnCaught(); break;
    case 'go': if (MP.bar[m.id]) MP.bar[m.id](); break;
    case 'claimed': {
      MP.claimed[m.key] = m.by; const o = MP.items[m.key];
      if (o && o.g) { o.g.userData.dead = 1; sc.remove(o.g); o.g = null; }
      if (m.by === MP.name) tone(900, .2, 'triangle', .3, 1400);
      if (MP.onClaim) MP.onClaim(m.key, m.by); break;
    }
    case 'released': { delete MP.claimed[m.key]; const o = MP.items[m.key]; if (o && !o.g) spawnItem(o); if (MP.onRelease) MP.onRelease(m.key); break; }
    case 'delivered': MP.deliv[m.key] = 1; if (MP.onDeliver) MP.onDeliver(m.key); break;
    case 'left': MP.gone.add(m.n); sys(`${m.n} đã rời game.`); break;
    case 'host': MP.host = m.n; if (m.n === MP.name) { T.x = mon.position.x; T.z = mon.position.z; } sys(`${m.n} là chủ phòng mới.`); break;
  }
}

/* ------------------------------------------------------------------ chat (Enter) */
const chatBox = el('div', { id: 'mpchat' }, el('div', { id: 'mplog' }), UI.chatIn = el('input', { id: 'mpin', maxlength: 140, placeholder: 'Nhập tin nhắn, Enter để gửi, Esc để hủy', autocomplete: 'off' }), el('div', { class: 'hint' }, 'Nhấn Enter để chat'));
document.body.append(chatBox);
let chatOpen = false;
function chatLine(n, msg) {
  const p = MP.roster.find(x => x.name === n), line = el('div', {}, el('b', { style: 'color:' + (COL[p ? p.char : 'nt']) }, n + ': '), document.createTextNode(msg)); line.dataset.t = Date.now();
  const log = $('mplog'); log.append(line); while (log.children.length > 40) log.firstChild.remove();
}
function sys(msg) { const line = el('div', { style: 'color:#ffd36b' }, '★ ' + msg); line.dataset.t = Date.now(); $('mplog').append(line); }
setInterval(() => { const now = Date.now(); [...$('mplog').children].forEach(l => { l.style.display = (chatOpen || now - l.dataset.t < 12000) ? '' : 'none'; }); }, 500);
function openChat() { if (chatOpen || !MP.inGame) return; chatOpen = true; UI.chatIn.style.display = 'block'; UI.chatIn.value = ''; try { document.exitPointerLock(); } catch (e) {} for (const k in keys) keys[k] = 0; setTimeout(() => UI.chatIn.focus(), 0); }
function closeChat(sendIt) { if (!chatOpen) return; const v = UI.chatIn.value.trim(); if (sendIt && v) send({ t: 'chat', msg: v }); chatOpen = false; UI.chatIn.style.display = 'none'; UI.chatIn.blur(); }
UI.chatIn.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') closeChat(true); else if (e.key === 'Escape') closeChat(false); });
UI.chatIn.addEventListener('keyup', e => e.stopPropagation());
window.addEventListener('keydown', e => { if (e.code === 'Enter' && !chatOpen && MP.inGame) { e.preventDefault(); openChat(); } });

/* ------------------------------------------------------------------ remote players */
function tagFor(b, name, ch) {
  if (b.userData.tag) b.remove(b.userData.tag);
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.font = 'bold 30px "Courier New"'; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = '#000'; x.strokeText(name, 128, 40); x.fillStyle = COL[ch]; x.fillText(name, 128, 40);
  const t = new THREE.CanvasTexture(c); t.minFilter = t.magFilter = THREE.NearestFilter;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, fog: false })); s.scale.set(1.9, .48, 1); s.position.y = 2.45; s.renderOrder = 10; b.add(s); b.userData.tag = s;
}
const present = () => MP.roster.filter(p => !MP.gone.has(p.name));
const isHost = () => MP.name === MP.host;
const myIdx = () => Math.max(0, MP.roster.findIndex(p => p.name === MP.name));
const charOf = n => (MP.roster.find(p => p.name === n) || {}).char;
const last = { x: 0, z: 0, yaw: 0 };
function netTick(dt) {
  if (!MP.inGame) return 0;
  MP.acc += dt; const ch = Math.abs(P.x - last.x) > .02 || Math.abs(P.z - last.z) > .02 || Math.abs(P.yaw - last.yaw) > .02;
  if (MP.acc > (ch ? .1 : .6)) { MP.acc = 0; last.x = P.x; last.z = P.z; last.yaw = P.yaw; send({ t: 'pos', x: P.x, z: P.z, yaw: P.yaw, run: P.run ? 1 : 0, mv: S.mv ? 1 : 0 }); }
  for (const p of MP.roster) {
    if (p.name === MP.name) continue; const b = HUM[p.char], q = MP.pos[p.name];
    if (MP.gone.has(p.name)) { b.visible = false; continue; }
    if (S.tent || dash.visible || MP.freezeNet) continue;          // posed by the tent / car / finale scenes
    if (!q) { b.visible = false; continue; }
    b.visible = true; const dx = q.x - b.position.x, dz = q.z - b.position.z;
    if (MP.snap || Math.hypot(dx, dz) > 15) { b.position.x = q.x; b.position.z = q.z; } else { const k = 1 - Math.exp(-dt * 12); b.position.x += dx * k; b.position.z += dz * k; }
    b.position.y = 0; const ty = q.yaw + Math.PI, d = Math.atan2(Math.sin(ty - b.rotation.y), Math.cos(ty - b.rotation.y)); b.rotation.y += d * Math.min(1, dt * 10);
  }
  MP.snap = false;
  if (MP.monMode !== 'off') { if (isHost()) simMon(dt); else if (MP.monT) { const k = 1 - Math.exp(-dt * 10); mon.position.x += (MP.monT.x - mon.position.x) * k; mon.position.z += (MP.monT.z - mon.position.z) * k; } }
  if (MP.catchOn && mon.visible) catchTick();
  return 0;
}

/* ------------------------------------------------------------------ monster (host simulates, everybody renders) */
const d2 = (a, b) => Math.hypot(a.x - b[0], a.z - b[1]);
function simMon(dt) {
  MP.hold = Math.max(0, MP.hold - dt);
  const ps = present().map(p => p.name === MP.name ? { x: P.x, z: P.z, run: !!P.run } : (MP.pos[p.name] ? { x: MP.pos[p.name].x, z: MP.pos[p.name].z, run: !!MP.pos[p.name].run } : null)).filter(Boolean);
  const valid = ps.filter(p => d2(p, PL.cabin) >= 22 && d2(p, PL.fact) >= 22), dm = p => Math.hypot(p.x - T.x, p.z - T.z);
  let tg = null, v = 0;
  if (MP.hold <= 0 && valid.length) {
    if (MP.monMode === 'hunt') { const runners = valid.filter(p => p.run && dm(p) < 14); tg = (runners.length ? runners : valid).slice().sort((a, b) => dm(a) - dm(b))[0]; v = (tg.run && dm(tg) < 14) ? 9.6 : 1.6; }
    else { tg = valid.slice().sort((a, b) => dm(a) - dm(b))[0]; v = 4.2; }
    const dx = tg.x - T.x, dz = tg.z - T.z, d = Math.hypot(dx, dz) || 1; T.x += dx / d * v * dt; T.z += dz / d * v * dt;
  }
  if (MP.monMode === 'hunt') [PL.cabin, PL.fact].forEach(b => { const q = Math.hypot(T.x - b[0], T.z - b[1]); if (q < 20) { T.x = b[0] + (T.x - b[0]) / q * 20; T.z = b[1] + (T.z - b[1]) / q * 20; } });
  mon.position.x = T.x; mon.position.z = T.z; if (tg) face(mon, tg.x, tg.z);
  MP.macc += dt; if (MP.macc > .1) { MP.macc = 0; send({ t: 'mon', x: T.x, z: T.z }); }
}
function hostOnCaught() {
  if (!isHost()) return; MP.hold = 2.5;
  if (MP.monMode === 'chase') { T.x = MP.home[0]; T.z = MP.home[1]; } else if (MP.monMode === 'hunt') { const a = Math.random() * 6.28; T.x = PL.fact[0] + Math.sin(a) * 80; T.z = PL.fact[1] + Math.cos(a) * 80; }
  send({ t: 'mon', x: T.x, z: T.z });
}
function catchTick() {
  const d = Math.hypot(mon.position.x - P.x, mon.position.z - P.z); S.dng = Math.max(S.dng, Math.max(0, 1 - d / MP.dngR));
  const safe = MP.monMode === 'hunt' ? (near(PL.cabin, 22) || near(PL.fact, 22)) : near(PL.fact, 22);
  if (d < 1.8 && !safe && !S.frz && !S.dlg && !MP.caughtBusy) meCaught();
}
async function meCaught() {
  MP.caughtBusy = true; ev('caught', { n: MP.name }); S.frz = 1;
  if (MP.onMyCatch) MP.onMyCatch();
  await caught(); if (MP.respawn) MP.respawn(); S.runOK = 1; await fade('#000', 0, 900); S.frz = 0; MP.caughtBusy = false;
}

/* ------------------------------------------------------------------ story helpers */
const task = t => { if (task.last === t) return; task.last = t; tsk(t); };
function ev(k, d) { send({ t: 'ev', k, d }); }
const evHas = k => MP.evs[k] !== undefined;
const evWait = async k => { await waitF(() => evHas(k)); return MP.evs[k].d; };
function waitUI(on) { const w = $('mpwait'); w.style.display = on ? 'block' : 'none'; if (on) w.textContent = '⏳ Đang chờ đồng đội…'; }
function sync(id) {
  return new Promise(res => {
    let done = false; MP.bar[id] = () => { done = true; waitUI(false); delete MP.bar[id]; res(); };
    send({ t: 'bar', id }); setTimeout(() => { if (!done) waitUI(true); }, 500);
  });
}
function nearCount(pt, r) {
  let a = 0, b = 0;
  for (const p of present()) { b++; let x, z; if (p.name === MP.name) { x = P.x; z = P.z; } else { const q = MP.pos[p.name]; if (!q) continue; x = q.x; z = q.z; } if (Math.hypot(x - pt[0], z - pt[1]) < r) a++; }
  return [a, b];
}
async function gather(pt, r, id, label) {
  await waitF(() => { const [a, b] = nearCount(pt, r); task(`${label} (${a}/${b})`); return a >= b; });
  task(''); await sync(id);
}
function spawnItem(o) {
  o.g = item(o.x, o.z, o.type, o.y); o.sent = 0; const g = o.g;
  hooks.push(() => { if (o.g !== g || g.userData.dead) return 1; if (!o.sent && !S.dlg && !S.frz && Math.hypot(P.x - o.x, P.z - o.z) < o.r) { o.sent = 1; send({ t: 'claim', key: o.key, hold: !!o.hold }); } return 0; });
}
function mpItem(key, x, z, type, y, r, hold) { const o = { key, x, z, type, y: y || 0, r: r || 2.5, hold: !!hold, g: null, sent: 0 }; MP.items[key] = o; spawnItem(o); return o; }
const claimedCount = pre => Object.keys(MP.claimed).filter(k => k[0] === pre && MP.claimed[k]).length;
const delivCount = () => Object.keys(MP.deliv).length;
const spawnAt = (x, z, yaw) => { tp(x, z, yaw || 0); MP.snap = true; };
const slotX = i => -4.5 + i * 3;
const hideHud = () => { $('rad').style.display = $('mp').style.display = $('cmp').style.display = $('mb').style.display = 'none'; };

/* ------------------------------------------------------------------ game start */
function onStart(m) {
  MP.inGame = true; MP.roster = m.roster; MP.host = m.host; MP.char = m.you; MP.evs = {}; MP.claimed = {}; MP.deliv = {}; MP.pos = {}; MP.gone = new Set();
  setMe(m.you); S.fol = 0;
  MP.roster.forEach(p => { if (p.name !== MP.name) tagFor(HUM[p.char], p.name, p.char); });
  show(null); chatBox.style.display = 'block'; sys(`Bạn là ${NAME[m.you]}. Nhấn Enter để chat với đồng đội.`);
  hooks.push(dt => netTick(dt));
  mpStory().catch(e => console.error('story error', e));
}
async function mpStory() {
  await sync('start'); await mIntro();
  await mCh1(); await mCh2(); await mCh3(); await mCh4(); await mCh5(); await mCh6(); await mCh7();
}
async function mIntro() { MP.stage = 'intro';
  const m = $('mk'); $('st').style.display = 'none'; m.style.display = 'flex'; m.style.transition = ''; m.style.opacity = 1;
  m.innerHTML = '<h1>Tan Forest</h1><p>present by "minh duc tot bung"</p>'; await sleep(2500);
  m.innerHTML += '<p>this game is made to apologize to Ngoc Tan...</p>'; await sleep(2000);
  m.style.transition = 'opacity 2s'; m.style.opacity = 0; await sleep(2000); m.style.display = 'none';
  await playJS('intro', false); await sync('introJS');
  $('ttl').textContent = ST.h.pro; $('ttl').style.opacity = 1; await sleep(2600); $('ttl').style.opacity = 0; await sleep(800);
  await pg('pro', [0, 1]); await sync('pro');
}

/* ---- chapter 1: the drive + the campfire */
async function mCh1() { MP.stage = 'c1';
  const i = myIdx(); await sync('c1');
  await chap(ST.h[1], () => { sky('day'); tp(0, 300, 0); inCar(1); dash.visible = true; carG.visible = false; amb(.2, 0, .1); });
  S.drv = 1; S.carT = performance.now(); carStart(); const dr = waitF(() => P.z <= 26); await sg('c1a'); await dr;
  S.drv = 0; dash.visible = false; carG.visible = true; inCar(0); spawnAt(slotX(i), 8, 0); S.frz = 0;
  await sg('c1b'); await sync('c1b');
  await gather([0, -3], 7, 'fire', 'Cả nhóm tập trung bên đống lửa');
  S.frz = 1; sky('eve', 25); await sg('c1c'); await sync('c1c');
}

/* ---- chapter 2: who goes outside? one big tent for everybody */
const TENT = [-9, -3];
function pickUI() {
  return new Promise(res => {
    try { document.exitPointerLock(); } catch (e) {}
    const done = (who, random) => { box.remove(); res({ who, random }); };
    const box = el('div', { id: 'mppick' }, el('h2', {}, 'AI SẼ RA NGOÀI KIỂM TRA?'),
      ...present().map(p => el('button', { on: { onclick: () => done(p.name, false) } }, `${NAME[p.char]} — ${p.name}`)),
      el('button', { class: 'rnd', on: { onclick: () => { const l = present(); done(l[Math.random() * l.length | 0].name, true); } } }, '🎲  NGẪU NHIÊN'));
    document.body.append(box);
  });
}
async function mCh2() { MP.stage = 'c2';
  const i = myIdx(); await sync('c2');
  await chap(ST.h[2], () => { sky('eve'); cri = 1; amb(.2, 0, .12); spawnAt(slotX(i), 5, 0); });
  sky('night', 50); await sg('c2a'); await sync('c2a');
  let shown = false;                                          // the host chooses (if the host leaves, the next host takes over)
  await waitF(() => { if (isHost() && !shown && !evHas('pick')) { shown = true; task(''); pickUI().then(r => ev('pick', r)); } else if (!isHost()) task('Chủ phòng đang chọn người ra ngoài kiểm tra…'); return evHas('pick'); });
  const pk = MP.evs.pick.d; task('');
  const who = pk.who, cc = charOf(who), me = who === MP.name, host = charOf(MP.host), others = MP.roster.filter(p => p.char !== cc).map(p => p.char);
  window.ROLE = [others[0], others[1], others[2]]; ROLE.P = cc;
  if (pk.random) await D([[host, 'Hay là bốc thăm đi, ai trúng thì ra coi thử.'], ['', `🎲 Bốc thăm... ${NAME[cc]} (${who}) trúng thăm!`], [cc, 'Hả, sao lại là tao... Thôi để tao ra coi thử.']]);
  else if (who === MP.host) await D([[cc, 'Để tao ra ngoài coi thử.'], [others[0], 'Ừ, cẩn thận nha. Có gì hú tụi tao.']]);
  else await D([[host, `${NAME[cc]}, mày ra coi thử giùm tụi tao nha?`], [cc, 'Ừ, để tao ra coi. Mấy đứa ở yên trong lều.']]);
  await sync('c2pick');
  let res;
  if (me) res = await outsideRun(); else res = await insideWait(who, cc);
  const cb = HUM[cc];
  if (res.ok) {
    if (!me) { cb.visible = true; await sleep(900); } else await fade('#000', 0, 1200);
    await sync('t1a'); await sg('t1'); await sync('t1b');
    await fade('#000', 1, 1800); tentDawn(); await sleep(900); await fade('#000', 0, 1600); await sg('t1m');
  } else {
    if (!me) { await fade('#000', 1, 600); tentDawn(); cb.visible = true; await sleep(500); }
    await fade('#000', 0, 1800); await sync('t2a'); await sg('t2');
  }
  await sync('c2out'); await fade('#000', 1, 900); tentOut(); window.ROLE = null; spawnAt(slotX(i), 4, 0); sky('day'); cri = 0; await sleep(500);
  await fade('#000', 0, 1600); S.frz = 1; await sg('c2d'); await sync('c2d');
}
async function outsideRun() {                               // runs ONLY on the chosen player's screen
  S.frz = 0; task('Ra ngoài kiểm tra xung quanh'); mon.position.set(PL.spot[0], 0, PL.spot[1]); face(mon, P.x, P.z); mon.visible = true;
  await waitF(() => { const mx = mon.position.x, mz = mon.position.z, d = Math.hypot(mx - P.x, mz - P.z), y = yawTo(mx, mz), a = Math.abs(Math.atan2(Math.sin(y - P.yaw), Math.cos(y - P.yaw))); return d < 9 || (d < 30 && a < .4); });
  task(''); await zoomMon(mon); await sg('c2b'); await fovBack();
  const v = Math.hypot(mon.position.x - P.x, mon.position.z - P.z) / 7, t1 = performance.now();
  S.frz = 0; S.runOK = 1; task('CHẠY VÀO LỀU! (giữ SHIFT để chạy)'); flash('CHẠY VÀO LỀU!', 2400);
  hooks.push(dt => { if (!mon.visible) return 1; const el_ = (performance.now() - t1) / 1000, sp = el_ < 7 ? v : v + (el_ - 7) * 2.5 + 3, dx = P.x - mon.position.x, dz = P.z - mon.position.z, d = Math.hypot(dx, dz); mon.position.x += dx / d * sp * dt; mon.position.z += dz / d * sp * dt; face(mon, P.x, P.z); S.dng = Math.max(S.dng, 1 - d / 30); return 0; });
  let ok = 0; await waitF(() => { if (near(TENT, 5.2)) { ok = 1; return 1; } return Math.hypot(mon.position.x - P.x, mon.position.z - P.z) < 1.8; });
  task(''); S.frz = 1; S.runOK = 0;
  if (ok) { burst(.3, .3, 2500); await fade('#000', 1, 500); mon.visible = false; S.dng = 0; tentIn(1); }
  else { await caught(); mon.visible = false; S.dng = 0; sky('day'); cri = 0; tentIn(0); tentDawn(); }
  ev('c2res', { ok: ok ? 1 : 0 }); return { ok };
}
async function insideWait(who, cc) {                        // everybody else waits inside the big tent
  await fade('#000', 1, 700); tentIn(1); HUM[cc].visible = false; await fade('#000', 0, 1000); S.frz = 1;
  task(`Ở trong lều, chờ ${NAME[cc]} (${who}) trở về…`);
  await waitF(() => evHas('c2res') || MP.gone.has(who)); task('');
  return evHas('c2res') ? MP.evs.c2res.d : { ok: 1 };
}

/* ---- chapter 3: wood (shared), the cabin, the diary */
async function mCh3() { MP.stage = 'c3';
  const i = myIdx(); await sync('c3');
  await chap(ST.h[3], () => { sky('day'); amb(.15, 0, .1); spawnAt(slotX(i), 4, 0); S.runOK = 0; });
  S.frz = 0; await D([['ch', 'Củi sắp hết rồi. Tụi mình đi nhặt vài khúc đi, cứ theo lối mòn phía đông trại, củi nằm rải rác dọc đường đó.']]);
  const off = [[.5, -.4], [-.6, .5], [.4, .6], [-.5, -.5], [.3, .2]];
  [25, 70, 115, 160, 205].forEach((s, j) => { const [x, z] = trailPt(s); mpItem('w' + j, x + off[j][0], z + off[j][1], 'wood'); });
  MP.onClaim = (key, by) => { if (key[0] === 'w') { const n = claimedCount('w'); task(`Nhặt củi (${n}/5) — cả nhóm cùng nhặt`); sys(`${by} nhặt một khúc củi (${n}/5).`); } };
  task('Nhặt củi (0/5) — cả nhóm cùng nhặt'); await waitF(() => claimedCount('w') >= 5); MP.onClaim = null;
  await waitF(() => !S.dlg); S.frz = 1; task(''); await sync('woods'); await sg('c3a'); await sync('c3a'); S.frz = 0;
  await gather([PL.cabin[0], PL.cabin[1] + 8], 45, 'cabinNear', 'Cả nhóm đi theo đường mòn đến căn nhà');
  S.frz = 1; await sg('c3b'); await sync('c3b'); S.frz = 0;
  await gather(PL.cabin, 5.8, 'cabinIn', 'Cả nhóm vào trong căn nhà');
  S.frz = 1; await sg('c3c1'); await sync('c3c1'); S.frz = 0;
  task('Khám phá căn nhà — tìm cuốn nhật ký'); mpItem('book', PL.cabin[0], PL.cabin[1] - 3, 'book', 1);
  await waitF(() => MP.claimed.book); S.frz = 1; task(''); await waitF(() => !S.dlg); await sync('book');
  await sg('c3c2'); await pg('c3p', [6, 6, 6]); await sync('diary');
  S.frz = 0; await sleep(5000); radioOn = 1; S.frz = 1; await sg('c3d'); radioOn = 0; await sync('c3end');
}

/* ---- chapter 4: fog, the telephone (one player answers for everybody), the chase to the factory */
async function mCh4() { MP.stage = 'c4';
  const i = myIdx(), LT = TLc[TLc.length - 1], RT = RLc[RLc.length - 1]; await sync('c4');
  await chap(ST.h[4], () => { sky('fog'); cri = 1; amb(.35, 0, .05); const a = trailPt(LT - 8 - i * 1.6), b = trailPt(LT - 30); spawnAt(a[0], a[1], 0); P.yaw = yawTo(b[0], b[1]); S.runOK = 0; });
  await sg('c4a'); await sync('c4a'); S.frz = 0; task('Cả nhóm quay về khu cắm trại');
  let w = 0, px = P.x, pz = P.z, k = 0, sent = false;
  await waitF(() => {
    if (evHas('lost')) return true; const d = Math.hypot(P.x - px, P.z - pz); px = P.x; pz = P.z; if (d > 6) return false; w += d;
    if (k < 6 && w > [70, 160, 260, 360, 460, 540][k] && !S.dlg) D(ST['w' + (++k)]);
    if (trailS(P.x, P.z) < 75) { const a = trailPt(LT - 30), b = trailPt(LT - 40); spawnAt(a[0], a[1], 0); P.yaw = yawTo(b[0], b[1]); px = P.x; pz = P.z; }
    if (w > 2 * LT && !sent) { sent = true; ev('lost', {}); } return false;
  });
  S.frz = 1; task(''); await waitF(() => !S.dlg); await sync('lostA'); await sg('c4e'); await sync('c4e');
  await fade('#000', 1, 700);
  const q0 = roadPt(100 + i * 3), q1 = roadPt(40), pp = roadPt(62); spawnAt(q0[0], q0[1], 0); P.yaw = yawTo(q1[0], q1[1]);
  box(pp[0], .35, pp[1], 1.4, .7, 1.4, 0x4a3020); mpItem('phone', pp[0], pp[1], 'phone', .7, 2.8);
  await fade('#000', 0, 900); const ri = setInterval(() => tone(1400, .1, 'square', .1), 400);
  await sg('c4p1'); S.frz = 0; task('Đến chỗ chiếc điện thoại — ai nhấc máy cũng được');
  await waitF(() => MP.claimed.phone); clearInterval(ri); S.frz = 1; task('');
  await waitF(() => !S.dlg); await sync('phone'); await sg('c4p2'); await sync('c4p2');
  mon.position.set(pp[0], 9, pp[1]); face(mon, P.x, P.z); mon.userData.fy = 9; mon.visible = true;                 // Tan drops from above, in front of us
  await tween(380, k2 => { mon.userData.fy = 9 * (1 - k2); }); mon.userData.fy = null; mon.position.y = 0; roar(); tone(55, .6, 'sine', 1, 28); burst(.3, .8, 150); S.redF = .6;
  await tween(450, k2 => { P.pit = Math.sin(k2 * 28) * .07 * (1 - k2); }); P.pit = 0;
  { const sx = P.x, sz = P.z, dx = sx - pp[0], dz = sz - pp[1], d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d; await tween(500, k2 => { P.x = sx + ux * 10 * k2; P.z = sz + uz * 10 * k2; }); }
  await zoomMon(mon); await sg('c4c'); await sync('c4c'); await fovBack(); const ff = roadPt(RT - 10); await turnTo(ff[0], ff[1]); await sync('c4go');
  S.frz = 0; S.runOK = 1; flash('CHẠY!', 1800); S.cmp = PL.fact; $('cmp').style.display = 'block'; beacon.visible = true;
  T.x = pp[0]; T.z = pp[1]; MP.home = [pp[0], pp[1]]; MP.hold = 2.5; MP.monMode = 'chase'; MP.monT = { x: T.x, z: T.z }; MP.dngR = 40;
  MP.respawn = () => { const q = roadPt(100 + i * 2.2), f = roadPt(RT - 10); spawnAt(q[0], q[1], 0); P.yaw = yawTo(f[0], f[1]); };
  MP.catchOn = true;
  await gather(PL.fact, 18, 'factory', 'CHẠY THẲNG ĐẾN NHÀ MÁY! Theo mũi tên & cột sáng (giữ SHIFT) — chờ cả nhóm');
  MP.catchOn = false; MP.monMode = 'off'; mon.visible = false; S.runOK = 0; S.cmp = 0; $('cmp').style.display = 'none'; beacon.visible = false; S.dng = 0;
  sky('day', 12); hooks.push(dt => { S.redF = Math.max(0, S.redF - dt * .07); return S.redF <= 0; }); S.frz = 1; task('');
  await sg('c4d'); await sync('c4d2');
}

/* ---- chapter 5: the research station */
async function mCh5() { MP.stage = 'c5';
  const i = myIdx(); await sync('c5');
  await chap(ST.h[5], () => { sky('day'); cri = 0; amb(.1, 0, .05); spawnAt(PL.fact[0] + (i - 1.5) * 2, PL.fact[1] + 9, 0); S.runOK = 0; });
  await sg('c5a'); await sync('c5a'); S.frz = 0; task('Khám phá trạm nghiên cứu — tìm tờ giấy phát sáng');
  mpItem('paper', PL.fact[0], PL.fact[1] - 3, 'paper', 1); await waitF(() => MP.claimed.paper);
  S.frz = 1; task(''); await waitF(() => !S.dlg); await sync('c5p'); await pg('c5p', [5, 1]); await sync('c5p2'); await sg('c5b'); await sync('c5b');
}

/* ---- chapter 6: compass parts (shared), Tan hunts all four of us */
async function mCh6() { MP.stage = 'c6';
  const i = myIdx(); await sync('c6');
  await chap(ST.h[6], () => { sky('night'); amb(.2, .2, .1); S.hud = 1; $('rad').style.display = $('mb').style.display = 'block'; rain.visible = true; spawnAt(PL.fact[0] + (i - 1.5) * 2, PL.fact[1] + 9, 0); S.runOK = 0; });
  await sg('c6a'); await sync('c6a'); S.runOK = 1;
  await flash('Nhấn SHIFT để chạy', 2300); await flash('TÂN ĐANG SĂN CẢ NHÓM!', 2300); await flash('NHỚ KỸ,\nNÓ ĐI chậm hơn bạn, nhưng CHẠY nhanh hơn bạn.\nNÓ ĐI CHẬM HƠN BẠN, nhưng CHẠY NHANH HƠN BẠN.', 5500);
  await sync('c6go');
  const PARTS = [{ k: 'p0', n: 'kim la bàn', p: PL.tower, t: 'needle' }, { k: 'p1', n: 'mặt kính', p: PL.well, t: 'glass' }, { k: 'p2', n: 'vỏ la bàn', p: [12, -5], t: 'case' }, { k: 'p3', n: 'lõi la bàn', p: [PL.cabin[0] + 3, PL.cabin[1] - 2], t: 'core' }];
  let held = [];
  const tk = () => task(delivCount() >= 4 ? 'Cả nhóm: lắp la bàn' : `Tìm 4 bộ phận la bàn: Tháp canh · Giếng cũ · Khu trại cũ · Nhà gỗ đầu tiên (nhặt ${claimedCount('p')}/4 · đã giao ${delivCount()}/4) — nhặt xong mang về nhà máy · [M] Bản đồ`);
  MP.onClaim = (key, by) => { if (key[0] !== 'p') return; const n = +key[1]; sys(`${by} nhặt được ${PARTS[n].n}.`); if (by === MP.name) { held.push(key); D([['', `Bạn nhặt được ${PARTS[n].n}.`]].concat(ST['c6p' + (n + 1)])); } tk(); };
  MP.onRelease = key => { sys(`Bộ phận bị rơi lại chỗ cũ!`); tk(); }; MP.onDeliver = key => { sys('Một bộ phận đã được giao về nhà máy.'); tk(); };
  PARTS.forEach(p => mpItem(p.k, p.p[0], p.p[1], p.t, 0, 2.5, true));
  hooks.push(() => { if (held.length && !S.frz && near(PL.fact, 10)) held.splice(0).forEach(k => send({ t: 'deliver', key: k })); return delivCount() >= 4; });
  let cd = 0; hooks.push(dt => { cd -= dt; if (near(PL.car, 6) && cd <= 0) { cd = 8; flash('Xe hỏng...', 1500); } return delivCount() >= 4; });
  MP.onMyCatch = () => { held.splice(0).forEach(k => send({ t: 'release', key: k })); };
  MP.respawn = () => { spawnAt(PL.fact[0] + (i - 1.5) * 2, PL.fact[1] + 9, 0); };
  { const a = Math.random() * 6.28; T.x = PL.fact[0] + Math.sin(a) * 80; T.z = PL.fact[1] + Math.cos(a) * 80; }
  mon.position.x = T.x; mon.position.z = T.z; mon.visible = true; MP.monT = { x: T.x, z: T.z }; MP.hold = 0; MP.monMode = 'hunt'; MP.dngR = 45; MP.catchOn = true;
  S.frz = 0; tk();
  await waitF(() => delivCount() >= 4); MP.hold = 14; S.frz = 1; task(''); await waitF(() => !S.dlg); await sync('assembled'); await sg('c6z'); await sync('c6z');
  S.cmp = PL.cabin; $('cmp').style.display = 'block'; S.frz = 0; task('Cả nhóm đi theo kim la bàn đến căn nhà gỗ'); MP.hold = 0; MP.onClaim = MP.onRelease = MP.onDeliver = null;
  await waitF(() => { if (near(PL.cabin, 10) && !evHas('white')) ev('white', {}); return evHas('white'); });
  MP.catchOn = false; MP.monMode = 'off'; mon.visible = false; S.frz = 1; S.dng = 0; task(''); await fade('#fff', 1, 2500); await sync('white');
}

/* ---- chapter 7 + epilogue */
async function mCh7() { MP.stage = 'c7';
  const i = myIdx(); S.hud = 0; S.runOK = 0; S.cmp = 0; rain.visible = false; hideHud(); $('red').style.opacity = 0; $('red2').style.opacity = 0;
  await fade('#000', 1, 10); $('ttl').textContent = 'ONE OF YOU MUST REMAIN'; $('ttl').style.color = '#c22'; $('ttl').style.opacity = 1; await sleep(3500); $('ttl').style.opacity = 0; await sleep(900);
  sky('night'); tp(0, 207, 0); MP.freezeNet = true; bots.forEach((b, j) => { b.visible = true; b.position.set([-3, 3, 0][j], 0, [206, 206, 210][j]); b.rotation.y = Math.PI; });
  tan.position.set(0, 0, 198); tan.visible = true; face(tan, 0, 207); S.frz = 1; amb(.15, 0, 0); await sync('c7a'); await fade('#000', 0, 2500);
  await sg('c7'); await sync('c7b'); await chap(ST.h.f, () => { }); await sg('cf'); await sync('cf');
  await fade('#000', 1, 2000); roar(); await sleep(1500); $('ttl').style.color = '#ddd'; $('ttl').textContent = ST.h.e; $('ttl').style.opacity = 1; await sleep(3200); $('ttl').style.opacity = 0; await sleep(800);
  await pg('ce', [2, 3, 4]); await sync('ce'); await fade('#000', 1, 1500); $('ttl').textContent = 'END — OR NOT?'; $('ttl').style.opacity = 1;
  await sleep(5000); const b = el('button', { style: 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);z-index:60;font:20px "Courier New";padding:10px 22px;background:#000;color:#fff;border:2px solid #fff;cursor:pointer', on: { onclick: () => location.reload() } }, 'CHƠI LẠI (về sảnh)'); document.body.append(b);
}

/* ------------------------------------------------------------------ boot */
$('go').onclick = () => {
  $('go').disabled = true;
  try { aud(); amb(.1, 0, 0); loadWega(); loadSfx(); loadJS('intro', JSH.intro); loadJS('caught', JSH.caught); } catch (e) { console.warn(e); }
  startConnect();
};
})();
