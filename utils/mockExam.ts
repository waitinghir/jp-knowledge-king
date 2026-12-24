import AsyncStorage from '@react-native-async-storage/async-storage';

import { getLang, type Lang } from './i18n';
import { loadMockItems } from './remoteData';

// 1.8.6 JLPT vocabulary mock exam. Questions live in data/mock-exam.json (built by
// scripts/mock_exam/build.py, read from GitHub main like the word bank).
// Free for everyone for now. If it is ever sold, only players who first
// downloaded a later version pay (AppTransaction.originalAppVersion), as the
// intro page promises.

export type MockLevel = 'N5' | 'N4' | 'N3';
export const MOCK_LEVELS: MockLevel[] = ['N5', 'N4', 'N3'];
export const isMockLevel = (l: unknown): l is MockLevel => MOCK_LEVELS.includes(l as MockLevel);

export type MockType = 'read' | 'write' | 'context' | 'para';
export const MOCK_TYPES: MockType[] = ['read', 'write', 'context', 'para'];

/** One hand-written question; options[0] is the answer. */
export interface MockItem {
  id: string;
  type: MockType;
  /** the tested part is in 【】, a gap is （　　） */
  sentence: string;
  options: string[];
  options_zh?: string[];
  options_en?: string[];
  zh: string;
  en: string;
  word: {
    id: string;
    kanji: string;
    kana: string;
    meaning_zh: string;
    meaning_en: string;
    category: string;
    category_en: string;
  };
}

/** A question as shown: order[i] = which source option sits in position i. */
export interface MockQuestion {
  item: MockItem;
  order: number[];
}

export interface MockAnswer {
  q: MockQuestion;
  /** picked position, null = left blank */
  pick: number | null;
  ok: boolean;
}

export interface MockResultData {
  examId: string;
  level: MockLevel;
  answers: MockAnswer[];
  correct: number;
  score: number;
}

// Close to the official 文字・語彙 proportions, without 用法 (not written yet).
// Keep in step with PLAN in scripts/mock_exam/build.py.
export const PLAN: Record<MockLevel, Record<MockType, number>> = {
  N5: { read: 10, write: 7, context: 9, para: 4 },
  N4: { read: 8, write: 7, context: 10, para: 5 },
  N3: { read: 8, write: 6, context: 11, para: 5 },
};
export const MOCK_MINUTES = 25;
/** Our own reference line, not the official pass mark. */
export const MOCK_PASS = 60;
export const mockTotal = (level: MockLevel) => MOCK_TYPES.reduce((n, t) => n + PLAN[level][t], 0);

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const ask = (item: MockItem): MockQuestion => ({ item, order: shuffle([0, 1, 2, 3]) });
export const answerIndex = (q: MockQuestion) => q.order.indexOf(0);
export const optionText = (q: MockQuestion, i: number) => q.item.options[q.order[i]];
export function optionMeaning(q: MockQuestion, i: number, lang: Lang): string | null {
  const list = lang === 'en' ? q.item.options_en : q.item.options_zh;
  return list ? list[q.order[i]] : null;
}

// ── Seen questions and past attempts (on this device only) ─────────────────

const KEY = 'jp_king_mock';

interface MockState {
  /** question id -> times used, so the next test uses fresh ones first */
  seen: Record<string, number>;
  /** finished tests per level */
  done: Partial<Record<MockLevel, { count: number; best: number; last: number }>>;
}

export async function loadMockState(): Promise<MockState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) return { seen: {}, done: {}, ...(JSON.parse(raw) as Partial<MockState>) };
  } catch {
    // fall through
  }
  return { seen: {}, done: {} };
}

async function saveMockState(state: MockState) {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // not critical: a question may repeat
  }
}

/** Pick one test: least-used questions first, grouped by question type. */
export function makeTest(items: MockItem[], level: MockLevel, seen: Record<string, number>): MockQuestion[] {
  const used = new Set<string>(); // never test the same word twice in one paper
  return MOCK_TYPES.flatMap((type) => {
    const pool = shuffle(items.filter((x) => x.type === type)).sort((a, b) => (seen[a.id] ?? 0) - (seen[b.id] ?? 0));
    const picked: MockItem[] = [];
    for (const x of pool) {
      if (picked.length >= PLAN[level][type]) break;
      if (used.has(x.word.id)) continue;
      used.add(x.word.id);
      picked.push(x);
    }
    return shuffle(picked).map(ask);
  });
}

/** A fresh paper; its questions count as used from now on. */
export async function startMock(level: MockLevel): Promise<MockQuestion[]> {
  const [bank, state] = await Promise.all([loadMockItems(), loadMockState()]);
  const test = makeTest(bank[level], level, state.seen);
  for (const q of test) state.seen[q.item.id] = (state.seen[q.item.id] ?? 0) + 1;
  await saveMockState(state);
  return test;
}

export function gradeMock(examId: string, level: MockLevel, test: MockQuestion[], picks: (number | null)[]): MockResultData {
  const answers = test.map((q, i) => ({ q, pick: picks[i], ok: picks[i] === answerIndex(q) }));
  const correct = answers.filter((a) => a.ok).length;
  return { examId, level, answers, correct, score: Math.round((correct / answers.length) * 100) };
}

export async function saveMockResult(r: MockResultData): Promise<void> {
  const state = await loadMockState();
  const old = state.done[r.level];
  state.done[r.level] = { count: (old?.count ?? 0) + 1, best: Math.max(old?.best ?? 0, r.score), last: r.score };
  await saveMockState(state);
}

/**
 * Every answer of one test as "read_n5_012:0,…" for the mock_finish event:
 * the number is the source option picked (0 = right, 1–3 = that distractor,
 * - = blank), which is what's needed to find weak or ambiguous questions.
 */
export const answerLog = (r: MockResultData) =>
  r.answers.map((a) => `${a.q.item.id}:${a.pick === null ? '-' : a.q.order[a.pick]}`).join(',');

// ── Weak spots ──────────────────────────────────────────────────────────────

export interface Tally {
  key: string;
  ok: number;
  n: number;
}

function tally(answers: MockAnswer[], keyOf: (a: MockAnswer) => string): Tally[] {
  const m = new Map<string, Tally>();
  for (const a of answers) {
    const key = keyOf(a);
    const t = m.get(key) ?? { key, ok: 0, n: 0 };
    t.n++;
    if (a.ok) t.ok++;
    m.set(key, t);
  }
  return [...m.values()];
}

export const byType = (r: MockResultData) => tally(r.answers, (a) => a.q.item.type);

/** Word categories with at least two questions, weakest first. */
export const byCategory = (r: MockResultData, lang: Lang = getLang()) =>
  tally(r.answers, (a) => (lang === 'en' ? a.q.item.word.category_en : a.q.item.word.category))
    .filter((t) => t.n >= 2)
    .sort((a, b) => a.ok / a.n - b.ok / b.n);
