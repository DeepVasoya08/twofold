import { useState } from 'react';

import { deletionBanner } from '@arcafold/core/deletion';
import { errorMessage } from '@arcafold/core/errors';

import { useAccount } from '../app/account';
import { useToast } from '../app/toast';
import { formatDay } from '../lib/billing';

import './deletion-banner.css';

/**
 * A quiet line at the top of every screen while the account waits to be deleted, with the
 * way back. It doesn't go away until the account is recovered or erased.
 */
export function DeletionBanner() {
  const { deleteAt } = useAccount();
  if (deleteAt === null) return null;
  return <DeletionNotice deleteAt={deleteAt} />;
}

function DeletionNotice({ deleteAt }: { deleteAt: number }) {
  const { recoverAccount } = useAccount();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const recover = () => {
    if (busy) return;
    setBusy(true);
    recoverAccount()
      .then(
        () => {
          toast.show('Account recovered');
        },
        (error: unknown) => {
          toast.show(errorMessage(error));
        },
      )
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <div className="deletion-banner" role="status">
      <p className="deletion-banner__text">{deletionBanner(formatDay(deleteAt))}</p>
      <button type="button" className="btn btn--ghost btn--sm" onClick={recover} disabled={busy}>
        {busy ? 'Recovering…' : 'Recover account'}
      </button>
    </div>
  );
}
