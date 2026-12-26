import { GLOSSARY } from '../content/glossary';
import { QUANTITIES } from '../data/quantities';
import { translate, type TranslationKey } from '../i18n';
import { shortcutForId } from './shortcuts';
import type { AppRoute } from '../config/app';
import type { AppMode } from '../config/ui';
import type { LocaleLanguage } from '../i18n/format';

export type CommandGroup = 'lab' | 'tool' | 'setting' | 'mission' | 'help' | 'scene' | 'quantity';

export interface PaletteCommand {
  readonly id: string;
  readonly group: CommandGroup;
  readonly title: string;
  readonly aliases: readonly string[];
  readonly shortcut?: string;
  readonly helpId?: string;
  readonly keywords?: string;
  readonly run: () => void;
}

export interface CommandHost {
  readonly navigate: (route: AppRoute) => void;
  readonly navigateLab: (lab: string) => void;
  readonly navigateMission: (lab: string, missionId: string) => void;
  readonly navigatePreset: (lab: string, presetId: string) => void;
  readonly openSettings: () => void;
  readonly openAbout: () => void;
  readonly openHelp: (termId?: string, query?: string) => void;
  readonly toggleTheme: () => void;
  readonly switchLanguage: () => void;
  readonly toggleMode: () => void;
  readonly toggleReducedMotion: () => void;
  readonly toggleAttract: () => void;
  readonly toggleDensity: () => void;
  readonly openData: () => void;
  readonly addProbe: (quantityId: string) => void;
  readonly restartTour: () => void;
  readonly mode: AppMode;
  readonly theme: string;
  readonly reducedMotion: boolean;
  readonly attractEnabled: boolean;
  readonly density: string;
  readonly language: LocaleLanguage;
}

const LABS: readonly {
  readonly id: string;
  readonly titleKey: TranslationKey;
  readonly aliases: readonly string[];
}[] = [
  { id: 'mechanics', titleKey: 'lab.mechanics', aliases: ['mechanics', 'مکانیک', 'mekanik'] },
  { id: 'gravity', titleKey: 'lab.gravity', aliases: ['gravity', 'orbits', 'گرانش', 'geranesh'] },
  { id: 'fluids', titleKey: 'lab.fluids', aliases: ['fluids', 'سیالات', 'sayalat'] },
  { id: 'waves', titleKey: 'lab.waves', aliases: ['waves', 'optics', 'موج', 'نور', 'mowj'] },
  {
    id: 'electricity',
    titleKey: 'lab.electricity',
    aliases: ['electricity', 'circuits', 'برق', 'مدار', 'bargh'],
  },
  { id: 'thermo', titleKey: 'lab.thermo', aliases: ['thermo', 'heat', 'ترمودینامیک', 'گرما'] },
  {
    id: 'rq',
    titleKey: 'lab.rq',
    aliases: ['relativity', 'quantum', 'نسبیت', 'کوانتوم'],
  },
  { id: 'sandbox', titleKey: 'lab.sandbox', aliases: ['sandbox', 'build', 'کارگاه', 'سندباکس'] },
];

