import { StyleSheet, Text, View } from 'react-native';

import { findAvatar } from '@arcafold/core/avatars';

import { MemoryImage } from '../../modules/memory-image';
import { fonts } from '../theme';
import { AvatarArt } from './avatar-art';
import { initialOf } from './avatar-text';

/**
 * Your round avatar: your profile photo (from memory), else the built-in avatar you chose,
 * or else your initial on a plain colour.
 */
export function Avatar({
  imageId,
  avatarId = null,
  name,
  size,
  background,
  ink,
  borderColor,
}: {
  imageId: string | null;
  /** A built-in avatar's id; an unknown one shows the initial. */
  avatarId?: string | null;
  name: string;
  size: number;
  background: string;
  ink: string;
  borderColor?: string;
}) {
  const art = imageId ? null : findAvatar(avatarId);
  return (
    <View
      style={[
        styles.round,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: background,
          ...(borderColor ? { borderColor, borderWidth: Math.max(1, size / 26) } : {}),
        },
      ]}
    >
      {imageId ? (
        <MemoryImage imageId={imageId} fit="cover" maxSide={512} style={StyleSheet.absoluteFill} />
      ) : art ? (
        <AvatarArt avatar={art} size={size} />
      ) : (
        <Text style={[styles.initial, { color: ink, fontSize: size * 0.42 }]}>
          {initialOf(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  round: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.display },
});
