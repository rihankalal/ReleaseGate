import { useState } from 'react';
import { findingLabel } from '../utils/labels.js';
import { OverrideForm } from './OverrideForm.jsx';
import { Empty } from './States.jsx';

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low'];
const bySeverity = (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);

function Finding({ finding, checkId, canOverride, onOverridden }) {
  const [open, setOpen] = useState(false);
  const overridable = canOverride && finding.severity === 'high' && !finding.covered;
  return (
    <li className="finding">
      <div className="finding-head">
        <span className={`tag severity-${finding.severity}`}>{finding.severity}</span>
        <h3>{findingLabel(finding.type)}</h3>
        {finding.covered && <span className="tag">Covered by debt</span>}
      </div>
      <p className="where">
        {finding.kind === 'env' ? (
          <code>{finding.setting}</code>
        ) : (
          <>
            <code>{finding.file}</code> line {finding.line}, <code>{finding.masked}</code>
          </>
        )}
      </p>
      <p>{finding.fix}</p>
      {finding.severity === 'critical' && <p className="hint">Critical problems can never be overridden.</p>}
      {overridable && !open && (
        <button type="button" className="quiet" onClick={() => setOpen(true)}>
          Override this problem
        </button>
      )}
      {overridable && open && (
        <OverrideForm
          checkId={checkId}
          finding={finding}
          onDone={onOverridden}
          onCancel={() => setOpen(false)}
        />
      )}
    </li>
  );
}

export function Findings({ check, canOverride, onOverridden }) {
  if (check.findings.length === 0) return <Empty>This check found no problems.</Empty>;
  return (
    <ul className="list">
      {[...check.findings].sort(bySeverity).map((finding) => (
        <Finding
          key={finding.id}
          finding={finding}
          checkId={check.id}
          canOverride={canOverride}
          onOverridden={onOverridden}
        />
      ))}
    </ul>
  );
}
