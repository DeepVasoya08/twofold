import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { AVATAR_GALLERY, FIRST_AVATAR, findAvatar, shuffleAvatars } from '@arcafold/core/avatars';
import type { BuiltInAvatar } from '@arcafold/core/avatars';

import { AvatarArt } from '../ui/avatar-art';
import { Button } from '../ui/kit';
import { usePalette } from '../ui/theme';

/** Tiles per row, as on the web. */
const COLUMNS = 6;
const TILE = 40;

/**
 * Picks one of the built-in avatars, as the web's chooser does: the chosen one large in an
 * arch, six to a row below, and Shuffle to deal them again. Nothing is saved until the
 * profile is. Animations run on the native thread and are skipped when the phone asks for
 * reduced motion.
 */
export function AvatarChooser({
  initial,
  onChoose,
  onBack,
}: {
  initial: string | null;
  onChoose: (id: string) => void;
  onBack: () => void;
}) {
  const palette = usePalette();
  const [order, setOrder] = useState<readonly BuiltInAvatar[]>(AVATAR_GALLERY);
  const [chosen, setChosen] = useState<BuiltInAvatar>(() => findAvatar(initial) ?? FIRST_AVATAR);
  // Native-driven values, made once: changing them never re-renders the grid.
  const [lift] = useState(() => new Animated.Value(1));
  const [deal] = useState(() => new Animated.Value(1));
  const [dealScale] = useState(() =>
    deal.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }),
  );
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (live) setReduceMotion(reduce);
    });
    return () => {
      live = false;
    };
  }, []);

  const play = (value: Animated.Value, from: number, duration: number) => {
    if (reduceMotion) return;
    value.setValue(from);
    Animated.timing(value, { toValue: 1, duration, useNativeDriver: true }).start();
  };

  const choose = (avatar: BuiltInAvatar) => {
    setChosen(avatar);
    play(lift, 0.88, 180);
  };

  const shuffle = () => {
    const next = shuffleAvatars(AVATAR_GALLERY);
    setOrder(next);
    choose(next[Math.floor(Math.random() * next.length)] ?? chosen);
    play(deal, 0, 240);
  };

  return (
    <View style={styles.chooser}>
      <View style={[styles.stage, { backgroundColor: palette.track }]}>
        <Animated.View
          style={[styles.preview, { borderColor: palette.surface, transform: [{ scale: lift }] }]}
          accessibilityLabel={`Chosen: ${chosen.label}`}
        >
          <AvatarArt avatar={chosen} size={88} />
        </Animated.View>
        <Text style={[styles.hint, { color: palette.muted }]}>
          Use one of these instead of a photo.
        </Text>
      </View>
      <Animated.View
        style={[styles.grid, { opacity: deal, transform: [{ scale: dealScale }] }]}
        accessibilityRole="radiogroup"
        accessibilityLabel="Avatars"
      >
        {order.map((avatar) => {
          const selected = avatar.id === chosen.id;
          return (
            <View key={avatar.id} style={styles.cell}>
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={avatar.label}
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  choose(avatar);
                }}
                style={[styles.tile, { borderColor: selected ? palette.accent : 'transparent' }]}
              >
                <AvatarArt avatar={avatar} size={TILE} />
              </Pressable>
            </View>
          );
        })}
      </Animated.View>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={shuffle}
          style={[styles.chip, { backgroundColor: palette.accentWash }]}
        >
          <Text style={[styles.chipText, { color: palette.accent }]}>Shuffle</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={[styles.chip, { borderColor: palette.border, borderWidth: 1 }]}
        >
          <Text style={[styles.chipText, { color: palette.muted }]}>Back</Text>
        </Pressable>
      </View>
      <Button
        label="Use this avatar"
        onPress={() => {
          onChoose(chosen.id);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  chooser: { gap: 14 },
  // A soft arch, like the album covers, holding the chosen avatar.
  stage: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 18,
    paddingBottom: 12,
    borderTopLeftRadius: 999,
    borderTopRightRadius: 999,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  preview: { borderRadius: 48, borderWidth: 4 },
  hint: { fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${String(100 / COLUMNS)}%`, alignItems: 'center', paddingVertical: 4 },
  tile: { borderRadius: TILE, borderWidth: 2, padding: 2 },
  row: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  chip: { height: 40, paddingHorizontal: 18, borderRadius: 20, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
});
