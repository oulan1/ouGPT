import type { GeneratedMedia, TextModelVariant } from '../types';
import type { ImageWorkerRequest, ImageWorkerResponse } from '../workers/image.worker';
import { containsCyrillic } from './format';
import type { LocalLLMEngine } from './llm-engine';
import { buildTranslationPrompt } from './prompts';
import { cleanModelPlainText } from './thinking';
import type { VramSwapManager } from './vram-manager';

async function rgbaBufferToPngBlob(width: number, height: number, rgbaBuffer: ArrayBuffer): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен.');
  const imgData = new ImageData(new Uint8ClampedArray(rgbaBuffer), width, height);
  ctx.putImageData(imgData, 0, 0);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Не удалось закодировать изображение в PNG.'));
    }, 'image/png');
  });
}

export async function generateImageWithOuImage(params: {
  prompt: string;
  imageModelId?: string;
  displayName?: 'ouGPT Image 1' | 'ouGPT Image 1 Turbo';
  activeVariant: TextModelVariant | null;
  llm: LocalLLMEngine;
  vram: VramSwapManager;
  onStatus: (text: string) => void;
  signal?: AbortSignal;
}): Promise<GeneratedMedia> {
  let effectivePrompt = params.prompt.trim();
  let translatedPrompt: string | undefined;
  const label = params.displayName ?? 'ouGPT Image 1';

  if (params.signal?.aborted) {
    throw new DOMException('Генерация изображения остановлена.', 'AbortError');
  }

  // Silently translate Russian prompt to English via loaded ouGPT 1 BEFORE VRAM swap unload.
  if (containsCyrillic(effectivePrompt) && params.activeVariant && params.llm.isLoaded()) {
    params.onStatus('Подготовка промпта…');
    const rawTranslation = await params.llm.completeOnce({
      variant: params.activeVariant,
      prompt: buildTranslationPrompt(effectivePrompt),
      maxTokens: 120,
      temperature: 0.2,
    });
    const cleaned = cleanModelPlainText(rawTranslation);
    if (cleaned && cleaned.length >= 3) {
      translatedPrompt = cleaned;
      effectivePrompt = cleaned;
    }
  }

  if (params.signal?.aborted) {
    throw new DOMException('Генерация изображения остановлена.', 'AbortError');
  }

  const rawResult = await params.vram.runWithModule({
    module: 'image',
    onStatus: params.onStatus,
    restoreLlmAfter: true,
    signal: params.signal,
    task: (registerCleanup) =>
      new Promise<{ width: number; height: number; rgba: ArrayBuffer }>((resolve, reject) => {
        const worker = new Worker(new URL('../workers/image.worker.ts', import.meta.url), {
          type: 'module',
        });
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          worker.terminate();
          reject(new DOMException('Генерация изображения остановлена.', 'AbortError'));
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

        worker.onmessage = (ev: MessageEvent<ImageWorkerResponse>) => {
          if (settled) return;
          const msg = ev.data;
          if (msg.type === 'progress') {
            params.onStatus(`${msg.status} (${msg.progress}%)`);
          } else if (msg.type === 'result') {
            settled = true;
            params.signal?.removeEventListener('abort', onAbort);
            resolve({ width: msg.width, height: msg.height, rgba: msg.rgba });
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
          reject(new Error(err.message || `Сбой рабочего потока ${label}`));
        };

        const req: ImageWorkerRequest = {
          type: 'generate',
          prompt: effectivePrompt,
          imageModelId: params.imageModelId,
        };
        worker.postMessage(req);
      }),
  });

  const blob = await rgbaBufferToPngBlob(rawResult.width, rawResult.height, rawResult.rgba);
  return {
    kind: 'image',
    mimeType: 'image/png',
    blob,
    filename: `ougpt-image-${Date.now()}.png`,
    prompt: params.prompt.trim(),
    translatedPrompt,
    engineLabel: label,
  };
}
