import "./style.css";
import { registerSW } from "virtual:pwa-register";
import {
  GREETING,
  INK_RETRY,
  LEVEL_END_PAUSE_MS,
  PRAISE_PAUSE_MS,
  finishLead,
  finishTotalPhrase,
  gentleLine,
  levelCompletePhrase,
  praiseLine,
} from "./copy";
import { foodById } from "./foods";
import { houseIcon, micIcon, playIcon, speakerIcon, starIcon, stopIcon, upIcon } from "./icons";
import { cleanupSpokenName, spokenName } from "./names";
import { allowInkPointer, INK_IDLE_MS, readStrokes, type StrokePoint } from "./ink";
import { loadProfile, saveProfile, showPencilAnswer, type Profile } from "./profile";
import {
  APP_VERSION,
  UPDATE_CHECKING,
  UPDATE_DONE,
  UPDATE_LATEST,
  appCacheNames,
  freshUrl,
  publishedVersion,
  updateDecision,
} from "./update";
import {
  LEVEL_5_SOLVED,
  answerChoices,
  courseFinished,
  dealProblem,
  initialDeal,
  questionPhrases,
  sampleProblem,
  speakableQuestion,
  type DealState,
  type Level,
  type Problem,
} from "./problems";
import { loadNameRecording, recordingSupported, recordOnce, saveNameRecording } from "./recording";
import {
  englishVoiceChoices,
  listenForSpeech,
  numberFromSpeech,
  playBlob,
  recognitionSupported,
  saveVoiceUri,
  selectedVoiceUri,
  silence,
  speak,
  speakPhrases,
  stopPlayback,
  type SpeakStatus,
  unlockAudio,
  watchVoices,
  type ListenSession,
} from "./voice";

let swRegistration: ServiceWorkerRegistration | undefined;
let updateNote = "";
let updateBusy = false;

function showUpdateBanner(visible: boolean): void {
  const banner = document.querySelector<HTMLButtonElement>("#update-banner");
  if (!banner) return;
  banner.hidden = !visible;
}

function noteWaitingWorker(registration: ServiceWorkerRegistration): void {
  const flag = () => {
    if (registration.waiting && navigator.serviceWorker.controller) showUpdateBanner(true);
  };
  flag();
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdateBanner(true);
    });
  });
}

if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onNeedRefresh() {
      showUpdateBanner(true);
    },
    onRegisteredSW(_url, registration) {
      swRegistration = registration;
      if (!registration) return;
      noteWaitingWorker(registration);
      const refresh = () => {
        registration.update().catch(() => {});
      };
      refresh();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") refresh();
      });
    },
  });
}

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("Missing #app");
const app: HTMLElement = root;

type Screen = "start" | "practice" | "finish";
type Feedback = "none" | "right" | "wrong";

let screen: Screen = "start";
let profile: Profile = loadProfile();
let nameBlob: Blob | null = null;
let problem: Problem | null = null;
let deal: DealState = initialDeal();
let sessionStartLevel: Level = 1;
let solvedTotal = 0;
const solvedByLevel: Record<Level, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

function resetCounts(): void {
  solvedTotal = 0;
  solvedByLevel[1] = 0;
  solvedByLevel[2] = 0;
  solvedByLevel[3] = 0;
  solvedByLevel[4] = 0;
  solvedByLevel[5] = 0;
}
let streak = 0;
let correctTotal = 0;
let wrongCount = 0;
let levelUpOffer = false;
let levelUpAnnounced = false;
let feedback: Feedback = "none";
let locked = false;
let recording = false;
let stopRecording = false;
let listening = false;
let micError = "";
let greetingStarted = false;
let canResume = false;
let feedbackToken = 0;
let typedBuffer = "";
let typeTimer = 0;
let answerStop: (() => void) | null = null;
let inkStrokes: { type: string; points: StrokePoint[] }[] = [];
let inkLive = new Map<number, { type: string; points: StrokePoint[] }>();
let inkPens = new Set<number>();
let inkTimer = 0;
let inkGeneration = 0;
let inkBusy = false;
let inkObserver: ResizeObserver | null = null;

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function announce(text: string): void {
  const live = document.querySelector("#live");
  if (live) live.textContent = text;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function waitFor(maxMs: number, shouldStop: () => boolean): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < maxMs && !shouldStop()) {
    await delay(80);
  }
}

function playGreeting(): void {
  if (greetingStarted || screen !== "start") return;
  greetingStarted = true;
  void speak(GREETING).then((status) => {
    if (status === "blocked") greetingStarted = false;
  });
}

