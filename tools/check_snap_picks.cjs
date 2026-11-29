// check_shop_snap.cjs — rebuild the bay loop verbatim from hkcity.html in a vm
// (same harness as verify_coll.js) and check the snap-follow rule:
//   1. every collider edge (shopWalls) sits exactly on its picture position (BAYS[0..1]) — must be 0 mismatches
//   2. no snapped frontage point lands onRoad — must be 0 (report the old un-validated count too)
//   3. print acc outcome counts (accepted / road-rejected / inward-clamped / sentinel)
// usage: node tools/check_shop_snap.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.join(__dirname, '..', 'hkcity.html'), root = path.dirname(file);
const html = fs.readFileSync(file, 'utf8');
const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi), m => m[1]);
const app = scripts.find(s => s.includes('const BLD = readPolys'));
function section(start, stop) {
  const a = app.indexOf(start), b = app.indexOf(stop, a + start.length);
  if (a < 0 || b < 0) throw Error('missing: ' + start);
  return app.slice(a, b);
}
const ctx = { performance, atob, console, location: { search: '' } };
ctx.window = ctx;
vm.createContext(ctx);
const run = c => vm.runInContext(c, ctx);
run(scripts.find(s => s.includes('SPDX-License-Identifier: MIT') && s.includes('WebGLRenderer')));
let readingMap = false;
for (const s of scripts) {
  if (s.startsWith('__J.push(`{"tiles"')) { run('window.__J=[]'); readingMap = true; }
  if (readingMap && (s.startsWith('__J.push') || s.includes('window.CITY = JSON.parse'))) run(s);
  if (s.includes('window.CITY = JSON.parse')) readingMap = false;
  if (/window\.(BSHOP|BSHOP_LANE|KERB|SHOPS|BFACE|HK_FACADE_SNAP|HK_SHOP_LAYOUT) =/.test(s) && s.length > 1000) run(s);
}
run(fs.readFileSync(path.join(root, 'hkcity_geometry.js'), 'utf8'));
run(section('function b64i16', '// ---------- 天空'));
run(section('let onSidewalk', '// Meshy 路邊嘢'));
run('{' + section('  const COL = [0x60636a', '  const flat =') +
  '{' + section('    const CS = 8, gkey', '  if (window.KERB && KERB.mh)') + '}');
run('const LIFT=0.1;' + section('const GS = 20', '// ---------- 路邊嘢'));
run(section('function nearestRoad(x, z)', '  return best;') + '  return best;\n}');
run(section('const FSNAP = (() => {', '  return { bays, signs };') + '  return { bays, signs };\n})();');
run(section('const WBOX = WAT.map', 'const SHOPF = (() => {'));

// verbatim bay loop; ACC records [svv, acc] per pushed bay
const body = section('  const P = [], UV = [], WALLSEEN', '  const g = new THREE.BufferGeometry');
const accBody = body.replace('const qmx = mx + ox * acc, qmz = mz + oz * acc;',
  'ACC.push([svv, acc, wallOffset]); const qmx = mx + ox * acc, qmz = mz + oz * acc;');
if (!accBody.includes('ACC.push')) throw Error('acc patch failed');
run('window.ACC=[];const SH = window.SHOPS, NC = 8, NT = SH ? SH.n : NC, AWN = [0], _ac = new THREE.Color(), AP = [], AC = [];\n' +
  'const cellUV = (ci) => SH ? [(ci % SH.cols) / SH.cols + 0.0005, 1 - (Math.floor(ci / SH.cols) + 1) / SH.rows + 0.001, (ci % SH.cols + 1) / SH.cols - 0.0005, 1 - Math.floor(ci / SH.cols) / SH.rows - 0.001] : [ci / NC + 0.0005, 0, (ci + 1) / NC - 0.0005, 1];\n' +
  '{' + accBody + ' window.BAYS=BAYS; window.BGRID=BGRID;}');
const BAYS = run('BAYS'), ACC = run('ACC'), shopWalls = run('shopWalls');
const onRoad = run('onRoad'), blocked = run('blocked'), atStreetExit = run('atStreetExit');
const FSNAP = run('FSNAP');

