import { useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useSubmit } from '../hooks/useLoad.js';
import { findingLabel } from '../utils/labels.js';
import { SEVERITIES } from '../utils/verdicts.js';
import { OverrideForm } from './OverrideForm.jsx';
import { ErrorBox } from './States.jsx';

const TONES = { critical: 'red', high: 'red', medium: 'amber', low: 'grey' };
// Different shapes, so severity never depends on colour alone.
const ICONS = {
  critical: 'M5 1h6l4 4v6l-4 4H5l-4-4V5zM7.2 4v5h1.6V4zM7.2 10.4V12h1.6v-1.6z',
  high: 'M8 1l7.5 14H.5zM7.2 6v4.6h1.6V6zM7.2 11.8v1.6h1.6v-1.6z',
  medium: 'M8 .8L15.2 8 8 15.2.8 8zM7.2 4.4v4.4h1.6V4.4zM7.2 10v1.6h1.6V10z',
  low: 'M8 1a7 7 0 100 14A7 7 0 008 1zM7.2 4.2v1.6h1.6V4.2zM7.2 7v5h1.6V7z',
};

function SeverityTag({ severity }) {
  return (
    <span className={`tag severity severity-${severity}${severity === 'critical' ? ' tag-strong' : ''}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={ICONS[severity]} fill="currentColor" fillRule="evenodd" />
      </svg>
      {severity}
    </span>
  );
}

function Where({ finding }) {
  if (finding.kind === 'env') return <code>{finding.setting}</code>;
  return (
    <>
      <code>{finding.file}</code> line {finding.line}, <code>{finding.masked}</code>
    </>
  );
}

/** Marks a Medium or Low finding as expected, or takes the mark away. */
function ExpectedButton({ checkId, finding, onDone }) {
  const { busy, error, run } = useSubmit();
  const toggle = () =>
    run(async () => {
      const check = await api.setExpected(checkId, finding.id, !finding.expected);
      onDone(check, finding.expected ? 'Not expected any more' : 'Marked as expected');
    });
  return (
    <>
      <div className="actions">
        <button type="button" className="quiet" disabled={busy} onClick={toggle}>
          {finding.expected ? 'Not expected after all' : 'Mark as expected'}
        </button>
      </div>
      <ErrorBox error={error} />
    </>
  );
}

function FindingActions({ checkId, finding, onDone }) {
  const [open, setOpen] = useState(false);
  if (finding.severity === 'critical') return null;
  if (finding.severity !== 'high') return <ExpectedButton checkId={checkId} finding={finding} onDone={onDone} />;
  if (finding.covered) return null;
  if (open) {
    const overridden = (check) => onDone(check, 'Override saved');
    return <OverrideForm checkId={checkId} finding={finding} onDone={overridden} onCancel={() => setOpen(false)} />;
  }
  return (
    <div className="actions">
      <button type="button" className="quiet" onClick={() => setOpen(true)}>
        Override
      </button>
      <span className="hint">Accept it as debt, to fix within 3 days</span>
    </div>
  );
}

/**
 * One problem: how serious, where, how to fix it, and what can be done about it.
 * onChanged gets the check with its new verdict, and a sentence saying what was done.
 */
export function FindingRow({ finding, checkId, canChange, onChanged }) {
  const heading = useRef(null);
  const done = (check, action) => {
    heading.current?.focus(); // the button that had focus is gone
    onChanged(check, `${action}: ${findingLabel(finding.type)}, ${finding.setting ?? finding.file}.`);
  };
  return (
    <li className={`finding tone-${finding.expected ? 'grey' : TONES[finding.severity]}`}>
      <div className="finding-head">
        <SeverityTag severity={finding.severity} />
        <h3 ref={heading} tabIndex={-1}>
          {findingLabel(finding.type)}
        </h3>
        {finding.severity === 'critical' && <span className="tag">Fix required</span>}
        {finding.covered && <span className="tag tone-amber">Covered by debt</span>}
        {finding.expected && <span className="tag tone-grey">Expected</span>}
      </div>
      <p>
        <Where finding={finding} />
      </p>
      <p>{finding.fix}</p>
      {finding.severity === 'critical' && <p className="hint">A critical problem can never be overridden.</p>}
      {canChange && <FindingActions checkId={checkId} finding={finding} onDone={done} />}
    </li>
  );
}

const bySeverity = (a, b) =>
  Number(a.expected ?? false) - Number(b.expected ?? false) ||
  SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);

/** Most severe first, with expected ones last. */
export function FindingList({ findings, ...rowProps }) {
  return (
    <ul className="findings">
      {[...findings].sort(bySeverity).map((finding) => (
        <FindingRow key={finding.id} finding={finding} {...rowProps} />
      ))}
    </ul>
  );
}
