import type {
  AppSettings,
  DeviceKind,
  ImageModelSpec,
  ModelProfileId,
  MusicDtypeConfig,
  MusicModelSpec,
  ReasoningLevel,
  TextModelVariant,
  VisionModelSpec,
} from '../types';

const WASM_BASE =
  'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/';

export const MIB = 1024 * 1024;
export const GIB = 1024 * 1024 * 1024;

export const TEXT_VARIANTS: Record<string, TextModelVariant> = {
  // ===== Mini slot =====
  mini_f16: {
    id: 'ougpt-1-mini-q4f16',
    profileId: 'mini',
    displayName: 'ouGPT 1 Mini',
    optionLabel: 'ouGPT 1 Mini',
    shortHint: 'быстрая · без цензуры · 8K',
    defaultForProfile: true,
    family: 'qwen2',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: false,
    modelUrl: 'https://huggingface.co/Akatukisatuki/Qwen2.5-1.5B-abliterated-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen2-1.5B-Instruct-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(828.3 * MIB),
    vramGB: 1.85,
    contextWindowSize: 8192,
    description: 'Компактная и быстрая модель для смартфонов и лёгких ноутбуков',
    overrides: {
      context_window_size: 8192,
      prefill_chunk_size: 1024,
    },
  },
  mini_dolphin_05b_f16: {
    id: 'ougpt-1-lite-q4f16',
    profileId: 'mini',
    displayName: 'ouGPT 1 Mini',
    optionLabel: 'ouGPT 1 Lite',
    shortHint: 'сверхлёгкая · для любых телефонов · без цензуры',
    family: 'qwen2',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: false,
    modelUrl: 'https://huggingface.co/Jay0628/Dolphin3.0-Qwen2.5-0.5B-MLC-q4f16_1',
    modelLibUrl: `${WASM_BASE}Qwen2-0.5B-Instruct-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(265.1 * MIB),
    vramGB: 0.92,
    contextWindowSize: 4096,
    description: 'Самая лёгкая модель (~0.92 GiB VRAM) для смартфонов с ограниченной памятью',
    overrides: {
      context_window_size: 4096,
      prefill_chunk_size: 1024,
      conv_config: {
        stop_token_ids: [151645, 151643],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
  mini_qwen3_06b_f16: {
    id: 'ougpt-1-lite-think-q4f16',
    profileId: 'mini',
    displayName: 'ouGPT 1 Mini',
    optionLabel: 'ouGPT 1 Lite Think',
    shortHint: 'очень лёгкая · размышления · без цензуры',
    family: 'qwen3',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/Jay0628/Qwen3-0.6B-abliterated-MLC-q4f16_1',
    modelLibUrl: `${WASM_BASE}Qwen3-0.6B-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(319.8 * MIB),
    vramGB: 1.37,
    contextWindowSize: 4096,
    description: 'Ультралёгкая модель с нативным размышлением для смартфонов',
    overrides: {
      context_window_size: 4096,
      prefill_chunk_size: 1024,
      conv_config: {
        stop_token_ids: [151645, 151643],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
  mini_05b_f32: {
    id: 'ougpt-1-lite-q4f32',
    profileId: 'mini',
    displayName: 'ouGPT 1 Mini',
    optionLabel: 'ouGPT 1 Lite (f32)',
    shortHint: 'без shader-f16 · для телефонов',
    family: 'qwen2',
    quant: 'q4f32_1',
    requiresF16: false,
    supportsNativeThinking: false,
    modelUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f32_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen2-0.5B-Instruct-q4f32_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(265.1 * MIB),
    vramGB: 1.04,
    contextWindowSize: 4096,
    description: 'Совместимая сверхлёгкая модель (~1.04 GiB VRAM) для телефонов без shader-f16',
    overrides: {
      context_window_size: 4096,
      prefill_chunk_size: 1024,
    },
  },
  mini_qwen35_2b_f16: {
    id: 'ougpt-1-mini-v2-q4f16',
    profileId: 'mini',
    displayName: 'ouGPT 1 Mini',
    optionLabel: 'ouGPT 1 Mini v2',
    shortHint: 'умнее · без цензуры · низкий KV · 8K',
    family: 'qwen3_5',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/RaiseRuntimeError/Huihui-Qwen3.5-2B-abliterated-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3.5-2B-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(1010.2 * MIB),
    vramGB: 1.9,
    contextWindowSize: 8192,
    description: 'Компактная модель нового поколения с экономичным кэшем контекста',
    overrides: {
      context_window_size: 8192,
      prefill_chunk_size: 1024,
      max_history_size: 1,
      conv_config: {
        stop_token_ids: [248046, 248044],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
  mini_qwen3_17b_f16: {
    id: 'ougpt-1-mini-think-q4f16',
    profileId: 'mini',
    displayName: 'ouGPT 1 Mini',
    optionLabel: 'ouGPT 1 Mini Think',
    shortHint: 'нативное размышление · 8K',
    family: 'qwen3',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(923.2 * MIB),
    vramGB: 2.05,
    contextWindowSize: 8192,
    description: 'Лёгкая модель с нативным режимом размышлений',
    overrides: {
      context_window_size: 8192,
      conv_config: {
        stop_token_ids: [151645, 151643],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },

  // ===== Standard slot =====
  standard_f16: {
    id: 'ougpt-1-q4f16',
    profileId: 'standard',
    displayName: 'ouGPT 1',
    optionLabel: 'ouGPT 1',
    shortHint: 'баланс · без цензуры · 8K',
    defaultForProfile: true,
    family: 'qwen3',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/Akatukisatuki/Qwen3-4B-abliterated-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3-4B-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(2158.1 * MIB),
    vramGB: 3.98,
    contextWindowSize: 8192,
    description: 'Сбалансированная модель с нативным режимом размышлений',
    overrides: {
      context_window_size: 8192,
      prefill_chunk_size: 1024,
    },
  },
  standard_f32: {
    id: 'ougpt-1-q4f32',
    profileId: 'standard',
    displayName: 'ouGPT 1',
    optionLabel: 'ouGPT 1 (f32)',
    shortHint: 'без shader-f16 · без цензуры · 4K',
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
      prefill_chunk_size: 1024,
    },
  },
  standard_coder_3b_f16: {
    id: 'ougpt-1-code-q4f16',
    profileId: 'standard',
    displayName: 'ouGPT 1',
    optionLabel: 'ouGPT 1 Code',
    shortHint: 'для кода · быстрая · 8K',
    family: 'qwen2',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: false,
    modelUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen2.5-3B-Instruct-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(1655.8 * MIB),
    vramGB: 2.55,
    contextWindowSize: 8192,
    description: 'Специализированная модель для генерации и отладки кода',
    overrides: {
      context_window_size: 8192,
      conv_config: {
        stop_token_ids: [151643, 151645],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
  standard_qwen35_4b_f32: {
    id: 'ougpt-1-lite-f32',
    profileId: 'standard',
    displayName: 'ouGPT 1',
    optionLabel: 'ouGPT 1 v2 (f32)',
    shortHint: 'без shader-f16 · низкий KV · 8K',
    family: 'qwen3_5',
    quant: 'q4f32_1',
    requiresF16: false,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f32_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3.5-4B-q4f32_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(2257.5 * MIB),
    vramGB: 3.9,
    contextWindowSize: 8192,
    description: 'Совместимый вариант без shader-f16 с увеличенным окном контекста',
    overrides: {
      context_window_size: 8192,
      prefill_chunk_size: 1024,
      max_history_size: 1,
      conv_config: {
        stop_token_ids: [248046, 248044],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },

  // ===== Pro slot =====
  pro_f16: {
    id: 'ougpt-1-pro-q4f16',
    profileId: 'pro',
    displayName: 'ouGPT 1 Pro',
    optionLabel: 'ouGPT 1 Pro',
    shortHint: 'облегчённая · быстрая · 16K · без цензуры',
    defaultForProfile: true,
    family: 'qwen3_5',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/kamekichi1231/Huihui-Qwen3.5-4B-abliterated-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(2257.5 * MIB),
    vramGB: 4.15,
    contextWindowSize: 16384,
    description: 'Облегчённая и быстрая флагманская модель с нативным размышлением и контекстом 16K',
    overrides: {
      context_window_size: 16384,
      prefill_chunk_size: 1024,
      max_history_size: 1,
      conv_config: {
        stop_token_ids: [248046, 248044],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
  pro_qwen35_4b_f16: {
    id: 'ougpt-1-pro-core-q4f16',
    profileId: 'pro',
    displayName: 'ouGPT 1 Pro',
    optionLabel: 'ouGPT 1 Pro Core',
    shortHint: 'облегчённая · 16K · мультиязычная',
    family: 'qwen3_5',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(2257.5 * MIB),
    vramGB: 4.15,
    contextWindowSize: 16384,
    description: 'Стабильная мультиязычная модель с контекстом 16K и низким расходом VRAM',
    overrides: {
      context_window_size: 16384,
      prefill_chunk_size: 1024,
      max_history_size: 1,
      conv_config: {
        stop_token_ids: [248046, 248044],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
  pro_dolphin_7b_f16: {
    id: 'ougpt-1-pro-7b-q4f16',
    profileId: 'pro',
    displayName: 'ouGPT 1 Pro',
    optionLabel: 'ouGPT 1 Pro 7B',
    shortHint: 'тяжёлая · без цензуры · 8K',
    family: 'qwen2',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: false,
    modelUrl: 'https://huggingface.co/Leyten/dolphin-2.9.2-qwen2-7b-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen2-7B-Instruct-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(4085.8 * MIB),
    vramGB: 5.11,
    contextWindowSize: 8192,
    description: 'Классическая 7B модель без ограничений для мощных видеокарт',
    overrides: {
      context_window_size: 8192,
      prefill_chunk_size: 1024,
      conv_config: {
        stop_token_ids: [151645, 151643],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
  pro_coder_7b_f16: {
    id: 'ougpt-1-pro-code-q4f16',
    profileId: 'pro',
    displayName: 'ouGPT 1 Pro',
    optionLabel: 'ouGPT 1 Pro Code',
    shortHint: 'тяжёлая · эксперт по коду · 8K',
    family: 'qwen2',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: false,
    modelUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-Coder-7B-Instruct-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen2-7B-Instruct-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(4085.8 * MIB),
    vramGB: 5.11,
    contextWindowSize: 8192,
    description: 'Мощная специализированная модель для сложных программных задач',
    overrides: {
      context_window_size: 8192,
      prefill_chunk_size: 1024,
      conv_config: {
        stop_token_ids: [151643, 151645],
        stop_str: ['<|im_end|>', '<|endoftext|>'],
      },
    },
  },
  pro_qwen3_8b_f16: {
    id: 'ougpt-1-pro-8b-q4f16',
    profileId: 'pro',
    displayName: 'ouGPT 1 Pro',
    optionLabel: 'ouGPT 1 Pro 8B',
    shortHint: 'тяжёлая · мощное размышление · 8K',
    family: 'qwen3',
    quant: 'q4f16_1',
    requiresF16: true,
    supportsNativeThinking: true,
    modelUrl: 'https://huggingface.co/mlc-ai/Qwen3-8B-q4f16_1-MLC',
    modelLibUrl: `${WASM_BASE}Qwen3-8B-q4f16_1_cs1k-webgpu.wasm`,
    weightsBytes: Math.round(4394.3 * MIB),
    vramGB: 5.7,
    contextWindowSize: 8192,
    description: 'Крупная 8B модель с глубоким нативным режимом размышлений',
    overrides: {
      context_window_size: 8192,
      prefill_chunk_size: 1024,
      conv_config: {
        stop_token_ids: [151643, 151645],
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

export function listVariantsForProfile(profileId: ModelProfileId): TextModelVariant[] {
  return Object.values(TEXT_VARIANTS).filter((v) => v.profileId === profileId);
}

export function getTextVariantById(id: string | undefined | null): TextModelVariant | null {
  if (!id) return null;
  return Object.values(TEXT_VARIANTS).find((v) => v.id === id) ?? null;
}

export function resolveVariantForProfile(
  profileId: ModelProfileId,
  hasShaderF16: boolean,
  preferredVariantId?: string | null,
  deviceKind: DeviceKind = 'desktop',
): { variant: TextModelVariant; enabled: boolean; disabledReason: string | null } {
  const preferred = getTextVariantById(preferredVariantId);

  if (!hasShaderF16) {
    if (preferred && preferred.profileId === profileId && !preferred.requiresF16) {
      return { variant: preferred, enabled: true, disabledReason: null };
    }
    if (profileId === 'standard') {
      return { variant: TEXT_VARIANTS.standard_f32, enabled: true, disabledReason: null };
    }
    if (profileId === 'mini' && deviceKind === 'mobile') {
      return { variant: TEXT_VARIANTS.mini_05b_f32, enabled: true, disabledReason: null };
    }
    const base =
      preferred && preferred.profileId === profileId
        ? preferred
        : profileId === 'mini'
          ? TEXT_VARIANTS.mini_f16
          : TEXT_VARIANTS.pro_f16;
    return {
      variant: base,
      enabled: false,
      disabledReason: 'Требуется поддержка shader-f16 в WebGPU',
    };
  }

  if (preferred && preferred.profileId === profileId) {
    return { variant: preferred, enabled: true, disabledReason: null };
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

export function getEffectiveContextWindow(
  variant: TextModelVariant,
  deviceKind: DeviceKind,
  compactMobileContext = false,
): number {
  if (deviceKind === 'mobile') {
    const cap = compactMobileContext ? 2048 : 4096;
    return Math.min(variant.contextWindowSize, cap);
  }
  return variant.contextWindowSize;
}

export const VISION_MODELS: VisionModelSpec[] = [
  {
    id: 'vision-smol-500m',
    displayName: 'ouGPT Vision 1 Lite',
    shortHint: 'лёгкая · для смартфонов',
    repoId: 'HuggingFaceTB/SmolVLM-500M-Instruct',
    approxBytesF16: Math.round(341.1 * MIB),
    approxBytesF32: Math.round(462.6 * MIB),
    f16Dtype: 'q4f16',
    f32Dtype: 'q4',
    kind: 'smolvlm',
    deviceTarget: 'mobile',
    defaultFor: 'mobile',
    maxEdgePx: 768,
  },
  {
    id: 'vision-qwen25-3b',
    displayName: 'ouGPT Vision 1 HD',
    shortHint: 'умная · точное распознавание (ПК)',
    repoId: 'onnx-community/Qwen2.5-VL-3B-Instruct-ONNX',
    approxBytesF16: Math.round(2436.4 * MIB),
    approxBytesF32: Math.round(2941.1 * MIB),
    f16Dtype: 'q4f16',
    f32Dtype: 'q4',
    kind: 'qwen2_5_vl',
    deviceTarget: 'desktop',
    defaultFor: 'desktop',
    maxEdgePx: 1024,
    singleShardWarning: 'Содержит крупный файл ~1.7 GiB — рекомендуется ПК от 8 GiB ОЗУ',
  },
  {
    id: 'vision-qwen3-2b',
    displayName: 'ouGPT Vision 1',
    shortHint: 'быстрая · компактная',
    repoId: 'onnx-community/Qwen3-VL-2B-Instruct-ONNX',
    approxBytesF16: Math.round(1309.5 * MIB),
    approxBytesF32: Math.round(1450.4 * MIB),
    f16Dtype: 'q4f16',
    f32Dtype: 'q4',
    kind: 'qwen3_vl',
    deviceTarget: 'all',
    maxEdgePx: 896,
  },
  {
    id: 'vision-qwen35-2b',
    displayName: 'ouGPT Vision 1 v2 Lite',
    shortHint: 'точная · новое поколение',
    repoId: 'onnx-community/Qwen3.5-2B-ONNX-OPT',
    approxBytesF16: Math.round(1507.7 * MIB),
    approxBytesF32: Math.round(1670.9 * MIB),
    f16Dtype: 'q4f16',
    f32Dtype: 'q4',
    kind: 'qwen3_5_vl',
    deviceTarget: 'desktop',
    disableThinking: true,
    maxEdgePx: 896,
    singleShardWarning: 'Содержит файл ~1.0 GiB',
  },
  {
    id: 'vision-qwen35-4b',
    displayName: 'ouGPT Vision 1 Pro',
    shortHint: 'мощная · высокая точность (ПК)',
    repoId: 'onnx-community/Qwen3.5-4B-ONNX-OPT',
    approxBytesF16: Math.round(2510.7 * MIB),
    approxBytesF32: Math.round(2598.5 * MIB),
    f16Dtype: 'q4f16',
    f32Dtype: 'q4',
    kind: 'qwen3_5_vl',
    deviceTarget: 'desktop',
    disableThinking: true,
    maxEdgePx: 1024,
    singleShardWarning: 'Крупный единый шард ~1.97 GiB — требуется мощный ПК',
  },
  {
    id: 'vision-gemma3-4b',
    displayName: 'ouGPT Vision 1 Ultra',
    shortHint: 'глубокое описание · детали (ПК)',
    repoId: 'onnx-community/gemma-3-4b-it-ONNX',
    approxBytesF16: Math.round(2690.3 * MIB),
    approxBytesF32: Math.round(3111.5 * MIB),
    f16Dtype: 'q4f16',
    f32Dtype: 'q4',
    kind: 'gemma3',
    deviceTarget: 'desktop',
    maxEdgePx: 1024,
    singleShardWarning: 'Крупный единый шард ~1.9 GiB — рекомендуется ПК от 12 GiB ОЗУ',
  },
];

export const IMAGE_MODELS: ImageModelSpec[] = [
  {
    id: 'image-sdxs-512',
    displayName: 'ouGPT Image 1',
    shortHint: 'быстрая · 1 шаг · 512×512',
    repoId: 'skillsafeai/sdxs-512-dreamshaper-onnx-webgpu',
    cacheName: 'ougpt-image-sdxs-v1',
    approxBytes: Math.round(841.3 * MIB),
    isDefault: true,
    files: {
      textEncoder: 'https://huggingface.co/skillsafeai/sdxs-512-dreamshaper-onnx-webgpu/resolve/main/text_encoder.onnx',
      unet: 'https://huggingface.co/skillsafeai/sdxs-512-dreamshaper-onnx-webgpu/resolve/main/unet.onnx',
      vaeDecoder: 'https://huggingface.co/skillsafeai/sdxs-512-dreamshaper-onnx-webgpu/resolve/main/vae_decoder.onnx',
      vocab: 'https://huggingface.co/skillsafeai/sdxs-512-dreamshaper-onnx-webgpu/resolve/main/tokenizer/vocab.json',
      merges: 'https://huggingface.co/skillsafeai/sdxs-512-dreamshaper-onnx-webgpu/resolve/main/tokenizer/merges.txt',
    },
    hiddenDim: 768,
    vaeScalingFactor: 1,
    sigma: 14.614646911621094,
    timestep: 999,
    size: 512,
    unetMatchKey: 'unet.onnx',
  },
  {
    id: 'image-sd-turbo',
    displayName: 'ouGPT Image 1 Turbo',
    shortHint: 'высокое качество · 1 шаг · 512×512',
    repoId: 'Younicorn/sd-turbo-ONNX',
    cacheName: 'ougpt-image-sdturbo-v1',
    approxBytes: Math.round(1626.1 * MIB),
    files: {
      textEncoder: 'https://huggingface.co/Younicorn/sd-turbo-ONNX/resolve/main/onnx/text_encoder_q4f16.onnx',
      unet: 'https://huggingface.co/Younicorn/sd-turbo-ONNX/resolve/main/onnx/unet_q4f16.onnx',
      vaeDecoder: 'https://huggingface.co/Younicorn/sd-turbo-ONNX/resolve/main/onnx/vae_decoder_q4f16.onnx',
      vocab: 'https://huggingface.co/schmuell/sd-turbo-ort-web/resolve/main/tokenizer/vocab.json',
      merges: 'https://huggingface.co/schmuell/sd-turbo-ort-web/resolve/main/tokenizer/merges.txt',
    },
    hiddenDim: 1024,
    vaeScalingFactor: 0.18215,
    sigma: 14.614641229333643,
    timestep: 999,
    size: 512,
    unetMatchKey: 'unet_q4f16.onnx',
  },
];

export const MUSIC_MODELS: MusicModelSpec[] = [
  {
    id: 'music-gen-v1',
    displayName: 'ouGPT Music 1',
    shortHint: 'стабильная · гибрид q4f16/q4',
    repoId: 'Xenova/musicgen-small',
    approxBytesF16: Math.round(439.8 * MIB),
    approxBytesF32: Math.round(548.3 * MIB),
    dtypeF16: {
      text_encoder: 'q4f16',
      decoder_model_merged: 'q4',
      encodec_decode: 'q4f16',
    },
    dtypeF32: 'q4',
    isDefault: true,
  },
  {
    id: 'music-gen-v2',
    displayName: 'ouGPT Music 1 Compact',
    shortHint: 'компактная · полный q4f16',
    repoId: 'harisnaeem/musicgen-small-ONNX',
    approxBytesF16: Math.round(395.1 * MIB),
    approxBytesF32: Math.round(548.3 * MIB),
    dtypeF16: 'q4f16',
    dtypeF32: 'q4',
  },
];

export const MODULE_MODELS = {
  vision: {
    displayName: 'ouGPT Vision 1' as const,
    mobile: VISION_MODELS.find((m) => m.id === 'vision-smol-500m')!,
    desktop: VISION_MODELS.find((m) => m.id === 'vision-qwen25-3b')!,
  },
  image: IMAGE_MODELS[0],
  music: MUSIC_MODELS[0],
} as const;

export function getVisionSpec(deviceKind: DeviceKind, preferredId?: string | null): VisionModelSpec {
  if (preferredId) {
    const found = VISION_MODELS.find((m) => m.id === preferredId);
    if (found) return found;
  }
  return deviceKind === 'mobile' ? MODULE_MODELS.vision.mobile : MODULE_MODELS.vision.desktop;
}

export function getImageSpec(preferredId?: string | null): ImageModelSpec {
  if (preferredId) {
    const found = IMAGE_MODELS.find((m) => m.id === preferredId);
    if (found) return found;
  }
  return IMAGE_MODELS[0];
}

export function getMusicSpec(preferredId?: string | null): MusicModelSpec {
  if (preferredId) {
    const found = MUSIC_MODELS.find((m) => m.id === preferredId);
    if (found) return found;
  }
  return MUSIC_MODELS[0];
}

export function resolveMusicDtype(spec: MusicModelSpec, hasShaderF16: boolean): MusicDtypeConfig {
  return hasShaderF16 ? spec.dtypeF16 : spec.dtypeF32;
}

export function getMusicApproxBytes(spec: MusicModelSpec, hasShaderF16: boolean): number {
  return hasShaderF16 ? spec.approxBytesF16 : spec.approxBytesF32;
}

export function getPreferredVariantIdForProfile(
  profileId: ModelProfileId,
  settings: Pick<AppSettings, 'modelDefaults'>,
): string | undefined {
  const md = settings.modelDefaults;
  if (!md) return undefined;
  if (profileId === 'mini') return md.miniVariantId;
  if (profileId === 'standard') return md.standardVariantId;
  return md.proVariantId;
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
    maxTokensDesktop: 4096,
    maxTokensMobile: 2048,
    temperature: 0.7,
    lockedByDefault: false,
  },
  medium: {
    label: 'Средний',
    shortHint: 'Краткий пошаговый анализ',
    maxTokensDesktop: 6144,
    maxTokensMobile: 2560,
    temperature: 0.65,
    lockedByDefault: false,
  },
  high: {
    label: 'Высокий',
    shortHint: 'Глубокий разбор и проверка',
    maxTokensDesktop: 6144,
    maxTokensMobile: 3072,
    temperature: 0.6,
    lockedByDefault: false,
  },
  infinity: {
    label: 'Infinity',
    shortHint: 'Многошаговый разбор и самопроверка',
    maxTokensDesktop: 8192,
    maxTokensMobile: 4096,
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
