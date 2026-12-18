// Tests for scripts/contracts-lint.mjs. They use the two fixtures in scripts/fixtures/contracts/
// and a throwaway repository layout in a temp folder, so nothing here reads or changes real contracts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..');
const lint = join(here, 'contracts-lint.mjs');
const fixtures = join(here, 'fixtures', 'contracts');

const run = (...args) => {
  const r = spawnSync(process.execPath, [lint, ...args], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};

/** A temp repo with the real schema and, optionally, the given fixtures copied into contracts/components/. */
function sandbox(fixtureNames, { schema = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'contracts-lint-test-'));
  mkdirSync(join(dir, 'contracts', 'components'), { recursive: true });
  mkdirSync(join(dir, 'contracts', 'schemas'), { recursive: true });
  if (schema) cpSync(join(repo, 'contracts', 'schemas', 'component.schema.json'), join(dir, 'contracts', 'schemas', 'component.schema.json'));
  for (const n of fixtureNames) cpSync(join(fixtures, `${n}.contract.json`), join(dir, 'contracts', 'components', `${n}.contract.json`));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('the valid fixture passes', () => {
  const { code, out } = run(join(fixtures, 'valid.contract.json'));
  assert.equal(code, 0, out);
  assert.match(out, /^pass\s+contracts lint \(1 contract\)/);
});

test('the invalid fixture fails, and every problem names the file, the field and a fix', () => {
  const { code, out } = run(join(fixtures, 'invalid.contract.json'));
  assert.equal(code, 1, out);
  assert.match(out, /^fail\s+contracts lint/);
  const file = 'invalid\\.contract\\.json';
  const problem = (field, message, fix) =>
    assert.match(out, new RegExp(`${file}\\s+${field}\\s+${message}\\n\\s+Fix: ${fix}`), `missing: ${field}\n${out}`);
  problem('purpose', 'is missing', 'Add "purpose"');
  problem('name', '"sample" has the wrong format', 'Rewrite name');
  problem('status', '"ready" is not allowed', 'Use one of: planned, built');
  problem('colour', 'is not a field of the contract', 'Remove "colour"');
  problem('variants\\.built', 'lists "primary" more than once', 'Remove the repeated');
  problem('props\\[0\\]\\.type', 'is missing', 'Add "type"');
  problem('props\\[1\\]\\.required', 'must be boolean, found string', 'Change props\\[1\\]\\.required to boolean');
  problem('props\\[1\\]\\.name', '"label" is used twice', 'Give each entry in props');
  problem('tokens\\[0\\]', '"sample-background" has the wrong format', 'Rewrite tokens\\[0\\]');
  problem('accessibility\\.wcag\\[0\\]', '"AA" has the wrong format', 'Rewrite accessibility\\.wcag\\[0\\]');
  problem('agent\\.mayChange', 'has 0 items, needs at least 1', 'Add an item to agent\\.mayChange');
  problem('errors\\[0\\]\\.fix', 'is missing', 'Add "fix"');
});

test('an empty contracts/components/ is not-checked, never pass', () => {
  const s = sandbox([]);
  try {
    const { code, out } = run('--root', s.dir);
    assert.equal(code, 0, out);
    assert.match(out, /^not-checked\s+contracts lint/);
    assert.doesNotMatch(out, /^pass/);
  } finally { s.cleanup(); }
});

test('contracts found in contracts/components/ are checked, and one bad file fails the run', () => {
  const s = sandbox(['valid', 'invalid']);
  try {
    const { code, out } = run('--root', s.dir);
    assert.equal(code, 1, out);
    assert.match(out, /^fail\s+contracts lint \(2 contracts\)/);
    assert.match(out, /pass {2}contracts\/components\/valid\.contract\.json/);
    assert.match(out, /fail {2}contracts\/components\/invalid\.contract\.json/);
  } finally { s.cleanup(); }
});

test('a missing schema is a gap', () => {
  const s = sandbox(['valid'], { schema: false });
  try {
    const { code, out } = run('--root', s.dir);
    assert.equal(code, 1, out);
    assert.match(out, /^gap\s+contracts lint/);
    assert.match(out, /Fix: restore contracts\/schemas\/component\.schema\.json/);
  } finally { s.cleanup(); }
});

test('a file that is not JSON fails with the file and a fix', () => {
  const s = sandbox([]);
  try {
    const bad = join(s.dir, 'contracts', 'components', 'broken.contract.json');
    writeFileSync(bad, '{ nope');
    const { code, out } = run('--root', s.dir);
    assert.equal(code, 1, out);
    assert.match(out, /broken\.contract\.json\s+\(whole file\)\s+is not valid JSON/);
    assert.match(out, /Fix: Fix the JSON syntax/);
  } finally { s.cleanup(); }
});
