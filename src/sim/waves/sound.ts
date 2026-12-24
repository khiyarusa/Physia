import { WAVES_CONFIG } from '../../config/waves';

export type Waveform = 'sine' | 'square' | 'sawtooth';

export function speedOfSoundAir(
  temperatureC: number = WAVES_CONFIG.sound.temperatureDefaultC,
): number {
  return WAVES_CONFIG.sound.speedAt0CMps + WAVES_CONFIG.sound.temperatureCoeff * temperatureC;
}

export function dopplerFrequency(
  sourceHz: number,
  soundSpeedMps: number,
  sourceSpeedMps: number,
  observerSpeedMps: number,
): {
  readonly observedHz: number;
  readonly shock: boolean;
  readonly machAngleRad: number | null;
  readonly nonFinite: boolean;
  readonly ratio: number;
} {
  const v = soundSpeedMps;
  if (!(v > 0) || !(sourceHz > 0)) {
    return {
      observedHz: 0,
      shock: false,
      machAngleRad: null,
      nonFinite: !Number.isFinite(sourceHz + v),
      ratio: 0,
    };
  }
  // positive sourceSpeed = approaching observer; positive observerSpeed = toward source
  const approaching = sourceSpeedMps >= 0;
  const shock = Math.abs(sourceSpeedMps) >= v;
  const machAngleRad =
    shock && Math.abs(sourceSpeedMps) > v
      ? Math.asin(Math.min(1, v / Math.abs(sourceSpeedMps)))
      : shock
        ? Math.PI / 2
        : null;
  if (shock) {
    // Do not generate negative/exploding audio; cap ratio at compressed shock frequency
    return {
      observedHz: sourceHz * 1.15,
      shock: true,
      machAngleRad,
      nonFinite: false,
      ratio: 1.15,
    };
  }
  const numerator = v + (observerSpeedMps >= 0 ? observerSpeedMps : observerSpeedMps);
  const denomSrc = approaching ? v - sourceSpeedMps : v - sourceSpeedMps;
  let observed = sourceHz * (numerator / Math.max(1e-6, denomSrc));
  if (!Number.isFinite(observed) || observed < 0) observed = 0;
  observed = Math.min(observed, WAVES_CONFIG.sound.maxBoostFrequencyHz);
  return {
    observedHz: observed,
    shock: false,
    machAngleRad: null,
    nonFinite: !Number.isFinite(observed),
    ratio: observed / sourceHz,
  };
}

export function beatFrequency(f1: number, f2: number): number {
  return Math.abs(f1 - f2);
}

export function beatEnvelope(t: number, f1: number, f2: number): number {
  const fBeat = Math.abs(f2 - f1);
  return Math.cos(Math.PI * fBeat * t);
}

export function resonanceFrequency(
  lengthM: number,
  soundSpeedMps: number,
  type: 'closed' | 'open' = 'closed',
  mode = 1,
): number {
  const odd = 2 * mode - 1;
  return type === 'closed'
    ? (odd * soundSpeedMps) / (4 * Math.max(1e-6, lengthM))
    : (mode * soundSpeedMps) / (2 * Math.max(1e-6, lengthM));
}

export function resonanceLength(
  frequencyHz: number,
  soundSpeedMps: number,
  type: 'closed' | 'open' = 'closed',
  mode = 1,
): number {
  const odd = 2 * mode - 1;
  return type === 'closed'
    ? (odd * soundSpeedMps) / (4 * Math.max(1e-6, frequencyHz))
    : (mode * soundSpeedMps) / (2 * Math.max(1e-6, frequencyHz));
}

export function waveformSamples(
  frequencyHz: number,
  waveform: Waveform,
  sampleRate = WAVES_CONFIG.soundDefaults.sampleRate,
  count = WAVES_CONFIG.soundDefaults.waveformSamples,
  phaseOffset = 0,
): Float32Array {
  const out = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const ph = (2 * Math.PI * frequencyHz * i) / sampleRate + phaseOffset;
    const s = Math.sin(ph);
    let v = s;
    if (waveform === 'square') v = s >= 0 ? 1 : -1;
    else if (waveform === 'sawtooth') v = 2 * ((ph / (2 * Math.PI)) % 1) - 1;
    out[i] = v;
  }
  return out;
}

export function spectrumMagnitude(
  samples: Float32Array,
  bins = WAVES_CONFIG.soundDefaults.spectrumBins,
): Float32Array {
  const out = new Float32Array(bins);
  const n = samples.length;
  for (let b = 0; b < bins; b += 1) {
    const freqBin = (b + 1) / bins;
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i += 1) {
      const ph = 2 * Math.PI * freqBin * (i / n);
      const v = samples[i] ?? 0;
      re += v * Math.cos(ph);
      im -= v * Math.sin(ph);
    }
    out[b] = Math.sqrt(re * re + im * im) / n;
  }
  return out;
}

