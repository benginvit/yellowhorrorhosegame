import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SELMA_ROOM, SELMA_WALL, SELMA_TABLE, SELMA_SEAT_POS, SELMA_HAND_POS } from '../levels/selmaLayout'

// Selma's room (level 5): an 11-year-old's bedroom in the game's blocky style, lit for horror.
// Pink wallpaper, a bed with a teddy, a wardrobe, a window on the night, and the vanity table
// (SELMA_TABLE) with the mirror, nail polish, the file and a desk lamp that is the only warm
// light in the room. Sizes and positions come from selmaLayout.js; the colliders in
// levels/colliders/selma.js cover the walls, the table and the chair.
// Lights: the scene lighting is Lighting variant "selma" (one shadow caster, the ceiling
// directional); the desk lamp, the fairy lights and the moon are shadowless. Static
// furniture is merged per material (one draw call each); nothing here animates.
const HEIGHT = 2.8
const { minX, maxX, minZ, maxZ } = SELMA_ROOM
const W = maxX - minX
const D = maxZ - minZ
const cx = (minX + maxX) / 2
const cz = (minZ + maxZ) / 2
const TABLE_TOP = 0.72 // top of the table top slab (the hand lies on it at SELMA_HAND_POS[1] = 0.8)
export const CHAIR_SEAT_Y = 0.45 // Selma.jsx sits on this

const WALL_PINK = '#c98da9'
const WALL_BAND = '#8f4f73'
const CARPET = '#5c3f60'
const CEILING = '#4f3d50'
const WOOD_LIGHT = '#f0d9e2' // white-pink furniture
const WOOD_DARK = '#7a4a62'
const PURPLE = '#6f3f8a'
const PINK = '#ea7fb0'
const HOT_PINK = '#e0115f'
export const LAMP_COLOR = '#ffb978'

function box(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return g
}

function sphere(r, x, y, z, seg = 8) {
  const g = new THREE.SphereGeometry(r, seg, seg)
  g.translate(x, y, z)
  return g
}

function cylinder(r, h, x, y, z, seg = 10) {
  const g = new THREE.CylinderGeometry(r, r, h, seg)
  g.translate(x, y, z)
  return g
}

/** One mesh of many boxes/spheres (same material). `parts` is a list of geometries. */
function Merged({ parts, color, emissive, emissiveIntensity = 0, roughness = 0.8, metalness = 0, receiveShadow = true, castShadow = false, transparent = false, opacity = 1 }) {
  const geometry = useMemo(() => mergeGeometries(parts), [parts])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} receiveShadow={receiveShadow} castShadow={castShadow}>
      <meshStandardMaterial color={color} emissive={emissive ?? '#000000'} emissiveIntensity={emissiveIntensity} roughness={roughness} metalness={metalness} transparent={transparent} opacity={opacity} />
    </mesh>
  )
}

// --- Static geometry lists (module level: built once)
const t = SELMA_WALL
const WALLS = [
  box(W + t, HEIGHT, t, cx, HEIGHT / 2, minZ), // back wall (behind Selma)
  box(W + t, HEIGHT, t, cx, HEIGHT / 2, maxZ), // front wall (behind the player, with the door)
  box(t, HEIGHT, D, minX, HEIGHT / 2, cz),
  box(t, HEIGHT, D, maxX, HEIGHT / 2, cz),
]
// Darker band along the walls at chair-rail height and the skirting.
const BAND_Y = 1.0
const BANDS = [
  box(W - t, 0.08, 0.02, cx, BAND_Y, minZ + t / 2 + 0.01),
  box(W - t, 0.08, 0.02, cx, BAND_Y, maxZ - t / 2 - 0.01),
  box(0.02, 0.08, D - t, minX + t / 2 + 0.01, BAND_Y, cz),
  box(0.02, 0.08, D - t, maxX - t / 2 - 0.01, BAND_Y, cz),
  box(W - t, 0.12, 0.03, cx, 0.06, minZ + t / 2 + 0.015),
  box(W - t, 0.12, 0.03, cx, 0.06, maxZ - t / 2 - 0.015),
  box(0.03, 0.12, D - t, minX + t / 2 + 0.015, 0.06, cz),
  box(0.03, 0.12, D - t, maxX - t / 2 - 0.015, 0.06, cz),
]

