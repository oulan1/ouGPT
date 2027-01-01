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
 * Builds a sliding context window for WebLLM:
 * - Always keeps the system prompt (when provided).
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
  const sysMsg: LLMMessage | null = systemPrompt.trim()
    ? { role: 'system', content: systemPrompt.trim() }
    : null;
  const sysCost = sysMsg ? estimateTokens(sysMsg.content) + 8 : 0;
  const remainingBudget = Math.max(256, safeBudget - sysCost);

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
        const maxChars = Math.max(200, Math.floor((remainingBudget - 16) * 2.2));
        kept.push({
          role: msg.role,
          content: `${msg.content.slice(0, maxChars)}\n…[сокращено по окну контекста]`,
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
