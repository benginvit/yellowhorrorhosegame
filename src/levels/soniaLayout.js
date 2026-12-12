// Layout and rules contract for the gymnastics hall (level 6, Sonia). Shared by the placeholder
// scene in Game.jsx (SoniaHall.jsx, SoniaChaser.jsx), the chase cycle in soniaChase.js and the
// stage 2 environment / Sonia model / UI / sound work.
// All positions are [x, y, z] in world units (y = floor level), the player's eye height is 1.6.
// The player starts at the +z end of the hall and looks toward -z (yaw 0); Sonia starts at the far
// (-z) end. The hall has four doors, one per wall; exactly one of them (soniaCorrectDoor) opens.
// The player may run anywhere inside the hall but never leaves it: the doors are solid wall.

// Hall shell: centre planes of the four walls (the meshes sit on them; floor and ceiling span the same rectangle).
export const SONIA_HALL = { minX: -10, maxX: 10, minZ: -8, maxZ: 8 }
export const SONIA_WALL = 0.3
export const SONIA_HALL_HEIGHT = 6
// Rectangle the player is kept inside (inside the walls, with margin for the player's circle).
export const SONIA_BOUNDS = { minX: -9.4, maxX: 9.4, minZ: -7.4, maxZ: 7.4 }

export const PLAYER_START = [0, 1.6, 5.5]
export const PLAYER_START_YAW = 0
// Where Sonia stands during the intro and starts the chase from (floor level).
export const SONIA_START = [0, 0, -4.5]

// The four doors, index 0-3 = soniaCorrectDoor / soniaTriedDoors. `position` is on the wall's centre
// plane (floor level), `facing` is the unit normal pointing INTO the hall (the side the player sees),
// `wall` names the wall of SONIA_HALL the door sits in. All doors look alike; the clues (stage 2)
// go on the one that is correct.
export const SONIA_DOORS = [
  { index: 0, name: 'north', wall: 'minZ', position: [-4, 0, SONIA_HALL.minZ], facing: [0, 0, 1], width: 1.4, height: 2.3 },
  { index: 1, name: 'east', wall: 'maxX', position: [SONIA_HALL.maxX, 0, -2], facing: [-1, 0, 0], width: 1.4, height: 2.3 },
  { index: 2, name: 'south', wall: 'maxZ', position: [5, 0, SONIA_HALL.maxZ], facing: [0, 0, -1], width: 1.4, height: 2.3 },
  { index: 3, name: 'west', wall: 'minX', position: [SONIA_HALL.minX, 0, 3], facing: [1, 0, 0], width: 1.4, height: 2.3 },
]
// Clues to the correct door (SoniaClues.jsx): a strip of light under it and white chalk (magnesium) marks on its
// handle. Only soniaCorrectDoor gets them. Tweak these after play-testing; sizes in metres, `width` as a fraction
// of the door width.
export const SONIA_CLUES = {
  lightStrip: {
    color: '#fff2c4',
    width: 0.92, // x the door width
    gap: 0.03, // height of the bright line right under the door
    spill: 0.9, // how far the glow reaches into the hall
    spillOpacity: 0.22, // strength of the glow on the floor (0 hides it)
    lightIntensity: 0.35, // the small point light that spills on the floor (0 = none)
    lightDistance: 3,
  },
  chalk: {
    color: '#ffffff',
    opacity: 0.9, // strength of the marks on the handle and the door around it
    size: 1, // scales all marks (1 = about 12 cm streaks)
    marks: 4, // number of smudges around the handle (the handle itself is always dusted)
  },
  // The handle every door has (the chalk sits on the correct door's): `offset` along the door from its centre
  // (towards the right-hand side as seen from the hall), `height` above the floor.
  handle: { offset: 0.32, height: 1.05, length: 0.16, color: '#b9bcc2' },
}

// Where a door's front face is: on the wall's centre plane, in front of it by half the wall plus the door slab (SoniaHall.jsx
// puts the slab 0.03 in front of the wall face, 0.06 thick). `yaw` turns an object facing +z towards the hall.
export const doorFacePose = (door) => ({
  position: [door.position[0] + door.facing[0] * (SONIA_WALL / 2 + 0.06), 0, door.position[2] + door.facing[2] * (SONIA_WALL / 2 + 0.06)],
  yaw: Math.atan2(door.facing[0], door.facing[2]),
})

// Lines Sonia says (generated voice until recordings exist, see utils/sounds.js): action -> translation key.
export const SONIA_LINE_KEYS = { intro: 'soniaLineIntro', laugh: 'soniaLineLaugh', caught: 'soniaLineCaught', failed: 'soniaLineFailed', success: 'soniaLineSuccess' }
// How long the "Locked!" text stays after a wrong door, and how long the screen shakes (ms).
export const SONIA_LOCKED_MS = 1200
export const SONIA_SHAKE_MS = 400

// Horizontal distance from the player to a door's position within which the "Open" prompt shows and E / the button acts.
export const DOOR_REACH = 2.2

