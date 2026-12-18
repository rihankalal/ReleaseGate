// Small helpers for the files part of the check form.

/** One file name per line; blank lines and repeats are dropped. */
export function readRemovedFiles(text) {
  return [...new Set(text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];
}

/** Adds files, replacing any already listed under the same name. */
export function mergeFiles(files, added) {
  const byName = new Map([...files, ...added].map((file) => [file.name, file]));
  return [...byName.values()];
}

/** Files a check must cover before open secret debt can close (D22, D33), each once. */
export function filesWithOpenDebt(debts) {
  const names = debts
    .filter((debt) => debt.status === 'open')
    .flatMap((debt) => (debt.location.files ?? []).map(({ file }) => file));
  return [...new Set(names)];
}
