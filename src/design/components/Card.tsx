import { cx } from './cx';
import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly interactive?: boolean;
  readonly elevated?: boolean;
  readonly accent?: string;
  readonly children: ReactNode;
}

/** Glass surface card with optional hover lift + light sweep. */
export function Card({
  interactive = false,
  elevated = false,
  accent,
  children,
  className,
  style,
  ...rest
}: CardProps) {
  const mergedStyle = accent ? ({ ...style, '--card-accent': accent } as typeof style) : style;
  return (
    <div
      className={cx(
        'card',
        'glass',
        interactive && 'card--interactive',
        elevated && 'card--elevated',
        className,
      )}
      style={mergedStyle}
      {...rest}
    >
      {interactive ? <span className="card__sweep" aria-hidden="true" /> : null}
      <div className="card__content">{children}</div>
    </div>
  );
}