// Door in the front wall (closed; the player never leaves).
const DOOR = [box(0.9, 2.1, 0.06, 1.6, 1.05, maxZ - t / 2 - 0.03)]
const DOOR_TRIM = [
  box(1.06, 0.08, 0.08, 1.6, 2.14, maxZ - t / 2 - 0.04),
  box(0.08, 2.1, 0.08, 1.07, 1.05, maxZ - t / 2 - 0.04),
  box(0.08, 2.1, 0.08, 2.13, 1.05, maxZ - t / 2 - 0.04),
]
const DOOR_KNOB = [sphere(0.04, 1.25, 1.0, maxZ - t / 2 - 0.08, 6)]

// Bed along the left wall.
const BED_X = minX + t / 2 + 0.55
const BED_Z = -1.5
const BED_FRAME = [
  box(1.05, 0.3, 2.1, BED_X, 0.15, BED_Z),
  box(1.05, 0.9, 0.08, BED_X, 0.45, BED_Z - 1.05), // headboard
  box(1.05, 0.5, 0.08, BED_X, 0.25, BED_Z + 1.05), // footboard
]
const MATTRESS = [box(0.98, 0.16, 1.98, BED_X, 0.38, BED_Z)]
const PILLOW = [box(0.6, 0.12, 0.4, BED_X, 0.52, BED_Z - 0.7)]
const BLANKET = [box(1.0, 0.1, 1.35, BED_X, 0.5, BED_Z + 0.3)]
// Teddy bear sitting against the headboard.
const TEDDY_X = BED_X + 0.25
const TEDDY_Z = BED_Z - 0.75
const TEDDY = [
  sphere(0.13, TEDDY_X, 0.6, TEDDY_Z),
  sphere(0.1, TEDDY_X, 0.78, TEDDY_Z),
  sphere(0.04, TEDDY_X - 0.07, 0.86, TEDDY_Z),
  sphere(0.04, TEDDY_X + 0.07, 0.86, TEDDY_Z),
  sphere(0.05, TEDDY_X - 0.13, 0.5, TEDDY_Z + 0.08),
  sphere(0.05, TEDDY_X + 0.13, 0.5, TEDDY_Z + 0.08),
  sphere(0.05, TEDDY_X - 0.1, 0.65, TEDDY_Z + 0.08),
  sphere(0.05, TEDDY_X + 0.1, 0.65, TEDDY_Z + 0.08),
]
const TEDDY_FACE = [
  sphere(0.015, TEDDY_X - 0.035, 0.8, TEDDY_Z + 0.09, 5),
  sphere(0.015, TEDDY_X + 0.035, 0.8, TEDDY_Z + 0.09, 5),
  sphere(0.02, TEDDY_X, 0.76, TEDDY_Z + 0.1, 5),
]

// Wardrobe and a shelf with books on the right wall.
const WARD_X = maxX - t / 2 - 0.3
const WARDROBE = [
  box(0.6, 2.0, 1.0, WARD_X, 1.0, -1.4),
  box(0.02, 1.6, 0.02, WARD_X - 0.31, 1.0, -1.45),
  box(0.02, 1.6, 0.02, WARD_X - 0.31, 1.0, -1.35),
]
const WARDROBE_HANDLES = [box(0.03, 0.14, 0.03, WARD_X - 0.32, 1.0, -1.48), box(0.03, 0.14, 0.03, WARD_X - 0.32, 1.0, -1.32)]
const SHELF = [box(0.3, 0.04, 1.0, WARD_X - 0.1, 1.4, 0.6), box(0.3, 0.04, 1.0, WARD_X - 0.1, 1.9, 0.6)]
const BOOKS_A = [box(0.22, 0.26, 0.05, WARD_X - 0.1, 1.55, 0.2), box(0.22, 0.3, 0.06, WARD_X - 0.1, 1.57, 0.34), box(0.22, 0.22, 0.04, WARD_X - 0.1, 1.53, 0.64)]
const BOOKS_B = [box(0.22, 0.28, 0.05, WARD_X - 0.1, 1.56, 0.27), box(0.22, 0.24, 0.07, WARD_X - 0.1, 1.54, 0.46), box(0.22, 0.32, 0.05, WARD_X - 0.1, 1.58, 0.56)]
const BOOKS_C = [box(0.22, 0.26, 0.05, WARD_X - 0.1, 1.55, 0.41), box(0.22, 0.2, 0.05, WARD_X - 0.1, 1.52, 0.71), sphere(0.08, WARD_X - 0.1, 2.0, 0.9, 7)]