function voiceOptionsHtml(): string {
  const voices = englishVoiceChoices();
  const selected = selectedVoiceUri();
  if (voices.length === 0) return `<option value="">Waiting for voices…</option>`;
  return voices
    .map(
      (voice) =>
        `<option value="${esc(voice.voiceURI)}"${voice.voiceURI === selected ? " selected" : ""}>${esc(voice.name)}</option>`,
    )
    .join("");
}

function refreshVoiceSelect(): void {
  const select = document.querySelector<HTMLSelectElement>("#voice-pick");
  if (!select || screen !== "start") return;
  const voices = englishVoiceChoices();
  const selected = selectedVoiceUri();
  const previous = select.value;
  select.replaceChildren();
  if (voices.length === 0) {
    const waiting = document.createElement("option");
    waiting.value = "";
    waiting.textContent = "Waiting for voices…";
    select.add(waiting);
    select.disabled = true;
    return;
  }
  select.disabled = false;
  for (const voice of voices) {
    const option = document.createElement("option");
    option.value = voice.voiceURI;
    option.textContent = voice.name;
    select.add(option);
  }
  const keep = voices.some((voice) => voice.voiceURI === previous) ? previous : selected ?? "";
  if (keep) select.value = keep;
}

function sayQuestion(current: Problem): Promise<SpeakStatus> {
  return speakPhrases(questionPhrases(current), "question");
}

function render(): void {
  app.dataset.screen = screen;
  app.className = `app screen-${screen}${locked ? " locked" : ""}`;
  if (screen === "start") app.innerHTML = renderStart();
  else if (screen === "finish") app.innerHTML = renderFinish();
  else app.innerHTML = renderPractice();
  bindInkPad();
}

function renderFinish(): string {
  return `
    <section class="finish">
      <div class="finish-stars" aria-hidden="true">${starIcon}${starIcon}${starIcon}</div>
      <p class="finish-count">${solvedTotal}</p>
      <button type="button" class="play" data-act="again" aria-label="Play again">${playIcon}<span>Play again</span></button>
    </section>`;
}

function renderStart(): string {
  const canCapture = recordingSupported() || recognitionSupported();
  const levels = ([1, 2, 3, 4, 5] as const)
    .map((level) => {
      const on = profile.level === level;
      return `<button type="button" class="level-btn${on ? " on" : ""}" data-act="level" data-level="${level}" aria-pressed="${on}" aria-label="Level ${level}">${level}</button>`;
    })
    .join("");
  const mic = canCapture
    ? `<button type="button" class="mic${recording ? " on" : ""}" data-act="record" aria-pressed="${recording}" aria-label="${recording ? "Stop" : "Say your name"}">${recording ? stopIcon : micIcon}</button>`
    : "";
  const hearName = nameBlob
    ? `<button type="button" class="icon" data-act="play-name" aria-label="Hear your name">${playIcon}</button>`
    : "";
  const heard = profile.name.trim() ? `<p class="heard-name">${esc(profile.name.trim())}</p>` : "";
  const note = micError ? `<p class="parent-note">${esc(micError)}</p>` : "";
  const fruits = ["apple", "banana", "carrot"]
    .map((id) => foodById(id)?.svg ?? "")
    .join("");
  return `
    <div class="start-layout">
      <section class="hello">
        <div class="fruit-row" aria-hidden="true">${fruits}</div>
        <h1>${esc(GREETING)}</h1>
        ${heard}
        <div class="hello-actions">
          ${mic}
          ${hearName}
          <button type="button" class="icon" data-act="replay-hello" aria-label="Hear the question">${speakerIcon}</button>
        </div>
        ${
          canResume
            ? `<button type="button" class="play" data-act="resume" aria-label="Back to the game">${playIcon}<span>Back</span></button>`
            : `<button type="submit" form="grownup" class="play" aria-label="Play">${playIcon}<span>Play</span></button>`
        }
      </section>
      <form class="grownup" id="grownup">
        <p class="grownup-label">Grown-ups</p>
        <label class="field">
          <span>Name</span>
          <input id="child-name" name="name" maxlength="40" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="Type a name" value="${esc(profile.name)}" />
        </label>
        <div class="field">
          <span id="age-label">Age</span>
          <div class="age-row">
            <button type="button" class="step" data-act="age" data-delta="-1" aria-label="Younger">−</button>
            <input id="child-age" name="age" type="number" inputmode="numeric" min="2" max="8" step="1" aria-labelledby="age-label" value="${profile.age}" />
            <button type="button" class="step" data-act="age" data-delta="1" aria-label="Older">+</button>
          </div>
        </div>
        <div class="field">
          <span id="level-label">Level</span>
          <div class="level-row" role="group" aria-labelledby="level-label">${levels}</div>
        </div>
        <div class="field">
          <span id="voice-label">Voice</span>
          <div class="voice-row">
            <select id="voice-pick" aria-labelledby="voice-label">${voiceOptionsHtml()}</select>
            <button type="button" class="step" data-act="test-voice">Test</button>
          </div>
          <p class="parent-note">For the most natural voice on iPad: Settings &gt; Accessibility &gt; Spoken Content &gt; Voices &gt; English, download an Enhanced or Premium voice (e.g. Ava or Zoe), then pick it here.</p>
        </div>
        <label class="switch">
          <input id="pencil-answers" type="checkbox" ${profile.keyboardAnswers ? "checked" : ""} />
          <span>Write answers with Pencil (levels 3–5)</span>
        </label>
        ${canResume ? `<button type="submit" class="new-game">New game</button>` : ""}
        <button type="button" class="update-app" data-act="update-app">Update app</button>
        <p class="app-version">${APP_VERSION}</p>
        <p id="update-status" class="update-status" aria-live="polite">${esc(updateNote)}</p>
        ${note}
      </form>
    </div>`;
}

