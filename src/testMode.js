// Test mode for deterministic rendering (screenshot diffs, frame-time budgets).
//
// Everything that is test-only lives inside `if (import.meta.env.VITE_TEST_MODE === '1')`
// blocks. Vite replaces that expression at build time, so a normal build
// (without VITE_TEST_MODE=1) drops the branches entirely, including the
// __YHH_TEST_MODE__ marker string. Do NOT hoist the check into a variable or
// reference test-only strings outside of such a block.
//
// Level start (?level=N, ?inside=1) is NOT test-only: it is also read in a build
// with VITE_LEVEL_SELECT=1 (staging, see "Level select" below). Seed, freeze and
// the test probes stay behind VITE_TEST_MODE.
//
// Query params (only read in test builds):
//   ?seed=<n>   seed for the PRNG exposed as `rand()` (default 1)
//   ?phase=ordering|serve|drink|deliverDrink  start the IKEA level in that phase instead of 'intro'
//               (serve: Rasmus walks to his seat, nothing carried; drink: he sits; deliverDrink: he sits and
//               the player carries the lingonberry glass; drink and deliverDrink also start with
//               ikeaDrinkAsked: true, i.e. "Lingondryck" already said; see getStartOverrides)
//   ?door=N     Sonia level (6): the correct door is N (0-3) at every level start / restart instead of a
//               random one (newSoniaDoor). Without it the door comes from the seeded rand(), so it is
//               still the same for the same ?seed.
//   ?soniaFreeze=1  Sonia level: Sonia never moves or hits (SoniaChaser skips the chase step); the phases,
//               doors and the player are unaffected. Also switchable at runtime, see freezeSonia below.
//   ?colliders=1  draw the level's collision boxes (utils/collision.js) as magenta
//               wireframes (ColliderDebug.jsx). Test builds only; never IKEA (no colliders yet).
//   ?freeze=1   freeze time: the Canvas runs with frameloop="never", so no
//               useFrame callback runs and nothing animates on its own.
//               Exactly one frame is rendered once the scene has mounted
//               (delta 0, clock.elapsedTime 0); further frames only happen
//               when a test calls advance(). The start-pose timers (classroom
//               intro, Astrid's wake-up, snore bubbles, candy spawn) run on that
//               clock too; see "Timers" below for what still uses the wall clock.
//
// Test API (test builds only): window.__YHH_TEST_MODE__ (alias window.__YHH_TEST__)
//   seed, freeze  parsed params
//   rand()        the seeded PRNG
//   gl            WebGLRenderer of the current Canvas. gl.info.render/memory =
//                 the whole frame (autoReset is off and info is reset once
//                 before each frame, see onCanvasCreated). Post-FX
//                 (HorrorEffects) is bypassed in test builds, so this is the
//                 scene without post-FX.
//   camera        the Canvas' camera (tests set position/rotation, then advance())
//   scene         the Canvas' THREE.Scene
//   ready         true once the scene has mounted and a frame has been rendered;
//                 false again from the moment that Canvas unmounts (game over,
//                 restart, level change) until the next Canvas is ready
//   advance(frames = 1, dt = 1/60)  freeze only: render `frames` frames, each
//                 advancing clock.elapsedTime by dt and passing dt to useFrame,
//                 and move the frozen test clock (timers fire) by frames * dt.
//                 Returns true. While no Canvas is live (ready false) it only
//                 moves the test clock, renders nothing and returns false.
//   setTime(t)    freeze only: set clock.elapsedTime without rendering (moves the
//                 test clock forward by the difference); false and no effect
//                 while no Canvas is live
//   selma         Selma level (5): { selmaPhase, selmaNail, selmaStep, selmaMistakes } of the live game state
//   stepResult(hit)  Selma level: report one timing moment (true = hit), as the timing UI does
//   sonia         Sonia level (6): { soniaPhase, soniaCorrectDoor, soniaTriedDoors, soniaNearDoor, soniaWrongDoor,
//                 frozen, motion } of the live game state; motion = Sonia's last frame
//                 { position, yaw, motion, trick, t, spin, speedFactor, jumps, active } (null before her first frame)
//   tryDoor(i)    Sonia level: try door i, as E / the "Open" button does with the door in reach (any door, any distance)
//   freezeSonia(on)  Sonia level: freeze (true) / release (false) Sonia at runtime, like ?soniaFreeze=1
//   emit(type)    fire a sound event ('hit', 'jumpscare', 'astrid'): light dip, particle burst
//
// Software GL and the frozen clock (BENG-91): the e2e suite renders on
// SwiftShader, which executes GPU work asynchronously and far slower than
// advance() can issue frames (~40 ms per house-interior frame on a 16-core box,
// ~100 ms on the CI runner, against ~1 ms of JS). Without a sync point the queued
// GPU work piles up - 1452 frames leave tens of seconds of it - and every later
// wait on the GPU stalls until the pile drains: R3F's forced context loss 500 ms
// after a Canvas unmounts (a synchronous call: the page's main thread blocked for
// the whole remaining backlog, 13-23 s here, >= 52 s on the CI runner where the
// test timed out, ~4 s on a faster box), the compositor's next frame (no
// requestAnimationFrame), the page close (so the NEXT test in the worker started
// 5-10 s late). advance() therefore reads one pixel back every SYNC_EVERY_FRAMES
// frames, which waits for the frames so far: the backlog is bounded (~0.3 s here,
// a few seconds on CI) and the GPU time is paid inside advance() instead of as a
// stall somewhere else - the total does not grow. Test builds additionally skip
// the forced context loss, so the main thread never waits on the old context at
// all; garbage collection releases it asynchronously. Prod builds are unchanged.
//
// Canvas remount (game over -> restart, classroom -> IKEA, IKEA -> Selma): gl,
// camera and scene always belong to the live Canvas, which the probe's cleanup
// retires. The frozen test clock is global: advance() keeps moving it (so the
// next level's start-pose timers fire) even in the moment between the old Canvas
// retiring and the next one's onCreated, which a test stepping through a level
// change relies on. setTime(t) is absolute on the live Canvas' R3F clock, and
// between Canvases there is no such clock, so it does nothing then; advance()
// is a relative step and can move the global clock on its own.
//
// Timers: game code that must follow the test clock uses setTimer / clearTimer /
// setTimerInterval instead of setTimeout / setInterval. In prod and in test builds
// without ?freeze=1 they are the plain browser timers. With ?freeze=1 they run on
// the frozen clock: a timer fires inside advance()/setTime() once the accumulated
// test time (sum of dt, monotone across Canvas remounts) has passed its due time,
// never from the wall clock. Still on the wall clock (event-driven or audio only,
// not in any start pose): blood splatter (App.jsx, BloodSplatter.jsx), the success
// voice line (App.jsx), Jumpscare.jsx, cat meows (Character.jsx, Math.random).
// IS_FROZEN is true only with ?freeze=1 (test builds).
//
// Level select (VITE_LEVEL_SELECT=1, staging builds only; never prod): enables
// ?level=N (and ?inside=1) plus the level buttons on the start screen (UI.jsx),
// nothing else: no seed, no frozen clock, no test API. The game plays like prod.
// The __YHH_LEVEL_SELECT__ marker string lives only inside the
// `if (import.meta.env.VITE_LEVEL_SELECT === '1')` gates (here and in UI.jsx) so a
// prod build drops it; scripts/check-prod-bundle.sh fails the prod build otherwise.
//   ?level=N    start at level N (1..levels.length) when "Start" is pressed
//   ?inside=1   with Astrid's level: start inside the house

