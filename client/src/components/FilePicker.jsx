import { useState } from 'react';
import { useSubmit } from '../hooks/useLoad.js';
import { addFiles, fileProblem, formatSize, MAX_FILES, MAX_TOTAL_BYTES, requestBytes } from '../utils/checkFiles.js';
import { DropZone } from './DropZone.jsx';
import { ErrorBox, Field } from './States.jsx';

export const CODE_FILES_ID = 'code-files';
export const NO_PASTE = Object.freeze({ name: '', content: '' });

async function readFile(file) {
  try {
    return { name: file.name, content: await file.text() };
  } catch {
    throw new Error(`Could not read ${file.name}, so no files were added. Choose them again.`);
  }
}

function LeftOut({ messages }) {
  if (messages.length === 0) return null;
  return (
    <div className="note tone-red" role="alert">
      {messages.map((message) => (
        <p key={message}>{message}</p>
      ))}
    </div>
  );
}

function ChosenFiles({ files, onRemove }) {
  return (
    <>
      <p className="hint file-count" role="status">
        {files.length} of {MAX_FILES} files · {formatSize(requestBytes(files))} of {formatSize(MAX_TOTAL_BYTES)}
      </p>
      {files.length > 0 && (
        <ul className="chips" aria-label="Files in this check">
          {files.map(({ name }) => (
            <li key={name}>
              <code>{name}</code>
              <button type="button" aria-label={`Take ${name} out of this check`} onClick={() => onRemove(name)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Code files for the check, dropped, chosen or pasted. Files are read in the browser (AC-56). */
export function FilePicker({ files, onChange, paste, onPaste, pasteError }) {
  const [replaced, setReplaced] = useState([]);
  const [leftOut, setLeftOut] = useState([]);
  const reading = useSubmit();
  const { name, content } = paste;

  // A browser gives only a file's own name, so index.js from two folders looks like one file.
  const add = (added, problems = []) => {
    const result = addFiles(files, added);
    const listed = new Set(files.map((file) => file.name));
    setReplaced(added.map((file) => file.name).filter((each) => listed.has(each)));
    setLeftOut([...problems, ...result.errors]);
    onChange(result.files);
    return result.errors.length === 0;
  };
  const upload = (chosen) =>
    reading.run(async () => {
      const problems = chosen.map(fileProblem);
      const readable = chosen.filter((_, index) => problems[index] === null);
      add(await Promise.all(readable.map(readFile)), problems.filter(Boolean));
    });
  const addPasted = () => {
    if (add([{ name: name.trim(), content }])) onPaste(NO_PASTE);
  };

  return (
    <fieldset id={CODE_FILES_ID}>
      <legend>Code files</legend>
      <DropZone
        label="Choose files"
        hint="Without code, the secret scan is skipped. Up to 200 KB a file."
        multiple
        onFiles={upload}
      />
      <ErrorBox error={reading.error} />
      <LeftOut messages={leftOut} />
      {replaced.length > 0 && (
        <p className="note" role="status">
          Replaced <code>{replaced.join(', ')}</code>. If these are different files with the same name, paste one of them
          with its folder in the name.
        </p>
      )}
      <ChosenFiles files={files} onRemove={(gone) => onChange(files.filter((file) => file.name !== gone))} />
      <details>
        <summary>Paste code instead</summary>
        <Field label="File name" error={pasteError}>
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
            <textarea
              {...props}
              rows={6}
              value={content}
              spellCheck={false}
              onChange={(e) => onPaste({ name, content: e.target.value })}
            />
          )}
        </Field>
        <button type="button" className="quiet" disabled={!name.trim() || !content} onClick={addPasted}>
          Add another file
        </button>
      </details>
    </fieldset>
  );
}
