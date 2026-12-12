import { useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import Game from './components/Game'
import { IKEA_ORDER_SECONDS, CORRECT_DRINK, IKEA_DRINK_ASK_MS, IKEA_WRONG_DRINK_MS, validInteractTarget } from './levels/ikeaLayout'
import { SELMA_INTRO_MS, SELMA_EAT_MS, SELMA_WON_MS, SELMA_STEPS, applySelmaStepResult } from './levels/selmaLayout'
import { SONIA_INTRO_MS, SONIA_WON_MS, applySoniaDoor } from './levels/soniaLayout'
import { getStartOverrides, registerSelmaProbe, registerSoniaProbe, newSoniaDoor, setTimer, clearTimer, setTimerInterval, clearTimerInterval } from './testMode'
import UI from './components/UI'
import { getTranslation } from './translations'
import Jumpscare from './components/Jumpscare'
import BloodSplatter from './components/BloodSplatter'
import MobileControls from './components/MobileControls'
import { createHorrorMusic, stopAllSounds, initAudio, fadeOutMusic, playVoiceRecording, playJumpscareSound, stopVoiceRecordings, stopSnoring, preloadAudioFiles, playGunshotSound, playMachineGunSound, playScreamSound, emitSoundEvent } from './utils/sounds'

const IKEA_INTRO_MS = 8000
const IKEA_WON_MS = 4000
const IKEA_SEAT_FALLBACK_MS = 4000 // Rasmus counts as seated after this long even if his walk never reports it
const RASMUS_LINE_MS = 3000 // how long the caption stays up
const IKEA_TICK_MS = 250 // ikeaTimeLeft is counted down in quarter seconds (exact in binary)

const INITIAL_STATE = {
  isPlaying: false,
  currentLevel: 1,
  hasKey: false,
  health: 100,
  gameOver: false,
  victory: false,
  isInsideHouse: false,
  isHiding: false, // lying under Astrid's bed (toggled with F / the button, never just by standing near)
  bedNear: false, // within reach of the bed's foot end (BedInteraction)
  astridAwake: false,
  hideTimer: 15,
  levelComplete: false,
  classroomIntroPhase: null, // null | 'seated' | 'shots' | 'panic' | 'active'
  ikeaPhase: null, // null | 'intro' | 'ordering' | 'serve' | 'drink' | 'deliverDrink' | 'won' | 'lost'
  ikeaTimeLeft: IKEA_ORDER_SECONDS,
  ikeaLookingBack: false, // the player looks back at Rasmus (order paused, countdown continues)
  ikeaCarrying: null, // null | 'tray' | 'drink'
  ikeaRasmusSeated: false,
  ikeaDrinkChoice: null, // null | drink id (DRINKS in ikeaLayout.js)
  ikeaLoseReason: null, // null | 'timeout' | 'wrongDrink'
  ikeaNearTarget: null, // null | 'tray' | 'table' | 'drinkStation': closest interactable within reach, whatever the state
  ikeaDrinkAsked: false, // Rasmus has said "Lingondryck" (set with the voice clip)
  ikeaMenuOpen: false, // the drink menu at the drink station
  selmaPhase: null, // null | 'intro' | 'nails' | 'won' | 'lost' (level 5, see levels/selmaLayout.js)
  selmaNail: 0, // 0-4: the nail being fixed
  selmaStep: SELMA_STEPS[0], // 'file' | 'polish' | 'dry'
  selmaMistakes: 0, // 0-3: Selma gets redder with every one, the 3rd is 'lost'
  soniaPhase: null, // null | 'intro' | 'chase' | 'won' (level 6, see levels/soniaLayout.js); game over goes through health
  soniaCorrectDoor: 0, // 0-3: drawn at every level start and restart (newSoniaDoor)
  soniaTriedDoors: [], // indices of the wrong doors tried, in order; each one makes Sonia faster (soniaSpeedFactor)
  soniaNearDoor: null, // null | 0-3: the door within DOOR_REACH of the player (SoniaInteraction), whatever the phase
  soniaWrongDoor: null // null | { index, repeat, n }: the latest wrong attempt (n counts up, so every attempt is a new object); UI / sound hook on it
}

function App() {
  const [language, setLanguage] = useState(null)
  const [mobileMovement, setMobileMovement] = useState({ x: 0, y: 0 })
  const [mobileRotation, setMobileRotation] = useState({ x: 0, y: 0 })
  const [gameState, setGameState] = useState(INITIAL_STATE)
  // What the player can use right now (ikeaNearTarget checked against the phase / carrying / seated). Exposed to UI and Game.
  const ikeaInteractTarget = validInteractTarget(gameState.ikeaNearTarget, gameState)
  // The bed prompt / button: bedNear is only ever set by BedInteraction, which exists only inside Astrid's house.
  const bedInteract = gameState.bedNear
  // The door prompt / "Open" button of the Sonia level: a door in reach during the chase.
  const soniaDoorInteract = gameState.soniaPhase === 'chase' && gameState.soniaNearDoor !== null
  const viewState = { ...gameState, ikeaInteractTarget }
  // Read by timers, so a language change does not restart the IKEA phase effect (and replay its clip).
  const languageRef = useRef(language)
  languageRef.current = language

  const [showJumpscare, setShowJumpscare] = useState(false)
  const [showBloodSplatter, setShowBloodSplatter] = useState(false)
  const [showAstridJumpscare, setShowAstridJumpscare] = useState(false)
  const [showGomEr, setShowGomEr] = useState(false)
  const [showGunshotFlash, setShowGunshotFlash] = useState(false)
  const [showGunshotShake, setShowGunshotShake] = useState(false)

  // Caption for Rasmus' clips ('kottbullar' | 'lingondryck' | null), so it also works with the sound off.
  const [rasmusLine, setRasmusLine] = useState(null)
  const rasmusLineTimerRef = useRef(null)
  const sayRasmus = useCallback((action) => {
    playVoiceRecording('Rasmus', action, languageRef.current)
    setRasmusLine(action)
    clearTimer(rasmusLineTimerRef.current)
    rasmusLineTimerRef.current = setTimer(() => setRasmusLine(null), RASMUS_LINE_MS)
  }, [])
  useEffect(() => () => clearTimer(rasmusLineTimerRef.current), [])
  useEffect(() => {
    if (!gameState.isPlaying) { clearTimer(rasmusLineTimerRef.current); setRasmusLine(null) }
  }, [gameState.isPlaying])
  useEffect(() => {
    if (gameState.ikeaPhase !== 'drink' && gameState.ikeaPhase !== 'ordering') { clearTimer(rasmusLineTimerRef.current); setRasmusLine(null) }
  }, [gameState.ikeaPhase])

  const introTimersRef = useRef([])
  const introStartedRef = useRef(false)

  const levels = [
    { name: 'Molltas', description: 'White Cat', speed: 2.0 },
    { name: 'Astrid', description: '13 years old', speed: 1.8 },
    { name: 'Kerstin', description: '13 years old', speed: 2.3 },
    { name: 'Rasmus', description: 'Hungry, with a knife', speed: 0 },
    { name: 'Selma', description: '11 years old', speed: 2.0 },
    { name: 'Sonia', description: 'Gymnast, flips after you', speed: 2.4 },
    { name: 'Maria', description: '46 years old', speed: 2.6 },
    { name: 'Pappa', description: '48 years old', speed: 3.0 }
  ]

  // Start horror music when playing, level changes, or Astrid wakes up
  useEffect(() => {
    stopVoiceRecordings()

    let stopMusic
    if (gameState.isPlaying) {
      stopMusic = createHorrorMusic(gameState.currentLevel, gameState.astridAwake)
    }
    return () => {
      if (stopMusic) stopMusic()
      if (!gameState.isPlaying) stopAllSounds()
    }
  }, [gameState.isPlaying, gameState.currentLevel, gameState.astridAwake])

  // Fade out music when level complete
  useEffect(() => {
    if (gameState.levelComplete) {
      fadeOutMusic()
    }
  }, [gameState.levelComplete])

  // Classroom intro sequence for Kerstin level — runs ONCE when level starts
  useEffect(() => {
    const currentLevelData = levels[gameState.currentLevel - 1]
    if (!gameState.isPlaying || currentLevelData?.name !== 'Kerstin') {
      introStartedRef.current = false
      return
    }
    if (introStartedRef.current) return
    introStartedRef.current = true

    introTimersRef.current.forEach(t => clearTimer(t))
    introTimersRef.current = []

    const t1 = setTimer(() => {
      playGunshotSound()
      setShowGunshotFlash(true)
      setShowGunshotShake(true)
      introTimersRef.current.push(
        setTimer(() => setShowGunshotFlash(false), 300),
        setTimer(() => setShowGunshotShake(false), 1800),
      )
      setGameState(prev => ({ ...prev, classroomIntroPhase: 'shots' }))
    }, 7000)

    const t2 = setTimer(() => {
      playMachineGunSound()
      playScreamSound()
    }, 8500)

    const t3 = setTimer(() => {
      setGameState(prev => ({ ...prev, classroomIntroPhase: 'panic' }))
      setShowGomEr(true)
    }, 9000)

    const t4 = setTimer(() => {
      setShowGomEr(false)
      setGameState(prev => ({ ...prev, classroomIntroPhase: 'active' }))
    }, 12500)

    introTimersRef.current = [t1, t2, t3, t4]

    return () => {
      introTimersRef.current.forEach(t => clearTimer(t))
      setShowGunshotFlash(false)
      setShowGunshotShake(false)
      introStartedRef.current = false
    }
  }, [gameState.isPlaying, gameState.currentLevel])

  // IKEA level phases: intro -> ordering (countdown) -> won | lost. Every timer is
  // cleaned up by the effect cleanup when the phase, level or play state changes.
  useEffect(() => {
    if (!gameState.isPlaying) return undefined
    const phase = gameState.ikeaPhase

    if (phase === 'intro') {
      const t = setTimer(() => {
        setGameState(prev => (prev.ikeaPhase === 'intro' ? { ...prev, ikeaPhase: 'ordering' } : prev))
      }, IKEA_INTRO_MS)
      return () => clearTimer(t)
    }

    if (phase === 'ordering') {
      sayRasmus('kottbullar')
      const tick = setTimerInterval(() => {
        setGameState(prev => {
          if (prev.ikeaPhase !== 'ordering') return prev
          const left = Math.max(0, prev.ikeaTimeLeft - IKEA_TICK_MS / 1000)
          if (left > 0) return { ...prev, ikeaTimeLeft: left }
          return { ...prev, ikeaTimeLeft: 0, ikeaPhase: 'lost', ikeaLoseReason: 'timeout', health: 0, gameOver: true, isPlaying: false }
        })
      }, IKEA_TICK_MS)
      return () => clearTimerInterval(tick)
    }

    if (phase === 'serve') {
      // Rasmus reports he has sat down; the timer makes the flow deterministic even if he never does.
      const t = setTimer(() => {
        setGameState(prev => (prev.ikeaPhase === 'serve' && !prev.ikeaRasmusSeated ? { ...prev, ikeaRasmusSeated: true } : prev))
      }, IKEA_SEAT_FALLBACK_MS)
      return () => clearTimer(t)
    }

    if (phase === 'drink') {
      const t = setTimer(() => {
        sayRasmus('lingondryck')
        setGameState(prev => (prev.ikeaPhase === 'drink' ? { ...prev, ikeaDrinkAsked: true } : prev))
      }, IKEA_DRINK_ASK_MS)
      return () => clearTimer(t)
    }

    if (phase === 'lost' && gameState.ikeaLoseReason === 'wrongDrink') {
      // Rasmus runs at the player first; then the usual jumpscare and game over.
      const t = setTimer(() => {
        setGameState(prev => (prev.ikeaPhase === 'lost' ? { ...prev, health: 0, gameOver: true, isPlaying: false } : prev))
      }, IKEA_WRONG_DRINK_MS)
      return () => clearTimer(t)
    }

    if (phase === 'won') {
      const t = setTimer(() => {
        setGameState(prev => (prev.ikeaPhase === 'won' ? { ...prev, levelComplete: true } : prev))
      }, IKEA_WON_MS)
      return () => clearTimer(t)
    }

    return undefined
  }, [gameState.isPlaying, gameState.ikeaPhase, gameState.ikeaLoseReason, sayRasmus])

  // Selma level phases: intro -> nails (stage 2 reports every timing moment through selmaStepResult) -> won | lost.
  useEffect(() => {
    if (!gameState.isPlaying) return undefined
    const phase = gameState.selmaPhase

    if (phase === 'intro') {
      const t = setTimer(() => {
        setGameState(prev => (prev.selmaPhase === 'intro' ? { ...prev, selmaPhase: 'nails' } : prev))
      }, SELMA_INTRO_MS)
      return () => clearTimer(t)
    }

    if (phase === 'lost') {
      // Selma eats the player first; then the usual jumpscare and game over.
      const t = setTimer(() => {
        setGameState(prev => (prev.selmaPhase === 'lost' ? { ...prev, health: 0, gameOver: true, isPlaying: false } : prev))
      }, SELMA_EAT_MS)
      return () => clearTimer(t)
    }

    if (phase === 'won') {
      const t = setTimer(() => {
        setGameState(prev => (prev.selmaPhase === 'won' ? { ...prev, levelComplete: true } : prev))
      }, SELMA_WON_MS)
      return () => clearTimer(t)
    }

    return undefined
  }, [gameState.isPlaying, gameState.selmaPhase])

  // Sonia level phases: intro -> chase (doors through soniaTryDoor) -> won; game over comes through takeDamage (health 0).
  useEffect(() => {
    if (!gameState.isPlaying) return undefined
    const phase = gameState.soniaPhase

    if (phase === 'intro') {
      const t = setTimer(() => {
        setGameState(prev => (prev.soniaPhase === 'intro' ? { ...prev, soniaPhase: 'chase' } : prev))
      }, SONIA_INTRO_MS)
      return () => clearTimer(t)
    }

    if (phase === 'won') {
      const t = setTimer(() => {
        setGameState(prev => (prev.soniaPhase === 'won' ? { ...prev, levelComplete: true } : prev))
      }, SONIA_WON_MS)
      return () => clearTimer(t)
    }

    return undefined
  }, [gameState.isPlaying, gameState.soniaPhase])

  // Second "Köttbullar..." at 50 % progress
  useEffect(() => {
    if (gameState.ikeaPhase === 'ordering' && gameState.ikeaTimeLeft === IKEA_ORDER_SECONDS / 2) {
      sayRasmus('kottbullar')
    }
  }, [gameState.ikeaPhase, gameState.ikeaTimeLeft, sayRasmus])

  // Rasmus reached the player (or got the wrong drink): existing jumpscare / game over path
  useEffect(() => {
    if ((gameState.ikeaPhase === 'lost' || gameState.selmaPhase === 'lost') && gameState.gameOver) {
      setShowJumpscare(true) // Jumpscare plays the sound and emits the 'jumpscare' event
    }
  }, [gameState.ikeaPhase, gameState.selmaPhase, gameState.gameOver])

  // Sonia caught the player for the last time: her "failed" line, a moment after stopAllSounds has cleared the level's sounds.
  useEffect(() => {
    if (!gameState.gameOver || levels[gameState.currentLevel - 1]?.name !== 'Sonia') return undefined
    const timer = setTimer(() => {
      try { playVoiceRecording('Sonia', 'failed', languageRef.current) } catch (e) { /* audio blocked: nothing to play */ }
    }, 150)
    return () => clearTimer(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState.gameOver, gameState.currentLevel])

  // `level` comes from the staging level buttons (UI.jsx); without it the URL's
  // ?level=N applies (test / level-select builds) or the game starts on level 1.
  const startGame = (level) => {
    initAudio()
    if (language) preloadAudioFiles(language)

    setGameState({
      ...INITIAL_STATE,
      ...getStartOverrides(levels, level),
      isPlaying: true,
    })
  }

  const restartGame = () => {
    stopAllSounds()
    introTimersRef.current.forEach(t => clearTimer(t))
    setShowGomEr(false)
    setShowGunshotFlash(false)
    setShowGunshotShake(false)
    setGameState(INITIAL_STATE)
  }

  const getNextLevelState = (prev) => {
    const nextLevel = prev.currentLevel + 1
    const nextLevelData = levels[nextLevel - 1]
    const isKerstinNext = nextLevelData?.name === 'Kerstin'
    const isRasmusNext = nextLevelData?.name === 'Rasmus'
    const isSelmaNext = nextLevelData?.name === 'Selma'
    const isSoniaNext = nextLevelData?.name === 'Sonia'

    return {
      ...prev,
      currentLevel: nextLevel,
      hasKey: false,
      health: 100,
      gameOver: false,
      isInsideHouse: false,
      isHiding: false,
      bedNear: false,
      astridAwake: false,
      hideTimer: 15,
      levelComplete: false,
      classroomIntroPhase: isKerstinNext ? 'seated' : null,
      ikeaPhase: isRasmusNext ? 'intro' : null,
      ikeaTimeLeft: IKEA_ORDER_SECONDS,
      ikeaLookingBack: false,
      ikeaCarrying: null,
      ikeaRasmusSeated: false,
      ikeaDrinkChoice: null,
      ikeaLoseReason: null,
      ikeaNearTarget: null,
      ikeaDrinkAsked: false,
      ikeaMenuOpen: false,
      selmaPhase: isSelmaNext ? 'intro' : null,
      selmaNail: 0,
      selmaStep: SELMA_STEPS[0],
      selmaMistakes: 0,
      soniaPhase: isSoniaNext ? 'intro' : null,
      soniaCorrectDoor: isSoniaNext ? newSoniaDoor() : 0,
      soniaTriedDoors: [],
      soniaNearDoor: null,
      soniaWrongDoor: null
    }
  }

  const nextLevel = () => {
    if (gameState.currentLevel < levels.length) {
      setGameState(prev => getNextLevelState(prev))
    } else {
      setGameState(prev => ({ ...prev, victory: true, isPlaying: false }))
    }
  }

  const completeIkeaOrder = useCallback(() => {
    setGameState(prev => (prev.ikeaPhase === 'ordering' ? { ...prev, ikeaPhase: 'serve', ikeaLookingBack: false } : prev))
  }, [])

  const ikeaRasmusSeated = useCallback(() => {
    setGameState(prev => (prev.ikeaPhase === 'serve' && !prev.ikeaRasmusSeated ? { ...prev, ikeaRasmusSeated: true } : prev))
  }, [])

  // The closest interactable changed (reported by IkeaInteraction). Walking away from the drink station closes its menu.
  const setIkeaNear = useCallback((near) => {
    setGameState(prev => {
      if (prev.ikeaNearTarget === near) return prev
      return { ...prev, ikeaNearTarget: near, ikeaMenuOpen: near === 'drinkStation' && prev.ikeaMenuOpen }
    })
  }, [])

  // F / "Use": act on the target in reach. Serving needs Rasmus seated (validInteractTarget).
  const ikeaInteract = useCallback(() => {
    setGameState(prev => {
      const { ikeaPhase } = prev
      const target = validInteractTarget(prev.ikeaNearTarget, prev)
      if (target === 'tray') return { ...prev, ikeaCarrying: 'tray' }
      if (target === 'table' && ikeaPhase === 'serve') return { ...prev, ikeaPhase: 'drink', ikeaCarrying: null }
      if (target === 'table' && ikeaPhase === 'deliverDrink') return { ...prev, ikeaPhase: 'won', ikeaCarrying: null }
      if (target === 'drinkStation') return { ...prev, ikeaMenuOpen: true }
      return prev
    })
  }, [])

  const ikeaChooseDrink = useCallback((id) => {
    setGameState(prev => {
      if (prev.ikeaPhase !== 'drink') return prev
      const chosen = { ...prev, ikeaDrinkChoice: id, ikeaMenuOpen: false }
      if (id === CORRECT_DRINK) return { ...chosen, ikeaPhase: 'deliverDrink', ikeaCarrying: 'drink' }
      return { ...chosen, ikeaPhase: 'lost', ikeaLoseReason: 'wrongDrink' }
    })
  }, [])

  const setIkeaLookingBack = useCallback((looking) => {
    setGameState(prev => (prev.ikeaPhase === 'ordering' ? { ...prev, ikeaLookingBack: looking } : prev))
  }, [])

  // The result of one timing moment (hit = the marker was in the green field). See applySelmaStepResult.
  const selmaStepResult = useCallback((hit) => {
    setGameState(prev => {
      return applySelmaStepResult(prev, hit)
    })
  }, [])

  // The latest committed game state, for handlers that read it outside a render (soniaTryDoor, the test probes).
  const gameStateRef = useRef(gameState)
  useLayoutEffect(() => { gameStateRef.current = gameState })

  // Sonia level: the door within reach changed (reported by SoniaInteraction every frame it changes).
  const setSoniaNear = useCallback((near) => {
    setGameState(prev => (prev.soniaNearDoor === near ? prev : { ...prev, soniaNearDoor: near }))
  }, [])

  // Sonia level: try door `index` (applySoniaDoor). The right door gives 'won'; a wrong one is added to soniaTriedDoors,
  // makes Sonia faster and is reported through soniaWrongDoor (state) and the sound event 'soniaWrongDoor' (stage 2 hooks).
  const soniaTryDoor = useCallback((index) => {
    // The outcome for the event comes from the latest committed state (the updater below runs later, in React's render).
    const { result } = applySoniaDoor(gameStateRef.current, index)
    if (result === null) return
    setGameState(prev => {
      const { state, result: r } = applySoniaDoor(prev, index)
      if (r === 'wrong' || r === 'repeat') {
        return { ...state, soniaWrongDoor: { index, repeat: r === 'repeat', n: (prev.soniaWrongDoor?.n ?? 0) + 1 } }
      }
      return state
    })
    if (result === 'wrong' || result === 'repeat') emitSoundEvent('soniaWrongDoor')
  }, [])

  // E / the on-screen "Open" button: try the door in reach (nothing happens without one).
  const soniaOpenNearDoor = useCallback(() => {
    const near = gameStateRef.current.soniaNearDoor
    if (near !== null && near !== undefined) soniaTryDoor(near)
  }, [soniaTryDoor])

  // Sonia's last frame { position, yaw, motion, trick, t, spin, speedFactor, jumps, hit, active }, written by SoniaChaser every
  // frame (the contract for the stage 2 model and the test API, see SoniaChaser.jsx); null before her first frame.
  const soniaMotionRef = useRef(null)

  // Test builds: window.__YHH_TEST_MODE__.selma / .stepResult / .sonia / .tryDoor (no-op in other builds)
  useEffect(() => registerSelmaProbe(() => gameStateRef.current, selmaStepResult), [selmaStepResult])
  useEffect(() => registerSoniaProbe(() => gameStateRef.current, soniaTryDoor, () => soniaMotionRef.current), [soniaTryDoor])

  const hideJumpscare = useCallback(() => setShowJumpscare(false), [])

  const collectKey = useCallback(() => {
    setGameState(prev => ({ ...prev, hasKey: true }))
  }, [])

  const takeDamage = useCallback((amount) => {
    emitSoundEvent('hit') // light flicker; does not play any sound
    setShowBloodSplatter(true)
    setTimeout(() => setShowBloodSplatter(false), 2000)

    setGameState(prev => {
      const newHealth = Math.max(0, prev.health - amount)
      if (newHealth <= 0) {
        return { ...prev, health: 0, gameOver: true, isPlaying: false }
      }
      return { ...prev, health: newHealth }
    })
  }, [])

  const enterHouse = useCallback(() => {
    setGameState(prev => ({ ...prev, isInsideHouse: true }))
  }, [])

  const setBedNear = useCallback((near) => {
    setGameState(prev => (prev.bedNear === near ? prev : { ...prev, bedNear: near }))
  }, [])

  // F / the on-screen button: crawl in when within reach of the bed, crawl out when lying under it.
  const toggleHide = useCallback(() => {
    setGameState(prev => {
      if (prev.gameOver || prev.levelComplete) return prev
      if (prev.isHiding) return { ...prev, isHiding: false }
      return prev.bedNear ? { ...prev, isHiding: true } : prev
    })
  }, [])

  const wakeAstrid = useCallback(() => {
    stopVoiceRecordings()
    stopSnoring()

    setShowAstridJumpscare(true)
    playJumpscareSound()
    setTimer(() => setShowAstridJumpscare(false), 1500)
    setTimer(() => emitSoundEvent('astrid'), 1100) // particle puff once the overlay is nearly gone; no sound

    setTimer(() => {
      playVoiceRecording('Astrid', 'wake', language)
    }, 400)

    setGameState(prev => ({ ...prev, astridAwake: true }))
  }, [language])

  const updateHideTimer = useCallback((time) => {
    setGameState(prev => {
      if (prev.gameOver || prev.levelComplete || !prev.isInsideHouse) return prev

      if (time <= 0) {
        if (!prev.isHiding) {
          playVoiceRecording('Astrid', 'failed', language)
          return { ...prev, health: 0, gameOver: true, isPlaying: false, hideTimer: 0 }
        } else {
          fadeOutMusic()
          setTimeout(() => {
            playVoiceRecording('Astrid', 'success', language)
          }, 800)
          return { ...prev, hideTimer: 0, levelComplete: true }
        }
      }
      return { ...prev, hideTimer: time }
    })
  }, [language])

  const continueToNextLevel = () => {
    stopAllSounds()
    introTimersRef.current.forEach(t => clearTimer(t))
    setShowGomEr(false)
    setShowGunshotFlash(false)
    setShowGunshotShake(false)

    if (gameState.currentLevel < levels.length) {
      setGameState(prev => getNextLevelState(prev))
    } else {
      setGameState(prev => ({
        ...prev,
        victory: true,
        isPlaying: false,
        levelComplete: false
      }))
    }
  }

  const currentLevel = levels[gameState.currentLevel - 1]

  return (
    <>
      <UI
        gameState={viewState}
        levels={levels}
        language={language}
        onSelectLanguage={setLanguage}
        onStart={startGame}
        onRestart={restartGame}
        onContinue={continueToNextLevel}
      />
      {gameState.isPlaying && rasmusLine && (
        <div
          data-testid="ikea-subtitle"
          role="status"
          className="ikea-subtitle"
        >
          {getTranslation(language || 'en', rasmusLine === 'lingondryck' ? 'ikeaLineLingondryck' : 'ikeaLineKottbullar')}
        </div>
      )}
      {gameState.isPlaying && (
        <>
          <Game
            gameState={viewState}
            level={currentLevel}
            language={language}
            onCollectKey={collectKey}
            onNextLevel={nextLevel}
            onTakeDamage={takeDamage}
            onEnterHouse={enterHouse}
            onSetBedNear={setBedNear}
            onToggleHide={toggleHide}
            onIkeaOrderComplete={completeIkeaOrder}
            onIkeaLookBack={setIkeaLookingBack}
            onIkeaRasmusSeated={ikeaRasmusSeated}
            onIkeaNear={setIkeaNear}
            onIkeaInteract={ikeaInteract}
            onIkeaChooseDrink={ikeaChooseDrink}
            onSelmaStepResult={selmaStepResult}
            onSoniaNear={setSoniaNear}
            onSoniaOpen={soniaOpenNearDoor}
            soniaMotion={soniaMotionRef}
            onWakeAstrid={wakeAstrid}
            onUpdateHideTimer={updateHideTimer}
            mobileMovement={mobileMovement}
            mobileRotation={mobileRotation}
          />
          <MobileControls
            onMove={setMobileMovement}
            onRotate={setMobileRotation}
            interactTarget={bedInteract ? 'bed' : soniaDoorInteract ? 'door' : ikeaInteractTarget}
            testId={bedInteract ? 'hide-use' : soniaDoorInteract ? 'sonia-open' : 'ikea-use'}
            onInteract={bedInteract ? toggleHide : soniaDoorInteract ? soniaOpenNearDoor : ikeaInteract}
            interactLabel={getTranslation(language || 'en', bedInteract ? (gameState.isHiding ? 'hideExitButton' : 'hideEnterButton') : soniaDoorInteract ? 'soniaOpenButton' : 'ikeaUse')}
          />
        </>
      )}

      {/* Classroom intro: "Göm er!" overlay */}
      {showGomEr && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, width: '100%', height: '100%',
          zIndex: 9000,
          pointerEvents: 'none',
          animation: 'classroomShake 3.5s ease-out forwards'
        }}>
          {/* Dark vignette */}
          <div style={{
            position: 'absolute',
            width: '100%', height: '100%',
            background: 'radial-gradient(circle at center, transparent 30%, rgba(0,0,0,0.7) 100%)',
            animation: 'vignetteFade 3.5s ease-out forwards'
          }} />

          {/* Teacher screams */}
          <div style={{
            position: 'absolute',
            top: '30%',
            left: '50%',
            transform: 'translateX(-50%)',
            textAlign: 'center',
            animation: 'teacherText 3.5s ease-out forwards',
            whiteSpace: 'nowrap'
          }}>
            <div style={{
              fontSize: 'clamp(16px, 3vw, 28px)',
              color: '#ffcc00',
              fontFamily: 'Arial, sans-serif',
              fontStyle: 'italic',
              textShadow: '2px 2px 8px rgba(0,0,0,0.9)',
              marginBottom: '12px'
            }}>
              Läraren skriker:
            </div>
            <div style={{
              fontSize: 'clamp(48px, 10vw, 120px)',
              fontWeight: 'bold',
              color: '#ff2200',
              fontFamily: 'Impact, Arial Black, sans-serif',
              textShadow: '0 0 20px #ff0000, 4px 4px 0px #000, 0 0 60px #ff0000',
              letterSpacing: '4px',
              animation: 'gomErPulse 0.5s ease-in-out infinite alternate'
            }}>
              GÖM ER!
            </div>
          </div>

          {/* Pops Academy logo top */}
          <div style={{
            position: 'absolute',
            top: '8%',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: 'clamp(12px, 2vw, 20px)',
            color: 'rgba(255,255,255,0.5)',
            fontFamily: 'Arial, sans-serif',
            letterSpacing: '6px',
            textTransform: 'uppercase'
          }}>
            POPS ACADEMY
          </div>

          <style>{`
            @keyframes classroomShake {
              0%, 100% { transform: translate(0, 0); }
              3% { transform: translate(-12px, 8px); }
              6% { transform: translate(12px, -8px); }
              9% { transform: translate(-8px, -6px); }
              12% { transform: translate(8px, 6px); }
              16% { transform: translate(-5px, 3px); }
              20% { transform: translate(5px, -3px); }
              28% { transform: translate(-2px, 2px); }
              35% { transform: translate(2px, -2px); }
            }
            @keyframes vignetteFade {
              0% { opacity: 0; }
              10% { opacity: 1; }
              80% { opacity: 1; }
              100% { opacity: 0; }
            }
            @keyframes teacherText {
              0% { opacity: 0; transform: translateX(-50%) scale(1.5); }
              8% { opacity: 1; transform: translateX(-50%) scale(1); }
              75% { opacity: 1; transform: translateX(-50%) scale(1); }
              100% { opacity: 0; transform: translateX(-50%) scale(0.9); }
            }
            @keyframes gomErPulse {
              from { text-shadow: 0 0 20px #ff0000, 4px 4px 0px #000; }
              to { text-shadow: 0 0 40px #ff0000, 4px 4px 0px #000, 0 0 80px #ff6600; }
            }
          `}</style>
        </div>
      )}

      {/* Classroom: candy throw notification */}
      {gameState.classroomIntroPhase === 'shots' && (
        <div style={{
          position: 'fixed',
          bottom: '35%',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 8500,
          pointerEvents: 'none',
          textAlign: 'center',
          animation: 'candyToastIn 0.4s ease-out forwards'
        }}>
          <div style={{
            fontSize: 'clamp(18px, 3.5vw, 32px)',
            fontWeight: 'bold',
            color: '#ffcc00',
            fontFamily: 'Arial, sans-serif',
            textShadow: '0 0 12px rgba(255,180,0,0.9), 2px 2px 0 #000',
            background: 'rgba(0,0,0,0.55)',
            padding: '10px 22px',
            borderRadius: '8px',
            border: '2px solid rgba(255,200,0,0.4)',
            whiteSpace: 'nowrap'
          }}>
            🍬 Läraren kastar godis!
          </div>
          <style>{`
            @keyframes candyToastIn {
              0% { opacity: 0; transform: translateX(-50%) translateY(20px); }
              100% { opacity: 1; transform: translateX(-50%) translateY(0); }
            }
          `}</style>
        </div>
      )}

      {/* Classroom: grab candy hint during panic/active */}
      {(gameState.classroomIntroPhase === 'panic' || gameState.classroomIntroPhase === 'active') && !gameState.hasKey && (
        <div style={{
          position: 'fixed',
          bottom: '12%',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 8500,
          pointerEvents: 'none',
          textAlign: 'center'
        }}>
          <div style={{
            fontSize: 'clamp(14px, 2.5vw, 22px)',
            color: '#ffffff',
            fontFamily: 'Arial, sans-serif',
            textShadow: '1px 1px 6px rgba(0,0,0,0.95)',
            background: 'rgba(180,0,0,0.6)',
            padding: '8px 20px',
            borderRadius: '6px',
            border: '1px solid rgba(255,100,100,0.5)',
            whiteSpace: 'nowrap',
            animation: 'candyHintPulse 1.8s ease-in-out infinite'
          }}>
            Ta ett godis innan eleverna äter allt!
          </div>
          <style>{`
            @keyframes candyHintPulse {
              0%, 100% { opacity: 0.85; }
              50% { opacity: 1; box-shadow: 0 0 16px rgba(255,80,80,0.6); }
            }
          `}</style>
        </div>
      )}

      {/* Gunshot screen shake */}
      {showGunshotShake && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, width: '100%', height: '100%',
          zIndex: 9400,
          pointerEvents: 'none',
          animation: 'gunshotShake 1.8s ease-out forwards'
        }}>
          <style>{`
            @keyframes gunshotShake {
              0%   { transform: translate(0, 0); }
              4%   { transform: translate(-18px, 12px); }
              8%   { transform: translate(18px, -12px); }
              12%  { transform: translate(-14px, -10px); }
              16%  { transform: translate(14px, 10px); }
              22%  { transform: translate(-10px, 7px); }
              28%  { transform: translate(10px, -7px); }
              36%  { transform: translate(-6px, 4px); }
              45%  { transform: translate(6px, -4px); }
              55%  { transform: translate(-3px, 2px); }
              65%  { transform: translate(3px, -2px); }
              80%  { transform: translate(-1px, 1px); }
              100% { transform: translate(0, 0); }
            }
          `}</style>
        </div>
      )}

      {/* Gunshot flash */}
      {showGunshotFlash && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, width: '100%', height: '100%',
          background: 'rgba(255, 240, 200, 0.85)',
          zIndex: 9500,
          pointerEvents: 'none',
          animation: 'gunshotFlash 0.3s ease-out forwards'
        }}>
          <style>{`
            @keyframes gunshotFlash {
              0% { opacity: 0; }
              10% { opacity: 1; }
              100% { opacity: 0; }
            }
          `}</style>
        </div>
      )}

      {showJumpscare && (
        <Jumpscare
          characterName={currentLevel?.name}
          onComplete={hideJumpscare}
        />
      )}

      {showAstridJumpscare && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, width: '100%', height: '100%',
          zIndex: 10000,
          pointerEvents: 'none',
          animation: 'astridShake 1.5s ease-out forwards'
        }}>
          <div style={{
            position: 'absolute',
            width: '100%', height: '100%',
            background: 'radial-gradient(circle, rgba(200,0,0,0.95) 0%, rgba(0,0,0,0.98) 100%)',
            animation: 'astridFlash 1.5s ease-out forwards'
          }} />
          <div style={{
            position: 'absolute',
            top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            fontSize: '200px',
            animation: 'astridFace 1.5s ease-out forwards',
            filter: 'drop-shadow(0 0 30px red)'
          }}>😱</div>
          <div style={{
            position: 'absolute',
            top: '20%', left: '50%',
            transform: 'translateX(-50%)',
            fontSize: '80px',
            fontWeight: 'bold',
            color: '#ff0000',
            textShadow: '0 0 30px #ff0000, 0 0 60px #ff0000',
            fontFamily: 'Arial, sans-serif',
            animation: 'astridText 1.5s ease-out forwards',
            whiteSpace: 'nowrap'
          }}>ASTRID VAKNAR!</div>
          <style>{`
            @keyframes astridFlash {
              0% { opacity: 0; } 5% { opacity: 1; } 60% { opacity: 0.85; } 100% { opacity: 0; }
            }
            @keyframes astridFace {
              0% { transform: translate(-50%, -50%) scale(0.1); opacity: 0; }
              10% { transform: translate(-50%, -50%) scale(1.5); opacity: 1; }
              30% { transform: translate(-50%, -50%) scale(1.1); opacity: 1; }
              80% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
              100% { transform: translate(-50%, -50%) scale(0.8); opacity: 0; }
            }
            @keyframes astridText {
              0% { opacity: 0; transform: translateX(-50%) scale(2); }
              10% { opacity: 1; transform: translateX(-50%) scale(1); }
              70% { opacity: 1; }
              100% { opacity: 0; }
            }
            @keyframes astridShake {
              0%, 100% { transform: translate(0, 0); }
              5% { transform: translate(-20px, 15px); }
              10% { transform: translate(20px, -15px); }
              15% { transform: translate(-15px, -10px); }
              20% { transform: translate(15px, 10px); }
              25% { transform: translate(-10px, 8px); }
              30% { transform: translate(10px, -8px); }
              40% { transform: translate(-6px, 4px); }
              50% { transform: translate(6px, -4px); }
              60% { transform: translate(-3px, 2px); }
              70% { transform: translate(3px, -2px); }
            }
          `}</style>
        </div>
      )}

      <BloodSplatter show={showBloodSplatter} />
    </>
  )
}

export default App
