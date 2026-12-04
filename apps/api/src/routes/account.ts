import { Hono } from 'hono';

import type { AccountStorage, DeleteAccountResponse, DeviceList } from '@arcafold/types';

import { storedBytes } from '../account-counts';
import {
  deleteOtherSession,
  listDevices,
  storageLimit,
  updateKeyring,
  updateName,
  updateSmartFeatures,
} from '../db';
import { stopBillingForDeletion } from '../billing';
import { mailSetup, sendNotice } from '../mail';
import { deletionScheduledMail } from '../mail-templates';
import { recoverAccount, scheduleDeletion } from '../account-deletion';
import { checkProof, clientAddress } from '../proof';
import { messages, readBody, toAccountResponse } from '../respond';
import {
  deleteAccountSchema,
  deviceIdSchema,
  emptySchema,
  smartFeaturesSchema,
  updateKeyringSchema,
  updateNameSchema,
} from '../schemas';
import { requireSession } from '../session';
import type { AppEnv } from '../session';
import { planMove, tagInUse } from '../space-move';
import { billing } from './billing';
import { email } from './email';

/** The signed-in account. Changes need a fresh login key as well as the session cookie. */
export const account = new Hono<AppEnv>();

account.use(requireSession);

/**
 * While the account waits to be deleted it can be read, and taken back, and nothing else:
 * no new password, email, plan or name (docs/security.md#deleting-an-account).
 */
account.use(async (c, next) => {
  const pending = c.get('account').deleteAt !== null;
  const allowed =
    c.req.method === 'GET' || (c.req.method === 'POST' && c.req.path.endsWith('/account/recover'));
  if (pending && !allowed) return c.json({ error: messages.accountClosing }, 403);
  return next();
});

account.route('/email', email);
account.route('/billing', billing);

account.get('/', (c) => c.json(toAccountResponse(c.get('account'), c.env)));

/** Renames the account. The name isn't secret (sign-up sends it), so the session is enough. */
account.put('/name', async (c) => {
  const current = c.get('account');
  const body = await readBody(c, updateNameSchema);
  if (!body) return c.json({ error: messages.badRequest }, 400);
  await updateName(c.env.DB, current.id, body.name);
  return c.json(toAccountResponse({ ...current, name: body.name }, c.env));
});

/**
 * Answers the smart features question. The answer isn't secret and is the same whichever
 * space asks, so the session is enough.
 */
account.put('/smart-features', async (c) => {
  const current = c.get('account');
  const body = await readBody(c, smartFeaturesSchema);
  if (!body) return c.json({ error: messages.badRequest }, 400);
  await updateSmartFeatures(c.env.DB, current.id, body, Date.now());
  return c.json(toAccountResponse({ ...current, smartFeatures: body }, c.env));
});

/**
 * Replaces the whole keyring. The browser always sends all three slots, and a space to move
 * (the main library, to the id its new slots hold, or two random tokens when it stays put),
 * so a password change, a new recovery key and setting up a private space are the same
 * request, and this route never tells them apart. (What two copies of the keyring can still
 * show is in docs/security.md.)
 *
 * The move runs in the same batch as the keyring: if the keyring isn't replaced, nothing
 * moves, and the space's old token stops working at the moment the new keyring takes over.
 * Holding a space's token is all it takes to move it, as to read or delete it; the owner's
 * token is the only one that can, since a share or upload token names no rows of its own.
 */
