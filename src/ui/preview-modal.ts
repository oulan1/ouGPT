import { buildSandboxPreviewDoc } from '../core/code-utils';
import { openModal } from './modal';

export function openCodePreviewModal(code: string, lang: string): void {
  const handle = openModal({
    title: `Предпросмотр (${lang.toUpperCase()})`,
    subtitle: 'Изолированная песочница (sandbox без доступа к данным приложения)',
    size: 'xl',
    className: 'preview-modal-overlay',
  });

  const iframe = document.createElement('iframe');
  iframe.className = 'code-preview-iframe';
  // Strictly isolated: allow scripts only, NEVER allow-same-origin.
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  iframe.srcdoc = buildSandboxPreviewDoc(code, lang);
  handle.body.appendChild(iframe);
}

export function openImageLightbox(url: string, prompt: string, filename: string): void {
  const handle = openModal({
    title: 'ouGPT Image 1',
    subtitle: prompt,
    size: 'lg',
  });
  const wrap = document.createElement('div');
  wrap.className = 'lightbox-wrap';
  const img = document.createElement('img');
  img.src = url;
  img.alt = prompt;
  img.className = 'lightbox-img';
  const dlBtn = document.createElement('a');
  dlBtn.href = url;
  dlBtn.download = filename;
  dlBtn.className = 'btn btn--primary';
  dlBtn.textContent = 'Скачать PNG';
  wrap.appendChild(img);
  wrap.appendChild(dlBtn);
  handle.body.appendChild(wrap);
}
