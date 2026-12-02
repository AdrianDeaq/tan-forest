const socket = io();
const $ = i => document.getElementById(i);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = Math.random;

// ---------- Multiplayer State
const MP = {
  myId: null,
  myName: '',
  roomId: null,
  isHost: false,
  members: [],     // 4 players in room
  peers: new Map(), // id -> { mesh, label, x, z, yaw, name, charKey, inTent }
  gs: null,        // shared gameState from server
  pendingInviteRoom: null,
  chatOpen: false
};

const NAME = { md: 'Đức', da: 'Duy Anh', gn: 'Gia Nam', ch: 'Chấn Hưng', nt: 'Tân' };
const K = ['md', 'da', 'gn', 'ch'];
let ME = 'md';
let OT = ['da', 'gn', 'ch'];

const S = { frz: 1, dlg: 0, fol: 0, runOK: 0, drv: 0, hud: 0, redF: 0, dng: 0, tent: 0 };
const P = { x: 0, z: 0, yaw: 0, pit: 0, run: 0 };
const hooks = [], keys = {};

// ---------- Lobby & Invite UI Logic
socket.on('connect', () => { MP.myId = socket.id; });

$('mp-name-btn').onclick = () => {
  const val = $('mp-name-in').value.trim();
  socket.emit('player:register', val, (res) => {
    if (!res.ok) {
      $('mp-name-err').textContent = res.err;
      return;
    }
    MP.myName = res.name;
    $('mp-my-name').textContent = res.name;
    $('mp-step-name').style.display = 'none';
    $('mp-step-menu').style.display = 'block';
  });
};
$('mp-name-in').addEventListener('keydown', e => { if (e.key === 'Enter') $('mp-name-btn').click(); });

$('mp-btn-create').onclick = () => {
  socket.emit('room:create', (res) => {
    if (res.ok) {
      $('mp-step-menu').style.display = 'none';
      $('mp-step-room').style.display = 'block';
    }
  });
};

$('mp-btn-refresh').onclick = () => socket.emit('lobby:refresh');

$('mp-btn-leave').onclick = () => {
  socket.emit('room:leave');
  MP.roomId = null;
  $('mp-step-room').style.display = 'none';
  $('mp-step-menu').style.display = 'block';
  $('mp-countdown').textContent = '';
};

socket.on('lobby:update', ({ rooms, players }) => {
  $('mp-online-cnt').textContent = `Online: ${players.length}`;

  // Render available created lobbies (< 4 players)
  const rl = $('mp-room-list');
  rl.innerHTML = '';
  if (!rooms.length) {
    rl.innerHTML = '<div style="color:#777;padding:12px">Chưa có phòng nào. Hãy bấm Tạo Phòng!</div>';
  } else {
    rooms.forEach(r => {
      const row = document.createElement('div');
      row.className = 'mp-row';
      row.innerHTML = `<span>Phòng của <strong>${r.hostName}</strong></span><span class="mp-badge">${r.count} / 4</span>`;
      const btn = document.createElement('button');
      btn.textContent = 'Vào phòng';
      btn.style.margin = '0';
      btn.onclick = () => {
        socket.emit('room:join', r.id, (res) => {
          if (res?.ok) {
            $('mp-step-menu').style.display = 'none';
            $('mp-step-room').style.display = 'block';
          } else if (res?.err) alert(res.err);
        });
      };
      row.appendChild(btn);
      rl.appendChild(row);
    });
  }

  // Render server player list with Invite button inside created lobby
  const sp = $('mp-server-players');
  sp.innerHTML = '';
  players.forEach(pl => {
    if (pl.id === MP.myId) return;
    const row = document.createElement('div');
    row.className = 'mp-row';
    row.innerHTML = `<span>${pl.name} ${pl.inRoom ? '<em style="color:#888">(Đang trong phòng)</em>' : ''}</span>`;
    if (!pl.inRoom) {
      const inv = document.createElement('button');
      inv.textContent = 'Mời';
      inv.style.cssText = 'margin:0;padding:2px 10px;font-size:13px';
      inv.onclick = () => {
        socket.emit('room:invite', pl.id);
        inv.textContent = 'Đã mời';
        inv.disabled = true;
      };
      row.appendChild(inv);
    }
    sp.appendChild(row);
  });
});

socket.on('room:update', (room) => {
  MP.roomId = room.id;
  MP.isHost = room.hostId === MP.myId;
  MP.members = room.members;
  $('mp-room-title').textContent = `PHÒNG CỦA ${room.hostName.toUpperCase()}`;
  $('mp-room-count').textContent = `${room.members.length} / 4 Người chơi`;

  const ml = $('mp-room-members');
  ml.innerHTML = '';
  room.members.forEach((m, i) => {
    const d = document.createElement('div');
    d.className = 'mp-row';
    d.innerHTML = `<span>#${i + 1} <strong>${m.name}</strong> ${m.id === room.hostId ? '👑 (Chủ phòng)' : ''}</span>`;
    ml.appendChild(d);
  });
});

