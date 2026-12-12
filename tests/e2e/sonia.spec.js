import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'
import { trackErrors, startGame, waitReady, replayCdnFonts, expectNoErrors, setCamera, setView, hideHud } from './helpers.js'
import { SONIA_DOORS, SONIA_BOUNDS, SONIA_INTRO_MS, SONIA_WON_MS, SONIA_DAMAGE, SPEEDUP_PER_WRONG_DOOR, PLAYER_START, SONIA_HALL, SONIA_WALL, SONIA_EQUIPMENT, SONIA_TRICKS, SONIA_TRICK_SPINS } from '../../src/levels/soniaLayout.js'
import { SONIA_HEAD_TURN_AT, SONIA_SALUTE_ARMS, soniaTuck } from '../../src/levels/soniaPose.js'
import { SELMA_INTRO_MS, SELMA_WON_MS, SELMA_NAILS, SELMA_STEPS } from '../../src/levels/selmaLayout.js'

// Sonia level (level 6, BENG-185 stage 1) on the frozen clock, driven through window.__YHH_TEST_MODE__.sonia /
// tryDoor() / freezeSonia(), ?door=N and ?soniaFreeze=1. Only the "test" project matches this file (playwright.config.js).

test.setTimeout(240_000)

const ADVANCE = (page, seconds) => page.evaluate((s) => window.__YHH_TEST_MODE__.advance(Math.round(s * 10), 0.1), seconds)
const sonia = (page) => page.evaluate(() => window.__YHH_TEST_MODE__.sonia)
const tryDoor = (page, i) => page.evaluate((d) => window.__YHH_TEST_MODE__.tryDoor(d), i)
const HUD = '.hud-item'
const PROMPT = '[data-testid="sonia-door-prompt"]'

/** A spot 1.2 m inside the hall in front of door `index` (within DOOR_REACH, clear of the wall). */
const doorSpot = (index) => {
  const d = SONIA_DOORS[index]
  return [d.position[0] + d.facing[0] * 1.2, d.position[2] + d.facing[2] * 1.2]
}

/** Opens the test build frozen at level `level` (6 by default) with the Sonia options, starts the game and waits for the first frame. */
async function openSonia(page, { level = 6, door = 2, soniaFreeze = false, seed = 1 } = {}) {
  const q = new URLSearchParams({ seed: String(seed), freeze: '1', level: String(level) })
  if (door !== null) q.set('door', String(door))
  if (soniaFreeze) q.set('soniaFreeze', '1')
  await page.goto(`/?${q}`)
  await startGame(page)
  await waitReady(page)
}

/** Steps the clock through the intro. The intro timer registers on the frozen clock after the first advance(). */
async function toChase(page, opts) {
  await openSonia(page, opts)
  expect((await sonia(page)).soniaPhase).toBe('intro')
  await expect(page.locator('[data-testid="sonia-mission"]')).toBeVisible()
  await ADVANCE(page, 0.2)
  await ADVANCE(page, SONIA_INTRO_MS / 1000)
  await expect.poll(async () => (await sonia(page)).soniaPhase).toBe('chase')
}

/** Walks to door `index` and waits for its prompt (the near-door report needs a frame and a React commit). */
async function atDoor(page, index) {
  await setCamera(page, ...doorSpot(index))
  for (let i = 0; i < 5; i++) {
    await ADVANCE(page, 0.1)
    if ((await page.locator(PROMPT).getAttribute('data-door').catch(() => null)) === String(index)) break
  }
  await expect(page.locator(PROMPT)).toBeVisible()
  await expect(page.locator(PROMPT)).toHaveAttribute('data-door', String(index))
}

const doorInScene = (page, index) => page.evaluate((i) => {
  const o = window.__YHH_TEST_MODE__.scene.getObjectByName(`sonia-door-${i}`)
  return o ? { ...o.userData, color: o.material.color.getHexString() } : null
}, index)

