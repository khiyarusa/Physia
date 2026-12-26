import { cx } from './cx';

interface ValueTickerProps {
  readonly value: string;
  readonly className?: string;
  readonly label?: string;
}

/**
 * Visual-only readout flip. The true value is rendered immediately and exposed
 * to assistive tech; the animation never shows intermediate physics values.
 */
export function ValueTicker({ value, className, label }: ValueTickerProps) {
  return (
    <span className={cx('value-ticker', className)} aria-label={label}>
      <span key={value} className="value-ticker__visual num" aria-hidden="true">
        {value}
      </span>
      <span className="sr-only">{value}</span>
    </span>
  );
}
