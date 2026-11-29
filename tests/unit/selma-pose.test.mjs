// Unit tests for the pure helpers behind Selma's 3D (src/levels/selmaPose.js). Run: npm run test:unit
import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'

register('./resolve-js-hook.mjs', import.meta.url)
const P = await import('../../src/levels/selmaPose.js')
const { SELMA_NAILS, SELMA_EAT_MS } = await import('../../src/levels/selmaLayout.js')

test('nail states: done before the current nail, the current one painted from dry on, all done in won', () => {
  assert.deepEqual(P.selmaNailStates({ selmaPhase: 'nails', selmaNail: 0, selmaStep: 'file' }), ['current', 'todo', 'todo', 'todo', 'todo'])
  assert.deepEqual(P.selmaNailStates({ selmaPhase: 'nails', selmaNail: 2, selmaStep: 'polish' }), ['done', 'done', 'current', 'todo', 'todo'])
  assert.deepEqual(P.selmaNailStates({ selmaPhase: 'nails', selmaNail: 2, selmaStep: 'dry' }), ['done', 'done', 'done', 'todo', 'todo'])
  assert.deepEqual(P.selmaNailStates({ selmaPhase: 'won', selmaNail: 4, selmaStep: 'dry' }), Array(SELMA_NAILS).fill('done'))
  assert.deepEqual(P.selmaNailStates({ selmaPhase: 'intro', selmaNail: 0, selmaStep: 'file' }), Array(SELMA_NAILS).fill('todo'))
  assert.deepEqual(P.selmaNailStates({ selmaPhase: 'lost', selmaNail: 3, selmaStep: 'file' }), ['done', 'done', 'done', 'todo', 'todo'])
  assert.equal(P.selmaEffectNail({ selmaPhase: 'nails', selmaNail: 3 }), 3)
  assert.equal(P.selmaEffectNail({ selmaPhase: 'intro', selmaNail: 0 }), -1)
})

test('anger grows with the mistakes: normal, pink cheeks + pressed mouth, red + narrow eyes + twitch', () => {
  const a0 = P.selmaAnger(0)
  const a1 = P.selmaAnger(1)
  const a2 = P.selmaAnger(2)
  assert.deepEqual([a0.red, a0.cheeks, a0.eyes, a0.twitch, a0.mouth], [0, 0, 0, 0, 'smile'])
  assert.equal(a1.cheeks, 1)
  assert.equal(a1.mouth, 'pressed')
  assert.ok(a1.red < 0.5 && a1.red >= 0)
  assert.equal(a2.red, 1)
  assert.equal(a2.mouth, 'snarl')
  assert.ok(a2.eyes > a1.eyes && a1.eyes >= a0.eyes)
  assert.ok(a2.twitch > 0)
  assert.deepEqual(P.selmaAnger(3), a2) // lost is drawn like 2 until the eat sequence
  assert.deepEqual(P.selmaAnger(undefined), a0)
})

test('shake: full at the mistake, gone after SELMA_SHAKE_S, never negative', () => {
  assert.equal(P.selmaShake(0), 1)
  assert.ok(P.selmaShake(P.SELMA_SHAKE_S / 2) > 0 && P.selmaShake(P.SELMA_SHAKE_S / 2) < 1)
  assert.equal(P.selmaShake(P.SELMA_SHAKE_S), 0)
  assert.equal(P.selmaShake(-1), 0)
})

test('eat sequence: sits -> stands, jaw grows, lunges to the camera within SELMA_EAT_MS, ends wide open', () => {
  const total = SELMA_EAT_MS / 1000
  assert.deepEqual(P.selmaEatPose(0), { stand: 0, jaw: 0, lunge: 0, bite: 1 })
  const rise = P.selmaEatPose(total * P.EAT_RISE_END)
  assert.equal(rise.stand, 1)
  assert.equal(rise.lunge, 0)
  const grown = P.selmaEatPose(total * P.EAT_GROW_END)
  assert.equal(grown.jaw, 1)
  assert.equal(grown.lunge, 0)
  const mid = P.selmaEatPose(total * (P.EAT_GROW_END + P.EAT_LUNGE_END) / 2)
  assert.ok(mid.lunge > 0 && mid.lunge < 1)
  assert.ok(mid.bite >= 0.35 && mid.bite <= 1)
  const end = P.selmaEatPose(total)
  assert.deepEqual(end, { stand: 1, jaw: 1, lunge: 1, bite: 1 })
  assert.deepEqual(P.selmaEatPose(total * 2), end) // clamped
  // Monotone: nothing goes back while she comes at the player.
  let prev = P.selmaEatPose(0)
  for (let t = 0; t <= total; t += 0.05) {
    const p = P.selmaEatPose(t)
    assert.ok(p.stand >= prev.stand && p.jaw >= prev.jaw && p.lunge >= prev.lunge, `monotone at ${t}`)
    prev = p
  }
})
