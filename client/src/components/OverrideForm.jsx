import { useState } from 'react';
import { api } from '../api/client.js';
import { useFieldErrors } from '../hooks/useFieldErrors.js';
import { useSubmit } from '../hooks/useLoad.js';
import { dueDateRange, formatDay } from '../utils/dates.js';
import { ErrorBox, Field } from './States.jsx';

/** Accepts one High finding as debt. onDone gets the check with its new verdict. */
export function OverrideForm({ checkId, finding, onDone, onCancel }) {
  const range = dueDateRange();
  const [owner, setOwner] = useState('');
  const [reason, setReason] = useState('');
  const [dueDate, setDueDate] = useState(range.max);
  const { busy, error, run } = useSubmit();
  const { errorFor, leave, check } = useFieldErrors({
    owner: owner.trim() ? null : 'Enter who will fix it.',
    reason: reason.trim() ? null : 'Enter why it can wait.',
    dueDate:
      dueDate >= range.min && dueDate <= range.max
        ? null
        : `Choose a date from ${formatDay(range.min)} to ${formatDay(range.max)}.`,
  });

  const submit = (event) => {
    event.preventDefault();
    if (!check(event.currentTarget)) return;
    run(async () => {
      const result = await api.overrideFinding(checkId, { findingId: finding.id, owner, reason, dueDate });
      onDone(result.check);
    });
  };

  return (
    <form className="override" onSubmit={submit} noValidate>
      <div className="columns">
        <Field label="Owner" hint="Who will fix it" error={errorFor('owner')} required>
          {(props) => (
            <input
              {...props}
              value={owner}
              maxLength={100}
              autoFocus
              onBlur={() => owner !== '' && leave('owner')}
              onChange={(e) => setOwner(e.target.value)}
            />
          )}
        </Field>
        <Field label="Fix by" hint="At most 3 days from today" error={errorFor('dueDate')} required>
          {(props) => (
            <input
              {...props}
              type="date"
              value={dueDate}
              min={range.min}
              max={range.max}
              onBlur={() => leave('dueDate')}
              onChange={(e) => setDueDate(e.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label="Reason" hint="Do not paste the secret here" error={errorFor('reason')} required>
        {(props) => (
          <input
            {...props}
            value={reason}
            maxLength={500}
            onBlur={() => reason !== '' && leave('reason')}
            onChange={(e) => setReason(e.target.value)}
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
