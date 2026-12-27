import { useState } from 'react';
const MODEL_ICON = '◈';
const UI_COLON = ':';
const UI_SEP = ' · ';
import {
  experimentModelCard,
  modelCardFamily,
  type ModelLab,
  type ModelText,
} from '../content/model-cards';
import { useI18n } from '../i18n';

export interface ModelPresetMeta {
  readonly source?: string;
  readonly notesFa?: string;
  readonly notesEn?: string;
  readonly epoch?: string;
  readonly lengthScale?: string;
  readonly timeScale?: string;
  readonly massScale?: string;
}

interface ModelCardProps {
  readonly lab: ModelLab;
  readonly experimentId: string;
  readonly presetMeta?: ModelPresetMeta | undefined;
}

/**
 * Cross-lab honesty card: one click reveals model/solver, assumptions, limits,
 * formula reference with tappable variables, validation and source notes.
 */
export function ModelCard({ lab, experimentId, presetMeta }: ModelCardProps) {
  const { t, language } = useI18n();
  const [activeSymbol, setActiveSymbol] = useState<string | null>(null);
  const card = experimentModelCard(lab, experimentId);
  const family = card ? modelCardFamily(card.family) : null;
  const loc = (text: ModelText): string => text[language];

  if (!card || !family) {
    if (!presetMeta?.notesFa && !presetMeta?.notesEn && !presetMeta?.source) return null;
    return (
      <details className="grav-details model-card" data-testid="model-card">
        <summary>
          <span aria-hidden="true">{MODEL_ICON}</span> {t('modelCard.title')}
        </summary>
        {presetMeta?.notesFa || presetMeta?.notesEn ? (
          <p data-testid="model-card-shows">
            <strong>
              {t('modelCard.shows')}
              {UI_COLON}
            </strong>{' '}
            {language === 'fa' ? presetMeta.notesFa : presetMeta.notesEn}
          </p>
        ) : null}
        {presetMeta?.source ? (
          <p>
            <strong>
              {t('modelCard.model')}
              {UI_COLON}
            </strong>{' '}
            <bdi dir="ltr">{presetMeta.source}</bdi>
          </p>
        ) : null}
      </details>
    );
  }

  const focusVariable = (symbol: string, controlTestId?: string): void => {
    setActiveSymbol(symbol);
    if (!controlTestId) return;
    const el = document.querySelector<HTMLElement>(`[data-testid="${controlTestId}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.focus({ preventScroll: true });
  };

  const scales = [presetMeta?.lengthScale, presetMeta?.timeScale, presetMeta?.massScale].filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );

  return (
    <details
      className="grav-details model-card"
      data-testid="model-card"
      data-model-family={family.id}
      data-model-lab={lab}
    >
      <summary>
        <span aria-hidden="true">{MODEL_ICON}</span> {t('modelCard.title')}
      </summary>
      <div data-testid="model-card-body">
        {presetMeta?.notesFa || presetMeta?.notesEn ? (
          <p data-testid="model-card-shows">
            <strong>
              {t('modelCard.shows')}
              {UI_COLON}
            </strong>{' '}
            {language === 'fa' ? presetMeta.notesFa : presetMeta.notesEn}
          </p>
        ) : null}
        <p data-testid="model-card-model">
          <strong>
            {t('modelCard.model')}
            {UI_COLON}
          </strong>{' '}
          {loc(family.model)}
        </p>
        <p data-testid="model-card-assumptions">
          <strong>
            {t('modelCard.assumptions')}
            {UI_COLON}
          </strong>{' '}
          {loc(family.assumptions)}
        </p>
        {scales.length > 0 ? (
          <p className="field-description num">
            <bdi dir="ltr">{scales.join(' · ')}</bdi>
          </p>
        ) : null}
        <p data-testid="model-card-limits">
          <strong>
            {t('modelCard.limits')}
            {UI_COLON}
          </strong>{' '}
          {loc(family.limits)}
        </p>
        <p data-testid="model-card-formula">
          <strong>
            {t('modelCard.formula')}
            {UI_COLON}
          </strong>{' '}
          <bdi dir="ltr">{card.formula}</bdi>
        </p>
        <div
          className="model-card__vars"
          role="group"
          aria-label={t('modelCard.variables')}
          data-testid="model-card-vars"
        >
          {card.variables.map((variable) => (
            <button
              key={variable.symbol}
              type="button"
              className={`grav-chip-btn${activeSymbol === variable.symbol ? ' grav-chip-btn--active' : ''}`}
              aria-pressed={activeSymbol === variable.symbol}
              data-testid={`model-card-var-${variable.symbol}`}
              title={t('modelCard.variables')}
              onClick={() => focusVariable(variable.symbol, variable.controlTestId)}
            >
              <bdi dir="ltr">{variable.symbol}</bdi>
              {UI_SEP}
              {loc(variable.label)}
              {UI_SEP}
              <bdi dir="ltr">{variable.unit}</bdi>
            </button>
          ))}
        </div>
        <p data-testid="model-card-validation">
          <strong>
            {t('modelCard.validation')}
            {UI_COLON}
          </strong>{' '}
          {loc(family.validation)}
        </p>
        <p className="field-description">
          <strong>
            {t('modelCard.reference')}
            {UI_COLON}
          </strong>{' '}
          <bdi dir="ltr">{family.validationRef}</bdi>
        </p>
        {presetMeta?.source ? (
          <details className="grav-details">
            <summary>{t('modelCard.source')}</summary>
            <p>{presetMeta.source}</p>
            {presetMeta.epoch ? <p>{presetMeta.epoch}</p> : null}
          </details>
        ) : null}
      </div>
    </details>
  );
}
