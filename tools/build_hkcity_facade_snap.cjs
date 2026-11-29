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
const meta = run('JSON.stringify({btile:CITY.btile, bkeep:CITY.bkeep||null, hh:BLD.map(b=>b.h), rings:BLD.map(b=>b.rings[0])})');
const { btile, bkeep, hh, rings } = JSON.parse(meta);
const base = hh.map(h => h[0]);
const TILES = run('JSON.stringify(CITY.tiles.map(t=>({s:t.s,c:t.c})))');
const tiles = JSON.parse(TILES);
const TC = require('./hkcity_tcut.cjs').init(root);   // verbatim runtime TCUT (v2): rays hit what is actually drawn

// ---- tile meshes (same parse as loadTile in hkcity.html) ----
const LIFT = +((process.env.LIFT || 0) * 1);
const tileCache = new Map(), cutCache = new Map();
function tileTrisCut(ti) {   // post-TCUT v2 geometry — same triangles the page draws
  if (cutCache.has(ti)) return cutCache.get(ti);
  const t = tiles[ti], g = TC.tileGeom(t.s, 2);
  const { pos, idx, S, cx, cz } = g;
  const CS = 4, grid = new Map();
  for (let q = 0; q < idx.length; q += 3) {
    const a = idx[q] * 3, b = idx[q + 1] * 3, c = idx[q + 2] * 3;
    const mnx = Math.min(pos[a] * S + cx, pos[b] * S + cx, pos[c] * S + cx), mxx = Math.max(pos[a] * S + cx, pos[b] * S + cx, pos[c] * S + cx);
    const mnz = Math.min(pos[a + 2] * S + cz, pos[b + 2] * S + cz, pos[c + 2] * S + cz), mxz = Math.max(pos[a + 2] * S + cz, pos[b + 2] * S + cz, pos[c + 2] * S + cz);
    for (let gx = Math.floor(mnx / CS); gx <= Math.floor(mxx / CS); gx++) for (let gz = Math.floor(mnz / CS); gz <= Math.floor(mxz / CS); gz++) {
      const k = gx * 100000 + gz; let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(q); }
  }
  const T = { pos, idx, S, cx, cz, grid, CS };
  cutCache.set(ti, T); return T;
}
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
// Port of window.autoKeep: per building, the mesh-coverage drop level kx = yb + 0.5
// (world y, includes LIFT). Only tiled, non-type-5 buildings mapped to that tile.
function autoKeepKx() {
  const kx = {};
  const byTile = new Map();
  for (let bi = 0; bi < btile.length; bi++) {
    const k = btile[bi];
    if (k >= 0 && hh[bi][2] !== 5) (byTile.get(k) || byTile.set(k, []).get(k)).push(bi);
  }
  for (const [ti, bl] of byTile) {
    const B = bl.map(bi => {
      const r = rings[bi], y0 = hh[bi][0] / 10; let P = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let k = 0; k < r.length; k++) { const a = r[k], c = r[(k + 1) % r.length]; P += Math.hypot(c[0] - a[0], c[1] - a[1]); x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); z0 = Math.min(z0, a[1]); z1 = Math.max(z1, a[1]); }
      return { bi, r, y0, y1: y0 + hh[bi][1] / 10, P, x0: x0 - 2, x1: x1 + 2, z0: z0 - 2, z1: z1 + 2, cov: new Float64Array(400) };
    });
    const G = new Map(), CS = 8, key = (gx, gz) => gx * 65536 + gz;
    B.forEach((o, i) => { for (let gx = Math.floor(o.x0 / CS); gx <= Math.floor(o.x1 / CS); gx++) for (let gz = Math.floor(o.z0 / CS); gz <= Math.floor(o.z1 / CS); gz++) { const k = key(gx, gz); (G.get(k) || G.set(k, []).get(k)).push(i); } });
    const near = (o, x, z) => { const r = o.r; for (let k = 0; k < r.length; k++) { const a = r[k], c = r[(k + 1) % r.length], dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)), ex = a[0] + dx * t - x, ez = a[1] + dz * t - z; if (ex * ex + ez * ez < 4) return true; } return false; };
    const { pos, idx, S, cx, cz } = tileTris(ti), n = pos.length / 3, W = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { W[i * 3] = pos[i * 3] * S + cx; W[i * 3 + 1] = pos[i * 3 + 1] * S + LIFT; W[i * 3 + 2] = pos[i * 3 + 2] * S + cz; }
    const sx = [0, 0], sz = [0, 0];
    for (let t = 0; t < idx.length; t += 3) {
      const A = idx[t] * 3, C = idx[t + 1] * 3, D = idx[t + 2] * 3, V = [A, C, D];
      const ux = W[C] - W[A], uy = W[C + 1] - W[A + 1], uz = W[C + 2] - W[A + 2], wx = W[D] - W[A], wy = W[D + 1] - W[A + 1], wz = W[D + 2] - W[A + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; if (ny * ny > 0.5 * (nx * nx + ny * ny + nz * nz)) continue;
      const ya = W[A + 1], yb = W[C + 1], yc = W[D + 1], lo = Math.min(ya, yb, yc), hi = Math.max(ya, yb, yc);
      for (let y = Math.max(0, Math.floor(lo)) + 0.5; y < hi && y < 400; y++) {
        let m = 0; for (let e = 0; e < 3 && m < 2; e++) { const P0 = V[e], P1 = V[(e + 1) % 3], y0 = W[P0 + 1], y1 = W[P1 + 1]; if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue; const f = (y - y0) / (y1 - y0); sx[m] = W[P0] + (W[P1] - W[P0]) * f; sz[m] = W[P0 + 2] + (W[P1 + 2] - W[P0 + 2]) * f; m++; }
        if (m < 2) continue; const len = Math.hypot(sx[1] - sx[0], sz[1] - sz[0]), mx = (sx[0] + sx[1]) / 2, mz = (sz[0] + sz[1]) / 2, cand = G.get(key(Math.floor(mx / CS), Math.floor(mz / CS))); if (!cand) continue;
        for (const i of cand) { const o = B[i]; if (mx >= o.x0 && mx <= o.x1 && mz >= o.z0 && mz <= o.z1 && near(o, mx, mz)) o.cov[Math.floor(y)] += len; }
      }
    }
    for (const o of B) { const s0 = Math.ceil(o.y0 + 1), k0 = bkeep ? bkeep[o.bi] / 10 : 0, r = (y) => o.cov[y] / o.P; let yb = -1;
      for (let y = s0; y < 397; y++) if (r(y) >= 0.5 && r(y + 1) >= 0.5 && r(y + 2) >= 0.5) { yb = y; break; }
      if (yb < 0 || yb - o.y0 < 8 || yb < k0 + 1) continue; let sum = 0; for (let y = s0; y < yb; y++) sum += Math.min(1, r(y)); if (sum / Math.max(1, yb - s0) >= 0.25) continue;
      kx[o.bi] = yb + 0.5; }
  }
  return kx;
}
const kx = autoKeepKx();
if (process.env.KX_DUMP) fs.writeFileSync(process.env.KX_DUMP, JSON.stringify(kx));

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
  const boxLo = bkeep ? base[bi] / 10 : 1e9, boxHi = Math.max(bkeep ? bkeep[bi] / 10 + LIFT : -1e9, kx[bi] || -1e9), boxDrawn = boxHi > boxLo + 0.5;
  if (ti < 0) return;
  if (boxDrawn && boxHi > 0 && boxLo < 5) { bBox++; return; }
  const T = tileTrisCut(ti), ds = [];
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
  const sLo = bkeep ? base[bi] / 10 : 1e9, sHi = Math.max(bkeep ? bkeep[bi] / 10 + LIFT : -1e9, kx[bi] || -1e9);
  if (sHi > sLo + 0.5 && yTop > sLo && y < sHi) { sBox++; return; }
  const d = sampleD(tileTrisCut(btile[bi]), x, LIFT + y, z, dx, dz);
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
