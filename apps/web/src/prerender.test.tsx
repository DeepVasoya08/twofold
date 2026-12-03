import { describe, expect, it } from 'vitest';

import { legalDetails } from './legal/details';
import { prerender } from './prerender';

const files = prerender('https://photos.example.com', '2026-10-21');

function file(name: string) {
  const found = files.find((candidate) => candidate.file === name);
  if (!found) throw new Error(`${name} was not prerendered`);
  return found;
}

describe('prerender', () => {
  it('writes the public pages, the sitemap, robots.txt and security.txt', () => {
    expect(files.map((candidate) => candidate.file)).toEqual([
      'index.html',
      'privacy.html',
      'terms.html',
      'help.html',
      'sitemap.xml',
      'robots.txt',
      '.well-known/security.txt',
    ]);
  });

  it('points security reports at the address the legal pages give', () => {
    const { content, head } = file('.well-known/security.txt');
    expect(head).toBeUndefined();
    expect(content).toContain(`Contact: mailto:${legalDetails.contactEmail ?? ''}\n`);
    expect(content).toContain('Canonical: https://photos.example.com/.well-known/security.txt\n');
  });

  it('renders the landing page with its sections and the sharing example', () => {
    const { content, head } = file('index.html');
    expect(content).toContain('Truly private.');
    expect(content).toContain('One unlock screen. Two separate spaces.');
    expect(content).toContain('Shared with Estrella');
    expect(content).toContain('href="/privacy"');
    expect(content).toContain('href="/terms"');
    expect(head).toContain('<title>Private photo backup, end-to-end encrypted · Arcafold</title>');
  });

  it('renders the legal pages, with a placeholder for the missing jurisdiction', () => {
    expect(file('privacy.html').content).toContain('<h1 class="legal__title">Privacy Policy</h1>');
    expect(file('terms.html').content).toContain('<h1 class="legal__title">Terms of Use</h1>');
    expect(file('terms.html').content).toContain('[jurisdiction]');
  });

  it('marks only the page with a missing detail as a draft', () => {
    expect(file('terms.html').content).toContain('legal__draft');
    expect(file('privacy.html').content).not.toContain('legal__draft');
  });

  it('spells out Google data use in the served HTML, where Google’s reviewers read it', () => {
    const { content } = file('privacy.html');
    for (const heading of [
      'Google user data',
      'Data accessed',
      'Data usage',
      'Data sharing',
      'Data storage and protection',
      'Data retention and deletion',
    ]) {
      expect(content).toContain(`>${heading}</h`);
    }
    expect(content).toContain('including the Limited Use requirements');
  });
});
