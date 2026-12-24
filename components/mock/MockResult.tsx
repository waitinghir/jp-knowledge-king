import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Lang, Strings } from '../../utils/i18n';
import {
  byCategory,
  byType,
  MOCK_PASS,
  optionText,
  type MockAnswer,
  type MockResultData,
  type MockType,
  type Tally,
} from '../../utils/mockExam';
import { reportMockQuestion, type ReportReason } from '../../utils/telemetry';
import { C, Explain, Ja, Sentence, shared } from './parts';

interface Props {
  result: MockResultData;
  lang: Lang;
  s: Strings;
  busy: boolean;
  onDrill: () => void;
  onAgain: () => void;
  onHome: () => void;
}

function Bars({ rows, name }: { rows: Tally[]; name: (key: string) => string }) {
  return (
    <View style={styles.bars}>
      {rows.map((r) => {
        const acc = r.ok / r.n;
        return (
          <View key={r.key} style={styles.barRow}>
            <Text style={styles.barName}>{name(r.key)}</Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(acc * 100)}%` }, acc < 0.6 && styles.fillWeak]} />
            </View>
            <Text style={styles.barValue}>{r.ok}/{r.n}</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function MockResult({ result, lang, s, busy, onDrill, onAgain, onHome }: Props) {
  const missed = result.answers.filter((a) => !a.ok);
  const types = byType(result);
  const categories = byCategory(result, lang);
  const typeName = (k: string) => s.mockType[k as MockType];
  const gap = MOCK_PASS - result.score;
  const weakest: (Tally & { name: string }) | undefined = [
    ...types.map((t) => ({ ...t, name: typeName(t.key) })),
    ...categories.map((t) => ({ ...t, name: t.key })),
  ]
    .filter((t) => t.n >= 3) // two questions are too few to call a weak spot
    .sort((a, b) => a.ok / a.n - b.ok / b.n)[0];

  // "report this question", same reasons as after a battle
  const [reporting, setReporting] = useState<MockAnswer | null>(null);
  const [reported, setReported] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const reasons: { key: ReportReason; label: string }[] = [
    { key: 'multiple_correct', label: s.reportMultipleCorrect },
    { key: 'answer_wrong', label: s.reportAnswerWrong },
    { key: 'unnatural', label: s.reportUnnatural },
    { key: 'other', label: s.reportOther },
  ];
  const send = async (reason: ReportReason) => {
    if (!reporting || sending) return;
    setSending(true);
    const { q, pick } = reporting;
    const ok = await reportMockQuestion(
      result.examId,
      { id: q.item.id, options: q.item.options, chosen: pick === null ? null : optionText(q, pick) },
      lang,
      reason,
    );
    setSending(false);
    if (!ok) return setFailed(true);
    setReported((r) => ({ ...r, [q.item.id]: true }));
    setReporting(null);
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={[shared.card, styles.scoreCard]}>
          <Text style={shared.soft}>{s.mockTitle(result.level)}</Text>
          <Text style={styles.score}>
            {result.score}<Text style={styles.scoreUnit}> {s.mockScore}</Text>
          </Text>
          <Text style={[styles.verdict, { color: gap <= 0 ? C.good : C.gold }]}>
            {gap <= 0 ? s.mockAbove(-gap) : s.mockBelow(gap)}
          </Text>
          <Text style={shared.soft}>{s.mockCorrect(result.correct, result.answers.length)}</Text>
        </View>

        <View style={shared.card}>
          <Text style={shared.h2}>{s.mockWeak}</Text>
          <Text style={styles.label}>{s.mockWeakType}</Text>
          <Bars rows={types} name={typeName} />
          {categories.length > 0 && (
            <>
              <Text style={styles.label}>{s.mockWeakCategory}</Text>
              <Bars rows={categories.slice(0, 5)} name={(k) => k} />
            </>
          )}
          <Text style={styles.advice}>{missed.length === 0 ? s.mockNoWeak : weakest && s.mockWeakest(weakest.name)}</Text>
        </View>

        <View style={styles.buttons}>
          {missed.length > 0 && (
            <Pressable style={({ pressed }) => [shared.primary, pressed && shared.pressed]} onPress={onDrill}>
              <Text style={shared.primaryText}>{s.mockDrill(missed.length)}</Text>
            </Pressable>
          )}
          <View style={styles.pair}>
            <Pressable style={[shared.secondary, styles.half, busy && shared.disabled]} disabled={busy} onPress={onAgain}>
              <Text style={shared.secondaryText}>{s.mockAgain}</Text>
            </Pressable>
            <Pressable style={[shared.secondary, styles.half]} onPress={onHome}>
              <Text style={shared.secondaryText}>{s.mockHome}</Text>
            </Pressable>
          </View>
        </View>

        {missed.length > 0 && (
          <View style={styles.missed}>
            <Text style={shared.h2}>{s.mockMissed(missed.length)}</Text>
            <Text style={shared.soft}>{s.mockMissedNote(result.level)}</Text>
            {missed.map((a) => (
              <View key={a.q.item.id} style={shared.card}>
                <Sentence q={a.q} filled style={styles.small} />
                <Text style={styles.picked}>
                  {a.pick === null ? s.mockLeftBlank : <>{s.mockYouPicked}<Ja>{optionText(a.q, a.pick)}</Ja></>}
                </Text>
                <Explain q={a.q} lang={lang} />
                <Pressable
                  hitSlop={10}
                  disabled={!!reported[a.q.item.id]}
                  style={styles.flag}
                  accessibilityRole="button"
                  onPress={() => {
                    setFailed(false);
                    setReporting(a);
                  }}
                >
                  <Text style={shared.soft}>{reported[a.q.item.id] ? `✓ ${s.reportThanks}` : `🚩 ${s.reportA11y}`}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={!!reporting} transparent animationType="slide" onRequestClose={() => setReporting(null)}>
        <Pressable style={styles.backdrop} onPress={() => setReporting(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={[shared.h2, styles.center]}>{s.reportTitle}</Text>
            {reasons.map((r) => (
              <Pressable key={r.key} style={({ pressed }) => [shared.option, pressed && shared.pressed]} disabled={sending} onPress={() => send(r.key)}>
                <Text style={shared.optionText}>{r.label}</Text>
              </Pressable>
            ))}
            {failed && <Text style={styles.error}>{s.reportFailed}</Text>}
            <Pressable onPress={() => setReporting(null)} hitSlop={10}>
              <Text style={[shared.soft, styles.center]}>{s.reportCancel}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 16, paddingBottom: 48 },
  scoreCard: { alignItems: 'center', gap: 6 },
  score: { fontSize: 64, fontWeight: '900', color: C.text },
  scoreUnit: { fontSize: 18, fontWeight: '600', color: C.soft },
  verdict: { fontSize: 18, fontWeight: '800' },
  label: { fontSize: 13, color: C.soft },
  bars: { gap: 10 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barName: { width: 104, fontSize: 14, color: C.text },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: C.bg, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5, backgroundColor: C.good },
  fillWeak: { backgroundColor: C.gold },
  barValue: { width: 44, textAlign: 'right', fontSize: 14, color: C.text, fontVariant: ['tabular-nums'] },
  advice: { fontSize: 15, lineHeight: 23, color: C.text },
  buttons: { gap: 12 },
  pair: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  missed: { gap: 12 },
  small: { fontSize: 18, lineHeight: 30 },
  picked: { fontSize: 14, color: C.bad },
  flag: { alignSelf: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, paddingBottom: 40, gap: 12 },
  center: { textAlign: 'center' },
  error: { fontSize: 14, color: C.bad, textAlign: 'center' },
});
