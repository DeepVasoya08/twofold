import { describe, expect, it } from 'vitest';

import {
  emptyWords,
  filledCount,
  firstUnknown,
  isRecoveryWord,
  placeWords,
} from './recovery-words';

const KEY = 'legal winner thank year wave sausage worth useful legal winner thank yellow';

describe('placeWords', () => {
  it('keeps a single word in its own box, in lower case', () => {
    const { words, focus } = placeWords(emptyWords(), 3, 'Maple');
    expect(words[3]).toBe('maple');
    expect(filledCount(words)).toBe(1);
    expect(focus).toBeNull();
  });

  it('moves on to the next box when a word is ended with a space', () => {
    const { words, focus } = placeWords(emptyWords(), 0, 'legal ');
    expect(words[0]).toBe('legal');
    expect(words[1]).toBe('');
    expect(focus).toBe(1);
  });

  it('fills all twelve boxes from a pasted key, whatever its spacing', () => {
    const pasted = `  ${KEY.replaceAll(' ', '\n ')} `;
    const { words, focus } = placeWords(emptyWords(), 0, pasted);
    expect(words.join(' ')).toBe(KEY);
    expect(focus).toBe(11);
  });

  it('starts a whole pasted key at the first box, wherever it was pasted', () => {
    const { words } = placeWords(emptyWords(), 7, KEY.toUpperCase());
    expect(words.join(' ')).toBe(KEY);
  });

  it('fills the boxes after a part of a key pasted in the middle', () => {
    const { words, focus } = placeWords(emptyWords(), 4, 'wave sausage worth');
    expect(words.slice(4, 7)).toEqual(['wave', 'sausage', 'worth']);
    expect(filledCount(words)).toBe(3);
    expect(focus).toBe(7);
  });

  it('never writes past the twelfth box', () => {
    const { words } = placeWords(emptyWords(), 10, 'thank yellow extra words');
    expect(words).toHaveLength(12);
    expect(words.slice(10)).toEqual(['thank', 'yellow']);
  });

  it('stays in a box that only got a space', () => {
    const { words, focus } = placeWords(emptyWords(), 2, ' ');
    expect(words[2]).toBe('');
    expect(focus).toBeNull();
  });
});

describe('isRecoveryWord', () => {
  it('knows the words a recovery key is made of, and nothing else', () => {
    expect(isRecoveryWord('legal')).toBe(true);
    expect(isRecoveryWord('legall')).toBe(false);
    expect(isRecoveryWord('')).toBe(false);
  });
});

describe('firstUnknown', () => {
  const words = ['legal', 'winnr', '', 'yeer', ...Array.from({ length: 8 }, () => '')];

  it('finds the first misspelt word', () => {
    expect(firstUnknown(words, null)).toBe(1);
  });

  it('leaves the word being typed alone until it is finished', () => {
    expect(firstUnknown(words, 1)).toBe(3);
    expect(firstUnknown(['legal', ...Array.from({ length: 11 }, () => '')], null)).toBeNull();
  });
});
