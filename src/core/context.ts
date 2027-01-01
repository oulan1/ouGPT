import { stripThinkingBlocks } from './thinking';

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Rough token estimator calibrated for mixed Russian/English/code text.
 * Cyrillic typically takes ~1.8-2.4 chars/token in Qwen tokenizers.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let cyrillic = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0400 && code <= 0x04ff) cyrillic++;
  }
  const other = text.length - cyrillic;
  return Math.ceil(cyrillic / 1.9 + other / 3.4) + 4;
}

/**
 * Truncates text safely to fit within a target token budget.
 */
export function truncateToTokenBudget(text: string, maxTokens: number, suffix = '\n…[сокращено по окну контекста]'): string {
  if (!text || maxTokens <= 0) return '';
  if (estimateTokens(text) <= maxTokens) return text;
  const maxChars = Math.max(80, Math.floor((maxTokens - 12) * 1.9));
  let trimmed = text.slice(0, maxChars);
  while (trimmed.length > 40 && estimateTokens(trimmed + suffix) > maxTokens) {
    trimmed = trimmed.slice(0, Math.floor(trimmed.length * 0.85));
  }
  return `${trimmed.trimEnd()}${suffix}`;
}

/**
 * Fits large attachment/search context into the remaining prompt budget so the core
 * system prompt (identity + reasoning instruction) is never truncated and WebLLM
 * never throws ContextWindowSizeExceededError.
 */
export function fitExtraContextToBudget(params: {
  baseSystemPrompt: string;
  extraContext: string;
  latestUserContent: string;
  budgetTokens: number;
}): string {
  const { baseSystemPrompt, extraContext, latestUserContent, budgetTokens } = params;
  if (!extraContext.trim()) return '';
  const safeBudget = Math.max(512, budgetTokens);
  const baseCost = estimateTokens(baseSystemPrompt) + 12;
  const userCost = Math.min(Math.floor(safeBudget * 0.35), estimateTokens(latestUserContent) + 12);
  const available = Math.max(128, safeBudget - baseCost - userCost - 64);
  return truncateToTokenBudget(extraContext.trim(), available, '\n…[контекст вложения сокращён по окну модели]');
}

/**
 * Builds a sliding context window for WebLLM:
 * - Always keeps the system prompt (when provided), truncating only if it alone crowds out the budget.
 * - Strips prior `<think>...</think>` blocks from assistant turns.
 * - Walks backwards from the newest message to fit inside `budgetTokens`.
 * - Always retains at least the latest user message (truncating safely only if it alone exceeds budget).
 */
export function buildSlidingContext(
  systemPrompt: string,
  history: LLMMessage[],
  budgetTokens: number,
): LLMMessage[] {
  const safeBudget = Math.max(512, budgetTokens);
  let sysText = systemPrompt.trim();
  const minUserReserve = 160;
  if (sysText && estimateTokens(sysText) + 8 > safeBudget - minUserReserve) {
    sysText = truncateToTokenBudget(sysText, Math.max(128, safeBudget - minUserReserve));
  }
  const sysMsg: LLMMessage | null = sysText ? { role: 'system', content: sysText } : null;
  const sysCost = sysMsg ? estimateTokens(sysMsg.content) + 8 : 0;
  const remainingBudget = Math.max(minUserReserve, safeBudget - sysCost);

  const sanitized: LLMMessage[] = [];
  for (const msg of history) {
    if (msg.role === 'system') continue;
    const cleaned = msg.role === 'assistant' ? stripThinkingBlocks(msg.content) : msg.content.trim();
    if (!cleaned) continue;
    sanitized.push({ role: msg.role, content: cleaned });
  }

  if (sanitized.length === 0) {
    return sysMsg ? [sysMsg] : [];
  }

  const kept: LLMMessage[] = [];
  let used = 0;

  for (let i = sanitized.length - 1; i >= 0; i--) {
    const msg = sanitized[i];
    const cost = estimateTokens(msg.content) + 6;
    if (kept.length === 0) {
      if (cost > remainingBudget) {
        kept.push({
          role: msg.role,
          content: truncateToTokenBudget(msg.content, remainingBudget - 6),
        });
        used = remainingBudget;
      } else {
        kept.push(msg);
        used += cost;
      }
      continue;
    }
    if (used + cost > remainingBudget) break;
    kept.push(msg);
    used += cost;
  }

  kept.reverse();
  return sysMsg ? [sysMsg, ...kept] : kept;
}
