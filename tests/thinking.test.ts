import { describe, expect, it } from 'vitest';
import {
  cleanModelPlainText,
  parseThinkStream,
  stripThinkingBlocks,
} from '../src/core/thinking';

describe('thinking stream parser & stripper', () => {
  it('handles normal text without think tags', () => {
    const res = parseThinkStream('Привет! Чем могу помочь?');
    expect(res).toEqual({
      thinking: '',
      content: 'Привет! Чем могу помочь?',
      isThinking: false,
      hasThinkBlock: false,
    });
  });

  it('holds back partial <think> and </think> tags during streaming', () => {
    expect(parseThinkStream('Отв<thi')).toEqual({
      thinking: '',
      content: 'Отв',
      isThinking: false,
      hasThinkBlock: false,
    });
    expect(parseThinkStream('<think>Анализирую шаг 1</thi')).toEqual({
      thinking: 'Анализирую шаг 1',
      content: '',
      isThinking: true,
      hasThinkBlock: true,
    });
  });

  it('separates active think block and collapses once closed', () => {
    const active = parseThinkStream('<think>Думаю над алгоритмом');
    expect(active.isThinking).toBe(true);
    expect(active.hasThinkBlock).toBe(true);
    expect(active.thinking).toBe('Думаю над алгоритмом');
    expect(active.content).toBe('');

    const done = parseThinkStream('<think>Шаг 1\nШаг 2</think>\n\nГотовый ответ.');
    expect(done.isThinking).toBe(false);
    expect(done.hasThinkBlock).toBe(true);
    expect(done.thinking).toBe('Шаг 1\nШаг 2');
    expect(done.content).toBe('Готовый ответ.');
  });

  it('suppresses empty Qwen3 <think>\\n\\n</think>\\n\\n prefix cleanly', () => {
    const res = parseThinkStream('<think>\n\n</think>\n\nПривет!', true);
    expect(res.hasThinkBlock).toBe(false);
    expect(res.thinking).toBe('');
    expect(res.content).toBe('Привет!');
  });

  it('strips think blocks and dangling unclosed think tags from history', () => {
    expect(stripThinkingBlocks('<think>секретная мысль</think>\n\nФинал')).toBe('Финал');
    expect(stripThinkingBlocks('Часть 1 <think>оборвалось на полслове')).toBe('Часть 1');
    expect(stripThinkingBlocks('<THINK>CAPS</THINK> Ответ')).toBe('Ответ');
    expect(cleanModelPlainText('<think>x</think>  «Название чата»  ')).toBe('Название чата');
  });

  it('concatenates multiple think blocks in one response', () => {
    const res = parseThinkStream('<think>A</think>1<think>B</think>2');
    expect(res.thinking).toBe('AB');
    expect(res.content).toBe('12');
    expect(res.isThinking).toBe(false);
  });

  it('ignores literal <think> and </think> inside markdown fenced code blocks', () => {
    const fenced = 'Пример:\n```xml\n<think>\nвнутри кода\n</think>\n```\nГотово.';
    expect(parseThinkStream(fenced)).toEqual({
      thinking: '',
      content: fenced,
      isThinking: false,
      hasThinkBlock: false,
    });
    expect(stripThinkingBlocks(fenced)).toBe(fenced);

    const streamingUnclosed = '```html\n<think>не закрыто\n<thi';
    expect(parseThinkStream(streamingUnclosed)).toEqual({
      thinking: '',
      content: streamingUnclosed,
      isThinking: false,
      hasThinkBlock: false,
    });

    const mixed =
      '<think>План 1</think>\n```md\n<think>пример</think>\n```\n<think>План 2</think>Итог.';
    expect(parseThinkStream(mixed)).toEqual({
      thinking: 'План 1План 2',
      content: '```md\n<think>пример</think>\n```\nИтог.',
      isThinking: false,
      hasThinkBlock: true,
    });
    expect(stripThinkingBlocks(mixed)).toBe('```md\n<think>пример</think>\n```\nИтог.');

    const nestedFourTicks = '````md\n```\n<think>inside 4</think>\n```\n````\nТекст <think>обрыв';
    expect(stripThinkingBlocks(nestedFourTicks)).toBe(
      '````md\n```\n<think>inside 4</think>\n```\n````\nТекст',
    );

    const sameLine = '```<think>``` после <think>мысль</think>ответ';
    expect(parseThinkStream(sameLine)).toEqual({
      thinking: 'мысль',
      content: '```<think>``` после ответ',
      isThinking: false,
      hasThinkBlock: true,
    });
  });

  it('preserves trailing partial tag text in stripThinkingBlocks', () => {
    expect(stripThinkingBlocks('Ответ <thi')).toBe('Ответ <thi');
    expect(stripThinkingBlocks('a < b')).toBe('a < b');
  });

  it('ignores <think> inside inline code spans, tilde fences, and fences right after </think>', () => {
    const inlineSpan = 'Используйте `<think>` и `</think>` для рассуждений.';
    expect(parseThinkStream(inlineSpan)).toEqual({
      thinking: '',
      content: inlineSpan,
      isThinking: false,
      hasThinkBlock: false,
    });
    expect(stripThinkingBlocks(inlineSpan)).toBe(inlineSpan);

    const midLineTriple = 'Пример: ```<think>``` конец';
    expect(parseThinkStream(midLineTriple)).toEqual({
      thinking: '',
      content: midLineTriple,
      isThinking: false,
      hasThinkBlock: false,
    });
    expect(stripThinkingBlocks(midLineTriple)).toBe(midLineTriple);

    const tildeFence = '~~~xml\n<think>\nвнутри\n</think>\n~~~\nГотово.';
    expect(parseThinkStream(tildeFence)).toEqual({
      thinking: '',
      content: tildeFence,
      isThinking: false,
      hasThinkBlock: false,
    });
    expect(stripThinkingBlocks(tildeFence)).toBe(tildeFence);

    const nestedTildeInFourTicks = '~~~~md\n~~~\n<think>x</think>\n~~~\n~~~~\n<think>real</think>OK';
    expect(stripThinkingBlocks(nestedTildeInFourTicks)).toBe(
      '~~~~md\n~~~\n<think>x</think>\n~~~\n~~~~\nOK',
    );

    const backtickInsideTilde = '~~~md\n<think>x</think>\n```\n<think>y</think>\n~~~\n<think>real</think>OK';
    expect(stripThinkingBlocks(backtickInsideTilde)).toBe(
      '~~~md\n<think>x</think>\n```\n<think>y</think>\n~~~\nOK',
    );

    const immediatelyAfterClose = '<think>План</think>```xml\n<think>пример</think>\n```';
    expect(parseThinkStream(immediatelyAfterClose)).toEqual({
      thinking: 'План',
      content: '```xml\n<think>пример</think>\n```',
      isThinking: false,
      hasThinkBlock: true,
    });
    expect(stripThinkingBlocks(immediatelyAfterClose)).toBe('```xml\n<think>пример</think>\n```');

    expect(parseThinkStream('```<think>`')).toEqual({
      thinking: '',
      content: '```<think>`',
      isThinking: false,
      hasThinkBlock: false,
    });
    expect(parseThinkStream('```<think>``')).toEqual({
      thinking: '',
      content: '```<think>``',
      isThinking: false,
      hasThinkBlock: false,
    });

    const inlineAndReal = 'Тег `<think>` описан, <think>секрет</think>Ответ.';
    expect(parseThinkStream(inlineAndReal)).toEqual({
      thinking: 'секрет',
      content: 'Тег `<think>` описан, Ответ.',
      isThinking: false,
      hasThinkBlock: true,
    });

    const strayBacktickAndReal = 'don`t <think>мысль</think>Ответ.';
    expect(parseThinkStream(strayBacktickAndReal)).toEqual({
      thinking: 'мысль',
      content: 'don`t Ответ.',
      isThinking: false,
      hasThinkBlock: true,
    });
  });
});