// Window on the right wall, on the night: dark glass, a moon, curtains.
const WIN_X = maxX - t / 2 - 0.02
const WIN_Z = 1.2
const WIN_Y = 1.6
const WINDOW_FRAME = [
  box(0.04, 1.1, 0.06, WIN_X, WIN_Y, WIN_Z - 0.5),
  box(0.04, 1.1, 0.06, WIN_X, WIN_Y, WIN_Z + 0.5),
  box(0.04, 0.06, 1.06, WIN_X, WIN_Y + 0.55, WIN_Z),
  box(0.04, 0.06, 1.06, WIN_X, WIN_Y - 0.55, WIN_Z),
  box(0.03, 1.0, 0.04, WIN_X, WIN_Y, WIN_Z),
  box(0.03, 0.04, 1.0, WIN_X, WIN_Y, WIN_Z),
]
const CURTAINS = [box(0.06, 1.4, 0.3, WIN_X - 0.05, WIN_Y + 0.05, WIN_Z - 0.68), box(0.06, 1.4, 0.3, WIN_X - 0.05, WIN_Y + 0.05, WIN_Z + 0.68)]

// Vanity: the table (SELMA_TABLE), the mirror on the back wall above it, bulbs around the mirror.
const [TX, , TZ] = SELMA_TABLE.position
const TW = SELMA_TABLE.w
const TD = SELMA_TABLE.d
const TABLE = [
  box(TW, 0.06, TD, TX, TABLE_TOP - 0.03, TZ),
  box(TW - 0.1, 0.16, TD - 0.1, TX, TABLE_TOP - 0.14, TZ), // apron / drawers
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(0.07, TABLE_TOP - 0.06, 0.07, TX + sx * (TW / 2 - 0.08), (TABLE_TOP - 0.06) / 2, TZ + sz * (TD / 2 - 0.08)))),
]
const DRAWER_KNOBS = [sphere(0.025, TX - 0.4, TABLE_TOP - 0.14, TZ + TD / 2 - 0.04, 6), sphere(0.025, TX + 0.4, TABLE_TOP - 0.14, TZ + TD / 2 - 0.04, 6)]
const MIRROR_Y = 1.55
const MIRROR_Z = minZ + t / 2 + 0.03
const MIRROR_FRAME = [box(0.95, 1.0, 0.05, TX, MIRROR_Y, MIRROR_Z)]
const MIRROR_BULBS = []
for (let i = 0; i < 5; i++) MIRROR_BULBS.push(sphere(0.035, TX - 0.4 + i * 0.2, MIRROR_Y + 0.56, MIRROR_Z + 0.03, 6))
for (let i = 0; i < 4; i++) {
  MIRROR_BULBS.push(sphere(0.035, TX - 0.53, MIRROR_Y - 0.4 + i * 0.26, MIRROR_Z + 0.03, 6))
  MIRROR_BULBS.push(sphere(0.035, TX + 0.53, MIRROR_Y - 0.4 + i * 0.26, MIRROR_Z + 0.03, 6))
}

// Things on the table: polish bottles, the file, cotton pads, the lamp. The hand (Selma.jsx) lies at SELMA_HAND_POS.
const HX = SELMA_HAND_POS[0]
const BOTTLES = [
  { color: HOT_PINK, x: HX - 0.5, z: TZ + 0.12 },
  { color: '#8a2be2', x: HX - 0.42, z: TZ - 0.1 },
  { color: '#ff4f9a', x: HX - 0.58, z: TZ - 0.12 },
]
const BOTTLE_CAPS = BOTTLES.map((b) => cylinder(0.018, 0.045, b.x, TABLE_TOP + 0.105, b.z, 8))
const PADS = [cylinder(0.05, 0.015, HX + 0.5, TABLE_TOP + 0.008, TZ + 0.15, 10), cylinder(0.05, 0.015, HX + 0.52, TABLE_TOP + 0.023, TZ + 0.14, 10)]
const FILE_ON_TABLE = [box(0.025, 0.006, 0.15, HX + 0.3, TABLE_TOP + 0.003, TZ + 0.12)]
export const LAMP_POS = [TX + 0.62, TABLE_TOP, TZ - 0.15]
const LAMP_BODY = [cylinder(0.09, 0.02, LAMP_POS[0], LAMP_POS[1] + 0.01, LAMP_POS[2], 12), cylinder(0.014, 0.42, LAMP_POS[0], LAMP_POS[1] + 0.22, LAMP_POS[2], 8)]
const LAMP_LIGHT_POS = [LAMP_POS[0], LAMP_POS[1] + 0.42, LAMP_POS[2]]

