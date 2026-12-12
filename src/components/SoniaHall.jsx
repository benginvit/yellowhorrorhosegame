import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SONIA_HALL, SONIA_WALL, SONIA_HALL_HEIGHT, SONIA_DOORS, SONIA_EQUIPMENT, SONIA_CLUES } from '../levels/soniaLayout'
import { useFlicker, useLightFlicker } from '../utils/flicker'

// The gymnastics hall (level 6, Sonia) in the game's blocky style, at night-fall: a sprung wooden floor with
// court lines, high walls with a dark lower band and a row of windows on the dusk, trusses and eight
// fluorescent fixtures under the 6 m ceiling (three of them flicker, utils/flicker.js), wall bars, the blue
// mat, the trampoline, the beam, the vault and the bars on the positions of soniaLayout.js (every solid piece
// fills its collision footprint, levels/colliders/sonia.js: nothing visible is walkable and nothing invisible
// blocks), and the four doors of SONIA_DOORS.
//
// Doors: the leaf mesh is named "sonia-door-<i>" with userData { index, tried, open } (the e2e tests read it) and
// hangs on the hinge group "sonia-door-<i>-hinge", which swings it into the hall when it is the opened one
// (openDoor). A tried door shows a red cross ("sonia-door-<i>-cross"). Every door has the handle "sonia-handle-<i>".
// The clues of the correct door are drawn here, once (SoniaClues.jsx decides the door and the strength, SONIA_CLUES
// the sizes and colours): on `clueDoor` the group "sonia-clue-<i>" holds "sonia-lightstrip-<i>" (the bright line
// under the door, its spill on the floor and a small point light) and the leaf carries "sonia-chalk-<i>" (white
// magnesium dust on the handle and smudges around it); `clueStrength` (0..1) scales the glow and the opacity.
// Scene lighting: Lighting variant "sonia" (one shadow caster, the dusk directional); the fluorescent point
// lights and the strip light are shadowless. Static geometry is merged per material (one draw call each).
const { minX, maxX, minZ, maxZ } = SONIA_HALL
const W = maxX - minX
const D = maxZ - minZ
const cx = (minX + maxX) / 2
const cz = (minZ + maxZ) / 2
const H = SONIA_HALL_HEIGHT
const t = SONIA_WALL
const INNER_X = maxX - t / 2 // inner wall faces at +-INNER_X, +-INNER_Z
const INNER_Z = maxZ - t / 2

const FLOOR = '#b3884f'
const SEAM = '#8a6539'
const LINE_WHITE = '#efe9d8'
const LINE_RED = '#c43a3a'
const WALL = '#b7bec6'
const BAND = '#3d4f5b'
const CEILING = '#40464f'
const TRUSS = '#4e555f'
const METAL = '#8a9098'
const DARK_METAL = '#4b5057'
const WOOD = '#c9a06a'
const BLUE = '#2456a4'
const BLUE_LIGHT = '#3a74c9'
const DOOR = '#5d6f80'
const DOOR_FRAME = '#36434f'
const GLASS = '#2b2742'
const GLASS_GLOW = '#5a4472'
const TUBE = '#dfe9ff'
const TUBE_EMISSIVE = 1.6
const EXIT_GREEN = '#2fbf6a'
const CROSS = '#d1202a'

function box(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return g
}

/** A box in a door's local frame (x along the wall, z into the hall, origin on the wall plane at the floor), moved to the world. */
function doorBox(door, w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  g.rotateY(doorYaw(door))
  g.translate(door.position[0], 0, door.position[2])
  return g
}

/** rotation.y that points a door group's local +z along its `facing` (into the hall). */
const doorYaw = (door) => Math.atan2(door.facing[0], door.facing[2])

/** One mesh of many boxes (same material). `parts` is a list of geometries. */
function Merged({ parts, color, emissive, emissiveIntensity = 0, roughness = 0.85, metalness = 0, receiveShadow = true, castShadow = false, toneMapped = true, name }) {
  const geometry = useMemo(() => mergeGeometries(parts), [parts])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh name={name} geometry={geometry} receiveShadow={receiveShadow} castShadow={castShadow}>
      <meshStandardMaterial color={color} emissive={emissive ?? '#000000'} emissiveIntensity={emissiveIntensity} roughness={roughness} metalness={metalness} toneMapped={toneMapped} />
    </mesh>
  )
}

