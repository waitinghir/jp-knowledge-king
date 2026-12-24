import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Text as SvgText } from 'react-native-svg';

import { C, FONT } from '../utils/theme';

export type OniMood = 'win' | 'joy' | 'sad' | 'think' | 'calm';
type Arms = 'up' | 'down' | 'hip';

interface Props {
  /** width of the body box; height is 1.125 x size */
  size: number;
  /** red = the player, blue = the opponent */
  kind?: 'red' | 'blue';
  mood?: OniMood;
  arms?: Arms;
  club?: boolean;
  /** white outline, for oni standing on a coloured background */
  sticker?: boolean;
  /** one flat colour: an opponent who has not been found yet */
  silhouette?: string;
  style?: StyleProp<ViewStyle>;
}

const SKIN = {
  red: { skin: '#E22A4C', shade: '#BC002D' },
  blue: { skin: '#4A8DF5', shade: '#2562C8' },
};

const ARMS: Record<Arms, [string, string]> = {
  up: ['M46 150C16 140 8 110 20 88', 'M194 150c28-10 36-40 24-62'],
  down: ['M48 150C24 162 16 184 24 204', 'M192 150c24 12 32 34 24 54'],
  hip: ['M46 150C16 140 8 110 20 88', 'M192 150c24 12 32 34 24 54'],
};
const LEGS = 'M86 226v24M154 226v24';
const BODY = 'M120 40c54 0 82 40 82 92 0 58-32 96-82 96s-82-38-82-96c0-52 28-92 82-92z';
const BELT = 'M42 184q78 28 156 0c-4 38-36 58-78 58s-74-20-78-58z';
const HAIR =
  'M51 94C60 54 84 40 120 40s60 14 69 54q-10-16-24-11-8-16-22-8-10-15-23-2-13-13-23 2-14-8-22 8-14-5-24 11z';
const TWO_HORNS = [
  'M66 68C48 46 50 20 64 4c20 10 32 28 36 48z',
  'M174 68c18-22 16-48 2-64-20 10-32 28-36 48z',
];
const ONE_HORN = 'M96 52C96 28 108 8 120 2c12 6 24 26 24 50z';
const CLUB_GRIP = 'M-7 26V-14h14V26z';
const CLUB_HEAD = 'M-11-12L-20-84q0-12 20-12t20 12L11-12z';

// The club reaches past the body box, so the drawing area is wider than it.
const VB = { x: -40, y: -16, w: 320, h: 304 };

function Eyes({ dx, dy }: { dx: number; dy: number }) {
  return (
    <>
      {[88, 152].map((cx, i) => {
        const px = (i === 0 ? 92 : 148) + dx;
        return (
          <G key={cx}>
            <Circle cx={cx} cy={114} r={22} fill="#fff" stroke={C.ink} strokeWidth={6} />
            <Circle cx={px} cy={116 + dy} r={11} fill={C.ink} />
            <Circle cx={px + 4} cy={111 + dy} r={4} fill="#fff" />
          </G>
        );
      })}
    </>
  );
}

const Stroke = ({ d, w = 7 }: { d: string; w?: number }) => (
  <Path d={d} fill="none" stroke={C.ink} strokeWidth={w} strokeLinecap="round" />
);

const BigSmile = () => (
  <>
    <Path d="M80 146q40 12 80 0c-2 26-20 36-40 36s-38-10-40-36z" fill={C.ink} />
    <Path d="M100 175q20-14 40 0-20 12-40 0z" fill="#FF8D9A" />
    <Path d="M90 149l7 14 8-11zM150 149l-7 14-8-11z" fill="#fff" />
  </>
);

function Face({ mood }: { mood: OniMood }) {
  switch (mood) {
    case 'joy':
      return (
        <>
          <Stroke d="M68 118q20-28 40 0M132 118q20-28 40 0" w={9} />
          <BigSmile />
        </>
      );
    case 'sad':
      return (
        <>
          <Eyes dx={0} dy={4} />
          <Stroke d="M66 96l28-10M174 96l-28-10" />
          <Stroke d="M92 166q28-22 56 0" />
          <Path d="M168 136q-12 18 0 24 12-6 0-24z" fill="#8FD3FF" stroke={C.ink} strokeWidth={4} strokeLinejoin="round" />
        </>
      );
    case 'think':
      return (
        <>
          <Eyes dx={4} dy={-7} />
          <Stroke d="M66 82q14-8 28 0M146 90l30-4" />
          <Stroke d="M102 160h34" />
          <Path d="M124 162l6 12 6-12z" fill="#fff" stroke={C.ink} strokeWidth={3} strokeLinejoin="round" />
        </>
      );
    case 'calm':
      return (
        <>
          <Eyes dx={-6} dy={0} />
          <Stroke d="M66 88l30 8M174 88l-30 8" />
          <Stroke d="M92 162q28 10 56 0" />
          <Path d="M98 162l5-13 8 14zM142 162l-5-13-8 14z" fill="#fff" stroke={C.ink} strokeWidth={3} strokeLinejoin="round" />
        </>
      );
    default:
      return (
        <>
          <Eyes dx={0} dy={0} />
          <Stroke d="M66 88l30 8M174 88l-30 8" />
          <BigSmile />
        </>
      );
  }
}

