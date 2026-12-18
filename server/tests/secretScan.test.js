import { describe, it, expect } from 'vitest';
import { secretScan } from '../src/services/secretScan.js';
import { PASSWORD_PLACEHOLDERS } from '../src/services/secretPatterns.js';

// Every fake secret is built by joining strings (SPEC "Tests that must pass"),
// so no realistic key is ever written out in full in the repository.
const KEY = 'test-only-fingerprint-key-0123456789abcdef';
const FAKE = Object.freeze({
  aws: 'AKIA' + 'Q7RX2M9T' + 'K4LP8VWZ',
  aws2: 'AKIA' + 'B3NC6DFG' + 'H8JK1MPQ',
  privateKey: [
    '-----BEGIN ' + 'RSA PRIVATE KEY-----',
    'MIIEow' + 'IBAAKCAQEA7f3kQ9xY2bZ',
    'q8Lm4Rt' + 'Vw1Np6Hs3Jd',
    '-----END ' + 'RSA PRIVATE KEY-----',
  ].join('\n'),
  github: 'ghp_' + 'A1b2C3d4'.repeat(4) + 'E5f6',
  stripe: 'sk_' + 'live_' + 'Z9y8X7w6'.repeat(3),
  slack: 'xox' + 'b-' + '1234567890' + '-AbCdEfGhIj',
  google: 'AIza' + 'Sy' + 'D4f7Hj2Kl9'.repeat(3) + 'Qw3', // AIza + 35
  random: 'kX9pQ2mZ' + '7vR4tL8w' + 'N3bY6cH1' + 'jF5gD0sA',
});

const scan = (content, name = 'app.js') => secretScan([{ name, content }], KEY);
const types = (findings) => findings.map((f) => f.type);

describe('secretScan: Critical patterns (AC-12)', () => {
  it.each([
    ['aws_access_key_id', `const key = "${FAKE.aws}";`],
    ['private_key', FAKE.privateKey],
    ['github_token', `token: '${FAKE.github}'`],
    ['stripe_live_key', `stripe(${JSON.stringify(FAKE.stripe)})`],
    ['slack_token', `SLACK=${FAKE.slack}`],
  ])('finds a %s as Critical', (type, content) => {
    const findings = scan(content);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ kind: 'secret', type, severity: 'critical' });
  });

  it('finds a fine-grained GitHub token', () => {
    const findings = scan(`const t = "${'github_pat_' + 'Ab1_'.repeat(20) + 'Zz'}";`);
    expect(types(findings)).toEqual(['github_token']);
  });
});

describe('secretScan: High patterns (AC-13)', () => {
  it('finds a Google API key as High', () => {
    const findings = scan(`const maps = '${FAKE.google}';`);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ type: 'google_api_key', severity: 'high' });
  });

  it.each([
    ['const password = "hunter2-real";'],
    ['const dbPassword = \'s3cr3t\';'],
    ['DB_PWD: "letmein99"'],
    ['{ "passwd": "abc123" }'],
    ['user.password = `plain-text-pass`;'],
  ])('finds a hardcoded password as High: %s', (content) => {
    const findings = scan(content);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ type: 'hardcoded_password', severity: 'high' });
  });
});

describe('secretScan: password rule ignores non-secrets (AC-14)', () => {
  it.each([
    ['an empty value', 'const password = "";'],
    ['a blank value', "const password = '   ';"],
    ['a reference', 'const password = process.env.DB_PASSWORD;'],
    ['a template reference', 'const password = `${process.env.DB_PASSWORD}`;'],
    ['a value wrapped in < >', 'password: "<your password>"'],
    ['an uppercase placeholder', 'const password = "EXAMPLE";'],
    ['a comparison', 'if (password === "admin") deny();'],
    ...[...PASSWORD_PLACEHOLDERS].map((p) => [`placeholder "${p}"`, `const password = "${p}";`]),
  ])('ignores %s', (_label, content) => {
    expect(scan(content)).toEqual([]);
  });

  it.each(['myexample99', 'changeme123', 'xxxx', 'not <a> placeholder'])(
    'still reports "%s", because a placeholder must match the whole value (D20)',
    (value) => {
      expect(types(scan(`const password = "${value}";`))).toEqual(['hardcoded_password']);
    },
  );
});

