import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

import { getLang, strings, type Lang } from './i18n';
import { loadDaily, localDate, themeFor } from './progress';
import {
  loadPushCopy,
  loadThemes,
  themeName,
  type PushCopy,
  type PushKind,
  type PushLine,
  type Theme,
} from './remoteData';
import { loadWordLevel } from './storage';
import { logEvent } from './telemetry';

// Daily practice reminders, scheduled on the phone only (no server).
// The next 7 days are scheduled one by one so each notification can carry
// its own copy and today's can be skipped once the player has practised.
// Re-planned on every app open and after every battle.

/** 'noon' / 'night' presets, or a time the player picked, as "HH:MM" (1.8.3). */
export type PresetTime = 'noon' | 'night';
export type ReminderTime = PresetTime | string;
const PRESETS: Record<PresetTime, { hour: number; minute: number }> = {
  noon: { hour: 12, minute: 30 },
  night: { hour: 22, minute: 30 }, // 22:00 until 1.8.2
};
export const isPreset = (t: ReminderTime): t is PresetTime => t === 'noon' || t === 'night';

/** Hour and minute of a reminder time; null for anything unreadable. */
export function timeOf(t: ReminderTime): { hour: number; minute: number } | null {
  if (isPreset(t)) return PRESETS[t];
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

export const formatTime = (hour: number, minute: number) =>
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

export interface ReminderSettings {
  enabled: boolean;
  times: ReminderTime[];
  /** never = card not shown yet; declined = "先不要" on the first card */
  ask: 'never' | 'answered' | 'declined' | 'declinedTwice';
  /** games played when "先不要" was chosen; asked once more two battles later */
  declinedAtGames?: number;
}

const KEY = 'jp_king_reminders';
const DEFAULT: ReminderSettings = { enabled: false, times: ['night'], ask: 'never' };
const DAYS_AHEAD = 7;

export async function loadReminderSettings(): Promise<ReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT, ...(JSON.parse(raw) as ReminderSettings) } : { ...DEFAULT };
  } catch {
    return { ...DEFAULT };
  }
}

export async function saveReminderSettings(s: ReminderSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // not critical
  }
  await rescheduleReminders();
}

/** Shows the iOS permission dialog (only the first time). Returns true when allowed. */
export async function requestReminderPermission(): Promise<boolean> {
  try {
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    if (!cur.canAskAgain) return false;
    const res = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
    return res.granted;
  } catch {
    return false;
  }
}

/** Event props for an ask-card answer: a picked time is logged as 'custom' + the time. */
export function answerProps(choice: ReminderTime | 'later'): Record<string, string> {
  return choice === 'later' || isPreset(choice) ? { choice } : { choice: 'custom', time: choice };
}

/** The answer to the ask card (first battle's result, or again two battles later). */
export async function answerReminderAsk(choice: ReminderTime | 'later', gamesPlayed: number): Promise<void> {
  const cur = await loadReminderSettings();
  if (choice === 'later') {
    await saveReminderSettings(
      cur.ask === 'never'
        ? { ...cur, ask: 'declined', declinedAtGames: gamesPlayed }
        : { ...cur, ask: 'declinedTwice' },
    );
    return;
  }
  const granted = await requestReminderPermission();
  logEvent('reminder_permission', { granted, custom: !isPreset(choice) });
  await saveReminderSettings({ enabled: granted, times: [choice], ask: 'answered' });
}

/**
 * Which ask (if any) the result screen shows after a battle.
 * 1.8.5: the first ask moved from first launch to the first battle's result —
 * 1.8.2–1.8.3 new players allowed it 1/15 on first launch, and some left
 * without playing right after the card.
 * - 'first': never asked yet (new install, or an update from before 1.8.0)
 * - 'again': second (and last) ask, two battles after "先不要"
 */
export async function reminderAskAfterBattle(gamesPlayed: number): Promise<'first' | 'again' | null> {
  const cur = await loadReminderSettings();
  if (cur.ask === 'never') return 'first';
  if (cur.ask === 'declined' && gamesPlayed >= (cur.declinedAtGames ?? 0) + 2) return 'again';
  return null;
}

// ── Copy (data/push-copy.json, editable without an app update) ────────────

type Daily = Awaited<ReturnType<typeof loadDaily>>;

function fill(text: string, d: Daily, theme: Theme, lang: Lang): string {
  return text
    .replace(/\{n\}/g, String(Math.min(d.reviewWaiting, 5)))
    .replace(/\{theme\}/g, themeName(theme, lang))
    .replace(/\{days\}/g, String(d.daysPracticed))
    .replace(/\{streak\}/g, String(d.streak));
}

function pickLine(copy: PushCopy, dayOffset: number, slot: number, d: Daily): PushLine {
  // Rotate by date (and time slot) so the same line doesn't repeat day after day.
  const dayNo = Math.floor(Date.now() / 86400000) + dayOffset + slot;
  const from = (lines: PushLine[]) => lines[dayNo % lines.length];
  // Streak at risk today: "連續 5 天，今天還差一場" replaces today's reminder.
  if (dayOffset === 0 && d.streak >= 3 && !d.playedToday) return from(copy.streak);
  const kinds: PushKind[] = [
    ...(d.reviewWaiting > 0 ? (['review'] as const) : []),
    'theme',
    ...(d.reviewWaiting > 0 ? (['fix'] as const) : []),
    ...(d.daysPracticed > 0 ? (['days'] as const) : []),
  ];
  return from(copy[kinds[dayNo % kinds.length]]);
}

