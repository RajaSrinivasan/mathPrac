import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import {
  INK_IDLE_MS,
  MIN_DIGIT_CONFIDENCE,
  allowInkPointer,
  classifyDigit,
  readInkImage,
  segmentDigits,
  toMnist,
  type InkImage,
} from "../src/ink";
import { digitSamples } from "./digit-samples";

function image(width: number, height: number, fill: (x: number, y: number) => boolean): InkImage {
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) ink[y * width + x] = fill(x, y) ? 1 : 0;
  }
  return { width, height, ink };
}

function block(left: number, top: number, right: number, bottom: number): (x: number, y: number) => boolean {
  return (x, y) => x >= left && x < right && y >= top && y < bottom;
}

function samplePixels(encoded: string): Uint8Array {
  return Uint8Array.from(Buffer.from(encoded, "base64"));
}

describe("ink segmentation", () => {
  it("finds nothing in an empty pad", () => {
    expect(segmentDigits(image(40, 20, () => false))).toEqual([]);
  });

  it("ignores a speck and keeps one digit", () => {
    const pad = image(60, 40, (x, y) => block(8, 6, 24, 32)(x, y) || (x === 50 && y === 4));
    const parts = segmentDigits(pad);
    expect(parts).toHaveLength(1);
    expect(parts[0].width).toBe(16);
    expect(parts[0].height).toBe(26);
  });

  it("splits two digits that have a wide horizontal gap", () => {
    const pad = image(80, 30, (x, y) => block(4, 4, 18, 26)(x, y) || block(50, 4, 66, 26)(x, y));
    const parts = segmentDigits(pad);
    expect(parts.map((part) => part.width)).toEqual([14, 16]);
    expect(parts[0].ink.some((value) => value === 1)).toBe(true);
    expect(parts[1].ink[0]).toBe(1);
  });

  it("keeps the two strokes of one digit together when they almost touch", () => {
    const pad = image(40, 36, (x, y) => block(4, 4, 12, 30)(x, y) || block(16, 14, 32, 22)(x, y));
    expect(segmentDigits(pad)).toHaveLength(1);
  });

  it("centers a digit in the MNIST box", () => {
    const pad = image(48, 48, block(2, 3, 12, 22));
    const fitted = toMnist(pad);
    let mass = 0;
    let momentX = 0;
    let momentY = 0;
    for (let y = 0; y < 28; y++) {
      for (let x = 0; x < 28; x++) {
        const value = fitted[y * 28 + x];
        mass += value;
        momentX += value * (x + 0.5);
        momentY += value * (y + 0.5);
      }
    }
    expect(mass).toBeGreaterThan(20);
    expect(momentX / mass).toBeGreaterThan(11);
    expect(momentX / mass).toBeLessThan(17);
    expect(momentY / mass).toBeGreaterThan(11);
    expect(momentY / mass).toBeLessThan(17);
  });

  it("ignores a palm touch while a pencil is down", () => {
    expect(allowInkPointer("touch", true)).toBe(false);
    expect(allowInkPointer("pen", true)).toBe(true);
    expect(allowInkPointer("touch", false)).toBe(true);
    expect(allowInkPointer("mouse", false)).toBe(true);
    expect(INK_IDLE_MS).toBe(1200);
  });
});

describe("digit recognition", () => {
  it("reads sample digit bitmaps", () => {
    expect(digitSamples.length).toBeGreaterThanOrEqual(10);
    for (const sample of digitSamples) {
      const pixels = samplePixels(sample.pixels);
      expect(pixels).toHaveLength(28 * 28);
      const guess = classifyDigit(pixels);
      expect(guess.digit).toBe(sample.digit);
      expect(guess.confidence).toBeGreaterThanOrEqual(MIN_DIGIT_CONFIDENCE);
    }
  });

  it("reads a 1 and a 0 side by side as ten", () => {
    const one = digitSamples.find((sample) => sample.digit === 1);
    const zero = digitSamples.find((sample) => sample.digit === 0);
    expect(one).toBeTruthy();
    expect(zero).toBeTruthy();
    const left = samplePixels(one!.pixels);
    const right = samplePixels(zero!.pixels);
    const gap = 20;
    const width = 28 + gap + 28;
    const pad = image(width, 28, (x, y) => {
      if (x < 28) return left[y * 28 + x] > 0;
      if (x >= 28 + gap) return right[y * 28 + (x - 28 - gap)] > 0;
      return false;
    });
    const reading = readInkImage(pad);
    expect(reading.ok).toBe(true);
    expect(reading.digits).toEqual([1, 0]);
    expect(reading.value).toBe(10);
  });

  it("does not guess when there are more than two separate digits", () => {
    const pad = image(120, 24, (x, y) => {
      const column = Math.floor(x / 40);
      return column <= 2 && x % 40 >= 4 && x % 40 < 18 && y >= 2 && y < 20;
    });
    expect(segmentDigits(pad)).toHaveLength(3);
    expect(readInkImage(pad).ok).toBe(false);
  });
});
