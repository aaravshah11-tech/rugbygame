/** Procedural pose library for the core rugby actions (see assets.ts ClipBuilder for conventions).
 * Model space: facing +Z, left = +X, up = +Y. Arm forward = x -90, arm out = z +90 (L) / -90 (R),
 * elbow bend = x -, across the body: L y -, R y +. Thigh forward = x -, knee bend = x +.
 * Waist bend = Spine x +, twist = y. Hips: dy/dz in metres, rot pitches the whole body. */
export type Rot = [axis: 'x' | 'y' | 'z', deg: number][];
export interface PoseDef {
  bones: Partial<Record<string, Rot>>;
  hips?: { dy?: number; dz?: number; rot?: Rot };
}
export interface KeyPose {
  t: number;
  p: PoseDef;
}
const IDLE: PoseDef = { bones: {} };
const merge = (...ps: Partial<PoseDef>[]): PoseDef => ({
  bones: Object.assign({}, ...ps.map((p) => p.bones ?? {})),
  hips: ps.reduce<PoseDef['hips']>((h, p) => (p.hips ? { ...h, ...p.hips } : h), undefined),
});
const flipRot = (r?: Rot): Rot | undefined => r?.map(([a, d]) => [a, a === 'x' ? d : -d]);
const mirrorPose = (p: PoseDef): PoseDef => {
  const bones: PoseDef['bones'] = {};
  for (const [k, r] of Object.entries(p.bones)) {
    const m = k.startsWith('L') ? 'R' + k.slice(1) : k.startsWith('R') ? 'L' + k.slice(1) : k;
    bones[m] = flipRot(r);
  }
  return { bones, hips: p.hips ? { ...p.hips, rot: flipRot(p.hips.rot) } : undefined };
};
const mirror = (frames: KeyPose[]): KeyPose[] => frames.map((f) => ({ t: f.t, p: mirrorPose(f.p) }));

// lying flat (face down / face up) and their "ball placed back" variants
const LIE_FRONT: PoseDef = { bones: { LArm: [['x', -165], ['z', 10]], RArm: [['x', -165], ['z', -10]], LForeArm: [['x', -10]], RForeArm: [['x', -10]], Head: [['x', -35], ['y', 25]], LUpLeg: [['z', 6]], RUpLeg: [['z', -6]], LLeg: [['x', 10]], RLeg: [['x', 15]] }, hips: { dy: -0.8, rot: [['x', 88]] } };
const LIE_BACK: PoseDef = { bones: { LArm: [['x', 10], ['z', 20]], RArm: [['x', 10], ['z', -20]], Head: [['x', 20]], LUpLeg: [['x', -12], ['z', 6]], RUpLeg: [['x', -4], ['z', -6]], LLeg: [['x', 20]] }, hips: { dy: -0.8, rot: [['x', -88]] } };
const LIE_FRONT_PLACE = merge(LIE_FRONT, { bones: { RArm: [['x', 25], ['z', -18]], RForeArm: [['x', -5]], LArm: [['x', -120], ['z', 25]], LForeArm: [['x', -60]], Head: [['x', -30], ['y', -30]] } });
const LIE_BACK_PLACE = merge(LIE_BACK, { bones: { LArm: [['x', -172], ['z', 6]], RArm: [['x', -172], ['z', -6]], LForeArm: [['x', -8]], RForeArm: [['x', -8]] } });
const LIE_WRAP = merge(LIE_FRONT, { bones: { LArm: [['x', -150], ['y', -35]], RArm: [['x', -150], ['y', 35]], LForeArm: [['x', -55]], RForeArm: [['x', -55]], Head: [['x', -40], ['y', 15]] } });

// two hands on the ball in front of the belly
const HOLD2: PoseDef = { bones: { LArm: [['x', -35], ['y', -25]], RArm: [['x', -35], ['y', 25]], LForeArm: [['x', -55]], RForeArm: [['x', -55]] } };
/** ball tucked under the right arm */
const CARRY_R: PoseDef = { bones: { RArm: [['x', -15], ['z', 15]], RForeArm: [['x', -90], ['z', -30]] } };
// low athletic crouch
const READY: PoseDef = { bones: { LUpLeg: [['x', -40]], RUpLeg: [['x', -40]], LLeg: [['x', 55]], RLeg: [['x', 55]], Spine: [['x', 15]], Head: [['x', -15]] }, hips: { dy: -0.14, rot: [['x', 12]] } };
// bodies near horizontal: knees under the hips, feet behind (scrum / ruck / maul)
const PACK = (pitch: number, dy: number, thigh: number, knee: number): PoseDef => ({
  bones: { LUpLeg: [['x', thigh]], RUpLeg: [['x', thigh]], LLeg: [['x', knee]], RLeg: [['x', knee]], Spine: [['x', 6]], Chest: [['x', 4]], Neck: [['x', -18]], Head: [['x', -42]] },
  hips: { dy, rot: [['x', pitch]] },
});
// arms out round the neighbours, forearms back along their sides (binding on the shirt at the hip)
const BIND_ARMS: PoseDef = { bones: { LArm: [['z', 85], ['x', -10]], RArm: [['z', -85], ['x', -10]], LForeArm: [['z', -75]], RForeArm: [['z', 75]] } };
const SCRUM = merge(PACK(74, -0.34, -72, 75), BIND_ARMS);
const step = (p: PoseDef, side: 'L' | 'R', k: number): PoseDef => merge(p, { bones: { [side + 'UpLeg']: [['x', (p.bones[side + 'UpLeg']?.[0]?.[1] ?? 0) - 18 * k]], [side + 'Leg']: [['x', (p.bones[side + 'Leg']?.[0]?.[1] ?? 0) + 12 * k]] } });

