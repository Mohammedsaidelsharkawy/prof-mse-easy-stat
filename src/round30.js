/* ProfEasyStat — round 30: the header as a menu bar.
   1. The logo and the name are one link to the home page (on the site: your home page; in the file: the start of the app).
   2. A menu bar beside the logo when the header has room (else under it): 📁 Project · 📂 Data · 📊 Analysis & report · 🗂 Manage · 🎓 Help · 🎨 Display.
      The tools of "☰ More" move into these menus (in the same groups), and tools added later follow them.
   3. 📁 Project holds every way to keep the work: online (☁ My projects, save with a note, privacy — on the site)
      and on this computer (new, open a file, save to a file, projects in this browser, update the data), exports and recent projects.
   Nothing here changes an analysis or a report. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const U = () => window.EasyUI;
  const head = $('header.top'), topIn = $('.top-in');
  if (!head || !topIn) return;

  const css = document.createElement('style');
  css.textContent = `
  #r30Home{display:flex;align-items:center;gap:10px;color:inherit;text-decoration:none;flex-shrink:0;border-radius:12px;padding:2px 8px 2px 2px;transition:background .15s}
  #r30Home:hover{background:rgba(255,255,255,.08)}#r30Home:focus-visible{outline:2px solid #C9A2EC;outline-offset:2px}
  #r30Home .logo{width:42px;height:42px;border-radius:11px;padding:2px;box-shadow:0 0 0 2px rgba(201,162,236,.45),0 4px 12px rgba(0,0,0,.25)}
  #r30Home .brand h1{font-size:20px;font-weight:800;letter-spacing:-.2px;line-height:1;margin:0}
  #r30Home .brand h1 span{color:#C9A2EC}
  #r30Bar{max-width:1920px;margin:0 auto;display:flex;align-items:center;gap:2px;padding:0 clamp(12px,2vw,28px) 6px;overflow-x:auto;scrollbar-width:none;border-top:1px solid rgba(255,255,255,.08)}
  #r30Bar::-webkit-scrollbar{display:none}
  .r30-m{background:none;border:0;color:rgba(255,255,255,.86);font:inherit;font-size:13.5px;font-weight:600;padding:7px 11px;margin-top:5px;border-radius:8px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:6px}
  .r30-m[hidden]{display:none}.r30-m:hover,.r30-m[aria-expanded="true"]{background:rgba(255,255,255,.13);color:#fff}
  .r30-m .r30-ar{font-size:10px;opacity:.7}
  .r30-dd{position:fixed;z-index:9000;min-width:270px;max-width:min(380px,calc(100vw - 16px));max-height:calc(100vh - 130px);overflow:auto;background:var(--card,#fff);color:var(--ink,#1c1648);border:1px solid var(--line,#e5e7eb);border-radius:12px;box-shadow:0 16px 38px rgba(0,0,0,.24);padding:6px;display:none}
  .r30-dd.open{display:block}
  .r30-dd > .btn,.r30-dd > label.btn,.r30-dd > a.btn,.r30-dd > button,.r30-dd > a{display:flex!important;align-items:center;gap:6px;width:100%;justify-content:flex-start;text-align:left;background:none;border:0;box-shadow:none;color:var(--ink,#1c1648);padding:8px 10px;border-radius:8px;font:inherit;font-size:13.5px;font-weight:500;margin:0;cursor:pointer;text-decoration:none;min-height:34px}
  .r30-dd > .btn:hover,.r30-dd > label.btn:hover,.r30-dd > a:hover,.r30-dd > button:hover{background:var(--lav,#f3eefc)}
  .r30-dd > .btn.primary{background:var(--lav,#f3eefc);font-weight:700}
  .r30-dd .tl{display:inline!important}
  .r30-dd select{width:calc(100% - 12px);margin:4px 6px}
  .r30-dd .ux-recent{padding:0 4px}
  .r30-h{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#6b7280);padding:10px 10px 4px}
  .r30-h:first-child{padding-top:4px}
  .r30-sep{height:1px;background:var(--line,#e5e7eb);margin:6px 4px}
  .ux-more{display:none!important}
  header.r30-in #r30Bar{margin:0;padding:0;border-top:0;max-width:none;flex:0 1 auto;min-width:0}
  header.r30-in .r30-m{margin-top:0;padding:7px 8px;font-size:13px;gap:5px}header.r30-in .r30-m .r30-ar{display:none}
  header.r30-in .top-actions > .btn:not(.ux-word) .tl,header.r30-in .top-actions > label.btn .tl{display:none}
  header.r30-in .cloud-status{font-size:0}header.r30-in .cloud-status::before{font-size:12px}
  @media (max-width:640px){#r30Home .brand h1{font-size:17px}#r30Home .logo{width:36px;height:36px}.r30-m{font-size:13px;padding:6px 9px}}`;
  document.head.appendChild(css);

  /* ---------- 1. the logo and the name: a link to the home page ---------- */
  (function homeLink() {
    const logo = topIn.querySelector('.logo'), brand = topIn.querySelector('.brand'); if (!logo || !brand || $('#r30Home')) return;
    const home = window.EasyCloud && window.EasyCloud.urls && window.EasyCloud.urls.home;
    const a = document.createElement('a'); a.id = 'r30Home'; a.href = home || '#'; a.title = home ? 'Home' : 'Back to the start of the app'; a.setAttribute('aria-label', 'ProfEasyStat — home');
    logo.before(a); a.append(logo, brand);
    if (!home) a.addEventListener('click', e => { e.preventDefault(); if (U() && U().go) U().go(1); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  })();

  /* ---------- 2. the menu bar ---------- */
  const MENUS = [
    ['file', '📁 Project', 'New, open and save — online and on this computer — exports and recent projects'],
    ['data', '📂 Data', 'Dataset versions, checks, select cases, split file, merge, variable sets…'],
    ['analysis', '📊 Analysis & report', 'Settings templates, batch reports, house style, history, ROC, sample size…'],
    ['project', '🗂 Manage', 'Dashboard, checklist, tasks, milestones, notebook, people, storage…'],
    ['help', '🎓 Help', 'Tour, course, help centre, shortcuts, what is new'],
    ['display', '🎨 Display', 'Text size, contrast, colours, easier view, install as an app'],
    ['other', '🧰 Tools', 'Other tools']];
  const bar = document.createElement('nav'); bar.id = 'r30Bar'; bar.setAttribute('aria-label', 'Menus');
  const dds = {};
  MENUS.forEach(([k, lab, title]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'r30-m'; b.dataset.r30 = k; b.title = title; b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
    b.innerHTML = `${lab} <span class="r30-ar">▾</span>`;
    const d = document.createElement('div'); d.className = 'r30-dd'; d.dataset.r30 = k; d.setAttribute('role', 'menu'); d.setAttribute('aria-label', lab.replace(/^\S+\s/, ''));
    dds[k] = d; bar.append(b, d);
  });
  topIn.after(bar);

  /* the menus sit beside the logo, in the header's one row, when the row has room; otherwise they take a row of their own */
  const actions = topIn.querySelector('.top-actions');
  const toRow = () => { head.classList.remove('r30-in'); if (bar.parentNode !== head || bar.previousElementSibling !== topIn) topIn.after(bar); };
  function fits() {
    const mid = r => r.top + r.height / 2, h = ($('#r30Home') || topIn.firstElementChild).getBoundingClientRect(), b = bar.getBoundingClientRect();
    if (Math.abs(mid(b) - mid(h)) > 12 || bar.scrollWidth > bar.clientWidth + 1 || topIn.scrollWidth > topIn.clientWidth + 1) return false;
    if (!actions || !actions.offsetParent) return true;
    const a = actions.getBoundingClientRect(), kids = [...actions.children].filter(c => c.offsetParent);
    return Math.abs(mid(a) - mid(h)) <= 12 && kids.every(c => Math.abs(mid(c.getBoundingClientRect()) - mid(a)) <= 12);
  }
  function place() {
    const anyOpen = Object.values(dds).some(d => d.classList.contains('open')); if (anyOpen) return;
    const st = $('#cloudStatus'); if (st) st.title = st.textContent.trim();
    if (innerWidth < 1100) { toRow(); return; }
    head.classList.add('r30-in'); ($('#r30Home') || topIn.querySelector('.brand') || topIn.firstElementChild).after(bar);
    if (!fits()) toRow();
  }
  let placeT = 0; const placeSoon = () => { clearTimeout(placeT); placeT = setTimeout(place, 120); };
  addEventListener('resize', placeSoon);
  if (actions) new MutationObserver(placeSoon).observe(actions, { childList: true, subtree: true, characterData: true });

  const closeAll = () => { Object.values(dds).forEach(d => d.classList.remove('open')); $$('.r30-m').forEach(b => b.setAttribute('aria-expanded', 'false')); };
  let hoverAt = 0;
  function open(k, fromClick) { const d = dds[k], b = bar.querySelector(`.r30-m[data-r30="${k}"]`); if (!d || !b) return; const was = d.classList.contains('open');
    if (was && fromClick && Date.now() - hoverAt < 700) return; // just opened by the mouse passing over it: the click keeps it open
    closeAll(); if (was) return;
    document.querySelectorAll('.ux-menu.open, .ux-pop.open').forEach(x => x.classList.remove('open'));
    d.classList.add('open'); b.setAttribute('aria-expanded', 'true');
    const r = b.getBoundingClientRect(), w = d.offsetWidth; d.style.top = Math.round(r.bottom + 4) + 'px'; d.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - w - 8))) + 'px'; }
  bar.addEventListener('click', e => { const b = e.target.closest('.r30-m'); if (b) { e.stopPropagation(); open(b.dataset.r30, true); return; }
    const it = e.target.closest('.r30-dd > .btn, .r30-dd > button, .r30-dd > a'); if (it && !it.matches('label')) setTimeout(closeAll, 0); });
  // hovering across the bar while a menu is open moves to the next menu, as in a desktop app
  bar.addEventListener('mouseover', e => { const b = e.target.closest('.r30-m'); if (!b || !Object.values(dds).some(d => d.classList.contains('open')) || dds[b.dataset.r30].classList.contains('open')) return; open(b.dataset.r30); hoverAt = Date.now(); });
  document.addEventListener('click', e => { if (!bar.contains(e.target)) closeAll(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
  addEventListener('resize', closeAll); addEventListener('scroll', () => { if (Object.values(dds).some(d => d.classList.contains('open'))) closeAll(); }, { passive: true });

  /* ---------- 3. 📁 Project ---------- */
  const H = t => { const h = document.createElement('div'); h.className = 'r30-h'; h.textContent = t; return h; };
  const relabel = (n, t, title) => { if (!n) return n; const s = n.querySelector('.tl'); if (s) s.textContent = t; if (title) n.title = title; n.setAttribute('aria-label', t); return n; };
  function fillProject() {
    const d = dds.file; if (d.dataset.done) return; d.dataset.done = 1;
    const online = $('#cloudProjectItems');
    if (online) { d.appendChild(H('Online — your account')); [...online.children].forEach(n => d.appendChild(n)); online.remove(); }
    d.appendChild(H(online ? 'On this computer' : 'Your project'));
    [$('#btnNew'), $('#projFile') && $('#projFile').closest('label'), $('#btnSaveProj'), $('#orgProjects'), $('#btnReloadTop')].forEach(n => { if (n) d.appendChild(n); });
    relabel($('#projFile') && $('#projFile').closest('label'), 'Open a project file', 'Open a project saved as a file: data, settings and edited text');
    relabel($('#btnSaveProj'), 'Save to a file', 'Save everything — the data, all settings and the text edited in step 12 — in one file on this computer');
    relabel($('#orgProjects'), 'Projects in this browser', 'A dashboard of every study kept in this browser, with tags and an archive');
    const ex = $('#uxExport'); if (ex) { d.appendChild(H('Export')); d.appendChild(ex); }
    const rec = $('#uxRecent'); if (rec) { const h = H('Recent'); h.id = 'r30RecentH'; d.append(h, rec); const upd = () => { h.hidden = !rec.textContent.trim(); }; upd(); new MutationObserver(upd).observe(rec, { childList: true, subtree: true, characterData: true }); }
  }

  /* ---------- the tools of ☰ More go to their menus, now and when added later ---------- */
  // which menu a tool belongs to, by its label (tools added later by other modules land in the right menu too)
  const GROUPS = [
    ['data', /dataset|lock|outlier|detective|select cases|split file|tidy the column|merge a colleague|add rows|paste a table|data checks|generate \/ change|variable sets|what these data look like|compare with another dataset|variable templates/],
    ['analysis', /analyses at a glance|settings templates|batch report|reports from these data|analysis log|make my report|how the test was chosen|sample-size|sample size|roc cut-off|live report|suggested changes|examiner|export|audit log|house style|setup|print this screen|compare with another project|history of the settings|autosaved/],
    ['project', /dashboard|what's left|what’s left|task board|milestones|timeline|notebook|this week|time log|people|discussions|read-only|checklist|your name|auto-save|storage|diagnostic file|recent actions|try without risk|sandbox/],
    ['help', /first study|tour|course|help centre|guided first|guess the test|show me how|questions people ask|what’s new|what's new|tips again|shortcuts|show the app for/],
    ['display', /display settings|interface colour|arrange the header|install as an app|easier view/]];
  const classify = n => { if (n.dataset.r25g) return n.dataset.r25g; const t = ((n.textContent || '') + ' ' + (n.title || '')).toLowerCase(); for (const [k, re] of GROUPS) if (re.test(t)) return k; return 'other'; };
  function sweep() {
    const more = $('.ux-more .ux-menu'); if (!more) return;
    [...more.children].forEach(c => { if (c.classList.contains('ux-msearch')) return;
      if (c.id === 'uxRecent' || ['btnNew', 'btnSaveProj', 'orgProjects', 'btnReloadTop', 'uxExport'].includes(c.id) || (c.querySelector && c.querySelector('#projFile'))) { dds.file.appendChild(c); return; }
      const k = classify(c); (dds[k] || dds.other).appendChild(c); });
    Object.entries(dds).forEach(([k, d]) => { const b = bar.querySelector(`.r30-m[data-r30="${k}"]`); if (b) b.hidden = k !== 'file' && !d.querySelector('.btn, button, a, select'); });
  }
  fillProject(); sweep(); place();
  const more = $('.ux-more .ux-menu');
  if (more) { let t = 0; new MutationObserver(() => { clearTimeout(t); t = setTimeout(sweep, 60); }).observe(more, { childList: true }); }
  [1300, 3600, 6000].forEach(ms => setTimeout(() => { fillProject(); sweep(); place(); }, ms));

  // the phone's bottom "More" tab: the menu bar instead of the old ☰ More menu
  const mb = $('#uxMore'); if (mb) mb.addEventListener('click', e => { e.stopImmediatePropagation(); e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => open('data'), 250); }, true);

  window.EasyMenubar = { open, close: closeAll, menus: dds, classify };
})();
