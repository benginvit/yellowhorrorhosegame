import { getTranslation } from '../translations'
import { SONIA_DOORS } from '../levels/soniaLayout'

/**
 * HUD items for the Sonia level (inside .game-hud), stage 1 placeholder texts: the mission, health, the doors tried
 * and the door prompt ("Open" with E, or "locked, already tried"). Stage 2 (UI + sound) restyles this; the test ids
 * and data attributes are the contract the e2e tests read:
 *   sonia-mission (intro), sonia-doors [data-tried="1,3"], sonia-door-prompt [data-door=i data-tried], sonia-won.
 *
 * @param {object} props
 * @param {object} props.gameState  soniaPhase, soniaCorrectDoor, soniaTriedDoors, soniaNearDoor, health
 * @param {string|null} props.language
 */
function SoniaStatus({ gameState, language }) {
  const t = (key) => getTranslation(language || 'en', key)
  const { soniaPhase, soniaTriedDoors, soniaNearDoor, health } = gameState
  const nearTried = soniaNearDoor !== null && soniaTriedDoors.includes(soniaNearDoor)
  return (
    <>
      {soniaPhase === 'intro' && <div className="hud-item low-health" data-testid="sonia-mission">{t('soniaMission')}</div>}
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
      {soniaPhase === 'won' && <div className="hud-item has-key" data-testid="sonia-won">{t('soniaRightDoor')}</div>}
    </>
  )
}

export default SoniaStatus
