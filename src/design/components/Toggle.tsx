import { useId } from 'react';
import { cx } from './cx';

interface ToggleProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
  readonly id?: string;
  readonly className?: string;
}

/** Spring-animated switch with role=switch and visible focus parity. */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
  className,
}: ToggleProps) {
  const generatedId = useId();
  const toggleId = id ?? generatedId;
  const descriptionId = description ? `${toggleId}-desc` : undefined;
  return (
    <div className={cx('toggle-field', className)}>
      <div className="toggle-field__text">
        <label htmlFor={toggleId} className="field-label">
          {label}
        </label>
        {description ? (
          <p id={descriptionId} className="field-description">
            {description}
          </p>
        ) : null}
      </div>
      <button
        id={toggleId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={descriptionId}
        disabled={disabled}
        className={cx('toggle', checked && 'toggle--on')}
        onClick={() => onChange(!checked)}
      >
        <span className="toggle__thumb" aria-hidden="true" />
      </button>
    </div>
  );
}
