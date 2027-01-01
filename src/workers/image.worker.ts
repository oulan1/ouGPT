/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/webgpu';
import { getImageSpec } from '../config/models';
import { ClipBpeTokenizer } from '../core/clip-bpe';

export type ImageWorkerRequest = {
  type: 'generate';
  prompt: string;
  imageModelId?: string;
  seed?: number;
};

export type ImageWorkerResponse =
  | { type: 'progress'; progress: number; status: string }
  | { type: 'result'; width: number; height: number; rgba: ArrayBuffer }
  | { type: 'error'; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

// Single-threaded WASM orchestration: required when crossOriginIsolated === false (no COOP/COEP).
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;

function post(msg: ImageWorkerResponse, transfer: Transferable[] = []): void {
  ctx.postMessage(msg, transfer);
}

async function fetchCachedArrayBuffer(
  cache: Cache,
  url: string,
  label: string,
  onBytes: (loaded: number, total: number) => void,
): Promise<ArrayBuffer> {
  const existing = await cache.match(url);
  if (existing && existing.ok) {
    const buf = await existing.arrayBuffer();
    onBytes(buf.byteLength, buf.byteLength);
    return buf;
  }

  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`Не удалось скачать ${label} (HTTP ${res.status})`);
  }

  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onBytes(loaded, total || loaded);
    }
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const ch of chunks) {
    combined.set(ch, offset);
    offset += ch.byteLength;
  }

  // Persist into dedicated Cache API bucket without duplicating the buffer via .slice().
  try {
    await cache.put(
      url,
      new Response(combined, {
        status: 200,
        headers: {
          'Content-Type': res.headers.get('content-type') || 'application/octet-stream',
          'Content-Length': String(combined.byteLength),
        },
      }),
    );
  } catch {
    // Quota errors shouldn't block current generation
  }

  return combined.buffer;
}

function createSeededRandn(seed: number, length: number, sigma: number): Float32Array {
  // Mulberry32 PRNG + Box-Muller transform for reproducible normal latents.
  let state = seed >>> 0;
  const nextUniform = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 2) {
    const u1 = Math.max(1e-7, nextUniform());
    const u2 = nextUniform();
    const r = Math.sqrt(-2 * Math.log(u1)) * sigma;
    const theta = 2 * Math.PI * u2;
    out[i] = r * Math.cos(theta);
    if (i + 1 < length) {
      out[i + 1] = r * Math.sin(theta);
    }
  }
  return out;
}

function buildInputIdsTensor(
  session: ort.InferenceSession,
  inputName: string,
  ids: BigInt64Array,
): ort.Tensor {
  const meta = session.inputMetadata?.find((m) => m.name === inputName);
  const dtype = meta && 'type' in meta ? meta.type : 'int64';
  if (dtype === 'int32') {
    const i32 = new Int32Array(ids.length);
    for (let i = 0; i < ids.length; i++) i32[i] = Number(ids[i]);
    return new ort.Tensor('int32', i32, [1, ids.length]);
  }
  return new ort.Tensor('int64', ids, [1, ids.length]);
}

function buildTimestepTensor(session: ort.InferenceSession, inputName: string, timestep: number): ort.Tensor {
  const meta = session.inputMetadata?.find((m) => m.name === inputName);
  const dtype = meta && 'type' in meta ? meta.type : 'float32';
  if (dtype === 'int64') {
    return new ort.Tensor('int64', new BigInt64Array([BigInt(timestep)]), [1]);
  }
  if (dtype === 'int32') {
    return new ort.Tensor('int32', new Int32Array([timestep]), [1]);
  }
  return new ort.Tensor('float32', new Float32Array([timestep]), [1]);
}

