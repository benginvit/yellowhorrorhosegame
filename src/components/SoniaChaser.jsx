import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { SONIA_START, SONIA_DAMAGE, soniaSpeedFactor } from '../levels/soniaLayout'
import { createSoniaChase, stepSoniaChase } from '../levels/soniaChase'
import { rand, isSoniaFrozen } from '../testMode'
import Sonia from './Sonia'

/**
 * Runs Sonia's chase cycle (levels/soniaChase.js) and carries her figure (Sonia.jsx): the group "sonia" gets her
 * position and yaw every frame, the figure animates itself from the same frame (the trick rotation is hers, so the
 * group itself never spins).
 *
 * Every frame during 'chase' the cycle is stepped with the frame's dt and the camera position; outside
 * 'chase' (intro, won) and while frozen (test builds, ?soniaFreeze=1) she stands still. A caught player gets
 * onCatchPlayer(SONIA_DAMAGE) (App.takeDamage: blood splatter, health, game over through the existing path).
 *
 * The frame's motion is written to `motion` (a ref from App; the contract for the UI / sound stage and the test API):
 *   { position: [x, y, z], yaw, motion: 'run'|'windup'|'flip'|'land', trick, t: 0..1, spin, speedFactor, jumps,
 *     hit (true on the frame she caught the player), active (the cycle was stepped this frame) }
 * and mirrored on the group "sonia" as userData.sonia (scene inspection). The frame callback runs before the
 * figure's (priority -1), so the figure always draws the current frame.
 *
 * @param {object} props
 * @param {{ current: { soniaPhase, wrongDoors } }} props.live  App state mirrored by Game.jsx (read every frame, never through props)
 * @param {{ current: object|null }} [props.motion]  written every frame, see above
 * @param {number} props.speed  the level's speed (levels[].speed, 2.4)
 * @param {(amount: number) => void} props.onCatchPlayer
 */
function SoniaChaser({ live, motion, speed, onCatchPlayer }) {
  const { camera } = useThree()
  const groupRef = useRef()
  const chase = useRef(createSoniaChase({ start: SONIA_START }))
  const frameRef = useRef(null)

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
    frameRef.current = frame
    if (motion) motion.current = frame
    const g = groupRef.current
    if (g) {
      g.position.set(s.position[0], s.position[1], s.position[2])
      g.rotation.set(0, s.yaw, 0)
      g.userData.sonia = frame
    }
  }, -1)

  return (
    <group ref={groupRef} name="sonia" position={SONIA_START}>
      <Sonia motion={frameRef} />
    </group>
  )
}

export default SoniaChaser
