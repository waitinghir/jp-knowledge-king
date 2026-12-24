import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Timer from '../../components/Timer';
import OptionButton from '../../components/OptionButton';
import BattleStage from '../../components/BattleStage';
import { Rays } from '../../components/Pop';
import { BORDER, C } from '../../utils/theme';
import { questionsFor } from '../../utils/question';
import { composeBattle, loadComposeInput, loadThemeFor, themePool } from '../../utils/progress';
import { themeName, type Theme } from '../../utils/remoteData';
import { simulateAIAnswer } from '../../utils/ai-opponent';
import { calculateScore, determineBattleOutcome } from '../../utils/scoring';
import { loadPlayerData } from '../../utils/storage';
import { initSounds, playSound } from '../../utils/sound';
import { getLang, useStrings } from '../../utils/i18n';
import { loadWords } from '../../utils/wordBank';
import { kanaQuestionsFor, loadKana } from '../../utils/kana';
import { logEvent } from '../../utils/telemetry';

import type { Word, Question, Answer, AIOpponent, BattleResult, WordLevel } from '../../types';
import type { OptionState } from '../../components/OptionButton';
import { Text } from '../../components/Text';

const TOTAL_QUESTIONS = 5;
const QUESTION_DURATION = 10; // seconds
const FEEDBACK_DURATION = 1800; // ms to show feedback before next question

type QuestionPhase = 'answering' | 'feedback';

