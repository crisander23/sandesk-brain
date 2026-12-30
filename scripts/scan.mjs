// Reads the code of a project and finds which file uses which. No packages needed.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { LANGS, connect, goMods } from './langs.mjs'; import { TOOL, SLOW, load, save, sha } from './cache.mjs';

export const CODE = /\.(m?[jt]sx?|c[jt]s|py|vue|svelte|java|cs|go|php)$/i, SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', 'obj', 'venv', '__pycache__', 'site-packages']);
const EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs'];
const MAX = 600_000; // bigger files are nearly always generated
export const slash = p => p.replaceAll('\\', '/');

export function list(root) {
  const keep = f => CODE.test(f) && !/\.min\.|\.d\.[cm]?ts$|\.(designer|g|g\.i)\.cs$|\.pb\.go$/i.test(f) && !f.split('/').some(d => SKIP.has(d) || (d.startsWith('.') && d != '.'));
  try { return execFileSync('git', ['-C', root, 'ls-files', '-z', '-co', '--exclude-standard', '--', '.'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(f => f && keep(f)); } catch { /* not a git folder */ }
  const out = [], walk = d => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const f = d ? `${d}/${e.name}` : e.name; if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith('.')) walk(f); } else if (e.isFile() && keep(f)) out.push(f); } };
  walk(''); return out;
}

