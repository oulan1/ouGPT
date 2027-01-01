import { ORDERED_PROFILES, REASONING_META, resolveVariantForProfile } from '../config/models';
import { FILE_ACCEPT_ATTR } from '../core/files';
import { escapeHtml, formatBytes } from '../core/format';
import { isSpeechSupported, VoiceInputController } from '../core/speech';
import type { AppState } from '../core/state';
import type { Attachment, ModelProfileId, ReasoningLevel } from '../types';
import { icons } from './icons';
import { showToast } from './toast';

export interface ComposerCallbacks {
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  onSelectProfile: (profileId: ModelProfileId) => void;
  onInstallProfile: (profileId: ModelProfileId) => void;
  onSelectReasoning: (level: ReasoningLevel) => void;
  onLockedInfinityClick: () => void;
  onToggleWebSearch: () => void;
  onFilesSelected: (files: FileList) => Promise<void>;
  onOpenImageTool: () => void;
  onOpenMusicTool: () => void;
}

export class ComposerView {
  readonly element: HTMLElement;
  private textarea: HTMLTextAreaElement;
  private sendBtn: HTMLButtonElement;
  private micBtn: HTMLButtonElement;
  private plusBtn: HTMLButtonElement;
  private plusMenu: HTMLElement;
  private modelBtn: HTMLButtonElement;
  private modelMenu: HTMLElement;
  private reasonBtn: HTMLButtonElement;
  private reasonMenu: HTMLElement;
  private attachStrip: HTMLElement;
  private statusBar: HTMLElement;
  private fileInput: HTMLInputElement;
  private voice = new VoiceInputController();

  private attachments: Attachment[] = [];
  private plusOpen = false;
  private modelOpen = false;
  private reasonOpen = false;
  private lastState: AppState | null = null;
  private lastAttachKey = '';
  private lastToolsKey = '';
  private lastReasonKey = '';
  private lastModelStructureKey = '';

