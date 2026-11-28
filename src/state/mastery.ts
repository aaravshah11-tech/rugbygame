/**
 * Set play mastery: each time you run a play in a match it counts; 3 runs = mastered.
 * Kept in localStorage (small, per phone) so the save format doesn't change.
 */
const KEY = 'tl-play-uses';
export const MASTER_AT = 3;
export function playUses(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}
export function notePlay(id: string) {
  const u = playUses();
  u[id] = (u[id] ?? 0) + 1;
  try {
    localStorage.setItem(KEY, JSON.stringify(u));
  } catch {
    /* private mode */
  }
}
export const isMastered = (id: string) => (playUses()[id] ?? 0) >= MASTER_AT;
