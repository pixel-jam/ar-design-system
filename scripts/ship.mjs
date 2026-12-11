#!/usr/bin/env node
// npm run ship -- "Message"
// Shares a change: branch, check, commit, push, pull request, auto-merge, watch, return to main.
//   --yes       skip the "Ship these? (y/n)" question
//   --dry-run   print every step it would take and change nothing
// Every stop starts with "Stopped:". Check results use the AGENTS.md words:
// pass, fail, drift, gap, not-checked. not-checked is a stop, never a pass.
// Every call to gh goes through the gh() function below, so another host can replace it.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const SETTINGS_URL = 'https://github.com/pixel-jam/ar-design-system/settings';
const SUCCESS_LINE = 'Shipped: main now has your change. Docs update in about 2 minutes.';
const RETRY_LINE = 'Ask Claude: fix the failing check on this branch, then run npm run ship again.';

// ---------------------------------------------------------------- arguments
const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const message = argv.filter((a) => !a.startsWith('--')).join(' ').trim();
const DRY = flags.has('--dry-run');
const YES = flags.has('--yes');

// ---------------------------------------------------------------- process helpers
function run(cmd, args, { stream = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const take = (target) => (chunk) => {
      out += chunk;
      if (stream) target.write(chunk);
    };
    child.stdout.on('data', take(process.stdout));
    child.stderr.on('data', take(process.stderr));
    child.on('error', (err) => resolve({ code: 127, out: `could not start ${cmd}: ${err.message}` }));
    child.on('close', (code) => resolve({ code: code ?? 1, out }));
  });
}

const git = (args, opts) => run('git', args, opts);

// The only place in this file that calls gh.
function gh(args, opts) {
  return run('gh', args, opts);
}

const tools = { git, gh };
const show = (tool, args) => `${tool} ${args.map((a) => (/[\s"']/.test(a) ? JSON.stringify(a) : a)).join(' ')}`;

// A step that changes something. In --dry-run it only prints the command.
async function change(tool, args, opts) {
  if (DRY) {
    console.log(`  would run: ${show(tool, args)}`);
    return { code: 0, out: '' };
  }
  return tools[tool](args, opts);
}

