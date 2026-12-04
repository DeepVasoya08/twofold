/** Response body of the API health check (`GET /health`). */
export interface HealthResponse {
  status: 'ok';
}

/** Error body every failing API route returns. The message is safe to show to the user. */
export interface ErrorResponse {
  error: string;
  /** Set on errors the app reacts to, such as VERIFY_EMAIL_ERROR. */
  code?: string;
}

/**
 * Byte sizes of the key material the browser sends. The API checks lengths against these;
 * packages/crypto produces values of exactly these sizes. Binary values travel as unpadded
 * base64url.
 */
export const KEY_SIZES = {
  salt: 16,
  /** A sealed key slot: nonce (24) + MAC (16) + space key (32) + space id (16). */
  slot: 88,
  /** A login key, and the SHA-256 verifier the server keeps of it. */
  loginKey: 32,
  verifier: 32,
} as const;

/**
 * Every account has exactly this many key slots, in this order: main password, recovery
 * key, private password. A slot that is not in use holds random bytes, which look the same
 * as a sealed slot, so nobody can tell from the keyring whether a private space exists.
 */
export const SLOT_COUNT = 3;

export type Slots = [string, string, string];

/** Argon2id cost parameters, kept with the account so they can be raised later. */
export interface KdfParams {
  opsLimit: number;
  memLimit: number;
}

/** Everything the server keeps about an account's keys. None of it is readable without a password. */
export interface Keyring {
  salt: string;
  kdf: KdfParams;
  slots: Slots;
  /** SHA-256 of each slot's login key, so the server can check a login without learning keys. */
  verifiers: Slots;
}

/** The account as the signed-in browser sees it. */
export interface AccountResponse {
  email: string;
  name: string;
  /**
   * The keyring's version: random and new on every change, never a count, so one copy says
   * nothing about past changes. A change must name the version it started from.
   */
  version: number;
  keyring: Keyring;
  /** The answer to the smart features question, or null if it hasn't been asked yet. */
  smartFeatures: SmartFeaturesChoice | null;
  /** Whether the owner has confirmed they can read mail sent to `email`. */
  emailVerified: boolean;
  /**
   * True while the account must confirm its email before anything else: the server refuses
   * every library request until it does. False once confirmed, or while email isn't set up.
   */
  mustVerifyEmail: boolean;
  /**
   * When the account will be erased, while its deletion waits (7 days); null otherwise.
   * Until then it can be read and downloaded, recovered, and nothing else.
   */
  deleteAt: number | null;
}

/** POST /api/account/email/code. `loginKey` is needed for an address other than the account's. */
export interface SendEmailCodeRequest {
  email: string;
  loginKey?: string;
}

/** POST /api/account/email/verify. */
export interface VerifyEmailRequest {
  email: string;
  code: string;
}

/** The error code the server answers with (403) while an account must confirm its email. */
export const VERIFY_EMAIL_ERROR = 'verify-email';

/**
 * The error code the server answers with (410) for a library's old token, once a new main
 * password or recovery key has moved the library to a new one. A device that still uses it
 * holds keys from before the change, so the app locks and the next unlock fetches the new
 * keyring.
 */
export const SPACE_MOVED_ERROR = 'space-moved';
/** The signed-in account is waiting to be deleted: it can only look, download and recover. */
export const ACCOUNT_CLOSING_ERROR = 'account-closing';
/** The library's owner is deleting their account: members can only look and download. */
export const SPACE_CLOSING_ERROR = 'space-closing';

/**
 * The smart features question shown once after sign-up (and once to accounts made before it
 * existed). Bumped if what it asks changes, so everyone is asked again.
 */
export const SMART_FEATURES_VERSION = 1;

/**
 * What someone answered: whether face grouping starts on for their devices, and which
 * version of the question they saw. It's the same in both spaces, so it says nothing about
 * a private space.
 */
export interface SmartFeaturesChoice {
  choice: 'on' | 'off';
  version: number;
}

export type SmartFeaturesRequest = SmartFeaturesChoice;

export interface SignUpRequest {
  email: string;
  name: string;
  keyring: Keyring;
  /**
   * From POST /api/auth/signup/verify: proves the email was confirmed. Needed whenever the
   * server sends email; without email set up, sign-up works without it.
   */
  ticket?: string;
}

