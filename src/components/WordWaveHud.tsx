import React, {useEffect, useRef} from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import LinearGradient from 'react-native-linear-gradient';
import Svg, {Circle} from 'react-native-svg';
import Trophy from '~/components/decorations/trophy';

/*
 * The Word Wave scoreboard: one glowing pill.
 *
 *   [wave badge] Wave 2/10  ●●○○○○○○○○  │  [trophy] Score 0
 *
 * The badge shows the seconds left over a faded wave icon, and the ring
 * around it is the drop timer. It drains smoothly and
 * without steps for the whole countdown, shifting from cyan through orange to
 * red, and the badge pulses while a drop is waiting on the player.
 *
 * Only the ring, the pulse and the score bounce animate, all on the UI thread.
 */

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const WAVE_ICON = require('~/assets/imgs/m_wave.png');

const BADGE_SIZE = 54;
const RING_STROKE = 4;
const RING_RADIUS = (BADGE_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const TIMER_RED = '#FF4D6D';

const PILL_RIM = ['#D58CFF', '#8A5CFF', '#6B48E0', '#B07CFF'];
const PILL_FILL = ['#351B82', '#29136A'];
const BADGE_FILL = ['#4B3BC8', '#2A1A86'];

const BUMP_SPRING = {mass: 0.4, damping: 8, stiffness: 260};

type WordWaveHudProps = {
  secondsLeft: number;
  totalSeconds: number;
  dropPending: boolean;
  // The timer only drains while the run is being played.
  running: boolean;
  score: number;
  wave: number;
  totalWaves: number;
};

const WordWaveHud: React.FC<WordWaveHudProps> = ({
  secondsLeft,
  totalSeconds,
  dropPending,
  running,
  score,
  wave,
  totalWaves,
}) => {
  const progress = useSharedValue(1);
  const pulse = useSharedValue(1);
  const scoreBump = useSharedValue(1);
  const previousSeconds = useRef(secondsLeft);
  const previousScore = useRef(score);

  // The game ticks once a second; each tick hands the ring a one-second
  // linear run to the next value, so the drain reads as one continuous motion.
  useEffect(() => {
    const refilled = secondsLeft > previousSeconds.current;
    previousSeconds.current = secondsLeft;

    if (dropPending) {
      progress.value = withTiming(0, {duration: 150});
      return;
    }

    const current = secondsLeft / totalSeconds;

    if (!running) {
      progress.value = withTiming(current, {duration: 250});
      return;
    }

    const next = Math.max(0, (secondsLeft - 1) / totalSeconds);
    const drain = (duration: number) =>
      withTiming(next, {duration, easing: Easing.linear});

    progress.value = refilled
      ? withSequence(
          withTiming(current, {duration: 250, easing: Easing.out(Easing.quad)}),
          drain(750),
        )
      : drain(1000);
  }, [dropPending, progress, running, secondsLeft, totalSeconds]);

  useEffect(() => {
    if (dropPending) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.08, {duration: 260}),
          withTiming(1, {duration: 260}),
        ),
        -1,
      );
    } else {
      cancelAnimation(pulse);
      pulse.value = withTiming(1, {duration: 120});
    }
  }, [dropPending, pulse]);

  useEffect(() => {
    if (score > previousScore.current) {
      scoreBump.value = withSequence(
        withTiming(1.25, {duration: 110}),
        withSpring(1, BUMP_SPRING),
      );
    }
    previousScore.current = score;
  }, [score, scoreBump]);

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (1 - progress.value),
    stroke: interpolateColor(
      progress.value,
      [0, 0.3, 0.6, 1],
      [TIMER_RED, '#FFA53D', '#7FEBFF', '#5EE6FF'],
      'HSV',
    ),
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{scale: pulse.value}],
  }));
  const scoreStyle = useAnimatedStyle(() => ({
    transform: [{scale: scoreBump.value}],
  }));

  return (
    <LinearGradient
      colors={PILL_RIM}
      start={{x: 0, y: 0}}
      end={{x: 1, y: 1}}
      style={styles.rim}>
      <LinearGradient colors={PILL_FILL} style={styles.fill}>
        <Animated.View style={[styles.badge, badgeStyle]}>
          <LinearGradient colors={BADGE_FILL} style={styles.badgeFill}>
            <Image source={WAVE_ICON} style={styles.waveIcon} />
            <Text
              allowFontScaling={false}
              style={[styles.seconds, dropPending && styles.secondsDanger]}>
              {dropPending ? '!' : secondsLeft}
            </Text>
          </LinearGradient>
          <Svg width={BADGE_SIZE} height={BADGE_SIZE} style={styles.ring}>
            <Circle
              cx={BADGE_SIZE / 2}
              cy={BADGE_SIZE / 2}
              r={RING_RADIUS}
              stroke={
                dropPending ? 'rgba(255,77,109,0.45)' : 'rgba(255,255,255,0.14)'
              }
              strokeWidth={RING_STROKE}
              fill="none"
            />
            <AnimatedCircle
              cx={BADGE_SIZE / 2}
              cy={BADGE_SIZE / 2}
              r={RING_RADIUS}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={RING_LENGTH}
              animatedProps={ringProps}
              fill="none"
            />
          </Svg>
        </Animated.View>

        <View style={styles.waveColumn}>
          <Text allowFontScaling={false} style={styles.waveLabel}>
            Wave <Text style={styles.waveNumber}>{wave}</Text>
            <Text style={styles.waveTotal}>/{totalWaves}</Text>
          </Text>
          <View style={styles.dots}>
            {Array.from({length: totalWaves}, (_, index) => (
              <View
                key={index}
                style={[styles.dot, index < wave && styles.dotFilled]}
              />
            ))}
          </View>
        </View>

        <View style={styles.divider} />
        <Trophy size={32} />
        <View style={styles.scoreColumn}>
          <Text allowFontScaling={false} style={styles.scoreLabel}>
            Score
          </Text>
          <Animated.Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[styles.scoreValue, scoreStyle]}>
            {score}
          </Animated.Text>
        </View>
      </LinearGradient>
    </LinearGradient>
  );
};