// Fairy lights along the top of the back wall and the right wall.
const FAIRY = []
for (let i = 0; i < 12; i++) FAIRY.push(sphere(0.025, minX + 0.4 + i * (W - 0.8) / 11, HEIGHT - 0.35 - (i % 2) * 0.12, minZ + t / 2 + 0.04, 5))
for (let i = 0; i < 10; i++) FAIRY.push(sphere(0.025, maxX - t / 2 - 0.04, HEIGHT - 0.35 - (i % 2) * 0.12, minZ + 0.6 + i * (D - 1.2) / 9, 5))

// Posters on the back wall, left and right of the mirror: a unicorn and a heart.
const POSTER_L_X = TX - 1.6
const POSTER_R_X = TX + 1.6
const POSTER_Y = 1.7
const POSTER_Z = minZ + t / 2 + 0.02
const POSTER_BG = [box(0.7, 0.9, 0.02, POSTER_L_X, POSTER_Y, POSTER_Z), box(0.7, 0.9, 0.02, POSTER_R_X, POSTER_Y, POSTER_Z)]
const UNICORN = [sphere(0.14, POSTER_L_X, POSTER_Y + 0.05, POSTER_Z + 0.02, 8), box(0.1, 0.24, 0.1, POSTER_L_X - 0.05, POSTER_Y - 0.2, POSTER_Z + 0.02)]
const HEART = [sphere(0.11, POSTER_R_X - 0.09, POSTER_Y + 0.08, POSTER_Z + 0.02, 8), sphere(0.11, POSTER_R_X + 0.09, POSTER_Y + 0.08, POSTER_Z + 0.02, 8)]
{
  const g = new THREE.BoxGeometry(0.2, 0.2, 0.04)
  g.rotateZ(Math.PI / 4)
  g.translate(POSTER_R_X, POSTER_Y - 0.06, POSTER_Z + 0.02)
  HEART.push(g)
}

// Selma's chair at SELMA_SEAT_POS, its back toward the back wall.
const [SX, , SZ] = SELMA_SEAT_POS
const CHAIR = [
  box(0.5, 0.06, 0.5, SX, CHAIR_SEAT_Y, SZ),
  box(0.5, 0.55, 0.06, SX, CHAIR_SEAT_Y + 0.3, SZ - 0.22),
  ...[-0.21, 0.21].flatMap((lx) => [-0.21, 0.21].map((lz) => box(0.05, CHAIR_SEAT_Y - 0.03, 0.05, SX + lx, (CHAIR_SEAT_Y - 0.03) / 2, SZ + lz))),
]

