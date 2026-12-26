import { translate, type TranslationKey } from '../i18n';
import type { CommandHost, PaletteCommand } from './command-index';
import type { LocaleLanguage } from '../i18n/format';

export interface ExperimentMeta {
  readonly id: string;
  readonly lab: string;
  readonly titleEn: string;
  readonly titleFa: string;
  readonly titleKey?: TranslationKey;
  readonly aliases?: readonly string[];
}

const stripFile = (file: string): string =>
  file.replace(/^\d+-/, '').replace(/\.physia\.json$/, '');

/** Pure command builder for searchable lab experiments (fa/en). */
export function experimentCommands(
  metas: readonly ExperimentMeta[],
  language: LocaleLanguage,
  host: CommandHost,
): readonly PaletteCommand[] {
  return metas.map((meta) => {
    const titleEn = meta.titleKey ? translate('en', meta.titleKey) : meta.titleEn;
    const titleFa = meta.titleKey ? translate('fa', meta.titleKey) : meta.titleFa;
    const idWords = meta.id.replace(/-/g, ' ');
    return {
      id: `experiment.${meta.lab}.${meta.id}`,
      group: 'scene' as const,
      title: language === 'fa' ? titleFa : titleEn,
      aliases: [
        titleEn,
        titleFa,
        meta.id,
        idWords,
        ...(meta.aliases ?? []),
        translate('en', `lab.${meta.lab}` as TranslationKey),
        translate('fa', `lab.${meta.lab}` as TranslationKey),
      ],
      run: () => host.navigatePreset(meta.lab, meta.id),
    };
  });
}

/** Lazily loads experiment metadata so the command palette stays off the initial bundle. */
export async function loadExperimentCommands(
  language: LocaleLanguage,
  host: CommandHost,
): Promise<readonly PaletteCommand[]> {
  const [mech, grav, fluids, waves, elec, thermo, rq] = await Promise.all([
    import('../labs/mechanics/experiments'),
    import('../config/gravity'),
    import('../config/fluids'),
    import('../config/waves'),
    import('../config/electricity'),
    import('../config/thermo'),
    import('../config/relativity-quantum'),
  ]);
  const metas: ExperimentMeta[] = [];
  for (const exp of mech.EXPERIMENTS) {
    metas.push({
      id: exp.id,
      lab: 'mechanics',
      titleEn: exp.title.en,
      titleFa: exp.title.fa,
    });
  }
  const add = (lab: string, files: readonly string[], prefix: string) => {
    for (const file of files) {
      const id = stripFile(file);
      metas.push({
        id,
        lab,
        titleEn: '',
        titleFa: '',
        titleKey: `${prefix}.${id}` as TranslationKey,
        aliases: [id.replace(/-/g, ' ')],
      });
    }
  };
  add('gravity', grav.GRAVITY_CONFIG.presets.files, 'grav.preset');
  add('fluids', fluids.FLUIDS_CONFIG.experiments.files, 'fluid.preset');
  add('waves', waves.WAVES_CONFIG.experiments.files, 'wave.preset');
  add('electricity', elec.ELECTRICITY_CONFIG.experiments.files, 'electricity.preset');
  add('thermo', thermo.THERMO_CONFIG.experiments.files, 'thermo.preset');
  add('rq', rq.RQ_CONFIG.quantum.experiments.files, 'rq.preset');
  return experimentCommands(metas, language, host);
}
