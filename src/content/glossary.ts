export interface GlossaryEntry {
  readonly id: string;
  readonly termEn: string;
  readonly termFa: string;
  readonly descEn: string;
  readonly descFa: string;
  readonly formula?: string;
  readonly aliases?: readonly string[];
}

/** Hand-authored bilingual glossary used by Help and the command palette. */
export const GLOSSARY: readonly GlossaryEntry[] = [
  {
    id: 'force',
    termEn: 'Force',
    termFa: 'نیرو',
    descEn: 'A push or pull measured in newtons. It changes velocity according to F = m·a.',
    descFa: 'هل‌دادن یا کشیدن که با یکای نیوتن سنجیده می‌شود. سرعت را طبق F = m·a تغییر می‌دهد.',
    formula: 'F = m·a',
    aliases: ['niru', 'niroo'],
  },
  {
    id: 'velocity',
    termEn: 'Velocity',
    termFa: 'سرعت',
    descEn: 'How fast and in which direction something moves, in metres per second.',
    descFa: 'این‌که چیزی با چه تندی و در چه جهتی حرکت می‌کند، بر حسب متر بر ثانیه.',
    formula: 'v = Δx / Δt',
    aliases: ['sorat', 'speed'],
  },
  {
    id: 'acceleration',
    termEn: 'Acceleration',
    termFa: 'شتاب',
    descEn: 'How quickly velocity changes, in metres per second squared.',
    descFa: 'این‌که سرعت با چه آهنگی تغییر می‌کند، بر حسب متر بر ثانیه به توان دو.',
    formula: 'a = Δv / Δt',
    aliases: ['shetab'],
  },
  {
    id: 'friction',
    termEn: 'Friction',
    termFa: 'اصطکاک',
    descEn:
      'A contact force that opposes sliding; it depends on the normal force and the two surfaces.',
    descFa: 'نیروی تماسی که با لغزش مخالفت می‌کند؛ به نیروی عمودی و دو سطح بستگی دارد.',
    formula: 'f = μ·N',
    aliases: ['estekak', 'eshtekak', 'friction slider', 'eshtekāk'],
  },
  {
    id: 'kinetic-energy',
    termEn: 'Kinetic energy',
    termFa: 'انرژی جنبشی',
    descEn: 'Energy of motion: one half mass times speed squared, in joules.',
    descFa: 'انرژی حرکت: نصف جرم ضربدر مربع تندی، بر حسب ژول.',
    formula: 'KE = ½·m·v²',
    aliases: ['enerzhi jonbeshi', 'ke'],
  },
  {
    id: 'potential-energy',
    termEn: 'Potential energy',
    termFa: 'انرژی پتانسیل',
    descEn: 'Stored energy from position in a field; its zero point is stated with the probe.',
    descFa: 'انرژی ذخیره‌شده از موقعیت در میدان؛ نقطهٔ صفر آن کنار کاوشگر گفته می‌شود.',
    formula: 'PE = m·g·h',
    aliases: ['enerzhi potansiel', 'pe'],
  },
  {
    id: 'momentum',
    termEn: 'Momentum',
    termFa: 'تکانه',
    descEn: 'Mass times velocity; total momentum is conserved when no outside force acts.',
    descFa: 'جرم ضربدر سرعت؛ تکانهٔ کل بدون نیروی بیرونی پایسته می‌ماند.',
    formula: 'p = m·v',
    aliases: ['takane', 'momentom'],
  },
  {
    id: 'torque',
    termEn: 'Torque',
    termFa: 'گشتاور',
    descEn: 'Turning effect of a force: force times lever arm, in newton-metres.',
    descFa: 'اثر چرخشی نیرو: نیرو ضربدر بازوی اهرم، بر حسب نیوتن متر.',
    formula: 'τ = r × F',
    aliases: ['gashtavvar', 'lever'],
  },
  {
    id: 'fit',
    termEn: 'Fit (curve fit)',
    termFa: 'برازش (برازش منحنی)',
    descEn:
      'Finding the model parameters that best match measured points; R² near 1 means a close match.',
    descFa:
      'یافتن پارامترهای مدلی که بهترین تطابق را با نقاط اندازه‌گیری دارد؛ R² نزدیک ۱ یعنی تطابق نزدیک.',
    formula: 'minimize Σ(y − ŷ)²',
    aliases: ['barazesh', 'curve fit', 'regression'],
  },
  {
    id: 'residual',
    termEn: 'Residual',
    termFa: 'باقی‌مانده',
    descEn:
      'The difference between a measured value and the fitted model at the same time. Curvature in residuals hints at a wrong model.',
    descFa:
      'تفاوت مقدار اندازه‌گیری‌شده و مدل برازش‌شده در همان زمان. خمیدگی در باقی‌مانده‌ها نشانهٔ مدل نادرست است.',
    formula: 'r = y − ŷ',
    aliases: ['baghimande', 'error'],
  },
  {
    id: 'uncertainty',
    termEn: 'Uncertainty',
    termFa: 'عدم‌قطعیت',
    descEn:
      'A statement of how much a value may reasonably differ from the true value, written with ±.',
    descFa:
      'بیانی از این‌که یک مقدار چقدر می‌تواند با مقدار درست تفاوت داشته باشد، با علامت ± نوشته می‌شود.',
    aliases: ['adam-e ghatiyat', 'error bar'],
  },
  {
    id: 'inertia',
    termEn: 'Inertia',
    termFa: 'لختی (اینرسی)',
    descEn: 'The tendency of an object to keep its current motion unless a net force acts on it.',
    descFa: 'گرایش جسم به نگه‌داشتن حرکت کنونی‌اش مگر این‌که نیروی خالص بر آن اثر کند.',
    aliases: ['lexti', 'inertia'],
  },
  {
    id: 'probe',
    termEn: 'Probe',
    termFa: 'کاوشگر',
    descEn:
      'A live measurement attached to a body or system. Probes read state through one pure registry so graphs, instruments and exports always agree.',
    descFa:
      'اندازه‌گیری زندهٔ متصل به یک جسم یا سامانه. کاوشگرها از یک ثبت خالص می‌خوانند تا نمودار، ابزار و خروجی همیشه یکی باشند.',
    aliases: ['kavoshgar', 'sensor'],
  },
  {
    id: 'sampling',
    termEn: 'Sampling period',
    termFa: 'دورهٔ نمونه‌برداری',
    descEn:
      'Simulation time between recorded samples. It is clamped to whole solver steps and never pretends to be faster than the physics.',
    descFa:
      'زمان شبیه‌سازی میان دو نمونهٔ ثبت‌شده. به گام‌های کامل حل‌گر گرد می‌شود و هرگز وانمود نمی‌کند سریع‌تر از فیزیک است.',
    aliases: ['namune bardi', 'sample rate'],
  },
  {
    id: 'viscosity',
    termEn: 'Viscosity',
    termFa: 'گران‌روی',
    descEn: 'How strongly a fluid resists flowing; honey has high viscosity, water low.',
    descFa: 'میزان مقاومت شاره در برابر جاری‌شدن؛ عسل گران‌روی زیاد و آب کم دارد.',
    formula: 'τ = μ·(du/dy)',
    aliases: ['geranravi', 'viscosity'],
  },
  {
    id: 'buoyancy',
    termEn: 'Buoyancy',
    termFa: 'شناوری',
    descEn: 'An upward force from a fluid equal to the weight of the displaced fluid.',
    descFa: 'نیروی رو به بالا از سوی شاره که برابر وزن شارهٔ جابه‌جاشده است.',
    formula: 'F_b = ρ·g·V',
    aliases: ['shenavari', 'archimedes'],
  },
  {
    id: 'wavelength',
    termEn: 'Wavelength',
    termFa: 'طول موج',
    descEn: 'The distance from one wave crest to the next, in metres.',
    descFa: 'فاصلهٔ یک قلهٔ موج تا قلهٔ بعدی، بر حسب متر.',
    formula: 'λ = v / f',
    aliases: ['tool mowj', 'wavelength'],
  },
  {
    id: 'refraction',
    termEn: 'Refraction',
    termFa: 'شکست نور',
    descEn: 'The bending of a wave when its speed changes across a boundary between media.',
    descFa: 'خم‌شدن موج وقتی سرعتش در مرز دو محیط تغییر می‌کند.',
    formula: 'n₁·sin θ₁ = n₂·sin θ₂',
    aliases: ['shekast', 'snell'],
  },
  {
    id: 'resistance',
    termEn: 'Electrical resistance',
    termFa: 'مقاومت الکتریکی',
    descEn: 'How much a component opposes current: voltage divided by current, in ohms.',
    descFa: 'میزان مخالفت یک قطعه با جریان: ولتاژ تقسیم بر جریان، بر حسب اهم.',
    formula: 'R = V / I',
    aliases: ['moghghemat', 'ohm'],
  },
  {
    id: 'entropy',
    termEn: 'Entropy',
    termFa: 'آنتروپی',
    descEn: 'A measure of energy spread and disorder; it never decreases in an isolated system.',
    descFa: 'معیاری از پخش‌شدن انرژی و بی‌نظمی؛ در سامانهٔ منزوی هرگز کاهش نمی‌یابد.',
    formula: 'ΔS = Q / T',
    aliases: ['antropi', 'disorder'],
  },
  {
    id: 'time-dilation',
    termEn: 'Time dilation',
    termFa: 'اتساع زمان',
    descEn:
      'Moving clocks tick more slowly compared with a clock at rest; the model shows the factor γ.',
    descFa: 'ساعت متحرک در مقایسه با ساعت ساکن کندتر می‌زند؛ مدل ضریب γ را نشان می‌دهد.',
    formula: 'Δt′ = γ·Δt',
    aliases: ['etesae zaman', 'dilation'],
  },
  {
    id: 'superposition',
    termEn: 'Superposition',
    termFa: 'برهم‌نهی',
    descEn:
      'When waves overlap, their amplitudes add point by point to make crests or cancellation.',
    descFa:
      'وقتی موج‌ها روی هم می‌افتند، دامنه‌هایشان نقطه‌به‌نقطه جمع می‌شود و قله یا حذف می‌سازد.',
    formula: 'y = y₁ + y₂',
    aliases: ['barhamnahi', 'interference'],
  },
];

export function glossaryById(id: string): GlossaryEntry | null {
  return GLOSSARY.find((entry) => entry.id === id) ?? null;
}
