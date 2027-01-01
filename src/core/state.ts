import type {
  AppSettings,
  ChatMessage,
  ChatThread,
  HardwareProfile,
  ModelDownloadState,
  SubscriptionState,
  UserProfile,
} from '../types';
import { DEFAULT_SETTINGS } from './storage';

export interface AppState {
  hardware: HardwareProfile;
  online: boolean;
  profile: UserProfile | null;
  avatarUrl: string | null;
  subscription: SubscriptionState;
  settings: AppSettings;
  chats: ChatThread[];
  activeChatId: string | null;
  messages: ChatMessage[];
  searchQuery: string;
  cachedVariantIds: Set<string>;
  loadedVariantId: string | null;
  modelDownloads: Record<string, ModelDownloadState>;
  isGenerating: boolean;
  generatingStatus: string;
  moduleBusyText: string | null;
}

type StateListener = (state: AppState) => void;

export class Store {
  private state: AppState;
  private listeners = new Set<StateListener>();

  constructor(initial: AppState) {
    this.state = initial;
  }

  get(): AppState {
    return this.state;
  }

  update(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch };
    for (const cb of this.listeners) cb(this.state);
  }

  setAvatarUrl(nextUrl: string | null): void {
    if (this.state.avatarUrl && this.state.avatarUrl !== nextUrl) {
      URL.revokeObjectURL(this.state.avatarUrl);
    }
    this.update({ avatarUrl: nextUrl });
  }

  setModelDownload(variantId: string, dl: ModelDownloadState): void {
    this.update({
      modelDownloads: {
        ...this.state.modelDownloads,
        [variantId]: dl,
      },
    });
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export function createInitialState(
  hardware: HardwareProfile,
  subscription: SubscriptionState,
  online: boolean,
): AppState {
  return {
    hardware,
    online,
    profile: null,
    avatarUrl: null,
    subscription,
    settings: { ...DEFAULT_SETTINGS },
    chats: [],
    activeChatId: null,
    messages: [],
    searchQuery: '',
    cachedVariantIds: new Set<string>(),
    loadedVariantId: null,
    modelDownloads: {},
    isGenerating: false,
    generatingStatus: '',
    moduleBusyText: null,
  };
}
