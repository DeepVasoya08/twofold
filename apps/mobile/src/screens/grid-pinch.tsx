import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import type { GestureResponderEvent, GestureResponderHandlers } from 'react-native';

import { MAX_COLUMNS, MIN_COLUMNS, pinchColumns, pinchGive, spread } from '../library/grid-zoom';
import type { Palette } from '../ui/theme';

const STEPS = Array.from({ length: MAX_COLUMNS - MIN_COLUMNS + 1 }, (_, i) => MIN_COLUMNS + i);

const fingers = (event: GestureResponderEvent) => event.nativeEvent.touches;
const twoFingers = (event: GestureResponderEvent) => fingers(event).length >= 2;

/**
 * Two fingers on a photo grid change how many photos fit across, a step at a time as they
 * spread or close, like a phone's own gallery. One finger still scrolls and taps as before:
 * the grid only takes the touch once a second finger is down, and then holds it (scrolling
 * stops) until the fingers lift.
 *
 * Between steps the grid gives a little under the fingers (`scale`, on the native driver once
 * released), so the pinch feels live without laying the grid out on every frame. Only a step
 * lays it out again.
 */
export function useGridPinch(
  columns: number,
  onColumns: (columns: number) => void,
): {
  handlers: GestureResponderHandlers;
  scale: Animated.Value;
  pinching: boolean;
} {
  const [pinching, setPinching] = useState(false);
  const [pinch] = useState(() => createPinch(setPinching));
  useEffect(() => {
    pinch.follow(columns, onColumns);
  }, [pinch, columns, onColumns]);
  useEffect(
    () => () => {
      pinch.scale.stopAnimation();
    },
    [pinch],
  );
  return { handlers: pinch.handlers, scale: pinch.scale, pinching };
}

/** The gesture, made once per grid; it reads the latest columns through `follow`. */
function createPinch(setPinching: (pinching: boolean) => void) {
  const scale = new Animated.Value(1);
  let columns = 0;
  let onColumns: (columns: number) => void = () => undefined;
  // The fingers' distance when the last step was taken.
  let base = 0;

  const settle = () => {
    base = 0;
    setPinching(false);
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, bounciness: 4 }).start();
  };

  const responder = PanResponder.create({
    onStartShouldSetPanResponderCapture: twoFingers,
    onMoveShouldSetPanResponderCapture: twoFingers,
    onPanResponderGrant: (event) => {
      base = spread(fingers(event));
      setPinching(true);
    },
    onPanResponderMove: (event) => {
      const touches = fingers(event);
      if (touches.length < 2) return;
      const distance = spread(touches);
      if (base <= 0) {
        base = distance;
        return;
      }
      const ratio = distance / base;
      const next = pinchColumns(columns, ratio);
      if (next !== columns) {
        // A step: lay out again, and measure the next step from here.
        columns = next;
        base = distance;
        scale.setValue(1);
        onColumns(next);
      } else {
        scale.setValue(pinchGive(ratio));
      }
    },
    onPanResponderRelease: settle,
    onPanResponderTerminate: settle,
    // Once pinching, the list doesn't get the touch back mid-gesture.
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  });

  return {
    scale,
    handlers: responder.panHandlers,
    follow: (nextColumns: number, nextOnColumns: (columns: number) => void) => {
      columns = nextColumns;
      onColumns = nextOnColumns;
    },
  };
}

/**
 * A row of dots, one per size, shown while pinching so the steps and their ends are visible.
 * The larger dot is where the grid is now.
 */
export function PinchSteps({
  columns,
  palette,
}: {
  columns: number;
  palette: Palette;
}): ReactElement {
  return (
    <View pointerEvents="none" style={styles.wrap} accessibilityElementsHidden>
      <View
        style={[styles.pill, { backgroundColor: palette.surface, borderColor: palette.border }]}
      >
        {STEPS.map((step) => (
          <View
            key={step}
            style={[
              styles.dot,
              step === columns
                ? { backgroundColor: palette.accent, width: 18 }
                : { backgroundColor: palette.muted, opacity: 0.5 },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
