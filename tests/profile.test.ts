import { describe, expect, it } from "vitest";
import { GREETING, levelCompletePhrase } from "../src/copy";
import { defaultProfile, parseProfile } from "../src/profile";

describe("profile", () => {
  it("starts from a level 1 age 4 profile", () => {
    expect(defaultProfile()).toEqual({ name: "", age: 4, level: 1 });
    expect(parseProfile(null)).toEqual(defaultProfile());
    expect(parseProfile("not json")).toEqual(defaultProfile());
  });

  it("keeps a valid saved profile and drops bad fields", () => {
    expect(parseProfile(JSON.stringify({ name: "  Mia ", age: 3, level: 2 }))).toEqual({
      name: "Mia",
      age: 3,
      level: 2,
    });
    expect(parseProfile(JSON.stringify({ name: "Leo", age: 4.4, level: 5 })).age).toBe(4);
    expect(parseProfile(JSON.stringify({ name: "Leo", age: 0, level: 9 }))).toEqual({
      name: "Leo",
      age: 4,
      level: 1,
    });
    expect(parseProfile(JSON.stringify({ name: "x".repeat(80), age: 6, level: 4 })).name).toHaveLength(40);
  });
});

describe("spoken copy", () => {
  it("uses the greeting from the spec", () => {
    expect(GREETING).toBe("Hello there. What is your name?");
  });

  it("saves the name recording for the end of a level", () => {
    expect(levelCompletePhrase("Mia", true)).toBe("Great job!");
    expect(levelCompletePhrase("Mia", false)).toBe("Great job, Mia!");
    expect(levelCompletePhrase(null, false)).toBe("Great job!");
  });
});
