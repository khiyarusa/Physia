import { describe, expect, it } from 'vitest';
import {
  DISCLOSURE_MATRIX,
  disclosureCompleteness,
  disclosureFor,
  isControlVisibleInMode,
  LAB_IDS,
} from '../../src/config/disclosure';
import { UI_CONFIG } from '../../src/config/ui';
import { GLOSSARY } from '../../src/content/glossary';
import { QUANTITY_COUNT } from '../../src/data/quantities';
import {
  acquireAttractBlock,
  attractGuardCounts,
  isAttractBlocked,
  resetAttractGuardsForTest,
  setAttractSettingsBlocked,
} from '../../src/state/activity';
import {
  DEFAULT_SETTINGS,
  modeForLab,
  parseSettingsJson,
  serializeSettings,
  type SettingsV1,
} from '../../src/state/settings';
import { buildCommands, commandsFromMissions, type CommandHost } from '../../src/ui/command-index';
import {
  fuzzyScore,
  fuzzySearch,
  fuzzySearchPrepared,
  normalizeFa,
  normalizeText,
  prepareFuzzyIndex,
  transliterate,
} from '../../src/ui/fuzzy';
import {
  simulateSpringSettleMs,
  springConfig,
  springSettled,
  stepSpring,
} from '../../src/ui/motion';
import {
  detectPlatform,
  formatShortcut,
  shortcutById,
  shortcutForId,
  SHORTCUTS,
} from '../../src/ui/shortcuts';

function mockHost(): CommandHost {
  const noop = () => undefined;
  return {
    navigate: noop,
    navigateLab: noop,
    navigateMission: noop,
    navigatePreset: noop,
    openSettings: noop,
    openAbout: noop,
    openHelp: noop,
    toggleTheme: noop,
    switchLanguage: noop,
    toggleMode: noop,
    toggleReducedMotion: noop,
    toggleAttract: noop,
    toggleDensity: noop,
    openData: noop,
    addProbe: noop,
    restartTour: noop,
    mode: 'beginner',
    theme: 'light',
    reducedMotion: false,
    attractEnabled: true,
    density: 'comfortable',
    language: 'en',
  };
}

describe('stage 13 motion system', () => {
  it('springs integrate stably with substeps, settle in the gentle/snappy/playful bands, and reverse without jumps', () => {
    const gentle = springConfig('gentle');
    let state = { position: 0, velocity: 0 };
    for (let i = 0; i < 240; i += 1) {
      const next = stepSpring(state, 1, gentle, 1000);
      expect(Number.isFinite(next.position)).toBe(true);
      expect(Number.isFinite(next.velocity)).toBe(true);
      state = next;
    }
    expect(Number.isFinite(state.position)).toBe(true);
    expect(Math.abs(state.position)).toBeLessThan(1e5);
    const gentleMs = simulateSpringSettleMs(springConfig('gentle'));
    const snappyMs = simulateSpringSettleMs(springConfig('snappy'));
    const playfulMs = simulateSpringSettleMs(springConfig('playful'));
    expect(gentleMs).toBeGreaterThan(150);
    expect(gentleMs).toBeLessThan(450);
    expect(snappyMs).toBeGreaterThan(80);
    expect(snappyMs).toBeLessThan(400);
    expect(playfulMs).toBeLessThan(500);
    // mid-flight reversal keeps position/velocity continuous
    let s = { position: 0, velocity: 0 };
    for (let i = 0; i < 6; i += 1) s = stepSpring(s, 1, gentle, 16);
    const before = s.position;
    const reversed = stepSpring(s, 0, gentle, 16);
    expect(Math.abs(reversed.position - before)).toBeLessThan(0.2);
    expect(Number.isFinite(reversed.velocity)).toBe(true);
    expect(springSettled({ position: 1, velocity: 0 }, 1)).toBe(true);
    expect(springSettled({ position: 0, velocity: 0 }, 1)).toBe(false);
  });
});

