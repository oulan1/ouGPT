import {
  CreateMLCEngine,
  type AppConfig,
  type ChatOptions,
  type InitProgressReport,
  type MLCEngineInterface,
  type ModelRecord,
} from '@mlc-ai/web-llm';
import { getEffectiveContextWindow, TEXT_VARIANTS } from '../config/models';
import type { LLMMessage } from './context';
import type { DeviceKind, TextModelVariant } from '../types';

export interface LoadEngineOptions {
  deviceKind?: DeviceKind;
  compactMobileContext?: boolean;
}

export function isGpuMemoryError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return /out of memory|oom|device.?lost|allocation|arraybuffer|buffer.?size|quota|memory|abort|failed to create|context/i.test(
    msg,
  );
}

export interface StreamChatResult {
  text: string;
  finishReason: string | null;
  repetitionStopped: boolean;
  repetitionReason?: string;
}

export interface RepetitionCheck {
  detected: boolean;
  trimmed: string;
  reason?: string;
}

export interface SamplingParams {
  top_p: number;
  repetition_penalty: number;
  frequency_penalty: number;
  presence_penalty: number;
}

export function buildSamplingParams(
  variant: Pick<TextModelVariant, 'family' | 'profileId'>,
  enableThinking: boolean,
): SamplingParams {
  if (variant.family === 'qwen2') {
    return {
      top_p: 0.8,
      repetition_penalty: variant.profileId === 'mini' ? 1.15 : 1.1,
      frequency_penalty: variant.profileId === 'mini' ? 0.18 : 0.12,
      presence_penalty: variant.profileId === 'mini' ? 0.08 : 0.05,
    };
  }
  // qwen3 and qwen3_5
  return {
    top_p: 0.95,
    repetition_penalty: enableThinking ? 1.05 : 1.08,
    frequency_penalty: enableThinking ? 0.05 : 0.1,
    presence_penalty: enableThinking ? 0.05 : 0.05,
  };
}

/**
 * Detects runaway degenerate repetition loops commonly produced by small local models:
 * 1) Consecutive identical non-trivial lines (e.g. `null,` repeated 10+ times).
 * 2) Consecutive repeated inline tokens/comma-separated items (e.g. `, null, null, ...`).
 * 3) Consecutive repeated trailing blocks/phrases of 12..180 chars (e.g. stuck loop).
 */
