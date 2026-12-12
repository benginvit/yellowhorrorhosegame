import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { setTimer, clearTimer } from '../testMode'
import { onSoundEvent, playVoiceRecording, playWhooshSound, playThudSound, playDoorRattleSound, playSoniaIntroSounds } from '../utils/sounds'

// Sonia says "Fick dig!" at most this often (ms), however many times she hits.
const CAUGHT_LINE_GAP_MS = 3000
// The laugh comes a little after the rattle.
const LAUGH_DELAY_MS = 350

// Audio failures (autoplay blocked, no AudioContext) must never break the game: the texts still show.
const safely = (fn) => { try { fn() } catch (e) { console.warn('Sonia sound failed', e) } }

/**
 * Renders nothing. The sounds of the Sonia level that follow the scene (inside the Canvas):
 *  - intro: her voice line, then a whoosh and a thud for the intro volt (once per level start),
 *  - chase: a whoosh when a flip or screw starts (higher for screws, twice for the double screw), a thud when she lands,
 *    "Fick dig!" when she hits,
 *  - wrong door ('soniaWrongDoor' on the sound bus): the door rattles and Sonia laughs,
 *  - won: her "success" line.
 * Game over is handled by App (the Canvas is gone by then); stopAllSounds stops everything on game over and level change.
 *
 * @param {object} props
 * @param {{ current: object|null }} props.motion  Sonia's motion ref, written by SoniaChaser every frame
 * @param {string|null} props.phase  soniaPhase
 * @param {string|null} props.language
 */
function SoniaSound({ motion, phase, language }) {
  const lang = language || 'en'
  const langRef = useRef(lang)
  langRef.current = lang
  const introPlayed = useRef(false)
  const last = useRef({ motion: null, jumps: 0 })
  const lastCaught = useRef(-Infinity)

  useEffect(() => {
    if (phase === 'intro' && !introPlayed.current) {
      introPlayed.current = true
      safely(() => playSoniaIntroSounds(langRef.current))
    }
    if (phase === 'won') safely(() => playVoiceRecording('Sonia', 'success', langRef.current))
  }, [phase])

  useEffect(() => {
    let laughTimer = null
    const unsubscribe = onSoundEvent((type) => {
      if (type !== 'soniaWrongDoor') return
      safely(playDoorRattleSound)
      clearTimer(laughTimer)
      laughTimer = setTimer(() => safely(() => playVoiceRecording('Sonia', 'laugh', langRef.current)), LAUGH_DELAY_MS)
    })
    return () => {
      unsubscribe()
      clearTimer(laughTimer)
    }
  }, [])

  useFrame(() => {
    const m = motion?.current
    if (!m || !m.active) return
    const prev = last.current
    if (m.motion === 'flip' && prev.motion !== 'flip') {
      safely(() => {
        playWhooshSound(m.trick === 'volt' ? 1 : 1.4)
        if (m.trick === 'dubbelskruv') setTimer(() => safely(() => playWhooshSound(1.6)), 220)
      })
    }
    if (m.motion === 'land' && prev.motion === 'flip') safely(playThudSound)
    if (m.hit) {
      const now = performance.now()
      if (now - lastCaught.current > CAUGHT_LINE_GAP_MS) {
        lastCaught.current = now
        safely(() => playVoiceRecording('Sonia', 'caught', langRef.current))
      }
    }
    prev.motion = m.motion
  })

  return null
}

export default SoniaSound