socket.on('room:countdown', (sec) => {
  $('mp-countdown').textContent = sec ? `Đủ 4 người! Trò chơi bắt đầu sau ${sec}s...` : '';
});

// Top-right invite pop-up notification
socket.on('room:invited', ({ roomId, hostName }) => {
  MP.pendingInviteRoom = roomId;
  $('mp-inv-txt').textContent = `📩 ${hostName} mời bạn vào phòng chơi!`;
  $('mp-invite').style.display = 'block';
});

$('mp-inv-yes').onclick = () => {
  $('mp-invite').style.display = 'none';
  if (!MP.pendingInviteRoom) return;
  socket.emit('room:join', MP.pendingInviteRoom, (res) => {
    if (res?.ok) {
      $('mp-step-name').style.display = 'none';
      $('mp-step-menu').style.display = 'none';
      $('mp-step-room').style.display = 'block';
    } else if (res?.err) alert(res.err);
  });
};
$('mp-inv-no').onclick = () => {
  $('mp-invite').style.display = 'none';
  MP.pendingInviteRoom = null;
};

// ---------- Bottom-Left In-Game Chat Mechanism (Press Enter to toggle/send)
function addChatLine(sender, text, sys = false) {
  const log = $('mp-chat-log');
  const div = document.createElement('div');
  if (sys) {
    div.style.color = '#ffd35a';
    div.textContent = `* ${text}`;
  } else {
    div.innerHTML = `<strong style="color:#6f6">${sender}:</strong> <span></span>`;
    div.querySelector('span').textContent = text;
  }
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

socket.on('game:chat', ({ name, text }) => addChatLine(name, text));

function toggleChatInput() {
  if ($('mp-chat').style.display !== 'flex') return;
  const inp = $('mp-chat-in');
  if (!MP.chatOpen) {
    MP.chatOpen = true;
    if (document.pointerLockElement === cv) document.exitPointerLock();
    inp.style.display = 'block';
    inp.focus();
  } else {
    const txt = inp.value.trim();
    if (txt) socket.emit('game:chat', txt);
    inp.value = '';
    inp.style.display = 'none';
    MP.chatOpen = false;
  }
}

// ---------- Audio Engine
let AC, mg, nb, G = [], cri = 0, radioOn = 0;
function aud() {
  if (AC) return;
  AC = new AudioContext();
  mg = AC.createGain();
  mg.gain.value = 0.8;
  mg.connect(AC.destination);
  nb = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
  const d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  [['lowpass', 400], ['highpass', 3500], ['bandpass', 900]].forEach(([t, f], i) => {
    const s = AC.createBufferSource();
    s.buffer = nb; s.loop = true;
    const fl = AC.createBiquadFilter(); fl.type = t; fl.frequency.value = f;
    const g = AC.createGain(); g.gain.value = 0;
    s.connect(fl); fl.connect(g); g.connect(mg); s.start();
    G[i] = g;
  });
}
const amb = (w, r, v) => {
  if (G[0]) G[0].gain.value = w;
  if (G[1]) G[1].gain.value = r;
  if (G[2]) G[2].gain.value = v;
};
function tone(f, t, ty = 'sine', v = 0.3, f2) {
  if (!AC) return;
  const n = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = ty; o.frequency.setValueAtTime(f, n);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, n + t);
  g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(0.001, n + t);
  o.connect(g); g.connect(mg); o.start(); o.stop(n + t);
}
function burst(t, v = 0.3, f = 1000) {
  if (!AC) return;
  const n = AC.currentTime, s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = nb; fl.type = 'bandpass'; fl.frequency.value = f;
  g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(0.001, n + t);
  s.connect(fl); fl.connect(g); g.connect(mg); s.start(); s.stop(n + t);
}
const roar = () => { tone(220, 1.6, 'sawtooth', 0.5, 50); tone(95, 1.8, 'square', 0.3, 40); burst(1.5, 0.7, 300); };
const beat = v => { tone(60, 0.18, 'sine', v, 40); setTimeout(() => tone(55, 0.18, 'sine', v * 0.7, 38), 170); };
setInterval(() => {
  if (radioOn) { burst(0.15 + R() * 0.3, 0.12, 600 + R() * 1800); if (R() < 0.3) tone(400 + R() * 500, 0.1, 'square', 0.05); }
  if (cri && R() < 0.5) tone(4300 + R() * 300, 0.04, 'sine', 0.035);
}, 250);

