import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { cx } from './cx';

interface NumericInputProps {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly unit: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly description?: string;
  readonly invalidText?: string;
  readonly error?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly id?: string;
}

const NORMALIZE_DECIMALS = 6;

function formatNumber(value: number): string {
  return Number.isFinite(value) ? String(value) : '';
}

/** Numeric field with a unit suffix, validation and a human error message. */
export function NumericInput({
  label,
  value,
  onChange,
  unit,
  min,
  max,
  step,
  description,
  invalidText,
  error: errorProp,
  disabled = false,
  className,
  id,
}: NumericInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descriptionId = description ? `${inputId}-desc` : undefined;
  const errorId = `${inputId}-error`;
  const [text, setText] = useState(() => formatNumber(value));
  const [error, setError] = useState<string | null>(null);
  const shownError = errorProp ?? error;

  useEffect(() => {
    setText(formatNumber(value));
  }, [value]);

  const validateAndCommit = () => {
    const trimmed = text.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isFinite(parsed)) {
      setError(invalidText ?? null);
      return;
    }
    if ((min !== undefined && parsed < min) || (max !== undefined && parsed > max)) {
      setError(invalidText ?? null);
      return;
    }
    setError(null);
    const rounded = step !== undefined && step > 0 ? Math.round(parsed / step) * step : parsed;
    const normalized = Number(rounded.toFixed(NORMALIZE_DECIMALS));
    setText(formatNumber(normalized));
    if (normalized !== value) {
      onChange(normalized);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      validateAndCommit();
    } else if (event.key === 'Escape') {
      setText(formatNumber(value));
      setError(null);
    }
  };

  return (
    <div className={cx('numeric-field', shownError && 'numeric-field--error', className)}>
      <label htmlFor={inputId} className="field-label">
        {label}
      </label>
      <div className="numeric-field__control">
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          className="numeric-field__input num"
          value={text}
          dir="ltr"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            [descriptionId, error ? errorId : undefined].filter(Boolean).join(' ') || undefined
          }
          onChange={(event) => setText(event.target.value)}
          onBlur={validateAndCommit}
          onKeyDown={onKeyDown}
        />
        <span className="numeric-field__unit" aria-hidden="true">
          {unit}
        </span>
      </div>
      {shownError ? (
        <p id={errorId} className="numeric-field__error" role="alert">
          {shownError}
        </p>
      ) : description ? (
        <p id={descriptionId} className="field-description">
          {description}
        </p>
      ) : null}
    </div>
  );
}
