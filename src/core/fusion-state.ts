import type { ModelProfileId, ReasoningLevel } from '../types';

export const PROFILE_ORDER: readonly ModelProfileId[] = ['mini', 'standard', 'pro'];
export const REASONING_ORDER: readonly ReasoningLevel[] = ['off', 'medium', 'high', 'infinity'];

export const PROFILE_DISPLAY: Record<ModelProfileId, string> = {
  mini: 'ouGPT 1 Mini',
  standard: 'ouGPT 1',
  pro: 'ouGPT 1 Pro',
};

export const REASONING_DISPLAY: Record<ReasoningLevel, string> = {
  off: 'Выкл',
  medium: 'Средний',
  high: 'Высокий',
  infinity: 'Infinity',
};

export type FusionPhase = 'idle' | 'sync' | 'merge' | 'scramble' | 'max';

export interface FusionStatusInput {
  profile: ModelProfileId;
  reasoning: ReasoningLevel;
  proInstalled: boolean;
  infinityUnlocked: boolean;
  phase: FusionPhase;
}

export interface FusionStatusView {
  isTopConnected: boolean;
  isBottomConnected: boolean;
  canTriggerFusion: boolean;
  isMaxActive: boolean;
  title: string;
  subtitle: string;
  footer: string;
  pillText: string;
}

export function isOuMaxCombo(params: {
  profile: ModelProfileId;
  reasoning: ReasoningLevel;
  infinityUnlocked: boolean;
  proInstalled?: boolean;
}): boolean {
  if (params.profile !== 'pro' || params.reasoning !== 'infinity') return false;
  if (!params.infinityUnlocked) return false;
  if (params.proInstalled === false) return false;
  return true;
}

export function clampReasoningSelection(
  target: ReasoningLevel,
  infinityUnlocked: boolean,
): { level: ReasoningLevel; blockedByLock: boolean } {
  if (target === 'infinity' && !infinityUnlocked) {
    return { level: 'high', blockedByLock: true };
  }
  return { level: target, blockedByLock: false };
}

export function computeFusionStatus(input: FusionStatusInput): FusionStatusView {
  const isTopConnected = input.profile === 'pro' && input.proInstalled;
  const isBottomConnected = input.reasoning === 'infinity' && input.infinityUnlocked;
  const canTriggerFusion = isTopConnected && isBottomConnected;
  const isMaxActive = canTriggerFusion && input.phase === 'max';

  const modelName = PROFILE_DISPLAY[input.profile];
  const reasonName = REASONING_DISPLAY[input.reasoning];
  const pillText = canTriggerFusion
    ? 'ouGPT Max'
    : `${modelName} · ${reasonName}`;

  if (input.phase === 'sync') {
    return {
      isTopConnected: true,
      isBottomConnected: true,
      canTriggerFusion: true,
      isMaxActive: false,
      title: 'ouGPT Fusion',
      subtitle: 'Слияние двух потоков',
      footer: 'Синхронизация моделей…',
      pillText: 'ouGPT Max',
    };
  }
  if (input.phase === 'merge') {
    return {
      isTopConnected: true,
      isBottomConnected: true,
      canTriggerFusion: true,
      isMaxActive: false,
      title: 'ouGPT Fusion',
      subtitle: 'Синхронизация активна',
      footer: 'Объединение потоков…',
      pillText: 'ouGPT Max',
    };
  }
  if (input.phase === 'scramble') {
    return {
      isTopConnected: true,
      isBottomConnected: true,
      canTriggerFusion: true,
      isMaxActive: false,
      title: 'ouGPT Max',
      subtitle: 'Расшифровка модели…',
      footer: 'Активация ядра…',
      pillText: 'ouGPT Max',
    };
  }
  if (isMaxActive) {
    return {
      isTopConnected: true,
      isBottomConnected: true,
      canTriggerFusion: true,
      isMaxActive: true,
      title: 'ouGPT Max',
      subtitle: 'ouGPT 1 Pro × Infinity',
      footer: 'Объединение завершено',
      pillText: 'ouGPT Max',
    };
  }

  const oneConnected = (isTopConnected && !isBottomConnected) || (!isTopConnected && isBottomConnected);
  return {
    isTopConnected,
    isBottomConnected,
    canTriggerFusion,
    isMaxActive: false,
    title: 'ouGPT Fusion',
    subtitle: oneConnected ? 'Один поток подключён' : `${modelName} × Размышление`,
    footer: oneConnected ? 'Подключи второй поток' : 'Потяни обе шкалы к соединению',
    pillText,
  };
}

export const SCRAMBLE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%&*+/<>=';

export function buildScrambleFrame(target: string, progress: number, seed: number): string {
  const clamped = Math.max(0, Math.min(1, progress));
  const lockedCount = Math.floor(clamped * target.length);
  let out = '';
  for (let i = 0; i < target.length; i++) {
    const ch = target[i];
    if (ch === ' ' || i < lockedCount) {
      out += ch;
    } else {
      const idx = Math.abs(Math.imul(seed + i * 31, 1103515245) + 12345) % SCRAMBLE_ALPHABET.length;
      out += SCRAMBLE_ALPHABET[idx];
    }
  }
  return out;
}
