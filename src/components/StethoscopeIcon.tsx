import React, { memo } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

interface StethoscopeIconProps {
  size: number;
  color: string;
  /** The open-tab look: a heavier line and a solid chest piece, as Ionicons' filled icons are. */
  filled?: boolean;
}

/**
 * A stethoscope drawn on Ionicons' 512 grid with its round strokes, so it sits
 * with the Ionicons beside it in the tab bar — Ionicons has no stethoscope.
 */
export const StethoscopeIcon = memo<StethoscopeIconProps>(function StethoscopeIcon({
  size,
  color,
  filled = false,
}) {
  const line = {
    fill: 'none',
    stroke: color,
    strokeWidth: filled ? 34 : 30,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <Svg width={size} height={size} viewBox="59 -5 466 466">
      {/* Ear tubes */}
      <Path d="M160 48h-32v128a80 80 0 0 0 160 0V48h-32" {...line} />
      {/* Tube down to the chest piece */}
      <Path d="M208 256v56a96 96 0 0 0 192 0v-48" {...line} />
      <Circle
        cx={400}
        cy={216}
        r={filled ? 56 : 48}
        {...line}
        fill={filled ? color : 'none'}
      />
    </Svg>
  );
});

export default StethoscopeIcon;
