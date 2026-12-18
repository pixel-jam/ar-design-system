// Reads the BUILT tokens (packages/tokens/dist/tokens.css, written by Terrazzo) and turns them
// into data for the Foundations pages. Nothing here is hand-copied from the token sources, so
// the docs cannot drift from what the build produced. Run `npm run tokens:build` first
// (the root docs:dev and docs:build scripts do this for you).
import css from '@ar/tokens/tokens.css?raw';
import pairsFile from '../../../../tokens/contrast-pairs.json';

export type Theme = 'light' | 'dark';
type Decl = { value: string; description?: string };

const PREFIX = '--ar-';

/** Parse `--name: value;` declarations, keeping the `/* description *\/` comment above each one. */
function parseBody(body: string): Map<string, Decl> {
  const out = new Map<string, Decl>();
  let description: string | undefined;
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    const comment = /^\/\*\s*(.*?)\s*\*\/$/.exec(line);
    if (comment) { description = comment[1]; continue; }
    const decl = /^(--[\w-]+):\s*(.+);$/.exec(line);
    if (decl) { out.set(decl[1], { value: decl[2], description }); description = undefined; }
  }
  return out;
}

const light = new Map<string, Decl>(); // :root + [data-theme="light"]: primitives and light roles
const dark = new Map<string, Decl>();  // [data-theme="dark"]: dark roles only
for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const target = selector.includes('data-theme="dark"') ? dark : light;
  for (const [k, v] of parseBody(body)) target.set(k, v);
}
if (!light.size || !dark.size) throw new Error('tokens.css has no light or dark block. Run npm run tokens:build.');

const roleNames = new Set(dark.keys()); // every semantic role is defined in both themes

/** Follow var(--x) chains to a final value for the given theme. */
function resolve(name: string, theme: Theme): string {
  const decl = (theme === 'dark' ? dark.get(name) : undefined) ?? light.get(name);
  if (!decl) throw new Error(`${name} does not exist in the built tokens`);
  const alias = /^var\((--[\w-]+)\)$/.exec(decl.value);
  return alias ? resolve(alias[1], theme) : decl.value;
}

/** Terrazzo writes shorthand hex (#fff); expand it so every colour is #rrggbb. */
const fullHex = (value: string, name: string) => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (!m) throw new Error(`${name} resolved to "${value}", which is not a hex colour`);
  const h = m[1].toLowerCase();
  return `#${h.length === 3 ? [...h].map((c) => c + c).join('') : h}`;
};

const aliasOf = (name: string, theme: Theme) => {
  const decl = (theme === 'dark' ? dark.get(name) : undefined) ?? light.get(name);
  return /^var\((--[\w-]+)\)$/.exec(decl?.value ?? '')?.[1];
};

// ---------- contrast (WCAG 2.x) ----------
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** One entry of tokens/contrast-pairs.json: roles are written without the `color.` prefix. */
type ContrastPair = { foreground: string; background: string; min: number };
const pairs: ContrastPair[] = pairsFile.pairs;
const cssName = (role: string) => `${PREFIX}color-${role.replace(/\./g, '-')}`;

/**
 * What each colour role is measured against, and the minimum that applies (null = ratio only).
 * Read from tokens/contrast-pairs.json, the same list Terrazzo and the rulebook lint use.
 *  - A role that is the foreground of a pair uses the first pair listed for it.
 *  - A role that is the background of one pair only (a button or feedback fill) uses that pair.
 *  - A role that is the background of several pairs (a surface) is shown against the first, ratio only.
 *  - A feedback border (no pair) is shown against its own foreground, ratio only, as it always was.
 *  - Any other role in no pair is shown against the page surface, ratio only.
 */
