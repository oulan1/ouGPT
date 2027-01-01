import { escapeHtml, formatBytes } from '../core/format';
import { renderMarkdownSafe } from '../core/markdown';
import type { AppState } from '../core/state';
import type { ChatMessage } from '../types';
import { createAudioPlayerElement } from './audio-player';
import { icons } from './icons';
import { openCodePreviewModal, openImageLightbox } from './preview-modal';
import { showToast } from './toast';

export interface ChatViewCallbacks {
  onQuickPrompt: (text: string) => void;
  onContinueMessage?: (msgId: string) => void;
  onRetryMessage?: (msgId: string) => void;
}

function downloadTextFile(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export class ChatView {
  readonly element: HTMLElement;
  private scroller: HTMLElement;
  private inner: HTMLElement;
  private manualThinkOpen = new Map<string, boolean>();
  private prevStreamingThinking = new Map<string, boolean>();
  private renderedMsgIds: string[] = [];
  private renderedChatId: string | null = null;
  private renderedSnapshotKey = '';
  private renderedAllowPreview = true;
  private allowDesktopPreview = true;
  private userImgUrls = new Map<string, string>();

  constructor(private readonly cb: ChatViewCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'chat-view';
    this.element.innerHTML = `<div class="chat-scroller"><div class="chat-inner"></div></div>`;
    this.scroller = this.element.querySelector('.chat-scroller') as HTMLElement;
    this.inner = this.element.querySelector('.chat-inner') as HTMLElement;

    this.inner.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;

      const quickBtn = target.closest<HTMLButtonElement>('[data-quick-prompt]');
      if (quickBtn) {
        this.cb.onQuickPrompt(quickBtn.dataset.quickPrompt!);
        return;
      }

      const thinkToggle = target.closest<HTMLButtonElement>('[data-think-toggle]');
      if (thinkToggle) {
        const msgId = thinkToggle.dataset.thinkToggle!;
        const card = thinkToggle.closest('.think-card') as HTMLElement;
        const willOpen = !card.classList.contains('is-open');
        card.classList.toggle('is-open', willOpen);
        this.manualThinkOpen.set(msgId, willOpen);
        return;
      }

      const codeBtn = target.closest<HTMLButtonElement>('[data-code-action]');
      if (codeBtn) {
        const action = codeBtn.dataset.codeAction;
        const code = decodeURIComponent(codeBtn.dataset.code ?? '');
        if (action === 'copy') {
          navigator.clipboard
            .writeText(code)
            .then(() => {
              const span = codeBtn.querySelector('span');
              if (span) {
                const orig = span.textContent;
                span.textContent = 'Скопировано';
                codeBtn.classList.add('is-done');
                setTimeout(() => {
                  span.textContent = orig;
                  codeBtn.classList.remove('is-done');
                }, 1400);
              }
            })
            .catch(() => showToast('Не удалось скопировать код.', 'warning'));
        } else if (action === 'download') {
          const filename = codeBtn.dataset.filename || 'ougpt-code.txt';
          downloadTextFile(code, filename);
          showToast(`Файл ${filename} скачан.`, 'success', 2200);
        } else if (action === 'preview') {
          const lang = codeBtn.dataset.lang || 'html';
          openCodePreviewModal(code, lang);
        }
        return;
      }

      const continueBtn = target.closest<HTMLButtonElement>('[data-continue-msg]');
      if (continueBtn) {
        this.cb.onContinueMessage?.(continueBtn.dataset.continueMsg!);
        return;
      }

      const retryBtn = target.closest<HTMLButtonElement>('[data-retry-msg]');
      if (retryBtn) {
        this.cb.onRetryMessage?.(retryBtn.dataset.retryMsg!);
        return;
      }

      const imgExpand = target.closest<HTMLElement>('[data-img-lightbox]');
      if (imgExpand) {
        openImageLightbox(
          imgExpand.dataset.url!,
          imgExpand.dataset.prompt || 'Изображение ouGPT Image 1',
          imgExpand.dataset.filename || 'ougpt-image.png',
        );
      }
    });
  }

  private renderEmptyState(state: AppState): void {
    const nick = state.profile?.nickname;
    const greeting = nick ? `Чем помочь, ${escapeHtml(nick)}?` : 'Чем помочь?';

    const suggestions = [
      { label: 'Написать код', prompt: 'Напиши красивую интерактивную страницу с анимированным фиолетовым градиентом на HTML/CSS/JS.' },
      { label: 'Разобрать тему', prompt: 'Объясни простыми словами, как работает WebGPU в браузере и зачем он нужен для локального ИИ.' },
      { label: 'Создать мелодию', prompt: 'Придумай спокойную космическую инструментальную мелодию для ночной работы.' },
    ];

    this.inner.innerHTML = `
      <div class="welcome-hero">
        <div class="welcome-orb">
          <div class="welcome-orb-ring"></div>
          ${icons.logo(46)}
        </div>
        <h1 class="welcome-title">${greeting}</h1>
        <p class="welcome-sub">Локальный AI-комбайн <strong>ouGPT</strong> от студии <strong>ouForge</strong></p>
        ${
          !state.hardware.hasWebGPU
            ? `<div class="hero-warning-banner">${icons.alert(16)}<span>WebGPU не обнаружен в этом браузере. Локальные текстовые и нейромодули требуют Chrome / Edge / Safari с поддержкой WebGPU.</span></div>`
            : ''
        }
        <div class="quick-prompts">
          ${suggestions
            .map(
              (s) =>
                `<button type="button" class="quick-prompt-chip" data-quick-prompt="${escapeHtml(s.prompt)}">${icons.sparkle(14)}<span>${escapeHtml(s.label)}</span></button>`,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  private buildThinkCardHtml(
    msgId: string,
    thinkingText: string,
    isThinkingActive: boolean,
    reasoningLevel: ChatMessage['reasoningLevel'],
    thinkingMs?: number,
    isMaxMode = false,
  ): string {
    const isInfinity = reasoningLevel === 'infinity' || isMaxMode;
    const userChoice = this.manualThinkOpen.get(msgId);
    // Keep collapsed by default; auto-expand only if generation finished with thinking text and no final answer.
    const isOpen = userChoice !== undefined ? userChoice : false;
    const label = isThinkingActive
      ? isMaxMode
        ? 'Думает (ouGPT Max)…'
        : isInfinity
          ? 'Думает (Infinity)…'
          : 'Думает…'
      : thinkingMs
        ? `${isMaxMode ? 'ouGPT Max · ход мыслей' : 'Ход мыслей'} · ${(thinkingMs / 1000).toFixed(1)} с`
        : isMaxMode
          ? 'ouGPT Max · ход мыслей'
          : 'Ход мыслей';

    return `
      <div class="think-card ${isThinkingActive ? 'is-thinking' : ''} ${isInfinity ? 'is-infinity' : ''} ${isMaxMode ? 'is-max' : ''} ${isOpen ? 'is-open' : ''}">
        <button type="button" class="think-toggle" data-think-toggle="${escapeHtml(msgId)}">
          <span class="think-icon">${isMaxMode ? icons.fusionBolt(15) : isInfinity ? icons.infinity(15) : icons.brain(15)}</span>
          <span class="think-label">${escapeHtml(label)}</span>
          ${isThinkingActive ? '<span class="think-pulse-dots"><i></i><i></i><i></i></span>' : ''}
          <span class="think-chevron">${icons.chevronRight(14)}</span>
        </button>
        <div class="think-content-wrap">
          <div class="think-content">${escapeHtml(thinkingText)}</div>
        </div>
      </div>
    `;
  }

  private createMessageNode(msg: ChatMessage, state: AppState): HTMLElement {
    const article = document.createElement('article');
    article.className = `msg-row msg-row--${msg.role}`;
    article.dataset.msgId = msg.id;

    if (msg.role === 'user') {
      let attsHtml = '';
      if (msg.attachments && msg.attachments.length > 0) {
        const items = msg.attachments
          .map((att) => {
            if (att.kind === 'image' && att.imageBlob) {
              let url = this.userImgUrls.get(att.id);
              if (!url) {
                url = URL.createObjectURL(att.imageBlob);
                this.userImgUrls.set(att.id, url);
              }
              return `<div class="msg-att-img"><img src="${escapeHtml(url)}" alt="${escapeHtml(att.name)}" /></div>`;
            }
            return `<div class="msg-att-file">${icons.file(14)}<span>${escapeHtml(att.name)}</span><small>${formatBytes(att.size)}</small></div>`;
          })
          .join('');
        attsHtml = `<div class="msg-attachments">${items}</div>`;
      }

      article.innerHTML = `
        <div class="msg-bubble msg-bubble--user">
          ${attsHtml}
          <div class="msg-user-text">${escapeHtml(msg.content).replace(/\n/g, '<br />')}</div>
        </div>
      `;
      return article;
    }

    // Assistant message
    const avatarHtml = `<div class="assistant-avatar">${icons.logo(20)}</div>`;
    const body = document.createElement('div');
    body.className = 'msg-assistant-body';

    const thinkHost = document.createElement('div');
    thinkHost.className = 'msg-think-host';
    if (msg.thinking) {
      if (!msg.content && !msg.error && !state.isGenerating && !this.manualThinkOpen.has(msg.id)) {
        this.manualThinkOpen.set(msg.id, true);
      }
      thinkHost.innerHTML = this.buildThinkCardHtml(
        msg.id,
        msg.thinking,
        false,
        msg.reasoningLevel,
        msg.thinkingMs,
        Boolean(msg.isMaxMode),
      );
    }
    body.appendChild(thinkHost);

    if (msg.visionNotes && msg.visionNotes.length > 0) {
      const details = document.createElement('details');
      details.className = 'vision-notes-card';
      details.innerHTML = `
        <summary>${icons.eye(13)}<span>Описание изображения (${msg.visionNotes.length})</span></summary>
        <div class="vision-notes-list">
          ${msg.visionNotes
            .map(
              (vn) =>
                `<div class="vision-note-item"><strong>${escapeHtml(vn.name)}</strong><p>${escapeHtml(vn.text)}</p></div>`,
            )
            .join('')}
        </div>
      `;
      body.appendChild(details);
    }

    const contentHost = document.createElement('div');
    contentHost.className = 'msg-markdown markdown-body';
    if (msg.content) {
      contentHost.innerHTML = renderMarkdownSafe(msg.content, {
        allowDesktopPreview: this.allowDesktopPreview,
      });
    }
    body.appendChild(contentHost);

    if (msg.media) {
      const mediaHost = document.createElement('div');
      mediaHost.className = 'msg-media-host';
      if (msg.media.kind === 'image') {
        const url = msg.media.url ?? URL.createObjectURL(msg.media.blob);
        msg.media.url = url;
        mediaHost.innerHTML = `
          <div class="gen-image-card">
            <img src="${escapeHtml(url)}" alt="${escapeHtml(msg.media.prompt)}" class="gen-image" data-img-lightbox="1" data-url="${escapeHtml(url)}" data-prompt="${escapeHtml(msg.media.prompt)}" data-filename="${escapeHtml(msg.media.filename)}" />
            <div class="gen-image-footer">
              <span class="gen-image-badge">${icons.image(13)}<span>ouGPT Image 1 · 512×512</span></span>
              <div class="gen-image-actions">
                <button type="button" class="icon-btn icon-btn--sm" data-img-lightbox="1" data-url="${escapeHtml(url)}" data-prompt="${escapeHtml(msg.media.prompt)}" data-filename="${escapeHtml(msg.media.filename)}" title="Открыть крупно">${icons.expand(15)}</button>
                <a class="icon-btn icon-btn--sm" href="${escapeHtml(url)}" download="${escapeHtml(msg.media.filename)}" title="Скачать PNG">${icons.download(15)}</a>
              </div>
            </div>
          </div>
        `;
      } else if (msg.media.kind === 'audio') {
        mediaHost.appendChild(createAudioPlayerElement(msg.media));
      }
      body.appendChild(mediaHost);
    }

    if (msg.sources && msg.sources.length > 0) {
      const details = document.createElement('details');
      details.className = 'sources-card';
      details.innerHTML = `
        <summary>${icons.globe(13)}<span>Источники (${msg.sources.length})</span></summary>
        <div class="sources-list">
          ${msg.sources
            .map(
              (s) => `
            <a class="source-chip" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">
              <span class="source-chip-title">${escapeHtml(s.title)}</span>
              <span class="source-chip-host">${escapeHtml(s.source)} ${icons.external(11)}</span>
            </a>`,
            )
            .join('')}
        </div>
      `;
      body.appendChild(details);
    }

    if (msg.error) {
      const errEl = document.createElement('div');
      errEl.className = 'msg-error-banner';
      errEl.innerHTML = `${icons.alert(15)}<span>${escapeHtml(msg.error)}</span>`;
      body.appendChild(errEl);
    } else if (msg.stopReason === 'length') {
      const truncEl = document.createElement('div');
      truncEl.className = 'msg-notice-banner is-warn';
      truncEl.innerHTML = `
        <span class="msg-notice-text">${icons.alert(14)}<span>Ответ обрезан по лимиту токенов.</span></span>
        <button type="button" class="msg-inline-action" data-continue-msg="${escapeHtml(msg.id)}">Продолжить</button>
      `;
      body.appendChild(truncEl);
    } else if (msg.stopReason === 'repetition') {
      const repEl = document.createElement('div');
      repEl.className = 'msg-notice-banner is-warn';
      repEl.innerHTML = `
        <span class="msg-notice-text">${icons.alert(14)}<span>Остановлено из-за зацикливания модели. Попробуйте повторить или выбрать модель сильнее.</span></span>
        <button type="button" class="msg-inline-action" data-retry-msg="${escapeHtml(msg.id)}">Повторить</button>
      `;
      body.appendChild(repEl);
    } else if (msg.aborted) {
      const abEl = document.createElement('div');
      abEl.className = 'msg-aborted-tag';
      abEl.textContent = 'Генерация остановлена';
      body.appendChild(abEl);
    }

    if (msg.modelName && !state.isGenerating) {
      const meta = document.createElement('div');
      meta.className = `msg-meta-row ${msg.isMaxMode ? 'is-max' : ''}`;
      meta.textContent = msg.modelName;
      body.appendChild(meta);
    }

    article.innerHTML = avatarHtml;
    article.appendChild(body);
    return article;
  }

  render(state: AppState): void {
    this.allowDesktopPreview = state.hardware.deviceKind === 'desktop';

    if (state.activeChatId !== this.renderedChatId) {
      this.renderedChatId = state.activeChatId;
      this.renderedMsgIds = [];
      this.renderedSnapshotKey = '';
      this.prevStreamingThinking.clear();
      for (const u of this.userImgUrls.values()) URL.revokeObjectURL(u);
      this.userImgUrls.clear();
    }

    if (state.messages.length === 0) {
      const emptyKey = `empty|${state.profile?.nickname ?? ''}|${state.hardware.hasWebGPU ? 1 : 0}`;
      if (emptyKey === this.renderedSnapshotKey) return;
      this.renderedSnapshotKey = emptyKey;
      this.renderedMsgIds = [];
      this.renderEmptyState(state);
      return;
    }

    const nextIds = state.messages.map((m) => m.id);
    const sameShape =
      nextIds.length === this.renderedMsgIds.length &&
      nextIds.every((id, idx) => id === this.renderedMsgIds[idx]);

    const snapshotKey = [
      state.activeChatId ?? '',
      state.isGenerating ? 1 : 0,
      this.allowDesktopPreview ? 1 : 0,
      ...state.messages.map(
        (m) =>
          `${m.id}:${m.content.length}:${m.thinking?.length ?? 0}:${m.error ?? ''}:${m.aborted ? 1 : 0}:${m.stopReason ?? ''}:${m.isMaxMode ? 1 : 0}:${m.visionNotes?.length ?? 0}:${m.media ? m.media.filename : ''}:${m.sources?.length ?? 0}:${m.modelName ?? ''}`,
      ),
    ].join('|');

    if (snapshotKey === this.renderedSnapshotKey && this.allowDesktopPreview === this.renderedAllowPreview) {
      return;
    }

    // Full rebuild only when message list actually changes (not on sidebar toggle, search, offline toggle, or downloads).
    if (!sameShape || !state.isGenerating) {
      this.inner.innerHTML = '';
      for (const msg of state.messages) {
        this.inner.appendChild(this.createMessageNode(msg, state));
      }
      this.renderedMsgIds = nextIds;
      this.renderedSnapshotKey = snapshotKey;
      this.renderedAllowPreview = this.allowDesktopPreview;
      this.scrollToBottom();
    } else {
      this.renderedSnapshotKey = snapshotKey;
    }
  }

  updateStreamingMessage(params: {
    msgId: string;
    thinking: string;
    content: string;
    isThinking: boolean;
    hasThinkBlock: boolean;
    reasoningLevel: ChatMessage['reasoningLevel'];
    isMaxMode?: boolean;
    thinkingMs?: number;
    statusText?: string;
  }): void {
    const article = this.inner.querySelector<HTMLElement>(`[data-msg-id="${CSS.escape(params.msgId)}"]`);
    if (!article) return;

    const wasThinking = this.prevStreamingThinking.get(params.msgId) ?? false;
    this.prevStreamingThinking.set(params.msgId, params.isThinking);
    // Auto-collapse smoothly right when </think> closes (user can still manually re-open it afterwards).
    if (wasThinking && !params.isThinking) {
      this.manualThinkOpen.set(params.msgId, false);
    }

    const thinkHost = article.querySelector('.msg-think-host') as HTMLElement | null;
    if (thinkHost) {
      if (params.hasThinkBlock || params.thinking) {
        const isMaxMode = Boolean(params.isMaxMode);
        const isInfinity = params.reasoningLevel === 'infinity' || isMaxMode;
        const isOpen = this.manualThinkOpen.get(params.msgId) ?? false;
        const label = params.isThinking
          ? isMaxMode
            ? 'Думает (ouGPT Max)…'
            : isInfinity
              ? 'Думает (Infinity)…'
              : 'Думает…'
          : params.thinkingMs
            ? `${isMaxMode ? 'ouGPT Max · ход мыслей' : 'Ход мыслей'} · ${(params.thinkingMs / 1000).toFixed(1)} с`
            : isMaxMode
              ? 'ouGPT Max · ход мыслей'
              : 'Ход мыслей';

        const existingCard = thinkHost.querySelector<HTMLElement>('.think-card');
        if (existingCard) {
          existingCard.classList.toggle('is-thinking', params.isThinking);
          existingCard.classList.toggle('is-infinity', isInfinity);
          existingCard.classList.toggle('is-max', isMaxMode);
          existingCard.classList.toggle('is-open', isOpen);
          const labelEl = existingCard.querySelector<HTMLElement>('.think-label');
          if (labelEl) labelEl.textContent = label;
          const contentEl = existingCard.querySelector<HTMLElement>('.think-content');
          if (contentEl && contentEl.textContent !== params.thinking) {
            const nearBottom =
              contentEl.scrollHeight - contentEl.scrollTop - contentEl.clientHeight < 48;
            contentEl.textContent = params.thinking;
            if (nearBottom) contentEl.scrollTop = contentEl.scrollHeight;
          }
          const pulse = existingCard.querySelector('.think-pulse-dots');
          if (params.isThinking && !pulse) {
            const chev = existingCard.querySelector('.think-chevron');
            chev?.insertAdjacentHTML('beforebegin', '<span class="think-pulse-dots"><i></i><i></i><i></i></span>');
          } else if (!params.isThinking && pulse) {
            pulse.remove();
          }
        } else {
          thinkHost.innerHTML = this.buildThinkCardHtml(
            params.msgId,
            params.thinking,
            params.isThinking,
            params.reasoningLevel,
            params.thinkingMs,
            isMaxMode,
          );
        }
      } else {
        thinkHost.innerHTML = '';
      }
    }

    const mdHost = article.querySelector('.msg-markdown') as HTMLElement | null;
    if (mdHost) {
      if (params.content) {
        mdHost.innerHTML = renderMarkdownSafe(params.content, {
          allowDesktopPreview: this.allowDesktopPreview,
        });
      } else if (params.statusText && !params.hasThinkBlock) {
        mdHost.innerHTML = `<div class="streaming-status-pill"><span class="think-pulse-dots"><i></i><i></i><i></i></span><span>${escapeHtml(params.statusText)}</span></div>`;
      } else {
        mdHost.innerHTML = '';
      }
    }

    this.scrollToBottomIfNear();
  }

  scrollToBottom(): void {
    this.scroller.scrollTop = this.scroller.scrollHeight;
  }

  private scrollToBottomIfNear(): void {
    const dist = this.scroller.scrollHeight - this.scroller.scrollTop - this.scroller.clientHeight;
    if (dist < 180) {
      this.scroller.scrollTop = this.scroller.scrollHeight;
    }
  }
}