function SelmaRoom() {
  return (
    <group name="selma-room">
      {/* Floor, ceiling, rug */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0, cz]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color={CARPET} roughness={1} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[cx, HEIGHT, cz]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color={CEILING} roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0.6]} receiveShadow>
        <circleGeometry args={[1.0, 24]} />
        <meshStandardMaterial color="#a75f88" roughness={1} />
      </mesh>

      <Merged parts={WALLS} color={WALL_PINK} roughness={0.9} />
      <Merged parts={BANDS} color={WALL_BAND} />
      <Merged parts={DOOR} color={WOOD_LIGHT} />
      <Merged parts={DOOR_TRIM} color={WOOD_DARK} />
      <Merged parts={DOOR_KNOB} color="#d9b24c" metalness={0.6} roughness={0.3} />

      <Merged parts={BED_FRAME} color={WOOD_LIGHT} castShadow />
      <Merged parts={MATTRESS} color="#f7eef3" />
      <Merged parts={PILLOW} color="#ffffff" />
      <Merged parts={BLANKET} color={PURPLE} />
      <Merged parts={TEDDY} color="#8b5a2b" roughness={1} />
      <Merged parts={TEDDY_FACE} color="#1a1a1a" />

      <Merged parts={WARDROBE} color={WOOD_LIGHT} castShadow />
      <Merged parts={WARDROBE_HANDLES} color="#d9b24c" metalness={0.6} roughness={0.3} />
      <Merged parts={SHELF} color={WOOD_LIGHT} />
      <Merged parts={BOOKS_A} color={PINK} />
      <Merged parts={BOOKS_B} color={PURPLE} />
      <Merged parts={BOOKS_C} color="#f2d35b" />

      <Merged parts={WINDOW_FRAME} color={WOOD_LIGHT} />
      <mesh position={[WIN_X + 0.01, WIN_Y, WIN_Z]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[1.0, 1.06]} />
        <meshStandardMaterial color="#070a18" emissive="#0a1230" emissiveIntensity={0.8} roughness={0.2} metalness={0.2} />
      </mesh>
      <mesh position={[WIN_X - 0.005, WIN_Y + 0.25, WIN_Z - 0.22]}>
        <sphereGeometry args={[0.07, 10, 10]} />
        <meshStandardMaterial color="#e8e6d0" emissive="#e8e6d0" emissiveIntensity={1.2} toneMapped={false} />
      </mesh>
      <Merged parts={CURTAINS} color={PINK} />

      <Merged parts={TABLE} color={WOOD_LIGHT} castShadow />
      <Merged parts={DRAWER_KNOBS} color="#d9b24c" metalness={0.6} roughness={0.3} />
      <Merged parts={MIRROR_FRAME} color={PINK} />
      <mesh position={[TX, MIRROR_Y, MIRROR_Z + 0.03]}>
        <planeGeometry args={[0.8, 0.85]} />
        <meshStandardMaterial color="#6a5f7c" emissive="#2a2438" emissiveIntensity={0.6} metalness={0.35} roughness={0.25} />
      </mesh>
      <Merged parts={MIRROR_BULBS} color="#fff2d0" emissive="#ffd9a0" emissiveIntensity={0.9} />

      {BOTTLES.map((b, i) => (
        <mesh key={i} position={[b.x, TABLE_TOP + 0.04, b.z]}>
          <cylinderGeometry args={[0.028, 0.028, 0.08, 10]} />
          <meshStandardMaterial color={b.color} roughness={0.25} />
        </mesh>
      ))}
      <Merged parts={BOTTLE_CAPS} color="#1a1a1a" roughness={0.4} />
      <Merged parts={PADS} color="#ffffff" roughness={1} />
      <Merged parts={FILE_ON_TABLE} color="#d8a0b8" />

      {/* Desk lamp: the only warm light in the room (shadowless). */}
      <Merged parts={LAMP_BODY} color="#2b2230" metalness={0.5} roughness={0.4} />
      <mesh position={[LAMP_POS[0], LAMP_POS[1] + 0.5, LAMP_POS[2]]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.14, 0.16, 12, 1, true]} />
        <meshStandardMaterial color={PINK} emissive={LAMP_COLOR} emissiveIntensity={0.35} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[LAMP_LIGHT_POS[0], LAMP_LIGHT_POS[1], LAMP_LIGHT_POS[2]]}>
        <sphereGeometry args={[0.035, 8, 8]} />
        <meshStandardMaterial color="#fff3d6" emissive="#ffe0a8" emissiveIntensity={2} toneMapped={false} />
      </mesh>
      <pointLight position={LAMP_LIGHT_POS} color={LAMP_COLOR} intensity={6} distance={5} decay={2} />

      <Merged parts={FAIRY} color="#ffd1e8" emissive="#ff9ccf" emissiveIntensity={1.1} />

      <Merged parts={POSTER_BG} color="#f6c6dc" />
      <Merged parts={UNICORN} color="#ffffff" />
      <mesh position={[POSTER_L_X, POSTER_Y + 0.26, POSTER_Z + 0.02]}>
        <coneGeometry args={[0.035, 0.16, 6]} />
        <meshStandardMaterial color="#f2d35b" emissive="#f2d35b" emissiveIntensity={0.3} />
      </mesh>
      <Merged parts={HEART} color={HOT_PINK} />

      <Merged parts={CHAIR} color={WOOD_DARK} castShadow />
    </group>
  )
}

export default SelmaRoom
