import { escapeHtml, formatDuration } from '../core/format';
import type { GeneratedMedia } from '../types';
import { icons } from './icons';

function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function createAudioPlayerElement(media: GeneratedMedia): HTMLElement {
  const url = media.url ?? URL.createObjectURL(media.blob);
  media.url = url;

  const wrap = document.createElement('div');
  wrap.className = 'audio-player-card';

  const bars = Array.from({ length: 34 }, (_, i) => {
    const h = 24 + Math.abs(Math.sin(i * 0.65) * 48 + Math.cos(i * 1.3) * 20);
    return `<span class="wave-bar" style="height:${Math.min(100, Math.round(h))}%"></span>`;
  }).join('');

  const metaParts: string[] = [media.engineLabel];
  if (media.bpm) metaParts.push(`${media.bpm} BPM`);
  if (media.durationSec) metaParts.push(formatDuration(media.durationSec));

  wrap.innerHTML = `
    <audio preload="metadata" src="${escapeHtml(url)}"></audio>
    <div class="audio-player-row">
      <button type="button" class="audio-play-btn" aria-label="Воспроизвести">${icons.play(16)}</button>
      <div class="audio-player-main">
        <div class="audio-meta">
          <span class="audio-title">${escapeHtml(media.prompt || 'Инструментальный трек')}</span>
          <span class="audio-badges">${escapeHtml(metaParts.join(' · '))}</span>
        </div>
        <div class="audio-wave" role="slider" aria-label="Позиция воспроизведения" tabindex="0">
          ${bars}
        </div>
      </div>
      <span class="audio-time">0:00 / ${escapeHtml(formatDuration(media.durationSec ?? 0))}</span>
      <button type="button" class="icon-btn audio-dl-btn" title="Скачать WAV">${icons.download(16)}</button>
    </div>
  `;

  const audio = wrap.querySelector('audio') as HTMLAudioElement;
  const playBtn = wrap.querySelector('.audio-play-btn') as HTMLButtonElement;
  const timeEl = wrap.querySelector('.audio-time') as HTMLElement;
  const waveEl = wrap.querySelector('.audio-wave') as HTMLElement;
  const barEls = Array.from(waveEl.querySelectorAll('.wave-bar'));

  const syncBars = () => {
    const dur = audio.duration || media.durationSec || 1;
    const ratio = Math.min(1, Math.max(0, audio.currentTime / dur));
    const activeCount = Math.round(ratio * barEls.length);
    barEls.forEach((b, i) => b.classList.toggle('is-active', i < activeCount));
    timeEl.textContent = `${formatDuration(audio.currentTime)} / ${formatDuration(dur)}`;
  };

  playBtn.addEventListener('click', () => {
    if (audio.paused) {
      audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  });

  audio.addEventListener('play', () => {
    playBtn.innerHTML = icons.pause(16);
    wrap.classList.add('is-playing');
  });
  audio.addEventListener('pause', () => {
    playBtn.innerHTML = icons.play(16);
    wrap.classList.remove('is-playing');
  });
  audio.addEventListener('ended', () => {
    playBtn.innerHTML = icons.play(16);
    wrap.classList.remove('is-playing');
    syncBars();
  });
  audio.addEventListener('timeupdate', syncBars);
  audio.addEventListener('loadedmetadata', syncBars);

  waveEl.addEventListener('click', (e) => {
    const rect = waveEl.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const dur = audio.duration || media.durationSec || 0;
    if (dur > 0) {
      audio.currentTime = dur * frac;
      syncBars();
    }
  });

  wrap.querySelector('.audio-dl-btn')?.addEventListener('click', () => {
    triggerDownload(url, media.filename);
  });

  return wrap;
}
