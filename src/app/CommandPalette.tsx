import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { UI_CONFIG } from '../config/ui';
import { Dialog, IconSearch } from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import {
  buildCommands,
  commandsFromMissions,
  type CommandGroup,
  type CommandHost,
  type PaletteCommand,
} from '../ui/command-index';
import { loadExperimentCommands } from '../ui/experiment-index';
import { closestMatches, fuzzySearchPrepared, prepareFuzzyIndex } from '../ui/fuzzy';

interface CommandPaletteProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly host: CommandHost;
}

const GROUP_ORDER: readonly CommandGroup[] = [
  'lab',
  'scene',
  'mission',
  'tool',
  'quantity',
  'setting',
  'help',
];

const GROUP_KEYS: Readonly<Record<CommandGroup | 'recent', TranslationKey>> = {
  lab: 'palette.groups.lab',
  scene: 'palette.groups.scene',
  tool: 'palette.groups.tool',
  quantity: 'palette.groups.quantity',
  mission: 'palette.groups.mission',
  setting: 'palette.groups.setting',
  help: 'palette.groups.help',
  recent: 'palette.recent',
};

function loadRecent(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(UI_CONFIG.palette.recentStorageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, 8);
  } catch {
    return [];
  }
}

function saveRecent(ids: readonly string[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(UI_CONFIG.palette.recentStorageKey, JSON.stringify(ids));
  } catch {
    // ignore storage failures
  }
}