test.describe('sonia', () => {
  test('?level=6 starts in the hall: intro -> chase; a wrong door (E) is marked and locked, the right door wins -> level 7 Maria', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toChase(page, { door: 2, soniaFreeze: true })
    expect(await sonia(page)).toMatchObject({ soniaPhase: 'chase', soniaCorrectDoor: 2, soniaTriedDoors: [], soniaNearDoor: null, soniaWrongDoor: null, frozen: true })
    await expect(page.locator(HUD).first()).toContainText('6: Sonia')
    await expect(page.locator('[data-testid="sonia-doors"]')).toHaveAttribute('data-tried', '')
    await expect(page.locator(PROMPT)).toHaveCount(0) // nothing in reach at the start pose

    // Door 1 is wrong: E marks it, the prompt turns into "locked", the scene tints it, a second E is a repeat.
    await atDoor(page, 1)
    await expect(page.locator(PROMPT)).toHaveAttribute('data-tried', 'false')
    await expect(page.locator(PROMPT)).toContainText('Tryck E')
    await page.keyboard.press('KeyE')
    await expect.poll(async () => (await sonia(page)).soniaTriedDoors).toEqual([1])
    expect(await sonia(page)).toMatchObject({ soniaPhase: 'chase', soniaWrongDoor: { index: 1, repeat: false, n: 1 } })
    await expect(page.locator(PROMPT)).toHaveAttribute('data-tried', 'true')
    await expect(page.locator(PROMPT)).toContainText('Låst')
    await expect(page.locator('[data-testid="sonia-doors"]')).toHaveAttribute('data-tried', '1')
    await expect(page.locator('[data-testid="sonia-doors"] [data-door="1"]')).toHaveAttribute('data-tried', 'true')
    await ADVANCE(page, 0.2) // the Canvas' React root commits the tint
    await expect.poll(() => doorInScene(page, 1)).toMatchObject({ index: 1, tried: true, open: false })
    expect(await doorInScene(page, 0)).toMatchObject({ tried: false })
    await page.keyboard.press('KeyE')
    await expect.poll(async () => (await sonia(page)).soniaWrongDoor).toEqual({ index: 1, repeat: true, n: 2 })
    expect((await sonia(page)).soniaTriedDoors).toEqual([1])

    // Door 2 is right: won, the level completes after SONIA_WON_MS, next is level 7 Maria.
    await atDoor(page, 2)
    await expect(page.locator(PROMPT)).toHaveAttribute('data-tried', 'false')
    await page.keyboard.press('KeyE')
    await expect.poll(async () => (await sonia(page)).soniaPhase).toBe('won')
    await expect(page.locator('[data-testid="sonia-won"]')).toBeVisible()
    await expect(page.locator(PROMPT)).toHaveCount(0)
    await expect(page.locator('.victory-screen')).toHaveCount(0)
    await ADVANCE(page, 0.2)
    await expect.poll(() => doorInScene(page, 2)).toMatchObject({ open: true })
    await ADVANCE(page, SONIA_WON_MS / 1000)
    await expect(page.locator('.victory-screen')).toBeVisible()
    await expect(page.locator('.victory-screen')).toContainText('DU HITTADE UT')
    await page.locator('.victory-screen .restart-btn').click()
    await expect(page.locator(HUD).first()).toContainText('7: Maria')
    expect(await sonia(page)).toMatchObject({ soniaPhase: null, soniaTriedDoors: [], soniaNearDoor: null, soniaWrongDoor: null })
    expectNoErrors(errors)
  })

  test('every wrong door makes Sonia faster (speedFactor 1 -> 1.15 -> 1.30), a repeated door does not; doors are ignored during the intro', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await openSonia(page, { door: 0 })
    await tryDoor(page, 0) // the right door, but during the intro: ignored
    await tryDoor(page, 1)
    expect(await sonia(page)).toMatchObject({ soniaPhase: 'intro', soniaTriedDoors: [], soniaWrongDoor: null })
    await ADVANCE(page, 0.2)
    await ADVANCE(page, SONIA_INTRO_MS / 1000)
    await expect.poll(async () => (await sonia(page)).soniaPhase).toBe('chase')
    await ADVANCE(page, 0.1)
    const factor = async () => { await ADVANCE(page, 0.1); return (await sonia(page)).motion.speedFactor }
    expect(await factor()).toBeCloseTo(1, 6)
    await tryDoor(page, 1)
    expect(await factor()).toBeCloseTo(1 + SPEEDUP_PER_WRONG_DOOR, 6)
    await tryDoor(page, 3)
    expect(await factor()).toBeCloseTo(1 + 2 * SPEEDUP_PER_WRONG_DOOR, 6)
    await tryDoor(page, 1) // again: no further speed-up
    expect(await factor()).toBeCloseTo(1 + 2 * SPEEDUP_PER_WRONG_DOOR, 6)
    expect(await sonia(page)).toMatchObject({ soniaPhase: 'chase', soniaTriedDoors: [1, 3], soniaWrongDoor: { index: 1, repeat: true, n: 3 } })
    await expect(page.locator('[data-testid="sonia-doors"]')).toHaveAttribute('data-tried', '1,3')
    await tryDoor(page, 0)
    expect((await sonia(page)).soniaPhase).toBe('won')
    expectNoErrors(errors)
  })

  test('Sonia runs -> winds up -> flips (in the air, spinning) -> lands and pauses; contact costs health, 0 health is game over; restart resets', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toChase(page, { door: 3 })
    const health = page.locator('[data-testid="sonia-health"]')
    await expect(health).toContainText('100%')
    const motions = []
    let airborne = 0
    let spun = 0
    let hits = 0
    let first = null
    // The player stands still at the start pose, 10 m away: she runs (1.4 s), winds up, flips the 6 m arc and catches
    // the player at its low end (one hit, SONIA_DAMAGE), then lands. Stepped until her first 'land' frame.
    for (let i = 0; i < 60; i++) {
      await ADVANCE(page, 0.1)
      const m = (await sonia(page)).motion
      expect(m).not.toBeNull()
      if (!first) first = m
      if (motions[motions.length - 1] !== m.motion) motions.push(m.motion)
      if (m.motion === 'flip') {
        if (m.position[1] > 0.5) airborne++
        if (m.spin > 0) spun++
        expect(['volt', 'skruv', 'dubbelskruv']).toContain(m.trick)
      }
      if (m.hit) hits++
      expect(m.t).toBeGreaterThanOrEqual(0)
      expect(m.t).toBeLessThanOrEqual(1)
      if (m.motion === 'land') break
    }
    expect(first.motion).toBe('run')
    expect(first.active).toBe(true)
    expect(motions).toEqual(['run', 'windup', 'flip', 'land'])
    expect(airborne).toBeGreaterThan(0)
    expect(spun).toBeGreaterThan(0)
    expect(hits).toBe(1)
    const scene = await page.evaluate(() => {
      const o = window.__YHH_TEST_MODE__.scene.getObjectByName('sonia')
      return o ? { x: o.position.x, z: o.position.z, motion: o.userData.sonia?.motion } : null
    })
    expect(scene).toMatchObject({ motion: 'land' })
    expect(scene.z, 'she has landed next to the player (+z)').toBeGreaterThan(PLAYER_START[2] - 1.4)
    await expect(health).toContainText(`${100 - SONIA_DAMAGE}%`)

    // Standing on the player she hits again every SONIA_DAMAGE_COOLDOWN_MS, then game over through the existing path.
    await expect(page.locator('.game-over-screen')).toHaveCount(0)
    for (let i = 0; i < 100 && !(await page.locator('.game-over-screen').isVisible()); i++) await ADVANCE(page, 0.2)
    await expect(page.locator('.game-over-screen')).toBeVisible()
    await expect(page.locator('.game-over-screen')).toContainText('Sonia')
    await page.locator('.game-over-screen .restart-btn').click()
    expect(await sonia(page)).toMatchObject({ soniaPhase: null, soniaCorrectDoor: 0, soniaTriedDoors: [], soniaNearDoor: null, soniaWrongDoor: null })
    // Start again (?level=6 still applies): a fresh intro with the forced door drawn anew.
    await page.locator('.start-btn').click()
    await waitReady(page)
    expect(await sonia(page)).toMatchObject({ soniaPhase: 'intro', soniaCorrectDoor: 3, soniaTriedDoors: [] })
    await expect(health).toContainText('100%')
    expectNoErrors(errors)
  })

  test('clues: a light strip and chalk marks sit on the correct door only (every door, ?door forced, also after a restart)', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    const clues = () => page.evaluate(() => {
      const scene = window.__YHH_TEST_MODE__.scene
      return [0, 1, 2, 3].map((i) => ({
        handle: !!scene.getObjectByName(`sonia-handle-${i}`),
        clue: !!scene.getObjectByName(`sonia-clue-${i}`),
        light: !!scene.getObjectByName(`sonia-lightstrip-${i}`),
        chalk: !!scene.getObjectByName(`sonia-chalk-${i}`),
      }))
    })
    for (const door of [0, 1, 2, 3]) {
      await openSonia(page, { door, soniaFreeze: true })
      const found = await clues()
      found.forEach((c, i) => {
        expect(c.handle, `door ${i} has a handle`).toBe(true)
        expect({ clue: c.clue, light: c.light, chalk: c.chalk }, `clues on door ${i} when the correct door is ${door}`).toEqual(
          i === door ? { clue: true, light: true, chalk: true } : { clue: false, light: false, chalk: false })
      })
    }
    // The clue sits at the door it belongs to (in front of its wall, under the door), not just somewhere.
    await openSonia(page, { door: 2, soniaFreeze: true })
    const pos = await page.evaluate(() => {
      const o = window.__YHH_TEST_MODE__.scene.getObjectByName('sonia-lightstrip-2')
      o.updateWorldMatrix(true, false)
      const v = o.getWorldPosition(new o.position.constructor())
      return [v.x, v.y, v.z]
    })
    const d = SONIA_DOORS[2]
    expect(Math.hypot(pos[0] - d.position[0], pos[2] - d.position[2])).toBeLessThan(0.5)
    // A restart draws a new door and the clue follows it (without ?door: the seeded draw).
    await openSonia(page, { door: null, soniaFreeze: true, seed: 4 })
    const correct = (await sonia(page)).soniaCorrectDoor
    const after = await clues()
    expect(after.map((c) => c.clue)).toEqual([0, 1, 2, 3].map((i) => i === correct))
    expectNoErrors(errors)
  })

  test('a wrong door shows "Locked!" and shakes the screen for a moment; the hint about the clues appears', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toChase(page, { door: 2, soniaFreeze: true })
    await expect(page.locator('[data-testid="sonia-locked"]')).toHaveCount(0)
    await expect(page.locator('[data-testid="sonia-hint"]')).toHaveCount(0)
    await tryDoor(page, 1)
    await expect(page.locator('[data-testid="sonia-locked"]')).toHaveText('Låst!')
    await expect(page.locator('[data-testid="sonia-locked"]')).toHaveAttribute('data-door', '1')
    await expect(page.locator('body')).toHaveClass(/sonia-shake/)
    await expect(page.locator('[data-testid="sonia-hint"]')).toBeVisible()
    await ADVANCE(page, 0.6) // past SONIA_SHAKE_MS
    await expect(page.locator('body')).not.toHaveClass(/sonia-shake/)
    await expect(page.locator('[data-testid="sonia-locked"]')).toBeVisible()
    await ADVANCE(page, 1.2) // past SONIA_LOCKED_MS
    await expect(page.locator('[data-testid="sonia-locked"]')).toHaveCount(0)
    expectNoErrors(errors)
  })

  test('the correct door is drawn per start: ?door=N forces it, otherwise the seeded random gives different doors for different seeds', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await openSonia(page, { door: 3, soniaFreeze: true })
    expect((await sonia(page)).soniaCorrectDoor).toBe(3)
    const doors = []
    for (const seed of [1, 4, 7]) {
      await openSonia(page, { door: null, soniaFreeze: true, seed })
      const d = (await sonia(page)).soniaCorrectDoor
      expect(d).toBeGreaterThanOrEqual(0)
      expect(d).toBeLessThanOrEqual(3)
      doors.push(d)
    }
    expect(new Set(doors).size, `seeds 1, 4, 7 gave the doors ${doors}`).toBeGreaterThan(1)
    expectNoErrors(errors)
  })

  test('mobile: the "Öppna" button appears at a door and tapping it opens the right door', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })
    const page = await context.newPage()
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toChase(page, { door: 1, soniaFreeze: true })
    const open = page.locator('[data-testid="sonia-open"]')
    await expect(open).toHaveCount(0)
    await atDoor(page, 3) // wrong
    await expect(open).toBeVisible()
    await expect(open).toContainText('Öppna')
    const box = await open.boundingBox()
    expect(box.y + box.height, 'the button is inside the viewport').toBeLessThanOrEqual(780)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    await open.tap()
    await expect.poll(async () => (await sonia(page)).soniaTriedDoors).toEqual([3])
    await atDoor(page, 1) // right
    await open.tap()
    await expect.poll(async () => (await sonia(page)).soniaPhase).toBe('won')
    await expect(open).toHaveCount(0)
    expectNoErrors(errors)
    await context.close()
  })

  test('the player cannot leave the hall: holding every direction for 3 s stays inside SONIA_BOUNDS', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toChase(page, { door: 0, soniaFreeze: true })
    const pos = () => page.evaluate(() => { const p = window.__YHH_TEST_MODE__.camera.position; return { x: p.x, z: p.z } })
    const inside = (p) => p.x >= SONIA_BOUNDS.minX - 0.01 && p.x <= SONIA_BOUNDS.maxX + 0.01 && p.z >= SONIA_BOUNDS.minZ - 0.01 && p.z <= SONIA_BOUNDS.maxZ + 0.01
    for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      await setCamera(page, PLAYER_START[0], PLAYER_START[2])
      await page.keyboard.down(key)
      await page.evaluate(() => window.__YHH_TEST_MODE__.advance(180, 1 / 60))
      await page.keyboard.up(key)
      const p = await pos()
      expect(inside(p), `${key}: (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) is outside SONIA_BOUNDS`).toBe(true)
    }
    expect((await sonia(page)).motion.position).toEqual([0, 0, -4.5]) // frozen: she never moved
    expect((await sonia(page)).soniaPhase).toBe('chase')
    expectNoErrors(errors)
  })

  test('the first trick varies by seed: volt, skruv and dubbelskruv all occur over seeds 1-8, and a seed repeats its first trick', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    // The first flip of the chase (run 1.4 s + windup 0.45 s, then in the air) for several seeds; the player stands still.
    const firstTrick = async (seed) => {
      await toChase(page, { door: 3, soniaFreeze: false, seed })
      let trick = null
      for (let i = 0; i < 60 && !trick; i++) {
        await ADVANCE(page, 0.1)
        const m = (await sonia(page)).motion
        if (m.motion === 'flip') trick = m.trick
      }
      return trick
    }
    const seen = new Set()
    let first = null
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const t = await firstTrick(seed)
      expect(SONIA_TRICKS, `seed ${seed}`).toContain(t)
      if (seed === 1) first = t
      seen.add(t)
    }
    expect([...seen].sort(), 'tricks seen over 8 seeds').toEqual([...SONIA_TRICKS].sort())
    expect(await firstTrick(1), 'the same seed gives the same trick').toBe(first)
    expectNoErrors(errors)
  })

  test('real keys: the player cannot walk through the solid equipment, but can cross the mat', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toChase(page, { door: 0, soniaFreeze: true })
    const pos = () => page.evaluate(() => { const p = window.__YHH_TEST_MODE__.camera.position; return { x: p.x, z: p.z } })
    const walkNorth = async (x, z) => {
      await setCamera(page, x, z) // facing -z (yaw 0): W walks north
      await page.keyboard.down('KeyW')
      await page.evaluate(() => window.__YHH_TEST_MODE__.advance(120, 1 / 60)) // 2 s
      await page.keyboard.up('KeyW')
      return pos()
    }
    const eq = Object.fromEntries(SONIA_EQUIPMENT.map((e) => [e.name, e]))
    // Walking north into a piece from its south side stops at its south face (a player radius of 0.35 minus tolerance).
    for (const name of ['vault', 'bars', 'trampoline', 'beam']) {
      const e = eq[name]
      const face = e.position[2] + e.d / 2
      const p = await walkNorth(e.position[0], face + 1)
      expect(p.z, `${name}: stopped at z ${p.z.toFixed(2)}, south face at ${face}`).toBeGreaterThan(face)
      expect(p.z, `${name}: it actually walked up to it`).toBeLessThan(face + 0.8)
    }
    // The mat is flat and not solid: walking over it goes on north.
    const mat = eq.mat
    const p = await walkNorth(mat.position[0], mat.position[2] + mat.d / 2 + 0.5)
    expect(p.z, 'walked across the mat').toBeLessThan(mat.position[2] - mat.d / 2)
    expectNoErrors(errors)
  })

  test('level chain Selma (5) -> Sonia (6) -> Maria (7): the Selma win leads into the hall intro, the right door leads on to Maria', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await openSonia(page, { level: 5, door: 0, soniaFreeze: true })
    const selma = () => page.evaluate(() => window.__YHH_TEST_MODE__.selma)
    expect((await selma()).selmaPhase).toBe('intro')
    await ADVANCE(page, 0.2)
    await ADVANCE(page, SELMA_INTRO_MS / 1000)
    await expect.poll(async () => (await selma()).selmaPhase).toBe('nails')
    for (let i = 0; i < SELMA_NAILS * SELMA_STEPS.length; i++) await page.evaluate(() => window.__YHH_TEST_MODE__.stepResult(true))
    expect((await selma()).selmaPhase).toBe('won')
    await ADVANCE(page, 0.2)
    await ADVANCE(page, SELMA_WON_MS / 1000)
    await page.locator('.victory-screen .restart-btn').click()
    const hud = page.locator(HUD).first()
    await expect(hud).toContainText('6: Sonia')
    expect((await selma()).selmaPhase).toBeNull()
    expect(await sonia(page)).toMatchObject({ soniaPhase: 'intro', soniaCorrectDoor: 0, soniaTriedDoors: [] })
    // The intro timer registers on the frozen clock after the next advance(); step in small slices (bounded by clock time).
    for (let i = 0; i < 40 && (await sonia(page)).soniaPhase === 'intro'; i++) await ADVANCE(page, 0.25)
    expect((await sonia(page)).soniaPhase).toBe('chase')
    await tryDoor(page, 2)
    await tryDoor(page, 0)
    expect(await sonia(page)).toMatchObject({ soniaPhase: 'won', soniaTriedDoors: [2] })
    for (let i = 0; i < 40 && !(await page.locator('.victory-screen').isVisible()); i++) await ADVANCE(page, 0.25)
    await page.locator('.victory-screen .restart-btn').click()
    await expect(hud).toContainText('7: Maria')
    expect((await sonia(page)).soniaPhase).toBeNull()
    expectNoErrors(errors)
  })
})

