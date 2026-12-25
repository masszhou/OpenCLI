import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const inventory = [];
function visit(path) {
  const full = join(root, path);
  const stat = lstatSync(full);
  if (stat.isDirectory()) {
    for (const name of readdirSync(full).sort()) visit(join(path, name));
  } else {
    if (!stat.isFile() && !stat.isSymbolicLink()) throw new Error('Unsupported file: ' + path);
    const data = stat.isSymbolicLink() ? 'link:' + readlinkSync(full) : readFileSync(full);
    inventory.push(createHash('sha256').update(data).digest('hex') + '  ' + path);
  }
}
for (const name of readdirSync(root).sort()) {
  if (name !== 'config' && name !== 'BUILD.sha256') visit(name);
}
const content = inventory.join('\n') + '\n';
const list = join(root, 'BUILD.sha256');
if (process.argv[2] === '--create') writeFileSync(list, content, { flag: 'wx', mode: 0o600 });
if (readFileSync(list, 'utf8') !== content) throw new Error('Dasheng build changed. Stop and rebuild from the reviewed commit.');
console.log('Verified ' + inventory.length + ' files and links. Source ' + readFileSync(join(root, 'SOURCE'), 'utf8').trim());
