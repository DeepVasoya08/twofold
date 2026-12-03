import { useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';

import { supportApi } from '@arcafold/core/api';
import { isValidEmail } from '@arcafold/core/password';
import { searchAnswers } from '@arcafold/core/support/help';
import {
  attachmentProblem,
  attachmentTypeOf,
  isAttachmentType,
  toBase64,
} from '@arcafold/core/support/ticket';
import { SUPPORT_LIMITS, SUPPORT_TOPICS, SUPPORT_TOPIC_NAMES } from '@arcafold/types';
import type { SupportAttachment, SupportTicketSummary, SupportTopic } from '@arcafold/types';

import { useOptionalAccount } from '../app/account';
import { Link, useRouter } from '../app/router';
import { paths } from '../app/routes';
import { useSubmit } from '../app/use-submit';
import { TextField } from '../components/Field';
import { FormAlert } from '../components/FormAlert';
import { Icon } from '../components/Icon';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { webAnswers } from '../site/help';

import './help.css';

function topicFrom(search: string): SupportTopic {
  const topic = new URLSearchParams(search).get('topic');
  return (SUPPORT_TOPICS as readonly string[]).includes(topic ?? '')
    ? (topic as SupportTopic)
    : 'other';
}

/** A signed-out person's confirmed email, and the pass the server swapped the code for. */
interface Confirmed {
  email: string;
  pass: string;
}

/**
 * Raising a support ticket (docs/support.md), reached after an answer didn't help. Signed
 * out, the email is confirmed with a code first, since that's where we reply.
 */
export function SupportTicket() {
  const account = useOptionalAccount();
  const status = account?.state.status;
  const signedIn = status === 'locked' || status === 'unlocked';
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const [raised, setRaised] = useState<SupportTicketSummary | null>(null);

  return (
    <div className="help">
      <SiteHeader />
      <main className="help__main">
        <nav aria-label="Breadcrumb" className="ticket__lede">
          <Link to={paths.help}>Help</Link> › Raise a ticket
        </nav>
        {raised ? (
          <Raised ticket={raised} />
        ) : status === 'loading' ? null : signedIn || confirmed ? (
          <TicketForm confirmed={confirmed} onRaised={setRaised} />
        ) : (
          <ConfirmEmailStep onConfirmed={setConfirmed} />
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

function ConfirmEmailStep({ onConfirmed }: { onConfirmed: (confirmed: Confirmed) => void }) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const { busy, error, setError, run } = useSubmit();

  const send = (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    const address = email.trim();
    if (!isValidEmail(address)) {
      setError('Enter the email we should reply to.');
      return;
    }
    void run(async () => {
      await supportApi.sendCode(address);
      setSentTo(address);
    });
  };

  const confirm = (event: SubmitEvent) => {
    event.preventDefault();
    if (busy || !sentTo) return;
    if (!code.trim()) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    void run(async () => {
      const { pass } = await supportApi.verify(sentTo, code.trim());
      onConfirmed({ email: sentTo, pass });
    });
  };

  return (
    <div className="ticket__layout">
      {sentTo ? (
        <form className="ticket__form" onSubmit={confirm} noValidate>
          <div>
            <h1>Check your email</h1>
            <p className="ticket__lede">
              We sent a 6-digit code to <strong>{sentTo}</strong>. It works for 10 minutes.
            </p>
          </div>
          <TextField
            label="Code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={code}
            onChange={(event) => {
              setCode(event.currentTarget.value);
              setError(null);
            }}
            error={error}
          />
          <div className="ticket__actions">
            <button type="submit" className="btn btn--primary" disabled={busy}>
              Confirm code
            </button>
          </div>
        </form>
      ) : (
        <form className="ticket__form" onSubmit={send} noValidate>
          <div>
            <h1>Raise a ticket</h1>
            <p className="ticket__lede">
              We’ll reply by email, so we check it’s yours first. Signed in? Your tickets are linked
              to your account.
            </p>
          </div>
          <TextField
            label="Your email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.currentTarget.value);
              setError(null);
            }}
            error={error}
          />
          <p className="ticket__warning">
            <Icon name="lock" size={18} />
            <span>
              Support can’t unlock your photos or reset your password. If you’ve lost both, only
              your recovery key can get you back in.
            </span>
          </p>
          <div className="ticket__actions">
            <Link to={paths.login} className="btn">
              Log in instead
            </Link>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              Send code
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

interface PickedAttachment {
  name: string;
  size: number;
  type: string;
  file: File;
}

function TicketForm({
  confirmed,
  onRaised,
}: {
  confirmed: Confirmed | null;
  onRaised: (ticket: SupportTicketSummary) => void;
}) {
  const { search } = useRouter();
  const from = new URLSearchParams(search).get('from');
  const [topic, setTopic] = useState<SupportTopic>(() => topicFrom(search));
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<PickedAttachment[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [includeDevice, setIncludeDevice] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const { busy, error, setError, run } = useSubmit();

  const suggestions = useMemo(
    () =>
      searchAnswers(webAnswers, subject, 4)
        .filter((answer) => answer.id !== from)
        .slice(0, 3),
    [subject, from],
  );

  const pick = (picked: FileList | null) => {
    if (!picked) return;
    let next = files;
    for (const file of Array.from(picked)) {
      const type = attachmentTypeOf(file);
      const problem = attachmentProblem({ type, size: file.size }, next);
      if (problem) {
        setFileError(problem);
        break;
      }
      next = [...next, { name: file.name, size: file.size, type, file }];
    }
    setFiles(next);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!subject.trim() || !message.trim()) {
      setError('Add a subject and tell us what happened.');
      return;
    }
    void run(async () => {
      const attachments: SupportAttachment[] = [];
      for (const picked of files) {
        if (!isAttachmentType(picked.type)) continue;
        const bytes = new Uint8Array(await picked.file.arrayBuffer());
        attachments.push({ type: picked.type, data: toBase64(bytes) });
      }
      const { ticket } = await supportApi.raise({
        topic,
        subject: subject.trim(),
        message: message.trim(),
        attachments,
        includeDevice,
        appVersion: 'web',
        ...(confirmed && { email: confirmed.email, pass: confirmed.pass }),
      });
      onRaised(ticket);
    });
  };

  return (
    <div className="ticket__layout">
      <form className="ticket__form" onSubmit={submit} noValidate>
        <div>
          <h1>Raise a ticket</h1>
          <p className="ticket__lede">
            We reply by email{confirmed ? ` to ${confirmed.email}` : ''}, usually within a day.
          </p>
        </div>
        <p className="ticket__warning">
          <Icon name="info" size={18} />
          <span>
            Your photos stay encrypted, but what you write and attach here is readable by our
            support team. Never include your password or recovery key.
          </span>
        </p>
        <div className="field">
          <label className="field__label" htmlFor="ticket-topic">
            Topic
          </label>
          <select
            id="ticket-topic"
            className="ticket__select"
            value={topic}
            onChange={(event) => {
              setTopic(event.currentTarget.value as SupportTopic);
            }}
          >
            {SUPPORT_TOPICS.map((id) => (
              <option key={id} value={id}>
                {SUPPORT_TOPIC_NAMES[id]}
              </option>
            ))}
          </select>
        </div>
        <TextField
          label="Subject"
          maxLength={SUPPORT_LIMITS.subject}
          value={subject}
          onChange={(event) => {
            setSubject(event.currentTarget.value);
            setError(null);
          }}
        />
        <div className="field">
          <label className="field__label" htmlFor="ticket-message">
            What happened?
          </label>
          <textarea
            id="ticket-message"
            className="ticket__textarea"
            maxLength={SUPPORT_LIMITS.message}
            value={message}
            onChange={(event) => {
              setMessage(event.currentTarget.value);
              setError(null);
            }}
          />
          <span className="ticket__count">
            {message.length} / {SUPPORT_LIMITS.message}
          </span>
        </div>
        <div className="field">
          <span className="field__label">Attachments</span>
          <p className="field__hint">
            Up to 3 photos or PDFs, 5 MB each. Crop out any private photos first.
          </p>
          {files.length > 0 && (
            <ul className="ticket__files" aria-label="Attached files">
              {files.map((picked, index) => (
                <li key={`${picked.name}-${String(index)}`} className="ticket__file">
                  <span>{picked.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${picked.name}`}
                    onClick={() => {
                      setFiles(files.filter((_, at) => at !== index));
                      setFileError(null);
                    }}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif,application/pdf"
            multiple
            hidden
            aria-label="Attach files"
            onChange={(event) => {
              setFileError(null);
              pick(event.currentTarget.files);
              event.currentTarget.value = '';
            }}
          />
          {files.length < SUPPORT_LIMITS.attachments && (
            <button
              type="button"
              className="btn btn--sm ticket__add"
              onClick={() => fileInput.current?.click()}
            >
              <Icon name="plus" size={16} />
              Add file
            </button>
          )}
          {fileError && (
            <p className="field__error" role="alert">
              {fileError}
            </p>
          )}
        </div>
        <label className="ticket__check">
          <input
            type="checkbox"
            checked={includeDevice}
            onChange={(event) => {
              setIncludeDevice(event.currentTarget.checked);
            }}
          />
          <span>Include my browser and device type, so we can look into it faster</span>
        </label>
        <FormAlert message={error} />
        <div className="ticket__actions">
          <Link to={paths.help} className="btn">
            Cancel
          </Link>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? 'Sending…' : 'Send ticket'}
          </button>
        </div>
      </form>
      <aside className="ticket__suggest" aria-labelledby="ticket-suggest">
        <h2 id="ticket-suggest">These might answer it</h2>
        {suggestions.length > 0 ? (
          <ul>
            {suggestions.map((answer) => (
              <li key={answer.id}>
                <Link to={`${paths.help}#a-${answer.id}`}>{answer.question}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>Type a subject and we’ll look for answers that match.</p>
        )}
      </aside>
    </div>
  );
}

function Raised({ ticket }: { ticket: SupportTicketSummary }) {
  return (
    <section className="ticket__done" aria-live="polite">
      <h1>Ticket sent</h1>
      <span className="ticket__number">{ticket.number}</span>
      <p className="ticket__lede">
        We emailed you a copy and will reply there, usually within a day. You can follow its status
        in Help when you’re signed in.
      </p>
      <div className="ticket__actions">
        <Link to={paths.help} className="btn btn--primary">
          Back to Help
        </Link>
      </div>
    </section>
  );
}
