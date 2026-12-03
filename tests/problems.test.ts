import { describe, expect, it } from "vitest";
import { foodById } from "../src/foods";
import {
  answerChoices,
  generateProblem,
  mulberry32,
  problemErrors,
  sampleProblem,
  speakableQuestion,
  type Level,
  type Problem,
} from "../src/problems";

function batch(level: Level, count: number, seed: number, presentation?: "numbers" | "pictures"): Problem[] {
  const rng = mulberry32(seed);
  return Array.from({ length: count }, () => generateProblem(level, rng, presentation));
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

  it("level 1 mixes addition and subtraction and stays positive", () => {
    const problems = batch(1, 200, 11);
    const adds = problems.filter((problem) => problem.operator === "+");
    const subs = problems.filter((problem) => problem.operator === "-");
    expect(adds.length).toBeGreaterThan(40);
    expect(subs.length).toBeGreaterThan(40);
    for (const problem of problems) {
      expect(problem.operands.every((value) => value >= 1 && value <= 5)).toBe(true);
      expect(problem.answer).toBeGreaterThanOrEqual(1);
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

  it("level 3 subtracts operands from 1 to 10 and stays positive", () => {
    const problems = batch(3, 200, 33);
    expect(problems.every((problem) => problem.operator === "-")).toBe(true);
    expect(problems.every((problem) => problem.answer >= 1)).toBe(true);
    expect(problems.some((problem) => problem.operands[0] === 10)).toBe(true);
    expect(problems.some((problem) => problem.answer === 0)).toBe(false);
  });

  it("level 4 adds three numbers from 0 to 10 and sometimes uses zero", () => {
    const problems = batch(4, 200, 44);
    expect(problems.every((problem) => problem.operator === "+" && problem.operands.length === 3)).toBe(true);
    const withZero = problems.filter((problem) => problem.operands.includes(0));
    expect(withZero.length).toBeGreaterThan(10);
    expect(problems.some((problem) => problem.operands.includes(10))).toBe(true);
    expect(problems.every((problem) => problem.operands.every((value) => value >= 0 && value <= 10))).toBe(true);
    for (const problem of problems) {
      expect(problem.answer).toBe(problem.operands[0] + problem.operands[1] + problem.operands[2]);
    }
  });

  it("level 5 subtracts down to zero and never goes negative", () => {
    const problems = batch(5, 200, 55);
    expect(problems.every((problem) => problem.operator === "-")).toBe(true);
    expect(problems.every((problem) => problem.answer >= 0)).toBe(true);
    const zeros = problems.filter((problem) => problem.answer === 0);
    expect(zeros.length).toBeGreaterThan(10);
    expect(problems.some((problem) => problem.answer < 0)).toBe(false);
  });

  it("can force pictures or numbers", () => {
    const pictures = batch(1, 20, 7, "pictures");
    const numbers = batch(2, 20, 8, "numbers");
    expect(pictures.every((problem) => problem.presentation === "pictures")).toBe(true);
    expect(pictures.every((problem) => foodById(problem.foodId))).toBeTruthy();
    expect(numbers.every((problem) => problem.presentation === "numbers")).toBe(true);
  });

  it("uses both presentations when one is not requested", () => {
    const problems = batch(1, 40, 99);
    expect(problems.some((problem) => problem.presentation === "pictures")).toBe(true);
    expect(problems.some((problem) => problem.presentation === "numbers")).toBe(true);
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
    expect(speakableQuestion(numbers)).toBe("What is two plus one?");
    expect(problemErrors(numbers)).toEqual([]);

    const pictures = sampleProblem("pictures");
    expect(speakableQuestion(pictures)).toBe("What is three apples plus two apples?");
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
    ).toBe("What is two plus zero plus four?");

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
    expect(answerChoices(4).at(-1)).toBe(30);
    expect(answerChoices(5)[0]).toBe(0);
  });
});
