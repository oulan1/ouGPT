import type { SearchSource } from '../types';
import { containsCyrillic, truncateText } from './format';

const FETCH_TIMEOUT_MS = 6500;

async function fetchJsonWithTimeout<T>(url: string, fetcher: typeof fetch = fetch): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetcher(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function isWeatherQuery(query: string): boolean {
  return /(погод|температур|прогноз|дождь|снег|ветер|weather|forecast|temperature)/i.test(query);
}

export function extractCityForWeather(query: string): string {
  const stopWords =
    /(?<![\p{L}\p{N}])(?:какая|какой|сейчас|сегодня|завтра|погода|погоду|прогноз|температура|в|во|город|городе|weather|forecast|in|today|tomorrow)(?![\p{L}\p{N}])/giu;
  const cleaned = query
    .replace(stopWords, ' ')
    .replace(/[?.,!:;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || (containsCyrillic(query) ? 'Москва' : 'London');
}

function isTechNewsQuery(query: string): boolean {
  return /(новост|релиз|обновлен|hacker\s*news|github|openai|webgpu|javascript|python|rust|linux|ai|нейросет|tech|news|release)/i.test(
    query,
  );
}

async function searchWikipedia(
  lang: 'ru' | 'en',
  query: string,
  limit: number,
  fetcher: typeof fetch,
): Promise<SearchSource[]> {
  const api = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query,
  )}&srlimit=${limit}&format=json&origin=*`;
  const data = await fetchJsonWithTimeout<{
    query?: { search?: Array<{ title: string; snippet: string; pageid: number }> };
  }>(api, fetcher);
  const hits = data?.query?.search ?? [];
  return hits.slice(0, limit).map((hit) => ({
    title: hit.title,
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`,
    snippet: truncateText(stripHtmlTags(hit.snippet), 280),
    source: `${lang}.wikipedia.org`,
  }));
}

async function searchWikidata(query: string, fetcher: typeof fetch): Promise<SearchSource[]> {
  const lang = containsCyrillic(query) ? 'ru' : 'en';
  const api = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
    query,
  )}&language=${lang}&limit=2&format=json&origin=*`;
  const data = await fetchJsonWithTimeout<{
    search?: Array<{ id: string; label?: string; description?: string; concepturi?: string }>;
  }>(api, fetcher);
  return (data?.search ?? [])
    .filter((item) => item.description)
    .slice(0, 2)
    .map((item) => ({
      title: item.label || item.id,
      url: item.concepturi || `https://www.wikidata.org/wiki/${item.id}`,
      snippet: truncateText(item.description || '', 220),
      source: 'wikidata.org',
    }));
}

async function searchOpenMeteo(query: string, fetcher: typeof fetch): Promise<SearchSource[]> {
  if (!isWeatherQuery(query)) return [];
  const city = extractCityForWeather(query);
  const lang = containsCyrillic(query) ? 'ru' : 'en';
  const geo = await fetchJsonWithTimeout<{
    results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
  }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=${lang}&format=json`,
    fetcher,
  );
  const place = geo?.results?.[0];
  if (!place) return [];

  const weather = await fetchJsonWithTimeout<{
    current?: {
      temperature_2m?: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      wind_speed_10m?: number;
      precipitation?: number;
    };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,precipitation&timezone=auto`,
    fetcher,
  );
  const cur = weather?.current;
  if (!cur) return [];
  const label = [place.name, place.country].filter(Boolean).join(', ');
  return [
    {
      title: `Погода сейчас: ${label}`,
      url: 'https://open-meteo.com/',
      snippet: `Температура ${cur.temperature_2m}°C (ощущается как ${cur.apparent_temperature}°C), влажность ${cur.relative_humidity_2m}%, ветер ${cur.wind_speed_10m} км/ч, осадки ${cur.precipitation ?? 0} мм.`,
      source: 'open-meteo.com',
    },
  ];
}

async function searchHackerNews(query: string, fetcher: typeof fetch): Promise<SearchSource[]> {
  if (!isTechNewsQuery(query)) return [];
  const data = await fetchJsonWithTimeout<{
    hits?: Array<{ title?: string; url?: string; objectID: string; points?: number; author?: string }>;
  }>(
    `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=3`,
    fetcher,
  );
  return (data?.hits ?? [])
    .filter((h) => h.title)
    .slice(0, 3)
    .map((h) => ({
      title: h.title!,
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      snippet: `Hacker News · автор: ${h.author ?? 'unknown'} · ${h.points ?? 0} очков`,
      source: 'hn.algolia.com',
    }));
}

async function searchDuckDuckGoFallback(query: string, fetcher: typeof fetch): Promise<SearchSource[]> {
  const api = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_redirect=1&no_html=1&skip_disambig=1`;
  const data = await fetchJsonWithTimeout<{
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
  }>(api, fetcher);
  if (!data) return [];
  const results: SearchSource[] = [];
  if (data.AbstractText) {
    results.push({
      title: data.Heading || query,
      url: data.AbstractURL || 'https://duckduckgo.com/',
      snippet: truncateText(data.AbstractText, 280),
      source: 'api.duckduckgo.com',
    });
  }
  for (const topic of data.RelatedTopics ?? []) {
    if (results.length >= 3) break;
    if (topic.Text && topic.FirstURL) {
      results.push({
        title: truncateText(topic.Text.split(' - ')[0] || topic.Text, 80),
        url: topic.FirstURL,
        snippet: truncateText(topic.Text, 240),
        source: 'api.duckduckgo.com',
      });
    }
  }
  return results;
}

/**
 * Queries CORS-friendly public APIs with no keys:
 * ru.wikipedia, en.wikipedia, wikidata, open-meteo (for weather), hn.algolia (for tech/news).
 * DuckDuckGo Instant Answer is strictly used as LAST fallback only when Wikipedia returns 0 hits.
 */
export async function performWebSearch(
  rawQuery: string,
  fetcher: typeof fetch = fetch,
): Promise<SearchSource[]> {
  const query = rawQuery.trim();
  if (!query) return [];

  const [ruWiki, enWiki, wikidata, weather, hn] = await Promise.all([
    searchWikipedia('ru', query, 3, fetcher),
    searchWikipedia('en', query, 2, fetcher),
    searchWikidata(query, fetcher),
    searchOpenMeteo(query, fetcher),
    searchHackerNews(query, fetcher),
  ]);

  const wikiCount = ruWiki.length + enWiki.length;
  const results: SearchSource[] = [...weather, ...ruWiki, ...enWiki, ...wikidata, ...hn];

  // DuckDuckGo Instant Answer strictly as last fallback when Wikipedia returned no results.
  if (wikiCount === 0) {
    const ddg = await searchDuckDuckGoFallback(query, fetcher);
    results.push(...ddg);
  }

  // Deduplicate by URL
  const seen = new Set<string>();
  const unique: SearchSource[] = [];
  for (const item of results) {
    if (!item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    unique.push(item);
    if (unique.length >= 7) break;
  }
  return unique;
}

export function formatSearchContextForPrompt(sources: SearchSource[]): string {
  if (sources.length === 0) return '';
  const lines = sources.map(
    (s, idx) => `[${idx + 1}] ${s.title} (${s.source}): ${s.snippet}\nURL: ${s.url}`,
  );
  return `Актуальные результаты поиска в сети (используй при ответе и ссылайся на факты):\n${lines.join('\n')}`;
}
