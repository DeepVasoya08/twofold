import { describe, expect, it } from 'vitest';

import {
  constantTimeEqual,
  decoySalt,
  emailCodeMatches,
  emailCodeScope,
  emailCodeTag,
  fromBase64Url,
  loginVerifier,
  newEmailCode,
  newRandomName,
  newSessionToken,
  openOwnerLink,
  openRefundKey,
  ownerLinkKey,
  randomBytes,
  refundTagger,
  sealOwnerLink,
  sealRefundKey,
  sessionTokenHash,
  sha256,
  toBase64Url,
  webhookSignature,
  webhookSignatureMatches,
} from './webcrypto';

describe('base64url', () => {
  it('round-trips every length', () => {
    for (let length = 0; length < 40; length++) {
      const bytes = crypto.getRandomValues(new Uint8Array(length));
      expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
    }
  });

  it('uses the URL-safe alphabet without padding', () => {
    expect(toBase64Url(new Uint8Array([0xfb, 0xff]))).toBe('-_8');
  });

  it('rejects padding, foreign characters and non-canonical input', () => {
    expect(fromBase64Url('-_8=')).toBeNull();
    expect(fromBase64Url('+/8')).toBeNull();
    expect(fromBase64Url('A')).toBeNull();
    expect(fromBase64Url('-_9')).toBeNull();
  });
});

describe('constantTimeEqual', () => {
  it('compares contents and lengths', () => {
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1]))).toBe(false);
  });
});

describe('session tokens', () => {
  it('are 256-bit and hash deterministically', async () => {
    const token = newSessionToken();
    expect(fromBase64Url(token)).toHaveLength(32);
    expect(newSessionToken()).not.toBe(token);
    expect(await sessionTokenHash(token)).toBe(await sessionTokenHash(token));
    expect(await sessionTokenHash(token)).not.toBe(token);
  });
});

describe('random names', () => {
  it('are 128-bit, URL-safe and new each time', () => {
    const names = new Set(Array.from({ length: 100 }, () => newRandomName()));
    expect(names.size).toBe(100);
    for (const name of names) {
      expect(name).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(fromBase64Url(name)).toHaveLength(16);
    }
  });
});

describe('loginVerifier', () => {
  it('is SHA-256', async () => {
    const verifier = await loginVerifier(new TextEncoder().encode('abc'));
    expect(toBase64Url(verifier)).toBe('ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0');
  });
});

describe('email codes', () => {
  const secret = 'a'.repeat(44);

  it('makes six-digit codes that vary', () => {
    const codes = new Set(Array.from({ length: 50 }, () => newEmailCode()));
    for (const code of codes) expect(code).toMatch(/^\d{6}$/);
    expect(codes.size).toBeGreaterThan(40);
  });

  it('uses every digit in every position', () => {
    const seen = Array.from({ length: 6 }, () => new Set<string>());
    for (let i = 0; i < 400; i++) {
      const code = newEmailCode();
      for (let position = 0; position < code.length; position++) {
        seen[position]?.add(code.charAt(position));
      }
    }
    for (const digits of seen) expect(digits.size).toBe(10);
  });

  it('accepts the right code for the same scope and address', async () => {
    const scope = await emailCodeScope(secret, 'verify', 'account-1');
    const tag = await emailCodeTag(secret, scope, 'sam@example.com', '123456');
    expect(await emailCodeMatches(secret, scope, 'sam@example.com', '123456', tag)).toBe(true);
  });

  it('refuses a wrong code, another address, another scope or another secret', async () => {
    const scope = await emailCodeScope(secret, 'verify', 'account-1');
    const other = await emailCodeScope(secret, 'verify', 'account-2');
    const tag = await emailCodeTag(secret, scope, 'sam@example.com', '123456');
    expect(await emailCodeMatches(secret, scope, 'sam@example.com', '123457', tag)).toBe(false);
    expect(await emailCodeMatches(secret, scope, 'kim@example.com', '123456', tag)).toBe(false);
    expect(await emailCodeMatches(secret, other, 'sam@example.com', '123456', tag)).toBe(false);
    expect(await emailCodeMatches('b'.repeat(44), scope, 'sam@example.com', '123456', tag)).toBe(
      false,
    );
  });

  it('refuses a tampered tag', async () => {
    const scope = await emailCodeScope(secret, 'verify', 'account-1');
    const tag = await emailCodeTag(secret, scope, 'sam@example.com', '123456');
    const flipped = `${tag.slice(0, -2)}${tag.endsWith('AA') ? 'BA' : 'AA'}`;
    expect(await emailCodeMatches(secret, scope, 'sam@example.com', '123456', flipped)).toBe(false);
    expect(await emailCodeMatches(secret, scope, 'sam@example.com', '123456', 'not+base64')).toBe(
      false,
    );
  });

  it('keeps scopes apart and never shows what they were made from', async () => {
    const a = await emailCodeScope(secret, 'verify', 'account-1');
    expect(a).not.toContain('account-1');
    expect(a).not.toBe(await emailCodeScope(secret, 'signup', 'account-1'));
  });

  it('refuses a short secret', async () => {
    await expect(emailCodeScope('short', 'verify', 'x')).rejects.toThrow();
  });
});

