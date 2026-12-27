/**
 * Stage 25 cross-lab model cards for Waves, Electricity and Thermodynamics
 * experiments. Every experiment gets a one-click, bilingual card with its
 * solver/model, assumptions, limits, formula reference and validation
 * evidence. Formulas and references map to docs/deep/12.
 */

export type ModelLab = 'waves' | 'electricity' | 'thermo';

export interface ModelText {
  readonly fa: string;
  readonly en: string;
}

export interface ModelCardVariable {
  readonly symbol: string;
  readonly unit: string;
  readonly label: ModelText;
  readonly controlTestId?: string;
}

export interface ModelCardFamily {
  readonly id: string;
  readonly model: ModelText;
  readonly assumptions: ModelText;
  readonly limits: ModelText;
  readonly validation: ModelText;
  readonly validationRef: string;
}

export interface ExperimentModelCard {
  readonly lab: ModelLab;
  readonly id: string;
  readonly family: string;
  readonly formula: string;
  readonly resultUnit: string;
  readonly variables: readonly ModelCardVariable[];
}

const t = (fa: string, en: string): ModelText => ({ fa, en });

export const MODEL_CARD_FAMILIES: readonly ModelCardFamily[] = [
  // Waves
  {
    id: 'waves-ripple',
    model: t(
      'معادلهٔ موج اسکالر دوبعدی روی شبکهٔ محدود (مرکز تفاضلی پنج‌نقطه‌ای، مرز جاذب مِر یا دیوار بازتابی).',
      'Scalar 2D wave equation on a finite-difference grid (5-point stencil, Mur absorbing boundary or reflective wall).',
    ),
    assumptions: t(
      'محیط خطی، همگن و همسان‌گرد؛ سرعت موج ثابت و مقیاس‌شده برای خوانایی؛ دیواره/شکاف با یک سلول شبکه کوانتیزه می‌شود.',
      'Linear, homogeneous, isotropic medium; constant scaled wave speed; barriers/slits quantised to one grid cell.',
    ),
    limits: t(
      'نه SPH، نه الکترومغناطیس و نه معادلهٔ موج سه‌بعدی؛ پاشندگی عددی برای طول‌موج‌های نزدیک به شبکه هشدار داده می‌شود.',
      'Not SPH, not electromagnetism and not a 3D wave equation; numerical dispersion is warned when wavelength approaches the grid spacing.',
    ),
    validation: t(
      'سرعت قله با ±۲٪ و فاصلهٔ نوارهای تداخلی با ±۵٪ نسبت به λL/d در تست‌های CI تأیید می‌شود.',
      'Pulse speed within ±2% and double-slit fringe spacing within ±5% of λL/d are asserted in CI.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §6, §12; docs/07-waves-optics.md',
  },
  {
    id: 'waves-string',
    model: t(
      'معادلهٔ موج یک‌بعدی رشته تحت کشش با مرز ثابت/آزاد و تحریک هارمونیک.',
      '1D wave equation for a tensioned string with fixed/free boundaries and harmonic drive.',
    ),
    assumptions: t(
      'رشتهٔ ایده‌آل بدون سختی خمشی و بدون اتلاف غیرخطی؛ کشش و چگالی خطی ثابت.',
      'Ideal string with no bending stiffness or nonlinear loss; constant tension and linear density.',
    ),
    limits: t(
      'ارتعاشات دامنهٔ بزرگ، شکست رشته و کوپلینگ به هوا مدل نشده‌اند.',
      'Large-amplitude nonlinear vibration, string breakage and air coupling are not modelled.',
    ),
    validation: t(
      'بسامدهای هارمونیک fₙ = n/(2L)√(T/μ) با خطای کمتر از ۱٪ در تست‌های CI بررسی می‌شوند.',
      'Harmonic frequencies fₙ = n/(2L)√(T/μ) are checked within 1% in CI.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §6, §12; docs/07-waves-optics.md',
  },
  {
    id: 'waves-optics',
    model: t(
      'اپتیک هندسی پرتوی: قانون اسنل، بازتاب فرنل، عدسی نازک و پاشندگی کوشی؛ دیاگرام پرتو از همان ریاضی خوانش‌ها ساخته می‌شود.',
      'Geometric ray optics: Snell’s law, Fresnel reflection, thin-lens imaging and Cauchy dispersion; ray diagrams use the same math as the readouts.',
    ),
    assumptions: t(
      'پرتوهای نوری مستقل، سطوح تخت/کروی ایده‌آل و عدسی نازک با فاصلهٔ کانونی ثابت؛ طول‌موج‌ها در بازهٔ مرئی.',
      'Independent light rays, ideal flat/curved surfaces and a thin lens with fixed focal length; wavelengths in the visible range.',
    ),
    limits: t(
      'پراش و تداخل موجی، عدسی ضخیم/کروی واقعی و ردیابی پرتو در محیط ناهمگن مدل نمی‌شوند.',
      'Wave diffraction/interference, thick or real spherical lenses and rays in inhomogeneous media are not modelled.',
    ),
    validation: t(
      'اسنل با ±۰٫۱ درجه، عدسی نازک با ±۰٫۵٪ و پاشندگی منشور با ±۵٪ در CI تأیید می‌شوند.',
      'Snell within ±0.1°, thin lens within ±0.5% and prism dispersion within ±5% are asserted in CI.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §6, §12; docs/07-waves-optics.md',
  },
  {
    id: 'waves-sound',
    model: t(
      'آکوستیک خطی: دوپلر برای منبع متحرک، ضربان دو بسامد، لولهٔ تشدید و طیف فوریه.',
      'Linear acoustics: moving-source Doppler, two-tone beats, closed resonance tube and Fourier spectrum.',
    ),
    assumptions: t(
      'سرعت صوت ثابت در هوا (c=343 m/s) و منبع/شنونده روی یک خط؛ جریان هوا و دمای متغیر لحاظ نمی‌شود.',
      'Constant speed of sound in air (c=343 m/s) with source/listener along one line; air flow and temperature gradients are ignored.',
    ),
    limits: t(
      'شوک ماخ عبوری مسدود و هشدار داده می‌شود؛ میرا‌سازی و پیچیدگی غیرخطی مدل نمی‌شوند.',
      'Supersonic shock is guarded with a warning; damping and nonlinear acoustics are not modelled.',
    ),
    validation: t(
      'دوپلر ۴۴۰ هرتز با سرعت ۲۰ m/s حدود ۴۶۷ هرتز (۰٫۵٪) و ضربان ۴۴۰+۴۴۴ = ۴ هرتز (۱٪) بررسی می‌شود.',
      'Doppler 440 Hz at 20 m/s ≈467 Hz (0.5%) and 440+444 beats = 4 Hz (1%) are tested.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §6, §12; docs/07-waves-optics.md',
  },
  // Electricity
  {
    id: 'elec-circuit-dc',
    model: t(
      'تحلیل گره اصلاح‌شده (MNA) برای مدار مقاومتی/گذرا با حل خطی و گام‌زمانی پس‌رو.',
      'Modified nodal analysis (MNA) with linear solve and implicit backward-Euler stepping for the circuit.',
    ),
    assumptions: t(
      'اجزای ایده‌آل با پارامترهای متمرکز؛ سوئیچ مقاومت صفر/بی‌نهایت تقریبی؛ گره‌های شناور با رسانایی کوچک تشخیص داده می‌شوند.',
      'Lumped ideal components; switches approximated as zero/infinite resistance; floating nodes are detected with tiny conductance.',
    ),
    limits: t(
      'اثرات الکترومغناطیسی پراکنده، اثر انگشت دمایی و مدل حرارتی فیوز مدل نمی‌شود؛ فیوز منطقی/آستانه‌ای است.',
      'Distributed electromagnetic effects, thermal drift and fuse thermal dynamics are not modelled; the fuse is a threshold element.',
    ),
    validation: t(
      'بقایای KCL/KVL زیر 1e-9 و مقاومت‌های سری/موازی/تقسیم‌کنندهٔ بارگذاری‌شده با خطای زیر ۰٫۱٪ در CI تأیید می‌شوند.',
      'KCL/KVL residuals below 1e-9 and series/parallel/loaded-divider vectors within 0.1% are asserted in CI.',
    ),
    validationRef:
      'docs/deep/12-formulas-units-reference.md §7, §12; docs/08-electricity-magnetism.md',
  },
  {
    id: 'elec-circuit-ac',
    model: t(
      'MNA گذرا با گام‌های ریزتر از دوره/۱۰۰ برای منبع سینوسی و مقایسه با فازور.',
      'Transient MNA with substeps ≤ period/100 for sinusoidal sources and phasor comparison.',
    ),
    assumptions: t(
      'مقادیر متمرکز و خطی؛ منبع AC سینوسی ایده‌آل با مقاومت داخلی مشخص.',
      'Lumped linear elements; ideal sinusoidal AC source with stated internal resistance.',
    ),
    limits: t(
      'پاسخ فرکانس‌بالا/پارازیتی و تلفات هستهٔ مغناطیسی مدل نمی‌شوند.',
      'High-frequency parasitics and magnetic core losses are not modelled.',
    ),
    validation: t(
      'امپدانس خازنی X_C=1/(ωC) با اختلاف کمتر از ۲٪ نسبت به فازور در CI بررسی می‌شود.',
      'Capacitive reactance X_C=1/(ωC) matches the phasor within 2% in CI.',
    ),
    validationRef:
      'docs/deep/12-formulas-units-reference.md §7, §12; docs/08-electricity-magnetism.md',
  },
  {
    id: 'elec-fields',
    model: t(
      'الکترواستاتیک کولمبی: برهم‌نهی برداری میدان/پتانسیل نقطه‌ای، اصلاح نرم‌سازی نزدیک بار و خطوط میدان محاسبه‌شده.',
      'Coulomb electrostatics: vector superposition of point fields/potentials, near-charge softening and computed field lines.',
    ),
    assumptions: t(
      'بارها نقطه‌ای و ساکن؛ خلأ با ثابت ε₀ SI؛ نرم‌سازی نزدیک بار برای پایداری عددی به‌صورت شفاف گزارش می‌شود.',
      'Static point charges in vacuum with SI ε₀; near-charge softening is reported explicitly.',
    ),
    limits: t(
      'بار القایی، دی‌الکتریک واقعی با سطح مشترک و میدان مغناطیسی وابسته به زمان مدل نمی‌شوند.',
      'Induced charge, real dielectric interfaces and time-dependent magnetic fields are not modelled.',
    ),
    validation: t(
      'E=kq/r² و V=kq/r با خطای 1e-9، دوقطبی دور با ۱٪ و دو بار +۱µC نیروی ۰٫۸۹۹ نیوتن در CI تأیید می‌شوند.',
      'E=kq/r² and V=kq/r match to 1e-9, far dipole within 1% and two +1 µC charges give 0.899 N in CI.',
    ),
    validationRef:
      'docs/deep/12-formulas-units-reference.md §7, §12; docs/08-electricity-magnetism.md',
  },
  {
    id: 'elec-lorentz',
    model: t(
      'پیش‌رانش ذرهٔ باردار با روش بوریس در میدان‌های E و B ثابت (شعاع/دورهٔ سیکلوترون، انتخابگر سرعت، پیچ).',
      'Charged-particle pushing with the Boris method in static E and B fields (cyclotron radius/period, velocity selector, helix).',
    ),
    assumptions: t(
      'میدان‌ها یکنواخت و ثابت؛ ذرهٔ نسبیتی‌نشده با بار مشخص (پروتون/الکترون)؛ برخورد و تابش سینکروترون حذف شده‌اند.',
      'Uniform static fields; non-relativistic particle with stated charge (proton/electron); collisions and synchrotron radiation omitted.',
    ),
    limits: t(
      'میدان‌های خودساز، نسبیت و تابش الکترومغناطیسی مدل نمی‌شوند؛ مقیاس‌های نمایشی برای الکترون برچسب‌دار است.',
      'Self-fields, relativity and electromagnetic radiation are not modelled; electron bench scales are labelled.',
    ),
    validation: t(
      'پروتون 1e6 m/s در 0.10 T: شعاع 0.104 m و دورهٔ 6.56e-7 s با خطای ≤۰٫۵٪ و حفظ سرعت بوریس در CI تأیید می‌شود.',
      'Proton at 1e6 m/s in 0.10 T: radius 0.104 m and period 6.56e-7 s within ≤0.5%; Boris speed conservation is tested in CI.',
    ),
    validationRef:
      'docs/deep/12-formulas-units-reference.md §7, §12; docs/08-electricity-magnetism.md',
  },
  {
    id: 'elec-induction',
    model: t(
      'القای فارادی با شار محاسبه‌شده از میدان/سیم‌پیچ، قانون لنز، ترانسفورماتور ایده‌آل/باردار و مدل موتور/ژنراتور DC.',
      'Faraday induction from computed flux, Lenz sign, ideal/loaded transformer and a DC motor/generator model.',
    ),
    assumptions: t(
      'شار یکنواخت روی سطح مؤثر و کوپلینگ کامل ترانسفورماتور؛ تلفات مکانیکی/هسته‌ای جداگانه و ثابت.',
      'Uniform flux over the effective area and perfect transformer coupling; mechanical/core losses are separate constants.',
    ),
    limits: t(
      'هیسترزیس، جریان گردابی سه‌بعدی و اشباع هسته مدل نمی‌شوند.',
      'Hysteresis, 3D eddy currents and core saturation are not modelled.',
    ),
    validation: t(
      'EMF=−N dΦ/dt با ۱٪، ترانسفورماتور ۲۳۰→۱۲ ولت با نسبت ۰٫۰۵۲۲ و موتور DC با خطای توان زیر ۱٪ در CI تأیید می‌شوند.',
      'EMF=−N dΦ/dt within 1%, 230→12 V transformer ratio 0.0522 and DC motor energy residual <1% are tested in CI.',
    ),
    validationRef:
      'docs/deep/12-formulas-units-reference.md §7, §12; docs/08-electricity-magnetism.md',
  },
  // Thermodynamics
  {
    id: 'thermo-gas',
    model: t(
      'گاز ایده‌آل جنبشی: ذرات با برخوردهای الاستیک و دیواره‌های متحرک؛ دما از میانگین انرژی جنبشی و فشار از ضربهٔ دیواره.',
      'Kinetic ideal gas: elastic particle collisions with moving walls; temperature from mean kinetic energy, pressure from wall impulse.',
    ),
    assumptions: t(
      'ذرات نقطه‌ای بدون حجم و نیروی بین‌مولکولی؛ برخوردهای دوبعدی/سه‌بعدی الاستیک؛ تعداد ذرات نمایشی از تعداد مول مستقل است.',
      'Point particles without volume or intermolecular forces; elastic collisions; display particle count is independent of moles.',
    ),
    limits: t(
      'نیروی بین‌مولکولی و حجم مولکولی در شبیه‌سازی ذره‌ای نیست؛ گزینهٔ van der Waals فقط تصحیح معادلهٔ حالت برای همان n,T,V است و مایع‌شدن را شبیه‌سازی نمی‌کند.',
      'Intermolecular forces and molecular volume are absent from the particle box; the van der Waals option is an equation-of-state correction for the same n,T,V and does not simulate liquefaction.',
    ),
    validation: t(
      'pV=nRT با اختلاف کمتر از ۲٪ و سرعت‌های میانگین ماکسول-بولتزمن با کمتر از ۳٪ در CI تأیید می‌شوند؛ دما مستقل از تعداد ذرات است.',
      'pV=nRT within 2% and Maxwell–Boltzmann mean speeds within 3% are tested in CI; temperature is count-independent.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §8, §12; docs/09-thermodynamics.md',
  },
  {
    id: 'thermo-conduction',
    model: t(
      'رسانش گرمایی یک‌بعدی با معادلهٔ گرما و حل FTCS صریح؛ شار و پروفایل دما زنده.',
      '1D heat conduction with the heat equation and explicit FTCS scheme; live flux and temperature profile.',
    ),
    assumptions: t(
      'خصوصیات ماده ثابت و همگن؛ تماس کامل در مرزها؛ پایداری با شرط CFL گام زمانی.',
      'Constant homogeneous material properties; perfect boundary contact; timestep limited by CFL stability.',
    ),
    limits: t(
      'تابش، همرفت و تغییر فاز در میله لحاظ نمی‌شود؛ تغییر جنس فقط جدول ثابت‌ها را عوض می‌کند.',
      'Radiation, convection and phase change in the rod are omitted; material switch only changes the constants table.',
    ),
    validation: t(
      'شار رسانش مس ۸٫۰۲ W و چوب ۰٫۰۰۳۰ W و نسبت پخش‌پذیری ~۶۶۰ با تست CI مقایسه می‌شوند.',
      'Copper 8.02 W, wood 0.0030 W conduction and diffusivity ratio ~660 are asserted in CI.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §8, §12; docs/09-thermodynamics.md',
  },
  {
    id: 'thermo-radiation',
    model: t(
      'تابش جسم سیاه: قانون استفان-بولتزمن، پلانک برای طیف و قانون وین برای قله؛ سرمایش نیوتنی.',
      'Blackbody radiation: Stefan–Boltzmann law, Planck spectrum, Wien peak and Newton cooling.',
    ),
    assumptions: t(
      'تابش‌دهنده/جذب‌کنندهٔ خاکستری با ضریب گسیل δ؛ محیط اطراف دمای ثابت.',
      'Grey emitter/absorber with emissivity δ; surroundings at fixed temperature.',
    ),
    limits: t(
      'اثرات جوی/گلخانه‌ای و طیف غیرخاکستری واقعی مدل نمی‌شوند.',
      'Atmospheric/greenhouse effects and real non-grey spectra are not modelled.',
    ),
    validation: t(
      'قلهٔ وین ≈۷٫۲ میکرومتر برای ۴۰۰ K و تبادل تابشی ≈۹۴ W و سرمایش نیوتنی در CI بررسی می‌شوند؛ قلهٔ پلانک با وین <۱٪.',
      'Wien peak ≈7.2 µm at 400 K, radiative exchange ≈94 W and Newton cooling are tested; Planck peak matches Wien within 1% in CI.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §8, §12; docs/09-thermodynamics.md',
  },
  {
    id: 'thermo-phase',
    model: t(
      'کالریمتری و گرمای نهان: انتقال انرژی بین فازها با ظرفیت‌های گرمایی و آنتالپی ذوب/تبخیر.',
      'Calorimetry and latent heat: energy transfer across phases using heat capacities and fusion/vaporisation enthalpies.',
    ),
    assumptions: t(
      'فشار ثابت ۱ اتمسفر، جرم و مادهٔ مشخص، بدون فوق‌سردی یا هسته‌زایی.',
      'Constant 1 atm, stated mass/material, no supercooling or nucleation kinetics.',
    ),
    limits: t(
      'ناهمگنی دما در نمونه و انتقال گرمای ناپایا شبیه‌سازی نمی‌شود؛ منحنی دمای-انرژی قطعه‌ای است.',
      'Temperature non-uniformity and transient heat transfer are not simulated; the temperature-energy curve is piecewise.',
    ),
    validation: t(
      'انرژی‌های قطعه‌ای یخ −۲۰ تا بخار، فلات‌های ذوب/جوشش و کالریمتری در تست CI تأیید می‌شوند.',
      'Segment energies for ice −20 °C to steam, melting/boiling plateaus and calorimetry are asserted in CI.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §8, §12; docs/09-thermodynamics.md',
  },
  {
    id: 'thermo-cycles',
    model: t(
      'چرخه‌های ترمودینامیکی با گاز ایده‌آل: کار و گرما از انتگرال p dV و قوانین اول/دوم؛ کارنو، اتو، دیزل و استیرلینگ.',
      'Ideal-gas thermodynamic cycles: work/heat from ∫p dV and first/second laws; Carnot, Otto, Diesel and Stirling.',
    ),
    assumptions: t(
      'گاز ایده‌آل با γ ثابت؛ مسیرهای شبه‌استاتیک؛ بازدهٔ کارنو کران بالای نظری است.',
      'Ideal gas with constant γ; quasi-static paths; Carnot efficiency is the theoretical upper bound.',
    ),
    limits: t(
      'برگشت‌ناپذیری احتراق، اصطکاک و تلفات مکانیکی مدل نمی‌شوند؛ بازدهٔ واقعی موتور کمتر است.',
      'Combustion irreversibility, friction and mechanical losses are not modelled; real engine efficiency is lower.',
    ),
    validation: t(
      'کارنو ۶۰۰/۳۰۰ K = ۵۰٪، اتو r=8 ≈۵۶٫۵٪ و تقاضای دوم ΔS≥0 در CI تأیید می‌شوند؛ بازده هرگز از کران کارنو بیشتر نمی‌شود.',
      'Carnot 600/300 K = 50%, Otto r=8 ≈56.5% and second-law ΔS≥0 are tested; efficiency never exceeds the Carnot bound in CI.',
    ),
    validationRef: 'docs/deep/12-formulas-units-reference.md §8, §12; docs/09-thermodynamics.md',
  },
];

const v = (
  symbol: string,
  unit: string,
  fa: string,
  en: string,
  controlTestId?: string,
): ModelCardVariable => ({
  symbol,
  unit,
  label: t(fa, en),
  ...(controlTestId ? { controlTestId } : {}),
});

export const EXPERIMENT_MODEL_CARDS: readonly ExperimentModelCard[] = [
  // Waves (10)
  {
    lab: 'waves',
    id: 'two-pebbles',
    family: 'waves-ripple',
    formula: 'λ = c / f, Δy = λL/d',
    resultUnit: 'm',
    variables: [
      v('c', 'm/s', 'سرعت موج', 'wave speed'),
      v('f', 'Hz', 'بسامد', 'frequency', 'wave-freq'),
    ],
  },
  {
    lab: 'waves',
    id: 'double-slit-tank',
    family: 'waves-ripple',
    formula: 'Δy = λL / d',
    resultUnit: 'm',
    variables: [
      v('λ', 'm', 'طول موج', 'wavelength'),
      v('L', 'm', 'فاصله تا صفحه', 'screen distance'),
      v('d', 'm', 'فاصلهٔ چشمه‌ها', 'source spacing'),
    ],
  },
  {
    lab: 'waves',
    id: 'single-slit-barrier',
    family: 'waves-ripple',
    formula: 'sin θ ≈ λ / a',
    resultUnit: 'rad',
    variables: [v('λ', 'm', 'طول موج', 'wavelength'), v('a', 'm', 'عرض شکاف', 'slit width')],
  },
  {
    lab: 'waves',
    id: 'standing-string',
    family: 'waves-string',
    formula: 'fₙ = n/(2L) · √(T/μ)',
    resultUnit: 'Hz',
    variables: [
      v('T', 'N', 'کشش طناب', 'tension', 'wave-string-tension'),
      v('μ', 'kg/m', 'چگالی خطی', 'linear density', 'wave-string-density'),
      v('L', 'm', 'طول', 'length', 'wave-string-length'),
    ],
  },
  {
    lab: 'waves',
    id: 'lens-bench',
    family: 'waves-optics',
    formula: '1/f = 1/dₒ + 1/dᵢ, m = −dᵢ/dₒ',
    resultUnit: 'm',
    variables: [
      v('f', 'm', 'فاصلهٔ کانونی', 'focal length', 'wave-lens-f'),
      v('dₒ', 'm', 'فاصلهٔ جسم', 'object distance', 'wave-lens-x'),
    ],
  },
  {
    lab: 'waves',
    id: 'prism-rainbow',
    family: 'waves-optics',
    formula: 'n(λ) = A + B / λ²',
    resultUnit: '1',
    variables: [
      v('λ', 'm', 'طول موج', 'wavelength', 'wave-wavelength'),
      v('n', '1', 'ضریب شکست', 'refractive index'),
    ],
  },
  {
    lab: 'waves',
    id: 'total-internal-reflection',
    family: 'waves-optics',
    formula: 'n₁ sin θ₁ = n₂ sin θ₂, sin θc = n₂/n₁',
    resultUnit: 'rad',
    variables: [
      v('θ₁', 'rad', 'زاویهٔ تابش', 'incidence angle', 'wave-laser-angle'),
      v('n₁', '1', 'ضریب شکست محیط', 'medium index'),
    ],
  },
  {
    lab: 'waves',
    id: 'doppler-passby',
    family: 'waves-sound',
    formula: 'f_obs = f (v / (v ± v_s))',
    resultUnit: 'Hz',
    variables: [
      v('f', 'Hz', 'بسامد چشمه', 'source frequency', 'wave-sound-freq'),
      v('v_s', 'm/s', 'سرعت منبع', 'source speed', 'wave-doppler-speed'),
    ],
  },
  {
    lab: 'waves',
    id: 'beats-resonance',
    family: 'waves-sound',
    formula: 'f_beat = |f₂ − f₁|, L = (2n−1)λ/4',
    resultUnit: 'Hz',
    variables: [
      v('f₁', 'Hz', 'بسامد اول', 'first frequency', 'wave-sound-freq'),
      v('f₂', 'Hz', 'بسامد دوم', 'second frequency', 'wave-beat-f2'),
    ],
  },
  {
    lab: 'waves',
    id: 'laser-maze',
    family: 'waves-optics',
    formula: 'θ_r = θ_i, n₁ sin θ₁ = n₂ sin θ₂',
    resultUnit: 'rad',
    variables: [
      v('θ_r', 'rad', 'زاویهٔ بازتاب', 'reflection angle'),
      v('θ_i', 'rad', 'زاویهٔ تابش', 'incidence angle', 'wave-laser-angle-2'),
    ],
  },
  // Electricity (19)
  {
    lab: 'electricity',
    id: 'first-light',
    family: 'elec-circuit-dc',
    formula: 'I = (V_s − V_f) / (R + R_s)',
    resultUnit: 'A',
    variables: [
      v('V_s', 'V', 'ولتاژ منبع', 'source voltage'),
      v('R', 'Ω', 'مقاومت', 'resistance'),
      v('V_f', 'V', 'ولتاژ روشنایی LED', 'LED forward voltage'),
    ],
  },
  {
    lab: 'electricity',
    id: 'series-parallel-lamps',
    family: 'elec-circuit-dc',
    formula: 'V = IR, R_series = ΣRᵢ, 1/R_parallel = Σ1/Rᵢ',
    resultUnit: 'Ω',
    variables: [v('R', 'Ω', 'مقاومت', 'resistance'), v('V', 'V', 'ولتاژ', 'voltage')],
  },
  {
    lab: 'electricity',
    id: 'voltage-divider',
    family: 'elec-circuit-dc',
    formula: 'V_out = V_in · R₂ / (R₁ + R₂) (با بار موازی)',
    resultUnit: 'V',
    variables: [
      v('V_in', 'V', 'ولتاژ ورودی', 'input voltage'),
      v('R₁', 'Ω', 'مقاومت بالا', 'upper resistor'),
      v('R₂', 'Ω', 'مقاومت پایین', 'lower resistor'),
    ],
  },
  {
    lab: 'electricity',
    id: 'rc-charge',
    family: 'elec-circuit-dc',
    formula: 'V_c(t) = V(1 − e^{−t/τ}), τ = RC',
    resultUnit: 's',
    variables: [v('R', 'Ω', 'مقاومت', 'resistance'), v('C', 'F', 'ظرفیت', 'capacitance')],
  },
  {
    lab: 'electricity',
    id: 'short-circuit-fuse',
    family: 'elec-circuit-dc',
    formula: 'I_sc = V / (R_wire + R_int)',
    resultUnit: 'A',
    variables: [
      v('V', 'V', 'ولتاژ منبع', 'source voltage'),
      v('R_int', 'Ω', 'مقاومت داخلی', 'internal resistance'),
    ],
  },
  {
    lab: 'electricity',
    id: 'internal-resistance',
    family: 'elec-circuit-dc',
    formula: 'V_term = ε − I·R_int',
    resultUnit: 'V',
    variables: [
      v('ε', 'V', 'نیروی محرکه', 'EMF'),
      v('R_int', 'Ω', 'مقاومت داخلی', 'internal resistance'),
    ],
  },
  {
    lab: 'electricity',
    id: 'ac-capacitor',
    family: 'elec-circuit-ac',
    formula: 'X_C = 1 / (2π f C)',
    resultUnit: 'Ω',
    variables: [v('f', 'Hz', 'بسامد', 'frequency'), v('C', 'F', 'ظرفیت', 'capacitance')],
  },
  {
    lab: 'electricity',
    id: 'rl-kick',
    family: 'elec-circuit-ac',
    formula: 'I(t) = (V/R)(1 − e^{−t/τ}), τ = L/R',
    resultUnit: 'A',
    variables: [v('L', 'H', 'اندوکتانس', 'inductance'), v('R', 'Ω', 'مقاومت', 'resistance')],
  },
  {
    lab: 'electricity',
    id: 'two-charges',
    family: 'elec-fields',
    formula: 'E = kq/r², V = kq/r, F = kq₁q₂/r²',
    resultUnit: 'V/m',
    variables: [v('q', 'C', 'بار', 'charge'), v('r', 'm', 'فاصله', 'distance')],
  },
  {
    lab: 'electricity',
    id: 'dipole-lines',
    family: 'elec-fields',
    formula: 'E_axis ≈ 2kp / r³',
    resultUnit: 'V/m',
    variables: [v('p', 'C·m', 'گشتاور دوقطبی', 'dipole moment'), v('r', 'm', 'فاصله', 'distance')],
  },
  {
    lab: 'electricity',
    id: 'plates-test-charge',
    family: 'elec-fields',
    formula: 'C = ε₀A/d, E = V/d, U = ½CV²',
    resultUnit: 'F',
    variables: [
      v('A', 'm²', 'مساحت صفحه', 'plate area'),
      v('d', 'm', 'فاصلهٔ صفحات', 'plate gap'),
      v('V', 'V', 'ولتاژ', 'voltage'),
    ],
  },
  {
    lab: 'electricity',
    id: 'equipotential-map',
    family: 'elec-fields',
    formula: 'V(r) = Σ kqᵢ / rᵢ',
    resultUnit: 'V',
    variables: [v('q', 'C', 'بار', 'charge'), v('r', 'm', 'فاصله', 'distance')],
  },
  {
    lab: 'electricity',
    id: 'cyclotron-circle',
    family: 'elec-lorentz',
    formula: 'r = mv/(qB), T = 2πm/(qB)',
    resultUnit: 'm',
    variables: [
      v('m', 'kg', 'جرم', 'mass'),
      v('v', 'm/s', 'سرعت', 'speed'),
      v('B', 'T', 'میدان مغناطیسی', 'magnetic field'),
    ],
  },
  {
    lab: 'electricity',
    id: 'velocity-selector',
    family: 'elec-lorentz',
    formula: 'v = E / B',
    resultUnit: 'm/s',
    variables: [
      v('E', 'V/m', 'میدان الکتریکی', 'electric field'),
      v('B', 'T', 'میدان مغناطیسی', 'magnetic field'),
    ],
  },
  {
    lab: 'electricity',
    id: 'helix-pitch',
    family: 'elec-lorentz',
    formula: 'pitch = v∥ · 2πm/(qB)',
    resultUnit: 'm',
    variables: [
      v('v∥', 'm/s', 'سرعت موازی', 'parallel speed'),
      v('B', 'T', 'میدان مغناطیسی', 'magnetic field'),
    ],
  },
  {
    lab: 'electricity',
    id: 'induction-lenz',
    family: 'elec-induction',
    formula: 'ε = −N · dΦ/dt',
    resultUnit: 'V',
    variables: [
      v('N', '1', 'تعداد دور', 'turn count'),
      v('Φ', 'Wb', 'شار مغناطیسی', 'magnetic flux'),
    ],
  },
  {
    lab: 'electricity',
    id: 'transformer-turns',
    family: 'elec-induction',
    formula: 'V₂/V₁ = N₂/N₁, P₁ = P₂ (ایده‌آل)',
    resultUnit: 'V',
    variables: [
      v('N₁', '1', 'دورهای اولیه', 'primary turns'),
      v('N₂', '1', 'دورهای ثانویه', 'secondary turns'),
    ],
  },
  {
    lab: 'electricity',
    id: 'motor-spinup',
    family: 'elec-induction',
    formula: 'V = kₑω + I·R, τ = k_t·I',
    resultUnit: 'rad/s',
    variables: [
      v('V', 'V', 'ولتاژ', 'voltage'),
      v('R', 'Ω', 'مقاومت آرمیچر', 'armature resistance'),
    ],
  },
  {
    lab: 'electricity',
    id: 'generator-braking',
    family: 'elec-induction',
    formula: 'V_term = kₑω − I·R, P_out = V·I',
    resultUnit: 'V',
    variables: [v('ω', 'rad/s', 'سرعت زاویه‌ای', 'angular speed'), v('I', 'A', 'جریان', 'current')],
  },
  // Thermodynamics (12)
  {
    lab: 'thermo',
    id: 'squeeze-boyle',
    family: 'thermo-gas',
    formula: 'pV = nRT',
    resultUnit: 'Pa',
    variables: [
      v('p', 'Pa', 'فشار', 'pressure'),
      v('V', 'm³', 'حجم', 'volume'),
      v('T', 'K', 'دما', 'temperature'),
    ],
  },
  {
    lab: 'thermo',
    id: 'heat-fixed-volume',
    family: 'thermo-gas',
    formula: 'Q_V = n C_V ΔT',
    resultUnit: 'J',
    variables: [
      v('n', 'mol', 'مقدار ماده', 'moles'),
      v('C_V', 'J/mol·K', 'ظرفیت گرمایی مولی', 'molar heat capacity'),
    ],
  },
  {
    lab: 'thermo',
    id: 'charles-expansion',
    family: 'thermo-gas',
    formula: 'V/T = ثابت (p ثابت)',
    resultUnit: 'm³',
    variables: [v('V', 'm³', 'حجم', 'volume'), v('T', 'K', 'دما', 'temperature')],
  },
  {
    lab: 'thermo',
    id: 'adiabatic-squeeze',
    family: 'thermo-gas',
    formula: 'pV^γ = ثابت, TV^{γ−1} = ثابت',
    resultUnit: 'Pa',
    variables: [
      v('γ', '1', 'نسبت گرمایی', 'heat-capacity ratio'),
      v('p', 'Pa', 'فشار', 'pressure'),
    ],
  },
  {
    lab: 'thermo',
    id: 'speed-distribution',
    family: 'thermo-gas',
    formula: 'v_rms = √(3RT/M), f_MB(v)',
    resultUnit: 'm/s',
    variables: [v('M', 'kg/mol', 'جرم مولی', 'molar mass'), v('T', 'K', 'دما', 'temperature')],
  },
  {
    lab: 'thermo',
    id: 'free-expansion',
    family: 'thermo-gas',
    formula: 'ΔS = nR ln(V₂/V₁), ΔT = 0',
    resultUnit: 'J/K',
    variables: [
      v('V₁', 'm³', 'حجم اولیه', 'initial volume'),
      v('V₂', 'm³', 'حجم نهایی', 'final volume'),
    ],
  },
  {
    lab: 'thermo',
    id: 'conduction-melt-race',
    family: 'thermo-conduction',
    formula: 'Q/t = kAΔT/L',
    resultUnit: 'W',
    variables: [
      v('k', 'W/m·K', 'رسانندگی گرمایی', 'thermal conductivity'),
      v('A', 'm²', 'سطح', 'area'),
      v('L', 'm', 'طول', 'length'),
    ],
  },
  {
    lab: 'thermo',
    id: 'radiation-wien',
    family: 'thermo-radiation',
    formula: 'λ_max = b/T, P = εσAT⁴',
    resultUnit: 'm',
    variables: [v('T', 'K', 'دما', 'temperature'), v('ε', '1', 'ضریب گسیل', 'emissivity')],
  },
  {
    lab: 'thermo',
    id: 'ice-to-steam',
    family: 'thermo-phase',
    formula: 'Q = mcΔT + mL',
    resultUnit: 'J',
    variables: [
      v('m', 'kg', 'جرم', 'mass'),
      v('c', 'J/kg·K', 'گرمای ویژه', 'specific heat'),
      v('L', 'J/kg', 'گرمای نهان', 'latent heat'),
    ],
  },
  {
    lab: 'thermo',
    id: 'carnot-bound',
    family: 'thermo-cycles',
    formula: 'η_Carnot = 1 − T_c/T_h',
    resultUnit: '1',
    variables: [
      v('T_h', 'K', 'دمای منبع گرم', 'hot reservoir'),
      v('T_c', 'K', 'دمای منبع سرد', 'cold reservoir'),
    ],
  },
  {
    lab: 'thermo',
    id: 'otto-cycle',
    family: 'thermo-cycles',
    formula: 'η_Otto = 1 − 1/r^{γ−1}',
    resultUnit: '1',
    variables: [
      v('r', '1', 'نسبت تراکم', 'compression ratio'),
      v('γ', '1', 'نسبت گرمایی', 'heat-capacity ratio'),
    ],
  },
  {
    lab: 'thermo',
    id: 'fridge-cop',
    family: 'thermo-cycles',
    formula: 'COP_fridge = T_c / (T_h − T_c)',
    resultUnit: '1',
    variables: [
      v('T_h', 'K', 'دمای گرم', 'hot temperature'),
      v('T_c', 'K', 'دمای سرد', 'cold temperature'),
    ],
  },
];

const familyById = new Map(MODEL_CARD_FAMILIES.map((family) => [family.id, family]));
const cardByKey = new Map(EXPERIMENT_MODEL_CARDS.map((card) => [`${card.lab}:${card.id}`, card]));

export function modelCardFamily(id: string): ModelCardFamily | null {
  return familyById.get(id) ?? null;
}

export function experimentModelCard(lab: ModelLab, id: string): ExperimentModelCard | null {
  return cardByKey.get(`${lab}:${id}`) ?? null;
}

export function modelCardsForLab(lab: ModelLab): readonly ExperimentModelCard[] {
  return EXPERIMENT_MODEL_CARDS.filter((card) => card.lab === lab);
}

/**
 * Small SI unit parser used by content tests to verify variable dimensions.
 * Returns powers of [m, s, kg, A, K, mol, cd], or null for an unknown unit.
 */
export function unitDimension(unit: string): readonly number[] | null {
  if (unit === '1' || unit === 'rad' || unit === '°') return [0, 0, 0, 0, 0, 0, 0];
  const base: Record<string, readonly number[]> = {
    m: [1, 0, 0, 0, 0, 0, 0],
    g: [0, 0, 1, 0, 0, 0, 0],
    kg: [0, 0, 1, 0, 0, 0, 0],
    s: [0, 1, 0, 0, 0, 0, 0],
    A: [0, 0, 0, 1, 0, 0, 0],
    K: [0, 0, 0, 0, 1, 0, 0],
    mol: [0, 0, 0, 0, 0, 1, 0],
    cd: [0, 0, 0, 0, 0, 0, 1],
    N: [1, -2, 1, 0, 0, 0, 0],
    J: [2, -2, 1, 0, 0, 0, 0],
    W: [2, -3, 1, 0, 0, 0, 0],
    Pa: [-1, -2, 1, 0, 0, 0, 0],
    Hz: [0, -1, 0, 0, 0, 0, 0],
    C: [0, 1, 0, 1, 0, 0, 0],
    V: [2, -3, 1, -1, 0, 0, 0],
    Ω: [2, -3, 1, -2, 0, 0, 0],
    F: [-2, 4, -1, 2, 0, 0, 0],
    H: [2, -2, 1, -2, 0, 0, 0],
    T: [0, -2, 1, -1, 0, 0, 0],
    Wb: [2, -2, 1, -1, 0, 0, 0],
    eV: [2, -2, 1, 0, 0, 0, 0],
  };
  if (base[unit]) return base[unit]!;
  if (unit === 'm²') return [2, 0, 0, 0, 0, 0, 0];
  if (unit === 'm³') return [3, 0, 0, 0, 0, 0, 0];
  if (unit === 'm/s') return [1, -1, 0, 0, 0, 0, 0];
  if (unit === 'm/s²') return [1, -2, 0, 0, 0, 0, 0];
  if (unit === 'kg/m') return [1, 0, 1, 0, 0, 0, 0];
  if (unit === 'kg/mol') return [0, 0, 1, 0, 0, -1, 0];
  if (unit === 'rad/s') return [0, -1, 0, 0, 0, 0, 0];
  if (unit === 'J/K') return [2, -2, 1, 0, -1, 0, 0];
  if (unit === 'J/(kg·K)' || unit === 'J/kg·K') return [2, -2, 0, 0, -1, 0, 0];
  if (unit === 'J/mol·K') return [2, -2, 1, 0, -1, -1, 0];
  if (unit === 'J/kg') return [2, -2, 0, 0, 0, 0, 0];
  if (unit === 'W/m·K') return [1, -3, 1, 0, -1, 0, 0];
  if (unit === 'V/m') return [1, -3, 1, -1, 0, 0, 0];
  if (unit === 'C·m') return [1, 1, 0, 1, 0, 0, 0];
  return null;
}
