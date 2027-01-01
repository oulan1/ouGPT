const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SALT_PRIMARY = 'ouForge::ouGPT-1::Infinity::v1';
const SALT_SECONDARY = '9f7c2b4a-e18d-46d2-b3a5-ougpt-inf';

function mixHash(seed: string, h0: number): number {
  let h = h0 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
  }
  h ^= h >>> 16;
  return h >>> 0;
}

function encodeGroup(value: number): string {
  let v = value >>> 0;
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += ALPHABET[v % ALPHABET.length];
    v = Math.floor(v / 31) ^ ((v >>> 5) + i * 7);
    v = v >>> 0;
  }
  return out;
}

export function normalizeDeviceId(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

export function generateDeviceId(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const chunk = (start: number) =>
    Array.from(bytes.slice(start, start + 4), (b) => ALPHABET[b % ALPHABET.length]).join('');
  return `OU-${chunk(0)}-${chunk(4)}-${chunk(8)}`;
}

export function generateInfinityKey(deviceId: string): string {
  const norm = normalizeDeviceId(deviceId);
  if (!norm) {
    throw new Error('Device ID не может быть пустым');
  }
  const h1 = mixHash(`${SALT_PRIMARY}|${norm}|A`, 0x811c9dc5);
  const h2 = mixHash(`${norm}|${SALT_SECONDARY}|${h1.toString(16)}|B`, 0x9e3779b9);
  const h3 = mixHash(`${SALT_SECONDARY}|${h2.toString(16)}|${norm}|${h1.toString(16)}|C`, 0x85ebca6b);
  return `OUGPT-${encodeGroup(h1)}-${encodeGroup(h2)}-${encodeGroup(h3)}`;
}

export function verifyInfinityKey(deviceId: string, candidateKey: string): boolean {
  const normDevice = normalizeDeviceId(deviceId);
  const normKey = candidateKey.trim().toUpperCase().replace(/\s+/g, '');
  if (!normDevice || !/^OUGPT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normKey)) {
    return false;
  }
  const expected = generateInfinityKey(normDevice);
  if (normKey.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= normKey.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
