import { escapeHtml } from '../core/format';
import { icons } from './icons';

export type ToastKind = 'info' | 'success' | 'warning' | 'error';

let container: HTMLElement | null = null;

function ensureContainer(): HTMLElement {
  if (container && container.isConnected) return container;
  const el = document.createElement('div');
  el.className = 'toast-stack';
  el.setAttribute('aria-live', 'polite');
  document.body.appendChild(el);
  container = el;
  return el;
}

export function showToast(message: string, kind: ToastKind = 'info', durationMs = 3600): void {
  const host = ensureContainer();
  const el = document.createElement('div');
  el.className = `toast toast--${kind}`;
  const iconSvg =
    kind === 'success'
      ? icons.check(15)
      : kind === 'warning' || kind === 'error'
        ? icons.alert(15)
        : icons.sparkle(15);
  el.innerHTML = `<span class="toast-icon">${iconSvg}</span><span class="toast-text">${escapeHtml(message)}</span>`;
  host.appendChild(el);

  requestAnimationFrame(() => el.classList.add('is-visible'));

  const remove = () => {
    el.classList.remove('is-visible');
    setTimeout(() => el.remove(), 260);
  };
  el.addEventListener('click', remove);
  setTimeout(remove, durationMs);
}
