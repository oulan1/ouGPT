# ouGPT — ouForge

Автономный локальный WebGPU AI-чат-комбайн от студии **ouForge**. Работает полностью в браузере (100% client-side, без бэкенда и API-ключей) и устанавливается как **PWA** с поддержкой офлайн-режима.

**Демо:** https://oulan1.github.io/ouGPT/

## Возможности
- **Текстовые профили (`@mlc-ai/web-llm@0.2.89`, `cacheBackend: "cache"`):**
  - `ouGPT 1 Mini` — компактная модель для смартфонов (`shader-f16`)
  - `ouGPT 1` — сбалансированная модель с нативным `<think>` и автоматическим фолбэком `q4f32_1` без `shader-f16`
  - `ouGPT 1 Pro` — флагман для ПК с дискретной GPU (`shader-f16`)
- **Инструменты (`+`):**
  - **Загрузить файлы** — изображения (`ouGPT Vision 1`) и документы/код (`.pdf` через `pdfjs-dist`, `.txt`, `.md`, `.json`, исходный код)
  - **Поиск в сети** — открытые CORS-источники (Wikipedia RU/EN, Wikidata, Open-Meteo, HN Algolia; DuckDuckGo Instant Answer только как последний резервный источник)
  - **Создание изображений** — `ouGPT Image 1` (1-шаговая локальная генерация 512×512 через `onnxruntime-web` WebGPU с автопереводом RU→EN)
  - **Создание музыки** — инструментал без слов: встроенный композитор `ouGPT 1` (Web Audio API, 0 MiB) и нейросеть `ouGPT Music 1` (`.wav`)
- **Уровни размышления:** `Выкл`, `Средний`, `Высокий`, `Infinity` (подписка по `Device ID`).
- **VRAM Swap Manager:** автоматическая выгрузка LLM при запуске тяжёлых модулей в выделенных Web Worker и восстановление из кэша.
- **Markdown и код:** `marked` + `DOMPurify` + `highlight.js`, кнопки «Копировать», «Скачать» и изолированный «Предпросмотр» (`sandbox="allow-scripts"` без `allow-same-origin`).
- **PWA / офлайн:** единый Service Worker без COOP/COEP (`crossOriginIsolated = false`), реактивный контроль сети (`online` / `offline`).
- **Хранение:** чистая база IndexedDB (`ougpt_db`), поддержка анимированных GIF-аватаров, раздельное управление кэшем («Очистить весь кэш» сохраняет чаты/профиль/подписку; «Сбросить всё» выполняет полный сброс).

## Разработка
```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
```

Деплой на GitHub Pages настроен через `.github/workflows/deploy.yml`.
