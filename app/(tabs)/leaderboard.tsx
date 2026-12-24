import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { loadPlayerData } from '../../utils/storage';
import { getWeekId, getOrCreateLeaderboardState, buildLeaderboard } from '../../utils/leaderboard';
import { useStrings } from '../../utils/i18n';
import { BORDER, C } from '../../utils/theme';
import Oni from '../../components/Oni';
import type { LeaderboardEntry } from '../../types';
import { Text } from '../../components/Text';

const MEDAL = ['🥇', '🥈', '🥉'];

export default function LeaderboardScreen() {
  const s = useStrings();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasPlayed, setHasPlayed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      async function load() {
        setLoading(true);
        const player = await loadPlayerData();
        const weekId = getWeekId();

        // New week detection: weeklyScore resets
        const isThisWeek = player.currentWeekId === weekId;
        const weeklyScore = isThisWeek ? player.weeklyScore : 0;

        if (weeklyScore === 0) {
          if (!cancelled) { setHasPlayed(false); setLoading(false); }
          return;
        }

        const state = await getOrCreateLeaderboardState(weekId, weeklyScore);
        const ranked = buildLeaderboard(state, weeklyScore, s.leaderboardMe);
        if (!cancelled) {
          setEntries(ranked);
          setHasPlayed(true);
          setLoading(false);
        }
      }

      load();
      return () => { cancelled = true; };
    }, [])
  );

  // ── Render ────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={C.red} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  if (!hasPlayed) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.title}>{s.leaderboardTitle}</Text>
          <Text style={styles.subtitle}>{s.leaderboardSubtitle}</Text>
        </View>
        <View style={styles.center}>
          <Oni size={150} mood="think" arms="hip" />
          <Text style={styles.calcTitle}>{s.leaderboardCalculating}</Text>
          <Text style={styles.calcHint}>{s.leaderboardCalculatingHint}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>{s.leaderboardTitle}</Text>
        <Text style={styles.subtitle}>{s.leaderboardSubtitle}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body} bounces={false}>

        {/* Podium */}
        <View style={styles.podium}>
          {/* rank 2 */}
          <View style={[styles.podiumItem, styles.p2]}>
            <View style={[styles.podiumAvatar, { backgroundColor: top3[1]?.avatarColor }]}>
              <Text style={styles.podiumAvatarText}>{top3[1]?.name[0]}</Text>
            </View>
            <Text style={styles.podiumName} numberOfLines={1}>{top3[1]?.name}</Text>
            <Text style={styles.podiumScore}>{top3[1]?.score}</Text>
            <View style={[styles.podiumBlock, styles.podiumBlock2]}>
              <Text style={styles.podiumMedal}>🥈</Text>
            </View>
          </View>

          {/* rank 1 */}
          <View style={[styles.podiumItem, styles.p1]}>
            <Text style={styles.crown}>👑</Text>
            <View style={[styles.podiumAvatar, styles.podiumAvatarLarge, { backgroundColor: top3[0]?.avatarColor }]}>
              <Text style={[styles.podiumAvatarText, styles.podiumAvatarTextLarge]}>{top3[0]?.name[0]}</Text>
            </View>
            <Text style={[styles.podiumName, styles.podiumNameLarge]} numberOfLines={1}>{top3[0]?.name}</Text>
            <Text style={[styles.podiumScore, styles.podiumScoreLarge]}>{top3[0]?.score}</Text>
            <View style={[styles.podiumBlock, styles.podiumBlock1]}>
              <Text style={styles.podiumMedal}>🥇</Text>
            </View>
          </View>

          {/* rank 3 */}
          <View style={[styles.podiumItem, styles.p3]}>
            <View style={[styles.podiumAvatar, { backgroundColor: top3[2]?.avatarColor }]}>
              <Text style={styles.podiumAvatarText}>{top3[2]?.name[0]}</Text>
            </View>
            <Text style={styles.podiumName} numberOfLines={1}>{top3[2]?.name}</Text>
            <Text style={styles.podiumScore}>{top3[2]?.score}</Text>
            <View style={[styles.podiumBlock, styles.podiumBlock3]}>
              <Text style={styles.podiumMedal}>🥉</Text>
            </View>
          </View>
        </View>

        {/* Ranks 4–10 */}
        <View style={styles.list}>
          {rest.map((entry, i) => (
            <View
              key={entry.id}
              style={[styles.row, entry.isPlayer && styles.rowPlayer]}
            >
              <Text style={[styles.rank, entry.isPlayer && styles.rankPlayer]}>
                {i + 4}
              </Text>
              <View style={[styles.avatar, { backgroundColor: entry.avatarColor }]}>
                <Text style={styles.avatarText}>{entry.name[0]}</Text>
              </View>
              <Text style={[styles.name, entry.isPlayer && styles.namePlayer]} numberOfLines={1}>
                {entry.name}
                {entry.isPlayer && <Text style={styles.meBadge}> ME</Text>}
              </Text>
              <Text style={[styles.score, entry.isPlayer && styles.scorePlayer]}>
                {entry.score}
              </Text>
            </View>
          ))}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.white },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },

  // Header
  header: { alignItems: 'center', paddingTop: 12, paddingBottom: 8, gap: 2 },
  title: { fontSize: 30, fontWeight: '900', color: C.ink },
  subtitle: { fontSize: 14, color: C.mute },

  // Calculating state
  calcTitle: { fontSize: 22, fontWeight: '900', color: C.ink, marginTop: 8 },
  calcHint: { fontSize: 15, color: C.mute, textAlign: 'center', lineHeight: 22 },

  // Podium
  podium: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', paddingTop: 8, gap: 8 },
  podiumItem: { alignItems: 'center', flex: 1, gap: 4 },
  p1: { marginBottom: 0 },
  p2: { marginBottom: 0 },
  p3: { marginBottom: 0 },
  crown: { fontSize: 24 },
  podiumAvatar: {
    width: 50, height: 50, borderRadius: 25, borderWidth: BORDER, borderColor: C.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  podiumAvatarLarge: { width: 66, height: 66, borderRadius: 33 },
  podiumAvatarText: { fontSize: 18, fontWeight: '900', color: C.white },
  podiumAvatarTextLarge: { fontSize: 25 },
  podiumName: { fontSize: 13, fontWeight: '700', color: C.ink, textAlign: 'center' },
  podiumNameLarge: { fontSize: 15, fontWeight: '900' },
  podiumScore: { fontSize: 15, fontWeight: '900', color: C.ink },
  podiumScoreLarge: { fontSize: 19 },
  podiumBlock: {
    width: '100%', borderWidth: BORDER, borderColor: C.ink, borderTopLeftRadius: 16, borderTopRightRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  podiumBlock1: { height: 74, backgroundColor: C.yellow },
  podiumBlock2: { height: 56, backgroundColor: '#D9DCE3' },
  podiumBlock3: { height: 44, backgroundColor: '#E9A66B' },
  podiumMedal: { fontSize: 24 },

  // List
  body: { paddingHorizontal: 20, paddingBottom: 24, gap: 16 },
  list: { gap: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.white,
    borderWidth: 3, borderColor: C.ink, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 14,
  },
  rowPlayer: { backgroundColor: C.red },
  rank: { fontSize: 15, fontWeight: '900', color: C.ink, width: 22, textAlign: 'center' },
  rankPlayer: { color: C.white },
  avatar: {
    width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: C.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 13, fontWeight: '900', color: C.white },
  name: { flex: 1, fontSize: 16, fontWeight: '700', color: C.ink },
  namePlayer: { fontWeight: '900', color: C.white },
  meBadge: { fontSize: 11, color: C.yellow, fontWeight: '900' },
  score: { fontSize: 17, fontWeight: '900', color: C.ink },
  scorePlayer: { color: C.white },
});
