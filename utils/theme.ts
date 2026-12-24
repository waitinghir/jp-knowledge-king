/**
 * Visual system (2026-12 redesign). Everything grows out of the logo: its red,
 * its black, white - plus one yellow accent. Blue belongs to the opponent.
 * Red is the brand colour, so it never means "wrong": wrong is black with a ✕,
 * right is green with a ✓.
 */
export const C = {
  red: '#BC002D',
  redLight: '#CB1540',
  ink: '#1E1E1E',
  yellow: '#FFD21F',
  yellowDark: '#E0A800',
  white: '#FFFFFF',
  blue: '#2562C8',
  blueLight: '#3672DB',
  green: '#35C07F',
  greenText: '#0B6B4A',
  mute: '#5E5E66',
  line: '#EDEDF0',
  off: '#EFEFF2',
} as const;

/** Thick outline shared by cards and buttons. */
export const BORDER = 4;

/** Rounded font (Chiron GoRound TC), loaded in app/_layout.tsx. Built by scripts/build_fonts.py. */
export const FONT = { bold: 'ChironGoRound-Bold', black: 'ChironGoRound-Black' };
