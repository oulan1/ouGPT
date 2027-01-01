import type { MusicComposition } from '../types';
import { stripThinkingBlocks } from './thinking';

const SAMPLE_RATE = 44100;

const NOTE_BASE: Record<string, number> = {
  C: 48,
  'C#': 49,
  DB: 49,
  D: 50,
  'D#': 51,
  EB: 51,
  E: 52,
  F: 53,
  'F#': 54,
  GB: 54,
  G: 55,
  'G#': 56,
  AB: 56,
  A: 57,
  'A#': 58,
  BB: 58,
  B: 59,
};

const SCALES: Record<MusicComposition['scale'], number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 3, 5, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function parseChordToMidi(symbol: string): number[] {
  const m = symbol.trim().match(/^([A-Ga-g][#b]?)(m|min|dim|maj7|m7|7|sus2|sus4)?/);
  if (!m) return [48, 52, 55];
  const root = NOTE_BASE[m[1].toUpperCase()] ?? 48;
  const qual = (m[2] || '').toLowerCase();
  if (qual === 'm' || qual === 'min') return [root, root + 3, root + 7];
  if (qual === 'm7') return [root, root + 3, root + 7, root + 10];
  if (qual === 'maj7') return [root, root + 4, root + 7, root + 11];
  if (qual === '7') return [root, root + 4, root + 7, root + 10];
  if (qual === 'dim') return [root, root + 3, root + 6];
  if (qual === 'sus2') return [root, root + 2, root + 7];
  if (qual === 'sus4') return [root, root + 5, root + 7];
  return [root, root + 4, root + 7];
}

export function buildFallbackComposition(prompt: string): MusicComposition {
  const lower = prompt.toLowerCase();
  const isUpbeat = /(драйв|быстр|энерг|танц|кибер|синт|synth|edm|techno|fast|upbeat|retro)/i.test(lower);
  const isCalm = /(спокой|дожд|ноч|сон|медит|ambient|chill|calm|lo-?fi|мягк|тихо)/i.test(lower);
  const isEpic = /(эпик|космос|кино|epic|space|cinema|hero|dark|темн)/i.test(lower);

  const scale: MusicComposition['scale'] = isUpbeat ? 'dorian' : isCalm ? 'pentatonic' : isEpic ? 'minor' : 'minor';
  const bpm = isUpbeat ? 124 : isCalm ? 78 : isEpic ? 96 : 104;
  const root = isEpic ? 'D' : isUpbeat ? 'A' : isCalm ? 'F' : 'C';
  const chords = isEpic
    ? ['Dm', 'Bb', 'F', 'C']
    : isUpbeat
      ? ['Am', 'G', 'F', 'G']
      : isCalm
        ? ['Fmaj7', 'Dm7', 'Bbmaj7', 'C']
        : ['Cm', 'Ab', 'Eb', 'Bb'];

  const intervals = SCALES[scale];
  const baseMidi = (NOTE_BASE[root] ?? 48) + 12;
  const melody: number[] = [];
  const pattern = isCalm ? [0, 2, 4, 0, 3, 2, 1, 0, 4, 2, 3, 0, 2, 1, 0, -1] : [0, 2, 4, 5, 4, 2, 3, 1, 0, 4, 6, 4, 5, 3, 2, 0];
  for (const step of pattern) {
    if (step < 0) {
      melody.push(0);
    } else {
      const oct = Math.floor(step / intervals.length);
      melody.push(baseMidi + intervals[step % intervals.length] + oct * 12);
    }
  }
  const bass = chords.flatMap((c) => {
    const rootNote = parseChordToMidi(c)[0] - 12;
    return [rootNote, rootNote];
  });

  return {
    title: prompt.trim().slice(0, 42) || 'ouGPT Instrumental',
    bpm,
    key: root,
    scale,
    mood: isUpbeat ? 'energetic' : isCalm ? 'ambient' : isEpic ? 'cinematic' : 'melodic',
    durationSec: isCalm ? 20 : 16,
    chords,
    melody,
    bass,
    padDensity: isCalm ? 0.85 : 0.65,
    percussion: !isCalm,
  };
}

export function parseMusicCompositionJson(raw: string, fallbackPrompt: string): MusicComposition {
  const cleaned = stripThinkingBlocks(raw)
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) {
    return buildFallbackComposition(fallbackPrompt);
  }
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1)) as Partial<MusicComposition>;
    const validScale =
      obj.scale === 'major' || obj.scale === 'minor' || obj.scale === 'pentatonic' || obj.scale === 'dorian'
        ? obj.scale
        : 'minor';
    const bpm = Math.max(60, Math.min(170, Number(obj.bpm) || 104));
    const durationSec = Math.max(10, Math.min(36, Number(obj.durationSec) || 16));
    const melody = Array.isArray(obj.melody)
      ? obj.melody
          .slice(0, 32)
          .map((n) => {
            const v = Number(n);
            if (!Number.isFinite(v) || v <= 0) return 0;
            return Math.max(45, Math.min(88, Math.round(v)));
          })
      : [];
    const bass = Array.isArray(obj.bass)
      ? obj.bass
          .slice(0, 16)
          .map((n) => {
            const v = Number(n);
            if (!Number.isFinite(v) || v <= 0) return 0;
            return Math.max(28, Math.min(58, Math.round(v)));
          })
      : [];
    const chords = Array.isArray(obj.chords)
      ? obj.chords.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 8)
      : [];

    if (melody.length < 4 || chords.length < 2) {
      return buildFallbackComposition(fallbackPrompt);
    }

    return {
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 48) : 'ouGPT Track',
      bpm,
      key: typeof obj.key === 'string' && obj.key.trim() ? obj.key.trim().slice(0, 3) : 'C',
      scale: validScale,
      mood: typeof obj.mood === 'string' ? obj.mood.slice(0, 24) : 'ambient',
      durationSec,
      chords,
      melody,
      bass: bass.length > 0 ? bass : chords.map((c) => parseChordToMidi(c)[0] - 12),
      padDensity: Math.max(0.1, Math.min(1, Number(obj.padDensity) || 0.7)),
      percussion: typeof obj.percussion === 'boolean' ? obj.percussion : true,
    };
  } catch {
    return buildFallbackComposition(fallbackPrompt);
  }
}