function renderPractice(): string {
  if (!problem) return "";
  const choices = answerChoices(profile.level);
  const padClass = choices.length > 21 ? "many" : choices.length > 11 ? "mid" : "few";
  const stars = [0, 1, 2]
    .map((index) => `<span class="star${index < Math.min(streak, 3) ? " on" : ""}">${starIcon}</span>`)
    .join("");
  const dots = [1, 2, 3, 4, 5]
    .map((level) => `<span class="dot${level <= profile.level ? " on" : ""}"></span>`)
    .join("");
  const mic = recognitionSupported()
    ? `<button type="button" class="mic-answer${listening ? " on" : ""}" data-act="hear" aria-pressed="${listening}" aria-label="${listening ? "Stop listening" : "Say the number"}">${listening ? stopIcon : micIcon}</button>`
    : "";
  const up = levelUpOffer
    ? `<button type="button" class="level-up" data-act="level-up" aria-label="Next level">${starIcon}${upIcon}</button>`
    : "";
  const usePencil = showPencilAnswer(profile.keyboardAnswers, problem.level);
  const buttons = usePencil
    ? ""
    : choices
        .map(
          (value) =>
            `<button type="button" class="num-btn tone-${value % 10}" data-act="answer" data-value="${value}" aria-label="${value}">${value}</button>`,
        )
        .join("");
  const written = usePencil
    ? `<div class="ink-pad">
        <div class="ink-stage">
          <canvas id="ink-canvas" aria-label="Write the answer"></canvas>
          <p id="ink-seen" class="ink-seen" hidden></p>
        </div>
        <div class="ink-actions">
          <button type="button" class="eraser" data-act="ink-clear" aria-label="Clear">Clear</button>
          <button type="button" class="check" data-act="ink-check" aria-label="Check">Check</button>
        </div>
      </div>`
    : "";
  return `
    <header class="top">
      <div class="streak-col">
        <div class="streak" aria-label="${Math.min(streak, 3)} of 3 stars">${stars}</div>
        <div class="tally" aria-label="${solvedTotal} solved, ${solvedByLevel[profile.level]} at this level">
          <span class="tally-all">${starIcon}<b>${solvedTotal}</b></span>
          <span class="tally-here">${solvedByLevel[profile.level]}</span>
        </div>
      </div>
      <div class="dots" aria-label="Level ${profile.level}">${dots}</div>
      <div class="top-actions">
        <button type="button" class="icon" data-act="replay" aria-label="Hear the question">${speakerIcon}</button>
        <button type="button" class="icon quiet" data-act="home" aria-label="Grown-up settings">${houseIcon}</button>
      </div>
    </header>
    <div class="practice">
      <div class="stage ${feedback}" data-presentation="${problem.presentation}" data-answer="${problem.answer}" data-level="${problem.level}">
        ${renderEquation(problem)}
        ${feedback === "right" ? `<div class="burst" aria-hidden="true">${starIcon}${starIcon}${starIcon}</div>` : ""}
      </div>
      <div class="dock">
        ${up}
        ${written}
        ${usePencil ? "" : `<div class="pad ${padClass}" role="group" aria-label="Answer">${buttons}${mic}</div>`}
        ${usePencil && mic ? `<div class="ink-mic">${mic}</div>` : ""}
      </div>
    </div>`;
}

