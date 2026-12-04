import { conv1b, conv1w, conv2b, conv2w, fcb, fcw } from "./ink-model";

export interface StrokePoint {
  x: number;
  y: number;
}

export interface InkImage {
  width: number;
  height: number;
  /** Row-major, 1 where the child drew. */
  ink: Uint8Array;
}

export interface DigitGuess {
  digit: number;
  /** Softmax probability of the chosen digit. */
  confidence: number;
  /** Gap between the best and second-best probabilities. */
  margin: number;
}

export interface InkReading {
  ok: boolean;
  value: number;
  confidence: number;
  digits: number[];
}

/** Below this, the mark is too unsure to count as a wrong answer. */
export const MIN_DIGIT_CONFIDENCE = 0.6;
export const MIN_DIGIT_MARGIN = 0.15;

/** Quiet moment after the pencil lifts before the pad reads the number. */
export const INK_IDLE_MS = 1200;

const MNIST = 28;
const MNIST_BOX = 20;

/** A pen that is touching the screen should ignore a palm (touch) stroke. */
export function allowInkPointer(pointerType: string, penActive: boolean): boolean {
  if (pointerType === "touch" && penActive) return false;
  return pointerType === "pen" || pointerType === "touch" || pointerType === "mouse";
}

export function rasterizeStrokes(
  strokes: readonly (readonly StrokePoint[])[],
  width: number,
  height: number,
  radius: number,
): InkImage {
  const ink = new Uint8Array(Math.max(0, width) * Math.max(0, height));
  const brush = Math.max(1, radius);
  const brush2 = brush * brush;

  function stamp(x: number, y: number): void {
    const x0 = Math.max(0, Math.floor(x - brush));
    const x1 = Math.min(width - 1, Math.ceil(x + brush));
    const y0 = Math.max(0, Math.floor(y - brush));
    const y1 = Math.min(height - 1, Math.ceil(y + brush));
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x;
        const dy = yy + 0.5 - y;
        if (dx * dx + dy * dy <= brush2) ink[yy * width + xx] = 1;
      }
    }
  }

  function line(from: StrokePoint, to: StrokePoint): void {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / (brush * 0.45)));
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      stamp(from.x + dx * t, from.y + dy * t);
    }
  }

  for (const stroke of strokes) {
    if (stroke.length === 1) stamp(stroke[0].x, stroke[0].y);
    for (let index = 1; index < stroke.length; index++) line(stroke[index - 1], stroke[index]);
  }
  return { width, height, ink };
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function components(image: InkImage): Bounds[] {
  const { width, height, ink } = image;
  const seen = new Uint8Array(ink.length);
  const boxes: Bounds[] = [];
  const stack: number[] = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue;
    let left = width;
    let top = height;
    let right = 0;
    let bottom = 0;
    let count = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const here = stack.pop() as number;
      const x = here % width;
      const y = Math.floor(here / width);
      count += 1;
      if (x < left) left = x;
      if (y < top) top = y;
      if (x + 1 > right) right = x + 1;
      if (y + 1 > bottom) bottom = y + 1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (!ink[next] || seen[next]) continue;
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    if (count >= 6 && right - left >= 2 && bottom - top >= 2) boxes.push({ left, top, right, bottom });
  }
  return boxes;
}

function horizontalGap(a: Bounds, b: Bounds): number {
  if (a.right <= b.left) return b.left - a.right;
  if (b.right <= a.left) return a.left - b.right;
  return 0;
}

/** Pieces of one wobbly digit sit close together. A real gap keeps two digits apart. */
function mergeDigits(boxes: Bounds[]): Bounds[] {
  const groups = boxes.map((box) => ({ ...box }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < groups.length && !changed; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const a = groups[i];
        const b = groups[j];
        const height = Math.max(a.bottom - a.top, b.bottom - b.top);
        if (horizontalGap(a, b) > Math.max(2, 0.42 * height)) continue;
        groups[i] = {
          left: Math.min(a.left, b.left),
          top: Math.min(a.top, b.top),
          right: Math.max(a.right, b.right),
          bottom: Math.max(a.bottom, b.bottom),
        };
        groups.splice(j, 1);
        changed = true;
        break;
      }
    }
  }
  groups.sort((a, b) => a.left - b.left);
  return groups;
}

