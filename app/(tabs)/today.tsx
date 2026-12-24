import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, SafeAreaView, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from '@react-navigation/native';
import { useFocusEffect, useRouter } from 'expo-router';

import { INITIAL_PLAYER_DATA, type PlayerData } from '../../types';
import { loadPlayerData, loadWordLevel } from '../../utils/storage';
import { getLang, useStrings } from '../../utils/i18n';
import { themeName } from '../../utils/remoteData';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Oni from '../../components/Oni';
import { PopButton } from '../../components/Pop';
import { BORDER, C } from '../../utils/theme';
import FlameIcon from '../../components/FlameIcon';
import { useDaily } from '../../utils/useDaily';
import type { MissionKey } from '../../utils/progress';
import { logEvent } from '../../utils/telemetry';
import { localDate } from '../../utils/progress';
import { Text } from '../../components/Text';

// 1.8.4: the first visit after all of today's missions are done plays a short
// celebration once (banner drops in, today's calendar day gets stamped).
const CELEBRATED_KEY = 'jp_king_today_celebrated';

export default function TodayScreen() {
  const s = useStrings();
  const insets = useSafeAreaInsets();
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

  if (!d) return <View style={styles.safe} />;

  // Current month calendar: leading blanks, then 1..days
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];

  return (
    <View style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.container, { paddingTop: insets.top + 12 }]}>
        <View style={[styles.sun, { top: insets.top - 120 }]} />
        <Oni size={104} mood={allDone ? 'joy' : 'win'} club sticker style={[styles.oni, { top: insets.top + 10 }]} />
        <View style={styles.head}>
          <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{s.dailyTitle}</Text>
          <Text style={styles.theme}>{s.todayTheme(themeName(d.theme, getLang()))}</Text>
        </View>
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
          <Text style={styles.streak} numberOfLines={1} adjustsFontSizeToFit>{s.daysPracticed(d.daysPracticed)} · {s.streakDays(d.streak)}</Text>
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

        <PopButton label={s.startThemeBattle} height={62} fontSize={24} onPress={startThemeBattle} />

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
                        today && styles.dayToday,
                        stamped && styles.dayStamped,
                        animated && {
                          opacity: stamp,
                          transform: [{ scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [2.2, 1] }) }],
                        },
                      ]}
                    >
                      <Text style={[styles.dayText, today && styles.dayTextToday, stamped && styles.dayTextStamped]}>{day}</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.white },
  container: { padding: 20, gap: 16 },
  // The logo's red circle, in the top right corner behind the oni
  sun: { position: 'absolute', right: -130, width: 290, height: 290, borderRadius: 145, backgroundColor: C.red },
  oni: { position: 'absolute', right: 26 },
  head: { marginRight: 146, gap: 4 },
  title: { fontSize: 34, fontWeight: '900', color: C.ink },
  theme: { fontSize: 16, fontWeight: '900', color: C.ink },
  doneBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20,
    backgroundColor: C.green, borderWidth: BORDER, borderColor: C.ink, borderRadius: 24, paddingVertical: 12, paddingHorizontal: 16,
  },
  doneCheck: { fontSize: 24, fontWeight: '900', color: C.ink },
  doneTitle: { fontSize: 16, fontWeight: '900', color: C.ink },
  doneSub: { fontSize: 13, color: C.ink },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -8, marginRight: 146 },
  streak: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: C.ink },
  card: { backgroundColor: C.white, borderWidth: BORDER, borderColor: C.ink, borderRadius: 24, padding: 16, gap: 12 },
  missionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  check: {
    width: 28, height: 28, borderRadius: 14, borderWidth: BORDER, borderColor: C.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  checkDone: { backgroundColor: C.yellow },
  checkMark: { color: C.ink, fontSize: 14, fontWeight: '900' },
  missionText: { flex: 1, fontSize: 16, fontWeight: '900', color: C.ink },
  missionDone: { color: C.mute, textDecorationLine: 'line-through' },
  missionProgress: { fontSize: 16, fontWeight: '900', color: C.ink },
  note: { fontSize: 13, color: C.mute },
  monthTitle: { fontSize: 17, fontWeight: '900', color: C.ink },
  record: { fontSize: 15, color: C.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.28%', textAlign: 'center', fontSize: 12, color: C.mute, marginBottom: 6 },
  cell: { width: '14.28%', alignItems: 'center', marginVertical: 2 },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayToday: { borderWidth: BORDER, borderColor: C.ink, backgroundColor: C.yellow },
  dayStamped: { backgroundColor: C.red },
  dayText: { fontSize: 14, color: C.mute },
  dayTextToday: { color: C.ink, fontWeight: '900' },
  dayTextStamped: { color: C.white, fontWeight: '900' },
});