function renderEquation(current: Problem): string {
  if (current.presentation === "pictures") return renderPictures(current);
  const parts: string[] = [];
  current.operands.forEach((value, index) => {
    if (index > 0) {
      const symbol = current.operator === "+" ? "+" : "−";
      parts.push(`<span class="op" aria-hidden="true">${symbol}</span>`);
    }
    parts.push(`<span class="num">${value}</span>`);
  });
  parts.push(`<span class="op" aria-hidden="true">=</span>`);
  parts.push(`<span class="mystery" aria-hidden="true">?</span>`);
  const wide = current.operands.length > 2 ? " wide" : "";
  return `<div class="equation numbers${wide}" role="img" aria-label="${esc(speakableQuestion(current))}">${parts.join("")}</div>`;
}

function renderPictures(current: Problem): string {
  const food = foodById(current.foodId);
  const svg = food?.svg ?? "";
  const label = esc(speakableQuestion(current));
  if (current.operator === "-" && current.operands.length === 2) {
    const [total, away] = current.operands;
    const items = Array.from({ length: total }, (_, index) => {
      const gone = index >= total - away;
      return `<span class="item${gone ? " away" : ""}">${svg}</span>`;
    }).join("");
    return `
      <div class="equation pictures takeaway" role="img" aria-label="${label}">
        <div class="plate" data-count="${total}"><div class="items">${items}</div></div>
        <span class="op" aria-hidden="true">=</span>
        <span class="mystery" aria-hidden="true">?</span>
      </div>`;
  }
  const plates = current.operands
    .map((count, index) => {
      const items = Array.from({ length: count }, () => `<span class="item">${svg}</span>`).join("");
      const plus = index > 0 ? `<span class="op" aria-hidden="true">+</span>` : "";
      return `${plus}<div class="plate" data-count="${count}"><div class="items">${items}</div></div>`;
    })
    .join("");
  return `
    <div class="equation pictures add count-${current.operands.length}" role="img" aria-label="${label}">
      ${plates}
      <span class="op" aria-hidden="true">=</span>
      <span class="mystery" aria-hidden="true">?</span>
    </div>`;
}

function launchConfetti(): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.className = "confetti";
  layer.setAttribute("aria-hidden", "true");
  const colors = ["#ff5d4a", "#ffb703", "#4dabf7", "#51cf66", "#cc5de8", "#ff922b"];
  for (let index = 0; index < 46; index++) {
    const bit = document.createElement("i");
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = colors[index % colors.length] ?? "#ffb703";
    bit.style.animationDelay = `${Math.random() * 0.2}s`;
    bit.style.animationDuration = `${0.9 + Math.random() * 0.7}s`;
    bit.style.setProperty("--spin", `${180 + Math.random() * 180}deg`);
    layer.appendChild(bit);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1800);
}

function nextProblem(): Problem {
  const dealt = dealProblem(profile.level, deal);
  deal = dealt.state;
  return dealt.problem;
}

async function praise(): Promise<void> {
  await speak(praiseLine(correctTotal), "praise");
  await delay(PRAISE_PAUSE_MS);
}

/** "Good job", then the child's recording, then a quiet moment before anything else. */
async function congratulate(): Promise<void> {
  await speak(levelCompletePhrase(spokenName(profile.name), nameBlob !== null), "praise");
  if (nameBlob) await playBlob(nameBlob);
  await delay(LEVEL_END_PAUSE_MS);
}

/** Finish screen: "Great job", the recording, a pause, confetti, then the total. */
async function celebrateFinish(token: number): Promise<void> {
  const total = solvedTotal;
  const name = spokenName(profile.name);
  const still = () => token === feedbackToken && screen === "finish";
  await speak(finishLead(name, nameBlob !== null), "praise");
  if (!still()) return;
  if (nameBlob) await playBlob(nameBlob);
  if (!still()) return;
  await delay(LEVEL_END_PAUSE_MS);
  if (!still()) return;
  launchConfetti();
  await speak(finishTotalPhrase(total), "praise");
}

function startPractice(): void {
  unlockAudio();
  profile = { ...profile, name: profile.name.trim().slice(0, 40) };
  saveProfile(profile);
  sessionStartLevel = profile.level;
  streak = 0;
  correctTotal = 0;
  wrongCount = 0;
  resetCounts();
  levelUpOffer = false;
  levelUpAnnounced = false;
  feedback = "none";
  locked = false;
  typedBuffer = "";
  clearInk();
  canResume = false;
  screen = "practice";
  deal = initialDeal();
  problem = nextProblem();
  render();
  announce(`Level ${profile.level}`);
  void sayQuestion(problem);
}

