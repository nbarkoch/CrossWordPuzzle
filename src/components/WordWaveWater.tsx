import React from 'react';
import {StyleSheet} from 'react-native';
import {
  Canvas,
  Group,
  LinearGradient,
  Path,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import {
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';

type WordWaveWaterProps = {
  // Where the still-water surface sits, in the parent's coordinates.
  surfaceY: number;
  width: number;
  // How far below the surface the canvas reaches.
  depth: number;
  cellSize: number;
};

// Peak to trough the surface never moves more than a third of a cell, so the
// crests only touch the last playable row and never reach its letters.
const AMPLITUDE_PER_CELL = 1 / 6;
const POINT_STEP = 3;
const DEEP_COLOR = '#283aa6';

// The water sloshes like water in a cup whose walls are the screen edges:
// standing waves, not waves travelling across. Mode n fits n half-waves
// between the walls (cos(nπx/width)), so it is highest right at the walls.
// Most of the weight sits on 2–5 bulges, so the board's width shows rounded
// hills rather than one gentle tilt.
const MODES = [
  {n: 1, weight: 0.2, phase: 0, drift: 0.13},
  {n: 2, weight: 0.28, phase: 1.9, drift: 0.21},
  {n: 3, weight: 0.24, phase: 4.2, drift: 0.17},
  {n: 4, weight: 0.16, phase: 2.7, drift: 0.29},
  {n: 5, weight: 0.08, phase: 5.6, drift: 0.23},
  {n: 6, weight: 0.04, phase: 3.3, drift: 0.19},
];
// The modes partly cancel, so each frame is scaled up so its highest point
// reaches this share of the amplitude, but never by more than MAX_GAIN, so a
// calm moment still looks calm.
const PEAK_SHARE = 0.95;
const MAX_GAIN = 2.6;
// Radians per second of the first mode (one slosh every ~3.3 s). Higher modes
// follow the deep-water relation, ω ∝ √n, so they never fall into step.
const FIRST_MODE_FREQUENCY = 1.9;

type SloshLayer = {
  // How far behind the front surface this layer lags, in seconds.
  lag: number;
  // Extra phase per mode, so the layer doesn't sit exactly under the front.
  phaseShift: number;
  scale: number;
};

const FRONT_LAYER: SloshLayer = {lag: 0, phaseShift: 0, scale: 1};
// The far side of the same water: a little behind in time and lower, so it
// shows above the front surface where that one dips.
const BACK_LAYER: SloshLayer = {lag: 0.45, phaseShift: 0.9, scale: 0.85};
// Paths run this far past both screen edges so no stroke draws the sides.
const EDGE = 12;

const buildSurface = (
  layer: SloshLayer,
  time: number,
  baseY: number,
  amplitude: number,
  width: number,
  bottomY: number,
) => {
  'worklet';
  const builder = Skia.PathBuilder.Make();
  const t = time - layer.lag;
  // Each mode's current height: its own oscillation, slowly swelling and
  // calming between 30% and 100% so the slosh never looks looped.
  const heights: number[] = [];
  for (let i = 0; i < MODES.length; i += 1) {
    const mode = MODES[i];
    const phase = mode.phase + layer.phaseShift * mode.n;
    const swell = 0.65 + 0.35 * Math.sin(t * mode.drift + phase * 1.3);
    const omega = FIRST_MODE_FREQUENCY * Math.sqrt(mode.n);
    heights.push(mode.weight * swell * Math.cos(omega * t + phase));
  }
  const offsets: number[] = [];
  let peak = 0;
  for (let x = -EDGE; x <= width + EDGE; x += POINT_STEP) {
    let offset = 0;
    for (let i = 0; i < MODES.length; i += 1) {
      offset += heights[i] * Math.cos((MODES[i].n * Math.PI * x) / width);
    }
    offsets.push(offset);
    peak = Math.max(peak, Math.abs(offset));
  }
  // Never above PEAK_SHARE of the amplitude: the ⅓-cell limit holds.
  const gain = Math.min(MAX_GAIN, PEAK_SHARE / Math.max(peak, 0.001));
  for (let i = 0; i < offsets.length; i += 1) {
    const x = -EDGE + i * POINT_STEP;
    const y = baseY - offsets[i] * gain * amplitude * layer.scale;
    if (i === 0) {
      builder.moveTo(x, y);
    } else {
      builder.lineTo(x, y);
    }
  }
  builder.lineTo(width + EDGE, bottomY);
  builder.lineTo(-EDGE, bottomY);
  builder.close();
  return builder.build();
};

const WordWaveWater: React.FC<WordWaveWaterProps> = ({
  surfaceY,
  width,
  depth,
  cellSize,
}) => {
  const amplitude = cellSize * AMPLITUDE_PER_CELL;
  const foamWidth = Math.max(3, cellSize * 0.07);
  const pad = foamWidth / 2 + 1;
  const top = surfaceY - amplitude - pad;
  const baseY = amplitude + pad;
  const height = baseY + depth;
  const time = useSharedValue(0);

  useFrameCallback(frame => {
    time.value = frame.timestamp / 1000;
  });

  const bottomY = height + foamWidth * 3;
  const surfacePath = useDerivedValue(
    () =>
      buildSurface(
        FRONT_LAYER,
        time.value,
        baseY,
        amplitude,
        width,
        bottomY,
      ),
    [baseY, amplitude, width, bottomY],
  );
  const backPath = useDerivedValue(
    () =>
      buildSurface(
        BACK_LAYER,
        time.value,
        baseY,
        amplitude,
        width,
        bottomY,
      ),
    [baseY, amplitude, width, bottomY],
  );

  // Darkens gradually over the two sunk rows, so they stay faintly visible
  // behind the words panel, and turns opaque only below them (hiding the
  // bottom edge of the board frame).
  const gradientTop = baseY - amplitude;
  const gradientBottom = baseY + cellSize * 3 + 10;
  const stop = (belowSurface: number) =>
    (baseY + belowSurface - gradientTop) / (gradientBottom - gradientTop);

  if (width <= 0 || depth <= 0) {
    return null;
  }

  return (
    <Canvas pointerEvents="none" style={[styles.canvas, {top, width, height}]}>
      {/* Back wave: solid where it rises above the front wave, fading out
          below it so it doesn't darken the sunk rows. */}
      <Path path={backPath} style="fill" antiAlias={false}>
        <LinearGradient
          start={vec(0, baseY - amplitude)}
          end={vec(0, baseY + amplitude * 1.5)}
          colors={['#6bb1e399', '#73b4e200']}
        />
      </Path>
      <Path
        path={backPath}
        style="stroke"
        strokeWidth={foamWidth * 0.6}
        strokeJoin="round"
        color="#ffffff8c"
      />
      {/* No AA on the fill: the foam stroke covers the crest edge. */}
      <Path path={surfacePath} style="fill" antiAlias={false}>
        <LinearGradient
          start={vec(0, gradientTop)}
          end={vec(0, gradientBottom)}
          colors={[
            '#8ee7ffdc',
            '#4aa8ecf0',
            '#305fc4fa',
            '#283ba6',
            DEEP_COLOR,
          ]}
          positions={[
            0,
            stop(cellSize * 0.8),
            stop(cellSize * 1.6),
            stop(cellSize * 3),
            1,
          ]}
        />
      </Path>
      {/* Soft light just under the foam line, for a bit of depth. */}
      <Group transform={[{translateY: foamWidth * 1.4}]}>
        <Path
          path={surfacePath}
          style="stroke"
          strokeWidth={foamWidth * 1.6}
          strokeJoin="round"
          color="#ffffff2e"
        />
      </Group>
      <Path
        path={surfacePath}
        style="stroke"
        strokeWidth={foamWidth}
        strokeJoin="round"
        color="#ffffffe6"
      />
    </Canvas>
  );
};

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    left: 0,
  },
});

export default WordWaveWater;
