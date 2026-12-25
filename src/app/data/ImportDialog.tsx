import { useMemo, useState } from 'react';
import { DATA_CONFIG } from '../../config/data';
import { buildImportedSeries, parseCsv, type ImportMappingColumn } from '../../data/analysis';
import { QUANTITIES, getQuantity } from '../../data/quantities';
import { Button, Dialog, useDialogLabels } from '../../design/components';
import { useI18n, type TranslationKey } from '../../i18n';
import { useDataStore } from '../../state/data';
import { useToastStore } from '../../state/toasts';

interface ImportDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

type DelimiterChoice = 'auto' | ',' | ';' | '\t';

export function ImportDialog({ open, onClose }: ImportDialogProps) {
  const { t } = useI18n();
  const dialogLabels = useDialogLabels();
  const addExtraSeries = useDataStore((state) => state.addExtraSeries);
  const pushToast = useToastStore((state) => state.pushToast);
  const [text, setText] = useState('');
  const [delimiter, setDelimiter] = useState<DelimiterChoice>('auto');
  const [quantityByColumn, setQuantityByColumn] = useState<Record<number, string>>({});
  const [unitByColumn, setUnitByColumn] = useState<Record<number, string>>({});
  const [status, setStatus] = useState<string | null>(null);

  const parsed = useMemo(() => {
    if (text.trim().length === 0) return null;
    return parseCsv(text, delimiter === 'auto' ? {} : { delimiter });
  }, [text, delimiter]);

  const columnIndices = useMemo(() => {
    if (!parsed) return [];
    const out: number[] = [];
    for (let i = 1; i < parsed.columns.length; i += 1) out.push(i);
    return out;
  }, [parsed]);

  const onFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > DATA_CONFIG.csv.maxImportBytes) {
      setStatus(t('data.csv.note.tooLarge'));
      return;
    }
    const content = await file.text();
    setText(content);
    setStatus(null);
  };

  const confirm = () => {
    if (!parsed) return;
    const mappings: ImportMappingColumn[] = [];
    columnIndices.forEach((columnIndex) => {
      const quantityId = quantityByColumn[columnIndex];
      if (!quantityId) return;
      const def = getQuantity(quantityId);
      if (!def) return;
      const unit = unitByColumn[columnIndex]?.trim() || def.unit;
      mappings.push({
        columnIndex,
        quantityId,
        unit,
        label: `${parsed.columns[columnIndex] ?? quantityId}`,
      });
    });
    if (mappings.length === 0) {
      setStatus(t('data.io.importNoFile'));
      return;
    }
    const built = buildImportedSeries(parsed, mappings);
    if (built.errors.length > 0) {
      setStatus(built.errors[0]!.message);
      return;
    }
    built.series.forEach((series) => addExtraSeries(series));
    pushToast('data.io.imported');
    setText('');
    setQuantityByColumn({});
    setUnitByColumn({});
    setStatus(null);
    onClose();
  };

  return (
    <Dialog
      open={open}
      title={t('data.io.importTitle')}
      onClose={onClose}
      size="lg"
      {...dialogLabels}
    >
      <div className="data-dialog" data-testid="import-dialog">
        <label className="data-field">
          <span>{t('data.io.file')}</span>
          <input
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            onChange={(event) => void onFile(event.target.files?.[0] ?? null)}
            data-testid="import-file"
          />
        </label>
        <label className="data-field">
          <span>{t('data.io.paste')}</span>
          <textarea
            rows={4}
            value={text}
            onChange={(event) => setText(event.target.value)}
            data-testid="import-text"
          />
        </label>
        <label className="data-field data-field--inline">
          <span>{t('data.io.delimiter')}</span>
          <select
            value={delimiter}
            onChange={(event) => setDelimiter(event.target.value as DelimiterChoice)}
            data-testid="import-delimiter"
          >
            <option value="auto">Auto</option>
            <option value=",">,</option>
            <option value=";">;</option>
            <option value={'\t'}>Tab</option>
          </select>
        </label>
        {parsed ? (
          <div className="data-import">
            <div className="data-import__notes">
              {parsed.notes.map((note) => (
                <p key={note} className="data-hint">
                  {t(note as TranslationKey)}
                </p>
              ))}
              {parsed.errors.length > 0 ? (
                <div className="data-error" role="alert" data-testid="import-errors">
                  <strong>{t('data.io.importErrors', { count: parsed.errors.length })}</strong>
                  <ul>
                    {parsed.errors.slice(0, DATA_CONFIG.csv.maxReportedRowErrors).map((err, i) => (
                      <li key={`${err.line}-${i}`} className="num">
                        line {err.line}: {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <h4>{t('data.io.column')}</h4>
            <div className="data-import__columns">
              {columnIndices.map((columnIndex) => (
                <div key={columnIndex} className="data-import__column">
                  <span className="num">
                    {parsed.columns[columnIndex] ?? `col ${columnIndex + 1}`}
                  </span>
                  <select
                    value={quantityByColumn[columnIndex] ?? ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      setQuantityByColumn((prev) => ({ ...prev, [columnIndex]: value }));
                      if (value) {
                        const def = getQuantity(value);
                        if (def) {
                          setUnitByColumn((prev) => ({ ...prev, [columnIndex]: def.unit }));
                        }
                      }
                    }}
                    data-testid={`import-quantity-${columnIndex}`}
                  >
                    <option value="">{t('data.io.ignore')}</option>
                    {QUANTITIES.map((q) => (
                      <option key={q.id} value={q.id}>
                        {t(q.labelKey as TranslationKey)} ({q.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={unitByColumn[columnIndex] ?? ''}
                    placeholder={t('data.io.unit')}
                    onChange={(event) =>
                      setUnitByColumn((prev) => ({ ...prev, [columnIndex]: event.target.value }))
                    }
                    data-testid={`import-unit-${columnIndex}`}
                  />
                </div>
              ))}
            </div>
            <h4>{t('data.io.importPreview')}</h4>
            <div className="data-table-wrap">
              <table className="data-table num">
                <thead>
                  <tr>
                    {parsed.columns.map((col, i) => (
                      <th key={`${col}-${i}`}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {parsed.t.slice(0, 5).map((tv, row) => (
                    <tr key={row}>
                      <td>{tv}</td>
                      {columnIndices.map((c) => (
                        <td key={c}>{parsed.values[c - 1]?.[row] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="data-hint">
              {parsed.t.length} rows · {parsed.delimiter === '\t' ? 'tab' : parsed.delimiter}
            </p>
          </div>
        ) : (
          <p className="data-hint">{t('data.io.importNoFile')}</p>
        )}
        {status ? (
          <p className="data-error" role="alert">
            {status}
          </p>
        ) : null}
        <div className="data-dialog__actions">
          <Button
            variant="primary"
            onClick={confirm}
            disabled={!parsed || parsed.t.length === 0}
            data-testid="import-confirm"
          >
            {t('data.io.importConfirm')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