import { useEffect } from 'react'
import { emitSoundEvent } from './utils/sounds'
import { addAfterEffect, addEffect, useThree } from '@react-three/fiber'
import { pickSoniaDoor, SONIA_DOORS } from './levels/soniaLayout'

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let source = Math.random
let frameloop = 'always'
let frozen = false
// ?colliders=1 (test builds only): ColliderDebug draws the collision boxes.
let showColliders = false
// Frozen-clock timer scheduler (see "Timers" above). null unless ?freeze=1.
let virtualTimers = null
// Level start requested in the URL (?level=N, ?inside=1), read in test builds and
// level-select builds. null in prod builds and when ?level is absent/invalid; the
// range check against the level list happens in getStartOverrides().
let levelRequest = null
// ?phase=ordering|serve|drink|deliverDrink (IKEA): skip the intro camera shot so e2e views can use fixed poses. Test builds only.
let ikeaStartPhase = 'intro'
let makeRand = () => Math.random
// Selma level (level 5): App registers a state getter and its stepResult; replaced inside the gate (no-op elsewhere).
let registerSelma = () => () => {}
// Sonia level (level 6): App registers a state getter, tryDoor and the motion getter; replaced inside the gate.
let registerSonia = () => () => {}
// ?door=N (test builds): the forced correct door, else null (random).
let soniaForcedDoor = null
// ?soniaFreeze=1 / freezeSonia(on) (test builds): Sonia does not move.
let soniaFrozen = false
// Replaced inside the gate below; stays a no-op component in prod builds.
let TestModeProbe = () => null
// Test builds only (see "Software GL and the frozen clock" above): unsubscribe of
// the current Canvas' per-frame gl.info reset.
let unsubscribeInfoReset = null
// R3F state of the live Canvas (test builds, ?freeze=1): what advance()/setTime() drive.
let liveState = null
// GPU sync interval of advance() in frames (see above). 16 frames keep the backlog
// at ~0.3 s here / a few seconds on CI; syncing every frame costs ~15 % more.
const SYNC_EVERY_FRAMES = 16

