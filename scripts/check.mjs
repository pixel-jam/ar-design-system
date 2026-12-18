#!/usr/bin/env node
// npm run check: runs every lint, then the build, and prints one summary line per step.
// Each step is pass, fail, gap or not-checked. Exit code is 1 if any step is fail or gap.
//   rulebook lint    scripts/tokens-lint.mjs  tiers, raw values, descriptions, theme parity, contrast (light + dark)
//   terrazzo lint    tz check                 naming, descriptions, WCAG AA text contrast (default theme)
//   script tests     npm run test:scripts     node:test tests for the scripts in scripts/
//   build            tz build                 writes packages/tokens/dist (only runs if both lints pass)
//   css lint         scripts/css-lint.mjs     raw values and unknown --ar- names in components and docs.
//                    Runs after the build because it reads the built packages/tokens/dist/tokens.css.
//   contracts lint   scripts/contracts-lint.mjs  every contracts/components/*.contract.json against the schema.
//                    An empty contracts/components/ prints not-checked with its reason, and the step still
//                    counts as pass (like component-aliases-semantic inside rulebook lint). See check-status.mjs.
//   contracts check  scripts/contracts-check.mjs  every built contract against its component code, CSS, tokens and props.
//                    planned contracts are not-checked. Reads the built tokens.css, so it runs after the build.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { overallOf, stepStatus } from './check-status.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tz = join(root, 'node_modules', '.bin', 'tz');

const steps = [
  { name: 'rulebook lint', cmd: process.execPath, args: [join(root, 'scripts', 'tokens-lint.mjs')], kind: 'lint' },
  { name: 'terrazzo lint', cmd: tz, args: ['check'], kind: 'lint' },
  { name: 'script tests', cmd: 'npm', args: ['run', 'test:scripts'], kind: 'test' },
  { name: 'build', cmd: tz, args: ['build', '--no-lint'], kind: 'build' },
  { name: 'css lint', cmd: process.execPath, args: [join(root, 'scripts', 'css-lint.mjs')], kind: 'css' },
  { name: 'contracts lint', cmd: process.execPath, args: [join(root, 'scripts', 'contracts-lint.mjs')], kind: 'contracts' },
  { name: 'contracts check', cmd: process.execPath, args: [join(root, 'scripts', 'contracts-check.mjs')], kind: 'compare' },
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
  else results.push({ ...step, ...stepStatus(step.kind, out, run.status), out });
}

// Rulebook lint has its own per-rule statuses; show them in full.
for (const r of results) {
  if (r.name === 'rulebook lint' && r.out) console.log(r.out + '\n');
  else if ((r.status !== 'pass' || ((r.kind === 'contracts' || r.kind === 'compare') && r.note)) && r.kind !== 'test' && r.kind !== 'build' && r.out) console.log(`--- ${r.name}\n${r.out}\n`);
}
console.log('check summary');
for (const r of results) console.log(`  ${r.status.padEnd(11)} ${r.name}${r.note ? `  (${r.note})` : ''}`);
const overall = overallOf(results);
console.log(`  ${overall.padEnd(11)} overall`);
process.exit(['fail', 'drift', 'gap'].includes(overall) ? 1 : 0);
