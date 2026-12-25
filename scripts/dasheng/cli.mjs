#!/usr/bin/env node
import { dirname, join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DAEMON_HOST, DEFAULT_DAEMON_PORT } from '../../dist/src/constants.js';
import { DASHENG_EXTENSION_ID, pairedContext } from '../../dist/src/dasheng.js';

process.umask(0o077);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const config = join(root, 'config');
const deny = message => {
  process.stderr.write('OpenCLI · 大圣 — ' + message + '\n');
  process.exit(78);
};
const env = process.env;
const args = process.argv.slice(2);
if (env.OPENCLI_CDP_ENDPOINT || (env.OPENCLI_PROFILE && env.OPENCLI_PROFILE !== 'dasheng')) {
  deny('Other profiles and direct CDP are disabled.');
}
for (const [i, arg] of args.entries()) {
  if ((arg === '--profile' && args[i + 1] !== 'dasheng') || (arg.startsWith('--profile=') && arg !== '--profile=dasheng')) {
    deny('Only --profile dasheng is allowed.');
  }
}
for (const key of ['OPENCLI_CDP_ENDPOINT', 'OPENCLI_CDP_TARGET', 'OPENCLI_CDP_INIT_SCRIPT', 'OPENCLI_ALLOWED_EXTENSION_IDS']) {
  delete env[key];
}
Object.assign(env, {
  OPENCLI_CONFIG_DIR: config, OPENCLI_CACHE_DIR: join(config, 'cache'),
  OPENCLI_PROFILE: 'dasheng', CONTINUOUS_INTEGRATION: '1',
});
if (args[0] !== '--version' && args[0] !== '-V') {
  const pin = pairedContext();
  if (!pin) deny('Pair this build first.');
  let prefs, ids;
  try {
    prefs = JSON.parse(readFileSync(join(config, 'browser-profiles.json'), 'utf8'));
    ids = JSON.parse(readFileSync(join(config, 'config.json'), 'utf8')).allowedExtensionIds;
  } catch { deny('Cannot read Dasheng configuration.'); }
  if (prefs?.aliases?.dasheng !== pin || prefs?.defaultContextId !== pin ||
      !Array.isArray(ids) || ids.length !== 1 || ids[0] !== DASHENG_EXTENSION_ID) deny('Check pairing and allowlist.');
  if (args.includes('profile') && (args.includes('rename') || args.includes('use'))) deny('Profile mapping is fixed.');
  // Never let upstream restart/stop logic act on another build's daemon.
  const url = 'http://' + DAEMON_HOST + ':' + DEFAULT_DAEMON_PORT + '/status';
  try {
    const response = await fetch(url, { headers: { 'X-OpenCLI': '1' }, signal: AbortSignal.timeout(2000), redirect: 'error' });
    const status = await response.json();
    if (!response.ok || status.dashengContext !== pin || status.dashengSource !== readFileSync(join(root, 'SOURCE'), 'utf8').trim()) {
      deny('Another daemon is running. Stop it using its own launcher.');
    }
  } catch (err) {
    if (err.cause?.code !== 'ECONNREFUSED') deny('Cannot verify the local daemon.');
  }
}
await import('../../dist/src/main.js');
