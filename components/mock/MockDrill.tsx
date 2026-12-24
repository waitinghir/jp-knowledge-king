import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Lang, Strings } from '../../utils/i18n';
import { answerIndex, ask, optionText, type MockItem, type MockQuestion } from '../../utils/mockExam';
import { C, Explain, Sentence, shared } from './parts';

interface Props {
  items: MockItem[];
  lang: Lang;
  s: Strings;
  busy: boolean;
  /** finished = every missed question was answered right */
  onAgain: () => void;
  onClose: (finished: boolean) => void;
}

/** Missed questions until each one has been answered right; a miss comes back three questions later. */
export default function MockDrill({ items, lang, s, busy, onAgain, onClose }: Props) {
  const [queue, setQueue] = useState<MockQuestion[]>(() => items.map(ask));
  const [pick, setPick] = useState<number | null>(null);
  const scroll = useRef<ScrollView>(null);

  if (queue.length === 0) {
    return (
      <View style={styles.done}>
        <Text style={styles.doneTitle}>{s.mockDrillDone}</Text>
        <Text style={[shared.soft, styles.center]}>{s.mockDrillDoneBody}</Text>
        <Pressable style={[shared.primary, busy && shared.disabled]} disabled={busy} onPress={onAgain}>
          <Text style={shared.primaryText}>{s.mockAgain}</Text>
        </Pressable>
        <Pressable style={shared.secondary} onPress={() => onClose(true)}>
          <Text style={shared.secondaryText}>{s.mockHome}</Text>
        </Pressable>
      </View>
    );
  }

  const q = queue[0];
  const right = answerIndex(q);
  const next = () => {
    const rest = queue.slice(1);
    if (pick !== right) rest.splice(Math.min(rest.length, 3), 0, ask(q.item));
    setQueue(rest);
    setPick(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  return (
    <View style={styles.fill}>
      <View style={styles.bar}>
        <Text style={styles.left}>{s.mockDrillLeft(queue.length)}</Text>
        <Pressable onPress={() => onClose(false)} hitSlop={14}>
          <Text style={styles.end}>{s.mockDrillEnd}</Text>
        </Pressable>
      </View>
      <ScrollView ref={scroll} contentContainerStyle={styles.container}>
        <Text style={shared.soft}>{s.mockHow[q.item.type]}</Text>
        <View style={shared.card}>
          <Sentence q={q} filled={pick !== null} />
          <View style={styles.options}>
            {q.order.map((_, k) => (
              <Pressable
                key={k}
                disabled={pick !== null}
                style={({ pressed }) => [
                  shared.option,
                  pick !== null && k === right && styles.right,
                  pick !== null && k === pick && k !== right && styles.wrong,
                  pressed && shared.pressed,
                ]}
                onPress={() => setPick(k)}
              >
                <Text style={shared.optionNo}>{k + 1}</Text>
                <Text style={[shared.optionText, shared.optionJa]}>{optionText(q, k)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        {pick !== null && (
          <>
            <View style={shared.card}>
              <Text style={[styles.verdict, { color: pick === right ? C.good : C.bad }]}>
                {pick === right ? s.mockRight : s.mockWrong}
              </Text>
              <Explain q={q} lang={lang} />
            </View>
            <Pressable style={({ pressed }) => [shared.primary, pressed && shared.pressed]} onPress={next}>
              <Text style={shared.primaryText}>{s.mockNext}</Text>
            </Pressable>
          </>
        )}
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
  left: { fontSize: 15, fontWeight: '700', color: C.text },
  end: { fontSize: 15, color: C.soft },
  container: { padding: 20, gap: 16, paddingBottom: 40 },
  options: { gap: 10 },
  right: { borderColor: C.good, borderWidth: 2 },
  wrong: { borderColor: C.bad, borderWidth: 2 },
  verdict: { fontSize: 17, fontWeight: '800' },
  done: { flex: 1, justifyContent: 'center', padding: 28, gap: 16 },
  doneTitle: { fontSize: 28, fontWeight: '900', color: C.text, textAlign: 'center' },
  center: { textAlign: 'center' },
});