export function buildCommands(
  language: LocaleLanguage,
  host: CommandHost,
): readonly PaletteCommand[] {
  const en = (key: TranslationKey) => translate('en', key);
  const fa = (key: TranslationKey) => translate('fa', key);
  const title = (key: TranslationKey) => translate(language, key);
  const bilingual = (key: TranslationKey): readonly string[] => [en(key), fa(key)];
  const commands: PaletteCommand[] = [];
  const shortcut = (id: string) => {
    const s = shortcutForId(id);
    return s.length > 0 ? s : undefined;
  };

  commands.push({
    id: 'nav.home',
    group: 'lab',
    title: title('nav.home'),
    aliases: [...bilingual('nav.home'), 'home', 'خانه'],
    run: () => host.navigate('home'),
  });
  commands.push({
    id: 'nav.play',
    group: 'lab',
    title: title('nav.play'),
    aliases: [...bilingual('nav.play'), 'play', 'بازی'],
    run: () => host.navigate('play'),
  });
  commands.push({
    id: 'nav.learn',
    group: 'lab',
    title: title('nav.learn'),
    aliases: [...bilingual('nav.learn'), 'learn', 'یادگیری'],
    run: () => host.navigate('learn'),
  });
  commands.push({
    id: 'nav.build',
    group: 'lab',
    title: title('nav.build'),
    aliases: [...bilingual('nav.build'), 'build', 'ساختن'],
    run: () => host.navigate('build'),
  });

  for (const lab of LABS) {
    commands.push({
      id: `lab.${lab.id}`,
      group: 'lab',
      title: title(lab.titleKey),
      aliases: [...bilingual(lab.titleKey), ...lab.aliases],
      run: () => host.navigateLab(lab.id),
    });
  }

  commands.push(
    {
      id: 'setting.theme',
      group: 'setting',
      title: title('palette.action.toggleTheme'),
      aliases: [...bilingual('palette.action.toggleTheme'), 'dark', 'light', 'تم', 'روشن', 'تاریک'],
      run: host.toggleTheme,
    },
    {
      id: 'setting.language',
      group: 'setting',
      title: title('palette.action.switchLanguage'),
      aliases: [
        ...bilingual('palette.action.switchLanguage'),
        'persian',
        'english',
        'فارسی',
        'انگلیسی',
      ],
      run: host.switchLanguage,
    },
    {
      id: 'setting.settings',
      group: 'setting',
      title: title('palette.action.settings'),
      aliases: [...bilingual('palette.action.settings'), 'preferences', 'تنظیمات'],
      run: host.openSettings,
    },
    {
      id: 'setting.mode',
      group: 'setting',
      title: title('palette.action.toggleMode'),
      aliases: [
        ...bilingual('palette.action.toggleMode'),
        'beginner',
        'advanced',
        'مبتدی',
        'پیشرفته',
      ],
      ...(shortcut('mode') ? { shortcut: shortcut('mode')! } : {}),
      run: host.toggleMode,
    },
    {
      id: 'setting.reducedMotion',
      group: 'setting',
      title: title('palette.action.toggleReducedMotion'),
      aliases: [...bilingual('palette.action.toggleReducedMotion'), 'reduced motion', 'حرکت'],
      run: host.toggleReducedMotion,
    },
    {
      id: 'setting.attract',
      group: 'setting',
      title: title('palette.action.toggleAttract'),
      aliases: [...bilingual('palette.action.toggleAttract'), 'attract', 'idle', 'نمایشی'],
      run: host.toggleAttract,
    },
    {
      id: 'setting.density',
      group: 'setting',
      title: title('palette.action.toggleDensity'),
      aliases: [...bilingual('palette.action.toggleDensity'), 'compact', 'density', 'فشرده'],
      run: host.toggleDensity,
    },
    {
      id: 'setting.about',
      group: 'setting',
      title: title('palette.action.about'),
      aliases: [...bilingual('palette.action.about'), 'about', 'درباره'],
      run: host.openAbout,
    },
  );

  commands.push(
    {
      id: 'tool.data',
      group: 'tool',
      title: title('palette.action.focusData'),
      aliases: [
        ...bilingual('palette.action.focusData'),
        'data',
        'graph',
        'probe',
        'نمودار',
        'کاوشگر',
      ],
      ...(shortcut('data') ? { shortcut: shortcut('data')! } : {}),
      run: host.openData,
    },
    {
      id: 'tool.help',
      group: 'help',
      title: title('palette.action.help'),
      aliases: [...bilingual('palette.action.help'), 'help', 'glossary', 'راهنما', 'واژه‌نامه'],
      ...(shortcut('help') ? { shortcut: shortcut('help')! } : {}),
      run: () => host.openHelp(),
    },
    {
      id: 'tool.tour',
      group: 'help',
      title: title('palette.action.restartTour'),
      aliases: [...bilingual('palette.action.restartTour'), 'tour', 'onboarding', 'تور', 'آموزش'],
      run: host.restartTour,
    },
  );

  for (const quantity of QUANTITIES) {
    const labelEn = translate('en', quantity.labelKey as TranslationKey);
    const labelFa = translate('fa', quantity.labelKey as TranslationKey);
    const formulaEn = translate('en', quantity.formulaKey as TranslationKey);
    const formulaFa = translate('fa', quantity.formulaKey as TranslationKey);
    commands.push({
      id: `quantity.${quantity.id}`,
      group: 'quantity',
      title: translate(language, quantity.labelKey as TranslationKey),
      aliases: [labelEn, labelFa, quantity.id, quantity.symbol],
      keywords: `${formulaEn} ${formulaFa}`,
      run: () => host.addProbe(quantity.id),
    });
  }

  for (const term of GLOSSARY) {
    commands.push({
      id: `glossary.${term.id}`,
      group: 'help',
      title: language === 'fa' ? term.termFa : term.termEn,
      aliases: [term.termEn, term.termFa, ...(term.aliases ?? []), term.descEn, term.descFa],
      helpId: term.id,
      run: () => host.openHelp(term.id),
    });
  }

  // Scenes that actually switch the running demo/route.
  const scenes: readonly {
    readonly id: string;
    readonly titleKey: TranslationKey;
    readonly lab: string;
  }[] = [
    { id: 'scene.starter', titleKey: 'scene.starter', lab: 'mechanics' },
    { id: 'scene.sandbox', titleKey: 'scene.sandbox', lab: 'sandbox' },
  ];
  for (const scene of scenes) {
    commands.push({
      id: scene.id,
      group: 'scene',
      title: title(scene.titleKey),
      aliases: [...bilingual(scene.titleKey), scene.id],
      run: () => host.navigateLab(scene.lab),
    });
  }

  return commands;
}

interface MissionLike {
  readonly id: string;
  readonly lab: string;
  readonly title: { readonly en: string; readonly fa: string };
  readonly hook?: { readonly en: string; readonly fa: string };
  readonly tags?: readonly string[];
}

export function commandsFromMissions(
  missions: readonly MissionLike[],
  language: LocaleLanguage,
  host: CommandHost,
): readonly PaletteCommand[] {
  return missions.map((mission) => ({
    id: `mission.${mission.id}`,
    group: 'mission' as const,
    title: language === 'fa' ? mission.title.fa : mission.title.en,
    aliases: [
      mission.title.en,
      mission.title.fa,
      mission.id,
      ...(mission.hook ? [mission.hook.en, mission.hook.fa] : []),
      ...(mission.tags ?? []),
    ],
    run: () => host.navigateMission(mission.lab, mission.id),
  }));
}