describe('stage 13 fa/en fuzzy command search', () => {
  it('normalizes Persian variants, ZWNJ, diacritics and Latin accents', () => {
    expect(normalizeFa('اصطكاك')).toBe(normalizeFa('اصطکاک'));
    expect(normalizeFa('می‌رود')).toBe('میرود');
    expect(normalizeFa('مُحَرِّک')).toBe('محرک');
    expect(normalizeFa('ي')).toBe('ی');
    expect(normalizeText('Café')).toBe('cafe');
    expect(transliterate('اصطکاک').length).toBeGreaterThan(2);
  });

  it('finds friction from English, Persian and transliteration aliases, and ranks exact matches first', () => {
    const commands = buildCommands('en', mockHost());
    const results = (query: string) =>
      fuzzySearch(query, commands, (c) => [c.title, ...c.aliases], 20).map((h) => h.item.id);
    expect(results('friction')).toContain('glossary.friction');
    expect(results('اصطکاک')).toContain('glossary.friction');
    expect(results('estekak')).toContain('glossary.friction');
    const exact = fuzzyScore('friction', 'friction');
    const prefix = fuzzyScore('friction', 'friction slider');
    expect(exact).not.toBeNull();
    expect(prefix).not.toBeNull();
    expect(exact!).toBeGreaterThan(prefix!);
    expect(fuzzyScore('zzzz', 'friction')).toBeNull();
  });

  it('searches a synthetic 2000-entry index within the 8 ms query budget', () => {
    const items = Array.from({ length: 2000 }, (_, i) => ({
      id: `cmd-${i}`,
      title: i === 1234 ? 'Friction slider' : `Command number ${i}`,
      aliases: [i === 1234 ? 'اصطکاک' : `alias-${i}`, `work-${i}`],
    }));
    const index = prepareFuzzyIndex(items, (it) => [it.title, ...it.aliases]);
    // warm the index/JIT (stage budget is for a warm index)
    for (let i = 0; i < 5; i += 1) {
      fuzzySearchPrepared(i % 2 === 0 ? 'friction' : 'اصطکاک', index, 50);
    }
    const samples: number[] = [];
    for (let run = 0; run < 12; run += 1) {
      const start = performance.now();
      const hits = fuzzySearchPrepared('اصطکاک', index, 50);
      samples.push(performance.now() - start);
      const top = hits[0];
      expect(top?.item.id).toBe('cmd-1234');
    }
    samples.sort((a, b) => a - b);
    const median = samples[Math.floor(samples.length / 2)]!;
    expect(median).toBeLessThanOrEqual(UI_CONFIG.budgets.paletteQueryMs);
    expect(items).toHaveLength(UI_CONFIG.palette.indexTargetEntries);
  });
});

describe('stage 13 shortcuts and disclosure matrix', () => {
  it('has unique shortcut ids and key chords with registry labels', () => {
    const ids = new Set(SHORTCUTS.map((s) => s.id));
    expect(ids.size).toBe(SHORTCUTS.length);
    const chords = SHORTCUTS.map(
      (s) => `${s.ctrl ? 'c' : ''}${s.meta ? 'm' : ''}${s.shift ? 's' : ''}${s.keys.join('|')}`,
    );
    expect(new Set(chords).size).toBe(SHORTCUTS.length);
    expect(shortcutForId('palette')).toContain('K');
    expect(formatShortcut(shortcutById('palette')!, 'mac')).toContain('⌘');
    expect(detectPlatform()).toBe('other');
    expect(shortcutForId('missing')).toBe('');
  });

  it('classifies every control in every lab and respects beginner/advanced visibility', () => {
    const completeness = disclosureCompleteness();
    expect(completeness.labs).toBe(LAB_IDS.length);
    expect(completeness.missing).toEqual([]);
    for (const lab of LAB_IDS) {
      expect(DISCLOSURE_MATRIX[lab].length).toBeGreaterThanOrEqual(10);
      expect(disclosureFor(lab, 'solverControls')?.level).toBe('advanced');
      expect(isControlVisibleInMode(lab, 'solverControls', 'beginner')).toBe(false);
      expect(isControlVisibleInMode(lab, 'solverControls', 'advanced')).toBe(true);
      expect(isControlVisibleInMode(lab, 'solverControls', 'beginner', true)).toBe(true);
      expect(isControlVisibleInMode(lab, 'playPause', 'beginner')).toBe(true);
      expect(disclosureFor(lab, 'missing')).toBeNull();
    }
  });
});

