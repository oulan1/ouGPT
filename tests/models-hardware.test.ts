import { afterEach, describe, expect, it, vi } from 'vitest';
import { GIB, resolveVariantForProfile } from '../src/config/models';
import { detectHardware } from '../src/core/hardware';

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

describe('detectHardware imageSupported gating', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubDesktopEnv(options: { hasWebGPU: boolean; hasShaderF16: boolean; maxBufferSize?: number }) {
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
      screen: { width: 1920 },
      innerWidth: 1440,
    });
    const gpu = options.hasWebGPU
      ? {
          requestAdapter: async () => ({
            features: new Set(options.hasShaderF16 ? ['shader-f16'] : []),
            limits: { maxBufferSize: options.maxBufferSize ?? 2 * GIB },
            info: { vendor: 'nvidia', architecture: 'ada', description: 'RTX 4070', device: '' },
          }),
        }
      : undefined;
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
      deviceMemory: 16,
      ...(gpu ? { gpu } : {}),
    });
  }

  it('disables ouGPT Image 1 when WebGPU lacks shader-f16 even on strong desktop', async () => {
    stubDesktopEnv({ hasWebGPU: true, hasShaderF16: false });
    const hw = await detectHardware();
    expect(hw.hasWebGPU).toBe(true);
    expect(hw.hasShaderF16).toBe(false);
    expect(hw.isWeakDevice).toBe(false);
    expect(hw.imageSupported).toBe(false);
    expect(hw.imageDisabledReason).toBe('Требуется поддержка shader-f16 в WebGPU');
    expect(hw.recommendedProfile).toBe('standard');
  });

  it('enables ouGPT Image 1 on strong desktop with WebGPU and shader-f16', async () => {
    stubDesktopEnv({ hasWebGPU: true, hasShaderF16: true });
    const hw = await detectHardware();
    expect(hw.hasWebGPU).toBe(true);
    expect(hw.hasShaderF16).toBe(true);
    expect(hw.imageSupported).toBe(true);
    expect(hw.imageDisabledReason).toBeNull();
  });

  it('disables ouGPT Image 1 when WebGPU is unavailable', async () => {
    stubDesktopEnv({ hasWebGPU: false, hasShaderF16: false });
    const hw = await detectHardware();
    expect(hw.imageSupported).toBe(false);
    expect(hw.imageDisabledReason).toContain('WebGPU');
  });
});
