export interface ParsedThinkStream {
  thinking: string;
  content: string;
  isThinking: boolean;
  hasThinkBlock: boolean;
}

const OPEN_TAG = '<think>';
const CLOSE_TAG = '</think>';

/**
 * Strip complete <think>...</think> blocks (and any trailing unclosed <think>)
 * before feeding prior assistant messages back into the model context window.
 */
export function stripThinkingBlocks(text: string): string {
  if (!text) return '';
  let out = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  // Also strip dangling unclosed <think> tail if a turn was aborted mid-thought.
  const danglingIdx = out.toLowerCase().indexOf(OPEN_TAG);
  if (danglingIdx !== -1) {
    out = out.slice(0, danglingIdx);
  }
  return out.replace(/^\s+/, '').trimEnd();
}

/**
 * Check how many characters at the end of `text` are a strict prefix of `tag`.
 * Used to hold back partial tags during token streaming.
 */
function partialTagTailLength(text: string, tag: string): number {
  const lower = text.toLowerCase();
  const maxCheck = Math.min(tag.length - 1, lower.length);
  for (let len = maxCheck; len >= 1; len--) {
    if (lower.endsWith(tag.slice(0, len))) {
      return len;
    }
  }
  return 0;
}

/**
 * Parses a raw accumulated streaming response into separate `thinking` and `content`.
 * - Handles chunk splits right in the middle of `<think>` or `</think>`.
 * - Handles multiple `<think>` blocks by concatenating thoughts.
 * - When `suppressEmptyThink` is true (e.g. Qwen3 `enable_thinking: false`),
 *   drops leading empty `<think>\n\n</think>\n\n` artifacts cleanly.
 */
export function parseThinkStream(raw: string, suppressEmptyThink = true): ParsedThinkStream {
  if (!raw) {
    return { thinking: '', content: '', isThinking: false, hasThinkBlock: false };
  }

  let cursor = 0;
  let inThink = false;
  let thinking = '';
  let content = '';
  let hasThinkBlock = false;
  const lower = raw.toLowerCase();

  while (cursor < raw.length) {
    if (!inThink) {
      const openIdx = lower.indexOf(OPEN_TAG, cursor);
      if (openIdx === -1) {
        const rest = raw.slice(cursor);
        const hold = partialTagTailLength(rest, OPEN_TAG);
        content += hold > 0 ? rest.slice(0, rest.length - hold) : rest;
        break;
      }
      content += raw.slice(cursor, openIdx);
      cursor = openIdx + OPEN_TAG.length;
      inThink = true;
      hasThinkBlock = true;
    } else {
      const closeIdx = lower.indexOf(CLOSE_TAG, cursor);
      if (closeIdx === -1) {
        const rest = raw.slice(cursor);
        const hold = partialTagTailLength(rest, CLOSE_TAG);
        thinking += hold > 0 ? rest.slice(0, rest.length - hold) : rest;
        break;
      }
      thinking += raw.slice(cursor, closeIdx);
      cursor = closeIdx + CLOSE_TAG.length;
      inThink = false;
    }
  }

  const trimmedThinking = thinking.trim();
  if (suppressEmptyThink && hasThinkBlock && !inThink && trimmedThinking.length === 0) {
    return {
      thinking: '',
      content: content.replace(/^\s+/, ''),
      isThinking: false,
      hasThinkBlock: false,
    };
  }

  return {
    thinking: trimmedThinking,
    content: hasThinkBlock ? content.replace(/^\s+/, '') : content,
    isThinking: inThink,
    hasThinkBlock: hasThinkBlock && (inThink || trimmedThinking.length > 0),
  };
}

/**
 * Clean up short generated outputs (titles, translated prompts) that might still wrap think tags.
 */
export function cleanModelPlainText(raw: string): string {
  return stripThinkingBlocks(raw)
    .replace(/^["'«»“”`]+|["'«»“”`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
