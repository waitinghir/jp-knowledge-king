import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { BORDER, C } from '../utils/theme';
import { Text } from './Text';

export type OptionState = 'default' | 'correct' | 'incorrect' | 'disabled';

interface OptionButtonProps {
  label: string;
  onPress: () => void;
  state?: OptionState;
}

// Red is the brand colour, so a wrong pick is black, never red.
const BG: Record<OptionState, string> = {
  default: C.white,
  correct: C.green,
  incorrect: C.ink,
  disabled: C.off,
};

const TEXT_COLOR: Record<OptionState, string> = {
  default: C.ink,
  correct: C.ink,
  incorrect: C.white,
  disabled: C.mute,
};

export default function OptionButton({ label, onPress, state = 'default' }: OptionButtonProps) {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;

  // Correct: bounce scale up
  useEffect(() => {
    if (state === 'correct') {
      Animated.sequence([
        Animated.spring(scaleAnim, { toValue: 1.08, useNativeDriver: true }),
        Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }),
      ]).start();
    }
  }, [state, scaleAnim]);

  // Incorrect: horizontal shake
  useEffect(() => {
    if (state === 'incorrect') {
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 8, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -8, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 6, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -6, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start();
    }
  }, [state, shakeAnim]);

  const isDisabled = state !== 'default';
  const icon = state === 'correct' ? 'check' : state === 'incorrect' ? 'close' : null;

  return (
    <Animated.View style={[styles.wrapper, { transform: [{ scale: scaleAnim }, { translateX: shakeAnim }] }]}>
      <Pressable style={styles.fill} onPress={onPress} disabled={isDisabled} accessibilityRole="button" accessibilityLabel={label}>
        {({ pressed }) => (
          <View style={[styles.edge, pressed && styles.edgePressed]}>
            <View style={[styles.face, { backgroundColor: BG[state] }]}>
              {icon && <MaterialIcons name={icon} size={24} color={TEXT_COLOR[state]} />}
              <Text style={[styles.label, { color: TEXT_COLOR[state] }]} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.6}>
                {label}
              </Text>
            </View>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
  fill: { flex: 1 },
  edge: { flex: 1, backgroundColor: C.ink, borderRadius: 24, paddingBottom: 7 },
  edgePressed: { marginTop: 5, paddingBottom: 2 },
  face: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    borderWidth: BORDER, borderColor: C.ink, borderRadius: 24, paddingHorizontal: 10,
  },
  label: { flexShrink: 1, fontSize: 22, fontWeight: '900', textAlign: 'center' },
});
