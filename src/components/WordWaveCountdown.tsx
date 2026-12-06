import React, {useEffect} from 'react';
import {StyleSheet, useWindowDimensions, View} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  Keyframe,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

/*
 * The Ready / Set / Go! countdown, drawn as arcade-style stroked SVG text:
 *
 *   drop shadow  → a dark copy pushed down, for a chunky 3D base
 *   outline      → a thick deep-purple stroke around every letter
 *   rim          → a thinner white stroke on top, leaving a bright inner rim
 *   fill         → a glossy two-tone gradient (light top half, rich bottom)
 *
 * Behind each word a sunburst spins. Every step slams in
 * with a springy tilt while the previous one blasts outwards.
 *
 * Kept cheap: two SVGs per step, both drawn once. All motion is view
 * transforms driven by one spring and one looping spin on the UI thread.
 */

type CountdownStep = {
  label: string;
  // Glossy fill: light top, saturated middle, deep bottom.
  fill: [string, string, string, string];
  rays: string;
  tilt: number;
  fontSize: number;
};

const STEPS: CountdownStep[] = [
  {
    label: 'Ready',
    fill: ['#FFF7C2', '#FFE45C', '#FFB020', '#FF8A00'],
    rays: '#FFD23F',
    tilt: -6,
    fontSize: 78,
  },
  {
    label: 'Set',
    fill: ['#FFE0CC', '#FF9F68', '#FF5E7E', '#E8336B'],
    rays: '#FF7A9C',
    tilt: 5,
    fontSize: 88,
  },
  {
    label: 'Go!',
    fill: ['#E9FFD0', '#9CF26B', '#33CC66', '#109E58'],
    rays: '#7CF29A',
    tilt: -3,
    fontSize: 104,
  },
];

export const WORD_WAVE_COUNTDOWN_STEPS = STEPS.length;

const OUTLINE_COLOR = '#2A0F5C';
const SHADOW_COLOR = '#1A0640';

// Text artboard (viewBox units).
const ART_WIDTH = 320;
const ART_HEIGHT = 170;
const BASELINE = 116;

const RAY_COUNT = 14;
const RAYS_PATH = (() => {
  const half = Math.PI / RAY_COUNT / 2;
  let d = '';
  for (let i = 0; i < RAY_COUNT; i++) {
    const angle = (i / RAY_COUNT) * Math.PI * 2;
    const x1 = Math.cos(angle - half) * 100;
    const y1 = Math.sin(angle - half) * 100;
    const x2 = Math.cos(angle + half) * 100;
    const y2 = Math.sin(angle + half) * 100;
    d += `M0 0L${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(
      1,
    )}Z`;
  }
  return d;
})();

export const WORD_WAVE_COUNTDOWN_EXITING = new Keyframe({
  0: {opacity: 1, transform: [{scale: 1}]},
  100: {
    opacity: 0,
    transform: [{scale: 1.6}],
    easing: Easing.out(Easing.quad),
  },
}).duration(220);

const POP_SPRING = {mass: 0.5, damping: 9, stiffness: 220};

type StepProps = {
  step: CountdownStep;
  index: number;
  width: number;
};

const CountdownStepView: React.FC<StepProps> = ({step, index, width}) => {
  const height = (width * ART_HEIGHT) / ART_WIDTH;
  const raysSize = width * 1.15;

  // 0 → 1 with overshoot; drives the word's scale and tilt and the rays' scale.
  const pop = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    pop.value = withSpring(1, POP_SPRING);
    spin.value = withRepeat(
      withTiming(1, {duration: 9000, easing: Easing.linear}),
      -1,
    );
  }, [pop, spin]);

  const startAngle = index * 17;
  const textStyle = useAnimatedStyle(() => ({
    transform: [
      {scale: interpolate(pop.value, [0, 1], [0.2, 1])},
      {rotate: `${interpolate(pop.value, [0, 1], [-3, 1]) * step.tilt}deg`},
    ],
  }));
  const raysStyle = useAnimatedStyle(() => ({
    transform: [
      {scale: Math.min(pop.value, 1)},
      {rotate: `${startAngle + spin.value * 360}deg`},
    ],
  }));

  const fillId = `wwCountdownFill${index}`;
  const raysId = `wwCountdownRays${index}`;
  const capTop = BASELINE - step.fontSize * 0.74;
  const textProps = {
    x: ART_WIDTH / 2,
    y: BASELINE,
    fontSize: step.fontSize,
    fontWeight: '900' as const,
    textAnchor: 'middle' as const,
    letterSpacing: 1,
    strokeLinejoin: 'round' as const,
    children: step.label,
  };

  return (
    <Animated.View
      pointerEvents="none"
      exiting={WORD_WAVE_COUNTDOWN_EXITING}
      style={styles.step}>
      <Animated.View
        style={[styles.layer, {width: raysSize, height: raysSize}, raysStyle]}>
        <Svg width="100%" height="100%" viewBox="-100 -100 200 200">
          <Defs>
            <RadialGradient
              id={raysId}
              cx="0"
              cy="0"
              r="100"
              gradientUnits="userSpaceOnUse">
              <Stop offset="0.15" stopColor={step.rays} stopOpacity={0.75} />
              <Stop offset="0.6" stopColor={step.rays} stopOpacity={0.22} />
              <Stop offset="1" stopColor={step.rays} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Path d={RAYS_PATH} fill={`url(#${raysId})`} />
        </Svg>
      </Animated.View>

      <Animated.View style={[styles.layer, {width, height}, textStyle]}>
        <Svg
          width={width}
          height={height}
          viewBox={`0 0 ${ART_WIDTH} ${ART_HEIGHT}`}>
          <Defs>
            <LinearGradient
              id={fillId}
              x1="0"
              y1={capTop}
              x2="0"
              y2={BASELINE}
              gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={step.fill[0]} />
              <Stop offset="0.46" stopColor={step.fill[1]} />
              <Stop offset="0.54" stopColor={step.fill[2]} />
              <Stop offset="1" stopColor={step.fill[3]} />
            </LinearGradient>
          </Defs>
          <SvgText
            {...textProps}
            y={BASELINE + 9}
            fill={SHADOW_COLOR}
            stroke={SHADOW_COLOR}
            strokeWidth={16}
            opacity={0.7}
          />
          <SvgText
            {...textProps}
            fill={OUTLINE_COLOR}
            stroke={OUTLINE_COLOR}
            strokeWidth={16}
          />
          <SvgText
            {...textProps}
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth={6}
          />
          <SvgText {...textProps} fill={`url(#${fillId})`} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
};

type WordWaveCountdownProps = {
  stepIndex: number;
};

const WordWaveCountdown: React.FC<WordWaveCountdownProps> = ({stepIndex}) => {
  const {width: windowWidth} = useWindowDimensions();
  const width = Math.min(windowWidth - 48, 340);
  const index = Math.min(stepIndex, STEPS.length - 1);

  return (
    <View pointerEvents="none" style={styles.container}>
      <CountdownStepView
        key={index}
        step={STEPS[index]}
        index={index}
        width={width}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  step: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layer: {
    position: 'absolute',
  },
});

export default WordWaveCountdown;