/** The oni: red one is the player, blue one the opponent. Decorative only. */
export default function Oni({
  size,
  kind = 'red',
  mood = 'win',
  arms = 'up',
  club = false,
  sticker = false,
  silhouette,
  style,
}: Props) {
  const { skin, shade } = SKIN[kind];
  const u = size / 240;
  const horns = kind === 'red' ? TWO_HORNS : [ONE_HORN];
  const grip = arms === 'up' ? 'translate(218 88) rotate(18)' : 'translate(216 204) rotate(14)';

  // The whole figure as one flat shape, `grow` wider than the real outline.
  const flat = (color: string, grow: number) => (
    <G fill={color} stroke={color} strokeLinejoin="round" strokeLinecap="round">
      <Path d={LEGS} fill="none" strokeWidth={46 + grow} />
      {ARMS[arms].map((d) => <Path key={d} d={d} fill="none" strokeWidth={36 + grow} />)}
      {[...horns, BODY, BELT].map((d) => <Path key={d} d={d} strokeWidth={7 + grow} />)}
      {club && (
        <G transform={grip}>
          <Path d={CLUB_GRIP} strokeWidth={6 + grow} />
          <Path d={CLUB_HEAD} strokeWidth={7 + grow} />
        </G>
      )}
    </G>
  );

  return (
    <View
      style={[{ width: size, height: size * 1.125 }, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg
        width={VB.w * u}
        height={VB.h * u}
        viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
        style={{ position: 'absolute', left: VB.x * u, top: VB.y * u }}
      >
        {silhouette ? (
          flat(silhouette, 0)
        ) : (
          <>
            {sticker && flat('#fff', 14)}
            <Path d={LEGS} stroke={C.ink} strokeWidth={46} strokeLinecap="round" />
            <Path d={LEGS} stroke={skin} strokeWidth={32} strokeLinecap="round" />
            {club && (
              <G transform={grip}>
                <Path d={CLUB_GRIP} fill={C.yellow} stroke={C.ink} strokeWidth={6} strokeLinejoin="round" />
                <Path d={CLUB_HEAD} fill="#55555C" stroke={C.ink} strokeWidth={7} strokeLinejoin="round" />
                {[[-7, -76], [8, -66], [-6, -52], [6, -38], [-3, -25]].map(([x, y]) => (
                  <Circle key={y} cx={x} cy={y} r={5} fill={C.yellow} />
                ))}
              </G>
            )}
            {ARMS[arms].map((d) => (
              <G key={d} fill="none" strokeLinecap="round">
                <Path d={d} stroke={C.ink} strokeWidth={36} />
                <Path d={d} stroke={skin} strokeWidth={22} />
              </G>
            ))}
            {kind === 'red' && horns.map((d) => (
              <Path key={d} d={d} fill={C.yellow} stroke={C.ink} strokeWidth={7} strokeLinejoin="round" />
            ))}
            <Path d={BODY} fill={skin} stroke={C.ink} strokeWidth={7} />
            <Path d="M199 104c10 68-28 116-75 120 42-16 70-62 75-120z" fill={shade} opacity={0.75} />
            <Path d={HAIR} fill={C.ink} />
            {kind === 'blue' && (
              <Path d={ONE_HORN} fill={C.yellow} stroke={C.ink} strokeWidth={7} strokeLinejoin="round" />
            )}
            <Face mood={mood} />
            <Path d={BELT} fill={C.yellow} stroke={C.ink} strokeWidth={7} strokeLinejoin="round" />
            <Path d="M60 196l10 20 9-14zM80 220l12 12 5-14zM180 196l-10 20-9-14zM160 220l-12 12-5-14z" fill={C.ink} />
            <Circle cx={120} cy={210} r={22} fill="#fff" stroke={C.ink} strokeWidth={6} />
            <SvgText x={120} y={220.5} textAnchor="middle" fontSize={28} fontFamily={FONT.black} fill={C.ink}>
              あ
            </SvgText>
            <Ellipse cx={62} cy={146} rx={10} ry={6} fill="#fff" opacity={0.45} />
            <Ellipse cx={178} cy={146} rx={10} ry={6} fill="#fff" opacity={0.45} />
          </>
        )}
      </Svg>
    </View>
  );
}
