import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { api } from '@arcafold/core/api';
import { errorMessage } from '@arcafold/core/errors';
import type { ImportJob } from '@arcafold/core/import/importer';
import { planExport } from '@arcafold/core/import/plan';
import {
  albumsOf,
  itemsForSpace,
  pickedItems,
  yearGroups,
  yearsThatFit,
} from '@arcafold/core/import/selection';
import type { ImportPlan } from '@arcafold/core/import/takeout';
import type { Album } from '@arcafold/core/library/model';

import { PhotoPicker } from '../../modules/memory-image';
import { exportSources } from '../import/export-sources';
import {
  finishedText,
  fitText,
  foundText,
  nothingFound,
  progressPercent,
  progressText,
  yearDetail,
  yearLabel,
} from '../import/import-text';
import type { Library } from '../library/use-library';
import { useAccount } from '../session/account';
import { spaceName } from '../sharing/sharing-text';
import { Button, CheckBox, Note } from '../ui/kit';
import { usePalette } from '../ui/theme';
import { GoogleConnect } from './GoogleConnect';
import type { Palette } from '../ui/theme';

const TAKEOUT_URL = 'https://takeout.google.com/';
const APPLE_DATA_URL = 'https://privacy.apple.com/';

/** Where the photos come from, which decides the steps shown. */
type From = 'google' | 'apple';

const SOURCES: readonly (readonly [From, string])[] = [
  ['google', 'Google Photos'],
  ['apple', 'Apple Photos'],
];

function Steps({ steps, palette }: { steps: readonly string[]; palette: Palette }) {
  return (
    <View style={styles.steps}>
      {steps.map((step, index) => (
        <View key={step} style={styles.step}>
          <Text style={[styles.stepNumber, { color: palette.accent }]}>{index + 1}</Text>
          <Text style={[styles.body, styles.stepText, { color: palette.text }]}>{step}</Text>
        </View>
      ))}
    </View>
  );
}

