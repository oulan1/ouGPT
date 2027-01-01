/// <reference lib="webworker" />
import * as transformers from '@huggingface/transformers';
import { getMusicSpec, resolveMusicDtype } from '../config/models';
import { encodeWavPCM16 } from '../core/audio-synth';

export type MusicWorkerRequest = {
  type: 'generate';
  prompt: string;
  durationSec: number;
  musicModelId?: string;
  hasShaderF16?: boolean;
};

export type MusicWorkerResponse =
  | { type: 'progress'; progress: number; status: string }
  | { type: 'result'; wav: ArrayBuffer; durationSec: number }
  | { type: 'error'; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const { env, AutoTokenizer } = transformers;
const tfAny = transformers as unknown as Record<
  string,
  {
    from_pretrained: (
      repoId: string,
      opts: Record<string, unknown>,
    ) => Promise<{
      generate: (inputs: Record<string, unknown>) => Promise<{ data?: Float32Array; tolist?: () => unknown }>;
      dispose?: () => Promise<void>;
    }>;
  }
>;

env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
}

function post(msg: MusicWorkerResponse, transfer: Transferable[] = []): void {
  ctx.postMessage(msg, transfer);
}

async function runGenerate(req: MusicWorkerRequest): Promise<void> {
  const cfg = getMusicSpec(req.musicModelId);
  const dtype = resolveMusicDtype(cfg, Boolean(req.hasShaderF16));
  post({ type: 'progress', progress: 5, status: `Загрузка ${cfg.displayName}…` });

  const progress_callback = (info: { status?: string; progress?: number; file?: string }) => {
    if (typeof info.progress === 'number') {
      post({
        type: 'progress',
        progress: Math.min(82, Math.round(info.progress * 0.82)),
        status: info.file ? `${cfg.displayName}: ${info.file}` : `Загрузка ${cfg.displayName}…`,
      });
    }
  };

  const tokenizer = await AutoTokenizer.from_pretrained(cfg.repoId, { progress_callback });
  const loader = tfAny.MusicgenForConditionalGeneration ?? tfAny.AutoModelForTextToWaveform;
  if (!loader) {
    throw new Error('Внутренняя ошибка: класс модели ouGPT Music 1 недоступен.');
  }

  const model = await loader.from_pretrained(cfg.repoId, {
    dtype,
    device: 'webgpu',
    progress_callback,
  });

  try {
    post({ type: 'progress', progress: 86, status: 'Синтез инструментальной дорожки…' });
    const clampedSec = Math.max(6, Math.min(20, req.durationSec));
    // MusicGen produces ~50 tokens per second of 32kHz audio.
    const maxNewTokens = Math.round(clampedSec * 50);

    const promptText = `${req.prompt.trim()}, instrumental only, no vocals, high quality stereo mix`;
    const inputs = (
      tokenizer as unknown as (text: string) => Record<string, unknown>
    )(promptText);

    const audioValues = await model.generate({
      ...inputs,
      max_new_tokens: maxNewTokens,
      do_sample: true,
      guidance_scale: 3.0,
    });

    const rawData = audioValues?.data;
    if (!rawData || rawData.length === 0) {
      throw new Error('ouGPT Music 1 не вернул аудиоданные.');
    }
    const pcmRaw =
      rawData instanceof Float32Array
        ? rawData
        : Float32Array.from(rawData as ArrayLike<number>);

    const sampleRate = 32000;
    const actualDuration = pcmRaw.length / sampleRate;
    const wav = encodeWavPCM16(pcmRaw, sampleRate, 1);

    post({ type: 'progress', progress: 100, status: 'Готово' });
    post({ type: 'result', wav, durationSec: actualDuration }, [wav]);
  } finally {
    if (typeof model.dispose === 'function') {
      await model.dispose().catch(() => undefined);
    }
  }
}

ctx.onmessage = (ev: MessageEvent<MusicWorkerRequest>) => {
  if (ev.data.type !== 'generate') return;
  runGenerate(ev.data).catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    post({ type: 'error', message });
  });
};
