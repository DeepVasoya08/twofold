import { Link } from '../app/router';
import { paths } from '../app/routes';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/Icon';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { featurePage } from '../site/features';
import type { Comparison, FeatureLink, FeatureSlug } from '../site/features';

import './guide.css';

const icons: Record<FeatureSlug, IconName> = {
  'hidden-photo-vault': 'key',
  'move-from-google-photos': 'upload',
  'move-from-icloud': 'cloud',
  'store-id-documents': 'file',
  'share-photos-privately': 'users',
  'arcafold-vs-google-photos': 'rows',
  'arcafold-vs-ente': 'rows',
  'arcafold-vs-proton-drive': 'rows',
};

/** The side-by-side, where the other service does better, and where its facts came from. */
function ComparisonTable({ comparison }: { comparison: Comparison }) {
  return (
    <section className="guide__section guide__compare" aria-labelledby="guide-compare-title">
      <h2 id="guide-compare-title" className="guide__heading">
        At a glance
      </h2>
      <div className="guide__table-wrap">
        <table className="guide__table">
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">What</span>
              </th>
              <th scope="col">Arcafold</th>
              <th scope="col">{comparison.other}</th>
            </tr>
          </thead>
          <tbody>
            {comparison.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.arcafold}</td>
                <td>{row.other}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="guide__subheading">Where {comparison.other} is the better choice</h3>
      <ul className="guide__plain-list">
        {comparison.otherWins.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <p className="guide__sources">
        {comparison.other}’s details checked on {comparison.checkedOn}, from{' '}
        {comparison.sources.map((source, index) => (
          <span key={source.href}>
            {index > 0 && (index === comparison.sources.length - 1 ? ' and ' : ', ')}
            <a href={source.href} rel="noopener noreferrer" target="_blank">
              {source.label}
            </a>
          </span>
        ))}
        . Services change their plans, so check theirs before you choose.
      </p>
    </section>
  );
}

/** A link to the landing page's sections stays a plain link; app paths go through the router. */
function SiteLink({ link, className }: { link: FeatureLink; className: string }) {
  const content = (
    <>
      {link.label}
      <Icon name="arrow-right" size={16} />
    </>
  );
  return link.href.includes('#') ? (
    <a href={link.href} className={className}>
      {content}
    </a>
  ) : (
    <Link to={link.href} className={className}>
      {content}
    </Link>
  );
}

/**
 * A page about one thing people search for (`site/features.ts`), prerendered like the landing
 * page: what it does, how, and what to know before relying on it.
 */
export function Feature({ slug }: { slug: FeatureSlug }) {
  const page = featurePage(slug);
  return (
    <div className="guide">
      <SiteHeader />
      <main>
        <header className="guide__hero">
          <span className="guide__icon" aria-hidden="true">
            <Icon name={icons[slug]} size={26} />
          </span>
          <span className="guide__eyebrow">{page.eyebrow}</span>
          <h1 className="guide__title">{page.heading}</h1>
          <p className="guide__lede">{page.lede}</p>
          <div className="guide__actions">
            <Link to={paths.signup} className="btn btn--primary btn--lg">
              Get started
            </Link>
            <a href="/#pricing" className="btn btn--ghost btn--lg">
              See plans
            </a>
          </div>
        </header>

        <div className="guide__body">
          {page.comparison && <ComparisonTable comparison={page.comparison} />}
          {page.sections.map((section) => (
            <section key={section.heading} className="guide__section">
              <h2 className="guide__heading">{section.heading}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.bullets && (
                <ul className="guide__bullets">
                  {section.bullets.map((bullet) => (
                    <li key={bullet}>
                      <Icon name="check" size={18} />
                      {bullet}
                    </li>
                  ))}
                </ul>
              )}
              {section.link && <SiteLink link={section.link} className="guide__more" />}
            </section>
          ))}

          <aside className="guide__notes" aria-labelledby="feature-notes-title">
            <h2 id="feature-notes-title" className="guide__notes-title">
              <Icon name="info" size={20} />
              Good to know
            </h2>
            <ul>
              {page.goodToKnow.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </aside>
        </div>

        <section className="guide__related" aria-labelledby="feature-related-title">
          <h2 id="feature-related-title" className="guide__related-title">
            Also on Arcafold
          </h2>
          <ul className="guide__related-list">
            {page.related.map((other) => {
              const related = featurePage(other);
              return (
                <li key={other}>
                  <Link to={related.path} className="guide__related-card">
                    <Icon name={icons[other]} size={22} />
                    <strong>{related.heading}</strong>
                    <span>{related.description}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="guide__cta">
          <h2 className="guide__cta-title">Start your private photo library.</h2>
          <p>Set up takes a minute. Your recovery key is the only thing to keep safe.</p>
          <Link to={paths.signup} className="btn btn--primary btn--lg">
            Get started
          </Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
