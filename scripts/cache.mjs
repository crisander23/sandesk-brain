// Remembers the code map between two commands, so files that did not change are not read again.
// It is kept in the cache folder of the user, never in the project: a map that came with a strange project could tell lies.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import v8 from 'node:v8'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';

const HOME = process.env.SANDESK_BRAIN_CACHE, DIR = HOME == 'off' ? null : HOME || path.join(process.platform == 'win32' && process.env.LOCALAPPDATA || process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'sandesk-brain');
export const sha = t => createHash('sha256').update(t).digest('hex').slice(0, 12), SLOW = HOME ? 0 : 250; // a project that is read faster than this (in milliseconds) needs no memory
// Another version of this tool or of Node.js starts again
export const TOOL = () => sha([process.version, ...['scan', 'langs', 'calls', 'cache'].map(f => fs.readFileSync(fileURLToPath(new URL(`./${f}.mjs`, import.meta.url)), 'utf8'))].join('\n'));
const file = name => path.join(DIR, name + '.bin');
export function load(name, key) { if (!DIR) return; try { const x = v8.deserialize(fs.readFileSync(file(name))); return x.key == key ? x : undefined; } catch { /* none, or not readable */ } }
export function save(name, x) {
  if (!DIR) return; const tmp = file(`${name}-${process.pid}`); try {
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(tmp, v8.serialize(x), { mode: 0o600 }); fs.renameSync(tmp, file(name));
    for (const f of fs.readdirSync(DIR)) if (f.endsWith('.bin') && Date.now() - fs.statSync(path.join(DIR, f)).mtimeMs > 30 * 864e5) fs.unlinkSync(path.join(DIR, f)); // not used for 30 days
  } catch { try { fs.unlinkSync(tmp); } catch { /* a cache that cannot be written is no problem */ } }
}
