import { useState } from 'react';
import { api } from '../api/client.js';
import { useSubmit } from '../hooks/useLoad.js';
import { count } from '../utils/labels.js';
import { parseEnv } from '../utils/parseEnv.js';
import { ErrorBox, Field } from './States.jsx';

function Problems({ title, items }) {
  if (items.length === 0) return null;
  return (
    <div className="hint">
      <p>{title}</p>
      <ul>
        {items.map(({ line, message }) => (
          <li key={line}>
            Line {line}: {message}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Saves one environment. The pasted text stays in this component: only names and isBlank are sent. */
export function EnvironmentForm({ projectId, environments, onSaved }) {
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [saved, setSaved] = useState('');
  const { busy, error, run } = useSubmit();
  const reading = useSubmit();
  const { keys, errors, warnings } = parseEnv(text);
  const blank = keys.filter((key) => key.isBlank).length;
  const replaces = environments.some((env) => env.name.toLowerCase() === name.trim().toLowerCase());

  // An environment can really have no settings left, so that needs its own clearly named button.
  const savesNothing = replaces && keys.length === 0 && errors.length === 0;

  const submit = (event) => {
    event.preventDefault();
    run(async () => {
      const env = await api.saveEnvironment(projectId, name.trim(), keys);
      setText(''); // do not keep values around once they are no longer needed
      setName('');
      setSaved(`Saved ${env.name} with ${count(env.keys.length, 'setting')}.`);
      await onSaved();
    });
  };

  const upload = (event) => {
    const input = event.target;
    const [file] = input.files;
    input.value = '';
    if (file) reading.run(async () => setText(await file.text()));
  };

  return (
    <form onSubmit={submit}>
      <Field label="Environment name" hint={replaces ? 'This replaces the saved environment.' : 'Such as Development or Production'}>
        {(props) => (
          <>
            <input
              {...props}
              value={name}
              maxLength={50}
              list="environment-names"
              required
              onChange={(e) => {
                setName(e.target.value);
                setSaved('');
              }}
            />
            <datalist id="environment-names">
              {environments.map((env) => (
                <option key={env.id} value={env.name} />
              ))}
            </datalist>
          </>
        )}
      </Field>
      <Field label=".env contents" hint="Values are removed here, in your browser. Only setting names and whether each is blank are sent.">
        {(props) => (
          <textarea
            {...props}
            rows={6}
            value={text}
            spellCheck={false}
            autoComplete="off"
            placeholder={'DB_URL=…\nAPI_KEY='}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <Field label="Or choose a .env file">{(props) => <input {...props} type="file" onChange={upload} />}</Field>
      {text.trim() !== '' && (
        <p role="status">
          Found {count(keys.length, 'setting')}, {blank} blank.
        </p>
      )}
      <Problems title="These lines will be left out:" items={errors} />
      <Problems title="Check these lines:" items={warnings} />
      <ErrorBox error={reading.error && new Error('Could not read that file. Choose it again.')} />
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" disabled={busy || (keys.length === 0 && !savesNothing)}>
          {busy ? 'Saving…' : savesNothing ? 'Save with no settings' : 'Save environment'}
        </button>
        {saved && <span role="status">{saved}</span>}
      </div>
    </form>
  );
}
