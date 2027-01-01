import { describe, expect, it, vi } from 'vitest';
import { TEXT_VARIANTS } from '../src/config/models';
import {
  buildScrambleFrame,
  clampReasoningSelection,
  computeFusionStatus,
  isOuMaxCombo,
} from '../src/core/fusion-state';
import {
  buildSamplingParams,
  detectRepetitionLoop,
  LocalLLMEngine,
} from '../src/core/llm-engine';
import { buildSystemPrompt } from '../src/core/prompts';

describe('detectRepetitionLoop', () => {
  it('catches runaway identical null, lines from screenshot bug and trims cleanly', () => {
    const repeated = [
      'function Paddle(width, height) {',
      '  this.paddle = game.createElement(',
      "    'div',",
      ...Array(14).fill('    null,'),
    ].join('\n');

    const res = detectRepetitionLoop(repeated);
    expect(res.detected).toBe(true);
    expect(res.reason).toContain('null,');
    expect((res.trimmed.match(/null,/g) ?? []).length).toBeLessThanOrEqual(2);
  });

  it('catches inline repeated tokens (e.g. null, null, null, ...)', () => {
    const text = 'const arr = [' + Array(16).fill('null').join(', ') + ']';
    const res = detectRepetitionLoop(text);
    expect(res.detected).toBe(true);
    expect(res.trimmed.length).toBeLessThan(text.length);
  });

  it('catches repeated multi-char phrase block at tail', () => {
    const chunk = 'game.updatePaddle(); ';
    const res = detectRepetitionLoop('function loop() { ' + chunk.repeat(6));
    expect(res.detected).toBe(true);
    expect(res.trimmed.length).toBeLessThan(120);
  });

  it('does not false-positive on normal code or closing braces', () => {
    const normalCode = [
      'function checkCollisions() {',
      '  if (ball.x < paddle.x + paddle.width) {',
      '    if (ball.y > paddle.y) {',
      '      if (ball.dx < 0) {',
      '        ball.dx = -ball.dx;',
      '      }',
      '    }',
      '  }',
      '}',
      '}',
      '}',
      '}',
      '}',
      '}',
    ].join('\n');
    expect(detectRepetitionLoop(normalCode).detected).toBe(false);
  });
});

describe('buildSamplingParams & streamChat finish_reason / loop guard', () => {
  it('uses distinct top_p and explicit penalties for qwen2 vs qwen3/qwen3_5', () => {
    const q2 = buildSamplingParams(TEXT_VARIANTS.mini_f16, false);
    expect(q2.top_p).toBe(0.8);
    expect(q2.repetition_penalty).toBeGreaterThan(1.1);
    expect(q2.frequency_penalty).toBeGreaterThan(0);

    const q35 = buildSamplingParams(TEXT_VARIANTS.pro_f16, true);
    expect(q35.top_p).toBe(0.95);
    expect(q35.repetition_penalty).toBeGreaterThan(1.0);
  });

  it('surfaces finish_reason=length and omits enable_thinking on qwen2', async () => {
    const llm = new LocalLLMEngine();
    let capturedReq: Record<string, unknown> | null = null;
    const interruptSpy = vi.fn();

    const internal = llm as unknown as {
      engine: { chat: { completions: { create: (r: Record<string, unknown>) => unknown } }; interruptGenerate: () => void };
      loadedVariantId: string;
    };
    internal.engine = {
      interruptGenerate: interruptSpy,
      chat: {
        completions: {
          create: async (req) => {
            capturedReq = req;
            return (async function* () {
              yield { choices: [{ delta: { content: 'function test() {' }, finish_reason: null }] };
              yield { choices: [{ delta: { content: ' return 1;' }, finish_reason: 'length' }] };
            })();
          },
        },
      },
    };
    internal.loadedVariantId = TEXT_VARIANTS.mini_f16.id;

    const res = await llm.streamChat({
      variant: TEXT_VARIANTS.mini_f16,
      messages: [{ role: 'user', content: 'write code' }],
      maxTokens: 128,
      temperature: 0.7,
      enableThinking: true,
      onChunk: () => undefined,
    });

    expect(res.finishReason).toBe('length');
    expect(res.repetitionStopped).toBe(false);
    expect(capturedReq).not.toHaveProperty('extra_body');
    expect(capturedReq).toHaveProperty('repetition_penalty');
    expect(capturedReq).toHaveProperty('frequency_penalty');
    expect(capturedReq).toHaveProperty('presence_penalty');
  });

  it('sends extra_body.enable_thinking on qwen3_5 and aborts runaway repetition loops', async () => {
    const llm = new LocalLLMEngine();
    let capturedReq: Record<string, unknown> | null = null;
    const interruptSpy = vi.fn();

    const internal = llm as unknown as {
      engine: { chat: { completions: { create: (r: Record<string, unknown>) => unknown } }; interruptGenerate: () => void };
      loadedVariantId: string;
    };
    internal.engine = {
      interruptGenerate: interruptSpy,
      chat: {
        completions: {
          create: async (req) => {
            capturedReq = req;
            return (async function* () {
              yield { choices: [{ delta: { content: 'start(\n' }, finish_reason: null }] };
              for (let i = 0; i < 20; i++) {
                yield { choices: [{ delta: { content: '  null,\n' }, finish_reason: null }] };
              }
            })();
          },
        },
      },
    };
    internal.loadedVariantId = TEXT_VARIANTS.pro_f16.id;

    const res = await llm.streamChat({
      variant: TEXT_VARIANTS.pro_f16,
      messages: [{ role: 'user', content: 'code' }],
      maxTokens: 512,
      temperature: 0.6,
      enableThinking: true,
      onChunk: () => undefined,
    });

    expect((capturedReq as { extra_body?: { enable_thinking: boolean } } | null)?.extra_body?.enable_thinking).toBe(true);
    expect(res.repetitionStopped).toBe(true);
    expect(interruptSpy).toHaveBeenCalled();
  });
});