function goHome(): void {
  answerStop?.();
  answerStop = null;
  listening = false;
  stopRecording = true;
  locked = false;
  feedback = "none";
  canResume = screen === "practice" && problem !== null;
  typedBuffer = "";
  window.clearTimeout(inkTimer);
  screen = "start";
  silence();
  render();
}

function resumePractice(): void {
  if (!problem) return;
  canResume = false;
  screen = "practice";
  render();
  void sayQuestion(problem);
}

async function goUp(): Promise<void> {
  if (locked || !problem || profile.level >= 5) return;
  unlockAudio();
  const next = (profile.level + 1) as Level;
  profile = { ...profile, level: next };
  saveProfile(profile);
  streak = 0;
  levelUpOffer = false;
  levelUpAnnounced = false;
  feedback = "none";
  typedBuffer = "";
  problem = nextProblem();
  render();
  announce("Next level");
  await speak("Bigger numbers!");
  if (screen === "practice" && problem) await sayQuestion(problem);
}

async function submitAnswer(value: number): Promise<void> {
  unlockAudio();
  if (locked || !problem || screen !== "practice" || !Number.isInteger(value)) return;
  clearInk();
  listening = false;
  answerStop?.();
  answerStop = null;
  typedBuffer = "";
  const token = ++feedbackToken;
  const current = problem;

  if (value !== current.answer) {
    streak = 0;
    levelUpOffer = false;
    levelUpAnnounced = false;
    feedback = "wrong";
    wrongCount += 1;
    render();
    announce("Try again");
    await speak(gentleLine(wrongCount), "gentle");
    if (token !== feedbackToken || screen !== "practice" || problem !== current) return;
    await sayQuestion(current);
    if (token !== feedbackToken) return;
    if (feedback === "wrong") {
      feedback = "none";
      render();
    }
    return;
  }

  locked = true;
  streak += 1;
  correctTotal += 1;
  solvedTotal += 1;
  solvedByLevel[profile.level] += 1;
  if (courseFinished(profile.level, solvedByLevel[profile.level])) {
    screen = "finish";
    feedback = "right";
    render();
    announce(`Great job. You solved ${solvedTotal} problems.`);
    await celebrateFinish(token);
    if (token !== feedbackToken) return;
    locked = false;
    if (screen === "finish") render();
    return;
  }
  const justFinished = streak === 3;
  const offer = streak >= 3 && profile.level < 5;
  const topped = justFinished && profile.level === 5;
  if (offer) levelUpOffer = true;
  feedback = "right";
  render();
  announce(justFinished ? "Good job" : "Yes");
  if (justFinished || correctTotal % 2 === 0) launchConfetti();
  if (justFinished) await congratulate();
  else await praise();
  if (token !== feedbackToken) {
    locked = false;
    return;
  }
  if (justFinished && offer && !levelUpAnnounced) {
    levelUpAnnounced = true;
    await speak("Tap the big star to go up.");
    if (token !== feedbackToken) {
      locked = false;
      return;
    }
  }
  if (topped) streak = 0;
  feedback = "none";
  problem = nextProblem();
  locked = false;
  render();
  if (problem) await sayQuestion(problem);
}

async function hearAnswer(): Promise<void> {
  if (!recognitionSupported() || locked || !problem || screen !== "practice") return;
  unlockAudio();
  if (listening) {
    listening = false;
    answerStop?.();
    answerStop = null;
    render();
    return;
  }
  listening = true;
  render();
  const session: ListenSession = listenForSpeech(6000);
  answerStop = session.stop;
  const text = await session.result;
  if (!listening) return;
  listening = false;
  answerStop = null;
  const value = numberFromSpeech(text);
  render();
  if (value === null) {
    void speak(gentleLine(wrongCount), "gentle");
    return;
  }
  void submitAnswer(value);
}

async function captureName(): Promise<void> {
  if (recording) {
    stopRecording = true;
    return;
  }
  if (!recordingSupported() && !recognitionSupported()) {
    micError = "Type the name on this device.";
    render();
    return;
  }
  silence();
  unlockAudio();
  micError = "";
  stopRecording = false;
  recording = true;
  render();

  const heardTask = recognitionSupported() ? listenForSpeech(4500) : null;
  let blob: Blob | null = null;
  if (recordingSupported()) {
    try {
      blob = await recordOnce(4000, () => stopRecording);
    } catch {
      micError = "The microphone is blocked. Type the name.";
    }
  } else {
    await waitFor(4000, () => stopRecording);
  }

  heardTask?.stop();
  const heard = heardTask ? await heardTask.result : null;
  if (blob && blob.size > 0) {
    try {
      await saveNameRecording(blob);
      nameBlob = blob;
    } catch {
      micError = "Couldn't save the recording. Type the name.";
    }
  }
  const cleaned = cleanupSpokenName(heard);
  if (cleaned) profile = { ...profile, name: cleaned };
  saveProfile(profile);
  recording = false;
  stopRecording = false;
  if (screen === "start") render();
}

