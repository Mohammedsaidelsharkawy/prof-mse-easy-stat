/* Prof Easy Stat — round 28: an easier way through the app.
   1. A start screen on step 1 before any data: I have my data · I'm planning a study · Try an example.
   2. The 12 steps grouped in 4 stages — Data · Analysis plan · Results · Report — with the steps of the current stage only
      (a tick shows all 12 again, remembered on this computer). The steps, their numbers and their addresses do not change.
   3. ✔ Ready check: what is done and what to look at, stage by stage, each with a link to the step that fixes it.
   Nothing here changes an analysis or a report. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), U = () => window.EasyUI, S = () => (window.EasyUI || {}).state || {};
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const LS = { get(k, d) { try { const v = localStorage.getItem('r28.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('r28.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } } };
  const H = document.documentElement;

  const STAGES = [
    { key: 'data', name: 'Data', sub: 'Upload · variables · timepoints', icon: '📥', steps: [1, 2, 3] },
    { key: 'plan', name: 'Analysis plan', sub: 'Tests · advanced · flowchart', icon: '🧪', steps: [4, 8, 9] },
    { key: 'results', name: 'Results', sub: 'Tables · comments · figures', icon: '📊', steps: [5, 6, 7, 10] },
    { key: 'report', name: 'Report', sub: 'Page setup · Word', icon: '📄', steps: [11, 12] },
  ];
  const stageOf = n => STAGES.find(s => s.steps.includes(n)) || STAGES[0];

  const css = document.createElement('style');
  css.textContent = `
  #r28Stages{display:flex;gap:8px;align-items:stretch;margin:6px 0 8px;flex-wrap:wrap}
  .ph-build #r28Stages,.ph-generate #r28Stages,.ph-build #r28Start,.ph-generate #r28Start{display:none!important}
  .r28-st{flex:1 1 170px;display:flex;align-items:center;gap:10px;text-align:left;padding:9px 12px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;font:inherit;transition:border-color .15s,box-shadow .15s}
  .r28-st:hover:not([disabled]){border-color:var(--accent,#7c3aed)}
  .r28-st[disabled]{opacity:.5;cursor:not-allowed}
  .r28-st.on{border-color:var(--accent,#7c3aed);box-shadow:0 0 0 2px rgba(124,58,237,.18);background:linear-gradient(180deg,rgba(124,58,237,.07),transparent)}
  .r28-n{flex:none;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;background:rgba(124,58,237,.12);color:var(--accent,#6d28d9)}
  .r28-st.on .r28-n{background:var(--accent,#7c3aed);color:#fff}.r28-st.ok .r28-n{background:#16a34a;color:#fff}
  .r28-t{display:flex;flex-direction:column;min-width:0}.r28-t b{font-size:14px}.r28-t span{font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .r28-side{display:grid;grid-auto-flow:column;grid-template-rows:auto auto;gap:4px 6px;align-content:center;align-items:center;flex:0 0 auto}
  .r28-ready{position:relative}.r28-ready .r28-c{margin-left:4px;padding:0 6px;border-radius:999px;background:#f59e0b;color:#fff;font-size:11px;font-weight:700}
  .r28-ready .r28-c.ok{background:#16a34a}
  .r28-all{font-size:12px;color:var(--muted);display:flex;align-items:center;gap:5px;cursor:pointer;white-space:nowrap}
  html.r28-staged #stepper .step.r28-out{display:none}
  html.r28-staged #stepper .step.r28-first::before{display:none}
  html.r28-staged #stepper{justify-content:center}html.r28-staged #stepper .step{max-width:240px}
  html.r28-on .e-first{display:none}
  #r28Start{margin:0 0 14px}
  #r28Start h2{margin:0 0 4px;font-size:20px}#r28Start p.legend-note{margin:0 0 12px}
  .r28-doors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  .r28-door{display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;padding:16px;border-radius:14px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;font:inherit;transition:transform .12s,border-color .15s,box-shadow .15s}
  .r28-door:hover{transform:translateY(-2px);border-color:var(--accent,#7c3aed);box-shadow:0 6px 18px rgba(28,22,72,.08)}
  .r28-door .r28-i{font-size:26px}.r28-door b{font-size:15.5px}.r28-door span{font-size:13px;color:var(--muted);line-height:1.45}
  .r28-door.main{border-color:var(--accent,#7c3aed);background:linear-gradient(180deg,rgba(124,58,237,.08),transparent)}
  .r28-list{list-style:none;margin:0;padding:0}.r28-list li{display:flex;gap:10px;align-items:flex-start;padding:7px 0;border-bottom:1px solid var(--line)}
  .r28-list li:last-child{border-bottom:0}.r28-list .r28-ic{flex:none;width:20px;text-align:center}.r28-list .r28-tx{flex:1;font-size:13.5px}
  .r28-list .r28-tx small{display:block;color:var(--muted);font-size:12px}
  .r28-h{margin:12px 0 2px;font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
  @media (max-width:760px){.r28-doors{grid-template-columns:1fr}.r28-st{flex-basis:calc(50% - 8px)}.r28-t span{display:none}.r28-side{grid-auto-flow:row;grid-template-rows:none;grid-template-columns:repeat(2,minmax(0,auto));flex-basis:100%;justify-content:space-between}}`;
  document.head.appendChild(css);

  const classic = () => !!LS.get('classic', false);
  let wordDone = false;
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#btnDocx, #uxWord')) wordDone = true; }, true);

  /* ---------- what is done and what to look at ---------- */
  function checks() {
    const st = S(), d = st.data, cfg = st.cfg, out = { data: [], plan: [], results: [], report: [] };
    const add = (k, kind, text, step, more) => out[k].push({ kind, text, step, more });
    if (!d) { add('data', 'todo', 'Open your data or an example', 1); return out; }
    add('data', 'ok', `${d.rows.length} patients · ${d.headers.length} columns`, 1);
    if (cfg) {
      const g = cfg.groupCol && !cfg.noGroups ? cfg.groupCol : null;
      if (g) { const k = new Set(d.rows.map(r => r[g]).filter(x => x !== null && x !== undefined && String(x).trim() !== '')).size; add('data', k >= 2 ? 'ok' : 'warn', `Groups from “${g}”: ${k} group${k === 1 ? '' : 's'}`, 2, k < 2 ? 'Fewer than 2 groups: choose another group column or describe one group' : ''); }
      else add('data', 'info', 'No group column: the report describes all patients as one group', 2, 'Choose the group column in step 2 to compare groups');
      const inc = (cfg.variables || []).filter(v => v.include);
      const isMiss = (U() && U().isMissing) || (x => x === null || x === undefined || String(x).trim() === '');
      const holey = inc.filter(v => { const c = v.cols && v.cols[0] && v.cols[0].col; if (!c || !d.rows.length) return false; return d.rows.filter(r => isMiss(r[c])).length / d.rows.length > 0.2; });
      if (holey.length) add('data', 'warn', `${holey.length} variable${holey.length === 1 ? ' has' : 's have'} more than 20% missing values`, 2, holey.slice(0, 4).map(v => v.label || v.id).join(', ') + (holey.length > 4 ? ' …' : ''));
      const prim = inc.filter(v => v.role === 'primary');
      if (prim.length) add('plan', 'ok', `Main outcome: ${prim.slice(0, 3).map(v => v.label || v.id).join(', ')}${prim.length > 3 ? ' …' : ''}`, 2);
      else add('plan', 'warn', 'No main outcome marked', 2, 'Mark it in step 2 so the report puts it first and the comments speak of it');
      add('plan', 'ok', `${inc.length} variable${inc.length === 1 ? '' : 's'} in the report, each with its test chosen for it`, 4);
    }
    const r = st.result;
    if (!r) add('results', 'todo', 'The report has not been made yet', 12, 'Open step 12 (or ⚡ Make my report)');
    else {
      const figs = r.sections.reduce((t, s) => t + (s.figures || []).filter(f => f.url).length, 0);
      add('results', 'ok', `${r.sections.length} tables · ${figs} figures`, 12);
      let h = []; try { h = (U() && U().healthItems) ? U().healthItems() : []; } catch (e) { h = []; }
      const byKind = {}; h.forEach(([k, t]) => { (byKind[k] = byKind[k] || []).push(t); });
      Object.entries(byKind).forEach(([k, ts]) => add('results', 'warn', `${k}${ts.length > 1 ? ` (${ts.length})` : ''}`, 12, ts.slice(0, 3).join(' · ') + (ts.length > 3 ? ' …' : '')));
    }
    add('report', wordDone ? 'ok' : 'todo', wordDone ? 'Word report downloaded' : 'Download the Word report', 12);
    return out;
  }
  const warnCount = c => Object.values(c).flat().filter(x => x.kind === 'warn').length;
  const stageDone = (c, k) => c[k].length && c[k].every(x => x.kind === 'ok' || x.kind === 'info');

  /* ---------- the stage bar ---------- */
  function bar() {
    const stepper = $('#stepper'); if (!stepper) return;
    let b = $('#r28Stages');
    if (!b) { b = document.createElement('div'); b.id = 'r28Stages'; b.setAttribute('role', 'navigation'); b.setAttribute('aria-label', 'Stages'); stepper.parentNode.insertBefore(b, stepper); }
    const st = S(), cur = stageOf(st.step || 1), c = checks(), w = warnCount(c);
    b.innerHTML = STAGES.map((s, i) => {
      const on = s === cur, ok = !on && stageDone(c, s.key), dis = !st.data && i > 0;
      return `<button type="button" class="r28-st ${on ? 'on' : ''} ${ok ? 'ok' : ''}" data-r28st="${s.key}" ${dis ? 'disabled title="Open your data first"' : ''} ${on ? 'aria-current="step"' : ''}>
        <span class="r28-n">${ok ? '✓' : i + 1}</span><span class="r28-t"><b>${s.icon} ${s.name}</b><span>${s.sub}</span></span></button>`;
    }).join('') + `<div class="r28-side"><button type="button" class="btn ghost small r28-ready" id="r28Ready" title="What is done and what to look at">✔ Ready check${st.data ? `<span class="r28-c ${w ? '' : 'ok'}">${w || '✓'}</span>` : ''}</button>
      <label class="r28-all" title="Show the 12 steps of every stage at once"><input type="checkbox" id="r28All" ${classic() ? 'checked' : ''}> All 12 steps</label></div>`;
    // other modules add their buttons here (round29: Style, One outcome at a time, Send for review)
    document.dispatchEvent(new CustomEvent('r28:bar', { detail: { side: b.querySelector('.r28-side'), stage: cur.key, data: !!st.data, result: !!st.result } }));
    stepFilter();
  }
  function stepFilter() {
    const st = S(), cur = stageOf(st.step || 1), on = !classic() && !!st.data;
    H.classList.toggle('r28-staged', on);
    let first = true;
    document.querySelectorAll('#stepper .step[data-go]').forEach(el => { const out = !cur.steps.includes(+el.dataset.go); el.classList.toggle('r28-out', out); el.classList.toggle('r28-first', !out && first); if (!out) first = false; });
  }

  /* ---------- the start screen ---------- */
  function start() {
    const p1 = $('#p1'), st = S(); if (!p1) return;
    let s = $('#r28Start');
    if (st.data) { if (s) s.remove(); return; }
    if (s) return;
    s = document.createElement('div'); s.id = 'r28Start'; s.className = 'card';
    s.innerHTML = `<h2>How would you like to start?</h2><p class="legend-note">Pick one — you can switch at any time.</p>
      <div class="r28-doors">
        <button type="button" class="r28-door main" data-r28door="data"><span class="r28-i">📊</span><b>I have my data</b><span>Excel, CSV, SPSS or Stata — one row per patient. You get the tables, figures, comments and the Word report.</span></button>
        <button type="button" class="r28-door" data-r28door="plan"><span class="r28-i">🏗</span><b>I'm planning a study</b><span>Design the master sheet and data-entry form, then make simulated data to test your analysis plan.</span></button>
        <button type="button" class="r28-door" data-r28door="example"><span class="r28-i">👀</span><b>Try an example</b><span>Open a finished example study and see the whole report in a minute.</span></button>
      </div>`;
    const first = p1.querySelector('.card'); (first ? first.parentNode : p1).insertBefore(s, first || null);
  }
  function door(k) {
    if (k === 'data') { const f = $('#file'); const drop = f && (f.closest('.card') || f.parentNode); if (drop) drop.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (f) f.click(); return; }
    if (k === 'plan') { const b = document.querySelector('[data-phase="build"]'); if (b) b.click(); return; }
    if (k === 'example') { const b = $('#ezSample'); if (b) { b.click(); return; } const ex = $('#examples'); if (ex) ex.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }

  /* ---------- the ready check ---------- */
  function ready() {
    const c = checks(), ic = { ok: '✅', warn: '⚠️', todo: '⬜', info: 'ℹ️' };
    let d = $('#r28Dlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'r28Dlg'; d.className = 'app-dlg'; document.body.appendChild(d); d.addEventListener('click', e => { if (e.target === d) d.close(); }); }
    d.innerHTML = `<div class="row" style="align-items:center;margin-bottom:4px"><h3 style="margin:0;flex:1">✔ Ready check</h3><button type="button" class="btn ghost small" data-r28x aria-label="Close">✕</button></div>
      <p class="legend-note" style="margin:0 0 4px">${warnCount(c) ? `${warnCount(c)} thing${warnCount(c) === 1 ? '' : 's'} to look at.` : 'Nothing to fix.'} Go → opens the step.</p>
      ${STAGES.map((s, i) => `<p class="r28-h">${i + 1} · ${s.name}</p><ul class="r28-list">${c[s.key].map(x => `<li><span class="r28-ic">${ic[x.kind]}</span><span class="r28-tx">${esc(x.text)}${x.more ? `<small>${esc(x.more)}</small>` : ''}</span>${x.step && S().data ? `<button type="button" class="btn ghost small" data-r28go="${x.step}">Go →</button>` : ''}</li>`).join('')}</ul>`).join('')}`;
    if (!d.open) d.showModal();
  }

  document.addEventListener('click', e => {
    const t = e.target.closest ? e.target : null; if (!t) return;
    const st = t.closest('[data-r28st]');
    if (st && !st.disabled) { const s = STAGES.find(x => x.key === st.dataset.r28st), now = S().step || 1; if (U() && !s.steps.includes(now)) U().go(s.key === 'results' && S().result ? 5 : s.steps[0]); return; }
    const dr = t.closest('[data-r28door]'); if (dr) { door(dr.dataset.r28door); return; }
    if (t.closest('#r28Ready')) { ready(); return; }
    const g = t.closest('[data-r28go]'); if (g) { const d = $('#r28Dlg'); if (d) d.close(); if (U()) U().go(+g.dataset.r28go); return; }
    if (t.closest('[data-r28x]')) { const d = $('#r28Dlg'); if (d) d.close(); }
  });
  document.addEventListener('change', e => { if (e.target && e.target.id === 'r28All') { LS.set('classic', e.target.checked); stepFilter(); } });

  function boot() {
    if (!window.EasyUI || !$('#stepper')) { setTimeout(boot, 200); return; }
    H.classList.add('r28-on');
    let last = '';
    const tick = () => { const st = S(); const key = [st.step, !!st.data, st.result ? st.result.sections.length + ':' + (st.result.sections[0] || {}).title : 0, ((st.cfg && st.cfg.variables) || []).filter(v => v.include && v.role === 'primary').length, st.cfg && st.cfg.groupCol, wordDone, classic(), H.className.includes('ph-')].join('|'); if (key !== last) { last = key; bar(); start(); } };
    new MutationObserver(() => { stepFilter(); tick(); }).observe($('#stepper'), { childList: true });
    setInterval(tick, 1000); tick();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
