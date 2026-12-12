import { SONIA_HALL, SONIA_WALL, SONIA_HALL_HEIGHT, SONIA_DOORS, SONIA_EQUIPMENT } from '../levels/soniaLayout'

// Placeholder gymnastics hall (level 6, Sonia), stage 1 of BENG-184: floor, ceiling, the four walls, the four
// doors and the equipment as plain boxes, every size from soniaLayout.js. Stage 2 (3D) replaces the content
// of this file; the object names stay (the e2e tests read them): "sonia-hall", "sonia-door-<i>" with
// userData { index, tried }, "sonia-<equipment name>".
const { minX, maxX, minZ, maxZ } = SONIA_HALL
const W = maxX - minX
const D = maxZ - minZ
const cx = (minX + maxX) / 2
const cz = (minZ + maxZ) / 2
const H = SONIA_HALL_HEIGHT

const FLOOR = '#c8a86b' // sprung wooden floor
const WALL = '#dfe3e8'
const CEILING = '#9aa3ad'
const DOOR = '#4a6fa5'
const DOOR_TRIED = '#7a2e2e'
const DOOR_WON = '#3fae5a'
const EQUIPMENT = { mat: '#2d5fa8', trampoline: '#222222', beam: '#8b5a2b', vault: '#8a3b3b', bars: '#cfcfcf' }

/**
 * @param {object} props
 * @param {number[]} props.triedDoors  indices of the doors tried (tinted red)
 * @param {number|null} props.openDoor  the door that has been opened (won): tinted green
 */
function SoniaHall({ triedDoors = [], openDoor = null }) {
  return (
    <group name="sonia-hall">
      <mesh name="sonia-floor" position={[cx, -0.05, cz]} receiveShadow>
        <boxGeometry args={[W + SONIA_WALL, 0.1, D + SONIA_WALL]} />
        <meshStandardMaterial color={FLOOR} roughness={0.7} />
      </mesh>
      <mesh name="sonia-ceiling" position={[cx, H, cz]}>
        <boxGeometry args={[W + SONIA_WALL, 0.1, D + SONIA_WALL]} />
        <meshStandardMaterial color={CEILING} roughness={0.9} />
      </mesh>
      {/* Walls on the centre planes of SONIA_HALL, SONIA_WALL thick. */}
      <mesh name="sonia-wall-minZ" position={[cx, H / 2, minZ]} receiveShadow>
        <boxGeometry args={[W + SONIA_WALL, H, SONIA_WALL]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      <mesh name="sonia-wall-maxZ" position={[cx, H / 2, maxZ]} receiveShadow>
        <boxGeometry args={[W + SONIA_WALL, H, SONIA_WALL]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      <mesh name="sonia-wall-minX" position={[minX, H / 2, cz]} receiveShadow>
        <boxGeometry args={[SONIA_WALL, H, D + SONIA_WALL]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      <mesh name="sonia-wall-maxX" position={[maxX, H / 2, cz]} receiveShadow>
        <boxGeometry args={[SONIA_WALL, H, D + SONIA_WALL]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      {/* Doors: a slab just inside the wall plane (facing * half the wall + a little) so it reads against the wall. */}
      {SONIA_DOORS.map((door) => {
        const tried = triedDoors.includes(door.index)
        const [fx, , fz] = door.facing
        const inset = SONIA_WALL / 2 + 0.03
        const alongX = fz !== 0 // the door lies along x on the minZ / maxZ walls
        return (
          <mesh
            key={door.index}
            name={`sonia-door-${door.index}`}
            userData={{ index: door.index, tried, open: openDoor === door.index }}
            position={[door.position[0] + fx * inset, door.height / 2, door.position[2] + fz * inset]}
            castShadow
          >
            <boxGeometry args={alongX ? [door.width, door.height, 0.06] : [0.06, door.height, door.width]} />
            <meshStandardMaterial color={openDoor === door.index ? DOOR_WON : tried ? DOOR_TRIED : DOOR} roughness={0.6} />
          </mesh>
        )
      })}
      {SONIA_EQUIPMENT.map((e) => (
        <mesh key={e.name} name={`sonia-${e.name}`} position={[e.position[0], e.h / 2, e.position[2]]} castShadow={e.solid} receiveShadow>
          <boxGeometry args={[e.w, e.h, e.d]} />
          <meshStandardMaterial color={EQUIPMENT[e.name] ?? '#888888'} roughness={0.8} />
        </mesh>
      ))}
    </group>
  )
}

export default SoniaHall
