import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import { Marked } from 'marked';
import {
  buildCodeFilename,
  getExtensionForLanguage,
  isPreviewableLanguage,
  normalizeLanguage,
} from './code-utils';
import { escapeHtml } from './format';

const ICON_COPY_SVG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.2"/><path d="M5 15H4.5A2.5 2.5 0 0 1 2 12.5v-8A2.5 2.5 0 0 1 4.5 2h8A2.5 2.5 0 0 1 15 4.5V5"/></svg>';
const ICON_DOWNLOAD_SVG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v1.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V17"/></svg>';
const ICON_PREVIEW_SVG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>';

function highlightCode(rawCode: string, rawLang?: string): { html: string; langLabel: string; normLang: string } {
  const normLang = normalizeLanguage(rawLang);
  let highlighted = '';
  let langLabel = normLang === 'txt' ? 'text' : normLang;

  if (normLang && normLang !== 'txt' && hljs.getLanguage(normLang)) {
    try {
      highlighted = hljs.highlight(rawCode, { language: normLang, ignoreIllegals: true }).value;
    } catch {
      highlighted = escapeHtml(rawCode);
    }
  } else if (rawCode.length > 0 && rawCode.length < 25000 && !rawLang) {
    try {
      const auto = hljs.highlightAuto(rawCode);
      highlighted = auto.value;
      if (auto.language && auto.relevance > 4) {
        langLabel = auto.language;
      }
    } catch {
      highlighted = escapeHtml(rawCode);
    }
  } else {
    highlighted = escapeHtml(rawCode);
  }

  return { html: highlighted, langLabel, normLang: langLabel === 'text' ? 'txt' : normLang };
}

function createMarkdownInstance(allowDesktopPreview: boolean): Marked {
  let codeBlockIdx = 0;
  const instance = new Marked({
    gfm: true,
    breaks: true,
  });

  instance.use({
    renderer: {
      html({ text }) {
        return escapeHtml(text);
      },
      code({ text, lang }) {
        codeBlockIdx++;
        const { html, langLabel, normLang } = highlightCode(text, lang);
        const ext = getExtensionForLanguage(normLang !== 'txt' ? normLang : langLabel);
        const filename = buildCodeFilename(normLang !== 'txt' ? normLang : langLabel, codeBlockIdx);
        const canPreview = allowDesktopPreview && isPreviewableLanguage(normLang !== 'txt' ? normLang : langLabel);
        const encodedRaw = encodeURIComponent(text);

        const previewBtn = canPreview
          ? `<button type="button" class="code-action-btn" data-code-action="preview" data-lang="${escapeHtml(normLang)}" data-code="${encodedRaw}" title="Открыть предпросмотр">${ICON_PREVIEW_SVG}<span>Предпросмотр</span></button>`
          : '';

        return `
<div class="code-card" data-lang="${escapeHtml(normLang)}" data-ext="${escapeHtml(ext)}">
  <div class="code-card-header">
    <span class="code-lang-badge">${escapeHtml(langLabel)}</span>
    <div class="code-card-actions">
      ${previewBtn}
      <button type="button" class="code-action-btn" data-code-action="download" data-filename="${escapeHtml(filename)}" data-code="${encodedRaw}" title="Скачать ${escapeHtml(filename)}">${ICON_DOWNLOAD_SVG}<span>Скачать</span></button>
      <button type="button" class="code-action-btn" data-code-action="copy" data-code="${encodedRaw}" title="Копировать код">${ICON_COPY_SVG}<span>Копировать</span></button>
    </div>
  </div>
  <pre><code class="hljs language-${escapeHtml(langLabel)}">${html}</code></pre>
</div>`;
      },
      link({ href, title, tokens }) {
        const label = this.parser.parseInline(tokens);
        const safeHref = href && /^(https?:|mailto:|#)/i.test(href.trim()) ? href.trim() : '#';
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${label}</a>`;
      },
      table(token) {
        const headerCells = token.header
          .map((cell) => `<th${cell.align ? ` style="text-align:${cell.align}"` : ''}>${this.parser.parseInline(cell.tokens)}</th>`)
          .join('');
        const bodyRows = token.rows
          .map(
            (row) =>
              `<tr>${row.map((cell) => `<td${cell.align ? ` style="text-align:${cell.align}"` : ''}>${this.parser.parseInline(cell.tokens)}</td>`).join('')}</tr>`,
          )
          .join('');
        return `<div class="md-table-wrap"><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
      },
    },
  });

  return instance;
}

export function renderMarkdownSafe(markdown: string, options?: { allowDesktopPreview?: boolean }): string {
  if (!markdown) return '';
  const allowPreview = options?.allowDesktopPreview ?? true;
  const markedInstance = createMarkdownInstance(allowPreview);
  const rawHtml = markedInstance.parse(markdown) as string;

  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true, svg: true, svgFilters: false },
    ADD_ATTR: [
      'target',
      'rel',
      'data-code-action',
      'data-code',
      'data-filename',
      'data-lang',
      'data-ext',
    ],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'srcdoc'],
  });
}
