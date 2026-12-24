import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import type { WordLevel } from '../types';
import { EXAM_LEVELS, saveExamGoal, type ExamGoal } from '../utils/examGoal';
import { useStrings } from '../utils/i18n';
import { saveWordLevel } from '../utils/storage';
import { logEvent } from '../utils/telemetry';

/**
 * First open only (1.8.6): "Are you preparing for the JLPT?". Any level leads
 * straight into the first battle; "not taking it" picks a starting point first.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const s = useStrings();
  const [pickingStart, setPickingStart] = useState(false);

  useEffect(() => {
    logEvent('exam_ask_shown', { where: 'first_open' });
  }, []);

  const startBattle = async (goal: ExamGoal, level: WordLevel) => {
    logEvent('exam_answer', { goal, start: level, where: 'first_open' });
    await Promise.all([saveExamGoal(goal), saveWordLevel(level)]);
    logEvent('battle_start', { level, games: 0, from: 'welcome' });
    router.replace({ pathname: '/battle/matching', params: { wordLevel: level } });
  };

  const later = async () => {
    logEvent('exam_answer', { goal: 'later', where: 'first_open' });
    await saveExamGoal('later');
    router.replace('/');
  };

  const starts: { level: WordLevel; label: string; sub: string }[] = [
    { level: 'hiragana', label: s.examStartKana, sub: s.examStartKanaSub },
    { level: 'N5', label: 'N5', sub: s.examStartN5Sub },
    { level: 'N4', label: 'N4', sub: s.examStartN4Sub },
    { level: 'N3', label: 'N3', sub: s.examStartN3Sub },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} bounces={false}>
        {pickingStart ? (
          <>
            <View style={styles.head}>
              <Text style={styles.title}>{s.examStartTitle}</Text>
              <Text style={styles.sub}>{s.examStartSub}</Text>
            </View>
            {starts.map((x) => (
              <Pressable
                key={x.level}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                onPress={() => startBattle('none', x.level)}
              >
                <Text style={styles.rowLabel}>{x.label}</Text>
                <Text style={styles.rowSub}>{x.sub}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setPickingStart(false)} hitSlop={12}>
              <Text style={styles.quiet}>{s.back}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.head}>
              <Text style={styles.title}>{s.examAskTitle}</Text>
              <Text style={styles.sub}>{s.examAskSub}</Text>
            </View>
            <View style={styles.grid}>
              {EXAM_LEVELS.map((lv) => (
                <Pressable
                  key={lv}
                  style={({ pressed }) => [styles.level, pressed && styles.pressed]}
                  onPress={() => startBattle(lv, lv)}
                >
                  <Text style={styles.levelText}>{lv}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              style={({ pressed }) => [styles.none, pressed && styles.pressed]}
              onPress={() => setPickingStart(true)}
            >
              <Text style={styles.noneText}>{s.examNone}</Text>
            </Pressable>
            <Pressable onPress={later} hitSlop={12}>
              <Text style={styles.quiet}>{s.examLater}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#2C3E50' },
  container: { flexGrow: 1, justifyContent: 'center', padding: 28, gap: 16 },
  head: { alignItems: 'center', gap: 8, marginBottom: 16 },
  title: { fontSize: 26, fontWeight: '900', color: '#fff', textAlign: 'center' },
  sub: { fontSize: 15, color: '#BDC3C7', textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  level: {
    flexGrow: 1,
    flexBasis: '45%',
    paddingVertical: 26,
    borderRadius: 16,
    backgroundColor: '#C41E3A',
    alignItems: 'center',
  },
  levelText: { fontSize: 28, fontWeight: '900', color: '#fff' },
  none: { paddingVertical: 18, borderRadius: 16, backgroundColor: '#34495E', alignItems: 'center' },
  noneText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  quiet: { fontSize: 15, color: '#BDC3C7', textAlign: 'center', paddingVertical: 8 },
  row: { paddingVertical: 16, paddingHorizontal: 20, borderRadius: 16, backgroundColor: '#34495E', gap: 2 },
  rowLabel: { fontSize: 20, fontWeight: '900', color: '#fff' },
  rowSub: { fontSize: 14, color: '#BDC3C7' },
  pressed: { opacity: 0.8 },
});
