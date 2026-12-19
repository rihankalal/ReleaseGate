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

// Names that say the value is about a password or key, not the thing itself.
const DESCRIBING_NAME = /(?:field|label|type|input|column|placeholder|message|hint|prompt|title|header|prefix|path|storage[_-]?key)$/i;

/** A sentence that mentions passwords, such as a label on a form. */
const isWording = (value) => /\s/.test(value) && /password|passwd/i.test(value);

/** Password rule: keep only real-looking literal values (D8, D16, D20, D37). */
function isRealPassword(match) {
  const { name, value } = match.groups;
  if (!PASSWORD_NAME.test(name) || DESCRIBING_NAME.test(name) || isWording(value)) return false;
  if (value.trim() === '') return false;
  if (value.includes('${')) return false; // template literal reference, not a literal
  if (PASSWORD_PLACEHOLDERS.has(value.toLowerCase())) return false;
  if (/^<.*>$/s.test(value)) return false; // wrapped entirely in < >
  return true;
}

// Words that show a connection URL holds an example, not a password.
const URL_PLACEHOLDERS = Object.freeze(new Set([...PASSWORD_PLACEHOLDERS, 'password', 'pass', 'pwd', 'secret']));

function isRealUrlPassword(match) {
  const { value } = match.groups;
  return !value.includes('${') && !/^<.*>$/.test(value) && !URL_PLACEHOLDERS.has(value.toLowerCase());
}

