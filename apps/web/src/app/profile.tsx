import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { makeProfileImage } from '../lib/profile-image';
import type { ProfilePhotoStore, ProfilePicture } from '@arcafold/core/profile-photo';
import { FormError } from '@arcafold/core/errors';

interface ProfileValue {
  /** In-memory object URL of the decrypted profile photo, or null if there is none. */
  photo: string | null;
  /** The built-in avatar chosen instead of a photo, or null. */
  avatar: string | null;
  /** Shrinks, encrypts and saves a new photo; null removes the photo or avatar. */
  setPhoto: (file: Blob | null) => Promise<void>;
  /** Uses a built-in avatar instead of a photo. */
  setAvatar: (id: string) => Promise<void>;
}

const ProfileContext = createContext<ProfileValue | null>(null);

const CANT_READ = 'Arcafold couldn’t read that photo. Try a JPEG or PNG.';

/**
 * The open space's profile photo, decrypted in memory. Mounted with the vault, so locking
 * throws it away; the object URL is revoked when it's replaced or unmounted.
 */
export function ProfileProvider({
  children,
  store,
}: {
  children: ReactNode;
  store: ProfilePhotoStore;
}) {
  const [photo, setPhotoUrl] = useState<string | null>(null);
  const [avatar, setAvatarId] = useState<string | null>(null);
  const current = useRef<string | null>(null);

  const show = (picture: ProfilePicture | null) => {
    if (current.current) URL.revokeObjectURL(current.current);
    current.current =
      picture?.kind === 'photo'
        ? URL.createObjectURL(new Blob([picture.jpeg], { type: 'image/jpeg' }))
        : null;
    setPhotoUrl(current.current);
    setAvatarId(picture?.kind === 'avatar' ? picture.id : null);
  };

  useEffect(() => {
    let cancelled = false;
    store.load().then(
      (picture) => {
        if (!cancelled && picture) show(picture);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
      if (current.current) URL.revokeObjectURL(current.current);
      current.current = null;
    };
  }, [store]);

  const value = useMemo<ProfileValue>(
    () => ({
      photo,
      avatar,
      setPhoto: async (file) => {
        if (!file) {
          await store.remove();
          show(null);
          return;
        }
        const jpeg = await makeProfileImage(file);
        if (!jpeg) throw new FormError(CANT_READ);
        await store.save(jpeg);
        show({ kind: 'photo', jpeg });
      },
      setAvatar: async (id) => {
        await store.saveAvatar(id);
        show({ kind: 'avatar', id });
      },
    }),
    [photo, avatar, store],
  );

  return <ProfileContext value={value}>{children}</ProfileContext>;
}

const locked = () => Promise.reject(new FormError('Unlock Arcafold first.'));

const noProfile: ProfileValue = { photo: null, avatar: null, setPhoto: locked, setAvatar: locked };

/** The open space's profile photo; none outside a vault (as on the unlock screen). */
export function useProfile(): ProfileValue {
  return useContext(ProfileContext) ?? noProfile;
}
