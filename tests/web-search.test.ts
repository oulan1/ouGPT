import { describe, expect, it, vi } from 'vitest';
import {
  extractCityForWeather,
  formatSearchContextForPrompt,
  performWebSearch,
} from '../src/core/web-search';

function mockResponse(data: unknown, ok = true): Response {
  return {
    ok,
    json: async () => data,
  } as Response;
}

describe('web-search fallback rules', () => {
  it('does NOT call DuckDuckGo when Wikipedia returns results', async () => {
    const calledUrls: string[] = [];
    const fetcher: typeof fetch = vi.fn(async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('ru.wikipedia.org')) {
        return mockResponse({
          query: { search: [{ title: 'WebGPU', snippet: '<b>WebGPU</b> API', pageid: 1 }] },
        });
      }
      return mockResponse({});
    });

    const results = await performWebSearch('WebGPU', fetcher);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].source).toBe('ru.wikipedia.org');
    expect(calledUrls.some((u) => u.includes('duckduckgo.com'))).toBe(false);
    expect(formatSearchContextForPrompt(results)).toContain('WebGPU');
  });

  it('calls DuckDuckGo Instant Answer strictly as last fallback when Wikipedia has 0 results', async () => {
    const calledUrls: string[] = [];
    const fetcher: typeof fetch = vi.fn(async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('wikipedia.org')) {
        return mockResponse({ query: { search: [] } });
      }
      if (url.includes('duckduckgo.com')) {
        return mockResponse({
          Heading: 'RareTopic',
          AbstractText: 'Fallback answer text.',
          AbstractURL: 'https://example.org/rare',
        });
      }
      return mockResponse({});
    });

    const results = await performWebSearch('RareTopic', fetcher);
    expect(calledUrls.some((u) => u.includes('duckduckgo.com'))).toBe(true);
    expect(results.some((r) => r.source === 'api.duckduckgo.com')).toBe(true);
  });

  it('survives failed fetch responses cleanly without throwing', async () => {
    const fetcher: typeof fetch = vi.fn(async () => {
      throw new Error('network down');
    });
    const results = await performWebSearch('что-то', fetcher);
    expect(results).toEqual([]);
  });

  it('extracts city names without corrupting Cyrillic "в"/"во" or Latin "in" substrings', () => {
    expect(extractCityForWeather('погода в Москве')).toBe('Москве');
    expect(extractCityForWeather('какая сейчас погода в Новосибирске?')).toBe('Новосибирске');
    expect(extractCityForWeather('погода в Киеве')).toBe('Киеве');
    expect(extractCityForWeather('weather in Berlin today')).toBe('Berlin');
    expect(extractCityForWeather('forecast in Vienna')).toBe('Vienna');
  });
});
