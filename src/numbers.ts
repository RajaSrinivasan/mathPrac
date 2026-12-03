const ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
] as const;

const WORD_TO_NUMBER: Record<string, number> = {};
ONES.forEach((word, index) => {
  WORD_TO_NUMBER[word] = index;
});

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
};

const FILLERS = new Set([
  "um",
  "uh",
  "er",
  "hmm",
  "please",
  "the",
  "a",
  "an",
  "answer",
  "equals",
  "number",
  "its",
  "it",
  "is",
]);

/** Homophones that only count when they are the whole utterance. */
const SOLE: Record<string, number> = {
  oh: 0,
  won: 1,
  to: 2,
  too: 2,
  tu: 2,
  free: 3,
  tree: 3,
  for: 4,
  ate: 8,
};

export function numberWord(value: number): string {
  if (!Number.isInteger(value) || value < 0) return String(value);
  if (value < 20) return ONES[value];
  if (value < 30) {
    if (value === 20) return "twenty";
    return `twenty-${ONES[value - 20]}`;
  }
  if (value === 30) return "thirty";
  return String(value);
}

/**
 * Pull a number out of a speech transcript.
 * Accepts digits ("3") and number words ("three", "twenty one").
 * Returns null when nothing in the phrase is a number we can use.
 */
export function parseSpokenNumber(input: string | null | undefined): number | null {
  if (!input) return null;
  const cleaned = input
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/-/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;

  const tokens = cleaned.split(" ").filter((token) => token && !FILLERS.has(token));
  if (tokens.length === 0) return null;

  if (tokens.length === 1 && tokens[0] in SOLE) return SOLE[tokens[0]];

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (/^\d+$/.test(token)) {
      const value = Number(token);
      if (value <= 100) return value;
      continue;
    }
    if (token in TENS) {
      const next = tokens[index + 1];
      const ones = next !== undefined ? WORD_TO_NUMBER[next] : undefined;
      if (ones !== undefined && ones >= 1 && ones <= 9) return TENS[token] + ones;
      return TENS[token];
    }
    if (token in WORD_TO_NUMBER) return WORD_TO_NUMBER[token];
  }
  return null;
}
