# Changelog

## 2.0.0 — 2026-12-27

### English

**Physia 2.0.0** is the v2 mega update: tidier, lighter, faster, deeper and livelier,
with a Rust/WASM simulation core, honest model cards, more content and a full
performance/a11y/ci evidence pack. Offline, account-free, no telemetry, Persian
(RTL) and English (LTR), **unsigned build** with checksum verification (see below).

- **Rust/WASM simulation core (owner directive):** zero-dependency
  `crates/physia-core` (55.20 KB raw / 19.96 KB gzip) compiled to WebAssembly with
  a typed TypeScript boundary: deterministic RNG/FNV hash/fixed-step support,
  analytic projectile+spring solvers, N-body gravity hot paths, WCSPH fluid
  density/pressure/force/XSPH loop, and scalar 2D wave-tank kernel. Property tests
  prove exact hash parity against the old TS core with TS fallback retained;
  measured benches recorded in PROGRESS.
- **Honest physics depth II:** one-click Model cards for 41 waves/electricity/thermo
  experiments plus per-experiment RQ cards (model/solver, assumptions & scales,
  limits/what it does not claim, formula reference with tappable variables that
  focus controls, validation + docs/deep/12 reference); Malus polarization
  calculator panel; advanced van der Waals comparison toggle; progressive advanced
  damping control; stage-25 validation vectors (Snell, lens, Malus, Kirchhoff, RC,
  Lorentz, ideal gas, Maxwell–Boltzmann, Carnot, Wien, gamma, box levels) measured
  in CI.
- **Content depth:** 95 hand-authored lab experiments, 27 bilingual missions in 3
  curriculum paths + 7 validated per-lab paths, 8 hand-authored sandbox starters
  (new orbit-system N-body and ripple-tank scenes), gallery built-in remix cards
  with search/sort, progress migration from legacy mechanics + v1/v2 shapes,
  deep/11 catalog coverage generated honestly (82/128 shipped across labs, 46 cut
  with bilingual reasons in `docs/qa/catalog-coverage.json`), authoring guardrails.
- **Design, graphics & shell:** design system 2.0, motion tokens and reduced-motion
  safe liveliness, spacious canvas-first shell (≤12 visible controls per lab,
  canvas ≥75% with panels open), premium PBR/HDRI/shadows/bloom/SSAO tiers,
  living gravity showcase and detailed lab visuals, photo/cinematic mode export.
- **Performance & weak systems:** adaptive quality with hysteresis + manual
  override, battery-saver 30 fps cap with toast/undo, full lab-tour heap growth
  0 MB/peak 12.89 MB, zero long tasks, startup FCP 240 ms / interactive 306 ms at
  4× CPU throttle, initial JS 196.96 KB gzip (≤200), CSS 23.05 KB (≤30), lazy
  renderer chunk 134.69 KB gzip, wasm 19.96 KB gzip; all budgets frozen and green.
- **fa/en, RTL & accessibility:** 100% dictionary parity, logical CSS only,
  keyboard-only zero-knowledge beginner flow in en and fa-RTL, keyboard palette/
  help/settings/panels/sandbox, contrast ≥4.5:1, color-blind palettes, forced
  colors, UI scale 80–150%, reduced motion/photosensitivity guards, gallery alt
  text; honest automated vs owner-manual a11y checklist (NVDA/VoiceOver, clean-VM,
  real weak laptop remain owner items).
- **Release:** `CHANGELOG.md`, bilingual `docs/release-notes/2.0.0.md`,
  `docs/release/2.0.0-runbook.md`, GitHub Actions release matrix (Windows
  NSIS+MSI, macOS x64 + arm64 DMG, Linux AppImage+deb, web tar), double-verified
  `SHA256SUMS`, in-app About “Check releases” link (manual download; auto-update
  remains disabled without owner signing/updater keys).

**Honest content status (2.0.0):** 95 lab experiments, 27 missions (floor 56),
8 sandbox starters (floor 12), 0 challenges (floor 8), 22 glossary terms, 82/128
deep/11 catalog entries shipped across labs (46 explicitly cut with reasons).
Privacy, offline and creator corner (Amin — Telegram @mozrd — Rubika @angosht0)
unchanged.

### فارسی

