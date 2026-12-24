type NumberFn = (
  value: number,
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number },
) => string;
type TranslateFn = (key: never, params?: Record<string, string | number>) => string;

export interface Formatters {
  readonly time: (seconds: number) => string;
  readonly distance: (metres: number) => string;
  readonly speed: (mps: number) => string;
  readonly mass: (kg: number) => string;
  readonly energy: (jPerKg: number) => string;
  readonly lengthSmall: (m: number) => string;
}

const YEAR = 31_557_600;
const DAY = 86_400;
const HOUR = 3600;

export function makeFormatters(
  number: NumberFn,
  t: TranslateFn,
  language: 'fa' | 'en',
): Formatters {
  const unit = (key: string) => (t as unknown as (k: string) => string)(key);
  const sec = unit('grav.units.sec');
  const min = unit('grav.units.min');
  const hr = unit('grav.units.hr');
  const day = unit('grav.units.day');
  const yr = unit('grav.units.yr');
  const km = unit('grav.units.km');
  const m = unit('grav.units.m');
  const kg = unit('grav.units.kg');
  const msun = unit('grav.units.Msun');
  const mearth = unit('grav.units.Mearth');
  const jkg = unit('grav.units.J_kg');
  const time = (seconds: number): string => {
    if (!Number.isFinite(seconds)) return '—';
    const a = Math.abs(seconds);
    if (a >= 0.5 * YEAR) return `${number(seconds / YEAR, { maximumFractionDigits: 2 })} ${yr}`;
    if (a >= 1.5 * DAY) return `${number(seconds / DAY, { maximumFractionDigits: 2 })} ${day}`;
    if (a >= 1.5 * HOUR) return `${number(seconds / HOUR, { maximumFractionDigits: 2 })} ${hr}`;
    if (a >= 90) return `${number(seconds / 60, { maximumFractionDigits: 2 })} ${min}`;
    return `${number(seconds, { maximumFractionDigits: 2 })} ${sec}`;
  };
  const distance = (metres: number): string => {
    if (!Number.isFinite(metres)) return '—';
    const a = Math.abs(metres);
    if (a >= 0.2 * 149_597_870_700)
      return `${number(metres / 149_597_870_700, { maximumFractionDigits: 2 })} AU`;
    if (a >= 1000)
      return `${number(metres / 1000, { maximumFractionDigits: a >= 1e9 ? 0 : 2 })} ${km}`;
    return `${number(metres, { maximumFractionDigits: 2 })} ${m}`;
  };
  const lengthSmall = (metres: number): string => {
    if (!Number.isFinite(metres)) return '—';
    const a = Math.abs(metres);
    if (a >= 0.2 * 149_597_870_700)
      return `${number(metres / 149_597_870_700, { maximumFractionDigits: 3 })} AU`;
    if (a >= 1000) return `${number(metres / 1000, { maximumFractionDigits: 3 })} ${km}`;
    return `${number(metres, { maximumFractionDigits: 2 })} ${m}`;
  };
  const speed = (mps: number): string => {
    if (!Number.isFinite(mps)) return '—';
    const a = Math.abs(mps);
    if (a >= 1000) return `${number(mps / 1000, { maximumFractionDigits: 2 })} km/s`;
    return `${number(mps, { maximumFractionDigits: 2 })} m/s`;
  };
  const mass = (kgVal: number): string => {
    if (!Number.isFinite(kgVal)) return '—';
    if (kgVal >= 0.01 * 1.98847e30)
      return `${number(kgVal / 1.98847e30, { maximumFractionDigits: 3 })} ${msun}`;
    if (kgVal >= 0.01 * 5.9722e24)
      return `${number(kgVal / 5.9722e24, { maximumFractionDigits: 3 })} ${mearth}`;
    return `${number(kgVal, { maximumFractionDigits: 3 })} ${kg}`;
  };
  const energy = (jPerKg: number): string => {
    if (!Number.isFinite(jPerKg)) return '—';
    const a = Math.abs(jPerKg);
    if (a !== 0 && a < 0.001)
      return `${number(jPerKg * 1000, { maximumFractionDigits: 3 })}×10⁻³ ${jkg}`;
    return `${number(jPerKg, { maximumFractionDigits: 3 })} ${jkg}`;
  };
  void language;
  return { time, distance, speed, mass, energy, lengthSmall };
}

export function formatExponent(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const exp = Math.floor(Math.log10(Math.abs(value)));
  const mant = value / 10 ** exp;
  return `${mant.toFixed(2)}e${exp}`;
}
