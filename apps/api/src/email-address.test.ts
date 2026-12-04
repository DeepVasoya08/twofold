import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import { emailKey, isDisposableEmail } from './email-address';

describe('emailKey', () => {
  it('ignores a +tag at any provider', () => {
    expect(emailKey('deep+1@example.com')).toBe('deep@example.com');
    expect(emailKey('deep+qa+2@outlook.com')).toBe('deep@outlook.com');
    expect(emailKey('deep@example.com')).toBe('deep@example.com');
  });

  it('ignores dots and the googlemail spelling for Gmail only', () => {
    expect(emailKey('d.e.e.p+test@gmail.com')).toBe('deep@gmail.com');
    expect(emailKey('deep@googlemail.com')).toBe('deep@gmail.com');
    expect(emailKey('d.eep@example.com')).toBe('d.eep@example.com');
  });

  it('keeps a local part that is only a tag whole', () => {
    expect(emailKey('+deep@example.com')).toBe('+deep@example.com');
  });

  it('gives the same key when applied twice', () => {
    for (const address of ['a.b+c@gmail.com', 'x+y@z.co', '+q@r.st']) {
      expect(emailKey(emailKey(address))).toBe(emailKey(address));
    }
  });
});

describe('isDisposableEmail', () => {
  it('spots throwaway inbox services and their subdomains', () => {
    expect(isDisposableEmail('qa@mailinator.com')).toBe(true);
    expect(isDisposableEmail('qa@yopmail.com')).toBe(true);
    expect(isDisposableEmail('qa@inbox.mailinator.com')).toBe(true);
  });

  it('lets everyday providers and lookalike names through', () => {
    for (const address of [
      'sam@gmail.com',
      'sam@outlook.com',
      'sam@yahoo.com',
      'sam@proton.me',
      'sam@icloud.com',
      'sam@example.com',
      'sam@mailinatorfan-arcafold.com',
      'sam@mailinator.com.example',
    ]) {
      expect(isDisposableEmail(address)).toBe(false);
    }
  });
});

describe('migration 0038', () => {
  /** A database with every migration before 0038, then accounts, then 0038 itself. */
  function migrateWith(emails: string[]): DatabaseSync {
    const sqlite = new DatabaseSync(':memory:');
    const dir = join(import.meta.dirname, '../migrations');
    const files = readdirSync(dir)
      .filter((name) => name.endsWith('.sql'))
      .sort();
    const run = (name: string) => {
      sqlite.exec(readFileSync(join(dir, name), 'utf8'));
    };
    files.filter((name) => name < '0038').forEach(run);
    emails.forEach((email, i) => {
      sqlite
        .prepare(
          'INSERT INTO accounts (id, email, name, keyring, version, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(`id-${String(i)}`, email, 'Sam', '{}', 1, i);
    });
    files.filter((name) => name >= '0038').forEach(run);
    return sqlite;
  }

  it('fills the key with the same rules as emailKey', () => {
    const emails = ['d.eep+1@googlemail.com', 'sam+x@example.com', 'kim@example.com', '+t@a.co'];
    const sqlite = migrateWith(emails);
    const rows = sqlite.prepare('SELECT email, email_key FROM accounts ORDER BY created_at').all();
    expect(rows.map((row) => row.email_key)).toEqual(emails.map(emailKey));
  });

  it('keeps older accounts that share an inbox working: the first keeps the key', () => {
    const sqlite = migrateWith(['a.b@gmail.com', 'ab@gmail.com', 'ab+2@gmail.com']);
    const keys = sqlite
      .prepare('SELECT email_key FROM accounts ORDER BY created_at')
      .all()
      .map((row) => row.email_key);
    expect(keys).toEqual(['ab@gmail.com', 'legacy:id-1', 'legacy:id-2']);
  });
});
