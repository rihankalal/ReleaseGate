// Overdue debt, then loading and failure states.
import {
  AWS,
  KEY,
  VALUE,
  base,
  check,
  logs,
  ok,
  page,
  pageErrors,
  seedDemo,
  shot,
  todayIST,
  verdict,
} from '../setup.js';

export async function debtAndErrors({ projectUrl, oldCheck }) {
  await seedDemo({ fingerprintKey: KEY, today: todayIST() });
  await page.goto(base);
  await page.getByRole('link', { name: 'Demo project' }).waitFor();
  await shot('projects');
  await page.getByRole('link', { name: 'Demo project' }).click();
  await page.getByText('1 open debt, 1 overdue').waitFor();
  await shot('project');
  await check('const a = 1;');
  await verdict('Blocked by debt');
  ok('MW-5 demo is blocked by overdue debt', await page.getByText('Overdue debt: DB_URL').isVisible());
  await shot('result-debt');
  await page.getByRole('link', { name: 'Debt and history' }).click();
  await page.getByRole('heading', { name: 'Check history' }).waitFor();
  ok('debt page shows Overdue', await page.getByText('Overdue, 2 days late', { exact: true }).isVisible());
  ok('history rows show the route and seconds', /Development → Production/.test(await page.locator('.past-check').first().innerText()) && /\d\d:\d\d:\d\d/.test(await page.locator('.past-check').first().innerText()));
  await shot('debt');
  await page.getByRole('link', { name: 'Run a check to close this' }).click();
  await page.waitForFunction(() => document.activeElement.type === 'file');
  ok('debt button opens the check form with its environments', (await page.locator('select').evaluateAll((all) => all.map((e) => e.selectedOptions[0].text).join('>'))) === 'Development>Production');
  ok('no browser errors in the workflow', pageErrors.length === 0, pageErrors.join(' | '));

  for (const [name, path] of [['projects', '/'], ['project', new URL(projectUrl).pathname], ['result', new URL(oldCheck).pathname], ['debt', `${new URL(projectUrl).pathname}/debts`], ['environments', `${new URL(projectUrl).pathname}/environments`]]) {
    let mode = 'slow';
    await page.route('**/api/**', async (route) => {
      if (mode === 'fail') return route.abort();
      await new Promise((r) => setTimeout(r, 400));
      return route.continue().catch(() => {});
    });
    await page.goto(base + path);
    await page.getByText(/^Loading/).waitFor();
    mode = 'fail';
    await page.goto(base + path);
    await page.getByText('Could not reach the server').waitFor();
    await page.unroute('**/api/**');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByText('Could not reach the server').waitFor({ state: 'detached' });
    ok(`AC-54 ${name}: loading, error, retry`, true);
  }
  ok('AC-30 server log has no code or values', logs.length > 10 && !logs.some((l) => l.includes(VALUE) || l.includes(AWS) || l.includes('const ')));
}
