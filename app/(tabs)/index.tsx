import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { DEFAULT_WORD_LEVEL, loadPlayerData, loadWordLevel, saveWordLevel } from '../../utils/storage';
import { onPlayerDataRestored } from '../../utils/cloudSync';
import { INITIAL_PLAYER_DATA } from '../../types';
import type { PlayerData, WordLevel } from '../../types';
import { getLang, useStrings } from '../../utils/i18n';
import { themeName } from '../../utils/remoteData';
import LevelPicker from '../../components/LevelPicker';
import { logEvent } from '../../utils/telemetry';
import FlameIcon from '../../components/FlameIcon';
import ExamAskCard from '../../components/ExamAskCard';
import MockEntry from '../../components/MockEntry';
import { loadExamGoal, mockLevelFor, saveExamGoal, shouldAskOnOpen, type ExamGoal } from '../../utils/examGoal';
import { useDaily } from '../../utils/useDaily';

export default function HomeScreen() {
  const router = useRouter();
  const s = useStrings();
  const [player, setPlayer] = useState<PlayerData>(INITIAL_PLAYER_DATA);
  const [wordLevel, setWordLevel] = useState<WordLevel>(DEFAULT_WORD_LEVEL);
  // 1.8.5: the reminder ask moved to the first battle's result screen (app/battle/result.tsx)
  // 1.8.6: a brand-new player answers the JLPT question (app/welcome.tsx) before seeing this screen
  const [ready, setReady] = useState(false);
  // undefined = not loaded yet, null = never answered
  const [goal, setGoal] = useState<ExamGoal | null | undefined>(undefined);
  useEffect(() => {
    logEvent('home_view');
    shouldAskOnOpen().then((ask) => (ask ? router.replace('/welcome') : setReady(true)));
  }, []);

  const daily = useDaily();

  // Three segments = today's three missions; label reads "任務 1/3 ›"
  const missionDots = daily && (
    <View style={styles.dotsRow}>
      {daily.missions.map((m, i) => (
        <View key={i} style={[styles.segment, m.done && styles.segmentDone]} />
      ))}
      <Text style={styles.dotsLabel}>{s.missionsProgress(daily.missionsDone, daily.missions.length)} ›</Text>
    </View>
  );

  // Reload player data every time the screen comes into focus (e.g. after battle)
  useFocusEffect(
    useCallback(() => {
      loadPlayerData().then(setPlayer);
      loadWordLevel().then(setWordLevel);
      loadExamGoal().then(setGoal);
    }, [])
  );

  // P2: if the cloud copy had more progress, show it as soon as it's restored
  useEffect(() => onPlayerDataRestored(setPlayer), []);


  // Pulsing animation for the start button
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.04,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  // One slot below the today card: first the JLPT question, then the mock exam.
  const played = player.gamesPlayed > 0;
  const mockLevel = goal === undefined || !played ? null : mockLevelFor(goal, wordLevel);
  const asking = goal === null && played;
  const compact = useWindowDimensions().height < 800 && (asking || !!mockLevel);

  if (!ready) return <View style={styles.safe} />;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={[styles.container, (asking || !!mockLevel) && styles.containerTight, compact && styles.containerCompact]}>

        {/* Header */}
        <View style={styles.header}>
          {!compact && <Text style={styles.flag}>🇯🇵</Text>}
          <Text style={styles.appName}>{s.appName}</Text>
          <Text style={styles.tagline}>{s.appTagline}</Text>
        </View>

        {/* Today card: days, today's theme and missions (1.8.0 mock data) */}
        {daily && (
          <Pressable style={styles.todayCard} onPress={() => router.push('/today')}>
            <View style={styles.todayLeft}>
              {/* 🌱 never practised · grey flame = not yet today · orange flame = done today */}
              {daily.daysPracticed === 0
                ? <Text style={styles.todayFlame}>🌱</Text>
                : <FlameIcon lit={daily.playedToday} />}
              <Text style={styles.todayDays}>{daily.daysPracticed}</Text>
              <Text style={styles.todayDaysLabel}>{s.statDays}</Text>
            </View>
            <View style={styles.todayRight}>
              <Text style={styles.todayTheme}>{s.themeBattle(themeName(daily.theme, getLang()))} ›</Text>
              {missionDots}
              <Text style={styles.todayMeta}>
                Lv.{player.level} · {s.wordsMastered(daily.wordsMastered)}
              </Text>
            </View>
          </Pressable>
        )}

        {asking && (
          <ExamAskCard
            s={s}
            onAnswer={(g) => {
              logEvent('exam_answer', { goal: g, where: 'home' });
              saveExamGoal(g);
              setGoal(g);
            }}
          />
        )}
        {mockLevel && <MockEntry level={mockLevel} where="home" s={s} />}

        {/* Level picker: swipe along あ → ア → N5 … N2 → 生活 → 全部 */}
        <LevelPicker
          value={wordLevel}
          onChange={(lv) => {
            setWordLevel(lv);
            saveWordLevel(lv);
            logEvent('level_change', { level: lv });
          }}
          s={s}
        />

        {/* Start button */}
        <Animated.View style={{ transform: [{ scale: pulse }] }}>
          <Pressable
            style={({ pressed }) => [
              styles.startButton,
              pressed && styles.startButtonPressed,
            ]}
            onPress={() => {
              logEvent('battle_start', { level: wordLevel, games: player.gamesPlayed, from: 'home' });
              router.push({ pathname: '/battle/matching', params: { wordLevel } });
            }}
          >
            <Text style={styles.startButtonText}>{s.startBattle}</Text>
          </Pressable>
        </Animated.View>
      </View>

      {/* Settings (feedback moved in there) */}
      <Pressable style={styles.gear} onPress={() => router.push('/settings')} hitSlop={12}>
        <Text style={styles.gearText}>⚙︎</Text>
      </Pressable>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#2C3E50',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 32,
  },
  // with the JLPT card or mock exam entry on screen; compact = small phones
  containerTight: { gap: 22 },
  containerCompact: { gap: 14 },

  // Header
  header: { alignItems: 'center', gap: 6 },
  flag: { fontSize: 56 },
  appName: {
    fontSize: 36,
    fontWeight: '900',
    color: '#fff',
    letterSpacing: 2,
    textAlign: 'center',
  },
  tagline: { fontSize: 14, color: '#95A5A6' },

  // Stats card
  card: {
    width: '100%',
    backgroundColor: '#34495E',
    borderRadius: 16,
    padding: 20,
    gap: 14,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  stat: { alignItems: 'center', gap: 4 },
  statLabel: { fontSize: 12, color: '#95A5A6' },
  statValue: { fontSize: 26, fontWeight: 'bold', color: '#fff' },
  statDivider: { width: 1, height: 36, backgroundColor: '#4A6278' },

  // Progress bar
  progressBg: {
    height: 8,
    backgroundColor: '#4A6278',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#C41E3A',
    borderRadius: 4,
  },
  progressLabel: { fontSize: 11, color: '#7F8C8D', textAlign: 'center' },


  // Start button
  startButton: {
    backgroundColor: '#C41E3A',
    paddingHorizontal: 52,
    paddingVertical: 20,
    borderRadius: 50,
    elevation: 6,
    shadowColor: '#C41E3A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  startButtonPressed: { opacity: 0.85 },
  startButtonText: {
    fontSize: 24,
    fontWeight: '900',
    color: '#fff',
    letterSpacing: 1,
  },

  // Footer
  footer: { fontSize: 13, color: '#7F8C8D' },

  // Today's progress (mock variants)
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  segment: { width: 28, height: 6, borderRadius: 3, backgroundColor: '#4A6278' },
  segmentDone: { backgroundColor: '#F1C40F' },
  dotsLabel: { fontSize: 12, color: '#95A5A6', marginLeft: 6 },
  todayCard: {
    width: '100%',
    flexDirection: 'row',
    backgroundColor: '#34495E',
    borderRadius: 16,
    padding: 20,
    gap: 20,
    alignItems: 'center',
  },
  todayLeft: { alignItems: 'center', width: 72 },
  todayFlame: { fontSize: 28 },
  todayDays: { fontSize: 30, fontWeight: '900', color: '#fff' },
  todayDaysLabel: { fontSize: 11, color: '#95A5A6' },
  todayRight: { flex: 1, gap: 10 },
  todayTheme: { fontSize: 15, fontWeight: '700', color: '#F1C40F' },
  todayMeta: { fontSize: 12, color: '#95A5A6' },

  // Settings
  gear: { position: 'absolute', top: 60, right: 24 },
  gearText: { fontSize: 26, color: '#95A5A6' },
});