**فیزیا ۲٫۰٫۰** به‌روزرسانی بزرگ v2 است: مرتب‌تر، سبک‌تر، سریع‌تر، عمیق‌تر و زنده‌تر،
با هستهٔ شبیه‌سازی Rust/WASM، کارت‌های مدل صادقانه، محتوای بیشتر و بستهٔ کامل شواهد
عملکرد/دسترس‌پذیری/CI. آفلاین، بدون حساب و ردیابی، فارسی (راست‌به‌چپ) و انگلیسی،
**ساخت بدون امضای دیجیتال** با بررسی چک‌سام.

- **هستهٔ شبیه‌سازی Rust/WASM (دستور مالک):** بستهٔ `crates/physia-core` بدون
  وابستگی (۵۵٫۲۰ کیلوبایت خام / ۱۹٫۹۶ گزیپ) با مرز تایپ‌شدهٔ TypeScript: RNG/هش
  قطعی، حل‌گرهای تحلیلی، گرانش N-جسمی، حلقهٔ WCSPH و هستهٔ حوضچهٔ موج دوبعدی؛
  تست‌های خاصیت برابری هش دقیق با هستهٔ TypeScript قدیمی و جایگزین TS را ثابت
  می‌کنند و بنچمارک‌ها در PROGRESS ثبت شده‌اند.
- **عمق فیزیک صادقانه II:** کارت مدل یک‌کلیکی برای ۴۱ آزمایش موج/برق/ترمو + کارت
  RQ هر آزمایش (مدل، فرض‌ها، محدودیت‌ها، فرمول با متغیرهای لمسی، اعتبارسنجی و
  مرجع docs/deep/12)؛ پنل ماشین‌حساب قطبش مالوس؛ کلید پیشرفتهٔ مقایسهٔ ون‌دروالس؛
  کنترل پیشرفتهٔ میرایی؛ بردارهای اعتبارسنجی گام ۲۵ با خطای اندازه‌گیری‌شده در CI.
- **عمق محتوا:** ۹۵ آزمایش دست‌نویس، ۲۷ ماموریت دوزبانه در ۳ مسیر درسی + ۷ مسیر
  اعتبارسنجی‌شدهٔ آزمایشگاهی، ۸ صحنهٔ آمادهٔ سندباکس (مداری و حوضچهٔ موج تازه)،
  گالری با جست‌وجو/مرتب‌سازی و بازسازی، مهاجرت پیشرفت از شکل قدیمی مکانیک و v1/v2،
  پوشش تولیدشدهٔ کاتالوگ deep/11 (۸۲ از ۱۲۸ ساخته‌شده، ۴۶ با دلیل دوزبانه حذف
  شده در `docs/qa/catalog-coverage.json`)، راهنمای نگارش به‌روز.
- **طراحی، گرافیک و پوسته:** سیستم طراحی ۲٫۰، حرکت‌های معنادار و امن با کاهش حرکت،
  پوستهٔ جادار با بوم‌محور (≤۱۲ کنترل نمایان در هر آزمایشگاه، بوم ≥۷۵٪ با پنل‌های
  باز)، رده‌های PBR/HDRI/سایه/بلوم/SSAO، نمایشگاه گرانش زنده و جزئیات آزمایشگاه‌ها،
  حالت عکاسی/سینمایی و خروجی ۲×.
- **عملکرد و سیستم‌های ضعیف:** کیفیت تطبیقی با هیسترزیس و بازنویسی دستی، سقف
  ۳۰ fps صرفه‌جویی باتری با اعلان/واگرد، رشد حافظهٔ تور کامل آزمایشگاه‌ها ۰
  مگابایت/اوج ۱۲٫۸۹ مگابایت، کار طولانی صفر، راه‌اندازی FCP ۲۴۰ میلی‌ثانیه /
  تعاملی ۳۰۶ میلی‌ثانیه با ۴× کندسازی CPU، JS اولیه ۱۹۶٫۹۶ کیلوبایت گزیپ
  (≤۲۰۰)، CSS ۲۳٫۰۵ (≤۳۰)، بستهٔ رندر تنبل ۱۳۴٫۶۹ گزیپ، wasm ۱۹٫۹۶ گزیپ؛ همهٔ
  بودجه‌ها ثابت و سبز.
