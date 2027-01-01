/* ProfEasyStat — UI/UX round 41 (🧱 Build and 🎲 Generate). Nothing here changes how data are made; it only helps to design and to check.
   Build: drag a library variable onto the list or the preview · section colours down the preview columns · a card view of the variables ·
          a red dot on preview columns with a problem · the same settings for several variables ·
          a gallery of the templates · the editor's rarely used fields one click away · one ⬇ Download menu.
   Generate: the first patients and the spread of a number after each draw · what changed since the draw before · ready-made levels of missing values ·
             a slider for the split between two groups · a summary when the data go to Analyse · the seeds drawn before, to draw them again. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const B = () => window.EasyBuilder, G = () => window.EasyGen, U = () => window.EasyUI;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = m => U() && U().toast && U().toast(m);
  const ls = { get(k, d) { try { const v = localStorage.getItem('ux41.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ux41.' + k, JSON.stringify(v)); } catch (e) { /* not kept */ } } };
  const css = document.createElement('style');
  css.textContent = `
  .u41-drop{outline:3px dashed #7B2FBE!important;outline-offset:-3px}
  .mb-prev th.u41-bad{position:relative}.mb-prev th.u41-bad::after{content:'';position:absolute;top:3px;right:3px;width:8px;height:8px;border-radius:50%;background:#DC2626;box-shadow:0 0 0 2px #fff}
  .mb-col.u41-cards .mb-sec{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px;align-items:start}.mb-col.u41-cards .mb-sec>*:not(.mb-var){grid-column:1/-1}
  .mb-col.u41-cards .mb-var{border:1px solid var(--line);border-radius:10px;padding:6px 8px;background:var(--card);display:flex!important;flex-wrap:wrap;gap:2px;align-items:center;min-height:52px}.mb-col.u41-cards .mb-var>span:first-of-type{flex:1 1 100%;font-weight:600}.mb-col.u41-cards .mb-var button{padding:1px 6px!important;font-size:11px!important}
  .u41-more-off [data-u41adv]{display:none!important}
  .u41-dlg{max-width:920px;width:95vw;border-radius:14px;border:1px solid var(--line);padding:0;background:var(--card);color:inherit}.u41-dlg::backdrop{background:rgba(20,15,40,.45)}
  .u41-tpl{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;max-height:62vh;overflow:auto;padding:2px}
  .u41-tpl button{text-align:left;border:1px solid var(--line);border-radius:12px;background:var(--card);padding:10px;cursor:pointer;color:inherit;font:inherit}.u41-tpl button:hover{border-color:#7B2FBE;box-shadow:0 4px 14px rgba(123,47,190,.15)}
  .u41-tpl .ic{font-size:28px;line-height:1}.u41-tpl b{display:block;margin:6px 0 2px;font-size:13.5px}.u41-tpl small{color:var(--muted)}
  .u41-dl{position:relative;display:inline-block}.u41-dlm{display:none;position:absolute;right:0;top:110%;z-index:60;background:var(--card);border:1px solid var(--line);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.18);padding:4px;min-width:250px}
  .u41-dl.open .u41-dlm{display:block}.u41-dlm button{display:block;width:100%;text-align:left;background:none;border:0;padding:7px 10px;border-radius:6px;cursor:pointer;color:inherit;font:inherit;font-size:13px}.u41-dlm button:hover{background:var(--soft)}
  #u41Peek{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:10px 0;background:var(--card)}#u41Peek table{font-size:12px}#u41Peek .u41-h{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-end}
  #u41Peek .u41-chg td.up{color:#15803D}#u41Peek .u41-chg td.dn{color:#B91C1C}.u41-seeds button{margin:2px}
  .u41-split{display:flex;align-items:center;gap:8px;margin:6px 0}.u41-split input[type=range]{flex:1;max-width:320px;accent-color:#7B2FBE}`;
  document.head.appendChild(css);

  /* ---------- Build ---------- */
  // drag a library variable (＋ Date of birth…) onto the variable list or the preview: added as if clicked
  document.addEventListener('dragstart', e => { const b = e.target.closest && e.target.closest('[data-mblib]'); if (!b) return; e.dataTransfer.setData('text/u41lib', b.dataset.mblib); e.dataTransfer.effectAllowed = 'copy'; });
  const dropZone = t => t && t.closest && (t.closest('.mb-prev') || t.closest('.mb-vars > .mb-col:first-child'));
  document.addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('text/u41lib')) return; const z = dropZone(e.target); if (!z) return; e.preventDefault(); $$('.u41-drop').forEach(x => x !== z && x.classList.remove('u41-drop')); z.classList.add('u41-drop'); });
  document.addEventListener('dragleave', e => { const z = dropZone(e.target); if (z && !z.contains(e.relatedTarget)) z.classList.remove('u41-drop'); });
  document.addEventListener('drop', e => { const k = e.dataTransfer.getData('text/u41lib'); $$('.u41-drop').forEach(x => x.classList.remove('u41-drop')); if (!k) return; const z = dropZone(e.target); if (!z) return; e.preventDefault();
    const b = document.querySelector(`[data-mblib="${CSS.escape(k)}"]`); if (b) { b.click(); toast(`Added: ${k.split('|').pop()}`); } else toast('Open 3 · Variables to drag from the library'); });
  function libDraggable() { $$('[data-mblib]:not([draggable])').forEach(b => { b.draggable = true; b.title = (b.title ? b.title + ' — ' : '') + 'Click to add, or drag it onto the variables or the preview'; }); }
  // section colours down the preview columns
  function tintPreview() { const t = $('.mb-prev'); if (!t || t.dataset.u41 === String(t.rows.length) + t.rows[0].cells.length) return; const r0 = t.tHead && t.tHead.rows[0]; if (!r0) return; const cols = [];
    [...r0.cells].forEach(c => { const m = /background:\s*#([0-9a-f]{6})/i.exec(c.getAttribute('style') || ''); for (let k = 0; k < (c.colSpan || 1); k++) cols.push(m ? m[1] : null); });
    [...t.tBodies[0] ? t.tBodies[0].rows : []].forEach(tr => [...tr.cells].forEach((td, i) => { const h = cols[i]; if (h && i > 0 && !td.style.backgroundColor) td.style.backgroundColor = `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},0.07)`; }));
    t.dataset.u41 = String(t.rows.length) + t.rows[0].cells.length; }
  // a red dot on preview columns named in "To check"
  function badCols() { const t = $('.mb-prev'); if (!t || !B() || !B().problems) return; let list = []; try { list = B().problems(B().design) || []; } catch (e) { return; }
    const names = new Map(); list.forEach(p => { (String(p).match(/“([^”]+)”/g) || []).forEach(m => { const n = m.slice(1, -1); names.set(n.toLowerCase(), (names.get(n.toLowerCase()) || []).concat(p)); }); });
    t.querySelectorAll('th[data-mbsel]').forEach(th => { const n = th.textContent.trim().toLowerCase(), v = B().design.vars.find(x => x.id === th.dataset.mbsel), hit = names.get(n) || (v && names.get(String(v.label).toLowerCase()));
      th.classList.toggle('u41-bad', !!hit); if (hit) th.title = '⚠ ' + hit.join('\n⚠ ') + '\n— click to edit'; }); }
  // a card view of the variable list
  function cardToggle() { const q = $('#mbVarQ'); if (!q || $('#u41Cards')) return; const b = document.createElement('button'); b.type = 'button'; b.id = 'u41Cards'; b.className = 'btn ghost small'; b.title = 'Show the variables as cards / as a list';
    const col = q.closest('.mb-col'), set = on => { col.classList.toggle('u41-cards', on); b.textContent = on ? '☰ List' : '▦ Cards'; ls.set('cards', on); }; b.onclick = () => set(!col.classList.contains('u41-cards')); q.after(b); set(ls.get('cards', false)); }
  // the editor: rarely used fields one click away; ⧉ the same settings for other variables
  const ADV = ['name', 'refLo', 'refHi', 'group', 'definition'];
  function editorTidy() { const ed = $('.mb-vars > .mb-col:nth-child(2)'); if (!ed || !ed.querySelector('[data-mbv="label"]')) return;
    if (!ed.querySelector('#u41More')) { let n = 0; ADV.forEach(k => { const f = ed.querySelector(`[data-mbv="${k}"]`), box = f && f.closest('.grid > div'); if (box) { box.setAttribute('data-u41adv', ''); n++; } });
      if (n) { const b = document.createElement('button'); b.type = 'button'; b.id = 'u41More'; b.className = 'btn ghost small'; const on = ls.get('more', false); ed.classList.toggle('u41-more-off', !on);
        b.textContent = on ? '▴ Fewer settings' : `▾ More settings (${n})`; b.title = 'Column name, normal range, item group and definition';
        b.onclick = () => { const off = !ed.classList.toggle('u41-more-off'); ls.set('more', off); b.textContent = off ? '▴ Fewer settings' : `▾ More settings (${n})`; };
        const g = ed.querySelector('.grid.g2'); if (g) g.after(b); } }
    if (!ed.querySelector('#u41Same')) { const h = ed.querySelector('.row'); if (!h) return; const b = document.createElement('button'); b.type = 'button'; b.id = 'u41Same'; b.className = 'btn ghost small'; b.textContent = '⧉ Same settings for…';
      b.title = 'Copy the unit, decimals, range, normal range and categories of this variable to others of the same type'; b.onclick = sameFor; const r2 = ed.querySelectorAll('.row')[1] || h; r2.appendChild(b); } }
  function sameFor() { const D = B().design, ed = $('.mb-vars > .mb-col:nth-child(2)'), label = ed.querySelector('[data-mbv="label"]').value, v = D.vars.find(x => x.label === label) || D.vars.find(x => ed.textContent.includes(x.label)); if (!v) return;
    const others = D.vars.filter(x => x !== v && x.type === v.type); if (!others.length) { toast('No other variable of this type'); return; }
    const KEYS = v.type === 'num' ? ['unit', 'dec', 'min', 'max', 'refLo', 'refHi'] : v.type === 'cat' || v.type === 'multi' ? ['cats'] : ['required'];
    const d = dlg(`<h3 style="margin:0 0 6px">⧉ Same settings as “${esc(v.label)}”</h3><p class="legend-note" style="margin:0 0 8px">Copies: ${KEYS.join(', ')}${v.type === 'cat' ? ` (${esc((v.cats || []).join(' / '))})` : ''}</p>
      <div style="max-height:50vh;overflow:auto;columns:2">${others.map(x => `<label class="check" style="margin:2px 0;break-inside:avoid"><input type="checkbox" value="${x.id}"><span>${esc(x.label)} <span class="legend-note">${esc(x.section)}</span></span></label>`).join('')}</div>
      <div class="row" style="gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn ghost small" type="button" data-u41all>Tick all</button><span class="spacer"></span><button class="btn ghost small" type="button" data-u41close>Cancel</button><button class="btn primary small" type="button" data-u41ok>Copy</button></div>`);
    d.querySelector('[data-u41all]').onclick = () => d.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = true; });
    d.querySelector('[data-u41ok]').onclick = () => { const ids = [...d.querySelectorAll('input:checked')].map(c => c.value); if (!ids.length) { d.close(); return; }
      ids.forEach(id => { const x = D.vars.find(y => y.id === id); KEYS.forEach(k => { x[k] = Array.isArray(v[k]) ? v[k].slice() : v[k]; }); });
      B().save && B().save(); B().render && B().render(); d.close(); toast(`Settings copied to ${ids.length} variable${ids.length > 1 ? 's' : ''} — ↶ Undo to take back`); }; }
  function dlg(html) { let d = $('#u41Dlg'); if (!d) { d = document.createElement('dialog'); d.id = 'u41Dlg'; d.className = 'u41-dlg'; document.body.appendChild(d); d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-u41close]')) d.close(); }); }
    d.innerHTML = `<div style="padding:14px 16px">${html}</div>`; d.showModal(); return d; }
  // a gallery of the templates
  const ICON = [[/anaesth|spinal|block|airway|laryng/i, '💉'], [/caesar|obstet|pregnan/i, '🤰'], [/paediat|child/i, '🧸'], [/icu|sedation|critical/i, '🏥'], [/pain|analges/i, '🩹'], [/surg|laparo|operat|blood loss/i, '🔪'],
    [/knee|osteo|womac/i, '🦵'], [/diabet|hba1c/i, '🩸'], [/hypert|blood pressure/i, '🫀'], [/coronary|cardi|heart/i, '❤️'], [/kidney|renal/i, '🫘'], [/liver/i, '🧪'], [/depress|phq|anx/i, '🧠'], [/stroke|rehab/i, '🧑‍🦽'],
    [/crossover/i, '🔀'], [/cluster/i, '🧩'], [/dose/i, '💊'], [/non-inferior/i, '⚖️'], [/case-control/i, '🔍'], [/cross-sectional|survey/i, '📋'], [/cohort|follow-up|retro/i, '📈'], [/older|cogn/i, '👵'], [/before and after|one group/i, '↔️'], [/trial|rct/i, '🎯']];
  const kindOf = t => /rct|trial/i.test(t) ? 'Randomised trial' : /cohort|follow-up|retro/i.test(t) ? 'Cohort' : /case-control/i.test(t) ? 'Case-control' : /cross-sectional|survey/i.test(t) ? 'Cross-sectional' : /before and after|one group/i.test(t) ? 'One group' : 'Study';
  function tplGallery() { const s = $('#mbTpl'); if (!s || $('#u41Tpl')) return; const b = document.createElement('button'); b.type = 'button'; b.id = 'u41Tpl'; b.className = 'btn ghost small'; b.textContent = '🖼 Gallery'; b.title = 'All templates as cards';
    b.onclick = () => { const opts = [...s.options].filter(o => o.value);
      const d = dlg(`<div class="row"><h3 style="margin:0;flex:1">🖼 Start from a template</h3><input type="search" id="u41TplQ" placeholder="🔍 Search" style="width:220px"><button class="btn ghost small" type="button" data-u41close>Close</button></div>
        <p class="legend-note" style="margin:4px 0 10px">${opts.length} designs. A template replaces the design being built (↶ Undo brings it back).</p>
        <div class="u41-tpl">${opts.map(o => `<button type="button" data-u41t="${esc(o.value)}" data-q="${esc(o.text.toLowerCase())}"><span class="ic">${(ICON.find(([re]) => re.test(o.text)) || [0, '📄'])[1]}</span><b>${esc(o.text)}</b><small>${kindOf(o.text)}${o.parentElement.tagName === 'OPTGROUP' ? ' · ' + esc(o.parentElement.label) : ''}</small></button>`).join('')}</div>`);
      d.querySelector('#u41TplQ').oninput = e => { const q = e.target.value.trim().toLowerCase(); d.querySelectorAll('[data-u41t]').forEach(x => { x.style.display = !q || x.dataset.q.includes(q) ? '' : 'none'; }); };
      d.querySelectorAll('[data-u41t]').forEach(x => { x.onclick = () => { s.value = x.dataset.u41t; s.dispatchEvent(new Event('change', { bubbles: true })); d.close(); }; }); };
    s.after(b); }
  // one ⬇ Download menu in the builder's header
  function dlBuild() { const head = [...$$('button')].find(x => /Generate the data ›/.test(x.textContent) && x.closest('.mb-head, .mb-top, .card')); if (!head || $('#u41Dl')) return;
    const w = document.createElement('span'); w.className = 'u41-dl'; w.id = 'u41Dl'; w.innerHTML = '<button type="button" class="btn ghost small">⬇ Download ▾</button><div class="u41-dlm"></div>'; head.before(w);
    const items = [['📗 Excel master sheet (.xlsx)', /Master sheet \(\.xlsx\)/], ['📄 Case report form (.docx)', /CRF \(\.docx\)/], ['🗂 REDCap data dictionary (.csv)', /Data dictionary \(\.csv\)/]];
    items.forEach(([t, re]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { w.classList.remove('open'); const go = () => { const x = $$('button').find(y => re.test(y.textContent)); if (x) { x.click(); return true; } return false; };
        if (!go()) { const tab = $('[data-mbtab="export"]'); if (tab) { tab.click(); setTimeout(() => { if (!go()) toast('Open 6 · Export'); }, 300); } } }; w.querySelector('.u41-dlm').appendChild(b); });
    w.firstChild.onclick = e => { e.stopPropagation(); w.classList.toggle('open'); }; document.addEventListener('click', e => { if (!w.contains(e.target)) w.classList.remove('open'); }); }
  setInterval(() => { if (!B() || B().phase !== 'build' && !$('.mb-tabs')) return; libDraggable(); tintPreview(); badCols(); cardToggle(); editorTidy(); tplGallery(); dlBuild(); }, 900);

  /* ---------- Generate ---------- */
  const nameOf = id => { const v = B() && B().design.vars.find(x => x.id === id); return v ? v.label + (v.unit ? ` (${v.unit})` : '') : id; };
  const typeOf = id => { const v = B() && B().design.vars.find(x => x.id === id); return v ? v.type : ''; };
  const first = o => o && typeof o === 'object' ? (o.once !== undefined ? o.once : o[Object.keys(o)[0]]) : o;
  function summary(rows) { const out = {}; if (!rows || !rows.length) return out; Object.keys(rows[0].vals || {}).forEach(id => { const t = typeOf(id), vals = rows.map(r => first(r.vals[id])).filter(v => v !== '' && v !== null && v !== undefined);
      if (t === 'num' || vals.every(v => typeof v === 'number')) { const n = vals.map(Number).filter(isFinite); if (n.length) out[id] = { num: true, v: n.reduce((a, b) => a + b, 0) / n.length, sd: Math.sqrt(n.reduce((a, b) => a + (b - n.reduce((x, y) => x + y, 0) / n.length) ** 2, 0) / Math.max(1, n.length - 1)), vals: n }; }
      else if (vals.length) { const dv = B() && B().design.vars.find(x => x.id === id), lev = dv && dv.type === 'yn' ? 'Yes' : dv && dv.cats && dv.cats.length ? String(dv.cats[0]) : String(vals[0]), k = vals.filter(v => String(v) === lev).length; out[id] = { num: false, lev, v: 100 * k / vals.length }; } }); return out; }
  let lastSig = '', curSum = null, prevSum = null, seeds = ls.get('seeds', []);
  function peek() { const g = G(); if (!g) return; const rows = g.last, top = $('[data-gtop=go]'); if (!rows || !rows.length || !top) return; let box = $('#u41Peek');
    const seed = ($('[data-g=seed]') || {}).value, sig = rows.length + '|' + JSON.stringify(rows.slice(0, 3).map(r => r.vals)) + '|' + JSON.stringify(rows[rows.length - 1].vals);
    if (sig === lastSig && box) return; const sum = summary(rows);
    if (sig !== lastSig) { if (lastSig) prevSum = curSum; lastSig = sig; curSum = sum; if (seed && (!seeds.length || seeds[0].seed !== seed || seeds[0].n !== rows.length)) { seeds.unshift({ seed, n: rows.length, t: Date.now() }); seeds = seeds.slice(0, 8); ls.set('seeds', seeds); } }
    const ids = Object.keys(rows[0].vals || {}).slice(0, 8), num = ids.find(id => sum[id] && sum[id].num);
    const hist = (() => { if (!num) return ''; const v = sum[num].vals, lo = Math.min(...v), hi = Math.max(...v), k = 12, w = (hi - lo) / k || 1, bins = Array(k).fill(0); v.forEach(x => { bins[Math.min(k - 1, Math.floor((x - lo) / w))]++; }); const m = Math.max(...bins);
      return `<div><div class="legend-note">${esc(nameOf(num))} — mean ${sum[num].v.toFixed(1)}, SD ${sum[num].sd.toFixed(1)}</div><svg width="260" height="70" viewBox="0 0 260 70">${bins.map((c, i) => `<rect x="${i * 21 + 2}" y="${66 - 60 * c / m}" width="18" height="${60 * c / m}" fill="#7B2FBE" opacity=".75"><title>${(lo + i * w).toFixed(1)}–${(lo + (i + 1) * w).toFixed(1)}: ${c}</title></rect>`).join('')}<line x1="0" x2="260" y1="66" y2="66" stroke="#999"/></svg></div>`; })();
    const chg = prevSum ? Object.keys(sum).filter(id => prevSum[id]).slice(0, 10).map(id => { const a = prevSum[id].v, b = sum[id].v, d = b - a; return `<tr><td>${esc(nameOf(id))}${sum[id].num ? '' : ` <span class="legend-note">% ${esc(sum[id].lev)}</span>`}</td><td>${a.toFixed(1)}</td><td>${b.toFixed(1)}</td><td class="${d > 0.05 ? 'up' : d < -0.05 ? 'dn' : ''}">${d > 0 ? '+' : ''}${d.toFixed(1)}</td></tr>`; }).join('') : '';
    if (!box) { box = document.createElement('div'); box.id = 'u41Peek'; const bar = top.closest('.row') || top.parentElement; bar.after(box); }
    box.innerHTML = `<div class="u41-h"><div style="flex:1;min-width:300px"><b>👁 First patients</b> <span class="legend-note">— ${rows.length} simulated patients · seed ${esc(seed || '—')}</span>
        <div style="overflow:auto;max-width:100%"><table class="t"><thead><tr><th>ID</th><th>Group</th>${ids.map(id => `<th>${esc(nameOf(id))}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 5).map(r => `<tr><td>${esc(r.id)}</td><td>${esc(r.group || '')}</td>${ids.map(id => `<td>${esc(first(r.vals[id]) ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>${hist}</div>
      ${chg ? `<details style="margin-top:6px"><summary><b>↔ Compared with the draw before</b> <span class="legend-note">(mean, or % of the first category)</span></summary><table class="t u41-chg" style="max-width:520px"><thead><tr><th>Variable</th><th>Before</th><th>Now</th><th>Change</th></tr></thead><tbody>${chg}</tbody></table></details>` : ''}
      ${seeds.length > 1 ? `<div class="u41-seeds legend-note" style="margin-top:6px">↺ Draws before (same seed and settings give the same data): ${seeds.slice(1).map(s => `<button class="btn ghost small" type="button" data-u41seed="${esc(s.seed)}" title="${new Date(s.t).toLocaleString()} · ${s.n} patients">${esc(s.seed)}</button>`).join('')}</div>` : ''}`; }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-u41seed]'); if (!b) return; const s = $('[data-g=seed]'); if (!s) return; s.value = b.dataset.u41seed; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
    setTimeout(() => { const g = $('[data-gtop=go]'); if (g) g.click(); toast('Drawn again with seed ' + b.dataset.u41seed); }, 150); });
  // ready-made levels of missing values
  function missPresets() { const nul = $('#genScenNull'); if (!nul || $('#u41Miss')) return; const w = document.createElement('span'); w.id = 'u41Miss'; w.className = 'row'; w.style.cssText = 'gap:4px;display:inline-flex;margin-left:6px';
    w.innerHTML = '<span class="legend-note">Missing values:</span>' + [['0', '✨ Clean'], ['3', '🩺 Realistic (3%)'], ['10', '🌪 Messy (10%)']].map(([v, l]) => `<button type="button" class="btn ghost small" data-u41miss="${v}" title="Set the missing % of every variable to ${v}">${l}</button>`).join('');
    nul.after(w); w.onclick = e => { const b = e.target.closest('[data-u41miss]'); if (!b) return; let n = 0; $$('[data-gmiss]').forEach(i => { if (i.value !== b.dataset.u41miss) { i.value = b.dataset.u41miss; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); n++; } });
      toast(n ? `Missing values set to ${b.dataset.u41miss}% for ${n} variable${n > 1 ? 's' : ''} — 🎲 Generate to draw` : 'Already so'); }; }
  // a slider for the split between two groups
  function splitSlider() { const a = $('[data-gnby="0"]'), b = $('[data-gnby="1"]'), n = $('[data-g=n]'); if (!a || !b || !n || $('[data-gnby="2"]')) { const s = $('#u41Split'); if (s && (!a || $('[data-gnby="2"]'))) s.remove(); return; } if ($('#u41Split')) return;
    const w = document.createElement('div'); w.id = 'u41Split'; w.className = 'u41-split'; w.innerHTML = '<span class="legend-note">Split</span><input type="range" min="10" max="90" step="1"><span class="legend-note" id="u41SplitT"></span>';
    (b.closest('div') || b.parentElement).after(w); const r = w.querySelector('input'), tot = () => +n.value || 60;
    const show = () => { const p = +r.value, x = Math.round(tot() * p / 100); w.querySelector('#u41SplitT').textContent = `${x} : ${tot() - x} (${p}% : ${100 - p}%)`; };
    const cur = (+a.value && +b.value) ? Math.round(100 * +a.value / (+a.value + +b.value)) : 50; r.value = cur; show();
    r.oninput = show; r.onchange = () => { const x = Math.round(tot() * +r.value / 100); [[a, x], [b, tot() - x]].forEach(([i, v]) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }); toast('Group sizes set — 🎲 Generate to draw'); }; }
  // a summary when the data go to Analyse
  document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('#genSend')) return; const rows = G() && G().last; if (!rows || !rows.length) return; const k = Object.keys(rows[0].vals || {}).length, groups = new Set(rows.map(r => r.group)).size;
    setTimeout(() => toast(`📊 ${rows.length} simulated patients, ${k} variables${groups > 1 ? `, ${groups} groups` : ''} sent to Analyse — they stay marked as simulated`), 700); }, true);
  setInterval(() => { if (!$('[data-gtop=go]')) return; peek(); missPresets(); splitSlider(); }, 1000);
  window.EasyUX41 = { peek, sameFor };
})();
