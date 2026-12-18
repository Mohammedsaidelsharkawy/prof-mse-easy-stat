/* ProfEasyStat — browser checks of the built app (Prof_MSE_Easy_Stat.html).
   Run:  node tests/ui-check.js            (after python3 src/build.py)
         node tests/ui-check.js --update   (accept a deliberate change of the example report)
   Needs Playwright with Chromium (npm i playwright && npx playwright install chromium).
   Checks: the app starts without script errors; the menu bar has its six menus, filled; the header uses one row on wide
   screens; no page is wider than the screen at phone, tablet and desktop widths, on all 12 steps; and the report of the
   first example study is exactly the same as before (the default reports must not change by accident). */
'use strict';
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), crypto = require('crypto');

const APP = 'file://' + path.resolve(__dirname, '..', 'Prof_MSE_Easy_Stat.html');
const PRINT = path.join(__dirname, 'report-fingerprint.json');
const UPDATE = process.argv.includes('--update');
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? '✓' : '✗'} ${what}`); if (!cond) failed++; };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP); await page.waitForFunction(() => window.EasyUI && window.EasyMenubar, null, { timeout: 30000 });
  await page.waitForTimeout(2500);

  // the menu bar
  const menus = await page.evaluate(() => [...document.querySelectorAll('.r30-m')].filter(b => !b.hidden).map(b => [b.dataset.r30, window.EasyMenubar.menus[b.dataset.r30].querySelectorAll('.btn,button,a').length]));
  ok(['file', 'data', 'analysis', 'project', 'help', 'display'].every(k => menus.some(([m, n]) => m === k && n > 0)), `six menus, each with tools: ${JSON.stringify(menus)}`);
  const file = await page.evaluate(() => window.EasyMenubar.menus.file.textContent);
  ok(/Open a project file/.test(file) && /Save to a file/.test(file), '📁 Project holds Open a project file and Save to a file');
  ok(!(await page.$('#r28Start')) && !(await page.$('#r5Start')), 'no start card and no Welcome back card');
  ok(!!(await page.$('#r28Empty [data-r28empty="example"]')), 'step 1 without data: the "No data yet?" line under the drop zone');
  for (const [w, inline] of [[1280, true], [1920, true], [1024, false]]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(400);
    const got = await page.evaluate(() => document.querySelector('header.top').classList.contains('r30-in'));
    ok(got === inline, `${w}px: menus ${inline ? 'beside the logo' : 'on their own row'}`);
  }

  // the first example study: its report must not change
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.evaluate(() => document.getElementById('ezSample').click());
  await page.waitForFunction(() => window.EasyUI.state.result && window.EasyUI.state.result.sections.length, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  ok(!(await page.$('#r28Empty')), 'the "No data yet?" line goes once data is open');
  const rep = await page.evaluate(() => JSON.stringify(window.EasyUI.state.result, (k, v) => typeof v === 'function' ? undefined : v));
  const now = { md5: crypto.createHash('md5').update(rep).digest('hex'), length: rep.length };
  if (UPDATE || !fs.existsSync(PRINT)) { fs.writeFileSync(PRINT, JSON.stringify(now, null, 2) + '\n'); console.log(`• report fingerprint saved: ${now.md5}`); }
  else { const was = JSON.parse(fs.readFileSync(PRINT, 'utf8')); ok(was.md5 === now.md5, `example report unchanged (${now.md5}${was.md5 === now.md5 ? '' : `, was ${was.md5}: run with --update only if the change is wanted`})`); }

  // no page wider than the screen
  for (const w of [320, 360, 768, 1024, 1366, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    const wide = [];
    for (let s = 1; s <= 12; s++) {
      await page.evaluate(n => window.EasyUI.go(n), s); await page.waitForTimeout(150);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 1) wide.push(`step ${s}: +${over}px`);
    }
    ok(!wide.length, `${w}px: no step wider than the screen${wide.length ? ' — ' + wide.join(', ') : ''}`);
  }

  ok(!errors.length, `no script errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await browser.close();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