- **فارسی/انگلیسی، RTL و دسترس‌پذیری:** برابری ۱۰۰٪ کلیدها، فقط CSS منطقی،
  جریان مبتدی بدون دانش قبلی فقط با صفحه‌کلید در انگلیسی و فارسی راست‌به‌چپ،
  فرمان‌یاب/راهنما/تنظیمات/پنل‌ها/سندباکس با صفحه‌کلید، کنتراست ≥۴٫۵:۱، پالت
  کوررنگی، forced-colors، مقیاس رابط ۸۰–۱۵۰٪، نگهبان کاهش حرکت/حساسیت نوری،
  متن جایگزین گالری؛ چک‌لیست صادقانهٔ خودکار در برابر دستی مالک (NVDA/VoiceOver،
  نصب تمیز، لپ‌تاپ ضعیف واقعی باقی‌ماندهٔ مالک).
- **انتشار:** `CHANGELOG.md`، یادداشت دوزبانهٔ `docs/release-notes/2.0.0.md`،
  `docs/release/2.0.0-runbook.md`، ماتریس انتشار GitHub Actions (ویندوز
  NSIS+MSI، مک x64 + arm64 DMG، لینوکس AppImage+deb، وب)، `SHA256SUMS` با بررسی
  دوباره، پیوند «بررسی نسخه‌های جدید» در درباره (بارگیری دستی؛ به‌روزرسانی خودکار
  بدون کلید امضای مالک غیرفعال است).

**وضعیت صادقانهٔ محتوا (۲٫۰٫۰):** ۹۵ آزمایش آزمایشگاهی، ۲۷ ماموریت (کف ۵۶)، ۸
شروع‌کنندهٔ سندباکس (کف ۱۲)، ۰ چالش (کف ۸)، ۲۲ اصطلاح واژه‌نامه، ۸۲ از ۱۲۸ ورودی
کاتالوگ deep/11 در آزمایشگاه‌ها ساخته شده (۴۶ با دلیل صریح حذف شده). حریم خصوصی،
آفلاین و گوشهٔ سازنده (امین — تلگرام @mozrd — روبیکا @angosht0) بی‌تغییر است.

All notable changes to Physia are recorded here. Versions follow semantic
versioning; the app version is checked against `package.json`, `src/config/app.ts`,
Tauri config and Cargo manifests by `pnpm check:version`.

## 1.0.0 — 2026-12-26

### English

**Physia 1.0.0 is the first public release.** It is a 3D physics laboratory for
desktop (Windows, macOS, Linux) and the web, in Persian (RTL) and English (LTR).
It runs offline, needs no account, collects no telemetry, and ships as an
**unsigned build** (see the warning below).

- **Labs:** Mechanics, Gravity & Orbits, Fluids, Waves & Optics, Electricity &
  Magnetism, Thermodynamics, Relativity & Quantum visuals, and Sandbox builder.
- **Real solvers with honest labels:** Rapier rigid bodies for mechanics, N-body
  gravity (direct/Barnes–Hut), SPH/heightfield fluids, scalar wave tank + geometric
  optics + sound models, modified nodal analysis circuits + analytic fields +
  Boris Lorentz pusher, thermodynamics solvers, exact relativity formulas with
  visual models, and a logic-wired sandbox builder. Every experiment carries its
  Exact / Approximate / Visual model label and limits card.
- **Data & measurement:** 43 probe quantities, fixed-rate worker recorder with
  gaps/markers, floating graph panel with fits/derivatives/statistics, instruments,
  CSV import/export, PNG export, printable bilingual report, scene IR v3 with
  migration.
- **Learning:** 27 hand-authored bilingual missions across 7 labs with
  predict-then-run quizzes, 3 hints per step, replayable reference solutions,
  stars and 3 curriculum paths.
- **Accessibility & i18n:** full fa/en parity (2,850 keys), RTL mirroring,
  keyboard completion, focus and live regions, glossary (22 terms), reduced motion,
  photosensitivity guard, forced-colors fallback, UI scale 80–150%.
- **Performance & reliability:** typed quality tiers and perf budgets, adaptive
  quality, WebGL2 baseline with WebGPU probe, worker simulation, deterministic
  seeded runs, autosave rotation with corrupt-slot recovery, schema-validated
  scene import with bidi-safe text, seeded robustness/fuzz tests and defect log
  with zero open Critical/Major issues.

**Honest content status (1.0.0):** 85 hand-authored lab experiments/presets
(mechanics 10, gravity 10, fluids 10, waves 10, electricity 19, thermodynamics 12,
relativity/quantum 14), 27 missions, 5 sandbox starter scenes, 0 sandbox
challenges, 22 glossary terms, and 10/128 mechanics catalog entries. The
stage-18 target floors (8 missions per lab = 56, 12 sandbox starters, 8 challenges)
are **not met**; the generated manifest in `src/content/manifest.json` reports the
real counts and gaps. Remaining content waves are planned for 1.1.

