// Tests for scripts/contracts-check.mjs. Each fixture under scripts/fixtures/contract-check/ is a tiny
// repository root: match (everything agrees), drift (tokens differ) and gap (files, selectors missing).
// Other cases are built in a temp folder, so nothing here reads or changes real contracts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'contracts-check.mjs');
const fixtures = join(here, 'fixtures', 'contract-check');

const run = (root) => {
  const r = spawnSync(process.execPath, [script, '--root', root, '--tokens', join(root, 'tokens.css')], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
/** A copy of a fixture to change; `edit` gets the folder. */
function copy(name, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'contracts-check-test-'));
  cpSync(join(fixtures, name), dir, { recursive: true });
  try { edit?.(dir); return run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const contractFile = (dir) => join(dir, 'contracts', 'components', 'sample.contract.json');
const tsxFile = (dir) => join(dir, 'packages', 'components', 'src', 'Sample', 'Sample.tsx');

test('match fixture: every check is pass', () => {
  const { code, out } = run(join(fixtures, 'match'));
  assert.equal(code, 0, out);
  assert.match(out, /^pass\s+contracts check \(1 built, 0 planned\)/);
  assert.equal(out.match(/^\s+pass\s+Sample/gm).length, 6, out);
  assert.doesNotMatch(out, /drift|gap|not-checked/);
});

test('drift fixture: a token in the CSS but not the contract, and one in the contract but unused, are drift', () => {
  const { code, out } = run(join(fixtures, 'drift'));
  assert.equal(code, 1, out);
  assert.match(out, /^drift\s+contracts check/);
  assert.match(out, /drift\s+Sample\s+tokens: --ar-sample-extra used in the CSS but not in the contract's tokens\s+Fix: .*\(SAMPLE-004\)/);
  assert.match(out, /drift\s+Sample\s+tokens: --ar-sample-border in the contract's tokens but not used/);
});

test('gap fixture: a missing file, state selector and variant are gap, each with the fix from the contract errors', () => {
  const { code, out } = run(join(fixtures, 'gap'));
  assert.equal(code, 1, out);
  assert.match(out, /^gap\s+contracts check/);
  assert.match(out, /gap\s+Sample\s+files: .*Sample\.test\.tsx does not exist\s+Fix: .*\(SAMPLE-001\)/);
  assert.match(out, /gap\s+Sample\s+states: .*disabled \(\[data-disabled\]\)\s+Fix: .*\(SAMPLE-002\)/);
  assert.match(out, /gap\s+Sample\s+variants: .*secondary\s+Fix: .*\(SAMPLE-003\)/);
});

test('a token that is not in tokens.css is drift', () => {
  const { out } = copy('match', (d) => writeFileSync(join(d, 'tokens.css'), ':root { --ar-sample-background: x; }\n'));
  assert.match(out, /drift\s+Sample\s+tokens: --ar-sample-border not in tokens\.css/);
});

test('a contract prop missing from the props type is gap', () => {
  const { out } = copy('match', (d) => writeFileSync(tsxFile(d), 'export type SampleProps = { variant?: string; label: string };\n'));
  assert.match(out, /gap\s+Sample\s+props: .*has no disabled/);
});

test('props that cannot be read reliably are not-checked, never pass', () => {
  const none = copy('match', (d) => writeFileSync(tsxFile(d), 'export const Sample = () => null;\n'));
  assert.match(none.out, /not-checked\s+Sample\s+props: no type or interface named SampleProps/);
  assert.equal(none.out.match(/^\s+pass\s+Sample\s+props/m), null);
  assert.match(none.out, /^not-checked\s+contracts check/);
  const inherits = copy('match', (d) => writeFileSync(tsxFile(d), "export interface SampleProps extends Base { label: string }\n"));
  assert.match(inherits.out, /not-checked\s+Sample\s+props: .*disabled.*another type/);
  assert.equal(inherits.code, 0, inherits.out);
});

test('a planned contract is not-checked, and a folder with only planned contracts says nothing was built', () => {
  const { code, out } = copy('match', (d) => {
    const c = JSON.parse(readFileSync(contractFile(d), 'utf8'));
    c.status = 'planned';
    writeFileSync(contractFile(d), JSON.stringify(c));
  });
  assert.equal(code, 0, out);
  assert.match(out, /^not-checked\s+contracts check \(0 built, 1 planned\) \(nothing built\)/);
  assert.match(out, /not-checked\s+Sample\s+planned, no code to compare/);
});

test('a contract that is not JSON fails', () => {
  const { code, out } = copy('match', (d) => writeFileSync(contractFile(d), '{ nope'));
  assert.equal(code, 1, out);
  assert.match(out, /^fail\s+contracts check/);
});
