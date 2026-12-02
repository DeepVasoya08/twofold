import { memo } from 'react';
import { View } from 'react-native';

import type { BuiltInAvatar } from '@arcafold/core/avatars';

import { avatarShapeStyles } from './avatar-art-layout';

/**
 * One built-in avatar drawn with plain views: a round tile and a few shapes, no image and no
 * drawing library, so dozens cost next to nothing. Memoised, as the chooser draws them all.
 */
export const AvatarArt = memo(function AvatarArt({
  avatar,
  size,
}: {
  avatar: BuiltInAvatar;
  size: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: avatar.tone.background,
        overflow: 'hidden',
      }}
    >
      {avatarShapeStyles(avatar, size).map((style, i) => (
        <View key={i} style={style} />
      ))}
    </View>
  );
});
