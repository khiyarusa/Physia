import { useEffect, useMemo, useState } from 'react';
import { DATA_CONFIG } from '../../config/data';
import { QUANTITIES, getQuantity, type TargetKind } from '../../data/quantities';
import { Button, Dialog, useDialogLabels } from '../../design/components';
import { useI18n, type TranslationKey } from '../../i18n';
import { useDataStore } from '../../state/data';

interface ProbeDialogProps {
  readonly open: boolean;
  readonly initialQuantityId?: string | null;
  readonly onClose: () => void;
}

function kindLabel(kind: string, t: (key: TranslationKey) => string): string {
  const map: Record<string, TranslationKey> = {
    body: 'data.probe.target',
    'orbit-body': 'data.q.orbitRadius',
    circuit: 'data.q.current',
    system: 'data.q.bodyEnergy',
    field: 'data.q.fieldE',
    fluid: 'data.q.fluidSpeed',
    wave: 'data.q.waveAmplitude',
  };
  const key = map[kind];
  return key ? t(key) : kind;
}

export function ProbeDialog({ open, initialQuantityId, onClose }: ProbeDialogProps) {
  const { t } = useI18n();
  const dialogLabels = useDialogLabels();
  const targets = useDataStore((state) => state.targets);
  const probes = useDataStore((state) => state.probes);
  const addProbe = useDataStore((state) => state.addProbe);
  const [targetId, setTargetId] = useState<string>('');
  const [quantityId, setQuantityId] = useState<string>('body.y');
  const [search, setSearch] = useState('');
  const [label, setLabel] = useState('');
  const [colorToken, setColorToken] = useState<string>(DATA_CONFIG.graph.palette[0]!);
  const [uncertainty, setUncertainty] = useState('');

  useEffect(() => {
    if (!open || !initialQuantityId) return;
    const def = getQuantity(initialQuantityId);
    if (!def) return;
    setQuantityId(def.id);
    setSearch('');
    setLabel('');
    setUncertainty('');
    const target = targets.find((cand) => def.targets.includes(cand.kind as TargetKind));
    if (target) setTargetId(target.id);
  }, [open, initialQuantityId, targets]);

  const selectedTarget = targets.find((target) => target.id === targetId) ?? targets[0] ?? null;
  const targetKind = (selectedTarget?.kind ?? 'body') as TargetKind;

  const availableQuantities = useMemo(() => {
    const matching = QUANTITIES.filter((q) => q.targets.includes(targetKind));
    const query = search.trim().toLowerCase();
    const list = query.length
      ? matching.filter((q) => {
          const label = t(q.labelKey as TranslationKey).toLowerCase();
          return label.includes(query) || q.id.toLowerCase().includes(query);
        })
      : matching;
    return list;
  }, [targetKind, search, t]);

  const selectedQuantity = getQuantity(quantityId) ?? availableQuantities[0] ?? null;
  const effectiveQuantityId = selectedQuantity?.id ?? '';
  const maxed = probes.length >= DATA_CONFIG.quantities.maxProbes;
  const same = probes.filter(
    (p) => p.targetId === (selectedTarget?.id ?? '') && p.quantity === effectiveQuantityId,
  );

  const submit = () => {
    const target = selectedTarget;
    if (!target || !selectedQuantity || maxed) return;
    const parsedUncertainty = uncertainty.trim().length > 0 ? Number(uncertainty) : undefined;
    const added = addProbe({
      targetId: target.id,
      quantity: selectedQuantity.id,
      colorToken,
      ...(label.trim().length > 0 ? { label: label.trim() } : {}),
      ...(parsedUncertainty !== undefined &&
      Number.isFinite(parsedUncertainty) &&
      parsedUncertainty >= 0
        ? { uncertainty: parsedUncertainty }
        : {}),
    });
    if (added) {
      setLabel('');
      setUncertainty('');
      onClose();
    }
  };

  const targetIdResolved = selectedTarget?.id ?? '';
  const quantityResolved =
    availableQuantities.find((q) => q.id === effectiveQuantityId) ?? availableQuantities[0] ?? null;

  return (
    <Dialog open={open} title={t('data.probe.title')} onClose={onClose} {...dialogLabels}>
      <div className="data-dialog" data-testid="probe-dialog">
        <label className="data-field">
          <span>{t('data.probe.target')}</span>
          <select
            value={targetIdResolved}
            onChange={(event) => setTargetId(event.target.value)}
            data-testid="probe-target"
          >
            {targets.length === 0 ? <option value="">—</option> : null}
            {targets.map((target) => (
              <option key={target.id} value={target.id}>
                {target.label} · {kindLabel(target.kind, t)}
              </option>
            ))}
          </select>
        </label>
        <label className="data-field">
          <span>{t('data.probe.quantity')}</span>
          <input
            type="search"
            value={search}
            placeholder={t('data.probe.search')}
            onChange={(event) => setSearch(event.target.value)}
            data-testid="probe-search"
          />
          <select
            value={quantityResolved?.id ?? ''}
            onChange={(event) => setQuantityId(event.target.value)}
            size={Math.min(8, Math.max(3, availableQuantities.length))}
            data-testid="probe-quantity"
          >
            {availableQuantities.map((q) => (
              <option key={q.id} value={q.id}>
                {t(q.labelKey as TranslationKey)} ({q.unit}) · {q.symbol}
              </option>
            ))}
          </select>
        </label>
        {quantityResolved ? (
          <p className="data-formula" data-testid="probe-formula">
            <strong>{t('data.probe.formula')}</strong>{' '}
            {t(quantityResolved.formulaKey as TranslationKey)}
          </p>
        ) : null}
        <label className="data-field">
          <span>{t('data.probe.label')}</span>
          <input
            type="text"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            data-testid="probe-label"
          />
        </label>
        {same.length > 0 && label.trim().length === 0 ? (
          <p className="data-hint">{t('data.probe.duplicate')}</p>
        ) : null}
        <label className="data-field">
          <span>{t('data.probe.uncertainty')}</span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={uncertainty}
            onChange={(event) => setUncertainty(event.target.value)}
            data-testid="probe-uncertainty"
          />
        </label>
        <fieldset className="data-colors">
          <legend>{t('data.probe.color')}</legend>
          <div className="data-colors__row">
            {DATA_CONFIG.graph.palette.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={`data-color${swatch === colorToken ? ' data-color--active' : ''}`}
                style={{ backgroundColor: swatch }}
                aria-label={swatch}
                aria-pressed={swatch === colorToken}
                onClick={() => setColorToken(swatch)}
              />
            ))}
          </div>
        </fieldset>
        {maxed ? (
          <p className="data-error">
            {t('data.probe.max', { max: DATA_CONFIG.quantities.maxProbes })}
          </p>
        ) : null}
        <div className="data-dialog__actions">
          <Button
            variant="primary"
            onClick={submit}
            disabled={maxed || !quantityResolved || !selectedTarget}
            data-testid="probe-confirm"
          >
            {t('data.probe.confirm')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
        <p className="data-hint">{t('data.units.base')}</p>
      </div>
    </Dialog>
  );
}
