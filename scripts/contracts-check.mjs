#!/usr/bin/env node
// contracts check: compares every component contract with the code that is meant to obey it.
// Plain Node, no packages. contracts lint checks the contract file itself; this checks contract versus code.
//
// Usage: node scripts/contracts-check.mjs [--root <repo-dir>] [--tokens <tokens.css>]
// Reads <root>/contracts/components/*.contract.json.
//
// status "planned" -> not-checked (planned, no code to compare)
// status "built"   -> six checks, one result line each:
//   files     packages/components/src/<Name>/<Name>.tsx, <Name>.css, <Name>.test.tsx and
//             apps/docs/src/content/docs/components/<name>.mdx exist                          else gap
//   states    every state's selector is in a selector of <Name>.css                            else gap
//   variants  every built variant is a data attribute selector, [data-*="value"], in the CSS   else gap
//   tokens    every var(--ar-...) in the CSS is in the contract's tokens and in tokens.css     else drift
//   unused    every token in the contract's tokens is used in the CSS                          else drift
//   props     every prop name of the contract is a key of the <Name>Props type in <Name>.tsx  else gap
//             A simple read of the file, not a TypeScript parse. When that cannot be reliable
//             (no <Name>Props type, or the type extends or intersects another type and a prop is not
//             written out) the result is not-checked with the reason, never pass.
// A check that needs a file that does not exist is not-checked, because the gap is already reported by "files".
//
// Output: the first line is ONE overall result, then one line per check:
//   <result> <Component> <what was compared>  Fix: <fix>
// The fix is the first entry of the contract's errors list that names the thing (state, variant, token,
// prop or file). With no such entry the line says so and gives a short fix of its own.
// Overall: fail (a contract is not JSON), drift, gap, not-checked, pass. The header says "(nothing built)"
// when there was no built contract at all, so npm run check can tell that apart (see check-status.mjs).
// Exit code is 1 on fail, drift or gap, otherwise 0.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i > -1 ? argv[i + 1] : undefined; };
const ROOT = resolve(flag('--root') ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
const TOKENS_CSS = resolve(flag('--tokens') ?? join(ROOT, 'packages', 'tokens', 'dist', 'tokens.css'));
const DIR = join(ROOT, 'contracts', 'components');
const shown = (abs) => relative(ROOT, abs).split('\\').join('/') || abs;
const list = (items) => items.join(', ');

const lines = []; // { word, component, what, fix?, planned? }
const add = (word, component, what, fix, planned = false) => lines.push({ word, component, what, fix, planned });

// ---------- helpers ----------
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Every selector or at-rule prelude of a stylesheet: the text in front of each "{". */
function preludes(css) {
  const out = [];
  let buf = '';
  for (const ch of stripComments(css)) {
    if (ch === '{') { out.push(buf.replace(/\s+/g, ' ').trim()); buf = ''; }
    else if (ch === '}' || ch === ';') buf = '';
    else buf += ch;
  }
  return out;
}
const squash = (s) => s.replace(/\s+/g, '');

/** The first entry of the contract's errors list that names the thing, or a fallback that says it is ours. */
function fixFor(contract, kind, fallback) {
  const words = { files: /\bfiles?\b|exist|missing/i, states: /\bstates?\b|selector/i, variants: /variant/i, tokens: /token/i, props: /\bprops?\b/i };
  const hit = (contract.errors ?? []).find((e) => words[kind].test(e.message ?? ''));
  return hit ? `${hit.fix} (${hit.code})` : `${fallback} (no matching entry in the contract's errors list)`;
}

/** The keys written out in the <Name>Props type, and whether the type also takes members from elsewhere. */
function readPropsType(source, name) {
  const src = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const m = new RegExp(`\\b(interface|type)\\s+${name}Props\\b`).exec(src);
  if (!m) return { error: `no type or interface named ${name}Props` };
  const open = src.indexOf('{', m.index + m[0].length);
  const header = open === -1 ? '' : src.slice(m.index + m[0].length, open);
  if (open === -1) return { error: `${name}Props has no { } body` };
  let depth = 0, close = -1, top = '';
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{' || ch === '(' || ch === '[') { depth++; continue; }
    else if (ch === '}' || ch === ')' || ch === ']') { depth--; if (depth === 0) { close = i; break; } continue; }
    if (depth === 1) top += ch;
  }
  if (close === -1) return { error: `${name}Props has no closing }` };
  const keys = new Set();
  for (const part of top.split(/[;,\n]/)) {
    const k = /^\s*(?:readonly\s+)?(?:'([\w-]+)'|"([\w-]+)"|([\w$]+))\s*\??\s*:/.exec(part);
    if (k) keys.add(k[1] ?? k[2] ?? k[3]);
  }
  const after = src.slice(close + 1).match(/^\s*&/);
  const inherits = /\bextends\b/.test(header) || /=\s*[^{\s]/.test(header) || Boolean(after);
  return { keys, inherits };
}

// ---------- tokens.css ----------
const declared = new Set();
if (existsSync(TOKENS_CSS))
  for (const [, name] of readFileSync(TOKENS_CSS, 'utf8').matchAll(/(--ar-[\w-]+)\s*:/g)) declared.add(name);

// ---------- contracts ----------
const files = existsSync(DIR) ? readdirSync(DIR).filter((n) => n.endsWith('.contract.json')).sort() : [];
let broken = false;
let builtCount = 0;

for (const file of files) {
  let contract;
  try { contract = JSON.parse(readFileSync(join(DIR, file), 'utf8')); } catch (e) {
    broken = true;
    add('fail', file, `is not valid JSON: ${e.message}`, 'Fix the JSON syntax, then run npm run contracts:lint.');
    continue;
  }
  const { name, status } = contract;
  if (typeof name !== 'string' || !['planned', 'built'].includes(status)) {
    broken = true;
    add('fail', file, 'has no name or no status of planned or built', 'Run npm run contracts:lint and fix what it reports.');
    continue;
  }
  if (status === 'planned') { add('not-checked', name, 'planned, no code to compare', undefined, true); continue; }
  builtCount++;

  const src = join(ROOT, 'packages', 'components', 'src', name);
  const paths = {
    tsx: join(src, `${name}.tsx`),
    css: join(src, `${name}.css`),
    test: join(src, `${name}.test.tsx`),
    docs: join(ROOT, 'apps', 'docs', 'src', 'content', 'docs', 'components', `${name.toLowerCase()}.mdx`),
  };

  // 1 files
  const missing = Object.values(paths).filter((p) => !existsSync(p));
  if (missing.length) add('gap', name, `files: ${list(missing.map(shown))} ${missing.length === 1 ? 'does' : 'do'} not exist`, fixFor(contract, 'files', `Create ${missing.map(shown).join(' and ')}.`));
  else add('pass', name, 'files: component, css, test and docs page exist');

  const skip = (what, why) => add('not-checked', name, `${what}: ${why}`);
  const css = existsSync(paths.css) ? readFileSync(paths.css, 'utf8') : undefined;

  // 2 states
  if (css === undefined) skip('states', `${shown(paths.css)} does not exist`);
  else {
    const sel = preludes(css).map(squash);
    const states = contract.states ?? [];
    const lost = states.filter((s) => !sel.some((p) => p.includes(squash(s.selector))));
    if (lost.length) add('gap', name, `states: ${shown(paths.css)} has no selector for ${list(lost.map((s) => `${s.name} (${s.selector})`))}`, fixFor(contract, 'states', `Add a rule with ${list(lost.map((s) => s.selector))} to ${shown(paths.css)}.`));
    else add('pass', name, `states: ${states.length} of ${states.length} selectors are in ${shown(paths.css)}`);
  }

  // 3 variants
  if (css === undefined) skip('variants', `${shown(paths.css)} does not exist`);
  else {
    const sel = preludes(css);
    const built = contract.variants?.built ?? [];
    const lost = built.filter((v) => {
      const esc = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return !sel.some((p) => new RegExp(`\\[data-[\\w-]+\\s*=\\s*(["']?)${esc}\\1\\s*\\]`).test(p));
    });
    if (lost.length) add('gap', name, `variants: ${shown(paths.css)} has no [data-...="value"] selector for ${list(lost)}`, fixFor(contract, 'variants', `Add a [data-variant="${lost[0]}"] rule to ${shown(paths.css)}.`));
    else add('pass', name, `variants: ${built.length} of ${built.length} built variants are data attribute selectors in ${shown(paths.css)}`);
  }

  // 4 and 5 tokens
  if (css === undefined) { skip('tokens used vs contract', `${shown(paths.css)} does not exist`); skip('contract tokens vs used', `${shown(paths.css)} does not exist`); }
  else {
    const used = new Set([...stripComments(css).matchAll(/var\(\s*(--ar-[\w-]+)/g)].map((m) => m[1]));
    const listed = new Set(contract.tokens ?? []);
    if (!existsSync(TOKENS_CSS)) skip('tokens used vs contract', `${shown(TOKENS_CSS)} does not exist, so var(--ar-...) names cannot be verified. Run npm run tokens:build`);
    else {
      const notListed = [...used].filter((t) => !listed.has(t));
      const notBuilt = [...used].filter((t) => !declared.has(t));
      if (notListed.length || notBuilt.length) {
        const parts = [];
        if (notListed.length) parts.push(`${list(notListed)} used in the CSS but not in the contract's tokens`);
        if (notBuilt.length) parts.push(`${list(notBuilt)} not in ${shown(TOKENS_CSS)}`);
        add('drift', name, `tokens: ${parts.join('; ')}`, fixFor(contract, 'tokens', 'Use only tokens that are in the contract and in tokens.css, or ask the owner to change the contract.'));
      } else add('pass', name, `tokens: ${used.size} var(--ar-...) in the CSS, all in the contract and in ${shown(TOKENS_CSS)}`);
    }
    const unused = [...listed].filter((t) => !used.has(t));
    if (unused.length) add('drift', name, `tokens: ${list(unused)} in the contract's tokens but not used in ${shown(paths.css)}`, fixFor(contract, 'tokens', 'Use the token in the CSS, or ask the owner to remove it from the contract.'));
    else add('pass', name, `tokens: all ${listed.size} contract tokens are used in ${shown(paths.css)}`);
  }

  // 6 props
  if (!existsSync(paths.tsx)) skip('props', `${shown(paths.tsx)} does not exist`);
  else {
    const props = (contract.props ?? []).map((p) => p.name);
    const read = readPropsType(readFileSync(paths.tsx, 'utf8'), name);
    if (read.error) skip('props', `${read.error} in ${shown(paths.tsx)}, so the props cannot be compared reliably`);
    else {
      const lost = props.filter((p) => !read.keys.has(p));
      if (!lost.length) add('pass', name, `props: ${props.length} of ${props.length} contract props are in ${name}Props`);
      else if (read.inherits) skip('props', `${list(lost)} not written out in ${name}Props, which also takes members from another type, so a simple read cannot tell if they are inherited`);
      else add('gap', name, `props: ${name}Props in ${shown(paths.tsx)} has no ${list(lost)}`, fixFor(contract, 'props', `Add ${list(lost)} to ${name}Props.`));
    }
  }
}

// ---------- report ----------
const words = lines.map((l) => l.word);
const builtNotChecked = lines.some((l) => l.word === 'not-checked' && !l.planned);
const overall =
  broken ? 'fail' : words.includes('drift') ? 'drift' : words.includes('gap') ? 'gap'
  : builtNotChecked ? 'not-checked' : builtCount ? 'pass' : 'not-checked';
const planned = lines.filter((l) => l.planned).length;
const note = builtCount ? '' : ' (nothing built)';
console.log(`${overall.padEnd(11)} contracts check (${builtCount} built, ${planned} planned)${note}`);
if (!files.length) console.log(`            - There is no *.contract.json file in ${shown(DIR)}, so nothing was compared.`);
for (const l of lines)
  console.log(`            ${l.word.padEnd(11)} ${l.component}  ${l.what}${l.fix ? `  Fix: ${l.fix}` : ''}`);
process.exit(['fail', 'drift', 'gap'].includes(overall) ? 1 : 0);