// ---------- Three.js PS1 Renderer & World Setup
THREE.ShaderChunk.project_vertex += '\n#ifndef NOSNAP\ngl_Position.xy=floor(gl_Position.xy/gl_Position.w*110.+.5)/110.*gl_Position.w;\n#endif\n';
const cv = $('c'), rd = new THREE.WebGLRenderer({ canvas: cv, antialias: false }), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1, 0.25, 380);
cam.rotation.order = 'YXZ'; sc.add(cam); rd.setPixelRatio(1);
const amL = new THREE.AmbientLight(0xffffff, 0.6), sun = new THREE.DirectionalLight(0xffffff, 0.5);
sun.position.set(0.5, 1, 0.3); sc.add(amL, sun);

const RT = new THREE.WebGLRenderTarget(320, 240, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
const pS = new THREE.Scene(), pC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pm = new THREE.ShaderMaterial({
  uniforms: { t: { value: RT.texture }, ab: { value: 0 } },
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  depthTest: false,
  fragmentShader: `uniform sampler2D t;uniform float ab;varying vec2 v;
  void main(){vec2 u=v*2.-1.;u*=1.+dot(u,u)*.04;vec2 q=u*.5+.5;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
  vec2 o=vec2(ab,0.);vec3 c=vec3(texture2D(t,q+o).r,texture2D(t,q).g,texture2D(t,q-o).b);
  float d=fract(dot(floor(gl_FragCoord.xy),vec2(.7548776,.5698403)))-.5;c=floor(c*31.+.5+d)/31.;
  c*=.84+.16*step(.5,fract(gl_FragCoord.y*.5));c*=1.-.28*dot(u,u);c*=1.3;gl_FragColor=vec4(c,1.);}`
});
const pq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pm); pq.frustumCulled = false; pS.add(pq);
function rs() { const a = innerWidth / innerHeight; rd.setSize(innerWidth, innerHeight, false); RT.setSize(Math.round(240 * a), 240); cam.aspect = a; cam.updateProjectionMatrix(); }
addEventListener('resize', rs); rs();

const SKY = { day: [0x9bb59a, 0.012, 0.95, 0xfff2d0, 0.55], eve: [0x7a4b36, 0.016, 0.6, 0xff9050, 0.5], night: [0x03050a, 0.028, 0.32, 0x7a9cff, 0.6], fog: [0x606a68, 0.07, 0.5, 0xaaaaaa, 0.2] };
const cur = { c: new THREE.Color(), f: 0.01, a: 0.9, sc: new THREE.Color(), si: 0.5, am: new THREE.Color() };
const tgt = { c: new THREE.Color(), f: 0.01, a: 0.9, sc: new THREE.Color(), si: 0.5, am: new THREE.Color() };
let skRate = 1e9; sc.background = cur.c; sc.fog = new THREE.FogExp2(0, 0.01);
function updSky(dt) {
  const t = Math.min(1, dt * skRate);
  cur.c.lerp(tgt.c, t); cur.f += (tgt.f - cur.f) * t; cur.a += (tgt.a - cur.a) * t;
  cur.sc.lerp(tgt.sc, t); cur.si += (tgt.si - cur.si) * t; cur.am.lerp(tgt.am, t);
  sc.fog.color.copy(cur.c); sc.fog.density = cur.f; amL.intensity = cur.a; amL.color.copy(cur.am); sun.color.copy(cur.sc); sun.intensity = cur.si;
}
function sky(k, s = 0) {
  const [c, f, a, s2, si] = SKY[k];
  tgt.c.set(c); tgt.f = f; tgt.a = a; tgt.sc.set(s2); tgt.si = si; tgt.am.set(k === 'night' ? 0x40507a : 0xffffff);
  skRate = s ? 3 / s : 1e9; if (!s) updSky(1);
}

const M = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true }), BX = new THREE.BoxGeometry(1, 1, 1);
function box(x, y, z, w, h, d, c, p = sc) { const m = new THREE.Mesh(BX, typeof c === 'number' ? M(c) : c); m.scale.set(w, h, d); m.position.set(x, y, z); p.add(m); return m; }
const tex = u => { const t = new THREE.TextureLoader().load(u); t.magFilter = t.minFilter = THREE.NearestFilter; return t; };
const ct = (w, h, f, rx, ry) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; };
const nz = (x, w, h, b, v) => { for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) { const k = (R() - 0.5) * v; x.fillStyle = `rgb(${b[0] + k | 0},${b[1] + k | 0},${b[2] + k | 0})`; x.fillRect(i, j, 1, 1); } };

