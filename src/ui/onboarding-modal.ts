import { MAX_AVATAR_BYTES } from '../config/models';
import { formatBytes } from '../core/format';
import type { UserProfile } from '../types';
import { icons } from './icons';
import { openModal } from './modal';
import { showToast } from './toast';

export function openOnboardingModal(onComplete: (profile: UserProfile) => Promise<void>): void {
  const handle = openModal({
    title: 'Добро пожаловать в ouGPT',
    subtitle: 'Локальный профиль студии ouForge — все данные хранятся только в вашем браузере',
    size: 'md',
    closable: false,
    className: 'onboarding-overlay',
  });

  let selectedBlob: Blob | null = null;
  let selectedMime: string | null = null;
  let previewUrl: string | null = null;

  handle.body.innerHTML = `
    <form class="onboarding-form" id="onboarding-form">
      <div class="avatar-picker">
        <div class="avatar-preview-ring" id="onb-avatar-preview">
          <span class="avatar-placeholder">${icons.user(34)}</span>
        </div>
        <div class="avatar-picker-meta">
          <label class="btn btn--ghost file-label-btn">
            ${icons.upload(15)}
            <span>Загрузить аватар</span>
            <input type="file" id="onb-avatar-input" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
          </label>
          <p class="field-hint">PNG, JPG, WebP или анимированный GIF (до ${formatBytes(MAX_AVATAR_BYTES)})</p>
        </div>
      </div>

      <div class="field-group">
        <label class="field-label" for="onb-nickname">Ваш никнейм</label>
        <input id="onb-nickname" class="field-input" type="text" maxlength="32" placeholder="Например: Алекс" required autocomplete="off" />
      </div>

      <div class="modal-actions modal-actions--end">
        <button type="submit" class="btn btn--primary btn--lg" id="onb-submit-btn">
          ${icons.sparkle(16)}
          <span>Начать работу</span>
        </button>
      </div>
    </form>
  `;

  const avatarInput = handle.body.querySelector('#onb-avatar-input') as HTMLInputElement;
  const preview = handle.body.querySelector('#onb-avatar-preview') as HTMLElement;
  const nickInput = handle.body.querySelector('#onb-nickname') as HTMLInputElement;
  const form = handle.body.querySelector('#onboarding-form') as HTMLFormElement;
  const submitBtn = handle.body.querySelector('#onb-submit-btn') as HTMLButtonElement;

  setTimeout(() => nickInput.focus(), 60);

  avatarInput.addEventListener('change', () => {
    const file = avatarInput.files?.[0];
    if (!file) return;
    if (file.size > MAX_AVATAR_BYTES) {
      showToast(`Размер файла превышает ${formatBytes(MAX_AVATAR_BYTES)}.`, 'warning');
      avatarInput.value = '';
      return;
    }
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      showToast('Поддерживаются PNG, JPG, WebP и GIF.', 'warning');
      avatarInput.value = '';
      return;
    }
    selectedBlob = file;
    selectedMime = file.type;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    preview.innerHTML = '';
    const img = document.createElement('img');
    img.src = previewUrl;
    img.alt = 'Аватар';
    preview.appendChild(img);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nickname = nickInput.value.trim();
    if (!nickname) {
      showToast('Введите никнейм.', 'warning');
      nickInput.focus();
      return;
    }
    submitBtn.disabled = true;
    const now = Date.now();
    await onComplete({
      nickname,
      avatarBlob: selectedBlob,
      avatarMime: selectedMime,
      createdAt: now,
      updatedAt: now,
    });
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    handle.close();
  });
}
