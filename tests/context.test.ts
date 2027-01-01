import { describe, expect, it } from 'vitest';
import { buildSlidingContext, estimateTokens } from '../src/core/context';

describe('sliding context window', () => {
  it('always preserves system prompt and strips old <think> blocks from assistant turns', () => {
    const msgs = buildSlidingContext(
      'Ты — ouGPT 1, созданный студией ouForge.',
      [
        { role: 'user', content: 'Вопрос 1' },
        { role: 'assistant', content: '<think>очень длинные рассуждения</think>\n\nОтвет 1' },
        { role: 'user', content: 'Вопрос 2' },
      ],
      2048,
    );
    expect(msgs[0].role).toBe('system');
    expect(msgs[0].content).toContain('ouGPT 1');
    expect(msgs[2].content).toBe('Ответ 1');
    expect(msgs[2].content).not.toContain('<think>');
  });

  it('drops oldest turns when history exceeds token budget', () => {
    const long = 'слово '.repeat(250);
    const msgs = buildSlidingContext(
      'system',
      [
        { role: 'user', content: `СТАРЫЙ ${long}` },
        { role: 'assistant', content: `СТАРЫЙ_ОТВЕТ ${long}` },
        { role: 'user', content: 'Свежий вопрос' },
      ],
      700,
    );
    expect(msgs[0].role).toBe('system');
    expect(msgs.some((m) => m.content.includes('СТАРЫЙ'))).toBe(false);
    expect(msgs.at(-1)?.content).toBe('Свежий вопрос');
  });

  it('truncates single oversized message safely instead of dropping it', () => {
    const huge = 'а'.repeat(10000);
    const msgs = buildSlidingContext('sys', [{ role: 'user', content: huge }], 600);
    expect(msgs).toHaveLength(2);
    expect(msgs[1].content).toContain('сокращено по окну контекста');
    expect(msgs[1].content.length).toBeLessThan(huge.length);
  });

  it('counts Cyrillic tokens higher density than ASCII', () => {
    expect(estimateTokens('Привет мир')).toBeGreaterThan(estimateTokens('Hello worl'));
  });
});
