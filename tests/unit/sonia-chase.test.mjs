// Unit tests for Sonia's chase cycle (src/levels/soniaChase.js), the door rules (src/levels/soniaLayout.js)
// and the hall colliders (src/levels/colliders/sonia.js). Run: npm run test:unit
import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'

register('./resolve-js-hook.mjs', import.meta.url)
const L = await import('../../src/levels/soniaLayout.js')
const C = await import('../../src/levels/soniaChase.js')
const { SONIA_COLLIDERS, SONIA_EQUIPMENT_COLLIDERS } = await import('../../src/levels/colliders/sonia.js')
const { resolveMovement, PLAYER_RADIUS, circleOverlapsBox } = await import('../../src/utils/collision.js')

const SPEED = 2.4
const far = { x: 0, z: 5.5 } // the player's start, 10 m from SONIA_START
const noRandom = () => 0 // always 'volt'
const dist = (a, b) => Math.hypot(a[0] - b.x, a[2] - b.z)

/** Steps `state` by `ms` in slices of `slice` ms (default 50) with a fixed player; returns the state and the motions seen. */
function run(state, ms, player, opts = {}, slice = 50) {
  const seen = []
  for (let t = 0; t < ms; t += slice) {
    state = C.stepSoniaChase(state, Math.min(slice, ms - t), player, { speed: SPEED, random: noRandom, ...opts })
    if (seen[seen.length - 1] !== state.motion) seen.push(state.motion)
  }
  return { state, seen }
}

test('the cycle runs run -> windup -> flip -> land -> run with the layout durations', () => {
  const d = C.soniaMotionDurations(1)
  assert.deepEqual(d, { run: L.RUN_MS, windup: L.WINDUP_MS, flip: L.FLIP_MS, land: L.LAND_PAUSE_MS })
  const total = d.run + d.windup + d.flip + d.land
  let s = C.createSoniaChase()
  assert.equal(s.motion, 'run')
  // Just before each boundary the motion is still the old one, right at it the next.
  s = run(s, d.run - 1, far).state
  assert.equal(s.motion, 'run')
  s = run(s, 1, far).state
  assert.equal(s.motion, 'windup')
  assert.equal(s.elapsedMs, 0)
  s = run(s, d.windup, far).state
  assert.equal(s.motion, 'flip')
  assert.equal(s.jumps, 1)
  s = run(s, d.flip, far).state
  assert.equal(s.motion, 'land')
  s = run(s, d.land, far).state
  assert.equal(s.motion, 'run')
  // Two whole cycles in one go.
  const { seen } = run(C.createSoniaChase(), total * 2, far)
  assert.deepEqual(seen, ['run', 'windup', 'flip', 'land', 'run', 'windup', 'flip', 'land', 'run'])
})

test('the result does not depend on the step size (one 3 s step = 60 x 50 ms = 3000 x 1 ms)', () => {
  const player = { x: 2, z: 1 }
  const a = run(C.createSoniaChase(), 3000, player, {}, 3000).state
  const b = run(C.createSoniaChase(), 3000, player, {}, 50).state
  const c = run(C.createSoniaChase(), 3000, player, {}, 1).state
  for (const other of [b, c]) {
    assert.equal(other.motion, a.motion)
    assert.equal(other.jumps, a.jumps)
    assert.ok(Math.abs(other.elapsedMs - a.elapsedMs) < 1e-6)
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(other.position[i] - a.position[i]) < 1e-6, `position[${i}] ${other.position[i]} vs ${a.position[i]}`)
  }
})

