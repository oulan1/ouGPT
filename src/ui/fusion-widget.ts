import { resolveVariantForProfile, getPreferredVariantIdForProfile } from '../config/models';
import {
  buildScrambleFrame,
  clampReasoningSelection,
  computeFusionStatus,
  isOuMaxCombo,
  PROFILE_DISPLAY,
  PROFILE_ORDER,
  REASONING_DISPLAY,
  REASONING_ORDER,
  type FusionPhase,
} from '../core/fusion-state';
import { escapeHtml, formatBytes } from '../core/format';
import type { AppState } from '../core/state';
import type { ModelProfileId, ReasoningLevel } from '../types';
import { icons } from './icons';

export interface FusionWidgetCallbacks {
  onSelectProfile: (profileId: ModelProfileId) => void;
  onInstallProfile: (profileId: ModelProfileId) => void;
  onSelectReasoning: (level: ReasoningLevel) => void;
  onResetDefault: () => void;
  onOpenSettingsSubscription: () => void;
}

const PROFILE_PCT = [0, 50, 100] as const;
const REASON_PCT = [0, 33.3333, 66.6667, 100] as const;

export class FusionWidget {
  readonly element: HTMLElement;
  private triggerBtn: HTMLButtonElement;
  private triggerLabel: HTMLElement;
  private popover: HTMLElement;
  private titleEl: HTMLElement;
  private subtitleEl: HTMLElement;
  private footerEl: HTMLElement;
  private resetBtn: HTMLButtonElement;
  private bodyEl: HTMLElement;
  private modelTrack: HTMLElement;
  private modelFill: HTMLElement;
  private modelThumb: HTMLElement;
  private modelValueEl: HTMLElement;
  private modelCheckEl: HTMLElement;
  private modelActionHost: HTMLElement;
  private modelStops: HTMLButtonElement[];
  private modelHintEl: HTMLElement;
  private reasonTrack: HTMLElement;
  private reasonFill: HTMLElement;
  private reasonThumb: HTMLElement;
  private reasonValueEl: HTMLElement;
  private reasonCheckEl: HTMLElement;
  private reasonStops: HTMLButtonElement[];
  private bgTopTube: SVGPathElement;
  private bgBottomTube: SVGPathElement;
  private topTube: SVGPathElement;
  private bottomTube: SVGPathElement;
  private tubesSvg: SVGSVGElement;
  private conduitEl: HTMLElement;
  private mergeNode: HTMLElement;
  private beamLayer: HTMLButtonElement;
  private lockHintEl: HTMLElement;

  private open = false;
  private phase: FusionPhase = 'idle';
  private editingSplit = false;
  private lastState: AppState | null = null;
  private lastCanFuse = false;
  private lastActionKey = '';
  private lockHintTimer: number | null = null;
  private phaseTimers: number[] = [];
  private scrambleRaf: number | null = null;
  private dragging: 'model' | 'reason' | null = null;