const PL = { camp: [0, 0], cabin: [105, -170], fact: [-90, -130], tower: [85, 60], well: [-60, 75], car: [16, 18], clear: [0, 200] };
const gT = ct(64, 64, (x, w, h) => nz(x, w, h, [38, 70, 34], 36), 220, 220);
const wT = ct(64, 64, (x, w, h) => nz(x, w, h, [34, 76, 120], 22), 60, 2);
const pT = ct(32, 32, (x, w, h) => nz(x, w, h, [110, 74, 38], 24), 3, 1);
const cT = ct(32, 32, (x, w, h) => nz(x, w, h, [120, 120, 116], 40), 4, 1);
const dT = ct(32, 32, (x, w, h) => nz(x, w, h, [60, 46, 30], 26), 4, 4);
const LM = t => new THREE.MeshLambertMaterial({ map: t, flatShading: true });
const LG = t => { const m = LM(t); m.defines = { NOSNAP: '' }; return m; };

box(0, -0.05, 0, 1600, 0.1, 1600, LG(gT));
box(-187, 0.03, -14, 426, 0.06, 9, LG(wT));
const WL = [[-400, -18.5, 26, -9.5]];

// Deterministic forest seeded so all 4 players have the exact same trees
let seed = 1337;
const sR = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const TR = [];
const trunkM = M(0x5a422c), leafM = M(0x284d1e);
for (let i = 0; i < 1400; i++) {
  const x = (sR() - 0.5) * 480, z = (sR() - 0.5) * 480;
  if (Object.values(PL).some(p => Math.hypot(p[0] - x, p[1] - z) < 18)) continue;
  if (z > -22 && z < -6 && x < 32) continue;
  TR.push([x, z]);
  box(x, 3, z, 0.6, 6, 0.6, trunkM);
  const cr = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6, 6), leafM);
  cr.position.set(x, 7, z);
  sc.add(cr);
}

// Buildings: Cabin & Factory
function bld(x, z, w, d, tx, rc) {
  const h = 3.2, t = 0.3, wm = LM(tx);
  [[0, -d / 2, w, t], [-w / 2, 0, t, d], [w / 2, 0, t, d], [-w / 4 - 1, d / 2, w / 2 - 2, t], [w / 4 + 1, d / 2, w / 2 - 2, t]].forEach(([a, b, ww, dd]) => {
    box(x + a, h / 2, z + b, ww, h, dd, wm);
    WL.push([x + a - ww / 2, z + b - dd / 2, x + a + ww / 2, z + b + dd / 2]);
  });
  box(x, 0.05, z, w, 0.1, d, LM(pT));
  const r = new THREE.Mesh(new THREE.ConeGeometry(0.7071, 1, 4).rotateY(Math.PI / 4), M(rc));
  r.scale.set(w + 1, 2.4, d + 1); r.position.set(x, h + 1.2, z); sc.add(r);
}
bld(...PL.cabin, 12, 10, pT, 0x3a2a1a);
bld(...PL.fact, 16, 12, cT, 0x555560);

// ---------- ONE BIG SHARED CAMP TENT FOR ALL 4 PLAYERS (Chapter 2)
const BIG_TENT = { x: 0, z: -7, radius: 5.5 };
{
  const g = new THREE.Group();
  g.position.set(BIG_TENT.x, 0, BIG_TENT.z);
  sc.add(g);
  const tentMat = new THREE.MeshLambertMaterial({ color: 0xc9742a, side: THREE.DoubleSide });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 4.2, 4).rotateY(Math.PI / 4), tentMat);
  roof.position.y = 2.1;
  g.add(roof);
  // Tent floor & 4 sleeping bags inside
  box(0, 0.04, 0, 7.6, 0.08, 7.6, 0x2b3a2e, g);
  [[-2, -1.5, 0x2f5a8a], [2, -1.5, 0x8a3030], [-2, 1.5, 0x3a6a3a], [2, 1.5, 0x6a4a8a]].forEach(([bx, bz, col]) => {
    box(bx, 0.1, bz, 1.1, 0.12, 2.2, col, g);
  });
  const tLight = new THREE.PointLight(0xffb866, 1.6, 18);
  tLight.position.set(0, 2.8, 0);
  g.add(tLight);
}
// Campfire outside the big tent
const fl = new THREE.PointLight(0xff8830, 1.3, 20);
fl.position.set(0, 1.5, 1.5); sc.add(fl);
box(0, 0.3, 1.5, 0.7, 0.6, 0.7, new THREE.MeshBasicMaterial({ color: 0xff7722 }));

// ---------- Character Builder
function human(k, col) {
  const g = new THREE.Group(), top = M(col), pn = M(0x1a1a22), sk = M(0xd9a982);
  box(0, 1.2, 0, 0.45, 0.65, 0.25, top, g);
  const L = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * 0.12, 0.9, 0); box(0, -0.4, 0, 0.16, 0.8, 0.16, pn, l); g.add(l); return l; });
  const A = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * 0.3, 1.45, 0); box(0, -0.3, 0, 0.13, 0.6, 0.13, top, a); g.add(a); return a; });
  const hd = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.28), [sk, sk, sk, sk, new THREE.MeshLambertMaterial({ map: tex(IMG.f[k] || IMG.f.md) }), sk]);
  hd.position.set(0, 1.72, 0); g.add(hd);
  g.userData = { L, A, ph: 0, px: 0, pz: 0 };
  sc.add(g);
  return g;
}

