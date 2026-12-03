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

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function intInRange(rng: () => number, min: number, max: number): number {
  const span = max - min + 1;
  const value = min + Math.floor(rng() * span);
  return Math.min(max, Math.max(min, value));
}

function expectedAnswer(operator: Operator, operands: number[]): number {
  if (operator === "+") return operands.reduce((sum, value) => sum + value, 0);
  return operands[0] - operands[1];
}

function makeOperands(level: Level, rng: () => number): { operator: Operator; operands: number[] } {
  switch (level) {
    case 1: {
      const operator: Operator = rng() < 0.5 ? "+" : "-";
      if (operator === "+") {
        return { operator, operands: [intInRange(rng, 1, 5), intInRange(rng, 1, 5)] };
      }
      const minuend = intInRange(rng, 2, 5);
      const subtrahend = intInRange(rng, 1, minuend - 1);
      return { operator, operands: [minuend, subtrahend] };
    }
    case 2:
      return { operator: "+", operands: [intInRange(rng, 1, 10), intInRange(rng, 1, 10)] };
    case 3: {
      const minuend = intInRange(rng, 2, 10);
      const subtrahend = intInRange(rng, 1, minuend - 1);
      return { operator: "-", operands: [minuend, subtrahend] };
    }
    case 4:
      return {
        operator: "+",
        operands: [intInRange(rng, 0, 10), intInRange(rng, 0, 10), intInRange(rng, 0, 10)],
      };
    case 5: {
      const minuend = intInRange(rng, 1, 10);
      const subtrahend = intInRange(rng, 1, minuend);
      return { operator: "-", operands: [minuend, subtrahend] };
    }
    default: {
      const never: never = level;
      return never;
    }
  }
}

export function generateProblem(
  level: Level,
  rng: () => number = Math.random,
  presentation?: Presentation,
): Problem {
  const chosen = presentation ?? (rng() < 0.5 ? "pictures" : "numbers");
  const food = FOODS[Math.floor(rng() * FOODS.length)] ?? FOODS[0];
  const { operator, operands } = makeOperands(level, rng);
  return {
    level,
    presentation: chosen,
    operator,
    operands,
    answer: expectedAnswer(operator, operands),
    foodId: food.id,
  };
}

/** Buttons a child can tap for this level, including wrong choices around the real answers. */
export function answerChoices(level: Level): number[] {
  const max = level === 2 ? 20 : level === 4 ? 30 : 10;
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

  const expected =
    operator === "+"
      ? operands.reduce((sum, value) => sum + value, 0)
      : operands.length === 2
        ? operands[0] - operands[1]
        : Number.NaN;
  if (answer !== expected) errors.push("answer");

  switch (level) {
    case 1:
      if (operands.length !== 2) errors.push("L1 count");
      if (operator !== "+" && operator !== "-") errors.push("L1 op");
      if (operands.some((value) => value < 1 || value > 5)) errors.push("L1 range");
      if (answer < 1) errors.push("L1 non-positive");
      break;
    case 2:
      if (operands.length !== 2) errors.push("L2 count");
      if (operator !== "+") errors.push("L2 op");
      if (operands.some((value) => value < 1 || value > 10)) errors.push("L2 range");
      if (answer < 2 || answer > 20) errors.push("L2 sum");
      break;
    case 3:
      if (operands.length !== 2) errors.push("L3 count");
      if (operator !== "-") errors.push("L3 op");
      if (operands.some((value) => value < 1 || value > 10)) errors.push("L3 range");
      if (answer < 1) errors.push("L3 not positive");
      break;
    case 4:
      if (operands.length !== 3) errors.push("L4 count");
      if (operator !== "+") errors.push("L4 op");
      if (operands.some((value) => value < 0 || value > 10)) errors.push("L4 range");
      break;
    case 5:
      if (operands.length !== 2) errors.push("L5 count");
      if (operator !== "-") errors.push("L5 op");
      if (operands.some((value) => value < 1 || value > 10)) errors.push("L5 range");
      if (answer < 0) errors.push("L5 negative");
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

/** The sentence speechSynthesis reads for a problem. */
export function speakableQuestion(problem: Problem): string {
  const food = foodById(problem.foodId);
  if (problem.presentation === "pictures" && food) {
    if (problem.operator === "-" && problem.operands.length === 2) {
      const [total, away] = problem.operands;
      const there = total === 1 ? "There is" : "There are";
      const leaves =
        away === 1
          ? `One ${food.singular} goes away.`
          : `${capitalize(numberWord(away))} ${food.plural} go away.`;
      return `${there} ${countPhrase(total, food)}. ${leaves} How many are left?`;
    }
    const parts = problem.operands.map((count) => countPhrase(count, food));
    return `What is ${parts.join(" plus ")}?`;
  }
  const words = problem.operands.map((value) => numberWord(value));
  if (problem.operator === "-" && words.length === 2) {
    return `What is ${words[0]} minus ${words[1]}?`;
  }
  return `What is ${words.join(" plus ")}?`;
}

export function sampleProblem(kind: "numbers" | "pictures"): Problem {
  if (kind === "numbers") {
    return {
      level: 1,
      presentation: "numbers",
      operator: "+",
      operands: [2, 1],
      answer: 3,
      foodId: "apple",
    };
  }
  return {
    level: 1,
    presentation: "pictures",
    operator: "+",
    operands: [3, 2],
    answer: 5,
    foodId: "apple",
  };
}