function showTyped(text: string): void {
  const mystery = document.querySelector(".mystery");
  if (mystery) mystery.textContent = text || "?";
}

app.addEventListener("pointerdown", () => {
  unlockAudio();
  if (screen === "start") playGreeting();
});

app.addEventListener("submit", (event) => {
  event.preventDefault();
  if (screen !== "start") return;
  const submitter = event.submitter;
  if (canResume && !(submitter instanceof HTMLButtonElement && submitter.classList.contains("new-game"))) return;
  startPractice();
});

function renderUpdateNote(): void {
  const status = document.querySelector("#update-status");
  if (status) status.textContent = updateNote;
}

async function publishedBuild(): Promise<string | null> {
  try {
    const url = new URL(`${import.meta.env.BASE_URL}sw.js`, location.href);
    url.searchParams.set("fresh", String(Date.now()));
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return null;
    return publishedVersion(await response.text());
  } catch {
    return null;
  }
}

async function deleteAppCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  const keys = await caches.keys();
  await Promise.all(appCacheNames(keys).map((key) => caches.delete(key)));
}

async function checkForUpdate(): Promise<void> {
  if (updateBusy) return;
  updateBusy = true;
  updateNote = UPDATE_CHECKING;
  renderUpdateNote();
  try {
    const registration =
      swRegistration ??
      ("serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined);
    if (registration) swRegistration = registration;
    await registration?.update().catch(() => undefined);
    const workerWaiting = Boolean(registration?.waiting || (registration?.installing && navigator.serviceWorker.controller));
    const decision = updateDecision(await publishedBuild(), workerWaiting);
    if (decision === "latest") {
      updateNote = UPDATE_LATEST;
      renderUpdateNote();
      return;
    }
    updateNote = UPDATE_DONE;
    renderUpdateNote();
    showUpdateBanner(false);
    await deleteAppCaches();
    const waiting = registration?.waiting ?? registration?.installing ?? null;
    waiting?.postMessage({ type: "SKIP_WAITING" });
    await registration?.unregister().catch(() => undefined);
    await delay(600);
    location.replace(freshUrl(location.href, Date.now()));
  } finally {
    updateBusy = false;
  }
}

function clearInk(): void {
  inkGeneration += 1;
  window.clearTimeout(inkTimer);
  inkStrokes = [];
  inkLive.clear();
  inkPens.clear();
}

function inkPoint(canvas: HTMLCanvasElement, event: PointerEvent): StrokePoint {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function inkRadius(canvas: HTMLCanvasElement): number {
  const height = canvas.getBoundingClientRect().height || 160;
  return Math.max(8, height * 0.055);
}

function paintInk(canvas: HTMLCanvasElement): void {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#241c16";
  ctx.fillStyle = "#241c16";
  const radius = inkRadius(canvas);
  ctx.lineWidth = radius * 2;
  const all = [...inkStrokes.map((stroke) => stroke.points), ...[...inkLive.values()].map((stroke) => stroke.points)];
  for (const stroke of all) {
    if (stroke.length === 0) continue;
    if (stroke.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke[0].x, stroke[0].y, radius, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(stroke[0].x, stroke[0].y);
    for (let index = 1; index < stroke.length; index++) ctx.lineTo(stroke[index].x, stroke[index].y);
    ctx.stroke();
  }
}

function dropPalmStrokes(): void {
  for (const [id, stroke] of inkLive) {
    if (stroke.type === "touch") inkLive.delete(id);
  }
  inkStrokes = inkStrokes.filter((stroke) => stroke.type !== "touch");
}

function scheduleInkCheck(): void {
  window.clearTimeout(inkTimer);
  const generation = inkGeneration;
  if (inkStrokes.length === 0 || inkLive.size > 0) return;
  inkTimer = window.setTimeout(() => {
    if (generation !== inkGeneration) return;
    void checkInk();
  }, INK_IDLE_MS);
}

function onInkDown(event: PointerEvent): void {
  const canvas = event.currentTarget;
  if (!(canvas instanceof HTMLCanvasElement)) return;
  if (!allowInkPointer(event.pointerType, inkPens.size > 0)) return;
  if (event.pointerType === "pen") {
    inkPens.add(event.pointerId);
    dropPalmStrokes();
  }
  event.preventDefault();
  inkGeneration += 1;
  window.clearTimeout(inkTimer);
  canvas.setPointerCapture(event.pointerId);
  inkLive.set(event.pointerId, { type: event.pointerType, points: [inkPoint(canvas, event)] });
  paintInk(canvas);
}

function onInkMove(event: PointerEvent): void {
  const stroke = inkLive.get(event.pointerId);
  const canvas = event.currentTarget;
  if (!stroke || !(canvas instanceof HTMLCanvasElement)) return;
  event.preventDefault();
  const point = inkPoint(canvas, event);
  const last = stroke.points[stroke.points.length - 1];
  if (Math.hypot(point.x - last.x, point.y - last.y) < 0.8) return;
  stroke.points.push(point);
  paintInk(canvas);
}

function onInkUp(event: PointerEvent): void {
  const canvas = event.currentTarget;
  const stroke = inkLive.get(event.pointerId);
  inkPens.delete(event.pointerId);
  inkLive.delete(event.pointerId);
  if (stroke && stroke.points.length > 0) inkStrokes.push(stroke);
  if (canvas instanceof HTMLCanvasElement) paintInk(canvas);
  if (inkLive.size === 0) scheduleInkCheck();
}

function bindInkPad(): void {
  inkObserver?.disconnect();
  inkObserver = null;
  const canvas = document.querySelector<HTMLCanvasElement>("#ink-canvas");
  if (!canvas) return;
  const paint = () => paintInk(canvas);
  paint();
  if (typeof ResizeObserver !== "undefined") {
    inkObserver = new ResizeObserver(paint);
    inkObserver.observe(canvas);
  }
  canvas.addEventListener("pointerdown", onInkDown);
  canvas.addEventListener("pointermove", onInkMove);
  canvas.addEventListener("pointerup", onInkUp);
  canvas.addEventListener("pointercancel", onInkUp);
}

async function checkInk(): Promise<void> {
  if (inkBusy || locked || screen !== "practice" || !problem || inkLive.size > 0) return;
  const canvas = document.querySelector<HTMLCanvasElement>("#ink-canvas");
  if (!canvas || inkStrokes.length === 0) return;
  inkBusy = true;
  const generation = inkGeneration;
  const rect = canvas.getBoundingClientRect();
  const reading = readStrokes(
    inkStrokes.map((stroke) => stroke.points),
    Math.max(1, Math.round(rect.width)),
    Math.max(1, Math.round(rect.height)),
    inkRadius(canvas),
  );
  try {
    if (!reading.ok) {
      clearInk();
      paintInk(canvas);
      await speak(INK_RETRY, "gentle");
      return;
    }
    const seen = document.querySelector<HTMLElement>("#ink-seen");
    if (seen) {
      seen.hidden = false;
      seen.textContent = `I see ${reading.value}`;
    }
    showTyped(String(reading.value));
    announce(`I see ${reading.value}`);
    const status = await speak(`I see ${reading.value}`, "question");
    if (generation !== inkGeneration || screen !== "practice") {
      const overlay = document.querySelector<HTMLElement>("#ink-seen");
      if (overlay) overlay.hidden = true;
      return;
    }
    if (status !== "ok") await delay(700);
    if (generation !== inkGeneration || screen !== "practice") return;
    await submitAnswer(reading.value);
  } finally {
    inkBusy = false;
    if (screen === "practice" && inkStrokes.length > 0 && inkLive.size === 0 && !locked) scheduleInkCheck();
  }
}

app.addEventListener("change", (event) => {
  const target = event.target;
  if (target instanceof HTMLSelectElement && target.id === "voice-pick" && target.value) {
    saveVoiceUri(target.value);
  } else if (target instanceof HTMLInputElement && target.id === "pencil-answers") {
    profile = { ...profile, keyboardAnswers: target.checked };
    saveProfile(profile);
  }
});

app.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.id === "child-name") {
    profile = { ...profile, name: target.value.slice(0, 40) };
    saveProfile(profile);
  } else if (target.id === "child-age") {
    const age = Number(target.value);
    if (Number.isInteger(age) && age >= 2 && age <= 8) {
      profile = { ...profile, age };
      saveProfile(profile);
    }
  }
});

