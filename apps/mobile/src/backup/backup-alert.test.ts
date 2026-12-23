import { describe, expect, it } from 'vitest';

import { ApiError } from '@arcafold/core/api';

import { alertText, blockFor, parseBlock, shouldAlert } from './backup-alert';

describe('blockFor', () => {
  it('flags only what the person has to fix', () => {
    expect(blockFor(new ApiError(413, 'Full'))).toBe('storage-full');
    expect(blockFor(new ApiError(401, 'Signed out'))).toBe('signed-out');
    expect(blockFor(new ApiError(500, 'Oops'))).toBeNull();
    expect(blockFor(new TypeError('Network request failed'))).toBeNull();
    expect(blockFor(null)).toBeNull();
  });
});

describe('shouldAlert', () => {
  it('never alerts without a block', () => {
    expect(shouldAlert(null, null)).toBe(false);
    expect(shouldAlert(null, 'storage-full')).toBe(false);
  });

  it('alerts for a new block, not a repeat', () => {
    expect(shouldAlert('storage-full', null)).toBe(true);
    expect(shouldAlert('storage-full', 'storage-full')).toBe(false);
    expect(shouldAlert('signed-out', 'storage-full')).toBe(true);
  });
});

describe('alertText', () => {
  it('says what to do, with no prices or links', () => {
    for (const block of ['storage-full', 'no-photo-access', 'signed-out'] as const) {
      const { title, text } = alertText(block);
      expect(title.length).toBeGreaterThan(0);
      expect(text).not.toMatch(/plan|price|arcafold\.com|₹|\$/i);
    }
  });
});

describe('parseBlock', () => {
  it('reads only known blocks', () => {
    expect(parseBlock('storage-full')).toBe('storage-full');
    expect(parseBlock('nonsense')).toBeNull();
    expect(parseBlock(null)).toBeNull();
  });
});
