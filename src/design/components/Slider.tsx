import { useId, type CSSProperties } from 'react';
import { cx } from './cx';

interface SliderProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly valueText: string;
  readonly description?: string;
  readonly onChange: (value: number) => void;
  readonly className?: string;
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  valueText,
  description,
  onChange,
  className,
}: SliderProps) {
  const id = useId();
  const descriptionId = description ? `${id}-desc` : undefined;
  const range = max - min;
  const ratio = range > 0 ? Math.min(1, Math.max(0, (value - min) / range)) : 0;
  const PERCENT = 100;
  const PERCENT_DECIMALS = 2;
  const percent = `${(ratio * PERCENT).toFixed(PERCENT_DECIMALS)}%`;
  const style = { '--slider-percent': percent } as CSSProperties;
  return (
    <div className={cx('slider-field', className)} style={style}>
      <div className="slider-field__header">
        <label htmlFor={id} className="field-label">
          {label}
        </label>
        <output htmlFor={id} className="slider-field__value num">
          {valueText}
        </output>
      </div>
      <div className="slider-field__track-wrap">
        <input
          id={id}
          type="range"
          className="slider-field__input"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={valueText}
          aria-describedby={descriptionId}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className="slider-field__bubble num" aria-hidden="true">
          {valueText}
        </span>
      </div>
      {description ? (
        <p id={descriptionId} className="field-description">
          {description}
        </p>
      ) : null}
    </div>
  );
}
