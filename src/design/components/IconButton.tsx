import { cx } from './cx';
import { Tooltip } from './Tooltip';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  readonly label: string;
  readonly tooltip: string;
  readonly children: ReactNode;
  readonly active?: boolean;
}

export function IconButton({
  label,
  tooltip,
  children,
  active = false,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip content={tooltip}>
      <button
        type={type}
        aria-label={label}
        className={cx('icon-btn', active && 'icon-btn--active', className)}
        {...rest}
      >
        {children}
      </button>
    </Tooltip>
  );
}