// --- 3D (SoniaHall.jsx, Sonia.jsx, BENG-186): the hall, the doors and the figure, read through the scene hooks: the
// figure group "sonia-figure" carries userData.soniaPose (see Sonia.jsx), the doors are "sonia-door-<i>" with their
// hinge, cross, strip, chalk and glow (see SoniaHall.jsx).
const pose = (page) => page.evaluate(() => window.__YHH_TEST_MODE__.scene.getObjectByName('sonia-figure')?.userData.soniaPose ?? null)

/**
 * World-space bounds of everything under a named object: the corners of every descendant mesh's geometry bounding
 * box through its world matrix. null when the object is not in the scene or has no mesh.
 */
const worldBox = (page, name) => page.evaluate((n) => {
  const o = window.__YHH_TEST_MODE__.scene.getObjectByName(n)
  if (!o) return null
  o.updateWorldMatrix(true, true)
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity, meshes: 0 }
  o.traverse((m) => {
    if (!m.isMesh) return
    m.geometry.computeBoundingBox()
    const bb = m.geometry.boundingBox
    for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
      const v = m.localToWorld(m.position.clone().set(x, y, z))
      b.minX = Math.min(b.minX, v.x); b.maxX = Math.max(b.maxX, v.x)
      b.minY = Math.min(b.minY, v.y); b.maxY = Math.max(b.maxY, v.y)
      b.minZ = Math.min(b.minZ, v.z); b.maxZ = Math.max(b.maxZ, v.z)
    }
    b.meshes++
  })
  return b.meshes ? b : null
}, name)

