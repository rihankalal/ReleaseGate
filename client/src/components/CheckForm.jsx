import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api/client.js';
import { useSubmit } from '../hooks/useLoad.js';
import { mergeFiles, readRemovedFiles } from '../utils/checkFiles.js';
import { Empty, ErrorBox, Field } from './States.jsx';

function EnvironmentSelect({ label, environments, value, onChange }) {
  return (
    <Field label={label}>
      {(props) => (
        <select {...props} value={value} required onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {environments.map((env) => (
            <option key={env.id} value={env.id}>
              {env.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

async function readText(file) {
  try {
    return await file.text();
  } catch {
    throw new Error(`Could not read ${file.name}, so no files were added. Choose them again.`);
  }
}

const NO_PASTE = Object.freeze({ name: '', content: '' });

/** Code files for the check, uploaded or pasted. Files are read in the browser (AC-56). */
function FilePicker({ files, onChange, paste, onPaste }) {
  const [replaced, setReplaced] = useState([]);
  const reading = useSubmit();
  const { name, content } = paste;

  // A browser gives only a file's own name, so index.js from two folders looks like one file.
  const add = (added) => {
    const names = added.map((file) => file.name);
    setReplaced(files.map((file) => file.name).filter((existing) => names.includes(existing)));
    onChange(mergeFiles(files, added));
  };

  const upload = (event) => {
    const input = event.target;
    const chosen = [...input.files];
    input.value = '';
    reading.run(async () => {
      // Code files are sent to the server, so a .env file must not go this way.
      if (chosen.some((file) => /^\.env/i.test(file.name))) {
        throw new Error('Add .env files under "Save an environment", where their values stay in your browser.');
      }
      add(await Promise.all(chosen.map(async (file) => ({ name: file.name, content: await readText(file) }))));
    });
  };
  const addPasted = () => {
    add([{ name: name.trim(), content }]);
    onPaste(NO_PASTE);
  };

  return (
    <fieldset>
      <legend>Code files</legend>
      <Field label="Upload files" hint="Up to 20 files, 200 KB each, 1 MB in total">
        {(props) => <input {...props} type="file" multiple onChange={upload} />}
      </Field>
      <ErrorBox error={reading.error} />
      <details>
        <summary>Paste code instead</summary>
        <Field label="File name">
          {(props) => (
            <input
              {...props}
              value={name}
              maxLength={200}
              placeholder="src/app.js"
              onChange={(e) => onPaste({ name: e.target.value, content })}
            />
          )}
        </Field>
        <Field label="Code">
          {(props) => (
            <textarea {...props} rows={6} value={content} spellCheck={false} onChange={(e) => onPaste({ name, content: e.target.value })} />
          )}
        </Field>
        <button type="button" className="quiet" disabled={!name.trim() || !content} onClick={addPasted}>
          Add another file
        </button>
      </details>
      {replaced.length > 0 && (
        <p className="note" role="status">
          Replaced <code>{replaced.join(', ')}</code>. If these are different files with the same name, paste one of them
          with its folder in the name.
        </p>
      )}
      {files.length > 0 && (
        <ul className="chips" aria-label="Files in this check">
          {files.map((file) => (
            <li key={file.name}>
              <code>{file.name}</code>
              <button
                type="button"
                aria-label={`Take ${file.name} out of this check`}
                onClick={() => onChange(files.filter((other) => other.name !== file.name))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

/** Runs a check, then opens its result. debtFiles are files that open debt is waiting on. */
export function CheckForm({ project, debtFiles }) {
  const navigate = useNavigate();
  const [sourceEnvId, setSource] = useState('');
  const [targetEnvId, setTarget] = useState('');
  const [files, setFiles] = useState([]);
  const [paste, setPaste] = useState(NO_PASTE);
  const [removedText, setRemovedText] = useState('');
  const { busy, error, run } = useSubmit();

  if (project.environments.length < 2) {
    return <Empty>Save two environments first. A check compares one with the other.</Empty>;
  }

  const submit = (event) => {
    event.preventDefault();
    run(async () => {
      const removedFiles = readRemovedFiles(removedText);
      // Pasted code counts even if it was never added to the list, so it can't be missed.
      if (paste.content !== '' && paste.name.trim() === '') throw new Error('Give the pasted code a file name.');
      const pasted = paste.content === '' ? [] : [{ name: paste.name.trim(), content: paste.content }];
      const check = await api.runCheck(project.id, {
        sourceEnvId,
        targetEnvId,
        files: mergeFiles(files, pasted),
        removedFiles,
      });
      navigate(`/checks/${check.id}`);
    });
  };

  return (
    <form onSubmit={submit}>
      <div className="columns">
        <EnvironmentSelect label="Compare from" environments={project.environments} value={sourceEnvId} onChange={setSource} />
        <EnvironmentSelect label="Releasing to" environments={project.environments} value={targetEnvId} onChange={setTarget} />
      </div>
      <FilePicker files={files} onChange={setFiles} paste={paste} onPaste={setPaste} />
      {debtFiles.length > 0 && (
        <p className="note">
          Open debt is waiting on these files. Include them all, or list them as deleted, to close it:{' '}
          {debtFiles.map((name, index) => (
            <span key={name}>
              {index > 0 && ', '}
              <code>{name}</code>
            </span>
          ))}
        </p>
      )}
      <Field label="Deleted files" hint="Optional. One file name per line, for files you removed from the project">
        {(props) => <textarea {...props} rows={2} value={removedText} onChange={(e) => setRemovedText(e.target.value)} />}
      </Field>
      <ErrorBox error={error} />
      <button type="submit" disabled={busy}>
        {busy ? 'Checking…' : 'Run check'}
      </button>
    </form>
  );
}
