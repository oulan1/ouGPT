import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getEffectiveContextWindow,
  getImageSpec,
  getMusicApproxBytes,
  getMusicSpec,
  getVisionSpec,
  GIB,
  MUSIC_MODELS,
  resolveMusicDtype,
  resolveVariantForProfile,
  TEXT_VARIANTS,
} from '../src/config/models';
import { detectHardware } from '../src/core/hardware';
import { DEFAULT_SETTINGS } from '../src/core/storage';

describe('resolveVariantForProfile & shader-f16 fallback', () => {
  it('enables all 3 uncensored profiles with raised context windows when shader-f16 is supported', () => {
    const mini = resolveVariantForProfile('mini', true);
    const std = resolveVariantForProfile('standard', true);
    const pro = resolveVariantForProfile('pro', true);

    expect(mini.enabled).toBe(true);
    expect(mini.variant.quant).toBe('q4f16_1');
    expect(mini.variant.supportsNativeThinking).toBe(false);
    expect(mini.variant.contextWindowSize).toBe(8192);
    expect(mini.variant.overrides?.context_window_size).toBe(8192);

    expect(std.enabled).toBe(true);
    expect(std.variant.quant).toBe('q4f16_1');
    expect(std.variant.supportsNativeThinking).toBe(true);
    expect(std.variant.contextWindowSize).toBe(8192);
    expect(std.variant.overrides?.context_window_size).toBe(8192);

    expect(pro.enabled).toBe(true);
    expect(pro.variant.quant).toBe('q4f16_1');
    expect(pro.variant.family).toBe('qwen3_5');
    expect(pro.variant.supportsNativeThinking).toBe(true);
    expect(pro.variant.contextWindowSize).toBe(16384);
    expect(pro.variant.overrides?.context_window_size).toBe(16384);
    expect(pro.variant.overrides?.max_history_size).toBe(1);
    expect(pro.variant.overrides?.conv_config?.stop_token_ids).toEqual([248046, 248044]);
    expect(pro.variant.overrides?.prefill_chunk_size).toBe(1024);
  });

  it('honors preferredVariantId when compatible and falls back when f16 is missing', () => {
    const coder = resolveVariantForProfile('standard', true, 'ougpt-1-code-q4f16');
    expect(coder.enabled).toBe(true);
    expect(coder.variant.id).toBe('ougpt-1-code-q4f16');

    const pro7b = resolveVariantForProfile('pro', true, 'ougpt-1-pro-7b-q4f16');
    expect(pro7b.enabled).toBe(true);
    expect(pro7b.variant.id).toBe('ougpt-1-pro-7b-q4f16');

    // Preferred f16 variant without shader-f16 falls back to f32 standard
    const fallback = resolveVariantForProfile('standard', false, 'ougpt-1-code-q4f16');
    expect(fallback.enabled).toBe(true);
    expect(fallback.variant.quant).toBe('q4f32_1');

    // Explicit f32 Qwen3.5 option works without shader-f16
    const q35f32 = resolveVariantForProfile('standard', false, 'ougpt-1-lite-f32');
    expect(q35f32.enabled).toBe(true);
    expect(q35f32.variant.id).toBe('ougpt-1-lite-f32');

    // Ignore mismatched profile ID
    const wrongProfile = resolveVariantForProfile('mini', true, 'ougpt-1-pro-7b-q4f16');
    expect(wrongProfile.variant.id).toBe(TEXT_VARIANTS.mini_f16.id);
  });

  it('allows ONLY standard f32 variants and blocks Mini/Pro when shader-f16 is missing', () => {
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

  it('selects valid MusicGen per-module dtypes and sizes for f16 and non-f16', () => {
    const v1 = getMusicSpec('music-gen-v1');
    expect(resolveMusicDtype(v1, true)).toEqual({
      text_encoder: 'q4f16',
      decoder_model_merged: 'q4',
      encodec_decode: 'q4f16',
    });
    expect(resolveMusicDtype(v1, false)).toBe('q4');
    expect(getMusicApproxBytes(v1, true)).toBeLessThan(getMusicApproxBytes(v1, false));

    const v2 = MUSIC_MODELS.find((m) => m.id === 'music-gen-v2')!;
    expect(resolveMusicDtype(v2, true)).toBe('q4f16');
    expect(resolveMusicDtype(v2, false)).toBe('q4');
  });

  it('provides upgraded Vision defaults, dual Image models, and clean DEFAULT_SETTINGS', () => {
    expect(getVisionSpec('desktop').id).toBe('vision-qwen25-3b');
    expect(getVisionSpec('mobile').id).toBe('vision-smol-500m');
    expect(getVisionSpec('desktop', 'vision-qwen35-4b').disableThinking).toBe(true);
    expect(getImageSpec('image-sdxs-512').vaeScalingFactor).toBe(1);
    expect(getImageSpec('image-sd-turbo').vaeScalingFactor).toBeCloseTo(0.18215, 5);
    expect(getImageSpec('image-sd-turbo').hiddenDim).toBe(1024);
    expect(DEFAULT_SETTINGS.modelDefaults?.musicMode).toBe('synth');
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

  it('enables ultra-light mobile fallback without shader-f16 and caps mobile context safely', () => {
    const mobileNoF16 = resolveVariantForProfile('mini', false, undefined, 'mobile');
    expect(mobileNoF16.enabled).toBe(true);
    expect(mobileNoF16.variant.id).toBe(TEXT_VARIANTS.mini_05b_f32.id);
    expect(mobileNoF16.variant.quant).toBe('q4f32_1');
    expect(mobileNoF16.variant.vramGB).toBeLessThan(1.2);

    expect(getEffectiveContextWindow(TEXT_VARIANTS.mini_f16, 'desktop')).toBe(8192);
    expect(getEffectiveContextWindow(TEXT_VARIANTS.mini_f16, 'mobile', false)).toBe(4096);
    expect(getEffectiveContextWindow(TEXT_VARIANTS.mini_f16, 'mobile', true)).toBe(2048);
    expect(TEXT_VARIANTS.mini_f16.overrides?.prefill_chunk_size).toBe(1024);
    expect(TEXT_VARIANTS.standard_f16.overrides?.prefill_chunk_size).toBe(1024);
  });

  it('disables ouGPT Image 1 when WebGPU is unavailable', async () => {
    stubDesktopEnv({ hasWebGPU: false, hasShaderF16: false });
    const hw = await detectHardware();
    expect(hw.imageSupported).toBe(false);
    expect(hw.imageDisabledReason).toContain('WebGPU');
  });

  it('recommends ultra-light 0.5B on mobile with unknown RAM and catches low storage buffer limits', async () => {
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: true }),
      screen: { width: 390 },
      innerWidth: 390,
    });
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile Chrome/130.0.0.0',
      gpu: {
        requestAdapter: async () => ({
          features: new Set(['shader-f16']),
          limits: {
            maxBufferSize: 512 * 1024 * 1024,
            maxStorageBufferBindingSize: 128 * 1024 * 1024,
            maxStorageBuffersPerShaderStage: 8,
            maxComputeWorkgroupStorageSize: 32768,
          },
          info: { vendor: 'qualcomm', architecture: 'adreno', description: 'Adreno', device: '' },
        }),
      },
    });
    const hw = await detectHardware();
    expect(hw.deviceKind).toBe('mobile');
    expect(hw.recommendedProfile).toBe('mini');
    expect(hw.recommendedVariantId).toBe(TEXT_VARIANTS.mini_dolphin_05b_f16.id);
    expect(hw.webgpuUnsupportedReason).toContain('storage-буферов');
  });

  it('falls back to requestAdapter() without options when high-performance returns null on mobile', async () => {
    const requestAdapter = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        features: new Set([]),
        limits: {
          maxBufferSize: 512 * 1024 * 1024,
          maxStorageBufferBindingSize: 256 * 1024 * 1024,
          maxStorageBuffersPerShaderStage: 10,
          maxComputeWorkgroupStorageSize: 32768,
        },
        info: { vendor: 'arm', architecture: 'mali', description: 'Mali', device: '' },
      });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: true }),
      screen: { width: 390 },
      innerWidth: 390,
    });
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile Chrome/130.0.0.0',
      gpu: { requestAdapter },
    });
    const hw = await detectHardware();
    expect(requestAdapter).toHaveBeenCalledTimes(2);
    expect(hw.hasWebGPU).toBe(true);
    expect(hw.hasShaderF16).toBe(false);
    expect(hw.recommendedProfile).toBe('mini');
    expect(hw.recommendedVariantId).toBe(TEXT_VARIANTS.mini_05b_f32.id);
    expect(hw.webgpuUnsupportedReason).toBeNull();
  });
});
