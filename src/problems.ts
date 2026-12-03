import { FOODS, foodById, type Food } from "./foods";
import { numberWord } from "./numbers";

export const LEVELS = [1, 2, 3, 4, 5] as const;
export type Level = (typeof LEVELS)[number];
export type Operator = "+" | "-";
export type Presentation = "numbers" | "pictures";

export interface Problem {
  level: Level;
  presentation: Presentation;
  operator: Operator;
  operands: number[];
  answer: number;
  foodId: string;
}

/** Session memory so a run can vary answers and alternate pictures with numerals. */
export interface DealState {
  presentation: Presentation;
  lastAnswer: number | null;
  recentKeys: string[];
  bags: Target[][];
}

interface Target {
  answer: number;
  operator: Operator;
  /** Prefer a sum that includes a zero so addition still shows 0 next to a bigger number. */
  zero: boolean;
}

const RECENT_LIMIT = 5;

/** Correct answers at level 5 that end the whole session. */
export const LEVEL_5_SOLVED = 12;

export function courseFinished(level: Level, solvedAtLevel: number): boolean {
  return level === 5 && solvedAtLevel >= LEVEL_5_SOLVED;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function initialDeal(presentation: Presentation = "pictures"): DealState {
  return {
    presentation,
    lastAnswer: null,
    recentKeys: [],
    bags: [[], [], [], [], [], []],
  };
}

export function answerSpan(level: Level): { min: number; max: number } {
  switch (level) {
    case 1:
      return { min: 2, max: 10 };
    case 2:
      return { min: 2, max: 20 };
    case 3:
      return { min: 0, max: 20 };
    case 4:
      return { min: 0, max: 30 };
    case 5:
      return { min: 0, max: 20 };
    default: {
      const never: never = level;
      return never;
    }
  }
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(rng() * (index + 1));
    const current = copy[index] as T;
    copy[index] = copy[swapIndex] as T;
    copy[swapIndex] = current;
  }
  return copy;
}

function pushCopies(bag: Target[], answer: number, copies: number, operator: Operator, zero = false): void {
  for (let index = 0; index < copies; index++) bag.push({ answer, operator, zero });
}

/** Every legal answer appears. Small answers get one copy; larger answers get several. */
function bagFor(level: Level): Target[] {
  const bag: Target[] = [];
  switch (level) {
    case 1:
      for (let answer = 2; answer <= 10; answer++) {
        pushCopies(bag, answer, answer <= 3 ? 1 : answer <= 5 ? 3 : 4, "+");
      }
      break;
    case 2:
      for (let answer = 2; answer <= 20; answer++) {
        const copies = answer <= 6 ? 1 : answer <= 11 ? 2 : answer <= 16 ? 4 : 5;
        pushCopies(bag, answer, copies, "+");
      }
      break;
    case 3:
      // About 30% addition (24 of 78). Subtraction stays strictly positive.
      for (const [answer, copies] of [
        [1, 2],
        [2, 2],
        [3, 6],
        [4, 11],
        [5, 11],
        [6, 9],
        [7, 7],
        [8, 4],
        [9, 2],
      ] as const) {
        pushCopies(bag, answer, copies, "-");
      }
      for (let answer = 0; answer <= 20; answer++) pushCopies(bag, answer, 1, "+");
      pushCopies(bag, 10, 1, "+", true);
      pushCopies(bag, 18, 1, "+");
      pushCopies(bag, 20, 1, "+");
      break;
    case 4:
      pushCopies(bag, 0, 2, "+");
      pushCopies(bag, 1, 1, "+");
      pushCopies(bag, 2, 1, "+");
      for (let answer = 3; answer <= 14; answer++) pushCopies(bag, answer, 1, "+");
      for (let answer = 15; answer <= 20; answer++) pushCopies(bag, answer, 3, "+");
      for (let answer = 21; answer <= 30; answer++) pushCopies(bag, answer, 4, "+");
      for (const answer of [16, 18, 18, 20, 20]) pushCopies(bag, answer, 1, "+", true);
      break;
    case 5:
      // Half addition, half subtraction. Subtraction may reach 0.
      for (const [answer, copies] of [
        [0, 5],
        [1, 1],
        [2, 1],
        [3, 2],
        [4, 3],
        [5, 3],
        [6, 3],
        [7, 2],
        [8, 2],
        [9, 2],
      ] as const) {
        pushCopies(bag, answer, copies, "-");
      }
      for (let answer = 0; answer <= 20; answer++) pushCopies(bag, answer, 1, "+");
      pushCopies(bag, 10, 1, "+", true);
      pushCopies(bag, 18, 1, "+");
      pushCopies(bag, 20, 1, "+");
      break;
    default: {
      const never: never = level;
      return never;
    }
  }
  return bag;
}

