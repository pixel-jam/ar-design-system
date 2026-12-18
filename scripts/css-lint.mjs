#!/usr/bin/env node
// css lint: styling must use --ar- tokens only (AGENTS.md sections 2 and 7). Plain Node, no packages.
// Usage: node scripts/css-lint.mjs [--root <repo-dir>] [--tokens <tokens.css>] [--allow <allow-list.json>]
//
// Reads every .css, .astro and .tsx file under packages/components and apps/docs and prints ONE result:
//   pass         every file is clean
//   fail         at least one finding (each prints file:line, the offending text and a fix)
//   not-checked  packages/tokens/dist/tokens.css does not exist, so var(--ar-...) cannot be verified
// Exit code is 1 on fail, 0 otherwise (same convention as tokens-lint).
//
// What fails (comments are ignored; 0, 0px, 0rem, 0em, 0ms and 0s are allowed):
//   colour        hex, rgb(), rgba(), hsl(), hsla() and named colours
//                 (transparent and currentcolor are keywords, not colours, and are allowed)
//   size          any number with px, rem or em
//   size maths    a token multiplied or divided by a raw number, e.g. calc(var(--ar-spacing-1) * 25),
//                 because that writes a raw size one step removed (GAP-004). * -1 is allowed.
//   motion        raw durations (ms, s) and cubic-bezier()
//   token         var(--ar-...) whose name is not defined in packages/tokens/dist/tokens.css
//   layout        in packages/components only: padding, margin, gap, inset and offsets must use a
//                 semantic spacing token (--ar-space-*), not a tier 1 --ar-spacing-* primitive.
//                 apps/docs is exempt while GAP-009 leaves open whether the docs may use primitives.
//
// Allow-list: scripts/css-lint.allow.json (optional). One file, one written reason per entry:
//   { "allow": [ { "file": "apps/docs/src/styles/docs.css", "text": "…", "reason": "…" } ] }
// An entry hides findings in that file whose offending text equals `text`. An entry without a reason
// fails the run, and an entry that matches nothing is reported as drift.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const ROOT = resolve(arg('--root', join(dirname(fileURLToPath(import.meta.url)), '..')));
const TOKENS_CSS = resolve(arg('--tokens', join(ROOT, 'packages', 'tokens', 'dist', 'tokens.css')));
const ALLOW_FILE = resolve(arg('--allow', join(dirname(fileURLToPath(import.meta.url)), 'css-lint.allow.json')));
const SCAN_DIRS = ['packages/components', 'apps/docs'];
const EXTENSIONS = ['.css', '.astro', '.tsx'];
const SKIP_DIRS = new Set(['node_modules', 'dist', '.astro', '.git']);
const COMPONENT_DIR = 'packages/components';

// ---------- built tokens ----------
if (!existsSync(TOKENS_CSS)) {
  console.log('not-checked css lint');
  console.log(`            - ${relative(ROOT, TOKENS_CSS) || TOKENS_CSS} does not exist, so var(--ar-...) names cannot be verified.`);
  console.log('            - Run npm run tokens:build, then run this again.');
  process.exit(0);
}

const declared = new Map(); // --ar-name -> raw value text (light theme and primitives win; dark only adds)
for (const [, , body] of readFileSync(TOKENS_CSS, 'utf8').matchAll(/([^{}]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g))
  for (const [, name, value] of body.matchAll(/(--ar-[\w-]+)\s*:\s*([^;]+);/g))
    if (!declared.has(name)) declared.set(name, value.trim());

/** Follow var(--x) chains to the final raw value. */
const resolveToken = (name, seen = new Set()) => {
  const v = declared.get(name);
  if (v === undefined || seen.has(name)) return undefined;
  const alias = /^var\((--ar-[\w-]+)\)$/.exec(v);
  return alias ? resolveToken(alias[1], new Set(seen).add(name)) : v;
};
const dotted = (name) => name.slice('--ar-'.length);
const tokenLabel = (name) => `${dotted(name).replace(/-/g, '.')} is var(${name})`;

/** Normalise a hex colour to 6 digits, lower case. */
const fullHex = (h) => {
  const m = /^#([0-9a-f]{3,8})$/i.exec(h);
  if (!m) return null;
  const d = m[1].toLowerCase();
  return d.length <= 4 ? `#${[...d.slice(0, 3)].map((c) => c + c).join('')}` : `#${d.slice(0, 6)}`;
};

const byRaw = new Map(); // normalised raw value -> [--ar-names]
for (const name of declared.keys()) {
  const raw = resolveToken(name);
  if (raw === undefined) continue;
  const key = fullHex(raw) ?? raw.replace(/\s+/g, ' ');
  byRaw.set(key, [...(byRaw.get(key) ?? []), name]);
}
// Semantic roles first (they are what components may use), then primitives.
const isSemantic = (name) => declared.get(name)?.startsWith('var(');
const suggest = (key, prefixes) => {
  const hits = (byRaw.get(key) ?? []).filter((n) => !prefixes || prefixes.some((p) => dotted(n).startsWith(p)));
  return [...hits.filter(isSemantic), ...hits.filter((n) => !isSemantic(n))].slice(0, 4);
};

// ---------- reading files ----------
const walk = (dir) => !existsSync(dir) ? [] : readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (SKIP_DIRS.has(e.name) ? [] : walk(join(dir, e.name)))
    : EXTENSIONS.some((x) => e.name.endsWith(x)) ? [join(dir, e.name)] : []);

