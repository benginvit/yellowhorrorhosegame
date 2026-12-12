import { test, expect } from '@playwright/test'
import { trackErrors, startGame, waitReady, replayCdnFonts, expectNoErrors, setCamera } from './helpers.js'
import { SONIA_DOORS, SONIA_BOUNDS, SONIA_INTRO_MS, SONIA_WON_MS, SONIA_DAMAGE, SPEEDUP_PER_WRONG_DOOR, PLAYER_START } from '../../src/levels/soniaLayout.js'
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
