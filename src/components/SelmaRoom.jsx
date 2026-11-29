import { SELMA_ROOM, SELMA_TABLE, SELMA_SEAT_POS } from '../levels/selmaLayout'

// Placeholder for Selma's room (stage 2 replaces it with the real environment): floor, ceiling,
// four walls, the table her hand lies on and her chair. Sizes and positions come from selmaLayout.js.
const HEIGHT = 3
const { minX, maxX, minZ, maxZ } = SELMA_ROOM
const W = maxX - minX
const D = maxZ - minZ
const cx = (minX + maxX) / 2
const cz = (minZ + maxZ) / 2

function SelmaRoom() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0, cz]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#8a6a8a" />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[cx, HEIGHT, cz]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#cfc8d8" />
      </mesh>
      {[[cx, minZ, W, 0.2], [cx, maxZ, W, 0.2], [minX, cz, 0.2, D], [maxX, cz, 0.2, D]].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, HEIGHT / 2, z]} receiveShadow>
          <boxGeometry args={[w, HEIGHT, d]} />
          <meshStandardMaterial color="#d9a6c2" />
        </mesh>
      ))}
      <mesh position={[SELMA_TABLE.position[0], 0.375, SELMA_TABLE.position[2]]} castShadow receiveShadow>
        <boxGeometry args={[SELMA_TABLE.w, 0.75, SELMA_TABLE.d]} />
        <meshStandardMaterial color="#8b5a2b" />
      </mesh>
      <mesh position={[SELMA_SEAT_POS[0], 0.25, SELMA_SEAT_POS[2]]} castShadow>
        <boxGeometry args={[0.6, 0.5, 0.6]} />
        <meshStandardMaterial color="#5a3b1e" />
      </mesh>
    </group>
  )
}

export default SelmaRoom
