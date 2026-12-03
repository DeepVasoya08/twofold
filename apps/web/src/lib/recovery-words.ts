import { WORDLIST } from '@arcafold/crypto/wordlist';

/** A recovery key is always 12 words. */
export const RECOVERY_WORDS = 12;

const KNOWN = new Set(WORDLIST);

/** Twelve empty boxes. */
export function emptyWords(): string[] {
  return Array.from({ length: RECOVERY_WORDS }, () => '');
}

/** Whether a finished word is one a recovery key can hold (empty counts as not yet typed). */
export function isRecoveryWord(word: string): boolean {
  return KNOWN.has(word);
}

export interface Placed {
  words: string[];
  /** The box to move to next, or null to stay in the one being typed in. */
  focus: number | null;
}

/**
 * What typing or pasting `text` into box `index` does. A single word stays in its box. Text
 * with spaces, tabs or new lines in it (a pasted key, or a word ended with a space) is split,
 * and its words fill that box and the ones after it; focus moves to the box after the last
 * word, so typing carries on there. A whole key pasted into any box fills all twelve, from the
 * first: people paste where the cursor happens to be.
 */
export function placeWords(current: readonly string[], index: number, text: string): Placed {
  const words = [...current];
  const lowered = text.toLowerCase();
  if (!/\s/.test(lowered)) {
    words[index] = lowered;
    return { words, focus: null };
  }
  const pieces = lowered.split(/\s+/).filter(Boolean);
  if (pieces.length === 0) {
    // A space in an empty box isn't a word: stay put.
    words[index] = '';
    return { words, focus: null };
  }
  const start = pieces.length >= RECOVERY_WORDS ? 0 : index;
  pieces.slice(0, RECOVERY_WORDS - start).forEach((piece, offset) => {
    words[start + offset] = piece;
  });
  const next = start + pieces.length;
  return { words, focus: Math.min(next, RECOVERY_WORDS - 1) };
}

/** How many boxes have a word in them. */
export function filledCount(words: readonly string[]): number {
  return words.filter((word) => word !== '').length;
}

/** The first box whose word isn't a recovery word, ignoring the one being typed in. */
export function firstUnknown(words: readonly string[], typing: number | null): number | null {
  const index = words.findIndex(
    (word, at) => at !== typing && word !== '' && !isRecoveryWord(word),
  );
  return index === -1 ? null : index;
}
