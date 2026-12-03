/**
 * The scoring rules for grading with a widget's checks, with nothing of any LMS in them: from what each check passed or failed and what it is worth, the mark to suggest (the points of the
 * checks passed ÷ the points of them all × the question's maximum mark; a check that does not say is worth 1) and the comment to write (which passed, and why the others did not).
 */

/** The marks of a marking check, test by test, when the widget has them (PyPad's marking tests do: docs/GRADING-PROTOCOL.md). Hints are those the widget was asked to send (`hints` in the request). */
export interface MarksReport {
  mark: number;
  out_of: number;
  flags: string[];
  tests: { name: string; earned: number; points: number; penalty: number; outcome: string; why: string; hints: { level: number; text: string }[]; waived: boolean; capped: boolean }[];
}
export interface CheckResult {
  id: string; name: string; passed: boolean; message: string;
  /** What the check is worth (1 if not given: a PyPad from before points). */ points?: number;
  /** What it earned when that is part of its points (a marking check that gave 4.5 of 5); absent means all of its points if it passed, none if not. */ earned?: number;
  report?: MarksReport;
}
export interface ChecksAnswer { checks: CheckResult[]; passed: number; total: number }

/** What a check is worth: its points, or 1 when it does not say (or says something that is not a number of 0 or more). */
export function pointsOf(check: Pick<CheckResult, 'points'>): number {
  return typeof check.points === 'number' && Number.isFinite(check.points) && check.points >= 0 ? check.points : 1;
}

/** What a check earned: its `earned` when the widget says (never more than it is worth, never below 0), else all its points if it passed and none if not. */
export function earnedOf(check: Pick<CheckResult, 'passed' | 'points' | 'earned'>): number {
  const points = pointsOf(check);
  if (check.passed) return points;
  return typeof check.earned === 'number' && Number.isFinite(check.earned) ? Math.min(points, Math.max(0, check.earned)) : 0;
}

/** The points of the checks passed, and of them all. */
export function score(checks: readonly CheckResult[]): { gained: number; possible: number } {
  let gained = 0;
  let possible = 0;
  for (const check of checks) {
    const points = pointsOf(check);
    possible += points;
    gained += earnedOf(check);
  }
  return { gained, possible };
}

const pointsText = (n: number): string => `${n} point${n === 1 ? '' : 's'}`;

/** The mark the checks suggest: the share gained (of points, or of checks) of the maximum, to two places (Moodle's own precision for a manual mark). */
export function suggestedMark(passed: number, total: number, maxMark: number): number {
  if (total <= 0) return 0;
  return Math.round((passed / total) * maxMark * 100) / 100;
}

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Where the tests that marked an answer came from (docs: GRADING-PROTOCOL.md): the author's, sent to the widget; or the question's own, which the widget had with the question. */
export type TestsSource = 'supplied' | 'template';

const FROM: Record<TestsSource, string> = {
  supplied: "Suggested from the author's tests",
  template: "Suggested from the question's own tests (no author's tests were found in the grader information)",
};

const CELL = 'style="border:1px solid #d0d7de;padding:4px 10px;vertical-align:top;text-align:left"';

/** A marking check's marks as a table: each test with what it earned, why marks were lost and its hints (all text escaped). */
export function reportHtml(report: MarksReport): string {
  const num = (n: number): string => String(Math.round(n * 100) / 100);
  const worth = (t: MarksReport['tests'][number]): string => {
    if (!t.penalty) return `${num(t.earned)} / ${num(t.points)}`;
    return t.waived ? 'waived' : t.earned ? `−${num(-t.earned)}${t.capped ? ' (capped)' : ''}` : 'no deduction';
  };
  const rows = report.tests.map((t) => {
    const hints = t.hints.map((h) => `<div>Hint ${num(h.level)}: ${escape(h.text)}</div>`).join('');
    return `<tr><td ${CELL}>${t.outcome === 'passed' ? '✔' : t.outcome === 'skipped' ? '–' : '✘'}</td><td ${CELL}>${escape(t.name)}</td><td ${CELL}>${escape(worth(t))}</td><td ${CELL}>${escape(t.why)}${hints}</td></tr>`;
  }).join('');
  const flags = report.flags.length ? ` (flags: ${escape(report.flags.join(', '))})` : '';
  return `<p><strong>Marks: ${num(report.mark)} / ${num(report.out_of)}</strong>${flags}</p><table style="border-collapse:collapse"><tbody>${rows}</tbody></table>`;
}

/** The comment: a line that says it was suggested, and from which tests, then each check, passed or not, with its points and the reason for one that did not; a check with a report of its marks gives the table of them. */
export function commentHtml(answer: ChecksAnswer, source?: TestsSource): string {
  const rows = answer.checks.map((check) => check.report
    ? `<li>${escape(check.name)} (${pointsText(earnedOf(check))} of ${pointsText(pointsOf(check))})${reportHtml(check.report)}</li>`
    : `<li>${check.passed ? '✔' : '✘'} ${escape(check.name)} (${pointsText(pointsOf(check))})${check.passed || !check.message ? '' : `: <code>${escape(check.message)}</code>`}</li>`).join('');
  const { gained, possible } = score(answer.checks);
  return `<p><strong>${source ? FROM[source] : 'Suggested from the tests'}</strong>: ${answer.passed} of ${answer.total} passed (${gained} of ${pointsText(possible)}).</p><ul>${rows}</ul>`;
}
