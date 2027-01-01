/* ProfEasyStat — built-in example datasets (simulated, reproducible) */
const Examples = (() => {
  // seeded generator so every user gets the same example data
  function rng(seed) {
    let s = seed >>> 0;
    const u = () => { s = (s * 1664525 + 1013904223) >>> 0; return (s + 0.5) / 4294967296; };
    const n = (m = 0, sd = 1) => m + sd * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
    return {
      u, n,
      int: (a, b) => a + Math.floor(u() * (b - a + 1)),
      pick: (arr, w) => { if (!w) return arr[Math.floor(u() * arr.length)]; let x = u() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < arr.length; i++) { x -= w[i]; if (x < 0) return arr[i]; } return arr[arr.length - 1]; },
      yes: p => u() < p ? 'Yes' : 'No',
      // occasional blank cell, as in real mastersheets
      miss: (v, p = 0.03) => u() < p ? null : v
    };
  }
  const r1 = v => Math.round(v * 10) / 10, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  const LIST = [
    {
      id: 'knee-oa-rct', name: 'Two-group RCT — knee osteoarthritis',
      flow: { type: 'consort', excluded: [{ text: 'Not meeting inclusion criteria', n: 14 }, { text: 'Declined to participate', n: 6 }], groups: [{ lost: 2, lostReason: 'Moved away (n=1), withdrew consent (n=1)' }, { lost: 1, lostReason: 'Withdrew consent' }] },
      description: 'PRP versus hyaluronic acid injection, 60 patients. Baseline data, WOMAC and VAS at 4 timepoints, complications, satisfaction.',
      title: 'Platelet-rich plasma versus hyaluronic acid injection for knee osteoarthritis: a randomized controlled trial',
      levels: { Satisfaction: ['Poor', 'Fair', 'Good', 'Excellent'], KL_grade: ['II', 'III'] },
      advanced: [{ type: 'ancova', outcome: 'WOMAC_M6', predictors: ['WOMAC_baseline', 'Age_years'] }],
      rows() {
        const R = rng(101), out = [];
        ['PRP', 'HA'].forEach((g, gi) => { for (let i = 0; i < 30; i++) {
          const base = R.n(62, 9), vas0 = clamp(Math.round(R.n(7, 1)), 4, 10), gain = gi ? 0.55 : 1;
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(58, 7)), Sex: R.pick(['Female', 'Male'], [65, 35]),
            BMI_kg_m2: r1(R.n(30, 3.5)), Diabetes: R.yes(0.3), KL_grade: R.pick(['II', 'III'], [55, 45]),
            WOMAC_baseline: r1(base), WOMAC_M1: r1(base - 10 * gain + R.n(0, 6)), WOMAC_M3: r1(base - 17 * gain + R.n(0, 7)), WOMAC_M6: R.miss(r1(base - 20 * gain + R.n(0, 8))),
            VAS_baseline: vas0, VAS_M1: clamp(Math.round(vas0 - 2 * gain + R.n(0, 1)), 0, 10), VAS_M3: clamp(Math.round(vas0 - 3.2 * gain + R.n(0, 1.2)), 0, 10), VAS_M6: clamp(Math.round(vas0 - 3.6 * gain + R.n(0, 1.4)), 0, 10),
            Complications: R.yes(gi ? 0.07 : 0.13), Satisfaction: R.pick(['Poor', 'Fair', 'Good', 'Excellent'], gi ? [15, 35, 35, 15] : [5, 20, 45, 30]) });
        } });
        return out;
      }
    },
    {
      id: 'postop-analgesia-3arm', name: 'Three-group RCT — postoperative analgesia',
      flow: { type: 'consort', excluded: [{ text: 'Not meeting inclusion criteria', n: 11 }, { text: 'Declined to participate', n: 4 }, { text: 'Surgery cancelled', n: 2 }] },
      description: 'Control, dexmedetomidine and ketamine, 75 patients. Pain scores at 5 timepoints, blood pressure over time, rescue analgesia, morphine use.',
      title: 'Dexmedetomidine versus ketamine as adjuvants for postoperative analgesia after abdominal surgery',
      options: { within: true, chiPost: true },
      levels: { ASA: ['I', 'II', 'III'] },
      advanced: [{ type: 'logistic', outcome: 'Rescue_analgesia', positive: 'Yes', predictors: ['Group', 'Age_years', 'Surgery_duration_min'], univariable: true }],
      rows() {
        const R = rng(202), out = [];
        ['Control', 'Dexmedetomidine', 'Ketamine'].forEach((g, gi) => { for (let i = 0; i < 25; i++) {
          const eff = [0, 2.2, 1.5][gi], map0 = R.n(92, 8);
          const pain = h => clamp(Math.round(R.n(6.5 - eff * Math.exp(-h / 14) - h * 0.12, 1.2)), 0, 10);
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(45, 11)), Sex: R.pick(['Male', 'Female']), ASA: R.pick(['I', 'II', 'III'], [45, 45, 10]),
            Weight_kg: r1(R.n(78, 11)), Surgery_duration_min: Math.round(R.n(120, 25)),
            Pain_0h: pain(0), Pain_2h: pain(2), Pain_6h: pain(6), Pain_12h: pain(12), Pain_24h: pain(24),
            MAP_baseline: Math.round(map0), MAP_30min: Math.round(map0 - [2, 9, 1][gi] + R.n(0, 5)), MAP_60min: Math.round(map0 - [1, 11, 0][gi] + R.n(0, 5)),
            Rescue_analgesia: R.yes([0.72, 0.28, 0.44][gi]), Nausea: R.yes([0.32, 0.12, 0.28][gi]),
            Morphine_mg: R.miss(r1(Math.exp(R.n([2.4, 1.6, 1.9][gi], 0.45)))) });
        } });
        return out;
      }
    },
    {
      id: 'sepsis-biomarkers', name: 'Diagnostic study — biomarkers of sepsis',
      flow: { type: 'strobe', excluded: [{ text: 'Age < 18 years', n: 7 }, { text: 'Immunosuppression', n: 9 }, { text: 'Antibiotics > 24 h before admission', n: 12 }], groups: [{ description: 'Sepsis (Sepsis-3 criteria)' }, { description: 'ICU patients without infection' }] },
      description: 'Sepsis versus non-sepsis ICU patients, 90 patients. Skewed lab markers (CRP, procalcitonin, lactate), SOFA score, ICU stay, mortality. Good for ROC and logistic regression.',
      title: 'Diagnostic and prognostic value of procalcitonin and C-reactive protein in critically ill patients with sepsis',
      advanced: [
        { type: 'roc', outcome: 'Group', positive: 'Sepsis', predictors: ['CRP_mg_L', 'PCT_ng_mL', 'Lactate_mmol_L'] },
        { type: 'logistic', outcome: 'Mortality', positive: 'Yes', predictors: ['Age_years', 'SOFA_score', 'PCT_ng_mL'], univariable: true }
      ],
      rows() {
        const R = rng(303), out = [];
        [['Sepsis', 40], ['Non-sepsis', 50]].forEach(([g, n], gi) => { for (let i = 0; i < n; i++) {
          const sev = gi ? R.n(0, 1) : R.n(1.2, 1), sofa = clamp(Math.round(R.n(gi ? 4 : 8, 2.5)), 0, 20);
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(gi ? 55 : 61, 13)), Sex: R.pick(['Male', 'Female'], [55, 45]),
            CRP_mg_L: r1(Math.exp(R.n(gi ? 3.3 : 4.6, 0.7))), PCT_ng_mL: Math.round(Math.exp(R.n(gi ? -1.2 : 1.1, 1)) * 100) / 100,
            WBC_10e9_L: r1(R.n(gi ? 10.5 : 15, 4)), Lactate_mmol_L: r1(Math.exp(R.n(gi ? 0.5 : 1.1, 0.4))),
            SOFA_score: sofa, ICU_stay_days: Math.max(1, Math.round(Math.exp(R.n(gi ? 1.4 : 2.1, 0.5)))),
            Mortality: R.u() < 1 / (1 + Math.exp(-(-4.2 + 0.32 * sofa + 0.25 * sev))) ? 'Yes' : 'No' });
        } });
        return out;
      }
    },
    {
      id: 'oncology-survival', name: 'Survival study — two chemotherapy regimens',
      flow: { type: 'consort', excluded: [{ text: 'Not meeting inclusion criteria', n: 18 }, { text: 'Declined to participate', n: 7 }], groups: [{ excludedAnalysis: 1, excludedReason: 'Never received treatment' }, { excludedAnalysis: 2, excludedReason: 'Never received treatment' }] },
      description: 'Regimen A versus regimen B, 90 patients. Stage, ECOG, tumour size over time, response, follow-up time and death. Good for Kaplan-Meier survival.',
      title: 'Overall survival with regimen A versus regimen B in advanced solid tumours',
      levels: { Stage: ['II', 'III', 'IV'], ECOG: ['0', '1', '2'], Response: ['CR', 'PR', 'SD', 'PD'] },
      advanced: [{ type: 'survival', outcome: 'Follow_up_months', event: 'Death', positive: 'Yes', at: '24' }],
      rows() {
        const R = rng(404), out = [];
        ['Regimen A', 'Regimen B'].forEach((g, gi) => { for (let i = 0; i < 45; i++) {
          const stage = R.pick(['II', 'III', 'IV'], [25, 40, 35]), hz = (gi ? 0.032 : 0.055) * (stage === 'IV' ? 1.8 : stage === 'III' ? 1.2 : 0.8);
          const tDeath = -Math.log(R.u()) / hz, tCens = 6 + R.u() * 42, died = tDeath <= tCens;
          const size0 = R.n(6.2, 1.6), shrink = gi ? 0.65 : 0.82;
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(57, 10)), Sex: R.pick(['Male', 'Female']), Stage: stage,
            ECOG: R.pick(['0', '1', '2'], [35, 45, 20]), Tumor_size_baseline: r1(size0), Tumor_size_M3: r1(size0 * (shrink + R.n(0, 0.1))), Tumor_size_M6: R.miss(r1(size0 * (shrink * shrink + R.n(0, 0.12))), 0.08),
            Response: R.pick(['CR', 'PR', 'SD', 'PD'], gi ? [12, 40, 30, 18] : [5, 30, 35, 30]),
            Follow_up_months: r1(Math.min(tDeath, tCens)), Death: died ? 'Yes' : 'No' });
        } });
        return out;
      }
    },
    {
      id: 'dose-response-4arm', name: 'Four-group study — small, non-normal data',
      flow: { type: 'simple', steps: [{ text: 'Patients screened', n: 61, exText: 'Excluded: not eligible', exN: 13 }, { text: 'Randomized into four groups', n: 48, exText: '', exN: 0 }], splitGroups: true },
      description: 'Control and three doses, 48 patients (12 per group). Skewed inflammatory markers before and after treatment, adverse events. Shows non-parametric tests and post hoc options.',
      title: 'Dose-dependent anti-inflammatory effect of drug X: a four-arm pilot study',
      options: { dunn: true, within: true },
      rows() {
        const R = rng(505), out = [];
        ['Control', 'Low dose', 'Medium dose', 'High dose'].forEach((g, gi) => { for (let i = 0; i < 12; i++) {
          const il0 = Math.exp(R.n(3, 0.6)), crp0 = Math.exp(R.n(2.5, 0.8)), sym0 = R.int(6, 12);
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(50, 9)), Sex: R.pick(['Male', 'Female']),
            IL6_pre: r1(il0), IL6_post: r1(il0 * Math.exp(R.n(-0.18 * gi, 0.35))), CRP_pre: r1(crp0), CRP_post: r1(crp0 * Math.exp(R.n(-0.15 * gi, 0.4))),
            Symptom_score_pre: sym0, Symptom_score_post: clamp(sym0 - R.int(0, 2 + gi * 2), 0, 12), Adverse_events: R.yes([0.05, 0.15, 0.3, 0.55][gi]) });
        } });
        return out;
      }
    },
    {
      id: 'vitd-diabetes-cross-sectional', name: 'Cross-sectional study — vitamin D and diabetes',
      description: 'Type 2 diabetics by vitamin D status (deficient / insufficient / sufficient), 100 patients. HbA1c, insulin resistance, a 6-item distress questionnaire. Good for correlation, linear regression and Cronbach’s alpha (STROBE).',
      title: 'Association between vitamin D status and glycaemic control in adults with type 2 diabetes: a cross-sectional study',
      options: { correlation: true, chiPost: true },
      levels: { Vitamin_D_status: ['Deficient', 'Insufficient', 'Sufficient'], Physical_activity: ['Low', 'Moderate', 'High'] },
      flow: { type: 'strobe', excluded: [{ text: 'Type 1 or secondary diabetes', n: 12 }, { text: 'Taking vitamin D supplements', n: 18 }, { text: 'Incomplete records', n: 9 }],
        groups: [{ description: '25(OH)D < 20 ng/mL' }, { description: '25(OH)D 20-29 ng/mL' }, { description: '25(OH)D ≥ 30 ng/mL' }] },
      advanced: [
        { type: 'linear', outcome: 'HbA1c_percent', predictors: ['Vitamin_D_ng_mL', 'Age_years', 'BMI_kg_m2', 'Diabetes_duration_years'], univariable: true },
        { type: 'cronbach', predictors: ['Distress_Q1', 'Distress_Q2', 'Distress_Q3', 'Distress_Q4', 'Distress_Q5', 'Distress_Q6'] }
      ],
      rows() {
        const R = rng(606), out = [];
        [['Deficient', 40, 14], ['Insufficient', 35, 24], ['Sufficient', 25, 36]].forEach(([g, n, vd]) => { for (let i = 0; i < n; i++) {
          const vitd = r1(clamp(R.n(vd, 4), 4, 60)), bmi = r1(R.n(31 - vd / 12, 4)), dur = Math.max(1, Math.round(R.n(8, 4)));
          const a1c = r1(clamp(R.n(9.6 - 0.06 * vitd + 0.05 * (bmi - 30) + 0.06 * dur, 0.9), 5.5, 14)), distress = R.n(0, 1);
          const item = () => clamp(Math.round(3 + 0.9 * distress + 0.15 * (a1c - 8) + R.n(0, 0.8)), 1, 5);
          out.push({ ID: out.length + 1, Vitamin_D_status: g, Age_years: Math.round(R.n(56, 9)), Sex: R.pick(['Female', 'Male'], [55, 45]), BMI_kg_m2: bmi,
            Diabetes_duration_years: dur, Vitamin_D_ng_mL: vitd, HbA1c_percent: a1c, FBG_mg_dL: Math.round(R.n(80 + 12 * a1c, 25)),
            HOMA_IR: Math.round(Math.exp(R.n(1.2 + 0.03 * (bmi - 30) - 0.01 * vitd, 0.35)) * 100) / 100,
            Neuropathy: R.yes(clamp(0.15 + 0.04 * (a1c - 7), 0.05, 0.7)), Physical_activity: R.pick(['Low', 'Moderate', 'High'], vd < 20 ? [55, 35, 10] : vd < 30 ? [40, 40, 20] : [25, 45, 30]),
            Distress_Q1: item(), Distress_Q2: item(), Distress_Q3: item(), Distress_Q4: item(), Distress_Q5: item(), Distress_Q6: item() });
        } });
        return out;
      }
    },
    {
      id: 'preeclampsia-case-control', name: 'Case-control study — risk factors for preeclampsia',
      description: 'Women with preeclampsia (cases) versus normotensive pregnancies (controls), 110 women. Maternal risk factors, sFlt-1/PlGF ratio, neonatal outcomes. Good for odds ratios, logistic regression and ROC (STROBE).',
      title: 'Maternal risk factors and the sFlt-1/PlGF ratio in preeclampsia: a case-control study',
      options: { catEffect: 'or' },
      levels: { Parity: ['Nulliparous', 'Multiparous'] },
      flow: { type: 'strobe', excluded: [{ text: 'Multiple pregnancy', n: 6 }, { text: 'Pre-existing renal disease', n: 4 }, { text: 'Declined to participate', n: 8 }],
        groups: [{ description: 'Cases: preeclampsia (ACOG criteria)' }, { description: 'Controls: normotensive, matched for gestational age' }] },
      advanced: [
        { type: 'logistic', outcome: 'Group', positive: 'Preeclampsia', predictors: ['Maternal_age_years', 'BMI_kg_m2', 'Parity', 'Previous_preeclampsia', 'Chronic_hypertension'], univariable: true },
        { type: 'roc', outcome: 'Group', positive: 'Preeclampsia', predictors: ['sFlt1_PlGF_ratio', 'Uric_acid_mg_dL'] }
      ],
      rows() {
        const R = rng(707), out = [];
        [['Preeclampsia', 50], ['Normotensive', 60]].forEach(([g, n], gi) => { for (let i = 0; i < n; i++) {
          const ga = r1(clamp(R.n(gi ? 38.4 : 35.2, gi ? 1.3 : 2.4), 28, 41.5));
          out.push({ ID: out.length + 1, Group: g, Maternal_age_years: Math.round(R.n(gi ? 28 : 31, 5)), BMI_kg_m2: r1(R.n(gi ? 26.5 : 30, 4)),
            Parity: R.pick(['Nulliparous', 'Multiparous'], gi ? [40, 60] : [62, 38]), Previous_preeclampsia: R.yes(gi ? 0.04 : 0.22), Chronic_hypertension: R.yes(gi ? 0.03 : 0.16),
            Systolic_BP_mmHg: Math.round(R.n(gi ? 116 : 158, gi ? 9 : 12)), sFlt1_PlGF_ratio: r1(Math.exp(R.n(gi ? 2.3 : 4.3, 0.75))),
            Uric_acid_mg_dL: r1(R.n(gi ? 4.4 : 6.1, 1)), Platelets_10e9_L: Math.round(R.n(gi ? 245 : 198, 50)), Gestational_age_weeks: ga,
            Birth_weight_g: Math.round(R.n(3300 - (39 - ga) * 210 - (gi ? 0 : 250), 330)), NICU_admission: R.yes(gi ? 0.07 : 0.34) });
        } });
        return out;
      }
    },
    {
      id: 'covid-icu-cohort', name: 'Cohort study — dexamethasone in ICU COVID-19',
      description: 'Dexamethasone versus standard care (exposure), 135 ICU patients. SpO2 on days 0/3/7, oxygen support on admission and day 7, 28-day follow-up and death. Good for Kaplan-Meier, Cox regression and McNemar (STROBE).',
      title: 'Dexamethasone and 28-day mortality in critically ill patients with COVID-19: a retrospective cohort study',
      options: { within: true },
      flow: { type: 'strobe', excluded: [{ text: 'Died within 24 h of admission', n: 9 }, { text: 'Transferred from another ICU', n: 14 }, { text: 'Steroids for another indication', n: 6 }],
        groups: [{ description: 'Exposed: dexamethasone 6 mg daily', lost: 3, lostReason: 'Transferred out before day 28' }, { description: 'Not exposed: standard care', lost: 2, lostReason: 'Transferred out before day 28' }] },
      advanced: [
        { type: 'survival', outcome: 'Follow_up_days', event: 'Death', positive: 'Yes', at: '28' },
        { type: 'cox', outcome: 'Follow_up_days', event: 'Death', positive: 'Yes', predictors: ['Group', 'Age_years', 'SOFA_admission', 'Diabetes'], univariable: true },
        { type: 'mcnemar', outcome: 'Oxygen_support_admission', second: 'Oxygen_support_day7', positive: 'High-flow' }
      ],
      rows() {
        const R = rng(808), out = [];
        [['Dexamethasone', 70], ['Standard care', 65]].forEach(([g, n], gi) => { for (let i = 0; i < n; i++) {
          const age = Math.round(R.n(62, 12)), sofa = clamp(Math.round(R.n(6, 2.5)), 1, 16), spo = R.n(86, 4);
          const hz = 0.022 * Math.exp(0.03 * (age - 62) + 0.17 * (sofa - 6)) * (gi ? 1 : 0.62);
          const tDeath = -Math.log(R.u()) / hz, t = Math.min(28, tDeath), died = tDeath <= 28;
          const o2 = v => v < 88 ? 'High-flow' : 'Conventional';
          out.push({ ID: out.length + 1, Group: g, Age_years: age, Sex: R.pick(['Male', 'Female'], [62, 38]), Diabetes: R.yes(0.35), Hypertension: R.yes(0.45),
            SOFA_admission: sofa, CRP_mg_L: r1(Math.exp(R.n(4.6, 0.5))), D_dimer_ng_mL: Math.round(Math.exp(R.n(7, 0.7))),
            SpO2_day0: r1(spo), SpO2_day3: R.miss(r1(clamp(spo + (gi ? 1.5 : 4) + R.n(0, 3), 70, 100)), 0.05), SpO2_day7: R.miss(r1(clamp(spo + (gi ? 3 : 7.5) + R.n(0, 3), 70, 100)), 0.12),
            Oxygen_support_admission: o2(spo + R.n(0, 1)), Oxygen_support_day7: o2(spo + (gi ? 2.5 : 6) + R.n(0, 3)),
            Mechanical_ventilation: R.yes(gi ? 0.38 : 0.24), Follow_up_days: Math.max(1, Math.round(t)), Death: died ? 'Yes' : 'No' });
        } });
        return out;
      }
    },
    {
      id: 'lung-ultrasound-stard', name: 'Diagnostic accuracy study — lung ultrasound for pneumonia',
      description: 'Lung ultrasound against chest CT (reference standard), 120 patients. Two readers’ scores and results. Good for sensitivity / specificity, ROC, kappa and ICC with Bland-Altman (STARD).',
      title: 'Diagnostic accuracy of lung ultrasound compared with chest CT for community-acquired pneumonia',
      // STARD numbers follow the data; a few patients without CT are added as "no reference standard"
      flow: rows => {
        const pos = r => r.LUS_result === 'Positive', dis = r => r.Group === 'Pneumonia';
        const br = (name, f, noRef) => { const rs = rows.filter(f); return { name, n: rs.length + noRef, noRef, present: rs.filter(dis).length, absent: rs.filter(r => !dis(r)).length, inconclusive: 0 }; };
        return { type: 'stard', excluded: [{ text: 'Unable to undergo CT', n: 7 }, { text: 'Declined to participate', n: 5 }],
          stard: { tested: rows.length + 3, branches: [br('Positive', pos, 1), br('Negative', r => !pos(r), 2), { name: 'Inconclusive', n: 0, noRef: 0, present: 0, absent: 0, inconclusive: 0 }] } };
      },
      advanced: [
        { type: 'diagnostic', outcome: 'Group', positive: 'Pneumonia', event: 'LUS_result', eventPositive: 'Positive' },
        { type: 'roc', outcome: 'Group', positive: 'Pneumonia', predictors: ['LUS_score_A', 'CRP_mg_L'] },
        { type: 'kappa', outcome: 'Reader_A_result', second: 'Reader_B_result' },
        { type: 'agreement', outcome: 'LUS_score_A', second: 'LUS_score_B' }
      ],
      rows() {
        const R = rng(909), out = [];
        [['Pneumonia', 55], ['No pneumonia', 65]].forEach(([g, n], gi) => { for (let i = 0; i < n; i++) {
          const truth = clamp(R.n(gi ? 7 : 17, 4.5), 0, 36), a = clamp(Math.round(truth + R.n(0, 1.6)), 0, 36), b = clamp(Math.round(truth + 0.6 + R.n(0, 1.8)), 0, 36);
          const res = v => v >= 12 ? 'Positive' : 'Negative';
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(58, 16)), Sex: R.pick(['Male', 'Female']), Fever: R.yes(gi ? 0.35 : 0.72),
            CRP_mg_L: r1(Math.exp(R.n(gi ? 2.8 : 4.1, 0.8))), WBC_10e9_L: r1(R.n(gi ? 9 : 13.5, 3.5)),
            LUS_score_A: a, LUS_score_B: b, Reader_A_result: res(a), Reader_B_result: res(b), LUS_result: res(a) });
        } });
        return out;
      }
    },
    {
      id: 'sleeve-gastrectomy-cohort', name: 'One-group cohort — weight loss after sleeve gastrectomy', noGroups: true,
      description: 'One group of 64 patients followed for a year: weight at 4 timepoints (with height, to calculate BMI), HbA1c, blood pressure and quality of life before and after. Shows one-group analysis and change over time in the same patients.',
      title: 'Weight loss and metabolic outcomes one year after laparoscopic sleeve gastrectomy: a prospective cohort study',
      options: { within: true, figNotes: true },
      levels: { Satisfaction: ['Poor', 'Fair', 'Good', 'Excellent'] },
      flow: { type: 'strobe', excluded: [{ text: 'Previous bariatric surgery', n: 6 }, { text: 'Declined to participate', n: 4 }], groups: [{ lost: 3, lostReason: 'Lost to follow-up before 12 months' }] },
      advanced: [{ type: 'correlation', outcome: 'Weight_baseline', predictors: ['Age_years', 'HbA1c_baseline', 'SBP_baseline', 'QoL_score_baseline'], method: 'auto', scatter: '2' },
        { type: 'mcnemar', outcome: 'Hypertension_baseline', second: 'Hypertension_12m', positive: 'Yes' }],
      rows() {
        const R = rng(1111), out = [];
        for (let i = 0; i < 64; i++) {
          const h = R.n(166, 9), w0 = R.n(128, 18), loss = clamp(R.n(0.27, 0.07), 0.08, 0.45), dm = R.yes(0.35), htn = R.u() < 0.45;
          const w = f => r1(w0 * (1 - loss * f) + R.n(0, 2));
          const a1c0 = dm === 'Yes' ? R.n(8.1, 1.2) : R.n(5.7, 0.4), sbp0 = R.n(htn ? 146 : 128, 10) + 0.2 * (w0 - 128);
          out.push({ ID: i + 1, Age_years: Math.round(clamp(R.n(38, 10), 18, 62)), Sex: R.pick(['Female', 'Male'], [70, 30]), Height_cm: Math.round(h), Diabetes: dm,
            Weight_baseline: r1(w0), Weight_3m: w(0.45), Weight_6m: R.miss(w(0.75)), Weight_12m: R.miss(w(1), 0.05),
            HbA1c_baseline: r1(a1c0), HbA1c_6m: r1(a1c0 - (dm === 'Yes' ? 1.3 : 0.3) + R.n(0, 0.4)), HbA1c_12m: r1(a1c0 - (dm === 'Yes' ? 1.7 : 0.35) + R.n(0, 0.45)),
            SBP_baseline: Math.round(sbp0), SBP_12m: Math.round(sbp0 - R.n(12, 8)),
            Hypertension_baseline: htn ? 'Yes' : 'No', Hypertension_12m: htn && R.u() < 0.45 ? 'Yes' : 'No',
            QoL_score_baseline: Math.round(clamp(R.n(52, 9) - 0.35 * (w0 - 128), 10, 100)), QoL_score_12m: Math.round(clamp(R.n(74, 11), 10, 100)),
            Complications: R.yes(0.09), Satisfaction: R.pick(['Poor', 'Fair', 'Good', 'Excellent'], [5, 15, 45, 35]) });
        }
        return out;
      }
    },
    {
      id: 'spinal-hypotension-rct', name: 'Two-group RCT — hypotension after spinal anaesthesia',
      flow: { type: 'consort', excluded: [{ text: 'Not meeting inclusion criteria', n: 9 }, { text: 'Declined to participate', n: 5 }], groups: [{ lost: 1, lostReason: 'Converted to general anaesthesia' }, { lost: 0 }] },
      description: 'Phenylephrine versus ephedrine infusion at caesarean section, 70 mothers. MAP and heart rate every few minutes, hypotension, bradycardia, nausea, neonatal Apgar and umbilical pH.',
      title: 'Prophylactic phenylephrine versus ephedrine infusion for spinal hypotension during caesarean section: a randomized controlled trial',
      options: { within: true },
      advanced: [{ type: 'logistic', outcome: 'Hypotension', positive: 'Yes', predictors: ['Group', 'Age_years', 'BMI_kg_m2', 'MAP_baseline'], univariable: true }],
      rows() {
        const R = rng(303), out = [];
        ['Phenylephrine', 'Ephedrine'].forEach((g, gi) => { for (let i = 0; i < 35; i++) {
          const m0 = R.n(90, 8), h0 = R.n(88, 10), sens = R.n(1, 0.25), fix = gi ? 4 : 8;
          const map = t => Math.round(m0 - 22 * sens * (1 - Math.exp(-t / 5)) + fix * (t > 2 ? 1 : 0) + R.n(0, 4));
          const maps = [0, 3, 6, 9, 12, 15].map(map), hyp = maps.slice(1).some(m => m < 0.8 * m0);
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(29, 5)), BMI_kg_m2: r1(R.n(29, 3.5)), Gestational_age_weeks: r1(R.n(38.6, 0.8)),
            MAP_baseline: maps[0], MAP_3min: maps[1], MAP_6min: maps[2], MAP_9min: maps[3], MAP_12min: maps[4], MAP_15min: maps[5],
            HR_baseline: Math.round(h0), HR_6min: Math.round(h0 + (gi ? 9 : -9) + R.n(0, 6)), HR_12min: Math.round(h0 + (gi ? 7 : -7) + R.n(0, 6)),
            Hypotension: hyp ? 'Yes' : 'No', Bradycardia: R.yes(gi ? 0.03 : 0.17), Nausea_vomiting: R.yes(hyp ? 0.35 : 0.1),
            Apgar_1min: clamp(Math.round(R.n(8.3, 0.8)), 4, 10), Apgar_5min: clamp(Math.round(R.n(9.2, 0.6)), 6, 10), Umbilical_pH: R.miss(Math.round((R.n(gi ? 7.26 : 7.30, 0.04)) * 100) / 100) });
        } });
        return out;
      }
    },
    {
      id: 'heart-failure-echo', name: 'Case-control study — echocardiography in heart failure',
      flow: { type: 'strobe', excluded: [{ text: 'Poor echocardiographic window', n: 6 }, { text: 'Atrial fibrillation', n: 8 }], groups: [{ description: 'Heart failure with reduced ejection fraction' }, { description: 'Age-matched controls' }] },
      description: 'Heart failure versus controls, 100 patients. A full echo panel (EF, LV volumes and mass, E/e′, TAPSE, PASP, GLS) and NT-proBNP. Good for correlation, ROC and comparing many skewed and normal measures.',
      title: 'Echocardiographic and biochemical markers in patients with heart failure with reduced ejection fraction compared with controls',
      levels: { NYHA_class: ['I', 'II', 'III', 'IV'] },
      advanced: [{ type: 'roc', outcome: 'Group', positive: 'Heart failure', predictors: ['NT_proBNP_pg_mL', 'GLS_percent'] },
        { type: 'correlation', outcome: 'LVEF_percent', predictors: ['GLS_percent', 'NT_proBNP_pg_mL', 'TAPSE_mm', 'E_e_ratio'], method: 'auto', scatter: '2' }],
      rows() {
        const R = rng(404), out = [];
        ['Heart failure', 'Control'].forEach((g, gi) => { for (let i = 0; i < 50; i++) {
          const hf = gi === 0, ef = clamp(hf ? R.n(32, 7) : R.n(62, 5), 15, 75), edv = clamp(hf ? R.n(185, 35) : R.n(112, 18), 60, 320);
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(hf ? 61 : 59, 9)), Sex: R.pick(['Male', 'Female'], [62, 38]), Diabetes: R.yes(hf ? 0.42 : 0.2), Hypertension: R.yes(hf ? 0.58 : 0.35),
            NYHA_class: hf ? R.pick(['I', 'II', 'III', 'IV'], [10, 40, 38, 12]) : 'I', LVEF_percent: Math.round(ef), LVEDV_mL: Math.round(edv), LVESV_mL: Math.round(edv * (1 - ef / 100)),
            LV_mass_index_g_m2: Math.round(R.n(hf ? 128 : 88, 20)), E_e_ratio: r1(Math.exp(R.n(hf ? Math.log(14) : Math.log(8), 0.3))), TAPSE_mm: r1(R.n(hf ? 16 : 23, 3)),
            PASP_mmHg: Math.round(R.n(hf ? 44 : 26, 9)), GLS_percent: r1(R.n(hf ? -11 : -19.5, 2.4)), NT_proBNP_pg_mL: R.miss(Math.round(Math.exp(R.n(hf ? Math.log(2400) : Math.log(90), 0.8)))) });
        } });
        return out;
      }
    },
    {
      id: 'neonatal-jaundice-rct', name: 'Two-group RCT — phototherapy for neonatal jaundice',
      flow: { type: 'consort', excluded: [{ text: 'Haemolytic disease', n: 7 }, { text: 'Parents declined', n: 3 }], groups: [{ lost: 1, lostReason: 'Transferred to another hospital' }, { lost: 1, lostReason: 'Discharged against advice' }] },
      description: 'LED versus conventional phototherapy, 80 term neonates. Total serum bilirubin at 0, 12, 24 and 48 hours, duration of phototherapy, rebound, exchange transfusion.',
      title: 'LED versus conventional phototherapy for hyperbilirubinaemia in term neonates: a randomized controlled trial',
      options: { within: true },
      advanced: [{ type: 'survival', outcome: 'Phototherapy_hours', event: 'Phototherapy_stopped', positive: 'Yes' }],
      rows() {
        const R = rng(505), out = [];
        ['LED', 'Conventional'].forEach((g, gi) => { for (let i = 0; i < 40; i++) {
          const b0 = R.n(18.5, 2), rate = gi ? 0.18 : 0.26, tsb = h => r1(Math.max(5, b0 * Math.exp(-rate * h / 12) + R.n(0, 0.7)));
          const hrs = Math.round(clamp(R.n(gi ? 46 : 34, 10), 12, 96));
          out.push({ ID: out.length + 1, Group: g, Sex: R.pick(['Male', 'Female']), Gestational_age_weeks: r1(R.n(38.7, 1)), Birth_weight_kg: r1(R.n(3.2, 0.4) * 10) / 10, Age_at_admission_days: R.int(2, 7),
            Feeding: R.pick(['Breast', 'Mixed', 'Formula'], [60, 30, 10]), TSB_0h: r1(b0), TSB_12h: tsb(12), TSB_24h: tsb(24), TSB_48h: R.miss(tsb(48)),
            Phototherapy_hours: hrs, Phototherapy_stopped: R.yes(0.95), Rebound_hyperbilirubinaemia: R.yes(gi ? 0.12 : 0.08), Exchange_transfusion: R.yes(gi ? 0.05 : 0.02), Skin_rash: R.yes(gi ? 0.04 : 0.1) });
        } });
        return out;
      }
    },
    {
      id: 'periodontal-therapy-rct', name: 'Two-group RCT — periodontal therapy (dentistry)',
      flow: { type: 'consort', excluded: [{ text: 'Not meeting inclusion criteria', n: 8 }, { text: 'Declined to participate', n: 3 }], groups: [{ lost: 2, lostReason: 'Missed follow-up' }, { lost: 1, lostReason: 'Moved away' }] },
      description: 'Scaling and root planing with versus without a local antimicrobial gel, 60 patients with periodontitis. Plaque index, gingival index, probing depth and clinical attachment level at baseline, 3 and 6 months.',
      title: 'Adjunctive local antimicrobial gel with scaling and root planing in stage III periodontitis: a randomized controlled trial',
      options: { within: true },
      advanced: [{ type: 'ancova', outcome: 'PD_6m', predictors: ['PD_baseline', 'Smoking'] }],
      rows() {
        const R = rng(606), out = [];
        ['SRP + gel', 'SRP alone'].forEach((g, gi) => { for (let i = 0; i < 30; i++) {
          const pd0 = R.n(5.6, 0.6), cal0 = pd0 + R.n(0.9, 0.4), gain = gi ? 1 : 1.45;
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(44, 9)), Sex: R.pick(['Male', 'Female']), Smoking: R.yes(0.35), Diabetes: R.yes(0.2),
            PI_baseline: r1(R.n(1.9, 0.4) * 10) / 10, PI_3m: r1(R.n(gi ? 1.1 : 0.9, 0.3) * 10) / 10, PI_6m: r1(R.n(gi ? 1.2 : 0.9, 0.3) * 10) / 10,
            GI_baseline: r1(R.n(1.8, 0.35) * 10) / 10, GI_3m: r1(R.n(gi ? 1.0 : 0.8, 0.3) * 10) / 10, GI_6m: r1(R.n(gi ? 1.1 : 0.8, 0.3) * 10) / 10,
            PD_baseline: r1(pd0), PD_3m: r1(pd0 - 1.3 * gain + R.n(0, 0.4)), PD_6m: R.miss(r1(pd0 - 1.6 * gain + R.n(0, 0.45))),
            CAL_baseline: r1(cal0), CAL_6m: r1(cal0 - 1.1 * gain + R.n(0, 0.5)), Bleeding_on_probing_percent: Math.round(clamp(R.n(gi ? 32 : 22, 9), 2, 80)) });
        } });
        return out;
      }
    },
    {
      id: 'glaucoma-iop-3arm', name: 'Three-group trial — eye drops for glaucoma (ophthalmology)',
      flow: { type: 'consort', excluded: [{ text: 'Not meeting inclusion criteria', n: 12 }, { text: 'Declined to participate', n: 4 }] },
      description: 'Timolol, latanoprost and the fixed combination, 90 eyes. Intraocular pressure at baseline, 2 weeks, 1 and 3 months, target pressure reached, side effects, central corneal thickness.',
      title: 'Timolol, latanoprost and their fixed combination in primary open-angle glaucoma: a randomized three-arm trial',
      options: { within: true, chiPost: true },
      advanced: [{ type: 'linear', outcome: 'IOP_3m', predictors: ['Group', 'IOP_baseline', 'CCT_um', 'Age_years'], univariable: true }],
      rows() {
        const R = rng(707), out = [];
        ['Timolol', 'Latanoprost', 'Fixed combination'].forEach((g, gi) => { for (let i = 0; i < 30; i++) {
          const i0 = R.n(26, 3), drop = [5.5, 7.5, 9.5][gi], iop = f => r1(i0 - drop * f + R.n(0, 1.6));
          const i3 = iop(1);
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(58, 9)), Sex: R.pick(['Male', 'Female']), Eye: R.pick(['Right', 'Left']), CCT_um: Math.round(R.n(545, 30)),
            IOP_baseline: r1(i0), IOP_2w: iop(0.8), IOP_1m: iop(0.95), IOP_3m: i3, Target_IOP_reached: i3 <= 18 ? 'Yes' : 'No',
            Hyperaemia: R.yes([0.05, 0.25, 0.2][gi]), Burning_sensation: R.yes([0.2, 0.1, 0.18][gi]) });
        } });
        return out;
      }
    },
    {
      id: 'ivf-protocol-cohort', name: 'Cohort study — IVF stimulation protocols',
      flow: { type: 'strobe', excluded: [{ text: 'Poor responders (previous cycle)', n: 10 }, { text: 'Missing outcome data', n: 6 }], groups: [{ description: 'GnRH antagonist protocol' }, { description: 'Long agonist protocol' }] },
      description: 'Antagonist versus long agonist protocol, 120 women. AMH, antral follicle count, oocytes retrieved (counts), fertilisation rate, OHSS and clinical pregnancy. Good for counts and logistic regression.',
      title: 'GnRH antagonist versus long agonist protocol in women undergoing ICSI: outcomes of a cohort study',
      advanced: [{ type: 'logistic', outcome: 'Clinical_pregnancy', positive: 'Yes', predictors: ['Group', 'Age_years', 'AMH_ng_mL', 'Oocytes_retrieved'], univariable: true }],
      rows() {
        const R = rng(808), out = [], pois = l => { let k = 0, p = 1; const L = Math.exp(-l); do { k++; p *= R.u(); } while (p > L); return k - 1; };
        ['Antagonist', 'Long agonist'].forEach((g, gi) => { for (let i = 0; i < 60; i++) {
          const age = Math.round(R.n(31, 4)), amh = Math.exp(R.n(Math.log(2.6), 0.6)), afc = Math.max(2, Math.round(R.n(6 + 3 * amh, 3))), ooc = Math.max(0, pois(clamp(3 + 2.3 * amh + (gi ? 1 : 0), 1, 30)));
          const fert = clamp(R.n(0.68, 0.12), 0.2, 1), preg = R.u() < 1 / (1 + Math.exp(-(-0.9 - 0.08 * (age - 31) + 0.06 * ooc)));
          out.push({ ID: out.length + 1, Group: g, Age_years: age, BMI_kg_m2: r1(R.n(26, 3.5)), Infertility_cause: R.pick(['Male factor', 'Tubal', 'Unexplained', 'PCOS'], [40, 20, 25, 15]),
            AMH_ng_mL: r1(amh * 10) / 10, AFC: afc, Stimulation_days: Math.round(R.n(gi ? 12 : 10, 1.5)), Oocytes_retrieved: ooc, Fertilisation_rate_percent: Math.round(fert * 100),
            Embryos_transferred: R.pick([1, 2, 3], [25, 60, 15]), OHSS: R.yes(gi ? 0.11 : 0.04), Clinical_pregnancy: preg ? 'Yes' : 'No' });
        } });
        return out;
      }
    },
    {
      id: 'stroke-rehab-rct', name: 'Two-group RCT — rehabilitation after stroke',
      flow: { type: 'consort', excluded: [{ text: 'Not meeting inclusion criteria', n: 13 }, { text: 'Declined to participate', n: 4 }], groups: [{ lost: 3, lostReason: 'Recurrent stroke (n=1), withdrew (n=2)' }, { lost: 2, lostReason: 'Withdrew consent' }] },
      description: 'Mirror therapy plus conventional therapy versus conventional therapy alone, 64 patients after stroke. Fugl-Meyer upper-limb score and Barthel index at baseline, 4 and 8 weeks; modified Rankin scale (ordinal).',
      title: 'Mirror therapy for upper-limb recovery after subacute ischaemic stroke: a randomized controlled trial',
      options: { within: true },
      levels: { mRS_8w: ['0', '1', '2', '3', '4', '5'], Side: ['Right', 'Left'] },
      advanced: [{ type: 'ancova', outcome: 'FMA_UE_8w', predictors: ['FMA_UE_baseline', 'Age_years', 'Days_since_stroke'] }],
      rows() {
        const R = rng(909), out = [];
        ['Mirror therapy', 'Conventional'].forEach((g, gi) => { for (let i = 0; i < 32; i++) {
          const f0 = clamp(R.n(28, 9), 6, 55), gain = gi ? 1 : 1.5, b0 = clamp(R.n(45, 12), 10, 80);
          out.push({ ID: out.length + 1, Group: g, Age_years: Math.round(R.n(62, 9)), Sex: R.pick(['Male', 'Female'], [58, 42]), Side: R.pick(['Right', 'Left']), Days_since_stroke: Math.round(R.n(35, 12)),
            NIHSS_baseline: clamp(Math.round(R.n(8, 3)), 2, 20), FMA_UE_baseline: Math.round(f0), FMA_UE_4w: Math.round(clamp(f0 + 6 * gain + R.n(0, 4), 0, 66)), FMA_UE_8w: R.miss(Math.round(clamp(f0 + 10 * gain + R.n(0, 5), 0, 66))),
            Barthel_baseline: Math.round(b0), Barthel_4w: Math.round(clamp(b0 + 12 * gain + R.n(0, 7), 0, 100)), Barthel_8w: Math.round(clamp(b0 + 19 * gain + R.n(0, 8), 0, 100)),
            mRS_8w: String(clamp(Math.round(R.n(gi ? 3 : 2.4, 0.9)), 0, 5)) });
        } });
        return out;
      }
    },
    {
      id: 'liver-fibrosis-diagnostic', name: 'Diagnostic study — non-invasive scores for liver fibrosis',
      flow: { type: 'stard', excluded: [{ text: 'Failed elastography', n: 6 }, { text: 'Declined to participate', n: 3 }] },
      description: 'FIB-4, APRI and platelets against elastography (significant fibrosis F ≥ 2), 110 patients with chronic hepatitis C. Good for ROC curves compared, cut-offs, sensitivity and specificity.',
      title: 'Diagnostic accuracy of FIB-4 and APRI for significant liver fibrosis in chronic hepatitis C, with transient elastography as the reference',
      advanced: [{ type: 'roc', outcome: 'Group', positive: 'Significant fibrosis', predictors: ['FIB4', 'APRI', 'Platelets_10e3'] },
        { type: 'logistic', outcome: 'Group', positive: 'Significant fibrosis', predictors: ['Age_years', 'FIB4', 'Albumin_g_dL'], univariable: true }],
      rows() {
        const R = rng(1010), out = [];
        for (let i = 0; i < 110; i++) { const f = R.u() < 0.45, age = Math.round(R.n(f ? 52 : 44, 9)), plt = Math.round(clamp(R.n(f ? 165 : 235, 45), 50, 420)), ast = Math.round(Math.exp(R.n(Math.log(f ? 62 : 38), 0.35))), alt = Math.round(Math.exp(R.n(Math.log(f ? 70 : 48), 0.4)));
          out.push({ ID: i + 1, Group: f ? 'Significant fibrosis' : 'No or mild fibrosis', Age_years: age, Sex: R.pick(['Male', 'Female'], [55, 45]), BMI_kg_m2: r1(R.n(27.5, 4)), AST_U_L: ast, ALT_U_L: alt, Platelets_10e3: plt,
            Albumin_g_dL: r1(R.n(f ? 3.8 : 4.2, 0.35)), Elastography_kPa: r1(Math.exp(R.n(Math.log(f ? 10.5 : 5.6), 0.3))), FIB4: Math.round(age * ast / (plt * Math.sqrt(alt)) * 100) / 100, APRI: Math.round((ast / 40) / plt * 100 * 100) / 100 }); }
        return out;
      }
    },
    {
      id: 'lap-chole-learning-curve', name: 'Learning curve — laparoscopic cholecystectomy (CUSUM)', noGroups: true,
      description: 'The first 80 laparoscopic cholecystectomies of two newly trained surgeons, in date order: operative time, conversion, complications and hospital stay. Good for CUSUM learning curves, the turning point that ends the learning phase, one curve per surgeon, a Bernoulli CUSUM against an acceptable complication rate, and a risk-adjusted CUSUM (the surgeons take on more acute cases as they gain experience).',
      title: 'Learning curve of laparoscopic cholecystectomy for two newly trained surgeons: a cumulative sum (CUSUM) analysis',
      options: { figNotes: true },
      levels: { ASA_class: ['I', 'II', 'III'] },
      advanced: [{ type: 'cusum', outcome: 'Operative_time_min', second: 'Case_no', by: 'Surgeon', ma: '10' },
        { type: 'cusum', outcome: 'Operative_time_min', second: 'Case_no' },
        { type: 'cusum', outcome: 'Complication', positive: 'Yes', second: 'Case_no', p0: '8', p1: '20' },
        { type: 'cusum', outcome: 'Complication', positive: 'Yes', second: 'Case_no', by: 'Surgeon', p0: '8', p1: '20' },
        { type: 'cusum', outcome: 'Complication', positive: 'Yes', second: 'Case_no', riskCol: 'Predicted_risk_pct' },
        { type: 'cusum', outcome: 'Complication', positive: 'Yes', second: 'Case_no', by: 'Surgeon', riskCol: 'Predicted_risk_pct', hR: '2' }],
      rows() {
        const R = rng(1212), out = [], seen = { A: 0, B: 0 };
        let day = Date.UTC(2025, 0, 5);
        for (let i = 0; i < 80; i++) {
          const s = R.u() < 0.55 ? 'A' : 'B', k = ++seen[s], early = Math.exp(-k / (s === 'A' ? 11 : 9));
          const acute = R.yes(0.12 + 0.3 * (1 - early)), age = Math.round(clamp(R.n(46, 13), 18, 82)), bmi = r1(clamp(R.n(29, 4.5), 19, 44)), asa = R.pick(['I', 'II', 'III'], [45, 42, 13]);
          const t = Math.round(clamp(72 + 55 * early + (acute === 'Yes' ? 14 : 0) + 0.8 * (bmi - 29) + R.n(0, 10), 35, 190));
          const conv = R.yes(0.015 + 0.13 * early + (acute === 'Yes' ? 0.04 : 0)), caseRisk = -2.7 + 1.2 * (acute === 'Yes') + 0.9 * (asa === 'III') + 0.03 * (age - 46), comp = R.yes(1 / (1 + Math.exp(-(caseRisk + 2.0 * Math.exp(-k / 8)))));
          day += 86400000 * R.int(1, 6);
          out.push({ Case_no: i + 1, Op_date: new Date(day).toISOString().slice(0, 10), Surgeon: 'Surgeon ' + s, Age_years: age,
            Sex: R.pick(['Female', 'Male'], [68, 32]), BMI_kg_m2: bmi, ASA_class: asa, Acute_cholecystitis: acute, Operative_time_min: t,
            Predicted_risk_pct: r1(100 / (1 + Math.exp(-caseRisk))), Blood_loss_mL: Math.round(clamp(Math.exp(R.n(Math.log(30 + 60 * early + (acute === 'Yes' ? 20 : 0)), 0.45)), 5, 600)), Conversion_to_open: conv,
            Complication: comp, Hospital_stay_days: Math.max(1, Math.round(R.n(1.4 + 2.5 * (conv === 'Yes') + 1.8 * (comp === 'Yes') + 0.8 * early, 0.6))) });
        }
        return out;
      }
    },
    {
      id: 'surgeon-audit-funnel', name: 'Surgeon outcomes audit — 14 surgeons (funnel plot)', noGroups: true,
      description: 'One year of general-surgery operations by 14 consultant surgeons with very different volumes and case mix: complications, readmission and hospital stay, with a predicted risk for each patient. Good for funnel plots, crude and risk-adjusted, and seeing why a surgeon who takes the emergencies should not be judged on crude rates; a risk-adjusted CUSUM per surgeon shows when the outlier crossed the decision limit.',
      title: 'Comparing surgeon outcomes with funnel plots: a one-year departmental audit of complications and hospital stay',
      options: { figNotes: true },
      levels: { ASA_class: ['I', 'II', 'III', 'IV'] },
      advanced: [{ type: 'funnel', outcome: 'Complication', positive: 'Yes', by: 'Surgeon' },
        { type: 'funnel', outcome: 'Complication', positive: 'Yes', by: 'Surgeon', riskCol: 'Predicted_risk_pct' },
        { type: 'funnel', outcome: 'Hospital_stay_days', by: 'Surgeon', predictors: ['Age_years', 'ASA_class', 'Emergency'] },
        { type: 'cusum', outcome: 'Complication', positive: 'Yes', second: 'Patient_ID', by: 'Surgeon', p0: '10', p1: '20' },
        { type: 'cusum', outcome: 'Complication', positive: 'Yes', second: 'Patient_ID', by: 'Surgeon', riskCol: 'Predicted_risk_pct' }],
      rows() {
        const R = rng(1414), out = [];
        // volume, share of emergencies and the surgeon's own effect on the odds of a complication
        const S = [[60, 0.15, 0], [85, 0.2, 0], [120, 0.15, -1.2], [45, 0.2, 0], [70, 0.2, 0.15], [30, 0.25, 0], [95, 0.2, 1.3], [55, 0.15, 0], [110, 0.2, 0.1],
          [40, 0.2, -0.1], [75, 0.15, 0], [55, 0.8, 0], [65, 0.2, 0], [14, 0.2, 0.3]];
        let id = 0;
        S.forEach(([n, em, eff], si) => { for (let k = 0; k < n; k++) {
          const emg = R.yes(em), age = Math.round(clamp(R.n(emg === 'Yes' ? 61 : 54, 15), 18, 92)), asa = R.pick(['I', 'II', 'III', 'IV'], emg === 'Yes' ? [10, 35, 40, 15] : [25, 50, 22, 3]);
          const bmi = r1(clamp(R.n(28, 5), 17, 48)), risk = -3.3 + 1.1 * (emg === 'Yes') + [0, 0.4, 1.0, 1.7][['I', 'II', 'III', 'IV'].indexOf(asa)] + 0.025 * (age - 55) + 0.03 * (bmi - 28);
          const comp = R.yes(1 / (1 + Math.exp(-(risk + eff))));
          out.push({ Patient_ID: ++id, Surgeon: 'Surgeon ' + String(si + 1).padStart(2, '0'), Age_years: age, Sex: R.pick(['Male', 'Female'], [48, 52]), BMI_kg_m2: bmi, ASA_class: asa, Emergency: emg,
            Predicted_risk_pct: r1(100 / (1 + Math.exp(-risk))), Complication: comp, Readmission_30d: R.yes(0.04 + (comp === 'Yes' ? 0.18 : 0)),
            Hospital_stay_days: Math.max(1, Math.round(Math.exp(R.n(Math.log(2.2 + 2 * (emg === 'Yes') + 0.8 * ['I', 'II', 'III', 'IV'].indexOf(asa) + 0.03 * (age - 55) + 4 * (comp === 'Yes') + (si === 6 ? 1.2 : 0)), 0.35)))) });
        } });
        return out;
      }
    },
    {
      id: 'laparotomy-monitoring', name: 'Outcome monitoring — emergency laparotomy (repeated CUSUM signals)', noGroups: true,
      description: '720 consecutive emergency laparotomies over about two and a half years, with a predicted 30-day mortality for each patient (Postoperative_death = death within 30 days). In the middle of the series a spell of poorer care (after a change in the on-call rota) raises the risk of death. Good for a risk-adjusted CUSUM that restarts after each signal and signals repeatedly during the bad spell, a VLAD, a moving average and surgeon comparisons.',
      title: 'Monitoring 30-day mortality after emergency laparotomy with a risk-adjusted CUSUM: repeated signals during a period of poorer care',
      options: { figNotes: true },
      levels: { ASA_class: ['I–II', 'III', 'IV', 'V'], Urgency: ['Urgent', 'Emergency', 'Immediate'] },
      advanced: [{ type: 'cusum', outcome: 'Postoperative_death', positive: 'Yes', second: 'Case_no', riskCol: 'Predicted_mortality_pct', reset: true, mode: 'monitor', ma: '60' },
        { type: 'cusum', outcome: 'Postoperative_death', positive: 'Yes', second: 'Case_no', by: 'Consultant', riskCol: 'Predicted_mortality_pct', reset: true, mode: 'monitor' },
        { type: 'funnel', outcome: 'Postoperative_death', positive: 'Yes', by: 'Consultant', riskCol: 'Predicted_mortality_pct' },
        { type: 'funnel', outcome: 'Postoperative_death', positive: 'Yes', by: 'Consultant', riskCol: 'Predicted_mortality_pct', limits: 'bernoulli' }],
      rows() {
        const R = rng(4406), out = [];
        let day = Date.UTC(2023, 0, 3);
        for (let i = 0; i < 720; i++) {
          const age = Math.round(clamp(R.n(66, 15), 18, 97)), asa = R.pick(['I–II', 'III', 'IV', 'V'], [30, 40, 25, 5]), urg = R.pick(['Urgent', 'Emergency', 'Immediate'], [35, 50, 15]);
          const lact = r1(clamp(Math.exp(R.n(Math.log(1.8), 0.55)), 0.5, 12)), malig = R.yes(0.2);
          const risk = -4.2 + 0.045 * (age - 66) + [0, 0.8, 1.7, 2.8][['I–II', 'III', 'IV', 'V'].indexOf(asa)] + [0, 0.4, 1.0][['Urgent', 'Emergency', 'Immediate'].indexOf(urg)] + 0.25 * (lact - 1.8) + 0.5 * (malig === 'Yes');
          // the bad spell: cases 260 to 520 have higher odds of death than their risk predicts
          const spell = i >= 260 && i < 520 ? 1.1 : 0, dead = R.yes(1 / (1 + Math.exp(-(risk + spell))));
          day += 86400000 * R.int(0, 2);
          out.push({ Case_no: i + 1, Op_date: new Date(day).toISOString().slice(0, 10), Consultant: 'Consultant ' + R.pick(['A', 'B', 'C', 'D'], [30, 28, 24, 18]), Age_years: age,
            Sex: R.pick(['Female', 'Male'], [50, 50]), ASA_class: asa, Urgency: urg, Lactate_mmol_L: lact, Malignancy: malig,
            Predicted_mortality_pct: r1(100 / (1 + Math.exp(-risk))), Postoperative_death: dead,
            ICU_admission: R.yes(clamp(0.2 + 0.08 * ['I–II', 'III', 'IV', 'V'].indexOf(asa) + (dead === 'Yes' ? 0.3 : 0), 0, 0.95)),
            Hospital_stay_days: Math.max(1, Math.round(Math.exp(R.n(Math.log(8 + 0.08 * (age - 66) + 3 * ['I–II', 'III', 'IV', 'V'].indexOf(asa)), 0.5)))) });
        }
        return out;
      }
    },
    {
      id: 'cardiac-multicentre-funnel', name: 'Multicentre audit — cardiac surgery in 12 hospitals (funnel outliers)', noGroups: true,
      description: 'Three years of adult cardiac surgery in 12 hospitals (3,810 operations), each patient with a predicted in-hospital mortality. One hospital is truly worse than expected, one is borderline, one is better, and one looks bad on crude rates only because it takes most of the emergencies. ICU admission (the rest go to a fast-track unit) varies with each hospital’s policy as well as case mix. Hospital stay also differs: one hospital starts keeping patients longer in mid-2023 and one discharges sooner throughout. Good for funnel plots with Bernoulli limits, a length-of-stay funnel on the log scale, a caterpillar plot, overdispersion, and risk-adjusted CUSUM and EWMA monitoring per hospital.',
      title: 'Risk-adjusted comparison of in-hospital mortality after cardiac surgery across 12 hospitals: funnel plots and CUSUM monitoring',
      options: { figNotes: true },
      levels: { LVEF: ['Good', 'Moderate', 'Poor'], Urgency: ['Elective', 'Urgent', 'Emergency'] },
      advanced: [{ type: 'funnel', outcome: 'Postoperative_death', positive: 'Yes', by: 'Hospital' },
        { type: 'funnel', outcome: 'Postoperative_death', positive: 'Yes', by: 'Hospital', riskCol: 'Predicted_mortality_pct', limits: 'bernoulli', cater: true },
        { type: 'funnel', outcome: 'Postoperative_death', positive: 'Yes', by: 'Hospital', riskCol: 'Predicted_mortality_pct', limits: 'bernoulli', od: true, labels: 'outliers' },
        { type: 'funnel', outcome: 'ICU_admission', positive: 'Yes', by: 'Hospital' },
        { type: 'funnel', outcome: 'ICU_admission', positive: 'Yes', by: 'Hospital', predictors: ['Age_years', 'LVEF', 'Urgency', 'Redo_surgery', 'Diabetes'], limits: 'bernoulli', cater: true },
        { type: 'funnel', outcome: 'ICU_admission', positive: 'Yes', by: 'Hospital', predictors: ['Age_years', 'LVEF', 'Urgency', 'Redo_surgery', 'Diabetes'], limits: 'bernoulli', od: true },
        { type: 'cusum', outcome: 'ICU_admission', positive: 'Yes', second: 'Op_date', by: 'Hospital', predictors: ['Age_years', 'LVEF', 'Urgency', 'Redo_surgery', 'Diabetes'], mode: 'monitor', reset: true, dates: true, curveFig: false, ewma: '0.02' },
        { type: 'funnel', outcome: 'Hospital_stay_days', by: 'Hospital', log: true },
        { type: 'funnel', outcome: 'Hospital_stay_days', by: 'Hospital', log: true, predictors: ['Age_years', 'LVEF', 'Urgency', 'Redo_surgery', 'Diabetes'], cater: true },
        { type: 'cusum', outcome: 'Hospital_stay_days', second: 'Op_date', by: 'Hospital', predictors: ['Age_years', 'LVEF', 'Urgency', 'Redo_surgery', 'Diabetes'], log: true, wins: '99', mode: 'monitor', tab: true, hN: '7', dates: true, curveFig: false, vlad: true, ewma: '0.05', ewL: '3.5' },
        { type: 'cusum', outcome: 'Postoperative_death', positive: 'Yes', second: 'Op_date', by: 'Hospital', riskCol: 'Predicted_mortality_pct', mode: 'monitor', reset: true, ewma: '0.01', vlad: false },
        { type: 'cusum', outcome: 'Postoperative_death', positive: 'Yes', second: 'Op_date', riskCol: 'Predicted_mortality_pct', mode: 'monitor', period: 'quarter', curveFig: false, steinFig: false, vlad: false }],
      rows() {
        const R = rng(5159), out = [];
        // volume, share of emergencies and the hospital's own effect on the odds of death (07 worse, 03 borderline, 10 better, 12 takes the emergencies)
        const H = [[320, 0.1, 0.05], [280, 0.1, -0.1], [420, 0.1, 0.5], [260, 0.1, 0.1], [350, 0.1, -0.05], [180, 0.1, 0.15], [460, 0.1, 0.85], [300, 0.1, -0.15], [390, 0.1, 0], [410, 0.1, -0.7], [240, 0.1, 0.1], [200, 0.5, 0]];
        // length of stay: Hospital 05 keeps patients longer from July 2023, Hospital 08 discharges sooner throughout (12 is long only because of its emergencies)
        const LOSF = [1, 1, 1, 1, 1, 1, 1, 0.86, 1, 1, 1, 1], T5 = Date.UTC(2023, 6, 1);
        const t0 = Date.UTC(2022, 0, 1), span = 3 * 365 * 86400000;
        H.forEach(([n, em, eff], hi) => { for (let k = 0; k < n; k++) {
          const urg = R.u() < em ? 'Emergency' : R.pick(['Elective', 'Urgent'], [70, 30]), age = Math.round(clamp(R.n(66, 10), 25, 90)), lv = R.pick(['Good', 'Moderate', 'Poor'], [65, 27, 8]);
          const redo = R.yes(0.07), dm = R.yes(0.3), risk = -4.3 + 0.05 * (age - 66) + [0, 0.5, 1.1][['Good', 'Moderate', 'Poor'].indexOf(lv)] + [0, 0.6, 1.7][['Elective', 'Urgent', 'Emergency'].indexOf(urg)] + 0.8 * (redo === 'Yes') + 0.3 * (dm === 'Yes');
          const dead = R.yes(1 / (1 + Math.exp(-(risk + eff)))), t = t0 + Math.floor(R.u() * span), losF = hi === 4 ? (t >= T5 ? 1.45 : 1) : LOSF[hi];
          out.push({ t, Hospital: 'Hospital ' + String(hi + 1).padStart(2, '0'), Age_years: age, Sex: R.pick(['Male', 'Female'], [72, 28]), LVEF: lv, Urgency: urg,
            Redo_surgery: redo, Diabetes: dm, Predicted_mortality_pct: r1(100 / (1 + Math.exp(-risk))), Postoperative_death: dead, Stroke: R.yes(0.015 + 0.02 * (urg === 'Emergency') + (dead === 'Yes' ? 0.06 : 0)),
            Hospital_stay_days: Math.max(3, Math.round(Math.exp(R.n(Math.log((7 + 0.06 * (age - 66) + 4 * (urg === 'Emergency') + 2 * (lv === 'Poor')) * losF), 0.35)))) });
        } });
        out.sort((x, y) => x.t - y.t);
        // ICU admission after surgery (the others recover in a fast-track unit): case mix plus each hospital's own policy, from a separate stream so the other columns stay as they were
        const R2 = rng(5160), POL = [0.2, -0.3, 0.1, 0.5, -0.1, 0, 0.2, 0.3, -0.2, 0.1, 1.3, 0.1];
        return out.map((r, i) => { const { t, Stroke, Hospital_stay_days, ...rest } = r, hi = +r.Hospital.slice(-2) - 1;
          const lp = -0.9 + 0.03 * (r.Age_years - 66) + [0, 0.5, 1.2][['Good', 'Moderate', 'Poor'].indexOf(r.LVEF)] + [0, 0.9, 2.6][['Elective', 'Urgent', 'Emergency'].indexOf(r.Urgency)] + 0.8 * (r.Redo_surgery === 'Yes') + 0.2 * (r.Diabetes === 'Yes') + POL[hi];
          return { Patient_ID: i + 1, Op_date: new Date(t).toISOString().slice(0, 10), ...rest, ICU_admission: R2.yes(1 / (1 + Math.exp(-lp))), Stroke, Hospital_stay_days }; });
      }
    }
  ];

  /* ---------- messy datasets: real-life problems to find and fix in step 1, with a checklist ----------
     book(XLSX) builds the workbook as a clinic would send it; each task's done(data, cfg, A) is checked live */
  const H = (data, re) => data.headers.find(h => re.test(h));
  const vals = (data, h) => h ? data.rows.map(r => r[h]).filter(v => v !== null && v !== undefined && String(v).trim() !== '') : [];
  const distinct = (data, h) => new Set(vals(data, h).map(v => String(v).trim())).size;
  const allNum = (data, h, A) => !!h && vals(data, h).every(v => typeof v === 'number' || isFinite(A.toNum(v)) && /^\s*-?[\d.,]+\s*$/.test(String(v)));
  const uniqueIds = (data, h) => { const v = vals(data, h).map(String); return !!h && v.length === new Set(v).size; };
  const sheet = (XLSX, aoa, merges) => { const ws = XLSX.utils.aoa_to_sheet(aoa); if (merges) ws['!merges'] = merges.map(m => XLSX.utils.decode_range(m)); return ws; };
  const MESSY = [
    {
      id: 'messy-htn', level: 'Beginner', name: 'Messy 1 — Hypertension clinic list',
      description: 'A clinic export with a title above the table, categories typed in many ways, units inside numbers, 999 for missing, a duplicated patient and an empty Notes column.',
      book(XLSX) {
        const R = rng(901), rows = [['Hypertension clinic – patient list (exported 03/2026)'], ['Prepared by the outpatient clinic'], [],
          ['Patient No', 'Treatment', 'Age', 'Sex', 'Weight (kg)', 'SBP baseline', 'SBP 3 months', 'Smoker', 'Notes']];
        for (let i = 1; i <= 50; i++) {
          const drug = i % 2 === 1, age = Math.round(R.n(56, 9)), w = r1(R.n(84, 12)), s0 = Math.round(R.n(156, 10));
          rows.push([i, drug ? R.pick(['Amlodipine', 'Amlodipine', 'Amlodipine', 'amlodipine ', 'AMLODIPINE']) : R.pick(['Placebo', 'Placebo', 'Placebo', 'placebo']),
            i % 11 === 3 ? `${age} years` : i % 13 === 5 ? `${age}y` : age, R.pick(['Male', 'Male', 'male', 'M', 'Male ', 'Female', 'Female', 'female', 'F']),
            i % 9 === 4 ? `${w} kg` : i % 10 === 7 ? String(w).replace('.', ',') : w, s0, i % 8 === 6 ? 999 : Math.round(s0 - (drug ? 16 : 4) + R.n(0, 8)),
            R.pick(['Yes', 'No', 'No', 'yes', 'Y', 'N']), null]);
          if (i === 17) rows.push([...rows[rows.length - 1]]);
        }
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, sheet(XLSX, rows), 'Sheet1'); return wb;
      },
      tasks: [
        { text: 'Column names read from row 4 (the title rows skipped)', hint: 'Found by itself; see Prepare the data → Header.', done: d => !!H(d, /^patient no/i) },
        { text: 'Treatment written one way (Amlodipine / Placebo)', hint: '🩺 Check data → Fix (spelling), or 🏷 Recode values.', done: d => distinct(d, H(d, /treat/i)) === 2 },
        { text: 'Sex has two categories (M → Male, F → Female)', hint: '🏷 Recode values: give M and male the same new value.', done: d => distinct(d, H(d, /^sex/i)) === 2 },
        { text: 'Smoker has two categories (Y → Yes, N → No)', hint: '🏷 Recode values on Smoker.', done: d => distinct(d, H(d, /smok/i)) === 2 },
        { text: 'Age and Weight are plain numbers (no “years”, “kg”)', hint: '🩺 Check data → Fix (numbers with units).', done: (d, c, A) => allNum(d, H(d, /^age/i), A) && allNum(d, H(d, /weight/i), A) },
        { text: '999 is blank, not a blood pressure', hint: 'Prepare the data → Missing-value codes: 999.', done: d => !d.rows.some(r => d.headers.some(h => /sbp/i.test(h) && +r[h] === 999)) },
        { text: 'The duplicated patient removed', hint: '🩺 Check data → Remove duplicate rows.', done: d => uniqueIds(d, H(d, /^patient no/i)) },
        { text: 'The empty Notes column deleted', hint: '🩺 Check data → Delete (empty column).', done: d => !H(d, /^notes$/i) }
      ]
    },
    {
      id: 'messy-asthma', level: 'Intermediate', name: 'Messy 2 — Asthma trial with two header rows',
      description: 'Merged titles over the timepoints, units typed into cells, “-” and “.” for missing, typing errors (24.1 instead of 2.41) and mixed spellings.',
      book(XLSX) {
        const R = rng(902), rows = [['Inhaled therapy trial — FEV1 and asthma control'],
          ['ID', 'Arm', 'Age', 'Gender', 'FEV1 (L)', null, null, 'ACT score', null, null, 'Exacerbation'],
          [null, null, null, null, 'Baseline', 'Month 3', 'Month 6', 'Baseline', 'Month 3', 'Month 6', null]];
        for (let i = 1; i <= 44; i++) {
          const a = i % 2, f0 = R.n(2.4, 0.45), act0 = clamp(Math.round(R.n(15, 3)), 5, 25);
          const f = [f0, f0 + (a ? 0.28 : 0.08) + R.n(0, 0.2), f0 + (a ? 0.36 : 0.1) + R.n(0, 0.25)].map(v => Math.round(v * 100) / 100);
          const fc = f.map((v, k) => i === 9 && k === 1 ? Math.round(v * 1000) / 100 : i % 10 === 3 && k === 2 ? R.pick(['-', '.']) : i % 7 === 2 && k === 0 ? `${v} L` : v);
          const act = [act0, clamp(act0 + (a ? 4 : 1) + Math.round(R.n(0, 2)), 5, 25), clamp(act0 + (a ? 5 : 1) + Math.round(R.n(0, 2)), 5, 25)];
          rows.push([i, a ? 'Budesonide-formoterol' : 'Salbutamol', i === 30 ? '-' : Math.round(R.n(41, 12)), R.pick(['Female', 'Female', 'F', 'Male', 'male']),
            ...fc, ...act.map((v, k) => i % 12 === 5 && k === 2 ? '.' : v), R.pick(a ? ['No', 'No', 'No', 'Yes', 'yes'] : ['No', 'Yes', 'Yes', 'no'])]);
        }
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, sheet(XLSX, rows, ['E2:G2', 'H2:J2']), 'Trial'); return wb;
      },
      tasks: [
        { text: 'The two header rows joined (FEV1 (L)_Baseline …)', hint: 'Found by itself; see Prepare the data → Two header rows.', done: d => !!H(d, /fev1.*baseline/i) },
        { text: '“-” and “.” are blank cells', hint: 'Prepare the data → Missing-value codes: -, .', done: d => !d.rows.some(r => d.headers.some(h => ['-', '.'].includes(String(r[h] ?? '').trim()))) },
        { text: 'FEV1 cells are plain numbers (no “L”)', hint: '🩺 Check data → Fix (numbers with units).', done: (d, c, A) => d.headers.filter(h => /fev1/i.test(h)).every(h => allNum(d, h, A)) },
        { text: 'The typing error in FEV1 (a value above 10 L) corrected', hint: '🩺 Check data → Show, then ✎ Edit sheet and type 2.41 (or blank it).', done: (d, c, A) => d.headers.filter(h => /fev1/i.test(h)).every(h => vals(d, h).every(v => !(A.toNum(v) > 10))) },
        { text: 'Gender has two categories', hint: '🏷 Recode values on Gender.', done: d => distinct(d, H(d, /gender/i)) === 2 },
        { text: 'Exacerbation has two categories', hint: '🩺 Check data → Fix (spelling).', done: d => distinct(d, H(d, /exacerb/i)) === 2 },
        { text: 'FEV1 and ACT found as repeated measures in step 2', hint: 'Open step 2 after cleaning (⟳ Re-detect variables if needed).', done: (d, c) => !!c && ['FEV1', 'ACT'].every(k => c.variables.some(v => v.kind === 'repeated' && v.cols.some(x => x.col.includes(k)))) }
      ]
    },
    {
      id: 'messy-diabetes-long', level: 'Advanced', name: 'Messy 3 — Diabetes visits in long format',
      description: 'One row per visit instead of one row per patient, visit names typed differently, and the patients’ age and sex kept on a second sheet.',
      book(XLSX) {
        const R = rng(903), visits = [['ID', 'Group', 'Visit', 'HbA1c', 'Weight']], pts = [['ID', 'Age', 'Sex', 'Diabetes duration (years)']];
        const names = [['Baseline', 'baseline', 'Baseline'], ['Month 3', 'M3', '3 months', 'Month 3'], ['Month 6', 'Month 6', '6 months']];
        for (let i = 1; i <= 36; i++) {
          const g = i % 2 ? 'Empagliflozin' : 'Sitagliptin', h0 = R.n(8.6, 0.9), w0 = R.n(91, 13), d = g === 'Empagliflozin' ? 1 : 0.6;
          pts.push([i, Math.round(R.n(55, 9)), R.pick(['Female', 'Male']), Math.max(1, Math.round(R.n(8, 4)))]);
          [0, 1, 2].forEach(k => { if (k === 2 && i % 9 === 4) return; visits.push([i, g, R.pick(names[k]), r1(h0 - d * [0, 0.8, 1.1][k] + R.n(0, 0.3)), r1(w0 - d * [0, 2, 3.2][k] + R.n(0, 1))]); });
        }
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, sheet(XLSX, visits), 'Visits'); XLSX.utils.book_append_sheet(wb, sheet(XLSX, pts), 'Patients'); return wb;
      },
      tasks: [
        { text: 'Visit names written one way (Baseline, Month 3, Month 6)', hint: '🏷 Recode values on Visit: give M3 and 3 months the value Month 3, and so on.', done: d => H(d, /^visit$/i) ? distinct(d, H(d, /^visit$/i)) === 3 : !!H(d, /hba1c_month 3/i) },
        { text: 'One row per patient (HbA1c_Baseline, HbA1c_Month 3 …)', hint: '⇄ Long to wide: ID = ID, time = Visit, values = HbA1c and Weight.', done: d => uniqueIds(d, H(d, /^id$/i)) && !!H(d, /^hba1c_/i) },
        { text: 'Age and sex added from the Patients sheet', hint: 'Prepare the data → Data from another file: Add variables, from the sheet Patients, matched by ID.', done: d => !!H(d, /^age$/i) && !!H(d, /^sex$/i) },
        { text: 'HbA1c found as a repeated measure in step 2', hint: 'Open step 2 (⟳ Re-detect variables if needed).', done: (d, c) => !!c && c.variables.some(v => v.kind === 'repeated' && v.cols.some(x => /hba1c/i.test(x.col))) }
      ]
    },
    {
      id: 'messy-coded', level: 'Intermediate', name: 'Messy 4 — Coded data with a codebook (SPSS style)',
      description: 'Numbers instead of words (1 = male, 2 = female), 9 and -9 for missing, and a codebook on a second sheet: learn value labels and missing-value codes.',
      book(XLSX) {
        const R = rng(904), rows = [['id', 'group', 'age', 'sex', 'dm', 'sbp', 'ldl', 'mace']];
        for (let i = 1; i <= 80; i++) {
          const g = i % 2 ? 1 : 2;
          rows.push([i, g, Math.round(R.n(61, 9)), i % 17 === 6 ? 9 : R.pick([1, 2], [55, 45]), i % 23 === 11 ? 9 : R.pick([0, 1], [62, 38]),
            i % 14 === 3 ? -9 : Math.round(R.n(g === 1 ? 128 : 138, 13)), i % 19 === 8 ? -9 : r1(R.n(g === 1 ? 2.2 : 2.9, 0.6)), R.pick([0, 1], g === 1 ? [88, 12] : [74, 26])]);
        }
        const book = [['Variable', 'Meaning', 'Codes'], ['group', 'Treatment group', '1 = High-intensity statin, 2 = Standard care'], ['age', 'Age (years)', ''],
          ['sex', 'Sex', '1 = Male, 2 = Female, 9 = not recorded'], ['dm', 'Diabetes mellitus', '0 = No, 1 = Yes, 9 = not recorded'], ['sbp', 'Systolic BP (mmHg)', '-9 = not measured'],
          ['ldl', 'LDL cholesterol (mmol/L)', '-9 = not measured'], ['mace', 'Major adverse cardiac event at 1 year', '0 = No, 1 = Yes']];
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, sheet(XLSX, rows), 'Data'); XLSX.utils.book_append_sheet(wb, sheet(XLSX, book), 'Codebook'); return wb;
      },
      tasks: [
        { text: 'Missing codes blanked (9 in sex and dm, -9 in sbp and ldl)', hint: '🩺 Check data → Fix on each “probably a code for missing”, or 🏷 Recode values → tick blank for 9 in sex and dm.', done: d => !d.rows.some(r => +r.sbp === -9 || +r.ldl === -9 || +r.sex === 9 || +r.dm === 9) },
        { text: 'Group names in place of 1 and 2', hint: 'Step 2 → Label in report: High-intensity statin, Standard care.', done: (d, c) => !!c && ['1', '2'].every(g => c.groupLabels[g] && !/^\s*[12]( group)?\s*$/i.test(c.groupLabels[g])) },
        { text: 'Value labels for sex (1=Male, 2=Female)', hint: 'Step 2 → Value labels on sex.', done: (d, c) => !!c && c.variables.some(v => /^sex$/i.test(v.cols[0].col) && /1\s*[=:]/.test(v.valueLabels || '')) },
        { text: 'Value labels for dm and mace (0=No, 1=Yes)', hint: 'Step 2 → Value labels on dm and mace.', done: (d, c) => !!c && ['dm', 'mace'].every(k => c.variables.some(v => v.cols[0].col === k && /0\s*[=:]/.test(v.valueLabels || ''))) }
      ]
    }
  ];

  return { LIST, MESSY, get: id => LIST.find(e => e.id === id), getMessy: id => MESSY.find(e => e.id === id) };
})();
if (typeof module !== 'undefined') module.exports = Examples;
