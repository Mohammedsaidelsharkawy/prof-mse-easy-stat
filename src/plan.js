/* ProfEasyStat — 📋 Study plan: one row per variable across the three phases.
   Collected (🧱 Build: type, range or categories, visits, required) → Simulated (🎲 Generate: the expected values) →
   Analysed (📊 Analyse: the table and the test, planned or used, with the P value) → In the report (open its options).
   The role and the test are kept in one place: changed here, they change in the design (and the master sheet made from it)
   and in the analysis of data from that design. Works through window.EasyUI and window.EasyBuilder. */
(() => {
  const U = window.EasyUI, B = () => window.EasyBuilder; if (!U) return;
  const esc = U.esc, $ = s => document.querySelector(s);
  const ROLES = [['', '—'], ['baseline', 'Baseline'], ['primary', 'Primary outcome'], ['secondary', 'Secondary outcome'], ['outcome', 'Other outcome'], ['safety', 'Safety outcome']];
  const TESTS = { numeric: [['t', "Student's t-test"], ['welch', "Welch's t-test"], ['anova', 'One-way ANOVA'], ['welchanova', "Welch's ANOVA"], ['mw', 'Mann-Whitney U'], ['kw', 'Kruskal-Wallis']],
    categorical: [['chi', 'Chi-square'], ['fisher', "Fisher's exact (2×2)"], ['ffh', 'Fisher-Freeman-Halton']] };
  const kindOf = t => t === 'num' || t === 'calc' || t === 'numeric' ? 'numeric' : t === 'cat' || t === 'yn' || t === 'categorical' ? 'categorical' : '';
  const fmt = x => x === '' || x === undefined || x === null || !isFinite(+x) ? '' : String(+(+x).toFixed(2));
  let dirty = false;

  // what the generator is asked for this variable (the design's expected values)
  function simText(D, v) {
    const E = v.expect || {}, arms = (D.arms || []).filter(Boolean), k = kindOf(v.type);
    const one = e => { if (!e) return ''; if (k === 'numeric') { const m = fmt(e.mean ?? E.mean), sd = fmt(e.sd ?? E.sd); return m ? `${m}${sd ? ' ± ' + sd : ''}` : ''; }
      if (k === 'categorical') { const p = e.pct || E.pct || []; if (!p.length) return ''; return v.type === 'yn' ? `${fmt(p[0])}% ${esc(v.cats[0] || 'Yes')}` : v.cats.map((c, i) => `${esc(c)} ${fmt(p[i])}%`).filter((_, i) => p[i] !== undefined && p[i] !== '').join(' · '); }
      return ''; };
    if (v.type === 'calc') return '<span class="legend-note">computed from its formula</span>';
    if (!k) return '<span class="legend-note">—</span>';
    const bg = E.byGroup || [], per = arms.length >= 2 && bg.some(x => x && (x.mean !== undefined && x.mean !== '' || (x.pct || []).length));
    if (per) return arms.map((a, i) => `<div><span class="legend-note">${esc(a)}:</span> ${one({ ...E, ...(bg[i] || {}) }) || '—'}</div>`).join('');
    const t = one(E); return t ? `${t}${E.dist === 'skewed' ? ' <span class="legend-note">(skewed)</span>' : ''}${arms.length >= 2 ? ' <span class="legend-note">in every group</span>' : ''}` : '<span class="legend-note">not set</span>';
  }
  // the planned test, from the design (before any data)
  function plannedTest(D, v, cfgV) {
    const forced = (cfgV && cfgV.test) || v && v.test, k = kindOf(v ? v.type : cfgV.type), list = TESTS[k] || [];
    if (forced) { const t = list.find(x => x[0] === forced); return t ? t[1] : forced; }
    const arms = v ? (D.arms || []).filter(Boolean).length : (U.state.cfg && U.state.cfg.noGroups ? 1 : (() => { try { return U.activeGroups().length; } catch (e) { return 2; } })()), nv = v ? Math.max(1, (v.visits || []).length) : 1, rep = v ? nv > 1 : cfgV.kind === 'repeated';
    if (!k) return 'Described only';
    if (k === 'numeric') { if (rep) return arms >= 2 ? 'Repeated measures (each visit and over time)' : 'Over time: paired t-test / Wilcoxon, or Friedman';
      return arms >= 3 ? 'ANOVA or Kruskal-Wallis (by normality)' : arms === 2 ? 't-test or Mann-Whitney U (by normality)' : 'Described only'; }
    if (rep) return arms >= 2 ? 'Each visit: Chi-square / Fisher' : 'Over time: McNemar / Cochran\'s Q';
    return arms >= 2 ? 'Chi-square or Fisher\'s exact' : 'Described only';
  }
  // the analysis' variables and the design's, matched by their columns
  function rows() {
    const S = U.state, D = B() && B().design, cfg = S.cfg, out = [];
    const colsD = D ? B().columns(D) : [], dByCol = new Map(colsD.map(c => [c.col, c.v]));
    if (cfg && S.data) {
      const seen = new Set(), H = new Set(S.data.headers), wb = S.wb, sheet = !!(wb && wb.Sheets && wb.Sheets._EasyStatSetup);
      // the data belong to this design when the file carries its setup (a master sheet or simulated data), or nearly all its columns are there
      const linked = D && colsD.length && (sheet || colsD.filter(c => H.has(c.col)).length >= 0.8 * colsD.length);
      if (!linked) dByCol.clear();
      cfg.variables.forEach(cv => { if (cfg.idCols && cv.cols.some(c => cfg.idCols.includes(c.col))) return; const dv = cv.cols.map(c => dByCol.get(c.col)).find(Boolean); if (!dv && linked && cv.include === false) return; if (dv) seen.add(dv.id); out.push({ d: dv || null, c: cv }); });
      if (seen.size && D) D.vars.forEach(dv => { if (!seen.has(dv.id) && colsD.some(c => c.v.id === dv.id)) out.push({ d: dv, c: null }); });
    } else if (D) D.vars.forEach(dv => out.push({ d: dv, c: null }));
    return { out, D, fromDesign: out.some(r => r.d) };
  }
  function resultOf(cv) {
    const L = (U.state.result || {}).sections || []; if (!cv) return null;
    for (let i = 0; i < L.length; i++) { const s = L[i]; if (s.allPart) continue; if (s.vid === cv.id) return { i, s };
      const r = ((s.meta || {}).res || []).find(x => x && x.v && x.v.id === cv.id); if (r) return { i, s, r }; }
    return null;
  }
  const P = p => !isFinite(p) ? '' : p < 0.001 ? '< 0.001' : p.toFixed(3);
  function html() {
    const { out, D, fromDesign } = rows(), S = U.state, hasData = !!(S.cfg && S.data), hasRes = !!(S.result && S.result.sections);
    if (!out.length) return '<p class="legend-note">No variables yet: design a master sheet in 🧱 Build, or open data in 📊 Analyse.</p>';
    const vis = v => { if (!D || !v) return ''; const ids = (v.visits || []).length ? v.visits : [D.visits[0] && D.visits[0].id]; return D.visits.length > 1 ? ids.map(id => (D.visits.find(x => x.id === id) || {}).name).filter(Boolean).join(', ') : ''; };
    const coll = (d, c) => { if (d) { const k = kindOf(d.type), rng = k === 'numeric' ? [d.min, d.max].some(x => x !== '' && x !== undefined) ? `${d.min ?? ''}–${d.max ?? ''}${d.unit ? ' ' + esc(d.unit) : ''}` : esc(d.unit || '') : (d.cats || []).length ? esc(d.cats.join(' / ')) : '';
        return `<div>${esc({ num: 'Number', yn: 'Yes / no', cat: 'Categories', multi: 'Several answers', date: 'Date', time: 'Time', text: 'Text', calc: 'Formula' }[d.type] || d.type)}${rng ? ` <span class="legend-note">${rng}</span>` : ''}</div>${vis(d) ? `<div class="legend-note">at ${esc(vis(d))}</div>` : ''}${d.required ? '<div class="legend-note">required</div>' : ''}`; }
      return `<div>${esc(c.type)}</div><div class="legend-note mono">${esc(c.cols.map(x => x.col).slice(0, 4).join(', '))}${c.cols.length > 4 ? ' …' : ''}</div>`; };
    const tr = ({ d, c }, n) => {
      const label = c ? c.label : d.label, role = (c && c.role) || (d && d.role) || '', k = kindOf(c ? c.type : d.type), single = c ? c.kind === 'single' : !(d && (d.visits || []).length > 1);
      const res = hasRes ? resultOf(c) : null, t = res && res.r && (res.r.num || res.r.cat);
      const testSel = k && single ? `<select data-pltest="${n}" style="width:auto;max-width:190px" title="The test of this variable (kept in the design and the analysis)"><option value="">Automatic</option>${TESTS[k].map(([a, b]) => `<option value="${a}" ${((c && c.test) || (d && d.test) || '') === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : '';
      const ana = c ? (c.include === false ? '<span class="legend-note">left out of the report</span>' : `${c.kind === 'single' && c.table ? `<div><span class="legend-note">Table:</span> ${esc(c.table)}</div>` : c.kind === 'repeated' ? '<div class="legend-note">Repeated measures</div>' : ''}<div>${t ? esc(t.test) : esc(plannedTest(D, d, c))}</div>`)
        : `<div>${esc(plannedTest(D, d, null))}</div>${hasData ? '<div class="legend-note">⚠ not in the data</div>' : ''}`;
      const rep = res ? `<div>${t && isFinite(t.p) ? `P ${P(t.p)}${t.p <= 0.05 ? ' <b>✓</b>' : ''}` : '<span class="legend-note">in the report</span>'}</div><button class="btn ghost small" type="button" data-plopen="${n}">Open ›</button>` : hasRes && c && c.include !== false ? '<span class="legend-note">no table</span>' : '<span class="legend-note">—</span>';
      return `<tr data-pln="${n}"><td><b>${esc(label)}</b>${role ? `<div><span class="chip ${role === 'primary' ? 'warn' : 'info'}">${esc((ROLES.find(r => r[0] === role) || [0, role])[1])}</span></div>` : ''}</td>
        <td>${coll(d, c)}</td><td>${d ? simText(D, d) : '<span class="legend-note">—</span>'}</td>
        <td>${ana}</td><td><select data-plrole="${n}" style="width:auto">${ROLES.map(([a, b]) => `<option value="${a}" ${role === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>${testSel ? `<div style="margin-top:4px">${testSel}</div>` : ''}${c ? `<label class="check" style="margin:4px 0 0"><input type="checkbox" data-plinc="${n}" ${c.include !== false ? 'checked' : ''}><span>In the report</span></label>` : ''}</td><td>${rep}</td></tr>`;
    };
    plan.rows = out;
    const nOut = out.filter(r => /primary|secondary|outcome|safety/.test((r.c && r.c.role) || (r.d && r.d.role) || '')).length, prim = out.find(r => ((r.c && r.c.role) || (r.d && r.d.role)) === 'primary');
    return `<div class="pl-sum"><span><b>${out.length}</b> variables</span><span><b>${nOut}</b> outcome${nOut === 1 ? '' : 's'}</span><span>Primary: <b>${prim ? esc(prim.c ? prim.c.label : prim.d.label) : '<span style="color:var(--bad)">none marked</span>'}</b></span>
        <span class="legend-note">${fromDesign ? (hasData ? 'Design and data matched by their columns.' : 'From the design (🧱 Build); no data open yet.') : 'From the data open in 📊 Analyse (no design matches its columns).'}</span></div>
      <div class="tbl-wrap pl-wrap"><table class="t pl-t"><thead><tr><th>Variable</th><th>🧱 Collected</th><th>🎲 Simulated</th><th>📊 Analysed</th><th>Plan <span class="legend-note">(role · test)</span></th><th>📄 In the report</th></tr></thead>
      <tbody>${out.map(tr).join('')}</tbody></table></div>
      <p class="legend-note">The role, the test and “In the report” are kept in one place: changed here, they change in the design (and the master sheet made from it) and in the analysis of data from that design${hasRes ? '; the report runs again when you close this' : ''}.</p>`;
  }
  function plan() {
    let dlg = $('#planDlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'planDlg'; dlg.className = 'pl-dlg'; document.body.appendChild(dlg);
      dlg.addEventListener('close', () => { if (dirty && U.state.result && U.state.cfg && U.state.data) { dirty = false; U.runAnalysis(); } dirty = false; });
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); const o = e.target.closest('[data-plopen]'); if (o) { const r = plan.rows[+o.dataset.plopen], res = r && resultOf(r.c); if (!res) return; dlg.close(); U.go(12); setTimeout(() => { const t = document.querySelector(`#report [data-ttl="${res.i}"]`); if (t) t.closest('.report-sec').scrollIntoView({ block: 'center' }); if (window.EasyReportEdit) window.EasyReportEdit.open(res.i, r.c.id); }, 500); }
        if (e.target.closest('[data-plclose]')) dlg.close(); });
      dlg.addEventListener('change', e => { const t = e.target, n = +(t.dataset.plrole ?? t.dataset.pltest ?? t.dataset.plinc ?? NaN); if (!isFinite(n)) return; const r = plan.rows[n]; if (!r) return;
        const setD = (k, val) => { if (!r.d) return; if (val === '' || val === undefined) delete r.d[k]; else r.d[k] = val; try { B().save(); B().render(); } catch (er) { /* the builder is not open */ } };
        const setC = (k, val) => { if (!r.c) return; if (val === '' || val === undefined) delete r.c[k]; else r.c[k] = val; dirty = true; };
        if (t.dataset.plrole !== undefined) { setD('role', t.value); setC('role', t.value); }
        if (t.dataset.pltest !== undefined) { setD('test', t.value); setC('test', t.value); }
        if (t.dataset.plinc !== undefined && r.c) { r.c.include = t.checked; dirty = true; }
        draw(); U.toast('Kept in the study plan'); }); }
    const draw = () => { const sc = (dlg.querySelector('.pl-wrap') || {}).scrollTop || 0; dlg.innerHTML = `<div class="pl-h"><b>📋 Study plan</b><span class="legend-note">every variable from the sheet to the report</span><span class="spacer"></span><button class="btn ghost small" type="button" data-plclose="1">✕ Close</button></div>${html()}`; const w = dlg.querySelector('.pl-wrap'); if (w) w.scrollTop = sc; };
    try { if (window.EasyUI.readUiIntoCfg && U.state.cfg) U.readUiIntoCfg(); } catch (e) { /* settings not open */ }
    draw(); if (!dlg.open) dlg.showModal();
  }
  window.EasyPlan = { open: plan };
  // the button beside the three phases
  function addButton() { const bar = document.getElementById('phaseBar'), left = document.getElementById('r21Left'); if (!bar) return;
    let b = document.getElementById('plBtn'); if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'plBtn'; b.className = 'btn ghost small pl-btn'; b.title = 'Every variable across Build, Generate and Analyse: how it is collected, simulated, analysed and reported'; b.textContent = '📋 Study plan'; b.onclick = plan; }
    const home = left || bar; if (b.parentElement !== home) { const pm = home.querySelector('#pesMode'); if (pm) home.insertBefore(b, pm); else home.appendChild(b); } } // at the left end, beside ↶ ↷, so the three phases stay in the middle
  addButton(); setTimeout(addButton, 500); setTimeout(addButton, 2000);
  const st = document.createElement('style');
  st.textContent = `.pl-dlg{width:min(1240px,96vw);max-width:96vw;max-height:92vh;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink)}.pl-dlg::backdrop{background:rgba(20,14,40,.45)}
.pl-h{display:flex;gap:10px;align-items:center;margin-bottom:8px;flex-wrap:wrap}.pl-h b{font-size:17px}.pl-sum{display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin:4px 0 8px;font-size:13px}
.pl-wrap{max-height:64vh}.pl-t td{vertical-align:top;font-size:13px}.pl-t td select{font-size:12px}.pl-btn{white-space:nowrap}@media (max-width:1279px){#phaseBar>#r21Left,#phaseBar>#r21Right{position:static;transform:none;order:-1;flex:1 0 45%;margin:0;flex-wrap:wrap}#phaseBar>#r21Left{justify-content:flex-start}#phaseBar>#r21Right{justify-content:flex-end}}`;
  document.head.appendChild(st);
})();
