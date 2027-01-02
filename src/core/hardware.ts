import { GIB, MIB, resolveVariantForProfile, TEXT_VARIANTS } from '../config/models';
import type { DeviceKind, HardwareProfile, ModelProfileId } from '../types';

const MIN_WEBLLM_BUFFER_BYTES = 256 * MIB;
const MIN_WEBLLM_STORAGE_BINDING_BYTES = 128 * MIB;
const MIN_WEBLLM_WORKGROUP_STORAGE_BYTES = 32 * 1024;
const MIN_WEBLLM_STORAGE_BUFFERS_PER_STAGE = 10;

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
  let maxStorageBufferBindingSize = 0;
  let maxStorageBuffersPerShaderStage = 0;
  let webgpuUnsupportedReason: string | null = null;
  let adapterVendor = '';
  let adapterLabel = 'Не определено';

  if (typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu) {
    try {
      let adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      // Some Android/iOS mobile WebGPU implementations return null with powerPreference set.
      if (!adapter) {
        adapter = await navigator.gpu.requestAdapter();
      }
      if (adapter) {
        hasWebGPU = true;
        hasShaderF16 = adapter.features.has('shader-f16');
        maxBufferSize = adapter.limits?.maxBufferSize ?? 0;
        maxStorageBufferBindingSize = adapter.limits?.maxStorageBufferBindingSize ?? 0;
        maxStorageBuffersPerShaderStage = adapter.limits?.maxStorageBuffersPerShaderStage ?? 0;
        const maxWorkgroupStorageSize = adapter.limits?.maxComputeWorkgroupStorageSize ?? 0;

        if (maxBufferSize > 0 && maxBufferSize < MIN_WEBLLM_BUFFER_BYTES) {
          webgpuUnsupportedReason = `Слишком малый maxBufferSize (${Math.round(maxBufferSize / MIB)} MiB, нужно минимум 256 MiB).`;
        } else if (
          maxStorageBufferBindingSize > 0 &&
          maxStorageBufferBindingSize < MIN_WEBLLM_STORAGE_BINDING_BYTES
        ) {
          webgpuUnsupportedReason = `Слишком малый maxStorageBufferBindingSize (${Math.round(maxStorageBufferBindingSize / MIB)} MiB, нужно минимум 128 MiB).`;
        } else if (
          maxWorkgroupStorageSize > 0 &&
          maxWorkgroupStorageSize < MIN_WEBLLM_WORKGROUP_STORAGE_BYTES
        ) {
          webgpuUnsupportedReason = `Слишком малый maxComputeWorkgroupStorageSize (${maxWorkgroupStorageSize} Б, нужно 32768 Б).`;
        } else if (
          maxStorageBuffersPerShaderStage > 0 &&
          maxStorageBuffersPerShaderStage < MIN_WEBLLM_STORAGE_BUFFERS_PER_STAGE
        ) {
          webgpuUnsupportedReason = `Браузер/GPU поддерживает только ${maxStorageBuffersPerShaderStage} storage-буферов на шейдер (нужно минимум 10). Обновите браузер или ОС.`;
        }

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
    Boolean(webgpuUnsupportedReason) ||
    (deviceKind === 'mobile' && (deviceMemoryGB !== null ? deviceMemoryGB < 6 : maxBufferSize < 512 * MIB)) ||
    (maxBufferSize > 0 && maxBufferSize < MIN_WEBLLM_BUFFER_BYTES);

  let recommendedProfile: ModelProfileId | null = null;
  let recommendedVariantId: string | null = null;

  if (hasWebGPU) {
    if (!hasShaderF16) {
      recommendedProfile = deviceKind === 'mobile' ? 'mini' : 'standard';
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

    if (deviceKind === 'mobile') {
      if (!hasShaderF16) {
        recommendedVariantId = TEXT_VARIANTS.mini_05b_f32.id;
      } else if (deviceMemoryGB === null || deviceMemoryGB < 6 || isWeakDevice) {
        recommendedVariantId = TEXT_VARIANTS.mini_dolphin_05b_f16.id;
      } else {
        recommendedVariantId = TEXT_VARIANTS.mini_f16.id;
      }
    } else {
      recommendedVariantId = resolveVariantForProfile(
        recommendedProfile,
        hasShaderF16,
        undefined,
        deviceKind,
      ).variant.id;
    }
  }

  let imageSupported = hasWebGPU && hasShaderF16 && !isWeakDevice;
  let imageDisabledReason: string | null = null;
  if (!hasWebGPU) {
    imageSupported = false;
    imageDisabledReason = 'Требуется WebGPU для локальной генерации изображений';
  } else if (webgpuUnsupportedReason) {
    imageSupported = false;
    imageDisabledReason = webgpuUnsupportedReason;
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
    hasWebGPU &&
    !webgpuUnsupportedReason &&
    (deviceKind === 'desktop' || (deviceMemoryGB !== null && deviceMemoryGB >= 6));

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
    maxStorageBufferBindingSize,
    maxStorageBuffersPerShaderStage,
    webgpuUnsupportedReason,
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
