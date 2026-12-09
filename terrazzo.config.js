// Terrazzo config: reads the resolver, lints the tokens, writes --ar- CSS variables.
// Run with: npx tz check   (lint)   or   npx tz build   (lint + build)
import { defineConfig } from '@terrazzo/cli';
import css from '@terrazzo/plugin-css';

// Every text-on-surface pair, checked at WCAG AA (4.5:1).
const surfaces = ['surface.page', 'surface.raised', 'surface.subtle'];
const pairs = [
  ...['text.primary', 'text.secondary', 'text.muted', 'text.link'].flatMap((fg) =>
    surfaces.map((bg) => ({ foreground: `color.${fg}`, background: `color.${bg}` }))),
  { foreground: 'color.text.inverse', background: 'color.surface.inverse' },
  ...['background', 'background-hover', 'background-active'].flatMap((state) => [
    { foreground: 'color.action.primary.foreground', background: `color.action.primary.${state}` },
    { foreground: 'color.action.secondary.foreground', background: `color.action.secondary.${state}` },
  ]),
  ...['success', 'warning', 'danger'].map((kind) => ({
    foreground: `color.feedback.${kind}.foreground`, background: `color.feedback.${kind}.background` })),
];

// Tier 1 primitives hold raw values and are self-describing; descriptions are required on tier 2 roles.
const primitiveIds = [
  'color.white', 'color.black', 'color.neutral.*', 'color.accent.*', 'color.green.*', 'color.amber.*', 'color.red.*',
  'spacing.*', 'radius.*', 'font-family.*', 'font-size.*', 'font-weight.*', 'line-height.*', 'duration.*',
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
          exclude: primitiveIds,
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
