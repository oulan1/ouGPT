import './styles/main.css';
import { registerSW } from 'virtual:pwa-register';
import { detectHardware } from './core/hardware';
import { networkMonitor } from './core/network';
import { createInitialState, Store } from './core/state';
import {
  getProfile,
  getSettings,
  getSubscription,
  initStorage,
  listChats,
  saveProfile,
  saveSettings,
} from './core/storage';
import { AppShell } from './ui/app-shell';
import { openOnboardingModal } from './ui/onboarding-modal';
import { showToast } from './ui/toast';

async function bootstrap(): Promise<void> {
  networkMonitor.init();

  registerSW({
    immediate: true,
    onOfflineReady() {
      showToast('ouGPT готов к работе офлайн.', 'success', 2800);
    },
  });

  await initStorage();
  const [hardware, profile, subscription, savedSettings, chats] = await Promise.all([
    detectHardware(),
    getProfile(),
    getSubscription(),
    getSettings(),
    listChats(),
  ]);

  // Ensure initial model selection respects detected hardware & shader-f16 availability
  let selectedProfile = savedSettings.selectedProfile;
  const modelDefaults = { ...savedSettings.modelDefaults };
  if (!hardware.hasShaderF16) {
    if (hardware.deviceKind === 'mobile' && selectedProfile === 'pro') {
      selectedProfile = 'mini';
    } else if (hardware.deviceKind !== 'mobile' && selectedProfile !== 'standard') {
      selectedProfile = 'standard';
    }
  } else if (!profile && hardware.recommendedProfile) {
    selectedProfile = hardware.recommendedProfile;
  }

  if (!profile && hardware.deviceKind === 'mobile' && hardware.recommendedVariantId) {
    modelDefaults.miniVariantId = hardware.recommendedVariantId;
  } else if (hardware.deviceKind === 'mobile' && !hardware.hasShaderF16) {
    selectedProfile = 'mini';
  }

  // Collapse sidebar by default on mobile/narrow viewports for spacious first impression
  const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth <= 820;
  const sidebarCollapsed =
    !profile && (hardware.deviceKind === 'mobile' || isNarrowViewport)
      ? true
      : savedSettings.sidebarCollapsed;

  // Never leave Infinity active if subscription isn't valid
  const reasoningLevel =
    savedSettings.reasoningLevel === 'infinity' && subscription.plan !== 'infinity'
      ? 'off'
      : savedSettings.reasoningLevel;

  const settings = {
    ...savedSettings,
    selectedProfile,
    modelDefaults,
    sidebarCollapsed,
    reasoningLevel,
  };
  await saveSettings(settings);

  const initialState = createInitialState(hardware, subscription, networkMonitor.isOnline());
  initialState.profile = profile;
  initialState.avatarUrl = profile?.avatarBlob ? URL.createObjectURL(profile.avatarBlob) : null;
  initialState.settings = settings;
  initialState.chats = chats;

  const store = new Store(initialState);

  networkMonitor.subscribe((online) => {
    store.update({ online });
    showToast(
      online ? 'Соединение восстановлено.' : 'Нет подключения к сети — включён офлайн-режим.',
      online ? 'success' : 'warning',
      2800,
    );
  });

  const mount = document.getElementById('app');
  if (!mount) throw new Error('Корневой элемент #app не найден.');

  const shell = new AppShell(store);
  mount.innerHTML = '';
  mount.appendChild(shell.element);

  void shell.refreshCachedVariants();

  if (!profile) {
    openOnboardingModal(async (createdProfile) => {
      await saveProfile(createdProfile);
      const nextUrl = createdProfile.avatarBlob ? URL.createObjectURL(createdProfile.avatarBlob) : null;
      store.update({ profile: createdProfile });
      store.setAvatarUrl(nextUrl);
      showToast(`Добро пожаловать, ${createdProfile.nickname}!`, 'success');
    });
  }
}

void bootstrap();