/** Replace comments with spaces, keeping every newline so line numbers stay right. */
const blank = (s) => s.replace(/[^\n]/g, ' ');
const stripComments = (text, file) => {
  let out = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (!file.endsWith('.css')) {
    out = out.replace(/<!--[\s\S]*?-->/g, blank);
    out = out.replace(/(^|[^:\w"'`])\/\/[^\n]*/g, (m, lead) => lead + blank(m.slice(lead.length)));
  }
  return out;
};

// ---------- rules ----------
const NAMED = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown '
  + 'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod '
  + 'darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen '
  + 'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue '
  + 'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew '
  + 'hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan '
  + 'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray '
  + 'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid '
  + 'mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream '
  + 'mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise '
  + 'palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown '
  + 'salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan '
  + 'teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));

const NUM = String.raw`(?:\d+\.?\d*|\.\d+)`;
const isZero = (n) => parseFloat(n) === 0;
const LAYOUT_PROP = /^(padding|margin|gap|row-gap|column-gap|inset|top|right|bottom|left)(-[a-z]+)*$/;
const HINT_COLOUR = 'Use a colour role, for example color.text.primary is var(--ar-color-text-primary). Roles are listed in packages/tokens/dist/tokens.css.';

const findings = []; // { file, line, text, fix }

function lintFile(abs) {
  const file = relative(ROOT, abs).split('\\').join('/');
  const raw = readFileSync(abs, 'utf8');
  const text = stripComments(raw, file);
  const inComponents = file.startsWith(`${COMPONENT_DIR}/`);
  const lineOf = (i) => text.slice(0, i).split('\n').length;
  const add = (index, found, fix) => findings.push({ file, line: lineOf(index), text: found, fix });
  const scan = (re, fn) => { for (const m of text.matchAll(re)) fn(m); };

  // colour: hex
  scan(/(?<![\w&])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])/g, (m) => {
    const hit = suggest(fullHex(m[0]));
    add(m.index, m[0], hit.length ? `Use a token: ${hit.map(tokenLabel).join(' or ')}.` : HINT_COLOUR);
  });
  // colour: functions
  scan(/\b(rgba?|hsla?)\(/g, (m) => add(m.index, `${m[1]}(`, HINT_COLOUR));
  // colour: names, only where a colour can sit (declaration values; style props in Astro/TSX)
  const colourDecl = /(?<![\w-])(color|background|background-color|border|border-[a-z]+|outline|outline-color|fill|stroke|box-shadow|text-shadow|backgroundColor|borderColor|outlineColor)\s*[:=]\s*[{]?\s*(['"`]?)([^;{}\n]*)/g;
  scan(colourDecl, (m) => {
    const valueStart = m.index + m[0].length - m[3].length;
    const value = m[3].replace(/var\([^)]*\)|url\([^)]*\)/g, (s) => ' '.repeat(s.length));
    for (const w of value.matchAll(/(?<![\w-])([a-zA-Z]+)(?![\w-])/g))
      if (NAMED.has(w[1].toLowerCase())) add(valueStart + w.index, w[1], HINT_COLOUR);
  });
  // size: px, rem, em (not zero)
  scan(new RegExp(String.raw`(?<![\w.#-])(-?${NUM})(px|rem|em)(?![\w-])`, 'g'), (m) => {
    if (isZero(m[1])) return;
    const key = `${m[1].replace(/^-/, '')}${m[2]}`;
    const prefixes = m[2] === 'rem' ? ['font-size'] : ['spacing', 'radius', 'border-width', 'size'];
    const hit = suggest(key, prefixes);
    add(m.index, m[0], hit.length
      ? `Use a token: ${hit.map(tokenLabel).join(' or ')}.${inComponents && hit.some((n) => dotted(n).startsWith('spacing')) ? ' Layout spacing must use a semantic spacing token (space.gap.*, space.inset.*).' : ''}`
      : `No token has the value ${m[0]}. Add one in tokens/primitives (and a semantic role if a component needs it), or ask the owner. Do not write the value here.`);
  });
  // size maths: a token multiplied or divided by a raw number
  scan(new RegExp(String.raw`var\((--ar-[\w-]+)\)\s*([*/])\s*(-?${NUM})|(-?${NUM})\s*\*\s*var\((--ar-[\w-]+)\)`, 'g'), (m) => {
    const name = m[1] ?? m[5];
    const n = parseFloat(m[3] ?? m[4]);
    if (n === -1) return;
    const base = /^(-?\d*\.?\d+)(px|rem)$/.exec(resolveToken(name) ?? '');
    let fix = 'Sizes must be tokens. Add a token for this size, or an entry in scripts/css-lint.allow.json with a reason.';
    if (base) {
      const product = m[2] === '/' ? parseFloat(base[1]) / n : parseFloat(base[1]) * n;
      const hit = suggest(`${product}${base[2]}`, ['spacing', 'radius', 'size']);
      fix = hit.length
        ? `Use a token: ${hit.map(tokenLabel).join(' or ')} (the same ${product}${base[2]}).`
        : `No token has ${product}${base[2]}. Add a token for it, or an entry in scripts/css-lint.allow.json with a reason.`;
    }
    add(m.index, m[0], `Raw number ${n} scales a token. ${fix}`);
  });
  // motion: durations and cubic-bezier
  scan(new RegExp(String.raw`(?<![\w.#-])(${NUM})(ms|s)(?![\w-])`, 'g'), (m) => {
    if (isZero(m[1])) return;
    const ms = m[2] === 's' ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
    const hit = suggest(`${ms}ms`, ['duration', 'motion']);
    add(m.index, m[0], hit.length ? `Use a token: ${hit.map(tokenLabel).join(' or ')}.`
      : `No token has ${m[0]}. Use a motion.duration role (feedback, transition, emphasis) or ask the owner for a new one.`);
  });
  scan(/cubic-bezier\(/g, (m) => add(m.index, 'cubic-bezier(', 'Use an easing role: motion.easing.standard is var(--ar-motion-easing-standard) (also enter, exit).'));
  // tokens that do not exist
  scan(/var\(\s*(--ar-[\w-]+)/g, (m) => {
    if (!declared.has(m[1])) add(m.index, m[1], `${m[1]} is not in ${relative(ROOT, TOKENS_CSS)}. Check the spelling, or run npm run tokens:build if the token was added recently.`);
  });
  // layout spacing in components must be semantic
  if (inComponents) {
    scan(/(?<![\w-])([a-z-]+)\s*:\s*([^;{}]*)/g, (m) => {
      if (!LAYOUT_PROP.test(m[1])) return;
      for (const v of m[2].matchAll(/var\(\s*(--ar-spacing-[\w-]+)/g)) {
        const hit = suggest(resolveToken(v[1]) ?? '', ['space-']).filter((n) => /^--ar-space-/.test(n));
        add(m.index + m[0].indexOf(v[0]), v[1], hit.length
          ? `Layout spacing must use a semantic spacing token. Use ${hit.map(tokenLabel).join(' or ')}.`
          : 'Layout spacing must use a semantic spacing token (space.gap.*, space.inset.*). No role has this value; ask the owner for one.');
      }
    });
  }
}

const files = SCAN_DIRS.flatMap((d) => walk(join(ROOT, d))).sort();
for (const f of files) lintFile(f);

// ---------- allow-list ----------
const problems = [];
let allowed = 0;
let kept = findings;
if (existsSync(ALLOW_FILE)) {
  let list = [];
  try { list = JSON.parse(readFileSync(ALLOW_FILE, 'utf8')).allow ?? []; }
  catch (e) { problems.push({ file: relative(ROOT, ALLOW_FILE), line: 1, text: 'invalid JSON', fix: e.message }); }
  const used = new Set();
  list.forEach((entry, i) => {
    if (!entry.file || !entry.text || typeof entry.reason !== 'string' || !entry.reason.trim())
      problems.push({ file: relative(ROOT, ALLOW_FILE), line: 1, text: `allow entry ${i + 1}`, fix: 'Every entry needs file, text and a written reason.' });
  });
  kept = findings.filter((f) => {
    const i = list.findIndex((e) => e.file === f.file && e.text === f.text && e.reason?.trim());
    if (i < 0) return true;
    used.add(i); allowed++; return false;
  });
  list.forEach((e, i) => { if (!used.has(i) && e.reason?.trim()) problems.push({ drift: true, file: e.file, line: 0, text: e.text, fix: 'This allow-list entry matches nothing. Remove it.' }); });
}

// ---------- output ----------
const failing = [...kept, ...problems.filter((p) => !p.drift)];
const status = failing.length ? 'fail' : 'pass';
console.log(`${status.padEnd(11)} css lint (${files.length} files${allowed ? `, ${allowed} allowed by scripts/css-lint.allow.json` : ''})`);
for (const f of failing) {
  console.log(`            - ${f.file}:${f.line}  ${f.text}`);
  console.log(`              ${f.fix}`);
}
for (const p of problems.filter((x) => x.drift)) console.log(`            - drift: ${p.file}  ${p.text}\n              ${p.fix}`);
process.exit(status === 'fail' ? 1 : 0);
