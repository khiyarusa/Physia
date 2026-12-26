import { createWorkerHandler } from './worker-handler';
import type { WorkerReply, WorkerRequest } from './protocol';

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerReply, transfer?: Transferable[]) => void;
}

const scope = self as unknown as WorkerScope;
const handler = createWorkerHandler(
  (reply, transfer) => {
    scope.postMessage(reply, transfer);
  },
  { awaitWasm: true },
);

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  handler.handleMessage(event.data);
};
