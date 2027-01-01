import type { DeviceKind, ModelProfileId, ReasoningLevel, TextModelVariant } from '../types';

const WASM_BASE =
  'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/';

export const MIB = 1024 * 1024;
export const GIB = 1024 * 1024 * 1024;

export const TEXT_VARIANTS: Record<string, TextModelVariant> = {
  mini_f16: {
    id: 'ougpt-1-mini-q4f16',
    profileId: 'mini',
    displayName: 'ouGPT 1 Mini',
    family: 'qwen2',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: false,
    modelUrl: 'https://huggingface.co/Akatukisatuki/Qwen2.5-1.5B-abliterated-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen2-1.5B-Instruct-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(828.3 * MIB),
    vramGB: 1.63,
    contextWindowSize: 4096,
    description: 'Компактная и быстрая модель для смартфонов и лёгких ноутбуков',
    overrides: {
      context_window_size: 4096,
    },
  },
  standard_f16: {
    id: 'ougpt-1-q4f16',
    profileId: 'standard',
    displayName: 'ouGPT 1',
    family: 'qwen3',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/Akatukisatuki/Qwen3-4B-abliterated-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3-4B-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(2158.1 * MIB),
    vramGB: 3.43,
    contextWindowSize: 4096,
    description: 'Сбалансированная модель с нативным режимом размышлений',
    overrides: {
      context_window_size: 4096,
    },
  },
  standard_f32: {
    id: 'ougpt-1-q4f32',
    profileId: 'standard',
    displayName: 'ouGPT 1',
    family: 'qwen3',
    quant: 'q4f32_1',
    requiresF16: false,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/Akatukisatuki/Qwen3-4B-abliterated-q4f32_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3-4B-q4f32_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(2158.1 * MIB),
    vramGB: 4.33,
    contextWindowSize: 4096,
    description: 'Совместимый режим без shader-f16 (~4.33 GiB VRAM)',
    overrides: {
      context_window_size: 4096,
    },
  },
  pro_f16: {
    id: 'ougpt-1-pro-q4f16',
    profileId: 'pro',
    displayName: 'ouGPT 1 Pro',
    family: 'qwen2',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: false,
    modelUrl: 'https://huggingface.co/Leyten/dolphin-2.9.2-qwen2-7b-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen2-7B-Instruct-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(4085.8 * MIB),
    vramGB: 5.11,
    contextWindowSize: 8192,
    description: 'Флагманская модель для ПК с дискретной видеокартой',
    overrides: {
      context_window_size: 8192,
      prefill_chunk_size: 1024,
      conv_config: {
        stop_token_ids: [151645, 151643],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
};

export const ORDERED_PROFILES: Array<{
  profileId: ModelProfileId;
  displayName: 'ouGPT 1 Mini' | 'ouGPT 1' | 'ouGPT 1 Pro';
}> = [
  { profileId: 'mini', displayName: 'ouGPT 1 Mini' },
  { profileId: 'standard', displayName: 'ouGPT 1' },
  { profileId: 'pro', displayName: 'ouGPT 1 Pro' },
];

export function resolveVariantForProfile(
  profileId: ModelProfileId,
  hasShaderF16: boolean,
): { variant: TextModelVariant; enabled: boolean; disabledReason: string | null } {
  if (!hasShaderF16) {
    if (profileId === 'standard') {
      return { variant: TEXT_VARIANTS.standard_f32, enabled: true, disabledReason: null };
    }
    const base = profileId === 'mini' ? TEXT_VARIANTS.mini_f16 : TEXT_VARIANTS.pro_f16;
    return {
      variant: base,
      enabled: false,
      disabledReason: 'Требуется поддержка shader-f16 в WebGPU',
    };
  }
  switch (profileId) {
    case 'mini':
      return { variant: TEXT_VARIANTS.mini_f16, enabled: true, disabledReason: null };
    case 'standard':
      return { variant: TEXT_VARIANTS.standard_f16, enabled: true, disabledReason: null };
    case 'pro':
      return { variant: TEXT_VARIANTS.pro_f16, enabled: true, disabledReason: null };
  }
}

export const MODULE_MODELS = {
  vision: {
    displayName: 'ouGPT Vision 1' as const,
    mobile: {
      repoId: 'HuggingFaceTB/SmolVLM-500M-Instruct',
      approxBytes: Math.round(341.1 * MIB),
      dtype: 'q4f16' as const,
      kind: 'smolvlm' as const,
    },
    desktop: {
      repoId: 'onnx-community/Qwen3-VL-2B-Instruct-ONNX',
      approxBytes: Math.round(1309.5 * MIB),
      dtype: 'q4f16' as const,
      kind: 'qwen3_vl' as const,
    },
  },
  image: {
    displayName: 'ouGPT Image 1' as const,
    repoId: 'skillsafeai/sdxs-512-dreamshaper-onnx-webgpu',
    baseUrl: 'https://huggingface.co/skillsafeai/sdxs-512-dreamshaper-onnx-webgpu/resolve/main/',
    cacheName: 'ougpt-image-sdxs-v1',
    approxBytes: Math.round(841.3 * MIB),
    files: {
      textEncoder: 'text_encoder.onnx',
      unet: 'unet.onnx',
      vaeDecoder: 'vae_decoder.onnx',
      vocab: 'tokenizer/vocab.json',
      merges: 'tokenizer/merges.txt',
    },
    sigma: 14.614646911621094,
    timestep: 999,
    size: 512,
  },
  music: {
    displayName: 'ouGPT Music 1' as const,
    repoId: 'Xenova/musicgen-small',
    approxBytes: Math.round(606.1 * MIB),
    dtype: 'q4f16' as const,
  },
} as const;

export function getVisionSpec(deviceKind: DeviceKind) {
  return deviceKind === 'mobile' ? MODULE_MODELS.vision.mobile : MODULE_MODELS.vision.desktop;
}

export const REASONING_META: Record<
  ReasoningLevel,
  {
    label: string;
    shortHint: string;
    maxTokensDesktop: number;
    maxTokensMobile: number;
    temperature: number;
    lockedByDefault: boolean;
  }
> = {
  off: {
    label: 'Выкл',
    shortHint: 'Прямой быстрый ответ',
    maxTokensDesktop: 1536,
    maxTokensMobile: 1024,
    temperature: 0.7,
    lockedByDefault: false,
  },
  medium: {
    label: 'Средний',
    shortHint: 'Краткий пошаговый анализ',
    maxTokensDesktop: 2048,
    maxTokensMobile: 1280,
    temperature: 0.65,
    lockedByDefault: false,
  },
  high: {
    label: 'Высокий',
    shortHint: 'Глубокий разбор и проверка',
    maxTokensDesktop: 3072,
    maxTokensMobile: 1792,
    temperature: 0.6,
    lockedByDefault: false,
  },
  infinity: {
    label: 'Infinity',
    shortHint: 'Многошаговый разбор и самопроверка',
    maxTokensDesktop: 4096,
    maxTokensMobile: 2560,
    temperature: 0.55,
    lockedByDefault: true,
  },
};

export const MAX_AVATAR_BYTES = 8 * MIB;
export const MAX_TEXT_FILE_BYTES = 10 * MIB;
export const MAX_IMAGE_FILE_BYTES = 12 * MIB;
export const ADMIN_PASSCODE = '1234';
export const ADMIN_CLICK_TARGET = 10;
export const ADMIN_CLICK_RESET_MS = 900;
