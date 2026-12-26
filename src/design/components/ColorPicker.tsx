import { useId } from 'react';
import { cx } from './cx';
import { IconCheck } from './Icons';

export interface ColorSwatch {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
}

interface ColorPickerProps {
  readonly label: string;
  readonly value: string;
  readonly palette: readonly ColorSwatch[];
  readonly onChange: (hex: string) => void;
  readonly customLabel?: string;
  readonly className?: string;
  readonly allowCustom?: boolean;
}

function normalizeHex(value: string): string {
  return value.trim().toLowerCase();
}

/** Swatch grid with a custom color input; values are validated 6-digit hex. */
export function ColorPicker({
  label,
  value,
  palette,
  onChange,
  customLabel,
  className,
  allowCustom = true,
}: ColorPickerProps) {
  const inputId = useId();
  const current = normalizeHex(value);
  const inPalette = palette.some((swatch) => normalizeHex(swatch.hex) === current);
  return (
    <div className={cx('color-picker', className)}>
      <div className="color-picker__grid" role="group" aria-label={label}>
        {palette.map((swatch) => {
          const selected = normalizeHex(swatch.hex) === current;
          return (
            <button
              key={swatch.id}
              type="button"
              className={cx('color-picker__swatch', selected && 'color-picker__swatch--selected')}
              style={{ backgroundColor: swatch.hex }}
              aria-label={swatch.label}
              aria-pressed={selected}
              onClick={() => onChange(swatch.hex)}
            >
              {selected ? <IconCheck size={14} /> : null}
            </button>
          );
        })}
      </div>
      {allowCustom ? (
        <label htmlFor={inputId} className="color-picker__custom">
          <input
            id={inputId}
            type="color"
            className="color-picker__input"
            value={
              inPalette
                ? current
                : /^#[0-9a-f]{6}$/.test(current)
                  ? current
                  : (palette[0]?.hex ?? current)
            }
            aria-label={customLabel ?? label}
            onChange={(event) => onChange(event.target.value)}
          />
          <span className="color-picker__custom-text num" dir="ltr">
            {current}
          </span>
        </label>
      ) : null}
    </div>
  );
}
