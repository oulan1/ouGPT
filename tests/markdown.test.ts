// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdownSafe } from '../src/core/markdown';

describe('markdown + DOMPurify sanitization', () => {
  it('strips dangerous scripts, iframes, and inline event handlers', () => {
    const dirty = [
      '# Заголовок',
      '<script>alert("xss")</script>',
      '<img src="x" onerror="alert(1)" />',
      '<iframe src="https://evil.test"></iframe>',
      '[bad](javascript:alert(2))',
      '[good](https://oulan1.github.io/ouGPT/)',
    ].join('\n\n');

    const clean = renderMarkdownSafe(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('<h1>Заголовок</h1>');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('https://oulan1.github.io/ouGPT/');
  });

  it('renders code cards with Copy, Download, and desktop-only Preview buttons', () => {
    const md = '```html\n<div>Hello</div>\n```';
    const desktop = renderMarkdownSafe(md, { allowDesktopPreview: true });
    expect(desktop).toContain('data-code-action="copy"');
    expect(desktop).toContain('data-code-action="download"');
    expect(desktop).toContain('data-filename="ougpt-code-1.html"');
    expect(desktop).toContain('data-code-action="preview"');

    const mobile = renderMarkdownSafe(md, { allowDesktopPreview: false });
    expect(mobile).toContain('data-code-action="copy"');
    expect(mobile).toContain('data-code-action="download"');
    expect(mobile).not.toContain('data-code-action="preview"');
  });

  it('renders GFM tables inside responsive wrapper', () => {
    const md = '| Модель | VRAM |\n|---|---|\n| ouGPT 1 | 3.43 GiB |';
    const html = renderMarkdownSafe(md);
    expect(html).toContain('md-table-wrap');
    expect(html).toContain('ouGPT 1');
  });
});
