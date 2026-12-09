#!/usr/bin/env node
// tokens:build reads tokens/ar.resolver.json and writes --ar- CSS variables to packages/tokens/dist.
// Output (generated, git-ignored, never edit by hand):
//   primitives.css  tier 1, plus the brand layer, on :root
//   light.css       tier 2 light roles on :root and [data-theme="light"]
//   dark.css        tier 2 dark roles on [data-theme="dark"]
//   tokens.css      all of the above in one file
// Semantic values are emitted as var(--ar-...) references so the aliasing survives into CSS.
// Usage: node scripts/tokens-build.mjs [--root <tokens-dir>] [--out <dist-dir>]
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > -1 ? resolve(process.argv[i + 1]) : fallback; };
const TOKENS = arg('--root', join(here, '..', 'tokens'));
const OUT = arg('--out', join(here, '..', 'packages', 'tokens', 'dist'));
const PREFIX = '--ar-';

const fail = (msg) => { console.error(`fail        tokens:build: ${msg}`); process.exit(1); };
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { fail(`${file}: ${e.message}`); } };

// ---------- resolving ----------
const flatten = (node, path = [], out = new Map(), inherited) => {
  if (!node || typeof node !== 'object') return out;
  const type = node.$type ?? inherited;
  if ('$value' in node) out.set(path.join('.'), { $type: node.$type ?? inherited, $value: node.$value });
  else for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) flatten(v, [...path, k], out, type);
  return out;
};
const loadSources = (sources) => {
  const map = new Map();
  for (const s of sources) {
    if (!s.$ref || s.$ref.startsWith('#')) fail('only file $ref sources are supported');
    for (const [p, t] of flatten(readJson(join(TOKENS, s.$ref)))) map.set(p, t); // later sources win
  }
  return map;
};

const resolver = readJson(join(TOKENS, 'ar.resolver.json'));
if (resolver.version !== '2025.10') fail(`resolver version is ${resolver.version}, expected 2025.10`);

// Walk resolutionOrder: sets and the default context of each modifier go into the base layer,
// except the theme modifier, which is built once per context.
const base = new Map();
let themeModifier = null;
for (const step of resolver.resolutionOrder) {
  const m = /^#\/(sets|modifiers)\/(.+)$/.exec(step.$ref ?? '');
  if (!m) fail(`unsupported resolutionOrder entry ${JSON.stringify(step)}`);
  const [, kind, name] = m;
  if (kind === 'sets') {
    const set = resolver.sets?.[name]; if (!set) fail(`set ${name} is not defined`);
    for (const [p, t] of loadSources(set.sources)) base.set(p, t);
  } else if (name === 'theme') {
    themeModifier = resolver.modifiers.theme;
  } else {
    const mod = resolver.modifiers?.[name]; if (!mod) fail(`modifier ${name} is not defined`);
    const ctx = mod.contexts?.[mod.default]; if (!ctx) fail(`modifier ${name} has no default context`);
    for (const [p, t] of loadSources(ctx)) base.set(p, t);
  }
}
if (!themeModifier) fail('resolver has no theme modifier in resolutionOrder');
const themes = Object.fromEntries(Object.entries(themeModifier.contexts).map(([n, src]) => [n, loadSources(src)]));
for (const need of ['light', 'dark']) if (!themes[need]) fail(`theme context ${need} is missing`);

// ---------- serialising ----------
const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const varName = (path) => `${PREFIX}${path.split('.').map(kebab).join('-')}`;
const isAlias = (v) => typeof v === 'string' && /^\{[^{}]+\}$/.test(v);
const hex = (c) => c.hex ?? `#${c.components.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
const family = (names) => names.map((n) => (/^[a-z-]+$/i.test(n) && !/\s/.test(n) ? n : `"${n}"`)).join(', ');

const serialise = (path, token, known) => {
  const v = token.$value;
  if (isAlias(v)) {
    const target = v.slice(1, -1);
    if (!known.has(target)) fail(`${path} aliases ${target}, which does not exist`);
    return `var(${varName(target)})`;
  }
  switch (token.$type) {
    case 'color': return hex(v);
    case 'dimension': return `${v.value}${v.unit}`;
    case 'duration': return `${v.value}${v.unit}`;
    case 'fontFamily': return family(Array.isArray(v) ? v : [v]);
    case 'fontWeight': case 'number': return String(v);
    default: fail(`${path} has unsupported type ${token.$type}`);
  }
};

const block = (selector, map, known) => {
  const lines = [];
  for (const [p, t] of map) lines.push(`  ${varName(p)}: ${serialise(p, t, known)};`);
  return `${selector} {\n${lines.join('\n')}\n}\n`;
};

// every variable name must be unique across the whole system
const all = new Map(base);
for (const [theme, map] of Object.entries(themes)) for (const [p, t] of map) {
  if (base.has(p)) fail(`${p} in theme ${theme} collides with a base token`);
  all.set(p, t);
}
const names = new Map();
for (const p of all.keys()) {
  const n = varName(p);
  if (names.has(n) && names.get(n) !== p) fail(`${p} and ${names.get(n)} both become ${n}`);
  names.set(n, p);
}

const HEADER = '/* Generated by scripts/tokens-build.mjs from tokens/. Do not edit. */\n';
const files = {
  'primitives.css': block(':root', base, all),
  'light.css': block(':root,\n[data-theme="light"]', themes.light, all),
  'dark.css': block('[data-theme="dark"]', themes.dark, all),
};
files['tokens.css'] = files['primitives.css'] + '\n' + files['light.css'] + '\n' + files['dark.css'];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const [name, css] of Object.entries(files)) writeFileSync(join(OUT, name), HEADER + css);
console.log(`pass        tokens:build wrote ${Object.keys(files).length} files, ${all.size} variables, to ${OUT.replace(process.cwd() + '/', '')}`);
