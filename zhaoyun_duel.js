// 單挑模式（zhaoyun.html#duel=1）：冇雜兵，一開波對手即出現；三局兩勝，每局 60 秒；時間到以剩血百分比定勝負。
// 第一版對手 = 張郃（AI 用返 stepBoss）。之後換 Meshy 角色只需換 bossG 嘅模型。
(() => {
  'use strict';
  const EN = typeof LANG !== 'undefined' && LANG === 'en', T = (zh, en) => EN ? en : zh;   // 英文版：#lang=en
  const ROUND_T = 60, WINS = 2, OPP_HP = 620;
  const FRZ = 20, RAMST = 21;   // boss 自定狀態（7–9 已被 boss_ext 朱雀／三連斬／劈地用咗）
  const D = { round: 0, p1: 0, p2: 0, t: ROUND_T, on: false, ending: 0 };
  window.DUEL = D;
  const css = document.createElement('style');
  css.textContent = `#dhud{position:fixed;left:50%;top:10px;transform:translateX(-50%);width:min(900px,calc(100vw - 300px));display:grid;grid-template-columns:1fr 92px 1fr;gap:10px;align-items:center;z-index:20;pointer-events:none;font-weight:900;color:#fff3dc;text-shadow:0 1px 3px #000}
  #dhud .bar{height:22px;border:2px solid #e0b050;border-radius:6px;background:#1a0a04;overflow:hidden;position:relative}
  #dhud .bar i{position:absolute;top:0;bottom:0;background:linear-gradient(90deg,#ffe08a,#4cd964);transition:width .12s}
  #dhud .p1 i{right:0}#dhud .p2 i{left:0}
  #dhud .nm{font-size:clamp(14px,1.6vw,20px);display:flex;justify-content:space-between;margin-bottom:3px}
  #dhud .p2 .nm{flex-direction:row-reverse}
  #dhud .ms{height:7px;margin-top:3px;border:1px solid #e0b050;border-radius:3px;background:#1a0a04;overflow:hidden;position:relative}
  #dhud .ms i{position:absolute;top:0;bottom:0;background:#ffe08a;transition:width .12s}#dhud .ms.full i{background:#fff;box-shadow:0 0 8px #ffe08a}
  #dhud .p1 .ms i{right:0}#dhud .p2 .ms i{left:0}#dhud .hint{font-size:11px;opacity:.75;margin-top:2px;text-align:right}#dhud .p1 .hint{text-align:left}
  #dhud .clk{font-size:clamp(28px,3.6vw,46px);text-align:center;line-height:1;color:#ffe08a}
  #dhud .dots{text-align:center;font-size:14px;letter-spacing:3px;color:#ffd27a}
  #dround{position:fixed;left:0;right:0;top:36%;text-align:center;font-size:clamp(40px,9vw,96px);font-weight:900;color:#ffe08a;text-shadow:0 0 24px #ff9a2a,0 2px 4px #000;pointer-events:none;opacity:0;transition:opacity .25s;z-index:30}
  @media (max-height:500px){#dhud{width:min(700px,calc(100vw - 420px));top:6px;gap:6px;grid-template-columns:1fr 70px 1fr}#dhud .bar{height:14px}#dhud .clk{font-size:30px}}
  body.touch #me .bars{display:none}body.touch #d2pl{display:none}
  #dhud .nm span{white-space:nowrap}body.en #title h1{font-size:clamp(30px,7.5vw,96px)}body.en #bM{font-size:10px!important;letter-spacing:0}body.en #bD{font-size:11px!important;letter-spacing:0}
  #dlang{position:absolute;right:14px;top:14px;margin:0;font:inherit;font-size:13px;padding:5px 14px;border-radius:16px;letter-spacing:0;background:rgba(20,20,30,.6);border:1px solid rgba(255,255,255,.5);color:#fff;cursor:pointer}@media (max-height:420px){#dlang{top:30px}}
  #pick .fbtn.pickme{animation:dnetpulse 1s infinite}
  @media (max-width:920px){
    #title #pick{width:100%;gap:6px}
    #title #pick .fbtn{box-sizing:border-box;flex:0 0 calc((100% - 12px)/3);min-width:0;margin:0;padding:6px 8px;align-items:center;font-size:13px;letter-spacing:.4px}
    #title #pick .fbtn small{letter-spacing:0}
  }
  @media (max-width:480px){#title #pick .fbtn{flex-basis:calc((100% - 6px)/2)}}
  @keyframes dnetpulse{0%,100%{box-shadow:0 0 0 2px #ffe08a}50%{box-shadow:0 0 16px 5px #ffe08a}}`;
  document.head.appendChild(css);
  const hud = document.createElement('div'); hud.id = 'dhud'; hud.hidden = true;
  hud.innerHTML = `<div class="p1"><div class="nm"><span id="dn1">趙雲</span><span id="dh1"></span></div><div class="bar"><i id="db1"></i></div><div class="ms" id="dm1"><i></i></div></div>
    <div><div class="clk" id="dclk">60</div><div class="dots" id="ddots"></div></div>
    <div class="p2"><div class="nm"><span id="dn2">張郃</span><span id="dh2"></span></div><div class="bar"><i id="db2"></i></div><div class="ms" id="dm2" hidden><i></i></div><div class="hint" id="dk2" hidden>${T('P2：方向鍵 移動 · 1 攻擊 · 2 突進 · 3 閃避 · 0 絕招', 'P2: arrows move · 1 attack · 2 dash · 3 dodge · 0 special')}</div></div>`;
  document.body.appendChild(hud);
  const rb = document.createElement('div'); rb.id = 'dround'; document.body.appendChild(rb);
  const $ = (id) => document.getElementById(id);
  const say = (t, ms = 1100) => { rb.textContent = t; rb.style.opacity = 1; clearTimeout(say.h); say.h = setTimeout(() => { rb.style.opacity = 0; }, ms); if (D.net === 'host') netSend({ t: 'say', x: t, ms }); };


  // ===== 名人（私人版）=====
  const FIGHTERS = {
    rocket: { name: T('火箭商人', 'Rocket Tycoon'), short: T('火箭', 'Rocket'), rig: 'zy', col: '#ff5a3c', hp: 400, scale: 1, spec: 'rocket', specName: T('火鳳凰降臨', 'Phoenix Rocket'), specHint: T('射火箭上天再炸落嚟', 'Rocket strike from the sky'), mGain: .5 },
    tariff: { name: T('關稅大帝', 'Tariff Emperor'), short: T('關稅', 'Tariff'), rig: 'zy', col: '#ffd24a', hp: 440, scale: 1, spec: 'wall', specName: T('關稅牆！', 'Tariff Wall!'), specHint: T('火牆封住對手 5 秒', 'Fire wall trap, 5 seconds') },
    chip:   { name: T('晶片教主', 'Chip Guru'), short: T('晶片', 'Chip'), rig: 'zy', col: '#39ff14', hp: 400, scale: 1, spec: 'chips', specName: T('晶片生成', 'Chip Storm'), specHint: T('28 塊晶片追蹤', '28 homing chips') },
    einstein: { name: T('相對論博士', 'Dr Relativity'), short: T('相對論', 'Relativity'), rig: 'zy', col: '#95dcff', hp: 380, scale: 1, pace: 1.15, spec: 'relativity', specName: 'E=mc²', specHint: T('接近光速連環衝擊', 'Near-light-speed combo') },
    hawking: { name: T('黑洞教授', 'Professor Black Hole'), short: T('黑洞', 'Black Hole'), rig: 'zy', col: '#bf9dff', hp: 420, scale: 1, spec: 'vortex', specName: T('黑洞', 'Black Hole'), specHint: T('漩渦吸住對手並扣血', 'Vortex pulls and damages opponents') },
    financier: { name: T('神秘金主', 'The Financier'), short: T('金主', 'Financier'), rig: 'zy', col: '#a6e983', hp: 430, scale: 1, spec: 'temple', specName: T('黃金神殿', 'Golden Temple'), specHint: T('黃金神殿升起，金幣轟擊標記範圍', 'A golden temple rises and showers the marked area with coins') },
  };
  const HEADLINE = {
    rocket: (w) => T(`【突發】火箭商人嘅火箭落返自己頭上；${w}：「唔關我事」`, `BREAKING: Rocket Tycoon's rocket lands on his own head. ${w}: "Not my problem."`),
    tariff: (w) => T(`【突發】關稅大帝敗陣，宣布對${w}加徵 300% 關稅，市場冇反應`, `BREAKING: Tariff Emperor loses and announces a 300% tariff on ${w}. Markets do not react.`),
    chip:   (w) => T(`【突發】晶片教主敗陣，宣布下季推新卡——即日售罄；${w}冇買到`, `BREAKING: Chip Guru loses and announces a new card for next quarter. Sold out the same day. ${w} did not get one.`),
    einstein: () => T('【突發】相對論博士敗陣：「相對嚟講，差好少啫。」', 'Dr Relativity loses, says it was relatively close.'),
    hawking: () => T('【突發】黑洞教授敗陣：「勝算跌咗入事件視界。」', 'Professor Black Hole loses: “My odds crossed the event horizon.”'),
    financier: () => T('【突發】神秘金主敗陣，將今次輸波列為營運開支。', 'The Financier loses and writes it off as a business expense.'),
  };
  // ===== Meshy 模型：只喺單挑模式額外下載 =====
  const MESH = { rocket: 'musk', tariff: 'trump', chip: 'jensen', einstein: 'einstein', hawking: 'hawking', financier: 'financier' };
  Object.assign(window.FIST_RIG, { einstein: 1, financier: 1 });
  const assetOf = (id) => id === 'hawking' ? window.MPROP?.hawking : window.MRIG?.[id];
  const meshesReady = (async () => {
    const get = (f) => fetch(f).then((r) => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer(); });
    const run = (b, f) => { const s = document.createElement('script'); s.text = new TextDecoder().decode(b) + '\n//# sourceURL=' + f; document.head.appendChild(s); };
    try { run(await get('zy_clips_fist.js'), 'zy_clips_fist.js'); } catch (e) { console.warn('fist clips load failed', e); return; }
    await Promise.all(Object.values(MESH).map(async (id) => {
      try {
        const [jb, tb] = await Promise.all([get('zy_rig_' + id + '.js'), get('zy_tex_' + id + '.webp')]);
        run(jb, 'zy_rig_' + id + '.js');
        const model = assetOf(id);
        if (model) model.tex = URL.createObjectURL(new Blob([tb], { type: 'image/webp' }));
      } catch (e) { console.warn(id + ' load failed', e); }
    }));
  })();
  // ---- 主角模型切換：CHARS.zy 可以掛多個 rig，按 f1 揀邊個現形/動畫；趙雲 mesh + 槍照舊 ----
  const MUSK_SCALE = 1.12;   // musk bbox 高 1.80m（同 zy 1.80 / zhanghe 1.85 同級），用返趙雲嘅 1.12
  const heroRigs = {};
  function setHeroMesh(id) {   // id: 'zy' | MESH 入面嘅模型
    const C = CHARS && CHARS.zy; if (!C || !C.mrig) return false;
    if (!heroRigs.zy) heroRigs.zy = { mrig: C.mrig, rigUpdate: C.rigUpdate };
    if (id !== 'zy' && id !== 'hawking' && !heroRigs[id]) {
      if (!window.MRIG || !window.MRIG[id] || !window.MRIG_ATTACH) return false;
      window.MRIG_ATTACH(C, id, MUSK_SCALE);   // attach 會暫時將 C.mrig/rigUpdate 指向新 rig
      if (window.MCLIPS_FIST && window.addClipBank) window.addClipBank(C.mrig, window.MCLIPS_FIST, window.MRIG[id]);
      heroRigs[id] = { mrig: C.mrig, rigUpdate: C.rigUpdate };
      C.mrig = heroRigs.zy.mrig; C.rigUpdate = heroRigs.zy.rigUpdate;
    }
    const chair = id === 'hawking';
    const use = heroRigs[id] ? id : 'zy';
    C.mrig = heroRigs[use].mrig; C.rigUpdate = heroRigs[use].rigUpdate;
    for (const k in heroRigs) heroRigs[k].mrig.group.visible = !chair && k === use;
    const fist = chair || use !== 'zy';
    C.w.visible = !fist;
    window.HERO_MOVES = fist ? 'fist' : null;
    window.MUSOU_GAIN = fist && F1() ? F1().mGain || 1 : 1;
    return true;
  }
  const chairs = {};
  function showChair(who, show) {
    if (show && !chairs[who]) {
      const R = assetOf('hawking'), g = new THREE.BufferGeometry();
      const dec = (s, Type) => new Type(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(dec(R.pos, Int16Array), v => v / R.Q), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(dec(R.nrm, Int8Array), 3, true));
      g.setAttribute('uv', new THREE.BufferAttribute(dec(R.uv, Uint16Array), 2, true));
      g.setIndex(new THREE.BufferAttribute(dec(R.idx, Uint16Array), 1));
      const map = new THREE.TextureLoader().load(R.tex); map.flipY = false;
      const chair = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map }));
      (who === 'p1' ? hero : bossG).add(chair);
      chairs[who] = chair;
    }
    if (chairs[who]) chairs[who].visible = show;
  }
  const stepChairs = (dt) => {
    if (chairs.p2?.visible && !window.__bossRig) BOSS.each(o => { o.visible = false; });
    for (const [who, m] of Object.entries(chairs)) {
      if (!m.visible) continue;
      const p1 = who === 'p1', f = p1 ? player : boss;
      const attack = p1 ? ['attack', 'charge', 'dive'].includes(f.st) : [1, 2, 3, 6, 22].includes(f.st);
      const hurt = p1 ? f.st === 'hurt' : f.flash > 0 || f.st === 5;
      const dodge = p1 ? f.st === 'dodge' : f.st === 23;
      m.position.y = .27 + .10 * Math.sin(GAME.t * 6);
      m.rotation.x = lerp(m.rotation.x, hurt ? -.22 : attack ? .25 : 0, Math.min(1, dt * 14));
      m.rotation.z = attack ? .22 * Math.sin(f.t * 15) : 0;
      m.rotation.y = dodge ? TAU * Math.min(1, f.t / .4) : attack ? .36 * Math.sin(f.t * 11) : 0;
      m.material.emissive.setHex(hurt ? 0x8888aa : 0x051022);
      if (Math.random() < dt * 35) emit(f.x, f.y + .18, f.z, rand(-.7, .7), -2, rand(-.7, .7), .24, .65, 0x5adfff);
    }
  };
  // ===== 舞台：跟對手換場景（火箭發射台／金色大堂／伺服器房），全部程式砌，冇額外檔案 =====
  ARENA = 15;   // 單挑：30 米擂台（原本城池 124 米）
  const SC = window.ZY_SCENERY, STG = {}; let stageNow = null;
  if (SC) { for (const o of SC.objs) if (!o.isLight || o.isPointLight) o.visible = false; SC.fires.length = 0; window.NO_EMBERS = true; }
  const hemi = SC && SC.objs.find((o) => o.isHemisphereLight);
  const ctex = (w, h, draw, rx = 1, ry = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(rx, ry); tx.anisotropy = 4; return tx; };
  const lam = (o) => new THREE.MeshLambertMaterial(o), bas = (o) => new THREE.MeshBasicMaterial(o);
  const put = (g, geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
  const flat = (g, geo, mat, y, up = true) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2; m.position.y = y; g.add(m); return m; };
  const walls4 = (g, mat, R, H) => { for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; put(g, new THREE.PlaneGeometry(R * 2, H), mat, Math.sin(a) * R, H / 2, Math.cos(a) * R, a + Math.PI); } };
  const glow = (g, x, y, z, s, col) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .75 })); sp.scale.setScalar(s); sp.position.set(x, y, z); g.add(sp); };
  STG.rocket = () => {   // 夜晚火箭發射台
    const g = new THREE.Group(), R = 19;
    flat(g, new THREE.PlaneGeometry(260, 260), lam({ map: ctex(512, 512, (x, w, h) => { x.fillStyle = '#5b6068'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '20,22,26' : '150,155,165'},${Math.random() * .12})`; x.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
      x.strokeStyle = 'rgba(20,22,26,.5)'; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, h); x.moveTo(0, i * 128); x.lineTo(w, i * 128); x.stroke(); } }, 30, 30) }), 0);
    flat(g, new THREE.RingGeometry(13.2, 13.8, 64), bas({ color: 0xffd21a }), .02);
    const hz = lam({ map: ctex(128, 32, (x, w, h) => { x.fillStyle = '#ffd21a'; x.fillRect(0, 0, w, h); x.fillStyle = '#16181c'; for (let i = -1; i < 5; i++) { x.beginPath(); x.moveTo(i * 32, h); x.lineTo(i * 32 + 16, h); x.lineTo(i * 32 + 32, 0); x.lineTo(i * 32 + 16, 0); x.fill(); } }, 12, 1) });
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; put(g, new THREE.BoxGeometry(R * 2, 1.1, .5), hz, Math.sin(a) * R, .55, Math.cos(a) * R, a); }
    const white = lam({ color: 0xe8ecf2 }), dark = lam({ color: 0x23262c }), red = lam({ color: 0xb8322a }), steel = lam({ color: 0x7c848e });
    for (const [rx, rz] of [[0, -36], [0, 36]]) {   // 兩邊各一支火箭 + 發射塔（鏡頭轉去邊都見到）
      put(g, new THREE.CylinderGeometry(2.6, 2.6, 34, 20), white, rx, 19, rz); put(g, new THREE.ConeGeometry(2.6, 7, 20), white, rx, 39.5, rz); put(g, new THREE.CylinderGeometry(2.65, 2.65, 2, 20), dark, rx, 26, rz);
      for (const s of [-1, 1]) put(g, new THREE.BoxGeometry(.3, 6, 3), dark, rx + s * 3.2, 5, rz);
      put(g, new THREE.BoxGeometry(12, 2, 12), steel, rx, 1, rz);
      for (let y = 2; y < 40; y += 4) put(g, new THREE.BoxGeometry(5, .3, 5), red, rx - 8, y, rz);
      for (const [dx, dz] of [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]]) put(g, new THREE.BoxGeometry(.4, 40, .4), red, rx - 8 + dx, 20, rz + dz);
      put(g, new THREE.BoxGeometry(5, .5, 1.2), steel, rx - 4.5, 30, rz); glow(g, rx, 2.5, rz + (rz < 0 ? 7 : -7), 14, 0xffb060);
    }
    const win = bas({ map: ctex(256, 64, (x, w, h) => { x.fillStyle = '#1a1f28'; x.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) for (let j = 0; j < 3; j++) { x.fillStyle = Math.random() < .7 ? '#ffe6a0' : '#2a3140'; x.fillRect(6 + i * 16, 8 + j * 18, 10, 11); } }, 2, 1) });
    for (const s of [-1, 1]) {   // 東西：控制樓 + 燃料缸
      put(g, new THREE.BoxGeometry(8, 9, 30), win, s * 40, 4.5, 0, 0);
      for (const z of [-24, 24]) { put(g, new THREE.CylinderGeometry(4, 4, 12, 18), white, s * 34, 6, z); put(g, new THREE.CylinderGeometry(4.05, 4.05, 1.2, 18), red, s * 34, 9, z); }
    }
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { put(g, new THREE.BoxGeometry(.5, 16, .5), steel, sx * 23, 8, sz * 23); put(g, new THREE.BoxGeometry(2.4, 1.2, 1), bas({ color: 0xf4f8ff }), sx * 23, 16, sz * 23, Math.atan2(sx, sz)); glow(g, sx * 23, 16, sz * 23, 10, 0xdfe8ff); }
    const sg = new THREE.BufferGeometry(), sp = new Float32Array(900); for (let i = 0; i < 300; i++) { const a = Math.random() * 6.283, e = .08 + Math.random() * 1.4, r = 400; sp[i * 3] = Math.cos(a) * Math.cos(e) * r; sp[i * 3 + 1] = Math.sin(e) * r; sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); const st = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })); st.frustumCulled = false; g.add(st);
    return { g, fog: [0x0b1226, 70, 330], hemi: [0x7f96d8, 0x30343c, .85], sun: [0xdfe8ff, 1.0], rim: [0xff9a50, .5] };
  };
  STG.tariff = () => {   // 金色大堂
    const g = new THREE.Group(), R = 24, H = 16;
    flat(g, new THREE.PlaneGeometry(R * 2, R * 2), lam({ map: ctex(256, 256, (x, w, h) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#b9b2a2' : '#2a2622'; x.fillRect(i * 64, j * 64, 64, 64); }
      for (let i = 0; i < 260; i++) { x.strokeStyle = `rgba(130,120,105,${Math.random() * .25})`; x.lineWidth = 1; x.beginPath(); const px = Math.random() * w, py = Math.random() * h; x.moveTo(px, py); x.lineTo(px + rand(-30, 30), py + rand(-30, 30)); x.stroke(); }
      x.strokeStyle = '#c9a23c'; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); } }, 6, 6) }), 0);
    flat(g, new THREE.PlaneGeometry(6, R * 2), lam({ color: 0x7a1018 }), .02);
    const wallT = ctex(256, 256, (x, w, h) => { const gr = x.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#8a6a1e'); gr.addColorStop(.5, '#e8c860'); gr.addColorStop(1, '#8a6a1e'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#5a4210'; x.lineWidth = 6; x.strokeRect(14, 14, w - 28, h - 28); x.strokeStyle = '#fff0b0'; x.lineWidth = 2; x.strokeRect(24, 24, w - 48, h - 48); }, 8, 3);
    walls4(g, lam({ map: wallT, emissive: 0x2a1e04 }), R, H);
    const gold = lam({ color: 0xe0b848, emissive: 0x3a2a08 }), cur = lam({ color: 0x8a1020 });
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2;
      for (const u of [-16, -8, 8, 16]) { const x0 = Math.sin(a) * (R - 1.4) + Math.cos(a) * u, z0 = Math.cos(a) * (R - 1.4) - Math.sin(a) * u; put(g, new THREE.CylinderGeometry(.8, .9, H, 14), gold, x0, H / 2, z0); put(g, new THREE.BoxGeometry(2.4, .8, 2.4), gold, x0, .4, z0); }
      put(g, new THREE.BoxGeometry(6, H - 3, .4), cur, Math.sin(a) * (R - .4), (H - 3) / 2, Math.cos(a) * (R - .4), a); }
    flat(g, new THREE.PlaneGeometry(R * 2, R * 2), lam({ color: 0x4a3814, emissive: 0x1a1204 }), H, false);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; put(g, new THREE.SphereGeometry(.28, 8, 6), bas({ color: 0xfff2c0 }), Math.cos(a) * 3, H - 3, Math.sin(a) * 3); }
    put(g, new THREE.CylinderGeometry(3.2, 2, .5, 20), gold, 0, H - 2.4, 0); put(g, new THREE.CylinderGeometry(.12, .12, 2.4, 6), gold, 0, H - 1.2, 0); glow(g, 0, H - 3, 0, 16, 0xffd98a);
    return { g, fog: [0x2a1e0c, 60, 220], hemi: [0xfff0c8, 0x6a4a20, .7], sun: [0xffe2a0, .8], rim: [0xffc060, .45] };
  };
  STG.chip = () => {   // 伺服器房
    const g = new THREE.Group(), R = 24, H = 11;
    flat(g, new THREE.PlaneGeometry(R * 2, R * 2), lam({ map: ctex(256, 256, (x, w, h) => { x.fillStyle = '#18221e'; x.fillRect(0, 0, w, h); x.strokeStyle = '#1c5a34'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2); x.fillStyle = '#24362d'; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) x.fillRect(20 + i * 38, 20 + j * 38, 5, 5); }, 16, 16) }), 0);
    const rackT = () => ctex(256, 512, (x, w, h) => { x.fillStyle = '#0a0d10'; x.fillRect(0, 0, w, h);
      for (let c = 0; c < 2; c++) { x.fillStyle = '#161c22'; x.fillRect(8 + c * 124, 8, 116, h - 16);
        for (let r = 0; r < 24; r++) { const y = 16 + r * 20; x.fillStyle = '#222b33'; x.fillRect(14 + c * 124, y, 104, 15);
          for (let k = 0; k < 9; k++) { const v = Math.random(); x.fillStyle = v < .55 ? '#39ff14' : v < .75 ? '#19c8ff' : v < .82 ? '#ffb020' : '#0c1a10'; x.fillRect(20 + c * 124 + k * 10, y + 5, 5, 4); } } } }, 10, 1);
    walls4(g, bas({ map: rackT() }), R, H); const g2 = new THREE.Group(); walls4(g2, bas({ map: rackT() }), R - .02, H); g.add(g2);
    g.userData.tick = (tm) => { g2.visible = Math.floor(tm * 2.5) % 2 === 0; };   // LED 閃
    flat(g, new THREE.RingGeometry(14.4, 14.7, 64), bas({ color: 0x39ff14 }), .02);
    flat(g, new THREE.PlaneGeometry(R * 2, R * 2), bas({ map: ctex(128, 128, (x, w, h) => { x.fillStyle = '#0a100d'; x.fillRect(0, 0, w, h); x.fillStyle = '#d8ffe6'; x.fillRect(20, 56, 88, 16); }, 6, 6) }), H, false);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) glow(g, sx * 18, 5, sz * 18, 14, 0x39ff14);
    return { g, fog: [0x06180f, 50, 170], hemi: [0xb8ffd4, 0x143024, .9], sun: [0xd8ffe8, .9], rim: [0x39ff14, .5] };
  };
  const setStage = (id) => {
    if (!SC || !STG[id] || stageNow === id) return; stageNow = id;
    const S = STG[id].built || (STG[id].built = STG[id]()); if (!S.g.parent) scene.add(S.g);
    for (const k in STG) if (STG[k].built) STG[k].built.g.visible = k === id;
    SC.FOG.setHex(S.fog[0]); scene.fog.color.setHex(S.fog[0]); scene.fog.near = S.fog[1]; scene.fog.far = S.fog[2];
    if (hemi) { hemi.color.setHex(S.hemi[0]); hemi.groundColor.setHex(S.hemi[1]); hemi.intensity = S.hemi[2]; }
    SC.sun.color.setHex(S.sun[0]); SC.sun.intensity = S.sun[1]; SC.rim.color.setHex(S.rim[0]); SC.rim.intensity = S.rim[1];
  };
  const stageTick = () => { const S = stageNow && STG[stageNow].built; if (S && S.g.userData.tick) S.g.userData.tick(performance.now() / 1000); };
  D.setStage = setStage; setStage('rocket');
  function applyRigs() {
    const have = (f) => assetOf(MESH[f]) ? MESH[f] : null, p1 = have(D.f1), p2 = have(D.f2);
    window.NO_SUZAKU = !!D.f2;   // 對手係名人鬥士：唔放張郃嘅朱雀，只用自己嘅絕招
    setHeroMesh(p1 || 'zy');
    showChair('p1', p1 === 'hawking');
    window.setBossRig?.(p2 && p2 !== 'hawking' ? p2 : 'zhanghe');
    if (p2 === 'hawking') {
      if (window.__bossRig) {
        window.__bossRig.R.group.visible = false;
        window.__bossRig = { ...window.__bossRig, fist: true };
      }
      bossG.userData.hal.visible = false;
    } else if (chairs.p2?.visible && !window.__bossRig) {
      BOSS.each(o => { o.visible = true; });
      bossG.userData.hal.visible = true;
    }
    showChair('p2', p2 === 'hawking');
    setStage(D.f2 in STG ? D.f2 : 'rocket');
  }
  meshesReady.then(() => { applyRigs(); const s = document.getElementById('pick'); if (s) s.dispatchEvent(new Event('duelmeshesloaded')); });
  window.ZY_ASSETS2?.then(() => { if (chairs.p2?.visible) applyRigs(); });

  const Q = new URLSearchParams(location.search.slice(1) + '&' + location.hash.slice(1));
  const pickId = (v, not) => (v in FIGHTERS && v !== not) ? v : null;
  D.f1 = pickId(Q.get('p1')) || 'rocket';
  D.f2 = pickId(Q.get('p2'), D.f1) || null;      // null = 隨機
  const F1 = () => FIGHTERS[D.f1], F2 = () => FIGHTERS[D.f2];
  const other = (who) => who === 'p1' ? 'p2' : 'p1';
  const posOf = (who) => who === 'p1' ? [player.x, player.z, player.yaw] : [boss.x, boss.z, boss.yaw];
  const aliveOf = (who) => who === 'p1' ? GAME.state === 'play' : boss.alive;
  const dmgTo = (who, dmg, fx, fz, big) => {
    if (who === 'p2') { const dx = boss.x - fx, dz = boss.z - fz, d = Math.hypot(dx, dz) || 1; if (big) boss.poise = 0; boss.hitId = -1; hitBoss(dmg, big ? 12 : 5, big ? 9 : 0, dx / d, dz / d); }
    else { const inv = player.inv; player.inv = 0; hurtPlayer(dmg, fx, fz, big); if (player.inv < inv) player.inv = inv; }
  };
  const chipDmg = (who, dmg, fx, fz) => {   // 細傷害：唔硬直、唔擊退；會打死先行正常 dmgTo
    if (who === 'p2' ? bossImmune() : player.inv > 0 || player.st === 'musou') return;
    const F = who === 'p2' ? boss : player;
    if (F.hp - dmg <= 0) return dmgTo(who, dmg, fx, fz, false);
    F.hp -= dmg; if (who === 'p2') boss.flash = Math.max(boss.flash || 0, .06);
  };
  const boom = (x, y, z, col, n = 40) => { for (let k = 0; k < n; k++) { const a = Math.random() * TAU, s = rand(3, 12); emit(x, y, z, Math.cos(a) * s, rand(1, 9), Math.sin(a) * s, rand(.3, .8), rand(.8, 1.8), Math.random() < .5 ? col : 0xffffff, 10, 1.5); } ring(x, z, 5, col, 0.5); };

  // ---- 投射物（火箭、晶片） ----
  const PR = [];
  const mkRocket = () => { const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, 1.3, 10), new THREE.MeshLambertMaterial({ color: 0xf4f4f4 })); body.rotation.x = Math.PI / 2; g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.22, .5, 10), new THREE.MeshLambertMaterial({ color: 0xff3b30 })); nose.rotation.x = Math.PI / 2; nose.position.z = .9; g.add(nose);
    for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.05, .45, .4), new THREE.MeshLambertMaterial({ color: 0xff3b30 })); f.position.z = -.5; f.rotation.z = k / 3 * TAU; f.position.x = Math.sin(k / 3 * TAU) * .3; f.position.y = Math.cos(k / 3 * TAU) * .3; g.add(f); } return g; };
  const mkSpaceRocket = () => {   // SpaceX Falcon 款：白長身 + 黑鼻 + 印 SPACEX + X swoosh
    const g = new THREE.Group();
    const cvs = document.createElement('canvas'); cvs.width = 256; cvs.height = 1024; const x = cvs.getContext('2d');
    x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, 256, 1024);
    for (const cx of [64, 192]) {   // 兩邊身都印，邊面對鏡頭都睇到
      x.save(); x.translate(cx, 512); x.rotate(-Math.PI / 2);
      x.fillStyle = '#111'; x.font = '900 150px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('SPACEX', 0, 0);
      x.strokeStyle = '#111'; x.lineWidth = 14; x.lineCap = 'round'; x.beginPath(); x.moveTo(140, -75); x.quadraticCurveTo(300, -25, 440, 55); x.stroke();
      x.restore();
    }
    const tex = new THREE.CanvasTexture(cvs); tex.anisotropy = 4;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, 2.2, 18), new THREE.MeshLambertMaterial({ map: tex }));
    body.rotation.x = Math.PI / 2; g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.3, .7, 18), new THREE.MeshLambertMaterial({ color: 0x16181d })); nose.rotation.x = Math.PI / 2; nose.position.z = 1.45; g.add(nose);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(.305, .305, .2, 18), new THREE.MeshLambertMaterial({ color: 0x16181d })); band.rotation.x = Math.PI / 2; band.position.z = 1.02; g.add(band);
    const finGeo = new THREE.CylinderGeometry(.16, .28, .3, 4, 1), finMat = new THREE.MeshLambertMaterial({ color: 0x2a2d33 });
    for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(finGeo, finMat); f.scale.set(.22, 1, 1.2); f.position.set(Math.sin(k / 4 * TAU) * .34, Math.cos(k / 4 * TAU) * .34, -1); g.add(f); }
    for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.04, .16, .16), finMat); f.position.set(Math.sin(k / 4 * TAU) * .32, Math.cos(k / 4 * TAU) * .32, .85); g.add(f); }
    g.userData.phx = 1; return g;
  };
  const chipTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#c9ccd2'; for (let k = 0; k < 8; k++) { const o = 14 + k * 13.4; g.fillRect(o, 0, 7, 128); g.fillRect(0, o, 128, 7); }   // 四邊針腳
    g.fillStyle = '#17191d'; g.fillRect(12, 12, 104, 104); g.strokeStyle = '#3a3f47'; g.lineWidth = 2; g.strokeRect(13, 13, 102, 102);   // 封裝
    g.fillStyle = '#2c9a3c'; g.fillRect(34, 34, 60, 60); g.strokeStyle = '#7dff8a'; g.lineWidth = 1;   // 晶粒 + 線路
    for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(34 + k * 10, 34); g.lineTo(34 + k * 10, 94); g.moveTo(34, 34 + k * 10); g.lineTo(94, 34 + k * 10); g.stroke(); }
    g.fillStyle = '#e8eaee'; g.beginPath(); g.arc(24, 24, 4, 0, 7); g.fill();   // pin 1 點
    return new THREE.CanvasTexture(c); })();
  const chipGeo = new THREE.BoxGeometry(.62, .07, .62), chipSide = new THREE.MeshBasicMaterial({ color: 0x8a8f98 }), chipTop = new THREE.MeshBasicMaterial({ map: chipTex });
  const chipMats = [chipSide, chipSide, chipTop, chipTop, chipSide, chipSide];
  const mkChip = () => { const g = new THREE.Group(); const m = new THREE.Mesh(chipGeo, chipMats); m.rotation.x = Math.PI / 2; g.add(m); return g; };   // 面向飛行方向，轉起上嚟見到晶片面
  const shoot = (o) => { o.netId = ++netFxId; o.m.position.set(o.x, o.y, o.z); o.m.visible = !(o.delay > 0); scene.add(o.m); PR.push(o); };
  const stepPR = (dt) => {
    for (const o of PR) {
      if (o.delay > 0) { o.delay -= dt; if (o.delay <= 0) { o.m.visible = true; SND.swing(false); } continue; }
      const tgt = other(o.who), [tx, tz] = posOf(tgt), want = Math.atan2(tx - o.x, tz - o.z);
      o.a += clamp(angDiff(want, o.a), -o.turn * dt, o.turn * dt);
      o.x += Math.sin(o.a) * o.sp * dt; o.z += Math.cos(o.a) * o.sp * dt; o.life -= dt;
      o.m.position.set(o.x, o.y, o.z); o.m.rotation.y = o.a; if (o.kind === 'chip') { o.m.rotation.z += dt * 7; o.y = o.y0 + Math.sin(o.life * 6 + o.y0 * 9) * .2; }
      if (o.kind === 'rocket') emit(o.x - Math.sin(o.a) * .8, o.y, o.z - Math.cos(o.a) * .8, rand(-2, 2), rand(0, 2), rand(-2, 2), .25, rand(.8, 1.4), Math.random() < .5 ? 0xffa030 : 0xffe080, 0, 2);
      else if (Math.random() < dt * 8) emit(o.x, o.y, o.z, 0, .5, 0, .3, .6, 0x39ff14);
      const d = Math.hypot(tx - o.x, tz - o.z), hitR = o.r + (tgt === 'p2' ? .9 : 0);
      if (d < hitR && aliveOf(tgt)) { o.dead = 1; boom(o.x, o.y, o.z, o.kind === 'rocket' ? 0xff6a30 : 0x39ff14, o.kind === 'rocket' ? 60 : 6); if (o.kind === 'chip') chipDmg(tgt, o.dmg, o.x, o.z); else dmgTo(tgt, o.dmg, o.x, o.z, o.big); camShake = Math.max(camShake, o.big ? .8 : .3); if (o.big) { flash(.4); SND.bigboom(); } else SND.hit(1, false); }
      else if (o.life <= 0 || Math.abs(o.x) > ARENA || Math.abs(o.z) > ARENA) { o.dead = 1; if (o.kind === 'rocket') { boom(o.x, o.y, o.z, 0xff6a30, 30); SND.land(); } }
    }
    for (let i = PR.length - 1; i >= 0; i--) if (PR[i].dead) { scene.remove(PR[i].m); PR.splice(i, 1); }
  };
  const clearPR = () => { for (const o of PR) scene.remove(o.m); PR.length = 0; };

  // ---- 關稅牆 ----
  let W = null;
  const wallTex = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');   // 紅磚牆
    g.fillStyle = '#cfc6b8'; g.fillRect(0, 0, 512, 256);
    for (let r = 0; r < 8; r++) for (let q = -1; q < 8; q++) { const x = q * 64 + (r % 2 ? 32 : 0), y = r * 32, v = Math.random();
      g.fillStyle = `rgb(${150 + v * 50 | 0},${58 + v * 26 | 0},${40 + v * 18 | 0})`; g.fillRect(x + 2, y + 2, 60, 28);
      g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x + 2, y + 2, 60, 4); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x + 2, y + 26, 60, 4); }
    return new THREE.CanvasTexture(c); })();
  const wallMat = new THREE.MeshLambertMaterial({ map: wallTex, emissive: 0xff5a14, emissiveMap: wallTex, emissiveIntensity: .24 });
  const wallGeo = new THREE.BoxGeometry(5.6, 3.4, .45);
  const mkWall = () => { const g = new THREE.Group(); for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(wallGeo, wallMat); const a = k * Math.PI / 2; m.position.set(Math.sin(a) * 2.8, 1.7, Math.cos(a) * 2.8); m.rotation.y = a; g.add(m); } return g; };
  const FIRE = [0xff5a14, 0xffa030, 0xffe070];
  const wallFire = (x, z, h, n) => {   // 四幅牆邊同牆頂出火
    for (let i = Math.floor(n + Math.random()); i > 0; i--) { const k = Math.floor(Math.random() * 4), a = k * Math.PI / 2, s = rand(-2.8, 2.8), top = Math.random() < .5;
      emit(x + Math.sin(a) * 2.8 + Math.cos(a) * s, top ? h : rand(.1, h), z + Math.cos(a) * 2.8 - Math.sin(a) * s, rand(-.6, .6), rand(2, 5.5), rand(-.6, .6), rand(.3, .6), rand(1.1, 2.2), FIRE[Math.floor(Math.random() * 3)], -2, 1); }
  };
  const castWall = (who) => { const tgt = other(who), [tx, tz] = posOf(tgt); if (W) scene.remove(W.m);
    W = { who: tgt, by: who, x: tx, z: tz, t: 5, burn: 0, m: mkWall() }; W.m.position.set(tx, 0, tz); W.m.scale.y = 0.01; scene.add(W.m); camShake = Math.max(camShake, .7); SND.land(); SND.bigboom(); flash(.3);
    ring(tx, tz, 4, 0xff6a1a, .6); ring(tx, tz, 6.5, 0xffd060, .8); wallFire(tx, tz, .6, 60);
    if (tgt === 'p2') { boss.st = FRZ; boss.vx = boss.vz = 0; } else { player.st = 'frozen'; player.move = null; player.queued = null; } };
  const stepWall = (dt, pre) => {
    if (!W) return;
    if (pre) {
      W.t -= dt; W.m.scale.y = Math.min(1, W.m.scale.y + dt * 4);
      const burning = W.t > 2;   // 頭 3 秒：火燒，每 0.2 秒 3 傷害（共 45）
      wallMat.emissiveIntensity = burning ? .24 + .14 * Math.sin(W.t * 18) : .08;
      wallFire(W.x, W.z, 3.4 * W.m.scale.y, dt * (burning ? 260 : 50));
      if (burning && aliveOf(W.who)) { W.burn += dt; while (W && W.burn >= .2) { W.burn -= .2; const F0 = W.who === 'p1' ? player : boss; chipDmg(W.who, 3, W.x, W.z); emit(F0.x + rand(-.4, .4), rand(.6, 1.8), F0.z + rand(-.4, .4), 0, rand(2, 4), 0, .35, 1.4, FIRE[1], -2, 1); } }
      if (!W) return;
      const F = W.who === 'p1' ? player : boss;
      if (W.who === 'p1') { if (player.st !== 'hurt') player.st = 'frozen'; IN.mx = IN.my = IN.atk = IN.chg = IN.jump = IN.dodge = 0; IN.atkHeld = false; }
      else if (boss.st === 7) { W.t = 0; }
      else if (boss.st !== 5) { boss.st = FRZ; boss.vx = boss.vz = 0; }
      const dx = F.x - W.x, dz = F.z - W.z, d = Math.hypot(dx, dz); if (d > 1.9) { F.x = W.x + dx / d * 1.9; F.z = W.z + dz / d * 1.9; }
      if (W.t <= 0) { scene.remove(W.m); boom(W.x, 1.5, W.z, 0xffd400, 50); SND.bigboom();
        if (W.who === 'p1') { if (player.st === 'frozen') player.st = 'idle'; } else if (boss.st === FRZ) { boss.st = 0; boss.cd = .6; }
        W = null; }
    }
  };
  const clearWall = () => { if (W) { scene.remove(W.m); if (W.who === 'p1' && player.st === 'frozen') player.st = 'idle'; if (W.who === 'p2' && boss.st === FRZ) boss.st = 0; W = null; } };

  // ---- 車力巨人衝撞 ----
  let RAM = null;
  const castRam = (who) => { const [x, z] = posOf(who), [tx, tz] = posOf(other(who)); RAM = { who, t: 0, dur: .9, a: Math.atan2(tx - x, tz - z), hit: 0 }; camShake = Math.max(camShake, .4); SND.charge();
    if (who === 'p1') { player.st = 'ram'; player.move = null; player.yaw = RAM.a; } else { boss.st = RAMST; boss.yaw = RAM.a; } };
  const stepRam = (dt, pre) => {
    if (!RAM) return;
    const me = RAM.who === 'p1' ? player : boss;
    if (pre) {
      RAM.t += dt;
      if (RAM.who === 'p1') { player.st = 'ram'; player.inv = .25; player.yaw = RAM.a; IN.mx = IN.my = 0; } else if (boss.st === 7) { RAM = null; return; } else if (boss.st !== 5) { boss.st = RAMST; boss.yaw = RAM.a; }
      const sp = RAM.t < .15 ? 6 : 27; me.x = clamp(me.x + Math.sin(RAM.a) * sp * dt, -ARENA + 2, ARENA - 2); me.z = clamp(me.z + Math.cos(RAM.a) * sp * dt, -ARENA + 2, ARENA - 2);
      for (let k = 0; k < 2; k++) emit(me.x + rand(-1, 1), .3, me.z + rand(-1, 1), rand(-3, 3), rand(2, 5), rand(-3, 3), .5, rand(1, 1.8), 0x8a7a68, 8, 1);
      if (Math.random() < dt * 8) camShake = Math.max(camShake, .25);
      const tgt = other(RAM.who), [tx, tz] = posOf(tgt);
      if (!RAM.hit && aliveOf(tgt) && Math.hypot(tx - me.x, tz - me.z) < 2.8) { RAM.hit = 1; dmgTo(tgt, RAM.who === 'p1' ? 62 : 55, me.x - Math.sin(RAM.a) * 2, me.z - Math.cos(RAM.a) * 2, true); boom(tx, 1.5, tz, 0xb89a80, 50); flash(.5); hitstop = Math.max(hitstop, .15); camShake = 1.1; SND.bigboom(); }
      if (RAM.t >= RAM.dur || RAM.hit && RAM.t > RAM.dur * .6) { if (RAM.who === 'p1') { if (player.st === 'ram') player.st = 'idle'; } else if (boss.st === RAMST) { boss.st = 0; boss.cd = 1.2; } RAM = null; }
    }
  };
  const clearRam = () => { if (RAM) { if (RAM.who === 'p1' && player.st === 'ram') player.st = 'idle'; if (RAM.who === 'p2' && boss.st === RAMST) boss.st = 0; RAM = null; } };

  // ===== 火鳳凰降臨（火箭商人絕招）：0–0.55s 飛上天 → 0.55–1s 紅圈跟目標 → 1–1.3s 俯衝 → 7.5m 大爆炸 =====
  const PHXST = 24, PHX_R = 10;
  let PHX = null;
  const phxMat = (c, o = .95) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const mkWarnRing = () => new THREE.Mesh(new THREE.RingGeometry(PHX_R - .55, PHX_R, 44).rotateX(-Math.PI / 2), phxMat(0xff2818, .7));
  const phxFx = [];   // 爆炸後續效果（火球、焦痕），host/guest 共用
  const stepPhxFx = (dt) => {
    for (let i = phxFx.length - 1; i >= 0; i--) {
      const f = phxFx[i]; f.t += dt; const k = Math.min(1, f.t / f.dur);
      if (f.kind === 'ball') { f.m.scale.setScalar(lerp(.5, PHX_R, k)); f.m.material.opacity = .9 * (1 - k); }
      else if (f.kind === 'scorch') f.m.material.opacity = .55 * (1 - k);
      if (f.t >= f.dur) { scene.remove(f.m); phxFx.splice(i, 1); }
    }
  };
  const phxBoom = (x, z) => {   // 大爆炸視效（host 同 guest 都咁樣砌）
    boom(x, 1.5, z, 0xff7020, 200);
    ring(x, z, PHX_R, 0xff9040, .7); setTimeout(() => ring(x, z, PHX_R, 0xffd090, .7), 130); setTimeout(() => ring(x, z, PHX_R, 0xfff0c0, .7), 260);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), phxMat(0xffa030, .95)); ball.position.set(x, 1, z); scene.add(ball); phxFx.push({ m: ball, t: 0, dur: .5, kind: 'ball' });
    const sc = new THREE.Mesh(new THREE.CircleGeometry(PHX_R * .8, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x140b06, transparent: true, opacity: .55, depthWrite: false, fog: false })); sc.position.set(x, .06, z); scene.add(sc); phxFx.push({ m: sc, t: 0, dur: 2, kind: 'scorch' });
  };
  const castPhx = (who) => {
    const [x, z] = posOf(who), [tx0, tz0] = posOf(other(who)), a = Math.atan2(tx0 - x, tz0 - z);
    const m = mkSpaceRocket(); m.scale.setScalar(2.2); m.position.set(x + Math.sin(a), 1, z + Math.cos(a)); m.rotation.set(-Math.PI / 2, 0, 0); scene.add(m);
    PHX = { who, t: 0, x0: x + Math.sin(a), z0: z + Math.cos(a), tx: tx0, tz: tz0, ring: null, boom: 0, m, rel: 0 };
    camShake = Math.max(camShake, .8); SND.musou();
    if (who === 'p1') { player.st = 'phoenix'; player.t = 0; player.move = null; player.inv = Math.max(player.inv, .5); }
    else { boss.st = PHXST; boss.t = 0; }
    if (D.net === 'host') netSend({ t: 'fx', k: 'phx', who, ph: 0 });
  };
  const stepPhx = (rdt) => {
    stepPhxFx(rdt);
    if (!PHX) return;
    PHX.t += rdt;
    if (!PHX.rel && PHX.t >= .5) {   // 放箭 0.5 秒就放返個施法者；火箭自己飛埋，中咗招都照炸
      PHX.rel = 1;
      if (PHX.who === 'p1') { if (player.st === 'phoenix') player.st = 'idle'; }
      else if (boss.st === PHXST) { boss.st = 0; boss.cd = 1.4; }
    }
    const rm = PHX.m;
    if (PHX.t < 1.4) {   // 上天：慢慢升（1→18m ease-in-out），尾部噴煙
      const k = PHX.t / 1.4, e = k * k * (3 - 2 * k); rm.position.set(PHX.x0, 1 + 17 * e, PHX.z0); rm.rotation.set(-Math.PI / 2, 0, 0);
      for (let i = 0; i < 4; i++) emit(rm.position.x + rand(-.5, .5), rm.position.y - 1.6 + rand(0, .8), rm.position.z + rand(-.5, .5), rand(-1, 1), -rand(2, 5), rand(-1, 1), rand(.3, .6), rand(.8, 1.5), Math.random() < .5 ? 0xff8030 : 0x606060, 6, 0);
    } else if (PHX.t < 2.2) {   // 空中瞄準：轉頭向下，紅圈跟目標，2.2 秒鎖死
      rm.position.set(PHX.x0, 18, PHX.z0);
      const [tx, tz] = posOf(other(PHX.who)); PHX.tx = tx; PHX.tz = tz;
      rm.lookAt(tx, 0, tz);
      if (!PHX.ring) { PHX.ring = mkWarnRing(); scene.add(PHX.ring); }
      PHX.ring.position.set(tx, .12, tz); PHX.ring.material.opacity = .5 + .3 * Math.sin(PHX.t * 30);
    } else if (PHX.t < 2.6) {   // 俯衝：火尾
      const k = (PHX.t - 2.2) / .4;
      rm.position.set(lerp(PHX.x0, PHX.tx, k), 18 * (1 - k), lerp(PHX.z0, PHX.tz, k)); rm.lookAt(PHX.tx, 0, PHX.tz);
      for (let i = 0; i < 6; i++) { const a = Math.random() * TAU; emit(rm.position.x + rand(-.6, .6), rm.position.y + rand(0, 1.5), rm.position.z + rand(-.6, .6), Math.cos(a) * rand(1, 4), rand(1, 4), Math.sin(a) * rand(1, 4), rand(.3, .6), rand(1, 1.8), Math.random() < .6 ? 0xffa030 : 0xff5018, -2, 0); }
    } else {   // 落地爆
      if (rm) { scene.remove(rm); PHX.m = null; }
      if (PHX.ring) { scene.remove(PHX.ring); PHX.ring = null; }
      if (!PHX.boom) {
        PHX.boom = 1; phxBoom(PHX.tx, PHX.tz);
        const [tx, tz] = posOf(other(PHX.who));
        if (Math.hypot(tx - PHX.tx, tz - PHX.tz) < PHX_R && aliveOf(other(PHX.who))) dmgTo(other(PHX.who), PHX.who === 'p1' ? 150 : 130, PHX.tx, PHX.tz, true);
        flash(.7); camShake = 1.6; hitstop = Math.max(hitstop, .2); SND.bigboom();
        if (D.net === 'host') netSend({ t: 'fx', k: 'phx', who: PHX.who, ph: 1, x: +PHX.tx.toFixed(2), z: +PHX.tz.toFixed(2) });
      }
      if (PHX.t > 2.85) PHX = null;   // 埋尾（施法者一早放返咗）
    }
  };
  const clearPhx = () => { if (!PHX) return; if (PHX.ring) scene.remove(PHX.ring); if (PHX.m) scene.remove(PHX.m); if (PHX.who === 'p1' && player.st === 'phoenix') player.st = 'idle'; if (PHX.who === 'p2' && boss.st === PHXST) boss.st = 0; PHX = null; };

  const FIELD = {
    vortex: { life: 2.4, radius: 8.5, color: 0xffad63, damage: 8 },
    temple: { life: 2.85, radius: 4.2, color: 0xffcb56, damage: 11 },
  };
  const fields = {}, fieldMeshes = {};
  const LIGHT_DASH = { interval: .16, passes: 4, range: 22, reach: 1.6, damage: 15 };
  const fieldImmune = (tgt) => tgt === 'p2' ? bossImmune() : player.inv > 0 || player.st === 'musou';
  const timeWarp = document.createElement('div');
  timeWarp.style.cssText = 'position:fixed;inset:0;z-index:3;pointer-events:none;display:none;background:radial-gradient(ellipse at center,transparent 30%,#335dff45 70%,#9ef5ffb0 100%),linear-gradient(110deg,#87f9ff40,transparent 42%,transparent 64%,#556dff50)';
  document.body.appendChild(timeWarp);
  const ghostMap = ctex(96, 96, c => {
    c.translate(9, 0);
    c.fillStyle = '#b6f8ff';
    c.beginPath(); c.arc(51, 22, 10, 0, TAU); c.fill();
    c.strokeStyle = '#b6f8ff'; c.lineCap = 'round'; c.lineJoin = 'round';
    c.lineWidth = 13; c.beginPath(); c.moveTo(47, 36); c.lineTo(35, 57); c.stroke();
    c.lineWidth = 7; c.beginPath();
    c.moveTo(45, 36); c.lineTo(54, 45); c.lineTo(69, 37);
    c.moveTo(43, 39); c.lineTo(28, 41); c.lineTo(17, 31);
    c.moveTo(35, 56); c.lineTo(49, 69); c.lineTo(66, 65);
    c.moveTo(35, 56); c.lineTo(24, 71); c.lineTo(9, 76); c.stroke();
  });
  const streakGeo = new THREE.BoxGeometry(1, 1, 1);
  const mkLightDash = () => {
    const g = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i < 2 ? 0xe4ffff : 0x419eff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      g.add(new THREE.Mesh(streakGeo, mat));
    }
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: ghostMap, color: 0x8edaff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.scale.set(2, 2, 1); g.add(m);
    }
    scene.add(g); return g;
  };
  const drawLightDash = (g, a) => {
    const dx = a.x - a.sx, dz = a.z - a.sz, len = Math.hypot(dx, dz), n = len || 1;
    for (let i = 0; i < 7; i++) {
      const m = g.children[i], side = (i - 3) * .22, k = .48 + i * .035;
      m.position.set(a.sx + dx * k + dz / n * side, .58 + i * .13, a.sz + dz * k - dx / n * side);
      m.rotation.y = Math.atan2(dx, dz);
      m.scale.set(i < 2 ? .13 : .055, i < 2 ? .12 : .045, Math.max(.01, len * (.95 - i * .065)));
      m.material.opacity = i < 2 ? .95 : .6;
    }
    for (let i = 0; i < 5; i++) {
      const m = g.children[7 + i], k = (i + 1) / 7;
      m.position.set(a.sx + dx * k, 1.08, a.sz + dz * k);
      m.material.opacity = Math.min(1, len / 3) * (.15 + i * .075);
    }
  };
  const aimLightDash = (a, who, p) => {
    const [x, z, yaw] = posOf(who), dx = p.x - x, dz = p.z - z, dist = Math.hypot(dx, dz);
    const ux = dist > .01 ? dx / dist : Math.sin(yaw), uz = dist > .01 ? dz / dist : Math.cos(yaw);
    const reach = Math.min(dist + 5.5, LIGHT_DASH.range);
    Object.assign(a, { x, z, sx: x, sz: z, ex: clamp(x + ux * reach, -ARENA + 2, ARENA - 2), ez: clamp(z + uz * reach, -ARENA + 2, ARENA - 2), yaw: Math.atan2(ux, uz), elapsed: 0, hit: false });
  };
  const stepLightDash = (who, a, dt) => {
    const tgt = other(who), p = tgt === 'p1' ? player : boss, caster = who === 'p1' ? player : boss;
    if (!D.on || !aliveOf(who) || !aliveOf(tgt) || (who === 'p1' ? caster.st === 'hurt' || caster.st === 'frozen' : [4, 5, FRZ].includes(caster.st))) {
      delete fields[who]; return;
    }
    while (dt > 1e-9 && D.on && aliveOf(tgt)) {
      if (a.elapsed >= LIGHT_DASH.interval - 1e-9) {
        if (++a.pass >= LIGHT_DASH.passes) { delete fields[who]; return; }
        aimLightDash(a, who, p);
      }
      const step = Math.min(dt, LIGHT_DASH.interval - a.elapsed), x = a.x, z = a.z;
      a.elapsed += step; a.t -= step; dt -= step;
      const k = a.elapsed / LIGHT_DASH.interval;
      a.x = lerp(a.sx, a.ex, k); a.z = lerp(a.sz, a.ez, k);
      Object.assign(caster, { x: a.x, z: a.z, yaw: a.yaw });
      const dx = a.x - x, dz = a.z - z, u = clamp(((p.x - x) * dx + (p.z - z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if (!a.hit && Math.hypot(p.x - x - dx * u, p.z - z - dz * u) <= LIGHT_DASH.reach) {
        a.hit = true;
        if (fieldImmune(tgt)) continue;
        chipDmg(tgt, LIGHT_DASH.damage, x, z);
        ring(p.x, p.z, 1.4, 0x8edaff, .18); camShake = Math.max(camShake, .22);
        SND.hit(1, false);
      }
    }
  };
  const fieldRing = new THREE.TorusGeometry(1, .024, 8, 48);
  const horizonRadius = 1.9, horizonHeight = 2.65, holeMotes = 80;
  const mkBlackHole = () => {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(horizonRadius, 32, 20), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, toneMapped: false }));
    core.position.y = horizonHeight; g.add(core);
    const disk = new THREE.Mesh(new THREE.PlaneGeometry(12.8, 12.8), new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 } },
      vertexShader: `varying vec2 p; void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
        varying vec2 p;
        uniform float t;
        void main(){
          float r=length(p), a=atan(p.y,p.x);
          float edge=smoothstep(.30,.36,r)*(1.-smoothstep(.54,.99,r));
          float s=.5+.5*sin(39.*r-6.*a+8.*t+1.3*sin(a*5.+r*17.-t*4.));
          float fine=.5+.5*sin(143.*r+3.*a-11.*t);
          float hot=exp(-10.*max(0.,r-.36));
          float light=edge*(.22+.55*s+.16*fine)*(.66+.34*cos(a-.6));
          gl_FragColor=vec4(mix(vec3(1.,.20,.018),vec3(1.,.97,.79),hot), light*(.6+.95*hot));
        }`,
      side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    disk.position.y = horizonHeight; g.add(disk);
    const haloMap = ctex(256, 256, (c, w) => {
      const r = w / 2, glow = c.createRadialGradient(r, r, 0, r, r, r);
      glow.addColorStop(.65, '#ffe3a500'); glow.addColorStop(.71, '#fff7d8');
      glow.addColorStop(.745, '#ff9b48b0'); glow.addColorStop(.98, '#ff470000');
      c.fillStyle = glow; c.fillRect(0, 0, w, w);
    });
    const photon = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloMap, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    photon.position.y = horizonHeight; photon.scale.setScalar(horizonRadius * 2 / .69); g.add(photon);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(holeMotes * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffaa5b, size: .12, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false }));
    dust.frustumCulled = false; g.add(dust);
    const reach = new THREE.Mesh(fieldRing, new THREE.MeshBasicMaterial({ color: 0xe78243, transparent: true, opacity: .4, depthWrite: false }));
    reach.rotation.x = -Math.PI / 2; reach.position.y = .06; reach.scale.setScalar(FIELD.vortex.radius); g.add(reach);
    Object.assign(g.userData, { disk, photon, dust, reach });
    scene.add(g); return g;
  };
  const drawBlackHole = (g, t) => {
    const { disk, photon, dust, reach } = g.userData;
    disk.rotation.set(-1.04, 0, t * .34);
    disk.material.uniforms.t.value = t;
    photon.material.opacity = .85 + .12 * Math.sin(t * 5);
    reach.material.opacity = .32 + .1 * Math.sin(t * 8);
    const pos = dust.geometry.attributes.position;
    for (let i = 0; i < holeMotes; i++) {
      const k = 1 - (i / holeMotes + t * .6) % 1, r = horizonRadius + k * (FIELD.vortex.radius - horizonRadius), a = i * 2.4 + 3.1 * t + (1 - k) * 3.5;
      pos.setXYZ(i, r * Math.cos(a), horizonHeight + k * (Math.sin(i * 1.7) * 1.15 - .5), r * Math.sin(a));
    }
    pos.needsUpdate = true;
  };
  const TEMPLE = { windup: .82, interval: .38, pulses: 5, coins: 44 };
  const templeBounds = new THREE.Box3(new THREE.Vector3(-6.5, 0, -4.4), new THREE.Vector3(6.5, 7.32, 4.4));
  const templeOverlaps = (bx, bz, yaw, x, z) => {
    const dx = x - bx, dz = z - bz, c = Math.cos(yaw), s = Math.sin(yaw);
    return Math.abs(c * dx - s * dz) < 7.25 && Math.abs(s * dx + c * dz) < 5.15;
  };
  const templeEye = new THREE.Vector3(), templeTarget = new THREE.Vector3(), templeHit = new THREE.Vector3(), templeRay = new THREE.Ray();
  const templeBlocks = (building, eye, fighter, bx, bz) => {
    if (templeOverlaps(bx, bz, building.rotation.y, fighter.x, fighter.z)) return true;
    building.worldToLocal(templeEye.copy(eye));
    for (const y of [.25, 1.2, 2.2]) {
      building.worldToLocal(templeTarget.set(fighter.x, fighter.y + y, fighter.z));
      templeRay.origin.copy(templeEye);
      templeRay.direction.subVectors(templeTarget, templeEye).normalize();
      if (templeBounds.containsPoint(templeEye) ||
          (templeRay.intersectBox(templeBounds, templeHit) && templeEye.distanceToSquared(templeHit) < templeEye.distanceToSquared(templeTarget))) return true;
    }
    return false;
  };
  const beforeTempleRender = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, drawnScene, view, ...args) {
    beforeTempleRender.call(this, renderer, drawnScene, view, ...args);
    for (const who of ['p1', 'p2']) {
      const g = fieldMeshes[who + 'temple'];
      if (!g?.visible) continue;
      const { building } = g.userData, bx = g.position.x + building.position.x, bz = g.position.z + building.position.z;
      building.visible = ![player, boss].some(f => templeBlocks(building, view.position, f, bx, bz));
    }
  };
  const mkTemple = () => {
    const g = new THREE.Group(), building = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: 0xf2a92a, metalness: .44, roughness: .31, emissive: 0x6f3105, emissiveIntensity: .24 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xffcf63, metalness: .38, roughness: .35, emissive: 0x814005, emissiveIntensity: .28 });
    const stone = new THREE.BoxGeometry(1, 1, 1);
    const block = (x, y, z, w, h, d, mat = gold) => {
      const m = new THREE.Mesh(stone, mat); m.position.set(x, y, z); m.scale.set(w, h, d); building.add(m);
    };
    block(0, .22, 0, 13, .44, 8.8);
    block(0, .63, 0, 12.2, .38, 8.2);
    block(0, 1, 0, 11.4, .36, 7.6);
    block(0, 2.96, -1.7, 8.8, 3.56, 3.2);
    const column = new THREE.CylinderGeometry(.29, .43, 3.55, 12);
    for (const z of [-2.9, 2.9]) for (const x of [-4.9, -2.95, -.98, .98, 2.95, 4.9]) {
      const m = new THREE.Mesh(column, trim); m.position.set(x, 3.03, z); building.add(m);
      block(x, 1.32, z, .98, .28, .98, trim);
      block(x, 4.78, z, .91, .31, .91, trim);
    }
    block(0, 5.08, 0, 11.5, .56, 7.5, trim);
    const profile = new THREE.Shape();
    profile.moveTo(-6, 0); profile.lineTo(0, 1.95); profile.lineTo(6, 0); profile.closePath();
    const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: 7.8, bevelEnabled: false }), gold);
    roof.position.set(0, 5.37, -3.9); building.add(roof);
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.9), new THREE.MeshBasicMaterial({ color: 0xffd461, side: THREE.DoubleSide }));
    portal.position.set(0, 2.63, -.085); building.add(portal);
    const mark = new THREE.Mesh(fieldRing, new THREE.MeshBasicMaterial({ color: 0xffcd53, transparent: true, depthWrite: false }));
    mark.rotation.x = -Math.PI / 2; mark.position.y = .07; mark.scale.setScalar(FIELD.temple.radius);
    const coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(.23, .23, .075, 10), new THREE.MeshBasicMaterial({ color: 0xffcf47 }), TEMPLE.coins);
    coins.frustumCulled = false; coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < TEMPLE.coins; i++) coins.setColorAt(i, new THREE.Color(i % 4 === 0 ? 0xfff3ba : i % 3 === 0 ? 0xf9a320 : 0xffd456));
    g.add(building, mark, coins);
    Object.assign(g.userData, { building, mark, coins, portal, coinPose: new THREE.Object3D() });
    scene.add(g); return g;
  };
  const drawTemple = (g, a, t) => {
    const { building, mark, coins, portal, coinPose } = g.userData;
    const rise = clamp(t / TEMPLE.windup, 0, 1), sink = clamp((FIELD.temple.life - t) / .32, 0, 1);
    const attackT = t - TEMPLE.windup + .34;
    const attack = attackT >= 0 && attackT <= TEMPLE.interval * TEMPLE.pulses + .22;
    building.position.set(a.bx - a.x, -7.6 * (1 - (1 - (1 - rise) ** 2) * sink), a.bz - a.z);
    building.rotation.y = a.yaw;
    portal.material.color.setHex(attack ? 0xffefb2 : 0xffb73b);
    mark.material.opacity = .48 + .25 * Math.sin(t * 16);
    coins.visible = attack;
    if (!attack) return;
    for (let i = 0; i < TEMPLE.coins; i++) {
      const k = (attackT * 1.8 + i * .173) % 1, angle = i * 2.39996, r = FIELD.temple.radius * .92 * Math.sqrt((i + 1) / TEMPLE.coins);
      const sx = building.position.x + Math.sin(a.yaw) * 3.8, sz = building.position.z + Math.cos(a.yaw) * 3.8;
      coinPose.position.set(lerp(sx, Math.cos(angle) * r, k), lerp(building.position.y + 4.4, .12, k) + Math.sin(k * Math.PI) * 4.8, lerp(sz, Math.sin(angle) * r, k));
      coinPose.rotation.set(t * 8 + i, angle, t * 4 + i);
      coinPose.updateMatrix(); coins.setMatrixAt(i, coinPose.matrix);
    }
    coins.instanceMatrix.needsUpdate = true;
  };
  const drawFields = (active) => {
    let warp = 0;
    for (const m of Object.values(fieldMeshes)) m.visible = false;
    for (const who of ['p1', 'p2']) {
      const a = active[who], spec = (who === 'p1' ? F1() : F2())?.spec, f = FIELD[spec];
      if (!a) continue;
      if (spec === 'relativity' && a.sx != null) {
        const key = who + spec, g = fieldMeshes[key] || (fieldMeshes[key] = mkLightDash());
        g.visible = true;
        drawLightDash(g, a);
        warp = Math.max(warp, Math.min(1, (LIGHT_DASH.passes * LIGHT_DASH.interval - a.t) * 16, a.t * 12));
        continue;
      }
      if (!f || (spec === 'temple' && a.bx == null)) continue;
      const key = who + spec, g = fieldMeshes[key] || (fieldMeshes[key] = spec === 'vortex' ? mkBlackHole() : mkTemple()), t = f.life - a.t;
      g.visible = true; g.position.set(a.x, 0, a.z);
      if (spec === 'vortex') drawBlackHole(g, t);
      else drawTemple(g, a, t);
    }
    timeWarp.style.display = warp > 0 ? 'block' : 'none';
    timeWarp.style.opacity = warp * .65;
  };
  const castField = (who, spec, x, z, tx, tz) => {
    if (spec === 'relativity') {
      const a = fields[who] = { pass: 0, t: LIGHT_DASH.passes * LIGHT_DASH.interval };
      aimLightDash(a, who, who === 'p1' ? boss : player);
      SND.musou(); ring(x, z, 2.2, 0x95dcff, .32);
      return;
    }
    const f = FIELD[spec], d = Math.hypot(x - tx, z - tz) || 1, offset = spec === 'vortex' ? Math.min(d * .5, 2.1) : 0;
    fields[who] = { t: f.life, x: tx + (x - tx) / d * offset, z: tz + (z - tz) / d * offset, tick: 0 };
    if (spec === 'temple') {
      const yaw = Math.hypot(tx - x, tz - z) > .01 ? Math.atan2(tx - x, tz - z) : posOf(who)[2];
      const ux = Math.sin(yaw), uz = Math.cos(yaw);
      const mx = ARENA - Math.abs(uz) * 6.5 - Math.abs(ux) * 4.4;
      const mz = ARENA - Math.abs(ux) * 6.5 - Math.abs(uz) * 4.4;
      let bx, bz;
      for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
        const a = yaw + turn * Math.PI / 4;
        bx = clamp(x - Math.sin(a) * 7.1, -mx, mx);
        bz = clamp(z - Math.cos(a) * 7.1, -mz, mz);
        if (!templeOverlaps(bx, bz, yaw, x, z) && !templeOverlaps(bx, bz, yaw, tx, tz)) break;
      }
      Object.assign(fields[who], { bx, bz, yaw });
    }
    SND.musou(); ring(tx, tz, f.radius, f.color, .55);
  };
  const stepFields = (dt) => {
    const pulse = .4, eps = 1e-9;
    for (const [who, a] of Object.entries(fields)) {
      const spec = (who === 'p1' ? F1() : F2()).spec;
      if (spec === 'relativity') { stepLightDash(who, a, dt); continue; }
      const activeDt = Math.min(dt, a.t);
      a.t -= dt;
      const expired = a.t <= eps;
      if (expired) delete fields[who];
      const f = FIELD[spec];
      const tgt = other(who), p = tgt === 'p1' ? player : boss;
      if (!aliveOf(tgt)) continue;
      const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz);
      if (spec === 'temple') {
        const elapsed = f.life - a.t;
        while (D.on && aliveOf(tgt) && a.tick < TEMPLE.pulses && elapsed + eps >= TEMPLE.windup + a.tick * TEMPLE.interval) {
          a.tick++;
          ring(a.x, a.z, f.radius, f.color, .29);
          if (d >= f.radius || fieldImmune(tgt)) continue;
          chipDmg(tgt, f.damage, a.x, a.z);
          camShake = Math.max(camShake, .17);
          SND.hit(1, false);
        }
        continue;
      }
      if (d >= f.radius) { a.tick = 0; continue; }
      if (spec === 'vortex' && d > .02) {
        const pull = Math.min(d, 5.5 * activeDt) / d; p.x += dx * pull; p.z += dz * pull;
      }
      a.tick += activeDt;
      while (aliveOf(tgt) && a.tick >= pulse + (expired ? eps : -eps)) {
        a.tick -= pulse;
        chipDmg(tgt, f.damage, a.x, a.z);
        ring(p.x, p.z, 1.2, f.color, .23);
      }
    }
    drawFields(fields);
  };
  const clearFields = () => { delete fields.p1; delete fields.p2; drawFields(fields); };

  // ---- 放絕招 ----
  D.FIGHTERS = FIGHTERS; D.state = () => ({ pr: PR.length, wall: W && W.who, wallBy: W && W.by, wallT: W && +W.t.toFixed(1), ram: RAM && RAM.who, fields: Object.keys(fields).length });
  const busy = (who) => (RAM && RAM.who === who) || (W && W.by === who) || (PHX && PHX.who === who) || fields[who] || PR.some((o) => o.who === who);
  const cast = (who) => {
    const F = who === 'p1' ? F1() : F2(); if (!F) return;
    const [x, z] = posOf(who), [tx, tz] = posOf(other(who)), a = Math.atan2(tx - x, tz - z);
    banner(`${F.name}${T('：', ': ')}${F.specName}`, F.col, who === 'p2'); if (who === 'p1') flash(.35);
    if (D.net === 'host') netSend({ t: 'fx', k: 'cast', who });
    switch (F.spec) {
      case 'rocket': castPhx(who); break;
      case 'chips': for (let k = 0; k < 28; k++) {   // 28 塊晶片連環射出，每塊 3 傷害
        const b = a + rand(-1.5, 1.5), y0 = rand(.7, 2.1);
        shoot({ kind: 'chip', who, m: mkChip(), x: x + Math.sin(b) * 1.4, y: y0, y0, z: z + Math.cos(b) * 1.4, a: b, sp: rand(14, 18), turn: 3.8, life: 3, dmg: 3, r: 1.2, big: false, delay: .1 + k * .07 }); } break;
      case 'wall': castWall(who); break;
      case 'ram': castRam(who); break;
      case 'relativity': case 'vortex': case 'temple': castField(who, F.spec, x, z, tx, tz); break;
    }
  };
  D.cast = cast;

  // ===== 同機 2P（#2p=1 或標題剔「雙人同機」）：P2 用方向鍵 + 1/2/3/0（或 , . / Enter）操控對手 =====
  D.two = Q.get('2p') === '1'; D.m2 = 0; D.net = null;   // net: 'host' | 'guest'（網上對戰）
  const P2K = { atk: ['1', ','], dash: ['2', '.'], dodge: ['3', '/'], spec: ['0', 'enter'] };
  const P2IN = { atk: 0, dash: 0, dodge: 0, spec: 0 };

  // ===== 鏡頭縮放（單挑先開）：wheel / = - 鍵 / 右上 ＋－ 掣 =====
  window.CAM_ZOOM = 1; window.CAM_ZOOM_ON = true;
  let camZoomT = 1;
  const zoomTo = (f) => { camZoomT = clamp(camZoomT * f, .55, 1.8); };
  addEventListener('wheel', (e) => { if (window.CAM_ZOOM_ON && GAME.state === 'play') zoomTo(e.deltaY > 0 ? 1.1 : 1 / 1.1); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (!window.CAM_ZOOM_ON || GAME.state !== 'play') return;
    const k = e.key; if (k === '=' || k === '+') { zoomTo(1 / 1.12); e.preventDefault(); }
    else if (k === '-' || k === '_') { zoomTo(1.12); e.preventDefault(); }
  });
  const dz = document.createElement('div'); dz.id = 'dzoom';
  dz.style.cssText = 'position:fixed;right:14px;top:168px;display:flex;flex-direction:column;gap:6px;z-index:6';
  for (const [t, f, id] of [['＋', 1 / 1.25, 'dzin'], ['－', 1.25, 'dzout']]) {
    const b = document.createElement('button'); b.id = id; b.textContent = t;
    b.style.cssText = 'width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.5);background:rgba(20,20,30,.55);color:#fff;font-size:18px;font-weight:900;cursor:pointer;touch-action:manipulation';
    b.onclick = () => zoomTo(f); dz.appendChild(b);
  }
  document.body.appendChild(dz);
  // ---- 返回主頁（角色選擇畫面）：對戰中喺縮放掣隔籬；完場畫面喺「再戰」隔籬 ----
  const goHome = (ask) => { if (ask && !confirm(T('返回主頁？', 'Back to the main page?'))) return; try { netDisconnect(); } catch (e) {} location.reload(); };
  { const st = document.createElement('style'); st.textContent = '#dhome{display:none;position:fixed;right:56px;top:168px;z-index:6;width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.5);background:rgba(20,20,30,.55);color:#fff;font-size:17px;cursor:pointer;padding:0;touch-action:manipulation}body.playing #dhome{display:block}'; document.head.appendChild(st);
    const b = document.createElement('button'); b.id = 'dhome'; b.textContent = '🏠'; b.title = T('返回主頁', 'Main page'); b.setAttribute('aria-label', b.title); b.onclick = () => goHome(true); document.body.appendChild(b);
    const o = document.createElement('button'); o.id = 'dhome2'; o.textContent = T('返回主頁', 'MAIN PAGE'); o.onclick = () => goHome(false); $('over').appendChild(o); }
  const NKEY = { atk: 'a', dash: 'd', dodge: 'o', spec: 's' };   // guest 數字鍵 → input counters
  addEventListener('keydown', (e) => {
    if (e.repeat) return; const k = e.key.toLowerCase();
    if (D.net === 'guest') { for (const n in P2K) if (P2K[n].includes(k) && GAME.state === 'play') { NET.c[NKEY[n]]++; sendIn(); } return; }
    if (!D.two || D.net === 'host') return;   // host 嘅 1/2/3/0 唔應該郁到遠端 P2
    for (const n in P2K) if (P2K[n].includes(k)) { P2IN[n] = 1; if (GAME.state === 'play') e.preventDefault(); }
  });
  const ARROWS = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'];
  const rm0 = readMove;
  readMove = function () {   // 同機 2P 時方向鍵唔再郁 P1；網上對戰 P1 照常用晒成個鍵盤
    if (!D.two || D.net) return rm0();
    const sv = ARROWS.map((k) => keys[k]); for (const k of ARROWS) keys[k] = false; rm0(); ARROWS.forEach((k, i) => { keys[k] = sv[i]; });
  };
  const p2move = () => {
    if (D.net === 'host') return Date.now() - NET.mvAt < 350 ? NET.mv : null;
    const mx = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0), my = (keys.arrowup ? 1 : 0) - (keys.arrowdown ? 1 : 0); if (!mx && !my) return null; const [cf, cz] = fwd(camYaw); const wx = cf * my - cz * mx, wz = cz * my + cf * mx, L = Math.hypot(wx, wz); return [wx / L, wz / L];
  };

  // ===== 網上對戰 network state / UI / snapshot renderer =====
  const NET = { role: null, ws: null, peer: false, code: '', hostF: null, guestF: null, c: { a: 0, d: 0, o: 0, s: 0 }, seen: { a: 0, d: 0, o: 0, s: 0 }, queue: { atk: 0, dash: 0, dodge: 0, spec: 0 }, mv: null, mvAt: 0, snap: null, lastSnap: 0, lastIn: '', lastInAt: 0, fxMeshes: new Map(), ping: 0, lastPing: 0, can: false, retrying: false, lost: null };
  D.NET = NET;
  // 網上對戰唔可以俾 blur/visibilitychange/P/Esc 暫停 —— 主機一停對家都會卡住
  const onlineLive = () => !!NET.role && (NET.peer || GAME.state === 'play');
  const sp0 = setPause;
  setPause = function (v) { if (v && onlineLive()) return; return sp0(v); };
  const netSend = (obj) => { if (NET.ws && NET.ws.readyState === WebSocket.OPEN) { try { NET.ws.send(JSON.stringify(obj)); } catch (e) {} } };
  const worldMove = () => { const mx = IN.mx || 0, my = IN.my || 0; if (!mx && !my) return null; const [cf, cz] = fwd(camYaw), wx = cf * my - cz * mx, wz = cz * my + cf * mx, n = Math.hypot(wx, wz) || 1; return [wx / n, wz / n]; };
  function sendIn(force = false) {
    if (NET.role !== 'guest' || GAME.state !== 'play') return;
    const mv = worldMove(), key = JSON.stringify([mv && mv.map(v => +v.toFixed(2)), NET.c]);
    if (force || key !== NET.lastIn || Date.now() - NET.lastInAt >= 100) { netSend({ t: 'in', mv, ...NET.c }); NET.lastIn = key; NET.lastInAt = Date.now(); }
  }
  const snapshot = () => ({
    t: 'snap', p: { x: player.x, y: player.y, z: player.z, yaw: player.yaw, st: player.st, tm: player.t, anim: player.move && player.move.anim, dur: player.move && player.move.dur, runT: player.runT, vy: player.vy, inv: player.inv, hp: player.hp, max: player.max, mus: player.musou, flash: player.flash, kx: player.kx, kz: player.kz, dodgeX: player.dodgeX, dodgeZ: player.dodgeZ },
    b: { x: boss.x, y: boss.y, z: boss.z, yaw: boss.yaw, st: boss.st, tm: boss.t, walkT: boss.walkT || 0, vx: boss.vx, vz: boss.vz, vy: boss.vy, hp: boss.hp, max: boss.max, flash: boss.flash, alive: boss.alive, spawned: boss.spawned, cd: boss.cd, poise: boss.poise },
    d: { round: D.round, p1: D.p1, p2: D.p2, t: D.t, on: D.on, ending: D.ending, m2: D.m2, m1: player.musou, camShake, hurtFlash, gt: GAME.t, phx: PHX && PHX.m ? { x: +PHX.m.position.x.toFixed(2), y: +PHX.m.position.y.toFixed(2), z: +PHX.m.position.z.toFixed(2), rx: +PHX.m.rotation.x.toFixed(2), ry: +PHX.m.rotation.y.toFixed(2) } : null },
    fx: { pr: PR.map(o => ({ id: o.netId, kind: o.kind, x: o.x, y: o.y, z: o.z, a: o.a, delay: o.delay || 0 })), wall: W && { x: W.x, z: W.z, t: W.t }, ram: RAM && { who: RAM.who, t: RAM.t, x: posOf(RAM.who)[0], z: posOf(RAM.who)[1] }, fields }
  });
  let netFxId = 0;
  // PR mesh snapshots use stable IDs across packets.
  const netSocket = (role, code) => {
    const old = NET.ws;   // 一個 client 一條線：舊線即刻斷開兼拆晒啲 handler，免得舊房訊息搞亂新局
    if (old) { old.onopen = old.onmessage = old.onerror = old.onclose = null; try { old.close(); } catch (e) {} }
    const base = Q.get('ws') || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
    const u = new URL(base, location.href); u.searchParams.set('r', code); u.searchParams.set('role', role);
    const ws = new WebSocket(u.href); NET.ws = ws; NET.role = role; NET.code = code; NET.peer = false; NET.retrying = false;
    ws.onopen = () => { if (NET.ws !== ws) return; NET.can = true; if (role === 'host') { NET.hostF = null; NET.guestF = null; } renderNetUI(); };
    ws.onmessage = e => { if (NET.ws !== ws) return; let m; try { m = JSON.parse(e.data); } catch (err) { return; } onNetMessage(m); };
    ws.onerror = () => { if (NET.ws !== ws) return; if (!NET.retrying && !NET.peer && NET.role) showNetError(T('連線失敗，請檢查網絡後再試。', 'Connection failed. Check your network and try again.')); };
    ws.onclose = () => { if (NET.ws !== ws) return; NET.can = false; if (NET.retrying) return; if (NET.role && NET.peer && GAME.state === 'play') showDisconnect(); else if (NET.role && !NET.peer) netDisconnect(); };
    return ws;
  };
  const netDisconnect = () => { NET.role = null; NET.peer = false; NET.hostF = NET.guestF = null; NET.code = ''; D.net = null; D.two = false; if (NET.ws) { const w = NET.ws; NET.ws = null; w.onopen = w.onmessage = w.onerror = w.onclose = null; w.close(); } bgStop(); renderNetUI(); };
  const netHostPick = k => { NET.hostF = k; renderNetUI(); if (NET.guestF) startNetMatch(); };
  const netGuestPick = k => { NET.guestF = k; netSend({ t: 'hello', f: k }); renderNetUI(); };
  // 背景 tick：window 俾人遮住/最小化嗰陣 rAF 會停，用 Worker timer 代打 GAME.step
  let bgw = null, lastRafStep = 0, lastBgStep = 0, bgStepping = false;
  function bgStart() {
    if (bgw) return;
    try {
      bgw = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' })));
      bgw.onmessage = () => {
        if (!NET.role || GAME.state !== 'play') return;
        const now = performance.now();
        if (now - lastRafStep <= 120) return;
        const dt = Math.min(0.05, lastBgStep ? (now - lastBgStep) / 1000 : 0.033);
        lastBgStep = now; bgStepping = true;
        try { GAME.step(dt); } finally { bgStepping = false; }
        sendSnapshot();
      };
    } catch (e) { bgw = null; }
  }
  function bgStop() { if (bgw) { bgw.terminate(); bgw = null; } lastBgStep = 0; }
  function startNetMatch() {
    if (!NET.hostF || !NET.guestF || NET.role !== 'host' || !NET.peer || GAME.state === 'play') return;
    D.f1 = NET.hostF; D.f2 = NET.guestF; D.two = true; GAME.start(F1().rig); bgStart();
  }
  function onNetMessage(m) {
    if (m.t === 'err') {
      const texts = { taken: T('呢個房間碼已有人用，重新開一個…', 'That room code is taken. Opening a new one…'), noroom: T('搵唔到呢個房間，請檢查房間碼。', 'Room not found. Check the room code.'), full: T('呢個房間已滿。', 'That room is full.'), busy: T('而家房間太多，請遲啲再試。', 'Too many rooms right now. Try again later.'), bad: T('房間資料無效。', 'Invalid room data.') };
      if (m.e === 'taken' && NET.role === 'host') { const code = String(1000 + Math.floor(Math.random() * 9000)); NET.code = code; NET.retrying = true; setNetStatus(texts.taken + T(` 新碼 ${code}`, ` New code ${code}`)); if (NET.ws) NET.ws.close(); setTimeout(() => netSocket('host', code), 150); }
      else { showNetError(texts[m.e] || T('連線失敗，請再試。', 'Connection failed. Try again.')); netDisconnect(); }
    } else if (m.t === 'peer') {
      NET.peer = !!m.on; renderNetUI();
      if (!m.on && NET.role) { if (GAME.state === 'play') showDisconnect(); else setNetStatus(T('對手離開咗房間。', 'Your opponent left the room.')); }
    } else if (m.t === 'hello' && NET.role === 'host') {
      if (m.f in FIGHTERS) { NET.guestF = m.f; renderNetUI(); startNetMatch(); }
    } else if (m.t === 'start' && NET.role === 'guest') {
      if (!(m.f1 in FIGHTERS) || !(m.f2 in FIGHTERS)) return;
      D.net = 'guest'; D.two = true; D.f1 = m.f1; D.f2 = m.f2; NET.hostF = m.f1; NET.guestF = m.f2;
      $('again').disabled = false; $('again').textContent = TX.again;
      GAME.start(m.rig || FIGHTERS[m.f1].rig); setNetStatus(T('網上對戰', 'Online match')); bgStart();
    } else if (m.t === 'in' && NET.role === 'host') {
      const names = { a: 'atk', d: 'dash', o: 'dodge', s: 'spec' };
      for (const k of ['a', 'd', 'o', 's']) { const v = Number(m[k]); if (Number.isInteger(v) && v >= 0) { const diff = Math.min(8, Math.max(0, v - NET.c[k])); NET.queue[names[k]] = Math.min(10, NET.queue[names[k]] + diff); NET.c[k] = Math.max(NET.c[k], v); } }
      if (Array.isArray(m.mv) && m.mv.length === 2 && m.mv.every(v => Number.isFinite(v) && Math.abs(v) <= 1.01)) { NET.mv = Math.hypot(m.mv[0], m.mv[1]) > .05 ? m.mv : null; NET.mvAt = Date.now(); }
    } else if (m.t === 'snap' && NET.role === 'guest') { NET.snap = m; NET.lastSnap = Date.now(); }
    else if (m.t === 'ping' && NET.role === 'host') { netSend({ t: 'pong', ts: m.ts }); const r = Number(m.rtt); if (Number.isFinite(r) && r > 0) { NET.ping = r; updatePing(); } }
    else if (m.t === 'pong' && NET.role === 'guest') { NET.ping = Math.max(0, Date.now() - Number(m.ts)); updatePing(); }
    else if (m.t === 'say' && NET.role === 'guest') { rb.textContent = String(m.x || ''); rb.style.opacity = 1; clearTimeout(say.h); say.h = setTimeout(() => { rb.style.opacity = 0; }, Math.min(5000, Number(m.ms) || 1100)); }
    else if (m.t === 'over' && NET.role === 'guest') {
      D.on = false; D.ending = 0; D.p1 = Number(m.p1) || 0; D.p2 = Number(m.p2) || 0;
      const win = !!m.win; over0(win); drawFields({}); setOverText(win);
    } else if (m.t === 'fx' && NET.role === 'guest' && m.k === 'cast') {
      const F = m.who === 'p1' ? F1() : F2(); if (F) { banner(`${F.name}${T('：', ': ')}${F.specName}`, F.col, m.who === 'p2'); if (m.who === 'p1') flash(.35); }
    } else if (m.t === 'fx' && NET.role === 'guest' && m.k === 'phx') {
      if (m.ph === 0) { if (NET.phxRing) scene.remove(NET.phxRing); NET.phxRing = mkWarnRing(); NET.phxWho = m.who; scene.add(NET.phxRing); }
      else if (m.ph === 1) { if (NET.phxRing) { scene.remove(NET.phxRing); NET.phxRing = null; } phxBoom(m.x, m.z); }
    } else if (m.t === 'rematch' && NET.role === 'host' && GAME.state === 'over') { GAME.start(); }
  }
  let netUI, netStatus, netCode, netInput, netErr, pingEl;
  function setNetStatus(s) { if (netStatus) netStatus.textContent = s; }
  function showNetError(s) { if (netErr) { netErr.textContent = s; netErr.hidden = false; } }
  function renderNetUI() {
    const myTurn = NET.role && NET.peer && ((NET.role === 'host' && !NET.hostF) || (NET.role === 'guest' && !NET.guestF));
    for (const b of $('pick').querySelectorAll('.fbtn')) {
      const ready = !!assetOf(MESH[b.dataset.f]);
      b.disabled = !ready || (!!NET.role && (!NET.peer || NET.role === 'guest' && !!NET.guestF));
      b.title = !ready ? T('載入中…', 'Loading…') : '';
      b.classList.toggle('pickme', !!myTurn && !b.disabled);
    }
    if (!netUI) return;
    const active = !!NET.role; netUI.hidden = false;
    if (netCode) netCode.textContent = !NET.code ? '' : (NET.role === 'guest' ? T(`已入房間 ${NET.code}`, `In room ${NET.code}`) : T(`房間碼：${NET.code}`, `Room code: ${NET.code}`));
    if (netStatus && NET.role) {
      let s = '';
      if (NET.role === 'host') {
        if (!NET.peer) s = T(`叫朋友喺佢部機撳「入房」，輸入 ${NET.code}。等緊朋友入房…`, `Ask your friend to press "Join room" and enter ${NET.code}. Waiting for your friend…`);
        else if (!NET.hostF && !NET.guestF) s = T('朋友已入房 ✓ 兩邊各自揀一個角色，揀齊就自動開打。', 'Friend joined ✓ Each side picks a fighter. The match starts when both have picked.');
        else if (!NET.hostF) s = T(`朋友揀咗 ${FIGHTERS[NET.guestF].name} ✓ 輪到你揀角色！`, `Friend picked ${FIGHTERS[NET.guestF].name} ✓ Your turn to pick!`);
        else if (!NET.guestF) s = T(`你揀咗 ${FIGHTERS[NET.hostF].name} ✓ 等朋友揀角色…`, `You picked ${FIGHTERS[NET.hostF].name} ✓ Waiting for your friend…`);
        else s = T('開打！', 'Fight!');
      } else if (NET.role === 'guest') {
        if (!NET.peer) s = T('等緊房主…', 'Waiting for the host…');
        else if (!NET.guestF) s = T('已入房 ✓ 揀你嘅角色（揀齊就自動開打）', 'Joined ✓ Pick your fighter (the match starts when both have picked)');
        else if (!NET.hostF) s = T(`你揀咗 ${FIGHTERS[NET.guestF].name} ✓ 等房主揀角色…`, `You picked ${FIGHTERS[NET.guestF].name} ✓ Waiting for the host…`);
        else s = T('開打！', 'Fight!');
      }
      if (s) netStatus.textContent = s;
    }
    if (netUI.querySelector('[data-net-action="cancel"]')) netUI.querySelector('[data-net-action="cancel"]').hidden = !active;
    const bp = $('bPause'); if (bp) bp.hidden = onlineLive();
  }
  function initNetUI(sel, d2p, dp2) {
    const host = location.hostname;
    const allowed = Q.get('net') === '1' || !(host.endsWith('github.io') || host === 'raw.githack.com');
    if (!allowed) return;
    const row = document.createElement('div'); row.id = 'dnet'; row.style.cssText = 'flex-basis:100%;display:flex;flex-wrap:wrap;gap:7px;align-items:center;justify-content:center;margin:5px 0';
    const open = document.createElement('button'); open.dataset.netAction = 'host'; open.textContent = T('開房（網上對戰）', 'Open room (online)');
    const join = document.createElement('button'); join.dataset.netAction = 'join'; join.textContent = T('入房', 'Join room');
    const code = document.createElement('input'); code.placeholder = T('4 位房間碼', '4-digit code'); code.setAttribute('aria-label', code.placeholder); code.inputMode = 'numeric'; code.maxLength = 4; code.style.cssText = 'width:90px;padding:7px;border-radius:7px;border:1px solid #c9953b;text-align:center';
    const st = document.createElement('span'); st.id = 'dnetstatus'; st.style.cssText = 'flex-basis:100%;font-size:13px';
    const codeText = document.createElement('div'); codeText.id = 'dnetcode'; codeText.style.cssText = 'flex-basis:100%;font-weight:900;color:#ffe08a';
    const err = document.createElement('div'); err.id = 'dneterr'; err.hidden = true; err.style.cssText = 'flex-basis:100%;color:#ff8a7a;font-size:13px';
    const cancel = document.createElement('button'); cancel.dataset.netAction = 'cancel'; cancel.textContent = T('取消', 'Cancel'); cancel.hidden = true;
    row.append(open, join, code, cancel, codeText, st, err); sel.after(row); netUI = row; netStatus = st; netCode = codeText; netInput = code; netErr = err;
    open.onclick = () => { if (netErr) netErr.hidden = true; D.net = 'host'; D.two = false; d2p.checked = false; const c = String(1000 + Math.floor(Math.random() * 9000)); netSocket('host', c); setNetStatus(T('連線中…', 'Connecting…')); renderNetUI(); };
    join.onclick = () => { const c = code.value.replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)).replace(/\s+/g, '').trim(); code.value = c; if (!/^\d{4}$/.test(c)) { showNetError(T('請輸入 4 位數房間碼。', 'Enter the 4-digit room code.')); return; } if (netErr) netErr.hidden = true; D.net = 'guest'; D.two = true; netSocket('guest', c); setNetStatus(T('連線中…', 'Connecting…')); renderNetUI(); };
    cancel.onclick = () => { netDisconnect(); D.two = d2p.checked; setNetStatus(T('已取消。', 'Cancelled.')); };
    if (Q.get('net') === '1') { row.hidden = false; }
    const again = $('again'); again.onclick = () => { if (NET.role === 'guest') { netSend({ t: 'rematch' }); again.disabled = true; again.textContent = T('等房主重新開始…', 'Waiting for the host to restart…'); } else GAME.start(); };
    pingEl = document.createElement('div'); pingEl.id = 'dnetping'; pingEl.hidden = true; pingEl.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:25;color:#fff3dc;background:#180b08aa;border-radius:8px;padding:3px 9px;font:12px monospace;pointer-events:none'; document.body.appendChild(pingEl);
  }
  function updatePing() { if (pingEl) { pingEl.hidden = !NET.role || GAME.state !== 'play'; pingEl.textContent = `ping ${Math.round(NET.ping)}ms`; } }
  function showDisconnect() {
    if (NET.lost) return;
    NET.lost = document.createElement('div'); NET.lost.id = 'dnetlost'; NET.lost.style.cssText = 'position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#080402eF;color:#fff3dc;font-size:24px;font-weight:900;text-align:center';
    const msg = document.createElement('div'); msg.textContent = T('對手斷咗線', 'Your opponent disconnected'); const btn = document.createElement('button'); btn.textContent = T('返回標題', 'Back to title'); btn.onclick = () => { netDisconnect(); location.reload(); }; NET.lost.append(msg, btn); document.body.appendChild(NET.lost);
  }
  let prevPR = null;
  function applySnapshot(dt) {
    const m = NET.snap; if (!m) return;
    const p = m.p, b = m.b, d = m.d;
    const a = Math.min(1, dt * 14);
    player.x = lerp(player.x, p.x, a); player.y = lerp(player.y, p.y, a); player.z = lerp(player.z, p.z, a); player.yaw += angDiff(p.yaw, player.yaw) * a;
    Object.assign(player, { st: p.st, t: p.tm, runT: p.runT, vy: p.vy, inv: p.inv, hp: p.hp, max: p.max, musou: p.mus, flash: p.flash, kx: p.kx, kz: p.kz, dodgeX: p.dodgeX, dodgeZ: p.dodgeZ, move: p.anim ? { anim: p.anim, dur: p.dur || 0.3, hits: [[(p.dur || 0.3) * 0.5, 0]] } : null });
    boss.x = lerp(boss.x, b.x, a); boss.y = lerp(boss.y, b.y, a); boss.z = lerp(boss.z, b.z, a); boss.yaw += angDiff(b.yaw, boss.yaw) * a;
    Object.assign(boss, { st: b.st, t: b.tm, walkT: b.walkT, vx: b.vx, vz: b.vz, vy: b.vy, hp: b.hp, max: b.max, flash: b.flash, alive: b.alive, spawned: b.spawned, cd: b.cd, poise: b.poise });
    Object.assign(D, { round: d.round, p1: d.p1, p2: d.p2, t: d.t, on: d.on, ending: d.ending, m2: d.m2 }); NET.phxSnap = d.phx || null;
    player.musou = d.m1; camShake = d.camShake || 0; hurtFlash = d.hurtFlash || 0; GAME.t = d.gt || GAME.t;
    NET.effects = m.fx || {};
  }
  function syncNetEffects() {
    const fx = NET.effects || {}, wanted = new Set();
    drawFields(D.on ? fx.fields || {} : {});
    for (const o of fx.pr || []) {
      if (o.id == null) continue; wanted.add(o.id); let m = NET.fxMeshes.get(o.id);
      if (!m) { m = o.kind === 'rocket' ? mkRocket() : mkChip(); NET.fxMeshes.set(o.id, m); scene.add(m); }
      m.position.set(o.x, o.y, o.z); m.rotation.y = o.a; m.visible = !(o.delay > 0);
    }
    for (const [id, m] of NET.fxMeshes) if (!wanted.has(id)) { scene.remove(m); NET.fxMeshes.delete(id); }
    if (fx.wall) { if (!NET.wallMesh) { NET.wallMesh = mkWall(); scene.add(NET.wallMesh); } NET.wallMesh.position.set(fx.wall.x, 0, fx.wall.z); NET.wallMesh.scale.y = Math.min(1, Math.max(.01, (5 - fx.wall.t) * 4)); wallMat.emissiveIntensity = fx.wall.t > 2 ? .24 + .14 * Math.sin(fx.wall.t * 18) : .08; wallFire(fx.wall.x, fx.wall.z, 3.4 * NET.wallMesh.scale.y, fx.wall.t > 2 ? 4 : 1); }
    else if (NET.wallMesh) { scene.remove(NET.wallMesh); NET.wallMesh = null; }
    if (NET.phxSnap) { if (!NET.phxRocket) { NET.phxRocket = mkSpaceRocket(); NET.phxRocket.scale.setScalar(2.2); scene.add(NET.phxRocket); }
      NET.phxRocket.position.set(NET.phxSnap.x, NET.phxSnap.y, NET.phxSnap.z); NET.phxRocket.rotation.set(NET.phxSnap.rx, NET.phxSnap.ry, 0);
      if (NET.phxSnap.y > .5 && Math.random() < .8) emit(NET.phxSnap.x + rand(-.4, .4), NET.phxSnap.y + rand(0, .8), NET.phxSnap.z + rand(-.4, .4), rand(-1, 1), -rand(1, 4), rand(-1, 1), rand(.3, .6), rand(.8, 1.5), Math.random() < .6 ? 0xffa030 : 0xff5018, -2, 0); }
    else if (NET.phxRocket) { scene.remove(NET.phxRocket); NET.phxRocket = null; }
    if (NET.phxRing) { const t = NET.phxWho === 'p1' ? boss : player; NET.phxRing.position.set(t.x, .12, t.z); NET.phxRing.material.opacity = .5 + .3 * Math.sin(Date.now() / 33); }   // 火鳳凰警告圈喺 guest 機跟目標
    if (fx.ram && Math.random() < .45) for (let i = 0; i < 3; i++) emit(fx.ram.x + rand(-1, 1), .3, fx.ram.z + rand(-1, 1), rand(-2, 2), rand(1, 3), rand(-2, 2), .35, .7, 0x8a7a68);
  }
  function guestTick(rdt) {
    readMove();
    if (IN.atk) NET.c.a++; if (IN.chg) NET.c.d++; if (IN.dodge) NET.c.o++; if (IN.musou) NET.c.s++; if (IN.jump) NET.c.d++;
    const mv = worldMove(); NET.localMv = mv; sendIn();
    if (Date.now() - NET.lastPing > 1000 && NET.ws && NET.ws.readyState === WebSocket.OPEN) { NET.lastPing = Date.now(); netSend({ t: 'ping', ts: Date.now(), rtt: NET.ping }); }
    applySnapshot(rdt); syncNetEffects(); stepPhx(rdt);   // PHX==null on guest，淨係走 stepPhxFx 爆炸效果
    if (D.two) cam2p(rdt);
    stepParticles(rdt); stepChunks(rdt); stepRings(rdt); stepFires(rdt);
    syncVisuals(rdt, rdt); stepCamera(rdt); writeParticles();
    if (GAME.state === 'play' && !hud.hidden) {
      const hp = $('help'); if (hp) hp.style.opacity = 0;
      $('db1').style.width = Math.max(0, player.hp / player.max * 100) + '%'; $('dh1').textContent = Math.max(0, Math.ceil(player.hp));
      $('db2').style.width = Math.max(0, boss.hp / boss.max * 100) + '%'; $('dh2').textContent = Math.max(0, Math.ceil(boss.hp));
      $('dclk').textContent = Math.ceil(D.t);
      $('dm1').firstElementChild.style.width = player.musou + '%'; $('dm1').classList.toggle('full', player.musou >= 100);
      $('dm2').firstElementChild.style.width = D.m2 + '%'; $('dm2').classList.toggle('full', D.m2 >= 100);
      $('ddots').textContent = '●'.repeat(D.p1) + '○'.repeat(WINS - D.p1) + '  ' + '○'.repeat(WINS - D.p2) + '●'.repeat(D.p2);
    }
    if (NET.lastSnap && Date.now() - NET.lastSnap > 1500) showNetError(T('連線訊號中斷，等候重連…', 'Connection interrupted. Waiting to reconnect…'));
    IN.atk = IN.chg = IN.jump = IN.dodge = IN.musou = 0;
    updatePing();
  }
  function sendSnapshot() { if (D.net === 'host' && NET.peer && GAME.state === 'play' && Date.now() - NET.lastSnap >= 50) { NET.lastSnap = Date.now(); netSend(snapshot()); } }
  setInterval(sendSnapshot, 50);

  const LIGHT = 22, DODGE = 23; let b2inv = 0;
  const sb1 = stepBoss;
  stepBoss = function (dt) {
    if (!D.two || !boss.alive) return sb1(dt * (boss.st === 0 ? F2()?.pace || 1 : 1));
    const b = boss, hal = bossG.userData.hal;
    b2inv = Math.max(0, b2inv - dt);
    if (GAME.state !== 'play') { P2IN.atk = P2IN.dash = P2IN.dodge = P2IN.spec = 0; return; }
    const dx = player.x - b.x, dz = player.z - b.z, d = Math.hypot(dx, dz) || 0.001, face = Math.atan2(dx, dz);
    if (D.net === 'host') {
      if (!D.on) { P2IN.atk = P2IN.dash = P2IN.dodge = P2IN.spec = 0; return; }
      for (const n in P2IN) P2IN[n] = NET.queue[n] > 0;
    }
    if (b.st === 0 || b.st === LIGHT || b.st === DODGE || b.st === PHXST) {   // PHXST 期間 stepPhx 揸 fit
      b.flash -= dt; b.t += dt; b.cd -= dt;
      b.x += b.vx * dt; b.z += b.vz * dt; b.vx *= Math.max(0, 1 - 4 * dt); b.vz *= Math.max(0, 1 - 4 * dt);
      if (b.y > 0 || b.vy > 0) { b.vy -= 22 * dt; b.y += b.vy * dt; if (b.y <= 0) { b.y = 0; b.vy = 0; } }
      if (b.st === 0) {
        const mv = p2move();
        if (mv) { const speed = 6 * (F2()?.pace || 1); b.x += mv[0] * speed * dt; b.z += mv[1] * speed * dt; b.yaw += angDiff(Math.atan2(mv[0], mv[1]), b.yaw) * Math.min(1, dt * 10); b.walkT = (b.walkT || 0) + dt * 9; }
        else b.yaw += angDiff(face, b.yaw) * Math.min(1, dt * 5);
        hal.rotation.set(-0.3, 0, 0);
        if (b.cd <= 0) {
          if (P2IN.atk) { if (D.net === 'host') NET.queue.atk = Math.max(0, NET.queue.atk - 1); b.st = LIGHT; b.t = 0; b.hitDone = 0; if (Math.abs(angDiff(face, b.yaw)) < 1.6) b.yaw = face; SND.swing(false); }
          else if (P2IN.dash) { if (D.net === 'host') NET.queue.dash = Math.max(0, NET.queue.dash - 1); b.st = 3; b.t = 0; b.dashHit = 0; }
          else if (P2IN.dodge) { if (D.net === 'host') NET.queue.dodge = Math.max(0, NET.queue.dodge - 1); b.st = DODGE; b.t = 0; const a = mv ? Math.atan2(mv[0], mv[1]) : face + Math.PI; b.vx = Math.sin(a) * 17; b.vz = Math.cos(a) * 17; b2inv = .45; SND.swing(false); }
          else if (P2IN.spec && D.m2 >= 100 && !busy('p2')) { if (D.net === 'host') NET.queue.spec = Math.max(0, NET.queue.spec - 1); D.m2 = 0; cast('p2'); }
        }
      } else if (b.st === LIGHT) {   // 輕斬 0.42 秒
        hal.rotation.set(0, lerp(1.3, -1.7, Math.min(1, b.t / 0.26)), 0);
        if (!b.hitDone && b.t > 0.16) { b.hitDone = 1; const fist = chairs.p2?.visible || !!window.__bossRig?.fist; if (d < (fist ? 2.6 : 4.6) && Math.abs(angDiff(face, b.yaw)) < 1.5) hurtPlayer(14, b.x, b.z, false);
          for (let k = 0; k < 8; k++) { const a = b.yaw - 1 + k / 8 * 2, rr = fist ? 2 : 3.4; emit(b.x + Math.sin(a) * rr, 1.5, b.z + Math.cos(a) * rr, 0, 0, 0, .22, 1.2, 0xff5a8a); } }
        if (b.t > 0.42) { b.st = 0; b.cd = 0.12; }
      } else if (b.st === DODGE) {   // 閃避 0.4 秒
        if (Math.random() < dt * 30) emit(b.x, 0.3, b.z, rand(-1, 1), rand(1, 2), rand(-1, 1), .4, 1.1, 0xc0b0a0);
        if (b.t > 0.4) { b.st = 0; b.cd = 0.15; }
      }   // PHXST 唔郁：stepPhx 揸 fit
      b.x = clamp(b.x, -ARENA + 2, ARENA - 2); b.z = clamp(b.z, -ARENA + 2, ARENA - 2);
      if (d < 1.8) { player.x += dx / d * (1.8 - d); player.z += dz / d * (1.8 - d); }
    } else {   // 原有招（突進 3→6、受擊 4／5、牆／衝撞）：暫時將 max 設 0 令 boss_ext 唔會自動放朱雀
      const mx0 = b.max; b.max = 0; sb1(dt); b.max = mx0;   // max=0 → hp<max*0.7 永遠 false
    }
    P2IN.atk = P2IN.dash = P2IN.dodge = P2IN.spec = 0;
  };
  const hb1 = hitBoss;
  const bossImmune = () => (D.two && b2inv > 0) || boss.st === PHXST;   // 閃避／火鳳凰期間無敵
  hitBoss = function (...a) { if (!bossImmune()) return hb1.apply(this, a); };
  // 2P 鏡頭：側面望住兩個人，距離跟兩人相隔
  let camN = null, camP = null;
  const cam2p = (rdt) => {
    const ax = boss.x - player.x, az = boss.z - player.z, sep = Math.hypot(ax, az) || 1;
    let nx = -az / sep, nz = ax / sep; if (camN && nx * camN[0] + nz * camN[1] < 0) { nx = -nx; nz = -nz; } camN = [nx, nz];
    const mx = (player.x + boss.x) / 2, mz = (player.z + boss.z) / 2, dist = clamp(sep * .55 + 5.5, 8, 20) * (window.CAM_ZOOM || 1), h = (3.2 + sep * .14) * (window.CAM_ZOOM || 1);
    const tg = [mx + nx * dist, h, mz + nz * dist, mx, 1.6 + (player.y + boss.y) * .25, mz];
    if (!camP) camP = tg.slice(); else for (let i = 0; i < 6; i++) camP[i] = lerp(camP[i], tg[i], Math.min(1, rdt * (i < 3 ? 5 : 7)));
    camYaw = Math.atan2(-nx, -nz);
    const sh = camShake * camShake * 0.8; window.__camOverride = [camP[0] + rand(-sh, sh), camP[1] + rand(-sh, sh), camP[2], camP[3], camP[4], camP[5]];
  };
  // ===== Tesla 電擊效：musk 出拳手到電（host/guest 都行 syncVisuals → 都會出） =====
  const BOLTS = [], BOLT_MAX = 16;
  const boltMat = new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
  const _bv = new THREE.Vector3();
  const fireBolt = (x0, y0, z0, x1, y1, z1, life = .09) => {
    let b = BOLTS.find((o) => !o.visible);
    if (!b && BOLTS.length < BOLT_MAX) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3)); b = new THREE.Line(g, boltMat); b.frustumCulled = false; b.visible = false; BOLTS.push(b); scene.add(b); }
    if (!b || b.visible) return;
    const p = b.geometry.attributes.position.array;
    for (let i = 0; i <= 7; i++) { const k = i / 7, j = i === 0 || i === 7 ? 0 : 1; p[i * 3] = x0 + (x1 - x0) * k + rand(-.28, .28) * j; p[i * 3 + 1] = y0 + (y1 - y0) * k + rand(-.28, .28) * j; p[i * 3 + 2] = z0 + (z1 - z0) * k + rand(-.28, .28) * j; }
    b.geometry.attributes.position.needsUpdate = true; b.visible = true; b.t = 0; b.life = life;
  };
  const elec = { pB: 0, pP: 0 };
  const elecBurst = (x, y, z) => {   // 命中爆出電枝 + 電光環 + 藍閃
    for (let i = 0; i < 4; i++) fireBolt(x, y + 1.1, z, x + rand(-1.8, 1.8), y + rand(-.2, 1.8), z + rand(-1.8, 1.8), rand(.1, .16));
    ring(x, z, 2.4, 0x9fe8ff, .45);
    for (let k = 0; k < 10; k++) emit(x, y + 1, z, rand(-5, 5), rand(0, 7), rand(-5, 5), rand(.15, .3), rand(.6, 1.1), 0x9fe8ff, 8, 2);
  };
  // ---- 煙（晶片教主）：粒子系統係加色發光，煙要用普通混色嘅 sprite ----
  const SMOKE = [], SMOKE_MAX = 48;
  const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(235,238,242,.9)'); gr.addColorStop(.55, 'rgba(170,176,184,.45)'); gr.addColorStop(1, 'rgba(120,126,134,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const puff = (x, y, z, vx, vy, vz, life, size) => {
    let s = SMOKE.find((o) => !o.visible);
    if (!s && SMOKE.length < SMOKE_MAX) { s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, fog: false })); s.visible = false; SMOKE.push(s); scene.add(s); }
    if (!s || s.visible) return;
    s.position.set(x, y, z); s.v = [vx, vy, vz]; s.t = 0; s.life = life; s.s0 = size; s.scale.setScalar(size); s.material.opacity = .8; s.material.rotation = rand(0, 6.28); s.visible = true;
  };
  const smokeBurst = (x, y, z) => { for (let k = 0; k < 9; k++) puff(x + rand(-.3, .3), y + rand(.7, 1.5), z + rand(-.3, .3), rand(-2.2, 2.2), rand(.3, 1.8), rand(-2.2, 2.2), rand(.6, 1), rand(.9, 1.5)); ring(x, z, 2.2, 0xc8ccd2, .4); };
  const fireBurst = (x, y, z) => {
    for (let k = 0; k < 16; k++) emit(x + rand(-.3, .3), y + rand(.7, 1.5), z + rand(-.3, .3), rand(-4, 4), rand(1, 7), rand(-4, 4), rand(.25, .5), rand(1, 1.9), FIRE[Math.floor(Math.random() * 3)], -1, 2);
    ring(x, z, 2.4, 0xff6a1a, .45);
  };
  const PUNCH = { rocket: 'elec', tariff: 'fire', chip: 'smoke' }, BURST = { elec: elecBurst, fire: fireBurst, smoke: smokeBurst };
  const handFx = (R, fx, rdt) => {
    if (!R || !R.bones || !R.bones.RightHand) return;
    for (const h of [R.bones.RightHand, R.bones.LeftHand]) {
      h.getWorldPosition(_bv);
      if (fx === 'elec') {
        if (Math.random() < rdt * 28) fireBolt(_bv.x, _bv.y, _bv.z, _bv.x + rand(-1, 1), _bv.y + rand(-.4, 1), _bv.z + rand(-1, 1), rand(.06, .12));
        if (Math.random() < rdt * 18) emit(_bv.x, _bv.y, _bv.z, rand(-3, 3), rand(0, 4), rand(-3, 3), rand(.15, .3), rand(.4, .8), 0x9fe8ff, 6, 2);
      } else if (fx === 'fire') {
        if (Math.random() < rdt * 70) emit(_bv.x + rand(-.1, .1), _bv.y + rand(-.1, .1), _bv.z + rand(-.1, .1), rand(-1, 1), rand(1, 3.5), rand(-1, 1), rand(.2, .4), rand(.8, 1.5), FIRE[Math.floor(Math.random() * 3)], -1, 1.5);
      } else if (Math.random() < rdt * 26) puff(_bv.x, _bv.y, _bv.z, rand(-.6, .6), rand(.3, 1.1), rand(-.6, .6), rand(.5, .9), rand(.5, .9));
    }
  };
  window.__elec = { cnt: () => BOLTS.filter((b) => b.visible).length, burst: elecBurst, smoke: () => SMOKE.filter((s) => s.visible).length };
  const stepElec = (rdt) => {
    for (const b of BOLTS) { if (b.visible) { b.t += rdt; if (b.t >= b.life) b.visible = false; } }
    for (const s of SMOKE) { if (s.visible) { s.t += rdt; const k = s.t / s.life; if (k >= 1) { s.visible = false; continue; }
      s.position.x += s.v[0] * rdt; s.position.y += s.v[1] * rdt; s.position.z += s.v[2] * rdt; s.v[0] *= 1 - 1.5 * rdt; s.v[2] *= 1 - 1.5 * rdt; s.scale.setScalar(s.s0 * (1 + 1.6 * k)); s.material.opacity = .8 * (1 - k); } }
    if (GAME.state !== 'play' || !window.MCLIPS_FIST) { elec.pB = boss.hp; elec.pP = player.hp; return; }
    const fx1 = window.HERO_MOVES === 'fist' && PUNCH[D.f1], fx2 = window.__bossRig && window.__bossRig.fist && PUNCH[D.f2];
    const a1 = fx1 && (player.st === 'attack' || player.st === 'charge');
    const a2 = fx2 && boss.alive && [1, 2, 3, 6, 8, 9, 22].includes(boss.st);
    if (a1) handFx(heroRigs[MESH[D.f1]] && heroRigs[MESH[D.f1]].mrig, fx1, rdt);
    if (a2) handFx(window.__bossRig.R, fx2, rdt);
    if (a1 && boss.hp < elec.pB) BURST[fx1](boss.x, boss.y, boss.z);
    if (a2 && player.hp < elec.pP) BURST[fx2](player.x, player.y, player.z);
    elec.pB = boss.hp; elec.pP = player.hp;
  };
  const svE = syncVisuals;
  syncVisuals = function (dt, rdt) { svE(dt, rdt); stepChairs(rdt); stepElec(rdt); stageTick(); };
  D.p2in = P2IN;

  // 冇雜兵：唔再生兵，開波時清場
  stepSpawns = function () {};
  const clearCrowd = () => { for (let i = 0; i < NMAX; i++) S.alive[i] = 0; };

  const resetRound = () => {
    clearCrowd();
    clearFields();
    clearPR(); clearWall(); clearRam(); clearPhx(); D.aiCd = F2() && F2().spec === 'rocket' ? rand(12, 15) : rand(3.5, 5); D.specBuf = 0; D.m2 = 0; camP = camN = null; window.__camOverride = null;
    if (D.net === 'host') { for (const k in NET.queue) NET.queue[k] = 0; NET.mv = null; NET.mvAt = 0; }
    Object.assign(player, { x: 0, z: 7, y: 0, vy: 0, yaw: Math.PI, hp: player.max, musou: 0, st: 'idle', t: 0, move: null, inv: 1 });
    Object.assign(boss, { alive: true, spawned: true, hp: OPP_HP, max: OPP_HP, st: 0, t: 0, cd: 1.2, x: 0, z: -7, y: 0, vx: 0, vz: 0, vy: 0, yaw: 0, poise: 60, dashHit: 0 });
    bossG.visible = true; $('boss').hidden = true; D.lastBossHp = boss.hp; D.lastPHp = player.hp;
    D.t = ROUND_T; D.ending = 0; D.on = true;
    say(T(`第 ${D.round} 回合`, `ROUND ${D.round}`));
  };

  const start0 = GAME.start.bind(GAME), basePace = CHARS.zy.speed;
  GAME.start = function (c) {
    if (!D.f2) { const rest = Object.keys(FIGHTERS).filter((k) => k !== D.f1); D.f2 = rest[Math.floor(Math.random() * rest.length)]; }
    start0(c || F1().rig);
    CHARS.zy.speed = basePace * (F1().pace || 1);
    player.max = F1().hp; player.hp = player.max;
    hero.scale.setScalar(1.12 * F1().scale); bossG.scale.setScalar(1.3 * F2().scale);
    applyRigs();
    D.round = 1; D.p1 = D.p2 = 0;
    const nm = (F) => EN && isTouch() ? F.short : F.name; $('dn1').textContent = nm(F1()); $('dn2').textContent = nm(F2()); $('face').textContent = F1().short;
    hud.hidden = false; $('ko').hidden = true; $('dm2').hidden = $('dk2').hidden = !(D.two || D.net);
    resetRound();
    if (D.net === 'host') netSend({ t: 'start', f1: D.f1, f2: D.f2, rig: F1().rig });
  };

  // 一局完：by = 'p1' | 'p2' | 'time'
  const endRound = (by) => {
    if (D.ending) return; D.ending = 1; D.on = false;
    clearFields();
    let w = by;
    if (by === 'time') w = player.hp / player.max >= boss.hp / boss.max ? 'p1' : 'p2';
    D[w]++;
    const done = D[w] >= WINS;
    say(by === 'time' ? T('時間到', 'TIME UP') : (w === 'p1' ? 'K.O.' : T('敗北', 'YOU LOSE')), done ? 1600 : 1300);
    if (done) { setTimeout(() => { GAME.winT = 0; finish(w === 'p1'); }, 1400); return; }
    D.round++;
    setTimeout(resetRound, 1500);
  };

  // 對手死：hitBoss 會 set GAME.winT；我哋改成一局完
  const over0 = GAME.over.bind(GAME);
  GAME.over = function (win) {
    if (!D.on && !D.ending) return over0(win);
    if (win) return;                     // boss 死由 step 處理
    endRound('p2');                      // 玩家血盡
  };
  const setOverText = (win) => {
    const Wn = win ? F1() : F2();
    $('otitle').textContent = T(`${Wn.name} 勝出`, `${Wn.name} WINS`);
    $('ostats').innerHTML = `<div style="font-size:.9em;line-height:1.5;margin:6px 0 10px">${HEADLINE[win ? D.f2 : D.f1](Wn.name)}</div><div>${D.p1} : ${D.p2}</div>`;
  };
  const finish = (win) => {
    over0(win); clearPR(); clearWall(); clearRam(); clearPhx(); window.__camOverride = null;
    setOverText(win);
    if (D.net === 'host') netSend({ t: 'over', win: win ? 1 : 0, p1: D.p1, p2: D.p2 });
  };
  const step0 = GAME.step.bind(GAME);
  GAME.step = function (rdt) {
    if (!bgStepping) lastRafStep = performance.now();
    if (D.net === 'guest' && GAME.state !== 'title') { guestTick(rdt); return; }
    const live = GAME.state === 'play' && D.on;
    const guest = false;
    if (live) {
      if (!boss.alive) endRound('p1');
      else { D.t -= rdt; if (D.t <= 0) { D.t = 0; endRound('time'); } }
      GAME.winT = 0;
    }
    // 玩家絕招：龍怒鍵改做放絕招（唔再出龍）；guest 嘅掣只係送畀 host
    if (guest && GAME.state === 'play') {   // 入邊採樣 IN 掣 → counter（step0 會清 IN）
      if (IN.atk) NET.c.a++; if (IN.chg) NET.c.d++; if (IN.dodge) NET.c.o++; if (IN.musou) NET.c.s++; if (IN.jump) NET.c.d++;
      if (IN.atk || IN.chg || IN.dodge || IN.musou || IN.jump) sendIn();
    }
    if (IN.musou && !guest) { IN.musou = 0; if (live && player.musou >= 100) D.specBuf = .5; }
    if (live && !guest && D.specBuf > 0) { D.specBuf -= rdt; if ((player.st === 'idle' || player.st === 'run') && !busy('p1')) { D.specBuf = 0; player.musou = 0; cast('p1'); } }
    CAM_ZOOM += (camZoomT - CAM_ZOOM) * Math.min(1, rdt * 6);
    if (GAME.state === 'play') { stepWall(rdt, true); stepRam(rdt, true); stepPhx(rdt); if (D.two || D.net) cam2p(rdt); }
    step0(rdt);
    if (GAME.state === 'play') {
      stepPR(rdt);
      if (D.on) stepFields(rdt);
      // 1v1 冇雜兵，絕招氣要快啲：打到對手即加，再加少少時間
      const dealt = D.lastBossHp - boss.hp; D.lastBossHp = boss.hp;
      if (live && !guest) player.musou = Math.min(100, player.musou + (Math.max(0, dealt) * .8 + rdt * 3) * ((F1() && F1().mGain) || 1));
      const dealt2 = D.lastPHp - player.hp; D.lastPHp = player.hp;
      if (live && !guest && D.two) D.m2 = Math.min(100, D.m2 + (Math.max(0, dealt2) * .8 + rdt * 3) * ((F2() && F2().mGain) || 1));
      // AI 絕招
      if (live && !guest && !D.two && boss.alive && boss.st === 0 && !busy('p2')) {
        D.aiCd -= rdt;
        if (D.aiCd <= 0) { const d = Math.hypot(player.x - boss.x, player.z - boss.z), sp = F2().spec;
          if ((sp === 'rocket' && d < 16) || sp === 'chips' || (sp === 'wall' && d < 11) || (sp === 'ram' && d > 5) || (sp === 'relativity' && d < LIGHT_DASH.range) || (FIELD[sp] && d < 12)) { cast('p2'); D.aiCd = sp === 'rocket' ? rand(16, 22) : rand(7, 10); } }
      }
    }
    if (!hud.hidden) {
      $('db1').style.width = Math.max(0, player.hp / player.max * 100) + '%'; $('dh1').textContent = Math.max(0, Math.ceil(player.hp));
      $('db2').style.width = Math.max(0, boss.hp / boss.max * 100) + '%'; $('dh2').textContent = Math.max(0, Math.ceil(boss.hp));
      $('dclk').textContent = Math.ceil(D.t);
      $('dm1').firstElementChild.style.width = player.musou + '%'; $('dm1').classList.toggle('full', player.musou >= 100);
      if (D.two || D.net) { $('dm2').firstElementChild.style.width = D.m2 + '%'; $('dm2').classList.toggle('full', D.m2 >= 100); }
      $('ddots').textContent = '●'.repeat(D.p1) + '○'.repeat(WINS - D.p1) + '  ' + '○'.repeat(WINS - D.p2) + '●'.repeat(D.p2);
    }
  };
  // 玩家死：hurtPlayer 叫 GAME.over(false) → 上面 endRound；但 player.hp 停 0 要補血先繼續（resetRound 做）
  // 標題文字
  const t = document.getElementById('title');
  if (t) { const h = t.querySelector('h1'); if (h) h.textContent = T('名人亂鬥', 'CELEBRITY BRAWL'); document.title = T('名人亂鬥', 'Celebrity Brawl'); const p = t.querySelector('p'); if (p) p.textContent = T('揀你嘅鬥士，一對一，三局兩勝，每局 60 秒。氣滿撳「絕招」。', 'Pick your fighter. One on one, best of 3 rounds, 60 seconds each. Press SPECIAL when the bar is full.'); }
  try { TX.goal = T('目標：三局兩勝，每局 60 秒。打到對手氣就滿，撳 I／C 放絕招！', 'GOAL: win 2 of 3 rounds, 60 seconds each. Hitting fills your bar. Press I or C for your SPECIAL!'); TX.bossDown = 'K.O.!'; TX.keys = TX.keys.map(([k, v]) => [k, v.replace('龍怒', '絕招').replace(/dragon rage/i, 'Special')]); TX.keys.push(['↑ ↓ ← →', T('P2 移動（雙人同機）', 'P2 move (two players, one keyboard)')], ['1 / 2 / 3 / 0', T('P2 攻擊／突進／閃避／絕招', 'P2 attack / dash / dodge / special')]); if (TX.keysTouch) TX.keysTouch = TX.keysTouch.map(([k, v]) => [k.replace('龍怒', '絕招').replace('RAGE', 'SPECIAL'), v]); if (isTouch()) TX.goal = T('目標：三局兩勝，每局 60 秒。打到對手氣就滿，撳「絕招」掣！', 'GOAL: win 2 of 3 rounds, 60 seconds each. Hitting fills your bar. Tap SPECIAL when it is full!'); } catch (e) {}
  const bm = $('bM'); if (bm) bm.textContent = T('絕招', 'SPECIAL');
  const lbls = document.querySelectorAll('#me .lbl'); if (lbls[1]) lbls[1].textContent = T('絕招', 'SPECIAL');
  // 揀角：用名人掣取代趙雲／關羽掣
  const pick = $('pick'), s0 = $('start'), sg = $('startGY');
  if (pick && s0 && sg) {
    s0.hidden = sg.hidden = true;
    const sel = document.createElement('div'); sel.style.cssText = 'flex-basis:100%;font-size:14px;opacity:.85;margin-bottom:4px';
    sel.innerHTML = `${T('對手：', 'Opponent: ')}<select id="dp2" style="font:inherit;padding:4px 8px;border-radius:6px"><option value="">${T('隨機', 'Random')}</option>${Object.entries(FIGHTERS).map(([k, f]) => `<option value="${k}">${f.name}</option>`).join('')}</select>
      &nbsp; <label id="d2pl" style="cursor:pointer"><input type="checkbox" id="d2p"${D.two ? ' checked' : ''}> ${T('雙人同機（P2 方向鍵 + 1/2/3/0）', '2 players, one keyboard (P2: arrows + 1/2/3/0)')}</label>`;
    const lb = document.createElement('button'); lb.id = 'dlang'; lb.type = 'button'; lb.textContent = T('English', '中文'); $('title').appendChild(lb);
    lb.onclick = () => { const u = new URL(location.href), h = new URLSearchParams(u.hash.slice(1)); u.searchParams.delete('lang'); h.set('lang', EN ? 'zh' : 'en'); u.hash = h.toString(); history.replaceState(null, '', u.href); location.reload(); };
    pick.prepend(sel); const dp2 = sel.querySelector('select'); if (D.f2) dp2.value = D.f2;
    const d2p = sel.querySelector('#d2p');
    for (const [k, f] of Object.entries(FIGHTERS)) {
      const b = document.createElement('button'); b.className = 'fbtn'; b.dataset.f = k; b.innerHTML = `${f.name}<small>${f.specHint}</small>`; b.style.borderColor = f.col;
      b.onclick = () => {
        if (NET.role === 'host' && NET.peer) { netHostPick(k); return; }
        if (NET.role === 'guest' && NET.peer) { netGuestPick(k); return; }
        D.f1 = k; D.two = d2p.checked; const v = dp2.value; D.f2 = (v && v !== k) ? v : null; GAME.start(f.rig);
      };
      pick.appendChild(b);
    }
    pick.addEventListener('duelmeshesloaded', renderNetUI);
    // ===== 網上對戰 UI（只喺非 GitHub Pages host 或 #net=1 先顯示） =====
    initNetUI(sel, d2p, dp2);
    renderNetUI();
  }
  document.documentElement.classList.remove('qwait');
})();
