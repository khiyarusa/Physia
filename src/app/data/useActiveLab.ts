import { useEffect, useState } from 'react';
import { getActiveClient, getActiveRenderer, subscribeActiveLab } from '../../state/active-lab';
import type { RendererHandle } from '../../render/types';
import type { SimulationClient } from '../../sim/client';

export function useActiveLab(): {
  readonly client: SimulationClient | null;
  readonly renderer: RendererHandle | null;
} {
  const [state, setState] = useState<{
    client: SimulationClient | null;
    renderer: RendererHandle | null;
  }>(() => ({ client: getActiveClient(), renderer: getActiveRenderer() }));
  useEffect(() => {
    const update = () =>
      setState((prev) => {
        const next = { client: getActiveClient(), renderer: getActiveRenderer() };
        return prev.client === next.client && prev.renderer === next.renderer ? prev : next;
      });
    update();
    return subscribeActiveLab(update);
  }, []);
  return state;
}
