import React from 'react';
import Svg, {Defs, LinearGradient, Path, Rect, Stop} from 'react-native-svg';

type TrophyProps = {
  size?: number;
};

// A glossy gold cup: bowl with a lit left side, rolled rim, two handles,
// stem and a stepped base.
function Trophy({size = 30}: TrophyProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" fill="none">
      <Defs>
        <LinearGradient id="trophyBowl" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#FFE58A" />
          <Stop offset="0.45" stopColor="#FFC93A" />
          <Stop offset="1" stopColor="#EE9A1A" />
        </LinearGradient>
        <LinearGradient id="trophyBase" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFCF45" />
          <Stop offset="1" stopColor="#E48C12" />
        </LinearGradient>
      </Defs>

      {/* Handles */}
      <Path
        d="M10.5 9.5H7.6C5.2 9.5 4.4 11.4 4.8 13.3C5.3 15.9 7.9 17.9 11.6 18.4"
        stroke="#F4AE26"
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M29.5 9.5H32.4C34.8 9.5 35.6 11.4 35.2 13.3C34.7 15.9 32.1 17.9 28.4 18.4"
        stroke="#E99C1C"
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Stem */}
      <Path d="M17.6 23H22.4L21.6 29.2H18.4L17.6 23Z" fill="#EFA321" />
      <Rect
        x={16.2}
        y={28.4}
        width={7.6}
        height={2.4}
        rx={1.2}
        fill="#FFD04A"
      />

      {/* Base */}
      <Rect
        x={12.5}
        y={30.6}
        width={15}
        height={5.6}
        rx={1.8}
        fill="url(#trophyBase)"
      />
      <Rect
        x={14.2}
        y={31.6}
        width={11.6}
        height={1.2}
        rx={0.6}
        fill="#FFE58A"
        opacity={0.7}
      />

      {/* Bowl */}
      <Path
        d="M9.8 6.4H30.2V12.2C30.2 19 25.9 23.8 20 23.8C14.1 23.8 9.8 19 9.8 12.2V6.4Z"
        fill="url(#trophyBowl)"
      />
      {/* Rim */}
      <Rect x={8.8} y={4.6} width={22.4} height={3.6} rx={1.8} fill="#FFDD6E" />
      {/* Shine */}
      <Path
        d="M13.4 9.8C13.4 14.6 14.8 17.9 17.2 19.9"
        stroke="#FFFFFF"
        strokeOpacity={0.6}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export default Trophy;