describe('secretScan: Medium (AC-15)', () => {
  it('finds a random-looking string as Medium', () => {
    const findings = scan(`const token = "${FAKE.random}";`);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ type: 'random_string', severity: 'medium' });
  });
});

describe('secretScan: normal code (AC-16)', () => {
  it('finds nothing in ordinary code', () => {
    const code = [
      "import express from 'express';",
      "import { readFile } from './utils/readFileContents.js';",
      "import Layout from '../components/ApplicationLayout.jsx';",
      "const API_URL = 'https://api.example.com/v1/users/profile';",
      "const route = '/api/projects/:id/environments/:name';",
      "const message = 'Please enter your password to continue';",
      'const title = "Release checklist for the shop application";',
      "export const handlerName = 'getUserProfileSettings';",
      'const header = "Content-Security-Policy";',
      'function check(password) {',
      "  if (password === '') return false;",
      '  return password.length > 8;',
      '}',
      'const config = { port: 4000, password: process.env.DB_PASSWORD };',
      '// TODO: rotate the password every 90 days',
    ].join('\n');

    expect(scan(code)).toEqual([]);
  });

  it('returns no findings for no files', () => {
    expect(secretScan([], KEY)).toEqual([]);
  });
});

describe('secretScan: file and line (AC-17)', () => {
  it('reports the file name and line number', () => {
    const findings = scan(`// config\n\nconst key = "${FAKE.aws}";\n`, 'src/config.js');
    expect(findings[0]).toMatchObject({ file: 'src/config.js', line: 3 });
  });

  it('counts lines correctly with Windows line endings', () => {
    const findings = scan(`// a\r\n// b\r\n// c\r\nconst key = "${FAKE.aws}";`);
    expect(findings[0].line).toBe(4);
  });

  it('reports a multi-line private key once, on its BEGIN line', () => {
    const findings = scan(`const a = 1;\n${FAKE.privateKey}\nconst b = 2;`, 'id_rsa.js');
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ type: 'private_key', file: 'id_rsa.js', line: 2 });
  });

  it('still reports a private key with no END line', () => {
    const findings = scan(`\n\n${'-----BEGIN ' + 'PRIVATE KEY-----'}\nMIIEvQIBADAN`);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ type: 'private_key', line: 3 });
  });

  it('returns findings in file order, then line order', () => {
    const findings = secretScan(
      [
        { name: 'b.js', content: `const p = "${FAKE.google}";\nconst k = "${FAKE.aws}";` },
        { name: 'a.js', content: `const password = "hunter2-real";` },
      ],
      KEY,
    );
    expect(findings.map((f) => [f.file, f.line])).toEqual([
      ['b.js', 1],
      ['b.js', 2],
      ['a.js', 1],
    ]);
  });
});

