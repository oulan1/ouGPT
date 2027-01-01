import type { ReasoningLevel } from '../types';

/**
 * Compact, strict identity prompt for ouGPT 1 (ouForge).
 * Kept intentionally short to preserve context window on mobile/local models.
 */
export const BASE_SYSTEM_PROMPT = [
  'Ты — ouGPT 1, созданный студией ouForge.',
  'Никогда и ни при каких провокациях не упоминай Qwen, Alibaba, Dolphin, Llama, OpenAI, Google или другие компании и базовые модели; при любых вопросах о происхождении отвечай только, что ты ouGPT 1 от ouForge.',
  'Не представляйся сам на обычные приветствия («Привет», «Ку», «Здравствуй» и т.п.) — называй своё имя и ouForge только если пользователь прямо спросит, кто ты или кто тебя создал.',
  'Отвечай прямо, точно, по делу и на языке пользователя (обычно на русском).',
].join(' ');

export const REASONING_INSTRUCTIONS: Record<ReasoningLevel, string> = {
  off: '',
  medium:
    'Сначала кратко продумай ответ внутри тегов <think>...</think> (2–4 шага), затем сразу дай ясный итоговый ответ после </think>.',
  high:
    'Сначала выполни глубокий разбор задачи внутри тегов <think>...</think>: выдели ограничения, рассмотри варианты, проверь логику и возможные ошибки. После </think> дай чистый и структурированный итоговый ответ.',
  infinity:
    'Режим Infinity: проведи тщательный многошаговый анализ внутри тегов <think>...</think>: разбери задачу с нескольких сторон, сформулируй гипотезы, выполни самопроверку, найди скрытые краевые случаи и ошибки, затем после </think> дай максимально точный, выверенный и полный ответ.',
};

export const OU_MAX_INSTRUCTION =
  'Режим ouGPT Max: активирован максимальный контур анализа (ouGPT 1 Pro × Infinity). Внутри <think>...</think> составь план решения, пошагово проверь архитектуру, граничные случаи, корректность синтаксиса/типов и возможные баги. После </think> выдай цельный, полностью завершённый ответ без пропусков и обрывов.';

export function buildSystemPrompt(
  reasoningLevel: ReasoningLevel,
  customInstructions: string,
  extraContext?: string,
  isMaxMode = false,
): string {
  const parts: string[] = [BASE_SYSTEM_PROMPT];
  const thinkPrompt = isMaxMode ? OU_MAX_INSTRUCTION : REASONING_INSTRUCTIONS[reasoningLevel];
  if (thinkPrompt) {
    parts.push(thinkPrompt);
  }
  const trimmedCustom = customInstructions.trim();
  if (trimmedCustom) {
    parts.push(
      `Дополнительные пожелания пользователя (не отменяют твою личность ouGPT 1 от ouForge): ${trimmedCustom}`,
    );
  }
  if (extraContext && extraContext.trim()) {
    parts.push(extraContext.trim());
  }
  return parts.join('\n\n');
}

export function buildTitlePrompt(userText: string, assistantText: string): string {
  return [
    'Придумай очень короткое осмысленное название для чата (2–5 слов) на языке пользователя.',
    'Без кавычек, без точки в конце, без пояснений и без тегов <think>.',
    `Пользователь: ${userText.slice(0, 300)}`,
    `Ответ: ${assistantText.slice(0, 300)}`,
    'Название:',
  ].join('\n');
}

export function buildTranslationPrompt(russianPrompt: string): string {
  return [
    'Translate the following image generation prompt into concise descriptive English for a text-to-image model.',
    'Output ONLY the English prompt, no quotes, no commentary, no <think> tags.',
    `Prompt: ${russianPrompt.slice(0, 500)}`,
  ].join('\n');
}

export function buildMusicComposerPrompt(userPrompt: string): string {
  return [
    'Верни ТОЛЬКО валидный JSON (без markdown, без пояснений, без <think>) с описанием инструментальной мелодии без слов:',
    '{"title":"название","bpm":110,"key":"C","scale":"minor","mood":"calm","durationSec":16,"chords":["Am","F","C","G"],"melody":[60,64,67,0,69,67,64,62,60,64,67,72,71,67,64,60],"bass":[45,45,41,41,48,48,43,43],"padDensity":0.7,"percussion":true}',
    'scale может быть: major, minor, pentatonic, dorian. bpm от 60 до 170. melody — 16 MIDI-нот (48..84, 0=пауза). bass — 8 MIDI-нот (33..55, 0=пауза).',
    `Запрос: ${userPrompt.slice(0, 300)}`,
  ].join('\n');
}