describe('decoySalt', () => {
  const secret = 'a'.repeat(44);

  it('is the same for one email, differs between emails and secrets, and has the salt size', async () => {
    const first = await decoySalt(secret, 'kim@example.com', 16);
    expect(await decoySalt(secret, 'kim@example.com', 16)).toBe(first);
    expect(await decoySalt(secret, 'sam@example.com', 16)).not.toBe(first);
    expect(await decoySalt('b'.repeat(44), 'kim@example.com', 16)).not.toBe(first);
    expect(fromBase64Url(first)).toHaveLength(16);
  });
});

describe('webhook signatures', () => {
  const SECRET = 'test-webhook-secret-123';
  const BODY = '{"event":"subscription.charged"}';
  // Worked out separately with Python's hmac module.
  const KNOWN = '16cd65108bf4f8b620fae362ed98b487e7f1e23f8c0128ebf0f11baec8ae6112';

  it('matches a known HMAC-SHA256 in lowercase hex', async () => {
    expect(await webhookSignature(SECRET, BODY)).toBe(KNOWN);
    expect(await webhookSignatureMatches(SECRET, BODY, KNOWN)).toBe(true);
  });

  it('rejects a wrong secret', async () => {
    expect(await webhookSignatureMatches('another-webhook-secret-1', BODY, KNOWN)).toBe(false);
  });

  it('rejects a changed body, even by one space', async () => {
    expect(await webhookSignatureMatches(SECRET, BODY.replace(':', ': '), KNOWN)).toBe(false);
    expect(await webhookSignatureMatches(SECRET, `${BODY}\n`, KNOWN)).toBe(false);
  });

  it('rejects a changed, short, uppercase or missing signature', async () => {
    const flipped = `${KNOWN.slice(0, -1)}${KNOWN.endsWith('2') ? '3' : '2'}`;
    expect(await webhookSignatureMatches(SECRET, BODY, flipped)).toBe(false);
    expect(await webhookSignatureMatches(SECRET, BODY, KNOWN.slice(2))).toBe(false);
    expect(await webhookSignatureMatches(SECRET, BODY, KNOWN.toUpperCase())).toBe(false);
    expect(await webhookSignatureMatches(SECRET, BODY, '')).toBe(false);
  });

  it('refuses a secret too short to be safe', async () => {
    const short = 'short';
    expect(await webhookSignatureMatches(short, BODY, await webhookSignature(short, BODY))).toBe(
      false,
    );
  });
});

describe('refundTagger', () => {
  // As long as a space token.
  const token = randomBytes(16);
  const id = toBase64Url(randomBytes(16));

  it('tags a photo the same way each time for the same token', async () => {
    const tag = await (await refundTagger(token))(id);
    expect(await (await refundTagger(new Uint8Array(token)))(id)).toBe(tag);
    expect(fromBase64Url(tag)).toHaveLength(32);
  });

  it('gives another token, another photo or a changed token another tag', async () => {
    const tag = await (await refundTagger(token))(id);
    expect(await (await refundTagger(randomBytes(16)))(id)).not.toBe(tag);
    expect(await (await refundTagger(token))(toBase64Url(randomBytes(16)))).not.toBe(tag);
    const flipped = new Uint8Array(token);
    flipped[0] = (flipped[0] ?? 0) ^ 1;
    expect(await (await refundTagger(flipped))(id)).not.toBe(tag);
  });

  it('can’t be made from what the database keeps of the token', async () => {
    const stored = await sha256(token);
    const tag = await (await refundTagger(token))(id);
    expect(await (await refundTagger(stored))(id)).not.toBe(tag);
    expect(tag).not.toBe(toBase64Url(stored));
  });

  it('refuses a short token', async () => {
    await expect(refundTagger(randomBytes(15))).rejects.toThrow();
  });
});

