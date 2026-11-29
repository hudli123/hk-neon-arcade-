// hkcity_artifacts.cjs — count LandsD tile-mesh artifact classes that survive the runtime
// v74 TCUT (hkcity.html loadTile): per class, triangle count + world m², per tile and citywide.
// Usage: node tools/hkcity_artifacts.cjs [--out <json>] [--only <sheet,sheet...>] [--rule v1|v2] [--anchors <dir>] [--cutgrid <dir>]
const fs = require('fs'), vm = require('vm'), path = require('path'), zlib = require('node:zlib');
const root = path.join(__dirname, '..');
const argv = process.argv.slice(2);
const OUT = argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : '/home/ubuntu/qtest/gf/artifacts_base.json';
const ONLY = argv.includes('--only') ? argv[argv.indexOf('--only') + 1].split(',') : null;
const RULE = argv.includes('--rule') ? argv[argv.indexOf('--rule') + 1] : 'v1';   // v1 = v74 (YM 5), v2 = YM 6 + R2 blade cut
const ANCH = argv.includes('--anchors') ? argv[argv.indexOf('--anchors') + 1] : null;   // dir with prA bays.json + out/rt_pos.json for falsifier (b)
const CUTG = argv.includes('--cutgrid') ? argv[argv.indexOf('--cutgrid') + 1] : null;   // dir to write/read v1 cut-vert set (falsifier b needs v1 cuts)
const T0 = Date.now();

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
  if (s.includes('window.CITY = JSON.parse')) run(s);
}
run(fs.readFileSync(path.join(root, 'hkcity_geometry.js'), 'utf8'));
run(section('function b64i16', '// ---------- 天空'));

// ---- ELEV.surf port (hkcity.html ~838-925): strip() only emits SEG entries ----
ctx.ELEV = (() => {
  const E = ctx.CITY.elev || { road: [], foot: [] }, SEG = [], G = new Map(), GS = 20;
  function strip(pts, hw, kind, pillarGap) {
    for (let k = 0; k + 1 < pts.length; k++) SEG.push([pts[k][0], pts[k][1], pts[k][2], pts[k + 1][0], pts[k + 1][1], pts[k + 1][2], hw, kind]);
  }
  for (const [w, pts] of E.road) strip(pts, w / 2, 'r', 26);
  for (const [w, kind, covered, pts] of E.foot) {
    let src = pts;
    if (kind >= 1) {
      src = []; for (let k = 0; k + 1 < pts.length; k++) { const a = pts[k], b = pts[k + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.35)); for (let q = 0; q < n; q++) { const t = q / n; src.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); } }
      src.push(pts[pts.length - 1]);
    }
    strip(src, w / 2, kind >= 1 ? 's' : 'f', 18);
  }
  SEG.forEach((sg, i) => {
    const [ax, az, , bx, bz, , hw] = sg;
    for (let gx = Math.floor((Math.min(ax, bx) - hw) / GS); gx <= Math.floor((Math.max(ax, bx) + hw) / GS); gx++)
      for (let gz = Math.floor((Math.min(az, bz) - hw) / GS); gz <= Math.floor((Math.max(az, bz) + hw) / GS); gz++) { const k = gx * 100000 + gz; if (!G.has(k)) G.set(k, []); G.get(k).push(i); }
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

// PAV/road triangulation + onPave/onRoad/nearBld/onElev (vm needs the groups arrays, not the meshes)
run('{' + section('  const COL = [0x60636a', '  const flat =') +
  '{' + section('    const CS = 8, gkey', '  if (window.KERB && KERB.mh)') + '}');
run(section('function nearestRoad(x, z)', '  return best;') + '  return best;\n}');
const { BLD, ROADS, onPave, onRoad, nearPave, nearBld, onElev, nearestRoad } = run('({BLD, ROADS, onPave, onRoad, nearPave, nearBld, onElev, nearestRoad})');

// exact footprint containment + edge distance, grid-indexed over every ring[0]
const CS = 8, gkey = (x, z) => Math.floor(x / CS) * 65536 + Math.floor(z / CS);
const fgrid = new Map(), FR = [];
for (let bi = 0; bi < BLD.length; bi++) {
  const r = BLD[bi].rings[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const ei = FR.push({ r, x0, x1, z0, z1 }) - 1;
  for (let gx = Math.floor(x0 / CS); gx <= Math.floor(x1 / CS); gx++) for (let gz = Math.floor(z0 / CS); gz <= Math.floor(z1 / CS); gz++) { const k = gx * 65536 + gz; (fgrid.get(k) || fgrid.set(k, []).get(k)).push(ei); }
}
const inR = (r, x, z) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [c, d] = r[j]; if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) ins = !ins; } return ins; };
const dEdge = (r, x, z) => { let m = 1e9; for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length], dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - a) * dz) / l2)), ex = a + dx * t - x, ez = a + dz * t - z; m = Math.min(m, ex * ex + ez * ez); } return Math.sqrt(m); };
// candidate rings near a point (rings whose bbox expanded by 1.6 covers it, plus containing rings)
function fpInfo(x, z) {   // {inFoot, edgeD}
  let inFoot = false, edgeD = 1e9;
  const seen = new Set();
  for (let gx = Math.floor((x - 1.6) / CS); gx <= Math.floor((x + 1.6) / CS); gx++)
    for (let gz = Math.floor((z - 1.6) / CS); gz <= Math.floor((z + 1.6) / CS); gz++)
      for (const i of fgrid.get(gx * 65536 + gz) || []) {
        if (seen.has(i)) continue; seen.add(i);
        const e = FR[i];
        if (x >= e.x0 - 1.6 && x <= e.x1 + 1.6 && z >= e.z0 - 1.6 && z <= e.z1 + 1.6) {
          if (inR(e.r, x, z)) inFoot = true;
          const d = dEdge(e.r, x, z); if (d < edgeD) edgeD = d;
        }
      }
  return { inFoot, edgeD };
}

