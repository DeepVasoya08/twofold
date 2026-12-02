/**
 * Hashing and encoding helpers built on Web Crypto only, so the API Worker can use them
 * without loading libsodium's WebAssembly. Exposed as `@arcafold/crypto/webcrypto`.
 */
import { sha256Digest } from './digest';

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Decodes unpadded base64url. Returns null for anything that is not strict base64url. */
export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const padded =
    text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  // Reject non-canonical encodings (stray bits in the last character).
  return toBase64Url(bytes) === text ? bytes : null;
}

export function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return sha256Digest(bytes);
}

/**
 * The verifier the server stores for a login key. Login keys are 32 bytes straight out of
 * Argon2id (or a 128-bit recovery key), so a fast hash is enough here: guessing a password
 * from a verifier still costs one Argon2id run per guess.
 */
export function loginVerifier(loginKey: Uint8Array): Promise<Uint8Array> {
  return sha256(loginKey);
}

/** Compares two byte strings in time that depends only on their lengths. */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

/** A new random session token (256 bits), base64url. */
export function newSessionToken(): string {
  return toBase64Url(randomBytes(32));
}

/**
 * A new random name (128 bits), base64url, that stands for something without saying which
 * thing it is: what R2 calls a photo's files, or what an address in the web app calls a
 * photo or album.
 */
export function newRandomName(): string {
  return toBase64Url(randomBytes(16));
}

/** What the server stores for a session token, so a database leak does not leak sessions. */
export async function sessionTokenHash(token: string): Promise<string> {
  return toBase64Url(await sha256(new TextEncoder().encode(token)));
}

/** Digits in an email code. */
export const EMAIL_CODE_DIGITS = 6;

/** The shortest server secret accepted for keying email codes (32 bytes of base64 or more). */
export const EMAIL_SECRET_MIN_LENGTH = 32;

/**
 * A new email code: six digits, each from a uniformly random byte (bytes of 250 and above
 * are thrown away, so no digit is more likely than another).
 */
export function newEmailCode(): string {
  let code = '';
  while (code.length < EMAIL_CODE_DIGITS) {
    for (const byte of randomBytes(EMAIL_CODE_DIGITS)) {
      if (byte < 250 && code.length < EMAIL_CODE_DIGITS) code += String(byte % 10);
    }
  }
  return code;
}

async function hmacSha256(secret: string, message: string): Promise<Uint8Array> {
  if (secret.length < EMAIL_SECRET_MIN_LENGTH) throw new Error('The email secret is too short.');
  return hmacSha256Raw(secret, message);
}

async function hmacSha256Raw(secret: string, message: string): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

/**
 * The name a pending email code is stored under: an HMAC of what it is for, keyed with the
 * server's secret, so the table holds no account id or address in readable form.
 */
export async function emailCodeScope(
  secret: string,
  purpose: string,
  subject: string,
): Promise<string> {
  return toBase64Url(await hmacSha256(secret, `arcafold email scope\n${purpose}\n${subject}`));
}

/**
 * What is stored for a code: an HMAC of the code bound to its scope and to the address it
 * was sent to. Six digits are easy to guess from a plain hash, but not without the secret,
 * so a copy of the database alone gives nothing away.
 */
export async function emailCodeTag(
  secret: string,
  scope: string,
  address: string,
  code: string,
): Promise<string> {
  return toBase64Url(
    await hmacSha256(secret, `arcafold email code\n${scope}\n${address}\n${code}`),
  );
}

/** Whether a typed code matches a stored tag, compared in constant time. */
export async function emailCodeMatches(
  secret: string,
  scope: string,
  address: string,
  code: string,
  storedTag: string,
): Promise<boolean> {
  const stored = fromBase64Url(storedTag);
  const candidate = fromBase64Url(await emailCodeTag(secret, scope, address, code));
  return stored !== null && candidate !== null && constantTimeEqual(stored, candidate);
}

