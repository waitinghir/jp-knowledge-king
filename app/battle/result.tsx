import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { playSound } from '../../utils/sound';
import { getLang, useStrings } from '../../utils/i18n';
import { useDaily } from '../../utils/useDaily';
import { logBattleAnswers, logEvent, newId, reportQuestion, type ReportReason } from '../../utils/telemetry';
import Oni from '../../components/Oni';
import { Card, OutlineText, PopButton, Rays, Stage } from '../../components/Pop';
import { BORDER, C } from '../../utils/theme';
import { SCORE_PER_LEVEL, type BattleResult, type PlayerData, type WordLevel } from '../../types';
import { Text } from '../../components/Text';

/** Red when you win, the opponent's blue when you lose, half and half for a draw. */
function getOutcomeConfig(s: ReturnType<typeof useStrings>) {
  return {
    win:  { label: s.winTitle,  color: C.yellow, sub: s.winSub,  bg: C.red,  rays: C.redLight },
    lose: { label: s.loseTitle, color: C.white,  sub: s.loseSub, bg: C.blue, rays: C.blueLight },
    draw: { label: s.drawTitle, color: C.yellow, sub: s.drawSub, bg: C.red,  rays: C.redLight },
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

  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const oni = Math.min(158, W * 0.4);
  const stageW = Math.min(W - 80, 300);
  const heroH = oni * 1.125 + stageW * 0.22;
  const againParams = { wordLevel: params.wordLevel ?? 'all' };
  const isTheme = params.theme === '1';

  const playAgain = () => {
    // 1.8.6: replays were missing from the start events (only Home / Today logged them)
    if (isTheme) {
      logEvent('theme_battle_start', { level: againParams.wordLevel, theme: today?.theme.key ?? '', from: 'rematch' });
    } else {
      logEvent('battle_start', { level: againParams.wordLevel, games: updatedPlayer?.gamesPlayed ?? 0, from: 'rematch' });
    }
    router.replace({ pathname: '/battle/matching', params: { ...againParams, theme: isTheme ? '1' : '' } });
  };

  const xp = updatedPlayer ? (updatedPlayer.totalScore % SCORE_PER_LEVEL) / SCORE_PER_LEVEL : 0;

  return (
    <View style={[styles.screen, { backgroundColor: config.bg }]}>
      <StatusBar style="light" />
      {result.outcome === 'draw' && <View style={styles.drawHalf} />}
      <Rays width={W} height={H} cx={W / 2} cy={insets.top + 200} color={result.outcome === 'draw' ? '#FFFFFF1F' : config.rays} />

      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + 8 }]}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        {/* Outcome header */}
        <Animated.View style={[styles.hero, { opacity: headerOpacity, transform: [{ scale: headerScale }] }]}>
          <OutlineText text={config.label} size={56} width={W - 40} color={config.color} outline={12} />
          <Text style={styles.outcomeSub}>{config.sub}</Text>
          <View style={{ width: W, height: heroH }}>
            {isWin && (
              <View style={[styles.moon, { width: oni * 1.3, height: oni * 1.3, borderRadius: oni, left: (W - oni * 1.3) / 2 }]} />
            )}
            <View style={{ position: 'absolute', bottom: -stageW * 0.12, left: (W - stageW) / 2 + (result.outcome === 'lose' ? W * 0.1 : 0) }}>
              <Stage width={stageW} />
            </View>
            {isWin && <Oni size={oni} mood="joy" club style={{ marginLeft: (W - oni) / 2 }} />}
            {result.outcome === 'lose' && (
              <>
                <Oni size={oni * 0.92} kind="blue" mood="joy" sticker style={{ position: 'absolute', top: oni * 0.06, left: W * 0.44 }} />
                <Oni size={oni * 0.85} mood="sad" arms="down" sticker style={{ position: 'absolute', bottom: 0, left: W * 0.08 }} />
              </>
            )}
            {result.outcome === 'draw' && (
              <>
                <Oni size={oni * 0.85} sticker style={{ position: 'absolute', top: oni * 0.14, left: W * 0.5 - oni * 0.88 }} />
                <Oni size={oni * 0.85} kind="blue" mood="calm" arms="down" sticker style={{ position: 'absolute', top: oni * 0.14, left: W * 0.5 + oni * 0.03 }} />
              </>
            )}
          </View>
        </Animated.View>

        <Animated.View style={[styles.body, { opacity: bodyOpacity }]}>

          {/* Score comparison + level progress */}
          <Card style={styles.scoreCard}>
            <View style={styles.scoreRow}>
              <View style={styles.scoreSide}>
                <Text style={styles.scoreName}>{s.you}</Text>
                <Text style={[styles.scoreNum, { color: C.red }]}>{result.playerTotalScore}</Text>
              </View>
              <Text style={styles.scoreVs}>VS</Text>
              <View style={[styles.scoreSide, styles.scoreSideRight]}>
                <Text style={[styles.scoreNum, { color: C.blue }]}>{result.aiTotalScore}</Text>
                <Text style={[styles.scoreName, styles.scoreNameShrink]} numberOfLines={1}>{result.opponent.name}</Text>
              </View>
            </View>
            <View style={styles.levelRow}>
              <Text style={styles.levelText}>Lv.{updatedPlayer?.level ?? 1}</Text>
              <View style={styles.xpTrack}>
                <View style={[styles.xpFill, { width: `${Math.round(xp * 100)}%` }]} />
              </View>
              <Text style={styles.levelText}>+{result.playerTotalScore}</Text>
            </View>
          </Card>

          {/* Daily loop: what this battle did for today's missions and mastery */}
          {daily && !daily.completedToday && (
            <View style={styles.chips}>
              {[
                [s.chipMastered, s.chipWords(daily.newlyMastered)],
                [s.chipFixed, s.chipWords(daily.fixed)],
                [s.chipMissions, `${daily.missionsAfter}/${daily.missionsTotal}`],
              ].map(([name, value], i) => (
                <View key={name} style={[styles.chip, i === 2 && { backgroundColor: C.yellow }]}>
                  <Text style={styles.chipName} numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
                  <Text style={styles.chipValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
                </View>
              ))}
            </View>
          )}

          {/* This battle completed today's missions: stamp it. After a win the
              celebration already stamped it, so here it is shown already done. */}
          {daily?.completedToday && (
            <Card style={styles.stampCard}>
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
            </Card>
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

          {/* Per-question breakdown */}
          <Card style={styles.details}>
            <Text style={styles.sectionTitle}>{s.questionDetails}</Text>
            {result.questions.map((q, i) => {
              const pa = result.playerAnswers[i];
              const aa = result.aiAnswers[i];
              const side = (name: string, a: typeof pa) => (
                <View style={styles.side}>
                  <MaterialIcons name={a?.isCorrect ? 'check' : 'close'} size={17} color={a?.isCorrect ? C.greenText : C.ink} />
                  <Text style={[styles.sideText, a?.isCorrect && { color: C.greenText }]} numberOfLines={1}>
                    {name} {!a || a.selectedIndex === null ? s.timeout : s.seconds(a.timeUsed.toFixed(1))}
                  </Text>
                </View>
              );
              return (
                <View key={q.word.id} style={styles.questionRow}>
                  {/* Textbook style: kana (furigana) above the kanji; kana-only words just once */}
                  <View style={styles.word}>
                    {q.word.kanji !== q.word.kana && (
                      <Text style={styles.furigana} numberOfLines={1} adjustsFontSizeToFit>{q.word.kana}</Text>
                    )}
                    <Text style={styles.kanji} numberOfLines={1} adjustsFontSizeToFit>{q.word.kanji}</Text>
                  </View>
                  <View style={styles.meaningBox}>
                    <Text style={styles.meaning}>{lang === 'en' ? q.word.meaning_en : q.word.meaning_zh}</Text>
                    <View style={styles.sides}>
                      {side(s.you, pa)}
                      {side(result.opponent.name, aa)}
                    </View>
                    {pa && !pa.isCorrect && pa.selectedIndex !== null && (
                      <Text style={styles.picked}>{s.youChose(q.options[pa.selectedIndex])}</Text>
                    )}
                  </View>
                  <Pressable
                    onPress={() => openReport(i)}
                    hitSlop={10}
                    disabled={!!reported[i]}
                    accessibilityRole="button"
                    accessibilityLabel={s.reportA11y}
                  >
                    {reported[i]
                      ? <MaterialIcons name="check" size={20} color={C.greenText} />
                      : <Text style={styles.reportFlag}>🚩</Text>}
                  </Pressable>
                </View>
              );
            })}
          </Card>
        </Animated.View>
      </ScrollView>

      {/* Action buttons. A theme battle is a daily mission, so it leads back
          to Today; a normal battle offers another round. */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <PopButton
          style={styles.footerMain}
          label={isTheme ? s.backToToday : s.playAgain}
          color={C.yellow}
          textColor={C.ink}
          edge={C.yellowDark}
          height={60}
          fontSize={24}
          onPress={isTheme ? () => router.replace('/today') : playAgain}
        />
        <Pressable
          style={({ pressed }) => [styles.footerSide, pressed && styles.btnPressed]}
          onPress={isTheme ? playAgain : () => router.replace('/')}
          accessibilityRole="button"
        >
          <Text style={styles.footerSideText} numberOfLines={1} adjustsFontSizeToFit>
            {isTheme ? s.playAgain : s.goHome}
          </Text>
        </Pressable>
      </View>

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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  drawHalf: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '50%', backgroundColor: C.blue },
  container: { paddingBottom: 24 },

  hero: { alignItems: 'center' },
  outcomeSub: { fontSize: 16, fontWeight: '900', color: C.white, textAlign: 'center', marginTop: 2, marginBottom: 12, paddingHorizontal: 20 },
  moon: { position: 'absolute', top: -6, backgroundColor: C.white },

  body: { paddingHorizontal: 20, gap: 12 },

  // Score comparison
  scoreCard: { paddingVertical: 12, gap: 8 },
  scoreRow: { flexDirection: 'row', alignItems: 'center' },
  scoreSide: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  scoreSideRight: { justifyContent: 'flex-end' },
  scoreName: { fontSize: 15, fontWeight: '700', color: C.ink },
  scoreNameShrink: { flexShrink: 1 },
  scoreNum: { fontSize: 38, fontWeight: '900' },
  scoreVs: { fontSize: 18, fontWeight: '900', color: C.ink, paddingHorizontal: 8 },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  levelText: { fontSize: 15, fontWeight: '900', color: C.ink },
  xpTrack: { flex: 1, height: 17, borderRadius: 9, borderWidth: 3, borderColor: C.ink, overflow: 'hidden' },
  xpFill: { height: '100%', backgroundColor: C.yellow },

  // What this battle did for today
  chips: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1, alignItems: 'center', backgroundColor: C.white, borderWidth: BORDER, borderColor: C.ink,
    borderRadius: 18, paddingVertical: 5, paddingHorizontal: 6,
  },
  chipName: { fontSize: 13, fontWeight: '700', color: C.ink },
  chipValue: { fontSize: 19, fontWeight: '900', color: C.ink },
  stampCard: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12 },
  stampText: { flex: 1, gap: 3 },
  stampTitle: { fontSize: 16, fontWeight: '900', color: C.ink },
  stampSub: { fontSize: 13, color: C.ink },
  stampGain: { fontSize: 13, fontWeight: '700', color: C.greenText },

  // Hiragana invite
  hintCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14,
    backgroundColor: '#E8F0FF', borderWidth: BORDER, borderColor: C.ink, borderRadius: 24,
  },
  hintBadge: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.white, borderWidth: 3, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  hintBadgeText: { fontSize: 18, fontWeight: '900', color: C.ink },
  hintTextBox: { flex: 1, gap: 4 },
  hintTitle: { fontSize: 15, fontWeight: '900', color: C.ink },
  hintBody: { fontSize: 13, lineHeight: 19, color: C.ink },
  hintLink: { marginTop: 4, fontSize: 15, fontWeight: '900', color: C.blue },

  // Per-question
  details: { gap: 0, paddingVertical: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '900', color: C.ink, marginBottom: 6 },
  questionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, borderTopWidth: 3, borderTopColor: C.line },
  word: { width: 84, alignItems: 'center' },
  furigana: { fontSize: 12, color: C.ink },
  kanji: { fontSize: 23, fontWeight: '900', color: C.ink },
  meaningBox: { flex: 1, gap: 2 },
  meaning: { fontSize: 16, fontWeight: '900', color: C.ink },
  sides: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sideText: { fontSize: 13, fontWeight: '700', color: C.ink },
  picked: { fontSize: 13, color: C.mute },
  reportFlag: { fontSize: 15, opacity: 0.7 },

  // Buttons
  footer: {
    flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.ink,
    paddingTop: 14, paddingHorizontal: 20,
  },
  footerMain: { flex: 1 },
  footerSide: {
    width: 104, height: 64, borderRadius: 22, borderWidth: BORDER, borderColor: C.white,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
  },
  footerSideText: { fontSize: 17, fontWeight: '900', color: C.white },
  btnPressed: { opacity: 0.7 },

  // Report sheet
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.white, borderWidth: BORDER, borderBottomWidth: 0, borderColor: C.ink,
    borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, gap: 10,
  },
  sheetTitle: { fontSize: 18, fontWeight: '900', color: C.ink },
  sheetWord: { fontSize: 15, color: C.mute, marginBottom: 4 },
  sheetOption: { borderWidth: 3, borderColor: C.ink, borderRadius: 16, paddingVertical: 13, paddingHorizontal: 16 },
  sheetOptionText: { fontSize: 16, fontWeight: '700', color: C.ink },
  sheetError: { fontSize: 13, fontWeight: '700', color: C.red },
  sheetCancel: { fontSize: 15, fontWeight: '700', color: C.mute, textAlign: 'center', marginTop: 6 },
});
