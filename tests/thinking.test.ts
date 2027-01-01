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
});