**Known issues:** (1) three decorative lab accent colours are below 3:1 contrast
on one theme (always paired with text labels; token update deferred to avoid
invalidating baseline suite); (2) some pre-stage-13 compact lab controls are below
the 40 px comfortable touch target; (3) content counts above are below stage-18
floors; (4) Apple Silicon and signed builds are not produced in the 1.0 CI
pipeline; (5) auto-update is not enabled in 1.0 (updater keypair is an owner item,
manual download only); (6) manual NVDA/VoiceOver/Orca and clean-VM install matrix
cells are unrun in the automated environment and listed in `PROGRESS.md`.

**Unsigned build notice:** 1.0.0 installers are not code-signed or notarized.
Windows SmartScreen may warn; macOS Gatekeeper may block first launch. Verify the
downloaded file against `SHA256SUMS` before installing. See README for
step-by-step verification commands in English and Persian.

**Requirements:** WebGL 2 capable browser/GPU (Metal/DirectX/OpenGL driver),
desktop app uses the system webview (WebView2 on Windows); window minimum
960×600 (1280×720 recommended); exact OS minimum versions are untested below
Windows 10 / macOS 13 / Ubuntu 22.04 and are listed honestly in the release
runbook.

**Upgrade notes:** scene files migrate forward from IR v0/v1/v2 to v3; newer
scene files load what is understood with a warning; settings schema v1 is
preserved. No previous public release exists; keep user scenes backed up.

**Creator corner:** Amin — Telegram `@mozrd`, Rubika `@angosht0`.

### فارسی

**فیزیا ۱٫۰٫۰ نخستین انتشار عمومی است.** آزمایشگاه فیزیک سه‌بعدی برای رایانه
(ویندوز، مک، لینوکس) و وب، به فارسی (راست‌به‌چپ) و انگلیسی (چپ‌به‌راست). آفلاین
کار می‌کند، حساب کاربری نمی‌خواهد، ردیابی ندارد و به‌صورت **ساخت بدون امضای
دیجیتال** منتشر می‌شود (هشدار پایین را بخوانید).

- **آزمایشگاه‌ها:** مکانیک، گرانش و مدار، سیالات، موج و نور، برق و مغناطیس،
  ترمودینامیک، نسبیت و کوانتوم تصویری، و سازندهٔ سندباکس.
- **حل‌گرهای واقعی با برچسب صادقانه:** اجسام صلب Rapier برای مکانیک، گرانش
  چندجسمی (مستقیم/بارنز–هات)، شارهٔ SPH/ارتفاع‌سطح، تانک موج اسکالر + نور هندسی
  - مدل صدا، مدار MNA + میدان تحلیلی + پوش Lorentz، حل‌گرهای ترمودینامیک،
    فرمول‌های دقیق نسبیت با مدل تصویری و سندباکس با سیم‌کشی منطق. هر آزمایش
    برچسب «دقیق / تقریبی / مدل تصویری» و کارت محدودیت دارد.
- **داده و اندازه‌گیری:** ۴۳ کمیت کاوشگر، ثبت‌کنندهٔ Worker با شکاف/نشانه، پنل
  نمودار شناور با برازش/مشتق/آمار، ابزارهای اندازه‌گیری، ورود/خروج CSV، خروجی
  PNG، گزارش چاپی دوزبانه، و صحنهٔ IR نسخهٔ ۳ با مهاجرت.
- **یادگیری:** ۲۷ ماموریت دست‌نویس دوزبانه در ۷ آزمایشگاه با پرسش پیش‌بینی،
  ۳ راهنمایی برای هر گام، حل مرجع قابل‌اعمال، ستاره‌ها و ۳ مسیر درسی.
- **دسترس‌پذیری و بین‌المللی‌سازی:** هم‌ترازی کامل فارسی/انگلیسی (۲٬۸۵۰ کلید)،
  آینه‌سازی RTL، تکمیل با صفحه‌کلید، فوکوس و نواحی زنده، واژه‌نامهٔ ۲۲ اصطلاحی،
  کاهش حرکت، نگهبان حساسیت نوری، forced-colors و مقیاس رابط ۸۰ تا ۱۵۰٪.
