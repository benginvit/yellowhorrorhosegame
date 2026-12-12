import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'
import { trackErrors, openFrozen, replayCdnFonts, expectNoErrors, hideHud } from './helpers.js'
import { SELMA_BOUNDS, SELMA_INTRO_MS, SELMA_EAT_MS, SELMA_WON_MS, SELMA_NAILS, SELMA_STEPS } from '../../src/levels/selmaLayout.js'
import { SELMA_SHAKE_S, EAT_LUNGE_END } from '../../src/levels/selmaPose.js'

// Selma level (level 5) on the frozen clock, driven through window.__YHH_TEST_MODE__.selma / stepResult().
// Only the "test" project matches this file (playwright.config.js).

test.setTimeout(240_000)

const JUMPSCARE = '[data-testid="jumpscare"]' // Jumpscare.jsx overlay

const ADVANCE = (page, seconds) => page.evaluate((s) => window.__YHH_TEST_MODE__.advance(Math.round(s * 10), 0.1), seconds)
const selma = (page) => page.evaluate(() => window.__YHH_TEST_MODE__.selma)
const step = (page, hit) => page.evaluate((h) => window.__YHH_TEST_MODE__.stepResult(h), hit)

/** Steps the clock through the intro. The intro timer registers on the frozen clock after the first advance(). */
async function toNails(page) {
  await openFrozen(page, { level: 5 })
  expect((await selma(page)).selmaPhase).toBe('intro')
  await ADVANCE(page, 0.2)
  await ADVANCE(page, SELMA_INTRO_MS / 1000)
  await expect.poll(async () => (await selma(page)).selmaPhase).toBe('nails')
}

const BAR = '[data-testid="selma-bar"]'
const bar = (page) => page.locator(BAR).evaluate((el) => ({
  marker: Number(el.dataset.marker), start: Number(el.dataset.fieldStart), end: Number(el.dataset.fieldEnd), inField: el.dataset.inField === 'true',
}))
/** Steps the frozen clock in small slices until the marker is (or is not) inside the green field. */
async function advanceUntil(page, inField) {
  for (let i = 0; i < 400; i++) {
    if ((await bar(page)).inField === inField) return
    await ADVANCE(page, 0.05)
  }
  throw new Error(`marker never ${inField ? 'entered' : 'left'} the field`)
}

/**
 * Waits until the timing UI has started the next moment: the test API reports the new step as soon as the press is handled,
 * but SelmaTiming resets the marker (and its one-press-per-moment latch) in an effect after the React commit. A tap or an
 * advance() before that runs against the old moment and is ignored, so wait for the marker to be back at 0.
 */
const nextMoment = (page) => expect.poll(async () => (await bar(page)).marker, { timeout: 30_000 }).toBe(0)