export function detectRepetitionLoop(raw: string): RepetitionCheck {
  if (!raw || raw.length < 48) {
    return { detected: false, trimmed: raw };
  }

  // 1. Consecutive identical lines at the tail
  const lines = raw.split('\n');
  if (lines.length >= 10) {
    let endIdx = lines.length - 1;
    // Ignore one trailing empty/partial line if it is a prefix of the previous line
    const lastTrimmed = lines[endIdx].trim();
    const prevTrimmed = lines[endIdx - 1]?.trim() ?? '';
    if (lastTrimmed.length === 0 || (prevTrimmed && prevTrimmed.startsWith(lastTrimmed))) {
      endIdx--;
    }
    const target = lines[endIdx]?.trim() ?? '';
    const isStructuralOnly = /^[\s{}[\]()<>`"'.,;:*/\\-]*$/.test(target);
    if (target.length >= 2 && !isStructuralOnly) {
      let run = 0;
      for (let i = endIdx; i >= 0; i--) {
        if (lines[i].trim() === target) run++;
        else break;
      }
      const threshold = target.length >= 10 ? 6 : 9;
      if (run >= threshold) {
        const keepEnd = endIdx - run + 3; // keep 2 lines as context
        return {
          detected: true,
          trimmed: lines.slice(0, Math.max(1, keepEnd)).join('\n').trimEnd(),
          reason: `Повторяющаяся строка «${target.slice(0, 32)}» (×${run})`,
        };
      }
    }
  }

  // 2. Repeating inline comma/space-separated token (e.g. `null, null, null, ...`)
  const tailSlice = raw.slice(-400);
  const inlineMatch = tailSlice.match(/(?:^|[\s,(])([A-Za-zА-Яа-я0-9_'"-]{2,24})([,;:\s]+\1){11,}/);
  if (inlineMatch) {
    const token = inlineMatch[1];
    const absIdx = raw.length - tailSlice.length + (inlineMatch.index ?? 0);
    const keepPrefix = raw.slice(0, absIdx + Math.min(inlineMatch[0].length, token.length * 3 + 6));
    return {
      detected: true,
      trimmed: keepPrefix.trimEnd(),
      reason: `Повторяющийся токен «${token}»`,
    };
  }

  // 3. Repeating trailing block/phrase of 16..160 chars repeated >= 5 times consecutively
  const tail = raw.slice(-900);
  const maxPeriod = Math.min(160, Math.floor(tail.length / 5));
  for (let period = 16; period <= maxPeriod; period++) {
    const unit = tail.slice(-period);
    if (!unit.trim() || /^[\s{}[\]()<>`"'.,;:*/\\=-]+$/.test(unit)) continue;
    let repeats = 1;
    let pos = tail.length - period;
    while (pos >= period && tail.slice(pos - period, pos) === unit) {
      repeats++;
      pos -= period;
    }
    if (repeats >= 5) {
      const cutAt = raw.length - (repeats - 1) * period;
      return {
        detected: true,
        trimmed: raw.slice(0, cutAt).trimEnd(),
        reason: 'Повторяющийся фрагмент текста',
      };
    }
  }

  return { detected: false, trimmed: raw };
}

export function buildWebLLMAppConfig(options?: LoadEngineOptions): AppConfig {
  const isMobile = options?.deviceKind === 'mobile';
  const compact = Boolean(options?.compactMobileContext);

  const model_list: ModelRecord[] = Object.values(TEXT_VARIANTS).map((v) => {
    const effCtx = isMobile ? getEffectiveContextWindow(v, 'mobile', compact) : v.contextWindowSize;
    const overrides = {
      ...(v.overrides ?? {}),
      context_window_size: effCtx,
      prefill_chunk_size: Math.min(v.overrides?.prefill_chunk_size ?? 1024, 1024),
    } as ChatOptions;
    const vramMB =
      isMobile && effCtx < v.contextWindowSize
        ? Math.max(700, Math.round(v.vramGB * 1024 * (compact ? 0.86 : 0.92)))
        : Math.round(v.vramGB * 1024);

    return {
      model: v.modelUrl,
      model_id: v.id,
      model_lib: v.modelLibUrl,
      vram_required_MB: vramMB,
      low_resource_required: v.profileId === 'mini' || isMobile,
      required_features: v.requiresF16 ? ['shader-f16'] : undefined,
      overrides,
    };
  });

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
  private lastLoadOptions: LoadEngineOptions = {};
  private compactContextActive = false;

  private pendingIdleResolvers: Array<() => void> = [];

  getLoadedVariantId(): string | null {
    return this.loadedVariantId;
  }

  isCompactContextActive(): boolean {
    return this.compactContextActive;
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
    options?: LoadEngineOptions,
  ): Promise<void> {
    const effectiveOpts: LoadEngineOptions = options ?? this.lastLoadOptions;
    this.lastLoadOptions = effectiveOpts;

    if (this.engine && this.loadedVariantId === variant.id) {
      onProgress?.({ progress: 1, timeElapsed: 0, text: `${variant.displayName} готов` });
      return;
    }

    if (this.engine) {
      await this.unload();
    }

    const runCreate = async (opts: LoadEngineOptions) => {
      this.appConfig = buildWebLLMAppConfig(opts);
      const eng = await CreateMLCEngine(variant.id, {
        appConfig: this.appConfig,
        initProgressCallback: (report) => {
          onProgress?.(report);
        },
      });
      this.engine = eng;
      this.loadedVariantId = variant.id;
      this.compactContextActive = Boolean(opts.deviceKind === 'mobile' && opts.compactMobileContext);
    };

    try {
      await runCreate(effectiveOpts);
    } catch (err) {
      // On mobile GPUs, automatically retry once with a compact 2K context window on memory/init failure.
      if (
        effectiveOpts.deviceKind === 'mobile' &&
        !effectiveOpts.compactMobileContext &&
        isGpuMemoryError(err)
      ) {
        onProgress?.({
          progress: 0.05,
          timeElapsed: 0,
          text: 'Повторный запуск с экономичным окном памяти (2K)…',
        });
        await runCreate({ ...effectiveOpts, compactMobileContext: true });
        return;
      }
      throw err;
    }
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
  }): Promise<StreamChatResult> {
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
    let finishReason: string | null = null;
    let repetitionStopped = false;
    let repetitionReason: string | undefined;
    let lastCheckLen = 0;

    try {
      const sampling = buildSamplingParams(params.variant, params.enableThinking);
      const request: {
        messages: LLMMessage[];
        stream: true;
        max_tokens: number;
        temperature: number;
        top_p: number;
        repetition_penalty: number;
        frequency_penalty: number;
        presence_penalty: number;
        stop: string[];
        extra_body?: { enable_thinking: boolean };
      } = {
        messages: params.messages,
        stream: true,
        max_tokens: params.maxTokens,
        temperature: params.temperature,
        top_p: sampling.top_p,
        repetition_penalty: sampling.repetition_penalty,
        frequency_penalty: sampling.frequency_penalty,
        presence_penalty: sampling.presence_penalty,
        stop: ['<|im_end|>', '<|endoftext|>'],
      };

      // CRITICAL: send extra_body.enable_thinking ONLY on Qwen3 / Qwen3.5 models, never on Qwen2/Qwen2.5.
      if (params.variant.supportsNativeThinking) {
        request.extra_body = {
          enable_thinking: params.enableThinking,
        };
      }

      const chunks = await this.engine.chat.completions.create(request);
      for await (const chunk of chunks) {
        if (params.signal?.aborted) break;
        const choice = chunk.choices[0];
        if (choice?.finish_reason) {
          finishReason = choice.finish_reason;
        }
        const delta = choice?.delta?.content ?? '';
        if (delta) {
          accumulated += delta;
          if (accumulated.length - lastCheckLen >= 36) {
            lastCheckLen = accumulated.length;
            const check = detectRepetitionLoop(accumulated);
            if (check.detected) {
              repetitionStopped = true;
              repetitionReason = check.reason;
              accumulated = check.trimmed;
              this.interrupt();
              params.onChunk(accumulated);
              break;
            }
          }
          params.onChunk(accumulated);
        }
      }
      return {
        text: accumulated,
        finishReason,
        repetitionStopped,
        repetitionReason,
      };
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