- **عملکرد و پایداری:** رده‌های کیفیت و بودجه‌های تایپ‌شده، کیفیت تطبیقی،
  پایهٔ WebGL2 با کاوشگر WebGPU، شبیه‌سازی در Worker، اجرای قطعی با بذر، چرخش
  پشتیبان خودکار با بازیابی از شکاف خراب، ورود صحنهٔ اعتبارسنجی‌شده با متن
  دوجهته‌سازگار، تست‌های فاز/پایداری با بذر و گزارش اشکال با صفر مورد باز
  بحرانی/مهم.

**وضعیت صادقانهٔ محتوا (۱٫۰٫۰):** ۸۵ آزمایش/پیش‌تنظیم دست‌نویس (مکانیک ۱۰،
گرانش ۱۰، سیالات ۱۰، موج ۱۰، برق ۱۹، ترمودینامیک ۱۲، نسبیت/کوانتوم ۱۴)، ۲۷
ماموریت، ۵ صحنهٔ شروع سندباکس، ۰ چالش سندباکس، ۲۲ اصطلاح واژه‌نامه و ۱۰ از ۱۲۸
ورودی کاتالوگ مکانیک. کف‌های گام ۱۸ (۸ ماموریت در هر آزمایشگاه = ۵۶، ۱۲
شروع‌کننده و ۸ چالش سندباکس) **برآورده نشده‌اند**؛ فهرست تولیدشده در
`src/content/manifest.json` شمارش واقعی و شکاف‌ها را گزارش می‌دهد. امواج بعدی
محتوا برای نسخهٔ ۱٫۱ برنامه‌ریزی شده است.

**مشکلات شناخته‌شده:** (۱) سه رنگ لهجهٔ تزئینی در یک پوسته کنتراست کمتر از ۳:۱
دارند (همیشه با برچسب متنی همراه‌اند؛ تغییر توکن برای حفظ تصاویر مبنا به تعویق
افتاده)؛ (۲) برخی کنترل‌های فشردهٔ آزمایشگاه‌های قدیمی کمتر از هدف لمسی ۴۰
پیکسل‌اند؛ (۳) شمارش محتوا پایین‌تر از کف گام ۱۸ است؛ (۴) ساخت Apple Silicon و
بسته‌های امضاشده در خط تولید ۱٫۰ ساخته نمی‌شوند؛ (۵) به‌روزرسانی خودکار در ۱٫۰ فعال نیست
(کلید امضای به‌روزرسانی مورد نیاز مالک است؛ فقط بارگیری دستی)؛ (۶) ماتریس دستی
NVDA/VoiceOver/Orca و نصب روی ماشین مجازی تمیز در محیط خودکار اجرا نشده و در
`PROGRESS.md` فهرست شده است.

**هشدار ساخت بدون امضای دیجیتال:** نصب‌کننده‌های ۱٫۰٫۰ امضای کد یا notarization
ندارند. ویندوز ممکن است هشدار SmartScreen نشان دهد و مک ممکن است اجرای اول را
توسط Gatekeeper مسدود کند. پیش از نصب، فایل بارگیری‌شده را با `SHA256SUMS`
بررسی کنید. دستورهای بررسی گام‌به‌گام در README فارسی و انگلیسی آمده است.

**پیش‌نیازها:** مرورگر/پردازندهٔ گرافیکی با WebGL 2؛ نسخهٔ دسکتاپ از webview
سیستم استفاده می‌کند (WebView2 در ویندوز)؛ حداقل پنجره ۹۶۰×۶۰۰ (پیشنهادی
۱۲۸۰×۷۲۰)؛ کمینهٔ دقیق سیستم‌عامل پایین‌تر از ویندوز ۱۰ / مک ۱۳ / اوبونتو ۲۲٫۰۴
آزموده نشده و صادقانه در runbook انتشار آمده است.

**یادداشت ارتقا:** پرونده‌های صحنه از IR نسخه‌های ۰/۱/۲ به ۳ مهاجرت می‌کنند؛
پرونده‌های نسخهٔ جدیدتر بخش فهمیده‌شده را با هشدار بار می‌کنند؛ طرح تنظیمات نسخهٔ
۱ حفظ می‌شود. انتشار عمومی پیشینی وجود ندارد؛ از صحنه‌های کاربری نسخهٔ پشتیبان
بگیرید.

**گوشهٔ سازنده:** امین — تلگرام `@mozrd`، روبیکا `@angosht0`.