const PILL_HEIGHT = 62;

const styles = StyleSheet.create({
  // Same overall height as the old badge strip, so nothing below moves.
  rim: {
    width: '100%',
    maxWidth: 440,
    height: PILL_HEIGHT,
    borderRadius: PILL_HEIGHT / 2,
    padding: 1.5,
  },
  fill: {
    flex: 1,
    borderRadius: PILL_HEIGHT / 2 - 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 3,
    paddingRight: 18,
  },
  badge: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeFill: {
    width: BADGE_SIZE - RING_STROKE * 2 - 2,
    height: BADGE_SIZE - RING_STROKE * 2 - 2,
    borderRadius: BADGE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Faded behind the seconds so the number reads clearly.
  waveIcon: {
    position: 'absolute',
    width: 50,
    height: 50,
    opacity: 0.35,
  },
  seconds: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    textShadowColor: 'rgba(20,6,60,0.6)',
    textShadowOffset: {width: 0, height: 1},
    textShadowRadius: 2,
  },
  secondsDanger: {
    color: TIMER_RED,
  },
  ring: {
    position: 'absolute',
    transform: [{rotate: '-90deg'}],
  },
  waveColumn: {
    flex: 1,
    marginLeft: 12,
  },
  waveLabel: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  waveNumber: {
    fontSize: 20,
    fontWeight: '900',
  },
  waveTotal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#CBB8F5',
  },
  dots: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 5,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  dotFilled: {
    backgroundColor: '#5EE6FF',
  },
  divider: {
    width: 1.5,
    height: 34,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginHorizontal: 14,
  },
  scoreColumn: {
    marginLeft: 8,
    minWidth: 48,
  },
  scoreLabel: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  scoreValue: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
  },
});

export default WordWaveHud;