/**
 * A salt for an email with no account, so the sign-in's first step looks the same whether
 * or not the account exists: always the same for one email, and unguessable without the
 * server's secret.
 */
export async function decoySalt(secret: string, email: string, length: number): Promise<string> {
  const mac = await hmacSha256(secret, `arcafold decoy salt\n${email}`);
  return toBase64Url(mac.slice(0, length));
}

/** The shortest webhook secret accepted for checking a payment provider's signatures. */
export const WEBHOOK_SECRET_MIN_LENGTH = 16;

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/**
 * Whether `signature` is the lowercase hex HMAC-SHA256 of `body` under `secret`, as payment
 * providers such as Razorpay sign their notifications. `body` must be the raw text exactly as
 * received: parsing and re-encoding JSON would change it. Compared in constant time.
 */
export async function webhookSignatureMatches(
  secret: string,
  body: string,
  signature: string,
): Promise<boolean> {
  if (secret.length < WEBHOOK_SECRET_MIN_LENGTH) return false;
  if (!/^[0-9a-f]{64}$/.test(signature)) return false;
  const expected = new TextEncoder().encode(toHex(await hmacSha256Raw(secret, body)));
  return constantTimeEqual(expected, new TextEncoder().encode(signature));
}

/** The signature `webhookSignatureMatches` accepts; for tests and local replays only. */
export async function webhookSignature(secret: string, body: string): Promise<string> {
  return toHex(await hmacSha256Raw(secret, body));
}

/** The shortest token accepted for tagging uploads (space tokens are 16 random bytes). */
export const REFUND_TOKEN_MIN_BYTES = 16;

/**
 * Tags each upload with whoever made it, so that its storage can go back to them when
 * someone else deletes it (docs/security.md#who-gets-storage-back). Returns what gives a
 * photo's tag: an HMAC of its id, keyed with the uploader's token: a member's own share
 * token, or for the space's own uploads the token it was first used with, which it keeps
 * when it moves (sealRefundKey). Only a request that holds that token makes the same tag
 * again. The database keeps no token in the clear, only each one's SHA-256, so a copy of it
 * can't tell whose a tag is, nor that two photos came from the same person.
 */
export async function refundTagger(
  token: Uint8Array,
): Promise<(photoId: string) => Promise<string>> {
  if (token.length < REFUND_TOKEN_MIN_BYTES) throw new Error('The token is too short.');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(token),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return async (photoId) =>
    toBase64Url(
      new Uint8Array(
        await crypto.subtle.sign('HMAC', key, encoder.encode(`arcafold refund tag\n${photoId}`)),
      ),
    );
}

/** Bytes of the random nonce in front of a sealed refund key. */
const SEALED_REFUND_KEY_NONCE_BYTES = 12;
/** Bytes of the AES-GCM tag after a sealed refund key's ciphertext. */
const SEALED_REFUND_KEY_TAG_BYTES = 16;

