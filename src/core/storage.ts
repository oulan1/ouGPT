import type { AppSettings, ChatMessage, ChatThread, SubscriptionState, UserProfile } from '../types';
import { generateDeviceId, verifyInfinityKey } from './subscription';

const DB_NAME = 'ougpt_db';
const DB_VERSION = 1;

const STORE_CHATS = 'chats';
const STORE_MESSAGES = 'messages';
const STORE_KV = 'kv';

const KEY_PROFILE = 'user_profile';
const KEY_SUBSCRIPTION = 'subscription';
const KEY_SETTINGS = 'app_settings';

export const DEFAULT_SETTINGS: AppSettings = {
  customInstructions: '',
  selectedProfile: 'standard',
  reasoningLevel: 'off',
  sidebarCollapsed: false,
  webSearchEnabled: false,
  modelDefaults: {
    miniVariantId: 'ougpt-1-mini-q4f16',
    standardVariantId: 'ougpt-1-q4f16',
    proVariantId: 'ougpt-1-pro-q4f16',
    imageModelId: 'image-sdxs-512',
    musicModelId: 'music-gen-v1',
    musicMode: 'synth',
  },
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CHATS)) {
        const chats = db.createObjectStore(STORE_CHATS, { keyPath: 'id' });
        chats.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        const msgs = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' });
        msgs.createIndex('chatId', 'chatId', { unique: false });
        msgs.createIndex('chatId_createdAt', ['chatId', 'createdAt'], { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Не удалось открыть IndexedDB'));
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Ошибка операции IndexedDB'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Ошибка транзакции IndexedDB'));
    tx.onabort = () => reject(tx.error ?? new Error('Транзакция IndexedDB прервана'));
  });
}

export async function initStorage(): Promise<void> {
  await openDb();
}

export async function getProfile(): Promise<UserProfile | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_KV, 'readonly');
  const data = await reqToPromise<UserProfile | undefined>(tx.objectStore(STORE_KV).get(KEY_PROFILE));
  return data ?? null;
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_KV, 'readwrite');
  tx.objectStore(STORE_KV).put(profile, KEY_PROFILE);
  await txDone(tx);
}

export async function getSubscription(): Promise<SubscriptionState> {
  const db = await openDb();
  const tx = db.transaction(STORE_KV, 'readwrite');
  const store = tx.objectStore(STORE_KV);
  const existing = await reqToPromise<SubscriptionState | undefined>(store.get(KEY_SUBSCRIPTION));
  if (existing && existing.deviceId) {
    // Re-validate plan deterministically so state is always consistent
    const valid = existing.licenseKey ? verifyInfinityKey(existing.deviceId, existing.licenseKey) : false;
    const normalized: SubscriptionState = {
      ...existing,
      plan: valid ? 'infinity' : 'free',
    };
    if (normalized.plan !== existing.plan) {
      store.put(normalized, KEY_SUBSCRIPTION);
      await txDone(tx);
    }
    return normalized;
  }
  const fresh: SubscriptionState = {
    deviceId: generateDeviceId(),
    licenseKey: null,
    plan: 'free',
    activatedAt: null,
  };
  store.put(fresh, KEY_SUBSCRIPTION);
  await txDone(tx);
  return fresh;
}

export async function saveSubscription(sub: SubscriptionState): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_KV, 'readwrite');
  tx.objectStore(STORE_KV).put(sub, KEY_SUBSCRIPTION);
  await txDone(tx);
}

export async function getSettings(): Promise<AppSettings> {
  const db = await openDb();
  const tx = db.transaction(STORE_KV, 'readonly');
  const saved = await reqToPromise<Partial<AppSettings> | undefined>(tx.objectStore(STORE_KV).get(KEY_SETTINGS));
  return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_KV, 'readwrite');
  tx.objectStore(STORE_KV).put(settings, KEY_SETTINGS);
  await txDone(tx);
}

export async function listChats(): Promise<ChatThread[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_CHATS, 'readonly');
  const all = await reqToPromise<ChatThread[]>(tx.objectStore(STORE_CHATS).getAll());
  return all.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

export async function saveChat(chat: ChatThread): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_CHATS, 'readwrite');
  tx.objectStore(STORE_CHATS).put(chat);
  await txDone(tx);
}

export async function deleteChat(chatId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_CHATS, STORE_MESSAGES], 'readwrite');
  tx.objectStore(STORE_CHATS).delete(chatId);
  const msgStore = tx.objectStore(STORE_MESSAGES);
  const idx = msgStore.index('chatId');
  const keys = await reqToPromise<IDBValidKey[]>(idx.getAllKeys(chatId));
  for (const key of keys) {
    msgStore.delete(key);
  }
  await txDone(tx);
}

export async function getChatMessages(chatId: string): Promise<ChatMessage[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_MESSAGES, 'readonly');
  const idx = tx.objectStore(STORE_MESSAGES).index('chatId');
  const rows = await reqToPromise<ChatMessage[]>(idx.getAll(chatId));
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveMessage(msg: ChatMessage): Promise<void> {
  const db = await openDb();
  // Strip transient object URLs before persisting Blobs
  const serializable: ChatMessage = {
    ...msg,
    media: msg.media ? { ...msg.media, url: undefined } : undefined,
  };
  const tx = db.transaction(STORE_MESSAGES, 'readwrite');
  tx.objectStore(STORE_MESSAGES).put(serializable);
  await txDone(tx);
}

export async function deleteMessage(messageId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MESSAGES, 'readwrite');
  tx.objectStore(STORE_MESSAGES).delete(messageId);
  await txDone(tx);
}

export async function deleteDatabaseCompletely(): Promise<void> {
  if (dbPromise) {
    try {
      const db = await dbPromise;
      db.close();
    } catch {
      // ignore close errors
    }
    dbPromise = null;
  }
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Не удалось удалить базу данных'));
    req.onblocked = () => resolve();
  });
}
