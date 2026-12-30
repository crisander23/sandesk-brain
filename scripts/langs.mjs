// Java, C#, Go and PHP. In these languages a file can use another one without an import (the same package or namespace),
// so files are connected through the names they use, by the rules of the language. scan.mjs calls this, and calls.mjs takes over the parts.
import fs from 'node:fs'; import path from 'node:path';

export const LANGS = /\.(java|cs|go|php)$/i;
const kindOf = f => f.slice(f.lastIndexOf('.') + 1).toLowerCase(), blank = x => x.replace(/[^\n]/g, ' '), quote = x => x.length < 2 ? x : '"' + blank(x.slice(1, -1)) + '"';

// ---------- Hide text and comments, and keep every position the same ----------
const HIDE = {
  java: /"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\[^\n']+|\\'|[^'\\\n])'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
  cs: /\$*("""+)[\s\S]*?\1|(?:\$@|@\$|@)"(?:""|[^"])*"|\$"(?:\\.|\{\{|\{[^{}\n]*\}|[^"\\\n{])*"|"(?:\\.|[^"\\\n])*"|'(?:\\[^\n']+|\\'|[^'\\\n])'|\/\/[^\n]*|\/\*[\s\S]*?\*\/|^[ \t]*#[^\n]*/gm,
  go: /`[^`]*`|"(?:\\.|[^"\\\n])*"|'(?:\\[^\n']+|\\'|[^'\\\n])'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
};
function mask(t, k) {
  if (k != 'php') return t.replace(HIDE[k], m => { if (/^(\/[/*]|\s*#)/.test(m)) return blank(m); const o = quote(m); if (m[0] != '$' && !m.startsWith('@$')) return o; const l = o.split(''); for (const x of m.matchAll(/\{([^{}"\n]+)\}/g)) for (let i = 1; i <= x[1].length; i++) l[x.index + i] = m[x.index + i]; return l.join(''); });
  let out = '', i = 0; const open = /<\?(?:php\b|=)/gi, tok = /\?>|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|<<<[ \t]*(['"]?)(\w+)\1\n[\s\S]*?\n[ \t]*\2\b|\/\*[\s\S]*?\*\/|(?:\/\/|#(?!\[))(?:(?!\?>)[^\n])*/g;
  for (;;) {
    open.lastIndex = i; const o = open.exec(t); if (!o) return out + blank(t.slice(i)); out += blank(t.slice(i, open.lastIndex)); i = open.lastIndex;
    for (;;) { tok.lastIndex = i; const m = tok.exec(t); if (!m) return out + t.slice(i); out += t.slice(i, m.index); i = tok.lastIndex; if (m[0] == '?>') { out += '; '; break; } if (/^[/#]/.test(m[0])) out += blank(m[0]); else { const l = quote(m[0]).split(''); if (m[0][0] != "'") for (const x of m[0].matchAll(/\{(\$[^{}"\n]+)\}/g)) for (let j = 1; j <= x[1].length; j++) l[x.index + j] = m[0][x.index + j]; out += l.join(''); } }
  }
}

// ---------- The parts of a file: types, methods, functions and values ----------
const ANGLE = /<[^<>;(){}]*>/g, plainType = s => { let a = s; do { s = a; a = s.replace(ANGLE, x => ' '.repeat(x.length)); } while (a != s); return a; };
const close = (t, i, b) => { let d = 0; for (; i < b; i++) { const c = t[i]; if (c == '(' || c == '[' || c == '{') d++; else if ((c == ')' || c == ']' || c == '}') && --d <= 0) return i + 1; } return b; };
const semi = (t, i, b) => { let d = 0; for (; i < b; i++) { const c = t[i]; if (c == '(' || c == '[' || c == '{') d++; else if (c == ')' || c == ']' || c == '}') { if (--d < 0) return i; } else if (!d && c == ';') return i + 1; } return b; };
const stop = (t, i, b) => { let d = 0; for (; i < b; i++) { const c = t[i]; if (c == '(' || c == '[') d++; else if (c == ')' || c == ']') d--; else if (d <= 0 && (c == '{' || c == ';' || c == '}' || (c == '=' && t[i + 1] != '=' && !/[=!<>]/.test(t[i - 1])))) return i; } return b; };
const MOD = 'public private protected internal static final abstract sealed non partial readonly ref unsafe new strictfp file virtual override async extern synchronized native default transient volatile required const event fixed var'.split(' '), MODS = new RegExp(`^(?:\\s|\\b(?:${MOD.join('|')})\\b|-)*$`);
// words of each language that are never the name of something
const BOTH = 'if for while switch catch return throw else do try case new this instanceof extends implements default static final abstract const public private protected', NOT = Object.fromEntries(Object.entries({
  java: BOTH + ' super synchronized native transient volatile strictfp throws assert import package yield', cs: BOTH.replace(/ (extends|implements|instanceof|final)/g, '') + ' foreach using lock yield await in is as out params ref base goto typeof sizeof nameof internal sealed readonly unsafe virtual override async extern volatile event fixed where and or not when operator stackalloc checked unchecked',
  php: BOTH + ' foreach elseif echo print function fn use namespace yield and or xor as insteadof clone readonly var global isset unset empty array match list include require include_once require_once', go: 'if for switch case return else range go defer select map chan func struct interface type import package const var fallthrough goto break continue default',
}).map(([k, v]) => [k, new Set(v.split(' '))]));
const SELF = { java: /^(this|super)$/, cs: /^(this|base)$/, php: /^(\$this|self|static|parent)$/, go: /^$/ };
const TYPE = { java: /@?\b(class|interface|enum|record)\s+(\w+)/, cs: /\b(class|interface|enum|struct|record)\s+(?:(?:class|struct)\s+)?(\w+)/, php: /\b(class|interface|enum|trait)\s+(\w+)/ };
const ATTR = { java: /@(?!interface\b)[\w.]+(?:\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?/g, cs: /^\s*(?:\[(?:[^[\]]|\[[^[\]]*\])*\]\s*)+/, php: /^\s*(?:#\[(?:[^[\]]|\[[^[\]]*\])*\]\s*)+/ };

function braces(t, k, F) { // Java, C# and PHP
  let ns = F.ns; const put = p => { F.parts.push({ ns, bases: [], ...p }); return F.parts[F.parts.length - 1]; };
  const walk = (a, b, cls) => {
    let i = a, first = true; const inner = n => cls ? `${cls.name}.${n}` : n;
    while (i < b) {
      const c0 = t[i]; if (/[\s;}]/.test(c0)) { i++; continue; }
      if (first && cls?.kind == 'enum' && k != 'php') { first = false; const e = semi(t, i, b); let d = 0; for (const m of t.slice(i, e).matchAll(/[([{]|[)\]}]|(?<![\w.])[A-Za-z_]\w*/g)) { if ('([{'.includes(m[0])) d++; else if (')]}'.includes(m[0])) d--; else if (!d && !/=\s*$/.test(t.slice(i, i + m.index))) put({ name: inner(m[0]), kind: 'value', cls, start: i + m.index, end: i + m.index + m[0].length }); } i = Math.max(e, i + 1); continue; }
      first = false; const s = stop(t, i, b), c = t[s], arrow = c == '=' && t[s + 1] == '>', h = t.slice(i, s).replace(ATTR[k], blank), flat = plainType(h); let e = c == '{' ? close(t, s, b) : c == '=' ? semi(t, s, b) : s + 1, m;
      if ((m = /^\s*namespace\b\s*([\w.\\]*)/.exec(h))) { const old = ns, n = m[1].replaceAll('\\', '.'); ns = k == 'cs' && old && c == '{' ? `${old}.${n}` : n; F.ns ||= ns; if (c == '{') { walk(s + 1, e - 1); ns = old; } i = e; continue; }
      if ((m = TYPE[k].exec(h)) && MODS.test(h.slice(0, m.index))) {
        const rest = flat.slice(m.index + m[0].length), bases = k == 'cs' ? (/^\s*(?:\((?:[^()]|\([^()]*\))*\))?\s*:([^{]*?)(?:\bwhere\b|$)/.exec(rest)?.[1] ?? '').replace(/\([^()]*\)/g, '') : [...rest.matchAll(/\b(?:extends|implements)\b((?:(?!\bimplements\b|\bpermits\b)[^{])*)/g)].map(x => x[1]).join(',');
        const p = put({ name: inner(m[2]), kind: m[1], type: true, cls, start: i, end: e, bases: bases.split(',').map(x => x.trim()).filter(x => /^[\w.\\]+$/.test(x)) });
        for (const x of k != 'php' && m[1] == 'record' ? /^\s*\(((?:[^()]|\([^()]*\))*)\)/.exec(rest)?.[1].matchAll(/([\w.]+)[\s?[\]]+(\w+)\s*(?=[,=]|$)/g) ?? [] : []) put({ name: `${p.name}.${x[2]}`, kind: 'value', cls: p, of: x[1], start: i, end: i }); if (c == '{') walk(s + 1, e - 1, p); i = e; continue;
      }
      let q = -1, d = 0, name; for (let j = 0; j < flat.length && !name; j++) { const x = flat[j]; if (x == '(') { if (!d++) { const y = /([\w$]+)\s*$/.exec(flat.slice(0, j)); if (y && !NOT[k].has(y[1]) && !(k == 'cs' && /^(partial|required)$/.test(y[1]))) { name = y[1]; q = y.index; } } } else if (x == ')') d--; }
      const before = q < 0 ? '' : flat.slice(0, q), last = cls?.name.split('.').pop();
      if (name && !/\boperator\b/.test(before) && (k == 'php' ? /\bfunction\s*&?\s*$/.test(before) && MODS.test(before.replace(/\bfunction\s*&?\s*$/, '')) : /\bdelegate\b/.test(before) || (cls ? name == last || /[\w\]?)]\s+$/.test(before) : k == 'cs' && c == '{' && /[\w\]?)]\s+$/.test(before) && !/[^\w\s.?[\]<>,]/.test(before)))) {
        const p = put({ name: inner(name), kind: /\bdelegate\b/.test(before) ? 'delegate' : cls ? 'method' : 'function', cls, fixed: /\bstatic\b/.test(before) || name == last || name == '__construct', maker: name == last || name == '__construct', extra: k == 'cs' && /\(\s*this\s/.test(h), start: i, end: e, of: k == 'php' ? /\)\s*:\s*\??([\w\\]+)\s*$/.exec(h)?.[1] : /([\w.]+)[\s?[\]]*$/.exec(before)?.[1] });
        if (k == 'php' && name == '__construct') for (const x of h.matchAll(/\b(?:public|private|protected|readonly)\s+(?:(?:public|private|protected|readonly)\s+)*\??([\w\\]+)\s+\$(\w+)/g)) put({ name: inner('$' + x[2]), kind: 'value', cls, of: x[1], start: p.start, end: p.start });
      } else if (k == 'php') {
        if (cls && (m = /^\s*use\s+([\w\\,\s]+)$/.exec(h))) cls.bases.push(...m[1].split(',').map(x => x.trim()).filter(Boolean));
        else if (cls && (m = /(?:([\w\\]+)\s+)?\$(\w+)\s*$/.exec(h))) put({ name: inner('$' + m[2]), kind: 'value', cls, of: NOT[k].has(m[1]) ? undefined : m[1], start: i, end: e });
        else if ((m = /\b(?:const|case)\s+(?:[\w\\|?]+\s+)?(\w+)\s*$/.exec(h)) && (cls || /^\s*const/.test(h))) put({ name: inner(m[1]), kind: 'value', cls, start: i, end: e });
        else if (!cls && c == '{') walk(s + 1, e - 1);
      } else if (cls && !name && (m = /([\w.]+)[\s?[\]]+(\w+(?:\s*,\s*\w+)*)\s*$/.exec(flat)) && !NOT[k].has(m[2])) {
        if (c == '{') { const z = /^\s*=/.exec(t.slice(e, Math.min(b, e + 40))); if (z) e = semi(t, e, b); } for (const n of m[2].split(',')) put({ name: inner(n.trim()), kind: 'value', cls, of: NOT[k].has(m[1]) ? undefined : m[1], start: i, end: arrow || c != ';' ? e : s + 1 });
      }
      i = Math.max(e, i + 1);
    }
  };
  walk(0, t.length);
}
function golang(t, F) {
  const put = p => { const x = { ns: F.ns, bases: [], ...p }; F.parts.push(x); return x; }, typeName = s => /^[\s*&[\]]*([\w.]+)/.exec(s)?.[1];
  const type = (name, a, b) => { const s = t.slice(a, b), m = /^\s*(?:\[[^\]]*\]\s*)?=?\s*(struct|interface)\s*\{/.exec(s), p = put({ name, kind: m?.[1] ?? 'type', type: true, start: a - name.length, end: b }); if (!m) return; const o = a + m[0].length; let d = 0, pos = o; for (const l of t.slice(o, b - 1).split('\n')) { let x; if (!d) { if (m[1] == 'interface' && (x = /^\s*(\w+)\s*(\((?:[^()]|\([^()]*\))*\))\s*(.*)$/.exec(l))) put({ name: `${name}.${x[1]}`, kind: 'method', cls: p, of: typeName(x[3].replace(/^\(/, '')), start: pos + l.indexOf(x[1]), end: pos + l.length }); else if ((x = /^\s*\*?([\w.]+)\s*(?:"\s*")?\s*$/.exec(l))) p.bases.push(x[1]); else if (m[1] == 'struct' && (x = /^\s*(\w+(?:\s*,\s*\w+)*)\s+(\S.*)$/.exec(l))) for (const n of x[1].split(',')) put({ name: `${name}.${n.trim()}`, kind: 'value', cls: p, of: /^\s*\*?[\w.]/.test(x[2]) && !/^\s*(map|chan|func)\b/.test(x[2]) ? typeName(x[2]) : 'none', start: pos + l.indexOf(x[2]), end: pos + l.length }); } for (const c of l) if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; pos += l.length + 1; } };
  const lineEnd = i => { let d = 0; for (; i < t.length; i++) { const c = t[i]; if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) { if (--d < 0) return i; } else if (!d && c == '\n' && !/[=,+\-*/&|(.]\s*$/.test(t.slice(Math.max(0, i - 20), i))) return i; } return i; };
  for (const m of t.matchAll(/^(func|type|var|const)\b[ \t]*/gm)) {
    const a = m.index, b = a + m[0].length; let x;
    if (m[1] == 'func') {
      const r = /(?:\(\s*(?:(\w+)\s+)?\*?\s*(\w+)\s*(?:\[[^\]]*\])?\s*\)\s*)?(\w+)\s*(?:\[[^\]]*\]\s*)?(?=\()/y; r.lastIndex = b; if (!(x = r.exec(t))) continue; const args = close(t, r.lastIndex, t.length); let i = args; for (; i < t.length && t[i] != '\n'; i++) { if (t[i] == '(') i = close(t, i, t.length) - 1; else if (t[i] == '{') { if (/\b(struct|interface)\s*$/.test(t.slice(args, i))) i = close(t, i, t.length) - 1; else break; } }
      put({ name: x[2] ? `${x[2]}.${x[3]}` : x[3], kind: x[2] ? 'method' : 'function', recv: x[2] && [x[1], x[2]], owner: x[2], start: a, end: t[i] == '{' ? close(t, i, t.length) : i, of: typeName(t.slice(args, i).replace(/^\s*\(\s*(?:\w+\s+(?=[*\w[]))?/, '')) });
    } else {
      const one = (i, e) => { const n = /^\s*(\w+)((?:\s*,\s*\w+)*)/.exec(t.slice(i, e)); if (!n || n[1] == '_') return; const z = i + n[0].length; if (m[1] == 'type') type(n[1], z, e); else for (const w of (n[1] + n[2]).split(',')) put({ name: w.trim(), kind: 'value', start: i + n[0].search(/\w/), end: e, of: /^\s*\*?([A-Za-z][\w.]*)/.exec(t.slice(z, e))?.[1] ?? /^\s*=\s*&?([\w.]+)\{/.exec(t.slice(z, e))?.[1] }); };
      if (t[b] != '(') { one(b, lineEnd(b)); continue; } const e = close(t, b, t.length) - 1; for (let i = b + 1; i < e;) { while (i < e && /\s/.test(t[i])) i++; const z = Math.min(e, lineEnd(i)); if (z > i) one(i, z); i = z + 1; }
    }
  }
}

// ---------- The kind of thing that is in a variable, as far as the text says it. null: a variable, but of an unknown kind ----------
function vars(s, k, p) {
  const v = new Map(), not = NOT[k], set = (n, x) => { if (!not.has(n)) v.set(n, x); };
  if (k == 'go') {
    if (p.kind == 'function' || p.kind == 'method') for (const m of s.matchAll(/(?<=[(,]\s*)(\w+)\s+(?:\.\.\.)?\*?([A-Za-z][\w.]*)(?=\s*[,)[])/g)) if (!not.has(m[2])) set(m[1], m[2]); else set(m[1], null);
    for (const m of s.matchAll(/((?:\w+\s*,\s*)*\w+)\s*:=\s*(?:(&?)([\w.]+)\s*([({]))?/g)) { const l = m[1].split(',').map(x => x.trim()); l.forEach((n, i) => set(n, !i && m[3] && !not.has(m[3]) ? (m[4] == '{' ? m[3] : m[3] + '()') : null)); } for (const m of s.matchAll(/\bvar\s+(\w+)\s+\*?([A-Za-z][\w.]*)/g)) set(m[1], m[2]); if (p.recv?.[0]) set(...p.recv); return v;
  }
  if (k == 'php') { for (const m of s.matchAll(/(\$\w+)\s*=(?![=>])\s*(?:new\s+([\w\\]+))?/g)) if (m[2] || !v.has(m[1])) v.set(m[1], m[2] ?? null); for (const m of s.matchAll(/([\w\\]+)\s+(?:&\s*)?(\$\w+)\s*(?=[,)=])/g)) if (!not.has(m[1])) v.set(m[2], m[1]); return v; }
  for (const m of s.matchAll(/(?<![\w.$)])([A-Za-z_][\w.]*)(?:\[[\s,]*\]|\?|\.\.\.)*\s+([A-Za-z_]\w*)\s*(?=[=;,:)&|]|\bin\b)/g)) if (m[1] == 'var') set(m[2], null); else if (!not.has(m[1])) set(m[2], m[1]);
  for (const m of s.matchAll(/\bvar\s+(\w+)\s*=\s*(?:await\s+)?new\s+([\w.]+)/g)) set(m[1], m[2]); for (const m of s.matchAll(/(?:\(([\w\s,]*)\)|\b(\w+))\s*(?:->|=>)/g)) for (const n of (m[1] ?? m[2]).split(',')) if (/^\s*\w+\s*$/.test(n)) set(n.trim(), null);
  return v;
}

// ---------- Connect everything ----------
const CHAIN = { java: /(\.\s*|::\s*)?([A-Za-z_$][\w$]*)((?:\s*(?:\.|::)\s*[A-Za-z_$][\w$]*)*)/g, cs: /([?!]?\.\s*)?(@?[A-Za-z_]\w*)((?:\s*[?!]?\.\s*[A-Za-z_]\w*)*)/g, go: /(\.\s*)?([A-Za-z_]\w*)((?:\s*\.\s*[A-Za-z_]\w*)*)/g, php: /((?:\??->|::)\s*)?(\$?[A-Za-z_]\w*(?:\\\w+)*|(?:\\\w+)+)((?:\s*(?:\??->|::)\s*\$?[A-Za-z_]\w*)*)/g };
// The go.mod files over the Go files: the name of a module, and its folder
export function goMods(root, files) {
  const mods = new Map(), modOf = d => { if (mods.has(d)) return mods.get(d); const f = path.join(d, 'go.mod'), up = path.dirname(d); mods.set(d, null); let r = null; if (fs.existsSync(f)) { const m = /^\s*module\s+"?([^\s"]+)/m.exec(fs.readFileSync(f, 'utf8')); if (m) r = { name: m[1], dir: d }; } else if (up != d) r = modOf(up); mods.set(d, r); return r; };
  return [...new Set([...new Set(files.filter(f => /\.go$/i.test(f)).map(f => path.resolve(root, path.posix.dirname(f))))].map(modOf).filter(Boolean))];
}
// What other files can see of a file. When this stays the same, a change in the file cannot change the links of the others
const face = F => JSON.stringify([F.ns, F.pkg, [...F.names], F.open, F.fixed, F.all, F.parts.map(p => [p.name, p.kind, p.type, p.cls?.name, p.ns, p.bases, p.of, p.fixed, p.maker, p.extra, p.recv, p.owner])]);
// known: the go.mod files. was: the older versions of the files that changed; then only those are read, and false means that all must be read
export function connect(root, list, known, was) {
  const files = new Map(), reg = new Map(), goPkg = new Map(), everywhere = [], byMethod = new Map(), extra = new Map(), texts = new Map();
  for (const c of list) {
    if (c.F) { files.set(c.file, c.F); continue; }
    const k = kindOf(c.file), t = mask(c.text, k), F = c.F = { c, k, ns: '', parts: [], names: new Map(), open: [], fixed: [], all: [] }, lines = [0]; for (let i = c.text.indexOf('\n'); i >= 0; i = c.text.indexOf('\n', i + 1)) lines.push(i + 1); texts.set(F, { t, lines }); files.set(c.file, F);
    if (k == 'java') { F.ns = /^\s*(?:@[^\n]*\n\s*)*package\s+([\w.]+)\s*;/m.exec(t)?.[1] ?? ''; for (const m of t.matchAll(/^[ \t]*import\s+(static\s+)?([\w.]+?)(\.\*)?\s*;/gm)) if (m[3]) (m[1] ? F.fixed : F.open).push(m[2]); else F.names.set(m[2].split('.').pop(), m[2]); }
    if (k == 'cs') for (const m of t.matchAll(/^[ \t]*(global\s+)?using\s+(static\s+)?(?:(\w+)\s*=\s*)?([\w.]+)\s*;/gm)) if (m[3]) F.names.set(m[3], m[4]); else if (m[2]) F.fixed.push(m[4]); else (m[1] ? F.all : F.open).push(m[4]);
    if (k == 'php') for (const m of t.matchAll(/^[ \t]*use\s+(?:(?:function|const)\s+)?([\w\\]+)(?:\s*\{([^}]*)\})?(?:\s+as\s+(\w+))?((?:\s*,\s*[\w\\]+(?:\s+as\s+\w+)?)*)\s*;/gm)) { const one = (n, as) => { n = n.replaceAll('\\', '.').replace(/^\./, ''); F.names.set(as ?? n.split('.').pop(), n); }; if (m[2] != null) for (const x of m[2].split(',')) { const y = /^\s*(?:(?:function|const)\s+)?([\w\\]+)(?:\s+as\s+(\w+))?/.exec(x); if (y) one(m[1].replace(/\\$/, '') + '\\' + y[1], y[2]); } else { one(m[1], m[3]); for (const x of m[4].matchAll(/([\w\\]+)(?:\s+as\s+(\w+))?/g)) one(x[1], x[2]); } }
    if (k == 'go') { F.ns = path.posix.dirname(c.file); const n = /^\s*package\s+(\w+)/m.exec(t)?.[1]; if (n && !/_test$/.test(n)) F.pkg = n; golang(t, F); } else braces(t, k, F);
    if (k == 'php') for (const p of F.parts) if (!p.of && p.kind == 'value' && p.cls) p.of = /@var\s+\??([\w\\]+)(?:\|null)?(?![\w\\|[<])(?:(?!\*\/)[\s\S])*\*\/\s*$/.exec(c.text.slice(Math.max(0, p.start - 300), p.start))?.[1];
    const own = new Map(); F.parts = F.parts.filter(p => { p.file = c.file; p.id = `${c.file}#${p.name}`; p.span = [[p.start, p.end]]; p.uses = new Map(); const o = own.get(p.id); if (o) { o.span.push([p.start, p.end]); o.end = Math.max(o.end, p.end); o.bases.push(...p.bases); return false; } own.set(p.id, p); return true; }); for (const p of F.parts) if (p.cls) p.cls = own.get(p.cls.id); // the same class twice in one file is one part
    c.names = F.parts.filter(p => p.kind != 'value').map(p => p.name); c.parts = F.parts;
  }
  for (const F of files.values()) {
    const { k } = F; if (F.pkg) goPkg.set(F.ns, F.pkg); everywhere.push(...F.all);
    for (const p of F.parts) { const key = k + ':' + p.ns; p.table = key; if (!reg.has(key)) reg.set(key, new Map()); const m = reg.get(key); m.set(p.name, [...(m.get(p.name) ?? []), p]); if (p.kind == 'method') { const n = p.name.split('.').pop(); byMethod.set(k + n, [...(byMethod.get(k + n) ?? []), p]); if (p.extra) extra.set(n, [...(extra.get(n) ?? []), p]); } }
  }
  // Go: the folder of an import, from the go.mod files
  const goFiles = [...files.values()].filter(F => F.k == 'go');
  for (const F of goFiles) if (texts.has(F)) for (const m of texts.get(F).t.matchAll(/^import\s*(?:\(([^)]*)\)|[^\n]+)/gm)) for (const x of m[0].matchAll(/(?:([\w.]+)\s+)?"( *)"/g)) { const at = m.index + x.index + x[0].indexOf('"') + 1, spec = F.c.text.slice(at, at + x[2].length), mod = [...known].filter(y => spec == y.name || spec.startsWith(y.name + '/')).sort((a, b) => b.name.length - a.name.length)[0], name = x[1] == 'import' ? null : x[1], dir = mod && (path.relative(root, path.join(mod.dir, spec.slice(mod.name.length))).replaceAll('\\', '/') || '.'); if (name == '.') { if (dir) F.open.push(dir); } else F.names.set(name ?? goPkg.get(dir) ?? spec.split('/').pop().replace(/^go-|\.v\d+$/g, ''), dir ?? null); }

  if (was) for (const c of was) if (face(c.F) != face(files.get(c.file))) return false;

  const same = (a, b) => { const x = a.split('/'), y = b.split('/'); let i = 0; while (i < x.length - 1 && x[i] == y[i]) i++; return i; };
  const near = (l, f) => { if (l.length < 2) return l; const own = l.filter(p => p.file == f); if (own.length) return own; const best = Math.max(...l.map(p => same(p.file, f))); return l.filter(p => same(p.file, f) == best).slice(0, 4); };
  const get = (k, ns, n, f) => near(reg.get(k + ':' + ns)?.get(n) ?? [], f);
  const full = (k, n, f) => { const s = n.split('.'); for (let i = s.length - 1; i >= 0; i--) { const r = get(k, s.slice(0, i).join('.'), s.slice(i).join('.'), f); if (r.length) return r; } return []; };
  // The thing that a name stands for at this place, by the rules of the language
  const answers = new Map(), once = (key, f) => { if (!answers.has(key)) { answers.set(key, []); answers.set(key, f()); } return answers.get(key); }; // [] first: a class that comes from itself must not go round for ever
  const resolve = (F, p, n) => !n ? [] : once(`${F.c.file}|${p?.type ? p.name : p?.cls?.name ?? ''}|${p?.ns ?? F.ns}|${n}`, () => lookUp(F, p, n)), lookUp = (F, p, n) => {
    const { k } = F, f = F.c.file; if (k == 'php') { const abs = n[0] == '\\'; n = n.replaceAll('\\', '.').replace(/^\./, ''); if (abs) return full(k, n, f); }
    const [h, ...r] = n.split('.'); if (k == 'go') { if (r.length) return F.names.get(h) != null ? get(k, F.names.get(h), r.join('.'), f) : []; for (const d of [F.ns, ...F.open]) { const x = get(k, d, h, f); if (x.length) return x; } return []; }
    for (let c = p?.type ? p : p?.cls; c; c = c.cls) { const x = get(k, c.ns, `${c.name}.${n}`, f).filter(y => y.type); if (x.length) return x; } if (F.names.has(h)) { const x = full(k, [F.names.get(h), ...r].join('.'), f); if (x.length || k != 'php') return x; } // in a PHP class, "use" is a trait
    const ns = p?.ns ?? F.ns; if (k != 'cs') { const x = get(k, ns, n, f); if (x.length) return x; } else for (let s = ns; ; s = s.includes('.') ? s.slice(0, s.lastIndexOf('.')) : '') { const x = get(k, s, n, f); if (x.length) return x; if (!s) break; }
    for (const o of k == 'cs' ? [...F.open, ...everywhere] : F.open) { const x = get(k, o, n, f); if (x.length) return x; } return k == 'php' ? (ns && !r.length ? get(k, '', n, f).filter(x => !x.type) : full(k, (ns ? ns + '.' : '') + n, f)) : r.length ? full(k, n, f) : [];
  };
  const whole = T => reg.get(T.table).get(T.name).filter(x => x.type);
  const member = (types, n, up, deep = 0) => { if (deep > 12) return []; for (const T of types) { const r = once(`${T.id}>${n}|${up ? 1 : ''}`, () => { if (!up) { const x = near(reg.get(T.table).get(`${T.name}.${n}`) ?? [], T.file); if (x.length) return x; } for (const D of near(whole(T), T.file)) for (const b of D.bases) { const x = member(resolve(files.get(D.file), D, b).filter(y => y.type && y != T), n, false, deep + 1); if (x.length) return x; } return []; }); if (r.length) return r; } return []; };
  const typeOf = (F, p, s) => { if (!s) return []; if (!s.endsWith('()')) return resolve(F, p, s).filter(x => x.type); const x = resolve(F, p, s.slice(0, -2))[0]; return !x ? [] : x.type ? [x] : typeOf(files.get(x.file), x, x.of); };

  const maker = types => types.filter(T => T.type).flatMap(T => get(kindOf(T.file), T.ns, `${T.name}.${/\.php$/i.test(T.file) ? '__construct' : T.name.split('.').pop()}`, T.file)).filter(x => x.maker), field = (k, parts, n, call) => k == 'php' && !(call && n == parts.length - 1) ? '$' + parts[n] : parts[n]; // PHP: ->name is a property, ->name() is a method

  const later = [];
  for (const [F, { t, lines }] of texts) {
    const { k, c } = F, line = p => { let a = 0, b = lines.length; while (b - a > 1) { const m = (a + b) >> 1; lines[m] <= p ? a = m : b = m; } return a + 1; }, top = { id: c.file + '#', file: c.file, name: '', kind: 'file', line: 1, end: c.lines, uses: new Map(), ns: F.ns, span: [[0, t.length]] };
    const spans = F.parts.flatMap(p => p.span.filter(([a, b]) => b > a).map(s => [s, p])).sort((a, b) => a[0][0] - b[0][0] || b[0][1] - a[0][1]), file = (to, name) => { if (to != c.file) c.uses.set(to, [...new Set([...(c.uses.get(to) ?? []), ...(name ? [name] : [])])]); };
    // every piece of text belongs to the innermost part
    const pieces = new Map([[top, []]]), stack = [[top, t.length]]; let at = 0; const take = e => { if (e > at) { pieces.get(stack[stack.length - 1][0]).push([at, e]); at = e; } }, up = () => { take(stack[stack.length - 1][1]); stack.pop(); }; for (const [[a, b], p] of spans) { while (stack.length > 1 && stack[stack.length - 1][1] <= a) up(); take(a); if (!pieces.has(p)) pieces.set(p, []); stack.push([p, b]); } while (stack.length) up();
    for (const [P, l] of pieces) {
      const cls = P.type ? [P] : P.cls ? [P.cls] : P.owner ? get(k, F.ns, P.owner, c.file) : [], text = l.map(([a, b]) => t.slice(a, b)).join('\n'), local = P.kind == 'method' || P.kind == 'function' || P == top || P.kind == 'value' ? vars(k == 'php' || k == 'go' ? text : plainType(text), k, P) : new Map(); if (P.kind == 'value' && P.cls) local.delete(P.name.split('.').pop());
      const add = (to, sure, pos) => { for (const x of to) { if (x == P || x.id == P.id) continue; const u = P.uses.get(x.id); if (!u || (sure && !u.sure)) P.uses.set(x.id, { sure, line: line(pos) }); if (sure) file(x.file, x.name); } };
      for (const [a, b] of l) {
        const s = P == top ? t.slice(a, b).replace(k == 'go' ? /^(?:import\s*(?:\([^)]*\)|[^\n]+)|package[^\n]+)/gm : /^[ \t]*(?:import|package|(?:global\s+)?using(?!\s*\()|use|namespace)\b[^;{]*(?:\{[^}]*\}\s*;|;)/gm, blank) : t.slice(a, b);
        for (const m of s.matchAll(CHAIN[k])) {
          const parts = [m[2], ...m[3].split(/\s*(?:[?!]?\.|\??->|::)\s*\$?/).slice(1)], head = parts[0], pos = a + m.index + (m[1]?.length ?? 0), z = m.index + m[0].length, rest = s.slice(z, z + 60), after = /\S/.exec(rest)?.[0] ?? '', call = after == '(' || (k != 'go' && /^\s*<[\w\s,.<>?[\]]*>\s*\(/.test(rest)), prev = s.slice(Math.max(0, m.index - 30), m.index).trimEnd(); let types = [], n = 1, clear = false;
          if (m[1]) { if (call) later.push([F, P, parts[parts.length - 1], pos]); continue; }
          if (/[{,(]$/.test(prev) && ((after == ':' && !/^\s*:[:=]/.test(rest)) || (k == 'cs' && after == '=' && !/^\s*=[=>]/.test(rest) && /[{,]$/.test(prev)))) continue;
          if (SELF[k].test(head)) { types = cls; clear = true; if (/^(base|super|parent)$/.test(head)) { if (!parts[1] && call && cls[0]) add(maker(cls[0].bases.flatMap(b => resolve(files.get(cls[0].file), cls[0], b))), true, pos); const x = parts[1] ? member(cls, field(k, parts, 1, call), true) : []; add(x, true, pos); types = typeOf(files.get(x[0]?.file), x[0], x[0]?.of); n = 2; } }
          else if (local.has(head)) { const x = local.get(head); types = typeOf(F, P, x); clear = x != null && !(x.endsWith('()') && !types.length); }
          else if (k == 'php' && head[0] == '$') types = [];
          else {
            let x = []; const fn = k == 'php' && call && parts.length == 1 && !/\bnew$/.test(prev);
            if (k == 'go' && F.names.has(head)) { clear = true; const d = F.names.get(head); if (d != null && parts[1]) x = get(k, d, parts[1], c.file); n = 2; }
            else { if (k != 'php' && k != 'go') for (let C = cls; C.length && !x.length; C = C[0].cls ? [C[0].cls] : []) x = member(C, head).filter(y => !y.maker); if (/\bnew$/.test(prev) || !x.length) { const y = resolve(F, P, k == 'php' ? head : head); x = y.length ? y : x; if (fn) x = x.filter(q => !q.type); } }
            if (!x.length && k != 'go' && k != 'php') { for (const q of F.fixed) { x = member(full(k, q, c.file).filter(y => y.type), head); if (x.length) break; } if (!x.length && parts.length > 2) for (let i = 2; i < parts.length && !x.length; i++) { x = full(k, parts.slice(0, i).join('.'), c.file).filter(y => y.type); if (x.length) n = i; } }
            if (P.maker && call && x[0] == P.cls && !/\bnew$/.test(prev)) continue; // the name of the constructor itself
            if (x.length) { const sure = !(fn && x.length > 1); add(x, sure, pos); clear = true; types = x[0].type ? x : typeOf(files.get(x[0].file), x[0], x[0].of); if (x[0].type && /\bnew$/.test(prev)) add(maker(x), true, pos); }
            else if (/^[A-Z]/.test(head) || k == 'php') clear = true; // a type from outside the project
          }
          if (k == 'java' && parts[n] == 'this') n++;
          for (; n < parts.length && types.length; n++) { const x = k == 'php' ? [member(types, field(k, parts, n, call)), member(types, parts[n])].find(y => y.length) ?? [] : member(types, parts[n]); if (!x.length) { if (types.some(T => T.bases.length)) clear = clear && k != 'cs'; break; } add(x, true, pos); types = x[0].type ? x : typeOf(files.get(x[0].file), x[0], x[0].of); if (!types.length) { n++; clear = clear && !!x[0].of; break; } }
          if (n < parts.length && call) { if (!clear) later.push([F, P, parts[parts.length - 1], pos]); else if (k == 'cs' && extra.has(parts[parts.length - 1])) add(extra.get(parts[parts.length - 1]).slice(0, 3), false, pos); }
        }
      }
    }
    if (k == 'java' || k == 'php') for (const [n, q] of F.names) for (const x of full(k, q, c.file)) file(x.file, n);
    if (k == 'php') for (const m of t.matchAll(/\b(?:require|include)(?:_once)?\b([^;]*)/g)) { const s = [...m[1].matchAll(/" *"/g)].pop(); if (!s) continue; const o = m.index + m[0].length - m[1].length + s.index + 1, want = c.text.slice(o, o + s[0].length - 2); for (const d of [path.posix.dirname(c.file), '.']) { const x = path.posix.join(d, want.replace(/^\/+/, '')); if (files.has(x)) { file(x); break; } } }
    for (const p of F.parts) { p.line = line(p.start); p.last = line(p.start + t.slice(p.start, p.end).trimEnd().length); } if (top.uses.size) c.parts = [...F.parts, top];
  }
  // An unknown thing has a method with this name: a guess, when this file or a file that it uses has such a method
  for (const [F, P, n, pos] of later) { const l = (byMethod.get(F.k + n) ?? []).filter(x => x.file == F.c.file || F.c.uses.has(x.file)); if (l.length > 3) continue; for (const x of l) if (x.id != P.id && !P.uses.has(x.id)) { const { lines } = texts.get(F); let a = 0, b = lines.length; while (b - a > 1) { const m = (a + b) >> 1; lines[m] <= pos ? a = m : b = m; } P.uses.set(x.id, { sure: false, line: a + 1 }); } }
  // A call to a method of an interface or a parent can end in the class that has its own version: a guess
  const own = (from, to) => { if (from.id != to.id && !from.uses.has(to.id)) from.uses.set(to.id, { sure: false, line: from.line }); };
  for (const F of files.values()) for (const p of F.parts) if (p.kind == 'method' && p.cls && !p.fixed && p.cls.bases.length) for (const x of member([p.cls], p.name.split('.').pop(), true)) if (x.kind == 'method' && !x.fixed) own(x, p);
  for (const F of goFiles) for (const T of F.parts) if (T.kind == 'interface') { const l = F.parts.filter(x => x.cls == T && x.kind == 'method'); if (!l.length) continue; const names = l.map(x => x.name.split('.').pop()), some = (byMethod.get('go' + names[0]) ?? []).filter(x => x.owner && names.every(n => reg.get('go:' + x.ns).has(`${x.owner}.${n}`))); if (some.length <= 10) for (const x of some) for (const i of l) for (const y of reg.get('go:' + x.ns).get(`${x.owner}.${i.name.split('.').pop()}`)) own(i, y); }
  for (const F of texts.keys()) for (const p of F.c.parts) { if (p.last) p.end = p.last; delete p.last; delete p.span; }
  return true;
}
