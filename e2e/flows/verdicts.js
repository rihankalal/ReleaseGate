// Safe, Incomplete and expected findings.
import {
  VALUE,
  bodies,
  button,
  cards,
  check,
  env,
  gateAngle,
  ok,
  page,
  shot,
  verdict,
} from '../setup.js';

export async function verdicts({ projectUrl }) {
  // A check with an extra setting in the target, and no code
  await page.goto(`${projectUrl}/environments`);
  await env('Development', 'API_KEY=x');
  await page.goto(projectUrl);
  await check(null);
  await verdict('Incomplete');
  await page.waitForTimeout(600);
  ok('no code: Incomplete, gate closed', (await gateAngle()) === 0);
  ok('no code: cards', JSON.stringify(await cards()).includes('Secret scan Skipped No code uploaded') && (await cards())[1].includes('1 low finding'), JSON.stringify(await cards()));
  await shot('result-incomplete');
  await page.getByRole('link', { name: 'Add code files' }).click();
  await page.waitForFunction(() => document.activeElement.type === 'file');
  ok('Add code files keeps the two environments and goes to the file area', (await page.locator('select').evaluateAll((all) => all.map((e) => e.selectedOptions[0].text).join('>'))) === 'Development>Production');
  await page.goBack();
  await verdict('Incomplete');
  await page.getByRole('link', { name: 'See env drift details' }).click();
  ok('card link goes to its section', page.url().endsWith('#env-drift'));
  await page.goto(projectUrl);
  await check('const a = 1;');
  await verdict('Passed with notes');
  await button('Mark as expected').click();
  await verdict('Safe');
  ok('expected finding: Safe, and it says why', await page.getByText('ones you marked as expected').isVisible());
  await shot('result-expected');
  await button('Not expected after all').click();
  await verdict('Passed with notes');
  ok('expected can be undone', true);
  ok('no .env value sent at any point', !bodies.some((b) => b.includes(VALUE)));
}
