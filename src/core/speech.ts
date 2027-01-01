interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    [index: number]: { transcript: string };
  }>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechSupported(): boolean {
  return getSpeechCtor() !== null;
}

export class VoiceInputController {
  private recognition: SpeechRecognitionLike | null = null;
  private listening = false;

  isListening(): boolean {
    return this.listening;
  }

  start(callbacks: {
    onTranscript: (text: string, isFinal: boolean) => void;
    onError: (message: string) => void;
    onEnd: () => void;
  }): boolean {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      callbacks.onError('Голосовой ввод не поддерживается в этом браузере.');
      return false;
    }
    if (this.listening) {
      this.stop();
      return false;
    }

    const rec = new Ctor();
    rec.lang = 'ru-RU';
    rec.continuous = false;
    rec.interimResults = true;

    rec.onresult = (ev) => {
      let interim = '';
      let finalText = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const phrase = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalText += phrase;
        } else {
          interim += phrase;
        }
      }
      if (finalText) {
        callbacks.onTranscript(finalText.trim(), true);
      } else if (interim) {
        callbacks.onTranscript(interim.trim(), false);
      }
    };

    rec.onerror = (ev) => {
      const code = ev.error;
      if (code === 'no-speech') return;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        callbacks.onError('Доступ к микрофону запрещён.');
      } else if (code === 'network') {
        callbacks.onError('Голосовой ввод требует подключения к интернету.');
      } else if (code !== 'aborted') {
        callbacks.onError(`Ошибка распознавания речи: ${code}`);
      }
    };

    rec.onend = () => {
      this.listening = false;
      this.recognition = null;
      callbacks.onEnd();
    };

    this.recognition = rec;
    this.listening = true;
    try {
      rec.start();
      return true;
    } catch {
      this.listening = false;
      this.recognition = null;
      callbacks.onError('Не удалось запустить микрофон.');
      return false;
    }
  }

  stop(): void {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore stop errors
      }
    }
    this.listening = false;
  }
}
