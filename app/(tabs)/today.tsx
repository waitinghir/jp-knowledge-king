import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from '@react-navigation/native';
import { useFocusEffect, useRouter } from 'expo-router';

import { INITIAL_PLAYER_DATA, type PlayerData } from '../../types';
import { loadPlayerData, loadWordLevel } from '../../utils/storage';
import { getLang, useStrings } from '../../utils/i18n';
import { themeName } from '../../utils/remoteData';
import FlameIcon from '../../components/FlameIcon';
import { useDaily } from '../../utils/useDaily';
import type { MissionKey } from '../../utils/progress';
import { logEvent } from '../../utils/telemetry';
import { localDate } from '../../utils/progress';

// 1.8.4: the first visit after all of today's missions are done plays a short
// celebration once (banner drops in, today's calendar day gets stamped).
const CELEBRATED_KEY = 'jp_king_today_celebrated';

export default function TodayScreen() {
  const s = useStrings();
  const router = useRouter();
  const [player, setPlayer] = useState<PlayerData>(INITIAL_PLAYER_DATA);
  useFocusEffect(useCallback(() => { loadPlayerData().then(setPlayer); }, []));
  const d = useDaily();
  const allDone = !!d && d.missions.length > 0 && d.missionsDone === d.missions.length;
  const [play, setPlay] = useState(false);
  const banner = useRef(new Animated.Value(1)).current;
  const stamp = useRef(new Animated.Value(1)).current;
  const flame = useRef(new Animated.Value(0)).current;
  // Only while the Today tab is on screen: the tab stays mounted in the
  // background, and missions finishing there must not use up today's play.
  const focused = useIsFocused();

  useEffect(() => {
    if (!allDone || !focused) return;
    const today = localDate();
    AsyncStorage.getItem(CELEBRATED_KEY).then((v) => {
      if (v === today) return;
      AsyncStorage.setItem(CELEBRATED_KEY, today).catch(() => {});
      logEvent('today_celebration');
      banner.setValue(0);
      stamp.setValue(0);
      flame.setValue(0);
      setPlay(true);
      Animated.sequence([
        Animated.timing(banner, { toValue: 1, duration: 450, delay: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(stamp, { toValue: 1, duration: 450, delay: 150, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
        Animated.sequence([0, 1, 0, 1, 0].map((v) =>
          Animated.timing(flame, { toValue: v, duration: 200, useNativeDriver: true }))),
      ]).start(() => setPlay(false));
    }).catch(() => {});
  }, [allDone, focused, banner, stamp, flame]);

  const missionLabel = (key: MissionKey, target: number) => {
    switch (key) {
      case 'theme': return s.missionThemeBattle;
      case 'kana': return s.missionKanaBattles(target);
      case 'correct': return s.missionCorrect(target);
      case 'fix': return s.missionFixMistake;
      case 'newWords': return s.missionNewWords(target);
    }
  };

  const startThemeBattle = async () => {
    const wordLevel = await loadWordLevel();
    logEvent('theme_battle_start', { level: wordLevel, theme: d?.theme.key ?? '', from: 'today' });
    router.push({ pathname: '/battle/matching', params: { wordLevel, theme: '1' } });
  };

  if (!d) return <SafeAreaView style={styles.safe} />;

  // Current month calendar: leading blanks, then 1..days
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>{s.dailyTitle}</Text>
        <Text style={styles.theme}>{s.todayTheme(themeName(d.theme, getLang()))}</Text>
        {allDone && (
          <Animated.View
            style={[
              styles.doneBanner,
              { opacity: banner, transform: [{ translateY: banner.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }] },
            ]}
          >
            <Text style={styles.doneCheck}>✓</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.doneTitle}>{s.allDoneTitle}</Text>
              <Text style={styles.doneSub}>{s.allDoneSub}</Text>
            </View>
          </Animated.View>
        )}
        <View style={styles.streakRow}>
          <Animated.View style={{ transform: [{ scale: flame.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) }] }}>
            <FlameIcon lit={d.playedToday} size={18} />
          </Animated.View>
          <Text style={styles.streak}>{s.daysPracticed(d.daysPracticed)} · {s.streakDays(d.streak)}</Text>
        </View>

        <View style={styles.card}>
          {d.missions.map((m) => (
            <View key={m.key} style={styles.missionRow}>
              <View style={[styles.check, m.done && styles.checkDone]}>
                {m.done && <Text style={styles.checkMark}>✓</Text>}
              </View>
              <Text style={[styles.missionText, m.done && styles.missionDone]}>{missionLabel(m.key, m.target)}</Text>
              {m.target > 1 && !m.done && (
                <Text style={styles.missionProgress}>{m.progress}/{m.target}</Text>
              )}
            </View>
          ))}
          <Text style={styles.note}>{s.dailyNote}</Text>
        </View>

        <Pressable
          style={({ pressed }) => [styles.startButton, pressed && { opacity: 0.85 }]}
          onPress={startThemeBattle}
        >
          <Text style={styles.startText}>{s.startThemeBattle}</Text>
        </Pressable>

        <View style={styles.card}>
          <Text style={styles.monthTitle}>{s.monthStamps(d.stampedDaysThisMonth.length)}</Text>
          <View style={styles.grid}>
            {s.weekdays.map((w, i) => (
              <Text key={i} style={styles.weekday}>{w}</Text>
            ))}
            {cells.map((day, i) => {
              const stamped = day !== null && d.stampedDaysThisMonth.includes(day);
              const today = day === now.getDate();
              const animated = today && stamped && play;
              return (
                <View key={i} style={styles.cell}>
                  {day !== null && (
                    <Animated.View
                      style={[
                        styles.dayCircle,
                        stamped && styles.dayStamped,
                        today && styles.dayToday,
                        animated && {
                          opacity: stamp,
                          transform: [{ scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [2.2, 1] }) }],
                        },
                      ]}
                    >
                      <Text style={[styles.dayText, stamped && styles.dayTextStamped]}>{day}</Text>
                    </Animated.View>
                  )}
                </View>
              );
            })}
          </View>
        </View>
        {/* Battle record: moved here from the home screen */}
        {player.gamesPlayed > 0 && (
          <View style={styles.card}>
            <Text style={styles.monthTitle}>{s.battleRecord}</Text>
            <Text style={styles.record}>
              {s.battleStats(player.gamesPlayed, Math.round((player.wins / player.gamesPlayed) * 100))}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#2C3E50' },
  container: { padding: 24, paddingTop: 40, gap: 20 },
  title: { fontSize: 24, fontWeight: '900', color: '#fff' },
  theme: { fontSize: 15, color: '#F1C40F', fontWeight: '600' },
  doneBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#27AE60', borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, marginTop: -6,
  },
  doneCheck: { fontSize: 24, fontWeight: '900', color: '#fff' },
  doneTitle: { fontSize: 16, fontWeight: '800', color: '#fff' },
  doneSub: { fontSize: 13, color: '#fff' },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -10 },
  streak: { fontSize: 14, color: '#95A5A6' },
  card: { backgroundColor: '#34495E', borderRadius: 16, padding: 18, gap: 14 },
  missionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  check: {
    width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#7F8C8D',
    alignItems: 'center', justifyContent: 'center',
  },
  checkDone: { backgroundColor: '#27AE60', borderColor: '#27AE60' },
  checkMark: { color: '#fff', fontSize: 14, fontWeight: '900' },
  missionText: { flex: 1, fontSize: 16, color: '#fff' },
  missionDone: { color: '#7F8C8D', textDecorationLine: 'line-through' },
  missionProgress: { fontSize: 14, color: '#95A5A6' },
  note: { fontSize: 12, color: '#7F8C8D' },
  startButton: { backgroundColor: '#C41E3A', borderRadius: 50, paddingVertical: 16, alignItems: 'center' },
  startText: { color: '#fff', fontSize: 18, fontWeight: '900' },
  monthTitle: { fontSize: 15, fontWeight: '600', color: '#fff' },
  record: { fontSize: 14, color: '#95A5A6' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.28%', textAlign: 'center', fontSize: 11, color: '#7F8C8D', marginBottom: 6 },
  cell: { width: '14.28%', alignItems: 'center', marginVertical: 3 },
  dayCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dayStamped: { backgroundColor: '#C41E3A' },
  dayToday: { borderWidth: 2, borderColor: '#F1C40F' },
  dayText: { fontSize: 13, color: '#95A5A6' },
  dayTextStamped: { color: '#fff', fontWeight: '700' },
});
