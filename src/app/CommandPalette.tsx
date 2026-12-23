import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog, IconSearch } from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import type { AppRoute } from '../config/app';

interface CommandPaletteProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onNavigate: (route: AppRoute) => void;
  readonly onOpenSettings: () => void;
  readonly onOpenAbout: () => void;
  readonly onToggleTheme: () => void;
  readonly onSwitchLanguage: () => void;
}

interface PaletteAction {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onOpenSettings,
  onOpenAbout,
  onToggleTheme,
  onSwitchLanguage,
}: CommandPaletteProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const actions = useMemo<readonly PaletteAction[]>(
    () => [
      { id: 'home', labelKey: 'palette.action.home', run: () => onNavigate('home') },
      { id: 'play', labelKey: 'palette.action.play', run: () => onNavigate('play') },
      { id: 'learn', labelKey: 'palette.action.learn', run: () => onNavigate('learn') },
      { id: 'build', labelKey: 'palette.action.build', run: () => onNavigate('build') },
      { id: 'settings', labelKey: 'palette.action.settings', run: onOpenSettings },
      { id: 'about', labelKey: 'palette.action.about', run: onOpenAbout },
      { id: 'theme', labelKey: 'palette.action.toggleTheme', run: onToggleTheme },
      { id: 'language', labelKey: 'palette.action.switchLanguage', run: onSwitchLanguage },
    ],
    [onNavigate, onOpenSettings, onOpenAbout, onToggleTheme, onSwitchLanguage],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return actions;
    }
    return actions.filter((action) => t(action.labelKey).toLowerCase().includes(needle));
  }, [actions, query, t]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const timeout = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(timeout);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const runAction = (action: PaletteAction | undefined) => {
    if (!action) {
      return;
    }
    action.run();
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((index) => (index + 1) % filtered.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((index) => (index - 1 + filtered.length) % filtered.length);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runAction(filtered[activeIndex]);
    }
  };

  const active = filtered[Math.min(activeIndex, Math.max(0, filtered.length - 1))];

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
      <div className="palette">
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
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        {filtered.length === 0 ? (
          <p className="palette__empty">{t('palette.empty', { query })}</p>
        ) : (
          <ul id="palette-listbox" className="palette__list" role="listbox">
            {filtered.map((action, index) => (
              <li key={action.id} role="presentation">
                <button
                  id={`palette-action-${action.id}`}
                  type="button"
                  role="option"
                  aria-selected={action.id === active?.id}
                  className={`palette__option${action.id === active?.id ? ' palette__option--active' : ''}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => runAction(action)}
                >
                  {t(action.labelKey)}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="palette__hint">{t('palette.hint')}</p>
      </div>
    </Dialog>
  );
}