/** Where the photos come from, and how to get an export of them onto this phone. */
function ChooseSource({
  from,
  onFrom,
  onChoose,
  onAddPhotos,
  palette,
  connect,
}: {
  from: From;
  onFrom: (from: From) => void;
  onChoose: () => void;
  onAddPhotos: () => void;
  palette: Palette;
  /** Connect Google Photos, the quick way, shown first on the Google tab. */
  connect: ReactNode;
}) {
  return (
    <>
      <View style={[styles.tabs, { borderColor: palette.border }]} accessibilityRole="tablist">
        {SOURCES.map(([value, label]) => {
          const chosen = value === from;
          return (
            <Pressable
              key={value}
              accessibilityRole="tab"
              accessibilityState={{ selected: chosen }}
              onPress={() => {
                onFrom(value);
              }}
              style={[styles.tab, chosen && { backgroundColor: palette.text }]}
            >
              <Text style={[styles.tabText, { color: chosen ? palette.background : palette.text }]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {from === 'google' ? (
        <>
          {connect}
          <Text style={[styles.heading, { color: palette.text }]}>
            Moving everything, with albums? Use Google Takeout
          </Text>
          <Steps
            palette={palette}
            steps={[
              'Open Google Takeout, tap Deselect all, then tick Google Photos.',
              'Choose .zip files, then create the export.',
              'When Google emails you, download every zip to this phone, then choose them here.',
            ]}
          />
          <Button
            kind="link"
            label="Open Google Takeout"
            onPress={() => {
              void Linking.openURL(TAKEOUT_URL);
            }}
          />
        </>
      ) : (
        <>
          <Text style={[styles.body, { color: palette.text }]}>
            Photos already on this phone? Add them the usual way, with Add photos.
          </Text>
          <Button kind="secondary" label="Add photos" onPress={onAddPhotos} />
          <Text style={[styles.heading, { color: palette.text }]}>
            Move everything from iCloud, with albums
          </Text>
          <Steps
            palette={palette}
            steps={[
              'Open privacy.apple.com, sign in and choose Request a copy of your data.',
              'Tick iCloud Photos, pick a file size, and finish the request.',
              'When Apple emails you, download every part to this phone, then choose the zips here. Albums, favorites and dates come along.',
            ]}
          />
          <Button
            kind="link"
            label="Open privacy.apple.com"
            onPress={() => {
              void Linking.openURL(APPLE_DATA_URL);
            }}
          />
        </>
      )}
      <Button label="Choose zip files" onPress={onChoose} />
      <Note>
        Your export is read on this phone, where it is. Each photo is encrypted here before it’s
        uploaded, and the export itself never leaves this phone.
      </Note>
    </>
  );
}

/** What's in the export, and which years to bring in. */
function ReviewPlan({
  plan,
  library,
  free,
  palette,
  onCancel,
  onStarted,
}: {
  plan: ImportPlan;
  library: Library;
  /** Bytes left to fill, or null while it's being found out. */
  free: number | null;
  palette: Palette;
  onCancel: () => void;
  onStarted: () => void;
}) {
  const { space } = useAccount();
  const isPrivate = space === 'private';
  const { items, hidden } = useMemo(
    () => itemsForSpace(plan.items, isPrivate),
    [plan.items, isPrivate],
  );
  const groups = useMemo(() => yearGroups(items), [items]);
  const [years, setYears] = useState<Set<number | null> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Once the free space is known, the newest years that fit are picked to start with.
  const chosen = useMemo(
    () => years ?? (free === null ? new Set<number | null>() : yearsThatFit(groups, free)),
    [years, free, groups],
  );
  const picked = useMemo(() => pickedItems(items, chosen), [items, chosen]);
  const pickedBytes = groups
    .filter((group) => chosen.has(group.year))
    .reduce((total, group) => total + group.bytes, 0);
  const albums = albumsOf(picked, plan.albums);
  const tooBig = free !== null && pickedBytes > free;

  const toggle = (year: number | null, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(year);
    else next.delete(year);
    setYears(next);
  };

  const start = () => {
    if (busy || tooBig || picked.length === 0) return;
    setBusy(true);
    setError(null);
    void (async () => {
      try {
        // Albums are made first, or found by title if they're here from an earlier go.
        const made = new Map<string, Album>();
        for (const title of albums) {
          const existing = library.albums.find(
            (album) => album.library === undefined && album.title === title,
          );
          made.set(title, existing ?? (await library.createAlbum(title)));
        }
        const jobs: ImportJob[] = picked.map((item) => ({
          item,
          albums: item.albums.flatMap((title) => {
            const album = made.get(title);
            return album ? [album] : [];
          }),
        }));
        if (library.importer.start(jobs)) onStarted();
      } catch (caught) {
        setError(errorMessage(caught));
        setBusy(false);
      }
    })();
  };

  return (
    <>
      <Text style={[styles.body, { color: palette.text }]}>
        {foundText({
          photos: items.length,
          albums: plan.albums.length,
          videos: plan.videos,
          hidden,
        })}
      </Text>
      <Text style={[styles.heading, { color: palette.text }]}>Years to import</Text>
      <View style={[styles.years, { borderColor: palette.border }]}>
        {groups.map((group) => {
          const label = yearLabel(group, groups.length);
          return (
            <View key={label} style={styles.year}>
              <CheckBox
                checked={chosen.has(group.year)}
                label={label}
                onChange={(on) => {
                  if (!busy) toggle(group.year, on);
                }}
              />
              <Text style={[styles.small, { color: palette.muted }]}>{yearDetail(group)}</Text>
            </View>
          );
        })}
      </View>
      {free === null ? null : (
        <Note error={tooBig}>{fitText(pickedBytes, free, albums.length)}</Note>
      )}
      {error ? <Note error>{error}</Note> : null}
      <Button
        label={picked.length === 0 ? 'Import' : `Import ${picked.length.toLocaleString('en-US')}`}
        busy={busy}
        busyLabel="Starting…"
        disabled={tooBig || picked.length === 0 || free === null}
        onPress={start}
      />
      <Button kind="secondary" label="Choose other files" onPress={onCancel} />
    </>
  );
}

/** The import going on, or how it went. */
function ImportStatus({
  library,
  palette,
  onDone,
  onAgain,
}: {
  library: Library;
  palette: Palette;
  /** Shows the photos the import brought in. */
  onDone: (photoIds: readonly string[]) => void;
  onAgain: () => void;
}) {
  const { imports, importer } = library;
  if (imports.phase === 'running') {
    const percent = progressPercent(imports);
    return (
      <>
        <Text
          style={[styles.lead, { color: palette.text }]}
          accessibilityLiveRegion="polite"
          accessibilityRole="text"
        >
          {progressText(imports)}
        </Text>
        <View
          style={[styles.track, { backgroundColor: palette.track }]}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
        >
          <View
            style={[styles.bar, { width: `${String(percent)}%`, backgroundColor: palette.accent }]}
          />
        </View>
        <Note>
          You can keep using Arcafold while this runs, and it carries on in the background. Arcafold
          stays unlocked until it ends; locking stops it, and starting again later skips photos
          already brought in.
        </Note>
        <Button kind="secondary" label="Stop" disabled={imports.stopped} onPress={importer.stop} />
      </>
    );
  }
  return (
    <>
      <Text style={[styles.lead, { color: palette.text }]} accessibilityLiveRegion="polite">
        {finishedText(imports)}
      </Text>
      {imports.failures.length > 0 ? (
        <View style={styles.failures}>
          <Note error>
            {imports.failures.length === 1
              ? '1 photo couldn’t be imported:'
              : `${imports.failures.length.toLocaleString('en-US')} photos couldn’t be imported:`}
          </Note>
          {imports.failures.slice(0, 20).map((failure, index) => (
            <Text
              key={`${failure.name}-${String(index)}`}
              style={[styles.small, { color: palette.muted }]}
              numberOfLines={2}
            >
              {failure.name}: {failure.error}
            </Text>
          ))}
        </View>
      ) : null}
      <Button
        label="See photos"
        onPress={() => {
          onDone(importer.photoIds());
        }}
      />
      <Button kind="secondary" label="Import more" onPress={onAgain} />
    </>
  );
}

/**
 * Bringing photos in from a Google Photos or Apple Photos export, on the phone: the export's
 * zips are picked with Android's file picker and read where they are, a photo at a time.
 * Each photo goes through the same encryption as an upload, into the open space, with its
 * date, albums and favorite kept where the export records them. Photos already here are
 * skipped.
 */
export function ImportScreen({
  library,
  onClose,
  onAddPhotos,
  onStarted,
  onSeePhotos,
}: {
  library: Library;
  onClose: () => void;
  /** Leaves for the photos the import brought in. */
  onSeePhotos: (photoIds: readonly string[]) => void;
  /** An import started (Android is asked whether Arcafold may say when it ends). */
  onStarted: () => void;
  /** Opens the phone's photo picker, for photos already on this phone. */
  onAddPhotos: () => void;
}) {
  const { space, onSystemScreen } = useAccount();
  const palette = usePalette();
  const [from, setFrom] = useState<From>('google');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [free, setFree] = useState<number | null>(null);
  const { importer, imports } = library;

  useEffect(() => {
    let live = true;
    api.storage().then(
      ({ used, limit }) => {
        if (live) setFree(Math.max(0, limit - used));
      },
      () => {
        if (live)
          setError('Your storage couldn’t be checked. Check your connection and try again.');
      },
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => {
      back.remove();
    };
  }, [onClose]);

  const choose = () => {
    setError(null);
    void (async () => {
      try {
        const files = await onSystemScreen(() => PhotoPicker.pickFilesAsync());
        if (files.length === 0) return;
        setReading(true);
        const found = await planExport(await exportSources(files, PhotoPicker));
        if (found.items.length === 0) setError(nothingFound(found.videos));
        else setPlan(found);
      } catch (caught) {
        setError(errorMessage(caught));
      } finally {
        setReading(false);
      }
    })();
  };

  let body;
  if (imports.phase !== 'idle') {
    body = (
      <ImportStatus
        library={library}
        palette={palette}
        onDone={onSeePhotos}
        onAgain={() => {
          importer.reset();
          setPlan(null);
        }}
      />
    );
  } else if (reading) {
    body = (
      <View style={styles.reading} accessibilityLiveRegion="polite">
        <ActivityIndicator color={palette.accent} />
        <Text style={[styles.body, { color: palette.text }]}>Reading your export…</Text>
      </View>
    );
  } else if (plan) {
    body = (
      <ReviewPlan
        plan={plan}
        library={library}
        free={free}
        palette={palette}
        onCancel={() => {
          setPlan(null);
        }}
        onStarted={onStarted}
      />
    );
  } else {
    body = (
      <>
        {error ? <Note error>{error}</Note> : null}
        <ChooseSource
          from={from}
          onFrom={setFrom}
          onChoose={choose}
          onAddPhotos={onAddPhotos}
          palette={palette}
          connect={<GoogleConnect library={library} palette={palette} onStarted={onStarted} />}
        />
      </>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <View style={[styles.header, { paddingTop: (StatusBar.currentHeight ?? 24) + 12 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          hitSlop={12}
          style={styles.close}
        >
          <Text style={[styles.closeText, { color: palette.text }]}>✕</Text>
        </Pressable>
        <Text style={[styles.title, { color: palette.text }]} accessibilityRole="header">
          Import photos
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {imports.phase === 'idle' && !plan ? (
          <Text style={[styles.lead, { color: palette.muted }]}>
            Bring your photos and albums over from Google Photos or Apple Photos, into your{' '}
            {spaceName(space)}.
          </Text>
        ) : null}
        {body}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 22 },
  title: { flex: 1, fontSize: 20, fontWeight: '700' },
  content: { padding: 16, gap: 16, paddingBottom: 48 },
  lead: { fontSize: 15, lineHeight: 21 },
  body: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  heading: { fontSize: 16, fontWeight: '700', marginTop: 4 },
  tabs: { flexDirection: 'row', borderWidth: 1, borderRadius: 999, padding: 3 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999 },
  tabText: { fontSize: 14, fontWeight: '600' },
  steps: { gap: 10 },
  step: { flexDirection: 'row', gap: 10 },
  stepNumber: { fontSize: 15, fontWeight: '700', width: 16, lineHeight: 21 },
  stepText: { flex: 1 },
  years: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
  year: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  failures: { gap: 4 },
  reading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
