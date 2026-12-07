/**
 * A rugby pass, shared by the engine (when the ball leaves the hands) and the player rig (what the
 * body does), so the release lands on the exact frame the arms point at the receiver.
 *
 *   pop   tiny flick off the chest, short and quick
 *   pass  the standard spin pass: ball from the far hip, hips and shoulders turn, arms swing across
 *   long  bigger wind-up, more rotation, the ball spirals
 *
 * Times in seconds from pressing PASS. The motion starts on that frame (no delay); the ball leaves at
 * `release` and the follow-through (wrists flicked, fingers at the receiver) runs to `total`.
 */
export type PassKind = 'pop' | 'pass' | 'long';

export const PASS_TIMING: Record<PassKind, { release: number; total: number }> = {
  pop: { release: 0.08, total: 0.22 },
  pass: { release: 0.14, total: 0.3 },
  long: { release: 0.2, total: 0.4 },
};

/** ball height when it leaves the hands, and where it arrives (the receiver's chest) */
export const PASS_RELEASE_Y = 1.12;
export const PASS_CATCH_Y = 1.3;

/** arc above the straight line, and spin rate in flight (radians / s about the long axis) */
export const PASS_FLIGHT: Record<PassKind, { peak: number; spin: number }> = {
  pop: { peak: 0.06, spin: 2 },
  pass: { peak: 0.2, spin: 11 },
  long: { peak: 0.5, spin: 24 },
};

/** a pass to a team-mate this close is popped, not spun */
export const POP_RANGE = 5.2;

/** animation names: side is the passer's own left / right */
export const PASS_ANIMS = { pop: ['popL', 'popR'], pass: ['passL', 'passR'], long: ['longL', 'longR'] } as const;
export function passAnim(kind: PassKind, toLeft: boolean) {
  return PASS_ANIMS[kind][toLeft ? 0 : 1];
}
export function parsePassAnim(name: string): { kind: PassKind; toLeft: boolean } | null {
  const m = /^(pop|pass|long)([LR])$/.exec(name);
  return m ? { kind: m[1] as PassKind, toLeft: m[2] === 'L' } : null;
}
