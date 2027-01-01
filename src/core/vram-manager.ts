import type { TextModelVariant } from '../types';
import type { LocalLLMEngine } from './llm-engine';

export type HeavyModuleKind = 'vision' | 'image' | 'music';

/**
 * Coordinates VRAM ownership between the WebLLM text engine and heavy ONNX/Transformers Web Workers.
 * Guarantees at most one GPU-heavy runtime is active at a time by unloading WebLLM before spawning
 * a module worker, terminating the worker afterward, and optionally restoring the LLM from cache.
 */
export class VramSwapManager {
  private lastLlmVariant: TextModelVariant | null = null;
  private activeTeardowns = new Set<() => void>();

  constructor(private readonly llm: LocalLLMEngine) {}

  rememberVariant(variant: TextModelVariant | null): void {
    if (variant) {
      this.lastLlmVariant = variant;
    }
  }

  async runWithModule<T>(params: {
    module: HeavyModuleKind;
    task: (registerCleanup: (fn: () => void) => void) => Promise<T>;
    onStatus?: (message: string) => void;
    restoreLlmAfter?: boolean;
    signal?: AbortSignal;
  }): Promise<T> {
    const shouldRestore = (params.restoreLlmAfter ?? true) && this.llm.isLoaded() && this.lastLlmVariant !== null;
    const prevVariant = this.lastLlmVariant;

    if (params.signal?.aborted) {
      throw new DOMException('Операция отменена пользователем.', 'AbortError');
    }

    if (this.llm.isLoaded()) {
      params.onStatus?.('Освобождение видеопамяти…');
      await this.llm.unload();
    }

    // Ensure any previous lingering module workers are terminated
    for (const fn of this.activeTeardowns) {
      try {
        fn();
      } catch {
        // ignore cleanup error
      }
    }
    this.activeTeardowns.clear();

    let cleanupFn: (() => void) | null = null;
    const registerCleanup = (fn: () => void) => {
      cleanupFn = fn;
      this.activeTeardowns.add(fn);
    };

    try {
      return await params.task(registerCleanup);
    } finally {
      if (cleanupFn) {
        this.activeTeardowns.delete(cleanupFn);
        try {
          (cleanupFn as () => void)();
        } catch {
          // ignore worker termination errors
        }
      }

      if (shouldRestore && prevVariant && !params.signal?.aborted) {
        params.onStatus?.(`Восстановление ${prevVariant.displayName} из кэша…`);
        try {
          await this.llm.load(prevVariant, (r) => {
            if (r.text) params.onStatus?.(`${prevVariant.displayName}: ${Math.round(r.progress * 100)}%`);
          });
        } catch {
          // Restoration failure shouldn't mask successful module output; user can reload manually.
        }
      }
    }
  }

  terminateAllModules(): void {
    for (const fn of this.activeTeardowns) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
    this.activeTeardowns.clear();
  }
}
