import {
  CreateMLCEngine,
  type AppConfig,
  type ChatOptions,
  type InitProgressReport,
  type MLCEngineInterface,
  type ModelRecord,
} from '@mlc-ai/web-llm';
import { TEXT_VARIANTS } from '../config/models';
import type { LLMMessage } from './context';
import type { TextModelVariant } from '../types';

export function buildWebLLMAppConfig(): AppConfig {
  const model_list: ModelRecord[] = Object.values(TEXT_VARIANTS).map((v) => ({
    model: v.modelUrl,
    model_id: v.id,
    model_lib: v.modelLibUrl,
    vram_required_MB: Math.round(v.vramGB * 1024),
    low_resource_required: v.profileId === 'mini',
    required_features: v.requiresF16 ? ['shader-f16'] : undefined,
    overrides: v.overrides as ChatOptions | undefined,
  }));

  return {
    model_list,
    cacheBackend: 'cache',
  };
}

export class LocalLLMEngine {
  private engine: MLCEngineInterface | null = null;
  private loadedVariantId: string | null = null;
  private busy = false;
  private appConfig: AppConfig = buildWebLLMAppConfig();

  private pendingIdleResolvers: Array<() => void> = [];

  getLoadedVariantId(): string | null {
    return this.loadedVariantId;
  }

  isLoaded(): boolean {
    return this.engine !== null && this.loadedVariantId !== null;
  }

  isBusy(): boolean {
    return this.busy;
  }

  async waitUntilIdle(timeoutMs = 4000, signal?: AbortSignal): Promise<void> {
    if (!this.busy || signal?.aborted) return;
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', done);
        this.pendingIdleResolvers = this.pendingIdleResolvers.filter((r) => r !== done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      signal?.addEventListener('abort', done, { once: true });
      this.pendingIdleResolvers.push(done);
    });
  }

  private setBusy(value: boolean): void {
    this.busy = value;
    if (!value && this.pendingIdleResolvers.length > 0) {
      const resolvers = this.pendingIdleResolvers.splice(0);
      for (const r of resolvers) r();
    }
  }

  async load(
    variant: TextModelVariant,
    onProgress?: (report: InitProgressReport) => void,
  ): Promise<void> {
    if (this.engine && this.loadedVariantId === variant.id) {
      onProgress?.({ progress: 1, timeElapsed: 0, text: `${variant.displayName} готов` });
      return;
    }

    if (this.engine) {
      await this.unload();
    }

    const engine = await CreateMLCEngine(variant.id, {
      appConfig: this.appConfig,
      initProgressCallback: (report) => {
        onProgress?.(report);
      },
    });
    this.engine = engine;
    this.loadedVariantId = variant.id;
  }

  async unload(): Promise<void> {
    if (!this.engine) return;
    const eng = this.engine;
    this.engine = null;
    this.loadedVariantId = null;
    try {
      await eng.unload();
    } catch {
      // ignore unload race errors
    }
  }

  interrupt(): void {
    try {
      this.engine?.interruptGenerate();
    } catch {
      // ignore interrupt errors
    }
  }

  async streamChat(params: {
    variant: TextModelVariant;
    messages: LLMMessage[];
    maxTokens: number;
    temperature: number;
    enableThinking: boolean;
    onChunk: (accumulatedRaw: string) => void;
    signal?: AbortSignal;
  }): Promise<string> {
    if (!this.engine || this.loadedVariantId !== params.variant.id) {
      throw new Error('Текстовая модель не загружена.');
    }
    if (this.busy) {
      throw new Error('Модель уже выполняет генерацию.');
    }

    this.setBusy(true);
    const abortHandler = () => this.interrupt();
    params.signal?.addEventListener('abort', abortHandler, { once: true });

    let accumulated = '';
    try {
      const request: {
        messages: LLMMessage[];
        stream: true;
        max_tokens: number;
        temperature: number;
        top_p: number;
        stop: string[];
        extra_body?: { enable_thinking: boolean };
      } = {
        messages: params.messages,
        stream: true,
        max_tokens: params.maxTokens,
        temperature: params.temperature,
        top_p: params.variant.family === 'qwen3' ? 0.95 : 0.85,
        stop: ['<|im_end|>', '<|endoftext|>'],
      };

      // CRITICAL: send extra_body.enable_thinking ONLY on Qwen3 models, never on Qwen2/Qwen2.5.
      if (params.variant.supportsNativeThinking) {
        request.extra_body = {
          enable_thinking: params.enableThinking,
        };
      }

      const chunks = await this.engine.chat.completions.create(request);
      for await (const chunk of chunks) {
        if (params.signal?.aborted) break;
        const delta = chunk.choices[0]?.delta?.content ?? '';
        if (delta) {
          accumulated += delta;
          params.onChunk(accumulated);
        }
      }
      return accumulated;
    } finally {
      params.signal?.removeEventListener('abort', abortHandler);
      this.setBusy(false);
    }
  }

  async completeOnce(params: {
    variant: TextModelVariant;
    prompt: string;
    maxTokens: number;
    temperature?: number;
  }): Promise<string> {
    if (!this.engine || this.loadedVariantId !== params.variant.id || this.busy) {
      return '';
    }
    this.setBusy(true);
    try {
      const req: {
        messages: LLMMessage[];
        stream: false;
        max_tokens: number;
        temperature: number;
        extra_body?: { enable_thinking: boolean };
      } = {
        messages: [{ role: 'user', content: params.prompt }],
        stream: false,
        max_tokens: params.maxTokens,
        temperature: params.temperature ?? 0.3,
      };
      if (params.variant.supportsNativeThinking) {
        req.extra_body = { enable_thinking: false };
      }
      const res = await this.engine.chat.completions.create(req);
      return res.choices[0]?.message?.content ?? '';
    } catch {
      return '';
    } finally {
      this.setBusy(false);
    }
  }
}
