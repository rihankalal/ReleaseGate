import { describe, expect, it } from 'vitest';
import { secretScan } from '../src/services/secretScan.js';

// Fake secrets are built by joining strings, so the repository never holds one in one piece.
const PASSWORD = ['Tr1al', 'Demo', '99'].join('-');
const API_KEY = 'abc123'.repeat(3);

const scan = (content, name = 'app.js') => secretScan([{ name, content }], 'test-key');
const types = (content, name) => scan(content, name).map((f) => f.type);

describe('a password inside a connection URL', () => {
  it.each(['mongodb', 'mongodb+srv', 'postgres', 'postgresql', 'mysql', 'redis', 'amqp', 'https'])('is High in a %s URL', (scheme) => {
    const findings = scan(`const url = "${scheme}://admin:${PASSWORD}@db.internal/app";`);
    expect(findings).toMatchObject([{ type: 'url_password', severity: 'high', masked: '****', line: 1 }]);
  });

  it.each([
    'mongodb://localhost:27017/app',
    'mongodb://admin:${DB_PASSWORD}@db/app',
    'mongodb://user:password@localhost/app',
    'mongodb://user:<password>@cluster/app',
    'https://example.com:8080/a@b',
  ])('is not reported for %s', (url) => {
    expect(types(`const url = \`${url}\`;`)).not.toContain('url_password');
  });
});

describe('an unquoted password in a config file', () => {
  it.each([
    ['config.yaml', `db:\n  password: ${PASSWORD}`],
    ['docker-compose.yml', `environment:\n  - POSTGRES_PASSWORD=${PASSWORD}`],
    ['app.properties', `spring.datasource.password=${PASSWORD}`],
    ['settings.ini', `pwd = ${PASSWORD} # admin`],
    ['run.sh', `export DB_PASSWORD=${PASSWORD}\r\n`],
  ])('is found in %s', (name, content) => {
    expect(types(content, name)).toEqual(['hardcoded_password']);
  });

  it.each(['password: ${DB_PASSWORD}', 'password: $DB_PASSWORD', 'password: changeme', 'password: null', 'password:', 'password_file: true'])(
    'ignores "%s"',
    (line) => expect(types(line, 'config.yaml')).toEqual([]),
  );

  it('does not treat code as a config file', () => {
    expect(types('const login = {\n  password: req.body.password,\n};')).toEqual([]);
  });
});

describe('a key written next to a telling name', () => {
  it.each(['apiKey', 'API_KEY', 'client_secret', 'authToken', 'accessKey'])('reports %s as Medium', (name) => {
    const findings = scan(`const ${name} = "${API_KEY}";`);
    expect(findings).toMatchObject([{ type: 'hardcoded_secret', severity: 'medium', masked: '****' }]);
  });

  it.each([
    'const tokenUrl = "https://auth.example.com/oauth2/token";',
    'const apiKey = process.env.API_KEY;',
    'const secretName = "database-credentials";',
    'const apiKey = "your-api-key-here-1";',
    'const tokenType = "Bearer";',
  ])('ignores %s', (line) => expect(types(line)).toEqual([]));
});

it('the new rules stay quick on 200 KB of awkward text', () => {
  const size = 200 * 1024;
  const fill = (piece) => piece.repeat(Math.ceil(size / piece.length));
  const started = Date.now();
  for (const piece of ['http://a:', 'mysql://', 'password: ', '- ', 'token = "', 'a.', ' \t']) {
    secretScan([{ name: 'a.yaml', content: fill(piece) }], 'test-key');
  }
  expect(Date.now() - started).toBeLessThan(2000);
});
