import { useEffect, useRef } from 'react';
import { describeVerdict, verdictMeaning } from '../utils/verdicts.js';
import { GateIcon } from './GateIcon.jsx';

export function VerdictTag({ verdict }) {
  const { label, tone } = describeVerdict(verdict);
  return <span className={`tag tone-${tone}`}>{label}</span>;
}

/** The verdict with its reasons and score. Takes focus when it opens, so a screen reader reads it first. */
export function VerdictBanner({ check }) {
  const { label, tone } = describeVerdict(check.verdict);
  const heading = useRef(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <section className={`verdict tone-${tone}`} aria-label="Verdict">
      <GateIcon />
      <div>
        <h1 ref={heading} tabIndex={-1} aria-describedby="verdict-meaning">
          {label}
        </h1>
        <p id="verdict-meaning">{verdictMeaning(check)}</p>
        {check.blockingReasons.length > 0 && (
          <ul className="reasons">
            {check.blockingReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
      </div>
      <p className="score">
        <span>Risk score</span>
        <strong>{check.score} / 100</strong>
      </p>
    </section>
  );
}
