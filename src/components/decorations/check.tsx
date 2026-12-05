import * as React from 'react';
import Svg, {Path} from 'react-native-svg';

interface CheckProps {
  size: number;
  stroke?: string;
  strokeWidth?: number;
}

export const CheckMark = ({
  size,
  stroke = '#2E9E5B',
  strokeWidth = 5,
}: CheckProps) => (
  <Svg width={size} height={size} viewBox="0 0 40 40" fill="none">
    <Path
      d="M10 21 L17 28 L30 13"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);
