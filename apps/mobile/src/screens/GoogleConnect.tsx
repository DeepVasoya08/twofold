import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PICKER_MAX_ITEMS, pickerClient } from '@arcafold/core/import/google-picker';

import { GooglePhotos } from '../../modules/google-photos';
import { connectGooglePhotos, connectMessage } from '../import/google-connect';
import type { ConnectStep } from '../import/google-connect';
import { count } from '../import/import-text';
import type { Library } from '../library/use-library';
import { useAccount } from '../session/account';
import { spaceName } from '../sharing/sharing-text';
import { Button, Note } from '../ui/kit';
import type { Palette } from '../ui/theme';

/**
 * "Connect Google Photos" on the phone: Google's own sign-in sheet, then the person picks
 * photos in Google Photos, and the import takes it from there, downloading each photo
 * straight to this phone to be encrypted. Arcafold never stays signed in to Google: the
 * import signs out when it ends. Shown only where the native module is (Android).
 */
export function GoogleConnect({
  library,
  palette,
  onStarted,
}: {
  library: Library;
  palette: Palette;
  /** An import started. */
  onStarted: () => void;
}) {
  const { space, holdLock } = useAccount();
  const [step, setStep] = useState<ConnectStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [videos, setVideos] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const { importer } = library;

  // Leaving the screen mid-connection stops it (and signs out of Google).
  useEffect(
    () => () => {
      abort.current?.abort();
    },
    [],
  );

  // Picking happens in Google Photos, away from Arcafold, so it doesn't lock meanwhile.
  const connecting = step !== null;
  useEffect(() => (connecting ? holdLock() : undefined), [connecting, holdLock]);

  if (!GooglePhotos) return null;
  const native = GooglePhotos;

  const connect = () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setVideos(0);
    void (async () => {
      try {
        const picked = await connectGooglePhotos(
          {
            authorize: () => native.authorizeAsync(),
            openPicker: (uri) => native.openPickerAsync(uri),
            client: (token) => pickerClient(token),
          },
          controller.signal,
          (next) => {
            if (!controller.signal.aborted) setStep(next);
          },
        );
        if (!picked) return;
        setVideos(picked.videos);
        if (picked.items.length === 0) {
          picked.signOut();
          setError(
            picked.videos > 0
              ? 'You only picked videos, which Arcafold can’t store yet.'
              : 'No photos were picked.',
          );
          return;
        }
        // The import downloads with the sign-in, so it signs out when it ends (or locks).
        const started = importer.start(
          picked.items.map((item) => ({ item, albums: [] })),
          picked.signOut,
        );
        if (started) onStarted();
        else picked.signOut();
      } catch (caught) {
        if (!controller.signal.aborted) setError(connectMessage(caught));
      } finally {
        if (abort.current === controller) {
          abort.current = null;
          setStep(null);
        }
      }
    })();
  };

  const cancel = () => {
    abort.current?.abort();
    abort.current = null;
    setStep(null);
  };

  if (step?.kind === 'picking' || step?.kind === 'reading') {
    const session = step.kind === 'picking' ? step.session : null;
    return (
      <View style={styles.box}>
        <Text style={[styles.body, { color: palette.text }]} accessibilityLiveRegion="polite">
          {session
            ? 'Connected. Choose your photos in Google Photos and tap Done there, then come back here.'
            : 'Getting the photos you picked…'}
        </Text>
        {session ? (
          <Button
            label="Open Google Photos"
            onPress={() => {
              void native.openPickerAsync(session.pickerUri).catch(() => undefined);
            }}
          />
        ) : null}
        <Button kind="secondary" label="Cancel" onPress={cancel} />
      </View>
    );
  }

  return (
    <View style={styles.box}>
      {error ? <Note error>{error}</Note> : null}
      {videos > 0 && !error ? <Note>{count(videos, 'video')} skipped.</Note> : null}
      <Text style={[styles.body, { color: palette.text }]}>
        Sign in with Google and pick the photos to bring into your {spaceName(space)}, up to{' '}
        {PICKER_MAX_ITEMS.toLocaleString('en-US')} at a time. Their dates come along; albums stay in
        Google Photos.
      </Text>
      <Button
        label="Connect Google Photos"
        busy={step?.kind === 'signing-in'}
        busyLabel="Waiting for Google…"
        onPress={connect}
      />
      <Note>
        Photos come straight from Google to this phone and are encrypted here. Arcafold never sees
        them or your Google account, and signs out of Google once the import ends.
      </Note>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  body: { fontSize: 15, lineHeight: 21 },
});
