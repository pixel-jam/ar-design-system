// How npm run check turns one step's output into a status, and the steps into an overall result.
// Kept apart from check.mjs so scripts/check-status.test.mjs can test it without running the checks.
//
// Steps whose output has several rules (rulebook lint) or an "empty" case (contracts lint) print
// not-checked lines in full, but the step itself is pass when nothing failed. An empty
// contracts/components/ is such a case, the same as component-aliases-semantic inside rulebook lint:
// there is nothing to check yet, so nothing is wrong. css lint is different: not-checked there
// means tokens.css is missing, so it stays not-checked and overall stays not-checked.

const WORDS = ['pass', 'fail', 'drift', 'gap', 'not-checked'];
const NOTES = {
  css: 'run npm run tokens:build',
  contracts: 'not-checked: contracts/components/ has no contract yet',
  compare: 'not-checked: no built contract, nothing to compare with code',
};

/** @returns {{ status: string, note?: string }} */
export function stepStatus(kind, out, exitCode) {
  const word = ['css', 'contracts', 'compare'].includes(kind) ? out.split(/\s/)[0] : undefined;
  const own = WORDS.includes(word) ? word : undefined;
  if (kind === 'contracts' && own === 'not-checked' && exitCode === 0) return { status: 'pass', note: NOTES.contracts };
  // contracts check: not-checked only passes the step when its header says (nothing built); an unreliable check on built code stays not-checked.
  if (kind === 'compare' && own === 'not-checked' && exitCode === 0 && /\(nothing built\)/.test(out)) return { status: 'pass', note: NOTES.compare };
  if (own === 'gap' || own === 'drift' || own === 'not-checked') return { status: own, note: own === 'not-checked' ? NOTES[kind] : undefined };
  return { status: exitCode === 0 ? 'pass' : 'fail' };
}

export function overallOf(results) {
  const has = (s) => results.some((r) => r.status === s);
  return has('fail') ? 'fail' : has('drift') ? 'drift' : has('gap') ? 'gap' : has('not-checked') ? 'not-checked' : 'pass';
}
