#!/usr/bin/env node
// tokens:lint enforces the AGENTS.md token rules. No dependencies.
// Usage: node scripts/tokens-lint.mjs [--root <tokens-dir>]
//
// Every rule reports exactly one of: pass, fail, drift, gap, not-checked.
// Exit code is 1 if any rule is fail, drift or gap; not-checked does not fail the run.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootArg = process.argv.indexOf('--root');
const TOKENS = resolve(rootArg > -1 ? process.argv[rootArg + 1]
  : join(dirname(fileURLToPath(import.meta.url)), '..', 'tokens'));

const results = []; // { rule, status, details[] }
const report = (rule, status, details = []) => results.push({ rule, status, details });

// ---------- loading ----------
const jsonFiles = (dir) => !existsSync(dir) ? [] : readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? jsonFiles(join(dir, e.name))
    : e.name.endsWith('.json') ? [join(dir, e.name)] : []);
const rel = (f) => f.slice(TOKENS.length + 1);

const parseErrors = [];
const load = (file) => {
  try { return JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { parseErrors.push(`${rel(file)}: ${e.message}`); return null; }
};

// Flatten a DTCG tree into Map<path, token>. A token is an object with $value.
const flatten = (node, path = [], out = new Map()) => {
  if (node && typeof node === 'object') {
    if ('$value' in node) out.set(path.join('.'), node);
    else for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) flatten(v, [...path, k], out);
  }
  return out;
};
const loadTier = (dir) => {
  const tokens = new Map();
  for (const f of jsonFiles(join(TOKENS, dir))) {
    const tree = load(f);
    if (tree) for (const [p, t] of flatten(tree)) tokens.set(p, { ...t, file: rel(f) });
  }
  return tokens;
};
const loadFile = (name) => {
  const f = join(TOKENS, 'semantic', name);
  if (!existsSync(f)) return null;
  const tree = load(f);
  const map = new Map();
  if (tree) for (const [p, t] of flatten(tree)) map.set(p, { ...t, file: rel(f) });
  return map;
};

const primitives = loadTier('primitives');
const semanticLight = loadFile('light.json');
const semanticDark = loadFile('dark.json');
const themes = { light: semanticLight, dark: semanticDark };
const semanticAll = loadTier('semantic');
const componentFiles = jsonFiles(join(TOKENS, 'components'));
const components = loadTier('components');

const isAlias = (v) => typeof v === 'string' && /^\{[^{}]+\}$/.test(v);
const aliasPath = (v) => v.slice(1, -1);

// ---------- rules ----------
// 1. every token file parses
report('files-parse', parseErrors.length ? 'fail' : 'pass', parseErrors);

// 2. no raw values outside tier 1 (semantic and component values must be aliases)
{
  const bad = [];
  for (const [tier, map] of [['semantic', semanticAll], ['component', components]])
    for (const [p, t] of map) if (!isAlias(t.$value)) bad.push(`${t.file}: ${p} (${tier}) has a raw value`);
  report('no-raw-values', bad.length ? 'fail' : 'pass', bad);
}

// 3. semantic tokens alias only primitives (target must exist and be tier 1)
{
  const fail = [], gap = [];
  for (const [p, t] of semanticAll) {
    if (!isAlias(t.$value)) continue; // reported by no-raw-values
    const target = aliasPath(t.$value);
    if (primitives.has(target)) continue;
    if (semanticAll.has(target) || components.has(target)) fail.push(`${t.file}: ${p} aliases ${target}, which is not a primitive`);
    else gap.push(`${t.file}: ${p} aliases ${target}, which does not exist`);
  }
  report('semantic-aliases-primitives', fail.length ? 'fail' : 'pass', fail);
  // 4. every alias points to a token that exists (semantic + component)
  for (const [p, t] of components) {
    if (!isAlias(t.$value)) continue;
    const target = aliasPath(t.$value);
    if (!semanticAll.has(target) && !primitives.has(target) && !components.has(target))
      gap.push(`${t.file}: ${p} aliases ${target}, which does not exist`);
  }
  report('alias-targets-exist', gap.length ? 'gap' : 'pass', gap);
}

// 5. component tokens alias only semantic tokens
if (!componentFiles.length) {
  report('component-aliases-semantic', 'not-checked', ['no component tokens exist yet']);
} else {
  const bad = [];
  for (const [p, t] of components)
    if (isAlias(t.$value) && !semanticAll.has(aliasPath(t.$value)))
      bad.push(`${t.file}: ${p} aliases ${aliasPath(t.$value)}, which is not a semantic token`);
  report('component-aliases-semantic', bad.length ? 'fail' : 'pass', bad);
}

// 6. every semantic token has a $description
{
  const bad = [];
  for (const [p, t] of semanticAll)
    if (typeof t.$description !== 'string' || !t.$description.trim()) bad.push(`${t.file}: ${p} has no $description`);
  report('semantic-descriptions', bad.length ? 'fail' : 'pass', bad);
}

// 7. light and dark define the same roles
if (!semanticLight || !semanticDark) {
  report('theme-roles-match', 'gap', ['semantic/light.json or semantic/dark.json is missing']);
} else {
  const drift = [];
  for (const p of semanticLight.keys()) if (!semanticDark.has(p)) drift.push(`${p} is in light only`);
  for (const p of semanticDark.keys()) if (!semanticLight.has(p)) drift.push(`${p} is in dark only`);
  report('theme-roles-match', drift.length ? 'drift' : 'pass', drift);
}

