const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync, symlinkSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

test('HK Street Race rebuilds the checked-in assets without existing outputs', (t) => {
  const root = join(__dirname, '..');
  const build = mkdtempSync(join(tmpdir(), 'hkrace-rebuild-'));
  t.after(() => rmSync(build, { recursive: true, force: true }));
  for (const input of ['hkcity.html', 'hkcity_cars.js', 'hkcity_cars_m.js', 'hkcity_late_a.js', 'hkrace_src.js']) {
    symlinkSync(join(root, input), join(build, input));
  }
  execFileSync('python3', [join(root, 'tools/make_hkrace.py')], { cwd: build });
  for (const output of ['hkrace.html', 'hkrace_cars.js', 'hkrace_cars_m.js']) {
    assert.ok(readFileSync(join(build, output)).equals(readFileSync(join(root, output))), output);
  }
});