function additionPairs(sum: number, low: number, high: number): number[][] {
  const pairs: number[][] = [];
  for (let left = low; left <= high; left++) {
    const right = sum - left;
    if (right >= low && right <= high) pairs.push([left, right]);
  }
  return pairs;
}

function subtractionPairs(difference: number): number[][] {
  const pairs: number[][] = [];
  for (let subtrahend = 1; subtrahend <= 10; subtrahend++) {
    const minuend = subtrahend + difference;
    if (minuend >= 1 && minuend <= 10) pairs.push([minuend, subtrahend]);
  }
  return pairs;
}

function tripleSums(sum: number, wantZero: boolean): number[][] {
  const triples: number[][] = [];
  for (let first = 0; first <= 10; first++) {
    for (let second = 0; second <= 10; second++) {
      const third = sum - first - second;
      if (third < 0 || third > 10) continue;
      const values = [first, second, third];
      if (wantZero && !values.includes(0)) continue;
      triples.push(values);
    }
  }
  return triples;
}

function operandChoices(level: Level, target: Target): number[][] {
  if (target.operator === "-") return subtractionPairs(target.answer);
  if (level === 4) return tripleSums(target.answer, target.zero);
  const low = level === 1 ? 1 : level === 2 ? 1 : 0;
  const high = level === 1 ? 5 : 10;
  const pairs = additionPairs(target.answer, low, high);
  return target.zero ? pairs.filter((pair) => pair.includes(0)) : pairs;
}

/** Keep the splits whose numbers sit nearest the top of the range. */
function preferred(choices: number[][]): number[][] {
  if (choices.length === 0) return [];
  const score = (values: number[]) => {
    const ones = values.filter((value) => value === 1).length;
    const tiny = values.filter((value) => value === 1 || value === 2).length;
    const zeros = values.filter((value) => value === 0).length;
    const high = values.filter((value) => value >= 6).length;
    const floor = Math.min(...values);
    return high * 50 + floor * 8 - ones * 40 - tiny * 12 - zeros * 200;
  };
  const best = Math.max(...choices.map(score));
  const top = choices.filter((values) => score(values) >= best - 8);
  return top.length > 0 ? top : choices;
}

export function problemKey(operator: Operator, operands: number[]): string {
  const ordered = operator === "+" ? [...operands].sort((left, right) => left - right) : operands;
  return `${operator}:${ordered.join(",")}`;
}

function expectedAnswer(operator: Operator, operands: number[]): number {
  if (operator === "+") return operands.reduce((sum, value) => sum + value, 0);
  return operands[0] - operands[1];
}

export function dealProblem(
  level: Level,
  state: DealState,
  rng: () => number = Math.random,
): { problem: Problem; state: DealState } {
  const bags = state.bags.map((bag) => bag.slice());
  let bag = bags[level] ?? [];
  const skipped: Target[] = [];
  let picked: { operator: Operator; operands: number[] } | null = null;

  const refill = () => {
    bag = shuffle(bagFor(level), rng);
  };

  if (bag.length === 0) refill();

  for (let guard = 0; guard < 100 && !picked; guard++) {
    const index = bag.findIndex((target) => target.answer !== state.lastAnswer);
    if (index < 0) {
      bag = shuffle(bagFor(level), rng).concat(skipped.splice(0));
      continue;
    }
    const target = bag[index] as Target;
    bag = bag.slice(0, index).concat(bag.slice(index + 1));
    const options = shuffle(preferred(operandChoices(level, target)), rng);
    const fresh = options.find((operands) => !state.recentKeys.includes(problemKey(target.operator, operands)));
    if (fresh) {
      picked = { operator: target.operator, operands: fresh };
    } else if (options.length > 0 && guard > 70) {
      picked = { operator: target.operator, operands: options[0] as number[] };
    } else if (options.length > 0) {
      skipped.push(target);
    }
  }

  if (!picked || (level === 1 && picked.operator !== "+")) {
    const fallback: Target = {
      answer: level === 4 ? 18 : level === 1 ? 8 : 10,
      operator: "+",
      zero: false,
    };
    const operands = preferred(operandChoices(level === 1 ? 1 : level, fallback))[0] ?? [4, 4];
    picked = { operator: "+", operands };
  }

  bag = bag.concat(skipped);
  bags[level] = bag;
  const food = FOODS[Math.floor(rng() * FOODS.length)] ?? FOODS[0];
  const answer = expectedAnswer(picked.operator, picked.operands);
  const problem: Problem = {
    level,
    presentation: state.presentation,
    operator: picked.operator,
    operands: picked.operands,
    answer,
    foodId: food.id,
  };
  return {
    problem,
    state: {
      presentation: state.presentation === "pictures" ? "numbers" : "pictures",
      lastAnswer: answer,
      recentKeys: [...state.recentKeys, problemKey(picked.operator, picked.operands)].slice(-RECENT_LIMIT),
      bags,
    },
  };
}

