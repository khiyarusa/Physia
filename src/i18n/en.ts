/**
 * English strings — source of truth for translation keys.
 * Persian strings in fa.ts are type-checked against this object and checked
 * for completeness by scripts/check-i18n.mjs in CI.
 */
export const en = {
  'app.name': 'Physia',
  'app.tagline': 'A physics lab you can touch',
  'app.stageNote': 'This is the Physia shell. The interactive labs arrive in the next build steps.',

  'nav.label': 'Main navigation',
  'nav.home': 'Home',
  'nav.play': 'Play',
  'nav.learn': 'Learn',
  'nav.build': 'Build',
  'nav.settings': 'Settings',
  'nav.about': 'About',
  'nav.homeTooltip': 'Go back to the home screen.',
  'nav.playTooltip': 'Open guided physics experiments.',
  'nav.learnTooltip': 'Follow short missions that build understanding.',
  'nav.buildTooltip': 'Build your own physics scene.',
  'nav.settingsTooltip': 'Choose language, theme, graphics quality, and display preferences.',
  'nav.aboutTooltip': 'About Physia, version, license, and creator.',
  'nav.languageTooltip': 'Switch between Persian and English.',
  'nav.paletteTooltip': 'Search for an action (Ctrl+K).',

  'common.close': 'Close',
  'common.backToHome': 'Back to home',
  'common.loading': 'Loading…',

  'home.eyebrow': 'A physics lab you can touch',
  'home.title': 'What will you explore today?',
  'home.subtitle': 'Start an experiment, follow a mission, or build your own scene.',
  'home.choice.play.title': 'Play',
  'home.choice.play.desc': 'Open a guided physics experiment and start exploring.',
  'home.choice.play.tooltip': 'Opens Play mode.',
  'home.choice.learn.title': 'Learn',
  'home.choice.learn.desc': 'Follow short tasks that explain one idea at a time.',
  'home.choice.learn.tooltip': 'Opens Learn mode.',
  'home.choice.build.title': 'Build',
  'home.choice.build.desc': 'Create your own scene with bodies, forces, and connections.',
  'home.choice.build.tooltip': 'Opens Build mode.',
  'home.footerOffline': 'Works offline · No account · No telemetry',
  'home.creatorLabel': 'Created by',

  'creator.name': 'Amin',
  'creator.telegram': 'Telegram',
  'creator.rubika': 'Rubika',

  'route.play.title': 'Play',
  'route.play.note':
    'Guided experiments will open here in the next build step. Until then, this page shows what your device can run.',
  'route.learn.title': 'Learn',
  'route.learn.note':
    'Missions and learning paths will open here in the next build step. Until then, check what your device can run.',
  'route.build.title': 'Build',
  'route.build.note':
    'The scene workshop will open here in the next build step. Until then, check what your device can run.',
  'route.capabilitiesTitle': 'This device',
  'route.webgl2': 'WebGL 2 graphics',
  'route.webgpu': 'WebGPU (optional)',
  'route.maxTexture': 'Largest texture',
  'route.cores': 'CPU threads',
  'route.memory': 'Device memory',
  'route.memoryUnknown': 'Not reported',
  'route.memoryValue': '{value} GB',
  'route.pixelValue': '{value} pixels',
  'route.suggestedQuality': 'Suggested quality',
  'route.yes': 'Available',
  'route.no': 'Unavailable',

  'quality.auto': 'Auto',
  'quality.potato': 'Potato',
  'quality.low': 'Low',
  'quality.medium': 'Medium',
  'quality.high': 'High',
  'quality.ultra': 'Ultra',

  'settings.title': 'Settings',
  'settings.language': 'Language',
  'settings.languageDesc': 'Choose Persian (right to left) or English (left to right).',
  'settings.theme': 'Theme',
  'settings.themeDesc': 'Use a light theme, a dark theme, or follow your system setting.',
  'theme.system': 'System',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'settings.quality': 'Graphics quality',
  'settings.qualityTooltip': 'Auto picks a tier from this device. A manual choice always wins.',
  'settings.reducedMotion': 'Reduce motion',
  'settings.reducedMotionDesc': 'Turns off background drift and springs for calmer screens.',
  'settings.uiScale': 'Interface size',
  'settings.uiScaleDesc': 'Scales text and controls from 80% to 150%.',
  'settings.persianDigits': 'Persian digits',
  'settings.persianDigitsDesc': 'Show Persian numerals in the interface.',
  'settings.colorBlind': 'Color-blind palette',
  'settings.colorBlindDesc': 'Uses Okabe–Ito colors for force, velocity, and fields.',
  'settings.firstRunTitle': 'Choose your language',
  'settings.firstRunDesc': 'You can change this any time in Settings.',

  'language.fa': 'فارسی',
  'language.en': 'English',
  'language.switchToFa': 'فارسی',
  'language.switchToEn': 'English',

  'about.title': 'About Physia',
  'about.version': 'Version {version}',
  'about.license': 'License: MIT',
  'about.licenseNote': 'Bundled fonts are under the SIL Open Font License 1.1.',
  'about.privacyTitle': 'Private by design',
  'about.privacyBody':
    'Physia runs offline. There is no account, no telemetry, and no connected AI.',
  'about.creatorTitle': 'Creator',
  'about.openExternalTooltip': 'Opens in your browser.',

  'capability.blockedTitle': "Graphics aren't ready on this device",
  'capability.blockedBody':
    'Physia needs WebGL 2, which this browser or graphics driver did not provide. The interactive 3D labs cannot run here yet.',
  'capability.blockedTry':
    'Update your browser or graphics driver, then reopen Physia. On Windows, installing the latest WebView2 runtime also helps.',
  'capability.blockedReload': 'Try again',

  'loading.title': 'Preparing Physia…',

  'error.title': 'Something went wrong',
  'error.body':
    'Physia hit an unexpected problem. Your settings are safe. Copy the details for a report, or reload the app.',
  'error.reload': 'Reload Physia',
  'error.copy': 'Copy diagnostics',
  'error.copied': 'Diagnostics copied',
  'error.copyFailed': "Couldn't copy automatically — select the text below.",
  'error.details': 'Diagnostics details',

  'toast.corruptSettings': "Saved settings couldn't be read, so defaults were restored.",
  'toast.oversizedSettings': 'Saved settings were too large, so defaults were restored.',
  'toast.writeFailed': "Settings couldn't be saved on this device.",
  'toast.externalBlocked': "That link isn't on Physia's allowlist, so it didn't open.",

  'palette.title': 'Command palette',
  'palette.placeholder': 'Type an action…',
  'palette.empty': 'Nothing matches «{query}»',
  'palette.hint': '↑↓ move · Enter run · Esc close',
  'palette.action.home': 'Go to home',
  'palette.action.play': 'Open Play',
  'palette.action.learn': 'Open Learn',
  'palette.action.build': 'Open Build',
  'palette.action.settings': 'Open Settings',
  'palette.action.about': 'Open About',
  'palette.action.toggleTheme': 'Toggle light / dark theme',
  'palette.action.switchLanguage': 'Switch language',

  'dock.statusReady': 'WebGL 2 ready',
  'dock.suggested': 'Suggested quality: {tier}',
  'dock.stage': 'Shell build {version}',

  'a11y.canvasDescription':
    'Physia aurora background — a calm animated gradient. The interactive lab canvas arrives in the next build step.',
  'a11y.skipToContent': 'Skip to content',
  'a11y.creatorLinks': 'Creator links',
} as const;

export type TranslationKey = keyof typeof en;
export type TranslationDictionary = Record<TranslationKey, string>;
