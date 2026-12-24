import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Ellipse, G, Path, Text as SvgText } from 'react-native-svg';

import { BORDER, C, FONT } from '../utils/theme';
import { Text } from './Text';

/** Comic sunburst that fills its parent. (cx, cy) is where the rays meet. */
export function Rays({ width, height, cx, cy, color }: { width: number; height: number; cx: number; cy: number; color: string }) {
  const n = 16;
  const step = (Math.PI * 2) / n;
  const r = Math.hypot(width, height) * 1.2;
  const at = (a: number) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <G fill={color}>
        {Array.from({ length: n }, (_, i) => (
          <Path key={i} d={`M${cx} ${cy}L${at(i * step)}L${at((i + 0.5) * step)}z`} />
        ))}
      </G>
    </Svg>
  );
}

/** The round yellow platform the oni stands on. */
export function Stage({ width }: { width: number }) {
  return (
    <Svg width={width} height={width * 0.41} viewBox="0 0 280 115" pointerEvents="none">
      <Path d="M7 34v34c0 24 60 42 133 42s133-18 133-42V34z" fill={C.yellowDark} stroke={C.ink} strokeWidth={6} />
      <Ellipse cx={140} cy={36} rx={133} ry={30} fill={C.yellow} stroke={C.ink} strokeWidth={6} />
      <Path d="M37 80q12 6 26 9M243 80q-12 6-26 9" stroke={C.ink} strokeWidth={5} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** Big lettering with a thick black outline. Shrinks to fit `width`. */
export function OutlineText({ text, size, width, color = C.white, outline = 10, align = 'middle' }: {
  text: string;
  size: number;
  width: number;
  color?: string;
  outline?: number;
  align?: 'start' | 'middle' | 'end';
}) {
  // The rounded font centres ！ in a full em, which leaves a hole before it at this size
  const shown = text.replace(/！/g, '!');
  // CJK glyphs are one em wide, Latin letters and digits roughly 0.64 em
  const ems = [...shown].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? 1 : 0.64), 0);
  const fs = Math.min(size, (width - outline) / ems);
  const x = align === 'start' ? outline / 2 : align === 'end' ? width - outline / 2 : width / 2;
  const common = { x, y: size * 1.02, fontSize: fs, fontFamily: FONT.black, textAnchor: align };
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={text}>
      <Svg width={width} height={size * 1.3}>
        <SvgText {...common} fill={C.ink} stroke={C.ink} strokeWidth={outline} strokeLinejoin="round">{shown}</SvgText>
        <SvgText {...common} fill={color}>{shown}</SvgText>
      </Svg>
    </View>
  );
}

/** Chunky button: black outline, black "thickness" below, sinks when pressed. */
export function PopButton({ label, onPress, color = C.red, textColor = C.white, height = 72, fontSize = 26, edge = C.ink, style }: {
  label: string;
  onPress: () => void;
  color?: string;
  textColor?: string;
  height?: number;
  fontSize?: number;
  edge?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={style}>
      {({ pressed }) => (
        <View style={{ backgroundColor: edge, borderRadius: 24, marginTop: pressed ? 5 : 0, paddingBottom: pressed ? 2 : 7 }}>
          <View style={[styles.face, { height, backgroundColor: color }]}>
            <Text style={[styles.label, { fontSize, color: textColor }]} numberOfLines={1} adjustsFontSizeToFit>
              {label}
            </Text>
          </View>
        </View>
      )}
    </Pressable>
  );
}

/** White card with the thick outline. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  face: { borderWidth: BORDER, borderColor: C.ink, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  label: { fontWeight: '900', textAlign: 'center' },
  card: { backgroundColor: C.white, borderWidth: BORDER, borderColor: C.ink, borderRadius: 24, padding: 16, gap: 12 },
});
