export const GREETING = "Hello there. What is your name?";

export const GENTLE = ["Have another try.", "Look again.", "Let's try once more."] as const;

export const PRAISE = ["Yes!", "That's it!", "You did it!"] as const;

/**
 * Spoken just before the child's own name recording at the end of a level.
 * When there is no recording, the name is spoken instead.
 */
export function levelCompletePhrase(name: string | null, hasRecording: boolean): string {
  if (hasRecording) return "Great job!";
  return name ? `Great job, ${name}!` : "Great job!";
}

export function gentleLine(attempt: number): string {
  const index = ((attempt % GENTLE.length) + GENTLE.length) % GENTLE.length;
  return GENTLE[index];
}

export function praiseLine(correctCount: number): string {
  const index = ((correctCount % PRAISE.length) + PRAISE.length) % PRAISE.length;
  return PRAISE[index];
}
