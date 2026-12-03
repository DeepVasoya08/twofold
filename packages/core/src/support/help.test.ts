import { describe, expect, it } from 'vitest';

import { HELP_TOPICS, MOST_ASKED, SHARED_ANSWERS, relatedAnswers, searchAnswers } from './help';

describe('shared answers', () => {
  it('have unique ids, known topics, and most asked that exist', () => {
    const ids = SHARED_ANSWERS.map((answer) => answer.id);
    expect(new Set(ids).size).toBe(ids.length);
    const topics = new Set(HELP_TOPICS.map((topic) => topic.id));
    for (const answer of SHARED_ANSWERS) expect(topics.has(answer.topic)).toBe(true);
    for (const id of MOST_ASKED) expect(ids).toContain(id);
  });

  it('never mention prices or buying, since the phone apps show them', () => {
    for (const answer of SHARED_ANSWERS) {
      expect(answer.answer).not.toMatch(/₹|price|buy|purchase|upgrade/i);
    }
  });
});

describe('searchAnswers', () => {
  it('finds answers by what people describe', () => {
    expect(searchAnswers(SHARED_ANSWERS, 'backup stops when phone is locked')[0]?.id).toBe(
      'backup-locked',
    );
    expect(searchAnswers(SHARED_ANSWERS, 'forgot password')[0]?.id).toBe('forgot-password');
    expect(searchAnswers(SHARED_ANSWERS, 'didn’t get the code email')[0]?.id).toBe('no-code');
    expect(searchAnswers(SHARED_ANSWERS, 'how to delete my account')[0]?.id).toBe('delete-account');
    expect(searchAnswers(SHARED_ANSWERS, 'close account')[0]?.id).toBe('delete-account');
  });

  it('finds nothing for an empty or unrelated query', () => {
    expect(searchAnswers(SHARED_ANSWERS, '  ')).toEqual([]);
    expect(searchAnswers(SHARED_ANSWERS, 'zebra crossing')).toEqual([]);
  });
});

describe('relatedAnswers', () => {
  it('offers others from the same topic, never the same answer', () => {
    const related = relatedAnswers(SHARED_ANSWERS, 'backup-locked');
    expect(related).toHaveLength(2);
    for (const answer of related) {
      expect(answer.topic).toBe('uploads');
      expect(answer.id).not.toBe('backup-locked');
    }
    expect(relatedAnswers(SHARED_ANSWERS, 'nope')).toEqual([]);
  });
});
