/* Prof Easy Stat — round 25: the header on one row (📁 Project ▾ holds new, open, save, projects, update the data, exports) and ☰ More arranged as menus (folding groups). */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), U = () => window.EasyUI;
  const css = document.createElement('style');
  css.textContent = `.r25-file{position:relative}.r25-file .ux-menu{left:0;right:auto;width:auto;min-width:240px;grid-template-columns:1fr!important}
  @media (min-width:1150px){.top-actions:has(.r25-file) > .btn .tl{display:inline!important}.top-actions:has(.r25-file) .sc-badge .sv{display:inline-block!important}}
  .ux-menu .r25-mh{grid-column:1/-1;display:flex;align-items:center;gap:6px;width:100%;text-align:left;background:var(--lav,#f3eefc);color:var(--ink);border:0;border-radius:8px;padding:8px 10px;margin-top:4px;font-weight:700;cursor:pointer}
  .ux-menu .r25-mh .r25-n{font-weight:400;color:var(--muted);font-size:12px}.ux-menu .r25-mh .r25-ar{margin-left:auto;transition:transform .15s}.ux-menu .r25-mh.on .r25-ar{transform:rotate(90deg)}
  .ux-menu:not(.r25-q) [data-r25g]:not(.r25-on){display:none!important}.ux-menu [data-r25g]{margin-left:8px;width:calc(100% - 8px)}
  .ux-menu.r25-q .r25-mh{display:none}`;
  document.head.appendChild(css);

  // ☰ More: its tools in groups (each a folding menu); the search box still finds any of them
  const GROUPS = [
    ['data', '📂 Data', /dataset|lock|outlier|detective|select cases|split file|tidy the column|merge a colleague|add rows|paste a table|data checks|generate \/ change|variable sets|what these data look like|compare with another dataset|variable templates/],
    ['analysis', '📊 Analysis and report', /analyses at a glance|settings templates|batch report|reports from these data|analysis log|make my report|how the test was chosen|sample-size|sample size|roc cut-off|live report|suggested changes|examiner|export|audit log|house style|setup|print this screen|compare with another project|history of the settings|autosaved/],
    ['project', '🗂 Project management', /dashboard|what's left|what’s left|task board|milestones|timeline|notebook|this week|time log|people|discussions|read-only|checklist|your name|auto-save|storage|diagnostic file|recent actions|try without risk|sandbox/],
    ['help', '🎓 Help and learning', /first study|tour|course|help centre|guided first|guess the test|show me how|questions people ask|what’s new|what's new|tips again|shortcuts|show the app for/],
    ['display', '🎨 Display and setup', /display settings|interface colour|arrange the header|install as an app|easier view/],
    ['other', '🧰 Other tools', null]];
  const classify = n => { const t = ((n.textContent || '') + ' ' + (n.title || '')).toLowerCase(); for (const [k, , re] of GROUPS) if (re && re.test(t)) return k; return 'other'; };
  let mo = null, busy = false;
  function arrangeMore() { const menu = $('.ux-menu:not(.r25-fmenu)'); if (!menu || busy) return; busy = true;
    try { const open = new Set((menu.dataset.r25open || '').split(' ').filter(Boolean)), heads = {};
      GROUPS.forEach(([k, lab]) => { let h = menu.querySelector(`:scope > [data-r25h="${k}"]`); if (!h) { h = document.createElement('button'); h.type = 'button'; h.className = 'r25-mh'; h.dataset.r25h = k; h.setAttribute('aria-expanded', 'false'); h.innerHTML = `${lab} <span class="r25-n"></span><span class="r25-ar">▸</span>`; } heads[k] = h; });
      const items = [...menu.children].filter(c => !c.classList.contains('ux-msearch') && !c.dataset.r25h);
      items.forEach(c => { if (!c.dataset.r25g) c.dataset.r25g = classify(c); c.classList.toggle('r25-on', open.has(c.dataset.r25g)); });
      if (mo) mo.disconnect();
      GROUPS.forEach(([k]) => { const its = items.filter(c => c.dataset.r25g === k), h = heads[k]; if (!its.length) { h.remove(); return; } h.querySelector('.r25-n').textContent = `(${its.length})`; h.classList.toggle('on', open.has(k)); h.setAttribute('aria-expanded', String(open.has(k))); menu.appendChild(h); its.forEach(c => menu.appendChild(c)); });
      if (mo) mo.observe(menu, { childList: true }); } finally { busy = false; } }
  function wireMore() { const menu = $('.ux-menu:not(.r25-fmenu)'); if (!menu || menu.dataset.r25w) return; menu.dataset.r25w = 1;
    menu.addEventListener('click', e => { const h = e.target.closest('.r25-mh'); if (!h) return; e.stopPropagation(); const open = new Set((menu.dataset.r25open || '').split(' ').filter(Boolean)), k = h.dataset.r25h;
      if (open.has(k)) open.delete(k); else open.add(k); menu.dataset.r25open = [...open].join(' '); arrangeMore(); });
    // searching: every group open, only the matching tools shown (by the search of the menu)
    const sin = menu.querySelector('.ux-msearch input'); if (sin) sin.addEventListener('input', () => menu.classList.toggle('r25-q', !!sin.value.trim()));
    let t = 0; mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(arrangeMore, 30); }); mo.observe(menu, { childList: true }); arrangeMore(); }

  // the header: 📁 Project ▾ (unless the header was arranged by hand)
  function projectMenu() { const top = $('.top-actions'); if (!top || $('.r25-file')) return; let custom = null; try { custom = localStorage.getItem('u15.header'); } catch (e) { /* storage blocked */ } if (custom) return;
    const ids = ['#btnNew', () => $('#projFile') && $('#projFile').closest('label'), '#btnSaveProj', '#orgProjects', '#btnReloadTop', '#uxExport'];
    const nodes = ids.map(q => typeof q === 'function' ? q() : $(q)).filter(n => n && n.closest('.top-actions') === top); if (nodes.length < 2) return;
    const wrap = document.createElement('div'); wrap.className = 'r25-file'; wrap.id = 'r25File';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn light small'; b.id = 'r25FileBtn'; b.innerHTML = '📁 <span class="tl">Project</span> ▾'; b.title = 'New, open, save, your projects, update the data, exports'; b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
    const m = document.createElement('div'); m.className = 'ux-menu r25-fmenu'; m.setAttribute('role', 'menu'); nodes.forEach(n => m.appendChild(n)); wrap.append(b, m);
    const word = $('#uxWord'); if (word && word.parentNode === top) word.after(wrap); else top.prepend(wrap);
    const close = () => { m.classList.remove('open'); b.setAttribute('aria-expanded', 'false'); };
    b.onclick = e => { e.stopPropagation(); document.querySelectorAll('.ux-menu.open').forEach(x => { if (x !== m) x.classList.remove('open'); }); const o = m.classList.toggle('open'); b.setAttribute('aria-expanded', String(o)); };
    m.addEventListener('click', e => { if (e.target.closest('.btn')) setTimeout(close, 0); });
    document.addEventListener('click', e => { if (!wrap.contains(e.target)) close(); }, true); document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); }); }

  const run = () => { projectMenu(); wireMore(); arrangeMore(); };
  setTimeout(run, 1200); setTimeout(run, 3500);
  window.EasyR25 = { arrangeMore, classify, GROUPS };
  void U;
})();
