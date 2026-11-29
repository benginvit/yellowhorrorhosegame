import { test, expect } from '@playwright/test'
import { trackErrors, openFrozen, replayCdnFonts, expectNoErrors } from './helpers.js'
import { SELMA_INTRO_MS, SELMA_EAT_MS, SELMA_WON_MS, SELMA_NAILS, SELMA_STEPS } from '../../src/levels/selmaLayout.js'

// Selma level (level 5) on the frozen clock, driven through window.__YHH_TEST_MODE__.selma / stepResult().
// Only the "test" project matches this file (playwright.config.js).

test.setTimeout(240_000)

const JUMPSCARE = 'div[style*="z-index: 10000"]' // Jumpscare.jsx overlay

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
})
