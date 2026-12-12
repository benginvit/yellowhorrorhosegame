import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { soniaPose, soniaRunSwing, soniaLegAngles, soniaHipHeight, SONIA_LEGS, SONIA_POSE_RATE, SONIA_POSE_EASED, SONIA_RUN_CYCLE } from '../levels/soniaPose'

// Sonia (level 6): the gymnast, in the game's blocky style (like Selma.jsx), about 1.6 m. Brown hair in a
// ponytail that swings with her, green eyes that follow the player, a tank top and tights, bare feet with
// toes. Everything is a function of the chase frame in `motion` (written by SoniaChaser.jsx every frame,
// before this component's frame callback) and the frame's delta, so a frozen clock gives a fixed pose.
//
// Hierarchy (y relative to the floor at the root, the chaser's group "sonia", which carries her position and yaw):
//   figure (name "sonia-figure")
//     pivot  at COM_Y: the trick rotation (pitch for a volt, twist for a skruv) about her centre of mass
//       body  the hip: crouch / bob offsets and the torso lean; legs, torso and head hang off it
// Test hook: in test builds the figure group gets userData.soniaPose with the last frame's values.

// Proportions. y is relative to the hip for the body parts. The legs' lengths live in soniaPose.js (SONIA_LEGS): the hip
// height is computed from the joint angles there, so the feet stand on the floor whatever the pose.
const HIP_Y = SONIA_LEGS.hipY
const THIGH = SONIA_LEGS.thigh
const SHIN = SONIA_LEGS.shin
const FOOT_H = SONIA_LEGS.footH
const TORSO_H = 0.5
const TORSO_W = 0.38
const TORSO_D = 0.2
const SHOULDER = [0.225, 0.44, 0]
const NECK = 0.06
const HEAD = 0.32
const HEAD_Y = TORSO_H + NECK + HEAD / 2
const UPPER_ARM = 0.27
const FOREARM = 0.25
const COM_Y = 0.95 // the centre of the flips (world y above the floor when standing)
const HEAD_MAX_YAW = 1.3
const HEAD_MAX_PITCH = 0.6
const PUPIL_MAX = 0.016
// Ponytail: a damped spring on its pitch / side angle, driven by her vertical speed and the trick rotation.
const PONY_REST = 0.45
const PONY_STIFF = 70
const PONY_DAMP = 9
const PONY_MAX = 1.35
const PONY_SUBSTEP = 1 / 120

const SKIN = '#f0c8a4'
const HAIR = '#4a2c17'
const TOP = '#27b3ad'
const TIGHTS = '#2f2742'
const IRIS = '#3f9a3f'
const SMILE = '#8b1a2b'
const TOOTH = '#f4efe2'
const SOLE = '#b57c60' // the sole's edge and the dark gaps between the toes

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const _v = new THREE.Vector3()
const _hp = new THREE.Vector3()
const _q = new THREE.Quaternion()

function box(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(x, y, z)
  return g
}

/** A foot with five toes (one geometry): heel at -z, toes at +z, the sole on y = 0. */
function footGeometry() {
  const parts = [box(0.09, FOOT_H, 0.19, 0, FOOT_H / 2, 0.035)]
  const toes = [-0.034, -0.017, 0, 0.017, 0.034]
  for (let i = 0; i < toes.length; i++) {
    const big = i === 0 || i === 4
    parts.push(box(0.015, FOOT_H * 0.7, big ? 0.04 : 0.035, toes[i], FOOT_H * 0.35, 0.13 + (big ? 0.0 : 0.005)))
  }
  return mergeGeometries(parts)
}

/** Under the foot (same frame as footGeometry): the sole plate, a little wider than the foot, and a dark block behind the toes so the gaps read. */
function soleGeometry() {
  return mergeGeometries([box(0.094, 0.006, 0.192, 0, 0.003, 0.035), box(0.08, 0.031, 0.037, 0, 0.0175, 0.1305)])
}

/** A row of six small teeth under the smile (one geometry). */
function teethGeometry() {
  const parts = []
  for (let i = 0; i < 6; i++) parts.push(box(0.016, 0.012, 0.008, -0.045 + i * 0.018, 0, 0))
  return mergeGeometries(parts)
}

/**
 * @param {object} props
 * @param {{ current: object|null }} props.motion  the chase frame { position, yaw, motion, trick, t, spin, ... }
 *   written by SoniaChaser.jsx (null before her first frame: she stands in the rest pose).
 */