const tiles = ctx.CITY.tiles.map((t, i) => ({ ...t, i }));
const empty = () => ({ tris: 0, area: 0 });
const city = { kept: empty(), cut: empty(), cutR1: empty(), cutR2: empty(), F1: empty(), F2: empty(), F3: empty(), F4: empty(), F5: empty() };
const perTile = [], cells = new Map();   // F1 area per 8 m cell
const bladeCells = new Map();   // falsifier (a): cut tris that look like real walls, per 8 m cell
let anchors = [];   // falsifier (b): snapped bay/sign anchor points
if (ANCH) {
  const ss = scripts.find(s => s.includes('window.HK_FACADE_SNAP = {'));
  const S = JSON.parse(ss.slice(ss.indexOf('{'), ss.lastIndexOf('}') + 1));
  const dec = (s) => { const b = Buffer.from(s, 'binary'), a = new Int8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b[i]; return a; };
  const sbays = dec(S.bays), ssigns = dec(S.signs);
  const bj = JSON.parse(fs.readFileSync(path.join(ANCH, 'bays.json')));
  (bj.bays || bj).forEach((B, i) => { const sc = sbays[i]; if (sc && sc !== 0 && sc !== 127) anchors.push({ x: B[0] - B[3] * sc / 10, z: B[1] - B[4] * sc / 10, t: 'bay', i }); });
  const rt = JSON.parse(fs.readFileSync(path.join(ANCH, 'out', 'rt_pos.json')));
  let si = 0;
  for (const rec of [...(rt.neon || []), ...(rt.pack || [])]) { const sc = ssigns[si++]; if (sc && sc !== 0 && sc !== 127) anchors.push({ x: rec[0] - rec[2] * sc / 10, z: rec[1] - rec[3] * sc / 10, t: 'sign', i: si - 1 }); }
  console.log(`anchors: ${anchors.length} snapped bays+signs`);
}
// 0.5 m raster grid of cut triangles (for falsifier b)
const CGS = 0.5, cutGrid = new Set();
const cgMark = (x, z) => cutGrid.add(Math.round(x / CGS) * 400000 + Math.round(z / CGS));
const cgHas = (x, z) => cutGrid.has(Math.round(x / CGS) * 400000 + Math.round(z / CGS));
if (CUTG && fs.existsSync(path.join(CUTG, 'cutgrid_' + RULE + '.json'))) { for (const c of JSON.parse(fs.readFileSync(path.join(CUTG, 'cutgrid_' + RULE + '.json')))) cutGrid.add(c); }

