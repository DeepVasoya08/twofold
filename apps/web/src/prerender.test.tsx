import { describe, expect, it } from 'vitest';

import { prerender } from './prerender';
import { featurePages } from './site/features';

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
      'hidden-photo-vault.html',
      'move-from-google-photos.html',
      'move-from-icloud.html',
      'store-id-documents.html',
      'share-photos-privately.html',
      'arcafold-vs-google-photos.html',
      'arcafold-vs-ente.html',
      'arcafold-vs-proton-drive.html',
      'security.html',
      'sitemap.xml',
      'robots.txt',
      '.well-known/security.txt',
    ]);
  });

  it('points security reports at the address the legal pages give', () => {
    const { content, head } = file('.well-known/security.txt');
    expect(head).toBeUndefined();
    expect(content).toContain('Contact: mailto:security@arcafold.com\n');
    expect(content).toContain('Canonical: https://photos.example.com/.well-known/security.txt\n');
  });

  it('renders the landing page with its sections and the sharing example', () => {
    const { content, head } = file('index.html');
    expect(content).toContain('Truly private.');
    expect(content).toContain('One unlock screen. Two separate spaces.');
    expect(content).toContain('Shared with Estrella');
    expect(content).toContain('We only hold noise');
    expect(content).toContain('Slide to compare');
    expect(content).toContain('href="/privacy"');
    expect(content).toContain('href="/terms"');
    expect(head).toContain('<title>Private photo backup, end-to-end encrypted · Arcafold</title>');
  });

  it('says the phone apps are coming, without store badges', () => {
    const { content } = file('index.html');
    expect(content).toContain('Android and iPhone apps are coming soon.');
    expect(content).toContain('id="apps"');
    expect(content).toContain('href="/#apps"');
    expect(content).not.toMatch(/play\.google\.com|apps\.apple\.com|App Store|Google Play/);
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
      'AI and machine learning',
    ]) {
      expect(content).toContain(`>${heading}</h`);
    }
    expect(content).toContain('including the Limited Use requirements');
    expect(content).toContain('never used to develop, improve or train any AI');
  });

  it('renders each feature page with its heading, sections, notes and links', () => {
    for (const page of featurePages) {
      const { content, head } = file(`${page.slug}.html`);
      expect(head).toContain(`<title>${page.title}</title>`);
      expect(head).toContain(
        `<link rel="canonical" href="https://photos.example.com${page.path}" />`,
      );
      expect(content).toContain('Good to know');
      for (const section of page.sections) expect(content).toContain(section.heading);
      for (const other of page.related) expect(content).toContain(`href="/${other}"`);
      expect(content).toContain('href="/signup"');
    }
  });

  it('links every feature page from the footer of every public page', () => {
    for (const name of ['index.html', 'privacy.html', 'help.html', 'store-id-documents.html']) {
      for (const page of featurePages) expect(file(name).content).toContain(`href="${page.path}"`);
    }
  });

  it('shows a comparison’s table and its sources', () => {
    const { content } = file('arcafold-vs-ente.html');
    expect(content).toContain('<table class="guide__table">');
    expect(content).toContain('href="https://ente.com/compare/ente-vs-proton-drive-photos/"');
    expect(content).toContain('checked on 4 December 2026');
  });
});
