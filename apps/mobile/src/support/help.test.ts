import { describe, expect, it } from 'vitest';

import { PHONE_ANSWERS, PHONE_MOST_ASKED, PHONE_TOPICS, deviceNote, phoneAnswer } from './help';

describe('phone help', () => {
  it('never shows plans, prices or payments', () => {
    expect(PHONE_TOPICS.map((topic) => topic.id)).not.toContain('payments');
    expect(PHONE_TOPICS.map((topic) => topic.id)).not.toContain('storage');
    for (const answer of PHONE_ANSWERS) {
      expect(answer.answer).not.toMatch(/₹|price|buy|purchase|upgrade|arcafold\.com\/settings/i);
    }
  });

  it('lists most asked answers that exist', () => {
    for (const id of PHONE_MOST_ASKED) expect(phoneAnswer(id)).not.toBeNull();
    expect(phoneAnswer('more-storage')).toBeNull();
  });
});

describe('deviceNote', () => {
  it('names Android’s version in words the server takes', () => {
    expect(deviceNote('15')).toBe('phone app Android 15');
    expect(deviceNote(35)).toBe('phone app Android 35');
    expect(deviceNote('15; <x>')).toBe('phone app Android 15x');
    expect(deviceNote(undefined)).toBe('phone app Android');
    expect(deviceNote('15').length).toBeLessThanOrEqual(32);
  });
});