test('run: she runs straight at the player at the level speed x the speed factor and faces them', () => {
  const s1 = run(C.createSoniaChase(), 1000, far).state
  assert.equal(s1.motion, 'run')
  const moved = dist(L.SONIA_START, { x: s1.position[0], z: s1.position[2] })
  assert.ok(Math.abs(moved - SPEED) < 1e-6, `moved ${moved}`)
  assert.ok(s1.position[2] > L.SONIA_START[2]) // toward +z, where the player is
  assert.equal(s1.position[1], 0)
  assert.ok(Math.abs(s1.yaw - Math.atan2(far.x - s1.position[0], far.z - s1.position[2])) < 1e-9)
  const s2 = run(C.createSoniaChase(), 1000, far, { speedFactor: L.soniaSpeedFactor(2) }).state
  const moved2 = dist(L.SONIA_START, { x: s2.position[0], z: s2.position[2] })
  assert.ok(Math.abs(moved2 - SPEED * 1.3) < 1e-6, `moved ${moved2}`)
})

test('flip: a parabola from the takeoff spot to where the player stood at takeoff, FLIP_ARC_HEIGHT high, landing on the floor', () => {
  const d = C.soniaMotionDurations(1)
  // Let her run and wind up with the player at one spot, then move the player: the target stays.
  const player = { x: 3, z: 0 }
  let s = run(C.createSoniaChase(), d.run + d.windup, player).state
  assert.equal(s.motion, 'flip')
  assert.deepEqual(s.to, [player.x, player.z])
  assert.deepEqual(s.from, [s.position[0], s.position[2]])
  assert.ok(L.SONIA_TRICKS.includes(s.trick))
  const elsewhere = { x: -8, z: 6 }
  const mid = run(s, d.flip / 2, elsewhere).state
  assert.equal(mid.motion, 'flip')
  assert.ok(Math.abs(mid.t - 0.5) < 1e-9)
  assert.ok(Math.abs(mid.position[1] - L.FLIP_ARC_HEIGHT) < 1e-9, `top of the arc ${mid.position[1]}`)
  assert.ok(Math.abs(mid.position[0] - (s.from[0] + player.x) / 2) < 1e-9)
  assert.ok(Math.abs(mid.position[2] - (s.from[1] + player.z) / 2) < 1e-9)
  assert.ok(mid.spin > 0 && mid.spin <= Math.PI * 2 * 2)
  const landed = run(mid, d.flip / 2, elsewhere).state
  assert.equal(landed.motion, 'land')
  assert.deepEqual(landed.position, [player.x, 0, player.z])
  assert.equal(landed.spin, 0)
})

test('flip: a far player is approached by FLIP_ARC_LENGTH at most, and the target stays inside the hall', () => {
  const d = C.soniaMotionDurations(1)
  const s = run(C.createSoniaChase(), d.run + d.windup + d.flip, far).state
  assert.equal(s.motion, 'land')
  const flown = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1])
  assert.ok(Math.abs(flown - L.FLIP_ARC_LENGTH) < 1e-6, `flew ${flown}`)
  assert.ok(dist(L.SONIA_START, far) - L.RUN_MS / 1000 * SPEED > L.FLIP_ARC_LENGTH, 'the test player is out of one flip\'s reach')
  // The player pressed against a wall: she lands inside SONIA_BOUNDS.
  const corner = { x: L.SONIA_BOUNDS.maxX + 5, z: L.SONIA_BOUNDS.maxZ + 5 }
  const s2 = run(C.createSoniaChase({ start: [8, 0, 6] }), d.run + d.windup + d.flip, corner).state
  assert.ok(s2.to[0] <= L.SONIA_BOUNDS.maxX && s2.to[1] <= L.SONIA_BOUNDS.maxZ, `target ${s2.to}`)
  assert.ok(s2.position[0] <= L.SONIA_BOUNDS.maxX && s2.position[2] <= L.SONIA_BOUNDS.maxZ)
})

test('land: she stands still for LAND_PAUSE_MS (shorter with the speed factor) whatever the player does', () => {
  const d = C.soniaMotionDurations(1)
  const landed = run(C.createSoniaChase(), d.run + d.windup + d.flip, far).state
  assert.equal(landed.motion, 'land')
  const later = run(landed, d.land - 1, { x: -5, z: -5 }).state
  assert.equal(later.motion, 'land')
  assert.deepEqual(later.position, landed.position)
  assert.equal(run(later, 1, far).state.motion, 'run')
  const fast = C.soniaMotionDurations(L.soniaSpeedFactor(1))
  assert.ok(fast.land < d.land && fast.windup < d.windup)
  assert.equal(fast.run, d.run)
  assert.equal(fast.flip, d.flip)
})

