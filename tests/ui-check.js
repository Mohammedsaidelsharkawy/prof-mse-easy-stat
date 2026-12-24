/* ProfEasyStat — browser checks of the built app (Prof_MSE_Easy_Stat.html).
   Run:  node tests/ui-check.js            (after python3 src/build.py)
         node tests/ui-check.js --update   (accept a deliberate change of the example report)
   Needs Playwright with Chromium (npm i playwright && npx playwright install chromium).
   Checks: the app starts without script errors; the menu bar has its six menus, filled; the header uses one row on wide
   screens; no page is wider than the screen at phone, tablet and desktop widths, on all 12 steps; the report of every
   example study is exactly the same as before, and so is the text of the exported Word report (the default reports
   must not change by accident). */
'use strict';
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), crypto = require('crypto');

const APP = 'file://' + path.resolve(__dirname, '..', 'Prof_MSE_Easy_Stat.html');
const PRINT = path.join(__dirname, 'report-fingerprint.json');
const UPDATE = process.argv.includes('--update');
let failed = 0;
const md5 = t => crypto.createHash('md5').update(t).digest('hex');
const reportPrint = page => page.evaluate(() => JSON.stringify(window.EasyUI.state.result, (k, v) => typeof v === 'function' ? undefined : v)).then(md5);
// the text parts of a .docx (word/*.xml), with dates masked: the file's own timestamps and today's date must not count
function wordPrint(buf) {
  const zlib = require('zlib'), parts = [];
  let e = buf.length - 22; while (e > 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  let at = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0; n--) {
    const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), nl = buf.readUInt16LE(at + 28), el = buf.readUInt16LE(at + 30), cl = buf.readUInt16LE(at + 32), off = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nl); at += 46 + nl + el + cl;
    if (!/^word\/.*\.xml$/.test(name)) continue;
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), raw = buf.subarray(start, start + size);
    parts.push(name + '\n' + (method === 8 ? zlib.inflateRawSync(raw) : raw).toString('utf8'));
  }
  const months = 'January|February|March|April|May|June|July|August|September|October|November|December';
  return md5(parts.sort().join('\n').replace(/\d{4}-\d\d-\d\d(T[\d:.]+Z?)?/g, 'DATE').replace(new RegExp(`\\d{1,2} (${months}) \\d{4}|(${months}) \\d{1,2}, \\d{4}`, 'g'), 'DATE'));
}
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

  // the first example study (👀 See a finished example report)
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.evaluate(() => document.getElementById('ezSample').click());
  await page.waitForFunction(() => window.EasyUI.state.result && window.EasyUI.state.result.sections.length, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  ok(!(await page.$('#r28Empty')), 'the "No data yet?" line goes once data is open');
  const was = fs.existsSync(PRINT) ? JSON.parse(fs.readFileSync(PRINT, 'utf8')) : {};
  const now = { sample: await reportPrint(page), word: null, examples: {} };
  const b64 = await page.evaluate(async () => {
    const u = new Uint8Array(await (await window.EasyUI.reportBlob()).arrayBuffer()); let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  });
  now.word = wordPrint(Buffer.from(b64, 'base64'));

  // edit from the report: a click on a table opens its options beside the report
  await page.evaluate(() => window.EasyUI.go(12)); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('#report table.rt td').click()); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !!document.querySelector('#reEdit [data-re="test"]')), 'report: a click on a table opens its options (test, comment, figure)');
  await page.keyboard.press('Escape');
  // the study plan: one row per variable, with the report's P values
  await page.evaluate(() => document.getElementById('plBtn').click()); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.querySelectorAll('#planDlg tbody tr').length > 3 && /P \d/.test(document.querySelector('#planDlg tbody').innerText)), '📋 Study plan lists the variables with their tests and P values');
  await page.evaluate(() => document.getElementById('planDlg').close());
  // Build: the preview is an editor (a click on a column opens it)
  await page.evaluate(() => window.EasyBuilder.setPhase('build')); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-mbtab="preview"]').click()); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.mb-prev th.mb-pcol').click()); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !!document.querySelector('#mbPrevEdit [data-mbv="label"]') && !!document.getElementById('mbPrevAdd')), 'Build preview: a click on a column opens its editor; a box adds columns');
  await page.evaluate(() => window.EasyBuilder.setPhase('analyse')); await page.waitForTimeout(300);

  // every example study in the library, each in a fresh page
  const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-exopen]')].map(b => b.dataset.exopen))]);
  ok(ids.length >= 10, `${ids.length} example studies found`);
  for (const id of ids) {
    await page.goto(APP); await page.waitForFunction(() => window.EasyUI && window.EasyMenubar, null, { timeout: 30000 }); await page.waitForTimeout(800);
    try {
      await page.evaluate(x => document.querySelector(`[data-exopen="${x}"]`).click(), id); await page.waitForTimeout(500);
      await page.evaluate(() => { const t = document.getElementById('to2'); if (t) t.click(); }); await page.waitForTimeout(400);
      await page.evaluate(() => window.EasyUI.go(12));
      await page.waitForFunction(() => window.EasyUI.state.result && window.EasyUI.state.result.sections.length, null, { timeout: 30000 });
      await page.waitForTimeout(300);
      now.examples[id] = await reportPrint(page);
    } catch (e) { now.examples[id] = 'NO REPORT'; }
  }
  ok(Object.values(now.examples).every(v => v !== 'NO REPORT'), `every example gives a report${Object.keys(now.examples).filter(k => now.examples[k] === 'NO REPORT').map(k => ' — ' + k).join('')}`);

  const same = (a, b) => a === b ? '' : `, was ${b || 'not saved'}`;
  if (UPDATE || !was.examples) { fs.writeFileSync(PRINT, JSON.stringify(now, null, 2) + '\n'); console.log(`• fingerprints saved: example report ${now.sample}, Word ${now.word}, ${ids.length} examples`); }
  else {
    ok(was.sample === now.sample, `example report unchanged (${now.sample}${same(now.sample, was.sample)})`);
    ok(was.word === now.word, `Word report text unchanged (${now.word}${same(now.word, was.word)})`);
    const changed = ids.filter(id => was.examples[id] !== now.examples[id]);
    ok(!changed.length, `all ${ids.length} example reports unchanged${changed.length ? ' — changed: ' + changed.join(', ') : ''}`);
    if (failed) console.log('  (run with --update only if a change is wanted)');
  }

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
