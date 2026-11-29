// Snap shopfront pictures + hanging signs onto the real LandsD tile mesh.
// For every bay on a tiled building: 3 frontage samples x 2 heights (1.5/4 m), horizontal
// rays +/-out to 6 m vs that tile's triangles; nearer hit signed (+out = picture buried,
// -out = picture floating), median over valid samples. Same for each sign anchor (1 sample).
// Code = Int8 of (median+0.05)*10; 127 hides (no wall or |d|>3); non-tiled -> 0.
// Embeds window.HK_FACADE_SNAP into hkcity.html next to HK_SHOP_LAYOUT. --check to verify.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const root = path.join(__dirname, '..');
const file = path.join(root, 'hkcity.html');
const html = fs.readFileSync(file, 'utf8');
const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi), m => m[1]);
const app = scripts.find(s => s.includes('const BLD = readPolys'));

function section(start, stop) {
  const a = app.indexOf(start), b = app.indexOf(stop, a + start.length);
  if (a < 0 || b < 0) throw Error('missing: ' + start);
  return app.slice(a, b);
}
const ctx = { performance, atob, console, location: { search: '' }, FSNAP: null };
// SIGNPACK must come from the real embedded script (regex above): its `r` aspect
// ratios decide which packMat signs get skipped, so the index order matches the page.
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
run(section('let onSidewalk', '// Meshy 路邊嘢'));
run('{' + section('  const COL = [0x60636a', '  const flat =') +
  '{' + section('    const CS = 8, gkey', '  if (window.KERB && KERB.mh)') + '}');
run('const LIFT = +((location.search.match(/[?&]lift=([\\d.]+)/) || [])[1] || 0);' + section('const GS = 20', '// ---------- 路邊嘢'));
run(section('function nearestRoad(x, z)', '  return best;') + '  return best;\n}');
run(section('const WBOX = WAT.map', 'const SHOPF = (() => {'));

// Bays in BAYS.push order + the layoutKey computed by the same section.
const bayRun = run('(()=>{const SH=window.SHOPS, out=[];\n' +
  section('  const P = [], UV = [], WALLSEEN', '      const ci = (Math.floor') +
  'out.push([mx,mz,wx,wz,ox,oz,hw,bi,k,wallOffset]);\n' +
  '} } return {out, key: layoutKey};})()');
const bays = bayRun.out, layoutKey = bayRun.key;

let signBody = section('  for (const r of ROADS) {', '  const g = new THREE.BufferGeometry()');
signBody = signBody.replace('PP.push(...A, ...B, ...C, ...A, ...C, ...D, ...B, ...A, ...D, ...B, ...D, ...C);',
  'out.push([wx,wz,-nx*side,-nz*side,y0,y0+H,1,rayWallBi(x,z,nx*side,nz*side,30)[2]]);')
  .replace('P.push(...A, ...B, ...C, ...A, ...C, ...D); UV.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);',
  'out.push([wx,wz,-nx*side,-nz*side,h0,h0+hh,0,rayWallBi(x,z,nx*side,nz*side,30)[2]]);');
// rayWall twin that also returns the hit wall edge's building index (edge[5]).
const signs = run('(()=>{const P=[],UV=[],PP=[],PUV=[],lampPts=[],markP=[],out=[],packMat=window.SIGNPACK?{}:null; let nSign=0;\n' +
  'function rayWallBi(x, z, dx, dz, maxD) { let best = maxD, top = 0, hitBi = -1;\n' +
  '  for (let t = 0; t <= maxD; t += GS * 0.7) { const list = WALLS.get(gkey(x + dx * t, z + dz * t)); if (!list) continue;\n' +
  '    for (const [ax, az, cx, cz, tp, bi] of list) {\n' +
  '      const ex = cx - ax, ez = cz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-6) continue;\n' +
  '      const u = ((ax - x) * ez - (az - z) * ex) / den, v = ((ax - x) * dz - (az - z) * dx) / den;\n' +
  '      if (u > 0.3 && u < best && v >= 0 && v <= 1) { best = u; top = tp; hitBi = bi; } } }\n' +
  '  return [best, top, hitBi]; }\n' +
  signBody + 'return out;})()');
