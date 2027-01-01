import { ADMIN_PASSCODE } from '../config/models';
import { escapeHtml } from '../core/format';
import { generateInfinityKey, normalizeDeviceId } from '../core/subscription';
import { icons } from './icons';
import { openModal, promptDialog } from './modal';
import { showToast } from './toast';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function openAdminEasterEgg(currentDeviceId: string): Promise<void> {
  const password = await promptDialog({
    title: 'Служебный доступ ouForge',
    label: 'Введите пароль администратора',
    placeholder: '••••',
    inputType: 'password',
    confirmLabel: 'Войти',
  });
  if (password === null) return;
  if (password !== ADMIN_PASSCODE) {
    showToast('Неверный пароль.', 'error');
    return;
  }

  const handle = openModal({
    title: 'ouForge Admin — Генератор Infinity',
    subtitle: 'Детерминированный выпуск ключей активации по Device ID',
    size: 'md',
    className: 'admin-modal-overlay',
  });

  handle.body.innerHTML = `
    <div class="admin-panel">
      <div class="field-group">
        <label class="field-label" for="admin-device-input">Device ID</label>
        <div class="input-with-btn">
          <input id="admin-device-input" class="field-input mono" type="text" placeholder="OU-XXXX-XXXX-XXXX" value="${escapeHtml(currentDeviceId)}" />
          <button type="button" class="btn btn--ghost" id="admin-fill-mine">Подставить мой ID</button>
        </div>
      </div>
      <div class="admin-actions-row">
        <button type="button" class="btn btn--primary" id="admin-generate-btn">${icons.key(15)}<span>Сгенерировать ключ</span></button>
      </div>
      <div class="admin-key-box" id="admin-key-box" hidden>
        <span class="admin-key-label">Готовый ключ Infinity</span>
        <div class="admin-key-output-row">
          <code class="admin-key-value mono" id="admin-key-output"></code>
          <button type="button" class="btn btn--ghost" id="admin-copy-btn">${icons.copy(15)}<span>Копировать</span></button>
        </div>
      </div>
    </div>
  `;

  const deviceInput = handle.body.querySelector('#admin-device-input') as HTMLInputElement;
  const keyBox = handle.body.querySelector('#admin-key-box') as HTMLElement;
  const keyOutput = handle.body.querySelector('#admin-key-output') as HTMLElement;

  handle.body.querySelector('#admin-fill-mine')?.addEventListener('click', () => {
    deviceInput.value = currentDeviceId;
    deviceInput.focus();
  });

  const runGenerate = () => {
    const norm = normalizeDeviceId(deviceInput.value);
    if (!norm) {
      showToast('Введите корректный Device ID.', 'warning');
      return;
    }
    const key = generateInfinityKey(norm);
    deviceInput.value = norm;
    keyOutput.textContent = key;
    keyBox.hidden = false;
  };

  handle.body.querySelector('#admin-generate-btn')?.addEventListener('click', runGenerate);
  handle.body.querySelector('#admin-copy-btn')?.addEventListener('click', async () => {
    const val = keyOutput.textContent?.trim() ?? '';
    if (!val) return;
    const ok = await copyText(val);
    showToast(ok ? 'Ключ скопирован в буфер обмена.' : 'Скопируйте ключ вручную.', ok ? 'success' : 'warning');
  });

  runGenerate();
}
