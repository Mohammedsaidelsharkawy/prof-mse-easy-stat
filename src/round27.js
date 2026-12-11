/* Prof Easy Stat — round 27: the analysis of each repeated measure chosen automatically (step 4), with the reason for each part and a way to change it for one measure. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), U = () => window.EasyUI, S = () => (window.EasyUI || {}).state || {}, esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const css = document.createElement('style');
  css.textContent = `#rmAutoBox{margin:4px 0 12px}
  .r27-t{width:100%;border-collapse:collapse;font-size:13px}.r27-t th,.r27-t td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
  .r27-t th{font-weight:600;color:var(--muted)}.r27-main{color:var(--muted);font-size:12px;margin-top:2px}
  .r27-p{display:inline-flex;align-items:center;gap:4px;margin:2px 6px 2px 0;padding:2px 4px 2px 8px;border-radius:999px;border:1px solid var(--line);font-size:12px;white-space:nowrap}
  .r27-p.on{background:#E8F5EC;border-color:#7CC08F;color:#14532d}.r27-p.off{opacity:.7}
  :root[data-theme="dark"] .r27-p.on{background:#173a24;color:#c9f2d5}
  .r27-p select{font-size:11px;padding:0 2px;height:20px;width:auto;border-radius:6px}
  .r27-why{color:var(--muted);font-size:12px;margin:2px 0 0}.r27-hand{font-weight:700;color:#b45309}`;
  document.head.appendChild(css);

  const CHOICES = { change: [['auto', 'Auto'], ['abs', 'Change'], ['pct', '% change'], ['none', 'Off']] };
  const choices = key => CHOICES[key] || [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']];
  let lastSig = '', cache = new Map();

  // the measures this card covers and the plan of each one (a quick run of that measure alone, without figures)
  function planOf(v) {
    const st = S(), ui = U(), key = JSON.stringify([v.id, v.rmPlan || {}, v.dist, v.refTp, v.cols.map(c => c.col + (c.include === false ? '-' : '')), st.data && st.data.rows.length, (st.cfg.study || {}).type, (st.cfg.consort || {}).type, ['rmAuto', 'rmChange', 'rmLmm', 'rmAncova', 'rmAuc', 'rmTrend'].map(k => st.cfg.options[k])]);
    if (cache.has(key)) return cache.get(key);
    let plan = null;
    try {
      const o = ui.effOptions(), res = Analysis.run(st.data, { ...st.cfg, variables: [{ ...v, include: true }], advanced: [], consort: null, _rct: ((st.cfg.study || {}).type || '') === 'rct' || ['consort', 'crossover', 'cluster', 'factorial'].includes((st.cfg.consort || {}).type), options: { ...o, correlation: false, figures: 'none', summary: false, rmEachGroup: false } });
      const sec = res.sections.find(s => s.kind === 'repeated' && s.plan); plan = sec ? sec.plan : null;
    } catch (e) { console.error(e); }
    cache.set(key, plan); return plan;
  }

  function render(force) {
    const st = S(), box = $('#rmAutoBox'); if (!box || !st.cfg || !st.data || st.step !== 4) return;
    const auto = $('#optRmAuto') ? $('#optRmAuto').checked : st.cfg.options.rmAuto !== false;
    const R = st.cfg.variables.filter(v => v.kind === 'repeated' && v.include !== false);
    const grouped = !st.cfg.noGroups && (U().activeGroups ? U().activeGroups().length : 2) > 1;
    const sig = JSON.stringify([auto, grouped, R.map(v => [v.id, v.type, v.rmPlan || {}, v.cols.length]), st.data.rows.length, (st.cfg.study || {}).type, (st.cfg.consort || {}).type, ['rmChange', 'rmLmm', 'rmAncova', 'rmAuc', 'rmTrend'].map(k => { const el = $('#opt' + k[0].toUpperCase() + k.slice(1)); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; })]);
    if (!force && sig === lastSig && box.childElementCount) return; lastSig = sig;
    if (!R.length) { box.innerHTML = ''; return; }
    if (U().readUiIntoCfg) try { U().readUiIntoCfg(); } catch (e) { /* the form is read again on the next change */ }
    const rows = R.map(v => {
      const name = `<b>${esc(v.label)}</b><div class="r27-main">${v.cols.filter(c => c.include !== false).length} timepoints</div>`;
      if (v.type === 'categorical') return `<tr><td>${name}</td><td colspan="2">Chi-square / Fisher at each timepoint; McNemar (2 timepoints) or Cochran's Q (yes/no) / Friedman (ordered categories) over time in each group<div class="r27-why">Categories: these tests are always used.</div></td></tr>`;
      if (!grouped) return `<tr><td>${name}</td><td colspan="2">Repeated-measures ANOVA or Friedman test over time, with the change from the first timepoint and its 95% CI<div class="r27-why">One group: the change over time is the comparison.</div></td></tr>`;
      const p = planOf(v); if (!p) return `<tr><td>${name}</td><td colspan="2" class="r27-why">Not enough values to choose the analysis.</td></tr>`;
      const main = p.items.find(x => x.key === 'main'), parts = p.items.filter(x => x.key !== 'main');
      const own = v.rmPlan || {}, chips = parts.map(x => {
        const cur = own[x.key] || 'auto', sel = `<select data-r27="${esc(v.id)}" data-r27k="${x.key}" title="Auto: chosen from the data · On/Off: set by hand for this measure">${choices(x.key).map(([val, lab]) => `<option value="${val}"${val === cur ? ' selected' : ''}>${lab}</option>`).join('')}</select>`;
        return `<span class="r27-p ${x.on ? 'on' : 'off'}" title="${esc(x.why)}">${x.on ? '✓' : '–'} ${esc(x.label)}${x.by === 'hand' ? ' <span class="r27-hand">✎</span>' : ''} ${sel}</span>`; }).join('');
      const why = parts.filter(x => x.on).map(x => `${x.label}: ${x.why}`).join(' · ');
      return `<tr><td>${name}<div class="r27-main">${p.missing}% missing · ${p.param ? 'normal' : 'not normal'}</div></td><td>${esc(main.label)}<div class="r27-why">${esc(main.why)}</div></td><td>${chips}${why ? `<div class="r27-why">${esc(why)}</div>` : ''}</td></tr>`;
    }).join('');
    const hand = R.some(v => v.rmPlan && Object.values(v.rmPlan).some(x => x && x !== 'auto'));
    box.innerHTML = `<details open><summary><b>Analysis of each repeated measure</b> <span class="legend-note">${auto ? 'chosen automatically from each measure’s data — hover a part for the reason, change it with its menu' : 'automatic choice off — only the parts ticked below, for every measure'}</span></summary>
      <div style="overflow-x:auto;margin-top:6px"><table class="r27-t"><thead><tr><th>Measure</th><th>Main tests</th><th>Extra parts</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="row" style="gap:8px;margin-top:6px">${hand ? '<button class="btn sm" id="r27Reset" type="button">↺ Automatic for every measure</button>' : ''}<span class="legend-note">A part ticked below applies to every measure; a part set here applies to that measure only.</span></div></details>`;
  }

  document.addEventListener('change', e => {
    const t = e.target; if (!t) return;
    if (t.dataset && t.dataset.r27) {
      const st = S(), v = st.cfg.variables.find(x => x.id === t.dataset.r27); if (!v) return;
      v.rmPlan = { ...(v.rmPlan || {}), [t.dataset.r27k]: t.value }; if (t.value === 'auto') delete v.rmPlan[t.dataset.r27k];
      st.result = null; render(true); return;
    }
    if (t.closest && t.closest('#p4')) setTimeout(() => render(), 50);
  }, true);
  document.addEventListener('click', e => {
    if (!e.target || e.target.id !== 'r27Reset') return;
    S().cfg.variables.forEach(v => { if (v.kind === 'repeated') delete v.rmPlan; }); S().result = null; render(true);
  });
  setInterval(() => render(), 1500);

  window.EasyR27 = { render, planOf };
})();
