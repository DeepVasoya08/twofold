import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { NEVER_SAVE } from './Field';
import { RECOVERY_WORDS, filledCount, firstUnknown, placeWords } from '../lib/recovery-words';

import './recovery-words-field.css';

/**
 * Twelve numbered boxes for a recovery key, one word each. Pasting the whole key anywhere
 * fills them all, and a space moves on to the next box, so nobody has to mind the spacing.
 */
export function RecoveryWordsField({
  words,
  onChange,
  error,
}: {
  words: string[];
  onChange: (words: string[]) => void;
  /** Shown in place of the hint, and marks the field invalid. */
  error: string | null;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const [typing, setTyping] = useState<number | null>(null);
  const unknown = firstUnknown(words, typing);
  const note =
    error ??
    (unknown === null
      ? `${String(filledCount(words))} of ${String(RECOVERY_WORDS)} words`
      : `Word ${String(unknown + 1)} isn’t a recovery key word. Check its spelling.`);
  const invalid = error !== null || unknown !== null;

  const focusBox = (index: number) => {
    const box = boxes.current[index];
    box?.focus();
    box?.select();
  };

  const onKeyDown = (index: number) => (event: KeyboardEvent<HTMLInputElement>) => {
    // Backspace in an empty box goes back to the word before it.
    if (event.key === 'Backspace' && words[index] === '' && index > 0) {
      event.preventDefault();
      focusBox(index - 1);
    }
  };

  return (
    <fieldset
      className={`field recovery-words${invalid ? ' field--error' : ''}`}
      aria-describedby="recovery-words-note"
    >
      <legend className="field__label">Recovery key</legend>
      <ol className="recovery-words__boxes">
        {words.map((word, index) => (
          <li key={index} className="recovery-words__box">
            <span className="recovery-words__number" aria-hidden="true">
              {index + 1}
            </span>
            <input
              ref={(box) => {
                boxes.current[index] = box;
              }}
              className="recovery-words__input"
              type="text"
              aria-label={`Word ${String(index + 1)}`}
              aria-invalid={(error !== null && word === '') || index === unknown ? true : undefined}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint={index === RECOVERY_WORDS - 1 ? 'done' : 'next'}
              {...NEVER_SAVE}
              value={word}
              onFocus={() => {
                setTyping(index);
              }}
              onBlur={() => {
                setTyping(null);
              }}
              onKeyDown={onKeyDown(index)}
              onChange={(event) => {
                const placed = placeWords(words, index, event.currentTarget.value);
                onChange(placed.words);
                if (placed.focus !== null && placed.focus !== index) focusBox(placed.focus);
              }}
            />
          </li>
        ))}
      </ol>
      <p className={invalid ? 'field__error' : 'field__hint'} id="recovery-words-note">
        {note}
      </p>
    </fieldset>
  );
}
