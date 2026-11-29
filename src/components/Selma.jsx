import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SELMA_SEAT_POS, SELMA_HAND_POS, SELMA_NAILS, SELMA_TABLE } from '../levels/selmaLayout'
import { selmaNailStates, selmaEffectNail, selmaAnger, selmaShake, selmaEatPose } from '../levels/selmaPose'
import { CHAIR_SEAT_Y } from './SelmaRoom'

// Proportions (blocky, like Rasmus.jsx, but an 11-year-old). y is relative to the hip.
const HIP_SIT = CHAIR_SEAT_Y + 0.03
const HIP_STAND = 0.56
const THIGH = 0.28
const SHIN = 0.27
const TORSO_H = 0.55
const SHOULDER = [0.24, 0.5, 0] // in body space, mirrored for the left arm
const HEAD_Y = 0.75
const HEAD = 0.36
const UPPER_ARM = 0.3
const FOREARM = 0.36
const POSE_RATE = 7 // 1/s, exponential smoothing of the eased pose values
const LEAN_TABLE = 0.38 // rad, leaning over the table with the hand out
const HEAD_MAX_YAW = 1.2
const HEAD_MAX_PITCH = 0.7
const JAW_MAX = 1.7 // scale of the jaw group (in head space) at full size; the head itself grows 1.5x
const HEAD_GROW = 0.5
const LUNGE_STOP = 1.2 // distance from the camera at which the lunge ends (the whole jaw fills the view, nothing crosses the near plane)
const LUNGE_LIFT = 0.3 // she rises to eye height on the way
const LUNGE_ARC = 0.45 // and leaps over the table

const SKIN = new THREE.Color('#fdd8b5')
const RED = new THREE.Color('#e8141c')
const HAIR = '#f5e6a8'
const HOODIE = '#e86aa0'
const LEGGINGS = '#5a3a7a'
const SHOE = '#ffffff'
const EYE_WHITE = new THREE.Color('#ffffff')
const EYE_BLUE = new THREE.Color('#3a7bd5')
const EYE_BLACK = new THREE.Color('#120000')
const EYE_RED = new THREE.Color('#ff1a1a')
const NAIL_TODO = new THREE.Color('#f3cdb8')
const POLISH = new THREE.Color('#e0115f')
const MARKER = new THREE.Color('#ffe066')
const MAW = '#6b0f1a'
const GUM = '#a3263a'
const THROAT = '#1a0004'
const TOOTH = '#f4efe2'

// Five nails: thumb, index, middle, ring, little. Her right hand lies palm down with the fingers toward the
// player (+z); she faces +z, so her thumb is on the +x side. x, finger length.
const FINGERS = [
  { x: 0.115, len: 0.08, thumb: true },
  { x: 0.07, len: 0.1 },
  { x: 0.024, len: 0.115 },
  { x: -0.022, len: 0.105 },
  { x: -0.068, len: 0.085 },
]
const PALM_FRONT = 0.07 // z of the palm's front edge, where the fingers start
const NAIL_Y = 0.03
const HAND_SCALE = 1.45 // cartoon-big hands, so the nails read from the player's start pose (2.3 m away)

const NO_EAT = Object.freeze({ stand: 0, jaw: 0, lunge: 0, bite: 1 })
const Y_AXIS = new THREE.Vector3(0, 1, 0)
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _d = new THREE.Vector3()
const _n = new THREE.Vector3()
const _fwd = new THREE.Vector3()
const _col = new THREE.Color()
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

/** Points a group (a unit box along y inside it) from `a` to `b`: midpoint, direction, length. */
function orientSegment(group, a, b) {
  _d.subVectors(b, a)
  const len = Math.max(1e-3, _d.length())
  group.position.copy(a).addScaledVector(_d, 0.5)
  group.quaternion.setFromUnitVectors(Y_AXIS, _d.multiplyScalar(1 / len))
  group.scale.set(1, len, 1)
}

/**
 * Two-bone arm from the shoulder `s` to the hand `h` (world). The elbow drops toward `bend` (a world direction).
 * Writes the elbow into `out`. Lengths UPPER_ARM / FOREARM; a hand further away than both stretches the forearm.
 */
function elbowFor(s, h, bend, out) {
  _d.subVectors(h, s)
  const d = Math.max(1e-3, _d.length())
  _d.multiplyScalar(1 / d)
  const x = clamp((d * d + UPPER_ARM * UPPER_ARM - FOREARM * FOREARM) / (2 * d), -UPPER_ARM, UPPER_ARM)
  const hgt = Math.sqrt(Math.max(0, UPPER_ARM * UPPER_ARM - x * x))
  _n.copy(bend).addScaledVector(_d, -bend.dot(_d))
  if (_n.lengthSq() < 1e-6) _n.set(0, -1, 0).addScaledVector(_d, _d.y)
  _n.normalize()
  out.copy(s).addScaledVector(_d, x).addScaledVector(_n, hgt)
}