  constructor(private readonly cb: FusionWidgetCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'popover-anchor fusion-anchor';

    this.element.innerHTML = `
      <button type="button" class="pill-select-btn fusion-trigger-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="ouGPT Fusion — модель и размышление">
        <span class="fusion-trigger-icon">${icons.fusionBolt(15)}</span>
        <span class="fusion-trigger-label">ouGPT 1 · Выкл</span>
        ${icons.chevronDown(13)}
      </button>

      <div class="fusion-popover" role="dialog" aria-label="ouGPT Fusion" hidden>
        <div class="fusion-header">
          <div class="fusion-header-icon" aria-hidden="true">${icons.fusionPair(20)}</div>
          <div class="fusion-header-center">
            <div class="fusion-title">ouGPT Fusion</div>
            <div class="fusion-subtitle">ouGPT 1 × Размышление</div>
          </div>
          <button type="button" class="fusion-reset-btn" title="Сбросить к обычному режиму" aria-label="Сбросить к обычному режиму">
            ${icons.reset(15)}
          </button>
        </div>

        <div class="fusion-body" data-phase="idle">
          <div class="fusion-stage">
            <div class="fusion-tracks-col">
              <!-- Top Track: Model -->
              <div class="fusion-row fusion-row--model">
                <div class="fusion-row-head">
                  <div class="fusion-row-label-group">
                    <span class="fusion-row-kicker">Модель</span>
                    <span class="fusion-row-value fusion-model-value">ouGPT 1</span>
                    <span class="fusion-row-check fusion-model-check" hidden>${icons.check(12)}</span>
                  </div>
                  <div class="fusion-model-action"></div>
                </div>
                <div class="fusion-track-wrap">
                  <div class="fusion-track fusion-track--model" role="slider" tabindex="0" aria-label="Модель" aria-valuemin="0" aria-valuemax="2" aria-valuenow="1">
                    <div class="fusion-track-bg"></div>
                    <div class="fusion-track-fill fusion-model-fill"></div>
                    <div class="fusion-track-dots">
                      <button type="button" class="fusion-dot" data-model-idx="0" style="left:0%" title="ouGPT 1 Mini" aria-label="ouGPT 1 Mini"></button>
                      <button type="button" class="fusion-dot" data-model-idx="1" style="left:50%" title="ouGPT 1" aria-label="ouGPT 1"></button>
                      <button type="button" class="fusion-dot" data-model-idx="2" style="left:100%" title="ouGPT 1 Pro" aria-label="ouGPT 1 Pro"></button>
                    </div>
                    <div class="fusion-thumb fusion-model-thumb"></div>
                  </div>
                  <div class="fusion-scale-labels fusion-scale-labels--3">
                    <span style="left:0%;transform:translateX(0)">Mini</span>
                    <span style="left:50%;transform:translateX(-50%)">ouGPT 1</span>
                    <span style="left:100%;transform:translateX(-100%)">Pro</span>
                  </div>
                  <div class="fusion-row-hint fusion-model-hint" hidden></div>
                </div>
              </div>

              <!-- Bottom Track: Reasoning -->
              <div class="fusion-row fusion-row--reason">
                <div class="fusion-row-head">
                  <div class="fusion-row-label-group">
                    <span class="fusion-row-kicker">Размышление</span>
                    <span class="fusion-row-value fusion-reason-value">Выкл</span>
                    <span class="fusion-row-check fusion-reason-check" hidden>${icons.check(12)}</span>
                  </div>
                </div>
                <div class="fusion-track-wrap">
                  <div class="fusion-track fusion-track--reason" role="slider" tabindex="0" aria-label="Уровень размышления" aria-valuemin="0" aria-valuemax="3" aria-valuenow="0">
                    <div class="fusion-track-bg"></div>
                    <div class="fusion-track-fill fusion-reason-fill"></div>
                    <div class="fusion-track-dots">
                      <button type="button" class="fusion-dot" data-reason-idx="0" style="left:0%" title="Выкл" aria-label="Выкл"></button>
                      <button type="button" class="fusion-dot" data-reason-idx="1" style="left:33.3333%" title="Средний" aria-label="Средний"></button>
                      <button type="button" class="fusion-dot" data-reason-idx="2" style="left:66.6667%" title="Высокий" aria-label="Высокий"></button>
                      <button type="button" class="fusion-dot fusion-dot--infinity" data-reason-idx="3" style="left:100%" title="Infinity" aria-label="Infinity">
                        <span class="fusion-dot-lock" hidden>${icons.lock(9)}</span>
                      </button>
                    </div>
                    <div class="fusion-thumb fusion-reason-thumb"></div>
                  </div>
                  <div class="fusion-scale-labels fusion-scale-labels--4">
                    <span style="left:0%;transform:translateX(0)">Выкл</span>
                    <span style="left:33.3333%;transform:translateX(-50%)">Средний</span>
                    <span style="left:66.6667%;transform:translateX(-50%)">Высокий</span>
                    <span class="fusion-label-inf" style="left:100%;transform:translateX(-100%)">Infinity</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Right curved SVG energy tubes + Y merge node -->
            <div class="fusion-conduit" aria-hidden="true">
              <svg class="fusion-tubes-svg" viewBox="0 0 54 148" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="ouFusionTubeTop" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stop-color="#8b5cf6"/>
                    <stop offset="100%" stop-color="#d8b4fe"/>
                  </linearGradient>
                  <linearGradient id="ouFusionTubeBottom" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stop-color="#ec4899"/>
                    <stop offset="55%" stop-color="#a855f7"/>
                    <stop offset="100%" stop-color="#818cf8"/>
                  </linearGradient>
                </defs>
                <path class="fusion-tube-bg fusion-tube-bg-top" d="M0 44 C28 44 30 82 54 82"/>
                <path class="fusion-tube-bg fusion-tube-bg-bottom" d="M0 128 C28 128 30 82 54 82"/>
                <path class="fusion-tube-live fusion-tube-top" d="M0 44 C28 44 30 82 54 82" stroke="url(#ouFusionTubeTop)"/>
                <path class="fusion-tube-live fusion-tube-bottom" d="M0 128 C28 128 30 82 54 82" stroke="url(#ouFusionTubeBottom)"/>
              </svg>
              <div class="fusion-merge-node">
                ${icons.fusionMergeY(20)}
              </div>
            </div>

            <!-- Unified Plasma Energy Beam overlay for Merge / Scramble / Max states -->
            <button type="button" class="fusion-beam-layer" aria-label="Нажмите, чтобы раскрыть ползунки" title="Нажмите, чтобы изменить связку">
              <div class="fusion-beam-track">
                <svg class="fusion-beam-svg" viewBox="0 0 280 48" preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="ouBeamGradA" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stop-color="#6d28d9"/>
                      <stop offset="45%" stop-color="#c084fc"/>
                      <stop offset="85%" stop-color="#f0abfc"/>
                      <stop offset="100%" stop-color="#ffffff"/>
                    </linearGradient>
                    <linearGradient id="ouBeamGradB" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stop-color="#4f46e5"/>
                      <stop offset="50%" stop-color="#ec4899"/>
                      <stop offset="100%" stop-color="#e879f9"/>
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="24" x2="274" y2="24" stroke="url(#ouBeamGradA)" stroke-width="5" stroke-linecap="round" class="fusion-beam-core"/>
                  <path class="fusion-plasma-wave fusion-plasma-wave--a" d="M0 24 Q20 8 40 24 T80 24 T120 24 T160 24 T200 24 T240 24 T280 24" stroke="url(#ouBeamGradA)"/>
                  <path class="fusion-plasma-wave fusion-plasma-wave--b" d="M0 24 Q20 40 40 24 T80 24 T120 24 T160 24 T200 24 T240 24 T280 24" stroke="url(#ouBeamGradB)"/>
                </svg>
                <span class="fusion-beam-tag">ouGPT Max</span>
              </div>
              <div class="fusion-beam-sphere" aria-hidden="true">
                <span class="fusion-beam-sphere-core"></span>
              </div>
            </button>
          </div>

          <div class="fusion-lock-hint" hidden>
            ${icons.lock(13)}
            <span>Активируйте <strong>Infinity</strong> по Device ID в настройках.</span>
            <button type="button" class="fusion-lock-link" data-open-sub="1">Открыть</button>
          </div>
        </div>

        <div class="fusion-footer">Потяни обе шкалы к соединению</div>
      </div>
    `;

    this.triggerBtn = this.element.querySelector('.fusion-trigger-btn') as HTMLButtonElement;
    this.triggerLabel = this.element.querySelector('.fusion-trigger-label') as HTMLElement;
    this.popover = this.element.querySelector('.fusion-popover') as HTMLElement;
    this.titleEl = this.element.querySelector('.fusion-title') as HTMLElement;
    this.subtitleEl = this.element.querySelector('.fusion-subtitle') as HTMLElement;
    this.footerEl = this.element.querySelector('.fusion-footer') as HTMLElement;
    this.resetBtn = this.element.querySelector('.fusion-reset-btn') as HTMLButtonElement;
    this.bodyEl = this.element.querySelector('.fusion-body') as HTMLElement;
    this.modelTrack = this.element.querySelector('.fusion-track--model') as HTMLElement;
    this.modelFill = this.element.querySelector('.fusion-model-fill') as HTMLElement;
    this.modelThumb = this.element.querySelector('.fusion-model-thumb') as HTMLElement;
    this.modelValueEl = this.element.querySelector('.fusion-model-value') as HTMLElement;
    this.modelCheckEl = this.element.querySelector('.fusion-model-check') as HTMLElement;
    this.modelActionHost = this.element.querySelector('.fusion-model-action') as HTMLElement;
    this.modelStops = Array.from(this.element.querySelectorAll<HTMLButtonElement>('[data-model-idx]'));
    this.modelHintEl = this.element.querySelector('.fusion-model-hint') as HTMLElement;
    this.reasonTrack = this.element.querySelector('.fusion-track--reason') as HTMLElement;
    this.reasonFill = this.element.querySelector('.fusion-reason-fill') as HTMLElement;
    this.reasonThumb = this.element.querySelector('.fusion-reason-thumb') as HTMLElement;
    this.reasonValueEl = this.element.querySelector('.fusion-reason-value') as HTMLElement;
    this.reasonCheckEl = this.element.querySelector('.fusion-reason-check') as HTMLElement;
    this.reasonStops = Array.from(this.element.querySelectorAll<HTMLButtonElement>('[data-reason-idx]'));
    this.tubesSvg = this.element.querySelector('.fusion-tubes-svg') as SVGSVGElement;
    this.conduitEl = this.element.querySelector('.fusion-conduit') as HTMLElement;
    this.bgTopTube = this.element.querySelector('.fusion-tube-bg-top') as SVGPathElement;
    this.bgBottomTube = this.element.querySelector('.fusion-tube-bg-bottom') as SVGPathElement;
    this.topTube = this.element.querySelector('.fusion-tube-top') as SVGPathElement;
    this.bottomTube = this.element.querySelector('.fusion-tube-bottom') as SVGPathElement;
    this.mergeNode = this.element.querySelector('.fusion-merge-node') as HTMLElement;
    this.beamLayer = this.element.querySelector('.fusion-beam-layer') as HTMLButtonElement;
    this.lockHintEl = this.element.querySelector('.fusion-lock-hint') as HTMLElement;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.triggerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setOpen(!this.open);
    });

    this.popover.addEventListener('click', (e) => e.stopPropagation());

    this.resetBtn.addEventListener('click', () => {
      this.clearAnimationTimers();
      this.phase = 'idle';
      this.editingSplit = false;
      this.hideLockHint();
      this.cb.onResetDefault();
      if (this.lastState) this.render(this.lastState);
    });

    this.beamLayer.addEventListener('click', () => {
      // Unfold the unified beam smoothly back into the two sliders for editing
      this.clearAnimationTimers();
      this.phase = 'idle';
      this.editingSplit = true;
      if (this.lastState) this.render(this.lastState);
    });

    this.modelActionHost.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-fusion-install]');
      if (!btn || btn.disabled) return;
      e.stopPropagation();
      this.cb.onInstallProfile(btn.dataset.fusionInstall as ModelProfileId);
    });

    this.lockHintEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-open-sub]');
      if (!btn) return;
      this.setOpen(false);
      this.cb.onOpenSettingsSubscription();
    });

    this.bindTrackPointers(this.modelTrack, 'model');
    this.bindTrackPointers(this.reasonTrack, 'reason');

    this.modelTrack.addEventListener('keydown', (e) => {
      if (!this.lastState) return;
      const curIdx = PROFILE_ORDER.indexOf(this.lastState.settings.selectedProfile);
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.pickModelIndex(Math.min(2, curIdx + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        this.pickModelIndex(Math.max(0, curIdx - 1));
      }
    });

    this.reasonTrack.addEventListener('keydown', (e) => {
      if (!this.lastState) return;
      const curIdx = REASONING_ORDER.indexOf(this.lastState.settings.reasoningLevel);
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.pickReasonIndex(Math.min(3, curIdx + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        this.pickReasonIndex(Math.max(0, curIdx - 1));
      }
    });
  }

  private bindTrackPointers(track: HTMLElement, kind: 'model' | 'reason'): void {
    const updateFromClientX = (clientX: number) => {
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      if (kind === 'model') {
        const idx = Math.round(ratio * 2);
        this.pickModelIndex(idx);
      } else {
        const idx = Math.round(ratio * 3);
        this.pickReasonIndex(idx);
      }
    };

    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      this.dragging = kind;
      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported in synthetic tests
      }
      updateFromClientX(e.clientX);
    });

    track.addEventListener('pointermove', (e) => {
      if (this.dragging !== kind) return;
      updateFromClientX(e.clientX);
    });

    const stopDrag = (e: PointerEvent) => {
      if (this.dragging !== kind) return;
      this.dragging = null;
      try {
        if (track.hasPointerCapture(e.pointerId)) {
          track.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    };
    track.addEventListener('pointerup', stopDrag);
    track.addEventListener('pointercancel', stopDrag);
  }

  private pickModelIndex(idx: number): void {
    if (!this.lastState) return;
    const target = PROFILE_ORDER[Math.max(0, Math.min(2, idx))];
    const preferred = getPreferredVariantIdForProfile(target, this.lastState.settings);
    const resolved = resolveVariantForProfile(
      target,
      this.lastState.hardware.hasShaderF16,
      preferred,
      this.lastState.hardware.deviceKind,
    );
    if (!this.lastState.hardware.hasWebGPU || !resolved.enabled) {
      this.modelHintEl.hidden = false;
      this.modelHintEl.textContent = !this.lastState.hardware.hasWebGPU
        ? 'WebGPU не обнаружен'
        : (resolved.disabledReason ?? 'Недоступно на этом устройстве');
      return;
    }
    if (target !== 'pro') {
      this.editingSplit = false;
    }
    if (target === this.lastState.settings.selectedProfile) return;
    this.cb.onSelectProfile(target);
  }

  private pickReasonIndex(idx: number): void {
    if (!this.lastState) return;
    const rawTarget = REASONING_ORDER[Math.max(0, Math.min(3, idx))];
    const unlocked = this.lastState.subscription.plan === 'infinity';
    const { level, blockedByLock } = clampReasoningSelection(rawTarget, unlocked);
    if (blockedByLock) {
      this.showLockHint();
    } else {
      this.hideLockHint();
    }
    if (level !== 'infinity') {
      this.editingSplit = false;
    }
    if (level === this.lastState.settings.reasoningLevel) return;
    this.cb.onSelectReasoning(level);
  }

  private showLockHint(): void {
    this.lockHintEl.hidden = false;
    if (this.lockHintTimer !== null) window.clearTimeout(this.lockHintTimer);
    this.lockHintTimer = window.setTimeout(() => {
      this.hideLockHint();
    }, 5200);
  }

  private hideLockHint(): void {
    if (this.lockHintTimer !== null) {
      window.clearTimeout(this.lockHintTimer);
      this.lockHintTimer = null;
    }
    this.lockHintEl.hidden = true;
  }

  isOpen(): boolean {
    return this.open;
  }

  setOpen(next: boolean): void {
    if (this.open === next) return;
    this.open = next;
    this.popover.hidden = !next;
    this.triggerBtn.setAttribute('aria-expanded', String(next));
    this.triggerBtn.classList.toggle('is-open', next);
    if (next && this.lastState) {
      this.render(this.lastState);
      requestAnimationFrame(() => this.syncTubeGeometry());
    }
  }

  private syncTubeGeometry(): void {
    const cRect = this.conduitEl.getBoundingClientRect();
    const mRect = this.modelTrack.getBoundingClientRect();
    const rRect = this.reasonTrack.getBoundingClientRect();
    const nRect = this.mergeNode.getBoundingClientRect();
    if (cRect.width <= 0 || cRect.height <= 0 || mRect.height <= 0 || rRect.height <= 0) return;

    const xStart = mRect.right;
    const w = Math.max(24, Math.round(nRect.left - xStart + 2));
    const h = Math.round(cRect.height);
    const yTop = Math.round(mRect.top + mRect.height / 2 - cRect.top);
    const yBot = Math.round(rRect.top + rRect.height / 2 - cRect.top);
    const yMid = Math.round(nRect.top + nRect.height / 2 - cRect.top);
    const c1 = Math.round(w * 0.56);
    const c2 = Math.round(w * 0.52);

    this.tubesSvg.style.left = `${Math.round(xStart - cRect.left)}px`;
    this.tubesSvg.style.width = `${w}px`;
    this.tubesSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const dTop = `M0 ${yTop} C${c1} ${yTop} ${c2} ${yMid} ${w} ${yMid}`;
    const dBot = `M0 ${yBot} C${c1} ${yBot} ${c2} ${yMid} ${w} ${yMid}`;
    this.bgTopTube.setAttribute('d', dTop);
    this.topTube.setAttribute('d', dTop);
    this.bgBottomTube.setAttribute('d', dBot);
    this.bottomTube.setAttribute('d', dBot);
  }

  close(): void {
    this.setOpen(false);
  }

  private clearAnimationTimers(): void {
    for (const id of this.phaseTimers) window.clearTimeout(id);
    this.phaseTimers = [];
    if (this.scrambleRaf !== null) {
      cancelAnimationFrame(this.scrambleRaf);
      this.scrambleRaf = null;
    }
  }

  private runFusionAnimation(): void {
    this.clearAnimationTimers();
    this.editingSplit = false;
    this.phase = 'sync';
    this.applyPhaseVisuals();

    this.phaseTimers.push(
      window.setTimeout(() => {
        this.phase = 'merge';
        this.applyPhaseVisuals();
      }, 480),
    );

    this.phaseTimers.push(
      window.setTimeout(() => {
        this.phase = 'scramble';
        this.applyPhaseVisuals();
        const start = performance.now();
        const duration = 640;
        let frame = 0;
        const step = (now: number) => {
          if (this.phase !== 'scramble') return;
          const progress = Math.min(1, (now - start) / duration);
          this.titleEl.textContent = buildScrambleFrame('ouGPT Max', progress, ++frame);
          if (progress < 1) {
            this.scrambleRaf = requestAnimationFrame(step);
          } else {
            this.titleEl.textContent = 'ouGPT Max';
          }
        };
        this.scrambleRaf = requestAnimationFrame(step);
      }, 1100),
    );

    this.phaseTimers.push(
      window.setTimeout(() => {
        this.phase = 'max';
        this.applyPhaseVisuals();
      }, 1820),
    );
  }

  private applyPhaseVisuals(): void {
    if (!this.lastState) return;
    const { settings, cachedVariantIds, subscription, hardware } = this.lastState;
    const proPref = getPreferredVariantIdForProfile('pro', settings);
    const proResolved = resolveVariantForProfile('pro', hardware.hasShaderF16, proPref, hardware.deviceKind);
    const proInstalled = proResolved.enabled && cachedVariantIds.has(proResolved.variant.id);
    const infUnlocked = subscription.plan === 'infinity';

    const status = computeFusionStatus({
      profile: settings.selectedProfile,
      reasoning: settings.reasoningLevel,
      proInstalled,
      infinityUnlocked: infUnlocked,
      phase: this.phase,
    });

    this.bodyEl.dataset.phase = this.phase;
    this.popover.classList.toggle('is-max', this.phase === 'max');
    this.popover.classList.toggle('is-animating', this.phase === 'sync' || this.phase === 'merge' || this.phase === 'scramble');
    this.triggerBtn.classList.toggle('is-max', status.canTriggerFusion);
    this.triggerLabel.textContent = status.pillText;

    if (this.phase !== 'scramble') {
      this.titleEl.textContent = status.title;
    }
    this.subtitleEl.textContent = status.subtitle;
    this.footerEl.textContent = status.footer;

    this.modelCheckEl.hidden = !status.isTopConnected;
    this.reasonCheckEl.hidden = !status.isBottomConnected;
    this.topTube.classList.toggle('is-lit', status.isTopConnected);
    this.bottomTube.classList.toggle('is-lit', status.isBottomConnected);
    this.mergeNode.classList.toggle('is-partial', status.isTopConnected !== status.isBottomConnected);
    this.mergeNode.classList.toggle('is-full', status.isTopConnected && status.isBottomConnected);
  }

  private renderModelAction(state: AppState): void {
    const profileId = state.settings.selectedProfile;
    const preferred = getPreferredVariantIdForProfile(profileId, state.settings);
    const resolved = resolveVariantForProfile(
      profileId,
      state.hardware.hasShaderF16,
      preferred,
      state.hardware.deviceKind,
    );
    const { variant, enabled, disabledReason } = resolved;
    const isCached = state.cachedVariantIds.has(variant.id);
    const dl = state.modelDownloads[variant.id];
    const dlStatus = dl?.status ?? 'idle';

    if (!state.hardware.hasWebGPU) {
      this.modelHintEl.hidden = false;
      this.modelHintEl.textContent = 'WebGPU не обнаружен';
    } else if (state.hardware.webgpuUnsupportedReason) {
      this.modelHintEl.hidden = false;
      this.modelHintEl.textContent = state.hardware.webgpuUnsupportedReason;
    } else if (!enabled && disabledReason) {
      this.modelHintEl.hidden = false;
      this.modelHintEl.textContent = disabledReason;
    } else {
      this.modelHintEl.hidden = true;
    }

    const actionKey = `${variant.id}|${enabled ? 1 : 0}|${isCached ? 1 : 0}|${dlStatus}|${state.online ? 1 : 0}|${state.hardware.hasWebGPU ? 1 : 0}`;
    if (actionKey === this.lastActionKey) {
      if (dlStatus === 'downloading' && dl) {
        const pct = Math.max(0, Math.min(100, Math.round(dl.progress)));
        const fill = this.modelActionHost.querySelector<HTMLElement>('.fusion-dl-fill');
        const pctEl = this.modelActionHost.querySelector<HTMLElement>('.fusion-dl-pct');
        if (fill) fill.style.width = `${pct}%`;
        if (pctEl) pctEl.textContent = `${pct}%`;
      }
      return;
    }
    this.lastActionKey = actionKey;

    if (dlStatus === 'downloading' && dl) {
      const pct = Math.max(0, Math.min(100, Math.round(dl.progress)));
      this.modelActionHost.innerHTML = `
        <div class="fusion-dl-bar" title="${escapeHtml(dl.text || 'Загрузка…')}">
          <div class="fusion-dl-track"><div class="fusion-dl-fill" style="width:${pct}%"></div></div>
          <span class="fusion-dl-pct mono">${pct}%</span>
        </div>
      `;
    } else if (dlStatus === 'completing') {
      this.modelActionHost.innerHTML = `
        <div class="fusion-dl-done">
          ${icons.check(12)}
          <span>Готово</span>
        </div>
      `;
    } else if (!isCached && enabled && state.hardware.hasWebGPU) {
      const offlineBlock = !state.online;
      this.modelActionHost.innerHTML = `
        <button type="button" class="fusion-install-btn ${offlineBlock ? 'is-disabled' : ''}" data-fusion-install="${profileId}" ${offlineBlock ? 'disabled title="Нужен интернет для скачивания"' : `title="Скачать ${escapeHtml(variant.optionLabel)} (${formatBytes(variant.weightsBytes)})"`}>
          ${icons.download(12)}
          <span>Установить</span>
        </button>
      `;
    } else {
      // Installed model has clean empty space next to its name
      this.modelActionHost.innerHTML = '';
    }
  }

  render(state: AppState): void {
    this.lastState = state;
    const { settings, hardware, subscription, cachedVariantIds } = state;

    const modelIdx = Math.max(0, PROFILE_ORDER.indexOf(settings.selectedProfile));
    const reasonIdx = Math.max(0, REASONING_ORDER.indexOf(settings.reasoningLevel));
    const modelPct = PROFILE_PCT[modelIdx];
    const reasonPct = REASON_PCT[reasonIdx];

    this.modelFill.style.width = `${modelPct}%`;
    this.modelThumb.style.left = `${modelPct}%`;
    this.modelTrack.setAttribute('aria-valuenow', String(modelIdx));
    this.modelTrack.setAttribute('aria-valuetext', PROFILE_DISPLAY[settings.selectedProfile]);

    this.reasonFill.style.width = `${reasonPct}%`;
    this.reasonThumb.style.left = `${reasonPct}%`;
    this.reasonTrack.setAttribute('aria-valuenow', String(reasonIdx));
    this.reasonTrack.setAttribute('aria-valuetext', REASONING_DISPLAY[settings.reasoningLevel]);

    const pref = getPreferredVariantIdForProfile(settings.selectedProfile, settings);
    const activeVariant = resolveVariantForProfile(
      settings.selectedProfile,
      hardware.hasShaderF16,
      pref,
      hardware.deviceKind,
    ).variant;
    this.modelValueEl.textContent = activeVariant.displayName;
    this.reasonValueEl.textContent = REASONING_DISPLAY[settings.reasoningLevel];

    this.modelStops.forEach((dot, i) => {
      const pId = PROFILE_ORDER[i];
      const pRes = resolveVariantForProfile(
        pId,
        hardware.hasShaderF16,
        getPreferredVariantIdForProfile(pId, settings),
        hardware.deviceKind,
      );
      dot.classList.toggle('is-active', i <= modelIdx);
      dot.classList.toggle('is-current', i === modelIdx);
      dot.classList.toggle('is-disabled', !hardware.hasWebGPU || !pRes.enabled);
    });

    const infUnlocked = subscription.plan === 'infinity';
    this.reasonStops.forEach((dot, i) => {
      dot.classList.toggle('is-active', i <= reasonIdx);
      dot.classList.toggle('is-current', i === reasonIdx);
      const isInf = i === 3;
      const lockIcon = dot.querySelector<HTMLElement>('.fusion-dot-lock');
      if (isInf && lockIcon) {
        lockIcon.hidden = infUnlocked;
      }
      dot.classList.toggle('is-locked', isInf && !infUnlocked);
    });

    this.renderModelAction(state);

    const proPref = getPreferredVariantIdForProfile('pro', settings);
    const proRes = resolveVariantForProfile('pro', hardware.hasShaderF16, proPref, hardware.deviceKind);
    const proInstalled = proRes.enabled && cachedVariantIds.has(proRes.variant.id);
    const canFuse = isOuMaxCombo({
      profile: settings.selectedProfile,
      reasoning: settings.reasoningLevel,
      infinityUnlocked: infUnlocked,
      proInstalled,
    });

    if (canFuse && !this.lastCanFuse) {
      if (this.open && !this.editingSplit) {
        this.runFusionAnimation();
      } else {
        this.phase = 'max';
      }
    } else if (!canFuse && (this.lastCanFuse || this.phase !== 'idle')) {
      this.clearAnimationTimers();
      this.phase = 'idle';
      this.editingSplit = false;
    } else if (canFuse && !this.open && this.phase === 'idle' && !this.editingSplit) {
      this.phase = 'max';
    }
    this.lastCanFuse = canFuse;

    this.applyPhaseVisuals();
  }

  destroy(): void {
    this.clearAnimationTimers();
    this.hideLockHint();
  }
}
