import { SIM_CONFIG, type ProbeQuantity } from '../config/sim';
import { STATE_STRIDE } from './solvers';
import type { EntityIR } from './ir';

export interface ProbeStream {
  readonly entityId: string;
  readonly quantity: ProbeQuantity;
  readonly values: Float64Array;
  readonly times: Float64Array;
  head: number;
  count: number;
}

export interface ProbeSample {
  readonly time: number;
  readonly values: Readonly<Record<string, number>>;
}

export interface CsvExportResult {
  readonly csv: string;
  readonly decimated: boolean;
  readonly bytes: number;
  readonly note: string | null;
}

function velocityOf(state: Float64Array, base: number): [number, number, number] {
  return [state[base + 7] ?? 0, state[base + 8] ?? 0, state[base + 9] ?? 0];
}

export function computeQuantities(
  entity: EntityIR,
  state: Float64Array,
  base: number,
  gravity: readonly [number, number, number],
  previousVelocity: readonly [number, number, number] | null,
  previousTime: number | null,
  time: number,
): Record<ProbeQuantity, number> {
  const x = state[base] ?? 0;
  const y = state[base + 1] ?? 0;
  const z = state[base + 2] ?? 0;
  const [vx, vy, vz] = velocityOf(state, base);
  const speed = Math.hypot(vx, vy, vz);
  const mass = entity.params.mass ?? 1;
  let estimatedAccel = 0;
  if (previousVelocity && previousTime !== null && time - previousTime > 0) {
    const ax = (vx - previousVelocity[0]) / (time - previousTime);
    const ay = (vy - previousVelocity[1]) / (time - previousTime);
    const az = (vz - previousVelocity[2]) / (time - previousTime);
    estimatedAccel = Math.hypot(ax, ay, az);
  }
  const ke = 0.5 * mass * speed * speed;
  let pe: number;
  if (entity.kind === 'spring-mass') {
    const restX = entity.params.restX ?? 0;
    const k = entity.params.springK ?? 0;
    const dx = x - restX;
    pe = 0.5 * k * dx * dx;
  } else {
    pe = -mass * (gravity[0] * x + gravity[1] * y + gravity[2] * z);
  }
  return {
    x,
    y,
    z,
    speed,
    acceleration: estimatedAccel,
    ke,
    pe,
    energy: ke + pe,
  };
}

export class ProbeManager {
  private readonly streams = new Map<string, ProbeStream>();
  private readonly entities: readonly EntityIR[];
  private readonly previousVelocities = new Map<string, [number, number, number]>();
  private readonly capacity: number;
  private snapshotCapacity: number;

  constructor(entities: readonly EntityIR[]) {
    this.entities = entities;
    const streamCount = Math.max(1, entities.length * 1);
    const byBudget = Math.floor(SIM_CONFIG.probes.budgetBytes / (streamCount * 8 * 2));
    this.capacity = Math.max(1, Math.min(SIM_CONFIG.probes.capacity, byBudget));
    this.snapshotCapacity = this.capacity;
  }

  getCapacity(): number {
    return this.snapshotCapacity;
  }

  configure(
    probeConfig: readonly { readonly entityId: string; readonly quantities: readonly string[] }[],
  ): void {
    this.streams.clear();
    const totalStreams = probeConfig.reduce((sum, item) => sum + item.quantities.length, 0);
    const byBudget = Math.floor(
      SIM_CONFIG.probes.budgetBytes / Math.max(1, totalStreams) / (8 * 2),
    );
    this.snapshotCapacity = Math.max(1, Math.min(SIM_CONFIG.probes.capacity, byBudget));
    for (const probe of probeConfig) {
      for (const quantity of probe.quantities) {
        if (!(SIM_CONFIG.probes.quantities as readonly string[]).includes(quantity)) {
          continue;
        }
        const key = `${probe.entityId}|${quantity}`;
        this.streams.set(key, {
          entityId: probe.entityId,
          quantity: quantity as ProbeQuantity,
          values: new Float64Array(this.snapshotCapacity),
          times: new Float64Array(this.snapshotCapacity),
          head: 0,
          count: 0,
        });
      }
    }
  }

  append(entityId: string, quantity: ProbeQuantity, time: number, value: number): void {
    const stream = this.streams.get(`${entityId}|${quantity}`);
    if (!stream) {
      return;
    }
    stream.values[stream.head] = value;
    stream.times[stream.head] = time;
    stream.head = (stream.head + 1) % this.snapshotCapacity;
    stream.count = Math.min(stream.count + 1, this.snapshotCapacity);
  }

