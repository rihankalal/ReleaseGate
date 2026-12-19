import { useCallback, useEffect, useRef, useState } from 'react';

const LOADING = Object.freeze({ data: null, error: null });

/**
 * Loads data when the screen opens, or when key changes.
 * @template T
 * @param {() => Promise<T>} load
 * @param {string} key what is being loaded, such as the project id
 * @returns {{ data: T | null, error: Error | null, reload: () => Promise<void> }}
 *   reload keeps the old data on screen until the new data arrives
 */
export function useLoad(load, key) {
  const [state, setState] = useState({ key, ...LOADING });

  useEffect(() => {
    let active = true; // ignore an answer that arrives after leaving the screen
    setState({ key, ...LOADING });
    load().then(
      (data) => active && setState({ key, data, error: null }),
      (error) => active && setState({ key, data: null, error }),
    );
    return () => {
      active = false;
    };
    // load is a new function on every render; key says when to load again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const reload = useCallback(async () => {
    try {
      const data = await load();
      setState((current) => (current.key === key ? { key, data, error: null } : current));
    } catch (error) {
      setState((current) => (current.key === key ? { key, data: null, error } : current));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = state.key === key ? state : LOADING;
  return { data: current.data, error: current.error, reload };
}

/**
 * Runs one form submission at a time and keeps its error.
 * @returns {{ busy: boolean, error: Error | null, run: (action: () => Promise<void>) => Promise<void> }}
 */
export function useSubmit() {
  const [state, setState] = useState({ busy: false, error: null });
  const running = useRef(false); // state.busy changes only on the next render
  const run = async (action) => {
    if (running.current) return;
    running.current = true;
    setState({ busy: true, error: null });
    try {
      await action();
      setState({ busy: false, error: null });
    } catch (error) {
      setState({ busy: false, error });
    } finally {
      running.current = false;
    }
  };
  return { ...state, run };
}
