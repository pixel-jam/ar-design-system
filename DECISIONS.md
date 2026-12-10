# DECISIONS.md

Answers the project owner has given, recorded so no agent has to guess.
Only the owner adds entries.

## Entries

### D-001: Components are React with TypeScript, styled by plain CSS

- **Date:** 2026-12-10
- **Decision:** Components are React with TypeScript, styled by plain CSS files that use only `--ar-` tokens. The contract is framework-neutral and the CSS uses class names and data attributes, so other front ends can reuse the same stylesheet later.
- **Approved by:** Attila

### D-002: Users of the components are unknown for now

- **Date:** 2026-12-10
- **Decision:** Who will use the components is unknown for now. The system must be able to adapt to any project's front end later.
- **Approved by:** Attila

### D-003: Six components, in a fixed order

- **Date:** 2026-12-10
- **Decision:** Six components, built in this order: Text, Icon, Button (primary and secondary only), Link, Card, Input (single-line text field only). Stack is not a component: layout is plain CSS that uses semantic spacing tokens. Variants planned for later are listed in each contract and not built.
- **Approved by:** Attila

### D-004: Contracts are JSON files validated by a schema

- **Date:** 2026-12-10
- **Decision:** Contracts are one JSON file per component in `contracts/components/`, validated by a schema in `contracts/schemas/`. Fields: purpose, parts, props, states, tokens, keyboard behaviour, accessibility requirements, what an agent may change, what it must not change, variants built now and planned later, and error messages that name the fix.
- **Approved by:** Attila

### D-005: The semantic tier grows only by the roles the six components need

- **Date:** 2026-12-10
- **Decision:** The semantic token tier grows beyond colour, but only by the roles the six components need. Component tokens alias semantic tokens only.
- **Approved by:** Attila

### D-006: State policy

- **Date:** 2026-12-10
- **Decision:** Default is the base look. Hover and pressed apply to Button and Link and never carry meaning alone. Selected is not built. Focus shows only on keyboard focus (`focus-visible`), in the colour `color.focus.ring`, with width and offset as tokens, following the component radius. Disabled and error each need a cue that is not colour alone. Empty and loading are defined for Card and Input only. Motion gets easing tokens, and when the Mac setting Reduce motion is on, durations collapse to instant through one rule.
- **Approved by:** Attila

### D-007: Where checks run

- **Date:** 2026-12-10
- **Decision:** Fast checks run in `npm run check` on the Mac. Real-browser accessibility tests run on GitHub only.
- **Approved by:** Attila

### D-008: No publishing in Phase 2

- **Date:** 2026-12-10
- **Decision:** Packages are not published in Phase 2. `@ar/components` is a private workspace package.
- **Approved by:** Attila

### D-009: `npm run ship` comes first

- **Date:** 2026-12-10
- **Decision:** `npm run ship` is built first, before any component work.
- **Approved by:** Attila

### D-010: Icons are plain SVG files in `icons/`

- **Date:** 2026-12-10
- **Decision:** Icons live as plain SVG files in an `icons/` folder, which is the single source of truth. They are added by hand or imported with one command from an external library. Both routes use the same cleanup and the same check, and the source and licence of each icon are recorded.
- **Approved by:** Attila
