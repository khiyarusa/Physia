import type { RendererHandle } from '../render/types';
import type { SimulationClient } from '../sim/client';

type Listener = () => void;

let activeClient: SimulationClient | null = null;
let activeRenderer: RendererHandle | null = null;
const listeners = new Set<Listener>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setActiveClient(client: SimulationClient | null): void {
  if (activeClient === client) return;
  activeClient = client;
  notify();
}

export function getActiveClient(): SimulationClient | null {
  return activeClient;
}

export function clearActiveClient(client: SimulationClient): void {
  if (activeClient === client) {
    activeClient = null;
    notify();
  }
}

export function setActiveRenderer(renderer: RendererHandle | null): void {
  if (activeRenderer === renderer) return;
  activeRenderer = renderer;
  notify();
}

export function getActiveRenderer(): RendererHandle | null {
  return activeRenderer;
}

export function clearActiveRenderer(renderer: RendererHandle): void {
  if (activeRenderer === renderer) {
    activeRenderer = null;
    notify();
  }
}

export function subscribeActiveLab(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