/** Door parts from the scene: the hinge angle, the cross, the corridor glow and the clues (mounted on the clue door only). */
const doorParts = (page, index) => page.evaluate((i) => {
  const api = window.__YHH_TEST_MODE__
  const get = (suffix) => api.scene.getObjectByName(`sonia-door-${i}${suffix}`)
  const leaf = get('')
  const strip = api.scene.getObjectByName(`sonia-lightstrip-${i}`)
  const light = strip?.children.find((c) => c.isLight)
  return {
    userData: { ...leaf.userData },
    hinge: get('-hinge').rotation.y,
    cross: get('-cross').visible,
    glow: get('-glow').visible,
    handle: Boolean(api.scene.getObjectByName(`sonia-handle-${i}`)),
    clue: Boolean(api.scene.getObjectByName(`sonia-clue-${i}`)),
    strip: Boolean(strip),
    chalk: Boolean(api.scene.getObjectByName(`sonia-chalk-${i}`)),
    stripLight: Boolean(light),
    stripGlow: light?.intensity ?? 0,
  }
}, index)

/** Screenshot of the 3D scene without the HUD: attached to the report and written to test-results/sonia-screens/<name>.png (PR screenshots; not committed). */
const SCREENS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../test-results/sonia-screens')
async function shot(page, testInfo, name) {
  await hideHud(page)
  await page.addStyleTag({ content: '.touch-hint { visibility: hidden !important; }' }) // the "Move / Look" hint
  await page.evaluate(() => window.__YHH_TEST_MODE__.advance(1, 0))
  const body = await page.screenshot()
  await testInfo.attach(name, { body, contentType: 'image/png' })
  fs.mkdirSync(SCREENS_DIR, { recursive: true })
  fs.writeFileSync(path.join(SCREENS_DIR, `${name}.png`), body)
}