function crop(image: InkImage, box: Bounds): InkImage {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      ink[y * width + x] = image.ink[(box.top + y) * image.width + box.left + x];
    }
  }
  return { width, height, ink };
}

/** Split a drawing into one or two digit pictures, left to right. */
export function segmentDigits(image: InkImage): InkImage[] {
  if (image.width <= 0 || image.height <= 0) return [];
  return mergeDigits(components(image)).map((box) => crop(image, box));
}

/**
 * Fit one digit the way MNIST does: the long side becomes 20 pixels,
 * then the center of mass is shifted to the middle of a 28x28 box.
 */
export function toMnist(image: InkImage): Float32Array {
  const out = new Float32Array(MNIST * MNIST);
  let left = image.width;
  let top = image.height;
  let right = 0;
  let bottom = 0;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (!image.ink[y * image.width + x]) continue;
      if (x < left) left = x;
      if (y < top) top = y;
      if (x + 1 > right) right = x + 1;
      if (y + 1 > bottom) bottom = y + 1;
    }
  }
  if (right <= left || bottom <= top) return out;
  const boxW = right - left;
  const boxH = bottom - top;
  const scale = MNIST_BOX / Math.max(boxW, boxH);
  const drawnW = boxW * scale;
  const drawnH = boxH * scale;
  const originX = (MNIST - drawnW) / 2;
  const originY = (MNIST - drawnH) / 2;
  for (let y = 0; y < MNIST; y++) {
    for (let x = 0; x < MNIST; x++) {
      const sx = left + (x + 0.5 - originX) / scale;
      const sy = top + (y + 0.5 - originY) / scale;
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      if (ix < 0 || iy < 0 || ix >= image.width || iy >= image.height) continue;
      if (image.ink[iy * image.width + ix]) out[y * MNIST + x] = 1;
    }
  }
  let mass = 0;
  let momentX = 0;
  let momentY = 0;
  for (let y = 0; y < MNIST; y++) {
    for (let x = 0; x < MNIST; x++) {
      const value = out[y * MNIST + x];
      mass += value;
      momentX += value * (x + 0.5);
      momentY += value * (y + 0.5);
    }
  }
  if (mass === 0) return out;
  const shiftX = Math.round(MNIST / 2 - momentX / mass);
  const shiftY = Math.round(MNIST / 2 - momentY / mass);
  if (shiftX === 0 && shiftY === 0) return out;
  const shifted = new Float32Array(MNIST * MNIST);
  for (let y = 0; y < MNIST; y++) {
    const fromY = y - shiftY;
    if (fromY < 0 || fromY >= MNIST) continue;
    for (let x = 0; x < MNIST; x++) {
      const fromX = x - shiftX;
      if (fromX < 0 || fromX >= MNIST) continue;
      shifted[y * MNIST + x] = out[fromY * MNIST + fromX];
    }
  }
  return shifted;
}

function reluInto(values: Float32Array): void {
  for (let index = 0; index < values.length; index++) {
    if (values[index] < 0) values[index] = 0;
  }
}

function conv2d(
  input: Float32Array,
  inH: number,
  inW: number,
  inC: number,
  weight: Float32Array,
  bias: Float32Array,
  outC: number,
  kernel: number,
): { data: Float32Array; height: number; width: number } {
  const outH = inH - kernel + 1;
  const outW = inW - kernel + 1;
  const data = new Float32Array(outC * outH * outW);
  for (let oc = 0; oc < outC; oc++) {
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        let sum = bias[oc];
        for (let ic = 0; ic < inC; ic++) {
          for (let ky = 0; ky < kernel; ky++) {
            const inRow = (ic * inH + y + ky) * inW;
            const weightRow = ((oc * inC + ic) * kernel + ky) * kernel;
            for (let kx = 0; kx < kernel; kx++) sum += input[inRow + x + kx] * weight[weightRow + kx];
          }
        }
        data[(oc * outH + y) * outW + x] = sum;
      }
    }
  }
  return { data, height: outH, width: outW };
}

