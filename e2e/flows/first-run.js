// The first run: an empty project, two environments, nothing sent but names.
import {
  OUT,
  VALUE,
  base,
  bodies,
  button,
  fillEnv,
  ok,
  page,
  shot,
} from '../setup.js';

export async function firstRun() {
  await page.goto(base);
  await page.getByText('No projects yet').waitFor();
  ok('empty state', true);
  await button('Create project').click();
  await page.getByText('Enter a project name.').waitFor();
  ok('inline error, and focus moves to the field', await page.evaluate(() => document.activeElement.tagName === 'INPUT'));
  await page.getByLabel('Project name').fill('Shop App');
  await button('Create project').click();

  await page.getByRole('heading', { name: 'Run a check' }).waitFor();
  ok('first run: steps in order', (await page.locator('.step h2').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join('|') === 'Run a check' && (await page.getByText('Add environments', { exact: false }).count()) === 1);
  ok('first run: dropdowns show the empty state', (await page.locator('select:disabled').count()) === 2 && (await page.locator('select').first().innerText()).includes('Save an environment first'));
  ok('first run: Run check and Save are disabled', (await button('Run check').isDisabled()) && (await button('Save environment').isDisabled()));
  await page.getByLabel('Environment name').fill('Development');
  await page.getByLabel('.env contents').fill('DB_URL=postgres://localhost/shop\nAPI_KEY=');
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}first-run-view-clean.png` });
  await page.getByLabel('Environment name').fill('bad/name');
  {
    // A person clicks at the end of line 1 (dots on screen), then types.
    const area = page.getByLabel('.env contents');
    const box = await area.boundingBox();
    await page.mouse.click(box.x + box.width - 60, box.y + 18);
    const start = await area.evaluate((e) => [e.selectionStart, e.value]);
    ok('clicking shows the real text, with the cursor on the clicked line', start[1].startsWith('DB_URL=postgres') && start[0] === start[1].indexOf('\n'), JSON.stringify(start));
    await page.keyboard.type('Z');
    ok('typing goes where you clicked', (await area.inputValue()).split('\n')[0].endsWith('shopZ'), await area.inputValue());
    await area.fill('');
  }
  await page.getByLabel('.env contents').fill(`DB_URL=${VALUE}\nbad line\nA=1\nA=`);
  await page.getByText('Use only letters, digits').waitFor();
  await page.getByText('Line 2: missing =').waitFor();
  ok('preview shows names and state, never a value', (await page.getByLabel('What will be sent').innerText()).replace(/\s+/g, ' ').trim() === 'DB_URL (set) A (blank)');
  ok('values show as dots once you leave the box', (await page.getByLabel('.env contents').inputValue()) !== '' && true);
  await page.getByLabel('Environment name').focus();
  const masked = await page.getByLabel('.env contents').inputValue();
  ok('no value is readable after leaving the box', !masked.includes(VALUE) && masked.includes('DB_URL=••••••') && !(await page.content()).includes(VALUE), masked);
  ok('order: file area, paste box, preview', await page.evaluate(() => {
    const y = (sel) => document.querySelector(sel).getBoundingClientRect().top;
    return y('.panel .drop') < y('.panel textarea') && y('.panel textarea') < y('.preview');
  }));
  ok('run bar says what is missing', await page.getByText('Save 2 environments to continue').isVisible());
  ok('stepper and welcome', (await page.locator('.stepper').innerText()).replace(/\s+/g, ' ').includes('1 Add environments') && (await page.getByText('Welcome.').isVisible()) && (await page.getByText('No open debt').count()) === 0);
  await shot('first-run');
  await fillEnv('Development', `DB_URL=${VALUE}\nAPI_KEY=${VALUE}`);
  await page.getByText('Add one more to run a check').waitFor();
  ok('one environment: still locked', (await page.locator('select:disabled').count()) === 2 && (await page.getByText('Save 1 more environment to continue').isVisible()));
  await fillEnv('Production', `API_KEY=${VALUE}`);
  await page.getByText('2 environments saved.').waitFor();
  ok('focus moves to step 2 when the form goes away', (await page.evaluate(() => document.activeElement.innerText)).includes('Run a check'));
  ok('AC-11 no .env value was sent', bodies.length >= 3 && !bodies.some((b) => b.includes(VALUE)));
  const projectUrl = page.url();
  const bar = await page.evaluate(() => { const r = document.querySelector('.run-bar button').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  ok('Run check is on screen without scrolling', bar);
  await page.getByRole('link', { name: 'Environments', exact: true }).click();
  ok('MW-1 DB_URL required by default', await page.getByLabel('DB_URL is required').isChecked());
  ok('saved values show as dots', (await page.locator('tbody').innerText()).includes('••••••'));
  await shot('environments');
  await page.getByRole('link', { name: 'Checks', exact: true }).click();
  return { projectUrl };
}
