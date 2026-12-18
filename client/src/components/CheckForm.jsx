import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api/client.js';
import { useFieldErrors } from '../hooks/useFieldErrors.js';
import { useSubmit } from '../hooks/useLoad.js';
import { addFiles, readRemovedFiles } from '../utils/checkFiles.js';
import { count } from '../utils/labels.js';
import { CODE_FILES_ID, FilePicker, NO_PASTE } from './FilePicker.jsx';
import { ErrorBox, Field, RequiredHint } from './States.jsx';

export const ENVIRONMENTS_NEEDED = 2;

/** The check form with the same two environments as an earlier check, ready for files. */
export const checkAgainPath = ({ projectId, sourceEnvId, targetEnvId }) =>
  `/projects/${projectId}?from=${sourceEnvId}&to=${targetEnvId}#${CODE_FILES_ID}`;

/** Coming from a checkAgainPath link, go straight to the file area. */
function useStartAtFiles() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== `#${CODE_FILES_ID}`) return;
    const area = document.getElementById(CODE_FILES_ID);
    area.scrollIntoView({ block: 'center' });
    area.querySelector('input').focus({ preventScroll: true });
  }, [hash]);
}

function EnvironmentSelect({ label, hint, environments, value, error, onChange, onBlur }) {
  const locked = environments.length < ENVIRONMENTS_NEEDED;
  return (
    <Field label={label} hint={hint} error={error} required>
      {(props) => (
        <select {...props} value={value} disabled={locked} onBlur={onBlur} onChange={(e) => onChange(e.target.value)}>
          <option value="">{locked ? 'Save an environment first' : 'Choose…'}</option>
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

function DebtFiles({ names }) {
  if (names.length === 0) return null;
  return (
    <p className="note">
      Open debt is waiting on these files. Include them all, or list them as deleted, to close it:{' '}
      <code>{names.join(', ')}</code>
    </p>
  );
}

function problemsWith({ sourceEnvId, targetEnvId, paste }) {
  return {
    source: sourceEnvId ? null : 'Choose where the release comes from.',
    target: !targetEnvId
      ? 'Choose where you are releasing to.'
      : targetEnvId === sourceEnvId
        ? 'Choose a different environment from the first one.'
        : null,
    paste: paste.content !== '' && paste.name.trim() === '' ? 'Give the pasted code a file name.' : null,
  };
}

/** Runs a check, then opens its result. debtFiles are files that open debt is waiting on. */
export function CheckForm({ project, debtFiles }) {
  const navigate = useNavigate();
  const { environments } = project;
  const [params] = useSearchParams();
  const startWith = (id) => (environments.some((env) => env.id === id) ? id : '');
  const [sourceEnvId, setSource] = useState(() => startWith(params.get('from')));
  const [targetEnvId, setTarget] = useState(() => startWith(params.get('to')));
  const [files, setFiles] = useState([]);
  const [paste, setPaste] = useState(NO_PASTE);
  const [removedText, setRemovedText] = useState('');
  const { busy, error, run } = useSubmit();
  const { errorFor, leave, check } = useFieldErrors(problemsWith({ sourceEnvId, targetEnvId, paste }));

  useStartAtFiles();

  const missing = ENVIRONMENTS_NEEDED - environments.length;
  const ready = missing <= 0;
  const nameOf = (id) => environments.find((env) => env.id === id)?.name;
  const codeFiles = files.length + (paste.content === '' ? 0 : 1);
  const route =
    sourceEnvId && targetEnvId ? `${nameOf(sourceEnvId)} → ${nameOf(targetEnvId)}` : 'Choose two environments';
  const code = codeFiles === 0 ? 'No code: settings only' : count(codeFiles, 'code file');
  const summary = ready ? `${route}. ${code}.` : `Save ${missing === 1 ? '1 more environment' : `${missing} environments`} to continue`;

  const submit = (event) => {
    event.preventDefault();
    if (!check(event.currentTarget)) return;
    run(async () => {
      // Pasted code counts even if it was never added to the list, so it can't be missed.
      const pasted = paste.content === '' ? [] : [{ name: paste.name.trim(), content: paste.content }];
      const all = addFiles(files, pasted);
      if (all.errors.length > 0) throw new Error(all.errors.join(' '));
      const result = await api.runCheck(project.id, {
        sourceEnvId,
        targetEnvId,
        files: all.files,
        removedFiles: readRemovedFiles(removedText),
      });
      navigate(`/checks/${result.id}`);
    });
  };

  return (
    <form onSubmit={submit} noValidate>
      <RequiredHint />
      <div className="columns">
        <EnvironmentSelect
          label="Compare from"
          hint="Where the release works now"
          environments={environments}
          value={sourceEnvId}
          error={errorFor('source')}
          onBlur={() => leave('source')}
          onChange={setSource}
        />
        <EnvironmentSelect
          label="Releasing to"
          hint="Where it goes next"
          environments={environments}
          value={targetEnvId}
          error={errorFor('target')}
          onBlur={() => leave('target')}
          onChange={setTarget}
        />
      </div>
      <FilePicker files={files} onChange={setFiles} paste={paste} onPaste={setPaste} pasteError={errorFor('paste')} />
      <DebtFiles names={debtFiles} />
      <Field label="Deleted files" hint="Optional. One file name per line, for files you removed from the project">
        {(props) => <textarea {...props} rows={2} value={removedText} onChange={(e) => setRemovedText(e.target.value)} />}
      </Field>
      <div className="run-bar">
        <ErrorBox error={error} />
        <p>{summary}</p>
        <button type="submit" disabled={busy || !ready}>
          {busy ? 'Checking…' : 'Run check'}
        </button>
      </div>
    </form>
  );
}
