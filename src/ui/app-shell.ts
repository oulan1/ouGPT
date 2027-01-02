import {
  getEffectiveContextWindow,
  getImageSpec,
  getMusicApproxBytes,
  getMusicSpec,
  getPreferredVariantIdForProfile,
  getVisionSpec,
  IMAGE_MODELS,
  MUSIC_MODELS,
  REASONING_META,
  resolveVariantForProfile,
  TEXT_VARIANTS,
} from '../config/models';
import { isTextVariantCached } from '../core/cache-manager';
import { buildSlidingContext, estimateTokens, fitExtraContextToBudget, truncateToTokenBudget } from '../core/context';
import { formatAttachmentsForPrompt, processUploadedFile } from '../core/files';
import { createId, escapeHtml, formatBytes } from '../core/format';
import { isOuMaxCombo } from '../core/fusion-state';
import { generateImageWithOuImage } from '../core/image-client';
import { LocalLLMEngine } from '../core/llm-engine';
import { generateMusicWithNeural, generateMusicWithSynth } from '../core/music-client';
import { buildSystemPrompt, buildTitlePrompt } from '../core/prompts';
import type { Store } from '../core/state';
import {
  deleteChat,
  getChatMessages,
  saveChat,
  saveMessage,
  saveSettings,
} from '../core/storage';
import { cleanModelPlainText, parseThinkStream } from '../core/thinking';
import { describeImagesWithVision } from '../core/vision-client';
import { VramSwapManager } from '../core/vram-manager';
import { formatSearchContextForPrompt, performWebSearch } from '../core/web-search';
import type {
  Attachment,
  ChatMessage,
  ChatThread,
  ModelProfileId,
  MusicEngineMode,
  ReasoningLevel,
} from '../types';
import { openAdminEasterEgg } from './admin-modal';
import { ChatView } from './chat-view';
import { ComposerView } from './composer';
import { icons } from './icons';
import { confirmDialog, openModal, promptDialog } from './modal';
import { openSettingsModal, type SettingsTabId } from './settings-modal';
import { SidebarView } from './sidebar';
import { showToast } from './toast';

export class AppShell {
  readonly element: HTMLElement;
  private readonly llm = new LocalLLMEngine();
  private readonly vram = new VramSwapManager(this.llm);
  private readonly sidebar: SidebarView;
  private readonly chatView: ChatView;
  private readonly composer: ComposerView;
  private abortController: AbortController | null = null;
  private activeInstallIds = new Set<string>();
  private backdropEl: HTMLElement;
  private topbarTitleEl: HTMLElement;
  private topbarNetBadge: HTMLElement;

  constructor(private readonly store: Store) {
    this.element = document.createElement('div');
    this.element.className = 'app-shell';

    this.sidebar = new SidebarView({
      onNewChat: () => this.startNewChat(),
      onSelectChat: (id) => this.selectChat(id),
      onTogglePin: (id) => this.togglePinChat(id),
      onRenameChat: (id) => this.renameChat(id),
      onDeleteChat: (id) => this.removeChat(id),
      onSearchChange: (q) => this.store.update({ searchQuery: q }),
      onToggleCollapse: () => this.toggleSidebar(),
      onOpenSettings: () => this.openSettings(),
      onAdminTrigger: () => openAdminEasterEgg(this.store.get().subscription.deviceId),
    });

    this.chatView = new ChatView({
      onQuickPrompt: (text) => this.composer.setDraftText(text),
      onContinueMessage: (msgId) => void this.continueFromMessage(msgId),
      onRetryMessage: (msgId) => void this.retryFromMessage(msgId),
    });

    this.composer = new ComposerView({
      onSend: (text, atts) => void this.handleSend(text, atts),
      onStop: () => this.stopGeneration(),
      onSelectProfile: (pid) => void this.selectProfile(pid),
      onInstallProfile: (pid) => void this.installProfile(pid),
      onSelectReasoning: (lvl) => void this.selectReasoning(lvl),
      onResetFusion: () => void this.resetFusionDefaults(),
      onLockedInfinityClick: () => {
        showToast('Уровень Infinity требует активации ключа по Device ID.', 'info');
        this.openSettings('subscription');
      },
      onToggleWebSearch: () => void this.toggleWebSearch(),
      onFilesSelected: (files) => this.handleFilesSelected(files),
      onOpenImageTool: () => this.openImageModal(),
      onOpenMusicTool: () => this.openMusicModal(),
    });

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'sidebar-backdrop';
    this.backdropEl.addEventListener('click', () => {
      if (!this.store.get().settings.sidebarCollapsed) {
        void this.toggleSidebar();
      }
    });

    const mainCol = document.createElement('main');
    mainCol.className = 'main-column';

    const topbar = document.createElement('header');
    topbar.className = 'main-topbar';
    topbar.innerHTML = `
      <div class="topbar-left">
        <button type="button" class="icon-btn topbar-expand-btn" title="Открыть меню" aria-label="Открыть меню">${icons.menu(20)}</button>
        <span class="topbar-title">ouGPT</span>
      </div>
      <div class="topbar-right">
        <span class="net-badge" hidden>${icons.wifiOff(13)}<span>Офлайн</span></span>
      </div>
    `;
    this.topbarTitleEl = topbar.querySelector('.topbar-title') as HTMLElement;
    this.topbarNetBadge = topbar.querySelector('.net-badge') as HTMLElement;
    topbar.querySelector('.topbar-expand-btn')?.addEventListener('click', () => void this.toggleSidebar());

    mainCol.appendChild(topbar);
    mainCol.appendChild(this.chatView.element);
    mainCol.appendChild(this.composer.element);

    this.element.appendChild(this.sidebar.element);
    this.element.appendChild(this.backdropEl);
    this.element.appendChild(mainCol);

    this.store.subscribe((state) => this.render(state));
    this.render(this.store.get());
  }

  async refreshCachedVariants(): Promise<void> {
    const cached = new Set<string>();
    for (const v of Object.values(TEXT_VARIANTS)) {
      if (await isTextVariantCached(v.id)) {
        cached.add(v.id);
      }
    }
    this.store.update({ cachedVariantIds: cached });
  }

