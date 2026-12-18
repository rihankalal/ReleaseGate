import { useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * Shows a field's error once the user has left the field, or tried to submit.
 * @param {Record<string, string | null>} problems what is wrong with each field now, or null
 */
export function useFieldErrors(problems) {
  const [shown, setShown] = useState({});
  const names = Object.keys(problems);

  return {
    /** The message to show under a field, if any. */
    errorFor: (name) => (shown[name] ? problems[name] : null),
    /** Call when the user leaves a field. */
    leave: (name) => setShown((current) => ({ ...current, [name]: true })),
    /** Forget what was shown, after a successful save. */
    reset: () => setShown({}),
    /** True if the form can be sent. If not, shows every error and moves to the first one. */
    check: (form) => {
      if (names.every((name) => !problems[name])) return true;
      flushSync(() => setShown(Object.fromEntries(names.map((name) => [name, true]))));
      const first = form.querySelector('[aria-invalid="true"]');
      // A field inside a closed "Paste code instead" can't take focus until it is opened.
      const details = first?.closest('details');
      if (details) details.open = true;
      first?.focus();
      return false;
    },
  };
}
