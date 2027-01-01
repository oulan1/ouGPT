/// <reference lib="webworker" />
import * as transformers from '@huggingface/transformers';
import { getVisionSpec } from '../config/models';
import { stripThinkingBlocks } from '../core/thinking';
import type { DeviceKind } from '../types';

export type VisionWorkerRequest = {
  type: 'describe';
  items: Array<{ id: string; imageBlob: Blob }>;
  userQuestion: string;
  deviceKind: DeviceKind;
  visionModelId?: string;
  hasShaderF16?: boolean;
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

function cleanVisionOutput(raw: string, stripMarkers: boolean): string {
  let text = stripThinkingBlocks(raw);
  if (stripMarkers) {
    // Match the LAST assistant turn marker so "assistant"/"model" in a prompt or screenshot never clips output.
    const markers = [
      '<|im_start|>assistant',
      '<start_of_turn>model',
      '\nAssistant:',
      'Assistant:',
      '\nassistant:',
    ];
    let bestEnd = -1;
    for (const m of markers) {
      const idx = text.lastIndexOf(m);
      if (idx !== -1 && idx + m.length > bestEnd) {
        bestEnd = idx + m.length;
      }
    }
    if (bestEnd !== -1) {
      text = text.slice(bestEnd);
    }
  }
  return text
    .replace(/<\|im_end\|>/g, '')
    .replace(/<end_of_utterance>/g, '')
    .replace(/<end_of_turn>/g, '')
    .replace(/<eos>/g, '')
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

async function downscaleImageBlob(blob: Blob, maxEdgePx: number): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
    return blob;
  }
  let bmp: ImageBitmap | null = null;
  try {
    bmp = await createImageBitmap(blob);
    const maxDim = Math.max(bmp.width, bmp.height);
    if (maxDim <= maxEdgePx) return blob;
    const scale = maxEdgePx / maxDim;
    const targetW = Math.max(1, Math.round(bmp.width * scale));
    const targetH = Math.max(1, Math.round(bmp.height * scale));
    const canvas = new OffscreenCanvas(targetW, targetH);
    const c = canvas.getContext('2d');
    if (!c) return blob;
    c.drawImage(bmp, 0, 0, targetW, targetH);
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  } catch {
    return blob;
  } finally {
    bmp?.close();
  }
}

function pickVisionLoader(kind: ReturnType<typeof getVisionSpec>['kind']) {
  switch (kind) {
    case 'qwen2_5_vl':
      return tfAny.Qwen2_5_VLForConditionalGeneration ?? tfAny.AutoModelForImageTextToText;
    case 'qwen3_vl':
      return tfAny.Qwen3VLForConditionalGeneration ?? tfAny.AutoModelForImageTextToText;
    case 'qwen3_5_vl':
      return tfAny.Qwen3_5ForConditionalGeneration ?? tfAny.AutoModelForImageTextToText;
    case 'gemma3':
      return tfAny.Gemma3ForConditionalGeneration ?? tfAny.AutoModelForImageTextToText;
    case 'smolvlm':
    default:
      return tfAny.Idefics3ForConditionalGeneration ?? tfAny.AutoModelForImageTextToText ?? tfAny.AutoModelForVision2Seq;
  }
}

async function runDescribe(req: VisionWorkerRequest): Promise<void> {
  if (!req.items.length) {
    post({ type: 'result', descriptions: {} });
    return;
  }

  const spec = getVisionSpec(req.deviceKind, req.visionModelId);
  const dtype = req.hasShaderF16 ? spec.f16Dtype : spec.f32Dtype;
  post({ type: 'progress', progress: 5, status: `Загрузка ${spec.displayName}…` });

  const progress_callback = (info: { status?: string; progress?: number; file?: string }) => {
    if (typeof info.progress === 'number') {
      post({
        type: 'progress',
        progress: Math.min(90, Math.round(info.progress * 0.9)),
        status: info.file ? `${spec.displayName}: ${info.file}` : `Загрузка ${spec.displayName}…`,
      });
    }
  };

  const processor = await AutoProcessor.from_pretrained(spec.repoId, { progress_callback });
  const loader = pickVisionLoader(spec.kind);

  if (!loader) {
    throw new Error(`Внутренняя ошибка: класс модели ${spec.displayName} недоступен.`);
  }

  const model = await loader.from_pretrained(spec.repoId, {
    dtype,
    device: 'webgpu',
    progress_callback,
  });

  try {
    const descriptions: Record<string, string> = {};
    const ask = req.userQuestion.trim()
      ? `Внимательно рассмотри изображение, подробно и точно опиши объекты, людей/персонажей, стиль и видимый текст, затем ответь на вопрос: ${req.userQuestion.trim()}`
      : 'Подробно и точно опиши всё, что изображено на картинке, включая объекты, персонажей, стиль и любой видимый текст.';

    const messages = [
      {
        role: 'user',
        content: [
          { type: 'image' },
          { type: 'text', text: ask },
        ],
      },
    ];

    const templateOpts: Record<string, unknown> = {
      add_generation_prompt: true,
      tokenize: false,
    };
    // Qwen3.5 ONNX chat_template defaults enable_thinking=true; disable it so VLM answers directly.
    if (spec.disableThinking) {
      templateOpts.enable_thinking = false;
    }

    const textPrompt = (
      processor as unknown as {
        apply_chat_template: (msgs: unknown, opts: Record<string, unknown>) => string;
      }
    ).apply_chat_template(messages, templateOpts);

    const maxNewTokens = req.deviceKind === 'mobile' ? 384 : 512;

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

      const preparedBlob = await downscaleImageBlob(item.imageBlob, spec.maxEdgePx);
      const image = await RawImage.fromBlob(preparedBlob);
      const inputs = await (
        processor as unknown as (text: string, images: unknown) => Promise<Record<string, unknown>>
      )(textPrompt, [image]);

      const outputIds = await model.generate({
        ...inputs,
        max_new_tokens: maxNewTokens,
        do_sample: false,
      });

      const sliced = sliceGeneratedTokenIds(outputIds, inputs);
      const decoded = (
        processor as unknown as {
          batch_decode: (ids: unknown, opts: Record<string, unknown>) => string[];
        }
      ).batch_decode(sliced, { skip_special_tokens: true });

      const raw = decoded?.[0] ?? '';
      const cleaned = cleanVisionOutput(raw, sliced === outputIds);
      if (!cleaned) {
        throw new Error(`${spec.displayName} вернул пустое описание изображения.`);
      }
      descriptions[item.id] = cleaned;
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
