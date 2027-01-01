import { ADMIN_CLICK_RESET_MS, ADMIN_CLICK_TARGET } from '../config/models';
import { escapeHtml } from '../core/format';
import type { AppState } from '../core/state';
import { icons } from './icons';

export interface SidebarCallbacks {
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onTogglePin: (chatId: string) => void;
  onRenameChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => void;
  onSearchChange: (query: string) => void;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
  onAdminTrigger: () => void;
}

export class SidebarView {
  readonly element: HTMLElement;
  private listEl: HTMLElement;
  private searchWrap: HTMLElement;
  private searchInput: HTMLInputElement;
  private avatarBtn: HTMLButtonElement;
  private nicknameEl: HTMLElement;
  private planBadgeEl: HTMLElement;
  private clickCount = 0;
  private lastClickAt = 0;
  private searchOpen = false;

  constructor(private readonly cb: SidebarCallbacks) {
    this.element = document.createElement('aside');
    this.element.className = 'sidebar';
    this.element.innerHTML = `
      <div class="sidebar-top">
        <div class="brand-row">
          <div class="brand-mark">
            <span class="brand-logo">${icons.logo(24)}</span>
            <span class="brand-title">ouGPT</span>
          </div>
          <div class="brand-actions">
            <button type="button" class="icon-btn" data-sb="search-toggle" title="Поиск по чатам" aria-label="Поиск">${icons.search(17)}</button>
            <button type="button" class="icon-btn" data-sb="collapse" title="Свернуть панель" aria-label="Свернуть">${icons.sidebarToggle(17)}</button>
          </div>
        </div>

        <button type="button" class="new-chat-btn" data-sb="new-chat">
          ${icons.newChat(17)}
          <span>Новый чат</span>
        </button>

        <div class="sidebar-search-wrap" hidden>
          ${icons.search(15)}
          <input type="text" class="sidebar-search-input" placeholder="Поиск по диалогам…" aria-label="Поиск по диалогам" />
          <button type="button" class="icon-btn icon-btn--xs" data-sb="search-clear" aria-label="Очистить поиск">${icons.close(13)}</button>
        </div>
      </div>

      <div class="sidebar-section-label">
        <span>Все</span>
      </div>

      <div class="chat-list" role="list"></div>

      <div class="sidebar-footer">
        <button type="button" class="profile-avatar-btn" id="sb-avatar-btn" title="Профиль">
          <span class="profile-avatar-fallback">${icons.user(18)}</span>
        </button>
        <div class="profile-meta">
          <span class="profile-nickname" id="sb-nickname">Гость</span>
          <span class="profile-plan-badge" id="sb-plan-badge">Free</span>
        </div>
        <button type="button" class="icon-btn" data-sb="settings" title="Настройки" aria-label="Настройки">${icons.settings(18)}</button>
      </div>
    `;

    this.listEl = this.element.querySelector('.chat-list') as HTMLElement;
    this.searchWrap = this.element.querySelector('.sidebar-search-wrap') as HTMLElement;
    this.searchInput = this.element.querySelector('.sidebar-search-input') as HTMLInputElement;
    this.avatarBtn = this.element.querySelector('#sb-avatar-btn') as HTMLButtonElement;
    this.nicknameEl = this.element.querySelector('#sb-nickname') as HTMLElement;
    this.planBadgeEl = this.element.querySelector('#sb-plan-badge') as HTMLElement;

    this.element.querySelector('[data-sb="new-chat"]')?.addEventListener('click', () => this.cb.onNewChat());
    this.element.querySelector('[data-sb="collapse"]')?.addEventListener('click', () => this.cb.onToggleCollapse());
    this.element.querySelector('[data-sb="settings"]')?.addEventListener('click', () => this.cb.onOpenSettings());

    this.element.querySelector('[data-sb="search-toggle"]')?.addEventListener('click', () => {
      this.searchOpen = !this.searchOpen;
      this.searchWrap.hidden = !this.searchOpen;
      if (this.searchOpen) {
        this.searchInput.focus();
      } else {
        this.searchInput.value = '';
        this.cb.onSearchChange('');
      }
    });

    this.element.querySelector('[data-sb="search-clear"]')?.addEventListener('click', () => {
      this.searchInput.value = '';
      this.cb.onSearchChange('');
      this.searchInput.focus();
    });

    this.searchInput.addEventListener('input', () => {
      this.cb.onSearchChange(this.searchInput.value);
    });

    // Hidden Easter egg: 10 fast clicks on user avatar -> admin password modal
    this.avatarBtn.addEventListener('click', () => {
      const now = Date.now();
      if (now - this.lastClickAt > ADMIN_CLICK_RESET_MS) {
        this.clickCount = 1;
      } else {
        this.clickCount++;
      }
      this.lastClickAt = now;
      this.avatarBtn.classList.remove('is-tapped');
      void this.avatarBtn.offsetWidth;
      this.avatarBtn.classList.add('is-tapped');

      if (this.clickCount >= ADMIN_CLICK_TARGET) {
        this.clickCount = 0;
        this.lastClickAt = 0;
        this.cb.onAdminTrigger();
      }
    });

    this.listEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const actionBtn = target.closest<HTMLElement>('[data-chat-action]');
      if (actionBtn) {
        e.stopPropagation();
        const chatId = actionBtn.dataset.chatId!;
        const act = actionBtn.dataset.chatAction;
        if (act === 'pin') this.cb.onTogglePin(chatId);
        else if (act === 'rename') this.cb.onRenameChat(chatId);
        else if (act === 'delete') this.cb.onDeleteChat(chatId);
        return;
      }
      const row = target.closest<HTMLElement>('[data-chat-id]');
      if (row) {
        this.cb.onSelectChat(row.dataset.chatId!);
      }
    });
  }

  render(state: AppState): void {
    this.element.classList.toggle('is-collapsed', state.settings.sidebarCollapsed);

    // Profile card
    this.nicknameEl.textContent = state.profile?.nickname || 'Гость';
    const isInf = state.subscription.plan === 'infinity';
    this.planBadgeEl.textContent = isInf ? 'Infinity' : 'Free';
    this.planBadgeEl.classList.toggle('is-infinity', isInf);

    if (state.avatarUrl) {
      const currentImg = this.avatarBtn.querySelector('img');
      if (!currentImg || currentImg.getAttribute('src') !== state.avatarUrl) {
        this.avatarBtn.innerHTML = `<img src="${escapeHtml(state.avatarUrl)}" alt="Аватар" />`;
      }
    } else if (!this.avatarBtn.querySelector('.profile-avatar-fallback')) {
      this.avatarBtn.innerHTML = `<span class="profile-avatar-fallback">${icons.user(18)}</span>`;
    }

    // Filtered chat list
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = q
      ? state.chats.filter((c) => c.title.toLowerCase().includes(q))
      : state.chats;

    if (filtered.length === 0) {
      this.listEl.innerHTML = `<div class="chat-list-empty">${q ? 'Ничего не найдено' : 'Нет диалогов'}</div>`;
      return;
    }

    this.listEl.innerHTML = filtered
      .map((chat) => {
        const active = chat.id === state.activeChatId;
        return `
          <div class="chat-item ${active ? 'is-active' : ''} ${chat.pinned ? 'is-pinned' : ''}" role="listitem" data-chat-id="${escapeHtml(chat.id)}">
            <span class="chat-item-title">${escapeHtml(chat.title)}</span>
            <div class="chat-item-actions">
              <button type="button" class="chat-act-btn ${chat.pinned ? 'is-pinned' : ''}" data-chat-action="pin" data-chat-id="${escapeHtml(chat.id)}" title="${chat.pinned ? 'Открепить' : 'Закрепить'}">${icons.pin(13)}</button>
              <button type="button" class="chat-act-btn" data-chat-action="rename" data-chat-id="${escapeHtml(chat.id)}" title="Переименовать">${icons.edit(13)}</button>
              <button type="button" class="chat-act-btn is-danger" data-chat-action="delete" data-chat-id="${escapeHtml(chat.id)}" title="Удалить">${icons.trash(13)}</button>
            </div>
            ${chat.pinned ? `<span class="chat-pin-indicator" title="Закреплено">${icons.pin(13)}</span>` : ''}
          </div>
        `;
      })
      .join('');
  }
}