describe('stage 13 prefs, attract guards and content registries', () => {
  it('migrates older settings v1 payloads with stage-13 defaults and clamps attract delay', () => {
    const older = {
      schema: 1,
      language: 'en',
      theme: 'light',
      quality: 'auto',
      reducedMotion: false,
      uiScale: 1,
      persianDigits: true,
      colorBlindPalette: false,
      showPerfMeter: false,
    };
    const parsed = parseSettingsJson(JSON.stringify(older));
    expect(parsed.notice).toBeNull();
    expect(parsed.settings.mode).toBe('beginner');
    expect(parsed.settings.density).toBe('comfortable');
    expect(parsed.settings.attractEnabled).toBe(true);
    expect(parsed.settings.attractDelaySec).toBe(UI_CONFIG.attract.defaultDelaySec);
    expect(parsed.settings.onboardingDone).toEqual([]);
    const full: SettingsV1 = {
      ...DEFAULT_SETTINGS,
      mode: 'advanced',
      modePerLab: { mechanics: 'beginner', gravity: 'advanced' },
      density: 'compact',
      photosensitivitySafe: true,
      attractDelaySec: 9999,
      onboardingDone: ['welcome', 123 as unknown as string],
    };
    const parsedFull = parseSettingsJson(JSON.stringify(full));
    expect(parsedFull.settings.attractDelaySec).toBe(UI_CONFIG.attract.maxDelaySec);
    expect(parsedFull.settings.onboardingDone).toEqual(['welcome']);
    expect(parsedFull.settings.modePerLab).toEqual({ mechanics: 'beginner', gravity: 'advanced' });
    const round = parseSettingsJson(serializeSettings(parsedFull.settings));
    expect(round.settings).toEqual(parsedFull.settings);
    expect(modeForLab(parsedFull.settings, 'mechanics')).toBe('beginner');
    expect(modeForLab(parsedFull.settings, 'fluids')).toBe('advanced');
  });

  it('blocks attract mode for dialogs, recording, missions and settings guards independently', () => {
    resetAttractGuardsForTest();
    expect(isAttractBlocked()).toBe(false);
    const d = acquireAttractBlock('dialog');
    expect(isAttractBlocked()).toBe(true);
    expect(attractGuardCounts().dialog).toBe(1);
    d();
    d();
    expect(isAttractBlocked()).toBe(false);
    const r = acquireAttractBlock('recording');
    const m = acquireAttractBlock('mission');
    setAttractSettingsBlocked(true);
    expect(attractGuardCounts()).toEqual({ dialog: 0, recording: 1, mission: 1 });
    r();
    m();
    expect(isAttractBlocked()).toBe(true);
    setAttractSettingsBlocked(false);
    expect(isAttractBlocked()).toBe(false);
    resetAttractGuardsForTest();
  });

  it('ships a hand-authored bilingual glossary and keeps mission commands wired', () => {
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(10);
    const ids = new Set(GLOSSARY.map((g) => g.id));
    expect(ids.size).toBe(GLOSSARY.length);
    for (const entry of GLOSSARY) {
      expect(entry.termEn.length).toBeGreaterThan(2);
      expect(entry.termFa).toMatch(/[\u0600-\u06FF]/);
      expect(entry.descEn.length).toBeGreaterThan(20);
      expect(entry.descFa.length).toBeGreaterThan(20);
      expect(entry.descFa).not.toBe(entry.descEn);
      expect(entry.descFa).not.toMatch(/[\u0400-\u04FF]/);
    }
    expect(QUANTITY_COUNT).toBe(43);
    const commands = buildCommands('fa', mockHost());
    const groups = new Set(commands.map((c) => c.group));
    for (const group of ['lab', 'tool', 'quantity', 'setting', 'help', 'scene']) {
      expect(groups.has(group as never)).toBe(true);
    }
    expect(commands.filter((c) => c.group === 'quantity').length).toBe(QUANTITY_COUNT);
    const missions = commandsFromMissions(
      [
        {
          id: 'mech-01-first-push',
          lab: 'mechanics',
          title: { en: 'First push', fa: 'اولین هل' },
          tags: ['force'],
        },
      ],
      'en',
      mockHost(),
    );
    expect(missions).toHaveLength(1);
    expect(missions[0]?.group).toBe('mission');
    expect(missions[0]?.aliases).toContain('اولین هل');
  });
});
