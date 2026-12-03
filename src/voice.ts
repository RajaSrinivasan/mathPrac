import { parseSpokenNumber } from "./numbers";

interface HeardEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

type RecInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: HeardEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  onend: (() => void) | null;
};

type RecCtor = new () => RecInstance;

export type SpeakStatus = "ok" | "blocked" | "missing";

interface SpeechHost {
  SpeechRecognition?: RecCtor;
  webkitSpeechRecognition?: RecCtor;
}

function recognitionConstructor(): RecCtor | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & SpeechHost;
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

export function recognitionSupported(): boolean {
  return recognitionConstructor() !== null;
}

export function speechSupported(): boolean {
  return typeof window !== "undefined" && typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
}

const SILENT_WAV =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

let sharedAudio: HTMLAudioElement | null = null;
let audioUnlocked = false;
let stopAudio: (() => void) | null = null;

export function stopPlayback(): void {
  stopAudio?.();
}

function audioElement(): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  if (!sharedAudio) sharedAudio = new Audio();
  return sharedAudio;
}

/** Call inside a tap so later playback is allowed on iOS. */
export function unlockAudio(): void {
  if (audioUnlocked) return;
  const audio = audioElement();
  if (!audio) return;
  audioUnlocked = true;
  const previous = audio.src;
  audio.src = SILENT_WAV;
  void audio
    .play()
    .then(() => {
      audio.pause();
      if (previous) audio.src = previous;
    })
    .catch(() => {
      audioUnlocked = false;
    });
}

let utterance: SpeechSynthesisUtterance | null = null;
let finishCurrent: (() => void) | null = null;

export function silence(): void {
  finishCurrent?.();
  finishCurrent = null;
  try {
    speechSynthesis.cancel();
  } catch {
    /* synthesis missing or already idle */
  }
}

if (typeof window !== "undefined" && speechSupported()) {
  window.setInterval(() => {
    try {
      if (speechSynthesis.speaking) speechSynthesis.resume();
    } catch {
      /* ignore */
    }
  }, 5000);
}

export function speak(text: string): Promise<SpeakStatus> {
  if (!speechSupported()) return Promise.resolve("missing");
  finishCurrent?.();
  finishCurrent = null;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (status: SpeakStatus) => {
      if (settled) return;
      settled = true;
      if (finishCurrent === done) finishCurrent = null;
      resolve(status);
    };
    const done = () => finish("ok");
    finishCurrent = done;
    const next = new SpeechSynthesisUtterance(text);
    next.lang = "en-US";
    next.rate = 0.92;
    next.pitch = 1.05;
    next.onend = () => finish("ok");
    next.onerror = (event) => {
      const reason = (event as SpeechSynthesisErrorEvent).error;
      if (reason === "not-allowed") finish("blocked");
      else finish("ok");
    };
    utterance = next;
    const say = () => {
      try {
        speechSynthesis.speak(next);
      } catch {
        finish("missing");
      }
    };
    try {
      // Safari drops an utterance that is spoken in the same turn as cancel().
      if (speechSynthesis.speaking || speechSynthesis.pending) {
        speechSynthesis.cancel();
        window.setTimeout(say, 40);
      } else {
        say();
      }
    } catch {
      finish("missing");
    }
    // Resolve on the utterance end event. The timer only unsticks a browser that never fires it.
    window.setTimeout(() => finish("ok"), 10000);
  });
}

export function playBlob(blob: Blob, timeoutMs = 12000): Promise<void> {
  const audio = audioElement();
  if (!audio) return Promise.resolve();
  const url = URL.createObjectURL(blob);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    stopAudio = () => {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      finish();
    };
    audio.onended = finish;
    audio.onerror = finish;
    audio.src = url;
    void audio.play().catch(finish);
  });
}

export interface ListenSession {
  result: Promise<string | null>;
  stop: () => void;
}

export function listenForSpeech(timeoutMs: number): ListenSession {
  const Ctor = recognitionConstructor();
  if (!Ctor) return { result: Promise.resolve(null), stop() {} };
  const recognition = new Ctor();
  recognition.lang = "en-US";
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  let stopped = false;
  const result = new Promise<string | null>((resolve) => {
    let text: string | null = null;
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    recognition.onresult = (event) => {
      text = event.results[0]?.[0]?.transcript ?? null;
    };
    recognition.onerror = () => finish(text);
    recognition.onend = () => finish(text);
    window.setTimeout(() => {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
      finish(text);
    }, timeoutMs);
    try {
      recognition.start();
    } catch {
      finish(null);
    }
  });
  return {
    result,
    stop() {
      if (stopped) return;
      stopped = true;
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    },
  };
}

export function numberFromSpeech(transcript: string | null): number | null {
  return parseSpokenNumber(transcript);
}
