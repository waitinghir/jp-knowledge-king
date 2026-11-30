import { useEffect, useRef } from 'react';
import { Animated, AppState, Dimensions, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import FlameIcon from './FlameIcon';
import MissionStamp from './MissionStamp';
import type { Strings } from '../utils/i18n';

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
const CONFETTI = ['#F1C40F', '#E74C3C', '#5DADE2', '#2ECC71', '#F1C40F', '#E74C3C', '#5DADE2', '#2ECC71', '#F1C40F', '#E74C3C'];
const BAR_W = 150;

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

        <Animated.Text style={[styles.trophy, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }] }]}>
          🏆
        </Animated.Text>
        <Animated.Text style={[styles.title, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }] }]}>
          {s.winTitle}
        </Animated.Text>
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
  screen: { flex: 1, backgroundColor: '#1B2631', alignItems: 'center', justifyContent: 'center', gap: 12, overflow: 'hidden' },
  confetti: { position: 'absolute', top: 0, width: 8, height: 14, borderRadius: 2 },
  trophy: { fontSize: 96 },
  title: { fontSize: 48, fontWeight: '900', color: '#F1C40F' },
  line: { alignItems: 'center', gap: 6 },
  score: { fontSize: 20, fontWeight: '700', color: '#fff' },
  mastered: { fontSize: 15, fontWeight: '600', color: '#2ECC71' },
  missionBox: { alignItems: 'center', gap: 12, marginTop: 16 },
  daysRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tickBox: { height: 24, overflow: 'hidden' },
  daysText: { height: 24, lineHeight: 24, fontSize: 16, fontWeight: '800', color: '#F1C40F' },
  footer: { position: 'absolute', bottom: 56, alignItems: 'center', gap: 10 },
  skip: { fontSize: 14, color: '#BDC3C7' },
  barTrack: { width: BAR_W, height: 4, borderRadius: 2, backgroundColor: '#34495E', overflow: 'hidden' },
  barFill: { width: BAR_W, height: 4, borderRadius: 2, backgroundColor: '#F1C40F' },
});