app.addEventListener("click", (event) => {
  const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-act]");
  if (!hit || !hit.dataset.act) return;
  const act = hit.dataset.act;
  if (act === "answer") {
    void submitAnswer(Number(hit.dataset.value));
  } else if (act === "record") {
    void captureName();
  } else if (act === "replay-hello") {
    greetingStarted = true;
    void speak(GREETING);
  } else if (act === "replay") {
    if (problem) void sayQuestion(problem);
  } else if (act === "play-name") {
    unlockAudio();
    if (nameBlob) void playBlob(nameBlob);
  } else if (act === "hear") {
    void hearAnswer();
  } else if (act === "level") {
    const level = Number(hit.dataset.level);
    if (level === 1 || level === 2 || level === 3 || level === 4 || level === 5) {
      profile = { ...profile, level };
      saveProfile(profile);
      render();
    }
  } else if (act === "age") {
    const delta = Number(hit.dataset.delta);
    const age = Math.min(8, Math.max(2, profile.age + delta));
    profile = { ...profile, age };
    saveProfile(profile);
    render();
  } else if (act === "level-up") {
    void goUp();
  } else if (act === "test-voice") {
    void speak("Hi! Let's count together.", "praise");
  } else if (act === "home") {
    goHome();
  } else if (act === "resume") {
    resumePractice();
  } else if (act === "ink-clear") {
    clearInk();
    const canvas = document.querySelector<HTMLCanvasElement>("#ink-canvas");
    if (canvas) paintInk(canvas);
  } else if (act === "ink-check") {
    void checkInk();
  } else if (act === "update-app") {
    void checkForUpdate();
  } else if (act === "again") {
    playAgain();
  }
});

