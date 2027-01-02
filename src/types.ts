export type ModelProfileId = 'mini' | 'standard' | 'pro';
export type ReasoningLevel = 'off' | 'medium' | 'high' | 'infinity';
export type DeviceKind = 'mobile' | 'desktop';
export type MusicEngineMode = 'synth' | 'neural';

export interface TextModelVariant {
  id: string; // WebLLM model_id (internal)
  profileId: ModelProfileId;
  displayName: 'ouGPT 1 Mini' | 'ouGPT 1' | 'ouGPT 1 Pro';
  optionLabel: string;
  shortHint: string;
  defaultForProfile?: boolean;
  family: 'qwen2' | 'qwen3' | 'qwen3_5';
  quant: 'q4f16_1' | 'q4f32_1';
  requiresF16: boolean;
  supportsNativeThinking: boolean;
  modelUrl: string;
  modelLibUrl: string;
  weightsBytes: number;
  vramGB: number;
  contextWindowSize: number;
  description: string;
  overrides?: {
    context_window_size?: number;
    prefill_chunk_size?: number;
    max_history_size?: number;
    conv_config?: {
      stop_token_ids?: number[];
      stop_str?: string[];
    };
  };
}

export type VisionModelKind = 'smolvlm' | 'qwen2_5_vl' | 'qwen3_vl' | 'qwen3_5_vl' | 'gemma3';

export interface VisionModelSpec {
  id: string;
  displayName: string;
  shortHint: string;
  repoId: string;
  approxBytesF16: number;
  approxBytesF32: number;
  f16Dtype: 'q4f16';
  f32Dtype: 'q4';
  kind: VisionModelKind;
  deviceTarget: 'mobile' | 'desktop' | 'all';
  defaultFor?: DeviceKind;
  disableThinking?: boolean;
  maxEdgePx: number;
  singleShardWarning?: string;
}

export interface ImageModelSpec {
  id: string;
  displayName: string;
  shortHint: string;
  repoId: string;
  cacheName: string;
  approxBytes: number;
  isDefault?: boolean;
  files: {
    textEncoder: string;
    unet: string;
    vaeDecoder: string;
    vocab: string;
    merges: string;
  };
  hiddenDim: number;
  vaeScalingFactor: number;
  sigma: number;
  timestep: number;
  size: number;
  unetMatchKey?: string;
}

export type MusicDtypeConfig =
  | 'q4f16'
  | 'q4'
  | {
      text_encoder: 'q4f16' | 'q4';
      decoder_model_merged: 'q4f16' | 'q4';
      encodec_decode: 'q4f16' | 'q4';
    };

export interface MusicModelSpec {
  id: string;
  displayName: string;
  shortHint: string;
  repoId: string;
  approxBytesF16: number;
  approxBytesF32: number;
  dtypeF16: MusicDtypeConfig;
  dtypeF32: MusicDtypeConfig;
  isDefault?: boolean;
}

export interface ModuleModelDefaults {
  miniVariantId: string;
  standardVariantId: string;
  proVariantId: string;
  visionModelId: string;
  imageModelId: string;
  musicModelId: string;
  musicMode: MusicEngineMode;
}

export interface HardwareProfile {
  deviceKind: DeviceKind;
  hasWebGPU: boolean;
  hasShaderF16: boolean;
  maxBufferSize: number;
  maxStorageBufferBindingSize?: number;
  maxStorageBuffersPerShaderStage?: number;
  webgpuUnsupportedReason?: string | null;
  deviceMemoryGB: number | null;
  adapterLabel: string;
  adapterVendor: string;
  isDiscreteLikely: boolean;
  isWeakDevice: boolean;
  recommendedProfile: ModelProfileId | null;
  recommendedVariantId: string | null;
  imageSupported: boolean;
  imageDisabledReason: string | null;
  musicNeuralSupported: boolean;
  contextBudgetTokens: number;
}

export interface UserProfile {
  nickname: string;
  avatarBlob: Blob | null;
  avatarMime: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SubscriptionState {
  deviceId: string;
  licenseKey: string | null;
  plan: 'free' | 'infinity';
  activatedAt: number | null;
}

export interface AppSettings {
  customInstructions: string;
  selectedProfile: ModelProfileId;
  reasoningLevel: ReasoningLevel;
  sidebarCollapsed: boolean;
  webSearchEnabled: boolean;
  modelDefaults?: Partial<ModuleModelDefaults>;
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'text';
  extractedText?: string;
  imageBlob?: Blob;
  imagePreviewUrl?: string; // transient runtime URL, not persisted
  visionDescription?: string;
}

export interface SearchSource {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface GeneratedMedia {
  kind: 'image' | 'audio';
  mimeType: string;
  blob: Blob;
  filename: string;
  prompt: string;
  translatedPrompt?: string;
  engineLabel: 'ouGPT Image 1' | 'ouGPT Image 1 Turbo' | 'ouGPT 1' | 'ouGPT Music 1';
  durationSec?: number;
  bpm?: number;
  url?: string; // transient runtime object URL
}

export interface ChatMessage {
  id: string;
  chatId: string;
  role: 'user' | 'assistant';
  content: string;
  thinking?: string;
  reasoningLevel?: ReasoningLevel;
  thinkingMs?: number;
  createdAt: number;
  modelName?: string;
  isMaxMode?: boolean;
  stopReason?: 'stop' | 'length' | 'repetition';
  visionNotes?: Array<{ name: string; text: string }>;
  attachments?: Array<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
    kind: 'image' | 'text';
    extractedText?: string;
    visionDescription?: string;
    imageBlob?: Blob;
  }>;
  sources?: SearchSource[];
  media?: GeneratedMedia;
  error?: string;
  aborted?: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  pinned: boolean;
  customTitled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ModelDownloadState {
  status: 'idle' | 'downloading' | 'ready' | 'completing' | 'error';
  progress: number; // 0..100
  text: string;
  error?: string;
}

export interface InstalledModuleInfo {
  id: string;
  displayName: string;
  kind: 'llm' | 'vision' | 'image' | 'music';
  approxBytes: number;
  cacheNames: string[];
}

export type ToolMenuAction = 'upload' | 'search' | 'image' | 'music';

export interface MusicComposition {
  title: string;
  bpm: number;
  key: string;
  scale: 'major' | 'minor' | 'pentatonic' | 'dorian';
  mood: string;
  durationSec: number;
  chords: string[];
  melody: number[]; // MIDI note offsets or absolute MIDI notes (0 = rest)
  bass: number[]; // MIDI notes (0 = rest)
  padDensity: number; // 0..1
  percussion: boolean;
}