const meta = run('JSON.stringify({btile:CITY.btile, bkeep:CITY.bkeep||null, base:BLD.map(b=>b.h[0]), rings:BLD.map(b=>b.rings[0])})');
const { btile, bkeep, base, rings } = JSON.parse(meta);
const TILES = run('JSON.stringify(CITY.tiles.map(t=>({s:t.s,c:t.c})))');
const tiles = JSON.parse(TILES);

// ---- tile meshes (same parse as loadTile in hkcity.html) ----
const LIFT = +((process.env.LIFT || 0) * 1);
const tileCache = new Map();
function tileTris(ti) {
  if (tileCache.has(ti)) return tileCache.get(ti);
  const t = tiles[ti], buf = zlib.gunzipSync(fs.readFileSync(path.join(root, 'tiles', t.s + '.bin.gz')));
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const hl = dv.getUint32(4, true), hdr = JSON.parse(buf.slice(8, 8 + hl).toString());
  let o = 8 + hl; const nv = hdr.nv;
  const pos = new Int16Array(buf.buffer, buf.byteOffset + o, nv * 3); o += nv * 6; o += nv * 4;
  o += nv * 3 + (4 - nv * 3 % 4) % 4; o += (4 - o % 4) % 4;
  const idx = new Uint32Array(buf.buffer, buf.byteOffset + o, hdr.ni);
  const S = 1 / hdr.s, cx = hdr.c[0], cz = hdr.c[1];
  const CS = 4, grid = new Map();
  for (let q = 0; q < idx.length; q += 3) {
    const a = idx[q] * 3, b = idx[q + 1] * 3, c = idx[q + 2] * 3;
    const mnx = Math.min(pos[a] * S + cx, pos[b] * S + cx, pos[c] * S + cx), mxx = Math.max(pos[a] * S + cx, pos[b] * S + cx, pos[c] * S + cx);
    const mnz = Math.min(pos[a + 2] * S + cz, pos[b + 2] * S + cz, pos[c + 2] * S + cz), mxz = Math.max(pos[a + 2] * S + cz, pos[b + 2] * S + cz, pos[c + 2] * S + cz);
    for (let gx = Math.floor(mnx / CS); gx <= Math.floor(mxx / CS); gx++) for (let gz = Math.floor(mnz / CS); gz <= Math.floor(mxz / CS); gz++) {
      const k = gx * 100000 + gz; let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(q); }
  }
  const T = { pos, idx, S, cx, cz, grid, CS };
  tileCache.set(ti, T); return T;
}
function rayMesh(T, px, y, pz, dx, dz, maxD) {
  const { pos, idx, S, cx, cz, grid, CS } = T; let best = maxD;
  const seen = new Set(), steps = Math.ceil(maxD / (CS / 2)) + 1;
  for (let s = 0; s <= steps; s++) {
    const gx = Math.floor((px + dx * s * CS / 2) / CS), gz = Math.floor((pz + dz * s * CS / 2) / CS);
    const L = grid.get(gx * 100000 + gz); if (L) for (const q of L) seen.add(q);
  }
  for (const q of seen) {
    const a = idx[q] * 3, b = idx[q + 1] * 3, c = idx[q + 2] * 3;
    const ax = pos[a] * S + cx, ay = pos[a + 1] * S, az = pos[a + 2] * S + cz;
    const bx = pos[b] * S + cx, by = pos[b + 1] * S, bz = pos[b + 2] * S + cz;
    const cxx = pos[c] * S + cx, cy = pos[c + 1] * S, czz = pos[c + 2] * S + cz;
    if (y < Math.min(ay, by, cy) || y > Math.max(ay, by, cy)) continue;
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cxx - ax, e2y = cy - ay, e2z = czz - az;
    const crx = 0 * e2z - dz * e2y, cry = dz * e2x - dx * e2z, crz = dx * e2y - 0 * e2x;
    const det = e1x * crx + e1y * cry + e1z * crz;
    if (Math.abs(det) < 1e-9) continue;
    const inv = 1 / det;
    const sxv = px - ax, syv = y - ay, szv = pz - az;
    const u = (sxv * crx + syv * cry + szv * crz) * inv;
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const qx = syv * e1z - szv * e1y, qy = szv * e1x - sxv * e1z, qz = sxv * e1y - syv * e1x;
    const v = (dx * qx + 0 * qy + dz * qz) * inv;
    if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 1e-4 && t < best) best = t;
  }
  return best;
}
function sampleD(T, px, y, pz, ox, oz) {
  const out = rayMesh(T, px, y, pz, ox, oz, 6), inn = rayMesh(T, px, y, pz, -ox, -oz, 6);
  if (out >= 6 && inn >= 6) return null;
  return out <= inn ? +out : -inn;
}
function codeOf(ds) {
  if (ds.length === 0) return 127;
  const s = [...ds].sort((x, y) => x - y), m = s[Math.floor(s.length / 2)];
  if (Math.abs(m) > 3) return 127;
  return Math.round((m + 0.05) * 10);
}
function biAt(x, z) {
  for (let bi = 0; bi < rings.length; bi++) {
    const r = rings[bi]; let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
    if (c) return bi; }
  return -1;
}