/** An unquoted value: references, anchors and empty words are not passwords. */
function isUnquotedPassword(match) {
  if (/^(?:[$%&*!{[|>~]|(?:true|false|null|none)$)/i.test(match.groups.value)) return false;
  return isRealPassword(match);
}

const SECRET_NAME = /api[_-]?key|secret|token|access[_-]?key/i;
const MIN_NAMED_SECRET_LENGTH = 12;

/** A key too repetitive to look random, but written next to a name that says what it is. */
function isNamedSecret(match) {
  const { name, value } = match.groups;
  if (!SECRET_NAME.test(name) || value.length < MIN_NAMED_SECRET_LENGTH) return false;
  if (DESCRIBING_NAME.test(name) || /(?:name|url|uri)$/i.test(name)) return false;
  if (NOT_A_KEY.test(value) || !/[A-Za-z]/.test(value)) return false;
  return /[0-9]/.test(value) || OWN_SECRET_NAME.test(name);
}

// Text that shows a value is a placeholder, a reference or a URL.
const NOT_A_KEY = /\s|\$\{|:\/\/|your|example|changeme|xxxx|^<.*>$/i;
// Names of secrets a team makes up itself, which may hold no digit.
const OWN_SECRET_NAME = /(?:(?:jwt|session|client|app|cookie|auth)[_-]?secret|^secret)(?:[_-]?key)?$/i;

const MIN_FALLBACK_LENGTH = 6;

/** A literal that stands in when an environment variable is not set. */
function isFallbackFor(namePattern) {
  return (match) => {
    const { name, value } = match.groups;
    if (!namePattern.test(name) || /(?:url|uri|path|name|file|id|header|prefix|ttl|expiry|expires_in)$/i.test(name)) return false;
    return value.length >= MIN_FALLBACK_LENGTH && !NOT_A_KEY.test(value) && !PASSWORD_PLACEHOLDERS.has(value.toLowerCase());
  };
}

const ENV_FALLBACK =
  /process\.env(?:\.|\[["'])(?<name>[A-Za-z0-9_]{1,100})(?:["']\])?[ \t]*(?:\|\||\?\?)[ \t]*(?<quote>["'`])(?<value>[^\n"'`]*)\k<quote>/dg;

const isBearerToken = (match) => /[0-9]/.test(match.groups.value) && /[A-Za-z]/.test(match.groups.value);

// Files where a value is normally written without quotes.
const CONFIG_FILE = /(?:\.(?:ya?ml|properties|ini|conf|cfg|toml|sh)|(?:^|[\\/])Dockerfile)$/i;

// name ["']? (= or :) "value" on one line. The name is checked in code, not in the regex,
// to avoid slow backtracking on long words.
const NAMED_VALUE =
  /(?<![A-Za-z0-9_$])(?<name>[A-Za-z_$][A-Za-z0-9_$]*)["']?[ \t]*[:=][ \t]*(?<quote>["'`])(?<value>[^\n]*?)\k<quote>/dg;

const PASSWORD_FIX =
  'Password written in the code. Change it, and read it from an environment variable such as process.env.DB_PASSWORD.';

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
    type: 'url_password',
    severity: SEVERITY.HIGH,
    regex:
      /(?<![A-Za-z0-9])(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|rediss?|amqps?|https?|ftp):\/\/[^\s/:@"'`]{0,100}:(?<value>[^\s/@"'`]{1,200})@/dg,
    mask: MASK.STARS,
    accept: isRealUrlPassword,
    fix: 'Password inside a connection URL. Change it, and read the whole URL from an environment variable.',
  },
  {
    type: 'hardcoded_password',
    severity: SEVERITY.HIGH,
    regex: NAMED_VALUE,
    mask: MASK.STARS,
    accept: isRealPassword,
    fix: PASSWORD_FIX,
  },
  {
    type: 'hardcoded_password',
    severity: SEVERITY.HIGH,
    files: CONFIG_FILE,
    regex:
      /^[ \t]*(?:-[ \t]+|export[ \t]+|ENV[ \t]+)?(?<name>[A-Za-z_][A-Za-z0-9_.-]*)[ \t]*[:=][ \t]*(?<value>[^\s"'`#][^\s#]*)[ \t\r]*(?:#.*)?$/dgm,
    mask: MASK.STARS,
    accept: isUnquotedPassword,
    fix: PASSWORD_FIX,
  },
  {
    type: 'hardcoded_password',
    severity: SEVERITY.HIGH,
    regex: ENV_FALLBACK,
    mask: MASK.STARS,
    accept: isFallbackFor(PASSWORD_NAME),
    fix: PASSWORD_FIX,
  },
  {
    type: 'hardcoded_secret',
    severity: SEVERITY.HIGH,
    regex: ENV_FALLBACK,
    mask: MASK.STARS,
    accept: isFallbackFor(/secret|token|api[_-]?key|access[_-]?key|private[_-]?key/i),
    fix: 'A real key stands in when the environment variable is missing. Remove the fallback and stop the app if the variable is not set.',
  },
  {
    type: 'hardcoded_secret',
    severity: SEVERITY.HIGH,
    regex:
      /(?<![A-Za-z0-9_$])jwt\.(?:sign|verify)\([ \t]*(?:\{[^{}\n]{0,200}\}|[\w.$]{1,100})[ \t]*,[ \t]*(?<quote>["'`])(?<value>[^\n"'`$]{1,200})\k<quote>/dg,
    mask: MASK.STARS,
    fix: 'The token signing key is written in the code. Change it, and read it from an environment variable.',
  },
  {
    type: 'hardcoded_secret',
    severity: SEVERITY.MEDIUM,
    regex: /(?<![A-Za-z0-9])Bearer (?<value>[A-Za-z0-9._~+/=-]{20,500})/dg,
    mask: MASK.STARS,
    accept: isBearerToken,
    fix: 'A token is written into a request header. Read it from an environment variable, and replace it if it is real.',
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
    fix: 'This looks like it may be a secret. If it is, move it to an environment variable and replace it. If not, mark it as expected.',
  },
  {
    // After the random rule: at the same severity the earlier row wins.
    type: 'hardcoded_secret',
    severity: SEVERITY.MEDIUM,
    regex: NAMED_VALUE,
    mask: MASK.STARS,
    accept: isNamedSecret,
    fix: 'A key or token written in the code. Move it to an environment variable and replace it. If it is not a secret, mark it as expected.',
  },
]);
