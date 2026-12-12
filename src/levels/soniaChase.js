// Sonia's chase cycle (level 6): run -> windup -> flip -> land -> run ... as a pure, step-based state
// machine. No Three.js, no React, no time source: SoniaChaser.jsx steps it once per frame with the
// frame's dt and the player's position, the unit tests step it with fixed numbers.
//
//   run     she runs straight at the player at `speed` x speedFactor (RUN_MS).
//   windup  she stands still, taking off (WINDUP_MS / speedFactor). When it ends the player's position
//           at that moment is the flip target (clamped to FLIP_ARC_LENGTH from her and to the hall).
//   flip    she moves along a parabola from the takeoff spot to the target in FLIP_MS, FLIP_ARC_HEIGHT
//           high at the top, spinning SONIA_TRICK_SPINS[trick] turns. The trick is drawn per jump.
//   land    she stands still on the target (LAND_PAUSE_MS / speedFactor): the player's chance to run past.
//
// Contact: within SONIA_CATCH_DISTANCE of the player (horizontally) while she is low (y <= SONIA_CATCH_MAX_Y)
// the step returns `hit: true`, then not again for SONIA_DAMAGE_COOLDOWN_MS. The caller applies the damage.
//
// A step covers any dt: motion boundaries inside the step are handled in order, so the result does not
// depend on the step size (the frozen e2e clock steps 100 ms at a time).
import {
  SONIA_START, SONIA_BOUNDS, RUN_MS, WINDUP_MS, FLIP_MS, LAND_PAUSE_MS, FLIP_ARC_LENGTH, FLIP_ARC_HEIGHT,
  SONIA_TRICKS, SONIA_TRICK_SPINS, SONIA_CATCH_DISTANCE, SONIA_CATCH_MAX_Y, SONIA_DAMAGE_COOLDOWN_MS,
} from './soniaLayout'

export const SONIA_MOTIONS = ['run', 'windup', 'flip', 'land']

/** Duration (ms) of each motion at `speedFactor` (soniaSpeedFactor of the wrong doors): the pauses shrink, the flip does not. */
export function soniaMotionDurations(speedFactor = 1) {
  const f = Math.max(1e-6, speedFactor)
  return { run: RUN_MS, windup: WINDUP_MS / f, flip: FLIP_MS, land: LAND_PAUSE_MS / f }
}

/** Yaw (rotation about y) that points a character's local +z at (dx, dz) from it, as Object3D.lookAt does for non-cameras. */
const yawToward = (dx, dz, fallback) => (dx === 0 && dz === 0 ? fallback : Math.atan2(dx, dz))

const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

/** A trick drawn with `random` (() => [0, 1)). */
export function pickSoniaTrick(random = Math.random) {
  return SONIA_TRICKS[Math.min(SONIA_TRICKS.length - 1, Math.max(0, Math.floor(random() * SONIA_TRICKS.length)))]
}

/**
 * The initial chase state: standing at `start` (floor level), about to run. Fields (all plain values, the
 * object is replaced every step, never mutated):
 *   motion     'run' | 'windup' | 'flip' | 'land'
 *   t          progress 0..1 inside the current motion (the animation input for stage 2)
 *   elapsedMs  ms spent in the current motion
 *   position   [x, y, z]; y > 0 only during 'flip'
 *   yaw        radians, see yawToward: she faces the player while running and winding up, her flight direction in the air
 *   trick      'volt' | 'skruv' | 'dubbelskruv' of the current / last jump (null before the first)
 *   spin       radians turned so far in the current flip (0 outside 'flip')
 *   from, to   [x, z] takeoff spot and target of the current / last flip
 *   hit        true on a step in which she caught the player (apply the damage), see above
 *   cooldownMs ms until she can hit again
 *   jumps      number of flips started
 */
export function createSoniaChase({ start = SONIA_START, yaw = 0 } = {}) {
  return {
    motion: 'run', t: 0, elapsedMs: 0,
    position: [start[0], 0, start[2]], yaw,
    trick: null, spin: 0, from: [start[0], start[2]], to: [start[0], start[2]],
    hit: false, cooldownMs: 0, jumps: 0,
  }
}