test.describe('selma', () => {
  test('?level=5 starts in Selma\'s room: intro -> nails; 15 hits -> won -> level 6 Sonia', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    expect(await selma(page)).toEqual({ selmaPhase: 'nails', selmaNail: 0, selmaStep: SELMA_STEPS[0], selmaMistakes: 0 })
    for (let i = 0; i < SELMA_NAILS * SELMA_STEPS.length; i++) await step(page, true)
    expect((await selma(page)).selmaPhase).toBe('won')
    await ADVANCE(page, 0.2)
    await ADVANCE(page, SELMA_WON_MS / 1000)
    await page.locator('.victory-screen .restart-btn').click()
    await expect(page.locator('.hud-item').first()).toContainText('6: Sonia')
    expect((await selma(page)).selmaPhase).toBeNull()
    expectNoErrors(errors)
  })

  test('3 misses -> lost -> jumpscare and game over; restart resets the state', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    await step(page, true)
    await step(page, false)
    await step(page, false)
    expect(await selma(page)).toMatchObject({ selmaPhase: 'nails', selmaStep: SELMA_STEPS[1], selmaMistakes: 2 })
    await step(page, false)
    expect((await selma(page)).selmaPhase).toBe('lost')
    await expect(page.locator('.game-over-screen')).toHaveCount(0) // Selma has not eaten the player yet
    await ADVANCE(page, 0.2)
    await ADVANCE(page, SELMA_EAT_MS / 1000)
    await expect(page.locator('.game-over-screen')).toBeVisible()
    await expect(page.locator(JUMPSCARE)).toHaveCount(1) // the jumpscare overlay (App.jsx: selmaPhase 'lost' + gameOver)
    await page.locator('.game-over-screen .restart-btn').click()
    expect(await selma(page)).toEqual({ selmaPhase: null, selmaNail: 0, selmaStep: SELMA_STEPS[0], selmaMistakes: 0 })
    expectNoErrors(errors)
  })

  test('real key presses in the green field: 15 hits (E and Space) -> won -> victory -> level 6 Sonia', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    await ADVANCE(page, 0.1) // the marker timer registers on the frozen clock after the first advance
    for (let i = 0; i < SELMA_NAILS * SELMA_STEPS.length; i++) {
      const before = await selma(page)
      expect(before).toMatchObject({ selmaPhase: 'nails', selmaNail: Math.floor(i / SELMA_STEPS.length), selmaStep: SELMA_STEPS[i % SELMA_STEPS.length], selmaMistakes: 0 })
      await advanceUntil(page, true)
      await page.keyboard.press(i % 2 ? 'Space' : 'KeyE')
      if (i < SELMA_NAILS * SELMA_STEPS.length - 1) {
        await expect.poll(async () => (await selma(page)).selmaStep + (await selma(page)).selmaNail).not.toBe(before.selmaStep + before.selmaNail)
        await ADVANCE(page, 0.1) // the next moment registers its marker
        await advanceUntil(page, false) // never press twice in the same window
      }
    }
    expect(await selma(page)).toMatchObject({ selmaPhase: 'won', selmaMistakes: 0 })
    await ADVANCE(page, 0.2)
    await ADVANCE(page, SELMA_WON_MS / 1000)
    await expect(page.locator('.victory-screen')).toBeVisible()
    await page.locator('.victory-screen .restart-btn').click()
    await expect(page.locator('.hud-item').first()).toContainText('6: Sonia')
    expectNoErrors(errors)
  })

  test('the anger meter in the HUD follows the mistakes: 0 calm, 1 annoyed, 2 furious ("Rasande"), never decreasing', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    const anger = page.locator('[data-testid="selma-anger"]')
    await expect(anger).toHaveAttribute('data-anger', '0')
    await expect(anger).toContainText('Lugn')
    await step(page, false)
    await expect(anger).toHaveAttribute('data-anger', '1')
    await expect(anger).toContainText('Irriterad')
    await step(page, true) // a hit does not calm her down
    await expect(anger).toHaveAttribute('data-anger', '1')
    await step(page, false)
    await expect(anger).toHaveAttribute('data-anger', '2')
    await expect(anger).toContainText('Rasande')
    await expect(anger).not.toContainText('Knallröd')
    await step(page, true)
    await expect(anger).toHaveAttribute('data-anger', '2')
    expect(await selma(page)).toMatchObject({ selmaPhase: 'nails', selmaMistakes: 2 })
    expectNoErrors(errors)
  })

  test('the anger does not grow with time: 60 s without input leaves selmaMistakes and the face unchanged', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    await ADVANCE(page, 0.1)
    const before = await selma(page)
    for (let i = 0; i < 6; i++) await ADVANCE(page, 10)
    expect(await selma(page)).toEqual(before)
    expect(before.selmaMistakes).toBe(0)
    await expect(page.locator('[data-testid="selma-anger"]')).toHaveAttribute('data-anger', '0')
    await ADVANCE(page, 1) // let the pose ease
    const face = await selma3d(page)
    expect(face).toMatchObject({ phase: 'nails', mistakes: 0 })
    expect(face.red).toBeLessThan(0.02)
    expect(face.faceColor).toBe('fdd8b5')
    expectNoErrors(errors)
  })

  test('mobile: tapping NOW! inside the green is a hit, outside is a miss; the button is on screen', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })
    const page = await context.newPage()
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    await ADVANCE(page, 0.1)
    const tap = page.locator('[data-testid="selma-tap"]')
    await expect(tap).toBeVisible()
    await expect(tap).toContainText('NU!')
    const box = await tap.boundingBox()
    expect(box.y + box.height, 'the tap button is inside the viewport').toBeLessThanOrEqual(780)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)

    await advanceUntil(page, false)
    await tap.tap()
    expect(await selma(page)).toMatchObject({ selmaStep: SELMA_STEPS[0], selmaMistakes: 1 })
    await nextMoment(page)

    for (let i = 0; i < 3; i++) { // a whole nail by tapping
      await ADVANCE(page, 0.1)
      await advanceUntil(page, true)
      await tap.tap()
      await expect.poll(async () => (await selma(page)).selmaStep).toBe(SELMA_STEPS[(i + 1) % SELMA_STEPS.length])
      await nextMoment(page)
    }
    expect(await selma(page)).toMatchObject({ selmaNail: 1, selmaStep: SELMA_STEPS[0], selmaMistakes: 1 })
    expectNoErrors(errors)
    await context.close()
  })

  test('the player cannot leave the room: holding every direction for 3 s stays inside SELMA_BOUNDS', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    const pos = () => page.evaluate(() => { const p = window.__YHH_TEST_MODE__.camera.position; return { x: p.x, z: p.z } })
    const inside = (p) => p.x >= SELMA_BOUNDS.minX - 0.01 && p.x <= SELMA_BOUNDS.maxX + 0.01 && p.z >= SELMA_BOUNDS.minZ - 0.01 && p.z <= SELMA_BOUNDS.maxZ + 0.01
    for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      await page.keyboard.down(key)
      await page.evaluate(() => window.__YHH_TEST_MODE__.advance(180, 1 / 60))
      await page.keyboard.up(key)
      const p = await pos()
      expect(inside(p), `${key}: (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) is outside SELMA_BOUNDS`).toBe(true)
    }
    expect((await selma(page)).selmaPhase).toBe('nails') // walking around does not touch the game
    expectNoErrors(errors)
  })

  test('timing moment: a key press (E / Space) inside the green field is a hit, outside is a miss', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    await ADVANCE(page, 0.1) // the marker timer registers on the frozen clock after the first advance
    await expect(page.locator(BAR)).toBeVisible()
    await expect(page.locator('[data-testid="selma-nail"]')).toContainText('1/5')
    await expect(page.locator('.game-hud')).not.toContainText(/Key|Nyckel|Health|Hälsa/i) // the old HUD is gone on level 5
    await expect(page.locator('[data-testid="selma-steps"] [data-current="true"]')).toContainText('Fila')

    // Outside the field (the marker starts at 0, the field never covers it): miss, the moment repeats.
    await advanceUntil(page, false)
    await page.keyboard.press('KeyE')
    expect(await selma(page)).toMatchObject({ selmaStep: SELMA_STEPS[0], selmaMistakes: 1 })
    await expect(page.locator('[data-testid="selma-anger"]')).toHaveAttribute('data-anger', '1')

    // Inside the field: hit -> next step.
    await ADVANCE(page, 0.1)
    await advanceUntil(page, true)
    await page.keyboard.press('Space')
    expect(await selma(page)).toMatchObject({ selmaStep: SELMA_STEPS[1], selmaMistakes: 1 })
    await expect(page.locator('[data-testid="selma-feedback"]')).toHaveClass(/hit/)

    // The mobile tap button counts the same way.
    await ADVANCE(page, 0.1)
    await advanceUntil(page, true)
    await page.locator('[data-testid="selma-tap"]').dispatchEvent('pointerdown')
    expect(await selma(page)).toMatchObject({ selmaStep: SELMA_STEPS[2], selmaMistakes: 1 })
    expectNoErrors(errors)
  })

  test('a real intro clip is not cut off by the music effect (no pause / AbortError, no synthetic speech)', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    const clip = fs.readFileSync(new URL('../../public/sounds/sv/rasmus-kottbullar.m4a', import.meta.url))
    await page.route('**/sounds/*/selma-*.m4a', (route) => route.fulfill({ status: 200, contentType: 'audio/mp4', body: clip }))
    await page.addInitScript(() => {
      const log = { paused: [], rejected: [], spoken: 0, calls: 0, played: 0 }
      window.__selmaAudio = log
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function (...args) {
        const result = play.apply(this, args)
        if (/selma-intro/.test(this.src)) {
          log.calls += 1
          result?.then?.(() => { log.played += 1 }, (e) => log.rejected.push(e.name))
        }
        return result
      }
      const pause = HTMLMediaElement.prototype.pause
      HTMLMediaElement.prototype.pause = function (...args) {
        if (/selma-intro/.test(this.src)) log.paused.push(this.src)
        return pause.apply(this, args)
      }
      if (window.speechSynthesis) {
        const speak = window.speechSynthesis.speak.bind(window.speechSynthesis)
        window.speechSynthesis.speak = (u) => { log.spoken += 1; return speak(u) }
      }
    })
    await toNails(page)
    // play() resolves once the clip has started: wait for that instead of a fixed delay (slow on a loaded CI runner).
    await expect.poll(() => page.evaluate(() => window.__selmaAudio.played), { timeout: 30_000, message: 'the intro clip actually plays (a green test must not mean silence)' }).toBeGreaterThan(0)
    const log = await page.evaluate(() => window.__selmaAudio)
    expect(log.calls, 'the intro clip is started').toBeGreaterThan(0)
    expect(log.played, 'the intro clip actually plays (a green test must not mean silence)').toBeGreaterThan(0)
    expect(log.paused).toEqual([])
    expect(log.rejected).not.toContain('AbortError')
    expect(log.spoken).toBe(0)
    expectNoErrors(errors)
  })
})

