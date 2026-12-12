// Collision boxes of the gymnastics hall (level 6, Sonia): the four outer walls (no openings: the
// doors are solid, opening the right one ends the level) and the solid equipment (trampoline, beam,
// vault, bars). Built from src/levels/soniaLayout.js. The mat is walked on and Sonia herself is not solid.
import { boxAt, roomWalls } from '../../utils/collision'
import { SONIA_HALL, SONIA_WALL, SONIA_EQUIPMENT } from '../soniaLayout'

export const SONIA_WALLS = roomWalls(SONIA_HALL, SONIA_WALL)

export const SONIA_EQUIPMENT_COLLIDERS = SONIA_EQUIPMENT
  .filter((e) => e.solid)
  .map((e) => ({ name: `sonia-${e.name}`, ...boxAt(e.position[0], e.position[2], e.w, e.d) }))

export const SONIA_COLLIDERS = [...SONIA_WALLS, ...SONIA_EQUIPMENT_COLLIDERS]
