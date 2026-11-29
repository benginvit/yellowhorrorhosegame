// Unit tests for Selma's step/mistake rules (src/levels/selmaLayout.js) and room colliders. Run: npm run test:unit
import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'

register('./resolve-js-hook.mjs', import.meta.url)
const L = await import('../../src/levels/selmaLayout.js')
const { SELMA_COLLIDERS } = await import('../../src/levels/colliders/selma.js')
const { resolveMovement, PLAYER_RADIUS } = await import('../../src/utils/collision.js')

const start = { selmaPhase: 'nails', selmaNail: 0, selmaStep: 'file', selmaMistakes: 0 }

test('15 hits (5 nails x 3 steps) give won; steps run file -> polish -> dry per nail', () => {
  let s = start
  const seen = []
  for (let i = 0; i < L.SELMA_NAILS * L.SELMA_STEPS.length; i++) {
    seen.push(`${s.selmaNail}:${s.selmaStep}`)
    assert.equal(s.selmaPhase, 'nails')
    s = L.applySelmaStepResult(s, true)
  }
  assert.equal(s.selmaPhase, 'won')
  assert.deepEqual(seen.slice(0, 4), ['0:file', '0:polish', '0:dry', '1:file'])
  assert.equal(s.selmaMistakes, 0)
})

test('a miss costs a mistake and repeats the moment; the 3rd mistake is lost', () => {
  let s = L.applySelmaStepResult(start, true)
  s = L.applySelmaStepResult(s, false)
  assert.deepEqual([s.selmaPhase, s.selmaNail, s.selmaStep, s.selmaMistakes], ['nails', 0, 'polish', 1])
  s = L.applySelmaStepResult(L.applySelmaStepResult(s, false), false)
  assert.deepEqual([s.selmaPhase, s.selmaMistakes], ['lost', L.SELMA_MAX_MISTAKES])
})

test('results outside the nails phase change nothing', () => {
  for (const selmaPhase of [null, 'intro', 'won', 'lost']) {
    const s = { ...start, selmaPhase }
    assert.equal(L.applySelmaStepResult(s, true), s)
    assert.equal(L.applySelmaStepResult(s, false), s)
  }
})

test('timing gets faster and the green field narrower per nail', () => {
  for (let n = 1; n < L.SELMA_NAILS; n++) {
    assert.ok(L.selmaTiming(n).markerSpeed > L.selmaTiming(n - 1).markerSpeed)
    assert.ok(L.selmaTiming(n).fieldWidth < L.selmaTiming(n - 1).fieldWidth)
  }
})

test('the player cannot leave the room', () => {
  const { minX, maxX, minZ, maxZ } = L.SELMA_ROOM
  for (const [dx, dz] of [[20, 0], [-20, 0], [0, 20], [0, -20]]) {
    const p = resolveMovement({ x: L.PLAYER_START[0], z: L.PLAYER_START[2] }, { x: dx, z: dz }, SELMA_COLLIDERS, PLAYER_RADIUS)
    assert.ok(p.x > minX && p.x < maxX && p.z > minZ && p.z < maxZ, `${dx},${dz} -> ${p.x},${p.z}`)
  }
})

test('marker sweeps 0 -> 1 -> 0 at markerSpeed bar lengths per second', () => {
  assert.equal(L.selmaMarkerPos(0, 1), 0)
  assert.equal(L.selmaMarkerPos(500, 1), 0.5)
  assert.equal(L.selmaMarkerPos(1000, 1), 1)
  assert.equal(L.selmaMarkerPos(1500, 1), 0.5)
  assert.ok(Math.abs(L.selmaMarkerPos(2000, 1)) < 1e-9)
  assert.ok(Math.abs(L.selmaMarkerPos(1250, 0.8) - 1) < 1e-9)
})

test('the green field stays on the bar, away from the marker start, and a repeated moment moves it', () => {
  for (let nail = 0; nail < L.SELMA_NAILS; nail++) {
    const { fieldWidth } = L.selmaTiming(nail)
    for (const step of L.SELMA_STEPS) {
      for (let attempt = 0; attempt < L.SELMA_MAX_MISTAKES; attempt++) {
        const start = L.selmaFieldStart(nail, step, attempt, fieldWidth)
        assert.ok(start >= L.SELMA_FIELD_MARGIN - 1e-9 && start + fieldWidth <= 1 - L.SELMA_FIELD_MARGIN + 1e-9)
        assert.equal(L.selmaInField(0, start, fieldWidth), false)
        assert.equal(L.selmaFieldStart(nail, step, attempt, fieldWidth), start)
      }
    }
  }
  assert.equal(L.selmaInField(0.5, 0.4, 0.2), true)
  assert.equal(L.selmaInField(0.7, 0.4, 0.2), false)
})