/** POST /api/auth/signup/code: sends a code to an email before the account exists. */
export interface SignUpCodeRequest {
  email: string;
}

/** POST /api/auth/signup/verify. */
export interface SignUpVerifyRequest {
  email: string;
  code: string;
}

/**
 * The answer to POST /api/auth/signup/code. False while the server sends no email: sign-up
 * then goes on without a code.
 */
export interface SignUpCodeResponse {
  codeSent: boolean;
}

export interface SignUpTicketResponse {
  ticket: string;
}

/**
 * The error code (503) the email routes answer with while email isn't set up, so sign-up
 * carries on without a code.
 */
export const EMAIL_OFF_ERROR = 'email-off';

export interface PreLoginRequest {
  email: string;
}

/** What the browser needs to turn a password into a login key. */
export interface PreLoginResponse {
  salt: string;
  kdf: KdfParams;
}

export interface LoginRequest {
  email: string;
  /** Login key derived from the main password, the private password, or the recovery key. */
  loginKey: string;
}

/**
 * Moves a space's storage from one access token to another: every row kept under `from`'s
 * tag is kept under `to`'s instead. Both are space tokens (base64url, 16 bytes).
 */
export interface SpaceMove {
  from: string;
  to: string;
}

/** Replaces the whole keyring. Sending all slots every time hides which one changed. */
export interface UpdateKeyringRequest {
  /** Proves the caller knows a password (or the recovery key), not just the session cookie. */
  loginKey: string;
  /** The version the change started from; a different one means another device got there first. */
  version: number;
  keyring: Keyring;
  /**
   * Moves the main library to the id its new slots hold, in the same step as the keyring, so
   * its old id stops working. The app sends one with every keyring change: when the main
   * library stays put, both tokens are fresh random ones, so nothing moves and the request
   * looks the same.
   */
  move?: SpaceMove;
}

export interface DeleteAccountRequest {
  loginKey: string;
  /**
   * The tokens of the spaces this device can open, so each is linked to the account and
   * erased with it, a private space included.
   */
  spaces?: string[];
  /** The tokens of the libraries and albums the account joined, ended when it is erased. */
  joined?: string[];
}

/** DELETE /api/account: when the account will be erased. */
export interface DeleteAccountResponse {
  deleteAt: number;
}

/** How long a deleted account waits before it is erased, and can still be recovered. */
export const ACCOUNT_DELETE_DAYS = 7;

/** Changes the name shown on the account. Names are not secret: sign-up sends one too. */
export interface UpdateNameRequest {
  name: string;
}

export type DeviceKind = 'computer' | 'phone' | 'tablet';

/** One signed-in device: a session, labeled from its browser when it was last used. */
export interface Device {
  id: string;
  /** "Chrome on Android"; empty when the browser couldn't be told. */
  name: string;
  kind: DeviceKind;
  /** Milliseconds since the epoch. */
  signedInAt: number;
  /** Milliseconds since the epoch, to the hour. */
  lastActive: number;
  /** True for the device asking. */
  current: boolean;
}

export interface DeviceList {
  devices: Device[];
}

/**
 * Photo storage. A space's storage is addressed by its access token (the space id from its
 * key slot), sent in this header. The server keeps only the token's SHA-256 and never links
 * a space to an account, so it cannot tell whose space it is or how many an account has.
 */
export const SPACE_HEADER = 'x-arcafold-space';

/**
 * The plans an account can be on (docs/billing.md). A plan only ever sets one thing: how
 * many encrypted bytes the whole account may keep, across every space. Every feature is on
 * every plan, so a plan says nothing about which spaces exist.
 */