  private render(state = this.store.get()): void {
    this.element.classList.toggle('sidebar-is-collapsed', state.settings.sidebarCollapsed);
    this.sidebar.render(state);
    this.chatView.render(state);
    this.composer.render(state);

    const activeChat = state.chats.find((c) => c.id === state.activeChatId);
    const activeTitle = activeChat?.title?.trim() ?? '';
    this.topbarTitleEl.textContent = activeTitle || 'ouGPT';
    this.topbarTitleEl.classList.toggle('is-brand-fallback', !activeTitle);
    this.topbarNetBadge.hidden = state.online;
  }

  private async toggleSidebar(): Promise<void> {
    const st = this.store.get();
    const next = { ...st.settings, sidebarCollapsed: !st.settings.sidebarCollapsed };
    await saveSettings(next);
    this.store.update({ settings: next });
  }

  private openSettings(initialTab: SettingsTabId = 'profile'): void {
    openSettingsModal({
      store: this.store,
      initialTab,
      onUnloadLlm: async () => {
        await this.llm.unload();
        this.store.update({ loadedVariantId: null });
      },
      onCacheCleared: async () => {
        await this.refreshCachedVariants();
      },
    });
  }

  private async startNewChat(): Promise<void> {
    this.store.update({ activeChatId: null, messages: [] });
    if (this.store.get().hardware.deviceKind === 'mobile' && !this.store.get().settings.sidebarCollapsed) {
      await this.toggleSidebar();
    }
  }

  private async selectChat(chatId: string): Promise<void> {
    const msgs = await getChatMessages(chatId);
    this.store.update({ activeChatId: chatId, messages: msgs });
    if (this.store.get().hardware.deviceKind === 'mobile' && !this.store.get().settings.sidebarCollapsed) {
      await this.toggleSidebar();
    }
  }

  private async ensureActiveChat(firstMessageText: string): Promise<ChatThread> {
    const st = this.store.get();
    const existing = st.chats.find((c) => c.id === st.activeChatId);
    if (existing) return existing;

    const now = Date.now();
    const initialTitle = firstMessageText.trim().slice(0, 38) || 'Новый диалог';
    const chat: ChatThread = {
      id: createId('chat'),
      title: initialTitle,
      pinned: false,
      customTitled: false,
      createdAt: now,
      updatedAt: now,
    };
    await saveChat(chat);
    const nextChats = this.sortChats([chat, ...st.chats]);
    this.store.update({ chats: nextChats, activeChatId: chat.id });
    return chat;
  }

  private sortChats(chats: ChatThread[]): ChatThread[] {
    return [...chats].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }

  private async togglePinChat(chatId: string): Promise<void> {
    const st = this.store.get();
    const target = st.chats.find((c) => c.id === chatId);
    if (!target) return;
    const updated: ChatThread = { ...target, pinned: !target.pinned };
    await saveChat(updated);
    this.store.update({
      chats: this.sortChats(st.chats.map((c) => (c.id === chatId ? updated : c))),
    });
  }

  private async renameChat(chatId: string): Promise<void> {
    const st = this.store.get();
    const target = st.chats.find((c) => c.id === chatId);
    if (!target) return;
    const nextTitle = await promptDialog({
      title: 'Переименовать чат',
      label: 'Новое название',
      initialValue: target.title,
      confirmLabel: 'Сохранить',
    });
    if (!nextTitle || !nextTitle.trim()) return;
    const updated: ChatThread = {
      ...target,
      title: nextTitle.trim().slice(0, 64),
      customTitled: true,
    };
    await saveChat(updated);
    this.store.update({
      chats: st.chats.map((c) => (c.id === chatId ? updated : c)),
    });
  }

