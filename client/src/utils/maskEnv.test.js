import { it, expect } from 'vitest';
import { DOTS, maskEnv } from './maskEnv.js';

it('keeps names and blanks, and hides values at one length', () => {
  expect(maskEnv('DB_URL=postgres://u:p@host\nAPI_KEY=\nexport A="x y"\r\nB=1')).toBe(
    `DB_URL=${DOTS}\nAPI_KEY=\nA=${DOTS}\nB=${DOTS}`,
  );
});

it('hides comments and lines it cannot read, which may hold a value', () => {
  expect(maskEnv('# OLD=hunter2\nhunter2\nhunter2/ab==\nX="hunter2\n\n')).toBe(`# ${DOTS}\n${DOTS}\n${DOTS}\n${DOTS}\n\n`);
});

it('keeps empty text empty, so the placeholder still shows', () => {
  expect(maskEnv('')).toBe('');
});
