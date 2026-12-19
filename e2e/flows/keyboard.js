// From an empty project to an override with the keyboard only.
import {
  base,
  ok,
  page,
  verdict,
} from '../setup.js';

export async function keyboard() {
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
}