const mon = human('nt', 0x3a0808);
mon.scale.setScalar(1.45);
mon.visible = false;

// ---------- Helpers & Dialogue
const tsk = t => { const e = $('task'); e.style.display = t ? 'block' : 'none'; if (t) e.textContent = t; };
const fade = (c, o, ms = 800) => { const f = $('fade'); f.style.background = c; f.style.transition = `opacity ${ms}ms`; f.style.opacity = o; return sleep(ms); };
let adv = null;
function typer(el, t) {
  return new Promise(res => {
    let i = 0, fin = 0;
    const iv = setInterval(() => {
      i++; el.textContent = t.slice(0, i);
      if (i >= t.length) { fin = 1; clearInterval(iv); }
    }, 38);
    adv = () => { if (!fin) i = t.length - 1; else { clearInterval(iv); adv = null; res(); } };
  });
}
async function say(k, t, customName) {
  S.dlg = 1;
  const d = $('dlg'), pt = $('pt'), im = IMG[k];
  d.style.display = 'block';
  $('spk').style.display = (k || customName) ? 'block' : 'none';
  $('spk').textContent = customName || NAME[k] || '';
  pt.style.display = im ? 'block' : 'none';
  if (im) pt.src = im[0];
  await typer($('tx'), t);
  d.style.display = 'none';
  S.dlg = 0;
}
const D = async a => { for (const [k, t, cn] of a) await say(k, t, cn); };

addEventListener('mousedown', () => adv && adv());
addEventListener('keydown', e => {
  if (e.code === 'Enter') {
    if (adv) { adv(); return; }
    toggleChatInput();
    return;
  }
  if (MP.chatOpen) return;
  keys[e.code] = 1;
  if (e.code === 'Space' && adv) adv();
  if (e.code === 'KeyM' && S.hud) {
    const m = $('mp');
    m.style.display = m.style.display === 'block' ? 'none' : 'block';
  }
});
addEventListener('keyup', e => { keys[e.code] = 0; });
cv.onclick = () => { if (!S.dlg && !MP.chatOpen && document.pointerLockElement !== cv) cv.requestPointerLock(); };
addEventListener('mousemove', e => {
  if (document.pointerLockElement === cv && !MP.chatOpen) {
    P.yaw -= e.movementX * 0.0022;
    P.pit = Math.max(-1.2, Math.min(1.2, P.pit - e.movementY * 0.0022));
  }
});

// ---------- Collectible World Items (Chapter 3 Wood, Phone, Chapter 6 Cores)
const woodNodes = [];
const ch6Nodes = [];
let phoneObj = null;

function createPickup(x, z, color, height = 0.5) {
  const g = new THREE.Group();
  box(0, height / 2, 0, 0.7, height, 0.7, color, g);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 8, 6, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.25 })
  );
  beam.position.y = 4;
  g.add(beam);
  g.position.set(x, 0, z);
  sc.add(g);
  return g;
}

// ---------- Game Start & Synchronized Chapter Flow
socket.on('game:start', async ({ members, gameState }) => {
  MP.members = members;
  MP.gs = gameState;

  $('mp-lobby').style.display = 'none';
  $('mp-chat').style.display = 'flex';
  aud();

  // Setup local player and 3 remote peers
  const meData = members.find(m => m.id === MP.myId);
  ME = meData.charKey;
  OT = K.filter(k => k !== ME);

  const colors = [0x8a2a2a, 0x2a6a3a, 0x2a3a8a, 0x8a6a2a];
  members.forEach((m, idx) => {
    if (m.id === MP.myId) {
      P.x = (idx - 1.5) * 2.5;
      P.z = 5;
    } else {
      const mesh = human(m.charKey, colors[idx]);
      mesh.position.set((idx - 1.5) * 2.5, 0, 5);
      const tag = document.createElement('div');
      tag.className = 'mp-tag';
      tag.textContent = m.name;
      $('mp-tags').appendChild(tag);
      MP.peers.set(m.id, { mesh, tag, x: mesh.position.x, z: 5, yaw: 0, name: m.name, charKey: m.charKey, inTent: false });
    }
  });

  addChatLine('', 'Trò chơi bắt đầu! Nhấn Enter để mở khung chat.', true);
  runMultiplayerStory();
});

socket.on('game:moved', ({ id, x, z, yaw, inTent }) => {
  const peer = MP.peers.get(id);
  if (peer) {
    peer.x = x; peer.z = z; peer.yaw = yaw; peer.inTent = inTent;
  }
});