test('the trick is drawn per jump from SONIA_TRICKS', () => {
  const d = C.soniaMotionDurations(1)
  const cycle = d.run + d.windup + d.flip + d.land
  const picks = [0, 0.5, 0.99]
  let i = 0
  const random = () => picks[i++ % picks.length]
  let s = C.createSoniaChase()
  const tricks = []
  for (let j = 0; j < 3; j++) {
    s = run(s, cycle, { x: s.position[0], z: s.position[2] + 1 }, { random }).state
    tricks.push(s.trick)
  }
  assert.deepEqual(tricks, ['volt', 'skruv', 'dubbelskruv'])
  assert.equal(C.pickSoniaTrick(() => 0.999), 'dubbelskruv')
  assert.equal(s.jumps, 3)
})

test('contact: a hit within SONIA_CATCH_DISTANCE, once per SONIA_DAMAGE_COOLDOWN_MS, never from high in the air', () => {
  const next = { x: L.SONIA_START[0] + 0.5, z: L.SONIA_START[2] }
  let s = C.stepSoniaChase(C.createSoniaChase(), 0, next, { speed: SPEED })
  assert.equal(s.hit, true)
  assert.equal(s.cooldownMs, L.SONIA_DAMAGE_COOLDOWN_MS)
  s = C.stepSoniaChase(s, L.SONIA_DAMAGE_COOLDOWN_MS - 1, next, { speed: SPEED })
  assert.equal(s.hit, false)
  s = C.stepSoniaChase(s, 1, next, { speed: SPEED })
  assert.equal(s.hit, true)
  // Out of reach: no hit.
  const awayState = C.stepSoniaChase(C.createSoniaChase(), 0, far, { speed: SPEED })
  assert.equal(awayState.hit, false)
  // A player 5 m away: the run leaves her 1.64 m short (no hit), the flip lands on them. Every hit of the
  // flip comes from its low end (y <= SONIA_CATCH_MAX_Y), none from the top of the arc.
  const d = C.soniaMotionDurations(1)
  const player = { x: 0, z: 0.5 }
  let f = run(C.createSoniaChase(), d.run + d.windup, player).state
  assert.equal(f.motion, 'flip')
  assert.equal(f.cooldownMs, 0, 'not hit during the run')
  const hits = []
  for (let t = 0; t < d.flip; t += 10) {
    f = C.stepSoniaChase(f, 10, player, { speed: SPEED, random: noRandom })
    if (f.hit) hits.push({ y: f.position[1], t: f.motion === 'flip' ? f.t : 1 })
    if (f.motion === 'flip' && Math.abs(f.t - 0.5) < 1e-9) assert.equal(f.hit, false, 'no hit from the top of the arc')
  }
  assert.equal(f.motion, 'land')
  assert.ok(hits.length >= 1, 'she hit the player during the flip (its low ends) or the landing')
  for (const h of hits) assert.ok(h.y <= L.SONIA_CATCH_MAX_Y, `hit at y ${h.y}, t ${h.t}`)
})

test('the state is never mutated and stays inside SONIA_BOUNDS', () => {
  const s0 = C.createSoniaChase()
  const frozen = JSON.stringify(s0)
  const outside = { x: 50, z: 50 }
  let s = s0
  for (let i = 0; i < 400; i++) {
    s = C.stepSoniaChase(s, 100, outside, { speed: 20 })
    assert.ok(s.position[0] <= L.SONIA_BOUNDS.maxX && s.position[2] <= L.SONIA_BOUNDS.maxZ, `${s.position}`)
    assert.ok(s.position[0] >= L.SONIA_BOUNDS.minX && s.position[2] >= L.SONIA_BOUNDS.minZ)
  }
  assert.equal(JSON.stringify(s0), frozen)
})

