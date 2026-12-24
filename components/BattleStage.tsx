import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Oni, { type OniMood } from './Oni';
import { OutlineText } from './Pop';
import { useStrings } from '../utils/i18n';
import { C } from '../utils/theme';
import { Text } from './Text';

interface Props {
  playerScore: number;
  playerLevel: number;
  opponentScore: number;
  opponentName: string;
  /** less than half the time left: the red oni starts thinking hard */
  hurry: boolean;
  /** set while the answer is being shown */
  feedback: { player: boolean; opponent: boolean } | null;
  /** the round countdown, placed on the dividing line */
  children: ReactNode;
}

/** Top of the battle screen: red oni against blue oni, reacting to every answer. */
export default function BattleStage({ playerScore, playerLevel, opponentScore, opponentName, hurry, feedback, children }: Props) {
  const s = useStrings();
  const insets = useSafeAreaInsets();
  const { width: W, height } = useWindowDimensions();
  const oni = height < 740 ? 100 : Math.min(142, W * 0.36);
  const H = insets.top + 72 + oni * 1.125 + 4;

  // Whoever got it right jumps
  const jumpYou = useRef(new Animated.Value(0)).current;
  const jumpThem = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!feedback) return;
    const hop = (v: Animated.Value) =>
      Animated.sequence([1, 0, 0.6, 0].map((toValue) =>
        Animated.timing(v, { toValue, duration: 150, easing: Easing.inOut(Easing.quad), useNativeDriver: true }))).start();
    if (feedback.player) hop(jumpYou);
    if (feedback.opponent) hop(jumpThem);
  }, [feedback?.player, feedback?.opponent, jumpYou, jumpThem]);
  const lift = (v: Animated.Value) => ({
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -16] }) }],
  });

  const you: OniMood = feedback ? (feedback.player ? 'joy' : 'sad') : hurry ? 'think' : 'win';
  const them: OniMood = feedback ? (feedback.opponent ? (feedback.player ? 'calm' : 'joy') : 'sad') : 'calm';

  return (
    <View style={{ width: W, height: H, overflow: 'hidden' }}>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Path d={`M${W * 0.59} 0H${W}V${H}H${W * 0.41}z`} fill={C.blue} />
        <Path d={`M${W * 0.59} 0L${W * 0.41} ${H}M0 ${H - 3}H${W}`} stroke={C.ink} strokeWidth={7} />
      </Svg>

      <View style={[styles.scores, { top: insets.top + 4 }]}>
        <View>
          <Text style={styles.name}>{s.you} · Lv.{playerLevel}</Text>
          <OutlineText text={String(playerScore)} size={36} width={130} outline={8} align="start" />
        </View>
        <View style={styles.right}>
          <Text style={styles.name}>{opponentName}</Text>
          <OutlineText text={String(opponentScore)} size={36} width={130} outline={8} align="end" />
        </View>
      </View>

      <Animated.View style={[styles.oni, { left: W * 0.03 }, lift(jumpYou)]}>
        <Oni size={oni} sticker mood={you} arms={you === 'sad' ? 'down' : you === 'think' ? 'hip' : 'up'} />
      </Animated.View>
      <Animated.View style={[styles.oni, { right: W * 0.03 }, lift(jumpThem)]}>
        <Oni size={oni} kind="blue" sticker mood={them} arms={them === 'joy' ? 'up' : 'down'} />
      </Animated.View>

      <View style={[styles.clock, { bottom: oni * 0.52 }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  scores: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  right: { alignItems: 'flex-end' },
  name: { fontSize: 14, fontWeight: '900', color: C.white },
  oni: { position: 'absolute', bottom: 7 },
  clock: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
