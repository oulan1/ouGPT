import { MAX_AVATAR_BYTES } from '../config/models';
import {
  clearModelCaches,
  factoryResetAll,
  getStorageSummary,
} from '../core/cache-manager';
import { escapeHtml, formatBytes } from '../core/format';
import { saveProfile, saveSettings, saveSubscription } from '../core/storage';
import type { Store } from '../core/state';
import { verifyInfinityKey } from '../core/subscription';
import { icons } from './icons';
import { confirmDialog, openModal } from './modal';
import { showToast } from './toast';

export function openSettingsModal(params: {
  store: Store;
  onCacheCleared: () => Promise<void>;
  onUnloadLlm: () => Promise<void>;
}): void {
  const { store } = params;
  const st = store.get();

  let pendingAvatarBlob: Blob | null | undefined = undefined;
  let pendingAvatarMime: string | null | undefined = undefined;
  let pendingPreviewUrl: string | null = null;

  const handle = openModal({
    title: 'Настройки',
    subtitle: 'Профиль, подписка, инструкции и локальное хранилище',
    size: 'lg',
    onClose: () => {
      if (pendingPreviewUrl) {
        URL.revokeObjectURL(pendingPreviewUrl);
        pendingPreviewUrl = null;
      }
    },
  });

  const isInfinity = st.subscription.plan === 'infinity';

  handle.body.innerHTML = `
    <div class="settings-tabs" role="tablist">
      <button type="button" class="settings-tab is-active" data-tab="profile">${icons.user(15)}<span>Профиль</span></button>
      <button type="button" class="settings-tab" data-tab="subscription">${icons.infinity(15)}<span>Подписка</span></button>
      <button type="button" class="settings-tab" data-tab="instructions">${icons.shield(15)}<span>Инструкции</span></button>
      <button type="button" class="settings-tab" data-tab="cache">${icons.database(15)}<span>Кэш и память</span></button>
    </div>

    <div class="settings-panel is-active" data-panel="profile">
      <div class="avatar-picker">
        <div class="avatar-preview-ring" id="set-avatar-preview">
          ${st.avatarUrl ? `<img src="${escapeHtml(st.avatarUrl)}" alt="Аватар" />` : `<span class="avatar-placeholder">${icons.user(34)}</span>`}
        </div>
        <div class="avatar-picker-meta">
          <div class="btn-row">
            <label class="btn btn--ghost file-label-btn">
              ${icons.upload(15)}
              <span>Сменить аватар</span>
              <input type="file" id="set-avatar-input" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
            </label>
            <button type="button" class="btn btn--ghost" id="set-avatar-clear">Убрать</button>
          </div>
          <p class="field-hint">Поддерживаются PNG, JPG, WebP и анимированные GIF (до ${formatBytes(MAX_AVATAR_BYTES)}).</p>
        </div>
      </div>
      <div class="field-group">
        <label class="field-label" for="set-nickname">Никнейм</label>
        <input id="set-nickname" class="field-input" type="text" maxlength="32" value="${escapeHtml(st.profile?.nickname ?? '')}" />
      </div>
      <div class="settings-save-row">
        <button type="button" class="btn btn--primary" id="set-save-profile">Сохранить профиль</button>
      </div>
    </div>

    <div class="settings-panel" data-panel="subscription">
      <div class="sub-status-card ${isInfinity ? 'is-infinity' : ''}">
        <div class="sub-status-icon">${isInfinity ? icons.infinity(22) : icons.lock(20)}</div>
        <div class="sub-status-info">
          <div class="sub-status-title">${isInfinity ? 'Тариф Infinity активен' : 'Базовый тариф Free'}</div>
          <div class="sub-status-desc">${
            isInfinity
              ? 'Максимальный уровень размышлений Infinity полностью разблокирован.'
              : 'Активируйте ключ по ID устройства, чтобы открыть режим размышлений Infinity.'
          }</div>
        </div>
      </div>

      <div class="field-group">
        <label class="field-label">ID устройства (Device ID)</label>
        <div class="input-with-btn">
          <input class="field-input mono" type="text" readonly value="${escapeHtml(st.subscription.deviceId)}" />
          <button type="button" class="btn btn--ghost" id="set-copy-device">${icons.copy(15)}<span>Копировать</span></button>
        </div>
      </div>

      <div class="field-group">
        <label class="field-label" for="set-license-input">Ключ подписки</label>
        <div class="input-with-btn">
          <input id="set-license-input" class="field-input mono" type="text" placeholder="OUGPT-XXXX-XXXX-XXXX" value="${escapeHtml(st.subscription.licenseKey ?? '')}" />
          <button type="button" class="btn btn--primary" id="set-activate-key">Активировать</button>
        </div>
      </div>
    </div>

    <div class="settings-panel" data-panel="instructions">
      <div class="info-banner">
        ${icons.shield(16)}
        <span>Защищённый системный профиль <strong>ouGPT 1</strong> (ouForge) всегда активен. Ниже можно добавить свои пожелания по стилю и формату ответов.</span>
      </div>
      <div class="field-group">
        <label class="field-label" for="set-custom-inst">Дополнительные пользовательские инструкции</label>
        <textarea id="set-custom-inst" class="field-textarea" rows="6" placeholder="Например: отвечай кратко, приводи примеры на TypeScript, структурируй ответы списками…">${escapeHtml(st.settings.customInstructions)}</textarea>
      </div>
      <div class="settings-save-row">
        <button type="button" class="btn btn--primary" id="set-save-inst">Сохранить инструкции</button>
      </div>
    </div>

    <div class="settings-panel" data-panel="cache">
      <div class="hardware-card">
        <div class="hw-title">${icons.cpu(15)}<span>Оборудование браузера</span></div>
        <div class="hw-grid">
          <div><span class="hw-k">Устройство</span><span class="hw-v">${st.hardware.deviceKind === 'mobile' ? 'Смартфон / планшет' : 'ПК / ноутбук'}</span></div>
          <div><span class="hw-k">WebGPU</span><span class="hw-v">${st.hardware.hasWebGPU ? 'Поддерживается' : 'Не найден'}</span></div>
          <div><span class="hw-k">shader-f16</span><span class="hw-v">${st.hardware.hasShaderF16 ? 'Да' : 'Нет (режим f32)'}</span></div>
          <div><span class="hw-k">Макс. буфер</span><span class="hw-v">${st.hardware.maxBufferSize ? formatBytes(st.hardware.maxBufferSize) : '—'}</span></div>
          <div><span class="hw-k">ОЗУ (hint)</span><span class="hw-v">${st.hardware.deviceMemoryGB ? `${st.hardware.deviceMemoryGB} GiB` : '—'}</span></div>
          <div><span class="hw-k">Адаптер</span><span class="hw-v">${escapeHtml(st.hardware.adapterLabel)}</span></div>
        </div>
      </div>

      <div class="storage-summary" id="set-storage-summary">
        <p class="field-hint">Подсчёт занятого места…</p>
      </div>

      <div class="cache-actions-row">
        <button type="button" class="btn btn--ghost btn--warn" id="set-clear-cache">
          ${icons.trash(15)}
          <span>Очистить весь кэш</span>
        </button>
        <button type="button" class="btn btn--danger" id="set-factory-reset">
          ${icons.alert(15)}
          <span>Сбросить всё</span>
        </button>
      </div>
      <p class="field-hint">
        «Очистить весь кэш» удаляет только скачанные модели, WASM/ONNX/Transformers кэши, OPFS и Service Worker кэш — ваши чаты, профиль, GIF, Device ID и подписка Infinity сохраняются.
        После очистки для повторного офлайн-доступа понадобится обновить страницу при наличии сети.
      </p>
    </div>
  `;

  // Tabs switching
  const tabs = Array.from(handle.body.querySelectorAll<HTMLButtonElement>('.settings-tab'));
  const panels = Array.from(handle.body.querySelectorAll<HTMLElement>('.settings-panel'));
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      tabs.forEach((t) => t.classList.toggle('is-active', t === tab));
      panels.forEach((p) => p.classList.toggle('is-active', p.dataset.panel === target));
      if (target === 'cache') refreshStorage();
    });
  });

  // Profile actions
  const avInput = handle.body.querySelector('#set-avatar-input') as HTMLInputElement;
  const avPreview = handle.body.querySelector('#set-avatar-preview') as HTMLElement;
  avInput.addEventListener('change', () => {
    const file = avInput.files?.[0];
    if (!file) return;
    if (file.size > MAX_AVATAR_BYTES) {
      showToast(`Максимальный размер аватара — ${formatBytes(MAX_AVATAR_BYTES)}.`, 'warning');
      return;
    }
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      showToast('Поддерживаются PNG, JPG, WebP и GIF.', 'warning');
      return;
    }
    pendingAvatarBlob = file;
    pendingAvatarMime = file.type;
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    pendingPreviewUrl = URL.createObjectURL(file);
    avPreview.innerHTML = `<img src="${escapeHtml(pendingPreviewUrl)}" alt="Аватар" />`;
  });

  handle.body.querySelector('#set-avatar-clear')?.addEventListener('click', () => {
    pendingAvatarBlob = null;
    pendingAvatarMime = null;
    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
      pendingPreviewUrl = null;
    }
    avPreview.innerHTML = `<span class="avatar-placeholder">${icons.user(34)}</span>`;
  });

  handle.body.querySelector('#set-save-profile')?.addEventListener('click', async () => {
    const nickEl = handle.body.querySelector('#set-nickname') as HTMLInputElement;
    const nickname = nickEl.value.trim();
    if (!nickname) {
      showToast('Никнейм не может быть пустым.', 'warning');
      return;
    }
    const prev = store.get().profile;
    const nextBlob = pendingAvatarBlob === undefined ? (prev?.avatarBlob ?? null) : pendingAvatarBlob;
    const nextMime = pendingAvatarMime === undefined ? (prev?.avatarMime ?? null) : pendingAvatarMime;
    const updated = {
      nickname,
      avatarBlob: nextBlob,
      avatarMime: nextMime,
      createdAt: prev?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    await saveProfile(updated);
    const nextUrl = nextBlob ? URL.createObjectURL(nextBlob) : null;
    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
      pendingPreviewUrl = null;
    }
    pendingAvatarBlob = undefined;
    store.update({ profile: updated });
    store.setAvatarUrl(nextUrl);
    showToast('Профиль обновлён.', 'success');
  });

  // Subscription actions
  handle.body.querySelector('#set-copy-device')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(store.get().subscription.deviceId);
      showToast('Device ID скопирован.', 'success');
    } catch {
      showToast('Не удалось скопировать автоматически.', 'warning');
    }
  });

  handle.body.querySelector('#set-activate-key')?.addEventListener('click', async () => {
    const input = handle.body.querySelector('#set-license-input') as HTMLInputElement;
    const key = input.value.trim().toUpperCase();
    const currentSub = store.get().subscription;
    if (!verifyInfinityKey(currentSub.deviceId, key)) {
      showToast('Неверный ключ для данного Device ID.', 'error');
      return;
    }
    const updatedSub = {
      ...currentSub,
      licenseKey: key,
      plan: 'infinity' as const,
      activatedAt: Date.now(),
    };
    await saveSubscription(updatedSub);
    store.update({ subscription: updatedSub });
    showToast('Подписка Infinity активирована!', 'success');
    handle.close();
  });

  // Custom instructions
  handle.body.querySelector('#set-save-inst')?.addEventListener('click', async () => {
    const ta = handle.body.querySelector('#set-custom-inst') as HTMLTextAreaElement;
    const nextSettings = { ...store.get().settings, customInstructions: ta.value.trim() };
    await saveSettings(nextSettings);
    store.update({ settings: nextSettings });
    showToast('Пользовательские инструкции сохранены.', 'success');
  });

  // Cache manager
  const summaryEl = handle.body.querySelector('#set-storage-summary') as HTMLElement;
  const refreshStorage = async () => {
    summaryEl.innerHTML = `<p class="field-hint">Обновление данных хранилища…</p>`;
    const s = await getStorageSummary();
    const ratio = s.quotaBytes > 0 ? Math.min(100, (s.usageBytes / s.quotaBytes) * 100) : 0;
    const listHtml =
      s.installedModules.length > 0
        ? s.installedModules
            .map(
              (m) => `
          <div class="cached-module-row">
            <span class="cached-module-name">${escapeHtml(m.displayName)}</span>
            <span class="cached-module-size mono">${formatBytes(m.approxBytes)}</span>
          </div>`,
            )
            .join('')
        : `<p class="field-hint">Скачанные модели пока отсутствуют.</p>`;

    summaryEl.innerHTML = `
      <div class="storage-meter">
        <div class="storage-meter-head">
          <span>Занято: <strong>${formatBytes(s.usageBytes)}</strong></span>
          <span>Квота браузера: ${s.quotaBytes ? formatBytes(s.quotaBytes) : '—'}</span>
        </div>
        <div class="storage-bar-track"><div class="storage-bar-fill" style="width:${Math.max(ratio, s.usageBytes > 0 ? 2 : 0).toFixed(1)}%"></div></div>
      </div>
      <div class="cached-modules-list">${listHtml}</div>
    `;
  };

  handle.body.querySelector('#set-clear-cache')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Очистить весь кэш?',
      message:
        'Будут удалены скачанные модели, кэш WASM/ONNX/Transformers, OPFS и Service Worker кэш. Чаты, профиль, аватар GIF, Device ID и подписка Infinity останутся нетронутыми.',
      confirmLabel: 'Очистить кэш',
      danger: true,
    });
    if (!ok) return;
    await params.onUnloadLlm();
    const count = await clearModelCaches();
    await params.onCacheCleared();
    await refreshStorage();
    showToast(`Кэш очищен (удалено разделов: ${count}).`, 'success');
  });

  handle.body.querySelector('#set-factory-reset')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Сбросить всё?',
      message:
        'ВНИМАНИЕ: будут полностью удалены ВСЕ данные — чаты, профиль, аватар, подписка Infinity, Device ID, настройки и все скачанные модели.',
      confirmLabel: 'Сбросить полностью',
      danger: true,
    });
    if (!ok) return;
    await params.onUnloadLlm();
    await factoryResetAll();
    window.location.reload();
  });
}
