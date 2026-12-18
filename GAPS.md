# GAPS.md

A log of open questions and unexpressed requirements. Its purpose is to stop AI agents inventing answers.

## What belongs here

Add an entry every time you build or rebuild something (a token, component, layout, docs page, script) and either:

- hit a question the build does not answer, for example focus order, error states, or what happens when a list comes back empty; or
- could not express something in the build that a full functional code spec would still need.

Write the gap as a question or a missing requirement. If the repository does not answer it, do not guess: log it and build only what is specified.

## What does not belong here

- Decisions, as if they were settled. Do not write a proposed answer into the entry. Only the person owning the design system resolves a gap.
- A roadmap, to-do list or wish list.
- A changelog. Git history is the changelog.
- Rules for how to work in this repository. Those live in `AGENTS.md`.

## How to add an entry

Append to the end of the Entries section. Never renumber or delete entries. Use the next free `GAP-NNN` number and copy this block exactly:

```md
### GAP-NNN: short title

- **Date:** YYYY-MM-DD
- **Built:** what was being built or rebuilt (name the file, token or commit)
- **Gap:** the question, or the requirement that could not be expressed
- **Why the build could not settle it:** what the code, tokens or docs do not say
- **Status:** open
```

To close an entry, change only its Status line to `resolved (YYYY-MM-DD): how it was resolved and where the answer now lives`. Leave the rest of the entry as it was.

## Entries

### GAP-001: Intended ceiling and ratio of the radius scale

- **Date:** 2026-12-09
- **Built:** `tokens/primitives/radius.json`. The scale was first built as none, sm, md, lg, xl, full. `xxl` and `xxxl` were added afterwards in commit 1d2da0d (docs radius work), then renamed `2xl` and `3xl` in 2a73c51.
- **Gap:** What is the radius scale meant to cover, where does it stop, and what rule sets the step between values (currently 0, 2, 4, 8, 12, 16, 20, then `full`)?
- **Why the build could not settle it:** The values were chosen by hand and extended after the fact. No file states a ratio, a maximum, or which sizes any component is meant to use. Nothing in the repo would flag a missing or surplus step.
- **Status:** open

### GAP-002: Contrast is checked by two tools that cover different things

- **Date:** 2026-12-09
- **Built:** `terrazzo.config.js` (`a11y/min-contrast`) and `scripts/tokens-lint.mjs` rule 9, both run by `npm run check`.
- **Gap:** Which tool is the authority for contrast in each theme, and should the pairs be defined in one place?
- **Why the build could not settle it:** Terrazzo's `tz check` is described in `scripts/check.mjs` as measuring the default (light) theme only, and its pair list has no border or focus pairs. The rulebook lint measures both themes and adds `border.strong` and `focus.ring` at 3:1. Dark text contrast therefore rests on the hand-written lint. The two pair lists are maintained separately, so they can drift. `apps/docs/src/lib/tokens.ts` (`counterpart`) holds a third copy of which role is measured against which.
- **Status:** resolved (2026-12-18): the pairs now live once, in `tokens/contrast-pairs.json`, read by `terrazzo.config.js` (pairs at 4.5:1, default theme), `scripts/tokens-lint.mjs` (all pairs, light and dark) and `apps/docs/src/lib/tokens.ts` (counterpart per role). Authority: Terrazzo for text in the default theme, the rulebook lint for text and 3:1 pairs in both themes, so dark text contrast is checked by the lint only.

### GAP-003: Docs colour swatch card layout could only be specified through screenshots

- **Date:** 2026-12-09
- **Built:** `apps/docs/src/components/ColourSwatches.astro` and the "colour swatches" block of `apps/docs/src/styles/docs.css`, reworked in c891b6e.
- **Gap:** What are the layout requirements for a swatch card (name and description aligned to the top edge of the swatch, Value and Contrast aligned to its bottom edge, behaviour when text wraps onto several lines, behaviour when the card is narrow)? They are written down only as CSS comments.
- **Why the build could not settle it:** The requirements were settled by reviewing screenshots after the first builds, not from a written spec. The only record is the comment block above the swatch rules in `docs.css`. There is no visual or layout check, and nothing tells an agent rebuilding the card which behaviours are required and which are incidental.
- **Status:** open

