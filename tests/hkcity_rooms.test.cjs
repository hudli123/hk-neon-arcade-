const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { setImmediate: settle } = require('node:timers/promises');

const bundle = readFileSync(require.resolve('../hkcity_late_b.js'), 'utf8');
const marker = '// ============ 香港 3D 城市：網上多人 v2';
const start = bundle.indexOf(marker);
assert.notEqual(start, -1);
const client = bundle.slice(start);

function roomsModal(responses, handleRequest, search = '?online=cf') {
  const node = () => ({
    children: [], style: {}, addEventListener() {}, blur() {},
    getBoundingClientRect() { return { height: 0 }; },
    insertAdjacentHTML() {},
    append(...nodes) { this.children.push(...nodes); },
    set textContent(value) { this.text = value; this.children = []; },
    get textContent() { return (this.text || '') + this.children.map(n => n.textContent).join(''); },
  });
  const ids = new Map();
  const window = { GAME: {}, THREE: {} };
  let fireTimeout, flushScores, socket;
  runInNewContext(client, {
    window, THREE: window.THREE, get FREEFIGHT() { return window.FREEFIGHT; }, scene: {}, location: { search },
    document: {
      head: node(), body: node(), createElement: node,
      getElementById(id) { if (!ids.has(id)) ids.set(id, node()); return ids.get(id); },
    },
    matchMedia: () => ({ matches: false }),
    addEventListener() {}, performance, AbortController, SyntaxError, innerHeight: 800,
    localStorage: { getItem: () => '{"t":"test-token","n":"Guest"}' },
    setTimeout(fn) { fireTimeout = fn; }, clearTimeout() {}, setInterval(fn, ms) { if (ms === 3000) flushScores = fn; },
    WebSocket: class { constructor(url) { this.url = url; socket = this; } send() {} close() { this.closed = true; } },
    fetch(url, options) {
      if (!url.endsWith('/api/rooms') && handleRequest) return handleRequest(url, JSON.parse(options.body));
      assert.match(url, /\/api\/rooms$/);
      return responses.shift()(options.signal);
    },
  });
  return { box: ids.get('nbox'), timeout: () => fireTimeout(), window, ids, flushScores: () => flushScores(), socket: () => socket };
}

test('Rooms identifies a timeout after HTTP 200 headers, before the body finishes', async () => {
  const { box, timeout } = roomsModal([signal => new Response(new ReadableStream({
    start(controller) { signal.addEventListener('abort', () => controller.error(signal.reason)); },
  }))]);
  await settle();
  timeout();
  await settle();
  assert.match(box.textContent, /伺服器冇回應/);
});

test('Rooms explains an unreadable HTTP 200 body and clears the error on successful Refresh', async () => {
  const { box } = roomsModal([
    () => new Response('<html></html>'),
    () => Response.json({ rooms: [{ id: 'hk', name: 'Hong Kong', n: 0, max: 16, lobby: true }] }),
  ]);
  await settle();
  const first = box.textContent;
  const refresh = box.children.flatMap(n => n.children).find(n => n.textContent === '重新整理');
  await refresh.onclick();
  assert.match(box.textContent, /Hong Kong0\/16加入/);
  assert.doesNotMatch(box.textContent, /http_200|伺服器回覆格式唔啱/);
  assert.match(first, /伺服器回覆格式唔啱/);
});

