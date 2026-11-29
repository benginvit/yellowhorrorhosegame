import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { trackErrors, openFrozen, replayCdnFonts, expectNoErrors } from './helpers.js'
import { SELMA_INTRO_MS, SELMA_EAT_MS, SELMA_WON_MS, SELMA_NAILS, SELMA_STEPS } from '../../src/levels/selmaLayout.js'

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

test.describe('selma', () => {
  test('?level=5 starts in Selma\'s room: intro -> nails; 15 hits -> won -> level 6 Maria', async ({ page }) => {
    const errors = trackErrors(page)
    await replayCdnFonts(page)
    await toNails(page)
    expect(await selma(page)).toEqual({ selmaPhase: 'nails', selmaNail: 0, selmaStep: SELMA_STEPS[0], selmaMistakes: 0 })
    for (let i = 0; i < SELMA_NAILS * SELMA_STEPS.length; i++) await step(page, true)
    expect((await selma(page)).selmaPhase).toBe('won')
    await ADVANCE(page, 0.2)
    await ADVANCE(page, SELMA_WON_MS / 1000)
    await page.locator('.victory-screen .restart-btn').click()
    await expect(page.locator('.hud-item').first()).toContainText('6: Maria')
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
      const log = { paused: [], rejected: [], spoken: 0 }
      window.__selmaAudio = log
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function (...args) {
        const result = play.apply(this, args)
        if (/selma-intro/.test(this.src)) result?.catch?.((e) => log.rejected.push(e.name))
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
    await page.waitForTimeout(300)
    const log = await page.evaluate(() => window.__selmaAudio)
    expect(log.paused).toEqual([])
    expect(log.rejected).not.toContain('AbortError')
    expect(log.spoken).toBe(0)
    expectNoErrors(errors)
  })
})
