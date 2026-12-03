import { describe, expect, it } from 'vitest';

import { attachmentProblem, attachmentTypeOf, toBase64 } from './ticket';

const MB = 1024 * 1024;

describe('attachmentProblem', () => {
  it('takes images and PDFs within the limits', () => {
    expect(attachmentProblem({ type: 'image/png', size: MB }, [])).toBeNull();
    expect(attachmentProblem({ type: 'application/pdf', size: 5 * MB }, [])).toBeNull();
    expect(attachmentProblem({ type: 'image/heic', size: 3 * MB }, [])).toBeNull();
    expect(attachmentProblem({ type: 'image/heif', size: MB }, [])).toBeNull();
  });

  it('refuses other types, empty or big files, a fourth file and too much in all', () => {
    expect(attachmentProblem({ type: 'image/gif', size: MB }, [])).toMatch(/PNG/);
    expect(attachmentProblem({ type: 'image/png', size: 0 }, [])).toMatch(/empty/);
    expect(attachmentProblem({ type: 'image/png', size: 5 * MB + 1 }, [])).toMatch(/5 MB/);
    const one = { type: 'image/png', size: MB };
    expect(attachmentProblem(one, [one, one, one])).toMatch(/up to 3/);
    const big = { type: 'image/png', size: 5 * MB };
    expect(attachmentProblem({ type: 'image/png', size: MB }, [big, big])).toMatch(/10 MB/);
  });
});

describe('attachmentTypeOf', () => {
  it('keeps a file’s own type, in lower case', () => {
    expect(attachmentTypeOf({ type: 'image/HEIC', name: 'IMG_1.HEIC' })).toBe('image/heic');
    expect(attachmentTypeOf({ type: 'image/gif', name: 'a.png' })).toBe('image/gif');
  });

  it('reads the extension when the file came without a type', () => {
    expect(attachmentTypeOf({ type: '', name: 'IMG_0042.HEIC' })).toBe('image/heic');
    expect(attachmentTypeOf({ type: 'application/octet-stream', name: 'scan.heif' })).toBe(
      'image/heif',
    );
    expect(attachmentTypeOf({ type: '', name: 'notes.txt' })).toBe('');
    expect(attachmentTypeOf({ type: '', name: 'heic' })).toBe('');
  });
});

describe('toBase64', () => {
  it('encodes bytes as standard base64, large files too', () => {
    expect(toBase64(new Uint8Array([0xfb, 0xff]))).toBe('+/8=');
    const large = new Uint8Array(100_000).fill(65);
    expect(atob(toBase64(large))).toHaveLength(100_000);
  });
});