// Comments go away, and text in quotes stays, because imports are text in quotes
export const bare = t => t.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|(^|[\s;{}()])\/\/[^\n]*/g, (m, q, s) => q ?? s ?? ' ');
const about = (t, py, lang) => { const m = lang && !/\.go$/i.test(lang) && (t.match(/\/\/\/\s*<summary>\s*(?:\n\s*\/\/\/)?\s*([^\n<]+)/) || t.match(/\/\*\*[\s*]*([^\n*@][^\n]*?)\s*(?:\*\/|\n)(?:(?!\*\/)[\s\S])*(?:\*\/)?\s*(?:(?:#\[|@)[^\n]*\n\s*)*(?:(?:public|final|abstract|readonly|sealed)\s+)*(?:class|interface|enum|record|trait)\b/)) || (py ? t.match(/^(?:#[^\n]*\n|\s)*(?:"""|''')\s*([^\n]+?)\s*(?:"""|'''|\n)/) || t.match(/^#(?!!)\s*([^\n]+)/m) : t.match(/^(?:#![^\n]*\n)?\s*(?:\/\*\*?[\s*]*([^\n*]+)|\/\/\s*([^\n]+))/)); const s = (m?.[1] ?? m?.[2] ?? '').trim(); return /^(eslint|prettier|@ts-|copyright|license|spdx|-\*-|type:|noqa|why:)/i.test(s) ? '' : s.slice(0, 160); };

// Reasons: comments that start with "WHY:". A reason goes on over the next lines of the same comment.
const TEXT = '("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)', JS = new RegExp(TEXT + '|/\\*([\\s\\S]*?)\\*/|<!--([\\s\\S]*?)-->|(?<![^\\s;{}(),])//([^\\n]*)', 'g'), PY = new RegExp('("""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|' + TEXT.slice(1) + '|#([^\\n]*)', 'g'), PHP = new RegExp(JS.source + '|#(?!\\[)([^\\n]*)', 'g');
function reasons(t, py, php) {
  if (!/\bwhy:/i.test(t)) return []; const groups = [], out = []; let last, line = 1, at = 0;
  for (const m of t.matchAll(py ? PY : php ? PHP : JS)) {
    if (m[1] != null) continue; line += t.slice(at, m.index).split('\n').length - 1; at = m.index; const one = /^(\/\/|#)/.test(m[0]), own = one && !t.slice(t.lastIndexOf('\n', m.index - 1) + 1, m.index).trim();
    const lines = (m[2] ?? m[3] ?? m[4] ?? m[5]).split('\n').map((x, i) => [line + i, x.replace(/^[\s*#/!]+/, '').trim()]); if (own && last?.own && last.end == line - 1) { last.lines.push(...lines); last.end = line; } else groups.push(last = { own, end: line, lines });
  }
  for (const g of groups) { let now = null; for (const [n, x] of g.lines) { const m = x.match(/^WHY:\s*(.*)$/i); if (m) out.push(now = { line: n, text: m[1] }); else if (!x || /^(@\w|[A-Z]{3,}\b[^:]{0,20}:)/.test(x)) now = null; else if (now) now.text = (now.text + ' ' + x).trim(); } }
  return out.filter(r => r.text);
}

function aliases(root) { // paths such as "@/*" from tsconfig.json or jsconfig.json
  for (const n of ['tsconfig.json', 'jsconfig.json']) try { const o = JSON.parse(bare(fs.readFileSync(path.join(root, n), 'utf8')).replace(/,(\s*[}\]])/g, '$1')).compilerOptions ?? {}, base = o.baseUrl ?? '.'; return Object.entries(o.paths ?? {}).flatMap(([k, v]) => v.map(x => [k.replace('*', ''), slash(path.posix.join(slash(base), x.replace('*', '')))])); } catch { /* none, or not readable */ }
  return [];
}

// binds: a name in this file that comes from another file. pass: a name that this file only hands on. open and stars: "import *" and "export *".
export function scan(root, ignore = [], fresh = false) {
  const began = performance.now();
  const files = list(root).filter(f => !ignore.some(i => f == i || f.startsWith(i.replace(/\/?$/, '/')))).sort(), code = new Map(), has = new Set(files), alias = aliases(root), mods = goMods(root, files), date = new Map();
  for (const f of files) try { const s = fs.lstatSync(path.join(root, f)); if (s.isFile() && s.size <= MAX) date.set(f, `${s.size} ${s.mtimeMs} ${s.ctimeMs}`); } catch { /* gone */ }
  // The text of a file is only read when somebody needs it
  const lazy = c => { let t; Object.defineProperty(c, 'text', { configurable: true, get: () => t ??= read(c.file) ?? '' }); return c; }, read = f => { try { return fs.readFileSync(path.join(root, f), 'utf8').replaceAll('\r', ''); } catch { /* gone */ } };
  const open = f => { const t = read(f); if (t == null) return; return Object.defineProperty({ file: f, hash: sha(t), about: about(t.replace(/^<\?php/, ''), f.endsWith('.py'), LANGS.test(f) && f), names: [], uses: new Map(), binds: [], pass: [], open: [], stars: [], guess: false, why: reasons(t, f.endsWith('.py'), /\.php$/i.test(f)), lines: t.split('\n').length }, 'text', { configurable: true, value: t }); };
  const link = (a, b, why) => { if (b && b != a && code.has(b)) { const u = code.get(a).uses; u.set(b, [...new Set([...(u.get(b) ?? []), ...why])]); } };
  const js = (from, spec) => { const go = p => { p = path.posix.normalize(p); const no = p.replace(/\.[cm]?js(x?)$/, ''); return EXT.map(e => p + e).find(x => has.has(x)) ?? (no != p ? EXT.map(e => no + e).find(x => has.has(x)) : undefined); }; if (spec.startsWith('.')) return go(path.posix.join(path.posix.dirname(from), spec)); for (const [k, v] of alias) if (spec.startsWith(k)) { const r = go(v + spec.slice(k.length)); if (r) return r; } };
  const py = (from, dots, mod) => { const parts = mod ? mod.split('.') : [], at = p => [p + '.py', p + '/__init__.py'].find(x => has.has(x)); if (dots) { let d = path.posix.dirname(from); for (let i = 1; i < dots; i++) d = path.posix.dirname(d); return at(path.posix.join(d, ...parts)); } let d = path.posix.dirname(from); for (;;) { const r = at(path.posix.join(d, ...parts)); if (r) return r; if (d == '.') return; d = path.posix.dirname(d); } };

  // Links of one Python or JavaScript file. They need only its own text and the names of the files. Gives the bare text back for a plain script
  const own = c => {
    if (c.file.endsWith('.py')) {
      c.names = [...c.text.matchAll(/^(?:async\s+)?(?:def|class)\s+(\w+)/gm)].map(m => m[1]);
      for (const m of c.text.matchAll(/^[ \t]*from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#]+)/gm)) { const names = m[3].replace(/#[^\n]*/g, '').replace(/[()]/g, '').split(',').map(s => s.trim().split(/\s+/)).filter(s => s[0]), base = py(c.file, m[1].length, m[2]); for (const [n, , as = n] of names) { const sub = n != '*' && py(c.file, m[1].length, [m[2], n].filter(Boolean).join('.')); link(c.file, sub || base, [n]); if (sub) c.binds.push({ as, file: sub, kind: 'all' }); else if (base && n == '*') { c.open.push(base); c.stars.push(base); } else if (base) c.binds.push({ as, file: base, name: n }); } }
      for (const m of c.text.matchAll(/^[ \t]*import[ \t]+([^\n#]+)/gm)) for (const s of m[1].split(',')) { const [n, , as = n] = s.trim().split(/\s+/), to = /^[\w.]+$/.test(n) && py(c.file, 0, n); if (to) { link(c.file, to, [n]); c.binds.push({ as, file: to, kind: 'all' }); } }
      return;
    }
    const t = bare(c.text); c.names = [...t.matchAll(/^[ \t]*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm)].filter(m => !/^[ \t]/.test(m[0])).map(m => m[1]); let mod = false;
    for (const m of t.matchAll(/\b(?:import|export)\s+(?:type\s+)?([\w$*{][^'"`;]*?)\s*from\s*['"]([^'"\n]+)['"]|\bimport\s*['"]([^'"\n]+)['"]|\b(?:import|require)\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) {
      mod = true; const to = js(c.file, m[2] ?? m[3] ?? m[4]), out = m[0].startsWith('export'), pairs = [...(m[1]?.match(/\{([^}]*)\}/)?.[1] ?? '').split(',')].map(s => s.trim().replace(/^type\s+/, '').split(/\s+as\s+/)).filter(s => /^[\w$]+$/.test(s[0]));
      if (to && m[1]) { for (const [name, as = name] of pairs) c[out ? 'pass' : 'binds'].push({ as, file: to, name }); const all = m[1].match(/\*(?:\s*as\s+([\w$]+))?/), one = m[1].match(/^[\w$]+/); if (out && all && !all[1]) c.stars.push(to); if (!out && all?.[1]) c.binds.push({ as: all[1], file: to, kind: 'all' }); if (!out && one) c.binds.push({ as: one[0], file: to, name: 'default' }); }
      link(c.file, to, (m[1] ?? '').replace(/[{}]/g, ',').split(',').map(s => s.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]).filter(s => /^[\w$]+$/.test(s)));
    }
    for (const m of t.matchAll(/(?:\b(?:const|let|var)\s+|,\s*)(\{[^}]*\}|[\w$]+)\s*=\s*(?:await\s+)?(?:require|import)\s*\(\s*['"]([^'"\n]+)['"]\s*\)(?:\.([\w$]+))?/g)) { const file = js(c.file, m[2]); if (!file) continue; if (m[1][0] != '{') c.binds.push(m[3] ? { as: m[1], file, name: m[3] } : { as: m[1], file, kind: 'load' }); else for (const s of m[1].slice(1, -1).split(',')) { const x = s.match(/^\s*([\w$]+)\s*(?::\s*([\w$]+))?/); if (x) c.binds.push({ as: x[2] ?? x[1], file, name: x[1] }); } }
    if (!mod && !/^\s*export\s|\bmodule\.exports\b/m.test(t)) return c.guess = true, t; // shared names prove nothing, and this file has no imports
  };
  // Plain scripts have no imports: they share names. Short names are left out, because they are often local.
  const share = plain => { const owner = new Map(); for (const c of code.values()) if (c.guess) for (const n of c.names) if (n.length > 2) owner.set(n, owner.has(n) && owner.get(n) != c.file ? null : c.file);
  // A name that the file also makes for itself (a parameter, or a variable inside a function) is not the shared one.
  for (const [c, raw] of plain) {
    const t = raw.replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''"), own = new Set(), words = x => { for (const w of x.match(/[A-Za-z_$][\w$]*/g) ?? []) own.add(w); };
    for (const m of t.matchAll(/(?:\b(?:const|let|var)\s+|,\s*)([A-Za-z_$][\w$]*)\s*=(?![=>])/g)) own.add(m[1]);
    for (const m of t.matchAll(/\b(?:const|let|var)\s+([[{][^=;]*[\]}])\s*(?:=|of\b|in\b)|\b(?:const|let|var)\s+([\w$]+)\s+(?:of|in)\b|\bfunction\b[^(]*\(([^()]*)\)|\(([^()]*)\)\s*=>|([A-Za-z_$][\w$]*)\s*=>/g)) words(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5]);
    for (const m of t.matchAll(/(\.\.\.|\.)?([A-Za-z_$][\w$]{2,})(\s*:)?/g)) if (m[1] != '.' && !(m[3] && /[{,]\s*$/.test(t.slice(Math.max(0, m.index - 20), m.index))) && owner.get(m[2]) && !own.has(m[2])) link(c.file, owner.get(m[2]), [m[2]]);
  } };

  const name = sha(path.resolve(root) + JSON.stringify(ignore)), key = sha(JSON.stringify([TOOL(), alias, mods, [...date.keys()]])), old = fresh ? undefined : load(name, key);
  const keep = () => { save(name, { key, date, code }); return done(); }, done = () => Object.defineProperty(code, 'memory', { value: fresh ? null : { name: name + '-parts', key } });
  if (old) {
    for (const [f, c] of old.code) code.set(f, lazy(c)); const other = [...date].filter(([f, d]) => old.date.get(f) != d).map(([f]) => f), was = [], now = [];
    if (!other.length) return done();
    if (other.length <= 200) {
      for (const f of other) { const c = open(f), o = code.get(f); if (c && o && c.hash != o.hash) { was.push(o); now.push(c); } } if (!now.length) return keep();
      for (const c of now) code.set(c.file, c); const plain = now.filter(c => !LANGS.test(c.file)).map(c => [c, own(c)]).filter(x => x[1] != null), face = c => c.guess + (c.guess ? c.names.join() : ''), langs = was.filter(c => LANGS.test(c.file));
      if (was.every(o => LANGS.test(o.file) || face(o) == face(code.get(o.file))) && (!langs.length || connect(root, [...code.values()].filter(c => LANGS.test(c.file)), mods, langs))) { if (plain.length) share(plain); return keep(); }
    }
    code.clear();
  }
  for (const f of date.keys()) { const c = open(f); if (c) code.set(f, c); }
  const all = [...code.values()], more = all.filter(c => LANGS.test(c.file)); if (more.length) connect(root, more, mods); share(all.filter(c => !LANGS.test(c.file)).map(c => [c, own(c)]).filter(x => x[1] != null));
  return performance.now() - began > SLOW && !fresh ? keep() : done();
}
