import { useEffect, useRef } from 'react';
import { Animated, AppState, Dimensions, Easing, Modal, Pressable, StyleSheet, View } from 'react-native';

import Oni from './Oni';
import { OutlineText, Rays } from './Pop';
import { BORDER, C } from '../utils/theme';
import FlameIcon from './FlameIcon';
import MissionStamp from './MissionStamp';
import type { Strings } from '../utils/i18n';
import { Text } from './Text';

export type CloseHow = 'auto' | 'tap' | 'background';

interface Props {
  visible: boolean;
  you: number;
  opponent: number;
  newlyMastered: number;
  /** set when this battle completed today's missions: stamp + this month's stamped days */
  mission: { month: number; day: number; monthStamps: number } | null;
  s: Strings;
  onClose: (how: CloseHow, ms: number) => void;
}

const { height: SCREEN_H, width: SCREEN_W } = Dimensions.get('window');
const CONFETTI = Array.from({ length: 12 }, (_, i) => [C.yellow, C.white, C.blueLight][i % 3]);
const BAR_W = 150;
const ONI = SCREEN_H < 740 ? 116 : Math.min(200, SCREEN_H * 0.23);

/**
 * Full-screen victory moment (1.8.4). Shown after every win, closes on its own
 * after 2.5 s (3 s when today's missions were completed too) or on a tap, so it
 * never costs the player an extra tap.
 */
export default function WinCelebration({ visible, you, opponent, newlyMastered, mission, s, onClose }: Props) {
  const duration = mission ? 3000 : 2500;
  const pop = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(0)).current;
  const bar = useRef(new Animated.Value(0)).current;
  const tick = useRef(new Animated.Value(0)).current;
  const days = useRef(new Animated.Value(0)).current;
  const fall = useRef(CONFETTI.map(() => new Animated.Value(0))).current;
  const openedAt = useRef(0);
  const closed = useRef(false);

  const close = (how: CloseHow) => {
    if (closed.current) return;
    closed.current = true;
    onClose(how, Date.now() - openedAt.current);
  };

  useEffect(() => {
    if (!visible) return;
    closed.current = false;
    openedAt.current = Date.now();
    Animated.timing(pop, { toValue: 1, duration: 550, easing: Easing.out(Easing.back(2)), useNativeDriver: true }).start();
    Animated.timing(rise, { toValue: 1, duration: 400, delay: 500, useNativeDriver: true }).start();
    Animated.timing(bar, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }).start();
    // stamp lands ~1.4 s; then the month count fades in and ticks up by one
    Animated.timing(days, { toValue: 1, duration: 300, delay: 1400, useNativeDriver: true }).start();
    Animated.timing(tick, { toValue: 1, duration: 400, delay: 2000, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    fall.forEach((v, i) =>
      Animated.timing(v, { toValue: 1, duration: 2600, delay: (i % 5) * 120, easing: Easing.linear, useNativeDriver: true }).start(),
    );
    const t = setTimeout(() => close('auto'), duration);
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') close('background');
    });
    return () => {
      clearTimeout(t);
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const riseStyle = {
    opacity: rise,
    transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  };

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={() => close('tap')}>
      <Pressable style={styles.screen} onPress={() => close('tap')} accessibilityLabel={s.celebrateSkip}>
        <Rays width={SCREEN_W} height={SCREEN_H} cx={SCREEN_W / 2} cy={SCREEN_H * 0.42} color={C.redLight} />
        {fall.map((v, i) => (
          <Animated.View
            key={i}
            pointerEvents="none"
            style={[
              styles.confetti,
              {
                left: ((i + 0.5) / CONFETTI.length) * SCREEN_W,
                backgroundColor: CONFETTI[i],
                transform: [
                  { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-40, SCREEN_H + 40] }) },
                  { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${i % 2 ? 540 : -540}deg`] }) },
                ],
              },
            ]}
          />
        ))}

        <Animated.View style={{ alignItems: 'center', opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }] }}>
          <OutlineText text={s.winTitle} size={68} width={SCREEN_W - 32} color={C.yellow} outline={13} />
          <View style={styles.moon}>
            <Oni size={ONI} mood="joy" club />
          </View>
        </Animated.View>
        <Animated.View style={[styles.line, riseStyle]}>
          <Text style={styles.score}>
            {you} : {opponent}
          </Text>
          {newlyMastered > 0 && <Text style={styles.mastered}>{s.newlyMastered(newlyMastered)}</Text>}
        </Animated.View>

        {mission && (
          <View style={styles.missionBox}>
            <MissionStamp date={s.stampDate(mission.month, mission.day)} label={s.stampLabel} animate delay={1000} />
            <Animated.View style={[styles.daysRow, { opacity: days }]}>
              <FlameIcon lit size={18} />
              <View style={styles.tickBox}>
                <Animated.View
                  style={{ transform: [{ translateY: tick.interpolate({ inputRange: [0, 1], outputRange: [0, -24] }) }] }}
                >
                  <Text style={styles.daysText}>{s.monthStamps(Math.max(0, mission.monthStamps - 1))}</Text>
                  <Text style={styles.daysText}>{s.monthStamps(mission.monthStamps)}</Text>
                </Animated.View>
              </View>
            </Animated.View>
          </View>
        )}

        <View style={styles.footer} pointerEvents="none">
          <Text style={styles.skip}>{s.celebrateSkip}</Text>
          <View style={styles.barTrack}>
            <Animated.View
              style={[styles.barFill, { transform: [{ translateX: bar.interpolate({ inputRange: [0, 1], outputRange: [0, -BAR_W] }) }] }]}
            />
          </View>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', gap: 14, overflow: 'hidden' },
  confetti: { position: 'absolute', top: 0, width: 13, height: 20, borderRadius: 4, borderWidth: 3, borderColor: C.ink },
  moon: {
    width: ONI * 1.4, height: ONI * 1.4, borderRadius: ONI, backgroundColor: C.white,
    alignItems: 'center', justifyContent: 'center',
  },
  line: { alignItems: 'center', gap: 6 },
  score: { fontSize: 26, fontWeight: '900', color: C.white },
  mastered: { fontSize: 17, fontWeight: '900', color: C.yellow },
  missionBox: {
    alignItems: 'center', gap: 10, backgroundColor: C.white, borderWidth: BORDER, borderColor: C.ink,
    borderRadius: 24, paddingVertical: 14, paddingHorizontal: 24,
  },
  daysRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tickBox: { height: 24, overflow: 'hidden' },
  daysText: { height: 24, lineHeight: 24, fontSize: 16, fontWeight: '900', color: C.ink },
  footer: { position: 'absolute', bottom: SCREEN_H < 740 ? 22 : 48, alignItems: 'center', gap: 10 },
  skip: { fontSize: 14, fontWeight: '700', color: C.white },
  barTrack: { width: BAR_W, height: 6, borderRadius: 3, backgroundColor: C.ink, overflow: 'hidden' },
  barFill: { width: BAR_W, height: 6, borderRadius: 3, backgroundColor: C.yellow },
});
