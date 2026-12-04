import { describe, expect, it } from 'vitest';

import { DELETE_BUTTON, closingNote, deletionBanner, deletionWarning } from './deletion';

describe('account deletion words', () => {
  it('name the day and the 7-day wait', () => {
    expect(deletionBanner('10 December')).toContain('deleted on 10 December');
    expect(deletionWarning('10 December').join(' ')).toContain('in 7 days, on 10 December');
    expect(DELETE_BUTTON).toBe('Delete in 7 days');
    expect(closingNote('Asha', '10 December')).toBe(
      'Asha is deleting their account, so this will be removed on 10 December. Download anything you want to keep.',
    );
  });
});