// --- doors (soniaLayout.js)

test('applySoniaDoor: the right door wins, a wrong door is marked once and ignored outside the chase', () => {
  const chase = { soniaPhase: 'chase', soniaCorrectDoor: 2, soniaTriedDoors: [] }
  const wrong = L.applySoniaDoor(chase, 1)
  assert.deepEqual(wrong, { state: { ...chase, soniaTriedDoors: [1] }, result: 'wrong' })
  const again = L.applySoniaDoor(wrong.state, 1)
  assert.equal(again.result, 'repeat')
  assert.equal(again.state, wrong.state)
  const more = L.applySoniaDoor(wrong.state, 3)
  assert.deepEqual(more.state.soniaTriedDoors, [1, 3])
  const won = L.applySoniaDoor(more.state, 2)
  assert.equal(won.result, 'won')
  assert.equal(won.state.soniaPhase, 'won')
  assert.deepEqual(won.state.soniaTriedDoors, [1, 3])
  for (const soniaPhase of [null, 'intro', 'won']) {
    const s = { ...chase, soniaPhase }
    assert.deepEqual(L.applySoniaDoor(s, 2), { state: s, result: null })
  }
  for (const bad of [-1, 4, 1.5, '1', null, undefined]) assert.deepEqual(L.applySoniaDoor(chase, bad), { state: chase, result: null })
})

test('the speed factor grows by SPEEDUP_PER_WRONG_DOOR per wrong door', () => {
  assert.equal(L.soniaSpeedFactor(0), 1)
  assert.ok(Math.abs(L.soniaSpeedFactor(1) - (1 + L.SPEEDUP_PER_WRONG_DOOR)) < 1e-12)
  assert.ok(Math.abs(L.soniaSpeedFactor(3) - (1 + 3 * L.SPEEDUP_PER_WRONG_DOOR)) < 1e-12)
  assert.equal(L.soniaSpeedFactor(-2), 1)
})

test('pickSoniaDoor covers 0..3 and nothing else; the four doors sit one per wall, apart from each other', () => {
  assert.equal(L.pickSoniaDoor(() => 0), 0)
  assert.equal(L.pickSoniaDoor(() => 0.26), 1)
  assert.equal(L.pickSoniaDoor(() => 0.5), 2)
  assert.equal(L.pickSoniaDoor(() => 0.999999), 3)
  assert.equal(L.SONIA_DOORS.length, 4)
  assert.deepEqual(L.SONIA_DOORS.map((d) => d.index), [0, 1, 2, 3])
  assert.deepEqual(new Set(L.SONIA_DOORS.map((d) => d.wall)).size, 4)
  for (const d of L.SONIA_DOORS) {
    assert.equal(d.position[d.wall.endsWith('X') ? 0 : 2], L.SONIA_HALL[d.wall], `${d.name} sits on its wall`)
    for (const o of L.SONIA_DOORS) if (o !== d) assert.ok(L.doorDistance(d.position[0], d.position[2], o) > 2 * L.DOOR_REACH, `${d.name} / ${o.name} are not both in reach`)
  }
})

test('nearestSoniaDoor: a door within DOOR_REACH, the closest when two, null in the middle of the hall', () => {
  for (const d of L.SONIA_DOORS) {
    const x = d.position[0] + d.facing[0] * 1.2
    const z = d.position[2] + d.facing[2] * 1.2
    assert.equal(L.nearestSoniaDoor(x, z), d.index)
    assert.equal(L.nearestSoniaDoor(d.position[0] + d.facing[0] * (L.DOOR_REACH + 0.01), d.position[2] + d.facing[2] * (L.DOOR_REACH + 0.01)), null)
  }
  assert.equal(L.nearestSoniaDoor(0, 0), null)
  assert.equal(L.nearestSoniaDoor(L.PLAYER_START[0], L.PLAYER_START[2]), null)
})

// --- colliders (colliders/sonia.js)

