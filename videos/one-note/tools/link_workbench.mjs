import { existsSync, lstatSync, mkdirSync, readlinkSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workbench = path.resolve(process.argv[2] ?? '/tmp/one-note-shotcraft/workbench');
if (!existsSync(path.join(workbench, 'vite.config.ts'))) throw new Error('Expected an existing Shotcraft workbench; no scaffold was modified.');
const links = [['proj', 'src'], ['analysis', 'analysis'], ...['art', 'audio', 'production'].map(name => [`public/${name}`, `public/${name}`])];
for (const [destination, source] of links) {
  const target = path.join(project, source);
  const link = path.join(workbench, destination);
  mkdirSync(path.dirname(link), { recursive: true });
  let existing;
  try { existing = lstatSync(link); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (existing) {
    if (!existing.isSymbolicLink()) throw new Error(`Refusing to replace a real file/directory: ${link}`);
    if (path.resolve(path.dirname(link), readlinkSync(link)) === target) continue;
    throw new Error(`Existing link points to another project: ${link}`);
  }
  symlinkSync(target, link, 'dir');
  console.log(`${link} → ${target}`);
}
console.log('Shotcraft source, analysis and public-asset links verified.');
