# Changelog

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
