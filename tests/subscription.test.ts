import { describe, expect, it } from 'vitest';
import {
  generateDeviceId,
  generateInfinityKey,
  normalizeDeviceId,
  verifyInfinityKey,
} from '../src/core/subscription';

describe('subscription keygen & verification', () => {
  it('generates formatted unique device IDs', () => {
    const id1 = generateDeviceId();
    const id2 = generateDeviceId();
    expect(id1).toMatch(/^OU-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(id2).toMatch(/^OU-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(id1).not.toBe(id2);
  });

  it('generates deterministic Infinity keys bound to Device ID', () => {
    const deviceId = 'OU-AB23-CD45-EF67';
    const key1 = generateInfinityKey(deviceId);
    const key2 = generateInfinityKey(deviceId.toLowerCase());
    expect(key1).toMatch(/^OUGPT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(key1).toBe(key2);
    expect(verifyInfinityKey(deviceId, key1)).toBe(true);
    expect(verifyInfinityKey(deviceId, `  ${key1.toLowerCase()}  `)).toBe(true);
  });

  it('rejects keys belonging to another Device ID or tampered keys', () => {
    const idA = 'OU-AAAA-BBBB-CCCC';
    const idB = 'OU-DDDD-EEEE-FFFF';
    const keyA = generateInfinityKey(idA);
    expect(verifyInfinityKey(idB, keyA)).toBe(false);

    const lastChar = keyA.at(-1)!;
    const tampered = keyA.slice(0, -1) + (lastChar === 'A' ? 'B' : 'A');
    expect(verifyInfinityKey(idA, tampered)).toBe(false);
    expect(verifyInfinityKey(idA, '')).toBe(false);
    expect(verifyInfinityKey(idA, 'OUGPT-INVALID')).toBe(false);
    expect(verifyInfinityKey('', keyA)).toBe(false);
  });

  it('throws on empty Device ID during generation and normalizes junk chars', () => {
    expect(normalizeDeviceId('  ou-12_ab!  ')).toBe('OU-12AB');
    expect(() => generateInfinityKey('   ')).toThrow();
  });
});
