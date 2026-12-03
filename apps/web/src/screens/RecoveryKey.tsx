import { useState } from 'react';

import { useAccount } from '../app/account';
import { useRouter } from '../app/router';
import { parseNext, paths } from '../app/routes';
import { useToast } from '../app/toast';
import { WAIT_FOR_TRANSFERS, useTransfersRunning } from '../app/transfers';
import { useSubmit } from '../app/use-submit';
import { AuthLayout } from '../components/AuthLayout';
import { FormAlert } from '../components/FormAlert';
import { Icon } from '../components/Icon';
import { parsePlanChoice, withPlanChoice } from '../lib/billing';
import { downloadFiles } from '../lib/download-files';
import { RECOVERY_FILE_NAME, recoveryFile } from '../lib/recovery-file';

import './recovery-key.css';

/** What the screen says for each change started from Settings, and once it's made. */
const CHANGES = {
  password: {
    subtitle:
      'Your new main password comes with a new recovery key. Save these 12 words: your old ones stop working once you continue.',
    done: 'Password changed',
  },
  'recovery-key': {
    subtitle:
      'These 12 words replace your old recovery key, which stops working once you continue.',
    done: 'New recovery key saved',
  },
  recover: {
    subtitle:
      'Your new password comes with a new recovery key. Save these 12 words: the ones you just entered stop working once you continue.',
    done: 'Password reset. Welcome back.',
  },
} as const;

/**
 * Step 2 of sign-up, the new words for a new main password or recovery key from Settings, or
 * the new words for a password reset with the recovery key (/recover).
 * The words are made on this device and are never sent anywhere; only a slot sealed with them
 * is.
 */
export function RecoveryKey() {
  const { navigate, search } = useRouter();
  const toast = useToast();
  const { pendingSignUp, completeSignUp, pendingKeyChange, completeKeyChange } = useAccount();
  const transfersRunning = useTransfersRunning();
  const { busy, error, setError, run } = useSubmit();
  const [saved, setSaved] = useState(false);
  // Ticking the box saves a copy once; the Download button is there for another.
  const [downloaded, setDownloaded] = useState(false);
  const signingUp = pendingSignUp !== null;
  const words = pendingSignUp?.recoveryWords ?? pendingKeyChange?.recoveryWords ?? [];

  const copy = () => {
    void navigator.clipboard.writeText(words.join(' ')).then(
      () => {
        toast.show('Recovery key copied');
      },
      () => {
        toast.show('Copy failed. Write the words down instead.');
      },
    );
  };

  const download = () => {
    downloadFiles([recoveryFile(words)]);
    setDownloaded(true);
  };

  const onContinue = () => {
    if (signingUp) {
      void run(completeSignUp).then((ok) => {
        // Back to the invite link they followed, if they came from one. Otherwise on to
        // picking how much storage, with any plan picked on the landing page already chosen.
        if (ok) {
          navigate(parseNext(search) ?? withPlanChoice(paths.choosePlan, parsePlanChoice(search)));
        }
      });
      return;
    }
    if (!pendingKeyChange) return;
    if (transfersRunning) {
      setError(WAIT_FOR_TRANSFERS);
      return;
    }
    const { kind } = pendingKeyChange;
    const { done } = CHANGES[kind];
    void run(completeKeyChange).then((ok) => {
      if (!ok) return;
      toast.show(done);
      // In place of this screen: its words are no use any more.
      navigate(kind === 'recover' ? paths.gallery : paths.settings, { replace: true });
    });
  };

  return (
    <AuthLayout
      title="Save your recovery key"
      subtitle={
        pendingKeyChange && !signingUp
          ? CHANGES[pendingKeyChange.kind].subtitle
          : 'If you ever forget your password, these 12 words are the only way back into your photos. Not even we can help without them.'
      }
      {...(signingUp ? { step: { current: 2, total: 2 } } : {})}
    >
      <div className="recovery">
        <ol className="recovery__words" aria-label="Recovery key" aria-busy={words.length === 0}>
          {words.map((word, index) => (
            <li key={index} className="recovery__word">
              {word}
            </li>
          ))}
        </ol>
        <div className="recovery__actions">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={copy}
            disabled={words.length === 0}
          >
            <Icon name="copy" size={18} />
            Copy words
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={download}
            disabled={words.length === 0}
          >
            <Icon name="download" size={18} />
            Download
          </button>
        </div>
      </div>

      <ul className="tips">
        <li>
          <Icon name="check" size={16} /> Write them on paper, or keep them in a password manager.
        </li>
        <li>
          <Icon name="check" size={16} /> Don&apos;t share them with anyone.
        </li>
      </ul>

      <label className="checkbox">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => {
            const checked = event.currentTarget.checked;
            setSaved(checked);
            if (checked && !downloaded && words.length > 0) download();
          }}
        />
        <span>I&apos;ve saved my recovery key somewhere safe</span>
      </label>
      <p className="recovery__note">
        {downloaded
          ? `Also downloaded to this device as ${RECOVERY_FILE_NAME}.`
          : 'Ticking this also downloads the words as a text file, just in case.'}
      </p>

      <FormAlert message={error} />
      <button
        type="button"
        className="btn btn--primary btn--block btn--lg"
        disabled={!saved || busy || words.length === 0}
        aria-busy={busy}
        onClick={onContinue}
      >
        {busy ? 'Saving…' : 'Continue'}
      </button>
    </AuthLayout>
  );
}