if (import.meta.env.VITE_TEST_MODE === '1') {
  const params = new URLSearchParams(window.location.search)
  const parsed = parseInt(params.get('seed') ?? '1', 10)
  const seed = Number.isNaN(parsed) ? 1 : parsed
  const freeze = params.get('freeze') === '1'
  const phase = params.get('phase')
  showColliders = params.get('colliders') === '1'
  if (['ordering', 'serve', 'drink', 'deliverDrink'].includes(phase)) ikeaStartPhase = phase
  const door = parseInt(params.get('door') ?? '', 10)
  if (door >= 0 && door < SONIA_DOORS.length) soniaForcedDoor = door
  soniaFrozen = params.get('soniaFreeze') === '1'
  source = mulberry32(seed)

  if (freeze) {
    frameloop = 'never'
    frozen = true

    // Timers on the frozen clock. `now` is accumulated test time in ms (sum of the forward
    // steps: dt of advance(), forward movement of setTime()). It only ever grows, also when a Canvas remounts and its
    // R3F clock restarts at 0 (level change).
    let now = 0
    let nextId = 1
    const timers = new Map() // id -> { fn, due, every }
    virtualTimers = {
      set(fn, ms, every = null) {
        const id = nextId++
        timers.set(id, { fn, due: now + Math.max(0, ms || 0), every })
        return id
      },
      clear(id) {
        timers.delete(id)
      },
      tick(dtMs) {
        const target = now + dtMs
        for (;;) {
          let nextTimerId = null
          for (const [id, t] of timers) {
            if (t.due <= target && (nextTimerId === null || t.due < timers.get(nextTimerId).due)) nextTimerId = id
          }
          if (nextTimerId === null) break
          const t = timers.get(nextTimerId)
          // The callback sees its own due time, so timers it creates are relative to that
          // and the result does not depend on the step size.
          now = Math.max(now, t.due)
          if (t.every === null) timers.delete(nextTimerId)
          else t.due += Math.max(1, t.every)
          t.fn()
        }
        now = target
      },
    }
  }
  makeRand = (streamId) => mulberry32((seed ^ streamId) >>> 0)

  window.__YHH_TEST_MODE__ = {
    seed,
    freeze,
    rand: () => source(),
    gl: null,
    camera: null,
    scene: null,
    ready: false,
    advance: () => {},
    setTime: () => {},
    emit: emitSoundEvent, // fire a sound event ('hit', 'jumpscare', 'astrid') without playing the game
  }
  window.__YHH_TEST__ = window.__YHH_TEST_MODE__
  // selma: { selmaPhase, selmaNail, selmaStep, selmaMistakes } of the live game state (null until App has mounted);
  // stepResult(hit) is the same transition the timing UI calls (onSelmaStepResult).
  registerSelma = (getState, stepResult) => {
    const api = window.__YHH_TEST_MODE__
    Object.defineProperty(api, 'selma', {
      configurable: true,
      get() {
        const { selmaPhase, selmaNail, selmaStep, selmaMistakes } = getState()
        return { selmaPhase, selmaNail, selmaStep, selmaMistakes }
      },
    })
    api.stepResult = stepResult
    return () => { delete api.selma; delete api.stepResult }
  }
  // sonia: the Sonia state of the live game state plus her last frame (see the header); tryDoor(i) is App's
  // soniaTryDoor (the same transition as E / the "Open" button); freezeSonia(on) toggles the chase step.
  registerSonia = (getState, tryDoor, getMotion) => {
    const api = window.__YHH_TEST_MODE__
    Object.defineProperty(api, 'sonia', {
      configurable: true,
      get() {
        const { soniaPhase, soniaCorrectDoor, soniaTriedDoors, soniaNearDoor, soniaWrongDoor } = getState()
        return { soniaPhase, soniaCorrectDoor, soniaTriedDoors, soniaNearDoor, soniaWrongDoor, frozen: soniaFrozen, motion: getMotion() }
      },
    })
    api.tryDoor = tryDoor
    api.freezeSonia = (on) => { soniaFrozen = Boolean(on) }
    return () => { delete api.sonia; delete api.tryDoor; delete api.freezeSonia }
  }
  if (freeze) {
    // Render on the live Canvas (if any) and always move the frozen test clock: on a level
    // change the next Canvas' onCreated can land a moment after the old one retired, and a
    // test that steps the clock right through the change (ikea.spec.js level chain) needs
    // the new level's start-pose timers to keep counting in that window.
    const syncPixel = new Uint8Array(4)
    let framesSinceSync = 0
    // Waits for the frames issued so far (a readback is the only blocking GPU wait
    // WebGL offers; finish() does not block in Chrome).
    const syncGpu = (gl) => {
      const ctx = gl.getContext()
      ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, syncPixel)
    }
    window.__YHH_TEST_MODE__.advance = (frames = 1, dt = 1 / 60) => {
      for (let i = 0; i < frames; i++) {
        if (liveState) {
          liveState.advance(liveState.clock.elapsedTime + dt)
          if (++framesSinceSync >= SYNC_EVERY_FRAMES) {
            framesSinceSync = 0
            syncGpu(liveState.gl)
          }
        }
        virtualTimers.tick(dt * 1000)
      }
      return liveState !== null
    }
    window.__YHH_TEST_MODE__.setTime = (t) => {
      if (!liveState) return false
      virtualTimers.tick(Math.max(0, t - liveState.clock.elapsedTime) * 1000)
      liveState.clock.elapsedTime = t
      return true
    }
  }

  // Rendered inside <Canvas> after the scene content, so its effect runs once
  // the content has been committed. Its cleanup retires the Canvas from the API.
  TestModeProbe = function TestModeProbe() {
    const get = useThree((s) => s.get)
    useEffect(() => {
      const api = window.__YHH_TEST_MODE__
      const gl = get().gl
      // This Canvas is unmounting (game over, restart, level change). Guarded by
      // renderer identity: on a level change the next Canvas' onCreated can run
      // before this (passive) cleanup, and must not be undone.
      const retire = () => {
        if (api.gl !== gl) return
        api.ready = false
        liveState = null
      }
      if (freeze) {
        get().advance(get().clock.elapsedTime)
        api.ready = true
        return retire
      }
      let frames = 0
      const unsubscribe = addAfterEffect(() => {
        if (++frames >= 2) {
          api.ready = true
          unsubscribe()
        }
      })
      return () => {
        unsubscribe()
        retire()
      }
    }, [get])
    return null
  }
}