const PASS_R: KeyPose[] = [
  { t: 0, p: HOLD2 },
  { t: 0.1, p: { bones: { Spine: [['y', 32]], Chest: [['y', 16]], LArm: [['x', -25], ['z', 25]], RArm: [['x', -45], ['y', 45]], LForeArm: [['x', -70]], RForeArm: [['x', -80]], Head: [['y', -25]] } } },
  { t: 0.2, p: { bones: { Spine: [['y', -18]], Chest: [['y', -10]], LArm: [['x', -78], ['y', -38]], RArm: [['x', -72], ['y', -52]], LForeArm: [['x', -12]], RForeArm: [['x', -12]], Head: [['y', -30]] } } },
  { t: 0.36, p: { bones: { Spine: [['y', -30]], Chest: [['y', -14]], LArm: [['x', -70], ['y', -62]], RArm: [['x', -58], ['y', -72]], LForeArm: [['x', -6]], RForeArm: [['x', -6]], Head: [['y', -30]] } } },
  { t: 0.62, p: IDLE },
];
const LONG_R: KeyPose[] = [
  { t: 0, p: HOLD2 },
  { t: 0.14, p: { bones: { Spine: [['y', 50], ['x', 6]], Chest: [['y', 22]], LArm: [['x', -20], ['z', 40]], RArm: [['x', -40], ['y', 60]], LForeArm: [['x', -60]], RForeArm: [['x', -90]], Head: [['y', -40]] } } },
  { t: 0.26, p: { bones: { Spine: [['y', -26]], Chest: [['y', -14]], LArm: [['x', -88], ['y', -45]], RArm: [['x', -80], ['y', -60]], LForeArm: [['x', -8]], RForeArm: [['x', -8]], Head: [['y', -35]] } } },
  { t: 0.44, p: { bones: { Spine: [['y', -42]], Chest: [['y', -18]], LArm: [['x', -76], ['y', -78]], RArm: [['x', -60], ['y', -84]], LForeArm: [['x', -4]], RForeArm: [['x', -4]], Head: [['y', -38]] } } },
  { t: 0.75, p: IDLE },
];
const PUNT: KeyPose[] = [
  { t: 0, p: merge(HOLD2, { bones: { LArm: [['x', -62], ['y', -18]], RArm: [['x', -62], ['y', 18]], LForeArm: [['x', -35]], RForeArm: [['x', -35]], RUpLeg: [['x', 25]], RLeg: [['x', 60]], LUpLeg: [['x', -10]], LLeg: [['x', 15]], Spine: [['x', 10]] } }) },
  { t: 0.1, p: { bones: { LArm: [['x', -50], ['z', 25]], RArm: [['x', -35], ['z', -30]], LForeArm: [['x', -20]], RForeArm: [['x', -20]], RUpLeg: [['x', 15]], RLeg: [['x', 75]], LUpLeg: [['x', -12]], LLeg: [['x', 18]], Spine: [['x', 8]], Head: [['x', 20]] }, hips: { dy: -0.04 } } },
  { t: 0.2, p: { bones: { LArm: [['x', -30], ['z', 55]], RArm: [['x', 10], ['z', -40]], RUpLeg: [['x', -85]], RLeg: [['x', 8]], LUpLeg: [['x', 8]], Spine: [['x', -8]], Head: [['x', 15]] }, hips: { dy: -0.03, rot: [['x', -6]] } } },
  { t: 0.32, p: { bones: { LArm: [['x', -20], ['z', 55]], RArm: [['x', 30], ['z', -40]], RUpLeg: [['x', -125]], RLeg: [['x', 0]], LUpLeg: [['x', 12]], LLeg: [['x', 5]], Spine: [['x', -14]], Head: [['x', -5]] }, hips: { dy: 0.06, rot: [['x', -12]] } } },
  { t: 0.55, p: { bones: { LArm: [['z', 30]], RArm: [['z', -20]], RUpLeg: [['x', -35]], RLeg: [['x', 25]], Spine: [['x', -4]] }, hips: { dy: 0.0 } } },
  { t: 0.8, p: IDLE },
];
const GRUB: KeyPose[] = [
  { t: 0, p: merge(READY, { bones: { LArm: [['x', -55], ['y', -15]], RArm: [['x', -55], ['y', 15]], LForeArm: [['x', -25]], RForeArm: [['x', -25]], Spine: [['x', 28]], RUpLeg: [['x', 20]], RLeg: [['x', 70]] } }) },
  { t: 0.1, p: { bones: { LArm: [['x', -20], ['z', 35]], RArm: [['x', 10], ['z', -30]], Spine: [['x', 30]], RUpLeg: [['x', 28]], RLeg: [['x', 85]], LUpLeg: [['x', -25]], LLeg: [['x', 35]], Head: [['x', 25]] }, hips: { dy: -0.1, rot: [['x', 10]] } } },
  { t: 0.18, p: { bones: { LArm: [['x', -20], ['z', 45]], RArm: [['x', 20], ['z', -35]], Spine: [['x', 28]], RUpLeg: [['x', -40]], RLeg: [['x', 30]], LUpLeg: [['x', -25]], LLeg: [['x', 35]], Head: [['x', 25]] }, hips: { dy: -0.1, rot: [['x', 8]] } } },
  { t: 0.3, p: { bones: { LArm: [['z', 40]], RArm: [['x', 25], ['z', -30]], Spine: [['x', 20]], RUpLeg: [['x', -60]], RLeg: [['x', 12]], LUpLeg: [['x', -10]], LLeg: [['x', 15]], Head: [['x', 15]] }, hips: { dy: -0.04 } } },
  { t: 0.6, p: IDLE },
];
const PLACE: KeyPose[] = [
  { t: 0, p: { bones: { LUpLeg: [['x', -28]], LLeg: [['x', 25]], RUpLeg: [['x', 35]], RLeg: [['x', 85]], Spine: [['x', 16], ['y', 10]], LArm: [['x', -20], ['z', 55]], RArm: [['x', 25], ['z', -15]], Head: [['x', 30]] }, hips: { dy: -0.08, rot: [['x', 6], ['z', -6]] } } },
  { t: 0.12, p: { bones: { LUpLeg: [['x', -8]], LLeg: [['x', 15]], RUpLeg: [['x', -55]], RLeg: [['x', 12]], Spine: [['x', 14], ['y', -6]], LArm: [['x', -30], ['z', 70]], RArm: [['x', 10], ['z', -35]], Head: [['x', 30]] }, hips: { dy: -0.06, rot: [['z', -10]] } } },
  { t: 0.3, p: { bones: { LUpLeg: [['x', 8]], LLeg: [['x', 8]], RUpLeg: [['x', -115]], RLeg: [['x', 0]], Spine: [['x', -4], ['y', -12]], LArm: [['x', -40], ['z', 70]], RArm: [['x', 20], ['z', -45]], Head: [['x', 0]] }, hips: { dy: 0.06, rot: [['x', -10], ['z', -12]] } } },
  { t: 0.55, p: { bones: { LUpLeg: [['x', 25]], LLeg: [['x', 45]], RUpLeg: [['x', -30]], RLeg: [['x', 10]], Spine: [['x', 6]], LArm: [['z', 35]], RArm: [['z', -20]], Head: [['x', -10]] }, hips: { dy: -0.04 } } },
  { t: 0.9, p: IDLE },
];

