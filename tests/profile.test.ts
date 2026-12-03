import { describe, expect, it } from "vitest";
import {
  GREETING,
  LEVEL_END_PAUSE_MS,
  PRAISE_PAUSE_MS,
  finishLead,
  finishTotalPhrase,
  levelCompletePhrase,
} from "../src/copy";
import { courseFinished, LEVEL_5_SOLVED } from "../src/problems";
import { PROFILE_KEY, defaultProfile, parseProfile, showKeyboardAnswer, staleStorageKeys } from "../src/profile";
import { VOICE_STORAGE_KEY } from "../src/voices";

describe("profile", () => {
  it("starts from a level 1 age 4 profile", () => {
    expect(defaultProfile()).toEqual({ name: "", age: 4, level: 1, keyboardAnswers: false });
    expect(parseProfile(null)).toEqual(defaultProfile());
    expect(parseProfile("not json")).toEqual(defaultProfile());
  });

  it("keeps a valid saved profile and drops bad fields", () => {
    expect(parseProfile(JSON.stringify({ name: "  Mia ", age: 3, level: 2 }))).toEqual({
      name: "Mia",
      age: 3,
      level: 2,
      keyboardAnswers: false,
    });
    expect(parseProfile(JSON.stringify({ name: "Mia", age: 4, level: 3, keyboardAnswers: true })).keyboardAnswers).toBe(
      true,
    );
    expect(parseProfile(JSON.stringify({ name: "Leo", age: 4.4, level: 5 })).age).toBe(4);
    expect(parseProfile(JSON.stringify({ name: "Leo", age: 0, level: 9 }))).toEqual({
      name: "Leo",
      age: 4,
      level: 1,
      keyboardAnswers: false,
    });
    expect(parseProfile(JSON.stringify({ name: "x".repeat(80), age: 6, level: 4 })).name).toHaveLength(40);
  });
});

describe("spoken copy", () => {
  it("uses the greeting from the spec", () => {
    expect(GREETING).toBe("Hello there. What is your name?");
  });

  it("says Good job, then the recording, then leaves a pause", () => {
    expect(levelCompletePhrase("Jane", true)).toBe("Good job!");
    expect(levelCompletePhrase("Jane", false)).toBe("Good job, Jane!");
    expect(levelCompletePhrase(null, false)).toBe("Good job!");
    expect(PRAISE_PAUSE_MS).toBeGreaterThanOrEqual(1000);
    expect(PRAISE_PAUSE_MS).toBeLessThanOrEqual(1500);
    expect(LEVEL_END_PAUSE_MS).toBeGreaterThanOrEqual(1000);
    expect(LEVEL_END_PAUSE_MS).toBeLessThanOrEqual(1500);
  });

  it("congratulates the total after Great job", () => {
    expect(finishLead("Jane", true)).toBe("Great job!");
    expect(finishLead("Jane", false)).toBe("Great job, Jane!");
    expect(finishLead(null, false)).toBe("Great job!");
    expect(finishTotalPhrase(12)).toBe("You solved 12 problems!");
    expect(finishTotalPhrase(1)).toBe("You solved 1 problem!");
    expect(courseFinished(5, LEVEL_5_SOLVED)).toBe(true);
    expect(courseFinished(5, LEVEL_5_SOLVED - 1)).toBe(false);
    expect(courseFinished(4, 20)).toBe(false);
  });

  it("shows the keyboard box only for levels 3 to 5 when a parent enabled it", () => {
    expect(showKeyboardAnswer(false, 5)).toBe(false);
    expect(showKeyboardAnswer(true, 1)).toBe(false);
    expect(showKeyboardAnswer(true, 2)).toBe(false);
    expect(showKeyboardAnswer(true, 3)).toBe(true);
    expect(showKeyboardAnswer(true, 4)).toBe(true);
    expect(showKeyboardAnswer(true, 5)).toBe(true);
    expect(defaultProfile().keyboardAnswers).toBe(false);
  });

  it("drops leftover storage from older builds", () => {
    expect(staleStorageKeys([PROFILE_KEY, VOICE_STORAGE_KEY, "mathprac.profile.v1", "mathprac.deal", "other"])).toEqual([
      "mathprac.profile.v1",
      "mathprac.deal",
    ]);
  });
});
