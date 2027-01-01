/* ProfEasyStat — runs the analysis and builds report models (tables, comments, figures) */
const Analysis = (() => {
  const S = Stats;
  const POSITIVE = /^(yes|y|true|positive|present|1|done|completed|pos)$/i;
  const NEG_OF = { yes: 'No', y: 'N', true: 'False', positive: 'Negative', present: 'Absent', 1: '0', done: 'Not done', pos: 'Neg' }, POS_OF = { no: 'Yes', n: 'Y', false: 'True', negative: 'Positive', absent: 'Present', 0: '1', 'not done': 'Done', neg: 'Pos' };
  const NEGATIVE = /^(no|n|false|negative|absent|0|not done|neg)$/i;
  // well-known answer scales: when the data use some of their answers, every answer is shown (with 0 patients if none chose it)
  const SCALES = [['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'], ['Strongly disagree', 'Disagree', 'Neither agree nor disagree', 'Agree', 'Strongly agree'],
    ['Very dissatisfied', 'Dissatisfied', 'Neutral', 'Satisfied', 'Very satisfied'], ['Very unsatisfied', 'Unsatisfied', 'Neutral', 'Satisfied', 'Very satisfied'], ['Never', 'Rarely', 'Sometimes', 'Often', 'Always'],
    ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'], ['Very poor', 'Poor', 'Fair', 'Good', 'Excellent'], ['Poor', 'Fair', 'Good', 'Excellent'], ['None', 'Mild', 'Moderate', 'Severe'], ['Absent', 'Mild', 'Moderate', 'Severe'],
    ['Mild', 'Moderate', 'Severe'], ['Not at all', 'Several days', 'More than half the days', 'Nearly every day'], ['Very unlikely', 'Unlikely', 'Neutral', 'Likely', 'Very likely'], ['Low', 'Medium', 'High'], ['Low', 'Moderate', 'High']];
  function scaleOf(levels) { const L = levels.map(l => String(l).trim().toLowerCase()); if (L.length < 2) return null;
    const fits = SCALES.filter(sc => L.every(l => sc.some(x => x.toLowerCase() === l))).sort((a, b) => a.length - b.length);
    if (!fits.length) return null; const sc = fits[0]; return sc.map(x => levels.find(l => String(l).trim().toLowerCase() === x.toLowerCase()) ?? (String(levels[0])[0] === String(levels[0])[0].toLowerCase() ? x.toLowerCase() : x)); }
  function catLevels(v, present) { const declared = v.levels && v.levels.length ? v.levels : [], zero = cfgOpts.zeroCats !== false && v.type === 'categorical';
    let levels = zero ? [...declared] : declared.filter(l => present.includes(l)); present.forEach(l => { if (!levels.includes(l)) levels.push(l); });
    if (zero && !v.noScale) { const sc = scaleOf(levels); if (sc && sc.length > levels.length) levels = [...sc, ...levels.filter(l => !sc.includes(l))]; }
    // a yes/no variable whose data hold only one answer (all No, all 0, all Yes …): the other answer is kept with 0 patients
    const pair = declared.length === 2 && declared.some(l => POSITIVE.test(String(l))) && declared.some(l => NEGATIVE.test(String(l)));
    if (pair) { const pos = declared.find(l => POSITIVE.test(String(l))), neg = declared.find(l => NEGATIVE.test(String(l))); if (levels.length <= 2 && levels.every(l => l === pos || l === neg)) return [pos, neg]; }
    if (levels.length === 1) { const l = String(levels[0]), k = l.toLowerCase(); if (NEGATIVE.test(l) && POS_OF[k]) { const pos = /^[a-z]/.test(l) ? POS_OF[k].toLowerCase() : l === l.toUpperCase() && l.length > 1 ? POS_OF[k].toUpperCase() : POS_OF[k]; return [pos, levels[0]]; }
      if (POSITIVE.test(l) && NEG_OF[k]) { const neg = /^[a-z]/.test(l) ? NEG_OF[k].toLowerCase() : l === l.toUpperCase() && l.length > 1 ? NEG_OF[k].toUpperCase() : NEG_OF[k]; return [levels[0], neg]; } }
    return levels; }
  const NONNORMAL_SHARE = 0.25;
  // normality test for the current run: Shapiro–Wilk (default) or Kolmogorov–Smirnov with Lilliefors correction
  const normalityTest = name => name === 'ks' ? S.lilliefors : name === 'skewkurt' ? S.skewKurtZ : S.shapiroWilk;
  const NORM_NAME = o => o.normality === 'ks' ? 'Kolmogorov-Smirnov test (with Lilliefors correction)' : o.normality === 'skewkurt' ? 'z-scores of skewness and kurtosis (normal when both lie within ±1.96)' : 'Shapiro-Wilk test';
  // false discovery rate across the report: the first pass records every P value between the groups, the second uses the adjusted ones in the same order
  let P_HOOK = null;
  const hookP = p => { if (!P_HOOK || !isFinite(p)) return p; if (P_HOOK.mode === 'record') { P_HOOK.list.push(p); return p; } const q = P_HOOK.q[P_HOOK.i++]; return q === undefined ? p : q; };
  const benjaminiHochberg = ps => { const m = ps.length, o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), q = new Array(m); let mn = 1;
    for (let r = m - 1; r >= 0; r--) { mn = Math.min(mn, o[r][0] * m / (r + 1)); q[o[r][1]] = Math.min(1, mn); } return q; };
  // Holm's step-down adjustment (strong control of the family-wise error)
  const holmAdj = ps => { const m = ps.length, o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), q = new Array(m); let mx = 0;
    o.forEach(([p, i], r) => { mx = Math.max(mx, Math.min(1, p * (m - r))); q[i] = mx; }); return q; };
  let normality = S.shapiroWilk;
  const NUMW =['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

  /* ---------- formatting ---------- */
  function fmt(v, d) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    const r = Math.round(v * 10 ** d) / 10 ** d;
    return (Object.is(r, -0) ? 0 : r).toString();
  }
  // number formats of the current run (step 5 options): P decimals, significance mark, mean/SD, IQR and percent styles
  let FMT = { pDig: 3, sig: '*', mean: 'pm', iqr: 'dash', pct: 1, pLead: true };
  // P values without the leading zero (".013", APA / AMA style) when pLead is off
  const pNum = v => { const t = v.toFixed(FMT.pDig); return FMT.pLead ? t : t.replace(/^0\./, '.'); };
  function fmtP(p, alpha) {
    if (p === null || p === undefined || !isFinite(p)) return '—';
    const thr = 10 ** -FMT.pDig, s = p < thr ? '<' + pNum(thr) : pNum(p);
    return s + (p <= alpha ? FMT.sig : '');
  }
  // compact letter display (insert-absorb): groups that share a letter do not differ significantly
  function compactLetters(k, sigPairs) {
    let sets = [new Set(Array.from({ length: k }, (_, i) => i))];
    for (const { i, j } of sigPairs) {
      const next = [];
      sets.forEach(st => { if (st.has(i) && st.has(j)) { const a = new Set(st), b2 = new Set(st); a.delete(i); b2.delete(j); next.push(a, b2); } else next.push(st); });
      sets = next.filter((st, si) => st.size && !next.some((o, oi) => oi !== si && [...st].every(x => o.has(x)) && (o.size > st.size || oi < si)));
    }
    sets.sort((a, b) => Math.min(...a) - Math.min(...b) || b.size - a.size);
    const ab = 'abcdefghijklmnopqrstuvwxyz';
    return Array.from({ length: k }, (_, g) => sets.map((st, si) => st.has(g) ? ab[si] : '').join(''));
  }
  const SUP = { a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ' };
  const toSup = t => [...t].map(c => SUP[c] || c).join('');
  // p-value as used inside sentences: "= 0.013" or "< 0.001"
  const pTxt = p => { if (FMT.pText === 'thr' && isFinite(p)) { const t = x => FMT.pLead ? x : x.replace(/^0/, ''); return p < 0.001 ? '< ' + t('0.001') : p < 0.01 ? '< ' + t('0.01') : p < 0.05 ? '< ' + t('0.05') : '> ' + t('0.05'); } const thr = 10 ** -FMT.pDig; return p < thr ? '< ' + pNum(thr) : '= ' + pNum(p); };
  const msd = (m, sdv, d) => FMT.mean === 'paren' ? `${fmt(m, d)} (${fmt(sdv, d)})` : `${fmt(m, d)} ± ${fmt(sdv, d)}`;
  const iqrTxt = (a, b, d) => FMT.iqr === 'bracket' ? `[${fmt(a, d)}, ${fmt(b, d)}]` : FMT.iqr === 'endash' ? `${fmt(a, d)}–${fmt(b, d)}` : `${fmt(a, d)} - ${fmt(b, d)}`;
  const medIqr = (dd, d) => FMT.iqr === 'bracket' ? `${fmt(dd.median, d)} ${iqrTxt(dd.q1, dd.q3, d)}` : `${fmt(dd.median, d)} (${iqrTxt(dd.q1, dd.q3, d)})`;
  const pctTxt = v => fmt(v, FMT.pct);
  // a count in a table cell: 19 (63.3%), 19 (63.3), 19/30 (63.3%) or 63.3% (19)
  const npc = (cnt, pc, n) => { if (n === 0) return '—'; const p = pctTxt(pc);
    const ci = FMT.ci && n > 0 ? (([l, h]) => ` [${pctTxt(100 * l)}-${pctTxt(100 * h)}]`)(FMT.ci === 'exact' ? S.clopperPearson(cnt, n) : wilsonPair(cnt, n)) : '';
    return (FMT.cat === 'npctNoSign' ? `${cnt} (${p})` : FMT.cat === 'nN' ? `${cnt}/${n} (${p}%)` : FMT.cat === 'pctN' ? `${p}% (${cnt})` : `${cnt} (${p}%)`) + ci; };
  const wilsonPair = (x, n) => { const z = S.ZC(), ph = x / n, den = 1 + z * z / n, c = (ph + z * z / (2 * n)) / den, h = z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / den; return [Math.max(0, c - h), Math.min(1, c + h)]; };
  const meanSdName = lower => (FMT.mean === 'paren' ? 'Mean (SD)' : 'Mean ± SD').replace(/^M/, lower ? 'm' : 'M');
  function listJoin(a) {
    if (a.length <= 1) return a.join('');
    return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  }
  // names like "HbA1c", "sFlt1" or "CRP" keep their case at the start of a sentence and inside it
  // names with a capital or digit after their first letter (HbA1c, QoL, sFlt1, CRP) keep their case
  const keepCase = s => /[A-Z\d]/.test(s.split(/\s/)[0].slice(1)) || /^[A-Z]{2,}/.test(s) || /^.[A-Z]/.test(s);
  const cap = s => s && !keepCase(s) ? s[0].toUpperCase() + s.slice(1) : s;
  // label without a trailing unit, for use inside sentences: "Age (years)" → "Age"
  const plain = s => s.replace(/\s*\([^)]*\)\s*$/, '');
  // the unit of a variable for the comments: the ⚙ unit, the brackets of its label ("Age (years)", "CRP (mg/L)") or a unit word at the end ("Weight kg")
  const UNIT_TOK = /^(years?|yrs?|months?|mos?|weeks?|wks?|days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|ms|kg|g|mg|mcg|µg|μg|ug|ng|pg|l|dl|ml|µl|ul|mmol|µmol|umol|nmol|pmol|meq|iu|u|miu|mu|cm|mm|m|m2|m²|m3|mm3|µm|nm|mmhg|cmh2o|kpa|bpm|beats|breaths|%|percent|pct|°c|°f|kcal|cal|mosm|osm|cells|copies|x10|×10|10|×10[⁰¹²³⁴⁵⁶⁷⁸⁹]+|10[⁰¹²³⁴⁵⁶⁷⁸⁹]+|µiu|uiu|cmh₂o|mosm|1\.73|gm|lb|lbs|in|ft|min|h|d|s|dl|mmol\/l|mg\/dl|g\/dl)$/i;
  const STRONG_UNIT = /^(years?|months?|weeks?|days?|hours?|minutes?|mins?|kg|mg|g|cm|mm|ml|mmhg|bpm|%|°c|kcal|lbs?)$/i;
  function unitOfText(u) {
    u = String(u || '').trim(); if (!u || u.length > 18) return '';
    const toks = u.replace(/\^-?\d+/g, '').split(/[\/\s·×*.\-]+/).filter(Boolean);
    return toks.length && toks.every(t => /^\d+$/.test(t) || UNIT_TOK.test(t)) ? u.replace(/^percent$|^pct$/i, '%') : '';
  }
  let UNITS_ON = true;
  function unitOfVar(v) {
    if (!UNITS_ON || !v) return '';
    if (v.unit) return unitOfText(v.unit) || String(v.unit).trim();
    const m = /\(([^)]*)\)\s*$/.exec(v.label || ''); if (m) return unitOfText(m[1]);
    const w = String(v.label || '').trim().split(/\s+/); return w.length > 1 && STRONG_UNIT.test(w[w.length - 1]) ? w[w.length - 1] : '';
  }
  // " years", "%" or "°C" after a value
  const unitSuffix = u => !u ? '' : /^(%|°)/.test(u) ? u : ' ' + u, U = v => unitSuffix(unitOfVar(v));
  const lowerFirst = s => (s && !keepCase(s)) ? s[0].toLowerCase() + s.slice(1) : s;
  const nWord = n => NUMW[n] || String(n);
  // one-group studies (no group column): every patient belongs to the same group
  const ALL_GROUP = '__all__';
  const groupOf = (cfg, r) => cfg.noGroups ? ALL_GROUP : toCat(r[cfg.groupCol]);
  const isGroupCol = (cfg, col) => !cfg.noGroups && col === cfg.groupCol;
  // nice equal-width steps for axes and histogram bins (module level, for the sections outside run)
  function niceScale(min, max, ticks) {
    if (min === max) max = min + 1;
    const raw = (max - min) / ticks, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= raw);
    return { min: Math.floor(min / step) * step, max: Math.max(Math.ceil(max / step) * step, Math.floor(min / step) * step + step), step };
  }
  // effect size of a between-group comparison with its magnitude (Cohen 1988):
  // two groups: Cohen's d (parametric) or r = |z| / √N (Mann-Whitney); more groups: η² (ANOVA) or ε² (Kruskal-Wallis); categories: Cramér's V
  function effectMagnitude(r, k, opts = {}) {
    const lab = (v, cuts) => {
      // d-type cut-offs follow the chosen convention: Cohen (0.2/0.5/0.8), Sawilowsky (adds very small, very large, huge) or Ferguson (0.41/1.15/2.70)
      if (cuts[0] === 0.2 && opts.effConv === 'sawilowsky') return v < 0.1 ? 'negligible' : v < 0.2 ? 'very small' : v < 0.5 ? 'small' : v < 0.8 ? 'medium' : v < 1.2 ? 'large' : v < 2 ? 'very large' : 'huge';
      if (cuts[0] === 0.2 && opts.effConv === 'ferguson') cuts = [0.41, 1.15, 2.7];
      return v < cuts[0] ? 'negligible' : v < cuts[1] ? 'small' : v < cuts[2] ? 'medium' : 'large'; };
    if (r.num) {
      const gv = r.gv; if (!gv || gv.some(x => x.length < 2)) return '';
      if (k === 2) {
        if (opts.effSize === 'hedges' || opts.effSize === 'glass' || opts.effSize === 'cliff') { const es = S.effectSizes(gv[0], gv[1]);
          if (opts.effSize === 'cliff') return `Cliff's δ = ${fmt(es.cliff, 2)}, ${lab(Math.abs(es.cliff), [0.147, 0.33, 0.474])}`;
          const v = Math.abs(opts.effSize === 'glass' ? es.glass : es.g); return `${opts.effSize === 'glass' ? 'Glass Δ' : 'Hedges g'} = ${fmt(v, 2)}, ${lab(v, [0.2, 0.5, 0.8])}`; }
        if (r.num.param) { const [a, b] = r.num.desc, sp = Math.sqrt(((a.n - 1) * a.sd ** 2 + (b.n - 1) * b.sd ** 2) / (a.n + b.n - 2)), dv = Math.abs(a.mean - b.mean) / sp; return isFinite(dv) ? `Cohen's d = ${fmt(dv, 2)}, ${lab(dv, [0.2, 0.5, 0.8])}` : ''; }
        const m = S.mannWhitney(gv[0], gv[1]); return `r = ${fmt(m.r, 2)}, ${lab(m.r, [0.1, 0.3, 0.5])}`;
      }
      const e = r.num.param ? S.anova(gv).etaSq : S.kruskalWallis(gv).etaSq;
      return `${r.num.param ? 'η²' : 'ε²'} = ${fmt(e, 3)}, ${lab(e, [0.01, 0.06, 0.14])}`;
    }
    const t = r.cat.table.filter(row => S.sum(row) > 0); if (t.length < 2) return '';
    const cs = S.chiSquare(t), N = S.sum(t.flat()), v = Math.sqrt(cs.chi / (N * (Math.min(t.length, t[0].length) - 1)));
    return isFinite(v) ? `Cramér's V = ${fmt(v, 2)}, ${lab(v, [0.1, 0.3, 0.5])}` : '';
  }
  // test names as written in the descriptive comments
  const TEST_NAME = { 't-test': 'independent t-test', 'Welch t-test': "Welch's t-test", ANOVA: 'one-way ANOVA', 'Welch ANOVA': "Welch's ANOVA", 'Mann-Whitney': 'Mann-Whitney U test',
    'Kruskal-Wallis': 'Kruskal-Wallis test', 'Chi-square': 'Chi-square test', "Fisher's exact": "Fisher's exact test", 'Fisher-Freeman-Halton': 'Fisher-Freeman-Halton exact test', 'Linear-by-linear': 'Chi-square test for trend (linear-by-linear association)', "Mood's median": "Mood's median test", Permutation: 'permutation test', 'Huber robust regression': 'Huber robust regression' };
  // R2: why each test: the reason in plain words, the variables with the same test and reason together
  function whyText(res, gl) { const by = new Map();
    res.forEach(r => { const t = r && (r.num || r.cat); if (!t || !t.test || t.test === '—') return; const forced = r.v && r.v.test && !/^(auto)?$/.test(r.v.test); let why;
      if (r.num) { const bad = (t.sw || []).map((x, i) => x && x.p <= 0.05 ? gl[i] : null).filter(Boolean), np = /Mann|Kruskal|Mood|Permutation/.test(t.test);
        why = forced ? 'as chosen for this variable' : np ? (bad.length ? `not normally distributed in ${listJoin(bad)}` : 'non-parametric, as set') : bad.length ? (t.desc && t.desc.every(dd => dd.n >= 30) ? '30 or more patients in each group' : 'parametric, as set') : /Welch/.test(t.test) ? 'normally distributed; unequal variances or group sizes' : 'normally distributed in each group'; }
      else why = forced ? 'as chosen for this variable' : /Fisher/.test(t.test) ? 'an expected count below 5' : /Linear/.test(t.test) ? 'ordered categories' : 'expected counts of 5 or more';
      const key = `${TEST_NAME[t.test] || t.test}|${why}`; by.set(key, [...(by.get(key) || []), lowerFirst(plain(r.v.label))]); });
    return by.size ? `Tests: ${[...by].map(([k2, vs]) => { const [t, w] = k2.split('|'); return `${t} for ${listJoin(vs)} (${w})`; }).join('; ')}.` : ''; }
  const testNames = rs => listJoin([...new Set(rs.map(r => TEST_NAME[r.test]).filter(Boolean))]);
  const amongTxt = k => k === 2 ? 'between the two groups' : `among the ${nWord(k)} groups`;

  /* ---------- data helpers ---------- */
  const toNum = v => {
    if (v === null || v === undefined || v === '') return NaN;
    if (typeof v === 'number') return v;
    const n = Number(String(v).trim().replace(',', '.'));
    return isFinite(n) ? n : NaN;
  };
  const toCat = v => (v === null || v === undefined || String(v).trim() === '') ? null : String(v).trim();

  function pairs(k) {
    const out = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) out.push([i, j]);
    return out;
  }

  /* ---------- numeric analysis between groups ---------- */
  function analyzeNumeric(groupVals, dist, used, opts, vtest) {
    const k = groupVals.length;
    const desc = groupVals.map(S.describe);
    const sw = groupVals.map(g => normality(g));
    // large samples (30+ in every group) can be treated as normal (central limit theorem)
    const clt = !!opts.cltRule && groupVals.every(g => g.length >= 30), normal = sw.every(r => !r || r.p > 0.05) || clt;
    if (clt && !sw.every(r => !r || r.p > 0.05)) used.add('clt');
    let param = dist === 'param' ? true : dist === 'nonparam' ? false : normal;
    // a test chosen for this variable (step 2 ⚙)
    if (['t', 'welch', 'anova', 'welchanova'].includes(vtest)) param = true; else if (['mw', 'kw'].includes(vtest)) param = false;
    if (groupVals.some(g => g.length < 2)) return { desc, sw, normal, param, p: NaN, pairs: [], test: '—' };
    const pr = pairs(k);
    let p, test, pw = [], stat = '—';
    // groups of very different size: Welch's t-test / ANOVA whatever Levene's test says
    const unequalN = !!opts.welchUnequalN && Math.max(...groupVals.map(g => g.length)) >= 1.5 * Math.min(...groupVals.map(g => g.length));
    // tests chosen per variable or for the whole report: Mood's median test, a permutation test, Huber robust regression
    const perm = vtest === 'perm' || (!vtest && opts.permAll && k === 2);
    if (vtest === 'median' || perm || vtest === 'huber') {
      if (vtest === 'median') { const m = S.moodMedian(groupVals); p = m.p; test = "Mood's median"; stat = `χ² = ${fmt(m.chi, 2)}`; used.add('moodMed'); param = false;
        pw = k === 2 ? [{ i: 0, j: 1, p, ...S.hodgesLehmann(groupVals[0], groupVals[1]) }] : (ps => pr.map(([i, j], q) => ({ i, j, p: ps[q], ...S.hodgesLehmann(groupVals[i], groupVals[j]) })))(S.padjust(pr.map(([i, j]) => S.moodMedian([groupVals[i], groupVals[j]]).p), opts.mwAdjust === 'none' ? 'none' : opts.mwAdjust || 'bonferroni')); }
      else if (perm && k === 2) { const t = S.tTest(groupVals[0], groupVals[1], true), m = S.permutationTest(groupVals[0], groupVals[1], 10000, 1); p = m.p; test = 'Permutation'; stat = `${m.B} permutations`; used.add('perm'); param = true;
        pw = [{ i: 0, j: 1, p, diff: t.diff, lo: t.lo, hi: t.hi }]; }
      else { const y = groupVals.flat(), X = groupVals.flatMap((g, gi) => g.map(() => [1, ...Array.from({ length: k - 1 }, (_, q) => +(gi === q + 1))])), h = S.huberRegression(y, X);
        if (h) { const w = h.wald(Array.from({ length: k - 1 }, (_, q) => q + 1)); p = w.p; test = 'Huber robust regression'; stat = `χ² = ${fmt(w.chi, 2)}`; used.add('huber'); param = true;
          const bj = j => j ? h.beta[j] : 0, cv = (i2, j2) => i2 && j2 ? h.cov[i2][j2] : 0, z = S.ZC();
          pw = pr.map(([i, j]) => { const diff = bj(i) - bj(j), se = Math.sqrt(cv(i, i) + cv(j, j) - 2 * cv(i, j)); return { i, j, diff, lo: diff - z * se, hi: diff + z * se, p: 2 * (1 - jStat.normal.cdf(Math.abs(diff / se), 0, 1)) }; }); } }
      if (isFinite(p)) { p = hookP(p); if (k === 2 && pw[0]) pw[0].p = p; return { desc, sw, normal, param, p, test, stat, pairs: pw }; }
    }
    if (param) {
      if (k === 2) {
        const lev = S.levene(groupVals), eq = vtest === 't' ? true : vtest === 'welch' ? false : unequalN ? false : !(lev < 0.05);
        if (unequalN && !vtest) used.add('welchN');
        const t = S.tTest(groupVals[0], groupVals[1], eq);
        p = t.p; test = eq ? 't-test' : 'Welch t-test'; stat = `t = ${fmt(t.t, 2)}`;
        used.add(eq ? 'ttest' : 'welch');
        pw = [{ i: 0, j: 1, p: t.p, diff: t.diff, lo: t.lo, hi: t.hi }];
      } else if (vtest === 'welchanova' || (vtest !== 'anova' && ((opts.welch && S.levene(groupVals) < 0.05) || unequalN))) {
        // unequal variances: Welch's ANOVA with Games–Howell post hoc
        const w = S.welchAnova(groupVals);
        p = w.p; test = 'Welch ANOVA'; stat = `F = ${fmt(w.F, 2)}`;
        used.add('welchAnova');
        pw = S.gamesHowell(groupVals);
      } else {
        const a = S.anova(groupVals);
        p = a.p; test = 'ANOVA'; stat = `F = ${fmt(a.F, 2)}`;
        used.add('anova');
        pw = S.tukey(groupVals);
      }
      used.add('param');
    } else {
      if (k === 2) {
        const m = S.mannWhitney(groupVals[0], groupVals[1]);
        p = m.p; test = 'Mann-Whitney'; stat = `U = ${fmt(m.U, 1)}`;
        used.add('mw');
        // small samples: the exact distribution of U (no ties) or a permutation test
        if (opts.exactSmall && groupVals[0].length + groupVals[1].length <= 50) { const ex = S.mannWhitneyExact(groupVals[0], groupVals[1]); p = ex.p; used.add(ex.method === 'exact' ? 'mwExact' : 'mwPerm'); }
        const hl = opts.npEffect === 'boot' ? S.bootMedianDiff(groupVals[0], groupVals[1]) : S.hodgesLehmann(groupVals[0], groupVals[1]);
        if (opts.npEffect === 'boot') used.add('boot');
        pw = [{ i: 0, j: 1, p, ...hl }];
      } else {
        const kw = S.kruskalWallis(groupVals);
        p = kw.p; test = 'Kruskal-Wallis'; stat = `H = ${fmt(kw.H, 2)}`;
        used.add('kw');
        const dn = opts.dunn ? S.dunn(groupVals) : null;
        if (dn) used.add('dunn');
        pw = pr.map(([i, j], q) => ({ i, j, p: dn ? dn[q].p : S.mannWhitney(groupVals[i], groupVals[j]).p, ...(opts.npEffect === 'boot' ? S.bootMedianDiff(groupVals[i], groupVals[j]) : S.hodgesLehmann(groupVals[i], groupVals[j])) }));
        if (opts.npEffect === 'boot') used.add('boot');
        // optional adjustment of the pairwise Mann-Whitney tests (Dunn's test is already Bonferroni-adjusted)
        if (!dn && ['bonferroni', 'holm', 'hochberg', 'sidak'].includes(opts.mwAdjust)) {
          const adj = S.padjust(pw.map(q => q.p), opts.mwAdjust);
          pw.forEach((q, n) => { q.p = adj[n]; }); used.add('mwAdj:' + opts.mwAdjust);
        }
      }
      used.add('nonparam');
    }
    // one-sided comparison of two groups (first group greater, or less, than the second)
    if (k === 2 && (opts.alternative === 'greater' || opts.alternative === 'less') && isFinite(p)) {
      const dir = param ? desc[0].mean - desc[1].mean : desc[0].median - desc[1].median, want = opts.alternative === 'greater' ? dir > 0 : dir < 0;
      p = want ? p / 2 : 1 - p / 2; if (pw[0]) pw[0].p = p; used.add('oneSided');
    }
    p = hookP(p); if (k === 2 && pw[0]) pw[0].p = p;
    return { desc, sw, normal, param, p, test, stat, pairs: pw };
  }

  const CONF_OF = o => (+o.confLevel || 95) / 100;
  /* ---------- categorical analysis between groups ---------- */
  // the time of each timepoint of an outcome: its value from step 3 (e.g. hours) when every one has a value, else 0, 1, 2 …
  let TP_TIME = {};
  const timesOf = v => { const t = v.cols.map(c => TP_TIME[c.tp]), real = t.every(x => x !== undefined && x !== '' && isFinite(+x)); const out = real ? t.map(Number) : v.cols.map((_, i) => i); out.real = real; return out; };
  // ordered categories: Mann-Whitney / Kruskal-Wallis on the category ranks, or the linear-by-linear (trend) Chi-square — scores 1, 2, 3 …
  function ordinalTest(groupVals, levels, how, used, opts) {
    const k = groupVals.length, codes = groupVals.map(g => g.map(x => levels.indexOf(x) + 1).filter(x => x > 0));
    if (codes.filter(c => c.length).length < 2) return null;
    if (how === 'trend') {
      const xs = codes.flatMap((c, gi) => c.map(() => gi + 1)), ys = codes.flat(), N = ys.length, mx = S.mean(xs), my = S.mean(ys);
      let sxy = 0, sxx = 0, syy = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; });
      const r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0, M2 = (N - 1) * r * r;
      used.add('ordTrend');
      return { p: 1 - jStat.chisquare.cdf(M2, 1), test: 'Linear-by-linear', stat: `M² = ${fmt(M2, 2)}`, pairs: null };
    }
    if (k === 2) { const m = S.mannWhitney(codes[0], codes[1]); used.add('ordRank'); return { p: m.p, test: 'Mann-Whitney', stat: `U = ${fmt(m.U, 1)}`, pairs: null }; }
    const kw = S.kruskalWallis(codes); used.add('ordRank');
    const pairs = kw.p <= opts.alpha ? S.dunn(codes) : null; if (pairs) used.add('ordDunn');
    return { p: kw.p, test: 'Kruskal-Wallis', stat: `H = ${fmt(kw.H, 2)}`, pairs };
  }
  function analyzeCategorical(groupVals, levels, used, opts, ord, vtest) {
    const k = groupVals.length;
    const table = levels.map(l => groupVals.map(g => g.filter(v => v === l).length));
    const ns = groupVals.map(g => g.length);
    const pct = table.map(r => r.map((c, j) => ns[j] ? 100 * c / ns[j] : 0));
    const nonEmpty = table.filter(r => S.sum(r) > 0);
    let p = NaN, test = '—', stat = '—';
    if (nonEmpty.length >= 2 && ns.filter(n => n > 0).length >= 2) {
      const cs = S.chiSquare(nonEmpty);
      p = cs.p; test = 'Chi-square'; used.add('chi'); stat = `χ² = ${fmt(cs.chi, 2)}`;
      const twoByTwo = nonEmpty.length === 2 && k === 2;
      if (vtest !== 'chi' && twoByTwo && ((opts.fisher && cs.minE < 5) || vtest === 'fisher')) {
        p = S.fisher2x2(nonEmpty).p; test = "Fisher's exact"; used.add('fisher'); stat = 'FE';
      } else if (!twoByTwo && vtest !== 'chi' && ((opts.ffh && cs.minE < 5) || vtest === 'ffh')) {
        // larger tables with small expected counts: the Fisher-Freeman-Halton exact test (Monte Carlo)
        p = S.fisherRxC(nonEmpty).p; test = 'Fisher-Freeman-Halton'; used.add('ffh'); stat = 'FFH';
      }
    } else if (nonEmpty.length === 1) { p = NaN; test = '—'; stat = '—'; }
    used.add('cat');
    const binary = levels.length === 2;
    const rrRow = binary ? 0 : -1;
    // effect of the first level: relative risk (default) or odds ratio, stored under the same keys
    const effect = (i, j) => {
      if (opts.catEffect === 'rd') { const nc = S.newcombeDiff(table[0][i], ns[i], table[0][j], ns[j], CONF_OF(opts)); return ns[i] && ns[j] ? { rr: 100 * nc.d, lo: 100 * nc.lo, hi: 100 * nc.hi } : null; }
      if (opts.catEffect !== 'or') return S.relativeRisk(table, rrRow, i, j); const o = S.oddsRatio(table, rrRow, i, j); return o && { rr: o.or, lo: o.lo, hi: o.hi }; };
    const rr = binary ? pairs(k).map(([i, j]) => ({ i, j, ...(effect(i, j) || { rr: null }) })) : [];
    // optional Bonferroni-adjusted pairwise comparisons once the overall test is significant (3+ groups)
    let catPairs = null;
    if (opts.chiPost && k > 2 && p <= opts.alpha) { catPairs = S.chiSquarePairwise(table, opts.fisher, opts.chiAdjust || 'bonferroni'); used.add('chiPost'); if (opts.chiAdjust === 'holm') used.add('chiHolm'); if (opts.chiAdjust === 'none') used.add('chiNone'); }
    const out = { table, pct, ns, p, test, stat, rr, binary, pairs: catPairs };
    if (ord) { const o = ordinalTest(groupVals, levels, ord, used, opts); if (o) Object.assign(out, o); }
    out.p = hookP(out.p);
    return out;
  }

  /* ---------- within-group repeated measures ---------- */
  // options of repeated measures (step 4), set per run: post hoc pairs (against the first timepoint, consecutive or all),
  // their adjustment (Bonferroni, Holm or none), sphericity correction (Greenhouse-Geisser, Huynh-Feldt or none), post hoc even when the overall test is not significant
  let RO = { post: 'first', adjust: 'bonferroni', sph: 'gg', always: false };
  const setRO = o => { RO = { post: o.rmPost || 'first', adjust: o.rmAdjust || 'bonferroni', sph: o.rmSph || 'gg', always: !!o.rmPostAlways }; };
  const rmPairs = T => RO.post === 'all' ? pairs(T) : RO.post === 'consecutive' ? Array.from({ length: T - 1 }, (_, t) => [t, t + 1]) : RO.post === 'last' ? [[0, T - 1]] : Array.from({ length: T - 1 }, (_, t) => [0, t + 1]);
  const ADJ_NAME = { bonferroni: 'Bonferroni-adjusted', holm: 'Holm-adjusted', none: 'unadjusted' };
  const POST_WHAT = (tps) => RO.post === 'all' ? 'between each pair of timepoints' : RO.post === 'consecutive' ? 'between consecutive timepoints' : RO.post === 'last' ? `between ${tps[0]} and ${tps[tps.length - 1]}` : `versus ${tps[0]}`;
  const adjust = ps => S.padjust(ps, RO.adjust || 'bonferroni');
  // Two timepoints → paired t / Wilcoxon; more → RM ANOVA / Friedman with post hoc paired comparisons (by default Bonferroni, against the first timepoint)
  function analyzeWithin(matrixByGroup, param, used, alpha) {
    return matrixByGroup.map(Y => {
      if (Y.length < 3) return { p: NaN };
      const col = j => Y.map(r => r[j]), T = Y[0].length;
      if (T === 2) {
        if (param) { used.add('pairedt'); return { ...S.pairedT(col(1), col(0)), test: 'Paired t-test' }; }
        used.add('wilcoxon'); return { ...S.wilcoxonSigned(col(1), col(0)), test: 'Wilcoxon' };
      }
      const omnibus = param ? { ...S.rmAnova(Y), test: 'RM ANOVA' } : { ...S.friedman(Y), test: 'Friedman' };
      if (param && RO.sph !== 'gg') { omnibus.p = RO.sph === 'hf' ? omnibus.pHF : omnibus.pUnc; used.add('rmSph:' + RO.sph); }
      used.add(param ? 'rmanova' : 'friedman');
      if (omnibus.p <= alpha || RO.always) {
        used.add(param ? 'postPairedt' : 'postWilcoxon'); used.add('rmPost:' + RO.post); used.add('rmAdj:' + RO.adjust);
        const pr = rmPairs(T), raw = pr.map(([a, b]) => param ? S.pairedT(col(b), col(a)).p : S.wilcoxonSigned(col(b), col(a)).p), adj = adjust(raw);
        // t: the later timepoint (comparisons against the first keep their old meaning)
        omnibus.post = pr.map(([a, b], q) => ({ a, b, t: b, p: adj[q] }));
      }
      return omnibus;
    });
  }

  /* ---------- correlation among numeric variables (all patients pooled) ---------- */
  // method: 'auto' (Pearson when both are normal, else Spearman), 'pearson' or 'spearman'; only: pairs with item 0 (one variable against the others)
  function analyzeCorrelation(items, alpha, method = 'auto', only = false) {
    const pairsOut = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      if (only && i > 0) continue;
      const x = [], y = [];
      items[i].vals.forEach((v, r) => { if (isFinite(v) && isFinite(items[j].vals[r])) { x.push(v); y.push(items[j].vals[r]); } });
      if (method === 'kendall') {
        const res = x.length >= 3 ? S.kendall(x, y) : { r: NaN, p: NaN };
        pairsOut.push({ i, j, ...res, n: x.length, lo: NaN, hi: NaN, method: 'kendall', sig: res.p <= alpha });
        continue;
      }
      const normal = method === 'pearson' ? true : method === 'spearman' || items[i].cat || items[j].cat ? false : [x, y].every(a => { const sw = normality(a); return !sw || sw.p > 0.05; });
      const res = x.length >= 3 ? (normal ? S.pearson(x, y) : S.spearman(x, y)) : { r: NaN, p: NaN };
      // 95% CI by Fisher's z transformation
      const z = Math.atanh(Math.max(-0.999999, Math.min(0.999999, res.r))), se = x.length > 3 ? 1 / Math.sqrt(x.length - 3) : NaN;
      pairsOut.push({ i, j, ...res, n: x.length, lo: Math.tanh(z - S.ZC() * se), hi: Math.tanh(z + S.ZC() * se), method: normal ? 'pearson' : 'spearman', sig: res.p <= alpha });
    }
    return pairsOut;
  }

  /* ---------- comment helpers ---------- */
  function center(a, param) { return param ? a.desc.mean : a.desc.median; }

  // Describes significant pairwise differences for one measurement → {key, ps}
  function pairDescription(res, gl, alpha) {
    const k = gl.length;
    const loc = i => res.param ? res.desc[i].mean : res.desc[i].median;
    const tie = i => res.desc[i].mean;
    const lowerOf = (i, j) => (loc(i) < loc(j) || (loc(i) === loc(j) && tie(i) < tie(j))) ? i : j;
    if (k === 2) {
      const lo = lowerOf(0, 1), hi = 1 - lo;
      return { key: `significantly lower in ${gl[lo]} than ${gl[hi]} (P value {P})`, ps: [res.p] };
    }
    const sig = res.pairs.filter(q => q.p <= alpha), ns = res.pairs.filter(q => q.p > alpha);
    if (!sig.length) return { key: `significantly different ${amongTxt(k)}, although pairwise comparisons were insignificant`, ps: [res.p] };
    const byLow = new Map();
    for (const q of sig) {
      const lo = lowerOf(q.i, q.j), hi = lo === q.i ? q.j : q.i;
      if (!byLow.has(lo)) byLow.set(lo, []);
      byLow.get(lo).push({ hi, p: q.p });
    }
    const parts = [], ps = [];
    for (const [lo, his] of byLow) {
      const names = his.map(h => gl[h.hi]);
      const target = names.length > 1 ? `(${listJoin(names)})` : names[0];
      parts.push(`significantly lower in ${gl[lo]} than ${target} (P value ${his.length > 1 ? pList(his.map(h => h.p)) : '{P}'})`);
      if (his.length === 1) ps.push(his[0].p);
    }
    let key = parts.join(' and was ');
    if (ns.length) {
      // group insignificant pairs sharing a common member, as in "between A and (B and C)"
      const counts = {};
      ns.forEach(q => { counts[q.i] = (counts[q.i] || 0) + 1; counts[q.j] = (counts[q.j] || 0) + 1; });
      const common = Object.keys(counts).find(g => counts[g] === ns.length && ns.length > 1);
      let txt;
      if (common !== undefined) {
        const others = ns.map(q => q.i == common ? q.j : q.i).map(i => gl[i]);
        txt = `between ${gl[common]} and (${listJoin(others)})`;
      } else txt = ns.map(q => `between ${gl[q.i]} and ${gl[q.j]}`).join(' and ');
      key += ` and was insignificantly different ${txt}`;
    }
    return { key, ps, single: ps.length === 1 && byLow.size === 1 && [...byLow.values()][0].length === 1 };
  }

  // Fills "{P}" placeholders; a single placeholder with several p-values means merged timepoints
  function fillP(key, ps) {
    if (key.includes('although')) return key.replace(', although', ` (P value ${pTxt(ps[0])}), although`);
    const n = (key.match(/\{P\}/g) || []).length;
    if (n === 1 && ps.length > 1) return key.replace('{P}', pList(ps));
    let i = 0;
    return key.replace(/\{P\}/g, () => pTxt(ps[i++]));
  }

  function repeatedComment(label, tps, results, gl, alpha, detailed) {
    const k = gl.length, sentences = [];
    // timepoints that could not be tested (a group without data there)
    const naIdx = tps.map((_, t) => t).filter(t => !isFinite(results[t].p)), naTxt = naIdx.length ? (() => { const empty = gl.filter((g, i) => naIdx.every(t => !(results[t].desc[i] || {}).n)); return `${cap(label)} could not be compared ${amongTxt(k)} at ${naIdx.length === tps.length ? 'any measurement' : tpGroup(naIdx.map(t => tps[t]))}${empty.length ? `, as there were no data in ${listJoin(empty)}` : ''}.`; })() : '';
    if (naIdx.length === tps.length) return naTxt;
    const nsIdx = tps.map((_, t) => t).filter(t => !(results[t].p <= alpha) && !naIdx.includes(t));
    const nsTps = nsIdx.map(t => tps[t]);
    if (naTxt) sentences.push(naTxt);
    const sigIdx = tps.map((_, t) => t).filter(t => results[t].p <= alpha);
    const tpList = tpGroup;
    // detailed style quotes the P values of the insignificant timepoints too
    const nsPs = nsIdx.map(t => results[t].p).filter(isFinite);
    const nsP = detailed && nsPs.length ? ` (P value ${pList(nsPs)})` : '';
    if (!sigIdx.length) return [...sentences, naIdx.length ? `${cap(label)} at ${tpGroup(nsTps)} was insignificantly different ${amongTxt(k)}${nsP}.` : `${cap(label)} at all measurements was insignificantly different ${amongTxt(k)}${nsP}.`].join(' ');
    if (nsTps.length) sentences.push(`${cap(label)} at ${tpList(nsTps)} was insignificantly different ${amongTxt(k)}${nsP}.`);
    // merge consecutive significant timepoints with an identical description
    const descs = sigIdx.map(t => ({ t, ...pairDescription(results[t], gl, alpha) }));
    for (let a = 0; a < descs.length;) {
      let b = a;
      const mergeable = descs[a].key.includes('{P}') && descs[a].ps.length === 1;
      while (mergeable && b + 1 < descs.length && descs[b + 1].key === descs[a].key && descs[b + 1].ps.length === 1) b++;
      const grp = descs.slice(a, b + 1);
      const ps = grp.map(d => d.ps[0]);
      const key = mergeable ? fillP(descs[a].key, ps) : fillP(descs[a].key, descs[a].ps);
      sentences.push(`${cap(label)} at ${tpList(grp.map(d => tps[d.t]))} was ${key}.`);
      a = b + 1;
    }
    return sentences.join(' ');
  }

  function withinComment(label, tps, within, results, gl, alpha, param) {
    // bucket groups by outcome so the sentence reads "decreased significantly ... in A, B and C"
    const buckets = new Map();
    within.forEach((w, g) => {
      if (!isFinite(w.p)) return;
      const first = results[0].desc[g], last = results[results.length - 1].desc[g];
      const a = param ? first.mean : first.median, b = param ? last.mean : last.median;
      const verb = w.p <= alpha ? `${b < a ? 'decreased' : 'increased'} significantly over time` : 'did not change significantly over time';
      if (!buckets.has(verb)) buckets.set(verb, []);
      buckets.get(verb).push({ g: gl[g], p: w.p });
    });
    const parts = [...buckets].map(([verb, items]) => `${verb} in ${listJoin(items.map(x => x.g))} (P value ${pList(items.map(x => x.p))})`);
    if (!parts.length) return '';
    const sentences = [`Within each group, ${lowerFirst(label)} ${parts.join(', while it ')}.`];
    // post hoc versus the first timepoint, grouped by direction; other designs list the significant pairs
    if (RO.post !== 'first') {
      within.forEach((w, g) => {
        if (!w.post) return;
        const sig = w.post.filter(q => q.p <= alpha);
        sentences.push(sig.length ? `In ${gl[g]}, it differed significantly in ${sig.length > 1 ? 'these comparisons' : 'the comparison'}: ${listJoin(sig.map(q => `${tps[q.b]} vs ${tps[q.a]}`))} (P value ${pList(sig.map(q => q.p))}).`
          : `In ${gl[g]}, none of the ${RO.post === 'all' ? 'pairwise' : 'consecutive'} comparisons was significant.`);
      });
      return sentences.join(' ');
    }
    within.forEach((w, g) => {
      if (!w.post) return;
      const base = center({ desc: results[0].desc[g] }, param);
      const dirs = { lower: [], higher: [] }, ns = [];
      w.post.forEach(q => {
        if (q.p > alpha) { ns.push(tps[q.t]); return; }
        dirs[center({ desc: results[q.t].desc[g] }, param) < base ? 'lower' : 'higher'].push(q);
      });
      const bits = Object.entries(dirs).filter(([, qs]) => qs.length).map(([dir, qs]) =>
        `significantly ${dir} at ${tpGroup(qs.map(q => tps[q.t]))} than at ${tps[0]} (P value ${pList(qs.map(q => q.p))})`);
      if (!bits.length) return;
      let s = `In ${gl[g]}, it was ${bits.join(' and ')}`;
      if (ns.length) s += `, with no significant difference at ${tpGroup(ns)}`;
      sentences.push(s + '.');
    });
    return sentences.join(' ');
  }
  // "A and B" for one pair, "(A and B) and (A and C)" for several
  const pairList = (qs, gl) => qs.length === 1 ? `${gl[qs[0].i]} and ${gl[qs[0].j]}` : listJoin(qs.map(q => `(${gl[q.i]} and ${gl[q.j]})`));
  const tpGroup = list => list.length === 1 ? list[0] : `(${listJoin(list)})`;
  // "P value = 0.01" / "= 0.01 and 0.02 respectively" / "< 0.001 in each"
  function pList(ps) {
    if (ps.length === 1) return pTxt(ps[0]);
    const thr = 10 ** -FMT.pDig;
    if (ps.every(p => p < thr)) return `< ${pNum(thr)} in each`;
    const vals = listJoin(ps.map(p => pTxt(p).replace(/^= /, '')));
    return (ps[0] < thr ? '' : '= ') + vals + ' respectively';
  }

  /* ---------- repeated-measure controls ---------- */
  // Applies the timepoint choices: per-outcome ticks, global include/order (cfg.tpOrder / cfg.tpInclude),
  // and "separate variables" (each timepoint analysed as its own single variable)
  function effectiveVariables(cfg) {
    const out = [];
    const order = tp => { const i = (cfg.tpOrder || []).indexOf(tp); return i < 0 ? 1e9 : i; };
    for (const v of cfg.variables) {
      if (!v.include || v.role === 'ignore') continue;
      if (v.kind !== 'repeated') { out.push(v); continue; }
      // a measure built in the repeated-measure editor keeps its own column order
      const cols = v.cols.filter(c => c.include !== false && (cfg.tpInclude || {})[c.tp] !== false);
      if (!v.ownOrder) cols.sort((a, b) => order(a.tp) - order(b.tp));
      if (!cols.length) continue;
      if (v.split || cols.length === 1) {
        cols.forEach((c, i) => out.push({ ...v, id: v.id + '_' + i, kind: 'single', type: 'numeric', cols: [c], pos: v.pos + i * 1e-3,
          label: `${plain(v.label)} at ${c.label || cfg.tpLabels[c.tp] || c.tp}${(v.label.match(/\s*\([^)]*\)\s*$/) || [''])[0]}`, table: v.splitTable || 'Other outcomes' }));
      } else out.push({ ...v, cols });
    }
    return out;
  }

  /* ---------- advanced analyses: regression and ROC ---------- */
  // label of any Excel column: the variable label, "<outcome> at <timepoint>", or the column name
  function columnLabel(cfg, col) {
    if (isGroupCol(cfg, col)) return 'Group';
    for (const v of cfg.variables) for (const c of v.cols) if (c.col === col)
      return v.kind === 'repeated' ? `${plain(v.label)} at ${c.label || cfg.tpLabels[c.tp] || c.tp}` : v.label;
    return col;
  }
  // numeric when ≥90% of values are numbers with more than two distinct values; otherwise categorical
  function columnKind(cfg, rows, col) {
    const v = cfg.variables.find(x => x.cols.some(c => c.col === col));
    if (v && v.kind === 'single') return v.type;
    const vals = rows.map(r => r[col]).filter(x => toCat(x) !== null);
    const nums = vals.map(toNum).filter(isFinite);
    return vals.length && nums.length / vals.length >= 0.9 && new Set(nums).size > 2 ? 'numeric' : 'categorical';
  }
  // every filled cell is a number (Likert items count, even with few distinct values)
  const isNumberColumn = (rows, col) => { const v = rows.map(r => r[col]).filter(x => toCat(x) !== null); return v.length > 0 && v.every(x => isFinite(toNum(x))); };
  function levelsOf(cfg, rows, col) {
    if (isGroupCol(cfg, col)) return cfg.groupOrder.filter(g => cfg.groupInclude[g] !== false);
    const present = [...new Set(rows.map(r => toCat(r[col])).filter(x => x !== null))];
    const v = cfg.variables.find(x => x.kind === 'single' && x.cols[0].col === col);
    const lv = v && v.levels && v.levels.length ? v.levels.filter(l => present.includes(l)) : [];
    present.sort((a, b) => isFinite(+a) && isFinite(+b) ? a - b : a.localeCompare(b)).forEach(l => { if (!lv.includes(l)) lv.push(l); });
    return lv;
  }
  // design columns for one predictor: itself when numeric, dummies against the first level when categorical
  function encode(cfg, rows, col, refOwn) {
    const label = columnLabel(cfg, col);
    if (columnKind(cfg, rows, col) === 'numeric')
      return { col, label, terms: [{ label, get: r => toNum(r[col]) }], ok: r => isFinite(toNum(r[col])) };
    let lv = levelsOf(cfg, rows, col);
    // yes/no style variables: "No" is the reference, so the estimate is the effect of "Yes"
    if (lv.length === 2 && POSITIVE.test(lv[0]) && !POSITIVE.test(lv[1])) lv = [lv[1], lv[0]];
    if (refOwn !== undefined && refOwn !== '' && lv.includes(refOwn)) lv = [refOwn, ...lv.filter(l => l !== refOwn)];
    const ref = lv[0];
    const name = l => isGroupCol(cfg, col) ? (cfg.groupLabels[l] || l) : l;
    return { col, label, ref: name(ref), terms: lv.slice(1).map(l => ({ label: `${label} (${name(l)} vs ${name(ref)})`, get: r => +(toCat(r[col]) === l) })),
      ok: r => lv.includes(toCat(r[col])) };
  }

  // G4 / G5: the reference category chosen for a predictor, and a numeric predictor per 10 units, per SD or per IQR
  function encodeOwn(a, cfg, rows, c) {
    const e = encode(cfg, rows, c, (a.refs || {})[c]), sc = String((a.scales || {})[c] || '').trim(); if (!sc || e.ref !== undefined || e.terms.length !== 1) return e;
    const xs = rows.map(r => toNum(r[c])).filter(isFinite); if (xs.length < 3) return e; let k, tag;
    if (/^sd$/i.test(sc)) { k = S.sd(xs); tag = `per SD (${fmt(k, 2)})`; } else if (/^iqr$/i.test(sc)) { k = S.quantile(xs, 0.75) - S.quantile(xs, 0.25); tag = `per IQR (${fmt(k, 2)})`; } else { k = parseFloat(sc.replace(',', '.')); tag = `per ${fmt(k, 4)} units`; }
    if (!(isFinite(k) && k > 0) || k === 1) return e; const g = e.terms[0].get; return { ...e, scale: k, terms: [{ label: `${e.label}, ${tag}`, get: r => g(r) / k }] };
  }
  // "Sepsis group" when the outcome is the study group itself, otherwise "<outcome> (<positive value>)"
  const eventName = (cfg, a) => isGroupCol(cfg, a.outcome) ? (cfg.groupLabels[a.positive] || a.positive) : `${lowerFirst(columnLabel(cfg, a.outcome))} (${a.positive})`;

  // variable selection for regression models; a predictor (all its dummy terms together) is kept or dropped as one unit.
  // fit(list) returns a model whose terms follow the list after `off` leading terms (1 = intercept)
  const P_REMOVE = 0.10, P_ENTER = 0.05;
  function selectModel(preds, fit, method, off) {
    const predP = (m, list) => { let i = off; return list.map(e => { const ps = e.terms.map((_, k) => m.terms[i + k].p); i += e.terms.length; return Math.min(...ps); }); };
    // screen: only the predictors significant on their own (univariable P below the cut-off) enter the multivariable model
    if (method === 'screen') {
      const cut = screenCut(arguments[4]), sel = preds.filter(e => { const t = fit([e]); return t && predP(t, [e])[0] < cut; }), need = new Set(sel.flatMap(e => e.parts || [])), list = preds.filter(e => sel.includes(e) || need.has(e)); // an interaction brings its main effects
      if (!list.length) return { model: null, kept: [], none: true };
      const m = fit(list); return { model: m, kept: m ? list : [] };
    }
    if (method === 'backward') {
      let list = preds.slice(), m = fit(list);
      while (m && list.length > 1) {
        const ps = predP(m, list), worst = ps.indexOf(Math.max(...ps));
        if (!(ps[worst] > P_REMOVE)) break;
        list = list.filter((_, i) => i !== worst);
        m = fit(list);
      }
      return { model: m, kept: m ? list : [] };
    }
    if (method === 'forward') {
      let list = [], m = null;
      for (;;) {
        let best = null;
        for (const e of preds.filter(x => !list.includes(x))) {
          const t = fit([...list, e]);
          if (!t) continue;
          const p = predP(t, [...list, e]).pop();
          if (!best || p < best.p) best = { e, p, t };
        }
        if (!best || !(best.p < P_ENTER)) break;
        list.push(best.e); m = best.t;
      }
      return { model: m, kept: list };
    }
    const m = fit(preds);
    return { model: m, kept: m ? preds : [] };
  }
  const screenCut = x => { const v = parseFloat(x); return isFinite(v) && v > 0 && v < 1 ? v : 0.05; };
  const methodNote = (method, sp) => method === 'screen' ? `Multivariable model of the predictors with univariable P < ${screenCut(sp)}; —: not entered` : method === 'backward' ? `Multivariable model by backward elimination (P to remove > ${P_REMOVE}); —: not retained`
    : method === 'forward' ? `Multivariable model by forward selection (P to enter < ${P_ENTER}); —: not entered` : '';
  // variance inflation factor of each design column
  const vifs = X => X[0].map((_, j) => {
    if (X[0].length < 2) return 1;
    const r = S.linearRegression(X.map(row => row.filter((_, c) => c !== j)), X.map(row => row[j]));
    return r && r.r2 < 1 ? 1 / (1 - r.r2) : Infinity;
  });

  // forest plot of a regression's estimates: the multivariable model, or the univariable ones when there is none
  function forestFigure(terms, kind, what, alpha, d) {
    const pick = x => x.m || x.u, list = terms.filter(x => pick(x));
    if (!list.length) return null;
    const est = t => kind === 'linear' ? t.B : kind === 'cox' ? t.hr : t.or, dd = kind === 'linear' ? d : 2;
    const name = { linear: 'B', logistic: 'OR', cox: 'HR' }[kind], multi = list.some(x => x.m);
    return { sig: list.some(x => pick(x).p <= alpha), caption: `Forest plot of the ${multi ? 'adjusted ' : ''}${{ linear: 'regression coefficients', logistic: 'odds ratios', cox: 'hazard ratios' }[kind]} for ${what}`,
      spec: { type: 'forest', log: kind !== 'linear', ref: kind === 'linear' ? 0 : 1, alpha, xLabel: `${name} (95% CI)${kind !== 'linear' ? ', log scale' : ''}`, valHead: `${name} (95% CI)`,
        rows: list.map(x => { const t = pick(x); return { label: x.label, est: est(t), lo: t.lo, hi: t.hi, p: t.p, text: `${fmt(est(t), dd)} (${fmt(t.lo, dd)} to ${fmt(t.hi, dd)})` }; }) } };
  }
  const withCtx = (m, ctx) => Object.defineProperty(m, 'ctx', { value: ctx, enumerable: false });
  function regressionSection(a, cfg, rows, alpha, d, used) {
    const logistic = a.type === 'logistic';
    const outLabel = columnLabel(cfg, a.outcome);
    const preds = a.predictors.filter(c => c !== a.outcome).map(c => encodeOwn(a, cfg, rows, c)).filter(e => e.terms.length);
    if (!preds.length) return null;
    // optional restricted cubic spline of one numeric predictor (Harrell's knots)
    let rcsE = null;
    const eR = a.rcs && preds.find(e => e.col === a.rcs && !e.ref && e.terms.length === 1);
    if (eR) { const xs = rows.filter(eR.ok).map(r => toNum(r[eR.col])), kn = new Set(xs).size >= 10 ? S.rcsKnots(xs, +a.rcsK || 4) : null;
      if (kn && new Set(kn).size === kn.length) { const g = eR.terms[0].get, lb = eR.label;
        eR.terms = kn.slice(1).map((_, j) => ({ label: j ? `${lb} (spline ${j})` : `${lb} (linear)`, get: r => S.rcsBasis(g(r), kn)[j] })); rcsE = { e: eR, kn, xs }; used.add('rcs'); } }
    // optional interaction of two predictors: the products of their design terms
    const e1 = preds.find(e => e.col === a.int1), e2 = preds.find(e => e.col === a.int2);
    if (e1 && e2 && e1 !== e2) { preds.push({ col: '__int', parts: [e1, e2], label: `${e1.label} × ${e2.label}`, terms: e1.terms.flatMap(t1 => e2.terms.map(t2 => ({ label: `${t1.label} × ${t2.label}`, get: r => t1.get(r) * t2.get(r) }))), ok: r => e1.ok(r) && e2.ok(r) }); used.add('interaction'); }
    const yOf = logistic ? r => +(toCat(r[a.outcome]) === a.positive) : r => toNum(r[a.outcome]);
    const yOk = logistic ? r => toCat(r[a.outcome]) !== null : r => isFinite(toNum(r[a.outcome]));
    const fitOn = list => {
      const rs = rows.filter(r => yOk(r) && list.every(e => e.ok(r)));
      const X = rs.map(r => list.flatMap(e => e.terms.map(t => t.get(r)))), y = rs.map(yOf);
      if (rs.length < list.reduce((s, e) => s + e.terms.length, 0) + 3) return null;
      const m = logistic ? S.logisticRegression(X, y) : S.linearRegression(X, y);
      if (m) { m.X = X; m.y = y; }
      return m;
    };
    const { model: multi, kept, none: noneSig } = selectModel(preds, fitOn, a.method, 1, a.screenP);
    const uni = a.univariable || !multi || a.method === 'screen' ? preds.map(e => fitOn([e])) : null;
    used.add(logistic ? 'logistic' : 'linear');
    if (a.method === 'backward' || a.method === 'forward' || a.method === 'screen') used.add('sel_' + a.method);
    const est = t => logistic ? `${fmt(t.or, 2)} (${fmt(t.lo, 2)}-${fmt(t.hi, 2)})` : `${fmt(t.B, d)} (${fmt(t.lo, d)} to ${fmt(t.hi, d)})`;
    const effName = logistic ? 'OR (95% CI)' : 'B (95% CI)';
    const head = [''];
    if (uni) head.push(`Univariable ${effName}`, 'P value');
    const showVif = !logistic && a.vif && multi;
    if (multi) { head.push(`${uni ? 'Multivariable ' : ''}${effName}`); if (!logistic) head.push('β'); if (showVif) head.push('VIF'); head.push('P value'); }
    const vif = showVif ? vifs(multi.X) : null;
    // one row per design term: univariable estimate from that predictor's own model, multivariable from the final model
    const terms = [];
    preds.forEach((e, pi) => {
      const ki = kept.indexOf(e), offset = 1 + kept.slice(0, Math.max(0, ki)).reduce((n, x) => n + x.terms.length, 0);
      e.terms.forEach((t, k) => terms.push({ label: t.label, u: uni && uni[pi] ? uni[pi].terms[k + 1] : null, m: multi && ki >= 0 ? multi.terms[offset + k] : null, vif: vif && ki >= 0 ? vif[offset - 1 + k] : null }));
    });
    const trows = terms.map(({ label, u, m, vif: v }) => {
      const row = [{ t: [label], b: true }];
      if (uni) row.push({ t: [u ? est(u) : '—'] }, { t: [u ? fmtP(u.p, alpha) : '—'] });
      if (multi) { row.push({ t: [m ? est(m) : '—'] }); if (!logistic) row.push({ t: [m ? fmt(m.beta, 2) : '—'] }); if (showVif) row.push({ t: [v != null ? fmt(v, 2) : '—'] }); row.push({ t: [m ? fmtP(m.p, alpha) : '—'] }); }
      return row;
    });
    // optional constant (intercept) of the multivariable model
    if (a.constant && multi && multi.terms[0]) {
      const c0 = multi.terms[0], row = [{ t: ['Constant'], b: true }];
      if (uni) row.push({ t: ['—'] }, { t: ['—'] });
      row.push({ t: [est(c0)] }); if (!logistic) row.push({ t: ['—'] }); if (showVif) row.push({ t: ['—'] }); row.push({ t: [fmtP(c0.p, alpha)] });
      trows.push(row);
    }
    const sigM = terms.filter(x => x.m && x.m.p <= alpha).map(x => ({ label: x.label, t: x.m }));
    const uSig = terms.filter(x => x.u && x.u.p <= alpha);
    // footnote: model fit
    const f = [];
    if (sigM.length || uSig.length) f.push(`*: Significant as P value ≤ ${alpha}`);
    if (logistic) f.push('OR: Odds ratio', 'CI: Confidence interval');
    else f.push('B: Unstandardized coefficient', 'β: Standardized coefficient', 'CI: Confidence interval');
    if (multi) {
      if (logistic) f.push(`Model: n=${multi.n} (${multi.events} with ${outLabel} = ${a.positive}), χ²(${multi.dfModel}) = ${fmt(multi.chi, 2)}, P ${pTxt(multi.pModel)}, Nagelkerke R² = ${fmt(multi.nagelkerke, 3)}, correctly classified ${fmt(100 * multi.accuracy, 1)}%`);
      else f.push(`Model: n=${multi.n}, R² = ${fmt(multi.r2, 3)}, adjusted R² = ${fmt(multi.adjR2, 3)}, F(${multi.dfModel}, ${multi.df}) = ${fmt(multi.F, 2)}, P ${pTxt(multi.pModel)}`);
      if (logistic && multi.unstable) f.push('Warning: the model did not converge or shows separation, so its estimates are unreliable');
      if (logistic && a.classTable) {
        // classification table at a predicted probability of 0.5, or the chosen cut-off
        const cut = isFinite(parseFloat(a.cut)) && +a.cut > 0 && +a.cut < 1 ? +a.cut : 0.5;
        let tp = 0, fp = 0, fn = 0, tn = 0;
        multi.fitted.forEach((pr, i) => { const yes = pr >= cut; if (multi.y[i]) yes ? tp++ : fn++; else yes ? fp++ : tn++; });
        f.push(`Classification at a predicted probability of ${cut}: ${tp} of ${tp + fn} with ${outLabel} = ${a.positive} (sensitivity ${fmt(tp + fn ? 100 * tp / (tp + fn) : 0, 1)}%) and ${tn} of ${tn + fp} without (specificity ${fmt(tn + fp ? 100 * tn / (tn + fp) : 0, 1)}%) correctly classified`);
      }
      if (logistic && a.hl) { const h = S.hosmerLemeshow(multi.y, multi.fitted); f.push(`Hosmer-Lemeshow χ²(${h.df}) = ${fmt(h.chi, 2)}, P ${pTxt(h.p)}${h.p > alpha ? ' (good fit)' : ' (poor fit)'}`); }
      if (showVif) f.push('VIF: Variance inflation factor (values above 5 suggest collinearity)');
    }
    if (methodNote(a.method, a.screenP)) f.push(methodNote(a.method, a.screenP));
    const refs = preds.filter(e => e.ref).map(e => `${e.label}: reference = ${e.ref}`);
    if (refs.length) f.push(refs.join(', '));
    // comment
    const what = logistic ? eventName(cfg, a) : lowerFirst(plain(outLabel));
    const figures = [], extra = [];
    // linear: residual diagnostics (independence by Durbin-Watson, normality of the residuals) and the residual plot
    if (!logistic && a.diag && multi) {
      const fitted = multi.X.map(x => S.sum([1, ...x].map((v, j) => v * multi.coef[j]))), res = multi.y.map((v, i) => v - fitted[i]);
      const dw = S.durbinWatson(res), sw = res.length >= 3 ? normality(res) : null;
      f.push(`Residuals: Durbin-Watson = ${fmt(dw, 2)}${sw ? `, ${cfg.options.normality === 'ks' ? 'Kolmogorov-Smirnov' : 'Shapiro-Wilk'} P ${pTxt(sw.p)}` : ''}`);
      extra.push(`The residuals ${dw >= 1.5 && dw <= 2.5 ? 'showed no relevant autocorrelation' : 'showed possible autocorrelation'} (Durbin-Watson = ${fmt(dw, 2)})${sw ? ` and ${sw.p > 0.05 ? 'were normally distributed' : 'were not normally distributed'} (P value ${pTxt(sw.p)})` : ''}.`);
      used.add('regDiag');
      figures.push({ sig: true, caption: `Residuals versus fitted values of the regression model for ${what}`,
        spec: { type: 'scatter', x: fitted, y: res, zeroLine: true, xLabel: 'Fitted value', yLabel: 'Residual' } });
    }
    // logistic: discrimination of the model (ROC of its predicted probabilities)
    if (logistic && a.modelRoc && multi && multi.y.some(Boolean) && multi.y.some(v => !v)) {
      const rc = S.roc(multi.fitted, multi.y.map(Boolean), 'youden', { direction: 'higher' });
      f.push(`Model discrimination: AUC = ${fmt(rc.auc, 3)} (95% CI ${fmt(rc.lo, 3)}-${fmt(rc.hi, 3)})`);
      extra.push(`The model discriminated ${rc.auc >= 0.9 ? 'excellently' : rc.auc >= 0.8 ? 'well' : rc.auc >= 0.7 ? 'fairly' : 'poorly'} between patients with and without ${what} (AUC = ${fmt(rc.auc, 3)}, 95% CI ${fmt(rc.lo, 3)}-${fmt(rc.hi, 3)}).`);
      used.add('regRoc');
      figures.push({ sig: true, caption: `ROC curve of the logistic regression model for ${what}`, spec: { type: 'roc', series: [{ name: `Model (AUC = ${fmt(rc.auc, 3)})`, points: rc.points }] } });
    }
    // sample size of the model: events per variable (logistic) or patients per predictor (linear)
    if (a.epv && multi) { const nt = multi.terms.length - 1, ev = logistic ? Math.min(multi.y.filter(Boolean).length, multi.y.filter(v => !v).length) : multi.n, per = ev / Math.max(1, nt), need = logistic ? 10 : 15;
      f.push(`${logistic ? 'Events per variable' : 'Patients per predictor'}: ${fmt(per, 1)} (${ev} ${logistic ? 'events' : 'patients'} / ${nt} terms; at least ${need} recommended)`);
      if (per < need) extra.push(`With ${fmt(per, 1)} ${logistic ? 'events per variable' : 'patients per predictor'}, the model may be overfitted, so its estimates should be read with caution.`); }
    if (logistic && multi && multi.y.some(Boolean) && multi.y.some(v => !v)) {
      // bootstrap internal validation: the AUC corrected for optimism (Harrell, 200 resamples)
      if (a.optimism) { const ob = S.optimismAuc(multi.X, multi.y, 200, 1); if (ob) { used.add('optimism'); f.push(`Bootstrap validation (${ob.B} resamples): apparent AUC = ${fmt(ob.apparent, 3)}, optimism = ${fmt(ob.optimism, 3)}, optimism-corrected AUC = ${fmt(ob.corrected, 3)}`);
        extra.push(`After internal validation by bootstrapping, the optimism-corrected AUC was ${fmt(ob.corrected, 3)} (apparent AUC ${fmt(ob.apparent, 3)}).`); } }
      // added value of one predictor: continuous NRI and IDI of the model with it against the model without it
      const eN = a.nriVar && kept.find(e => e.col === a.nriVar);
      if (eN && kept.length > 1) { const base = kept.filter(e => e !== eN), rs2 = rows.filter(r => yOk(r) && kept.every(e => e.ok(r)));
        const XB = rs2.map(r => base.flatMap(e => e.terms.map(t => t.get(r)))), XF = rs2.map(r => kept.flatMap(e => e.terms.map(t => t.get(r)))), y2 = rs2.map(yOf);
        const mb = S.logisticRegression(XB, y2), mf = S.logisticRegression(XF, y2);
        if (mb && mf) { const q = S.nriIdi(mb.fitted, mf.fitted, y2), aB = S.aucOf(mb.fitted, y2), aF = S.aucOf(mf.fitted, y2); used.add('nri');
          f.push(`Added value of ${lowerFirst(eN.label)}: AUC ${fmt(aB, 3)} → ${fmt(aF, 3)}, continuous NRI = ${fmt(q.nri, 3)} (95% CI ${fmt(q.nriLo, 3)} to ${fmt(q.nriHi, 3)}, P ${pTxt(q.nriP)}), IDI = ${fmt(q.idi, 3)} (95% CI ${fmt(q.idiLo, 3)} to ${fmt(q.idiHi, 3)}, P ${pTxt(q.idiP)})`);
          extra.push(`Adding ${lowerFirst(eN.label)} to the model ${q.nriP <= alpha || q.idiP <= alpha ? 'significantly improved' : 'did not significantly improve'} risk classification (NRI = ${fmt(q.nri, 3)}, P value ${pTxt(q.nriP)}; IDI = ${fmt(q.idi, 3)}, P value ${pTxt(q.idiP)}).`); } }
      // decision curve: net benefit of the model against treating everyone or no one
      if (a.dca) { const th = Array.from({ length: 19 }, (_, i) => (i + 1) / 20), nb = S.netBenefit(multi.fitted, multi.y, th); used.add('dca');
        figures.push({ sig: true, caption: `Decision curve of the logistic regression model for ${what}`, spec: { type: 'line', categories: th.map(t => `${Math.round(t * 100)}%`), xLabel: 'Threshold probability', yLabel: 'Net benefit', yMin: -0.1,
          series: [{ name: 'Model', values: nb.map(q => q.model) }, { name: 'Treat all', values: nb.map(q => Math.max(-0.1, q.all)) }, { name: 'Treat none', values: nb.map(() => 0) }] } }); }
    }
    // spline: overall and non-linearity Wald tests, and the curve of the effect against the median value
    if (rcsE && multi && multi.cov && kept.includes(rcsE.e)) {
      const off = 1 + kept.slice(0, kept.indexOf(rcsE.e)).reduce((n, x) => n + x.terms.length, 0), idx = rcsE.e.terms.map((_, j) => off + j), beta = multi.terms.map(t => t.B);
      const all = S.waldTest(beta, multi.cov, idx), nl = S.waldTest(beta, multi.cov, idx.slice(1)), t1 = multi.terms[1], z = logistic ? (Math.log(t1.hi) - t1.B) / t1.se : (t1.hi - t1.B) / t1.se;
      if (all && nl) {
        f.push(`${rcsE.e.label}: restricted cubic spline with ${rcsE.kn.length} knots (${rcsE.kn.map(v => fmt(v, d)).join(', ')}), overall Wald χ²(${all.df}) = ${fmt(all.chi, 2)}, P ${pTxt(all.p)}, non-linearity χ²(${nl.df}) = ${fmt(nl.chi, 2)}, P ${pTxt(nl.p)}`);
        extra.push(`The association of ${lowerFirst(plain(rcsE.e.label))} with ${what} was ${all.p <= alpha ? 'significant' : 'insignificant'} (P value ${pTxt(all.p)}) and ${nl.p <= alpha ? 'significantly non-linear' : 'did not depart significantly from linearity'} (P value ${pTxt(nl.p)}).`);
        const ref = S.median(rcsE.xs), x0 = S.quantile(rcsE.xs, 0.05), x1 = S.quantile(rcsE.xs, 0.95), b0 = S.rcsBasis(ref, rcsE.kn), grid = Array.from({ length: 61 }, (_, i) => x0 + (x1 - x0) * i / 60);
        const pts = grid.map(x => { const c = S.rcsBasis(x, rcsE.kn).map((v, j) => v - b0[j]), e = S.sum(c.map((v, j) => v * beta[off + j])), se = Math.sqrt(Math.max(0, S.sum(c.map((v, i) => v * S.sum(c.map((w, j) => w * multi.cov[off + i][off + j])))))); return [e, e - z * se, e + z * se]; });
        const tr = logistic ? Math.exp : v => v;
        figures.push({ sig: all.p <= alpha, caption: `${logistic ? 'Odds ratio' : 'Change'} of ${what} across ${lowerFirst(plain(rcsE.e.label))} (restricted cubic spline, reference ${fmt(ref, d)})`,
          spec: { type: 'curve', x: grid, y: pts.map(q => tr(q[0])), lo: pts.map(q => tr(q[1])), hi: pts.map(q => tr(q[2])), log: logistic, ref: logistic ? 1 : 0, rug: rcsE.xs.slice(0, 600),
            xLabel: columnLabel(cfg, rcsE.e.col), yLabel: logistic ? `Odds ratio (vs ${fmt(ref, d)})` : `Difference (vs ${fmt(ref, d)})`, note: `P non-linearity ${pTxt(nl.p)}` } });
      }
    }
    // nomogram of a logistic model with main effects only
    if (logistic && a.nomogram && multi && !rcsE && !kept.some(e => e.col === '__int')) {
      const beta = multi.terms.map(t => t.B); let off = 1;
      const items = kept.map(e => { const bs = beta.slice(off, off + e.terms.length); off += e.terms.length;
        if (!e.ref) { const xs = rows.filter(e.ok).map(r => toNum(r[e.col])), lo = Math.min(...xs), hi = Math.max(...xs), sc = niceScale(lo, hi, 6), vals = [];
          for (let v = sc.min; v <= sc.max + 1e-9; v += sc.step) if (v >= lo - 1e-9 && v <= hi + 1e-9) vals.push(+v.toFixed(10));
          if (vals.length < 2) vals.splice(0, vals.length, lo, hi);
          return { label: plain(e.label), pts: vals.map(v => ({ c: bs[0] * v, text: String(+v.toPrecision(6)) })) }; }
        return { label: plain(e.label), pts: [{ c: 0, text: e.ref }, ...e.terms.map((t, j) => ({ c: bs[j], text: t.label.slice(e.label.length + 2, t.label.lastIndexOf(' vs ')) }))] }; });
      const mn = items.map(it => Math.min(...it.pts.map(q => q.c))), rg = items.map((it, i) => Math.max(...it.pts.map(q => q.c)) - mn[i]), Rm = Math.max(...rg);
      if (Rm > 0) { const totalMax = S.sum(rg) / Rm * 100, base = beta[0] + S.sum(mn), sc = niceScale(0, totalMax, 8), total = [];
        for (let v = 0; v <= totalMax + 1e-9; v += sc.step) total.push({ pos: v, text: String(+v.toFixed(6)) });
        const prob = [0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99].map(pp => ({ pos: (Math.log(pp / (1 - pp)) - base) * 100 / Rm, text: String(pp) })).filter(q => q.pos >= 0 && q.pos <= totalMax);
        used.add('nomogram');
        figures.push({ sig: true, caption: `Nomogram of the logistic regression model for ${what}`, spec: { type: 'nomogram', rows: items.map((it, i) => ({ label: it.label, ticks: it.pts.map(q => ({ pos: (q.c - mn[i]) / Rm * 100, text: q.text })) })), total, totalMax, prob, probLabel: `Probability of ${what}` } }); }
    }
    // the model as an equation (and a risk calculator from step 11)
    let calc = null;
    if (a.calc && multi && !rcsE) { const tl = kept.flatMap(e => e.terms.map(t => ({ label: plain(t.label), dummy: / vs /.test(t.label) }))), B = multi.terms.map(t => t.B);
      calc = { logistic, b0: B[0], terms: tl.map((t, i) => ({ ...t, B: B[i + 1] })), outcome: logistic ? eventName(cfg, a) : plain(outLabel) };
      const eq = `${fmt(B[0], 4)}${tl.map((t, i) => ` ${B[i + 1] < 0 ? '−' : '+'} ${fmt(Math.abs(B[i + 1]), 4)} × ${t.label}`).join('')}`;
      f.push(logistic ? `Risk equation: P = 1 / (1 + e^−(${eq}))` : `Equation: ${plain(outLabel)} = ${eq}`); }
    if (a.forest) { const fg = forestFigure(terms, logistic ? 'logistic' : 'linear', what, alpha, d); if (fg) figures.unshift(fg); }
    const phr = x => logistic
      ? `${lowerFirst(x.label)} (OR = ${fmt(x.t.or, 2)}, 95% CI ${fmt(x.t.lo, 2)}-${fmt(x.t.hi, 2)}, P value ${pTxt(x.t.p)})`
      : `${lowerFirst(x.label)} (B = ${fmt(x.t.B, d)}, 95% CI ${fmt(x.t.lo, d)} to ${fmt(x.t.hi, d)}, P value ${pTxt(x.t.p)})`;
    const sent = [];
    if (multi) {
      if (sigM.length) sent.push(`In ${preds.length > 1 ? 'multivariable ' : ''}${logistic ? 'logistic' : 'linear'} regression, ${listJoin(sigM.map(phr))} ${sigM.length > 1 ? 'were independent predictors' : 'was a significant predictor'} of ${what}.`);
      else sent.push(`None of the studied variables was a significant ${preds.length > 1 ? 'independent ' : ''}predictor of ${what} in ${logistic ? 'logistic' : 'linear'} regression.`);
      sent.push(logistic ? `The model was ${multi.pModel <= alpha ? 'statistically significant' : 'insignificant'} (P value ${pTxt(multi.pModel)}, Nagelkerke R² = ${fmt(multi.nagelkerke, 3)}).`
        : `The model was ${multi.pModel <= alpha ? 'statistically significant' : 'insignificant'} (P value ${pTxt(multi.pModel)}) and explained ${fmt(100 * multi.r2, 1)}% of the variance of ${lowerFirst(plain(outLabel))} (R² = ${fmt(multi.r2, 3)}).`);
    } else sent.push(noneSig ? `No variable was significantly associated with ${what} in univariable analysis (P < ${screenCut(a.screenP)}), so no multivariable model was built.` : 'The model could not be estimated: too few complete cases or perfectly collinear predictors.');
    if (multi && a.method === 'screen' && kept.length < preds.length) sent.push(`Only the ${kept.length} variable${kept.length > 1 ? 's' : ''} with a univariable P value below ${screenCut(a.screenP)} entered the multivariable model.`);
    if (a.commentDetail === 'detailed' && multi) {
      const ns = terms.filter(x => x.m && !(x.m.p <= alpha));
      sigM.forEach(x => {
        const per = / vs /.test(x.label) ? 'compared with the reference category' : 'for each one-unit increase';
        sent.push(logistic ? `For ${lowerFirst(x.label)}, the odds of ${what} were ${fmt(Math.abs(x.t.or - 1) * 100, 0)}% ${x.t.or >= 1 ? 'higher' : 'lower'} ${per} (OR = ${fmt(x.t.or, 2)}).`
          : `${per === 'for each one-unit increase' ? 'Each one-unit increase in' : 'Compared with the reference category,'} ${lowerFirst(x.label)} ${per === 'for each one-unit increase' ? 'was associated with a change of' : 'was associated with a difference of'} ${fmt(x.t.B, d)} in ${what} (95% CI ${fmt(x.t.lo, d)} to ${fmt(x.t.hi, d)}).`);
      });
      if (ns.length) sent.push(`${cap(listJoin(ns.map(x => `${lowerFirst(x.label)} (P value ${pTxt(x.m.p)})`)))} ${ns.length > 1 ? 'were' : 'was'} not significant in the multivariable model.`);
    }
    if (uni && multi && preds.length > 1) {
      if (uSig.length) sent.unshift(`In univariable analysis, ${listJoin(uSig.map(x => lowerFirst(x.label)))} ${uSig.length > 1 ? 'were' : 'was'} significantly associated with ${what}.`);
    }
    sent.push(...extra);
    return {
      kind: 'regression', title: `${logistic ? 'Logistic' : 'Linear'} regression analysis for prediction of ${logistic ? eventName(cfg, a) : lowerFirst(outLabel)}`,
      head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '), figures, meta: withCtx({ multi, uni, calc }, { kind: logistic ? 'logistic' : 'linear', preds, kept, multi, uni, terms, fitOn, yOf, yOk, outLabel, what })
    };
  }

  /* ---------- stage 8: further models ---------- */
  const estE = (t, dd = 2) => `${fmt(t.e, dd)} (${fmt(t.elo, dd)}-${fmt(t.ehi, dd)})`;
  // design matrix of the predictors on the complete rows
  function design(a, cfg, rows, okY) {
    const preds = (a.predictors || []).filter(c => c !== a.outcome).map(c => encode(cfg, rows, c)).filter(e => e.terms.length);
    const rs = rows.filter(r => okY(r) && preds.every(e => e.ok(r)));
    return { preds, rs, X: rs.map(r => preds.flatMap(e => e.terms.map(t => t.get(r)))), labels: preds.flatMap(e => e.terms.map(t => t.label)), refs: preds.filter(e => e.ref).map(e => `${e.label}: reference = ${e.ref}`) };
  }
  // count outcomes: Poisson or negative binomial regression, incidence rate ratios
  function countSection(a, cfg, rows, alpha, d, used) {
    const D = design(a, cfg, rows, r => { const v = toNum(r[a.outcome]); return isFinite(v) && v >= 0 && Math.round(v) === v; }); if (!D.preds.length || D.rs.length < D.labels.length + 5) return null;
    const y = D.rs.map(r => toNum(r[a.outcome])), nb = a.family === 'negbin' || (a.family === 'auto' && (S.poissonReg(D.X, y) || {}).dispersion > 1.5);
    const m = nb ? S.negBinReg(D.X, y) : S.poissonReg(D.X, y); if (!m) return null; used.add(nb ? 'negbin' : 'poisson');
    const lab = plain(columnLabel(cfg, a.outcome)), sig = D.labels.map((l, i) => [l, m.terms[i + 1]]).filter(([, t]) => t.p <= alpha);
    return { kind: 'count', title: `${nb ? 'Negative binomial' : 'Poisson'} regression analysis of ${lowerFirst(lab)}`, head: ['', 'IRR (95% CI)', 'P value'],
      rows: D.labels.map((l, i) => [{ t: [l], b: true }, { t: [estE(m.terms[i + 1])] }, { t: [fmtP(m.terms[i + 1].p, alpha)] }]),
      footnote: [sig.length ? `*: Significant as P value ≤ ${alpha}` : '', 'IRR: Incidence rate ratio', 'CI: Confidence interval', `Model: n=${m.n}${nb ? `, dispersion α = ${fmt(m.alpha, 3)}` : `, Pearson dispersion = ${fmt(m.dispersion, 2)}`}`, ...D.refs].filter(Boolean).join(', ') + '.',
      comment: sig.length ? `${cap(listJoin(sig.map(([l, t]) => `${lowerFirst(plain(l))} (IRR = ${fmt(t.e, 2)}, 95% CI ${fmt(t.elo, 2)}-${fmt(t.ehi, 2)}, P value ${pTxt(t.p)})`)))} ${sig.length > 1 ? 'were' : 'was'} significantly associated with ${lowerFirst(lab)}.`
        : `None of the studied variables was significantly associated with ${lowerFirst(lab)}.`, figures: [], meta: { m } };
  }
  // ordinal (proportional odds) and multinomial logistic regression
  function ordinalSection(a, cfg, rows, alpha, d, used) {
    const lv = levelsOf(cfg, rows, a.outcome); if (lv.length < 3) return null;
    const D = design(a, cfg, rows, r => lv.includes(toCat(r[a.outcome]))); if (!D.preds.length || D.rs.length < D.labels.length + 10) return null;
    const y = D.rs.map(r => lv.indexOf(toCat(r[a.outcome]))), lab = plain(columnLabel(cfg, a.outcome));
    if (a.type === 'ordinal') {
      const m = S.ordinalLogit(D.X, y, lv.length); if (!m) return null; used.add('ordinal');
      const sig = D.labels.map((l, i) => [l, m.terms[i]]).filter(([, t]) => t.p <= alpha);
      return { kind: 'ordinal', title: `Ordinal logistic regression analysis of ${lowerFirst(lab)}`, head: ['', 'OR (95% CI)', 'P value'],
        rows: D.labels.map((l, i) => [{ t: [l], b: true }, { t: [estE(m.terms[i])] }, { t: [fmtP(m.terms[i].p, alpha)] }]),
        footnote: [sig.length ? `*: Significant as P value ≤ ${alpha}` : '', `OR: odds ratio of a higher category of ${lowerFirst(lab)} (${lv.join(' < ')})`, 'CI: Confidence interval',
          `Model: n=${D.rs.length}, χ²(${m.df}) = ${fmt(m.chi, 2)}, P ${pTxt(m.p)}, McFadden R² = ${fmt(m.mcfadden, 3)}`, ...D.refs].filter(Boolean).join(', ') + '.',
        comment: sig.length ? `${cap(listJoin(sig.map(([l, t]) => `${lowerFirst(plain(l))} (OR = ${fmt(t.e, 2)}, 95% CI ${fmt(t.elo, 2)}-${fmt(t.ehi, 2)}, P value ${pTxt(t.p)})`)))} ${sig.length > 1 ? 'were' : 'was'} significantly associated with a higher category of ${lowerFirst(lab)}.`
          : `None of the studied variables was significantly associated with ${lowerFirst(lab)}.`, figures: [], meta: { m } };
    }
    const m = S.multinomLogit(D.X, y, lv.length); if (!m) return null; used.add('multinom');
    const head = ['', ...lv.slice(1).flatMap(l => [`${l}: OR (95% CI)`, 'P value'])];
    const sig = []; const trows = D.labels.map((l, i) => [{ t: [l], b: true }, ...m.byCat.flatMap((c, k) => { const t = c[i + 1]; if (t.p <= alpha) sig.push(`${lowerFirst(plain(l))} for ${lv[k + 1]} (OR = ${fmt(t.e, 2)}, P value ${pTxt(t.p)})`); return [{ t: [estE(t)] }, { t: [fmtP(t.p, alpha)] }]; })]);
    return { kind: 'multinom', title: `Multinomial logistic regression analysis of ${lowerFirst(lab)} (reference: ${lv[0]})`, head, rows: trows,
      footnote: [sig.length ? `*: Significant as P value ≤ ${alpha}` : '', `OR: odds ratio of each category against ${lv[0]}`, 'CI: Confidence interval', `Model: n=${D.rs.length}, χ²(${m.df}) = ${fmt(m.chi, 2)}, P ${pTxt(m.p)}, McFadden R² = ${fmt(m.mcfadden, 3)}`, ...D.refs].filter(Boolean).join(', ') + '.',
      comment: sig.length ? `Compared with ${lv[0]}, there were significant associations for ${listJoin(sig)}.` : `None of the studied variables was significantly associated with ${lowerFirst(lab)}.`, figures: [], meta: { m } };
  }
  // method comparison: Passing-Bablok or Deming regression (does method B agree with method A?)
  function methodSection(a, cfg, rows, alpha, d, used) {
    if (!a.second) return null; const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && isFinite(toNum(r[a.second]))); if (rs.length < 8) return null;
    const x = rs.map(r => toNum(r[a.outcome])), y = rs.map(r => toNum(r[a.second])), pb = a.method !== 'deming', m = pb ? S.passingBablok(x, y) : S.deming(x, y); used.add(pb ? 'passing' : 'deming');
    const la = plain(columnLabel(cfg, a.outcome)), lb = plain(columnLabel(cfg, a.second)), okS = m.loS <= 1 && m.hiS >= 1, okI = m.loI <= 0 && m.hiI >= 0;
    const lo = Math.min(...x, ...y), hi = Math.max(...x, ...y);
    return { kind: 'methodcomp', title: `${pb ? 'Passing-Bablok' : 'Deming'} regression of ${lowerFirst(lb)} on ${lowerFirst(la)} (n=${rs.length})`, head: ['', 'Estimate', '95% CI', 'Interpretation'],
      rows: [[{ t: ['Slope'], b: true }, { t: [fmt(m.slope, 3)] }, { t: [`${fmt(m.loS, 3)} to ${fmt(m.hiS, 3)}`] }, { t: [okS ? 'CI includes 1: no proportional difference' : 'Proportional difference'] }],
        [{ t: ['Intercept'], b: true }, { t: [fmt(m.intercept, 3)] }, { t: [`${fmt(m.loI, 3)} to ${fmt(m.hiI, 3)}`] }, { t: [okI ? 'CI includes 0: no constant difference' : 'Constant difference'] }]],
      footnote: `${pb ? 'Passing-Bablok regression (rank-based CIs)' : 'Deming regression with equal error variances (jackknife CIs)'}; the methods agree when the CI of the slope includes 1 and that of the intercept includes 0.`,
      comment: `${okS && okI ? `${cap(lb)} agreed with ${lowerFirst(la)}: there was no significant constant or proportional difference` : `${cap(lb)} differed from ${lowerFirst(la)}, with ${[!okI && 'a constant', !okS && 'a proportional'].filter(Boolean).join(' and ')} difference`} (slope ${fmt(m.slope, 3)}, 95% CI ${fmt(m.loS, 3)} to ${fmt(m.hiS, 3)}; intercept ${fmt(m.intercept, 3)}, 95% CI ${fmt(m.loI, 3)} to ${fmt(m.hiI, 3)}).`,
      figures: [{ sig: true, caption: `${pb ? 'Passing-Bablok' : 'Deming'} regression of ${lowerFirst(lb)} on ${lowerFirst(la)}`, spec: { type: 'scatter', x, y, xLabel: la, yLabel: lb, lines: [{ a: m.intercept, b: m.slope, label: 'Fit' }, { a: 0, b: 1, label: 'Identity', dash: true }], noFit: true } }], meta: { m } };
  }
  // principal component analysis of questionnaire items (varimax-rotated loadings)
  function pcaSection(a, cfg, rows, alpha, d, used) {
    const cols = (a.predictors || []).filter(c => isNumberColumn(rows, c)); if (cols.length < 3) return null;
    const rs = rows.filter(r => cols.every(c => isFinite(toNum(r[c])))); if (rs.length < cols.length + 5) return null;
    const m = S.pca(rs.map(r => cols.map(c => toNum(r[c]))), +a.nComp || 0); used.add('pca');
    const L = m.k > 1 ? m.rotated : m.loadings, head = ['Item', ...Array.from({ length: m.k }, (_, j) => `Component ${j + 1}`)];
    const trows = cols.map((c, i) => [{ t: [plain(columnLabel(cfg, c))], b: true }, ...L[i].map(v => ({ t: [fmt(v, 2)], b: Math.abs(v) >= 0.4 }))]);
    trows.push([{ t: ['Eigenvalue'], b: true }, ...m.values.slice(0, m.k).map(v => ({ t: [fmt(v, 2)] }))], [{ t: ['% of variance'], b: true }, ...m.explained.slice(0, m.k).map(v => ({ t: [fmt(100 * v, 1)] }))]);
    const cum = 100 * S.sum(m.explained.slice(0, m.k));
    return { kind: 'pca', title: `Principal component analysis of ${cols.length} items (n=${rs.length})`, head, rows: trows,
      footnote: `${m.k > 1 ? 'Varimax-rotated loadings' : 'Loadings'}; loadings of at least 0.40 in bold; components with an eigenvalue above 1${+a.nComp ? ' (or the number chosen)' : ''}; KMO = ${fmt(m.kmo, 2)}; Bartlett's test χ²(${m.bartlett.df}) = ${fmt(m.bartlett.chi, 2)}, P ${pTxt(m.bartlett.p)}.`,
      comment: `The data were ${m.kmo >= 0.6 && m.bartlett.p <= alpha ? '' : 'not well '}suitable for factor analysis (KMO = ${fmt(m.kmo, 2)}, Bartlett's test P value ${pTxt(m.bartlett.p)}). ${m.k} component${m.k > 1 ? 's' : ''} explained ${fmt(cum, 1)}% of the total variance.`,
      figures: [{ sig: true, caption: 'Scree plot of the eigenvalues', spec: { type: 'line', categories: m.values.map((_, i) => String(i + 1)), xLabel: 'Component', yLabel: 'Eigenvalue', refLine: 1, legend: false, series: [{ name: 'Eigenvalue', values: m.values }] } }], meta: { m } };
  }
  // partial correlation of two variables controlling for covariates
  function partialSection(a, cfg, rows, alpha, d, used) {
    const cov = (a.predictors || []).filter(c => c !== a.outcome && c !== a.second && isNumberColumn(rows, c)); if (!a.second || !cov.length) return null;
    const rs = rows.filter(r => [a.outcome, a.second, ...cov].every(c => isFinite(toNum(r[c])))); if (rs.length < cov.length + 5) return null;
    const x = rs.map(r => toNum(r[a.outcome])), y = rs.map(r => toNum(r[a.second])), q = S.partialCorr(x, y, rs.map(r => cov.map(c => toNum(r[c])))), z = S.pearson(x, y); used.add('partial');
    const la = plain(columnLabel(cfg, a.outcome)), lb = plain(columnLabel(cfg, a.second)), lc = listJoin(cov.map(c => lowerFirst(plain(columnLabel(cfg, c)))));
    return { kind: 'partial', title: `Correlation between ${lowerFirst(la)} and ${lowerFirst(lb)} controlling for ${lc}`, head: ['', 'r', 'P value', 'n'],
      rows: [[{ t: ['Simple (Pearson)'], b: true }, { t: [fmt(z.r, 2)] }, { t: [fmtP(z.p, alpha)] }, { t: [String(rs.length)] }], [{ t: [`Partial (controlling for ${lc})`], b: true }, { t: [fmt(q.r, 2)] }, { t: [fmtP(q.p, alpha)] }, { t: [String(rs.length)] }]],
      footnote: `Partial correlation by the residual method, df = ${q.df}.`, comment: `After controlling for ${lc}, the correlation between ${lowerFirst(la)} and ${lowerFirst(lb)} was ${q.p <= alpha ? 'significant' : 'insignificant'} (partial r = ${fmt(q.r, 2)}, P value ${pTxt(q.p)}; simple r = ${fmt(z.r, 2)}).`, figures: [], meta: { q } };
  }
  // two-way ANOVA: the study groups × a second factor, with their interaction
  function anova2Section(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G; if (!a.second || groups.length < 2) return null;
    const lv = levelsOf(cfg, rows, a.second), rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && lv.includes(toCat(r[a.second])) && groups.includes(groupOf(cfg, r))); if (lv.length < 2 || rs.length < 8) return null;
    const m = S.twoWayAnova(rs.map(r => toNum(r[a.outcome])), rs.map(r => groups.indexOf(groupOf(cfg, r))), rs.map(r => lv.indexOf(toCat(r[a.second]))), groups.length, lv.length); if (!m) return null; used.add('anova2');
    const lb = plain(columnLabel(cfg, a.second)), lo = plain(columnLabel(cfg, a.outcome)), R = (n, x) => [{ t: [n], b: true }, { t: [fmt(x.ss, 2)] }, { t: [String(x.df)] }, { t: [fmt(x.ss / x.df, 2)] }, { t: [fmt(x.F, 2)] }, { t: [fmtP(x.p, alpha)] }, { t: [fmt(x.eta, 3)] }];
    const cells = groups.map((g, gi) => lv.map(l => { const v = rs.filter(r => groupOf(cfg, r) === g && toCat(r[a.second]) === l).map(r => toNum(r[a.outcome])); return v.length ? `${fmt(S.mean(v), d)} ± ${fmt(v.length > 1 ? S.sd(v) : 0, d)} (n=${v.length})` : '—'; }));
    return { kind: 'anova2', title: `Two-way ANOVA of ${lowerFirst(lo)}: study group × ${lowerFirst(lb)}`, head: ['Source', 'Sum of squares', 'df', 'Mean square', 'F', 'P value', 'Partial η²'],
      rows: [R('Study group', m.A), R(lb, m.B), R(`Group × ${lowerFirst(lb)}`, m.AB), [{ t: ['Error'], b: true }, { t: [fmt(m.error.ss, 2)] }, { t: [String(m.error.df)] }, { t: [fmt(m.error.ms, 2)] }, { t: [''] }, { t: [''] }, { t: [''] }],
        ...groups.map((g, gi) => [{ t: [gl[gi]], b: true }, { t: [lv.map((l, li) => `${l}: ${cells[gi][li]}`).join('; ')], span: 6 }])],
      footnote: 'Type II sums of squares; the last rows give the mean ± SD of each cell.', comment: `${cap(lowerFirst(lo))} ${m.A.p <= alpha ? 'differed significantly' : 'did not differ significantly'} between the study groups (P value ${pTxt(m.A.p)}) and ${m.B.p <= alpha ? 'differed significantly' : 'did not differ significantly'} by ${lowerFirst(lb)} (P value ${pTxt(m.B.p)}); the group × ${lowerFirst(lb)} interaction was ${m.AB.p <= alpha ? 'significant' : 'insignificant'} (P value ${pTxt(m.AB.p)}).`,
      figures: [], meta: { m } };
  }
  // simple mediation: X → M → Y
  function mediationSection(a, cfg, rows, alpha, d, used) {
    if (!a.second || !a.xvar) return null; const rs = rows.filter(r => [a.xvar, a.second, a.outcome].every(c => isFinite(toNum(r[c])))); if (rs.length < 10) return null;
    const m = S.mediation(rs.map(r => toNum(r[a.xvar])), rs.map(r => toNum(r[a.second])), rs.map(r => toNum(r[a.outcome])), 2000, 1); if (!m) return null; used.add('mediation');
    const lx = plain(columnLabel(cfg, a.xvar)), lm = plain(columnLabel(cfg, a.second)), ly = plain(columnLabel(cfg, a.outcome)), T = t => [{ t: [fmt(t.B, 3)] }, { t: [`${fmt(t.lo, 3)} to ${fmt(t.hi, 3)}`] }, { t: [fmtP(t.p, alpha)] }];
    const sigInd = !(m.bootLo <= 0 && m.bootHi >= 0);
    return { kind: 'mediation', title: `Mediation of the effect of ${lowerFirst(lx)} on ${lowerFirst(ly)} by ${lowerFirst(lm)} (n=${rs.length})`, head: ['Path', 'Estimate', '95% CI', 'P value'],
      rows: [[{ t: [`a: ${lx} → ${lm}`], b: true }, ...T(m.a)], [{ t: [`b: ${lm} → ${ly} (adjusted for ${lowerFirst(lx)})`], b: true }, ...T(m.b)], [{ t: [`c: total effect of ${lx}`], b: true }, ...T(m.c)], [{ t: [`c′: direct effect of ${lx}`], b: true }, ...T(m.cPrime)],
        [{ t: ['Indirect effect (a × b)'], b: true }, { t: [fmt(m.indirect, 3)] }, { t: [`${fmt(m.bootLo, 3)} to ${fmt(m.bootHi, 3)}`] }, { t: [`Sobel ${fmtP(m.sobelP, alpha)}`] }]],
      footnote: `Unstandardized coefficients of linear regressions; the CI of the indirect effect is a percentile bootstrap (2000 resamples); proportion mediated = ${fmt(100 * m.propMediated, 1)}%.`,
      comment: `The indirect effect of ${lowerFirst(lx)} on ${lowerFirst(ly)} through ${lowerFirst(lm)} was ${sigInd ? 'significant' : 'insignificant'} (a × b = ${fmt(m.indirect, 3)}, 95% bootstrap CI ${fmt(m.bootLo, 3)} to ${fmt(m.bootHi, 3)}), ${sigInd ? `accounting for ${fmt(100 * m.propMediated, 1)}% of the total effect` : 'so no mediation was shown'}; the direct effect was ${m.cPrime.p <= alpha ? 'significant' : 'insignificant'} (c′ = ${fmt(m.cPrime.B, 3)}, P value ${pTxt(m.cPrime.p)}).`,
      figures: [], meta: { m } };
  }
  // propensity scores: balance of the covariates before matching, after 1:1 matching and after weighting, and the outcome in the matched sample
  function psmSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G; if (groups.length !== 2) return null;
    const D = design(a, cfg, rows, r => groups.includes(groupOf(cfg, r))); if (!D.preds.length || D.rs.length < 20) return null;
    const tr = D.rs.map(r => +(groupOf(cfg, r) === groups[0])), lm = S.logisticRegression(D.X, tr); if (!lm) return null;
    const ps = lm.fitted.map(p => Math.min(Math.max(p, 1e-6), 1 - 1e-6)), mt = S.propensityMatch(ps, tr, +a.caliper || 0.2); used.add('psm');
    const idx = mt.pairs.flat(), sub = (arr, I) => I.map(i => arr[i]);
    const head = ['Covariate', `SMD before (n=${D.rs.length})`, `SMD matched (${mt.pairs.length} pairs)`, 'SMD weighted (IPTW)'];
    const trows = D.labels.map((l, j) => { const x = D.X.map(r => r[j]); const b = S.smd(x, tr), mm = S.smd(sub(x, idx), sub(tr, idx)), w = S.smd(x, tr, mt.weights);
      return [{ t: [l], b: true }, { t: [fmt(b, 3)] }, { t: [fmt(mm, 3)], b: Math.abs(mm) >= 0.1 }, { t: [fmt(w, 3)], b: Math.abs(w) >= 0.1 }]; });
    const sent = [`Propensity scores were estimated from ${listJoin(D.preds.map(e => lowerFirst(plain(e.label))))}; ${mt.pairs.length} of ${tr.filter(Boolean).length} patients of ${gl[0]} were matched 1:1 to patients of ${gl[1]}.`];
    // outcome in the matched sample
    if (a.outcome) { const M = sub(D.rs, idx), isNum = isNumberColumn(rows, a.outcome);
      if (isNum) { const g1 = M.filter(r => groupOf(cfg, r) === groups[0]).map(r => toNum(r[a.outcome])).filter(isFinite), g2 = M.filter(r => groupOf(cfg, r) === groups[1]).map(r => toNum(r[a.outcome])).filter(isFinite);
        if (g1.length > 1 && g2.length > 1) { const t = S.tTest(g1, g2); trows.push([{ t: [`Outcome: ${plain(columnLabel(cfg, a.outcome))}`], b: true }, { t: [`${gl[0]} ${fmt(S.mean(g1), d)} ± ${fmt(S.sd(g1), d)} vs ${gl[1]} ${fmt(S.mean(g2), d)} ± ${fmt(S.sd(g2), d)}, P ${pTxt(t.p)}`], span: 3 }]);
          sent.push(`In the matched sample, ${lowerFirst(plain(columnLabel(cfg, a.outcome)))} ${t.p <= alpha ? 'differed significantly' : 'did not differ significantly'} between the groups (P value ${pTxt(t.p)}).`); } }
      else { const lv = levelsOf(cfg, M, a.outcome); if (lv.length >= 2) { const tab = lv.map(l => groups.map(g => M.filter(r => groupOf(cfg, r) === g && toCat(r[a.outcome]) === l).length)), cs = S.chiSquare(tab);
        trows.push([{ t: [`Outcome: ${plain(columnLabel(cfg, a.outcome))}`], b: true }, { t: [`${lv[0]}: ${tab[0].map((c, gi) => `${gl[gi]} ${c}`).join(' vs ')}, P ${pTxt(cs.p)}`], span: 3 }]);
        sent.push(`In the matched sample, ${lowerFirst(plain(columnLabel(cfg, a.outcome)))} ${cs.p <= alpha ? 'differed significantly' : 'did not differ significantly'} between the groups (P value ${pTxt(cs.p)}).`); } } }
    const worst = Math.max(...trows.slice(0, D.labels.length).map(r => Math.abs(parseFloat(r[2].t[0])) || 0));
    sent.splice(1, 0, `After matching, ${worst < 0.1 ? 'every covariate was balanced (standardized mean difference < 0.1)' : `the largest standardized mean difference was ${fmt(worst, 2)}`}.`);
    return { kind: 'psm', title: `Propensity-score matching of ${gl[0]} and ${gl[1]}`, head, rows: trows,
      footnote: `SMD: standardized mean difference (|SMD| ≥ 0.1 in bold); 1:1 nearest-neighbour matching without replacement, caliper ${+a.caliper || 0.2} SD of the logit of the propensity score; IPTW: inverse probability of treatment weights.`,
      comment: sent.join(' '), figures: [{ sig: true, caption: 'Covariate balance before and after matching', spec: { type: 'forest', ref: 0, xLabel: 'Standardized mean difference', valHead: 'Before → matched',
        rows: D.labels.map((l, j) => { const x = D.X.map(r => r[j]), b = S.smd(x, tr), mm = S.smd(sub(x, idx), sub(tr, idx)); return { label: plain(l), est: mm, lo: Math.min(mm, b), hi: Math.max(mm, b), p: 1, text: `${fmt(b, 2)} → ${fmt(mm, 2)}` }; }) } }], meta: { mt } };
  }
  // linear mixed model of a repeated outcome: group, time (categorical), group × time and covariates, a random intercept per patient
  function lmmSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, v = cfg.variables.find(x => x.id === a.rvar && x.kind === 'repeated'); if (!v) return null;
    const cov = (a.predictors || []).map(c => encode(cfg, rows, c)).filter(e => e.terms.length), T = v.cols.length, k = groups.length;
    const y = [], X = [], sid = [];
    rows.forEach((r, ri) => { const gi = groups.indexOf(groupOf(cfg, r)); if (gi < 0 || !cov.every(e => e.ok(r))) return; const cv = cov.flatMap(e => e.terms.map(t => t.get(r)));
      v.cols.forEach((c, t) => { const val = toNum(r[c.col]); if (!isFinite(val)) return; const gd = Array.from({ length: k - 1 }, (_, q) => +(gi === q + 1)), td = Array.from({ length: T - 1 }, (_, q) => +(t === q + 1));
        y.push(val); sid.push(ri); X.push([1, ...gd, ...td, ...gd.flatMap(g => td.map(tt => g * tt)), ...cv]); }); });
    if (y.length < X[0].length + 10) return null;
    const m = S.lmmRandomIntercept(y, X, sid); if (!m) return null; used.add('lmmAdv');
    const ix = (s0, n) => Array.from({ length: n }, (_, q) => s0 + q), Gi = ix(1, k - 1), Ti = ix(k, T - 1), Ii = ix(k + T - 1, (k - 1) * (T - 1)), Ci = ix(k + T - 1 + (k - 1) * (T - 1), cov.reduce((n, e) => n + e.terms.length, 0));
    // with the interaction in the model, the group term compares the groups at the first time point and the time term is the change in the first group
    const tLab = c => c.label || cfg.tpLabels[c.tp] || c.tp, tps = v.cols.map(tLab), inter = k > 1;
    const W = [[inter ? `Study group (at ${tps[0]})` : 'Study group', m.wald(Gi)], [inter ? `Time (in ${gl[0]})` : 'Time', m.wald(Ti)], ['Group × time', inter ? m.wald(Ii) : null]].filter(x => x[1] && x[1].df > 0);
    const trows = W.map(([n, w]) => [{ t: [n], b: true }, { t: [`χ²(${w.df}) = ${fmt(w.chi, 2)}`] }, { t: [fmtP(w.p, alpha)] }]);
    const cl = cov.flatMap(e => e.terms.map(t => t.label)), lab = lowerFirst(plain(v.label)), us = unitSuffix(unitOfVar(v)), Un = x => `${x}${us}`;
    const cterms = Ci.map((j, q) => { const B = m.beta[j], se = m.se[j], z = B / se; return { label: cl[q], B, lo: B - S.ZC() * se, hi: B + S.ZC() * se, z, p: 2 * jStat.normal.cdf(-Math.abs(z), 0, 1) }; });
    cterms.forEach(c => { trows.push([{ t: [`${c.label} (B = ${fmt(c.B, d)}, 95% CI ${fmt(c.lo, d)} to ${fmt(c.hi, d)})`], b: true }, { t: [`z = ${fmt(c.z, 2)}`] }, { t: [fmtP(c.p, alpha)] }]); });
    // model-based (adjusted) means of each group at each time, at the mean of the covariates
    const cm = Ci.map(j => S.mean(X.map(r => r[j])));
    const est = (g, t) => { const gd = Array.from({ length: k - 1 }, (_, q) => +(g === q + 1)), td = Array.from({ length: T - 1 }, (_, q) => +(t === q + 1)), x = [1, ...gd, ...td, ...gd.flatMap(z => td.map(tt => z * tt)), ...cm];
      const mu = x.reduce((s2, v2, j) => s2 + v2 * m.beta[j], 0), se = Math.sqrt(Math.max(0, x.reduce((s2, v2, a2) => s2 + v2 * x.reduce((s3, w2, b2) => s3 + m.cov[a2][b2] * w2, 0), 0))); return { mu, lo: mu - S.ZC() * se, hi: mu + S.ZC() * se }; };
    const first = Array.from({ length: k }, (_, g) => est(g, 0)), last = Array.from({ length: k }, (_, g) => est(g, T - 1)), where = g => k > 1 ? gl[g] : 'the studied patients';
    // "fell from 61.7 to 41.2 in A and from 64.5 to 52.0 in B": the verb once when every group moves the same way
    const dir = g => { const dl = last[g].mu - first[g].mu; return Math.abs(dl) < 1e-9 ? 'stayed at' : dl < 0 ? 'fell from' : 'rose from'; }, same = Array.from({ length: k }, (_, g) => dir(g)).every((x, _, arr) => x === arr[0]);
    const course = g => `${!same || g === 0 ? dir(g) + ' ' : dir(g) === 'stayed at' ? 'at ' : 'from '}${Un(fmt(first[g].mu, d))}${dir(g) === 'stayed at' ? '' : ` to ${Un(fmt(last[g].mu, d))}`} in ${where(g)}`;
    const wG = W.find(x => x[0].startsWith('Study group')), wT = W.find(x => x[0].startsWith('Time')), wi = W.find(x => x[0] === 'Group × time'), adj = cl.length ? ` after adjustment for ${listJoin(cov.map(e => lowerFirst(plain(e.label))))}` : '';
    const sent = [];
    sent.push(`From ${lowerFirst(tps[0])} to ${lowerFirst(tps[T - 1])}, the adjusted mean ${lab} ${listJoin(Array.from({ length: k }, (_, g) => course(g)))}.`);
    if (wi) {
      sent.push(wi[1].p <= alpha ? `The change over time differed significantly between the groups${adj} (group × time χ²(${wi[1].df}) = ${fmt(wi[1].chi, 2)}, P value ${pTxt(wi[1].p)}).` : `The change over time did not differ significantly between the groups${adj} (group × time χ²(${wi[1].df}) = ${fmt(wi[1].chi, 2)}, P value ${pTxt(wi[1].p)}).`);
      if (wG) sent.push(`At ${lowerFirst(tps[0])}, the groups ${wG[1].p <= alpha ? 'differed significantly' : 'were comparable'} (P value ${pTxt(wG[1].p)})${T > 1 && wT ? `, and ${lab} changed ${wT[1].p <= alpha ? 'significantly' : 'insignificantly'} over time in ${gl[0]} (P value ${pTxt(wT[1].p)})` : ''}.`);
    } else if (wT) sent.push(`${cap(lab)} changed ${wT[1].p <= alpha ? 'significantly' : 'insignificantly'} over time${adj} (χ²(${wT[1].df}) = ${fmt(wT[1].chi, 2)}, P value ${pTxt(wT[1].p)}).`);
    const sigC = cterms.filter(c => c.p <= alpha), nsC = cterms.filter(c => c.p > alpha);
    if (sigC.length) sent.push(`${cap(listJoin(sigC.map(c => `${lowerFirst(plain(c.label))} (B = ${fmt(c.B, d)}, 95% CI ${fmt(c.lo, d)} to ${fmt(c.hi, d)}, P value ${pTxt(c.p)})`)))} ${sigC.length > 1 ? 'were' : 'was'} independently associated with ${lab}.`);
    if (nsC.length && (a.commentDetail === 'detailed' || !sigC.length)) sent.push(`${cap(listJoin(nsC.map(c => lowerFirst(plain(c.label)))))} ${nsC.length > 1 ? 'were' : 'was'} not significantly associated with ${lab}.`);
    if (a.commentDetail === 'detailed') sent.push(`${fmt(100 * m.icc, 0)}% of the variation in ${lab} was between patients (ICC = ${fmt(m.icc, 2)}), which the random intercept accounts for.`);
    return { kind: 'lmmAdv', title: `Linear mixed model of ${lowerFirst(plain(v.label))}${cl.length ? ` adjusted for ${listJoin(cov.map(e => lowerFirst(plain(e.label))))}` : ''}`, head: ['Effect', 'Test', 'P value'], rows: trows,
      footnote: `Random intercept per patient (REML; ${m.nSubj} patients, ${m.nObs} measurements; ICC = ${fmt(m.icc, 2)}); time as categories; Wald tests${inter ? `; with the group × time term, “study group” compares the groups at ${tps[0]} and “time” is the change in ${gl[0]}` : ''}; adjusted means at the mean of the covariates.`,
      comment: sent.join(' '), figures: [], meta: { m } };
  }

  const ROC_CUT = {
    youden: ['the Youden index', 'Cut-off: Youden index'], closest: ['the point closest to the top-left corner of the curve', 'Cut-off: closest to the top-left corner of the ROC curve'],
    sens80: ['the highest specificity with a sensitivity of at least 80%', 'Cut-off: highest specificity with sensitivity ≥ 80%'],
    sens90: ['the highest specificity with a sensitivity of at least 90%', 'Cut-off: highest specificity with sensitivity ≥ 90%'],
    sens95: ['the highest specificity with a sensitivity of at least 95%', 'Cut-off: highest specificity with sensitivity ≥ 95%'],
    spec80: ['the highest sensitivity with a specificity of at least 80%', 'Cut-off: highest sensitivity with specificity ≥ 80%'],
    spec90: ['the highest sensitivity with a specificity of at least 90%', 'Cut-off: highest sensitivity with specificity ≥ 90%'],
    spec95: ['the highest sensitivity with a specificity of at least 95%', 'Cut-off: highest sensitivity with specificity ≥ 95%'],
    manual: ['a cut-off value chosen in advance', 'Cut-off: chosen in advance'],
    cost: ['the lowest expected cost of the errors (the relative cost of a missed case and the prevalence)', 'Cut-off: lowest expected cost of false negatives and false positives']
  };
  // options: direction (auto / higher / lower), cutoff method (ROC_CUT; manual uses manualCut), CIs of sensitivity and specificity,
  // likelihood ratios and Youden index columns, cut-off point on the curve, DeLong comparison of the AUCs, combined logistic score
  // comment options of an advanced analysis: only the significant findings, without the numbers, your own text, text before / after
  function advComment(a, c, si) {
    if (a.commentDetail === 'none') return '';
    if (si === 0 && a.commentCustom && String(a.commentCustom).trim()) return String(a.commentCustom).trim();
    const sents = t => t.split(/(?<=\.)\s+(?=[A-Z])/).filter(Boolean);
    if (a.commentFocus === 'sig' && c) { const keep = sents(c).filter(x => !/\b(insignificant(ly)?|not significant(ly)?|no significant|did not (differ|depart|significantly)|was not|were not|none of|could not)\b/i.test(x)); c = keep.length ? keep.join(' ') : sents(c)[0] || ''; }
    if (a.commentNumbers === 'none' && c) { let prev; do { prev = c; c = c.replace(/\s*\([^()]*\)/g, ''); } while (c !== prev); c = c.replace(/\s+([,.;])/g, '$1'); }
    if (si === 0) { const pre = String(a.commentPre || '').trim(), post = String(a.commentPost || '').trim(), end = t => /[.!?]$/.test(t) ? t : t + '.';
      c = [pre && end(pre), c, post && end(post)].filter(Boolean).join(' '); }
    return c;
  }
  /* ---------- more advanced analyses: competing risks, time-dependent ROC, quantile regression, Fleiss' kappa, rmcorr, Firth, multiple imputation ---------- */
  const numList = s => String(s ?? '').split(/[,;\s]+/).map(x => parseFloat(x.replace(',', '.'))).filter(x => isFinite(x));
  const unitOf = l => ((l.match(/\(([^)]*)\)\s*$/) || [])[1] || '').trim();
  const kGrade = v => v < 0 ? 'poor' : v <= 0.2 ? 'slight' : v <= 0.4 ? 'fair' : v <= 0.6 ? 'moderate' : v <= 0.8 ? 'substantial' : 'almost perfect';
  // competing risks: cumulative incidence of the event (Aalen-Johansen) with a competing event; groups by the cause-specific log-rank test
  function cifSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, k = gl.length;
    if (!a.competing || a.competing === a.positive) return null;
    const timeLabel = columnLabel(cfg, a.outcome), unit = unitOf(timeLabel), u = unit ? ' ' + unit : '';
    const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && toNum(r[a.outcome]) >= 0 && toCat(r[a.event]) !== null);
    const T = groups.map(g => rs.filter(r => groupOf(cfg, r) === g)); if (T.some(x => !x.length)) return null;
    const cause = r => toCat(r[a.event]) === a.positive ? 1 : toCat(r[a.event]) === a.competing ? 2 : 0;
    const times = T.map(x => x.map(r => toNum(r[a.outcome]))), cs = T.map(x => x.map(cause));
    const ci = times.map((t, g) => S.cumIncidence(t, cs[g])), cc = times.map((t, g) => S.cumIncidence(t, cs[g].map(c => c === 2 ? 1 : c === 1 ? 2 : 0)));
    const one = k === 1, lr = one ? null : S.logRank(times, cs.map(c => c.map(v => v === 1)));
    used.add('cif');
    const ats = numList(a.at).filter(x => x >= 0), at = (m, tt) => { let v = 0; for (const q of m.steps) if (q.t <= tt) v = q.s; return v; };
    const ev = a.positive, comp = a.competing, cnt = (g, c) => cs[g].filter(v => v === c).length, pc = (g, c) => `${cnt(g, c)} (${fmt(100 * cnt(g, c) / cs[g].length, 1)}%)`;
    const head = ['', 'n', `${ev} (%)`, `${comp} (%)`, 'Censored', ...ats.map(tt => `CIF of ${ev} at ${fmt(tt, d)}${u}`), ...(one ? [] : ['Cause-specific log-rank P'])];
    const trows = ci.map((m, g) => { const row = [{ t: [one ? 'All patients' : gl[g]], b: true }, { t: [String(cs[g].length)] }, { t: [pc(g, 1)] }, { t: [pc(g, 2)] }, { t: [String(cnt(g, 0))] }];
      ats.forEach(tt => row.push({ t: [`${fmt(100 * at(m, tt), 1)}%`] })); if (g === 0 && !one) row.push({ t: [fmtP(lr.p, alpha)], rs: k }); return row; });
    const where = g => one ? 'the studied patients' : gl[g];
    const sent = [`With ${lowerFirst(comp)} as a competing event, the cumulative incidence of ${lowerFirst(ev)} by the end of follow-up was ${listJoin(ci.map((m, g) => `${fmt(100 * m.final, 1)}% in ${where(g)}`))}.`];
    ats.forEach(tt => sent.push(`At ${fmt(tt, d)}${u}, it was ${listJoin(ci.map((m, g) => `${fmt(100 * at(m, tt), 1)}% in ${where(g)}`))}.`));
    if (!one) sent.push(`The cause-specific hazard of ${lowerFirst(ev)} was ${lr.p <= alpha ? 'significantly' : 'insignificantly'} different ${amongTxt(k)} (log-rank P value ${pTxt(lr.p)}).`);
    if (a.commentDetail === 'detailed') sent.push(`The cumulative incidence of ${lowerFirst(comp)} was ${listJoin(cc.map((m, g) => `${fmt(100 * m.final, 1)}% in ${where(g)}`))}.`);
    const f = [...(!one && lr.p <= alpha ? [`*: Significant as P value ≤ ${alpha}`] : []), 'CIF: Cumulative incidence function (Aalen-Johansen)', `${columnLabel(cfg, a.event)} = ${ev}: the event; ${comp}: competing event; other values are censored`, ...(one ? [] : [`Log-rank χ²(${lr.df}) = ${fmt(lr.chi, 2)}, with competing events censored`])];
    const series = one ? [{ name: ev, steps: ci[0].steps, censored: ci[0].censored }, { name: comp, steps: cc[0].steps, censored: [] }] : ci.map((m, g) => ({ name: gl[g], steps: m.steps, censored: m.censored }));
    return { kind: 'cif', title: `Cumulative incidence of ${lowerFirst(ev)} with ${lowerFirst(comp)} as a competing event${one ? '' : ' in the studied groups'}`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '),
      figures: [{ sig: one || lr.p <= alpha, caption: `Cumulative incidence of ${lowerFirst(ev)}${one ? ` and ${lowerFirst(comp)}` : ' in the studied groups'}`, spec: { type: 'km', cif: true, yLabel: 'Cumulative incidence', xLabel: timeLabel, series, ...(one ? {} : { note: `Log-rank P ${pTxt(lr.p)}` }) } }],
      meta: { ci, cc, lr } };
  }
  // time-dependent ROC: cumulative/dynamic AUC(t) of each marker at chosen times (Uno's inverse-probability-of-censoring weights)
  function tdrocSection(a, cfg, rows, alpha, d, used) {
    const mk = (a.predictors || []).filter(c => c !== a.outcome && c !== a.event); if (!mk.length) return null;
    const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && toNum(r[a.outcome]) >= 0 && toCat(r[a.event]) !== null && mk.every(c => isFinite(toNum(r[c])))); if (rs.length < 20) return null;
    const time = rs.map(r => toNum(r[a.outcome])), ev = rs.map(r => toCat(r[a.event]) === a.positive), et = time.filter((_, i) => ev[i]); if (et.length < 5) return null;
    let ts = numList(a.at).filter(x => x > 0); if (!ts.length) ts = [0.25, 0.5, 0.75].map(q => S.quantile(et, q));
    const timeLabel = columnLabel(cfg, a.outcome), u = unitOf(timeLabel) ? ' ' + unitOf(timeLabel) : '', evN = `${lowerFirst(plain(columnLabel(cfg, a.event)))} (${a.positive})`;
    const res = mk.map(c => ({ c, label: plain(columnLabel(cfg, c)), at: ts.map(t => S.tdAucCI(time, ev, rs.map(r => toNum(r[c])), t, 200, 1)) }));
    used.add('tdroc');
    const head = ['', ...ts.map(t => `AUC at ${fmt(t, d)}${u} (95% CI)`)], cell = q => isFinite(q.auc) ? `${fmt(q.auc, 3)} (${isFinite(q.lo) ? `${fmt(q.lo, 3)}-${fmt(q.hi, 3)}` : '—'})` : '—';
    const g0 = S.quantile(et, 0.1), g1 = S.quantile(et, 0.9), gs = niceScale(g0, g1, 8), grid = []; for (let t = gs.min; t <= g1 + 1e-9; t += gs.step) if (t >= g0 - 1e-9) grid.push(+t.toFixed(10)); if (grid.length < 3) grid.splice(0, grid.length, g0, (g0 + g1) / 2, g1);
    const curve = res.map(r => grid.map(t => S.tdAuc(time, ev, rs.map(x => toNum(x[r.c])), t)));
    const sent = res.map(r => `The time-dependent AUC of ${lowerFirst(r.label)} for ${evN} was ${listJoin(r.at.map((q, i) => `${fmt(q.auc, 3)} at ${fmt(ts[i], d)}${u}`))}.`);
    const best = res.length > 1 ? res.map(r => [r, S.mean(r.at.map(q => q.auc).filter(isFinite))]).sort((x, y) => y[1] - x[1])[0][0] : null;
    if (best) sent.push(`${cap(lowerFirst(best.label))} had the highest discrimination over follow-up.`);
    return { kind: 'tdroc', title: `Time-dependent ROC analysis for prediction of ${evN}`, head, rows: res.map(r => [{ t: [r.label], b: true }, ...r.at.map(q => ({ t: [cell(q)] }))]),
      footnote: `Cumulative/dynamic AUC(t): patients with the event by time t against those still event-free after t, with inverse-probability-of-censoring weights (Uno); higher values = higher risk; 95% CI by bootstrap (200 resamples); n=${rs.length}, ${et.length} events.`,
      comment: sent.join(' '), figures: [{ sig: true, caption: `Time-dependent AUC of ${listJoin(res.map(r => lowerFirst(r.label)))} for ${evN} over follow-up`,
        spec: { type: 'line', categories: grid.map(t => String(+t.toPrecision(4))), xValues: grid, xLabel: timeLabel, yLabel: 'AUC(t)', series: res.map((r, i) => ({ name: r.label, values: curve[i] })), ...(res.length < 2 ? { legend: false } : {}) } }], meta: { res, ts } };
  }
  // quantile (median) regression with robust kernel standard errors
  function quantregSection(a, cfg, rows, alpha, d, used) {
    const D = design(a, cfg, rows, r => isFinite(toNum(r[a.outcome]))); if (!D.preds.length || D.rs.length < D.labels.length + 10) return null;
    const qs = numList(a.quantiles || '0.5').filter(q => q > 0 && q < 1); if (!qs.length) qs.push(0.5);
    const y = D.rs.map(r => toNum(r[a.outcome])), fits = qs.map(q => S.quantReg(D.X, y, q)); if (fits.some(f => !f)) return null; used.add('quantreg');
    const lab = plain(columnLabel(cfg, a.outcome)), qn = q => q === 0.5 ? 'median' : `${Math.round(q * 100)}th percentile`;
    const head = ['', ...qs.flatMap(q => [`${cap(qn(q))}: B (95% CI)`, 'P value'])], anySig = fits.some(f => f.terms.slice(1).some(t => t.p <= alpha));
    const sent = qs.map((q, k) => { const sig = D.labels.map((l, i) => [l, fits[k].terms[i + 1]]).filter(([, t]) => t.p <= alpha);
      return sig.length ? `At the ${qn(q)} of ${lowerFirst(lab)}, ${listJoin(sig.map(([l, t]) => `${lowerFirst(plain(l))} (B = ${fmt(t.B, d)}, 95% CI ${fmt(t.lo, d)} to ${fmt(t.hi, d)}, P value ${pTxt(t.p)})`))} ${sig.length > 1 ? 'were' : 'was'} significantly associated with it.`
        : `None of the studied variables was significantly associated with the ${qn(q)} of ${lowerFirst(lab)}.`; });
    return { kind: 'quantreg', title: `Quantile regression analysis of ${lowerFirst(lab)}`, head,
      rows: D.labels.map((l, i) => [{ t: [l], b: true }, ...fits.flatMap(f => [{ t: [`${fmt(f.terms[i + 1].B, d)} (${fmt(f.terms[i + 1].lo, d)} to ${fmt(f.terms[i + 1].hi, d)})`] }, { t: [fmtP(f.terms[i + 1].p, alpha)] }])]),
      footnote: [anySig ? `*: Significant as P value ≤ ${alpha}` : '', 'B: change in the quantile of the outcome per unit (or against the reference)', 'CI: Confidence interval', 'Robust (kernel) standard errors', `n=${D.rs.length}`, ...D.refs].filter(Boolean).join(', ') + '.',
      comment: sent.join(' '), figures: [], meta: { fits } };
  }
  // Fleiss' kappa: agreement of three or more raters on a categorical rating
  function fleissSection(a, cfg, rows, alpha, d, used) {
    const rc = (a.predictors || []); if (rc.length < 2) return null;
    const rs = rows.filter(r => rc.every(c => toCat(r[c]) !== null)); if (rs.length < 5) return null;
    const m = S.fleissKappa(rs.map(r => rc.map(c => toCat(r[c])))); if (!isFinite(m.kappa)) return null; used.add('fleiss');
    return { kind: 'fleiss', title: `Agreement between ${m.raters} raters (${listJoin(rc.map(c => plain(columnLabel(cfg, c))))})`, head: ['', 'Value'],
      rows: [[{ t: ['Subjects / raters / categories'], b: true }, { t: [`${m.N} / ${m.raters} / ${m.cats}`] }], [{ t: ["Fleiss' κ"], b: true }, { t: [fmt(m.kappa, 3)] }], [{ t: ['z'], b: true }, { t: [fmt(m.z, 2)] }], [{ t: ['P value'], b: true }, { t: [fmtP(m.p, alpha)] }], [{ t: ['Agreement'], b: true }, { t: [cap(kGrade(m.kappa))] }]],
      footnote: "κ: Fleiss' kappa (test against κ = 0), Interpretation (Landis & Koch): ≤0.20 slight, 0.21-0.40 fair, 0.41-0.60 moderate, 0.61-0.80 substantial, >0.80 almost perfect.",
      comment: `The agreement between the ${m.raters} raters was ${kGrade(m.kappa)} (Fleiss' κ = ${fmt(m.kappa, 3)}, P value ${pTxt(m.p)}).`, figures: [], meta: { m } };
  }
  // repeated-measures correlation: the within-patient association of two variables measured several times (long data, one row per visit)
  function rmcorrSection(a, cfg, rows, alpha, d, used) {
    if (!a.second || !a.idcol) return null;
    const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && isFinite(toNum(r[a.second])) && r[a.idcol] !== null && r[a.idcol] !== undefined && String(r[a.idcol]).trim() !== '');
    const ids = rs.map(r => String(r[a.idcol]).trim()), cntId = {}; ids.forEach(i => { cntId[i] = (cntId[i] || 0) + 1; });
    const keep = rs.map((_, i) => cntId[ids[i]] >= 2), R = rs.filter((_, i) => keep[i]), sid = ids.filter((_, i) => keep[i]);
    if (new Set(sid).size < 3 || R.length < new Set(sid).size + 3) return null;
    const x = R.map(r => toNum(r[a.second])), y = R.map(r => toNum(r[a.outcome])), m = S.rmCorr(x, y, sid); if (!isFinite(m.r)) return null; used.add('rmcorr');
    const lx = plain(columnLabel(cfg, a.second)), ly = plain(columnLabel(cfg, a.outcome)), str = Math.abs(m.r) < 0.3 ? 'weak' : Math.abs(m.r) < 0.7 ? 'moderate' : 'strong';
    return { kind: 'rmcorr', title: `Repeated-measures correlation between ${lowerFirst(lx)} and ${lowerFirst(ly)}`, head: ['', 'rrm', '95% CI', 'df', 'P value'],
      rows: [[{ t: [`${lx} vs ${lowerFirst(ly)}`], b: true }, { t: [fmt(m.r, 3)] }, { t: [`${fmt(m.lo, 3)} to ${fmt(m.hi, 3)}`] }, { t: [String(m.df)] }, { t: [fmtP(m.p, alpha)] }]],
      footnote: `rrm: repeated-measures correlation (common within-patient slope, ANCOVA), ${m.n} observations of ${m.subjects} patients.`,
      comment: m.p <= alpha ? `Within patients, ${lowerFirst(lx)} showed a significant ${str} ${m.r > 0 ? 'positive' : 'negative'} correlation with ${lowerFirst(ly)} (rrm = ${fmt(m.r, 3)}, 95% CI ${fmt(m.lo, 3)} to ${fmt(m.hi, 3)}, P value ${pTxt(m.p)}).`
        : `Within patients, there was no significant correlation between ${lowerFirst(lx)} and ${lowerFirst(ly)} (rrm = ${fmt(m.r, 3)}, P value ${pTxt(m.p)}).`,
      figures: [{ sig: m.p <= alpha, caption: `Repeated measurements of ${lowerFirst(lx)} and ${lowerFirst(ly)} (${m.subjects} patients)`, spec: { type: 'scatter', x, y, xLabel: columnLabel(cfg, a.second), yLabel: columnLabel(cfg, a.outcome) } }], meta: { m } };
  }
  // Firth's penalized logistic regression: small samples and complete separation
  function firthSection(a, cfg, rows, alpha, d, used) {
    const D = design(a, cfg, rows, r => toCat(r[a.outcome]) !== null); if (!D.preds.length || D.rs.length < D.labels.length + 3) return null;
    const y = D.rs.map(r => +(toCat(r[a.outcome]) === a.positive)); if (!y.some(Boolean) || y.every(Boolean)) return null;
    const m = S.firthLogistic(D.X, y); if (!m) return null; used.add('firth');
    const what = eventName(cfg, a), sig = D.labels.map((l, i) => [l, m.terms[i + 1]]).filter(([, t]) => t.p <= alpha);
    return { kind: 'firth', title: `Firth logistic regression analysis for prediction of ${what}`, head: ['', 'OR (95% CI)', 'P value'],
      rows: D.labels.map((l, i) => [{ t: [l], b: true }, { t: [`${fmt(m.terms[i + 1].or, 2)} (${fmt(m.terms[i + 1].lo, 2)}-${fmt(m.terms[i + 1].hi, 2)})`] }, { t: [fmtP(m.terms[i + 1].p, alpha)] }]),
      footnote: [sig.length ? `*: Significant as P value ≤ ${alpha}` : '', 'OR: Odds ratio', 'CI: Confidence interval (Wald)', "Firth's penalized likelihood (bias-reduced, valid under separation)", `n=${m.n}, ${y.filter(Boolean).length} events`, ...D.refs].filter(Boolean).join(', ') + '.',
      comment: sig.length ? `In Firth logistic regression, ${listJoin(sig.map(([l, t]) => `${lowerFirst(plain(l))} (OR = ${fmt(t.or, 2)}, 95% CI ${fmt(t.lo, 2)}-${fmt(t.hi, 2)}, P value ${pTxt(t.p)})`))} ${sig.length > 1 ? 'were significant predictors' : 'was a significant predictor'} of ${what}.`
        : `None of the studied variables was a significant predictor of ${what} in Firth logistic regression.`, figures: [], meta: { m } };
  }
  // regression after multiple imputation of the missing values (chained equations; pooled by Rubin's rules), beside the complete-case model
  function miSection(a, cfg, rows, alpha, d, used) {
    const logistic = !!a.positive && columnKind(cfg, rows, a.outcome) !== 'numeric';
    const preds = (a.predictors || []).filter(c => c !== a.outcome).map(c => encode(cfg, rows, c)).filter(e => e.terms.length); if (!preds.length) return null;
    const yOf = r => logistic ? (toCat(r[a.outcome]) === null ? null : +(toCat(r[a.outcome]) === a.positive)) : (isFinite(toNum(r[a.outcome])) ? toNum(r[a.outcome]) : null);
    const M = rows.map(r => [yOf(r), ...preds.flatMap(e => e.ok(r) ? e.terms.map(t => t.get(r)) : e.terms.map(() => null))]);
    const labels = preds.flatMap(e => e.terms.map(t => t.label)), p = labels.length, n = M.length, nMiss = M.filter(r => r.some(v => v === null)).length;
    if (n < p + 10) return null;
    const kinds = [logistic ? 'bin' : 'num', ...preds.flatMap(e => e.terms.map(() => e.ref !== undefined ? 'bin' : 'num'))];
    const fit = D => { const X = D.map(r => r.slice(1)), y = D.map(r => r[0]); return logistic ? S.logisticRegression(X, y) : S.linearRegression(X, y); };
    const cc = M.filter(r => r.every(v => v !== null)), mc = cc.length > p + 2 ? fit(cc) : null;
    const nImp = Math.max(5, Math.min(50, parseInt(a.mImp) || 20)), imps = nMiss ? S.mice(M, kinds, nImp, 10, 1) : [M];
    const fits = imps.map(fit).filter(Boolean); if (!fits.length) return null;
    const pooled = S.rubin(fits.map(f => ({ b: f.terms.map(t => t.B), v: f.terms.map(t => t.se ** 2) })), n - p - 1); used.add('mi');
    const E = t => logistic ? `${fmt(Math.exp(t.B), 2)} (${fmt(Math.exp(t.lo), 2)}-${fmt(Math.exp(t.hi), 2)})` : `${fmt(t.B, d)} (${fmt(t.lo, d)} to ${fmt(t.hi, d)})`, effN = logistic ? 'OR (95% CI)' : 'B (95% CI)';
    const ccT = j => { if (!mc) return null; const t = mc.terms[j]; return logistic ? { B: t.B, lo: Math.log(t.lo), hi: Math.log(t.hi), p: t.p } : t; };
    const what = logistic ? eventName(cfg, a) : lowerFirst(plain(columnLabel(cfg, a.outcome))), sig = labels.map((l, i) => [l, pooled[i + 1]]).filter(([, t]) => t.p <= alpha);
    const missPct = M[0].map((_, j) => M.filter(r => r[j] === null).length).map(v => 100 * v / n), missTxt = [[plain(columnLabel(cfg, a.outcome)), missPct[0]], ...labels.map((l, i) => [plain(l), missPct[i + 1]])].filter(([, v]) => v > 0).map(([l, v]) => `${l} ${fmt(v, 1)}%`).join('; ');
    return { kind: 'mi', title: `${logistic ? 'Logistic' : 'Linear'} regression analysis for prediction of ${what} after multiple imputation`, head: ['', `Complete cases ${effN}`, 'P value', `Imputed ${effN}`, 'P value', 'FMI'],
      rows: labels.map((l, i) => { const c = ccT(i + 1), t = pooled[i + 1]; return [{ t: [l], b: true }, { t: [c ? E(c) : '—'] }, { t: [c ? fmtP(c.p, alpha) : '—'] }, { t: [E(t)] }, { t: [fmtP(t.p, alpha)] }, { t: [fmt(t.fmi, 2)] }]; }),
      footnote: [sig.length ? `*: Significant as P value ≤ ${alpha}` : '', logistic ? 'OR: Odds ratio' : 'B: Unstandardized coefficient', 'CI: Confidence interval', 'FMI: fraction of missing information',
        `${nImp} imputations by chained equations (predictive mean matching for numeric, logistic models for yes/no terms), pooled by Rubin's rules`, `complete cases n=${cc.length} of ${n}`, missTxt ? `missing: ${missTxt}` : 'no missing values'].filter(Boolean).join(', ') + '.',
      comment: (sig.length ? `After multiple imputation of the missing values (${nMiss} of ${n} patients incomplete), ${listJoin(sig.map(([l, t]) => `${lowerFirst(plain(l))} (${logistic ? `OR = ${fmt(Math.exp(t.B), 2)}` : `B = ${fmt(t.B, d)}`}, P value ${pTxt(t.p)})`))} ${sig.length > 1 ? 'were significant predictors' : 'was a significant predictor'} of ${what}.`
        : `After multiple imputation of the missing values (${nMiss} of ${n} patients incomplete), none of the studied variables was a significant predictor of ${what}.`) + (mc ? ` The complete-case analysis used ${cc.length} patients.` : ''),
      figures: [], meta: { pooled, mc } };
  }
  function rocSection(a, cfg, rows, alpha, d, used) {
    const outLabel = columnLabel(cfg, a.outcome);
    const tests = (a.predictors || []).filter(c => c !== a.outcome && columnKind(cfg, rows, c) === 'numeric');
    // categorical test variables: one category is a positive result, the others negative (a single cut-off)
    const catTests = (a.catTests || []).filter(c => c !== a.outcome && !tests.includes(c) && levelsOf(cfg, rows, c).length >= 2);
    if (!tests.length && !catTests.length) return null;
    const method = ROC_CUT[a.cutoff] ? a.cutoff : 'youden';
    const manual = method === 'manual' ? parseFloat(String(a.manualCut ?? '').replace(',', '.')) : NaN;
    const cutM = method === 'manual' && !isFinite(manual) ? 'youden' : method;
    used.add(cutM === 'closest' ? 'rocClosest' : 'roc'); used.add('rocCut:' + cutM);
    const dir = a.direction === 'higher' || a.direction === 'lower' ? a.direction : 'auto';
    // cost cut-off: maximise sensitivity − m × (1 − specificity), m = (1 − prevalence) / prevalence ÷ (cost of a missed case / cost of a false alarm)
    const costM = pos => { const pr = pos.filter(Boolean).length / pos.length, R = parseFloat(a.costRatio) > 0 ? parseFloat(a.costRatio) : 1; return (1 - pr) / pr / R; };
    const res = tests.map(col => {
      const rs = rows.filter(r => toCat(r[a.outcome]) !== null && isFinite(toNum(r[col])));
      const pos = rs.map(r => toCat(r[a.outcome]) === a.positive);
      if (pos.filter(Boolean).length < 2 || pos.filter(x => !x).length < 2) return { col, label: columnLabel(cfg, col), r: null };
      // a cut-off typed for this test (step 8, or chosen in the cut-off explorer) is used for it; the others keep the chosen method
      const own = parseFloat(String((a.mcuts || {})[col] ?? '').replace(',', '.')), mine = isFinite(own); if (mine) used.add('rocCut:manual');
      const vals = rs.map(r => toNum(r[col])); return { col, label: columnLabel(cfg, col), r: S.roc(vals, pos, mine ? 'manual' : cutM, { direction: dir, manual: mine ? own : manual, costM: costM(pos) }), vals, pos, ownCut: mine };
    });
    catTests.forEach(col => {
      const lv = levelsOf(cfg, rows, col), want = (a.catPos || {})[col];
      const posLevel = lv.includes(want) ? want : lv.find(l => POSITIVE.test(l) || /^(abnormal|reactive|detected|malignant|high)$/i.test(l)) || lv[lv.length - 1];
      const rs = rows.filter(r => toCat(r[a.outcome]) !== null && toCat(r[col]) !== null);
      const pos = rs.map(r => toCat(r[a.outcome]) === a.positive), negLevels = lv.filter(l => l !== posLevel);
      const base = { col, label: columnLabel(cfg, col), isCat: true, posLevel, negText: negLevels.length === 1 ? negLevels[0] : 'Other' };
      if (pos.filter(Boolean).length < 2 || pos.filter(x => !x).length < 2) { res.push({ ...base, r: null }); return; }
      const vals = rs.map(r => toCat(r[col]) === posLevel ? 1 : 0);
      res.push({ ...base, r: S.roc(vals, pos, 'manual', { direction: 'higher', manual: 1 }), vals, pos });
    });
    if (catTests.length) used.add('rocCat');
    // all test variables combined into one score: the predicted probability of a logistic model
    const complete = rows.filter(r => toCat(r[a.outcome]) !== null && tests.every(c => isFinite(toNum(r[c]))));
    let combo = null;
    if (a.combined && tests.length > 1) {
      const y = complete.map(r => toCat(r[a.outcome]) === a.positive ? 1 : 0);
      if (y.filter(Boolean).length >= 2 && y.filter(x => !x).length >= 2) {
        const fit = S.logisticRegression(complete.map(r => tests.map(c => toNum(r[c]))), y);
        if (fit && fit.fitted) {
          combo = { col: null, combined: true, label: 'Combined model (logistic)', fitted: fit.fitted,
            r: S.roc(fit.fitted, y.map(Boolean), cutM === 'manual' ? 'youden' : cutM, { direction: 'higher' }) };
          res.push(combo); used.add('rocCombined');
        }
      }
    }
    const pct = v => `${fmt(100 * v, 1)}%`;
    const ci = (lo, hi) => `(${fmt(100 * lo, 1)}-${fmt(100 * hi, 1)})`;
    const lrTxt = v => isFinite(v) ? fmt(v, 2) : '∞';
    // ciAll: 95% CI of every measure at the cut-off (exact for proportions, log method for likelihood ratios)
    const ciAll = !!a.ciAll, ciSS = ciAll || !!a.ci;
    const pc = (v, q) => ciAll && q && isFinite(q.lo) ? [pct(v), ci(q.lo, q.hi)] : [pct(v)];
    const lrc = (v, q) => ciAll && q && isFinite(q.lo) ? [lrTxt(v), `(${fmt(q.lo, 2)}-${fmt(q.hi, 2)})`] : [lrTxt(v)];
    const head = ['', 'AUC (95% CI)', 'P value', 'Cut-off', 'Sensitivity', 'Specificity', 'PPV', 'NPV', 'Accuracy'];
    if (a.lr) head.push('LR+', 'LR−');
    if (a.youdenCol) head.push('Youden index');
    if (ciSS) used.add('rocCI');
    const cutTxt = x => x.isCat ? `= ${x.posLevel}` : x.combined ? `> ${fmt(x.r.cutoff.cut, 3)}` : `${x.r.cutoff.inclusive ? (x.r.higher ? '≥' : '≤') : (x.r.higher ? '>' : '≤')} ${fmt(x.r.cutoff.cut, d)}`;
    const atCut = x => x.isCat ? `taking “${x.posLevel}” as a positive result` : `at a cut-off of ${cutTxt(x)}${x.combined ? ' (predicted probability)' : ''}`;
    const trows = res.map(x => {
      const { label, r } = x;
      if (!r) return [{ t: [label], b: true }, { t: ['—'], span: head.length - 1 }];
      const c = r.cutoff, row = [{ t: [label], b: true }, { t: [`${fmt(r.auc, 3)} (${fmt(r.lo, 3)}-${fmt(r.hi, 3)})`] }, { t: [fmtP(r.p, alpha)] },
        { t: [cutTxt(x)] }, { t: ciSS ? [pct(c.sens), ci(c.sensLo, c.sensHi)] : [pct(c.sens)] }, { t: ciSS ? [pct(c.spec), ci(c.specLo, c.specHi)] : [pct(c.spec)] },
        { t: pc(c.ppv, c.dx.ppv) }, { t: pc(c.npv, c.dx.npv) }, { t: pc(c.accuracy, c.dx.accuracy) }];
      if (a.lr) row.push({ t: lrc(c.lrPos, c.dx.lrPos) }, { t: lrc(c.lrNeg, c.dx.lrNeg) });
      if (a.youdenCol) row.push({ t: [fmt(c.youden, 3)] });
      return row;
    });
    // AUC interpretation: the common scale (excellent ≥0.9 … failed <0.6) or Hosmer & Lemeshow (outstanding ≥0.9, excellent ≥0.8, acceptable ≥0.7, poor ≥0.6)
    const grade = a.aucScale === 'hosmer' ? (auc => auc >= 0.9 ? 'outstanding' : auc >= 0.8 ? 'excellent' : auc >= 0.7 ? 'acceptable' : auc >= 0.6 ? 'poor' : 'no')
      : (auc => auc >= 0.9 ? 'excellent' : auc >= 0.8 ? 'good' : auc >= 0.7 ? 'fair' : auc >= 0.6 ? 'poor' : 'failed');
    const what = eventName(cfg, a);
    const sent = res.filter(x => x.r).map(x => {
      const { label, r } = x, nm = x.combined ? 'The combined model of all test variables' : cap(plain(label));
      const extra = (ciSS ? ` (95% CI ${fmt(100 * r.cutoff.sensLo, 1)}-${fmt(100 * r.cutoff.sensHi, 1)}%)` : '');
      const extraS = (ciSS ? ` (95% CI ${fmt(100 * r.cutoff.specLo, 1)}-${fmt(100 * r.cutoff.specHi, 1)}%)` : '');
      const lrs = a.lr ? `, with LR+ of ${lrTxt(r.cutoff.lrPos)} and LR− of ${lrTxt(r.cutoff.lrNeg)}` : '';
      const pv = ciAll ? `; PPV was ${pct(r.cutoff.ppv)} (95% CI ${fmt(100 * r.cutoff.dx.ppv.lo, 1)}-${fmt(100 * r.cutoff.dx.ppv.hi, 1)}%), NPV was ${pct(r.cutoff.npv)} (95% CI ${fmt(100 * r.cutoff.dx.npv.lo, 1)}-${fmt(100 * r.cutoff.dx.npv.hi, 1)}%) and accuracy was ${pct(r.cutoff.accuracy)} (95% CI ${fmt(100 * r.cutoff.dx.accuracy.lo, 1)}-${fmt(100 * r.cutoff.dx.accuracy.hi, 1)}%)` : `; PPV was ${pct(r.cutoff.ppv)}, NPV was ${pct(r.cutoff.npv)} and accuracy was ${pct(r.cutoff.accuracy)}`;
      const nsCut = a.commentDetail === 'detailed' || a.commentDetail === 'full' ? `; ${atCut(x)}, sensitivity was ${pct(r.cutoff.sens)}, specificity was ${pct(r.cutoff.spec)}${pv.replace(/^; /, ', ')}` : '';
      return r.p <= alpha
        ? `${nm} ${r.higher || x.combined ? '' : '(lower values) '}could significantly predict ${what} with ${grade(r.auc)} discrimination (AUC = ${fmt(r.auc, 3)}, 95% CI ${fmt(r.lo, 3)}-${fmt(r.hi, 3)}, P value ${pTxt(r.p)}); ${atCut(x)}, sensitivity was ${pct(r.cutoff.sens)}${extra} and specificity was ${pct(r.cutoff.spec)}${extraS}${lrs}${pv}.`
        : `${nm} could not significantly predict ${what} (AUC = ${fmt(r.auc, 3)}${a.commentDetail === 'full' ? `, 95% CI ${fmt(r.lo, 3)}-${fmt(r.hi, 3)}` : ''}, P value ${pTxt(r.p)})${nsCut}.`;
    });
    res.filter(x => !x.r).forEach(x => sent.push(`The ROC curve of ${lowerFirst(plain(x.label))} could not be estimated: fewer than two patients with or without ${what}.`));
    // detailed: every accuracy measure at the cut-off, and the tests ranked by AUC
    if (a.commentDetail === 'detailed') {
      res.filter(x => x.r && x.r.p <= alpha).forEach(x => { const c = x.r.cutoff, nm = x.combined ? 'the combined model' : lowerFirst(plain(x.label));
        sent.push(`At this cut-off, the positive and negative likelihood ratios of ${nm} were ${lrTxt(c.lrPos)} and ${lrTxt(c.lrNeg)} (Youden index ${fmt(c.youden, 3)}).`); });
      const ranked = res.filter(x => x.r).sort((p1, p2) => p2.r.auc - p1.r.auc), nm = x => x.combined ? 'the combined model' : lowerFirst(plain(x.label));
      if (ranked.length > 1) sent.push(`The highest AUC was for ${nm(ranked[0])} (${fmt(ranked[0].r.auc, 3)}), followed by ${listJoin(ranked.slice(1).map(x => `${nm(x)} (${fmt(x.r.auc, 3)})`))}.`);
    }
    // highly detailed: for every test, significant or not — the 2×2 counts, every measure with its 95% CI, what a positive and a negative result mean
    if (a.commentDetail === 'full') {
      sent.length = 0; res.filter(x => !x.r).forEach(x => sent.push(`The ROC curve of ${lowerFirst(plain(x.label))} could not be estimated: fewer than two patients with or without ${what}.`));
      const q = (o, v) => o && isFinite(o.lo) ? `${pct(v)} (95% CI ${fmt(100 * o.lo, 1)}-${fmt(100 * o.hi, 1)}%)` : pct(v), ql = (o, v) => o && isFinite(o.lo) && isFinite(v) ? `${lrTxt(v)} (95% CI ${fmt(o.lo, 2)}-${fmt(o.hi, 2)})` : lrTxt(v);
      res.filter(x => x.r).forEach(x => { const r = x.r, c = r.cutoff, dx = c.dx || {}, nm = x.combined ? 'the combined model' : lowerFirst(plain(x.label)), sig = r.p <= alpha, prev = (c.tp + c.fn) / (c.tp + c.fn + c.fp + c.tn);
        sent.push(`${cap(nm)} ${sig ? `could significantly predict ${what} with ${grade(r.auc)} discrimination` : `could not significantly predict ${what}`} (AUC = ${fmt(r.auc, 3)}, 95% CI ${fmt(r.lo, 3)}-${fmt(r.hi, 3)}, P value ${pTxt(r.p)})${sig ? '' : `; the 95% CI of the AUC ${r.lo <= 0.5 && r.hi >= 0.5 ? 'includes 0.5, so it did not discriminate better than chance' : 'is wide'}`}${x.combined || r.higher ? '' : '; lower values indicated ' + what}.`);
        sent.push(`${x.isCat ? `Taking “${x.posLevel}” as a positive result` : `At the cut-off of ${cutTxt(x)}`}, ${c.tp} of the ${c.tp + c.fn} patients with ${what} were correctly positive (true positives) and ${c.fn} were missed (false negatives), while ${c.tn} of the ${c.tn + c.fp} patients without ${what} were correctly negative and ${c.fp} were falsely positive.`);
        sent.push(`Sensitivity was ${q(dx.sens || { lo: c.sensLo, hi: c.sensHi }, c.sens)}, specificity ${q(dx.spec || { lo: c.specLo, hi: c.specHi }, c.spec)}, PPV ${q(dx.ppv, c.ppv)}, NPV ${q(dx.npv, c.npv)} and accuracy ${q(dx.accuracy, c.accuracy)}; LR+ was ${ql(dx.lrPos, c.lrPos)} and LR− ${ql(dx.lrNeg, c.lrNeg)} (Youden index ${fmt(c.youden, 3)}).`);
        sent.push(`With ${what} in ${pct(prev)} of the patients, a positive result ${c.ppv >= prev ? 'raised' : 'changed'} its probability to ${pct(c.ppv)}, and a negative result ${1 - c.npv <= prev ? 'lowered' : 'changed'} it to ${pct(1 - c.npv)}${sig ? '' : '; as the AUC was not significant, this cut-off should not be used'}.`); });
      const ranked = res.filter(x => x.r).sort((p1, p2) => p2.r.auc - p1.r.auc), nm = x => x.combined ? 'the combined model' : lowerFirst(plain(x.label));
      if (ranked.length > 1) sent.push(`Ranked by AUC: ${listJoin(ranked.map(x => `${nm(x)} (${fmt(x.r.auc, 3)}${x.r.p <= alpha ? '' : ', not significant'})`))}.`);
    }
    const f = [`*: Significant as P value ≤ ${alpha}`, 'AUC: Area under the curve', 'CI: Confidence interval (DeLong)', 'PPV: Positive predictive value', 'NPV: Negative predictive value', ROC_CUT[cutM][1], ...(a.aucScale === 'hosmer' ? ['AUC interpretation (Hosmer & Lemeshow): ≥0.9 outstanding, 0.8-0.9 excellent, 0.7-0.8 acceptable, 0.6-0.7 poor'] : [])];
    if (cutM !== 'manual' && res.some(x => x.ownCut)) f.push(`${listJoin(res.filter(x => x.ownCut).map(x => plain(x.label)))}: cut-off chosen in advance`);
    if (res.some(x => x.r && x.r.cutoff.fallback)) f.push(`${listJoin(res.filter(x => x.r && x.r.cutoff.fallback).map(x => x.combined ? 'combined model' : plain(x.label)))}: no cut-off reached the target, Youden index used`);
    if (ciAll) f.push(`95% CI in brackets: exact (Clopper-Pearson) for sensitivity, specificity, PPV, NPV and accuracy${a.lr ? ', log method for likelihood ratios' : ''}`);
    else if (a.ci) f.push('Sensitivity and specificity with exact (Clopper-Pearson) 95% CI');
    if (a.lr) f.push('LR+: Positive likelihood ratio', 'LR−: Negative likelihood ratio');
    if (a.youdenCol) f.push('Youden index: sensitivity + specificity − 1');
    if (combo) f.push('Combined model: predicted probability of a logistic regression including all test variables');
    if (res.some(x => x.r && !x.r.higher && !x.combined)) f.push('≤: lower values predict the outcome');
    if (res.some(x => x.isCat)) f.push(`${listJoin(res.filter(x => x.isCat).map(x => plain(x.label)))}: categorical, the category after = is a positive result`);
    const ok = res.filter(x => x.r);
    const n1 = ok.length ? ok[0].r.n1 : 0, n0 = ok.length ? ok[0].r.n0 : 0;
    // figure controls: one chart or one per test, AUC with its CI in the legend, the diagonal, line weight, the cut-off point
    // 95% confidence band of the curve: bootstrap (200 resamples) of the sensitivity at each 1 − specificity
    const rocBand = x => { if (!a.rocBand || !x.vals) return null; const grid = Array.from({ length: 51 }, (_, i) => i / 50), n = x.vals.length, rnd = S.seeded ? S.seeded(7) : Math.random, up = S.aucOf(x.vals, x.pos.map(Number)) >= 0.5, B = [];
      for (let b2 = 0; b2 < 200; b2++) { const ix = Array.from({ length: n }, () => Math.floor(rnd() * n)), v = ix.map(i => up ? x.vals[i] : -x.vals[i]), p = ix.map(i => x.pos[i]), n1 = p.filter(Boolean).length, n0 = n - n1; if (!n1 || !n0) continue;
        const cuts = [Infinity, ...[...new Set(v)].sort((q, w) => w - q)], pts = cuts.map(c => [v.filter((u, i) => !p[i] && u >= c).length / n0, v.filter((u, i) => p[i] && u >= c).length / n1]);
        B.push(grid.map(f => Math.max(0, ...pts.filter(q => q[0] <= f + 1e-12).map(q => q[1])))); }
      return B.length > 20 ? { fpr: grid, lo: grid.map((_, g) => S.quantile(B.map(r => r[g]), 0.025)), hi: grid.map((_, g) => S.quantile(B.map(r => r[g]), 0.975)) } : null; };
    const serie = x => ({ name: `${x.combined ? 'Combined model' : plain(x.label)} (AUC = ${fmt(x.r.auc, 3)}${a.figAucCi ? `, 95% CI ${fmt(x.r.lo, 3)}-${fmt(x.r.hi, 3)}` : ''})`, points: x.r.points, ...(a.rocBand ? { band: rocBand(x) } : {}),
      ...(a.showCut ? { cut: { fpr: 1 - x.r.cutoff.spec, tpr: x.r.cutoff.sens, label: x.combined ? '' : cutTxt(x) } } : {}) });
    const figSpec = list => ({ type: 'roc', series: list.map(serie), note: `n = ${n1} with, ${n0} without`,
      ...(a.noDiagonal ? { diagonal: false } : {}), ...(a.figLines && a.figLines !== 'normal' ? { lineW: a.figLines } : {}), ...(a.figFill ? { fill: true } : {}) });
    const eachF = () => ok.map(x => ({ sig: x.r.p <= alpha, caption: `ROC curve of ${x.combined ? 'the combined model' : lowerFirst(plain(x.label))} for prediction of ${what}`, spec: figSpec([x]) })), oneF = () => [{ sig: ok.some(x => x.r.p <= alpha), caption: `ROC curve for prediction of ${what}`, spec: figSpec(ok) }];
    // both: all curves in one figure, then one figure per test (a single test: one figure)
    const figures = !ok.length || a.figure === 'none' ? [] : a.figure === 'each' ? eachF() : a.figure === 'both' && ok.length > 1 ? [...oneF(), ...eachF()] : oneF();
    const sec = {
      kind: 'roc', title: `Diagnostic performance for prediction of ${what}`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '),
      figures, meta: { res }
    };
    const out = [sec];
    // the 2×2 table of each test at its cut-off against the outcome: chi-square or Fisher's exact P value; Cohen's kappa for categorical tests
    if (a.twoByTwo && ok.length) {
      used.add('roc2x2'); const anyCat = ok.some(x => x.isCat); if (anyCat) used.add('roc2x2k');
      const grade = v => v < 0 ? 'poor' : v <= 0.2 ? 'slight' : v <= 0.4 ? 'fair' : v <= 0.6 ? 'moderate' : v <= 0.8 ? 'substantial' : 'almost perfect';
      const negCut = x => x.isCat ? x.negText : x.combined ? `≤ ${fmt(x.r.cutoff.cut, 3)}` : x.r.cutoff.inclusive ? `${x.r.higher ? '<' : '>'} ${fmt(x.r.cutoff.cut, d)}` : `${x.r.higher ? '≤' : '>'} ${fmt(x.r.cutoff.cut, d)}`;
      const posCut = x => x.isCat ? x.posLevel : cutTxt(x);
      const nPct = (k, n) => `${k} (${n ? fmt(100 * k / n, 1) : '0.0'}%)`;
      let fe = false;
      const t2 = ok.map(x => { const c = x.r.cutoff, n1x = c.tp + c.fn, n0x = c.fp + c.tn, T = [[c.tp, c.fp], [c.fn, c.tn]], chi = S.chiSquare(T), useF = chi.minE < 5, p = useF ? S.fisher2x2(T).p : chi.p; if (useF) fe = true;
        return { x, c, n1x, n0x, p, useF, k: x.isCat ? S.cohenKappa(T) : null }; });
      const head2 = ['', 'Test result', `With ${what}`, `Without ${what}`, 'Total', 'P value', ...(anyCat ? ['Kappa (95% CI)'] : [])];
      const rows2 = t2.flatMap(q => { const nm = q.x.combined ? 'Combined model' : q.x.label, c = q.c;
        return [[{ t: [nm], b: true }, { t: [posCut(q.x)] }, { t: [nPct(c.tp, q.n1x)] }, { t: [nPct(c.fp, q.n0x)] }, { t: [String(c.tp + c.fp)] }, { t: [fmtP(q.p, alpha) + (q.useF ? '‡' : '')] }, ...(anyCat ? [{ t: [q.k ? `${fmt(q.k.kappa, 3)} (${fmt(q.k.lo, 3)} to ${fmt(q.k.hi, 3)})` : '—'] }] : [])],
          [{ t: [''] }, { t: [negCut(q.x)] }, { t: [nPct(c.fn, q.n1x)] }, { t: [nPct(c.tn, q.n0x)] }, { t: [String(c.fn + c.tn)] }, { t: [''] }, ...(anyCat ? [{ t: [''] }] : [])]]; });
      const sent2 = t2.map(q => { const pTest = q.useF ? "Fisher's exact test" : 'chi-square test', c = q.c;
        const res1 = `A positive ${q.x.combined ? 'model result' : lowerFirst(plain(q.x.label))} (${posCut(q.x)}) was found in ${c.tp} of the ${q.n1x} patients with ${what} (${fmt(100 * c.tp / (q.n1x || 1), 1)}%) and ${c.fp} of the ${q.n0x} without (${fmt(100 * c.fp / (q.n0x || 1), 1)}%)`;
        const kap = q.k ? `; the agreement between ${lowerFirst(plain(q.x.label))} and ${what} was ${grade(q.k.kappa)} (κ = ${fmt(q.k.kappa, 3)}, 95% CI ${fmt(q.k.lo, 3)} to ${fmt(q.k.hi, 3)}, P value ${pTxt(q.k.p)})` : '';
        return `${res1}, ${q.p <= alpha ? 'a significant' : 'an insignificant'} association (${pTest}, P value ${pTxt(q.p)})${kap}.`; });
      const f2 = [`*: Significant as P value ≤ ${alpha}`, `n (%): % of the patients with or without ${what}`, 'P value: chi-square test', ...(fe ? ["‡: Fisher's exact test (an expected count below 5)"] : []),
        ...(anyCat ? [`Kappa: Cohen's kappa for the agreement of the categorical test with ${what}`, 'CI: Confidence interval', 'Interpretation (Landis & Koch): ≤0.20 slight, 0.21-0.40 fair, 0.41-0.60 moderate, 0.61-0.80 substantial, >0.80 almost perfect'] : [])];
      out.push({ kind: 'roc', title: `2×2 table${ok.length > 1 ? 's' : ''} of the test result${ok.length > 1 ? 's' : ''} against ${what}`, head: head2, rows: rows2, footnote: f2.join(', ') + '.', comment: sent2.join(' '), figures: [], meta: { twoByTwo: t2 } });
    }
    if (!a.compare || ok.length < 2) return out.length > 1 ? out : sec;
    // pairwise DeLong comparison of the AUCs, on the patients with every compared value
    used.add('rocCompare');
    const pairsOut = [];
    for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) {
      const A = ok[i], B = ok[j];
      const rs = complete.length && (A.combined || B.combined) ? complete
        : rows.filter(r => toCat(r[a.outcome]) !== null && [A, B].every(x => x.combined || (x.isCat ? toCat(r[x.col]) !== null : isFinite(toNum(r[x.col])))));
      const vals = x => x.combined ? x.fitted : x.isCat ? rs.map(r => toCat(r[x.col]) === x.posLevel ? 1 : 0) : rs.map(r => toNum(r[x.col]));
      const pos = rs.map(r => toCat(r[a.outcome]) === a.positive);
      pairsOut.push({ A, B, n: rs.length, c: S.rocCompare(vals(A), vals(B), pos, A.r.higher, B.r.higher) });
    }
    const nm = x => x.combined ? 'Combined model' : x.label;
    const crow = pairsOut.map(q => [{ t: [`${nm(q.A)} vs ${nm(q.B)}`], b: true }, { t: [`${fmt(q.c.aucA, 3)} vs ${fmt(q.c.aucB, 3)}`] },
      { t: [`${fmt(q.c.diff, 3)} (${fmt(q.c.lo, 3)} to ${fmt(q.c.hi, 3)})`] }, { t: [fmt(q.c.z, 2)] }, { t: [fmtP(q.c.p, alpha)] }]);
    const csent = pairsOut.map(q => {
      const better = q.c.diff >= 0 ? q.A : q.B, worse = better === q.A ? q.B : q.A, lab = x => x.combined ? 'the combined model' : lowerFirst(plain(x.label));
      return q.c.p <= alpha
        ? `The AUC of ${lab(better)} was significantly higher than that of ${lab(worse)} (difference = ${fmt(Math.abs(q.c.diff), 3)}, P value ${pTxt(q.c.p)}).`
        : `The AUCs of ${lab(q.A)} and ${lab(q.B)} were insignificantly different (P value ${pTxt(q.c.p)}).`;
    });
    const cmp = {
      kind: 'roc', title: `Comparison of the areas under the ROC curves for prediction of ${what}`,
      head: ['', 'AUC', 'Difference (95% CI)', 'Z', 'P value'], rows: crow,
      footnote: `*: Significant as P value ≤ ${alpha}, AUC: Area under the curve, CI: Confidence interval, DeLong test for correlated ROC curves (patients with both values).`,
      comment: csent.join(' '), figures: [], meta: { pairs: pairsOut }
    };
    out.splice(1, 0, cmp);
    return out;
  }


  // ANCOVA: outcome compared between the study groups, adjusted for covariates
  function ancovaSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, k = gl.length;
    const outLabel = columnLabel(cfg, a.outcome);
    const covs = a.predictors.filter(c => c !== a.outcome && c !== cfg.groupCol).map(c => encode(cfg, rows, c)).filter(e => e.terms.length);
    const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && covs.every(e => e.ok(r)));
    const gi = rs.map(r => groups.indexOf(groupOf(cfg, r)));
    const y = rs.map(r => toNum(r[a.outcome])), X = rs.map(r => covs.flatMap(e => e.terms.map(t => t.get(r))));
    const byG = gl.map((_, g) => y.filter((_, i) => gi[i] === g));
    if (byG.some(v => v.length < 2)) return null;
    const res = S.ancova(y, gi, X, k);
    if (!res) return null;
    used.add('ancova');
    const tc = jStat.studentt.inv(S.QU(), res.df2), unadj = S.anova(byG).p;
    const desc = byG.map(S.describe);
    const head = ['', ...gl.map((g, i) => `${g} (n=${byG[i].length})`), 'P value'];
    const trows = [
      [{ t: [`${meanSdName()} (unadjusted)`], b: true }, ...desc.map(x => ({ t: [msd(x.mean, x.sd, d)] })), { t: [fmtP(unadj, alpha)] }],
      [{ t: ['Adjusted mean (95% CI)'], b: true }, ...res.adj.map(x => ({ t: [`${fmt(x.mean, d)} (${fmt(x.mean - tc * x.se, d)} to ${fmt(x.mean + tc * x.se, d)})`] })), { t: [fmtP(res.p, alpha)] }]
    ];
    const pairLine = q => `${gl[q.i]} vs ${gl[q.j]}: ${fmt(q.diff, d)} (${fmt(q.lo, d)} to ${fmt(q.hi, d)})${k > 2 ? `, P=${fmtP(q.p, alpha)}` : ''}`;
    if (k === 2) trows.push([{ t: ['Adjusted difference (95% CI)'], b: true }, { t: [pairLine(res.pairs[0])], span: k }, { t: [''] }]);
    else if (res.p <= alpha) trows.push([{ t: ['Adjusted difference (95% CI)'], b: true }, { t: res.pairs.map(pairLine), span: k + 1 }]);
    const covLabels = covs.map(e => lowerFirst(plain(e.label)));
    const covEff = covs.flatMap(e => e.terms).map((t, i) => `${t.label}: B = ${fmt(res.covTerms[i].B, d)}, P ${res.covTerms[i].p < 0.001 ? '<' : '='} ${fmtP(res.covTerms[i].p, alpha).replace(/^</, '')}`);
    const f = [];
    if (res.p <= alpha || unadj <= alpha) f.push(`*: Significant as P value ≤ ${alpha}`);
    f.push(`Adjusted for ${covLabels.length ? listJoin(covLabels) : 'no covariates'} (covariates held at their mean values)`, `ANCOVA: F(${res.df1}, ${res.df2}) = ${fmt(res.F, 2)}, partial η² = ${fmt(res.partialEta2, 3)}`);
    if (k > 2) f.push('Pairwise comparisons of adjusted means are Bonferroni-adjusted');
    if (covEff.length) f.push(covEff.join(', '));
    // homogeneity of regression slopes: do the covariates act alike in every group? (group × covariate interaction)
    let slopes = null;
    if (a.slopes && X[0] && X[0].length) {
      const dum = gi.map(g => Array.from({ length: k - 1 }, (_, j) => +(g === j + 1)));
      const base = S.linearRegression(X.map((x, i) => [...dum[i], ...x]), y), inter = S.linearRegression(X.map((x, i) => [...dum[i], ...x, ...dum[i].flatMap(dv => x.map(c => dv * c))]), y);
      if (base && inter && inter.df > 0) {
        const df1 = (k - 1) * X[0].length, F2 = ((base.sse - inter.sse) / df1) / (inter.sse / inter.df);
        slopes = { F: F2, df1, df2: inter.df, p: 1 - jStat.centralF.cdf(F2, df1, inter.df) };
        f.push(`Homogeneity of regression slopes (group × covariate): F(${df1}, ${inter.df}) = ${fmt(F2, 2)}, P ${pTxt(slopes.p)}`);
        used.add('ancovaSlopes');
      }
    }
    const lab = plain(outLabel), sig = res.p <= alpha;
    const sent = [`After adjustment for ${covLabels.length ? listJoin(covLabels) : 'the covariates'}, ${lowerFirst(lab)} was ${sig ? 'significantly' : 'insignificantly'} different ${amongTxt(k)} (P value ${pTxt(res.p)}).`];
    if (sig) {
      const sp = res.pairs.filter(q => q.p <= alpha);
      if (k === 2) sent.push(`The adjusted mean was ${res.pairs[0].diff < 0 ? 'lower' : 'higher'} in ${gl[0]} than ${gl[1]} by ${fmt(Math.abs(res.pairs[0].diff), d)} (95% CI ${fmt(res.pairs[0].lo, d)} to ${fmt(res.pairs[0].hi, d)}).`);
      else if (sp.length) sent.push(`Adjusted means differed significantly between ${pairList(sp, gl)} (P value ${pList(sp.map(q => q.p))}).`);
    }
    if (a.commentDetail === 'detailed') {
      const terms2 = covs.flatMap(e => e.terms).map((t, i) => ({ label: t.label, ...res.covTerms[i] })), sg = terms2.filter(t => t.p <= alpha);
      sent.push(sg.length ? `Of the covariates, ${listJoin(sg.map(t => `${lowerFirst(t.label)} (B = ${fmt(t.B, d)}, P value ${pTxt(t.p)})`))} ${sg.length > 1 ? 'were' : 'was'} significantly associated with ${lowerFirst(lab)}.` : `None of the covariates was significantly associated with ${lowerFirst(lab)}.`);
      sent.push(`The group explained a partial η² of ${fmt(res.partialEta2, 3)} of the variance after adjustment.`);
    }
    if (slopes) sent.push(slopes.p > alpha ? `The regression slopes of the covariates were homogeneous across the groups (P value ${pTxt(slopes.p)}), supporting the ANCOVA assumption.`
      : `The regression slopes of the covariates differed between the groups (P value ${pTxt(slopes.p)}), so the adjusted comparison should be interpreted with caution.`);
    return { kind: 'ancova', title: `${outLabel} of the studied groups adjusted for covariates (ANCOVA)`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '), figures: [], meta: { res } };
  }

  // Kaplan–Meier survival by study group with the log-rank test
  function survivalSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, k = gl.length;
    const timeLabel = columnLabel(cfg, a.outcome), evLabel = columnLabel(cfg, a.event);
    const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && toNum(r[a.outcome]) >= 0 && toCat(r[a.event]) !== null);
    const T = gl.map((_, g) => rs.filter(r => groupOf(cfg, r) === groups[g]));
    if (T.some(x => !x.length)) return null;
    const times = T.map(x => x.map(r => toNum(r[a.outcome]))), ev = T.map(x => x.map(r => toCat(r[a.event]) === a.positive));
    const km = times.map((t, g) => S.kaplanMeier(t, ev[g])), lr = S.logRank(times, ev);
    used.add('survival');
    // survival at one or more times ("12" or "6, 12, 24")
    const ats = String(a.at ?? '').split(/[,;\s]+/).map(x => parseFloat(x.replace(',', '.'))).filter(x => isFinite(x) && x >= 0);
    const at = ats.length ? ats[0] : null;
    const survAt = (m, tt = at) => { let sv = 1; for (const q of m.steps) if (q.t <= tt) sv = q.s; return sv; };
    const unit = ((timeLabel.match(/\(([^)]*)\)\s*$/) || [])[1] || '').trim(), u = unit ? ' ' + unit : '';
    const one = k === 1; // one group: a single survival curve, nothing to compare
    const mci = !!a.medCI, ciM = m => !mci || !isFinite(m.median) ? '' : ` (${isFinite(m.medLo) ? fmt(m.medLo, d) : '—'}–${isFinite(m.medHi) ? fmt(m.medHi, d) : 'NR'})`;
    const head = ['', 'n', 'Events (%)', `Median survival${mci ? ' (95% CI)' : ''}${unit ? ` (${unit})` : ''}`, ...ats.map(tt => `Survival at ${fmt(tt, d)}${u}`), ...(one ? [] : ['Log-rank P'])];
    const trows = km.map((m, g) => {
      const row = [{ t: [gl[g]], b: true }, { t: [String(m.n)] }, { t: [`${m.events} (${fmt(100 * m.events / m.n, 1)}%)`] }, { t: [isFinite(m.median) ? fmt(m.median, d) + ciM(m) : 'Not reached'] }];
      ats.forEach(tt => row.push({ t: [`${fmt(100 * survAt(m, tt), 1)}%`] }));
      if (g === 0 && !one) row.push({ t: [fmtP(lr.p, alpha)], rs: k });
      return row;
    });
    const med = m => isFinite(m.median) ? fmt(m.median, d) : 'not reached';
    const where = g => one ? 'the studied patients' : gl[g];
    const sent = [km.every(m => !isFinite(m.median)) ? `The median time to ${lowerFirst(plain(evLabel))} was not reached${one ? '' : ' in any group'}.`
      : `The median time to ${lowerFirst(plain(evLabel))} was ${listJoin(km.map((m, g) => `${med(m)}${isFinite(m.median) ? u : ''} in ${where(g)}`))}.`];
    if (!one) sent.push(`Survival was ${lr.p <= alpha ? 'significantly' : 'insignificantly'} different ${amongTxt(k)} (log-rank P value ${pTxt(lr.p)}).`);
    if (a.commentDetail === 'detailed') sent.splice(1, 0, `${cap(lowerFirst(plain(evLabel)))} occurred in ${listJoin(km.map((m, g) => `${m.events} of ${m.n} patients (${fmt(100 * m.events / m.n, 1)}%) in ${where(g)}`))}.`);
    ats.forEach(tt => sent.push(`At ${fmt(tt, d)}${u}, the estimated survival was ${listJoin(km.map((m, g) => `${fmt(100 * survAt(m, tt), 1)}% in ${where(g)}`))}.`));
    // pairwise log-rank tests (three or more groups), Bonferroni-adjusted
    let pw = null;
    if (a.pairwise && k > 2) {
      pw = pairs(k).map(([i, j]) => ({ i, j, p: S.bonferroni(S.logRank([times[i], times[j]], [ev[i], ev[j]]).p, k * (k - 1) / 2) }));
      const sp = pw.filter(q => q.p <= alpha);
      sent.push(sp.length ? `Pairwise, survival differed significantly between ${pairList(sp, gl)} (P value ${pList(sp.map(q => q.p))}).` : 'Pairwise log-rank comparisons were insignificant after Bonferroni correction.');
      used.add('survPair');
    }
    const f = [`Event: ${evLabel} = ${a.positive}; other patients are censored at their last follow-up`, ...(one ? [] : [`Log-rank χ²(${lr.df}) = ${fmt(lr.chi, 2)}`])];
    if (!one && lr.p <= alpha) f.unshift(`*: Significant as P value ≤ ${alpha}`);
    if (pw) f.push(`Pairwise log-rank (Bonferroni): ${pw.map(q => `${gl[q.i]} vs ${gl[q.j]} P ${pTxt(q.p)}`).join('; ')}`);
    if (mci) f.push('Median survival with its 95% CI (Brookmeyer-Crowley; NR: not reached)');
    if (a.ciBand) f.push('Shaded bands: 95% CI of the survival curves (log-log)');
    if (one) used.add('survival1');
    const sec = {
      kind: 'survival', title: `Kaplan-Meier survival analysis (${evLabel}) of the studied ${one ? 'patients' : 'groups'}`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '),
      figures: [{ sig: one || lr.p <= alpha, caption: `Kaplan-Meier curve of ${lowerFirst(evLabel)}-free survival in the studied ${one ? 'patients' : 'groups'}`.replace('curve of', one ? 'curve of' : 'curves of'),
        spec: { type: 'km', xLabel: timeLabel, ...(a.ciBand ? { band: true } : {}), series: km.map((m, g) => ({ name: gl[g], steps: m.steps, censored: m.censored })), ...(one ? { legend: false } : { note: `${(() => { if (!a.kmHR || k !== 2) return ''; const cx = S.coxRegression(times.flatMap((t, g) => t.map(() => [g])), times.flat(), ev.flat()); const t1 = cx && cx.terms[0]; return t1 && isFinite(t1.hr) ? `HR (${gl[1]} vs ${gl[0]}) = ${fmt(t1.hr, 2)} (95% CI ${fmt(t1.lo, 2)}-${fmt(t1.hi, 2)})\n` : ''; })()}Log-rank P ${pTxt(lr.p)}` }) } }],
      meta: { km, lr }
    };
    // swimmer plot: every patient's follow-up, event or censored
    if (a.swimmer) sec.figures.push({ sig: true, caption: `Follow-up of each patient (swimmer plot)`,
      spec: { type: 'swimmer', xLabel: timeLabel, groups: one ? [] : gl, rows: T.flatMap((x, g) => x.map((r, i) => ({ t: toNum(r[a.outcome]), event: ev[g][i], g, id: cfg.idCols && cfg.idCols[0] ? r[cfg.idCols[0]] : undefined }))) } });
    if (!a.risk && !a.riskUnder) return sec;
    // number at risk: at the chosen survival times, or at six even times over the follow-up
    const tMax = Math.max(...times.flat()), sc = niceScale(0, tMax, 5), rt = [];
    if (ats.length) rt.push(0, ...ats.filter(t => t > 0)); else for (let t = 0; t <= tMax + 1e-9; t += sc.step) rt.push(+t.toFixed(10));
    const atRisk = (g, t) => times[g].filter(x => x >= t).length;
    // events and censored patients in each interval up to the next time
    const inInt = (g, k, ev2) => times[g].filter((x, i) => x >= rt[k] && (k + 1 < rt.length ? x < rt[k + 1] : true) && !!ev[g][i] === ev2).length;
    if (a.riskUnder && sec.figures[0] && sec.figures[0].spec.type === 'km') sec.figures[0].spec.riskTable = { times: rt, title: 'Number at risk', rows: km.map((m, g) => ({ name: one ? 'All patients' : gl[g], series: g, n: rt.map(t => atRisk(g, t)) })) };
    if (!a.risk) return sec;
    return [sec, { kind: 'survival', title: `Number of patients at risk${one ? '' : ' in the studied groups'}`, head: [`Time${unit ? ` (${unit})` : ''}`, ...rt.map(t => fmt(t, d))],
      rows: km.flatMap((m, g) => [[{ t: [one ? 'All patients' : gl[g]], b: true }, ...rt.map(t => ({ t: [String(atRisk(g, t))] }))],
        ...(a.riskCens ? [[{ t: ['   events (censored) to the next time'] }, ...rt.map((t, k) => ({ t: [`${inInt(g, k, true)} (${inInt(g, k, false)})`] }))]] : [])]),
      footnote: `Patients still followed up and free of the event at each time${a.riskCens ? '; under each group: events and, in brackets, patients censored from that time to the next' : ''}.`, comment: '', figures: [], meta: {} }];
  }

  // Cox proportional hazards regression: hazard ratios for time to event
  function coxSection(a, cfg, rows, alpha, d, used) {
    const timeLabel = columnLabel(cfg, a.outcome), evLabel = columnLabel(cfg, a.event);
    // the groups compared: as ticked, the study groups first, none (all patients as one group) or another column first (instead of the study groups)
    let plist = (a.predictors || []).slice(); const gcol = cfg.noGroups ? '' : cfg.groupCol;
    if (a.coxBy === '__all') plist = plist.filter(c => c !== gcol);
    else if (a.coxBy === '__groups' && gcol) plist = [gcol, ...plist.filter(c => c !== gcol)];
    else if (a.coxBy && a.coxBy !== '__groups' && rows.length && a.coxBy in rows[0]) plist = [a.coxBy, ...plist.filter(c => c !== a.coxBy && c !== gcol)];
    const preds = plist.filter(c => c !== a.outcome && c !== a.event).map(c => encodeOwn(a, cfg, rows, c)).filter(e => e.terms.length);
    if (!preds.length) return null;
    const e1 = preds.find(e => e.col === a.int1), e2 = preds.find(e => e.col === a.int2);
    if (e1 && e2 && e1 !== e2) { preds.push({ col: '__int', parts: [e1, e2], label: `${e1.label} × ${e2.label}`, terms: e1.terms.flatMap(t1 => e2.terms.map(t2 => ({ label: `${t1.label} × ${t2.label}`, get: r => t1.get(r) * t2.get(r) }))), ok: r => e1.ok(r) && e2.ok(r) }); used.add('interaction'); }
    const ok = r => isFinite(toNum(r[a.outcome])) && toNum(r[a.outcome]) >= 0 && toCat(r[a.event]) !== null;
    const fitOn = list => {
      const rs = rows.filter(r => ok(r) && list.every(e => e.ok(r)));
      const ev = rs.map(r => toCat(r[a.event]) === a.positive);
      if (ev.filter(Boolean).length < 2) return null;
      return S.coxRegression(rs.map(r => list.flatMap(e => e.terms.map(t => t.get(r)))), rs.map(r => toNum(r[a.outcome])), ev);
    };
    const { model: multi, kept, none: noneSig } = selectModel(preds, fitOn, a.method, 0, a.screenP), uni = a.univariable || a.method === 'screen' ? preds.map(e => fitOn([e])) : null;
    if (!multi && !uni) return null;
    used.add('cox');
    if (a.method === 'backward' || a.method === 'forward' || a.method === 'screen') used.add('sel_' + a.method);
    const est = t => `${fmt(t.hr, 2)} (${fmt(t.lo, 2)}-${fmt(t.hi, 2)})`;
    const head = [''];
    if (uni) head.push('Univariable HR (95% CI)', 'P value');
    if (multi) head.push(`${uni ? 'Multivariable ' : ''}HR (95% CI)`, 'P value');
    const terms = [];
    preds.forEach((e, pi) => {
      const ki = kept.indexOf(e), offset = kept.slice(0, Math.max(0, ki)).reduce((n, x) => n + x.terms.length, 0);
      e.terms.forEach((t, k) => terms.push({ label: t.label, u: uni && uni[pi] ? uni[pi].terms[k] : null, m: multi && ki >= 0 ? multi.terms[offset + k] : null }));
    });
    const trows = terms.map(({ label, u, m }) => {
      const row = [{ t: [label], b: true }];
      if (uni) row.push({ t: [u ? est(u) : '—'] }, { t: [u ? fmtP(u.p, alpha) : '—'] });
      if (multi) row.push({ t: [m ? est(m) : '—'] }, { t: [m ? fmtP(m.p, alpha) : '—'] });
      return row;
    });
    const sig = terms.filter(x => (x.m || x.u) && (x.m || x.u).p <= alpha);
    const f = [];
    if (sig.length) f.push(`*: Significant as P value ≤ ${alpha}`);
    f.push('HR: Hazard ratio', 'CI: Confidence interval', `Event: ${evLabel} = ${a.positive}`);
    if (multi) f.push(`Model: n=${multi.n} (${multi.events} events), likelihood ratio χ²(${multi.df}) = ${fmt(multi.chi, 2)}, P ${pTxt(multi.pModel)}`);
    if (multi && multi.unstable) f.push('Warning: the model did not converge or has extreme estimates, so they are unreliable');
    if (methodNote(a.method, a.screenP)) f.push(methodNote(a.method, a.screenP));
    const refs = preds.filter(e => e.ref).map(e => `${e.label}: reference = ${e.ref}`);
    if (refs.length) f.push(refs.join(', '));
    const what = lowerFirst(plain(evLabel));
    const phr = x => `${lowerFirst(x.label)} (HR = ${fmt(x.t.hr, 2)}, 95% CI ${fmt(x.t.lo, 2)}-${fmt(x.t.hi, 2)}, P value ${pTxt(x.t.p)})`;
    const sm = terms.filter(x => x.m && x.m.p <= alpha).map(x => ({ label: x.label, t: x.m }));
    const sent = [];
    if (multi) sent.push(sm.length ? `In ${preds.length > 1 ? 'multivariable ' : ''}Cox regression, ${listJoin(sm.map(phr))} ${sm.length > 1 ? 'were independent predictors' : 'was a significant predictor'} of ${what}.`
      : `None of the studied variables was a significant ${preds.length > 1 ? 'independent ' : ''}predictor of ${what} in Cox regression.`);
    else sent.push(noneSig ? `No variable was significantly associated with ${what} in univariable analysis (P < ${screenCut(a.screenP)}), so no multivariable model was built.` : 'The multivariable model could not be estimated: too few events or collinear predictors.');
    if (multi && a.method === 'screen' && kept.length < preds.length) sent.push(`Only the ${kept.length} variable${kept.length > 1 ? 's' : ''} with a univariable P value below ${screenCut(a.screenP)} entered the multivariable model.`);
    if (a.commentDetail === 'detailed' && multi) {
      sm.forEach(x => sent.push(`For ${lowerFirst(x.label)}, the hazard of ${what} was ${fmt(Math.abs(x.t.hr - 1) * 100, 0)}% ${x.t.hr >= 1 ? 'higher' : 'lower'} ${/ vs /.test(x.label) ? 'compared with the reference category' : 'for each one-unit increase'} (HR = ${fmt(x.t.hr, 2)}).`));
      const ns = terms.filter(x => x.m && !(x.m.p <= alpha));
      if (ns.length) sent.push(`${cap(listJoin(ns.map(x => `${lowerFirst(x.label)} (P value ${pTxt(x.m.p)})`)))} ${ns.length > 1 ? 'were' : 'was'} not significant.`);
      sent.push(`The model included ${multi.n} patients with ${multi.events} events (likelihood ratio P value ${pTxt(multi.pModel)}).`);
    }
    const fg = a.forest ? forestFigure(terms, 'cox', what, alpha, d) : null;
    // nomogram of the Cox model (main effects): points of each predictor, total points, and the probability of survival (free of the event) at each time asked
    const nomoFigs = [];
    if (a.nomogram && multi && !kept.some(e => e.col === '__int')) { try {
      const beta = multi.terms.map(t => t.B); let off = 0;
      const items = kept.map(e => { const bs = beta.slice(off, off + e.terms.length); off += e.terms.length;
        if (!e.ref) { const xs = rows.filter(e.ok).map(r => toNum(r[e.col])).filter(isFinite), lo = Math.min(...xs), hi = Math.max(...xs), sc = niceScale(lo, hi, 6), vals = [];
          for (let v = sc.min; v <= sc.max + 1e-9; v += sc.step) if (v >= lo - 1e-9 && v <= hi + 1e-9) vals.push(+v.toFixed(10));
          if (vals.length < 2) vals.splice(0, vals.length, lo, hi);
          return { label: plain(e.label), pts: vals.map(v => ({ c: bs[0] * v, text: String(+v.toPrecision(6)) })) }; }
        return { label: plain(e.label), pts: [{ c: 0, text: e.ref }, ...e.terms.map((t, j) => ({ c: bs[j], text: t.label.slice(e.label.length + 2, t.label.lastIndexOf(' vs ')) }))] }; });
      const mn = items.map(it => Math.min(...it.pts.map(q => q.c))), rg = items.map((it, i) => Math.max(...it.pts.map(q => q.c)) - mn[i]), Rm = Math.max(...rg);
      // the baseline cumulative hazard (Breslow) from the patients of the model
      const rs = rows.filter(r => ok(r) && kept.every(e => e.ok(r))), lp = rs.map(r => kept.flatMap(e => e.terms.map(t => t.get(r))).reduce((s0, x, i) => s0 + x * beta[i], 0)), T = rs.map(r => toNum(r[a.outcome])), E = rs.map(r => toCat(r[a.event]) === a.positive);
      const H0 = t => { let h = 0; [...new Set(T.filter((u, i) => E[i] && u <= t))].sort((x, y) => x - y).forEach(u => { const dd = T.filter((v, i) => E[i] && v === u).length, risk = lp.reduce((s0, l, i) => s0 + (T[i] >= u ? Math.exp(l) : 0), 0); if (risk > 0) h += dd / risk; }); return h; };
      const maxT = Math.max(...T), ats = String(a.nomoAt || '').split(/[,;\s]+/).map(Number).filter(x => x > 0 && x <= maxT), times = (ats.length ? ats : [niceScale(0, maxT / 2, 4).step * Math.max(1, Math.round(maxT / 2 / niceScale(0, maxT / 2, 4).step))]).slice(0, 3);
      if (Rm > 0) { const totalMax = S.sum(rg) / Rm * 100, base = S.sum(mn), sc = niceScale(0, totalMax, 8), total = [];
        for (let v = 0; v <= totalMax + 1e-9; v += sc.step) total.push({ pos: v, text: String(+v.toFixed(6)) });
        const u = (/\(([^)]+)\)\s*$/.exec(timeLabel) || [])[1] || (/month/i.test(a.outcome) ? 'months' : /week/i.test(a.outcome) ? 'weeks' : /day/i.test(a.outcome) ? 'days' : /year/i.test(a.outcome) ? 'years' : '');
        times.forEach(t => { const h = H0(t); if (!(h > 0)) return;
          const prob = [0.99, 0.95, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.05].map(sv => ({ pos: (Math.log(-Math.log(sv) / h) - base) * 100 / Rm, text: String(sv) })).filter(q => isFinite(q.pos) && q.pos >= 0 && q.pos <= totalMax).sort((x, y) => x.pos - y.pos);
          if (prob.length < 2) return; used.add('nomogram');
          nomoFigs.push({ sig: true, caption: `Nomogram of the Cox regression model: probability free of ${what} at ${fmt(t, d)}${u ? ' ' + u : ''}`, spec: { type: 'nomogram', rows: items.map((it, i) => ({ label: it.label, ticks: it.pts.map(q => ({ pos: (q.c - mn[i]) / Rm * 100, text: q.text })) })), total, totalMax, prob, probLabel: `Free of ${what} at ${fmt(t, d)}${u ? ' ' + u : ''}` } }); }); } } catch (e) { console.error(e); } }
    return { kind: 'cox', title: `Cox regression analysis for prediction of ${what}`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '), figures: [...(fg ? [fg] : []), ...nomoFigs], meta: withCtx({ multi, uni }, { kind: 'cox', preds, kept, multi, uni, terms, fitOn, ok, what }) };
  }

  // McNemar / McNemar–Bowker: change of a categorical variable between two measurements, in each group and overall
  function mcnemarSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G;
    if (!a.second) return null;
    const l1 = columnLabel(cfg, a.outcome), l2 = columnLabel(cfg, a.second);
    const rs = rows.filter(r => toCat(r[a.outcome]) !== null && toCat(r[a.second]) !== null);
    const lv = [...new Set([...levelsOf(cfg, rs, a.outcome), ...levelsOf(cfg, rs, a.second)])];
    if (lv.length < 2) return null;
    const pos = lv.includes(a.positive) ? a.positive : lv[0];
    const sets = gl.length < 2 ? [{ name: 'All patients', rs }] : [...gl.map((g, i) => ({ name: g, rs: rs.filter(r => groupOf(cfg, r) === groups[i]) })), { name: 'All patients', rs }];
    used.add('mcnemar');
    const res = sets.map(x => {
      const t = lv.map(u => lv.map(v => x.rs.filter(r => toCat(r[a.outcome]) === u && toCat(r[a.second]) === v).length));
      return { ...x, n: x.rs.length, p1: x.rs.filter(r => toCat(r[a.outcome]) === pos).length, p2: x.rs.filter(r => toCat(r[a.second]) === pos).length, test: x.rs.length ? S.mcnemar(t) : null };
    });
    const pct = (k, n) => `${k} (${fmt(n ? 100 * k / n : 0, 1)}%)`;
    const head = ['', 'n', `${plain(l1)}: ${pos}`, `${plain(l2)}: ${pos}`, 'P value'];
    const trows = res.map(x => [{ t: [x.name], b: true }, { t: [String(x.n)] }, { t: [pct(x.p1, x.n)] }, { t: [pct(x.p2, x.n)] }, { t: [x.test ? fmtP(x.test.p, alpha) : '—'] }]);
    const tests = [...new Set(res.filter(x => x.test).map(x => x.test.test))];
    const sent = res.filter(x => x.test).map(x => `In ${x.name === 'All patients' ? 'all patients' : x.name}, the proportion with ${lowerFirst(plain(l1))} ${pos} (${fmt(x.n ? 100 * x.p1 / x.n : 0, 1)}%) ${x.test.p <= alpha ? 'changed significantly' : 'did not change significantly'} at ${lowerFirst(plain(l2))} (${fmt(x.n ? 100 * x.p2 / x.n : 0, 1)}%, P value ${pTxt(x.test.p)}).`);
    const f = [];
    if (res.some(x => x.test && x.test.p <= alpha)) f.push(`*: Significant as P value ≤ ${alpha}`);
    f.push(`Data are presented as frequency (%), P values by ${listJoin(tests)} test${tests.length > 1 ? 's' : ''}`);
    if (lv.length > 2) f.push(`categories: ${lv.join(', ')}`);
    return { kind: 'mcnemar', title: `${plain(l1)} versus ${lowerFirst(plain(l2))} in the studied ${sets.length > 1 ? 'groups' : 'patients'} (paired comparison)`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '), figures: [], meta: { res } };
  }

  // Cohen's kappa between two raters / methods (categorical), with the cross-table
  function kappaSection(a, cfg, rows, alpha, d, used) {
    if (!a.second) return null;
    const l1 = columnLabel(cfg, a.outcome), l2 = columnLabel(cfg, a.second);
    const rs = rows.filter(r => toCat(r[a.outcome]) !== null && toCat(r[a.second]) !== null);
    const lv = [...new Set([...levelsOf(cfg, rs, a.outcome), ...levelsOf(cfg, rs, a.second)])];
    if (lv.length < 2 || rs.length < 2) return null;
    const t = lv.map(u => lv.map(v => rs.filter(r => toCat(r[a.outcome]) === u && toCat(r[a.second]) === v).length));
    const k = S.cohenKappa(t);
    used.add('kappa');
    const grade = v => v < 0 ? 'poor' : v <= 0.2 ? 'slight' : v <= 0.4 ? 'fair' : v <= 0.6 ? 'moderate' : v <= 0.8 ? 'substantial' : 'almost perfect';
    const head = [`${plain(l1)} \\ ${plain(l2)}`, ...lv, 'Total'];
    const trows = lv.map((u, i) => [{ t: [u], b: true }, ...t[i].map(c => ({ t: [String(c)] })), { t: [String(S.sum(t[i]))] }]);
    trows.push([{ t: ['Total'], b: true }, ...lv.map((_, j) => ({ t: [String(S.sum(t.map(r => r[j])))] })), { t: [String(rs.length)] }]);
    trows.push([{ t: ['Agreement'], b: true }, { t: [`${fmt(100 * k.po, 1)}%, κ = ${fmt(k.kappa, 3)} (95% CI ${fmt(k.lo, 3)} to ${fmt(k.hi, 3)}), P ${pTxt(k.p)}`], span: lv.length + 1 }]);
    // weighted kappa for ordered categories (in the order of the levels)
    const wk = a.weights === 'linear' || a.weights === 'quadratic' ? S.weightedKappa(t, a.weights) : null;
    if (wk) { trows.push([{ t: [`Weighted κ (${a.weights})`], b: true }, { t: [`κw = ${fmt(wk.kappa, 3)} (95% CI ${fmt(wk.lo, 3)} to ${fmt(wk.hi, 3)}), P ${pTxt(wk.p)}`], span: lv.length + 1 }]); used.add('kappaW'); }
    const f = [`κ: Cohen's kappa`, ...(wk ? [`κw: ${a.weights}-weighted kappa for the categories in the order ${lv.join(' < ')}`] : []), 'CI: Confidence interval', 'Interpretation (Landis & Koch): ≤0.20 slight, 0.21-0.40 fair, 0.41-0.60 moderate, 0.61-0.80 substantial, >0.80 almost perfect'];
    const sent = [`The agreement between ${lowerFirst(plain(l1))} and ${lowerFirst(plain(l2))} was ${grade(k.kappa)} (observed agreement ${fmt(100 * k.po, 1)}%, κ = ${fmt(k.kappa, 3)}, 95% CI ${fmt(k.lo, 3)} to ${fmt(k.hi, 3)}, P value ${pTxt(k.p)}).`];
    if (wk) sent.push(`Taking the order of the categories into account, the ${a.weights}-weighted kappa was ${fmt(wk.kappa, 3)} (95% CI ${fmt(wk.lo, 3)} to ${fmt(wk.hi, 3)}), indicating ${grade(wk.kappa)} agreement.`);
    return { kind: 'kappa', title: `Agreement between ${lowerFirst(plain(l1))} and ${lowerFirst(plain(l2))}`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '), figures: [], meta: { k } };
  }

  // ICC and Bland–Altman agreement between two numeric methods / raters
  function agreementSection(a, cfg, rows, alpha, d, used) {
    if (!a.second) return null;
    const l1 = columnLabel(cfg, a.outcome), l2 = columnLabel(cfg, a.second);
    const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && isFinite(toNum(r[a.second])));
    if (rs.length < 3) return null;
    const x = rs.map(r => toNum(r[a.outcome])), y = rs.map(r => toNum(r[a.second]));
    const ic0 = S.icc(x.map((v, i) => [v, y[i]])), dx = S.describe(x), dy = S.describe(y);
    // consistency ICC (C,1) / (C,k) instead of absolute agreement (A,1) / (A,k) when chosen
    const cons = a.iccType === 'consistency', ic = cons ? { ...ic0, ...ic0.consistency } : ic0;
    // Bland-Altman of percentage differences ((A − B) / mean × 100) when chosen
    // pairs with a mean of zero have no percentage difference and are left out
    const keep = x.map((v, i) => v + y[i] !== 0), pctBA = !!a.baPct && keep.filter(Boolean).length >= 3, dropped = keep.filter(k2 => !k2).length;
    const ba = pctBA ? (() => { const xs = x.filter((_, i) => keep[i]), ys = y.filter((_, i) => keep[i]), m = xs.map((v, i) => (v + ys[i]) / 2), dd2 = xs.map((v, i) => 100 * (v - ys[i]) / m[i]);
      return { ...S.blandAltman(dd2, new Array(dd2.length).fill(0)), means: m }; })() : S.blandAltman(x, y);
    used.add('icc'); if (cons) used.add('iccC');
    const ci = (lo, hi, dd = d) => `${fmt(lo, dd)} to ${fmt(hi, dd)}`;
    const head = ['', 'Value', '95% CI', 'P value'];
    const trows = [
      [{ t: [`${plain(l1)} (${meanSdName(true)})`], b: true }, { t: [msd(dx.mean, dx.sd, d)] }, { t: ['—'] }, { t: ['—'] }],
      [{ t: [`${plain(l2)} (${meanSdName(true)})`], b: true }, { t: [msd(dy.mean, dy.sd, d)] }, { t: ['—'] }, { t: ['—'] }],
      [{ t: [pctBA ? 'Mean difference (bias), %' : 'Mean difference (bias)'], b: true }, { t: [fmt(ba.bias, d)] }, { t: [ci(ba.biasLo, ba.biasHi)] }, { t: [fmtP(ba.p, alpha)] }],
      [{ t: [pctBA ? '95% limits of agreement, %' : '95% limits of agreement'], b: true }, { t: [ci(ba.lo, ba.hi)] }, { t: ['—'] }, { t: ['—'] }],
      [{ t: ['ICC, single measures'], b: true }, { t: [fmt(ic.single, 3)] }, { t: [ci(ic.lo, ic.hi, 3)] }, { t: [fmtP(ic.p, alpha)] }],
      [{ t: ['ICC, average measures'], b: true }, { t: [fmt(ic.average, 3)] }, { t: [ci(ic.loAvg, ic.hiAvg, 3)] }, { t: [fmtP(ic.p, alpha)] }]
    ];
    const grade = v => v < 0.5 ? 'poor' : v < 0.75 ? 'moderate' : v < 0.9 ? 'good' : 'excellent';
    const f = [`*: Significant as P value ≤ ${alpha}`, `n = ${rs.length}`, `Bias = ${plain(l1)} − ${plain(l2)} (P by paired t-test)`, `ICC: Intraclass correlation coefficient (${cons ? 'two-way mixed effects, consistency' : 'two-way random effects, absolute agreement'})`, ...(pctBA ? [`Bland-Altman of percentage differences: (${plain(l1)} − ${plain(l2)}) / mean × 100${dropped ? ` (${dropped} pair${dropped > 1 ? 's' : ''} with a mean of 0 left out)` : ''}`] : []), 'Interpretation (Koo & Li): <0.5 poor, 0.5-0.75 moderate, 0.75-0.9 good, >0.9 excellent'];
    const sent = [`The agreement between ${lowerFirst(plain(l1))} and ${lowerFirst(plain(l2))} was ${grade(ic.single)} (ICC = ${fmt(ic.single, 3)}, 95% CI ${ci(ic.lo, ic.hi, 3)}).`,
      `The mean ${pctBA ? 'percentage ' : ''}difference was ${fmt(ba.bias, d)}${pctBA ? '%' : ''} (95% CI ${ci(ba.biasLo, ba.biasHi)}${ba.p <= alpha ? ', significantly different from zero' : ''}), with 95% limits of agreement from ${ci(ba.lo, ba.hi)}${pctBA ? '%' : ''}.`];
    const baReg = a.baReg && ba.means && ba.means.length > 3 ? S.linearRegression(ba.means.map(m => [m]), ba.diffs) : null;
    return {
      kind: 'agreement', title: `Agreement between ${lowerFirst(plain(l1))} and ${lowerFirst(plain(l2))}`, head, rows: trows, footnote: [...f, ...(baReg ? [`Proportional bias: slope of the differences on the means = ${fmt(baReg.coef[1], 3)} (P ${pTxt(baReg.terms[1].p)})`] : [])].join(', ') + '.', comment: sent.join(' ') + (baReg ? ` ${baReg.terms[1].p <= alpha ? 'There was significant proportional bias: the difference between the methods changed with the size of the measurement' : 'There was no significant proportional bias'} (slope ${fmt(baReg.coef[1], 3)}, P value ${pTxt(baReg.terms[1].p)}).` : ''),
      figures: [{ sig: true, caption: `Bland-Altman plot of ${lowerFirst(plain(l1))} versus ${lowerFirst(plain(l2))}`,
        spec: { type: 'ba', x: ba.means, y: ba.diffs, bias: ba.bias, lo: ba.lo, hi: ba.hi, ...(baReg ? { reg: { a: baReg.coef[0], b: baReg.coef[1] } } : {}), xLabel: `Mean of ${plain(l1)} and ${plain(l2)}`, yLabel: pctBA ? `Difference, % of the mean (${plain(l1)} − ${plain(l2)})` : `Difference (${plain(l1)} − ${plain(l2)})`, dec: d } }],
      meta: { ic, ba }
    };
  }

  // diagnostic accuracy of a categorical index test against a reference standard (2×2)
  function diagnosticSection(a, cfg, rows, alpha, d, used) {
    if (!a.event || !a.eventPositive) return null;
    const refLabel = columnLabel(cfg, a.outcome), idxLabel = columnLabel(cfg, a.event);
    const rs = rows.filter(r => toCat(r[a.outcome]) !== null && toCat(r[a.event]) !== null);
    const isRef = r => toCat(r[a.outcome]) === a.positive, isPos = r => toCat(r[a.event]) === a.eventPositive;
    const tp = rs.filter(r => isRef(r) && isPos(r)).length, fn = rs.filter(r => isRef(r) && !isPos(r)).length;
    const fp = rs.filter(r => !isRef(r) && isPos(r)).length, tn = rs.filter(r => !isRef(r) && !isPos(r)).length;
    if (!(tp + fn) || !(fp + tn)) return null;
    const x = S.diagnostic2x2(tp, fp, fn, tn);
    used.add('diagnostic');
    const pc = q => `${fmt(100 * q.v, 1)}%`, pci = q => `${fmt(100 * q.lo, 1)}-${fmt(100 * q.hi, 1)}%`, r2 = q => fmt(q.v, 2), r2ci = q => `${fmt(q.lo, 2)}-${fmt(q.hi, 2)}`;
    const head = ['', 'Value', '95% CI'];
    const trows = [['Sensitivity', x.sens, 1], ['Specificity', x.spec, 1], ['Positive predictive value', x.ppv, 1], ['Negative predictive value', x.npv, 1],
      ['Positive likelihood ratio', x.lrPos, 0], ['Negative likelihood ratio', x.lrNeg, 0], ['Accuracy', x.accuracy, 1], ['Prevalence', x.prevalence, 1]]
      .map(([n, q, isP]) => [{ t: [n], b: true }, { t: [isP ? pc(q) : r2(q)] }, { t: [isP ? pci(q) : r2ci(q)] }]);
    const refName = isGroupCol(cfg, a.outcome) ? (cfg.groupLabels[a.positive] || a.positive) : `${lowerFirst(plain(refLabel))} (${a.positive})`;
    // predictive values at another prevalence (Bayes' theorem), e.g. that of the target population
    const prev = parseFloat(String(a.prev ?? '').replace(',', '.')) / 100, prevOk = prev > 0 && prev < 1;
    const ppvAt = prevOk ? x.sens.v * prev / (x.sens.v * prev + (1 - x.spec.v) * (1 - prev)) : NaN, npvAt = prevOk ? x.spec.v * (1 - prev) / (x.spec.v * (1 - prev) + (1 - x.sens.v) * prev) : NaN;
    if (prevOk) trows.push([{ t: [`PPV at a prevalence of ${fmt(100 * prev, 1)}%`], b: true }, { t: [`${fmt(100 * ppvAt, 1)}%`] }, { t: ['—'] }], [{ t: [`NPV at a prevalence of ${fmt(100 * prev, 1)}%`], b: true }, { t: [`${fmt(100 * npvAt, 1)}%`] }, { t: ['—'] }]);
    const f = [`Index test: ${idxLabel} = ${a.eventPositive}`, `Reference standard: ${refLabel} = ${a.positive}`, `TP = ${tp}, FP = ${fp}, FN = ${fn}, TN = ${tn}`,
      'CIs for proportions are exact (Clopper-Pearson), for likelihood ratios by the log method'];
    const sent = [`For the detection of ${refName}, ${lowerFirst(plain(idxLabel))} (${a.eventPositive}) had a sensitivity of ${pc(x.sens)} (95% CI ${pci(x.sens)}) and a specificity of ${pc(x.spec)} (95% CI ${pci(x.spec)}), with a positive predictive value of ${pc(x.ppv)}, a negative predictive value of ${pc(x.npv)} and an overall accuracy of ${pc(x.accuracy)}.`];
    if (isFinite(x.lrPos.v)) sent.push(`The positive and negative likelihood ratios were ${r2(x.lrPos)} and ${r2(x.lrNeg)} respectively.`);
    if (prevOk) { sent.push(`At a prevalence of ${fmt(100 * prev, 1)}%, the positive and negative predictive values would be ${fmt(100 * ppvAt, 1)}% and ${fmt(100 * npvAt, 1)}%.`); f.push("Predictive values at the chosen prevalence by Bayes' theorem"); }
    return { kind: 'diagnostic', title: `Diagnostic accuracy of ${lowerFirst(plain(idxLabel))} for ${refName}`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '), figures: [], meta: { x } };
  }

  // Cronbach's alpha for a set of numeric items (questionnaire reliability)
  // Cochran's Q: the same yes/no outcome measured several times in the same patients (each study group, and all patients)
  function cochranSection(a, cfg, rows, alpha, d, used, G) {
    const cols = (a.predictors || []).filter(c => rows.some(r => toCat(r[c]) !== null)); if (cols.length < 2) return null;
    const pos = a.positive || 'Yes', is = v => toCat(v) === null ? NaN : +(toCat(v).toLowerCase() === String(pos).toLowerCase());
    const sets = [...(G.groups.length > 1 ? G.groups.map((g, i) => [G.gl[i], rows.filter(r => groupOf(cfg, r) === g)]) : []), ['All patients', rows]];
    const head = ['', ...cols.map(c => columnLabel(cfg, c)), 'n', "Cochran's Q", 'P value'], trows = [], sent = [];
    sets.forEach(([name, rs]) => {
      const M = rs.map(r => cols.map(c => is(r[c]))).filter(m => m.every(x => x === 0 || x === 1)), q = S.cochranQ(M); if (!q) return;
      trows.push([{ t: [name], b: true }, ...q.counts.map(c => ({ t: [npc(c, 100 * c / q.n, q.n)] })), { t: [String(q.n)] }, { t: [`Q(${q.df}) = ${fmt(q.Q, 2)}`] }, { t: [fmtP(q.p, alpha)] }]);
      sent.push(`${name === 'All patients' ? 'Among all patients' : `In ${name}`}, the proportion of “${pos}” ${q.p <= alpha ? 'changed significantly' : 'did not change significantly'} across ${listJoin(cols.map(c => columnLabel(cfg, c)))} (Cochran's Q = ${fmt(q.Q, 2)}, P value ${pTxt(q.p)}).`);
    });
    if (!trows.length) return null; used.add('cochran');
    return { kind: 'cochran', title: `“${pos}” across ${cols.length} repeated measurements (${listJoin(cols.map(c => columnLabel(cfg, c)))})`, head, rows: trows,
      footnote: `Data are n (%) of the patients with “${pos}” among those with every measurement, Cochran's Q test.`, comment: sent.join(' '), figures: [], meta: {} };
  }
  // equivalence of two groups by two one-sided t-tests (TOST) against a margin ± Δ of the mean difference
  function tostSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, D = Math.abs(toNum(a.margin)); if (groups.length < 2 || !(D > 0)) return null;
    const lab = columnLabel(cfg, a.outcome), vals = g => rows.filter(r => groupOf(cfg, r) === g).map(r => toNum(r[a.outcome])).filter(isFinite);
    const head = ['Comparison', 'Mean ± SD (first)', 'Mean ± SD (second)', 'Mean difference (90% CI)', 'Margin', 'P (lower)', 'P (upper)', 'TOST P value', 'Conclusion'], trows = [], sent = [];
    pairs(groups.length).forEach(([i, j]) => {
      const x = vals(groups[i]), y = vals(groups[j]); if (x.length < 2 || y.length < 2) return;
      const t = S.tost(x, y, -D, D), eq = t.p <= alpha, ms = v => `${fmt(S.mean(v), d)} ± ${fmt(S.sd(v), d)}`;
      trows.push([{ t: [`${gl[i]} vs ${gl[j]}`], b: true }, { t: [ms(x)] }, { t: [ms(y)] }, { t: [`${fmt(t.md, d)} (${fmt(t.lo90, d)} to ${fmt(t.hi90, d)})`] }, { t: [`± ${fmt(D, d)}`] },
        { t: [fmtP(t.pL, -1)] }, { t: [fmtP(t.pU, -1)] }, { t: [fmtP(t.p, alpha)] }, { t: [eq ? 'Equivalent' : 'Not shown equivalent'] }]);
      sent.push(`${gl[i]} and ${gl[j]} ${eq ? 'were statistically equivalent' : 'could not be shown to be equivalent'} in ${lowerFirst(plain(lab))} within a margin of ± ${fmt(D, d)} (mean difference ${fmt(t.md, d)}, 90% CI ${fmt(t.lo90, d)} to ${fmt(t.hi90, d)}; TOST P value ${pTxt(t.p)}).`);
    });
    if (!trows.length) return null; used.add('tost');
    return { kind: 'tost', title: `Equivalence of ${lowerFirst(plain(lab))} between the studied groups (margin ± ${fmt(D, d)})`, head, rows: trows,
      footnote: `Two one-sided t-tests (TOST); the groups are equivalent when the 90% CI of the mean difference lies within the margin (TOST P value ≤ ${alpha}).`, comment: sent.join(' '), figures: [], meta: {} };
  }
  /* ---------- non-inferiority, equivalence and superiority trials (a margin for the difference new − reference) ---------- */
  const DESIGN_NAME = { noninf: 'non-inferiority', equiv: 'equivalence', superior: 'superiority' };
  function noninfSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, M0 = Math.abs(parseFloat(String(a.margin ?? '').replace(',', '.'))); if (groups.length < 2 || !(M0 >= 0) || (!(M0 > 0) && a.design !== 'superior')) return null;
    const tg = groups.includes(a.treat) ? a.treat : groups[1], rg = groups.includes(a.control) && a.control !== tg ? a.control : groups.find(g => g !== tg);
    const tl = gl[groups.indexOf(tg)], rl = gl[groups.indexOf(rg)], design = DESIGN_NAME[a.design] ? a.design : 'noninf', better = a.better === 'lower' ? 'lower' : 'higher';
    const conf = (+a.conf || (design === 'equiv' ? 90 : 95)) / 100, cpct = Math.round(conf * 100), lab = plain(columnLabel(cfg, a.outcome));
    const binary = columnKind(cfg, rows, a.outcome) !== 'numeric', pos = a.positive, M = binary ? M0 / 100 : M0, unit = binary ? ' percentage points' : '';
    const cov = binary ? [] : (a.predictors || []).filter(c => c !== a.outcome).map(c => encode(cfg, rows, c)).filter(e => e.terms.length);
    const pops = [{ name: 'Intention-to-treat', rows }];
    if (a.ppCol && a.ppVal !== undefined && a.ppVal !== '') pops.push({ name: 'Per-protocol', rows: rows.filter(r => toCat(r[a.ppCol]) === a.ppVal) });
    if (pops.length === 1) pops[0].name = 'All patients';
    const fx = v => binary ? fmt(100 * v, 1) : fmt(v, d);
    const verdict = r => { const up = better === 'higher';
      if (design === 'equiv') return r.lo > -M && r.hi < M ? 'Equivalent' : r.lo > M || r.hi < -M ? 'Not equivalent' : 'Inconclusive';
      if (design === 'superior') return (up ? r.lo > M : r.hi < -M) ? 'Superior' : 'Not shown superior';
      if (up ? r.lo > -M : r.hi < M) return (up ? r.lo > 0 : r.hi < 0) ? 'Non-inferior (and superior)' : 'Non-inferior';
      return (up ? r.hi < -M : r.lo > M) ? 'Inferior' : 'Inconclusive'; };
    const res = pops.map(pop => {
      const T = pop.rows.filter(r => groupOf(cfg, r) === tg), R = pop.rows.filter(r => groupOf(cfg, r) === rg);
      if (binary) { const ok = r => toCat(r[a.outcome]) !== null, t1 = T.filter(ok), r1 = R.filter(ok), x1 = t1.filter(r => toCat(r[a.outcome]) === pos).length, x2 = r1.filter(r => toCat(r[a.outcome]) === pos).length, n1 = t1.length, n2 = r1.length;
        if (n1 < 2 || n2 < 2) return null; const nc = S.newcombeDiff(x1, n1, x2, n2, conf), p1 = x1 / n1, p2 = x2 / n2, se = Math.sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2) || 1e-9;
        const m = S.marginTest(nc.d, se, Infinity, M, design, better, conf, d0 => S.fmZ(x1, n1, x2, n2, d0));
        return { pop, ...m, lo: nc.lo, hi: nc.hi, tTxt: `${x1}/${n1} (${fmt(100 * p1, 1)}%)`, rTxt: `${x2}/${n2} (${fmt(100 * p2, 1)}%)`, n1, n2, p2 }; }
      const ok = r => isFinite(toNum(r[a.outcome])) && cov.every(e => e.ok(r)), t1 = T.filter(ok), r1 = R.filter(ok); if (t1.length < 2 || r1.length < 2) return null;
      const xv = t1.map(r => toNum(r[a.outcome])), yv = r1.map(r => toNum(r[a.outcome])), all = [...t1, ...r1];
      let est, se, df;
      if (cov.length) { const lr = S.linearRegression(all.map((r, i) => [i < t1.length ? 1 : 0, ...cov.flatMap(e => e.terms.map(t => t.get(r)))]), all.map(r => toNum(r[a.outcome]))); if (!lr) return null; est = lr.coef[1]; se = lr.terms[1].se; df = lr.df; }
      else { const tt = S.tost(xv, yv, -1, 1); est = tt.md; se = tt.se; df = tt.df; }
      const m = S.marginTest(est, se, df, M, design, better, conf), ms = v => `${fmt(S.mean(v), d)} ± ${fmt(S.sd(v), d)} (n=${v.length})`;
      return { pop, ...m, tTxt: ms(xv), rTxt: ms(yv), n1: xv.length, n2: yv.length, sd: Math.sqrt(((xv.length - 1) * S.variance(xv) + (yv.length - 1) * S.variance(yv)) / (xv.length + yv.length - 2)) };
    }).filter(Boolean);
    if (!res.length) return null; used.add('noninf'); if (cov.length) used.add('noninfAdj');
    res.forEach(r => { r.v = verdict(r); });
    const sg = s0 => M > 0 ? s0 : '', mTxt = design === 'equiv' ? `± ${fx(M)}${unit}` : design === 'superior' ? `${sg(better === 'higher' ? '+' : '−')}${fx(M)}${unit}` : `${sg(better === 'higher' ? '−' : '+')}${fx(M)}${unit}`, a1 = (1 - conf) / 2;
    const effName = binary ? `Risk difference, % (${cpct}% CI)` : `${cov.length ? 'Adjusted mean' : 'Mean'} difference (${cpct}% CI)`;
    const head = ['Population', `${tl} (new)`, `${rl} (reference)`, effName, 'Margin', `P (${DESIGN_NAME[design]})`, 'Conclusion'];
    const trows = res.map(r => [{ t: [r.pop.name], b: true }, { t: [r.tTxt] }, { t: [r.rTxt] }, { t: [`${fx(r.est)} (${fx(r.lo)} to ${fx(r.hi)})`] }, { t: [mTxt] }, { t: [fmtP(r.p, a1)] }, { t: [r.v] }]);
    const what = binary ? `the proportion of ${lowerFirst(lab)} (${pos})` : lowerFirst(lab);
    const sent = res.map(r => `${res.length > 1 ? `In the ${r.pop.name.toLowerCase()} population, the` : 'The'} difference in ${what} between ${tl} and ${rl} was ${fx(r.est)}${binary ? ' percentage points' : ''} (${cpct}% CI ${fx(r.lo)} to ${fx(r.hi)}); ${
      design === 'equiv' ? (r.v === 'Equivalent' ? `the CI lay entirely within the equivalence margin of ± ${fx(M)}${unit}, so the treatments were equivalent` : `the CI was not entirely within the equivalence margin of ± ${fx(M)}${unit}, so equivalence was not shown`)
      : design === 'superior' ? (r.v === 'Superior' ? `the CI excluded the superiority margin of ${fx(M)}${unit}, so ${tl} was superior` : `the CI did not exclude the superiority margin of ${fx(M)}${unit}, so superiority was not shown`)
      : r.v.startsWith('Non-inferior') ? `the ${better === 'higher' ? 'lower' : 'upper'} limit of the CI did not cross the non-inferiority margin of ${mTxt}, so ${tl} was non-inferior to ${rl}${r.v.includes('superior') ? ', and also superior as the CI excluded zero' : ''}`
      : r.v === 'Inferior' ? `the whole CI lay beyond the non-inferiority margin of ${mTxt}, so ${tl} was inferior to ${rl}` : `the CI crossed the non-inferiority margin of ${mTxt}, so non-inferiority was not shown`} (P value ${pTxt(r.p)}).`);
    if (res.length > 1) sent.push(res.every(r => r.v === res[0].v) ? `The ${res.map(r => r.pop.name.toLowerCase()).join(' and ')} analyses agreed.` : `The ${res.map(r => r.pop.name.toLowerCase()).join(' and ')} analyses did not agree, so the result should be interpreted with caution.`);
    const f = [`${effName.replace(/ \(.*$/, '')}: ${tl} − ${rl}`, `${better === 'higher' ? 'Higher' : 'Lower'} values of ${lowerFirst(lab)} are better`,
      design === 'equiv' ? `equivalence when the ${cpct}% CI lies within ± ${fx(M)}${unit} (two one-sided tests)` : design === 'superior' ? `superiority when the ${cpct}% CI excludes ${mTxt}` : `non-inferiority when the ${cpct}% CI excludes the margin ${mTxt}`, `one-sided P values; *: P ≤ ${fmt(a1, 3)}; the conclusion follows the CI`,
      binary ? "Newcombe's hybrid score CI and the Farrington-Manning test" : cov.length ? `ANCOVA adjusted for ${listJoin(cov.map(e => lowerFirst(plain(e.label))))}` : 't-test with pooled variance'];
    if (a.ssPower) { const pw = +a.ssPower / 100, r0 = res[0], need = S.nMargin({ sd: binary ? NaN : r0.sd, p: binary ? r0.p2 : NaN, margin: M, design, conf, power: pw, trueDiff: 0 });
      f.push(`Sample size for ${a.ssPower}% power (true difference 0${binary ? `, ${fmt(100 * r0.p2, 1)}% in both groups` : `, SD ${fmt(r0.sd, d)}`}): ${isFinite(need) ? need : '—'} per group; analysed ${r0.n1} and ${r0.n2}`);
      if (isFinite(need)) sent.push(`The study ${Math.min(r0.n1, r0.n2) >= need ? 'had' : 'did not have'} the ${need} patients per group needed for ${a.ssPower}% power.`); }
    if (a.ppCol && pops.length > 1) f.push(`Per-protocol: ${columnLabel(cfg, a.ppCol)} = ${a.ppVal}`);
    const sc = binary ? 100 : 1;
    return { kind: 'noninf', title: `${cap(DESIGN_NAME[design])} of ${tl} compared with ${rl} for ${what}`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '),
      figures: a.marginFig === false ? [] : [{ sig: true, caption: `${cap(DESIGN_NAME[design])} plot: difference in ${what} (${tl} − ${rl}) with its ${cpct}% CI and the margin`,
        spec: { type: 'margin', rows: res.map(r => ({ label: r.pop.name, est: r.est * sc, lo: r.lo * sc, hi: r.hi * sc })), margin: M * sc, design, better, xLabel: `${binary ? 'Risk difference (percentage points)' : 'Difference'}: ${tl} − ${rl}`, favNew: `Favours ${tl}`, favRef: `Favours ${rl}` } }],
      meta: { res } };
  }
  /* ---------- UpSet: how often each combination of several yes/no conditions occurs ---------- */
  function upsetSection(a, cfg, rows, alpha, d, used) {
    const cols = (a.predictors || []).slice(0, 8); if (cols.length < 2) return null;
    const isYes = x => { const t = toCat(x); return t !== null && (POSITIVE.test(t) || /^(present|positive)$/i.test(t)); };
    const rs = rows.filter(r => cols.every(c => toCat(r[c]) !== null)); if (rs.length < 5) return null;
    const cnt = new Map(); rs.forEach(r => { const k2 = cols.map(c => isYes(r[c]) ? 1 : 0).join(''); cnt.set(k2, (cnt.get(k2) || 0) + 1); });
    const combos = [...cnt.entries()].filter(([k2]) => k2.includes('1')).sort((x, y) => y[1] - x[1]).slice(0, a.topN ? +a.topN : 15).map(([k2, n]) => ({ mask: [...k2].map(Number), n }));
    const names = cols.map(c => plain(columnLabel(cfg, c))), none = cnt.get('0'.repeat(cols.length)) || 0; used.add('upset');
    return { kind: 'upset', title: `Combinations of ${listJoin(names.map(lowerFirst))} (n=${rs.length})`, head: ['Combination', 'Patients (%)'],
      rows: [...combos.map(cb => [{ t: [names.filter((_, i) => cb.mask[i]).join(' + ')], b: true }, { t: [`${cb.n} (${fmt(100 * cb.n / rs.length, 1)}%)`] }]), [{ t: ['None of them'], b: true }, { t: [`${none} (${fmt(100 * none / rs.length, 1)}%)`] }]],
      footnote: 'Each row counts the patients with exactly that combination (the others absent); the most frequent combinations are shown.',
      comment: combos.length ? `The most frequent combination was ${names.filter((_, i) => combos[0].mask[i]).map(lowerFirst).join(' with ')}${combos[0].mask.filter(Boolean).length === 1 ? ' alone' : ''} (${combos[0].n} patients, ${fmt(100 * combos[0].n / rs.length, 1)}%), and ${none} patients (${fmt(100 * none / rs.length, 1)}%) had none of them.` : 'No patient had any of the conditions.',
      figures: [{ sig: true, caption: `UpSet plot of ${listJoin(names.map(lowerFirst))}`, spec: { type: 'upset', sets: names, setSizes: cols.map(c => rs.filter(r => isYes(r[c])).length), combos } }], meta: {} };
  }
  /* ---------- alluvial: the categories of a repeated categorical outcome and the patients changing between them ---------- */
  function alluvialSection(a, cfg, rows, alpha, d, used) {
    const v = cfg.variables.find(x => x.id === a.rvar && x.kind === 'repeated' && x.type === 'categorical'); if (!v) return null;
    const cols = v.cols.filter(c => c.include !== false); if (cols.length < 2) return null;
    const lv = levelsOf(cfg, rows, cols[0].col).filter(l => cols.some(c => rows.some(r => toCat(r[c.col]) === l))), rs = rows.filter(r => cols.every(c => lv.includes(toCat(r[c.col])))); if (rs.length < 3) return null;
    const tl = cols.map(c => c.label || cfg.tpLabels[c.tp] || c.tp), counts = cols.map(c => lv.map(l => rs.filter(r => toCat(r[c.col]) === l).length));
    const flows = cols.slice(0, -1).map((c, t) => lv.map(l1 => lv.map(l2 => rs.filter(r => toCat(r[c.col]) === l1 && toCat(r[cols[t + 1].col]) === l2).length)));
    const stay = flows.map(f => f.reduce((s2, row, i) => s2 + row[i], 0)); used.add('alluvial');
    return { kind: 'alluvial', title: `${plain(v.label)} at each measurement and the changes between them (n=${rs.length})`, head: ['Category', ...tl],
      rows: lv.map((l, k2) => [{ t: [l], b: true }, ...counts.map(cs => ({ t: [`${cs[k2]} (${fmt(100 * cs[k2] / rs.length, 1)}%)`] }))]),
      footnote: `Patients with a value at every measurement; ${tl.slice(0, -1).map((t, i) => `${stay[i]} of ${rs.length} stayed in the same category from ${t} to ${tl[i + 1]}`).join('; ')}.`,
      comment: `From ${tl[0]} to ${tl[tl.length - 1]}, ${lv.map((l, k2) => `${lowerFirst(l)} went from ${fmt(100 * counts[0][k2] / rs.length, 1)}% to ${fmt(100 * counts[counts.length - 1][k2] / rs.length, 1)}%`).join(', ')}.`,
      figures: [{ sig: true, caption: `Alluvial plot of ${lowerFirst(plain(v.label))} over time`, spec: { type: 'alluvial', times: tl, levels: lv, counts, flows } }], meta: {} };
  }
  /* ---------- survey-weighted comparison of the study groups ---------- */
  function weightedSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, k = groups.length; if (!a.wcol || k < 2) return null;
    const vars = (a.predictors || []).filter(c => c !== a.wcol && !isGroupCol(cfg, c)); if (!vars.length) return null;
    const rs = rows.filter(r => toNum(r[a.wcol]) > 0 && groups.includes(groupOf(cfg, r))), W = r => toNum(r[a.wcol]), gi = r => groups.indexOf(groupOf(cfg, r)), dm = i => [1, ...Array.from({ length: k - 1 }, (_, q) => +(i === q + 1))];
    const head = ['', ...gl, 'P value'], trows = [], sent = [], idx = Array.from({ length: k - 1 }, (_, q) => q + 1);
    vars.forEach(c => { const lab = plain(columnLabel(cfg, c));
      if (columnKind(cfg, rows, c) === 'numeric') { const q = rs.filter(r => isFinite(toNum(r[c]))); if (q.length < k + 3) return;
        const cells = groups.map((_, i) => { const g2 = q.filter(r => gi(r) === i), sw = S.sum(g2.map(W)); if (!sw) return '—'; const m = S.sum(g2.map(r => W(r) * toNum(r[c]))) / sw, v = S.sum(g2.map(r => W(r) * (toNum(r[c]) - m) ** 2)) / sw; return `${fmt(m, d)} ± ${fmt(Math.sqrt(v), d)}`; });
        const m = S.wlsRobust(q.map(r => toNum(r[c])), q.map(r => dm(gi(r))), q.map(W)), w = m && m.wald(idx);
        trows.push([{ t: [lab], b: true }, ...cells.map(t => ({ t: [t] })), { t: [w ? fmtP(w.p, alpha) : '—'] }]); if (w && w.p <= alpha) sent.push(lab);
      } else { const lv = levelsOf(cfg, rows, c), q = rs.filter(r => lv.includes(toCat(r[c]))); if (lv.length < 2 || q.length < k + 3) return; let w = null;
        if (lv.length === 2) { const pos = lv.find(l => POSITIVE.test(l)) || lv[0], m = S.weightedLogistic(q.map(r => +(toCat(r[c]) === pos)), q.map(r => dm(gi(r))), q.map(W)); w = m && m.wald(idx); }
        lv.forEach((l, li) => trows.push([li ? { t: [`${lab}: ${l}`] } : { t: [`${lab}: ${l}`], b: true }, ...groups.map((_, i) => { const g2 = q.filter(r => gi(r) === i), sw = S.sum(g2.map(W)); return { t: [sw ? `${fmt(100 * S.sum(g2.filter(r => toCat(r[c]) === l).map(W)) / sw, 1)}%` : '—'] }; }),
          ...(li ? [] : [{ t: [w ? fmtP(w.p, alpha) : '—'], rs: lv.length }])]));
        if (w && w.p <= alpha) sent.push(lab); } });
    if (!trows.length) return null; used.add('weighted');
    return { kind: 'weighted', title: `Weighted comparison of the studied groups (weights: ${plain(columnLabel(cfg, a.wcol))})`, head, rows: trows,
      footnote: `Weighted mean ± weighted SD, or weighted %. P: weighted linear regression (numeric) or weighted logistic regression (yes/no) with robust standard errors; categories with more than two levels are described only. Weights from ${a.wcol}; n=${rs.length}.`,
      comment: sent.length ? `After weighting, ${listJoin(sent.map(lowerFirst))} differed significantly ${amongTxt(k)}.` : `After weighting, none of the studied variables differed significantly ${amongTxt(k)}.`, figures: [], meta: {} };
  }
  // Kendall's coefficient of concordance: agreement of several raters ranking or scoring the same patients
  function kendallWSection(a, cfg, rows, alpha, d, used) {
    const rc = a.predictors || []; if (rc.length < 2) return null;
    const M = rows.map(r => rc.map(c => toNum(r[c]))).filter(x => x.every(isFinite)); if (M.length < 3) return null;
    const m = S.kendallW(M); if (!isFinite(m.W)) return null; used.add('kendallW');
    const grade = m.W < 0.1 ? 'very weak' : m.W < 0.3 ? 'weak' : m.W < 0.5 ? 'moderate' : m.W < 0.7 ? 'strong' : 'very strong';
    return { kind: 'kendallW', title: `Concordance of ${m.m} raters (${listJoin(rc.map(c => plain(columnLabel(cfg, c))))})`, head: ['', 'Value'],
      rows: [[{ t: ['Patients / raters'], b: true }, { t: [`${m.n} / ${m.m}`] }], [{ t: ["Kendall's W"], b: true }, { t: [fmt(m.W, 3)] }], [{ t: ['χ² (df)'], b: true }, { t: [`${fmt(m.chi, 2)} (${m.df})`] }], [{ t: ['P value'], b: true }, { t: [fmtP(m.p, alpha)] }]],
      footnote: "Kendall's coefficient of concordance W (0 = no agreement, 1 = complete agreement), tie-corrected; χ² = m(n − 1)W.",
      comment: `The concordance between the ${m.m} raters was ${grade} (Kendall's W = ${fmt(m.W, 3)}, P value ${pTxt(m.p)}).`, figures: [], meta: { m } };
  }
  /* ---------- Step 8 analyses ---------- */
  const isPos = (v, pos) => v !== null && (pos ? v === pos : POSITIVE.test(v));
  const ci2 = (e, lo, hi, dd) => `${fmt(e, dd)} (${fmt(lo, dd)} to ${fmt(hi, dd)})`;
  const sigTxt = (p, alpha) => p <= alpha ? 'significantly' : 'not significantly';
  // survival data of the rows: time ≥ 0, event value known
  const evName = (cfg, a) => isPos(a.positive, null) ? lowerFirst(plain(columnLabel(cfg, a.event))) : lowerFirst(a.positive);
  const survRows = (a, rows) => rows.filter(r => isFinite(toNum(r[a.outcome])) && toNum(r[a.outcome]) >= 0 && toCat(r[a.event]) !== null);
  // Fine-Gray competing-risks regression: subdistribution hazard ratios
  function finegraySection(a, cfg, rows, alpha, d, used) {
    if (!a.competing || a.competing === a.positive) return null;
    const D = design(a, cfg, survRows(a, rows), () => true); if (!D.preds.length || D.rs.length < D.labels.length + 10) return null;
    const st = D.rs.map(r => toCat(r[a.event]) === a.positive ? 1 : toCat(r[a.event]) === a.competing ? 2 : 0);
    if (!st.includes(1)) return null;
    const m = S.fineGray(D.X, D.rs.map(r => toNum(r[a.outcome])), st); if (!m) return null; used.add('finegray');
    const ev = evName(cfg, a), sig = D.labels.map((l, i) => [l, m.terms[i]]).filter(([, t]) => t.p <= alpha);
    return { kind: 'finegray', title: `Fine-Gray competing-risks regression for ${ev} (${lowerFirst(a.competing)} as a competing event)`, head: ['', 'SHR (95% CI)', 'P value'],
      rows: D.labels.map((l, i) => [{ t: [l], b: true }, { t: [`${fmt(m.terms[i].hr, 2)} (${fmt(m.terms[i].lo, 2)}-${fmt(m.terms[i].hi, 2)})`] }, { t: [fmtP(m.terms[i].p, alpha)] }]),
      footnote: [sig.length ? `*: Significant as P value ≤ ${alpha}` : '', 'SHR: Subdistribution hazard ratio', 'CI: Confidence interval (model-based standard errors)', `n=${m.n}, ${st.filter(v => v === 1).length} events of interest, ${st.filter(v => v === 2).length} competing events`, ...D.refs].filter(Boolean).join(', ') + '.',
      comment: sig.length ? `Accounting for ${lowerFirst(a.competing)} as a competing event, ${listJoin(sig.map(([l, t]) => `${lowerFirst(plain(l))} (SHR = ${fmt(t.hr, 2)}, 95% CI ${fmt(t.lo, 2)}-${fmt(t.hi, 2)}, P value ${pTxt(t.p)})`))} ${sig.length > 1 ? 'were' : 'was'} significantly associated with the cumulative incidence of ${ev}.`
        : `None of the studied variables was significantly associated with the cumulative incidence of ${ev} when ${lowerFirst(a.competing)} was treated as a competing event.`,
      figures: [forestFigure(D.labels.map((l, i) => ({ label: l, m: { ...m.terms[i] } })), 'cox', ev, alpha, d)].filter(Boolean).map(f => ({ ...f, caption: `Forest plot of the subdistribution hazard ratios for ${ev}`, spec: { ...f.spec, xLabel: 'SHR (95% CI), log scale', valHead: 'SHR (95% CI)' } })), meta: { m } };
  }
  // restricted mean survival time up to τ in each group, their difference and ratio; optional landmark analysis
  function rmstSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, k = gl.length, rs = survRows(a, rows), timeLabel = columnLabel(cfg, a.outcome), unit = unitOf(timeLabel), u = unit ? ' ' + unit : '';
    const T = groups.map(g => rs.filter(r => groupOf(cfg, r) === g)); if (T.some(x => x.length < 3)) return null;
    const tm = T.map(x => x.map(r => toNum(r[a.outcome]))), ev = T.map(x => x.map(r => toCat(r[a.event]) === a.positive));
    const tau = parseFloat(a.tau) > 0 ? parseFloat(a.tau) : Math.min(...tm.map(t => Math.max(...t))); if (!(tau > 0)) return null;
    const R = tm.map((t, g) => S.rmst(t, ev[g], tau)); used.add('rmst');
    const head = ['', 'n', 'Events', `RMST up to ${fmt(tau, d)}${u} (95% CI)`];
    const out = [{ kind: 'rmst', title: `Restricted mean survival time up to ${fmt(tau, d)}${u}${k > 1 ? ' in the studied groups' : ''}`, head,
      rows: R.map((r, g) => [{ t: [k > 1 ? gl[g] : 'All patients'], b: true }, { t: [String(r.n)] }, { t: [String(ev[g].filter(Boolean).length)] }, { t: [ci2(r.rmst, r.lo, r.hi, d)] }]), footnote: '', comment: '', figures: [], meta: { R, tau } }];
    const s = out[0], sent = [`Up to ${fmt(tau, d)}${u}, the restricted mean survival time was ${listJoin(R.map((r, g) => `${fmt(r.rmst, d)}${u} in ${k > 1 ? gl[g] : 'the studied patients'}`))}.`], f = ['RMST: Restricted mean survival time (area under the Kaplan-Meier curve up to τ)', `Event: ${columnLabel(cfg, a.event)} = ${a.positive}`];
    if (k === 2) { const c = S.rmstCompare(R[0], R[1]);
      s.rows.push([{ t: [`Difference (${gl[1]} − ${gl[0]})`], b: true }, { t: [`${ci2(c.diff, c.lo, c.hi, d)}${u}`], span: 3 }], [{ t: ['Ratio'], b: true }, { t: [ci2(c.ratio, c.rlo, c.rhi, 2)], span: 3 }], [{ t: ['P value'], b: true }, { t: [fmtP(c.p, alpha)], span: 3 }]);
      sent.push(`${cap(gl[1])} patients lived on average ${fmt(Math.abs(c.diff), d)}${u} ${c.diff >= 0 ? 'longer' : 'shorter'} event-free over this period (difference ${fmt(c.diff, d)}${u}, 95% CI ${fmt(c.lo, d)} to ${fmt(c.hi, d)}${u}, P value ${pTxt(c.p)}), ${sigTxt(c.p, alpha)} different between the groups.`);
      if (c.p <= alpha) f.unshift(`*: Significant as P value ≤ ${alpha}`); s.meta.c = c; }
    s.footnote = f.join(', ') + '.'; s.comment = sent.join(' ');
    // landmark: patients still event-free at the landmark time, followed from it
    const L = parseFloat(a.landmark);
    if (L > 0 && k >= 2) { const lt = tm.map((t, g) => t.map((x, i) => [x - L, ev[g][i]]).filter(([x]) => x > 0)); if (lt.every(x => x.length >= 3)) {
      const lr = S.logRank(lt.map(x => x.map(q => q[0])), lt.map(x => x.map(q => q[1]))), km = lt.map(x => S.kaplanMeier(x.map(q => q[0]), x.map(q => q[1])));
      out.push({ kind: 'landmark', title: `Landmark analysis from ${fmt(L, d)}${u}: patients still event-free at the landmark`, head: ['', 'At risk at the landmark', 'Events after it', 'Log-rank P'],
        rows: lt.map((x, g) => [{ t: [gl[g]], b: true }, { t: [String(x.length)] }, { t: [String(x.filter(q => q[1]).length)] }, ...(g ? [] : [{ t: [fmtP(lr.p, alpha)], rs: k }])]),
        footnote: `Follow-up restarts at the landmark time (${fmt(L, d)}${u}); patients with the event or censored before it are left out, log-rank χ²(${lr.df}) = ${fmt(lr.chi, 2)}.`,
        comment: `Among the patients still event-free at ${fmt(L, d)}${u}, the later course was ${sigTxt(lr.p, alpha)} different ${amongTxt(k)} (log-rank P value ${pTxt(lr.p)}).`,
        figures: [{ sig: lr.p <= alpha, caption: `Kaplan-Meier curves from the landmark at ${fmt(L, d)}${u}`, spec: { type: 'km', xLabel: `Time since the landmark${u ? ` (${unit})` : ''}`, series: km.map((m, g) => ({ name: gl[g], steps: m.steps, censored: m.censored })), note: `Log-rank P ${pTxt(lr.p)}` } }], meta: { lr } }); } }
    return out;
  }
  // proportional hazards: Grambsch-Therneau tests of the scaled Schoenfeld residuals, Harrell's C, log(−log) curves
  function phcheckSection(a, cfg, rows, alpha, d, used, G) {
    const D = design(a, cfg, survRows(a, rows), () => true); if (!D.preds.length || D.rs.length < D.labels.length + 10) return null;
    const t = D.rs.map(r => toNum(r[a.outcome])), e = D.rs.map(r => toCat(r[a.event]) === a.positive), m = S.coxFit(D.X, t, e); if (!m) return null;
    const ph = S.phTest(D.X, t, e, m.beta, m.cov, a.transform || 'km'); if (!ph) return null; used.add('phcheck');
    const C = S.cIndex(t, e, D.X.map(x => x.reduce((s2, v, j) => s2 + v * m.beta[j], 0))), bad = D.labels.filter((_, i) => ph[i].p <= alpha);
    const { gl, groups } = G, figs = [];
    if (gl.length >= 2) { const ser = groups.map((g, gi) => { const I = D.rs.map((r, i) => groupOf(cfg, r) === g ? i : -1).filter(i => i >= 0), km = S.kaplanMeier(I.map(i => t[i]), I.map(i => e[i]));
        const pts = km.steps.filter(q => q.t > 0 && q.s > 0 && q.s < 1); return { name: gl[gi], x: pts.map(q => Math.log(q.t)), y: pts.map(q => Math.log(-Math.log(q.s))), step: true }; }).filter(s2 => s2.x.length > 1);
      if (ser.length >= 2) figs.push({ sig: true, caption: 'Log(−log) survival curves of the studied groups (parallel curves support proportional hazards)', spec: { type: 'xy', xLabel: `log(${plain(columnLabel(cfg, a.outcome))})`, yLabel: 'log(−log survival)', series: ser } }); }
    return { kind: 'phcheck', title: 'Check of the proportional hazards assumption (Cox regression)', head: ['', 'HR (95% CI)', 'P value', 'Schoenfeld χ²', 'PH test P'],
      rows: D.labels.map((l, i) => [{ t: [l], b: true }, { t: [`${fmt(m.terms[i].hr, 2)} (${fmt(m.terms[i].lo, 2)}-${fmt(m.terms[i].hi, 2)})`] }, { t: [fmtP(m.terms[i].p, alpha)] }, { t: [fmt(ph[i].chi, 2)] }, { t: [fmtP(ph[i].p, alpha)] }]),
      footnote: ["HR: Hazard ratio (Breslow ties)", `PH test: Grambsch-Therneau test of the scaled Schoenfeld residuals against ${a.transform === 'rank' ? 'the rank of time' : '1 − Kaplan-Meier'} (df = 1); P ≤ ${alpha} suggests a hazard ratio that changes over time`, `Harrell's C-index = ${fmt(C, 3)}`, ...D.refs].join(', ') + '.',
      comment: `${bad.length ? `The proportional hazards assumption was questionable for ${listJoin(bad.map(l => lowerFirst(plain(l))))} (Schoenfeld residual test P ${bad.length === 1 ? 'value ' + pTxt(ph[D.labels.indexOf(bad[0])].p) : '≤ ' + alpha}); a time-varying effect or stratification may be needed.` : 'The proportional hazards assumption held for every variable (all Schoenfeld residual tests P > ' + alpha + ').'} The model's discrimination was ${C >= 0.8 ? 'excellent' : C >= 0.7 ? 'good' : C >= 0.6 ? 'fair' : 'poor'} (Harrell's C-index = ${fmt(C, 3)}).`,
      figures: figs, meta: { m, ph, C } };
  }
  // the treatment effect in subgroups: forest plot, test of interaction (heterogeneity between subgroups) and I²
  function subgroupsSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G; if (gl.length !== 2) return null;
    const bin = columnKind(cfg, rows, a.outcome) !== 'numeric', pos = a.positive, lab = plain(columnLabel(cfg, a.outcome));
    const eff = R => { const A = R.filter(r => groupOf(cfg, r) === groups[1]), B = R.filter(r => groupOf(cfg, r) === groups[0]);
      if (bin) { const ok = r => toCat(r[a.outcome]) !== null, a1 = A.filter(ok), b1 = B.filter(ok), x1 = a1.filter(r => isPos(toCat(r[a.outcome]), pos)).length, x0 = b1.filter(r => isPos(toCat(r[a.outcome]), pos)).length;
        if (a1.length < 2 || b1.length < 2) return null; const aa = x1 + 0.5, bb = a1.length - x1 + 0.5, cc = x0 + 0.5, dd = b1.length - x0 + 0.5, l = Math.log(aa * dd / (bb * cc)), se = Math.sqrt(1 / aa + 1 / bb + 1 / cc + 1 / dd);
        return { est: l, se, n: a1.length + b1.length, show: [Math.exp(l), Math.exp(l - S.ZC() * se), Math.exp(l + S.ZC() * se)], desc: `${x1}/${a1.length} vs ${x0}/${b1.length}` }; }
      const x = A.map(r => toNum(r[a.outcome])).filter(isFinite), y = B.map(r => toNum(r[a.outcome])).filter(isFinite); if (x.length < 2 || y.length < 2) return null;
      const df = S.mean(x) - S.mean(y), se = Math.sqrt(S.variance(x) / x.length + S.variance(y) / y.length); return { est: df, se, n: x.length + y.length, show: [df, df - S.ZC() * se, df + S.ZC() * se], desc: `${fmt(S.mean(x), d)} vs ${fmt(S.mean(y), d)}` }; };
    const all = eff(rows); if (!all) return null;
    const blocks = (a.predictors || []).filter(c => c !== a.outcome && !isGroupCol(cfg, c)).map(c => ({ c, lv: levelsOf(cfg, rows, c).map(l => ({ l, e: eff(rows.filter(r => toCat(r[c]) === l)) })).filter(x => x.e) })).filter(b => b.lv.length >= 2);
    if (!blocks.length) return null; used.add('subgroups');
    const dd = bin ? 2 : d, name = bin ? 'OR' : 'MD', trows = [[{ t: ['All patients'], b: true }, { t: [all.desc] }, { t: [ci2(...all.show, dd)] }, { t: [''] }, { t: [''] }]], frows = [{ label: 'All patients', est: all.show[0], lo: all.show[1], hi: all.show[2], text: ci2(...all.show, dd) }];
    const het = [];
    blocks.forEach(b => { const h = S.metaHet(b.lv.map(x => x.e.est), b.lv.map(x => x.e.se)); het.push([b.c, h]);
      b.lv.forEach((x, i) => { trows.push([{ t: [`${columnLabel(cfg, b.c)}: ${x.l}`], b: false }, { t: [x.e.desc] }, { t: [ci2(...x.e.show, dd)] }, ...(i ? [] : [{ t: [fmtP(h.p, alpha)], rs: b.lv.length }, { t: [`${fmt(100 * h.I2, 0)}%`], rs: b.lv.length }])]);
        frows.push({ label: `${plain(columnLabel(cfg, b.c))}: ${x.l}`, est: x.e.show[0], lo: x.e.show[1], hi: x.e.show[2], text: ci2(...x.e.show, dd) }); }); });
    const sigH = het.filter(([, h]) => h.p <= alpha);
    return { kind: 'subgroups', title: `${cap(lowerFirst(lab))} in ${gl[1]} vs ${gl[0]}: subgroup analysis`, head: ['', bin ? `Events (${gl[1]} vs ${gl[0]})` : `Mean (${gl[1]} vs ${gl[0]})`, `${name} (95% CI)`, 'Interaction P', 'I²'], rows: trows,
      footnote: [`${name}: ${bin ? `Odds ratio of ${lowerFirst(lab)} (${pos || 'yes'}), with 0.5 added to every cell` : 'Mean difference'} (${gl[1]} − ${gl[0]})`, 'Interaction P: Cochran Q test of heterogeneity between the subgroup estimates', 'I²: Share of the variation between subgroups beyond chance'].join(', ') + '.',
      comment: `${sigH.length ? `The effect differed significantly across ${listJoin(sigH.map(([c]) => lowerFirst(plain(columnLabel(cfg, c)))))} (interaction P value ${pTxt(sigH[0][1].p)}, I² = ${fmt(100 * sigH[0][1].I2, 0)}%).` : `The effect was consistent across the studied subgroups (all interaction P values > ${alpha}).`} Subgroup results should be read as exploratory.`,
      figures: [{ sig: true, caption: `Forest plot of ${lowerFirst(lab)} in the subgroups`, spec: { type: 'forest', log: bin, ref: bin ? 1 : 0, alpha, xLabel: `${name} (95% CI)${bin ? ', log scale' : ''}`, valHead: `${name} (95% CI)`, rows: frows } }], meta: { het } };
  }
  // Krippendorff's alpha (any level, missing ratings allowed) and Gwet's AC1
  function kalphaSection(a, cfg, rows, alpha, d, used) {
    const rc = a.predictors || []; if (rc.length < 2) return null;
    const lvl = a.level || 'nominal', numeric = lvl === 'interval' || lvl === 'ratio';
    const codes = new Map(); rc.forEach(c => { if (!numeric) levelsOf(cfg, rows, c).forEach(l => { if (!codes.has(l)) codes.set(l, codes.size + 1); }); });
    const val = (r, c) => { if (numeric) { const v = toNum(r[c]); return isFinite(v) ? v : NaN; } const v = toCat(r[c]); return v === null ? NaN : codes.has(v) ? codes.get(v) : (isFinite(toNum(v)) ? toNum(v) : NaN); };
    const M = rows.map(r => rc.map(c => val(r, c))).filter(u => u.filter(isFinite).length >= 2); if (M.length < 3) return null;
    const ka = S.krippAlpha(M, lvl); if (!ka) return null; used.add('kalpha');
    const ci = S.bootUnits(M, s => (S.krippAlpha(s, lvl) || {}).alpha), ac = numeric ? null : S.gwetAC1(M), aci = ac ? S.bootUnits(M, s => (S.gwetAC1(s) || {}).ac1) : null;
    const agree = S.mean(M.map(u => { const x = u.filter(isFinite); let s2 = 0, n2 = 0; for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) { n2++; s2 += +(x[i] === x[j]); } return s2 / n2; }));
    const grade = v => v >= 0.8 ? 'acceptable' : v >= 0.667 ? 'tentatively acceptable' : 'low';
    return { kind: 'kalpha', title: `Agreement of ${rc.length} raters (${listJoin(rc.map(c => plain(columnLabel(cfg, c))))})`, head: ['', 'Value (95% CI)'],
      rows: [[{ t: ['Units / raters'], b: true }, { t: [`${M.length} / ${rc.length}`] }], [{ t: [`Krippendorff's α (${lvl})`], b: true }, { t: [ci2(ka.alpha, ci.lo, ci.hi, 3)] }], ...(ac ? [[{ t: ["Gwet's AC1"], b: true }, { t: [ci2(ac.ac1, aci.lo, aci.hi, 3)] }], [{ t: ['Observed agreement'], b: true }, { t: [`${fmt(100 * agree, 1)}%`] }]] : [])],
      footnote: `Krippendorff's α with ${lvl} distances (≥ 0.80 acceptable, 0.667 to 0.80 tentative); Gwet's AC1 for categories (stable when one category is very common); 95% CI: bootstrap of the units (1,000 resamples); units with at least two ratings are used.`,
      comment: `The reliability of the ratings was ${grade(ka.alpha)} (Krippendorff's α = ${fmt(ka.alpha, 3)}, 95% CI ${fmt(ci.lo, 3)} to ${fmt(ci.hi, 3)})${ac ? `, with Gwet's AC1 = ${fmt(ac.ac1, 3)}` : ''}.`, figures: [], meta: { ka, ac } };
  }
  // calibration and discrimination of a logistic model (or of a column of predicted risks): Brier score, calibration intercept and slope, plot with LOWESS
  function calibSection(a, cfg, rows, alpha, d, used) {
    let prob, y, what = eventName(cfg, a);
    if (a.probCol) { const rs = rows.filter(r => toCat(r[a.outcome]) !== null && isFinite(toNum(r[a.probCol]))); prob = rs.map(r => { const v = toNum(r[a.probCol]); return v > 1 ? v / 100 : v; }); y = rs.map(r => +(toCat(r[a.outcome]) === a.positive)); }
    else { const D = design(a, cfg, rows, r => toCat(r[a.outcome]) !== null); if (!D.preds.length) return null; y = D.rs.map(r => +(toCat(r[a.outcome]) === a.positive)); const m = S.logisticRegression(D.X, y); if (!m) return null; prob = m.fitted; }
    if (y.length < 20 || !y.some(Boolean) || y.every(Boolean)) return null;
    const c = S.calibration(prob, y), hl = S.hosmerLemeshow(y, prob), lo = S.lowess(prob, y, 2 / 3, 0); used.add('calib');
    const g = 10, idx = prob.map((_, i) => i).sort((p, q) => prob[p] - prob[q]), dec = Array.from({ length: g }, (_, q) => idx.slice(Math.round(q * y.length / g), Math.round((q + 1) * y.length / g))).filter(x => x.length);
    const px = dec.map(I => S.mean(I.map(i => prob[i]))), py = dec.map(I => S.mean(I.map(i => y[i])));
    const slopeOk = c.slopeLo <= 1 && c.slopeHi >= 1, citlOk = c.citlLo <= 0 && c.citlHi >= 0;
    return { kind: 'calib', title: `Calibration and discrimination of the predicted risk of ${what}`, head: ['', 'Value (95% CI)', 'Ideal'],
      rows: [[{ t: ['C-statistic (AUC)'], b: true }, { t: [fmt(c.auc, 3)] }, { t: ['1'] }], [{ t: ['Brier score (scaled)'], b: true }, { t: [`${fmt(c.brier, 3)} (${fmt(100 * c.scaledBrier, 1)}%)`] }, { t: ['0 (100%)'] }],
        [{ t: ['Calibration-in-the-large'], b: true }, { t: [ci2(c.citl, c.citlLo, c.citlHi, 3)] }, { t: ['0'] }], [{ t: ['Calibration slope'], b: true }, { t: [ci2(c.slope, c.slopeLo, c.slopeHi, 3)] }, { t: ['1'] }],
        [{ t: ['Expected / observed events'], b: true }, { t: [fmt(c.eo, 3)] }, { t: ['1'] }], [{ t: ['Hosmer-Lemeshow test'], b: true }, { t: [hl ? `χ²(${hl.df}) = ${fmt(hl.chi, 2)}, P ${pTxt(hl.p)}` : '—'] }, { t: ['P > 0.05'] }]],
      footnote: `${a.probCol ? `Predicted risks from ${columnLabel(cfg, a.probCol)}` : 'Predicted risks from the logistic model of the ticked predictors (apparent performance, in the same patients)'}, n=${c.n}, ${y.filter(Boolean).length} events; scaled Brier = 1 − Brier / (p̄(1 − p̄)); calibration-in-the-large: intercept with the logit of the risk as offset; slope: logistic regression on the logit of the risk.`,
      comment: `The discrimination was ${c.auc >= 0.8 ? 'excellent' : c.auc >= 0.7 ? 'good' : c.auc >= 0.6 ? 'fair' : 'poor'} (C-statistic = ${fmt(c.auc, 3)}), the Brier score was ${fmt(c.brier, 3)} and ${citlOk && slopeOk ? 'the calibration was good' : `the risks were ${!citlOk ? (c.citl > 0 ? 'systematically under-estimated' : 'systematically over-estimated') : ''}${!citlOk && !slopeOk ? ' and ' : ''}${!slopeOk ? (c.slope < 1 ? 'too extreme' : 'too moderate') : ''}`} (calibration intercept ${fmt(c.citl, 3)}, slope ${fmt(c.slope, 3)}).`,
      figures: [{ sig: true, caption: `Calibration plot of the predicted risk of ${what}`, spec: { type: 'xy', diag: true, xmin: 0, xmax: 1, ymin: 0, ymax: 1, xLabel: 'Predicted risk', yLabel: 'Observed proportion', series: [{ name: 'Deciles of risk', x: px, y: py, points: true, size: 10 }, { name: 'LOWESS smoother', x: lo.x, y: lo.y.map(v => Math.min(1, Math.max(0, v))) }] } }], meta: { c } };
  }
  // multilevel (random-intercept) model: patients within clusters such as centres or wards
  function multilevelSection(a, cfg, rows, alpha, d, used) {
    if (!a.idcol) return null; const bin = columnKind(cfg, rows, a.outcome) !== 'numeric';
    const D = design(a, cfg, rows.filter(r => toCat(r[a.idcol]) !== null), r => bin ? toCat(r[a.outcome]) !== null : isFinite(toNum(r[a.outcome]))); if (D.rs.length < 10) return null;
    const cl = D.rs.map(r => toCat(r[a.idcol])), nCl = new Set(cl).size; if (nCl < 3) return null;
    const X = D.rs.map((r, i) => [1, ...D.X[i]]), lab = plain(columnLabel(cfg, a.outcome)), clLab = lowerFirst(plain(columnLabel(cfg, a.idcol)));
    let terms, icc, varTxt, name;
    if (bin) { const y = D.rs.map(r => +(toCat(r[a.outcome]) === a.positive)), m = S.glmmLogit(y, X, cl); if (!m) return null; name = 'OR';
      terms = m.beta.map((B, j) => ({ e: Math.exp(B), lo: Math.exp(B - S.ZC() * m.se[j]), hi: Math.exp(B + S.ZC() * m.se[j]), p: zP2(B / m.se[j]) })); const s2 = m.sigma ** 2; icc = s2 / (s2 + Math.PI ** 2 / 3); varTxt = `random-intercept variance ${fmt(s2, 3)}`; }
    else { const y = D.rs.map(r => toNum(r[a.outcome])), m = S.lmmRandomIntercept(y, X, cl); if (!m) return null; name = 'B';
      terms = m.beta.map((B, j) => ({ e: B, lo: B - S.ZC() * m.se[j], hi: B + S.ZC() * m.se[j], p: zP2(B / m.se[j]) })); icc = m.icc; varTxt = `between-${clLab} variance ${fmt(m.s2u, 3)}, residual variance ${fmt(m.s2e, 3)}`; }
    used.add('multilevel'); const dd = bin ? 2 : d, sig = D.labels.map((l, i) => [l, terms[i + 1]]).filter(([, t]) => t.p <= alpha), mSize = D.rs.length / nCl, deff = 1 + (mSize - 1) * icc;
    return { kind: 'multilevel', title: `Multilevel ${bin ? 'logistic' : 'linear'} regression of ${lowerFirst(lab)} (patients within ${clLab})`, head: ['', `${name} (95% CI)`, 'P value'],
      rows: [...D.labels.map((l, i) => [{ t: [l], b: true }, { t: [ci2(terms[i + 1].e, terms[i + 1].lo, terms[i + 1].hi, dd)] }, { t: [fmtP(terms[i + 1].p, alpha)] }]), [{ t: [`ICC (${clLab})`], b: true }, { t: [fmt(icc, 3)] }, { t: [''] }]],
      footnote: [sig.length ? `*: Significant as P value ≤ ${alpha}` : '', `${name}: ${bin ? 'Odds ratio' : 'Regression coefficient'}`, `Random intercept for each ${clLab} (${nCl} clusters, ${D.rs.length} patients; ${varTxt})`, `ICC: Intraclass correlation${bin ? ' on the latent scale' : ''}`, `design effect ${fmt(deff, 2)}`, ...D.refs].filter(Boolean).join(', ') + '.',
      comment: `Allowing for clustering of patients within ${clLab} (ICC = ${fmt(icc, 3)}), ${sig.length ? `${listJoin(sig.map(([l, t]) => `${lowerFirst(plain(l))} (${name} = ${fmt(t.e, dd)}, 95% CI ${fmt(t.lo, dd)} to ${fmt(t.hi, dd)}, P value ${pTxt(t.p)})`))} ${sig.length > 1 ? 'were' : 'was'} significantly associated with ${lowerFirst(lab)}.` : `none of the studied variables was significantly associated with ${lowerFirst(lab)}.`}`, figures: [], meta: { icc } };
  }
  const zP2 = z => 2 * (1 - jStat.normal.cdf(Math.abs(z), 0, 1));
  // interrupted time series: segmented regression with Newey-West standard errors
  function itsSection(a, cfg, rows, alpha, d, used) {
    const tc = a.second, cut = parseFloat(a.cut); if (!tc || !isFinite(cut)) return null;
    const bin = columnKind(cfg, rows, a.outcome) !== 'numeric', by = new Map();
    rows.forEach(r => { const t = toNum(r[tc]), v = bin ? (toCat(r[a.outcome]) === null ? NaN : 100 * +(toCat(r[a.outcome]) === a.positive)) : toNum(r[a.outcome]); if (isFinite(t) && isFinite(v)) { if (!by.has(t)) by.set(t, []); by.get(t).push(v); } });
    const ts = [...by.keys()].sort((p, q) => p - q), y = ts.map(t => S.mean(by.get(t))), pre = ts.filter(t => t < cut).length; if (pre < 3 || ts.length - pre < 3) return null;
    const lag = a.lag !== undefined && a.lag !== '' ? Math.max(0, parseInt(a.lag)) : Math.floor(4 * (ts.length / 100) ** (2 / 9));
    const X = ts.map(t => [1, t, +(t >= cut), t >= cut ? t - cut : 0]), m = S.neweyWest(y, X, lag); if (!m) return null; used.add('its');
    const tl = plain(columnLabel(cfg, tc)), lab = plain(columnLabel(cfg, a.outcome)) + (bin ? ` (% ${a.positive})` : ''), [b0, b1, b2, b3] = m.terms;
    const post = { B: b1.B + b3.B, se: Math.sqrt(m.cov[1][1] + m.cov[3][3] + 2 * m.cov[1][3]) }; const tq = jStat.studentt.inv(S.QU(), m.df); post.lo = post.B - tq * post.se; post.hi = post.B + tq * post.se; post.p = 2 * (1 - jStat.studentt.cdf(Math.abs(post.B / post.se), m.df));
    const R = (l, t) => [{ t: [l], b: true }, { t: [ci2(t.B, t.lo, t.hi, d)] }, { t: [fmtP(t.p, alpha)] }];
    const fitPre = ts.filter(t => t < cut), fitPost = ts.filter(t => t >= cut), f = t => X[ts.indexOf(t)].reduce((s2, v, j) => s2 + v * m.beta[j], 0);
    return { kind: 'its', title: `Interrupted time series of ${lowerFirst(lab)} (intervention at ${tl} = ${fmt(cut, d)})`, head: ['', 'Estimate (95% CI)', 'P value'],
      rows: [R('Level at the start', b0), R(`Trend before (per unit of ${lowerFirst(tl)})`, b1), R('Level change at the intervention', b2), R('Change in trend', b3), R('Trend after', post)],
      footnote: `Segmented regression of ${ts.length} time points (${pre} before, ${ts.length - pre} after)${by.size && rows.length > ts.length ? ', values averaged per time point' : ''}; Newey-West standard errors (lag ${lag}); Durbin-Watson = ${fmt(m.dw, 2)}.`,
      comment: `At the intervention, ${lowerFirst(lab)} ${b2.B >= 0 ? 'rose' : 'fell'} by ${fmt(Math.abs(b2.B), d)} (95% CI ${fmt(b2.lo, d)} to ${fmt(b2.hi, d)}, P value ${pTxt(b2.p)}), and the trend changed by ${fmt(b3.B, d)} per unit of time (P value ${pTxt(b3.p)}); ${b2.p <= alpha || b3.p <= alpha ? 'the intervention was followed by a significant change' : 'neither change was significant'}.`,
      figures: [{ sig: b2.p <= alpha || b3.p <= alpha, caption: `Interrupted time series of ${lowerFirst(lab)}`, spec: { type: 'xy', vline: cut, xLabel: tl, yLabel: lab, series: [{ name: 'Observed', x: ts, y, points: true, size: 8 }, { name: 'Fitted', x: [...fitPre, NaN, ...fitPost], y: [...fitPre.map(f), NaN, ...fitPost.map(f)] }, { name: 'Without the intervention', x: fitPost, y: fitPost.map(t => b0.B + b1.B * t), dash: true }] } }], meta: { m } };
  }
  // CUSUM learning curve: the cumulative sum of (value − mean) over consecutive cases; its peak (the turning point) ends the learning phase.
  // With an acceptable and an unacceptable failure rate, a Bernoulli CUSUM (Bolsin & Colson) with decision limits is added (α = β = 0.10).
  // expected outcome of each case for risk adjustment: from a predicted-risk column, or a model of the ticked risk factors fitted on all the cases
  function expectedOutcome(a, cfg, rows, bin, val, skip) {
    let ex = null, riskTxt = '';
    if (a.riskCol) { const raw = rows.map(r => toNum(r[a.riskCol])), pct = bin && raw.some(v => v > 1);
      ex = raw.map(v => !isFinite(v) ? NaN : bin ? Math.min(0.999, Math.max(0.001, pct ? v / 100 : v)) : v); riskTxt = `expected ${bin ? 'risk' : 'value'} of each case from the column “${plain(columnLabel(cfg, a.riskCol))}”`; }
    else if ((a.predictors || []).length) {
      const P = a.predictors.filter(c => ![a.outcome, ...skip].includes(c)).map(c => encode(cfg, rows, c)).filter(e => e.terms.length);
      const rs = rows.map((r, i) => [r, i]).filter(([r]) => isFinite(val(r)) && P.every(e => e.ok(r))), X = rs.map(([r]) => P.flatMap(e => e.terms.map(t => t.get(r)))), y = rs.map(([r]) => val(r));
      const m = P.length && rs.length >= X[0].length + 10 && (!bin || (y.some(v => v) && y.some(v => !v))) ? (bin ? S.logisticRegression(X, y) : S.linearRegression(X, y)) : null;
      if (m) { const B = m.terms.map(t => t.B); ex = rows.map(() => NaN); rs.forEach(([, i], k) => { const eta = B[0] + X[k].reduce((t, v, j) => t + v * B[j + 1], 0); ex[i] = bin ? Math.min(0.999, Math.max(0.001, 1 / (1 + Math.exp(-eta)))) : eta; });
        riskTxt = `expected ${bin ? 'risk' : 'value'} from a ${bin ? 'logistic' : 'linear'} regression of all the cases on ${listJoin(P.map(e => lowerFirst(plain(e.label))))}${bin ? ` (Nagelkerke R² = ${fmt(m.nagelkerke, 2)})` : ` (R² = ${fmt(m.r2, 2)})`}, fitted on the same cases, so part of the learning effect may be absorbed by the risk factors`; }
    }
    return { ex, riskTxt };
  }
  function cusumSection(a, cfg, rows, alpha, d, used) {
    if (!a.outcome) return null;
    const bin = columnKind(cfg, rows, a.outcome) !== 'numeric', pos = a.positive;
    if (bin && !pos) return null;
    // numeric options: extreme values capped at a percentile (winsorised), and the log scale for a skewed outcome such as length of stay
    const lg = !bin && !!a.log, wp = !bin && +a.wins > 50 && +a.wins < 100 ? +a.wins : 0; let capLo = -Infinity, capHi = Infinity, nCap = 0;
    if (wp) { const xs = rows.map(r => toNum(r[a.outcome])).filter(isFinite).sort((x, y) => x - y), q = pc => xs[Math.min(xs.length - 1, Math.max(0, Math.round(pc / 100 * (xs.length - 1))))];
      if (xs.length) { capLo = q(100 - wp); capHi = q(wp); nCap = xs.filter(x => x < capLo || x > capHi).length; } }
    const val = r => { if (bin) return toCat(r[a.outcome]) === null ? NaN : +(toCat(r[a.outcome]).toLowerCase() === String(pos).toLowerCase());
      let x = toNum(r[a.outcome]); if (!isFinite(x)) return NaN; x = Math.min(capHi, Math.max(capLo, x)); return lg ? (x > 0 ? Math.log(x) : NaN) : x; };
    if (lg) d = Math.max(d, 1);
    const ord = v => { if (v instanceof Date) return +v; const n = toNum(v); if (isFinite(n)) return n; const t = Date.parse(String(v ?? '')); return isFinite(t) ? t : NaN; };
    const lab = plain(columnLabel(cfg, a.outcome)), byLab = a.by ? plain(columnLabel(cfg, a.by)) : '';
    let { ex, riskTxt } = expectedOutcome(a, cfg, rows, bin, val, [a.by, a.second]);
    if (lg && ex && a.riskCol) ex = ex.map(v => v > 0 ? Math.log(v) : NaN);
    // VLAD: on by default for a yes/no outcome; for a number (e.g. length of stay) when asked, as cumulative expected − observed (e.g. bed-days saved)
    const vladOn = !!ex && (bin ? a.vlad !== false : a.vlad === true);
    // options: minimum cases per operator, a fixed case that ends the learning phase, a moving-average chart, Steiner restart after a signal, which charts to draw
    const minN = Math.max(3, parseInt(a.minN, 10) || 10), cutIn = parseInt(a.cut, 10), maW = parseInt(a.ma, 10) >= 2 ? parseInt(a.ma, 10) : 0, reset = !!a.reset && bin && !!ex;
    // ongoing monitoring: no turning point or phases, just observed against expected and every signal
    const monitor = a.mode === 'monitor';
    const curveOn = a.curveFig !== false, bernOn = a.bernFig !== false, steinOn = a.steinFig !== false;
    const RA = bin && ex ? (+a.orA > 1 ? +a.orA : 2) : NaN, hR = bin && ex ? (+a.hR > 0 ? +a.hR : 4.5) : NaN, W = (R0, q, y) => y * Math.log(R0) - Math.log(1 - q + R0 * q);
    const sets = new Map(); rows.forEach((r, i) => { const v = val(r); if (!isFinite(v) || (ex && !isFinite(ex[i]))) return; const k = a.by ? toCat(r[a.by]) : 'All cases'; if (k === null) return;
      if (!sets.has(k)) sets.set(k, []); sets.get(k).push({ v, e: ex ? ex[i] : NaN, o: a.second ? ord(r[a.second]) : i, i }); });
    // tabular (Page) CUSUM of standardised values: z = (x − reference) / σ, upper C⁺ = max(0, C⁺ + z − k), lower C⁻ = max(0, C⁻ − z − k), a signal when either reaches h
    const tabOn = !bin && !!a.tab, kN = +a.kN > 0 ? +a.kN : 0.5, hN = +a.hN > 0 ? +a.hN : 5, fir = tabOn && !!a.fir, tg = toNum(a.target);
    const mu0 = !bin && !ex ? (isFinite(tg) ? (lg ? (tg > 0 ? Math.log(tg) : NaN) : tg) : S.mean([...sets.values()].flat().map(c => c.v))) : 0;
    const lamN = parseFloat(a.ewma), ewNum = !bin && lamN > 0 && lamN < 1, Lw = +a.ewL > 0 ? +a.ewL : 3, ewnAll = [];
    const sigN = tabOn || ewNum ? (() => { let ss = 0, df = 0; sets.forEach(L => { const r = L.map(c => c.v - (ex ? c.e : 0)), m = S.mean(r); ss += r.reduce((t, x) => t + (x - m) ** 2, 0); df += r.length - 1; }); return Math.sqrt(ss / Math.max(1, df)); })() : NaN;
    const s2V = vladOn && lg ? (() => { let ss = 0, df = 0; sets.forEach(L => { const r = L.map(c => c.v - c.e), m = S.mean(r); ss += r.reduce((t, x) => t + (x - m) ** 2, 0); df += r.length - 1; }); return ss / Math.max(1, df); })() : 0;
    const tabAll = [], isDate = a.second && [...sets.values()].flat().some(c => isFinite(c.o) && c.o > 1e11), dOf = (L, j) => a.dates && isDate && isFinite(L[j - 1].o) ? new Date(L[j - 1].o).toISOString().slice(0, 10) : '';
    const caseTxt = (L, j) => { const dt = dOf(L, j); return dt ? `${j} (${dt})` : String(j); };
    const p0 = parseFloat(a.p0) / 100, p1in = parseFloat(a.p1) / 100, bern = bin && p0 > 0 && p0 < 1, p1 = bern ? (p1in > p0 && p1in < 1 ? p1in : Math.min(0.99, 2 * p0)) : NaN;
    const bA = parseFloat(a.bA) > 0 && parseFloat(a.bA) < 0.5 ? parseFloat(a.bA) : 0.1, bB = parseFloat(a.bB) > 0 && parseFloat(a.bB) < 0.5 ? parseFloat(a.bB) : 0.1;
    const P = bern ? Math.log(p1 / p0) + Math.log((1 - p0) / (1 - p1)) : NaN, sB = bern ? Math.log((1 - p0) / (1 - p1)) / P : NaN;
    // decision limits from the error rates (Wald): upper ln((1 − β)/α), lower ln((1 − α)/β); α = β = 0.10 gives ±ln 9
    const hU = bern ? Math.log((1 - bB) / bA) / P : NaN, hL = bern ? Math.log((1 - bA) / bB) / P : NaN, h = hU;
    const sum = v => bin ? npc(v.reduce((x, y) => x + y, 0), 100 * S.mean(v), v.length) : lg ? fmt(Math.exp(S.mean(v)), d) : msd(S.mean(v), S.sd(v), d);
    const unitW = /stay|los\b|day/i.test(lab + ' ' + a.outcome) ? 'bed-days' : `${lowerFirst(lab)} units`;
    const hiW = ex ? 'than expected' : isFinite(tg) ? 'than the target' : 'than the overall mean';
    const head = ['', 'Cases', ...(monitor ? [ex ? `Observed${bin ? ', n (%)' : ''} [expected]` : `Observed${bin ? ', n (%)' : ''}`, ...(ex && bin ? ['Observed / expected'] : []), ...(ex && lg ? ['Observed / expected (geometric)'] : [])]
      : ['Turning point (case)', ex ? 'Learning phase (expected)' : 'Learning phase', ex ? 'Mastery phase (expected)' : 'Mastery phase', ex ? 'Risk-adjusted P value' : 'P value']), ...(bern ? ['Acceptable rate reached (case)', 'Unacceptable rate signalled (case)'] : []),
      ...(bin && ex ? ['Worse than expected signalled (case)', 'Better than expected signalled (case)'] : []), ...(vladOn ? [bin ? `VLAD at the last case (“${pos}” avoided)` : `VLAD at the last case (${unitW} saved)`] : []), ...(tabOn ? [`Higher ${hiW} signalled (case)`, `Lower ${hiW} signalled (case)`] : []), ...(ewNum || (bin && ex && parseFloat(a.ewma) > 0 && parseFloat(a.ewma) < 1) ? ['EWMA above / below the limits from (case)'] : [])];
    const eTxt = e => ex && e.length ? ` [${bin ? `${fmt(100 * S.mean(e), 1)}%` : fmt(lg ? Math.exp(S.mean(e)) : S.mean(e), d)}]` : '';
    const trows = [], series = [], vladS = [], sent = [], tests = new Set(); let vl = null, pi = 0, raSeries = null; const raAll = [], bAll = [], maAll = [], vladSig = new Map(), ewAll = [];
    [...sets.entries()].sort((x, y) => (x[0] === 'All cases') - (y[0] === 'All cases') || String(x[0]).localeCompare(String(y[0]), undefined, { numeric: true })).forEach(([name, L]) => {
      if (L.length < minN) return;
      L.sort((x, y) => (isFinite(x.o) ? x.o : Infinity) - (isFinite(y.o) ? y.o : Infinity) || x.i - y.i);
      const v = L.map(c => c.v), e = L.map(c => c.e), n = v.length, m = S.mean(v); let c = 0; const cs = v.map((x, j) => (c += x - (ex ? e[j] : m)));
      let k = 0; cs.forEach((x, j) => { if (ex ? x > cs[k] : Math.abs(x) > Math.abs(cs[k])) k = j; }); // observed − expected does not return to zero: its highest point ends the excess
      // a risk-adjusted curve that never climbs above expected (its top is at the first cases) shows no learning phase
      const noLearn = !monitor && ex && !(cutIn >= 1 && cutIn < n) && (cs[k] <= 0 || k < 2);
      const tp = cutIn >= 1 && cutIn < n ? cutIn : noLearn ? 0 : k + 1, A = v.slice(0, tp), B = v.slice(tp), eA = e.slice(0, tp), eB = e.slice(tp);
      let p = NaN;
      if (monitor) { /* no phases to compare */ } else if (A.length >= 3 && B.length >= 3 && ex) {
        // compared after allowing for each case's expected outcome
        if (bin) { const Xp = v.map((_, j) => [+(j >= tp), Math.log(e[j] / (1 - e[j]))]), lm = S.logisticRegression(Xp, v);
          // no event in one phase separates the model: Firth's penalised likelihood still gives a P value
          if (lm && !lm.unstable) { p = lm.terms[1].p; tests.add('logistic regression of the outcome on the phase and the logit of the expected risk'); }
          else { const fm = S.firthLogistic(Xp, v); if (fm) { p = fm.terms[1].p; tests.add("Firth's logistic regression of the outcome on the phase and the logit of the expected risk"); } } }
        else { const rA = A.map((x, j) => x - eA[j]), rB = B.map((x, j) => x - eB[j]), norm = [rA, rB].every(g => (S.shapiroWilk(g) || { p: 1 }).p > 0.05); p = norm ? S.tTest(rA, rB, false).p : S.mannWhitney(rA, rB).p; tests.add(`${norm ? "Welch's t-test" : 'Mann–Whitney U test'} of observed − expected`); }
      } else if (A.length >= 3 && B.length >= 3) {
        if (bin) { const t = [[A.filter(x => x).length, A.filter(x => !x).length], [B.filter(x => x).length, B.filter(x => !x).length]], cq = S.chiSquare(t); p = cq.minE < 5 ? S.fisher2x2(t).p : cq.p; tests.add(cq.minE < 5 ? "Fisher's exact test" : 'Chi-square test'); }
        else { const norm = [A, B].every(g => g.length < 3 || (S.shapiroWilk(g) || { p: 1 }).p > 0.05); p = norm ? S.tTest(A, B, false).p : S.mannWhitney(A, B).p; tests.add(norm ? "Welch's t-test" : 'Mann–Whitney U test'); }
      }
      // VLAD: the running total of expected − observed (above zero: fewer events than expected)
      // a number on the log scale goes back to its own units: observed value, and expected mean exp(e + σ²/2) (the log-scale expected is a median)
      const oD = x => lg ? Math.exp(x) : x, eD = q => bin ? q : lg ? Math.exp(q + s2V / 2) : q;
      let vs = 0; const vlad = vladOn ? v.map((x, j) => (vs += eD(e[j]) - (bin ? x : oD(x)))) : [], vg = vladOn ? vlad[vlad.length - 1] : NaN;
      if (vladOn) vladS.push({ name: sets.size > 1 ? plain(String(name)) : 'VLAD', x: vlad.map((_, j) => j + 1), y: vlad, pi: vladS.length });
      let acc = null, unacc = null, worse = null, better2 = null;
      const up = [], lo = [];
      let nW = 0, nB = 0; const sigW = [], sigB = [];
      if (bin && ex) { let u = 0, l = 0; v.forEach((x, j) => { u = Math.max(0, u + W(RA, e[j], x)); l = Math.min(0, l - W(1 / RA, e[j], x)); up.push(u); lo.push(l);
        if (u >= hR) { if (worse === null) worse = j + 1; if (!sigW.length || reset) { nW++; sigW.push(j + 1); } if (reset) u = 0; }
        if (l <= -hR) { if (better2 === null) better2 = j + 1; if (!sigB.length || reset) { nB++; sigB.push(j + 1); } if (reset) l = 0; } }); }
      const bl = []; if (bern) { let b = 0; v.forEach((x, j) => { b += x ? 1 - sB : -sB; bl.push(b); if (acc === null && b <= -hL) acc = j + 1; if (unacc === null && b >= hU) unacc = j + 1; }); bAll.push({ name: plain(String(name)), bl, acc, unacc }); }
      // risk-adjusted EWMA: exponentially weighted observed and expected rates, limits expected ± 3 SD (the recent cases weigh most)
      const lam = parseFloat(a.ewma), ewOn = bin && ex && lam > 0 && lam < 1; let ewSig = null, ewN = 0, ewLo = null, ewLN = 0;
      if (ewOn) { const p0e = S.mean(e); let zo = p0e, ze = p0e, vv = 0; const ob = [], exv = [], up = [], lw = [];
        v.forEach((x, j) => { zo = lam * x + (1 - lam) * zo; ze = lam * e[j] + (1 - lam) * ze; vv = lam * lam * e[j] * (1 - e[j]) + (1 - lam) ** 2 * vv; const sd = Math.sqrt(vv);
          ob.push(100 * zo); exv.push(100 * ze); up.push(100 * (ze + 3 * sd)); lw.push(100 * Math.max(0, ze - 3 * sd)); if (j >= 1 / lam && zo > ze + 3 * sd) { ewN++; if (ewSig === null) ewSig = j + 1; } if (j >= 1 / lam && zo < ze - 3 * sd) { ewLN++; if (ewLo === null) ewLo = j + 1; } });
        ewAll.push({ name: plain(String(name)), ob, exv, up, lw, ewSig, ewN, ewLo }); }
      const tu = [], tl = [], tsU = [], tsL = [];
      if (tabOn) { const h0 = fir ? hN / 2 : 0; let cu = h0, cl = h0;
        v.forEach((x, j) => { const z = (x - (ex ? e[j] : mu0)) / sigN; cu = Math.max(0, cu + z - kN); cl = Math.max(0, cl - z - kN); tu.push(cu); tl.push(-cl);
          if (cu >= hN) { tsU.push(j + 1); cu = h0; } if (cl >= hN) { tsL.push(j + 1); cl = h0; } });
        tabAll.push({ name: plain(String(name)), tu, tl, tsU, tsL }); }
      const tabCell = l => !l.length ? 'None' : (l.length > 6 ? [...l.slice(0, 5).map(j => caseTxt(L, j)), `… (${l.length} signals)`] : l.map(j => caseTxt(L, j))).join(', ');
      // EWMA of a number: Z = λ·(x − reference) + (1 − λ)·Z on the residuals, exact limits ± L·σ·√(λ/(2 − λ)·(1 − (1 − λ)^2t)), signals both ways
      let enU = null, enL = null, enNU = 0, enNL = 0; const disp = z => lg ? Math.exp(z + (ex ? 0 : mu0)) : z + (ex ? 0 : mu0);
      if (ewNum) { let z = 0; const zs = [], lim = [];
        v.forEach((x, j) => { z = lamN * (x - (ex ? e[j] : mu0)) + (1 - lamN) * z; const w = Lw * sigN * Math.sqrt(lamN / (2 - lamN) * (1 - Math.pow(1 - lamN, 2 * (j + 1)))); zs.push(z); lim.push(w);
          if (z > w) { enNU++; if (enU === null) enU = j + 1; } if (z < -w) { enNL++; if (enL === null) enL = j + 1; } });
        ewnAll.push({ name: plain(String(name)), y: zs.map(disp), up: lim.map(disp), lw: lim.map(w => disp(-w)), enU, enL }); }
      if (maW) { const y = v.map((_, j) => j + 1 < maW ? NaN : (bin ? 100 : 1) * S.mean(v.slice(j + 1 - maW, j + 1))); maAll.push({ name: plain(String(name)), v, y }); }
      const sigCell = (first, list) => first === null ? 'None' : monitor && reset ? list.map(j => caseTxt(L, j)).join(', ') : caseTxt(L, first) + (reset && list.length > 1 ? ` (${list.length} signals)` : '');
      const oe = ex ? v.reduce((t, x) => t + x, 0) / e.reduce((t, q) => t + q, 0) : NaN;
      trows.push([{ t: [name], b: true }, { t: [String(n)] }, ...(monitor ? [{ t: [sum(v) + eTxt(e)] }, ...(ex && bin ? [{ t: [fmt(oe, 2)] }] : []), ...(ex && lg ? [{ t: [fmt(Math.exp(S.mean(v) - S.mean(e)), 2)] }] : [])]
        : [{ t: [noLearn ? 'None' : String(tp)] }, { t: [A.length ? sum(A) + eTxt(eA) : '—'] }, { t: [B.length ? sum(B) + eTxt(eB) : '—'] }, { t: [isFinite(p) ? fmtP(p, alpha) : '—'] }]),
        ...(bern ? [{ t: [acc === null ? 'Not reached' : String(acc)] }, { t: [unacc === null ? 'None' : String(unacc)] }] : []),
        ...(bin && ex ? [{ t: [sigCell(worse, sigW)] }, { t: [sigCell(better2, sigB)] }] : []),
        ...(vladOn ? [{ t: [Math.abs(vg) < (bin ? 0.05 : 0.5) ? '0' : `${vg > 0 ? '+' : '−'}${fmt(Math.abs(vg), bin ? 1 : 0)}`] }] : []), ...(tabOn ? [{ t: [tabCell(tsU)], b: tsU.length > 0 }, { t: [tabCell(tsL)] }] : []), ...(ewOn ? [{ t: [ewSig === null && ewLo === null ? 'None' : [ewSig !== null ? `Above: ${caseTxt(L, ewSig)}` : '', ewLo !== null ? `Below: ${caseTxt(L, ewLo)}` : ''].filter(Boolean).join('; ')], b: ewSig !== null }] : []), ...(ewNum ? [{ t: [enU === null && enL === null ? 'None' : [enU !== null ? `${lg ? 'Longer' : 'Higher'}: ${caseTxt(L, enU)}` : '', enL !== null ? `${lg ? 'Shorter' : 'Lower'}: ${caseTxt(L, enL)}` : ''].filter(Boolean).join('; ')], b: enU !== null }] : [])]);
      if (bin && ex && sets.size === 1) raSeries = { up, lo, sigW, sigB };
      if (bin && ex) raAll.push({ name: plain(String(name)), up, lo, worse, better2, sigW, sigB });
      if (vladOn) vladSig.set(vladS[vladS.length - 1], bin ? worse !== null || better2 !== null : tsU.length + tsL.length > 0);
      series.push({ name: sets.size > 1 ? plain(String(name)) : 'CUSUM', x: cs.map((_, j) => j + 1), y: cs, pi: pi++ });
      if (sets.size === 1 && !monitor) vl = tp;
      const better = B.length && (S.mean(B) < S.mean(A)) ? (bin ? 'a lower rate of' : 'lower') : (bin ? 'a higher rate of' : 'higher');
      sent.push(`${sets.size > 1 ? `For ${String(name).toLowerCase().startsWith(byLab.toLowerCase()) ? name : `${byLab.toLowerCase()} ${name}`}, the` : 'The'} ${ex ? 'risk-adjusted (observed − expected) ' : ''}${monitor ? 'monitoring CUSUM' : 'CUSUM curve'} of ${lowerFirst(lab)}${bin ? ` (“${pos}”)` : ''} ${monitor ? `covered ${n} cases, with ${bin ? `${v.filter(x => x).length} “${pos}” observed (${fmt(100 * S.mean(v), 1)}%)` : `a${lg ? ' geometric' : ''} mean of ${fmt(lg ? Math.exp(S.mean(v)) : S.mean(v), d)}`}${ex ? ` against ${bin ? `${fmt(e.reduce((t, q) => t + q, 0), 1)} expected (observed / expected ${fmt(oe, 2)})` : lg ? `${fmt(Math.exp(S.mean(e)), d)} expected (ratio ${fmt(Math.exp(S.mean(v) - S.mean(e)), 2)})` : `${fmt(S.mean(e), d)} expected`}` : ''}` : noLearn ? `stayed at or below the expected from the start, so no learning phase was seen (${n} cases, ${bin ? `${fmt(100 * S.mean(v), 1)}% observed vs ${fmt(100 * S.mean(e), 1)}% expected` : `${fmt(S.mean(v), d)} observed vs ${fmt(S.mean(e), d)} expected`})` : cutIn >= 1 && cutIn < n ? `was split at case ${tp} of ${n}, the chosen end of the learning phase` : `peaked at case ${tp} of ${n}, marking the end of the learning phase`}${noLearn || monitor ? '.' : '; '}${noLearn || monitor ? '' : B.length ? `the ${B.length} later cases had ${better} ${bin ? `“${pos}” (${fmt(100 * S.mean(B), 1)}% vs ${fmt(100 * S.mean(A), 1)}%${ex ? `; expected ${fmt(100 * S.mean(eB), 1)}% vs ${fmt(100 * S.mean(eA), 1)}%` : ''})` : `values (${fmt(S.mean(B), d)} vs ${fmt(S.mean(A), d)}${ex ? `; expected ${fmt(S.mean(eB), d)} vs ${fmt(S.mean(eA), d)}` : ''})`}${isFinite(p) ? `, a difference that was ${p <= alpha ? '' : 'not '}statistically significant${ex ? ' after allowing for case risk' : ''} (P value ${pTxt(p)})` : ''}.` : 'no later cases remained.'}`
        + (vladOn && !bin ? ` By the last case, the VLAD showed ${fmt(Math.abs(vg), 0)} ${unitW} ${vg >= 0 ? 'saved against' : 'used beyond'} the expected (observed ${fmt(v.reduce((t, x) => t + oD(x), 0), 0)}, expected ${fmt(e.reduce((t, q) => t + eD(q), 0), 0)})${vlad.indexOf(Math.min(...vlad)) > 0 && Math.min(...vlad) < 0 ? `, its lowest point at case ${caseTxt(L, vlad.indexOf(Math.min(...vlad)) + 1)}` : ''}.` : '')
        + (vladOn && bin ? ` By the last case, the VLAD showed ${Math.abs(vg) < 0.05 ? `as many “${pos}” as expected` : `${fmt(Math.abs(vg), 1)} ${vg > 0 ? 'fewer' : 'more'} “${pos}” than expected`} (${v.filter(x => x).length} observed, ${fmt(e.reduce((t, q) => t + q, 0), 1)} expected)${vlad.indexOf(Math.min(...vlad)) > 0 ? `, its lowest point at case ${vlad.indexOf(Math.min(...vlad)) + 1}` : ''}.` : '')
        + (tabOn ? ` The tabular CUSUM (k = ${fmt(kN, 2)} SD, h = ${fmt(hN, 2)}) ${tsU.length ? `signalled ${lg ? 'longer' : 'higher'} values ${hiW} at case ${caseTxt(L, tsU[0])}${tsU.length > 1 ? ` (${tsU.length} signals in all)` : ''}` : `gave no signal of ${lg ? 'longer' : 'higher'} values`}${tsL.length ? ` and ${lg ? 'shorter' : 'lower'} values at case ${caseTxt(L, tsL[0])}${tsL.length > 1 ? ` (${tsL.length} signals)` : ''}` : ''}.` : '')
        + (ewNum ? ` The ${ex ? 'risk-adjusted ' : ''}EWMA (λ = ${fmt(lamN, 3)}, ${fmt(Lw, 1)} SD limits) ${enU === null && enL === null ? 'stayed within its limits' : [enU !== null ? `rose above its upper limit from case ${caseTxt(L, enU)} (${enNU} case${enNU > 1 ? 's' : ''} above it)` : '', enL !== null ? `fell below its lower limit from case ${caseTxt(L, enL)} (${enNL} case${enNL > 1 ? 's' : ''} below it)` : ''].filter(Boolean).join(' and ')}${lg ? `, ending at an ${ex ? 'observed / expected ratio' : 'geometric mean'} of ${fmt(ewnAll[ewnAll.length - 1].y.slice(-1)[0], 2)}` : ''}.` : '')
        + (ewOn ? ` The risk-adjusted EWMA (λ = ${fmt(lam, 3)}) ${ewSig === null && ewLo === null ? 'stayed within its limits' : [ewSig !== null ? `rose above its upper limit from case ${caseTxt(L, ewSig)} (${ewN} case${ewN > 1 ? 's' : ''} above it in all)` : '', ewLo !== null ? `fell below its lower limit from case ${caseTxt(L, ewLo)} (${ewLN} case${ewLN > 1 ? 's' : ''} below it)` : ''].filter(Boolean).join(' and ')}.` : '')
        + (bin && ex ? ` The risk-adjusted CUSUM (Steiner) ${worse !== null ? `signalled worse-than-expected results at case ${caseTxt(L, worse)}${reset && nW > 1 ? ` (${nW} signals in all, restarting after each: cases ${listJoin(sigW.map(String))})` : ''}` : 'never signalled worse-than-expected results'}${better2 !== null ? ` and better-than-expected results from case ${better2}` : ''}.` : '')
        + (bern ? ` The Bernoulli CUSUM ${acc !== null ? `reached the acceptable rate of ${fmt(100 * p0, 1)}% at case ${acc}` : `did not reach the acceptable rate of ${fmt(100 * p0, 1)}%`}${unacc !== null ? ` and signalled the unacceptable rate of ${fmt(100 * p1, 1)}% at case ${unacc}` : ''}.` : ''));
    });
    if (!trows.length) return null; used.add(ex ? (monitor ? 'racusum_monitor' : 'racusum') : 'cusum'); if (vladS.length) used.add('vlad'); if (ewAll.length || ewnAll.length) used.add('ewma'); if (tabAll.length) used.add('tabcusum');
    const RAt = ex ? 'Risk-adjusted CUSUM' : 'CUSUM', figs = [!curveOn ? null : { sig: true, caption: `${RAt} ${monitor ? 'monitoring chart' : 'learning curve'} of ${lowerFirst(lab)}${bin ? ` (“${pos}”)` : ''}${sets.size > 1 ? ` by ${byLab.toLowerCase()}` : ''}`,
      spec: { type: 'xy', hline: 0, ...(vl ? { vline: vl } : {}), xLabel: 'Case number', yLabel: lg ? (ex ? `Cumulative log(observed / expected ${lowerFirst(lab)})` : `CUSUM of log ${lowerFirst(lab)}`) : ex ? `Observed − expected ${bin ? `“${pos}”` : lowerFirst(lab)}` : bin ? `CUSUM of “${pos}”` : `CUSUM of ${lowerFirst(lab)}`, legend: sets.size > 1, series } }];
    if (tabAll.length) { const one = tabAll.length === 1, N = Math.max(...tabAll.map(r => r.tu.length)), many = tabAll.length > 6, sg = r => r.tsU.length + r.tsL.length > 0;
      const cols = ['#2E4A7D', '#C0392B', '#E67E22', '#1E8449', '#8E44AD', '#16A085', '#B7950B', '#D35400']; let ci = 0, gn = false; const ser = [];
      [...tabAll.filter(r => many && !sg(r)), ...tabAll.filter(r => !many || sg(r))].forEach(r => { const xs = r.tu.map((_, j) => j + 1), grey = many && !sg(r), col = one ? null : grey ? '#C3C8D1' : cols[ci++ % 8];
        const nm = one ? null : grey ? (gn ? '' : (gn = true, `No signal (${tabAll.filter(q => !sg(q)).length} ${byLab.toLowerCase()}s)`)) : r.name;
        ser.push({ name: one ? `Upper C⁺ (${lg ? 'longer' : 'higher'})` : nm, x: xs, y: r.tu, color: one ? '#C0392B' : col, width: 3 }, { name: one ? `Lower C⁻ (${lg ? 'shorter' : 'lower'}, drawn below zero)` : '', x: xs, y: r.tl, color: one ? '#1E8449' : col, width: 3, ...(one ? {} : { alpha: 0.6 }) });
        if (r.tsU.length) ser.push({ x: r.tsU, y: r.tsU.map(j => r.tu[j - 1]), points: true, line: false, size: 8, color: one ? '#C0392B' : col });
        if (r.tsL.length) ser.push({ x: r.tsL, y: r.tsL.map(j => r.tl[j - 1]), points: true, line: false, size: 8, color: one ? '#1E8449' : col }); });
      ser.push({ name: `Decision interval ±h (${fmt(hN, 2)})`, x: [1, N], y: [hN, hN], color: '#555', dash: true, width: 2 }, { x: [1, N], y: [-hN, -hN], color: '#555', dash: true, width: 2 });
      figs.push({ sig: true, caption: `Tabular CUSUM of ${lg ? 'log ' : ''}${lowerFirst(lab)}${one ? '' : ` by ${byLab.toLowerCase()}`}: upper C⁺ above zero (${lg ? 'longer' : 'higher'} ${hiW}), lower C⁻ below zero; a dot marks each signal, after which the sum restarts`,
        spec: { type: 'xy', hline: 0, xLabel: one ? 'Case number' : `Case number (of each ${byLab.toLowerCase()})`, yLabel: 'Standardised CUSUM (SD units)', legend: true, series: ser } }); }
    // one Steiner chart for all the surgeons: each keeps one colour, worse than expected above zero and better below, a dot at the first signal
    if (raAll.length > 1 && steinOn) { const N = Math.max(...raAll.map(r => r.up.length)), ser = [];
      // more than six surgeons: only those who signal keep a colour, the others are drawn in grey behind them
      const many = raAll.length > 6, sig = r => r.worse !== null || r.better2 !== null; let ci = 0, greyNamed = false;
      [...raAll.filter(r => many && !sig(r)), ...raAll.filter(r => !many || sig(r))].forEach(r => { const xs = r.up.map((_, j) => j + 1), grey = many && !sig(r), k = grey ? 0 : ci++;
        const look = grey ? { color: '#C3C8D1', width: 3 } : many ? { color: ['#2E4A7D', '#C0392B', '#E67E22', '#1E8449', '#8E44AD', '#16A085', '#B7950B', '#D35400'][k % 8], width: 4 } : { pi: k, width: 4 }, name = grey ? (greyNamed ? '' : `Other ${byLab.toLowerCase()}s (no signal)`) : r.name; if (grey) greyNamed = true;
        ser.push({ name, x: xs, y: r.up, ...look }, { x: xs, y: r.lo, ...look });
        r.sigW.forEach(c => ser.push({ x: [c], y: [r.up[c - 1]], points: true, size: 10, ...look }));
        r.sigB.forEach(c => ser.push({ x: [c], y: [r.lo[c - 1]], points: true, size: 10, ...look })); });
      ser.push({ name: `Decision limits (±${fmt(hR, 2)})`, x: [1, N], y: [hR, hR], dash: true, color: '#555' }, { x: [1, N], y: [-hR, -hR], dash: true, color: '#555' });
      figs.push({ sig: true, caption: `Risk-adjusted CUSUM (Steiner) of ${lowerFirst(lab)} (“${pos}”) by ${byLab.toLowerCase()}: above zero, worse than expected (odds ratio ${fmt(RA, 2)}); below zero, better than expected (odds ratio ${fmt(1 / RA, 2)}); a dot marks ${reset ? 'each signal, after which the sum restarts at zero' : 'the first signal'}`,
        spec: { type: 'xy', hline: 0, ymin: -1.3 * hR, ymax: 1.3 * hR, xLabel: `Case number (of each ${byLab.toLowerCase()})`, yLabel: 'Log-likelihood ratio CUSUM', legend: true, series: ser } }); }
    const vW = bin ? `${lowerFirst(lab)} (“${pos}”)` : lowerFirst(lab), vRise = bin ? 'fewer than expected' : unitW === 'bed-days' ? 'shorter stays than expected' : 'lower than expected';
    if (vladS.length === 1) figs.push({ sig: true, caption: `Variable life-adjusted display (VLAD) of ${vW}: cumulative expected − observed (rising = ${vRise})`,
      spec: { type: 'xy', hline: 0, xLabel: 'Case number', yLabel: bin ? `${lab} (“${pos}”) avoided (expected − observed)` : `${unitW[0].toUpperCase() + unitW.slice(1)} saved (expected − observed)`, legend: false, series: vladS } });
    // VLAD of every surgeon: each line labelled at its end with a dot at its lowest point; with more than six, only the surgeons the Steiner chart flagged
    // (or, if none, the lowest and highest at the end) keep a colour
    if (vladS.length > 1) { const many = vladS.length > 6, last = r => r.y[r.y.length - 1];
      let hl = new Set(vladS.filter(r => vladSig.get(r))); if (many && !hl.size) { const srt = [...vladS].sort((x, y) => last(x) - last(y)); hl = new Set([srt[0], srt[srt.length - 1]]); }
      const ser = []; let ci = 0, greyNamed = false;
      [...vladS.filter(r => many && !hl.has(r)), ...vladS.filter(r => !many || hl.has(r))].forEach(r => { const grey = many && !hl.has(r), look = grey ? { color: '#C3C8D1', width: 3 } : (many ? { color: ['#2E4A7D', '#C0392B', '#E67E22', '#1E8449', '#8E44AD', '#16A085', '#B7950B', '#D35400'][ci++ % 8], width: 4 } : { pi: ci++, width: 4 });
        const name = grey ? (greyNamed ? '' : `Other ${byLab.toLowerCase()}s`) : r.name; if (grey) greyNamed = true; const j = r.y.indexOf(Math.min(...r.y));
        ser.push({ name, x: r.x, y: r.y, ...look, ...(grey ? {} : { label: r.name.replace(new RegExp('^' + byLab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '') }) });
        if (!grey) ser.push({ x: [j + 1], y: [r.y[j]], points: true, size: 9, ...look }); });
      figs.push({ sig: true, caption: `Variable life-adjusted display (VLAD) of ${vW} by ${byLab.toLowerCase()}: cumulative expected − observed (rising = ${vRise}); a dot marks each ${byLab.toLowerCase()}'s lowest point`,
        spec: { type: 'xy', hline: 0, xLabel: `Case number (of each ${byLab.toLowerCase()})`, yLabel: bin ? `${lab} (“${pos}”) avoided (expected − observed)` : `${unitW[0].toUpperCase() + unitW.slice(1)} saved (expected − observed)`, legend: true, series: ser } }); }
    if (raSeries && steinOn) { const N = raSeries.up.length, xs = raSeries.up.map((_, j) => j + 1);
      figs.push({ sig: true, caption: `Risk-adjusted CUSUM (Steiner) of ${lowerFirst(lab)} (“${pos}”): worse than expected (odds ratio ${fmt(RA, 2)}) above zero, better than expected (odds ratio ${fmt(1 / RA, 2)}) below`,
        spec: { type: 'xy', hline: 0, ymin: -1.3 * hR, ymax: 1.3 * hR, xLabel: 'Case number', yLabel: 'Log-likelihood ratio CUSUM', series: [{ name: 'Worse than expected', x: xs, y: raSeries.up, color: '#C0392B' }, { name: 'Better than expected', x: xs, y: raSeries.lo, color: '#1E8449' },
          { name: `Decision limit (±${fmt(hR, 2)})`, x: [1, N], y: [hR, hR], dash: true, color: '#555' }, { x: [1, N], y: [-hR, -hR], dash: true, color: '#555' },
          ...(reset ? [...raSeries.sigW.map(c => ({ x: [c], y: [raSeries.up[c - 1]], points: true, size: 10, color: '#C0392B' })), ...raSeries.sigB.map(c => ({ x: [c], y: [raSeries.lo[c - 1]], points: true, size: 10, color: '#1E8449' }))] : [])] } }); }
    // Bernoulli CUSUM of every surgeon on one chart: a dot where the acceptable rate is reached (below) or the unacceptable rate signalled (above)
    if (bern && bernOn && bAll.length > 1) { const N = Math.max(...bAll.map(r => r.bl.length)), many = bAll.length > 6, ser = []; let ci = 0, greyNamed = false;
      [...bAll.filter(r => many && r.unacc === null), ...bAll.filter(r => !many || r.unacc !== null)].forEach(r => { const grey = many && r.unacc === null, look = grey ? { color: '#C3C8D1', width: 3 } : { pi: ci++, width: 4 };
        const name = grey ? (greyNamed ? '' : `Other ${byLab.toLowerCase()}s (no unacceptable signal)`) : r.name; if (grey) greyNamed = true;
        ser.push({ name, x: r.bl.map((_, j) => j + 1), y: r.bl, ...look });
        [r.acc, r.unacc].forEach(c => { if (c !== null) ser.push({ x: [c], y: [r.bl[c - 1]], points: true, size: 10, ...look }); }); });
      const lo = Math.min(-1.5 * hL, ...bAll.flatMap(r => r.bl)), hi = Math.max(1.3 * hU, ...bAll.flatMap(r => r.bl));
      ser.push({ name: `Unacceptable limit (+${fmt(hU, 2)})`, x: [1, N], y: [hU, hU], dash: true, color: '#C0392B' }, { name: `Acceptable limit (−${fmt(hL, 2)})`, x: [1, N], y: [-hL, -hL], dash: true, color: '#1E8449' });
      figs.push({ sig: true, caption: `Bernoulli CUSUM of ${lowerFirst(lab)} (“${pos}”) by ${byLab.toLowerCase()} (acceptable ${fmt(100 * p0, 1)}%, unacceptable ${fmt(100 * p1, 1)}%); a dot marks where each reached the acceptable rate or signalled the unacceptable rate`,
        spec: { type: 'xy', hline: 0, ymin: lo, ymax: hi, xLabel: `Case number (of each ${byLab.toLowerCase()})`, yLabel: 'Bernoulli CUSUM', legend: true, series: ser } }); }
    if (bern && bernOn) { const N = Math.max(...series.map(x => x.x.length)); let b = 0; const big = [...sets.values()].length === 1 ? [...sets.values()][0].map(c => c.v) : null;
      if (big) figs.push({ sig: true, caption: `Bernoulli CUSUM of ${lowerFirst(lab)} (“${pos}”) with decision limits (acceptable ${fmt(100 * p0, 1)}%, unacceptable ${fmt(100 * p1, 1)}%)`,
        spec: { type: 'xy', hline: 0, ymin: -1.5 * hL, xLabel: 'Case number', yLabel: 'Bernoulli CUSUM', series: [{ name: 'CUSUM', x: big.map((_, j) => j + 1), y: big.map(x => (b += x ? 1 - sB : -sB)) },
          { name: `Unacceptable limit (+${fmt(hU, 2)})`, x: [1, N], y: [hU, hU], dash: true, color: '#C0392B' }, { name: `Acceptable limit (−${fmt(hL, 2)})`, x: [1, N], y: [-hL, -hL], dash: true, color: '#1E8449' }] } }); }
    if (ewAll.length === 1) { const r = ewAll[0], xs = r.ob.map((_, j) => j + 1);
      figs.push({ sig: true, caption: `Risk-adjusted EWMA of ${lowerFirst(lab)} (“${pos}”) (λ = ${fmt(parseFloat(a.ewma), 3)}): observed against expected rate, with limits at expected ± 3 SD`,
        spec: { type: 'xy', xLabel: 'Case number', yLabel: `Rate of “${pos}” (%), exponentially weighted`, ymin: 0, legend: true, series: [{ name: 'Observed (EWMA)', x: xs, y: r.ob, color: '#2E4A7D', width: 4 },
          { name: 'Expected (EWMA)', x: xs, y: r.exv, color: '#555', width: 3 }, { name: 'Upper limit (+3 SD)', x: xs, y: r.up, color: '#C0392B', dash: true, width: 3 }, { name: 'Lower limit (−3 SD)', x: xs, y: r.lw, color: '#1E8449', dash: true, width: 3 },
          ...(r.ewSig !== null ? [{ x: [r.ewSig], y: [r.ob[r.ewSig - 1]], points: true, size: 10, color: '#C0392B' }] : []), ...(r.ewLo !== null ? [{ x: [r.ewLo], y: [r.ob[r.ewLo - 1]], points: true, size: 10, color: '#1E8449' }] : [])] } }); }
    if (ewnAll.length) { const one = ewnAll.length === 1, many = ewnAll.length > 6, sg = r => r.enU !== null || r.enL !== null, cen = lg ? Math.exp(ex ? 0 : mu0) : ex ? 0 : mu0;
      const yName = lg ? (ex ? `Observed / expected ${lowerFirst(lab)} (EWMA)` : `Geometric mean ${lowerFirst(lab)} (EWMA)`) : ex ? `Observed − expected ${lowerFirst(lab)} (EWMA)` : `${lab} (EWMA)`;
      const cols = ['#2E4A7D', '#C0392B', '#E67E22', '#1E8449', '#8E44AD', '#16A085', '#B7950B', '#D35400']; let ci = 0, gn = false; const ser = [];
      const N = Math.max(...ewnAll.map(r => r.y.length)), xs0 = Array.from({ length: N }, (_, j) => j + 1), longest = ewnAll.find(r => r.y.length === N);
      ser.push({ name: ex ? (lg ? 'Observed = expected (1)' : 'Observed = expected (0)') : `Reference (${fmt(cen, d)})`, x: [1, N], y: [cen, cen], color: '#555', width: 2 });
      ser.push({ name: `Limits (±${fmt(Lw, 1)} SD)`, x: xs0, y: longest.up, color: '#C0392B', dash: true, width: 2 }, { x: xs0, y: longest.lw, color: '#1E8449', dash: true, width: 2 });
      [...ewnAll.filter(r => many && !sg(r)), ...ewnAll.filter(r => !many || sg(r))].forEach(r => { const grey = many && !sg(r), col = one ? '#2E4A7D' : grey ? '#C3C8D1' : cols[ci++ % 8], xs = r.y.map((_, j) => j + 1);
        ser.push({ name: one ? yName : grey ? (gn ? '' : (gn = true, `No signal (${ewnAll.filter(q => !sg(q)).length} ${byLab.toLowerCase()}s)`)) : r.name, x: xs, y: r.y, color: col, width: grey ? 2 : 3 });
        [r.enU, r.enL].filter(j => j !== null).forEach(j => ser.push({ x: [j], y: [r.y[j - 1]], points: true, size: 9, color: col })); });
      figs.push({ sig: true, caption: `${ex ? 'Risk-adjusted ' : ''}EWMA of ${lg ? 'log ' : ''}${lowerFirst(lab)}${one ? '' : ` by ${byLab.toLowerCase()}`} (λ = ${fmt(lamN, 3)}), with ±${fmt(Lw, 1)} SD limits${lg ? ' (shown back-transformed)' : ''}; a dot marks the first case beyond a limit`,
        spec: { type: 'xy', xLabel: one ? 'Case number' : `Case number (of each ${byLab.toLowerCase()})`, yLabel: yName, legend: true, series: ser } }); }
    if (ewAll.length > 1) figs.push({ sig: true, caption: `Risk-adjusted EWMA of ${lowerFirst(lab)} (“${pos}”) by ${byLab.toLowerCase()}: observed minus expected rate (λ = ${fmt(parseFloat(a.ewma), 3)}); a dot marks the first case beyond a limit`,
      spec: { type: 'xy', hline: 0, xLabel: `Case number (of each ${byLab.toLowerCase()})`, yLabel: 'Observed − expected (% points)', legend: true,
        series: (() => { const many = ewAll.length > 6; let gi = 0, fi = 0;
          return ewAll.flatMap(r => { const quiet = many && r.ewSig === null && r.ewLo === null, c = quiet ? { color: '#C3C8D1' } : { color: ['#2E4A7D', '#C0392B', '#E67E22', '#1E8449', '#8E44AD', '#16A085', '#B7950B', '#D35400'][fi++ % 8] }, nm = quiet ? (gi++ ? '' : `No signal (${ewAll.filter(q => q.ewSig === null && q.ewLo === null).length} ${byLab.toLowerCase()}s)`) : r.name;
            return [{ name: nm, x: r.ob.map((_, j) => j + 1), y: r.ob.map((o, j) => o - r.exv[j]), width: 3, ...c }, ...[r.ewSig, r.ewLo].filter(j => j !== null).map(j => ({ x: [j], y: [r.ob[j - 1] - r.exv[j - 1]], points: true, size: 9, ...c }))]; })
            .sort((x, y) => (x.color === '#C3C8D1' ? 0 : 1) - (y.color === '#C3C8D1' ? 0 : 1)); })() } });
    // observed against expected (or the rate or mean) in each month, quarter or year, when the cases are ordered by a date
    if (['month', 'quarter', 'year'].includes(a.period) && a.second) { const allC = [...sets.values()].flat().filter(c => isFinite(c.o) && c.o > 1e11), per = new Map();
      allC.forEach(c => { const dt = new Date(c.o), y = dt.getUTCFullYear(), k = a.period === 'year' ? String(y) : a.period === 'quarter' ? `${y} Q${Math.floor(dt.getUTCMonth() / 3) + 1}` : `${y}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
        if (!per.has(k)) per.set(k, []); per.get(k).push(c); });
      const keys = [...per.keys()].sort();
      if (keys.length >= 2) { const pts = keys.map(k => { const L = per.get(k), n = L.length, O = L.reduce((t, c) => t + c.v, 0);
          if (bin && ex) { const E = L.reduce((t, c) => t + c.e, 0), lo = O > 0 ? jStat.chisquare.inv(0.025, 2 * O) / 2 : 0, hi = jStat.chisquare.inv(0.975, 2 * O + 2) / 2; return { k, n, y: O / E, lo: lo / E, hi: hi / E }; }
          if (bin) { const z = 1.959964, p = O / n, c = (p + z * z / (2 * n)) / (1 + z * z / n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n); return { k, n, y: 100 * p, lo: 100 * Math.max(0, c - h), hi: 100 * Math.min(1, c + h) }; }
          const r = L.map(c => ex ? c.v - c.e : c.v), m = S.mean(r), se = n > 1 ? S.sd(r) / Math.sqrt(n) : 0; return { k, n, y: m, lo: m - 1.959964 * se, hi: m + 1.959964 * se }; });
        if (lg) pts.forEach(q => { q.y = Math.exp(q.y); q.lo = Math.exp(q.lo); q.hi = Math.exp(q.hi); });
        const perName = { month: 'month', quarter: 'quarter', year: 'year' }[a.period], cen = bin && ex ? 1 : bin ? 100 * S.mean(allC.map(c => c.v)) : lg ? (ex ? 1 : Math.exp(S.mean(allC.map(c => c.v)))) : ex ? 0 : S.mean(allC.map(c => c.v));
        const pName = lg ? (ex ? 'observed / expected ratio (geometric)' : `geometric mean ${lowerFirst(lab)}`) : null;
        const worst = [...pts].sort((x, y) => y.y - x.y)[0];
        sent.push(`By ${perName}, the ${pName ? pName : bin && ex ? 'observed / expected ratio' : bin ? `rate of “${pos}”` : ex ? 'observed − expected' : lowerFirst(lab)} was highest in ${worst.k} (${fmt(worst.y, (bin || lg) && ex ? 2 : bin ? 1 : d)}${bin && !ex ? '%' : ''}, ${worst.n} cases).`);
        figs.push({ sig: true, caption: `${pName ? pName[0].toUpperCase() + pName.slice(1) : bin && ex ? `Observed / expected “${pos}”` : bin ? `Rate of “${pos}”` : ex ? `Observed − expected ${lowerFirst(lab)}` : lab} by ${perName}, with 95% confidence intervals`,
          spec: { type: 'xy', xcats: keys.map(k => a.period === 'quarter' ? `${k.slice(5)} '${k.slice(2, 4)}` : a.period === 'month' ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+k.slice(5) - 1]} '${k.slice(2, 4)}` : k), xLabel: perName[0].toUpperCase() + perName.slice(1), yLabel: lg ? `${pName[0].toUpperCase() + pName.slice(1)} (95% CI)` : bin && ex ? 'Observed / expected (95% CI)' : bin ? `Rate of “${pos}” (%, 95% CI)` : `${ex ? 'Observed − expected' : lab} (95% CI)`, ...(bin ? { ymin: 0 } : {}), legend: true,
            series: [{ name: (bin || lg) && ex ? 'Observed = expected (1)' : ex ? 'Observed = expected (0)' : `Overall (${fmt(cen, bin ? 1 : d)}${bin ? '%' : ''})`, x: [-0.3, keys.length - 0.7], y: [cen, cen], color: '#555', dash: true, width: 3 },
              ...pts.map((q, i) => ({ x: [i, i], y: [q.lo, q.hi], color: '#2E4A7D', width: 5, alpha: 0.4 })), { name: bin && ex ? 'Observed / expected' : 'Estimate', x: pts.map((_, i) => i), y: pts.map(q => q.y), points: true, line: true, size: 8, color: '#2E4A7D', width: 3 }] } }); } }
    // moving average of the outcome over the last k cases, the classic learning-curve plot
    if (maAll.length) { const one = maAll.length === 1, r0 = maAll[0];
      figs.push({ sig: true, caption: `Moving average of ${lowerFirst(lab)}${bin ? ` (rate of “${pos}”, %)` : ''} over the last ${maW} cases${one ? '' : ` by ${byLab.toLowerCase()}`}`,
        spec: { type: 'xy', ...(one && vl ? { vline: vl } : {}), xLabel: 'Case number', yLabel: bin ? `Rate of “${pos}” (%), last ${maW} cases` : `${lab}, mean of the last ${maW} cases`, legend: !one,
          series: [...(one && !bin ? [{ name: 'Each case', x: r0.v.map((_, j) => j + 1), y: r0.v, points: true, line: false, size: 5, alpha: 0.35, color: '#8A94A6' }] : []),
            ...maAll.map((r, k) => ({ name: one ? `Moving average (${maW} cases)` : r.name, x: r.y.map((_, j) => j + 1), y: r.y, pi: k, width: 4 }))] } }); }
    return { kind: 'cusum', title: `${RAt} ${monitor ? 'monitoring' : 'learning curve'} of ${lowerFirst(lab)}${bin ? ` (“${pos}”)` : ''}${a.by ? ` by ${byLab.toLowerCase()}` : ''}`, head, rows: trows,
      footnote: [`Cases in ${a.second ? `order of ${lowerFirst(plain(columnLabel(cfg, a.second)))}` : 'the order of the sheet'}; CUSUM = cumulative sum of (x − ${ex ? 'expected' : 'mean of the cases'}), x = ${bin ? `1 for “${pos}” and 0 otherwise` : 'the value of each case'}${ex ? `; ${riskTxt}` : ''}`,
        monitor ? 'ongoing monitoring: no turning point or phases' : cutIn >= 1 ? `learning phase: the first ${cutIn} cases, as chosen` : `turning point: the case where the curve is ${ex ? 'highest (the excess over expected stops growing)' : 'furthest from zero'}, ending the learning phase`, `${monitor ? 'observed' : 'phases'}: ${bin ? 'n (%)' : meanSdName()}${ex ? ' [expected]' : ''}${tests.size ? `, ${listJoin([...tests])}` : ''}`,
        bern ? `Bernoulli CUSUM: a failure adds ${fmt(1 - sB, 3)} and a success subtracts ${fmt(sB, 3)}; decision limits ${Math.abs(hU - hL) < 1e-9 ? `±${fmt(hU, 2)}` : `+${fmt(hU, 2)} and −${fmt(hL, 2)}`} (${bA === bB ? `α = β = ${bA.toFixed(2)}` : `α = ${bA.toFixed(2)}, β = ${bB.toFixed(2)}`})` : '',
        ewAll.length ? `risk-adjusted EWMA: Z = λ·x + (1 − λ)·Z, with λ = ${fmt(parseFloat(a.ewma), 3)}, against the same weighting of the expected risks; limits expected ± 3 SD; signals counted after the first ${Math.ceil(1 / parseFloat(a.ewma))} cases` : '',
        lg ? `${lowerFirst(lab)} analysed on the log scale (skewed): observed and expected shown as geometric means, ratio = geometric observed / expected` : '',
        wp ? `values capped at the ${fmt(100 - wp, 1)}th and ${fmt(wp, 1)}th percentiles (${fmt(capLo, d)} and ${fmt(capHi, d)}; ${nCap} value${nCap === 1 ? '' : 's'} capped)` : '',
        tabOn ? `tabular CUSUM: z = (x − ${ex ? 'expected' : isFinite(tg) ? `target ${fmt(tg, d)}` : `overall mean ${fmt(lg ? Math.exp(mu0) : mu0, d)}`})${lg ? ' on log values' : ''} / σ, σ = ${fmt(sigN, 3)} (pooled SD within ${a.by ? `${byLab.toLowerCase()}s` : 'the series'}); C⁺ = max(0, C⁺ + z − k), C⁻ = max(0, C⁻ − z − k), k = ${fmt(kN, 2)}, signal at h = ${fmt(hN, 2)} (about ${(b => { const one = (Math.exp(2 * kN * b) - 2 * kN * b - 1) / (2 * kN * kN); return fmt(Math.round(one / 2 / 10) * 10, 0); })(hN + 1.166)} cases between false alarms when nothing has changed, both sides together, Siegmund's approximation)${fir ? '' : ''}, then restart at ${fir ? 'h / 2 (fast initial response)' : 'zero'}${fir ? ', also the starting value' : ''}` : '',
        ewNum ? `EWMA: Z = λ·(x − ${ex ? 'expected' : isFinite(tg) ? 'target' : 'overall mean'}) + (1 − λ)·Z${lg ? ' on log values' : ''}, Z₀ = 0, λ = ${fmt(lamN, 3)}; limits ± ${fmt(Lw, 1)} × σ × √(λ / (2 − λ) × (1 − (1 − λ)^2t)), σ = ${fmt(sigN, 3)} (pooled residual SD)${lg ? '; shown back-transformed, so 1.20 = 20% above' : ''}` : '',
        vladOn ? (bin ? `VLAD: cumulative sum of (expected risk − x), positive values are “${pos}” avoided compared with the expected` : `VLAD: cumulative sum of (expected − observed ${lowerFirst(lab)})${lg ? `, in the original units: observed as recorded${wp ? ' (after capping)' : ''}, expected = exp(expected log value + σ²/2) with σ² = ${fmt(s2V, 3)}, the residual variance on the log scale` : ''}; positive values are ${unitW} saved against the expected${/bed-days/.test(unitW) ? ' (one bed-day = one patient-day in hospital)' : ''}`) : '',
        bin && ex ? `risk-adjusted CUSUM (Steiner): log-likelihood ratio for an odds ratio of ${fmt(RA, 2)} (worse) and ${fmt(1 / RA, 2)} (better) against the expected risk, decision limit h = ${fmt(hR, 2)}${reset ? ', restarted at zero after each signal' : ''}` : '', minN !== 10 && a.by ? `${byLab.toLowerCase()}s with fewer than ${minN} cases left out` : ''].filter(Boolean).join('; ') + '.',
      comment: sent.join(' '), figures: figs.filter(Boolean), meta: {} };
  }
  // funnel plot: each unit's (risk-adjusted) rate or mean against its number of cases, with 95% and 99.8% control limits around the overall value
  function funnelSection(a, cfg, rows, alpha, d, used) {
    if (!a.outcome || !a.by) return null;
    const bin = columnKind(cfg, rows, a.outcome) !== 'numeric', pos = a.positive;
    if (bin && !pos) return null;
    // log scale for a skewed outcome such as length of stay: the units are compared on log values, shown back-transformed as geometric means
    const lg = !bin && !!a.log, val = r => bin ? (toCat(r[a.outcome]) === null ? NaN : +(toCat(r[a.outcome]).toLowerCase() === String(pos).toLowerCase())) : lg ? (toNum(r[a.outcome]) > 0 ? Math.log(toNum(r[a.outcome])) : NaN) : toNum(r[a.outcome]);
    let { ex, riskTxt } = expectedOutcome(a, cfg, rows, bin, val, [a.by]);
    if (lg && ex && a.riskCol) ex = ex.map(v => v > 0 ? Math.log(v) : NaN);
    if (lg) d = Math.max(d, 1);
    const lab = plain(columnLabel(cfg, a.outcome)), byLab = plain(columnLabel(cfg, a.by)), units = new Map(); let all = [];
    rows.forEach((r, i) => { const v = val(r), k = toCat(r[a.by]); if (!isFinite(v) || k === null || (ex && !isFinite(ex[i]))) return; const c = { v, e: ex ? ex[i] : NaN }; all.push(c); if (!units.has(k)) units.set(k, []); units.get(k).push(c); });
    if (units.size < 3 || all.length < 20) return null;
    const N = all.length, c0 = S.mean(all.map(c => c.v)), sc = bin ? 100 : 1, T = x => lg ? Math.exp(x) : sc * x;
    // the predicted risks are recalibrated to this department (expected total = observed total), so the adjusted rates centre on the overall rate
    const cal = ex && bin ? all.reduce((t, c) => t + c.v, 0) / all.reduce((t, c) => t + c.e, 0) : 1;
    // numeric: spread of the case values (or of observed − expected) within the units
    const resid = c => ex ? c.v - c.e : c.v, sdW = bin ? NaN : Math.sqrt([...units.values()].reduce((t, L) => { const m = S.mean(L.map(resid)); return t + L.reduce((u, c) => u + (resid(c) - m) ** 2, 0); }, 0) / Math.max(1, N - units.size));
    // exact binomial limits, interpolated (Spiegelhalter 2005)
    const binLim = (n, P) => { const p = Math.min(0.999, Math.max(0.001, c0)); let f = Math.pow(1 - p, n), F = f, r = 0, Fprev = 0;
      while (F < P && r < n) { Fprev = F; r++; f *= (n - r + 1) / r * p / (1 - p); F += f; }
      const al = F - Fprev > 0 ? (F - P) / (F - Fprev) : 0; return Math.max(0, Math.min(1, (r - al) / n)); };
    let lim = (n, P) => bin ? binLim(n, P) : c0 + jStat.normal.inv(P, 0, 1) * sdW / Math.sqrt(n);
    // overdispersion (Spiegelhalter 2005): winsorised z-scores (10% each tail); when I·φ > I − 1, an additive between-unit variance τ² widens the limits
    const odEst = (U, th) => { const I = U.length, z = U.map(u => (u.y - th) / Math.sqrt(u.s2)), zs = [...z].sort((x, y) => x - y), zl = zs[Math.floor(0.1 * (I - 1))], zh = zs[Math.ceil(0.9 * (I - 1))];
      const phi = z.reduce((t, x) => t + Math.min(zh, Math.max(zl, x)) ** 2, 0) / I, w = U.map(u => 1 / u.s2), sw = w.reduce((t, x) => t + x, 0), sw2 = w.reduce((t, x) => t + x * x, 0);
      return { phi, tau2: I * phi > I - 1 ? (I * phi - (I - 1)) / (sw - sw2 / sw) : 0 }; };
    const zq = P => jStat.normal.inv(P, 0, 1), pz = z => 2 * (1 - jStat.normal.cdf(Math.abs(z), 0, 1));
    const poisCI = O => [O > 0 ? jStat.chisquare.inv(0.025, 2 * O) / 2 : 0, jStat.chisquare.inv(0.975, 2 * O + 2) / 2];
    const wilson = (O, n) => { const z = 1.959964, p = O / n, c = (p + z * z / (2 * n)) / (1 + z * z / n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n); return [Math.max(0, c - h), Math.min(1, c + h)]; };
    const shortName = nm => String(nm).replace(new RegExp('^' + byLab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '');
    const labelOf = u => a.labels === 'outliers' && !u.where ? undefined : a.labels === 'none' ? undefined : shortName(u.name);
    const odTxt = (phi, tau2) => a.od ? (tau2 > 0 ? `overdispersion allowed for: φ = ${fmt(phi, 2)}, between-${byLab.toLowerCase()} SD τ = ${fmt(Math.sqrt(tau2), 3)}, limits widened to ± z × √(within-${byLab.toLowerCase()} variance + τ²) (Spiegelhalter, random effects)` : `overdispersion checked (φ = ${fmt(phi, 2)}): none beyond chance, so the limits were not widened`) : '';
    // caterpillar plot: the units ranked by their estimate, each with its own 95% confidence interval
    const caterFig = (U, centre, centreName, yLabel, what) => { const S2 = [...U].sort((x, y) => x.y - y.y);
      return { sig: true, caption: `Caterpillar plot: ${what} of each ${byLab.toLowerCase()} with its 95% confidence interval, ranked`,
        spec: { type: 'xy', xcats: S2.map(u => shortName(u.name)), xLabel: byLab, yLabel, ...(Math.min(...S2.map(u => u.lo)) >= 0 ? { ymin: Math.min(...S2.map(u => u.lo)) * 0.9 } : {}), legend: true,
          series: [{ name: centreName, x: [-0.3, S2.length - 0.7], y: [centre, centre], color: '#555', width: 3, dash: true },
            ...S2.map((u, k) => ({ x: [k, k], y: [u.lo, u.hi], color: u.where > 0 ? '#C0392B' : u.where < 0 ? '#1E8449' : '#2E4A7D', width: 5, alpha: 0.45 })),
            ...S2.map((u, k) => ({ x: [k], y: [u.y], points: true, line: false, size: 8, color: u.where > 0 ? '#C0392B' : u.where < 0 ? '#1E8449' : '#2E4A7D' }))] } }; };
    if (a.limits === 'bernoulli' && bin && ex) return bernFunnel();
    // Bernoulli limits: each patient is a trial with their own (recalibrated) risk, so a unit's deaths follow a Poisson-binomial distribution;
    // plotted as observed / expected against expected events
    function bernFunnel() {
      const pq = c => Math.min(0.999, c.e * cal), Ps = [0.001, 0.025, 0.975, 0.999];
      // exact Poisson-binomial distribution of the number of events, then interpolated quantiles as for the binomial
      const pbQ = (ps, P) => { let f = [1]; ps.forEach(q => { const g = new Array(f.length + 1).fill(0); f.forEach((v, k) => { g[k] += v * (1 - q); g[k + 1] += v * q; }); f = g; });
        let F = 0, r = -1, Fp = 0; while (F < P && r < f.length - 1) { Fp = F; r++; F += f[r]; } const al = F - Fp > 0 ? (F - P) / (F - Fp) : 0; return Math.max(0, r - al); };
      const pbar = all.reduce((t, c) => t + pq(c), 0) / N;
      const U = [...units.entries()].map(([name, L]) => { const ps = L.map(pq), n = L.length, O = L.reduce((t, c) => t + c.v, 0), E = ps.reduce((t, q) => t + q, 0), Eraw = L.reduce((t, c) => t + c.e, 0), V = ps.reduce((t, q) => t + q * (1 - q), 0);
        const [l3, l2, u2, u3] = Ps.map(P => pbQ(ps, P) / E), y = O / E, where = y > u3 ? 3 : y > u2 ? 2 : y < l3 ? -3 : y < l2 ? -2 : 0;
        return { name, n, O, E, Eraw, V, y, l2, u2, where, s2: V / (E * E) }; }).sort((x, y) => String(x.name).localeCompare(String(y.name), undefined, { numeric: true }));
      let phi = NaN, tau2 = 0; if (a.od) ({ phi, tau2 } = odEst(U, 1));
      // with overdispersion the limits are normal, widened by τ²
      if (tau2 > 0) U.forEach(u => { const sd = Math.sqrt(u.s2 + tau2), [l3, l2, u2, u3] = Ps.map(P => 1 + zq(P) * sd); u.l2 = Math.max(0, l2); u.u2 = u2; u.where = u.y > u3 ? 3 : u.y > u2 ? 2 : u.y < l3 ? -3 : u.y < l2 ? -2 : 0; });
      U.forEach(u => { u.z = (u.y - 1) / Math.sqrt(u.s2 + tau2); const [lo, hi] = poisCI(u.O); u.lo = lo / u.E; u.hi = hi / u.E; });
      const posTxt = { 3: 'Above 99.8% limit', 2: 'Above 95% limit', 0: 'Within limits', '-2': 'Below 95% limit', '-3': 'Below 99.8% limit' };
      const head = [byLab, 'Cases', `Observed “${pos}”, n (%)`, 'Expected (recalibrated)', 'Observed / expected (95% CI)', '95% limits of observed / expected', 'z', 'P value', 'Position'];
      const rowsT = U.map(u => [{ t: [String(u.name)], b: true }, { t: [String(u.n)] }, { t: [npc(u.O, 100 * u.O / u.n, u.n)] }, { t: [fmt(u.E, 1)] }, { t: [`${fmt(u.y, 2)} (${fmt(u.lo, 2)} to ${fmt(u.hi, 2)})`] },
        { t: [`${fmt(u.l2, 2)} to ${fmt(u.u2, 2)}`] }, { t: [fmt(u.z, 2)] }, { t: [fmtP(pz(u.z), alpha)] }, { t: [posTxt[u.where]], b: u.where !== 0 }]);
      // the smooth funnel: a unit of average risk with E expected events has n = E / p̄ patients
      const eMax = Math.max(...U.map(u => u.E)) * 1.1, eMin = Math.max(0.5, Math.min(...U.map(u => u.E)) * 0.7), gx = [];
      for (let k = 0; k <= 80; k++) gx.push(eMin * Math.pow(eMax / eMin, k / 80));
      const curveB = (P, name, color) => ({ name, x: gx, y: gx.map(E => { if (tau2 > 0) return Math.max(0, 1 + zq(P) * Math.sqrt((1 - pbar) / E + tau2)); const n = Math.max(1, Math.round(E / pbar)); return pbQ(new Array(n).fill(pbar), P) / E; }), color, dash: true, width: 3 });
      const series = [{ name: 'Observed = expected (1)', x: [gx[0], gx[gx.length - 1]], y: [1, 1], color: '#555', width: 3 }, curveB(0.975, '95% limits', '#E67E22'), curveB(0.025, '', '#E67E22'),
        curveB(0.999, '99.8% limits', '#C0392B'), curveB(0.001, '', '#C0392B'),
        ...U.map((u, k) => ({ name: k ? '' : `Own 95% limits (each ${byLab.toLowerCase()}'s case mix)`, x: [u.E, u.E], y: [u.l2, u.u2], color: '#E67E22', width: 6, alpha: 0.35 })),
        ...U.map(u => ({ x: [u.E], y: [u.y], points: true, line: true, size: 9, color: u.where > 0 ? '#C0392B' : u.where < 0 ? '#1E8449' : '#2E4A7D', label: labelOf(u) }))];
      const yHi = Math.max(...U.map(u => u.y), ...series[3].y.slice(0, 1)) * 1.05;
      const grp = w => U.filter(u => w(u.where)).map(u => `${u.name} (observed / expected ${fmt(u.y, 2)}, ${u.O} of ${u.n})`), hi3 = grp(w => w === 3), hi2 = grp(w => w === 2), lo = grp(w => w < 0);
      const comment = `The funnel plot with Bernoulli limits compared observed with expected “${pos}” for ${U.length} ${byLab.toLowerCase()}s (${N} cases), each patient counted with their own predicted risk. `
        + (!hi3.length && !hi2.length && !lo.length ? 'All of them lay within the 95% limits, so the differences are compatible with chance given their case mix.'
          : [hi3.length ? `${listJoin(hi3)} lay above the 99.8% limit, an alarm that calls for review.` : '', hi2.length ? `${listJoin(hi2)} lay above the 95% limit only (an alert).` : '',
            lo.length ? `${listJoin(lo)} lay below the lower limit, with fewer events than expected.` : '', `The other ${U.length - hi3.length - hi2.length - lo.length} lay within the 95% limits.`].filter(Boolean).join(' '));
      used.add('funnelbern');
      return { kind: 'funnel', title: `Funnel plot of observed / expected ${lowerFirst(lab)} (“${pos}”) by ${byLab.toLowerCase()}, Bernoulli limits`, head, rows: rowsT,
        footnote: [`Each patient is a Bernoulli trial with their own expected risk (${riskTxt}); risks recalibrated to this series (overall observed / expected = ${fmt(cal, 2)}), so the centre line is 1`,
          `a ${byLab.toLowerCase()}'s limits come from the exact distribution of the number of events given their own patients' risks (Poisson-binomial, interpolated), so they reflect case mix as well as volume`,
          'the funnel lines are drawn for a unit of average risk and the vertical bars show each unit\'s own 95% limits; a point outside the limits is a signal to look at the cases, not a verdict',
          `z = (observed / expected − 1) / its standard error under the null${tau2 > 0 ? ' plus τ²' : ''}; 95% CI of observed / expected: exact Poisson`, odTxt(phi, tau2)].filter(Boolean).join('; ') + '.',
        comment, figures: [{ sig: true, caption: `Funnel plot of observed / expected ${lowerFirst(lab)} (“${pos}”) by ${byLab.toLowerCase()} against expected events, with 95% and 99.8% Bernoulli (Poisson-binomial) limits`,
          spec: { type: 'xy', xLabel: `Expected ${lowerFirst(lab)} (“${pos}”, per ${byLab.toLowerCase()})`, yLabel: 'Observed / expected', xmin: 0, ymin: 0, ymax: yHi, legend: true, series } },
          ...(a.cater ? [caterFig(U, 1, 'Observed = expected (1)', 'Observed / expected (95% CI)', 'observed / expected')] : [])], meta: {} };
    }
    const Ps = [0.001, 0.025, 0.975, 0.999];
    const s2f = n => bin ? c0 * (1 - c0) / n : sdW * sdW / n, uy = L => { const n = L.length, O = L.reduce((t, c) => t + c.v, 0), E = ex ? L.reduce((t, c) => t + c.e, 0) : NaN;
      return ex ? (bin ? (E > 0 ? Math.min(1, O / (E * cal) * c0) : NaN) : S.mean(L.map(resid)) + c0) : O / n; };
    let phi = NaN, tau2 = 0;
    if (a.od) { ({ phi, tau2 } = odEst([...units.values()].map(L => ({ y: uy(L), s2: s2f(L.length) })), c0));
      if (tau2 > 0) lim = (n, P) => { const v = c0 + zq(P) * Math.sqrt(s2f(n) + tau2); return bin ? Math.max(0, Math.min(1, v)) : v; }; }
    const out = [...units.entries()].map(([name, L]) => { const n = L.length, O = L.reduce((t, c) => t + c.v, 0), E = ex ? L.reduce((t, c) => t + c.e, 0) : NaN;
      const y = ex ? (bin ? (E > 0 ? Math.min(1, O / (E * cal) * c0) : NaN) : S.mean(L.map(resid)) + c0) : O / n, [l3, l2, u2, u3] = Ps.map(P => lim(n, P));
      const where = y > u3 ? 3 : y > u2 ? 2 : y < l3 ? -3 : y < l2 ? -2 : 0; return { name, n, O, E, y, L, where };
    }).sort((x, y) => String(x.name).localeCompare(String(y.name), undefined, { numeric: true }));
    const posTxt = { 3: 'Above 99.8% limit', 2: 'Above 95% limit', 0: 'Within limits', '-2': 'Below 95% limit', '-3': 'Below 99.8% limit' };
    const head = [byLab, 'Cases', bin ? `Observed “${pos}”, n (%)` : lg ? 'Observed, geometric mean' : `Observed, ${meanSdName()}`, ...(ex ? [bin ? 'Expected, n (%)' : lg ? 'Expected, geometric mean' : 'Expected, mean', bin ? 'Risk-adjusted rate (%)' : lg ? 'Risk-adjusted geometric mean' : 'Risk-adjusted mean'] : []), ...(ex && bin ? ['Observed / expected'] : []), ...(lg ? ['Ratio to overall'] : []), '95% limits', ...(a.od ? ['z', 'P value'] : []), 'Position'];
    const rowsT = out.map(u => { const [l3, l2, u2, u3] = Ps.map(P => lim(u.n, P));
      return [{ t: [String(u.name)], b: true }, { t: [String(u.n)] }, { t: [bin ? npc(u.O, 100 * u.O / u.n, u.n) : lg ? fmt(Math.exp(S.mean(u.L.map(c => c.v))), d) : msd(S.mean(u.L.map(c => c.v)), S.sd(u.L.map(c => c.v)), d)] },
        ...(ex ? [{ t: [bin ? `${fmt(u.E, 1)} (${fmt(100 * u.E / u.n, 1)}%)` : fmt(lg ? Math.exp(u.E / u.n) : u.E / u.n, d)] }, { t: [fmt(T(u.y), bin ? 1 : d)] }] : []), ...(ex && bin ? [{ t: [u.E > 0 ? fmt(u.O / u.E, 2) : '—'] }] : []), ...(lg ? [{ t: [fmt(Math.exp(u.y - c0), 2)] }] : []),
        { t: [`${fmt(T(l2), bin ? 1 : d)} to ${fmt(T(u2), bin ? 1 : d)}`] }, ...(a.od ? (z => [{ t: [fmt(z, 2)] }, { t: [fmtP(pz(z), alpha)] }])((u.y - c0) / Math.sqrt(s2f(u.n) + tau2)) : []), { t: [posTxt[u.where]], b: u.where !== 0 }]; });
    // the funnel: limits over a grid of case numbers, one labelled point per unit
    const nMax = Math.max(...out.map(u => u.n)) * 1.08, nMin = Math.max(1, Math.min(...out.map(u => u.n)) * 0.8), grid = [];
    for (let k = 0; k <= 80; k++) grid.push(Math.max(1, Math.round(nMin * Math.pow(nMax / nMin, k / 80)))); const gx = [...new Set(grid)];
    const curve = (P, name, color, dash) => ({ name, x: gx, y: gx.map(n => T(lim(n, P))), color, dash, width: 3 });
    const series = [{ name: `Overall (${fmt(T(c0), bin ? 1 : d)}${bin ? '%' : ''})`, x: [gx[0], gx[gx.length - 1]], y: [T(c0), T(c0)], color: '#555', width: 3 },
      curve(0.975, '95% limits', '#E67E22', true), curve(0.025, '', '#E67E22', true), curve(0.999, '99.8% limits', '#C0392B', true), curve(0.001, '', '#C0392B', true),
      ...out.map(u => ({ x: [u.n], y: [T(u.y)], points: true, line: true, size: 9, color: u.where > 0 ? '#C0392B' : u.where < 0 ? '#1E8449' : '#2E4A7D', label: labelOf(u) }))];
    const yLo = Math.min(...out.map(u => T(u.y)), T(lim(Math.round(nMin), 0.001))), yHi = Math.max(...out.map(u => T(u.y)), T(lim(Math.round(nMin), 0.999)));
    const what = bin ? `${ex ? 'risk-adjusted ' : ''}rate of ${lowerFirst(lab)} (“${pos}”)` : `${ex ? 'risk-adjusted ' : ''}${lg ? 'geometric mean ' : ''}${lowerFirst(lab)}`;
    const grp = w => out.filter(u => w(u.where)).map(u => `${u.name} (${fmt(T(u.y), bin ? 1 : d)}${bin ? '%' : ''}, ${u.n} cases)`);
    const hi3 = grp(w => w === 3), hi2 = grp(w => w === 2), lo = grp(w => w < 0);
    const comment = `The funnel plot compared the ${what} of ${out.length} ${byLab.toLowerCase()}s (${N} cases; overall ${fmt(T(c0), bin ? 1 : d)}${bin ? '%' : ''}). `
      + (!hi3.length && !hi2.length && !lo.length ? `All of them lay within the 95% control limits, so the differences between them are compatible with chance.`
        : [hi3.length ? `${listJoin(hi3)} lay above the 99.8% limit${bin ? ', an alarm that calls for review' : ''}.` : '', hi2.length ? `${listJoin(hi2)} lay above the 95% limit only${bin ? ' (an alert)' : ''}.` : '',
          lo.length ? `${listJoin(lo)} lay below the lower limit${bin ? `, with fewer events than ${ex ? 'expected' : 'the overall rate'}` : ''}.` : '', `The other ${out.length - hi3.length - hi2.length - lo.length} lay within the 95% limits.`].filter(Boolean).join(' '))
      + (ex ? ` ${bin ? 'Rates' : 'Values'} were adjusted for case mix, so a surgeon who operates on higher-risk patients is not penalised for it.` : '');
    used.add('funnel');
    return { kind: 'funnel', title: `Funnel plot of the ${what} by ${byLab.toLowerCase()}`, head, rows: rowsT,
      footnote: [`Centre line: the overall ${bin ? 'rate' : lg ? 'geometric mean' : 'mean'} of all ${N} cases; control limits at about 2 (95%) and 3 (99.8%) standard deviations, ${bin ? 'exact binomial with interpolation (Spiegelhalter)' : 'overall mean ± z × within-unit SD / √cases'}`,
        lg ? `analysed on the log scale because ${lowerFirst(lab)} is skewed: means, limits and the risk adjustment were worked out on log values and shown back-transformed (geometric means); ratio to overall = geometric mean of the ${byLab.toLowerCase()} / overall geometric mean (e.g. 1.20 = 20% longer)` : '',
        ex ? `${riskTxt}; ${bin ? `risk-adjusted rate = observed / expected × overall rate (indirect standardisation), with the expected counts recalibrated to this series (overall observed / expected = ${fmt(cal, 2)}); the observed / expected column is against the uncalibrated risks` : 'risk-adjusted mean = overall mean + mean of (observed − expected)'}` : 'not adjusted for case mix',
        'a point outside the limits is unlikely to be chance alone; it is a signal to look at the cases, not a verdict', odTxt(phi, tau2), a.cater ? `caterpillar plot: 95% CI ${bin ? (ex ? 'exact Poisson on the observed count' : 'Wilson') : 'mean ± 1.96 SD / √cases'}` : ''].filter(Boolean).join('; ') + '.',
      comment, figures: [{ sig: true, caption: `Funnel plot of the ${what} by ${byLab.toLowerCase()}, with 95% and 99.8% control limits`,
        spec: { type: 'xy', xLabel: `Number of cases (per ${byLab.toLowerCase()})`, yLabel: bin ? `${ex ? 'Risk-adjusted rate' : 'Rate'} of ${lowerFirst(lab)} (%)` : lg ? `${ex ? 'Risk-adjusted g' : 'G'}eometric mean ${lowerFirst(lab)}` : `${ex ? 'Risk-adjusted ' : ''}${lowerFirst(lab)}`,
          xmin: 0, ymin: Math.max(bin ? 0 : -Infinity, yLo - 0.05 * (yHi - yLo)), ymax: yHi + 0.05 * (yHi - yLo), legend: true, series } },
        ...(a.cater ? [caterFig(out.map(u => { let lo, hi; if (bin && !ex) [lo, hi] = wilson(u.O, u.n); else if (bin) [lo, hi] = poisCI(u.O).map(o => Math.min(1, o / (u.E * cal) * c0));
          else { const sd = S.sd(u.L.map(resid)) || 0; lo = u.y - 1.959964 * sd / Math.sqrt(u.n); hi = u.y + 1.959964 * sd / Math.sqrt(u.n); }
          return { name: u.name, y: T(u.y), lo: T(lo), hi: T(hi), where: u.where }; }), T(c0), `Overall (${fmt(T(c0), bin ? 1 : d)}${bin ? '%' : ''})`, bin ? `${ex ? 'Risk-adjusted rate' : 'Rate'} of ${lowerFirst(lab)} (%, 95% CI)` : lg ? `${ex ? 'Risk-adjusted g' : 'G'}eometric mean ${lowerFirst(lab)} (95% CI)` : `${ex ? 'Risk-adjusted ' : ''}${lowerFirst(lab)} (95% CI)`, what)] : [])], meta: {} };
  }
  // difference-in-differences: two study groups before and after, regression with the group × period interaction
  function didSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G; if (gl.length !== 2 || !a.second || !a.preVal) return null;
    const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && toCat(r[a.second]) !== null && groups.includes(groupOf(cfg, r))); if (rs.length < 8) return null;
    const tr = r => +(groupOf(cfg, r) === groups[1]), po = r => +(toCat(r[a.second]) !== a.preVal), y = rs.map(r => toNum(r[a.outcome])), X = rs.map(r => [1, tr(r), po(r), tr(r) * po(r)]);
    let B, se, df; if (a.idcol) { const m = S.olsCluster(y, X, rs.map(r => String(r[a.idcol]))); if (!m) return null; B = m.beta; se = m.se; df = m.df; }
    else { const m = S.linearRegression(X.map(x => x.slice(1)), y); if (!m) return null; B = m.coef; se = m.terms.map(t => t.se); df = m.df; }
    used.add('did'); const tq = jStat.studentt.inv(S.QU(), df), est = B[3], lo = est - tq * se[3], hi = est + tq * se[3], p = 2 * (1 - jStat.studentt.cdf(Math.abs(est / se[3]), df));
    const cell = (g, pp) => { const v = rs.filter(r => tr(r) === g && po(r) === pp).map(r => toNum(r[a.outcome])); return v.length ? `${fmt(S.mean(v), d)} ± ${fmt(S.sd(v), d)} (n=${v.length})` : '—'; };
    const lab = plain(columnLabel(cfg, a.outcome));
    return { kind: 'did', title: `Difference-in-differences analysis of ${lowerFirst(lab)}`, head: ['', `Before (${a.preVal})`, 'After', 'Change'],
      rows: [0, 1].map(g => [{ t: [gl[g]], b: true }, { t: [cell(g, 0)] }, { t: [cell(g, 1)] }, { t: [fmt(B[2] + (g ? B[3] : 0), d)] }]).concat([[{ t: ['Difference-in-differences (95% CI)'], b: true }, { t: [ci2(est, lo, hi, d)], span: 2 }, { t: [fmtP(p, alpha)] }]]),
      footnote: `Linear regression with group, period and their interaction; ${a.idcol ? `cluster-robust standard errors by ${columnLabel(cfg, a.idcol)}` : 'ordinary standard errors'}; the estimate assumes parallel trends without the intervention.`,
      comment: `The change in ${lowerFirst(lab)} from before to after was ${fmt(Math.abs(est), d)} ${est >= 0 ? 'greater' : 'smaller'} in ${gl[1]} than in ${gl[0]} (difference-in-differences ${fmt(est, d)}, 95% CI ${fmt(lo, d)} to ${fmt(hi, d)}, P value ${pTxt(p)}), ${p <= alpha ? 'a significant' : 'not a significant'} difference.`, figures: [], meta: { est, p } };
  }
  // inverse-probability-weighted survival: propensity score of the second study group, stabilised weights, weighted Kaplan-Meier and Cox
  function ipwsurvSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G; if (gl.length !== 2) return null;
    const D = design(a, cfg, survRows(a, rows).filter(r => groups.includes(groupOf(cfg, r))), () => true); if (!D.preds.length || D.rs.length < 20) return null;
    const tr = D.rs.map(r => +(groupOf(cfg, r) === groups[1])), ps = S.logisticRegression(D.X, tr); if (!ps) return null;
    const pT = S.mean(tr); let w = ps.fitted.map((p, i) => tr[i] ? pT / p : (1 - pT) / (1 - p));
    if (a.trim !== false) { const lo = S.quantile(w, 0.01), hi = S.quantile(w, 0.99); w = w.map(v => Math.min(hi, Math.max(lo, v))); }
    const t = D.rs.map(r => toNum(r[a.outcome])), e = D.rs.map(r => toCat(r[a.event]) === a.positive);
    const cw = S.coxFit(tr.map(v => [v]), t, e, { w, robust: true }), cu = S.coxFit(tr.map(v => [v]), t, e); if (!cw || !cu) return null; used.add('ipwsurv');
    const wkm = g => { const I = tr.map((v, i) => v === g ? i : -1).filter(i => i >= 0).sort((p, q) => t[p] - t[q]); let atR = S.sum(I.map(i => w[i])), s2 = 1; const steps = [{ t: 0, s: 1 }];
      for (let j = 0; j < I.length;) { const tt = t[I[j]]; let dw = 0, all = 0; while (j < I.length && t[I[j]] === tt) { all += w[I[j]]; if (e[I[j]]) dw += w[I[j]]; j++; } if (dw) { s2 *= 1 - dw / atR; steps.push({ t: tt, s: s2 }); } atR -= all; } return { steps, censored: [] }; };
    const smd = D.labels.map((l, j) => { const x1 = D.X.filter((_, i) => tr[i]).map(r => r[j]), x0 = D.X.filter((_, i) => !tr[i]).map(r => r[j]), w1 = w.filter((_, i) => tr[i]), w0 = w.filter((_, i) => !tr[i]);
      const wm = (x, ww) => S.sum(x.map((v, i) => v * ww[i])) / S.sum(ww), wv = (x, ww) => { const m = wm(x, ww); return S.sum(x.map((v, i) => ww[i] * (v - m) ** 2)) / S.sum(ww); };
      const pool = Math.sqrt((S.variance(x1) + S.variance(x0)) / 2) || 1; return [l, (S.mean(x1) - S.mean(x0)) / pool, (wm(x1, w1) - wm(x0, w0)) / (Math.sqrt((wv(x1, w1) + wv(x0, w0)) / 2) || 1)]; });
    const T = cw.terms[0], U = cu.terms[0];
    return { kind: 'ipwsurv', title: `Inverse-probability-weighted survival of ${gl[1]} vs ${gl[0]}`, head: ['', 'HR (95% CI)', 'P value'],
      rows: [[{ t: ['Unadjusted Cox model'], b: true }, { t: [`${fmt(U.hr, 2)} (${fmt(U.lo, 2)}-${fmt(U.hi, 2)})`] }, { t: [fmtP(U.p, alpha)] }], [{ t: ['IPW Cox model (robust SE)'], b: true }, { t: [`${fmt(T.hr, 2)} (${fmt(T.lo, 2)}-${fmt(T.hi, 2)})`] }, { t: [fmtP(T.p, alpha)] }],
        ...smd.map(([l, b, aW]) => [{ t: [`SMD of ${l}`], b: false }, { t: [`${fmt(b, 3)} → ${fmt(aW, 3)}`] }, { t: [Math.abs(aW) < 0.1 ? 'balanced' : 'imbalanced'] }])],
      footnote: `Propensity score from logistic regression of ${listJoin(D.preds.map(p => plain(p.label)))}; stabilised weights${a.trim !== false ? ' truncated at the 1st and 99th percentiles' : ''} (mean ${fmt(S.mean(w), 2)}, range ${fmt(Math.min(...w), 2)} to ${fmt(Math.max(...w), 2)}); HR: Hazard ratio; SMD: Standardised mean difference before → after weighting (|SMD| < 0.1 = balanced); robust (sandwich) standard errors.`,
      comment: `After inverse-probability weighting for the baseline differences, the hazard of ${evName(cfg, a)} was ${sigTxt(T.p, alpha)} different in ${gl[1]} than in ${gl[0]} (HR = ${fmt(T.hr, 2)}, 95% CI ${fmt(T.lo, 2)}-${fmt(T.hi, 2)}, P value ${pTxt(T.p)}; unadjusted HR = ${fmt(U.hr, 2)}).`,
      figures: [{ sig: T.p <= alpha, caption: 'Inverse-probability-weighted Kaplan-Meier curves', spec: { type: 'km', xLabel: columnLabel(cfg, a.outcome), series: [0, 1].map(g => ({ name: gl[g], ...wkm(g) })), note: `IPW HR = ${fmt(T.hr, 2)} (95% CI ${fmt(T.lo, 2)}-${fmt(T.hi, 2)})` } }], meta: { cw } };
  }
  // instrumental variable (2SLS): the effect of an exposure on the outcome using an instrument
  function ivSection(a, cfg, rows, alpha, d, used) {
    if (!a.xvar || !a.second) return null; const cov = (a.predictors || []).filter(c => ![a.outcome, a.xvar, a.second].includes(c)).map(c => encode(cfg, rows, c)).filter(e => e.terms.length);
    const rs = rows.filter(r => [a.outcome, a.xvar, a.second].every(c => isFinite(toNum(r[c]))) && cov.every(e => e.ok(r))); if (rs.length < 20) return null;
    const W = cov.length ? rs.map(r => cov.flatMap(e => e.terms.map(t => t.get(r)))) : null, m = S.iv2sls(rs.map(r => toNum(r[a.outcome])), rs.map(r => toNum(r[a.xvar])), rs.map(r => [toNum(r[a.second])]), W); if (!m) return null; used.add('iv');
    const t = m.terms[1], lab = plain(columnLabel(cfg, a.outcome)), xl = plain(columnLabel(cfg, a.xvar)), zl = plain(columnLabel(cfg, a.second)), weak = m.F < 10;
    return { kind: 'iv', title: `Instrumental variable analysis: effect of ${lowerFirst(xl)} on ${lowerFirst(lab)} (instrument: ${lowerFirst(zl)})`, head: ['', 'B (95% CI)', 'P value'],
      rows: [[{ t: ['Ordinary least squares'], b: true }, { t: [m.ols ? ci2(m.ols.B, m.ols.lo, m.ols.hi, d) : '—'] }, { t: [m.ols ? fmtP(m.ols.p, alpha) : ''] }], [{ t: ['Two-stage least squares (IV)'], b: true }, { t: [ci2(t.B, t.lo, t.hi, d)] }, { t: [fmtP(t.p, alpha)] }],
        [{ t: ['First-stage F (instrument strength)'], b: true }, { t: [`${fmt(m.F, 1)}${weak ? ' (weak, F < 10)' : ''}`] }, { t: [fmtP(m.pF, alpha)] }], [{ t: ['Durbin-Wu-Hausman test (endogeneity)'], b: true }, { t: [m.hausman ? `t = ${fmt(m.hausman.t, 2)}` : '—'] }, { t: [m.hausman ? fmtP(m.hausman.p, alpha) : ''] }]],
      footnote: `B: Change in ${lowerFirst(lab)} per unit of ${lowerFirst(xl)}; n=${m.n}${cov.length ? `; adjusted for ${listJoin(cov.map(e => plain(e.label)))}` : ''}; IV assumptions: the instrument is related to the exposure, affects the outcome only through it and shares no confounders with it.`,
      comment: `Using ${lowerFirst(zl)} as an instrument, each unit of ${lowerFirst(xl)} changed ${lowerFirst(lab)} by ${fmt(t.B, d)} (95% CI ${fmt(t.lo, d)} to ${fmt(t.hi, d)}, P value ${pTxt(t.p)})${m.ols ? `, against ${fmt(m.ols.B, d)} in ordinary regression` : ''}.${weak ? ' The instrument was weak (first-stage F < 10), so the estimate is unreliable.' : ''}`, figures: [], meta: { m } };
  }
  // binary items of the rows (1 = the positive value or a yes-like value)
  const binItems = (a, rows) => { const rc = a.predictors || []; return rows.map(r => rc.map(c => { const v = toCat(r[c]); if (v === null) return NaN; const n = toNum(v); return isPos(v, a.positive) || (!a.positive && n === 1) ? 1 : (n === 0 || !isPos(v, a.positive)) ? 0 : NaN; })); };
  // latent class analysis: 1 to 4 classes compared by BIC; item probabilities of the chosen model
  function lcaSection(a, cfg, rows, alpha, d, used) {
    const rc = a.predictors || []; if (rc.length < 3) return null; const M = binItems(a, rows).filter(r => r.some(isFinite)); if (M.length < 20) return null;
    const fits = [1, 2, 3, 4].filter(K => (K - 1 + K * rc.length) < M.length / 3).map(K => S.lca(M, K)); if (fits.length < 2) return null; used.add('lca');
    const best = a.k ? fits.find(f => f.K === +a.k) || fits[0] : fits.reduce((p, q) => q.bic < p.bic ? q : p);
    return [{ kind: 'lca', title: `Latent class analysis of ${rc.length} yes/no items: model fit`, head: ['Classes', 'Log-likelihood', 'AIC', 'BIC', 'Entropy', 'Smallest class'],
      rows: fits.map(f => [{ t: [String(f.K)], b: f === best }, { t: [fmt(f.ll, 1)] }, { t: [fmt(f.aic, 1)] }, { t: [fmt(f.bic, 1)] }, { t: [f.K > 1 ? fmt(f.entropy, 2) : '—'] }, { t: [`${fmt(100 * Math.min(...f.pi), 1)}%`] }]),
      footnote: `Expectation-maximisation with 20 random starts; ${a.k ? 'the chosen' : 'the lowest-BIC'} model in bold; entropy near 1 = clear class separation; AIC: Akaike and BIC: Bayesian information criteria.`,
      comment: `${best.K === 1 ? 'A single class fitted best: the patients did not separate into distinct profiles.' : `A ${best.K}-class model fitted best (BIC = ${fmt(best.bic, 1)}, entropy ${fmt(best.entropy, 2)}), with classes of ${listJoin(best.pi.map(p => fmt(100 * p, 1) + '%'))} of the patients.`}`, figures: [], meta: { fits } },
      ...(best.K > 1 ? [{ kind: 'lca2', title: `Item probabilities of the ${best.K} latent classes`, head: ['', ...best.pi.map((p, k) => `Class ${k + 1} (${fmt(100 * p, 1)}%)`)],
        rows: rc.map((c, j) => [{ t: [columnLabel(cfg, c)], b: true }, ...best.theta.map(th => ({ t: [`${fmt(100 * th[j], 1)}%`] }))]), footnote: 'Values: probability of a positive answer in each class.',
        comment: `Class 1 was marked by ${listJoin(rc.filter((_, j) => best.theta[0][j] >= 0.5).map(c => lowerFirst(plain(columnLabel(cfg, c)))).slice(0, 4)) || 'low probabilities on every item'}.`, figures: [], meta: {} }] : [])];
  }
  // k-means cluster analysis of standardised numeric variables; the number of clusters by the silhouette width
  function kmeansSection(a, cfg, rows, alpha, d, used) {
    const rc = (a.predictors || []).filter(c => columnKind(cfg, rows, c) === 'numeric'); if (rc.length < 2) return null;
    const rs = rows.filter(r => rc.every(c => isFinite(toNum(r[c])))); if (rs.length < 10) return null;
    const raw = rs.map(r => rc.map(c => toNum(r[c]))), mu = rc.map((_, j) => S.mean(raw.map(x => x[j]))), sg = rc.map((_, j) => S.sd(raw.map(x => x[j])) || 1), Z = raw.map(x => x.map((v, j) => (v - mu[j]) / sg[j]));
    const ks = a.k ? [+a.k] : [2, 3, 4, 5, 6].filter(k => k < rs.length / 3), fits = ks.map(k => S.kmeans(Z, k)); if (!fits.length) return null;
    const best = fits.reduce((p, q) => q.silhouette > p.silhouette ? q : p); used.add('kmeans');
    const rowsT = rc.map((c, j) => { const by = Array.from({ length: best.k }, (_, q) => raw.filter((_, i) => best.labels[i] === q).map(x => x[j])), an = S.anova(by);
      return [{ t: [columnLabel(cfg, c)], b: true }, ...by.map(v => ({ t: [`${fmt(S.mean(v), d)} ± ${fmt(S.sd(v), d)}`] })), { t: [an ? fmtP(an.p, alpha) : ''] }]; });
    return { kind: 'kmeans', title: `K-means cluster analysis of ${rc.length} variables: ${best.k} clusters`, head: ['', ...best.sizes.map((s2, q) => `Cluster ${q + 1} (n=${s2})`), 'P value'], rows: rowsT,
      footnote: `Variables standardised (z scores); k-means with 20 k-means++ starts; ${a.k ? 'k chosen by the user' : `k from 2 to ${Math.max(...ks)} chosen by the mean silhouette width (${fits.map(f => `k=${f.k}: ${fmt(f.silhouette, 2)}`).join(', ')})`}; values: mean ± SD; P value: one-way ANOVA (descriptive, since the clusters were formed from these variables).`,
      comment: `The patients formed ${best.k} clusters (mean silhouette width ${fmt(best.silhouette, 2)}, ${best.silhouette >= 0.5 ? 'a clear' : best.silhouette >= 0.25 ? 'a moderate' : 'a weak'} structure) of ${listJoin(best.sizes.map(String))} patients.`,
      figures: rc.length >= 2 ? [{ sig: true, caption: `Clusters of the patients by ${lowerFirst(plain(columnLabel(cfg, rc[0])))} and ${lowerFirst(plain(columnLabel(cfg, rc[1])))}`, spec: { type: 'xy', xLabel: columnLabel(cfg, rc[0]), yLabel: columnLabel(cfg, rc[1]), series: Array.from({ length: best.k }, (_, q) => ({ name: `Cluster ${q + 1}`, x: raw.filter((_, i) => best.labels[i] === q).map(x => x[0]), y: raw.filter((_, i) => best.labels[i] === q).map(x => x[1]), points: true, alpha: 0.7 })) } }] : [], meta: { best } };
  }
  // exploratory factor analysis of questionnaire items
  function efaSection(a, cfg, rows, alpha, d, used) {
    const rc = (a.predictors || []).filter(c => columnKind(cfg, rows, c) === 'numeric'); if (rc.length < 4) return null;
    const rs = rows.filter(r => rc.every(c => isFinite(toNum(r[c])))); if (rs.length < 2 * rc.length) return null;
    const m = S.efa(rs.map(r => rc.map(c => toNum(r[c]))), a.nf ? +a.nf : 0, a.rotation || 'varimax'); if (!m) return null; used.add('efa');
    const nf = m.nf, cut = 0.4;
    return { kind: 'efa', title: `Exploratory factor analysis of ${rc.length} items: ${nf} factor${nf > 1 ? 's' : ''}`, head: ['', ...Array.from({ length: nf }, (_, f) => `Factor ${f + 1}`), 'Communality'],
      rows: rc.map((c, i) => [{ t: [columnLabel(cfg, c)], b: true }, ...m.loadings[i].map(v => ({ t: [fmt(v, 2)], b: Math.abs(v) >= cut })), { t: [fmt(m.communality[i], 2)] }])
        .concat([[{ t: ['Variance explained'], b: true }, ...m.ss.map(v => ({ t: [`${fmt(100 * v / rc.length, 1)}%`] })), { t: [`${fmt(100 * S.sum(m.ss) / rc.length, 1)}%`] }]]),
      footnote: `Principal axis factoring (iterated to the minimum residual solution) with ${nf > 1 ? (a.rotation === 'promax' ? 'promax (oblique, κ = 4)' : 'varimax (orthogonal, Kaiser normalisation)') + ' rotation' : 'no rotation'}; ${a.nf ? 'number of factors set by the user' : 'number of factors by parallel analysis (95th percentile of 100 random data sets)'}; loadings ≥ ${cut} in bold; KMO = ${fmt(m.kmo, 3)}; Bartlett's test χ²(${m.bartlett.df}) = ${fmt(m.bartlett.chi, 1)}, P ${pTxt(m.bartlett.p)}.`,
      comment: `The items were suitable for factor analysis (KMO = ${fmt(m.kmo, 2)}${m.kmo < 0.6 ? ', mediocre' : ''}; Bartlett's test P value ${pTxt(m.bartlett.p)}). ${nf} factor${nf > 1 ? 's' : ''} explained ${fmt(100 * S.sum(m.ss) / rc.length, 1)}% of the item variance${nf > 1 ? `: ${Array.from({ length: nf }, (_, f) => `factor ${f + 1} was loaded by ${listJoin(rc.filter((_, i) => Math.abs(m.loadings[i][f]) >= cut).map(c => lowerFirst(plain(columnLabel(cfg, c))))) || 'no item above ' + cut}`).join('; ')}` : ''}.`,
      figures: [{ sig: true, caption: 'Scree plot with parallel analysis', spec: { type: 'xy', xLabel: 'Factor number', yLabel: 'Eigenvalue', hline: 1, series: [{ name: 'Observed', x: m.eigen.map((_, i) => i + 1), y: m.eigen, points: true, line: true, size: 9 }, ...(m.parallel ? [{ name: 'Random data (95th percentile)', x: m.parallel.map((_, i) => i + 1), y: m.parallel, dash: true }] : [])] } }], meta: { m } };
  }
  // dichotomous Rasch model
  function raschSection(a, cfg, rows, alpha, d, used) {
    const rc = a.predictors || []; if (rc.length < 3) return null; const m = S.rasch(binItems(a, rows)); if (!m) return null; used.add('rasch');
    const misfit = rc.filter((_, j) => m.fit[j].infit > 1.3 || m.fit[j].infit < 0.7 || m.fit[j].outfit > 1.3 || m.fit[j].outfit < 0.7), ord = rc.map((_, j) => j).sort((p, q) => m.b[q] - m.b[p]);
    return { kind: 'rasch', title: `Rasch analysis of ${rc.length} yes/no items`, head: ['Item', 'Difficulty (logits) ± SE', 'Infit MNSQ', 'Outfit MNSQ'],
      rows: ord.map(j => [{ t: [columnLabel(cfg, rc[j])], b: true }, { t: [`${fmt(m.b[j], 2)} ± ${fmt(m.se[j], 2)}`] }, { t: [fmt(m.fit[j].infit, 2)], b: m.fit[j].infit > 1.3 || m.fit[j].infit < 0.7 }, { t: [fmt(m.fit[j].outfit, 2)], b: m.fit[j].outfit > 1.3 || m.fit[j].outfit < 0.7 }]),
      footnote: `Conditional maximum likelihood (difficulties sum to zero; higher = fewer positive answers); n=${m.n} patients with non-extreme scores (${m.nExtreme} with all or none positive left out); MNSQ: mean-square fit, 0.7 to 1.3 acceptable (outside in bold).`,
      comment: `The hardest item was ${lowerFirst(plain(columnLabel(cfg, rc[ord[0]])))} (${fmt(m.b[ord[0]], 2)} logits) and the easiest ${lowerFirst(plain(columnLabel(cfg, rc[ord[ord.length - 1]])))} (${fmt(m.b[ord[ord.length - 1]], 2)} logits). ${misfit.length ? `${listJoin(misfit.map(c => lowerFirst(plain(columnLabel(cfg, c)))))} did not fit the Rasch model well.` : 'Every item fitted the Rasch model (mean-squares 0.7 to 1.3).'}`, figures: [], meta: { m } };
  }
  // sample size calculator (needs no data)
  function ssizeSection(a, cfg, rows, alpha0, d, used) {
    const al = parseFloat(a.alpha) > 0 ? parseFloat(a.alpha) : 0.05, pw = (parseFloat(a.power) > 0 ? parseFloat(a.power) : 80) / 100, drop = (parseFloat(a.dropout) || 0) / 100, P = k => parseFloat(a[k]);
    let n, what, per = true, extra = '';
    switch (a.design || 'means') {
      case 'means': n = S.nTwoMeans(P('diff'), P('sd'), al, pw); what = `a difference of ${a.diff} in means (SD ${a.sd}) between two groups`; break;
      case 'props': n = S.nTwoProps(P('p1') / 100, P('p2') / 100, al, pw); what = `${a.p1}% vs ${a.p2}% between two groups`; break;
      case 'paired': n = S.nPairedMean(P('diff'), P('sd'), al, pw); per = false; what = `a mean paired difference of ${a.diff} (SD of the differences ${a.sd})`; break;
      case 'survival': { const r = S.nSurvival(P('hr'), P('pevent') / 100, al, pw); n = r.n; per = false; extra = `${r.events} events needed; `; what = `a hazard ratio of ${a.hr} with ${a.pevent}% of patients having the event`; break; }
      case 'corr': n = S.nCorrelation(P('r'), al, pw); per = false; what = `a correlation coefficient of ${a.r}`; break;
      case 'oneprop': n = S.nOneProp(P('p1') / 100, P('margin') / 100, al); per = false; what = `a proportion of about ${a.p1}% estimated within ±${a.margin} percentage points`; break;
      default: return null;
    }
    if (typeof n === 'object' && n) n = n.n1 || n.n || n.perGroup; if (!(n > 0) || !isFinite(n)) return null; used.add('ssize');
    const tot = per ? 2 * n : n, adj = drop > 0 ? Math.ceil(tot / (1 - drop)) : tot;
    return { kind: 'ssize', title: 'Sample size calculation', head: ['', 'Value'],
      rows: [[{ t: ['Design'], b: true }, { t: [what] }], [{ t: ['Significance level (two-sided) / power'], b: true }, { t: [`${al} / ${fmt(100 * pw, 0)}%`] }], [{ t: [per ? 'Patients per group' : 'Patients'], b: true }, { t: [`${extra}${n}`] }], [{ t: ['Total, allowing for drop-out'], b: true }, { t: [`${adj}${drop > 0 ? ` (${fmt(100 * drop, 0)}% drop-out)` : ''}`] }]],
      footnote: { means: 'Two-sample t-test (noncentral t)', props: 'Two-proportion z-test', paired: 'Paired t-test (noncentral t)', survival: "Log-rank test (Schoenfeld's formula, equal allocation)", corr: "Fisher's z transformation", oneprop: 'Normal approximation of a 95% confidence interval' }[a.design || 'means'] + '.',
      comment: `To detect ${what} with ${fmt(100 * pw, 0)}% power at a two-sided significance level of ${al}, ${per ? `${n} patients per group (${tot} in total)` : `${n} patients`} ${per || n > 1 ? 'were' : 'was'} required${drop > 0 ? `, ${adj} after allowing for ${fmt(100 * drop, 0)}% drop-out` : ''}.`, figures: [], meta: { n, adj } };
  }
  // cost-effectiveness of the second study group against the first: ICER, bootstrap CE plane and acceptability curve
  function icerSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G; if (gl.length !== 2 || !a.second) return null; const bin = columnKind(cfg, rows, a.second) !== 'numeric';
    const eOf = r => bin ? (toCat(r[a.second]) === null ? NaN : +isPos(toCat(r[a.second]), a.positive)) : toNum(r[a.second]);
    const pick = g => rows.filter(r => groupOf(cfg, r) === g && isFinite(toNum(r[a.outcome])) && isFinite(eOf(r)));
    const R0 = pick(groups[0]), R1 = pick(groups[1]); if (R0.length < 5 || R1.length < 5) return null;
    const wtpMax = parseFloat(a.wtp) > 0 ? parseFloat(a.wtp) * 3 : NaN;
    const base = S.icer(R0.map(r => toNum(r[a.outcome])), R0.map(eOf), R1.map(r => toNum(r[a.outcome])), R1.map(eOf));
    const top = isFinite(wtpMax) ? wtpMax : Math.max(1, Math.abs(base.icer) * 3 || 1), grid = Array.from({ length: 41 }, (_, i) => top * i / 40);
    const m = S.icer(R0.map(r => toNum(r[a.outcome])), R0.map(eOf), R1.map(r => toNum(r[a.outcome])), R1.map(eOf), grid); used.add('icer');
    const el = bin ? `${lowerFirst(a.positive || 'event')} (proportion)` : lowerFirst(plain(columnLabel(cfg, a.second))), at = parseFloat(a.wtp) > 0 ? m.ceac.reduce((p, q) => Math.abs(q.wtp - parseFloat(a.wtp)) < Math.abs(p.wtp - parseFloat(a.wtp)) ? q : p) : null;
    const dom = m.dE > 0 && m.dC < 0 ? 'dominant (more effective and cheaper)' : m.dE < 0 && m.dC > 0 ? 'dominated (less effective and more costly)' : null;
    return { kind: 'icer', title: `Cost-effectiveness of ${gl[1]} vs ${gl[0]}`, head: ['', 'Value (95% CI)'],
      rows: [[{ t: ['Incremental cost'], b: true }, { t: [ci2(m.dC, m.ciC.lo, m.ciC.hi, d)] }], [{ t: [`Incremental effect (${el})`], b: true }, { t: [ci2(m.dE, m.ciE.lo, m.ciE.hi, 3)] }],
        [{ t: ['ICER (cost per unit of effect)'], b: true }, { t: [dom ? dom : fmt(m.icer, d)] }], ...(at ? [[{ t: [`Probability cost-effective at ${a.wtp} per unit`], b: true }, { t: [`${fmt(100 * at.p, 1)}% (net monetary benefit ${fmt(at.nmb, d)})`] }]] : []),
        [{ t: ['Bootstrap replicates: more effective and cheaper / more costly'], b: true }, { t: [`${fmt(100 * m.quadrant.se, 1)}% / ${fmt(100 * m.quadrant.ne, 1)}%`] }]],
      footnote: `ICER: Incremental cost-effectiveness ratio = Δcost / Δeffect; 95% CI from 2,000 bootstrap resamples within each group; costs from ${columnLabel(cfg, a.outcome)}.`,
      comment: `${cap(gl[1])} cost ${fmt(Math.abs(m.dC), d)} ${m.dC >= 0 ? 'more' : 'less'} per patient and gave ${fmt(Math.abs(m.dE), 3)} ${m.dE >= 0 ? 'more' : 'less'} ${el}, ${dom ? `so it was ${dom}` : `an ICER of ${fmt(m.icer, d)} per unit of effect`}${at ? `; at a willingness to pay of ${a.wtp}, the probability that it is cost-effective was ${fmt(100 * at.p, 1)}%` : ''}.`,
      figures: [{ sig: true, caption: 'Cost-effectiveness plane (bootstrap replicates)', spec: { type: 'xy', hline: 0, vline: 0, xLabel: `Incremental effect (${el})`, yLabel: 'Incremental cost', legend: false, series: [{ x: m.boot.map(b => b[1]), y: m.boot.map(b => b[0]), points: true, size: 4, alpha: 0.35 }] } },
        { sig: true, caption: 'Cost-effectiveness acceptability curve', spec: { type: 'xy', ymin: 0, ymax: 1, xLabel: 'Willingness to pay per unit of effect', yLabel: 'Probability cost-effective', legend: false, series: [{ x: m.ceac.map(q => q.wtp), y: m.ceac.map(q => q.p) }] } }], meta: { m: { ...m, boot: undefined } } };
  }
  // Bayesian logistic regression with normal priors on the log odds ratios (Laplace approximation)
  function bayeslogitSection(a, cfg, rows, alpha, d, used) {
    const D = design(a, cfg, rows, r => toCat(r[a.outcome]) !== null); if (!D.preds.length || D.rs.length < 10) return null;
    const y = D.rs.map(r => +(toCat(r[a.outcome]) === a.positive)); if (!y.some(Boolean) || y.every(Boolean)) return null;
    const sdv = parseFloat(a.priorSd) > 0 ? parseFloat(a.priorSd) : 2.5, pm = parseFloat(a.priorOr) > 0 ? Math.log(parseFloat(a.priorOr)) : 0;
    const m = S.bayesLogistic(D.X, y, sdv, pm); if (!m) return null; used.add('bayeslogit'); const what = eventName(cfg, a);
    const strong = D.labels.map((l, i) => [l, m.terms[i + 1]]).filter(([, t]) => t.pPos >= 0.975 || t.pPos <= 0.025);
    return { kind: 'bayeslogit', title: `Bayesian logistic regression for ${what}`, head: ['', 'Posterior OR (95% CrI)', 'P(OR > 1)'],
      rows: D.labels.map((l, i) => [{ t: [l], b: true }, { t: [`${fmt(m.terms[i + 1].or, 2)} (${fmt(m.terms[i + 1].lo, 2)}-${fmt(m.terms[i + 1].hi, 2)})`] }, { t: [`${fmt(100 * m.terms[i + 1].pPos, 1)}%`], b: m.terms[i + 1].pPos >= 0.975 || m.terms[i + 1].pPos <= 0.025 }]),
      footnote: `Prior: log OR ~ Normal(${fmt(pm, 2)}, ${sdv}²) for each predictor (OR ${fmt(Math.exp(pm), 2)}, 95% prior range ${fmt(Math.exp(pm - 1.96 * sdv), 2)} to ${fmt(Math.exp(pm + 1.96 * sdv), 2)}), flat prior on the intercept; posterior mode with a normal (Laplace) approximation; CrI: Credible interval; n=${m.n}, ${y.filter(Boolean).length} events.`,
      comment: strong.length ? `${listJoin(strong.map(([l, t]) => `${lowerFirst(plain(l))} (posterior OR = ${fmt(t.or, 2)}, 95% CrI ${fmt(t.lo, 2)}-${fmt(t.hi, 2)}, probability of OR > 1 ${fmt(100 * t.pPos, 1)}%)`))} ${strong.length > 1 ? 'were' : 'was'} credibly associated with ${what}.` : `No predictor had a 95% credible interval excluding OR = 1 for ${what}.`, figures: [], meta: { m } };
  }
  // LASSO: variable selection with a cross-validated penalty
  function lassoSection(a, cfg, rows, alpha, d, used) {
    const bin = columnKind(cfg, rows, a.outcome) !== 'numeric', D = design(a, cfg, rows, r => bin ? toCat(r[a.outcome]) !== null : isFinite(toNum(r[a.outcome]))); if (D.labels.length < 2 || D.rs.length < 20) return null;
    const y = D.rs.map(r => bin ? +(toCat(r[a.outcome]) === a.positive) : toNum(r[a.outcome])); if (bin && (!y.some(Boolean) || y.every(Boolean))) return null;
    const m = S.lasso(D.X, y, bin ? 'binomial' : 'gaussian'); used.add('lasso'); const use1se = a.rule !== 'min', k = use1se ? m.k1se : m.kMin, coef = use1se ? m.coef1se : m.coefMin;
    const kept = D.labels.filter((_, j) => Math.abs(m.path[k][j + 1]) > 1e-10), lab = bin ? eventName(cfg, a) : lowerFirst(plain(columnLabel(cfg, a.outcome)));
    return { kind: 'lasso', title: `LASSO ${bin ? 'logistic' : 'linear'} regression for ${lab}: selected predictors`, head: ['', bin ? 'OR (shrunken)' : 'B (shrunken)', 'Selected'],
      rows: D.labels.map((l, j) => [{ t: [l], b: Math.abs(m.path[k][j + 1]) > 1e-10 }, { t: [Math.abs(m.path[k][j + 1]) > 1e-10 ? fmt(bin ? Math.exp(coef[j + 1]) : coef[j + 1], bin ? 2 : d) : '—'] }, { t: [Math.abs(m.path[k][j + 1]) > 1e-10 ? 'Yes' : 'No'] }]),
      footnote: `Predictors standardised; penalty λ = ${fmt(m.lambdas[k], 4)} chosen by 10-fold cross-validation (${use1se ? 'largest λ within one standard error of the minimum' : 'minimum'} ${bin ? 'deviance' : 'mean squared error'}); coefficients are shrunk towards zero and have no P values; n=${m.n}.`,
      comment: `LASSO kept ${kept.length} of ${D.labels.length} candidate predictors of ${lab}${kept.length ? `: ${listJoin(kept.map(l => lowerFirst(plain(l))))}` : ''}.`,
      figures: [{ sig: true, caption: 'LASSO coefficient paths (standardised predictors)', spec: { type: 'xy', vline: Math.log10(m.lambdas[k]), hline: 0, xLabel: 'log10(λ)', yLabel: 'Standardised coefficient', series: D.labels.map((l, j) => ({ name: plain(l), x: m.lambdas.map(v => Math.log10(v)), y: m.path.map(b => b[j + 1]) })) } },
        { sig: true, caption: 'Cross-validation of the LASSO penalty', spec: { type: 'xy', vline: Math.log10(m.lambdas[k]), xLabel: 'log10(λ)', yLabel: bin ? 'Deviance' : 'Mean squared error', legend: false, series: [{ x: m.lambdas.map(v => Math.log10(v)), y: m.cv, points: true, line: true, size: 6 }] } }], meta: { kept } };
  }
  // confirmatory factor analysis: the model as lines "Factor =~ item1 + item2 + item3" (column names), or one factor of the ticked items
  function cfaSection(a, cfg, rows, alpha, d, used) {
    const cols = (a.predictors || []).filter(c => columnKind(cfg, rows, c) === 'numeric'); let fac = [];
    String(a.model || '').split(/\n|;/).forEach(line => { const m = /^\s*([^=]+?)\s*=~\s*(.+)$/.exec(line); if (!m) return; const items = m[2].split('+').map(x => x.trim()).filter(Boolean).map(x => cols.find(c => c === x || plain(columnLabel(cfg, c)) === x) || x); fac.push({ name: m[1].trim(), items }); });
    if (!fac.length) fac = [{ name: 'Factor 1', items: cols }];
    const all = [...new Set(fac.flatMap(f => f.items))].filter(c => rows.some(r => isFinite(toNum(r[c])))); if (all.length < 3) return null;
    fac = fac.map(f => ({ ...f, items: f.items.filter(c => all.includes(c)) })).filter(f => f.items.length); if (fac.some(f => f.items.length < 2) && fac.length > 1) return null;
    const rs = rows.filter(r => all.every(c => isFinite(toNum(r[c])))); if (rs.length < Math.max(30, 2 * all.length)) return null;
    const m = S.cfa(rs.map(r => all.map(c => toNum(r[c]))), fac.map(f => f.items.map(c => all.indexOf(c)))); if (!m || m.df < 0) return null; used.add('cfa');
    const L = c => plain(columnLabel(cfg, c)), good = [m.cfi >= 0.95, m.tli >= 0.95, m.rmsea <= 0.06, m.srmr <= 0.08], acc = [m.cfi >= 0.90, m.tli >= 0.90, m.rmsea <= 0.08, m.srmr <= 0.10];
    const verdict = good.every(Boolean) ? 'good' : acc.every(Boolean) ? 'acceptable' : 'poor';
    const fit = { kind: 'cfa', title: `Confirmatory factor analysis: fit of the ${fac.length}-factor model (${all.length} items)`, head: ['Index', 'Value', 'Good fit'],
      rows: [[{ t: ['χ² (df), P value'], b: true }, { t: [`${fmt(m.chi, 2)} (${m.df}), P ${pTxt(m.pChi)}`] }, { t: ['P > 0.05 (sensitive to n)'] }], [{ t: ['CFI'], b: true }, { t: [fmt(m.cfi, 3)] }, { t: ['≥ 0.95'] }], [{ t: ['TLI'], b: true }, { t: [fmt(m.tli, 3)] }, { t: ['≥ 0.95'] }],
        [{ t: ['RMSEA (90% CI)'], b: true }, { t: [`${fmt(m.rmsea, 3)} (${fmt(m.rmseaLo, 3)} to ${fmt(m.rmseaHi, 3)})`] }, { t: ['≤ 0.06'] }], [{ t: ['SRMR'], b: true }, { t: [fmt(m.srmr, 3)] }, { t: ['≤ 0.08'] }], [{ t: ['AIC / BIC'], b: true }, { t: [`${fmt(m.aic, 1)} / ${fmt(m.bic, 1)}`] }, { t: ['lower is better'] }]],
      footnote: `Maximum likelihood, factor variances fixed at 1 (correlated factors), n=${m.N} patients with every item; cut-offs of Hu and Bentler (1999); CFI: Comparative fit index, TLI: Tucker-Lewis index, RMSEA: Root mean square error of approximation, SRMR: Standardised root mean square residual${m.heywood ? '; ⚠ a negative residual variance (Heywood case): the model is misspecified or the sample too small' : ''}.`,
      comment: `The ${fac.length}-factor model had ${verdict} fit (χ²(${m.df}) = ${fmt(m.chi, 2)}, P value ${pTxt(m.pChi)}, CFI = ${fmt(m.cfi, 3)}, TLI = ${fmt(m.tli, 3)}, RMSEA = ${fmt(m.rmsea, 3)} [90% CI ${fmt(m.rmseaLo, 3)} to ${fmt(m.rmseaHi, 3)}], SRMR = ${fmt(m.srmr, 3)}).${m.resid[0] && Math.abs(m.resid[0].r) >= 0.1 ? ` The largest misfit was between ${L(all[m.resid[0].a])} and ${L(all[m.resid[0].b])} (residual correlation ${fmt(m.resid[0].r, 2)}).` : ''}`, figures: [], meta: { m } };
    const weak = m.load.filter(x => x.std < 0.5);
    const load = { kind: 'cfa2', title: 'Confirmatory factor analysis: factor loadings and reliability', head: ['Factor', 'Item', 'Loading (SE)', 'Standardised loading', 'P value'],
      rows: fac.flatMap((f, j) => { const ls = m.load.filter(x => x.factor === j); return ls.map((x, k) => [...(k ? [] : [{ t: [`${f.name} (CR ${fmt(m.rel[j].cr, 2)}, AVE ${fmt(m.rel[j].ave, 2)})`], b: true, rs: ls.length }]), { t: [L(all[x.item])] }, { t: [`${fmt(x.est, 3)} (${fmt(x.se, 3)})`] }, { t: [fmt(x.std, 3)], b: x.std >= 0.7 }, { t: [fmtP(x.p, alpha)] }]); })
        .concat(m.corr.map(c => [{ t: [`${fac[c.a].name} ↔ ${fac[c.b].name}`], b: true }, { t: ['correlation'] }, { t: [`${fmt(c.est, 3)} (${fmt(c.se, 3)})`] }, { t: [Math.abs(c.est) >= 0.85 ? 'high (≥ 0.85)' : ''] }, { t: [fmtP(c.p, alpha)] }])),
      footnote: 'Standardised loadings ≥ 0.70 in bold; CR: Composite reliability (≥ 0.70 good); AVE: Average variance extracted (≥ 0.50 convergent validity); discriminant validity when √AVE of each factor exceeds its correlations with the other factors (Fornell-Larcker).',
      comment: `${weak.length ? `${listJoin(weak.map(x => L(all[x.item])))} loaded weakly (standardised loading < 0.50). ` : 'Every item loaded at least moderately on its factor (standardised loadings ≥ 0.50). '}Composite reliability was ${listJoin(fac.map((f, j) => `${fmt(m.rel[j].cr, 2)} for ${f.name}`))}.${m.corr.some(c => Math.abs(c.est) > Math.sqrt(Math.min(m.rel[c.a].ave, m.rel[c.b].ave))) ? ' Some factor correlations exceeded the square root of the AVE, questioning discriminant validity.' : ''}`, figures: [], meta: {} };
    return [fit, load];
  }
  /* ---------- Stage A analyses: SEM, measurement invariance, GAM, joint model, mixed ANOVA table, win ratio, NRI, Bayes factors ---------- */
  // model lines: "F =~ a + b + c" (factor), "Y ~ X + M" (paths); every other column named in a path is an observed variable
  function parseModel(text, cols, cfg) { const find = x => cols.find(c => c === x || plain(columnLabel(cfg, c)) === x) || null, factors = [], paths = [];
    String(text || '').split(/\n|;/).forEach(line => { let m = /^\s*([^=~]+?)\s*=~\s*(.+)$/.exec(line); if (m) { factors.push({ name: m[1].trim(), items: m[2].split('+').map(x => find(x.trim())).filter(Boolean) }); return; }
      m = /^\s*([^~]+?)\s*~\s*(.+)$/.exec(line); if (m) m[2].split('+').map(x => x.trim()).filter(Boolean).forEach(fr => paths.push([m[1].trim(), fr])); });
    const fn = new Set(factors.map(f => f.name)), obs = [...new Set(paths.flat())].filter(n => !fn.has(n)).map(n => ({ name: n, col: find(n) })).filter(o => o.col);
    return { factors: factors.filter(f => f.items.length), paths: paths.filter(([a, b]) => (fn.has(a) || obs.some(o => o.name === a)) && (fn.has(b) || obs.some(o => o.name === b))), observed: obs }; }
  const fitRows = m => [[{ t: ['χ² (df), P value'], b: true }, { t: [`${fmt(m.chi, 2)} (${m.df}), P ${pTxt(m.pChi)}`] }, { t: ['P > 0.05'] }], [{ t: ['CFI / TLI'], b: true }, { t: [`${fmt(m.cfi, 3)} / ${fmt(m.tli, 3)}`] }, { t: ['≥ 0.95'] }],
    [{ t: ['RMSEA (90% CI)'], b: true }, { t: [`${fmt(m.rmsea, 3)} (${fmt(m.rmseaLo, 3)} to ${fmt(m.rmseaHi, 3)})`] }, { t: ['≤ 0.06'] }], [{ t: ['SRMR'], b: true }, { t: [fmt(m.srmr, 3)] }, { t: ['≤ 0.08'] }]];
  const fitWord = m => m.cfi >= 0.95 && m.rmsea <= 0.06 && m.srmr <= 0.08 ? 'good' : m.cfi >= 0.90 && m.rmsea <= 0.08 && m.srmr <= 0.10 ? 'acceptable' : 'poor';
  function semSection(a, cfg, rows, alpha, d, used) {
    const cols = (a.predictors || []).filter(c => columnKind(cfg, rows, c) === 'numeric'), spec = parseModel(a.model, cols, cfg); if (!spec.paths.length) return null;
    const all = [...new Set([...spec.factors.flatMap(f => f.items), ...spec.observed.map(o => o.col)])], rs = rows.filter(r => all.every(c => isFinite(toNum(r[c])))); if (rs.length < Math.max(30, 2 * all.length)) return null;
    const X = rs.map(r => all.map(c => toNum(r[c]))), m = S.sem(X, { factors: spec.factors.map(f => ({ name: f.name, items: f.items.map(c => all.indexOf(c)) })), observed: spec.observed.map(o => ({ name: o.name, col: all.indexOf(o.col) })), paths: spec.paths });
    if (!m) return null; used.add('sem'); const N = n => spec.observed.find(o => o.name === n) ? plain(columnLabel(cfg, spec.observed.find(o => o.name === n).col)) : n, sig = m.paths.filter(x => x.p <= alpha);
    const out = [{ kind: 'sem', title: `Structural equation model: paths${spec.factors.length ? ' between the latent factors and observed variables' : ''}`, head: ['Path', 'B (SE)', 'β (standardised)', 'P value'],
      rows: [...m.paths.map(x => [{ t: [`${N(x.from)} → ${N(x.to)}`], b: true }, { t: [`${fmt(x.est, 3)} (${fmt(x.se, 3)})`] }, { t: [fmt(x.std, 3)], b: x.p <= alpha }, { t: [fmtP(x.p, alpha)] }]),
        ...m.indirect.map(x => [{ t: [`Indirect: ${N(x.from)} → ${N(x.via)} → ${N(x.to)}`], b: true }, { t: [`${fmt(x.est, 3)} (${fmt(x.se, 3)})`] }, { t: [fmt(x.std, 3)] }, { t: [fmtP(x.p, alpha)] }]),
        ...m.r2.map(x => [{ t: [`R² of ${N(x.name)}`], b: true }, { t: [fmt(x.r2, 3)], span: 3 }]), ...(m.df > 0 ? fitRows(m).map(r => [r[0], { ...r[1], span: 3 }]) : [[{ t: ['Model fit'], b: true }, { t: ['saturated (df = 0)'], span: 3 }]])],
      footnote: `Maximum likelihood; latent factor (residual) variances fixed at 1; β: standardised coefficient; indirect effects: product of the two paths with delta-method SEs; n=${m.N}; fit cut-offs of Hu and Bentler (1999).`,
      comment: `${m.df > 0 ? `The model had ${fitWord(m)} fit (CFI = ${fmt(m.cfi, 3)}, RMSEA = ${fmt(m.rmsea, 3)}, SRMR = ${fmt(m.srmr, 3)}).` : 'The model was saturated (df = 0), so its fit cannot be tested.'} ${sig.length ? `${listJoin(sig.map(x => `${N(x.from)} predicted ${N(x.to)} (β = ${fmt(x.std, 2)}, P value ${pTxt(x.p)})`))}.` : 'No path was significant.'}${m.indirect.length ? ` ${listJoin(m.indirect.map(x => `The indirect effect of ${N(x.from)} on ${N(x.to)} through ${N(x.via)} was ${x.p <= alpha ? 'significant' : 'not significant'} (${fmt(x.est, 3)}, 95% CI ${fmt(x.lo, 3)} to ${fmt(x.hi, 3)})`))}.` : ''}`, figures: [], meta: { m } }];
    if (m.loads.length) out.push({ kind: 'sem2', title: 'Structural equation model: measurement part (factor loadings)', head: ['Factor', 'Item', 'Loading (SE)', 'Standardised'], rows: m.loads.map(x => [{ t: [x.factor], b: true }, { t: [plain(columnLabel(cfg, all[x.item]))] }, { t: [`${fmt(x.est, 3)} (${fmt(x.se, 3)})`] }, { t: [fmt(x.std, 3)], b: x.std >= 0.7 }]), footnote: 'Standardised loadings ≥ 0.70 in bold.', comment: '', figures: [], meta: {} });
    return out;
  }
  function invarianceSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, gcol = a.second || null, levels = gcol ? levelsOf(cfg, rows, gcol) : groups; if (levels.length < 2) return null;
    const cols = (a.predictors || []).filter(c => columnKind(cfg, rows, c) === 'numeric'), spec = parseModel(a.model, cols, cfg), facs = spec.factors.length ? spec.factors : [{ name: 'Factor 1', items: cols }];
    const all = [...new Set(facs.flatMap(f => f.items))]; if (all.length < 3) return null; const gOf = r => gcol ? toCat(r[gcol]) : groupOf(cfg, r);
    const Xs = levels.map(l => rows.filter(r => gOf(r) === l && all.every(c => isFinite(toNum(r[c])))).map(r => all.map(c => toNum(r[c])))); if (Xs.some(x => x.length < Math.max(20, all.length + 2))) return null;
    const inv = S.invariance(Xs, facs.map(f => f.items.map(c => all.indexOf(c)))); if (inv.levels.length < 2) return null; used.add('invariance');
    const L = { configural: 'Configural (same structure)', metric: 'Metric (equal loadings)', scalar: 'Scalar (equal loadings and intercepts)' }, held = inv.levels.filter((x, i) => i && x.p > 0.05 && Math.abs(x.dcfi) <= 0.01);
    const lastOk = inv.levels.reduce((t, x, i) => i === 0 ? x.level : (t === inv.levels[i - 1].level && (Math.abs(x.dcfi) <= 0.01) ? x.level : t), inv.levels[0].level);
    const glabel = gcol ? plain(columnLabel(cfg, gcol)) : 'study group';
    return { kind: 'invariance', title: `Measurement invariance of the ${facs.length}-factor model across ${lowerFirst(glabel)} (${listJoin(levels.map(l => gcol ? l : gl[groups.indexOf(l)]))})`, head: ['Model', 'χ² (df)', 'CFI', 'RMSEA', 'Δχ² (Δdf), P', 'ΔCFI'],
      rows: inv.levels.map(x => [{ t: [L[x.level]], b: true }, { t: [`${fmt(x.m.chi, 2)} (${x.m.df})`] }, { t: [fmt(x.m.cfi, 3)] }, { t: [fmt(x.m.rmsea, 3)] }, { t: [x.dchi === undefined ? '—' : `${fmt(x.dchi, 2)} (${x.ddf}), P ${pTxt(x.p)}`] }, { t: [x.dcfi === undefined ? '—' : fmt(x.dcfi, 3)] }]),
      footnote: `Multi-group CFA by maximum likelihood with mean structure; each model compared with the one above; invariance holds when ΔCFI ≥ −0.01 (Cheung and Rensvold) — the Δχ² test is sensitive to large samples; ${Xs.map((x, i) => `${gcol ? levels[i] : gl[groups.indexOf(levels[i])]} n=${x.length}`).join(', ')}.`,
      comment: `The questionnaire showed ${lastOk === 'scalar' ? 'scalar invariance: the loadings and intercepts were equal across groups, so the group means can be compared' : lastOk === 'metric' ? 'metric but not scalar invariance: the loadings were equal, so relations with other variables can be compared, but the group means should not' : 'only configural invariance: the same structure held, but the loadings differed between groups'} (${inv.levels.slice(1).map(x => `${x.level}: ΔCFI = ${fmt(x.dcfi, 3)}`).join('; ')}).${held.length ? '' : ''}`, figures: [], meta: { inv } };
  }
  function gamSection(a, cfg, rows, alpha, d, used) {
    const bin = columnKind(cfg, rows, a.outcome) !== 'numeric', sm = (a.predictors || []).filter(c => c !== a.outcome && columnKind(cfg, rows, c) === 'numeric'), lin = (a.linear ? String(a.linear).split(',') : []).map(x => x.trim()).filter(c => rows.length && c in rows[0] && c !== a.outcome && !sm.includes(c)).map(c => encode(cfg, rows, c)).filter(e => e.terms.length);
    if (!sm.length) return null; const rs = rows.filter(r => (bin ? toCat(r[a.outcome]) !== null : isFinite(toNum(r[a.outcome]))) && sm.every(c => isFinite(toNum(r[c]))) && lin.every(e => e.ok(r))); if (rs.length < 30) return null;
    const y = rs.map(r => bin ? +(toCat(r[a.outcome]) === a.positive) : toNum(r[a.outcome])), m = S.gam(y, sm.map(c => rs.map(r => toNum(r[c]))), lin.length ? rs.map(r => lin.flatMap(e => e.terms.map(t => t.get(r)))) : null, bin ? 'binomial' : 'gaussian'); if (!m) return null; used.add('gam');
    const lab = bin ? eventName(cfg, a) : lowerFirst(plain(columnLabel(cfg, a.outcome))), nonlin = sm.filter((_, j) => m.smooths[j].edf > 1.5 && m.smooths[j].p <= alpha), linLabels = lin.flatMap(e => e.terms.map(t => t.label));
    return { kind: 'gam', title: `Generalised additive model of ${lab}`, head: ['Term', 'edf', bin ? 'χ²' : 'F', 'P value'],
      rows: [...sm.map((c, j) => [{ t: [`s(${plain(columnLabel(cfg, c))})`], b: true }, { t: [fmt(m.smooths[j].edf, 2)] }, { t: [fmt(bin ? m.smooths[j].chi : m.smooths[j].F, 2)] }, { t: [fmtP(m.smooths[j].p, alpha)] }]),
        ...linLabels.map((l, j) => [{ t: [l], b: true }, { t: ['1 (linear)'] }, { t: [`${bin ? 'log OR' : 'B'} = ${fmt(m.linear[j].B, 3)}`] }, { t: [fmtP(m.linear[j].p, alpha)] }])],
      footnote: `${bin ? 'Logistic' : 'Gaussian'} GAM with penalised cubic regression splines (P-splines, 13 basis functions each), smoothness chosen by generalised cross-validation; edf: effective degrees of freedom (1 = a straight line); tests are approximate; ${bin ? `deviance ${fmt(m.deviance, 1)}` : `R² = ${fmt(m.r2, 3)}`}, n=${m.n}.`,
      comment: (() => { const sigS = sm.filter((_, j) => m.smooths[j].p <= alpha), lin2 = sigS.filter(c => !nonlin.includes(c)); return `${nonlin.length ? `${listJoin(nonlin.map(c => plain(columnLabel(cfg, c))))} had a significant non-linear relation with ${lab} (edf ${listJoin(nonlin.map(c => fmt(m.smooths[sm.indexOf(c)].edf, 1)))}). ` : ''}${lin2.length ? `${listJoin(lin2.map(c => plain(columnLabel(cfg, c))))} had a significant, nearly linear relation with ${lab} (edf ≤ 1.5). ` : ''}${sigS.length ? '' : `None of the smooth terms was significantly related to ${lab}. `}The curves show the shape of each relation.`; })(),
      figures: sm.map((c, j) => ({ sig: m.smooths[j].p <= alpha, caption: `Smooth effect of ${lowerFirst(plain(columnLabel(cfg, c)))} on ${lab} (±2 SE)`, spec: { type: 'curve', x: m.smooths[j].curve.map(q => q.x), y: m.smooths[j].curve.map(q => q.est), lo: m.smooths[j].curve.map(q => q.lo), hi: m.smooths[j].curve.map(q => q.hi), ref: 0, xLabel: columnLabel(cfg, c), yLabel: bin ? 's(x), log odds scale' : `s(${plain(columnLabel(cfg, c))})`, rug: rs.map(r => toNum(r[c])).slice(0, 400) } })), meta: { m } };
  }
  // two-stage joint model: a random-intercept-and-slope model of the biomarker (long data), then Cox regression on each patient's level and slope
  function jointSection(a, cfg, rows, alpha, d, used, G) {
    if (!a.idcol || !a.second || !a.stime || !a.event) return null; const { gl, groups } = G;
    const rs = rows.filter(r => r[a.idcol] !== null && r[a.idcol] !== '' && isFinite(toNum(r[a.outcome])) && isFinite(toNum(r[a.second]))); if (rs.length < 30) return null;
    const ids = [...new Set(rs.map(r => String(r[a.idcol])))]; if (ids.length < 15) return null;
    const multi = groups.length === 2, gi = r => +(groupOf(cfg, r) === groups[1]), X = rs.map(r => multi ? [1, toNum(r[a.second]), gi(r), gi(r) * toNum(r[a.second])] : [1, toNum(r[a.second])]);
    const m = S.lmmSlope(rs.map(r => toNum(r[a.outcome])), X, rs.map(r => toNum(r[a.second])), rs.map(r => String(r[a.idcol]))); if (!m) return null;
    const first = id => rs.find(r => String(r[a.idcol]) === id), pts = m.ids.map((id, k) => { const r = first(id); return { r, t: toNum(r[a.stime]), e: toCat(r[a.event]) === a.positive, lev: m.beta[0] + (multi ? m.beta[2] * gi(r) : 0) + m.blup[k][0], slo: m.beta[1] + (multi ? m.beta[3] * gi(r) : 0) + m.blup[k][1] }; }).filter(q => isFinite(q.t) && q.t >= 0);
    const sdL = S.sd(pts.map(q => q.lev)) || 1, sdS = S.sd(pts.map(q => q.slo)) || 1, Xc = pts.map(q => [q.lev / sdL, q.slo / sdS, ...(multi ? [gi(q.r)] : [])]), c = S.coxFit(Xc, pts.map(q => q.t), pts.map(q => q.e)); if (!c) return null; used.add('joint');
    const bl = plain(columnLabel(cfg, a.outcome)), labs = [`Baseline level of ${bl} (per SD)`, `Slope of ${bl} over time (per SD)`, ...(multi ? [`${gl[1]} vs ${gl[0]}`] : [])];
    const tl = plain(columnLabel(cfg, a.second));
    return [{ kind: 'joint', title: `Two-stage joint model: ${lowerFirst(bl)} and time to ${lowerFirst(evName(cfg, a))}`, head: ['', 'HR (95% CI)', 'P value'],
      rows: labs.map((l, j) => [{ t: [l], b: true }, { t: [`${fmt(c.terms[j].hr, 2)} (${fmt(c.terms[j].lo, 2)}-${fmt(c.terms[j].hi, 2)})`] }, { t: [fmtP(c.terms[j].p, alpha)] }]),
      footnote: `Stage 1: linear mixed model of ${bl} with a random intercept and slope over ${lowerFirst(tl)} (REML; ${m.ids.length} patients, ${rs.length} measurements); stage 2: Cox regression on each patient's predicted level and slope (standardised); standard errors do not carry the uncertainty of stage 1, so the CIs are somewhat narrow; ${c.events} events.`,
      comment: `${c.terms[1].p <= alpha ? `A faster ${c.terms[1].hr > 1 ? 'rise' : 'fall'} in ${bl} over time was associated with ${c.terms[1].hr > 1 ? 'a higher' : 'a lower'} hazard of ${evName(cfg, a)} (HR per SD = ${fmt(c.terms[1].hr, 2)}, P value ${pTxt(c.terms[1].p)})` : `The slope of ${bl} over time was not significantly associated with ${evName(cfg, a)} (P value ${pTxt(c.terms[1].p)})`}; the patient's level of ${bl} ${c.terms[0].p <= alpha ? 'was' : 'was not'} (P value ${pTxt(c.terms[0].p)}).`,
      figures: [], meta: { m, c } },
      { kind: 'joint2', title: `Two-stage joint model, stage 1: ${lowerFirst(bl)} over ${lowerFirst(tl)}`, head: ['', 'B (SE)', 'P value'],
        rows: [['Intercept', 0], [`${tl} (per unit)`, 1], ...(multi ? [[`${gl[1]} vs ${gl[0]}`, 2], [`${tl} × group`, 3]] : [])].map(([l, j]) => [{ t: [l], b: true }, { t: [`${fmt(m.beta[j], d)} (${fmt(m.se[j], d)})`] }, { t: [fmtP(zP2(m.beta[j] / m.se[j]), alpha)] }])
          .concat([[{ t: ['SD of the intercepts / slopes'], b: true }, { t: [`${fmt(Math.sqrt(m.D[0][0]), d)} / ${fmt(Math.sqrt(m.D[1][1]), d)}`], span: 2 }], [{ t: ['Residual SD'], b: true }, { t: [fmt(Math.sqrt(m.s2), d)], span: 2 }]]),
        footnote: 'Random intercept and slope with an unstructured covariance (REML).', comment: '', figures: [], meta: {} }];
  }
  // mixed ANOVA in one APA-style table: the main effects and interaction (Greenhouse-Geisser), Mauchly's test and the simple effects
  function mixedApaSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, v = cfg.variables.find(x => x.id === a.rvar && x.kind === 'repeated' && x.type === 'numeric'); if (!v || groups.length < 2) return null;
    const cols = v.cols.filter(c => c.include !== false), T = cols.length; if (T < 2) return null; const tLab = c => c.label || cfg.tpLabels[c.tp] || c.tp;
    const Y = groups.map(g => rows.filter(r => groupOf(cfg, r) === g).map(r => cols.map(c => toNum(r[c.col]))).filter(x => x.every(isFinite))); if (Y.some(y => y.length < 3)) return null;
    const m = S.mixedAnova(Y); if (!m) return null; used.add('mixedapa'); const mau = T > 2 ? S.mauchly(Y.flatMap(y => { const mc = cols.map((_, t) => S.mean(y.map(r => r[t]))); return y.map(r => r.map((x, t) => x - mc[t])); })) : null, np2 = x => x.F * x.df1 / (x.F * x.df1 + x.df2);
    const e = m.eps, row = (l, x, gg) => [{ t: [l], b: true }, { t: [gg ? `${fmt(x.df1 * e, 2)}, ${fmt(x.df2 * e, 2)}` : `${x.df1}, ${x.df2}`] }, { t: [fmt(x.F, 2)] }, { t: [fmtP(x.p, alpha)] }, { t: [fmt(np2(x), 3)] }];
    const simpleT = cols.map((c, t) => { const gv = Y.map(y => y.map(r => r[t])), an = S.anova(gv), pb = Math.min(1, an.p * T); return [{ t: [`Groups at ${tLab(c)}`], b: false }, { t: [`${an.df1 ?? groups.length - 1}, ${an.df2 ?? gv.flat().length - groups.length}`] }, { t: [fmt(an.F, 2)] }, { t: [fmtP(pb, alpha)] }, { t: [fmt(an.F * (groups.length - 1) / (an.F * (groups.length - 1) + (gv.flat().length - groups.length)), 3)] }]; });
    const simpleG = Y.map((y, g) => { const r2 = S.rmAnova(y); if (!r2) return null; const pb = Math.min(1, r2.p * groups.length); return [{ t: [`Time in ${gl[g]}`], b: false }, { t: [`${fmt(r2.df1 * r2.eps, 2)}, ${fmt(r2.df2 * r2.eps, 2)}`] }, { t: [fmt(r2.F, 2)] }, { t: [fmtP(pb, alpha)] }, { t: [fmt(r2.F * r2.df1 / (r2.F * r2.df1 + r2.df2), 3)] }]; }).filter(Boolean);
    const lab = plain(v.label);
    return { kind: 'mixedapa', title: `Mixed ANOVA of ${lowerFirst(lab)}: ${listJoin(gl)} over ${T} time points`, head: ['Effect', 'df', 'F', 'P value', 'η²p'],
      rows: [row('Group', m.group, false), row('Time', m.time, T > 2), row('Group × time', m.interaction, T > 2), ...(mau ? [[{ t: ["Mauchly's test of sphericity"], b: true }, { t: [`W = ${fmt(mau.W, 3)}`], span: 2 }, { t: [fmtP(mau.p, alpha)] }, { t: [`ε(GG) = ${fmt(e, 3)}`] }]] : []),
        [{ t: ['Simple effects'], b: true, span: 5 }], ...simpleT, ...simpleG],
      footnote: `${T > 2 ? 'Time and interaction with the Greenhouse-Geisser correction (corrected df); ' : ''}η²p: partial eta squared; simple effects: one-way ANOVA of the groups at each time point and repeated-measures ANOVA of time within each group, Bonferroni-adjusted P values; n=${Y.map((y, g) => `${gl[g]} ${y.length}`).join(', ')} with every time point.`,
      comment: `There was ${m.interaction.p <= alpha ? 'a significant' : 'no significant'} group × time interaction (F = ${fmt(m.interaction.F, 2)}, P value ${pTxt(m.interaction.p)}, η²p = ${fmt(np2(m.interaction), 3)})${m.interaction.p <= alpha ? `, so ${lowerFirst(lab)} changed differently over time in the groups` : ''}; the main effect of time was ${m.time.p <= alpha ? 'significant' : 'not significant'} (P value ${pTxt(m.time.p)}) and of group ${m.group.p <= alpha ? 'significant' : 'not significant'} (P value ${pTxt(m.group.p)}).`, figures: [], meta: { m } };
  }
  function winRatioSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G; if (groups.length !== 2) return null;
    const spec = [1, 2, 3].map(k => ({ kind: a[`k${k}`], t: a[`t${k}`], e: a[`e${k}`], pos: a[`p${k}`], v: a[`v${k}`], higher: a[`h${k}`] !== 'lower' })).filter(s => s.kind === 'tte' ? s.t && s.e : s.kind === 'num' ? s.v : false);
    if (!spec.length) return null;
    const rs = rows.filter(r => groups.includes(groupOf(cfg, r))), trt = rs.map(r => +(groupOf(cfg, r) === groups[1]));
    const C = spec.map(s => s.kind === 'tte' ? { kind: 'tte', t: rs.map(r => toNum(r[s.t])), e: rs.map(r => isPos(toCat(r[s.e]), s.pos || null)) } : { kind: 'num', v: rs.map(r => toNum(r[s.v])), higher: s.higher });
    const w = S.winRatio(trt, C); if (!isFinite(w.wr)) return null; used.add('winratio');
    const nm = s => s.kind === 'tte' ? `${plain(columnLabel(cfg, s.e))}${s.pos ? ` (${s.pos})` : ''}` : `${plain(columnLabel(cfg, s.v))} (${s.higher ? 'higher' : 'lower'} is better)`;
    return { kind: 'winratio', title: `Win ratio of ${gl[1]} vs ${gl[0]} for the hierarchical composite outcome`, head: ['Level', `Wins for ${gl[1]}`, `Wins for ${gl[0]}`],
      rows: [...spec.map((s, k) => [{ t: [`${k + 1}. ${nm(s)}`], b: true }, { t: [`${w.byComponent[k][0]} (${fmt(100 * w.byComponent[k][0] / w.pairs, 1)}%)`] }, { t: [`${w.byComponent[k][1]} (${fmt(100 * w.byComponent[k][1] / w.pairs, 1)}%)`] }]),
        [{ t: ['Ties'], b: true }, { t: [`${w.ties} (${fmt(100 * w.ties / w.pairs, 1)}%)`], span: 2 }], [{ t: ['Win ratio (95% CI)'], b: true }, { t: [`${fmt(w.wr, 2)} (${fmt(w.lo, 2)} to ${fmt(w.hi, 2)}), P ${pTxt(w.p)}`], span: 2 }],
        [{ t: ['Net benefit (95% CI)'], b: true }, { t: [`${fmt(100 * w.netBenefit, 1)}% (${fmt(100 * w.nbLo, 1)} to ${fmt(100 * w.nbHi, 1)}%)`], span: 2 }], [{ t: ['Win odds'], b: true }, { t: [fmt(w.winOdds, 2)], span: 2 }]],
      footnote: `Every ${gl[1]} patient compared with every ${gl[0]} patient (${w.pairs} pairs), level by level until one wins: time-to-event levels over the shorter of the two follow-ups, the earlier event losing; Bebu-Lachin variance; net benefit = (wins − losses) / pairs; win odds count ties as half.`,
      comment: `${cap(gl[1])} ${w.p <= alpha ? (w.wr > 1 ? 'won significantly more often' : 'lost significantly more often') : 'did not differ significantly'} on the composite outcome (win ratio ${fmt(w.wr, 2)}, 95% CI ${fmt(w.lo, 2)} to ${fmt(w.hi, 2)}, P value ${pTxt(w.p)}); most decisions came from ${nm(spec[w.byComponent.map(x => x[0] + x[1]).indexOf(Math.max(...w.byComponent.map(x => x[0] + x[1])))])}.`, figures: [], meta: { w } };
  }
  function nriCatSection(a, cfg, rows, alpha, d, used) {
    const cuts = numList(a.cuts).map(v => v > 1 ? v / 100 : v).filter(v => v > 0 && v < 1).sort((x, y) => x - y); if (!cuts.length) return null;
    let p0, p1, y;
    if (a.p0col && a.p1col) { const rs = rows.filter(r => toCat(r[a.outcome]) !== null && isFinite(toNum(r[a.p0col])) && isFinite(toNum(r[a.p1col]))), pr = v => v > 1 ? v / 100 : v; y = rs.map(r => +(toCat(r[a.outcome]) === a.positive)); p0 = rs.map(r => pr(toNum(r[a.p0col]))); p1 = rs.map(r => pr(toNum(r[a.p1col]))); }
    else { const base = (a.predictors || []).filter(c => c !== a.outcome), added = String(a.added || '').split(',').map(x => x.trim()).filter(c => c && rows[0] && c in rows[0]); if (!base.length || !added.length) return null;
      const D = design({ predictors: [...base, ...added], outcome: a.outcome }, cfg, rows, r => toCat(r[a.outcome]) !== null), nb = design({ predictors: base, outcome: a.outcome }, cfg, D.rs, () => true).labels.length;
      y = D.rs.map(r => +(toCat(r[a.outcome]) === a.positive)); const m0 = S.logisticRegression(D.X.map(r => r.slice(0, nb)), y), m1 = S.logisticRegression(D.X, y); if (!m0 || !m1) return null; p0 = m0.fitted; p1 = m1.fitted; }
    if (y.length < 20 || !y.some(Boolean)) return null; const n = S.nriCategories(p0, p1, y, cuts); used.add('nricat');
    const catLab = k => k === 0 ? `< ${fmt(100 * cuts[0], 0)}%` : k === cuts.length ? `≥ ${fmt(100 * cuts[k - 1], 0)}%` : `${fmt(100 * cuts[k - 1], 0)} to ${fmt(100 * cuts[k], 0)}%`, cats = Array.from({ length: n.K }, (_, k) => catLab(k));
    const tbl = (P, lab) => P.t.map((r, i) => [{ t: [i ? '' : lab], b: true, ...(i ? {} : { rs: n.K }) }, { t: [cats[i]] }, ...r.map(v => ({ t: [String(v)] }))].filter((c, j) => !(i && j === 0)));
    const what = eventName(cfg, a);
    return { kind: 'nricat', title: `Reclassification of the risk of ${what} by the new model`, head: ['', 'Old model', ...cats.map(c => `New: ${c}`)],
      rows: [...tbl(n.events, `Patients with ${what} (n=${n.events.n})`), ...tbl(n.nonevents, `Patients without (n=${n.nonevents.n})`),
        [{ t: ['NRI events / non-events'], b: true }, { t: [`${fmt(100 * n.nriE, 1)}% / ${fmt(100 * n.nriNE, 1)}%`], span: n.K + 1 }], [{ t: ['Categorical NRI (95% CI)'], b: true }, { t: [`${fmt(n.nri, 3)} (${fmt(n.lo, 3)} to ${fmt(n.hi, 3)}), P ${pTxt(n.p)}`], span: n.K + 1 }]],
      footnote: `Risk categories ${cats.join(', ')}; NRI = (moved up − moved down) / events + (moved down − moved up) / non-events (Pencina); ${a.p0col ? `old and new risks from ${columnLabel(cfg, a.p0col)} and ${columnLabel(cfg, a.p1col)}` : 'old model: the ticked predictors; new model: plus the added ones (logistic regression)'}.`,
      comment: `The new model ${n.p <= alpha ? 'significantly improved' : 'did not significantly improve'} risk classification (categorical NRI = ${fmt(n.nri, 3)}, 95% CI ${fmt(n.lo, 3)} to ${fmt(n.hi, 3)}, P value ${pTxt(n.p)}): ${fmt(100 * n.nriE, 1)}% net of the patients with ${what} moved to a higher category and ${fmt(100 * n.nriNE, 1)}% net of those without moved lower.`, figures: [], meta: { n } };
  }
  function bayesAnovaSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, gv = groups.map(g => rows.filter(r => groupOf(cfg, r) === g).map(r => toNum(r[a.outcome])).filter(isFinite)); if (gv.length < 2 || gv.some(x => x.length < 3)) return null;
    const two = gv.length === 2, t = two ? S.tTest(gv[1], gv[0]).t : 0, r0 = two ? Math.SQRT1_2 : 0.5, f = rr => two ? S.bayesFactorT(t, gv[1].length, gv[0].length, rr) : S.bayesFactorAnova(gv, rr);
    const bf = f(r0), sens = S.bfSensitivity(f), lab = plain(columnLabel(cfg, a.outcome)); used.add('bayesanova');
    const word = b => b > 100 ? 'extreme' : b > 30 ? 'very strong' : b > 10 ? 'strong' : b > 3 ? 'moderate' : b > 1 ? 'anecdotal' : 'none', ev = bf >= 1 ? `${word(bf)} evidence for a difference` : `${word(1 / bf)} evidence for no difference`;
    const at = [two ? ['medium', Math.SQRT1_2] : ['medium', 0.5], ['wide', 1], ['ultrawide', Math.SQRT2]].map(([n, rr]) => [n, rr, f(rr)]);
    return { kind: 'bayesanova', title: `Bayes factor for ${lowerFirst(lab)} ${two ? `in ${gl[1]} vs ${gl[0]}` : 'across the studied groups'}`, head: ['Prior scale r', 'BF₁₀', 'BF₀₁', 'Evidence'],
      rows: at.map(([n, rr, b]) => [{ t: [`${n} (${fmt(rr, 3)})`], b: true }, { t: [b > 1000 ? '> 1000' : b < 0.001 ? '< 0.001' : fmt(b, 2)] }, { t: [1 / b > 1000 ? '> 1000' : 1 / b < 0.001 ? '< 0.001' : fmt(1 / b, 2)] }, { t: [b >= 1 ? `${word(b)} for H₁` : `${word(1 / b)} for H₀`] }]),
      footnote: `${two ? 'JZS (Cauchy) prior on the standardised difference (Rouder et al. 2009)' : 'Zellner-Siow (JZS) prior on the group effects of the one-way model (Liang et al. 2008)'}; BF₁₀ > 1 favours a difference, BF₀₁ > 1 no difference; evidence categories of Lee and Wagenmakers; the figure shows BF₁₀ across prior widths.`,
      comment: `The data gave ${ev} in ${lowerFirst(lab)} (BF₁₀ = ${bf > 1000 ? '> 1000' : fmt(bf, 2)} with a ${two ? 'medium' : 'medium'} prior); the conclusion ${at.every(x => (x[2] >= 1) === (bf >= 1)) ? 'did not change' : 'changed'} with wider priors.`,
      figures: [{ sig: true, caption: `Prior sensitivity of the Bayes factor for ${lowerFirst(lab)}`, spec: { type: 'xy', hline: 0, xLabel: 'Prior scale r', yLabel: 'log10 BF₁₀', legend: false, series: [{ x: sens.map(q => q.r), y: sens.map(q => Math.log10(q.bf)) }, { x: at.map(q => q[1]), y: at.map(q => Math.log10(q[2])), points: true, size: 9 }] } }], meta: { bf } };
  }
  /* ---------- AB/BA crossover trial (Hills-Armitage): treatment, period and carry-over effects ---------- */
  function crossoverSection(a, cfg, rows, alpha, d, used) {
    if (!a.second || !a.seqCol || !a.seqA) return null;
    const seqs = levelsOf(cfg, rows, a.seqCol); if (seqs.length !== 2 || !seqs.includes(a.seqA)) return null;
    const sB = seqs.find(x => x !== a.seqA), tA = (a.trtA || 'A').trim() || 'A', tB = (a.trtB || 'B').trim() || 'B';
    const pick = sq => rows.filter(r => toCat(r[a.seqCol]) === sq).map(r => [toNum(r[a.outcome]), toNum(r[a.second])]).filter(([x, y]) => isFinite(x) && isFinite(y));
    const AB = pick(a.seqA), BA = pick(sB); if (AB.length < 2 || BA.length < 2) return null;
    const dAB = AB.map(([x, y]) => x - y), dBA = BA.map(([x, y]) => x - y), sAB = AB.map(([x, y]) => x + y), sBA = BA.map(([x, y]) => x + y);
    const np = a.test === 'nonparam', lab = plain(columnLabel(cfg, a.outcome).replace(/\s*\(?(period|p)\s*1\)?/i, '')) || 'the outcome', u = '';
    // treatment A − B: half the difference of the period differences; period 2 − 1: from d_AB and −d_BA; carry-over: the patient totals
    const tt = S.tTest(dAB, dBA), tp = S.tTest(dAB, dBA.map(x => -x)), tc = S.tTest(sAB, sBA);
    const trt = { est: tt.diff / 2, lo: tt.lo / 2, hi: tt.hi / 2, p: np ? S.mannWhitney(dAB, dBA).p : tt.p }, per = { est: -tp.diff / 2, lo: -tp.hi / 2, hi: -tp.lo / 2, p: np ? S.mannWhitney(dAB, dBA.map(x => -x)).p : tp.p };
    const car = { est: tc.diff, lo: tc.lo, hi: tc.hi, p: np ? S.mannWhitney(sAB, sBA).p : tc.p };
    used.add('crossover');
    const ms = v => `${fmt(S.mean(v), d)} ± ${fmt(S.sd(v), d)}`, E = q => `${fmt(q.est, d)} (${fmt(q.lo, d)} to ${fmt(q.hi, d)})`;
    const rowsT = [[{ t: [`Sequence ${a.seqA} (${tA} then ${tB}), n=${AB.length}`], b: true }, { t: [ms(AB.map(x => x[0]))] }, { t: [ms(AB.map(x => x[1]))] }, { t: [''] }],
      [{ t: [`Sequence ${sB} (${tB} then ${tA}), n=${BA.length}`], b: true }, { t: [ms(BA.map(x => x[0]))] }, { t: [ms(BA.map(x => x[1]))] }, { t: [''] }],
      [{ t: [`Treatment effect (${tA} − ${tB})`], b: true }, { t: [E(trt)], span: 2 }, { t: [fmtP(trt.p, alpha)] }],
      [{ t: ['Period effect (period 2 − period 1)'], b: true }, { t: [E(per)], span: 2 }, { t: [fmtP(per.p, alpha)] }],
      [{ t: ['Carry-over (difference in patient totals)'], b: true }, { t: [E(car)], span: 2 }, { t: [fmtP(car.p, 0.1)] }]];
    const sent = [`${cap(lab)} was ${trt.p <= alpha ? 'significantly' : 'not significantly'} different between ${tA} and ${tB} (treatment effect ${tA} − ${tB} = ${fmt(trt.est, d)}, 95% CI ${fmt(trt.lo, d)} to ${fmt(trt.hi, d)}, P value ${pTxt(trt.p)}).`,
      `The period effect was ${per.p <= alpha ? 'significant' : 'insignificant'} (P value ${pTxt(per.p)}), and there was ${car.p <= 0.1 ? 'evidence of a carry-over effect' : 'no evidence of a carry-over effect'} (P value ${pTxt(car.p)}${car.p <= 0.1 ? '; the first-period comparison may be more reliable' : ''}).`];
    return { kind: 'crossover', title: `Crossover analysis of ${lowerFirst(lab)} (${tA} vs ${tB})`, head: ['', 'Period 1 (mean ± SD)', 'Period 2 (mean ± SD)', 'P value'], rows: rowsT,
      footnote: `Hills-Armitage analysis of the AB/BA design: treatment and period effects from each patient's period difference (${np ? 'Mann-Whitney test' : 't-test'}), carry-over from each patient's total (judged at P ≤ 0.10); estimates with 95% CI.`, comment: sent.join(' '), figures: [], meta: { trt, per, car } };
  }
  /* ---------- GEE and generalised mixed models of a repeated outcome (binary, count or numeric) ---------- */
  function geeSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G, v = cfg.variables.find(x => x.id === a.rvar && x.kind === 'repeated'); if (!v) return null;
    const cols = v.cols.filter(c => c.include !== false), T = cols.length, k = groups.length; if (T < 2) return null;
    const binary = v.type === 'categorical', pos = a.positive || (levelsOf(cfg, rows, cols[0].col).find(l => POSITIVE.test(l)) || levelsOf(cfg, rows, cols[0].col).slice(-1)[0]);
    const family = binary ? 'binomial' : a.family === 'poisson' ? 'poisson' : 'gaussian', glmm = binary && a.method === 'glmm', corr = ['independence', 'ar1'].includes(a.corr) ? a.corr : 'exchangeable';
    const linT = a.timeAs === 'linear', tval = c => { const t = (cfg.tpTime || {})[c.tp]; return t !== undefined && t !== '' && isFinite(+t) ? +t : cols.indexOf(c); };
    const inter = a.inter !== false && k > 1, cov = (a.predictors || []).map(c => encode(cfg, rows, c)).filter(e => e.terms.length);
    const tLab = c => c.label || cfg.tpLabels[c.tp] || c.tp;
    const y = [], X = [], cl = [], tm = [];
    rows.forEach((r, ri) => { const gi = groups.indexOf(groupOf(cfg, r)); if (gi < 0 || !cov.every(e => e.ok(r))) return; const cv = cov.flatMap(e => e.terms.map(t => t.get(r)));
      cols.forEach((c, t) => { let val; if (binary) { const cc = toCat(r[c.col]); if (cc === null) return; val = +(cc === pos); } else { val = toNum(r[c.col]); if (!isFinite(val) || (family === 'poisson' && val < 0)) return; }
        const gd = Array.from({ length: k - 1 }, (_, q) => +(gi === q + 1)), td = linT ? [tval(c)] : Array.from({ length: T - 1 }, (_, q) => +(t === q + 1));
        y.push(val); cl.push(ri); tm.push(t); X.push([1, ...gd, ...td, ...(inter ? gd.flatMap(g => td.map(tt => g * tt)) : []), ...cv]); }); });
    if (y.length < X[0].length + 10 || new Set(cl).size < 5 || (binary && (y.every(Boolean) || !y.some(Boolean)))) return null;
    const m = glmm ? S.glmmLogit(y, X, cl) : S.gee(y, X, cl, tm, family, corr); if (!m || m.beta.some(b => !isFinite(b))) return null;
    used.add(glmm ? 'glmm' : 'gee');
    const nt = linT ? 1 : T - 1, ix = (s0, n) => Array.from({ length: n }, (_, q) => s0 + q), Gi = ix(1, k - 1), Ti = ix(k, nt), Ii = inter ? ix(k + nt, (k - 1) * nt) : [], Ci = ix(k + nt + Ii.length, cov.reduce((n, e) => n + e.terms.length, 0));
    const expo = family !== 'gaussian', eName = family === 'binomial' ? 'OR' : family === 'poisson' ? 'RR' : 'B', z = S.ZC();
    const est = j => { const B = m.beta[j], se = m.se[j], p = 2 * jStat.normal.cdf(-Math.abs(B / se), 0, 1); return expo ? { e: Math.exp(B), lo: Math.exp(B - z * se), hi: Math.exp(B + z * se), p } : { e: B, lo: B - z * se, hi: B + z * se, p }; };
    const dd = expo ? 2 : d, E = q => `${fmt(q.e, dd)} (${fmt(q.lo, dd)}${expo ? '-' : ' to '}${fmt(q.hi, dd)})`;
    const names = [...Gi.map((_, q) => `${gl[q + 1]} vs ${gl[0]}`), ...(linT ? ['Time (per unit)'] : cols.slice(1).map(c => `${tLab(c)} vs ${tLab(cols[0])}`)),
      ...(inter ? Gi.flatMap((_, q) => (linT ? ['time'] : cols.slice(1).map(tLab)).map(tn => `${gl[q + 1]} × ${tn}`)) : []), ...cov.flatMap(e => e.terms.map(t => t.label))];
    const W = [['Study group', k > 1 ? m.wald(Gi) : null], ['Time', m.wald(Ti)], ['Group × time', inter ? m.wald(Ii) : null]].filter(x => x[1]);
    const trows = [...W.map(([n, w]) => [{ t: [`${n} (overall)`], b: true }, { t: [`Wald χ²(${w.df}) = ${fmt(w.chi, 2)}`] }, { t: [fmtP(w.p, alpha)] }]),
      ...names.map((n, q) => { const r = est(q + 1); return [{ t: [n], b: true }, { t: [E(r)] }, { t: [fmtP(r.p, alpha)] }]; })];
    const what = binary ? `${lowerFirst(plain(v.label))} (${pos})` : lowerFirst(plain(v.label)), wi = W.find(x => x[0] === 'Group × time'), wg = W.find(x => x[0] === 'Study group'), wt = W.find(x => x[0] === 'Time');
    // the observed course of each group (first → last measurement), then the model: interaction, the groups at the first measurement, time, covariates
    const obs = groups.map(g => cols.map(c => { const vs = rows.filter(r => groupOf(cfg, r) === g).map(r => binary ? (toCat(r[c.col]) === null ? NaN : +(toCat(r[c.col]) === pos)) : toNum(r[c.col])).filter(isFinite); return vs.length ? S.mean(vs) : NaN; }));
    const showV = x => binary ? `${fmt(100 * x, 1)}%` : fmt(x, d), dirOf = g => { const dl = obs[g][T - 1] - obs[g][0]; return !isFinite(dl) ? '' : Math.abs(dl) < 1e-9 ? 'stayed at' : dl < 0 ? (binary ? 'fell from' : 'decreased from') : (binary ? 'rose from' : 'increased from'); };
    const same = groups.every((_, g) => dirOf(g) === dirOf(0)), where = g => k > 1 ? gl[g] : 'the studied patients', first = tLab(cols[0]), lastL = tLab(cols[T - 1]);
    const lead = binary ? `The percentage with ${what}` : family === 'poisson' ? `The mean ${what}` : `The mean ${what}`;
    const sent = [`From ${lowerFirst(first)} to ${lowerFirst(lastL)}, ${lowerFirst(lead)} ${groups.map((_, g) => `${!same || g === 0 ? dirOf(g) : dirOf(g) === 'stayed at' ? 'at' : 'from'} ${showV(obs[g][0])}${dirOf(g) === 'stayed at' ? '' : ` to ${showV(obs[g][T - 1])}`} in ${where(g)}`).reduce((t, x, i, arr) => !i ? x : i === arr.length - 1 ? `${t} and ${x}` : `${t}, ${x}`, '')}.`];
    const scale = family === 'binomial' ? 'odds' : family === 'poisson' ? 'rate' : 'mean', fe = v => expo && Math.abs(v) < 0.01 && v !== 0 ? (+v.toPrecision(2)).toString() : fmt(v, dd);
    const ciT = r => `${eName} = ${fe(r.e)}, 95% CI ${fe(r.lo)} to ${fe(r.hi)}`, ofWhat = family === 'gaussian' ? `mean ${what}` : `${scale} of ${what}`;
    if (wi) { const jLast = linT ? Ii[0] : Ii[nt - 1], ri = est(jLast);
      const more = expo ? `${fe(ri.e)} times as large` : `${fmt(Math.abs(ri.e), dd)} ${ri.e >= 0 ? 'more' : 'less'}`;
      sent.push(wi[1].p <= alpha ? `The change over time differed significantly between the groups (group × time Wald χ²(${wi[1].df}) = ${fmt(wi[1].chi, 2)}, P value ${pTxt(wi[1].p)}): ${linT ? `per unit of time, the ${ofWhat} changed ${more} in ${gl[1]} ${expo ? 'as' : 'than'} in ${gl[0]}` : `the ${expo ? `${scale} ratio` : 'change'} from ${lowerFirst(first)} to ${lowerFirst(lastL)} was ${more} in ${gl[1]} ${expo ? 'as' : 'than'} in ${gl[0]}`} (${expo ? 'ratio of ' + scale + ' ratios, ' : 'difference, '}${ciT(ri)})${k > 2 ? ', first comparison group' : ''}.`
        : `The change over time did not differ significantly between the groups (group × time Wald χ²(${wi[1].df}) = ${fmt(wi[1].chi, 2)}, P value ${pTxt(wi[1].p)}).`); }
    if (wg && k > 1) { const rg = est(Gi[0]); sent.push(`${inter ? `At ${lowerFirst(first)}, the` : 'The'} ${ofWhat} ${wg[1].p <= alpha ? 'differed significantly' : 'did not differ significantly'} between the groups${k === 2 ? ` (${gl[1]} vs ${gl[0]}: ${ciT(rg)}, P value ${pTxt(wg[1].p)})` : ` (P value ${pTxt(wg[1].p)})`}.`); }
    if (wt) { const rt = est(linT ? Ti[0] : Ti[nt - 1]); sent.push(`The ${ofWhat} ${wt[1].p <= alpha ? 'changed significantly' : 'did not change significantly'} over time${inter && k > 1 ? ` in ${gl[0]}` : ''} (${linT ? 'per unit of time' : `${lastL} vs ${first}`}: ${ciT(rt)}, P value ${pTxt(wt[1].p)}).`); }
    const covT = Ci.map((j, q) => [cov.flatMap(e => e.terms.map(t => t.label))[q], est(j)]), sigC = covT.filter(([, r]) => r.p <= alpha), nsC = covT.filter(([, r]) => r.p > alpha);
    if (sigC.length) sent.push(`${cap(listJoin(sigC.map(([l, r]) => `${lowerFirst(plain(l))} (${ciT(r)}, P value ${pTxt(r.p)})`)))} ${sigC.length > 1 ? 'were' : 'was'} also significantly associated with ${what}.`);
    if (nsC.length && (a.commentDetail === 'detailed' || !sigC.length)) sent.push(`${cap(listJoin(nsC.map(([l]) => lowerFirst(plain(l)))))} ${nsC.length > 1 ? 'were' : 'was'} not significantly associated with ${what}.`);
    if (a.commentDetail === 'detailed') sent.push(glmm ? `The estimates are patient-specific (for a given patient); ${fmt(100 * m.icc, 0)}% of the variation was between patients (ICC = ${fmt(m.icc, 2)}).` : `The estimates are population-averaged (for the group as a whole), with standard errors robust to the correlation of each patient's measurements.`);
    const fam = { binomial: 'logistic (binary outcome)', poisson: 'Poisson (counts)', gaussian: 'linear (numeric outcome)' }[family];
    const foot = glmm ? `Generalised linear mixed model, logistic with a random intercept per patient (adaptive Gauss-Hermite quadrature, 15 points); random-intercept variance = ${fmt(m.var, 3)}, ICC = ${fmt(m.icc, 2)}; ${m.clusters} patients, ${m.n} measurements`
      : `Generalised estimating equations, ${fam}, ${corr === 'ar1' ? 'AR(1)' : corr} working correlation${corr !== 'independence' ? ` (α = ${fmt(m.alpha, 3)})` : ''}, robust (sandwich) standard errors; ${m.clusters} patients, ${m.n} measurements`;
    // observed course: % with the outcome (or mean) at each timepoint in each group
    const series = groups.map((g, gi) => ({ name: gl[gi], values: cols.map(c => { const vs = rows.filter(r => groupOf(cfg, r) === g).map(r => binary ? (toCat(r[c.col]) === null ? NaN : +(toCat(r[c.col]) === pos)) : toNum(r[c.col])).filter(isFinite); return vs.length ? (binary ? 100 : 1) * S.mean(vs) : NaN; }) }));
    return { kind: glmm ? 'glmm' : 'gee', title: `${glmm ? 'Mixed-effects logistic regression' : 'GEE analysis'} of ${what} over time${cov.length ? ` adjusted for ${listJoin(cov.map(e => lowerFirst(plain(e.label))))}` : ''}`,
      head: ['Effect', expo ? `${eName} (95% CI) / test` : 'B (95% CI) / test', 'P value'], rows: trows,
      footnote: [`${eName}: ${family === 'binomial' ? 'odds ratio' : family === 'poisson' ? 'rate ratio' : 'regression coefficient'}`, 'CI: Confidence interval', foot, linT ? 'time as a continuous variable' : `time as categories (reference ${tLab(cols[0])})`, ...(k > 1 ? [`reference group: ${gl[0]}`] : [])].join(', ') + '.',
      comment: sent.join(' '), figures: [{ sig: wi ? wi[1].p <= alpha : true, caption: `${binary ? `Percentage with ${what}` : `Mean ${what}`} at each measurement in the studied groups`,
        spec: { type: 'line', categories: cols.map(tLab), yLabel: binary ? `% with ${plain(v.label)} (${pos})` : plain(v.label), ...(binary ? { percent: true } : {}), series: k > 1 ? series : series.map(s => ({ ...s, name: 'All patients' })), ...(k < 2 ? { legend: false } : {}) } }],
      meta: { m } };
  }
  // Mantel-Haenszel: the odds ratio of a yes/no outcome between two study groups, pooled over the strata of a third variable
  function mhSection(a, cfg, rows, alpha, d, used, G) {
    const { gl, groups } = G; if (groups.length !== 2 || !a.second) return null;
    const pos = a.positive, is = r => toCat(r[a.outcome]) === pos, rs = rows.filter(r => toCat(r[a.outcome]) !== null && toCat(r[a.second]) !== null && groups.includes(groupOf(cfg, r)));
    const strata = levelsOf(cfg, rs, a.second), tables = strata.map(sv => { const q = rs.filter(r => toCat(r[a.second]) === sv), g1 = q.filter(r => groupOf(cfg, r) === groups[0]), g2 = q.filter(r => groupOf(cfg, r) === groups[1]);
      return [[g1.filter(is).length, g1.filter(r => !is(r)).length], [g2.filter(is).length, g2.filter(r => !is(r)).length]]; });
    if (tables.length < 1) return null;
    const m = S.mantelHaenszel(tables); if (!isFinite(m.or)) return null; used.add('mh');
    const ev = eventName(cfg, a), sl = columnLabel(cfg, a.second), pc = (k, n) => `${k}/${n} (${fmt(n ? 100 * k / n : 0, 1)}%)`;
    const orOne = ([[x, y], [z, w]]) => { const h = [x, y, z, w].some(v => v === 0) ? 0.5 : 0, o = ((x + h) * (w + h)) / ((y + h) * (z + h)), se = Math.sqrt(1 / (x + h) + 1 / (y + h) + 1 / (z + h) + 1 / (w + h));
      return `${fmt(o, 2)} (${fmt(Math.exp(Math.log(o) - S.ZC() * se), 2)} to ${fmt(Math.exp(Math.log(o) + S.ZC() * se), 2)})`; };
    const head = [plain(sl), gl[0], gl[1], 'OR (95% CI)'];
    const trows = tables.map((t, i) => [{ t: [strata[i]], b: true }, { t: [pc(t[0][0], t[0][0] + t[0][1])] }, { t: [pc(t[1][0], t[1][0] + t[1][1])] }, { t: [orOne(t)] }]);
    trows.push([{ t: ['Mantel-Haenszel pooled'], b: true }, { t: [''] }, { t: [`χ²(1) = ${fmt(m.cmh, 2)}, P ${pTxt(m.p)}`] }, { t: [`${fmt(m.or, 2)} (${fmt(m.lo, 2)} to ${fmt(m.hi, 2)})`], b: m.p <= alpha }]);
    const sent = [`Adjusted for ${lowerFirst(plain(sl))}, the odds of ${ev} in ${gl[0]} compared with ${gl[1]} ${m.p <= alpha ? 'differed significantly' : 'did not differ significantly'} (Mantel-Haenszel OR = ${fmt(m.or, 2)}, 95% CI ${fmt(m.lo, 2)} to ${fmt(m.hi, 2)}; P value ${pTxt(m.p)}).`];
    if (isFinite(m.bdP)) sent.push(m.bdP <= alpha ? `The odds ratio differed between the strata (Breslow-Day P value ${pTxt(m.bdP)}), so the pooled estimate should be read with caution.` : `The odds ratio was homogeneous across the strata (Breslow-Day P value ${pTxt(m.bdP)}).`);
    return { kind: 'mh', title: `${ev[0].toUpperCase() + ev.slice(1)} in the studied groups stratified by ${lowerFirst(plain(sl))} (Mantel-Haenszel)`, head, rows: trows,
      footnote: `Data are n/N (%) with ${ev}; OR: odds ratio of ${gl[0]} vs ${gl[1]} (95% CI), Cochran-Mantel-Haenszel test${isFinite(m.bdP) ? `, Breslow-Day test of homogeneity P value ${pTxt(m.bdP)}` : ''}.`, comment: sent.join(' '), figures: [], meta: { m } };
  }
  // conditional logistic regression for matched case-control sets (the matched-set id is the second column)
  function clogitSection(a, cfg, rows, alpha, d, used) {
    if (!a.second || !(a.predictors || []).length) return null;
    const enc = a.predictors.map(c => encode(cfg, rows, c)).filter(e => e.terms.length), terms = enc.flatMap(e => e.terms); if (!terms.length) return null;
    const rs = rows.filter(r => toCat(r[a.outcome]) !== null && toCat(r[a.second]) !== null && enc.every(e => e.ok(r)));
    const bySet = new Map(); rs.forEach(r => { const k = toCat(r[a.second]); if (!bySet.has(k)) bySet.set(k, []); bySet.get(k).push(r); });
    const sets = [...bySet.values()].map(q => ({ y: q.map(r => +(toCat(r[a.outcome]) === a.positive)), X: q.map(r => terms.map(t => t.get(r))) })).filter(st => st.y.some(v => v) && st.y.some(v => !v) && st.y.length <= 20);
    if (sets.length < 3) return null;
    const m = S.conditionalLogit(sets); if (!m) return null; used.add('clogit');
    const ev = eventName(cfg, a), head = ['Variable', 'OR (95% CI)', 'P value'];
    const trows = terms.map((t, i) => [{ t: [plain(t.label)], b: true }, { t: [`${fmt(m.or[i], 2)} (${fmt(m.lo[i], 2)} to ${fmt(m.hi[i], 2)})`] }, { t: [fmtP(m.p[i], alpha)] }]);
    const sig = terms.map((t, i) => [t, i]).filter(([, i]) => m.p[i] <= alpha);
    const sent = [`In ${sets.length} matched sets, ${sig.length ? `${listJoin(sig.map(([t, i]) => `${lowerFirst(plain(t.label))} (OR = ${fmt(m.or[i], 2)}, 95% CI ${fmt(m.lo[i], 2)} to ${fmt(m.hi[i], 2)}; P value ${pTxt(m.p[i])})`))} ${sig.length > 1 ? 'were' : 'was'} significantly associated with ${ev}` : `none of the studied variables was significantly associated with ${ev}`}.`];
    return { kind: 'clogit', title: `Conditional logistic regression for ${ev} (matched by ${lowerFirst(plain(columnLabel(cfg, a.second)))})`, head, rows: trows,
      footnote: `OR: odds ratio (95% CI) from conditional logistic regression on ${sets.length} matched sets.`, comment: sent.join(' '), figures: [], meta: { m } };
  }
  function cronbachSection(a, cfg, rows, alpha, d, used) {
    const cols = (a.predictors || []).filter(c => isNumberColumn(rows, c));
    if (cols.length < 2) return null;
    const rs = rows.filter(r => cols.every(c => isFinite(toNum(r[c]))));
    if (rs.length < 3) return null;
    const res = S.cronbach(rs.map(r => cols.map(c => toNum(r[c]))));
    used.add('cronbach');
    const grade = v => v >= 0.9 ? 'excellent' : v >= 0.8 ? 'good' : v >= 0.7 ? 'acceptable' : v >= 0.6 ? 'questionable' : v >= 0.5 ? 'poor' : 'unacceptable';
    const head = ['Item', meanSdName(), 'Corrected item-total correlation', "Cronbach's α if item deleted"];
    const trows = cols.map((c, i) => [{ t: [columnLabel(cfg, c)], b: true }, { t: [msd(res.items[i].mean, res.items[i].sd, d)] }, { t: [fmt(res.items[i].rit, 3)] }, { t: [fmt(res.items[i].alphaDeleted, 3)] }]);
    trows.push([{ t: ['Overall'], b: true }, { t: [`α = ${fmt(res.alpha, 3)} (95% CI ${fmt(res.lo, 3)} to ${fmt(res.hi, 3)})`], span: 3 }]);
    let sb = null;
    if (a.split && cols.length >= 2) {
      const Y = rs.map(r => cols.map(c => toNum(r[c]))), odd = Y.map(r => S.sum(r.filter((_, j) => j % 2 === 0))), even = Y.map(r => S.sum(r.filter((_, j) => j % 2 === 1)));
      const rr = S.pearson(odd, even).r; sb = { r: rr, sb: 2 * rr / (1 + rr) };
      trows.push([{ t: ['Split-half (odd / even items)'], b: true }, { t: [`r = ${fmt(rr, 3)}, Spearman-Brown = ${fmt(sb.sb, 3)}`], span: 3 }]);
      used.add('splitHalf');
    }
    const weak = cols.filter((_, i) => res.items[i].alphaDeleted > res.alpha).map(c => lowerFirst(plain(columnLabel(cfg, c))));
    const sent = [`The internal consistency of the ${res.k} items was ${grade(res.alpha)} (Cronbach's α = ${fmt(res.alpha, 3)}, 95% CI ${fmt(res.lo, 3)} to ${fmt(res.hi, 3)}, n = ${res.n}).`];
    if (weak.length) sent.push(`Removing ${listJoin(weak)} would increase α.`);
    const f = [`n = ${res.n} patients with complete answers`, 'CI by the Feldt method', 'Interpretation: ≥0.9 excellent, 0.8-0.9 good, 0.7-0.8 acceptable, 0.6-0.7 questionable, 0.5-0.6 poor'];
    if (sb) sent.push(`The split-half reliability (odd versus even items) was ${fmt(sb.sb, 3)} after the Spearman-Brown correction.`);
    return { kind: 'cronbach', title: `Reliability (internal consistency) of the ${res.k} items`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '), figures: [], meta: { res } };
  }

  /* ---------- results by variable: every descriptive statistic and every candidate test, for checking (not for the report) ---------- */
  // returns { groups, k, items: [{ id, label, kind, tables: [{ title, head, rows, note }], spec, summary }] }; cells are plain strings
  // xo (options of the stage): dec (decimals), extra (more statistics), fig (figure type), out (outlier rule)
  const OUT_RULE = { '1.5': 'beyond 1.5 × IQR', '3': 'beyond 3 × IQR', z3: '|z| > 3' };
  function outFence(vals, rule) {
    if (vals.length < 4 || !OUT_RULE[rule]) return null;
    if (rule === 'z3') { const m = S.mean(vals), sd = S.sd(vals); return [m - 3 * sd, m + 3 * sd]; }
    const q1 = S.quantile(vals, 0.25), q3 = S.quantile(vals, 0.75), k = +rule * (q3 - q1); return [q1 - k, q3 + k];
  }
  // skewness and excess kurtosis with their standard errors, as in SPSS
  function shape(a) {
    const n = a.length; if (n < 4) return null;
    const m = S.mean(a), sd = S.sd(a); if (!(sd > 0)) return null;
    const z3 = S.sum(a.map(v => ((v - m) / sd) ** 3)), z4 = S.sum(a.map(v => ((v - m) / sd) ** 4));
    const skew = n / ((n - 1) * (n - 2)) * z3, kurt = n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)) * z4 - 3 * (n - 1) ** 2 / ((n - 2) * (n - 3));
    const ses = Math.sqrt(6 * n * (n - 1) / ((n - 2) * (n + 1) * (n + 3))), sek = 2 * ses * Math.sqrt((n * n - 1) / ((n - 3) * (n + 5)));
    return { skew, ses, kurt, sek };
  }
  function explore(data, cfg, xo = {}) {
    S.setConf((+cfg.options.confLevel || 95) / 100);
    [data, cfg] = withValueLabels(data, cfg);
    [data, cfg] = withItemGroups(data, cfg);
    TP_TIME = cfg.tpTime || {};
    const opts = cfg.options, alpha = opts.alpha, d = xo.dec !== undefined && xo.dec !== '' ? +xo.dec : opts.decimals;
    setRO(opts);
    normality = normalityTest(opts.normality);
    FMT = { pDig: +opts.pDigits || 3, sig: opts.sigSym ?? '*', mean: opts.meanStyle || 'pm', iqr: opts.iqrStyle || 'dash', pct: opts.pctDecimals ?? 1, pLead: opts.pLead !== false && +opts.pLead !== 0, cat: opts.catFormat || 'npct' };
    const groups = cfg.groupOrder.filter(g => cfg.groupInclude[g] !== false), gl = groups.map(g => cfg.groupLabels[g] || g), k = groups.length;
    const rows = data.rows.filter(r => groups.includes(groupOf(cfg, r))), byGroup = groups.map(g => rows.filter(r => groupOf(cfg, r) === g));
    const nName = opts.normality === 'ks' ? 'Kolmogorov-Smirnov' : opts.normality === 'skewkurt' ? 'Skewness/kurtosis z' : 'Shapiro-Wilk';
    const F = (x, dd = d) => x === null || x === undefined || !isFinite(x) ? '—' : fmt(x, dd), P = p => fmtP(p, alpha);
    const ci = (a, b, dd = d) => isFinite(a) && isFinite(b) ? `${fmt(a, dd)} to ${fmt(b, dd)}` : '—';
    const used = new Set(), yes = '✓';
    const descHead = ['', 'n', 'Missing', 'Mean', 'SD', 'SE', '95% CI of the mean', 'Median', 'IQR', 'Min', 'Max', `${nName} P`];
    const descRow = (name, vals, miss) => {
      const dd = S.describe(vals), nt = vals.length >= 3 ? normality(vals) : null, se = dd.n > 1 ? dd.sd / Math.sqrt(dd.n) : NaN;
      const h = dd.n > 1 ? jStat.studentt.inv(S.QU(), dd.n - 1) * se : NaN;
      return [name, String(dd.n || 0), String(miss), F(dd.mean), F(dd.sd), F(se), ci(dd.mean - h, dd.mean + h), F(dd.median), dd.n ? `${F(dd.q1)} - ${F(dd.q3)}` : '—', F(dd.min), F(dd.max),
        nt ? `${P(nt.p)}${nt.p > 0.05 ? ' (normal)' : ' (non-normal)'}` : '—'];
    };
    // the between-group tests of one numeric measurement, the one used in the report marked ✓
    const numericTests = (gv, dist, vtest) => {
      const ok = gv.filter(x => x.length >= 2).length === k;
      if (k < 2 || !ok) return null;
      const chosen = analyzeNumeric(gv, dist, used, opts, vtest).test, out = [];
      out.push(["Levene's test (equal variances)", '', '', P(S.levene(gv)), '', '']);
      if (k === 2) {
        const t = S.tTest(gv[0], gv[1], true), w = S.tTest(gv[0], gv[1], false), m = S.mannWhitney(gv[0], gv[1]), hl = S.hodgesLehmann(gv[0], gv[1]);
        out.push(["Student's t-test", `t = ${F(t.t, 2)}`, F(t.df, 0), P(t.p), `MD = ${F(t.diff)} (${ci(t.lo, t.hi)})`, chosen === 't-test' ? yes : '']);
        out.push(["Welch's t-test", `t = ${F(w.t, 2)}`, F(w.df, 1), P(w.p), `MD = ${F(w.diff)} (${ci(w.lo, w.hi)})`, chosen === 'Welch t-test' ? yes : '']);
        out.push(['Mann-Whitney U test', `U = ${F(m.U, 1)}, z = ${F(m.z, 2)}`, '', P(m.p), `HL median difference = ${F(hl.diff)} (${ci(hl.lo, hl.hi)}), r = ${F(m.r, 2)}`, chosen === 'Mann-Whitney' ? yes : '']);
        // robust and Bayesian views of the same comparison
        if (gv[0].length >= 5 && gv[1].length >= 5) { const yu = S.yuen(gv[0], gv[1]); out.push(["Yuen's trimmed-means t-test (20%)", `t = ${F(yu.t, 2)}`, F(yu.df, 1), P(yu.p), `trimmed-mean difference = ${F(yu.diff)}`, '']); }
        const es = S.effectSizes(gv[0], gv[1]), bf = S.bayesFactorT(t.t, gv[0].length, gv[1].length);
        out.push(['Bayes factor (JZS, r = 0.707)', `BF₁₀ = ${F(bf, 2)}`, '', '', bf >= 3 ? 'evidence for a difference' : bf <= 1 / 3 ? 'evidence for no difference' : 'inconclusive', '']);
        out.push(['Effect sizes', '', '', '', `Hedges g = ${F(es.g, 2)}, Glass Δ = ${F(es.glass, 2)}, Cliff's δ = ${F(es.cliff, 2)}`, '']);
      } else {
        const an = S.anova(gv), wa = S.welchAnova(gv), kw = S.kruskalWallis(gv);
        out.push(['One-way ANOVA', `F = ${F(an.F, 2)}`, `${an.df1}, ${an.df2}`, P(an.p), `η² = ${F(an.etaSq, 3)}`, chosen === 'ANOVA' ? yes : '']);
        out.push(["Welch's ANOVA", `F = ${F(wa.F, 2)}`, `${F(wa.df1, 0)}, ${F(wa.df2, 1)}`, P(wa.p), '', chosen === 'Welch ANOVA' ? yes : '']);
        out.push(['Kruskal-Wallis test', `H = ${F(kw.H, 2)}`, String(kw.df), P(kw.p), `ε² = ${F(kw.etaSq, 3)}`, chosen === 'Kruskal-Wallis' ? yes : '']);
        const bfm = S.brownForsytheMeans(gv); out.push(['Brown-Forsythe test of means', `F* = ${F(bfm.F, 2)}`, `${bfm.df1}, ${F(bfm.df2, 1)}`, P(bfm.p), '', '']);
        const jt = S.jonckheere(gv); out.push(['Jonckheere-Terpstra (trend over the groups in their order)', `z = ${F(jt.z, 2)}`, '', P(jt.p), '', '']);
      }
      return { cat: 'tests', title: 'Comparison between the groups', head: ['Test', 'Statistic', 'df', 'P value', 'Effect size (95% CI)', 'In the report'], rows: out };
    };
    const pairTable = gv => {
      if (k < 3 || gv.some(x => x.length < 2)) return null;
      const tk = S.tukey(gv), gh = S.gamesHowell(gv), dn = S.dunn(gv);
      return { cat: 'pairs', title: 'Pairwise comparisons', head: ['Pair', 'Tukey P', 'Mean difference (95% CI)', 'Games-Howell P', 'Dunn P (Bonferroni)', 'Mann-Whitney P (unadjusted)'],
        rows: pairs(k).map(([i, j], q) => [`${gl[i]} vs ${gl[j]}`, P(tk[q].p), `${F(tk[q].diff)} (${ci(tk[q].lo, tk[q].hi)})`, P(gh[q].p), P(dn[q].p), P(S.mannWhitney(gv[i], gv[j]).p)]) };
    };
    // more statistics: shape, spread and both normality tests; outliers by the chosen rule
    const extraTable = named => ({ cat: 'extra', title: 'More statistics', head: ['', 'Skewness (SE)', 'Kurtosis (SE)', 'CV %', 'Geometric mean', 'Mode', '5th – 95th percentile', 'Shapiro-Wilk W (P)', 'K-S Lilliefors D (P)', `Outliers (${OUT_RULE[xo.out || '1.5'] || 'none'})`],
      rows: named.map(([name, a]) => {
        const sh = shape(a), m = a.length ? S.mean(a) : NaN, sd = a.length > 1 ? S.sd(a) : NaN, sw = a.length >= 3 ? S.shapiroWilk(a) : null, lf = a.length >= 4 ? S.lilliefors(a) : null;
        const cnt = {}; a.forEach(v => { cnt[v] = (cnt[v] || 0) + 1; }); const top = Math.max(0, ...Object.values(cnt)), modes = Object.keys(cnt).filter(k2 => cnt[k2] === top);
        const fence = outFence(a, xo.out || '1.5'), outs = fence ? a.filter(v => v < fence[0] || v > fence[1]).length : null;
        return [name, sh ? `${F(sh.skew, 2)} (${F(sh.ses, 2)})` : '—', sh ? `${F(sh.kurt, 2)} (${F(sh.sek, 2)})` : '—', isFinite(m) && m !== 0 ? F(100 * sd / Math.abs(m), 1) : '—',
          a.length && a.every(v => v > 0) ? F(Math.exp(S.mean(a.map(Math.log)))) : '—', top > 1 && modes.length <= 3 ? modes.map(x => F(+x)).join(', ') : '—',
          a.length >= 2 ? `${F(S.quantile(a, 0.05))} – ${F(S.quantile(a, 0.95))}` : '—', sw ? `${F(sw.W, 3)} (${P(sw.p)})` : '—', lf ? `${F(lf.D, 3)} (${P(lf.p)})` : '—', outs === null ? '—' : String(outs)];
      }) });
    // figures of the stage: box (default), violin, histogram, normal Q-Q plot or means with 95% CI
    const ciH = a => a.length > 1 ? jStat.studentt.inv(S.QU(), a.length - 1) * S.sd(a) / Math.sqrt(a.length) : null;
    const numSpec = (gv, label, f0) => {
      const f = f0 || xo.fig || 'auto';
      if (f === 'violin') return { type: 'violin', perGroup: true, points: true, categories: gl, yLabel: label, series: [{ name: label, data: gv }] };
      if (f === 'qq') return { type: 'qq', yLabel: label, series: gl.map((g, i) => ({ name: g, data: gv[i] })), ...(k < 2 ? { legend: false } : {}) };
      if (f === 'meanci') return { type: 'line', noLine: true, perGroup: true, categories: gl, yLabel: label, series: [{ name: label, values: gv.map(a => a.length ? S.mean(a) : NaN), err: gv.map(ciH) }] };
      if (f === 'hist') {
        const all = gv.flat(); if (!all.length) return null;
        const sc = niceScale(Math.min(...all), Math.max(...all), 8), edges = [];
        for (let e = sc.min; e < sc.max - 1e-9; e += sc.step) edges.push(e);
        const bin = v => Math.min(edges.length - 1, Math.floor((v - sc.min) / sc.step + 1e-9));
        return { type: 'bar', integer: true, categories: edges.map(e => `${fmt(e, d)}-${fmt(e + sc.step, d)}`), xLabel: label, yLabel: 'Number of patients', ...(k < 2 ? { legend: false } : {}),
          series: gl.map((g, i) => { const n = new Array(edges.length).fill(0); gv[i].forEach(v => n[bin(v)]++); return { name: g, values: n }; }) };
      }
      return { type: 'box', perGroup: true, points: true, categories: gl, yLabel: label, series: [{ name: label, data: gv }] };
    };
    // effect estimates for every pair of groups: mean difference with its Tukey 95% CI and P, Hodges-Lehmann median difference with its 95% CI,
    // and the non-parametric P (Mann-Whitney for two groups; Dunn (Bonferroni) — or Mann-Whitney with the chosen adjustment — for three or more)
    const npName = k === 2 ? 'Mann-Whitney P' : opts.dunn ? 'Dunn P (Bonferroni)' : `Mann-Whitney P${opts.mwAdjust === 'bonferroni' ? ' (Bonferroni)' : opts.mwAdjust === 'holm' ? ' (Holm)' : ''}`;
    const effRows = gv => {
      if (k < 2 || gv.some(x => x.length < 2)) return null;
      const tk = S.tukey(gv), dn = k > 2 && opts.dunn ? S.dunn(gv) : null;
      let mw = pairs(k).map(([i, j]) => S.mannWhitney(gv[i], gv[j]).p);
      if (k > 2 && !dn && (opts.mwAdjust === 'bonferroni' || opts.mwAdjust === 'holm')) mw = opts.mwAdjust === 'holm' ? S.holm(mw) : mw.map(x => S.bonferroni(x, mw.length));
      return pairs(k).map(([i, j], q) => { const hl = S.hodgesLehmann(gv[i], gv[j]);
        return [`${gl[i]} vs ${gl[j]}`, `${F(tk[q].diff)} (${ci(tk[q].lo, tk[q].hi)})`, P(tk[q].p), `${F(hl.diff)} (${ci(hl.lo, hl.hi)})`, P(dn ? dn[q].p : mw[q])]; });
    };
    const EFF_HEAD = ['Pair', 'Mean difference (95% CI)', 'Tukey P', 'HL median difference (95% CI)', npName];
    const EFF_NOTE = `Differences are the first group minus the second. Mean differences with Tukey-adjusted 95% CI and P values; HL: Hodges-Lehmann median difference with its 95% CI and the ${npName.replace(/ P/, '')} P value.`;
    const items = [];
    for (const v of effectiveVariables(cfg)) {
      const it = { id: v.id, label: v.label, kind: v.kind === 'repeated' ? 'repeated' : v.type, tables: [], spec: null, summary: '',
        cols: v.cols.map(c => ({ col: c.col, label: v.kind === 'repeated' ? (c.label || cfg.tpLabels[c.tp] || c.tp) : v.label })) };
      if (v.kind !== 'repeated' && v.type === 'numeric') {
        const col = v.cols[0].col, gv = byGroup.map(rs => rs.map(r => toNum(r[col])).filter(isFinite)), miss = byGroup.map(rs => rs.filter(r => !isFinite(toNum(r[col]))).length);
        it.tables.push({ cat: 'desc', title: 'Descriptive statistics', head: descHead, rows: [...gv.map((x, g) => descRow(gl[g], x, miss[g])), ...(k > 1 ? [descRow('All patients', gv.flat(), S.sum(miss))] : [])] });
        const t = numericTests(gv, v.dist, v.test); if (t) it.tables.push(t);
        const pt = pairTable(gv); if (pt) it.tables.push(pt);
        const er = effRows(gv); if (er) it.effects = { title: 'Pairwise comparisons and effect estimates', head: EFF_HEAD, rows: er, note: EFF_NOTE };
        if (xo.extra) it.tables.push(extraTable([...gl.map((g, i) => [g, gv[i]]), ...(k > 1 ? [['All patients', gv.flat()]] : [])]));
        it.spec = numSpec(gv, v.label);
        const used2 = new Set(), res = k > 1 && gv.every(x => x.length >= 2) ? analyzeNumeric(gv, v.dist, used2, opts, v.test) : null;
        it.sig = !!res && res.p <= alpha;
        const nn = gv.map(x => x.length >= 3 ? normality(x) : null).filter(Boolean);
        Object.assign(it, { n: gv.flat().length, test: res ? TEST_NAME[res.test] || res.test : '', p: res ? res.p : NaN,
          normal: nn.length ? (nn.every(r => r.p > 0.05) ? 'normal' : `non-normal (${nn.filter(r => r.p <= 0.05).length} of ${nn.length} groups)`) : '—' });
        // normality P of each group, and whether the parametric and non-parametric tests disagree on significance
        it.normPs = gv.map(x => { const t = x.length >= 3 ? normality(x) : null; return t && isFinite(t.p) ? t.p : NaN; }); // no test (too few or equal values): no P
        if (k >= 2 && gv.every(x => x.length >= 2)) it.levP = S.levene(gv);
        if (k >= 2 && gv.every(x => x.length >= 2)) { const pp = k === 2 ? S.tTest(gv[0], gv[1]).p : S.anova(gv).p, pn = k === 2 ? S.mannWhitney(gv[0], gv[1]).p : S.kruskalWallis(gv).p;
          it.disagree = isFinite(pp) && isFinite(pn) && (pp <= alpha) !== (pn <= alpha); }
        // the figure the report draws (🎲 Generate the data): parametric → bar of the mean ± SD (or SEM / 95% CI), non-parametric → box plot, or the chart chosen for the variable
        if (xo.fig === 'report') { const flat = gv.flat(), nt0 = flat.length >= 3 ? normality(flat) : null, par = res ? res.param : v.dist === 'param' || (v.dist !== 'nonparam' && !(nt0 && nt0.p <= 0.05));
          const ch = v.chart && v.chart !== 'auto' && v.chart !== 'none' ? v.chart : k < 2 ? (opts.chartStyle === 'box' ? 'box' : opts.chartStyle === 'bar' ? 'bar' : 'hist') : (par && opts.chartStyle !== 'box' ? 'bar' : 'box');
          const ds = gv.map(x => x.length ? { n: x.length, mean: S.mean(x), sd: x.length > 1 ? S.sd(x) : 0, median: S.quantile(x, 0.5), q1: S.quantile(x, 0.25), q3: S.quantile(x, 0.75) } : { n: 0, mean: NaN, sd: NaN, median: NaN, q1: NaN, q3: NaN });
          const eb = d0 => opts.errorBar === 'sem' ? d0.sd / Math.sqrt(d0.n) : opts.errorBar === 'ci' && d0.n > 1 ? jStat.studentt.inv(S.QU(), d0.n - 1) * d0.sd / Math.sqrt(d0.n) : d0.sd;
          if (ch === 'bar' || ch === 'line') it.spec = { type: 'bar', perGroup: true, categories: gl, yLabel: v.label, series: [par ? { name: v.label, values: ds.map(d0 => d0.mean), err: ds.map(eb) } : { name: v.label, values: ds.map(d0 => d0.median), lo: ds.map(d0 => d0.q1), hi: ds.map(d0 => d0.q3) }] };
          else if (ch === 'hist') it.spec = numSpec(gv, v.label, 'hist');
          else if (ch === 'violin' || ch === 'dot') it.spec = { type: ch, perGroup: true, categories: gl, yLabel: v.label, points: true, median: !par, series: [{ name: v.label, data: gv }] };
          else if (ch === 'meanci') it.spec = numSpec(gv, v.label, 'meanci');
          else it.spec = { type: 'box', perGroup: true, points: !!opts.points, categories: gl, yLabel: v.label, series: [{ name: v.label, data: gv }] };
          it.figWhy = par ? 'parametric: mean' : 'non-parametric: median'; }
        it.summary = res ? `Report: ${res.param ? 'parametric' : 'non-parametric'} (${v.dist === 'auto' ? 'from the normality test' : 'set by you'}), ${TEST_NAME[res.test] || res.test}, P ${pTxt(res.p)}.` : `Distribution: ${gv.flat().length >= 3 && normality(gv.flat()) && normality(gv.flat()).p <= 0.05 ? 'non-normal' : 'normal'} by ${nName}.`;
      } else if (v.kind !== 'repeated') {
        const col = v.cols[0].col, gv = byGroup.map(rs => rs.map(r => toCat(r[col])).filter(x => x !== null));
        const present = [...new Set(gv.flat())], levels = catLevels(v, present);
        const tab = levels.map(l => gv.map(x => x.filter(y => y === l).length)), ns = gv.map(x => x.length), N = S.sum(ns);
        const cell = (c, n) => npc(c, n ? 100 * c / n : 0, n);
        it.tables.push({ cat: 'desc', title: 'Frequencies', head: ['', ...gl.map((g, i) => `${g} (n=${ns[i]})`), ...(k > 1 ? [`Total (n=${N})`] : [])],
          rows: [...levels.map((l, li) => [l, ...tab[li].map((c, g) => cell(c, ns[g])), ...(k > 1 ? [cell(S.sum(tab[li]), N)] : [])]),
            ['Missing', ...byGroup.map(rs => String(rs.filter(r => toCat(r[col]) === null).length)), ...(k > 1 ? [String(byGroup.flat().filter(r => toCat(r[col]) === null).length)] : [])]] });
        const nonEmpty = tab.filter(r => S.sum(r) > 0);
        if (k > 1 && nonEmpty.length >= 2) {
          const cs = S.chiSquare(nonEmpty), cres = analyzeCategorical(gv, levels, used, opts, v.ordinal ? v.ordTest || 'rank' : null, v.test), chosen = cres.test, out = [];
          it.sig = cres.p <= alpha;
          Object.assign(it, { test: TEST_NAME[cres.test] || cres.test, p: cres.p });
          out.push(['Chi-square test', `χ² = ${F(cs.chi, 2)}`, String(cs.df), P(cs.p), `smallest expected count ${F(cs.minE, 1)}; ${F(100 * cs.pctSmall, 0)}% of cells < 5`, chosen === 'Chi-square' ? yes : '']);
          if (nonEmpty.length === 2 && k === 2) out.push(["Fisher's exact test", '', '', P(S.fisher2x2(nonEmpty).p), '', chosen === "Fisher's exact" ? yes : '']);
          it.tables.push({ cat: 'tests', title: 'Comparison between the groups', head: ['Test', 'Statistic', 'df', 'P value', 'Note', 'In the report'], rows: out });
          if (levels.length === 2) {
            const eff = pairs(k).map(([i, j]) => { const rr = S.relativeRisk(tab, 0, i, j), or = S.oddsRatio(tab, 0, i, j);
              return [`${gl[i]} vs ${gl[j]}`, rr ? `${F(rr.rr, 2)} (${ci(rr.lo, rr.hi, 2)})` : '—', or ? `${F(or.or, 2)} (${ci(or.lo, or.hi, 2)})` : '—']; });
            it.tables.push({ cat: 'tests', title: `Effect of “${levels[0]}”`, head: ['Pair', 'Relative risk (95% CI)', 'Odds ratio (95% CI)'], rows: eff });
          }
          const pw = k > 2 ? S.chiSquarePairwise(tab, opts.fisher, opts.chiAdjust || 'bonferroni') : null, adjName = { holm: 'Holm', none: 'no correction' }[opts.chiAdjust] || 'Bonferroni';
          if (pw) it.tables.push({ cat: 'pairs', title: `Pairwise comparisons (${adjName})`, head: ['Pair', 'P value'], rows: pw.map(q => [`${gl[q.i]} vs ${gl[q.j]}`, P(q.p)]) });
          // relative risk of the first category for each pair, with the pairwise P (the overall test for two groups)
          const two = levels.length === 2;
          it.effects = { title: 'Pairwise comparisons and effect estimates', head: ['Pair', ...(two ? [`Relative risk of “${levels[0]}” (95% CI)`, 'Odds ratio (95% CI)'] : []), k > 2 ? `P value (${adjName})` : 'P value'],
            rows: pairs(k).map(([i, j], q) => { const rr = two ? S.relativeRisk(tab, 0, i, j) : null, or = two ? S.oddsRatio(tab, 0, i, j) : null;
              return [`${gl[i]} vs ${gl[j]}`, ...(two ? [rr ? `${F(rr.rr, 2)} (${ci(rr.lo, rr.hi, 2)})` : '—', or ? `${F(or.or, 2)} (${ci(or.lo, or.hi, 2)})` : '—'] : []), P(pw ? pw[q].p : cres.p)]; }),
            note: `${two ? `Relative risk and odds ratio of “${levels[0]}” in the first group of each pair compared with the second. ` : ''}${k > 2 ? `P values: ${opts.fisher ? 'Chi-square or Fisher' : 'Chi-square'} test between each two groups, ${opts.chiAdjust === 'none' ? 'without correction' : `${adjName}-adjusted`}.` : `P value: ${TEST_NAME[cres.test] || cres.test}.`}` };
        }
        Object.assign(it, { n: N, normal: '—' }); if (it.test === undefined) Object.assign(it, { test: '', p: NaN });
        it.spec = { type: 'bar', percent: true, labels: true, categories: gl, yLabel: '% of the patients', series: levels.map((l, li) => ({ name: l, values: tab[li].map((c, g) => ns[g] ? 100 * c / ns[g] : 0) })) };
      } else {
        const tps = v.cols.map(c => c.label || cfg.tpLabels[c.tp] || c.tp), T = tps.length;
        const per = v.cols.map(c => byGroup.map(rs => rs.map(r => toNum(r[c.col])).filter(isFinite)));
        const missAt = (c, g) => byGroup[g].filter(r => !isFinite(toNum(r[c.col]))).length;
        it.tables.push({ cat: 'desc', title: 'Descriptive statistics', head: ['Timepoint', ...descHead.slice(0)], rows: v.cols.flatMap((c, t) => gl.map((g, gi) => [tps[t], ...descRow(g, per[t][gi], missAt(c, gi))])) });
        if (xo.extra) it.tables.push(extraTable(v.cols.flatMap((c, t) => gl.map((g, gi) => [k > 1 ? `${tps[t]} · ${g}` : tps[t], per[t][gi]]))));
        if (k > 1) {
          const out = per.map((gv, t) => {
            if (gv.some(x => x.length < 2)) return [tps[t], '—', '—', '—'];
            const par = k === 2 ? S.tTest(gv[0], gv[1], true) : S.anova(gv), non = k === 2 ? S.mannWhitney(gv[0], gv[1]) : S.kruskalWallis(gv);
            if (Math.min(par.p, non.p) <= alpha) it.sig = true;
            return [tps[t], P(par.p), P(non.p), k === 2 ? `${F(par.diff)} (${ci(par.lo, par.hi)})` : `η² = ${F(par.etaSq, 3)}`];
          });
          const er = per.map((gv, t) => (effRows(gv) || []).map(r => [tps[t], ...r])).flat();
          if (er.length) it.effects = { title: 'Pairwise comparisons and effect estimates at each timepoint', head: ['Timepoint', ...EFF_HEAD], rows: er, note: EFF_NOTE };
          it.tables.push({ cat: 'tests', title: 'Between the groups at each timepoint', head: ['Timepoint', k === 2 ? "Student's t-test P" : 'ANOVA P', k === 2 ? 'Mann-Whitney P' : 'Kruskal-Wallis P', k === 2 ? 'Mean difference (95% CI)' : 'Effect size'], rows: out });
        }
        const mats = byGroup.map(rs => rs.map(r => v.cols.map(c => toNum(r[c.col]))).filter(a => a.every(isFinite)));
        let wSig = false;
        if (T >= 3 && mats.some(m => m.length)) { const mc = S.mauchly(mats.filter(m => m.length)); if (mc) it.sph = mc; } // numeric repeated measures only
        const within = mats.map((Y, g) => {
          if (Y.length < 3) return [gl[g], String(Y.length), '—', '—', '—'];
          const col = j => Y.map(r => r[j]);
          if (T === 2) { const pt = S.pairedT(col(1), col(0)), w = S.wilcoxonSigned(col(1), col(0)); if (Math.min(pt.p, w.p) <= alpha) wSig = true;
            return [gl[g], String(Y.length), `t = ${F(pt.t, 2)}, P ${pTxt(pt.p)}`, `z = ${F(w.z, 2)}, P ${pTxt(w.p)}`, `${F(pt.diff)} (${ci(pt.lo, pt.hi)})`]; }
          const ra = S.rmAnova(Y), fr = S.friedman(Y); if (Math.min(ra.p, fr.p) <= alpha) wSig = true;
          return [gl[g], String(Y.length), `F = ${F(ra.F, 2)}; GG ε = ${F(ra.eps, 3)}, P ${pTxt(ra.p)}; HF ε = ${F(ra.epsHF, 3)}, P ${pTxt(ra.pHF)}; uncorrected P ${pTxt(ra.pUnc)}`, `χ² = ${F(fr.chi, 2)}, P ${pTxt(fr.p)}`, ''];
        });
        it.tables.push({ cat: 'time', title: 'Change over time within each group (patients with every measurement)', head: ['Group', 'n', T === 2 ? 'Paired t-test' : 'Repeated-measures ANOVA', T === 2 ? 'Wilcoxon signed-rank' : 'Friedman test', T === 2 ? `Change ${tps[1]} − ${tps[0]} (95% CI)` : ''], rows: within });
        if (T > 2) {
          const post = [];
          mats.forEach((Y, g) => { if (Y.length < 3) return; const col = j => Y.map(r => r[j]);
            const pr = rmPairs(T), pt = adjust(pr.map(([a, b]) => S.pairedT(col(b), col(a)).p)), wx = adjust(pr.map(([a, b]) => S.wilcoxonSigned(col(b), col(a)).p));
            pr.forEach(([a, b], q) => post.push([gl[g], `${tps[b]} vs ${tps[a]}`, P(pt[q]), P(wx[q])])); });
          it.tables.push({ cat: 'time', title: `Comparisons ${POST_WHAT(tps)} (${ADJ_NAME[RO.adjust]})`, head: ['Group', 'Comparison', 'Paired t-test P', 'Wilcoxon P'], rows: post });
        }
        if (k > 1 && mats.every(Y => Y.length >= 2)) {
          const mx = S.mixedAnova(mats);
          it.tables.push({ cat: 'time', title: 'Mixed (split-plot) ANOVA', head: ['Effect', 'F', 'df', 'P value'], rows: [['Group', F(mx.group.F, 2), `${mx.group.df1}, ${mx.group.df2}`, P(mx.group.p)],
            ['Time (Greenhouse-Geisser)', F(mx.time.F, 2), `${mx.time.df1}, ${mx.time.df2}`, P(mx.time.p)], ['Group × time', F(mx.interaction.F, 2), `${mx.interaction.df1}, ${mx.interaction.df2}`, P(mx.interaction.p)]] });
        }
        if (wSig) it.sig = true;
        Object.assign(it, { n: mats.reduce((a2, Y) => a2 + Y.length, 0), normal: '—', p: NaN,
          test: `${tps.length} timepoints${k > 1 ? '; between groups and over time' : '; change over time'}` });
        const fT = xo.fig || 'auto';
        if (fT === 'box' || fT === 'violin') it.spec = { type: fT, categories: tps, yLabel: v.label, points: fT === 'box', ...(k < 2 ? { legend: false } : {}), series: gl.map((g, gi) => ({ name: g, data: per.map(gv => gv[gi]) })) };
        else it.spec = { type: 'line', categories: tps, yLabel: v.label, xLabel: 'Time', ...(k < 2 ? { legend: false } : {}), ...(fT === 'meanci' ? { errKind: 'ci' } : {}),
          series: gl.map((g, gi) => ({ name: g, values: per.map(gv => S.mean(gv[gi])), err: per.map(gv => fT === 'meanci' ? ciH(gv[gi]) : gv[gi].length > 1 ? S.sd(gv[gi]) : null) })),
          ...(fT === 'spaghetti' ? { individual: mats } : {}) };
      }
      items.push(it);
    }
    return { groups: gl, k, items };
  }

  /* ---------- value labels (1 = Male, 2 = Female) ---------- */
  // "1=Male, 2=Female" or "1: Male; 2: Female" → { 1: 'Male', 2: 'Female' }
  function parseValueLabels(t) {
    const m = {};
    String(t || '').split(/[,;\n]+/).forEach(p => { const x = p.match(/^\s*([^=:]+?)\s*[=:]\s*(.*?)\s*$/); if (x && x[2] !== '') m[x[1]] = x[2]; });
    return m;
  }
  // the analysis sees the labels in place of the codes; the sheet keeps its codes
  /* ---------- row filter: analyse only the rows that meet every condition (e.g. Age ≥ 18, Centre = A) ---------- */
  const FILTER_OPS = { eq: '=', ne: '≠', gt: '>', ge: '≥', lt: '<', le: '≤', between: 'between', in: 'is one of', blank: 'is blank', notblank: 'is not blank', has: 'contains' };
  const listOf = t => String(t ?? '').split(/[,;|]+/).map(x => x.trim()).filter(Boolean);
  function rowPasses(r, f) {
    const v = r[f.col], c = toCat(v), want = String(f.val ?? '').trim();
    if (f.op === 'blank') return c === null;
    if (f.op === 'notblank') return c !== null;
    if (c === null) return false;
    if (f.op === 'has') return c.toLowerCase().includes(want.toLowerCase());
    if (f.op === 'in') return listOf(want).some(w => { const a = toNum(v), b = toNum(w); return isFinite(a) && isFinite(b) ? a === b : c.toLowerCase() === w.toLowerCase(); });
    const a = toNum(v), b = toNum(want), num = isFinite(a) && isFinite(b);
    if (f.op === 'between') { const b2 = toNum(f.val2); return isFinite(a) && isFinite(b) && isFinite(b2) && a >= Math.min(b, b2) && a <= Math.max(b, b2); }
    if (f.op === 'eq') return num ? a === b : c.toLowerCase() === want.toLowerCase();
    if (f.op === 'ne') return num ? a !== b : c.toLowerCase() !== want.toLowerCase();
    if (!num) return false;
    return f.op === 'gt' ? a > b : f.op === 'ge' ? a >= b : f.op === 'lt' ? a < b : a <= b;
  }
  const activeFilters = cfg => (cfg.rowFilter || []).filter(f => f && f.on !== false && f.col && f.op && (['blank', 'notblank'].includes(f.op) || (String(f.val ?? '').trim() !== '' && (f.op !== 'between' || String(f.val2 ?? '').trim() !== ''))));
  // the conditions joined by AND / OR (AND first, as in SPSS), with brackets: f.join is how a condition joins the one before it, f.open / f.close its brackets
  const condTree = fs => fs.some(f => f.join === 'or' || +f.open > 0 || +f.close > 0);
  function condEval(fs, r) {
    if (!condTree(fs)) return fs.every(f => rowPasses(r, f));
    const tk = []; fs.forEach((f, i) => { if (i) tk.push(f.join === 'or' ? 'or' : 'and'); for (let k = 0; k < (+f.open || 0); k++) tk.push('('); tk.push(f); for (let k = 0; k < (+f.close || 0); k++) tk.push(')'); });
    let i = 0;
    const atom = () => { const t = tk[i]; if (t === '(') { i++; const x = orE(); if (tk[i] === ')') i++; return x; } i++; return t && typeof t === 'object' ? rowPasses(r, t) : false; };
    const andE = () => { let x = atom(); while (tk[i] === 'and') { i++; const y = atom(); x = x && y; } return x; };
    const orE = () => { let x = andE(); while (tk[i] === 'or') { i++; const y = andE(); x = x || y; } return x; };
    const out = orE(); return out;
  }
  // an optional random sample (seeded, so the same seed gives the same patients), taken after the conditions; the sheet order is kept
  // kind 'exact' (default): exactly n patients, from the first `from` rows when given; kind 'pct': about pct% of the patients
  const sampleOn = cfg => !!(cfg.sample && cfg.sample.on && (cfg.sample.kind === 'pct' ? +cfg.sample.pct > 0 && +cfg.sample.pct < 100 : +cfg.sample.n >= 2));
  const rangeOn = cfg => { const c = cfg.caseRange; return !!(c && c.on && (c.dateCol ? (c.d1 || c.d2) : (+c.from > 0 || +c.to > 0))); };
  const fvarOn = cfg => !!(cfg.filterVar && cfg.filterVar.on && cfg.filterVar.col);
  const selectionOn = cfg => !!(activeFilters(cfg).length || sampleOn(cfg) || rangeOn(cfg) || fvarOn(cfg));
  const dateOf = x => { if (x === null || x === undefined || x === '') return NaN; if (x instanceof Date) return x.getTime(); const n = toNum(x); if (isFinite(n) && n > 20000 && n < 80000) return Math.round((n - 25569) * 864e5); const t = Date.parse(String(x)); return isFinite(t) ? t : NaN; };
  const flagOn = x => { const c = toCat(x); if (c === null) return false; const n = toNum(x); if (isFinite(n)) return n !== 0; return !/^(no|n|false|0|none|absent|negative|-)$/i.test(c.trim()); };
  function filterRows(cfg, rows) {
    let out = rows;
    if (rangeOn(cfg)) { const c = cfg.caseRange;
      if (c.dateCol) { const a = c.d1 ? dateOf(c.d1) : -Infinity, b = c.d2 ? dateOf(c.d2) + 864e5 - 1 : Infinity; out = out.filter(r => { const t = dateOf(r[c.dateCol]); return isFinite(t) && t >= a && t <= b; }); }
      else { const a = Math.max(1, +c.from || 1), b = +c.to > 0 ? +c.to : Infinity; out = out.filter((_, i) => i + 1 >= a && i + 1 <= b); } }
    if (fvarOn(cfg)) out = out.filter(r => flagOn(r[cfg.filterVar.col]));
    const fa = activeFilters(cfg), fs = fa.filter(f => !f.sys), fx = fa.filter(f => f.sys); // sys: added by the app (subgroups), always joined by AND
    if (fs.length) out = out.filter(r => condEval(fs, r)); if (fx.length) out = out.filter(r => fx.every(f => rowPasses(r, f)));
    if (sampleOn(cfg)) {
      let s = (+cfg.sample.seed || 1) >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      if (cfg.sample.kind === 'pct') { const q = +cfg.sample.pct / 100; out = out.filter(() => rnd() < q); }
      else { const pool = +cfg.sample.from > 0 ? out.slice(0, +cfg.sample.from) : out;
        if (pool.length > +cfg.sample.n || pool !== out) { const ix = pool.map((_, i) => i); for (let i = ix.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ix[i], ix[j]] = [ix[j], ix[i]]; }
          const keep = new Set(ix.slice(0, +cfg.sample.n)); out = pool.filter((_, i) => keep.has(i)); } }
    }
    return out;
  }
  const condWords = (cfg, f) => `${columnLabel(cfg, f.col)} ${FILTER_OPS[f.op]}${['blank', 'notblank'].includes(f.op) ? '' : f.op === 'between' ? ` ${f.val} and ${f.val2}` : f.op === 'in' ? ` ${listOf(f.val).join(', ')}` : ' ' + f.val}`;
  const condText = cfg => { const fs = activeFilters(cfg).filter(f => !f.sys); if (!condTree(fs)) return fs.map(f => condWords(cfg, f)).join(' and ');
    return fs.map((f, i) => `${i ? (f.join === 'or' ? ' or ' : ' and ') : ''}${'('.repeat(+f.open || 0)}${condWords(cfg, f)}${')'.repeat(+f.close || 0)}`).join(''); };
  const filterText = cfg => { const c = cfg.caseRange, sm = cfg.sample || {}, pre = [];
    if (rangeOn(cfg)) pre.push(c.dateCol ? `${columnLabel(cfg, c.dateCol)} ${c.d1 && c.d2 ? `from ${c.d1} to ${c.d2}` : c.d1 ? `from ${c.d1}` : `up to ${c.d2}`}` : `rows ${+c.from || 1} to ${+c.to > 0 ? +c.to : 'the last'} of the sheet`);
    if (fvarOn(cfg)) pre.push(`${columnLabel(cfg, cfg.filterVar.col)} = yes`);
    const cond = [...pre, condText(cfg)].filter(Boolean).join(' and ');
    return [cond, sampleOn(cfg) ? `${cond ? 'from whom ' : ''}${sm.kind === 'pct' ? `a random sample of about ${+sm.pct}% of the patients was drawn` : `a random sample of ${+sm.n} patients${+sm.from > 0 ? ` (from the first ${+sm.from})` : ''} was drawn`} (seed ${+sm.seed || 1})` : ''].filter(Boolean).join(', '); };
  const hasCond = cfg => !!(activeFilters(cfg).length || rangeOn(cfg) || fvarOn(cfg));

  // abbreviations that explain themselves in a footnote when the option is on
  const ABBR = { BMI: 'Body mass index', VAS: 'Visual analogue scale', NRS: 'Numeric rating scale', SBP: 'Systolic blood pressure', DBP: 'Diastolic blood pressure', MAP: 'Mean arterial pressure',
    HR: 'Heart rate', RR: 'Respiratory rate', SpO2: 'Peripheral oxygen saturation', CRP: 'C-reactive protein', ESR: 'Erythrocyte sedimentation rate', WBC: 'White blood cells', TLC: 'Total leucocytic count',
    Hb: 'Haemoglobin', HbA1c: 'Glycated haemoglobin', FBG: 'Fasting blood glucose', RBS: 'Random blood sugar', ALT: 'Alanine aminotransferase', AST: 'Aspartate aminotransferase', eGFR: 'Estimated glomerular filtration rate',
    LDL: 'Low-density lipoprotein', HDL: 'High-density lipoprotein', TG: 'Triglycerides', TSH: 'Thyroid-stimulating hormone', INR: 'International normalised ratio', PT: 'Prothrombin time', ASA: 'American Society of Anesthesiologists',
    ICU: 'Intensive care unit', LOS: 'Length of stay', PONV: 'Postoperative nausea and vomiting', GCS: 'Glasgow coma scale', APACHE: 'Acute Physiology and Chronic Health Evaluation', SOFA: 'Sequential Organ Failure Assessment',
    WOMAC: 'Western Ontario and McMaster Universities Osteoarthritis Index', KL: 'Kellgren-Lawrence', FEV1: 'Forced expiratory volume in 1 second', FVC: 'Forced vital capacity', EF: 'Ejection fraction', LVEF: 'Left ventricular ejection fraction',
    PRP: 'Platelet-rich plasma', HA: 'Hyaluronic acid', DM: 'Diabetes mellitus', HTN: 'Hypertension', IHD: 'Ischaemic heart disease', CKD: 'Chronic kidney disease', COPD: 'Chronic obstructive pulmonary disease' };

  // more abbreviations: echocardiography, cardiology, anaesthesia, ICU, laboratory and others — added to both lists (labels and table footnotes)
  const ABBR_MORE = [
    // echocardiography
    ['LVEDD', 'Left ventricular end-diastolic diameter'], ['LVESD', 'Left ventricular end-systolic diameter'], ['LVEDV', 'Left ventricular end-diastolic volume'], ['LVESV', 'Left ventricular end-systolic volume'],
    ['LVIDd', 'Left ventricular internal diameter in diastole'], ['LVIDs', 'Left ventricular internal diameter in systole'], ['IVSd', 'Interventricular septal thickness in diastole'], ['IVS', 'Interventricular septum'],
    ['PWd', 'Posterior wall thickness in diastole'], ['LVPW', 'Left ventricular posterior wall'], ['LVM', 'Left ventricular mass'], ['LVMI', 'Left ventricular mass index'], ['RWT', 'Relative wall thickness'],
    ['FS', 'Fractional shortening'], ['GLS', 'Global longitudinal strain'], ['LAVI', 'Left atrial volume index'], ['LAD', 'Left atrial diameter'], ['LA', 'Left atrium'], ['RA', 'Right atrium'], ['RV', 'Right ventricle'], ['LV', 'Left ventricle'],
    ['TAPSE', 'Tricuspid annular plane systolic excursion'], ['RVSP', 'Right ventricular systolic pressure'], ['PASP', 'Pulmonary artery systolic pressure'], ['mPAP', 'Mean pulmonary artery pressure'], ['PAP', 'Pulmonary artery pressure'],
    ['TR', 'Tricuspid regurgitation'], ['MR', 'Mitral regurgitation'], ['AR', 'Aortic regurgitation'], ['MS', 'Mitral stenosis'], ['AS', 'Aortic stenosis'], ['AVA', 'Aortic valve area'], ['MVA', 'Mitral valve area'],
    ['E/A', 'Ratio of early to late mitral inflow velocity'], ["E/e'", 'Ratio of mitral inflow E velocity to early diastolic annular velocity'], ['DT', 'Deceleration time'], ['IVRT', 'Isovolumic relaxation time'],
    ['TDI', 'Tissue Doppler imaging'], ['TTE', 'Transthoracic echocardiography'], ['TEE', 'Transoesophageal echocardiography'], ['TOE', 'Transoesophageal echocardiography'], ['IVC', 'Inferior vena cava'], ['LVOT', 'Left ventricular outflow tract'],
    ['VTI', 'Velocity time integral'], ['RWMA', 'Regional wall motion abnormality'], ['WMSI', 'Wall motion score index'], ['SV', 'Stroke volume'], ['CO', 'Cardiac output'], ['CI', 'Cardiac index'],
    // cardiology
    ['ECG', 'Electrocardiogram'], ['EKG', 'Electrocardiogram'], ['MI', 'Myocardial infarction'], ['STEMI', 'ST-elevation myocardial infarction'], ['NSTEMI', 'Non-ST-elevation myocardial infarction'], ['ACS', 'Acute coronary syndrome'],
    ['UA', 'Unstable angina'], ['CAD', 'Coronary artery disease'], ['CABG', 'Coronary artery bypass grafting'], ['PCI', 'Percutaneous coronary intervention'], ['PTCA', 'Percutaneous transluminal coronary angioplasty'],
    ['LAD artery', 'Left anterior descending artery'], ['LCX', 'Left circumflex artery'], ['RCA', 'Right coronary artery'], ['LM', 'Left main coronary artery'], ['TIMI', 'Thrombolysis in Myocardial Infarction'],
    ['HFrEF', 'Heart failure with reduced ejection fraction'], ['HFpEF', 'Heart failure with preserved ejection fraction'], ['HFmrEF', 'Heart failure with mildly reduced ejection fraction'], ['HF', 'Heart failure'],
    ['BNP', 'B-type natriuretic peptide'], ['NT-proBNP', 'N-terminal pro-B-type natriuretic peptide'], ['cTnI', 'Cardiac troponin I'], ['cTnT', 'Cardiac troponin T'], ['hs-cTn', 'High-sensitivity cardiac troponin'], ['CK-MB', 'Creatine kinase-MB'],
    ['QTc', 'Corrected QT interval'], ['LBBB', 'Left bundle branch block'], ['RBBB', 'Right bundle branch block'], ['AVB', 'Atrioventricular block'], ['SVT', 'Supraventricular tachycardia'], ['VT', 'Ventricular tachycardia'], ['VF', 'Ventricular fibrillation'],
    ['ICD', 'Implantable cardioverter-defibrillator'], ['CRT', 'Cardiac resynchronisation therapy'], ['PPM', 'Permanent pacemaker'], ['TAVI', 'Transcatheter aortic valve implantation'], ['TAVR', 'Transcatheter aortic valve replacement'],
    ['ACEI', 'Angiotensin-converting enzyme inhibitor'], ['ARB', 'Angiotensin receptor blocker'], ['ARNI', 'Angiotensin receptor-neprilysin inhibitor'], ['MRA', 'Mineralocorticoid receptor antagonist'], ['SGLT2i', 'Sodium-glucose cotransporter-2 inhibitor'],
    ['DAPT', 'Dual antiplatelet therapy'], ['MACE', 'Major adverse cardiovascular events'], ['CHA2DS2-VASc', 'Congestive heart failure, Hypertension, Age ≥75 (2), Diabetes, Stroke (2), Vascular disease, Age 65–74, Sex category score'],
    ['HAS-BLED', 'Hypertension, Abnormal renal/liver function, Stroke, Bleeding, Labile INR, Elderly, Drugs/alcohol score'], ['GRACE', 'Global Registry of Acute Coronary Events'], ['PAD', 'Peripheral arterial disease'], ['CVD', 'Cardiovascular disease'],
    ['SCD', 'Sudden cardiac death'], ['PE', 'Pulmonary embolism'], ['CTA', 'Computed tomography angiography'], ['CMR', 'Cardiac magnetic resonance'], ['FFR', 'Fractional flow reserve'], ['IVUS', 'Intravascular ultrasound'],
    // anaesthesia and surgery
    ['GA', 'General anaesthesia'], ['RA block', 'Regional anaesthesia'], ['SA', 'Spinal anaesthesia'], ['EA', 'Epidural anaesthesia'], ['CSE', 'Combined spinal-epidural'], ['TAP', 'Transversus abdominis plane'], ['ESP', 'Erector spinae plane'],
    ['PECS', 'Pectoral nerve block'], ['QLB', 'Quadratus lumborum block'], ['TIVA', 'Total intravenous anaesthesia'], ['PCA', 'Patient-controlled analgesia'], ['PCEA', 'Patient-controlled epidural analgesia'], ['MAC', 'Minimum alveolar concentration'],
    ['BIS', 'Bispectral index'], ['ETCO2', 'End-tidal carbon dioxide'], ['EtCO2', 'End-tidal carbon dioxide'], ['ETT', 'Endotracheal tube'], ['LMA', 'Laryngeal mask airway'], ['RSI', 'Rapid sequence induction'], ['TOF', 'Train-of-four'],
    ['PONV', 'Postoperative nausea and vomiting'], ['POCD', 'Postoperative cognitive dysfunction'], ['POD', 'Postoperative delirium'], ['PACU', 'Post-anaesthesia care unit'], ['OR time', 'Operating room time'], ['NMB', 'Neuromuscular blockade'],
    ['MAP', 'Mean arterial pressure'], ['CVP', 'Central venous pressure'], ['IBP', 'Invasive blood pressure'], ['NIBP', 'Non-invasive blood pressure'], ['RASS', 'Richmond Agitation-Sedation Scale'], ['OAA/S', "Observer's Assessment of Alertness/Sedation"],
    ['Mallampati', 'Mallampati airway classification'], ['ASA-PS', 'American Society of Anesthesiologists physical status'], ['EBL', 'Estimated blood loss'], ['PRBC', 'Packed red blood cells'], ['FFP', 'Fresh frozen plasma'],
    ['ERAS', 'Enhanced recovery after surgery'], ['SSI', 'Surgical site infection'], ['LOS', 'Length of stay'], ['OSA', 'Obstructive sleep apnoea'],
    // ICU
    ['MV', 'Mechanical ventilation'], ['NIV', 'Non-invasive ventilation'], ['HFNC', 'High-flow nasal cannula'], ['CPAP', 'Continuous positive airway pressure'], ['BiPAP', 'Bilevel positive airway pressure'], ['PEEP', 'Positive end-expiratory pressure'],
    ['FiO2', 'Fraction of inspired oxygen'], ['PaO2', 'Arterial partial pressure of oxygen'], ['PaCO2', 'Arterial partial pressure of carbon dioxide'], ['P/F ratio', 'PaO2/FiO2 ratio'], ['ABG', 'Arterial blood gas'], ['VT', 'Tidal volume'],
    ['ARDS', 'Acute respiratory distress syndrome'], ['VAP', 'Ventilator-associated pneumonia'], ['AKI', 'Acute kidney injury'], ['CRRT', 'Continuous renal replacement therapy'], ['RRT', 'Renal replacement therapy'],
    ['DIC', 'Disseminated intravascular coagulation'], ['MODS', 'Multiple organ dysfunction syndrome'], ['SIRS', 'Systemic inflammatory response syndrome'], ['qSOFA', 'Quick Sequential Organ Failure Assessment'],
    ['SAPS', 'Simplified Acute Physiology Score'], ['NEWS', 'National Early Warning Score'], ['CAM-ICU', 'Confusion Assessment Method for the ICU'], ['CLABSI', 'Central line-associated bloodstream infection'], ['CAUTI', 'Catheter-associated urinary tract infection'],
    ['ECMO', 'Extracorporeal membrane oxygenation'], ['IABP', 'Intra-aortic balloon pump'], ['ScvO2', 'Central venous oxygen saturation'], ['DO2', 'Oxygen delivery'], ['VO2', 'Oxygen consumption'], ['CPR', 'Cardiopulmonary resuscitation'], ['ROSC', 'Return of spontaneous circulation'],
    // laboratory and general
    ['RBC', 'Red blood cells'], ['MCV', 'Mean corpuscular volume'], ['MCH', 'Mean corpuscular haemoglobin'], ['RDW', 'Red cell distribution width'], ['PLT', 'Platelets'], ['MPV', 'Mean platelet volume'], ['PLR', 'Platelet-to-lymphocyte ratio'],
    ['ALP', 'Alkaline phosphatase'], ['GGT', 'Gamma-glutamyl transferase'], ['LDH', 'Lactate dehydrogenase'], ['CK', 'Creatine kinase'], ['TC', 'Total cholesterol'], ['Na', 'Sodium'], ['K', 'Potassium'], ['Ca', 'Calcium'], ['Mg', 'Magnesium'],
    ['ACR', 'Albumin-to-creatinine ratio'], ['UACR', 'Urine albumin-to-creatinine ratio'], ['FT4', 'Free thyroxine'], ['FT3', 'Free triiodothyronine'], ['PTH', 'Parathyroid hormone'], ['HOMA-IR', 'Homeostatic Model Assessment of Insulin Resistance'],
    ['OGTT', 'Oral glucose tolerance test'], ['PPBG', 'Postprandial blood glucose'], ['DKA', 'Diabetic ketoacidosis'], ['T2DM', 'Type 2 diabetes mellitus'], ['T1DM', 'Type 1 diabetes mellitus'], ['NAFLD', 'Non-alcoholic fatty liver disease'],
    ['MASLD', 'Metabolic dysfunction-associated steatotic liver disease'], ['HCV', 'Hepatitis C virus'], ['HBV', 'Hepatitis B virus'], ['HIV', 'Human immunodeficiency virus'], ['UTI', 'Urinary tract infection'], ['CAP', 'Community-acquired pneumonia'],
    ['CT', 'Computed tomography'], ['MRI', 'Magnetic resonance imaging'], ['US', 'Ultrasound'], ['CXR', 'Chest X-ray'], ['CNS', 'Central nervous system'], ['TIA', 'Transient ischaemic attack'], ['CVA', 'Cerebrovascular accident'],
    ['NIHSS', 'National Institutes of Health Stroke Scale'], ['mRS', 'Modified Rankin Scale'], ['QoL', 'Quality of life'], ['SF-36', '36-Item Short Form Health Survey'], ['ADL', 'Activities of daily living'], ['ROM', 'Range of motion'],
    ['ODI', 'Oswestry Disability Index'], ['KOOS', 'Knee injury and Osteoarthritis Outcome Score'], ['IKDC', 'International Knee Documentation Committee'], ['PRP', 'Platelet-rich plasma'], ['NSAIDs', 'Non-steroidal anti-inflammatory drugs'],
    ['PPI', 'Proton pump inhibitor'], ['OCP', 'Oral contraceptive pill'], ['PCOS', 'Polycystic ovary syndrome'], ['GA weeks', 'Gestational age'], ['IUGR', 'Intrauterine growth restriction'], ['PROM', 'Premature rupture of membranes'],
    ['CS', 'Caesarean section'], ['NVD', 'Normal vaginal delivery'], ['NICU', 'Neonatal intensive care unit'], ['APGAR', 'Appearance, Pulse, Grimace, Activity, Respiration score'], ['BW', 'Birth weight'], ['EBM', 'Evidence-based medicine'],
    // obstetrics and gynaecology
    ['GDM', 'Gestational diabetes mellitus'], ['PIH', 'Pregnancy-induced hypertension'], ['HELLP', 'Haemolysis, elevated liver enzymes and low platelets'], ['PPH', 'Postpartum haemorrhage'], ['PTB', 'Preterm birth'], ['PPROM', 'Preterm premature rupture of membranes'],
    ['FGR', 'Fetal growth restriction'], ['SGA', 'Small for gestational age'], ['LGA', 'Large for gestational age'], ['AFI', 'Amniotic fluid index'], ['EFW', 'Estimated fetal weight'], ['CTG', 'Cardiotocography'], ['FHR', 'Fetal heart rate'],
    ['BPD', 'Biparietal diameter'], ['HC', 'Head circumference'], ['AC', 'Abdominal circumference'], ['FL', 'Femur length'], ['CRL', 'Crown-rump length'], ['NT', 'Nuchal translucency'], ['IVF', 'In vitro fertilisation'], ['ICSI', 'Intracytoplasmic sperm injection'],
    ['AMH', 'Anti-Müllerian hormone'], ['FSH', 'Follicle-stimulating hormone'], ['LH', 'Luteinising hormone'], ['E2', 'Oestradiol'], ['hCG', 'Human chorionic gonadotropin'], ['AFC', 'Antral follicle count'], ['OHSS', 'Ovarian hyperstimulation syndrome'],
    ['IUI', 'Intrauterine insemination'], ['HRT', 'Hormone replacement therapy'], ['IUD', 'Intrauterine device'], ['AUB', 'Abnormal uterine bleeding'], ['CIN', 'Cervical intraepithelial neoplasia'], ['HPV', 'Human papillomavirus'], ['VBAC', 'Vaginal birth after caesarean'],
    // nephrology and urology
    ['ESRD', 'End-stage renal disease'], ['ESKD', 'End-stage kidney disease'], ['HD', 'Haemodialysis'], ['CAPD', 'Continuous ambulatory peritoneal dialysis'], ['GFR', 'Glomerular filtration rate'], ['CrCl', 'Creatinine clearance'], ['sCr', 'Serum creatinine'],
    ['KDIGO', 'Kidney Disease: Improving Global Outcomes'], ['BPH', 'Benign prostatic hyperplasia'], ['PSA', 'Prostate-specific antigen'], ['IPSS', 'International Prostate Symptom Score'], ['PCNL', 'Percutaneous nephrolithotomy'], ['URS', 'Ureteroscopy'],
    ['ESWL', 'Extracorporeal shock wave lithotripsy'], ['TURP', 'Transurethral resection of the prostate'], ['TURBT', 'Transurethral resection of bladder tumour'], ['LUTS', 'Lower urinary tract symptoms'], ['PVR', 'Post-void residual volume'], ['Qmax', 'Maximum urinary flow rate'],
    // gastroenterology and hepatology
    ['GERD', 'Gastro-oesophageal reflux disease'], ['GORD', 'Gastro-oesophageal reflux disease'], ['IBD', 'Inflammatory bowel disease'], ['IBS', 'Irritable bowel syndrome'], ['UC', 'Ulcerative colitis'], ['CD', "Crohn's disease"], ['GIT', 'Gastrointestinal tract'], ['GI', 'Gastrointestinal'],
    ['UGIB', 'Upper gastrointestinal bleeding'], ['LGIB', 'Lower gastrointestinal bleeding'], ['ERCP', 'Endoscopic retrograde cholangiopancreatography'], ['EUS', 'Endoscopic ultrasound'], ['OGD', 'Oesophagogastroduodenoscopy'], ['EGD', 'Oesophagogastroduodenoscopy'],
    ['HCC', 'Hepatocellular carcinoma'], ['NASH', 'Non-alcoholic steatohepatitis'], ['MELD', 'Model for End-Stage Liver Disease'], ['CTP', 'Child-Turcotte-Pugh'], ['SBP-peritonitis', 'Spontaneous bacterial peritonitis'], ['HE', 'Hepatic encephalopathy'], ['TIPS', 'Transjugular intrahepatic portosystemic shunt'],
    ['FIB-4', 'Fibrosis-4 index'], ['APRI', 'AST to platelet ratio index'], ['AFP', 'Alpha-fetoprotein'], ['CEA', 'Carcinoembryonic antigen'], ['H. pylori', 'Helicobacter pylori'], ['PEG', 'Percutaneous endoscopic gastrostomy'], ['TPN', 'Total parenteral nutrition'],
    ['LSG', 'Laparoscopic sleeve gastrectomy'], ['RYGB', 'Roux-en-Y gastric bypass'], ['OAGB', 'One anastomosis gastric bypass'], ['EWL', 'Excess weight loss'], ['TWL', 'Total weight loss'],
    // endocrinology
    ['TFT', 'Thyroid function tests'], ['T3', 'Triiodothyronine'], ['T4', 'Thyroxine'], ['TPO', 'Thyroid peroxidase'], ['IGF-1', 'Insulin-like growth factor 1'], ['GH', 'Growth hormone'], ['ACTH', 'Adrenocorticotropic hormone'], ['DHEA-S', 'Dehydroepiandrosterone sulphate'],
    ['25(OH)D', '25-hydroxyvitamin D'], ['FPG', 'Fasting plasma glucose'], ['HOMA-B', 'Homeostatic Model Assessment of beta-cell function'], ['MetS', 'Metabolic syndrome'], ['WC', 'Waist circumference'], ['WHR', 'Waist-to-hip ratio'], ['DPP-4i', 'Dipeptidyl peptidase-4 inhibitor'], ['GLP-1 RA', 'Glucagon-like peptide-1 receptor agonist'],
    // pulmonology
    ['PEF', 'Peak expiratory flow'], ['FEV1/FVC', 'Ratio of forced expiratory volume in 1 second to forced vital capacity'], ['DLCO', 'Diffusing capacity of the lung for carbon monoxide'], ['TLC-lung', 'Total lung capacity'], ['6MWT', 'Six-minute walk test'], ['6MWD', 'Six-minute walk distance'],
    ['ILD', 'Interstitial lung disease'], ['IPF', 'Idiopathic pulmonary fibrosis'], ['PH', 'Pulmonary hypertension'], ['TB', 'Tuberculosis'], ['HRCT', 'High-resolution computed tomography'], ['CAT', 'COPD Assessment Test'], ['mMRC', 'Modified Medical Research Council dyspnoea scale'], ['AHI', 'Apnoea-hypopnoea index'],
    // neurology and psychiatry
    ['MS-disease', 'Multiple sclerosis'], ['PD', "Parkinson's disease"], ['AD', "Alzheimer's disease"], ['MMSE', 'Mini-Mental State Examination'], ['MoCA', 'Montreal Cognitive Assessment'], ['EEG', 'Electroencephalography'], ['EMG', 'Electromyography'], ['NCS', 'Nerve conduction study'],
    ['ICH', 'Intracerebral haemorrhage'], ['SAH', 'Subarachnoid haemorrhage'], ['TBI', 'Traumatic brain injury'], ['ICP', 'Intracranial pressure'], ['CSF', 'Cerebrospinal fluid'], ['EDSS', 'Expanded Disability Status Scale'], ['UPDRS', 'Unified Parkinson\'s Disease Rating Scale'],
    ['HAM-D', 'Hamilton Depression Rating Scale'], ['HAM-A', 'Hamilton Anxiety Rating Scale'], ['BDI', 'Beck Depression Inventory'], ['PSQI', 'Pittsburgh Sleep Quality Index'], ['MDD', 'Major depressive disorder'], ['GAD', 'Generalised anxiety disorder'], ['PTSD', 'Post-traumatic stress disorder'],
    ['ADHD', 'Attention-deficit/hyperactivity disorder'], ['ASD', 'Autism spectrum disorder'], ['SSRI', 'Selective serotonin reuptake inhibitor'], ['HADS', 'Hospital Anxiety and Depression Scale'],
    // orthopaedics and rheumatology
    ['OA', 'Osteoarthritis'], ['RA-disease', 'Rheumatoid arthritis'], ['SLE', 'Systemic lupus erythematosus'], ['AS-disease', 'Ankylosing spondylitis'], ['DAS28', 'Disease Activity Score in 28 joints'], ['RF', 'Rheumatoid factor'], ['ACPA', 'Anti-citrullinated protein antibodies'],
    ['ANA', 'Antinuclear antibodies'], ['BMD', 'Bone mineral density'], ['DEXA', 'Dual-energy X-ray absorptiometry'], ['DXA', 'Dual-energy X-ray absorptiometry'], ['TKA', 'Total knee arthroplasty'], ['THA', 'Total hip arthroplasty'], ['ACL', 'Anterior cruciate ligament'],
    ['ORIF', 'Open reduction and internal fixation'], ['HHS', 'Harris Hip Score'], ['KSS', 'Knee Society Score'], ['DASH', 'Disabilities of the Arm, Shoulder and Hand'], ['SPADI', 'Shoulder Pain and Disability Index'], ['NDI', 'Neck Disability Index'], ['JOA', 'Japanese Orthopaedic Association score'],
    // oncology and haematology
    ['OS', 'Overall survival'], ['PFS', 'Progression-free survival'], ['DFS', 'Disease-free survival'], ['EFS', 'Event-free survival'], ['ORR', 'Objective response rate'], ['CR', 'Complete response'], ['PR-response', 'Partial response'], ['RECIST', 'Response Evaluation Criteria in Solid Tumours'],
    ['TNM', 'Tumour, Node, Metastasis classification'], ['KPS', 'Karnofsky Performance Status'], ['ER', 'Oestrogen receptor'], ['HER2', 'Human epidermal growth factor receptor 2'], ['Ki-67', 'Ki-67 proliferation index'], ['NACT', 'Neoadjuvant chemotherapy'], ['RT', 'Radiotherapy'],
    ['ALL', 'Acute lymphoblastic leukaemia'], ['AML', 'Acute myeloid leukaemia'], ['CLL', 'Chronic lymphocytic leukaemia'], ['CML', 'Chronic myeloid leukaemia'], ['MM', 'Multiple myeloma'], ['NHL', 'Non-Hodgkin lymphoma'], ['HSCT', 'Haematopoietic stem cell transplantation'],
    ['ANC', 'Absolute neutrophil count'], ['ALC', 'Absolute lymphocyte count'], ['ITP', 'Immune thrombocytopenia'], ['IDA', 'Iron deficiency anaemia'], ['TIBC', 'Total iron-binding capacity'], ['TSAT', 'Transferrin saturation'], ['SCD-anaemia', 'Sickle cell disease'],
    // infection and immunology
    ['MRSA', 'Methicillin-resistant Staphylococcus aureus'], ['ESBL', 'Extended-spectrum beta-lactamase'], ['MDR', 'Multidrug-resistant'], ['MIC', 'Minimum inhibitory concentration'], ['PCR', 'Polymerase chain reaction'], ['RT-PCR', 'Reverse transcription polymerase chain reaction'],
    ['ELISA', 'Enzyme-linked immunosorbent assay'], ['IgG', 'Immunoglobulin G'], ['IgM', 'Immunoglobulin M'], ['IgE', 'Immunoglobulin E'], ['TNF-α', 'Tumour necrosis factor alpha'], ['IL-1β', 'Interleukin-1 beta'], ['IFN-γ', 'Interferon gamma'], ['COVID-19', 'Coronavirus disease 2019'],
    // ophthalmology, ENT, dermatology, dentistry
    ['IOP', 'Intraocular pressure'], ['BCVA', 'Best-corrected visual acuity'], ['VA', 'Visual acuity'], ['OCT', 'Optical coherence tomography'], ['CMT', 'Central macular thickness'], ['DR', 'Diabetic retinopathy'], ['AMD', 'Age-related macular degeneration'], ['RNFL', 'Retinal nerve fibre layer'],
    ['OME', 'Otitis media with effusion'], ['CRS', 'Chronic rhinosinusitis'], ['SNHL', 'Sensorineural hearing loss'], ['PTA', 'Pure-tone audiometry'], ['PASI', 'Psoriasis Area and Severity Index'], ['SCORAD', 'Scoring Atopic Dermatitis'], ['DLQI', 'Dermatology Life Quality Index'],
    ['GI-index', 'Gingival index'], ['PI', 'Plaque index'], ['PPD', 'Probing pocket depth'], ['CAL', 'Clinical attachment level'], ['BOP', 'Bleeding on probing'], ['DMFT', 'Decayed, missing and filled teeth'],
    // paediatrics and nutrition
    ['GA-age', 'Gestational age'], ['LBW', 'Low birth weight'], ['VLBW', 'Very low birth weight'], ['RDS', 'Respiratory distress syndrome'], ['NEC', 'Necrotising enterocolitis'], ['BPD-lung', 'Bronchopulmonary dysplasia'], ['ROP', 'Retinopathy of prematurity'], ['PDA', 'Patent ductus arteriosus'],
    ['WAZ', 'Weight-for-age z-score'], ['HAZ', 'Height-for-age z-score'], ['WHZ', 'Weight-for-height z-score'], ['MUAC', 'Mid-upper arm circumference'], ['SAM', 'Severe acute malnutrition'], ['ORS', 'Oral rehydration solution'], ['MNA', 'Mini Nutritional Assessment'], ['NRS-2002', 'Nutritional Risk Screening 2002'],
    // physiotherapy, pain and surgery
    ['TENS', 'Transcutaneous electrical nerve stimulation'], ['ESWT', 'Extracorporeal shock wave therapy'], ['LLLT', 'Low-level laser therapy'], ['ROM-joint', 'Range of motion'], ['MMT', 'Manual muscle testing'], ['TUG', 'Timed Up and Go test'], ['BBS', 'Berg Balance Scale'],
    ['NPRS', 'Numeric Pain Rating Scale'], ['PPT', 'Pressure pain threshold'], ['LOS-hospital', 'Length of hospital stay'], ['VTE', 'Venous thromboembolism'], ['LMWH', 'Low-molecular-weight heparin'], ['UFH', 'Unfractionated heparin'], ['DOAC', 'Direct oral anticoagulant'],
    ['ASA-drug', 'Acetylsalicylic acid (aspirin)'], ['NPWT', 'Negative pressure wound therapy'], ['VATS', 'Video-assisted thoracoscopic surgery'], ['MIS', 'Minimally invasive surgery'], ['CDC', 'Clavien-Dindo classification']
  ].map(([a, f]) => [a.replace(/-(disease|response|anaemia|age|lung|joint|hospital|drug|peritonitis|index)$/, ''), f]);
  // left out: short ones that mean several things or are ordinary words in tables (CI is also the confidence interval, VT tidal volume or tachycardia…)
  const ABBR_AMBIG = new Set(['CI', 'K', 'Na', 'Ca', 'Mg', 'CO', 'US', 'MS', 'AS', 'AR', 'TR', 'MR', 'LA', 'RA', 'LV', 'RV', 'VT', 'SV', 'FS', 'DT', 'UA', 'CS', 'GA', 'SA', 'EA', 'LM', 'TC', 'POD', 'CAP', 'LAD', 'MAC', 'PE', 'ESP', 'TAP', 'BIS', 'TOF', 'ACR', 'CK', 'PLT',
    'HC', 'AC', 'FL', 'NT', 'E2', 'HD', 'CD', 'GI', 'HE', 'T3', 'T4', 'WC', 'PH', 'TB', 'CAT', 'PD', 'AD', 'OA', 'RF', 'OS', 'CR', 'PR', 'ER', 'RT', 'ALL', 'MM', 'VA', 'DR', 'PI', 'ROM', 'ASA', 'SCD', 'LOS', 'GA', 'SBP', 'TLC', 'AS', 'RA', 'MS', 'BPD', 'CDC', 'TPO', 'MIC', 'MIS', 'PTA', 'PPT', 'SAM', 'DASH', 'CAL']);
  for (let i = ABBR_MORE.length - 1; i >= 0; i--) if (ABBR_AMBIG.has(ABBR_MORE[i][0]) || /\s/.test(ABBR_MORE[i][0])) ABBR_MORE.splice(i, 1);
  ABBR_MORE.forEach(([a, full]) => { if (!/\s/.test(a) && !(a in ABBR)) ABBR[a] = full; });
  // what the analysis sees of a variable: unit after the label, Arabic or both labels, a transformation of its values, explained abbreviations
  function prepareVariables(data, cfg) {
    const o = cfg.options || {}, lang = o.labelLang || 'en';
    const tf = { log: v => v > 0 ? Math.log(v) : NaN, log10: v => v > 0 ? Math.log10(v) : NaN, sqrt: v => v >= 0 ? Math.sqrt(v) : NaN };
    let rows = null;
    const variables = cfg.variables.map(v => {
      let w = v;
      if (v.unit && !/\([^)]*\)\s*$/.test(v.label)) w = { ...w, label: `${v.label} (${v.unit})` };
      if (v.labelAr && lang !== 'en') w = { ...w, label: lang === 'ar' ? v.labelAr : `${w.label} / ${v.labelAr}` };
      if (o.autoAbbr && !v.note) { const found = Object.keys(ABBR).filter(a => new RegExp(`(^|[^A-Za-z])${a}([^A-Za-z]|$)`).test(w.label)); if (found.length) w = { ...w, note: found.map(a => `${a}: ${ABBR[a]}`).join(', ') }; }
      // per-variable data handling (step 2 ⚙): outliers excluded, missing values imputed, winsorising and Box-Cox
      if (w.type === 'numeric' && (v.outRule || v.impute || v.transform === 'winsor' || v.transform === 'boxcox')) {
        rows = rows || data.rows.map(r => ({ ...r, __o: r.__o || r })); const notes = [], all = () => v.cols.flatMap(c => rows.map(r => toNum(r[c.col]))).filter(isFinite);
        if (v.outRule) { const a = all(), q1 = S.quantile(a, 0.25), q3 = S.quantile(a, 0.75), m = S.mean(a), sd = S.sd(a);
          const [lo, hi] = v.outRule === 'iqr3' ? [q1 - 3 * (q3 - q1), q3 + 3 * (q3 - q1)] : v.outRule === 'z3' ? [m - 3 * sd, m + 3 * sd] : v.outRule === 'limits' ? [toNum(v.outLo), toNum(v.outHi)] : [q1 - 1.5 * (q3 - q1), q3 + 1.5 * (q3 - q1)];
          let n = 0; v.cols.forEach(c => rows.forEach(r => { const x = toNum(r[c.col]); if (isFinite(x) && ((isFinite(lo) && x < lo) || (isFinite(hi) && x > hi))) { r[c.col] = null; n++; } }));
          if (n) notes.push(`${n} outlying value${n > 1 ? 's' : ''} (${v.outRule === 'limits' ? `outside ${isFinite(lo) ? lo : '−∞'} to ${isFinite(hi) ? hi : '∞'}` : v.outRule === 'z3' ? 'more than 3 SD from the mean' : `beyond ${v.outRule === 'iqr3' ? 3 : 1.5} × IQR`}) excluded`); }
        if (v.impute === 'mean' || v.impute === 'median') { let n = 0; v.cols.forEach(c => { const a = rows.map(r => toNum(r[c.col])).filter(isFinite); if (!a.length) return; const f = v.impute === 'mean' ? S.mean(a) : S.median(a);
          rows.forEach(r => { if (!isFinite(toNum(r[c.col]))) { r[c.col] = f; n++; } }); }); if (n) notes.push(`${n} missing value${n > 1 ? 's' : ''} replaced by the ${v.impute}`); }
        if (v.transform === 'winsor') { const p = +(v.winsorP || 1) / 100, a = all(), lo = S.quantile(a, p), hi = S.quantile(a, 1 - p); let n = 0;
          v.cols.forEach(c => rows.forEach(r => { const x = toNum(r[c.col]); if (isFinite(x) && (x < lo || x > hi)) { r[c.col] = Math.min(hi, Math.max(lo, x)); n++; } }));
          notes.push(`winsorised at the ${fmt(100 * p, 0)}th and ${fmt(100 - 100 * p, 0)}th percentiles (${n} value${n === 1 ? '' : 's'} capped)`); }
        if (v.transform === 'boxcox') { const a = all(), shift = Math.min(...a) > 0 ? 0 : 1 - Math.min(...a);
          if (a.length > 2) { const lam = S.boxCoxLambda(a.map(x => x + shift)); v.cols.forEach(c => rows.forEach(r => { const x = toNum(r[c.col]); r[c.col] = isFinite(x) ? S.boxCox(x + shift, lam) : null; }));
            w = { ...w, label: `${w.label}, Box-Cox-transformed` }; notes.push(`Box-Cox transformed (λ = ${fmt(lam, 2)}${shift ? `, after adding ${fmt(shift, 2)}` : ''})`); } }
        if (notes.length) w = { ...w, note: [w.note, `${plain(v.label)}: ${notes.join('; ')}`].filter(Boolean).join('; ') };
      }
      if (w.type === 'categorical' && v.impute === 'mode') { rows = rows || data.rows.map(r => ({ ...r, __o: r.__o || r })); let n = 0;
        v.cols.forEach(c => { const cnt = {}; rows.forEach(r => { const x = toCat(r[c.col]); if (x !== null) cnt[x] = (cnt[x] || 0) + 1; }); const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; if (!top) return;
          rows.forEach(r => { if (toCat(r[c.col]) === null) { r[c.col] = top[0]; n++; } }); });
        if (n) w = { ...w, note: [w.note, `${plain(v.label)}: ${n} missing value${n > 1 ? 's' : ''} replaced by the most frequent category`].filter(Boolean).join('; ') }; }
      if (v.transform && tf[v.transform] && w.type === 'numeric') {
        rows = rows || data.rows.map(r => ({ ...r, __o: r.__o || r }));
        v.cols.forEach(c => rows.forEach(r => { const n = toNum(r[c.col]); r[c.col] = isFinite(n) ? tf[v.transform](n) : null; if (!isFinite(r[c.col])) r[c.col] = null; }));
        w = { ...w, label: `${w.label}, ${v.transform === 'log' ? 'log' : v.transform === 'log10' ? 'log₁₀' : '√'}-transformed`, note: [w.note, `Values were ${v.transform === 'sqrt' ? 'square-root' : v.transform === 'log10' ? 'log₁₀' : 'natural-log'} transformed before analysis`].filter(Boolean).join('; ') };
      }
      return w;
    });
    // last observation carried forward over each outcome's timepoints
    if (o.rmImpute === 'locf') { rows = rows || data.rows.map(r => ({ ...r, __o: r.__o || r }));
      variables.filter(v => v.kind === 'repeated').forEach(v => rows.forEach(r => { let last = null; v.cols.forEach(c => { const n = toNum(r[c.col]); if (isFinite(n)) last = r[c.col]; else if (last !== null) r[c.col] = last; }); })); }
    // timepoint phases: "Intra-operative: 30 min"
    const ph = cfg.tpPhase || {}, tpLabels = Object.keys(ph).some(t => ph[t]) ? Object.fromEntries(Object.entries(cfg.tpLabels || {}).map(([t, l]) => [t, ph[t] ? `${ph[t]}: ${l}` : l])) : cfg.tpLabels;
    // complete-case analysis: only patients with a value in every analysed column
    if (o.completeCase) { rows = rows || data.rows.map(r => ({ ...r, __o: r.__o || r })); const cols = variables.filter(v => v.include).flatMap(v => v.cols.filter(c => c.include !== false).map(c => c.col));
      rows = rows.filter(r => cols.every(c => r[c] !== null && r[c] !== undefined && String(r[c]).trim() !== '')); }
    // groups merged into another (e.g. two doses into one arm)
    const mg = cfg.groupMerge || {}, srcs = Object.keys(mg).filter(g => mg[g] && mg[g] !== g && !cfg.noGroups);
    if (srcs.length) { rows = rows || data.rows.map(r => ({ ...r, __o: r.__o || r })); rows.forEach(r => { const g = toCat(r[cfg.groupCol]); if (g !== null && srcs.includes(g)) r[cfg.groupCol] = mg[g]; }); }
    return [rows ? { ...data, rows } : data, { ...cfg, variables, tpLabels, ...(srcs.length ? { groupOrder: cfg.groupOrder.filter(g => !srcs.includes(g)) } : {}) }];
  }
  function withValueLabels(data, cfg) {
    [data, cfg] = prepareVariables(data, cfg);
    if (selectionOn(cfg)) data = { ...data, rows: filterRows(cfg, data.rows) };
    const maps = {};
    (cfg.variables || []).forEach(v => {
      if (v.type !== 'categorical' || !v.valueLabels) return;
      const m = parseValueLabels(v.valueLabels);
      if (Object.keys(m).length) v.cols.forEach(c => { if (!isGroupCol(cfg, c.col)) maps[c.col] = m; });
    });
    const cols = Object.keys(maps);
    if (!cols.length) return [data, cfg];
    const lab = (col, x) => { const c = toCat(x); return c !== null && maps[col] && Object.prototype.hasOwnProperty.call(maps[col], c) ? maps[col][c] : x; };
    const rows = data.rows.map(r => { const o = { ...r }; cols.forEach(c => { if (c in o) o[c] = lab(c, o[c]); }); return o; });
    const variables = cfg.variables.map(v => {
      const m = v.cols.length && maps[v.cols[0].col];
      if (!m) return v; const allL = cfg.options && cfg.options.zeroCats === false ? [] : Object.keys(m).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(k => m[k]);
      return { ...v, levels: [...new Set([...allL, ...(v.levels || []).map(l => lab(v.cols[0].col, l))])] };
    });
    const advanced = (cfg.advanced || []).map(a => {
      const b = { ...a };
      if (a.positive) b.positive = lab(['survival', 'cox'].includes(a.type) ? a.event : a.outcome, a.positive);
      if (a.eventPositive) b.eventPositive = lab(a.event, a.eventPositive);
      return b;
    });
    return [{ ...data, rows }, { ...cfg, variables, advanced }];
  }

  /* ---------- main ---------- */
  // item groups (step 2): the items of a group in one table, sorted by frequency, rare items folded into "Other …",
  // and two derived rows: "Any <item>" (yes when any yes/no item is yes) and "Number of <items>" per patient
  const singularOf = name => { const l = String(name).trim(), w = /^[A-Z]{2,}/.test(l) ? l : l.charAt(0).toLowerCase() + l.slice(1); return w.replace(/ies$/i, 'y').replace(/([^s])s$/i, '$1'); };
  const lowerName = name => { const l = String(name).trim(); return /^[A-Z]{2,}/.test(l) ? l : l.charAt(0).toLowerCase() + l.slice(1); };
  const yesLevelOf = v => { const lv = (v.levels || []).map(String); const y = lv.find(l => POSITIVE.test(l.trim())); return v.type === 'categorical' && lv.length === 2 && y !== undefined ? y : null; };
  function withItemGroups(data, cfg) {
    const names = [...new Set((cfg.variables || []).filter(v => v.group && v.include !== false).map(v => v.group))];
    if (!names.length) return [data, cfg];
    let rows = data.rows; const headers = [...data.headers], vars = cfg.variables.map(v => ({ ...v })), groupItems = {};
    const pctYes = v => { const y = yesLevelOf(v); if (y === null) return -1; const vals = rows.map(r => toCat(r[v.cols[0].col])).filter(x => x !== null); return vals.length ? 100 * vals.filter(x => x === y).length / vals.length : 0; };
    names.forEach(name => {
      const items = vars.filter(v => v.group === name && v.include !== false && v.kind === 'single' && v.cols.length === 1); if (!items.length) return;
      const first = items[0];
      if (cfg.groupSameTable !== false) items.forEach(v => { v.table = first.table; });
      // most frequent first: the items take each other's places in the list of variables
      if (cfg.groupSort === 'freq' && items.every(v => yesLevelOf(v) !== null)) { const slots = items.map(v => vars.indexOf(v)).sort((a, b) => a - b), sorted = [...items].sort((a, b) => pctYes(b) - pctYes(a)); slots.forEach((k2, i) => { vars[k2] = sorted[i]; }); }
      let kept = vars.filter(v => items.includes(v));
      // rare items (below the chosen %) as one "Other …" item
      const thr = +cfg.groupOther, yn0 = kept.filter(v => yesLevelOf(v) !== null);
      if (thr > 0 && yn0.length >= 3) { const rare = yn0.filter(v => pctYes(v) < thr);
        if (rare.length >= 2) { const col = `__other_${name}`;
          rows = rows.map(r => { const vals = rare.map(v => toCat(r[v.cols[0].col])); return { ...r, [col]: vals.every(x => x === null) ? null : vals.some((x, i) => x === yesLevelOf(rare[i])) ? 'Yes' : 'No' }; }); headers.push(col);
          rare.forEach(v => { v.include = false; });
          const at = Math.max(...kept.filter(v => !rare.includes(v)).map(v => vars.indexOf(v)));
          vars.splice(at + 1, 0, { id: col, kind: 'single', cols: [{ col }], label: `Other ${lowerName(name)} (${rare.map(v => plain(v.label)).join(', ')})`, type: 'categorical', dist: 'auto', table: first.table, levels: ['Yes', 'No'], include: true, pos: first.pos, group: name, chart: 'none', note: '', derived: 'other' });
          kept = vars.filter(v => v.group === name && v.include !== false && v.kind === 'single'); } }
      groupItems[name] = kept.map(v => v.id);
      // any item, and the number of items per patient (yes/no items)
      const yn = kept.filter(v => yesLevelOf(v) !== null);
      if (yn.length >= 2 && (cfg.groupAny !== false || cfg.groupCount !== false)) {
        const aCol = `__any_${name}`, nCol = `__n_${name}`, last = Math.max(...kept.map(v => vars.indexOf(v)));
        rows = rows.map(r => { const vals = yn.map(v => toCat(r[v.cols[0].col])), miss = vals.every(x => x === null), n = vals.filter((x, i) => x === yesLevelOf(yn[i])).length; return { ...r, [aCol]: miss ? null : n > 0 ? 'Yes' : 'No', [nCol]: miss ? null : n }; });
        headers.push(aCol, nCol); const add = [];
        if (cfg.groupAny !== false) add.push({ id: aCol, kind: 'single', cols: [{ col: aCol }], label: `Any ${singularOf(name)}`, type: 'categorical', dist: 'auto', table: first.table, levels: ['Yes', 'No'], include: true, pos: first.pos, group: name, chart: 'none', note: '', derived: 'any' });
        if (cfg.groupCount !== false) add.push({ id: nCol, kind: 'single', cols: [{ col: nCol }], label: `Number of ${lowerName(name)}`, type: 'numeric', dist: 'nonparam', table: first.table, levels: [], include: true, pos: first.pos, group: name, chart: 'none', note: '', derived: 'count' });
        vars.splice(last + 1, 0, ...add); }
    });
    return [{ ...data, rows, headers }, { ...cfg, variables: vars, __groupItems: groupItems }];
  }
  function run(data, cfg) {
    cfgOpts = cfg.options || {};
    // false discovery rate: run once to collect the P values, then again with the adjusted ones
    if ((cfg.options.fdr || cfg.options.padj) && !cfg.__fdr) {
      P_HOOK = { mode: 'record', list: [] }; let first;
      try { first = run(data, { ...cfg, __fdr: 1 }); } finally { const ps = P_HOOK.list, m = ps.length, pa = cfg.options.padj;
        P_HOOK = { mode: 'apply', q: pa === 'holm' ? holmAdj(ps) : pa === 'bonferroni' ? ps.map(p => Math.min(1, p * m)) : benjaminiHochberg(ps), i: 0 }; }
      try { return run(data, { ...cfg, __fdr: 2 }); } finally { P_HOOK = null; }
    }
    S.setConf((+cfg.options.confLevel || 95) / 100);
    [data, cfg] = withValueLabels(data, cfg);
    [data, cfg] = withItemGroups(data, cfg);
    TP_TIME = cfg.tpTime || {};
    const opts = cfg.options, alpha = opts.alpha, d = opts.decimals;
    setRO(opts); UNITS_ON = opts.unitsInText !== false;
    // descriptive: the detailed comment plus the test used, effect sizes, values of every group and an overview of each table
    let descriptive = opts.commentStyle === 'descriptive', detailed = opts.commentStyle === 'detailed' || descriptive, wantEff = opts.commentEffect || descriptive;
    const setStyle = () => { descriptive = opts.commentStyle === 'descriptive'; detailed = opts.commentStyle === 'detailed' || descriptive; wantEff = opts.commentEffect || descriptive; };
    normality = normalityTest(opts.normality);
    const wording = s => {
      if (opts.notSig) s = s.replace(/insignificant(ly)?/g, 'not significant$1');
      if (opts.pWord && opts.pWord !== 'P value') s = s.replace(/\bP value\b/g, opts.pWord);
      return s;
    };
    FMT = { pText: opts.pText || '', pDig: +opts.pDigits || 3, sig: opts.sigSym ?? '*', mean: opts.meanStyle || 'pm', iqr: opts.iqrStyle || 'dash', pct: opts.pctDecimals ?? 1, pLead: opts.pLead !== false && +opts.pLead !== 0, cat: opts.catFormat || 'npct', ci: opts.catCI || '' };
    const used = new Set();
    // error bars of mean charts: SD (default), SEM or 95% CI of the mean
    // a figure's own error bars (step 7), else the report's
    let ERRV = null; const errKindOf = () => (ERRV && ERRV.errBar) || opts.errorBar;
    const errOf = dd => errKindOf() === 'sem' ? dd.sd / Math.sqrt(dd.n)
      : errKindOf() === 'ci' ? jStat.studentt.inv(S.QU(), dd.n - 1) * dd.sd / Math.sqrt(dd.n) : dd.sd;
    const errNote = { sem: ' (mean ± SEM)', ci: ' (mean ± 95% CI)' }[opts.errorBar] || '';
    const valueLabels = opts.valueLabels ? { labels: true, labelDec: d } : {};
    // nice equal-width bins for histograms (same rule as chart axes)
  function niceScale(min, max, ticks) {
    if (min === max) max = min + 1;
    const raw = (max - min) / ticks, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= raw);
    return { min: Math.floor(min / step) * step, max: Math.max(Math.ceil(max / step) * step, Math.floor(min / step) * step + step), step };
  }
  // optional group sizes on chart axes / legends: "A group (n=30)"
    const withN = (names, ns) => opts.nLabels ? names.map((g, i) => `${g} (n=${ns[i]})`) : names;
    const groups = cfg.groupOrder.filter(g => cfg.groupInclude[g] !== false);
    const gl = groups.map(g => cfg.groupLabels[g] || g);
    const k = groups.length;
    const rows = data.rows.filter(r => groups.includes(groupOf(cfg, r)));
    const byGroup = groups.map(g => rows.filter(r => groupOf(cfg, r) === g));
    const gN = byGroup.map(b => b.length);
    const pr = pairs(k);
    const pairNames = pr.map(([i, j]) => `${gl[i]} and ${gl[j]}`);
    const numbered = k > 2;
    const sections = [];
    const vars = effectiveVariables(cfg), ROLE_RANK = { primary: 0, secondary: 1, safety: 2 }, ASSUME = [];
    // extra P values per variable: adjusted for clustering, stratified (van Elteren / Cochran-Mantel-Haenszel), and the power of two-group tests
    const cluCol = opts.clusterCol && data.headers.includes(opts.clusterCol) ? opts.clusterCol : '', strCol = k === 2 && opts.strataCol && data.headers.includes(opts.strataCol) ? opts.strataCol : '', powOn = !!opts.powerCol && k === 2;
    const isMissing = x => x === null || x === undefined || String(x).trim() === '';
    function extraTests(r) {
      const col = r.v.cols[0].col, out = {}, dm = gi => Array.from({ length: k - 1 }, (_, q) => +(gi === q + 1)), gIdx = Array.from({ length: k - 1 }, (_, q) => q + 1);
      const pts = byGroup.flatMap((rs, gi) => rs.map(x => ({ gi, y: r.num ? toNum(x[col]) : toCat(x[col]), c: cluCol ? x[cluCol] : null, s: strCol ? toCat(x[strCol]) : null }))).filter(o => r.num ? isFinite(o.y) : o.y !== null);
      const pos = r.cat ? r.levels[0] : null;
      if (cluCol) { const q = pts.filter(o => !isMissing(o.c)); let m = null;
        if (r.num) m = S.olsCluster(q.map(o => o.y), q.map(o => [1, ...dm(o.gi)]), q.map(o => String(o.c)));
        else if (r.cat.binary) m = S.gee(q.map(o => +(o.y === pos)), q.map(o => [1, ...dm(o.gi)]), q.map(o => String(o.c)), q.map(() => 0), 'binomial', 'independence');
        const w = m ? m.wald(gIdx) : null; out.clu = w ? w.p : NaN; }
      if (strCol) { const q = pts.filter(o => o.s !== null), A = q.filter(o => o.gi === 0), B = q.filter(o => o.gi === 1);
        if (r.num) out.str = S.vanElteren(A.map(o => o.y), B.map(o => o.y), A.map(o => o.s), B.map(o => o.s)).p;
        else if (r.cat.binary) { const T = [...new Set(q.map(o => o.s))].map(st => [A, B].map(G2 => { const g2 = G2.filter(o => o.s === st); return [g2.filter(o => o.y === pos).length, g2.filter(o => o.y !== pos).length]; })).filter(t => t[0][0] + t[0][1] > 0 && t[1][0] + t[1][1] > 0);
          out.str = T.length ? S.mantelHaenszel(T).p : NaN; } else out.str = NaN; }
      if (powOn) { if (r.num) { const d0 = r.num.desc, diff = d0[0].mean - d0[1].mean, sp = Math.sqrt(((d0[0].n - 1) * d0[0].sd ** 2 + (d0[1].n - 1) * d0[1].sd ** 2) / (d0[0].n + d0[1].n - 2));
          out.pow = sp > 0 ? S.powerTwoMeans(diff, sp, d0[0].n, d0[1].n, alpha) : NaN; out.need = diff && sp > 0 ? S.nTwoMeans(Math.abs(diff), sp, alpha, 0.8).n1 : Infinity; }
        else if (r.cat.binary) { const c = r.cat, p1 = c.table[0][0] / c.ns[0], p2 = c.table[0][1] / c.ns[1]; out.pow = S.powerTwoProps(p1, p2, c.ns[0], c.ns[1], alpha); out.need = p1 !== p2 ? S.nTwoProps(p1, p2, alpha, 0.8).n1 : Infinity; } }
      return out;
    }

    // Group single variables into their named tables, in column order
    const blocks = [];
    for (const v of vars) {
      if (v.kind === 'repeated') blocks.push({ kind: 'repeated', vars: [v], pos: v.pos });
      else {
        let b = blocks.find(x => x.kind === 'single' && x.table === v.table);
        if (!b) { b = { kind: 'single', table: v.table, vars: [], pos: v.pos }; blocks.push(b); }
        b.vars.push(v);
        b.vars.sort((x, y) => (ROLE_RANK[x.role] ?? 3) - (ROLE_RANK[y.role] ?? 3));
      }
    }
    // a variable also shown in other tables (step 2, Tables): analysed again in each, after that table's own variables
    vars.filter(v => v.kind !== 'repeated' && (v.alsoTables || []).length).forEach(v => v.alsoTables.forEach((t, i) => { if (t === v.table) return;
      const c = { ...v, id: `${v.id}__also${i}`, copyOf: v.id, table: t, alsoTables: [] }; let b = blocks.find(x => x.kind === 'single' && x.table === t);
      if (!b) { b = { kind: 'single', table: t, vars: [], pos: v.pos + 0.01 }; blocks.push(b); } b.vars.push(c); }));
    blocks.sort((a, b) => a.pos - b.pos);

    const effectLines = res => res.pairs.map((q, idx) =>
      `${numbered ? 'M' + (idx + 1) + '=' : ''}${fmt(q.diff, d)} (${fmt(q.lo, d)}:${fmt(q.hi, d)})`);
    const EF = opts.catEffect === 'or' ? 'OR' : opts.catEffect === 'rd' ? 'RD' : 'RR', efName = { OR: 'Odds ratio', RD: 'Risk difference (percentage points, Newcombe CI)', RR: 'Relative risk' }[EF], rsep = EF === 'RD' ? ' to ' : '-';
    const rrLines = c => c.rr.map((q, idx) => q.rr === null ? `${numbered ? EF + (idx + 1) + ': ' : ''}—` :
      `${numbered ? EF + (idx + 1) + ': ' : ''}${fmt(q.rr, EF === 'RD' ? 1 : 2)} (${fmt(q.lo, EF === 'RD' ? 1 : 2)}${rsep}${fmt(q.hi, EF === 'RD' ? 1 : 2)})`);
    const postHocLines = res => res.pairs.map((q, idx) => { const t = fmtP(q.p, alpha); return `P${idx + 1}${/^[<>≤≥]/.test(t) ? '' : '='}${t}`; });

    // the tests behind a table's P values: listed in its footnote, or as letters after each P value (testNote = 'list' / 'marks')
    const SUP = opts.noteSyms === 'symbols' ? ['†', '‡', '§', '‖', '¶', '#', '††', '‡‡'] : opts.noteSyms === 'numbers' ? '¹²³⁴⁵⁶⁷⁸' : 'ᵃᵇᶜᵈᵉᶠᵍʰ';
    function testMarker(names) {
      const order = opts.testNote === 'list' || opts.testNote === 'marks' ? [...new Set(names.filter(n => TEST_NAME[n]))] : [];
      return {
        mark: n => opts.testNote === 'marks' && order.includes(n) ? SUP[order.indexOf(n)] : '',
        note: !order.length ? '' : opts.testNote === 'marks' ? order.map((n, i) => `${SUP[i]}: ${TEST_NAME[n]}`).join(', ')
          : `Test${order.length > 1 ? 's' : ''} used: ${listJoin(order.map(n => TEST_NAME[n]))}`
      };
    }
    function footnote(flags, note) {
      const f = [];
      if (flags.sig) f.push(`*: Significant as P value ≤ ${alpha}`);
      const dp = [];
      if (flags.param || flags.both) dp.push(meanSdName(true));
      if (flags.nonparam || flags.both) dp.push(FMT.iqr === 'bracket' ? 'median [IQR]' : 'median (IQR)');
      if (flags.cat) dp.push('frequency (%)');
      if (opts.statFoot && (flags.param || flags.both) && (flags.nonparam || flags.both)) f.push(`Data are presented as ${listJoin([meanSdName(true), `${FMT.iqr === 'bracket' ? 'median [IQR]' : 'median (IQR)'} for the variables marked †`, ...(flags.cat ? ['frequency (%)'] : [])])}`);
      else if (dp.length) f.push(`Data are presented as ${listJoin(dp)}`);
      if (flags.effect) {
        if (flags.param && flags.nonparam) f.push('MD: Mean or median difference');
        else if (flags.param) f.push('MD: Mean difference');
        else if (flags.nonparam) f.push('MD: Median difference');
        if (flags.rr) f.push(`${EF}: ${efName}`);
        f.push('CI: Confidence interval');
        if (numbered) {
          if (flags.param || flags.nonparam) f.push(pr.map((_, i) => `M${i + 1}: between ${pairNames[i]}`).join(', '));
          if (flags.rr) f.push(pr.map((_, i) => `${EF}${i + 1}: ${efName} between ${pairNames[i]}`).join(', '));
        }
      }
      if (flags.posthoc && numbered) f.push(pr.map((_, i) => `P${i + 1}: P value between ${pairNames[i]}`).join(', '));
      if (opts.showStat && flags.stats) {
        const ab = { 't =': "t: Student's / Welch's t-test", 'F =': 'F: ANOVA', 'U =': 'U: Mann-Whitney test', 'H =': 'H: Kruskal-Wallis test', 'χ²': 'χ²: Chi-square test', 'FE': "FE: Fisher's exact test" };
        const seen = Object.keys(ab).filter(k => flags.stats.some(x => String(x).startsWith(k)));
        if (seen.length) f.push(seen.map(k => ab[k]).join(', '));
      }
      if (flags.ci) f.push('95% CI: 95% confidence interval of the mean');
      if (opts.groupTrend && k > 2) f.push('P for trend: Jonckheere-Terpstra test (numeric) or Cochran-Armitage / linear-by-linear test (categorical) across the groups in their order');
      if (opts.missingNote && flags.missing) f.push(flags.missing.length ? `Missing data: ${flags.missing.join(', ')}` : 'No missing data');
      if (note) f.push(note);
      return f.join(', ') + '.';
    }
    // missing values of one column among the analysed patients
    const missingIn = (col, numeric) => byGroup.flat().filter(r => numeric ? !isFinite(toNum(r[col])) : toCat(r[col]) === null).length;
    // automatic analysis of a numeric repeated measure compared between groups: each extra part is chosen from the measure's own data
    // (groups, timepoints, normality, missing visits, study type); a part set by hand on the measure (v.rmPlan) wins, then a part ticked for every measure
    function repPlan(v, tps, param, r0) {
      const T = tps.length, auto = opts.rmAuto !== false, own = v.rmPlan || {}, plan = [], out = {};
      const nRows = byGroup.reduce((a, rs) => a + rs.length, 0), miss = byGroup.reduce((a, rs) => a + rs.reduce((b, r) => b + v.cols.filter(c => !isFinite(toNum(r[c.col]))).length, 0), 0);
      const mShare = nRows && T ? miss / (nRows * T) : 0, mPct = Math.round(mShare * 1000) / 10, rct = cfg._rct !== undefined ? !!cfg._rct : ((cfg.study || {}).type || '') === 'rct' || ['consort', 'crossover', 'cluster', 'factorial'].includes((cfg.consort || {}).type);
      const add = (key, label, glob, autoVal, why, offWhy) => {
        const o = own[key], none = key === 'change' ? 'none' : false; let val, src, by;
        if (o !== undefined && o !== '' && o !== 'auto') { val = o === 'off' || o === 'none' ? none : key === 'change' ? o : true; src = 'set by hand for this measure'; by = 'hand'; }
        else if (glob && glob !== 'none') { val = glob; src = 'ticked for every repeated measure below'; by = 'all'; }
        else if (auto && autoVal) { val = autoVal; src = why; by = 'auto'; }
        else { val = none; src = auto ? offWhy : 'automatic choice is off'; by = 'auto'; }
        out[key] = val; plan.push({ key, label, on: !!val && val !== 'none', value: val, why: src, by });
      };
      plan.push({ key: 'main', label: param ? 'Mixed ANOVA (group × time) with t-test / ANOVA at each timepoint and repeated-measures ANOVA over time' : 'Mann-Whitney / Kruskal-Wallis at each timepoint and Friedman test over time',
        on: true, why: param ? 'the values are close to normal' : 'the values are not normally distributed', by: 'auto' });
      add('change', `Change from ${tps[r0]}`, opts.rmChange, k > 1 && T > 1 ? 'abs' : '', `compares how much each group changed from ${lowerFirst(tps[r0])}`, 'needs two groups and two timepoints');
      add('lmm', 'Linear mixed model', opts.rmLmm, k > 1 && T > 1 && mShare >= 0.05, `${mPct}% of the measurements are missing, so a mixed model uses every available value`, `only ${mPct}% of the measurements are missing; the mixed ANOVA of the complete patients is enough`);
      add('ancova', `ANCOVA adjusted for ${tps[r0]}`, opts.rmAncova, k > 1 && T > 1 && rct && param, `randomised trial: later values are compared after adjusting for ${lowerFirst(tps[r0])}`, !rct ? 'used in randomised trials (type of the study in step 1)' : !param ? 'the values are not normally distributed' : 'needs two groups and two timepoints');
      add('auc', 'Area under the curve', opts.rmAuc, k > 1 && T >= 3, `${T} timepoints: the whole course summarised in one number per patient`, 'needs three or more timepoints');
      add('trend', 'Linear trend over time', opts.rmTrend, T >= 4, `${T} timepoints: tests a steady rise or fall in each group`, 'needs four or more timepoints');
      out.plan = { items: plan, missing: mPct, param, rct, auto };
      return out;
    }

    // table headings: a group can be given its own heading for the tables (e.g. "Group A (PRP)")
    const TH = cfg.tableHeads || {}, headName = (g, i) => (TH[groups[i]] || '').trim() || g;
    const groupHeads = gl.map((g, i) => opts.nHead === false ? headName(g, i) : `${headName(g, i)} (n=${gN[i]})`);

    /* ---------- one group (no group column): description of the patients and change over time ---------- */
    const WITHIN_NAME = { 'Paired t-test': 'paired t-test', Wilcoxon: 'Wilcoxon signed-rank test', 'RM ANOVA': 'repeated-measures ANOVA', Friedman: 'Friedman test' };
    const isNormal = vals => { const t = normality(vals); return !t || t.p > 0.05; };
    const ciHalf = dd => dd.n > 1 ? jStat.studentt.inv(S.QU(), dd.n - 1) * dd.sd / Math.sqrt(dd.n) : null;
    const ciOfMean = dd => { const h = jStat.studentt.inv(S.QU(), dd.n - 1) * dd.sd / Math.sqrt(dd.n); return `${fmt(dd.mean - h, d)} to ${fmt(dd.mean + h, d)}`; };
    function oneGroupSingle(b) {
      const all = byGroup[0], G = gl[0], head = [{ t: '', span: 2 }, groupHeads[0]];
      const trows = [], sent = [], figures = [], flags = { param: false, nonparam: false, cat: false, missing: [] };
      for (const v of b.vars) {
        const col = v.cols[0].col, lab = plain(v.label), chart = v.chart || 'auto';
        if (opts.missingNote) { const m = missingIn(col, v.type === 'numeric'); if (m) flags.missing.push(`${lab} (n=${m})`); }
        if (v.type === 'numeric') {
          const vals = all.map(r => toNum(r[col])).filter(isFinite), dd = S.describe(vals);
          if (!dd.n) { trows.push([{ t: [v.label], b: true }, { t: ['—'] }, { t: ['—'] }]); continue; }
          const P = v.dist === 'param' ? true : v.dist === 'nonparam' ? false : isNormal(vals);
          used.add(P ? 'desc1Param' : 'desc1Nonparam'); flags[P ? 'param' : 'nonparam'] = true;
          const main = P ? msd(dd.mean, dd.sd, d) : medIqr(dd, d);
          if (opts.secondRow === 'none') trows.push([{ t: [v.label], b: true }, { t: [P ? meanSdName() : (FMT.iqr === 'bracket' ? 'Median [IQR]' : 'Median (IQR)')] }, { t: [main] }]);
          else trows.push([{ t: [v.label], b: true, rs: 2 }, { t: [P ? meanSdName() : 'Median'] }, { t: [P ? main : fmt(dd.median, d)] }],
            [{ t: [P ? (opts.secondRow === 'ci' ? '95% CI' : 'Range') : 'IQR'] }, { t: [P ? (opts.secondRow === 'ci' ? ciOfMean(dd) : `${fmt(dd.min, d)} - ${fmt(dd.max, d)}`) : iqrTxt(dd.q1, dd.q3, d)] }]);
          sent.push(P ? `The ${meanSdName(true)} ${lowerFirst(lab)} of the studied patients was ${main}${U(v)} (range ${fmt(dd.min, d)} to ${fmt(dd.max, d)}${U(v)}).`
            : `The median ${lowerFirst(lab)} of the studied patients was ${fmt(dd.median, d)}${U(v)} (IQR ${fmt(dd.q1, d)} to ${fmt(dd.q3, d)}${U(v)}; range ${fmt(dd.min, d)} to ${fmt(dd.max, d)}${U(v)}).`);
          if (chart === 'none') continue;
          const ct = chart === 'auto' ? (opts.chartStyle === 'box' ? 'box' : opts.chartStyle === 'bar' ? 'bar' : 'hist') : chart;
          let f;
          if (ct === 'violin') f = { caption: `${v.label} of the studied patients`,
            spec: { type: 'violin', perGroup: true, categories: [G], yLabel: v.ylabel || v.label, points: opts.points, series: [{ name: v.label, data: [vals] }] } };
          else if (ct === 'meanci') f = { caption: `${v.label} of the studied patients (mean with 95% CI)`,
            spec: { type: 'line', noLine: true, perGroup: true, errKind: 'ci', categories: [G], yLabel: v.ylabel || v.label, series: [{ name: v.label, values: [dd.mean], err: [ciHalf(dd)] }] } };
          else if (ct === 'box' || ct === 'dot') f = { caption: `${v.label} of the studied patients${ct === 'dot' ? ` (${P ? 'mean ± SD' : 'median and IQR'})` : ''}`,
            spec: { type: ct, perGroup: true, categories: [G], yLabel: v.ylabel || v.label, points: opts.points, median: !P, series: [{ name: v.label, data: [vals] }] } };
          else if (ct === 'bar' || ct === 'line') f = { caption: `${v.label} of the studied patients (${P ? 'mean' : 'median'}${P ? ({ sem: ' ± SEM', ci: ' ± 95% CI' }[opts.errorBar] || ' ± SD') : ' and IQR'})`,
            spec: { type: 'bar', perGroup: true, categories: [G], yLabel: v.ylabel || v.label, ...valueLabels,
              series: [P ? { name: v.label, values: [dd.mean], err: [errOf(dd)] } : { name: v.label, values: [dd.median], lo: [dd.q1], hi: [dd.q3] }] } };
          else {
            // histogram of every patient's value, equal-width bins
            const sc = niceScale(dd.min, dd.max, 8), edges = [];
            for (let e = sc.min; e < sc.max - 1e-9; e += sc.step) edges.push(e);
            const cnt = new Array(edges.length).fill(0); vals.forEach(x => cnt[Math.min(edges.length - 1, Math.floor((x - sc.min) / sc.step + 1e-9))]++);
            f = { caption: `Distribution of ${lowerFirst(lab)} in the studied patients`,
              spec: { type: 'bar', integer: true, categories: edges.map(e => `${fmt(e, d)}-${fmt(e + sc.step, d)}`), xLabel: v.label, yLabel: 'Number of patients', legend: false, series: [{ name: G, values: cnt }] } };
          }
          figures.push({ sig: true, vid: v.id, ...f, ...(v.caption ? { caption: v.caption } : {}) });
        } else {
          const vals = all.map(r => toCat(r[col])).filter(x => x !== null), present = [...new Set(vals)];
          const levels = catLevels(v, present);
          used.add('desc1Cat'); flags.cat = true;
          const n = vals.length, cnt = levels.map(l => vals.filter(x => x === l).length), pc = cnt.map(c => n ? 100 * c / n : 0);
          const compact = isCompact({ cat: true, levels });
          if (compact) {
            trows.push([{ t: [v.label], b: true, span: 2 }, { t: [npc(cnt[0], pc[0], n)] }]);
            sent.push(`${cap(lab)} was found in ${cnt[0]} (${pctTxt(pc[0])}%) of the studied patients.`);
          } else {
            levels.forEach((lv, li) => trows.push([...(li === 0 ? [{ t: [v.label], b: true, rs: levels.length }] : []), { t: [lv] }, { t: [npc(cnt[li], pc[li], n)] }]));
            if (levels.length) sent.push(`Regarding ${lowerFirst(lab)}, ${listJoin(levels.map((lv, li) => `${cnt[li]} patients (${pctTxt(pc[li])}%) were ${/^[A-Z][a-z]/.test(lv) ? lv.toLowerCase() : lv}`))}.`);
          }
          if (chart === 'none' || !levels.length) continue;
          // one group: a pie by default (bars when there are more than 8 categories)
          const ch1 = chart === 'auto' ? (levels.length <= 8 ? 'piefull' : 'bar') : chart, ct = ch1 === 'pie' || ch1 === 'piefull' ? 'pie' : ch1 === 'hbar' ? 'hbar' : 'bar';
          figures.push({ sig: true, vid: v.id, caption: v.caption || `${v.label} of the studied patients`,
            spec: ct === 'pie' ? { type: 'pie', ...(ch1 === 'piefull' ? { full: true } : {}), categories: [G], yLabel: '% of the studied patients', series: levels.map((lv, li) => ({ name: lv, values: [pc[li]] })) }
              : ct === 'hbar' ? { type: 'hbar', perGroup: true, categories: levels, yLabel: v.ylabel || '% of the studied patients', series: [{ name: v.label, values: pc }] }
              : { type: 'bar', perGroup: true, percent: true, labels: true, categories: levels, yLabel: v.ylabel || '% of the studied patients', series: [{ name: v.label, values: pc }] } });
        }
      }
      const f = [];
      const dp = [flags.param ? meanSdName(true) : '', flags.nonparam ? (FMT.iqr === 'bracket' ? 'median [IQR]' : 'median (IQR)') : '', flags.cat ? 'frequency (%)' : ''].filter(Boolean);
      if (dp.length) f.push(`Data are presented as ${listJoin(dp)}`);
      if (opts.secondRow === 'ci' && flags.param) f.push('95% CI: 95% confidence interval of the mean');
      if (opts.missingNote) f.push(flags.missing.length ? `Missing data: ${flags.missing.join(', ')}` : 'No missing data');
      const notes = b.vars.map(v => v.note).filter(Boolean); if (notes.length) f.push(notes.join(', '));
      return { kind: 'single', title: `${b.table} of the studied patients`, head, rows: trows, footnote: f.join(', ') + '.', comment: wording(sent.join(' ')), figures, twoCol: true,
        meta: { res: [], rawVars: b.vars.filter(v => v.type === 'numeric').map(v => v.id) }, brief: opts.paperStyle ? wording(sent.slice(0, 3).join(' ')) : '', briefSig: false };
    }
    function oneGroupRepeated(v) {
      const tps = v.cols.map(c => c.label || cfg.tpLabels[c.tp] || c.tp), T = tps.length, G = gl[0], lab = plain(v.label);
      // patients with every measurement, so that each comparison uses the same patients
      const Y = byGroup[0].map(r => v.cols.map(c => toNum(r[c.col]))).filter(a => a.every(isFinite)), col = t => Y.map(r => r[t]);
      const param = v.dist === 'param' ? true : v.dist === 'nonparam' ? false
        : (() => { const cells = tps.map((_, t) => normality(col(t))); return cells.filter(r => r && r.p <= 0.05).length <= cells.length * NONNORMAL_SHARE; })();
      used.add(param ? 'desc1Param' : 'desc1Nonparam');
      const desc = tps.map((_, t) => S.describe(col(t)));
      const val = t => !desc[t].n ? '—' : (param ? msd(desc[t].mean, desc[t].sd, d) : medIqr(desc[t], d)) + U(v);
      const w = Y.length >= 3 ? analyzeWithin([Y], param, used, alpha)[0] : { p: NaN };
      const tn = WITHIN_NAME[w.test] || w.test || '', sig = w.p <= alpha;
      // P of each timepoint against the first: the paired test (two timepoints) or the Bonferroni post hoc (three or more, once significant)
      const firstPost = RO.post === 'first';
      const pAt = t => t === 0 ? NaN : T === 2 ? w.p : firstPost && w.post ? w.post[t - 1].p : NaN;
      const change = t => {
        if (t === 0 || Y.length < 2) return '—';
        if (param) { const q = S.pairedT(col(t), col(0)); return `${fmt(q.diff, d)} (${fmt(q.lo, d)} to ${fmt(q.hi, d)})`; }
        const dd = S.describe(Y.map(r => r[t] - r[0])); return `${fmt(dd.median, d)} (${iqrTxt(dd.q1, dd.q3, d)})`;
      };
      const head = ['', opts.nHead === false ? G : `${G} (n=${Y.length})`];
      if (opts.effect) head.push(`Change from ${tps[0]} ${param ? '(95% CI)' : '(IQR)'}`);
      const pCol = T === 2 || firstPost; // other post hoc designs list their pairs below the table instead
      if (pCol) head.push(T === 2 ? 'P value' : `P value (vs ${tps[0]})`);
      const trows = tps.map((tp, t) => [{ t: [tp], b: true }, { t: [val(t)] }, ...(opts.effect ? [{ t: [change(t)] }] : []), ...(pCol ? [{ t: [t === 0 ? '—' : isFinite(pAt(t)) ? fmtP(pAt(t), alpha) : '—'] }] : [])]);
      if (T > 2) trows.push([{ t: [`Overall (${tn})`], b: true }, { t: [isFinite(w.p) ? fmtP(w.p, alpha) : '—'], span: head.length - 1 }]);
      if (T > 2 && !firstPost && w.post) w.post.forEach(q => trows.push([{ t: [`P (${tps[q.b]} vs ${tps[q.a]})`], b: true }, { t: [fmtP(q.p, alpha)], span: head.length - 1 }]));
      const first = desc[0], last = desc[T - 1], c0 = param ? first.mean : first.median, c1 = param ? last.mean : last.median;
      const dir = c1 < c0 ? 'decreased' : 'increased', sent = [];
      if (!isFinite(w.p)) sent.push(`The change in ${lowerFirst(lab)} over time could not be tested: fewer than three patients had every measurement.`);
      else if (T === 2) sent.push(`${cap(lab)} ${sig ? `${dir} significantly` : 'did not change significantly'} from ${val(0)} at ${lowerFirst(tps[0])} to ${val(1)} at ${lowerFirst(tps[1])} (${tn}, P value ${pTxt(w.p)}).`);
      else {
        sent.push(`${cap(lab)} ${sig ? 'changed significantly over time' : 'did not change significantly over time'} (${tn}, P value ${pTxt(w.p)}); it was ${val(0)} at ${lowerFirst(tps[0])} and ${val(T - 1)} at ${lowerFirst(tps[T - 1])}.`);
        if (w.post && !firstPost) {
          const sig2 = w.post.filter(q => q.p <= alpha);
          sent.push(sig2.length ? `It differed significantly in ${sig2.length > 1 ? 'these comparisons' : 'the comparison'}: ${listJoin(sig2.map(q => `${lowerFirst(tps[q.b])} vs ${lowerFirst(tps[q.a])}`))} (P value ${pList(sig2.map(q => q.p))}).`
            : `None of the ${RO.post === 'all' ? 'pairwise' : 'consecutive'} comparisons was significant after ${RO.adjust === 'none' ? 'testing' : RO.adjust === 'holm' ? 'Holm correction' : 'Bonferroni correction'}.`);
        } else if (w.post) {
          const lower = [], higher = [], same = [];
          w.post.forEach(q => { const t = q.t, ct = param ? desc[t].mean : desc[t].median; (q.p <= alpha ? (ct < c0 ? lower : higher) : same).push({ tp: tps[t], p: q.p }); });
          const part = (list, word) => `significantly ${word} at ${tpGroup(list.map(x => x.tp))} (P value ${list.length > 1 ? pList(list.map(x => x.p)) : pTxt(list[0].p)})`;
          const parts = [lower.length ? part(lower, 'lower') : '', higher.length ? part(higher, 'higher') : ''].filter(Boolean);
          if (parts.length) sent.push(`Compared with ${lowerFirst(tps[0])}, it was ${parts.join(' and ')}${same.length ? `, with no significant difference at ${tpGroup(same.map(x => x.tp))}` : ''}.`);
          else sent.push(`None of the measurements differed significantly from ${lowerFirst(tps[0])}${RO.adjust === 'none' ? '' : ` after ${RO.adjust === 'holm' ? 'Holm' : 'Bonferroni'} correction`}.`);
        }
      }
      const f = [];
      if (sig || (w.post && w.post.some(q => q.p <= alpha))) f.push(`*: Significant as P value ≤ ${alpha}`);
      f.push(`Data are presented as ${param ? meanSdName(true) : (FMT.iqr === 'bracket' ? 'median [IQR]' : 'median (IQR)')} of the ${Y.length} patients with every measurement`);
      if (opts.effect) f.push(param ? 'Change: mean difference from the first measurement with 95% CI' : 'Change: median (IQR) of the differences from the first measurement');
      const sphTxt = param && T > 2 && RO.sph !== 'gg' ? (RO.sph === 'hf' ? ' (Huynh-Feldt)' : ' (sphericity assumed)') : '';
      if (isFinite(w.p)) f.push(T === 2 ? `P value: ${tn}` : `Overall: ${tn}${sphTxt}${w.post ? `, ${firstPost ? `P value (vs ${tps[0]})` : 'P (… vs …)'}: ${ADJ_NAME[RO.adjust]} ${param ? 'paired t-test' : 'Wilcoxon signed-rank test'}${firstPost ? '' : ' ' + POST_WHAT(tps)}` : ''}`);
      if (v.note) f.push(v.note);
      const ct = v.chart && v.chart !== 'auto' ? v.chart : opts.chartStyle;
      const meanChart = ct === 'bar' || ct === 'line' || (ct === 'auto' && param);
      const marks = opts.sigMarks ? { sigCat: tps.map((_, t) => pAt(t)), alpha, sigWhat: tps[0] } : {};
      const figures = v.chart === 'none' ? [] : [{ sig: !!sig, vid: v.id, caption: v.caption || `${v.label} of the studied patients over time${ct === 'meanci' ? ' (mean with 95% CI)' : ''}`,
        spec: ct === 'violin' ? { type: 'violin', categories: tps, yLabel: v.ylabel || v.label, legend: false, points: opts.points, ...marks, series: [{ name: G, data: tps.map((_, t) => col(t)) }] }
        : ct === 'meanci' ? { type: 'line', errKind: 'ci', categories: tps, yLabel: v.ylabel || v.label, xLabel: 'Time', legend: false, ...marks, series: [{ name: G, values: desc.map(x => x.mean), err: desc.map(ciHalf) }] }
        : meanChart
          ? { type: ct === 'bar' ? 'bar' : 'line', categories: tps, yLabel: v.ylabel || v.label, xLabel: 'Time', legend: false, ...marks, ...(ct === 'bar' ? valueLabels : {}), ...(opts.rmIndividual && ct !== 'bar' ? { individual: [Y] } : {}),
              series: [{ name: G, values: desc.map(x => param ? x.mean : x.median), err: desc.map(x => param ? errOf(x) : null), lo: param ? null : desc.map(x => x.q1), hi: param ? null : desc.map(x => x.q3) }] }
          : { type: 'box', categories: tps, yLabel: v.ylabel || v.label, legend: false, points: opts.points || ct === 'dot', ...marks, series: [{ name: G, data: tps.map((_, t) => col(t)) }] } }];
      return { kind: 'repeated', vid: v.id, title: `${v.label} of the studied patients over time`, head, rows: trows, footnote: f.join(', ') + '.', comment: wording(sent.join(' ')),
        brief: opts.paperStyle ? wording(sent[0] || '') : '', briefSig: !!sig, figures, meta: { param, tps, within: [w] } };
    }


    // a categorical variable measured at several timepoints: n (%) at each time in each group, the groups compared at each time
    // (chi-square / Fisher), and the change over time within each group (McNemar or McNemar-Bowker for two times; Cochran's Q
    // for yes/no or Friedman on the ordered categories for three or more), with the patients who have every measurement
    function catRepeated(v) {
      const tps = v.cols.map(c => c.label || cfg.tpLabels[c.tp] || c.tp), T = tps.length, lab = plain(v.label);
      const present = [...new Set(v.cols.flatMap(c => rows.map(r => toCat(r[c.col])).filter(x => x !== null)))];
      const levels = (v.levels && v.levels.length ? v.levels.filter(l => present.includes(l)) : []).concat(present.filter(l => !(v.levels || []).includes(l)).sort((a, b) => isFinite(+a) && isFinite(+b) ? a - b : a.localeCompare(b)));
      if (!levels.length) return null;
      const binary = levels.length === 2, pos = binary ? (levels.find(l => POSITIVE.test(l) || /^(present|positive)$/i.test(l)) || levels[0]) : null, show = binary ? [pos] : levels;
      const sets = k >= 2 ? byGroup.map((rs, i) => [gl[i], rs]) : [[opts.groupWord1 || 'All patients', rows]];
      // within each group: the change over time
      const within = sets.map(([, rs]) => { const M = rs.map(r => v.cols.map(c => toCat(r[c.col]))).filter(m => m.every(x => x !== null && levels.includes(x))); if (M.length < 3) return { n: M.length, p: NaN, test: '' };
        if (T === 2) { const t = levels.map(a => levels.map(b2 => M.filter(m => m[0] === a && m[1] === b2).length)); const q = S.mcnemar(t); used.add('mcnemar'); return { n: M.length, p: q.p, test: levels.length === 2 ? 'McNemar' : 'McNemar-Bowker' }; }
        const om = binary ? (q => ({ n: M.length, p: q ? q.p : NaN, test: "Cochran's Q" }))(S.cochranQ(M.map(m => m.map(x => +(x === pos))))) : (q => ({ n: M.length, p: q.p, test: 'Friedman' }))(S.friedman(M.map(m => m.map(x => levels.indexOf(x) + 1))));
        used.add(binary ? 'cochran' : 'friedcat');
        if (isFinite(om.p) && (om.p <= alpha || RO.always)) { const P = rmPairs(T), raw = P.map(([a, b2]) => S.mcnemar(levels.map(x => levels.map(y => M.filter(m => m[a] === x && m[b2] === y).length))).p), adj = adjust(raw);
          om.post = P.map(([a, b2], q) => ({ a, b: b2, p: adj[q] })); used.add('mcnemarpost'); }
        return om; });
      // between the groups: at each time
      const between = k >= 2 ? v.cols.map(c => { const gv = byGroup.map(rs => rs.map(r => toCat(r[c.col])).filter(x => x !== null && levels.includes(x))); return analyzeCategorical(gv, levels, used, opts, v.ordinal ? v.ordTest || 'rank' : null, v.test); }) : [];
      const cnt = (rs, c, l) => { const xs = rs.map(r => toCat(r[c.col])).filter(x => x !== null && levels.includes(x)); return [xs.filter(x => x === l).length, xs.length]; };
      const cell = (rs, c, l) => { const [a, n] = cnt(rs, c, l); return { t: [npc(a, n ? 100 * a / n : 0, n)] }; };
      const head = ['', ...(binary ? [] : ['']), ...sets.map(([g, rs]) => opts.nHead === false ? g : `${g} (n=${rs.length})`), ...(k >= 2 ? ['P value'] : [])];
      const trows = [];
      v.cols.forEach((c, t) => show.forEach((l, li) => trows.push([{ t: [li ? '' : tps[t]], b: !li }, ...(binary ? [] : [{ t: [l] }]), ...sets.map(([, rs]) => cell(rs, c, l)),
        ...(k >= 2 ? [{ t: [li ? '' : isFinite(between[t].p) ? fmtP(between[t].p, alpha) : '—'] }] : [])])));
      trows.push([{ t: ['P value over time'], b: true }, ...(binary ? [] : [{ t: [''] }]), ...within.map(w => ({ t: [isFinite(w.p) ? fmtP(w.p, alpha) : '—'] })), ...(k >= 2 ? [{ t: [''] }] : [])]);
      const postPairs = T > 2 ? rmPairs(T) : [], anyPost = within.some(w => w.post);
      if (anyPost) postPairs.forEach(([a, b2]) => trows.push([{ t: [`P (${tps[b2]} vs ${tps[a]})`], b: false }, ...(binary ? [] : [{ t: [''] }]), ...within.map(w => { const q = (w.post || []).find(x => x.a === a && x.b === b2); return { t: [q && isFinite(q.p) ? fmtP(q.p, alpha) : '—'] }; }), ...(k >= 2 ? [{ t: [''] }] : [])]));
      // the comment
      const sent = [], at = t => lowerFirst(tps[t]), pctOf = (rs, t, l) => { const [a, n] = cnt(rs, v.cols[t], l); return n ? 100 * a / n : 0; };
      const what = binary ? (POSITIVE.test(pos) ? lowerFirst(lab) : `“${pos}”`) : lowerFirst(lab);
      sets.forEach(([g, rs], i) => { const w = within[i], who = k >= 2 ? `In ${g}` : 'Among the studied patients';
        if (!isFinite(w.p)) { sent.push(`${who}, the change in ${lowerFirst(lab)} over time could not be tested (fewer than three patients had every measurement).`); return; }
        const sig = w.p <= alpha;
        if (binary) sent.push(`${who}, ${what} was found in ${pctTxt(pctOf(rs, 0, pos))}% at ${at(0)} and ${pctTxt(pctOf(rs, T - 1, pos))}% at ${at(T - 1)}; this ${sig ? 'change was significant' : 'did not change significantly'} (${w.test}, P value ${pTxt(w.p)}).`.replace('this did not change', 'it did not change'));
        else sent.push(`${who}, the distribution of ${lowerFirst(lab)} ${sig ? 'changed significantly' : 'did not change significantly'} over time (${w.test}, P value ${pTxt(w.p)}).`);
        if (w.post) { const sp = w.post.filter(q => isFinite(q.p) && q.p <= alpha), corr = RO.adjust === 'none' ? '' : ` after ${RO.adjust === 'holm' ? 'Holm' : 'Bonferroni'} correction`;
          sent.push(sp.length ? `Pairwise, it differed significantly between ${listJoin(sp.map(q => `${at(q.b)} and ${at(q.a)}`))} (P value ${sp.length > 1 ? pList(sp.map(q => q.p)) : pTxt(sp[0].p)})${corr}${sp.length < w.post.length ? `, but not in the other ${w.post.length - sp.length > 1 ? 'comparisons' : 'comparison'}` : ''}.`
            : `None of the pairwise comparisons ${POST_WHAT(tps.map(lowerFirst))} was significant${corr}.`); } });
      if (k >= 2) { const sigT = between.map((b2, t) => [t, b2.p]).filter(([, q]) => isFinite(q) && q <= alpha), nsT = between.map((b2, t) => [t, b2.p]).filter(([, q]) => isFinite(q) && q > alpha);
        if (sigT.length) sent.push(`${binary ? `The proportion of patients with ${what}` : `The distribution of ${lowerFirst(lab)}`} differed significantly between the groups at ${listJoin(sigT.map(([t]) => at(t)))} (P value ${sigT.length > 1 ? pList(sigT.map(x => x[1])) : pTxt(sigT[0][1])})${nsT.length ? `, but not at ${listJoin(nsT.map(([t]) => at(t)))}` : ''}.`);
        else if (nsT.length) sent.push(`The groups did not differ significantly at any time (P value > ${alpha}).`); }
      const anySig = within.some(w => isFinite(w.p) && w.p <= alpha) || between.some(b2 => isFinite(b2.p) && b2.p <= alpha);
      const f = []; if (anySig) f.push(`*: Significant as P value ≤ ${alpha}`);
      f.push(`Data are presented as frequency (%)`);
      if (k >= 2) f.push(`P value: groups compared at each time (${[...new Set(between.map(b2 => b2.test).filter(x => x && x !== '—'))].join(' / ') || 'Chi-square'} test)`);
      const wt = [...new Set(within.map(w => w.test).filter(Boolean))]; if (wt.length) f.push(`P value over time: ${wt.join(' / ')} test of the patients with every measurement${wt.includes('Friedman') ? ' (categories in their order)' : ''}`);
      if (anyPost) f.push(`P (… vs …): ${ADJ_NAME[RO.adjust] || 'Bonferroni-adjusted'} ${binary ? 'McNemar' : 'McNemar-Bowker'} test`);
      if (v.note) f.push(v.note);
      const cats = sets.flatMap(([g]) => tps.map(tp => k >= 2 ? `${g}: ${tp}` : tp));
      const figures = v.chart === 'none' ? [] : [{ sig: anySig, vid: v.id, caption: v.caption || `${v.label} of the studied ${k >= 2 ? 'groups' : 'patients'} over time`,
        spec: binary ? { type: k >= 2 ? 'line' : 'bar', categories: tps, yLabel: v.ylabel || `% ${POSITIVE.test(pos) ? lab : pos}`, xLabel: 'Time', legend: k >= 2, series: sets.map(([g, rs]) => ({ name: g, values: tps.map((_, t) => +pctOf(rs, t, pos).toFixed(2)) })) }
          : { type: 'stacked', categories: cats, yLabel: v.ylabel || '% of patients', series: levels.map(l => ({ name: l, values: sets.flatMap(([, rs]) => tps.map((_, t) => +pctOf(rs, t, l).toFixed(2))) })) } }];
      return { kind: 'repeated', vid: v.id, title: `${v.label} of the studied ${k >= 2 ? 'groups' : 'patients'} over time`, head, rows: trows, footnote: f.join(', ') + '.', comment: wording(sent.join(' ')),
        brief: opts.paperStyle ? wording(sent[0] || '') : '', briefSig: anySig, figures, meta: { cat: true, tps, levels, within, between: between.map(b2 => ({ p: b2.p, test: b2.test })), alpha, binary, show, sets: sets.map(([g, rs]) => opts.nHead === false ? g : `${g} (n=${rs.length})`), cells: sets.map(([, rs]) => v.cols.map(c => show.map(l => cell(rs, c, l).t[0]))) } };
    }
    // the options of a table (step 2, Tables): its columns and order, for that table only
    const TB_KEYS = ['ynBlock', 'ynTitle', 'hideZero', 'rareOther', 'boldSigMax', 'smdCol', 'adjCol', 'adjVars', 'commentStyle', 'nsWord', 'commentOrder', 'totalCol', 'nCol', 'missCol', 'effect', 'showStat', 'hideNs', 'postLetters', 'groupTrend', 'tableSort', 'pairCols', 'nntCol', 'tableGroupOrder', 'hlSig', 'hlMiss', 'hlEff'];
    let tbSaved = null; const tbRestore = () => { if (tbSaved) { Object.assign(opts, tbSaved); tbSaved = null; } };
    for (const b of blocks) {
      tbRestore(); setStyle(); { const o2 = b.kind === 'single' && cfg.tableOpts && cfg.tableOpts[b.table]; if (o2) { const ks = TB_KEYS.filter(x => o2[x] !== undefined); if (ks.length) { tbSaved = Object.fromEntries(ks.map(x => [x, opts[x]])); ks.forEach(x => { opts[x] = o2[x]; }); } }
        // CONSORT: no effect sizes in the baseline table (a table named Baseline … / Demographic …, or whose variables all have the baseline role), unless the table's own options ask for them
        if (b.kind === 'single' && k > 1 && opts.effNoBase !== false && opts.effect && !(o2 && o2.effect !== undefined) && (/^(baseline|demographic)/i.test(String(b.table || '').trim()) || (b.vars.length && b.vars.every(v => v.role === 'baseline')))) { tbSaved = tbSaved || {}; if (!('effect' in tbSaved)) tbSaved.effect = opts.effect; opts.effect = false; used.add('noEffBase'); } }
      setStyle();
      if (b.kind === 'repeated' && b.vars[0].type === 'categorical') { const sc = catRepeated(b.vars[0]); if (sc) sections.push(sc); continue; }
      if (k === 1) { sections.push(b.kind === 'repeated' ? oneGroupRepeated(b.vars[0]) : oneGroupSingle(b)); continue; }
      if (b.kind === 'repeated') {
        const v = b.vars[0];
        const tps = v.cols.map(c => c.label || cfg.tpLabels[c.tp] || c.tp);
        const per = v.cols.map(c => byGroup.map(rs => rs.map(r => toNum(r[c.col])).filter(isFinite)));
        // decide parametric for the whole outcome
        let param;
        if (v.dist === 'param') param = true;
        else if (v.dist === 'nonparam') param = false;
        else {
          // non-parametric when more than a quarter of group × timepoint cells fail Shapiro-Wilk
          const cells = per.flat().map(g => normality(g));
          param = cells.filter(r => r && r.p <= 0.05).length <= cells.length * NONNORMAL_SHARE;
        }
        const results = per.map(gv => analyzeNumeric(gv, param ? 'param' : 'nonparam', used, opts));
        const tm = testMarker(results.map(r => r.test));
        const anySig = results.some(r => r.p <= alpha);
        const showPost = numbered && anySig;
        const head = ['', ...groupHeads, 'P value'];
        if (opts.showStat) head.push('Test');
        if (showPost) head.push('Post hoc');
        if (opts.effect) head.push('MD (95% CI)');
        const trows = results.map((r, t) => {
          const cells = [{ t: [tps[t]], b: true }];
          r.desc.forEach(dd => cells.push({ t: [param ? msd(dd.mean, dd.sd, d) : medIqr(dd, d)] }));
          cells.push({ t: [fmtP(r.p, alpha) + (isFinite(r.p) ? tm.mark(r.test) : '')] });
          if (opts.showStat) cells.push({ t: [r.stat], small: true });
          if (showPost) cells.push({ t: r.p <= alpha ? postHocLines(r) : ['---'], small: true });
          if (opts.effect) cells.push({ t: effectLines(r) });
          return cells;
        });
        // optional rows comparing the groups on the change from the first timepoint and on the area under the curve
        const extraRes = [], extraNote = [];
        const extraRow = (label, r) => {
          const cells = [{ t: [label], b: true }, ...r.desc.map(dd => ({ t: [!dd.n ? '—' : r.param ? msd(dd.mean, dd.sd, d) : medIqr(dd, d)] })), { t: [fmtP(r.p, alpha) + (isFinite(r.p) ? tm.mark(r.test) : '')] }];
          if (opts.showStat) cells.push({ t: [r.stat], small: true });
          if (showPost) cells.push({ t: r.p <= alpha ? postHocLines(r) : ['---'], small: true });
          if (opts.effect) cells.push({ t: effectLines(r) });
          return cells;
        };
        // the reference of the change: the outcome's own reference timepoint (step 3), else the first
        const r0 = Math.min(tps.length - 1, Math.max(0, +(v.refTp || 0) || 0));
        // the analysis of this repeated measure, chosen from its own data (step 4, "Analysis of each repeated measure");
        // each part can also be set by hand for this measure (v.rmPlan) or ticked for every measure in step 4
        const po = repPlan(v, tps, param, r0);
        if ((po.change === 'abs' || po.change === 'pct') && k > 1 && tps.length > 1) {
          const pct = po.change === 'pct';
          for (let t = 0; t < tps.length; t++) {
            if (t === r0) continue;
            const gv = byGroup.map(rs => rs.map(r => [toNum(r[v.cols[r0].col]), toNum(r[v.cols[t].col])]).filter(([a, b]) => isFinite(a) && isFinite(b) && (!pct || a !== 0)).map(([a, b]) => pct ? (b - a) / Math.abs(a) * 100 : b - a));
            if (gv.some(x => x.length < 2)) continue;
            const r = analyzeNumeric(gv, v.dist, used, opts);
            extraRes.push({ kind: 'change', t, r }); used.add(pct ? 'rmChangePct' : 'rmChange'); trows.push(extraRow(`${pct ? '% change' : 'Change'} ${tps[t]} − ${tps[r0]}`, r));
          }
          extraNote.push(pct ? `% change: (later − ${tps[r0]}) / ${tps[r0]} × 100 in patients with both values` : `Change: value − ${tps[r0]} in patients with both values`);
        }
        if (po.auc && k > 1 && tps.length > 1) {
          // area under the curve over the timepoints by the trapezoid rule, timepoints one unit apart
          const tt = timesOf(v), gv = byGroup.map(rs => rs.map(r => v.cols.map(c => toNum(r[c.col]))).filter(a => a.every(isFinite)).map(a => a.slice(1).reduce((s2, y, i) => s2 + (y + a[i]) / 2 * (tt[i + 1] - tt[i]), 0)));
          if (gv.every(x => x.length >= 2)) {
            const r = analyzeNumeric(gv, 'auto', used, opts);
            extraRes.push({ kind: 'auc', r }); used.add('rmAuc'); trows.push(extraRow('AUC over time', r));
            extraNote.push(`AUC: area under the curve over all timepoints (trapezoid rule, ${tt.real ? 'with the real time between the timepoints' : 'equal spacing'}; patients with every measurement)`);
          }
        }
        let within = null, withinNote = '';
        if (opts.within && v.cols.length >= 2) {
          const mats = byGroup.map(rs => rs.map(r => v.cols.map(c => toNum(r[c.col]))).filter(a => a.every(isFinite)));
          within = analyzeWithin(mats, param, used, alpha);
          const filler = () => ({ t: [''], span: head.length - 1 - k });
          trows.push([{ t: ['P (within group)'], b: true }, ...within.map(w => ({ t: [fmtP(w.p, alpha)] })), filler()]);
          const hasPost = within.some(w => w.post);
          if (hasPost) within.find(w => w.post).post.forEach((q, qi) =>
            trows.push([{ t: [`P (${tps[q.b]} vs ${tps[q.a]})`], b: true }, ...within.map(w => ({ t: [w.post ? fmtP(w.post[qi].p, alpha) : '---'] })), filler()]));
          withinNote = `P (within group): change over time within each group by ${tps.length === 2 ? (param ? 'paired t-test' : 'Wilcoxon signed-rank test') : (param ? `repeated-measures ANOVA${RO.sph === 'hf' ? ' (Huynh-Feldt)' : RO.sph === 'none' ? ' (sphericity assumed)' : ''}` : 'Friedman test')}`;
          if (hasPost) withinNote += `, P (… vs …): ${ADJ_NAME[RO.adjust]} ${param ? 'paired t-test' : 'Wilcoxon signed-rank test'} ${POST_WHAT(tps)}`.replace('P (… vs …)', RO.post === 'first' ? `P (… vs ${tps[0]})` : 'P (… vs …)');
        }
        // group × time interaction by mixed (split-plot) ANOVA — parametric outcomes only
        let mixed = null;
        if (opts.mixed && param && v.cols.length >= 2) {
          const mats = byGroup.map(rs => rs.map(r => v.cols.map(c => toNum(r[c.col]))).filter(a => a.every(isFinite)));
          if (mats.every(Y => Y.length >= 2)) {
            mixed = S.mixedAnova(mats); used.add('mixed');
            trows.push([{ t: ['Group × time interaction'], b: true }, { t: [fmtP(mixed.interaction.p, alpha)], span: k }, { t: [''], span: head.length - 1 - k }]);
            withinNote = [withinNote, 'Group × time interaction: mixed ANOVA (Greenhouse-Geisser)'].filter(Boolean).join(', ');
          }
        }
        // linear mixed model: group, time (continuous) and group × time, a random intercept per patient, every available value (REML; Wald tests)
        let lmm = null;
        if (po.lmm && k > 1 && v.cols.length >= 2) {
          // group and time as categories with sum-to-zero (effect) coding, so the group and time tests are averaged over the other factor (type III)
          const T0 = v.cols.length, y = [], X = [], sid = [], eff = (i, n) => Array.from({ length: n - 1 }, (_, q) => i === n - 1 ? -1 : +(i === q));
          byGroup.forEach((rs, gi) => rs.forEach((r, ri) => v.cols.forEach((c, t) => { const val = toNum(r[c.col]); if (!isFinite(val)) return;
            y.push(val); sid.push(gi + ':' + ri); const gd = eff(gi, k), td = eff(t, T0); X.push([1, ...gd, ...td, ...gd.flatMap(g => td.map(tq => g * tq))]); })));
          const m = y.length > k * T0 + 4 ? S.lmmRandomIntercept(y, X, sid) : null;
          if (m) {
            const G = gl.slice(1).map((_, q) => 1 + q), Tm = Array.from({ length: T0 - 1 }, (_, q) => k + q), I = Array.from({ length: (k - 1) * (T0 - 1) }, (_, q) => k + T0 - 1 + q), wg = m.wald(G), wt = m.wald(Tm), wi = m.wald(I);
            if (wg && wt && wi) {
              lmm = { group: wg, time: wt, inter: wi, m }; used.add('lmm');
              const fill = () => ({ t: [''], span: head.length - 1 - k });
              trows.push([{ t: ['Mixed model: group'], b: true }, { t: [fmtP(wg.p, alpha)], span: k }, fill()], [{ t: ['Mixed model: time'], b: true }, { t: [fmtP(wt.p, alpha)], span: k }, fill()], [{ t: ['Mixed model: group × time'], b: true }, { t: [fmtP(wi.p, alpha)], span: k }, fill()]);
              withinNote = [withinNote, `Mixed model: linear mixed model with group, time (as categories) and group × time and a random intercept per patient, using every available value (${m.nSubj} patients, ${m.nObs} measurements; Wald tests)`].filter(Boolean).join(', ');
            }
          }
        }
        // linear trend over time within each group: the linear contrast of each patient's values, tested against zero
        let trend = null;
        if (po.trend && v.cols.length >= 3) {
          const tt = timesOf(v), mt = S.mean(tt), cw = tt.map(x => x - mt), mats = byGroup.map(rs => rs.map(r => v.cols.map(c => toNum(r[c.col]))).filter(a => a.every(isFinite)));
          trend = mats.map(Y => { if (Y.length < 3) return null; const sc = Y.map(a => a.reduce((t, x, i) => t + x * cw[i], 0)), m0 = S.mean(sc), se = S.sd(sc) / Math.sqrt(sc.length), tv = m0 / se; return { slope: m0 / cw.reduce((t, x) => t + x * x, 0), p: se > 0 ? 2 * (1 - jStat.studentt.cdf(Math.abs(tv), sc.length - 1)) : 1 }; });
          used.add('rmTrend'); trows.push([{ t: ['P (linear trend over time)'], b: true }, ...trend.map(x => ({ t: [x ? fmtP(x.p, alpha) : '—'] })), { t: [''], span: head.length - 1 - k }]);
          withinNote = [withinNote, 'P (linear trend over time): linear contrast of each patient\'s values against zero (one-sample t-test)'].filter(Boolean).join(', ');
        }
        // responders: patients whose value fell (or rose) by at least the chosen % from the reference timepoint
        let resp = null;
        if (v.resp && +v.resp.pct > 0 && k > 1) {
          const fall = v.resp.dir !== 'rise', thr = +v.resp.pct; resp = [];
          for (let t = 0; t < tps.length; t++) {
            if (t === r0) continue;
            const gv = byGroup.map(rs => rs.map(r => [toNum(r[v.cols[r0].col]), toNum(r[v.cols[t].col])]).filter(([a, b]) => isFinite(a) && isFinite(b) && a !== 0)
              .map(([a, b]) => (fall ? (a - b) : (b - a)) / Math.abs(a) * 100 >= thr ? 'Responder' : 'Non-responder'));
            if (gv.some(x => !x.length)) continue;
            const cr = analyzeCategorical(gv, ['Responder', 'Non-responder'], used, opts); resp.push({ t, cr });
            trows.push([{ t: [`Responders at ${tps[t]}`], b: true }, ...cr.table[0].map((c, j) => ({ t: [npc(c, cr.pct[0][j], cr.ns[j])] })), { t: [fmtP(cr.p, alpha) + (isFinite(cr.p) ? tm.mark(cr.test) : '')] }, ...(head.length - 2 - k > 0 ? [{ t: [''], span: head.length - 2 - k }] : [])]);
          }
          if (resp.length) extraNote.push(`Responders: ${fall ? 'fall' : 'rise'} of at least ${thr}% from ${tps[r0]}, n (%) of the patients with both values, compared by ${testNames(resp.map(x => x.cr)) || 'the Chi-square test'}`);
        }
        const fillTail = () => head.length - 2 - k > 0 ? [{ t: [''], span: head.length - 2 - k }] : [];
        const matsC = byGroup.map(rs => rs.map(r => v.cols.map(c => toNum(r[c.col]))).filter(a => a.every(isFinite)));
        // ANCOVA at each later timepoint, adjusted for the reference (baseline) value
        let anc = null;
        if (po.ancova && k > 1 && tps.length > 1) { anc = [];
          for (let t = 0; t < tps.length; t++) { if (t === r0) continue;
            const y = [], g = [], cv = []; byGroup.forEach((rs, gi) => rs.forEach(r => { const b0 = toNum(r[v.cols[r0].col]), x = toNum(r[v.cols[t].col]); if (isFinite(b0) && isFinite(x)) { y.push(x); g.push(gi); cv.push([b0]); } }));
            const a = y.length > k + 3 ? S.ancova(y, g, cv, k) : null; if (!a) continue; anc.push({ t, a });
            trows.push([{ t: [`${tps[t]}, adjusted for ${tps[r0]}`], b: true }, ...a.adj.map(m => ({ t: [`${fmt(m.mean, d)} ± ${fmt(m.se, d)}`] })), { t: [fmtP(a.p, alpha)] }, ...fillTail()]); }
          if (anc.length) { used.add('rmAncova'); extraNote.push(`Adjusted for ${tps[r0]}: adjusted mean ± SE by ANCOVA with the ${tps[r0]} value as covariate`); } }
        // improved / unchanged / worse at each timepoint: a change beyond the chosen amount in the better direction
        let iuw = null;
        if (v.iuw && isFinite(+v.iuw.thr) && v.iuw.thr !== '' && k > 1) { const thr = Math.abs(+v.iuw.thr), low = v.iuw.better !== 'higher'; iuw = [];
          for (let t = 0; t < tps.length; t++) { if (t === r0) continue;
            const gv = byGroup.map(rs => rs.map(r => [toNum(r[v.cols[r0].col]), toNum(r[v.cols[t].col])]).filter(([a2, b2]) => isFinite(a2) && isFinite(b2)).map(([a2, b2]) => { const gain = low ? a2 - b2 : b2 - a2; return gain > thr ? 'Improved' : gain < -thr ? 'Worse' : 'Unchanged'; }));
            if (gv.some(x => !x.length)) continue; const cr = analyzeCategorical(gv, ['Improved', 'Unchanged', 'Worse'], used, opts); iuw.push({ t, cr });
            trows.push([{ t: [`Improved / unchanged / worse at ${tps[t]}`], b: true }, ...cr.ns.map((_, j) => ({ t: [cr.table.map(row => row[j]).join(' / ')] })), { t: [fmtP(cr.p, alpha)] }, ...fillTail()]); }
          if (iuw.length) { used.add('rmIuw'); extraNote.push(`Improved / unchanged / worse: a change of more than ${fmt(thr, d)}${U(v)} from ${tps[r0]} (${low ? 'lower' : 'higher'} values are better), number of patients`); } }
        // sphericity: Mauchly's test with the Greenhouse-Geisser and Huynh-Feldt epsilons
        let sph = null;
        if (opts.rmSphReport && tps.length >= 3) { const M = matsC.filter(m => m.length), mc = M.length ? S.mauchly(M) : null, mx = M.length ? S.mixedAnova(M) : null;
          if (mc && mx) { const N2 = M.reduce((a2, m) => a2 + m.length, 0), g2 = M.length, T1 = tps.length - 1, gg = mx.eps, hf = Math.min(1, ((N2 - g2 + 1) * T1 * gg - 2) / (T1 * (N2 - g2 - T1 * gg)));
            sph = { mc, gg, hf }; used.add('rmSph'); extraNote.push(`Sphericity: Mauchly's W = ${fmt(mc.W, 3)}, χ²(${mc.df}) = ${fmt(mc.chi, 2)}, P ${pTxt(mc.p)}; Greenhouse-Geisser ε = ${fmt(gg, 3)}, Huynh-Feldt ε = ${fmt(hf, 3)}`); } }
        // profile analysis: parallelism (group × time), levels (groups) and flatness (time)
        let prof = null;
        if (opts.rmProfile && tps.length >= 2) { const pa = S.profileAnalysis(matsC.filter(m => m.length));
          if (pa) { prof = pa; used.add('rmProfile'); const row = (n, txt, p) => [{ t: [n], b: true }, { t: [txt], span: k }, { t: [fmtP(p, alpha)] }, ...fillTail()];
            if (pa.parallel) trows.push(row('Profile analysis: parallelism (group × time)', `Wilks' Λ = ${fmt(pa.parallel.wilks, 3)}, F(${pa.parallel.df1}, ${fmt(pa.parallel.df2, 1)}) = ${fmt(pa.parallel.F, 2)}`, pa.parallel.p));
            if (pa.levels) trows.push(row('Profile analysis: levels (groups)', `F(${pa.levels.df1}, ${pa.levels.df2}) = ${fmt(pa.levels.F, 2)}`, pa.levels.p));
            trows.push(row('Profile analysis: flatness (time)', `Hotelling's T² = ${fmt(pa.flatness.T2, 2)}, F(${pa.flatness.df1}, ${pa.flatness.df2}) = ${fmt(pa.flatness.F, 2)}`, pa.flatness.p));
            extraNote.push(`Profile analysis of the patients with every measurement (n=${pa.N}): parallelism by MANOVA of consecutive differences, levels by ANOVA of each patient's mean, flatness by Hotelling's T²`); } }
        let comment = repeatedComment(plain(v.label), tps, results, gl, alpha, detailed);
        if (anc && anc.length) { const sg = anc.filter(x => x.a.p <= alpha); comment += sg.length ? ` After adjustment for the ${lowerFirst(tps[r0])} value, ${lowerFirst(plain(v.label))} differed significantly between the groups at ${listJoin(sg.map(x => `${lowerFirst(tps[x.t])} (P value ${pTxt(x.a.p)})`))}.` : ` After adjustment for the ${lowerFirst(tps[r0])} value, the groups did not differ significantly at any later timepoint.`; }
        if (iuw && iuw.length) { const sg = iuw.filter(x => x.cr.p <= alpha); if (sg.length) comment += ` The proportions of improved, unchanged and worse patients differed significantly at ${listJoin(sg.map(x => `${lowerFirst(tps[x.t])} (P value ${pTxt(x.cr.p)})`))}.`; }
        if (sph && sph.mc.p <= 0.05) comment += ` The assumption of sphericity was violated (Mauchly's test P value ${pTxt(sph.mc.p)}), so the degrees of freedom were corrected (ε = ${fmt(opts.rmSph === 'hf' ? sph.hf : sph.gg, 2)}).`;
        if (prof) { const parts = [];
          if (prof.parallel) parts.push(`the profiles of the groups were ${prof.parallel.p <= alpha ? 'not parallel' : 'parallel'} (P value ${pTxt(prof.parallel.p)})`);
          if (prof.levels) parts.push(`their overall levels ${prof.levels.p <= alpha ? 'differed significantly' : 'did not differ significantly'} (P value ${pTxt(prof.levels.p)})`);
          parts.push(`${lowerFirst(plain(v.label))} ${prof.flatness.p <= alpha ? 'changed significantly' : 'did not change significantly'} over time (flatness P value ${pTxt(prof.flatness.p)})`);
          comment += ` In profile analysis, ${listJoin(parts)}.`; }
        if (lmm) comment += ` In the linear mixed model, the group × time interaction was ${lmm.inter.p <= alpha ? 'significant' : 'insignificant'} (P value ${pTxt(lmm.inter.p)}).`;
        if (trend) { const sg = trend.map((x, i) => x && x.p <= alpha ? `${gl[i]} (P value ${pTxt(x.p)})` : '').filter(Boolean); if (sg.length) comment += ` ${cap(plain(v.label))} showed a significant linear trend over time in ${listJoin(sg)}.`; }
        if (resp) { const sg = resp.filter(x => x.cr.p <= alpha); if (sg.length) comment += ` The proportion of responders differed significantly at ${listJoin(sg.map(x => `${tps[x.t]} (P value ${pTxt(x.cr.p)})`))}.`; }
        // the change from the first timepoint and the area under the curve
        if (extraRes.length) {
          const lab = lowerFirst(plain(v.label)), nsT = [];
          let aucNs = false;
          extraRes.forEach(x => {
            const what = x.kind === 'auc' ? `The area under the curve of ${lab}` : `The ${po.change === 'pct' ? 'percentage change' : 'change'} in ${lab} from ${lowerFirst(tps[r0])} to ${lowerFirst(tps[x.t])}`;
            if (x.r.p <= alpha) { const pd = pairDescription(x.r, gl, alpha); comment += ` ${what} was ${fillP(pd.key, pd.ps)}.`; }
            else if (x.kind === 'auc') aucNs = true; else nsT.push(lowerFirst(tps[x.t]));
          });
          const parts = [nsT.length ? `the ${po.change === 'pct' ? 'percentage change' : 'change'} in ${lab} from ${lowerFirst(tps[r0])} to ${tpGroup(nsT)}` : '', aucNs ? `the area under the curve of ${lab}` : ''].filter(Boolean);
          if (parts.length) comment += ` ${cap(listJoin(parts))} did not differ significantly ${amongTxt(k)}.`;
        }
        if (within) comment += ' ' + withinComment(plain(v.label), tps, within, results, gl, alpha, param);
        // optional effect sizes for the significant timepoints of a two-group comparison
        if (wantEff && k === 2) {
          const sig = results.map((r, t) => ({ q: r.pairs[0], t, p: r.p })).filter(x => x.p <= alpha && x.q && isFinite(x.q.diff));
          if (sig.length) comment += ` The ${param ? 'mean' : 'median'} difference${sig.length > 1 ? 's' : ''} (${gl[0]} − ${gl[1]}) ${sig.length > 1 ? 'were' : 'was'} ${listJoin(sig.map(x => `${fmt(x.q.diff, d)}${U(v)} (95% CI ${fmt(x.q.lo, d)} to ${fmt(x.q.hi, d)}${U(v)}) at ${tps[x.t]}`))}.`;
        }
        if (mixed) comment += mixed.interaction.p <= alpha
          ? ` There was a significant group × time interaction (P value ${pTxt(mixed.interaction.p)}), indicating that the change in ${lowerFirst(plain(v.label))} over time differed between the groups.`
          : ` The group × time interaction was insignificant (P value ${pTxt(mixed.interaction.p)}), indicating a similar pattern of change over time in the groups.`;
        // descriptive style: each group's values at the first and last timepoint
        if (descriptive && tps.length > 1) {
          const at = (t, i) => { const dd = results[t].desc[i]; return dd && dd.n ? (param ? msd(dd.mean, dd.sd, d) : medIqr(dd, d)) + U(v) : '—'; }, last = tps.length - 1;
          comment = `${cap(plain(v.label))} was compared ${amongTxt(k)} at ${listJoin(tps.map(t => lowerFirst(t)))} using the ${testNames(results) || 'tests described in the methods'}. ` + comment
            + ' ' + gl.map((g, i) => `In ${g}, the ${param ? meanSdName(true) : 'median (IQR)'} was ${at(0, i)} at ${lowerFirst(tps[0])} and ${at(last, i)} at ${lowerFirst(tps[last])}.`).join(' ');
        }
        const sigAny = anySig || (within && within.some(w => w.p <= alpha)) || (mixed && mixed.interaction.p <= alpha);
        const marks = opts.sigMarks ? { sigCat: results.map(r => r.p), alpha } : {};
        sections.push({
          kind: 'repeated', vid: v.id, plan: po.plan, title: `${v.label} of the studied groups`, head, rows: trows,
          footnote: footnote({ sig: sigAny, param, nonparam: !param, effect: opts.effect, posthoc: showPost, stats: results.map(r => r.stat),
            missing: v.cols.map((c, t) => [tps[t], missingIn(c.col, true)]).filter(x => x[1]).map(([t, m]) => `${t} (n=${m})`) }, [tm.note, ...extraNote, withinNote, v.note].filter(Boolean).join(', ')),
          comment: wording(comment), brief: opts.paperStyle ? wording(briefRepeated(plain(v.label), tps, results, within, gl, alpha, param, d)) : '', briefSig: !!sigAny,
          figures: v.chart === 'none' ? [] : [(() => {
            // per-variable chart type overrides the global chart style
            const ct = v.chart && v.chart !== 'auto' ? v.chart : opts.chartStyle;
            const meanChart = ct === 'bar' || ct === 'line' || (ct === 'auto' && param);
            // waterfall: each patient's change from the first to the last timepoint (% when every first value is above zero)
            if (ct === 'waterfall') {
              const pairsV = byGroup.flatMap((rs, g) => rs.map(r => ({ a: toNum(r[v.cols[0].col]), b: toNum(r[v.cols[v.cols.length - 1].col]), g, id: cfg.idCols && cfg.idCols[0] ? r[cfg.idCols[0]] : undefined })).filter(q => isFinite(q.a) && isFinite(q.b)));
              const pct = pairsV.every(q => q.a > 0);
              return { sig: sigAny, vid: v.id, caption: v.caption || `${pct ? 'Percentage change' : 'Change'} in ${lowerFirst(plain(v.label))} from ${lowerFirst(tps[0])} to ${lowerFirst(tps[tps.length - 1])} in each patient (waterfall plot)`,
                spec: { type: 'waterfall', percent: pct, groups: k > 1 ? gl : [], yLabel: `${pct ? '% change' : 'Change'} in ${plain(v.label)}`, bars: pairsV.map(q => ({ v: pct ? 100 * (q.b - q.a) / q.a : q.b - q.a, g: q.g, id: q.id })) } };
            }
            // spaghetti: each patient's course (thin lines), the group means in bold, unusual patients (beyond 1.5 × IQR at any time) marked with their ID
            if (ct === 'spaghetti') {
              const tr = byGroup.map(rs => rs.map(r => ({ y: v.cols.map(c => toNum(r[c.col])), id: cfg.idCols && cfg.idCols[0] ? r[cfg.idCols[0]] : '' })));
              const fences = v.cols.map((_, t) => { const a = tr.flat().map(q => q.y[t]).filter(isFinite).sort((x, y) => x - y), q1 = S.quantile(a, 0.25), q3 = S.quantile(a, 0.75); return [q1 - 1.5 * (q3 - q1), q3 + 1.5 * (q3 - q1)]; });
              const odd = q => q.y.some((y, t) => isFinite(y) && (y < fences[t][0] || y > fences[t][1])), xs = v.cols.map((_, t) => t);
              const series = [...tr.flatMap((list, g) => list.filter(q => q.y.filter(isFinite).length >= 2).map(q => ({ x: xs, y: q.y.map(y => isFinite(y) ? y : NaN), pi: g, width: odd(q) ? 3.5 : 1.6, alpha: odd(q) ? 0.95 : 0.28, label: odd(q) && q.id !== '' ? q.id : '' }))),
                ...tr.map((list, g) => ({ name: withN(gl, gN)[g], x: xs, y: v.cols.map((_, t) => S.mean(list.map(q => q.y[t]).filter(isFinite))), pi: g, width: 7 }))];
              return { sig: sigAny, vid: v.id, caption: v.caption || `${v.label}: each patient's course and the group means (spaghetti plot)`, spec: { type: 'xy', xcats: tps, xLabel: 'Time', yLabel: v.ylabel || v.label, legend: k > 1 ? undefined : false, series } };
            }
            if (ct === 'violin' || ct === 'rain' || ct === 'meanci') return { sig: sigAny, vid: v.id,
              caption: v.caption || `${v.label} of the studied groups${ct === 'meanci' ? ' (mean with 95% CI)' : ct === 'rain' ? ' (raincloud plot)' : ''}`,
              spec: ct !== 'meanci'
                ? { type: 'violin', ...(ct === 'rain' ? { rain: true } : {}), categories: tps, yLabel: v.ylabel || v.label, points: opts.points, ...marks, series: withN(gl, gN).map((g, i) => ({ name: g, data: per.map(gv => gv[i]) })) }
                : { type: 'line', errKind: 'ci', categories: tps, yLabel: v.ylabel || v.label, xLabel: 'Time', ...marks, series: withN(gl, gN).map((g, i) => ({ name: g, values: results.map(r => r.desc[i].mean), err: results.map(r => ciHalf(r.desc[i])) })) } };
            return {
            sig: sigAny, vid: v.id,
            caption: v.caption || `${v.label} of the studied groups${meanChart && param ? errNote : ''}`,
            spec: meanChart
              ? { type: ct === 'line' ? 'line' : 'bar', categories: tps, yLabel: v.ylabel || v.label, xLabel: 'Time', ...marks, ...(ct === 'line' ? {} : valueLabels),
                  ...(opts.rmIndividual && ct === 'line' ? { individual: byGroup.map(rs => rs.map(r => v.cols.map(c => toNum(r[c.col]))).filter(a => a.every(isFinite))) } : {}),
                  series: withN(gl, gN).map((g, i) => ({ name: g, values: results.map(r => param ? r.desc[i].mean : r.desc[i].median),
                    err: results.map(r => param ? errOf(r.desc[i]) : null), lo: param ? null : results.map(r => r.desc[i].q1), hi: param ? null : results.map(r => r.desc[i].q3) })) }
              : { type: 'box', categories: tps, yLabel: v.ylabel || v.label, points: opts.points || ct === 'dot', ...marks, series: withN(gl, gN).map((g, i) => ({ name: g, data: per.map(gv => gv[i]) })) }
            };
          })()],
          meta: { param, results, within, tps }
        });
      } else {
        // a table of single-measurement variables (baseline or other outcomes)
        const d0 = d;
        const res = b.vars.map(v => {
          if (v.type === 'numeric') {
            const gv = byGroup.map(rs => rs.map(r => toNum(r[v.cols[0].col])).filter(isFinite));
            return { v, num: analyzeNumeric(gv, v.dist, used, opts, v.test), gv };
          }
          let gv = byGroup.map(rs => rs.map(r => toCat(r[v.cols[0].col])).filter(x => x !== null));
          const present = [...new Set(gv.flat())];
          let levels = catLevels(v, present), merged = null;
          // categories rarer than the % asked are put together as "Other" (two or more of them, three categories or more)
          if (+opts.rareOther > 0 && levels.length >= 3 && !v.ordinal) { const N0 = gv.flat().length, rare = levels.filter(l => N0 && 100 * gv.flat().filter(x => x === l).length / N0 < +opts.rareOther && !/^other$/i.test(String(l)));
            if (rare.length >= 2) { const oth = levels.find(l => /^other$/i.test(String(l))) || 'Other'; gv = gv.map(x => x.map(y => rare.includes(y) ? oth : y)); levels = [...levels.filter(l => !rare.includes(l) && l !== oth), oth]; merged = rare; } }
          return { v, cat: analyzeCategorical(gv, levels, used, opts, v.ordinal ? v.ordTest || 'rank' : null, v.test), levels, gv, merged };
        });
        // CONSORT: a baseline table of a randomised trial is described without P values
        const noP = !!opts.baselineNoP && (res.every(r => r.v.role === 'baseline') || /baseline|demograph/i.test(b.table));
        if (noP) used.add('noPBaseline');
        const anySig = !noP && res.some(r => (r.num || r.cat).p <= alpha);
        // table rows: sorted by P value or effect size, and optionally without the non-significant variables
        const esOf = r => { const m = /= (-?[\d.]+)/.exec(effectMagnitude(r, k, opts) || ''); return m ? Math.abs(+m[1]) : -1; };
        let resRows = res.slice();
        if (!noP && opts.tableSort === 'p') resRows.sort((x, y) => ((x.num || x.cat).p ?? 1) - ((y.num || y.cat).p ?? 1));
        if (opts.tableSort === 'effect') resRows.sort((x, y) => esOf(y) - esOf(x));
        let hidden = !noP && opts.hideNs ? resRows.filter(r => !((r.num || r.cat).p <= alpha)) : [];
        if (hidden.length && hidden.length < resRows.length) resRows = resRows.filter(r => !hidden.includes(r)); else hidden = [];
        // post hoc results as letters (a, b, c) after the group values instead of a column of pairwise P values
        const letters = !noP && opts.postLetters && k > 2;
        const showPost = !noP && !letters && numbered && res.some(r => r.num ? r.num.p <= alpha : !!r.cat.pairs);
        const cldOf = r => { const x = r.num || r.cat; if (!letters || !(x.p <= alpha) || !x.pairs) return null; return compactLetters(k, x.pairs.filter(q => q.p <= alpha)); };
        // the order of the group columns in the tables (by label, comma-separated), else as elsewhere
        const ord = (() => { const want = String(opts.tableGroupOrder || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean), o = [];
          want.forEach(w => { const i = gl.findIndex((g, gi) => !o.includes(gi) && (g.toLowerCase() === w || String(groups[gi]).toLowerCase() === w || headName(g, gi).toLowerCase() === w)); if (i >= 0) o.push(i); });
          gl.forEach((_, i) => { if (!o.includes(i)) o.push(i); }); return opts.tableGroupOrder === 'reverse' ? gl.map((_, i) => k - 1 - i) : o; })();
        const O = a => ord.map(i => a[i]);
        const hasNum = res.some(r => r.num), hasCat = res.some(r => r.cat);
        const hasRR = opts.effect && res.some(r => r.cat && r.cat.binary);
        const twoCol = res.some(r => r.num || (r.cat && !isCompact(r)));
        // the effect column: mean / median differences and RR / OR, or only one of them
        const effNum = opts.effectShow !== 'cat', effCat = opts.effectShow !== 'num';
        const effOn = !noP && opts.effect && ((hasNum && effNum) || (hasRR && effCat));
        const effHead = hasNum && effNum && hasRR && effCat ? `MD/${EF} (95% CI)` : hasRR && effCat ? `${EF} (95% CI)` : 'MD (95% CI)';
        const totalCol = !!opts.totalCol, tm = testMarker(res.map(r => (r.num || r.cat).test));
        const nCol = !!opts.nCol, missCol = !!opts.missCol;
        const head = [{ t: '', span: twoCol ? 2 : 1 }, ...(nCol ? ['n'] : []), ...(missCol ? ['Missing'] : []), ...O(groupHeads), ...(totalCol ? [opts.nHead === false ? 'Total' : `Total (n=${rows.length})`] : []), ...(noP ? [] : ['P value'])];
        // the n analysed and missing values of each variable, spanning its rows
        const pre = (r, span) => [...(nCol ? [{ t: [String(r.num ? S.sum(r.num.desc.map(x => x.n)) : S.sum(r.cat.ns))], rs: span }] : []),
          ...(missCol ? [{ t: [String(missingIn(r.v.cols[0].col, !!r.num))], rs: span }] : [])];
        const supOf = (L, j) => L && L[j] ? toSup(L[j]) : '';
        // ordered groups (e.g. doses): a P value for trend — Jonckheere-Terpstra (numeric), Cochran-Armitage (yes/no) or linear-by-linear (more categories)
        const trendOn = !noP && !!opts.groupTrend && k > 2;
        const trendP = r => { if (r.num) return S.jonckheere(r.gv).p; const t = r.cat.table; if (t.length === 2) return S.cochranArmitage(t[0], r.cat.ns).p;
          const o = ordinalTest(r.gv, r.levels, 'trend', new Set(), opts); return o ? o.p : NaN; };
        if (trendOn) { head.push('P for trend'); used.add('groupTrend'); res.forEach(r => { r.trend = trendP(r); }); }
        if (opts.showStat && !noP) head.push('Test');
        // the Total column: every analysed patient, whatever the group
        const totDesc = r => S.describe(r.gv.flat());
        const totCat = (r, li) => { const cnt = S.sum(r.cat.table[li]), n = S.sum(r.cat.ns); return npc(cnt, n ? 100 * cnt / n : 0, n); };
        const tot = (on, f) => totalCol ? [{ t: [on ? f() : ''] }] : [];
        if (showPost) head.push('Post hoc');
        if (effOn) head.push(effHead);
        if (!noP && cluCol) head.push(`P (adjusted for clustering by ${cluCol})`); if (!noP && strCol) head.push(`P (stratified by ${strCol})`); if (!noP && powOn) head.push('Power (n per group for 80%)');
        if (opts.esCol && !noP) head.push('Effect size'); if (opts.refCol) head.push('Reference range'); if (opts.noteCol) head.push('Notes');
        // pairwise columns (3+ groups): the P value of each pair of groups, as columns
        const pairOn = !noP && !!opts.pairCols && k > 2, prs = pairOn ? pairs(k).map(([i, j]) => [ord.indexOf(i) < ord.indexOf(j) ? i : j, ord.indexOf(i) < ord.indexOf(j) ? j : i]) : [];
        if (pairOn) { prs.forEach(([i, j]) => head.push(`${headName(gl[i], i)} vs ${headName(gl[j], j)}`)); used.add('pairCols'); }
        const pairP = r => { if (r.num) return r.num.pairs || []; if (!r.pairColsCache) r.pairColsCache = r.cat.pairs || S.chiSquarePairwise(r.cat.table, opts.fisher, opts.chiAdjust || 'bonferroni'); return r.pairColsCache; };
        // the risk difference and the number needed to treat (two groups, yes/no rows)
        const nntOn = !noP && !!opts.nntCol && k === 2 && hasCat && res.some(r => r.cat && r.cat.binary);
        if (nntOn) { head.push('RD, % (95% CI)', 'NNT (95% CI)'); used.add('nntCol'); }
        const nntCells = (r, span) => { if (!(r.cat && r.cat.binary)) return [{ t: ['—'], rs: span }, { t: ['—'], rs: span }]; const c = r.cat, i0 = ord[0], i1 = ord[1];
          if (!c.ns[i0] || !c.ns[i1]) return [{ t: ['—'], rs: span }, { t: ['—'], rs: span }]; const nc = S.newcombeDiff(c.table[0][i0], c.ns[i0], c.table[0][i1], c.ns[i1], CONF_OF(opts)), inv = x => Math.abs(x) < 1e-9 ? '∞' : fmt(1 / Math.abs(x), 1);
          const harm = (r.v.better === 'lower' || /complication|death|mortality|died|adverse|infection|readmi|failure|recurren|bleed|leak|dehiscence|nausea|vomit|ponv|toxicit/i.test(r.v.label)) && nc.d > 0, nnt = (harm ? 'NNH ' : '') + (Math.abs(nc.d) < 1e-9 ? '∞' : fmt(1 / Math.abs(nc.d), 1)), ci = nc.lo > 0 || nc.hi < 0 ? `${inv(nc.lo > 0 ? nc.hi : nc.lo)} to ${inv(nc.lo > 0 ? nc.lo : nc.hi)}` : `${inv(nc.d >= 0 ? nc.hi : nc.lo)} to ∞ to −${inv(nc.d >= 0 ? nc.lo : nc.hi)}`;
          return [{ t: [`${fmt(100 * nc.d, 1)} (${fmt(100 * nc.lo, 1)} to ${fmt(100 * nc.hi, 1)})`], rs: span }, { t: [`${nnt} (${ci})`], rs: span }]; };
        // standardised mean differences (two groups): numbers by the pooled SD, yes/no and categories by the proportions (the largest of the categories)
        const smdOn = !!opts.smdCol && k === 2, smdOf = r => { if (r.num) { const [a, c] = r.num.desc; if (!a.n || !c.n) return NaN; const sp = Math.sqrt((a.sd ** 2 + c.sd ** 2) / 2); return sp > 0 ? Math.abs(a.mean - c.mean) / sp : NaN; }
          const t = r.cat, d1 = li => { const p1 = t.ns[0] ? t.table[li][0] / t.ns[0] : NaN, p2 = t.ns[1] ? t.table[li][1] / t.ns[1] : NaN, sd = Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / 2); return sd > 0 ? Math.abs(p1 - p2) / sd : 0; };
          return t.table.length ? Math.max(...(isCompact(r) ? [0] : t.table.map((_, li) => li)).map(d1)) : NaN; };
        if (smdOn) { head.push('SMD'); used.add('smdCol'); }
        // crude and adjusted side by side (two groups): linear regression for numbers, logistic for yes/no, with the covariates chosen for the table
        const adjCovs = opts.adjCol && k === 2 ? (opts.adjVars || []).map(id => cfg.variables.find(v => v.id === id)).filter(v => v && v.kind !== 'repeated') : [];
        const adjOn = adjCovs.length > 0;
        if (adjOn) { head.push(`Adjusted MD / OR (95% CI)`, 'P (adjusted)'); used.add('adjCol'); }
        const adjFit = r => { if (!adjOn || !(r.num || isCompact(r))) return null; const col = r.v.cols[0].col, X = [], y = [], lv = {}; adjCovs.forEach(cv => { if (cv.type === 'categorical') lv[cv.id] = levelsOf(cfg, byGroup.flat(), cv.cols[0].col); });
          byGroup.slice(0, 2).forEach((rs, gi) => rs.forEach(row => { const yy = r.num ? toNum(row[col]) : (toCat(row[col]) === null ? NaN : toCat(row[col]) === r.levels[0] ? 1 : 0); if (!isFinite(yy)) return; const xr = [gi === 0 ? 1 : 0]; let ok = true;
            adjCovs.forEach(cv => { if (cv.id === r.v.id) return; if (cv.type !== 'categorical') { const x = toNum(row[cv.cols[0].col]); if (!isFinite(x)) ok = false; xr.push(x); } else { const x = toCat(row[cv.cols[0].col]); if (x === null) ok = false; lv[cv.id].slice(1).forEach(l => xr.push(x === l ? 1 : 0)); } }); if (ok) { X.push(xr); y.push(yy); } }));
          if (y.length < adjCovs.length + 8) return null; try { const f = r.num ? S.linearRegression(X, y) : S.logisticRegression(X, y), t = f && f.terms[1]; return t ? (r.num ? { txt: `${fmt(t.B, d)} (${fmt(t.lo, d)} to ${fmt(t.hi, d)})`, p: t.p } : { txt: `OR ${fmt(t.or, 2)} (${fmt(t.lo, 2)}-${fmt(t.hi, 2)})`, p: t.p }) : null; } catch (e) { return null; } };
        const zeroHidden = [];
        const ncolsOf = () => head.reduce((t, c) => t + ((typeof c === 'string' ? 1 : c.span) || 1), 0), rowStart = new Map();
        const refTxt = v => { if (v.refBy && v.refBy.length) return v.refBy.map(x => `${x.sex ? x.sex.charAt(0).toUpperCase() : 'All'}${x.ageMin !== '' && x.ageMin !== undefined || x.ageMax !== '' && x.ageMax !== undefined ? ` ${x.ageMin !== '' && x.ageMin !== undefined ? x.ageMin : ''}–${x.ageMax !== '' && x.ageMax !== undefined ? x.ageMax : ''}y` : ''}: ${x.lo !== '' && x.lo !== undefined ? fmt(+x.lo, d0) : ''}–${x.hi !== '' && x.hi !== undefined ? fmt(+x.hi, d0) : ''}`).join('; '); const lo = toNum(v.refLo), hi = toNum(v.refHi); return isFinite(lo) && isFinite(hi) ? `${fmt(lo, d0)}–${fmt(hi, d0)}` : isFinite(lo) ? `≥ ${fmt(lo, d0)}` : isFinite(hi) ? `≤ ${fmt(hi, d0)}` : '—'; };
        const extraCells = (r, span) => [...(opts.esCol && !noP ? [{ t: [effectMagnitude(r, k, opts) || '—'], rs: span, small: true }] : []), ...(opts.refCol ? [{ t: [r.num ? refTxt(r.v) : '—'], rs: span }] : []), ...(opts.noteCol ? [{ t: [r.v.rowNote || ''], rs: span, small: true }] : [])];
        res.forEach(r => { r.extra = cluCol || strCol || powOn ? extraTests(r) : {}; }); if (!noP) ASSUME.push(...res.filter(r => r.num));
        const trows = [];
        const tail = (r, span) => {
          if (noP) return [...extraCells(r, span), ...(smdOn ? [(() => { const v0 = smdOf(r); return { t: [isFinite(v0) ? fmt(v0, 2) + (v0 > 0.1 ? '†' : '') : '—'], rs: span }; })()] : [])];
          const x = r.num || r.cat, cells = [{ t: [fmtP(x.p, alpha) + (isFinite(x.p) ? tm.mark(x.test) : '')], rs: span }];
          if (trendOn) cells.push({ t: [fmtP(r.trend, alpha)], rs: span });
          if (opts.showStat) cells.push({ t: [(r.num || r.cat).stat], rs: span, small: true });
          if (showPost) cells.push({ t: r.num && r.num.p <= alpha ? postHocLines(r.num) : r.cat && r.cat.pairs ? postHocLines(r.cat) : ['---'], rs: span, small: true });
          if (effOn) cells.push({ t: !isFinite(x.p) ? ['—'] : r.num ? (effNum ? effectLines(r.num) : ['---']) : (r.cat.binary && effCat ? rrLines(r.cat) : ['---']), rs: span });
          const ex = r.extra || {};
          if (cluCol) cells.push({ t: [isFinite(ex.clu) ? fmtP(ex.clu, alpha) : '—'], rs: span });
          if (strCol) cells.push({ t: [isFinite(ex.str) ? fmtP(ex.str, alpha) : '—'], rs: span });
          if (powOn) cells.push({ t: [isFinite(ex.pow) ? `${fmt(100 * ex.pow, 0)}% (${isFinite(ex.need) ? ex.need : '—'})` : '—'], rs: span, small: true });
          const smdCells = smdOn ? [(() => { const v0 = smdOf(r); return { t: [isFinite(v0) ? fmt(v0, 2) + (v0 > 0.1 ? '†' : '') : '—'], rs: span }; })()] : [], adjCells = adjOn ? (() => { const a = adjFit(r); return [{ t: [a ? a.txt : '—'], rs: span, small: true }, { t: [a ? fmtP(a.p, alpha) : '—'], rs: span }]; })() : [];
          return [...cells, ...extraCells(r, span), ...(pairOn ? prs.map(([i, j]) => { const q = pairP(r).find(x => (x.i === i && x.j === j) || (x.i === j && x.j === i)); return { t: [q && isFinite(q.p) ? fmtP(q.p, alpha) : '—'], rs: span }; }) : []), ...(nntOn ? nntCells(r, span) : []), ...smdCells, ...adjCells];
        };
        const STAT_MIX = res.some(x => x.num && x.num.param) && res.some(x => x.num && !x.num.param);
        for (const r of resRows) {
          // a sub-heading row above the variable (e.g. "Vital signs", "Laboratory")
          if (r.v.subhead && String(r.v.subhead).trim()) trows.push([{ t: [String(r.v.subhead).trim()], b: true, left: true, sub: false, subhead: true, span: ncolsOf() }]);
          rowStart.set(r, trows.length);
          if (r.num) {
            const n = r.num, P = n.param, d = r.v.dec !== undefined && r.v.dec !== null && r.v.dec !== '' ? +r.v.dec : d0; // decimals: the variable's own, else the report's
            const cen = n.desc.map(dd => P ? dd.mean : dd.median), maxJ = (opts.boldMax || (opts.boldSigMax && n.p <= alpha)) && cen.some(isFinite) ? cen.indexOf(Math.max(...cen.filter(isFinite))) : -1;
            const L = cldOf(r), gcell = (dd, j, txt) => ({ t: [txt + supOf(L, j)], ...(j === maxJ ? { b: true } : {}) });
            if (opts.secondRow === 'none' || r.v.noSecond) {
              // one row: "Mean ± SD" or "Median (IQR)" in a single cell
              // journal paper: no statistic column — the name across both label columns; the footnote says mean ± SD or median (IQR), † marking the medians when both are used
              trows.push([...(opts.statFoot ? [{ t: [r.v.label + (!P && STAT_MIX ? ' †' : '')], b: true, span: 2 }] : [{ t: [r.v.label], b: true }, { t: [P ? meanSdName() : (FMT.iqr === 'bracket' ? 'Median [IQR]' : 'Median (IQR)')] }]), ...pre(r, 1),
                ...O(n.desc.map((dd, j) => gcell(dd, j, P ? msd(dd.mean, dd.sd, d) : medIqr(dd, d)))), ...tot(true, () => { const dd = totDesc(r); return P ? msd(dd.mean, dd.sd, d) : medIqr(dd, d); }), ...tail(r, 1)]);
            } else if (opts.secondRow === 'all') {
              // every descriptive: mean ± SD, 95% CI of the mean, median (IQR) and range, the test's own summary first
              const ci = dd => { const h = dd.n > 1 ? jStat.studentt.inv(S.QU(), dd.n - 1) * dd.sd / Math.sqrt(dd.n) : NaN; return isFinite(h) ? `${fmt(dd.mean - h, d)} to ${fmt(dd.mean + h, d)}` : '—'; };
              const L4 = [[meanSdName(), dd => msd(dd.mean, dd.sd, d)], ['95% CI of the mean', ci], [FMT.iqr === 'bracket' ? 'Median [IQR]' : 'Median (IQR)', dd => medIqr(dd, d)], ['Range (min – max)', dd => `${fmt(dd.min, d)} - ${fmt(dd.max, d)}`]];
              const order = P ? L4 : [L4[2], L4[0], L4[1], L4[3]];
              order.forEach(([nm, f], q) => trows.push(q === 0 ? [{ t: [r.v.label], b: true, rs: 4 }, { t: [nm] }, ...pre(r, 4), ...O(n.desc.map((dd, j) => gcell(dd, j, f(dd)))), ...tot(true, () => f(totDesc(r))), ...tail(r, 4)]
                : [{ t: [nm] }, ...O(n.desc.map(dd => ({ t: [f(dd)] }))), ...tot(true, () => f(totDesc(r)))]));
            } else if (opts.secondRow === 'both') {
              // both summaries: the one the test used first, the other below it
              const ms = dd => msd(dd.mean, dd.sd, d), mi = dd => medIqr(dd, d), mName = meanSdName(), iName = FMT.iqr === 'bracket' ? 'Median [IQR]' : 'Median (IQR)';
              const [f1, f2, n1, n2] = P ? [ms, mi, mName, iName] : [mi, ms, iName, mName];
              trows.push([{ t: [r.v.label], b: true, rs: 2 }, { t: [n1] }, ...pre(r, 2), ...O(n.desc.map((dd, j) => gcell(dd, j, f1(dd)))), ...tot(true, () => f1(totDesc(r))), ...tail(r, 2)],
                [{ t: [n2] }, ...O(n.desc.map(dd => ({ t: [f2(dd)] }))), ...tot(true, () => f2(totDesc(r)))]);
            } else {
              const first = [{ t: [r.v.label], b: true, rs: 2 }, { t: [P ? meanSdName() : 'Median'] }, ...pre(r, 2),
                ...O(n.desc.map((dd, j) => gcell(dd, j, P ? msd(dd.mean, dd.sd, d) : fmt(dd.median, d)))), ...tot(true, () => { const dd = totDesc(r); return P ? msd(dd.mean, dd.sd, d) : fmt(dd.median, d); }), ...tail(r, 2)];
              const ci = dd => { const h = jStat.studentt.inv(S.QU(), dd.n - 1) * dd.sd / Math.sqrt(dd.n); return `${fmt(dd.mean - h, d)} to ${fmt(dd.mean + h, d)}`; };
              const second = [{ t: [P ? (opts.secondRow === 'ci' ? '95% CI' : 'Range') : 'IQR'] },
                ...O(n.desc.map(dd => ({ t: [P ? (opts.secondRow === 'ci' ? ci(dd) : `${fmt(dd.min, d)} - ${fmt(dd.max, d)}`) : iqrTxt(dd.q1, dd.q3, d)] }))),
                ...tot(true, () => { const dd = totDesc(r); return P ? (opts.secondRow === 'ci' ? ci(dd) : `${fmt(dd.min, d)} - ${fmt(dd.max, d)}`) : iqrTxt(dd.q1, dd.q3, d); })];
              trows.push(first, second);
            }
          } else if (isCompact(r)) {
            const c = r.cat, Lt = cldOf(r);
            if (opts.hideZero && S.sum(c.table[0]) === 0) { zeroHidden.push(plain(r.v.label)); continue; }
            const ri = resRows.indexOf(r), cpt = x => x && isCompact(x) && !x.v.group, prevC = ri > 0 && cpt(resRows[ri - 1]) && !(opts.hideZero && S.sum(resRows[ri - 1].cat.table[0]) === 0), nextC = ri < resRows.length - 1 && cpt(resRows[ri + 1]), inBlock = opts.ynBlock && !r.v.group && (prevC || nextC);
            if (inBlock && !prevC) trows.push([{ t: [String(opts.ynTitle || '').trim() || (() => { const gr = [...new Set(resRows.slice(ri).filter((x, q, a) => a.slice(0, q + 1).every(cpt)).map(x => x.v.group).filter(Boolean))]; return gr.length === 1 ? `${gr[0]}, n (%)` : 'Yes / no items, n (%)'; })()], b: true, left: true, subhead: true, span: ncolsOf() }]);
            const mj = opts.boldSigMax && c.p <= alpha ? c.pct[0].indexOf(Math.max(...c.pct[0])) : -1;
            trows.push([inBlock ? { t: ['\u2003' + r.v.label], ind: true, span: twoCol ? 2 : 1 } : { t: [r.v.label], b: true, span: twoCol ? 2 : 1 }, ...pre(r, 1), ...O(c.table[0].map((cnt, j) => ({ t: [npc(cnt, c.pct[0][j], c.ns[j]) + supOf(Lt, j)], ...(j === mj ? { b: true } : {}) }))), ...tot(true, () => totCat(r, 0)), ...tail(r, 1)]);
          } else {
            const c = r.cat, Lt = cldOf(r), indent = opts.catLayout === 'indent', totRow = !!opts.catTotal;
            const L = r.levels.length + (totRow ? 1 : 0) + (indent ? 1 : 0);
            // journal style: the variable on its own row, its categories indented below it
            if (indent) trows.push([{ t: [r.v.label], b: true, span: twoCol ? 2 : 1, left: true }, ...pre(r, L), ...O(c.ns.map(() => ({ t: [''] }))), ...tot(true, () => ''), ...tail(r, L)]);
            r.levels.forEach((lv, li) => {
              const row = [];
              if (indent) row.push({ t: ['\u2003' + lv], span: twoCol ? 2 : 1, ind: true });
              else { if (li === 0) row.push({ t: [r.v.label], b: true, rs: L }); row.push({ t: [lv] }); if (li === 0) row.push(...pre(r, L)); }
              row.push(...O(c.table[li].map((cnt, j) => ({ t: [npc(cnt, c.pct[li][j], c.ns[j]) + (li === 0 ? supOf(Lt, j) : '')] }))), ...tot(true, () => totCat(r, li)));
              if (li === 0 && !indent) row.push(...tail(r, L));
              trows.push(row);
            });
            // a Total row: every patient with a value of the variable (100%)
            if (totRow) trows.push([indent ? { t: ['\u2003Total'], span: twoCol ? 2 : 1, ind: true } : { t: ['Total'] }, ...O(c.ns.map(n => ({ t: [npc(n, 100, n)] }))), ...tot(true, () => { const n = S.sum(c.ns); return npc(n, 100, n); })]);
          }
        }
        // highlight rules of the table: significant rows in bold, rows with much missing in grey, large effects marked
        let hlMissUsed = false, hlEffUsed = false;
        if (opts.hlSig || opts.hlMiss || opts.hlEff) { const starts = [...rowStart.entries()].sort((a, c) => a[1] - c[1]);
          starts.forEach(([r, st], q) => { const en = q + 1 < starts.length ? starts[q + 1][1] - (starts[q + 1][0].v.subhead ? 1 : 0) : trows.length, R = trows.slice(st, en), x = r.num || r.cat;
            if (opts.hlSig && !noP && x.p <= alpha) R.forEach(row => row.forEach(c => { c.b = true; }));
            if (opts.hlMiss) { const nAll = byGroup.reduce((t, g) => t + g.length, 0), m = missingIn(r.v.cols[0].col, !!r.num); if (nAll && m / nAll > 0.2) { hlMissUsed = true; R.forEach(row => row.forEach(c => { c.grey = true; })); } }
            if (opts.hlEff && !noP) { const m = /= (-?[\d.]+)/.exec(effectMagnitude(r, k, opts) || ''), es = m ? Math.abs(+m[1]) : NaN, big = r.num ? es >= 0.8 : (r.cat.rr || []).some(q => q.rr !== null && EF !== 'RD' && (q.rr >= 2 || q.rr <= 0.5)) || es >= 0.5;
              if (big && R[0] && R[0][0]) { R[0][0].hl = true; hlEffUsed = true; } } }); }
        // comment
        // detailed style: "Age (Group A: 45.2 ± 8.1, Group B: 44.9 ± 7.6)" with P values on every sentence
        const values = r => {
          if (r.num) return r.num.desc.map((dd, i) => `${gl[i]}: ${r.num.param ? msd(dd.mean, dd.sd, d) : medIqr(dd, d)}${U(r.v)}`).join(', ');
          if (isCompact(r)) return r.cat.pct[0].map((p, i) => `${gl[i]}: ${fmt(p, 1)}%`).join(', ');
          return '';
        };
        const withValues = (r, lab) => detailed && values(r) ? `${lab} (${values(r)})` : lab;
        // optional effect size inside the P value brackets of a significant two-group comparison
        const effTxt = r => {
          if (!wantEff || k !== 2) return '';
          if (r.num) { const q = r.num.pairs[0], u = U(r.v); return q && isFinite(q.diff) ? `; MD = ${fmt(q.diff, d)}${u}, 95% CI ${fmt(q.lo, d)} to ${fmt(q.hi, d)}${u}` : ''; }
          const q = r.cat.rr && r.cat.rr[0];
          return q && q.rr !== null && q.rr !== undefined ? `; ${EF} = ${fmt(q.rr, EF === 'RD' ? 1 : 2)}${EF === 'RD' ? ' percentage points' : ''}, 95% CI ${fmt(q.lo, EF === 'RD' ? 1 : 2)}${rsep}${fmt(q.hi, EF === 'RD' ? 1 : 2)}` : '';
        };
        const effTxtAny = r => { if (k !== 2) return '';
          if (r.num) { const q = r.num.pairs[0], u = U(r.v); return q && isFinite(q.diff) ? `MD = ${fmt(q.diff, d)}${u}, 95% CI ${fmt(q.lo, d)} to ${fmt(q.hi, d)}${u}` : ''; }
          const q = r.cat.rr && r.cat.rr[0]; return q && q.rr !== null && q.rr !== undefined ? `${EF} = ${fmt(q.rr, 2)}, 95% CI ${fmt(q.lo, 2)} to ${fmt(q.hi, 2)}` : ''; };
        // variables that could not be tested: a group without data, or one answer for every patient
        const untested = noP ? [] : res.filter(r => !isFinite((r.num || r.cat).p));
        const nsRes = res.filter(r => !((r.num || r.cat).p <= alpha) && !untested.includes(r));
        const sent = [];
        if (noP) { const vals = r => r.num ? r.num.desc.map((dd, i) => `${gl[i]}: ${r.num.param ? msd(dd.mean, dd.sd, d) : medIqr(dd, d)}${U(r.v)}`).join(', ')
            : isCompact(r) ? r.cat.pct[0].map((p, i) => `${gl[i]}: ${fmt(p, 1)}%`).join(', ') : r.levels.map((lv, li) => `${lv} ${r.cat.pct[li].map(p => fmt(p, 1) + '%').join(' vs ')}`).join('; ');
          sent.push(`The ${lowerFirst(plain(b.table))} of the studied groups are shown in the table: ${listJoin(res.map(r => `${lowerFirst(plain(r.v.label))} (${vals(r)})`))}.`); }
        else if (descriptive) sent.push(...descriptiveSentences(res, b.table));
        else if (detailed) nsRes.forEach(r => {
          const p = (r.num || r.cat).p;
          sent.push(`${cap(withValues(r, plain(r.v.label)))} was insignificantly different ${amongTxt(k)}${isFinite(p) ? ` (P value ${pTxt(p)})` : ''}.`);
        });
        const nsStart = sent.length;
        if (!noP && !descriptive && !detailed && nsRes.length) {
          // baseline characteristics read as "comparable"; outcomes as "insignificantly different"
          // optional: P between alpha and 0.10 written as a trend
          const trendR = opts.trendWord ? nsRes.filter(r => (r.num || r.cat).p < 0.1) : [];
          const base = nsRes.filter(r => r.v.role === 'baseline' && !trendR.includes(r)), rest = nsRes.filter(r => r.v.role !== 'baseline' && !trendR.includes(r));
          trendR.forEach(r => sent.push(`${cap(plain(r.v.label))} showed a non-significant trend towards a difference ${amongTxt(k)} (P value ${pTxt((r.num || r.cat).p)}).`));
          // every non-significant variable of the table in one sentence, with one wording (baseline or outcome alike)
          const nsAll = [...base, ...rest].sort((x, y) => res.indexOf(x) - res.indexOf(y)), nsLabels = nsAll.map(r => lowerFirst(plain(r.v.label)));
          if (nsLabels.length) sent.push(opts.nsWord === 'comparable' ? `The groups were comparable regarding ${listJoin(nsLabels)} (P value > ${opts.alpha}).`
            : opts.nsWord === 'nodiff' ? `No significant difference was found ${amongTxt(k)} in ${listJoin(nsLabels)} (P value > ${opts.alpha}).`
            : `${cap(listJoin(nsLabels))} ${nsLabels.length > 1 ? 'were' : 'was'} insignificantly different ${amongTxt(k)} (P value > ${opts.alpha}).`);
        }
        const nsEnd = sent.length;
        if (untested.length && !descriptive) { const lab = r => lowerFirst(plain(r.v.label)), ns0 = r => r.num ? r.num.desc.map(dd => dd.n) : r.cat.ns;
          const noData = untested.filter(r => ns0(r).some(n => !n) && ns0(r).some(n => n > 0)), none = untested.filter(r => !noData.includes(r) && ns0(r).every(n => !n));
          const one = untested.filter(r => r.cat && !noData.includes(r) && !none.includes(r)), other = untested.filter(r => !noData.includes(r) && !none.includes(r) && !one.includes(r));
          const byMissing = new Map(); noData.forEach(r => { const g = listJoin(ns0(r).map((n, i) => n ? '' : gl[i]).filter(Boolean)); byMissing.set(g, [...(byMissing.get(g) || []), r]); });
          byMissing.forEach((rs, g) => sent.push(`${cap(listJoin(rs.map(lab)))} could not be compared ${amongTxt(k)}, as there were no data in ${g}.`));
          if (none.length) sent.push(`${cap(listJoin(none.map(lab)))} had no recorded values.`);
          // grouped: the items no patient had, the items every patient had, then those with one category for everyone
          const liOf = r => r.cat.table.findIndex(row => S.sum(row) > 0), noneHad = one.filter(r => isCompact(r) && liOf(r) !== 0), allHad = one.filter(r => isCompact(r) && liOf(r) === 0), same = one.filter(r => !isCompact(r)), orJoin = a => a.length < 2 ? (a[0] || '') : `${a.slice(0, -1).join(', ')} or ${a[a.length - 1]}`;
          if (noneHad.length) sent.push(`None of the studied patients had ${orJoin(noneHad.map(lab))}, so ${noneHad.length > 1 ? 'they were' : 'it was'} not compared ${amongTxt(k)}.`);
          if (allHad.length) sent.push(`All the studied patients had ${listJoin(allHad.map(lab))}, so ${allHad.length > 1 ? 'they were' : 'it was'} not compared ${amongTxt(k)}.`);
          same.forEach(r => sent.push(`All the studied patients had the same ${lab(r)} (${r.levels[liOf(r)]}), so it was not compared ${amongTxt(k)}.`));
          if (other.length) sent.push(`${cap(listJoin(other.map(lab)))} could not be tested ${amongTxt(k)} (too few values).`); }
        // optional: non-significant two-group results with their estimate and 95% CI, not only the P value
        if (k === 2 && !noP) res.forEach(r => {
          const lab = lowerFirst(plain(r.v.label));
          if (r.cat && r.cat.binary && r.cat.ns[0] && r.cat.ns[1]) { const c = r.cat, x1 = c.table[0][0], n1 = c.ns[0], x2 = c.table[0][1], n2 = c.ns[1], ev = r.levels[0];
            if (opts.nnt && c.p <= alpha) { const nc = S.newcombeDiff(x1, n1, x2, n2, CONF_OF(opts)), more = nc.d > 0 ? 0 : 1, ex = nc.lo > 0 || nc.hi < 0;
              sent.push(`The absolute difference in ${lab} (${ev}) was ${fmt(Math.abs(100 * nc.d), 1)} percentage points: one more patient with ${ev.toLowerCase() === 'yes' ? lab : `${lab} ${ev}`} in ${gl[more]} for every ${Math.ceil(1 / Math.abs(nc.d))} patients (number needed to treat or harm${ex ? `, 95% CI ${Math.ceil(1 / Math.max(Math.abs(nc.lo), Math.abs(nc.hi)))} to ${Math.ceil(1 / Math.min(Math.abs(nc.lo), Math.abs(nc.hi)))}` : ''}).`); used.add('nnt'); }
            if (opts.evalue && c.p <= alpha) { const q = S.relativeRisk(c.table, 0, 0, 1); if (q && isFinite(q.rr) && q.rr > 0) { const inv = q.rr < 1, R = inv ? 1 / q.rr : q.rr, L = inv ? 1 / q.hi : q.lo, E = x => x + Math.sqrt(x * (x - 1));
              sent.push(`The E-value was ${fmt(E(R), 2)} (${fmt(L > 1 ? E(L) : 1, 2)} for the confidence limit): an unmeasured confounder would need a relative risk of at least that size with both the group and ${lab} to explain the association away.`); used.add('evalue'); } }
            if (opts.bayesEst) { const bp = S.bayesProps(x1, n1, x2, n2); sent.push(`With uniform priors, the posterior probability that ${lab} (${ev}) was more frequent in ${gl[0]} than in ${gl[1]} was ${fmt(100 * bp.pGreater, 1)}% (95% credible interval of the difference ${fmt(100 * bp.lo, 1)} to ${fmt(100 * bp.hi, 1)} percentage points).`); used.add('bayesEst'); } }
          if (r.num && opts.bayesEst && r.gv[0].length > 1 && r.gv[1].length > 1) { const bm = S.bayesMeans(r.gv[0], r.gv[1]);
            sent.push(`With non-informative priors, the posterior probability that the mean ${lab} was higher in ${gl[0]} than in ${gl[1]} was ${fmt(100 * bm.pGreater, 1)}% (95% credible interval of the difference ${fmt(bm.lo, d)} to ${fmt(bm.hi, d)}${U(r.v)}).`); used.add('bayesEst'); }
        });
        if (opts.nsCI && k === 2 && !noP && !descriptive) nsRes.forEach(r => {
          if (r.num) { const q = r.num.pairs[0]; if (q && isFinite(q.lo)) sent.push(`The ${r.num.param ? 'mean' : 'median'} difference in ${lowerFirst(plain(r.v.label))} was ${fmt(q.diff, d)}${U(r.v)} (95% CI ${fmt(q.lo, d)} to ${fmt(q.hi, d)}${U(r.v)}).`); }
          else { const q = r.cat.rr && r.cat.rr[0]; if (q && q.rr !== null && q.rr !== undefined && isFinite(q.lo)) sent.push(`For ${lowerFirst(plain(r.v.label))}, the ${EF} was ${fmt(q.rr, 2)} (95% CI ${fmt(q.lo, 2)} to ${fmt(q.hi, 2)}).`); }
        });
        // the significant variables grouped: two groups, numbers and yes/no items together by the group that was higher, in one wording
        const sigAll = res.filter(r => !descriptive && !noP && (r.num || r.cat).p <= alpha), testInG = r2 => opts.testInText ? `; ${TEST_NAME[(r2.num || r2.cat).test] || (r2.num || r2.cat).test}` : '';
        const grouped = new Set();
        if (k === 2) { const items = sigAll.filter(r => r.num || isCompact(r)).map(r => { const x = r.num || r.cat;
            const hi = r.num ? (() => { const loc = i => r.num.param ? r.num.desc[i].mean : r.num.desc[i].median, lo = loc(0) < loc(1) || (loc(0) === loc(1) && r.num.desc[0].mean < r.num.desc[1].mean) ? 0 : 1; return 1 - lo; })() : (r.cat.pct[0][0] >= r.cat.pct[0][1] ? 0 : 1);
            const vals = r.num ? '' : `${pctTxt(r.cat.pct[0][hi])}% vs ${pctTxt(r.cat.pct[0][1 - hi])}%, `, bt = r.v.better === 'higher' || r.v.better === 'lower' ? r.v.better : '';
            // a variable with a better direction (step 2, Tables ⋯): "significantly better in A than B (lower values, …)"
            const g0 = bt ? (bt === 'higher' ? hi : 1 - hi) : hi, word = bt ? 'better' : 'higher', dirTxt = bt && r.num ? `${bt} values, ` : bt && !r.num ? '' : '';
            return { r, hi: g0, word, lab: isCompact(r) ? plain(r.v.label) : withValues(r, plain(r.v.label)), detail: `${dirTxt}${bt && !r.num ? `${pctTxt(r.cat.pct[0][g0])}% vs ${pctTxt(r.cat.pct[0][1 - g0])}%, ` : vals}P value ${pTxt(x.p)}${effTxt(r)}${testInG(r)}` }; });
          [['higher', 0], ['higher', 1], ['better', 0], ['better', 1]].forEach(([word, hi]) => { const its = items.filter(x => x.hi === hi && x.word === word); if (!its.length) return; its.forEach(x => grouped.add(x.r));
            if (its.length === 1) sent.push(`${cap(its[0].lab)} was significantly ${word} in ${gl[hi]} than ${gl[1 - hi]} (${its[0].detail}).`);
            else sent.push(`${cap(listJoin(its.map((x, i) => i ? lowerFirst(x.lab) : x.lab)))} were significantly ${word} in ${gl[hi]} than ${gl[1 - hi]} (${its.map(x => `${lowerFirst(x.lab)}: ${x.detail}`).join('; ')}).`);
            its.forEach(x => { const r = x.r; if (!r.num) return;
              if (opts.clinWord) { const em = effectMagnitude(r, k, opts); if (/negligible|very small|small/.test(em)) sent.push(`Although statistically significant, the difference in ${lowerFirst(plain(r.v.label))} was ${/negligible/.test(em) ? 'negligible' : 'small'} in size (${em.replace(/, [a-z ]+$/, '')}) and may be of limited clinical importance.`); }
              const mc = Math.abs(toNum(r.v.mcid)), q = r.num.pairs[0]; if (mc > 0 && q && isFinite(q.diff)) sent.push(`The difference in ${lowerFirst(plain(r.v.label))} (${fmt(Math.abs(q.diff), d)}${U(r.v)}) ${Math.abs(q.diff) >= mc ? 'exceeded' : 'was smaller than'} the minimal clinically important difference of ${fmt(mc, d)}${U(r.v)}.`); }); }); }
        // three groups or more: numbers with the same pattern of pairwise differences together, yes/no items highest in the same group together
        if (k > 2) { const keyed = new Map(); sigAll.filter(r => r.num && !opts.clinWord && !(Math.abs(toNum(r.v.mcid)) > 0)).forEach(r => { const pd = pairDescription(r.num, gl, alpha); if ((pd.key.match(/\{P\}/g) || []).length !== 1 || pd.ps.length !== 1) return; keyed.set(pd.key, [...(keyed.get(pd.key) || []), { r, p: pd.ps[0] }]); });
          keyed.forEach((its, key) => { if (its.length < 2) return; its.forEach(x => grouped.add(x.r)); sent.push(`${cap(listJoin(its.map(x => lowerFirst(withValues(x.r, plain(x.r.v.label))))))} were ${key.replace('{P}', `${its.map(x => pTxt(x.p)).join(', ')}, respectively`)}.`); });
          const byBest = new Map(); sigAll.filter(r => r.cat && isCompact(r) && !r.cat.pairs).forEach(r => { const best = r.cat.pct[0].indexOf(Math.max(...r.cat.pct[0])); byBest.set(best, [...(byBest.get(best) || []), r]); });
          byBest.forEach((rs, best) => { if (rs.length < 2) return; rs.forEach(r => grouped.add(r)); sent.push(`${cap(listJoin(rs.map((r, i) => i ? lowerFirst(plain(r.v.label)) : plain(r.v.label))))} were significantly different ${amongTxt(k)}, being highest in ${gl[best]} (${rs.map(r => `${lowerFirst(plain(r.v.label))}: ${pctTxt(r.cat.pct[0][best])}%, P value ${pTxt(r.cat.p)}`).join('; ')}).`); }); }
        for (const r of sigAll.filter(r => !grouped.has(r))) {
          // compact categorical sentences already quote their percentages
          const lab = isCompact(r) ? plain(r.v.label) : withValues(r, plain(r.v.label));
          const testIn = r2 => opts.testInText ? `; ${TEST_NAME[(r2.num || r2.cat).test] || (r2.num || r2.cat).test}` : '';
          if (r.num) { const pd = pairDescription(r.num, gl, alpha); sent.push(`${cap(lab)} was ${fillP(pd.key, pd.ps).replace(/\)$/, effTxt(r) + testIn(r) + ')')}.`);
            // statistically but not clinically important: a small effect said so
            if (opts.clinWord) { const em = effectMagnitude(r, k, opts); if (/negligible|very small|small/.test(em)) sent.push(`Although statistically significant, this difference was ${/negligible/.test(em) ? 'negligible' : 'small'} in size (${em.replace(/, [a-z ]+$/, '')}) and may be of limited clinical importance.`); }
            // the minimal clinically important difference of the variable (step 2 ⚙), two groups
            const mc = Math.abs(toNum(r.v.mcid)), q = r.num.pairs[0];
            if (k === 2 && mc > 0 && q && isFinite(q.diff)) sent.push(`This difference (${fmt(Math.abs(q.diff), d)}${U(r.v)}) ${Math.abs(q.diff) >= mc ? 'exceeded' : 'was smaller than'} the minimal clinically important difference of ${fmt(mc, d)}${U(r.v)}.`); }
          else {
            const c = r.cat, row = 0;
            const best = c.pct[row].indexOf(Math.max(...c.pct[row]));
            if (isCompact(r)) {
              if (k === 2) {
                const lo = 1 - best;
                sent.push(`${cap(lab)} was significantly higher in ${gl[best]} than ${gl[lo]} (${pctTxt(c.pct[0][best])}% vs ${pctTxt(c.pct[0][lo])}%, P value ${pTxt(c.p)}${effTxt(r)}).`);
              } else sent.push(`${cap(lab)} was significantly different ${amongTxt(k)} (P value ${pTxt(c.p)}), being highest in ${gl[best]} (${pctTxt(c.pct[0][best])}%).`);
            } else sent.push(`The distribution of ${lowerFirst(lab)} was significantly different ${amongTxt(k)} (P value ${pTxt(c.p)}).`);
            if (c.pairs) {
              const sp = c.pairs.filter(q => q.p <= alpha);
              sent.push(sp.length ? `Pairwise, it differed significantly between ${pairList(sp, gl)} (P value ${pList(sp.map(q => q.p))}).`
                : (opts.chiAdjust === 'none' ? 'Pairwise comparisons were insignificant.' : `Pairwise comparisons were insignificant after ${opts.chiAdjust === 'holm' ? 'Holm' : 'Bonferroni'} correction.`));
            }
          }
        }
        if (opts.commentOrder === 'sig' && nsEnd > nsStart) { const moved = sent.splice(nsStart, nsEnd - nsStart); sent.push(...moved); }
        // descriptive style: one sentence per variable with every group's values, the test, its statistic, the P value and the effect size,
        // pairwise results for three or more groups, and a closing overview of the table
        function descriptiveSentences(res, tableName) {
          const out = [`This table compares ${lowerFirst(plain(tableName))} ${amongTxt(k)}.`];
          for (const r of res) {
            const x = r.num || r.cat, sig = x.p <= alpha, lab = plain(r.v.label);
            const st = x.stat && x.stat !== '—' && x.stat !== 'FE' ? `, ${x.stat}` : '';
            const pb = isFinite(x.p) ? `${TEST_NAME[x.test] || x.test}${st}, P value ${pTxt(x.p)}${sig ? effTxt(r) : ''}` : 'not testable';
            if (r.num) {
              const P = r.num.param, vals = listJoin(r.num.desc.map((dd, i) => `${dd.n ? (P ? msd(dd.mean, dd.sd, d) : medIqr(dd, d)) + U(r.v) : '—'} in ${gl[i]}`));
              const what = P ? meanSdName(true) : 'median (IQR)';
              if (!sig) { out.push(`${cap(lab)} did not differ significantly ${amongTxt(k)}; the ${what} was ${vals} (${pb}).`); continue; }
              if (k === 2) {
                const loc = i => P ? r.num.desc[i].mean : r.num.desc[i].median, hi = loc(0) >= loc(1) ? 0 : 1;
                out.push(`${cap(lab)} was significantly higher in ${gl[hi]} than in ${gl[1 - hi]}; the ${what} was ${vals} (${pb}).`);
              } else {
                out.push(`${cap(lab)} differed significantly ${amongTxt(k)}; the ${what} was ${vals} (${pb}).`);
                const pd = pairDescription(r.num, gl, alpha);
                out.push(pd.key.includes('although') ? 'However, none of the pairwise comparisons was significant.' : `Pairwise comparisons showed that it was ${fillP(pd.key, pd.ps)}.`);
              }
            } else {
              const c = r.cat, compact = isCompact(r);
              const vals = compact ? listJoin(c.table[0].map((cnt, i) => `${cnt} of ${c.ns[i]} (${pctTxt(c.pct[0][i])}%) in ${gl[i]}`))
                : gl.map((g, i) => `${g}: ${r.levels.map((lv, li) => `${lv} ${pctTxt(c.pct[li][i])}%`).join(', ')}`).join('; ');
              const best = c.pct[0].indexOf(Math.max(...c.pct[0]));
              if (compact) out.push(`${cap(lab)} was found in ${vals}; the difference was ${sig ? `significant, being most frequent in ${gl[best]}` : 'insignificant'} (${pb}).`);
              else out.push(`The distribution of ${lowerFirst(lab)} ${sig ? 'differed significantly' : 'did not differ significantly'} ${amongTxt(k)} (${vals}; ${pb}).`);
              if (sig && c.pairs) {
                const sp = c.pairs.filter(q => q.p <= alpha);
                out.push(sp.length ? `Pairwise, it differed significantly between ${pairList(sp, gl)} (P value ${pList(sp.map(q => q.p))}).` : (opts.chiAdjust === 'none' ? 'Pairwise comparisons were insignificant.' : `Pairwise comparisons were insignificant after ${opts.chiAdjust === 'holm' ? 'Holm' : 'Bonferroni'} correction.`));
              }
            }
          }
          const sigL = res.filter(r => (r.num || r.cat).p <= alpha).map(r => lowerFirst(plain(r.v.label))), nsL = res.filter(r => isFinite((r.num || r.cat).p) && !((r.num || r.cat).p <= alpha)).map(r => lowerFirst(plain(r.v.label)));
          if (res.length > 1 && (sigL.length || nsL.length)) out.push(!sigL.length ? (nsL.length === res.length ? `Overall, the groups were comparable in all the studied variables.` : `Overall, the groups were comparable in ${listJoin(nsL)}.`)
            : !nsL.length ? (sigL.length === res.length ? `Overall, the groups differed significantly in all the studied variables.` : `Overall, the groups differed significantly in ${listJoin(sigL)}.`)
            : `Overall, the groups differed significantly in ${listJoin(sigL)}, whereas they were comparable in ${listJoin(nsL)}.`);
          return out;
        }
        // optional: the size of each significant effect, with its conventional magnitude
        // your own sentence templates: {variable}, {groups}, {P}, {test}, {values}, {highest}, {lowest}, {effect}, {result}
        if (opts.commentTpl && !noP) {
          sent.length = 0;
          res.forEach(r => {
            const x = r.num || r.cat, sig = x.p <= alpha, lv = r.num ? r.num.desc.map(dd => r.num.param ? dd.mean : dd.median) : r.cat.pct[0];
            const hi = lv.indexOf(Math.max(...lv)), lo = lv.indexOf(Math.min(...lv)), ef = effTxtAny(r);
            const map = { variable: plain(r.v.label), Variable: cap(plain(r.v.label)), groups: amongTxt(k), P: pTxt(x.p), test: TEST_NAME[x.test] || x.test || '', values: values(r) || '',
              highest: gl[hi], lowest: gl[lo], effect: ef, result: sig ? 'differed significantly' : 'did not differ significantly' };
            const tpl = String((sig ? opts.tplSig : opts.tplNs) || '').trim(); if (!tpl) return;
            sent.push(tpl.replace(/\{(\w+)\}/g, (m, key) => key in map ? map[key] : m).replace(/\(\s*\)/g, '').replace(/\s+([,.;])/g, '$1').replace(/\s{2,}/g, ' '));
          });
        }
        if (opts.commentMagnitude && !noP) {
          const parts = res.filter(r => (r.num || r.cat).p <= alpha).map(r => { const m = effectMagnitude(r, k, opts); return m && `${lowerFirst(plain(r.v.label))} (${m})`; }).filter(Boolean);
          if (parts.length) sent.push(`The effect size was ${parts.length > 1 ? 'as follows: ' : 'for '}${listJoin(parts)}.`);
        }
        const flags = { sig: anySig, param: res.some(r => r.num && r.num.param), nonparam: res.some(r => r.num && !r.num.param), cat: hasCat, effect: effOn, rr: hasRR && effCat, posthoc: showPost, both: opts.secondRow === 'both' && res.some(r => r.num && !r.v.noSecond),
          stats: res.map(r => (r.num || r.cat).stat), ci: opts.secondRow === 'ci' && res.some(r => r.num && r.num.param),
          missing: res.map(r => [plain(r.v.label), missingIn(r.v.cols[0].col, !!r.num)]).filter(x => x[1]).map(([l, m]) => `${l} (n=${m})`) };
        const lettersUsed = letters && res.some(r => cldOf(r));
        const notes2 = [];
        const notes = [noP ? '' : tm.note, lettersUsed ? `Values in a row with no superscript letter in common differ significantly (post hoc, P value ≤ ${alpha})` : '', ...b.vars.map(v => v.note),
          !noP && cluCol ? `P adjusted for clustering by ${cluCol}: linear regression (numeric) or GEE logistic regression (yes/no) with cluster-robust standard errors, t with ${new Set(byGroup.flat().map(x => x[cluCol]).filter(x => !isMissing(x))).size - 1} df for numeric variables` : '',
          !noP && strCol ? `P stratified by ${strCol}: van Elteren test (numeric) or Cochran-Mantel-Haenszel test (yes/no)` : '',
          !noP && powOn ? 'Power: of the two-group test at the observed difference and α, with the n per group needed for 80% power (post hoc power is descriptive)' : '',
          pairOn ? `Pair columns: P value of each pair of groups (numbers: the post hoc test of the table; categories: Chi-square or Fisher's exact${(opts.chiAdjust || 'bonferroni') === 'bonferroni' ? ', Bonferroni-adjusted' : ''})` : '',
          nntOn ? `RD: risk difference of the first category (${headName(gl[ord[0]], ord[0])} − ${headName(gl[ord[1]], ord[1])}, percentage points, Newcombe CI); NNT: number needed to treat (1 / |RD|; NNH: number needed to harm, when an unwanted event is more frequent in the first group; when the RD's CI includes 0, the CI runs through ∞ and its negative end is in the other direction)` : '',
          hlMissUsed ? 'Grey rows: more than 20% missing values' : '',
          smdOn ? 'SMD: standardised mean difference (difference in means over the pooled SD; for categories, difference in proportions); † SMD > 0.1 (imbalance)' : '',
          adjOn ? `Adjusted: linear regression (numbers, mean difference) or logistic regression (yes/no, odds ratio of the first category) adjusted for ${listJoin(adjCovs.map(cv => lowerFirst(plain(cv.label))))}` : '',
          zeroHidden.length ? `Not shown (no patient in any group): ${listJoin(zeroHidden.map(lowerFirst))}` : '',
          res.some(r => r.merged) ? res.filter(r => r.merged).map(r => `${plain(r.v.label)}, Other: ${r.merged.join(', ')}`).join('; ') : '', hlEffUsed ? 'Highlighted names: large effect (d ≥ 0.8, RR ≥ 2 or ≤ 0.5)' : ''].filter(Boolean).join(', ');
        if (!noP && cluCol) used.add('cluster'); if (!noP && strCol) used.add('strata'); if (!noP && powOn) used.add('power');
        // significance brackets between groups: pairwise P values once the overall test is significant
        const brackets = x => {
          if (!opts.sigMarks || !(x.p <= alpha)) return {};
          if (k === 2) return { sig: [{ i: 0, j: 1, p: x.p }], alpha };
          return x.pairs ? { sig: x.pairs.filter(q => q.p <= alpha).map(q => ({ i: q.i, j: q.j, p: q.p })), alpha, ...(opts.sigLabel === 'letters' ? { letters: compactLetters(k, x.pairs.filter(q => q.p <= alpha)) } : {}) } : {};
        };
        const figures = res.filter(r => r.v.chart !== 'none').map(r => {
          ERRV = r.v; const f = { sig: (r.num || r.cat).p <= alpha, vid: r.v.id, ...figureFor(r) }; ERRV = null; if (r.v.errBar && r.v.errBar !== opts.errorBar && f.spec) f.spec.errKind = r.v.errBar;
          // a group without data: no bar (the chart writes "no data"), not a bar at 0%
          if (r.cat && f.spec && ['bar', 'line'].includes(f.spec.type) && r.cat.ns.some(n => !n)) f.spec.series = f.spec.series.map(s0 => Array.isArray(s0.values) && s0.values.length === k ? { ...s0, values: s0.values.map((x, j) => r.cat.ns[j] ? x : null) } : s0);
          if (r.v.caption) f.caption = r.v.caption;
          return f;
        });
        function figureFor(r) {
          const ct = r.v.chart || 'auto';
          if (r.num) {
            const cats = withN(gl, r.num.desc.map(x => x.n)), P = r.num.param;
            if (ct === 'hist') {
              // grouped histogram: equal-width bins over all patients
              const all = r.gv.flat(), sc = niceScale(Math.min(...all), Math.max(...all), 8), edges = [];
              for (let e = sc.min; e < sc.max - 1e-9; e += sc.step) edges.push(e);
              const bin = v => Math.min(edges.length - 1, Math.floor((v - sc.min) / sc.step + 1e-9));
              return { caption: `Distribution of ${lowerFirst(plain(r.v.label))} in the studied groups`,
                spec: { type: 'bar', integer: true, categories: edges.map(e => `${fmt(e, d)}-${fmt(e + sc.step, d)}`), xLabel: r.v.label, yLabel: 'Number of patients',
                  series: withN(gl, r.num.desc.map(x => x.n)).map((g, i) => { const n = new Array(edges.length).fill(0); r.gv[i].forEach(v => n[bin(v)]++); return { name: g, values: n }; }),
                  ...(opts.figNormCurve ? { curves: r.num.desc.map((dd, i) => ({ si: i, values: edges.map(e => dd.sd > 0 ? dd.n * (jStat.normal.cdf(e + sc.step, dd.mean, dd.sd) - jStat.normal.cdf(e, dd.mean, dd.sd)) : 0) })) } : {}) } };
            }
            if (ct === 'violin' || ct === 'rain') return { caption: `${r.v.label} of the studied groups${ct === 'rain' ? ' (raincloud plot)' : ''}`,
              spec: { type: 'violin', ...(ct === 'rain' ? { rain: true } : {}), perGroup: true, categories: cats, yLabel: r.v.ylabel || r.v.label, points: opts.points, ...brackets(r.num), series: [{ name: r.v.label, data: r.gv }] } };
            if (ct === 'dotci') return { caption: `${r.v.label} of the studied groups (every patient, mean with 95% CI)`,
              spec: { type: 'dot', ci: true, perGroup: true, categories: cats, yLabel: r.v.ylabel || r.v.label, ...brackets(r.num), series: [{ name: r.v.label, data: r.gv }] } };
            if (ct === 'meanci') return { caption: `${r.v.label} of the studied groups (mean with 95% CI)`,
              spec: { type: 'line', noLine: true, perGroup: true, errKind: 'ci', categories: cats, yLabel: r.v.ylabel || r.v.label, ...brackets(r.num),
                series: [{ name: r.v.label, values: r.num.desc.map(x => x.mean), err: r.num.desc.map(ciHalf) }] } };
            if (ct === 'dot') return { caption: `${r.v.label} of the studied groups (${P ? 'mean ± SD' : 'median and IQR'})`,
              spec: { type: 'dot', perGroup: true, categories: cats, yLabel: r.v.ylabel || r.v.label, median: !P, ...brackets(r.num), series: [{ name: r.v.label, data: r.gv }] } };
            const bar = ct === 'bar' || (ct === 'auto' && P && opts.chartStyle !== 'box');
            if (bar && !P) return { caption: `${r.v.label} of the studied groups (median and IQR)`,
              spec: { type: 'bar', perGroup: true, categories: cats, yLabel: r.v.ylabel || r.v.label, ...valueLabels, ...brackets(r.num), series: [{ name: r.v.label, values: r.num.desc.map(x => x.median), lo: r.num.desc.map(x => x.q1), hi: r.num.desc.map(x => x.q3) }] } };
            return {
              caption: `${r.v.label} of the studied groups${bar ? errNote : ''}`,
              spec: bar
                ? { type: 'bar', perGroup: true, categories: cats, yLabel: r.v.ylabel || r.v.label, ...valueLabels, ...brackets(r.num), series: [{ name: r.v.label, values: r.num.desc.map(x => x.mean), err: r.num.desc.map(errOf) }] }
                : { type: 'box', perGroup: true, categories: cats, yLabel: r.v.ylabel || r.v.label, points: opts.points, ...brackets(r.num), series: [{ name: r.v.label, data: r.gv }] }
            };
          }
          const c = r.cat;
          if (ct === 'hbar') return {
            caption: `${r.v.label} of the studied groups`,
            spec: { type: 'hbar', categories: withN(gl, c.ns), yLabel: r.v.ylabel || '% of the studied patients', series: r.levels.map((lv, li) => ({ name: lv, values: c.pct[li] })) }
          };
          if (ct === 'mosaic') return {
            caption: `${r.v.label} of the studied groups (mosaic plot: bar widths show the group sizes)`,
            spec: { type: 'stacked', widths: c.ns, categories: withN(gl, c.ns), yLabel: r.v.ylabel || '% of the studied patients', series: r.levels.map((lv, li) => ({ name: lv, values: c.pct[li] })) }
          };
          if (ct === 'diverging') return { caption: `${r.v.label} of the studied groups`, spec: { type: 'diverging', categories: withN(gl, c.ns), series: r.levels.map((lv, li) => ({ name: lv, values: c.pct[li] })) } };
          if (ct === 'stacked' || ct === 'pie' || ct === 'piefull') return {
            caption: `${r.v.label} of the studied groups`,
            spec: { type: ct === 'piefull' ? 'pie' : ct, ...(ct === 'piefull' ? { full: true } : {}), categories: withN(gl, c.ns), yLabel: r.v.ylabel || '% of the studied patients', series: r.levels.map((lv, li) => ({ name: lv, values: c.pct[li] })) }
          };
          if (isCompact(r)) return {
            caption: `${r.v.label} of the studied groups`,
            spec: { type: 'bar', perGroup: true, percent: true, labels: true, categories: withN(gl, c.ns), yLabel: r.v.ylabel || '% of the studied patients', ...brackets(c), series: [{ name: r.levels[0], values: c.pct[0] }] }
          };
          return {
            caption: `${r.v.label} of the studied groups`,
            spec: { type: 'bar', percent: true, labels: true, categories: withN(gl, c.ns), yLabel: r.v.ylabel || '% of the studied patients', series: r.levels.map((lv, li) => ({ name: lv, values: c.pct[li] })) }
          };
        }
        // normal ranges by sex and age: each patient against the rule that fits them
        res.filter(r => r.num && r.v.refBy && r.v.refBy.length).forEach(r => { const R = r.v.refBy, sc = r.v.refSexCol, ac = r.v.refAgeCol, cats = r.v.refSexCats || [], sexOf = row => { const x = sc ? row[sc] : null; if (x === null || x === undefined || x === '') return ''; const t = String(x).trim(); return /^\d+$/.test(t) && cats[+t - 1] ? cats[+t - 1] : t; };
          const rule = row => R.find(x => (!x.sex || String(x.sex).toLowerCase() === sexOf(row).toLowerCase()) && (x.ageMin === '' || x.ageMin === undefined || toNum(row[ac]) >= +x.ageMin) && (x.ageMax === '' || x.ageMax === undefined || toNum(row[ac]) <= +x.ageMax));
          const pc = byGroup.map(rs => { const ok = rs.map(row => [toNum((row.__o || row)[r.v.cols[0].col]), rule(row.__o || row)]).filter(([x, ru]) => isFinite(x) && ru); return ok.length ? 100 * ok.filter(([x, ru]) => (ru.lo !== '' && ru.lo !== undefined && x < +ru.lo) || (ru.hi !== '' && ru.hi !== undefined && x > +ru.hi)).length / ok.length : NaN; });
          sent.push(`Values of ${lowerFirst(plain(r.v.label))} outside the sex- and age-specific reference ranges were found in ${listJoin(pc.map((p, i) => `${fmt(p, 1)}% of ${gl[i]}`))}.`); });
        res.filter(r => r.num && !(r.v.refBy && r.v.refBy.length) && (r.v.refLo !== undefined && r.v.refLo !== '' || r.v.refHi !== undefined && r.v.refHi !== '')).forEach(r => {
          const lo = toNum(r.v.refLo), hi = toNum(r.v.refHi), out = x => (isFinite(lo) && x < lo) || (isFinite(hi) && x > hi), rng = isFinite(lo) && isFinite(hi) ? `${fmt(lo, d)}–${fmt(hi, d)}${U(r.v)}` : isFinite(lo) ? `≥ ${fmt(lo, d)}${U(r.v)}` : `≤ ${fmt(hi, d)}${U(r.v)}`;
          // the original values (before any transformation or exclusion of the variable)
          const raw = byGroup.map(rs => rs.map(x => toNum((x.__o || x)[r.v.cols[0].col])).filter(isFinite)), pc = raw.map(g => g.length ? 100 * g.filter(out).length / g.length : NaN);
          sent.push(`Values of ${lowerFirst(plain(r.v.label.replace(/, Box-Cox-transformed$|, (log|log₁₀|√)-transformed$/, '')))} outside the reference range (${rng}) were found in ${listJoin(pc.map((p, i) => `${fmt(p, 1)}% of ${gl[i]}`))}.`); });
        const prim = res.filter(r => ['primary', 'secondary', 'safety'].includes(r.v.role));
        const roleNote = prim.length ? ['primary', 'secondary', 'safety'].map(k2 => { const l = prim.filter(r => r.v.role === k2).map(r => plain(r.v.label)); return l.length ? `${k2[0].toUpperCase() + k2.slice(1)} outcome${l.length > 1 ? 's' : ''}: ${l.join(', ')}` : ''; }).filter(Boolean).join(', ') : '';
        // groups as rows and variables as columns
        let headT = head, rowsT = trows;
        if (opts.transpose) { const cols = [];
          resRows.forEach(r => { if (r.num) cols.push({ h: `${plain(r.v.label)}${unitOfVar(r.v) ? ` (${unitOfVar(r.v)})` : ''}, ${r.num.param ? 'mean ± SD' : 'median (IQR)'}`, v: r.num.desc.map(dd => dd.n ? (r.num.param ? msd(dd.mean, dd.sd, d0) : medIqr(dd, d0)) : '—'), p: r.num.p });
            else if (isCompact(r)) cols.push({ h: `${plain(r.v.label)}, n (%)`, v: r.cat.table[0].map((c, j) => npc(c, r.cat.pct[0][j], r.cat.ns[j])), p: r.cat.p });
            else r.levels.forEach((lv, li) => cols.push({ h: `${plain(r.v.label)}: ${lv}, n (%)`, v: r.cat.table[li].map((c, j) => npc(c, r.cat.pct[li][j], r.cat.ns[j])), p: li ? null : r.cat.p })); });
          headT = ['Group', ...cols.map(c => c.h)]; rowsT = gl.map((g, j) => [{ t: [g], b: true }, ...cols.map(c => ({ t: [c.v[j]] }))]);
          if (!noP) rowsT.push([{ t: ['P value'], b: true }, ...cols.map(c => ({ t: [c.p === null ? '' : fmtP(c.p, alpha)] }))]); used.add('transpose'); }
        if (hidden.length) notes2.push(`Not shown, as they did not differ significantly: ${hidden.map(r => plain(r.v.label)).join(', ')}`);
        const notesAll = [notes, ...notes2].filter(Boolean).join(', ');
        sections.push({ kind: 'single', title: `${b.table} of the studied groups`, head: headT, rows: rowsT, footnote: roleNote ? (fn0 => `${fn0 ? fn0.replace(/\.?\s*$/, '.') + ' ' : ''}${roleNote}.`)(footnote(flags, notesAll)) : footnote(flags, notesAll), comment: wording(sent.join(' ')), figures, twoCol, meta: { res },
          brief: opts.paperStyle ? wording(briefSingle(res, gl, alpha, d)) : '', briefSig: anySig });
        if (opts.whyTest && k > 1) { const w = whyText(res, gl); if (w) sections[sections.length - 1].why = w; }
      }
    }
    tbRestore(); setStyle();
    // extra tables (step 6): the change from baseline, the patients reaching a cut-off, and the missing values
    { const repVars = cfg.variables.filter(v => v.include && v.kind === 'repeated' && v.type !== 'categorical' && v.cols.length >= 2), gN0 = gl.map((_, i) => byGroup[i].length), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
      if (opts.changeTable && repVars.length) { const rowsC = [], ciT = a => { if (a.length < 2) return [NaN, NaN]; const m = mean(a), sd = S.sd(a), h = jStat.studentt.inv(S.QU(), a.length - 1) * sd / Math.sqrt(a.length); return [m - h, m + h]; };
        repVars.forEach(v => { const c0 = v.cols[0], c1 = v.cols[v.cols.length - 1], tl0 = c0.label || cfg.tpLabels[c0.tp] || c0.tp, tl1 = c1.label || cfg.tpLabels[c1.tp] || c1.tp, ch = [];
          rowsC.push([{ t: [`${v.label}: ${tl0} → ${tl1}`], b: true, left: true, subhead: true, span: 6 }]);
          byGroup.forEach((rs, gi) => { const pr = rs.map(r => [toNum(r[c0.col]), toNum(r[c1.col])]).filter(([a, b2]) => isFinite(a) && isFinite(b2)), dd = pr.map(([a, b2]) => b2 - a); ch.push(dd);
            const b0 = S.describe(rs.map(r => toNum(r[c0.col])).filter(isFinite)), b1 = S.describe(rs.map(r => toNum(r[c1.col])).filter(isFinite)), [lo, hi] = ciT(dd), pw = dd.length > 1 && S.sd(dd) > 0 ? 2 * (1 - jStat.studentt.cdf(Math.abs(mean(dd) / (S.sd(dd) / Math.sqrt(dd.length))), dd.length - 1)) : NaN;
            rowsC.push([{ t: [gl[gi]] }, { t: [b0.n ? msd(b0.mean, b0.sd, d) : '—'] }, { t: [b1.n ? msd(b1.mean, b1.sd, d) : '—'] }, { t: [dd.length ? `${fmt(mean(dd), d)} (${fmt(lo, d)} to ${fmt(hi, d)})` : '—'] }, { t: [String(dd.length)] }, { t: [isFinite(pw) ? fmtP(pw, alpha) : '—'] }]); });
          if (k === 2 && ch[0].length > 1 && ch[1].length > 1) { const w = S.tTest(ch[0], ch[1], false); rowsC.push([{ t: [`Difference in change (${gl[0]} − ${gl[1]})`], b: true }, { t: [`${fmt(w.diff, d)} (${fmt(w.lo, d)} to ${fmt(w.hi, d)}), P ${pTxt(w.p)}`], span: 5 }]); } });
        sections.push({ kind: 'change', title: 'Change from baseline of the studied groups', head: ['', 'Baseline (mean ± SD)', 'Last (mean ± SD)', 'Change, mean (95% CI)', 'n', 'P (within group)'], rows: rowsC,
          footnote: `Change: last value minus baseline value of the patients with both, mean with its 95% CI; P (within group): paired t-test${k === 2 ? `; difference in change: Welch's t-test of the changes, ${gl[0]} minus ${gl[1]}` : ''}.`, comment: '', figures: [], meta: {} }); used.add('changeTable'); }
      // responders: a cut-off typed for a variable (Tables ⋯, e.g. "<= 3")
      const cutVars = cfg.variables.filter(v => v.include && v.type !== 'categorical' && /^(<=|>=|<|>|≤|≥)\s*-?\d/.test(String(v.cutoff || '').trim()));
      if (cutVars.length && k >= 1) { const rowsR = [], sentR = [];
        cutVars.forEach(v => { const m = /^(<=|>=|<|>|≤|≥)\s*(-?\d+(?:\.\d+)?)/.exec(String(v.cutoff).trim()), op = m[1].replace('≤', '<=').replace('≥', '>='), thr = +m[2], ok = x => op === '<=' ? x <= thr : op === '>=' ? x >= thr : op === '<' ? x < thr : x > thr, col = v.cols[v.cols.length - 1], tl = v.kind === 'repeated' ? ` at ${col.label || cfg.tpLabels[col.tp] || col.tp}` : '';
          const gv = byGroup.map(rs => rs.map(r => toNum(r[col.col])).filter(isFinite).map(x => ok(x) ? 'Yes' : 'No')), cr = analyzeCategorical(gv, ['Yes', 'No'], used, opts), lab = `${plain(v.label)} ${op.replace('<=', '≤').replace('>=', '≥')} ${fmt(thr, 2).replace(/\.?0+$/, '')}${tl}`;
          let eff = '—'; if (k === 2 && cr.ns[0] && cr.ns[1]) { const nc = S.newcombeDiff(cr.table[0][0], cr.ns[0], cr.table[0][1], cr.ns[1], CONF_OF(opts)), rr = cr.rr && cr.rr[0]; eff = `${rr && rr.rr !== null ? `RR ${fmt(rr.rr, 2)} (${fmt(rr.lo, 2)}-${fmt(rr.hi, 2)}); ` : ''}NNT ${Math.abs(nc.d) > 1e-9 ? fmt(1 / Math.abs(nc.d), 1) : '∞'}`; }
          rowsR.push([{ t: [lab], b: true }, ...cr.table[0].map((c0, j) => ({ t: [npc(c0, cr.pct[0][j], cr.ns[j])] })), ...(k > 1 ? [{ t: [isFinite(cr.p) ? fmtP(cr.p, alpha) : '—'] }] : []), ...(k === 2 ? [{ t: [eff], small: true }] : [])]);
          if (k > 1 && cr.p <= alpha) sentR.push(`The proportion of patients with ${lowerFirst(lab)} differed significantly ${amongTxt(k)} (${cr.pct[0].map((p0, i) => `${gl[i]} ${pctTxt(p0)}%`).join(' vs ')}, P value ${pTxt(cr.p)}).`); });
        sections.push({ kind: 'responder', title: 'Patients reaching the cut-off in the studied groups', head: ['', ...gl.map((g, i) => `${g} (n=${gN0[i]})`), ...(k > 1 ? ['P value'] : []), ...(k === 2 ? ['RR (95% CI); NNT'] : [])], rows: rowsR,
          footnote: 'Data are presented as n (%) of the patients with a value; RR: relative risk; NNT: number needed to treat (1 / risk difference).', comment: sentR.join(' ') || (k > 1 ? 'The proportions reaching the cut-offs did not differ significantly between the groups.' : ''), figures: [], meta: {} }); used.add('responders'); }
 }

    // enrolment over time: patients per month from a date column (step 9)
    if (cfg.timeline && cfg.timeline.col) { const sec = timelineSection(cfg, rows, groups, gl); if (sec) sections.unshift(sec); }
    // missing values of every analysed column, per group
    if (opts.missTable) { const cols = vars.flatMap(v => v.kind === 'repeated' ? v.cols.map(c => [`${plain(v.label)} at ${c.label || cfg.tpLabels[c.tp] || c.tp}`, c.col]) : [[plain(v.label), v.cols[0].col]]);
      const mi = (rs, c) => rs.filter(x => { const y = x[c]; return y === null || y === undefined || String(y).trim() === ''; }).length;
      const missP = c => { const gv = byGroup.map(rs => rs.map(x => { const y = x[c]; return y === null || y === undefined || String(y).trim() === '' ? 'Missing' : 'Present'; })); if (!gv.some(g => g.includes('Missing'))) return '—'; const cr = analyzeCategorical(gv, ['Missing', 'Present'], new Set(), opts); return isFinite(cr.p) ? fmtP(cr.p, alpha) : '—'; };
      const rowsM = cols.map(([l, c]) => [{ t: [l], b: true }, ...byGroup.map(rs => { const m = mi(rs, c); return { t: [`${m} (${fmt(rs.length ? 100 * m / rs.length : 0, 1)}%)`] }; }), ...(k > 1 ? [{ t: [`${mi(rows, c)} (${fmt(rows.length ? 100 * mi(rows, c) / rows.length : 0, 1)}%)`] }, { t: [missP(c)] }] : [])]);
      const worst = cols.map(([l, c]) => [l, mi(rows, c)]).filter(x => x[1] > 0).sort((a2, b2) => b2[1] - a2[1]);
      sections.push({ kind: 'missing', title: 'Missing data of the studied variables', head: ['Variable', ...gl.map((g, i) => `${g} (n=${gN[i]})`), ...(k > 1 ? [`All (n=${rows.length})`, 'P value'] : [])], rows: rowsM,
        footnote: `Number (%) of patients with no value${k > 1 ? '; P value: Chi-square or Fisher’s exact test of missing against present between the groups' : ''}.`, comment: worst.length ? `Missing values were most frequent in ${listJoin(worst.slice(0, 3).map(([l, m]) => `${lowerFirst(l)} (${m} patients, ${fmt(100 * m / rows.length, 1)}%)`))}.` : 'There were no missing values in the studied variables.', figures: [], meta: {} }); }
    // the first table split by a second factor (e.g. sex): the groups compared within each of its categories
    const tfJobs = [...(opts.twoFactor && data.headers.includes(opts.twoFactor) ? [[blocks.find(x => x.kind === 'single'), opts.twoFactor, false]] : []),
      ...blocks.filter(b => b.kind === 'single' && cfg.tableOpts && cfg.tableOpts[b.table] && cfg.tableOpts[b.table].twoFactor && data.headers.includes(cfg.tableOpts[b.table].twoFactor)).map(b => [b, cfg.tableOpts[b.table].twoFactor, true])];
    if (k > 1) tfJobs.forEach(([b0, TF, own]) => { const opts2 = { ...opts, twoFactor: TF }, lv = levelsOf(cfg, rows, TF).slice(0, 4); const sectionsAt = sections.length;
      ((opts) => { if (b0 && lv.length >= 2) { const used2 = new Set(), rowsF = [], fl = plain(columnLabel(cfg, opts.twoFactor));
        b0.vars.filter(v => !(v.cols[0].col === opts.twoFactor)).forEach(v => { const col = v.cols[0].col, per = lv.map(l => byGroup.map(rs => rs.filter(x => toCat(x[opts.twoFactor]) === l)));
          if (v.type === 'numeric') { const rr = per.map(G2 => { const gv = G2.map(rs => rs.map(x => toNum(x[col])).filter(isFinite)); return { gv, a: gv.every(x => x.length >= 2) ? analyzeNumeric(gv, v.dist, used2, opts, v.test) : null }; });
            rowsF.push([{ t: [v.label], b: true }, ...rr.flatMap(q => [...q.gv.map((g2, j) => ({ t: [q.a && g2.length ? (q.a.param ? msd(q.a.desc[j].mean, q.a.desc[j].sd, d) : medIqr(q.a.desc[j], d)) : '—'] })), { t: [q.a ? fmtP(q.a.p, alpha) : '—'] }])]); }
          else { const lvs = levelsOf(cfg, rows, col), two = lvs.length === 2, sh = two ? [lvs.find(l => POSITIVE.test(l)) || lvs[0]] : lvs;
            const rr = per.map(G2 => { const gv = G2.map(rs => rs.map(x => toCat(x[col])).filter(x => x !== null)); return { gv, a: gv.every(x => x.length) ? analyzeCategorical(gv, lvs, used2, opts, null, v.test) : null }; });
            sh.forEach((l, li) => rowsF.push([{ t: [two ? v.label : `${v.label}: ${l}`], b: li === 0 }, ...rr.flatMap(q => [...q.gv.map((g2, j) => ({ t: [q.a ? npc(q.a.table[lvs.indexOf(l)][j], q.a.pct[lvs.indexOf(l)][j], q.a.ns[j]) : '—'] })), { t: [li === 0 && q.a ? fmtP(q.a.p, alpha) : ''] }])])); } });
        sections.push({ kind: 'twofactor', title: `${b0.table} of the studied groups by ${lowerFirst(fl)}`, head: ['', ...lv.flatMap(l => [...gl.map(g => `${l}: ${g}`), `P (${l})`])], rows: rowsF,
          footnote: `The study groups compared within each category of ${lowerFirst(fl)}; mean ± SD, median (IQR) or n (%).`, comment: '', figures: [], meta: {} }); used.add('twoFactor'); } })(opts2);
      // a table's own split goes right after that table
      if (own && sections.length > sectionsAt) { const sec = sections.pop(), at = sections.findIndex(x => x.kind === 'single' && x.title === `${b0.table} of the studied groups`); sections.splice(at >= 0 ? at + 1 : sections.length, 0, sec); } });
    if (opts.assumptions && ASSUME.length && k > 1) {
      const nn = opts.normality === 'ks' ? 'Kolmogorov-Smirnov' : 'Shapiro-Wilk';
      sections.push({ kind: 'assumptions', title: 'Assumption checks of the numeric variables', head: ['Variable', ...gl.map(g => `${nn} P (${g})`), "Levene's P", 'Test used'],
        rows: ASSUME.map(r => [{ t: [plain(r.v.label)], b: true }, ...r.num.sw.map(x => ({ t: [x ? fmtP(x.p, 0.05) : '—'] })), { t: [r.gv.every(g => g.length > 1) ? fmtP(S.levene(r.gv), 0.05) : '—'] }, { t: [TEST_NAME[r.num.test] || r.num.test] }]),
        footnote: `*: P value ≤ 0.05 (normality or equal variances rejected). ${nn} test of normality in each group; Levene's test of equal variances (mean-centred).`, comment: (() => { const nonN = ASSUME.filter(r => r.num.sw.some(x => x && x.p <= 0.05)).map(r => lowerFirst(plain(r.v.label))), lev = ASSUME.filter(r => r.gv.every(g => g.length > 1) && S.levene(r.gv) <= 0.05).map(r => lowerFirst(plain(r.v.label)));
          return `${nonN.length ? `${cap(listJoin(nonN))} ${nonN.length > 1 ? 'were' : 'was'} not normally distributed in at least one group` : 'All numeric variables were normally distributed in every group'}${lev.length ? `, and the variances of ${listJoin(lev)} differed between the groups` : ', and their variances did not differ significantly between the groups'}.`; })(), figures: [], meta: {} });
      used.add('assumptions');
    }
    if (opts.correlation) {
      const sec = correlationSection(vars, rows, cfg, alpha, d);
      if (sec) {
        if (sec.meta.pairs.some(q => q.method === 'pearson')) used.add('pearson');
        if (sec.meta.pairs.some(q => q.method === 'spearman')) used.add('spearman');
        sec.comment = wording(sec.comment);
        sections.push(sec);
      }
    }

    for (const a of cfg.advanced || []) {
      if (a.include === false || (!a.outcome && !['cronbach', 'correlation', 'cochran', 'pca', 'psm', 'lmm', 'fleiss', 'gee', 'weighted', 'kendallw', 'upset', 'alluvial', 'kalpha', 'lca', 'kmeans', 'efa', 'rasch', 'ssize', 'cfa', 'sem', 'invariance', 'mixedapa', 'winratio'].includes(a.type))) continue;
      const needs = {
        linear: () => (a.predictors || []).length, logistic: () => a.positive && (a.predictors || []).length, roc: () => a.positive && ((a.predictors || []).length || (a.catTests || []).length),
        ancova: () => true, survival: () => a.event && a.positive, cox: () => a.event && a.positive && (a.predictors || []).length,
        mcnemar: () => a.second, kappa: () => a.second, agreement: () => a.second, diagnostic: () => a.positive && a.event && a.eventPositive, cronbach: () => true, cochran: () => (a.predictors || []).length >= 2, count: () => (a.predictors || []).length, ordinal: () => (a.predictors || []).length, multinom: () => (a.predictors || []).length,
        methodcomp: () => a.second, pca: () => (a.predictors || []).length >= 3, partial: () => a.second && (a.predictors || []).length, anova2: () => a.second, mediation: () => a.second && a.xvar, psm: () => (a.predictors || []).length, lmm: () => a.rvar, tost: () => a.margin !== undefined && a.margin !== '', mh: () => a.positive && a.second, clogit: () => a.positive && a.second && (a.predictors || []).length,
        correlation: () => [a.outcome, ...(a.predictors || [])].filter(Boolean).length >= 2, paired: () => a.second,
        cif: () => a.event && a.positive && a.competing, tdroc: () => a.event && a.positive && (a.predictors || []).length, quantreg: () => (a.predictors || []).length, fleiss: () => (a.predictors || []).length >= 2,
        rmcorr: () => a.second && a.idcol, crossover: () => a.second && a.seqCol, upset: () => (a.predictors || []).length >= 2, alluvial: () => a.rvar, weighted: () => a.wcol && (a.predictors || []).length, kendallw: () => (a.predictors || []).length >= 2, noninf: () => a.margin !== undefined && a.margin !== '', gee: () => a.rvar, firth: () => a.positive && (a.predictors || []).length, mi: () => (a.predictors || []).length,
        finegray: () => a.event && a.positive && a.competing && (a.predictors || []).length, rmst: () => a.event && a.positive, phcheck: () => a.event && a.positive && (a.predictors || []).length, subgroups: () => (a.predictors || []).length,
        kalpha: () => (a.predictors || []).length >= 2, calib: () => a.positive && (a.probCol || (a.predictors || []).length), multilevel: () => a.idcol, cusum: () => true, funnel: () => true, its: () => a.second && a.cut !== undefined && a.cut !== '', did: () => a.second && a.preVal,
        ipwsurv: () => a.event && a.positive && (a.predictors || []).length, iv: () => a.xvar && a.second, lca: () => (a.predictors || []).length >= 3, kmeans: () => (a.predictors || []).length >= 2, efa: () => (a.predictors || []).length >= 4,
        rasch: () => (a.predictors || []).length >= 3, ssize: () => true, icer: () => a.second, bayeslogit: () => a.positive && (a.predictors || []).length, lasso: () => (a.predictors || []).length >= 2, cfa: () => (a.predictors || []).length >= 3, sem: () => String(a.model || '').includes('~'), invariance: () => (a.predictors || []).length >= 3, gam: () => (a.predictors || []).length, joint: () => a.idcol && a.second && a.stime && a.event,
        mixedapa: () => a.rvar, winratio: () => a.k1, nricat: () => a.cuts, bayesanova: () => true
      };
      if (!needs[a.type] || !needs[a.type]()) continue;
      if (k < 2 && a.type === 'ancova') continue; // ANCOVA compares the study groups
      const G = { gl, groups };
      const make = { roc: rocSection, ancova: ancovaSection, survival: survivalSection, cox: coxSection, mcnemar: mcnemarSection, kappa: kappaSection,
        agreement: agreementSection, diagnostic: diagnosticSection, cronbach: cronbachSection, cochran: cochranSection, count: countSection, ordinal: ordinalSection, multinom: ordinalSection, methodcomp: methodSection, pca: pcaSection, partial: partialSection, anova2: anova2Section, mediation: mediationSection, psm: psmSection, lmm: lmmSection, tost: tostSection, mh: mhSection, clogit: clogitSection, linear: regressionSection, logistic: regressionSection, correlation: advCorrelationSection, paired: pairedSection,
        cif: cifSection, tdroc: tdrocSection, quantreg: quantregSection, fleiss: fleissSection, rmcorr: rmcorrSection, crossover: crossoverSection, upset: upsetSection, alluvial: alluvialSection, weighted: weightedSection, kendallw: kendallWSection, noninf: noninfSection, gee: geeSection, firth: firthSection, mi: miSection,
        finegray: finegraySection, rmst: rmstSection, phcheck: phcheckSection, subgroups: subgroupsSection, kalpha: kalphaSection, calib: calibSection, multilevel: multilevelSection, its: itsSection, cusum: cusumSection, funnel: funnelSection, did: didSection, ipwsurv: ipwsurvSection, iv: ivSection, lca: lcaSection, kmeans: kmeansSection, efa: efaSection, rasch: raschSection, ssize: ssizeSection, icer: icerSection, bayeslogit: bayeslogitSection, lasso: lassoSection, cfa: cfaSection, sem: semSection, invariance: invarianceSection, gam: gamSection, joint: jointSection, mixedapa: mixedApaSection, winratio: winRatioSection, nricat: nriCatSection, bayesanova: bayesAnovaSection }[a.type];
      // patients: all, each study group separately, or one group (not for analyses that compare the groups)
      const compares = ['invariance', 'mixedapa', 'winratio', 'bayesanova', 'joint', 'subgroups', 'rmst', 'did', 'ipwsurv', 'icer', 'ssize', 'ancova', 'survival', 'cif', 'noninf', 'gee', 'weighted', 'mcnemar', 'cochran', 'tost', 'mh', 'anova2', 'psm', 'lmm'].includes(a.type);
      const subsets = compares || !a.subset || a.subset === 'all' ? [{ g: null, rows }]
        : a.subset === 'each' ? groups.map(g => ({ g, rows: rows.filter(r => groupOf(cfg, r) === g) }))
        : groups.includes(a.subset) ? [{ g: a.subset, rows: rows.filter(r => groupOf(cfg, r) === a.subset) }] : [{ g: null, rows }];
      // Kaplan-Meier: the curves by another column, or all patients as one curve
      let cfgA = cfg, GA = G;
      if (a.type === 'survival' && a.kmBy === '__all') { cfgA = { ...cfg, noGroups: true }; GA = { gl: ['All patients'], groups: [ALL_GROUP] }; }
      else if (a.type === 'survival' && a.kmBy && data.headers.includes(a.kmBy)) { const lv = levelsOf(cfg, rows, a.kmBy); if (lv.length >= 2) { cfgA = { ...cfg, noGroups: false, groupCol: a.kmBy }; GA = { gl: [...lv], groups: lv }; } }
      if (Array.isArray(a.gOrder) && a.gOrder.length && GA.groups.length >= 2) { const idx = GA.groups.map((g, i) => i), rank = g => { const r = a.gOrder.indexOf(String(g)); return r < 0 ? 999 : r; };
        idx.sort((i, j) => rank(GA.groups[i]) - rank(GA.groups[j]) || i - j); GA = { gl: idx.map(i => GA.gl[i]), groups: idx.map(i => GA.groups[i]) };
        if (cfgA.groupCol === cfg.groupCol && !cfgA.noGroups) cfgA = { ...cfgA, groupOrder: [...GA.groups, ...(cfgA.groupOrder || []).filter(g => !GA.groups.includes(g))] }; }
      for (const sub of subsets) {
        let made = make(a, cfgA, sub.rows, alpha, d, used, GA);
        if (!made) continue;
        if (window.RocReg && ['roc', 'linear', 'logistic', 'cox'].includes(a.type)) { try { made = window.RocReg.extend(a, cfg, sub.rows, alpha, d, used, [].concat(made), HX); } catch (e) { console.error(e); } }
        // an analysis may add a second table (e.g. the comparison of ROC curves)
        [].concat(made).forEach((sec, si) => {
          if (si === 0 && a.title && a.title.trim()) sec.title = a.title.trim();
          if (sub.g !== null) sec.title += ` in ${cfg.groupLabels[sub.g] || sub.g}`;
          if (a.commentDetail === 'brief' && sec.comment) sec.comment = (sec.comment.match(/^.*?\.(?=\s+[A-Z(]|$)/) || [sec.comment])[0];
          sec.comment = wording(advComment(a, sec.comment || '', si));
          if (a.commentPlace === 'before' || a.commentPlace === 'after') sec.place = a.commentPlace;
          // the figure options of the card (step 8 → 🖼 Figure)
          if (a.figOff) sec.figures = [];
          (sec.figures || []).forEach((f, fi) => { f.advIdx = cfg.advanced.indexOf(a); const sp = f.spec = { ...(f.spec || {}) }, num = x => { const t = parseFloat(String(x ?? '').replace(',', '.')); return isFinite(t) ? t : undefined; };
            if (a.figCaption && a.figCaption.trim()) f.caption = a.figCaption.trim() + ((sec.figures.length > 1 && fi) ? ` (${fi + 1})` : '');
            if (a.figTitle && a.figTitle.trim()) f.fmtTitle = a.figTitle.trim(); if (a.figX && a.figX.trim()) sp.xLabel = a.figX.trim(); if (a.figY && a.figY.trim()) sp.yLabel = a.figY.trim();
            if (num(a.figYMin) !== undefined) sp.yMin = num(a.figYMin); if (num(a.figYMax) !== undefined) sp.yMax = num(a.figYMax);
            if (a.figLegend === 'on') sp.legend = true; if (a.figLegend === 'off') sp.legend = false; if (a.figLabels === 'on') sp.labels = true; if (a.figLabels === 'off') sp.labels = false;
            if (a.figPal) f.pal = a.figPal; if (a.figHalf) f.half = true; });
          sections.push(sec);
        });
      }
    }

    // combined figures: several items in one chart, per group — categorical items (e.g. co-morbidities HTN, DM, IHD): the % of one or all categories of each item,
    // bars grouped by study group (each bar named under it) or by item; numeric items (e.g. age, weight, height): the charts of "Figures by variable", one panel per item or on one axis
    (cfg.combFigs || []).forEach(cf => {
      if (cf.kind === 'rep') { // repeated yes/no items (e.g. symptoms at each visit): the % with Yes at each timepoint, a bar per item
        const reps = (cf.items || []).map(id => cfg.variables.find(v => v.id === id)).filter(v => v && v.kind === 'repeated' && v.type === 'categorical'); if (!reps.length) return;
        const gname0 = gi => k > 1 ? withN([gl[gi]], [gN[gi]])[0] : (gl[0] || 'Patients'), tpl = cfg.tpLabels || {}, tps = [...new Set(reps.flatMap(v => v.cols.filter(c => c.include !== false && data.headers.includes(c.col)).map(c => c.tp)))].filter(t => (cfg.tpInclude || {})[t] !== false);
        const tpOrder = (cfg.tpOrder || []).filter(t => tps.includes(t)), T = tpOrder.length ? [...tpOrder, ...tps.filter(t => !tpOrder.includes(t))] : tps;
        const lvOf = v => { const vals = [...new Set(v.cols.flatMap(c => data.rows.map(r => toCat(r[c.col])).filter(x => x !== null)))], lv = (v.levels || []).map(String).filter(l => vals.includes(l)); return (String(cf.level || '').trim() && vals.find(x => x.toLowerCase() === String(cf.level).trim().toLowerCase())) || lv.find(l => POSITIVE.test(l)) || lv[0] || vals.find(l => POSITIVE.test(l)) || vals[0]; };
        const chartFor = (rs, title) => ({ type: 'bar', percent: true, labels: cf.labels !== false, ...(title ? { title } : {}), categories: T.map(t => tpl[t] || t), yLabel: cf.yLabel || '% of patients',
          series: reps.map(v => { const y = lvOf(v); return { name: plain(v.label), values: T.map(t => { const c = v.cols.find(x => x.tp === t); if (!c) return NaN; const vals = rs.map(r => toCat(r[c.col])).filter(x => x !== null); return vals.length ? +(100 * vals.filter(x => x === y).length / vals.length).toFixed(2) : NaN; }) }; }) });
        const spec = k > 1 ? { type: 'panels', cols: +cf.cols || Math.min(2, k), letters: cf.letters === true, sharedY: true, panels: byGroup.map((rs, gi) => chartFor(rs, gname0(gi))) } : chartFor(byGroup[0] || rows, null);
        const ids = new Set(reps.map(v => v.id)), home = sections.find(sec => sec.vid && ids.has(sec.vid)) || sections[sections.length - 1]; if (!home) return;
        if (cf.hide === true) sections.forEach(sec => { if (sec.figures) sec.figures = sec.figures.filter(f => !ids.has(f.vid)); });
        home.figures = home.figures || []; home.figures.push({ sig: true, vid: 'cf_' + cf.id, comb: true, place: cf.place || 'home', widthCm: +cf.widthCm || undefined, note: '',
          caption: cf.title || `${cf.groupName || listJoin(reps.map(v => lowerFirst(plain(v.label))).map((t, i2) => i2 ? t : t.charAt(0).toUpperCase() + t.slice(1)))} over time${k > 1 ? ' in the studied groups' : ''}`, spec });
        return; }
      const num = cf.kind === 'num', items = (cf.auto && cfg.__groupItems && cfg.__groupItems[cf.group] ? cfg.__groupItems[cf.group] : (cf.items || [])).map(id => cfg.variables.find(v => v.id === id))
        .filter(v => v && v.type === (num ? 'numeric' : 'categorical') && v.cols && v.cols.length === 1 && data.headers.includes(v.cols[0].col));
      if (!items.length || (items.length < 2 && num)) return;
      const resOf = id => { for (const sec of sections) { const r = sec.meta && (sec.meta.res || []).find(x => x.v && x.v.id === id && (num ? x.num : x.cat)); if (r) return r; } return null; };
      const pOf = v => { const r0 = resOf(v.id); return r0 ? (num ? r0.num : r0.cat).p : NaN; };
      const pos = v => data.headers.indexOf(v.cols[0].col), stars = cf.stars !== false && k > 1, sym = FMT.sig || '*', gname = gi => k > 1 ? withN([gl[gi]], [gN[gi]])[0] : (gl[0] || 'Patients');
      const yesLike = l => /^(yes|y|present|positive|pos|1|true)$/i.test(String(l).trim());
      // the order of the items: by size, by the difference between the groups, as in the sheet, or as ticked (the manual order)
      const diffOf = x => { if (x.ds) { const m = x.ds.map(d0 => d0.mean).filter(isFinite); return m.length > 1 ? Math.max(...m) - Math.min(...m) : 0; } const rs0 = x.rows || [x]; return Math.max(...rs0.map(r0 => r0.pct ? Math.max(...r0.pct) - Math.min(...r0.pct) : 0)); };
      const order = list => { if (cf.sort === 'desc') list.sort((x, y) => y.tot - x.tot); else if (cf.sort === 'asc') list.sort((x, y) => x.tot - y.tot); else if (cf.sort === 'master') list.sort((x, y) => x.pos - y.pos); else if (cf.sort === 'diff') list.sort((x, y) => diffOf(y) - diffOf(x)); else if (cf.sort === 'manual') list.sort((x, y) => (cf.items || []).indexOf(x.v.id) - (cf.items || []).indexOf(y.v.id)); return list; };
      let fig;
      if (!num) {
        let rows = [];
        items.forEach(v => { const vals = byGroup.map(rs => rs.map(r => toCat(r[v.cols[0].col])).filter(x => x !== null)), all = [...new Set(vals.flat())];
          const lv0 = [...(v.levels && v.levels.length ? v.levels.map(String) : []), ...all.filter(x => !(v.levels || []).map(String).includes(x))].filter(l => all.includes(l)), lv = cf.zeroYes === 'other' ? lv0 : catLevels(v, all).map(String);
          const yn = lv.length === 2 && lv.some(yesLike), legacy = cf.catMode === 'all' ? 'all' : cf.catMode === 'list' ? 'list' : '';
          let mode = (cf.itemCats || {})[v.id] || legacy || (yn ? 'first' : 'all');
          const want = String(cf.level || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
          const shown = mode === 'all' ? lv : mode === 'first' ? lv.slice(0, 1) : mode === 'list' ? lv.filter(l => want.includes(String(l).toLowerCase())) : lv.filter(l => l === mode);
          (shown.length ? shown : lv.slice(0, 1)).forEach((level, li) => { const n = vals.map(x => x.filter(y => y === level).length), pct = vals.map((x, gi) => x.length ? 100 * n[gi] / x.length : 0);
            rows.push({ v, level, many: shown.length > 1, pct, n, N: vals.map(x => x.length), tot: vals.flat().length ? 100 * n.reduce((a2, b2) => a2 + b2, 0) / vals.flat().length : 0, p: li === 0 ? pOf(v) : NaN, pos: pos(v) + li / 100 }); }); });
        if (!rows.length) return;
        // the items are ordered as units, each keeping its categories together
        { const units = []; rows.forEach(r => { let u = units.find(x => x.v === r.v); if (!u) { u = { v: r.v, rows: [], pos: r.pos, tot: r.tot }; units.push(u); } u.rows.push(r); }); order(units); rows = units.flatMap(u => u.rows); }
        const byG = cf.layout === 'group', blocksOn = byG || cf.type !== 'hbar';
        // the name of each bar: the item for one Yes-like category, "item: category" for one other category; an item with two or more categories
        // shows each category under its bar and the item's name under a bracket below them (on horizontal bars: "item: category")
        rows.forEach(r => { const star = stars && r.p <= alpha ? sym : '';
          r.label = r.many ? (blocksOn ? String(r.level) : `${plain(r.v.label)}: ${r.level}`) : (yesLike(r.level) ? plain(r.v.label) : `${plain(r.v.label)}: ${r.level}`) + star; });
        const blocks = []; if (blocksOn) rows.forEach((r, ri) => { if (!r.many) return; const b = blocks[blocks.length - 1]; if (b && b.v === r.v) b.to = ri; else blocks.push({ v: r.v, from: ri, to: ri, label: plain(r.v.label) + (stars && rows.find(x => x.v === r.v).p <= alpha ? sym : '') }); });
        const bk = blocks.map(({ label, from, to }) => ({ label, from, to }));
        const spec = byG ? { type: 'bar', percent: true, barNames: true, barBlocks: bk, labels: cf.labels !== false, categories: [...Array(Math.max(1, k))].map((_, gi) => gname(gi)), yLabel: cf.yLabel || '% of patients', series: rows.map(r => ({ name: r.label, values: r.pct.map(x => +x.toFixed(2)) })) }
          : { type: cf.type === 'hbar' ? 'hbar' : 'bar', percent: true, labels: cf.labels !== false, catBlocks: bk, categories: rows.map(r => r.label), yLabel: cf.yLabel || '% of patients', series: [...Array(Math.max(1, k))].map((_, gi) => ({ name: gname(gi), values: rows.map(r => +r.pct[gi].toFixed(2)) })) };
        if (byG && cf.type === 'hbar') spec.type = 'bar'; // the two-level labels are drawn on vertical bars
        const ct = cf.ctype || 'bars', gnames = [...Array(Math.max(1, k))].map((_, gi) => gname(gi)), flat = r => r.many ? `${plain(r.v.label)}: ${r.level}` : r.label;
        if (ct === 'heat') Object.assign(spec, { type: 'pheat', rowLabels: rows.map(flat), colLabels: gnames, values: rows.map(r => r.pct.map(x => +x.toFixed(1))), barNames: false, catBlocks: [], barBlocks: [] });
        if (ct === 'dots') Object.keys(spec).forEach(key => delete spec[key]), Object.assign(spec, { type: 'line', noLine: true, percent: true, labels: cf.labels !== false, categories: rows.map(flat), yLabel: cf.yLabel || '% of patients', series: gnames.map((g, gi) => ({ name: g, values: rows.map(r => +r.pct[gi].toFixed(2)) })) });
        if (ct === 'stacked') { const sp = items.map(v => { const lv = (v.levels || []).map(String), vals = byGroup.map(rs => rs.map(r => toCat(r[v.cols[0].col])).filter(x => x !== null)), L2 = [...lv, ...[...new Set(vals.flat())].filter(x => !lv.includes(x))];
            return { type: 'stacked', title: items.length > 1 ? plain(v.label) : null, categories: gnames, yLabel: cf.yLabel || '% of patients', series: L2.map(l => ({ name: l, values: vals.map(x => x.length ? +(100 * x.filter(y => y === l).length / x.length).toFixed(2) : 0) })) }; });
          Object.keys(spec).forEach(key => delete spec[key]); Object.assign(spec, sp.length === 1 ? sp[0] : { type: 'panels', cols: +cf.cols || Math.min(3, sp.length), letters: cf.letters === true, panels: sp }); }
        if (ct === 'upset') { // which items occur together: each combination of the yes/no items (top 12), % of each group
          const yn = items.filter(v => (v.levels || []).length === 2 && (v.levels || []).some(l => yesLike(l))), y = v => (v.levels || []).find(l => yesLike(l));
          const key = r => { const on = yn.filter(v => toCat(r[v.cols[0].col]) === y(v)).map(v => plain(v.label)); return on.length ? on.join(' + ') : 'None'; };
          const cnt = byGroup.map(rs => { const m = {}; rs.forEach(r => { if (yn.every(v => toCat(r[v.cols[0].col]) === null)) return; const kk = key(r); m[kk] = (m[kk] || 0) + 1; }); return m; });
          const tot = {}; cnt.forEach(m => Object.entries(m).forEach(([kk, n2]) => { tot[kk] = (tot[kk] || 0) + n2; }));
          const combos = Object.keys(tot).sort((a, b) => tot[b] - tot[a]).slice(0, 12), Ns = cnt.map(m => Object.values(m).reduce((a, b) => a + b, 0));
          Object.keys(spec).forEach(key2 => delete spec[key2]); Object.assign(spec, { type: 'hbar', percent: true, labels: cf.labels !== false, categories: combos, yLabel: cf.yLabel || '% of patients', series: gnames.map((g, gi) => ({ name: g, values: combos.map(c => Ns[gi] ? +(100 * (cnt[gi][c] || 0) / Ns[gi]).toFixed(2) : 0) })) }); }
        if (ct === 'forest' && k === 2) { // the relative risk (or odds ratio) of each item, the second group against the first
          const eff = cf.effect === 'or' ? 'OR' : 'RR', z = jStat.normal.inv(S.QU(), 0, 1);
          const fr = rows.map(r => { let [a, b] = [r.n[1], r.n[0]], [n1, n0] = [r.N[1], r.N[0]]; let est, se;
            if (eff === 'RR') { if (!a || !b) { a += 0.5; b += 0.5; n1 += 1; n0 += 1; } est = (a / n1) / (b / n0); se = Math.sqrt(1 / a - 1 / n1 + 1 / b - 1 / n0); }
            else { let c = n1 - a, d2 = n0 - b; if (!a || !b || !c || !d2) { a += 0.5; b += 0.5; c += 0.5; d2 += 0.5; } est = (a * d2) / (b * c); se = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d2); }
            const lo = Math.exp(Math.log(est) - z * se), hi = Math.exp(Math.log(est) + z * se); return { label: flat(r).replace(new RegExp(`\\${sym}$`), ''), est, lo, hi, p: r.p, text: `${fmt(est, 2)} (${fmt(lo, 2)} to ${fmt(hi, 2)})` }; });
          Object.keys(spec).forEach(key2 => delete spec[key2]); Object.assign(spec, { type: 'forest', log: true, ref: 1, alpha, xLabel: `${eff} (${gl[1]} vs ${gl[0]}, 95% CI), log scale`, valHead: `${eff} (95% CI)`, rows: fr }); }
        if (cf.sigAbove && k > 1 && spec.type === 'bar' && !byG && Array.isArray(spec.categories) && spec.categories.length === rows.length) Object.assign(spec, { sigCat: rows.map(r => r.p), alpha, sigWhat: 'between the groups' });
        const levels = [...new Set(rows.map(r => r.level))], what = levels.length === 1 && !yesLike(levels[0]) ? ` (${levels[0]})` : '';
        fig = { rows, spec, anySig: rows.some(r => r.p <= alpha), what };
      } else {
        let rows = items.map(v => { const gv = byGroup.map(rs => rs.map(r => toNum(r[v.cols[0].col])).filter(isFinite)), ds = gv.map(x => S.describe(x)), all = S.describe(gv.flat()), r0 = resOf(v.id);
          return { v, gv, ds, tot: all.mean, p: pOf(v), param: r0 && r0.num ? r0.num.param !== false : true, pos: pos(v) }; });
        order(rows);
        const cats = [...Array(Math.max(1, k))].map((_, gi) => gname(gi));
        const sigOf = r => opts.sigMarks && k === 2 && r.p <= alpha ? { sig: [{ i: 0, j: 1, p: r.p }], alpha } : {};
        const chartOf = r => { const c = cf.chart && cf.chart !== 'asVar' ? cf.chart : (r.v.chart && r.v.chart !== 'auto' ? r.v.chart : (r.param && opts.chartStyle !== 'box' ? 'bar' : 'box')); return c === 'hist' || c === 'none' ? 'box' : c; };
        const panel = r => { const ct = chartOf(r), lab = r.v.ylabel || r.v.label, base = { perGroup: true, categories: cats, yLabel: lab, title: (cf.units ? r.v.label : plain(r.v.label)) + (stars && r.p <= alpha ? sym : ''), ...sigOf(r) };
          if (ct === 'violin' || ct === 'rain') return { ...base, type: 'violin', ...(ct === 'rain' ? { rain: true } : {}), points: opts.points, series: [{ name: r.v.label, data: r.gv }] };
          if (ct === 'dotci') return { ...base, type: 'dot', ci: true, series: [{ name: r.v.label, data: r.gv }] };
          if (ct === 'dot') return { ...base, type: 'dot', median: !r.param, series: [{ name: r.v.label, data: r.gv }] };
          if (ct === 'meanci') return { ...base, type: 'line', noLine: true, errKind: 'ci', series: [{ name: r.v.label, values: r.ds.map(x => x.mean), err: r.ds.map(ciHalf) }] };
          if (ct === 'box') return { ...base, type: 'box', points: opts.points, series: [{ name: r.v.label, data: r.gv }] };
          const med = cf.stat === 'median' || (cf.stat !== 'mean' && !r.param && (!cf.chart || cf.chart === 'asVar'));
          return { ...base, type: 'bar', ...(cf.labels !== false ? { labels: true, labelDec: d } : {}), series: [{ name: r.v.label, values: r.ds.map(x => med ? x.median : x.mean), ...(med ? { lo: r.ds.map(x => x.q1), hi: r.ds.map(x => x.q3) } : { err: r.ds.map(x => x.n ? errOf(x) : null) }) }] }; };
        const allBar = rows.every(r => chartOf(r) === 'bar'), med = cf.stat === 'median';
        let spec;
        if ((cf.axes || 'shared') === 'shared' && allBar) spec = { type: cf.type === 'hbar' ? 'hbar' : 'bar', labels: cf.labels !== false, labelDec: d, categories: rows.map(r => plain(r.v.label) + (stars && r.p <= alpha ? sym : '')), yLabel: cf.yLabel || (med ? 'Median' : 'Mean'),
          series: cats.map((g, gi) => med ? { name: g, values: rows.map(r => r.ds[gi].median ?? NaN), lo: rows.map(r => r.ds[gi].q1), hi: rows.map(r => r.ds[gi].q3) } : { name: g, values: rows.map(r => r.ds[gi].mean ?? NaN), err: rows.map(r => r.ds[gi].n ? errOf(r.ds[gi]) : null) }) };
        else spec = { type: 'panels', cols: +cf.cols || Math.min(3, rows.length), letters: cf.letters === true, sharedY: (cf.axes || 'shared') === 'shared' || cf.axes === 'samey', panels: rows.map(panel) };
        if (cf.sigAbove && k > 1 && spec.type === 'bar' && Array.isArray(spec.categories) && spec.categories.length === rows.length) Object.assign(spec, { sigCat: rows.map(r => r.p), alpha, sigWhat: 'between the groups' });
        const kinds = [...new Set(rows.map(chartOf))], how = kinds.length === 1 ? { bar: med ? ' (bars show the median; error bars show the IQR)' : allBar && rows.every(r => r.param || cf.stat === 'mean') ? ` (bars show the mean; error bars show ${{ sem: 'the SEM', ci: 'the 95% CI' }[opts.errorBar] || '±1 SD'})` : '', box: ' (box plots)', violin: ' (violin plots)', rain: ' (raincloud plots)', dot: ' (every patient)', dotci: ' (every patient, mean with 95% CI)', meanci: ' (mean with 95% CI)' }[kinds[0]] || '' : '';
        fig = { rows, spec, anySig: rows.some(r => r.p <= alpha), what: '', how };
      }
      const capList = listJoin(items.map(v => lowerFirst(plain(v.label))).map((t, i2) => i2 ? t : t.charAt(0).toUpperCase() + t.slice(1)));
      const out = { pal: cf.pal || undefined, sig: fig.anySig || k === 1, vid: 'cf_' + (cf.id || items.map(v => v.id).join('_')), comb: true, place: cf.place || 'home', widthCm: +cf.widthCm || undefined,
        caption: (cf.title || `${cf.groupName || capList}${fig.what} of the studied ${k > 1 ? 'groups' : 'patients'}`) + (opts.figNoteParts ? fig.how || '' : ''),
        note: stars && fig.anySig ? `${sym} significant difference between the groups (P ≤ ${alpha}).` : '', spec: fig.spec };
      // the figure goes with the table of its first item (other places are set by the app); the items' own figures are left out (unless asked to keep them)
      const ids = new Set(items.map(v => v.id)), home = sections.find(sec => (sec.meta && ((sec.meta.res || []).some(x => x.v && ids.has(x.v.id)) || (sec.meta.rawVars || []).some(x => ids.has(x)))) || (sec.figures || []).some(f => ids.has(f.vid))) || sections[sections.length - 1];
      if (!home) return;
      const at = (home.figures || []).findIndex(f => ids.has(f.vid));
      if (cf.hide !== false) sections.forEach(sec => { if (sec.figures) sec.figures = sec.figures.filter(f => !ids.has(f.vid)); });
      home.figures = home.figures || []; home.figures.splice(at < 0 ? home.figures.length : Math.min(at, home.figures.length), 0, out);
    });
    // repeated measures: also each study group on its own (the change over time within the group), right after the comparison of the groups
    if (opts.rmEachGroup && k > 1 && !cfg._sub) {
      cfg.variables.filter(v => v.include && v.kind === 'repeated').forEach(v => {
        const at = sections.map((sec, i) => [sec, i]).filter(([sec]) => sec.kind === 'repeated' && (sec.vid === v.id || (sec.figures || []).some(f => f.vid === v.id) || sec.title.startsWith(v.label))).map(x => x[1]).pop(); if (at === undefined) return;
        const extra = [];
        groups.forEach((g, gi) => { let sub = null;
          try { sub = run(data, { ...cfg, _sub: true, groupInclude: Object.fromEntries(cfg.groupOrder.map(x => [x, x === g])), variables: [{ ...v, include: true }], advanced: [], consort: null, timeline: null, options: { ...cfg.options, rmEachGroup: false, correlation: false, summary: false } }); } catch (e) { sub = null; }
          (sub ? sub.sections : []).filter(sec => sec.kind === 'repeated').forEach(sec => { const inG = t => String(t || '').replace(/\s+of the studied (patients|groups)/g, '').replace(/\s+in the studied patients/g, '');
            extra.push({ ...sec, title: `${inG(sec.title)} in ${gl[gi]}`, comment: sec.comment ? `In ${gl[gi]}, ` + (/^[A-Z][a-z]/.test(sec.comment) && !/^[A-Z][a-z]+\s*\(/.test(sec.comment) && !sec.comment.startsWith(v.label) ? sec.comment.charAt(0).toLowerCase() + sec.comment.slice(1) : sec.comment) : sec.comment,
              figures: (sec.figures || []).map(f => ({ ...f, caption: `${inG(f.caption)} in ${gl[gi]}` })), eachGroup: gl[gi] }); }); });
        sections.splice(opts.rmEachPlace === 'before' ? at : at + 1, 0, ...extra); });
    }
    // raw data with each table: one row per patient, then the summary of each column per group and its P value from the table.
    // numeric columns: mean and SD and / or median and IQR; categorical columns: n (%) of each category. After each table, or all at the end.
    if (opts.rawData && !cfg._sub) {
      const idCol = cfg.idCols && cfg.idCols[0] && data.headers.includes(cfg.idCols[0]) ? cfg.idCols[0] : '';
      const what = opts.rawWhat || 'both', place = opts.rawPlace || 'after', stat = opts.rawStats || 'auto', showP = opts.rawP !== false;
      const txt = c => [].concat(c && c.t !== undefined ? c.t : c ?? '').join(' ');
      const cellAt = (row, col) => { let x = 0; for (const c of row) { if (x === col) return c; x += c.span || 1; if (x > col) return null; } return null; };
      const pOf = sec => { let x = 0, at = -1; sec.head.forEach(h => { if (at < 0 && /^P\b|^P value/i.test(txt(h)) && !/trend|adjusted|stratified|cluster/i.test(txt(h))) at = x; x += h.span || 1; });
        const m = {}; if (at >= 0) sec.rows.forEach(r => { const lab = txt(r[0]).trim(); if (!lab || m[lab] !== undefined) return; const c = cellAt(r, at); if (c) m[lab] = txt(c); }); return m; };
      const lcTitle = t => /^[A-Z][a-z]+(\s|$)/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
      const f2 = x => isFinite(x) ? fmt(x, d) : '', pc = (n, N) => N ? fmt(100 * n / N, FMT.pct ?? 1) : '0';
      const out = [], tail = [];
      // one raw table: cols = [{ col, label, v }], cat = categorical columns, within = patients with every column (within-group repeated tests)
      const rawTable = (sec, cols, cat, within, gIdx, param, part) => {
        const pm = showP ? pOf(sec) : {}, many = gIdx.length > 1, trows = [], stats = [];
        const has = (r, c) => cat ? toCat(r[c.col]) !== null : isFinite(toNum(r[c.col]));
        const head = [...(many ? [{ t: 'Group' }] : []), { t: idCol ? idCol : 'No.' }, ...cols.map(c => ({ t: c.label }))];
        gIdx.forEach(gi => { let rs = byGroup[gi]; if (within) rs = rs.filter(r => cols.every(c => has(r, c)));
          rs.forEach((r, i) => trows.push([...(many && i === 0 ? [{ t: [gl[gi]], b: true, rs: rs.length }] : []), { t: [String(idCol ? r[idCol] ?? '' : i + 1)], b: true }, ...cols.map(c => ({ t: [has(r, c) ? String(cat ? toCat(r[c.col]) : r[c.col]) : ''] }))]));
          stats.push([gi, rs]); });
        let foot;
        if (cat) {
          const levelsOf = c => { const seen = [...new Set(gIdx.flatMap(gi => byGroup[gi].map(r => toCat(r[c.col])).filter(x => x !== null)))], lv = (c.v && c.v.levels || []).filter(l => seen.includes(l)); return [...lv, ...seen.filter(x => !lv.includes(x)).sort()]; };
          const lvs = cols.map(levelsOf);
          stats.forEach(([gi, rs]) => trows.push([...(many ? [{ t: [gl[gi]], b: true }] : []), { t: ['n (%)'], b: true },
            ...cols.map((c, j) => { const vals = rs.map(r => toCat(r[c.col])).filter(x => x !== null); return { t: lvs[j].map(l => { const n = vals.filter(x => x === l).length; return `${l}: ${n} (${pc(n, vals.length)}%)`; }), left: true }; })]));
          foot = 'number (%) of each category in each column (patients with a value)';
        } else {
          const rowP = c => { const rr = sec.rows.find(r => txt(r[0]).trim() === c.label), rt = rr ? rr.map(txt).join(' ') : '', num = (((sec.meta || {}).res || []).find(r => r.v && r.v.label === c.label) || {}).num;
            return num ? num.param !== false && !/IQR/.test(rt) : rt ? /±/.test(rt) : true; };
          const usePm = c => stat === 'meansd' ? true : stat === 'mediqr' ? false : param !== null ? param : rowP(c), mixed = stat === 'auto' && cols.some(usePm) && !cols.every(usePm);
          const num = (rs, c) => rs.map(r => toNum(r[c.col])).filter(isFinite);
          const iqr = x => `${f2(S.quantile(x, 0.25))} - ${f2(S.quantile(x, 0.75))}`;
          const spec = stat === 'both' ? [['Mean', x => x.length ? f2(S.mean(x)) : ''], ['SD', x => x.length > 1 ? f2(S.sd(x)) : ''], ['Median', x => x.length ? f2(S.median(x)) : ''], ['IQR', x => x.length > 1 ? iqr(x) : '']]
            : [[cols.every(usePm) ? 'Mean' : cols.some(usePm) ? 'Mean / median' : 'Median', (x, c) => x.length ? f2(usePm(c) ? S.mean(x) : S.median(x)) + (mixed && !usePm(c) ? ' (median)' : '') : ''],
              [cols.every(usePm) ? 'SD' : cols.some(usePm) ? 'SD / IQR' : 'IQR', (x, c) => x.length > 1 ? (usePm(c) ? f2(S.sd(x)) : iqr(x) + (mixed ? ' (IQR)' : '')) : '']];
          stats.forEach(([gi, rs]) => spec.forEach(([lab, f], si) => trows.push([...(many && si === 0 ? [{ t: [gl[gi]], b: true, rs: spec.length }] : []), { t: [lab], b: true }, ...cols.map(c => ({ t: [f(num(rs, c), c)] }))])));
          foot = stat === 'both' ? 'mean, standard deviation (SD), median and interquartile range (IQR)' : cols.every(usePm) ? 'mean and standard deviation (SD)' : cols.some(usePm) ? 'mean and SD of normally distributed data, median and interquartile range (IQR) otherwise' : 'median and interquartile range (IQR)';
        }
        const anyP = cols.some(c => pm[c.label] !== undefined && pm[c.label] !== '');
        if (anyP) trows.push([{ t: ['P value'], b: true, ...(many ? { span: 2 } : {}) }, ...cols.map(c => ({ t: [pm[c.label] ?? ''], b: /\*/.test(pm[c.label] || '') }))]);
        return { kind: 'raw', title: `Raw data of ${lcTitle(sec.title)}${part ? ` (${part})` : ''}`, head, rows: trows,
          footnote: `Each row is one patient${within && sec.kind === 'repeated' ? ' with values at every timepoint' : ''}; ${cat ? foot : foot + ' of each column'}${anyP ? '; P values as in the table above' : ''}.`,
          comment: '', figures: [], raw: true, ofTitle: sec.title };
      };
      sections.forEach(sec => { out.push(sec); const made = [];
        if (sec.kind === 'repeated' && sec.vid) { const v = cfg.variables.find(x => x.id === sec.vid) || vars.find(x => x.id === sec.vid); if (!v) return;
          const cat = v.type === 'categorical'; if (cat ? what === 'num' : what === 'cat') return;
          const labs = new Map(sec.rows.map(r => [txt(r[0]).trim().toLowerCase(), txt(r[0]).trim()])), tpl = cfg.tpLabels || {};
          const cs = v.cols.map(c => { const hit = [tpl[c.tp], c.label, c.tp].find(l => l && labs.has(String(l).trim().toLowerCase())); return { col: c.col, v, label: hit ? labs.get(String(hit).trim().toLowerCase()) : tpl[c.tp] || c.label || c.tp || c.col, hit: !!hit }; });
          let cols = cs.filter(c => c.hit); if (!cols.length) cols = cs;
          const within = !!sec.eachGroup || k === 1 || /vs |Change from/.test(sec.head.map(txt).join(' ')), gIdx = sec.eachGroup ? [gl.indexOf(sec.eachGroup)] : groups.map((g, i) => i);
          if (gIdx.some(i => i < 0)) return;
          made.push(rawTable(sec, cols, cat, within, gIdx, cat ? null : sec.meta && sec.meta.param !== false && !/IQR/.test(JSON.stringify(sec.head)), '')); }
        else if (sec.kind === 'single' && sec.meta && sec.meta.res) {
          const vl = (sec.meta.rawVars ? sec.meta.rawVars.map(id => vars.find(x => x.id === id)) : sec.meta.res.map(r => r.v)).filter(v => v && v.cols && v.cols.length === 1);
          const numC = what === 'cat' ? [] : vl.filter(v => v.type === 'numeric').map(v => ({ col: v.cols[0].col, label: v.label, v }));
          const catC = what === 'num' ? [] : vl.filter(v => v.type === 'categorical').map(v => ({ col: v.cols[0].col, label: v.label, v }));
          const gIdx = groups.map((g, i) => i), both = numC.length && catC.length;
          if (numC.length) made.push(rawTable(sec, numC, false, false, gIdx, null, both ? 'numeric variables' : ''));
          if (catC.length) made.push(rawTable(sec, catC, true, false, gIdx, null, both ? 'categorical variables' : '')); }
        (place === 'end' ? tail : out).push(...made);
      });
      sections.splice(0, sections.length, ...out, ...tail);
    }
    // which figures go in the report: all, only those of significant results, or none
    if (opts.figures === 'none') sections.forEach(s => { s.figures = []; });
    else if (opts.figures === 'sig') sections.forEach(s => { s.figures = s.figures.filter(f => f.sig !== false); });

    // table headings and footnotes follow the chosen P value heading and significance mark
    sections.forEach(sec => {
      if (opts.pHead && opts.pHead !== 'P value') sec.head = sec.head.map(h => h === 'P value' ? opts.pHead : h && h.t === 'P value' ? { ...h, t: opts.pHead } : h);
      if (opts.boldSig) boldSigP(sec, opts.pHead || 'P value', alpha);
      if (opts.shadeSig) shadeSigRows(sec, opts.pHead || 'P value', alpha);
      if (FMT.sig !== '*') sec.footnote = FMT.sig ? sec.footnote.replace(/^\*: Significant/, FMT.sig + ': Significant') : sec.footnote.replace(/^\*: Significant as P value ≤ [\d.]+(, )?/, '').replace(/^\.$/, '');
    });
    // one sentence for each item group of a table: its most frequent item and the items that differ between the groups
    if (cfg.groupComment !== false) sections.forEach(sec => {
      if (sec.kind !== 'single' || !sec.meta || !(sec.meta.res || sec.meta.rawVars)) return;
      const inSec = new Set([...(sec.meta.res || []).map(r => r.v && r.v.id), ...(sec.meta.rawVars || [])]), byName = {};
      cfg.variables.filter(v => v.group && !v.derived && v.include !== false && inSec.has(v.id) && yesLevelOf(v) !== null).forEach(v => { (byName[v.group] = byName[v.group] || []).push(v); });
      const add = Object.entries(byName).filter(([, vs]) => vs.length >= 2).map(([name, vs]) => {
        const pc = vs.map(v => { const vals = rows.map(r => toCat(r[v.cols[0].col])).filter(x => x !== null); return { v, p: vals.length ? 100 * vals.filter(x => x === yesLevelOf(v)).length / vals.length : 0 }; }).sort((a, b) => b.p - a.p);
        const sig = k > 1 ? vs.filter(v => { const r = (sec.meta.res || []).find(x => x.v && x.v.id === v.id); return r && r.cat && r.cat.p <= alpha; }) : [];
        const one = singularOf(name), top = pc[0];
        return `The most frequent ${one} was ${lowerFirst(plain(top.v.label))} (${fmt(top.p, 1)}%)${k > 1 ? (sig.length ? `; ${listJoin(sig.map(v => lowerFirst(plain(v.label))))} differed significantly between the groups` : `; no ${one} differed significantly between the groups`) : ''}.`; });
      if (add.length) sec.comment = [sec.comment, ...add].filter(Boolean).join(' ');
    });
    // C3, C4, C1: for each table (its own settings in cfg.tableOpts, else the step 6 options): the groups with the highest and lowest mean,
    // the values against a normal range given in step 2, and the length of the comment
    { const TO = cfg.tableOpts || {}, optOf = (sec, key) => { const t = Object.keys(TO).find(n => sec.title && sec.title.startsWith(n + ' of the studied')); const x = t ? (TO[t] || {})[key] : undefined; return x === undefined || x === '' ? opts[key] : x; };
      const dx = opts.decimals ?? 1, meanOf = (rs, col) => { const a = rs.map(r => toNum(r[col])).filter(isFinite); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN; };
      sections.forEach(sec => { if (sec.kind !== 'single' || !sec.meta) return;
        const nums = [...(sec.meta.res || []).filter(x => x.v && x.num).map(x => ({ v: x.v, p: x.num.p })), ...(sec.meta.rawVars || []).map(id => ({ v: cfg.variables.find(v => v.id === id), p: NaN })).filter(x => x.v)];
        const add = [], ex = optOf(sec, 'extremeGroup');
        if (ex && ex !== '0' && k > 1) nums.forEach(({ v, p }) => { if (ex === 'sig' && !(p <= alpha)) return; const m = byGroup.map(rs => meanOf(rs, v.cols[0].col)); if (!m.every(isFinite)) return;
          const hi = m.indexOf(Math.max(...m)), lo = m.indexOf(Math.min(...m)), lab = lowerFirst(plain(v.label)); if (hi === lo) return;
          add.push(k === 2 ? `The mean ${lab} was higher in ${gl[hi]} (${fmt(m[hi], dx)}) than in ${gl[lo]} (${fmt(m[lo], dx)}).` : `The highest mean ${lab} was in ${gl[hi]} (${fmt(m[hi], dx)}) and the lowest in ${gl[lo]} (${fmt(m[lo], dx)}).`); });
        if (!['0', 0, false].includes(optOf(sec, 'normalCompare'))) nums.forEach(({ v }) => { const lo = parseFloat(v.normLo), hi = parseFloat(v.normHi); if (!isFinite(lo) && !isFinite(hi)) return;
          const col = v.cols[0].col, all = rows.map(r => toNum(r[col])).filter(isFinite); if (!all.length) return; const lab = lowerFirst(plain(v.label)), u = v.unit ? ' ' + v.unit : '';
          const range = isFinite(lo) && isFinite(hi) ? `${fmt(lo, dx)}–${fmt(hi, dx)}${u}` : isFinite(lo) ? `≥ ${fmt(lo, dx)}${u}` : `≤ ${fmt(hi, dx)}${u}`;
          const pa = isFinite(hi) ? 100 * all.filter(x => x > hi).length / all.length : 0, pb = isFinite(lo) ? 100 * all.filter(x => x < lo).length / all.length : 0;
          const where = m => isFinite(hi) && m > hi ? 'above' : isFinite(lo) && m < lo ? 'below' : 'within';
          const ms = (k > 1 ? byGroup : [rows]).map(rs => meanOf(rs, col)), w = ms.map(where);
          const meanTxt = k > 1 ? (w.every(x => x === w[0]) ? `the mean was ${w[0]} it in all the groups` : `the mean was ${listJoin(ms.map((m, g) => `${w[g]} it in ${gl[g]} (${fmt(m, dx)})`))}`) : `the mean (${fmt(ms[0], dx)}) was ${w[0]} it`;
          const out = [pa ? `${fmt(pa, 1)}% of the patients were above it` : '', pb ? `${fmt(pb, 1)}% below it` : ''].filter(Boolean);
          add.push(`Against the normal range of ${lab} (${range}), ${meanTxt}${out.length ? `; ${listJoin(out)}` : '; all the patients were within it'}.`); });
        if (add.length) sec.comment = [sec.comment, ...add].filter(Boolean).join(' ');
        const len = optOf(sec, 'comLen'); if (len === 'short' || len === 'medium') { const ss = sentencesOf(sec.comment); if (ss.length) sec.comment = ss.slice(0, len === 'short' ? 2 : 4).join(' ').trim(); } }); }
    // item groups (step 2, e.g. Co-morbidities: HTN, DM, COPD): in each table the items of a group come together, the group's name in the first column
    // (one cell over all its rows) and each item in the second column; an item with several rows (categories, or mean and range) gets "item: row"
    if (cfg.groupHeadings !== false) sections.forEach(sec => {
      if (sec.kind !== 'single' || !sec.rows.length || !sec.head.length) return;
      const grpOf = new Map(cfg.variables.filter(v => v.group).map(v => [v.label, v.group])); if (!grpOf.size) return;
      const txt = c => [].concat(c && c.t !== undefined ? c.t : c ?? '').join(' ').trim();
      const blocks = []; let left = 0;
      sec.rows.forEach(r => { if (left > 0) { blocks[blocks.length - 1].rows.push(r); left--; return; } blocks.push({ g: grpOf.get(txt(r[0])) || null, rows: [r] }); left = Math.max(0, ...r.map(c => (c.rs || 1) - 1)); });
      const cnt = {}; blocks.forEach(b => { if (b.g) cnt[b.g] = (cnt[b.g] || 0) + 1; });
      if (!Object.values(cnt).some(n => n >= 2)) return;
      // A2: or a heading row with the group's name across the table, its items indented under it
      if (cfg.groupLayout === 'indent') { const W = sec.head.reduce((t, h) => t + ((typeof h === 'object' && h.span) || 1), 0), out = [], done = new Set();
        blocks.forEach(b => { if (!b.g || cnt[b.g] < 2) { out.push(...b.rows); return; } if (done.has(b.g)) return; done.add(b.g); out.push([{ t: [b.g], b: true, span: W, left: true, grp: true }]);
          blocks.filter(x => x.g === b.g).forEach(x => x.rows.forEach((r, ri) => { out.push(ri === 0 ? [{ ...r[0], t: ['\u2003' + txt(r[0])], ind: true, left: true }, ...r.slice(1)] : r); })); });
        sec.rows = out; return; }
      // two label columns are needed (the group, then the item): a table with one gets a second
      const h0 = typeof sec.head[0] === 'object' ? sec.head[0] : { t: sec.head[0] }, L = h0.span || 1;
      if (L === 1) { sec.head = [{ ...h0, span: 2 }, ...sec.head.slice(1)]; blocks.forEach(b => b.rows.forEach((r, ri) => { if (ri === 0) r[0] = { ...r[0], span: (r[0].span || 1) + 1 }; })); }
      // the rows of one item, with the item in the second column
      const itemRows = b => { const r0 = b.rows[0], c0 = r0[0], lab = txt(c0);
        if ((c0.span || 1) >= 2 && b.rows.length === 1) return [[{ ...c0, span: 1, rs: undefined, left: true }, ...r0.slice(1)]];
        return b.rows.map((r, ri) => { const cat = ri === 0 ? r[1] : r[0], rest = ri === 0 ? r.slice(2) : r.slice(1);
          return [{ ...cat, t: [`${lab}: ${txt(cat)}`], b: c0.b, rs: undefined, span: undefined, left: true }, ...rest]; }); };
      const out = [], done = new Set();
      blocks.forEach(b => { if (!b.g || cnt[b.g] < 2) { out.push(...b.rows); return; } if (done.has(b.g)) return; done.add(b.g);
        const rows = blocks.filter(x => x.g === b.g).flatMap(itemRows);
        rows[0] = [{ t: [b.g], b: true, rs: rows.length, grp: true, left: true }, ...rows[0]]; out.push(...rows); });
      sec.rows = out;
    });
    return { sections, used, groups: gl, gN, k, methods: (opts.methodsDetail === 'concise' ? methodsConcise(used, k, cfg) : methodsText(used, k, cfg)) + (filterText(cfg) ? (hasCond(cfg) ? ` The analysis included only patients with ${filterText(cfg)}.` : ` For this analysis, ${filterText(cfg)}.`) : ''), intro: numWords9(opts.flowDetail === 'concise' ? introConcise(cfg, gl) : introText(cfg, gl, gN)), groupIntro: groupIntroText(cfg, groups, gl, gN), flowCaption: flowCaption(cfg),
      summary: opts.summary ? keyFindings(sections) : '' };
  }

  // paired comparison of two numeric measurements of the same patients (before / after, method A / B)
  function pairedSection(a, cfg, rows, alpha, d, used) {
    if (!a.second) return null;
    const l1 = columnLabel(cfg, a.outcome), l2 = columnLabel(cfg, a.second);
    const rs = rows.filter(r => isFinite(toNum(r[a.outcome])) && isFinite(toNum(r[a.second])));
    if (rs.length < 3) return null;
    const x = rs.map(r => toNum(r[a.outcome])), y = rs.map(r => toNum(r[a.second])), dif = y.map((v, i) => v - x[i]);
    const nt = normality(dif), param = a.test === 'param' ? true : a.test === 'nonparam' ? false : !nt || nt.p > 0.05;
    const t = S.pairedT(y, x), w = S.wilcoxonSigned(y, x), res = param ? t : w, p = res.p;
    used.add(param ? 'pairedt' : 'wilcoxon'); used.add('pairedAdv');
    const dx = S.describe(x), dy = S.describe(y), dd = S.describe(dif), val = q => param ? msd(q.mean, q.sd, d) : medIqr(q, d);
    const tn = param ? 'Paired t-test' : 'Wilcoxon signed-rank test';
    const head = ['', param ? meanSdName() : 'Median (IQR)', 'P value'];
    const trows = [[{ t: [l1], b: true }, { t: [val(dx)] }, { t: [fmtP(p, alpha)], rs: 3 }], [{ t: [l2], b: true }, { t: [val(dy)] }],
      [{ t: [`Difference (${plain(l2)} − ${plain(l1)})`], b: true }, { t: param ? [msd(dd.mean, dd.sd, d), `95% CI ${fmt(t.lo, d)} to ${fmt(t.hi, d)}`] : [medIqr(dd, d)] }]];
    // effect size: Cohen's dz (mean difference / SD of differences) or r = |z| / √n
    const eff = param ? `Cohen's dz = ${fmt(Math.abs(dd.mean) / dd.sd, 2)}` : `r = ${fmt(Math.abs(w.z) / Math.sqrt(rs.length), 2)}`;
    const dir = (param ? dd.mean : dd.median) < 0 ? 'lower' : 'higher';
    const sent = [p <= alpha ? `${cap(plain(l2))} was significantly ${dir} than ${lowerFirst(plain(l1))} (${val(dy)} vs ${val(dx)}; ${tn}, P value ${pTxt(p)}; ${eff}).`
      : `${cap(plain(l2))} and ${lowerFirst(plain(l1))} were insignificantly different (${val(dy)} vs ${val(dx)}; ${tn}, P value ${pTxt(p)}).`];
    const f = [...(p <= alpha ? [`*: Significant as P value ≤ ${alpha}`] : []), `n = ${rs.length} patients with both values`, `P value: ${tn}${a.test === 'auto' || !a.test ? ` (differences ${param ? 'normally' : 'not normally'} distributed)` : ''}`,
      `Other test: ${param ? `Wilcoxon signed-rank P ${pTxt(w.p)}` : `paired t-test P ${pTxt(t.p)}`}`, eff];
    const figures = a.figure === 'none' ? [] : [{ sig: p <= alpha, caption: `${plain(l1)} and ${lowerFirst(plain(l2))} of each patient`,
      spec: { type: 'line', categories: [plain(l1), plain(l2)], yLabel: a.ylabel || plain(l1), legend: false, individual: [x.map((v, i) => [v, y[i]])], ...(a.figure === 'slope' ? { dirColor: true } : {}),
        errKind: 'sd', series: [{ name: 'Mean', values: param ? [dx.mean, dy.mean] : [dx.median, dy.median], err: param ? [dx.sd, dy.sd] : [null, null], lo: param ? null : [dx.q1, dy.q1], hi: param ? null : [dx.q3, dy.q3] }] } }];
    return { kind: 'paired', title: `${plain(l1)} versus ${lowerFirst(plain(l2))} (paired comparison)`, head, rows: trows, footnote: f.join(', ') + '.', comment: sent.join(' '), figures, meta: { t, w } };
  }
  // correlation as an advanced analysis: chosen columns, optionally one main variable against the others
  function advCorrelationSection(a, cfg, rows, alpha, d, used) {
    // a categorical column (yes/no, ordinal grades, sex …) is coded 1, 2, 3 … in the order of its categories and correlated by Spearman's rank correlation
    const catOf = c => { if (isNumberColumn(rows, c)) return null; const vals = [...new Set(rows.map(r => toCat(r[c])).filter(x => x !== null))]; if (vals.length < 2) return undefined;
      const v = cfg.variables.find(x => x.type === 'categorical' && x.cols.some(cc => cc.col === c)), lv = v ? catLevels(v, vals).map(String).filter(l => vals.includes(l)) : [];
      const L = [...lv, ...vals.filter(x => !lv.includes(x)).sort((x, y) => x.localeCompare(y, undefined, { numeric: true }))];
      return L.length === 2 && POSITIVE.test(L[0].trim()) && !POSITIVE.test(L[1].trim()) ? [L[1], L[0]] : L; }; // yes/no: No = 1, Yes = 2
    const cols = [...new Set([a.outcome, ...(a.predictors || [])].filter(Boolean))].filter(c => catOf(c) !== undefined);
    if (cols.length < 2) return null;
    const items = cols.map(c => { const lv = catOf(c); return lv ? { label: columnLabel(cfg, c), cat: lv, vals: rows.map(r => { const x = toCat(r[c]); return x === null ? NaN : lv.indexOf(x) + 1; }) } : { label: columnLabel(cfg, c), vals: rows.map(r => toNum(r[c])) }; });
    const target = !!a.outcome && cols[0] === a.outcome;
    const title = target ? `Correlation of ${lowerFirst(plain(items[0].label))} with the studied variables (n=${rows.length})` : `Correlation between the studied variables (n=${rows.length})`;
    const sec = corrTable(items, rows, cfg, alpha, d, { method: ['pearson', 'spearman', 'kendall'].includes(a.method) ? a.method : 'auto', layout: a.layout, target, scatter: a.scatter || 'all', ci: !!a.ci, detail: a.commentDetail, figWhich: a.figWhich,
      fig: { fit: a.figFit, pt: a.figPt, note: a.figNote, byGroup: !!a.figGroup, zero: !!a.figZero, heat: !!a.figHeat } }, title);
    if (sec.meta.pairs.some(q => q.method === 'pearson')) used.add('pearson');
    if (sec.meta.pairs.some(q => q.method === 'spearman')) used.add('spearman');
    if (sec.meta.pairs.some(q => q.method === 'kendall')) used.add('kendall');
    return sec;
  }
  // bold significant P values in the P value column (row spans followed as in the Word table)
  // shade every row of a significant result (its P value cell and the rows it spans)
  function shadeSigRows(sec, pHead, alpha) {
    let col = 0, pc = -1;
    sec.head.forEach(h => { const t = typeof h === 'string' ? h : h && h.t; if (pc < 0 && t === pHead) pc = col; col += (h && h.span) || 1; });
    if (pc < 0) return;
    const occ = [], mark = new Set();
    sec.rows.forEach((r, ri) => {
      let c = 0;
      for (const cell of r) {
        while (occ[ri] && occ[ri][c]) c++;
        if (c === pc) {
          const m = String((cell.t || [])[0] || '').match(/^(<\s?)?(\d*[.·]\d+)/);
          if (m && (m[1] || parseFloat(m[2].replace('·', '.')) <= alpha)) for (let q = 0; q < (cell.rs || 1); q++) mark.add(ri + q);
        }
        if (cell.rs > 1) for (let q = 1; q < cell.rs; q++) { occ[ri + q] = occ[ri + q] || []; for (let s2 = 0; s2 < (cell.span || 1); s2++) occ[ri + q][c + s2] = true; }
        c += cell.span || 1;
      }
    });
    // a cell spanning rows is shaded when its first row is
    sec.rows.forEach((r, ri) => { if (mark.has(ri)) r.forEach(cell => { cell.hl = true; }); });
  }
  function boldSigP(sec, pHead, alpha) {
    let col = 0, pc = -1;
    sec.head.forEach(h => { const t = typeof h === 'string' ? h : h && h.t; if (pc < 0 && t === pHead) pc = col; col += (h && h.span) || 1; });
    if (pc < 0) return;
    const occ = [];
    sec.rows.forEach((r, ri) => {
      let c = 0;
      for (const cell of r) {
        while (occ[ri] && occ[ri][c]) c++;
        if (c === pc) {
          const m = String((cell.t || [])[0] || '').match(/^(<\s?)?(\d*[.·]\d+)/);
          if (m && (m[1] || parseFloat(m[2].replace('·', '.')) <= alpha)) cell.b = true;
        }
        if (cell.rs > 1) for (let q = 1; q < cell.rs; q++) { occ[ri + q] = occ[ri + q] || []; for (let s = 0; s < (cell.span || 1); s++) occ[ri + q][c + s] = true; }
        c += cell.span || 1;
      }
    });
  }

  // Correlation table across all analysed patients: single numeric variables and each repeated outcome at its last timepoint
  const MAX_SCATTER = 4;
  function correlationSection(vars, rows, cfg, alpha, d) {
    const items = [];
    for (const v of vars) {
      if (v.type !== 'numeric') continue;
      const c = v.kind === 'repeated' ? v.cols[v.cols.length - 1] : v.cols[0];
      const label = v.kind === 'repeated' ? `${plain(v.label)} at ${c.label || cfg.tpLabels[c.tp] || c.tp}` : v.label;
      items.push({ label, vals: rows.map(r => toNum(r[c.col])) });
    }
    if (items.length < 2) return null;
    const o = cfg.options || {};
    return corrTable(items, rows, cfg, alpha, d, { scatter: o.corrN || 'all', figWhich: o.corrWhich, fig: { fit: o.corrFit, pt: o.corrPt, note: o.corrNote, byGroup: !!o.corrGroup, zero: !!o.corrZero, heat: !!o.corrHeat } }, `Correlation between the studied variables in all patients (n=${rows.length})`);
  }
  // o: method (auto / pearson / spearman), layout (auto / matrix / pairs), target (item 0 against the others), scatter (number of scatter plots), ci
  function corrTable(items, rows, cfg, alpha, d, o, title) {
    const pr = analyzeCorrelation(items, alpha, o.method || 'auto', !!o.target);
    const m = items.length, get = (i, j) => pr.find(q => (q.i === i && q.j === j) || (q.i === j && q.j === i));
    const coef = q => `${q.method === 'pearson' ? 'r' : q.method === 'kendall' ? 'τb' : 'rs'} = ${fmt(q.r, 2)}`;
    const ciTxt = q => isFinite(q.lo) ? `${fmt(q.lo, 2)} to ${fmt(q.hi, 2)}` : '—';
    let head, trows;
    if (o.target) {
      head = ['Variable', 'n', 'Coefficient', ...(o.ci ? ['95% CI'] : []), 'P value'];
      trows = pr.map(q => [{ t: [items[q.j].label], b: true }, { t: [String(q.n)] }, { t: [coef(q)] }, ...(o.ci ? [{ t: [ciTxt(q)] }] : []), { t: [fmtP(q.p, alpha)] }]);
    } else if (o.layout === 'pairs' || o.ci || (o.layout !== 'matrix' && m > 6)) {
      head = ['Variable', 'Variable', 'Coefficient', ...(o.ci ? ['95% CI'] : []), 'P value'];
      trows = pr.map(q => [{ t: [items[q.i].label], b: true }, { t: [items[q.j].label] }, { t: [coef(q)] }, ...(o.ci ? [{ t: [ciTxt(q)] }] : []), { t: [fmtP(q.p, alpha)] }]);
    } else if (m <= 6 || o.layout === 'matrix') {
      // lower-triangular matrix
      head = ['', ...items.slice(0, -1).map(it => it.label)];
      trows = items.slice(1).map((it, ii) => [{ t: [it.label], b: true },
        ...items.slice(0, -1).map((_, j) => j <= ii ? (q => ({ t: [coef(q), `P ${q.p < 0.001 ? '' : '= '}${fmtP(q.p, alpha)}`], small: true }))(get(ii + 1, j)) : { t: [''] })]);
    }
    const strength = r => Math.abs(r) < 0.3 ? 'weak' : Math.abs(r) < 0.7 ? 'moderate' : 'strong';
    const sig = pr.filter(q => q.sig);
    const sent = sig.map(q => `There was a significant ${strength(q.r)} ${q.r > 0 ? 'positive' : 'negative'} correlation between ${lowerFirst(plain(items[q.i].label))} and ${lowerFirst(plain(items[q.j].label))} (${coef(q)}, P value ${pTxt(q.p)}).`);
    if (!sig.length) sent.push('No significant correlations were found among the studied variables.');
    else if (sig.length < pr.length && o.detail !== 'detailed') sent.push('The remaining correlations were insignificant.');
    if (o.detail === 'detailed') { const ns = pr.filter(q => !q.sig && isFinite(q.r));
      if (ns.length) sent.push(`The correlations of ${listJoin(ns.map(q => `${lowerFirst(plain(items[q.i].label))} with ${lowerFirst(plain(items[q.j].label))} (${coef(q)}, P value ${pTxt(q.p)})`))} were insignificant.`); }
    const f = [];
    if (sig.length) f.push(`*: Significant as P value ≤ ${alpha}`);
    if (pr.some(q => q.method === 'pearson')) f.push('r: Pearson correlation coefficient');
    if (pr.some(q => q.method === 'spearman')) f.push("rs: Spearman's rank correlation coefficient");
    if (pr.some(q => q.method === 'kendall')) f.push("τb: Kendall's tau-b (large-sample test)");
    if (o.ci) f.push("CI: Confidence interval (Fisher's z transformation)");
    items.filter(it => it.cat).forEach(it => f.push(`${plain(it.label)} coded ${it.cat.map((l, i) => `${l} = ${i + 1}`).join(', ')}`));
    const nScatter = o.scatter === undefined ? MAX_SCATTER : o.scatter === 'all' ? Infinity : +o.scatter;
    // scatter plots of the significant pairs (or of all pairs), strongest first; the figure options of an advanced correlation
    const fo = o.fig || {}, gOrder = (cfg.groupOrder || []).filter(g => (cfg.groupInclude || {})[g] !== false);
    const figures = [...(o.figWhich === 'all' ? pr.filter(q => isFinite(q.r)) : sig)].sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, nScatter).map(q => {
      const ci = items[q.i].cat, cj = items[q.j].cat;
      if (ci && cj) return null; // two categorical variables: the table only
      if (ci || cj) { // a categorical and a number: the number in each category (box plot)
        const [C, N] = ci ? [items[q.i], items[q.j]] : [items[q.j], items[q.i]], data = C.cat.map((_, k2) => C.vals.map((c, r) => c === k2 + 1 ? N.vals[r] : NaN).filter(isFinite));
        return { ...(o.figWhich === 'all' ? { sig: true } : {}), caption: `${plain(N.label)} by ${lowerFirst(plain(C.label))}`, spec: { type: 'box', perGroup: true, points: true, categories: C.cat.map(String), yLabel: N.label, xLabel: C.label, note: `${coef(q)}, P ${pTxt(q.p)}`, series: [{ name: N.label, data }] } }; }
      const xs = [], ys = [], gs = [];
      items[q.i].vals.forEach((v, r) => { if (isFinite(v) && isFinite(items[q.j].vals[r])) { xs.push(v); ys.push(items[q.j].vals[r]); gs.push(gOrder.indexOf(groupOf(cfg, rows[r]))); } });
      const spec = { type: 'scatter', x: xs, y: ys, xLabel: items[q.i].label, yLabel: items[q.j].label, note: `${coef(q)}, P ${pTxt(q.p)}` };
      if (fo.fit === 'none') spec.fit = 'none'; if (fo.fit === 'band') spec.band = true;
      if (fo.pt === 'small' || fo.pt === 'large') spec.ptSize = fo.pt;
      if (fo.note === 'none') delete spec.note;
      if (fo.note === 'eq' && xs.length > 2) { const lr = S.linearRegression(xs.map(v => [v]), ys); if (lr) spec.note2 = `y = ${fmt(lr.coef[0], d)} ${lr.coef[1] < 0 ? '−' : '+'} ${fmt(Math.abs(lr.coef[1]), 3)}x, R² = ${fmt(lr.r2, 3)}`; }
      if (fo.byGroup && gOrder.length > 1 && gs.every(g => g >= 0)) { spec.g = gs; spec.gNames = gOrder.map(g => cfg.groupLabels[g] || g); }
      if (fo.zero) spec.zero = true;
      return { ...(o.figWhich === 'all' ? { sig: true } : {}), caption: `Correlation between ${lowerFirst(plain(items[q.i].label))} and ${lowerFirst(plain(items[q.j].label))}`, spec };
    }).filter(Boolean);
    // optional heat map of every coefficient (step 7, or the option of the advanced correlation)
    if (((cfg.options && cfg.options.figHeat) || fo.heat) && m >= 3 && !o.target) {
      const M = items.map((_, i) => items.map((_, j) => i === j ? 1 : (q => q ? q.r : NaN)(get(i, j)))), Pm = items.map((_, i) => items.map((_, j) => i === j ? NaN : (q => q ? q.p : NaN)(get(i, j))));
      figures.unshift({ sig: true, caption: 'Heat map of the correlation coefficients', spec: { type: 'heat', labels: items.map(it => plain(it.label)), matrix: M, pmatrix: Pm, alpha } });
    }
    return { kind: 'correlation', title, head, rows: trows,
      footnote: f.join(', ') + '.', comment: sent.join(' '), figures, meta: { pairs: pr, items: items.map(it => it.label) } };
  }

  // "Summary of key findings": every sentence of the comments that reports a significant result
  // sentences of a comment that report a significant result; judged after removing the negative phrases,
  // so "A was significantly lower …, and insignificantly different …" is kept
  function significantSentences(text) {
    return (text || '').split(/(?<=\.)\s+(?=[A-Z])/).map(t => t.trim()).filter(t => {
      if (!t || /none of|^no significant/i.test(t)) return false;
      const pos = t.replace(/insignificant\w*|not significant\w*|no significant|did not change significantly|could not significantly/gi, '');
      return /significant|independent predictor/i.test(pos);
    });
  }
  function keyFindings(sections) {
    const out = sections.flatMap(sec => significantSentences(sec.comment));
    return out.length ? out.join(' ') : 'No statistically significant differences were found.';
  }

  /* ---------- journal-paper style text ---------- */
  // one short sentence per table: the significant variables with their direction, then the rest in one clause
  function briefSingle(res, gl, alpha, d) {
    const k = gl.length, val = (n, i, v) => n.param ? msd(n.desc[i].mean, n.desc[i].sd, d) + U(v) : `median ${fmt(n.desc[i].median, d)}${U(v)}, IQR ${fmt(n.desc[i].q1, d)}–${fmt(n.desc[i].q3, d)}${U(v)}`;
    const sig = [], ns = [];
    res.forEach(r => {
      const x = r.num || r.cat, lab = lowerFirst(plain(r.v.label));
      if (!(x.p <= alpha)) { ns.push(lab); return; }
      if (r.num) {
        const c = r.num.desc.map(dd => r.num.param ? dd.mean : dd.median), lo = c.indexOf(Math.min(...c)), hi = c.indexOf(Math.max(...c));
        sig.push(k === 2 ? `${lab} was lower in ${gl[lo]} than in ${gl[hi]} (${val(r.num, lo, r.v)} vs ${val(r.num, hi, r.v)}; P value ${pTxt(x.p)})`
          : `${lab} differed among the groups (P value ${pTxt(x.p)}), being lowest in ${gl[lo]} (${val(r.num, lo, r.v)})`);
      } else if (isCompact(r)) {
        const pc = r.cat.pct[0], hi = pc.indexOf(Math.max(...pc)), lo = pc.indexOf(Math.min(...pc));
        sig.push(k === 2 ? `${lab} was more frequent in ${gl[hi]} (${pctTxt(pc[hi])}% vs ${pctTxt(pc[lo])}%; P value ${pTxt(x.p)})`
          : `${lab} differed among the groups (P value ${pTxt(x.p)}), being most frequent in ${gl[hi]} (${pctTxt(pc[hi])}%)`);
      } else sig.push(`the distribution of ${lab} differed between the groups (P value ${pTxt(x.p)})`);
    });
    const nsTxt = ns.length ? `${listJoin(ns)} did not differ significantly ${k === 2 ? 'between' : 'among'} the groups` : '';
    if (!sig.length) return cap(nsTxt) + '.';
    return cap(sig.join('; ')) + (nsTxt ? `, whereas ${nsTxt}` : '') + '.';
  }
  function briefRepeated(label, tps, results, within, gl, alpha, param, d) {
    const k = gl.length, lab = lowerFirst(label);
    const sigT = results.map((r, t) => ({ r, t })).filter(x => x.r.p <= alpha);
    const center = (r, i) => param ? r.desc[i].mean : r.desc[i].median;
    const lowest = r => { const c = r.desc.map((_, i) => center(r, i)); return c.indexOf(Math.min(...c)); };
    let t;
    if (!sigT.length) t = `${cap(lab)} did not differ significantly ${k === 2 ? 'between' : 'among'} the groups at any timepoint`;
    else {
      const when = listJoin(sigT.map(x => tps[x.t])), ps = pList(sigT.map(x => x.r.p));
      const lows = [...new Set(sigT.map(x => lowest(x.r)))];
      t = k === 2 && lows.length === 1
        ? `${cap(lab)} was significantly lower in ${gl[lows[0]]} than in ${gl[1 - lows[0]]} at ${when} (P value ${ps})`
        : `${cap(lab)} differed significantly ${k === 2 ? 'between' : 'among'} the groups at ${when} (P value ${ps})${lows.length === 1 ? `, being lowest in ${gl[lows[0]]}` : ''}`;
    }
    if (within) {
      const first = results[0], last = results[results.length - 1];
      const dec = [], inc = [];
      within.forEach((w, g) => { if (w.p <= alpha) (center(last, g) < center(first, g) ? dec : inc).push(gl[g]); });
      const parts = [dec.length ? `decreased over time in ${listJoin(dec)}` : '', inc.length ? `increased over time in ${listJoin(inc)}` : ''].filter(Boolean);
      if (parts.length) t += `; within groups, it ${parts.join(' and ')}`;
    }
    return t + '.';
  }
  function methodsConcise(used, k, cfg) {
    const o = cfg.options, s = [cfg.study.software.trim().replace(/\.?$/, '.')];
    if (used.has('param') || used.has('nonparam') || used.has('desc1Param') || used.has('desc1Nonparam')) s.push(o.normality === 'skewkurt' ? 'Normality was assessed with the z-scores of skewness and kurtosis.' : `Normality was assessed with the ${o.normality === 'ks' ? 'Kolmogorov-Smirnov (Lilliefors)' : 'Shapiro-Wilk'} test.`);
    const pres = [];
    if (used.has('param') || used.has('desc1Param')) pres.push(FMT.mean === 'paren' ? 'mean (SD)' : 'mean ± SD');
    if (used.has('nonparam') || used.has('desc1Nonparam')) pres.push('median (IQR)');
    if (used.has('cat') || used.has('desc1Cat')) pres.push('n (%)');
    if (pres.length) s.push(`Data are presented as ${listJoin(pres).replace(/ and ([^,]*)$/, ' or $1')}.`);
    const cont = [];
    if (used.has('param')) cont.push(k === 2 ? (used.has('welch') ? "Student's or Welch's t-test" : "Student's t-test")
      : `one-way ANOVA with Tukey's post hoc test${used.has('welchAnova') ? " (Welch's ANOVA with Games-Howell when variances differed)" : ''}`);
    if (used.has('nonparam')) cont.push(k === 2 ? 'Mann-Whitney U test' : `Kruskal-Wallis test with ${used.has('dunn') ? "Dunn's" : `pairwise Mann-Whitney${used.has('mwAdj:holm') ? ' (Holm)' : used.has('mwAdj:bonferroni') ? ' (Bonferroni)' : ''}`} post hoc tests`);
    const cat = used.has('cat') ? `χ² test${used.has('fisher') ? " or Fisher's exact test" : ''}${used.has('chiPost') ? ` (${used.has('chiNone') ? 'pairwise comparisons without correction' : `${used.has('chiHolm') ? 'Holm' : 'Bonferroni'}-corrected pairwise comparisons`})` : ''}` : '';
    if (cont.length || cat) s.push(`Groups were compared using ${[cont.length ? `the ${cont.join(' or the ')} for continuous variables` : '', cat ? `the ${cat} for categorical variables` : ''].filter(Boolean).join(' and ')}.`);
    const w = [];
    if (used.has('pairedt')) w.push('paired t-test'); if (used.has('wilcoxon')) w.push('Wilcoxon signed-rank test');
    if (used.has('rmanova')) w.push('repeated-measures ANOVA'); if (used.has('friedman')) w.push('Friedman test');
    if (w.length || used.has('mixed')) s.push(`Changes over time were assessed with the ${listJoin(w.length ? w : ['mixed ANOVA'])}${used.has('postPairedt') || used.has('postWilcoxon') ? `, with ${used.has('rmAdj:holm') ? 'Holm' : used.has('rmAdj:none') ? 'uncorrected' : 'Bonferroni'}-corrected comparisons ${used.has('rmPost:all') ? 'between all timepoints' : used.has('rmPost:consecutive') ? 'between consecutive timepoints' : used.has('rmPost:last') ? 'between the first and the last timepoint' : 'against baseline'}`.replace('uncorrected-corrected', 'uncorrected') : ''}${used.has('mixed') && w.length ? ', and the group × time interaction with mixed ANOVA' : ''}.`);
    if (used.has('pearson') || used.has('spearman')) s.push(`Correlations were assessed with ${[used.has('pearson') ? "Pearson's" : '', used.has('spearman') ? "Spearman's" : ''].filter(Boolean).join(' or ')} coefficient.`);
    const adv = [['linear', 'multiple linear regression'], ['logistic', 'binary logistic regression'], ['cox', 'Cox proportional hazards regression'], ['ancova', 'ANCOVA'],
      ['roc', 'ROC curve analysis'], ['rocClosest', 'ROC curve analysis'], ['survival', k > 1 ? 'Kaplan-Meier analysis with the log-rank test' : 'Kaplan-Meier analysis'], ['mcnemar', 'the McNemar test'], ['kappa', "Cohen's kappa"],
      ['icc', 'the intraclass correlation coefficient with Bland-Altman analysis'], ['diagnostic', 'sensitivity, specificity and predictive values with exact 95% CI'], ['cronbach', "Cronbach's α"]]
      .filter(([key]) => used.has(key)).map(x => x[1]).filter((x, i, a) => a.indexOf(x) === i);
    if (adv.length) s.push(`Additional analyses included ${listJoin(adv)}${used.has('sel_backward') ? ' (backward elimination)' : used.has('sel_forward') ? ' (forward selection)' : used.has('sel_screen') ? ' (multivariable models of the variables significant in univariable analysis)' : ''}.`);
    s.push(`A two-sided P ≤ ${o.alpha} was considered significant.`);
    return s.join(' ');
  }
  // the flowchart text: whole numbers 1 to 9 written as words (journal style), not counts written as n = 5, decimals, percentages or ranges
  const NUM9 = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  function numWords9(t) { if (!t || cfgOpt('flowNumWords') === false) return t;
    return t.replace(/(?<![\w.,=≤≥<>±%/:–-])(?<![=≤≥<>]\s)(?<!\bn\s?=\s?)(?<!\b(?:[Tt]ype|[Gg]rade|[Ss]tage|[Cc]lass|[Dd]ay|[Ww]eek|[Mm]onth|[Yy]ear|[Vv]isit|[Pp]hase|[Ll]evel|[Ss]tep|[Cc]ycle|[Vv]ersion|[Ll]ead|[Dd]ose|[Ss]core|[Tt]able|[Ff]igure|[Ff]ig\.|[Gg]roup|[Aa]rm|ASA|NYHA|GCS|Killip|COVID|[Ss]ite|[Cc]entre|[Cc]enter|[Ww]ard|[Rr]ound|[Tt]rial|[Pp]art|[Cc]hapter|[Ss]ection)\s)([1-9])(?![\w.,%/:–-]|\s*%|\s*[–-]\s*\d|\s*(?:h|hr|hrs|min|s|sec|mg|g|kg|mL|ml|L|mm|cm|m|µg|mcg|IU|U|mmol|mEq|°C|bpm|x|×)\b)/g, (m, n, off) => { const w = NUM9[+n], start = off === 0 || /[.!?]\s*$/.test(t.slice(0, off)); return start ? w[0].toUpperCase() + w.slice(1) : w; }); }
  let cfgOpts = {}; const cfgOpt = k => cfgOpts[k];
  // future tense of a protocol ("patients will receive …") turned into the past tense of a report ("patients received …")
  const IRREG = { give: 'given', take: 'taken', undergo: 'underwent', have: 'had', receive: 'received', be: 'were', get: 'got', go: 'went', do: 'did', make: 'made', keep: 'kept', begin: 'began', eat: 'ate', drink: 'drank', choose: 'chose', send: 'sent', put: 'put', set: 'set', run: 'ran', see: 'saw', write: 'wrote', hold: 'held', stop: 'stopped', continue: 'continued', start: 'started', use: 'used', follow: 'followed', remain: 'remained', stay: 'stayed', perform: 'performed', apply: 'applied', allocate: 'allocated' };
  const pastOf = v => IRREG[v.toLowerCase()] ? IRREG[v.toLowerCase()] : /e$/.test(v) ? v + 'd' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ied' : v + 'ed';
  function pastTense(t) { if (!t) return t; let x = String(t);
    x = x.replace(/\b(will|shall)\s+be\s+(\w+)/gi, (m, w, pp) => { const subjPl = true; return `${subjPl ? 'were' : 'was'} ${pp}`; })
      .replace(/\b(will|shall)\s+(not\s+)?(\w+)/gi, (m, w, neg, v) => neg ? `did not ${v}` : pastOf(v))
      .replace(/\bis\s+(given|administered|performed|done|applied|started|continued|adjusted|allocated|randomi[sz]ed|assigned|treated|followed|measured|assessed|managed|prescribed)\b/gi, 'was $1')
      .replace(/\bare\s+(given|administered|performed|done|applied|started|continued|adjusted|allocated|randomi[sz]ed|assigned|treated|followed|measured|assessed|managed|prescribed)\b/gi, 'were $1')
      .replace(/\bundergoes\b/gi, 'underwent').replace(/\breceives\b/gi, 'received');
    return x; }
  // the opening paragraph of the results: how many patients and the groups, each with its description (past tense)
  function groupIntroText(cfg, groups, gl, gN) { const o = { groupIntro: cfg.groupIntro, groupIntroStyle: cfg.groupIntroStyle, groupDescKeep: cfg.groupDescKeep }, desc = cfg.groupDesc || {}, short = cfg.groupShort || {}, has = groups.some(g => String(desc[g] || '').trim());
    const mode = o.groupIntro || 'auto'; if (mode === 'off' || (mode === 'auto' && !has) || cfg.noGroups || groups.length < 2) return '';
    const n = (gN || []).reduce((a, b) => a + (+b || 0), 0), rand = cfg.consort && cfg.consort.enabled && /consort|cluster|crossover/.test(cfg.consort.type || 'consort'), keep = o.groupDescKeep;
    const item = (g, i) => { const d0 = String(desc[g] || '').trim(), d = keep ? d0 : pastTense(d0), sh = String(short[g] || '').trim(), lab0 = gl[i], lab = sh && lab0 !== sh ? lab0.replace(`: ${sh}`, '') : lab0;
      return { head: `${lab}${sh && lab !== sh ? `, ${sh}` : ''} (n=${gN ? gN[i] : '?'})`, d: d ? d.replace(/\s*\.?\s*$/, '') : '' }; };
    const its = groups.map(item), lead = `A total of ${n} patients were ${rand ? 'enrolled and randomly allocated' : 'included and divided'} into ${NUM9[groups.length] || groups.length} groups${rand || !cfg.groupCol ? '' : ` according to ${lowerFirst(columnLabel(cfg, cfg.groupCol))}`}`;
    if (o.groupIntroStyle === 'bullets') return `${lead}:\n${its.map(x => `• ${x.head}${x.d ? `: ${x.d}.` : '.'}`).join('\n')}`;
    return `${lead}: ${its.map(x => `${x.head}${x.d ? `: ${lowerFirst(x.d)}` : ''}`).join('; ')}.`; }
  function introConcise(cfg, gl) {
    const c = cfg.consort;
    if (!c || !c.enabled) return '';
    const type = c.type || 'consort', ex = c.excluded.reduce((a, e) => a + (+e.n || 0), 0);
    if (type === 'consort' || type === 'strobe') {
      const inc = c.groups.map(g => +g.allocated || 0), an = c.groups.map(g => +g.analysed || 0);
      const verb = type === 'consort' ? 'randomised' : 'included';
      const same = inc.every((v, i) => v === an[i]);
      const per = list => gl.length > 1 ? ` (${gl.map((g, i) => `${g}: ${list[i]}`).join(', ')})` : '';
      return `Of ${c.assessed} ${type === 'consort' ? 'patients assessed for eligibility' : 'potentially eligible individuals'}, ${ex} ${ex === 1 ? 'was' : 'were'} excluded and ${S.sum(inc)} ${gl.length > 1 ? verb : 'included'}${per(inc)}${same ? `; all were analysed` : `; ${S.sum(an)} were analysed${per(an)}`}.`;
    }
    return introText(cfg, gl, []);
  }

  function isCompact(r) {
    return r.cat && r.levels.length === 2 && POSITIVE.test(r.levels[0]) && (/^(no|n|false|negative|absent|0|not done|neg)$/i.test(r.levels[1]));
  }

  /* ---------- auto-written text ---------- */
  // the statistical analysis paragraph as chosen in step 6: more detail, the standard sentences kept or left out, P ≤ or P <, one paragraph, several or a list
  function methodsFinish(s0, used, cfg) { const o = cfg.options || {}; let s = s0.filter(Boolean);
    const isSoft = (x, i) => i === 0 && x === String(cfg.study.software || '').trim().replace(/\.?$/, '.'), isNorm = x => /normality|Shapiro|Kolmogorov|skewness and kurtosis/i.test(x) && !/^Quantitative/.test(x), isEff = x => /^Effect estimates were reported/.test(x), isSig = x => /considered statistically significant/.test(x);
    if (o.methodsDetail === 'detailed') { const extra = [];
      if (used.has('param') && !s.some(x => /Levene/.test(x))) extra.push("Homogeneity of variances was assessed with Levene's test.");
      if (used.has('cat')) extra.push("Fisher's exact test was used when more than 20% of the cells had an expected count below 5.");
      extra.push('Missing values were not imputed; each analysis included the patients with available data.', 'Exact P values were reported, and values below 0.001 were reported as P < 0.001.');
      if (o.effect) extra.push('All confidence intervals were two-sided at the 95% level.');
      const at = s.findIndex(isSig); s.splice(at < 0 ? s.length : at, 0, ...extra.filter(x => !s.includes(x))); }
    s = s.filter((x, i) => !(o.mSoftware === false && isSoft(x, i)) && !(o.mNormality === false && isNorm(x)) && !(o.mEffect === false && isEff(x)) && !(o.mSig === false && isSig(x)));
    if (o.mSigSign === 'lt') s = s.map(x => isSig(x) ? x.replace(/P value ≤ /, 'P value < ') : x);
    if (o.methodsLayout === 'bullets') return s.map(x => '• ' + x).join('\n');
    if (o.methodsLayout === 'split') { const head = [], tail = [], mid = []; s.forEach((x, i) => { if (isSoft(x, i) || isNorm(x)) head.push(x); else if (isSig(x)) tail.push(x); else mid.push(x); }); return [head, mid, tail].filter(a => a.length).map(a => a.join(' ')).join('\n'); }
    return s.join(' '); }
  function methodsText(used, k, cfg) {
    const o = cfg.options, s = [];
    s.push(cfg.study.software.trim().replace(/\.?$/, '.'));
    const one = ['desc1Param', 'desc1Nonparam', 'desc1Cat'].some(x => used.has(x));
    if (used.has('param') || used.has('nonparam') || used.has('desc1Param') || used.has('desc1Nonparam')) s.push(`${o.normality === 'ks' ? 'Kolmogorov-Smirnov test (with Lilliefors correction)' : o.normality === 'skewkurt' ? 'The z-scores of skewness and kurtosis (within ±1.96)' : 'Shapiro-Wilk test'} and histograms were used to evaluate the normality of the distribution of data.`);
    if (one) {
      const parts = [used.has('desc1Param') ? 'normally distributed quantitative data presented as mean and standard deviation (SD)' : '',
        used.has('desc1Nonparam') ? `${used.has('desc1Param') ? 'non-normally distributed data' : 'quantitative data presented'} as median and interquartile range (IQR)` : '',
        used.has('desc1Cat') ? `qualitative variables${used.has('desc1Param') || used.has('desc1Nonparam') ? '' : ' presented'} as frequency and percentage (%)` : ''].filter(Boolean);
      s.push(`All patients were analyzed as one group${parts.length ? `, with ${listJoin(parts)}` : ''}.`);
    }
    if (used.has('param')) {
      let t;
      if (k === 2) t = used.has('welch') && used.has('ttest') ? "unpaired Student's t-test (or Welch's t-test when Levene's test indicated unequal variances)"
        : used.has('welch') ? "Welch's t-test" : "unpaired Student's t-test";
      else t = used.has('welchAnova') && !used.has('anova') ? "Welch's ANOVA with Games-Howell post hoc test"
        : 'ANOVA (F) test with post hoc test (Tukey)' + (used.has('welchAnova') ? " (or Welch's ANOVA with Games-Howell post hoc test when Levene's test indicated unequal variances)" : '');
      s.push(`Quantitative parametric data were presented as mean and standard deviation (SD) and were analyzed by ${t}.`);
    }
    if (used.has('nonparam')) {
      const t = k === 2 ? 'Mann-Whitney test' : used.has('dunn') ? "Kruskal-Wallis test with Dunn's post hoc test (Bonferroni-adjusted)" : `Kruskal-Wallis test with Mann-Whitney test to compare each two groups${used.has('mwAdj:holm') ? ' (Holm-adjusted)' : used.has('mwAdj:bonferroni') ? ' (Bonferroni-adjusted)' : ''}`;
      s.push(`Quantitative non-parametric data were presented as median and interquartile range (IQR) and were analyzed by ${t}.`);
    }
    if (used.has('cat')) s.push(`Qualitative variables were presented as frequency and percentage (%) and were analyzed utilizing the Chi-square test${used.has('fisher') ? " or Fisher's exact test when appropriate" : ''}.`);
    if (used.has('rmChange') || used.has('rmChangePct')) s.push(`The ${used.has('rmChangePct') && !used.has('rmChange') ? 'percentage change' : 'change'} from baseline was compared between the groups with the same tests as the measurements.`);
    if (used.has('rmAuc')) s.push('The area under the curve of each patient (trapezoid rule) summarised the whole course and was compared between the groups.');
    if (used.has('rmTrend')) s.push("A linear trend over time within each group was tested by the linear contrast of each patient's values against zero.");
    if (used.has('lmm')) s.push('Repeated measures were also analysed with a linear mixed model (group, time and their interaction as fixed effects, a random intercept per patient, restricted maximum likelihood), which uses every available measurement.');
    if (used.has('ordRank')) s.push(`Ordinal variables were compared with the ${used.has('ordDunn') ? "Mann-Whitney U or Kruskal-Wallis test (Dunn's post hoc test with Bonferroni correction)" : 'Mann-Whitney U or Kruskal-Wallis test'} on the order of their categories.`);
    if (used.has('ordTrend')) s.push('Ordinal variables were compared with the Chi-square test for trend (linear-by-linear association).');
    if (used.has('chiPost')) s.push(`When significant, qualitative variables were compared between each two groups ${used.has('chiNone') ? 'without correction for multiple comparisons' : `with ${used.has('chiHolm') ? 'Holm' : 'Bonferroni'} correction`}.`);
    if (o.effect) {
      const e = [];
      if (used.has('param')) e.push(k === 2 ? 'mean differences' : 'mean differences (Tukey-adjusted)');
      if (used.has('nonparam')) e.push('Hodges-Lehmann median differences');
      if (used.has('cat')) e.push(o.catEffect === 'or' ? 'odds ratios (OR)' : o.catEffect === 'rd' ? 'risk differences (RD, Newcombe)' : 'relative risks (RR)');
      if (e.length) s.push(`Effect estimates were reported as ${listJoin(e)} with 95% confidence intervals (CI).`);
    }
    const within = [];
    if (used.has('pairedt')) within.push('paired t-test for parametric data with two measurements');
    if (used.has('wilcoxon')) within.push('Wilcoxon signed-rank test for non-parametric data with two measurements');
    if (used.has('rmanova')) within.push(`repeated-measures ANOVA ${used.has('rmSph:hf') ? 'with Huynh-Feldt correction' : used.has('rmSph:none') ? 'assuming sphericity' : 'with Greenhouse-Geisser correction'} for parametric data`);
    if (used.has('friedman')) within.push('Friedman test for non-parametric data');
    if (within.length) s.push(`Changes over time${k > 1 ? ' within each group' : ''} were assessed using ${listJoin(within)}.`);
    const post = [];
    if (used.has('postPairedt')) post.push('paired t-tests');
    if (used.has('postWilcoxon')) post.push('Wilcoxon signed-rank tests');
    if (post.length) {
      const what = used.has('rmPost:all') ? 'all pairs of measurements were compared' : used.has('rmPost:consecutive') ? 'consecutive measurements were compared' : used.has('rmPost:last') ? 'the last measurement was compared with the first' : 'each measurement was compared with the first one';
      const adj = used.has('rmAdj:holm') ? ' with Holm correction' : used.has('rmAdj:none') ? ' without correction for multiple comparisons' : ' with Bonferroni correction';
      s.push(`${RO.always ? 'In addition' : 'When significant'}, ${what} using ${listJoin(post)}${adj}.`);
    }
    if (used.has('pearson') || used.has('spearman')) {
      const c = [];
      if (used.has('pearson')) c.push("Pearson's correlation coefficient (r) for normally distributed variables");
      if (used.has('spearman')) c.push(`Spearman's rank correlation coefficient (rs)${c.length ? ' otherwise' : ''}`);
      s.push(`Correlation between quantitative variables was assessed using ${c.join(' or ')}.`);
    }
    if (used.has('pairedAdv')) s.push('Two measurements of the same patients were compared using the paired t-test when their differences were normally distributed, or the Wilcoxon signed-rank test otherwise.');
    if (used.has('kendall')) s.push("Kendall's tau-b (τb) was used for correlation where chosen.");
    if (used.has('mixed')) s.push('The group × time interaction was assessed by mixed (split-plot) ANOVA with Greenhouse-Geisser correction.');
    if (used.has('ancova')) s.push('Analysis of covariance (ANCOVA) was used to compare groups after adjustment for covariates, reporting adjusted (estimated marginal) means with 95% CI and Bonferroni-adjusted pairwise comparisons.');
    if (used.has('survival')) s.push(k > 1 ? 'Survival was estimated by the Kaplan-Meier method and compared between groups using the log-rank test.' : 'Survival was estimated by the Kaplan-Meier method.');
    if (used.has('cox')) s.push('Cox proportional hazards regression was used to identify predictors of time to event, reporting hazard ratios (HR) with 95% CI.');
    if (used.has('mcnemar')) s.push('Changes in qualitative variables between two measurements were assessed using the McNemar test (exact binomial when discordant pairs were fewer than 25) or the McNemar-Bowker test for more than two categories.');
    if (used.has('kappa')) s.push(`Agreement between qualitative ratings was assessed using Cohen's kappa (κ) coefficient${used.has('kappaW') ? ', and the weighted kappa (κw) for ordered categories' : ''}.`);
    if (used.has('icc')) s.push(`Agreement between quantitative measurements was assessed using the intraclass correlation coefficient (ICC; ${used.has('iccC') ? 'two-way mixed effects, consistency' : 'two-way random effects, absolute agreement'}) and Bland-Altman analysis with 95% limits of agreement.`);
    if (used.has('diagnostic')) s.push('Diagnostic accuracy was expressed as sensitivity, specificity, positive and negative predictive values, likelihood ratios and accuracy, with exact (Clopper-Pearson) 95% CI.');
    if (used.has('cochran')) s.push("Repeated yes/no outcomes were compared across the measurements with Cochran's Q test.");
    if (used.has('mcnemarpost')) s.push(`Pairwise comparisons between the timepoints of categorical outcomes used the McNemar (or McNemar-Bowker) test with ${RO.adjust === 'holm' ? 'Holm' : RO.adjust === 'none' ? 'no' : 'Bonferroni'} correction.`);
    if (used.has('friedcat')) s.push('Ordered categorical outcomes measured three or more times were compared across the measurements with the Friedman test.');
    if (used.has('noPBaseline')) s.push('As recommended by the CONSORT statement, baseline characteristics were described without significance tests.');
    const M8 = { poisson: 'Count outcomes were analysed with Poisson regression (incidence rate ratios).', negbin: 'Overdispersed count outcomes were analysed with negative binomial regression (incidence rate ratios).',
      ordinal: 'Ordered categorical outcomes were analysed with ordinal (proportional odds) logistic regression.', multinom: 'Unordered categorical outcomes were analysed with multinomial logistic regression.',
      passing: 'Agreement between methods was assessed with Passing-Bablok regression.', deming: 'Agreement between methods was assessed with Deming regression.',
      pca: "Principal component analysis with varimax rotation was used to explore the structure of the items (Kaiser-Meyer-Olkin measure and Bartlett's test of sphericity).",
      partial: 'Partial correlation was used to control for covariates.', anova2: 'Two-way ANOVA (type II sums of squares) tested the study group, a second factor and their interaction.',
      mediation: 'Mediation was tested with the product-of-coefficients method (Sobel test and percentile bootstrap CI of the indirect effect).',
      psm: 'Propensity scores from logistic regression were used for 1:1 nearest-neighbour matching within a caliper and for inverse probability of treatment weighting; balance was judged by standardized mean differences below 0.1.',
      lmmAdv: 'Repeated outcomes were analysed with linear mixed models with a random intercept per patient, adjusted for covariates.', interaction: 'Interaction terms were added to the regression models where stated.',
      optimism: 'Models were internally validated by bootstrapping (200 resamples) with optimism-corrected AUC.', nri: 'The added value of a predictor was assessed with the continuous net reclassification improvement (NRI) and the integrated discrimination improvement (IDI).',
      dca: 'Clinical usefulness was assessed with decision curve analysis (net benefit).',
      finegray: 'Competing-risks regression used the Fine-Gray subdistribution hazards model.', rmst: 'Restricted mean survival times (the area under the Kaplan-Meier curve up to a fixed time) were compared between the groups; landmark analyses followed the patients still event-free at the landmark time.',
      phcheck: 'The proportional hazards assumption was checked with the Grambsch-Therneau test of scaled Schoenfeld residuals and log(−log) survival plots; discrimination with Harrell\'s C-index.', subgroups: 'Treatment effects in subgroups were compared with a test of interaction (Cochran Q) and I².',
      kalpha: "Inter-rater reliability was assessed with Krippendorff's alpha and Gwet's AC1, with bootstrap confidence intervals.", calib: 'Model performance was assessed by discrimination (C-statistic), the Brier score, calibration-in-the-large, the calibration slope and a calibration plot with a LOWESS smoother.',
      multilevel: 'Clustering of patients was handled with multilevel (random-intercept) regression models.', ewma: 'A risk-adjusted exponentially weighted moving average (EWMA) of observed and expected outcomes, with limits at three standard deviations, showed recent performance.', tabcusum: 'A two-sided tabular (Page) CUSUM of standardised values signalled sustained shifts up or down.', racusum_monitor: 'Outcomes were monitored over consecutive cases with a risk-adjusted cumulative sum (CUSUM) of observed minus expected events, the expected risk of each case coming from its predicted risk; a Steiner log-likelihood CUSUM signalled runs of worse- or better-than-expected results.', racusum: 'Learning curves were analysed by the risk-adjusted cumulative sum method: the cumulative sum of observed minus expected outcomes over consecutive cases, with the expected outcome of each case from its risk factors; the turning point divided the learning and mastery phases, which were compared after allowing for case risk.', funnel: 'Outcomes of each surgeon were compared on a funnel plot against the number of cases, with 95% and 99.8% control limits around the overall value (exact binomial limits for rates).', funnelbern: 'Outcomes of each surgeon were compared on a funnel plot of observed to expected events against expected events, with 95% and 99.8% limits from the exact distribution of events given each patient\'s predicted risk (Poisson-binomial).', vlad: 'Performance against the expected risk was shown as a variable life-adjusted display (VLAD), the cumulative sum of expected minus observed events.', cusum: 'Learning curves were analysed by the cumulative sum (CUSUM) method over consecutive cases; the case at the peak of the curve (the turning point) divided the learning and mastery phases, which were compared.', its: 'Interrupted time series were analysed by segmented regression with Newey-West standard errors.', did: 'Differences-in-differences were estimated by regression with a group × period interaction.',
      ipwsurv: 'Baseline differences in survival analyses were balanced by inverse probability of treatment weighting (stabilised weights from a propensity score), with weighted Kaplan-Meier curves and a weighted Cox model with robust standard errors.',
      iv: 'An instrumental variable analysis used two-stage least squares, with the first-stage F statistic for instrument strength and the Durbin-Wu-Hausman test for endogeneity.', lca: 'Latent class analysis of the binary items compared models with one to four classes by the Bayesian information criterion.',
      kmeans: 'Cluster analysis used k-means on standardised variables, with the number of clusters chosen by the silhouette width.', efa: 'Exploratory factor analysis used principal axis factoring, with the number of factors from parallel analysis, after checking the KMO measure and Bartlett\'s test.',
      rasch: 'Item difficulty and fit were assessed with the dichotomous Rasch model (conditional maximum likelihood; infit and outfit mean-squares).', ssize: 'The sample size was calculated a priori as stated.', icer: 'Cost-effectiveness was summarised by the incremental cost-effectiveness ratio, with bootstrap confidence intervals, a cost-effectiveness plane and an acceptability curve.',
      sem: 'Structural equation modelling used maximum likelihood, with indirect effects tested by the delta method.', invariance: 'Measurement invariance across groups was tested with multi-group confirmatory factor analysis (configural, metric and scalar models), using ΔCFI ≥ −0.01 and the Δχ² test.',
      gam: 'Non-linear relations were modelled with generalised additive models (penalised regression splines, smoothness by generalised cross-validation).', joint: 'The repeated biomarker and survival were related by a two-stage joint model: a linear mixed model with random intercepts and slopes, then Cox regression on the predicted patient-level values.',
      mixedapa: 'Repeated measurements were compared by mixed ANOVA (Greenhouse-Geisser correction where sphericity was violated), with Bonferroni-adjusted simple effects.', winratio: 'The hierarchical composite outcome was analysed with the win ratio (unmatched pairs, Bebu-Lachin variance).',
      nricat: 'Improvement in risk classification was assessed with the categorical net reclassification index.', bayesanova: 'Bayes factors with default JZS priors quantified the evidence for and against a group difference, with a prior sensitivity analysis.',
      cfa: 'Confirmatory factor analysis used maximum likelihood estimation, with fit judged by χ², CFI, TLI, RMSEA and SRMR (Hu and Bentler cut-offs), and reliability by composite reliability and the average variance extracted.',
      bayeslogit: 'Bayesian logistic regression with normal priors on the log odds ratios was used, reporting posterior odds ratios with 95% credible intervals.', lasso: 'Predictors were selected by LASSO regression with the penalty chosen by 10-fold cross-validation.',
      moodMed: "Mood's median test was used where stated.", weighted: 'Weighted comparisons used weighted linear or logistic regression with robust standard errors.', kendallW: "Agreement between several raters' rankings was assessed with Kendall's coefficient of concordance (W).", perm: 'Permutation tests (10,000 random re-allocations, difference in means) were used where stated.', huber: 'Huber robust regression (M-estimation) was used where stated, to limit the influence of outliers.',
      welchN: "Welch's tests were used when the group sizes differed by 50% or more.", cluster: 'P values adjusted for clustering used cluster-robust standard errors.', strata: 'Stratified comparisons used the van Elteren test (numeric) and the Cochran-Mantel-Haenszel test (yes/no).',
      power: 'The power of each two-group comparison at the observed difference was reported descriptively, with the sample size needed for 80% power.', nnt: 'For significant yes/no outcomes, the number needed to treat (or harm) was derived from the risk difference (Newcombe CI).',
      evalue: 'E-values were calculated to assess the robustness of significant associations to unmeasured confounding.', bayesEst: 'Bayesian estimates (non-informative priors) gave the posterior probability of a difference with 95% credible intervals.',
      assumptions: 'Normality (per group) and homogeneity of variances (Levene) were summarised in an assumption table.',
      rmAncova: 'Later measurements were also compared between the groups by analysis of covariance (ANCOVA) adjusted for the baseline value.',
      rmIuw: 'Patients were classified as improved, unchanged or worse according to a prespecified change from baseline, and the groups were compared with the Chi-square or Fisher\'s exact test.',
      rmSph: "Sphericity was tested with Mauchly's test, and the Greenhouse-Geisser and Huynh-Feldt epsilons were reported.",
      rmProfile: "Profile analysis tested parallelism (MANOVA of consecutive differences, Wilks' lambda), levels and flatness (Hotelling's T²).",
      crossover: 'The crossover trial was analysed by the Hills-Armitage approach: the treatment and period effects from the within-patient period differences, and carry-over from the patient totals.',
      cif: 'In the presence of competing events, the cumulative incidence of the event was estimated with the Aalen-Johansen method, and groups were compared with the cause-specific log-rank test.',
      tdroc: "Time-dependent discrimination was assessed with the cumulative/dynamic AUC(t) using Uno's inverse-probability-of-censoring weights, with bootstrap 95% CI.",
      quantreg: 'Quantile regression with robust (kernel) standard errors was used to model the median (and other quantiles) of skewed outcomes.',
      fleiss: "Agreement between three or more raters was assessed with Fleiss' kappa.", rmcorr: 'Within-patient associations of repeatedly measured variables were assessed with repeated-measures correlation.',
      firth: "Firth's penalized-likelihood logistic regression was used to reduce small-sample bias and to handle separation.",
      mi: "Missing values were handled by multiple imputation by chained equations (predictive mean matching), and estimates were pooled with Rubin's rules.",
      rcs: 'Non-linear effects of continuous predictors were modelled with restricted cubic splines (knots at Harrell\'s recommended percentiles) and tested with Wald tests.',
      nomogram: 'A nomogram was constructed from the logistic regression model.',
      noninf: "Non-inferiority, equivalence or superiority was judged by comparing the confidence interval of the difference between the new and the reference treatment (new − reference) with the prespecified margin; differences in means were estimated with the t-test, and differences in proportions with Newcombe's hybrid score interval and the Farrington-Manning test.",
      noninfAdj: 'Differences in means were adjusted for covariates by analysis of covariance where stated.',
      gee: 'Repeated binary, count and numeric outcomes were analysed with generalised estimating equations (GEE) with robust (sandwich) standard errors, including the study group, time and their interaction.',
      glmm: 'Repeated binary outcomes were analysed with mixed-effects logistic regression with a random intercept per patient (maximum likelihood, adaptive Gauss-Hermite quadrature).' };
    Object.entries(M8).forEach(([k2, t]) => { if (used.has(k2)) s.push(t); });
    if (used.has('tost')) s.push('Equivalence was tested with two one-sided t-tests (TOST) against the stated margin, using the 90% confidence interval of the mean difference.');
    if (used.has('mh')) s.push('Odds ratios stratified by a third variable were pooled with the Mantel-Haenszel method, and their homogeneity checked with the Breslow-Day test.');
    if (used.has('clogit')) s.push('Matched case-control sets were analysed with conditional logistic regression.');
    if (used.has('cronbach')) s.push(`Internal consistency was assessed using Cronbach's alpha (α) coefficient${used.has('splitHalf') ? ' and split-half reliability with the Spearman-Brown correction' : ''}.`);
    if (used.has('ancovaSlopes')) s.push('The homogeneity of regression slopes was checked by the group × covariate interaction.');
    if (used.has('survPair')) s.push('When more than two groups were compared, pairwise log-rank tests were Bonferroni-adjusted.');
    if (used.has('regDiag')) s.push('Regression residuals were checked for independence (Durbin-Watson) and normality.');
    if (used.has('regRoc')) s.push('The discrimination of logistic models was assessed by the area under the ROC curve of their predicted probabilities.');
    if (used.has('sel_backward')) s.push(`Multivariable models were built by backward elimination (P to remove > ${P_REMOVE}).`);
    if (used.has('sel_forward')) s.push(`Multivariable models were built by forward selection (P to enter < ${P_ENTER}).`);
    if (used.has('sel_screen')) s.push('Variables significant in univariable analysis entered the multivariable model (enter method).');
    if (used.has('linear')) s.push('Multiple linear regression was used to identify predictors of quantitative outcomes, reporting unstandardized (B) and standardized (β) coefficients with 95% CI.');
    if (used.has('logistic')) s.push('Binary logistic regression was used to identify predictors of binary outcomes, reporting odds ratios (OR) with 95% CI; model fit was assessed by the omnibus chi-square test and Nagelkerke R².');
    if (used.has('roc') || used.has('rocClosest')) {
      const cuts = Object.keys(ROC_CUT).filter(k => used.has('rocCut:' + k)).map(k => ROC_CUT[k][0]);
      s.push(`Receiver operating characteristic (ROC) curve analysis was used to assess diagnostic performance; the area under the curve (AUC) was reported with its 95% CI (DeLong method), and the optimal cut-off was chosen by ${cuts.join(' or ')}.`);
      if (used.has('rocCI')) s.push('Sensitivity and specificity at the cut-off were reported with exact (Clopper-Pearson) 95% CIs.');
      if (used.has('rocCombined')) s.push('The test variables were also combined into one score, the predicted probability of a logistic regression model.');
      if (used.has('rocCompare')) s.push('The AUCs were compared with the DeLong test for correlated ROC curves.');
      if (used.has('rocCat')) s.push('For categorical test variables, one category was taken as a positive result and the others as negative.');
      if (used.has('roc2x2')) s.push(`At the cut-off, each test result was cross-tabulated against the outcome in a 2×2 table and compared with the chi-square test, or Fisher's exact test when an expected count was below 5${used.has('roc2x2k') ? "; the agreement of the categorical tests with the outcome was measured with Cohen's kappa" : ''}.`);
    }
    [...used].filter(k => k.startsWith('rrM:') && k.length > 4).forEach(k => s.push(k.slice(4)));
    if (used.has('clt')) s.push('Variables with at least 30 patients in every group were treated as normally distributed (central limit theorem).');
    if (used.has('mwExact') || used.has('mwPerm')) s.push(`For small samples (up to 50 patients), the Mann-Whitney U test used ${used.has('mwExact') && used.has('mwPerm') ? 'its exact distribution or, with ties, a permutation test (20,000 permutations)' : used.has('mwExact') ? 'its exact distribution' : 'a permutation test (20,000 permutations)'}.`);
    if (used.has('boot')) s.push('Confidence intervals of median differences were obtained by the percentile bootstrap (2,000 resamples).');
    if (used.has('ffh')) s.push('Tables larger than 2 × 2 with small expected counts were analysed with the Fisher-Freeman-Halton exact test (Monte Carlo, 50,000 tables).');
    if (used.has('groupTrend')) s.push('A trend across the ordered groups was tested with the Jonckheere-Terpstra test (numeric variables), the Cochran-Armitage test (two categories) or the linear-by-linear association test.');
    if (o.completeCase) s.push('Only patients with complete data in every analysed variable were included (complete-case analysis).');
    if (o.padj === 'holm') s.push('P values between the groups were adjusted for multiple comparisons across the report with the Holm method.');
    else if (o.padj === 'bonferroni') s.push('P values between the groups were adjusted for multiple comparisons across the report with the Bonferroni method.');
    else if (o.fdr) s.push('P values between the groups were adjusted for multiple comparisons across the report with the Benjamini-Hochberg false discovery rate.');
    if (+o.confLevel && +o.confLevel !== 95) s.push(`Confidence intervals are ${o.confLevel}%.`);
    s.push(`A ${used.has('oneSided') ? 'one' : 'two'} tailed P value ≤ ${o.alpha} was considered statistically significant${used.has('oneSided') ? ` (testing whether the first group was ${o.alternative === 'greater' ? 'greater' : 'less'} than the second)` : ''}.`);
    return methodsFinish(s, used, cfg);
  }

  // dates as ISO text, d/m/y text or Excel serial numbers → [year, month]
  function ymOf(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5); return [d.getUTCFullYear(), d.getUTCMonth()]; }
    const s = String(v).trim(); let m = /^(\d{4})[-/.](\d{1,2})/.exec(s); if (m) return [+m[1], +m[2] - 1];
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s); if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return [y, +m[2] - 1]; }
    const t = Date.parse(s); if (isFinite(t)) { const d = new Date(t); return [d.getFullYear(), d.getMonth()]; }
    return null;
  }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function timelineSection(cfg, rows, groups, gl) {
    const col = cfg.timeline.col, ym = rows.map(r => ({ r, m: ymOf(r[col]) })).filter(x => x.m); if (ym.length < 3) return null;
    const key = m => m[0] * 12 + m[1], k0 = Math.min(...ym.map(x => key(x.m))), k1 = Math.max(...ym.map(x => key(x.m))); if (k1 - k0 > 120) return null;
    const months = Array.from({ length: k1 - k0 + 1 }, (_, i) => k0 + i), lab = k => `${MONTHS[k % 12]} ${Math.floor(k / 12)}`;
    const per = (groups.length > 1 ? groups : [null]).map(g => months.map(k => ym.filter(x => key(x.m) === k && (g === null || groupOf(cfg, x.r) === g)).length));
    let cum = 0; const tot = months.map((_, i) => per.reduce((t, p) => t + p[i], 0)), cumul = tot.map(v => (cum += v));
    const names = groups.length > 1 ? gl : ['Patients'];
    return { kind: 'timeline', title: `Enrolment of the patients over time (${lab(k0)} to ${lab(k1)})`, head: ['Month', ...names, ...(names.length > 1 ? ['Total'] : []), 'Cumulative'],
      rows: months.map((k, i) => [{ t: [lab(k)], b: true }, ...per.map(p => ({ t: [String(p[i])] })), ...(names.length > 1 ? [{ t: [String(tot[i])] }] : []), { t: [String(cumul[i])] }]),
      footnote: `Patients by the month of ${lowerFirst(plain(columnLabel(cfg, col)))}; ${rows.length - ym.length ? `${rows.length - ym.length} without a date` : 'every patient had a date'}.`,
      comment: `The ${ym.length} patients were enrolled over ${months.length} month${months.length > 1 ? 's' : ''}, from ${lab(k0)} to ${lab(k1)}, with a median of ${fmt(S.median(tot), 1)} patients per month.`,
      figures: [{ sig: true, caption: 'Number of patients enrolled per month', spec: { type: 'bar', categories: months.map(lab), yLabel: 'Patients enrolled', integer: true, series: per.map((p, i) => ({ name: names[i], values: p })), ...(names.length < 2 ? { legend: false } : {}) } }], meta: {} };
  }
  // caption of the flow diagram figure
  const FLOW_CAPTIONS = { consort: 'CONSORT flowchart of the enrolled patients', strobe: 'STROBE flow diagram of the study participants',
    stard: 'STARD flow diagram of the study participants', simple: 'Flowchart of the study participants', prisma: 'PRISMA 2020 flow diagram of the study selection',
    crossover: 'CONSORT flowchart of the crossover trial', cluster: 'CONSORT flowchart of the cluster-randomized trial' };
  const flowCaption = cfg => FLOW_CAPTIONS[(cfg.consort && cfg.consort.type) || 'consort'];

  function introText(cfg, gl, gN) {
    const c = cfg.consort, k = gl.length;
    if (!c || !c.enabled) return '';
    const type = c.type || 'consort';
    const ex = c.excluded.filter(e => +e.n > 0), exTotal = ex.reduce((s, e) => s + +e.n, 0);
    const exTxt = exTotal ? `; ${exTotal} were excluded (${ex.map(e => `${lowerFirst(e.text.trim())}: ${e.n}`).join('; ')})` : '';
    if (type === 'prisma') {
      const p = c.prisma || {}, v = x => +p[x] || 0, idf = v('db') + v('reg'), rem = v('dup') + v('auto') + v('other'), scr = idf - rem, sought = scr - v('scrExcl'), as = sought - v('notRetrieved');
      const rs = (p.reasons || []).filter(r => String(r.text).trim() && +r.n);
      return `The search identified ${idf} records (${v('db')} from databases and ${v('reg')} from registers); ${rem} were removed before screening${v('dup') ? ` (${v('dup')} duplicates)` : ''}. Of the ${scr} records screened, ${v('scrExcl')} were excluded. `
        + `${sought} reports were sought for retrieval${v('notRetrieved') ? `, of which ${v('notRetrieved')} could not be retrieved` : ''}, and ${as} were assessed for eligibility${rs.length ? `; ${rs.reduce((t, r) => t + +r.n, 0)} were excluded (${rs.map(r => `${lowerFirst(r.text.trim())}: ${r.n}`).join('; ')})` : ''}. `
        + `Finally, ${v('studies')} studies${v('reports') ? ` (${v('reports')} reports)` : ''} were included in the review.`;
    }
    if (type === 'crossover' || type === 'cluster') {
      const n = c.groups.map(g => +g.allocated || 0), cl = type === 'cluster' ? c.groups.map(g => +g.clusters || 0) : null;
      let t = `In this study, ${c.assessed} patients were assessed for eligibility${exTxt}. ${S.sum(n)} patients were randomized${cl ? ` in ${S.sum(cl)} clusters` : ''} to ${type === 'crossover' ? 'the treatment sequences' : 'the study groups'}: ${listJoin(gl.map((g, i) => `${n[i]} to ${g}${cl ? ` (${cl[i]} clusters)` : ''}`))}.`;
      if (type === 'crossover' && c.groups.some(g => g.p1 || g.p2)) t += ` ${gl.map((g, i) => `In sequence ${g}, patients received ${c.groups[i].p1 || 'the first treatment'} then, after ${c.washout ? `a washout of ${c.washout}` : 'a washout period'}, ${c.groups[i].p2 || 'the second treatment'}.`).join(' ')}`;
      const lost = c.groups.reduce((t2, g) => t2 + (+g.lost || 0), 0);
      if (lost) t += ` ${lost} patient${lost > 1 ? 's were' : ' was'} lost to follow-up.`;
      return t + ` Finally, ${listJoin(c.groups.map((g, i) => `${g.analysed} patients in ${gl[i]}`))} were analyzed.`;
    }
    if (type === 'simple') {
      const steps = c.steps.filter(st => String(st.text).trim());
      if (!steps.length) return '';
      const parts = steps.map(st => `${lowerFirst(st.text.trim())} (n=${+st.n || 0})${+st.exN > 0 ? `, with ${st.exN} ${st.exText ? lowerFirst(st.exText.trim()) : 'excluded'}` : ''}`);
      let t = `The flow of the study participants was as follows: ${parts.join('; then ')}.`;
      if (c.splitGroups && k > 1) t += ` Finally, ${c.groups.map((g, i) => `${g.analysed} patients in ${gl[i]}`).join(', ')} were analyzed.`;
      return t;
    }
    if (type === 'stard') {
      const b = c.stard.branches, n = x => +x || 0;
      const present = b.reduce((s, x) => s + n(x.present), 0), absent = b.reduce((s, x) => s + n(x.absent), 0), noRef = b.reduce((s, x) => s + n(x.noRef), 0);
      let t = `In this study, ${c.assessed} participants were potentially eligible${exTxt}. ${c.stard.tested} participants received the index test, which was positive in ${n(b[0].n)}, negative in ${n(b[1].n)}`;
      t += n(b[2].n) ? ` and inconclusive in ${n(b[2].n)}.` : '.';
      if (noRef) t += ` ${noRef} participant${noRef > 1 ? 's' : ''} did not receive the reference standard.`;
      return t + ` According to the reference standard, the target condition was present in ${present} and absent in ${absent} participants.`;
    }
    if (type === 'strobe') {
      const inc = c.groups.map(g => +g.allocated);
      let t = `In this study, ${c.assessed} individuals were potentially eligible${exTxt}. ${exTotal ? 'The remaining' : 'All'} ${S.sum(inc)} participants were included${k > 1 ? `: ${listJoin(gl.map((g, i) => `${inc[i]} in ${g}`))}` : ''}.`;
      const lost = c.groups.map((g, i) => ({ g: gl[i], n: +g.lost || 0, why: g.lostReason, ex: +g.excludedAnalysis || 0, exWhy: g.excludedReason }));
      if (lost.every(l => !l.n && !l.ex)) return t + ' All included participants were analyzed.';
      if (k === 1) {
        const l = lost[0];
        if (l.n) t += ` ${l.n} participant${l.n > 1 ? 's were' : ' was'} lost to follow-up or had missing data${l.why ? ` (${l.why.trim()})` : ''}.`;
        if (l.ex) t += ` ${l.ex} participant${l.ex > 1 ? 's were' : ' was'} excluded from analysis${l.exWhy ? ` (${l.exWhy.trim()})` : ''}.`;
        return t + ` Finally, ${c.groups[0].analysed} participants were analyzed.`;
      }
      lost.forEach(l => {
        if (l.n) t += ` In ${l.g}, ${l.n} participant${l.n > 1 ? 's were' : ' was'} lost to follow-up or had missing data${l.why ? ` (${l.why.trim()})` : ''}.`;
        if (l.ex) t += ` In ${l.g}, ${l.ex} participant${l.ex > 1 ? 's were' : ' was'} excluded from analysis${l.exWhy ? ` (${l.exWhy.trim()})` : ''}.`;
      });
      return t + ` Finally, ${c.groups.map((g, i) => `${g.analysed} participants in ${gl[i]}`).join(', ')} were analyzed.`;
    }
    let t = `In this study, ${c.assessed} patients were assessed for eligibility`;
    if (exTotal) t += `; ${exTotal} patients were excluded (${ex.map(e => `${lowerFirst(e.text.trim())}: ${e.n}`).join('; ')})`;
    const alloc = c.groups.map(g => +g.allocated);
    if (k === 1) {
      // one group: enrolled, followed up and analysed
      const g = c.groups[0], lost = +g.lost || 0, exA = +g.excludedAnalysis || 0;
      t += `. ${exTotal ? 'The remaining' : 'All'} ${alloc[0]} patients were enrolled.`;
      if (lost) t += ` ${lost} patient${lost > 1 ? 's were' : ' was'} lost to follow-up${g.lostReason ? ` (${g.lostReason.trim()})` : ''}.`;
      if (exA) t += ` ${exA} patient${exA > 1 ? 's were' : ' was'} excluded from analysis${g.excludedReason ? ` (${g.excludedReason.trim()})` : ''}.`;
      return t + (lost || exA ? ` Finally, ${g.analysed} patients were analyzed statistically.` : ' All enrolled patients were followed up and analyzed statistically.');
    }
    const equal = alloc.every(a => a === alloc[0]);
    t += `. ${exTotal ? 'The remaining' : 'All'} ${S.sum(alloc)} patients were randomly allocated into ${nWord(k)} ${equal ? `equal groups (${alloc[0]} patients in each)` : `groups (${gl.map((g, i) => `${g}: ${alloc[i]}`).join(', ')})`}.`;
    const lost = c.groups.map((g, i) => ({ g: gl[i], n: +g.lost || 0, why: g.lostReason, ex: +g.excludedAnalysis || 0, exWhy: g.excludedReason }));
    if (lost.every(l => !l.n && !l.ex)) t += ' All allocated patients were followed up and analyzed statistically.';
    else {
      lost.forEach(l => {
        if (l.n) t += ` In ${l.g}, ${l.n} patient${l.n > 1 ? 's were' : ' was'} lost to follow-up${l.why ? ` (${l.why.trim()})` : ''}.`;
        if (l.ex) t += ` In ${l.g}, ${l.ex} patient${l.ex > 1 ? 's were' : ' was'} excluded from analysis${l.exWhy ? ` (${l.exWhy.trim()})` : ''}.`;
      });
      t += ` Finally, ${c.groups.map((g, i) => `${g.analysed} patients in ${gl[i]}`).join(', ')} were analyzed statistically.`;
    }
    return t;
  }

  // intervals at another confidence level: every "95% CI" / "95% confidence" in the output takes the chosen level
  function relabelCI(x, c) {
    c = +c; if (!c || c === 95) return x;
    const seen = new Set(), re = /\b95% (CI|confidence)/g;
    const walk = o => { if (typeof o === 'string') return o.replace(re, `${c}% $1`); if (!o || typeof o !== 'object' || seen.has(o)) return o; seen.add(o);
      if ((typeof HTMLCanvasElement !== 'undefined' && o instanceof HTMLCanvasElement) || ArrayBuffer.isView(o)) return o;
      for (const k of Object.keys(o)) { const v = o[k]; if (typeof v === 'string' || (v && typeof v === 'object')) o[k] = walk(v); } return o; };
    return walk(x);
  }
  // finishing touches on every comment of the report: varied wording, plain language, your phrase dictionary, word limits and key findings
  const VARY = [
    [/\bwas (in|not )significantly different\b/g, ['did not differ significantly', 'showed no significant difference']],
    [/\bwere (in|not )significantly different\b/g, ['did not differ significantly', 'showed no significant differences']],
    [/\bwas significantly higher in\b/g, ['was significantly greater in']],
    [/\bwas significantly lower in\b/g, ['was significantly smaller in']],
    [/\bThe groups were comparable regarding\b/g, ['There was no significant difference between the groups regarding', 'The groups were similar regarding']]
  ];
  const sentencesOf = t => (String(t || '').match(/[^.!?]+(?:\.(?=\d)[^.!?]*)*[.!?]+(?:\s+|$)|[^.!?]+$/g) || []).map(x => x.trim()).filter(Boolean);
  const trimWords = (t, n) => { if (!n || !t) return t; const ss = sentencesOf(t), out = []; let w = 0;
    for (const x of ss) { const c = x.split(/\s+/).length; if (out.length && w + c > n) break; out.push(x); w += c; } return out.join(' '); };
  // the common abbreviations used in a table (its row names and headings), defined in its footnote
  const TAB_ABBR = [['BMI', 'Body mass index'], ['ASA', 'American Society of Anesthesiologists physical status'], ['Hb', 'Haemoglobin'], ['HbA1c', 'Glycated haemoglobin'], ['Hct', 'Haematocrit'], ['WBCs', 'White blood cells'], ['WBC', 'White blood cells'], ['RBCs', 'Red blood cells'], ['RBC', 'Red blood cells'], ['PLT', 'Platelets'],
    ['CRP', 'C-reactive protein'], ['ESR', 'Erythrocyte sedimentation rate'], ['PCT', 'Procalcitonin'], ['IL-6', 'Interleukin-6'], ['IL6', 'Interleukin-6'], ['NLR', 'Neutrophil-to-lymphocyte ratio'], ['ALT', 'Alanine aminotransferase'], ['AST', 'Aspartate aminotransferase'], ['ALP', 'Alkaline phosphatase'], ['GGT', 'Gamma-glutamyl transferase'],
    ['INR', 'International normalised ratio'], ['PT', 'Prothrombin time'], ['aPTT', 'Activated partial thromboplastin time'], ['BUN', 'Blood urea nitrogen'], ['eGFR', 'Estimated glomerular filtration rate'], ['FBG', 'Fasting blood glucose'], ['RBG', 'Random blood glucose'], ['LDL', 'Low-density lipoprotein'], ['HDL', 'High-density lipoprotein'], ['TG', 'Triglycerides'],
    ['TSH', 'Thyroid-stimulating hormone'], ['SBP', 'Systolic blood pressure'], ['DBP', 'Diastolic blood pressure'], ['MAP', 'Mean arterial pressure'], ['HR', 'Heart rate'], ['SpO2', 'Peripheral oxygen saturation'], ['SpO₂', 'Peripheral oxygen saturation'], ['ETCO2', 'End-tidal carbon dioxide'], ['GCS', 'Glasgow Coma Scale'],
    ['VAS', 'Visual analogue scale'], ['NRS', 'Numeric rating scale'], ['SOFA', 'Sequential Organ Failure Assessment'], ['APACHE', 'Acute Physiology and Chronic Health Evaluation'], ['ICU', 'Intensive care unit'], ['LOS', 'Length of stay'], ['PONV', 'Postoperative nausea and vomiting'], ['PACU', 'Post-anaesthesia care unit'],
    ['IHD', 'Ischaemic heart disease'], ['DM', 'Diabetes mellitus'], ['HTN', 'Hypertension'], ['COPD', 'Chronic obstructive pulmonary disease'], ['CKD', 'Chronic kidney disease'], ['CHF', 'Congestive heart failure'], ['AF', 'Atrial fibrillation'], ['DVT', 'Deep vein thrombosis'], ['PE', 'Pulmonary embolism'], ['UTI', 'Urinary tract infection'], ['SSI', 'Surgical site infection'],
    ['NYHA', 'New York Heart Association'], ['EF', 'Ejection fraction'], ['LVEF', 'Left ventricular ejection fraction'], ['ECOG', 'Eastern Cooperative Oncology Group'], ['PHQ-9', 'Patient Health Questionnaire-9'], ['GAD-7', 'Generalised Anxiety Disorder-7'], ['HADS', 'Hospital Anxiety and Depression Scale'], ['QoR-15', 'Quality of Recovery-15'], ['TAP', 'Transversus abdominis plane'], ['ESP', 'Erector spinae plane']];
  ABBR_MORE.forEach(([a, full]) => { if (!/\s/.test(a) && !TAB_ABBR.some(x => x[0] === a)) TAB_ABBR.push([a, full]); });
  function abbrFootnotes(r, o) { if (o.abbrFoot === false) return r;
    (r.sections || []).forEach(s0 => { if (!s0.rows || !s0.rows.length) return; const txt = [...(s0.head || []).map(h => typeof h === 'string' ? h : [].concat(h.t || '').join(' ')), ...s0.rows.map(rw => rw[0] ? [].concat(rw[0].t || '').join(' ') : ''), ...s0.rows.map(rw => rw[1] ? [].concat(rw[1].t || '').join(' ') : ''), s0.title || ''].join(' | '), foot = s0.footnote || '';
      const seen = new Set(), add = []; TAB_ABBR.forEach(([a, full]) => { if (seen.has(full)) return; const re = new RegExp(`(^|[^A-Za-z0-9])${a.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}(?![A-Za-z0-9])`); if (re.test(txt) && !new RegExp(`(^|[ ,(])${a.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}: `).test(foot)) { seen.add(full); add.push(`${a}: ${full}`); } });
      if (add.length) s0.footnote = foot.trim() ? `${foot.trim().replace(/\.\s*$/, '')}, ${add.join(', ')}.` : `${add.join(', ')}.`; });
    return r; }
  // the direction of a comparison between two groups: "higher in Group II than Group I" said the other way round, "lower in Group I than Group II"
  // ('first': the first group of the table named first; 'last': the last group first; 'reverse': every comparison turned round); the values in
  // the brackets that follow ("60% vs 34%") swap with the groups
  const OPP = [['higher', 'lower'], ['greater', 'smaller'], ['longer', 'shorter'], ['larger', 'smaller'], ['better', 'worse'], ['more frequent', 'less frequent'], ['more common', 'less common'], ['more', 'less'], ['increased', 'decreased']];
  const oppOf = w => { for (const [a, b] of OPP) { if (w === a) return b; if (w === b) return a; } return w; };
  function flipComparisons(t, gl, mode) {
    if (!t || !gl || gl.length < 2 || !mode || mode === 'as') return t;
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), G = [...gl].sort((a, b) => b.length - a.length).map(esc).join('|');
    const W = 'more frequent|less frequent|more common|less common|higher|lower|greater|smaller|longer|shorter|larger|better|worse|increased|decreased|more|less';
    const re = new RegExp(`\\b(${W}) in (${G}) than (in )?(${G})(?![A-Za-z])( \\(([^()]*?) vs ([^()]*?)([;,)]))?`, 'g');
    return t.replace(re, (m, w, a, inn, b, br, v1, v2, end) => { const ia = gl.indexOf(a), ib = gl.indexOf(b);
      const flip = mode === 'reverse' || (mode === 'first' && ia > ib) || (mode === 'last' && ia < ib); if (!flip || ia < 0 || ib < 0 || a === b) return m;
      return `${oppOf(w)} in ${b} than ${inn || ''}${a}${br ? ` (${v2} vs ${v1}${end}` : ''}`; }); }
  function polish(r, o) {
    if (!r || !r.sections) return r;
    const dict = String(o.phraseDict || '').split(/\n/).map(l => l.split(/\s*(?:=>|→)\s*/)).filter(x => x.length === 2 && x[0].trim()).map(([a, b]) => [a.trim(), b.trim()]);
    const seen = VARY.map(() => 0);
    const fix = t => {
      if (!t) return t;
      if (o.varyWording) VARY.forEach(([re, alts], i) => { t = t.replace(re, m => { const n = seen[i]++ % (alts.length + 1); return n === 0 ? m : alts[n - 1]; }); });
      if (o.commentTone === 'plain') t = t.replace(/\b(was|were) (in|not )significantly different\b/g, '$1 not clearly different').replace(/\bdid not differ significantly\b/g, 'did not clearly differ')
        .replace(/\bno significant difference/g, 'no clear difference').replace(/\binsignificant(ly)?\b/g, 'not clear$1').replace(/\bsignificantly\b/g, 'clearly').replace(/\bsignificant\b/g, 'clear');
      // cautious: hedged wording; confident: direct wording (round 24)
      if (o.commentTone === 'cautious') t = t.replace(/\b(was|were) significantly (higher|lower|longer|shorter|greater|smaller|more|less)\b/g, '$1 found to be significantly $2').replace(/\bwas significantly associated\b/g, 'appeared to be significantly associated')
        .replace(/\b(changed|increased|decreased|improved|differed) significantly\b/g, (m, w) => `appeared to ${({ changed: 'change', increased: 'increase', decreased: 'decrease', improved: 'improve', differed: 'differ' })[w]} significantly`)
        .replace(/\bThere was no significant\b/g, 'There was no evidence of a significant');
      if (o.commentTone === 'confident') t = t.replace(/\b(was|were) found to be\b/g, '$1').replace(/\bappeared to (be |have )?/g, '').replace(/\bmay (suggest|indicate)\b/g, '$1s').replace(/\binsignificantly different\b/g, 'not different').replace(/\binsignificant\b/g, 'not significant');
      dict.forEach(([a, b]) => { t = t.split(a).join(b); });
      if (o.commentDir && o.commentDir !== 'as') t = flipComparisons(t, r.groups, o.commentDir);
      return t;
    };
    r.sections.forEach(sec => {
      sec.comment = trimWords(fix(sec.comment), +o.comMaxWords || 0); sec.autoComment = sec.comment;
      // numbered key findings: the sentences reporting a significant result
      if (o.keyFindings) sec.findings = sentencesOf(sec.comment).filter(x => /\b(significant(ly)?|clear(ly)?)\b/.test(x) && !/\b(in|not |non-)significant|no significant|not clear|no clear|insignificant/.test(x)).slice(0, 5);
    });
    ['summary', 'narrative'].forEach(kk => { if (r[kk]) r[kk] = fix(r[kk]); });
    if (r.abstract) r.abstract = trimWords(fix(r.abstract), +o.absMaxWords || 0);
    return r;
  }
  // per-figure settings of step 7 (log scale, shape), and the forest plot of every effect (standardized, two groups)
  function figExtras(r, cfg) {
    if (!r || !r.sections) return r;
    r.sections.forEach(sec => sec.figures.forEach(f => { const v = f.vid && cfg.variables.find(x => x.id === f.vid || String(f.vid).startsWith(x.id + '_')); if (!v) return;
      if (v.logY) f.spec.logY = true; if (v.aspect) f.spec.aspect = v.aspect; }));
    if (cfg.options.figForestAll) {
      const rowsF = [];
      r.sections.filter(s => s.kind === 'single' && s.meta && s.meta.res).forEach(s => s.meta.res.forEach(x => {
        if (x.gv && x.gv.length !== 2) return;
        if (x.num) { const [a, b] = x.num.desc; if (!(a.n > 1 && b.n > 1)) return; const N = a.n + b.n, sp = Math.sqrt(((a.n - 1) * a.sd ** 2 + (b.n - 1) * b.sd ** 2) / (N - 2)), g = (1 - 3 / (4 * N - 9)) * (a.mean - b.mean) / sp, se = Math.sqrt(N / (a.n * b.n) + g * g / (2 * N));
          if (isFinite(g)) rowsF.push({ label: plain(x.v.label), est: g, lo: g - S.ZC() * se, hi: g + S.ZC() * se, p: x.num.p, kind: 'Hedges g' }); }
        else if (x.cat && x.cat.table.length === 2) { let [[A, C]] = x.cat.table, [n1, n2] = x.cat.ns, B = n1 - A, D = n2 - C; if ([A, B, C, D].some(v => v === 0)) { A += 0.5; B += 0.5; C += 0.5; D += 0.5; }
          const lor = Math.log(A * D / (B * C)), se = Math.sqrt(1 / A + 1 / B + 1 / C + 1 / D), k2 = Math.sqrt(3) / Math.PI;
          if (isFinite(lor)) rowsF.push({ label: `${plain(x.v.label)} (${x.levels[0]})`, est: lor * k2, lo: (lor - S.ZC() * se) * k2, hi: (lor + S.ZC() * se) * k2, p: x.cat.p, kind: 'from the OR' }); }
      }));
      if (rowsF.length >= 2) {
        const gl = cfg.groupOrder.filter(g => cfg.groupInclude[g] !== false).map(g => cfg.groupLabels[g] || g), F2 = v => fmt(v, 2), al = cfg.options.alpha;
        r.sections.push({ kind: 'forestAll', title: `Standardized differences between ${gl[0]} and ${gl[1]}`, head: ['Variable', 'Standardized difference (95% CI)', 'Measure', 'P value'],
          rows: rowsF.map(q => [{ t: [q.label], b: true }, { t: [`${F2(q.est)} (${F2(q.lo)} to ${F2(q.hi)})`] }, { t: [q.kind] }, { t: [fmtP(q.p, al)] }]),
          footnote: `Positive values are higher in ${gl[0]}; binary variables are converted from the log odds ratio (× √3 / π, Chinn 2000).`, comment: '',
          figures: [{ sig: true, caption: `Forest plot of the standardized differences between ${gl[0]} and ${gl[1]}`, spec: { type: 'forest', ref: 0, xLabel: `Standardized difference (${gl[0]} − ${gl[1]})`, valHead: 'd (95% CI)', alpha: al,
            rows: rowsF.map(q => ({ label: q.label, est: q.est, lo: q.lo, hi: q.hi, p: q.p, text: `${F2(q.est)} (${F2(q.lo)} to ${F2(q.hi)})` })) } }], meta: {} });
      }
    }
    return r;
  }
  const whyLast = r => { (r.sections || []).forEach(s => { if (s.why) { s.footnote = `${String(s.footnote || '').trim().replace(/([^.])$/, '$1.')} ${s.why}`.trim(); delete s.why; } }); return r; };
  const run2 = (data, cfg) => whyLast(abbrFootnotes(polish(figExtras(relabelCI(run(data, cfg), cfg.options.confLevel), cfg), cfg.options), cfg.options)), explore2 = (data, cfg, xo) => relabelCI(explore(data, cfg, xo), cfg.options.confLevel);
  // repeated-measures tables with the timepoints as columns: each group (or the group's value, its change and P) becomes a row;
  // "P (within group)" becomes a last column, "P (time vs first)" a row per group, and an overall test a row across the timepoints
  function timepointsAsColumns(s) {
    if (!s || s.kind !== 'repeated' || s.tpCols) return s;
    if (s.meta && s.meta.cat && s.meta.cells && !s.meta.binary) {
      const M = s.meta, tps = M.tps, T = tps.length, al = M.alpha ?? 0.05, P = p => isFinite(p) ? fmtP(p, al) : '—', many = M.sets.length > 1, rows = [];
      M.sets.forEach((name, gi) => {
        if (many) rows.push([{ t: [name], b: true, left: true, span: T + 1 }]);
        M.show.forEach((l, li) => rows.push([{ t: [l], b: true, left: true }, ...tps.map((_, t) => ({ t: [M.cells[gi][t][li]] }))]));
        const w = M.within[gi] || {};
        if (w.post && w.post.length) { const refs = [...new Set(w.post.map(q => q.a))]; refs.forEach(a => rows.push([{ t: [`P value (vs ${tps[a]})`], b: true, left: true }, ...tps.map((_, t) => { const q = w.post.find(x => x.a === a && x.b === t); return { t: [q ? P(q.p) : ''] }; })])); }
        if (isFinite(w.p)) rows.push([{ t: [`P value over time${w.test ? ` (${w.test})` : ''}`], b: true, left: true }, { t: [P(w.p)], span: T }]); });
      if (many && M.between && M.between.length) rows.push([{ t: ['P value (between the groups)'], b: true, left: true }, ...tps.map((_, t) => ({ t: [P((M.between[t] || {}).p)] }))]);
      return { ...s, head: ['', ...tps], rows, tpCols: true };
    }
    if (s.meta && s.meta.cat && s.meta.levels && s.meta.levels.length > 2 && s.head.length > 2 && !String(s.head[1] && s.head[1].t !== undefined ? s.head[1].t : s.head[1]).trim()) {
      // time and category in two columns: one label "time: category" per row
      let tp = ''; const rows = s.rows.map(r => { const a = [].concat(r[0].t).join(' ').trim(), b = [].concat((r[1] || {}).t || '').join(' ').trim(); if (a) tp = a; return [{ ...r[0], t: [b ? `${tp}: ${b}` : a] }, ...r.slice(2)]; });
      return timepointsAsColumns({ ...s, head: [s.head[0], ...s.head.slice(2)], rows, meta: { ...s.meta, levels: null } }); }
    const txt = c => [].concat(c && c.t !== undefined ? c.t : c ?? '').join(' ').trim();
    const H = s.head.map(h => typeof h === 'string' ? { t: h } : { ...h }), W = H.length;
    if (H.some(h => (h.span || 1) > 1)) return s;
    const data = [], extra = [];
    for (const r of s.rows) { if (!extra.length && r.length === W && r.every(c => !(c.span > 1) && !(c.rs > 1))) data.push(r); else extra.push(r); }
    if (data.length < 2 || extra.some(r => r.some(c => c.rs > 1))) return s;
    const n = data.length, longest = Math.max(...H.slice(1).map(h => txt(h).length)), head = [{ ...H[0], w: Math.min(2.4, Math.max(1.2, longest / 14)) }, ...data.map(r => ({ t: r[0].t, b: r[0].b }))], rows = [];
    for (let j = 1; j < W; j++) rows.push([{ t: [].concat(H[j].t), b: true, left: true }, ...data.map(r => ({ ...r[j], rs: undefined, span: undefined }))]);
    let within = null; const vs = [], tail = [];
    extra.forEach(r => { const lab = txt(r[0]), cells = r.slice(1).filter(c => !(c.span > 1 && !txt(c))), m = /^P \((.+) vs (.+)\)$/.exec(lab);
      if (/^P \(within group\)$/i.test(lab)) within = cells;
      else if (m) vs.push({ tp: m[1], ref: m[2], cells });
      else tail.push([{ ...r[0], left: true }, { ...(r[1] || { t: [''] }), span: n }]); });
    const k = within ? within.length : vs.length ? vs[0].cells.length : 0, gName = i => txt(H[i + 1]).replace(/\s*\(n\s*=\s*\d+\)\s*$/, '');
    if (k) { const ref = vs.length ? vs[0].ref : txt(data[0][0]);
      const pRows = vs.length ? [...Array(k)].map((_, i) => [{ t: [`P vs ${ref} (${gName(i)})`], left: true }, ...data.map(r => { const hit = vs.find(v => v.tp === txt(r[0])); return hit ? hit.cells[i] || { t: ['—'] } : { t: [txt(r[0]) === ref ? '—' : ''] }; })]) : [];
      rows.splice(k, 0, ...pRows); }
    if (within) { head.push({ t: 'P (within group)' }); rows.forEach((row, i) => row.push(i < k ? within[i] : { t: [''] })); tail.forEach(row => { row[1] = { ...row[1], span: n + 1 }; }); }
    return { ...s, head, rows: [...rows, ...tail], tpCols: true };
  }
  const HX = { encode, encodeOwn, eventName, pTxt, plain, lowerFirst, cap, listJoin, fmt, fmtP, columnLabel, columnKind, levelsOf, toNum, toCat, S, ROC_CUT, selectModel };
  return { flipComparisons, pastTense, numWords9, HX: () => HX, timepointsAsColumns, unitOfText, run: run2, explore: explore2, relabelCI, trimWords, sentencesOf, parseValueLabels, withValueLabels, filterRows, selectionOn, condText, filterText, FILTER_OPS, outFence, OUT_RULE, groupOf, ALL_GROUP, isGroupCol, normalityTest, significantSentences, fmt, fmtP, toNum, toCat, POSITIVE, NONNORMAL_SHARE, columnLabel, columnKind, levelsOf, isNumberColumn };
})();