// 1. collider edge == picture position
let edges = 0; for (const list of shopWalls.values()) edges += list.length;
let missing = 0, midBad = 0;
const seen = new Set();
for (const list of shopWalls.values()) for (const e of list) {
  const k = e.join(','); if (seen.has(k)) continue; seen.add(k);
  const mx = (e[0] + e[2]) / 2, mz = (e[1] + e[3]) / 2;
  const ok = BAYS.some(B => Math.abs(B[0] - mx) < 1e-6 && Math.abs(B[1] - mz) < 1e-6);
  if (!ok) midBad++;
}
for (const B of BAYS) {
  const ok = [...seen].some(k => { const e = k.split(',').map(Number); return Math.abs((e[0] + e[2]) / 2 - B[0]) < 1e-6 && Math.abs((e[1] + e[3]) / 2 - B[1]) < 1e-6; });
  if (!ok) missing++;
}
console.log(`bays ${BAYS.length}, unique collider edges ${seen.size} (entries ${edges})`);
console.log(`collider midpoints with no matching bay: ${midBad} (must be 0)`);
console.log(`bays with no matching collider edge: ${missing} (must be 0)`);

// 2. frontage onRoad: after snap (acc via BAYS) vs before (raw svv shift)
const frontage = (mx, mz, wx, wz, ox, oz, hw, shift, dbg) => {
  const hits = [];
  for (const d2 of [0, 0.35, 1]) for (const s2 of [-0.98, -0.5, 0, 0.5, 0.98]) {
    const px = mx + ox * (shift + d2) + wx * s2 * hw, pz = mz + oz * (shift + d2) + wz * s2 * hw;
    if (onRoad(px, pz)) hits.push(d2 + '@' + s2);
  }
  if (dbg && hits.length) dbg.push(hits);
  return hits.length > 0;
};
let onRoadAfter = 0, onRoadBefore = 0, onRoadUnshifted = 0;
const out = { accept: 0, roadReject: 0, inFull: 0, inClamp: 0, sentinel: 0, zero: 0 };
for (let i = 0; i < BAYS.length; i++) {
  const B = BAYS[i], [svv, acc] = ACC[i];
  if (svv === 127) { out.sentinel++; continue; }
  if (svv === 0) out.zero++;
  else if (svv > 0) { if (acc === svv) out.accept++; else out.roadReject++; }
  else { if (acc === svv) out.inFull++; else out.inClamp++; }
  // "before" = picture at raw svv position (old behaviour); "after" = picture at BAYS (acc)
  if (svv !== 0) {
    const bx = B[0] - B[4] * acc, bz = B[1] - B[5] * acc;
    if (frontage(bx, bz, B[2], B[3], B[4], B[5], B[6], svv)) onRoadBefore++;
  }
  const dbg = [];
  if (frontage(B[0], B[1], B[2], B[3], B[4], B[5], B[6], 0, dbg)) {
    if (acc !== 0) { onRoadAfter++; console.log(`  onRoad bay ${i}: svv=${svv} acc=${acc} pos=(${B[0].toFixed(1)},${B[1].toFixed(1)}) hits=${dbg[0]}`); }
    else onRoadUnshifted++;
  }
}
console.log(`acc outcomes: outward accepted ${out.accept}, road/blocked-rejected ${out.roadReject}, inward full ${out.inFull}, inward clamped ${out.inClamp}, sentinel ${out.sentinel}, no-shift ${out.zero}`);
console.log(`snapped bays with a frontage point onRoad: ${onRoadAfter} (must be 0) | unshifted bays onRoad (pre-existing): ${onRoadUnshifted} | before (raw svv): ${onRoadBefore}`);
// collision hash: WALLS + RINGS + shopWalls (same serialization as verify_coll.js)
const crypto = require('node:crypto');
const ser = (map) => [...map.entries()].map(([k, v]) => k + ':' + v.map(e => e.join(',')).join('|')).join('\n');
const h = crypto.createHash('sha256');
h.update(ser(run('WALLS'))); h.update(ser(run('RINGS'))); h.update(ser(shopWalls));
console.log(`collision hash (WALLS+RINGS+shopWalls): ${h.digest('hex').slice(0, 24)}`);

const picks = [];
for (let i = 0; i < BAYS.length; i++) { const [svv, acc] = ACC[i]; if (svv !== 127 && acc !== 0) picks.push({ i, svv, acc, x: BAYS[i][0], z: BAYS[i][1], ox: BAYS[i][4], oz: BAYS[i][5], hw: BAYS[i][6], wo: ACC[i][2] }); }
picks.sort((a, b) => b.acc - a.acc);
console.log('TOP-OUT'); for (const p of picks.slice(0, 5)) console.log(JSON.stringify(p));
const bk = picks.filter(p => BAYS[p.i][7] === 9);
console.log('BAKERY'); for (const p of bk.slice(0, 8)) console.log(JSON.stringify(p));
const cl = picks.filter(p => p.svv < 0 && p.acc !== p.svv).sort((a, b) => a.acc - b.acc);
console.log('TOP-CLAMP'); for (const p of cl.slice(0, 5)) console.log(JSON.stringify(p));
if (midBad || missing || onRoadAfter) process.exitCode = 1;