function cone(r, h, x, y, z, apexDown) {
  const g = new THREE.ConeGeometry(r, h, 6)
  if (apexDown) g.rotateX(Math.PI)
  g.translate(x, y, z)
  return g
}

function box(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return g
}

/** Rows of 7 sharp teeth for the jaw (merged, one draw call per row). */
function teethRow(y, z, apexDown) {
  const parts = []
  for (let i = 0; i < 7; i++) parts.push(cone(0.03, 0.11, -0.195 + i * 0.065, y, z, apexDown))
  return mergeGeometries(parts)
}

/**
 * Selma (level 5): sits on her chair at SELMA_SEAT_POS facing the player, leaning over the vanity with her right
 * hand out at SELMA_HAND_POS; the head follows the camera. Everything is a function of the game state in
 * `live` (read every frame, see Game.jsx) and the R3F clock/delta, so a frozen clock gives a fixed pose.
 *
 * @param {{ current: { selmaPhase, selmaNail, selmaStep, selmaMistakes } }} props.live  Game's per-frame mirror.
 *   intro: waiting, drumming her fingers.
 *   nails: the current nail is marked (bobbing arrow, glowing nail), finished nails show the polish, and over the
 *     current nail the step's effect plays: the file (file), the brush with the open bottle (polish), puffs of air (dry).
 *   selmaMistakes 0/1/2 (selmaPose.js selmaAnger): normal / pink cheeks and a pressed mouth / bright red face,
 *     narrowed eyes, twitching. Every new mistake shakes her for SELMA_SHAKE_S.
 *   lost: the eat sequence timed to SELMA_EAT_MS (selmaEatPose): she stands, the mouth grows into a jaw with two
 *     rows of sharp teeth, she leaps over the table at the camera snapping, and the jaw fills the view when App's
 *     jumpscare takes over.
 *   won: all five nails painted; she lifts the hand, admires it, smiles and sways.
 *
 * Test hooks: in test builds the root group "selma" gets userData.selma with the values of the last frame
 * ({ phase, mistakes, red, cheeks, eyes, shake, stand, jaw, lunge, headDistance, nails, effect }). The names exist in
 * every build: the face mesh "selma-face", the fringe "selma-fringe", the eyes "selma-eye-l"/"selma-eye-r", the jaw
 * group "selma-jaw", the hand "selma-hand" and the nails "selma-nail-0".."selma-nail-4".
 * No shadow casters (the red glow is a shadowless point light that only changes with the state).
 */