  constructor(private readonly cb: ComposerCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'composer-wrap';
    this.element.innerHTML = `
      <div class="composer-status-bar" hidden></div>
      <div class="composer-card">
        <div class="attachment-strip" hidden></div>
        <textarea class="composer-input" rows="1" placeholder="Спросите что угодно…" aria-label="Сообщение"></textarea>
        <div class="composer-controls">
          <div class="composer-left">
            <div class="popover-anchor">
              <button type="button" class="composer-plus-btn" aria-label="Инструменты" title="Инструменты">
                ${icons.plus(20)}
              </button>
              <div class="popover-menu tools-menu" hidden></div>
            </div>

            <div class="popover-anchor">
              <button type="button" class="pill-select-btn model-select-btn" aria-label="Выбор модели">
                <span class="model-btn-label">ouGPT 1</span>
                ${icons.chevronDown(14)}
              </button>
              <div class="popover-menu model-menu" hidden></div>
            </div>
          </div>

          <div class="composer-right">
            <div class="popover-anchor">
              <button type="button" class="pill-select-btn reason-select-btn" aria-label="Уровень размышления">
                <span class="reason-btn-label">Выкл</span>
                ${icons.chevronDown(14)}
              </button>
              <div class="popover-menu reason-menu" hidden></div>
            </div>

            <button type="button" class="icon-btn mic-btn" aria-label="Голосовой ввод" title="Голосовой ввод">
              ${icons.mic(18)}
            </button>

            <button type="button" class="send-btn" aria-label="Отправить" title="Отправить">
              ${icons.send(18)}
            </button>
          </div>
        </div>
        <input type="file" class="composer-file-input" accept="${FILE_ACCEPT_ATTR}" multiple hidden />
      </div>
    `;

    this.textarea = this.element.querySelector('.composer-input') as HTMLTextAreaElement;
    this.sendBtn = this.element.querySelector('.send-btn') as HTMLButtonElement;
    this.micBtn = this.element.querySelector('.mic-btn') as HTMLButtonElement;
    this.plusBtn = this.element.querySelector('.composer-plus-btn') as HTMLButtonElement;
    this.plusMenu = this.element.querySelector('.tools-menu') as HTMLElement;
    this.modelBtn = this.element.querySelector('.model-select-btn') as HTMLButtonElement;
    this.modelMenu = this.element.querySelector('.model-menu') as HTMLElement;
    this.reasonBtn = this.element.querySelector('.reason-select-btn') as HTMLButtonElement;
    this.reasonMenu = this.element.querySelector('.reason-menu') as HTMLElement;
    this.attachStrip = this.element.querySelector('.attachment-strip') as HTMLElement;
    this.statusBar = this.element.querySelector('.composer-status-bar') as HTMLElement;
    this.fileInput = this.element.querySelector('.composer-file-input') as HTMLInputElement;

    this.textarea.addEventListener('input', () => this.autoResize());
    this.textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.submit();
      }
    });

    this.sendBtn.addEventListener('click', () => {
      if (this.lastState?.isGenerating) {
        this.cb.onStop();
      } else {
        this.submit();
      }
    });

    this.plusBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMenu('plus');
    });
    this.modelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMenu('model');
    });
    this.reasonBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMenu('reason');
    });

    this.fileInput.addEventListener('change', async () => {
      if (this.fileInput.files && this.fileInput.files.length > 0) {
        await this.cb.onFilesSelected(this.fileInput.files);
      }
      this.fileInput.value = '';
    });

    this.attachStrip.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-remove-att]');
      if (!btn) return;
      const id = btn.dataset.removeAtt!;
      const removed = this.attachments.find((a) => a.id === id);
      if (removed?.imagePreviewUrl) URL.revokeObjectURL(removed.imagePreviewUrl);
      this.attachments = this.attachments.filter((a) => a.id !== id);
      this.renderAttachments();
    });

    this.plusMenu.addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tool]');
      if (!item || item.disabled) return;
      const tool = item.dataset.tool;
      this.closeAllMenus();
      if (tool === 'upload') this.fileInput.click();
      else if (tool === 'search') this.cb.onToggleWebSearch();
      else if (tool === 'image') this.cb.onOpenImageTool();
      else if (tool === 'music') this.cb.onOpenMusicTool();
    });

    this.modelMenu.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const installBtn = target.closest<HTMLButtonElement>('[data-install-profile]');
      if (installBtn) {
        e.stopPropagation();
        if (installBtn.disabled) return;
        this.cb.onInstallProfile(installBtn.dataset.installProfile as ModelProfileId);
        return;
      }
      const row = target.closest<HTMLElement>('[data-select-profile]');
      if (!row || row.classList.contains('is-disabled')) return;
      this.cb.onSelectProfile(row.dataset.selectProfile as ModelProfileId);
      this.closeAllMenus();
    });

    this.reasonMenu.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-reason]');
      if (!btn) return;
      const level = btn.dataset.reason as ReasoningLevel;
      this.closeAllMenus();
      if (level === 'infinity' && this.lastState?.subscription.plan !== 'infinity') {
        this.cb.onLockedInfinityClick();
        return;
      }
      this.cb.onSelectReasoning(level);
    });

    this.micBtn.addEventListener('click', () => {
      if (!this.lastState?.online) {
        showToast('Голосовой ввод недоступен без интернета.', 'warning');
        return;
      }
      if (!isSpeechSupported()) {
        showToast('Голосовой ввод не поддерживается в этом браузере.', 'warning');
        return;
      }
      if (this.voice.isListening()) {
        this.voice.stop();
        return;
      }
      const baseText = this.textarea.value.trim();
      let finalAccum = '';
      const started = this.voice.start({
        onTranscript: (text, isFinal) => {
          if (isFinal) {
            finalAccum = finalAccum ? `${finalAccum} ${text}` : text;
            this.textarea.value = baseText ? `${baseText} ${finalAccum}` : finalAccum;
            this.autoResize();
            this.textarea.focus();
          } else {
            const combined = [baseText, finalAccum, text].filter(Boolean).join(' ');
            this.textarea.value = combined;
            this.autoResize();
          }
        },
        onError: (msg) => showToast(msg, 'warning'),
        onEnd: () => this.micBtn.classList.remove('is-listening'),
      });
      if (started) this.micBtn.classList.add('is-listening');
    });

    document.addEventListener('click', (e) => {
      if (!this.element.contains(e.target as Node)) {
        this.closeAllMenus();
      }
    });
  }

  private toggleMenu(kind: 'plus' | 'model' | 'reason'): void {
    const nextPlus = kind === 'plus' ? !this.plusOpen : false;
    const nextModel = kind === 'model' ? !this.modelOpen : false;
    const nextReason = kind === 'reason' ? !this.reasonOpen : false;
    this.plusOpen = nextPlus;
    this.modelOpen = nextModel;
    this.reasonOpen = nextReason;
    this.plusMenu.hidden = !this.plusOpen;
    this.modelMenu.hidden = !this.modelOpen;
    this.reasonMenu.hidden = !this.reasonOpen;
    this.plusBtn.classList.toggle('is-open', this.plusOpen);
    this.plusBtn.innerHTML = this.plusOpen ? icons.close(20) : icons.plus(20);
  }

  private closeAllMenus(): void {
    this.plusOpen = false;
    this.modelOpen = false;
    this.reasonOpen = false;
    this.plusMenu.hidden = true;
    this.modelMenu.hidden = true;
    this.reasonMenu.hidden = true;
    this.plusBtn.classList.remove('is-open');
    this.plusBtn.innerHTML = icons.plus(20);
  }

  private autoResize(): void {
    this.textarea.style.height = 'auto';
    const next = Math.min(180, Math.max(26, this.textarea.scrollHeight));
    this.textarea.style.height = `${next}px`;
  }

  addAttachment(att: Attachment): void {
    this.attachments.push(att);
    this.renderAttachments();
  }

  setDraftText(text: string): void {
    this.textarea.value = text;
    this.autoResize();
    this.textarea.focus();
  }

  private renderAttachments(): void {
    const showSearchChip = Boolean(this.lastState?.settings.webSearchEnabled && this.lastState?.online);
    const key = `${showSearchChip ? 1 : 0}|${this.attachments.map((a) => `${a.id}:${a.kind}`).join(',')}`;
    if (key === this.lastAttachKey) return;
    this.lastAttachKey = key;

    if (this.attachments.length === 0 && !showSearchChip) {
      this.attachStrip.hidden = true;
      this.attachStrip.innerHTML = '';
      return;
    }
    this.attachStrip.hidden = false;

    const searchHtml = showSearchChip
      ? `<div class="att-chip att-chip--search">
           ${icons.globe(13)}
           <span>Поиск в сети</span>
           <button type="button" class="att-remove" data-toggle-search-off="1" aria-label="Отключить поиск">${icons.close(12)}</button>
         </div>`
      : '';

    const itemsHtml = this.attachments
      .map((att) => {
        if (att.kind === 'image' && att.imagePreviewUrl) {
          return `
            <div class="att-chip att-chip--img">
              <img src="${escapeHtml(att.imagePreviewUrl)}" alt="${escapeHtml(att.name)}" />
              <span>${escapeHtml(att.name)}</span>
              <button type="button" class="att-remove" data-remove-att="${escapeHtml(att.id)}" aria-label="Убрать">${icons.close(12)}</button>
            </div>`;
        }
        return `
          <div class="att-chip">
            ${icons.file(13)}
            <span>${escapeHtml(att.name)}</span>
            <small>${formatBytes(att.size)}</small>
            <button type="button" class="att-remove" data-remove-att="${escapeHtml(att.id)}" aria-label="Убрать">${icons.close(12)}</button>
          </div>`;
      })
      .join('');

    this.attachStrip.innerHTML = searchHtml + itemsHtml;
    this.attachStrip.querySelector('[data-toggle-search-off]')?.addEventListener('click', () => {
      this.cb.onToggleWebSearch();
    });
  }

  private submit(): void {
    if (this.lastState?.isGenerating) return;
    const text = this.textarea.value.trim();
    if (!text && this.attachments.length === 0) return;
    const sent = [...this.attachments];
    this.attachments = [];
    this.textarea.value = '';
    this.autoResize();
    this.renderAttachments();
    this.cb.onSend(text, sent);
  }

  private renderToolsMenu(state: AppState): void {
    const searchDisabled = !state.online;
    const imageDisabled = !state.hardware.imageSupported;
    const key = `${searchDisabled ? 1 : 0}|${state.settings.webSearchEnabled ? 1 : 0}|${imageDisabled ? 1 : 0}|${state.hardware.imageDisabledReason ?? ''}`;
    if (key === this.lastToolsKey) return;
    this.lastToolsKey = key;

    const searchTitle = searchDisabled ? 'Недоступно в офлайн-режиме' : 'Поиск актуальной информации в сети';
    const imageTitle = imageDisabled
      ? (state.hardware.imageDisabledReason ?? 'Недоступно на данном устройстве')
      : 'Локальная генерация изображений (ouGPT Image 1)';

    // EXACTLY 4 tool menu items matching the reference layout
    this.plusMenu.innerHTML = `
      <button type="button" class="menu-item" data-tool="upload">
        <span class="menu-item-icon">${icons.paperclip(17)}</span>
        <span class="menu-item-label">Загрузить файлы</span>
      </button>
      <button type="button" class="menu-item ${state.settings.webSearchEnabled && state.online ? 'is-active' : ''} ${searchDisabled ? 'is-disabled' : ''}" data-tool="search" ${searchDisabled ? 'disabled' : ''} title="${escapeHtml(searchTitle)}">
        <span class="menu-item-icon">${searchDisabled ? icons.wifiOff(17) : icons.globe(17)}</span>
        <span class="menu-item-label">Поиск в сети</span>
        ${searchDisabled ? '<span class="menu-item-note">Офлайн</span>' : state.settings.webSearchEnabled ? `<span class="menu-item-check">${icons.check(14)}</span>` : ''}
      </button>
      <button type="button" class="menu-item ${imageDisabled ? 'is-disabled' : ''}" data-tool="image" ${imageDisabled ? 'disabled' : ''} title="${escapeHtml(imageTitle)}">
        <span class="menu-item-icon">${icons.image(17)}</span>
        <span class="menu-item-label">Создание изображений</span>
        ${imageDisabled ? '<span class="menu-item-note">Недоступно</span>' : ''}
      </button>
      <button type="button" class="menu-item" data-tool="music">
        <span class="menu-item-icon">${icons.music(17)}</span>
        <span class="menu-item-label">Создание музыки</span>
      </button>
    `;
  }

  private renderModelMenu(state: AppState): void {
    const { hardware, settings, cachedVariantIds, modelDownloads, online } = state;
    const structureKey = ORDERED_PROFILES.map(({ profileId }) => {
      const resolved = resolveVariantForProfile(profileId, hardware.hasShaderF16);
      const dl = modelDownloads[resolved.variant.id];
      const status = dl?.status ?? 'idle';
      return [
        profileId,
        resolved.enabled ? 1 : 0,
        settings.selectedProfile === profileId ? 1 : 0,
        hardware.recommendedProfile === profileId ? 1 : 0,
        cachedVariantIds.has(resolved.variant.id) ? 1 : 0,
        status,
        online ? 1 : 0,
        hardware.hasWebGPU ? 1 : 0,
      ].join(':');
    }).join('|');

    if (structureKey === this.lastModelStructureKey) {
      // Patch downloading progress bars in place so CSS width transitions glide smoothly.
      for (const { profileId } of ORDERED_PROFILES) {
        const resolved = resolveVariantForProfile(profileId, hardware.hasShaderF16);
        const dl = modelDownloads[resolved.variant.id];
        if (dl?.status !== 'downloading') continue;
        const row = this.modelMenu.querySelector<HTMLElement>(`[data-select-profile="${profileId}"]`);
        if (!row) continue;
        const pct = Math.max(0, Math.min(100, Math.round(dl.progress)));
        const fill = row.querySelector<HTMLElement>('.model-progress-fill');
        const pctEl = row.querySelector<HTMLElement>('.model-progress-pct');
        const metaEl = row.querySelector<HTMLElement>('.model-row-meta');
        if (fill) fill.style.width = `${pct}%`;
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (metaEl && dl.text) metaEl.textContent = dl.text;
      }
      return;
    }
    this.lastModelStructureKey = structureKey;

    const rows = ORDERED_PROFILES.map(({ profileId, displayName }) => {
      const resolved = resolveVariantForProfile(profileId, hardware.hasShaderF16);
      const { variant, enabled, disabledReason } = resolved;
      const isSelected = settings.selectedProfile === profileId;
      const isRecommended = hardware.recommendedProfile === profileId;
      const isCached = cachedVariantIds.has(variant.id);
      const dl = modelDownloads[variant.id];
      const isDownloading = dl?.status === 'downloading';
      const isCompleting = dl?.status === 'completing';
      const disableRow = !hardware.hasWebGPU || !enabled;

      const sizeNote =
        variant.quant === 'q4f32_1'
          ? `${formatBytes(variant.weightsBytes)} · f32 (~${variant.vramGB.toFixed(2)} GiB VRAM)`
          : `${formatBytes(variant.weightsBytes)} · ~${variant.vramGB.toFixed(2)} GiB VRAM`;

      let actionHtml = '';
      if (isDownloading) {
        const pct = Math.max(0, Math.min(100, Math.round(dl.progress)));
        actionHtml = `
          <div class="model-progress-box">
            <div class="model-progress-track">
              <div class="model-progress-fill" style="width:${pct}%"></div>
            </div>
            <span class="model-progress-pct mono">${pct}%</span>
          </div>
        `;
      } else if (isCompleting) {
        actionHtml = `
          <div class="model-complete-badge">
            ${icons.check(14)}
            <span>Готово</span>
          </div>
        `;
      } else if (!isCached && enabled && hardware.hasWebGPU) {
        const offlineBlock = !online;
        actionHtml = `
          <button type="button" class="model-install-btn ${offlineBlock ? 'is-disabled' : ''}" data-install-profile="${profileId}" ${offlineBlock ? 'disabled title="Нужен интернет для скачивания модели"' : ''}>
            ${icons.download(13)}
            <span>Установить</span>
          </button>
        `;
      }
      // When already installed (`isCached && !isDownloading && !isCompleting`), leave clean empty space on the right!

      const rowTitle = !hardware.hasWebGPU
        ? 'WebGPU не обнаружен'
        : disabledReason ?? (variant.quant === 'q4f32_1' ? 'Совместимый режим без shader-f16. На слабых телефонах может не хватить ~4.33 GiB VRAM.' : variant.description);

      return `
        <div class="model-row ${isSelected ? 'is-selected' : ''} ${disableRow ? 'is-disabled' : ''} ${isCompleting ? 'is-completing' : ''}" data-select-profile="${profileId}" title="${escapeHtml(rowTitle)}">
          <div class="model-row-info">
            <div class="model-row-title-line">
              <span class="model-row-name">${escapeHtml(displayName)}</span>
              ${isRecommended ? '<span class="rec-badge">Рекомендуется</span>' : ''}
            </div>
            <div class="model-row-meta">${
              isDownloading && dl.text
                ? escapeHtml(dl.text)
                : disableRow && disabledReason
                  ? escapeHtml(disabledReason)
                  : escapeHtml(sizeNote)
            }</div>
          </div>
          <div class="model-row-right">${actionHtml}</div>
        </div>
      `;
    }).join('');

    this.modelMenu.innerHTML = rows;
  }

  private renderReasonMenu(state: AppState): void {
    const isInfUnlocked = state.subscription.plan === 'infinity';
    const key = `${isInfUnlocked ? 1 : 0}|${state.settings.reasoningLevel}`;
    if (key === this.lastReasonKey) return;
    this.lastReasonKey = key;
    const order: ReasoningLevel[] = ['off', 'medium', 'high', 'infinity'];
    this.reasonMenu.innerHTML = order
      .map((level) => {
        const meta = REASONING_META[level];
        const locked = level === 'infinity' && !isInfUnlocked;
        const active = state.settings.reasoningLevel === level;
        return `
          <button type="button" class="menu-item reason-item ${active ? 'is-active' : ''} ${locked ? 'is-locked' : ''}" data-reason="${level}">
            <span class="menu-item-icon">${
              level === 'infinity'
                ? locked
                  ? icons.lock(15)
                  : icons.infinity(16)
                : level === 'off'
                  ? icons.close(14)
                  : icons.brain(15)
            }</span>
            <span class="reason-item-text">
              <span class="reason-item-title">${escapeHtml(meta.label)}</span>
              <span class="reason-item-hint">${escapeHtml(locked ? 'Требуется подписка Infinity' : meta.shortHint)}</span>
            </span>
            ${active && !locked ? `<span class="menu-item-check">${icons.check(14)}</span>` : ''}
          </button>
        `;
      })
      .join('');
  }

  render(state: AppState): void {
    this.lastState = state;
    const selectedMeta = ORDERED_PROFILES.find((p) => p.profileId === state.settings.selectedProfile);
    const modelLabel = this.modelBtn.querySelector('.model-btn-label') as HTMLElement;
    modelLabel.textContent = selectedMeta?.displayName ?? 'ouGPT 1';

    const reasonLabel = this.reasonBtn.querySelector('.reason-btn-label') as HTMLElement;
    const curReason = REASONING_META[state.settings.reasoningLevel];
    reasonLabel.textContent = curReason.label;
    this.reasonBtn.classList.toggle('is-infinity', state.settings.reasoningLevel === 'infinity');

    // Mic offline / unsupported state
    const micSupported = isSpeechSupported();
    const micDisabled = !state.online || !micSupported;
    this.micBtn.disabled = micDisabled;
    this.micBtn.classList.toggle('is-disabled', micDisabled);
    this.micBtn.title = !state.online
      ? 'Голосовой ввод недоступен в офлайн-режиме'
      : !micSupported
        ? 'Браузер не поддерживает голосовой ввод'
        : 'Голосовой ввод (ru-RU)';
    this.micBtn.innerHTML = micDisabled ? icons.micOff(18) : icons.mic(18);

    // Send / Stop toggle
    if (state.isGenerating) {
      this.sendBtn.classList.add('is-stop');
      this.sendBtn.innerHTML = icons.stop(16);
      this.sendBtn.title = 'Остановить генерацию';
      this.sendBtn.setAttribute('aria-label', 'Остановить генерацию');
    } else {
      this.sendBtn.classList.remove('is-stop');
      this.sendBtn.innerHTML = icons.send(18);
      this.sendBtn.title = 'Отправить';
      this.sendBtn.setAttribute('aria-label', 'Отправить');
    }

    // Status bar (busy module / offline notice)
    if (state.moduleBusyText) {
      this.statusBar.hidden = false;
      this.statusBar.className = 'composer-status-bar is-busy';
      this.statusBar.innerHTML = `<span class="think-pulse-dots"><i></i><i></i><i></i></span><span>${escapeHtml(state.moduleBusyText)}</span>`;
    } else if (!state.online) {
      this.statusBar.hidden = false;
      this.statusBar.className = 'composer-status-bar is-offline';
      this.statusBar.innerHTML = `${icons.wifiOff(14)}<span>Офлайн-режим: локальные модели работают без сети, онлайн-функции отключены</span>`;
    } else {
      this.statusBar.hidden = true;
    }

    this.renderAttachments();
    this.renderToolsMenu(state);
    this.renderModelMenu(state);
    this.renderReasonMenu(state);
  }
}
