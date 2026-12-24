import AsyncStorage from '@react-native-async-storage/async-storage';

import type { WordLevel } from '../types';
import { isMockLevel, type MockLevel } from './mockExam';
import { loadPlayerData } from './storage';

// 1.8.6: "Are you preparing for the JLPT?" — asked once per install: a full page
// before the first battle, a home card for players from before 1.8.6.
// Can be changed in Settings.

export type ExamGoal = 'N5' | 'N4' | 'N3' | 'N2' | 'none' | 'later';
export const EXAM_LEVELS = ['N5', 'N4', 'N3', 'N2'] as const;
const GOALS: ExamGoal[] = [...EXAM_LEVELS, 'none', 'later'];

const KEY = 'jp_king_exam_goal';

/** null = never answered */
export async function loadExamGoal(): Promise<ExamGoal | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return GOALS.includes(raw as ExamGoal) ? (raw as ExamGoal) : null;
  } catch {
    return 'later'; // storage broken: never block the game with the question
  }
}

export async function saveExamGoal(goal: ExamGoal): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, goal);
  } catch {
    // not critical: the question may come up again
  }
}

/** First-open page: only for players who never finished a battle and never answered. */
export async function shouldAskOnOpen(): Promise<boolean> {
  const [goal, player] = await Promise.all([loadExamGoal(), loadPlayerData()]);
  return goal === null && player.gamesPlayed === 0;
}

/**
 * Which mock exam (if any) to offer a player who has finished a battle.
 * Exam takers get their own level; "ask me later" follows the level picked on
 * the home screen; "not taking it", and N2 (no questions yet), get nothing.
 */
export function mockLevelFor(goal: ExamGoal | null, homeLevel: WordLevel): MockLevel | null {
  if (goal === null || goal === 'none') return null;
  const level = goal === 'later' ? homeLevel : goal;
  return isMockLevel(level) ? level : null;
}