account.put('/keyring', async (c) => {
  const current = c.get('account');
  const body = await readBody(c, updateKeyringSchema);
  if (!body) return c.json({ error: messages.badRequest }, 400);
  // The salt and KDF settings are shared by every slot; changing them would orphan the others.
  if (body.keyring.salt !== current.keyring.salt) {
    return c.json({ error: messages.badRequest }, 400);
  }
  if (
    body.keyring.kdf.opsLimit !== current.keyring.kdf.opsLimit ||
    body.keyring.kdf.memLimit !== current.keyring.kdf.memLimit
  ) {
    return c.json({ error: messages.badRequest }, 400);
  }
  const proof = await checkProof(
    c.env.DB,
    current.email,
    await clientAddress(c),
    current.keyring,
    body.loginKey,
  );
  if (proof === 'throttled') return c.json({ error: messages.throttled }, 429);
  if (proof === 'wrong') return c.json({ error: messages.wrongPassword }, 403);
  const move = body.move ? await planMove(c.env.DB, body.move) : null;
  if (move && move.from === move.to) return c.json({ error: messages.badRequest }, 400);
  if (move && (await tagInUse(c.env.DB, move.to))) {
    return c.json({ error: messages.conflict }, 409);
  }
  // A new password (or recovery key) signs out every other device, in the same batch. Every
  // keyring change does this, whichever slot changed, so the server never has to tell them
  // apart. (Someone who knows the main password can still sign back in and compare; see
  // docs/security.md.)
  const version = await updateKeyring(
    c.env.DB,
    current.id,
    body.version,
    body.keyring,
    c.get('session'),
    move,
  );
  if (version === null) return c.json({ error: messages.conflict }, 409);
  return c.json(toAccountResponse({ ...current, keyring: body.keyring, version }, c.env));
});

/** How much of the account's limit (its plan's) is used, across both spaces. Both spaces show it. */
account.get('/storage', async (c) => {
  const [used, limit] = await Promise.all([
    storedBytes(c),
    storageLimit(c.env.DB, c.get('account').id, Date.now()),
  ]);
  return c.json<AccountStorage>({ used, limit });
});

/** Every device signed in to this account, this one first. */
account.get('/devices', async (c) => {
  const devices = await listDevices(c.env.DB, c.get('account').id, c.get('session'), Date.now());
  return c.json<DeviceList>({ devices });
});

/**
 * Signs out another device: its session is deleted, so its next request is refused and it
 * drops its keys. This device signs out with POST /auth/logout instead.
 */
account.delete('/devices/:id', async (c) => {
  const id = deviceIdSchema.safeParse(c.req.param('id'));
  const body = await readBody(c, emptySchema);
  if (!id.success || !body) return c.json({ error: messages.badRequest }, 400);
  const deleted = await deleteOtherSession(
    c.env.DB,
    c.get('account').id,
    id.data,
    c.get('session'),
  );
  if (!deleted) return c.json({ error: 'That device is already signed out.' }, 404);
  return c.body(null, 204);
});

account.delete('/', async (c) => {
  const current = c.get('account');
  const body = await readBody(c, deleteAccountSchema);
  if (!body) return c.json({ error: messages.badRequest }, 400);
  const now = Date.now();
  const proof = await checkProof(
    c.env.DB,
    current.email,
    await clientAddress(c),
    current.keyring,
    body.loginKey,
  );
  if (proof === 'throttled') return c.json({ error: messages.throttled }, 429);
  if (proof === 'wrong') return c.json({ error: messages.wrongPassword }, 403);
  // A plan that could still charge is stopped first, keeping the time already paid for; if
  // Razorpay can't be reached, nothing changes, so nobody is charged for an account that is
  // about to go.
  if (!(await stopBillingForDeletion(c.env, current.id, now))) {
    return c.json({ error: messages.paymentsUnreachable }, 502);
  }
  const deleteAt = await scheduleDeletion(
    c.env,
    current,
    { spaces: body.spaces ?? [], joined: body.joined ?? [] },
    now,
  );
  const setup = mailSetup(c.env);
  if (setup && current.emailVerified) {
    await sendNotice(c, setup, deletionScheduledMail(current.email, deleteAt));
  }
  return c.json<DeleteAccountResponse>({ deleteAt });
});

/** Takes back a deletion that is still waiting: everything is as it was. */
account.post('/recover', async (c) => {
  if (!(await readBody(c, emptySchema))) return c.json({ error: messages.badRequest }, 400);
  const current = c.get('account');
  if (current.deleteAt === null) return c.json({ error: messages.badRequest }, 400);
  await recoverAccount(c.env, current.id);
  return c.json(toAccountResponse({ ...current, deleteAt: null }, c.env));
});