export function generateProblem(
  level: Level,
  rng: () => number = Math.random,
  presentation?: Presentation,
): Problem {
  return dealProblem(level, initialDeal(presentation ?? "numbers"), rng).problem;
}

/** Buttons a child can tap for this level, including wrong choices around the real answers. */
export function answerChoices(level: Level): number[] {
  const max = level === 4 ? 30 : level === 1 ? 10 : 20;
  return Array.from({ length: max + 1 }, (_, index) => index);
}

export function problemErrors(problem: Problem): string[] {
  const errors: string[] = [];
  const { level, operator, operands, answer, presentation, foodId } = problem;

  if (!LEVELS.includes(level)) errors.push("level");
  if (presentation !== "numbers" && presentation !== "pictures") errors.push("presentation");
  if (presentation === "pictures" && !foodById(foodId)) errors.push("food");
  if (operands.some((value) => !Number.isInteger(value))) errors.push("operand");
  if (operator !== "+" && operator !== "-") errors.push("operator");

  const expected = expectedAnswer(operator, operands);
  if (answer !== expected) errors.push("answer");

  switch (level) {
    case 1:
      if (operands.length !== 2) errors.push("L1 count");
      if (operator !== "+") errors.push("L1 op");
      if (operands.some((value) => value < 1 || value > 5)) errors.push("L1 range");
      if (answer < 2) errors.push("L1 non-positive");
      break;
    case 2:
      if (operands.length !== 2) errors.push("L2 count");
      if (operator !== "+") errors.push("L2 op");
      if (operands.some((value) => value < 1 || value > 10)) errors.push("L2 range");
      if (answer < 2 || answer > 20) errors.push("L2 sum");
      break;
    case 3:
      if (operands.length !== 2) errors.push("L3 count");
      if (operator === "-") {
        if (operands.some((value) => value < 1 || value > 10)) errors.push("L3 range");
        if (answer < 1) errors.push("L3 not positive");
      } else if (operator === "+") {
        if (operands.some((value) => value < 0 || value > 10)) errors.push("L3 range");
        if (answer > 20) errors.push("L3 sum");
      } else errors.push("L3 op");
      break;
    case 4:
      if (operands.length !== 3) errors.push("L4 count");
      if (operator !== "+") errors.push("L4 op");
      if (operands.some((value) => value < 0 || value > 10)) errors.push("L4 range");
      break;
    case 5:
      if (operands.length !== 2) errors.push("L5 count");
      if (operator === "-") {
        if (operands.some((value) => value < 1 || value > 10)) errors.push("L5 range");
        if (answer < 0) errors.push("L5 negative");
      } else if (operator === "+") {
        if (operands.some((value) => value < 0 || value > 10)) errors.push("L5 range");
        if (answer > 20) errors.push("L5 sum");
      } else errors.push("L5 op");
      break;
    default:
      break;
  }
  return errors;
}

function countPhrase(count: number, food: Food): string {
  const noun = count === 1 ? food.singular : food.plural;
  return `${numberWord(count)} ${noun}`;
}

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Short spoken chunks. Longer questions are split so they are not one run-on line. */
export function questionPhrases(problem: Problem): string[] {
  const food = foodById(problem.foodId);
  if (problem.presentation === "pictures" && food) {
    if (problem.operator === "-" && problem.operands.length === 2) {
      const [total, away] = problem.operands;
      const there = total === 1 ? `There is ${countPhrase(total, food)}.` : `There are ${countPhrase(total, food)}.`;
      const leaves =
        away === 1
          ? `One ${food.singular} goes away.`
          : `${capitalize(numberWord(away))} ${food.plural} go away.`;
      return [there, leaves, "How many are left?"];
    }
    return [`How many ${food.plural} are there altogether?`];
  }
  const words = problem.operands.map((value) => numberWord(value));
  if (problem.operator === "-" && words.length === 2) {
    return [`What is ${words[0]} minus ${words[1]}?`];
  }
  if (words.length <= 2) return [`What is ${words.join(" plus ")}?`];
  const head = words.slice(0, -1).join(" plus ");
  const tail = words[words.length - 1];
  return [`What is ${head}.`, `Plus ${tail}?`];
}

/** The sentence shown to a screen reader, and the spoken question joined back together. */
export function speakableQuestion(problem: Problem): string {
  return questionPhrases(problem).join(" ");
}

export function sampleProblem(kind: "numbers" | "pictures"): Problem {
  if (kind === "numbers") {
    return {
      level: 1,
      presentation: "numbers",
      operator: "+",
      operands: [5, 4],
      answer: 9,
      foodId: "apple",
    };
  }
  return {
    level: 1,
    presentation: "pictures",
    operator: "+",
    operands: [5, 3],
    answer: 8,
    foodId: "apple",
  };
}
