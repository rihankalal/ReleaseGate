import { useEffect, useId, useState } from 'react';

/** Files dropped outside the area would open in the tab and lose the form, so nothing happens instead. */
function useNoAccidentalDrop() {
  useEffect(() => {
    const ignore = (event) => event.preventDefault();
    window.addEventListener('dragover', ignore);
    window.addEventListener('drop', ignore);
    return () => {
      window.removeEventListener('dragover', ignore);
      window.removeEventListener('drop', ignore);
    };
  }, []);
}

/**
 * Choose files, or drop them. Works with the mouse and the keyboard: the real file input is
 * inside the label, only hidden from view.
 * @param {{ label: string, hint?: string, multiple?: boolean, onFiles: (files: File[]) => void }} props
 */
export function DropZone({ label, hint, multiple = false, onFiles }) {
  const hintId = useId();
  const [over, setOver] = useState(false);
  useNoAccidentalDrop();

  const choose = (event) => {
    const files = [...event.target.files];
    event.target.value = ''; // so the same file can be chosen again after a change
    if (files.length > 0) onFiles(files);
  };
  const drop = (event) => {
    event.preventDefault();
    setOver(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
  };

  return (
    <label
      className="drop"
      data-over={over}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <input
        type="file"
        className="sr-only"
        multiple={multiple}
        aria-label={label}
        aria-describedby={hint ? hintId : undefined}
        onChange={choose}
      />
      <span>
        <strong>{label}</strong> or drop {multiple ? 'them' : 'it'} here
      </span>
      {hint && (
        <span className="hint" id={hintId}>
          {hint}
        </span>
      )}
    </label>
  );
}
