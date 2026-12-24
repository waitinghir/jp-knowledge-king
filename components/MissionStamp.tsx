import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { Text } from './Text';

interface Props {
  /** first line, e.g. "11 / 30" */
  date: string;
  /** second line, e.g. "今日完成" */
  label: string;
  size?: number;
  /** play the stamp-down animation after `delay` ms; otherwise render it already stamped */
  animate?: boolean;
  delay?: number;
}

/** Red round "done" stamp for completing today's missions (1.8.4). */
export default function MissionStamp({ date, label, size = 104, animate = false, delay = 0 }: Props) {
  const p = useRef(new Animated.Value(animate ? 0 : 1)).current;
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animate) return;
    Animated.sequence([
      Animated.delay(delay),
      Animated.timing(p, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
      Animated.timing(ring, { toValue: 1, duration: 650, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [animate, delay, p, ring]);

  const r = size / 2;
  return (
    <View style={{ width: size, height: size }}>
      {animate && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.circle,
            { width: size, height: size, borderRadius: r },
            {
              opacity: ring.interpolate({ inputRange: [0, 0.01, 1], outputRange: [0, 0.6, 0] }),
              transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.8] }) }],
            },
          ]}
        />
      )}
      <Animated.View
        style={[
          styles.circle,
          { width: size, height: size, borderRadius: r },
          {
            opacity: p,
            transform: [
              { scale: p.interpolate({ inputRange: [0, 1], outputRange: [2.4, 1] }) },
              { rotate: p.interpolate({ inputRange: [0, 1], outputRange: ['-18deg', '-8deg'] }) },
            ],
          },
        ]}
      >
        <Text style={[styles.date, { fontSize: size * 0.12 }]}>{date}</Text>
        <Text style={[styles.label, { fontSize: size * 0.19 }]} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: '#BC002D',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  date: { color: '#BC002D', fontWeight: '700' },
  label: { color: '#BC002D', fontWeight: '900' },
});
