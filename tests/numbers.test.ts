import { describe, expect, it } from "vitest";
import { numberWord, parseSpokenNumber } from "../src/numbers";

describe("spoken numbers", () => {
  it("round-trips every answer the app can ask for", () => {
    for (let value = 0; value <= 30; value++) {
      expect(parseSpokenNumber(numberWord(value))).toBe(value);
      expect(parseSpokenNumber(String(value))).toBe(value);
    }
  });

  it("accepts digits, words, and a bit of extra speech", () => {
    expect(parseSpokenNumber("three")).toBe(3);
    expect(parseSpokenNumber("  3 ")).toBe(3);
    expect(parseSpokenNumber("twenty-one")).toBe(21);
    expect(parseSpokenNumber("twenty one")).toBe(21);
    expect(parseSpokenNumber("it's 4")).toBe(4);
    expect(parseSpokenNumber("um fourteen")).toBe(14);
    expect(parseSpokenNumber("number three")).toBe(3);
    expect(parseSpokenNumber("twenty")).toBe(20);
    expect(parseSpokenNumber("thirty")).toBe(30);
    expect(parseSpokenNumber("zero")).toBe(0);
  });

  it("accepts a lone homophone and rejects noise", () => {
    expect(parseSpokenNumber("too")).toBe(2);
    expect(parseSpokenNumber("for")).toBe(4);
    expect(parseSpokenNumber("oh")).toBe(0);
    expect(parseSpokenNumber("won")).toBe(1);
    expect(parseSpokenNumber("tree")).toBe(3);
    expect(parseSpokenNumber("")).toBeNull();
    expect(parseSpokenNumber("hello")).toBeNull();
    expect(parseSpokenNumber(null)).toBeNull();
    expect(parseSpokenNumber("apple")).toBeNull();
  });
});
