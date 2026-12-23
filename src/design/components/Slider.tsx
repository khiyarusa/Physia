import { useId } from 'react';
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
  return (
    <div className={cx('slider-field', className)}>
      <div className="slider-field__header">
        <label htmlFor={id} className="field-label">
          {label}
        </label>
        <output htmlFor={id} className="slider-field__value num">
          {valueText}
        </output>
      </div>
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
      {description ? (
        <p id={descriptionId} className="field-description">
          {description}
        </p>
      ) : null}
    </div>
  );
}
