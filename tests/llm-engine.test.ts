import { describe, expect, it, vi } from 'vitest';
import { TEXT_VARIANTS } from '../src/config/models';
import { buildWebLLMAppConfig, isGpuMemoryError, LocalLLMEngine } from '../src/core/llm-engine';

function attachFakeEngine(
  llm: LocalLLMEngine,
  createFn: (req: unknown) => Promise<{ choices: Array<{ message: { content: string } }> }>,
) {
  const internal = llm as unknown as {
    engine: { chat: { completions: { create: typeof createFn } }; interruptGenerate: () => void };
    loadedVariantId: string;
  };
  internal.engine = {
    chat: { completions: { create: createFn } },
    interruptGenerate: vi.fn(),
  };
  internal.loadedVariantId = TEXT_VARIANTS.standard_f16.id;
}

describe('LocalLLMEngine.waitUntilIdle', () => {
  it('resolves immediately when engine is idle', async () => {
    const llm = new LocalLLMEngine();
    const start = Date.now();
    await llm.waitUntilIdle(2000);
    expect(Date.now() - start).toBeLessThan(100);
  });

  it('waits until an in-flight completeOnce finishes before returning', async () => {
    const llm = new LocalLLMEngine();
    let release!: () => void;
    const gate = new Promise<void>((res) => {
      release = res;
    });

    attachFakeEngine(llm, async () => {
      await gate;
      return { choices: [{ message: { content: 'Название чата' } }] };
    });

    const titlePromise = llm.completeOnce({
      variant: TEXT_VARIANTS.standard_f16,
      prompt: 'title',
      maxTokens: 16,
    });
    expect(llm.isBusy()).toBe(true);

    let waited = false;
    const waitPromise = llm.waitUntilIdle(2000).then(() => {
      waited = true;
    });
    await Promise.resolve();
    expect(waited).toBe(false);

    release();
    await Promise.all([titlePromise, waitPromise]);
    expect(waited).toBe(true);
    expect(llm.isBusy()).toBe(false);
  });

  it('exits waitUntilIdle immediately when AbortSignal aborts', async () => {
    const llm = new LocalLLMEngine();
    let release!: () => void;
    const gate = new Promise<void>((res) => {
      release = res;
    });

    attachFakeEngine(llm, async () => {
      await gate;
      return { choices: [{ message: { content: 'slow' } }] };
    });

    const titlePromise = llm.completeOnce({
      variant: TEXT_VARIANTS.standard_f16,
      prompt: 'slow',
      maxTokens: 16,
    });

    const ac = new AbortController();
    const start = Date.now();
    const waitPromise = llm.waitUntilIdle(3500, ac.signal);
    setTimeout(() => ac.abort(), 25);
    await waitPromise;

    expect(Date.now() - start).toBeLessThan(500);
    release();
    await titlePromise;
    expect(llm.isBusy()).toBe(false);
  });
});

describe('mobile WebLLM appConfig and memory error detection', () => {
  it('caps context_window_size and prefill_chunk_size safely on mobile', () => {
    const deskCfg = buildWebLLMAppConfig({ deviceKind: 'desktop' });
    const deskMini = deskCfg.model_list.find((m) => m.model_id === TEXT_VARIANTS.mini_f16.id)!;
    expect(deskMini.overrides?.context_window_size).toBe(8192);
    expect((deskMini.overrides as { prefill_chunk_size?: number })?.prefill_chunk_size).toBe(1024);

    const mobCfg = buildWebLLMAppConfig({ deviceKind: 'mobile', compactMobileContext: false });
    const mobMini = mobCfg.model_list.find((m) => m.model_id === TEXT_VARIANTS.mini_f16.id)!;
    expect(mobMini.overrides?.context_window_size).toBe(4096);
    expect((mobMini.overrides as { prefill_chunk_size?: number })?.prefill_chunk_size).toBe(1024);
    expect(mobMini.low_resource_required).toBe(true);

    const compactCfg = buildWebLLMAppConfig({ deviceKind: 'mobile', compactMobileContext: true });
    const compactMini = compactCfg.model_list.find((m) => m.model_id === TEXT_VARIANTS.mini_f16.id)!;
    expect(compactMini.overrides?.context_window_size).toBe(2048);
  });

  it('recognizes common mobile WebGPU OOM and device-lost errors', () => {
    expect(isGpuMemoryError(new Error('Device lost during pipeline creation'))).toBe(true);
    expect(isGpuMemoryError(new Error('ArrayBuffer allocation failed'))).toBe(true);
    expect(isGpuMemoryError(new Error('Out of memory'))).toBe(true);
    expect(isGpuMemoryError(new Error('HTTP 404 Not Found'))).toBe(false);
  });
});
