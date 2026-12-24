import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { supabase } from '../utils/supabase';
import { BORDER, C } from '../utils/theme';
import type { Strings } from '../utils/i18n';
import { Text, TextInput } from './Text';

/** Feedback form shown inline on the settings screen. */
export default function FeedbackForm({ s }: { s: Strings }) {
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const canSubmit = message.trim().length > 0 && !sending;

  async function handleSubmit() {
    if (!canSubmit) return;
    setSending(true);
    const { error } = await supabase.from('feedback').insert({
      message: message.trim(),
      contact: contact.trim() || null,
    });
    setSending(false);
    if (error) {
      Alert.alert('', s.feedbackError);
      return;
    }
    setSent(true);
    setMessage('');
    setContact('');
  }

  if (sent) {
    return (
      <View style={styles.thanks}>
        <Text style={styles.thanksTitle}>✓ {s.feedbackThanksTitle}</Text>
        <Text style={styles.thanksSub}>{s.feedbackThanksSub}</Text>
        <Pressable onPress={() => setSent(false)} hitSlop={8}>
          <Text style={styles.again}>{s.feedbackWriteAnother}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.form}>
      <Text style={styles.subtitle}>{s.feedbackSubtitle}</Text>
      <TextInput
        style={styles.messageInput}
        value={message}
        onChangeText={setMessage}
        placeholder={s.feedbackPlaceholder}
        placeholderTextColor="#76767E"
        multiline
        maxLength={2000}
        textAlignVertical="top"
      />
      <Text style={styles.contactLabel}>{s.feedbackContactLabel}</Text>
      <TextInput
        style={styles.contactInput}
        value={contact}
        onChangeText={setContact}
        placeholder={s.feedbackContactPlaceholder}
        placeholderTextColor="#76767E"
        maxLength={200}
        autoCapitalize="none"
      />
      <Pressable
        style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
        onPress={handleSubmit}
        disabled={!canSubmit}
      >
        <Text style={styles.submitBtnText}>{sending ? '…' : s.feedbackSubmit}</Text>
      </Pressable>
      <Text style={styles.privacyHint}>{s.feedbackPrivacyHint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  subtitle: { fontSize: 13, color: C.mute },
  messageInput: {
    borderWidth: 3, borderColor: C.ink, borderRadius: 16, padding: 12, height: 110,
    color: C.ink, fontSize: 15, lineHeight: 21,
  },
  contactLabel: { fontSize: 13, color: C.mute, marginTop: 4 },
  contactInput: {
    borderWidth: 3, borderColor: C.ink, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10,
    color: C.ink, fontSize: 14,
  },
  submitBtn: {
    backgroundColor: C.red, borderWidth: BORDER, borderBottomWidth: 8, borderColor: C.ink,
    borderRadius: 18, paddingVertical: 10, alignItems: 'center',
  },
  submitBtnDisabled: { opacity: 0.4 },
  submitBtnText: { fontSize: 17, fontWeight: '900', color: C.white },
  privacyHint: { fontSize: 12, color: C.mute, textAlign: 'center' },
  thanks: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  thanksTitle: { fontSize: 17, fontWeight: '900', color: C.greenText },
  thanksSub: { fontSize: 13, color: C.mute },
  again: { fontSize: 14, color: C.ink, textDecorationLine: 'underline', marginTop: 4 },
});
