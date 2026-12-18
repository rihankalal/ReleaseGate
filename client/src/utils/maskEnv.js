import { parseEnv } from './parseEnv.js';

export const DOTS = '••••••';

function maskLine(line) {
  if (line.trim() === '') return '';
  const [key] = parseEnv(line).keys;
  if (key) return `${key.name}=${key.isBlank ? '' : DOTS}`;
  // A comment may hold an old value, and a line that can't be read may be part of one.
  return line.trim().startsWith('#') ? `# ${DOTS}` : DOTS;
}

/**
 * A .env text that is safe to leave on screen: names stay, and dots stand for everything else.
 * The dots are always the same length, so they don't show how long a value is.
 * @param {string} text
 * @returns {string} one line for each line of text
 */
export const maskEnv = (text) => text.split(/\r?\n/).map(maskLine).join('\n');