describe('secretScan: masks and no raw secret (AC-18, D17, D28)', () => {
  it.each([
    ['aws_access_key_id', `k = "${FAKE.aws}"`, 'AKIA****'],
    ['google_api_key', `k = "${FAKE.google}"`, 'AIza****'],
    ['github_token', `k = "${FAKE.github}"`, 'ghp_****'],
    ['private_key (D28)', FAKE.privateKey, '****'],
    ['hardcoded_password', 'const password = "hunter2-real";', '****'],
    ['random_string', `const t = "${FAKE.random}";`, '****'],
  ])('masks a %s as %s', (_type, content, masked) => {
    expect(scan(content)[0].masked).toBe(masked);
  });

  it('every finding has a fix', () => {
    const findings = scan(`a = "${FAKE.aws}"\nconst password = "hunter2-real";\nt = "${FAKE.random}"`);
    expect(findings).toHaveLength(3);
    for (const f of findings) expect(f.fix.length).toBeGreaterThan(10);
  });

  it('never includes a raw secret in the findings', () => {
    const secrets = [FAKE.aws, FAKE.github, FAKE.stripe, FAKE.slack, FAKE.google, FAKE.random, 'hunter2-real'];
    const content = [
      ...secrets.slice(0, -1).map((s, i) => `const v${i} = "${s}";`),
      'const password = "hunter2-real";',
      FAKE.privateKey,
    ].join('\n');

    const findings = scan(content);
    const serialised = JSON.stringify(findings);

    expect(findings).toHaveLength(8);
    for (const secret of secrets) expect(serialised).not.toContain(secret);
    expect(serialised).not.toContain('MIIEow');
    expect(Object.keys(findings[0]).sort()).toEqual(
      ['file', 'fingerprint', 'fix', 'kind', 'line', 'masked', 'severity', 'type'].sort(),
    );
  });
});

describe('secretScan: fingerprints (AC-19)', () => {
  it('gives the same secret in two files the same fingerprint', () => {
    const [a, b] = secretScan(
      [
        { name: 'a.js', content: `const k = "${FAKE.aws}";` },
        { name: 'b.js', content: `\n\nexport const key = '${FAKE.aws}';` },
      ],
      KEY,
    );
    expect(a.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it('gives a different secret a different fingerprint', () => {
    const [a, b] = scan(`k1 = "${FAKE.aws}"\nk2 = "${FAKE.aws2}"`);
    expect(a.fingerprint).not.toBe(b.fingerprint);
  });

  it('depends on the fingerprint key', () => {
    const content = `k = "${FAKE.aws}"`;
    const one = secretScan([{ name: 'a.js', content }], KEY)[0].fingerprint;
    const other = secretScan([{ name: 'a.js', content }], 'another-key-for-tests-0123456789ab')[0].fingerprint;
    expect(one).not.toBe(other);
  });

  it('gives a private key the same fingerprint with LF or CRLF line endings', () => {
    const lf = scan(FAKE.privateKey)[0].fingerprint;
    const crlf = scan(FAKE.privateKey.replace(/\n/g, '\r\n'))[0].fingerprint;
    expect(crlf).toBe(lf);
  });
});

describe('secretScan: one finding per piece of text (AC-64, D18)', () => {
  it('reports password = "<AWS key>" as one Critical finding', () => {
    const findings = scan(`const password = "${FAKE.aws}";`);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ type: 'aws_access_key_id', severity: 'critical' });
  });

  it('reports a random-looking password as one High finding', () => {
    const findings = scan(`const password = "${FAKE.random}";`);
    expect(types(findings)).toEqual(['hardcoded_password']);
  });

  it('keeps separate secrets on the same line', () => {
    const findings = scan(`const a = "${FAKE.aws}", b = "${FAKE.google}";`);
    expect(types(findings)).toEqual(['aws_access_key_id', 'google_api_key']);
  });
});

describe('secretScan: input and size', () => {
  it('throws when the fingerprint key is missing', () => {
    expect(() => secretScan([], '')).toThrow(TypeError);
    expect(() => secretScan([], undefined)).toThrow(TypeError);
  });

  it('throws when files is not a list', () => {
    expect(() => secretScan(null, KEY)).toThrow(TypeError);
  });

  it('scans 200 KB worst-case text quickly (no slow regex backtracking)', () => {
    const size = 200 * 1024;
    const started = Date.now();
    scan('a'.repeat(size));
    scan('"' + 'a'.repeat(size));
    scan('password = "' + 'x'.repeat(size));
    scan('-----BEGIN ' + 'PRIVATE KEY-----' + '\n'.repeat(size));
    scan(' '.repeat(size) + '=');
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
