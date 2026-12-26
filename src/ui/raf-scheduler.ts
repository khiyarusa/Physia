/**
 * Single shared requestAnimationFrame scheduler for UI motion (stage 21).
 * All animated UI hooks subscribe here; when no subscriber is active the
 * scheduler cancels its frame request so idle UI performs zero rAF work.
 */
export type FrameCallback = (now: number) => void;

const callbacks = new Set<FrameCallback>();
let rafId: number | null = null;
let framesScheduled = 0;

function hasRaf(): boolean {
  return typeof requestAnimationFrame === 'function';
}

function schedule(): void {
  if (rafId === null && callbacks.size > 0 && hasRaf()) {
    rafId = requestAnimationFrame(tick);
  }
}

function tick(now: number): void {
  rafId = null;
  framesScheduled += 1;
  const snapshot = Array.from(callbacks);
  for (const callback of snapshot) {
    if (callbacks.has(callback)) {
      callback(now);
    }
  }
  if (callbacks.size > 0) {
    schedule();
  }
}

/** Subscribe to the shared frame loop; returns an unsubscribe function. */
export function addFrameCallback(callback: FrameCallback): () => void {
  callbacks.add(callback);
  schedule();
  return () => {
    callbacks.delete(callback);
    if (callbacks.size === 0 && rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}

/** Number of active UI animation subscribers (0 when idle). */
export function activeFrameSubscribers(): number {
  return callbacks.size;
}

/** Number of shared scheduler frames driven so far (diagnostics/tests). */
export function schedulerFrameCount(): number {
  return framesScheduled;
}
