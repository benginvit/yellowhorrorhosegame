// Layout and rules contract for Selma's room (level 5, Selma). Shared by the placeholder
// scene in Game.jsx and the stage 2 environment / Selma / timing UI / sound work.
// All positions are [x, y, z] in world units (y = floor level), the player's eye height is
// 1.6. Selma sits at the far end (-z); the player stands in front of her on +z and looks
// toward -z (yaw 0). The player may look around and walk a little, but never leaves the room.

export const SELMA_NAILS = 5
export const SELMA_MAX_MISTAKES = 3
// Order of the moments per nail.
export const SELMA_STEPS = ['file', 'polish', 'dry']

// Timing moment: a marker sweeps across a bar and the player acts (E / tap) while it is inside
// the green field. A miss is one mistake. Per nail (0-based) the marker gets faster and the field narrower.
export const SELMA_MARKER_SPEED_FIRST = 0.8 // bar lengths per second on nail 1 (a full sweep 0 -> 1 takes 1.25 s)
export const SELMA_MARKER_SPEED_LAST = 1.6 // on the last nail
export const SELMA_FIELD_WIDTH_FIRST = 0.3 // green field, fraction of the bar, on nail 1
export const SELMA_FIELD_WIDTH_LAST = 0.12 // on the last nail

/** Timing of the moments of nail `nail` (0..SELMA_NAILS-1, clamped): { markerSpeed, fieldWidth }. Linear in `nail`. */
export function selmaTiming(nail) {
  const t = Math.min(SELMA_NAILS - 1, Math.max(0, nail)) / (SELMA_NAILS - 1)
  return {
    markerSpeed: SELMA_MARKER_SPEED_FIRST + (SELMA_MARKER_SPEED_LAST - SELMA_MARKER_SPEED_FIRST) * t,
    fieldWidth: SELMA_FIELD_WIDTH_FIRST + (SELMA_FIELD_WIDTH_LAST - SELMA_FIELD_WIDTH_FIRST) * t,
  }
}

// Selma's voice clips (public/sounds/<lang>/selma-<action>.m4a) -> translation key of the line (caption and synthetic fallback).
export const SELMA_LINE_KEYS = { intro: 'selmaLineIntro', fail1: 'selmaLineFail1', fail2: 'selmaLineFail2', lose: 'selmaLineLose', win: 'selmaLineWin' }

// Smallest distance (fraction of the bar) between the green field and either end of the bar, so the marker's start (0) is never inside it.
export const SELMA_FIELD_MARGIN = 0.1

/** Marker position 0..1 after `elapsedMs` of one moment: it sweeps 0 -> 1 -> 0 ... at `markerSpeed` bar lengths per second. */
export function selmaMarkerPos(elapsedMs, markerSpeed) {
  const p = ((elapsedMs / 1000) * markerSpeed) % 2
  return p <= 1 ? p : 2 - p
}

/**
 * Where the green field starts (0..1 of the bar) for a moment: a fixed pseudo-random spot per nail, step and attempt
 * (`attempt` = mistakes so far, so a repeated moment gets a new spot), identical in every run for the tests.
 */
export function selmaFieldStart(nail, step, attempt, fieldWidth) {
  const n = nail * 31 + Math.max(0, SELMA_STEPS.indexOf(step)) * 7 + attempt * 13 + 5
  const unit = ((Math.sin(n * 12.9898) * 43758.5453) % 1 + 1) % 1
  const min = SELMA_FIELD_MARGIN
  const max = 1 - SELMA_FIELD_MARGIN - fieldWidth
  return min + (max - min) * unit
}

/** True when marker position `pos` is inside the green field [start, start + width]. */
export const selmaInField = (pos, start, width) => pos >= start && pos <= start + width

// 'intro' lasts this long (ms) before 'nails' starts (Selma: "Fixa mina naglar!").
export const SELMA_INTRO_MS = 4000
// From the 3rd mistake ('lost') to the jumpscare and game over (ms): Selma's mouth grows and she lunges.
export const SELMA_EAT_MS = 3000
// From 'won' to levelComplete (ms).
export const SELMA_WON_MS = 3000

export const PLAYER_START = [0, 1.6, 1.4]
export const PLAYER_START_YAW = 0

// Room shell: centre planes of the four walls (the meshes sit on them; floor and ceiling span the same rectangle).
export const SELMA_ROOM = { minX: -3, maxX: 3, minZ: -3, maxZ: 3 }
export const SELMA_WALL = 0.2
// Rectangle the player is kept inside (inside the walls, with margin for the player's circle).
export const SELMA_BOUNDS = { minX: -2.5, maxX: 2.5, minZ: -1.2, maxZ: 2.5 }

// Selma's chair and where her hand lies (on the table between her and the player) for the nail close-ups.
export const SELMA_SEAT_POS = [0, 0, -1.8]
// Facing: toward the player (+z).
export const SELMA_FACING = [0, 0, 1]
export const SELMA_HAND_POS = [0, 0.8, -0.9]
// The table the hand lies on (placeholder box; w along x, d along z).
export const SELMA_TABLE = { position: [0, 0, -0.9], w: 1.6, d: 0.7 }

/**
 * Pure state transition for one timing moment. `state` needs { selmaPhase, selmaNail, selmaStep, selmaMistakes }.
 * Anything outside 'nails' is returned unchanged.
 *  - hit: next step; after the last step the next nail (step 'file'); after the last nail 'won'.
 *  - miss: selmaMistakes + 1 (the moment is repeated); the 3rd mistake gives 'lost'.
 */
export function applySelmaStepResult(state, hit) {
  if (state.selmaPhase !== 'nails') return state
  if (!hit) {
    const selmaMistakes = state.selmaMistakes + 1
    return { ...state, selmaMistakes, selmaPhase: selmaMistakes >= SELMA_MAX_MISTAKES ? 'lost' : 'nails' }
  }
  const stepIndex = SELMA_STEPS.indexOf(state.selmaStep)
  if (stepIndex < 0) {
    console.warn(`applySelmaStepResult: unknown selmaStep ${JSON.stringify(state.selmaStep)}, state unchanged`)
    return state
  }
  if (stepIndex < SELMA_STEPS.length - 1) return { ...state, selmaStep: SELMA_STEPS[stepIndex + 1] }
  if (state.selmaNail >= SELMA_NAILS - 1) return { ...state, selmaPhase: 'won' }
  return { ...state, selmaNail: state.selmaNail + 1, selmaStep: SELMA_STEPS[0] }
}
