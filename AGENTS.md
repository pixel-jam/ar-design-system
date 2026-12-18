# AGENTS.md

Rules for any AI agent (and any human) working in this repository.
If a rule here conflicts with something else, this file wins.

## 1. Source of truth

- This repository is the single source of truth for the AR Design System.
- If something in Figma, docs, chat or memory disagrees with the repository, the repository is right.
  Report the difference; do not silently "fix" the repository to match an outside source.
- Read these first: `AGENTS.md`, `DECISIONS.md` (answers the owner has given) and
  `GAPS.md` (open questions).

## 2. Tokens

### Three tiers

| Tier | Name      | May contain                     |
|------|-----------|---------------------------------|
| 1    | Primitive | Raw values (hex, px, ms, etc.)  |
| 2    | Semantic  | Aliases to **primitives** only  |
| 3    | Component | Aliases to **semantic** only    |

- Semantic tokens may only alias primitive tokens.
- Component tokens may only alias semantic tokens.
- No tier may skip a level or point upward.

### Format and naming

- Tokens use the **DTCG 2025.10** format (Design Tokens Community Group).
- CSS custom properties use the `--ar-` prefix, e.g. `--ar-color-primary`.

### No raw values outside tier 1

- Never write raw values (hex colours, `px`, `rem`, raw numbers for spacing/size, etc.)
  anywhere except tier 1 primitive tokens.
- Everywhere else, reference a token.

## 3. Files you must not edit

- Never edit generated files. Change the source and regenerate instead.
- Never edit anything in `reports/`. Reports are produced by tooling only.

## 4. Secrets

- This repository is **public**. Never commit secrets: API keys, tokens, passwords,
  private URLs, `.env` files or credentials of any kind.

## 5. Workflow

- Always work on a branch. Never push to `main`.
- Every change goes through a pull request.
- The way to share a change is `npm run ship -- "Message"`. It makes the branch, runs the
  check, commits, pushes, opens the pull request and merges it once the checks pass.
- Run `npm run check` before proposing a change, and report its result.

## 6. Result vocabulary

When reporting the outcome of any check, use only these words:

| Result        | Meaning                                                 |
|---------------|---------------------------------------------------------|
| `pass`        | Checked and correct.                                    |
| `fail`        | Checked and wrong.                                      |
| `drift`       | Two sources that should match no longer do.             |
| `gap`         | Something expected is missing.                          |
| `not-checked` | Not verified (say why).                                 |

Do not use other words such as "ok", "warning" or "probably fine".

## 7. Components

1. **Contract first.** Do not write component code until `contracts/components/` has a contract for it.
2. **Obey the contract.** Change only what the contract's `agent.mayChange` lists. Never change what
   `agent.mustNotChange` lists. If code and contract disagree, the contract is right: report the
   difference; do not edit the contract to match the code.
3. **Build only what is listed as built.** Variants and states the contract lists as planned later are not built.
4. **Style only with `var(--ar-...)` custom properties.** No raw colours, sizes, durations or easings
   anywhere in component CSS or code. Layout spacing uses semantic spacing tokens.
5. **Component tokens alias semantic tokens only.**
6. **Never edit generated files**, including anything named `*.generated.*` and `packages/tokens/dist`.
7. **Unanswered questions go into `GAPS.md`.** Do not guess. A decision the owner has made is in `DECISIONS.md`.
8. **Report component checks with the five result words only** (section 6).
9. **Share changes with `npm run ship`** (section 5).
