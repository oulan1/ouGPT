import type { DeviceKind } from '../types';
import type { VisionWorkerRequest, VisionWorkerResponse } from '../workers/vision.worker';
import type { VramSwapManager } from './vram-manager';

export async function describeImageWithVision(params: {
  blob: Blob;
  question: string;
  deviceKind: DeviceKind;
  vram: VramSwapManager;
  onStatus: (text: string) => void;
}): Promise<string> {
  return params.vram.runWithModule({
    module: 'vision',
    onStatus: params.onStatus,
    restoreLlmAfter: true,
    task: (registerCleanup) =>
      new Promise<string>((resolve, reject) => {
        const worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), {
          type: 'module',
        });
        registerCleanup(() => worker.terminate());

        worker.onmessage = (ev: MessageEvent<VisionWorkerResponse>) => {
          const msg = ev.data;
          if (msg.type === 'progress') {
            params.onStatus(`${msg.status} (${msg.progress}%)`);
          } else if (msg.type === 'result') {
            resolve(msg.text);
          } else if (msg.type === 'error') {
            reject(new Error(msg.message));
          }
        };
        worker.onerror = (err) => {
          reject(new Error(err.message || 'Сбой рабочего потока ouGPT Vision 1'));
        };

        const req: VisionWorkerRequest = {
          type: 'describe',
          imageBlob: params.blob,
          userQuestion: params.question,
          deviceKind: params.deviceKind,
        };
        worker.postMessage(req);
      }),
  });
}
