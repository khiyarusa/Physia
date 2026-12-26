import { cx } from './cx';
import { Tooltip } from './Tooltip';
import type { CSSProperties, KeyboardEvent } from 'react';

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly tooltip?: string;
}

interface SegmentedControlProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly SegmentedOption<T>[];
  readonly onChange: (value: T) => void;
  readonly className?: string;
  readonly wrap?: boolean;
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  wrap = false,
}: SegmentedControlProps<T>) {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = options.findIndex((option) => option.value === value);
    if (currentIndex < 0) {
      return;
    }
    let delta = 0;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      delta = 1;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      delta = -1;
    }
    if (delta !== 0) {
      event.preventDefault();
      const nextIndex = (currentIndex + delta + options.length) % options.length;
      const next = options[nextIndex];
      if (next) {
        onChange(next.value);
      }
    }
  };
  const style = {
    '--seg-index': String(selectedIndex),
    '--seg-count': String(Math.max(1, options.length)),
  } as CSSProperties;

  return (
    <div
      className={cx('segmented', wrap && 'segmented--wrap', className)}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      style={style}
    >
      <span className="segmented__thumb" aria-hidden="true" />
      {options.map((option) => {
        const selected = option.value === value;
        const button = (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className={cx('segmented__option', selected && 'segmented__option--selected')}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
        return option.tooltip ? (
          <Tooltip key={option.value} content={option.tooltip}>
            {button}
          </Tooltip>
        ) : (
          button
        );
      })}
    </div>
  );
}
