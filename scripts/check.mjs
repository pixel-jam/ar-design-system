#!/usr/bin/env node
// npm run check: runs every lint, then the build, and prints one summary line per step.
// Each step is pass, fail or not-checked. Exit code is 1 if any step is fail.
//   rulebook lint    scripts/tokens-lint.mjs  tiers, raw values, descriptions, theme parity, contrast (light + dark)
//   terrazzo lint    tz check                 naming, descriptions, WCAG AA text contrast (default theme)
//   script tests     npm run test:scripts     node:test tests for the scripts in scripts/
//   build            tz build                 writes packages/tokens/dist (only runs if both lints pass)
//   css lint         scripts/css-lint.mjs     raw values and unknown --ar- names in components and docs.
//                    Runs after the build because it reads the built packages/tokens/dist/tokens.css.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tz = join(root, 'node_modules', '.bin', 'tz');

const steps = [
  { name: 'rulebook lint', cmd: process.execPath, args: [join(root, 'scripts', 'tokens-lint.mjs')], kind: 'lint' },
  { name: 'terrazzo lint', cmd: tz, args: ['check'], kind: 'lint' },
  { name: 'script tests', cmd: 'npm', args: ['run', 'test:scripts'], kind: 'test' },
  { name: 'build', cmd: tz, args: ['build', '--no-lint'], kind: 'build' },
  { name: 'css lint', cmd: process.execPath, args: [join(root, 'scripts', 'css-lint.mjs')], kind: 'css' },
];

const results = [];
for (const step of steps) {
  if (step.kind === 'build' && results.some((r) => r.kind === 'lint' && r.status !== 'pass')) {
    results.push({ ...step, status: 'not-checked', note: 'a lint step did not pass, so nothing was built' });
    continue;
  }
  const run = spawnSync(step.cmd, step.args, { cwd: root, encoding: 'utf8' });
  const out = `${run.stdout ?? ''}${run.stderr ?? ''}`.trimEnd();
  if (run.error) results.push({ ...step, status: 'not-checked', note: `could not start: ${run.error.message}` });
  else if (run.status === 0) results.push({ ...step, status: step.kind === 'css' && out.startsWith('not-checked') ? 'not-checked' : 'pass', out, note: step.kind === 'css' && out.startsWith('not-checked') ? 'run npm run tokens:build' : undefined });
  else results.push({ ...step, status: 'fail', out });
}

// Rulebook lint has its own per-rule statuses; show them in full.
for (const r of results) {
  if (r.name === 'rulebook lint' && r.out) console.log(r.out + '\n');
  else if ((r.status === 'fail' || (r.kind === 'css' && r.status === 'not-checked')) && r.out) console.log(`--- ${r.name}\n${r.out}\n`);
}
console.log('check summary');
for (const r of results) console.log(`  ${r.status.padEnd(11)} ${r.name}${r.note ? `  (${r.note})` : ''}`);
const overall = results.some((r) => r.status === 'fail') ? 'fail'
  : results.some((r) => r.status === 'not-checked') ? 'not-checked' : 'pass';
console.log(`  ${overall.padEnd(11)} overall`);
process.exit(overall === 'fail' ? 1 : 0);
