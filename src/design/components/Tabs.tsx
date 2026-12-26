import { cx } from './cx';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

export interface TabOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: ReactNode;
}

interface TabsProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly TabOption<T>[];
  readonly onChange: (value: T) => void;
  readonly className?: string;
}

function isRtl(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
}

/** Keyboard-navigable tabs with a gliding underline (transform-only). */
export function Tabs<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: TabsProps<T>) {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = options.findIndex((option) => option.value === value);
    if (currentIndex < 0) return;
    let delta = 0;
    const rtl = isRtl();
    if (event.key === 'ArrowRight') delta = rtl ? -1 : 1;
    else if (event.key === 'ArrowLeft') delta = rtl ? 1 : -1;
    else if (event.key === 'Home') delta = -currentIndex;
    else if (event.key === 'End') delta = options.length - 1 - currentIndex;
    if (delta !== 0) {
      event.preventDefault();
      const nextIndex = (currentIndex + delta + options.length) % options.length;
      const next = options[nextIndex];
      if (next) onChange(next.value);
    }
  };
  const style = {
    '--tab-index': String(selectedIndex),
    '--tab-count': String(Math.max(1, options.length)),
  } as CSSProperties;

  return (
    <div
      className={cx('tabs', className)}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      style={style}
    >
      <span className="tabs__underline" aria-hidden="true" />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={cx('tabs__tab', selected && 'tabs__tab--selected')}
            onClick={() => onChange(option.value)}
          >
            {option.icon ? (
              <span className="tabs__icon" aria-hidden="true">
                {option.icon}
              </span>
            ) : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
