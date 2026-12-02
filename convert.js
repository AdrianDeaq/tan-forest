const fs = require('fs');
const path = require('path');

const srcFile = path.join(__dirname, 'bugnhuconcho.html');
const outDir = path.join(__dirname, 'public');
const outFile = path.join(outDir, 'index.html');

if (!fs.existsSync(srcFile)) {
  console.error('Error: bugnhuconcho.html not found in root directory!');
  process.exit(1);
}

if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

let html = fs.readFileSync(srcFile, 'utf8');

// Extract IMG and SFX64 constants so we don't duplicate massive base64 strings
const imgMatch = html.match(/const IMG=\{[\s\S]*?\};/);
const sfxMatch = html.match(/const SFX64=\{[\s\S]*?\};/);

if (!imgMatch || !sfxMatch) {
  console.error('Could not extract IMG or SFX64 assets from bugnhuconcho.html');
  process.exit(1);
}

// Keep <head> and <style> intact, add multiplayer UI styles
const headEnd = html.indexOf('</style>');
const mpStyles = `
/* Multiplayer Lobby, Invite & Chat UI */
#mp-lobby{position:fixed;inset:0;background:rgba(0,0,0,.94);z-index:50;display:flex;align-items:center;justify-content:center;flex-direction:column;padding:20px}
.mp-box{background:#0a0c0a;border:2px solid #7a8a7a;padding:20px;width:min(560px,94vw);max-height:85vh;overflow-y:auto;box-shadow:0 0 24px #000}
.mp-row{display:flex;justify-content:space-between;align-items:center;padding:8px;border-bottom:1px solid #333;gap:8px}
.mp-input{font:inherit;background:#111;color:#fff;border:2px solid #888;padding:8px 12px;width:100%;box-sizing:border-box;margin:8px 0}
.mp-err{color:#ff5555;font-size:14px;min-height:20px}
.mp-badge{background:#234;border:1px solid #58a;padding:2px 8px;font-size:13px;color:#aef}
#mp-invite{position:fixed;top:16px;right:16px;z-index:65;background:#111;border:2px solid #ffd35a;padding:12px 16px;width:min(300px,85vw);display:none;box-shadow:0 4px 20px #000}
#mp-chat{position:fixed;left:16px;bottom:16px;z-index:28;width:min(380px,88vw);display:none;flex-direction:column;pointer-events:none}
#mp-chat-log{max-height:150px;overflow-y:auto;background:rgba(0,0,0,.55);padding:6px 10px;font-size:14px;text-shadow:1px 1px #000;border-left:3px solid #6a6;margin-bottom:4px;display:flex;flex-direction:column;gap:2px}
#mp-chat-in{font:inherit;font-size:14px;background:rgba(0,0,0,.85);color:#fff;border:1px solid #ffd35a;padding:6px 10px;display:none;pointer-events:auto;outline:none}
.mp-tag{position:fixed;color:#ffd35a;font-size:13px;font-weight:bold;text-shadow:1px 1px #000;pointer-events:none;transform:translate(-50%,-100%);z-index:12;white-space:nowrap}
`;

const headPart = html.slice(0, headEnd) + mpStyles + '</style></head><body>\n';