// --- 3D (Selma.jsx, BENG-175): read through the scene hooks (the group "selma" and its userData.selma, see Selma.jsx).
const selma3d = (page) => page.evaluate(() => {
  const api = window.__YHH_TEST_MODE__
  const root = api.scene.getObjectByName('selma')
  if (!root) return null
  const face = api.scene.getObjectByName('selma-face')
  const jaw = api.scene.getObjectByName('selma-jaw')
  const nails = []
  for (let i = 0; i < 5; i++) nails.push(api.scene.getObjectByName(`selma-nail-${i}`)?.material.color.getHexString() ?? null)
  const hud = root.userData.selma
  return { ...hud, faceColor: face.material.color.getHexString(), jawVisible: jaw.visible, jawScale: jaw.scale.x, nailColors: nails }
})

/**
 * Screenshot of the 3D scene without the HUD and the timing UI (hideHud covers .ui-overlay and SelmaTiming's
 * .selma-overlay): attached to the report and written to test-results/selma-screens/<name>.png (the PR screenshots; not committed).
 */
const SCREENS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../test-results/selma-screens')
async function shot(page, testInfo, name) {
  await hideHud(page)
  await page.evaluate(() => window.__YHH_TEST_MODE__.advance(1, 0))
  const body = await page.screenshot()
  await testInfo.attach(name, { body, contentType: 'image/png' })
  fs.mkdirSync(SCREENS_DIR, { recursive: true })
  fs.writeFileSync(path.join(SCREENS_DIR, `${name}.png`), body)
}

