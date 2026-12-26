import { useEffect, useId, useRef, useState } from 'react';
import { IconOrbit } from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';

interface LabEntry {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly accent: string;
}

const LABS: readonly LabEntry[] = [
  { id: 'mechanics', labelKey: 'lab.mechanics', accent: 'var(--lab-mechanics)' },
  { id: 'gravity', labelKey: 'lab.gravity', accent: 'var(--lab-gravity)' },
  { id: 'fluids', labelKey: 'lab.fluids', accent: 'var(--lab-fluids)' },
  { id: 'waves', labelKey: 'lab.waves', accent: 'var(--lab-waves)' },
  { id: 'electricity', labelKey: 'lab.electricity', accent: 'var(--lab-electricity)' },
  { id: 'thermo', labelKey: 'lab.thermo', accent: 'var(--lab-thermo)' },
  { id: 'rq', labelKey: 'lab.rq', accent: 'var(--lab-quantum)' },
  { id: 'sandbox', labelKey: 'lab.sandbox', accent: 'var(--lab-sandbox)' },
];

function goToLab(id: string): void {
  if (typeof window === 'undefined') return;
  if (id === 'sandbox') {
    window.location.href = `${window.location.pathname}#/build`;
    return;
  }
  if (id === 'mechanics') {
    window.location.href = `${window.location.pathname}#/play`;
    return;
  }
  const params = new URLSearchParams();
  params.set('lab', id);
  window.location.href = `${window.location.pathname}?${params.toString()}#/play`;
}

/** Breadcrumb-free lab switcher with animated preview cards (stage 22). */
export function LabSwitcher() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    const first = rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus();
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="lab-switcher"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          close();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="icon-btn"
        aria-label={t('nav.labs')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-testid="lab-switcher-button"
        onClick={() => setOpen((value) => !value)}
      >
        <IconOrbit size={19} />
      </button>
      {open ? (
        <div
          id={panelId}
          className="lab-switcher__panel glass"
          role="menu"
          aria-label={t('nav.labs')}
          data-testid="lab-switcher"
        >
          <p className="lab-switcher__title">{t('nav.switchLab')}</p>
          <div className="lab-switcher__grid">
            {LABS.map((lab) => (
              <button
                key={lab.id}
                type="button"
                role="menuitem"
                className="lab-switcher__item"
                style={{ ['--lab-accent' as string]: lab.accent }}
                data-testid={`lab-switcher-${lab.id}`}
                onClick={() => {
                  setOpen(false);
                  goToLab(lab.id);
                }}
              >
                <span className="lab-switcher__preview" aria-hidden="true">
                  <span className="lab-switcher__orb lab-switcher__orb--one" />
                  <span className="lab-switcher__orb lab-switcher__orb--two" />
                </span>
                <span className="lab-switcher__label">{t(lab.labelKey)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
