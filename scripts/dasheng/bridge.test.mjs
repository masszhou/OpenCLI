import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import fs from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { installTestBridge } from '../../tests/e2e/bridge-install.ts';
import { DASHENG_EXTENSION_ID as id } from '../../dist/src/dasheng.js';
const other = 'ildkmabpimmkaediidaifkhjpohdnifk';
const paired = 'abcd2345';

async function fixture(t, ids) {
  const box = await installTestBridge(true);

  const config = box.env.OPENCLI_CONFIG_DIR;
  fs.mkdirSync(config);
  fs.writeFileSync(join(config, 'config.json'), JSON.stringify({ allowedExtensionIds: ids }));
  fs.writeFileSync(join(box.app, 'SOURCE'), 'fixture');
  fs.mkdirSync(join(box.app, 'scripts/dasheng'), { recursive: true });
  fs.copyFileSync('scripts/dasheng/cli.mjs', join(box.app, 'scripts/dasheng/cli.mjs'));
  fs.symlinkSync(config, join(box.app, 'config'));
  const daemon = spawn(process.execPath, ['dist/src/daemon.js'], {
    cwd: box.app, env: { ...box.env, CONTINUOUS_INTEGRATION: '1' }, stdio: 'ignore',
  });
  const done = once(daemon, 'exit');
  t.after(async () => { if (daemon.exitCode === null) daemon.kill(); await done; box.cleanup(); });
  return { ...box, daemon, done, config };
}

test('daemon refuses an expanded allowlist', { timeout: 8000 }, async t => {
  const { done } = await fixture(t, [id, other]);
  assert.equal((await Promise.race([done, sleep(3000, ['daemon still running'], {ref:false})]))[0], 78);
});

test('only the pinned unpacked extension and paired context can register', { timeout: 15000 }, async t => {
  const { port, daemon, config, extension, app, env } = await fixture(t, [id]);
  const base = 'http://127.0.0.1:' + port;
  const status = async () => (await fetch(base + '/status', { headers: { 'X-OpenCLI': '1' }, redirect: 'error' })).json();
  async function until(predicate) {
    for (let i = 0; i < 100; ++i) {
      assert.equal(daemon.exitCode, null);
      const current = await status().catch(() => null);
      if (current) {
        assert.equal(current.pid, daemon.pid);
        if (predicate(current)) return;
      }
      await sleep(30);
    }
    assert.fail('Timed out waiting for isolated daemon');
  }
  await until(s => !s.extensionConnected);
  const connect = (origin = id, path = '/dasheng/ext') => new WebSocket('ws://127.0.0.1:' + port + path, {
    origin: 'chrome-extension://' + origin, handshakeTimeout: 2000,
  });
  const reject = async contextId => {
    const ws = connect();
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'hello', contextId }));
    assert.equal((await once(ws, 'close'))[0], 1008);
  };
  const stock = connect(id, '/ext');
  await assert.rejects(once(stock, 'open').finally(() => stock.close()), /Unexpected server response: 4/);
  assert.match(String((await once(connect(other), 'error'))[0]), /Unexpected server response: (401|403)/);
  assert.ok(fs.readFileSync(join(extension, 'dist/background.js'), 'utf8').includes('/dasheng/ext'));
  const pin = join(config, 'dasheng.profile');
  await reject(paired);
  fs.writeFileSync(pin, 'default');
  await reject('default');
  fs.writeFileSync(pin, paired);
  for (const invalid of ['efgh6789', 'default', undefined, [paired]]) await reject(invalid);
  assert.deepEqual((await status()).profiles, []);
  const ws = connect();
  await once(ws, 'open');
  ws.send(JSON.stringify({ type: 'hello', contextId: paired }));
  await until(s => s.extensionConnected);
  await reject('efgh6789');
  assert.deepEqual((await status()).profiles.map(p => [p.extensionId, p.contextId]), [[id, paired]]);
  fs.writeFileSync(join(config, 'browser-profiles.json'), JSON.stringify({ version: 1, defaultContextId: paired, aliases: { dasheng: paired } }));
  const cli = (...args) => promisify(execFile)(process.execPath, ['scripts/dasheng/cli.mjs', ...args], { cwd: app, env, timeout: 5000 });
  const { stdout } = await cli('profile', 'list');
  assert.match(stdout, /dasheng/);
  assert.match(stdout, /"connected"\s*:\s*true/);
  ws.once('message', raw => {
    const { id, action, contextId } = JSON.parse(raw.toString());
    assert.equal(contextId, paired);
    assert.equal(action, 'tabs');
    ws.send(JSON.stringify({ id, ok: true, data: [{ page: 'tab-1', title: 'dasheng-fixture' }] }));
  });
  assert.match((await cli('browser', '--session', 'fixture', 'tab', 'list')).stdout, /dasheng-fixture/);
  fs.writeFileSync(join(app, 'SOURCE'), 'different');
  await assert.rejects(cli('daemon', 'restart'), /Another daemon/);
  const post = (path, contextId) => fetch(base + path, {
    method: 'POST', headers: { 'X-OpenCLI': '1' },
    body: JSON.stringify({ id: 'check', action: 'tabs', contextId }), signal: AbortSignal.timeout(2000),
  });
  assert.equal((await post('/command', paired)).status, 404);
  assert.equal((await post('/dasheng/command', 'efgh6789')).status, 503);
  const received = once(ws, 'message');
  const reply = post('/dasheng/command', paired);
  const request = JSON.parse((await received)[0].toString());
  assert.equal(request.contextId, paired);
  ws.send(JSON.stringify({ id: request.id, ok: true, data: 'fixture' }));
  assert.equal((await (await reply).json()).data, 'fixture');
  fs.unlinkSync(pin);
  assert.equal((await post('/dasheng/command', paired)).status, 503);
  fs.writeFileSync(pin, paired);
  ws.close();
  await until(s => !s.extensionConnected);
  await reject('efgh6789');
  assert.deepEqual((await status()).profiles, []);
});
