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

const T = require('./hkcity_tcut.cjs').init(root);   // verbatim runtime TCUT + runtime predicates
const { ctx, run, onPave, onRoad, nearPave, nearBld, onElev, nearestRoad, clearBld, deepBld } = T;
const html = fs.readFileSync(path.join(root, 'hkcity.html'), 'utf8');
const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi), m => m[1]);

const tiles = T.tiles;
// exact footprint containment + edge distance, grid-indexed over every ring[0]
const CS = 8, gkey = (x, z) => Math.floor(x / CS) * 65536 + Math.floor(z / CS);
const BLD = T.BLD, fgrid = new Map(), FR = [];
for (let bi = 0; bi < BLD.length; bi++) {
  const r = BLD[bi].rings[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const ei = FR.push({ r, x0, x1, z0, z1 }) - 1;
  for (let gx = Math.floor(x0 / CS); gx <= Math.floor(x1 / CS); gx++) for (let gz = Math.floor(z0 / CS); gz <= Math.floor(z1 / CS); gz++) { const k = gx * 65536 + gz; (fgrid.get(k) || fgrid.set(k, []).get(k)).push(ei); }
}
const inR = (r, x, z) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [c, d] = r[j]; if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) ins = !ins; } return ins; };
const dEdge = (r, x, z) => { let m = 1e9; for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length], dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)), ex = a[0] + dx * t - x, ez = a[1] + dz * t - z; m = Math.min(m, ex * ex + ez * ez); } return Math.sqrt(m); };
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
const empty = () => ({ tris: 0, area: 0 });
const city = { kept: empty(), cut: empty(), cutR1: empty(), cutR2: empty(), cutR2c: empty(), cutR3: empty(), cutR3c: empty(), F1: empty(), F2: empty(), F3: empty(), F4: empty(), F5: empty() };
const perTile = [], cells = new Map();   // F1 area per 8 m cell
const bladeCells = new Map();   // falsifier (a): cut tris that look like real walls, per 8 m cell
let anchors = [];   // falsifier (b): snapped bay/sign anchor points
if (ANCH) {
  const ss = scripts.find(s => s.includes('window.HK_FACADE_SNAP = {'));
  const S = JSON.parse(ss.slice(ss.indexOf('{'), ss.lastIndexOf('}') + 1));
  // decode exactly like the runtime FSNAP block in hkcity.html: base64 -> Int8Array, key + length checks
  const [kk, nb, ns] = (S.key || '').split(':');
  const k = T.run('CityGeometry').layoutKey([T.CITY.qs, T.CITY.bb, T.CITY.bh, T.CITY.btile, T.CITY.bkeep, T.CITY.pb, T.CITY.ph,
    T.CITY.rb, T.CITY.rh, T.CITY.wb, T.CITY.wh, T.CITY.mtr, T.ctx.KERB && T.ctx.KERB.pb, T.ctx.KERB && T.ctx.KERB.ph, T.ctx.KERB && T.ctx.KERB.q,
    T.ctx.BSHOP, T.ctx.BSHOP_LANE, !!T.ctx.SHOPS]);
  if (kk !== k) console.warn(`FSNAP key mismatch: data ${kk} vs layout ${k} — runtime would ignore the snap data`);
  const dec = (s) => { const b = Buffer.from(s, 'base64'), a = new Int8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b[i]; return a; };
  const sbays = dec(S.bays), ssigns = dec(S.signs);
  if (sbays.length !== +nb || ssigns.length !== +ns) console.warn(`FSNAP length mismatch: ${sbays.length}/${nb} bays, ${ssigns.length}/${ns} signs`);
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

// world-area helpers on the ORIGINAL arrays (pos0/idx0, pre-clip) and kept arrays
const tverts = (pos, idx, S, cx, cz, q) => [idx[q] * 3, idx[q + 1] * 3, idx[q + 2] * 3].map(V => [pos[V] * S + cx, pos[V + 1] * S, pos[V + 2] * S + cz]);
const tarea = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; return 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx); };
const tny = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2], nl = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) || 1; return (uz * wx - ux * wz) / nl; };
// area of the part of a triangle below y = HY (clipped-away part; 0 if fully above)
function belowArea(v, HY) {
  const poly = [];
  for (let e = 0; e < 3; e++) { const p0 = v[e], p1 = v[(e + 1) % 3], a0 = p0[1] < HY, a1 = p1[1] < HY;
    if (a0) poly.push(p0);
    if (a0 !== a1) { const f = (HY - p0[1]) / (p1[1] - p0[1]); poly.push([p0[0] + (p1[0] - p0[0]) * f, HY, p0[2] + (p1[2] - p0[2]) * f]); } }
  let s = 0; for (let k = 1; k + 1 < poly.length; k++) s += tarea(poly[0], poly[k], poly[k + 1]);
  return s;
}

