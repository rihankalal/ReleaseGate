// The main workflows, walked in a real browser with accessibility checks at laptop and phone widths.
// Run with: npm run test:e2e (MongoDB must be running).
import { OUT, browser, dbName, fail, failures, mongoose, page, say, server } from './setup.js';
import { debtAndErrors } from './flows/debt-and-errors.js';
import { files } from './flows/files.js';
import { firstRun } from './flows/first-run.js';
import { keyboard } from './flows/keyboard.js';
import { results } from './flows/results.js';
import { verdicts } from './flows/verdicts.js';

try {
  const { projectUrl } = await firstRun();
  const { oldCheck } = await results();
  await files({ projectUrl });
  await verdicts({ projectUrl });
  await keyboard();
  await debtAndErrors({ projectUrl, oldCheck });
} catch (err) {
  fail();
  say('FAIL', err.stack.slice(0, 1800), 'at', page.url());
  await page.screenshot({ path: `${OUT}failure.png`, fullPage: true });
} finally {
  await browser.close();
  server.close();
  if (dbName.startsWith('releasegate_ui') && dbName.endsWith('_test')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  say(failures() === 0 ? 'ALL PASS' : `${failures()} FAILED`);
  process.exit(failures() === 0 ? 0 : 1);
}