function tileTris(t) {
  const buf = zlib.gunzipSync(fs.readFileSync(path.join(root, 'tiles', t.s + '.bin.gz')));
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const hl = dv.getUint32(4, true), hdr = JSON.parse(buf.slice(8, 8 + hl).toString());
  let o = 8 + hl; const nv = hdr.nv;
  const pos = new Int16Array(buf.buffer, buf.byteOffset + o, nv * 3); o += nv * 6; o += nv * 4;
  o += nv * 3 + (4 - nv * 3 % 4) % 4; o += (4 - o % 4) % 4;
  const idx = new Uint32Array(buf.buffer, buf.byteOffset + o, hdr.ni);
  return { pos, idx, hdr, S: 1 / hdr.s, cx: hdr.c[0], cz: hdr.c[1] };
}

const list = ONLY ? tiles.filter(t => ONLY.includes(t.s)) : tiles;
for (const t of list) {
  const { pos, idx, S, cx, cz } = tileTris(t);
  const YM = (RULE === 'v2' ? 6 : 5) / S;   // YM = YMm * hdr.s in raw units
  const vk = (V) => ((pos[V] + 32768) * 65536 + pos[V + 1] + 32768) * 65536 + pos[V + 2] + 32768;
  const cutV = new Set(), half = [], stat = { s: t.s, tris: idx.length / 3 };
  const rec = {};
  for (const k of ['kept', 'cut', 'cutR1', 'cutR2', 'F1', 'F2', 'F3', 'F4', 'F5']) { rec[k] = empty(); }
  const add = (k, area) => { rec[k].tris++; rec[k].area += area; city[k].tris++; city[k].area += area; };
  const meta = [];   // per-tri info for kept tris (needed by 'half' pass + classification)
  for (let q = 0; q < idx.length; q += 3) {
    const A = idx[q] * 3, B = idx[q + 1] * 3, C = idx[q + 2] * 3;
    const low = pos[A + 1] < YM && pos[B + 1] < YM && pos[C + 1] < YM;
    let cut = false, np = 0, pcx = 0, pcz = 0;
    if (low) {
      pcx = (pos[A] + pos[B] + pos[C]) * S / 3 + cx; pcz = (pos[A + 2] + pos[B + 2] + pos[C + 2]) * S / 3 + cz;
      np = onPave(pcx, pcz) ? 1 : 0;
      for (const V of [A, B, C]) if (np < 2 && onPave(pcx + (pos[V] * S + cx - pcx) * 0.8, pcz + (pos[V + 2] * S + cz - pcz) * 0.8)) np++;
      if (np >= 2) cut = true;
      else if (!nearBld(pcx, pcz) && !onElev(pcx, pcz) && (onRoad(pcx, pcz) || nearPave(pcx, pcz))) cut = true;
      if (cut) { rec.cutR1.tris++; city.cutR1.tris++; cutV.add(vk(A)); cutV.add(vk(B)); cutV.add(vk(C)); }
      else if (np) half.push(q);
    }
    if (!cut && RULE === 'v2' && !(low && np)) {
      const mn = Math.min(pos[A + 1], pos[B + 1], pos[C + 1]), mx = Math.max(pos[A + 1], pos[B + 1], pos[C + 1]);
      if (mn < 2 / S && mx <= 30 / S) {
        const bx = (pos[A] + pos[B] + pos[C]) * S / 3 + cx, bz = (pos[A + 2] + pos[B + 2] + pos[C + 2]) * S / 3 + cz;
        if (!onElev(bx, bz)) {
          const fc = fpInfo(bx, bz);
          if (!(fc.inFoot && fc.edgeD > 1)) {
            let hit = 0;
            for (const V of [A, B, C]) if (pos[V + 1] < 2 / S) { const vx = pos[V] * S + cx, vz = pos[V + 2] * S + cz; if (onPave(vx, vz)) { const f = fpInfo(vx, vz); if (!f.inFoot && f.edgeD >= 0.75) { hit = 1; break; } } }
            if (hit) { cut = true; rec.cutR2.tris++; city.cutR2.tris++; cutV.add(vk(A)); cutV.add(vk(B)); cutV.add(vk(C)); }
          }
        }
      }
    }
    meta.push({ q, cut, halfCand: low && !cut && np === 1 });
  }
  const halfCut = new Set();
  for (const q of half) { const A = idx[q] * 3, B = idx[q + 1] * 3, C = idx[q + 2] * 3; if ((cutV.has(vk(A)) + cutV.has(vk(B)) + cutV.has(vk(C))) >= 2) halfCut.add(q); }
  // second pass: classify kept triangles
  for (let q = 0, qi = 0; q < idx.length; q += 3, qi++) {
    const A = idx[q] * 3, B = idx[q + 1] * 3, C = idx[q + 2] * 3;
    const ax = pos[A] * S + cx, ay = pos[A + 1] * S, az = pos[A + 2] * S + cz;
    const bx = pos[B] * S + cx, by = pos[B + 1] * S, bz = pos[B + 2] * S + cz;
    const ddx = pos[C] * S + cx, ddy = pos[C + 1] * S, ddz = pos[C + 2] * S + cz;
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = ddx - ax, wy = ddy - ay, wz = ddz - az;
    const area = 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
    if (meta[qi].cut || halfCut.has(q)) {
      add('cut', area);
      if (CUTG || ANCH) for (let gx = Math.floor(Math.min(ax, bx, ddx) / CGS); gx <= Math.floor(Math.max(ax, bx, ddx) / CGS); gx++) for (let gz = Math.floor(Math.min(az, bz, ddz) / CGS); gz <= Math.floor(Math.max(az, bz, ddz) / CGS); gz++) cgMark(gx * CGS, gz * CGS);
      const nl = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) || 1, nyc = (uz * wx - ux * wz) / nl;
      const ys = [ay, by, ddy].sort((p, q) => p - q);
      if (Math.abs(nyc) < 0.15 && ys[0] < 2 && ys[1] - ys[0] <= 0.3 && ys[2] > 6) {
        const ck = Math.floor((ax + bx + ddx) / 3 / CS) * 1e6 + Math.floor((az + bz + ddz) / 3 / CS);
        bladeCells.set(ck, (bladeCells.get(ck) || 0) + area);
      }
      continue;
    }
    add('kept', area);
    const minY = Math.min(ay, by, ddy), maxY = Math.max(ay, by, ddy);
    const px = (ax + bx + ddx) / 3, pz = (az + bz + ddz) / 3;
    const pv = onPave(px, pz), rd = onRoad(px, pz), el = onElev(px, pz);
    const fp = (pv || rd) ? fpInfo(px, pz) : null;
    const clear = fp && !fp.inFoot && fp.edgeD > 0.5;
    if (pv && !el && clear && minY < 2 && maxY >= 5) { add('F1', area); const ck = Math.floor(px / CS) * 1e6 + Math.floor(pz / CS); cells.set(ck, (cells.get(ck) || 0) + area); }
    if (rd && !el && clear && minY < 6) add('F2', area);
    if (maxY < 6 && pv) {   // would YM=6 catch it? needs np>=2 or the else-branch at centroid
      let n6 = pv ? 1 : 0;
      for (const V of [[ax, az], [bx, bz], [ddx, ddz]]) if (n6 < 2 && onPave(px + (V[0] - px) * 0.8, pz + (V[1] - pz) * 0.8)) n6++;
      if (n6 >= 2 || (!nearBld(px, pz) && !onElev(px, pz) && (rd || nearPave(px, pz)))) add('F3', area);
    }
    if (pv && clear && minY >= 2) add('F4', area);
    if (nearBld(px, pz) && minY < 2 && maxY >= 5) {
      let pvAny = pv, inN = 0, outN = 0;
      for (const V of [[ax, az], [bx, bz], [ddx, ddz]]) {
        if (!pvAny && onPave(V[0], V[1])) pvAny = true;
        const f = fpInfo(V[0], V[1]);
        if (f.inFoot) inN++; else if (f.edgeD > 0.5) outN++;
      }
      if (pvAny && inN && outN) add('F5', area);
    }
  }
  perTile.push({ s: t.s, ...Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, { tris: v.tris, area: +v.area.toFixed(1) }])) });
}

