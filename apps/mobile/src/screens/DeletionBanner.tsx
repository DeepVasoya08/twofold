import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { deletionBanner } from '@arcafold/core/deletion';
import { errorMessage } from '@arcafold/core/errors';

import { formatLongDay } from '../library/storage-text';
import { useAccount } from '../session/account';
import { usePalette } from '../ui/theme';

/**
 * A quiet amber line under the header of every main screen while the account waits to be
 * deleted, with the way back. It stays until the account is recovered or erased.
 */
export function DeletionBanner() {
  const { deleteAt, recoverAccount } = useAccount();
  const palette = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (deleteAt === null) return null;
  const recover = () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    recoverAccount()
      .catch((caught: unknown) => {
        setError(errorMessage(caught));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <View
      style={[styles.banner, { backgroundColor: `${palette.warning}26` }]}
      accessibilityRole="summary"
    >
      <Text style={[styles.text, { color: palette.text }]}>
        {error ?? deletionBanner(formatLongDay(deleteAt))}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={recover}
        disabled={busy}
        hitSlop={8}
        style={styles.action}
      >
        <Text style={[styles.actionText, { color: palette.accent }]}>
          {busy ? 'Recovering…' : 'Recover account'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    gap: 4,
  },
  text: { fontSize: 14, lineHeight: 20 },
  action: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  actionText: { fontSize: 14, fontWeight: '600' },
});
