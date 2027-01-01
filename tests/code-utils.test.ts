import { describe, expect, it } from 'vitest';
import {
  buildCodeFilename,
  buildSandboxPreviewDoc,
  getExtensionForLanguage,
  isPreviewableLanguage,
} from '../src/core/code-utils';

describe('code-utils', () => {
  it('maps programming languages to proper file extensions', () => {
    expect(getExtensionForLanguage('python')).toBe('py');
    expect(getExtensionForLanguage('csharp')).toBe('cs');
    expect(getExtensionForLanguage('c++')).toBe('cpp');
    expect(getExtensionForLanguage('TypeScript')).toBe('ts');
    expect(getExtensionForLanguage('javascript')).toBe('js');
    expect(getExtensionForLanguage('postgresql')).toBe('sql');
    expect(getExtensionForLanguage('bash')).toBe('sh');
    expect(getExtensionForLanguage('html')).toBe('html');
    expect(getExtensionForLanguage('json')).toBe('json');
    expect(getExtensionForLanguage('unknown_lang')).toBe('txt');
    expect(getExtensionForLanguage('')).toBe('txt');
  });

  it('builds safe code filenames including Dockerfile/Makefile', () => {
    expect(buildCodeFilename('py', 2)).toBe('ougpt-code-2.py');
    expect(buildCodeFilename('dockerfile', 1)).toBe('Dockerfile');
    expect(buildCodeFilename('makefile', 1)).toBe('Makefile');
  });

  it('detects previewable web languages correctly', () => {
    expect(isPreviewableLanguage('html')).toBe(true);
    expect(isPreviewableLanguage('svg')).toBe(true);
    expect(isPreviewableLanguage('css')).toBe(true);
    expect(isPreviewableLanguage('js')).toBe(true);
    expect(isPreviewableLanguage('python')).toBe(false);
    expect(isPreviewableLanguage('cpp')).toBe(false);
  });

  it('wraps SVG/CSS/JS preview docs safely and escapes closing script tags', () => {
    const htmlDoc = buildSandboxPreviewDoc('<h1>Hi</h1>', 'html');
    expect(htmlDoc).toBe('<h1>Hi</h1>');

    const svgDoc = buildSandboxPreviewDoc('<svg></svg>', 'svg');
    expect(svgDoc).toContain('<svg></svg>');

    const jsDoc = buildSandboxPreviewDoc('console.log("</script>")', 'js');
    expect(jsDoc).toContain('<\\/script>');
    expect(jsDoc).not.toContain('console.log("</script>")');
  });
});