test('Cloudflare leaderboard and co-op use the Cloudflare session and room', async () => {
  const room = { id: 'hk', name: 'Hong Kong', n: 0, max: 16, lobby: true };
  const requests = [];
  const h = roomsModal([() => Response.json({ rooms: [room] })], (url, body) => {
    assert.equal(new URL(url).hostname, 'hkcity-rt.hste253.workers.dev');
    const path = new URL(url).pathname;
    requests.push([path, body]);
    return Response.json(path === '/api/top' ? { rows: [['Guest', 25]], me: [1, 25] } : {});
  });
  await settle();
  h.box.children.flatMap(n => n.children).flatMap(n => n.children).find(n => n.textContent === '加入').onclick();
  const net = h.window.NET, socket = h.socket();
  assert.match(socket.url, /^wss:\/\/hkcity-rt\.hste253\.workers\.dev\/ws/);
  const receive = (data) => socket.onmessage({ data: JSON.stringify(data) });
  const mission = { id: 1, kind: 'storm', title: 'HK', target: 5, ko: 1, state: 'run' };
  const updates = [], events = [];
  net.onMission = (m) => updates.push(m);
  net.onEvent = (kind, data) => events.push([kind, data]);
  receive({ t: 'hi', room, me: 1, roster: [[1, 'Guest', 'zy']], chat: [], ps: [], muted: [], now: Date.now(), ms: null });
  receive({ t: 'mission', mv: 1, ms: mission, event: ['mission_start', { by: 'Guest', title: 'HK', target: 5 }] });
  assert.equal(net.mission.ko, 1);
  assert.deepEqual(updates.map(m => m && m.state), [null, 'run']);
  assert.equal(events[0][0], 'mission_start');
  await net.sendEvent('ko', { n: 1 });
  net.earn('gang', 25);
  net.defeat('cop');
  await h.flushScores();
  h.ids.get('nlbb').onclick();
  await settle();
  assert.match(h.box.textContent, /Guest\$25/);
  assert.deepEqual(requests, [
    ['/api/event', { t: 'test-token', r: 'hk', type: 'ko', n: 1 }],
    ['/api/score', { t: 'test-token', r: 'hk', e: [['gang', 25]], d: [['cop', 1]] }],
    ['/api/top', { t: 'test-token', by: 'wealth', scope: 'week' }],
  ]);
});

test('Cloudflare networking does not start without online=cf', () => {
  assert.equal(roomsModal([], null, '').window.NET, undefined);
  assert.equal(roomsModal([], null, '?online=1').window.NET, undefined);
});

test('leaving a Cloudflare room drains queued scores and rewards received during the exit', async () => {
  const room = { id: 'hk', name: 'Hong Kong', n: 0, max: 16, lobby: true };
  const rooms = () => Response.json({ rooms: [room] });
  const requests = [];
  const finishUpload = [];
  const h = roomsModal([rooms, rooms], (url, body) => {
    assert.match(url, /\/api\/score$/);
    requests.push(body);
    if (requests.length <= 2) return new Promise(resolve => { finishUpload.push(() => resolve(Response.json({}))); });
    return Response.json({});
  });
  await settle();
  h.box.children.flatMap(n => n.children).flatMap(n => n.children).find(n => n.textContent === '加入').onclick();
  const net = h.window.NET, socket = h.socket();
  socket.onmessage({ data: JSON.stringify({ t: 'hi', room, me: 1, roster: [], chat: [], ps: [], muted: [], now: Date.now() }) });
  net.earn('gang', 25);
  const activeUpload = h.flushScores();
  for (let i = 0; i < 21; i++) net.earn('job', 25);
  net.defeat('cop');
  const leaving = h.ids.get('nroomb').onclick();
  await settle();
  assert.equal(socket.closed, undefined);
  assert.equal(requests.length, 1);
  finishUpload.shift()();
  await activeUpload;
  await settle();
  assert.equal(requests.length, 2);
  h.window.FREEFIGHT = { pay: (v) => net.earn('gang', v) };
  socket.onmessage({ data: JSON.stringify({ t: 'u', now: Date.now(), ev: [['$', 1, 75]] }) });
  await h.flushScores();
  assert.equal(requests.length, 2);
  finishUpload.shift()();
  await leaving;
  assert.equal(socket.closed, true);
  assert.deepEqual(requests.map(({ r, e, d }) => [r, e.length, d]), [['hk', 1, []], ['hk', 20, [['cop', 1]]], ['hk', 2, [['cop', 1]]]]);
  assert.deepEqual(requests[2].e, [['job', 25], ['gang', 75]]);
});
