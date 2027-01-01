/* ProfEasyStat — round 29: the rest of the easier workflow.
   1. 🎨 Style: one drawer with the look of the whole report — format and journal style, preset, numbers, text, tables,
      figures and page — from any stage. Each control IS the setting of its step (it changes that field), so nothing is duplicated.
   2. 🔍 One outcome at a time: step 12 shows one table with its comment beside its figures, with ‹ › and a list of all tables;
      the editing is the report's own. "Whole report" goes back.
   3. 📨 Send for review (on the website, in the Analysis plan and Report stages): asks the supervisor to review the saved project.
   Without a change made here, analyses and reports stay exactly the same. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), U = () => window.EasyUI, S = () => (window.EasyUI || {}).state || {};
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const H = document.documentElement;

  const css = document.createElement('style');
  css.textContent = `
  #r29Drawer{position:fixed;top:0;right:0;bottom:0;width:min(400px,100vw);z-index:2000;background:var(--card);color:var(--ink);border-left:1px solid var(--line);box-shadow:-12px 0 40px rgba(28,22,72,.18);transform:translateX(105%);transition:transform .22s ease;display:flex;flex-direction:column}
  #r29Drawer.open{transform:none}
  #r29Veil{position:fixed;inset:0;z-index:1999;background:rgba(15,10,40,.25);display:none}#r29Veil.open{display:block}
  .r29-dh{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid var(--line)}.r29-dh h3{margin:0;flex:1;font-size:17px}
  .r29-db{overflow-y:auto;padding:6px 16px 16px;flex:1}
  .r29-sec{margin-top:14px}.r29-sec>p{margin:0 0 6px;font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
  .r29-f{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:6px 10px;align-items:center;margin:5px 0}
  .r29-f label{font-size:13px}.r29-f select,.r29-f input[type=text],.r29-f input[type=number],.r29-f input:not([type]){width:100%;font-size:13px}
  .r29-fmts{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  .r29-fmt{padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit;font-size:12.5px;text-align:left;cursor:pointer}
  .r29-fmt.on{border-color:var(--accent,#7c3aed);background:rgba(124,58,237,.08);font-weight:600}
  .r29-df{padding:10px 16px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
  #r29Nav{display:none;margin:0 0 12px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--card);box-shadow:0 4px 14px rgba(28,22,72,.06)}
  html.r29-focus #r29Nav{display:block}
  .r29-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .r29-chips{display:flex;gap:6px;overflow-x:auto;padding:6px 0 2px;scrollbar-width:thin}
  .r29-chip{flex:none;max-width:230px;padding:5px 10px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .r29-chip.on{background:var(--accent,#7c3aed);border-color:var(--accent,#7c3aed);color:#fff}
  .r29-chip .r29-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#16a34a;margin-right:5px;vertical-align:middle}
  html.r29-focus #report>*:not(.r29-cur){display:none!important}
  html.r29-focus #report>.report-sec.r29-cur{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:18px;align-items:start}
  html.r29-focus #report>.report-sec.r29-cur>.figs{display:flex;flex-direction:column;gap:10px}
  html.r29-focus #report>.report-sec.r29-cur>.figs img{max-width:100%;height:auto}
  html.r29-focus #report>.report-sec.r29-cur:not(:has(.figs figure))>div:first-child{grid-column:1/-1}
  @media (max-width:1000px){html.r29-focus #report>.report-sec.r29-cur{grid-template-columns:1fr}}`;
  document.head.appendChild(css);

  /* ---------- 1. the Style drawer ---------- */
  const GROUPS = [
    ['Numbers', [['optDec', 'Decimals'], ['optMeanStyle', 'Mean and SD as'], ['optIqrStyle', 'Median and IQR as'], ['optCatFormat', 'Counts as']]],
    ['Text', [['optFont', 'Font'], ['optBodySize', 'Text size'], ['optLineSpacing', 'Line spacing'], ['optBodyAlign', 'Alignment']]],
    ['Tables', [['optTable', 'Table style'], ['optTableFontSize', 'Table text size'], ['optCaptionStyle', 'Captions'], ['optTableHead', 'Header row']]],
    ['Figures', [['optChart', 'Chart style'], ['optPal', 'Colours'], ['optErrorBar', 'Error bars'], ['optFigWidth', 'Figure width']]],
    ['Page', [['optPageSize', 'Paper'], ['optPageMargin', 'Margins'], ['optPageNum', 'Page numbers'], ['optHeaderText', 'Header text'], ['optFooterText', 'Footer text']]],
  ];
  let applyT = null;
  function applyLater() {
    clearTimeout(applyT);
    applyT = setTimeout(() => { const u = U(); if (!u) return; try { u.readUiIntoCfg(); } catch (e) { /* none */ }
      if (S().step === 12 && S().data) u.runAnalysis(); else if (u.schedulePreview) u.schedulePreview(); }, 700);
  }
  function proxy(id, label) {
    const o = document.getElementById(id); if (!o) return '';
    let ctl;
    if (o.tagName === 'SELECT') ctl = `<select data-r29="${id}">${[...o.options].map(x => `<option value="${esc(x.value)}" ${x.value === o.value ? 'selected' : ''}>${esc(x.textContent)}</option>`).join('')}</select>`;
    else if (o.type === 'checkbox') ctl = `<input type="checkbox" data-r29="${id}" ${o.checked ? 'checked' : ''}>`;
    else ctl = `<input type="${o.type === 'number' ? 'number' : 'text'}" data-r29="${id}" value="${esc(o.value)}" ${o.min ? `min="${esc(o.min)}"` : ''} ${o.max ? `max="${esc(o.max)}"` : ''} ${o.placeholder ? `placeholder="${esc(o.placeholder)}"` : ''}>`;
    return `<div class="r29-f"><label for="r29_${id}">${esc(label)}</label>${ctl.replace(`data-r29="${id}"`, `data-r29="${id}" id="r29_${id}"`)}</div>`;
  }
  function drawer() {
    let d = $('#r29Drawer');
    if (!d) {
      d = document.createElement('aside'); d.id = 'r29Drawer'; d.setAttribute('aria-label', 'Style of the report');
      const v = document.createElement('div'); v.id = 'r29Veil'; v.onclick = closeDrawer;
      document.body.append(v, d);
    }
    const cards = [...document.querySelectorAll('.fmt-card[data-format]')];
    const pre = $('#presetSel');
    d.innerHTML = `<div class="r29-dh"><h3>🎨 Style of the report</h3><button type="button" class="btn ghost small" data-r29x aria-label="Close">✕</button></div>
      <div class="r29-db">
        ${cards.length ? `<div class="r29-sec"><p>Format</p><div class="r29-fmts">${cards.map((c, i) => `<button type="button" class="r29-fmt ${c.classList.contains('on') ? 'on' : ''}" data-r29fmt="${i}">${esc((c.querySelector('b') || c).textContent)}</button>`).join('')}</div>${proxy('fmtStyle', 'Journal style')}</div>` : ''}
        ${pre && pre.options.length ? `<div class="r29-sec"><p>Preset</p><div class="r29-f"><select id="r29Pre">${[...pre.options].map(x => `<option value="${esc(x.value)}" ${x.value === pre.value ? 'selected' : ''}>${esc(x.textContent)}</option>`).join('')}</select><button type="button" class="btn small" id="r29PreGo">Apply preset</button></div></div>` : ''}
        ${GROUPS.map(([t, fs]) => { const h = fs.map(([id, l]) => proxy(id, l)).join(''); return h ? `<div class="r29-sec"><p>${t}</p>${h}</div>` : ''; }).join('')}
      </div>
      <div class="r29-df">These are the same settings as in the steps — change them here or there. ${S().step === 12 ? 'The report re-runs by itself.' : 'Open step 12 to see the report.'}</div>`;
    return d;
  }
  function openDrawer() { const d = drawer(); requestAnimationFrame(() => d.classList.add('open')); $('#r29Veil').classList.add('open'); const f = d.querySelector('select, input, button.r29-fmt'); if (f) setTimeout(() => f.focus(), 230); }
  function closeDrawer() { const d = $('#r29Drawer'); if (d) d.classList.remove('open'); const v = $('#r29Veil'); if (v) v.classList.remove('open'); }
  function fromProxy(e) {
    const t = e.target, id = t && t.dataset && t.dataset.r29; if (!id) return;
    const o = document.getElementById(id); if (!o) return;
    if (o.type === 'checkbox') o.checked = t.checked; else o.value = t.value;
    o.dispatchEvent(new Event('input', { bubbles: true })); o.dispatchEvent(new Event('change', { bubbles: true }));
    if (id === 'fmtStyle') return; // the report format bar runs the report itself
    // the app reads a setting only from the step that is open: write it into the settings straight away
    const u = U(), cfg = S().cfg, F = u && u.OPTION_FIELDS;
    if (cfg && cfg.options && F) for (const [k, [fid, box]] of Object.entries(F)) if (fid === id) {
      const def = u.defaultOptions ? u.defaultOptions()[k] : undefined;
      cfg.options[k] = box ? o.checked : typeof def === 'number' ? +o.value : o.value;
    }
    applyLater();
  }
  document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#r29Drawer')) fromProxy(e); });
  document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#r29Drawer') && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { clearTimeout(fromProxy.t); fromProxy.t = setTimeout(() => fromProxy(e), 500); } });

  /* ---------- 2. one outcome at a time ---------- */
  let focusOn = false, at = 0;
  const secs = () => [...document.querySelectorAll('#report > .report-sec')].filter(s => s.querySelector('table.rt'));
  function label(i, el) {
    const r = S().result, list = secs(), rs = r && r.sections && r.sections.length === list.length ? r.sections[i] : null;
    const cap = ((el.querySelector('.cap') || {}).textContent || '').replace(/\s+/g, ' ').trim();
    return { title: rs ? rs.title : cap || `Table ${i + 1}`, sig: !!(rs && rs.briefSig) };
  }
  function nav() {
    const p12 = $('#p12'), rep = $('#report'); if (!p12 || !rep) return;
    let n = $('#r29Nav');
    if (!n) { n = document.createElement('div'); n.id = 'r29Nav'; n.setAttribute('aria-label', 'One outcome at a time'); rep.parentNode.insertBefore(n, rep); }
    const list = secs(); if (!list.length) { n.innerHTML = '<span class="legend-note">No tables yet — run the report first.</span>'; return; }
    at = Math.max(0, Math.min(at, list.length - 1));
    list.forEach((s, i) => s.classList.toggle('r29-cur', focusOn && i === at));
    const L = list.map((s, i) => label(i, s));
    n.innerHTML = `<div class="r29-row"><b>🔍 Outcome ${at + 1} of ${list.length}</b><span class="legend-note" style="flex:1;min-width:120px">${esc(L[at].title)}</span>
        <button type="button" class="btn ghost small" data-r29mv="-1" ${at ? '' : 'disabled'} title="Previous (Alt+←)">‹ Previous</button><button type="button" class="btn ghost small" data-r29mv="1" ${at < list.length - 1 ? '' : 'disabled'} title="Next (Alt+→)">Next ›</button>
        <button type="button" class="btn small" data-r29whole>📄 Whole report</button></div>
      <div class="r29-chips" role="tablist">${L.map((x, i) => `<button type="button" role="tab" class="r29-chip ${i === at ? 'on' : ''}" data-r29to="${i}" aria-selected="${i === at}" title="${esc(x.title)}${x.sig ? ' — significant result' : ''}">${x.sig ? '<span class="r29-dot"></span>' : ''}${i + 1} · ${esc(x.title)}</button>`).join('')}</div>`;
    const on = n.querySelector('.r29-chip.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function setFocus(v, i) {
    focusOn = v; if (typeof i === 'number') at = i;
    H.classList.toggle('r29-focus', v);
    if (v && S().step !== 12 && U()) U().go(12);
    nav();
    if (v) toNav();
  }
  // the app's bar and stepper stay at the top of the window: scroll the outcome bar to just under them
  function toNav() { const n = $('#r29Nav'); if (!n) return; const pass = () => { let top = 0; // every wide bar that stays at the top of the window
      for (const e of document.querySelectorAll('body *')) { const cs = getComputedStyle(e); if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
        const r = e.getBoundingClientRect(); if (r.width > innerWidth * 0.5 && r.height < innerHeight * 0.6 && r.top < innerHeight * 0.5 && r.bottom > top && e !== n && !n.contains(e) && !e.closest('dialog, #r29Drawer')) top = r.bottom; }
      return top; };
    scrollTo({ top: Math.max(0, scrollY + n.getBoundingClientRect().top - pass() - 10) });
    requestAnimationFrame(() => { const d = n.getBoundingClientRect().top - pass() - 10; if (Math.abs(d) > 4) scrollBy(0, d); }); }
  function move(d) { at += d; nav(); toNav(); }
  addEventListener('keydown', e => { if (!focusOn || !e.altKey || S().step !== 12) return; if (e.key === 'ArrowRight') { e.preventDefault(); move(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); } });

  /* ---------- the buttons in the stage bar (round 28) and in step 12 ---------- */
  const canReview = () => !!(window.EasyCloudApi && window.EasyCloudApi.review && window.EasyCloud && window.EasyCloud.user);
  document.addEventListener('r28:bar', e => {
    const { side, stage, data, result } = e.detail || {}; if (!side) return;
    const add = (id, txt, title) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.id = id; b.textContent = txt; b.title = title; side.appendChild(b); };
    add('r29Style', '🎨 Style', 'The look of the whole report in one place: format, numbers, text, tables, figures, page');
    if (result) add('r29Focus', focusOn ? '📄 Whole report' : '🔍 By outcome', 'One table with its comment and figures at a time');
    if (data && canReview() && (stage === 'plan' || stage === 'report')) add('r29Review', '📨 Send for review', 'Ask your supervisor to review this project');
  });
  function rpButton() {
    return; // removed from the report header at the user's request (🔍 By outcome stays in the tools bar)
    const head = $('#p12 .rp-head'); if (!head || $('#r29FocusB')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.id = 'r29FocusB'; b.title = 'One table with its comment and figures at a time';
    const s = head.querySelector('.spacer'); head.insertBefore(b, s || null);
  }
  function rpLabel() { const b = $('#r29FocusB'); if (b) b.textContent = focusOn ? '📄 Whole report' : '🔍 One outcome at a time'; }

  document.addEventListener('click', e => {
    const t = e.target.closest ? e.target : null; if (!t) return;
    if (t.closest('#r29Style')) { openDrawer(); return; }
    if (t.closest('[data-r29x]')) { closeDrawer(); return; }
    const f = t.closest('[data-r29fmt]');
    if (f) { const c = document.querySelectorAll('.fmt-card[data-format]')[+f.dataset.r29fmt]; if (c) { c.click(); setTimeout(() => { if ($('#r29Drawer.open')) { drawer(); $('#r29Drawer').classList.add('open'); } }, 300); } return; }
    if (t.closest('#r29PreGo')) { const o = $('#presetSel'), v = $('#r29Pre'); if (o && v) { o.value = v.value; o.dispatchEvent(new Event('change', { bubbles: true })); const a = $('#presetApply'); if (a) a.click(); setTimeout(() => { drawer(); $('#r29Drawer').classList.add('open'); applyLater(); }, 400); } return; }
    if (t.closest('#r29Focus, #r29FocusB')) { setFocus(!focusOn); rpLabel(); return; }
    if (t.closest('[data-r29whole]')) { setFocus(false); rpLabel(); return; }
    const mv = t.closest('[data-r29mv]'); if (mv) { move(+mv.dataset.r29mv); return; }
    const to = t.closest('[data-r29to]'); if (to) { at = +to.dataset.r29to; nav(); toNav(); return; }
    if (t.closest('#r29Review')) { const bar = document.querySelector('#r28Stages'); window.EasyCloudApi.review(bar && bar.dataset.stage === 'plan' ? 'plan' : 'report'); }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && $('#r29Drawer.open')) closeDrawer(); });

  function boot() {
    if (!window.EasyUI || !$('#report')) { setTimeout(boot, 250); return; }
    // the report is drawn again after each run: keep the chosen outcome shown
    new MutationObserver(() => { if (focusOn) nav(); }).observe($('#report'), { childList: true });
    setInterval(() => { rpButton(); rpLabel(); }, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
