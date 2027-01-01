import { describe, expect, it } from 'vitest';
import { resolveVariantForProfile } from '../src/config/models';

describe('resolveVariantForProfile & shader-f16 fallback', () => {
  it('enables all 3 uncensored profiles when shader-f16 is supported', () => {
    const mini = resolveVariantForProfile('mini', true);
    const std = resolveVariantForProfile('standard', true);
    const pro = resolveVariantForProfile('pro', true);

    expect(mini.enabled).toBe(true);
    expect(mini.variant.quant).toBe('q4f16_1');
    expect(mini.variant.supportsNativeThinking).toBe(false);
    expect(mini.variant.contextWindowSize).toBe(4096);
    expect(mini.variant.overrides?.context_window_size).toBe(4096);

    expect(std.enabled).toBe(true);
    expect(std.variant.quant).toBe('q4f16_1');
    expect(std.variant.supportsNativeThinking).toBe(true);
    expect(std.variant.contextWindowSize).toBe(4096);
    expect(std.variant.overrides?.context_window_size).toBe(4096);

    expect(pro.enabled).toBe(true);
    expect(pro.variant.quant).toBe('q4f16_1');
    expect(pro.variant.supportsNativeThinking).toBe(false);
    expect(pro.variant.contextWindowSize).toBe(8192);
    expect(pro.variant.overrides?.context_window_size).toBe(8192);
    expect(pro.variant.overrides?.conv_config?.stop_token_ids).toEqual([151645, 151643]);
    expect(pro.variant.overrides?.prefill_chunk_size).toBe(1024);
  });

  it('allows ONLY ouGPT 1 (q4f32_1 uncensored) and blocks Mini/Pro when shader-f16 is missing', () => {
    const mini = resolveVariantForProfile('mini', false);
    const std = resolveVariantForProfile('standard', false);
    const pro = resolveVariantForProfile('pro', false);

    expect(mini.enabled).toBe(false);
    expect(mini.disabledReason).toContain('shader-f16');

    expect(std.enabled).toBe(true);
    expect(std.variant.quant).toBe('q4f32_1');
    expect(std.variant.modelUrl).toContain('Qwen3-4B-abliterated-q4f32_1-MLC');
    expect(std.variant.supportsNativeThinking).toBe(true);
    expect(std.variant.contextWindowSize).toBe(4096);
    expect(std.variant.overrides?.context_window_size).toBe(4096);

    expect(pro.enabled).toBe(false);
    expect(pro.disabledReason).toContain('shader-f16');
  });
});
