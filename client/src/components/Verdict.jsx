import { VERDICT_LABELS } from '../utils/labels.js';

const MEANING = {
  blocked: 'Do not release yet. Fix or override what is listed here.',
  released_with_debt: 'You can release. Accepted problems still need fixing by their due dates.',
  safe: 'Nothing blocks this release and there is no open debt.',
};

export function VerdictTag({ verdict }) {
  return <span className={`tag verdict-${verdict}`}>{VERDICT_LABELS[verdict] ?? verdict}</span>;
}

/** The verdict as a gate: the arm is down, half raised or fully raised. */
export function VerdictPanel({ check }) {
  return (
    <section className={`verdict verdict-${check.verdict}`} aria-label="Verdict">
      <svg className="gate" viewBox="0 -60 132 152" aria-hidden="true">
        <rect className="gate-post" x="10" y="44" width="14" height="46" rx="2" />
        <g className="gate-arm">
          <rect x="17" y="46" width="108" height="11" rx="2" />
          <path d="M40 46h12l-6 11H34zM66 46h12l-6 11H60zM92 46h12l-6 11H86z" />
        </g>
        <circle className="gate-post" cx="17" cy="51" r="8" />
      </svg>
      <div>
        <h1>{VERDICT_LABELS[check.verdict] ?? check.verdict}</h1>
        <p>{MEANING[check.verdict]}</p>
        {check.blockingReasons.length > 0 && (
          <ul className="reasons">
            {check.blockingReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
      </div>
      <p className="score">
        <strong>{check.score}</strong>
        <span>risk score out of 100</span>
      </p>
    </section>
  );
}
