import { useCallback, useEffect, useRef, useState } from 'react'
import { IS_FROZEN, setTimer, clearTimer, setTimerInterval, clearTimerInterval } from '../testMode'
import { playVoiceRecording, playPlingSound, playGrowlSound } from '../utils/sounds'
import { getTranslation } from '../translations'
import { SELMA_LINE_KEYS, SELMA_MAX_MISTAKES, selmaTiming, selmaMarkerPos, selmaFieldStart, selmaInField } from '../levels/selmaLayout'

const TICK_MS = 16
const FEEDBACK_MS = 450
const CAPTION_MS = 2500

// App's music effect calls stopVoiceRecordings() in the commit that mounts this component (level start); a clip started
// before that would be paused, so the intro starts a moment later.
const INTRO_DELAY_MS = 300

/**
 * Timing moment of the Selma level (DOM overlay): a marker sweeps across a bar with a green field. E, Space or a tap on the
 * button reports onStepResult(true) when the marker is in the field, otherwise onStepResult(false). Also plays Selma's voice
 * and hit / miss sounds on the state changes and shows the clip text as a caption.
 *
 * The marker is driven by setTimerInterval with the elapsed time of the current moment, so it follows the frozen test clock
 * (a fixed step per tick); the bar exposes data-marker / data-field-start / data-field-end / data-in-field for the e2e tests.
 *
 * @param {object} props
 * @param {object} props.gameState  selmaPhase, selmaNail, selmaStep, selmaMistakes
 * @param {string|null} props.language
 * @param {(hit: boolean) => void} props.onStepResult
 */
function SelmaTiming({ gameState, language, onStepResult }) {
  const t = (key) => getTranslation(language || 'en', key)
  const { selmaPhase: phase, selmaNail: nail, selmaStep: step, selmaMistakes: mistakes } = gameState
  const { markerSpeed, fieldWidth } = selmaTiming(nail)
  const fieldStart = selmaFieldStart(nail, step, mistakes, fieldWidth)
  const momentKey = `${nail}-${step}-${mistakes}`
  const active = phase === 'nails'

  const [pos, setPos] = useState(0)
  const [feedback, setFeedback] = useState(null) // { hit, n } of the latest press, for the blink / shake
  const [caption, setCaption] = useState(null)
  const posRef = useRef(0)
  const pressedRef = useRef(false) // one press per moment: cleared when the next moment starts
  const feedbackTimerRef = useRef(null)
  const captionTimerRef = useRef(null)
  const voiceTimerRef = useRef(null)
  const languageRef = useRef(language)
  languageRef.current = language
  const roundRef = useRef({})
  roundRef.current = { active, fieldStart, fieldWidth, mistakes, onStepResult }

  // The marker of the current moment: starts at 0 on every new moment (new step, or the same one again after a miss).
  useEffect(() => {
    pressedRef.current = false
    posRef.current = 0
    setPos(0)
    if (!active) return undefined
    let elapsed = 0
    let last = performance.now()
    const id = setTimerInterval(() => {
      const now = performance.now()
      elapsed += IS_FROZEN ? TICK_MS : now - last
      last = now
      posRef.current = selmaMarkerPos(elapsed, markerSpeed)
      setPos(posRef.current)
    }, TICK_MS)
    return () => clearTimerInterval(id)
  }, [active, momentKey, markerSpeed])

  const say = useCallback((action, delayMs = 0) => {
    const play = () => {
      try { playVoiceRecording('Selma', action, languageRef.current || 'en') } catch (e) { /* audio blocked: the caption still shows */ }
    }
    if (delayMs > 0) {
      clearTimer(voiceTimerRef.current)
      voiceTimerRef.current = setTimer(play, delayMs)
    } else {
      play()
    }
    setCaption(action)
    clearTimer(captionTimerRef.current)
    captionTimerRef.current = setTimer(() => setCaption(null), CAPTION_MS)
  }, [])

  // Selma's lines follow the state: intro, the 1st / 2nd mistake, lost, won.
  const prevRef = useRef({ phase, mistakes })
  useEffect(() => {
    const prev = prevRef.current
    prevRef.current = { phase, mistakes }
    if (phase !== prev.phase) {
      if (phase === 'intro') say('intro', INTRO_DELAY_MS)
      else if (phase === 'lost') say('lose')
      else if (phase === 'won') say('win')
    } else if (phase === 'nails' && mistakes > prev.mistakes && mistakes <= 2) {
      say(mistakes === 1 ? 'fail1' : 'fail2')
    }
  }, [phase, mistakes, say])
  useEffect(() => { if (phase === 'intro') say('intro', INTRO_DELAY_MS) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { clearTimer(feedbackTimerRef.current); clearTimer(captionTimerRef.current); clearTimer(voiceTimerRef.current) }, [])

  const press = useCallback(() => {
    const { active: isActive, fieldStart: start, fieldWidth: width, mistakes: made, onStepResult: report } = roundRef.current
    if (!isActive || pressedRef.current) return
    pressedRef.current = true
    const hit = selmaInField(posRef.current, start, width)
    // The 3rd mistake loses the level: the 'lose' clip brings its own growl.
    const losing = !hit && made + 1 >= SELMA_MAX_MISTAKES
    try { if (hit) playPlingSound(); else if (!losing) playGrowlSound() } catch (e) { /* audio blocked: the visual feedback still shows */ }
    setFeedback((f) => ({ hit, n: (f?.n ?? 0) + 1 }))
    clearTimer(feedbackTimerRef.current)
    feedbackTimerRef.current = setTimer(() => setFeedback(null), FEEDBACK_MS)
    report(hit)
  }, [])

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.repeat || !roundRef.current.active || !(e.code === 'KeyE' || e.code === 'Space')) return
      e.preventDefault()
      press()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [press])

  const inField = selmaInField(pos, fieldStart, fieldWidth)
  return (
    <div className="selma-overlay">
      {caption && <div className="selma-caption" data-testid="selma-caption" data-line={caption}>{t(SELMA_LINE_KEYS[caption])}</div>}
      {active && (
        <div
          className="selma-timing"
          key={feedback && !feedback.hit ? `miss-${feedback.n}` : 'timing'}
          data-miss={feedback && !feedback.hit ? '' : undefined}
        >
          <div className="selma-hint">{t('selmaHint')}</div>
          <div
            className={`selma-bar ${feedback?.hit ? 'selma-bar-hit' : ''}`}
            key={feedback?.hit ? `hit-${feedback.n}` : 'bar'}
            data-testid="selma-bar"
            data-marker={pos.toFixed(3)}
            data-field-start={fieldStart.toFixed(3)}
            data-field-end={(fieldStart + fieldWidth).toFixed(3)}
            data-in-field={inField}
          >
            <div className="selma-field" style={{ left: `${fieldStart * 100}%`, width: `${fieldWidth * 100}%` }} />
            <div className="selma-marker" style={{ left: `${pos * 100}%` }} />
          </div>
          {feedback && <div className={`selma-feedback ${feedback.hit ? 'hit' : 'miss'}`} data-testid="selma-feedback">{t(feedback.hit ? 'selmaHit' : 'selmaMiss')}</div>}
          <button
            type="button"
            className="restart-btn selma-tap"
            data-testid="selma-tap"
            // The document-level touch handlers of MobileControls treat any touch as joystick / camera input.
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onPointerDown={(e) => { e.preventDefault(); press() }}
          >
            {t('selmaTapButton')}
          </button>
        </div>
      )}
    </div>
  )
}

export default SelmaTiming