const list = ONLY ? tiles.filter(t => ONLY.includes(t.s)) : tiles;
for (const t of list) {
  const TCV = RULE === 'v2' ? 2 : 1;
  const g = T.tileGeom(t.s, TCV);
  const { pos, idx, pos0, idx0, S, cx, cz, DBG, t: tc } = g;
  const rec = {};
  for (const k of ['kept', 'cut', 'cutR1', 'cutR2', 'cutR2c', 'cutR3', 'cutR3c', 'F1', 'F2', 'F3', 'F4', 'F5']) { rec[k] = empty(); }
  rec.cutR1.tris = tc.tcR1; rec.cutR2.tris = tc.tcR2; rec.cutR2c.tris = tc.tcR2c; rec.cutR3.tris = tc.tcR3; rec.cutR3c.tris = tc.tcR3c;
  city.cutR1.tris += tc.tcR1; city.cutR2.tris += tc.tcR2; city.cutR2c.tris += tc.tcR2c; city.cutR3.tris += tc.tcR3; city.cutR3c.tris += tc.tcR3c;
  const add = (k, area) => { rec[k].tris++; rec[k].area += area; city[k].tris++; city[k].area += area; };
  // cut tris: original indexing via DBG
  for (let i = 0; i < DBG.length; i += 2) {
    const q = DBG[i], rl = DBG[i + 1], v = tverts(pos0, idx0, S, cx, cz, q);
    const area = (rl === 'R2c' || rl === 'R3c') ? belowArea(v, 8) : tarea(v[0], v[1], v[2]);
    add('cut', area);
    if (CUTG || ANCH) for (let gx = Math.floor(Math.min(v[0][0], v[1][0], v[2][0]) / CGS); gx <= Math.floor(Math.max(v[0][0], v[1][0], v[2][0]) / CGS); gx++) for (let gz = Math.floor(Math.min(v[0][2], v[1][2], v[2][2]) / CGS); gz <= Math.floor(Math.max(v[0][2], v[1][2], v[2][2]) / CGS); gz++) cgMark(gx * CGS, gz * CGS);
    if ((rl === 'R2' || rl === 'R2c' || rl === 'R3' || rl === 'R3c') && Math.abs(tny(v[0], v[1], v[2])) < 0.05) {   // falsifier (a): 企喺行人路上嘅真直牆畀 R2/R3 鏟走
      const lo = [...v].sort((p, q2) => p[1] - q2[1]).slice(0, 2);
      if (lo.every(p => onPave(p[0], p[2]) && clearBld(p[0], p[2], 0.75))) {
        const ck = Math.floor((v[0][0] + v[1][0] + v[2][0]) / 3 / CS) * 1e6 + Math.floor((v[0][2] + v[1][2] + v[2][2]) / 3 / CS);
        bladeCells.set(ck, (bladeCells.get(ck) || 0) + area);
      }
    }
  }
  // kept tris: post-TCUT arrays (includes clipped tops)
  for (let q = 0; q < idx.length; q += 3) {
    const v = tverts(pos, idx, S, cx, cz, q), [a2, b2, c2] = v;
    const area = tarea(a2, b2, c2);
    add('kept', area);
    const minY = Math.min(a2[1], b2[1], c2[1]), maxY = Math.max(a2[1], b2[1], c2[1]);
    const px = (a2[0] + b2[0] + c2[0]) / 3, pz = (a2[2] + b2[2] + c2[2]) / 3;
    const pv = onPave(px, pz), rd = onRoad(px, pz), el = onElev(px, pz);
    const fp = (pv || rd) ? fpInfo(px, pz) : null;
    const clear = fp && !fp.inFoot && fp.edgeD > 0.5;
    if (pv && !el && clear && minY < 2 && maxY >= 5) { add('F1', area); const ck = Math.floor(px / CS) * 1e6 + Math.floor(pz / CS); cells.set(ck, (cells.get(ck) || 0) + area); }
    if (rd && !el && clear && minY < 6) add('F2', area);
    if (maxY < 6 && pv) {
      let n6 = pv ? 1 : 0;
      for (const V of [[a2[0], a2[2]], [b2[0], b2[2]], [c2[0], c2[2]]]) if (n6 < 2 && onPave(px + (V[0] - px) * 0.8, pz + (V[1] - pz) * 0.8)) n6++;
      if (n6 >= 2 || (!nearBld(px, pz) && !onElev(px, pz) && (rd || nearPave(px, pz)))) add('F3', area);
    }
    if (pv && clear && minY >= 2) add('F4', area);
    if (nearBld(px, pz) && minY < 2 && maxY >= 5) {
      let pvAny = pv, inN = 0, outN = 0;
      for (const V of [[a2[0], a2[2]], [b2[0], b2[2]], [c2[0], c2[2]]]) {
        if (!pvAny && onPave(V[0], V[1])) pvAny = true;
        const f = fpInfo(V[0], V[1]);
        if (f.inFoot) inN++; else if (f.edgeD > 0.5) outN++;
      }
      if (pvAny && inN && outN) add('F5', area);
    }
  }
  rec.tc = { tcR1: tc.tcR1, tcR2: tc.tcR2, tcR2c: tc.tcR2c, tcR3: tc.tcR3, tcR3c: tc.tcR3c, tcH: tc.tcH, tc: tc.tc, tcms: tc.tcms };
  perTile.push({ s: t.s, ...Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, v.tris != null ? { tris: v.tris, area: +v.area.toFixed(1) } : v])) });
}

