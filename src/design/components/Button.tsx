import { cx } from './cx';
import { Tooltip } from './Tooltip';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly tooltip?: string;
  readonly icon?: ReactNode;
  readonly children: ReactNode;
}

export function Button({
  variant = 'secondary',
  tooltip,
  icon,
  children,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  const button = (
    <button type={type} className={cx('btn', `btn--${variant}`, className)} {...rest}>
      {icon ? <span className="btn__icon">{icon}</span> : null}
      <span>{children}</span>
    </button>
  );
  return tooltip ? <Tooltip content={tooltip}>{button}</Tooltip> : button;
}