/**
 * Pure TypeScript stereo/mono 16-bit PCM WAV encoder (usable in Node tests and browsers).
 */
export function encodeWavPCM16(samples: Float32Array, sampleRate = SAMPLE_RATE, channels = 1): ArrayBuffer {
  const numFrames = Math.floor(samples.length / channels);
  const dataSize = numFrames * channels * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames * channels; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

/**
 * Synthesizes an expressive instrumental track using Web Audio API OfflineAudioContext
 * (zero network downloads, works 100% offline, exports downloadable .wav).
 */
export async function renderCompositionToWav(comp: MusicComposition): Promise<{
  blob: Blob;
  durationSec: number;
  bpm: number;
}> {
  const durationSec = Math.max(8, Math.min(36, comp.durationSec));
  const totalSamples = Math.floor(SAMPLE_RATE * durationSec);
  const ctx = new OfflineAudioContext(2, totalSamples, SAMPLE_RATE);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, 0);
  master.gain.exponentialRampToValueAtTime(0.75, 0.25);
  master.gain.setValueAtTime(0.75, Math.max(0.5, durationSec - 1.5));
  master.gain.linearRampToValueAtTime(0.0001, durationSec);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 18;
  limiter.ratio.value = 4;
  master.connect(limiter);
  limiter.connect(ctx.destination);

  // Subtle stereo delay send for lush depth
  const delay = ctx.createDelay(1.0);
  const beatSec = 60 / comp.bpm;
  delay.delayTime.value = Math.min(0.85, beatSec * 0.75);
  const delayFb = ctx.createGain();
  delayFb.gain.value = 0.28;
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 2100;
  const delayWet = ctx.createGain();
  delayWet.gain.value = 0.22;
  delay.connect(delayFilter);
  delayFilter.connect(delayFb);
  delayFb.connect(delay);
  delayFilter.connect(delayWet);
  delayWet.connect(master);

  // 1. Warm atmospheric pad chords
  const chordLen = beatSec * 4;
  for (let bar = 0; bar * chordLen < durationSec; bar++) {
    const start = bar * chordLen;
    const end = Math.min(durationSec, start + chordLen);
    const notes = parseChordToMidi(comp.chords[bar % comp.chords.length]);
    for (const midi of notes) {
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(midi), start);
        osc.detune.setValueAtTime(detune, start);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, start);
        filter.frequency.linearRampToValueAtTime(980, start + chordLen * 0.45);
        filter.frequency.linearRampToValueAtTime(360, end);
        const amp = (0.045 * comp.padDensity) / Math.max(1, notes.length);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(amp, start + Math.min(0.45, chordLen * 0.25));
        g.gain.setValueAtTime(amp * 0.85, Math.max(start + 0.1, end - 0.35));
        g.gain.linearRampToValueAtTime(0.0001, end);
        osc.connect(filter);
        filter.connect(g);
        g.connect(master);
        g.connect(delay);
        osc.start(start);
        osc.stop(end + 0.05);
      }
    }
  }

  // 2. Deep warm bassline
  const bassStep = beatSec * 2;
  for (let i = 0; i * bassStep < durationSec; i++) {
    const midi = comp.bass[i % comp.bass.length];
    if (!midi) continue;
    const start = i * bassStep;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi), start);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.24, start + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, start + bassStep * 0.92);
    osc.connect(filter);
    filter.connect(g);
    g.connect(master);
    osc.start(start);
    osc.stop(start + bassStep);
  }

  // 3. Lead pluck melody
  const melStep = beatSec * 0.5;
  for (let i = 0; i * melStep < durationSec; i++) {
    const midi = comp.melody[i % comp.melody.length];
    if (!midi) continue;
    const start = i * melStep;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), start);
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(midiToFreq(midi) * 2, start);
    const overGain = ctx.createGain();
    overGain.gain.value = 0.25;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, start);
    filter.frequency.exponentialRampToValueAtTime(750, start + melStep * 1.4);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.16, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + melStep * 1.6);
    osc.connect(filter);
    overtone.connect(overGain);
    overGain.connect(filter);
    filter.connect(g);
    g.connect(master);
    g.connect(delay);
    osc.start(start);
    overtone.start(start);
    osc.stop(start + melStep * 1.8);
    overtone.stop(start + melStep * 1.8);
  }

  // 4. Crisp subtle percussion when enabled
  if (comp.percussion) {
    const noiseBuffer = ctx.createBuffer(1, Math.floor(SAMPLE_RATE * 0.12), SAMPLE_RATE);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) {
      noiseData[i] = Math.random() * 2 - 1;
    }

    for (let beat = 0; beat * beatSec < durationSec; beat++) {
      const t = beat * beatSec;
      // Kick on 0, 2
      if (beat % 2 === 0) {
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(135, t);
        kick.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        kg.gain.setValueAtTime(0.32, t);
        kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        kick.connect(kg);
        kg.connect(master);
        kick.start(t);
        kick.stop(t + 0.2);
      } else {
        // Soft clap/snare noise on 1, 3
        const sn = ctx.createBufferSource();
        sn.buffer = noiseBuffer;
        const sf = ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.value = 1600;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.09, t);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        sn.connect(sf);
        sf.connect(sg);
        sg.connect(master);
        sn.start(t);
      }
      // Subtle hi-hat offbeat
      const ht = t + beatSec * 0.5;
      if (ht < durationSec) {
        const hh = ctx.createBufferSource();
        hh.buffer = noiseBuffer;
        const hf = ctx.createBiquadFilter();
        hf.type = 'highpass';
        hf.frequency.value = 6500;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(0.035, ht);
        hg.gain.exponentialRampToValueAtTime(0.0001, ht + 0.045);
        hh.connect(hf);
        hf.connect(hg);
        hg.connect(master);
        hh.start(ht);
      }
    }
  }

  const rendered = await ctx.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.getChannelData(1);
  const interleaved = new Float32Array(rendered.length * 2);
  for (let i = 0; i < rendered.length; i++) {
    interleaved[i * 2] = left[i];
    interleaved[i * 2 + 1] = right[i];
  }
  const wav = encodeWavPCM16(interleaved, rendered.sampleRate, 2);
  return {
    blob: new Blob([wav], { type: 'audio/wav' }),
    durationSec,
    bpm: comp.bpm,
  };
}
