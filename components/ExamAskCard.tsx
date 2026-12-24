import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { EXAM_LEVELS, type ExamGoal } from '../utils/examGoal';
import type { Strings } from '../utils/i18n';
import { logEvent } from '../utils/telemetry';

interface Props {
  s: Strings;
  onAnswer: (goal: ExamGoal) => void;
}

/** Home card for players from before 1.8.6: the JLPT question, asked once (✕ = later). */
export default function ExamAskCard({ s, onAnswer }: Props) {
  useEffect(() => {
    logEvent('exam_ask_shown', { where: 'home' });
  }, []);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>{s.examAskTitle}</Text>
        <Pressable onPress={() => onAnswer('later')} hitSlop={14} accessibilityRole="button" accessibilityLabel={s.examLater}>
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>
      <View style={styles.row}>
        {EXAM_LEVELS.map((lv) => (
          <Pressable key={lv} style={({ pressed }) => [styles.chip, pressed && styles.pressed]} onPress={() => onAnswer(lv)}>
            <Text style={styles.chipText}>{lv}</Text>
          </Pressable>
        ))}
        <Pressable style={({ pressed }) => [styles.chip, styles.none, pressed && styles.pressed]} onPress={() => onAnswer('none')}>
          <Text style={styles.noneText} numberOfLines={1} adjustsFontSizeToFit>{s.examNoneShort}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', backgroundColor: '#34495E', borderRadius: 16, padding: 16, gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '700', color: '#fff' },
  close: { fontSize: 16, color: '#BDC3C7' },
  row: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#7F8C8D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 15, fontWeight: '700', color: '#fff' },
  none: { flex: 1.7, paddingHorizontal: 6 },
  noneText: { fontSize: 14, color: '#fff' },
  pressed: { opacity: 0.7 },
});
