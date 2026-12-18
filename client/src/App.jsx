import { useEffect, useState } from 'react';

/**
 * Asks the server for its health and turns the answer into one line of text.
 * @returns {Promise<string>}
 */
async function fetchHealthText() {
  try {
    const res = await fetch('/api/health');
    const body = await res.json();
    if (!res.ok) {
      return `Server problem: ${body?.error?.message ?? `HTTP ${res.status}`}`;
    }
    return `Server: ${body.status}, database: ${body.database}`;
  } catch {
    return 'Server problem: could not reach the server. Is it running?';
  }
}

export default function App() {
  const [healthText, setHealthText] = useState('Checking server…');

  useEffect(() => {
    let active = true;
    fetchHealthText().then((text) => {
      if (active) setHealthText(text);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main>
      <h1>ReleaseGate</h1>
      <p>{healthText}</p>
    </main>
  );
}
