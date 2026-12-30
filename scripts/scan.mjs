// Reads the code of a project and finds which file uses which. No packages needed.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';

const CODE = /\.(m?[jt]sx?|c[jt]s|py|vue|svelte)$/i, SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', 'venv', '__pycache__', 'site-packages']);
const EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs'];
const MAX = 600_000; // bigger files are nearly always generated
export const slash = p => p.replaceAll('\\', '/');

function list(root) {
  const keep = f => CODE.test(f) && !/\.min\.|\.d\.[cm]?ts$/.test(f) && !f.split('/').some(d => SKIP.has(d) || (d.startsWith('.') && d != '.'));
  try { return execFileSync('git', ['-C', root, 'ls-files', '-z', '-co', '--exclude-standard', '--', '.'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(f => f && keep(f)); } catch { /* not a git folder */ }
  const out = [], walk = d => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const f = d ? `${d}/${e.name}` : e.name; if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith('.')) walk(f); } else if (e.isFile() && keep(f)) out.push(f); } };
  walk(''); return out;
}

// Comments go away, and text in quotes stays, because imports are text in quotes
export const bare = t => t.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|(^|[\s;{}()])\/\/[^\n]*/g, (m, q, s) => q ?? s ?? ' ');
const about = (t, py) => { const m = py ? t.match(/^(?:#[^\n]*\n|\s)*(?:"""|''')\s*([^\n]+?)\s*(?:"""|'''|\n)/) || t.match(/^#(?!!)\s*([^\n]+)/m) : t.match(/^(?:#![^\n]*\n)?\s*(?:\/\*\*?[\s*]*([^\n*]+)|\/\/\s*([^\n]+))/); const s = (m?.[1] ?? m?.[2] ?? '').trim(); return /^(eslint|prettier|@ts-|copyright|license|spdx|-\*-|type:|noqa|why:)/i.test(s) ? '' : s.slice(0, 160); };

// Reasons: comments that start with "WHY:". A reason goes on over the next lines of the same comment.
const TEXT = '("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)', JS = new RegExp(TEXT + '|/\\*([\\s\\S]*?)\\*/|<!--([\\s\\S]*?)-->|(?<![^\\s;{}(),])//([^\\n]*)', 'g'), PY = new RegExp('("""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|' + TEXT.slice(1) + '|#([^\\n]*)', 'g');
function reasons(t, py) {
  if (!/\bwhy:/i.test(t)) return []; const groups = [], out = []; let last, line = 1, at = 0;
  for (const m of t.matchAll(py ? PY : JS)) {
    if (m[1] != null) continue; line += t.slice(at, m.index).split('\n').length - 1; at = m.index; const one = /^(\/\/|#)/.test(m[0]), own = one && !t.slice(t.lastIndexOf('\n', m.index - 1) + 1, m.index).trim();
    const lines = (m[2] ?? m[3] ?? m[4]).split('\n').map((x, i) => [line + i, x.replace(/^[\s*#/!]+/, '').trim()]); if (own && last?.own && last.end == line - 1) { last.lines.push(...lines); last.end = line; } else groups.push(last = { own, end: line, lines });
  }
  for (const g of groups) { let now = null; for (const [n, x] of g.lines) { const m = x.match(/^WHY:\s*(.*)$/i); if (m) out.push(now = { line: n, text: m[1] }); else if (!x || /^(@\w|[A-Z]{3,}\b[^:]{0,20}:)/.test(x)) now = null; else if (now) now.text = (now.text + ' ' + x).trim(); } }
  return out.filter(r => r.text);
}

function aliases(root) { // paths such as "@/*" from tsconfig.json or jsconfig.json
  for (const n of ['tsconfig.json', 'jsconfig.json']) try { const o = JSON.parse(bare(fs.readFileSync(path.join(root, n), 'utf8')).replace(/,(\s*[}\]])/g, '$1')).compilerOptions ?? {}, base = o.baseUrl ?? '.'; return Object.entries(o.paths ?? {}).flatMap(([k, v]) => v.map(x => [k.replace('*', ''), slash(path.posix.join(slash(base), x.replace('*', '')))])); } catch { /* none, or not readable */ }
  return [];
}

export function scan(root, ignore = []) {
  const files = list(root).filter(f => !ignore.some(i => f == i || f.startsWith(i.replace(/\/?$/, '/')))).sort(), code = new Map(), has = new Set(files), alias = aliases(root), plain = [];
  for (const f of files) { let t; try { const p = path.join(root, f), s = fs.lstatSync(p); if (!s.isFile() || s.size > MAX) continue; t = fs.readFileSync(p, 'utf8').replaceAll('\r', ''); } catch { continue; } code.set(f, { file: f, about: about(t, f.endsWith('.py')), names: [], uses: new Map(), guess: false, why: reasons(t, f.endsWith('.py')), text: t, lines: t.split('\n').length }); }
  const link = (a, b, why) => { if (b && b != a && code.has(b)) { const u = code.get(a).uses; u.set(b, [...new Set([...(u.get(b) ?? []), ...why])]); } };
  const js = (from, spec) => { const go = p => { p = path.posix.normalize(p); const no = p.replace(/\.[cm]?js(x?)$/, ''); return EXT.map(e => p + e).find(x => has.has(x)) ?? (no != p ? EXT.map(e => no + e).find(x => has.has(x)) : undefined); }; if (spec.startsWith('.')) return go(path.posix.join(path.posix.dirname(from), spec)); for (const [k, v] of alias) if (spec.startsWith(k)) { const r = go(v + spec.slice(k.length)); if (r) return r; } };
  const py = (from, dots, mod) => { const parts = mod ? mod.split('.') : [], at = p => [p + '.py', p + '/__init__.py'].find(x => has.has(x)); if (dots) { let d = path.posix.dirname(from); for (let i = 1; i < dots; i++) d = path.posix.dirname(d); return at(path.posix.join(d, ...parts)); } let d = path.posix.dirname(from); for (;;) { const r = at(path.posix.join(d, ...parts)); if (r) return r; if (d == '.') return; d = path.posix.dirname(d); } };

  for (const c of code.values()) {
    if (c.file.endsWith('.py')) {
      c.names = [...c.text.matchAll(/^(?:async\s+)?(?:def|class)\s+(\w+)/gm)].map(m => m[1]);
      for (const m of c.text.matchAll(/^[ \t]*from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#]+)/gm)) { const names = m[3].replace(/#[^\n]*/g, '').replace(/[()]/g, '').split(',').map(s => s.trim().split(/\s+/)[0]).filter(Boolean), base = py(c.file, m[1].length, m[2]); for (const n of names) { const sub = n != '*' && py(c.file, m[1].length, [m[2], n].filter(Boolean).join('.')); link(c.file, sub || base, [n]); } }
      for (const m of c.text.matchAll(/^[ \t]*import[ \t]+([^\n#]+)/gm)) for (const s of m[1].split(',')) { const n = s.trim().split(/\s+/)[0]; if (/^[\w.]+$/.test(n)) link(c.file, py(c.file, 0, n), [n]); }
      continue;
    }
    const t = bare(c.text); c.names = [...t.matchAll(/^[ \t]*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm)].filter(m => !/^[ \t]/.test(m[0])).map(m => m[1]); let mod = false;
    for (const m of t.matchAll(/\b(?:import|export)\s+(?:type\s+)?([\w$*{][^'"`;]*?)\s*from\s*['"]([^'"\n]+)['"]|\bimport\s*['"]([^'"\n]+)['"]|\b(?:import|require)\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) { mod = true; link(c.file, js(c.file, m[2] ?? m[3] ?? m[4]), (m[1] ?? '').replace(/[{}]/g, ',').split(',').map(s => s.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]).filter(s => /^[\w$]+$/.test(s))); }
    if (!mod && !/^\s*export\s|\bmodule\.exports\b/m.test(t)) plain.push([c, t]);
  }
  // Plain scripts have no imports: they share names. Short names are left out, because they are often local.
  const owner = new Map(); for (const [c] of plain) for (const n of c.names) if (n.length > 2) owner.set(n, owner.has(n) && owner.get(n) != c.file ? null : c.file);
  // A name that the file also makes for itself (a parameter, or a variable inside a function) is not the shared one.
  for (const [c, raw] of plain) {
    c.guess = true; // shared names prove nothing, and this file has no imports
    const t = raw.replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''"), own = new Set(), words = x => { for (const w of x.match(/[A-Za-z_$][\w$]*/g) ?? []) own.add(w); };
    for (const m of t.matchAll(/(?:\b(?:const|let|var)\s+|,\s*)([A-Za-z_$][\w$]*)\s*=(?![=>])/g)) own.add(m[1]);
    for (const m of t.matchAll(/\b(?:const|let|var)\s+([[{][^=;]*[\]}])\s*(?:=|of\b|in\b)|\b(?:const|let|var)\s+([\w$]+)\s+(?:of|in)\b|\bfunction\b[^(]*\(([^()]*)\)|\(([^()]*)\)\s*=>|([A-Za-z_$][\w$]*)\s*=>/g)) words(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5]);
    for (const m of t.matchAll(/(\.\.\.|\.)?([A-Za-z_$][\w$]{2,})(\s*:)?/g)) if (m[1] != '.' && !(m[3] && /[{,]\s*$/.test(t.slice(Math.max(0, m.index - 20), m.index))) && owner.get(m[2]) && !own.has(m[2])) link(c.file, owner.get(m[2]), [m[2]]);
  }
  return code;
}
