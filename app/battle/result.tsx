import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { addBattleResult, saveWordLevel } from '../../utils/storage';
import { shouldShowKanaHint } from '../../utils/kanaHint';
import { recordBattle, type BattleSummary } from '../../utils/progress';
import { pushPlayerData } from '../../utils/cloudSync';
import { maybeAskForReview } from '../../utils/reviewPrompt';
import { answerProps, answerReminderAsk, reminderAskAfterBattle } from '../../utils/reminders';
import ReminderAsk from '../../components/ReminderAsk';
import WinCelebration, { type CloseHow } from '../../components/WinCelebration';
import MissionStamp from '../../components/MissionStamp';
import MockEntry from '../../components/MockEntry';
import { loadExamGoal, mockLevelFor } from '../../utils/examGoal';
import type { MockLevel } from '../../utils/mockExam';
import { playSound } from '../../utils/sound';
import { getLang, useStrings } from '../../utils/i18n';
import { useDaily } from '../../utils/useDaily';
import { logBattleAnswers, logEvent, newId, reportQuestion, type ReportReason } from '../../utils/telemetry';
import type { BattleResult, PlayerData, WordLevel } from '../../types';

function getOutcomeConfig(s: ReturnType<typeof useStrings>) {
  return {
    win:  { emoji: '🏆', label: s.winTitle,  color: '#F1C40F', sub: s.winSub  },
    lose: { emoji: '😤', label: s.loseTitle, color: '#E74C3C', sub: s.loseSub },
    draw: { emoji: '🤝', label: s.drawTitle, color: '#3498DB', sub: s.drawSub },
  };
}

