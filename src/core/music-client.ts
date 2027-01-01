import type { GeneratedMedia, TextModelVariant } from '../types';
import type { MusicWorkerRequest, MusicWorkerResponse } from '../workers/music.worker';
import {
  buildFallbackComposition,
  parseMusicCompositionJson,
  renderCompositionToWav,
} from './audio-synth';
import { containsCyrillic } from './format';
import type { LocalLLMEngine } from './llm-engine';
import { buildMusicComposerPrompt, buildTranslationPrompt } from './prompts';
import { cleanModelPlainText } from './thinking';
import type { VramSwapManager } from './vram-manager';

export async function generateMusicWithSynth(params: {
  prompt: string;
  activeVariant: TextModelVariant | null;
  llm: LocalLLMEngine;
  onStatus: (text: string) => void;
}): Promise<{ media: GeneratedMedia; description: string }> {
  let composition = buildFallbackComposition(params.prompt);
  if (params.activeVariant && params.llm.isLoaded()) {
    params.onStatus('ouGPT 1 сочиняет структуру мелодии…');
    const raw = await params.llm.completeOnce({
      variant: params.activeVariant,
      prompt: buildMusicComposerPrompt(params.prompt),
      maxTokens: 320,
      temperature: 0.7,
    });
    if (raw) {
      composition = parseMusicCompositionJson(raw, params.prompt);
    }
  }

  params.onStatus('Синтез аудиодорожки (Web Audio API)…');
  const rendered = await renderCompositionToWav(composition);

  return {
    media: {
      kind: 'audio',
      mimeType: 'audio/wav',
      blob: rendered.blob,
      filename: `ougpt-track-${Date.now()}.wav`,
      prompt: params.prompt.trim(),
      engineLabel: 'ouGPT 1',
      durationSec: rendered.durationSec,
      bpm: rendered.bpm,
    },
    description: `Инструментальный трек **${composition.title}** · ${composition.bpm} BPM · тональность ${composition.key} (${composition.scale}) · аккорды: ${composition.chords.join(' — ')}.`,
  };
}

export async function generateMusicWithNeural(params: {
  prompt: string;
  durationSec?: number;
  musicModelId?: string;
  hasShaderF16?: boolean;
  displayName?: string;
  activeVariant: TextModelVariant | null;
  llm: LocalLLMEngine;
  vram: VramSwapManager;
  onStatus: (text: string) => void;
  signal?: AbortSignal;
}): Promise<{ media: GeneratedMedia; description: string }> {
  let effectivePrompt = params.prompt.trim();
  let translatedPrompt: string | undefined;
  const label = params.displayName ?? 'ouGPT Music 1';

  if (params.signal?.aborted) {
    throw new DOMException('Генерация музыки остановлена.', 'AbortError');
  }

  if (containsCyrillic(effectivePrompt) && params.activeVariant && params.llm.isLoaded()) {
    params.onStatus('Подготовка музыкального описания…');
    const raw = await params.llm.completeOnce({
      variant: params.activeVariant,
      prompt: buildTranslationPrompt(effectivePrompt),
      maxTokens: 100,
      temperature: 0.2,
    });
    const cleaned = cleanModelPlainText(raw);
    if (cleaned && cleaned.length >= 3) {
      translatedPrompt = cleaned;
      effectivePrompt = cleaned;
    }
  }

  if (params.signal?.aborted) {
    throw new DOMException('Генерация музыки остановлена.', 'AbortError');
  }

  const result = await params.vram.runWithModule({
    module: 'music',
    onStatus: params.onStatus,
    restoreLlmAfter: true,
    signal: params.signal,
    task: (registerCleanup) =>
      new Promise<{ wav: ArrayBuffer; durationSec: number }>((resolve, reject) => {
        const worker = new Worker(new URL('../workers/music.worker.ts', import.meta.url), {
          type: 'module',
        });
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          worker.terminate();
          reject(new DOMException('Генерация музыки остановлена.', 'AbortError'));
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

        worker.onmessage = (ev: MessageEvent<MusicWorkerResponse>) => {
          if (settled) return;
          const msg = ev.data;
          if (msg.type === 'progress') {
            params.onStatus(`${msg.status} (${msg.progress}%)`);
          } else if (msg.type === 'result') {
            settled = true;
            params.signal?.removeEventListener('abort', onAbort);
            resolve({ wav: msg.wav, durationSec: msg.durationSec });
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

        const req: MusicWorkerRequest = {
          type: 'generate',
          prompt: effectivePrompt,
          durationSec: params.durationSec ?? 10,
          musicModelId: params.musicModelId,
          hasShaderF16: params.hasShaderF16,
        };
        worker.postMessage(req);
      }),
  });

  return {
    media: {
      kind: 'audio',
      mimeType: 'audio/wav',
      blob: new Blob([result.wav], { type: 'audio/wav' }),
      filename: `ougpt-music-${Date.now()}.wav`,
      prompt: params.prompt.trim(),
      translatedPrompt,
      engineLabel: 'ouGPT Music 1',
      durationSec: result.durationSec,
    },
    description: `Сгенерирована инструментальная композиция через **${label}** (${Math.round(result.durationSec)} с).`,
  };
}