/**
 * Advances the chase by `dtMs`. `player` is { x, z } (the camera). `speed` is the level's speed (units/s, 2.4),
 * `speedFactor` soniaSpeedFactor(wrong doors), `bounds` the rectangle she stays inside, `random` the trick source.
 * Returns the next state (see createSoniaChase); `state` is not mutated. dtMs <= 0 only updates `hit` / the cooldown.
 */
export function stepSoniaChase(state, dtMs, player, { speed = 2.4, speedFactor = 1, bounds = SONIA_BOUNDS, random = Math.random } = {}) {
  const durations = soniaMotionDurations(speedFactor)
  let { motion, elapsedMs, trick, spin, jumps } = state
  let [x, y, z] = state.position
  let yaw = state.yaw
  let from = state.from
  let to = state.to
  let remaining = Math.max(0, dtMs)

  const faceThePlayer = () => { yaw = yawToward(player.x - x, player.z - z, yaw) }

  while (remaining > 0) {
    const duration = durations[motion]
    const left = Math.max(0, duration - elapsedMs)
    const step = Math.min(remaining, left)
    remaining -= step
    elapsedMs += step

    if (motion === 'run') {
      const dx = player.x - x
      const dz = player.z - z
      const dist = Math.hypot(dx, dz)
      if (dist > 1e-6) {
        const move = Math.min(dist, speed * speedFactor * (step / 1000))
        x += (dx / dist) * move
        z += (dz / dist) * move
      }
      faceThePlayer()
    } else if (motion === 'windup') {
      faceThePlayer()
    } else if (motion === 'flip') {
      const p = duration > 0 ? clampTo(elapsedMs / duration, 0, 1) : 1
      x = from[0] + (to[0] - from[0]) * p
      z = from[1] + (to[1] - from[1]) * p
      y = FLIP_ARC_HEIGHT * 4 * p * (1 - p)
      spin = p * Math.PI * 2 * (SONIA_TRICK_SPINS[trick] ?? 1)
    } // land: nothing moves

    if (elapsedMs >= duration) {
      elapsedMs = 0
      if (motion === 'run') {
        motion = 'windup'
      } else if (motion === 'windup') {
        // Takeoff: aim at where the player is now, at most FLIP_ARC_LENGTH away, inside the hall.
        let tx = player.x
        let tz = player.z
        const dx = tx - x
        const dz = tz - z
        const dist = Math.hypot(dx, dz)
        if (dist > FLIP_ARC_LENGTH) {
          tx = x + (dx / dist) * FLIP_ARC_LENGTH
          tz = z + (dz / dist) * FLIP_ARC_LENGTH
        }
        tx = clampTo(tx, bounds.minX, bounds.maxX)
        tz = clampTo(tz, bounds.minZ, bounds.maxZ)
        from = [x, z]
        to = [tx, tz]
        trick = pickSoniaTrick(random)
        yaw = yawToward(tx - x, tz - z, yaw)
        spin = 0
        jumps += 1
        motion = 'flip'
      } else if (motion === 'flip') {
        x = to[0]
        z = to[1]
        y = 0
        spin = 0
        motion = 'land'
      } else {
        motion = 'run'
      }
    }
  }

  x = clampTo(x, bounds.minX, bounds.maxX)
  z = clampTo(z, bounds.minZ, bounds.maxZ)

  // Contact and cooldown (also on a zero step, so a frozen Sonia next to the player still counts once).
  let cooldownMs = Math.max(0, state.cooldownMs - Math.max(0, dtMs))
  let hit = false
  if (cooldownMs <= 0 && y <= SONIA_CATCH_MAX_Y && Math.hypot(player.x - x, player.z - z) < SONIA_CATCH_DISTANCE) {
    hit = true
    cooldownMs = SONIA_DAMAGE_COOLDOWN_MS
  }

  const duration = durations[motion]
  return {
    motion, t: duration > 0 ? clampTo(elapsedMs / duration, 0, 1) : 1, elapsedMs,
    position: [x, y, z], yaw,
    trick, spin, from, to,
    hit, cooldownMs, jumps,
  }
}
