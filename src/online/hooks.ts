/**
 * Upload results and feed achievements after every match, without the rest of the game
 * having to know about online. Failures (offline) are ignored: the match is saved locally anyway.
 */
import { getProfile, onMatchRecorded } from '../state/store';
import { noteMatch } from './achievements';
import { submitMatch } from './api';

let installed = false;
export function installOnlineHooks() {
  if (installed) return;
  installed = true;
  onMatchRecorded((r) => {
    if (r.userSide === null) return;
    const us = r.userSide === 0 ? r.homeScore : r.awayScore;
    const them = r.userSide === 0 ? r.awayScore : r.homeScore;
    const legendAs = r.difficulty === 'legend' ? (r.userSide === 0 ? r.home : r.away) : undefined;
    reportMatch({ us, them, tries: r.user.tries, tackles: r.user.tackles, conversions: r.user.conversions, dropGoals: r.user.dropGoals, penalties: r.user.penalties, legendAs });
  });
}

/** any finished match (normal modes, Ultimate Team, Friends League, friend squads) */
export function reportMatch(m: { us: number; them: number; tries: number; tackles: number; conversions: number; dropGoals: number; penalties: number; sevens?: boolean; legendAs?: string }) {
  noteMatch(m);
  void submitMatch(m.us, m.them, m.tries, m.tackles, getProfile().settings.halfLength * 2).catch(() => {});
}