export const CORE_POSES: Record<string, KeyPose[]> = {
  // --- carrying (arm overlays: only the arm bones are used)
  carryR: [{ t: 0, p: CARRY_R }],
  carryL: [{ t: 0, p: mirrorPose(CARRY_R) }],
  carry2: [{ t: 0, p: HOLD2 }],

  // --- passing (upper body; legs keep running). Ball leaves at 0.2 (short) / 0.26 (long)
  passR: PASS_R,
  passL: mirror(PASS_R),
  longR: LONG_R,
  longL: mirror(LONG_R),

  // --- catching (upper body). Ball arrives at ~0.12
  catchChest: [
    { t: 0, p: { bones: { LArm: [['x', -78], ['y', -8]], RArm: [['x', -78], ['y', 8]], LForeArm: [['x', -22]], RForeArm: [['x', -22]], Head: [['x', 8]] } } },
    { t: 0.14, p: { bones: { LArm: [['x', -60], ['y', -18]], RArm: [['x', -60], ['y', 18]], LForeArm: [['x', -55]], RForeArm: [['x', -55]], Spine: [['x', 6]] } } },
    { t: 0.32, p: HOLD2 },
  ],
  catchHigh: [
    { t: 0, p: { bones: { LArm: [['x', -160], ['y', -10]], RArm: [['x', -160], ['y', 10]], LForeArm: [['x', -20]], RForeArm: [['x', -20]], Head: [['x', -35]], Spine: [['x', -8]] } } },
    { t: 0.14, p: { bones: { LArm: [['x', -150], ['y', -15]], RArm: [['x', -150], ['y', 15]], LForeArm: [['x', -45]], RForeArm: [['x', -45]], Head: [['x', -25]] } } },
    { t: 0.38, p: HOLD2 },
  ],
  catchLow: [
    { t: 0, p: { bones: { Spine: [['x', 38]], Chest: [['x', 10]], LArm: [['x', -45], ['y', -10]], RArm: [['x', -45], ['y', 10]], LForeArm: [['x', -10]], RForeArm: [['x', -10]], Head: [['x', -20]] } } },
    { t: 0.14, p: { bones: { Spine: [['x', 30]], Chest: [['x', 8]], LArm: [['x', -50], ['y', -16]], RArm: [['x', -50], ['y', 16]], LForeArm: [['x', -50]], RForeArm: [['x', -50]], Head: [['x', -15]] } } },
    { t: 0.36, p: HOLD2 },
  ],
  // under a high kick: one arm up calling for it, eyes on the ball
  callBall: [{ t: 0, p: { bones: { RArm: [['x', -170], ['z', -8]], RForeArm: [['x', -10]], LArm: [['x', -40], ['z', 15]], LForeArm: [['x', -40]], Head: [['x', -45]], Neck: [['x', -10]] } } }],

  // --- kicking (full body). Foot meets the ball at: punt 0.2, grubber 0.18, chip 0.18, place 0.12
  punt: PUNT,
  grubber: GRUB,
  chip: PUNT.map((f) => ({ t: f.t * 0.9, p: f.p })),
  placeKick: PLACE,

  // --- tackling (full body, ends on the ground)
  tackleSide: [
    { t: 0, p: merge(READY, { bones: { LArm: [['x', -60]], RArm: [['x', -60]], Spine: [['x', 22]] }, hips: { dy: -0.24, rot: [['x', 22]] } }) },
    { t: 0.1, p: { bones: { LArm: [['x', -82], ['y', -35]], RArm: [['x', -82], ['y', 35]], LForeArm: [['x', -72]], RForeArm: [['x', -72]], Spine: [['x', 10]], Head: [['x', -30], ['y', 20]], LUpLeg: [['x', -30]], RUpLeg: [['x', 10]], LLeg: [['x', 40]], RLeg: [['x', 30]] }, hips: { dy: -0.32, dz: 0.15, rot: [['x', 45]] } } },
    { t: 0.3, p: { bones: { LArm: [['x', -120], ['y', -35]], RArm: [['x', -120], ['y', 35]], LForeArm: [['x', -60]], RForeArm: [['x', -60]], Head: [['x', -38], ['y', 20]], LUpLeg: [['x', 15]], RUpLeg: [['x', 25]], LLeg: [['x', 35]], RLeg: [['x', 20]] }, hips: { dy: -0.62, dz: 0.4, rot: [['x', 72]] } } },
    { t: 0.5, p: merge(LIE_WRAP, { hips: { dy: -0.8, dz: 0.45, rot: [['x', 88]] } }) },
  ],
  tackleFront: [
    { t: 0, p: merge(READY, { bones: { LArm: [['x', -70]], RArm: [['x', -70]], Spine: [['x', 25]] }, hips: { dy: -0.34, rot: [['x', 32]] } }) },
    { t: 0.1, p: { bones: { LArm: [['x', -100], ['y', -28]], RArm: [['x', -100], ['y', 28]], LForeArm: [['x', -70]], RForeArm: [['x', -70]], Spine: [['x', 12]], Head: [['x', -38], ['y', 22]], LUpLeg: [['x', -20]], RUpLeg: [['x', 15]], LLeg: [['x', 45]], RLeg: [['x', 30]] }, hips: { dy: -0.5, dz: 0.2, rot: [['x', 62]] } } },
    { t: 0.32, p: merge(LIE_WRAP, { hips: { dy: -0.78, dz: 0.35, rot: [['x', 86]] } }) },
    { t: 0.5, p: merge(LIE_WRAP, { hips: { dy: -0.8, dz: 0.35, rot: [['x', 88]] } }) },
  ],
  tackleBehind: [
    { t: 0, p: merge(READY, { bones: { LArm: [['x', -75]], RArm: [['x', -75]] }, hips: { dy: -0.12, rot: [['x', 20]] } }) },
    { t: 0.1, p: { bones: { LArm: [['x', -95], ['y', -38]], RArm: [['x', -95], ['y', 38]], LForeArm: [['x', -85]], RForeArm: [['x', -85]], Head: [['x', -15], ['y', 25]], LUpLeg: [['x', 10]], RUpLeg: [['x', 25]], LLeg: [['x', 30]], RLeg: [['x', 45]] }, hips: { dy: -0.1, dz: 0.25, rot: [['x', 32]] } } },
    { t: 0.3, p: { bones: { LArm: [['x', -110], ['y', -35]], RArm: [['x', -110], ['y', 35]], LForeArm: [['x', -70]], RForeArm: [['x', -70]], Head: [['x', -30], ['y', 25]], LUpLeg: [['x', 15]], RUpLeg: [['x', 20]], LLeg: [['x', 25]] }, hips: { dy: -0.48, dz: 0.5, rot: [['x', 62]] } } },
    { t: 0.5, p: merge(LIE_WRAP, { hips: { dy: -0.8, dz: 0.6, rot: [['x', 88]] } }) },
  ],
  ankleTap: [
    { t: 0, p: merge(READY, { bones: { RArm: [['x', -120]], LArm: [['x', -60]] }, hips: { dy: -0.3, rot: [['x', 40]] } }) },
    { t: 0.14, p: { bones: { RArm: [['x', -178], ['z', -5]], LArm: [['x', -140], ['z', 20]], RForeArm: [['x', 0]], LForeArm: [['x', -30]], Head: [['x', -45]], LUpLeg: [['x', 12]], RUpLeg: [['x', 4]] }, hips: { dy: -0.5, dz: 0.35, rot: [['x', 80]] } } },
    { t: 0.32, p: merge(LIE_FRONT, { bones: { RArm: [['x', -178]], LArm: [['x', -130], ['z', 25]] }, hips: { dy: -0.8, dz: 0.5, rot: [['x', 88]] } }) },
    { t: 0.5, p: merge(LIE_FRONT, { hips: { dy: -0.8, dz: 0.5, rot: [['x', 88]] } }) },
  ],
  smother: [
    { t: 0, p: merge(READY, { bones: { LArm: [['x', -70]], RArm: [['x', -70]] } }) },
    { t: 0.12, p: { bones: { LArm: [['x', -88], ['y', -42]], RArm: [['x', -88], ['y', 42]], LForeArm: [['x', -95]], RForeArm: [['x', -95]], Spine: [['x', 12]], Head: [['x', -10], ['y', 20]], LUpLeg: [['x', -25]], RUpLeg: [['x', 10]], LLeg: [['x', 30]], RLeg: [['x', 20]] }, hips: { dy: -0.1, dz: 0.12, rot: [['x', 10]] } } },
    { t: 0.6, p: { bones: { LArm: [['x', -85], ['y', -45]], RArm: [['x', -85], ['y', 45]], LForeArm: [['x', -100]], RForeArm: [['x', -100]], Spine: [['x', 16]], Head: [['x', -10], ['y', 20]], LUpLeg: [['x', -35]], RUpLeg: [['x', 20]], LLeg: [['x', 35]], RLeg: [['x', 25]] }, hips: { dy: -0.12, dz: 0.2, rot: [['x', 14]] } } },
  ],
  dive: [
    { t: 0, p: merge(READY, { bones: { LArm: [['x', -110]], RArm: [['x', -110]], Spine: [['x', 25]] }, hips: { dy: -0.25, rot: [['x', 40]] } }) },
    { t: 0.14, p: { bones: { LArm: [['x', -172], ['z', 12]], RArm: [['x', -172], ['z', -12]], LForeArm: [['x', -6]], RForeArm: [['x', -6]], Head: [['x', -45]], LUpLeg: [['x', 8]], RUpLeg: [['x', 14]], LLeg: [['x', 10]], RLeg: [['x', 25]] }, hips: { dy: -0.32, dz: 0.3, rot: [['x', 80]] } } },
    { t: 0.3, p: merge(LIE_FRONT, { bones: { Head: [['x', -45]] }, hips: { dy: -0.8, dz: 0.45, rot: [['x', 88]] } }) },
    { t: 0.6, p: merge(LIE_FRONT, { hips: { dy: -0.8, dz: 0.45, rot: [['x', 88]] } }) },
  ],

  // --- being tackled (full body, ends on the ground with the ball placed back)
  hitBack: [
    { t: 0, p: HOLD2 },
    { t: 0.08, p: merge(HOLD2, { bones: { Spine: [['x', 28]], Chest: [['x', 8]], Head: [['x', 25]], LUpLeg: [['x', -20]], RUpLeg: [['x', -10]] }, hips: { dz: -0.12, rot: [['x', -8]] } }) },
    { t: 0.26, p: merge(HOLD2, { bones: { Spine: [['x', 25]], Head: [['x', 15]], LUpLeg: [['x', -55]], RUpLeg: [['x', -40]], LLeg: [['x', 35]], RLeg: [['x', 25]] }, hips: { dy: -0.36, dz: -0.45, rot: [['x', -45]] } }) },
    { t: 0.45, p: merge(LIE_BACK, { bones: { LUpLeg: [['x', -18]], RUpLeg: [['x', -8]], LLeg: [['x', 25]] }, hips: { dy: -0.8, dz: -0.6, rot: [['x', -86]] } }) },
    { t: 0.75, p: merge(LIE_BACK_PLACE, { hips: { dy: -0.8, dz: -0.6, rot: [['x', -88]] } }) },
  ],
  hitFwd: [
    { t: 0, p: HOLD2 },
    { t: 0.08, p: merge(HOLD2, { bones: { Spine: [['x', -8]], Head: [['x', -20]], LUpLeg: [['x', 15]], RUpLeg: [['x', 12]] }, hips: { dz: 0.1, rot: [['x', 18]] } }) },
    { t: 0.26, p: { bones: { LArm: [['x', -110], ['z', 15]], RArm: [['x', -100], ['z', -10]], LForeArm: [['x', -40]], RForeArm: [['x', -40]], Head: [['x', -35]], LUpLeg: [['x', 15]], RUpLeg: [['x', 20]], LLeg: [['x', 20]], RLeg: [['x', 35]] }, hips: { dy: -0.42, dz: 0.4, rot: [['x', 55]] } } },
    { t: 0.45, p: merge(LIE_FRONT, { hips: { dy: -0.8, dz: 0.55, rot: [['x', 88]] } }) },
    { t: 0.75, p: merge(LIE_FRONT_PLACE, { hips: { dy: -0.8, dz: 0.55, rot: [['x', 88]] } }) },
  ],
  hitSideR: [
    { t: 0, p: HOLD2 },
    { t: 0.1, p: merge(HOLD2, { bones: { Spine: [['z', -12], ['x', 10]], Head: [['z', -15]], LUpLeg: [['z', 12]] }, hips: { dy: -0.04, rot: [['z', 14]] } }) },
    { t: 0.28, p: merge(HOLD2, { bones: { Spine: [['z', -15]], LUpLeg: [['z', 18], ['x', -30]], RUpLeg: [['x', -20]], LLeg: [['x', 30]] }, hips: { dy: -0.42, rot: [['z', 58]] } }) },
    { t: 0.5, p: merge(LIE_BACK, { hips: { dy: -0.8, rot: [['z', 25], ['x', -82]] } }) },
    { t: 0.75, p: LIE_BACK_PLACE },
  ],
  stumble: [
    { t: 0, p: IDLE },
    { t: 0.1, p: { bones: { Spine: [['x', 24], ['z', 10]], Chest: [['x', 6]], LArm: [['z', 55], ['x', -20]], RArm: [['z', -25], ['x', -40]], Head: [['x', -15]] } } },
    { t: 0.26, p: { bones: { Spine: [['x', 14], ['z', -6]], LArm: [['z', 35]], RArm: [['x', -30]] } } },
    { t: 0.45, p: IDLE },
  ],

  // --- on the ground and back up
  lying: [{ t: 0, p: LIE_FRONT }],
  lieFront: [{ t: 0, p: LIE_FRONT }],
  lieBack: [{ t: 0, p: LIE_BACK }],
  lieFrontPlace: [{ t: 0, p: LIE_FRONT_PLACE }, { t: 1.4, p: merge(LIE_FRONT_PLACE, { hips: { dy: -0.79, rot: [['x', 87]] } }) }, { t: 2.8, p: LIE_FRONT_PLACE }],
  lieBackPlace: [{ t: 0, p: LIE_BACK_PLACE }, { t: 1.4, p: merge(LIE_BACK_PLACE, { hips: { dy: -0.79, rot: [['x', -87]] } }) }, { t: 2.8, p: LIE_BACK_PLACE }],
  lieWrap: [{ t: 0, p: LIE_WRAP }],
  getupFront: [
    { t: 0, p: LIE_FRONT },
    { t: 0.2, p: { bones: { LArm: [['x', -70], ['z', 12]], RArm: [['x', -70], ['z', -12]], LForeArm: [['x', -40]], RForeArm: [['x', -40]], Head: [['x', -40]], LUpLeg: [['x', -60]], LLeg: [['x', 100]], RUpLeg: [['x', 5]], RLeg: [['x', 20]] }, hips: { dy: -0.62, rot: [['x', 68]] } } },
    { t: 0.42, p: { bones: { Spine: [['x', 30]], LArm: [['x', -30], ['z', 15]], RArm: [['x', -45], ['z', -10]], LForeArm: [['x', -40]], RForeArm: [['x', -50]], Head: [['x', -25]], LUpLeg: [['x', -95]], LLeg: [['x', 100]], RUpLeg: [['x', 10]], RLeg: [['x', 105]] }, hips: { dy: -0.42, rot: [['x', 18]] } } },
    { t: 0.66, p: merge(READY, { bones: { Spine: [['x', 20]], LUpLeg: [['x', -45]], RUpLeg: [['x', -20]], LLeg: [['x', 55]], RLeg: [['x', 40]] }, hips: { dy: -0.16 } }) },
    { t: 0.9, p: IDLE },
  ],
  getupBack: [
    { t: 0, p: LIE_BACK },
    { t: 0.22, p: { bones: { Spine: [['x', 55]], Chest: [['x', 15]], LArm: [['x', 35], ['z', 25]], RArm: [['x', 35], ['z', -25]], Head: [['x', 15]], LUpLeg: [['x', -75]], RUpLeg: [['x', -60]], LLeg: [['x', 115]], RLeg: [['x', 100]] }, hips: { dy: -0.74, rot: [['x', -22]] } } },
    { t: 0.45, p: { bones: { Spine: [['x', 30]], LArm: [['x', -30], ['z', 15]], RArm: [['x', -45], ['z', -10]], LForeArm: [['x', -40]], RForeArm: [['x', -50]], Head: [['x', -25]], LUpLeg: [['x', -95]], LLeg: [['x', 100]], RUpLeg: [['x', 10]], RLeg: [['x', 105]] }, hips: { dy: -0.42, rot: [['x', 18]] } } },
    { t: 0.68, p: merge(READY, { bones: { Spine: [['x', 20]], LUpLeg: [['x', -45]], RUpLeg: [['x', -20]], LLeg: [['x', 55]], RLeg: [['x', 40]] }, hips: { dy: -0.16 } }) },
    { t: 0.92, p: IDLE },
  ],

  // --- packs: scrum, ruck, maul (bases)
  scrumCrouch: [{ t: 0, p: merge(PACK(34, -0.2, -62, 78), { bones: { LArm: [['x', -35], ['z', 10]], RArm: [['x', -35], ['z', -10]], LForeArm: [['x', -40]], RForeArm: [['x', -40]], Head: [['x', -25]] } }) }],
  scrumBind: [{ t: 0, p: SCRUM }, { t: 0.8, p: merge(SCRUM, { hips: { dy: -0.25, dz: 0.03, rot: [['x', 79]] } }) }, { t: 1.6, p: SCRUM }],
  scrumPush: [
    { t: 0, p: SCRUM },
    { t: 0.22, p: step(SCRUM, 'L', 1) },
    { t: 0.44, p: SCRUM },
    { t: 0.66, p: step(SCRUM, 'R', 1) },
    { t: 0.88, p: SCRUM },
  ],
  ruckBind: [
    { t: 0, p: merge(PACK(70, -0.34, -70, 78), BIND_ARMS) },
    { t: 0.5, p: step(merge(PACK(72, -0.35, -70, 78), BIND_ARMS), 'L', 0.6) },
    { t: 1, p: merge(PACK(70, -0.34, -70, 78), BIND_ARMS) },
  ],
  jackal: [
    { t: 0, p: { bones: { LUpLeg: [['x', -92], ['z', 14]], RUpLeg: [['x', -92], ['z', -14]], LLeg: [['x', 105]], RLeg: [['x', 105]], Spine: [['x', 34]], Chest: [['x', 10]], LArm: [['x', -62], ['z', -6]], RArm: [['x', -62], ['z', 6]], LForeArm: [['x', -8]], RForeArm: [['x', -8]], Neck: [['x', -10]], Head: [['x', -25]] }, hips: { dy: -0.36, rot: [['x', 52]] } } },
    { t: 0.4, p: { bones: { LUpLeg: [['x', -95], ['z', 14]], RUpLeg: [['x', -90], ['z', -14]], LLeg: [['x', 108]], RLeg: [['x', 102]], Spine: [['x', 30], ['y', 6]], Chest: [['x', 10]], LArm: [['x', -66], ['z', -6]], RArm: [['x', -58], ['z', 6]], LForeArm: [['x', -12]], RForeArm: [['x', -4]], Neck: [['x', -10]], Head: [['x', -25]] }, hips: { dy: -0.38, rot: [['x', 50]] } } },
    { t: 0.8, p: { bones: { LUpLeg: [['x', -92], ['z', 14]], RUpLeg: [['x', -92], ['z', -14]], LLeg: [['x', 105]], RLeg: [['x', 105]], Spine: [['x', 34]], Chest: [['x', 10]], LArm: [['x', -62], ['z', -6]], RArm: [['x', -62], ['z', 6]], LForeArm: [['x', -8]], RForeArm: [['x', -8]], Neck: [['x', -10]], Head: [['x', -25]] }, hips: { dy: -0.36, rot: [['x', 52]] } } },
  ],
  clearout: [
    { t: 0, p: merge(PACK(55, -0.26, -65, 70), BIND_ARMS) },
    { t: 0.12, p: { bones: { RArm: [['x', -95], ['y', 25]], RForeArm: [['x', -70]], LArm: [['x', -60], ['z', 30]], LForeArm: [['x', -50]], Spine: [['x', 10]], Head: [['x', -45], ['y', -15]], LUpLeg: [['x', -40]], LLeg: [['x', 30]], RUpLeg: [['x', -5]], RLeg: [['x', 20]] }, hips: { dy: -0.26, dz: 0.3, rot: [['x', 62]] } } },
    { t: 0.32, p: { bones: { RArm: [['x', -100], ['y', 30]], RForeArm: [['x', -75]], LArm: [['x', -70], ['z', 30]], LForeArm: [['x', -50]], Spine: [['x', 10]], Head: [['x', -45], ['y', -15]], LUpLeg: [['x', 0]], LLeg: [['x', 25]], RUpLeg: [['x', -60]], RLeg: [['x', 50]] }, hips: { dy: -0.3, dz: 0.6, rot: [['x', 68]] } } },
    { t: 0.55, p: merge(PACK(70, -0.34, -70, 78), BIND_ARMS) },
  ],
  maulBind: [
    { t: 0, p: merge(PACK(38, -0.14, -55, 45), BIND_ARMS, { bones: { Head: [['x', -25]], Neck: [['x', -8]] } }) },
    { t: 0.3, p: merge(step(PACK(40, -0.15, -55, 45), 'L', 1.2), BIND_ARMS, { bones: { Head: [['x', -25]], Neck: [['x', -8]] } }) },
    { t: 0.6, p: merge(PACK(38, -0.14, -55, 45), BIND_ARMS, { bones: { Head: [['x', -25]], Neck: [['x', -8]] } }) },
    { t: 0.9, p: merge(step(PACK(40, -0.15, -55, 45), 'R', 1.2), BIND_ARMS, { bones: { Head: [['x', -25]], Neck: [['x', -8]] } }) },
    { t: 1.2, p: merge(PACK(38, -0.14, -55, 45), BIND_ARMS, { bones: { Head: [['x', -25]], Neck: [['x', -8]] } }) },
  ],
  maulCarry: [
    { t: 0, p: merge(READY, HOLD2, { bones: { Spine: [['x', 22]], LArm: [['x', -20], ['z', -12], ['y', -25]], RArm: [['x', -20], ['z', 12], ['y', 25]], LForeArm: [['x', -95]], RForeArm: [['x', -95]] }, hips: { dy: -0.16, rot: [['x', 18]] } }) },
    { t: 0.6, p: merge(step(READY, 'L', 1), HOLD2, { bones: { Spine: [['x', 24]], LArm: [['x', -20], ['z', -12], ['y', -25]], RArm: [['x', -20], ['z', 12], ['y', 25]], LForeArm: [['x', -95]], RForeArm: [['x', -95]] }, hips: { dy: -0.17, rot: [['x', 20]] } }) },
    { t: 1.2, p: merge(READY, HOLD2, { bones: { Spine: [['x', 22]], LArm: [['x', -20], ['z', -12], ['y', -25]], RArm: [['x', -20], ['z', 12], ['y', 25]], LForeArm: [['x', -95]], RForeArm: [['x', -95]] }, hips: { dy: -0.16, rot: [['x', 18]] } }) },
  ],

  // --- scrum-half at the base: crouched behind the ball, hands on it, head up
  base: [
    { t: 0, p: { bones: { LUpLeg: [['x', -88], ['z', 18]], RUpLeg: [['x', -80], ['z', -18]], LLeg: [['x', 112]], RLeg: [['x', 100]], Spine: [['x', 38]], Chest: [['x', 12]], Neck: [['x', -12]], Head: [['x', -38], ['y', -10]], LArm: [['x', -58], ['z', -6]], RArm: [['x', -58], ['z', 6]], LForeArm: [['x', -10]], RForeArm: [['x', -10]] }, hips: { dy: -0.4, rot: [['x', 42]] } } },
    { t: 0.7, p: { bones: { LUpLeg: [['x', -88], ['z', 18]], RUpLeg: [['x', -80], ['z', -18]], LLeg: [['x', 112]], RLeg: [['x', 100]], Spine: [['x', 40]], Chest: [['x', 12]], Neck: [['x', -12]], Head: [['x', -38], ['y', 14]], LArm: [['x', -60], ['z', -6]], RArm: [['x', -60], ['z', 6]], LForeArm: [['x', -10]], RForeArm: [['x', -10]] }, hips: { dy: -0.41, rot: [['x', 43]] } } },
    { t: 1.4, p: { bones: { LUpLeg: [['x', -88], ['z', 18]], RUpLeg: [['x', -80], ['z', -18]], LLeg: [['x', 112]], RLeg: [['x', 100]], Spine: [['x', 38]], Chest: [['x', 12]], Neck: [['x', -12]], Head: [['x', -38], ['y', -10]], LArm: [['x', -58], ['z', -6]], RArm: [['x', -58], ['z', 6]], LForeArm: [['x', -10]], RForeArm: [['x', -10]] }, hips: { dy: -0.4, rot: [['x', 42]] } } },
  ],
  // from the base: sweep the ball off the ground and spin it out (full body). Ball leaves at 0.22
  basePassR: [
    { t: 0, p: { bones: { LUpLeg: [['x', -88], ['z', 18]], RUpLeg: [['x', -80], ['z', -18]], LLeg: [['x', 112]], RLeg: [['x', 100]], Spine: [['x', 38], ['y', 20]], Chest: [['x', 12]], Head: [['x', -38], ['y', -25]], LArm: [['x', -58], ['z', -6]], RArm: [['x', -58], ['z', 6]], LForeArm: [['x', -10]], RForeArm: [['x', -10]] }, hips: { dy: -0.4, rot: [['x', 42]] } } },
    { t: 0.12, p: { bones: { LUpLeg: [['x', -60], ['z', 18]], RUpLeg: [['x', -50], ['z', -25]], LLeg: [['x', 80]], RLeg: [['x', 60]], Spine: [['x', 30], ['y', 30]], Chest: [['y', 12]], Head: [['x', -25], ['y', -40]], LArm: [['x', -40], ['z', 20]], RArm: [['x', -55], ['y', 40]], LForeArm: [['x', -30]], RForeArm: [['x', -40]] }, hips: { dy: -0.3, rot: [['x', 30], ['y', 10]] } } },
    { t: 0.22, p: { bones: { LUpLeg: [['x', -40], ['z', 18]], RUpLeg: [['x', -20], ['z', -35]], LLeg: [['x', 60]], RLeg: [['x', 30]], Spine: [['x', 20], ['y', -25]], Chest: [['y', -12]], Head: [['x', -15], ['y', -40]], LArm: [['x', -75], ['y', -45]], RArm: [['x', -70], ['y', -60]], LForeArm: [['x', -8]], RForeArm: [['x', -8]] }, hips: { dy: -0.22, rot: [['x', 18], ['y', -20]] } } },
    { t: 0.42, p: { bones: { LUpLeg: [['x', -25], ['z', 10]], RUpLeg: [['x', -10], ['z', -30]], LLeg: [['x', 40]], RLeg: [['x', 20]], Spine: [['x', 14], ['y', -35]], Head: [['y', -40]], LArm: [['x', -70], ['y', -65]], RArm: [['x', -55], ['y', -75]] }, hips: { dy: -0.12, rot: [['x', 10], ['y', -25]] } } },
    { t: 0.7, p: IDLE },
  ],

  // --- lineout
  lineoutJump: [{ t: 0, p: { bones: { LArm: [['x', -172], ['z', 8]], RArm: [['x', -172], ['z', -8]], LForeArm: [['x', -12]], RForeArm: [['x', -12]], Head: [['x', -32]], LUpLeg: [['x', 4]], RUpLeg: [['x', -4]], LLeg: [['x', 8]], RLeg: [['x', 12]] } } }],
  lift: [{ t: 0, p: { bones: { LUpLeg: [['x', -30], ['z', 10]], RUpLeg: [['x', -10], ['z', -10]], LLeg: [['x', 40]], RLeg: [['x', 25]], Spine: [['x', 6]], LArm: [['x', -160], ['z', -10]], RArm: [['x', -160], ['z', 10]], LForeArm: [['x', -35]], RForeArm: [['x', -35]], Head: [['x', -30]] }, hips: { dy: -0.1, rot: [['x', 6]] } } }],
  liftDip: [{ t: 0, p: merge(READY, { bones: { LUpLeg: [['x', -60]], RUpLeg: [['x', -60]], LLeg: [['x', 80]], RLeg: [['x', 80]], LArm: [['x', -70]], RArm: [['x', -70]], LForeArm: [['x', -50]], RForeArm: [['x', -50]] }, hips: { dy: -0.3, rot: [['x', 15]] } }) }],
  lineoutThrow: [
    { t: 0, p: { bones: { LArm: [['x', -175], ['z', 6]], RArm: [['x', -175], ['z', -6]], LForeArm: [['x', -105]], RForeArm: [['x', -105]], Spine: [['x', -16]], Head: [['x', -10]], LUpLeg: [['x', -20]], LLeg: [['x', 20]] } } },
    { t: 0.16, p: { bones: { LArm: [['x', -150], ['z', 6]], RArm: [['x', -150], ['z', -6]], LForeArm: [['x', -12]], RForeArm: [['x', -12]], Spine: [['x', 10]], Head: [['x', -15]], LUpLeg: [['x', -25]], LLeg: [['x', 25]] } } },
    { t: 0.36, p: { bones: { LArm: [['x', -100], ['z', 6]], RArm: [['x', -100], ['z', -6]], LForeArm: [['x', -6]], RForeArm: [['x', -6]], Spine: [['x', 16]], Head: [['x', -15]] } } },
    { t: 0.65, p: IDLE },
  ],
};

CORE_POSES.hitSideL = mirror(CORE_POSES.hitSideR);
CORE_POSES.basePassL = mirror(CORE_POSES.basePassR);

/** Clips that only move the upper body: they play over the legs (running, standing) as a layer. */
export const UPPER_BODY = ['carryR', 'carryL', 'carry2', 'passR', 'passL', 'longR', 'longL', 'catchChest', 'catchHigh', 'catchLow', 'callBall'] as const;
/** When the ball leaves the hands / meets the boot, in clip seconds. */
export const RELEASE_AT: Record<string, number> = { passR: 0.2, passL: 0.2, longR: 0.26, longL: 0.26, punt: 0.2, grubber: 0.18, chip: 0.18, placeKick: 0.12, basePassR: 0.22, basePassL: 0.22, lineoutThrow: 0.16 };