function stop(text, code = 1) {
  console.log(`Stopped: ${text}`);
  process.exit(code);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- file rules
const SECRET_RULES = [
  [/(^|\/)\.env(\..*)?$/i, 'environment files can hold passwords and tokens', (p) => !/\.env\.example$/i.test(p)],
  [/\.(pem|key|p12|pfx|keystore|jks)$/i, 'key files are private', () => true],
  [/(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i, 'SSH keys are private', () => true],
  [/(^|\/)(credentials?|secrets?)(\.[^/]*)?$/i, 'credential files are private', () => true],
  [/(^|\/)\.(npmrc|netrc|pgpass)$/i, 'login files can hold tokens', () => true],
];
const GENERATED_RULES = [
  [/^reports\//, 'reports/ is written by tooling only'],
  [/(^|\/)dist\//, 'dist/ is generated, so change the source and rebuild'],
  [/(^|\/)node_modules\//, 'node_modules/ is installed, not written by hand'],
  [/(^|\/)\.astro\//, '.astro/ is generated'],
  [/\.tsbuildinfo$/, 'build info files are generated'],
];

function refusalFor(path) {
  for (const [re, why, applies] of SECRET_RULES) if (re.test(path) && applies(path)) return `looks like a secret: ${why}`;
  for (const [re, why] of GENERATED_RULES) if (re.test(path)) return `is generated: ${why}`;
  return null;
}

// Parses `git status --porcelain -z`. Renames carry the old path as an extra entry.
function parseStatus(raw) {
  const parts = raw.split('\0').filter(Boolean);
  const files = [];
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i].slice(0, 2);
    files.push(parts[i].slice(3));
    if (code.includes('R') || code.includes('C')) i++;
  }
  return files;
}

// ---------------------------------------------------------------- check summary
function checkVerdict(out) {
  const m = out.match(/^\s*(pass|fail|drift|gap|not-checked)\s+overall\s*$/m);
  return m ? m[1] : 'not-checked';
}
function checkSummary(out) {
  const i = out.lastIndexOf('check summary');
  return (i >= 0 ? out.slice(i) : out).trimEnd();
}

// ---------------------------------------------------------------- main
async function main() {
  if (!message) stop('no message. Usage: npm run ship -- "Message" [--yes] [--dry-run]');
  if (DRY) console.log('Dry run: nothing will be changed.\n');

  // 1. Safety checks
  const inside = await git(['rev-parse', '--is-inside-work-tree']);
  if (inside.code !== 0) stop('this folder is not a git repository.');

  const statusRaw = await git(['status', '--porcelain', '-z', '-uall']);
  const files = parseStatus(statusRaw.out);
  if (files.length === 0) stop('nothing has changed', 0);

  let branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'])).out.trim();
  if (branch === 'HEAD') stop('git is not on a branch. Switch to a branch first.');

  if (DRY) {
    console.log('  would run: gh auth status (the gh command must be installed and signed in)');
    console.log('  would run: git fetch');
  } else {
    const auth = await gh(['auth', 'status']);
    if (auth.code !== 0) stop(`the gh command is not installed or not signed in. Run gh auth login, then try again.\n${auth.out.trim()}`);
    await git(['fetch']);
  }
  const upstream = await git(['rev-parse', '--abbrev-ref', '@{u}']);
  if (upstream.code === 0) {
    const behind = Number((await git(['rev-list', '--count', 'HEAD..@{u}'])).out.trim() || 0);
    if (behind > 0) {
      console.log(`Your branch is ${behind} commit${behind === 1 ? '' : 's'} behind ${upstream.out.trim()}. Pulling first.`);
      const pull = await change('git', ['pull', '--ff-only'], { stream: true });
      if (pull.code !== 0) stop('git pull did not work, so nothing was shipped. Fix that and run npm run ship again.');
    }
  }

  // 2. Branch
  let createdBranch = false;
  if (branch === 'main') {
    const slug = message.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
    if (!slug) stop('the message has no letters or numbers to build a branch name from.');
    branch = `change/${slug}`;
    console.log(`You are on main, so this goes on a new branch: ${branch}`);
    const made = await change('git', ['checkout', '-b', branch]);
    if (made.code !== 0) stop(`could not create the branch ${branch}.\n${made.out.trim()}`);
    createdBranch = true;
  } else {
    console.log(`Using the current branch: ${branch}`);
  }

  // 3. List and confirm
  console.log(`\n${files.length} file${files.length === 1 ? '' : 's'} changed: ${files.join(', ')}`);
  const refused = files.map((f) => [f, refusalFor(f)]).filter(([, why]) => why);
  if (refused.length) {
    const lines = refused.map(([f, why]) => `  ${f} ${why}`).join('\n');
    if (createdBranch) await undoBranch(branch);
    stop(`these files will not be shipped:\n${lines}\nRemove them or add them to .gitignore, then run npm run ship again.`);
  }
  if (DRY) {
    console.log('  would ask: Ship these? (y/n)' + (YES ? ' (skipped by --yes)' : ''));
  } else if (!YES) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question('Ship these? (y/n) ').catch(() => '')).trim().toLowerCase();
    rl.close();
    if (answer !== 'y' && answer !== 'yes') {
      if (createdBranch) await undoBranch(branch);
      stop('you chose not to ship. Nothing was committed or pushed.');
    }
  }

  // 4. Check
  console.log('\nRunning npm run check ...');
  if (DRY) {
    console.log('  would run: npm run check (stops here unless the overall result is pass)');
  } else {
    const check = await run('npm', ['run', 'check']);
    const verdict = checkVerdict(check.out);
    if (verdict !== 'pass') {
      console.log(checkSummary(check.out));
      stop(`npm run check says ${verdict}, so nothing left this computer. Run npm run check to see the details.`);
    }
    console.log(checkSummary(check.out));
  }

  // 5. Commit and push
  console.log('\nCommitting and pushing ...');
  const added = await change('git', ['add', '-A']);
  if (added.code !== 0) stop(`git add did not work.\n${added.out.trim()}`);
  const committed = await change('git', ['commit', '-m', message]);
  if (committed.code !== 0) stop(`git commit did not work.\n${committed.out.trim()}`);
  const pushed = await change('git', ['push', '-u', 'origin', branch], { stream: true });
  if (pushed.code !== 0) stop('git push did not work. The commit is saved on this branch; run npm run ship again once it is fixed.');

  // 6. Pull request and auto-merge
  console.log('\nOpening the pull request ...');
  let prRef = branch;
  if (DRY) {
    console.log('  would run: gh pr view (if a pull request already exists for this branch it is reused)');
    await change('gh', ['pr', 'create', '--fill']);
    await change('gh', ['pr', 'merge', '--auto', '--squash', '--delete-branch']);
  } else {
    const existing = await gh(['pr', 'view', branch, '--json', 'url,state', '--jq', 'select(.state=="OPEN") | .url']);
    if (existing.code === 0 && existing.out.trim()) {
      prRef = existing.out.trim();
      console.log(`A pull request is already open: ${prRef}`);
    } else {
      const created = await gh(['pr', 'create', '--fill']);
      if (created.code !== 0) stop(`gh could not create the pull request.\n${created.out.trim()}`);
      prRef = created.out.trim().split('\n').pop().trim();
      console.log(`Pull request: ${prRef}`);
    }
    const merge = await gh(['pr', 'merge', prRef, '--auto', '--squash', '--delete-branch']);
    if (merge.code !== 0) {
      if (/auto.?merge is not allowed/i.test(merge.out)) {
        stop(`auto-merge is switched off. In your repository open Settings > General > Pull Requests and tick Allow auto-merge: ${SETTINGS_URL}`);
      }
      stop(`gh could not turn on auto-merge. The pull request is open: ${prRef}\n${merge.out.trim()}`);
    }
  }

  // 7. Watch the checks
  console.log('\nWatching the checks ...');
  if (DRY) {
    console.log('  would run: gh pr checks --watch');
    console.log('  would, if every check is pass: wait for the merge, then run git checkout main and git pull');
    console.log('  would, if a check is fail or not-checked: run gh pr merge --disable-auto, keep the branch and pull request, and name the check');
    console.log(`  would print: ${SUCCESS_LINE}`);
    return;
  }
  let watched;
  for (let attempt = 0; attempt < 6; attempt++) {
    watched = await gh(['pr', 'checks', prRef, '--watch'], { stream: true });
    if (!/no checks reported/i.test(watched.out)) break;
    await sleep(5000); // GitHub needs a moment to register the checks on a new pull request
  }
  const list = await gh(['pr', 'checks', prRef, '--json', 'name,bucket,link']);
  let checks = [];
  try { checks = JSON.parse(list.out); } catch { /* handled below as not-checked */ }
  const word = { pass: 'pass', fail: 'fail', cancel: 'fail', pending: 'not-checked', skipping: 'not-checked' };
  const results = checks.map((c) => ({ ...c, result: word[c.bucket] ?? 'not-checked' }));
  if (results.length === 0) results.push({ name: 'pull request checks', result: 'not-checked', link: '' });

  console.log('\ncheck summary');
  for (const r of results) console.log(`  ${r.result.padEnd(11)} ${r.name}`);
  const notPass = results.filter((r) => r.result !== 'pass');

  if (notPass.length) {
    await gh(['pr', 'merge', prRef, '--disable-auto']);
    const names = notPass.map((r) => `${r.name} (${r.result})`).join(', ');
    console.log(`\nCheck not passing: ${names}`);
    const fix = await oneLineFix(notPass);
    if (fix) console.log(`Fix: ${fix}`);
    console.log(`The branch ${branch} and the pull request ${prRef} are still there.`);
    console.log(RETRY_LINE);
    stop(`a check did not pass, so auto-merge is off and nothing was merged.`);
  }

  // 8. Wait for the merge, return to main
  console.log('\nAll checks pass. Waiting for the merge ...');
  let merged = false;
  for (let i = 0; i < 60 && !merged; i++) {
    const state = await gh(['pr', 'view', prRef, '--json', 'state', '--jq', '.state']);
    merged = state.out.trim() === 'MERGED';
    if (!merged) await sleep(5000);
  }
  if (!merged) stop(`all checks pass but the merge has not finished. Look at ${prRef}; it will merge by itself when GitHub is ready.`);
  const back = await git(['checkout', 'main']);
  if (back.code !== 0) stop(`the change is merged, but git could not switch to main.\n${back.out.trim()}`);
  const pulled = await git(['pull', '--ff-only']);
  if (pulled.code !== 0) stop(`the change is merged, but git pull on main did not work.\n${pulled.out.trim()}`);
  if (branch !== 'main') await git(['branch', '-D', branch]);
  console.log(SUCCESS_LINE);
}

// Puts the working tree back on main and removes the empty branch this run created.
async function undoBranch(name) {
  await git(['checkout', 'main']);
  await git(['branch', '-d', name]);
}

// Best effort: the first line in the failing job's log that reads like advice.
async function oneLineFix(failed) {
  for (const c of failed) {
    const runId = c.link?.match(/\/runs\/(\d+)/)?.[1];
    if (!runId) continue;
    const log = await gh(['run', 'view', runId, '--log-failed']);
    const line = log.out.split('\n')
      .map((l) => l.replace(/^.*?\d{4}-\d\d-\d\dT[\d:.]+Z\s*/, '').trim())
      .find((l) => /^(fix|hint|try|run)\b|\b(fix:|hint:|to fix)\b/i.test(l));
    if (line) return line;
  }
  return null;
}

main().catch((err) => stop(`unexpected problem: ${err.message}`));
