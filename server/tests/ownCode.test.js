// ReleaseGate must not cry wolf on its own source, or on ordinary labels that mention a password.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { secretScan } from '../src/services/secretScan.js';

const scan = (content, name = 'app.js') => secretScan([{ name, content }], 'test-key');

const sources = (folder) =>
  readdirSync(fileURLToPath(new URL(folder, import.meta.url)), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(js|jsx)$/.test(entry.name) && !entry.name.includes('.test.'))
    .map((entry) => `${entry.parentPath}/${entry.name}`);

describe('false alarms', () => {
  it('finds nothing in the app’s own source', () => {
    const files = [...sources('../src/'), ...sources('../../client/src/')].map((name) => ({
      name,
      content: readFileSync(name, 'utf8'),
    }));
    expect(files.length).toBeGreaterThan(20);
    expect(secretScan(files, 'test-key').map((f) => `${f.file}:${f.line} ${f.type}`)).toEqual([]);
  });

  it.each([
    "const labels = { hardcoded_password: 'Hardcoded password' };",
    'const passwordLabel = "Enter your password";',
    'const passwordField = "password";',
    'const url_password = "Password in a URL";',
    'const tokenStorageKey = "auth_token_v2_cache";',
    'const secretHeader = "x-webhook-secret-v2";',
  ])('ignores %s', (line) => expect(scan(line)).toEqual([]));

  it('still reports a weak password that is the word itself', () => {
    expect(scan('const password = "password";')).toMatchObject([{ type: 'hardcoded_password' }]);
  });
});
