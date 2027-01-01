import { GIB, MIB, resolveVariantForProfile } from '../config/models';
import type { DeviceKind, HardwareProfile, ModelProfileId } from '../types';

function detectDeviceKind(): DeviceKind {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobileUA = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const coarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const smallViewport = typeof window !== 'undefined' && Math.min(window.screen.width, window.innerWidth) <= 820;
  if (isMobileUA || (coarsePointer && smallViewport)) {
    return 'mobile';
  }
  return 'desktop';
}

function isLikelyDiscreteGpu(vendor: string, label: string, maxBufferSize: number): boolean {
  const combined = `${vendor} ${label}`.toLowerCase();
  if (/nvidia|geforce|rtx|gtx|radeon rx|rx \d{4}|arc a\d{3}|apple m[1-9]|m\d pro|m\d max|m\d ultra/.test(combined)) {
    return true;
  }
  // Integrated chips typically expose smaller buffers or Intel UHD/Iris / Adreno / Mali
  if (/mali|adreno|powervr|swiftshader|llvmpipe|uhd|hd graphics/.test(combined)) {
    return false;
  }
  return maxBufferSize >= 2 * GIB;
}

export async function detectHardware(): Promise<HardwareProfile> {
  const deviceKind = detectDeviceKind();
  const deviceMemoryRaw =
    typeof navigator !== 'undefined' && 'deviceMemory' in navigator
      ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory)
      : NaN;
  const deviceMemoryGB = Number.isFinite(deviceMemoryRaw) && deviceMemoryRaw > 0 ? deviceMemoryRaw : null;

  let hasWebGPU = false;
  let hasShaderF16 = false;
  let maxBufferSize = 0;
  let adapterVendor = '';
  let adapterLabel = 'Не определено';

  if (typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter) {
        hasWebGPU = true;
        hasShaderF16 = adapter.features.has('shader-f16');
        maxBufferSize = adapter.limits?.maxBufferSize ?? 0;

        // `adapter.info` is the modern WebGPU property; older Chromium used `requestAdapterInfo()`.
        let info: GPUAdapterInfo | undefined = adapter.info;
        if (
          !info &&
          'requestAdapterInfo' in adapter &&
          typeof (adapter as GPUAdapter & { requestAdapterInfo?: () => Promise<GPUAdapterInfo> }).requestAdapterInfo ===
            'function'
        ) {
          try {
            info = await (
              adapter as GPUAdapter & { requestAdapterInfo: () => Promise<GPUAdapterInfo> }
            ).requestAdapterInfo();
          } catch {
            info = undefined;
          }
        }
        if (info) {
          adapterVendor = info.vendor || '';
          const parts = [info.vendor, info.architecture, info.description || info.device].filter(Boolean);
          adapterLabel = parts.length > 0 ? parts.join(' · ') : 'WebGPU адаптер';
        } else {
          adapterLabel = 'WebGPU адаптер';
        }
      }
    } catch {
      hasWebGPU = false;
    }
  }

  const isDiscreteLikely = isLikelyDiscreteGpu(adapterVendor, adapterLabel, maxBufferSize);
  const isWeakDevice =
    !hasWebGPU ||
    (deviceKind === 'mobile' && (deviceMemoryGB !== null ? deviceMemoryGB < 6 : maxBufferSize < 512 * MIB)) ||
    (maxBufferSize > 0 && maxBufferSize < 256 * MIB);

  let recommendedProfile: ModelProfileId | null = null;
  let recommendedVariantId: string | null = null;

  if (hasWebGPU) {
    if (!hasShaderF16) {
      recommendedProfile = 'standard';
    } else if (deviceKind === 'mobile') {
      recommendedProfile = 'mini';
    } else if (
      isDiscreteLikely &&
      maxBufferSize >= 1 * GIB &&
      (deviceMemoryGB === null || deviceMemoryGB >= 8)
    ) {
      recommendedProfile = 'pro';
    } else {
      recommendedProfile = 'standard';
    }
    recommendedVariantId = resolveVariantForProfile(recommendedProfile, hasShaderF16).variant.id;
  }

  let imageSupported = hasWebGPU && hasShaderF16 && !isWeakDevice;
  let imageDisabledReason: string | null = null;
  if (!hasWebGPU) {
    imageSupported = false;
    imageDisabledReason = 'Требуется WebGPU для локальной генерации изображений';
  } else if (!hasShaderF16) {
    imageSupported = false;
    imageDisabledReason = 'Требуется поддержка shader-f16 в WebGPU';
  } else if (isWeakDevice) {
    imageSupported = false;
    imageDisabledReason =
      deviceKind === 'mobile'
        ? 'Отключено на слабых мобильных GPU для защиты памяти устройства'
        : 'Недостаточно видеопамяти (maxBufferSize) для ouGPT Image 1';
  }

  const musicNeuralSupported =
    hasWebGPU && (deviceKind === 'desktop' || (deviceMemoryGB !== null && deviceMemoryGB >= 6));

  const contextBudgetTokens =
    deviceKind === 'mobile'
      ? 4096
      : recommendedProfile === 'pro'
        ? 12288
        : 8192;

  return {
    deviceKind,
    hasWebGPU,
    hasShaderF16,
    maxBufferSize,
    deviceMemoryGB,
    adapterLabel,
    adapterVendor,
    isDiscreteLikely,
    isWeakDevice,
    recommendedProfile,
    recommendedVariantId,
    imageSupported,
    imageDisabledReason,
    musicNeuralSupported,
    contextBudgetTokens,
  };
}
