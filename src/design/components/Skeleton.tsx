import { cx } from './cx';
import type { HTMLAttributes } from 'react';

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  readonly variant?: 'text' | 'panel' | 'circle';
  readonly lines?: number;
  readonly label?: string;
}

/** Loading skeleton that matches final layout; shimmer collapses under reduced motion. */
const LINE_FULL_PERCENT = 100;
const LINE_STEP_COUNT = 3;
const LINE_STEP_PERCENT = 18;

export function Skeleton({
  variant = 'text',
  lines = 2,
  label,
  className,
  ...rest
}: SkeletonProps) {
  return (
    <div
      className={cx('skeleton', `skeleton--${variant}`, className)}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      {...rest}
    >
      {variant === 'text' ? (
        Array.from({ length: Math.max(1, lines) }, (_, index) => (
          <span
            key={index}
            className="skeleton__line"
            style={{
              width: `${LINE_FULL_PERCENT - (index % LINE_STEP_COUNT) * LINE_STEP_PERCENT}%`,
            }}
          />
        ))
      ) : variant === 'panel' ? (
        <>
          <span className="skeleton__line skeleton__line--title" />
          <span className="skeleton__line" />
          <span className="skeleton__line" style={{ width: '72%' }} />
        </>
      ) : (
        <span className="skeleton__circle" />
      )}
    </div>
  );
}
