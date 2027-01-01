import { FILE_ACCEPT_ATTR } from '../core/files';
import { escapeHtml, formatBytes } from '../core/format';
import { isSpeechSupported, VoiceInputController } from '../core/speech';
import type { AppState } from '../core/state';
import type { Attachment, ModelProfileId, ReasoningLevel } from '../types';
import { FusionWidget } from './fusion-widget';
import { icons } from './icons';
import { showToast } from './toast';

export interface ComposerCallbacks {
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  onSelectProfile: (profileId: ModelProfileId) => void;
  onInstallProfile: (profileId: ModelProfileId) => void;
  onSelectReasoning: (level: ReasoningLevel) => void;
  onResetFusion: () => void;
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
  private fusion: FusionWidget;
  private attachStrip: HTMLElement;
  private statusBar: HTMLElement;
  private fileInput: HTMLInputElement;
  private voice = new VoiceInputController();

  private attachments: Attachment[] = [];
  private plusOpen = false;
  private lastState: AppState | null = null;
  private lastAttachKey = '';
  private lastToolsKey = '';

  constructor(private readonly cb: ComposerCallbacks) {
    this.fusion = new FusionWidget({
      onSelectProfile: (pid) => this.cb.onSelectProfile(pid),
      onInstallProfile: (pid) => this.cb.onInstallProfile(pid),
      onSelectReasoning: (lvl) => this.cb.onSelectReasoning(lvl),
      onResetDefault: () => this.cb.onResetFusion(),
      onOpenSettingsSubscription: () => this.cb.onLockedInfinityClick(),
    });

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
            <div class="fusion-slot"></div>
          </div>

          <div class="composer-right">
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

    this.element.querySelector('.fusion-slot')!.replaceWith(this.fusion.element);

    this.textarea = this.element.querySelector('.composer-input') as HTMLTextAreaElement;
    this.sendBtn = this.element.querySelector('.send-btn') as HTMLButtonElement;
    this.micBtn = this.element.querySelector('.mic-btn') as HTMLButtonElement;
    this.plusBtn = this.element.querySelector('.composer-plus-btn') as HTMLButtonElement;
    this.plusMenu = this.element.querySelector('.tools-menu') as HTMLElement;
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
      this.fusion.close();
      this.togglePlus();
    });

    this.fusion.element.querySelector('.fusion-trigger-btn')?.addEventListener('click', () => {
      this.plusOpen = false;
      this.plusMenu.hidden = true;
      this.plusBtn.classList.remove('is-open');
      this.plusBtn.innerHTML = icons.plus(20);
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

  private togglePlus(): void {
    this.plusOpen = !this.plusOpen;
    this.plusMenu.hidden = !this.plusOpen;
    this.plusBtn.classList.toggle('is-open', this.plusOpen);
    this.plusBtn.innerHTML = this.plusOpen ? icons.close(20) : icons.plus(20);
  }

  private closeAllMenus(): void {
    this.plusOpen = false;
    this.plusMenu.hidden = true;
    this.plusBtn.classList.remove('is-open');
    this.plusBtn.innerHTML = icons.plus(20);
    this.fusion.close();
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

  render(state: AppState): void {
    this.lastState = state;
    this.fusion.render(state);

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
  }
}