socket.on('game:player_left', ({ id, name }) => {
  addChatLine('', `${name} đã rời khỏi trận đấu.`, true);
  const peer = MP.peers.get(id);
  if (peer) {
    sc.remove(peer.mesh);
    peer.tag.remove();
    MP.peers.delete(id);
  }
});

// Handle synchronized server events across all 4 clients
const eventWaiters = [];
function waitEvent(type, pred = () => true) {
  return new Promise(res => eventWaiters.push({ type, pred, res }));
}

socket.on('game:event', (ev) => {
  if (ev.type === 'wood:collected') {
    const w = woodNodes[ev.index];
    if (w && !w.userData.dead) {
      w.userData.dead = true;
      sc.remove(w);
      tone(900, 0.2, 'triangle', 0.3, 1400);
    }
    addChatLine('', `${ev.by} đã nhặt gỗ! (${ev.total}/${woodNodes.length})`, true);
    tsk(`Thu thập củi cho lửa trại: ${ev.total}/${woodNodes.length}`);
  } else if (ev.type === 'phone:picked') {
    if (phoneObj && !phoneObj.userData.dead) {
      phoneObj.userData.dead = true;
      sc.remove(phoneObj);
    }
    addChatLine('', `${ev.by} đã nhấc máy điện thoại bàn!`, true);
  } else if (ev.type === 'ch6:collected') {
    const c = ch6Nodes[ev.index];
    if (c && !c.userData.dead) {
      c.userData.dead = true;
      sc.remove(c);
      tone(1100, 0.2, 'triangle', 0.3, 1600);
    }
    addChatLine('', `${ev.by} đã thu thập lõi năng lượng! (${ev.total}/${ch6Nodes.length})`, true);
    tsk(`Thu thập thiết bị thoát hiểm: ${ev.total}/${ch6Nodes.length}`);
  }

  for (let i = eventWaiters.length - 1; i >= 0; i--) {
    if (eventWaiters[i].type === ev.type && eventWaiters[i].pred(ev)) {
      const fn = eventWaiters[i].res;
      eventWaiters.splice(i, 1);
      fn(ev);
    }
  }
});

