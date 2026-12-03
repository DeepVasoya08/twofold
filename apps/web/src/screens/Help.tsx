import { useEffect, useMemo, useState } from 'react';

import { supportApi } from '@arcafold/core/api';
import { HELP_TOPICS, helpTopic, relatedAnswers, searchAnswers } from '@arcafold/core/support/help';
import { SUPPORT_STATUS_NAMES, ticketDate } from '@arcafold/core/support/ticket';
import { SUPPORT_TOPIC_NAMES } from '@arcafold/types';
import type { SupportTicketSummary } from '@arcafold/types';

import { useOptionalAccount } from '../app/account';
import { Link } from '../app/router';
import { paths } from '../app/routes';
import { Icon } from '../components/Icon';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { WEB_MOST_ASKED, webAnswers } from '../site/help';
import type { HelpLink, WebHelpAnswer } from '../site/help';

import './help.css';

const answerAnchor = (id: string) => `a-${id}`;

/**
 * arcafold.com/help: answers first (search, topics, the most asked), prerendered so they work
 * without the app. Raising a ticket is offered only after an answer didn't help, or a search
 * found none (docs/support.md).
 */
export function Help() {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchAnswers(webAnswers, query), [query]);
  const searching = query.trim() !== '';
  useOpenFromHash();

  return (
    <div className="help">
      <SiteHeader />
      <section className="help__hero">
        <h1 className="help__title">How can we help?</h1>
        <label className="help__search">
          <Icon name="search" size={20} />
          <span className="visually-hidden">Search help</span>
          <input
            type="search"
            placeholder="Describe your problem, like “backup stops”"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </label>
      </section>
      <main className="help__main">
        {searching ? (
          <SearchResults results={results} />
        ) : (
          <>
            <YourTickets />
            <nav className="help__topic-grid" aria-label="Help topics">
              {HELP_TOPICS.map((topic) => (
                <a key={topic.id} href={`#${topic.id}`} className="help__topic-card">
                  <strong>{topic.title}</strong>
                  <span>
                    {webAnswers.filter((answer) => answer.topic === topic.id).length} answers
                  </span>
                </a>
              ))}
            </nav>
            <section aria-labelledby="most-asked" className="help__most-asked">
              <h2 id="most-asked" className="help__topic">
                Most asked
              </h2>
              <ul>
                {WEB_MOST_ASKED.map((id) => {
                  const answer = webAnswers.find((candidate) => candidate.id === id);
                  return answer ? (
                    <li key={id}>
                      <a href={`#${answerAnchor(id)}`}>{answer.question}</a>
                    </li>
                  ) : null;
                })}
              </ul>
            </section>
            <div className="help__topics">
              {HELP_TOPICS.map((topic) => (
                <section key={topic.id} id={topic.id} aria-labelledby={`${topic.id}-title`}>
                  <h2 id={`${topic.id}-title`} className="help__topic">
                    {topic.title}
                  </h2>
                  {webAnswers
                    .filter((answer) => answer.topic === topic.id)
                    .map((answer) => (
                      <AnswerItem key={answer.id} answer={answer} />
                    ))}
                </section>
              ))}
            </div>
            <p className="help__still">
              Still stuck after reading the answers?{' '}
              <Link to={paths.supportTicket()} className="help__link">
                Raise a ticket
              </Link>
            </p>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

/** Opens the answer the address points to (#a-…), from a link on this page or elsewhere. */
function useOpenFromHash() {
  useEffect(() => {
    const open = () => {
      const id = window.location.hash.slice(1);
      if (!id.startsWith('a-')) return;
      const item = document.getElementById(id);
      if (item instanceof HTMLDetailsElement) {
        item.open = true;
        item.scrollIntoView({ block: 'start' });
      }
    };
    open();
    window.addEventListener('hashchange', open);
    return () => {
      window.removeEventListener('hashchange', open);
    };
  }, []);
}

function SearchResults({ results }: { results: readonly WebHelpAnswer[] }) {
  if (results.length === 0) {
    return (
      <section className="help__empty" aria-live="polite">
        <h2 className="help__topic">No answers match that</h2>
        <p>Try other words, or browse the topics. If you’re still stuck, we’ll help by email.</p>
        <Link to={paths.supportTicket()} className="btn btn--primary">
          Raise a ticket
        </Link>
      </section>
    );
  }
  return (
    <section className="help__results" aria-live="polite" aria-label="Matching answers">
      {results.map((answer, index) => (
        <AnswerItem key={answer.id} answer={answer} open={index === 0} />
      ))}
    </section>
  );
}

function AnswerItem({ answer, open }: { answer: WebHelpAnswer; open?: boolean }) {
  return (
    <details id={answerAnchor(answer.id)} className="help__item" open={open}>
      <summary>
        {answer.question}
        <Icon name="plus" size={18} />
      </summary>
      <div className="help__answer">
        <p>{answer.answer}</p>
        {answer.link && <HelpLinkButton link={answer.link} />}
        <DidThisHelp answer={answer} />
      </div>
    </details>
  );
}

/**
 * "Did this fix it?" No shows a couple of related answers first, then the way to a ticket.
 * Nothing is sent anywhere: the choice only changes what this page shows.
 */
function DidThisHelp({ answer }: { answer: WebHelpAnswer }) {
  const [choice, setChoice] = useState<'yes' | 'no' | null>(null);
  const related = relatedAnswers(webAnswers, answer.id);
  return (
    <div className="help__feedback">
      <div className="help__feedback-row">
        <span>Did this fix it?</span>
        <div className="help__feedback-buttons">
          <button
            type="button"
            className="help__choice"
            aria-pressed={choice === 'yes'}
            onClick={() => {
              setChoice('yes');
            }}
          >
            Yes
          </button>
          <button
            type="button"
            className="help__choice"
            aria-pressed={choice === 'no'}
            onClick={() => {
              setChoice('no');
            }}
          >
            No
          </button>
        </div>
      </div>
      {choice === 'yes' && <p className="help__thanks">Glad that helped.</p>}
      {choice === 'no' && (
        <div className="help__next">
          {related.length > 0 && (
            <>
              <p>Sorry about that. Try one of these first:</p>
              <ul>
                {related.map((other) => (
                  <li key={other.id}>
                    <a href={`#${answerAnchor(other.id)}`}>{other.question}</a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="help__raise">
            <span>
              <strong>Still need help?</strong> We’ll reply by email.
            </span>
            <Link
              to={paths.supportTicket(helpTopic(answer.topic).ticketTopic, answer.id)}
              className="btn btn--primary"
            >
              Raise a ticket
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** The signed-in account's tickets and where each is up to. Nothing while signed out. */
function YourTickets() {
  const account = useOptionalAccount();
  const signedIn = account?.state.status === 'locked' || account?.state.status === 'unlocked';
  const [tickets, setTickets] = useState<SupportTicketSummary[] | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    supportApi.tickets().then(
      (list) => {
        if (live) setTickets(list.tickets);
      },
      () => {
        // The answers still work; the list just doesn't show.
      },
    );
    return () => {
      live = false;
    };
  }, [signedIn]);
  if (!signedIn || !tickets || tickets.length === 0) return null;
  return (
    <section className="help__tickets" aria-labelledby="your-tickets">
      <h2 id="your-tickets" className="help__topic">
        Your tickets
      </h2>
      <ul>
        {tickets.map((ticket) => (
          <li key={ticket.number} className="help__ticket">
            <span className="help__ticket-number">{ticket.number}</span>
            <span className="help__ticket-subject">
              <strong>{ticket.subject}</strong>
              <span>
                {SUPPORT_TOPIC_NAMES[ticket.topic]} · Raised {ticketDate(ticket.createdAt)}
              </span>
            </span>
            <span className={`help__status help__status--${ticket.status}`}>
              {SUPPORT_STATUS_NAMES[ticket.status]}
            </span>
          </li>
        ))}
      </ul>
      <p className="help__tickets-note">We reply to your account’s email.</p>
    </section>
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
