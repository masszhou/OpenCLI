import fs from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, basename } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { DASHENG_CONTEXT, DASHENG_EXTENSION_ID as id } from '../../dist/src/dasheng.js';

const here = fileURLToPath(import.meta.url);
const root = resolve(dirname(here), '../..');
const read = file => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { throw new Error('Cannot read ' + basename(file) + '. Check the path and quit Chrome before retrying.'); }
};
const check = (ok, message) => { if (!ok) throw new Error(message); };

export function pair(dir, chrome, code) {
  check(typeof code === 'string' && DASHENG_CONTEXT.test(code), 'Enter the eight-character Profile from the Dasheng popup.');
  const cache = read(join(chrome, 'Local State')).profile?.info_cache ?? {};
  const profiles = Object.keys(cache);
  const targets = profiles.filter(key => [cache[key].name, cache[key].gaia_name].includes('大圣'));
  check(targets.length === 1, 'Expected exactly one Chrome profile named 大圣.');
  const found = new Set();
  for (const key of profiles) {
    check(key === basename(key) && !['.', '..'].includes(key), 'Invalid profile directory.');
    for (const filename of ['Secure Preferences', 'Preferences']) {
      const file = join(chrome, key, filename);
      if (!fs.existsSync(file)) continue;
      const item = read(file).extensions?.settings?.[id];
      if (!item) continue;
      check(item.path === join(dir, 'extension'), 'Unexpected extension path. Load this build only.');
      check(item.state !== 0 && !item.disable_reasons?.length, 'Enable the extension in 大圣.');
      found.add(key);
    }
  }
  check(found.size === 1 && found.has(targets[0]), 'Load the extension only in 大圣 and let Chrome save preferences.');
  const config = join(dir, 'config');
  const ids = read(join(config, 'config.json')).allowedExtensionIds;
  check(Array.isArray(ids) && ids.length === 1 && ids[0] === id, 'Invalid extension allowlist.');
  const pin = join(config, 'dasheng.profile');
  const aliases = join(config, 'browser-profiles.json');
  if (fs.existsSync(pin)) check(fs.readFileSync(pin, 'utf8').trim() === code, 'Already paired. Do not overwrite an existing binding.');
  if (fs.existsSync(aliases)) {
    const saved = read(aliases);
    check(saved.version === 1 && saved.defaultContextId === code && saved.aliases?.dasheng === code &&
      Object.keys(saved.aliases).length === 1, 'Existing profile mapping differs. Refusing to overwrite.');
  } else {
    fs.writeFileSync(aliases, JSON.stringify({ version: 1, defaultContextId: code, aliases: { dasheng: code } }) + '\n',
      { flag: 'wx', mode: 0o600 });
  }
  if (!fs.existsSync(pin)) fs.writeFileSync(pin, code + '\n', { flag: 'wx', mode: 0o600 });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === here) {
  const chrome = process.argv[2] || (process.platform === 'darwin'
    ? join(homedir(), 'Library/Application Support/Google/Chrome')
    : join(homedir(), '.config/google-chrome'));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    pair(root, resolve(chrome), (await rl.question('大圣 · Chrome popup Profile: ')).trim());
    console.log('Paired. Start Chrome and run opencli-dasheng daemon restart, then opencli-dasheng profile list.');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 78;
  } finally { rl.close(); }
}
