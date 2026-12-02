import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DecryptionError } from '@arcafold/crypto';

import { run, UsageError, withoutLinks } from './backup';

let dir: string;
const path = (name: string) => join(dir, name);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'arcafold-backup-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function keygen(name = 'backup.key'): Promise<string> {
  const output = await run(['keygen', path(name)], {});
  const publicKey = output.trim().split('\n').at(-1);
  if (!publicKey) throw new Error('no public key printed');
  return publicKey;
}

describe('backup tool', () => {
  it('seals an export and opens it with the secret key', async () => {
    const publicKey = await keygen();
    await writeFile(path('d1.sql'), 'INSERT INTO accounts VALUES (1);\n');
    await run(['seal', path('d1.sql'), path('d1.sealed')], { BACKUP_PUBLIC_KEY: publicKey });
    const sealed = await readFile(path('d1.sealed'), 'utf8');
    expect(sealed).not.toContain('INSERT INTO');
    await run(['open', path('d1.sealed'), path('restored.sql'), path('backup.key')], {});
    expect(await readFile(path('restored.sql'), 'utf8')).toBe('INSERT INTO accounts VALUES (1);\n');
  });

  it('keeps the secret key out of its output and readable by its owner only', async () => {
    const publicKey = await keygen();
    const secretKey = (await readFile(path('backup.key'), 'utf8')).trim();
    expect(secretKey).not.toBe(publicKey);
    expect((await stat(path('backup.key'))).mode & 0o777).toBe(0o600);
  });

  it('never overwrites an existing secret key', async () => {
    await keygen();
    await expect(keygen()).rejects.toThrow();
  });

  it('cannot open a backup with another key', async () => {
    const publicKey = await keygen();
    await keygen('other.key');
    await writeFile(path('d1.sql'), 'data');
    await run(['seal', path('d1.sql'), path('d1.sealed')], { BACKUP_PUBLIC_KEY: publicKey });
    await expect(
      run(['open', path('d1.sealed'), path('out.sql'), path('other.key')], {}),
    ).rejects.toBeInstanceOf(DecryptionError);
  });

  it('needs the public key to seal', async () => {
    await writeFile(path('d1.sql'), 'data');
    await expect(run(['seal', path('d1.sql'), path('d1.sealed')], {})).rejects.toBeInstanceOf(
      UsageError,
    );
  });

  it('explains its usage for unknown commands', async () => {
    await expect(run(['restore'], {})).rejects.toThrow(/Usage/);
    await expect(run(['seal', 'only-one'], {})).rejects.toBeInstanceOf(UsageError);
    await expect(run(['redact'], {})).rejects.toBeInstanceOf(UsageError);
  });
});

describe('redact', () => {
  // The shape of the link `wrangler d1 export` prints, with made-up values.
  const link =
    'https://0123abcd.r2.cloudflarestorage.com/d1-sqlio-outgoing-prod/db.sql?X-Amz-Expires=3600' +
    '&X-Amz-Date=20261201T092748Z&X-Amz-Algorithm=AWS4-HMAC-SHA256' +
    '&X-Amz-Credential=key%2F20261201%2Fauto%2Fs3%2Faws4_request&X-Amz-SignedHeaders=host' +
    '&X-Amz-Signature=0123456789abcdef';

  it("removes the export's download link and keeps the rest of its output", async () => {
    await writeFile(
      path('export.log'),
      '├ Creating export\n' +
        `You can also download your export from the following URL manually. This link will be valid for one hour: ${link}\n` +
        '🌀 Downloaded to /tmp/d1.sql successfully!\n',
    );
    const shown = await run(['redact', path('export.log')], {});
    expect(shown).not.toContain('cloudflarestorage');
    expect(shown).not.toContain('X-Amz-');
    expect(shown).toContain('valid for one hour: [link removed]\n');
    expect(shown).toContain('├ Creating export\n');
    expect(shown).toContain('Downloaded to /tmp/d1.sql successfully!\n');
  });

  it('removes links in terminal colours, and presigned parameters without a scheme', () => {
    expect(withoutLinks(`manually: \u001b[4m${link}\u001b[0m\n`)).toBe(
      'manually: [link removed]\n',
    );
    expect(withoutLinks('db.sql?x-amz-signature=0123 left')).toBe('[link removed] left');
    expect(withoutLinks('No link here.\n')).toBe('No link here.\n');
  });
});

describe('workflows', () => {
  const workflows = new URL('../../../.github/workflows/', import.meta.url);

  it('show what `wrangler d1 export` prints only through `backup redact`', async () => {
    const names = (await readdir(workflows)).filter((name) => name.endsWith('.yml'));
    let exports = 0;
    for (const name of names) {
      const lines = (await readFile(new URL(name, workflows), 'utf8')).split('\n');
      for (const line of lines.filter((text) => text.includes('wrangler d1 export'))) {
        exports += 1;
        // Both of its streams go to a file, never straight to the public log...
        const file = /> "\$(\w+)" 2>&1/.exec(line)?.[1];
        expect(file, `${name}: ${line.trim()}`).toBeDefined();
        // ...and the only command that reads that file is `backup redact`.
        const readers = lines
          .map((text) => text.trim())
          .filter((text) => text.includes(`"$${String(file)}"`))
          .filter((text) => !text.includes('wrangler d1 export') && !text.startsWith('rm -f '));
        expect(readers, name).toEqual([`pnpm -s backup redact "$${String(file)}"`]);
      }
    }
    expect(exports).toBeGreaterThan(0);
  });

  it('back up the database with three tries a night, exporting only once', async () => {
    const text = await readFile(new URL('backup.yml', workflows), 'utf8');
    const tries = [...text.matchAll(/- cron: '(\d+) (\d+) \* \* \*'/g)].map(([, minute, hour]) => ({
      minute: Number(minute),
      hour: Number(hour),
    }));
    expect(new Set(tries.map(({ minute, hour }) => hour * 60 + minute)).size).toBe(3);
    // GitHub is busiest at the start of each hour.
    expect(tries.every(({ minute }) => minute !== 0)).toBe(true);
    // The check finds earlier exports by the name of the step that makes them...
    const step = /select\(\.name == "([^"]+)" and \.conclusion == "success"\)/.exec(text)?.[1];
    expect(step).toBeDefined();
    expect(text).toContain(`- name: ${String(step)}\n`);
    // ...and that step's job runs only when the check finds none.
    expect(text).toContain("needs: due\n    if: needs.due.outputs.due == 'true'\n");
  });
});
