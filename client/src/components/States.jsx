// The loading, empty and error states every screen shares (AC-54), and the form field.

import { useId } from 'react';

export function Loading({ what }) {
  return (
    <p className="state" role="status">
      Loading {what}…
    </p>
  );
}

export function Empty({ children }) {
  return <p className="state">{children}</p>;
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="note tone-red error-box" role="alert">
      <p>{error.message}</p>
      {onRetry && (
        <button type="button" className="quiet" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/**
 * A labelled input with its hint. An error takes the hint's place: if it were added below, leaving a
 * field by clicking a button would move the button, and the click would be lost.
 * children is a function that gets the props linking the input to them.
 */
export function Field({ label, hint, error, required = false, children }) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && (
          <span className="required" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      {children({
        id,
        'aria-describedby': message ? messageId : undefined,
        'aria-required': required || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {message && (
        <p className={error ? 'field-error' : 'hint'} id={messageId}>
          {message}
        </p>
      )}
    </div>
  );
}

export function RequiredHint() {
  return (
    <p className="hint">
      <span className="required">*</span> Required
    </p>
  );
}