function maxPool2(input: Float32Array, height: number, width: number, channels: number): { data: Float32Array; height: number; width: number } {
  const outH = Math.floor(height / 2);
  const outW = Math.floor(width / 2);
  const data = new Float32Array(channels * outH * outW);
  for (let c = 0; c < channels; c++) {
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const row = (c * height + y * 2) * width + x * 2;
        const next = row + width;
        const a = input[row];
        const b = input[row + 1];
        const c0 = input[next];
        const d = input[next + 1];
        let best = a;
        if (b > best) best = b;
        if (c0 > best) best = c0;
        if (d > best) best = d;
        data[(c * outH + y) * outW + x] = best;
      }
    }
  }
  return { data, height: outH, width: outW };
}

function softmax(logits: Float32Array): Float32Array {
  let peak = logits[0];
  for (let index = 1; index < logits.length; index++) if (logits[index] > peak) peak = logits[index];
  const out = new Float32Array(logits.length);
  let sum = 0;
  for (let index = 0; index < logits.length; index++) {
    const value = Math.exp(logits[index] - peak);
    out[index] = value;
    sum += value;
  }
  for (let index = 0; index < out.length; index++) out[index] /= sum;
  return out;
}

/** Classify one 28x28 binary digit. Pixel 1 is ink. */
export function classifyDigit(pixels: ArrayLike<number>): DigitGuess {
  const input = pixels instanceof Float32Array ? pixels : Float32Array.from(pixels);
  const first = conv2d(input, 28, 28, 1, conv1w, conv1b, 8, 5);
  reluInto(first.data);
  const pooled1 = maxPool2(first.data, first.height, first.width, 8);
  const second = conv2d(pooled1.data, pooled1.height, pooled1.width, 8, conv2w, conv2b, 16, 5);
  reluInto(second.data);
  const pooled2 = maxPool2(second.data, second.height, second.width, 16);
  const flat = pooled2.data;
  const logits = new Float32Array(10);
  const width = flat.length;
  for (let digit = 0; digit < 10; digit++) {
    let sum = fcb[digit];
    const row = digit * width;
    for (let index = 0; index < width; index++) sum += flat[index] * fcw[row + index];
    logits[digit] = sum;
  }
  const probs = softmax(logits);
  let digit = 0;
  let runnerUp = 1;
  if (probs[1] > probs[0]) {
    digit = 1;
    runnerUp = 0;
  }
  for (let index = 2; index < probs.length; index++) {
    if (probs[index] > probs[digit]) {
      runnerUp = digit;
      digit = index;
    } else if (probs[index] > probs[runnerUp]) runnerUp = index;
  }
  return { digit, confidence: probs[digit], margin: probs[digit] - probs[runnerUp] };
}

export function readInkImage(image: InkImage): InkReading {
  const parts = segmentDigits(image);
  if (parts.length === 0 || parts.length > 2) return { ok: false, value: 0, confidence: 0, digits: [] };
  const digits: number[] = [];
  let confidence = 1;
  for (const part of parts) {
    const guess = classifyDigit(toMnist(part));
    if (guess.confidence < MIN_DIGIT_CONFIDENCE || guess.margin < MIN_DIGIT_MARGIN) {
      return { ok: false, value: 0, confidence: guess.confidence, digits };
    }
    digits.push(guess.digit);
    confidence = Math.min(confidence, guess.confidence);
  }
  const value = digits.length === 1 ? digits[0] : digits[0] * 10 + digits[1];
  return { ok: true, value, confidence, digits };
}

export function readStrokes(
  strokes: readonly (readonly StrokePoint[])[],
  width: number,
  height: number,
  radius: number,
): InkReading {
  return readInkImage(rasterizeStrokes(strokes, width, height, radius));
}
