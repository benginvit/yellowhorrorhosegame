// Unit tests for the pure pose maths behind Sonia's figure (src/levels/soniaPose.js). Run: npm run test:unit
import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'

register('./resolve-js-hook.mjs', import.meta.url)
const P = await import('../../src/levels/soniaPose.js')
const { SONIA_TRICK_SPINS, SONIA_TRICKS } = await import('../../src/levels/soniaLayout.js')

const TWO_PI = Math.PI * 2
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`)

test('a volt somersaults: the body pitches by the spin about the sideways axis, tucked in the middle, straight at both ends', () => {
  assert.equal(P.soniaTrickAxis('volt'), 'pitch')
  const start = P.soniaPose({ motion: 'flip', trick: 'volt', t: 0, spin: 0 })
  const mid = P.soniaPose({ motion: 'flip', trick: 'volt', t: 0.5, spin: Math.PI })
  const end = P.soniaPose({ motion: 'flip', trick: 'volt', t: 1, spin: TWO_PI })
  assert.equal(start.tuck, 0)
  assert.equal(end.tuck, 0)
  assert.ok(mid.tuck > 0.95, `tucked at the top (${mid.tuck})`)
  near(mid.pitch, Math.PI)
  near(end.pitch, TWO_PI)
  assert.equal(mid.twist, 0)
  assert.equal(mid.arch, 0)
  assert.equal(mid.headFollow, 0) // the head stays with the body in the air
  assert.ok(mid.elbow > 1.5, 'the arms wrap the knees')
  assert.equal(mid.point, 1)
})

test('a skruv twists: the body turns by the spin about the long axis, straight with an arch, arms crossed; a dubbelskruv does it twice', () => {
  assert.equal(P.soniaTrickAxis('skruv'), 'twist')
  assert.equal(P.soniaTrickAxis('dubbelskruv'), 'twist')
  assert.equal(P.soniaTrickAxis(null), null)
  const mid = P.soniaPose({ motion: 'flip', trick: 'skruv', t: 0.5, spin: Math.PI })
  assert.equal(mid.pitch, 0)
  assert.equal(mid.tuck, 0)
  near(mid.twist, Math.PI)
  assert.ok(mid.arch > 0.25, `layout arch at the top (${mid.arch})`)
  assert.ok(mid.armYaw > 0.5 && mid.spread < 0, 'arms crossed over the chest')
  assert.equal(mid.headFollow, 0)
  // The chase gives twice the spin for a dubbelskruv (SONIA_TRICK_SPINS); the pose passes it straight through.
  assert.equal(P.soniaTrickTurns('dubbelskruv'), 2 * P.soniaTrickTurns('skruv'))
  const double = P.soniaPose({ motion: 'flip', trick: 'dubbelskruv', t: 0.5, spin: Math.PI * SONIA_TRICK_SPINS.dubbelskruv })
  near(double.twist, 2 * Math.PI * SONIA_TRICK_SPINS.skruv)
  assert.equal(double.pitch, 0)
  assert.equal(double.tuck, 0)
  // Every trick has an axis and the two axes never mix in one frame.
  for (const trick of SONIA_TRICKS) {
    const p = P.soniaPose({ motion: 'flip', trick, t: 0.4, spin: 2 })
    assert.ok((p.pitch === 0) !== (p.twist === 0), `${trick}: exactly one rotation axis`)
  }
})

test('the direct values are continuous across the motion boundaries: 0 (mod 2 pi) where the flip starts and ends', () => {
  const windup = P.soniaPose({ motion: 'windup', trick: null, t: 1, spin: 0 })
  const land = P.soniaPose({ motion: 'land', trick: 'volt', t: 0, spin: 0 })
  for (const trick of SONIA_TRICKS) {
    const turns = SONIA_TRICK_SPINS[trick]
    const takeoff = P.soniaPose({ motion: 'flip', trick, t: 0, spin: 0 })
    const landing = P.soniaPose({ motion: 'flip', trick, t: 1, spin: TWO_PI * turns })
    for (const key of P.SONIA_POSE_DIRECT) {
      near(takeoff[key], windup[key], 1e-9)
      const a = landing[key] % TWO_PI
      near(Math.min(a, TWO_PI - a), land[key], 1e-9)
    }
  }
  // The tuck ramps smoothly: no value jumps by more than a step's worth between neighbouring t.
  let prev = P.soniaTuck(0)
  for (let i = 1; i <= 100; i++) {
    const v = P.soniaTuck(i / 100)
    assert.ok(Math.abs(v - prev) < 0.08, `tuck jumps at t = ${i / 100}`)
    prev = v
  }
})

test('windup: crouched with the arms behind; run: the legs swing with the distance run and the arms counter-swing', () => {
  const w = P.soniaPose({ motion: 'windup', trick: null, t: 0.5, spin: 0 })
  assert.ok(w.crouch > 0.5, 'knees bent')
  assert.ok(w.armPitch < -1, 'arms behind the back')
  assert.ok(w.lean > 0.3, 'leaning into the takeoff')
  const r = P.soniaPose({ motion: 'run', trick: null, t: 0.5, spin: 0 })
  assert.equal(r.run, 1)
  assert.equal(w.run, 0)
  assert.equal(P.soniaRunSwing(0), 0)
  const quarter = Math.PI / 2 / P.SONIA_RUN_CYCLE
  near(P.soniaRunSwing(quarter), P.SONIA_RUN_SWING, 1e-9)
  near(P.soniaRunSwing(3 * quarter), -P.SONIA_RUN_SWING, 1e-9)
})

test('land: the knees absorb and straighten, the arms go up in the salute, then the head turns to the player and tilts', () => {
  const first = P.soniaPose({ motion: 'land', trick: 'volt', t: 0, spin: 0 })
  const settled = P.soniaPose({ motion: 'land', trick: 'volt', t: P.SONIA_LAND_ABSORB, spin: 0 })
  assert.ok(first.crouch > 0.3, 'the landing is absorbed')
  near(settled.crouch, 0, 1e-9)
  assert.equal(first.armPitch, P.SONIA_SALUTE_ARMS)
  assert.ok(first.spread > 0.3, 'arms out in a V')
  // Looking ahead first, at the player after SONIA_HEAD_TURN_AT.
  assert.equal(P.soniaPose({ motion: 'land', trick: 'volt', t: P.SONIA_HEAD_TURN_AT - 0.01, spin: 0 }).headFollow, 0)
  const turned = P.soniaPose({ motion: 'land', trick: 'volt', t: P.SONIA_HEAD_TURN_AT + 0.25, spin: 0 })
  assert.equal(turned.headFollow, 1)
  assert.ok(turned.tilt > 0.2, 'the head tilts once she looks at the player')
  assert.equal(first.tilt, 0)
  // Monotone: headFollow never decreases over the pause.
  let prev = 0
  for (let i = 0; i <= 20; i++) {
    const h = P.soniaPose({ motion: 'land', trick: 'volt', t: i / 20, spin: 0 }).headFollow
    assert.ok(h >= prev - 1e-12)
    prev = h
  }
})

test('every pose value is a finite number for every motion and trick', () => {
  for (const motion of ['run', 'windup', 'flip', 'land']) {
    for (const trick of [null, ...SONIA_TRICKS]) {
      for (const t of [0, 0.3, 0.7, 1]) {
        const p = P.soniaPose({ motion, trick, t, spin: t * TWO_PI })
        for (const key of [...P.SONIA_POSE_DIRECT, ...P.SONIA_POSE_EASED]) assert.ok(Number.isFinite(p[key]), `${motion}/${trick}/${t}: ${key} = ${p[key]}`)
      }
    }
  }
})

test('the feet never go through the floor: the hip height follows the real leg angles over the whole cycle, blends between motions included', () => {
  const { hipY, thigh, shin, footH } = P.SONIA_LEGS
  near(hipY, thigh + shin + footH, 1e-9)
  // Standing straight the hip is at the standing height and the feet are flat on the floor.
  const rest = P.soniaPose({ motion: 'land', trick: 'volt', t: 1, spin: 0 })
  near(P.soniaHipHeight({ ...rest, lean: 0, legSpread: 0 }), hipY, 1e-9)
  near(P.soniaFootClearance({ ...rest, lean: 0, legSpread: 0 }), 0, 1e-9)

  const samples = []
  for (const motion of ['run', 'windup', 'land']) for (let i = 0; i <= 20; i++) samples.push(P.soniaPose({ motion, trick: 'volt', t: i / 20, spin: 0 }))
  // The eased values sit between the targets of neighbouring motions: blends of the pairs cover them.
  const pairs = [['land', 'run'], ['run', 'windup'], ['windup', 'land'], ['flip', 'land']]
  for (const [a, b] of pairs) {
    const pa = P.soniaPose({ motion: a, trick: 'volt', t: a === 'flip' ? 1 : 1, spin: 0 })
    const pb = P.soniaPose({ motion: b, trick: 'volt', t: 0, spin: 0 })
    for (let k = 0; k <= 10; k++) {
      const w = k / 10
      const mix = {}
      for (const key of [...P.SONIA_POSE_DIRECT, ...P.SONIA_POSE_EASED]) mix[key] = pa[key] * (1 - w) + pb[key] * w
      samples.push(mix)
    }
  }
  let worstHip = Infinity
  for (const sample of samples) {
    for (const swing of [-P.SONIA_RUN_SWING, -0.4, 0, 0.4, P.SONIA_RUN_SWING]) {
      const clearance = P.soniaFootClearance(sample, swing * sample.run, 0)
      assert.ok(clearance >= -0.01, `foot ${clearance.toFixed(3)} below the floor (crouch ${sample.crouch.toFixed(2)}, lean ${sample.lean.toFixed(2)}, swing ${swing})`)
      const hip = P.soniaHipHeight(sample, swing * sample.run, 0)
      worstHip = Math.min(worstHip, hip)
      // Pointed toes (right after a landing) stand her on tiptoe, a little above the standing height; a crouch lowers it.
      assert.ok(hip <= hipY + 0.2 && hip > 0.45, `hip ${hip.toFixed(3)} is out of range`)
    }
  }
  // The crouch really lowers the hip (the windup is the deepest), and the windup's feet are flat enough to stand on.
  assert.ok(worstHip < hipY - 0.1, `the deepest crouch only lowered the hip to ${worstHip.toFixed(3)}`)
  const windup = P.soniaPose({ motion: 'windup', trick: null, t: 0.5, spin: 0 })
  const angles = P.soniaLegAngles(windup, 0)
  assert.ok(Math.abs(angles.lean + angles.left.thigh + angles.left.shin + angles.left.foot) < 0.6, 'the foot stays roughly flat in the windup')
})
