// Secrets given away by how they are used. Fake values are built by joining strings.
import { describe, expect, it } from 'vitest';
import { secretScan } from '../src/services/secretScan.js';

const WORD = ['my', 'super', 'secret', 'jwt', 'key'].join('');
const PASSWORD = ['Tr1al', 'Demo', '99'].join('-');
const TOKEN = 'abc123'.repeat(4);
const scan = (content) => secretScan([{ name: 'app.js', content }], 'test-key');

describe('a fallback for an environment variable', () => {
  it.each([
    [`const s = process.env.JWT_SECRET || "${WORD}";`, 'hardcoded_secret'],
    [`const s = process.env['API_KEY'] ?? '${TOKEN}';`, 'hardcoded_secret'],
    [`const p = process.env.DB_PASSWORD || "${PASSWORD}";`, 'hardcoded_password'],
  ])('is High: %s', (line, type) => {
    expect(scan(line)).toMatchObject([{ type, severity: 'high', masked: '****' }]);
  });

  it.each([
    'process.env.PORT || "4000000"',
    'process.env.TOKEN_URL || "https://auth.example.com/token"',
    'process.env.JWT_SECRET || ""',
    'process.env.API_KEY || "your-api-key"',
    'process.env.SECRET_NAME || "database-credentials"',
    'process.env.DB_PASSWORD || config.password',
  ])('is ignored: %s', (line) => expect(scan(`const v = ${line};`)).toEqual([]));
});

describe('a key passed straight to jwt', () => {
  it.each([`jwt.sign({ id: user.id }, "${WORD}")`, `jwt.verify(token, '${WORD}', options)`])('is High: %s', (line) => {
    expect(scan(line)).toMatchObject([{ type: 'hardcoded_secret', severity: 'high' }]);
  });

  it.each(['jwt.sign(user, secret, { expiresIn: "1h" })', 'jwt.verify(token, process.env.JWT_SECRET)'])('is ignored: %s', (line) =>
    expect(scan(line)).toEqual([]),
  );
});

describe('other places a key is written', () => {
  it('reports a Bearer token', () => {
    expect(scan(`headers = { Authorization: "Bearer ${TOKEN}" };`)).toMatchObject([{ severity: 'medium' }]);
  });

  it('reports a secret made only of letters', () => {
    expect(scan(`const JWT_SECRET = "${WORD}";`)).toMatchObject([{ type: 'hardcoded_secret', severity: 'medium' }]);
  });

  it.each(['`Bearer ${token}`', '"Bearer authentication-is-required"', 'const appSecretName = "database-credentials";'])(
    'ignores %s',
    (line) => expect(scan(line)).toEqual([]),
  );

  it('stays quick on 200 KB of awkward text', () => {
    const started = Date.now();
    for (const piece of ['process.env.A || "', 'jwt.sign(a, ', 'jwt.sign({', 'Bearer ']) {
      scan(piece.repeat(Math.ceil((200 * 1024) / piece.length)));
    }
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