// Shared level start: test builds and level-select (staging) builds. Both operands
// are build-time literals, so a prod build drops this block.
if (import.meta.env.VITE_TEST_MODE === '1' || import.meta.env.VITE_LEVEL_SELECT === '1') {
  const params = new URLSearchParams(window.location.search)
  const level = parseInt(params.get('level') ?? '', 10)
  if (level >= 1) levelRequest = { level, inside: params.get('inside') === '1' }
}

if (import.meta.env.VITE_LEVEL_SELECT === '1') {
  // Marker for scripts/check-prod-bundle.sh; also lets e2e tell the build apart.
  window.__YHH_LEVEL_SELECT__ = true
}

export { TestModeProbe }

/** Test builds: exposes Selma's state and stepResult(hit) on the test API. Returns the cleanup. */
export function registerSelmaProbe(getState, stepResult) {
  return registerSelma(getState, stepResult)
}

/** Test builds: exposes Sonia's state, tryDoor(i), freezeSonia(on) and her motion on the test API. Returns the cleanup. */
export function registerSoniaProbe(getState, tryDoor, getMotion) {
  return registerSonia(getState, tryDoor, getMotion)
}

/**
 * The correct door for a new start of the Sonia level: ?door=N in a test build, otherwise a random door
 * (pickSoniaDoor over rand(): seeded in test builds, Math.random elsewhere). Called at every level start
 * and after a restart, so the door differs between starts.
 */
export function newSoniaDoor() {
  return soniaForcedDoor ?? pickSoniaDoor(source)
}

/** True only in a test build with ?soniaFreeze=1 or after freezeSonia(true): Sonia's chase does not step. */
export function isSoniaFrozen() {
  return soniaFrozen
}

/**
 * Game state applied on top of INITIAL_STATE when the game starts at a level:
 * currentLevel plus that level's start phase, chosen by level NAME (Kerstin ->
 * classroom intro 'seated', Rasmus -> IKEA 'intro', Selma -> 'intro', Sonia -> 'intro' with a new
 * correct door; Astrid + ?inside=1 -> inside the house). `level` defaults to the URL's ?level=N (test / level-select builds);
 * the start-screen level buttons pass it explicitly. Values outside
 * 1..levels.length (and prod builds, where ?level is never read) give {} so the
 * game starts on level 1.
 */
