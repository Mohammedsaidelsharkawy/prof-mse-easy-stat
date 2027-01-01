/* ProfEasyStat — UI/UX round 40 (header, Analyse steps, report). Nothing here changes an analysis; it only helps to move around.
   Header: continue card · 🧰 Tools menu holds the status badges · Ctrl K opens 🔍 Find · a coloured save dot ·
           dark theme for the sheet and dialogs · the sheet layout remembered · the tour offer in a corner · 🌐 report language.
   Analyse: a thin step bar after scrolling · "changed" badges after a new analysis · a right-click menu on the sheet · find & replace in the sheet ·
            a page thumbnail in step 11 · essentials first for new users.
   Report: an outline beside the report · tools on hover · notes beside tables · show what changed · reading mode · significant results · one download menu. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const U = () => window.EasyUI, S = () => (window.EasyUI ? window.EasyUI.state : {});
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ls = { get(k, d) { try { const v = localStorage.getItem('ux40.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ux40.' + k, JSON.stringify(v)); } catch (e) { /* not kept */ } } };
  const toast = m => { if (U() && U().toast) U().toast(m); };
  const css = document.createElement('style');
  css.textContent = `
  .u40-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px;vertical-align:0;background:#9CA3AF}.u40-dot.ok{background:#22C55E}.u40-dot.busy{background:#F59E0B}.u40-dot.bad{background:#EF4444}
  .u40-badge{display:inline-block;min-width:16px;padding:0 5px;margin-left:4px;border-radius:9px;background:#F59E0B;color:#1f1300;font-size:10.5px;font-weight:700;line-height:16px;text-align:center}
  .r30-m.u40-on::after{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:#F59E0B;margin-left:4px;vertical-align:1px}
  #u40Cont{display:flex;gap:12px;align-items:center;flex-wrap:wrap;border:1px solid var(--line);border-left:4px solid var(--accent,#7B2FBE);border-radius:12px;padding:12px 16px;margin:0 0 14px;background:var(--card)}
  #u40Cont b{color:var(--title)}
  body.u40-tocon .ux-offer{display:none}.ux-offer{left:auto!important;right:16px!important;bottom:16px!important;max-width:300px;font-size:13px!important;padding:8px 10px!important;opacity:.96}
  #stepper.u40-thin{padding:4px 8px!important;margin-bottom:8px!important}#stepper.u40-thin .sub,#stepper.u40-thin .ux2-st{display:none!important}
  #stepper.u40-thin .num{width:24px!important;height:24px!important;font-size:12px!important;line-height:22px!important}#stepper.u40-thin .lbl{font-size:12px!important}
  .u40-ctx{position:fixed;z-index:9500;background:var(--card);border:1px solid var(--line);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.2);padding:4px;min-width:220px;font-size:13px}
  .u40-ctx button{display:block;width:100%;text-align:left;background:none;border:0;padding:6px 10px;border-radius:6px;cursor:pointer;color:inherit;font:inherit}.u40-ctx button:hover{background:var(--soft)}
  .u40-ctx .h{padding:4px 10px;color:var(--muted);font-size:11.5px;border-bottom:1px solid var(--line);margin-bottom:2px}
  #u40Toc{position:fixed;left:8px;top:calc(var(--u15top,72px) + 12px);bottom:16px;width:210px;overflow:auto;z-index:11;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px;font-size:12.5px;box-shadow:0 4px 16px rgba(0,0,0,.08)}
  #u40Toc a{display:block;padding:3px 6px;border-radius:6px;color:inherit;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#u40Toc a:hover{background:var(--soft)}#u40Toc a.on{background:var(--lav);font-weight:700}
  #u40Toc a.t{padding-left:16px;color:var(--muted)}#u40Toc .u40-mv{display:flex;align-items:center;border-radius:6px}#u40Toc .u40-mv a{flex:1;min-width:0}#u40Toc .u40-mv button{background:none;border:0;cursor:pointer;color:var(--muted);padding:0 3px;opacity:0;font-size:12px}#u40Toc .u40-mv:hover button{opacity:1}#u40Toc .u40-mv:hover{background:var(--soft)}#u40Toc .u40-mv.drop{box-shadow:inset 0 2px 0 #7B2FBE}#u40Toc .h{display:flex;align-items:center;gap:6px;font-weight:700;margin:0 0 4px}#u40Toc .h button{margin-left:auto}
  body:not(.u40-tocon) #u40Toc{display:none!important}body.u40-tocon main{margin-left:226px}body.u40-tocon #stepper.u40-thin{z-index:12}
  body.u40-hover #report .report-sec [data-copytbl],body.u40-hover #report .report-sec [data-wordtbl],body.u40-hover #report .report-sec .re-btn,body.u40-hover #report .report-sec [data-copycom],body.u40-hover #report .report-sec [data-explain],body.u40-hover #report .report-sec [data-sents]{opacity:0;transition:opacity .15s}
  body.u40-hover #report .report-sec:hover [data-copytbl],body.u40-hover #report .report-sec:hover [data-wordtbl],body.u40-hover #report .report-sec:hover .re-btn,body.u40-hover #report .report-sec:hover [data-copycom],body.u40-hover #report .report-sec:hover [data-explain],body.u40-hover #report .report-sec:hover [data-sents]{opacity:1}
  body.u40-read #report button,body.u40-read #report .exp,body.u40-read #report label.f,body.u40-read #report .exp-bar,body.u40-read #report details,body.u40-read #report input[type=checkbox],body.u40-read #report .legend-note,body.u40-read .ux-repbar>*:not(#u40Read){display:none!important}
  body.u40-read #report textarea{border:0!important;background:transparent!important;resize:none;box-shadow:none!important}body.u40-read #report input.fcap{border:0!important;background:transparent!important}
  .u40-note{margin:6px 0;background:#FEF9C3;border:1px solid #FDE68A;border-radius:8px;padding:6px 8px;font-size:13px;color:#5b4a00}.u40-note textarea{width:100%;min-height:44px;border:0;background:transparent;font:inherit;color:inherit}
  #report td.u40-chg{background:#FEF08A!important;box-shadow:inset 0 0 0 2px #EAB308}
  .u40-pg{display:flex;gap:14px;align-items:flex-start;margin:10px 0}.u40-pg svg{flex:0 0 auto;filter:drop-shadow(0 2px 6px rgba(0,0,0,.12))}
  .u40-dl{position:relative;display:inline-flex}.u40-dl>.u40-dlm{display:none;position:absolute;right:0;top:110%;z-index:60;background:var(--card);border:1px solid var(--line);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.18);padding:4px;min-width:230px}
  .u40-dl.open>.u40-dlm{display:block}.u40-dlm button{display:block;width:100%;text-align:left;background:none;border:0;padding:7px 10px;border-radius:6px;cursor:pointer;color:var(--text,inherit);font:inherit;font-size:13px}.u40-dlm button:hover{background:var(--soft)}
  [data-theme="dark"] table.dgrid td,[data-theme="dark"] table.dgrid th{border-color:#3a3550}[data-theme="dark"] table.dgrid tbody tr:nth-child(even) td{background:rgba(255,255,255,.03)}
  [data-theme="dark"] dialog,[data-theme="dark"] .ux-pop,[data-theme="dark"] .colmenu,[data-theme="dark"] .u40-ctx,[data-theme="dark"] .u40-dlm{background:#1f1b2e;color:#ece9f5;border-color:#3a3550}
  [data-theme="dark"] .u40-note{background:#3a3418;border-color:#5c5224;color:#f3e7b3}[data-theme="dark"] #report td.u40-chg{background:#5c5224!important}`;
  document.head.appendChild(css);

  /* ---------- header ---------- */
  const acts = $('.top-actions');
  // 🧰 Tools menu: the recent-changes clock and the filter / split badges; a dot on the menu when a filter or a split is on
  function toolsMenu() {
    const m = $$('#r30Bar .r30-m').find(b => /Tools/.test(b.textContent)), dd = m && m.nextElementSibling; if (!m || !dd) return;
    ['#uxBell', '#scBadge', '#sfBadge'].forEach(s => { const b = $(s); if (b && b.parentElement !== dd) { b.classList.remove('light'); b.classList.add('ghost'); b.style.display = 'block'; b.style.width = '100%'; b.style.textAlign = 'left'; dd.appendChild(b); } });
    const on = ['#scBadge', '#sfBadge'].some(s => { const b = $(s); return b && !/: ?off/i.test(b.textContent); }); m.classList.toggle('u40-on', on); m.title = on ? 'A filter or a split is on' : '';
  }
  setInterval(toolsMenu, 1500); setTimeout(toolsMenu, 600);
  // Ctrl K (⌘ K): 🔍 Find
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { const f = $('#uxPal'); if (f) { e.preventDefault(); f.click(); } } });
  { const f = $('#uxPal'); if (f && !/Ctrl K/.test(f.title)) f.title = (f.title ? f.title + ' ' : '') + '(Ctrl K)'; }
  // a coloured dot before the save status
  function saveDot() { const s = $('#uxSaved'); if (!s) return; let d = s.previousElementSibling; if (!d || !d.classList.contains('u40-dot')) { d = document.createElement('span'); d.className = 'u40-dot'; s.before(d); }
    const t = s.textContent.toLowerCase(); d.className = 'u40-dot ' + (/sav(ing|e…)|uploading|…/.test(t) ? 'busy' : /fail|error|offline|not saved|unsaved/.test(t) ? 'bad' : t.trim() ? 'ok' : ''); d.title = s.textContent.trim() || 'Not saved yet'; d.style.display = S().data ? '' : 'none'; }
  setInterval(saveDot, 1000);
  // the layout of the sheet is kept for next time (density, rows a page, frozen columns and rows, stripes, types, wrapping, own scroll box)
  const GK = ['density', 'per', 'freeze', 'freezeRows', 'stripes', 'types', 'wrap', 'hlMissing', 'outliers', 'summary'];
  let gridKept = false;
  function keepGrid() { const g = S().grid; if (!g) return;
    if (!gridKept && S().data) { gridKept = true; const k = ls.get('grid', null);
      if (k) { const per = S().data.rows.length; GK.forEach(n => { if (k[n] !== undefined && !(n === 'per' && k.per === 'all' && per > 2000)) g[n] = k[n]; });
        const set = (id, v, chk) => { const e = document.getElementById(id); if (e) chk ? e.checked = !!v : e.value = String(v); };
        set('gridDensity', g.density); set('gridPer', g.per); set('gridFreeze', +g.freeze || 0); set('gridFreezeRows', g.freezeRows ?? 0); set('gridStripes', g.stripes, 1); set('gridTypes', g.types, 1); set('gridWrapText', g.wrap, 1);
        try { if (U().renderGrid && $('#preview')) U().renderGrid(); } catch (e) { /* the sheet draws later */ } } }
    if (gridKept) { const now = {}; GK.forEach(n => { now[n] = g[n]; }); ls.set('grid', now); } }
  setInterval(keepGrid, 1500);
  // 🌐 report language (labels of the tables and figures): English, Arabic or both
  if (acts && !$('#u40Lang')) {
    const b = document.createElement('select'); b.id = 'u40Lang'; b.className = 'btn light small'; b.title = 'Language of the labels in the report (tables, figures)'; b.style.width = 'auto';
    b.innerHTML = '<option value="en">🌐 EN</option><option value="ar">🌐 ع</option><option value="both">🌐 EN + ع</option>';
    // signed in on the website: the picker lives in the account (avatar) menu, as a row under the name; otherwise in the header
    const inMenu = () => { const m = document.querySelector('.cloud-user .cloud-menu'); if (!m || b.closest('.cloud-menu')) return !!m;
      const row = document.createElement('label'); row.className = 'u40-lang-row'; row.title = b.title;
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;margin:2px 0;font-weight:600;cursor:default';
      row.innerHTML = '<span style="white-space:nowrap">🌐 Language</span>'; b.className = 'u40-lang-menu'; b.style.cssText = 'width:auto;max-width:170px;padding:4px 8px;border-radius:8px;border:1px solid #cfd3e0;font:inherit;font-size:13px;background:#fff;color:#222';
      [...b.options].forEach(o => { o.textContent = { en: 'English', ar: 'العربية', both: 'English + العربية' }[o.value]; });
      row.appendChild(b); const who = m.querySelector('.cloud-who'); who ? who.after(row) : m.prepend(row); return true; };
    if (!inMenu()) { const th = $('#btnTheme'); th ? th.after(b) : acts.appendChild(b); const t = setInterval(() => { if (inMenu()) clearInterval(t); }, 1000); setTimeout(() => clearInterval(t), 15000); }
    b.onchange = () => { const o = document.getElementById('optLabelLang'); if (o) { o.value = b.value; o.dispatchEvent(new Event('change', { bubbles: true })); } if (S().cfg && S().cfg.options) S().cfg.options.labelLang = b.value; toast(b.value === 'en' ? 'Report labels in English' : b.value === 'ar' ? 'Report labels in Arabic' : 'Report labels in English and Arabic'); };
    setInterval(() => { const o = S().cfg && S().cfg.options; if (o && o.labelLang && b.value !== o.labelLang && document.activeElement !== b) b.value = o.labelLang; }, 1500);
  }
  // continue where you left off (the last project or file, its step)
  function remember() { const s = S(); if (!s.data) return; const title = (s.cfg && s.cfg.report && s.cfg.report.title) || (window.__PROJECT__ && window.__PROJECT__.name) || (s.file && s.file.name) || 'your data';
    ls.set('last', { t: Date.now(), step: s.step || 1, title: String(title).slice(0, 80), href: window.__PROJECT__ ? location.pathname : '', n: s.data.rows.length }); }
  setInterval(remember, 4000);
  function contCard() { const s = S(), c = $('#u40Cont'); if (s.data || window.__PROJECT__) { if (c) c.remove(); return; }
    const L = ls.get('last', null), start = $('#r28Start') || $('#drop'); if (!L || !start || c || Date.now() - L.t > 1000 * 3600 * 24 * 60) return;
    const restore = $('.restore-bar button.primary, .restore-bar button'), when = new Date(L.t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    if (!L.href && !restore) return;
    const d = document.createElement('div'); d.id = 'u40Cont';
    d.innerHTML = `<span style="font-size:22px">↩</span><div style="flex:1;min-width:220px"><b>Continue where you left off</b><div class="legend-note">${esc(L.title)} · ${L.n} rows · step ${L.step} · ${esc(when)}</div></div><button class="btn primary small" type="button" id="u40ContGo">Resume</button><button class="btn ghost small" type="button" id="u40ContNo">✕</button>`;
    start.before(d);
    $('#u40ContGo').onclick = () => { if (L.href) location.href = L.href; else if (restore) restore.click(); };
    $('#u40ContNo').onclick = () => { ls.set('last', null); d.remove(); };
  }
  setInterval(contCard, 1500);

  /* ---------- Analyse steps ---------- */
  // a thin step bar once the page scrolls
  window.addEventListener('scroll', () => { const st = $('#stepper'); if (st) st.classList.toggle('u40-thin', scrollY > 160); }, { passive: true });
  // badges on the steps after a new analysis: how many tables changed
  let lastSig = null, lastRes = null;
  const sigOf = r => (r && r.sections || []).map(s => JSON.stringify([s.title, s.head, s.rows])).join('\n');
  function changeBadges() { const r = S().result; if (!r || r === lastRes) return; lastRes = r;
    const now = (r.sections || []).map(s => JSON.stringify([s.title, s.head, s.rows])), prev = lastSig; lastSig = now;
    if (!prev) return; const n = now.filter((x, i) => x !== prev[i]).length + Math.abs(now.length - prev.length);
    const st = $('#stepper [data-go="12"] .lbl'); if (!st) return; let b = st.querySelector('.u40-badge'); if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'u40-badge'; st.appendChild(b); } b.textContent = n; b.title = `${n} table${n > 1 ? 's' : ''} changed since the last analysis`;
    clearTimeout(b._t); b._t = setTimeout(() => b.remove(), 60000); }
  setInterval(changeBadges, 1000);
  // the sheet: right-click a cell for quick actions
  let ctx = null;
  const closeCtx = () => { if (ctx) { ctx.remove(); ctx = null; } };
  document.addEventListener('click', e => { if (ctx && !ctx.contains(e.target)) closeCtx(); }); document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCtx(); });
  function cellOf(td) { const tr = td.closest('tr'), b = tr && tr.querySelector('[data-rchk]'), s = S(); if (!b || !s.data || td.classList.contains('rn')) return null;
    const g = s.grid, heads = s.data.headers.filter(h => !(g.hidden || []).includes(h)), ci = [...tr.cells].indexOf(td) - 1; if (ci < 0 || ci >= heads.length) return null;
    return { i: +b.dataset.rchk, h: heads[ci] }; }
  document.addEventListener('contextmenu', e => { const td = e.target.closest && e.target.closest('#preview tbody td'); if (!td || e.shiftKey) return; const c = cellOf(td); if (!c) return;
    e.preventDefault(); closeCtx(); const s = S(), g = s.grid, v = s.data.rows[c.i][c.h], vs = U().isMissing(v) ? '(blank)' : String(v).trim();
    ctx = document.createElement('div'); ctx.className = 'u40-ctx';
    ctx.innerHTML = `<div class="h">${esc(c.h)} · row ${c.i + 1}: <b>${esc(vs)}</b></div>
      <button data-a="asc">↑ Sort rows by ${esc(c.h)}, A→Z / low→high</button><button data-a="desc">↓ Sort rows by ${esc(c.h)}, Z→A / high→low</button>
      <button data-a="only">⏷ Show only rows where ${esc(c.h)} is “${esc(vs)}”</button><button data-a="not">⏷ Hide rows where ${esc(c.h)} is “${esc(vs)}”</button>${g.cf && g.cf[c.h] ? `<button data-a="clear">✕ Clear the filter of ${esc(c.h)}</button>` : ''}
      <button data-a="copy">⧉ Copy the value</button><button data-a="down">⤓ Fill this value down to the shown rows below</button><button data-a="blank">⌫ Empty this cell</button><button data-a="find">🔁 Find and replace in the sheet…</button>`;
    document.body.appendChild(ctx); const R = ctx.getBoundingClientRect(); ctx.style.left = Math.min(e.clientX, innerWidth - R.width - 8) + 'px'; ctx.style.top = Math.min(e.clientY, innerHeight - R.height - 8) + 'px';
    ctx.onclick = ev => { const a = ev.target.dataset && ev.target.dataset.a; if (!a) return; closeCtx();
      const all = [...new Set(s.data.rows.map(r => U().isMissing(r[c.h]) ? '(blank)' : String(r[c.h]).trim()))];
      if (a === 'asc' || a === 'desc') { g.sort = { col: c.h, dir: a === 'asc' ? 1 : -1 }; const th = document.querySelector(`#preview th[data-hsort="${CSS.escape(c.h)}"]`); g.sort = null; if (th) { th.click(); if (a === 'desc' && (!S().grid.sort || S().grid.sort.dir > 0)) th.click(); } }
      else if (a === 'only') { g.cf = g.cf || {}; g.cf[c.h] = { vals: [vs] }; U().renderGrid(); }
      else if (a === 'not') { g.cf = g.cf || {}; const cur = g.cf[c.h] && g.cf[c.h].vals ? g.cf[c.h].vals : all; g.cf[c.h] = { vals: cur.filter(x => x !== vs) }; U().renderGrid(); }
      else if (a === 'clear') { delete g.cf[c.h]; U().renderGrid(); }
      else if (a === 'copy') { navigator.clipboard && navigator.clipboard.writeText(vs === '(blank)' ? '' : vs); toast('Copied'); }
      else if (a === 'blank') U().editSheet(() => { s.data.rows[c.i][c.h] = ''; }, `Emptied ${c.h}, row ${c.i + 1}`), U().renderGrid();
      else if (a === 'down') { const shown = [...document.querySelectorAll('#preview tbody [data-rchk]')].map(x => +x.dataset.rchk), from = shown.indexOf(c.i), rest = shown.slice(from + 1);
        if (!rest.length) { toast('No shown rows below'); return; } U().editSheet(() => { rest.forEach(i => { s.data.rows[i][c.h] = v; }); }, `Filled ${c.h} down (${rest.length} rows)`); U().renderGrid(); toast(`${rest.length} cells filled — ↶ to undo`); }
      else if (a === 'find') findReplace(c.h, vs === '(blank)' ? '' : vs); };
  });
  // find and replace in the sheet: whole cells or parts, one column or all
  function findReplace(col, val) { let d = $('#u40Fr'); if (!d) { d = document.createElement('dialog'); d.id = 'u40Fr'; d.style.cssText = 'max-width:460px;width:94vw;border-radius:12px;border:1px solid var(--line);padding:0'; document.body.appendChild(d);
      d.addEventListener('click', e => { if (e.target === d) d.close(); }); }
    const heads = S().data.headers;
    d.innerHTML = `<div style="padding:14px 16px"><h3 style="margin:0 0 10px">🔁 Find and replace in the sheet</h3>
      <div class="row" style="gap:8px"><div style="flex:1"><label class="f">Find</label><input type="text" id="u40FrF" value="${esc(val || '')}" style="width:100%"></div><div style="flex:1"><label class="f">Replace with</label><input type="text" id="u40FrW" style="width:100%"></div></div>
      <div class="row" style="gap:8px;margin-top:8px"><div><label class="f">In</label><select id="u40FrC"><option value="">Every column</option>${heads.map(h => `<option${h === col ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select></div>
      <label class="check" style="margin:18px 0 0"><input type="checkbox" id="u40FrWhole" checked><span>Match whole cell</span></label><label class="check" style="margin:18px 0 0"><input type="checkbox" id="u40FrCase"><span>Match case</span></label></div>
      <p class="legend-note" id="u40FrN" style="margin:8px 0"></p><div class="row" style="gap:8px;justify-content:flex-end"><button class="btn ghost small" type="button" id="u40FrX">Close</button><button class="btn primary small" type="button" id="u40FrGo">Replace all</button></div></div>`;
    const q = () => ({ f: $('#u40FrF').value, w: $('#u40FrW').value, c: $('#u40FrC').value, whole: $('#u40FrWhole').checked, cs: $('#u40FrCase').checked });
    const hits = () => { const o = q(), rows = S().data.rows, cols = o.c ? [o.c] : heads, list = []; if (!o.f && o.whole === false) return list;
      const norm = x => o.cs ? x : x.toLowerCase(), F = norm(o.f);
      rows.forEach((r, i) => cols.forEach(h => { const v = r[h] == null ? '' : String(r[h]); if (o.whole ? norm(v.trim()) === F : F && norm(v).includes(F)) list.push([i, h]); })); return list; };
    const count = () => { const n = hits().length; $('#u40FrN').textContent = n ? `${n} cell${n > 1 ? 's' : ''} match` : 'No cell matches'; $('#u40FrGo').disabled = !n; };
    ['u40FrF', 'u40FrC', 'u40FrWhole', 'u40FrCase'].forEach(id => { $('#' + id).oninput = count; $('#' + id).onchange = count; }); count();
    $('#u40FrX').onclick = () => d.close();
    $('#u40FrGo').onclick = () => { const o = q(), list = hits(); if (!list.length) return; const re = new RegExp(o.f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), o.cs ? 'g' : 'gi');
      U().editSheet(() => { list.forEach(([i, h]) => { const r = S().data.rows[i], v = r[h] == null ? '' : String(r[h]); r[h] = o.whole ? o.w : v.replace(re, o.w); }); }, `Replaced “${o.f}” with “${o.w}” (${list.length} cells)`);
      U().renderGrid(); d.close(); toast(`${list.length} cell${list.length > 1 ? 's' : ''} replaced — ↶ to undo`); };
    d.showModal(); $('#u40FrF').focus(); }
  function frButton() { const bar = $('#gridCheck'); if (bar && !$('#u40FrBtn')) { const b = document.createElement('button'); b.className = 'btn ghost small'; b.id = 'u40FrBtn'; b.type = 'button'; b.textContent = '🔁 Find & replace'; b.title = 'Find and replace values in the sheet (also on a right click on a cell)'; b.onclick = () => S().data && findReplace('', ''); bar.after(b); } }
  setInterval(frButton, 1500);
  // step 11: a thumbnail of the page with its size, margins and text size
  const PAGES = { a4: [21, 29.7], letter: [21.59, 27.94], b5: [17.6, 25], a5: [14.8, 21], legal: [21.59, 35.56] }, MARG = { normal: 2.54, narrow: 1.27, wide: 3.18 };
  function pageThumb() { const sel = document.getElementById('optPageSize'); if (!sel) return; let box = $('#u40Page'); const o = (S().cfg && S().cfg.options) || {};
    const val = (id, k) => { const e = document.getElementById(id); return e ? e.value : o[k]; };
    const ps = val('optPageSize', 'pageSize') || 'a4', orient = val('optOrientation', 'orientation') === 'landscape';
    let [w, h] = ps === 'custom' ? [+val('optPageW', 'pageW') || 21, +val('optPageH', 'pageH') || 29.7] : PAGES[ps] || PAGES.a4; if (orient) [w, h] = [h, w];
    const pm = val('optPageMargin', 'pageMargin') || 'normal', m = pm === 'custom' ? ['optMarTop', 'optMarRight', 'optMarBottom', 'optMarLeft'].map(id => +val(id) || 2.54) : Array(4).fill(MARG[pm] || 2.54);
    const size = +val('optBodySize', 'bodySize') || 12, spacing = +val('optLineSpacing', 'lineSpacing') || 1.5, k = 150 / Math.max(w, h), W = w * k, H = h * k;
    const lineH = size * 0.0353 * spacing * 1.2 * k, lines = []; for (let y = m[0] * k + 14; y < H - m[2] * k - 4; y += Math.max(2.2, lineH)) lines.push(`<line x1="${m[3] * k}" x2="${W - m[1] * k - (lines.length % 5 === 4 ? 30 : 0)}" y1="${y}" y2="${y}" stroke="#B9B2CC" stroke-width="${Math.max(0.8, lineH * 0.45)}"/>`);
    const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff" stroke="#ccc"/><rect x="${m[3] * k}" y="${m[0] * k}" width="${W - (m[1] + m[3]) * k}" height="${H - (m[0] + m[2]) * k}" fill="none" stroke="#7B2FBE" stroke-dasharray="3 2" stroke-width=".8"/><rect x="${m[3] * k}" y="${m[0] * k}" width="${(W - (m[1] + m[3]) * k) * 0.6}" height="6" fill="#1C1648"/>${lines.join('')}</svg>`;
    const txt = `<div class="legend-note"><b>${ps === 'custom' ? 'Custom' : ps.toUpperCase()}${orient ? ' landscape' : ''}</b> · ${w} × ${h} cm<br>Margins ${m.map(x => +x.toFixed(2)).join(' / ')} cm (top / right / bottom / left)<br>Text ${size} pt, line spacing ${spacing}</div>`;
    if (!box) { box = document.createElement('div'); box.id = 'u40Page'; box.className = 'u40-pg'; const card = sel.closest('.card') || sel.parentElement; const anchor = card.querySelector('h2, h3'); anchor ? anchor.after(box) : card.prepend(box); }
    const html = svg + txt; if (box._h !== html) { box._h = html; box.innerHTML = html; } }
  document.addEventListener('change', e => { if (e.target.id && /^opt(Page|Mar|Body|Line|Orientation)/.test(e.target.id)) pageThumb(); }); document.addEventListener('input', e => { if (e.target.id && /^opt(Page|Mar)/.test(e.target.id)) pageThumb(); });
  setInterval(() => { if (S().step === 11) pageThumb(); }, 1500);

  /* ---------- report ---------- */
  const repBar = () => $('.ux-repbar') || $('#report .exp-bar');
  function addRepTools() { const bar = repBar(); if (!bar || $('#u40Read')) return;
    const mk = (id, t, tip, fn) => { const b = document.createElement('button'); b.className = 'btn ghost small'; b.id = id; b.type = 'button'; b.textContent = t; b.title = tip; b.onclick = fn; bar.appendChild(b); return b; };
    mk('u40TocBtn', '☰ Outline', 'A list of the report beside it, to jump to any table or figure', () => { document.body.classList.toggle('u40-tocon'); ls.set('toc', document.body.classList.contains('u40-tocon')); toc(); });
    mk('u40Hover', '🖱 Tools on hover', 'Show the buttons of each table only when the pointer is over it', () => { document.body.classList.toggle('u40-hover'); ls.set('hover', document.body.classList.contains('u40-hover')); });
    mk('u40Chg', '🟨 Changes', 'Mark the numbers that changed since the report before', () => { showChg = !showChg; $('#u40Chg').classList.toggle('primary', showChg); markChanges(); });
    mk('u40Sig', '★ Significant results', 'Every significant result of the report, with its sentence', sigPanel);
    mk('u40Read', '📖 Reading mode', 'Only the text, tables and figures — no buttons (Esc to leave)', () => { document.body.classList.toggle('u40-read'); $('#u40Read').textContent = document.body.classList.contains('u40-read') ? '✕ Leave reading mode' : '📖 Reading mode'; });
    if (ls.get('toc', false)) document.body.classList.add('u40-tocon'); if (ls.get('hover', false)) document.body.classList.add('u40-hover'); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('u40-read')) { document.body.classList.remove('u40-read'); const b = $('#u40Read'); if (b) b.textContent = '📖 Reading mode'; } });
  // the outline: headings, tables and figures, with the one in view marked
  function toc() { const rep = $('#report'), on = S().step === 12 && rep && rep.offsetParent; let t = $('#u40Toc'); if (!on) { if (t) t.style.display = 'none'; return; }
    if (!t) { t = document.createElement('nav'); t.id = 'u40Toc'; t.setAttribute('aria-label', 'Report outline'); document.body.appendChild(t); } t.style.display = '';
    const items = []; rep.querySelectorAll(':scope > .report-sec').forEach((sec, i) => { const h = sec.querySelector('h3'), cap = sec.querySelector('.cap'), inp = cap && cap.querySelector('input.fcap');
      const label = h ? h.textContent.trim() : cap ? (cap.firstChild ? cap.firstChild.textContent.trim() : '') + ' ' + (inp ? inp.value : cap.textContent.trim()) : ''; if (!label.trim()) return; sec.dataset.u40 = i;
      const si = secIdx(sec);
      items.push(si === null ? `<a href="#" data-u40go="${i}" class="${h ? '' : 't'}" title="${esc(label)}">${esc(label.replace(/\s+/g, ' ').slice(0, 60))}</a>`
        : `<div class="u40-mv" draggable="true" data-u40si="${si}"><a href="#" data-u40go="${i}" class="t" title="${esc(label)} — drag to move it">${esc(label.replace(/\s+/g, ' ').slice(0, 60))}</a><button type="button" data-u40mv="${si}|-1" title="Move up">↑</button><button type="button" data-u40mv="${si}|1" title="Move down">↓</button></div>`); });
    const ord = S().cfg && S().cfg.org && S().cfg.org.secOrder;
    const html = `<div class="h">☰ Outline <button class="btn ghost small" type="button" data-u40x="1" title="Close">✕</button></div><div class="legend-note" style="margin:0 0 4px">Drag a table or use ↑ ↓ to change the order: the report, the Word file and the numbers follow.${ord && ord.length ? ' <a href="#" data-u40reset="1">↺ Analysis order</a>' : ''}</div>${items.join('')}`; if (t._h !== html) { t._h = html; t.innerHTML = html; }
    const mid = innerHeight * 0.3; let cur = null; rep.querySelectorAll(':scope > .report-sec[data-u40]').forEach(s => { if (s.getBoundingClientRect().top < mid) cur = s.dataset.u40; });
    t.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.u40go === cur)); }
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-u40go]'); if (a) { e.preventDefault(); const s = document.querySelector(`#report .report-sec[data-u40="${a.dataset.u40go}"]`); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    if (e.target.closest && e.target.closest('[data-u40x]')) { document.body.classList.remove('u40-tocon'); ls.set('toc', false); } });
  window.addEventListener('scroll', () => { if ($('#u40Toc')) toc(); }, { passive: true });
  // the order of the report: the index of a report block in the result
  function secIdx(sec) { const b = sec.querySelector('[data-locksec],[data-copytbl],[data-reopen],[data-comment]'); if (b) { const d = b.dataset, v = d.locksec ?? d.copytbl ?? d.reopen ?? d.comment; if (v !== undefined && /^\d+$/.test(v)) return +v; }
    const f = sec.querySelector('[data-fnote],[data-fcap]'); if (f) { const v = (f.dataset.fnote || f.dataset.fcap || '').split(':')[0]; if (/^\d+$/.test(v)) return +v; } return null; }
  function moveSec(from, to) { const r = S().result; if (!r || from === to || to < 0 || to >= r.sections.length) return; U().syncEdits();
    const [x] = r.sections.splice(from, 1); r.sections.splice(to, 0, x); const cfg = S().cfg; cfg.org = cfg.org || {}; cfg.org.secOrder = r.sections.map(U().secKeyOf);
    U().renderReport(); toc(); toast('Moved — the table and figure numbers follow the new order'); }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-u40mv]'); if (b) { e.preventDefault(); const [i, d] = b.dataset.u40mv.split('|').map(Number); moveSec(i, i + d); return; }
    if (e.target.closest && e.target.closest('[data-u40reset]')) { e.preventDefault(); delete S().cfg.org.secOrder; U().runAnalysis(); toast('Back to the order of the analysis'); } });
  document.addEventListener('dragstart', e => { const m = e.target.closest && e.target.closest('[data-u40si]'); if (m) { e.dataTransfer.setData('text/u40sec', m.dataset.u40si); e.dataTransfer.effectAllowed = 'move'; } });
  document.addEventListener('dragover', e => { const m = e.target.closest && e.target.closest('[data-u40si]'); if (m && [...e.dataTransfer.types].includes('text/u40sec')) { e.preventDefault(); $$('.u40-mv.drop').forEach(x => x.classList.remove('drop')); m.classList.add('drop'); } });
  document.addEventListener('drop', e => { const m = e.target.closest && e.target.closest('[data-u40si]'); const v = e.dataTransfer.getData('text/u40sec'); $$('.u40-mv.drop').forEach(x => x.classList.remove('drop')); if (!m || v === '') return; e.preventDefault(); moveSec(+v, +m.dataset.u40si); });
  // what changed: numbers of the tables compared with the report before
  let showChg = false, prevCells = null, curCells = null, cellRes = null;
  function markChanges() { const r = S().result; if (!r) return;
    if (r !== cellRes) { cellRes = r; prevCells = curCells; curCells = (r.sections || []).map(s => (s.rows || []).map(row => (Array.isArray(row) ? row : row && row.cells || []).map(c => (c && typeof c === 'object' ? String(c.t ?? c.text ?? c.v ?? JSON.stringify(c)) : String(c ?? ''))))); }
    $$('#report td.u40-chg').forEach(td => td.classList.remove('u40-chg')); if (!showChg || !prevCells) return; let n = 0;
    $$('#report [data-copytbl]').forEach(b => { const i = +b.dataset.copytbl, sec = b.closest('.report-sec'), tb = sec && sec.querySelector('table'), P = prevCells[i], C = curCells[i]; if (!tb || !P || !C) return;
      [...tb.tBodies[0] ? tb.tBodies[0].rows : []].forEach((tr, ri) => [...tr.cells].forEach((td, ci) => { const a = P[ri] && P[ri][ci], c = C[ri] && C[ri][ci]; if (a !== undefined && c !== undefined && a !== c) { td.classList.add('u40-chg'); td.title = 'Before: ' + a; n++; } })); });
    if (showChg && !n) toast(prevCells ? 'No number changed since the report before' : 'Change an option first: the numbers that change are then marked'); }
  setInterval(() => { if (S().step === 12) { addRepTools(); toc(); if (showChg) markChanges(); else if (S().result !== cellRes) markChanges(); notes(); dlMenu(); } else { const t = $('#u40Toc'); if (t) t.style.display = 'none'; } }, 1200);
  // significant results: the P values at or under the significance level, with the sentence of the comment
  function sigPanel() { const r = S().result, o = (S().cfg && S().cfg.options) || {}, a = +o.alpha || 0.05; if (!r) return; const rows = [];
    $$('#report [data-copytbl]').forEach(btn => { const i = +btn.dataset.copytbl, s = (r.sections || [])[i], sec = btn.closest('.report-sec'), tb = sec && sec.querySelector('table'); if (!s || !tb) return;
      const heads = [...tb.querySelectorAll('thead tr:last-child th, thead tr:last-child td')].map(x => x.textContent.trim()); let pc = heads.findIndex(h => /^p\b|p.?value/i.test(h)); if (pc < 0) return;
      const off = heads.length - (tb.querySelector('thead tr:last-child') ? tb.querySelector('thead tr:last-child').cells.length : heads.length); const sents = String(s.comment || '').split(/(?<=[.!?])\s+/); let label = '';
      [...(tb.tBodies[0] || { rows: [] }).rows].forEach(tr => { const cells = [...tr.cells].map(c => c.textContent.trim()); if (cells[0]) label = cells[0]; const pv = cells[cells.length - (heads.length - pc) - off] || cells[pc];
        if (!pv) return; const lt = /^[<≤]/.test(pv), num = parseFloat(pv.replace(/^[<≤=\s]+/, '').replace(/[^\d.]/g, '').replace(/^\./, '0.')); if (!isFinite(num) || !(lt ? num <= a : num <= a)) return;
        const key = String(label).toLowerCase().split(/[ (,]/)[0]; rows.push({ i, t: s.title, name: label, p: pv, sent: sents.find(x => key && x.toLowerCase().includes(key)) || '' }); }); });
    let d = $('#u40SigD'); if (!d) { d = document.createElement('dialog'); d.id = 'u40SigD'; d.style.cssText = 'max-width:760px;width:94vw;border-radius:12px;border:1px solid var(--line);padding:0'; document.body.appendChild(d); d.addEventListener('click', e => { if (e.target === d) d.close(); }); }
    d.innerHTML = `<div style="padding:14px 16px"><div class="row"><h3 style="margin:0;flex:1">★ Significant results (P ≤ ${a})</h3><button class="btn ghost small" type="button" onclick="this.closest('dialog').close()">Close</button></div>
      ${rows.length ? `<table class="t" style="margin-top:10px"><thead><tr><th>Table</th><th>Row</th><th>P</th><th>In the comment</th></tr></thead><tbody>${rows.map(x => `<tr><td><a href="#" data-u40go="${x.i}" onclick="this.closest('dialog').close()">${esc(x.t)}</a></td><td>${esc(x.name)}</td><td><b>${esc(x.p)}</b></td><td>${x.sent ? esc(x.sent) : '<span class="legend-note">— not named in the comment: check it</span>'}</td></tr>`).join('')}</tbody></table>` : '<p class="legend-note">No significant result in the tables.</p>'}</div>`;
    d.showModal(); }
  // notes beside tables (only for you: kept with the project, never in the Word file)
  function notes() { const cfg = S().cfg; if (!cfg) return; cfg.u40Notes = cfg.u40Notes || {};
    $$('#report [data-copytbl]').forEach(b => { const sec = b.closest('.report-sec'), i = b.dataset.copytbl, inp = sec && sec.querySelector('input.fcap'), key = inp ? inp.value : 't' + i; if (!sec || sec.querySelector('[data-u40nb]')) return;
      const nb = document.createElement('button'); nb.className = 'btn ghost small'; nb.type = 'button'; nb.dataset.u40nb = i; nb.textContent = cfg.u40Notes[key] ? '📝 Note •' : '📝 Note'; nb.title = 'A note for yourself or your supervisor about this table (not in the Word file)'; b.before(nb, ' ');
      const show = () => { let n = sec.querySelector('.u40-note'); if (!n) { n = document.createElement('div'); n.className = 'u40-note'; n.innerHTML = '<b>📝 Note</b> <span class="legend-note">— only here, not in the Word file</span><textarea></textarea>'; b.parentElement.after(n);
          const ta = n.querySelector('textarea'); ta.value = cfg.u40Notes[key] || ''; ta.oninput = () => { if (ta.value.trim()) cfg.u40Notes[key] = ta.value; else delete cfg.u40Notes[key]; nb.textContent = ta.value.trim() ? '📝 Note •' : '📝 Note'; }; ta.focus(); } else n.remove(); };
      nb.onclick = show; if (cfg.u40Notes[key]) show(); }); }
  // one download menu beside ⬇ Word: Word, PDF, Excel tables, figures, everything
  function dlMenu() { const w = $('#uxWord'); if (!w || w.closest('.u40-dl')) return; const wrap = document.createElement('span'); wrap.className = 'u40-dl'; w.before(wrap); wrap.appendChild(w);
    const c = document.createElement('button'); c.className = w.className; c.type = 'button'; c.textContent = '▾'; c.title = 'More ways to download'; c.style.marginLeft = '-2px'; wrap.appendChild(c);
    const m = document.createElement('div'); m.className = 'u40-dlm'; wrap.appendChild(m);
    const find = re => $$('button, a').find(b => !b.closest('.u40-dl') && re.test(b.textContent.trim()) && !b.closest('#report .report-sec'));
    const items = [['📄 Word report (.docx)', () => w.click()], ['🖨 PDF (print the report)', () => { const b = find(/^(⬇ )?PDF|Print/i); if (b) b.click(); else { U().go(12); setTimeout(() => print(), 400); } }],
      ['📊 Tables as Excel', () => { const b = find(/tables.*(excel|xlsx)|excel.*tables/i); b ? b.click() : toast('Open 📁 Project → Export for Excel tables'); }],
      ['🖼 Figures (images)', () => { const b = find(/figures.*(zip|images|png)|all figures/i); b ? b.click() : toast('Open 📁 Project → Export for the figures'); }],
      ['📦 Everything (package)', () => { const b = find(/package|everything|share pack/i); b ? b.click() : toast('Open 📁 Project → Export for the package'); }]];
    items.forEach(([t, fn]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { wrap.classList.remove('open'); fn(); }; m.appendChild(b); });
    c.onclick = e => { e.stopPropagation(); wrap.classList.toggle('open'); }; document.addEventListener('click', e => { if (!wrap.contains(e.target)) wrap.classList.remove('open'); }); }
  setTimeout(dlMenu, 800);
  window.EasyUX40 = { findReplace, toc, sigPanel, pageThumb };
})();
