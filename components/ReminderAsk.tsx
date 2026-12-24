import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';

import { BORDER, C } from '../utils/theme';
import type { Strings } from '../utils/i18n';
import { formatTime } from '../utils/reminders';
import { Text } from './Text';

/** 'noon' / 'night' presets, a picked time as "HH:MM", or 'later'. */
export type ReminderChoice = 'noon' | 'night' | 'later' | string;

interface Props {
  visible: boolean;
  onChoose: (choice: ReminderChoice) => void;
  s: Strings;
}

/**
 * Our own ask before the iOS permission dialog: that dialog can only be shown
 * once per install, so it is triggered only after the player picks a time.
 * 1.8.3: two quick presets plus "pick another time" (an iOS time wheel shown
 * inside the card), for players whose day doesn't fit 12:30 or 22:30.
 */
export default function ReminderAsk({ visible, onChoose, s }: Props) {
  const [picking, setPicking] = useState(false);
  const [time, setTime] = useState(() => new Date(2000, 0, 1, 20, 0));
  useEffect(() => {
    if (!visible) setPicking(false);
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onChoose('later')}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.icon}>⏰</Text>
          <Text style={styles.title}>{s.reminderAskTitle}</Text>
          <Text style={styles.sub}>{s.reminderAskSub}</Text>
          {picking ? (
            <>
              {/* the iOS wheel has a fixed native width (~320pt), wider than this card:
                  center it and clip the overflow so the selection band stays inside */}
              <View style={styles.pickerClip}>
                <DateTimePicker
                  value={time}
                  mode="time"
                  display="spinner"
                  minuteInterval={5}
                  themeVariant="light"
                  onChange={(_, d) => d && setTime(d)}
                />
              </View>
              <Pressable
                style={styles.primary}
                onPress={() => onChoose(formatTime(time.getHours(), time.getMinutes()))}
              >
                <Text style={styles.primaryText}>
                  {s.reminderUseTime} {formatTime(time.getHours(), time.getMinutes())}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable style={styles.primary} onPress={() => onChoose('noon')}>
                <Text style={styles.primaryText}>{s.reminderNoon}</Text>
              </Pressable>
              <Pressable style={styles.primary} onPress={() => onChoose('night')}>
                <Text style={styles.primaryText}>{s.reminderNight}</Text>
              </Pressable>
              <Pressable onPress={() => setPicking(true)} hitSlop={8}>
                <Text style={styles.other}>{s.reminderOther}</Text>
              </Pressable>
            </>
          )}
          <Pressable onPress={() => onChoose('later')} hitSlop={8}>
            <Text style={styles.later}>{s.reminderLater}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 32 },
  card: { backgroundColor: C.white, borderWidth: BORDER, borderColor: C.ink, borderRadius: 28, padding: 22, gap: 12, alignItems: 'stretch' },
  icon: { fontSize: 40, textAlign: 'center' },
  title: { fontSize: 20, fontWeight: '900', color: C.ink, textAlign: 'center' },
  sub: { fontSize: 13, color: C.mute, textAlign: 'center', marginBottom: 8 },
  pickerClip: { alignItems: 'center', overflow: 'hidden', borderRadius: 10 },
  primary: {
    backgroundColor: C.red, borderWidth: BORDER, borderBottomWidth: 8, borderColor: C.ink,
    borderRadius: 18, paddingVertical: 12, alignItems: 'center',
  },
  primaryText: { color: C.white, fontSize: 17, fontWeight: '900' },
  other: { color: C.blue, fontSize: 15, fontWeight: '900', textAlign: 'center', marginTop: 2 },
  later: { color: C.mute, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 6 },
});