export interface SoundOptions {
  readonly mode?: 'tone' | 'doppler' | 'resonance' | 'beats';
  readonly frequencyHz?: number;
  readonly secondFrequencyHz?: number;
  readonly waveform?: Waveform;
  readonly temperatureC?: number;
  readonly sourceSpeedMps?: number;
  readonly observerSpeedMps?: number;
  readonly sourceX?: number;
  readonly observerX?: number;
  readonly autoMove?: boolean;
  readonly tubeLengthM?: number;
  readonly tubeType?: 'closed' | 'open';
}

export interface SoundDiagnostics {
  readonly mode: 'tone' | 'doppler' | 'resonance' | 'beats';
  readonly timeSec: number;
  readonly frequencyHz: number;
  readonly observedHz: number;
  readonly beatHz: number;
  readonly soundSpeedMps: number;
  readonly sourceSpeedMps: number;
  readonly effectiveSourceSpeedMps: number;
  readonly observerSpeedMps: number;
  readonly shock: boolean;
  readonly machAngleRad: number | null;
  readonly sourceX: number;
  readonly observerX: number;
  readonly tubeLengthM: number;
  readonly resonanceLengthM: number;
  readonly resonanceGain: number;
  readonly waveformSamples: Float32Array;
  readonly spectrum: Float32Array;
  readonly wavefronts: readonly { readonly x: number; readonly radius: number }[];
  readonly waveform: Waveform;
  readonly nonFinite: boolean;
}

export class SoundSystem {
  readonly mode: 'tone' | 'doppler' | 'resonance' | 'beats';
  frequencyHz: number;
  secondFrequencyHz: number;
  waveform: Waveform;
  temperatureC: number;
  sourceSpeedMps: number;
  observerSpeedMps: number;
  sourceX: number;
  observerX: number;
  autoMove: boolean;
  tubeLengthM: number;
  tubeType: 'closed' | 'open';
  timeSec = 0;
  nonFinite = false;
  private wavefronts: { x: number; radius: number }[] = [];

  constructor(options?: SoundOptions) {
    this.mode = options?.mode ?? 'tone';
    this.frequencyHz = options?.frequencyHz ?? 440;
    this.secondFrequencyHz = options?.secondFrequencyHz ?? 444;
    this.waveform = options?.waveform ?? 'sine';
    this.temperatureC = options?.temperatureC ?? WAVES_CONFIG.sound.temperatureDefaultC;
    this.sourceSpeedMps = options?.sourceSpeedMps ?? 0;
    this.observerSpeedMps = options?.observerSpeedMps ?? 0;
    this.sourceX = options?.sourceX ?? 0.2;
    this.observerX = options?.observerX ?? 0.8;
    this.autoMove = options?.autoMove ?? false;
    this.tubeLengthM =
      options?.tubeLengthM ??
      resonanceLength(this.frequencyHz, speedOfSoundAir(this.temperatureC), 'closed', 1);
    this.tubeType = options?.tubeType ?? 'closed';
    if (this.mode === 'doppler') {
      this.sourceSpeedMps =
        options?.sourceSpeedMps ?? WAVES_CONFIG.soundDefaults.defaultSourceSpeedMps;
      this.wavefronts.push({ x: this.sourceX, radius: 0 });
    }
  }

  step(dt: number): SoundDiagnostics {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 120;
    this.timeSec += safeDt;
    if (this.autoMove && this.mode === 'doppler') {
      const v = this.sourceSpeedMps;
      this.sourceX += v * safeDt;
      if (this.sourceX > 1.15) this.sourceX = -0.15;
      this.wavefronts.push({ x: this.sourceX, radius: 0 });
      for (const w of this.wavefronts)
        w.radius += speedOfSoundAir(this.temperatureC) * safeDt * 0.5;
      if (this.wavefronts.length > WAVES_CONFIG.render.wavefrontHistoryMax) this.wavefronts.shift();
    }
    const d = this.diagnostics();
    if (d.nonFinite) this.nonFinite = true;
    return d;
  }

  setFrequency(hz: number): void {
    this.frequencyHz = Math.max(1, hz);
  }

