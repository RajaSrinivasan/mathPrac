import { parseSpokenNumber } from "./numbers";
import { pickVoice, rankVoices, splitForSpeech, VOICE_STORAGE_KEY, type VoiceChoice } from "./voices";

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
export type SpeakTone = "question" | "praise" | "gentle";

const PROSODY: Record<SpeakTone, { rate: number; pitch: number }> = {
  question: { rate: 0.88, pitch: 1.12 },
  gentle: { rate: 0.86, pitch: 1.1 },
  praise: { rate: 0.9, pitch: 1.14 },
};

const PHRASE_PAUSE_MS = 320;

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

let speakGen = 0;
let praiseTurns = 0;

export function loadSavedVoiceUri(): string | null {
  try {
    return localStorage.getItem(VOICE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveVoiceUri(uri: string): void {
  try {
    if (uri) localStorage.setItem(VOICE_STORAGE_KEY, uri);
  } catch {
    /* private mode */
  }
}

function listedVoices(): VoiceChoice[] {
  if (!speechSupported()) return [];
  return speechSynthesis.getVoices().map((voice) => ({
    name: voice.name,
    lang: voice.lang,
    voiceURI: voice.voiceURI,
  }));
}

export function englishVoiceChoices(): VoiceChoice[] {
  return rankVoices(listedVoices());
}

export function selectedVoiceUri(): string | null {
  return pickVoice(listedVoices(), loadSavedVoiceUri())?.voiceURI ?? null;
}

function chosenVoice(): SpeechSynthesisVoice | null {
  if (!speechSupported()) return null;
  const voices = speechSynthesis.getVoices();
  const choices = voices.map((voice) => ({ name: voice.name, lang: voice.lang, voiceURI: voice.voiceURI }));
  const saved = loadSavedVoiceUri();
  const picked = pickVoice(choices, saved);
  if (!picked) return null;
  if (picked.voiceURI !== saved) saveVoiceUri(picked.voiceURI);
  return voices.find((voice) => voice.voiceURI === picked.voiceURI) ?? null;
}

export function watchVoices(onChange: () => void): void {
  if (!speechSupported()) return;
  const refresh = () => {
    chosenVoice();
    onChange();
  };
  refresh();
  speechSynthesis.addEventListener("voiceschanged", refresh);
}

export function silence(): void {
  speakGen += 1;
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

function prosody(tone: SpeakTone): { rate: number; pitch: number } {
  const base = PROSODY[tone];
  if (tone !== "praise") return base;
  const pitch = Math.min(1.15, base.pitch + (praiseTurns % 2) * 0.01);
  praiseTurns += 1;
  return { rate: base.rate, pitch };
}

function speakOne(text: string, tone: SpeakTone): Promise<SpeakStatus> {
  if (!speechSupported()) return Promise.resolve("missing");
  if (!text.trim()) return Promise.resolve("ok");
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
    const tune = prosody(tone);
    const next = new SpeechSynthesisUtterance(text);
    next.lang = "en-US";
    next.rate = tune.rate;
    next.pitch = tune.pitch;
    const voice = chosenVoice();
    if (voice) next.voice = voice;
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
    // Prefer the utterance end event. This only unsticks a browser that never fires it.
    window.setTimeout(() => finish("ok"), 10000);
  });
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Speak one or more phrases. A new call cancels whatever is still playing. */
export function speakPhrases(phrases: readonly string[], tone: SpeakTone = "question"): Promise<SpeakStatus> {
  const gen = ++speakGen;
  const lines = phrases.flatMap((phrase) => splitForSpeech(phrase));
  return (async () => {
    let status: SpeakStatus = "ok";
    for (let index = 0; index < lines.length; index++) {
      if (gen !== speakGen) return status;
      status = await speakOne(lines[index] ?? "", tone);
      if (gen !== speakGen || status !== "ok") return status;
      if (index < lines.length - 1) await pause(PHRASE_PAUSE_MS);
    }
    return status;
  })();
}

export function speak(text: string, tone: SpeakTone = "question"): Promise<SpeakStatus> {
  return speakPhrases([text], tone);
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
