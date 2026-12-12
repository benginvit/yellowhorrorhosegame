import { SONIA_DOORS, SONIA_CLUES, doorFacePose } from '../levels/soniaLayout'

// Chalk smudges around the handle: [dx, dy, rotation, length factor] in metres relative to the handle (x along the door).
const SMUDGES = [
  [-0.06, 0.05, 0.5, 1],
  [0.05, -0.04, -0.7, 0.8],
  [0.02, 0.09, 1.2, 0.6],
  [-0.09, -0.06, -0.2, 0.7],
  [0.1, 0.04, 0.9, 0.5],
  [-0.02, -0.1, 2.0, 0.6],
]

/**
 * Handles on all four doors, and the clues on the correct one: a strip of light under the door and white chalk
 * (magnesium) marks on the handle and the door around it. Sizes, colours and strengths: SONIA_CLUES in soniaLayout.js.
 * Scene names (the e2e tests read them): "sonia-handle-<i>" on every door, and only on the correct door
 * "sonia-clue-<i>" (userData { door }) containing "sonia-lightstrip-<i>" and "sonia-chalk-<i>".
 *
 * @param {object} props
 * @param {number} props.correctDoor  soniaCorrectDoor (0-3)
 */
function SoniaClues({ correctDoor }) {
  const { lightStrip, chalk, handle } = SONIA_CLUES
  return (
    <group name="sonia-clues">
      {SONIA_DOORS.map((door) => {
        const { position, yaw } = doorFacePose(door)
        const isCorrect = door.index === correctDoor
        // Local frame: +z out of the door towards the hall, +x to the right as seen from the hall.
        const hx = handle.offset * door.width
        const lightWidth = door.width * lightStrip.width
        return (
          <group key={door.index} position={position} rotation={[0, yaw, 0]}>
            <mesh name={`sonia-handle-${door.index}`} position={[hx, handle.height, 0.04]}>
              <boxGeometry args={[handle.length, 0.025, 0.05]} />
              <meshStandardMaterial color={handle.color} metalness={0.6} roughness={0.4} />
            </mesh>
            {isCorrect && (
              <group name={`sonia-clue-${door.index}`} userData={{ door: door.index }}>
                <group name={`sonia-lightstrip-${door.index}`}>
                  <mesh position={[0, lightStrip.gap / 2, 0.004]}>
                    <boxGeometry args={[lightWidth, lightStrip.gap, 0.01]} />
                    <meshBasicMaterial color={lightStrip.color} toneMapped={false} />
                  </mesh>
                  <mesh position={[0, 0.012, lightStrip.spill / 2]} rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[lightWidth, lightStrip.spill]} />
                    <meshBasicMaterial color={lightStrip.color} transparent opacity={lightStrip.spillOpacity} depthWrite={false} toneMapped={false} />
                  </mesh>
                  {lightStrip.lightIntensity > 0 && (
                    <pointLight position={[0, 0.1, 0.3]} color={lightStrip.color} intensity={lightStrip.lightIntensity} distance={lightStrip.lightDistance} />
                  )}
                </group>
                <group name={`sonia-chalk-${door.index}`} position={[hx, handle.height, 0]}>
                  {/* Dust on the handle itself. */}
                  <mesh position={[0, 0.013, 0.04]}>
                    <boxGeometry args={[handle.length * 0.7 * chalk.size, 0.006, 0.052]} />
                    <meshBasicMaterial color={chalk.color} transparent opacity={chalk.opacity} toneMapped={false} />
                  </mesh>
                  {SMUDGES.slice(0, chalk.marks).map(([dx, dy, rot, len], i) => (
                    <mesh key={i} position={[dx * chalk.size, dy * chalk.size, 0.002]} rotation={[0, 0, rot]}>
                      <planeGeometry args={[0.12 * len * chalk.size, 0.018 * chalk.size]} />
                      <meshBasicMaterial color={chalk.color} transparent opacity={chalk.opacity * 0.8} depthWrite={false} toneMapped={false} />
                    </mesh>
                  ))}
                </group>
              </group>
            )}
          </group>
        )
      })}
    </group>
  )
}

export default SoniaClues