  diagnostics(): SoundDiagnostics {
    const v = speedOfSoundAir(this.temperatureC);
    // Pass-by mode: radial sign flips as the moving source crosses the observer.
    const effectiveSourceSpeedMps =
      this.mode === 'doppler' && this.autoMove
        ? Math.abs(this.sourceSpeedMps) * (this.sourceX <= this.observerX ? 1 : -1)
        : this.sourceSpeedMps;
    const dop = dopplerFrequency(
      this.frequencyHz,
      v,
      effectiveSourceSpeedMps,
      this.observerSpeedMps,
    );
    const beatHz = beatFrequency(this.frequencyHz, this.secondFrequencyHz);
    const resLength = resonanceLength(this.frequencyHz, v, this.tubeType, 1);
    // resonance gain: Lorentzian peak around resonance length (Q~25)
    const q = 25;
    const ratio = this.tubeLengthM / Math.max(1e-9, resLength);
    const gain = 1 / Math.sqrt(1 + (2 * q * (ratio - 1)) ** 2);
    const sr = WAVES_CONFIG.soundDefaults.sampleRate;
    const waveFreq =
      this.mode === 'doppler' ? (dop.shock ? this.frequencyHz : dop.observedHz) : this.frequencyHz;
    const phase = (2 * Math.PI * waveFreq * this.timeSec) % (2 * Math.PI);
    const samples =
      this.mode === 'beats'
        ? Float32Array.from(
            waveformSamples(
              this.frequencyHz,
              this.waveform,
              sr,
              WAVES_CONFIG.soundDefaults.waveformSamples,
              phase,
            ),
          ).map(
            (_, i) =>
              0.5 *
              (Math.sin((2 * Math.PI * this.frequencyHz * i) / sr + phase) +
                Math.sin((2 * Math.PI * this.secondFrequencyHz * i) / sr + phase)),
          )
        : waveformSamples(
            waveFreq,
            this.waveform,
            sr,
            WAVES_CONFIG.soundDefaults.waveformSamples,
            phase,
          );
    const spectrum = spectrumMagnitude(samples, WAVES_CONFIG.soundDefaults.spectrumBins);
    return {
      mode: this.mode,
      timeSec: this.timeSec,
      frequencyHz: this.frequencyHz,
      observedHz: this.mode === 'doppler' ? dop.observedHz : this.frequencyHz,
      beatHz,
      soundSpeedMps: v,
      sourceSpeedMps: this.sourceSpeedMps,
      effectiveSourceSpeedMps,
      observerSpeedMps: this.observerSpeedMps,
      shock: dop.shock,
      machAngleRad: dop.machAngleRad,
      sourceX: this.sourceX,
      observerX: this.observerX,
      tubeLengthM: this.tubeLengthM,
      resonanceLengthM: resLength,
      resonanceGain: gain,
      waveformSamples: samples,
      spectrum,
      wavefronts: this.wavefronts.map((w) => ({ x: w.x, radius: w.radius })),
      waveform: this.waveform,
      nonFinite: dop.nonFinite || !Number.isFinite(v),
    };
  }

  hash(): string {
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = 0xffffffffffffffffn;
    const mix = (v: number): void => {
      const q = Number.isFinite(v) ? Math.round(v * 1e4) : 0;
      h ^= BigInt.asUintN(64, BigInt(q));
      h = (h * prime) & mask;
    };
    mix(this.timeSec);
    mix(this.sourceX);
    mix(this.frequencyHz);
    return h.toString(16).padStart(16, '0');
  }

  snapshot(): Uint8Array {
    const buf = new Float64Array(4 + this.wavefronts.length * 2);
    buf[0] = this.timeSec;
    buf[1] = this.sourceX;
    buf[2] = this.frequencyHz;
    buf[3] = this.wavefronts.length;
    this.wavefronts.forEach((w, i) => {
      buf[4 + i * 2] = w.x;
      buf[5 + i * 2] = w.radius;
    });
    const bytes = new Uint8Array(1 + buf.byteLength);
    bytes[0] = 10;
    bytes.set(new Uint8Array(buf.buffer), 1);
    return bytes;
  }

  restore(bytes: Uint8Array): void {
    if (bytes.length < 1 + 32) return;
    const buf = new Float64Array(
      bytes.buffer.slice(bytes.byteOffset + 1, bytes.byteOffset + bytes.byteLength),
    );
    this.timeSec = buf[0] ?? 0;
    this.sourceX = buf[1] ?? this.sourceX;
    this.frequencyHz = buf[2] ?? this.frequencyHz;
    const count = Math.round(buf[3] ?? 0);
    this.wavefronts = [];
    for (let i = 0; i < count; i += 1)
      this.wavefronts.push({ x: buf[4 + i * 2] ?? 0, radius: buf[5 + i * 2] ?? 0 });
  }
}
