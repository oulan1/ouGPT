import type { DeviceKind } from '../types';
import type { VisionWorkerRequest, VisionWorkerResponse } from '../workers/vision.worker';
import type { VramSwapManager } from './vram-manager';

export async function describeImagesWithVision(params: {
  items: Array<{ id: string; blob: Blob }>;
  question: string;
  deviceKind: DeviceKind;
  visionModelId?: string;
  hasShaderF16?: boolean;
  vram: VramSwapManager;
  onStatus: (text: string) => void;
  signal?: AbortSignal;
}): Promise<Record<string, string>> {
  if (params.items.length === 0) return {};
  return params.vram.runWithModule({
    module: 'vision',
    onStatus: params.onStatus,
    restoreLlmAfter: true,
    signal: params.signal,
    task: (registerCleanup) =>
      new Promise<Record<string, string>>((resolve, reject) => {
        const worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), {
          type: 'module',
        });
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          worker.terminate();
          reject(new DOMException('Анализ изображений остановлен.', 'AbortError'));
        };
        if (params.signal?.aborted) {
          onAbort();
          return;
        }
        params.signal?.addEventListener('abort', onAbort, { once: true });
        registerCleanup(() => {
          params.signal?.removeEventListener('abort', onAbort);
          worker.terminate();
        });

        worker.onmessage = (ev: MessageEvent<VisionWorkerResponse>) => {
          if (settled) return;
          const msg = ev.data;
          if (msg.type === 'progress') {
            params.onStatus(`${msg.status} (${msg.progress}%)`);
          } else if (msg.type === 'result') {
            settled = true;
            params.signal?.removeEventListener('abort', onAbort);
            resolve(msg.descriptions);
          } else if (msg.type === 'error') {
            settled = true;
            params.signal?.removeEventListener('abort', onAbort);
            reject(new Error(msg.message));
          }
        };
        worker.onerror = (err) => {
          if (settled) return;
          settled = true;
          params.signal?.removeEventListener('abort', onAbort);
          reject(new Error(err.message || 'Сбой рабочего потока ouGPT Vision 1'));
        };

        const req: VisionWorkerRequest = {
          type: 'describe',
          items: params.items.map((it) => ({ id: it.id, imageBlob: it.blob })),
          userQuestion: params.question,
          deviceKind: params.deviceKind,
          visionModelId: params.visionModelId,
          hasShaderF16: params.hasShaderF16,
        };
        worker.postMessage(req);
      }),
  });
}