const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))

/**
 * World-space y extent (min, max) of a named scene object: the corners of every descendant mesh's geometry bounding
 * box, transformed by its world matrix. Used to check that the fringe never hangs over the eyes.
 */
const yExtent = (page, name) => page.evaluate((n) => {
  const o = window.__YHH_TEST_MODE__.scene.getObjectByName(n)
  if (!o) return null
  o.updateWorldMatrix(true, true)
  let min = Infinity
  let max = -Infinity
  o.traverse((m) => {
    if (!m.isMesh) return
    m.geometry.computeBoundingBox()
    const b = m.geometry.boundingBox
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      const v = m.localToWorld(m.position.clone().set(x, y, z))
      min = Math.min(min, v.y)
      max = Math.max(max, v.y)
    }
  })
  return { min, max }
}, name)

/** The eyes are not hidden by the fringe: the fringe's lowest point is above the top of both eyes (world y). */
async function expectEyesUncovered(page) {
  const fringe = await yExtent(page, 'selma-fringe')
  expect(fringe, 'the fringe is in the scene').not.toBeNull()
  for (const eye of ['selma-eye-l', 'selma-eye-r']) {
    const e = await yExtent(page, eye)
    expect(e, `${eye} is in the scene`).not.toBeNull()
    expect(fringe.min, `${eye}: the fringe (bottom at y ${fringe.min.toFixed(3)}) hangs over the eye (top at y ${e.max.toFixed(3)})`).toBeGreaterThan(e.max)
  }
}
const POLISH = 'e0115f' // Selma.jsx POLISH

