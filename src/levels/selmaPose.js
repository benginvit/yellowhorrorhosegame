// Pure helpers behind Selma's 3D (Selma.jsx): what the nails, the anger and the eat sequence
// look like for a given game state. Kept free of three/react so the unit tests can check them.
import { SELMA_NAILS, SELMA_STEPS, SELMA_EAT_MS } from './selmaLayout'

/**
 * State of each of the 5 nails: 'done' (polished), 'current' (the one being fixed) or 'todo'.
 * A nail is polished once its 'polish' step is done (from 'dry' on), all five are in 'won'.
 * Outside 'nails' and 'won' (intro, lost) nothing is marked current.
 */
export function selmaNailStates({ selmaPhase, selmaNail, selmaStep }) {
  const states = []
  for (let i = 0; i < SELMA_NAILS; i++) {
    if (selmaPhase === 'won') states.push('done')
    else if (i < selmaNail) states.push('done')
    else if (i === selmaNail && selmaPhase === 'nails') states.push(SELMA_STEPS.indexOf(selmaStep) >= 2 ? 'done' : 'current')
    else states.push('todo')
  }
  // The nail being dried counts as 'done' (its polish is on); selmaEffectNail still points at it for the air effect.
  return states
}

/** Index of the nail that gets the step effect (file, brush, air), or -1 when there is none. */
export function selmaEffectNail({ selmaPhase, selmaNail }) {
  return selmaPhase === 'nails' ? selmaNail : -1
}

/**
 * Anger look for `selmaMistakes` (0..3; 3 = lost, drawn like 2 until the eat sequence takes over):
 *  red     0..1  how far the skin has gone from her skin colour to bright red
 *  cheeks  0..1  how visible the pink cheeks are
 *  eyes    0..1  how much the eyes have narrowed (eye height scale = 1 - 0.6 * eyes)
 *  brows   rad   tilt of the eyebrows (inner ends down)
 *  mouth   'smile' | 'pressed' | 'snarl'
 *  twitch  0..1  amplitude of the per-frame twitching
 */
export function selmaAnger(selmaMistakes) {
  const m = Math.max(0, Math.min(3, Math.round(selmaMistakes || 0)))
  if (m === 0) return { red: 0, cheeks: 0, eyes: 0, brows: 0, mouth: 'smile', twitch: 0 }
  if (m === 1) return { red: 0.15, cheeks: 1, eyes: 0.2, brows: 0.25, mouth: 'pressed', twitch: 0 }
  return { red: 1, cheeks: 1, eyes: 0.75, brows: 0.6, mouth: 'snarl', twitch: 1 }
}

export const SELMA_SHAKE_S = 0.45 // s of the shake after every mistake
/** Amplitude (0..1) of the shake `since` seconds after a mistake: a sharp start that dies out over SELMA_SHAKE_S. */
export function selmaShake(since) {
  if (since < 0 || since >= SELMA_SHAKE_S) return 0
  return 1 - since / SELMA_SHAKE_S
}

// The eat sequence ('lost'), as fractions of SELMA_EAT_MS: she rises, the mouth grows, she lunges and snaps.
export const EAT_RISE_END = 0.2 // standing by here
export const EAT_GROW_END = 0.5 // the jaw has reached full size
export const EAT_LUNGE_END = 0.9 // the jaw fills the camera from here; the last 10 % is snapping in place
export const EAT_SNAP_HZ = 4 // bites per second during the lunge

/**
 * Pose of the eat sequence `sinceLost` seconds after 'lost' (clamped to the sequence length):
 *  stand  0..1  0 = sitting, 1 = standing
 *  jaw    0..1  size of the mouth: 0 = her normal mouth, 1 = the full jaw
 *  lunge  0..1  0 = at her seat, 1 = at the camera
 *  bite   0..1  how open the jaw is (1 = wide); snaps once the lunge has started
 */
export function selmaEatPose(sinceLost) {
  const total = SELMA_EAT_MS / 1000
  const f = Math.max(0, Math.min(1, sinceLost / total))
  const ramp = (a, b) => Math.max(0, Math.min(1, (f - a) / (b - a)))
  const stand = ramp(0, EAT_RISE_END)
  const jaw = ramp(EAT_RISE_END * 0.5, EAT_GROW_END)
  const lunge = ramp(EAT_GROW_END, EAT_LUNGE_END)
  // Wide open while the jaw grows, then snapping (never fully closed: the teeth stay in view), wide open at the end.
  let bite = 1
  if (f > EAT_GROW_END) {
    const snaps = (f - EAT_GROW_END) * total * EAT_SNAP_HZ
    bite = f >= EAT_LUNGE_END ? 1 : 0.35 + 0.65 * Math.abs(Math.sin(snaps * Math.PI))
  }
  return { stand, jaw, lunge, bite }
}
