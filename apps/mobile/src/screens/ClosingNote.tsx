import { StyleSheet, Text, View } from 'react-native';

import { closingNote } from '@arcafold/core/deletion';

import { formatLongDay } from '../library/storage-text';
import { usePalette } from '../ui/theme';

/**
 * In an album or folder someone shared, once its owner asked to delete their account: when
 * it goes, so there's time to download it. The server already refuses anything new there.
 */
export function ClosingNote({ item }: { item: { library?: string; closesAt?: number } }) {
  const palette = usePalette();
  if (item.library === undefined || item.closesAt === undefined) return null;
  return (
    <View style={[styles.note, { backgroundColor: `${palette.warning}26` }]}>
      <Text style={[styles.text, { color: palette.text }]}>
        {closingNote(item.library, formatLongDay(item.closesAt))}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  text: { fontSize: 14, lineHeight: 20 },
});