const fmt = (o) => `${o.tris} tris / ${o.area.toFixed(0)} m²`;
console.log(`rule ${RULE}: citywide kept ${fmt(city.kept)} | cut ${fmt(city.cut)} (R1 ${city.cutR1.tris} / R2 ${city.cutR2.tris})`);
for (const k of ['F1', 'F2', 'F3', 'F4', 'F5']) console.log(`  ${k}: ${fmt(city[k])}`);
const topB = [...bladeCells.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, a]) => {
  const gx = Math.round(k / 1e6), gz = k - gx * 1e6, x = gx * CS + 4, z = gz * CS + 4, r = nearestRoad(x, z);
  return { x, z, area: +a.toFixed(1), road: r ? r.name[0] : null };
});
console.log('\ntop 15 falsifier-(a) wall-like clusters (8 m) in cut set:'); topB.forEach(c => console.log(`  (${c.x},${c.z})  ${c.area} m²  ${c.road}`));
if (CUTG) fs.writeFileSync(path.join(CUTG, 'cutgrid_' + RULE + '.json'), JSON.stringify([...cutGrid]));
let falsB = null;
if (anchors.length) { falsB = anchors.filter(a => { for (let gx = Math.round(a.x / CGS) - 1; gx <= Math.round(a.x / CGS) + 1; gx++) for (let gz = Math.round(a.z / CGS) - 1; gz <= Math.round(a.z / CGS) + 1; gz++) if (cutGrid.has(gx * 400000 + gz)) return true; return false; }); console.log(`\nfalsifier (b): ${falsB.length} snapped anchors within ~0.7 m of a cut triangle`); falsB.slice(0, 20).forEach(a => console.log(`  ${a.t} ${a.i} (${a.x.toFixed(1)},${a.z.toFixed(1)})`)); }
const topT = [...perTile].sort((a, b) => b.F1.area - a.F1.area).slice(0, 20);
console.log('\ntop 20 tiles by F1 area:'); topT.forEach(t => console.log(`  ${t.s}  ${t.F1.tris} tris  ${t.F1.area.toFixed(0)} m²`));
const topC = [...cells.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, a]) => {
  const gx = Math.round(k / 1e6), gz = k - gx * 1e6, x = gx * CS + 4, z = gz * CS + 4, r = nearestRoad(x, z);
  return { x, z, area: +a.toFixed(1), road: r ? r.name[0] : null };
});
console.log('\ntop 20 clusters (8 m) by F1 area:'); topC.forEach(c => console.log(`  (${c.x},${c.z})  ${c.area} m²  ${c.road}`));

fs.writeFileSync(OUT, JSON.stringify({ rule: RULE, city, perTile, topTiles: topT, topCells: topC, topBlades: topB, falsB }, null, 1));
console.log(`\nwrote ${OUT} in ${((Date.now() - T0) / 1000).toFixed(0)} s`);