function playAgain(): void {
  silence();
  stopPlayback();
  answerStop?.();
  answerStop = null;
  profile = { ...profile, level: sessionStartLevel };
  saveProfile(profile);
  feedbackToken += 1;
  startPractice();
}

window.addEventListener("keydown", (event) => {
  if (screen !== "practice" || locked) return;
  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
  if (event.key === "Enter" && problem && showPencilAnswer(profile.keyboardAnswers, problem.level) && inkStrokes.length > 0) {
    event.preventDefault();
    void checkInk();
    return;
  }
  if (/^\d$/.test(event.key)) {
    typedBuffer = (typedBuffer + event.key).slice(0, 2);
    showTyped(typedBuffer);
    window.clearTimeout(typeTimer);
    typeTimer = window.setTimeout(() => {
      const value = Number(typedBuffer);
      typedBuffer = "";
      if (Number.isInteger(value)) void submitAnswer(value);
    }, 700);
    event.preventDefault();
  } else if (event.key === "Enter" && typedBuffer !== "") {
    window.clearTimeout(typeTimer);
    const value = Number(typedBuffer);
    typedBuffer = "";
    void submitAnswer(value);
    event.preventDefault();
  } else if (event.key === "Backspace") {
    typedBuffer = typedBuffer.slice(0, -1);
    showTyped(typedBuffer);
    event.preventDefault();
  }
});

function stripFreshParam(): void {
  const url = new URL(location.href);
  if (!url.searchParams.has("fresh")) return;
  url.searchParams.delete("fresh");
  history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

function boot(): void {
  stripFreshParam();
  const sample = new URLSearchParams(location.search).get("sample");
  if (sample === "numbers" || sample === "pictures") {
    problem = sampleProblem(sample);
    profile = { ...profile, level: problem.level };
    screen = "practice";
  } else if (sample === "finish") {
    sessionStartLevel = 1;
    profile = { ...profile, level: 5 };
    resetCounts();
    solvedByLevel[1] = 4;
    solvedByLevel[2] = 4;
    solvedByLevel[3] = 4;
    solvedByLevel[4] = 4;
    solvedByLevel[5] = LEVEL_5_SOLVED;
    solvedTotal = 4 + 4 + 4 + 4 + LEVEL_5_SOLVED;
    screen = "finish";
  }
  render();
  if (screen === "start") playGreeting();
  else if (screen === "finish") void celebrateFinish(feedbackToken);
  else if (problem) void sayQuestion(problem);
  void loadNameRecording()
    .then((blob) => {
      nameBlob = blob;
      if (blob && screen === "start" && !recording) render();
    })
    .catch(() => {});
}

function watchViewport(): void {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const apply = () => {
    const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    document.documentElement.style.setProperty("--vvh", `${Math.round(viewport.height)}px`);
    document.documentElement.classList.toggle("keyboard-open", inset > 80);
  };
  viewport.addEventListener("resize", apply);
  viewport.addEventListener("scroll", apply);
  apply();
}

document.querySelector("#update-banner")?.addEventListener("click", () => {
  void checkForUpdate();
});

watchViewport();
watchVoices(() => refreshVoiceSelect());
boot();
