// The secret patterns (DESIGN §3, D7). Pure data plus small checks: no Express, no database.
//
// Every regex uses the `g` and `d` flags and a named group `value`: the secret itself.
// `d` gives the value's start and end, used for line numbers and overlap (D18).
// Regexes are written so that each start position is tried in linear time (no nested
// repetition), because files can be up to 200 KB.

import { SEVERITY } from './severity.js';

export const MASK = Object.freeze({ PREFIX4: 'prefix4', STARS: 'stars' });

// Random-looking string check (Medium). Named so they can be tuned.
export const MIN_RANDOM_LENGTH = 20;
export const MIN_RANDOM_ENTROPY = 4.0; // bits per character
export const MIN_RANDOM_CHAR_CLASSES = 2; // of: lowercase, uppercase, digits

// Whole-value placeholders the password rule ignores, compared lowercased (D16, D20).
export const PASSWORD_PLACEHOLDERS = Object.freeze(
  new Set(['changeme', 'your-password', 'password-here', 'example', 'xxx']),
);

const PASSWORD_NAME = /password|passwd|pwd/i;

/** Shannon entropy in bits per character. */
export function shannonEntropy(text) {
  const counts = new Map();
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / text.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function charClassCount(text) {
  return [/[a-z]/, /[A-Z]/, /[0-9]/].filter((re) => re.test(text)).length;
}

/** Password rule: keep only real-looking literal values (D8, D16, D20). */
function isRealPassword(match) {
  if (!PASSWORD_NAME.test(match.groups.name)) return false;
  const value = match.groups.value;
  if (value.trim() === '') return false;
  if (value.includes('${')) return false; // template literal reference, not a literal
  if (PASSWORD_PLACEHOLDERS.has(value.toLowerCase())) return false;
  if (/^<.*>$/s.test(value)) return false; // wrapped entirely in < >
  return true;
}

/** Random-string rule: long, varied, and not a URL or path. */
function isRandomLooking(match) {
  const value = match.groups.value;
  if (value.includes('${')) return false; // template literal reference, such as `${process.env.X}`
  if (value.includes('://')) return false;
  if (/^(?:\.\.?\/|\/)/.test(value)) return false;
  if (charClassCount(value) < MIN_RANDOM_CHAR_CLASSES) return false;
  return shannonEntropy(value) >= MIN_RANDOM_ENTROPY;
}

const ROTATE_FIX = 'Revoke it now, create a new one, and load it from an environment variable instead of the code.';

export const SECRET_PATTERNS = Object.freeze([
  {
    type: 'aws_access_key_id',
    severity: SEVERITY.CRITICAL,
    regex: /(?<![A-Za-z0-9])(?<value>AKIA[0-9A-Z]{16})(?![A-Za-z0-9])/dg,
    mask: MASK.PREFIX4,
    fix: `AWS access key ID. ${ROTATE_FIX} Deactivate it in AWS IAM.`,
  },
  {
    // Matched across lines once, BEGIN to END. With no END, the BEGIN line alone still counts.
    type: 'private_key',
    severity: SEVERITY.CRITICAL,
    regex:
      /(?<value>-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----(?:[\s\S]*?-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----)?)/dg,
    mask: MASK.STARS, // D28: the first 4 characters are only dashes
    fix: 'Private key. Remove it from the code, replace the key pair, and keep the new key in a secret store or a file outside the repository.',
  },
  {
    type: 'github_token',
    severity: SEVERITY.CRITICAL,
    regex:
      /(?<![A-Za-z0-9_])(?<value>gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82})(?![A-Za-z0-9_])/dg,
    mask: MASK.PREFIX4,
    fix: `GitHub token. ${ROTATE_FIX} Revoke it in GitHub settings.`,
  },
  {
    type: 'stripe_live_key',
    severity: SEVERITY.CRITICAL,
    regex: /(?<![A-Za-z0-9_])(?<value>sk_live_[A-Za-z0-9]{24,})(?![A-Za-z0-9])/dg,
    mask: MASK.PREFIX4,
    fix: `Stripe live secret key. ${ROTATE_FIX} Roll it in the Stripe dashboard.`,
  },
  {
    type: 'slack_token',
    severity: SEVERITY.CRITICAL,
    regex: /(?<![A-Za-z0-9])(?<value>xox[baprs]-[A-Za-z0-9-]{10,})(?![A-Za-z0-9-])/dg,
    mask: MASK.PREFIX4,
    fix: `Slack token. ${ROTATE_FIX} Revoke it in the Slack app settings.`,
  },
  {
    type: 'google_api_key',
    severity: SEVERITY.HIGH,
    regex: /(?<![A-Za-z0-9_-])(?<value>AIza[0-9A-Za-z_-]{35})(?![A-Za-z0-9_-])/dg,
    mask: MASK.PREFIX4,
    fix: 'Google API key. If it is not meant to be public, regenerate it and load it from an environment variable. If it is, restrict it to your domains and APIs in Google Cloud.',
  },
  {
    // name ["']? (= or :) "value" on one line. The name is checked in code (isRealPassword),
    // not in the regex, to avoid slow backtracking on long words.
    type: 'hardcoded_password',
    severity: SEVERITY.HIGH,
    regex:
      /(?<![A-Za-z0-9_$])(?<name>[A-Za-z_$][A-Za-z0-9_$]*)["']?[ \t]*[:=][ \t]*(?<quote>["'`])(?<value>[^\n]*?)\k<quote>/dg,
    mask: MASK.STARS,
    accept: isRealPassword,
    fix: 'Password written in the code. Change it, and read it from an environment variable such as process.env.DB_PASSWORD.',
  },
  {
    type: 'random_string',
    severity: SEVERITY.MEDIUM,
    regex: new RegExp(
      `(?<quote>["'\`])(?<value>[^\\s"'\`\\\\]{${MIN_RANDOM_LENGTH},})\\k<quote>`,
      'dg',
    ),
    mask: MASK.STARS,
    accept: isRandomLooking,
    fix: 'This looks like it may be a secret. If it is, move it to an environment variable and replace it. If not, you can ignore this.',
  },
]);
