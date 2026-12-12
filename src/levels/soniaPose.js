// Pose maths for Sonia's figure (level 6, Sonia.jsx): pure functions of one frame of the chase cycle
// (levels/soniaChase.js: motion, trick, t, spin), so the tricks and the phase blends can be unit tested and
// Sonia.jsx only applies the numbers. No Three.js, no time source.
//
// Two kinds of values come out of soniaPose():
//   direct  pitch, twist, tuck, arch: continuous in t / spin inside the flip and 0 (mod 2 pi) at both ends of
//           it, so they are applied as they are and never jump at a motion boundary.
//   eased   everything else: targets that Sonia.jsx smooths over SONIA_POSE_RATE, so the arms swing from
//           "behind" (windup) to "hugging the knees" (flip) to "up" (land) instead of snapping.
//
// Tricks (SONIA_TRICK_SPINS in soniaLayout.js gives the turns, the chase gives `spin` in radians):
//   volt         somersault: the body tucks (knees to the chest, arms round the shins) and rotates `spin`
//                about the sideways axis (pitch), forward, over the top.
//   skruv        twist: the body stays straight (layout, a slight arch, arms crossed on the chest, toes
//                pointed) and rotates `spin` about the long axis (twist), one turn.
//   dubbelskruv  the same, two turns (spin reaches 4 pi).
import { SONIA_TRICK_SPINS } from './soniaLayout'

/** 1/s: how fast the eased pose values follow their targets (exponential smoothing). */
export const SONIA_POSE_RATE = 11
/** Leg swing while running: radians per world unit run, and the amplitude (rad). */
export const SONIA_RUN_CYCLE = 6.5
export const SONIA_RUN_SWING = 0.9
/** Fraction of the landing pause after which she turns her head to the player (she lands looking ahead). */
export const SONIA_HEAD_TURN_AT = 0.35
/** Fraction of the landing pause over which the knees absorb the landing and straighten. */
export const SONIA_LAND_ABSORB = 0.3
/** Arm pitch of the gymnast's landing salute (rad, 0 = hanging, pi = straight up). */
export const SONIA_SALUTE_ARMS = 2.75

export const SONIA_POSE_DIRECT = ['pitch', 'twist', 'tuck', 'arch']
export const SONIA_POSE_EASED = ['crouch', 'lean', 'armPitch', 'elbow', 'spread', 'armYaw', 'headFollow', 'run', 'tilt', 'legSpread', 'point']

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const smooth = (x) => {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}

/** The rotation axis of a trick: 'pitch' (sideways axis, volt) or 'twist' (long axis, skruv / dubbelskruv); null for none. */
export function soniaTrickAxis(trick) {
  if (!trick) return null
  return trick === 'volt' ? 'pitch' : 'twist'
}

/** Full turns of a trick (SONIA_TRICK_SPINS), 0 for none. */
export const soniaTrickTurns = (trick) => SONIA_TRICK_SPINS[trick] ?? 0

/**
 * Tuck 0..1 over a volt (t = progress in the flip): 0 at takeoff and landing, 1 for the middle half of the
 * flight, with smooth ramps in between, so the body is straight when she leaves the floor and when she lands.
 */
export function soniaTuck(t) {
  if (t <= 0 || t >= 1) return 0 // exactly 0 at the ends (sin(pi) is not quite 0)
  return smooth(Math.sin(Math.PI * t) * 1.6)
}

/** Leg swing (rad) after `dist` world units run: the left leg; the right leg gets the negative. */
export const soniaRunSwing = (dist) => Math.sin(dist * SONIA_RUN_CYCLE) * SONIA_RUN_SWING

/**
 * Pose values for one chase frame `{ motion, trick, t, spin }` (see the header). All angles in radians.
 *   pitch, twist   rotation of the whole body about its centre: the trick (direct)
 *   tuck           0..1 how tucked the body is (direct)
 *   arch           layout arch of a twist (direct)
 *   crouch         0..1 knees bent, hips lowered (windup, the landing)
 *   lean           torso pitch forward (+)
 *   armPitch       shoulder pitch, 0 hanging, + forward / up, - behind the back
 *   elbow          elbow bend
 *   spread         arms out to the sides (+) or in across the body (-)
 *   armYaw         upper arm turned in across the chest (crossed arms)
 *   headFollow     0..1 how much the head turns to the player
 *   run            0..1 the running leg / arm swing is on
 *   tilt           head tilt to the side (the look after the landing)
 *   legSpread      feet apart (the landing)
 *   point          0..1 toes pointed (in the air)
 */
export function soniaPose({ motion, trick, t = 0, spin = 0 }) {
  const flip = motion === 'flip'
  const volt = flip && trick === 'volt'
  const twisting = flip && !volt
  const tuck = volt ? soniaTuck(t) : 0
  const arch = twisting ? Math.sin(Math.PI * clamp(t, 0, 1)) * 0.3 : 0
  const pitch = volt ? spin : 0
  const twist = twisting ? spin : 0

  const p = { pitch, twist, tuck, arch, crouch: 0, lean: 0, armPitch: 0.15, elbow: 0.3, spread: 0.1, armYaw: 0, headFollow: 1, run: 0, tilt: 0, legSpread: 0, point: 0 }
  if (motion === 'run') {
    p.lean = 0.18
    p.run = 1
    p.armPitch = 0.35
    p.elbow = 1.6
    p.spread = 0.12
  } else if (motion === 'windup') {
    p.crouch = 0.65
    p.lean = 0.5
    p.armPitch = -1.3
    p.elbow = 0.35
    p.spread = 0.28
  } else if (volt) {
    p.lean = 0.85 * tuck
    p.armPitch = 1.3 + 0.5 * tuck
    p.elbow = 0.4 + 1.8 * tuck
    p.spread = -0.08
    p.headFollow = 0
    p.point = 1
  } else if (twisting) {
    p.lean = -arch
    p.armPitch = 0.55
    p.elbow = 2.25
    p.spread = -0.35
    p.armYaw = 0.85
    p.headFollow = 0
    p.point = 1
  } else {
    // land: knees absorb, arms up in the salute, then the head turns to the player and tilts
    const absorb = 1 - smooth(t / SONIA_LAND_ABSORB)
    p.crouch = 0.45 * absorb
    p.lean = 0.15 * absorb - 0.08
    p.armPitch = SONIA_SALUTE_ARMS
    p.elbow = 0.15
    p.spread = 0.45
    p.headFollow = smooth((t - SONIA_HEAD_TURN_AT) / 0.2)
    p.tilt = 0.22 * p.headFollow
    p.legSpread = 0.15
  }
  return p
}