async function runMultiplayerStory() {
  // CHAPTER 1: Arrival at Camp
  sky('eve'); amb(0.12, 0, 0.08);
  await fade('#000', 0, 1200);
  S.frz = 0; S.hud = 1;
  $('rad').style.display = $('mb').style.display = 'block';
  await D([
    ['md', 'Chúng ta dựng một chiếc lều lớn ở đây cho cả 4 người nhé.'],
    ['da', 'Trời sắp tối rồi, chuẩn bị nghỉ ngơi thôi.']
  ]);

  // CHAPTER 2: Random Player Goes Outside, Others Stay in the 1 Big Camp Tent
  sky('night', 4); amb(0.2, 0, 0.12); cri = 1;
  const gs = MP.gs;
  const amIScout = gs.scoutId === MP.myId;

  // Changed dialogue specifically reflecting the random selection to go outside and check
  await D([
    ['gn', 'Có tiếng động lạ ngoài bìa rừng... Ai sẽ ra ngoài kiểm tra đây?'],
    ['ch', `Bốc thăm ngẫu nhiên rồi: ${gs.scoutName} sẽ ra ngoài kiểm tra xung quanh!`],
    [gs.scoutChar, 'Được rồi, để tôi cầm đèn ra xem có chuyện gì. Ba người cứ ở yên trong lều lớn nhé!', gs.scoutName]
  ]);

  if (amIScout) {
    // Scout's objective: Check the perimeter marker and return to the big tent
    tsk('Bạn được chọn ngẫu nhiên! Hãy ra ngoài kiểm tra bìa rừng (gần Giếng cũ)');
    const checkSpot = createPickup(PL.well[0], PL.well[1], 0xffd35a, 0.2);
    await new Promise(res => hooks.push(() => Math.hypot(P.x - PL.well[0], P.z - PL.well[1]) < 4 && (res(), 1)));
    sc.remove(checkSpot);
    mon.visible = true;
    mon.position.set(PL.well[0] - 14, 0, PL.well[1] - 10);
    roar();
    S.dng = 0.7;
    await say(ME, 'Cái bóng gì thế kia?! Phải chạy về lều lớn với mọi người ngay!', MP.myName);
    tsk('Chạy nhanh về chiếc lều lớn và vào bên trong!');
    await new Promise(res => hooks.push(() => Math.hypot(P.x - BIG_TENT.x, P.z - BIG_TENT.z) < BIG_TENT.radius && (res(), 1)));
    mon.visible = false;
    S.dng = 0;
    socket.emit('game:event', { type: 'ch2:scout_returned' });
  } else {
    // Other 3 players' objective: Stay inside the 1 big camp tent through the night until scout returns
    tsk(`Ở yên bên trong chiếc lều lớn qua đêm và chờ ${gs.scoutName} quay lại!`);
    hooks.push(() => {
      // Gently keep non-scouts inside the big tent radius during the night watch
      const d = Math.hypot(P.x - BIG_TENT.x, P.z - BIG_TENT.z);
      if (d > BIG_TENT.radius - 0.8) {
        const a = Math.atan2(P.z - BIG_TENT.z, P.x - BIG_TENT.x);
        P.x = BIG_TENT.x + Math.cos(a) * (BIG_TENT.radius - 0.8);
        P.z = BIG_TENT.z + Math.sin(a) * (BIG_TENT.radius - 0.8);
      }
      return gs.chapter >= 3;
    });
    await waitEvent('ch2:scout_returned');
    await say(gs.scoutChar, 'Mọi người ơi! Có thứ gì đó ngoài rừng, đóng chặt cửa lều lại!', gs.scoutName);
  }

  // CHAPTER 3: Shared Wood Collection + Single-User Telephone Trigger
  gs.chapter = 3;
  sky('day', 4); cri = 0; amb(0.1, 0, 0.08);
  await say('md', 'Trời sáng rồi. Cả nhóm tỏa ra nhặt đủ 8 bó củi, sau đó vào Nhà gỗ cũ gọi điện cầu cứu!');

  const woodCoords = [
    [22, -15], [-25, 20], [35, 30], [-40, -35],
    [55, -25], [-18, 52], [45, -65], [-55, 15]
  ];
  woodCoords.forEach(([wx, wz], idx) => {
    const w = createPickup(wx, wz, 0x8b5a2b, 0.45);
    woodNodes.push(w);
    hooks.push(() => {
      if (w.userData.dead) return true;
      if (Math.hypot(P.x - wx, P.z - wz) < 2.6) {
        socket.emit('game:event', { type: 'wood:collect', index: idx });
      }
      return false;
    });
  });

  tsk(`Thu thập củi cho lửa trại: 0/${woodNodes.length}`);
  await waitEvent('wood:collected', ev => ev.total >= woodNodes.length);

  // Telephone part: only 1 player needs to pick it up, triggers for all 4 players
  tsk('Đến Nhà gỗ cũ (Đông Bắc) — chỉ cần 1 người nhấc điện thoại!');
  phoneObj = createPickup(PL.cabin[0], PL.cabin[1] - 2, 0x222222, 0.7);
  hooks.push(() => {
    if (phoneObj.userData.dead) return true;
    if (Math.hypot(P.x - PL.cabin[0], P.z - (PL.cabin[1] - 2)) < 2.8) {
      socket.emit('game:event', { type: 'phone:pickup' });
    }
    return false;
  });

  const phoneEv = await waitEvent('phone:picked');
  radioOn = 1;
  await D([
    [null, `[${phoneEv.by} đã nhấc ống nghe điện thoại cho cả nhóm]`],
    ['nt', '...Tín hiệu... rừng Tân... đừng vào trạm nghiên cứu...'],
    ['ch', 'Đầu dây bên kia bị nhiễu rồi! Chúng ta phải tới Trạm nghiên cứu!']
  ]);
  radioOn = 0;

  // CHAPTER 6: Shared Item Collection (Disappears for all once picked up) & Escape
  gs.chapter = 6;
  sky('fog', 3); S.runOK = 1;
  await say('da', 'Sương mù dày đặc quá! Thu thập đủ 6 lõi năng lượng quanh Trạm nghiên cứu để mở cổng thoát!');

  const coreCoords = [
    [PL.fact[0] - 12, PL.fact[1] + 8],
    [PL.fact[0] + 14, PL.fact[1] - 6],
    [PL.fact[0] - 5, PL.fact[1] - 15],
    [PL.fact[0] + 18, PL.fact[1] + 16],
    [PL.fact[0] - 22, PL.fact[1] - 10],
    [PL.fact[0] + 4, PL.fact[1] + 22]
  ];
  coreCoords.forEach(([cx, cz], idx) => {
    const c = createPickup(cx, cz, 0x66ccff, 0.55);
    ch6Nodes.push(c);
    hooks.push(() => {
      if (c.userData.dead) return true;
      if (Math.hypot(P.x - cx, P.z - cz) < 2.6) {
        socket.emit('game:event', { type: 'ch6:collect', index: idx });
      }
      return false;
    });
  });

  tsk(`Thu thập thiết bị thoát hiểm: 0/${ch6Nodes.length}`);
  await waitEvent('ch6:collected', ev => ev.total >= ch6Nodes.length);

  tsk('');
  await say('md', 'Đã thu thập đủ toàn bộ lõi năng lượng! Cả 4 người đã thoát khỏi rừng Tân!');
  await fade('#000', 1, 1500);
  $('ttl').textContent = 'HOÀN THÀNH - CẢ 4 NGƯỜI ĐÃ SỐNG SÓT';
  $('ttl').style.opacity = 1;
}

