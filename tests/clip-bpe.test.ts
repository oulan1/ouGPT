import { describe, expect, it } from 'vitest';
import { ClipBpeTokenizer } from '../src/core/clip-bpe';

describe('ClipBpeTokenizer', () => {
  const miniVocab: Record<string, number> = {
    'c</w>': 1,
    'a</w>': 2,
    't</w>': 3,
    c: 4,
    a: 5,
    t: 6,
    ca: 7,
    'cat</w>': 8,
    'd': 9,
    'o': 10,
    'g</w>': 11,
  };
  const miniMerges = '#version: 0.2\nc a\nca t</w>';

  it('wraps with BOS=49406, EOS=49407 and pads to length 77', () => {
    const tok = new ClipBpeTokenizer(miniVocab, miniMerges);
    const ids = tok.encode('cat');
    expect(ids.length).toBe(77);
    expect(ids[0]).toBe(49406n);
    expect(ids[1]).toBe(8n); // merged cat</w>
    expect(ids[2]).toBe(49407n);
    expect(ids[76]).toBe(49407n);
  });

  it('handles empty input and truncates very long prompts safely to 77 tokens', () => {
    const tok = new ClipBpeTokenizer(miniVocab, miniMerges);
    const empty = tok.encode('   ');
    expect(empty.length).toBe(77);
    expect(empty[0]).toBe(49406n);
    expect(empty[1]).toBe(49407n);

    const long = tok.encode(Array(150).fill('cat').join(' '));
    expect(long.length).toBe(77);
    expect(long[0]).toBe(49406n);
    expect(long[76]).toBe(49407n);
  });
});