export function CommandPalette({ open, onClose, host }: CommandPaletteProps) {
  const { t, language } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recent, setRecent] = useState<string[]>(() => loadRecent());
  const [missionCommands, setMissionCommands] = useState<readonly PaletteCommand[]>([]);
  const [experimentCommandsState, setExperimentCommandsState] = useState<readonly PaletteCommand[]>(
    [],
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const composingRef = useRef(false);
  const queryStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timeout = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(timeout);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (missionCommands.length > 0) return;
    let cancelled = false;
    const load = async () => {
      try {
        const catalog = await import('../missions/catalog');
        if (cancelled) return;
        setMissionCommands(commandsFromMissions(catalog.MISSION_CATALOG, language, host));
      } catch {
        // mission catalog is optional for palette
      }
    };
    const timer = setTimeout(() => {
      void load();
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, language, host, missionCommands.length]);

  useEffect(() => {
    if (!open) return;
    if (experimentCommandsState.length > 0) return;
    let cancelled = false;
    const load = async () => {
      try {
        const commands = await loadExperimentCommands(language, host);
        if (!cancelled) setExperimentCommandsState(commands);
      } catch {
        // experiment suggestions are optional if a lazy chunk fails
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [open, language, host, experimentCommandsState.length]);

  const baseCommands = useMemo(
    () => (open ? buildCommands(language, host) : []),
    [open, language, host],
  );
  const allCommands = useMemo(
    () => (open ? [...baseCommands, ...missionCommands, ...experimentCommandsState] : []),
    [open, baseCommands, missionCommands, experimentCommandsState],
  );
  const preparedIndex = useMemo(
    () => prepareFuzzyIndex(allCommands, (cmd) => [cmd.title, ...cmd.aliases, cmd.keywords ?? '']),
    [allCommands],
  );

  const filtered = useMemo(() => {
    const needle = query.trim();
    if (needle.length === 0) {
      const byId = new Map(allCommands.map((cmd) => [cmd.id, cmd]));
      const recentItems = recent
        .map((id) => byId.get(id))
        .filter((c): c is PaletteCommand => Boolean(c));
      const suggested = byId.get('tool.data')
        ? [byId.get('tool.data')!, byId.get('lab.gravity')!, byId.get('setting.mode')!].filter(
            Boolean,
          )
        : [];
      const seen = new Set<string>();
      const out: PaletteCommand[] = [];
      for (const item of [...recentItems, ...suggested, ...baseCommands.slice(0, 12)]) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          out.push(item);
        }
      }
      return out;
    }
    const hits = fuzzySearchPrepared(needle, preparedIndex, UI_CONFIG.palette.maxResults);
    return hits.map((hit) => hit.item);
  }, [query, allCommands, baseCommands, preparedIndex, recent]);

  const grouped = useMemo(() => {
    if (query.trim().length === 0) {
      const byId = new Map(allCommands.map((cmd) => [cmd.id, cmd]));
      const recentItems = recent
        .map((id) => byId.get(id))
        .filter((cmd): cmd is PaletteCommand => Boolean(cmd));
      const rest = filtered.filter((cmd) => !recentItems.some((r) => r.id === cmd.id));
      const groups: { key: CommandGroup | 'recent'; items: PaletteCommand[] }[] = [];
      if (recentItems.length > 0) groups.push({ key: 'recent', items: recentItems });
      for (const group of GROUP_ORDER) {
        const items = rest.filter((cmd) => cmd.group === group).slice(0, 6);
        if (items.length > 0) groups.push({ key: group, items });
      }
      return groups;
    }
    const groups: { key: CommandGroup; items: PaletteCommand[] }[] = [];
    const byGroup = new Map<CommandGroup, PaletteCommand[]>();
    for (const cmd of filtered) {
      let list = byGroup.get(cmd.group);
      if (!list) {
        list = [];
        byGroup.set(cmd.group, list);
        groups.push({ key: cmd.group, items: list });
      }
      list.push(cmd);
    }
    return groups;
  }, [filtered, query, allCommands, recent]);

  const flat = useMemo(() => grouped.flatMap((group) => group.items), [grouped]);
  const suggestions = useMemo(() => {
    if (query.trim().length === 0 || flat.length > 0) return [];
    return closestMatches(
      query,
      allCommands,
      (cmd) => [cmd.title, ...cmd.aliases, cmd.keywords ?? ''],
      3,
    );
  }, [query, flat.length, allCommands]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useLayoutEffect(() => {
    if (!open || queryStartRef.current === null) return;
    const ms = performance.now() - queryStartRef.current;
    const global = window as Window & { __physiaPaletteQueryMs?: number };
    global.__physiaPaletteQueryMs = ms;
    if (rootRef.current) rootRef.current.dataset.queryMs = ms.toFixed(2);
    queryStartRef.current = null;
  }, [query, filtered, open]);

  useLayoutEffect(() => {
    if (!open) return;
    const global = window as Window & {
      __physiaPaletteOpenStart?: number;
      __physiaPaletteOpenMs?: number;
    };
    const start = global.__physiaPaletteOpenStart ?? performance.now();
    const ms = Math.max(0, performance.now() - start);
    global.__physiaPaletteOpenMs = ms;
    if (rootRef.current) rootRef.current.dataset.openMs = ms.toFixed(2);
  }, [open, baseCommands]);

  const remember = (id: string) => {
    const next = [id, ...recent.filter((item) => item !== id)].slice(
      0,
      UI_CONFIG.palette.recentCap,
    );
    setRecent(next);
    saveRecent(next);
  };

  const runAction = (command: PaletteCommand | undefined, openHelp = false) => {
    if (!command) return;
    if (openHelp) {
      host.openHelp(command.helpId, command.helpId ? undefined : command.title);
      onClose();
      return;
    }
    remember(command.id);
    command.run();
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const composing = composingRef.current || event.nativeEvent.isComposing;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flat.length > 0) setActiveIndex((index) => (index + 1) % flat.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flat.length > 0) setActiveIndex((index) => (index - 1 + flat.length) % flat.length);
    } else if (event.key === 'Enter') {
      if (composing) return;
      event.preventDefault();
      const active = flat[Math.min(activeIndex, Math.max(0, flat.length - 1))];
      if (event.ctrlKey || event.metaKey) {
        runAction(active, true);
      } else {
        runAction(active);
      }
    }
  };

  const active = flat[Math.min(activeIndex, Math.max(0, flat.length - 1))];

  return (
    <Dialog
      open={open}
      title={t('palette.title')}
      onClose={onClose}
      size="sm"
      closeLabel={t('common.close')}
      closeTooltip={t('common.close')}
      hideClose
    >
      <div className="palette" ref={rootRef} data-testid="palette">
        <div className="palette__search">
          <IconSearch size={18} />
          <input
            ref={inputRef}
            type="text"
            className="palette__input"
            value={query}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.placeholder')}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-listbox"
            aria-activedescendant={active ? `palette-action-${active.id}` : undefined}
            onChange={(event) => {
              queryStartRef.current = performance.now();
              setQuery(event.target.value);
            }}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
            }}
            onKeyDown={onKeyDown}
            data-testid="palette-input"
          />
        </div>
        {flat.length === 0 ? (
          <div className="palette__empty-wrap" data-testid="palette-empty">
            <p className="palette__empty">{t('palette.empty', { query })}</p>
            {suggestions.length > 0 ? (
              <div
                className="palette__suggestions"
                role="group"
                aria-label={t('palette.suggestions')}
              >
                <span className="palette__group-label">{t('palette.suggestions')}</span>
                {suggestions.map((command) => (
                  <button
                    key={command.id}
                    type="button"
                    className="palette__option"
                    data-testid={`palette-suggestion-${command.id}`}
                    onClick={() => runAction(command)}
                  >
                    <span className="palette__option-title">{command.title}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div
            id="palette-listbox"
            className="palette__list"
            role="listbox"
            aria-label={t('palette.title')}
          >
            {grouped.map((group) => (
              <div
                key={group.key}
                className="palette__group"
                role="group"
                aria-label={t(GROUP_KEYS[group.key])}
                data-testid={`palette-group-${group.key}`}
              >
                <div className="palette__group-label">{t(GROUP_KEYS[group.key])}</div>
                {group.items.map((command) => {
                  const index = flat.findIndex((item) => item.id === command.id);
                  const isActive = command.id === active?.id;
                  return (
                    <button
                      key={command.id}
                      id={`palette-action-${command.id}`}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`palette__option${isActive ? ' palette__option--active' : ''}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => runAction(command)}
                      data-testid={`palette-item-${command.id}`}
                    >
                      <span className="palette__option-title">{command.title}</span>
                      {command.shortcut ? (
                        <kbd className="palette__kbd">{command.shortcut}</kbd>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        <p className="palette__hint">{t('palette.hint')}</p>
        <p className="palette__hint">{t('palette.helpHint')}</p>
      </div>
    </Dialog>
  );
}