// Game HUD + Multiplayer Overlays
const bodyPart = `
<canvas id=c></canvas><div id=red></div><div id=red2></div><div id=task></div>
<canvas id=rad width=100 height=100></canvas><canvas id=mp width=300 height=300></canvas>
<button id=mb>🗺 BẢN ĐỒ [M]</button><div id=cmp>▲</div><div id=cmpd></div><div id=msg></div>
<div id=dlg><div id=spk></div><img id=pt><div id=tx></div></div>
<div id=slide class=ov><canvas id=sc width=160 height=90></canvas><div id=stx></div><button id=skip>BỎ QUA ▶▶</button></div>
<div id=fade></div><div id=ttl class=ov></div><img id=jump>
<div id=mk class=ov></div>
<div id=crt></div>
<div id=mp-tags></div>

<!-- Top-Right Invite Notification -->
<div id=mp-invite>
  <div id=mp-inv-txt style="margin-bottom:8px;color:#ffd35a"></div>
  <div style="display:flex;gap:8px;justify-content:flex-end">
    <button id=mp-inv-yes style="margin:0;padding:4px 12px;border-color:#6f6;color:#6f6">Tham gia</button>
    <button id=mp-inv-no style="margin:0;padding:4px 12px;border-color:#f66;color:#f66">Từ chối</button>
  </div>
</div>

<!-- Bottom-Left In-Game Chat -->
<div id=mp-chat>
  <div id=mp-chat-log></div>
  <input id=mp-chat-in type=text maxlength=140 placeholder="Nhập tin nhắn rồi nhấn Enter...">
</div>

<!-- Multiplayer Lobby Screen -->
<div id=mp-lobby>
  <h1>TAN FOREST</h1>
  <p style="margin-top:0;color:#aaa">Co-op 4 Người Chơi · Bật âm lượng để trải nghiệm tốt nhất</p>

  <!-- Step 1: Enter Unique Name -->
  <div id=mp-step-name class=mp-box>
    <h3 style="margin-top:0">NHẬP TÊN NGƯỜI CHƠI</h3>
    <input id=mp-name-in class=mp-input type=text maxlength=18 placeholder="Tên nhân vật của bạn...">
    <div id=mp-name-err class=mp-err></div>
    <button id=mp-name-btn>TIẾP TỤC</button>
  </div>

  <!-- Step 2: Main Lobby Menu -->
  <div id=mp-step-menu class=mp-box style="display:none">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <span>Xin chào, <strong id=mp-my-name style="color:#ffd35a"></strong></span>
      <span class=mp-badge id=mp-online-cnt>Online: 1</span>
    </div>
    <div style="display:flex;gap:12px;margin-bottom:16px">
      <button id=mp-btn-create style="flex:1;margin:0;border-color:#ffd35a;color:#ffd35a">+ TẠO PHÒNG (CREATE LOBBY)</button>
      <button id=mp-btn-refresh style="margin:0">↻ LÀM MỚI</button>
    </div>
    <h4 style="margin:8px 0;border-bottom:1px solid #444;padding-bottom:4px">DANH SÁCH PHÒNG CHỜ (JOIN LOBBY)</h4>
    <div id=mp-room-list style="min-height:120px"></div>
  </div>

  <!-- Step 3: Inside Created/Joined Room -->
  <div id=mp-step-room class=mp-box style="display:none">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <h3 id=mp-room-title style="margin:0;color:#ffd35a">PHÒNG CHỜ</h3>
      <span id=mp-room-count class=mp-badge>1 / 4 Người chơi</span>
    </div>
    <div id=mp-countdown style="color:#6f6;font-weight:bold;font-size:18px;margin:8px 0;min-height:24px"></div>
    
    <h4 style="margin:8px 0 4px">THÀNH VIÊN TRONG PHÒNG:</h4>
    <div id=mp-room-members style="background:#050705;border:1px solid #333;padding:6px;margin-bottom:12px"></div>

    <h4 style="margin:8px 0 4px">NGƯỜI CHƠI TRÊN SERVER (MỜI VÀO PHÒNG):</h4>
    <div id=mp-server-players style="max-height:140px;overflow-y:auto;background:#050705;border:1px solid #333;padding:6px"></div>

    <div style="display:flex;justify-content:flex-end;margin-top:12px">
      <button id=mp-btn-leave style="margin:0;border-color:#f66;color:#f66">RỜI PHÒNG</button>
    </div>
  </div>
</div>

<script>
${imgMatch[0]}
${sfxMatch[0]}
</script>
<script src="/socket.io/socket.io.js"></script>
<script src="/game-mp.js"></script>
</body></html>
`;

fs.writeFileSync(outFile, headPart + bodyPart, 'utf8');
console.log('Successfully generated public/index.html');