describe('sealRefundKey', () => {
  // A space's tokens, before and after it moves, and the key its first uploads were tagged with.
  const token = randomBytes(16);
  const refundKey = randomBytes(16);

  it('opens again only with the token it was sealed for', async () => {
    const sealed = await sealRefundKey(token, refundKey);
    expect(await openRefundKey(new Uint8Array(token), sealed)).toEqual(refundKey);
    expect(await openRefundKey(randomBytes(16), sealed)).toBeNull();
    expect(await openRefundKey(refundKey, sealed)).toBeNull();
  });

  it('seals the same key differently each time, and never shows it', async () => {
    const first = await sealRefundKey(token, refundKey);
    const second = await sealRefundKey(token, refundKey);
    expect(first).not.toBe(second);
    for (const sealed of [first, second]) {
      const bytes = fromBase64Url(sealed) ?? new Uint8Array();
      expect(bytes).toHaveLength(12 + 16 + 16);
      expect(bytes.slice(12, 28)).not.toEqual(refundKey);
    }
  });

  it('refuses a seal that was changed, cut short or lengthened', async () => {
    const bytes = fromBase64Url(await sealRefundKey(token, refundKey)) ?? new Uint8Array();
    for (const index of [0, 12, bytes.length - 1]) {
      const changed = new Uint8Array(bytes);
      changed[index] = (changed[index] ?? 0) ^ 1;
      expect(await openRefundKey(token, toBase64Url(changed))).toBeNull();
    }
    expect(await openRefundKey(token, toBase64Url(bytes.slice(0, -1)))).toBeNull();
    expect(await openRefundKey(token, toBase64Url(bytes.slice(0, 20)))).toBeNull();
    const longer = new Uint8Array(bytes.length + 1);
    longer.set(bytes);
    expect(await openRefundKey(token, toBase64Url(longer))).toBeNull();
  });

  it('refuses what isn’t a seal', async () => {
    for (const sealed of ['', 'not base64url!', '-_9', toBase64Url(randomBytes(44))]) {
      expect(await openRefundKey(token, sealed)).toBeNull();
    }
  });

  it('refuses a short token or key', async () => {
    await expect(sealRefundKey(randomBytes(15), refundKey)).rejects.toThrow();
    await expect(sealRefundKey(token, randomBytes(15))).rejects.toThrow();
    const sealed = await sealRefundKey(token, refundKey);
    await expect(openRefundKey(randomBytes(15), sealed)).rejects.toThrow();
  });
});

describe('owner links', () => {
  const secret = () => toBase64Url(randomBytes(32));

  it('opens what it sealed, for the same context only', async () => {
    const key = await ownerLinkKey(secret());
    if (!key) throw new Error('no key');
    const sealed = await sealOwnerLink(key, 'space:abc', 'acct_1');
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(sealed).not.toContain('acct_1');
    expect(await openOwnerLink(key, 'space:abc', sealed)).toBe('acct_1');
    expect(await openOwnerLink(key, 'space:abd', sealed)).toBeNull();
  });

  it('seals the same account differently each time', async () => {
    const key = await ownerLinkKey(secret());
    if (!key) throw new Error('no key');
    const a = await sealOwnerLink(key, 'space:abc', 'acct_1');
    const b = await sealOwnerLink(key, 'space:abc', 'acct_1');
    expect(a).not.toBe(b);
  });

  it('refuses another key, a changed or cut seal, and anything else', async () => {
    const key = await ownerLinkKey(secret());
    const other = await ownerLinkKey(secret());
    if (!key || !other) throw new Error('no key');
    const sealed = await sealOwnerLink(key, 'photo:s:p', '{"a":"acct_1"}');
    expect(await openOwnerLink(other, 'photo:s:p', sealed)).toBeNull();
    const bytes = fromBase64Url(sealed.slice(3));
    if (!bytes) throw new Error('not base64url');
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 1;
    expect(await openOwnerLink(key, 'photo:s:p', `v1.${toBase64Url(bytes)}`)).toBeNull();
    expect(await openOwnerLink(key, 'photo:s:p', sealed.slice(0, 20))).toBeNull();
    expect(await openOwnerLink(key, 'photo:s:p', sealed.replace('v1.', 'v2.'))).toBeNull();
    expect(await openOwnerLink(key, 'photo:s:p', 'not a seal')).toBeNull();
  });

  it('needs a key of exactly 32 bytes', async () => {
    expect(await ownerLinkKey(undefined)).toBeNull();
    expect(await ownerLinkKey('')).toBeNull();
    expect(await ownerLinkKey(toBase64Url(randomBytes(16)))).toBeNull();
    expect(await ownerLinkKey('not base64url!')).toBeNull();
  });
});
