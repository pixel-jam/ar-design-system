---
name: ship
description: Share a change from this repository by running npm run ship. Use when the user asks to ship, share, publish, open a pull request for, or merge their change. Also use to explain any "Stopped:" message from npm run ship.
---

# Ship a change

`npm run ship` is the only way to share a change in this repository (AGENTS.md section 5).
It creates a branch if you are on main, runs `npm run check`, commits, pushes, opens a pull
request, turns on auto-merge, watches the checks, and returns to main once the change is merged.

## How to run it

1. Make sure the user has said what to call the change. The message becomes the commit
   message and the pull request title. If they have not, ask for one short sentence.
2. Preview first when anything is unclear: `npm run ship -- "Message" --dry-run`.
   It prints every step and changes nothing.
3. Shipping sends work outside this computer, so confirm with the user before the real run
   unless they have already told you to ship. Then run `npm run ship -- "Message"`.
   The script asks `Ship these? (y/n)`. Add `--yes` only when the user has already approved
   the list of files.
4. The checks can take a few minutes. Do not stop the script while it is watching them.
5. Report the outcome in the result words from AGENTS.md: `pass`, `fail`, `drift`, `gap`,
   `not-checked`. Never say "ok" or "warning". `not-checked` is a stop, never a pass.

Success ends with exactly: `Shipped: main now has your change. Docs update in about 2 minutes.`

## Explaining each `Stopped:` message

Say what happened in plain words, say whether anything left the computer, and give the next step.

| Message starts with | What it means | What to tell the user / do next |
|---|---|---|
| `Stopped: no message` | No change message was given. | Ask for one short sentence and run again. |
| `Stopped: nothing has changed` | There are no edited, new or deleted files. | Nothing to share. Make the change first. |
| `Stopped: this folder is not a git repository` | The script ran in the wrong folder. | Open the project folder and run it there. |
| `Stopped: git is not on a branch` | Git is in a detached state. | Switch to a branch (or main) and run again. |
| `Stopped: the gh command is not installed or not signed in` | The GitHub tool is missing or logged out. Nothing was changed. | Install gh, or ask the user to run `gh auth login`, then run again. |
| `Stopped: git pull did not work` | The branch was behind GitHub and updating it failed, often because their edits clash with newer ones. | Nothing was shipped. Look at the git message above it, resolve the clash, run again. |
| `Stopped: these files will not be shipped` | A changed file looks like a secret (a `.env`, key or credentials file) or is generated (`reports/`, `dist/`). The repository is public, so these must never be committed. | Nothing left the computer. Remove or ignore the listed files; for generated files change the source and rebuild. Then run again. |
| `Stopped: you chose not to ship` | The user answered no. | Nothing was committed or pushed. Any empty branch the script made was removed. |
| `Stopped: npm run check says fail` (or `not-checked`) | The local checks found a problem, or could not run. | Nothing left the computer. Show the check summary, fix the failing step (run `npm run check` for the detail), run again. |
| `Stopped: git add`, `git commit` or `git push did not work` | Saving or uploading the change failed. | Show git's message. A failed push keeps the commit on the branch; run again after fixing it. |
| `Stopped: gh could not create the pull request` | GitHub refused to open the pull request. | The branch is already pushed. Show gh's message; fix it and run again. |
| `Stopped: auto-merge is switched off` | The repository setting that lets GitHub merge by itself is off. The pull request is open but will not merge on its own. | In the repository open Settings > General > Pull Requests, tick Allow auto-merge (https://github.com/pixel-jam/ar-design-system/settings), then run ship again. Only the user can change this setting. |
| `Stopped: gh could not turn on auto-merge` | GitHub refused auto-merge for another reason. | Show gh's message; the pull request is open. |
| `Stopped: a check did not pass` | A check on GitHub is `fail` or `not-checked`. Auto-merge was turned off; the branch and pull request were kept. The lines above name the check and, if the log had one, a one-line fix. | Do what the script says: fix the failing check on this branch, then run `npm run ship` again. The second run reuses the open pull request. |
| `Stopped: all checks pass but the merge has not finished` | The checks passed; GitHub has not merged yet. | Auto-merge is still on and will finish. Look at the pull request link; then `git checkout main && git pull`. |
| `Stopped: the change is merged, but git ...` | The merge worked; only switching back to main failed. | The change is safe on GitHub. Fix the local git problem and run `git checkout main && git pull`. |
| `Stopped: unexpected problem` | Something the script did not plan for. | Show the message; do not retry blindly. |

## Never

- Never push to main or bypass `npm run ship` to share a change.
- Never use `--yes` to skip past a refused-files stop; fix the files instead.
- Never edit `reports/` or other generated files to make a stop go away.
