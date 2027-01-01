/**
 * Pure TypeScript CLIP ViT-L/14 Byte-Pair Encoding tokenizer for SDXS-512.
 * Uses vocab.json and merges.txt straight from the model repo with zero extra deps.
 */
const MAX_LENGTH = 77;
const BOS_TOKEN_ID = 49406;
const EOS_TOKEN_ID = 49407;

function buildByteEncoder(): Map<number, string> {
  const bs: number[] = [];
  for (let i = 33; i <= 126; i++) bs.push(i);
  for (let i = 161; i <= 172; i++) bs.push(i);
  for (let i = 174; i <= 255; i++) bs.push(i);
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n);
      n++;
    }
  }
  const map = new Map<number, string>();
  for (let i = 0; i < bs.length; i++) {
    map.set(bs[i], String.fromCharCode(cs[i]));
  }
  return map;
}

const TOKEN_PATTERN =
  /'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+/gu;

export class ClipBpeTokenizer {
  private readonly encoder: Record<string, number>;
  private readonly bpeRanks = new Map<string, number>();
  private readonly byteEncoder = buildByteEncoder();
  private readonly cache = new Map<string, string[]>();
  private readonly textEncoder = new TextEncoder();

  constructor(vocabJson: Record<string, number>, mergesTxt: string) {
    this.encoder = vocabJson;
    const lines = mergesTxt.split(/\r?\n/);
    // Skip optional header `#version: ...` and take standard CLIP merges
    let start = 0;
    if (lines[0]?.startsWith('#version:')) start = 1;
    let rank = 0;
    for (let i = start; i < lines.length && rank < 49152 - 256 - 2; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      this.bpeRanks.set(line, rank++);
    }
  }

  private getPairs(word: string[]): Array<[string, string]> {
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < word.length - 1; i++) {
      pairs.push([word[i], word[i + 1]]);
    }
    return pairs;
  }

  private bpe(token: string): string[] {
    const cached = this.cache.get(token);
    if (cached) return cached;

    let word: string[] = [];
    const chars = Array.from(token);
    for (let i = 0; i < chars.length; i++) {
      word.push(i === chars.length - 1 ? `${chars[i]}</w>` : chars[i]);
    }
    if (word.length === 1) {
      this.cache.set(token, word);
      return word;
    }

    while (word.length > 1) {
      const pairs = this.getPairs(word);
      let bestPair: [string, string] | null = null;
      let bestRank = Infinity;
      for (const pair of pairs) {
        const key = `${pair[0]} ${pair[1]}`;
        const rank = this.bpeRanks.get(key);
        if (rank !== undefined && rank < bestRank) {
          bestRank = rank;
          bestPair = pair;
        }
      }
      if (!bestPair) break;

      const [first, second] = bestPair;
      const nextWord: string[] = [];
      let i = 0;
      while (i < word.length) {
        if (i < word.length - 1 && word[i] === first && word[i + 1] === second) {
          nextWord.push(first + second);
          i += 2;
        } else {
          nextWord.push(word[i]);
          i += 1;
        }
      }
      word = nextWord;
    }

    this.cache.set(token, word);
    return word;
  }

  encode(prompt: string): BigInt64Array {
    const normalized = prompt.replace(/\s+/g, ' ').trim().toLowerCase();
    const ids: number[] = [BOS_TOKEN_ID];

    if (normalized) {
      const matches = normalized.match(TOKEN_PATTERN) ?? [];
      for (const rawTok of matches) {
        const bytes = this.textEncoder.encode(rawTok);
        let mapped = '';
        for (let i = 0; i < bytes.length; i++) {
          mapped += this.byteEncoder.get(bytes[i]) ?? '';
        }
        const bpeTokens = this.bpe(mapped);
        for (const t of bpeTokens) {
          const id = this.encoder[t];
          if (id !== undefined) {
            ids.push(id);
          }
          if (ids.length >= MAX_LENGTH - 1) break;
        }
        if (ids.length >= MAX_LENGTH - 1) break;
      }
    }

    ids.push(EOS_TOKEN_ID);
    const out = new BigInt64Array(MAX_LENGTH);
    for (let i = 0; i < MAX_LENGTH; i++) {
      out[i] = BigInt(i < ids.length ? ids[i] : EOS_TOKEN_ID);
    }
    return out;
  }
}
