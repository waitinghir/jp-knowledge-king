import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_WORD_LEVEL, loadPlayerData, loadWordLevel, saveWordLevel } from '../../utils/storage';
import { onPlayerDataRestored } from '../../utils/cloudSync';
import { INITIAL_PLAYER_DATA, SCORE_PER_LEVEL } from '../../types';
import type { PlayerData, WordLevel } from '../../types';
import { getLang, useStrings } from '../../utils/i18n';
import { themeName } from '../../utils/remoteData';
import LevelPicker from '../../components/LevelPicker';
import { logEvent } from '../../utils/telemetry';
import { MaterialIcons } from '@expo/vector-icons';
import FlameIcon from '../../components/FlameIcon';
import Oni from '../../components/Oni';
import { PopButton, Stage } from '../../components/Pop';
import { useDaily } from '../../utils/useDaily';
import { BORDER, C } from '../../utils/theme';
import { Text } from '../../components/Text';

export default function HomeScreen() {
  const router = useRouter();
  const s = useStrings();
  const [player, setPlayer] = useState<PlayerData>(INITIAL_PLAYER_DATA);
  const [wordLevel, setWordLevel] = useState<WordLevel>(DEFAULT_WORD_LEVEL);
  // 1.8.5: the reminder ask moved to the first battle's result screen (app/battle/result.tsx)
  useEffect(() => {
    logEvent('home_view');
  }, []);

  const daily = useDaily();

  // Reload player data every time the screen comes into focus (e.g. after battle)
  useFocusEffect(
    useCallback(() => {
      loadPlayerData().then(setPlayer);
      loadWordLevel().then(setWordLevel);
    }, [])
  );

  // P2: if the cloud copy had more progress, show it as soon as it's restored
  useEffect(() => onPlayerDataRestored(setPlayer), []);


  // The oni bobs gently on its stage
  const bob = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const step = (toValue: number) =>
      Animated.timing(bob, { toValue, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    const anim = Animated.loop(Animated.sequence([step(1), step(0)]));
    anim.start();
    return () => anim.stop();
  }, [bob]);

  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Small phones (iPhone SE) get a smaller oni so everything still fits.
  const oni = height < 740 ? 116 : Math.min(190, height * 0.21);
  const stageW = oni * 1.55;
  const circle = oni * 1.7;
  const xp = (player.totalScore % SCORE_PER_LEVEL) / SCORE_PER_LEVEL;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.topRow}>
        <View style={styles.pill} accessible accessibilityLabel={`Lv.${player.level}`}>
          <View style={styles.lvBadge}><Text style={styles.lvText}>Lv.{player.level}</Text></View>
          <View style={styles.xpTrack}>
            <View style={[styles.xpFill, { width: `${Math.round(xp * 100)}%` }]} />
          </View>
        </View>
        <View style={styles.topRight}>
          {daily && (
            <Pressable
              style={[styles.pill, styles.daysPill]}
              onPress={() => router.push('/today')}
              accessibilityRole="button"
              accessibilityLabel={s.daysPracticed(daily.daysPracticed)}
            >
              {/* 🌱 never practised · grey flame = not yet today · orange flame = done today */}
              {daily.daysPracticed === 0
                ? <Text style={styles.sprout}>🌱</Text>
                : <FlameIcon lit={daily.playedToday} size={22} />}
              <Text style={styles.daysText}>{s.daysShort(daily.daysPracticed)}</Text>
            </Pressable>
          )}
          <Pressable
            style={[styles.pill, styles.gear]}
            onPress={() => router.push('/settings')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={s.settingsTitle}
          >
            <MaterialIcons name="settings" size={22} color={C.ink} />
          </Pressable>
        </View>
      </View>

      <Text style={styles.appName} numberOfLines={1} adjustsFontSizeToFit>{s.appName.replace('\n', ' ')}</Text>

      {/* The logo's red half circle, with the oni in front of it */}
      <View style={styles.hero}>
        <View
          style={[styles.sun, { width: circle, height: circle, borderRadius: circle / 2, left: -circle / 2, marginTop: -circle / 2 }]}
        />
        <View style={{ width: stageW, height: oni * 1.125 + stageW * 0.27, alignItems: 'center' }}>
          <View style={styles.stage}><Stage width={stageW} /></View>
          <Animated.View
            style={{ transform: [{ translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }] }}
          >
            <Oni size={oni} club sticker />
          </Animated.View>
        </View>
      </View>

      <View style={styles.bottom}>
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

        <PopButton
          label={s.startBattle}
          height={height < 740 ? 60 : 70}
          onPress={() => {
            logEvent('battle_start', { level: wordLevel, games: player.gamesPlayed, from: 'home' });
            router.push({ pathname: '/battle/matching', params: { wordLevel } });
          }}
        />

        {/* Today card: today's theme, words mastered, one segment per mission */}
        {daily && (
          <Pressable
            style={({ pressed }) => [styles.todayCard, pressed && { opacity: 0.75 }]}
            onPress={() => router.push('/today')}
            accessibilityRole="button"
          >
            <View style={styles.todayRow}>
              <Text style={styles.todayTheme} numberOfLines={1} adjustsFontSizeToFit>
                {s.themeBattle(themeName(daily.theme, getLang()))}
              </Text>
              <Text style={styles.todayMeta}>{s.wordsMastered(daily.wordsMastered)}</Text>
            </View>
            <View style={styles.todayRow}>
              {daily.missions.map((m) => (
                <View key={m.key} style={[styles.segment, m.done && styles.segmentDone]} />
              ))}
              <Text style={styles.todayMissions}>{s.missionsProgress(daily.missionsDone, daily.missions.length)} ›</Text>
            </View>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.white, paddingHorizontal: 20, paddingBottom: 14 },

  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topRight: { flexDirection: 'row', gap: 8 },
  pill: {
    height: 42, borderRadius: 21, borderWidth: BORDER, borderColor: C.ink, backgroundColor: C.white,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 3, paddingRight: 12,
  },
  lvBadge: { height: 28, borderRadius: 14, backgroundColor: C.red, justifyContent: 'center', paddingHorizontal: 10 },
  lvText: { color: C.white, fontSize: 15, fontWeight: '900' },
  xpTrack: { width: 72, height: 11, borderRadius: 6, backgroundColor: '#E3E3E8', overflow: 'hidden' },
  xpFill: { height: '100%', borderRadius: 6, backgroundColor: C.red },
  daysPill: { gap: 3, paddingLeft: 8 },
  sprout: { fontSize: 17 },
  daysText: { fontSize: 16, fontWeight: '900', color: C.ink },
  gear: { width: 42, paddingLeft: 0, paddingRight: 0, justifyContent: 'center' },

  appName: { marginTop: 12, fontSize: 46, fontWeight: '900', color: C.ink, textAlign: 'center' },

  hero: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sun: { position: 'absolute', top: '50%', marginLeft: -20, backgroundColor: C.red },
  stage: { position: 'absolute', bottom: 0 },

  bottom: { gap: 14 },
  todayCard: {
    borderWidth: BORDER, borderColor: C.ink, borderRadius: 24, backgroundColor: C.white,
    paddingVertical: 12, paddingHorizontal: 16, gap: 10,
  },
  todayRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  todayTheme: { flex: 1, fontSize: 17, fontWeight: '900', color: C.ink },
  todayMeta: { fontSize: 13, color: C.ink },
  segment: { flex: 1, height: 15, borderRadius: 8, borderWidth: 3, borderColor: C.ink, backgroundColor: C.white },
  segmentDone: { backgroundColor: C.yellow },
  todayMissions: { fontSize: 14, fontWeight: '900', color: C.ink, marginLeft: 4 },
});
