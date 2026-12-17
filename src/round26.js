/* ProfEasyStat — round 26: the mixed model suggested when visits are missing (step 4), recent projects in 📁 Project, and a guided first study (template → generate → analyze → Word). */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), U = () => window.EasyUI, S = () => (window.EasyUI || {}).state || {}, esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const toast = m => { if (U() && U().toast) U().toast(m); };
  const css = document.createElement('style');
  css.textContent = `.r26-lmm{margin:0 0 10px;padding:8px 12px;border:1px solid #E5B53A;background:#FFF8E6;border-radius:10px;color:#4a3800;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  :root[data-theme="dark"] .r26-lmm{background:#3a300f;color:#ffe9a8}
  .r26-recent{border-top:1px solid var(--line);margin-top:4px;padding-top:4px}.r26-recent .legend-note{padding:2px 10px}
  .r26-coach{position:fixed;right:18px;bottom:18px;z-index:9999;width:min(360px,calc(100vw - 36px));background:var(--card);border:2px solid var(--accent,#7c3aed);border-radius:14px;box-shadow:0 14px 40px rgba(28,22,72,.3);padding:12px 14px}
  .r26-coach h4{margin:0 0 4px}.r26-hl{outline:3px solid #F59E0B!important;outline-offset:3px;border-radius:8px;animation:r26p 1.2s ease-in-out infinite}
  @keyframes r26p{50%{outline-color:#FCD34D}}
  main{padding-top:4px!important}.phase-bar{margin:2px auto 4px!important;padding:2px 6px!important}.stepper{margin-bottom:10px!important;padding:6px 8px 4px!important}
  h2 > #btnEntryForm{margin-left:auto!important}h2 > #btnEntryForm + #ezQuickB{margin-left:6px!important}`;
  document.head.appendChild(css);

  /* 12. step 4: patients with missing visits — the linear mixed model keeps every visit they have */
  function lmmHint() { const st = S(), box = $('#p4'); if (!box || !st.cfg || !st.data || st.step !== 4) return; const cb = $('#optRmLmm'); let h = $('#r26Lmm'); if ($('#optRmAuto') && $('#optRmAuto').checked) { if (h) h.remove(); return; }
    const R = st.cfg.variables.filter(v => v.kind === 'repeated' && v.include); let miss = 0, all = 0;
    R.forEach(v => v.cols.filter(c => c.include !== false).forEach(c => st.data.rows.forEach(r => { all++; const x = r[c.col]; if (x === null || x === undefined || x === '') miss++; })));
    const pct = all ? 100 * miss / all : 0, show = R.length && pct >= 5 && cb && !cb.checked;
    if (!show) { if (h) h.remove(); return; }
    if (!h) { h = document.createElement('div'); h.id = 'r26Lmm'; h.className = 'r26-lmm'; const card = box.querySelector('.card') || box; card.prepend(h); }
    h.innerHTML = `<span>⚠ <b>${pct.toFixed(0)}% of the visits of the repeated measures are missing.</b> Repeated-measures ANOVA / Friedman leave out every patient with a missing visit; the <b>linear mixed model</b> keeps every visit each patient has.</span><button class="btn primary small" type="button" id="r26LmmGo">Use the mixed model</button>`;
    $('#r26LmmGo').onclick = () => { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); cb.dispatchEvent(new Event('input', { bubbles: true })); h.remove(); toast('Repeated measures: linear mixed model (group, time and group × time, a random intercept per patient)'); }; }
  setInterval(lmmHint, 1500);

  /* 16. 📁 Project ▾: the recent projects (kept in My projects), opened in one click; a saved or opened project is kept there too */
  async function recent() { const m = $('.r25-fmenu'), X = window.EasyUX2; if (!m || !X || !X.libAll) return; let box = m.querySelector('.r26-recent'); if (!box) { box = document.createElement('div'); box.className = 'r26-recent'; m.appendChild(box); }
    let all = []; try { all = await X.libAll(); } catch (e) { box.innerHTML = '<div class="legend-note">Recent projects need the browser storage (not in a private window).</div>'; return; }
    const L = all.filter(r => !r.archived).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 5);
    box.innerHTML = `<div class="legend-note">🕘 Recent projects</div>${L.length ? L.map(r => `<button class="btn light small" type="button" data-r26open="${esc(r.id)}" title="${esc(r.name)} — kept ${esc(new Date(r.at).toLocaleString())}">📄 ${esc(String(r.name).slice(0, 40))} <span class="legend-note">${esc(new Date(r.at).toLocaleDateString())}</span></button>`).join('') : '<div class="legend-note">None yet — 💾 Save project keeps it here too.</div>'}`; }
  document.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('[data-r26open]'); if (!b) return; const X = window.EasyUX2; let rec = null; try { rec = await X.libGet(b.dataset.r26open); } catch (er) { /* storage */ } if (!rec) { toast('This project is no longer kept'); return; }
    if (S().data && !confirm(`Open “${rec.name}”? The open project is replaced (save it first if needed).`)) return; U().openAny(rec.json, rec.json.file); S().libId = rec.id; toast(`“${rec.name}” opened`); }, true);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#r25FileBtn')) setTimeout(recent, 0);
    if (e.target.closest && e.target.closest('#btnSaveProj')) setTimeout(() => { const X = window.EasyUX2; if (X && X.keepInLibrary && S().data) X.keepInLibrary(true).catch(() => {}); }, 800); }, true);
  document.addEventListener('change', e => { if (e.target && e.target.id === 'projFile' && e.target.files && e.target.files[0]) setTimeout(() => { const X = window.EasyUX2; if (X && X.keepInLibrary && S().data) X.keepInLibrary(true).catch(() => {}); }, 2500); }, true);

  /* 18. a first study in 10 minutes: each step shown, and done for you if you wish */
  const B = () => window.EasyBuilder;
  const STEPS = [
    { t: 'Choose a template', x: 'In 🧱 Build, “New from template…” makes a whole design: groups, visits, variables and expected values. The regional anaesthesia trial is a good first one.', at: '#mbTpl', show: () => { B().open(); B().setPhase('build'); }, go: () => { const D = B().fromTemplate('ra2'); B().design = D; B().render(); } },
    { t: 'Look at the variables', x: 'Tab 3 · Variables: click a variable to see its type, the visits it is measured at and 🎲 Generate this variable (its values in each group).', at: '[data-mbtab="vars"]', show: () => { B().setPhase('build'); }, go: () => { const b = $('[data-mbtab="vars"]'); if (b) b.click(); } },
    { t: 'Generate the data', x: '🎲 Generate makes simulated patients from the design — the same seed gives the same data. Choose “Significant” on an outcome to see a difference.', at: '[data-gtop="go"]', show: () => { B().setPhase('generate'); }, go: () => { const b = $('[data-gtop="go"]'); if (b) b.click(); } },
    { t: 'Analyze these data', x: '“📊 Analyze these data” sends the simulated master sheet to ProfEasyStat, with its groups, visits and tables already set.', at: '#genSend', show: () => { B().setPhase('generate'); }, go: () => { const b = $('#genSend') || $('#genSend2'); if (b) { b.disabled = false; b.click(); } } },
    { t: 'Make the report', x: 'Step 12 runs every test chosen for you (each choice is explained in steps 2–11) and shows the report: methods, tables, figures and comments.', at: '#p12 .btn.primary, #btnRun', show: () => { U().go(12); }, go: () => { U().go(12); U().runAnalysis(); } },
    { t: 'Download the Word file', x: '⬇ Word gives the report as a Word file, ready to edit. That is a whole study — from a design to a report — in a few minutes.', at: '#uxWord', show: () => {}, go: () => { const b = $('#uxWord'); if (b) b.click(); } }];
  let cur = -1, card = null;
  const hl = sel => { document.querySelectorAll('.r26-hl').forEach(x => x.classList.remove('r26-hl')); const n = sel && [...document.querySelectorAll(sel)].find(x => x.offsetParent); if (n) { n.classList.add('r26-hl'); n.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  function show(i) { cur = i; const s = STEPS[i]; if (!s) return end(); try { s.show(); } catch (e) { console.error(e); }
    if (!card) { card = document.createElement('div'); card.className = 'r26-coach'; document.body.appendChild(card); }
    card.innerHTML = `<div class="legend-note">🚀 First study · step ${i + 1} of ${STEPS.length}</div><h4>${esc(s.t)}</h4><p style="margin:0 0 8px">${esc(s.x)}</p><div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn primary small" type="button" data-r26c="do">Do it for me</button><button class="btn ghost small" type="button" data-r26c="next">${i < STEPS.length - 1 ? 'Next ›' : 'Finish'}</button>${i ? '<button class="btn ghost small" type="button" data-r26c="back">‹ Back</button>' : ''}<span class="spacer"></span><button class="btn ghost small" type="button" data-r26c="x" title="Close">✕</button></div>`;
    card.onclick = async e => { const b = e.target.closest('[data-r26c]'); if (!b) return; const k = b.dataset.r26c; if (k === 'x') return end(); if (k === 'back') return show(cur - 1); if (k === 'next') return show(cur + 1);
      if (k === 'do') { try { await s.go(); } catch (er) { console.error(er); toast('Could not do it here — do it on the page, then Next'); } setTimeout(() => show(cur + 1), cur === 3 ? 4500 : cur === 4 ? 1500 : 900); } };
    setTimeout(() => hl(s.at), 400); }
  function end() { cur = -1; if (card) { card.remove(); card = null; } document.querySelectorAll('.r26-hl').forEach(x => x.classList.remove('r26-hl')); }
  function addMenu() { const m = $('.ux-menu:not(.r25-fmenu)'); if (!m || m.querySelector('#r26First')) return; const b = document.createElement('button'); b.type = 'button'; b.className = 'btn light small'; b.id = 'r26First'; b.textContent = '🚀 First study in 10 minutes'; b.title = 'A guided first study: a template, simulated data, the analysis and the Word report — each step shown, or done for you'; b.onclick = () => { if (B() && B().design && B().design.vars && B().design.vars.length && !confirm('The guide starts from a template: the current design is replaced at step 1 if you press “Do it for me”. Go on?')) return; show(0); }; m.appendChild(b); }
  setTimeout(addMenu, 2500);
  // 🎲 Demo data (then its design and size) at the end of the line of step 1, whatever else is added to it
  setInterval(() => { const d = $('#demoBox'); if (d && d.parentElement && d.parentElement.lastElementChild !== d) d.parentElement.appendChild(d); }, 1000);
  // ⬇ Data-entry sheet just before ⚡ Make my report (step 1)
  setInterval(() => { const q = [...document.querySelectorAll('#ezQuickB, #r16Quick')].find(x => x.offsetParent) || $('#ezQuickB'), d = $('#btnEntryForm'); if (q && d && q.previousElementSibling !== d) { q.before(d); } }, 1500);
  // folded by default (until opened): roles at a glance, Word document extras, subgroup analysis, other groupings; the last two at the end of step 2
  const FOLD = /^\s*[▸▾]?\s*(🎭 Roles at a glance|Word document extras|Subgroup analysis|Other groupings)/;
  function folds() { document.querySelectorAll('main .card[data-u15c]:not([data-r26f])').forEach(c => { const h = c.querySelector('h2, h3'); const t = h ? h.textContent.replace(/[▾▸☆★]/g, '').trim() : ''; if (!/^(Subgroup analysis|Other groupings)/.test(t)) return; c.dataset.r26f = 1; let kept = null; try { kept = localStorage.getItem('r26open|' + t); } catch (e) { /* storage */ }
      if (!kept) { c.classList.add('u15-coll'); const b = c.querySelector('.u15-ct'); if (b) b.setAttribute('aria-expanded', 'false'); }
      const b = c.querySelector('.u15-ct'); if (b) b.addEventListener('click', () => setTimeout(() => { try { if (c.classList.contains('u15-coll')) localStorage.removeItem('r26open|' + t); else localStorage.setItem('r26open|' + t, '1'); } catch (e) { /* storage */ } }, 0)); });
    document.querySelectorAll('main details:not([data-r26f])').forEach(d => { const s = d.querySelector(':scope > summary'); if (!s || !FOLD.test(s.textContent)) return; d.dataset.r26f = 1; d.open = false; d.dataset.r21 = 'shut'; });
    const p2 = $('#p2'); if (p2 && !p2.dataset.r26m) { const kids = [...p2.children], pick = re => kids.find(c => re.test(((c.querySelector('h2, summary') || {}).textContent || '').trim().replace(/^[▸▾]\s*/, ''))), sg = pick(/^Subgroup analysis/), og = pick(/^Other groupings/);
      if (sg && og) { const nav = p2.querySelector(':scope > .nav'); [sg, og].forEach(c => nav ? p2.insertBefore(c, nav) : p2.appendChild(c)); p2.dataset.r26m = 1; } } }
  setInterval(folds, 1000); setTimeout(folds, 300);
  // the filter, unfold / fold all and essential options only: on the line of the step's name, at its right
  function stepBars() { for (let n = 2; n <= 11; n++) { const pnl = $('#p' + n); if (!pnl) continue; const bar = pnl.querySelector('.e-filter'); if (!bar) continue; const card = pnl.querySelector('.card'), h = card && card.querySelector(':scope > h2, :scope > div > h2');
      if (!h || bar.parentElement === h) continue; h.style.display = 'flex'; h.style.alignItems = 'center'; h.style.flexWrap = 'wrap'; h.style.gap = '6px'; bar.style.margin = '0 0 0 auto'; bar.style.fontSize = '13px'; bar.style.fontWeight = '400'; h.appendChild(bar); } }
  setInterval(stepBars, 1000); setTimeout(stepBars, 400);
  // the data sheet: every row at once, without a scroll bar of its own (the default), or in a box with a scroll bar
  function fullSheet() { const wrap = $('#preview') && $('#preview').closest('.tbl-wrap'), bar = $('.grid-bar'); if (!wrap || !bar) return; let on = true; try { on = localStorage.getItem('r26.full') !== '0'; } catch (e) { /* storage */ }
    if (!$('#r26Full')) { const l = document.createElement('label'); l.className = 'check'; l.style.margin = '0'; l.title = 'Every row of the page shown at once (no scroll bar inside the table); untick for a box with its own scroll bar'; l.innerHTML = '<input type="checkbox" id="r26Full"><span>Whole sheet (no scroll bar)</span>'; const hm = $('#uxHeat'); (hm ? hm.closest('label') : bar.lastElementChild).after(l);
      $('#r26Full').onchange = e => { try { localStorage.setItem('r26.full', e.target.checked ? '1' : '0'); } catch (er) { /* storage */ } fullSheet(); }; }
    $('#r26Full').checked = on; wrap.style.maxHeight = on ? 'none' : '480px'; }
  setInterval(fullSheet, 1500); setTimeout(fullSheet, 500);
  window.EasyR26 = { lmmHint, recent, guide: show, endGuide: end };
})();
