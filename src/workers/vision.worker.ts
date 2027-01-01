/// <reference lib="webworker" />
import * as transformers from '@huggingface/transformers';
import { getVisionSpec } from '../config/models';
import type { DeviceKind } from '../types';

export type VisionWorkerRequest = {
  type: 'describe';
  imageBlob: Blob;
  userQuestion: string;
  deviceKind: DeviceKind;
};

export type VisionWorkerResponse =
  | { type: 'progress'; progress: number; status: string }
  | { type: 'result'; text: string }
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

async function runDescribe(req: VisionWorkerRequest): Promise<void> {
  const spec = getVisionSpec(req.deviceKind);
  post({ type: 'progress', progress: 5, status: 'Загрузка ouGPT Vision 1…' });

  const progress_callback = (info: { status?: string; progress?: number; file?: string }) => {
    if (typeof info.progress === 'number') {
      post({
        type: 'progress',
        progress: Math.min(92, Math.round(info.progress)),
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
    post({ type: 'progress', progress: 94, status: 'Анализ изображения…' });
    const image = await RawImage.fromBlob(req.imageBlob);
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
    ).apply_chat_template(messages, { add_generation_prompt: true });

    const inputs = await (
      processor as unknown as (text: string, images: unknown) => Promise<Record<string, unknown>>
    )(textPrompt, [image]);

    const outputIds = await model.generate({
      ...inputs,
      max_new_tokens: 280,
      do_sample: false,
    });

    const decoded = (
      processor as unknown as {
        batch_decode: (ids: unknown, opts: Record<string, unknown>) => string[];
      }
    ).batch_decode(outputIds, { skip_special_tokens: true });

    const raw = decoded?.[0] ?? '';
    const cleaned = raw
      .replace(/^[\s\S]*?(?:assistant|Assistant)\s*\n?/, '')
      .replace(/<\|im_end\|>/g, '')
      .trim();

    post({ type: 'progress', progress: 100, status: 'Готово' });
    post({ type: 'result', text: cleaned || raw.trim() });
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
