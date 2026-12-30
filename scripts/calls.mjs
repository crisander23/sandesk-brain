// Finds which function uses which. It works on the files that scan.mjs has read, and only runs when somebody asks about a function.
// A "part" is a function, class, method or value at the top of a file. Functions inside a function belong to the outer one.

import { SLOW, load, save } from './cache.mjs';

// ---------- Hide text and comments, and keep every position the same ----------
const hider = t => { const o = t.split(''); return [o, (a, b) => { for (let i = a; i < b; i++) if (o[i] != '\n') o[i] = ' '; }]; };
const at = (re, t, i) => { re.lastIndex = i; return re.exec(t); };
const WORD = /[A-Za-z_$][\w$]*/y, SPACE = /\s*/y, QUOTE = { "'": /'(?:\\[\s\S]|[^'\\\n])*'/y, '"': /"(?:\\[\s\S]|[^"\\\n])*"/y }, REGEX = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y;
const BEFORE_REGEX = /^(return|typeof|case|in|of|delete|void|throw|else|do|await|yield)$/;
function maskJs(t) {
  const [o, hide] = hider(t), n = t.length, deep = []; let i = 0, prev = '', word = '';
  const text = s => { let k = s; for (; k < n; k++) { if (t[k] == '\\') k++; else if (t[k] == '`') { hide(s, k); prev = '`'; return k + 1; } else if (t[k] == '$' && t[k + 1] == '{') { hide(s, k + 1); deep.push(0); prev = '{'; return k + 2; } } hide(s, n); return n; };
  while (i < n) {
    const c = t[i]; if (/\s/.test(c)) { i++; continue; }
    if (c == '/' && t[i + 1] == '/') { let e = t.indexOf('\n', i); if (e < 0) e = n; hide(i, e); i = e; continue; }
    if (c == '/' && t[i + 1] == '*') { let e = t.indexOf('*/', i + 2); e = e < 0 ? n : e + 2; hide(i, e); i = e; continue; }
    if (c == '`') { i = text(i + 1); word = ''; continue; }
    const q = QUOTE[c] ? at(QUOTE[c], t, i) : c == '/' && (prev == '' || '(,=:[!&|?{;+-*%~^'.includes(prev) || (prev == '>' && t.slice(0, i).trimEnd().endsWith('=>')) || BEFORE_REGEX.test(word)) ? at(REGEX, t, i) : null;
    if (q) { const e = i + q[0].length; hide(i, e); o[i] = o[e - 1] = "'"; i = e; prev = "'"; word = ''; continue; }
    const w = at(WORD, t, i); if (w) { i += w[0].length; prev = 'a'; word = w[0]; continue; }
    if (deep.length) { if (c == '{') deep[deep.length - 1]++; else if (c == '}' && !deep[deep.length - 1]--) { deep.pop(); i = text(i + 1); word = ''; continue; } }
    prev = c; word = ''; i++;
  }
  return o.join('');
}
function maskPy(t) {
  const [o, hide] = hider(t); for (const m of t.matchAll(/([A-Za-z]{0,2})("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*')|#[^\n]*/g)) {
    const a = m.index, b = a + m[0].length; hide(a, b); if (!m[2]) continue; o[a] = o[b - 1] = "'";
    if (/f/i.test(m[1])) for (const x of m[0].matchAll(/\{([^{}'"]+)\}/g)) for (let i = 0; i < x[0].length; i++) o[a + x.index + i] = x[0][i]; // the code inside f"{...}"
  }
  return o.join('');
}
// Vue and Svelte: the script is read as code. From the page itself, only the pieces that hold code are kept.
function maskPage(t) {
  const [o, hide] = hider(t), [p, hideP] = hider(t); let from = 0; hideP(0, t.length); for (const m of t.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) { const a = m.index + m[0].indexOf('>') + 1; hide(from, a); from = a + m[1].length; } hide(from, t.length);
  for (const m of t.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, x => ' '.repeat(x.length)).matchAll(/\{[^{}]*\}|<([A-Z][\w$]*)|(?:[@:#]|v-)[\w.:-]*="([^"]*)"/g)) { const s = m[1] ?? m[2] ?? m[0], a = m.index + m[0].lastIndexOf(s); for (let i = 0; i < s.length; i++) p[a + i] = s[i]; }
  return [maskJs(o.join('')), maskJs(p.join(''))];
}

// ---------- The parts of a file ----------
function end(t, i, body) { // where the statement that starts at i ends; with a body, that is after its closing brace
  let d = 0, last = '', two = ''; for (; i < t.length; i++) {
    const c = t[i]; if (c == '(' || c == '[' || c == '{') d++;
    else if (c == ')' || c == ']' || c == '}') { if (--d < 0) return i; if (!d && body && c == '}' && !/^[ \t]*[{>[|&]/.test(t.slice(i + 1, i + 40))) return i + 1; }
    else if (!d && c == ';') return i + 1;
    else if (!d && !body && c == '\n' && last) { const next = t[i + at(SPACE, t, i)[0].length] ?? ''; if (two != '=>' && !'=,.+-*/&|?:<^%~!'.includes(last) && !(next && '.,?:+-*/&|=>^%([`'.includes(next))) return i; }
    if (!/\s/.test(c)) { two = last + c; last = c; }
  }
  return i;
}
const DECL = /(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(function\b\s*\*?|class\b|interface\b|(?:const\s+)?enum\b|type\b(?=\s+[\w$]+\s*[=<])|const\b|let\b|var\b)\s*(?!extends\b)([A-Za-z_$][\w$]*)?/y;
const SET = /(?:module\.)?exports\.([\w$]+)\s*=(?!=)|([\w$]+)\.prototype\.([\w$]+)\s*=(?!=)|export\s+default\b/y, LOADS = /\s*(?::[^=;]*)?=\s*(?:await\s+)?(?:require|import)\s*\(/y;
const MEMBER = /(?:(?:public|private|protected|static|async|override|readonly|get|set|abstract|declare|accessor)\s+(?=[\w$#*[]))*\*?\s*(#?[\w$]+|\[[^\]\n]*\])\s*[?!]?\s*(?:<[^(){}]*>\s*)?(\()?/y;
function partsJs(t) {
  const out = []; let i = 0;
  while ((i += at(SPACE, t, i)[0].length) < t.length) {
    const m = at(DECL, t, i), s = m ? null : at(SET, t, i); let e;
    if (m && !/^(const|let|var)$/.test(m[1])) {
      const kind = /^(function|class)/.exec(m[1])?.[1] ?? 'type'; e = end(t, i, m[1] != 'type'); const p = { name: m[2] ?? 'default', kind, start: i, end: e, cut: [[i + m[0].length, e]] }; out.push(p); if (kind == 'class') members(t, p, out);
    } else if (m) {
      e = end(t, i, false); if (m[2] && !at(LOADS, t, i + m[0].length)) {
        const l = [[i, m[2], i + m[0].length]]; let d = 0; for (let k = i + m[0].length; k < e; k++) { const c = t[k]; if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; else if (!d && c == ',') { const x = /^,\s*([A-Za-z_$][\w$]*)\s*(?::[^=,;]*)?=(?![=>])/.exec(t.slice(k, k + 200)); if (x) l.push([k + 1, x[1], k + 1 + x[0].indexOf(x[1]) + x[1].length - 1]); } }
        l.forEach(([a, name, b], j) => { const z = l[j + 1]?.[0] ?? e; if (at(LOADS, t, b)) return; out.push({ name, kind: /^\s*(?::[^=]*)?=\s*(?:async\b\s*)?(?:function\b|\([^()]*\)\s*(?::[^=;{}()]*)?=>|[\w$]+\s*=>|\((?=[\s\S]{0,400}?=>))/.test(t.slice(b, b + 500)) ? 'function' : 'value', start: a, end: z, cut: [[b, z]] }); });
      }
    } else if (s) { e = end(t, i, false); if (!/^\s*[\w$]+\s*;?\s*$/.test(t.slice(i + s[0].length, e)) && !(!s[1] && !s[2] && /^\s*\{[^{}()]*\}\s*;?\s*$/.test(t.slice(i + s[0].length, e)))) out.push({ name: s[1] ?? (s[2] ? `${s[2]}.${s[3]}` : 'default'), kind: s[2] ? 'method' : 'function', start: i, end: e, cut: [[i + s[0].length, e]] }); }
    else e = end(t, i, false);
    i = Math.max(e, i + 1);
  }
  return out;
}
function members(t, p, out) {
  let open = -1, d = 0; for (let k = p.start; k < p.end; k++) { const c = t[k]; if ('([{'.includes(c)) { if (!d++ && c == '{') open = k; } else if (')]}'.includes(c)) d--; } if (open < 0) return;
  const cut = [[p.cut[0][0], open]], stop = p.end - 1; let i = open + 1;
  while ((i += at(SPACE, t, i)[0].length) < stop) {
    if (t[i] == '@') { let k = i + 1; while (/[\w$.]/.test(t[k])) k++; if (t[k] == '(') { let q = 0; do { if (t[k] == '(') q++; else if (t[k] == ')') q--; k++; } while (q && k < stop); } cut.push([i, k]); i = k; continue; }
    const m = at(MEMBER, t, i); if (!m) { const e = Math.max(end(t, i, false), i + 1); cut.push([i, e]); i = e; continue; }
    const e = Math.min(stop, Math.max(end(t, i, !!m[2]), i + 1)); out.push({ name: `${p.name}.${m[1]}`, cls: p.name, kind: 'method', start: i, end: e, cut: [[m[1][0] == '[' ? i + m[0].indexOf(m[1]) : i + m[0].length - (m[2] ? 1 : 0), e]] }); i = e;
  }
  p.cut = cut;
}
function partsPy(t) {
  const out = [], rows = []; let pos = 0, d = 0; for (const s of t.split('\n')) { if (!d && s.trim()) rows.push([pos, s, s.length - s.trimStart().length]); for (const c of s) if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d = Math.max(0, d - 1); pos += s.length + 1; }
  const block = (from, to, ind, cls) => { let deco = -1; const rest = []; for (let i = from; i < to; i++) {
    const [a, s, n] = rows[i]; let j = i + 1; while (j < to && rows[j][2] > ind) j++; const e = j < rows.length ? rows[j][0] : t.length; if (n != ind) continue;
    if (s.trimStart()[0] == '@') { if (deco < 0) deco = a; continue; }
    const m = /^\s*(?:async\s+)?(def|class)\s+(\w+)/.exec(s), v = !cls && /^(\w+)\s*(?::[^=]+)?=(?!=)/.exec(s), start = deco < 0 ? a : deco, cut = deco < 0 ? [] : [[deco, a]]; deco = -1;
    if (m) { const p = { name: cls ? `${cls}.${m[2]}` : m[2], cls, kind: cls ? 'method' : m[1] == 'def' ? 'function' : 'class', start, end: e, cut: [...cut, [a + m[0].length, e]] }; out.push(p); if (m[1] == 'class' && !cls && j > i + 1) p.cut = [...cut, [a + m[0].length, a + s.length], ...block(i + 1, j, rows[i + 1][2], p.name)]; }
    else if (v) out.push({ name: v[1], kind: 'value', start, end: e, cut: [...cut, [a + v[1].length, e]] }); else rest.push([start, e]);
  } return rest; };
  block(0, rows.length, 0); return out;
}

// ---------- Names that a part makes for itself. They are not the shared ones ----------
function ownJs(s) {
  const own = new Set(), words = x => { for (const w of x.replace(/=(?!>)[^,}\]]*/g, '').replace(/([\w$?]\s*):\s*(?![\s\w$]*[,}])[^,={}]+/g, '$1').match(/[A-Za-z_$][\w$]*/g) ?? []) own.add(w); }, args = x => words(x.includes('{') ? x : x.replace(/:[^,=]*/g, ''));
  for (const m of s.matchAll(/\b(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/g)) own.add(m[1]);
  for (const m of s.matchAll(/\b(?:const|let|var)\s([^;]*)/g)) { let d = 0, k = 0; for (const c of m[1]) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) { if (--d < 0) break; } else if (!d && c == ',') { const x = /^,\s*([A-Za-z_$][\w$]*)\s*(?:=(?![=>])|,|$)/.exec(m[1].slice(k, k + 120)); if (x) own.add(x[1]); } else if (!d && c == '\n' && !/[,=({[+&|?:]\s*$/.test(m[1].slice(0, k)) && !/^\s*[,.=+&|?:)]/.test(m[1].slice(k))) break; k++; } }
  for (const m of s.matchAll(/\b(?:const|let|var)\s+([[{][^=;]*[\]}])\s*(?::[^=]*)?(?:=|of\b|in\b)/g)) words(m[1]);
  for (const m of s.matchAll(/\bfunction\b[^(]*\(([^()]*)\)|\(([^()]*)\)\s*(?::[^=;{}()]*)?=>|([A-Za-z_$][\w$]*)\s*=>|\bcatch\s*\(([^()]*)\)|^\s*\(([^()]*)\)|(?<!\b(?:if|for|while|switch|with)\s*)\(([^()]*)\)\s*(?::[^{;()=]*)?\{/g)) args(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6]);
  return own;
}
function ownPy(s, top) {
  const own = new Set(); if (top) return own; const args = x => { for (const a of x.split(',')) { const m = /^[\s*]*(\w+)/.exec(a); if (m) own.add(m[1]); } };
  for (const m of s.matchAll(/^\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)|\bdef\s+\w+\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)|\blambda\s+([^:]*):|\bfor\s+([\w\s,()]+?)\s+in\b|^[ \t]*(\w+(?:\s*,\s*\w+)*)\s*(?::[^=\n]+)?=(?!=)|\bas\s+(\w+)|\b(?:def|class)\s+(\w+)/gm)) { if (m[1] != null && m.index) continue; args((m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6] ?? m[7]).replace(/^\(|\)$/g, '')); }
  for (const m of s.matchAll(/\b(?:global|nonlocal)\s+([\w, ]+)/g)) for (const w of m[1].split(',')) own.delete(w.trim());
  return own;
}

// ---------- Who uses what ----------
const NO_USE = [/(?<![^\s;])import\b[^;'"()]*?['"] *['"]/g, /\bexport\s*(?:type\s*)?(?:\{[^}]*\}|\*[^;'"]*)(?:\s*from\s*' *')?/g, /\b(?:const|let|var)\s+(?:\{[^}]*\}|[\w$]+)\s*=\s*(?:await\s+)?(?:require|import)\s*\([^()]*\)/g, /\b(?:module\.)?exports\s*=\s*(?:\{[^{}()]*\}|[\w$]+\s*(?=[;\n]|$))/g, /\bexport\s+default\s+[\w$]+\s*(?=[;\n]|$)/g, /\bexports\.[\w$]+\s*=\s*[\w$]+\s*(?=[;\n]|$)/g], NO_USE_PY = [/^[ \t]*(?:from[ \t]+[.\w]+[ \t]+import[ \t]+(?:\([^)]*\)|[^\n]*)|import[ \t]+[^\n]*)/gm];
const CHAIN = /(\.\.\.|\??\.\s*)?(#?[A-Za-z_$][\w$]*)((?:\s*\??\.\s*#?[A-Za-z_$][\w$]*)*)/g, blank = x => x.replace(/[^\n]/g, ' ');
// What other files can see of a file
const face = (c, F) => JSON.stringify([c.binds, c.pass, c.open, c.stars, c.guess, [...F.out], [...F.top.values()].map(p => [p.name, p.kind, p.cls, p.bases])]);
export function calls(code) {
  const began = performance.now(), old = code.memory && load(code.memory.name, code.memory.key), other = old && [...code.values()].filter(c => !c.parts && old.hash.get(c.file) != c.hash);
  if (old && other.length <= 200) { const r = run(code, old, new Set(other.map(c => c.file))); if (r) { if (other.length) keep(code, r.files); return r.all; } }
  const r = run(code); if (code.memory && performance.now() - began > SLOW) keep(code, r.files); return r.all;
}
const keep = (code, files) => save(code.memory.name, { key: code.memory.key, hash: new Map([...files.keys()].map(f => [f, code.get(f).hash])), files: new Map([...files].map(([f, F]) => [f, { py: F.py, top: F.top, out: F.out, start: F.start, seen: F.seen }])) });
// With old, only the files in other are read. Nothing comes back when their outside changed: then all must be read
function run(code, old, other) {
  const files = new Map(), methods = new Map(), owner = new Map(), all = new Map();
  for (const c of code.values()) {
    if (c.parts) { for (const p of c.parts) all.set(p.id, p); continue; } // Java, C#, Go and PHP: langs.mjs has done the work
    if (old && !other.has(c.file)) { const F = old.files.get(c.file); files.set(c.file, { ...F, c, binds: new Map(c.binds.map(b => [b.as, b])) }); for (const n of F.top.values()) { all.set(n.id, n); if (n.kind == 'method') { const k = n.name.split('.').pop(); methods.set(k, [...(methods.get(k) ?? []), n]); } } if (c.guess) for (const n of F.top.keys()) if (n.length > 2 && !n.includes('.')) owner.set(n, owner.has(n) ? null : c.file); continue; }
    const py = c.file.endsWith('.py'), page = /\.(vue|svelte)$/i.test(c.file), [t, more] = page ? maskPage(c.text) : [py ? maskPy(c.text) : maskJs(c.text), ''], top = new Map(), out = new Map(), lines = [0]; for (let i = c.text.indexOf('\n'); i >= 0; i = c.text.indexOf('\n', i + 1)) lines.push(i + 1);
    const line = p => { let a = 0, b = lines.length; while (b - a > 1) { const m = (a + b) >> 1; lines[m] <= p ? a = m : b = m; } return a + 1; }, last = p => line(p.start + t.slice(p.start, p.end).trimEnd().length);
    for (const p of py ? partsPy(t) : partsJs(t)) { const old = top.get(p.name); if (old) { old.cut.push(...p.cut); old.span.push([p.start, p.end]); old.end = Math.max(old.end, last(p)); continue; } const n = { id: c.file + '#' + p.name, file: c.file, name: p.name, kind: p.kind, cls: p.cls, bases: p.kind != 'class' ? [] : (py ? /^\s*\(([^)]*)\)/ : /^[^{]*?\bextends\s+([\w$.]+)/).exec(t.slice(...p.cut[p.cut.length > 1 && py && t[p.cut[0][0]] == '@' ? 1 : 0]))?.[1].split(',').map(x => x.trim()).filter(x => /^[\w$.]+$/.test(x)) ?? [], line: line(p.start), end: last(p), cut: p.cut, span: [[p.start, p.end]], uses: new Map() }; top.set(p.name, n); all.set(n.id, n); if (p.kind == 'method') { const k = p.name.split('.').pop(); methods.set(k, [...(methods.get(k) ?? []), n]); } }
    if (!py) { // names that go out under another name
      for (const m of t.matchAll(/\bexport\s*(?:type\s*)?\{([^}]*)\}(?!\s*from)/g)) for (const s of m[1].split(',')) { const [a, b] = s.trim().replace(/^type\s+/, '').split(/\s+as\s+/); if (a) out.set(b ?? a, a); }
      for (const m of t.matchAll(/\bexport\s+default\s+(?:async\s+)?(?:function\b\s*\*?|class\b)?\s*([\w$]+)|\bmodule\.exports\s*=\s*([\w$]+)\s*(?:[;\n]|$)/g)) if (top.has(m[1] ?? m[2]) || c.binds.some(b => b.as == (m[1] ?? m[2]))) out.set('default', m[1] ?? m[2]);
      for (const m of t.matchAll(/\bmodule\.exports\s*=\s*\{([^{}()]*)\}/g)) for (const s of m[1].split(',')) { const x = /^\s*([\w$]+)\s*(?::\s*([\w$]+))?\s*$/.exec(s); if (x) out.set(x[1], x[2] ?? x[1]); }
      for (const m of t.matchAll(/\bexports\.([\w$]+)\s*=\s*([\w$]+)\s*(?:[;\n]|$)/g)) out.set(m[1], m[2]);
    }
    if (c.guess) for (const n of top.keys()) if (n.length > 2 && !n.includes('.')) owner.set(n, owner.has(n) ? null : c.file);
    const seen = face(c, { out, top }); if (old && old.files.get(c.file).seen != seen) return;
    files.set(c.file, { c, py, seen, t: (py ? NO_USE_PY : NO_USE).reduce((s, r) => s.replace(r, blank), t), more, top, out, line, binds: new Map(c.binds.map(b => [b.as, b])) });
  }
  // A name inside a file, and a name that comes out of a file. Both can lead on to other files.
  const inside = (f, n, seen) => { const F = files.get(f), b = F?.binds.get(n); if (!F) return; return F.top.get(n) ?? (b ? (b.kind == 'all' ? undefined : outOf(b.file, b.kind == 'load' ? 'default' : b.name, seen)) : F.c.open.map(o => outOf(o, n, seen)).find(Boolean)); };
  const outOf = (f, n, seen = new Set()) => { const k = f + '#' + n, F = files.get(f); if (!F || seen.has(k)) return; seen.add(k); const via = F.c.pass.find(p => p.as == n), a = F.out.get(n); return (a && inside(f, a, seen)) ?? F.top.get(n) ?? (via && outOf(via.file, via.name, seen)) ?? (F.py ? inside(f, n, seen) : undefined) ?? (n == 'default' ? undefined : F.c.stars.map(s => outOf(s, n, seen)).find(Boolean)); };

  // A method of a class, or of the class that it comes from. With up, only the second
  const member = (cls, name, up, deep = 0) => { if (!cls || cls.kind != 'class' || deep > 20) return; const F = files.get(cls.file), own = !up && F.top.get(`${cls.name}.${name}`); if (own) return own; for (const b of cls.bases) { const i = b.lastIndexOf('.'), from = i > 0 && F.binds.get(b.slice(0, i)), base = i < 0 ? inside(cls.file, b) : from && outOf(from.file, b.slice(i + 1)), x = base != cls && member(base, name, false, deep + 1); if (x) return x; } };

  for (const [file, F] of files) {
    if (F.t == null) { if (F.start) all.set(F.start.id, F.start); continue; }
    const near = new Set([file, ...F.c.uses.keys()]), start = { id: file + '#', file, name: '', kind: 'file', line: 1, end: F.c.lines, uses: new Map() }; const o = F.t.split('');
    for (const p of F.top.values()) for (const [a, b] of p.span) for (let i = a; i < b; i++) if (o[i] != '\n') o[i] = ' ';
    const look = (P, s, base, own) => {
      const add = (to, sure, pos) => { if (!to || to.id == P.id) return; const u = P.uses.get(to.id); if (!u || (sure && !u.sure)) P.uses.set(to.id, { sure, line: F.line(base + pos) }); };
      for (const m of s.matchAll(CHAIN)) {
        const dot = m[1] && m[1] != '...', parts = [m[2], ...(m[3] ? m[3].split('.').map(x => x.replace(/[\s?]/g, '')).filter(Boolean) : [])], pos = m.index + (m[1]?.length ?? 0), stop = m.index + m[0].length, after = s[stop + at(SPACE, s, stop)[0].length] ?? '', head = parts[0]; let known = false;
        if (!dot) {
          if (P.cls && /^(this|self|cls|super)$/.test(head)) { const key = parts[1] ?? /^\s*(?:\?\.)?(\[[^\]\n]*\])/.exec(s.slice(stop, stop + 80))?.[1] ?? (F.py && head == 'super' && /^\s*\(\)\s*\.\s*(\w+)/.exec(s.slice(stop, stop + 80))?.[1]), to = key && key != 'constructor' && member(F.top.get(P.cls), key, head == 'super'); if (to) { add(to, true, pos); if (parts[1]) continue; } }
          else if (!own.has(head)) {
            let b = F.binds.get(head), n = 1; if (F.py) for (let k = parts.length - 1; k > 1; k--) { const x = F.binds.get(parts.slice(0, k).join('.')); if (x) { b = x; n = k; break; } }
            const plain = !b && !F.top.has(head) && F.c.guess && owner.get(head), before = s.slice(Math.max(0, pos - 60), pos).trimEnd().slice(-1); let to, sure = true;
            if (b?.kind == 'all' || b?.kind == 'load') { to = parts[n] && outOf(b.file, parts[n]); if (to) n++; else if (b.kind == 'load') to = outOf(b.file, 'default'); }
            else if (b) { to = outOf(b.file, b.name); if (!to && b.name == 'default' && parts[1]) { to = outOf(b.file, parts[1]); sure = false; n++; } }
            else if (plain) { to = files.get(plain).top.get(head); sure = false; } else to = inside(file, head);
            // "name:" in an object, "name=" in a Python call and "name() {" in an object only look like the shared name
            const key = parts.length == 1 && (F.py ? after == '=' && /[(,]/.test(before) && s[stop + at(SPACE, s, stop)[0].length + 1] != '=' : /[{,]/.test(before) && (after == ':' || (after == '(' && /^\s*\([^()]*\)\s*\{/.test(s.slice(stop, stop + 200)))));
            if (to && !key) { add(to, sure, pos); known = to.kind == 'function'; if (to.kind == 'class' && parts[n]) { const x = member(to, parts[n]); if (x) { add(x, sure, pos); known = true; } } }
          }
        }
        // An unknown thing has a method with this name: a guess, when this file or a file that it uses has such a method
        if (!known && after == '(' && (dot || parts.length > 1)) { const l = (methods.get(parts[parts.length - 1]) ?? []).filter(x => near.has(x.file)); if (l.length && l.length < 4) for (const x of l) add(x, false, pos); }
      }
    };
    for (const p of F.top.values()) { const own = new Set(p.cut.flatMap(([a, b]) => [...(F.py ? ownPy(F.t.slice(a, b), p.kind == 'value' || p.kind == 'class') : ownJs(F.t.slice(a, b)))])); for (const [a, b] of p.cut) look(p, F.t.slice(a, b), a, own); }
    look(start, o.join(''), 0, new Set()); if (F.more) look(start, F.more, 0, new Set()); if (start.uses.size) all.set(start.id, F.start = start); for (const p of F.top.values()) { delete p.cut; delete p.span; }
  }
  return { all, files };
}
