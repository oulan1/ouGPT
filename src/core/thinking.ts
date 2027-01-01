export interface ParsedThinkStream {
  thinking: string;
  content: string;
  isThinking: boolean;
  hasThinkBlock: boolean;
}

const OPEN_TAG = '<think>';
const CLOSE_TAG = '</think>';

interface FenceToken {
  end: number;
  fenceLen: number;
}

/**
 * Matches a CommonMark §4.5 backtick fenced code block opener (0-3 spaces + 3+ backticks)
 * at line start, or a same-line matching backtick span such as ```<think>```.
 */
function matchOpeningBacktickFence(raw: string, pos: number): FenceToken | null {
  let i = pos;
  let spaces = 0;
  while (i < raw.length && raw[i] === ' ' && spaces < 3) {
    i++;
    spaces++;
  }
  if (raw[i] !== '`') return null;

  let ticks = 0;
  while (i + ticks < raw.length && raw[i + ticks] === '`') {
    ticks++;
  }
  if (ticks < 3) return null;

  const afterTicks = i + ticks;
  let lineEnd = raw.length;
  for (let j = afterTicks; j < raw.length; j++) {
    if (raw[j] === '\n' || raw[j] === '\r') {
      lineEnd = j;
      break;
    }
  }

  // Per CommonMark §4.5, a backtick fence info string cannot contain backticks.
  const info = raw.slice(afterTicks, lineEnd);
  if (info.includes('`')) {
    const closing = '`'.repeat(ticks);
    let searchFrom = afterTicks;
    while (searchFrom < lineEnd) {
      const idx = raw.indexOf(closing, searchFrom);
      if (idx === -1 || idx >= lineEnd) break;
      const beforeOk = raw[idx - 1] !== '`';
      const afterOk = idx + ticks >= lineEnd || raw[idx + ticks] !== '`';
      if (beforeOk && afterOk) {
        return { end: idx + ticks, fenceLen: 0 };
      }
      searchFrom = idx + ticks;
    }
    return null;
  }

  let end = lineEnd;
  if (end < raw.length && raw[end] === '\r') end++;
  if (end < raw.length && raw[end] === '\n') end++;
  return { end, fenceLen: ticks };
}

function matchClosingBacktickFence(raw: string, pos: number, fenceLen: number): number {
  let i = pos;
  let spaces = 0;
  while (i < raw.length && raw[i] === ' ' && spaces < 3) {
    i++;
    spaces++;
  }
  let ticks = 0;
  while (i + ticks < raw.length && raw[i + ticks] === '`') {
    ticks++;
  }
  if (ticks < fenceLen) return -1;

  let j = i + ticks;
  while (j < raw.length && (raw[j] === ' ' || raw[j] === '\t')) {
    j++;
  }
  if (j < raw.length && raw[j] !== '\n' && raw[j] !== '\r') {
    return -1;
  }
  if (j < raw.length && raw[j] === '\r') j++;
  if (j < raw.length && raw[j] === '\n') j++;
  return j;
}

function findNextLineStart(raw: string, from: number): number {
  for (let i = from; i < raw.length; i++) {
    if (raw[i] === '\n') return i + 1;
    if (raw[i] === '\r') {
      return i + 1 < raw.length && raw[i + 1] === '\n' ? i + 2 : i + 1;
    }
  }
  return raw.length;
}

function scanThink(raw: string, holdPartialTags: boolean): ParsedThinkStream {
  if (!raw) {
    return { thinking: '', content: '', isThinking: false, hasThinkBlock: false };
  }

  let cursor = 0;
  let inThink = false;
  let fenceLen = 0;
  let atLineStart = true;
  let thinking = '';
  let content = '';
  let hasThinkBlock = false;
  const lower = raw.toLowerCase();

  while (cursor < raw.length) {
    if (inThink) {
      const closeIdx = lower.indexOf(CLOSE_TAG, cursor);
      if (closeIdx === -1) {
        const rest = raw.slice(cursor);
        const hold = holdPartialTags ? partialTagTailLength(rest, CLOSE_TAG) : 0;
        thinking += hold > 0 ? rest.slice(0, rest.length - hold) : rest;
        break;
      }
      thinking += raw.slice(cursor, closeIdx);
      cursor = closeIdx + CLOSE_TAG.length;
      inThink = false;
      atLineStart = cursor > 0 && (raw[cursor - 1] === '\n' || raw[cursor - 1] === '\r');
      continue;
    }

    if (fenceLen > 0) {
      if (atLineStart) {
        const closeEnd = matchClosingBacktickFence(raw, cursor, fenceLen);
        if (closeEnd !== -1) {
          content += raw.slice(cursor, closeEnd);
          cursor = closeEnd;
          fenceLen = 0;
          atLineStart = cursor > 0 && (raw[cursor - 1] === '\n' || raw[cursor - 1] === '\r');
          continue;
        }
      }
      const nextLine = findNextLineStart(raw, cursor);
      content += raw.slice(cursor, nextLine);
      cursor = nextLine;
      atLineStart = true;
      continue;
    }

    if (atLineStart) {
      const fence = matchOpeningBacktickFence(raw, cursor);
      if (fence) {
        content += raw.slice(cursor, fence.end);
        cursor = fence.end;
        fenceLen = fence.fenceLen;
        atLineStart =
          fence.fenceLen > 0 || (cursor > 0 && (raw[cursor - 1] === '\n' || raw[cursor - 1] === '\r'));
        continue;
      }
    }

    const nextLine = findNextLineStart(raw, cursor);
    const openIdx = lower.indexOf(OPEN_TAG, cursor);

    if (openIdx !== -1 && openIdx < nextLine) {
      content += raw.slice(cursor, openIdx);
      cursor = openIdx + OPEN_TAG.length;
      inThink = true;
      hasThinkBlock = true;
      continue;
    }

    if (nextLine < raw.length) {
      content += raw.slice(cursor, nextLine);
      cursor = nextLine;
      atLineStart = true;
    } else {
      const rest = raw.slice(cursor);
      const hold = holdPartialTags ? partialTagTailLength(rest, OPEN_TAG) : 0;
      content += hold > 0 ? rest.slice(0, rest.length - hold) : rest;
      break;
    }
  }

  return { thinking, content, isThinking: inThink, hasThinkBlock };
}

/**
 * Strip complete <think>...</think> blocks (and any trailing unclosed <think>)
 * before feeding prior assistant messages back into the model context window.
 * Literal <think> / </think> tags inside markdown fenced code blocks are preserved.
 */
export function stripThinkingBlocks(text: string): string {
  if (!text) return '';
  return scanThink(text, false).content.replace(/^\s+/, '').trimEnd();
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
 * - Ignores literal `<think>` / `</think>` inside markdown fenced code blocks.
 * - When `suppressEmptyThink` is true (e.g. Qwen3 `enable_thinking: false`),
 *   drops leading empty `<think>\n\n</think>\n\n` artifacts cleanly.
 */
export function parseThinkStream(raw: string, suppressEmptyThink = true): ParsedThinkStream {
  const { thinking, content, isThinking, hasThinkBlock } = scanThink(raw, true);

  const trimmedThinking = thinking.trim();
  if (suppressEmptyThink && hasThinkBlock && !isThinking && trimmedThinking.length === 0) {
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
    isThinking,
    hasThinkBlock: hasThinkBlock && (isThinking || trimmedThinking.length > 0),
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
