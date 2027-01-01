import { deleteModelAllInfoInCache, hasModelInCache } from '@mlc-ai/web-llm';
import { IMAGE_MODELS, MUSIC_MODELS, TEXT_VARIANTS, VISION_MODELS } from '../config/models';
import type { InstalledModuleInfo } from '../types';
import { buildWebLLMAppConfig } from './llm-engine';
import { deleteDatabaseCompletely } from './storage';

export interface StorageSummary {
  usageBytes: number;
  quotaBytes: number;
  cacheNames: string[];
  installedModules: InstalledModuleInfo[];
}

export async function estimateStorageUsage(): Promise<{ usageBytes: number; quotaBytes: number }> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usageBytes: 0, quotaBytes: 0 };
  }
  try {
    const est = await navigator.storage.estimate();
    return { usageBytes: est.usage ?? 0, quotaBytes: est.quota ?? 0 };
  } catch {
    return { usageBytes: 0, quotaBytes: 0 };
  }
}

export async function isTextVariantCached(variantId: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    // Avoid calling WebLLM's hasModelInCache() when the bucket does not exist,
    // because caches.open('webllm/model') creates an empty cache entry as a side effect.
    const names = await caches.keys();
    if (!names.includes('webllm/model')) return false;
    return await hasModelInCache(variantId, buildWebLLMAppConfig());
  } catch {
    return false;
  }
}

async function detectImageCache(cacheName: string, unetMatchKey: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const names = await caches.keys();
    if (!names.includes(cacheName)) return false;
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    return keys.some((k) => k.url.includes(unetMatchKey));
  } catch {
    return false;
  }
}

async function detectTransformersRepoCached(repoId: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const names = await caches.keys();
    const tfCacheNames = names.filter((n) => n.includes('transformers'));
    for (const name of tfCacheNames) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      if (keys.some((k) => k.url.includes(repoId))) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function getStorageSummary(): Promise<StorageSummary> {
  const { usageBytes, quotaBytes } = await estimateStorageUsage();
  const cacheNames = typeof caches !== 'undefined' ? await caches.keys() : [];
  const installedModules: InstalledModuleInfo[] = [];

  for (const variant of Object.values(TEXT_VARIANTS)) {
    const cached = await isTextVariantCached(variant.id);
    if (cached) {
      installedModules.push({
        id: variant.id,
        displayName: variant.optionLabel,
        kind: 'llm',
        approxBytes: variant.weightsBytes,
        cacheNames: ['webllm/model', 'webllm/config', 'webllm/wasm'],
      });
    }
  }

  for (const vm of VISION_MODELS) {
    if (await detectTransformersRepoCached(vm.repoId)) {
      installedModules.push({
        id: vm.id,
        displayName: vm.displayName,
        kind: 'vision',
        approxBytes: vm.approxBytesF16,
        cacheNames: ['transformers-cache'],
      });
    }
  }

  for (const im of IMAGE_MODELS) {
    if (await detectImageCache(im.cacheName, im.unetMatchKey ?? 'unet')) {
      installedModules.push({
        id: im.id,
        displayName: im.displayName,
        kind: 'image',
        approxBytes: im.approxBytes,
        cacheNames: [im.cacheName],
      });
    }
  }

  for (const mm of MUSIC_MODELS) {
    if (await detectTransformersRepoCached(mm.repoId)) {
      installedModules.push({
        id: mm.id,
        displayName: mm.displayName,
        kind: 'music',
        approxBytes: mm.approxBytesF16,
        cacheNames: ['transformers-cache'],
      });
    }
  }

  return { usageBytes, quotaBytes, cacheNames, installedModules };
}

export async function removeTextVariantCache(variantId: string): Promise<void> {
  try {
    await deleteModelAllInfoInCache(variantId, buildWebLLMAppConfig());
  } catch {
    // fallback ignore
  }
}

async function clearOpfs(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return;
  try {
    const root = await navigator.storage.getDirectory();
    const entries: string[] = [];
    // @ts-expect-error Async iterable entries() supported in Chromium/Firefox/Safari
    for await (const [name] of root.entries()) {
      entries.push(name);
    }
    for (const name of entries) {
      await root.removeEntry(name, { recursive: true });
    }
  } catch {
    // OPFS may be unavailable or restricted in some contexts
  }
}

/**
 * Deletes ONLY downloaded models, runtime WASM/ONNX/Transformers caches, OPFS, and SW Cache API.
 * Strictly preserves IndexedDB `ougpt_db` (chats, profile/GIF, Device ID, Infinity subscription, instructions).
 */
export async function clearModelCaches(): Promise<number> {
  let deleted = 0;
  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    for (const name of names) {
      const ok = await caches.delete(name);
      if (ok) deleted++;
    }
  }
  await clearOpfs();
  return deleted;
}

/**
 * Factory reset: wipes all model caches, SW caches, SW registrations, OPFS, IndexedDB, and localStorage.
 */
export async function factoryResetAll(): Promise<void> {
  await clearModelCaches();
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    } catch {
      // ignore SW unregister failures
    }
  }
  await deleteDatabaseCompletely();
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    // ignore storage errors
  }
}
