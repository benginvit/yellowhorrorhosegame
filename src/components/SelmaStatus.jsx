import { getTranslation } from '../translations'
import { SELMA_NAILS, SELMA_STEPS } from '../levels/selmaLayout'

const STEP_ICONS = { file: '✨', polish: '💅', dry: '💨' }
// Selma's anger by mistakes: calm -> red -> bright red (the 3rd mistake is 'lost').
const ANGER = [
  { face: '🙂', key: 'selmaAngerCalm' },
  { face: '😠', key: 'selmaAngerRed' },
  { face: '🤬', key: 'selmaAngerBlazing' },
]

/**
 * HUD items for the Selma level (inside .game-hud): the mission, the current step (File -> Polish -> Blow dry), the nail counter
 * and Selma's anger meter.
 *
 * @param {object} props
 * @param {object} props.gameState  selmaPhase, selmaNail, selmaStep, selmaMistakes
 * @param {string|null} props.language
 */
function SelmaStatus({ gameState, language }) {
  const t = (key) => getTranslation(language || 'en', key)
  const { selmaPhase, selmaNail, selmaStep, selmaMistakes } = gameState
  const anger = Math.min(ANGER.length - 1, selmaMistakes)
  return (
    <>
      {selmaPhase === 'intro' && <div className="hud-item low-health" data-testid="selma-mission">{t('selmaMission')}</div>}
      {selmaPhase === 'nails' && (
        <>
          <div className="hud-item" data-testid="selma-nail">{t('selmaNail')} {selmaNail + 1}/{SELMA_NAILS}</div>
          <div className="hud-item selma-steps" data-testid="selma-steps">
            {SELMA_STEPS.map((step) => (
              <span key={step} className="selma-step" data-step={step} data-current={step === selmaStep}>
                {STEP_ICONS[step]} {t(`selmaStep_${step}`)}
              </span>
            ))}
          </div>
        </>
      )}
      {(selmaPhase === 'intro' || selmaPhase === 'nails') && (
        <div className={`hud-item selma-anger selma-anger-${anger}`} data-testid="selma-anger" data-anger={anger} title={t(ANGER[anger].key)}>
          <span className="selma-anger-face">{ANGER[anger].face}</span> {t('selmaAnger')}: {t(ANGER[anger].key)}
        </div>
      )}
    </>
  )
}

export default SelmaStatus
