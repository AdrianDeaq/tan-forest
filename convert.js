'use strict';
/**
 * convert.js - turns the single-player game (tan-forest.html) into the multiplayer page (public/index.html).
 *
 *   node convert.js            (or: npm run build)
 *
 * Put tan-forest.html next to this file (or point SRC=/path/to/tan-forest.html).
 * It patches the single-player script so that game-mp.js can drive the story:
 *   - deterministic random numbers (every player generates the identical forest)
 *   - 4 playable characters (the 3 "bots" become the 3 other real players)
 *   - the single-player story loop is removed (game-mp.js runs the co-op story)
 *   - one big camp tent instead of two small ones
 *   - Enter is reserved for chat (Space / click advance dialogue)
 */
const fs = require('fs');
const path = require('path');

const SEEDED_RNG = "R=(()=>{let s=20260707;return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})();";

const PATCHES = [
  ['deterministic world', /sleep=ms=>new Promise\(r=>setTimeout\(r,ms\)\),R=Math\.random;/,
    m => m[0].replace('R=Math.random;', SEEDED_RNG)],
  ['mutable character list', /const ME=K\[R\(\)\*4\|0\],OT=K\.filter\(k=>k!=ME\);/,
    () => 'let ME=K[0],OT=K.filter(k=>k!=ME);'],
  ['4 humans + setMe()', /const bots=OT\.map\(.*?tan=human\('nt',0xdddddd\);/s,
    () => "const HUM={},bots=[],mon=mkMon(),tan=human('nt',0xdddddd);K.forEach((k,i)=>{HUM[k]=human(k,[0x1c2a4a,0x26304e,0x2a2a2a,0x2a3a2a][i])});" +
          "function setMe(c){ME=c;OT=K.filter(k=>k!=c);bots.length=0;OT.forEach(k=>bots.push(HUM[k]));K.forEach(k=>{HUM[k].visible=false})}setMe(K[0]);"],
  ['story roles (P/A/B/C)', /if\(k=='P'\)k=ME;else if\(k&&k\.length==1\)k=OT\['ABC'\.indexOf\(k\)\];/,
    () => "if(k=='P')k=window.ROLE?ROLE.P:ME;else if(k&&k.length==1)k=window.ROLE?ROLE['ABC'.indexOf(k)]:OT['ABC'.indexOf(k)];"],
  ['single-player story loop removed', /\(async\(\)=>\{await new Promise\(r=>\$\('go'\)\.onclick=r\);.*?await ch7\(\)\}\)\(\);/s,
    () => 'window.__spReady=true;'],
  ['Enter = chat', /if\(\(e\.code=='Space'\|\|e\.code=='Enter'\)&&adv\)adv\(\);/,
    () => "if(e.code=='Space'&&adv)adv();"],
  ['one big camp tent', /\[\[-7,-6\],\[7,-6\]\]\.forEach\(\(\[x,z\],i\)=>\{const m=new THREE\.Mesh\(new THREE\.ConeGeometry\(3,2\.4,4\),M\(i\?0xc9742a:0x3a6aa0\)\);m\.position\.set\(x,1\.2,z\);m\.rotation\.y=\.8;sc\.add\(m\)\}\);/,
    () => '[[-9,-3]].forEach(([x,z])=>{const m=new THREE.Mesh(new THREE.ConeGeometry(4.8,3.8,4),M(0xc9742a));m.position.set(x,1.9,z);m.rotation.y=.8;sc.add(m)});'],
  ['big tent lantern', /\[\[-7,-6\],\[7,-6\]\]\.forEach\(\(\[x,z\]\)=>\{const l=(.*?)l\.position\.set\(x,2\.7,z\)/s,
    m => '[[-9,-3]].forEach(([x,z])=>{const l=' + m[1] + 'l.position.set(x,4.1,z)'],
  ['lobby button', /<button id=go>[^<]*<\/button>/, () => '<button id=go>VÀO SẢNH</button>'],
  ['controls text', /<p>WASD[^<]*<\/p>/, () => '<p>WASD: di chuyển · Chuột: nhìn · Space/Click: tiếp tục thoại · Enter: chat · M: bản đồ · Shift: chạy</p>'],
  ['load multiplayer layer', /<\/body>/, () => '<script src="game-mp.js"></script></body>'],
];

function convert() {
  const src = [process.env.SRC, path.join(__dirname, 'tan-forest.html'), path.join(__dirname, 'source', 'tan-forest.html')]
    .filter(Boolean).find(p => fs.existsSync(p));
  if (!src) throw new Error('tan-forest.html not found - put the single-player game next to convert.js (or set SRC=...)');
  let html = fs.readFileSync(src, 'utf8');
  for (const [name, re, rep] of PATCHES) {
    const m = html.match(re);
    if (!m) throw new Error('patch failed (pattern not found): ' + name + '  -> is tan-forest.html the latest single-player build?');
    html = html.replace(re, () => rep(m));
  }
  const out = path.join(__dirname, 'public', 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`[convert] ${path.basename(src)} -> public/index.html (${(html.length / 1024).toFixed(0)} KB, ${PATCHES.length} patches)`);
}

module.exports = { convert };
if (require.main === module) { try { convert(); } catch (e) { console.error(e.message); process.exit(1); } }
