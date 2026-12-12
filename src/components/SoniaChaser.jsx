import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { SONIA_START, SONIA_DAMAGE, soniaSpeedFactor } from '../levels/soniaLayout'
import { createSoniaChase, stepSoniaChase } from '../levels/soniaChase'
import { rand, isSoniaFrozen } from '../testMode'

/**
 * Runs Sonia's chase cycle (levels/soniaChase.js) and draws the stage 1 placeholder: a blocky figure that
 * spins during the flip. Stage 2 (3D) replaces the figure in this file and reads the same motion.
 *
 * Every frame during 'chase' the cycle is stepped with the frame's dt and the camera position; outside
 * 'chase' (intro, won) and while frozen (test builds, ?soniaFreeze=1) she stands still. A caught player gets
 * onCatchPlayer(SONIA_DAMAGE) (App.takeDamage: blood splatter, health, game over through the existing path).
 *
 * The frame's motion is written to `motion` (a ref from App; the contract for stage 2 and the test API):
 *   { position: [x, y, z], yaw, motion: 'run'|'windup'|'flip'|'land', trick, t: 0..1, spin, speedFactor, jumps,
 *     hit (true on the frame she caught the player), active (the cycle was stepped this frame) }
 * and mirrored on the group "sonia" as userData.sonia (scene inspection).
 *
 * @param {object} props
 * @param {{ current: { soniaPhase, wrongDoors } }} props.live  App state mirrored by Game.jsx (read every frame, never through props)
 * @param {{ current: object|null }} props.motion  written every frame, see above
 * @param {number} props.speed  the level's speed (levels[].speed, 2.4)
 * @param {(amount: number) => void} props.onCatchPlayer
 */
function SoniaChaser({ live, motion, speed, onCatchPlayer }) {
  const { camera } = useThree()
  const groupRef = useRef()
  const chase = useRef(createSoniaChase({ start: SONIA_START }))

  useFrame((_, delta) => {
    const { soniaPhase, wrongDoors } = live.current
    const speedFactor = soniaSpeedFactor(wrongDoors)
    const active = soniaPhase === 'chase' && !isSoniaFrozen()
    const player = { x: camera.position.x, z: camera.position.z }
    if (active) {
      chase.current = stepSoniaChase(chase.current, delta * 1000, player, { speed, speedFactor, random: rand })
      if (chase.current.hit) onCatchPlayer(SONIA_DAMAGE)
    }
    const s = chase.current
    const frame = { position: s.position, yaw: s.yaw, motion: s.motion, trick: s.trick, t: s.t, spin: s.spin, speedFactor, jumps: s.jumps, hit: active && s.hit, active }
    if (motion) motion.current = frame
    const g = groupRef.current
    if (g) {
      g.position.set(s.position[0], s.position[1], s.position[2])
      g.rotation.set(s.spin, s.yaw, 0, 'YXZ')
      g.userData.sonia = frame
    }
  })

  // Placeholder figure (about 1.6 m): body, head, a ponytail so the spin reads. Pivot at the floor.
  return (
    <group ref={groupRef} name="sonia" position={SONIA_START}>
      <mesh name="sonia-body" position={[0, 0.75, 0]} castShadow>
        <boxGeometry args={[0.5, 1.1, 0.3]} />
        <meshStandardMaterial color="#d81b60" />
      </mesh>
      <mesh name="sonia-head" position={[0, 1.45, 0]} castShadow>
        <boxGeometry args={[0.4, 0.4, 0.4]} />
        <meshStandardMaterial color="#fdd8b5" />
      </mesh>
      <mesh name="sonia-hair" position={[0, 1.5, -0.25]}>
        <boxGeometry args={[0.2, 0.5, 0.15]} />
        <meshStandardMaterial color="#3b2412" />
      </mesh>
    </group>
  )
}

export default SoniaChaser
