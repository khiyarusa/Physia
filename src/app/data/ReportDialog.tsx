import { useMemo, useState } from 'react';
import { APP_VERSION } from '../../config/app';
import { buildReportHtml } from '../../data/report';
import { Button, Dialog, useDialogLabels } from '../../design/components';
import { useI18n } from '../../i18n';
import { useDataStore } from '../../state/data';
import { useSettingsStore } from '../../state/settings';
import { downloadText } from './download';

interface ReportDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

function defaultDate(): string {
  if (typeof window !== 'undefined') {
    const fromUrl = new URLSearchParams(window.location.search).get('date');
    if (fromUrl) return fromUrl;
  }
  return new Date().toISOString().slice(0, 10);
}

export function ReportDialog({ open, onClose }: ReportDialogProps) {
  const { t, language } = useI18n();
  const dialogLabels = useDialogLabels();
  const series = useDataStore((state) => state.series);
  const fits = useDataStore((state) => state.fits);
  const scene = useDataStore((state) => state.scene);
  const probes = useDataStore((state) => state.probes);
  const colorBlind = useSettingsStore((state) => state.settings.colorBlindPalette);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [dateIso, setDateIso] = useState(defaultDate);
  const [question, setQuestion] = useState('');
  const [conclusion, setConclusion] = useState('');
  const [methodNote, setMethodNote] = useState(() => t('data.io.reportMethodAuto'));

  const html = useMemo(() => {
    if (!open) return '';
    return buildReportHtml({
      title: title.trim() || t('data.io.reportTitle'),
      author: author.trim(),
      dateIso,
      locale: language,
      sceneName: scene?.name ?? t('data.io.scene'),
      sceneHash: scene?.hash ?? 'unknown',
      series,
      fits: Object.entries(fits).map(([seriesId, fit]) => ({ seriesId, fit })),
      methodNote,
      question,
      sceneSummary: scene
        ? `${scene.name} · lab: ${scene.lab} · dt: ${scene.dt.toFixed(5)} s · seed: ${scene.seed} · ${probes.length} probes`
        : '',
      conclusion,
      appVersion: APP_VERSION,
      colorBlind,
    });
  }, [
    open,
    title,
    author,
    dateIso,
    language,
    scene,
    series,
    fits,
    methodNote,
    question,
    conclusion,
    probes.length,
    colorBlind,
    t,
  ]);

  const printReport = () => {
    if (typeof document === 'undefined') return;
    const existing = document.getElementById('physia-report-print-frame');
    existing?.remove();
    const frame = document.createElement('iframe');
    frame.id = 'physia-report-print-frame';
    frame.style.position = 'fixed';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.srcdoc = html;
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    };
    document.body.appendChild(frame);
  };

  return (
    <Dialog
      open={open}
      title={t('data.io.reportTitle')}
      onClose={onClose}
      size="lg"
      {...dialogLabels}
    >
      <div className="data-dialog data-report-dialog" data-testid="report-dialog">
        <div className="data-report-fields">
          <label className="data-field">
            <span>{t('data.io.reportTitleLabel')}</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              data-testid="report-title"
            />
          </label>
          <div className="data-field-row">
            <label className="data-field">
              <span>{t('data.io.reportAuthor')}</span>
              <input
                type="text"
                value={author}
                onChange={(event) => setAuthor(event.target.value)}
                data-testid="report-author"
              />
            </label>
            <label className="data-field">
              <span>{t('data.io.reportDate')}</span>
              <input
                type="date"
                value={dateIso}
                onChange={(event) => setDateIso(event.target.value)}
                data-testid="report-date"
              />
            </label>
          </div>
          <label className="data-field">
            <span>{t('data.io.reportQuestion')}</span>
            <textarea
              rows={2}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              data-testid="report-question"
            />
          </label>
          <label className="data-field">
            <span>{t('data.io.reportMethod')}</span>
            <textarea
              rows={3}
              value={methodNote}
              onChange={(event) => setMethodNote(event.target.value)}
              data-testid="report-method"
            />
          </label>
          <label className="data-field">
            <span>{t('data.io.reportConclusion')}</span>
            <textarea
              rows={3}
              value={conclusion}
              onChange={(event) => setConclusion(event.target.value)}
              data-testid="report-conclusion"
            />
          </label>
          <p className="data-hint">{t('data.io.reportHint')}</p>
        </div>
        <div className="data-report-preview">
          <h4>{t('data.io.reportPreview')}</h4>
          {open ? (
            <iframe
              title={t('data.io.reportPreview')}
              srcDoc={html}
              sandbox=""
              data-testid="report-preview"
            />
          ) : null}
          <div className="data-dialog__actions">
            <Button variant="primary" onClick={printReport} data-testid="report-print">
              {t('data.io.print')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => downloadText(html, `physia-report-${dateIso}.html`, 'text/html')}
              data-testid="report-download"
            >
              {t('data.io.downloadHtml')}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