function Sonia({ motion }) {
  const figure = useRef()
  const pivot = useRef()
  const body = useRef()
  const head = useRef()
  const legL = useRef()
  const legR = useRef()
  const shinL = useRef()
  const shinR = useRef()
  const footL = useRef()
  const footR = useRef()
  const armLU = useRef()
  const armLL = useRef()
  const armRU = useRef()
  const armRL = useRef()
  const pupilL = useRef()
  const pupilR = useRef()
  const pony = useRef()
  const pony2 = useRef()
  const pony3 = useRef()
  const camera = useThree((s) => s.camera)

  // A faint emissive on the skin: her face reads in the dusk-lit hall whichever way she faces (the eyes glow on their own).
  const skinMat = useMemo(() => new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.75, emissive: '#2a1d17', emissiveIntensity: 0.55 }), [])
  const hairMat = useMemo(() => new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.85 }), [])
  const topMat = useMemo(() => new THREE.MeshStandardMaterial({ color: TOP, roughness: 0.8 }), [])
  const tightsMat = useMemo(() => new THREE.MeshStandardMaterial({ color: TIGHTS, roughness: 0.9 }), [])
  const foot = useMemo(() => footGeometry(), [])
  const sole = useMemo(() => soleGeometry(), [])
  const teeth = useMemo(() => teethGeometry(), [])
  useEffect(
    () => () => {
      skinMat.dispose()
      hairMat.dispose()
      topMat.dispose()
      tightsMat.dispose()
      foot.dispose()
      sole.dispose()
      teeth.dispose()
    },
    [skinMat, hairMat, topMat, tightsMat, foot, sole, teeth],
  )

  const w = useRef({
    eased: null,
    last: null, // last frame's [x, y, z]
    dist: 0, // world units run (the leg cycle)
    vy: 0,
    prevPitch: 0,
    prevTwist: 0,
    pony: { pitch: PONY_REST, pitchV: 0, side: 0, sideV: 0 },
    hud: {},
  })

  useFrame((_, delta) => {
    const fig = figure.current
    if (!fig) return
    const s = w.current
    const m = motion?.current ?? { position: [0, 0, 0], motion: 'land', trick: null, t: 1, spin: 0 }
    const P = soniaPose(m)

    // --- Eased values follow their targets (a frozen frame, delta 0, changes nothing)
    if (!s.eased) {
      s.eased = {}
      for (const key of SONIA_POSE_EASED) s.eased[key] = P[key]
    }
    const E = s.eased
    const k = 1 - Math.exp(-SONIA_POSE_RATE * delta)
    for (const key of SONIA_POSE_EASED) E[key] += (P[key] - E[key]) * k

    // --- Distance run (the leg cycle) and vertical speed (the ponytail)
    const [x, y, z] = m.position
    if (s.last) {
      if (m.motion === 'run') s.dist += Math.hypot(x - s.last[0], z - s.last[2])
      s.vy = delta > 0 ? (y - s.last[1]) / delta : 0
      s.last[0] = x
      s.last[1] = y
      s.last[2] = z
    } else {
      s.last = [x, y, z]
    }
    const swing = soniaRunSwing(s.dist) * E.run
    const bob = Math.abs(Math.sin(s.dist * SONIA_RUN_CYCLE)) * 0.05 * E.run

    // --- The trick: the whole body turns about its centre of mass
    pivot.current.rotation.set(P.pitch, P.twist, 0, 'YXZ')
    // Legs (the run swing, the crouch, the tuck, the landing stance) and the hip height that puts the lowest foot point on
    // the floor for exactly these angles (soniaPose.js; in a tuck the hip stays at the standing height instead).
    const legPose = { lean: E.lean, tuck: P.tuck, crouch: E.crouch, legSpread: E.legSpread, point: E.point }
    const legs = soniaLegAngles(legPose, swing)
    const hip = soniaHipHeight(legPose, swing, bob)
    const b = body.current
    b.position.set(0, hip - COM_Y, 0)
    b.rotation.set(legs.lean, 0, 0) // the torso lean plus the tuck; the twist's arch is in the eased lean (soniaPose)
    legL.current.rotation.set(legs.left.thigh, 0, legs.left.spread)
    legR.current.rotation.set(legs.right.thigh, 0, legs.right.spread)
    shinL.current.rotation.x = legs.left.shin
    shinR.current.rotation.x = legs.right.shin
    footL.current.rotation.x = legs.left.foot
    footR.current.rotation.x = legs.right.foot

    // --- Arms: shoulder pitch (+ forward / up), spread, the crossed-arms yaw, the elbow; the run counter-swing
    armRU.current.rotation.set(-E.armPitch + swing * 0.7, -E.armYaw, E.spread)
    armLU.current.rotation.set(-E.armPitch - swing * 0.7, E.armYaw, -E.spread)
    armRL.current.rotation.x = -E.elbow
    armLL.current.rotation.x = -E.elbow

    // --- Head: on the player (as far as headFollow allows), the eyes always on them
    const h = head.current
    fig.updateMatrixWorld(true)
    h.getWorldPosition(_hp)
    b.getWorldQuaternion(_q)
    _v.copy(camera.position).sub(_hp).applyQuaternion(_q.invert())
    const wantYaw = Math.atan2(_v.x, _v.z)
    const wantPitch = Math.atan2(_v.y, Math.hypot(_v.x, _v.z))
    const yaw = clamp(wantYaw, -HEAD_MAX_YAW, HEAD_MAX_YAW) * E.headFollow
    const pitch = clamp(wantPitch, -HEAD_MAX_PITCH, HEAD_MAX_PITCH) * E.headFollow
    h.rotation.set(-pitch, yaw, E.tilt, 'YXZ')
    const px = clamp((wantYaw - yaw) * 0.02 + yaw * 0.004, -PUPIL_MAX, PUPIL_MAX)
    const py = clamp((wantPitch - pitch) * 0.02, -PUPIL_MAX * 0.7, PUPIL_MAX * 0.7)
    pupilL.current.position.set(px, py, 0)
    pupilR.current.position.set(px, py, 0)

    // --- Ponytail: a damped spring on its pitch and side angle
    const pony_ = s.pony
    if (delta > 0) {
      const pitchRate = wrapAngle(P.pitch - s.prevPitch) / delta
      const twistRate = wrapAngle(P.twist - s.prevTwist) / delta
      const targetPitch = clamp(PONY_REST - 0.22 * s.vy - 0.06 * pitchRate + Math.sin(s.dist * SONIA_RUN_CYCLE * 2) * 0.12 * E.run, -PONY_MAX, PONY_MAX)
      const targetSide = clamp(-0.05 * twistRate + Math.sin(s.dist * SONIA_RUN_CYCLE) * 0.08 * E.run + 0.4 * E.tilt, -PONY_MAX, PONY_MAX)
      const n = Math.min(400, Math.max(1, Math.ceil(delta / PONY_SUBSTEP)))
      const hStep = delta / n
      for (let i = 0; i < n; i++) {
        pony_.pitchV += (PONY_STIFF * (targetPitch - pony_.pitch) - PONY_DAMP * pony_.pitchV) * hStep
        pony_.pitch = clamp(pony_.pitch + pony_.pitchV * hStep, -PONY_MAX, PONY_MAX)
        pony_.sideV += (PONY_STIFF * (targetSide - pony_.side) - PONY_DAMP * pony_.sideV) * hStep
        pony_.side = clamp(pony_.side + pony_.sideV * hStep, -PONY_MAX, PONY_MAX)
      }
    }
    s.prevPitch = P.pitch
    s.prevTwist = P.twist
    pony.current.rotation.set(pony_.pitch, 0, pony_.side)
    pony2.current.rotation.set((pony_.pitch - PONY_REST) * 0.35, 0, pony_.side * 0.3)
    pony3.current.rotation.set((pony_.pitch - PONY_REST) * 0.3, 0, pony_.side * 0.25)

    // Test hook (test builds only; the names stay in every build)
    if (import.meta.env.VITE_TEST_MODE !== '1') return
    const hud = s.hud
    hud.motion = m.motion
    hud.trick = m.trick
    hud.t = m.t
    hud.pitch = P.pitch
    hud.twist = P.twist
    hud.tuck = P.tuck
    hud.arch = P.arch
    hud.crouch = E.crouch
    hud.lean = E.lean
    hud.armPitch = E.armPitch
    hud.elbow = E.elbow
    hud.spread = E.spread
    hud.headFollow = E.headFollow
    hud.headYaw = yaw
    hud.wantYaw = wantYaw
    hud.run = E.run
    hud.legSwing = swing
    hud.point = E.point
    hud.hip = hip
    hud.ponyPitch = pony_.pitch
    hud.ponySide = pony_.side
    fig.userData.soniaPose = hud
  })

  return (
    <group ref={figure} name="sonia-figure">
      <group ref={pivot} position={[0, COM_Y, 0]} rotation={[0, 0, 0, 'YXZ']}>
        <group ref={body} position={[0, HIP_Y - COM_Y, 0]}>
          {/* Legs: tights to the ankle, bare feet with toes. Thigh pivot at the hip, shin at the knee, foot at the ankle. */}
          {[[-0.1, legL, shinL, footL, 'l'], [0.1, legR, shinR, footR, 'r']].map(([x, leg, shin, ft, side]) => (
            <group key={side} ref={leg} position={[x, 0, 0]}>
              <mesh position={[0, -THIGH / 2, 0]} material={tightsMat} castShadow>
                <boxGeometry args={[0.15, THIGH, 0.16]} />
              </mesh>
              <group ref={shin} position={[0, -THIGH, 0]}>
                <mesh position={[0, -SHIN / 2 + 0.03, 0]} material={tightsMat} castShadow>
                  <boxGeometry args={[0.13, SHIN - 0.06, 0.14]} />
                </mesh>
                {/* Ankle: bare skin between the tights and the foot */}
                <mesh position={[0, -SHIN + 0.04, 0]} material={skinMat}>
                  <boxGeometry args={[0.11, 0.08, 0.12]} />
                </mesh>
                <group ref={ft} position={[0, -SHIN, 0]}>
                  <mesh name={`sonia-foot-${side}`} geometry={foot} position={[0, -FOOT_H, 0.02]} material={skinMat} castShadow />
                  <mesh geometry={sole} position={[0, -FOOT_H, 0.02]}>
                    <meshStandardMaterial color={SOLE} roughness={0.9} />
                  </mesh>
                </group>
              </group>
            </group>
          ))}

          {/* Torso: tank top over the body, bare shoulders, the hips in the tights */}
          <mesh position={[0, 0.06, 0]} material={tightsMat} castShadow>
            <boxGeometry args={[TORSO_W - 0.02, 0.16, TORSO_D - 0.01]} />
          </mesh>
          <mesh position={[0, TORSO_H / 2 + 0.04, 0]} material={topMat} castShadow>
            <boxGeometry args={[TORSO_W, TORSO_H - 0.12, TORSO_D]} />
          </mesh>
          <mesh position={[-0.11, TORSO_H - 0.05, 0]} material={topMat}>
            <boxGeometry args={[0.06, 0.12, TORSO_D - 0.04]} />
          </mesh>
          <mesh position={[0.11, TORSO_H - 0.05, 0]} material={topMat}>
            <boxGeometry args={[0.06, 0.12, TORSO_D - 0.04]} />
          </mesh>
          {/* Chest / shoulders in skin above the top, the neck */}
          <mesh position={[0, TORSO_H - 0.04, 0]} material={skinMat}>
            <boxGeometry args={[TORSO_W - 0.08, 0.1, TORSO_D - 0.06]} />
          </mesh>
          <mesh position={[0, TORSO_H + NECK / 2, 0]} material={skinMat}>
            <boxGeometry args={[0.11, NECK + 0.02, 0.11]} />
          </mesh>

          {/* Arms: shoulder pivot, elbow pivot, a hand at the end */}
          {[[1, armRU, armRL, 'r'], [-1, armLU, armLL, 'l']].map(([sgn, upper, lower, side]) => (
            <group key={side} ref={upper} position={[sgn * SHOULDER[0], SHOULDER[1], SHOULDER[2]]}>
              <mesh position={[0, -UPPER_ARM / 2, 0]} material={skinMat} castShadow>
                <boxGeometry args={[0.095, UPPER_ARM, 0.095]} />
              </mesh>
              <group ref={lower} position={[0, -UPPER_ARM, 0]}>
                <mesh position={[0, -FOREARM / 2, 0]} material={skinMat}>
                  <boxGeometry args={[0.08, FOREARM, 0.08]} />
                </mesh>
                <mesh name={`sonia-hand-${side}`} position={[0, -FOREARM - 0.05, 0.01]} material={skinMat}>
                  <boxGeometry args={[0.085, 0.1, 0.045]} />
                </mesh>
              </group>
            </group>
          ))}

          {/* Head */}
          <group ref={head} name="sonia-head" position={[0, HEAD_Y, 0]} rotation={[0, 0, 0, 'YXZ']}>
            <mesh name="sonia-face" material={skinMat} castShadow>
              <boxGeometry args={[HEAD, HEAD, HEAD]} />
            </mesh>
            {/* Brown hair: cap (its front 5 mm proud of the face, no shared plane), back, sides, a fringe above the eyes, the ponytail behind */}
            <mesh position={[0, 0.14, -0.005]} material={hairMat}>
              <boxGeometry args={[HEAD + 0.02, 0.1, HEAD + 0.02]} />
            </mesh>
            <mesh name="sonia-fringe" position={[0, 0.115, 0.15]} material={hairMat}>
              <boxGeometry args={[HEAD, 0.05, 0.04]} />
            </mesh>
            <mesh position={[0, -0.02, -0.15]} material={hairMat}>
              <boxGeometry args={[HEAD + 0.02, 0.28, 0.06]} />
            </mesh>
            <mesh position={[-0.165, 0.02, -0.03]} material={hairMat}>
              <boxGeometry args={[0.03, 0.2, 0.22]} />
            </mesh>
            <mesh position={[0.165, 0.02, -0.03]} material={hairMat}>
              <boxGeometry args={[0.03, 0.2, 0.22]} />
            </mesh>
            <group ref={pony} name="sonia-ponytail" position={[0, 0.1, -0.17]}>
              <mesh material={hairMat}>
                <sphereGeometry args={[0.045, 8, 8]} />
              </mesh>
              <mesh position={[0, -0.1, 0]} material={hairMat} castShadow>
                <boxGeometry args={[0.075, 0.2, 0.075]} />
              </mesh>
              <group ref={pony2} position={[0, -0.2, 0]}>
                <mesh position={[0, -0.09, 0]} material={hairMat}>
                  <boxGeometry args={[0.065, 0.18, 0.065]} />
                </mesh>
                <group ref={pony3} position={[0, -0.18, 0]}>
                  <mesh position={[0, -0.08, 0]} material={hairMat}>
                    <boxGeometry args={[0.05, 0.16, 0.05]} />
                  </mesh>
                </group>
              </group>
            </group>
            {/* Green eyes: white, iris, pupil (the pupil group shifts toward the player) */}
            {[[-0.07, pupilL, 'l'], [0.07, pupilR, 'r']].map(([x, pupil, side]) => (
              <group key={side} name={`sonia-eye-${side}`} position={[x, 0.025, HEAD / 2]}>
                <mesh>
                  <boxGeometry args={[0.075, 0.06, 0.01]} />
                  <meshStandardMaterial color="#ffffff" />
                </mesh>
                <group ref={pupil}>
                  <mesh position={[0, 0, 0.006]}>
                    <boxGeometry args={[0.04, 0.04, 0.01]} />
                    <meshStandardMaterial color={IRIS} emissive={IRIS} emissiveIntensity={0.25} />
                  </mesh>
                  <mesh position={[0, 0, 0.011]}>
                    <boxGeometry args={[0.018, 0.02, 0.01]} />
                    <meshStandardMaterial color="#0a0a0a" />
                  </mesh>
                </group>
              </group>
            ))}
            {/* Brows: thin, lowered at the inner ends (a slight V: she looks intent, part of the unsettling face) */}
            <mesh position={[-0.07, 0.075, HEAD / 2 + 0.004]} rotation={[0, 0, -0.12]}>
              <boxGeometry args={[0.09, 0.016, 0.01]} />
              <meshStandardMaterial color="#3a2210" />
            </mesh>
            <mesh position={[0.07, 0.075, HEAD / 2 + 0.004]} rotation={[0, 0, 0.12]}>
              <boxGeometry args={[0.09, 0.016, 0.01]} />
              <meshStandardMaterial color="#3a2210" />
            </mesh>
            {/* The stiff smile: a wide thin line with lifted corners and a row of teeth, never changing */}
            <group name="sonia-smile" position={[0, -0.085, HEAD / 2 + 0.004]}>
              <mesh>
                <boxGeometry args={[0.15, 0.014, 0.01]} />
                <meshStandardMaterial color={SMILE} />
              </mesh>
              <mesh position={[-0.078, 0.016, 0]}>
                <boxGeometry args={[0.016, 0.034, 0.01]} />
                <meshStandardMaterial color={SMILE} />
              </mesh>
              <mesh position={[0.078, 0.016, 0]}>
                <boxGeometry args={[0.016, 0.034, 0.01]} />
                <meshStandardMaterial color={SMILE} />
              </mesh>
              <mesh geometry={teeth} position={[0, 0.011, 0.002]}>
                <meshStandardMaterial color={TOOTH} roughness={0.3} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}

export default Sonia
