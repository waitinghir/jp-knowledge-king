import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Strings } from '../../utils/i18n';
import { optionText, type MockQuestion } from '../../utils/mockExam';
import { C, Sentence, shared } from './parts';

interface Props {
  test: MockQuestion[];
  /** Date.now() at which time runs out; keeps counting while the app is in the background */
  endAt: number;
  s: Strings;
  onFinish: (picks: (number | null)[]) => void;
  onQuit: (at: number, answered: number) => void;
}

const clock = (ms: number) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

export default function MockPaper({ test, endAt, s, onFinish, onQuit }: Props) {
  const [picks, setPicks] = useState<(number | null)[]>(() => test.map(() => null));
  const [i, setI] = useState(0);
  const [left, setLeft] = useState(endAt - Date.now());
  const scroll = useRef<ScrollView>(null);
  const finished = useRef(false);
  const latest = useRef(picks);
  latest.current = picks;

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onFinish(latest.current);
  };

  useEffect(() => {
    const t = setInterval(() => {
      const ms = endAt - Date.now();
      setLeft(ms);
      if (ms <= 0) finish();
    }, 500);
    return () => clearInterval(t);
  }, [endAt]);

  const q = test[i];
  const answered = picks.filter((p) => p !== null).length;
  const go = (n: number) => {
    setI(n);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const pick = (k: number) => {
    setPicks((p) => p.map((x, n) => (n === i ? k : x)));
    if (i < test.length - 1) go(i + 1);
  };

  const submit = () => {
    const blank = test.length - answered;
    if (blank === 0) return finish();
    Alert.alert(s.mockBlankTitle(blank), s.mockBlankBody, [
      { text: s.mockKeepGoing, style: 'cancel' },
      { text: s.mockSubmit, onPress: finish },
    ]);
  };

  const quit = () =>
    Alert.alert(s.mockQuitTitle, s.mockQuitBody, [
      { text: s.mockKeepGoing, style: 'cancel' },
      {
        text: s.mockQuit,
        style: 'destructive',
        onPress: () => {
          if (finished.current) return; // time ran out while the dialog was open
          finished.current = true;
          onQuit(i + 1, answered);
        },
      },
    ]);

  return (
    <View style={styles.fill}>
      <View style={styles.bar}>
        <Pressable onPress={quit} hitSlop={14}>
          <Text style={styles.quit}>{s.mockQuit}</Text>
        </Pressable>
        <Text style={styles.count}>{i + 1} / {test.length}</Text>
        <Text style={[styles.time, left < 60000 && styles.timeLow]}>{clock(left)}</Text>
      </View>

      <ScrollView ref={scroll} contentContainerStyle={styles.container}>
        <Text style={shared.soft}>{s.mockHow[q.item.type]}</Text>
        <View style={shared.card}>
          <Sentence q={q} />
          <View style={styles.options}>
            {q.order.map((_, k) => (
              <Pressable
                key={k}
                style={({ pressed }) => [shared.option, picks[i] === k && styles.picked, pressed && shared.pressed]}
                accessibilityRole="button"
                accessibilityState={{ selected: picks[i] === k }}
                onPress={() => pick(k)}
              >
                <Text style={[shared.optionNo, picks[i] === k && styles.pickedNo]}>{k + 1}</Text>
                <Text style={[shared.optionText, shared.optionJa]}>{optionText(q, k)}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.nav}>
          <Pressable style={[shared.secondary, styles.navBtn, i === 0 && shared.disabled]} disabled={i === 0} onPress={() => go(i - 1)}>
            <Text style={shared.secondaryText}>{s.mockPrev}</Text>
          </Pressable>
          <Pressable
            style={[shared.secondary, styles.navBtn, i === test.length - 1 && shared.disabled]}
            disabled={i === test.length - 1}
            onPress={() => go(i + 1)}
          >
            <Text style={shared.secondaryText}>{s.mockNext}</Text>
          </Pressable>
        </View>

        <View style={shared.card}>
          <Text style={shared.soft}>{s.mockSheet}</Text>
          <View style={styles.sheet}>
            {test.map((_, n) => (
              <Pressable
                key={n}
                hitSlop={2}
                style={[styles.cell, picks[n] !== null && styles.cellDone, n === i && styles.cellNow]}
                onPress={() => go(n)}
              >
                <Text style={[styles.cellText, picks[n] !== null && styles.cellTextDone]}>{n + 1}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable style={({ pressed }) => [shared.primary, pressed && shared.pressed]} onPress={submit}>
            <Text style={shared.primaryText}>{s.mockSubmit}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  quit: { fontSize: 15, color: C.soft, minWidth: 56 },
  count: { fontSize: 15, fontWeight: '700', color: C.text },
  time: { fontSize: 17, fontWeight: '800', color: C.text, minWidth: 56, textAlign: 'right', fontVariant: ['tabular-nums'] },
  timeLow: { color: C.bad },
  container: { padding: 20, gap: 16, paddingBottom: 40 },
  options: { gap: 10 },
  picked: { borderColor: C.gold, borderWidth: 2 },
  pickedNo: { color: C.gold, fontWeight: '800' },
  nav: { flexDirection: 'row', gap: 12 },
  navBtn: { flex: 1 },
  sheet: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: 38, height: 38, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  cellDone: { backgroundColor: C.soft, borderColor: C.soft },
  cellNow: { borderColor: C.gold, borderWidth: 2 },
  cellText: { fontSize: 14, color: C.soft },
  cellTextDone: { color: C.bg, fontWeight: '700' },
});