function Selma({ live }) {
  const root = useRef()
  const body = useRef()
  const head = useRef()
  const faceMat = useRef()
  const eyeL = useRef()
  const eyeR = useRef()
  const whiteL = useRef()
  const whiteR = useRef()
  const pupilL = useRef()
  const pupilR = useRef()
  const browL = useRef()
  const browR = useRef()
  const mouthSmile = useRef()
  const mouthPressed = useRef()
  const mouthSnarl = useRef()
  const jaw = useRef()
  const lowerJaw = useRef()
  const legL = useRef()
  const legR = useRef()
  const shinL = useRef()
  const shinR = useRef()
  const armRU = useRef()
  const armRL = useRef()
  const armLU = useRef()
  const armLL = useRef()
  const handR = useRef()
  const handL = useRef()
  const fingerGroups = useRef([])
  const nails = useRef([])
  const marker = useRef()
  const fxFile = useRef()
  const fxBrush = useRef()
  const fxBottle = useRef()
  const puffs = useRef([])
  const glow = useRef()
  const camera = useThree((s) => s.camera)

  const cheekMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff6fa8', transparent: true, opacity: 0 }), [])
  const upperTeeth = useMemo(() => teethRow(0.055, 0.02, true), [])
  const lowerTeeth = useMemo(() => teethRow(-0.045, 0.085, false), [])
  const mawGeometry = useMemo(
    () => mergeGeometries([box(0.5, 0.08, 0.12, 0, 0.16, 0), box(0.04, 0.66, 0.12, -0.25, -0.15, 0), box(0.04, 0.66, 0.12, 0.25, -0.15, 0)]),
    [],
  )
  useEffect(
    () => () => {
      cheekMaterial.dispose()
      upperTeeth.dispose()
      lowerTeeth.dispose()
      mawGeometry.dispose()
    },
    [cheekMaterial, upperTeeth, lowerTeeth, mawGeometry],
  )

  const s = useRef({
    phase: undefined,
    phaseStart: 0,
    mistakes: 0,
    shakeStart: -Infinity,
    pose: null,
    shoulderR: new THREE.Vector3(),
    shoulderL: new THREE.Vector3(),
    targetR: new THREE.Vector3(),
    targetL: new THREE.Vector3(),
    elbow: new THREE.Vector3(),
    bend: new THREE.Vector3(),
    nailPos: new THREE.Vector3(),
    hud: { phase: null, mistakes: 0, red: 0, cheeks: 0, eyes: 0, shake: 0, stand: 0, jaw: 0, lunge: 0, headDistance: 0, nails: [], effect: null },
  })

  useFrame((state, delta) => {
    const g = root.current
    if (!g) return
    const w = s.current
    const t = state.clock.elapsedTime
    const { selmaPhase, selmaNail, selmaStep, selmaMistakes } = live.current
    if (w.phase !== selmaPhase) {
      w.phase = selmaPhase
      w.phaseStart = t
      if (selmaPhase === 'intro') {
        // A new round on a kept mount: start over.
        w.mistakes = 0
        w.shakeStart = -Infinity
        w.pose = null
      }
    }
    if (selmaMistakes !== w.mistakes) {
      if (selmaMistakes > w.mistakes) w.shakeStart = t
      w.mistakes = selmaMistakes
    }
    const lost = selmaPhase === 'lost'
    const won = selmaPhase === 'won'
    const nailsPhase = selmaPhase === 'nails'
    const eat = lost ? selmaEatPose(t - w.phaseStart) : NO_EAT
    const anger = selmaAnger(selmaMistakes)
    const shake = lost ? 0 : selmaShake(t - w.shakeStart)
    const nailStates = selmaNailStates({ selmaPhase, selmaNail, selmaStep })
    const effectNail = selmaEffectNail({ selmaPhase, selmaNail })
    const effect = nailsPhase ? selmaStep : null

    // --- Eased pose targets (the eat sequence is applied directly below so it stays in sync with SELMA_EAT_MS)
    const T = {
      red: lost ? 1 : anger.red,
      cheeks: won ? 0.35 : anger.cheeks,
      eyes: anger.eyes,
      brows: lost ? 0.8 : won ? -0.15 : anger.brows,
      lean: won ? 0.12 : LEAN_TABLE,
      handUp: won ? 1 : 0,
    }
    if (!w.pose) w.pose = { ...T }
    const P = w.pose
    const k = 1 - Math.exp(-POSE_RATE * delta)
    for (const key in T) P[key] += (T[key] - P[key]) * k

    // --- Root position and body
    const sit = 1 - eat.stand
    const lungeEase = eat.lunge * eat.lunge
    camera.getWorldDirection(_fwd)
    _fwd.y = 0
    if (_fwd.lengthSq() < 1e-6) _fwd.set(0, 0, -1)
    _fwd.normalize()
    _a.set(camera.position.x + _fwd.x * LUNGE_STOP, 0, camera.position.z + _fwd.z * LUNGE_STOP) // where the lunge ends: in front of the camera
    g.position.set(SELMA_SEAT_POS[0] + (_a.x - SELMA_SEAT_POS[0]) * lungeEase, 0, SELMA_SEAT_POS[2] + (_a.z - SELMA_SEAT_POS[2]) * lungeEase)
    const hip = HIP_SIT + (HIP_STAND - HIP_SIT) * eat.stand + LUNGE_LIFT * lungeEase + LUNGE_ARC * Math.sin(lungeEase * Math.PI)
    // Facing: the chair faces the player (+z); in the eat sequence she turns on the camera.
    let bodyYaw = 0
    if (lost) bodyYaw = Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z) * eat.stand
    const lean = lost ? P.lean * (1 - eat.stand) + 0.25 * eat.lunge : P.lean
    const sway = shake * Math.sin(t * 60) * 0.08
    const b = body.current
    b.position.set(0, hip, 0)
    b.rotation.set(lean, bodyYaw, sway)
    legL.current.rotation.x = -1.45 * sit
    legR.current.rotation.x = -1.45 * sit
    shinL.current.rotation.x = 1.4 * sit
    shinR.current.rotation.x = 1.4 * sit

    // --- Head: on the player (won: on her nails), with the twitch and the shake on top
    const h = head.current
    g.updateMatrixWorld(true)
    h.getWorldPosition(_b)
    if (won) handR.current.getWorldPosition(_c)
    else _c.copy(camera.position)
    const dx = _c.x - _b.x
    const dz = _c.z - _b.z
    const relYaw = clamp(wrapAngle(Math.atan2(dx, dz) - bodyYaw), -HEAD_MAX_YAW, HEAD_MAX_YAW)
    const pitch = clamp(Math.atan2(_c.y - _b.y, Math.hypot(dx, dz)), -HEAD_MAX_PITCH, HEAD_MAX_PITCH)
    const twitch = anger.twitch * (1 - eat.jaw)
    const headTiltWon = won ? Math.sin(t * 2.2) * 0.12 : 0
    h.rotation.set(-pitch + twitch * Math.sin(t * 41) * 0.03 - lean * 0.5, relYaw + shake * Math.sin(t * 55) * 0.12 + twitch * Math.sin(t * 29) * 0.02, headTiltWon + twitch * Math.sin(t * 47) * 0.02)
    const grow = 1 + HEAD_GROW * eat.jaw
    h.scale.setScalar(grow)

    // --- Face: colour, cheeks, eyes, brows, mouth
    faceMat.current.color.copy(SKIN).lerp(RED, P.red)
    cheekMaterial.opacity = P.cheeks * 0.85
    const eyeScale = 1 - 0.6 * P.eyes
    eyeL.current.scale.y = eyeScale
    eyeR.current.scale.y = eyeScale
    const evil = eat.jaw > 0.001
    whiteL.current.color.copy(evil ? EYE_BLACK : EYE_WHITE)
    whiteR.current.color.copy(evil ? EYE_BLACK : EYE_WHITE)
    pupilL.current.color.copy(evil ? EYE_RED : EYE_BLUE)
    pupilR.current.color.copy(evil ? EYE_RED : EYE_BLUE)
    pupilL.current.emissive.copy(evil ? EYE_RED : EYE_BLACK)
    pupilR.current.emissive.copy(evil ? EYE_RED : EYE_BLACK)
    browL.current.rotation.z = -P.brows
    browR.current.rotation.z = P.brows
    mouthSmile.current.visible = !evil && (won || anger.mouth === 'smile')
    mouthPressed.current.visible = !evil && !won && anger.mouth === 'pressed'
    mouthSnarl.current.visible = !evil && !won && anger.mouth === 'snarl'

    // --- Jaw (lost): grows out of the mouth, the lower jaw snaps
    const j = jaw.current
    j.visible = evil
    j.scale.setScalar(Math.max(1e-3, eat.jaw * JAW_MAX))
    // The lower jaw drops (and tilts a little) rather than swinging, so its fangs keep pointing up at the camera.
    lowerJaw.current.position.y = -0.02 - 0.24 * eat.bite
    lowerJaw.current.rotation.x = 0.08 + 0.28 * eat.bite

    // --- Arms and hands (world space, root-local = world minus the root position since the root never rotates)
    g.updateMatrixWorld(true)
    _a.set(SHOULDER[0], SHOULDER[1], SHOULDER[2])
    b.localToWorld(w.shoulderR.copy(_a))
    _a.x = -SHOULDER[0]
    b.localToWorld(w.shoulderL.copy(_a))
    const hr = handR.current
    const hl = handL.current
    if (lost && eat.stand > 0) {
      // Claws out to the sides and up, framing the jaw (never in front of it).
      const reach = 0.2
      const side = 0.38
      const up = 0.25 + 0.2 * eat.lunge
      _fwd.set(Math.sin(bodyYaw), 0, Math.cos(bodyYaw))
      _n.set(_fwd.z, 0, -_fwd.x) // her right
      w.targetR.copy(w.shoulderR).addScaledVector(_fwd, reach).addScaledVector(_n, side).add(_c.set(0, up, 0))
      w.targetL.copy(w.shoulderL).addScaledVector(_fwd, reach).addScaledVector(_n, -side).add(_c.set(0, up, 0))
      const sitT = 1 - eat.stand
      w.targetR.lerp(_c.set(SELMA_HAND_POS[0], SELMA_HAND_POS[1], SELMA_HAND_POS[2]), sitT)
      w.targetL.lerp(_c.set(SELMA_SEAT_POS[0] + 0.35, SELMA_HAND_POS[1] - 0.02, SELMA_TABLE.position[2] - 0.05), sitT)
      hr.rotation.set(-1.3 * eat.stand, bodyYaw, 0)
      hl.rotation.set(-1.3 * eat.stand, bodyYaw, 0)
      w.bend.set(0, -1, 0)
    } else {
      // On the table (won: lifted toward her face, tilted so the player sees the nails; the left hand stays).
      const up = P.handUp
      w.targetR.set(SELMA_HAND_POS[0] + 0.18 * up, SELMA_HAND_POS[1] + 0.2 * up, SELMA_HAND_POS[2] - 0.05 * up)
      w.targetL.set(SELMA_SEAT_POS[0] + 0.35, SELMA_HAND_POS[1] - 0.02, SELMA_TABLE.position[2] - 0.05)
      hr.rotation.set(0.6 * up, 0, won ? Math.sin(t * 2.2) * 0.18 : 0)
      hl.rotation.set(0, 0, 0)
      w.bend.set(0, -1, 0)
    }
    hr.position.copy(w.targetR).sub(g.position)
    hl.position.copy(w.targetL).sub(g.position)
    // Right arm
    elbowFor(w.shoulderR, w.targetR, w.bend, w.elbow)
    orientSegment(armRU.current, _a.copy(w.shoulderR).sub(g.position), _b.copy(w.elbow).sub(g.position))
    orientSegment(armRL.current, _b, _c.copy(w.targetR).sub(g.position))
    // Left arm
    elbowFor(w.shoulderL, w.targetL, w.bend, w.elbow)
    orientSegment(armLU.current, _a.copy(w.shoulderL).sub(g.position), _b.copy(w.elbow).sub(g.position))
    orientSegment(armLL.current, _b, _c.copy(w.targetL).sub(g.position))

    // Fingers: drumming while she waits, wiggling when she admires them, spread claws in the eat sequence
    for (let i = 0; i < FINGERS.length; i++) {
      const f = fingerGroups.current[i]
      if (!f) continue
      let curl = 0
      if (selmaPhase === 'intro') curl = Math.max(0, Math.sin(t * 9 - i * 1.1)) * 0.5
      else if (won) curl = Math.sin(t * 4 + i * 0.9) * 0.25
      else if (lost) curl = -0.5 * eat.stand
      f.rotation.x = curl
      f.rotation.y = FINGERS[i].thumb ? -0.55 - 0.3 * eat.stand : (i - 2.5) * 0.18 * eat.stand
    }

    // Nails: polish on the finished ones, a glow on the current one
    for (let i = 0; i < SELMA_NAILS; i++) {
      const m = nails.current[i]?.material
      if (!m) continue
      const st = nailStates[i]
      if (st === 'done') {
        m.color.copy(POLISH)
        m.emissive.copy(POLISH)
        m.emissiveIntensity = 0.25
        m.roughness = 0.15
      } else if (st === 'current') {
        m.color.copy(NAIL_TODO)
        m.emissive.copy(MARKER)
        m.emissiveIntensity = 0.45 + 0.3 * Math.sin(t * 6)
        m.roughness = 0.5
      } else {
        m.color.copy(NAIL_TODO)
        m.emissive.set(0, 0, 0)
        m.emissiveIntensity = 0
        m.roughness = 0.6
      }
    }

    // Marker and step effect over the current nail
    g.updateMatrixWorld(true)
    const current = effectNail >= 0 ? nails.current[effectNail] : null
    marker.current.visible = Boolean(current)
    fxFile.current.visible = Boolean(current) && effect === 'file'
    fxBrush.current.visible = Boolean(current) && effect === 'polish'
    fxBottle.current.visible = Boolean(current) && effect === 'polish'
    const puffing = Boolean(current) && effect === 'dry'
    if (current) {
      current.getWorldPosition(w.nailPos).sub(g.position)
      const np = w.nailPos
      marker.current.position.set(np.x, np.y + 0.09 + Math.sin(t * 4) * 0.012, np.z)
      marker.current.rotation.y = t * 1.5
      fxFile.current.position.set(np.x + Math.sin(t * 9) * 0.045, np.y + 0.018, np.z)
      fxFile.current.rotation.set(0, 0.25, Math.sin(t * 9) * 0.12)
      fxBrush.current.position.set(np.x, np.y + 0.03 + Math.abs(Math.sin(t * 5)) * 0.035, np.z)
      fxBrush.current.rotation.set(0.5, 0, Math.sin(t * 5) * 0.2)
      for (let i = 0; i < puffs.current.length; i++) {
        const p = puffs.current[i]
        p.visible = puffing
        const ph = (t * 1.4 + i / puffs.current.length) % 1
        p.position.set(np.x + (i - 1) * 0.015 * (1 - ph), np.y + 0.06 - 0.045 * ph, np.z + 0.24 * (1 - ph))
        p.scale.setScalar(0.5 + 1.1 * ph)
      }
    } else {
      for (const p of puffs.current) p.visible = false
    }
    fxBottle.current.position.set(hr.position.x + 0.2, SELMA_HAND_POS[1] - 0.06 + 0.045, SELMA_HAND_POS[2] + 0.08)

    // Red glow: grows with the anger and the jaw (constant for a given state, see the frozen-frame checks)
    glow.current.intensity = P.red * 1.6 + eat.jaw * 4
    glow.current.position.set(0, hip + HEAD_Y, 0.2)

    // Test hook (test builds only; the mesh names stay in every build)
    if (import.meta.env.VITE_TEST_MODE !== '1') return
    h.getWorldPosition(_b)
    const hud = w.hud
    hud.phase = selmaPhase
    hud.mistakes = selmaMistakes
    hud.red = P.red
    hud.cheeks = P.cheeks
    hud.eyes = P.eyes
    hud.shake = shake
    hud.stand = eat.stand
    hud.jaw = eat.jaw
    hud.lunge = eat.lunge
    hud.headDistance = _b.distanceTo(camera.position)
    hud.nails = nailStates
    hud.effect = effect
    g.userData.selma = hud
  })

  const fingerRef = (i) => (el) => { fingerGroups.current[i] = el }
  const nailRef = (i) => (el) => { nails.current[i] = el }
  const puffRef = (i) => (el) => { puffs.current[i] = el }

  return (
    <group ref={root} name="selma" position={[SELMA_SEAT_POS[0], 0, SELMA_SEAT_POS[2]]}>
      <group ref={body} rotation={[0, 0, 0, 'YXZ']}>
        {/* Legs: thigh pivot at the hip, shin pivot at the knee */}
        {[[-0.1, legL, shinL], [0.1, legR, shinR]].map(([x, leg, shin]) => (
          <group key={x} ref={leg} position={[x, 0, 0]}>
            <mesh position={[0, -THIGH / 2, 0]}>
              <boxGeometry args={[0.16, THIGH, 0.17]} />
              <meshStandardMaterial color={LEGGINGS} />
            </mesh>
            <group ref={shin} position={[0, -THIGH, 0]}>
              <mesh position={[0, -SHIN / 2, 0]}>
                <boxGeometry args={[0.15, SHIN, 0.16]} />
                <meshStandardMaterial color={LEGGINGS} />
              </mesh>
              <mesh position={[0, -SHIN - 0.03, 0.03]}>
                <boxGeometry args={[0.16, 0.08, 0.24]} />
                <meshStandardMaterial color={SHOE} />
              </mesh>
            </group>
          </group>
        ))}

        {/* Torso: pink hoodie with a pocket and a hood */}
        <mesh position={[0, TORSO_H / 2, 0]}>
          <boxGeometry args={[0.42, TORSO_H, 0.24]} />
          <meshStandardMaterial color={HOODIE} />
        </mesh>
        <mesh position={[0, 0.18, 0.125]}>
          <boxGeometry args={[0.26, 0.12, 0.02]} />
          <meshStandardMaterial color="#d8508c" />
        </mesh>
        <mesh position={[0, 0.5, -0.14]}>
          <boxGeometry args={[0.3, 0.12, 0.08]} />
          <meshStandardMaterial color="#d8508c" />
        </mesh>

        {/* Head */}
        <group ref={head} position={[0, HEAD_Y, 0]} rotation={[0, 0, 0, 'YXZ']}>
          <mesh name="selma-face">
            <boxGeometry args={[HEAD, HEAD, HEAD]} />
            <meshStandardMaterial ref={faceMat} color="#fdd8b5" />
          </mesh>
          {/* Blonde hair: cap, long back, two side strands, a pink bow */}
          <mesh position={[0, 0.16, -0.02]}>
            <boxGeometry args={[0.4, 0.1, 0.39]} />
            <meshStandardMaterial color={HAIR} />
          </mesh>
          <mesh name="selma-fringe" position={[0, 0.13, 0.19]}>
            <boxGeometry args={[0.38, 0.06, 0.04]} />
            <meshStandardMaterial color={HAIR} />
          </mesh>
          <mesh position={[0, -0.12, -0.17]}>
            <boxGeometry args={[0.4, 0.5, 0.08]} />
            <meshStandardMaterial color={HAIR} />
          </mesh>
          <mesh position={[-0.2, -0.08, 0]}>
            <boxGeometry args={[0.05, 0.42, 0.3]} />
            <meshStandardMaterial color={HAIR} />
          </mesh>
          <mesh position={[0.2, -0.08, 0]}>
            <boxGeometry args={[0.05, 0.42, 0.3]} />
            <meshStandardMaterial color={HAIR} />
          </mesh>
          <mesh position={[0.14, 0.22, 0.05]} rotation={[0, 0, 0.3]}>
            <boxGeometry args={[0.14, 0.07, 0.06]} />
            <meshStandardMaterial color="#ff4f9a" />
          </mesh>
          {/* Eyes (scaled flat when they narrow), pupils, brows */}
          <group ref={eyeL} name="selma-eye-l" position={[-0.08, 0.02, 0.18]}>
            <mesh>
              <boxGeometry args={[0.08, 0.07, 0.01]} />
              <meshStandardMaterial ref={whiteL} color="#ffffff" />
            </mesh>
            <mesh position={[0.01, 0, 0.006]}>
              <boxGeometry args={[0.04, 0.045, 0.01]} />
              <meshStandardMaterial ref={pupilL} color="#3a7bd5" />
            </mesh>
          </group>
          <group ref={eyeR} name="selma-eye-r" position={[0.08, 0.02, 0.18]}>
            <mesh>
              <boxGeometry args={[0.08, 0.07, 0.01]} />
              <meshStandardMaterial ref={whiteR} color="#ffffff" />
            </mesh>
            <mesh position={[-0.01, 0, 0.006]}>
              <boxGeometry args={[0.04, 0.045, 0.01]} />
              <meshStandardMaterial ref={pupilR} color="#3a7bd5" />
            </mesh>
          </group>
          <mesh ref={browL} position={[-0.08, 0.085, 0.185]}>
            <boxGeometry args={[0.1, 0.02, 0.01]} />
            <meshStandardMaterial color="#c9a95a" />
          </mesh>
          <mesh ref={browR} position={[0.08, 0.085, 0.185]}>
            <boxGeometry args={[0.1, 0.02, 0.01]} />
            <meshStandardMaterial color="#c9a95a" />
          </mesh>
          {/* Cheeks: pink when she is cross (opacity) */}
          <mesh position={[-0.12, -0.04, 0.183]} material={cheekMaterial}>
            <boxGeometry args={[0.07, 0.045, 0.01]} />
          </mesh>
          <mesh position={[0.12, -0.04, 0.183]} material={cheekMaterial}>
            <boxGeometry args={[0.07, 0.045, 0.01]} />
          </mesh>
          {/* Mouths: smile, pressed, snarl (one visible at a time) */}
          <group ref={mouthSmile} position={[0, -0.1, 0.183]}>
            <mesh>
              <boxGeometry args={[0.1, 0.02, 0.01]} />
              <meshStandardMaterial color="#9c2b3f" />
            </mesh>
            <mesh position={[-0.055, 0.015, 0]}>
              <boxGeometry args={[0.02, 0.03, 0.01]} />
              <meshStandardMaterial color="#9c2b3f" />
            </mesh>
            <mesh position={[0.055, 0.015, 0]}>
              <boxGeometry args={[0.02, 0.03, 0.01]} />
              <meshStandardMaterial color="#9c2b3f" />
            </mesh>
          </group>
          <mesh ref={mouthPressed} position={[0, -0.1, 0.183]}>
            <boxGeometry args={[0.12, 0.012, 0.01]} />
            <meshStandardMaterial color="#7a1f2e" />
          </mesh>
          <group ref={mouthSnarl} position={[0, -0.1, 0.183]}>
            <mesh>
              <boxGeometry args={[0.14, 0.05, 0.01]} />
              <meshStandardMaterial color="#3a0008" />
            </mesh>
            {[-0.045, -0.015, 0.015, 0.045].map((x) => (
              <mesh key={x} position={[x, 0.012, 0.006]}>
                <boxGeometry args={[0.022, 0.02, 0.01]} />
                <meshStandardMaterial color={TOOTH} />
              </mesh>
            ))}
          </group>
          {/* The jaw (lost): hidden until the eat sequence, then grows out of the mouth */}
          <group ref={jaw} name="selma-jaw" position={[0, -0.08, 0.26]} scale={0.001} visible={false}>
            <mesh geometry={mawGeometry}>
              <meshStandardMaterial color={MAW} />
            </mesh>
            <mesh position={[0, 0.11, 0.01]}>
              <boxGeometry args={[0.46, 0.04, 0.1]} />
              <meshStandardMaterial color={GUM} />
            </mesh>
            <mesh geometry={upperTeeth}>
              <meshStandardMaterial color={TOOTH} roughness={0.3} />
            </mesh>
            {/* Throat: closes the mouth off behind the teeth (the jaw sits in front of the face, see the group position) */}
            <mesh position={[0, -0.14, -0.02]}>
              <boxGeometry args={[0.5, 0.62, 0.06]} />
              <meshStandardMaterial color={THROAT} roughness={1} />
            </mesh>
            <group ref={lowerJaw} position={[0, -0.02, -0.06]}>
              <mesh position={[0, -0.16, 0.08]}>
                <boxGeometry args={[0.5, 0.08, 0.14]} />
                <meshStandardMaterial color={MAW} />
              </mesh>
              <mesh position={[0, -0.11, 0.085]}>
                <boxGeometry args={[0.46, 0.04, 0.1]} />
                <meshStandardMaterial color={GUM} />
              </mesh>
              <mesh geometry={lowerTeeth}>
                <meshStandardMaterial color={TOOTH} roughness={0.3} />
              </mesh>
              <mesh position={[0, -0.12, 0.05]}>
                <boxGeometry args={[0.18, 0.04, 0.16]} />
                <meshStandardMaterial color="#c0203a" />
              </mesh>
            </group>
          </group>
        </group>
      </group>

      {/* Arms: two segments each, oriented every frame between the shoulder, the elbow and the hand */}
      <group ref={armRU}>
        <mesh>
          <boxGeometry args={[0.1, 1, 0.1]} />
          <meshStandardMaterial color={HOODIE} />
        </mesh>
      </group>
      <group ref={armRL}>
        <mesh>
          <boxGeometry args={[0.085, 1, 0.085]} />
          <meshStandardMaterial color="#fdd8b5" />
        </mesh>
      </group>
      <group ref={armLU}>
        <mesh>
          <boxGeometry args={[0.1, 1, 0.1]} />
          <meshStandardMaterial color={HOODIE} />
        </mesh>
      </group>
      <group ref={armLL}>
        <mesh>
          <boxGeometry args={[0.085, 1, 0.085]} />
          <meshStandardMaterial color="#fdd8b5" />
        </mesh>
      </group>

      {/* Right hand with the five nails (palm down, fingers toward the player) */}
      <group ref={handR} name="selma-hand" scale={HAND_SCALE}>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[0.2, 0.045, 0.14]} />
          <meshStandardMaterial color="#fdd8b5" />
        </mesh>
        {FINGERS.map((f, i) => (
          <group key={i} ref={fingerRef(i)} position={[f.x, 0, f.thumb ? 0.0 : PALM_FRONT]} rotation={[0, f.thumb ? -0.55 : 0, 0]}>
            <mesh position={[0, 0, f.len / 2]}>
              <boxGeometry args={[f.thumb ? 0.04 : 0.036, 0.04, f.len]} />
              <meshStandardMaterial color="#fdd8b5" />
            </mesh>
            <mesh ref={nailRef(i)} name={`selma-nail-${i}`} position={[0, NAIL_Y - 0.008, f.len - 0.03]}>
              <boxGeometry args={[(f.thumb ? 0.04 : 0.036) - 0.006, 0.016, 0.05]} />
              <meshStandardMaterial color="#f3cdb8" roughness={0.6} />
            </mesh>
          </group>
        ))}
      </group>
      {/* Left hand: resting on the table (a claw in the eat sequence) */}
      <group ref={handL} scale={HAND_SCALE}>
        <mesh>
          <boxGeometry args={[0.2, 0.045, 0.14]} />
          <meshStandardMaterial color="#fdd8b5" />
        </mesh>
        <mesh position={[0, 0, PALM_FRONT + 0.05]}>
          <boxGeometry args={[0.17, 0.04, 0.1]} />
          <meshStandardMaterial color="#fdd8b5" />
        </mesh>
      </group>

      {/* Marker over the current nail and the step effects */}
      <group ref={marker} visible={false}>
        <mesh rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.022, 0.05, 6]} />
          <meshStandardMaterial color="#ffe066" emissive="#ffe066" emissiveIntensity={1.2} toneMapped={false} />
        </mesh>
      </group>
      <group ref={fxFile} visible={false}>
        <mesh>
          <boxGeometry args={[0.028, 0.006, 0.17]} />
          <meshStandardMaterial color="#d8a0b8" />
        </mesh>
        <mesh position={[0, 0.004, 0]}>
          <boxGeometry args={[0.022, 0.003, 0.15]} />
          <meshStandardMaterial color="#8d6c7c" roughness={1} />
        </mesh>
      </group>
      <group ref={fxBrush} visible={false}>
        <mesh position={[0, 0.07, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.08, 8]} />
          <meshStandardMaterial color="#1a1a1a" />
        </mesh>
        <mesh position={[0, 0.018, 0]}>
          <boxGeometry args={[0.016, 0.035, 0.008]} />
          <meshStandardMaterial color="#e0115f" roughness={0.2} />
        </mesh>
      </group>
      <group ref={fxBottle} visible={false}>
        <mesh>
          <cylinderGeometry args={[0.028, 0.028, 0.08, 10]} />
          <meshStandardMaterial color="#e0115f" roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.045, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.01, 10]} />
          <meshStandardMaterial color="#e0115f" emissive="#e0115f" emissiveIntensity={0.3} />
        </mesh>
      </group>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={puffRef(i)} visible={false}>
          <sphereGeometry args={[0.02, 8, 8]} />
          <meshStandardMaterial color="#dfe8ff" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      ))}

      {/* Red glow with the anger (shadowless) */}
      <pointLight ref={glow} position={[0, 1.2, 0.2]} intensity={0} distance={3} decay={2} color="#ff1a1a" />
    </group>
  )
}

export default Selma
