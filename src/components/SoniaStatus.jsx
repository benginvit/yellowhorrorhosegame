import { useEffect, useState } from 'react'
import { getTranslation } from '../translations'
import { SONIA_DOORS, SONIA_LOCKED_MS, SONIA_SHAKE_MS } from '../levels/soniaLayout'
import { setTimer, clearTimer } from '../testMode'

/**
 * HUD items for the Sonia level (inside .game-hud): the intro text, health, the doors tried, the door prompt ("Open"
 * with E, or "locked, already tried"), the "Locked!" flash and the screen shake after a wrong door, and a hint about
 * the clues once one door has failed. The test ids and data attributes are what the e2e tests read:
 *   sonia-mission (intro), sonia-doors [data-tried="1,3"], sonia-door-prompt [data-door=i data-tried], sonia-locked
 *   [data-door], sonia-hint, sonia-won.
 *
 * @param {object} props
 * @param {object} props.gameState  soniaPhase, soniaCorrectDoor, soniaTriedDoors, soniaNearDoor, health
 * @param {string|null} props.language
 */
function SoniaStatus({ gameState, language }) {
  const t = (key) => getTranslation(language || 'en', key)
  const { soniaPhase, soniaTriedDoors, soniaNearDoor, soniaWrongDoor, health } = gameState
  const [locked, setLocked] = useState(null) // the wrong-door attempt shown as "Locked!" (a soniaWrongDoor object)

  // Every wrong attempt (soniaWrongDoor.n changes): "Locked!" for a moment and a short shake of the screen.
  useEffect(() => {
    if (!soniaWrongDoor) {
      setLocked(null)
      return undefined
    }
    setLocked(soniaWrongDoor)
    document.body.classList.add('sonia-shake')
    const shakeTimer = setTimer(() => document.body.classList.remove('sonia-shake'), SONIA_SHAKE_MS)
    const lockedTimer = setTimer(() => setLocked(null), SONIA_LOCKED_MS)
    return () => {
      clearTimer(shakeTimer)
      clearTimer(lockedTimer)
      document.body.classList.remove('sonia-shake')
    }
  }, [soniaWrongDoor])

  const nearTried = soniaNearDoor !== null && soniaTriedDoors.includes(soniaNearDoor)
  return (
    <>
      {soniaPhase === 'intro' && <div className="hud-item low-health sonia-mission" data-testid="sonia-mission">{t('soniaMission')}</div>}
      {soniaPhase === 'chase' && locked && (
        <div className="sonia-locked" role="status" data-testid="sonia-locked" data-door={locked.index} data-repeat={locked.repeat}>
          {t('soniaLocked')}
        </div>
      )}
      {(soniaPhase === 'intro' || soniaPhase === 'chase') && (
        <div className={`hud-item ${health <= 30 ? 'low-health' : ''}`} data-testid="sonia-health">
          {t('health')}: {Math.round(health)}%
        </div>
      )}
      {soniaPhase === 'chase' && (
        <div className="hud-item sonia-doors" data-testid="sonia-doors" data-tried={soniaTriedDoors.join(',')}>
          {t('soniaTriedDoors')}: {soniaTriedDoors.length}/{SONIA_DOORS.length}
          <span className="sonia-door-marks">
            {SONIA_DOORS.map((door) => (
              <span key={door.index} className="sonia-door-mark" data-door={door.index} data-tried={soniaTriedDoors.includes(door.index)}>
                {soniaTriedDoors.includes(door.index) ? '🔒' : '🚪'}
              </span>
            ))}
          </span>
        </div>
      )}
      {soniaPhase === 'chase' && soniaNearDoor !== null && (
        <div className={`hud-item ${nearTried ? 'low-health' : 'has-key'}`} data-testid="sonia-door-prompt" data-door={soniaNearDoor} data-tried={nearTried}>
          {nearTried ? t('soniaDoorTried') : t('soniaOpenHint')}
        </div>
      )}
      {soniaPhase === 'chase' && soniaTriedDoors.length > 0 && (
        <div className="hud-item sonia-hint" data-testid="sonia-hint">{t('soniaHintClues')}</div>
      )}
      {soniaPhase === 'won' && <div className="hud-item has-key" data-testid="sonia-won">{t('soniaRightDoor')}</div>}
    </>
  )
}

export default SoniaStatus