function counterpart(role: string): { against: string; min: number | null } {
  const asForeground = pairs.filter((p) => cssName(p.foreground) === role);
  if (asForeground.length) return { against: cssName(asForeground[0].background), min: asForeground[0].min };
  const asBackground = pairs.filter((p) => cssName(p.background) === role);
  if (asBackground.length === 1) return { against: cssName(asBackground[0].foreground), min: asBackground[0].min };
  if (asBackground.length) return { against: cssName(asBackground[0].foreground), min: null };
  const fb = /^--ar-color-feedback-(\w+)-border$/.exec(role);
  if (fb) return { against: `${PREFIX}color-feedback-${fb[1]}-foreground`, min: null };
  return { against: `${PREFIX}color-surface-page`, min: null };
}

export type ThemeValue = {
  hex: string;
  alias?: string;
  ratio: number;
  min: number | null;
  status: 'pass' | 'fail' | null;
};
export type ColourToken = {
  name: string;
  group: string;
  description?: string;
  against: string;
  light: ThemeValue;
  dark: ThemeValue;
};

const themeValue = (name: string, theme: Theme, against: string, min: number | null): ThemeValue => {
  const hex = fullHex(resolve(name, theme), name);
  const ratio = contrast(hex, fullHex(resolve(against, theme), against));
  return { hex, alias: aliasOf(name, theme), ratio, min, status: min === null ? null : ratio >= min ? 'pass' : 'fail' };
};

const colourNames = [...light.keys()].filter((k) => k.startsWith(`${PREFIX}color-`));
const GROUP_ORDER = ['text', 'surface', 'border', 'action', 'focus', 'feedback'];

/** Tier 2 roles with light and dark values and the contrast against their counterpart. */
export function colourRoles(): { group: string; tokens: ColourToken[] }[] {
  const roles = colourNames.filter((n) => roleNames.has(n)).map((name): ColourToken => {
    const { against, min } = counterpart(name);
    return {
      name,
      group: name.slice(`${PREFIX}color-`.length).split('-')[0],
      description: dark.get(name)?.description ?? light.get(name)?.description,
      against,
      light: themeValue(name, 'light', against, min),
      dark: themeValue(name, 'dark', against, min),
    };
  });
  return GROUP_ORDER.map((group) => ({ group, tokens: roles.filter((t) => t.group === group) }))
    .filter((g) => g.tokens.length);
}

/** Tier 1 colour scales, each swatch measured against the page surface in both themes. */
export function colourScales(): { scale: string; tokens: ColourToken[] }[] {
  const against = `${PREFIX}color-surface-page`;
  const prims = colourNames.filter((n) => !roleNames.has(n)).map((name): ColourToken => ({
    name,
    group: name.slice(`${PREFIX}color-`.length).split('-')[0],
    description: light.get(name)?.description,
    against,
    light: themeValue(name, 'light', against, null),
    dark: themeValue(name, 'dark', against, null),
  }));
  const scales = [...new Set(prims.map((t) => t.group))];
  return scales.map((scale) => ({ scale, tokens: prims.filter((t) => t.group === scale) }));
}

// ---------- non-colour scales ----------
const byPrefix = (prefix: string) => [...light.entries()]
  .filter(([k]) => k.startsWith(`${PREFIX}${prefix}-`))
  .map(([name, d]) => ({ name, value: resolve(name, 'light'), description: d.description }));

const num = (s: string) => parseFloat(s);
const tail = (name: string, prefix: string) => name.slice(`${PREFIX}${prefix}-`.length);

export const spacing = () => byPrefix('spacing').sort((a, b) => num(tail(a.name, 'spacing')) - num(tail(b.name, 'spacing')));
export const radius = () => byPrefix('radius').sort((a, b) => num(a.value) - num(b.value));
export const fontSizes = () => byPrefix('font-size').sort((a, b) => num(a.value) - num(b.value));
export const fontFamilies = () => byPrefix('font-family');
export const fontWeights = () => byPrefix('font-weight').sort((a, b) => num(a.value) - num(b.value));
export const lineHeights = () => byPrefix('line-height').sort((a, b) => num(a.value) - num(b.value));
export const durations = () => byPrefix('duration').sort((a, b) => num(a.value) - num(b.value));

export const ratioText = (r: number) => `${r.toFixed(2)}:1`;
export const shortName = (name: string) => name.slice(PREFIX.length);
