import type { Level } from "./problems";

export const PROFILE_KEY = "mathprac.profile.v1";

export interface Profile {
  name: string;
  age: number;
  level: Level;
}

export function defaultProfile(): Profile {
  return { name: "", age: 4, level: 1 };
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
    return { name, age, level };
  } catch {
    return fallback;
  }
}

export function loadProfile(): Profile {
  try {
    return parseProfile(localStorage.getItem(PROFILE_KEY));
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
