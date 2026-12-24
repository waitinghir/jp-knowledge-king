import { useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import type { Strings } from '../utils/i18n';
import { loadMockState, mockTotal, type MockLevel } from '../utils/mockExam';
import { logEvent } from '../utils/telemetry';

interface Props {
  level: MockLevel;
  where: 'home' | 'result';
  s: Strings;
}

/** The way into the mock exam, on the home screen and under a battle's result. */
export default function MockEntry({ level, where, s }: Props) {
  const router = useRouter();
  const [done, setDone] = useState<{ count: number; best: number } | null>(null);

  const card = useRef<View>(null);

  // "Seen" = really on screen: under a battle's result it sits below the question
  // list, and most players never scroll that far.
  useEffect(() => {
    const timer = setInterval(() => {
      card.current?.measureInWindow((_x, y, _w, h) => {
        if (stopped || h === 0 || y < 0 || y + h > Dimensions.get('window').height) return;
        stopped = true;
        clearInterval(timer);
        logEvent('mock_entry_seen', { where, level });
      });
    }, 500);
    let stopped = false;
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [level, where]);

  useEffect(() => {
    loadMockState().then((st) => setDone(st.done[level] ?? null));
  }, [level, where]);

  return (
    <Pressable
      ref={card}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/mock', params: { level, from: where } })}
    >
      <Text style={styles.icon}>📝</Text>
      <View style={styles.text}>
        <Text style={styles.title}>{s.mockTitle(level)}</Text>
        <Text style={styles.sub}>{done ? s.mockCardDone(done.count, done.best) : s.mockCardSub(mockTotal(level))}</Text>
      </View>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#34495E',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  icon: { fontSize: 24 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '700', color: '#fff' },
  sub: { fontSize: 13, color: '#BDC3C7' },
  arrow: { fontSize: 22, color: '#BDC3C7' },
  pressed: { opacity: 0.8 },
});
