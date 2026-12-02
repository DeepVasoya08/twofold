import { useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';

import { AVATAR_GALLERY, FIRST_AVATAR, findAvatar, shuffleAvatars } from '@arcafold/core/avatars';
import type { BuiltInAvatar } from '@arcafold/core/avatars';

import { AvatarArt } from './AvatarArt';
import { Icon } from './Icon';

import './avatar-chooser.css';

/** Tiles per row; arrow keys move by this much up and down. Matches avatar-chooser.css. */
const COLUMNS = 6;

/**
 * Picks one of the built-in avatars, for people who'd rather not use a photo. The chosen one
 * is shown large in an arch; Shuffle deals the tiles in a new order and picks one at random.
 * Nothing is saved until the profile is.
 */
export function AvatarChooser({
  initial,
  onChoose,
  onCancel,
}: {
  initial: string | null;
  onChoose: (id: string) => void;
  onCancel: () => void;
}) {
  const [order, setOrder] = useState<readonly BuiltInAvatar[]>(AVATAR_GALLERY);
  const [chosen, setChosen] = useState<BuiltInAvatar>(() => findAvatar(initial) ?? FIRST_AVATAR);
  // Bumped on each shuffle so the tiles replay their arrival.
  const [deal, setDeal] = useState(0);
  const grid = useRef<HTMLDivElement>(null);

  const focusTile = (id: string) => {
    grid.current?.querySelector<HTMLButtonElement>(`[data-avatar="${id}"]`)?.focus();
  };

  const shuffle = () => {
    const next = shuffleAvatars(AVATAR_GALLERY);
    setOrder(next);
    setChosen(next[Math.floor(Math.random() * next.length)] ?? chosen);
    setDeal((n) => n + 1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS,
    };
    const step = steps[event.key];
    const at = order.indexOf(chosen);
    let target: number | null = null;
    if (step !== undefined) target = Math.min(order.length - 1, Math.max(0, at + step));
    if (event.key === 'Home') target = 0;
    if (event.key === 'End') target = order.length - 1;
    const next = target === null ? undefined : order[target];
    if (!next) return;
    event.preventDefault();
    setChosen(next);
    focusTile(next.id);
  };

  return (
    <div className="avatar-chooser">
      <div className="avatar-chooser__stage">
        {/* Keyed by id, so each new choice settles in with a small lift. */}
        <span key={chosen.id} className="avatar-chooser__preview">
          <AvatarArt avatar={chosen} />
        </span>
        <p className="avatar-chooser__hint">Use one of these instead of a photo.</p>
      </div>
      <div
        ref={grid}
        key={deal}
        className="avatar-chooser__grid"
        role="radiogroup"
        aria-label="Avatars"
        onKeyDown={onKeyDown}
      >
        {order.map((avatar, i) => {
          const selected = avatar.id === chosen.id;
          return (
            <button
              key={avatar.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={avatar.label}
              data-avatar={avatar.id}
              tabIndex={selected ? 0 : -1}
              className="avatar-chooser__tile"
              style={{ '--i': i } as CSSProperties}
              onClick={() => {
                setChosen(avatar);
              }}
            >
              <AvatarArt avatar={avatar} />
            </button>
          );
        })}
      </div>
      <div className="dialog__actions avatar-chooser__actions">
        <button type="button" className="btn btn--ghost avatar-chooser__shuffle" onClick={shuffle}>
          <Icon name="shuffle" size={16} />
          Shuffle
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Back
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            onChoose(chosen.id);
          }}
        >
          Use this avatar
        </button>
      </div>
    </div>
  );
}
