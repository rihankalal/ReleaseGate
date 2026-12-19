// Blocked, overridden and older results.
import {
  AWS,
  RANDOM,
  button,
  cards,
  check,
  choose,
  gateAngle,
  ok,
  page,
  say,
  shot,
  verdict,
} from '../setup.js';

export async function results() {
  await button('Run check').click();
  await page.getByText('Choose where the release comes from.').waitFor();
  ok('Run check without environments: focus on the first one', await page.evaluate(() => document.activeElement.tagName === 'SELECT'));
  await choose('Production', 'Production');
  await page.getByText('Choose a different environment').waitFor();
  await shot('project-errors');

  await check(`const key = "${AWS}";\nconst t = "${RANDOM}";`);
  await verdict('Blocked');
  await page.waitForTimeout(600);
  ok('gate is closed for Blocked', (await gateAngle()) === 0);
  ok('the verdict has focus for screen readers', await page.evaluate(() => document.activeElement.tagName === 'H1'));
  ok('header chips', (await page.locator('.route .chip').allInnerTexts()).join('>') === 'Development>Production');
  ok('score is one block', (await page.locator('.score strong').innerText()) === '75 / 100');
  say('cards', JSON.stringify(await cards()));
  ok('MW-2 one critical, one high', (await page.locator('.severity-critical').count()) === 1 && (await page.locator('.severity-high').count()) === 1);
  ok('MW-3 only the High one has an override', (await button('Override').count()) === 1);
  ok('Critical says Fix required', await page.getByText('Fix required', { exact: true }).isVisible());
  ok('full secret is not on the page', !(await page.content()).includes(AWS));
  await shot('result-blocked');
  const oldCheck = page.url();

  await page.getByRole('link', { name: 'Run another check' }).click();
  await check('const key = process.env.KEY;');
  await page.getByText('No secrets found').waitFor();
  await button('Override').click();
  const due = await page.getByLabel('Fix by').inputValue();
  ok('due date defaults to 3 days', due === new Date(Date.now() + 5.5 * 36e5 + 3 * 864e5).toISOString().slice(0, 10), due);
  await page.getByLabel('Owner').fill('   ');
  await button('Override and record debt').click();
  await page.getByText('Enter who will fix it.').waitFor();
  await page.getByText('Enter why it can wait.').waitFor();
  await shot('override-error');
  await page.getByLabel('Owner').fill('Asha');
  await page.getByLabel('Reason').fill('Database not ready');
  await button('Override and record debt').click();
  await verdict('Passed with notes');
  await page.waitForTimeout(600);
  ok('MW-4 override gives Passed with notes, gate half way', (await gateAngle()) === -32);
  ok('the new verdict is announced', (await page.locator('[role=status].sr-only').innerText()).includes('Passed with notes'));
  ok('focus stays on the finding', await page.evaluate(() => document.activeElement.tagName === 'H3'));
  ok('debt card', (await cards())[2].includes('1 open, 0 overdue'), (await cards())[2]);
  await page.reload();
  await verdict('Passed with notes');
  ok('result survives a refresh', true);
  await shot('result-notes');

  await page.goto(oldCheck);
  await page.getByText('This is an older check').waitFor();
  ok('older check offers no actions', (await page.locator('.finding button').count()) === 0);
  return { oldCheck };
}