export default function ResultScreen() {
  const router = useRouter();
  const s = useStrings();
  const lang = getLang();
  const params = useLocalSearchParams<{ result: string; wordLevel?: WordLevel; theme?: string }>();
  const [daily, setDaily] = useState<BattleSummary | null>(null);
  // today's theme key, for the replay's theme_battle_start event
  const today = useDaily();
  const [askReminder, setAskReminder] = useState(false);
  const [kanaHint, setKanaHint] = useState(false);
  // 1.8.6: way into the mock exam, for players who said they take the JLPT (or "later")
  const [mockLevel, setMockLevel] = useState<MockLevel | null>(null);
  useEffect(() => {
    loadExamGoal().then((g) => setMockLevel(mockLevelFor(g, params.wordLevel ?? 'all')));
  }, []);
  const [updatedPlayer, setUpdatedPlayer] = useState<PlayerData | null>(null);
  // 1.8.4: full-screen moment after every win; prompts wait until it closes
  const [celebrating, setCelebrating] = useState(false);
  const afterCelebration = useRef<(() => void) | null>(null);
  // which reminder ask is on screen: first one after the first battle, or the second one
  const askWhere = useRef<'first_battle' | 'result'>('result');
  const battleId = useRef(newId()).current;
  // L5: "report this question" state, per question index
  const [reported, setReported] = useState<Record<number, boolean>>({});
  const [reportIndex, setReportIndex] = useState<number | null>(null);
  const [reportSending, setReportSending] = useState(false);
  const [reportError, setReportError] = useState(false);

  const result: BattleResult = params.result
    ? (JSON.parse(params.result) as BattleResult)
    : {
        outcome: 'draw',
        playerTotalScore: 0,
        aiTotalScore: 0,
        questions: [],
        playerAnswers: [],
        aiAnswers: [],
        opponent: { name: '對手', level: 1, avatarColor: '#3498DB' },
      };

  const config = getOutcomeConfig(s)[result.outcome];
  const isWin = result.outcome === 'win';

  const reportReasons: { key: ReportReason; label: string }[] = [
    { key: 'multiple_correct', label: s.reportMultipleCorrect },
    { key: 'answer_wrong', label: s.reportAnswerWrong },
    { key: 'unnatural', label: s.reportUnnatural },
    { key: 'other', label: s.reportOther },
  ];

  function openReport(i: number) {
    if (reported[i]) return;
    setReportError(false);
    setReportIndex(i);
  }

  async function sendReport(reason: ReportReason) {
    if (reportIndex === null || reportSending) return;
    setReportSending(true);
    const ok = await reportQuestion(result, reportIndex, lang, battleId, reason);
    setReportSending(false);
    if (ok) {
      setReported((prev) => ({ ...prev, [reportIndex]: true }));
      setReportIndex(null);
    } else {
      setReportError(true);
    }
  }

  // Entrance animation
  const headerScale = useRef(new Animated.Value(0.5)).current;
  const headerOpacity = useRef(new Animated.Value(0)).current;
  const bodyOpacity = useRef(new Animated.Value(0)).current;

  const reveal = () =>
    Animated.sequence([
      Animated.parallel([
        Animated.spring(headerScale, { toValue: 1, useNativeDriver: true }),
        Animated.timing(headerOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
      ]),
      Animated.timing(bodyOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();

  const closeCelebration = (how: CloseHow, ms: number) => {
    setCelebrating(false);
    logEvent('celebration_closed', { how, ms, mission: !!daily?.completedToday });
    reveal();
    const next = afterCelebration.current;
    afterCelebration.current = null;
    // let the overlay fade out before a card or the iOS rating sheet appears
    if (next) setTimeout(next, 600);
  };

  useEffect(() => {
    // Save result to AsyncStorage; 1.8.0: per-word stats, missions, practised days
    Promise.all([
      addBattleResult(result.playerTotalScore, result.outcome),
      recordBattle({
        answers: result.questions.map((q, i) => ({
          wordId: q.word.id,
          correct: !!result.playerAnswers[i]?.isCorrect,
        })),
        level: params.wordLevel ?? 'all',
        isThemeBattle: params.theme === '1',
      }),
    ]).then(([d, summary]) => {
      setUpdatedPlayer(d);
      setDaily(summary);
      logEvent('battle_finish', {
        level: params.wordLevel ?? 'all',
        theme: params.theme === '1',
        outcome: result.outcome,
        games: d.gamesPlayed,
      });
      if (summary.completedToday) logEvent('missions_completed', { days: summary.daysPracticed });
      pushPlayerData(d); // P2: cloud backup, best-effort
      // Two losses in a row with < 40% right → suggest hiragana once
      const right = result.playerAnswers.filter((a) => a.isCorrect).length;
      shouldShowKanaHint(params.wordLevel ?? 'all', d.recentOutcomes ?? [], right, result.questions.length).then((show) => {
        if (show) {
          setKanaHint(true);
          logEvent('kana_hint_shown', { level: params.wordLevel ?? 'all', games: d.gamesPlayed });
        }
      });
      // Reminder ask after the first battle; "先不要" → once more two battles later.
      // Never together with the rating ask.
      const prompts = () =>
        reminderAskAfterBattle(d.gamesPlayed).then((ask) => {
          if (ask) {
            askWhere.current = ask === 'first' ? 'first_battle' : 'result';
            setAskReminder(true);
            logEvent('reminder_ask_shown', { where: askWhere.current });
          }
          maybeAskForReview(result.outcome, d, summary.daysPracticed, ask !== null);
        });
      if (isWin) {
        afterCelebration.current = prompts;
        setCelebrating(true);
        logEvent('celebration_shown', { mission: summary.completedToday, games: d.gamesPlayed });
      } else {
        prompts();
      }
    }).catch(() => {
      if (isWin) reveal(); // never leave a win on a blank screen
    });

    // L5: anonymous answer log for word bank quality monitoring
    logBattleAnswers(result, lang, battleId);

    // Play outcome sound (slight delay to let animation start)
    const delay = result.outcome === 'win' ? 300 : 200;
    setTimeout(() => {
      if (result.outcome === 'win') playSound('win');
      else if (result.outcome === 'lose') playSound('lose');
    }, delay);

    // Animate header in (after a win: once the celebration closes)
    if (!isWin) reveal();
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} bounces={false}>

        {/* Outcome header */}
        <Animated.View
          style={[
            styles.outcomeCard,
            { borderColor: config.color, opacity: headerOpacity, transform: [{ scale: headerScale }] },
          ]}
        >
          <Text style={styles.outcomeEmoji}>{config.emoji}</Text>
          <Text style={[styles.outcomeLabel, { color: config.color }]}>{config.label}</Text>
          <Text style={styles.outcomeSub}>{config.sub}</Text>
        </Animated.View>

        <Animated.View style={[styles.body, { opacity: bodyOpacity }]}>

          {/* Daily loop: what this battle did for today's missions and mastery */}
          {daily && !daily.completedToday && (
            <View style={styles.dailyCard}>
              {(daily.newlyMastered > 0 || daily.fixed > 0) && (
                <Text style={styles.dailyLine}>
                  {[
                    daily.newlyMastered > 0 ? s.newlyMastered(daily.newlyMastered) : null,
                    daily.fixed > 0 ? s.fixedMistakes(daily.fixed) : null,
                  ].filter(Boolean).join(' · ')}
                </Text>
              )}
              {!daily.completedToday && (
                <Text style={styles.dailyMissions}>
                  {s.missionsProgress(daily.missionsAfter, daily.missionsTotal)}
                </Text>
              )}
            </View>
          )}

          {/* This battle completed today's missions: stamp it. After a win the
              celebration already stamped it, so here it is shown already done. */}
          {daily?.completedToday && (
            <View style={styles.stampCard}>
              <MissionStamp
                date={s.stampDate(new Date().getMonth() + 1, new Date().getDate())}
                label={s.stampLabel}
                size={64}
                animate={!isWin}
                delay={700}
              />
              <View style={styles.stampText}>
                <Text style={styles.stampTitle}>{s.allDoneTitle}</Text>
                <Text style={styles.stampSub}>{s.monthStamps(daily.stampsThisMonth)}</Text>
                {(daily.newlyMastered > 0 || daily.fixed > 0) && (
                  <Text style={styles.stampGain}>
                    {[
                      daily.fixed > 0 ? s.fixedMistakes(daily.fixed) : null,
                      daily.newlyMastered > 0 ? s.newlyMastered(daily.newlyMastered) : null,
                    ].filter(Boolean).join(' · ')}
                  </Text>
                )}
              </View>
            </View>
          )}

          {/* Score comparison */}
          <View style={styles.scoreRow}>
            <View style={styles.scoreBlock}>
              <Text style={styles.scoreName}>{s.you}</Text>
              <Text style={[styles.scoreNum, { color: '#C41E3A' }]}>{result.playerTotalScore}</Text>
            </View>
            <Text style={styles.scoreVs}>VS</Text>
            <View style={styles.scoreBlock}>
              <Text style={styles.scoreName}>{result.opponent.name}</Text>
              <Text style={[styles.scoreNum, { color: result.opponent.avatarColor }]}>
                {result.aiTotalScore}
              </Text>
            </View>
          </View>

          {/* Cumulative score update */}
          {updatedPlayer && (
            <View style={styles.cumulativeCard}>
              <Text style={styles.cumulativeLabel}>{s.thisRound(result.playerTotalScore)}</Text>
              <Text style={styles.cumulativeTotal}>
                {s.cumulative(updatedPlayer.totalScore, updatedPlayer.level)}
              </Text>
            </View>
          )}

          {/* Losing while mostly guessing: a gentle invite to hiragana (shown once) */}
          {kanaHint && (
            <View style={styles.hintCard}>
              <View style={styles.hintBadge}>
                <Text style={styles.hintBadgeText}>あ</Text>
              </View>
              <View style={styles.hintTextBox}>
                <Text style={styles.hintTitle}>{s.kanaHintTitle}</Text>
                <Text style={styles.hintBody}>{s.kanaHintBody}</Text>
                <Pressable
                  hitSlop={8}
                  style={({ pressed }) => pressed && styles.btnPressed}
                  onPress={async () => {
                    logEvent('kana_hint_accept', { level: params.wordLevel ?? 'all' });
                    await saveWordLevel('hiragana');
                    logEvent('battle_start', { level: 'hiragana', games: updatedPlayer?.gamesPlayed ?? 0, from: 'kana_hint' });
                    router.replace({ pathname: '/battle/matching', params: { wordLevel: 'hiragana', theme: '' } });
                  }}
                >
                  <Text style={styles.hintLink}>{s.kanaHintButton}</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Above the question list: players who leave after a battle rarely scroll to
              the bottom. Not next to the hiragana invite (that player is struggling). */}
          {mockLevel && !kanaHint && <MockEntry level={mockLevel} where="result" s={s} />}

          {/* Per-question breakdown */}
          <Text style={styles.sectionTitle}>{s.questionDetails}</Text>
          {result.questions.map((q, i) => {
            const pa = result.playerAnswers[i];
            const aa = result.aiAnswers[i];
            const playerSelected = pa?.selectedIndex !== null && pa?.selectedIndex !== undefined
              ? q.options[pa.selectedIndex]
              : s.timeout;
            const aiSelected = aa?.selectedIndex !== null && aa?.selectedIndex !== undefined
              ? q.options[aa.selectedIndex]
              : s.timeout;

            return (
              <View key={q.word.id} style={styles.questionRow}>
                {/* Question header */}
                <View style={styles.qHeader}>
                  <Text style={styles.qNum}>Q{i + 1}</Text>
                  {/* Textbook style: kana (furigana) above the kanji; kana-only words just once */}
                  <View style={styles.qWordBox}>
                    <View style={styles.qRuby}>
                      {q.word.kanji !== q.word.kana && (
                        <Text style={styles.qFurigana}>{q.word.kana}</Text>
                      )}
                      <Text style={styles.qWord}>{q.word.kanji}</Text>
                    </View>
                  </View>
                  <Text style={styles.qAnswer}>→ {lang === 'en' ? q.word.meaning_en : q.word.meaning_zh}</Text>
                  <Pressable
                    onPress={() => openReport(i)}
                    hitSlop={10}
                    disabled={!!reported[i]}
                    accessibilityRole="button"
                    accessibilityLabel={s.reportA11y}
                  >
                    <Text style={reported[i] ? styles.reportDone : styles.reportFlag}>
                      {reported[i] ? '✓' : '🚩'}
                    </Text>
                  </Pressable>
                </View>

                {/* Player vs AI */}
                <View style={styles.qComparison}>
                  <View style={styles.qSide}>
                    <Text style={styles.qSideLabel}>{s.you}</Text>
                    <Text
                      style={[
                        styles.qChoice,
                        { color: pa?.isCorrect ? '#27AE60' : '#E74C3C' },
                      ]}
                    >
                      {pa?.isCorrect ? '✓' : '✗'} {playerSelected}
                    </Text>
                    <Text style={styles.qTime}>
                      {pa?.timeUsed === 10 ? s.timeout : `${pa?.timeUsed.toFixed(1)}s`}
                      {pa && pa.score > 0 ? ` · +${pa.score}` : ''}
                    </Text>
                  </View>

                  <View style={styles.qDivider} />

                  <View style={styles.qSide}>
                    <Text style={styles.qSideLabel}>{result.opponent.name}</Text>
                    <Text
                      style={[
                        styles.qChoice,
                        { color: aa?.isCorrect ? '#27AE60' : '#E74C3C' },
                      ]}
                    >
                      {aa?.isCorrect ? '✓' : '✗'} {aiSelected}
                    </Text>
                    <Text style={styles.qTime}>
                      {aa?.timeUsed === 10 ? s.timeout : `${aa?.timeUsed.toFixed(1)}s`}
                      {aa && aa.score > 0 ? ` · +${aa.score}` : ''}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}

          {/* Action buttons. A theme battle is a daily mission, so it leads back
              to Today; a normal battle offers another round. */}
          <View style={styles.buttonRow}>
            {params.theme === '1' ? (
              <>
                <Pressable
                  style={({ pressed }) => [styles.btnPrimary, pressed && styles.btnPressed]}
                  onPress={() => router.replace('/today')}
                >
                  <Text style={styles.btnPrimaryText}>{s.backToToday}</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.btnSecondary, pressed && styles.btnPressed]}
                  onPress={() => {
                    // 1.8.6: replays were missing from the start events (only Home / Today logged them)
                    logEvent('theme_battle_start', {
                      level: params.wordLevel ?? 'all',
                      theme: today?.theme.key ?? '',
                      from: 'rematch',
                    });
                    router.replace({ pathname: '/battle/matching', params: { wordLevel: params.wordLevel ?? 'all', theme: '1' } });
                  }}
                >
                  <Text style={styles.btnSecondaryText}>{s.playAgain}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  style={({ pressed }) => [styles.btnPrimary, pressed && styles.btnPressed]}
                  onPress={() => {
                    logEvent('battle_start', {
                      level: params.wordLevel ?? 'all',
                      games: updatedPlayer?.gamesPlayed ?? 0,
                      from: 'rematch',
                    });
                    router.replace({
                      pathname: '/battle/matching',
                      params: { wordLevel: params.wordLevel ?? 'all', theme: '' },
                    });
                  }}
                >
                  <Text style={styles.btnPrimaryText}>{s.playAgain}</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.btnSecondary, pressed && styles.btnPressed]}
                  onPress={() => router.replace('/')}
                >
                  <Text style={styles.btnSecondaryText}>{s.goHome}</Text>
                </Pressable>
              </>
            )}
          </View>
        </Animated.View>
      </ScrollView>

      {/* L5: report reason sheet */}
      <Modal
        visible={reportIndex !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setReportIndex(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setReportIndex(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>{s.reportTitle}</Text>
            {reportIndex !== null && (
              <Text style={styles.sheetWord}>
                {result.questions[reportIndex]?.word.kana}
              </Text>
            )}
            {reportReasons.map((r) => (
              <Pressable
                key={r.key}
                style={({ pressed }) => [styles.sheetOption, pressed && styles.btnPressed]}
                onPress={() => sendReport(r.key)}
                disabled={reportSending}
              >
                <Text style={styles.sheetOptionText}>{r.label}</Text>
              </Pressable>
            ))}
            {reportError && <Text style={styles.sheetError}>{s.reportFailed}</Text>}
            <Pressable onPress={() => setReportIndex(null)} hitSlop={8}>
              <Text style={styles.sheetCancel}>{s.reportCancel}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      <WinCelebration
        visible={celebrating}
        you={result.playerTotalScore}
        opponent={result.aiTotalScore}
        newlyMastered={daily?.newlyMastered ?? 0}
        mission={
          daily?.completedToday
            ? { month: new Date().getMonth() + 1, day: new Date().getDate(), monthStamps: daily.stampsThisMonth }
            : null
        }
        s={s}
        onClose={closeCelebration}
      />
      <ReminderAsk
        visible={askReminder}
        onChoose={(choice) => {
          setAskReminder(false);
          // let the card fade out before the iOS dialog appears
          logEvent('reminder_answer', { ...answerProps(choice), where: askWhere.current });
          setTimeout(() => answerReminderAsk(choice, updatedPlayer?.gamesPlayed ?? 0), 350);
        }}
        s={s}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#2C3E50' },
  container: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 40,
    gap: 20,
  },

  // Outcome card
  outcomeCard: {
    marginTop: 28,
    alignItems: 'center',
    backgroundColor: '#34495E',
    borderRadius: 24,
    padding: 28,
    width: '100%',
    borderWidth: 2,
    gap: 8,
  },
  outcomeEmoji: { fontSize: 56 },
  outcomeLabel: { fontSize: 42, fontWeight: '900' },
  outcomeSub: { fontSize: 15, color: '#BDC3C7', textAlign: 'center' },

  body: { width: '100%', gap: 16 },

  // Score comparison
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#34495E',
    borderRadius: 16,
    padding: 20,
    justifyContent: 'space-around',
  },
  scoreBlock: { alignItems: 'center', gap: 4 },
  scoreName: { fontSize: 14, color: '#BDC3C7' },
  scoreNum: { fontSize: 36, fontWeight: '900' },
  scoreVs: { fontSize: 20, color: '#7F8C8D', fontWeight: 'bold' },

  // Cumulative card
  cumulativeCard: {
    backgroundColor: '#1A252F',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    gap: 4,
  },
  cumulativeLabel: { fontSize: 16, color: '#C41E3A', fontWeight: 'bold' },
  cumulativeTotal: { fontSize: 14, color: '#BDC3C7' },

  // Per-question
  sectionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#7F8C8D',
    letterSpacing: 1,
    alignSelf: 'flex-start',
    marginBottom: -8,
  },
  questionRow: {
    backgroundColor: '#34495E',
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  qHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#4A6278',
    paddingBottom: 8,
  },
  qNum: { fontSize: 12, color: '#7F8C8D', width: 24 },
  qWordBox: { flex: 1, alignItems: 'flex-start' },
  qRuby: { alignItems: 'center' },
  qFurigana: { fontSize: 11, color: '#BDC3C7', marginBottom: 1 },
  qWord: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  qAnswer: { fontSize: 13, color: '#BDC3C7', flexShrink: 1 },
  reportFlag: { fontSize: 15, opacity: 0.7, marginLeft: 4 },
  reportDone: { fontSize: 15, color: '#27AE60', fontWeight: 'bold', marginLeft: 4 },

  qComparison: { flexDirection: 'row', alignItems: 'flex-start' },
  qSide: { flex: 1, alignItems: 'center', gap: 4 },
  qSideLabel: { fontSize: 12, color: '#95A5A6' },
  qChoice: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  qTime: { fontSize: 12, color: '#7F8C8D' },
  qDivider: { width: 1, backgroundColor: '#4A6278', marginHorizontal: 8, height: '100%' },

  // Buttons
  buttonRow: { gap: 12, marginTop: 8 },
  btnPrimary: {
    backgroundColor: '#C41E3A',
    paddingVertical: 18,
    borderRadius: 50,
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#C41E3A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
  btnPrimaryText: { fontSize: 20, fontWeight: '900', color: '#fff' },
  btnSecondary: {
    backgroundColor: '#34495E',
    paddingVertical: 16,
    borderRadius: 50,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#4A6278',
  },
  btnSecondaryText: { fontSize: 18, fontWeight: '700', color: '#BDC3C7' },
  btnPressed: { opacity: 0.75 },

  // Report sheet
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#1F2D3A',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 36,
    gap: 10,
  },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: '#fff' },
  sheetWord: { fontSize: 14, color: '#95A5A6', marginBottom: 4 },
  sheetOption: {
    backgroundColor: '#34495E',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  sheetOptionText: { fontSize: 15, color: '#ECF0F1' },
  sheetError: { fontSize: 13, color: '#E74C3C' },
  sheetCancel: { fontSize: 15, color: '#95A5A6', textAlign: 'center', marginTop: 6 },
  dailyCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#34495E',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  // flex: long English lines wrap instead of pushing the mission status off screen
  dailyLine: { flex: 1, marginRight: 12, fontSize: 14, color: '#2ECC71', fontWeight: '600' },
  dailyMissions: { fontSize: 13, color: '#F1C40F', fontWeight: '600' },
  stampCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: '#34495E',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  stampText: { flex: 1, gap: 4 },
  stampTitle: { fontSize: 16, fontWeight: '800', color: '#fff' },
  stampSub: { fontSize: 13, color: '#BDC3C7' },
  stampGain: { fontSize: 13, color: '#2ECC71', fontWeight: '600' },
  hintCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#34495E',
    borderRadius: 12,
    padding: 14,
  },
  hintBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2C3E50',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintBadgeText: { fontSize: 20, fontWeight: '700', color: '#ECF0F1' },
  hintTextBox: { flex: 1, gap: 4 },
  hintTitle: { fontSize: 15, fontWeight: '700', color: '#ECF0F1' },
  hintBody: { fontSize: 13, lineHeight: 19, color: '#BDC3C7' },
  hintLink: { marginTop: 4, fontSize: 14, fontWeight: '700', color: '#5DADE2' },
});
