import React, {useEffect} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {runOnJS} from 'react-native-worklets';

/*
 * The "GREAT! +70" that floats up off a found word: a small frosted pill in
 * the same light style as the scoreboard and the word preview. It fades in,
 * drifts up and fades out, with no pop or overshoot. One shared value drives
 * it; the parent drops it when it's done.
 */

export type ScorePopupItem = {
  key: string;
  // Centre of the found word, in board coordinates.
  x: number;
  y: number;
  points: number;
  wordLength: number;
  // Seconds the find added to the wave clock (0 = none, not shown).
  bonusSeconds?: number;
};

type WordWaveScorePopupProps = {
  item: ScorePopupItem;
  cellSize: number;
  boardWidth: number;
  onDone: (key: string) => void;
};

// Fixed box the pill is centred in, so it can be placed by its centre. Wide
// enough for the longest pill (praise + points + time bonus).
const BOX_WIDTH = 240;
const BOX_HEIGHT = 32;
const DURATION_MS = 1000;

const PRAISE: Record<number, {text: string; color: string}> = {
  4: {text: 'NICE!', color: '#A8F5BC'},
  5: {text: 'GREAT!', color: '#A6F0FF'},
  6: {text: 'AMAZING!', color: '#FFC2DE'},
  7: {text: 'LEGENDARY!', color: '#FFE08A'},
};

const WordWaveScorePopup: React.FC<WordWaveScorePopupProps> = ({
  item,
  cellSize,
  boardWidth,
  onDone,
}) => {
  const progress = useSharedValue(0);
  const praise = PRAISE[Math.min(item.wordLength, 7)];
  const rise = cellSize * 1.1;

  useEffect(() => {
    progress.value = withTiming(
      1,
      {duration: DURATION_MS, easing: Easing.out(Easing.quad)},
      finished => {
        if (finished) {
          runOnJS(onDone)(item.key);
        }
      },
    );
  }, [item.key, onDone, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.12, 0.7, 1], [0, 1, 1, 0]),
    transform: [
      {translateY: -rise * progress.value},
      {scale: interpolate(progress.value, [0, 0.2, 1], [0.92, 1, 1])},
    ],
  }));

  // Keep the popup on the board horizontally.
  const left = Math.max(
    -10,
    Math.min(boardWidth - BOX_WIDTH + 10, item.x - BOX_WIDTH / 2),
  );

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.box, {left, top: item.y - BOX_HEIGHT / 2}, style]}>
      <View style={styles.pill}>
        {praise && (
          <>
            <Text
              allowFontScaling={false}
              style={[styles.praise, {color: praise.color}]}>
              {praise.text}
            </Text>
            <View style={styles.divider} />
          </>
        )}
        <Text allowFontScaling={false} style={styles.points}>
          +{item.points}
        </Text>
        {Boolean(item.bonusSeconds) && (
          <>
            <View style={styles.divider} />
            <Text allowFontScaling={false} style={styles.bonus}>
              +{item.bonusSeconds}s
            </Text>
          </>
        )}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    width: BOX_WIDTH,
    height: BOX_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 30,
    paddingHorizontal: 14,
    borderRadius: 15,
    backgroundColor: 'rgba(74,35,150,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  praise: {
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  divider: {
    width: 1,
    height: 14,
    marginHorizontal: 9,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  points: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  bonus: {
    color: '#FFE08A',
    fontSize: 15,
    fontWeight: '900',
  },
});

export default WordWaveScorePopup;