async function runGenerate(prompt: string, seed: number, imageModelId?: string): Promise<void> {
  const cfg = getImageSpec(imageModelId);
  const cache = await caches.open(cfg.cacheName);

  const weights = {
    vocab: 0.005,
    merges: 0.005,
    textEncoder: 0.24,
    unet: 0.69,
    vaeDecoder: 0.06,
  };
  let completed = 0;
  const reportDownload = (fileWeight: number, label: string) => (loaded: number, total: number) => {
    const frac = total > 0 ? Math.min(1, loaded / total) : 0;
    const pct = Math.min(82, Math.round((completed + fileWeight * frac) * 82));
    post({ type: 'progress', progress: pct, status: `Загрузка ${cfg.displayName}: ${label}…` });
  };

  const sessionOpts: ort.InferenceSession.SessionOptions = {
    executionProviders: ['webgpu'],
    graphOptimizationLevel: 'all',
  };

  // Stage 1: Tokenizer + CLIP text encoder (released before downloading UNet to minimize peak RAM).
  const vocabBuf = await fetchCachedArrayBuffer(
    cache,
    cfg.files.vocab,
    'словаря',
    reportDownload(weights.vocab, 'словарь'),
  );
  completed += weights.vocab;

  const mergesBuf = await fetchCachedArrayBuffer(
    cache,
    cfg.files.merges,
    'правил токенизатора',
    reportDownload(weights.merges, 'токенизатор'),
  );
  completed += weights.merges;

  const decoder = new TextDecoder();
  const vocabJson = JSON.parse(decoder.decode(vocabBuf)) as Record<string, number>;
  const mergesTxt = decoder.decode(mergesBuf);
  const tokenizer = new ClipBpeTokenizer(vocabJson, mergesTxt);
  const inputIds = tokenizer.encode(prompt);

  let textEncBuf: ArrayBuffer | null = await fetchCachedArrayBuffer(
    cache,
    cfg.files.textEncoder,
    'текстового энкодера',
    reportDownload(weights.textEncoder, 'текстовый энкодер'),
  );
  completed += weights.textEncoder;

  post({ type: 'progress', progress: Math.max(24, Math.round(completed * 82)), status: 'Подготовка кодировщика…' });
  const textSession = await ort.InferenceSession.create(new Uint8Array(textEncBuf), sessionOpts);
  textEncBuf = null;
  const textInputName = textSession.inputNames[0];
  const textOut = await textSession.run({
    [textInputName]: buildInputIdsTensor(textSession, textInputName, inputIds),
  });
  const encHiddenName = textSession.outputNames[0];
  const encHidden = textOut[encHiddenName];
  const encDims = Array.isArray(encHidden.dims) && encHidden.dims.length === 3
    ? (encHidden.dims as number[])
    : [1, 77, cfg.hiddenDim];
  const encData = new Float32Array(encHidden.data as Float32Array);
  await textSession.release();

  // Stage 2: One-step UNet (released before loading VAE decoder).
  let unetBuf: ArrayBuffer | null = await fetchCachedArrayBuffer(
    cache,
    cfg.files.unet,
    'UNet',
    reportDownload(weights.unet, 'основная сеть'),
  );
  completed += weights.unet;

  post({ type: 'progress', progress: 90, status: 'Генерация изображения (1 шаг)…' });
  const latentLen = 1 * 4 * 64 * 64;
  const x = createSeededRandn(seed, latentLen, cfg.sigma);
  const invScale = 1 / Math.sqrt(cfg.sigma * cfg.sigma + 1);
  const scaled = new Float32Array(latentLen);
  for (let i = 0; i < latentLen; i++) {
    scaled[i] = x[i] * invScale;
  }

  const unetSession = await ort.InferenceSession.create(new Uint8Array(unetBuf), sessionOpts);
  unetBuf = null;
  const tName = unetSession.inputNames.find((n) => n.includes('time')) ?? unetSession.inputNames[1];
  const sName = unetSession.inputNames.find((n) => n.includes('sample')) ?? unetSession.inputNames[0];
  const eName = unetSession.inputNames.find((n) => n.includes('encoder')) ?? unetSession.inputNames[2];

  const unetOut = await unetSession.run({
    [sName]: new ort.Tensor('float32', scaled, [1, 4, 64, 64]),
    [tName]: buildTimestepTensor(unetSession, tName, cfg.timestep),
    [eName]: new ort.Tensor('float32', encData, encDims),
  });
  const epsTensor = unetOut[unetSession.outputNames[0]];
  const epsData = new Float32Array(epsTensor.data as Float32Array);
  await unetSession.release();

  const invVaeScale = cfg.vaeScalingFactor !== 1 ? 1 / cfg.vaeScalingFactor : 1;
  const x0 = new Float32Array(latentLen);
  for (let i = 0; i < latentLen; i++) {
    x0[i] = (x[i] - cfg.sigma * epsData[i]) * invVaeScale;
  }

  // Stage 3: VAE decoder -> 512x512 RGBA.
  let vaeBuf: ArrayBuffer | null = await fetchCachedArrayBuffer(
    cache,
    cfg.files.vaeDecoder,
    'декодера изображения',
    reportDownload(weights.vaeDecoder, 'декодер'),
  );
  completed += weights.vaeDecoder;

  post({ type: 'progress', progress: 96, status: 'Декодирование 512×512…' });
  const vaeSession = await ort.InferenceSession.create(new Uint8Array(vaeBuf), sessionOpts);
  vaeBuf = null;
  const vaeOut = await vaeSession.run({
    [vaeSession.inputNames[0]]: new ort.Tensor('float32', x0, [1, 4, 64, 64]),
  });
  const imgData = vaeOut[vaeSession.outputNames[0]].data as Float32Array;
  await vaeSession.release();

  const w = cfg.size;
  const h = cfg.size;
  const plane = w * h;
  const rgba = new Uint8ClampedArray(plane * 4);
  for (let i = 0; i < plane; i++) {
    const r = (imgData[i] / 2 + 0.5) * 255;
    const g = (imgData[plane + i] / 2 + 0.5) * 255;
    const b = (imgData[plane * 2 + i] / 2 + 0.5) * 255;
    const p = i * 4;
    rgba[p] = r < 0 ? 0 : r > 255 ? 255 : r;
    rgba[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
    rgba[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    rgba[p + 3] = 255;
  }

  post({ type: 'progress', progress: 100, status: 'Готово' });
  post({ type: 'result', width: w, height: h, rgba: rgba.buffer }, [rgba.buffer]);
}

ctx.onmessage = (ev: MessageEvent<ImageWorkerRequest>) => {
  if (ev.data.type !== 'generate') return;
  const seed = ev.data.seed ?? Math.floor(Math.random() * 0x7fffffff);
  runGenerate(ev.data.prompt, seed, ev.data.imageModelId).catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    post({ type: 'error', message });
  });
};