export function getStartOverrides(levels, level = levelRequest?.level) {
  if (!Number.isInteger(level) || level < 1 || level > levels.length) return {}
  const overrides = { currentLevel: level }
  const name = levels[level - 1]?.name
  if (name === 'Kerstin') overrides.classroomIntroPhase = 'seated'
  if (name === 'Rasmus') {
    overrides.ikeaPhase = ikeaStartPhase
    // Test starts straight into a later phase get the state that phase would normally have.
    if (ikeaStartPhase === 'drink' || ikeaStartPhase === 'deliverDrink') {
      overrides.ikeaRasmusSeated = true
      overrides.ikeaDrinkAsked = true
    }
    if (ikeaStartPhase === 'deliverDrink') {
      overrides.ikeaCarrying = 'drink'
      overrides.ikeaDrinkChoice = 'lingon'
    }
  }
  if (name === 'Selma') overrides.selmaPhase = 'intro'
  if (name === 'Sonia') {
    overrides.soniaPhase = 'intro'
    overrides.soniaCorrectDoor = newSoniaDoor()
  }
  if (name === 'Astrid' && levelRequest?.inside && level === levelRequest.level) overrides.isInsideHouse = true
  return overrides
}

/** Drop-in replacement for Math.random() where it affects visuals/animation. */
export function rand() {
  return source()
}

/**
 * Independent PRNG stream (seeded from ?seed in test builds, Math.random in
 * prod) for visuals that must not shift the game's rand() sequence.
 */
export function createRand(streamId) {
  return makeRand(streamId)
}

/** Canvas dpr: [1, 2] in prod, fixed 1 in test mode (stable pixel output). */
export const CANVAS_DPR = import.meta.env.VITE_TEST_MODE === '1' ? 1 : [1, 2]

/**
 * Shared renderer settings for every <Canvas>. Test build: post-FX is bypassed
 * (see HorrorEffects), so the canvas' own MSAA is used and e2e screenshots/perf
 * show the plain scene. Prod: antialias off, MSAA comes from the EffectComposer.
 */
export const CANVAS_GL = {
  antialias: import.meta.env.VITE_TEST_MODE === '1',
  powerPreference: 'high-performance',
}

/** True only in a test build with ?freeze=1 (always false in prod). */
export const IS_FROZEN = frozen

/** True only in a test build with ?colliders=1 (always false in prod): draw the collision boxes. */
export const SHOW_COLLIDERS = showColliders

/** 'always' (R3F default) except in test mode with ?freeze=1. */
export const CANVAS_FRAMELOOP = frameloop

/** setTimeout that follows the frozen test clock with ?freeze=1. */
export function setTimer(fn, ms) {
  return virtualTimers ? virtualTimers.set(fn, ms) : setTimeout(fn, ms)
}

/** clearTimeout counterpart of setTimer. */
export function clearTimer(id) {
  if (virtualTimers) virtualTimers.clear(id)
  else clearTimeout(id)
}

/** setInterval that follows the frozen test clock with ?freeze=1. Clear with clearTimerInterval. */
export function setTimerInterval(fn, ms) {
  return virtualTimers ? virtualTimers.set(fn, ms, ms) : setInterval(fn, ms)
}

/** clearInterval counterpart of setTimerInterval. */
export function clearTimerInterval(id) {
  if (virtualTimers) virtualTimers.clear(id)
  else clearInterval(id)
}

/** Pass to <Canvas onCreated>. No-op in prod builds. */
export function onCanvasCreated(state) {
  if (import.meta.env.VITE_TEST_MODE === '1') {
    const api = window.__YHH_TEST_MODE__
    api.gl = state.gl
    api.camera = state.camera
    api.scene = state.scene
    api.ready = false

    // See "Software GL and the frozen clock" above: R3F calls this 500 ms after the
    // Canvas unmounts and it blocks the main thread for as long as the GPU backlog
    // takes to drain. The old context is left to garbage collection instead.
    state.gl.forceContextLoss = () => {}

    // Post-FX is bypassed in test builds (HorrorEffects returns null), but keep
    // the per-frame reset: with the default autoReset only the last gl.render()
    // call would count if a frame ever has several. Reset once per frame instead.
    // Only the live Canvas' reset stays subscribed (the effect list is global).
    state.gl.info.autoReset = false
    unsubscribeInfoReset?.()
    unsubscribeInfoReset = addEffect(() => state.gl.info.reset())

    if (api.freeze) liveState = state // advance()/setTime() are defined once, see the gate above
  }
}