### GAP-004: Docs-only sizes live outside the token tiers

- **Date:** 2026-12-09
- **Built:** `--docs-swatch-width`, `--docs-swatch-height` and `--docs-radius-box-size` in `apps/docs/src/styles/docs.css`. Each is `calc(var(--ar-spacing-1) * N)` (N = 25 and 20) so that no raw px appears.
- **Gap:** Where do sizes that no design token covers belong, such as a 100 px swatch width, an 80 px radius preview, and the multiples used in `calc(var(--ar-spacing-16) * N)` for grid columns?
- **Why the build could not settle it:** `AGENTS.md` and `tokens:lint` apply the no-raw-values rule to token JSON only. Nothing lints CSS or Astro files. The `--docs-*` properties are neither tier 1, 2 nor 3 tokens, and the multipliers are arbitrary. Related: there is no border-width or outline-width token, so `docs.css` uses the `thin` keyword for borders and `--ar-spacing-1` for the focus outline width and offset.
- **Status:** resolved (2026-12-18): `scripts/css-lint.mjs` (step `css lint` in `npm run check`) now lints `.css`, `.astro` and `.tsx` files for raw values and unknown `--ar-` names, including a token multiplied by a raw number. Sizes with a token use it (`--ar-spacing-20`, `--ar-spacing-16`). The five docs-only dimensions with no token (100, 128, 192, 256 and 512 px) are in `scripts/css-lint.allow.json` with the reason "docs-only layout dimension, no component uses it". Still open: the `thin` border keyword and the docs focus outline, which still use `--ar-spacing-1`.

### GAP-005: `docs:dev` and `docs:build` were stand-ins before the docs app existed

- **Date:** 2026-12-09
- **Built:** `package.json` scripts. They were placeholders that print "not implemented" and exit 1 from 6c79557 until 9afc9e6 replaced them.
- **Gap:** Is there a requirement for how the docs build is checked beyond running the build (for example, does it have to run in `npm run check`, and does it have to fail when `tokens.css` is stale or missing)?
- **Why the build could not settle it:** `npm run check` covers the token lints and `tz build` only. It does not build the docs app. `apps/docs/src/lib/tokens.ts` reads the git-ignored `packages/tokens/dist/tokens.css` and throws if it is absent, so docs correctness depends on a build step that `check` does not cover.
- **Status:** open

### GAP-006: No focus-state specification beyond a ring colour