test.describe('selma-3d', () => {
  test('anger in 3D follows selmaMistakes: 0 normal, 1 pink cheeks, 2 red face with narrowed eyes; each mistake shakes her', async ({ page }, testInfo) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    await ADVANCE(page, 1) // the pose eases onto the state
    const a0 = await selma3d(page)
    expect(a0).not.toBeNull()
    expect(a0).toMatchObject({ phase: 'nails', mistakes: 0, effect: 'file', nails: ['current', 'todo', 'todo', 'todo', 'todo'] })
    expect(a0.red).toBeLessThan(0.02)
    expect(a0.cheeks).toBeLessThan(0.02)
    expect(a0.faceColor).toBe('fdd8b5') // her skin
    expect(a0.jawVisible).toBe(false)
    await expectEyesUncovered(page)
    await shot(page, testInfo, 'selma-anger-0')

    await step(page, false)
    await page.evaluate(() => window.__YHH_TEST_MODE__.advance(3, 1 / 60)) // the shake has just started
    expect((await selma3d(page)).shake).toBeGreaterThan(0.5)
    await ADVANCE(page, SELMA_SHAKE_S + 1)
    const a1 = await selma3d(page)
    expect(a1).toMatchObject({ mistakes: 1, shake: 0 })
    expect(a1.cheeks).toBeGreaterThan(0.95) // pink cheeks
    expect(a1.red).toBeGreaterThan(0.1)
    expect(a1.red).toBeLessThan(0.5) // not red yet
    expect(a1.eyes).toBeLessThan(0.3)
    await shot(page, testInfo, 'selma-anger-1')

    await step(page, false)
    await page.evaluate(() => window.__YHH_TEST_MODE__.advance(3, 1 / 60))
    expect((await selma3d(page)).shake).toBeGreaterThan(0.5)
    await ADVANCE(page, SELMA_SHAKE_S + 1)
    const a2 = await selma3d(page)
    expect(a2).toMatchObject({ mistakes: 2, phase: 'nails' })
    expect(a2.red).toBeGreaterThan(0.95) // bright red
    expect(a2.eyes).toBeGreaterThan(0.6) // narrowed
    const [r, g, b] = rgb(a2.faceColor)
    expect(r, `face ${a2.faceColor} is red`).toBeGreaterThan(200)
    expect(g, `face ${a2.faceColor} is red`).toBeLessThan(60)
    expect(b, `face ${a2.faceColor} is red`).toBeLessThan(60)
    expect(a2.jawVisible).toBe(false)
    await expectEyesUncovered(page) // the narrowed eyes are visible
    await shot(page, testInfo, 'selma-anger-2')
    expectNoErrors(errors)
  })

  test('lost: Selma stands up, the mouth grows into a jaw with teeth and lunges at the camera within SELMA_EAT_MS', async ({ page }, testInfo) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    for (let i = 0; i < 3; i++) await step(page, false)
    expect((await selma(page)).selmaPhase).toBe('lost')
    const eatS = SELMA_EAT_MS / 1000
    await ADVANCE(page, 0.1)
    const start = await selma3d(page)
    expect(start.phase).toBe('lost')
    expect(start.lunge).toBe(0)
    // Half-way: standing, the jaw at full size, on her way at the player, mouth open.
    await ADVANCE(page, eatS * 0.6)
    const mid = await selma3d(page)
    expect(mid.stand).toBe(1)
    expect(mid.jaw).toBe(1)
    expect(mid.jawVisible).toBe(true)
    expect(mid.jawScale).toBeGreaterThan(1)
    expect(mid.lunge).toBeGreaterThan(0)
    expect(mid.lunge).toBeLessThan(1)
    await expectEyesUncovered(page) // the black eyes with red pupils are visible above the jaw
    // Mid-lunge: the whole maw in view (the PR screenshot).
    await ADVANCE(page, eatS * 0.2)
    await shot(page, testInfo, 'selma-lost-jaw')
    // The lunge is over before the eat time is (EAT_LUNGE_END), with the jaw in the camera; the jumpscare takes over
    // at SELMA_EAT_MS. Stepped finely (bounded by clock time) because the scene sees 'lost' a frame after App's timer starts.
    let end = mid
    for (let i = 0; i < 40 && end.lunge < 1; i++) {
      await page.evaluate(() => window.__YHH_TEST_MODE__.advance(3, 1 / 60))
      end = await selma3d(page)
    }
    expect(end.lunge).toBe(1)
    expect(end.headDistance, 'her head is in the camera').toBeLessThan(1.1)
    await expect(page.locator('.game-over-screen')).toHaveCount(0)
    await shot(page, testInfo, 'selma-lost-jaw-end')
    await ADVANCE(page, eatS * (1 - EAT_LUNGE_END) + 0.3)
    await expect(page.locator('.game-over-screen')).toHaveCount(1) // (hidden with the HUD by shot(); the loss flow above checks it visible)
    expectNoErrors(errors)
  })

  test('won: all five nails painted and Selma admires her hand', async ({ page }, testInfo) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    // Nail 3 half done: three painted, the fourth marked, the brush out.
    for (let i = 0; i < 3 * SELMA_STEPS.length + 1; i++) await step(page, true)
    await ADVANCE(page, 0.5)
    const mid = await selma3d(page)
    expect(mid).toMatchObject({ phase: 'nails', effect: 'polish', nails: ['done', 'done', 'done', 'current', 'todo'] })
    expect(mid.nailColors.slice(0, 3)).toEqual([POLISH, POLISH, POLISH])
    expect(mid.nailColors[4]).not.toBe(POLISH)
    for (let i = 3 * SELMA_STEPS.length + 1; i < SELMA_NAILS * SELMA_STEPS.length; i++) await step(page, true)
    expect((await selma(page)).selmaPhase).toBe('won')
    await ADVANCE(page, 1)
    const won = await selma3d(page)
    expect(won).toMatchObject({ phase: 'won', effect: null, nails: Array(SELMA_NAILS).fill('done') })
    expect(won.nailColors).toEqual(Array(SELMA_NAILS).fill(POLISH))
    expect(won.red).toBeLessThan(0.05)
    expect(won.jawVisible).toBe(false)
    await shot(page, testInfo, 'selma-won')
    expectNoErrors(errors)
  })
})
