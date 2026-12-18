// Tests for scripts/css-lint.mjs. Each test builds a throwaway repository layout in a temp folder
// with its own tokens.css, so nothing here reads or changes the real repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const lint = join(dirname(fileURLToPath(import.meta.url)), 'css-lint.mjs');

const TOKENS = `:root {
  --ar-spacing-4: 16px;
  --ar-color-neutral-900: #111;
  --ar-color-text-primary: var(--ar-color-neutral-900);
  --ar-space-gap-md: var(--ar-spacing-4);
  --ar-duration-fast: 100ms;
}
`;

function sandbox({ tokens = true, files = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'css-lint-test-'));
  if (tokens) {
    mkdirSync(join(dir, 'packages', 'tokens', 'dist'), { recursive: true });
    writeFileSync(join(dir, 'packages', 'tokens', 'dist', 'tokens.css'), TOKENS);
  }
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const run = () => {
    const r = spawnSync(process.execPath, [lint, '--root', dir, '--allow', join(dir, 'none.json')], { encoding: 'utf8' });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  return { dir, run, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('a file that uses only tokens passes', () => {
  const s = sandbox({ files: { 'packages/components/button/button.css':
    '/* 16px and #fff in a comment are ignored */\n.ar-button { color: var(--ar-color-text-primary); padding: var(--ar-space-gap-md); margin: 0; transition: background var(--ar-duration-fast); }\n' } });
  try {
    const { code, out } = s.run();
    assert.equal(code, 0, out);
    assert.match(out, /^pass\s+css lint/);
  } finally { s.cleanup(); }
});

test('a file with raw values and an unknown token fails, with file, line, text and a fix', () => {
  const s = sandbox({ files: { 'packages/components/button/button.css':
    '.ar-button {\n  color: #111111;\n  padding: 16px;\n  transition: all 200ms cubic-bezier(0, 0, 1, 1);\n  background: var(--ar-color-nope);\n  border-color: red;\n}\n' } });
  try {
    const { code, out } = s.run();
    assert.equal(code, 1, out);
    assert.match(out, /^fail\s+css lint/);
    assert.match(out, /button\.css:2\s+#111111\n\s+Use a token: color\.text\.primary is var\(--ar-color-text-primary\)/);
    assert.match(out, /button\.css:3\s+16px\n\s+Use a token: .*spacing\.4 is var\(--ar-spacing-4\)/);
    assert.match(out, /button\.css:4\s+200ms/);
    assert.match(out, /button\.css:4\s+cubic-bezier\(/);
    assert.match(out, /button\.css:5\s+--ar-color-nope\n\s+--ar-color-nope is not in/);
    assert.match(out, /button\.css:6\s+red/);
  } finally { s.cleanup(); }
});

test('in components, a primitive spacing token for layout fails and names the semantic one', () => {
  const s = sandbox({ files: { 'packages/components/card/card.css': '.ar-card { padding: var(--ar-spacing-4); }\n' } });
  try {
    const { code, out } = s.run();
    assert.equal(code, 1, out);
    assert.match(out, /Layout spacing must use a semantic spacing token\. Use space\.gap\.md is var\(--ar-space-gap-md\)/);
  } finally { s.cleanup(); }
});

test('a token multiplied by a raw number fails', () => {
  const s = sandbox({ files: { 'apps/docs/src/styles/docs.css': ':root { --docs-box: calc(var(--ar-spacing-4) * 7); }\n' } });
  try {
    const { code, out } = s.run();
    assert.equal(code, 1, out);
    assert.match(out, /docs\.css:1\s+var\(--ar-spacing-4\) \* 7/);
  } finally { s.cleanup(); }
});

test('without tokens.css the result is not-checked and says to run npm run tokens:build', () => {
  const s = sandbox({ tokens: false, files: { 'apps/docs/a.css': 'a { color: #fff; }\n' } });
  try {
    const { code, out } = s.run();
    assert.equal(code, 0, out);
    assert.match(out, /^not-checked\s+css lint/);
    assert.match(out, /npm run tokens:build/);
  } finally { s.cleanup(); }
});
