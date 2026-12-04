export const GREETING = "Hello there. What is your name?";

export const GENTLE = ["Hmm, let's try again!", "Almost! Let's look again.", "Good try! Have another go."] as const;

/** Said when a pencil mark is too unclear to judge. It is not a wrong answer. */
export const INK_RETRY = "Let's write it again.";

export const PRAISE = ["Yay! You got it!", "Wow, super job!", "That's right!", "Nice counting!"] as const;

/** Quiet moment after ordinary praise, before the next question is read. */
export const PRAISE_PAUSE_MS = 1200;

/** Quiet moment after "Good job" and the name recording, before anything else. */
export const LEVEL_END_PAUSE_MS = 1500;

/**
 * Spoken at the end of a level, before the child's own name recording.
 * When there is no recording, the name is spoken in the same sentence.
 */
export function levelCompletePhrase(name: string | null, hasRecording: boolean): string {
  if (hasRecording) return "Good job!";
  return name ? `Good job, ${name}!` : "Good job!";
}

export function gentleLine(attempt: number): string {
  const index = ((attempt % GENTLE.length) + GENTLE.length) % GENTLE.length;
  return GENTLE[index];
}

/** First sentence on the finish screen. The name recording, when it exists, plays after this. */
export function finishLead(name: string | null, hasRecording: boolean): string {
  if (hasRecording || !name) return "Great job!";
  return `Great job, ${name}!`;
}

export function finishTotalPhrase(total: number): string {
  const label = total === 1 ? "problem" : "problems";
  return `You solved ${total} ${label}!`;
}

export function praiseLine(correctCount: number): string {
  const index = ((correctCount % PRAISE.length) + PRAISE.length) % PRAISE.length;
  return PRAISE[index];
}
