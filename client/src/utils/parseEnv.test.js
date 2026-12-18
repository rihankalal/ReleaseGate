import { describe, it, expect } from 'vitest';
import { parseEnv, MESSAGES } from './parseEnv.js';

const keysOf = (text) => parseEnv(text).keys;

describe('parseEnv: valid lines (AC-6)', () => {
  it('handles comments, blank lines, quotes, export and values containing =', () => {
    const text = [
      '# Database',
      '',
      'DB_URL=postgres://user:pass@host/db?sslmode=require',
      "API_KEY='abc123'",
      'SECRET_TOKEN="xyz"',
      '   ',
      'export REGION=eu-west-1',
      'EMPTY=',
      'EMPTY_QUOTED=""',
      "EMPTY_SINGLE=''",
      'SPACES_ONLY="   "',
      '  INDENTED = value  ',
    ].join('\n');

    const result = parseEnv(text);

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.keys).toEqual([
      { name: 'DB_URL', isBlank: false },
      { name: 'API_KEY', isBlank: false },
      { name: 'SECRET_TOKEN', isBlank: false },
      { name: 'REGION', isBlank: false },
      { name: 'EMPTY', isBlank: true },
      { name: 'EMPTY_QUOTED', isBlank: true },
      { name: 'EMPTY_SINGLE', isBlank: true },
      { name: 'SPACES_ONLY', isBlank: true },
      { name: 'INDENTED', isBlank: false },
    ]);
  });

  it('treats a value that is only = signs as filled', () => {
    expect(keysOf('A==')).toEqual([{ name: 'A', isBlank: false }]);
  });

  it('works with Windows line endings', () => {
    const result = parseEnv('A=1\r\nB=\r\n# c\r\nC="x"\r\n');
    expect(result.keys).toEqual([
      { name: 'A', isBlank: false },
      { name: 'B', isBlank: true },
      { name: 'C', isBlank: false },
    ]);
    expect(result.errors).toEqual([]);
  });

  it('returns nothing for empty input', () => {
    expect(parseEnv('')).toEqual({ keys: [], errors: [], warnings: [] });
    expect(parseEnv(undefined)).toEqual({ keys: [], errors: [], warnings: [] });
  });
});

describe('parseEnv: comments after values', () => {
  it.each([
    ['A=abc #note', false],
    ['A=abc\t#note', false],
    ['A=   # note', true],
    ['A= #', true],
    ['A=abc#def', false],
    ['A=#abc', false], // no whitespace before #, so it is the value
    ['A="a b" # note', false],
    ['A="x"#note', false],
    ['A="" # note', true],
    ["A='' #note", true],
    ['A="a # not a comment"', false],
    ['A="  " # note', true],
  ])('%s gives isBlank %s', (line, isBlank) => {
    const result = parseEnv(line);
    expect(result.errors).toEqual([]);
    expect(result.keys).toEqual([{ name: 'A', isBlank }]);
  });

  it('allows an escaped quote inside double quotes', () => {
    const result = parseEnv('A="say \\"hi\\"" # note');
    expect(result.errors).toEqual([]);
    expect(result.keys).toEqual([{ name: 'A', isBlank: false }]);
  });
});

describe('parseEnv: malformed lines (AC-7)', () => {
  it.each([
    ['no =', 'JUST_A_NAME', MESSAGES.missingEquals],
    ['a name starting with a digit', '1ABC=x', MESSAGES.invalidName],
    ['a name with a dash', 'MY-KEY=x', MESSAGES.invalidName],
    ['an empty name', '=x', MESSAGES.invalidName],
    ['an unclosed double quote', 'A="abc', MESSAGES.unclosedQuote],
    ['an unclosed single quote', "A='abc", MESSAGES.unclosedQuote],
    ['text after a closing quote', 'A="a"b', MESSAGES.textAfterQuote],
  ])('reports %s with its line number and leaves it out', (_label, badLine, message) => {
    const result = parseEnv(['GOOD=1', badLine, 'ALSO_GOOD='].join('\n'));

    expect(result.errors).toEqual([{ line: 2, message }]);
    expect(result.keys).toEqual([
      { name: 'GOOD', isBlank: false },
      { name: 'ALSO_GOOD', isBlank: true },
    ]);
  });
});

describe('parseEnv: repeated names', () => {
  it('uses the last occurrence and warns on the repeat', () => {
    const result = parseEnv(['A=filled', 'B=1', 'A='].join('\n'));

    expect(result.keys).toEqual([
      { name: 'A', isBlank: true },
      { name: 'B', isBlank: false },
    ]);
    expect(result.warnings).toEqual([{ line: 3, message: 'listed twice; the last one is used' }]);
    expect(result.errors).toEqual([]);
  });

  it('works the other way round too', () => {
    const result = parseEnv('A=\nA=filled');
    expect(result.keys).toEqual([{ name: 'A', isBlank: false }]);
    expect(result.warnings).toEqual([{ line: 2, message: MESSAGES.repeated }]);
  });

  it('warns on every later repeat', () => {
    expect(parseEnv('A=1\nA=2\nA=').warnings.map((w) => w.line)).toEqual([2, 3]);
  });
});

describe('parseEnv: values never leave it (privacy)', () => {
  const values = [
    'postgres-' + 'marker-' + 'db-url-7f3a',
    'sk_' + 'marker_' + 'stripe_91c2',
    'marker-' + 'quoted-' + 'b8e1',
    'marker-' + 'single-' + 'c4d9',
    'marker-' + 'export-' + 'e2f0',
    'marker-' + 'repeat-' + 'a5b6',
    'marker-' + 'bad-line-' + '0d1e',
  ];
  const text = [
    `DB_URL=${values[0]}`,
    `STRIPE_KEY=${values[1]} # live key`,
    `QUOTED="${values[2]}"`,
    `SINGLE='${values[3]}'`,
    `export EXPORTED=${values[4]}`,
    `QUOTED=${values[5]}`,
    `${values[6]}`, // a line with no = (the text itself must not be echoed)
    `BAD-NAME=${values[0]}`,
  ].join('\n');

  it('the request body the page sends contains no values', () => {
    const body = JSON.stringify({ keys: parseEnv(text).keys });
    for (const value of values) expect(body).not.toContain(value);
  });

  it('the whole result, including errors and warnings, contains no values', () => {
    const result = parseEnv(text);
    const everything = JSON.stringify(result);

    expect(result.errors).toHaveLength(2);
    expect(result.warnings).toHaveLength(1);
    for (const value of values) expect(everything).not.toContain(value);
  });

  it('every key has exactly name and isBlank', () => {
    for (const key of parseEnv(text).keys) {
      expect(Object.keys(key).sort()).toEqual(['isBlank', 'name']);
    }
  });
});
