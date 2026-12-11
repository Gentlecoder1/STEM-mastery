import { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** Darken (amount < 0) or lighten (amount > 0) a #RRGGBB colour. */
export function shade(hex: string, amount: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const value = parseInt(match[1], 16);
  const channel = (shift: number) => {
    const c = (value >> shift) & 255;
    const next = amount < 0 ? c * (1 + amount) : c + (255 - c) * amount;
    return Math.max(0, Math.min(255, Math.round(next)));
  };
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * A diagonal gradient that fills its parent. Put it first inside a View with
 * overflow hidden and a border radius; content placed after it sits on top.
 */
export function GradientFill({
  colors,
  angle = 'diagonal',
  style,
}: {
  colors: readonly string[];
  angle?: 'diagonal' | 'vertical' | 'horizontal';
  style?: StyleProp<ViewStyle>;
}) {
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const end = angle === 'vertical' ? { x2: '0', y2: '1' } : angle === 'horizontal' ? { x2: '1', y2: '0' } : { x2: '1', y2: '1' };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" {...end}>
            {colors.map((color, index) => (
              <Stop key={`${color}-${index}`} offset={colors.length === 1 ? 0 : index / (colors.length - 1)} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
