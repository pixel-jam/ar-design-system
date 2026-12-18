#!/usr/bin/env node
// contracts lint: checks every component contract against contracts/schemas/component.schema.json.
// Plain Node, no packages. It carries a small JSON Schema checker that supports exactly the
// keywords the schema uses: type, enum, pattern, required, properties, additionalProperties,
// items, minItems, minLength and uniqueItems. If the schema starts using another keyword, this
// script fails and says so, so a rule can never be silently skipped.
//
// Usage: node scripts/contracts-lint.mjs [--root <repo-dir>] [--schema <file>] [contract files...]
// With no files it reads <root>/contracts/components/*.contract.json.
//
// Prints ONE overall result on the first line, then one line per contract:
//   pass         every contract is valid
//   fail         at least one contract is wrong (each problem prints file, field and a fix)
//   gap          the schema file is missing
//   not-checked  there are no contracts to check yet
// Exit code is 1 on fail or gap, 0 otherwise (same convention as css-lint and tokens-lint).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i > -1 ? argv[i + 1] : undefined; };
const files = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const ROOT = resolve(flag('--root') ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
const SCHEMA_FILE = resolve(flag('--schema') ?? join(ROOT, 'contracts', 'schemas', 'component.schema.json'));
const DIR = join(ROOT, 'contracts', 'components');
const shown = (abs) => relative(ROOT, abs).split('\\').join('/') || abs;

// ---------- schema ----------
if (!existsSync(SCHEMA_FILE)) {
  console.log('gap         contracts lint');
  console.log(`            - ${shown(SCHEMA_FILE)} does not exist, so no contract can be checked.`);
  console.log('              Fix: restore contracts/schemas/component.schema.json (see D-004 in DECISIONS.md).');
  process.exit(1);
}
let schema;
try { schema = JSON.parse(readFileSync(SCHEMA_FILE, 'utf8')); } catch (e) {
  console.log('fail        contracts lint');
  console.log(`            - ${shown(SCHEMA_FILE)}  (whole file)  is not valid JSON: ${e.message}`);
  console.log('              Fix: repair the JSON syntax in the schema file.');
  process.exit(1);
}

// ---------- contracts to check ----------
const targets = files.length
  ? files.map((f) => resolve(f))
  : existsSync(DIR) ? readdirSync(DIR).filter((n) => n.endsWith('.contract.json')).sort().map((n) => join(DIR, n)) : [];
if (!targets.length) {
  console.log('not-checked contracts lint');
  console.log(`            - There is no *.contract.json file in ${shown(DIR)}, so nothing was checked.`);
  console.log('              Fix: add a contract there (D-003 lists the first six components), then run this again.');
  process.exit(0);
}

// ---------- the checker ----------
const KNOWN = new Set(['$schema', 'title', 'description', 'type', 'enum', 'pattern', 'required', 'properties',
  'additionalProperties', 'items', 'minItems', 'minLength', 'uniqueItems']);
const typeOf = (v) => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const isType = (v, t) => t === 'number' ? typeof v === 'number' : typeOf(v) === t;
const show = (v) => { const s = JSON.stringify(v); return s.length > 40 ? `${s.slice(0, 37)}...` : s; };
const join_ = (path, key) => (typeof key === 'number' ? `${path}[${key}]` : path ? `${path}.${key}` : key);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Returns [{ field, message, fix }]. `field` is the path inside the contract, e.g. props[1].type. */
function check(value, node, path, out) {
  for (const k of Object.keys(node)) if (!KNOWN.has(k)) throw new Error(`the schema uses "${k}", which scripts/contracts-lint.mjs does not check. Add support for it there.`);
  const hint = node.description ? ` (${node.description})` : '';
  const here = path || '(whole file)';
  const add = (message, fix, field = here) => out.push({ field, message, fix });

  if (node.type) {
    const types = [].concat(node.type);
    if (!types.some((t) => isType(value, t)))
      return add(`must be ${types.join(' or ')}, found ${typeOf(value)}`, `Change ${here} to ${types.join(' or ')}${hint}.`);
  }
  if (node.enum && !node.enum.includes(value))
    add(`${show(value)} is not allowed`, `Use one of: ${node.enum.join(', ')}.`);
  if (typeof value === 'string') {
    if (node.minLength && value.length < node.minLength) add('is empty', `Write the text for ${here}${hint}.`);
    if (node.pattern && !new RegExp(node.pattern).test(value)) add(`${show(value)} has the wrong format`, `Rewrite ${here}. ${node.description ?? `It must match ${node.pattern}.`}`);
  }
  if (Array.isArray(value)) {
    if (node.minItems && value.length < node.minItems) add(`has ${plural(value.length, 'item')}, needs at least ${node.minItems}`, `Add an item to ${here}${hint}.`);
    if (node.uniqueItems) {
      const seen = new Set();
      for (const item of value) {
        const key = JSON.stringify(item);
        if (seen.has(key)) add(`lists ${show(item)} more than once`, `Remove the repeated ${show(item)} from ${here}.`);
        seen.add(key);
      }
    }
    if (node.items) value.forEach((item, i) => check(item, node.items, join_(path, i), out));
  }
  if (typeOf(value) === 'object') {
    for (const key of node.required ?? [])
      if (!(key in value)) add('is missing', `Add "${key}"${node.properties?.[key]?.description ? ` (${node.properties[key].description})` : ''}.`, join_(path, key));
    for (const [key, v] of Object.entries(value)) {
      if (node.properties?.[key]) check(v, node.properties[key], join_(path, key), out);
      else if (node.additionalProperties === false)
        add('is not a field of the contract', `Remove "${key}". The fields here are: ${Object.keys(node.properties).join(', ')}.`, join_(path, key));
    }
  }
}

/** Rules a schema cannot say: names and codes must be unique inside one contract. */
function duplicates(contract, out) {
  for (const [list, key] of [['props', 'name'], ['states', 'name'], ['parts', 'name'], ['errors', 'code']]) {
    if (!Array.isArray(contract[list])) continue;
    const seen = new Set();
    contract[list].forEach((item, i) => {
      const id = item?.[key];
      if (typeof id !== 'string') return;
      if (seen.has(id)) out.push({ field: `${list}[${i}].${key}`, message: `${show(id)} is used twice`, fix: `Give each entry in ${list} its own ${key}, or delete the repeat.` });
      seen.add(id);
    });
  }
}

// ---------- run ----------
const problems = []; // { file, field, message, fix }
const lines = [];
for (const abs of targets) {
  const file = shown(abs);
  const found = [];
  let contract;
  try { contract = JSON.parse(readFileSync(abs, 'utf8')); } catch (e) {
    found.push({ field: '(whole file)', message: e.code === 'ENOENT' ? 'does not exist' : `is not valid JSON: ${e.message}`, fix: 'Fix the JSON syntax, or check the file path.' });
  }
  if (contract !== undefined) {
    try { check(contract, schema, '', found); } catch (e) {
      console.log('fail        contracts lint');
      console.log(`            - ${shown(SCHEMA_FILE)}  (whole file)  ${e.message}`);
      process.exit(1);
    }
    duplicates(contract, found);
  }
  lines.push({ file, ok: !found.length, count: found.length });
  for (const f of found) problems.push({ file, ...f });
}

const status = problems.length ? 'fail' : 'pass';
console.log(`${status.padEnd(11)} contracts lint (${plural(targets.length, 'contract')})`);
for (const l of lines) console.log(`            ${l.ok ? 'pass' : 'fail'}  ${l.file}${l.ok ? '' : `  (${plural(l.count, 'problem')})`}`);
for (const p of problems) {
  console.log(`            - ${p.file}  ${p.field}  ${p.message}`);
  console.log(`              Fix: ${p.fix}`);
}
process.exit(status === 'fail' ? 1 : 0);
