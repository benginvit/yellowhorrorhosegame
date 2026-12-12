import { SONIA_CLUES } from '../levels/soniaLayout'

// The clues to the correct door (a strip of light under it, white chalk / magnesium marks on its handle) are drawn
// by SoniaHall.jsx, once, as part of the door: this module only decides which door shows them and how strongly.
// Sizes, colours and strengths live in SONIA_CLUES (soniaLayout.js); tweak them there after play-testing.
//
// Scene names (SoniaHall.jsx, read by the e2e tests): "sonia-handle-<i>" on every door; only on the clue door the
// group "sonia-clue-<i>" (userData { door }) with "sonia-lightstrip-<i>" (the line, the spill on the floor and a
// small point light) and, on the door leaf, "sonia-chalk-<i>".

/**
 * Props for SoniaHall: `clueDoor` (the door with the clues, null for none), `clueStrength` (0..1 scales the glow, the
 * spill and the chalk opacity) and `clues` (the SONIA_CLUES config). The clues show from the start of the level
 * ("subtle but there if you look"); fade them in later by returning a smaller strength for a phase.
 *
 * @param {object} args
 * @param {number} args.correctDoor  soniaCorrectDoor (0-3)
 * @param {string|null} args.phase  soniaPhase ('intro' | 'chase' | 'won' | null)
 */
export function soniaClueProps({ correctDoor, phase }) {
  return { clueDoor: phase === null || phase === undefined ? null : correctDoor, clueStrength: 1, clues: SONIA_CLUES }
}

export default soniaClueProps
