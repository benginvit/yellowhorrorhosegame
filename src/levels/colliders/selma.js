// Collision boxes of Selma's room (level 5, Selma): the four outer walls and the table with
// Selma's chair. Built from src/levels/selmaLayout.js. Selma herself is not solid.
import { boxAt, roomWalls } from '../../utils/collision'
import { SELMA_ROOM, SELMA_WALL, SELMA_TABLE, SELMA_SEAT_POS } from '../selmaLayout'

export const SELMA_WALLS = roomWalls(SELMA_ROOM, SELMA_WALL)
export const SELMA_TABLE_COLLIDER = { name: 'selma-table', ...boxAt(SELMA_TABLE.position[0], SELMA_TABLE.position[2], SELMA_TABLE.w, SELMA_TABLE.d) }
export const SELMA_CHAIR_COLLIDER = { name: 'selma-chair', ...boxAt(SELMA_SEAT_POS[0], SELMA_SEAT_POS[2], 0.6, 0.6) }

export const SELMA_COLLIDERS = [...SELMA_WALLS, SELMA_TABLE_COLLIDER, SELMA_CHAIR_COLLIDER]
