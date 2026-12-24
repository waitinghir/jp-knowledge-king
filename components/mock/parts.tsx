import { StyleSheet, Text, View, type TextStyle, type StyleProp } from 'react-native';

import type { Lang } from '../../utils/i18n';
import { answerIndex, optionMeaning, optionText, type MockQuestion } from '../../utils/mockExam';

/** Mock exam colours in one place, so a redesign only changes this. */
export const C = {
  bg: '#2C3E50',
  card: '#34495E',
  line: '#4A6278',
  text: '#FFFFFF',
  soft: '#BDC3C7',
  main: '#C41E3A',
  good: '#2ECC71',
  bad: '#FF8A7A',
  gold: '#F1C40F',
};

/**
 * Japanese text needs a Japanese font: with the phone set to Chinese, iOS draws
 * kanji with Chinese glyphs, which would be wrong in a kanji test.
 */
const JA = 'Hiragino Sans';
export const Ja = ({ children }: { children: string }) => <Text style={parts.ja}>{children}</Text>;

/** The sentence with its tested part underlined; `filled` puts the answer in the gap. */
export function Sentence({ q, filled, style }: { q: MockQuestion; filled?: boolean; style?: StyleProp<TextStyle> }) {
  let text = q.item.sentence;
  if (filled && q.item.type === 'context') text = text.replace('（　　）', `【${q.item.options[0]}】`);
  return (
    <Text style={[parts.sentence, style]}>
      {text.split(/【|】/).map((t, i) => (i % 2 ? <Text key={i} style={parts.mark}>{t}</Text> : t))}
    </Text>
  );
}

/** Shown after answering: the answer, a translation and what the options mean. */
export function Explain({ q, lang }: { q: MockQuestion; lang: Lang }) {
  const { item } = q;
  const meanings = q.order.map((_, i) => optionMeaning(q, i, lang));
  return (
    <View style={parts.explain}>
      <Text style={parts.answer}>
        <Ja>{item.word.kana !== item.word.kanji ? `${item.word.kanji}（${item.word.kana}）` : item.word.kanji}</Ja>　{lang === 'en' ? item.word.meaning_en : item.word.meaning_zh}
      </Text>
      <Text style={parts.soft}>{lang === 'en' ? item.en : item.zh}</Text>
      {meanings[0] !== null &&
        q.order.map((_, i) => (
          <Text key={i} style={[parts.soft, i === answerIndex(q) && parts.right]}>
            {i === answerIndex(q) ? '✓ ' : '・'}<Ja>{optionText(q, i)}</Ja>　{meanings[i]}
          </Text>
        ))}
    </View>
  );
}

const parts = StyleSheet.create({
  ja: { fontFamily: JA },
  sentence: { fontFamily: JA, fontSize: 20, lineHeight: 34, color: C.text },
  mark: { textDecorationLine: 'underline', fontWeight: '700', color: C.gold },
  explain: { gap: 6 },
  answer: { fontSize: 16, fontWeight: '700', color: C.text },
  soft: { fontSize: 14, lineHeight: 21, color: C.soft },
  right: { color: C.good },
});

export const shared = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, padding: 18, gap: 14 },
  h2: { fontSize: 17, fontWeight: '800', color: C.text },
  soft: { fontSize: 14, lineHeight: 21, color: C.soft },
  primary: { backgroundColor: C.main, borderRadius: 14, minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  primaryText: { fontSize: 17, fontWeight: '800', color: C.text },
  secondary: { borderWidth: 1, borderColor: C.soft, borderRadius: 14, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  secondaryText: { fontSize: 15, fontWeight: '700', color: C.text },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.line,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  optionNo: { fontSize: 14, color: C.soft, width: 14, textAlign: 'center' },
  optionText: { flex: 1, fontSize: 17, lineHeight: 25, color: C.text },
  optionJa: { fontFamily: JA },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.35 },
});
