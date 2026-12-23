import type { TranslationDictionary } from './en';

/**
 * Persian strings — hand-authored for Physia (not machine-translated).
 * Typed as Record<keyof typeof en, string>: a missing Persian key is a
 * TypeScript compile error.
 */
export const fa: TranslationDictionary = {
  'app.name': 'فیزیا',
  'app.tagline': 'آزمایشگاهی از فیزیک که می‌توانید لمسش کنید',
  'app.stageNote':
    'این نسخه، پوستهٔ فیزیا است. آزمایشگاه‌های تعاملی در گام‌های بعدی ساخته می‌شوند.',

  'nav.label': 'ناوبری اصلی',
  'nav.home': 'خانه',
  'nav.play': 'بازی',
  'nav.learn': 'یادگیری',
  'nav.build': 'ساختن',
  'nav.settings': 'تنظیمات',
  'nav.about': 'درباره',
  'nav.homeTooltip': 'به صفحهٔ اصلی برگرد.',
  'nav.playTooltip': 'آزمایش‌های راهنمای فیزیک را باز کن.',
  'nav.learnTooltip': 'مأموریت‌های کوتاه را دنبال کن و بفهم.',
  'nav.buildTooltip': 'صحنهٔ فیزیک خودت را بساز.',
  'nav.settingsTooltip': 'زبان، پوسته، کیفیت گرافیک و نمایش را انتخاب کن.',
  'nav.aboutTooltip': 'دربارهٔ فیزیا، نسخه، مجوز و سازنده.',
  'nav.languageTooltip': 'بین فارسی و انگلیسی جابه‌جا شو.',
  'nav.paletteTooltip': 'یک کار را جست‌وجو کن (Ctrl+K).',

  'common.close': 'بستن',
  'common.backToHome': 'بازگشت به خانه',
  'common.loading': 'در حال بارگذاری…',

  'home.eyebrow': 'آزمایشگاه فیزیک لمسی',
  'home.title': 'امروز چه چیزی را کشف می‌کنی؟',
  'home.subtitle': 'یک آزمایش را شروع کن، مأموریت‌ها را دنبال کن، یا صحنهٔ خودت را بساز.',
  'home.choice.play.title': 'بازی',
  'home.choice.play.desc': 'یک آزمایش راهنمای فیزیک را باز کن و کاوش را شروع کن.',
  'home.choice.play.tooltip': 'حالت بازی را باز می‌کند.',
  'home.choice.learn.title': 'یادگیری',
  'home.choice.learn.desc': 'تمرین‌های کوتاه را دنبال کن که هر بار یک ایده را توضیح می‌دهند.',
  'home.choice.learn.tooltip': 'حالت یادگیری را باز می‌کند.',
  'home.choice.build.title': 'ساختن',
  'home.choice.build.desc': 'صحنهٔ خودت را با جسم‌ها، نیروها و اتصال‌ها بساز.',
  'home.choice.build.tooltip': 'حالت ساختن را باز می‌کند.',
  'home.footerOffline': 'آفلاین کار می‌کند · بدون حساب کاربری · بدون ردیابی',
  'home.creatorLabel': 'ساختهٔ',

  'creator.name': 'امین',
  'creator.telegram': 'تلگرام',
  'creator.rubika': 'روبیکا',

  'route.play.title': 'بازی',
  'route.play.note':
    'آزمایش‌های راهنما در گام بعدی اینجا باز می‌شوند. تا آن زمان، این صفحه نشان می‌دهد دستگاه تو چه قابلیت‌هایی دارد.',
  'route.learn.title': 'یادگیری',
  'route.learn.note':
    'مأموریت‌ها و مسیرهای یادگیری در گام بعدی اینجا ساخته می‌شوند. تا آن زمان، قابلیت‌های دستگاهت را ببین.',
  'route.build.title': 'ساختن',
  'route.build.note':
    'کارگاه ساخت صحنه در گام بعدی اینجا ساخته می‌شود. تا آن زمان، قابلیت‌های دستگاهت را ببین.',
  'route.capabilitiesTitle': 'این دستگاه',
  'route.webgl2': 'گرافیک WebGL 2',
  'route.webgpu': 'WebGPU (اختیاری)',
  'route.maxTexture': 'بزرگ‌ترین بافت',
  'route.cores': 'رشته‌های پردازنده',
  'route.memory': 'حافظهٔ دستگاه',
  'route.memoryUnknown': 'گزارش نشده',
  'route.memoryValue': '{value} گیگابایت',
  'route.pixelValue': '{value} پیکسل',
  'route.suggestedQuality': 'کیفیت پیشنهادی',
  'route.yes': 'فعال',
  'route.no': 'غیرفعال',

  'quality.auto': 'خودکار',
  'quality.potato': 'سیب‌زمینی',
  'quality.low': 'پایه',
  'quality.medium': 'متوسط',
  'quality.high': 'بالا',
  'quality.ultra': 'بیشینه',

  'settings.title': 'تنظیمات',
  'settings.language': 'زبان',
  'settings.languageDesc': 'فارسی (راست‌به‌چپ) یا انگلیسی (چپ‌به‌راست) را انتخاب کن.',
  'settings.theme': 'پوسته',
  'settings.themeDesc': 'پوستهٔ روشن، تیره یا هماهنگ با تنظیم سیستم را انتخاب کن.',
  'theme.system': 'سیستم',
  'theme.light': 'روشن',
  'theme.dark': 'تیره',
  'settings.quality': 'کیفیت گرافیک',
  'settings.qualityTooltip':
    'خودکار بر اساس توان این دستگاه انتخاب می‌کند؛ انتخاب دستی همیشه اولویت دارد.',
  'settings.reducedMotion': 'کاهش حرکت',
  'settings.reducedMotionDesc': 'حرکت پس‌زمینه و فنرها را خاموش می‌کند تا صفحه آرام‌تر باشد.',
  'settings.uiScale': 'اندازهٔ رابط',
  'settings.uiScaleDesc': 'متن و کنترل‌ها را از ۸۰٪ تا ۱۵۰٪ بزرگ‌نمایی می‌کند.',
  'settings.persianDigits': 'ارقام فارسی',
  'settings.persianDigitsDesc': 'عددها را در رابط با ارقام فارسی نشان بده.',
  'settings.colorBlind': 'رنگ‌بندی کوررنگی',
  'settings.colorBlindDesc': 'برای نیرو، سرعت و میدان‌ها از رنگ‌های اوکابه–ایتو استفاده می‌کند.',
  'settings.perfMeter': 'نمایشگر کارایی',
  'settings.perfMeterDesc': 'نرخ فریم و آمار رندر را روی آزمایشگاه نشان می‌دهد.',
  'settings.firstRunTitle': 'زبانت را انتخاب کن',
  'settings.firstRunDesc': 'هر وقت خواستی می‌توانی از تنظیمات عوضش کنی.',

  'language.fa': 'فارسی',
  'language.en': 'English',
  'language.switchToFa': 'فارسی',
  'language.switchToEn': 'English',

  'about.title': 'دربارهٔ فیزیا',
  'about.version': 'نسخهٔ {version}',
  'about.license': 'مجوز: MIT',
  'about.licenseNote': 'قلم‌های همراه برنامه با پروانهٔ SIL OFL 1.1 هستند.',
  'about.privacyTitle': 'حریم خصوصی از پایه',
  'about.privacyBody':
    'فیزیا آفلاین اجرا می‌شود. نه حساب کاربری دارد، نه ردیابی، نه هوش مصنوعی متصل.',
  'about.creatorTitle': 'سازنده',
  'about.openExternalTooltip': 'در مرورگر باز می‌شود.',
  'about.copyTooltip': 'جزئیات برنامه و رندر را برای گزارش مشکل کپی می‌کند.',

  'capability.blockedTitle': 'گرافیک این دستگاه آماده نیست',
  'capability.blockedBody':
    'فیزیا به WebGL 2 نیاز دارد، اما این مرورگر یا درایور گرافیک آن را در اختیار نگذاشت. آزمایش‌های سه‌بعدی تعاملی هنوز اینجا اجرا نمی‌شوند.',
  'capability.blockedTry':
    'مرورگر یا درایور گرافیک را به‌روز کن و فیزیا را دوباره باز کن. در ویندوز، نصب آخرین نسخهٔ WebView2 هم کمک می‌کند.',
  'capability.blockedReload': 'دوباره تلاش کن',

  'loading.title': 'در حال آماده‌سازی فیزیا…',

  'error.title': 'مشکلی پیش آمد',
  'error.body':
    'فیزیا به یک مشکل غیرمنتظره برخورد. تنظیماتت سالم است. جزئیات را برای گزارش کپی کن یا برنامه را دوباره بارگذاری کن.',
  'error.reload': 'بارگذاری دوبارهٔ فیزیا',
  'error.copy': 'کپی جزئیات خطا',
  'error.copied': 'جزئیات کپی شد',
  'error.copyFailed': 'کپی خودکار نشد — متن پایین را انتخاب کن.',
  'error.details': 'جزئیات تشخیص',

  'toast.corruptSettings': 'تنظیمات ذخیره‌شده خوانده نشد، پس تنظیمات پیش‌فرض برگشت.',
  'toast.oversizedSettings': 'تنظیمات ذخیره‌شده بیش از حد بزرگ بود، پس تنظیمات پیش‌فرض برگشت.',
  'toast.writeFailed': 'تنظیمات روی این دستگاه ذخیره نشد.',
  'toast.externalBlocked': 'این پیوند در فهرست مجاز فیزیا نیست، پس باز نشد.',

  'palette.title': 'جعبهٔ فرمان',
  'palette.placeholder': 'یک کار را بنویس…',
  'palette.empty': 'چیزی با «{query}» پیدا نشد',
  'palette.hint': '↑↓ جابه‌جایی · Enter اجرا · Esc بستن',
  'palette.action.home': 'رفتن به خانه',
  'palette.action.play': 'باز کردن بازی',
  'palette.action.learn': 'باز کردن یادگیری',
  'palette.action.build': 'باز کردن ساختن',
  'palette.action.settings': 'باز کردن تنظیمات',
  'palette.action.about': 'باز کردن درباره',
  'palette.action.toggleTheme': 'تغییر پوستهٔ روشن / تیره',
  'palette.action.switchLanguage': 'تغییر زبان',

  'dock.statusReady': 'WebGL 2 آماده است',
  'dock.suggested': 'کیفیت پیشنهادی: {tier}',
  'dock.stage': 'پوستهٔ نسخهٔ {version}',

  'render.loading': 'در حال آماده‌سازی آزمایشگاه سه‌بعدی…',
  'render.canvasLabel':
    'صحنهٔ سه‌بعدی تعاملی: جسم‌های براق بالای کف شبکه‌ای می‌چرخند. کلیدهای جهت مدار را می‌چرخانند، + و − بزرگ‌نمایی می‌کنند، ۱ ۲ ۳ نما را عوض می‌کنند و F نمایشگر کارایی را باز می‌کند.',
  'render.dragHint': 'بکش تا بچرخی',
  'render.restoringGraphics': 'بازگردانی گرافیک…',
  'render.qualityAdjusted': 'کیفیت برای روان‌ماندن کار تنظیم شد',
  'render.undo': 'بازگرداندن',
  'render.perfToggle': 'نمایشگر کارایی (F)',
  'render.fps': '{fps} فریم بر ثانیه',
  'render.tier': 'رده: {tier}',
  'render.p95': 'p95 {ms} میلی‌ثانیه',
  'render.calls': 'فراخوانی {calls}',
  'render.tris': 'مثلث {tris}',
  'render.shaderFallback': 'یک جلوهٔ سفارشی اجرا نشد، پس نسخهٔ ساده‌تر نمایش داده می‌شود.',
  'render.heroBadge': 'نمایش تصویری از پیش‌نوشته — شبیه‌سازی فیزیکی نیست',
  'render.benchBadge': 'آزمون نمونه‌سازی: {count} جسم',
  'render.unavailableTitle': 'نمای سه‌بعدی اجرا نشد',
  'render.unavailableBody':
    'صفحه را دوباره بارگذاری کن یا در تنظیمات ردهٔ کیفیت پایین‌تری انتخاب کن.',
  'render.retry': 'بارگذاری دوباره',

  'a11y.canvasDescription':
    'پس‌زمینهٔ شفق فیزیا — یک گرادیان آرام و متحرک. بوم تعاملی آزمایشگاه در گام بعدی اضافه می‌شود.',
  'a11y.skipToContent': 'رفتن به محتوا',
  'a11y.creatorLinks': 'پیوندهای سازنده',
};
