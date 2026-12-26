import { renderHook, act } from '@testing-library/react';
import { describe, expect, it, beforeEach } from 'vitest';
import { HOME_HERO_CONFIG } from '../../src/config/home';
import { advanceHeroBodies, createHeroBodies, createHeroStars } from '../../src/sim/home-hero';
import {
  LAB_PANELS_STORAGE_KEY,
  parseLabPanelsJson,
  useLabPanelState,
} from '../../src/state/lab-panels';
import {
  recordRecent,
  parseRecentsJson,
  pushRecent,
  recentHref,
  RECENTS_CAP,
  type RecentEntry,
} from '../../src/state/recents';
import { experimentCommands, type ExperimentMeta } from '../../src/ui/experiment-index';
import { closestMatches, fuzzySearch } from '../../src/ui/fuzzy';
import type { CommandHost } from '../../src/ui/command-index';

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

describe('stage 22 recents (continue where you left off)', () => {
  beforeEach(() => window.localStorage.clear());

  it('parses corrupt or wrong-schema JSON safely', () => {
    expect(parseRecentsJson(null)).toEqual({ entries: [], corrupt: false });
    expect(parseRecentsJson('{not json').corrupt).toBe(true);
    expect(parseRecentsJson(JSON.stringify({ schema: 99, entries: [] })).corrupt).toBe(true);
  });

  it('filters invalid entries, dedupes, caps and survives storage round trips', () => {
    const parsed = parseRecentsJson(
      JSON.stringify({
        schema: 1,
        entries: [
          { route: 'play', lab: 'gravity', at: 5 },
          { route: 'play', lab: 'gravity', at: 4 },
          { route: 'nope', at: 1 },
          { route: 'build', lab: 'gravity', at: 3 },
        ],
      }),
    );
    expect(parsed.corrupt).toBe(false);
    expect(parsed.entries).toEqual([
      { route: 'play', lab: 'gravity', at: 5 },
      { route: 'build', lab: 'gravity', at: 3 },
    ]);
    let entries: readonly RecentEntry[] = [];
    for (let i = 0; i < RECENTS_CAP + 3; i += 1) {
      entries = pushRecent(entries, {
        route: 'play',
        lab: i % 2 === 0 ? 'fluids' : 'waves',
        at: i,
      });
    }
    expect(entries.length).toBeLessThanOrEqual(RECENTS_CAP);
    recordRecent({ route: 'play', lab: 'thermo' }, 100);
    expect(recentHref({ route: 'play', lab: 'thermo', at: 100 })).toBe('?lab=thermo#/play');
    expect(recentHref({ route: 'build', lab: 'sandbox', at: 1 })).toBe('#/build');
    expect(recentHref({ route: 'play', lab: 'mechanics', at: 1 })).toBe('#/play');
  });
});

describe('stage 22 per-lab panel state', () => {
  beforeEach(() => window.localStorage.clear());

  it('parses corrupt/stale panel maps safely', () => {
    expect(parseLabPanelsJson(null)).toEqual({ panels: {}, corrupt: false });
    expect(parseLabPanelsJson('oops').corrupt).toBe(true);
    expect(parseLabPanelsJson(JSON.stringify({ schema: 2, panels: {} })).corrupt).toBe(true);
    expect(
      parseLabPanelsJson(JSON.stringify({ schema: 1, panels: { 'a:b': true, x: 3 } })),
    ).toEqual({
      panels: { 'a:b': true },
      corrupt: false,
    });
  });

  it('remembers panel open state per lab across hook instances', () => {
    const first = renderHook(() => useLabPanelState('mechanics', 'tools'));
    expect(first.result.current[0]).toBe(false);
    act(() => first.result.current[1](true));
    expect(first.result.current[0]).toBe(true);
    const stored = JSON.parse(window.localStorage.getItem(LAB_PANELS_STORAGE_KEY) ?? '{}');
    expect(stored.panels['mechanics:tools']).toBe(true);
    first.unmount();

    const second = renderHook(() => useLabPanelState('mechanics', 'tools'));
    expect(second.result.current[0]).toBe(true);
    const other = renderHook(() => useLabPanelState('gravity', 'tools'));
    expect(other.result.current[0]).toBe(false);
    act(() => second.result.current[1](false));
    expect(second.result.current[0]).toBe(false);
  });
});

describe('stage 22 search suggestions and experiment index', () => {
  const items = [
    { id: 'lab.gravity', text: ['Gravity & orbits', 'gravity', 'گرانش'] },
    { id: 'lab.fluids', text: ['Fluids', 'fluids', 'سیالات'] },
    { id: 'lab.mechanics', text: ['Mechanics', 'mechanics', 'مکانیک'] },
  ];

  it('suggests closest matches for zero-result typos in en and fa', () => {
    expect(closestMatches('gravty', items, (item) => item.text).map((x) => x.id)).toContain(
      'lab.gravity',
    );
    expect(closestMatches('mechnics', items, (item) => item.text).map((x) => x.id)).toContain(
      'lab.mechanics',
    );
    expect(closestMatches('', items, (item) => item.text)).toEqual([]);
  });

  it('builds bilingual experiment commands that navigate to the preset', () => {
    let called: [string, string] | null = null;
    const host = {
      ...mockHost(),
      navigatePreset: (lab: string, preset: string) => {
        called = [lab, preset];
      },
    };
    const metas: ExperimentMeta[] = [
      { id: 'double-slit', lab: 'waves', titleEn: 'Double slit', titleFa: 'دو شکاف' },
    ];
    const enCommands = experimentCommands(metas, 'en', host);
    expect(enCommands[0]?.title).toBe('Double slit');
    expect(enCommands[0]?.id).toBe('experiment.waves.double-slit');
    expect(
      fuzzySearch('دو شکاف', enCommands, (cmd) => [cmd.title, ...cmd.aliases]).length,
    ).toBeGreaterThan(0);
    enCommands[0]?.run();
    expect(called).toEqual(['waves', 'double-slit']);
    expect(experimentCommands(metas, 'fa', host)[0]?.title).toBe('دو شکاف');
  });
});

describe('stage 22 home hero simulation config', () => {
  it('is deterministic for a seed and stays bounded (no NaN/infinite drift)', () => {
    const a = createHeroBodies(5);
    const b = createHeroBodies(5);
    advanceHeroBodies(a, HOME_HERO_CONFIG.warmupSec);
    advanceHeroBodies(b, HOME_HERO_CONFIG.warmupSec);
    expect(a).toEqual(b);
    advanceHeroBodies(a, 3);
    for (const body of a) {
      expect(Number.isFinite(body.x)).toBe(true);
      expect(Number.isFinite(body.y)).toBe(true);
      expect(Math.hypot(body.x, body.y)).toBeLessThan(2);
      expect(Math.hypot(body.vx, body.vy)).toBeLessThan(20);
    }
    expect(createHeroStars(10)).toEqual(createHeroStars(10));
    expect(HOME_HERO_CONFIG.fpsCap).toBeLessThanOrEqual(30);
    expect(HOME_HERO_CONFIG.fixedStepSec).toBeGreaterThan(0);
  });
});