const baysC = new Int8Array(bays.length), signsC = new Int8Array(signs.length);
let bBox = 0, bWeak = 0, sBox = 0, sWeak = 0;
bays.forEach((B, i) => {
  const [mx, mz, wx, wz, ox, oz, hw, bi] = B, ti = btile[bi];
  const boxLo = bkeep ? base[bi] / 10 : 1e9, boxHi = bkeep ? bkeep[bi] / 10 + LIFT : -1e9, boxDrawn = boxHi > boxLo + 0.5;
  if (ti < 0) return;
  if (boxDrawn && boxHi > 0 && boxLo < 5) { bBox++; return; }
  const T = tileTris(ti), ds = [];
  for (const a of [0, -0.7, 0.7]) {
    const px = mx + wx * a * hw, pz = mz + wz * a * hw;
    for (const h of [1.5, 4]) { const d = sampleD(T, px, LIFT + h, pz, ox, oz); if (d !== null) ds.push(d); }
  }
  if (ds.length < 4) { bWeak++; return; }
  const s = [...ds].sort((x, y) => x - y), m = s[Math.floor(s.length / 2)], spread = s[s.length - 1] - s[0];
  if (spread > 0.6 || Math.abs(m) > 4) { bWeak++; return; }
  baysC[i] = Math.round((m + 0.05) * 10);
});
signs.forEach((S, i) => {
  const [x, z, dx, dz, y, yTop, , bi] = S;
  if (bi < 0 || bi === undefined || btile[bi] < 0) return;
  const sLo = bkeep ? base[bi] / 10 : 1e9, sHi = bkeep ? bkeep[bi] / 10 + LIFT : -1e9;
  if (bkeep && sHi > sLo + 0.5 && yTop > sLo && y < sHi) { sBox++; return; }
  const d = sampleD(tileTris(btile[bi]), x, LIFT + y, z, dx, dz);
  if (d === null || Math.abs(d) > 4) { sWeak++; return; }
  signsC[i] = Math.round((d + 0.05) * 10);
});

const key = layoutKey + ':' + bays.length + ':' + signs.length;
const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const out = `<script>window.HK_FACADE_SNAP = ${JSON.stringify({ key, bays: b64(baysC), signs: b64(signsC) })};</script>`;
const marker = /<script>window\.HK_FACADE_SNAP = [^\n]*?;<\/script>/;
let updated;
if (marker.test(html)) updated = html.replace(marker, () => out);
else {
  const anchor = /<script>window\.HK_SHOP_LAYOUT = [^\n]*?;<\/script>/;
  if (!anchor.test(html)) throw Error('Cannot find embedded shop layout');
  updated = html.replace(anchor, m => m + '\n' + out);
}
if (process.argv.includes('--check')) {
  if (updated !== html) throw Error('Facade snap is stale. Run node tools/build_hkcity_facade_snap.cjs');
  console.log('check ok');
} else {
  fs.writeFileSync(file, updated);
}
console.log(`${bays.length} bays (${bBox} box / ${bWeak} weak -> 0), ${signs.length} signs (${sBox} box / ${sWeak} weak -> 0), key ${key}`);
