// parseEnv(text) turns a pasted .env into setting names and isBlank flags (DESIGN Flow A).
// It runs in the browser. Values are read only to decide isBlank, then dropped:
// nothing returned, including error and warning messages, contains a value or a line's text.

export const SETTING_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const MESSAGES = Object.freeze({
  missingEquals: 'missing =',
  invalidName: 'invalid setting name',
  unclosedQuote: 'unclosed quote',
  textAfterQuote: 'unexpected text after closing quote',
  repeated: 'listed twice; the last one is used',
});

const EXPORT_PREFIX = /^export\s+/;
const QUOTES = new Set(['"', "'"]);
// An unquoted value's comment starts at a # that has whitespace before it.
const UNQUOTED_COMMENT = /\s#/;

/** Index of the closing quote, or -1. Inside double quotes, a backslash escapes the next character. */
function closingQuoteIndex(text, quote) {
  for (let i = 1; i < text.length; i += 1) {
    if (quote === '"' && text[i] === '\\') {
      i += 1;
    } else if (text[i] === quote) {
      return i;
    }
  }
  return -1;
}

/**
 * Reads the part after "=" and returns only { isBlank } or { error }. Never the value.
 * @param {string} rest
 */
function readValue(rest) {
  const start = rest.trimStart();
  const quote = start[0];
  if (QUOTES.has(quote)) {
    const close = closingQuoteIndex(start, quote);
    if (close === -1) return { error: MESSAGES.unclosedQuote };
    const after = start.slice(close + 1).trimStart();
    if (after !== '' && !after.startsWith('#')) return { error: MESSAGES.textAfterQuote };
    return { isBlank: start.slice(1, close).trim() === '' };
  }
  const comment = rest.search(UNQUOTED_COMMENT);
  const value = comment === -1 ? rest : rest.slice(0, comment);
  return { isBlank: value.trim() === '' };
}

/** One line: null to skip, { error }, or { name, isBlank }. */
function readLine(line) {
  const trimmed = line.trim();
  if (trimmed === '' || trimmed.startsWith('#')) return null;

  const body = trimmed.replace(EXPORT_PREFIX, '');
  const equals = body.indexOf('=');
  if (equals === -1) return { error: MESSAGES.missingEquals };

  const name = body.slice(0, equals).trim();
  if (!SETTING_NAME_PATTERN.test(name)) return { error: MESSAGES.invalidName };

  const value = readValue(body.slice(equals + 1));
  return value.error ? { error: value.error } : { name, isBlank: value.isBlank };
}

/**
 * @param {string} text the pasted .env file
 * @returns {{ keys: { name: string, isBlank: boolean }[],
 *   errors: { line: number, message: string }[],
 *   warnings: { line: number, message: string }[] }}
 *   keys in the order each name first appears; for a repeated name, the last line decides isBlank
 */
export function parseEnv(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const isBlankByName = new Map(); // Map keeps first-insertion order
  const errors = [];
  const warnings = [];

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const result = readLine(line);
    if (result === null) return;
    if (result.error) {
      errors.push({ line: lineNumber, message: result.error });
      return;
    }
    if (isBlankByName.has(result.name)) {
      warnings.push({ line: lineNumber, message: MESSAGES.repeated });
    }
    isBlankByName.set(result.name, result.isBlank);
  });

  const keys = [...isBlankByName].map(([name, isBlank]) => ({ name, isBlank }));
  return { keys, errors, warnings };
}
