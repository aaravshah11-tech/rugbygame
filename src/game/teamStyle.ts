/**
 * Team playing styles (Gameplay 2.0). Each nation plays the game its own way: how often it
 * offloads, kicks, crashes it up with forward pods, goes wide, and how its defence comes up.
 * 1 = neutral. Clubs and anyone not listed play a balanced game.
 */
export interface TeamStyle {
  label: string;
  /** offloads in contact */
  offload: number;
  /** kicking out of hand (territory, box kicks) */
  kick: number;
  /** attacking kicks: chips, grubbers, cross-fields */
  kickPlay: number;
  /** forward pods / pick-and-go phases off the ruck */
  pods: number;
  /** going wide / skip passes to the edge */
  wide: number;
  /** defensive line speed: > 1 rushes up, < 1 drifts */
  lineSpeed: number;
  /** jackal / breakdown poaching */
  jackal: number;
  /** wants a maul off lineouts near the line */
  maul: number;
  /** goes for the posts from penalties (vs the corner) */
  posts: number;
}

const BAL: TeamStyle = { label: 'Balanced', offload: 1, kick: 1, kickPlay: 1, pods: 1, wide: 1, lineSpeed: 1, jackal: 1, maul: 1, posts: 1 };

export const STYLES: Record<string, Partial<TeamStyle>> = {
  // fast, offloading, counter-attacking
  NZL: { label: 'Fast & offloading', offload: 1.8, kick: 0.8, kickPlay: 1.3, pods: 0.7, wide: 1.5, lineSpeed: 1.05, jackal: 1.1 },
  // big men, line speed, the maul, box kicks
  RSA: { label: 'Physical', offload: 0.7, kick: 1.3, kickPlay: 0.8, pods: 1.7, wide: 0.7, lineSpeed: 1.2, jackal: 1.4, maul: 1.8 },
  // flair: offloads, chips, unpredictable
  FRA: { label: 'Flair', offload: 1.6, kick: 0.9, kickPlay: 1.7, pods: 0.9, wide: 1.4, lineSpeed: 1, jackal: 1 },
  // the boot and set piece
  ENG: { label: 'Kicking & set piece', offload: 0.8, kick: 1.7, kickPlay: 1.2, pods: 1.2, wide: 0.85, lineSpeed: 1.15, maul: 1.5, posts: 1.4 },
  // patient phases, accurate, jackal
  IRE: { label: 'Patient phases', offload: 0.9, kick: 0.85, kickPlay: 0.9, pods: 1.5, wide: 1, lineSpeed: 1, jackal: 1.4, posts: 1.1 },
  // drift defence, width
  SCO: { label: 'Width & tempo', offload: 1.2, wide: 1.3, lineSpeed: 0.9 },
  WAL: { label: 'Kick & chase', kick: 1.3, lineSpeed: 1.1, jackal: 1.2 },
  AUS: { label: 'Running rugby', offload: 1.2, wide: 1.3, kick: 0.85 },
  ARG: { label: 'Scrum & maul', pods: 1.5, maul: 1.6, wide: 0.8 },
  FIJ: { label: 'Island magic', offload: 2.2, wide: 1.6, kick: 0.6, kickPlay: 1.3, lineSpeed: 1.1, pods: 0.6 },
  SAM: { label: 'Big hits', offload: 1.4, lineSpeed: 1.25, pods: 1.2 },
  TGA: { label: 'Big hits', offload: 1.3, lineSpeed: 1.25, pods: 1.3 },
  JPN: { label: 'Tempo', offload: 1.3, wide: 1.4, pods: 0.8, kick: 0.8 },
  ITA: { label: 'Ambitious', offload: 1.2, wide: 1.2 },
};

export function styleFor(teamId: string | undefined): TeamStyle {
  return { ...BAL, ...(teamId ? STYLES[teamId] : undefined) };
}
