// Terrazzo config: reads the resolver, lints the tokens, writes --ar- CSS variables.
// Run with: npx tz check   (lint)   or   npx tz build   (lint + build)
import { readFileSync } from 'node:fs';
import { defineConfig } from '@terrazzo/cli';
import css from '@terrazzo/plugin-css';

// The contrast pairs live in tokens/contrast-pairs.json (one list for Terrazzo, the rulebook lint and the docs).
// Terrazzo checks WCAG AA text (4.5:1) in the default theme, so it takes the pairs whose min is 4.5.
// The 3:1 non-text pairs (borders, focus ring) are measured by scripts/tokens-lint.mjs, in both themes.
const contrastFile = JSON.parse(readFileSync(new URL('./tokens/contrast-pairs.json', import.meta.url), 'utf8'));
const pairs = contrastFile.pairs
  .filter((p) => p.min === 4.5)
  .map((p) => ({ foreground: `color.${p.foreground}`, background: `color.${p.background}` }));

// Tier 1 primitives hold raw values and are self-describing; descriptions are required on tier 2 roles.
// Tier 2 roles that are the same in every theme: written once on :root, not repeated for dark.
const sharedIds = ['focus.**', 'shape.**', 'size.**', 'space.**', 'type.**', 'motion.**'];

const primitiveIds = [
  'color.white', 'color.black', 'color.neutral.*', 'color.accent.*', 'color.green.*', 'color.amber.*', 'color.red.*',
  'spacing.*', 'radius.*', 'font-family.*', 'font-size.*', 'font-weight.*', 'line-height.*', 'duration.*',
  'border-width.*', 'border-style.*', 'easing.*',
];

export default defineConfig({
  tokens: ['./tokens/ar.resolver.json'],
  outDir: './packages/tokens/dist/',
  plugins: [
    css({
      filename: 'tokens.css',
      legacyHex: true,
      variableName: (token) => `--ar-${token.id.replace(/\./g, '-')}`,
      permutations: [
        {
          input: { theme: 'light' },
          prepare: (contents) => `:root,\n[data-theme="light"] {\n${contents}\n}`,
        },
        {
          input: { theme: 'dark' },
          prepare: (contents) => `[data-theme="dark"] {\n${contents}\n}`,
          // primitives are already defined on :root; dark only re-points the roles
          exclude: [...primitiveIds, ...sharedIds],
        },
        {
          // reduced motion: the three motion durations become instant, in one rule
          input: { theme: 'light', motion: 'reduced' },
          prepare: (contents) => `@media (prefers-reduced-motion: reduce) {\n:root,\n[data-theme] {\n${contents}\n}\n}`,
          include: ['motion.duration.*'],
        },
      ],
    }),
  ],
  lint: {
    rules: {
      'core/consistent-naming': ['error', { format: 'kebab-case' }],
      'core/descriptions': ['error', { ignore: primitiveIds }],
      'a11y/min-contrast': ['error', { level: 'AA', pairs }],
    },
  },
});