  sampleStep(
    state: Float64Array,
    time: number,
    dt: number,
    gravity: readonly [number, number, number],
  ): void {
    for (let i = 0; i < this.entities.length; i += 1) {
      const entity = this.entities[i];
      if (!entity) {
        continue;
      }
      const hasStreams = [...this.streams.values()].some((s) => s.entityId === entity.id);
      if (!hasStreams) {
        continue;
      }
      const base = i * STATE_STRIDE;
      const [vx, vy, vz] = velocityOf(state, base);
      const previousVelocity = this.previousVelocities.get(entity.id) ?? null;
      const previousTime = previousVelocity ? time - dt : null;
      const values = computeQuantities(
        entity,
        state,
        base,
        gravity,
        previousVelocity,
        previousTime,
        time,
      );
      this.previousVelocities.set(entity.id, [vx, vy, vz]);
      for (const quantity of SIM_CONFIG.probes.quantities) {
        if (this.streams.has(`${entity.id}|${quantity}`)) {
          this.append(entity.id, quantity, time, values[quantity]);
        }
      }
    }
  }

  stream(entityId: string, quantity: ProbeQuantity): ProbeStream | null {
    return this.streams.get(`${entityId}|${quantity}`) ?? null;
  }

  streamKeys(): readonly string[] {
    return [...this.streams.keys()];
  }

  recent(stream: ProbeStream, maxSamples: number): ProbeSample[] {
    const count = Math.min(stream.count, maxSamples);
    const result: ProbeSample[] = [];
    for (let i = count - 1; i >= 0; i -= 1) {
      const index = (stream.head - 1 - i + this.snapshotCapacity * 2) % this.snapshotCapacity;
      result.push({
        time: stream.times[index] ?? 0,
        values: { [stream.quantity]: stream.values[index] ?? 0 },
      });
    }
    return result;
  }

  getState(): { readonly keys: readonly string[] } {
    return { keys: this.streamKeys() };
  }

  memoryBytes(): number {
    let bytes = 0;
    for (const stream of this.streams.values()) {
      bytes += stream.values.byteLength + stream.times.byteLength;
    }
    return bytes;
  }
}

export function decimateMinMax(
  values: Float64Array,
  count: number,
  head: number,
  capacity: number,
  width: number,
): { readonly min: number; readonly max: number }[] {
  if (count <= 0 || width <= 0) {
    return [];
  }
  const buckets = Math.max(1, Math.min(width, count));
  const result: { min: number; max: number }[] = [];
  const start = count < capacity ? 0 : head;
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const from = Math.floor((bucket * count) / buckets);
    const to = Math.floor(((bucket + 1) * count) / buckets);
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let sample = from; sample < to; sample += 1) {
      const index = (start + sample) % capacity;
      const value = values[index] ?? 0;
      if (value < min) {
        min = value;
      }
      if (value > max) {
        max = value;
      }
    }
    result.push({ min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 0 });
  }
  return result;
}

export function exportCsv(
  probes: ProbeManager,
  sceneName: string,
  dt: number,
  integrator: string,
  seed: number,
  maxBytes = SIM_CONFIG.probes.csvMaxBytes,
): CsvExportResult {
  const keys = [...probes.streamKeys()].sort();
  let decimated = false;
  let stride = 1;
  const header =
    `# Physia simulation export\n# scene: ${sceneName}\n# dt_s: ${dt}\n# integrator: ${integrator}\n# seed: ${seed}\n# units: SI\n` +
    't_s,entity_id,quantity,value\n';

  const build = (step: number): CsvExportResult => {
    const lines: string[] = [header];
    let bytes = new TextEncoder().encode(header).length;
    for (const key of keys) {
      const [entityId, quantity] = key.split('|');
      if (!entityId || !quantity) {
        continue;
      }
      const stream = probes.stream(entityId, quantity as ProbeQuantity);
      if (!stream) {
        continue;
      }
      const capacity = probes.getCapacity();
      const count = stream.count;
      const startIndex = count < capacity ? 0 : stream.head;
      for (let i = 0; i < count; i += step) {
        const index = (startIndex + i) % capacity;
        const t = stream.times[index] ?? 0;
        const value = stream.values[index] ?? 0;
        const line = `${t},${entityId},${quantity},${value}\n`;
        bytes += line.length;
        lines.push(line);
      }
    }
    const note = decimated
      ? `decimated by stride ${step} to fit ${maxBytes} bytes; full data remains in probe rings`
      : null;
    return { csv: lines.join(''), decimated, bytes, note };
  };

  let result = build(stride);
  while (result.bytes > maxBytes && stride < 1000) {
    decimated = true;
    stride *= 2;
    result = build(stride);
  }
  return result;
}