// ── Delivery tracking ──────────────────────────────────────────────────────
// Local notifications don't report delivery. Each plan is kept on the phone;
// at the next re-plan, planned reminders whose time has passed have fired
// (they were not cancelled in time), so they are reported then. Players who
// never open the app again never report, so open rates read a bit high.

const PLAN_KEY = 'jp_king_reminder_plan';
type Planned = { at: number; copy: string; quiet?: boolean };

async function reportDelivered(granted: boolean) {
  try {
    const raw = await AsyncStorage.getItem(PLAN_KEY);
    const plan: Planned[] = raw ? JSON.parse(raw) : [];
    const now = Date.now();
    if (granted) {
      plan.filter((p) => p.at <= now).forEach((p) => logEvent('push_delivered', { copy: p.copy, quiet: !!p.quiet }));
    }
    await AsyncStorage.setItem(PLAN_KEY, JSON.stringify([]));
  } catch {
    // ignore
  }
}

// ── Scheduling ──────────────────────────────────────────────────────────────

let running: Promise<void> | null = null;

/** Re-plan the next 7 days of reminders (serialised: launch, foreground and battle can overlap). */
export function rescheduleReminders(): Promise<void> {
  const next = (running ?? Promise.resolve()).then(planReminders);
  running = next;
  return next;
}

// ── Quiet (provisional) reminders, 1.8.6 ───────────────────────────────────
// Almost no new player allows reminders (1/24 since 1.8.2), and players who
// stop mostly leave after a win with nothing to bring them back. iOS lets an
// app deliver quietly to Notification Center without asking (provisional
// authorization); the player can keep or turn them off from the notification.
// Only for players who played at least once and never said yes to the ask
// card (no answer yet, or "先不要"): not once reminders were set up via the card
// or Settings (ask 'answered'), never after a denied system dialog (iOS doesn't
// allow it then). Sent at the time of day of their last battle.

const { NOT_DETERMINED, PROVISIONAL } = Notifications.IosAuthorizationStatus;

async function allowQuiet(): Promise<boolean> {
  try {
    const res = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false, allowProvisional: true },
    });
    const ok = res.ios?.status === PROVISIONAL;
    logEvent('reminder_quiet', { granted: ok });
    return ok;
  } catch {
    return false;
  }
}

/** Last battle's time of day, rounded to 5 minutes, as "HH:MM". */
function quietTime(lastPlayedAt: number): ReminderTime {
  if (!lastPlayedAt) return 'night';
  const d = new Date(lastPlayedAt);
  const mins = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5 % (24 * 60);
  return formatTime(Math.floor(mins / 60), mins % 60);
}

async function planReminders(): Promise<void> {
  try {
    const perm = await Notifications.getPermissionsAsync();
    const granted = perm.granted;
    let provisional = perm.ios?.status === PROVISIONAL;
    await reportDelivered(granted || provisional);
    await Notifications.cancelAllScheduledNotificationsAsync();
    const settings = await loadReminderSettings();

    const lang = getLang();
    const [daily, copy, themes] = await Promise.all([
      loadWordLevel().then(loadDaily),
      loadPushCopy(),
      loadThemes(),
    ]);

    let times = settings.times;
    let quiet = false;
    if (!(settings.enabled && granted)) {
      // never said yes (no answer yet, or "先不要") and has played at least once
      const eligible = settings.ask !== 'answered' && daily.daysPracticed > 0 && !granted;
      if (!eligible) return;
      if (!provisional && perm.ios?.status === NOT_DETERMINED) provisional = await allowQuiet();
      if (!provisional) return;
      times = [quietTime(daily.lastPlayedAt)];
      quiet = true;
    }
    if (times.length === 0) return;
    const now = new Date();
    const plan: Planned[] = [];
    const jobs: Promise<unknown>[] = [];
    for (let offset = 0; offset < DAYS_AHEAD; offset++) {
      // Already practised today: skip the rest of today's reminders.
      if (offset === 0 && daily.playedToday) continue;
      times.forEach((t, slot) => {
        const hm = timeOf(t);
        if (!hm) return;
        const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hm.hour, hm.minute);
        if (at <= now) return;
        // A future day's reminder names that day's theme.
        const theme = themeFor(localDate(at), themes);
        const line = pickLine(copy, offset, slot, daily);
        plan.push({ at: at.getTime(), copy: line.id, quiet });
        jobs.push(
          Notifications.scheduleNotificationAsync({
            content: {
              title: strings[lang].appName,
              body: fill(line[lang], daily, theme, lang),
              data: { copy: line.id, quiet },
            },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
          }).catch(() => {}),
        );
      });
    }
    await Promise.all(jobs);
    await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    if (__DEV__) {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      console.log('[reminders] ' + plan.map((p) => new Date(p.at).toLocaleString()).join(', ') + '\n' + all.map((n) => `${n.content.data?.copy} | ${n.content.body}`).join('\n'));
    }
  } catch {
    // reminders are best-effort
  }
}