  private async removeChat(chatId: string): Promise<void> {
    const ok = await confirmDialog({
      title: 'Удалить диалог?',
      message: 'История этого чата будет удалена без возможности восстановления.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    await deleteChat(chatId);
    const st = this.store.get();
    const remaining = st.chats.filter((c) => c.id !== chatId);
    if (st.activeChatId === chatId) {
      this.store.update({ chats: remaining, activeChatId: null, messages: [] });
    } else {
      this.store.update({ chats: remaining });
    }
  }

  private async selectProfile(profileId: ModelProfileId): Promise<void> {
    const st = this.store.get();
    const pref = getPreferredVariantIdForProfile(profileId, st.settings);
    const resolved = resolveVariantForProfile(
      profileId,
      st.hardware.hasShaderF16,
      pref,
      st.hardware.deviceKind,
    );
    if (!resolved.enabled) {
      showToast(resolved.disabledReason ?? 'Профиль недоступен на этом устройстве.', 'warning');
      return;
    }
    const nextSettings = { ...st.settings, selectedProfile: profileId };
    await saveSettings(nextSettings);
    this.store.update({ settings: nextSettings });
  }

  private async selectReasoning(level: ReasoningLevel): Promise<void> {
    const st = this.store.get();
    if (level === 'infinity' && st.subscription.plan !== 'infinity') {
      showToast('Активируйте подписку Infinity в настройках.', 'info');
      return;
    }
    const nextSettings = { ...st.settings, reasoningLevel: level };
    await saveSettings(nextSettings);
    this.store.update({ settings: nextSettings });
  }

  private async resetFusionDefaults(): Promise<void> {
    const st = this.store.get();
    const targetProfile: ModelProfileId = resolveVariantForProfile(
      'standard',
      st.hardware.hasShaderF16,
      getPreferredVariantIdForProfile('standard', st.settings),
      st.hardware.deviceKind,
    ).enabled
      ? 'standard'
      : (st.hardware.recommendedProfile ?? 'mini');
    const nextSettings = {
      ...st.settings,
      selectedProfile: targetProfile,
      reasoningLevel: 'off' as ReasoningLevel,
    };
    await saveSettings(nextSettings);
    this.store.update({ settings: nextSettings });
  }

  private async continueFromMessage(msgId: string): Promise<void> {
    const st = this.store.get();
    if (st.isGenerating) return;
    const msg = st.messages.find((m) => m.id === msgId && m.role === 'assistant');
    if (!msg) return;
    const tail = msg.content.slice(-140).trim();
    const prompt = tail
      ? `Продолжи предыдущий ответ ровно с места обрыва, без повторения уже написанного. Последний фрагмент:\n${tail}`
      : 'Продолжи предыдущий ответ и доведи его до конца без повторов.';
    await this.handleSend(prompt, []);
  }

  private async retryFromMessage(msgId: string): Promise<void> {
    const st = this.store.get();
    if (st.isGenerating) return;
    const idx = st.messages.findIndex((m) => m.id === msgId);
    if (idx <= 0) return;
    for (let i = idx - 1; i >= 0; i--) {
      if (st.messages[i].role === 'user') {
        await this.handleSend(st.messages[i].content, []);
        return;
      }
    }
  }

  private async toggleWebSearch(): Promise<void> {
    const st = this.store.get();
    if (!st.online) {
      showToast('Поиск в сети недоступен в офлайн-режиме.', 'warning');
      return;
    }
    const nextSettings = { ...st.settings, webSearchEnabled: !st.settings.webSearchEnabled };
    await saveSettings(nextSettings);
    this.store.update({ settings: nextSettings });
  }

  private async handleFilesSelected(files: FileList): Promise<void> {
    for (const file of Array.from(files)) {
      try {
        const att = await processUploadedFile(file);
        this.composer.addAttachment(att);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Ошибка чтения файла.', 'error');
      }
    }
  }

  private async installProfile(profileId: ModelProfileId): Promise<boolean> {
    const st = this.store.get();
    if (!st.hardware.hasWebGPU) {
      showToast('WebGPU не найден в этом браузере.', 'error');
      return false;
    }
    const pref = getPreferredVariantIdForProfile(profileId, st.settings);
    const { variant, enabled, disabledReason } = resolveVariantForProfile(
      profileId,
      st.hardware.hasShaderF16,
      pref,
      st.hardware.deviceKind,
    );
    if (!enabled) {
      showToast(disabledReason ?? 'Модель недоступна.', 'warning');
      return false;
    }
    if (st.hardware.webgpuUnsupportedReason) {
      this.showMobileLaunchError(variant.optionLabel, st.hardware.webgpuUnsupportedReason, null);
      return false;
    }
    if (this.activeInstallIds.has(variant.id)) return false;

    const alreadyCached = await isTextVariantCached(variant.id);
    if (!alreadyCached && !st.online) {
      showToast('Для установки модели требуется подключение к интернету.', 'warning');
      return false;
    }

    this.activeInstallIds.add(variant.id);
    this.store.setModelDownload(variant.id, {
      status: 'downloading',
      progress: 0,
      text: 'Инициализация…',
    });

    try {
      await this.llm.load(
        variant,
        (report) => {
          const pct = Math.max(0, Math.min(100, Math.round(report.progress * 100)));
          const cleanText = report.text
            ? report.text.replace(/\bMB\b/g, 'MiB').replace(/\bGB\b/g, 'GiB').slice(0, 62)
            : `Загрузка ${formatBytes(variant.weightsBytes)}…`;
          this.store.setModelDownload(variant.id, {
            status: 'downloading',
            progress: pct,
            text: cleanText,
          });
        },
        { deviceKind: st.hardware.deviceKind },
      );

      this.vram.rememberVariant(variant);
      const nextCached = new Set(this.store.get().cachedVariantIds);
      nextCached.add(variant.id);
      this.store.update({
        cachedVariantIds: nextCached,
        loadedVariantId: variant.id,
      });

      // Purple completion glow animation inside the model row, then remove button cleanly.
      this.store.setModelDownload(variant.id, {
        status: 'completing',
        progress: 100,
        text: 'Установлено',
      });
      setTimeout(() => {
        this.store.setModelDownload(variant.id, {
          status: 'ready',
          progress: 100,
          text: '',
        });
      }, 1500);

      showToast(`${variant.displayName} готов к работе.`, 'success');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.store.setModelDownload(variant.id, {
        status: 'error',
        progress: 0,
        text: '',
        error: msg,
      });
      const fallbackVariant = this.pickLighterFallbackVariant(variant.id);
      if (st.hardware.deviceKind === 'mobile' || fallbackVariant) {
        this.showMobileLaunchError(variant.optionLabel, msg, fallbackVariant);
      } else {
        showToast(`Ошибка загрузки ${variant.displayName}: ${msg}`, 'error', 6200);
      }
      return false;
    } finally {
      this.activeInstallIds.delete(variant.id);
    }
  }

  private pickLighterFallbackVariant(failedVariantId: string) {
    const st = this.store.get();
    const target = st.hardware.hasShaderF16
      ? TEXT_VARIANTS.mini_dolphin_05b_f16
      : TEXT_VARIANTS.mini_05b_f32;
    if (failedVariantId === target.id) return null;
    if (st.hardware.deviceKind === 'mobile' || failedVariantId === TEXT_VARIANTS.mini_f16.id) {
      return target;
    }
    return null;
  }

  private showMobileLaunchError(
    failedLabel: string,
    errorMessage: string,
    fallbackVariant: typeof TEXT_VARIANTS.mini_dolphin_05b_f16 | null,
  ): void {
    const handle = openModal({
      title: `Не удалось запустить ${failedLabel}`,
      subtitle: 'Браузер сообщил об ошибке WebGPU или нехватке памяти',
      size: 'sm',
    });
    const fallbackBtn = fallbackVariant
      ? `<button type="button" class="btn btn--primary" id="err-try-lite">Переключиться на ${escapeHtml(fallbackVariant.optionLabel)} (${formatBytes(fallbackVariant.weightsBytes)})</button>`
      : '';
    handle.body.innerHTML = `
      <div class="modal-form">
        <p class="field-hint" style="color:#fca5a5;word-break:break-word;">${escapeHtml(errorMessage)}</p>
        <p class="field-hint">
          На смартфонах вкладка браузера обычно ограничена ~1–1.5 GiB памяти WebGPU.
          Закройте лишние вкладки или выберите сверхлёгкую модель (~265 MiB) в разделе «Настройки → Модели».
        </p>
        <div class="modal-actions modal-actions--end">
          <button type="button" class="btn btn--ghost" data-act="close">Закрыть</button>
          ${fallbackBtn}
        </div>
      </div>
    `;
    handle.body.querySelector('[data-act="close"]')?.addEventListener('click', () => handle.close());
    if (fallbackVariant) {
      handle.body.querySelector('#err-try-lite')?.addEventListener('click', async () => {
        handle.close();
        const cur = this.store.get();
        const nextSettings = {
          ...cur.settings,
          selectedProfile: 'mini' as ModelProfileId,
          modelDefaults: {
            ...cur.settings.modelDefaults,
            miniVariantId: fallbackVariant.id,
          },
        };
        await saveSettings(nextSettings);
        this.store.update({ settings: nextSettings });
        await this.installProfile('mini');
      });
    }
  }

  private async ensureModelLoaded(): Promise<ReturnType<typeof resolveVariantForProfile>['variant'] | null> {
    const st = this.store.get();
    if (!st.hardware.hasWebGPU) {
      showToast('WebGPU не поддерживается в этом браузере.', 'error');
      return null;
    }
    const pref = getPreferredVariantIdForProfile(st.settings.selectedProfile, st.settings);
    const { variant, enabled, disabledReason } = resolveVariantForProfile(
      st.settings.selectedProfile,
      st.hardware.hasShaderF16,
      pref,
      st.hardware.deviceKind,
    );
    if (!enabled) {
      showToast(disabledReason ?? 'Выбранный профиль недоступен.', 'warning');
      return null;
    }
    if (st.hardware.webgpuUnsupportedReason) {
      this.showMobileLaunchError(variant.optionLabel, st.hardware.webgpuUnsupportedReason, null);
      return null;
    }

    if (this.llm.getLoadedVariantId() === variant.id && this.llm.isLoaded()) {
      this.vram.rememberVariant(variant);
      return variant;
    }

    const cached = await isTextVariantCached(variant.id);
    if (!cached && !st.online) {
      showToast(`${variant.displayName} не установлен. Подключитесь к интернету для загрузки.`, 'warning');
      return null;
    }

    if (!cached) {
      const ok = await this.installProfile(st.settings.selectedProfile);
      return ok ? variant : null;
    }

    // Fast restore from local cache
    this.store.update({ moduleBusyText: `Запуск ${variant.displayName} из кэша…` });
    try {
      await this.llm.load(
        variant,
        (r) => {
          this.store.update({
            moduleBusyText: `Запуск ${variant.displayName}: ${Math.round(r.progress * 100)}%`,
          });
        },
        { deviceKind: st.hardware.deviceKind },
      );
      this.vram.rememberVariant(variant);
      this.store.update({ loadedVariantId: variant.id });
      return variant;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const fallbackVariant = this.pickLighterFallbackVariant(variant.id);
      if (st.hardware.deviceKind === 'mobile' || fallbackVariant) {
        this.showMobileLaunchError(variant.optionLabel, msg, fallbackVariant);
      } else {
        showToast(`Не удалось запустить ${variant.displayName}: ${msg}`, 'error');
      }
      return null;
    } finally {
      this.store.update({ moduleBusyText: null });
    }
  }

  private async waitForBackgroundIdle(signal: AbortSignal): Promise<void> {
    if (!this.llm.isBusy()) return;
    await this.llm.waitUntilIdle(3500, signal);
    if (signal.aborted) return;
    if (this.llm.isBusy()) {
      // Only background autoTitleChat can run while isGenerating is false.
      this.llm.interrupt();
      await this.llm.waitUntilIdle(1000, signal);
    }
  }

  private stopGeneration(): void {
    this.abortController?.abort();
    this.llm.interrupt();
    this.vram.terminateAllModules();
  }

  private async handleSend(rawText: string, attachments: Attachment[]): Promise<void> {
    const st = this.store.get();
    if (st.isGenerating) return;

    const userText = rawText.trim() || (attachments.length > 0 ? 'Проанализируй прикреплённые файлы.' : '');
    if (!userText) return;

    // Lock UI immediately before async model load / Vision swap / web search to prevent double-sends.
    this.abortController = new AbortController();
    const signal = this.abortController.signal;
    this.store.update({ isGenerating: true, generatingStatus: 'Подготовка…' });

    try {
      const variant = await this.ensureModelLoaded();
      if (!variant || signal.aborted) return;

      const chat = await this.ensureActiveChat(userText);
      const prevMessages = [...this.store.get().messages];
      const isFirstExchange = prevMessages.length === 0;

      // 1. If images are attached, run ouGPT Vision 1 in a single batched VRAM swap.
      // CRITICAL: If Vision fails, DO NOT fall through and ask the text LLM blind!
      const processedAtts = [...attachments];
      const imageAtts = processedAtts.filter((a) => a.kind === 'image' && a.imageBlob);
      const visionSpec = getVisionSpec(st.hardware.deviceKind, st.settings.modelDefaults?.visionModelId);
      const visionNotes: Array<{ name: string; text: string }> = [];
      if (imageAtts.length > 0) {
        if (!st.hardware.hasWebGPU) {
          showToast('Для анализа изображений нужен WebGPU.', 'warning');
          const failMsg: ChatMessage = {
            id: createId('msg'),
            chatId: chat.id,
            role: 'assistant',
            content: '',
            createdAt: Date.now() + 1,
            modelName: visionSpec.displayName,
            error: 'Для распознавания изображений требуется поддержка WebGPU в браузере.',
          };
          const userMsgOnly: ChatMessage = {
            id: createId('msg'),
            chatId: chat.id,
            role: 'user',
            content: userText,
            createdAt: Date.now(),
            attachments: processedAtts.map((a) => ({
              id: a.id, name: a.name, mimeType: a.mimeType, size: a.size, kind: a.kind,
              extractedText: a.extractedText, imageBlob: a.imageBlob,
            })),
          };
          await saveMessage(userMsgOnly);
          await saveMessage(failMsg);
          if (this.store.get().activeChatId === chat.id) {
            this.store.update({ messages: [...prevMessages, userMsgOnly, failMsg] });
          }
          return;
        }
        try {
          await this.waitForBackgroundIdle(signal);
          if (signal.aborted) return;
          this.store.update({
            moduleBusyText:
              imageAtts.length > 1
                ? `${visionSpec.displayName} анализирует ${imageAtts.length} изображений…`
                : `${visionSpec.displayName} анализирует «${imageAtts[0].name}»…`,
          });
          const descriptions = await describeImagesWithVision({
            items: imageAtts.map((img) => ({ id: img.id, blob: img.imageBlob! })),
            question: userText,
            deviceKind: st.hardware.deviceKind,
            visionModelId: visionSpec.id,
            hasShaderF16: st.hardware.hasShaderF16,
            vram: this.vram,
            signal,
            onStatus: (text) => this.store.update({ moduleBusyText: text }),
          });
          for (const img of imageAtts) {
            if (descriptions[img.id]) {
              img.visionDescription = descriptions[img.id];
              visionNotes.push({ name: img.name, text: descriptions[img.id] });
            }
          }
          if (visionNotes.length === 0) {
            throw new Error(`${visionSpec.displayName} не смог сформировать описание изображения.`);
          }
        } catch (err) {
          if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            return;
          }
          const errText = err instanceof Error ? err.message : String(err);
          showToast(`${visionSpec.displayName}: ${errText}`, 'error', 5200);
          const userMsgOnly: ChatMessage = {
            id: createId('msg'),
            chatId: chat.id,
            role: 'user',
            content: userText,
            createdAt: Date.now(),
            attachments: processedAtts.map((a) => ({
              id: a.id, name: a.name, mimeType: a.mimeType, size: a.size, kind: a.kind,
              extractedText: a.extractedText, imageBlob: a.imageBlob,
            })),
          };
          const failMsg: ChatMessage = {
            id: createId('msg'),
            chatId: chat.id,
            role: 'assistant',
            content: '',
            createdAt: Date.now() + 1,
            modelName: visionSpec.displayName,
            error: `Не удалось распознать изображение (${visionSpec.displayName}): ${errText}. Вы можете выбрать другую модель зрения в Настройках → «Модели».`,
          };
          await saveMessage(userMsgOnly);
          await saveMessage(failMsg);
          if (this.store.get().activeChatId === chat.id) {
            this.store.update({ messages: [...prevMessages, userMsgOnly, failMsg] });
          }
          return;
        } finally {
          this.store.update({ moduleBusyText: null });
        }
      }
      if (signal.aborted) return;

      // Re-ensure LLM is loaded after Vision VRAM swap
      if (!this.llm.isLoaded() || this.llm.getLoadedVariantId() !== variant.id) {
        const reloaded = await this.ensureModelLoaded();
        if (!reloaded || signal.aborted) return;
      }

      // 2. Save user message
      const userMsg: ChatMessage = {
        id: createId('msg'),
        chatId: chat.id,
        role: 'user',
        content: userText,
        createdAt: Date.now(),
        attachments: processedAtts.map((a) => ({
          id: a.id,
          name: a.name,
          mimeType: a.mimeType,
          size: a.size,
          kind: a.kind,
          extractedText: a.extractedText,
          visionDescription: a.visionDescription,
          imageBlob: a.imageBlob,
        })),
      };
      await saveMessage(userMsg);

      // 3. Optional Web Search context
      let sources: ChatMessage['sources'] = undefined;
      let extraContext = formatAttachmentsForPrompt(processedAtts);

      const searchActive = this.store.get().settings.webSearchEnabled && this.store.get().online;
      if (searchActive && !signal.aborted) {
        this.store.update({ moduleBusyText: 'Поиск актуальной информации…' });
        try {
          const found = await performWebSearch(userText);
          if (found.length > 0) {
            sources = found;
            const searchBlock = formatSearchContextForPrompt(found);
            extraContext = extraContext ? `${extraContext}\n\n${searchBlock}` : searchBlock;
          }
        } finally {
          this.store.update({ moduleBusyText: null });
        }
      }
      if (signal.aborted) return;

      // 4. Create assistant placeholder message and start streaming
      const curState = this.store.get();
      const reasoningLevel = curState.settings.reasoningLevel;
      const isMaxMode = isOuMaxCombo({
        profile: curState.settings.selectedProfile,
        reasoning: reasoningLevel,
        infinityUnlocked: curState.subscription.plan === 'infinity',
      });
      const baseModelLabel = isMaxMode ? 'ouGPT Max' : variant.displayName;
      const modelBadge =
        visionNotes.length > 0 ? `${visionSpec.displayName} → ${baseModelLabel}` : baseModelLabel;

      const assistantMsg: ChatMessage = {
        id: createId('msg'),
        chatId: chat.id,
        role: 'assistant',
        content: '',
        thinking: '',
        reasoningLevel,
        isMaxMode,
        visionNotes: visionNotes.length > 0 ? visionNotes : undefined,
        createdAt: Date.now() + 1,
        modelName: modelBadge,
        sources,
      };

      const activeList = [...prevMessages, userMsg, assistantMsg];
      if (this.store.get().activeChatId === chat.id) {
        this.store.update({
          messages: activeList,
          generatingStatus: 'Генерация…',
        });
      }

      // Compute prompt budget dynamically from active variant's context window so code gets ample headroom.
      const reasonMeta = REASONING_META[reasoningLevel];
      const isMobile = curState.hardware.deviceKind === 'mobile';
      const desiredMaxTokens = isMobile ? reasonMeta.maxTokensMobile : reasonMeta.maxTokensDesktop;
      const devicePromptCap = getEffectiveContextWindow(
        variant,
        curState.hardware.deviceKind,
        this.llm.isCompactContextActive(),
      );
      const minOutputReserve = Math.min(desiredMaxTokens, Math.max(1024, Math.floor(devicePromptCap * 0.3)));
      const effectivePromptBudget = Math.max(512, devicePromptCap - minOutputReserve);

      const baseSystemPrompt = buildSystemPrompt(
        reasoningLevel,
        curState.settings.customInstructions,
        undefined,
        isMaxMode,
      );
      const fittedExtraContext = fitExtraContextToBudget({
        baseSystemPrompt,
        extraContext,
        latestUserContent: userMsg.content,
        budgetTokens: effectivePromptBudget,
      });
      const systemPrompt = buildSystemPrompt(
        reasoningLevel,
        curState.settings.customInstructions,
        fittedExtraContext || undefined,
        isMaxMode,
      );

      // Carry concise prior-turn attachment context so follow-up questions still know about uploaded files.
      const historyForModel = [...prevMessages, userMsg].map((m, idx, arr) => {
        const isLast = idx === arr.length - 1;
        if (m.role !== 'user' || isLast || !m.attachments?.length) {
          return { role: m.role, content: m.content };
        }
        const attNotes = m.attachments
          .map((att) => {
            if (att.kind === 'text' && att.extractedText) {
              return `[Файл «${att.name}»: ${truncateToTokenBudget(att.extractedText, 480, '…')}]`;
            }
            if (att.kind === 'image' && att.visionDescription) {
              return `[Изображение «${att.name}»: ${truncateToTokenBudget(att.visionDescription, 320, '…')}]`;
            }
            return '';
          })
          .filter(Boolean)
          .join('\n');
        return {
          role: m.role,
          content: attNotes ? `${m.content}\n\n${attNotes}` : m.content,
        };
      });

      const contextMessages = buildSlidingContext(
        systemPrompt,
        historyForModel,
        effectivePromptBudget,
      );
      const estPromptTokens = contextMessages.reduce((acc, m) => acc + estimateTokens(m.content) + 6, 0);
      const safeMaxTokens = Math.min(
        desiredMaxTokens,
        Math.max(256, variant.contextWindowSize - estPromptTokens - 32),
      );

      const enableThinking = reasoningLevel !== 'off';
      const suppressEmptyThink = true;
      const thinkStartAt = Date.now();
      let thinkEndAt: number | null = null;
      let lastAccumulated = '';

      // Avoid collision with a background autoTitleChat completeOnce() call.
      await this.waitForBackgroundIdle(signal);
      if (signal.aborted) return;

      try {
        this.chatView.updateStreamingMessage({
          msgId: assistantMsg.id,
          thinking: '',
          content: '',
          isThinking: false,
          hasThinkBlock: false,
          reasoningLevel,
          isMaxMode,
          statusText: `${baseModelLabel} формирует ответ…`,
        });

        const streamRes = await this.llm.streamChat({
          variant,
          messages: contextMessages,
          maxTokens: safeMaxTokens,
          temperature: reasonMeta.temperature,
          enableThinking,
          signal,
          onChunk: (accumulatedRaw) => {
            lastAccumulated = accumulatedRaw;
            const parsed = parseThinkStream(accumulatedRaw, suppressEmptyThink);
            if (parsed.hasThinkBlock && !parsed.isThinking && thinkEndAt === null) {
              thinkEndAt = Date.now();
            }
            if (this.store.get().activeChatId === chat.id) {
              this.chatView.updateStreamingMessage({
                msgId: assistantMsg.id,
                thinking: parsed.thinking,
                content: parsed.content,
                isThinking: parsed.isThinking,
                hasThinkBlock: parsed.hasThinkBlock,
                reasoningLevel,
                isMaxMode,
                thinkingMs: thinkEndAt ? thinkEndAt - thinkStartAt : undefined,
              });
            }
          },
        });

        lastAccumulated = streamRes.text;
        const finalParsed = parseThinkStream(lastAccumulated, suppressEmptyThink);
        assistantMsg.thinking = finalParsed.thinking || undefined;
        assistantMsg.content = finalParsed.content || '';
        assistantMsg.thinkingMs = thinkEndAt
          ? thinkEndAt - thinkStartAt
          : finalParsed.thinking
            ? Date.now() - thinkStartAt
            : undefined;
        assistantMsg.aborted = signal.aborted;
        if (streamRes.repetitionStopped) {
          assistantMsg.stopReason = 'repetition';
          showToast(
            `Обнаружен повтор (${streamRes.repetitionReason ?? 'цикл'}) — генерация остановлена.`,
            'warning',
            4500,
          );
        } else if (streamRes.finishReason === 'length') {
          assistantMsg.stopReason = 'length';
        } else {
          assistantMsg.stopReason = 'stop';
        }
      } catch (err) {
        const parsed = parseThinkStream(lastAccumulated, suppressEmptyThink);
        assistantMsg.thinking = parsed.thinking || undefined;
        assistantMsg.content = parsed.content || '';
        if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          assistantMsg.aborted = true;
        } else {
          assistantMsg.error = err instanceof Error ? err.message : String(err);
        }
      } finally {
        await saveMessage(assistantMsg);

        const updatedChat: ChatThread = {
          ...chat,
          updatedAt: Date.now(),
        };
        await saveChat(updatedChat);

        const curChats = this.store.get().chats.map((c) => (c.id === chat.id ? updatedChat : c));
        const curMessages =
          this.store.get().activeChatId === chat.id
            ? this.store.get().messages.map((m) => (m.id === assistantMsg.id ? assistantMsg : m))
            : this.store.get().messages;

        this.store.update({
          chats: this.sortChats(curChats),
          messages: curMessages,
          generatingStatus: '',
        });
      }

      // 5. Auto-generate meaningful 2-5 word chat title after first exchange
      if (isFirstExchange && assistantMsg.content && !assistantMsg.error && !chat.customTitled) {
        void this.autoTitleChat(chat.id, userText, assistantMsg.content, variant);
      }
    } finally {
      this.abortController = null;
      this.store.update({
        isGenerating: false,
        generatingStatus: '',
        moduleBusyText: null,
      });
    }
  }

