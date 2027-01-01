const EXT_MAP: Record<string, string> = {
  html: 'html',
  htm: 'html',
  xhtml: 'html',
  svg: 'svg',
  xml: 'xml',
  css: 'css',
  scss: 'scss',
  sass: 'sass',
  less: 'less',
  js: 'js',
  javascript: 'js',
  mjs: 'mjs',
  cjs: 'cjs',
  jsx: 'jsx',
  ts: 'ts',
  typescript: 'ts',
  mts: 'mts',
  tsx: 'tsx',
  json: 'json',
  jsonc: 'jsonc',
  yaml: 'yml',
  yml: 'yml',
  toml: 'toml',
  ini: 'ini',
  env: 'env',
  py: 'py',
  python: 'py',
  cs: 'cs',
  csharp: 'cs',
  'c#': 'cs',
  cpp: 'cpp',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'hpp',
  c: 'c',
  h: 'h',
  java: 'java',
  kt: 'kt',
  kotlin: 'kt',
  swift: 'swift',
  go: 'go',
  golang: 'go',
  rs: 'rs',
  rust: 'rs',
  php: 'php',
  rb: 'rb',
  ruby: 'rb',
  lua: 'lua',
  r: 'r',
  sql: 'sql',
  postgresql: 'sql',
  postgres: 'sql',
  mysql: 'sql',
  sqlite: 'sql',
  sh: 'sh',
  bash: 'sh',
  shell: 'sh',
  zsh: 'sh',
  fish: 'fish',
  ps1: 'ps1',
  powershell: 'ps1',
  bat: 'bat',
  cmd: 'cmd',
  md: 'md',
  markdown: 'md',
  txt: 'txt',
  text: 'txt',
  plaintext: 'txt',
  csv: 'csv',
  tsv: 'tsv',
  dockerfile: 'dockerfile',
  docker: 'dockerfile',
  makefile: 'mk',
  graphql: 'graphql',
  gql: 'graphql',
  proto: 'proto',
  protobuf: 'proto',
  dart: 'dart',
  scala: 'scala',
  elixir: 'ex',
  erlang: 'erl',
  haskell: 'hs',
  vue: 'vue',
  svelte: 'svelte',
  zig: 'zig',
  nim: 'nim',
  asm: 'asm',
  nasm: 'asm',
  glsl: 'glsl',
  wgsl: 'wgsl',
  hlsl: 'hlsl',
  latex: 'tex',
  tex: 'tex',
  diff: 'diff',
  patch: 'patch',
};

const PREVIEW_LANGS = new Set(['html', 'htm', 'svg', 'css', 'js', 'javascript', 'jsx']);

export function normalizeLanguage(lang?: string | null): string {
  if (!lang) return 'txt';
  return lang.trim().toLowerCase().split(/\s+/)[0] || 'txt';
}

export function getExtensionForLanguage(lang?: string | null): string {
  const norm = normalizeLanguage(lang);
  return EXT_MAP[norm] || 'txt';
}

export function buildCodeFilename(lang?: string | null, index = 1): string {
  const norm = normalizeLanguage(lang);
  if (norm === 'dockerfile') return 'Dockerfile';
  if (norm === 'makefile') return 'Makefile';
  const ext = getExtensionForLanguage(norm);
  return `ougpt-code-${index}.${ext}`;
}

export function isPreviewableLanguage(lang?: string | null): boolean {
  return PREVIEW_LANGS.has(normalizeLanguage(lang));
}

export function buildSandboxPreviewDoc(code: string, lang?: string | null): string {
  const norm = normalizeLanguage(lang);
  if (norm === 'html' || norm === 'htm') {
    return code;
  }
  if (norm === 'svg') {
    return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  html, body { margin: 0; height: 100%; background: #0c0a14; display: grid; place-items: center; overflow: auto; }
  svg { max-width: 96vw; max-height: 96vh; height: auto; }
</style>
</head>
<body>${code}</body>
</html>`;
  }
  if (norm === 'css') {
    return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; min-height: 100vh; font-family: system-ui, sans-serif; padding: 24px; background: #0c0a14; color: #f5f3ff; }
  ${code}
</style>
</head>
<body>
  <div class="preview-card">
    <h1>Демо CSS</h1>
    <p>Интерактивный предпросмотр стилей из ouGPT.</p>
    <button type="button">Кнопка</button>
  </div>
</body>
</html>`;
  }
  // JS preview with safe console capture inside isolated iframe
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 20px; background: #0c0a14; color: #ede9fe; font-family: ui-monospace, monospace; font-size: 13px; }
  #out { white-space: pre-wrap; line-height: 1.55; }
  .err { color: #fda4af; }
</style>
</head>
<body>
<div id="out"></div>
<script>
(function(){
  const out = document.getElementById('out');
  const write = (cls, args) => {
    const line = document.createElement('div');
    if (cls) line.className = cls;
    line.textContent = args.map(a => {
      if (typeof a === 'object') { try { return JSON.stringify(a, null, 2); } catch { return String(a); } }
      return String(a);
    }).join(' ');
    out.appendChild(line);
  };
  console.log = (...a) => write('', a);
  console.info = (...a) => write('', a);
  console.warn = (...a) => write('', a);
  console.error = (...a) => write('err', a);
  window.addEventListener('error', (e) => write('err', [e.message || e.error]));
})();
</script>
<script>
${code.replace(/<\/script>/gi, '<\\/script>')}
</script>
</body>
</html>`;
}
