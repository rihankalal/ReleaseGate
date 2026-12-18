import { useState } from 'react';
import { api } from '../api/client.js';
import { useSubmit } from '../hooks/useLoad.js';
import { dueDateRange } from '../utils/dates.js';
import { ErrorBox, Field } from './States.jsx';

/** Accepts one High finding as debt. onDone gets the check with its new verdict. */
export function OverrideForm({ checkId, finding, onDone, onCancel }) {
  const range = dueDateRange();
  const [owner, setOwner] = useState('');
  const [reason, setReason] = useState('');
  const [dueDate, setDueDate] = useState(range.max);
  const { busy, error, run } = useSubmit();

  const submit = (event) => {
    event.preventDefault();
    run(async () => {
      const result = await api.overrideFinding(checkId, { findingId: finding.id, owner, reason, dueDate });
      onDone(result.check);
    });
  };

  return (
    <form className="override" onSubmit={submit}>
      <Field label="Owner" hint="Who will fix it">
        {(props) => (
          <input {...props} value={owner} maxLength={100} required autoFocus onChange={(e) => setOwner(e.target.value)} />
        )}
      </Field>
      <Field label="Reason" hint="Do not paste the secret here">
        {(props) => (
          <input {...props} value={reason} maxLength={500} required onChange={(e) => setReason(e.target.value)} />
        )}
      </Field>
      <Field label="Fix by" hint="At most 3 days from today">
        {(props) => (
          <input
            {...props}
            type="date"
            value={dueDate}
            min={range.min}
            max={range.max}
            required
            onChange={(e) => setDueDate(e.target.value)}
          />
        )}
      </Field>
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Override and record debt'}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
