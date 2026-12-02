import { Link } from '../app/router';
import { Icon } from '../components/Icon';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { helpTopics } from '../site/help';
import type { HelpLink } from '../site/help';

import './help.css';

/**
 * arcafold.com/help: answers by topic, prerendered so they work without the app. It's where
 * the welcome and storage emails send people who want to know where plans are bought.
 */
export function Help() {
  return (
    <div className="help">
      <SiteHeader />
      <main className="help__main">
        <header className="help__header">
          <span className="eyebrow">Help</span>
          <h1 className="help__title">How can we help?</h1>
          <p className="help__lede">
            Answers about storage and plans, payments, privacy and your account. Still stuck? Write
            to <a href="mailto:support@arcafold.com">support@arcafold.com</a>.
          </p>
        </header>
        <div className="help__layout">
          <nav className="help__nav" aria-label="Help topics">
            {helpTopics.map((topic) => (
              <a key={topic.id} href={`#${topic.id}`}>
                {topic.title}
              </a>
            ))}
          </nav>
          <div className="help__topics">
            {helpTopics.map((topic) => (
              <section key={topic.id} id={topic.id} aria-labelledby={`${topic.id}-title`}>
                <h2 id={`${topic.id}-title`} className="help__topic">
                  {topic.title}
                </h2>
                {topic.items.map((item) => (
                  <details key={item.question} className="help__item" open={item.open}>
                    <summary>
                      {item.question}
                      <Icon name="plus" size={18} />
                    </summary>
                    <div className="help__answer">
                      <p>{item.answer}</p>
                      {item.link && <HelpLinkButton link={item.link} />}
                    </div>
                  </details>
                ))}
              </section>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** A link from an answer. One to a section of a page (#…) is a plain link, so it scrolls there. */
function HelpLinkButton({ link }: { link: HelpLink }) {
  const className = link.primary ? 'btn btn--primary' : 'help__link';
  return link.to.includes('#') ? (
    <a href={link.to} className={className}>
      {link.label}
    </a>
  ) : (
    <Link to={link.to} className={className}>
      {link.label}
    </Link>
  );
}
