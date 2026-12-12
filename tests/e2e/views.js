import { IKEA_ORDER_SECONDS } from '../../src/levels/ikeaLayout.js'
import { SELMA_INTRO_MS } from '../../src/levels/selmaLayout.js'
import { SONIA_INTRO_MS, RUN_MS, WINDUP_MS, FLIP_MS } from '../../src/levels/soniaLayout.js'

// Fixed camera poses for the screenshot diffs (frozen, seed=1).
// level 1 = outdoors with the house (z = -25), level 3 = classroom ("seated" intro phase), level 4 = IKEA ("phase": ordering = fixed player pose, default intro = the kitchen intro shot).
// yaw: radians, + = turn left (0 = facing -z).
export const VIEWS = [
  { name: 'house-front', level: 1, x: 0, z: 15, yaw: 0 },
  { name: 'house-corner', level: 1, x: -22, z: -2, yaw: -0.8 },
  { name: 'house-door', level: 1, x: 0, z: -6, yaw: 0 },
  { name: 'classroom-start', level: 3, x: 0, z: 2, yaw: 0 },
  { name: 'classroom-left', level: 3, x: -6, z: 4, yaw: -0.5 },
  { name: 'ikea-kiosk', level: 4, phase: 'ordering', x: 0, z: 3, yaw: 0 },
  // Ordering at progress 0.5 (20 s of the 40 s walked, `advance` in clock seconds): Rasmus is in the 3D view, the HTML side panel is kept (keepHud).
  { name: 'ikea-ordering-rasmus', level: 4, phase: 'ordering', advance: IKEA_ORDER_SECONDS / 2, keepHud: true, x: 0, z: 3, yaw: 0 },
  { name: 'ikea-kitchen', level: 4, x: -8, z: -6, yaw: 0 }, // intro phase: the camera is the fixed intro shot
  // Selma's room (level 5, intro phase) from the player's start pose: the vanity, Selma and her hand on the table.
  { name: 'selma-room', level: 5, x: 0, z: 1.4, yaw: 0 },
  // The nails phase (intro walked past, `advance` in clock seconds): the nail work starts, the file in her hand; once without and once with the HTML timing UI (HUD, step list, anger meter, bar; keepHud).
  { name: 'selma-nails', level: 5, advance: SELMA_INTRO_MS / 1000 + 1, x: 0, z: 1.4, yaw: 0 },
  { name: 'selma-nails-hud', level: 5, advance: SELMA_INTRO_MS / 1000 + 1, keepHud: true, x: 0, z: 1.4, yaw: 0 },
  // The gymnastics hall (level 6, intro phase: Sonia stands at SONIA_START) from the player's start pose.
  { name: 'sonia-hall', level: 6, x: 0, z: 5.5, yaw: 0 },
  // Sonia in the middle of her first flip of the chase: the intro walked past (`advance`), then the run, the windup and half
  // the flip in 1/60 frames (`settle`, seconds), so she hangs in the air in front of the player (seed 1: a skruv).
  { name: 'sonia-flip', level: 6, advance: SONIA_INTRO_MS / 1000, settle: (RUN_MS + WINDUP_MS + FLIP_MS / 2) / 1000, x: 0, z: 5.5, yaw: 0 },
]

// Lighting checks (lighting.spec.js). Luma = Rec. 709, 0-255, of the canvas
// screenshot without HTML overlays. `shadowScene` names the scene for the
// castShadow count, `flicker` marks the poses used for the frozen-frame check.
export const LIGHT_VIEWS = [
  { name: 'outdoor-front', level: 1, x: 0, z: 15, yaw: 0, shadowScene: 'outdoor' },
  { name: 'outdoor-door', level: 1, x: 0, z: -6, yaw: 0, flicker: true },
  { name: 'outdoor-key', level: 1, x: 2, z: 0, yaw: -0.45 },
  { name: 'classroom-start', level: 3, x: 0, z: 2, yaw: 0, shadowScene: 'classroom', flicker: true },
  { name: 'ikea-kiosk', level: 4, phase: 'ordering', x: 0, z: 3, yaw: 0, shadowScene: 'ikea', flicker: true },
  // Inside the room (the front wall with its doorway is at z = -18): just inside, clear of the bed (x >= 3.75), facing the
  // sofa and the back wall. yaw stays 0: on level 2 the key-driven turn of setView() can be lost while Astrid's first snore
  // bubble (<Text>) suspends the scene for its font (see collision.spec.js). Straight down the room from x = 0 the fogged far
  // wall and ceiling push the black share over 10 %.
  { name: 'house-interior', level: 2, inside: true, x: -3, z: -19.5, yaw: 0, shadowScene: 'house interior', flicker: true },
  { name: 'selma-room', level: 5, x: 0, z: 1.4, yaw: 0, shadowScene: 'selma', flicker: true },
  // The hall at dusk from the start pose: the far wall with the doors, the mat, Sonia; the flickering tubes are off when frozen.
  { name: 'sonia-hall', level: 6, x: 0, z: 5.5, yaw: 0, shadowScene: 'sonia', flicker: true },
]

export const LIGHT_LIMITS = {
  maxShadowCasters: 2,
  // Whole frame (no HTML overlays). Measured on the current lighting: mean 57-69,
  // p50 59-76, p95 80-158, black 0-3.9 %, white <= 0.16 %. With ambient = 0 the
  // classroom drops to mean 23 / black ~50 % and the house interior to mean 28 / black 38 %.
  brightness: { meanMin: 40, meanMax: 110, p50Min: 30, p95Min: 60, p95Max: 220, blackShareMax: 0.1, whiteShareMax: 0.02 },
  // Region around the object (luma): contrast = p95 - p5. Measured key 59 / p95 73,
  // door 53 / p95 58 (ambient = 0: door 44 / 48). Door black share was 42.5 %
  // before the fill light at the door (BENG-13), 0.0 % after; limit 5 %.
  readability: {
    key: { contrastMin: 50, p95Min: 65 },
    door: { contrastMin: 48, p95Min: 52, blackShareMax: 0.05 },
  },
}
