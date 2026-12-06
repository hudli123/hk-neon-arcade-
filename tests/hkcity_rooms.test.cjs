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

function roomsModal(responses) {
  const node = () => ({
    children: [], style: {}, addEventListener() {}, blur() {},
    insertAdjacentHTML() {},
    append(...nodes) { this.children.push(...nodes); },
    set textContent(value) { this.text = value; this.children = []; },
    get textContent() { return (this.text || '') + this.children.map(n => n.textContent).join(''); },
  });
  const ids = new Map();
  const window = { GAME: {}, THREE: {} };
  let fireTimeout;
  runInNewContext(client, {
    window, THREE: window.THREE, scene: {}, location: { search: '?online=cf' },
    document: {
      head: node(), body: node(), createElement: node,
      getElementById(id) { if (!ids.has(id)) ids.set(id, node()); return ids.get(id); },
    },
    matchMedia: () => ({ matches: false }),
    addEventListener() {}, performance, AbortController, SyntaxError,
    localStorage: { getItem: () => '{"t":"test-token","n":"Guest"}' },
    setTimeout(fn) { fireTimeout = fn; }, clearTimeout() {}, setInterval() {},
    fetch(url, options) {
      assert.match(url, /\/api\/rooms$/);
      return responses.shift()(options.signal);
    },
  });
  return { box: ids.get('nbox'), timeout: () => fireTimeout() };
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
