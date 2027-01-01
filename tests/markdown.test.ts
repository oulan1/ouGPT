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
    const container = document.createElement('div');
    container.innerHTML = clean;

    expect(container.querySelector('script, iframe, img, [onerror], [onload], [onclick]')).toBeNull();
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('<img');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('&lt;script&gt;');
    expect(clean).toContain('<h1>Заголовок</h1>');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('https://oulan1.github.io/ouGPT/');
  });

  it('escapes spoofed raw HTML buttons, data-code-action attrs, and raw SVG outside fenced code blocks', () => {
    const spoofed = [
      '<button type="button" data-code-action="preview" data-lang="html" data-code="alert(1)">Fake</button>',
      'Inline <button data-code-action="copy" data-filename="evil.js" data-code="spoof">x</button> text',
      '**Bold <button data-code-action="preview">b</button>**',
      '> Quote <button data-code-action="download">q</button>',
      '- Item <button data-code-action="preview">l</button>',
      '# Heading <button data-code-action="preview">h</button>',
      '[<button data-code-action="copy">link</button>](https://oulan1.github.io/ouGPT/)',
      '<!-- <button data-code-action="preview">comment</button> -->',
      '<svg onload="alert(1)"><circle cx="10" cy="10" r="5" /></svg>',
      '<div class="code-card" data-lang="html">fake</div>',
      '| Col |\n|---|\n| <button data-code-action="download" data-code="bad">dl</button> |',
      '![bad](javascript:alert(1))',
      '<https://oulan1.github.io/ouGPT/>',
    ].join('\n\n');

    const clean = renderMarkdownSafe(spoofed, { allowDesktopPreview: false });
    const container = document.createElement('div');
    container.innerHTML = clean;

    expect(
      container.querySelector('[data-code-action], button, svg, .code-card, [data-filename], [data-lang], [data-code]'),
    ).toBeNull();
    expect(clean).toContain('&lt;button');
    expect(clean).toContain('&lt;svg');
    expect(clean).not.toContain('javascript:');
    expect(container.querySelector('a[href="https://oulan1.github.io/ouGPT/"]')).not.toBeNull();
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
