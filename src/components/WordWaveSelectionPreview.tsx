import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import Animated, {FadeIn, FadeOut} from 'react-native-reanimated';

/*
 * The word being dragged, in one light frosted pill.
 *
 *   forming → white letters on soft glass
 *   valid   → a warm gold tint, with the points it is worth
 *   used    → dimmed and struck through, with a small "used" note
 *
 * Calm on purpose: the pill only fades in and out, and simply resizes as
 * letters are added (animating the width let the new word poke out of the
 * pill mid-glide). Nothing pops or bounces mid-drag.
 */

type WordWaveSelectionPreviewProps = {
  word: string;
  valid: boolean;
  used: boolean;
  points: number;
  // Room the preview may use.
  maxWidth: number;
};

const FADE_IN = FadeIn.duration(120);
const FADE_OUT = FadeOut.duration(100);

const WordWaveSelectionPreview: React.FC<WordWaveSelectionPreviewProps> = ({
  word,
  valid,
  used,
  points,
  maxWidth,
}) => (
  <Animated.View
    pointerEvents="none"
    entering={FADE_IN}
    exiting={FADE_OUT}
    style={[
      styles.pill,
      {maxWidth},
      valid && styles.pillValid,
      used && styles.pillUsed,
    ]}>
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={[styles.word, valid && styles.wordValid, used && styles.wordUsed]}>
      {word}
    </Text>
    {(valid || used) && (
      <>
        <View style={[styles.divider, valid && styles.dividerValid]} />
        <Text
          allowFontScaling={false}
          style={valid ? styles.points : styles.usedNote}>
          {valid ? `+${points}` : 'used'}
        </Text>
      </>
    )}
  </Animated.View>
);

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 28,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  pillValid: {
    backgroundColor: 'rgba(255,214,90,0.2)',
    borderColor: 'rgba(255,224,138,0.75)',
  },
  pillUsed: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.18)',
  },
  word: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 3,
    // Balance the trailing letter spacing.
    marginRight: -3,
  },
  wordValid: {
    color: '#FFF1B8',
  },
  wordUsed: {
    color: 'rgba(255,255,255,0.5)',
    textDecorationLine: 'line-through',
  },
  divider: {
    width: 1,
    height: 14,
    marginHorizontal: 10,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  dividerValid: {
    backgroundColor: 'rgba(255,224,138,0.5)',
  },
  points: {
    color: '#FFE08A',
    fontSize: 13,
    fontWeight: '800',
  },
  usedNote: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 11,
    fontWeight: '700',
  },
});

export default WordWaveSelectionPreview;
