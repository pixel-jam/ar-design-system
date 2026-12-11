// Tests for scripts/ship.mjs. Every test uses --dry-run in a throwaway git repository,
// so nothing here touches the real repository, GitHub or the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ship = join(dirname(fileURLToPath(import.meta.url)), 'ship.mjs');

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'ship-test-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  writeFileSync(join(dir, 'README.md'), 'one\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
  return { dir, git, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

function dryRun(dir, ...args) {
  const r = spawnSync(process.execPath, [ship, '--dry-run', ...args], { cwd: dir, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

test('dry run prints every step and changes nothing', () => {
  const s = sandbox();
  try {
    writeFileSync(join(s.dir, 'README.md'), 'two\n');
    const before = s.git('status', '--porcelain');
    const { code, out } = dryRun(s.dir, 'Update the readme');
    assert.equal(code, 0, out);
    for (const line of [
      '1 file changed: README.md',
      'would run: git checkout -b change/update-the-readme',
      'would ask: Ship these? (y/n)',
      'would run: npm run check',
      'would run: git add -A',
      'would run: git commit -m "Update the readme"',
      'would run: git push -u origin change/update-the-readme',
      'would run: gh pr create --fill',
      'would run: gh pr merge --auto --squash --delete-branch',
      'would run: gh pr checks --watch',
      'would print: Shipped: main now has your change. Docs update in about 2 minutes.',
    ]) assert.ok(out.includes(line), `missing "${line}" in:\n${out}`);
    assert.equal(s.git('rev-parse', '--abbrev-ref', 'HEAD').trim(), 'main');
    assert.equal(s.git('status', '--porcelain'), before);
    assert.equal(s.git('rev-list', '--count', 'HEAD').trim(), '1');
  } finally { s.cleanup(); }
});

test('stops when nothing has changed', () => {
  const s = sandbox();
  try {
    const { code, out } = dryRun(s.dir, 'Anything');
    assert.equal(code, 0);
    assert.match(out, /^Stopped: nothing has changed$/m);
  } finally { s.cleanup(); }
});

test('stops when there is no message', () => {
  const s = sandbox();
  try {
    const { code, out } = dryRun(s.dir);
    assert.equal(code, 1);
    assert.match(out, /^Stopped: no message/m);
  } finally { s.cleanup(); }
});

test('refuses secrets and generated files, and says why', () => {
  const s = sandbox();
  try {
    writeFileSync(join(s.dir, '.env'), 'TOKEN=x\n');
    writeFileSync(join(s.dir, 'server.pem'), 'x\n');
    execFileSync('mkdir', ['-p', join(s.dir, 'reports')]);
    writeFileSync(join(s.dir, 'reports', 'out.json'), '{}\n');
    const { code, out } = dryRun(s.dir, 'Add things');
    assert.equal(code, 1);
    assert.match(out, /^Stopped: these files will not be shipped:/m);
    assert.match(out, /\.env looks like a secret/);
    assert.match(out, /server\.pem looks like a secret/);
    assert.match(out, /reports\/out\.json is generated/);
  } finally { s.cleanup(); }
});
