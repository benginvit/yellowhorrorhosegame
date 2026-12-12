import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { nearestSoniaDoor } from '../levels/soniaLayout'

/**
 * Renders nothing. Reports which door is within DOOR_REACH of the camera (`onNear(index | null)`, only when it
 * changes, whatever the phase: App decides what the prompt says) and calls `onOpen()` on the E key. The
 * "Open" button in MobileControls calls the same App handler (soniaOpenNearDoor).
 */
function SoniaInteraction({ onNear, onOpen }) {
  const camera = useThree((s) => s.camera)
  const last = useRef(undefined)

  useFrame(() => {
    const near = nearestSoniaDoor(camera.position.x, camera.position.z)
    if (near !== last.current) {
      last.current = near
      onNear(near)
    }
  })

  useEffect(() => {
    const down = (e) => {
      if (e.code === 'KeyE' && !e.repeat) onOpen()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [onOpen])

  return null
}

export default SoniaInteraction