- **Date:** 2026-12-09
- **Built:** `color.focus.ring` in `tokens/semantic/*.json`, and the focus style on the theme switch in `docs.css`.
- **Gap:** What is the full focus specification: indicator width, offset, shape (does it follow the element's radius?), when it shows (`:focus` or `:focus-visible`), and focus order and focus management for composite or overlay components?
- **Why the build could not settle it:** Only a colour exists. The docs theme switch borrows `--ar-spacing-1` for width and offset, which is not a stated rule. No component exists to define focus order.
- **Status:** resolved (2026-12-18) for the focus indicator: width and offset are `focus.ring-width` (2px) and `focus.ring-offset` (4px) in `tokens/semantic/shared.json`, the colour is `color.focus.ring`, and the ring follows the component radius (`shape.radius.*`) and shows on keyboard focus only (`:focus-visible`), as D-006 states. Still open: focus order and focus management for composite or overlay components.

### GAP-007: No error, empty, loading or disabled states are defined anywhere

- **Date:** 2026-12-09
- **Built:** `color.feedback.{success,warning,danger}` roles and `color.text.muted` (described as covering "disabled labels") in `tokens/semantic/*.json`.
- **Gap:** How is each of these states expressed: invalid input with its message, a list or table that comes back empty, loading, and disabled controls (background, border, text, pointer behaviour)? What do the feedback roles apply to?
- **Why the build could not settle it:** The tokens give feedback colours but no disabled fill or border roles. No component, pattern or docs page defines when or where the feedback colours are used. The `muted` description mentions disabled labels, but no contrast requirement or disabled rule exists.
- **Status:** resolved (2026-12-18) for disabled and error styling: disabled roles are `color.action.disabled.*` and `color.input.*-disabled` in `tokens/semantic/light.json` and `dark.json`, with the dashed border `shape.border-style.disabled` as the cue that is not colour alone; error roles are `color.text.error`, `color.input.border-invalid` and the `shape.border-width.emphasis` width, in the same files and `shared.json`. Still open: how empty and loading states are expressed (D-006 limits them to Card and Input; no tokens exist for them), disabled pointer behaviour, and what the `color.feedback.*` roles apply to.

### GAP-008: Motion has durations only

- **Date:** 2026-12-09
- **Built:** `tokens/primitives/motion.json` (`duration.instant`, `fast`, `normal`, `slow`, `slower`). The only consumer is `transition: background var(--ar-duration-fast)` in `docs.css`.
- **Gap:** What are the easing curves, which properties may animate, which duration applies to which kind of change, and how is `prefers-reduced-motion` handled?
- **Why the build could not settle it:** No easing tokens, motion roles (tier 2), or reduced-motion rule exist. The docs transition has no easing and no reduced-motion handling.
- **Status:** resolved (2026-12-18) for easing, duration roles and reduced motion: `motion.easing.{standard,enter,exit}` and `motion.duration.{feedback,transition,emphasis}` in `tokens/semantic/shared.json`; reduced motion is one rule, the `motion` modifier in `tokens/ar.resolver.json` with `tokens/semantic/motion-reduced.json`, built as a single `prefers-reduced-motion` block in `tokens.css`. Still open: which properties may animate, and the docs transition in `docs.css`, which still uses a primitive duration with no easing or reduced-motion handling.

### GAP-009: Semantic tier exists for colour only

- **Date:** 2026-12-09
- **Built:** `tokens/semantic/light.json` and `dark.json` contain only `color.*`. Spacing, radius, typography and motion exist as primitives. `docs.css` consumes primitives such as `--ar-spacing-3` and `--ar-radius-lg` directly.
- **Gap:** Do spacing, radius, type and motion get semantic roles (tier 2), and may components or docs use tier 1 primitives directly for those categories?
- **Why the build could not settle it:** `AGENTS.md` says semantic tokens alias primitives and component tokens alias semantic tokens, but no semantic role exists for these categories, so a tier-3 component token cannot alias one. `tokens/components/` does not exist, so the component-tier lint rule currently reports `not-checked`.
- **Status:** resolved (2026-12-18) for the roles: semantic roles now exist for spacing (`space.gap.*`, `space.inset.*`), radius (`shape.radius.*`), type (`type.*`) and motion (`motion.*`) in `tokens/semantic/shared.json`, so component tokens can alias them. Still open: whether `docs.css` and the docs app may keep using tier 1 primitives directly.

### GAP-010: Typography is a set of separate primitives with no composed styles

- **Date:** 2026-12-09
- **Built:** `tokens/primitives/typography.json` (font-family, font-size, font-weight, line-height) and `TypeScale.astro`.
- **Gap:** Which size, weight and line height go together for each text role (body, caption, headings)? Why are font sizes in `rem` while spacing and radius are in `px`? Is the system font stack final, and is a web font expected?
- **Why the build could not settle it:** The tokens are independent lists, and no composite or role ties them together. `docs.css` pairs them by hand (for example, `--sl-text-h1` to `font-size-4xl`). The unit difference is visible in the JSON but never explained.
- **Status:** resolved (2026-12-18) for how size, weight and line height go together: the roles `type.body.{md,sm}`, `type.caption`, `type.label` and `type.heading.{1,2,3,4}` (each with `font-size`, `font-weight`, `line-height`) and `type.family.{sans,mono}` in `tokens/semantic/shared.json`. Still open: why font sizes are in rem while spacing and radius are in px, and whether the system font stack is final or a web font is expected.

### GAP-011: Initial theme selection and persistence are unspecified

- **Date:** 2026-12-09
- **Built:** `packages/tokens/dist/tokens.css` (light on `:root` and `[data-theme="light"]`, dark only on `[data-theme="dark"]`) and `apps/docs/src/components/ThemeSwitch.astro`.
- **Gap:** Which theme applies when no choice has been made: the resolver's default (light), the operating system preference, or something else? Does the token package set `data-theme` itself or leave that to the consumer?
- **Why the build could not settle it:** The generated CSS has no `prefers-color-scheme` rule. The switch reads and writes Starlight's `starlight-theme` localStorage key and treats any value other than `light` as dark. That key and behaviour belong to the docs app, so nothing defines the behaviour for other consumers of `@ar/tokens`.
- **Status:** open

### GAP-012: No component contracts, no layout tokens, no brand variants

- **Date:** 2026-12-09
- **Built:** The repository skeleton: `contracts/schemas/.gitkeep`, `tokens/brands/core/.gitkeep`, and a `brand` modifier in `tokens/ar.resolver.json` whose only context, `core`, is empty.
- **Gap:** What is a component contract (props, states, slots, keyboard behaviour, accessibility requirements), what format does it use, and where does it live? What are the breakpoints, container widths, elevation, z-index and icon sizing rules? What does a second brand override?
- **Why the build could not settle it:** None of these exist yet. `contracts/schemas/` is empty, no components exist, and the docs layout uses Starlight's own breakpoints, with swatch cards stating "no breakpoint is used" in a CSS comment.
- **Status:** resolved (2026-12-18) for icon sizes only: `size.icon.{sm,md,lg}` (16, 20, 24 px, aliasing spacing) in `tokens/semantic/shared.json`. Still open: everything else in the Gap line.

### GAP-013: The playbook's deploy-docs workflow cannot be written as specified for this repository

- **Date:** 2026-12-10
- **Built:** `.github/workflows/check.yml` (Step 18 of the Phase 1 playbook). `.github/workflows/deploy-docs.yml` was not written.
- **Gap:** How should `deploy-docs.yml` run `withastro/action` with `path: apps/docs`, given that the lockfile (`package-lock.json`) and the token build (`npm run tokens:build`, which `docs:build` runs first) are at the repository root, not in `apps/docs`?
- **Why the build could not settle it:** The action's own `action.yml` looks for a lockfile in `path` and stops with "No lockfile found" if there is none, and it runs the install and `npm run build` from `path`. In `apps/docs` that build is `astro build`, which does not build `packages/tokens/dist/tokens.css` first, and `apps/docs/src/lib/tokens.ts` throws without it. The playbook specifies `path apps/docs` and gives no way to reconcile this. Choosing between `path: .` with a build command, an explicit `package-manager` input, or a different deploy workflow is a decision for the person owning the design system. Not verified against a real GitHub run.
- **Status:** resolved (2026-12-10): Attila chose `path: .` with build command `npm run docs:build` and `out-dir: apps/docs/dist`; written in `.github/workflows/deploy-docs.yml`. Not yet run on GitHub.

### GAP-014: How a contract names its component tokens, and whether they are checked

- **Date:** 2026-12-17
- **Built:** `contracts/schemas/component.schema.json` (field `tokens`) and `scripts/contracts-lint.mjs`.
- **Gap:** In what form does a contract list its component tokens (D-004 says only "tokens"), and must `contracts:lint` confirm that each listed token exists in `tokens/components/` and in `packages/tokens/dist/tokens.css`?
- **Why the build could not settle it:** `tokens/components/` does not exist yet, so there is no example of a component token name. The schema accepts a CSS custom property name such as `--ar-button-primary-background` (pattern `^--ar-[a-z0-9]+(-[a-z0-9]+)*$`) and checks only the format, not that the token exists. The same applies to `accessibility.wcag`, which accepts any criterion number without naming a WCAG version.
- **Status:** open
