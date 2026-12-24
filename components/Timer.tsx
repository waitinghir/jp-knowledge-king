import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { MaterialIcons } from '@expo/vector-icons';

import { C } from '../utils/theme';
import { Text } from './Text';

const SIZE = 78;
const STROKE = 6;
const RADIUS = SIZE / 2 - 7; // the time ring runs inside the black rim
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const DANGER_SECONDS = 3;

interface TimerProps {
  duration?: number;
  elapsed: number;      // seconds elapsed so far (driven by parent)
  isRunning?: boolean;
  /** shown instead of the seconds once the question is answered */
  verdict?: 'right' | 'wrong' | null;
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export default function Timer({ duration = 10, elapsed, isRunning = true, verdict = null }: TimerProps) {
  const remaining = Math.max(0, duration - elapsed);
  const displaySeconds = Math.ceil(remaining);
  const isDanger = displaySeconds <= DANGER_SECONDS;

  // Stroke dash offset animation
  const progress = useRef(new Animated.Value(elapsed / duration)).current;

  useEffect(() => {
    if (!isRunning) return;
    Animated.timing(progress, {
      toValue: elapsed / duration,
      duration: 100,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [elapsed, isRunning, duration, progress]);

  const strokeDashoffset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, CIRCUMFERENCE],
  });

  // Pulse animation for danger zone
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!isDanger || !isRunning) {
      pulse.setValue(1);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.12, duration: 250, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 250, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [isDanger, isRunning, pulse]);

  const face = verdict === 'right' ? C.green : verdict === 'wrong' ? C.ink : isDanger ? C.red : C.yellow;

  return (
    <Animated.View style={[styles.wrapper, { transform: [{ scale: pulse }] }]}>
      <Svg width={SIZE} height={SIZE}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2} fill={C.ink} />
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS - STROKE / 2 - 2} fill={face} />
        {!verdict && (
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={face}
            strokeWidth={STROKE}
            fill="none"
            strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            rotation="-90"
            origin={`${SIZE / 2}, ${SIZE / 2}`}
          />
        )}
      </Svg>
      <View style={styles.labelContainer} pointerEvents="none">
        {verdict ? (
          <MaterialIcons name={verdict === 'right' ? 'check' : 'close'} size={44} color={verdict === 'right' ? C.ink : C.white} />
        ) : (
          <Text style={[styles.label, { color: isDanger ? C.white : C.ink }]}>{displaySeconds}</Text>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelContainer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 30,
    fontWeight: '900',
  },
});
