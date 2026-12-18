// Small helpers for the files part of the check form. The server enforces the same limits (D10);
// checking here first gives a clear message before anything is sent.

const KB = 1024;
export const MAX_FILES = 20;
export const MAX_FILE_BYTES = 200 * KB;
export const MAX_TOTAL_BYTES = 1024 * KB;
// The 1 MB limit is on the whole request, so leave room for ids and the names of deleted files.
const RESERVED_BYTES = 8 * KB;

const byteLength = (text) => new TextEncoder().encode(text).length;

/** Bytes the files take in the request, which is what the 1 MB limit counts. */
export const requestBytes = (files) => (files.length === 0 ? 0 : byteLength(JSON.stringify(files)));

/** "0 KB", "1 KB" for anything tiny, "120 KB", "1 MB" */
export function formatSize(bytes) {
  return bytes >= KB * KB ? `${+(bytes / (KB * KB)).toFixed(1)} MB` : `${Math.ceil(bytes / KB)} KB`;
}

/** One file name per line; blank lines and repeats are dropped. */
export function readRemovedFiles(text) {
  return [...new Set(text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];
}

/**
 * Why a file can't be added, worked out before it is read.
 * @param {{ name: string, size: number }} file
 * @returns {string | null}
 */
export function fileProblem({ name, size }) {
  // Code files are sent to the server, so .env, .env.local or prod.env must not go this way.
  if (/(^|[\\/])\.env|\.env$/i.test(name)) {
    return `${name} was not added. Add .env files under "Add environments", where their values stay in your browser.`;
  }
  if (size > MAX_FILE_BYTES) return `${name} is ${formatSize(size)}. The limit is ${formatSize(MAX_FILE_BYTES)} a file.`;
  return null;
}

/**
 * Adds files up to the limits, replacing any already listed under the same name.
 * @param {{ name: string, content: string }[]} files
 * @param {{ name: string, content: string }[]} added
 * @returns {{ files: { name: string, content: string }[], errors: string[] }} errors name each file left out
 */
export function addFiles(files, added) {
  return added.reduce(
    (result, file) => {
      const leaveOut = (message) => ({ ...result, errors: [...result.errors, message] });
      const problem = fileProblem({ name: file.name, size: byteLength(file.content) });
      if (problem) return leaveOut(problem);
      const byName = new Map([...result.files, file].map((each) => [each.name, each]));
      const next = [...byName.values()];
      if (next.length > MAX_FILES) return leaveOut(`${file.name} was not added. A check takes at most ${MAX_FILES} files.`);
      if (requestBytes(next) > MAX_TOTAL_BYTES - RESERVED_BYTES) {
        return leaveOut(`${file.name} was not added. It would take this check over ${formatSize(MAX_TOTAL_BYTES)}.`);
      }
      return { ...result, files: next };
    },
    { files, errors: [] },
  );
}

/** Files a check must cover before open secret debt can close (D22, D33), each once. */
export function filesWithOpenDebt(debts) {
  const names = debts
    .filter((debt) => debt.status === 'open')
    .flatMap((debt) => (debt.location.files ?? []).map(({ file }) => file));
  return [...new Set(names)];
}
