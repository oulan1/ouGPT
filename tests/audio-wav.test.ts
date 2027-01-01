import { describe, expect, it } from 'vitest';
import {
  buildFallbackComposition,
  encodeWavPCM16,
  parseMusicCompositionJson,
} from '../src/core/audio-synth';

describe('audio-synth WAV encoder & composition parser', () => {
  it('writes valid RIFF/WAVE PCM16 header and clamps out-of-range samples', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 2.5, -3.0, 1.0]);
    const buf = encodeWavPCM16(samples, 44100, 2);
    const view = new DataView(buf);
    const tag = (off: number) =>
      String.fromCharCode(
        view.getUint8(off),
        view.getUint8(off + 1),
        view.getUint8(off + 2),
        view.getUint8(off + 3),
      );

    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(tag(12)).toBe('fmt ');
    expect(tag(36)).toBe('data');
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(2); // stereo
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
    expect(view.getUint32(40, true)).toBe(samples.length * 2);

    // Verify clamping on sample index 3 (+2.5 -> +32767) and index 4 (-3.0 -> -32768)
    expect(view.getInt16(44 + 3 * 2, true)).toBe(0x7fff);
    expect(view.getInt16(44 + 4 * 2, true)).toBe(-0x8000);
  });

  it('parses valid JSON wrapped in <think> and markdown fences', () => {
    const raw =
      '<think>selecting calm chords</think>\n```json\n{"title":"Night Pulse","bpm":118,"key":"A","scale":"dorian","mood":"synth","durationSec":20,"chords":["Am","F","C","G"],"melody":[60,64,67,72],"bass":[45,41],"padDensity":0.8,"percussion":true}\n```';
    const parsed = parseMusicCompositionJson(raw, 'синтвейв');
    expect(parsed.title).toBe('Night Pulse');
    expect(parsed.bpm).toBe(118);
    expect(parsed.scale).toBe('dorian');
    expect(parsed.chords).toEqual(['Am', 'F', 'C', 'G']);
  });

  it('falls back cleanly on broken JSON and clamps extreme BPM/duration', () => {
    const fallback = parseMusicCompositionJson('невалидный текст', 'спокойная ночь под дождём');
    expect(fallback.bpm).toBeGreaterThanOrEqual(60);
    expect(fallback.bpm).toBeLessThanOrEqual(170);
    expect(fallback.melody.length).toBeGreaterThanOrEqual(4);
    expect(fallback.percussion).toBe(false);

    const synth = buildFallbackComposition('энергичный киберпанк синт');
    expect(synth.percussion).toBe(true);
    expect(synth.bpm).toBeGreaterThan(100);
  });
});