/** The AES-256-GCM key that seals a space's refund key for `token` (HKDF-SHA-256 of it). */
async function refundKeySealer(token: Uint8Array) {
  if (token.length < REFUND_TOKEN_MIN_BYTES) throw new Error('The token is too short.');
  const base = await crypto.subtle.importKey('raw', new Uint8Array(token), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: new TextEncoder().encode('arcafold refund key seal'),
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Seals a space's refund key (the token its own uploads are tagged with, refundTagger) for
 * the token it is moving to, so that only a request with that token can open it again
 * (openRefundKey). A new main password or recovery key gives the main library a new token;
 * its uploads keep the tags of the old one, so the old one goes with it, sealed like this
 * (docs/security.md#who-gets-storage-back). AES-256-GCM with a random nonce, under a key
 * derived from the token with HKDF-SHA-256. Returns base64url of the nonce and ciphertext.
 */
export async function sealRefundKey(token: Uint8Array, refundKey: Uint8Array): Promise<string> {
  if (refundKey.length < REFUND_TOKEN_MIN_BYTES) throw new Error('The refund key is too short.');
  const key = await refundKeySealer(token);
  const nonce = crypto.getRandomValues(new Uint8Array(SEALED_REFUND_KEY_NONCE_BYTES));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, new Uint8Array(refundKey)),
  );
  const sealed = new Uint8Array(nonce.length + ciphertext.length);
  sealed.set(nonce);
  sealed.set(ciphertext, nonce.length);
  return toBase64Url(sealed);
}

/**
 * Opens a refund key sealed for `token` (sealRefundKey). Returns null for another token, a
 * changed or cut seal, or anything that isn't one.
 */
export async function openRefundKey(token: Uint8Array, sealed: string): Promise<Uint8Array | null> {
  const bytes = fromBase64Url(sealed);
  const minimum =
    SEALED_REFUND_KEY_NONCE_BYTES + REFUND_TOKEN_MIN_BYTES + SEALED_REFUND_KEY_TAG_BYTES;
  if (!bytes || bytes.length < minimum) return null;
  const key = await refundKeySealer(token);
  try {
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, SEALED_REFUND_KEY_NONCE_BYTES) },
      key,
      bytes.slice(SEALED_REFUND_KEY_NONCE_BYTES),
    );
    return new Uint8Array(opened);
  } catch {
    return null;
  }
}

/** The imported owner-link key. Named by its source so it builds with any set of type libs. */
export type OwnerLinkKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

/** Bytes of the server's owner-link key (a Worker secret, base64url). */
export const OWNER_LINK_KEY_BYTES = 32;
/** The prefix of a link sealed with the current key, so a later key can sit beside it. */
const OWNER_LINK_VERSION = 'v1.';

/**
 * The server's owner-link key, from its Worker secret (base64url of 32 random bytes), or
 * null if the secret is missing or isn't one. It seals which account owns a space and who
 * uploaded a photo (docs/security.md#owner-links), so that a copy of the database alone
 * can't tell.
 */
export async function ownerLinkKey(secret: string | undefined): Promise<OwnerLinkKey | null> {
  const bytes = secret ? fromBase64Url(secret) : null;
  if (bytes?.length !== OWNER_LINK_KEY_BYTES) return null;
  return crypto.subtle.importKey('raw', new Uint8Array(bytes), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/**
 * Seals `text` with the owner-link key, bound to `context` (what the link is about, such as
 * the space it names), so a sealed link moved to another row doesn't open. AES-256-GCM with
 * a random nonce, so two links to the same account look unrelated.
 */
export async function sealOwnerLink(
  key: OwnerLinkKey,
  context: string,
  text: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const nonce = crypto.getRandomValues(new Uint8Array(SEALED_REFUND_KEY_NONCE_BYTES));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: encoder.encode(`arcafold link\n${context}`) },
      key,
      encoder.encode(text),
    ),
  );
  const sealed = new Uint8Array(nonce.length + ciphertext.length);
  sealed.set(nonce);
  sealed.set(ciphertext, nonce.length);
  return OWNER_LINK_VERSION + toBase64Url(sealed);
}

/**
 * Opens a link sealed by sealOwnerLink for `context`. Null for another key or context, a
 * changed or cut seal, or anything that isn't one.
 */
export async function openOwnerLink(
  key: OwnerLinkKey,
  context: string,
  sealed: string,
): Promise<string | null> {
  if (!sealed.startsWith(OWNER_LINK_VERSION)) return null;
  const bytes = fromBase64Url(sealed.slice(OWNER_LINK_VERSION.length));
  if (!bytes || bytes.length < SEALED_REFUND_KEY_NONCE_BYTES + SEALED_REFUND_KEY_TAG_BYTES) {
    return null;
  }
  try {
    const opened = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: bytes.slice(0, SEALED_REFUND_KEY_NONCE_BYTES),
        additionalData: new TextEncoder().encode(`arcafold link\n${context}`),
      },
      key,
      bytes.slice(SEALED_REFUND_KEY_NONCE_BYTES),
    );
    return new TextDecoder().decode(opened);
  } catch {
    return null;
  }
}
