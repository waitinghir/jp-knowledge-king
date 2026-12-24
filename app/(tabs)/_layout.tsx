import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStrings } from '../../utils/i18n';
import { useDaily } from '../../utils/useDaily';
import { logEvent } from '../../utils/telemetry';
import { BORDER, C, FONT } from '../../utils/theme';
import { Text } from '../../components/Text';

// Emoji on a red pill when the tab is open
const icon = (emoji: string) => ({ focused }: { focused: boolean }) => (
  <View style={[styles.icon, focused && styles.iconOn]}>
    <Text style={styles.emoji}>{emoji}</Text>
  </View>
);

export default function TabLayout() {
  const s = useStrings();
  const daily = useDaily();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      // 1.8.2: every time a tab comes into view (tap, or a button that leads
      // there), so we can see how often each tab - the leaderboard above all -
      // is actually opened before deciding its future.
      screenListeners={({ route }) => ({
        focus: () => logEvent('tab_view', { tab: route.name }),
      })}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: C.white,
          borderTopColor: C.ink,
          borderTopWidth: BORDER,
          height: 66 + insets.bottom,
          paddingTop: 5,
        },
        tabBarActiveTintColor: C.ink,
        tabBarInactiveTintColor: C.mute,
        tabBarIconStyle: { width: 60, height: 32 },
        tabBarLabelStyle: { fontSize: 12, fontFamily: FONT.bold, marginTop: 2 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: s.homeTab,
          tabBarIcon: icon('🏠'),
        }}
      />
      <Tabs.Screen
        name="today"
        options={{
          title: s.todayTab,
          tabBarIcon: icon('🔥'),
          // missions left today
          tabBarBadge: daily ? daily.missions.length - daily.missionsDone || undefined : undefined,
          tabBarBadgeStyle: { backgroundColor: C.yellow, color: C.ink, fontSize: 11, fontFamily: FONT.black },
        }}
      />
      <Tabs.Screen
        name="leaderboard"
        options={{
          title: s.leaderboardTab,
          tabBarIcon: icon('🏆'),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  icon: { width: 60, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  iconOn: { backgroundColor: C.red },
  emoji: { fontSize: 21 },
});