// Equipment: position = centre on the floor, footprint w (along x) x d (along z), h = height. `solid`
// equipment is a collision box for the player (levels/colliders/sonia.js); the mat is walked on.
// Sonia ignores the equipment (she flips over it).
export const SONIA_EQUIPMENT = [
  { name: 'mat', position: [0, 0, -1], w: 5, d: 3, h: 0.1, solid: false },
  { name: 'trampoline', position: [-5.5, 0, -4.5], w: 1.8, d: 1.8, h: 0.5, solid: true },
  { name: 'beam', position: [5.5, 0, -4.5], w: 5, d: 0.3, h: 1.2, solid: true },
  { name: 'vault', position: [5, 0, 3], w: 1.2, d: 0.9, h: 1.3, solid: true },
  { name: 'bars', position: [-5.5, 0, 3], w: 2.6, d: 0.6, h: 2.4, solid: true },
]

// Chase cycle (soniaChase.js): run -> windup -> flip -> land -> run ...
export const RUN_MS = 1400 // running straight at the player at `speed` (the level's speed, 2.4)
export const WINDUP_MS = 450 // standing still, taking off: the player's position at the END of the windup is the flip target
export const FLIP_MS = 700 // in the air: a parabola from the takeoff spot to the target
export const LAND_PAUSE_MS = 900 // standing still after the landing: the player's chance to run past
export const FLIP_ARC_LENGTH = 6 // the longest horizontal distance one flip covers (a farther player is approached, not reached)
export const FLIP_ARC_HEIGHT = 2.2 // height of the arc at its top
// Every wrong door adds this to Sonia's speed factor: run speed x factor, the windup and the landing pause / factor.
export const SPEEDUP_PER_WRONG_DOOR = 0.15
export const SONIA_TRICKS = ['volt', 'skruv', 'dubbelskruv']
// Full turns of the body during the flip, by trick (the placeholder rotates by it; stage 2 animates it).
export const SONIA_TRICK_SPINS = { volt: 1, skruv: 1, dubbelskruv: 2 }
// Contact: within this horizontal distance of the player she hits (onTakeDamage(SONIA_DAMAGE)), at most once per cooldown.
export const SONIA_CATCH_DISTANCE = 1.4
// ... and only while she is this low (no hit from the top of the arc).
export const SONIA_CATCH_MAX_Y = 1.2
export const SONIA_DAMAGE = 25
export const SONIA_DAMAGE_COOLDOWN_MS = 600

// 'intro' lasts this long (ms) before 'chase' starts (Sonia's intro flip, "Hitta rätt dörr!").
export const SONIA_INTRO_MS = 3000
// From 'won' (the right door opened) to levelComplete (ms).
export const SONIA_WON_MS = 2500

/** Speed factor after `wrongDoors` wrong doors: 1 + SPEEDUP_PER_WRONG_DOOR per door. */
export const soniaSpeedFactor = (wrongDoors) => 1 + SPEEDUP_PER_WRONG_DOOR * Math.max(0, wrongDoors)

/** A random correct door 0..SONIA_DOORS.length-1 (`random` = a () => [0, 1) function; the test build's seeded PRNG). */
export function pickSoniaDoor(random = Math.random) {
  const n = SONIA_DOORS.length
  return Math.min(n - 1, Math.max(0, Math.floor(random() * n)))
}

/** Horizontal distance from (x, z) to door `door` (an entry of SONIA_DOORS). */
export const doorDistance = (x, z, door) => Math.hypot(x - door.position[0], z - door.position[2])

/** The index of the door within DOOR_REACH of (x, z), the closest when several; null when none. */
export function nearestSoniaDoor(x, z, reach = DOOR_REACH) {
  let best = null
  let bestDist = reach
  for (const door of SONIA_DOORS) {
    const d = doorDistance(x, z, door)
    if (d <= bestDist) { best = door.index; bestDist = d }
  }
  return best
}

/**
 * Pure state transition for a door attempt (`state` needs { soniaPhase, soniaCorrectDoor, soniaTriedDoors }).
 * Only during 'chase' and only for a valid index:
 *  - the correct door: soniaPhase 'won' (App then gives levelComplete after SONIA_WON_MS).
 *  - a wrong door: its index is added to soniaTriedDoors (once); Sonia gets faster through soniaSpeedFactor.
 * Returns `{ state, result }`, result = 'won' | 'wrong' | 'repeat' (already tried) | null (ignored).
 */
export function applySoniaDoor(state, index) {
  if (state.soniaPhase !== 'chase' || !Number.isInteger(index) || index < 0 || index >= SONIA_DOORS.length) return { state, result: null }
  if (index === state.soniaCorrectDoor) return { state: { ...state, soniaPhase: 'won' }, result: 'won' }
  if (state.soniaTriedDoors.includes(index)) return { state, result: 'repeat' }
  return { state: { ...state, soniaTriedDoors: [...state.soniaTriedDoors, index] }, result: 'wrong' }
}
