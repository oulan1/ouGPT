export interface ParsedThinkStream {
  thinking: string;
  content: string;
  isThinking: boolean;
  hasThinkBlock: boolean;
}

const OPEN_TAG = '<think>';
const CLOSE_TAG = '</think>';

interface FenceToken {
  fenceChar: '`' | '~';
  fenceLen: number;
  end: number;
}

/**
 * Matches a CommonMark §4.5 fenced code block opener (0-3 spaces + 3+ backticks or tildes)
 * at the start of an output line. Backtick info strings may not contain backticks.
 */
function matchOpeningFence(raw: string, pos: number): FenceToken | null {
  let i = pos;
  let spaces = 0;
  while (i < raw.length && raw[i] === ' ' && spaces < 3) {
    i++;
    spaces++;
  }
  const ch = raw[i];
  if (ch !== '`' && ch !== '~') return null;

  let len = 0;
  while (i + len < raw.length && raw[i + len] === ch) {
    len++;
  }
  if (len < 3) return null;

  const afterFence = i + len;
  let lineEnd = raw.length;
  for (let j = afterFence; j < raw.length; j++) {
    if (raw[j] === '\n' || raw[j] === '\r') {
      lineEnd = j;
      break;
    }
  }

  // Per CommonMark §4.5, a backtick fence info string cannot contain backticks.
  if (ch === '`' && raw.slice(afterFence, lineEnd).includes('`')) {
    return null;
  }

  let end = lineEnd;
  if (end < raw.length && raw[end] === '\r') end++;
  if (end < raw.length && raw[end] === '\n') end++;
  return { fenceChar: ch, fenceLen: len, end };
}

function matchClosingFence(
  raw: string,
  pos: number,
  fenceChar: '`' | '~',
  fenceLen: number,
): number {
  let i = pos;
  let spaces = 0;
  while (i < raw.length && raw[i] === ' ' && spaces < 3) {
    i++;
    spaces++;
  }
  let len = 0;
  while (i + len < raw.length && raw[i + len] === fenceChar) {
    len++;
  }
  if (len < fenceLen) return -1;

  let j = i + len;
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

function findLineEnd(raw: string, from: number): number {
  for (let i = from; i < raw.length; i++) {
    if (raw[i] === '\n' || raw[i] === '\r') return i;
  }
  return raw.length;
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

/**
 * Finds a matching inline backtick code span closer of exact `runLen` on the same line.
 */
function findExactBacktickCloser(
  raw: string,
  searchFrom: number,
  lineEnd: number,
  runLen: number,
): number {
  let i = searchFrom;
  while (i < lineEnd) {
    if (raw[i] === '`') {
      let len = 0;
      while (i + len < lineEnd && raw[i + len] === '`') {
        len++;
      }
      if (len === runLen) return i;
      i += len;
    } else {
      i++;
    }
  }
  return -1;
}

function scanThink(raw: string, holdPartialTags: boolean): ParsedThinkStream {
  if (!raw) {
    return { thinking: '', content: '', isThinking: false, hasThinkBlock: false };
  }

  let cursor = 0;
  let inThink = false;
  let fenceChar: '`' | '~' | null = null;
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
      atLineStart =
        content.length === 0 ||
        content.endsWith('\n') ||
        content.endsWith('\r') ||
        (cursor > 0 && (raw[cursor - 1] === '\n' || raw[cursor - 1] === '\r'));
      continue;
    }

    if (fenceChar !== null) {
      if (atLineStart) {
        const closeEnd = matchClosingFence(raw, cursor, fenceChar, fenceLen);
        if (closeEnd !== -1) {
          content += raw.slice(cursor, closeEnd);
          cursor = closeEnd;
          fenceChar = null;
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
      const fence = matchOpeningFence(raw, cursor);
      if (fence) {
        content += raw.slice(cursor, fence.end);
        cursor = fence.end;
        fenceChar = fence.fenceChar;
        fenceLen = fence.fenceLen;
        atLineStart = true;
        continue;
      }
    }

    const lineEnd = findLineEnd(raw, cursor);
    const nextLine = findNextLineStart(raw, lineEnd);
    const openIdx = lower.indexOf(OPEN_TAG, cursor);
    const tickIdx = raw.indexOf('`', cursor);
    const hasOpenOnLine = openIdx !== -1 && openIdx < lineEnd;
    const hasTickOnLine = tickIdx !== -1 && tickIdx < lineEnd;

    if (hasTickOnLine && (!hasOpenOnLine || tickIdx < openIdx)) {
      content += raw.slice(cursor, tickIdx);
      let runLen = 0;
      while (tickIdx + runLen < lineEnd && raw[tickIdx + runLen] === '`') {
        runLen++;
      }
      const closer = findExactBacktickCloser(raw, tickIdx + runLen, lineEnd, runLen);
      if (closer !== -1) {
        content += raw.slice(tickIdx, closer + runLen);
        cursor = closer + runLen;
        atLineStart = false;
        continue;
      }
      // Avoid flashing open a think box mid-stream while typing e.g. ```<think>` or ```<think>``.
      if (
        holdPartialTags &&
        lineEnd === raw.length &&
        runLen >= 3 &&
        /`+$/.test(raw.slice(tickIdx + runLen, lineEnd))
      ) {
        content += raw.slice(tickIdx);
        break;
      }
      content += raw.slice(tickIdx, tickIdx + runLen);
      cursor = tickIdx + runLen;
      atLineStart = false;
      continue;
    }

    if (hasOpenOnLine) {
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