test('the player cannot leave the hall, the solid equipment blocks, the mat does not', () => {
  const { minX, maxX, minZ, maxZ } = L.SONIA_HALL
  for (const [dx, dz] of [[40, 0], [-40, 0], [0, 40], [0, -40], [30, 30]]) {
    const p = resolveMovement({ x: L.PLAYER_START[0], z: L.PLAYER_START[2] }, { x: dx, z: dz }, SONIA_COLLIDERS, PLAYER_RADIUS)
    assert.ok(p.x > minX && p.x < maxX && p.z > minZ && p.z < maxZ, `${dx},${dz} -> ${p.x},${p.z}`)
  }
  const solid = L.SONIA_EQUIPMENT.filter((e) => e.solid)
  assert.equal(SONIA_EQUIPMENT_COLLIDERS.length, solid.length)
  assert.ok(!SONIA_EQUIPMENT_COLLIDERS.some((c) => c.name === 'sonia-mat'))
  for (const e of solid) {
    const box = SONIA_EQUIPMENT_COLLIDERS.find((c) => c.name === `sonia-${e.name}`)
    // Walk straight at it from 2 m in front (+z side): stopped before the box.
    const start = { x: e.position[0], z: e.position[2] + e.d / 2 + 2 }
    const p = resolveMovement(start, { x: 0, z: -4 }, SONIA_COLLIDERS, PLAYER_RADIUS)
    assert.ok(!circleOverlapsBox(p.x, p.z, PLAYER_RADIUS, box), `${e.name}: walked into it (${p.x}, ${p.z})`)
    assert.ok(p.z >= box.maxZ + PLAYER_RADIUS - 1e-6, `${e.name}: stopped at ${p.z}`)
  }
  const mat = L.SONIA_EQUIPMENT.find((e) => e.name === 'mat')
  const onMat = resolveMovement({ x: mat.position[0], z: mat.position[2] + mat.d / 2 + 1 }, { x: 0, z: -mat.d - 1 }, SONIA_COLLIDERS, PLAYER_RADIUS)
  assert.ok(Math.abs(onMat.z - (mat.position[2] - mat.d / 2)) < 1e-9, 'walked across the mat')
})

test('the start poses and Sonia\'s start are clear of the colliders and inside the bounds', () => {
  for (const [x, , z] of [L.PLAYER_START, L.SONIA_START]) {
    assert.ok(x > L.SONIA_BOUNDS.minX && x < L.SONIA_BOUNDS.maxX && z > L.SONIA_BOUNDS.minZ && z < L.SONIA_BOUNDS.maxZ)
    for (const box of SONIA_COLLIDERS) assert.ok(!circleOverlapsBox(x, z, PLAYER_RADIUS, box), `(${x}, ${z}) overlaps ${box.name ?? 'a wall'}`)
  }
})

test('clue constants: the handle sits on every door, the light strip fits the door, every voice action has a line', () => {
  const { handle, lightStrip, chalk } = L.SONIA_CLUES
  for (const door of L.SONIA_DOORS) {
    assert.ok(Math.abs(handle.offset * door.width) + handle.length / 2 < door.width / 2, `handle within door ${door.index}`)
    assert.ok(handle.height > 0 && handle.height < door.height)
    assert.ok(lightStrip.width > 0 && lightStrip.width <= 1)
    const pose = L.doorFacePose(door)
    // The face is in front of the wall plane, on the hall side.
    assert.ok((pose.position[0] - door.position[0]) * door.facing[0] + (pose.position[2] - door.position[2]) * door.facing[2] > 0)
    assert.ok(Math.abs(Math.sin(pose.yaw) - door.facing[0]) < 1e-9 && Math.abs(Math.cos(pose.yaw) - door.facing[2]) < 1e-9)
  }
  assert.ok(chalk.marks >= 0 && chalk.opacity > 0 && chalk.opacity <= 1)
  assert.deepEqual(Object.keys(L.SONIA_LINE_KEYS).sort(), ['caught', 'failed', 'intro', 'laugh', 'success'])
})