// ---------- Main Render & Network Sync Loop
let last = performance.now(), netT = 0;
function col() {
  TR.forEach(([x, z]) => {
    const dx = P.x - x, dz = P.z - z;
    if (dx * dx + dz * dz < 1.2) {
      const d = Math.hypot(dx, dz) || 0.01;
      P.x = x + dx / d * 1.1; P.z = z + dz / d * 1.1;
    }
  });
  WL.forEach(([a, b, c, d]) => {
    a -= 0.4; b -= 0.4; c += 0.4; d += 0.4;
    if (P.x > a && P.x < c && P.z > b && P.z < d) {
      const m = [P.x - a, c - P.x, P.z - b, d - P.z], i = m.indexOf(Math.min(...m));
      if (i === 0) P.x = a; else if (i === 1) P.x = c; else if (i === 2) P.z = b; else P.z = d;
    }
  });
}

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (!S.frz && !S.dlg && !MP.chatOpen) {
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (keys.ArrowLeft) P.yaw += dt * 2;
    if (keys.ArrowRight) P.yaw -= dt * 2;
    P.run = S.runOK && (keys.ShiftLeft || keys.ShiftRight) && f > 0;
    if (f || s) {
      const l = Math.hypot(f, s), sp = (P.run ? 6.8 : 3.5) * dt / l;
      const c = Math.cos(P.yaw), n = Math.sin(P.yaw);
      P.x += (-n * f + c * s) * sp;
      P.z += (-c * f - n * s) * sp;
      col();
    }
  }

  cam.position.set(P.x, 1.65, P.z);
  cam.rotation.set(P.pit, P.yaw, 0);

  // Send position to server at 20Hz
  netT += dt;
  if (netT >= 0.05 && MP.roomId) {
    netT = 0;
    const inTent = Math.hypot(P.x - BIG_TENT.x, P.z - BIG_TENT.z) < BIG_TENT.radius;
    socket.emit('game:move', { x: P.x, z: P.z, yaw: P.yaw, inTent });
  }

  // Interpolate remote players & update floating name tags
  MP.peers.forEach(peer => {
    peer.mesh.position.x += (peer.x - peer.mesh.position.x) * Math.min(1, dt * 12);
    peer.mesh.position.z += (peer.z - peer.mesh.position.z) * Math.min(1, dt * 12);
    peer.mesh.rotation.y = peer.yaw + Math.PI;

    const u = peer.mesh.userData;
    const mv = Math.hypot(peer.mesh.position.x - u.px, peer.mesh.position.z - u.pz);
    u.px = peer.mesh.position.x; u.pz = peer.mesh.position.z;
    u.ph += mv * 3.5;
    const sw = mv > 0.002 ? Math.sin(u.ph) * 0.6 : 0;
    u.L[0].rotation.x = sw; u.L[1].rotation.x = -sw;
    u.A[0].rotation.x = -sw; u.A[1].rotation.x = sw;

    const proj = peer.mesh.position.clone().add(new THREE.Vector3(0, 2.1, 0)).project(cam);
    if (proj.z < 1 && proj.z > -1) {
      peer.tag.style.display = 'block';
      peer.tag.style.left = ((proj.x * 0.5 + 0.5) * innerWidth) + 'px';
      peer.tag.style.top = ((-proj.y * 0.5 + 0.5) * innerHeight) + 'px';
    } else {
      peer.tag.style.display = 'none';
    }
  });

  for (let i = hooks.length - 1; i >= 0; i--) if (hooks[i](dt)) hooks.splice(i, 1);

  if (S.hud) {
    const x = $('rad').getContext('2d');
    x.clearRect(0, 0, 100, 100);
    x.fillStyle = '#fff'; x.fillRect(48, 48, 4, 4);
    x.fillStyle = '#4f4';
    MP.peers.forEach(peer => {
      const dx = peer.mesh.position.x - P.x, dz = peer.mesh.position.z - P.z;
      const c = Math.cos(P.yaw), n = Math.sin(P.yaw);
      x.fillRect(50 + (dx * c - dz * n) * 0.5 - 2, 50 + (dx * n + dz * c) * 0.5 - 2, 4, 4);
    });
  }

  updSky(dt);
  pm.uniforms.ab.value = S.dng * 0.006;
  rd.setRenderTarget(RT); rd.render(sc, cam);
  rd.setRenderTarget(null); rd.render(pS, pC);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);