const INNER_X = SONIA_HALL.maxX - SONIA_WALL / 2
const INNER_Z = SONIA_HALL.maxZ - SONIA_WALL / 2
const camPos = (page) => page.evaluate(() => { const p = window.__YHH_TEST_MODE__.camera.position; return { x: p.x, z: p.z } })

/**
 * Keeps the player out of Sonia's reach while the chase runs: whenever she is within 10 m, the camera jumps to the hall
 * corner farthest from her (>= 11.5 m away: one cycle closes at most 3.4 m of running plus the 6 m flip).
 */
async function keepAway(page, motion) {
  const c = await camPos(page)
  const [sx, , sz] = motion.position
  if (Math.hypot(c.x - sx, c.z - sz) >= 10) return
  let best = null
  for (const x of [SONIA_BOUNDS.minX + 0.5, SONIA_BOUNDS.maxX - 0.5]) for (const z of [SONIA_BOUNDS.minZ + 0.5, SONIA_BOUNDS.maxZ - 0.5]) {
    const d = Math.hypot(x - sx, z - sz)
    if (!best || d > best.d) best = { x, z, d }
  }
  await setCamera(page, best.x, best.z)
}

test.describe('sonia-3d', () => {
  test('the hall matches the colliders: every solid piece fills its footprint, the mats are flat, nothing else stands in the hall, the doors sit in their walls', async ({ page }, testInfo) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await openSonia(page, { door: 2, soniaFreeze: true })
    await page.evaluate(() => window.__YHH_TEST_MODE__.advance(2, 1 / 60))
    for (const e of SONIA_EQUIPMENT) {
      const b = await worldBox(page, `sonia-${e.name}`)
      expect(b, `sonia-${e.name} is in the scene`).not.toBeNull()
      const collider = { minX: e.position[0] - e.w / 2, maxX: e.position[0] + e.w / 2, minZ: e.position[2] - e.d / 2, maxZ: e.position[2] + e.d / 2 }
      const tol = 0.02
      // Inside the footprint (nothing visible pokes out of the collider) ...
      expect(b.minX, `${e.name}: minX`).toBeGreaterThanOrEqual(collider.minX - tol)
      expect(b.maxX, `${e.name}: maxX`).toBeLessThanOrEqual(collider.maxX + tol)
      expect(b.minZ, `${e.name}: minZ`).toBeGreaterThanOrEqual(collider.minZ - tol)
      expect(b.maxZ, `${e.name}: maxZ`).toBeLessThanOrEqual(collider.maxZ + tol)
      // ... and filling it (no invisible margin the player bumps into), at the layout height.
      expect(b.maxX - b.minX, `${e.name}: fills the footprint along x`).toBeGreaterThanOrEqual(e.w - 0.05)
      expect(b.maxZ - b.minZ, `${e.name}: fills the footprint along z`).toBeGreaterThanOrEqual(e.d - 0.05)
      expect(Math.abs(b.maxY - e.h), `${e.name}: height ${b.maxY} vs layout ${e.h}`).toBeLessThanOrEqual(0.05)
      expect(b.minY).toBeLessThanOrEqual(0.05)
      if (!e.solid) expect(b.maxY, `${e.name} is walked on`).toBeLessThanOrEqual(0.12)
    }
    for (const name of ['sonia-mat-runup', 'sonia-mat-landing', 'sonia-mat-bars']) {
      const b = await worldBox(page, name)
      expect(b, `${name} is in the scene`).not.toBeNull()
      expect(b.maxY, `${name} is a thin mat the player walks on`).toBeLessThanOrEqual(0.08)
    }
    // Nothing else free-standing: every other mesh of the hall that reaches into the player's height either hangs on a
    // wall (within 0.6 of an inner face) or is above head height.
    const strays = await page.evaluate(([innerX, innerZ]) => {
      const api = window.__YHH_TEST_MODE__
      const hall = api.scene.getObjectByName('sonia-hall')
      const skip = new Set(['sonia-mat', 'sonia-trampoline', 'sonia-beam', 'sonia-vault', 'sonia-bars'])
      const out = []
      hall.updateWorldMatrix(true, true)
      hall.traverse((m) => {
        if (!m.isMesh) return
        for (let a = m; a && a !== hall; a = a.parent) if (skip.has(a.name)) return
        m.geometry.computeBoundingBox()
        const bb = m.geometry.boundingBox
        const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity }
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
          const v = m.localToWorld(m.position.clone().set(x, y, z))
          b.minX = Math.min(b.minX, v.x); b.maxX = Math.max(b.maxX, v.x); b.minY = Math.min(b.minY, v.y)
          b.maxY = Math.max(b.maxY, v.y); b.minZ = Math.min(b.minZ, v.z); b.maxZ = Math.max(b.maxZ, v.z)
        }
        const onWall = b.minX <= -innerX + 0.6 || b.maxX >= innerX - 0.6 || b.minZ <= -innerZ + 0.6 || b.maxZ >= innerZ - 0.6
        const inReach = b.maxY > 0.15 && b.minY < 1.5
        if (!onWall && inReach) out.push({ name: m.name || m.parent?.name || '(unnamed)', ...b })
      })
      return out
    }, [INNER_X, INNER_Z])
    expect(strays, `free-standing hall meshes without a collider: ${JSON.stringify(strays)}`).toEqual([])
    // The four doors: the leaf of each sits on its wall plane, SONIA_DOORS high and wide.
    for (const d of SONIA_DOORS) {
      const b = await worldBox(page, `sonia-door-${d.index}`)
      expect(b).not.toBeNull()
      const alongX = d.facing[2] !== 0
      const depth = alongX ? Math.abs((b.minZ + b.maxZ) / 2 - d.position[2]) : Math.abs((b.minX + b.maxX) / 2 - d.position[0])
      expect(depth, `door ${d.index} hangs on its wall`).toBeLessThanOrEqual(0.35)
      expect((alongX ? b.maxX - b.minX : b.maxZ - b.minZ), `door ${d.index} width`).toBeGreaterThanOrEqual(d.width - 0.1)
      expect(b.maxY, `door ${d.index} height`).toBeGreaterThanOrEqual(d.height - 0.1)
      expect(b.maxY).toBeLessThanOrEqual(d.height + 0.1)
      expect(await doorParts(page, d.index)).toMatchObject({ userData: { index: d.index, tried: false, open: false }, hinge: 0, cross: false, glow: false, handle: true })
    }
    await setView(page, { x: 0, z: 5.5, yaw: 0 })
    await shot(page, testInfo, 'sonia-hall')
    expectNoErrors(errors)
  })

  test('doors in 3D: the hall draws the clues (light strip, chalk) on the correct door only, a tried door gets the red cross, the right door swings open on the lit corridor', async ({ page }, testInfo) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toChase(page, { door: 2, soniaFreeze: true })
    for (const d of SONIA_DOORS) {
      const parts = await doorParts(page, d.index)
      const clue = d.index === 2
      expect(parts, `door ${d.index}`).toMatchObject({ handle: true, clue, strip: clue, chalk: clue, stripLight: clue, cross: false, glow: false, hinge: 0 })
    }
    const before = (await doorParts(page, 2)).stripGlow
    expect(before).toBeGreaterThan(0)
    await setView(page, { x: 5, z: 6.4, yaw: Math.PI, pitch: -0.3 })
    await shot(page, testInfo, 'sonia-door-clue')

    await tryDoor(page, 1)
    await ADVANCE(page, 0.2)
    await expect.poll(() => doorParts(page, 1)).toMatchObject({ userData: { index: 1, tried: true, open: false }, cross: true, clue: false, strip: false, chalk: false, hinge: 0 })
    expect(await doorParts(page, 0)).toMatchObject({ cross: false })
    expect(await doorParts(page, 2)).toMatchObject({ cross: false })
    await setView(page, { x: 8.4, z: -2, yaw: -Math.PI / 2 - Math.PI, pitch: 0.35 })
    await shot(page, testInfo, 'sonia-door-tried')

    await tryDoor(page, 2)
    await expect.poll(async () => (await sonia(page)).soniaPhase).toBe('won')
    await ADVANCE(page, 0.2)
    const won = await doorParts(page, 2)
    expect(won).toMatchObject({ userData: { index: 2, tried: false, open: true }, cross: false, clue: true, strip: true, chalk: true, glow: true })
    expect(Math.abs(won.hinge), 'the leaf has swung open').toBeGreaterThan(1)
    expect(won.stripGlow, 'the strip brightens with the open door').toBeGreaterThan(before)
    expect(await doorParts(page, 1)).toMatchObject({ cross: true, hinge: 0, glow: false })
    // setView turns relative to the current yaw: after the two shots above the camera faces +x (east), so a right turn
    // of pi/2 faces +z, the south door.
    await setView(page, { x: 5, z: 5.5, yaw: -Math.PI / 2, pitch: 0 })
    await shot(page, testInfo, 'sonia-door-won')
    expectNoErrors(errors)
  })

  test('the eyes follow the player: head and pupils turn toward the camera while she stands, the smile never changes', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await openSonia(page, { door: 0, soniaFreeze: true })
    const look = async (x) => {
      await setCamera(page, x, 2)
      await page.evaluate(() => window.__YHH_TEST_MODE__.advance(30, 1 / 60)) // the head eases onto the player
      const p = await pose(page)
      const pupil = await page.evaluate(() => window.__YHH_TEST_MODE__.scene.getObjectByName('sonia-eye-l').children[1].position.x)
      return { headYaw: p.headYaw, wantYaw: p.wantYaw, pupil, headFollow: p.headFollow }
    }
    const left = await look(-5)
    const right = await look(5)
    const centre = await look(0)
    // She faces +z (yaw 0 at the start, the player ahead): a player to her left (+x in her space) gives a positive head yaw.
    expect(left.headFollow).toBeGreaterThan(0.95)
    expect(left.headYaw).toBeLessThan(-0.3)
    expect(right.headYaw).toBeGreaterThan(0.3)
    expect(Math.abs(centre.headYaw)).toBeLessThan(0.05)
    expect(Math.sign(left.pupil)).toBe(Math.sign(left.headYaw))
    expect(Math.sign(right.pupil)).toBe(Math.sign(right.headYaw))
    expect(left.pupil).not.toBe(right.pupil)
    const smile = await page.evaluate(() => {
      const s = window.__YHH_TEST_MODE__.scene.getObjectByName('sonia-smile')
      return { visible: s.visible, children: s.children.length, w: s.children[0].geometry.parameters.width }
    })
    expect(smile).toMatchObject({ visible: true, children: 4 })
    expect(smile.w).toBeGreaterThan(0.12) // the wide, stiff grin
    expectNoErrors(errors)
  })

  test('the tricks tell apart in 3D: a volt somersaults tucked, a skruv twists straight, a dubbelskruv twists twice; run, windup and landing poses; no jump at the motion boundaries', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toChase(page, { door: 3 })
    const seen = {} // trick -> { maxPitch, maxTwist, maxTuck }
    const runSwings = []
    const windups = []
    const landsEarly = []
    const landsLate = []
    let jumps = 0
    let steps = 0
    let feetChecked = 0
    const MAX_JUMPS = 14
    while (jumps < MAX_JUMPS && Object.keys(seen).length < SONIA_TRICKS.length && steps < 600) {
      await ADVANCE(page, 0.1)
      steps++
      const m = (await sonia(page)).motion
      await keepAway(page, m)
      const p = await pose(page)
      expect(p).not.toBeNull()
      expect(p.motion).toBe(m.motion)
      if (m.motion !== 'flip') {
        // On the ground the feet stand on the floor (world y 0 outside the flip): never through it, whatever the pose.
        for (const foot of ['sonia-foot-l', 'sonia-foot-r']) {
          const b = await worldBox(page, foot)
          expect(b, `${foot} is in the scene`).not.toBeNull()
          expect(b.minY, `${foot} is below the floor in ${m.motion} (t ${m.t.toFixed(2)}): ${b.minY.toFixed(3)}`).toBeGreaterThanOrEqual(-0.01)
          feetChecked++
        }
      }
      if (m.motion === 'run' && m.t > 0.3) runSwings.push(p.legSwing)
      if (m.motion === 'windup' && m.t > 0.6) windups.push(p)
      if (m.motion === 'land' && m.t < SONIA_HEAD_TURN_AT - 0.1) landsEarly.push(p)
      if (m.motion === 'land' && m.t > 0.85) landsLate.push(p)
      if (m.motion !== 'flip') continue
      // A flip: follow it frame by frame (1/60) to the landing and record the extremes and the per-frame changes.
      jumps++
      const trick = m.trick
      expect(SONIA_TRICKS).toContain(trick)
      const rec = seen[trick] ?? (seen[trick] = { maxPitch: 0, maxTwist: 0, maxTuck: 0, frames: 0 })
      // The first sample is up to 0.1 s into the flip: the tuck is exactly the ramp of soniaTuck at that t (0 at takeoff).
      expect(Math.abs(p.tuck - (trick === 'volt' ? soniaTuck(m.t) : 0)), `${trick}: tuck ${p.tuck} at t ${m.t}`).toBeLessThan(1e-6)
      let prev = p
      for (let f = 0; f < 60; f++) {
        await page.evaluate(() => window.__YHH_TEST_MODE__.advance(1, 1 / 60))
        const q = await pose(page)
        const mm = (await sonia(page)).motion
        rec.frames++
        if (mm.motion !== 'flip') {
          // The first landing frame: the body is straight and upright again, the flip ended on a whole turn.
          expect(q.motion).toBe('land')
          expect(q.pitch).toBe(0)
          expect(q.twist).toBe(0)
          expect(q.tuck).toBe(0)
          expect(prev.tuck, `${trick}: straight before touching down`).toBeLessThan(0.3)
          const turns = SONIA_TRICK_SPINS[trick] * Math.PI * 2
          const last = trick === 'volt' ? prev.pitch : prev.twist
          expect(Math.min(last % turns, turns - (last % turns)), `${trick}: the last airborne frame is close to ${turns.toFixed(2)} rad`).toBeLessThan(1.0)
          break
        }
        rec.maxPitch = Math.max(rec.maxPitch, q.pitch)
        rec.maxTwist = Math.max(rec.maxTwist, q.twist)
        rec.maxTuck = Math.max(rec.maxTuck, q.tuck)
        // No jerk inside the flip: the rotation, the tuck and the eased arm values move a little per frame.
        expect(Math.abs(q.pitch - prev.pitch), `${trick}: pitch step`).toBeLessThan(0.45)
        expect(Math.abs(q.twist - prev.twist), `${trick}: twist step`).toBeLessThan(0.8)
        expect(Math.abs(q.tuck - prev.tuck), `${trick}: tuck step`).toBeLessThan(0.2)
        expect(Math.abs(q.armPitch - prev.armPitch), `${trick}: arm step`).toBeLessThan(0.6)
        prev = q
      }
    }
    console.log(`[sonia-3d] ${jumps} jumps, ${steps} steps, ${feetChecked} foot checks, tricks ${JSON.stringify(seen)}`)
    expect(feetChecked).toBeGreaterThan(20)
    for (const trick of SONIA_TRICKS) expect(seen[trick], `a ${trick} happened within ${MAX_JUMPS} jumps`).toBeTruthy()
    const volt = seen.volt
    const skruv = seen.skruv
    const dubbel = seen.dubbelskruv
    // Volt: a somersault about the sideways axis, tucked at the top, never twisting.
    expect(volt.maxPitch).toBeGreaterThan(4.5)
    expect(volt.maxTwist).toBe(0)
    expect(volt.maxTuck).toBeGreaterThan(0.9)
    // Skruv: one twist about the long axis, straight body; dubbelskruv: two twists.
    expect(skruv.maxTwist).toBeGreaterThan(4.5)
    expect(skruv.maxTwist).toBeLessThan(2 * Math.PI + 0.01)
    expect(skruv.maxPitch).toBe(0)
    expect(skruv.maxTuck).toBe(0)
    expect(dubbel.maxTwist).toBeGreaterThan(2 * Math.PI + 2)
    expect(dubbel.maxPitch).toBe(0)
    expect(dubbel.maxTuck).toBe(0)
    // Run: the legs swing both ways. Windup: crouched, arms behind. Landing: the salute, the head on the player only after the turn.
    expect(Math.max(...runSwings)).toBeGreaterThan(0.4)
    expect(Math.min(...runSwings)).toBeLessThan(-0.4)
    expect(windups.length).toBeGreaterThan(0)
    for (const w of windups) {
      expect(w.armPitch).toBeLessThan(-0.8)
      expect(w.crouch).toBeGreaterThan(0.4)
    }
    expect(landsEarly.length).toBeGreaterThan(0)
    expect(landsLate.length).toBeGreaterThan(0)
    for (const l of landsEarly) expect(l.headFollow).toBeLessThan(0.3)
    for (const l of landsLate) {
      expect(l.armPitch).toBeGreaterThan(SONIA_SALUTE_ARMS - 0.3)
      expect(l.headFollow).toBeGreaterThan(0.9)
    }
    expectNoErrors(errors)
  })
})
