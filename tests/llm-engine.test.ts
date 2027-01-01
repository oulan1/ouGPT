import { describe, expect, it, vi } from 'vitest';
import { TEXT_VARIANTS } from '../src/config/models';
import { LocalLLMEngine } from '../src/core/llm-engine';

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
