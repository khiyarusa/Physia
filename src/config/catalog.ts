/**
 * Stage 26 catalog coverage map: every experiment entry listed in
 * docs/deep/11-experiment-catalog.md (128 unique IDs across MEC/GRV/FLU/WAV/
 * ELM/THM/REL/QNT) is either mapped to a shipped hand-authored experiment on
 * disk or explicitly cut with a bilingual reason. `scripts/catalog-coverage.mjs`
 * generates docs/qa/catalog-coverage.json and CI checks freshness + targets.
 */

export type CatalogLabKey =
  | 'mechanics'
  | 'gravity'
  | 'fluids'
  | 'waves'
  | 'electricity'
  | 'thermo'
  | 'rq';

export interface CatalogShipTarget {
  readonly lab: CatalogLabKey;
  readonly experiment: string;
}

export interface CatalogCutReason {
  readonly en: string;
  readonly fa: string;
}

export const CATALOG_SHIPPED: Readonly<Record<string, CatalogShipTarget>> = {
  // Mechanics
  'MEC-03': { lab: 'mechanics', experiment: 'projectile-range' },
  'MEC-05': { lab: 'mechanics', experiment: 'friction-stop' },
  'MEC-06': { lab: 'mechanics', experiment: 'incline-slip' },
  'MEC-07': { lab: 'mechanics', experiment: 'elastic-collision' },
  'MEC-08': { lab: 'mechanics', experiment: 'inelastic-collision' },
  'MEC-10': { lab: 'mechanics', experiment: 'pendulum-period' },
  'MEC-11': { lab: 'mechanics', experiment: 'double-pendulum' },
  'MEC-12': { lab: 'mechanics', experiment: 'spring-oscillator' },
  'MEC-15': { lab: 'mechanics', experiment: 'torque-balance' },
  'MEC-16': { lab: 'mechanics', experiment: 'center-of-mass' },
  'MEC-17': { lab: 'mechanics', experiment: 'angular-momentum' },
  'MEC-19': { lab: 'mechanics', experiment: 'atwood-machine' },
  // Gravity & orbits
  'GRV-01': { lab: 'gravity', experiment: 'hohmann-leo-geo' },
  'GRV-04': { lab: 'gravity', experiment: 'escape-velocity' },
  'GRV-05': { lab: 'gravity', experiment: 'earth-moon' },
  'GRV-06': { lab: 'gravity', experiment: 'binary-stars' },
  'GRV-07': { lab: 'gravity', experiment: 'figure-eight' },
  'GRV-08': { lab: 'gravity', experiment: 'lagrange-playground' },
  'GRV-09': { lab: 'gravity', experiment: 'slingshot-assist' },
  'GRV-10': { lab: 'gravity', experiment: 'roche-limit' },
  'GRV-11': { lab: 'gravity', experiment: 'galaxy-collision' },
  'GRV-15': { lab: 'gravity', experiment: 'full-solar' },
  // Fluids
  'FLU-01': { lab: 'fluids', experiment: 'float-or-sink' },
  'FLU-02': { lab: 'fluids', experiment: 'archimedes' },
  'FLU-03': { lab: 'fluids', experiment: 'pressure-vs-depth' },
  'FLU-05': { lab: 'fluids', experiment: 'torricelli' },
  'FLU-06': { lab: 'fluids', experiment: 'bernoulli-venturi' },
  'FLU-10': { lab: 'fluids', experiment: 'wave-pool' },
  'FLU-14': { lab: 'fluids', experiment: 'vortex-dye' },
  'FLU-15': { lab: 'fluids', experiment: 'laminar-turbulent' },
  // Waves & optics
  'WAV-01': { lab: 'waves', experiment: 'two-pebbles' },
  'WAV-02': { lab: 'waves', experiment: 'double-slit-tank' },
  'WAV-03': { lab: 'waves', experiment: 'single-slit-barrier' },
  'WAV-05': { lab: 'waves', experiment: 'standing-string' },
  'WAV-06': { lab: 'waves', experiment: 'beats-resonance' },
  'WAV-07': { lab: 'waves', experiment: 'doppler-passby' },
  'WAV-08': { lab: 'waves', experiment: 'beats-resonance' },
  'WAV-10': { lab: 'waves', experiment: 'total-internal-reflection' },
  'WAV-11': { lab: 'waves', experiment: 'prism-rainbow' },
  'WAV-12': { lab: 'waves', experiment: 'lens-bench' },
  // Electricity & magnetism
  'ELM-01': { lab: 'electricity', experiment: 'first-light' },
  'ELM-02': { lab: 'electricity', experiment: 'internal-resistance' },
  'ELM-03': { lab: 'electricity', experiment: 'series-parallel-lamps' },
  'ELM-05': { lab: 'electricity', experiment: 'voltage-divider' },
  'ELM-06': { lab: 'electricity', experiment: 'rc-charge' },
  'ELM-07': { lab: 'electricity', experiment: 'rl-kick' },
  'ELM-09': { lab: 'electricity', experiment: 'dipole-lines' },
  'ELM-10': { lab: 'electricity', experiment: 'two-charges' },
  'ELM-11': { lab: 'electricity', experiment: 'equipotential-map' },
  'ELM-12': { lab: 'electricity', experiment: 'plates-test-charge' },
  'ELM-14': { lab: 'electricity', experiment: 'velocity-selector' },
  'ELM-15': { lab: 'electricity', experiment: 'cyclotron-circle' },
  'ELM-16': { lab: 'electricity', experiment: 'induction-lenz' },
  'ELM-17': { lab: 'electricity', experiment: 'motor-spinup' },
  'ELM-18': { lab: 'electricity', experiment: 'generator-braking' },
  'ELM-19': { lab: 'electricity', experiment: 'transformer-turns' },
  // Thermodynamics
  'THM-01': { lab: 'thermo', experiment: 'squeeze-boyle' },
  'THM-02': { lab: 'thermo', experiment: 'speed-distribution' },
  'THM-03': { lab: 'thermo', experiment: 'squeeze-boyle' },
  'THM-04': { lab: 'thermo', experiment: 'charles-expansion' },
  'THM-05': { lab: 'thermo', experiment: 'adiabatic-squeeze' },
  'THM-06': { lab: 'thermo', experiment: 'conduction-melt-race' },
  'THM-08': { lab: 'thermo', experiment: 'radiation-wien' },
  'THM-09': { lab: 'thermo', experiment: 'ice-to-steam' },
  'THM-12': { lab: 'thermo', experiment: 'carnot-bound' },
  'THM-13': { lab: 'thermo', experiment: 'otto-cycle' },
  'THM-14': { lab: 'thermo', experiment: 'fridge-cop' },
  'THM-15': { lab: 'thermo', experiment: 'free-expansion' },
  // Relativity & quantum
  'REL-01': { lab: 'rq', experiment: 'light-clock' },
  'REL-02': { lab: 'rq', experiment: 'twin-journey' },
  'REL-03': { lab: 'rq', experiment: 'length-both-frames' },
  'REL-04': { lab: 'rq', experiment: 'doppler-spectrum' },
  'REL-05': { lab: 'rq', experiment: 'velocity-addition' },
  'REL-06': { lab: 'rq', experiment: 'energy-cost' },
  'QNT-01': { lab: 'rq', experiment: 'double-slit-buildup' },
  'QNT-02': { lab: 'rq', experiment: 'box-levels' },
  'QNT-03': { lab: 'rq', experiment: 'tunneling-stm' },
  'QNT-04': { lab: 'rq', experiment: 'photoelectric' },
  'QNT-05': { lab: 'rq', experiment: 'balmer-lines' },
  'QNT-06': { lab: 'rq', experiment: 'orbital-shapes' },
  'QNT-07': { lab: 'rq', experiment: 'uncertainty-squeeze' },
  'QNT-10': { lab: 'thermo', experiment: 'radiation-wien' },
};

