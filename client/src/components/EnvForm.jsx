import { useState } from 'react';
import { api } from '../api/client.js';
import { useFieldErrors } from '../hooks/useFieldErrors.js';
import { useSubmit } from '../hooks/useLoad.js';
import { count } from '../utils/labels.js';
import { maskEnv } from '../utils/maskEnv.js';
import { parseEnv } from '../utils/parseEnv.js';
import { DropZone } from './DropZone.jsx';
import { ErrorBox, Field, RequiredHint } from './States.jsx';

// Same rule as the server.
const NAME_PATTERN = /^[A-Za-z0-9 _-]{1,50}$/;

function Problems({ title, items }) {
  if (items.length === 0) return null;
  return (
    <div className="note hint">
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

/** Exactly what Save sends: names, and whether each is set or blank. Never a value. */
export function SendPreview({ keys }) {
  if (keys.length === 0) return null;
  return (
    <div className="preview">
      <p role="status">
        <strong>Names only.</strong> This is all that will be sent, {count(keys.length, 'setting')}:
      </p>
      <ul className="chips" aria-label="What will be sent">
        {keys.map(({ name, isBlank }) => (
          <li key={name}>
            <span>
              <code>{name}</code> ({isBlank ? 'blank' : 'set'})
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function nameProblem(name) {
  if (name.trim() === '') return 'Enter a name.';
  return NAME_PATTERN.test(name.trim()) ? null : 'Use only letters, digits, spaces, - and _.';
}

/** Saves one environment. The pasted text stays in this component: only names and isBlank are sent. */
export function EnvForm({ projectId, environments, onSaved }) {
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false); // values show only while the box is in use
  const [saved, setSaved] = useState('');
  const { busy, error, run } = useSubmit();
  const reading = useSubmit();
  const { keys, errors, warnings } = parseEnv(text);
  const replaces = environments.some((env) => env.name.toLowerCase() === name.trim().toLowerCase());
  // An environment can really have no settings left, so that needs its own clearly named button.
  const savesNothing = replaces && keys.length === 0 && errors.length === 0;
  const problems = {
    name: nameProblem(name),
    text: keys.length > 0 || savesNothing ? null : 'Add at least one line such as DB_URL=value.',
  };
  const { errorFor, leave, reset, check } = useFieldErrors(problems);
  const incomplete = Boolean(problems.name || problems.text);

  const submit = (event) => {
    event.preventDefault();
    if (!check(event.currentTarget)) return;
    run(async () => {
      const env = await api.saveEnvironment(projectId, name.trim(), keys);
      setText(''); // do not keep values around once they are no longer needed
      setName('');
      reset();
      setSaved(`Saved ${env.name} with ${count(env.keys.length, 'setting')}.`);
      await onSaved();
    });
  };

  return (
    <form onSubmit={submit} noValidate>
      <RequiredHint />
      <Field
        label="Environment name"
        hint={replaces ? 'This replaces the saved environment.' : 'Such as Development or Production'}
        error={errorFor('name')}
        required
      >
        {(props) => (
          <>
            <input
              {...props}
              value={name}
              maxLength={50}
              list="environment-names"
              onBlur={() => name !== '' && leave('name')}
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
      <DropZone
        label="Choose a .env file"
        onFiles={([file]) => reading.run(async () => setText(await file.text()))}
      />
      <ErrorBox error={reading.error && new Error('Could not read that file. Choose it again.')} />
      <Field
        label="Or paste the .env contents"
        hint="Values are removed here, in your browser, before anything is sent."
        error={errorFor('text')}
        required
      >
        {(props) => (
          <textarea
            {...props}
            rows={5}
            value={editing ? text : maskEnv(text)}
            spellCheck={false}
            autoComplete="off"
            placeholder={'DB_URL=…\nAPI_KEY='}
            onFocus={() => setEditing(true)}
            onBlur={() => {
              setEditing(false);
              if (text !== '') leave('text');
            }}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <SendPreview keys={keys} />
      <Problems title="These lines will be left out:" items={errors} />
      <Problems title="Check these lines:" items={warnings} />
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" disabled={busy || incomplete}>
          {busy ? 'Saving…' : savesNothing ? 'Save with no settings' : 'Save environment'}
        </button>
        {incomplete && !saved && <span className="hint">Needs a name and at least one setting.</span>}
        {saved && <span role="status">{saved}</span>}
      </div>
    </form>
  );
}
