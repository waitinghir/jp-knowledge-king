import { MaterialIcons } from '@expo/vector-icons';

/** Streak flame: orange when the player has practised today, grey when not yet. */
export default function FlameIcon({ lit, size = 40 }: { lit: boolean; size?: number }) {
  return <MaterialIcons name="local-fire-department" size={size} color={lit ? '#F0500A' : '#A9A9B0'} />;
}
