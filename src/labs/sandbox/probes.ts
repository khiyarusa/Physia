export interface SandboxProbeSample {
  readonly time: number;
  readonly x: number;
  readonly y: number;
  readonly speed: number;
}

export class SandboxProbeRecorder {
  private samples: SandboxProbeSample[] = [];
  private capacity: number;
  constructor(capacity = 4000) {
    this.capacity = capacity;
  }
  reset(): void {
    this.samples = [];
  }
  record(sample: SandboxProbeSample): void {
    this.samples.push(sample);
    if (this.samples.length > this.capacity) this.samples.shift();
  }
  all(): readonly SandboxProbeSample[] {
    return this.samples;
  }
  downsample(maxPoints: number): readonly SandboxProbeSample[] {
    if (this.samples.length <= maxPoints) return [...this.samples];
    const stride = Math.ceil(this.samples.length / maxPoints);
    return this.samples.filter((_, index) => index % stride === 0);
  }
  toCsv(entityId: string): string {
    const lines = [
      `# Physia sandbox probe scene=export entity=${entityId}`,
      't_s,x_m,y_m,speed_mps',
    ];
    for (const s of this.samples) {
      lines.push(`${s.time.toFixed(6)},${s.x.toFixed(6)},${s.y.toFixed(6)},${s.speed.toFixed(6)}`);
    }
    return lines.join('\n');
  }
}