export default function PlayScreen() {
  const router = useRouter();
  const s = useStrings();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{
    opponentName: string;
    opponentLevel: string;
    opponentColor: string;
    difficulty: string;
    games?: string; // battles played before this one (rookie AI pacing)
    wordLevel: WordLevel;
    theme?: string; // '1' = today's theme battle
  }>();

  const opponent: AIOpponent = {
    name: params.opponentName ?? '對手',
    level: parseInt(params.opponentLevel ?? '1', 10),
    avatarColor: params.opponentColor ?? '#3498DB',
  };
  const difficulty = parseFloat(params.difficulty ?? '0.8');
  const gamesPlayed = parseInt(params.games ?? '', 10);
  const wordLevel: WordLevel = params.wordLevel ?? 'all';
  const isThemeBattle = params.theme === '1';
  const [theme, setTheme] = useState<Theme | null>(null);

  // ── State ─────────────────────────────────────────────────────────────────
  const [questions, setQuestions] = useState<Question[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [phase, setPhaseState] = useState<QuestionPhase>('answering');
  // The per-question interval callback is created once per question, so it
  // would see a stale `phase` (still 'feedback' from the previous question) and
  // skip the time-up. Keep the live value in a ref for callbacks to read.
  const phaseRef = useRef<QuestionPhase>('answering');
  const setPhase = (p: QuestionPhase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };

  const [playerAnswers, setPlayerAnswers] = useState<Answer[]>([]);
  const [aiAnswers, setAiAnswers] = useState<Answer[]>([]);

  const [playerScore, setPlayerScore] = useState(0);
  const [aiScore, setAiScore] = useState(0);

  const [optionStates, setOptionStates] = useState<OptionState[]>(['default', 'default', 'default', 'default']);
  const [aiChoiceIndex, setAiChoiceIndex] = useState<number | null>(null);

  const [playerLevel, setPlayerLevel] = useState(1);

  // ── Timer ─────────────────────────────────────────────────────────────────
  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef(0);

  // Word entrance animation
  const wordFade = useRef(new Animated.Value(0)).current;
  const wordSlide = useRef(new Animated.Value(20)).current;

  // ── Init ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    loadPlayerData().then((d) => setPlayerLevel(d.level));
    // 1.8.0: mix review / new / seen words by recent accuracy
    loadComposeInput(wordLevel).then(async ({ words: stats, recent }) => {
      if (!isThemeBattle && (wordLevel === 'hiragana' || wordLevel === 'katakana')) {
        const kana = await loadKana();
        const pool = kana.filter((e) => e.script === wordLevel);
        const picked = composeBattle(pool, (e) => e.id, stats, recent, TOTAL_QUESTIONS);
        const qs = kanaQuestionsFor(picked.map((p) => p.item), pool);
        setQuestions(qs.map((q, i) => ({ ...q, missed: picked[i].missed })));
        return;
      }
      const [words, todayTheme] = await Promise.all([loadWords(), loadThemeFor()]);
      setTheme(todayTheme);
      const pool = isThemeBattle
        ? themePool(words, todayTheme, wordLevel)
        : wordLevel === 'all' ? words : words.filter((w) => w.level === wordLevel);
      const picked = composeBattle(pool, (w) => w.id, stats, recent, TOTAL_QUESTIONS);
      const qs = questionsFor(picked.map((p) => p.item), getLang());
      setQuestions(qs.map((q, i) => ({ ...q, missed: picked[i].missed })));
    });
    initSounds();
  }, []);

  // ── 1.8.1: where do players leave a battle they don't finish? ────────────
  // Answers are only uploaded from the result screen, so a battle left half
  // way leaves no trace. Log the question number when the app goes to the
  // background (once) and when the screen closes without reaching the result.
  const qIndexRef = useRef(0);
  qIndexRef.current = qIndex;
  const finishedRef = useRef(false);
  useEffect(() => {
    const props = () => ({
      q: qIndexRef.current + 1,
      level: wordLevel,
      theme: isThemeBattle,
      games: Number.isFinite(gamesPlayed) ? gamesPlayed : -1,
    });
    let backgrounded = false;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' && !backgrounded && !finishedRef.current) {
        backgrounded = true;
        logEvent('battle_background', props());
      }
    });
    return () => {
      sub.remove();
      if (!finishedRef.current) logEvent('battle_quit', props());
    };
  }, []);

  // ── Start timer when question changes ────────────────────────────────────
  useEffect(() => {
    if (questions.length === 0) return;

    // Animate word in
    wordFade.setValue(0);
    wordSlide.setValue(20);
    Animated.parallel([
      Animated.timing(wordFade, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(wordSlide, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();

    // Reset timer
    elapsedRef.current = 0;
    setElapsed(0);
    setPhase('answering');
    setOptionStates(['default', 'default', 'default', 'default']);
    setAiChoiceIndex(null);

    timerRef.current = setInterval(() => {
      elapsedRef.current += 0.1;
      setElapsed(parseFloat(elapsedRef.current.toFixed(1)));

      if (elapsedRef.current >= QUESTION_DURATION) {
        clearInterval(timerRef.current!);
        handleTimeUp();
      }
    }, 100);

    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [qIndex, questions.length]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  const currentQuestion: Question | undefined = questions[qIndex];

  function handleAnswer(selectedIndex: number) {
    if (!currentQuestion || phaseRef.current === 'feedback') return;
    if (timerRef.current) clearInterval(timerRef.current);

    playSound('tap');
    const timeUsed = parseFloat(elapsedRef.current.toFixed(1));
    resolveQuestion(selectedIndex, timeUsed);
  }

  function handleTimeUp() {
    if (!currentQuestion || phaseRef.current === 'feedback') return;
    playSound('timeout');
    resolveQuestion(null, QUESTION_DURATION);
  }

  function resolveQuestion(selectedIndex: number | null, timeUsed: number) {
    if (!currentQuestion) return;
    setPhase('feedback');

    const isCorrect = selectedIndex === currentQuestion.correctIndex;
    const score = calculateScore(isCorrect, timeUsed, QUESTION_DURATION);

    if (selectedIndex !== null) {
      playSound(isCorrect ? 'correct' : 'incorrect');
    }

    // AI answer
    const ai = simulateAIAnswer(
      currentQuestion,
      difficulty,
      Number.isFinite(gamesPlayed) ? { playerTime: timeUsed, gamesPlayed } : undefined,
    );
    const aiOptionIndex = ai.isCorrect
      ? currentQuestion.correctIndex
      : getRandomWrongIndex(currentQuestion.correctIndex, currentQuestion.options.length);

    // Build option states
    const newStates: OptionState[] = currentQuestion.options.map((_, i) => {
      if (i === currentQuestion.correctIndex) return 'correct';
      if (i === selectedIndex && !isCorrect) return 'incorrect';
      return 'disabled';
    });
    if (selectedIndex === null) {
      // timeout: just show correct
      const timeoutStates: OptionState[] = currentQuestion.options.map((_, i) =>
        i === currentQuestion.correctIndex ? 'correct' : 'disabled'
      );
      setOptionStates(timeoutStates);
    } else {
      setOptionStates(newStates);
    }
    setAiChoiceIndex(aiOptionIndex);

    // Update scores
    const playerAns: Answer = {
      questionId: currentQuestion.word.id,
      selectedIndex,
      isCorrect,
      timeUsed,
      score,
    };
    const aiAns: Answer = {
      questionId: currentQuestion.word.id,
      selectedIndex: aiOptionIndex,
      isCorrect: ai.isCorrect,
      timeUsed: ai.timeUsed,
      score: calculateScore(ai.isCorrect, ai.timeUsed, QUESTION_DURATION),
    };

    setPlayerAnswers((prev) => [...prev, playerAns]);
    setAiAnswers((prev) => [...prev, aiAns]);
    setPlayerScore((s) => s + playerAns.score);
    setAiScore((s) => s + aiAns.score);

    // After feedback delay, advance
    setTimeout(() => {
      const nextIndex = qIndex + 1;
      if (nextIndex >= TOTAL_QUESTIONS) {
        // Navigate to result
        const allPlayerAnswers = [...playerAnswers, playerAns];
        const allAiAnswers = [...aiAnswers, aiAns];
        const finalPlayerScore = allPlayerAnswers.reduce((s, a) => s + a.score, 0);
        const finalAiScore = allAiAnswers.reduce((s, a) => s + a.score, 0);

        const result: BattleResult = {
          outcome: determineBattleOutcome(finalPlayerScore, finalAiScore),
          playerTotalScore: finalPlayerScore,
          aiTotalScore: finalAiScore,
          questions,
          playerAnswers: allPlayerAnswers,
          aiAnswers: allAiAnswers,
          opponent,
        };

        finishedRef.current = true;
        router.replace({
          pathname: '/battle/result',
          params: { result: JSON.stringify(result), wordLevel, theme: isThemeBattle ? '1' : '' },
        });
      } else {
        setQIndex(nextIndex);
      }
    }, FEEDBACK_DURATION);
  }

  function getRandomWrongIndex(correctIndex: number, length: number): number {
    const options = Array.from({ length }, (_, i) => i).filter((i) => i !== correctIndex);
    return options[Math.floor(Math.random() * options.length)];
  }

  // ── Render ────────────────────────────────────────────────────────────────
  if (!currentQuestion) {
    return (
      <View style={[styles.screen, styles.loading]}>
        <StatusBar style="light" />
        <Text style={styles.loadingText}>{s.loading}</Text>
      </View>
    );
  }

  // The answer to the current question, while it is being shown
  const shown = phase === 'feedback' && playerAnswers.length === qIndex + 1;
  const mine = shown ? playerAnswers[qIndex] : null;
  const theirs = shown ? aiAnswers[qIndex] : null;
  const option = (i: number) => (
    <OptionButton label={currentQuestion.options[i]} onPress={() => handleAnswer(i)} state={optionStates[i]} />
  );

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <Rays width={width} height={height} cx={width / 2} cy={height * 0.5} color={C.redLight} />
      <BattleStage
        playerScore={playerScore}
        playerLevel={playerLevel}
        opponentScore={aiScore}
        opponentName={opponent.name}
        hurry={elapsed >= QUESTION_DURATION / 2}
        feedback={mine && theirs ? { player: mine.isCorrect, opponent: theirs.isCorrect } : null}
      >
        <Timer
          duration={QUESTION_DURATION}
          elapsed={elapsed}
          isRunning={phase === 'answering'}
          verdict={mine ? (mine.isCorrect ? 'right' : 'wrong') : null}
        />
      </BattleStage>

      <View style={[styles.body, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {/* Japanese word */}
        <Animated.View style={[styles.wordEdge, { opacity: wordFade, transform: [{ translateY: wordSlide }] }]}>
          <View style={styles.wordCard}>
            <View
              style={styles.pips}
              accessible
              accessibilityLabel={s.questionOf(qIndex + 1, TOTAL_QUESTIONS)}
            >
              {Array.from({ length: TOTAL_QUESTIONS }, (_, i) => (
                <View
                  key={i}
                  style={[
                    styles.pip,
                    playerAnswers[i]
                      ? { backgroundColor: playerAnswers[i].isCorrect ? C.green : C.ink }
                      : i === qIndex && { backgroundColor: C.yellow },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.kana} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4}>
              {currentQuestion.word.kana}
            </Text>
            {mine ? (
              <Text style={[styles.verdict, mine.isCorrect ? styles.right : styles.wrong]} numberOfLines={1} adjustsFontSizeToFit>
                {mine.isCorrect
                  ? s.correctGain(mine.score)
                  : s.correctAnswer(currentQuestion.options[currentQuestion.correctIndex])}
              </Text>
            ) : (
              <View style={styles.tagRow}>
                {currentQuestion.missed && <Text style={styles.missedTag}>{s.lastMissed}</Text>}
                <Text style={styles.category}>
                  {isThemeBattle && theme
                    ? s.themeBattle(themeName(theme, getLang()))
                    : getLang() === 'en'
                      ? currentQuestion.word.category_en
                      : currentQuestion.word.category}
                </Text>
              </View>
            )}
          </View>
        </Animated.View>

        {/* Options 2×2 grid */}
        <View style={styles.options}>
          <View style={styles.optionRow}>{option(0)}{option(1)}</View>
          <View style={styles.optionRow}>{option(2)}{option(3)}</View>
        </View>

        {/* What the opponent picked (the line keeps its height so nothing jumps) */}
        <Text style={styles.aiChoice} numberOfLines={1} adjustsFontSizeToFit>
          {theirs && aiChoiceIndex !== null
            ? s.opponentChose(opponent.name, currentQuestion.options[aiChoiceIndex], theirs.timeUsed.toFixed(1))
            : ' '}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.red },
  loading: { alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: C.white, fontSize: 18, fontWeight: '700' },
  body: { flex: 1, paddingHorizontal: 20, paddingTop: 18, gap: 18 },

  // Word card
  wordEdge: { flex: 1, maxHeight: 230, backgroundColor: C.ink, borderRadius: 28, paddingBottom: 7 },
  wordCard: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: C.white, borderWidth: BORDER, borderColor: C.ink, borderRadius: 28, paddingHorizontal: 16,
  },
  pips: { flexDirection: 'row', gap: 6 },
  pip: { width: 22, height: 12, borderRadius: 6, borderWidth: 3, borderColor: C.ink, backgroundColor: C.white },
  kana: { fontSize: 54, fontWeight: '900', color: C.ink, textAlign: 'center' },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 28 },
  category: { fontSize: 15, fontWeight: '700', color: C.mute },
  missedTag: {
    fontSize: 13, fontWeight: '900', color: C.ink, backgroundColor: C.yellow,
    borderRadius: 10, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 3,
  },
  verdict: {
    height: 28, lineHeight: 28, fontSize: 17, fontWeight: '900',
    borderRadius: 14, overflow: 'hidden', paddingHorizontal: 16,
  },
  right: { color: C.ink, backgroundColor: C.green },
  wrong: { color: C.white, backgroundColor: C.ink },

  // Options
  options: { flex: 1.25, maxHeight: 300, gap: 14 },
  optionRow: { flex: 1, flexDirection: 'row', gap: 14 },
  aiChoice: { fontSize: 14, fontWeight: '700', color: C.white, textAlign: 'center', marginTop: -6 },
});
