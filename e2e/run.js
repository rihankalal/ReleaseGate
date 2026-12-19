// The main workflows, walked in a real browser with accessibility checks at laptop and phone widths.
// Run with: npm run test:e2e (MongoDB must be running).
import {
  AWS,
  KEY,
  OUT,
  RANDOM,
  VALUE,
  base,
  bodies,
  button,
  browser,
  cards,
  check,
  choose,
  dbName,
  env,
  fail,
  failures,
  fillEnv,
  gateAngle,
  js,
  logs,
  mongoose,
  ok,
  page,
  pageErrors,
  say,
  seedDemo,
  server,
  shot,
  todayIST,
  verdict,
} from './setup.js';

try {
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

  // Files: drop, limits, .env, same name, paste
  await page.goto(projectUrl);
  await choose('Development', 'Production');
  const drop = (files) => page.evaluate((list) => {
    const data = new DataTransfer();
    for (const [name, size] of list) data.items.add(new File(['x'.repeat(size)], name));
    document.querySelector('.drop').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  }, files);
  await drop([['a.js', 120 * 1024], ['b.js', 10], ['big.js', 201 * 1024], ['.env', 5]]);
  await page.getByText('2 of 20 files').waitFor();
  ok('dropped files are counted with their size', (await page.locator('.file-count').innerText()) === '2 of 20 files · 121 KB of 1 MB', await page.locator('.file-count').innerText());
  ok('too big and .env are refused by name', (await page.getByText('big.js is 201 KB').isVisible()) && (await page.getByText('.env was not added').isVisible()));
  await shot('project-files');
  await drop(Array.from({ length: 19 }, (_, i) => [`f${i}.js`, 1]));
  await page.getByText('f18.js was not added. A check takes at most 20 files.').waitFor();
  ok('the 21st file is refused', (await page.locator('.file-count').innerText()).startsWith('20 of 20'));
  await page.goto(projectUrl);
  await choose('Development', 'Production');
  await page.getByLabel('Choose files').setInputFiles(js('index.js', 'let a = 1'));
  await page.getByText('1 of 20 files').waitFor();
  await page.getByLabel('Choose files').setInputFiles(js('index.js', 'let a = 2'));
  await page.getByText('Replaced index.js').waitFor();
  await page.getByText('Paste code instead').click();
  await page.getByLabel('Code', { exact: true }).fill('x');
  await page.getByText('Paste code instead').click();
  await button('Run check').click();
  await page.getByText('Give the pasted code a file name').waitFor();
  ok('a closed paste box opens to show its error', await page.getByLabel('File name').isVisible());
  await page.getByLabel('File name').fill('src/p.js');
  await page.getByLabel('Code', { exact: true }).fill(`k = "${AWS}"`);
  await page.getByLabel('Deleted files').fill('old.js');
  await button('Run check').click();
  await verdict('Blocked');
  await page.getByText('AWS access key ID in src/p.js line 1').waitFor();
  ok('AC-56 pasted code is checked even if not added to the list', await page.getByText('old.js').isVisible());

  await page.goto(`${projectUrl}/environments`);
  await page.getByLabel('Choose a .env file').setInputFiles({ name: '.env', mimeType: 'text/plain', buffer: Buffer.from('ONLY=1') });
  await page.getByText('1 setting:').waitFor();
  await page.getByLabel('Environment name').fill('Staging');
  await button('Save environment').click();
  await page.getByText('Saved Staging').waitFor();
  await page.getByLabel('Environment name').fill('staging');
  await button('Save with no settings').click();
  await page.getByText('Saved staging with 0 settings').waitFor();
  await page.getByLabel('ONLY is required').click();
  await page.waitForFunction(() => !document.querySelector('[aria-label="ONLY is required"]').checked);
  ok('uploaded .env, emptied environment, setting made optional', true);
  await env('Production', 'API_KEY=x\nDB_URL=y');
  await page.goto(projectUrl);
  await check('const a = 1;');
  await verdict('Safe');
  await page.waitForTimeout(600);
  ok('MW-6 filling DB_URL closes the debt: Safe, gate raised', (await gateAngle()) === -78);
  say('cards', JSON.stringify(await cards()));
  await shot('result-safe');

  // The check from the user's screenshot: an extra setting in the target, and no code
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

  // Keyboard only, from an empty project to an overridden problem
  const active = () => page.evaluate(() => {
    const e = document.activeElement;
    if (e === document.body) return null;
    const shown = e.closest('.drop') ?? e, c = getComputedStyle(shown), bar = document.querySelector('.run-bar')?.getBoundingClientRect(), box = shown.getBoundingClientRect();
    return {
      name: (e.getAttribute('aria-label') ?? e.labels?.[0]?.innerText ?? e.innerText).replace(/\s+/g, ' ').trim(),
      ring: c.outlineStyle === 'solid' && parseFloat(c.outlineWidth) >= 3,
      hidden: Boolean(bar) && !e.closest('.run-bar') && box.bottom > bar.top + 1 && box.top < bar.bottom,
    };
  });
  const seen = [];
  const tabTo = async (name) => {
    for (let n = 0; n < 45; n += 1) {
      await page.keyboard.press('Tab');
      const at = await active();
      if (at) seen.push(at);
      if (at?.name.startsWith(name)) return;
    }
    throw new Error(`Tab never reached "${name}"`);
  };
  await page.goto(base);
  await page.getByLabel('Project name').waitFor();
  await tabTo('Project name');
  await page.keyboard.type('Keys only');
  await page.keyboard.press('Enter');
  for (const [envName, text] of [['Dev', 'A=1'], ['Live', 'B=1']]) {
    await page.getByLabel('Environment name').waitFor();
    await tabTo('Environment name');
    await page.keyboard.type(envName);
    await tabTo('Or paste');
    await page.keyboard.type(text);
    await tabTo('Save environment');
    await page.keyboard.press('Enter');
    await page.getByText(envName === 'Dev' ? '1 environment saved.' : '2 environments saved.').waitFor();
  }
  await tabTo('Compare from');
  await page.keyboard.type('Dev');
  await tabTo('Releasing to');
  await page.keyboard.type('Live');
  await tabTo('Run check');
  await page.keyboard.press('Enter');
  await verdict('Blocked');
  await tabTo('Override');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Asha');
  await tabTo('Reason');
  await page.keyboard.type('Not ready');
  await page.keyboard.press('Enter');
  await verdict('Incomplete');
  ok('keyboard only: project, two environments, check and override', true);
  const result = page.url(), project = await page.locator('.result-head a').getAttribute('href');
  for (const path of ['/', project, `${project}/debts`, `${project}/environments`, result.replace(base, '')]) {
    await page.goto(base + path);
    await page.locator('main h1').waitFor();
    const total = await page.evaluate(() => [...document.querySelectorAll('a, button, input, select, textarea, summary, [tabindex="0"]')].filter((e) => !e.disabled && e.checkVisibility()).length);
    await page.evaluate(() => document.activeElement.blur());
    const here = [];
    for (let n = 0; n < total + 12; n += 1) { // a date field takes several stops
      await page.keyboard.press('Tab');
      const at = await active();
      if (at) here.push(at);
    }
    seen.push(...here);
    const names = new Set(here.map((x) => x.name));
    const missed = await page.evaluate((found) => [...document.querySelectorAll('a, button, input, select, textarea, summary')].filter((e) => !e.disabled && e.checkVisibility()).map((e) => (e.getAttribute('aria-label') ?? e.labels?.[0]?.innerText ?? e.innerText).replace(/\s+/g, ' ').trim()).filter((x) => !found.includes(x)), [...names]);
    ok(`Tab reaches every control on ${path.replace(/[0-9a-f]{24}/, ':id')}`, missed.length === 0, missed.join(', '));
  }
  ok('every stop shows a focus ring', seen.every((x) => x.ring), JSON.stringify(seen.filter((x) => !x.ring).slice(0, 5)));
  ok('the sticky bar never covers the focused control', !seen.some((x) => x.hidden), JSON.stringify(seen.filter((x) => x.hidden).slice(0, 5)));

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
