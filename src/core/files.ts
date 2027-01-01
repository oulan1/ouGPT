import { MAX_IMAGE_FILE_BYTES, MAX_TEXT_FILE_BYTES } from '../config/models';
import type { Attachment } from '../types';
import { createId, formatBytes } from './format';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'jsonc', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env',
  'csv', 'tsv', 'log', 'sql', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx',
  'html', 'htm', 'css', 'scss', 'sass', 'less', 'svg',
  'py', 'pyw', 'cs', 'cpp', 'cc', 'cxx', 'hpp', 'c', 'h', 'java', 'kt', 'swift',
  'go', 'rs', 'php', 'rb', 'lua', 'r', 'dart', 'scala', 'ex', 'exs', 'erl', 'hs',
  'vue', 'svelte', 'zig', 'nim', 'glsl', 'wgsl', 'hlsl', 'tex', 'diff', 'patch',
]);

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export const FILE_ACCEPT_ATTR =
  'image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.md,.json,.csv,.xml,.yaml,.yml,.toml,.log,.sql,.sh,.ps1,.js,.mjs,.jsx,.ts,.tsx,.py,.cs,.cpp,.c,.h,.hpp,.java,.kt,.go,.rs,.php,.rb,.html,.css,.scss,.svg,.vue,.svelte';

const MAX_EXTRACTED_CHARS = 24000;

function getFileExt(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop()! : '';
}

async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  // Configure worker bundled by Vite so PDF extraction works completely offline
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;
  const maxPages = Math.min(doc.numPages, 40);
  const chunks: string[] = [];
  let totalChars = 0;

  for (let p = 1; p <= maxPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (pageText) {
      chunks.push(`[Стр. ${p}]\n${pageText}`);
      totalChars += pageText.length;
    }
    if (totalChars >= MAX_EXTRACTED_CHARS) break;
  }

  await doc.destroy();
  const text = chunks.join('\n\n');
  if (!text) return '[PDF не содержит извлекаемого текстового слоя]';
  return text.length > MAX_EXTRACTED_CHARS
    ? `${text.slice(0, MAX_EXTRACTED_CHARS)}\n…[текст PDF обрезан]`
    : text;
}

export async function processUploadedFile(file: File): Promise<Attachment> {
  const ext = getFileExt(file.name);
  const isImage = IMAGE_TYPES.has(file.type) || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext);

  if (isImage) {
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      throw new Error(`Изображение слишком большое (${formatBytes(file.size)}). Максимум: ${formatBytes(MAX_IMAGE_FILE_BYTES)}.`);
    }
    const previewUrl = URL.createObjectURL(file);
    return {
      id: createId('att'),
      name: file.name,
      mimeType: file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
      size: file.size,
      kind: 'image',
      imageBlob: file,
      imagePreviewUrl: previewUrl,
    };
  }

  if (file.size > MAX_TEXT_FILE_BYTES) {
    throw new Error(`Файл слишком большой (${formatBytes(file.size)}). Максимум: ${formatBytes(MAX_TEXT_FILE_BYTES)}.`);
  }

  if (ext === 'pdf' || file.type === 'application/pdf') {
    const text = await extractPdfText(file);
    return {
      id: createId('att'),
      name: file.name,
      mimeType: 'application/pdf',
      size: file.size,
      kind: 'text',
      extractedText: text,
    };
  }

  if (TEXT_EXTENSIONS.has(ext) || file.type.startsWith('text/') || file.type === 'application/json') {
    let text = await file.text();
    if (text.length > MAX_EXTRACTED_CHARS) {
      text = `${text.slice(0, MAX_EXTRACTED_CHARS)}\n…[файл обрезан для окна контекста]`;
    }
    return {
      id: createId('att'),
      name: file.name,
      mimeType: file.type || 'text/plain',
      size: file.size,
      kind: 'text',
      extractedText: text,
    };
  }

  throw new Error(`Формат файла «${file.name}» не поддерживается.`);
}

export function formatAttachmentsForPrompt(attachments: Attachment[]): string {
  const parts: string[] = [];
  for (const att of attachments) {
    if (att.kind === 'text' && att.extractedText) {
      parts.push(`--- Файл: ${att.name} ---\n${att.extractedText}\n--- Конец файла ---`);
    } else if (att.kind === 'image' && att.visionDescription) {
      parts.push(`--- Описание изображения «${att.name}» (ouGPT Vision 1) ---\n${att.visionDescription}\n--- Конец описания ---`);
    }
  }
  return parts.join('\n\n');
}
