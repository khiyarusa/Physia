import { cx } from './cx';
import { Tooltip } from './Tooltip';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  readonly label: string;
  readonly tooltip: string;
  readonly children: ReactNode;
  readonly active?: boolean;
  readonly loading?: boolean;
}

export function IconButton({
  label,
  tooltip,
  children,
  active = false,
  loading = false,
  className,
  type = 'button',
  disabled,
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip content={tooltip}>
      <button
        type={type}
        aria-label={label}
        aria-busy={loading || undefined}
        disabled={disabled || loading}
        className={cx(
          'icon-btn',
          active && 'icon-btn--active',
          loading && 'icon-btn--loading',
          className,
        )}
        {...rest}
      >
        {loading ? <span className="btn__spinner" aria-hidden="true" /> : children}
      </button>
    </Tooltip>
  );
}