// --- Floor: one slab with the boards drawn into a texture (boards along x, 0.16 m wide, 2.4 m long, staggered ends;
// a few tones), the court lines on top. A texture instead of ~800 seam boxes: the seams cost no triangles.
const FLOOR_GEOMETRY = box(W + t, 0.1, D + t, cx, -0.05, cz)
const FLOOR_PX = 100 // texture pixels per metre
const BOARD_TONES = ['#b3884f', '#ab8047', '#ba8f58']
function floorTexture() {
  const w = Math.round((W + t) * FLOOR_PX)
  const h = Math.round((D + t) * FLOOR_PX)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  g.fillStyle = FLOOR
  g.fillRect(0, 0, w, h)
  const boardH = 0.16 * FLOOR_PX
  const boardW = 2.4 * FLOOR_PX
  for (let y = 0, row = 0; y < h; y += boardH, row++) {
    const offset = (row % 2) * (boardW / 2)
    for (let x = -offset, i = 0; x < w; x += boardW, i++) {
      g.fillStyle = BOARD_TONES[(row * 7 + i * 3) % BOARD_TONES.length]
      g.fillRect(x, y, boardW, boardH)
      g.fillStyle = SEAM
      g.fillRect(x, y, 1.5, boardH) // the board end
    }
    g.fillStyle = SEAM
    g.fillRect(0, y, w, 1.5) // the long seam
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
const LINE_Y = 0.006
const line = (w, d, x, z, y = LINE_Y) => box(w, 0.004, d, x, y, z)
// Basketball court 15 x 11 with the centre circle, the centre line and the keys
const BB_W = 15
const BB_D = 11
const circle = new THREE.RingGeometry(1.75, 1.8, 40)
circle.rotateX(-Math.PI / 2)
circle.translate(0, LINE_Y, 0)
const LINES_WHITE = [
  line(BB_W, 0.05, 0, -BB_D / 2), line(BB_W, 0.05, 0, BB_D / 2), line(0.05, BB_D, -BB_W / 2, 0), line(0.05, BB_D, BB_W / 2, 0),
  line(0.05, BB_D, 0, 0),
  circle,
  // keys: 4.9 long, 3.6 wide, at both ends
  line(4.9, 0.05, -BB_W / 2 + 2.45, -1.8), line(4.9, 0.05, -BB_W / 2 + 2.45, 1.8), line(0.05, 3.6, -BB_W / 2 + 4.9, 0),
  line(4.9, 0.05, BB_W / 2 - 2.45, -1.8), line(4.9, 0.05, BB_W / 2 - 2.45, 1.8), line(0.05, 3.6, BB_W / 2 - 4.9, 0),
]
// Volleyball court 18 x 9 with the attack lines
const VB_W = 18
const VB_D = 9
const LINES_RED = [
  line(VB_W, 0.05, 0, -VB_D / 2, LINE_Y + 0.001), line(VB_W, 0.05, 0, VB_D / 2, LINE_Y + 0.001),
  line(0.05, VB_D, -VB_W / 2, 0, LINE_Y + 0.001), line(0.05, VB_D, VB_W / 2, 0, LINE_Y + 0.001),
  line(0.05, VB_D, -3, 0, LINE_Y + 0.001), line(0.05, VB_D, 3, 0, LINE_Y + 0.001),
]

// --- Walls on the centre planes of SONIA_HALL, the dark lower band and the skirting on the inner faces
const WALLS = [
  box(W + t, H, t, cx, H / 2, minZ),
  box(W + t, H, t, cx, H / 2, maxZ),
  box(t, H, D, minX, H / 2, cz),
  box(t, H, D, maxX, H / 2, cz),
]
const BAND_H = 2.2
const BANDS = [
  box(W - t, BAND_H, 0.02, cx, BAND_H / 2, -INNER_Z + 0.01),
  box(W - t, BAND_H, 0.02, cx, BAND_H / 2, INNER_Z - 0.01),
  box(0.02, BAND_H, D - t, -INNER_X + 0.01, BAND_H / 2, cz),
  box(0.02, BAND_H, D - t, INNER_X - 0.01, BAND_H / 2, cz),
  box(W - t, 0.12, 0.04, cx, 0.06, -INNER_Z + 0.02),
  box(W - t, 0.12, 0.04, cx, 0.06, INNER_Z - 0.02),
  box(0.04, 0.12, D - t, -INNER_X + 0.02, 0.06, cz),
  box(0.04, 0.12, D - t, INNER_X - 0.02, 0.06, cz),
]

// --- Windows high on every wall: frames with two mullions, the glass on the dusk
const WIN_W = 2.0
const WIN_H = 1.3
const WIN_Y = 4.5
const WINDOW_FRAMES = []
const WINDOW_GLASS = []
function windowAt(x, z, alongX) {
  // alongX: the window lies along x (in the minZ / maxZ walls), else along z. `x`/`z` is the centre on the inner face.
  const sx = alongX ? WIN_W + 0.1 : 0.08
  const sz = alongX ? 0.08 : WIN_W + 0.1
  const bar = (len, high, cxx, cy, czz) => box(alongX ? len : 0.08, high, alongX ? 0.08 : len, cxx, cy, czz)
  WINDOW_FRAMES.push(
    box(sx, 0.06, sz, x, WIN_Y + WIN_H / 2 + 0.03, z),
    box(sx, 0.06, sz, x, WIN_Y - WIN_H / 2 - 0.03, z),
    bar(0.06, WIN_H + 0.12, alongX ? x - WIN_W / 2 - 0.02 : x, WIN_Y, alongX ? z : z - WIN_W / 2 - 0.02),
    bar(0.06, WIN_H + 0.12, alongX ? x + WIN_W / 2 + 0.02 : x, WIN_Y, alongX ? z : z + WIN_W / 2 + 0.02),
    bar(0.04, WIN_H, alongX ? x - 0.33 : x, WIN_Y, alongX ? z : z - 0.33),
    bar(0.04, WIN_H, alongX ? x + 0.33 : x, WIN_Y, alongX ? z : z + 0.33),
  )
  WINDOW_GLASS.push(box(alongX ? WIN_W : 0.02, WIN_H, alongX ? 0.02 : WIN_W, x, WIN_Y, z))
}
for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) {
  windowAt(x, -INNER_Z + 0.04, true)
  windowAt(x, INNER_Z - 0.04, true)
}
for (const z of [-5.5, -2, 1.5, 5]) {
  windowAt(-INNER_X + 0.04, z, false)
  windowAt(INNER_X - 0.04, z, false)
}

// --- Ceiling, trusses, the fluorescent fixtures
const CEILING_SLAB = [box(W + t, 0.1, D + t, cx, H, cz)]
const TRUSSES = [
  ...[-6, -2, 2, 6].map((x) => box(0.25, 0.35, D - t, x, H - 0.2, cz)),
  ...[-4, 0, 4].map((z) => box(W - t, 0.3, 0.2, cx, H - 0.45, z)),
]
const FIXTURE_Y = 5.0
// The eight fixtures; `flicker` is the gain on the shared flicker factor for the tubes that flicker (0 = steady).
export const SONIA_FIXTURES = []
for (const x of [-4.5, 4.5]) for (const z of [-6, -2, 2, 6]) SONIA_FIXTURES.push({ x, z, flicker: 0 })
SONIA_FIXTURES[1].flicker = 1 // x -4.5, z -2
SONIA_FIXTURES[6].flicker = 0.7 // x 4.5, z 2
SONIA_FIXTURES[3].flicker = 0.45 // x -4.5, z 6
const FIXTURE_BODIES = []
const STEADY_TUBES = []
for (const f of SONIA_FIXTURES) {
  FIXTURE_BODIES.push(
    box(1.3, 0.08, 0.26, f.x, FIXTURE_Y, f.z),
    box(0.02, H - FIXTURE_Y - 0.04, 0.02, f.x - 0.5, (H + FIXTURE_Y + 0.04) / 2, f.z),
    box(0.02, H - FIXTURE_Y - 0.04, 0.02, f.x + 0.5, (H + FIXTURE_Y + 0.04) / 2, f.z),
  )
  if (!f.flicker) STEADY_TUBES.push(box(1.2, 0.05, 0.05, f.x, FIXTURE_Y - 0.05, f.z))
}
const FLICKER_FIXTURES = SONIA_FIXTURES.filter((f) => f.flicker)
// Shadowless point lights under the fixtures: a wide steady one and two that flicker with their tubes.
export const SONIA_HALL_LIGHTS = [
  { position: [0, 4.6, -3], color: '#cfdcff', intensity: 34, distance: 24, decay: 2, flicker: 0 },
  { position: [-4.5, 4.7, -2], color: '#cfdcff', intensity: 20, distance: 14, decay: 2, flicker: 1 },
  { position: [4.5, 4.7, 2], color: '#cfdcff', intensity: 20, distance: 14, decay: 2, flicker: 0.7 },
]

// --- Wall bars (ribbstolar) on the west and east walls, clear of the doors
const WALL_BARS = []
function wallBarsAt(xFace, dir, z) {
  // dir: +1 on the west wall (bars protrude toward +x), -1 on the east wall
  const x = xFace + dir * 0.09
  WALL_BARS.push(box(0.07, 2.5, 0.07, x, 1.25, z - 0.465), box(0.07, 2.5, 0.07, x, 1.25, z + 0.465))
  for (let i = 0; i < 12; i++) WALL_BARS.push(box(0.035, 0.035, 0.9, x, 0.3 + i * 0.19, z))
}
for (const z of [-6.2, -5.1, -4.0, -2.9, -1.8, -0.7]) wallBarsAt(-INNER_X, 1, z)
for (const z of [1.5, 2.6, 3.7, 4.8, 5.9]) wallBarsAt(INNER_X, -1, z)

// --- The stopped clock on the north wall (between the windows)
const CLOCK_Z = -INNER_Z + 0.03
const CLOCK_Y = 3.3

// --- Doors: static parts (frames, thresholds, exit signs) merged for all four; the leaves are live meshes below
const THRESHOLD_H = 0.02
const THRESHOLD_D = 0.12
const THRESHOLD_FRONT = t / 2 + THRESHOLD_D // z where the threshold ends and the floor begins, in a door's frame
const DOOR_FRAMES = []
const DOOR_THRESHOLDS = []
const SIGN_BOXES = []
const SIGN_FACES = []
for (const d of SONIA_DOORS) {
  const hw = d.width / 2
  DOOR_FRAMES.push(
    doorBox(d, d.width + 0.16, 0.08, 0.1, 0, d.height + 0.04, t / 2 + 0.05),
    doorBox(d, 0.08, d.height + 0.08, 0.1, -hw - 0.04, d.height / 2 + 0.04, t / 2 + 0.05),
    doorBox(d, 0.08, d.height + 0.08, 0.1, hw + 0.04, d.height / 2 + 0.04, t / 2 + 0.05),
  )
  DOOR_THRESHOLDS.push(doorBox(d, d.width + 0.1, THRESHOLD_H, THRESHOLD_D, 0, THRESHOLD_H / 2, t / 2 + THRESHOLD_D / 2))
  SIGN_BOXES.push(doorBox(d, 0.42, 0.16, 0.06, 0, d.height + 0.25, t / 2 + 0.03))
  SIGN_FACES.push(doorBox(d, 0.38, 0.12, 0.012, 0, d.height + 0.25, t / 2 + 0.065))
}
// The red cross of a tried door and the chalk marks of the correct one, in the leaf's space (leaf centre at the origin, front at +z).
const CROSS_PARTS = [0.785, -0.785].map((a) => {
  const g = new THREE.BoxGeometry(1.5, 0.1, 0.02)
  g.rotateZ(a)
  g.translate(0, 0, 0.045)
  return g
})
// Chalk smudges around the handle: [dx, dy, rotation, length factor] in metres relative to the handle (x along the door).
const SMUDGES = [
  [-0.06, 0.05, 0.5, 1],
  [0.05, -0.04, -0.7, 0.8],
  [0.02, 0.09, 1.2, 0.6],
  [-0.09, -0.06, -0.2, 0.7],
  [0.1, 0.04, 0.9, 0.5],
  [-0.02, -0.1, 2.0, 0.6],
]
const LEAF_FRONT = t / 2 + 0.04 + 0.03 // z of the closed leaf's front face in a door's frame

// --- Equipment, from SONIA_EQUIPMENT (the positions match the colliders; every solid piece fills its footprint)
const EQ = Object.fromEntries(SONIA_EQUIPMENT.map((e) => [e.name, e]))
const mat = EQ.mat
const MAT = [box(mat.w, mat.h, mat.d, mat.position[0], mat.h / 2, mat.position[2])]
const MAT_TOP = [box(mat.w - 0.2, 0.012, mat.d - 0.2, mat.position[0], mat.h + 0.006, mat.position[2])]
// Thin mats the player walks on (no collider): the run-up to the vault, the landing mat behind it, under the bars.
const vault = EQ.vault
const bars = EQ.bars
const RUNUP_MAT = box(1.0, 0.05, 3.2, vault.position[0], 0.025, vault.position[2] - vault.d / 2 - 1.65)
const LANDING_MAT = box(1.6, 0.06, 1.9, vault.position[0], 0.03, vault.position[2] + vault.d / 2 + 1.0)
const BARS_MAT = box(bars.w - 0.2, 0.06, bars.d - 0.1, bars.position[0], 0.03, bars.position[2])

const tr = EQ.trampoline
const [tx, , tz] = tr.position
const hw = tr.w / 2
const TRAMPOLINE_METAL = [
  box(tr.w, 0.06, 0.06, tx, tr.h - 0.03, tz - hw + 0.03), box(tr.w, 0.06, 0.06, tx, tr.h - 0.03, tz + hw - 0.03),
  box(0.06, 0.06, tr.w, tx - hw + 0.03, tr.h - 0.03, tz), box(0.06, 0.06, tr.w, tx + hw - 0.03, tr.h - 0.03, tz),
  box(0.06, tr.h - 0.06, 0.06, tx - hw + 0.06, (tr.h - 0.06) / 2, tz - hw + 0.06), box(0.06, tr.h - 0.06, 0.06, tx + hw - 0.06, (tr.h - 0.06) / 2, tz - hw + 0.06),
  box(0.06, tr.h - 0.06, 0.06, tx - hw + 0.06, (tr.h - 0.06) / 2, tz + hw - 0.06), box(0.06, tr.h - 0.06, 0.06, tx + hw - 0.06, (tr.h - 0.06) / 2, tz + hw - 0.06),
  box(tr.w - 0.12, 0.04, 0.04, tx, 0.1, tz - hw + 0.06), box(tr.w - 0.12, 0.04, 0.04, tx, 0.1, tz + hw - 0.06),
]
for (let i = 0; i < 8; i++) {
  const o = -0.6 + i * 0.1714
  TRAMPOLINE_METAL.push(box(0.03, 0.02, 0.2, tx + o, tr.h - 0.035, tz - hw + 0.13), box(0.03, 0.02, 0.2, tx + o, tr.h - 0.035, tz + hw - 0.13))
  TRAMPOLINE_METAL.push(box(0.2, 0.02, 0.03, tx - hw + 0.13, tr.h - 0.035, tz + o), box(0.2, 0.02, 0.03, tx + hw - 0.13, tr.h - 0.035, tz + o))
}
const TRAMPOLINE_BED = [box(tr.w - 0.44, 0.02, tr.w - 0.44, tx, tr.h - 0.04, tz)]
const TRAMPOLINE_PADS = [
  box(tr.w, 0.04, 0.22, tx, tr.h + 0.01, tz - hw + 0.11), box(tr.w, 0.04, 0.22, tx, tr.h + 0.01, tz + hw - 0.11),
  box(0.22, 0.04, tr.w, tx - hw + 0.11, tr.h + 0.01, tz), box(0.22, 0.04, tr.w, tx + hw - 0.11, tr.h + 0.01, tz),
]

const beam = EQ.beam
const [bx, , bz] = beam.position
const BEAM_TOP = [box(beam.w, 0.16, 0.2, bx, beam.h - 0.08, bz)]
const BEAM_BASE = [
  box(beam.w, 0.04, beam.d, bx, 0.02, bz),
  box(0.12, beam.h - 0.2, beam.d - 0.02, bx - beam.w / 2 + 0.6, (beam.h - 0.2) / 2 + 0.04, bz),
  box(0.12, beam.h - 0.2, beam.d - 0.02, bx + beam.w / 2 - 0.6, (beam.h - 0.2) / 2 + 0.04, bz),
]

const [vx, , vz] = vault.position
const VAULT_SECTIONS = []
for (let i = 0; i < 4; i++) VAULT_SECTIONS.push(box(vault.w - i * 0.09, 0.3, vault.d - i * 0.07, vx, 0.15 + i * 0.3, vz))
const VAULT_TOP = [box(vault.w - 0.34, 0.1, vault.d - 0.26, vx, vault.h - 0.05, vz)]

const [rx, , rz] = bars.position
const BARS_METAL = [
  box(0.06, bars.h, 0.06, rx - bars.w / 2 + 0.03, bars.h / 2, rz - bars.d / 2 + 0.03), box(0.06, bars.h, 0.06, rx + bars.w / 2 - 0.03, bars.h / 2, rz - bars.d / 2 + 0.03),
  box(0.06, bars.h, 0.06, rx - bars.w / 2 + 0.03, bars.h / 2, rz + bars.d / 2 - 0.03), box(0.06, bars.h, 0.06, rx + bars.w / 2 - 0.03, bars.h / 2, rz + bars.d / 2 - 0.03),
  box(bars.w, 0.05, 0.05, rx, 0.025, rz - bars.d / 2 + 0.025), box(bars.w, 0.05, 0.05, rx, 0.025, rz + bars.d / 2 - 0.025),
  box(0.05, 0.05, bars.d, rx - bars.w / 2 + 0.025, 0.025, rz), box(0.05, 0.05, bars.d, rx + bars.w / 2 - 0.025, 0.025, rz),
]
const BARS_GRIPS = [
  box(bars.w - 0.1, 0.05, 0.05, rx, 1.6, rz - bars.d / 2 + 0.03), // the low bar
  box(bars.w - 0.1, 0.05, 0.05, rx, bars.h - 0.04, rz + bars.d / 2 - 0.03), // the high bar
]

/** A fluorescent tube that flickers: its emissive follows the shared flicker factor, scaled by `gain`. */
function FlickerTube({ fixture }) {
  const mat = useRef()
  useFlicker((factor) => {
    if (mat.current) mat.current.emissiveIntensity = TUBE_EMISSIVE * (1 - (1 - factor) * fixture.flicker)
  })
  return (
    <mesh position={[fixture.x, FIXTURE_Y - 0.05, fixture.z]}>
      <boxGeometry args={[1.2, 0.05, 0.05]} />
      <meshStandardMaterial ref={mat} color={TUBE} emissive={TUBE} emissiveIntensity={TUBE_EMISSIVE} toneMapped={false} />
    </mesh>
  )
}

function HallLight({ light }) {
  const ref = useLightFlicker(light.intensity)
  return <pointLight ref={light.flicker ? ref : undefined} position={light.position} color={light.color} intensity={light.intensity} distance={light.distance} decay={light.decay} />
}

/**
 * @param {object} props
 * @param {number[]} props.triedDoors  indices of the doors tried (the red cross)
 * @param {number|null} props.openDoor  the door that has been opened (won): swung open, the corridor light in the opening
 * @param {number|null} props.clueDoor  the door with the clues (the strip of light under it, the chalk on the handle)
 * @param {number} props.clueStrength  0..1 scale of the clues (the strip's glow and spill, the chalk's opacity)
 * @param {object} props.clues  SONIA_CLUES (soniaLayout.js): sizes, colours and strengths of the strip, the chalk and the handle
 */
function SoniaHall({ triedDoors = [], openDoor = null, clueDoor = null, clueStrength = 1, clues = SONIA_CLUES }) {
  const crossGeometry = useMemo(() => mergeGeometries(CROSS_PARTS), [])
  const floorMap = useMemo(() => floorTexture(), [])
  useEffect(
    () => () => {
      crossGeometry.dispose()
      floorMap.dispose()
    },
    [crossGeometry, floorMap],
  )
  const strength = Math.max(0, Math.min(1, clueStrength))
  const { lightStrip, chalk, handle } = clues

  return (
    <group name="sonia-hall">
      <mesh name="sonia-floor" geometry={FLOOR_GEOMETRY} receiveShadow>
        <meshStandardMaterial map={floorMap} roughness={0.6} />
      </mesh>
      <Merged parts={LINES_WHITE} color={LINE_WHITE} roughness={0.5} receiveShadow={false} />
      <Merged parts={LINES_RED} color={LINE_RED} roughness={0.5} receiveShadow={false} />

      <Merged parts={WALLS} color={WALL} roughness={0.9} />
      <Merged parts={BANDS} color={BAND} roughness={0.9} />
      <Merged parts={WINDOW_FRAMES} color="#d6dbe0" roughness={0.6} receiveShadow={false} />
      <Merged parts={WINDOW_GLASS} color={GLASS} emissive={GLASS_GLOW} emissiveIntensity={0.45} roughness={0.2} metalness={0.2} receiveShadow={false} />

      <Merged parts={CEILING_SLAB} color={CEILING} roughness={1} receiveShadow={false} />
      <Merged parts={TRUSSES} color={TRUSS} roughness={0.8} receiveShadow={false} />
      <Merged parts={FIXTURE_BODIES} color={METAL} metalness={0.4} roughness={0.5} receiveShadow={false} />
      <Merged parts={STEADY_TUBES} color={TUBE} emissive={TUBE} emissiveIntensity={TUBE_EMISSIVE} toneMapped={false} receiveShadow={false} />
      {FLICKER_FIXTURES.map((f) => (
        <FlickerTube key={`${f.x},${f.z}`} fixture={f} />
      ))}
      {SONIA_HALL_LIGHTS.map((l, i) => (
        <HallLight key={i} light={l} />
      ))}

      <Merged parts={WALL_BARS} color={WOOD} roughness={0.7} castShadow />

      {/* The clock: stopped at five to twelve */}
      <group name="sonia-clock" position={[0, CLOCK_Y, CLOCK_Z]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.32, 0.32, 0.05, 24]} />
          <meshStandardMaterial color="#1f2328" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.026]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.28, 0.28, 0.01, 24]} />
          <meshStandardMaterial color="#e8e4d8" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.1, 0.035]}>
          <boxGeometry args={[0.03, 0.2, 0.01]} />
          <meshStandardMaterial color="#111111" />
        </mesh>
        <mesh position={[-0.07, 0.11, 0.035]} rotation={[0, 0, 0.5]}>
          <boxGeometry args={[0.025, 0.26, 0.01]} />
          <meshStandardMaterial color="#111111" />
        </mesh>
      </group>

      {/* Doors: the merged static parts, then a live group per door */}
      <Merged parts={DOOR_FRAMES} color={DOOR_FRAME} roughness={0.7} castShadow />
      <Merged parts={DOOR_THRESHOLDS} color={METAL} metalness={0.5} roughness={0.4} receiveShadow={false} />
      <Merged parts={SIGN_BOXES} color="#1c2a22" roughness={0.8} receiveShadow={false} />
      <Merged parts={SIGN_FACES} color="#1f8a4a" emissive={EXIT_GREEN} emissiveIntensity={0.9} receiveShadow={false} />
      {SONIA_DOORS.map((door) => {
        const tried = triedDoors.includes(door.index)
        const open = openDoor === door.index
        const clue = clueDoor === door.index
        const hw = door.width / 2
        const hx = handle.offset * door.width // along the door from its centre, to the right as seen from the hall
        const hy = handle.height - door.height / 2 // in the leaf's space (the leaf is centred at door.height / 2)
        const lightWidth = door.width * lightStrip.width
        const boost = open ? 2 : 1 // the opened door lets the corridor light through
        return (
          <group key={door.index} name={`sonia-door-${door.index}-group`} position={[door.position[0], 0, door.position[2]]} rotation={[0, doorYaw(door), 0]}>
            {/* The lit corridor in the opening, seen when the leaf is open */}
            <mesh name={`sonia-door-${door.index}-glow`} position={[0, door.height / 2, t / 2 + 0.025]} visible={open}>
              <boxGeometry args={[door.width - 0.04, door.height - 0.04, 0.01]} />
              <meshStandardMaterial color="#fff1d0" emissive="#ffd9a0" emissiveIntensity={1.0} toneMapped={false} />
            </mesh>
            {/* The clues: the strip of light under the door (the chalk sits on the leaf below) */}
            {clue && (
              <group name={`sonia-clue-${door.index}`} userData={{ door: door.index }}>
                <group name={`sonia-lightstrip-${door.index}`}>
                  {/* The bright line stands on the threshold (THRESHOLD_H high), so the whole `gap` shows; the spill starts past it. */}
                  <mesh position={[0, THRESHOLD_H + lightStrip.gap / 2, LEAF_FRONT + 0.004]}>
                    <boxGeometry args={[lightWidth, lightStrip.gap, 0.01]} />
                    <meshBasicMaterial color={lightStrip.color} transparent opacity={strength} toneMapped={false} />
                  </mesh>
                  <mesh position={[0, 0.012, THRESHOLD_FRONT + lightStrip.spill / 2]} rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[lightWidth, lightStrip.spill]} />
                    <meshBasicMaterial color={lightStrip.color} transparent opacity={Math.min(0.8, lightStrip.spillOpacity * strength * boost)} depthWrite={false} toneMapped={false} />
                  </mesh>
                  {lightStrip.lightIntensity > 0 && (
                    <pointLight position={[0, 0.1, LEAF_FRONT + 0.3]} color={lightStrip.color} intensity={lightStrip.lightIntensity * strength * boost} distance={lightStrip.lightDistance} />
                  )}
                </group>
              </group>
            )}
            <group name={`sonia-door-${door.index}-hinge`} position={[-hw, 0, t / 2 + 0.04]} rotation={[0, open ? -1.6 : 0, 0]}>
              <mesh
                name={`sonia-door-${door.index}`}
                userData={{ index: door.index, tried, open }}
                position={[hw, door.height / 2, 0]}
                castShadow
              >
                <boxGeometry args={[door.width - 0.04, door.height - 0.04, 0.06]} />
                <meshStandardMaterial color={DOOR} roughness={0.6} metalness={0.1} />
                {/* The small window in the leaf and the handle (SONIA_CLUES.handle: the same on every door) */}
                <mesh position={[0, 0.45, 0.035]}>
                  <boxGeometry args={[0.26, 0.5, 0.02]} />
                  <meshStandardMaterial color="#101620" emissive="#1a2233" emissiveIntensity={0.3} roughness={0.2} metalness={0.3} />
                </mesh>
                <mesh name={`sonia-handle-${door.index}`} position={[hx, hy, 0.03 + 0.03]}>
                  <boxGeometry args={[handle.length, 0.025, 0.05]} />
                  <meshStandardMaterial color={handle.color} metalness={0.6} roughness={0.4} />
                </mesh>
                {clue && (
                  <group name={`sonia-chalk-${door.index}`} position={[hx, hy, 0.03]}>
                    {/* Dust on the handle itself, then the smudges on the door around it. */}
                    <mesh position={[0, 0.013, 0.03]}>
                      <boxGeometry args={[handle.length * 0.7 * chalk.size, 0.006, 0.052]} />
                      <meshBasicMaterial color={chalk.color} transparent opacity={chalk.opacity * strength} toneMapped={false} />
                    </mesh>
                    {SMUDGES.slice(0, chalk.marks).map(([dx, dy, rot, len], i) => (
                      <mesh key={i} position={[dx * chalk.size, dy * chalk.size, 0.002]} rotation={[0, 0, rot]}>
                        <planeGeometry args={[0.12 * len * chalk.size, 0.018 * chalk.size]} />
                        <meshBasicMaterial color={chalk.color} transparent opacity={chalk.opacity * 0.8 * strength} depthWrite={false} toneMapped={false} />
                      </mesh>
                    ))}
                  </group>
                )}
                <mesh name={`sonia-door-${door.index}-cross`} geometry={crossGeometry} visible={tried && !open}>
                  <meshStandardMaterial color={CROSS} emissive="#7a0a10" emissiveIntensity={0.5} roughness={0.6} />
                </mesh>
              </mesh>
            </group>
          </group>
        )
      })}

      {/* Equipment on the positions of SONIA_EQUIPMENT */}
      <group name="sonia-mat">
        <Merged parts={MAT} color={BLUE} roughness={0.9} />
        <Merged parts={MAT_TOP} color={BLUE_LIGHT} roughness={0.9} receiveShadow={false} />
      </group>
      <mesh name="sonia-mat-runup" geometry={RUNUP_MAT} receiveShadow>
        <meshStandardMaterial color={BLUE} roughness={0.9} />
      </mesh>
      <mesh name="sonia-mat-landing" geometry={LANDING_MAT} receiveShadow>
        <meshStandardMaterial color={BLUE_LIGHT} roughness={0.9} />
      </mesh>
      <mesh name="sonia-mat-bars" geometry={BARS_MAT} receiveShadow>
        <meshStandardMaterial color={BLUE} roughness={0.9} />
      </mesh>
      <group name="sonia-trampoline">
        <Merged parts={TRAMPOLINE_METAL} color={METAL} metalness={0.5} roughness={0.4} castShadow />
        <Merged parts={TRAMPOLINE_BED} color="#151515" roughness={1} />
        <Merged parts={TRAMPOLINE_PADS} color={BLUE} roughness={0.9} />
      </group>
      <group name="sonia-beam">
        <Merged parts={BEAM_TOP} color="#c9b28a" roughness={0.8} castShadow />
        <Merged parts={BEAM_BASE} color={DARK_METAL} metalness={0.4} roughness={0.5} castShadow />
      </group>
      <group name="sonia-vault">
        <Merged parts={VAULT_SECTIONS} color="#9c7449" roughness={0.7} castShadow />
        <Merged parts={VAULT_TOP} color="#4a3326" roughness={0.6} />
      </group>
      <group name="sonia-bars">
        <Merged parts={BARS_METAL} color={METAL} metalness={0.5} roughness={0.4} castShadow />
        <Merged parts={BARS_GRIPS} color="#d8c39a" roughness={0.6} castShadow />
      </group>
    </group>
  )
}

export default SoniaHall
