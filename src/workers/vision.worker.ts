/// <reference lib="webworker" />
import * as transformers from '@huggingface/transformers';
import { getVisionSpec } from '../config/models';
import type { DeviceKind } from '../types';

export type VisionWorkerRequest = {
  type: 'describe';
  items: Array<{ id: string; imageBlob: Blob }>;
  userQuestion: string;
  deviceKind: DeviceKind;
};

export type VisionWorkerResponse =
  | { type: 'progress'; progress: number; status: string }
  | { type: 'result'; descriptions: Record<string, string> }
  | { type: 'error'; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const { env, RawImage, AutoProcessor } = transformers;
// Transformers v4 exports model classes dynamically; type-narrow gently for TS 5.9 compatibility.
const tfAny = transformers as unknown as Record<
  string,
  {
    from_pretrained: (
      repoId: string,
      opts: Record<string, unknown>,
    ) => Promise<{
      generate: (inputs: Record<string, unknown>) => Promise<unknown>;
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

function post(msg: VisionWorkerResponse): void {
  ctx.postMessage(msg);
}

function stripVisionPromptFallback(raw: string): string {
  // Match the LAST assistant turn marker so "assistant" in a user question or screenshot never clips output.
  const markers = ['<|im_start|>assistant', '\nAssistant:', 'Assistant:', '\nassistant:'];
  let bestEnd = -1;
  for (const m of markers) {
    const idx = raw.lastIndexOf(m);
    if (idx !== -1 && idx + m.length > bestEnd) {
      bestEnd = idx + m.length;
    }
  }
  const sliced = bestEnd !== -1 ? raw.slice(bestEnd) : raw;
  return sliced
    .replace(/<\|im_end\|>/g, '')
    .replace(/<end_of_utterance>/g, '')
    .replace(/^\s*:\s*/, '')
    .trim();
}

function sliceGeneratedTokenIds(outputIds: unknown, inputs: Record<string, unknown>): unknown {
  const inpTensor = inputs.input_ids as { dims?: number[] } | undefined;
  const inputLen = Array.isArray(inpTensor?.dims) ? inpTensor!.dims[inpTensor!.dims.length - 1] : 0;
  const out = outputIds as { dims?: number[]; slice?: (...args: unknown[]) => unknown } | null;
  if (inputLen > 0 && out && typeof out.slice === 'function' && Array.isArray(out.dims) && out.dims.length === 2) {
    if (out.dims[1] > inputLen) {
      return out.slice(null, [inputLen, null]);
    }
  }
  return outputIds;
}

async function runDescribe(req: VisionWorkerRequest): Promise<void> {
  if (!req.items.length) {
    post({ type: 'result', descriptions: {} });
    return;
  }

  const spec = getVisionSpec(req.deviceKind);
  post({ type: 'progress', progress: 5, status: 'Загрузка ouGPT Vision 1…' });

  const progress_callback = (info: { status?: string; progress?: number; file?: string }) => {
    if (typeof info.progress === 'number') {
      post({
        type: 'progress',
        progress: Math.min(90, Math.round(info.progress * 0.9)),
        status: info.file ? `ouGPT Vision 1: ${info.file}` : 'Загрузка ouGPT Vision 1…',
      });
    }
  };

  const processor = await AutoProcessor.from_pretrained(spec.repoId, { progress_callback });
  const loader =
    spec.kind === 'qwen3_vl'
      ? tfAny.Qwen3VLForConditionalGeneration ?? tfAny.AutoModelForImageTextToText
      : tfAny.Idefics3ForConditionalGeneration ?? tfAny.AutoModelForImageTextToText ?? tfAny.AutoModelForVision2Seq;

  if (!loader) {
    throw new Error('Внутренняя ошибка: класс модели ouGPT Vision 1 недоступен.');
  }

  const model = await loader.from_pretrained(spec.repoId, {
    dtype: spec.dtype,
    device: 'webgpu',
    progress_callback,
  });

  try {
    const descriptions: Record<string, string> = {};
    const ask = req.userQuestion.trim()
      ? `Подробно опиши изображение и ответь на вопрос: ${req.userQuestion.trim()}`
      : 'Подробно и точно опиши всё, что изображено на картинке, включая видимый текст.';

    const messages = [
      {
        role: 'user',
        content: [
          { type: 'image' },
          { type: 'text', text: ask },
        ],
      },
    ];

    const textPrompt = (
      processor as unknown as {
        apply_chat_template: (msgs: unknown, opts: Record<string, unknown>) => string;
      }
    ).apply_chat_template(messages, { add_generation_prompt: true, tokenize: false });

    for (let i = 0; i < req.items.length; i++) {
      const item = req.items[i];
      const pct = Math.min(98, 90 + Math.round(((i + 1) / req.items.length) * 8));
      post({
        type: 'progress',
        progress: pct,
        status:
          req.items.length > 1
            ? `Анализ изображения ${i + 1}/${req.items.length}…`
            : 'Анализ изображения…',
      });

      const image = await RawImage.fromBlob(item.imageBlob);
      const inputs = await (
        processor as unknown as (text: string, images: unknown) => Promise<Record<string, unknown>>
      )(textPrompt, [image]);

      const outputIds = await model.generate({
        ...inputs,
        max_new_tokens: 280,
        do_sample: false,
      });

      const sliced = sliceGeneratedTokenIds(outputIds, inputs);
      const decoded = (
        processor as unknown as {
          batch_decode: (ids: unknown, opts: Record<string, unknown>) => string[];
        }
      ).batch_decode(sliced, { skip_special_tokens: true });

      const raw = decoded?.[0] ?? '';
      const cleaned = sliced !== outputIds ? raw.replace(/<\|im_end\|>|<end_of_utterance>/g, '').trim() : stripVisionPromptFallback(raw);
      descriptions[item.id] = cleaned || raw.trim();
    }

    post({ type: 'progress', progress: 100, status: 'Готово' });
    post({ type: 'result', descriptions });
  } finally {
    if (typeof model.dispose === 'function') {
      await model.dispose().catch(() => undefined);
    }
  }
}

ctx.onmessage = (ev: MessageEvent<VisionWorkerRequest>) => {
  if (ev.data.type !== 'describe') return;
  runDescribe(ev.data).catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    post({ type: 'error', message });
  });
};
