import { useEffect, useMemo, useState } from 'react';
import { UI_CONFIG } from '../config/ui';
import { GLOSSARY } from '../content/glossary';
import { QUANTITIES } from '../data/quantities';
import { Button, Dialog, useDialogLabels } from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import { fuzzySearch } from '../ui/fuzzy';
import { SHORTCUTS, detectPlatform, formatShortcut, shortcutForId } from '../ui/shortcuts';

interface HelpDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly initialTermId?: string | null;
  readonly initialQuery?: string | null;
  readonly onRestartTour?: () => void;
}

type HelpRecord =
  | { readonly kind: 'glossary'; readonly id: string; readonly index: number }
  | { readonly kind: 'quantity'; readonly id: string; readonly index: number }
  | { readonly kind: 'shortcut'; readonly id: string; readonly index: number };

export function HelpDialog({
  open,
  onClose,
  initialTermId,
  initialQuery,
  onRestartTour,
}: HelpDialogProps) {
  const { t, language, number } = useI18n();
  const labels = useDialogLabels();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialTermId) {
      const entry = GLOSSARY.find((term) => term.id === initialTermId);
      setQuery(entry ? (language === 'fa' ? entry.termFa : entry.termEn) : '');
    } else {
      setQuery(initialQuery ?? '');
    }
  }, [open, initialTermId, initialQuery, language]);

  const records = useMemo<readonly HelpRecord[]>(() => {
    const out: HelpRecord[] = [];
    GLOSSARY.forEach((entry, index) => out.push({ kind: 'glossary', id: entry.id, index }));
    QUANTITIES.forEach((q, index) => out.push({ kind: 'quantity', id: q.id, index }));
    SHORTCUTS.forEach((s, index) => out.push({ kind: 'shortcut', id: s.id, index }));
    return out;
  }, []);

  const fieldsFor = (record: HelpRecord): readonly string[] => {
    if (record.kind === 'glossary') {
      const entry = GLOSSARY[record.index]!;
      return [entry.termEn, entry.termFa, entry.descEn, entry.descFa, ...(entry.aliases ?? [])];
    }
    if (record.kind === 'quantity') {
      const q = QUANTITIES[record.index]!;
      return [
        q.id,
        q.symbol,
        t(q.labelKey as TranslationKey),
        language === 'fa' ? t(q.labelKey as TranslationKey) : '',
        t(q.formulaKey as TranslationKey),
      ];
    }
    const shortcut = SHORTCUTS[record.index]!;
    return [t(shortcut.labelKey), ...shortcut.keys];
  };

  const needle = query.trim();
  const results = useMemo(() => {
    if (needle.length === 0) return records;
    return fuzzySearch(needle, records, fieldsFor, UI_CONFIG.palette.maxResults).map(
      (hit) => hit.item,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needle, records, language, t]);

  const glossaryResults = results.filter((r) => r.kind === 'glossary');
  const shortcutResults = results.filter((r) => r.kind === 'shortcut');
  const quantityResults = results.filter((r) => r.kind === 'quantity');
  const platform = detectPlatform();
  const paletteShortcut = shortcutForId('palette');

  return (
    <Dialog open={open} title={t('help.title')} onClose={onClose} size="lg" {...labels}>
      <div className="help-dialog" data-testid="help-dialog">
        <div className="help-dialog__search">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('help.search')}
            aria-label={t('help.search')}
            data-testid="help-search"
          />
          <p className="data-hint">{t('help.openWith', { shortcut: paletteShortcut })}</p>
        </div>

        {results.length === 0 ? (
          <p className="palette__empty" data-testid="help-empty">
            {t('help.empty', { query })}
          </p>
        ) : null}

        {glossaryResults.length > 0 ? (
          <section className="help-dialog__section" data-testid="help-glossary">
            <h3>{t('help.glossary')}</h3>
            <div className="help-glossary">
              {glossaryResults.map((result) => {
                const entry = GLOSSARY[result.index]!;
                return (
                  <article
                    key={entry.id}
                    className={`help-term${entry.id === initialTermId ? ' help-term--focus' : ''}`}
                    data-testid={`help-term-${entry.id}`}
                  >
                    <h4>{language === 'fa' ? entry.termFa : entry.termEn}</h4>
                    <p>{language === 'fa' ? entry.descFa : entry.descEn}</p>
                    {entry.formula ? (
                      <code dir="ltr" className="help-term__formula">
                        {entry.formula}
                      </code>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {shortcutResults.length > 0 ? (
          <section className="help-dialog__section" data-testid="help-shortcuts">
            <h3>{t('help.shortcuts')}</h3>
            <table className="data-table num">
              <tbody>
                {shortcutResults.map((result) => {
                  const shortcut = SHORTCUTS[result.index]!;
                  return (
                    <tr key={shortcut.id} data-testid={`help-shortcut-${shortcut.id}`}>
                      <td>{t(shortcut.labelKey)}</td>
                      <td>
                        <kbd className="palette__kbd">{formatShortcut(shortcut, platform)}</kbd>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ) : null}

        {quantityResults.length > 0 ? (
          <section className="help-dialog__section" data-testid="help-quantities">
            <h3>{t('help.quantities')}</h3>
            <div className="help-glossary">
              {quantityResults.map((result) => {
                const q = QUANTITIES[result.index]!;
                return (
                  <article key={q.id} className="help-term" data-testid={`help-quantity-${q.id}`}>
                    <h4>
                      {t(q.labelKey as TranslationKey)} ({q.unit})
                    </h4>
                    <p>{t(q.formulaKey as TranslationKey)}</p>
                    <p className="data-hint">
                      {q.symbol} · {q.id} · {number(q.rangeHint[0])} … {number(q.rangeHint[1])}{' '}
                      {q.unit}
                    </p>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {onRestartTour ? (
          <div className="data-dialog__actions">
            <Button
              variant="secondary"
              onClick={() => {
                onRestartTour();
                onClose();
              }}
              data-testid="help-restart-tour"
            >
              {t('help.tour')}
            </Button>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
