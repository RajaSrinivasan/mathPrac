import "./style.css";
import { registerSW } from "virtual:pwa-register";
import {
  GREETING,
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
import { loadProfile, saveProfile, showKeyboardAnswer, type Profile } from "./profile";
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

if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return;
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

function focusAnswerBox(): void {
  if (!problem || screen !== "practice") return;
  if (!showKeyboardAnswer(profile.keyboardAnswers, problem.level)) return;
  document.querySelector<HTMLInputElement>("#answer-box")?.focus({ preventScroll: true });
}

function sayQuestion(current: Problem): Promise<SpeakStatus> {
  document.querySelector<HTMLInputElement>("#answer-box")?.blur();
  return speakPhrases(questionPhrases(current), "question").then((status) => {
    if (problem === current && screen === "practice" && feedback !== "wrong") focusAnswerBox();
    return status;
  });
}

function render(): void {
  app.dataset.screen = screen;
  app.className = `app screen-${screen}${locked ? " locked" : ""}`;
  if (screen === "start") app.innerHTML = renderStart();
  else if (screen === "finish") app.innerHTML = renderFinish();
  else app.innerHTML = renderPractice();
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
          <input id="keyboard-answers" type="checkbox" ${profile.keyboardAnswers ? "checked" : ""} />
          <span>Keyboard answer box (levels 3–5)</span>
        </label>
        ${canResume ? `<button type="submit" class="new-game">New game</button>` : ""}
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
  const useKeyboard = showKeyboardAnswer(profile.keyboardAnswers, problem.level);
  const buttons = useKeyboard
    ? ""
    : choices
        .map(
          (value) =>
            `<button type="button" class="num-btn tone-${value % 10}" data-act="answer" data-value="${value}" aria-label="${value}">${value}</button>`,
        )
        .join("");
  const typed = useKeyboard
    ? `<form class="typed" id="typed-answer">
        <input id="answer-box" inputmode="numeric" pattern="[0-9]*" enterkeyhint="done" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Type the answer" />
        <button type="submit" class="check" aria-label="Check">Check</button>
      </form>`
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
        ${typed}
        ${useKeyboard ? "" : `<div class="pad ${padClass}" role="group" aria-label="Answer">${buttons}${mic}</div>`}
        ${useKeyboard && mic ? `<div class="typed-mic">${mic}</div>` : ""}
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
      focusAnswerBox();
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
  const form = event.target;
  if (form instanceof HTMLFormElement && form.id === "typed-answer") {
    submitTypedBox();
    return;
  }
  if (screen !== "start") return;
  const submitter = event.submitter;
  if (canResume && !(submitter instanceof HTMLButtonElement && submitter.classList.contains("new-game"))) return;
  startPractice();
});

function submitTypedBox(): void {
  const box = document.querySelector<HTMLInputElement>("#answer-box");
  if (!box) return;
  const digits = box.value.replace(/\D/g, "");
  box.value = "";
  if (!digits) return;
  void submitAnswer(Number(digits));
}

app.addEventListener("change", (event) => {
  const target = event.target;
  if (target instanceof HTMLSelectElement && target.id === "voice-pick" && target.value) {
    saveVoiceUri(target.value);
  } else if (target instanceof HTMLInputElement && target.id === "keyboard-answers") {
    profile = { ...profile, keyboardAnswers: target.checked };
    saveProfile(profile);
  }
});

app.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.id === "answer-box") {
    const clean = target.value.replace(/\D/g, "").slice(0, 2);
    if (clean !== target.value) target.value = clean;
    return;
  }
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
  } else if (act === "check") {
    submitTypedBox();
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
  if (target instanceof HTMLInputElement && target.id === "answer-box") return;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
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

function boot(): void {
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

watchViewport();
watchVoices(() => refreshVoiceSelect());
boot();
