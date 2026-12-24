import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { generateOpponent, adaptiveDifficulty } from '../../utils/ai-opponent';
import { loadPlayerData } from '../../utils/storage';
import { themeBattleLevel } from '../../utils/progress';
import { useStrings } from '../../utils/i18n';
import Oni from '../../components/Oni';
import { OutlineText, Rays } from '../../components/Pop';
import { C } from '../../utils/theme';
import type { AIOpponent, WordLevel } from '../../types';
import { Text } from '../../components/Text';

// Phases: searching → found → (navigate)
type Phase = 'searching' | 'found';

const DOTS = ['', '.', '..', '...'];

export default function MatchingScreen() {
  const router = useRouter();
  const s = useStrings();
  const { wordLevel = 'all', theme = '' } = useLocalSearchParams<{ wordLevel: WordLevel; theme?: string }>();
  const [phase, setPhase] = useState<Phase>('searching');
  const [playerLevel, setPlayerLevel] = useState<number | null>(null);
  const [opponent, setOpponent] = useState<AIOpponent | null>(null);
  const [dotIdx, setDotIdx] = useState(0);

  // Opponent entrance
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.6)).current;

  // The silhouette on the opponent's side hops while we search
  const hop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const step = (toValue: number) =>
      Animated.timing(hop, { toValue, duration: 300, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const anim = Animated.loop(Animated.sequence([step(1), step(0)]));
    anim.start();
    return () => anim.stop();
  }, [hop]);

  // Animate dots
  useEffect(() => {
    const timer = setInterval(() => {
      setDotIdx((i) => (i + 1) % DOTS.length);
    }, 400);
    return () => clearInterval(timer);
  }, []);

  // Matching logic: 1.2s searching → show opponent → 1.2s → navigate
  useEffect(() => {
    let cancelled = false;

    async function runMatch() {
      const playerData = await loadPlayerData();
      setPlayerLevel(playerData.level);
      // A theme battle is always vocabulary: when the picker rests on kana, use the
      // level actually played most (1.8.2). Play, result and stats all get this level.
      const level = theme === '1' ? await themeBattleLevel(wordLevel) : wordLevel;
      const opp = generateOpponent(playerData.level);
      const difficulty = adaptiveDifficulty(playerData.recentOutcomes ?? [], playerData.gamesPlayed);

      // Wait 1.2s to simulate "searching"
      await new Promise((r) => setTimeout(r, 1200));
      if (cancelled) return;

      setOpponent(opp);
      setPhase('found');

      // Fade-in animation for opponent card
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }),
      ]).start();

      // Wait 1.3s on "found" screen, then navigate
      await new Promise((r) => setTimeout(r, 1300));
      if (cancelled) return;

      router.replace({
        pathname: '/battle/play',
        params: {
          opponentName: opp.name,
          opponentLevel: String(opp.level),
          opponentColor: opp.avatarColor,
          difficulty: String(difficulty),
          games: String(playerData.gamesPlayed),
          wordLevel: level,
          theme,
        },
      });
    }

    runMatch();
    return () => { cancelled = true; };
  }, []);

  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const found = phase === 'found' && opponent !== null;
  const oni = Math.min(W * 0.52, H * 0.25);
  const leftY = H * 0.59; // the dividing line runs from here on the left edge…
  const rightY = H * 0.41; // …to here on the right edge
  const vs = 96;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <Rays width={W} height={H} cx={W * 0.33} cy={H * 0.34} color={C.redLight} />
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Path d={`M0 ${leftY}L${W} ${rightY}V${H}H0z`} fill={C.blue} />
        <Path d={`M0 ${leftY}L${W} ${rightY}`} stroke={C.ink} strokeWidth={12} />
      </Svg>

      <View style={[styles.title, { top: insets.top + 14 }]}>
        <OutlineText
          text={found ? s.foundLabel : s.searching(DOTS[dotIdx])}
          size={found ? 42 : 32}
          width={W - 32}
          color={C.yellow}
          align="middle"
        />
      </View>

      <Oni size={oni} club sticker style={{ position: 'absolute', left: W * 0.07, top: H * 0.41 - oni * 1.0 }} />
      <View style={[styles.who, styles.whoRight, { top: H * 0.25 }]}>
        <Text style={styles.name}>{s.you}</Text>
        {playerLevel !== null && <Text style={styles.level}>Lv.{playerLevel}</Text>}
      </View>

      {found ? (
        <>
          <Animated.View
            style={{
              position: 'absolute', right: W * 0.08, top: H * 0.565,
              opacity: fadeAnim, transform: [{ scale: scaleAnim }],
            }}
          >
            <Oni size={oni} kind="blue" mood="calm" arms="down" sticker />
          </Animated.View>
          <Animated.View style={[styles.who, { top: H * 0.68, left: 24, width: W * 0.36, opacity: fadeAnim }]}>
            <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit>{opponent.name}</Text>
            <Text style={styles.level}>Lv.{opponent.level}</Text>
          </Animated.View>
          <Animated.View
            style={[styles.vs, { width: vs, height: vs, borderRadius: vs / 2, left: (W - vs) / 2, top: (H - vs) / 2, transform: [{ scale: scaleAnim }] }]}
          >
            <Text style={styles.vsText}>VS</Text>
          </Animated.View>
        </>
      ) : (
        <Animated.View
          style={{
            position: 'absolute', right: W * 0.08, top: H * 0.565,
            transform: [{ translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }],
          }}
        >
          <Oni size={oni} kind="blue" arms="down" silhouette="#153E85" />
          <Text style={[styles.question, { top: oni * 0.32, fontSize: oni * 0.4 }]}>?</Text>
        </Animated.View>
      )}

      <Text style={[styles.footer, { bottom: insets.bottom + 24 }]}>{found ? s.readyLabel : s.matchingWait}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.red, overflow: 'hidden' },
  title: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  who: { position: 'absolute' },
  whoRight: { right: 24, alignItems: 'flex-end' },
  name: { fontSize: 26, fontWeight: '900', color: C.white },
  level: { fontSize: 20, fontWeight: '900', color: C.white },
  vs: {
    position: 'absolute', backgroundColor: C.yellow, borderWidth: 7, borderColor: C.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  vsText: { fontSize: 38, fontWeight: '900', color: C.ink },
  question: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontWeight: '900', color: C.white },
  footer: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 20, fontWeight: '900', color: C.white },
});