/** Category-level cut reasons; generated coverage shows them on every cut ID. */
export const CATALOG_CUT_REASONS: Readonly<Record<string, CatalogCutReason>> = {
  MEC: {
    en: 'Cut from the v2 content wave: the shipped mechanics set covers the core teaching arc; this variant needs an extra 3D/contact scene or solver not authored yet (v3 content backlog).',
    fa: 'از موج محتوای v2 حذف شد: مجموعهٔ مکانیکِ ارائه‌شده قوس آموزشی اصلی را پوشش می‌دهد؛ این گونه به صحنهٔ سه‌بعدی/تماسی یا حل‌کنندهٔ اضافه نیاز دارد که هنوز نوشته نشده (فهرست کار v3).',
  },
  GRV: {
    en: 'Cut from the v2 content wave: the shipped gravity presets cover orbits, chaos, Lagrange, slingshot, tides and galaxies; this entry needs a dedicated visual/particle-scaled scene deferred to v3.',
    fa: 'از موج محتوای v2 حذف شد: پیش‌تنظیم‌های گرانشِ ارائه‌شده مدار، آشوب، لاگرانژ، قلاب‌سنگ، جزرومد و کهکشان را پوشش می‌دهند؛ این ورودی صحنهٔ بصری/ذره‌ای اختصاصی می‌خواهد و به v3 موکول شد.',
  },
  FLU: {
    en: 'Cut from the v2 content wave: the shipped WCSPH/heightfield/pipe set covers floating, pressure, Torricelli, Bernoulli, waves, vortices and turbulence; this special case is deferred to v3.',
    fa: 'از موج محتوای v2 حذف شد: مجموعهٔ WCSPH/ارتفاع‌سنج/لولهٔ ارائه‌شده شناوری، فشار، توریچلی، برنولی، موج، گردابه و آشفتگی را پوشش می‌دهد؛ این حالت ویژه به v3 موکول شد.',
  },
  WAV: {
    en: 'Cut from the v2 content wave: wave tank, string, optics and sound experiments cover the core vectors; this catalog entry is deferred to v3 (polarization has an analytic Malus calculator panel, not a full bench).',
    fa: 'از موج محتوای v2 حذف شد: آزمایش‌های حوضچهٔ موج، رشته، اپتیک و صوت بردارهای اصلی را پوشش می‌دهند؛ این ورودی کاتالوگ به v3 موکول شد (قطبش یک پنل ماشین‌حساب تحلیلی مالوس دارد، نه میز کامل).',
  },
  ELM: {
    en: 'Cut from the v2 content wave: the shipped MNA/field/Boris/machine experiments cover DC/AC/fields/Lorentz/induction/transformers/motors; this entry is deferred to v3.',
    fa: 'از موج محتوای v2 حذف شد: آزمایش‌های MNA/میدان/بوریس/ماشینِ ارائه‌شده جریان مستقیم/متناوب/میدان‌ها/لورنتس/القا/ترانسفورماتور/موتور را پوشش می‌دهند؛ این ورودی به v3 موکول شد.',
  },
  THM: {
    en: 'Cut from the v2 content wave: gas kinetics, processes, conduction, radiation, phase change and cycles are shipped; this extension is deferred to v3.',
    fa: 'از موج محتوای v2 حذف شد: سینتیک گاز، فرایندها، رسانش، تابش، تغییر فاز و چرخه‌ها ارائه شده‌اند؛ این گسترش به v3 موکول شد.',
  },
  REL: {
    en: 'Cut from the v2 content wave: honest computed relativistic visual models cover clocks, twins, length, Doppler, velocity addition and energy; this extra diagram/scene is deferred to v3.',
    fa: 'از موج محتوای v2 حذف شد: مدل‌های بصری محاسبه‌شدهٔ صادقانهٔ نسبیتی ساعت، دوقلو، طول، دوپلر، جمع سرعت و انرژی را پوشش می‌دهند؛ این نمودار/صحنهٔ اضافه به v3 موکول شد.',
  },
  QNT: {
    en: 'Cut from the v2 content wave: double-slit buildup, box levels, tunneling, photoelectric, Balmer, orbitals, uncertainty and Planck are shipped; this extension is deferred to v3.',
    fa: 'از موج محتوای v2 حذف شد: انباشت دوشکافی، ترازهای جعبه، تونل‌زنی، فوتوالکتریک، بالمر، اوربیتال‌ها، عدم‌قطعیت و پلانک ارائه شده‌اند؛ این گسترش به v3 موکول شد.',
  },
};
