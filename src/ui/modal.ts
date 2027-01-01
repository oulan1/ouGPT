import { escapeHtml } from '../core/format';
import { icons } from './icons';

export interface ModalHandle {
  overlay: HTMLElement;
  dialog: HTMLElement;
  body: HTMLElement;
  close: () => void;
}

export function openModal(options: {
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closable?: boolean;
  className?: string;
  onClose?: () => void;
}): ModalHandle {
  const closable = options.closable ?? true;
  const overlay = document.createElement('div');
  overlay.className = `modal-overlay ${options.className ?? ''}`.trim();
  overlay.innerHTML = `
    <div class="modal-dialog modal-dialog--${options.size ?? 'md'}" role="dialog" aria-modal="true">
      <div class="modal-header">
        <div class="modal-header-text">
          <h2 class="modal-title">${escapeHtml(options.title)}</h2>
          ${options.subtitle ? `<p class="modal-subtitle">${escapeHtml(options.subtitle)}</p>` : ''}
        </div>
        ${
          closable
            ? `<button type="button" class="icon-btn modal-close-btn" aria-label="Закрыть">${icons.close(18)}</button>`
            : ''
        }
      </div>
      <div class="modal-body"></div>
    </div>
  `;

  const dialog = overlay.querySelector('.modal-dialog') as HTMLElement;
  const body = overlay.querySelector('.modal-body') as HTMLElement;
  let closed = false;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && closable) {
      e.stopPropagation();
      close();
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKeyDown);
    overlay.classList.remove('is-open');
    setTimeout(() => overlay.remove(), 220);
    options.onClose?.();
  };

  if (closable) {
    overlay.querySelector('.modal-close-btn')?.addEventListener('click', close);
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) close();
    });
    window.addEventListener('keydown', onKeyDown);
  }

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('is-open'));

  return { overlay, dialog, body, close };
}

export function confirmDialog(options: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: boolean) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const handle = openModal({
      title: options.title,
      size: 'sm',
      onClose: () => finish(false),
    });
    handle.body.innerHTML = `
      <p class="modal-message">${escapeHtml(options.message)}</p>
      <div class="modal-actions">
        <button type="button" class="btn btn--ghost" data-act="cancel">${escapeHtml(options.cancelLabel ?? 'Отмена')}</button>
        <button type="button" class="btn ${options.danger ? 'btn--danger' : 'btn--primary'}" data-act="confirm">${escapeHtml(options.confirmLabel ?? 'Подтвердить')}</button>
      </div>
    `;
    handle.body.querySelector('[data-act="cancel"]')?.addEventListener('click', () => {
      finish(false);
      handle.close();
    });
    handle.body.querySelector('[data-act="confirm"]')?.addEventListener('click', () => {
      finish(true);
      handle.close();
    });
  });
}

export function promptDialog(options: {
  title: string;
  label: string;
  placeholder?: string;
  initialValue?: string;
  inputType?: 'text' | 'password';
  confirmLabel?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const handle = openModal({
      title: options.title,
      size: 'sm',
      onClose: () => finish(null),
    });
    handle.body.innerHTML = `
      <form class="modal-form">
        <label class="field-label">${escapeHtml(options.label)}</label>
        <input class="field-input" type="${options.inputType ?? 'text'}" value="${escapeHtml(options.initialValue ?? '')}" placeholder="${escapeHtml(options.placeholder ?? '')}" autocomplete="off" />
        <div class="modal-actions">
          <button type="button" class="btn btn--ghost" data-act="cancel">Отмена</button>
          <button type="submit" class="btn btn--primary">${escapeHtml(options.confirmLabel ?? 'Готово')}</button>
        </div>
      </form>
    `;
    const input = handle.body.querySelector('input') as HTMLInputElement;
    const form = handle.body.querySelector('form') as HTMLFormElement;
    setTimeout(() => {
      input.focus();
      input.select();
    }, 40);
    handle.body.querySelector('[data-act="cancel"]')?.addEventListener('click', () => {
      finish(null);
      handle.close();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      finish(input.value);
      handle.close();
    });
  });
}
