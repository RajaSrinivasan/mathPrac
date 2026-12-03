import type { Level } from "./problems";
import { VOICE_STORAGE_KEY } from "./voices";

export const PROFILE_KEY = "mathprac.profile.v2";
const LEGACY_PROFILE_KEY = "mathprac.profile.v1";

/** Keys from older builds that must not be read back into a new session. */
export function staleStorageKeys(keys: readonly string[]): string[] {
  return keys.filter((key) => key.startsWith("mathprac.") && key !== PROFILE_KEY && key !== VOICE_STORAGE_KEY);
}

export interface Profile {
  name: string;
  age: number;
  level: Level;
  /** Parent option: a number box for levels 3–5. Off unless saved as true. */
  keyboardAnswers: boolean;
}

export function defaultProfile(): Profile {
  return { name: "", age: 4, level: 1, keyboardAnswers: false };
}

/** The typed answer box is only for levels 3–5, and only when a parent turned it on. */
export function showKeyboardAnswer(enabled: boolean, level: Level): boolean {
  return enabled && level >= 3;
}

function isLevel(value: unknown): value is Level {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5;
}

export function parseProfile(raw: string | null | undefined): Profile {
  const fallback = defaultProfile();
  if (!raw) return fallback;
  try {
    const data = JSON.parse(raw) as Partial<Profile>;
    const name = typeof data.name === "string" ? data.name.trim().slice(0, 40) : "";
    const age =
      typeof data.age === "number" && Number.isFinite(data.age) && data.age >= 2 && data.age <= 8
        ? Math.round(data.age)
        : fallback.age;
    const level = isLevel(data.level) ? data.level : fallback.level;
    return { name, age, level, keyboardAnswers: data.keyboardAnswers === true };
  } catch {
    return fallback;
  }
}

function storageKeys(): string[] {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key) keys.push(key);
  }
  return keys;
}

export function loadProfile(): Profile {
  try {
    const current = localStorage.getItem(PROFILE_KEY);
    const legacy = localStorage.getItem(LEGACY_PROFILE_KEY);
    const profile = parseProfile(current ?? legacy);
    if (!current) saveProfile(profile);
    for (const key of staleStorageKeys(storageKeys())) localStorage.removeItem(key);
    return profile;
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* Private mode and some embedded webviews refuse storage. The session still runs. */
  }
}
