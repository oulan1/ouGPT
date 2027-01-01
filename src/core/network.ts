export type NetworkListener = (online: boolean) => void;

class NetworkMonitor {
  private listeners = new Set<NetworkListener>();
  private online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private initialized = false;

  init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;
    this.online = navigator.onLine;
    window.addEventListener('online', this.handleChange);
    window.addEventListener('offline', this.handleChange);
  }

  destroy(): void {
    if (!this.initialized || typeof window === 'undefined') return;
    window.removeEventListener('online', this.handleChange);
    window.removeEventListener('offline', this.handleChange);
    this.initialized = false;
  }

  private handleChange = (): void => {
    const next = navigator.onLine;
    if (next === this.online) return;
    this.online = next;
    for (const cb of this.listeners) {
      cb(next);
    }
  };

  isOnline(): boolean {
    return this.online;
  }

  subscribe(listener: NetworkListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const networkMonitor = new NetworkMonitor();