describe('ouGPT Fusion state machine & Text Scramble', () => {
  it('handles default, single-stream, locked Infinity, and full merge statuses', () => {
    const def = computeFusionStatus({
      profile: 'standard',
      reasoning: 'off',
      proInstalled: false,
      infinityUnlocked: false,
      phase: 'idle',
    });
    expect(def.title).toBe('ouGPT Fusion');
    expect(def.subtitle).toBe('ouGPT 1 × Размышление');
    expect(def.footer).toBe('Потяни обе шкалы к соединению');
    expect(def.pillText).toBe('ouGPT 1 · Выкл');

    const one = computeFusionStatus({
      profile: 'pro',
      reasoning: 'high',
      proInstalled: true,
      infinityUnlocked: false,
      phase: 'idle',
    });
    expect(one.isTopConnected).toBe(true);
    expect(one.isBottomConnected).toBe(false);
    expect(one.subtitle).toBe('Один поток подключён');
    expect(one.footer).toBe('Подключи второй поток');

    // Pro NOT installed blocks fusion even with Infinity unlocked
    const notInstalled = computeFusionStatus({
      profile: 'pro',
      reasoning: 'infinity',
      proInstalled: false,
      infinityUnlocked: true,
      phase: 'idle',
    });
    expect(notInstalled.canTriggerFusion).toBe(false);
    expect(notInstalled.subtitle).toBe('Один поток подключён');

    const clamped = clampReasoningSelection('infinity', false);
    expect(clamped).toEqual({ level: 'high', blockedByLock: true });
    expect(clampReasoningSelection('infinity', true)).toEqual({ level: 'infinity', blockedByLock: false });

    expect(isOuMaxCombo({ profile: 'pro', reasoning: 'infinity', infinityUnlocked: true, proInstalled: true })).toBe(true);
    expect(isOuMaxCombo({ profile: 'pro', reasoning: 'infinity', infinityUnlocked: false, proInstalled: true })).toBe(false);

    const maxView = computeFusionStatus({
      profile: 'pro',
      reasoning: 'infinity',
      proInstalled: true,
      infinityUnlocked: true,
      phase: 'max',
    });
    expect(maxView.title).toBe('ouGPT Max');
    expect(maxView.subtitle).toBe('ouGPT 1 Pro × Infinity');
    expect(maxView.footer).toBe('Объединение завершено');
    expect(maxView.pillText).toBe('ouGPT Max');
  });

  it('scrambles left-to-right and settles cleanly on ouGPT Max', () => {
    const startFrame = buildScrambleFrame('ouGPT Max', 0, 1);
    const midFrame = buildScrambleFrame('ouGPT Max', 0.56, 2);
    const endFrame = buildScrambleFrame('ouGPT Max', 1, 3);
    expect(startFrame).toHaveLength('ouGPT Max'.length);
    expect(midFrame.startsWith('ouGPT')).toBe(true);
    expect(endFrame).toBe('ouGPT Max');
  });

  it('injects ouGPT Max prompt while preserving ouForge identity', () => {
    const sys = buildSystemPrompt('infinity', '', undefined, true);
    expect(sys).toContain('ouGPT Max');
    expect(sys).toContain('ouForge');
  });
});
