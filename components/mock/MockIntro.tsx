import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Strings } from '../../utils/i18n';
import { loadMockState, MOCK_MINUTES, MOCK_PASS, MOCK_TYPES, mockTotal, PLAN, type MockLevel } from '../../utils/mockExam';
import { loadMockItems } from '../../utils/remoteData';
import { C, shared } from './parts';

interface Props {
  level: MockLevel;
  s: Strings;
  busy: boolean;
  onStart: () => void;
  onClose: () => void;
}

export default function MockIntro({ level, s, busy, onStart, onClose }: Props) {
  const [done, setDone] = useState<{ count: number; best: number } | null>(null);
  useEffect(() => { loadMockItems(); }, []); // fetch while the player reads this page
  useEffect(() => { loadMockState().then((st) => setDone(st.done[level] ?? null)); }, [level]);

  const facts = [
    [s.mockQuestions, s.mockQuestionsValue(mockTotal(level))],
    [s.mockTime, s.mockTimeValue(MOCK_MINUTES)],
    [s.mockTypesLabel, MOCK_TYPES.map((t) => `${s.mockType[t]} ${PLAN[level][t]}`).join('\n')],
    [s.mockLine, s.mockLineValue(MOCK_PASS)],
  ];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.head}>
        <Text style={styles.title}>{s.mockTitle(level)}</Text>
        <Pressable onPress={onClose} hitSlop={14}>
          <Text style={styles.close}>{s.close}</Text>
        </Pressable>
      </View>
      <Text style={shared.soft}>{s.mockIntro}</Text>

      <View style={shared.card}>
        {facts.map(([k, v]) => (
          <View key={k} style={styles.fact}>
            <Text style={styles.factKey}>{k}</Text>
            <Text style={styles.factValue}>{v}</Text>
          </View>
        ))}
        {done && <Text style={shared.soft}>{s.mockCardDone(done.count, done.best)}</Text>}
        <Pressable
          style={({ pressed }) => [shared.primary, (pressed || busy) && shared.pressed]}
          onPress={onStart}
          disabled={busy}
        >
          <Text style={shared.primaryText}>{s.mockStart}</Text>
        </Pressable>
      </View>

      <View style={styles.promise}>
        <Text style={styles.free}>{s.mockFree}</Text>
        <Text style={shared.soft}>{s.mockPromise}</Text>
      </View>
      <Text style={styles.note}>{s.mockScope}{'\n'}{s.mockRepeat}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 16, paddingBottom: 40 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontSize: 24, fontWeight: '900', color: C.text },
  close: { fontSize: 15, color: C.soft },
  fact: { flexDirection: 'row', gap: 16 },
  factKey: { width: 76, fontSize: 15, lineHeight: 22, color: C.soft },
  factValue: { flex: 1, fontSize: 15, lineHeight: 22, color: C.text },
  promise: { borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 14, gap: 4 },
  free: { fontSize: 15, fontWeight: '800', color: C.gold },
  note: { fontSize: 13, lineHeight: 20, color: C.soft },
});
