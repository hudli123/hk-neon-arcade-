// hkcity_tcut.cjs — shared loader + EXACT runtime TCUT for offline tools.
// The TCUT body is extracted verbatim from hkcity.html (between the
// `if (TCUT) try {` marker and its catch) and eval'd in a vm context that
// already built the runtime's own onPave/onRoad/nearPave/nearBld/onElev/
// clearBld/deepBld predicates — so results are bit-identical, not a re-port.
// Usage:
//   const T = require('./hkcity_tcut.cjs').init('/path/to/repo/root');
//   const g = T.tileGeom('11-NW-19Bq00100', 2);   // post-TCUT {pos,uv,nrm,idx,t}
//   const g0 = T.tileGeom('11-NW-19Bq00100', 0);  // raw (TCUT off)
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), zlib = require('node:zlib');

function init(root) {
  const html = fs.readFileSync(path.join(root, 'hkcity.html'), 'utf8');
  const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi), m => m[1]);
  const app = scripts.find(s => s.includes('const BLD = readPolys'));
  const section = (start, stop) => { const a = app.indexOf(start), b = app.indexOf(stop, a + start.length); if (a < 0 || b < 0) throw Error('missing: ' + start); return app.slice(a, b); };
  const ctx = { performance, atob, console, location: { search: '' } };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = c => vm.runInContext(c, ctx);

  run(scripts.find(s => s.includes('SPDX-License-Identifier: MIT') && s.includes('WebGLRenderer')));
  for (const s of scripts) {
    if (s.startsWith('__J.push') || s.startsWith('window.__J')) run(s);
    if (s.includes('window.CITY = JSON.parse') || s.includes('window.SIGNPACK = JSON.parse')) run(s);
    if (/window\.(BSHOP|BSHOP_LANE|KERB|SHOPS|BFACE|SIGNPACK) =/.test(s) && s.length > 1000) run(s);
  }
  run(fs.readFileSync(path.join(root, 'hkcity_geometry.js'), 'utf8'));
  run(section('function b64i16', '// ---------- 天空'));
  run('const LIFT = +((location.search.match(/[?&]lift=([\\d.]+)/) || [])[1] || 0);' + section('const GS = 20', '// ---------- 路邊嘢'));

  // ELEV.surf — same port as cutlist.cjs (strip() emits SEG entries)
  ctx.ELEV = (() => {
    const E = ctx.CITY.elev || { road: [], foot: [] }, SEG = [], G = new Map(), GS = 20;
    function strip(pts, hw, kind) { for (let k = 0; k + 1 < pts.length; k++) SEG.push([pts[k][0], pts[k][1], pts[k][2], pts[k + 1][0], pts[k + 1][1], pts[k + 1][2], hw, kind]); }
    for (const [w, pts] of E.road) strip(pts, w / 2, 'r');
    for (const [w, kind, covered, pts] of E.foot) {
      let src = pts;
      if (kind >= 1) {
        src = []; for (let k = 0; k + 1 < pts.length; k++) { const a = pts[k], b = pts[k + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.35)); for (let q = 0; q < n; q++) { const t = q / n; src.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); } }
        src.push(pts[pts.length - 1]);
      }
      strip(src, w / 2, kind >= 1 ? 's' : 'f');
    }
    SEG.forEach((sg, i) => {
      const [ax, az, , bx, bz, , hw] = sg;
      for (let gx = Math.floor((Math.min(ax, bx) - hw) / GS); gx <= Math.floor((Math.max(ax, bx) + hw) / GS); gx++) for (let gz = Math.floor((Math.min(az, bz) - hw) / GS); gz <= Math.floor((Math.max(az, bz) + hw) / GS); gz++) { const k = gx * 100000 + gz; if (!G.has(k)) G.set(k, []); G.get(k).push(i); }
    });
    function surf(x, z, y, tol, kinds, near) {
      let best = 0, nb = -1, nd = 1e9;
      for (const i of G.get(Math.floor(x / GS) * 100000 + Math.floor(z / GS)) || []) {
        const [ax, az, ah, bx, bz, bh, hw, kind] = SEG[i]; if (!kinds.includes(kind)) continue;
        const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1, t = ((x - ax) * ex + (z - az) * ez) / l2;
        if (t < -0.02 || t > 1.02) continue;
        const tc = Math.min(1, Math.max(0, t)), px = ax + ex * tc - x, pz = az + ez * tc - z; if (px * px + pz * pz > hw * hw) continue;
        const h = ah + (bh - ah) * tc; if (h > (near ? 0.05 : 0.5) && h <= y + tol) { if (h > best) best = h; if (near && h >= y - 0.6 && Math.abs(h - y) < nd) { nd = Math.abs(h - y); nb = h; } }
      }
      return nb >= 0 ? nb : best;
    }
    return { surf };
  })();

  // PAV/road triangulation + predicate assignment — the runtime's own section
  run('{' + section('  const COL = [0x60636a', '  const flat =') +
    '{' + section('    const CS = 8, gkey', '  if (window.KERB && KERB.mh)') + '}');
  run(section('function nearestRoad(x, z)', '  return best;') + '  return best;\n}');

  // ---- verbatim TCUT block from the runtime (eval'd; DBG hooks added) ----
  const body = section('const g = r.mesh.geometry, ix =', "} catch (e) { console.warn('tcut'");
  const dbgBody = body
    .replace('if (cut) { t.tcR1++;', 'if (cut) { DBG.push(q, \'R1\'); t.tcR1++;')
    .replace('if (mx <= HY) { t.tcR2++;', 'if (mx <= HY) { DBG.push(q, \'R2\'); t.tcR2++;')
    .replace('else { clips.push(q); t.tcR2c++; }', 'else { clips.push(q); DBG.push(q, \'R2c\'); t.tcR2c++; }')
    .replace('if (o.mx <= HY) { t.tcR3++;', 'if (o.mx <= HY) { DBG.push(o.q, \'R3\'); t.tcR3++;')
    .replace('else { clips.push(o.q); t.tcR3c++; }', 'else { clips.push(o.q); DBG.push(o.q, \'R3c\'); t.tcR3c++; }')
    .replace('else t.tcH++;', 'else { t.tcH++; DBG.push(q, \'half\'); }');
  for (const probe of ["DBG.push(q, 'R1')", "DBG.push(q, 'R2')", "DBG.push(q, 'R2c')", "DBG.push(o.q, 'R3')", "DBG.push(o.q, 'R3c')", "DBG.push(q, 'half')"])
    if (!dbgBody.includes(probe)) throw Error('TCUT dbg patch failed: ' + probe);

  const tiles = ctx.CITY.tiles.map((t, i) => ({ ...t, i }));
  const cache = new Map();   // `${sheet}:${tcv}` -> result
  function tileGeom(sheet, tcv) {
    const key = sheet + ':' + tcv;
    if (cache.has(key)) return cache.get(key);
    const buf = zlib.gunzipSync(fs.readFileSync(path.join(root, 'tiles', sheet + '.bin.gz')));
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const hl = dv.getUint32(4, true), hdr = JSON.parse(buf.slice(8, 8 + hl).toString());
    let o = 8 + hl; const nv = hdr.nv;
    const pos = new Int16Array(buf.buffer, buf.byteOffset + o, nv * 3); o += nv * 6;
    const uv = new Uint16Array(buf.buffer, buf.byteOffset + o, nv * 2); o += nv * 4;
    const nrm = new Int8Array(buf.buffer, buf.byteOffset + o, nv * 3); o += nv * 3 + (4 - nv * 3 % 4) % 4; o += (4 - o % 4) % 4;
    const idx = new Uint32Array(buf.buffer, buf.byteOffset + o, hdr.ni);
    const t = { tc2: 0, tcR1: 0, tcR2: 0, tcR2c: 0, tcR3: 0, tcR3c: 0, tcH: 0, tc: 0, tcms: 0 }, DBG = [];
    ctx.t = t; ctx.DBG = DBG; ctx.TCV = tcv;
    if (tcv > 0) {
      ctx.__p = pos; ctx.__u = uv; ctx.__n = nrm; ctx.__i = idx;
      const gg = run(`(function(){const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.BufferAttribute(__p,3));
        g.setAttribute('uv',new THREE.BufferAttribute(__u,2,true));
        g.setAttribute('normal',new THREE.BufferAttribute(__n,3,true));
        g.setIndex(new THREE.BufferAttribute(__i,1));
        return g;})()`);
      ctx.r = { mesh: { geometry: gg }, hdr };
      run('{' + dbgBody + '}');
      const res = {
        hdr, S: 1 / hdr.s, cx: hdr.c[0], cz: hdr.c[1], t, DBG,
        pos: gg.attributes.position.array, uv: gg.attributes.uv.array, nrm: gg.attributes.normal.array,
        idx: gg.index.array, nv0: nv, ni0: idx.length, pos0: pos, idx0: idx,
      };
      cache.set(key, res); return res;
    }
    const res = { hdr, S: 1 / hdr.s, cx: hdr.c[0], cz: hdr.c[1], t, DBG, pos, uv, nrm, idx, nv0: nv, ni0: idx.length, pos0: pos, idx0: idx };
    cache.set(key, res); return res;
  }
  const globals = run('({BLD, ROADS, onPave, onRoad, nearPave, nearBld, onElev, clearBld, deepBld, nearestRoad})');
  return { ctx, run, tiles, tileGeom, CITY: ctx.CITY, ...globals,
    onPave: ctx.onPave, onRoad: ctx.onRoad, nearPave: ctx.nearPave, nearBld: ctx.nearBld,
    onElev: ctx.onElev, clearBld: ctx.clearBld, deepBld: ctx.deepBld, nearestRoad: ctx.nearestRoad };
}
module.exports = { init };