const fmt = (o) => `${o.tris} tris / ${o.area.toFixed(0)} m²`;
console.log(`rule ${RULE}: citywide kept ${fmt(city.kept)} | cut ${fmt(city.cut)} (R1 ${city.cutR1.tris} / R2 ${city.cutR2.tris} / R2c ${city.cutR2c.tris} / R3 ${city.cutR3.tris} / R3c ${city.cutR3c.tris})`);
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

// R3 blade patches: union R3/R3c-marked original tris by shared verts
const patchList = [];
{ const TCV = RULE === 'v2' ? 2 : 1;
  for (const t of (ONLY ? tiles.filter(t => ONLY.includes(t.s)) : tiles)) {
    const g = T.tileGeom(t.s, TCV), { pos0, idx0, S, cx, cz, DBG } = g;
    const r3 = []; for (let i = 0; i < DBG.length; i += 2) if (DBG[i + 1] === 'R3' || DBG[i + 1] === 'R3c') r3.push(DBG[i]);
    if (!r3.length) continue;
    const vk2 = (V) => ((pos0[V] + 32768) * 65536 + pos0[V + 1] + 32768) * 65536 + pos0[V + 2] + 32768;
    const par = r3.map((_, i) => i), find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, seen = new Map();
    r3.forEach((q, i) => { for (const k of [0, 1, 2]) { const kk = vk2(idx0[q + k] * 3); if (seen.has(kk)) { const a = find(i), b = find(seen.get(kk)); if (a !== b) par[a] = b; } else seen.set(kk, i); } });
    const P = new Map();
    r3.forEach((q, i) => { const r0 = find(i); if (!P.has(r0)) P.set(r0, []); P.get(r0).push(q); });
    for (const tris of P.values()) { let sx = 0, sz = 0;
      for (const q of tris) for (const k of [0, 1, 2]) { sx += pos0[idx0[q + k] * 3] * S + cx; sz += pos0[idx0[q + k] * 3 + 2] * S + cz; }
      patchList.push({ n: tris.length, x: +(sx / (tris.length * 3)).toFixed(1), z: +(sz / (tris.length * 3)).toFixed(1), sheet: t.s }); }
  }
  if (patchList.length) {
    const sizes = patchList.map(p => p.n).sort((a, b) => a - b);
    const med = sizes[Math.floor(sizes.length / 2)], p90 = sizes[Math.floor(sizes.length * 0.9)], mx = sizes[sizes.length - 1];
    console.log(`\nR3 blade patches: ${patchList.length} — tris/patch median ${med}, p90 ${p90}, max ${mx}`);
    patchList.sort((a, b) => b.n - a.n);
    console.log('top 5 patches:'); patchList.slice(0, 5).forEach(p => { const r = nearestRoad(p.x, p.z); console.log(`  (${p.x},${p.z}) ${p.sheet}  ${p.n} tris  ${r ? r.name[0] : ''}`); });
  }
}

fs.writeFileSync(OUT, JSON.stringify({ rule: RULE, city, perTile, topTiles: topT, topCells: topC, topBlades: topB, r3Patches: patchList, falsB }, null, 1));
console.log(`\nwrote ${OUT} in ${((Date.now() - T0) / 1000).toFixed(0)} s`);
