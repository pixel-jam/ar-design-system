// Tests for how npm run check treats contracts lint (scripts/check-status.mjs), fed with the real
// output of scripts/contracts-lint.mjs run on a throwaway repository layout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { overallOf, stepStatus } from './check-status.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const lint = join(here, 'contracts-lint.mjs');

function lintOutput(fixtureNames) {
  const dir = mkdtempSync(join(tmpdir(), 'check-status-test-'));
  try {
    mkdirSync(join(dir, 'contracts', 'components'), { recursive: true });
    mkdirSync(join(dir, 'contracts', 'schemas'), { recursive: true });
    cpSync(join(here, '..', 'contracts', 'schemas', 'component.schema.json'), join(dir, 'contracts', 'schemas', 'component.schema.json'));
    for (const n of fixtureNames) cpSync(join(here, 'fixtures', 'contracts', `${n}.contract.json`), join(dir, 'contracts', 'components', `${n}.contract.json`));
    const r = spawnSync(process.execPath, [lint, '--root', dir], { encoding: 'utf8' });
    return { out: `${r.stdout}${r.stderr}`.trimEnd(), code: r.status };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('empty contracts folder: lint prints not-checked with its reason, the step and overall stay pass', () => {
  const { out, code } = lintOutput([]);
  assert.match(out, /^not-checked\s+contracts lint/);
  assert.match(out, /There is no \*\.contract\.json file/);
  const step = stepStatus('contracts', out, code);
  assert.equal(step.status, 'pass');
  assert.match(step.note, /^not-checked: /);
  assert.equal(overallOf([{ status: 'pass' }, step]), 'pass');
});

test('with a contract present, contracts lint passes or fails normally and overall follows', () => {
  const good = lintOutput(['valid']);
  const goodStep = stepStatus('contracts', good.out, good.code);
  assert.equal(goodStep.status, 'pass');
  assert.equal(goodStep.note, undefined);
  assert.equal(overallOf([{ status: 'pass' }, goodStep]), 'pass');

  const bad = lintOutput(['valid', 'invalid']);
  assert.equal(bad.code, 1);
  const badStep = stepStatus('contracts', bad.out, bad.code);
  assert.equal(badStep.status, 'fail');
  assert.equal(overallOf([{ status: 'pass' }, badStep]), 'fail');
});

test('other not-checked results still keep overall at not-checked', () => {
  const css = stepStatus('css', 'not-checked css lint\n  - tokens.css does not exist', 0);
  assert.equal(css.status, 'not-checked');
  assert.equal(overallOf([{ status: 'pass' }, css]), 'not-checked');
  assert.equal(stepStatus('contracts', 'gap         contracts lint', 1).status, 'gap');
});

test('contracts check: drift and gap stop the check, nothing built passes with a note, unreliable built checks stay not-checked', () => {
  assert.equal(stepStatus('compare', 'drift       contracts check (1 built, 0 planned)', 1).status, 'drift');
  assert.equal(stepStatus('compare', 'gap         contracts check (1 built, 0 planned)', 1).status, 'gap');
  const none = stepStatus('compare', 'not-checked contracts check (0 built, 0 planned) (nothing built)', 0);
  assert.equal(none.status, 'pass');
  assert.match(none.note, /^not-checked: /);
  assert.equal(stepStatus('compare', 'not-checked contracts check (1 built, 0 planned)', 0).status, 'not-checked');
  assert.equal(overallOf([{ status: 'pass' }, { status: 'drift' }, { status: 'gap' }]), 'drift');
});