// 8. resolver references exist and cover both themes
{
  const f = join(TOKENS, 'ar.resolver.json');
  if (!existsSync(f)) report('resolver-refs', 'gap', ['ar.resolver.json is missing']);
  else {
    const r = load(f);
    const gaps = [];
    const refs = [];
    const walk = (n) => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') {
      if (typeof n.$ref === 'string' && !n.$ref.startsWith('#')) refs.push(n.$ref);
      Object.values(n).forEach(walk); } };
    if (r) {
      walk(r);
      for (const ref of refs) if (!existsSync(join(TOKENS, ref))) gaps.push(`${ref} does not exist`);
      const ctx = r.modifiers?.theme?.contexts ?? {};
      for (const t of ['light', 'dark']) if (!ctx[t]) gaps.push(`theme context ${t} is missing`);
      if (!r.modifiers?.brand?.contexts?.core) gaps.push('brand context core is missing');
    }
    report('resolver-refs', gaps.length ? 'gap' : 'pass', gaps);
  }
}

// 9. contrast (WCAG 2.x). Text pairs need 4.5:1, non-text pairs need 3:1.
{
  const hexOf = (token) => {
    const seen = new Set();
    let t = token;
    while (t && isAlias(t.$value)) {
      const target = aliasPath(t.$value);
      if (seen.has(target)) return null; seen.add(target);
      t = primitives.get(target) ?? semanticAll.get(target);
    }
    const h = t?.$value?.hex;
    return typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h) ? h.slice(1) : null;
  };
  const lum = (h) => {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const TEXT = 4.5, UI = 3;
  const pairs = [
    ['text.primary', 'surface.page', TEXT], ['text.primary', 'surface.raised', TEXT], ['text.primary', 'surface.subtle', TEXT],
    ['text.secondary', 'surface.page', TEXT], ['text.secondary', 'surface.raised', TEXT], ['text.secondary', 'surface.subtle', TEXT],
    ['text.muted', 'surface.page', TEXT], ['text.muted', 'surface.raised', TEXT], ['text.muted', 'surface.subtle', TEXT],
    ['text.link', 'surface.page', TEXT], ['text.link', 'surface.raised', TEXT], ['text.link', 'surface.subtle', TEXT],
    ['text.inverse', 'surface.inverse', TEXT],
    ['text.link-hover', 'surface.page', TEXT], ['text.link-hover', 'surface.raised', TEXT], ['text.link-hover', 'surface.subtle', TEXT],
    ['text.link-active', 'surface.page', TEXT], ['text.link-active', 'surface.raised', TEXT], ['text.link-active', 'surface.subtle', TEXT],
    ['text.error', 'surface.page', TEXT], ['text.error', 'surface.raised', TEXT], ['text.error', 'surface.subtle', TEXT],
    ['text.error', 'input.background', TEXT], ['text.primary', 'input.background', TEXT], ['input.placeholder', 'input.background', TEXT],
    ['action.primary.foreground', 'action.primary.background', TEXT],
    ['action.primary.foreground', 'action.primary.background-hover', TEXT],
    ['action.primary.foreground', 'action.primary.background-active', TEXT],
    ['action.secondary.foreground', 'action.secondary.background', TEXT],
    ['action.secondary.foreground', 'action.secondary.background-hover', TEXT],
    ['action.secondary.foreground', 'action.secondary.background-active', TEXT],
    ['feedback.success.foreground', 'feedback.success.background', TEXT],
    ['feedback.warning.foreground', 'feedback.warning.background', TEXT],
    ['feedback.danger.foreground', 'feedback.danger.background', TEXT],
    ['border.strong', 'surface.page', UI], ['border.strong', 'surface.raised', UI],
    ['input.border', 'input.background', UI], ['input.border', 'surface.page', UI], ['input.border', 'surface.raised', UI],
    ['input.border-hover', 'input.background', UI],
    ['input.border-invalid', 'input.background', UI], ['input.border-invalid', 'surface.page', UI], ['input.border-invalid', 'surface.raised', UI],
    ['focus.ring', 'surface.page', UI], ['focus.ring', 'surface.raised', UI],
  ];
  const fail = [], gap = [];
  let checked = 0;
  for (const [theme, map] of Object.entries(themes)) {
    if (!map) { gap.push(`${theme}: theme file is missing`); continue; }
    for (const [fg, bg, min] of pairs) {
      const a = map.get(`color.${fg}`), b = map.get(`color.${bg}`);
      if (!a || !b) { gap.push(`${theme}: ${!a ? fg : bg} is missing, so ${fg} on ${bg} was not measured`); continue; }
      const ha = hexOf(a), hb = hexOf(b);
      if (!ha || !hb) { gap.push(`${theme}: ${fg} or ${bg} does not resolve to a colour`); continue; }
      checked++;
      const c = ratio(ha, hb);
      if (c < min) fail.push(`${theme}: ${fg} on ${bg} is ${c.toFixed(2)}:1, needs ${min}:1`);
    }
  }
  if (!semanticLight && !semanticDark) report('contrast', 'not-checked', ['no theme files to measure']);
  else report('contrast', fail.length ? 'fail' : gap.length ? 'gap' : 'pass', [...fail, ...gap]);
}

// ---------- output ----------
const width = Math.max(...results.map((r) => r.rule.length));
for (const { rule, status, details } of results) {
  console.log(`${status.padEnd(11)} ${rule.padEnd(width)}`);
  for (const d of details) console.log(`            - ${d}`);
}
const bad = results.filter((r) => ['fail', 'drift', 'gap'].includes(r.status)).length;
process.exit(bad ? 1 : 0);
