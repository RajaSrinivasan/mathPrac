export const GREETING = "Hello there. What is your name?";

export const GENTLE = ["Have another try.", "Look again.", "Let's try once more."] as const;

export const PRAISE = ["Yes!", "That's it!", "You did it!"] as const;

export function kudosPhrase(name: string | null): string {
  return name ? `Yes, ${name}!` : "Wonderful!";
}

export function gentleLine(attempt: number): string {
  const index = ((attempt % GENTLE.length) + GENTLE.length) % GENTLE.length;
  return GENTLE[index];
}

export function praiseLine(correctCount: number): string {
  const index = ((correctCount % PRAISE.length) + PRAISE.length) % PRAISE.length;
  return PRAISE[index];
}
