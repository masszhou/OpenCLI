import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, createPublicKey } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DASHENG_EXTENSION_ID as id } from '../../dist/src/dasheng.js';
import { pair } from './pair.mjs';

test('manifest pins the matching public identity without an update URL', () => {
  const manifest = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'));
  const der = Buffer.from(manifest.key, 'base64');
  createPublicKey({ key: der, format: 'der', type: 'spki' });
  const digits = createHash('sha256').update(der).digest('hex').slice(0, 32);
  assert.equal(digits.replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16))), id);
  assert.equal(manifest.update_url, undefined);
});

test('launcher rejects unpaired access, alternate profiles and direct CDP before contacting a daemon', () => {
  for (const [args, env, message] of [
    [['--profile', 'other'], {}, /Only --profile/],
    [['--profile=other'], {}, /Only --profile/],
    [['profile', 'list'], { OPENCLI_PROFILE: 'other' }, /Other profiles/],
    [['--version'], { OPENCLI_CDP_ENDPOINT: 'http://localhost' }, /direct CDP/],
    [['profile', 'list'], {}, /Pair this build/],
  ]) {
    const run = spawnSync(process.execPath, ['scripts/dasheng/cli.mjs', ...args], { encoding: 'utf8', env });
    assert.equal(run.status, 78);
    assert.match(run.stderr, message);
  }
});

test('pairing is exclusive, machine-local, idempotent and refuses conflicting state', t => {
  const root = fs.mkdtempSync(join(tmpdir(), 'dasheng-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const chrome = join(root, 'Chrome');
  const config = join(root, 'config');
  for (const dir of [config, join(chrome, 'Default'), join(chrome, 'Profile 17')]) fs.mkdirSync(dir, { recursive: true });
  const json = (file, value) => fs.writeFileSync(file, JSON.stringify(value));
  const prefs = (name, value) => json(join(chrome, name, 'Secure Preferences'), { extensions: { settings: { [id]: value } } });
  const names = name => json(join(chrome, 'Local State'), { profile: { info_cache: { Default: {name}, 'Profile 17': {name: '大圣'} } } });
  const bind = () => pair(root, chrome, 'abcd2345');
  const installed = { path: join(root, 'extension') };
  const pin = join(config, 'dasheng.profile');
  names('大圣');
  assert.throws(bind, /exactly one/);
  names('Other');
  assert.throws(bind, /only in/);
  prefs('Profile 17', { path: 'wrong' });
  assert.throws(bind, /Unexpected/);
  prefs('Profile 17', { ...installed, disable_reasons: [1] });
  assert.throws(bind, /Enable/);
  prefs('Profile 17', installed);
  prefs('Default', installed);
  assert.throws(bind, /only in/);
  prefs('Default', undefined);
  json(join(config, 'config.json'), { allowedExtensionIds: [] });
  assert.throws(bind, /allowlist/);
  json(join(config, 'config.json'), { allowedExtensionIds: [id] });
  assert.throws(() => pair(root, chrome, 'default'), /eight-character/);
  assert.equal(fs.existsSync(pin), false);
  bind();
  bind();
  assert.throws(() => pair(root, chrome, 'efgh6789'), /Already paired/);
  assert.equal(fs.readFileSync(pin, 'utf8').trim(), 'abcd2345');
  assert.equal(fs.statSync(pin).mode & 0o777, 0o600);
  json(join(config, 'browser-profiles.json'), {});
  assert.throws(bind, /mapping differs/);
});