  private async autoTitleChat(
    chatId: string,
    userText: string,
    assistantText: string,
    variant: ReturnType<typeof resolveVariantForProfile>['variant'],
  ): Promise<void> {
    if (this.llm.isBusy() || !this.llm.isLoaded()) return;
    const raw = await this.llm.completeOnce({
      variant,
      prompt: buildTitlePrompt(userText, assistantText),
      maxTokens: 28,
      temperature: 0.3,
    });
    const cleaned = cleanModelPlainText(raw).replace(/[.!?]+$/, '').slice(0, 56);
    if (!cleaned || cleaned.length < 2) return;

    const st = this.store.get();
    const target = st.chats.find((c) => c.id === chatId);
    if (!target || target.customTitled) return;
    const updated: ChatThread = { ...target, title: cleaned };
    await saveChat(updated);
    this.store.update({
      chats: st.chats.map((c) => (c.id === chatId ? updated : c)),
    });
  }

  private openImageModal(): void {
    const st = this.store.get();
    if (!st.hardware.imageSupported) {
      showToast(st.hardware.imageDisabledReason ?? 'ouGPT Image 1 недоступен.', 'warning');
      return;
    }
    let selectedImageId = getImageSpec(st.settings.modelDefaults?.imageModelId).id;
    const handle = openModal({
      title: 'Создание изображений',
      subtitle: 'Локальная 1-шаговая генерация 512×512 в браузере (русские запросы переводятся автоматически)',
      size: 'md',
    });
    handle.body.innerHTML = `
      <form class="modal-form" id="img-gen-form">
        <div class="music-mode-grid">
          ${IMAGE_MODELS.map(
            (im) => `
            <button type="button" class="mode-card ${im.id === selectedImageId ? 'is-selected' : ''}" data-image-model="${escapeHtml(im.id)}">
              <div class="mode-card-head">
                ${icons.image(15)}
                <strong>${escapeHtml(im.displayName)}</strong>
                <span class="mode-pill">${escapeHtml(formatBytes(im.approxBytes))}</span>
              </div>
              <p>${escapeHtml(im.shortHint)}</p>
            </button>`,
          ).join('')}
        </div>
        <div class="field-group">
          <label class="field-label" for="img-prompt-input">Описание изображения</label>
          <textarea id="img-prompt-input" class="field-textarea" rows="3" placeholder="Например: киберпанк город ночью под дождём, неоновый фиолетовый свет, высокая детализация…" required></textarea>
        </div>
        <div class="modal-actions modal-actions--end">
          <button type="button" class="btn btn--ghost" data-act="cancel">Отмена</button>
          <button type="submit" class="btn btn--primary">${icons.image(15)}<span>Сгенерировать</span></button>
        </div>
      </form>
    `;
    const cards = Array.from(handle.body.querySelectorAll<HTMLButtonElement>('[data-image-model]'));
    cards.forEach((c) => {
      c.addEventListener('click', () => {
        selectedImageId = c.dataset.imageModel!;
        cards.forEach((x) => x.classList.toggle('is-selected', x === c));
      });
    });
    const ta = handle.body.querySelector('#img-prompt-input') as HTMLTextAreaElement;
    setTimeout(() => ta.focus(), 50);
    handle.body.querySelector('[data-act="cancel"]')?.addEventListener('click', () => handle.close());
    handle.body.querySelector('#img-gen-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const prompt = ta.value.trim();
      if (!prompt) return;
      handle.close();
      await this.runImageGeneration(prompt, selectedImageId);
    });
  }

  private async runImageGeneration(prompt: string, imageModelId?: string): Promise<void> {
    if (this.store.get().isGenerating) {
      showToast('Дождитесь завершения текущей генерации.', 'warning');
      return;
    }
    const imgSpec = getImageSpec(imageModelId ?? this.store.get().settings.modelDefaults?.imageModelId);
    const engineLabel = imgSpec.displayName === 'ouGPT Image 1 Turbo' ? 'ouGPT Image 1 Turbo' : 'ouGPT Image 1';
    const chat = await this.ensureActiveChat(prompt);
    const isFirstExchange = this.store.get().messages.length === 0;
    const userMsg: ChatMessage = {
      id: createId('msg'),
      chatId: chat.id,
      role: 'user',
      content: `Создай изображение: ${prompt}`,
      createdAt: Date.now(),
    };
    await saveMessage(userMsg);
    this.abortController = new AbortController();
    const signal = this.abortController.signal;
    this.store.update({
      messages: [...this.store.get().messages, userMsg],
      isGenerating: true,
      moduleBusyText: `Запуск ${imgSpec.displayName}…`,
    });

    const st = this.store.get();
    const activeVariant = st.loadedVariantId
      ? Object.values(TEXT_VARIANTS).find((v) => v.id === st.loadedVariantId) ?? null
      : null;

    const assistantMsg: ChatMessage = {
      id: createId('msg'),
      chatId: chat.id,
      role: 'assistant',
      content: '',
      createdAt: Date.now() + 1,
      modelName: imgSpec.displayName,
    };

    try {
      // Avoid collision with a background autoTitleChat completeOnce() call.
      await this.waitForBackgroundIdle(signal);
      if (signal.aborted) {
        throw new DOMException('Генерация изображения остановлена.', 'AbortError');
      }
      const media = await generateImageWithOuImage({
        prompt,
        imageModelId: imgSpec.id,
        displayName: engineLabel,
        activeVariant,
        llm: this.llm,
        vram: this.vram,
        signal,
        onStatus: (text) => this.store.update({ moduleBusyText: text }),
      });
      assistantMsg.media = media;
      assistantMsg.content = media.translatedPrompt
        ? `Готово! Изображение создано **${imgSpec.displayName}** (адаптированный промпт: *${media.translatedPrompt.replace(/[*_`]/g, '')}*).`
        : `Готово! Изображение создано **${imgSpec.displayName}**.`;
    } catch (err) {
      if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        assistantMsg.aborted = true;
      } else {
        assistantMsg.error = `Ошибка ${imgSpec.displayName}: ${err instanceof Error ? err.message : String(err)}`;
      }
    } finally {
      this.abortController = null;
      await saveMessage(assistantMsg);
      const updatedChat: ChatThread = {
        ...chat,
        updatedAt: Date.now(),
        title: isFirstExchange && !chat.customTitled ? prompt.slice(0, 48) : chat.title,
      };
      await saveChat(updatedChat);
      const curChats = this.store.get().chats.map((c) => (c.id === chat.id ? updatedChat : c));
      this.store.update({
        chats: this.sortChats(curChats),
        loadedVariantId: this.llm.getLoadedVariantId(),
        messages:
          this.store.get().activeChatId === chat.id
            ? [...this.store.get().messages, assistantMsg]
            : this.store.get().messages,
        isGenerating: false,
        moduleBusyText: null,
      });
    }
  }

  private openMusicModal(): void {
    const st = this.store.get();
    const neuralAllowed = st.hardware.musicNeuralSupported;
    const hasF16 = st.hardware.hasShaderF16;
    const defaultMusicSpec = getMusicSpec(st.settings.modelDefaults?.musicModelId);
    const defaultMode: MusicEngineMode =
      st.settings.modelDefaults?.musicMode === 'neural' && neuralAllowed ? 'neural' : 'synth';

    const handle = openModal({
      title: 'Создание музыки',
      subtitle: 'Инструментальные композиции без слов с сохранением в .wav',
      size: 'md',
    });

    let selectedMode: MusicEngineMode = defaultMode;
    let selectedMusicId = defaultMusicSpec.id;
    const initialNeuralSize = formatBytes(getMusicApproxBytes(defaultMusicSpec, hasF16));

    handle.body.innerHTML = `
      <form class="modal-form" id="music-gen-form">
        <div class="music-mode-grid">
          <button type="button" class="mode-card ${selectedMode === 'synth' ? 'is-selected' : ''}" data-mode="synth">
            <div class="mode-card-head">
              ${icons.sparkle(16)}
              <strong>Композитор ouGPT 1</strong>
              <span class="mode-pill">0 MiB · мгновенно</span>
            </div>
            <p>Встроенный Web Audio API синтезатор: модель создаёт гармонию, мелодию и BPM.</p>
          </button>
          <button type="button" class="mode-card ${selectedMode === 'neural' ? 'is-selected' : ''} ${neuralAllowed ? '' : 'is-disabled'}" data-mode="neural" ${neuralAllowed ? '' : 'disabled'}>
            <div class="mode-card-head">
              ${icons.music(16)}
              <strong>${escapeHtml(defaultMusicSpec.displayName)}</strong>
              <span class="mode-pill" id="music-neural-size-pill">~${escapeHtml(initialNeuralSize)} · нейро</span>
            </div>
            <p>${neuralAllowed ? 'Полноценная генерация аудио через локальную нейросеть в браузере.' : 'Требуется WebGPU (ПК или смартфон от 6 GiB ОЗУ).'}</p>
          </button>
        </div>

        ${
          neuralAllowed
            ? `<div class="field-group" id="music-neural-picker" ${selectedMode === 'neural' ? '' : 'hidden'}>
                 <label class="field-label" for="music-model-select">Модель нейросети</label>
                 <select id="music-model-select" class="field-select">
                   ${MUSIC_MODELS.map((mm) => {
                     const sz = formatBytes(getMusicApproxBytes(mm, hasF16));
                     return `<option value="${escapeHtml(mm.id)}" ${mm.id === selectedMusicId ? 'selected' : ''}>${escapeHtml(mm.displayName)} — ~${escapeHtml(sz)} (${escapeHtml(mm.shortHint)})</option>`;
                   }).join('')}
                 </select>
               </div>`
            : ''
        }

        <div class="field-group">
          <label class="field-label" for="music-prompt-input">Настроение и стиль трека</label>
          <textarea id="music-prompt-input" class="field-textarea" rows="3" placeholder="Например: атмосферный ночной синтвейв с мягким басом и мечтательным синтезатором…" required></textarea>
        </div>

        <div class="modal-actions modal-actions--end">
          <button type="button" class="btn btn--ghost" data-act="cancel">Отмена</button>
          <button type="submit" class="btn btn--primary">${icons.music(15)}<span>Создать трек</span></button>
        </div>
      </form>
    `;

    const picker = handle.body.querySelector<HTMLElement>('#music-neural-picker');
    const sizePill = handle.body.querySelector<HTMLElement>('#music-neural-size-pill');
    const modelSel = handle.body.querySelector<HTMLSelectElement>('#music-model-select');
    modelSel?.addEventListener('change', () => {
      selectedMusicId = modelSel.value;
      const spec = getMusicSpec(selectedMusicId);
      if (sizePill) sizePill.textContent = `~${formatBytes(getMusicApproxBytes(spec, hasF16))} · нейро`;
    });

    const cards = Array.from(handle.body.querySelectorAll<HTMLButtonElement>('.mode-card'));
    cards.forEach((c) => {
      c.addEventListener('click', () => {
        if (c.disabled) return;
        selectedMode = c.dataset.mode as MusicEngineMode;
        cards.forEach((x) => x.classList.toggle('is-selected', x === c));
        if (picker) picker.hidden = selectedMode !== 'neural';
      });
    });

    const ta = handle.body.querySelector('#music-prompt-input') as HTMLTextAreaElement;
    setTimeout(() => ta.focus(), 50);
    handle.body.querySelector('[data-act="cancel"]')?.addEventListener('click', () => handle.close());
    handle.body.querySelector('#music-gen-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const prompt = ta.value.trim();
      if (!prompt) return;
      handle.close();
      await this.runMusicGeneration(prompt, selectedMode, selectedMusicId);
    });
  }

  private async runMusicGeneration(prompt: string, mode: MusicEngineMode, musicModelId?: string): Promise<void> {
    if (this.store.get().isGenerating) {
      showToast('Дождитесь завершения текущей генерации.', 'warning');
      return;
    }
    const st = this.store.get();
    const musicSpec = getMusicSpec(musicModelId ?? st.settings.modelDefaults?.musicModelId);
    const chat = await this.ensureActiveChat(prompt);
    const isFirstExchange = st.messages.length === 0;
    const userMsg: ChatMessage = {
      id: createId('msg'),
      chatId: chat.id,
      role: 'user',
      content: `Создай инструментальную музыку (${mode === 'synth' ? 'ouGPT 1' : musicSpec.displayName}): ${prompt}`,
      createdAt: Date.now(),
    };
    await saveMessage(userMsg);
    this.abortController = new AbortController();
    const signal = this.abortController.signal;
    this.store.update({
      messages: [...this.store.get().messages, userMsg],
      isGenerating: true,
      moduleBusyText: mode === 'synth' ? 'Подготовка композитора ouGPT 1…' : `Запуск ${musicSpec.displayName}…`,
    });

    const activeVariant = this.store.get().loadedVariantId
      ? Object.values(TEXT_VARIANTS).find((v) => v.id === this.store.get().loadedVariantId) ?? null
      : null;

    const assistantMsg: ChatMessage = {
      id: createId('msg'),
      chatId: chat.id,
      role: 'assistant',
      content: '',
      createdAt: Date.now() + 1,
      modelName: mode === 'synth' ? 'ouGPT 1' : musicSpec.displayName,
    };

    try {
      // Avoid collision with a background autoTitleChat completeOnce() call.
      await this.waitForBackgroundIdle(signal);
      if (signal.aborted) {
        throw new DOMException('Генерация музыки остановлена.', 'AbortError');
      }
      const res =
        mode === 'synth'
          ? await generateMusicWithSynth({
              prompt,
              activeVariant,
              llm: this.llm,
              onStatus: (text) => this.store.update({ moduleBusyText: text }),
            })
          : await generateMusicWithNeural({
              prompt,
              durationSec: 10,
              musicModelId: musicSpec.id,
              hasShaderF16: this.store.get().hardware.hasShaderF16,
              displayName: musicSpec.displayName,
              activeVariant,
              llm: this.llm,
              vram: this.vram,
              signal,
              onStatus: (text) => this.store.update({ moduleBusyText: text }),
            });
      assistantMsg.media = res.media;
      assistantMsg.content = res.description;
    } catch (err) {
      if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        assistantMsg.aborted = true;
      } else {
        assistantMsg.error = `Ошибка генерации музыки: ${err instanceof Error ? err.message : String(err)}`;
      }
    } finally {
      this.abortController = null;
      await saveMessage(assistantMsg);
      const updatedChat: ChatThread = {
        ...chat,
        updatedAt: Date.now(),
        title: isFirstExchange && !chat.customTitled ? prompt.slice(0, 48) : chat.title,
      };
      await saveChat(updatedChat);
      const curChats = this.store.get().chats.map((c) => (c.id === chat.id ? updatedChat : c));
      this.store.update({
        chats: this.sortChats(curChats),
        loadedVariantId: this.llm.getLoadedVariantId(),
        messages:
          this.store.get().activeChatId === chat.id
            ? [...this.store.get().messages, assistantMsg]
            : this.store.get().messages,
        isGenerating: false,
        moduleBusyText: null,
      });
    }
  }
}
