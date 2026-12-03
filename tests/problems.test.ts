import { describe, expect, it } from "vitest";
import { foodById } from "../src/foods";
import {
  answerChoices,
  answerSpan,
  dealProblem,
  generateProblem,
  initialDeal,
  mulberry32,
  problemErrors,
  problemKey,
  sampleProblem,
  speakableQuestion,
  type DealState,
  type Level,
  type Presentation,
  type Problem,
} from "../src/problems";

function sequence(level: Level, count: number, seed: number, start: Presentation = "numbers"): Problem[] {
  const rng = mulberry32(seed);
  let state = initialDeal(start);
  const problems: Problem[] = [];
  for (let index = 0; index < count; index++) {
    const dealt = dealProblem(level, state, rng);
    problems.push(dealt.problem);
    state = dealt.state;
  }
  return problems;
}

function batch(level: Level, count: number, seed: number, presentation?: "numbers" | "pictures"): Problem[] {
  if (presentation) {
    const rng = mulberry32(seed);
    return Array.from({ length: count }, () => generateProblem(level, rng, presentation));
  }
  return sequence(level, count, seed);
}

describe("problem generator", () => {
  it("is deterministic for a seed", () => {
    const first = batch(1, 5, 42).map((problem) => problem.operands.join(","));
    const second = batch(1, 5, 42).map((problem) => problem.operands.join(","));
    expect(first).toEqual(second);
  });

  it.each([1, 2, 3, 4, 5] as const)("level %s stays inside its rules", (level) => {
    const problems = batch(level, 200, 1000 + level);
    for (const problem of problems) {
      expect(problemErrors(problem), JSON.stringify(problem)).toEqual([]);
      expect(answerChoices(level)).toContain(problem.answer);
    }
  });

  it("deals 5000 level 1 problems and every one is addition", () => {
    const problems = sequence(1, 5000, 2026);
    expect(problems).toHaveLength(5000);
    for (const problem of problems) {
      expect(problem.operator).toBe("+");
      expect(problem.level).toBe(1);
      expect(problemErrors(problem)).toEqual([]);
    }
  });

  it("does not carry subtraction into level 1 from a later level", () => {
    const rng = mulberry32(77);
    let state = initialDeal();
    for (let index = 0; index < 40; index++) {
      const dealt = dealProblem(5, state, rng);
      state = dealt.state;
    }
    for (let index = 0; index < 40; index++) {
      const dealt = dealProblem(1, state, rng);
      expect(dealt.problem.operator).toBe("+");
      state = dealt.state;
    }
  });

  it("level 1 is addition only with numbers 1 to 5", () => {
    const problems = sequence(1, 200, 11);
    expect(problems.every((problem) => problem.operator === "+")).toBe(true);
    for (const problem of problems) {
      expect(problem.operands).toHaveLength(2);
      expect(problem.operands.every((value) => value >= 1 && value <= 5)).toBe(true);
      expect(problem.answer).toBe(problem.operands[0] + problem.operands[1]);
      expect(problem.answer).toBeGreaterThanOrEqual(2);
    }
  });

  it("level 2 adds operands from 1 to 10 with sums up to 20", () => {
    const problems = batch(2, 200, 22);
    expect(problems.every((problem) => problem.operator === "+")).toBe(true);
    const operands = problems.flatMap((problem) => problem.operands);
    expect(Math.min(...operands)).toBe(1);
    expect(Math.max(...operands)).toBe(10);
    expect(problems.some((problem) => problem.answer >= 16)).toBe(true);
    expect(problems.every((problem) => problem.answer <= 20 && problem.answer >= 2)).toBe(true);
  });

  it("level 3 mixes a little addition into positive subtraction", () => {
    const problems = sequence(3, 400, 33);
    const additions = problems.filter((problem) => problem.operator === "+");
    const subtractions = problems.filter((problem) => problem.operator === "-");
    expect(additions.length / problems.length).toBeGreaterThan(0.24);
    expect(additions.length / problems.length).toBeLessThan(0.38);
    for (const problem of subtractions) {
      expect(problem.operands.every((value) => value >= 1 && value <= 10)).toBe(true);
      expect(problem.answer).toBeGreaterThanOrEqual(1);
    }
    for (const problem of additions) {
      expect(problem.operands.every((value) => value >= 0 && value <= 10)).toBe(true);
      expect(problem.answer).toBeLessThanOrEqual(20);
      expect(problem.answer).toBe(problem.operands[0] + problem.operands[1]);
    }
    const withZero = additions.filter((problem) => problem.operands.includes(0)).length / additions.length;
    expect(withZero).toBeGreaterThanOrEqual(0.1);
    expect(withZero).toBeLessThanOrEqual(0.15);
  });

  it("level 4 adds three numbers from 0 to 10 and sometimes uses zero", () => {
    const problems = batch(4, 400, 44);
    expect(problems.every((problem) => problem.operator === "+" && problem.operands.length === 3)).toBe(true);
    const withZero = problems.filter((problem) => problem.operands.includes(0)).length / problems.length;
    expect(withZero).toBeGreaterThanOrEqual(0.1);
    expect(withZero).toBeLessThanOrEqual(0.15);
    expect(problems.some((problem) => problem.operands.includes(10))).toBe(true);
    expect(problems.every((problem) => problem.operands.every((value) => value >= 0 && value <= 10))).toBe(true);
    for (const problem of problems) {
      expect(problem.answer).toBe(problem.operands[0] + problem.operands[1] + problem.operands[2]);
    }
  });

  it("level 5 mixes addition and subtraction and never goes negative", () => {
    const problems = sequence(5, 400, 55);
    const additions = problems.filter((problem) => problem.operator === "+");
    const subtractions = problems.filter((problem) => problem.operator === "-");
    expect(additions.length / problems.length).toBeGreaterThan(0.4);
    expect(additions.length / problems.length).toBeLessThan(0.6);
    for (const problem of subtractions) {
      expect(problem.operands.every((value) => value >= 1 && value <= 10)).toBe(true);
      expect(problem.answer).toBeGreaterThanOrEqual(0);
      expect(problem.answer).toBe(problem.operands[0] - problem.operands[1]);
    }
    expect(subtractions.some((problem) => problem.answer === 0)).toBe(true);
    for (const problem of additions) {
      expect(problem.operands.every((value) => value >= 0 && value <= 10)).toBe(true);
      expect(problem.answer).toBeLessThanOrEqual(20);
    }
    const withZero = additions.filter((problem) => problem.operands.includes(0)).length / additions.length;
    expect(withZero).toBeGreaterThanOrEqual(0.1);
    expect(withZero).toBeLessThanOrEqual(0.15);
    expect(problems.some((problem) => problem.answer < 0)).toBe(false);
  });

  it("can force pictures or numbers", () => {
    const pictures = batch(1, 20, 7, "pictures");
    const numbers = batch(2, 20, 8, "numbers");
    expect(pictures.every((problem) => problem.presentation === "pictures")).toBe(true);
    expect(pictures.every((problem) => foodById(problem.foodId))).toBeTruthy();
    expect(numbers.every((problem) => problem.presentation === "numbers")).toBe(true);
  });

  it("alternates pictures and numerals, including across a level change", () => {
    const rng = mulberry32(99);
    let state: DealState = initialDeal("pictures");
    const seen: Presentation[] = [];
    for (const level of [1, 1, 1, 2, 2, 5] as const) {
      const dealt = dealProblem(level, state, rng);
      seen.push(dealt.problem.presentation);
      state = dealt.state;
    }
    expect(seen).toEqual(["pictures", "numbers", "pictures", "numbers", "pictures", "numbers"]);
  });

  it("keeps 1s rare, covers the answer range, and does not repeat an answer", () => {
    for (const level of [1, 2, 3, 4, 5] as const) {
      const problems = sequence(level, 300, 70 + level);
      const operands = problems.flatMap((problem) => problem.operands);
      const ones = operands.filter((value) => value === 1).length / operands.length;
      expect(ones, `level ${level} ones`).toBeLessThan(0.1);

      const span = answerSpan(level);
      const answers = new Set(problems.map((problem) => problem.answer));
      for (let answer = span.min; answer <= span.max; answer++) {
        expect(answers.has(answer), `level ${level} missing ${answer}`).toBe(true);
      }
      for (let index = 1; index < problems.length; index++) {
        expect(problems[index]?.answer, `level ${level} repeat at ${index}`).not.toBe(problems[index - 1]?.answer);
      }

      const small = problems.filter((problem) => problem.answer === 1 || problem.answer === 2).length / problems.length;
      expect(small, `level ${level} small answers`).toBeLessThan(0.12);

      for (let index = 0; index < problems.length; index++) {
        const key = problemKey(problems[index]?.operator ?? "+", problems[index]?.operands ?? []);
        const window = problems.slice(Math.max(0, index - 5), index);
        const repeated = window.some((problem) => problemKey(problem.operator, problem.operands) === key);
        expect(repeated, `level ${level} repeated problem at ${index}`).toBe(false);
      }
    }
  });

  it("uses the top of the range often, and levels 2 to 5 lean high", () => {
    const level1 = sequence(1, 300, 15);
    const fives = level1.flatMap((problem) => problem.operands).filter((value) => value === 5).length;
    expect(fives / (level1.length * 2)).toBeGreaterThan(0.15);

    for (const level of [2, 3, 4, 5] as const) {
      const problems = sequence(level, 300, 40 + level);
      const operands = problems.flatMap((problem) => problem.operands);
      const mean = operands.reduce((sum, value) => sum + value, 0) / operands.length;
      expect(mean, `level ${level} mean`).toBeGreaterThanOrEqual(6);
      const top = level === 2 || level === 3 || level === 5 ? 10 : 10;
      expect(operands.filter((value) => value === top).length, `level ${level} top`).toBeGreaterThan(20);
    }
  });

  it("rejects problems that break a level", () => {
    expect(
      problemErrors({
        level: 1,
        presentation: "numbers",
        operator: "-",
        operands: [2, 5],
        answer: -3,
        foodId: "apple",
      }),
    ).toContain("L1 non-positive");

    expect(
      problemErrors({
        level: 1,
        presentation: "numbers",
        operator: "+",
        operands: [0, 2],
        answer: 2,
        foodId: "apple",
      }),
    ).toContain("L1 range");

    expect(
      problemErrors({
        level: 2,
        presentation: "numbers",
        operator: "-",
        operands: [5, 1],
        answer: 4,
        foodId: "apple",
      }),
    ).toContain("L2 op");

    expect(
      problemErrors({
        level: 2,
        presentation: "numbers",
        operator: "+",
        operands: [11, 10],
        answer: 21,
        foodId: "apple",
      }).some((error) => error === "L2 range" || error === "L2 sum"),
    ).toBe(true);

    expect(
      problemErrors({
        level: 3,
        presentation: "numbers",
        operator: "-",
        operands: [4, 4],
        answer: 0,
        foodId: "apple",
      }),
    ).toContain("L3 not positive");

    expect(
      problemErrors({
        level: 4,
        presentation: "numbers",
        operator: "+",
        operands: [1, 2],
        answer: 3,
        foodId: "apple",
      }),
    ).toContain("L4 count");

    expect(
      problemErrors({
        level: 4,
        presentation: "pictures",
        operator: "+",
        operands: [0, 1, 2],
        answer: 3,
        foodId: "missing",
      }),
    ).toContain("food");

    expect(
      problemErrors({
        level: 5,
        presentation: "numbers",
        operator: "-",
        operands: [3, 4],
        answer: -1,
        foodId: "apple",
      }),
    ).toContain("L5 negative");

    expect(
      problemErrors({
        level: 5,
        presentation: "numbers",
        operator: "-",
        operands: [6, 6],
        answer: 0,
        foodId: "apple",
      }),
    ).toEqual([]);

    expect(
      problemErrors({
        level: 4,
        presentation: "numbers",
        operator: "+",
        operands: [0, 0, 0],
        answer: 0,
        foodId: "apple",
      }),
    ).toEqual([]);
  });

  it("speaks number questions and picture questions", () => {
    const numbers = sampleProblem("numbers");
    expect(speakableQuestion(numbers)).toBe("What is five plus four?");
    expect(problemErrors(numbers)).toEqual([]);

    const pictures = sampleProblem("pictures");
    expect(speakableQuestion(pictures)).toBe("How many apples are there altogether?");
    expect(problemErrors(pictures)).toEqual([]);

    expect(
      speakableQuestion({
        level: 1,
        presentation: "numbers",
        operator: "-",
        operands: [5, 2],
        answer: 3,
        foodId: "apple",
      }),
    ).toBe("What is five minus two?");

    expect(
      speakableQuestion({
        level: 4,
        presentation: "numbers",
        operator: "+",
        operands: [2, 0, 4],
        answer: 6,
        foodId: "apple",
      }),
    ).toBe("What is two plus zero. Plus four?");

    expect(
      speakableQuestion({
        level: 5,
        presentation: "pictures",
        operator: "-",
        operands: [5, 2],
        answer: 3,
        foodId: "apple",
      }),
    ).toBe("There are five apples. Two apples go away. How many are left?");

    expect(
      speakableQuestion({
        level: 5,
        presentation: "pictures",
        operator: "-",
        operands: [1, 1],
        answer: 0,
        foodId: "pear",
      }),
    ).toBe("There is one pear. One pear goes away. How many are left?");
  });

  it("offers every button the level might need", () => {
    expect(answerChoices(1)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(answerChoices(2).at(-1)).toBe(20);
    expect(answerChoices(3).at(-1)).toBe(20);
    expect(answerChoices(4).at(-1)).toBe(30);
    expect(answerChoices(5).at(-1)).toBe(20);
    expect(answerChoices(5)[0]).toBe(0);
  });
});