export const PLAN_IDS = ['free', 'plus', 'pro', 'max'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

const GIB = 1024 * 1024 * 1024;

/** Each plan's storage limit for the whole account, in encrypted bytes. */
export const PLAN_STORAGE: Readonly<Record<PlanId, number>> = {
  free: GIB,
  plus: 50 * GIB,
  pro: 200 * GIB,
  max: 1024 * GIB,
};

/** Plans that are paid for. Free needs no payment and has no billing record. */
export const PAID_PLAN_IDS = ['plus', 'pro', 'max'] as const;
export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export const PLAN_PERIODS = ['monthly', 'yearly'] as const;
export type PlanPeriod = (typeof PLAN_PERIODS)[number];

/**
 * Each paid plan's price in paise (₹1 = 100 paise), the full amount paid (no GST is charged while Arcafold isn't registered). A year costs 11 months.
 * The server checks every payment against these, so a change here only reaches people who
 * buy or change plan afterwards (existing subscriptions keep the price they started on).
 */
export const PLAN_PRICES_INR: Readonly<Record<PaidPlanId, Readonly<Record<PlanPeriod, number>>>> = {
  plus: { monthly: 11_900, yearly: 130_900 },
  pro: { monthly: 44_900, yearly: 493_900 },
  max: { monthly: 224_900, yearly: 2_473_900 },
};

/**
 * Plan and period pairs sold as a Razorpay subscription. Yearly Max is above UPI AutoPay's
 * ₹15,000 limit for a debit without the buyer's approval, so it will be a one-time yearly
 * payment instead (docs/billing.md).
 */
export function isSubscribable(plan: PaidPlanId, period: PlanPeriod): boolean {
  return !(plan === 'max' && period === 'yearly');
}

/** `GET /api/account/billing`: the account's plan as the server sees it. */
export interface BillingStatus {
  plan: PlanId;
  /** Null on the Free plan. */
  period: PlanPeriod | null;
  /** The end of the time paid for (ms), or null on the Free plan. */
  paidUntil: number | null;
  /** After a failed renewal, the plan keeps counting until this time (ms). */
  graceUntil: number | null;
  /** Whether a subscription will charge again at the end of the period. */
  renews: boolean;
  /** Whether the latest renewal failed and the payment provider is retrying or gave up. */
  paymentFailed: boolean;
  /** Whether Razorpay is set up on this server; plans can't be bought until it is. */
  available: boolean;
  /**
   * A plan already paid for (its mandate set up) that starts when the current one ends: a
   * switch to a smaller plan or period, or keeping a cancelled plan. Null if none.
   */
  scheduled: ScheduledPlan | null;
  /** Whether the account has any payment, paid or failed (payment history has lines). */
  hasPayments: boolean;
  /**
   * Set while the account's last paid plan has ended and it still stores more than the Free
   * plan allows: uploads are refused, and from `deleteFrom` (ms) its newest uploads go until
   * it is under the limit. Null otherwise.
   */
  overLimit: OverLimit | null;
}

/** An account over the Free plan's limit after its plan ended (`BillingStatus.overLimit`). */
export interface OverLimit {
  /** When the last paid plan ended (ms). */
  since: number;
  /** When the newest uploads start to go if the account is still over (ms). */
  deleteFrom: number;
}

/** A plan that starts later, set up in advance (`BillingStatus.scheduled`). */
export interface ScheduledPlan {
  plan: PaidPlanId;
  period: PlanPeriod;
  /** When it starts and first charges (ms): the end of the current plan's paid time. */
  startsAt: number;
}

/**
 * What choosing a plan would do, from `GET /api/account/billing/change`. Worked out by the
 * server, which works it out again when the plan is chosen.
 * - `new`: no plan now; it starts and charges at once.
 * - `upgrade`: a bigger plan starts at once. `upfront` pays for it until `startsAt`, less the
 *   unused time of the current plan; it then renews at its full price from `startsAt`.
 * - `switch`: a smaller plan, or the same plan with another period, starts at `startsAt`.
 * - `resume`: the cancelled current plan carries on from `startsAt`.
 */
export interface PlanChange {
  kind: 'new' | 'upgrade' | 'switch' | 'resume';
  plan: PaidPlanId;
  period: PlanPeriod;
  /** When the new plan's first full charge is (ms), or null when it charges at once. */
  startsAt: number | null;
  /** What is charged now for an upgrade, in paise; null otherwise. */
  upfront: number | null;
  /** The full price, in paise, charged each period from `startsAt` (or now). */
  price: number;
}

/** `POST /api/account/billing/confirm`: the plan, and whether that subscription is paid. */
export interface ConfirmResponse extends BillingStatus {
  /** Whether Razorpay has the subscription as paid or set up (no longer waiting for Checkout). */
  confirmed: boolean;
}

/** `POST /api/account/billing/subscribe`: what the browser opens Razorpay Checkout with. */
export interface SubscribeResponse {
  subscriptionId: string;
  /** Razorpay's public key id, which Checkout needs. Not a secret. */
  keyId: string;
}

export const PAYMENT_STATUSES = ['paid', 'failed', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_KINDS = ['plan', 'upgrade'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

/** One line of `GET /api/account/billing/payments`, newest first. */
export interface BillingPayment {
  id: string;
  /** When it was paid or failed (ms). */
  at: number;
  plan: PaidPlanId;
  period: PlanPeriod;
  /** In the smallest unit of `currency` (paise for INR). */
  amount: number;
  /** How much of it was refunded, in the same unit. */
  refunded: number;
  currency: string;
  status: PaymentStatus;
  /**
   * `plan`: a plan's regular charge. `upgrade`: the one-off charge for moving to a bigger plan
   * before the next renewal (the difference for the rest of the period).
   */
  kind: PaymentKind;
  /** Ours, in order (ARC-2026-00001); only paid payments get one. */
  invoiceNumber: string | null;
}

export const STORAGE_SIZES = {
  /** The space access token: the space id from the key slot. */
  spaceToken: 16,
  /** Photo and album ids are random, chosen by the browser. */
  recordId: 16,
  /** Largest sealed record (photo or album metadata), in bytes before base64url. */
  maxRecord: 2048,
  /**
   * Largest sealed record a shared album or folder shows the people it's shared with: a
   * shared folder's holds the names of the folders inside it too.
   */
  maxSharedRecord: 64 * 1024,
  /** Largest encrypted thumbnail and full-size photo, in bytes. */
  maxThumb: 1024 * 1024,
  maxFull: 64 * 1024 * 1024,
  /**
   * Most encrypted bytes an account on the Free plan can upload and keep, across every
   * space. It's also every account's limit while no paid plan is current (`PLAN_STORAGE`).
   */
  accountQuota: GIB,
  /** Largest encrypted profile photo, in bytes. The browser shrinks photos well below this. */
  maxProfilePhoto: 128 * 1024,
} as const;

/**
 * Most thumbnails one `GET /space/thumbs?ids=a,b,c` returns. The response is the encrypted
 * thumbnails in the order asked, each as a 4-byte big-endian length and then its bytes; a
 * length of 0 means that photo isn't there (deleted, still uploading, or another space's).
 */
export const THUMB_BATCH_MAX = 48;

/**
 * Reads a thumbnail batch response as it arrives, so each thumbnail can be shown without
 * waiting for the rest. `push` takes the next bytes and returns the thumbnails they
 * complete, in order (null where the server had none); it returns null once the response
 * turns out to be malformed. `finished` says whether exactly `count` thumbnails came, with
 * nothing after them.
 */
export class ThumbBatchParser {
  /** Bytes received but not yet read, kept as they came so a large thumbnail is copied once. */
  private chunks: Uint8Array[] = [];
  private buffered = 0;
  /** How many bytes the next step needs: a length, or the thumbnail it announced. */
  private needed = 4;
  private length: number | null = null;
  private read = 0;
  private broken = false;

  constructor(private readonly count: number) {}

  push(chunk: Uint8Array): (Uint8Array<ArrayBuffer> | null)[] | null {
    if (this.broken) return null;
    if (chunk.length > 0) {
      this.chunks.push(chunk);
      this.buffered += chunk.length;
    }
    const parts: (Uint8Array<ArrayBuffer> | null)[] = [];
    while (this.buffered >= this.needed && this.buffered > 0) {
      if (this.read === this.count) return this.fail();
      const bytes = this.take(this.needed);
      if (this.length === null) {
        const length = new DataView(bytes.buffer).getUint32(0);
        if (length > STORAGE_SIZES.maxThumb) return this.fail();
        if (length === 0) {
          parts.push(null);
          this.read += 1;
        } else {
          this.length = length;
          this.needed = length;
        }
      } else {
        parts.push(bytes);
        this.read += 1;
        this.length = null;
        this.needed = 4;
      }
    }
    return parts;
  }

  /** True once exactly `count` thumbnails came, with nothing after them. */
  get finished(): boolean {
    return !this.broken && this.read === this.count && this.buffered === 0;
  }

  private fail(): null {
    this.broken = true;
    this.chunks = [];
    return null;
  }

  /** Removes the first `size` buffered bytes and returns them as one array. */
  private take(size: number): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(size);
    let filled = 0;
    while (filled < size) {
      const first = this.chunks[0];
      if (!first) break;
      const used = Math.min(first.length, size - filled);
      out.set(first.subarray(0, used), filled);
      filled += used;
      if (used === first.length) this.chunks.shift();
      else this.chunks[0] = first.subarray(used);
    }
    this.buffered -= size;
    return out;
  }
}

/**
 * Splits a whole thumbnail batch response into one entry per id asked for, in order: the
 * encrypted thumbnail, or null where the server had none. Returns null if the response is
 * malformed.
 */
export function readThumbBatch(
  bytes: Uint8Array<ArrayBuffer>,
  count: number,
): (Uint8Array<ArrayBuffer> | null)[] | null {
  const parser = new ThumbBatchParser(count);
  const parts = parser.push(bytes);
  return parts && parser.finished ? parts : null;
}

/** Which encrypted file of a photo: a small preview, or the original. */
export type PhotoPart = 'thumb' | 'full';

/** A photo as stored: an id, sealed metadata (which holds the photo's key) and file sizes. */
export interface StoredPhoto {
  id: string;
  meta: string;
  thumbSize: number;
  fullSize: number;
  /**
   * Set when a phone added this photo with an upload-only token: its metadata is sealed to
   * the space's upload key, so only the owner can open it (and seal it again as usual).
   */
  sealedForOwner?: true;
  /**
   * Set when someone given this album added the photo to it: its metadata is sealed under
   * that album's key, which they have, until a device with the space's records key seals it
   * again as usual.
   */
  sealedForAlbum?: string;
}

export interface StoredAlbum {
  id: string;
  meta: string;
  /**
   * For a shared album, as its owner (or a library editor) lists it: photos someone given the
   * album took out of it, which the album should be taken out of in their own metadata too.
   */
  removed?: string[];
  /**
   * For a shared folder: changes people given it as "Add and edit" made inside it, sealed
   * under its key, in the order they were made, that the owner's device hasn't made yet.
   */
  edits?: StoredFolderEdit[];
}

/** One change to what's inside a shared folder, sealed under the folder's key. */
export interface StoredFolderEdit {
  id: string;
  meta: string;
}

export type CreateFolderEditRequest = StoredFolderEdit;

/** The most changes a shared folder keeps waiting for its owner's device. */
export const MAX_FOLDER_EDITS = 500;

/** One page of a space's photos. `next` is the cursor for the following page, if any. */
export interface PhotoPage {
  photos: StoredPhoto[];
  next: string | null;
}

export interface AlbumList {
  albums: StoredAlbum[];
}

/**
 * A space's profile picture: a photo encrypted under its own file key, with that key in an
 * owner-only sealed record, or a built-in avatar whose id alone is in that record. Each space
 * has its own, so one never hints at the other.
 */
export interface StoredProfilePhoto {
  id: string;
  meta: string;
  /** The encrypted image, base64url; null for a built-in avatar, whose id is in `meta`. */
  image: string | null;
}

export interface ProfilePhotoResponse {
  photo: StoredProfilePhoto | null;
}

/** The account's storage across both spaces, shown in either one. */
export interface AccountStorage {
  /** Encrypted bytes stored, uploads in progress included. */
  used: number;
  limit: number;
}

/**
 * Starts a photo upload. The two files follow with PUT (in either order, or together); the
 * one that lands second makes the photo visible, so a separate commit is only a fallback.
 */
export type CreatePhotoRequest = Omit<StoredPhoto, 'sealedForOwner' | 'sealedForAlbum'>;

/**
 * POST /api/space/refunds: gives this account back the storage of photos it uploaded here
 * that someone else deleted, looking through the space's refunds a page at a time from
 * `after` (docs/security.md#who-gets-storage-back).
 */
export interface ClaimRefundsRequest {
  after?: string;
}

/** Where the next page of refunds starts, or null once there are none left to look at. */
export interface ClaimRefundsResponse {
  next: string | null;
}

/** A space's upload key: its secret half, sealed under the owner's key, if it has one. */
export interface UploadKeyResponse {
  meta: string | null;
}

/** The ids of the phones' upload-only tokens for a space. */
export interface UploadTokenList {
  ids: string[];
}

/** Registers one phone's upload-only token (the server keeps its SHA-256). */
export interface CreateUploadTokenRequest {
  id: string;
  token: string;
}

/** The answer to uploading one file: whether that made the photo visible. */
export interface PutFileResponse {
  committed: boolean;
}

export type CreateAlbumRequest = StoredAlbum;

/** Replaces a photo's or album's sealed metadata (favorites, albums, titles). */
export interface UpdateRecordRequest {
  meta: string;
}

/** The most photos one request may move into or out of Recently deleted. */
export const TRASH_BATCH_MAX = 100;

/**
 * Moves photos into Recently deleted, or restores them. Each photo's sealed metadata is
 * replaced in the same step, since it carries when the photo was deleted (the server never
 * stores that).
 */
export interface TrashRequest {
  photos: { id: string; meta: string }[];
}

/** The photos a trash or restore request moved; ones already moved or gone are left out. */
export interface TrashResponse {
  photoIds: string[];
}

/**
 * Sharing. A space is shared by giving another account a share token of its own (sent in
 * SPACE_HEADER instead of the space id) and the space's records key. Who a space is shared
 * with, and which libraries it has joined, are sealed records only the space's owner opens.
 */
export const SHARE_SIZES = {
  /** A crypto_box public key, and the BLAKE2b commitment to one. */
  publicKey: 32,
  commitment: 32,
  /** The inviter's private handle on its invite. */
  handle: 16,
  /** The token in an invite link. It only names the invite; it holds no key. */
  link: 16,
  /** Largest sealed message between the two sides of an invite, in bytes. */
  maxMessage: 1024,
} as const;

/** An invite works once and only for this long. */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Most people one space can be shared with, most people one album can be shared with, and
 * most libraries and albums one space can join.
 */
export const MAX_MEMBERS = 20;
export const MAX_ALBUM_MEMBERS = 20;
export const MAX_JOINED = 50;
/** Most invites one space can have in progress at once (either side of them). */
export const MAX_PENDING_INVITES = 20;

/**
 * Starts an invite. The joiner will use `link` (in a link) or `code` (typed); both only name
 * the invite. The inviter keeps `handle` to itself and uses it for its own steps.
 * `commitment` binds the inviter's public key before it is revealed.
 */
export interface CreateInviteRequest {
  code: string;
  link: string;
  handle: string;
  commitment: string;
}

/** What the inviter sees of its invite as it progresses. */
export interface InviterView {
  joinerKey: string | null;
  /** True once the inviter's key (and its sealed name) has been revealed. */
  revealed: boolean;
  /** The joiner's name, sealed to the inviter's key. */
  hello: string | null;
}

/** What the joiner sees of the invite as it progresses. */
export interface JoinerView {
  commitment: string;
  inviterKey: string | null;
  /** The inviter's name, sealed to the joiner's key, revealed with the inviter's key. */
  intro: string | null;
  /** True once the joiner's name has been sent. */
  helloSent: boolean;
  /** The access, sealed to the joiner's key, once the inviter confirms. */
  grant: string | null;
}

export interface JoinInviteRequest {
  joinerKey: string;
}

export interface HelloRequest {
  hello: string;
}

export interface RevealRequest {
  inviterKey: string;
  intro: string;
}

export interface GrantRequest {
  grant: string;
}

/**
 * What someone a library is shared with may do: `view` sees and downloads, `edit` also adds,
 * changes and deletes photos and albums. For someone given one album, `edit` lets them add
 * photos to it and take any photo out of it, and nothing more.
 */
export const MEMBER_ACCESS = ['view', 'edit'] as const;

export type MemberAccess = (typeof MEMBER_ACCESS)[number];

/**
 * Someone a space is shared with: a random id and who they are, sealed for the owner.
 * `album` is set when they were given one album rather than the whole library.
 */
export interface StoredMember {
  id: string;
  meta: string;
  album: string | null;
  access: MemberAccess;
}

/**
 * Shares a space, or one album of it: the member's own token (stored hashed) and their
 * sealed details. An album-scoped token reaches only that album's shared photos.
 */
export interface CreateMemberRequest {
  id: string;
  token: string;
  meta: string;
  album?: string;
  /** What they may do. Left out, they can only view. */
  access?: MemberAccess;
}

/** Changes what someone the library, or an album, is shared with may do. */
export interface UpdateMemberRequest {
  access: MemberAccess;
}

/** What a member's token may do, as the member asks for it. */
/**
 * A value that changes whenever what this token can see changes, so an open app knows when
 * to list again. Compare it with the last one; it means nothing on its own.
 */
export interface StampResponse {
  stamp: string;
  /** When this library is erased, while its owner's account waits to be deleted. */
  closesAt?: number;
}

export interface MembershipResponse {
  access: MemberAccess;
  /** When this library is erased, while its owner's account waits to be deleted. */
  closesAt?: number;
}

export interface MemberList {
  members: StoredMember[];
}

/** Starts or updates sharing an album: its title, sealed under the album's own key. */
export type ShareAlbumRequest = UpdateRecordRequest;

/** A photo's details sealed under a shared album's key, for the people it's shared with. */
export type PutAlbumItemRequest = UpdateRecordRequest;

/** The photos a shared album currently lists for the people it's shared with. */
export interface AlbumItemList {
  photoIds: string[];
}

/** A library this space has joined: its share token and records key, sealed for the owner. */
export type StoredJoined = StoredAlbum;

export type CreateJoinedRequest = StoredJoined;

export interface JoinedList {
  joined: StoredJoined[];
}

/**
 * One side of an invite still in progress, kept by the space it was made from or is joining
 * into: its secret key for the invite and what the invite is for, sealed for the owner.
 */
export type StoredPendingInvite = StoredAlbum;

export type CreatePendingInviteRequest = StoredPendingInvite;

export interface PendingInviteList {
  invites: StoredPendingInvite[];
}

/**
 * People: faces found and grouped on the device. What the face models produce is sealed in
 * segments, each a batch of results for many photos, so another device can download them
 * instead of looking at every photo again. People (names, the faces confirmed or turned
 * down) are small owner-only records. Both are owner-only: someone a library is shared with
 * finds faces on their own device and keeps the results in their own space.
 */
export const FACE_SIZES = {
  /** Largest sealed segment, in bytes before base64url. */
  maxSegment: 256 * 1024,
} as const;

/** Most segments one space keeps; the device merges them well before this. */
export const MAX_FACE_SEGMENTS = 400;
/** Most people one space keeps. */
export const MAX_PEOPLE = 1000;
/** Segments per `GET /space/faces` page. */
export const FACE_SEGMENT_PAGE = 16;
/** Most segments one `DELETE /space/faces` removes. */
export const FACE_SEGMENT_DELETE_MAX = 100;

/** A sealed segment of face results. */
export interface StoredFaceSegment {
  id: string;
  data: string;
}

export interface FaceSegmentPage {
  segments: StoredFaceSegment[];
  /** Pass as `after` for the next page; null on the last one. */
  next: string | null;
}

export interface PutFaceSegmentRequest {
  data: string;
}

/** Removes segments merged into a newer one. */
export interface DeleteFaceSegmentsRequest {
  ids: string[];
}

/** A person: their name and faces, sealed for the owner. */
export type StoredPerson = StoredAlbum;

export type PutPersonRequest = UpdateRecordRequest;

export interface PersonList {
  people: StoredPerson[];
}

/**
 * Smart search: what each photo shows, worked out on the device as a vector of numbers and
 * sealed in segments like face results, so another device can download them instead of
 * looking at every photo again. Owner-only, for the same reason as face results.
 */
export const SEARCH_SIZES = {
  /** Largest sealed segment, in bytes before base64url. */
  maxSegment: 256 * 1024,
} as const;

/** Most segments one space keeps; the device merges them well before this. */
export const MAX_SEARCH_SEGMENTS = 400;
/** Segments per `GET /space/search` page. */
export const SEARCH_SEGMENT_PAGE = 16;
/** Most segments one `DELETE /space/search` removes. */
export const SEARCH_SEGMENT_DELETE_MAX = 100;

/** A sealed segment of search vectors. */
export type StoredSearchSegment = StoredFaceSegment;

export type SearchSegmentPage = FaceSegmentPage;

export type PutSearchSegmentRequest = PutFaceSegmentRequest;

/** Removes segments merged into a newer one. */
export type DeleteSearchSegmentsRequest = DeleteFaceSegmentsRequest;

/** Most words one space can teach search. */
export const MAX_WORDS = 200;

/** A word taught to search: its name and the photos that show it, sealed for the owner. */
export type StoredWord = StoredAlbum;

export type PutWordRequest = UpdateRecordRequest;

export interface WordList {
  words: StoredWord[];
}

/** Most smart albums (saved searches) one space keeps. */
export const MAX_SMART_ALBUMS = 100;

/** A smart album: a saved search, sealed for the owner. */
export type StoredSmartAlbum = StoredAlbum;

export type PutSmartAlbumRequest = UpdateRecordRequest;

export interface SmartAlbumList {
  albums: StoredSmartAlbum[];
}

/**
 * Support tickets (docs/support.md). What people write is sent to the support inbox, so it is
 * the one thing in Arcafold that isn't end to end encrypted; the forms say so.
 */
export const SUPPORT_TOPICS = [
  'uploads',
  'signin',
  'sharing',
  'storage',
  'broken',
  'other',
] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export const SUPPORT_TOPIC_NAMES: Record<SupportTopic, string> = {
  uploads: 'Uploads and backup',
  signin: 'Sign-in and recovery',
  sharing: 'Sharing',
  storage: 'Storage and plans',
  broken: 'Something is broken',
  other: 'Other',
};

/** Open: being looked at. Done: fixed or answered. Closed: ended without a fix. */
export const SUPPORT_STATUSES = ['open', 'done', 'closed'] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const SUPPORT_LIMITS = {
  subject: 120,
  message: 4000,
  /** Attachments go to the support inbox in the email and are never kept. */
  attachments: 3,
  attachmentBytes: 5 * 1024 * 1024,
  totalAttachmentBytes: 10 * 1024 * 1024,
  /** Tickets one account or email can raise in a day. */
  perDay: 5,
} as const;

export const SUPPORT_ATTACHMENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
] as const;
export type SupportAttachmentType = (typeof SUPPORT_ATTACHMENT_TYPES)[number];

export interface SupportAttachment {
  type: SupportAttachmentType;
  /** Base64 of the file. */
  data: string;
}

/** POST /api/support/code: a code to the email of someone who isn't signed in. */
export interface SupportCodeRequest {
  email: string;
}

/** POST /api/support/verify: the code, swapped for a pass to raise tickets for an hour. */
export interface SupportVerifyRequest {
  email: string;
  code: string;
}

export interface SupportPassResponse {
  pass: string;
}

/**
 * POST /api/support/tickets. Signed in, replies go to the account's email; signed out,
 * `email` and `pass` (from /support/verify) are needed.
 */
export interface CreateSupportTicketRequest {
  topic: SupportTopic;
  subject: string;
  message: string;
  attachments: SupportAttachment[];
  /** Adds the app's version and the server's reading of the device to the ticket. */
  includeDevice: boolean;
  appVersion?: string;
  email?: string;
  pass?: string;
}

export interface SupportTicketSummary {
  /** "AF-1042". */
  number: string;
  topic: SupportTopic;
  subject: string;
  status: SupportStatus;
  /** Milliseconds since the epoch. */
  createdAt: number;
  updatedAt: number;
}

export interface CreateSupportTicketResponse {
  ticket: SupportTicketSummary;
}

/** GET /api/support/tickets. Without a session, `signedIn` is false and the list is empty. */
export interface SupportTicketList {
  signedIn: boolean;
  tickets: SupportTicketSummary[];
}
