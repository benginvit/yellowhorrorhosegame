// Sound effects using Web Audio API
import { setTimer, clearTimer } from '../testMode'
import { getTranslation } from '../translations'
import { SELMA_LINE_KEYS } from '../levels/selmaLayout'
import { SONIA_LINE_KEYS } from '../levels/soniaLayout'

let audioContext = null

const getAudioContext = () => {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)()
  }
  // Resume context if suspended (browser security requirement)
  if (audioContext.state === 'suspended') {
    audioContext.resume()
  }
  return audioContext
}

// Music/stress bus: the generated music and the heartbeat go through one gain node so a voice line can duck them.
const DUCK_GAIN = 0.316 // about -10 dB
let musicBus = null
let musicBusCtx = null
let duckCount = 0
let soundGeneration = 0 // bumped by stopAllSounds so a stale release cannot undo a newer duck

const getMusicBus = (ctx) => {
  if (!musicBus || musicBusCtx !== ctx) {
    musicBus = ctx.createGain()
    musicBus.gain.value = duckCount > 0 ? DUCK_GAIN : 1
    musicBus.connect(ctx.destination)
    musicBusCtx = ctx
  }
  return musicBus
}

// Lower the music and stress sounds while a voice line plays; every duckMusic() needs one unduckMusic().
const duckMusic = () => {
  duckCount += 1
  if (duckCount === 1 && audioContext) {
    getMusicBus(audioContext).gain.setTargetAtTime(DUCK_GAIN, audioContext.currentTime, 0.05)
  }
}

const unduckMusic = () => {
  duckCount = Math.max(0, duckCount - 1)
  if (duckCount === 0 && audioContext && musicBus && musicBusCtx === audioContext) {
    musicBus.gain.setTargetAtTime(1, audioContext.currentTime, 0.15)
  }
}

// Minimal sound-event bus. Visuals (light flicker) subscribe to it; it does not
// touch the audio graph, so playback is unchanged. Events: 'hit' (emitted from App takeDamage), 'jumpscare'.
const soundListeners = new Set()

export const onSoundEvent = (listener) => {
  soundListeners.add(listener)
  return () => soundListeners.delete(listener)
}

// A throwing listener must never affect playback.
export const emitSoundEvent = (type) => {
  soundListeners.forEach((listener) => {
    try {
      listener(type)
    } catch (e) {
      console.error(e)
    }
  })
}

// Track all active voice recording audio elements
let activeVoiceAudios = []

// Cache for preloaded audio elements
let preloadedAudio = {}

// Initialize audio context on user interaction
export const initAudio = () => {
  const ctx = getAudioContext()
  if (ctx.state === 'suspended') {
    ctx.resume()
  }
  return ctx
}

// Preload audio files for a specific language
export const preloadAudioFiles = (language = 'sv') => {
  console.log(`🔊 Preloading audio files for language: ${language}`)

  // List of audio files to preload
  const filesToPreload = [
    { character: 'Astrid', actions: ['wake', 'failed', 'success', 'snoring'] },
    { character: 'Molltas', actions: ['meow'] },
    { character: 'Rasmus', actions: ['kottbullar', 'lingondryck'] },
    { character: 'Sonia', actions: ['intro', 'laugh', 'caught', 'failed', 'success'] }
  ]

  preloadedAudio = {}

  filesToPreload.forEach(({ character, actions }) => {
    actions.forEach(action => {
      const fileName = `${character.toLowerCase()}-${action}.m4a`
      const audioPath = `/sounds/${language}/${fileName}`
      const cacheKey = `${character}-${action}-${language}`

      try {
        const audio = new Audio()
        audio.preload = 'auto'
        audio.src = audioPath
        audio.volume = voiceVolume(character)

        // Store in cache
        preloadedAudio[cacheKey] = audio

        // Load the audio
        audio.load()

        console.log(`✅ Preloaded: ${audioPath}`)
      } catch {
        console.log(`⚠️ Failed to preload: ${audioPath}`)
      }
    })
  })
}

// Play custom voice recording (uses preloaded audio if available)
const voiceVolume = (characterName) => (characterName === 'Rasmus' ? 1.0 : 0.7)

// Ducks the music until `subscribe`'s release callback runs; the ducking also ends after a safety timeout.
const duckWhile = (subscribe) => {
  duckMusic()
  let released = false
  let safetyTimer = null
  const generation = soundGeneration
  const release = () => {
    if (released) return
    released = true
    clearTimer(safetyTimer)
    if (generation !== soundGeneration) return
    unduckMusic()
  }
  safetyTimer = setTimer(release, 8000) // autoplay blocked / never ended: never leave the music ducked
  subscribe(release)
}

// Rasmus', Selma's and Sonia's lines are ducked over the music; the ducking ends when the clip ends, fails or is stopped.
const DUCKED_VOICES = ['Rasmus', 'Selma', 'Sonia']
export const playVoiceRecording = (characterName, action, language = 'en') => {
  const audio = playVoiceClip(characterName, action, language)
  if (DUCKED_VOICES.includes(characterName) && audio) {
    duckWhile((release) => {
      const events = ['ended', 'pause', 'error']
      const done = () => {
        events.forEach((e) => audio.removeEventListener(e, done))
        release()
      }
      events.forEach((e) => audio.addEventListener(e, done))
    })
  }
  return audio
}

const playVoiceClip = (characterName, action, language = 'en') => {
  const cacheKey = `${characterName}-${action}-${language}`

  console.log(`🎤 Attempting to play voice: ${cacheKey}`)

  // Try to use preloaded audio first
  if (preloadedAudio[cacheKey]) {
    const preloadedElement = preloadedAudio[cacheKey]

    console.log(`📦 Preloaded audio found for ${cacheKey}`)
    console.log(`   - src: ${preloadedElement.src}`)
    console.log(`   - readyState: ${preloadedElement.readyState} (4=HAVE_ENOUGH_DATA)`)
    console.log(`   - paused: ${preloadedElement.paused}`)
    console.log(`   - ended: ${preloadedElement.ended}`)
    console.log(`   - error: ${preloadedElement.error}`)

    // Check if the preloaded audio is currently playing
    const isPlaying = !preloadedElement.paused && !preloadedElement.ended

    let audio
    if (isPlaying) {
      console.log(`⚠️  Audio is already playing, creating new instance`)
      // Create a new instance from the cached source if already playing
      audio = new Audio(preloadedElement.src)
      audio.volume = voiceVolume(characterName)
      audio.preload = 'auto'

      // Wait for the audio to be ready before playing
      audio.addEventListener('canplaythrough', () => {
        audio.play().catch((error) => {
          console.log(`❌ Failed to play new audio instance: ${cacheKey}`)
          console.log(`   Error: ${error.name} - ${error.message}`)
          playFallbackSound(action, characterName, language)
        })
      }, { once: true })

      // Track this audio element
      activeVoiceAudios.push(audio)

      // Remove from tracking when it finishes playing
      const handleEnded = () => {
        const index = activeVoiceAudios.indexOf(audio)
        if (index > -1) {
          activeVoiceAudios.splice(index, 1)
        }
        audio.removeEventListener('ended', handleEnded)
      }
      audio.addEventListener('ended', handleEnded)

      // Return early - play will happen in the canplaythrough handler
      return audio
    } else {
      console.log(`♻️  Reusing preloaded audio element`)
      // Reuse the preloaded element if not playing
      audio = preloadedElement
      try {
        audio.currentTime = 0
      } catch (e) {
        console.log(`⚠️  Could not reset currentTime:`, e)
      }
      audio.volume = voiceVolume(characterName)
    }

    // Track this audio element
    activeVoiceAudios.push(audio)

    // Remove from tracking when it finishes playing
    const handleEnded = () => {
      const index = activeVoiceAudios.indexOf(audio)
      if (index > -1) {
        activeVoiceAudios.splice(index, 1)
      }
      audio.removeEventListener('ended', handleEnded)
    }
    audio.addEventListener('ended', handleEnded)

    // Play the audio
    console.log(`▶️  Calling audio.play()...`)
    const playPromise = audio.play()

    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          console.log(`✅ Successfully playing: ${cacheKey}`)
        })
        .catch((error) => {
          console.log(`❌ Failed to play preloaded voice: ${cacheKey}`)
          console.log(`   Error name: ${error.name}`)
          console.log(`   Error message: ${error.message}`)
          console.log(`   Audio context state: ${getAudioContext().state}`)
          // Remove from tracking if it failed to play
          const index = activeVoiceAudios.indexOf(audio)
          if (index > -1) {
            activeVoiceAudios.splice(index, 1)
          }
          playFallbackSound(action, characterName, language)
        })
    }

    return audio
  }

  // Fallback to creating new audio element
  const fileName = `${characterName.toLowerCase()}-${action}.m4a`
  const audioPath = `/sounds/${language}/${fileName}`

  const audio = new Audio(audioPath)
  audio.volume = voiceVolume(characterName)

  // Track this audio element
  activeVoiceAudios.push(audio)

  // Remove from tracking when it finishes playing
  audio.addEventListener('ended', () => {
    const index = activeVoiceAudios.indexOf(audio)
    if (index > -1) {
      activeVoiceAudios.splice(index, 1)
    }
  })

  audio.play().catch(err => {
    console.log(`Could not play custom voice: ${audioPath}, using fallback sound`)
    // Remove from tracking if it failed to play
    const index = activeVoiceAudios.indexOf(audio)
    if (index > -1) {
      activeVoiceAudios.splice(index, 1)
    }
    playFallbackSound(action, characterName, language)
  })

  return audio
}

// Play fallback sound based on action
function playFallbackSound(action, characterName, language) {
  if (characterName === 'Selma') {
    playSelmaFallback(action, language)
  } else if (characterName === 'Sonia') {
    playSoniaFallback(action, language)
  } else if (action === 'wake') {
    playJumpscareSound()
  } else if (action === 'catch') {
    playHitSound()
  } else if (action === 'failed') {
    playHitSound() // "Nu ska du få!"
  } else if (action === 'success') {
    // No fallback sound for success - just silent if missing
    console.log('Success voice not found, continuing silently')
  }
}

// Selma's temporary voice until public/sounds/<lang>/selma-<action>.m4a exist: synthetic speech (a high, quick voice)
// from the translations, plus a generated growl / jaw sound. Silent where speechSynthesis is missing.
function playSelmaFallback(action, language = 'en') {
  if (action === 'lose') {
    playGrowlSound()
    const generation = soundGeneration
    setTimer(() => { if (generation === soundGeneration) playJawSound() }, 700) // not after stopAllSounds
  }
  const key = SELMA_LINE_KEYS[action]
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null
  if (!key || !synth || typeof SpeechSynthesisUtterance === 'undefined') return
  const utterance = new SpeechSynthesisUtterance(getTranslation(language, key))
  utterance.lang = language === 'sv' ? 'sv-SE' : 'en-US'
  utterance.pitch = action === 'fail2' || action === 'lose' ? 0.6 : 1.8
  utterance.rate = action === 'fail2' || action === 'lose' ? 0.85 : 1.1
  utterance.volume = voiceVolume('Selma')
  duckWhile((release) => {
    utterance.onend = release
    utterance.onerror = release
  })
  synth.speak(utterance)
}

// Sonia's temporary voice until public/sounds/<lang>/sonia-<action>.m4a exist (intro, laugh, caught, failed, success):
// synthetic speech, a bright quick voice (lower for 'failed'), plus a generated hit for 'caught'. Silent where
// speechSynthesis is missing. Real recordings are picked up automatically, see VOICE_RECORDING_GUIDE.md.
function playSoniaFallback(action, language = 'en') {
  if (action === 'caught') playHitSound()
  const key = SONIA_LINE_KEYS[action]
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null
  if (!key || !synth || typeof SpeechSynthesisUtterance === 'undefined') return
  const utterance = new SpeechSynthesisUtterance(getTranslation(language, key))
  utterance.lang = language === 'sv' ? 'sv-SE' : 'en-US'
  utterance.pitch = action === 'failed' ? 0.8 : action === 'laugh' ? 1.9 : 1.5
  utterance.rate = action === 'laugh' ? 1.3 : 1.1
  utterance.volume = voiceVolume('Sonia')
  duckWhile((release) => {
    utterance.onend = release
    utterance.onerror = release
  })
  synth.speak(utterance)
}

// A burst of filtered noise: the building block of the whoosh, the thud and the door rattle.
const noiseBurst = (ctx, start, duration, { type = 'bandpass', from, to, gain = 0.3, q = 1, attack = 0.02 }) => {
  const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * duration)), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = type
  filter.Q.value = q
  filter.frequency.setValueAtTime(from, start)
  filter.frequency.exponentialRampToValueAtTime(to, start + duration)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, start)
  g.gain.linearRampToValueAtTime(gain, start + attack)
  g.gain.exponentialRampToValueAtTime(0.001, start + duration)
  noise.connect(filter)
  filter.connect(g)
  g.connect(ctx.destination)
  noise.start(start)
}

// "Whoosh" for a flip or screw: a rising, then falling band of air. `pitch` > 1 is a faster, higher one (screws).
export const playWhooshSound = (pitch = 1) => {
  const ctx = getAudioContext()
  const now = ctx.currentTime
  noiseBurst(ctx, now, 0.45, { from: 500 * pitch, to: 2400 * pitch, gain: 0.28, q: 2.5, attack: 0.18 })
}

// Dull "thud" of a landing: a low sine drop with a short burst of low noise.
export const playThudSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(120, now)
  osc.frequency.exponentialRampToValueAtTime(45, now + 0.18)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.55, now + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.25)
  noiseBurst(ctx, now, 0.12, { type: 'lowpass', from: 600, to: 150, gain: 0.3, attack: 0.005 })
}

// A locked door being shaken: a few quick metallic clacks.
export const playDoorRattleSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime
  ;[0, 0.09, 0.19, 0.28, 0.4].forEach((offset, i) => {
    noiseBurst(ctx, now + offset, 0.07, { type: 'bandpass', from: 2600 - i * 200, to: 900, gain: 0.35, q: 4, attack: 0.003 })
  })
}

// Sonia's intro volt: the voice line, a whoosh halfway through the intro and the thud when she lands. The later sounds do
// not play after stopAllSounds (level change, game over).
export const playSoniaIntroSounds = (language = 'en') => {
  const generation = soundGeneration
  playVoiceRecording('Sonia', 'intro', language)
  setTimer(() => { if (generation === soundGeneration) playWhooshSound() }, 900)
  setTimer(() => { if (generation === soundGeneration) playThudSound() }, 1450)
}

// Short cheerful "pling" for a hit in Selma's timing moment.
export const playPlingSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime
  const gain = ctx.createGain()
  gain.connect(ctx.destination)
  gain.gain.setValueAtTime(0.25, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35)
  ;[880, 1320].forEach((freq, i) => {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = freq
    osc.connect(gain)
    osc.start(now + i * 0.08)
    osc.stop(now + 0.35)
  })
}

// Low growl for a miss (and the start of Selma's loss).
export const playGrowlSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const lfo = ctx.createOscillator()
  const lfoGain = ctx.createGain()
  const gain = ctx.createGain()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(90, now)
  osc.frequency.linearRampToValueAtTime(55, now + 0.6)
  lfo.frequency.value = 28
  lfoGain.gain.value = 25
  lfo.connect(lfoGain)
  lfoGain.connect(osc.frequency)
  osc.connect(gain)
  gain.connect(ctx.destination)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.35, now + 0.1)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6)
  osc.start(now)
  lfo.start(now)
  osc.stop(now + 0.6)
  lfo.stop(now + 0.6)
}

// Jaw snap when Selma eats the player.
export const playJawSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.15), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1500
  const gain = ctx.createGain()
  gain.gain.value = 0.7
  noise.connect(filter)
  filter.connect(gain)
  gain.connect(ctx.destination)
  noise.start(now)
}

// Scary hit sound effect
export const playHitSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime

  // Create oscillators for a dissonant, scary sound
  const osc1 = ctx.createOscillator()
  const osc2 = ctx.createOscillator()
  const gainNode = ctx.createGain()

  osc1.connect(gainNode)
  osc2.connect(gainNode)
  gainNode.connect(ctx.destination)

  // Dissonant frequencies
  osc1.frequency.setValueAtTime(150, now)
  osc1.frequency.exponentialRampToValueAtTime(50, now + 0.3)

  osc2.frequency.setValueAtTime(157, now) // Slightly off for dissonance
  osc2.frequency.exponentialRampToValueAtTime(53, now + 0.3)

  // Envelope - LOUDER
  gainNode.gain.setValueAtTime(0, now)
  gainNode.gain.linearRampToValueAtTime(0.8, now + 0.01)
  gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3)

  osc1.start(now)
  osc2.start(now)
  osc1.stop(now + 0.3)
  osc2.stop(now + 0.3)
}

// Jumpscare sound - loud and sudden
export const playJumpscareSound = () => {
  emitSoundEvent('jumpscare')
  const ctx = getAudioContext()
  const now = ctx.currentTime

  // White noise for scream-like effect
  const bufferSize = ctx.sampleRate * 0.5
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
  const data = buffer.getChannelData(0)

  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1
  }

  const noise = ctx.createBufferSource()
  noise.buffer = buffer

  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 1000

  const gainNode = ctx.createGain()

  noise.connect(filter)
  filter.connect(gainNode)
  gainNode.connect(ctx.destination)

  // Loud attack - MUCH LOUDER
  gainNode.gain.setValueAtTime(1.0, now)
  gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.5)

  noise.start(now)
  noise.stop(now + 0.5)
}

// Death sound - low ominous tone
export const playDeathSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime

  const osc = ctx.createOscillator()
  const gainNode = ctx.createGain()

  osc.connect(gainNode)
  gainNode.connect(ctx.destination)

  osc.frequency.setValueAtTime(80, now)
  osc.frequency.exponentialRampToValueAtTime(40, now + 1.5)

  gainNode.gain.setValueAtTime(0, now)
  gainNode.gain.linearRampToValueAtTime(0.5, now + 0.1)
  gainNode.gain.exponentialRampToValueAtTime(0.01, now + 1.5)

  osc.start(now)
  osc.stop(now + 1.5)
}

// Horror background music with fallback
let backgroundMusic = null
let musicOscillators = []
let musicInterval = null

const stopGeneratedMusic = () => {
  if (musicInterval) {
    clearInterval(musicInterval)
    musicInterval = null
  }
  musicOscillators.forEach(osc => {
    try {
      osc.stop()
    } catch (e) {
      // Already stopped
    }
  })
  musicOscillators = []
}

const playGeneratedHorrorMusic = (isIntense = false, isCalm = false, isChase = false) => {
  const ctx = getAudioContext()

  // Different melodies for different modes
  let scaryMelody
  let tempo

  if (isCalm) {
    // Very calm, sparse, low notes for sleeping Astrid
    scaryMelody = [
      220.00, // A3 - very low
      246.94, // B3
      196.00, // G3
      174.61, // F3
      220.00, // A3
    ]
    tempo = 1200 // Very slow
  } else if (isChase) {
    // Sonia's chase: a quick, bouncy, minor figure with a leap in it
    scaryMelody = [
      523.25, // C5
      622.25, // D#5
      783.99, // G5
      622.25, // D#5
      523.25, // C5
      587.33, // D5
      739.99, // F#5
      587.33, // D5
      466.16, // A#4
      554.37, // C#5
      698.46, // F5
      830.61, // G#5
    ]
    tempo = 330
  } else if (isIntense) {
    // Faster, more frantic melody
    scaryMelody = [
      880.00, // A5
      830.61, // G#5
      783.99, // G5
      739.99, // F#5
      880.00, // A5
      783.99, // G5
      698.46, // F5
      659.25, // E5
      739.99, // F#5
      783.99, // G5
      830.61, // G#5
      880.00, // A5
    ]
    tempo = 400 // Fast tempo
  } else {
    // Original slower melody
    scaryMelody = [
      659.25, // E5
      622.25, // D#5
      587.33, // D5
      493.88, // B4
      659.25, // E5
      587.33, // D5
      523.25, // C5
      493.88, // B4
      440.00, // A4
      493.88, // B4
      523.25, // C5
      587.33, // D5
      523.25, // C5
      493.88, // B4
      440.00, // A4
      329.63, // E4
    ]
    tempo = 600 // Medium tempo
  }

  let noteIndex = 0

  const playMelodyNote = () => {
    const now = ctx.currentTime

    // Main melody oscillator
    const osc = ctx.createOscillator()
    const gainNode = ctx.createGain()

    // Reverb-like effect with filter
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = isIntense || isChase ? 3000 : 2000
    filter.Q.value = 1

    osc.connect(filter)
    filter.connect(gainNode)
    gainNode.connect(getMusicBus(ctx))

    // Use sine wave for music box sound
    osc.type = 'sine'
    osc.frequency.value = scaryMelody[noteIndex]

    // Add slight detune for eeriness (more for intense)
    osc.detune.value = Math.random() * (isIntense ? 20 : 10) - (isIntense ? 10 : 5)

    // Note envelope - quicker for intense mode
    const decayTime = isIntense ? 0.5 : 0.8
    gainNode.gain.setValueAtTime(0, now)
    gainNode.gain.linearRampToValueAtTime(isIntense ? 0.18 : 0.15, now + 0.02)
    gainNode.gain.exponentialRampToValueAtTime(0.01, now + decayTime)

    osc.start(now)
    osc.stop(now + decayTime)

    musicOscillators.push(osc)

    // Move to next note
    noteIndex = (noteIndex + 1) % scaryMelody.length
  }

  // Play first note immediately
  playMelodyNote()

  // Play notes at specified tempo
  musicInterval = setInterval(playMelodyNote, tempo)
}

export const createHorrorMusic = (currentLevel = 1, astridAwake = false) => {
  // Stop any existing music
  if (backgroundMusic) {
    backgroundMusic.pause()
    backgroundMusic = null
  }
  stopGeneratedMusic()

  const isAstridLevel = currentLevel === 2
  const isSoniaLevel = currentLevel === 6
  const isAstridSleeping = isAstridLevel && !astridAwake

  // Use generated music with different styles for sleeping vs awake
  if (isSoniaLevel) {
    console.log(`🤸 Playing chase music (Level ${currentLevel}, Sonia)`)
    playGeneratedHorrorMusic(false, false, true)
  } else if (isAstridSleeping) {
    console.log(`🎵 Playing CALM ambient music (Level ${currentLevel}, Astrid sleeping)`)
    // Very calm, slow, sparse melody for sleeping Astrid
    playGeneratedHorrorMusic(false, true) // false = not intense, true = calm mode
  } else if (isAstridLevel) {
    console.log(`🔥 Playing INTENSE horror music (Level ${currentLevel}, Astrid awake)`)
    // Intense, fast, scary music when Astrid is awake
    playGeneratedHorrorMusic(true) // true = intense
  } else {
    console.log(`🎵 Playing regular horror music (Level ${currentLevel})`)
    // Regular horror music for other levels
    playGeneratedHorrorMusic(false)
  }

  return () => {
    if (backgroundMusic) {
      backgroundMusic.pause()
      backgroundMusic = null
    }
    stopGeneratedMusic()
  }
}

// Tick sound for timer countdown
export const playTickSound = (isUrgent = false) => {
  const ctx = getAudioContext()
  const now = ctx.currentTime

  const osc = ctx.createOscillator()
  const gainNode = ctx.createGain()

  osc.connect(gainNode)
  gainNode.connect(ctx.destination)

  osc.type = 'sine'
  osc.frequency.value = isUrgent ? 1200 : 800 // Higher pitch when urgent

  const volume = isUrgent ? 0.35 : 0.2 // Louder when urgent
  gainNode.gain.setValueAtTime(volume, now)
  gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.05)

  osc.start(now)
  osc.stop(now + 0.05)
}

// One "lub-dub" heartbeat (two low thumps), for the IKEA ordering stress.
export const playHeartbeatSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime
  ;[0, 0.16].forEach((offset, i) => {
    const osc = ctx.createOscillator()
    const gainNode = ctx.createGain()
    osc.connect(gainNode)
    gainNode.connect(getMusicBus(ctx))
    osc.type = 'sine'
    osc.frequency.setValueAtTime(i === 0 ? 70 : 55, now + offset)
    gainNode.gain.setValueAtTime(i === 0 ? 0.45 : 0.3, now + offset)
    gainNode.gain.exponentialRampToValueAtTime(0.01, now + offset + 0.12)
    osc.start(now + offset)
    osc.stop(now + offset + 0.12)
  })
}

// Fade out music when level complete
export const fadeOutMusic = () => {
  if (backgroundMusic) {
    const fadeTime = 2 // 2 seconds fade out
    const startVolume = backgroundMusic.volume
    const fadeStep = startVolume / (fadeTime * 20) // 20 steps per second

    const fadeInterval = setInterval(() => {
      if (backgroundMusic && backgroundMusic.volume > 0.05) {
        backgroundMusic.volume = Math.max(0, backgroundMusic.volume - fadeStep)
      } else {
        if (backgroundMusic) {
          backgroundMusic.pause()
          backgroundMusic = null
        }
        clearInterval(fadeInterval)
      }
    }, 50)
  }

  // Also fade out generated music
  stopGeneratedMusic()
}

// Cat meow sound - tries custom recording first, then fallback to synthesized
export const playCatMeow = (language = 'en') => {
  // Try to play custom cat recording first
  const audio = new Audio(`/sounds/${language}/molltas-meow.m4a`)
  audio.volume = 0.5

  // Track this audio element
  activeVoiceAudios.push(audio)

  // Remove from tracking when it finishes playing
  audio.addEventListener('ended', () => {
    const index = activeVoiceAudios.indexOf(audio)
    if (index > -1) {
      activeVoiceAudios.splice(index, 1)
    }
  })

  audio.play().catch(() => {
    // Remove from tracking if it failed to play
    const index = activeVoiceAudios.indexOf(audio)
    if (index > -1) {
      activeVoiceAudios.splice(index, 1)
    }

    // Fallback to synthesized meow if no custom recording
    const ctx = getAudioContext()
    const now = ctx.currentTime

    // Create a meow-like sound with frequency sweep
    const osc = ctx.createOscillator()
    const gainNode = ctx.createGain()

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 1500
    filter.Q.value = 3

    osc.connect(filter)
    filter.connect(gainNode)
    gainNode.connect(ctx.destination)

    osc.type = 'sawtooth'

    // Random pitch variation for different meows
    const basePitch = 400 + Math.random() * 200
    osc.frequency.setValueAtTime(basePitch, now)
    osc.frequency.linearRampToValueAtTime(basePitch * 1.5, now + 0.1)
    osc.frequency.linearRampToValueAtTime(basePitch * 0.8, now + 0.3)

    // Meow envelope
    gainNode.gain.setValueAtTime(0, now)
    gainNode.gain.linearRampToValueAtTime(0.15, now + 0.05)
    gainNode.gain.linearRampToValueAtTime(0.12, now + 0.15)
    gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.35)

    osc.start(now)
    osc.stop(now + 0.35)
  })
}

// Snoring sound for sleeping Astrid
let snoringInterval = null
let snoringAudio = null

export const startSnoring = (language = 'en') => {
  // Don't start if already snoring (either custom audio or synthesized)
  if (snoringInterval || snoringAudio) return

  // Try to use custom snoring recording
  const tryCustomSnoring = () => {
    const audio = new Audio(`/sounds/${language}/astrid-snoring.m4a`)
    audio.volume = 0.5
    audio.loop = true // Loop the snoring

    // Track this audio element
    activeVoiceAudios.push(audio)
    snoringAudio = audio

    audio.play().catch(() => {
      // Remove from tracking if custom recording not found
      const index = activeVoiceAudios.indexOf(audio)
      if (index > -1) {
        activeVoiceAudios.splice(index, 1)
      }
      snoringAudio = null

      // Fallback to synthesized snoring
      useSynthesizedSnoring()
    })
  }

  const useSynthesizedSnoring = () => {
    const playSnore = () => {
      const ctx = getAudioContext()
      const now = ctx.currentTime

      // Create snoring sound - low rumble
      const osc1 = ctx.createOscillator()
      const osc2 = ctx.createOscillator()
      const gainNode = ctx.createGain()

      osc1.connect(gainNode)
      osc2.connect(gainNode)
      gainNode.connect(ctx.destination)

      osc1.type = 'sine'
      osc2.type = 'sine'

      // Low frequency snore
      osc1.frequency.setValueAtTime(80, now)
      osc1.frequency.linearRampToValueAtTime(85, now + 0.8)
      osc1.frequency.linearRampToValueAtTime(75, now + 1.5)

      osc2.frequency.setValueAtTime(120, now)
      osc2.frequency.linearRampToValueAtTime(125, now + 0.8)
      osc2.frequency.linearRampToValueAtTime(115, now + 1.5)

      // Snore envelope - in and out breathing
      gainNode.gain.setValueAtTime(0, now)
      gainNode.gain.linearRampToValueAtTime(0.08, now + 0.7)
      gainNode.gain.linearRampToValueAtTime(0.04, now + 1.2)
      gainNode.gain.linearRampToValueAtTime(0, now + 1.5)

      osc1.start(now)
      osc2.start(now)
      osc1.stop(now + 1.5)
      osc2.stop(now + 1.5)
    }

    // Play first snore immediately
    playSnore()

    // Continue snoring every 2.5 seconds
    snoringInterval = setInterval(playSnore, 2500)
  }

  // Try custom recording first
  tryCustomSnoring()
}

export const stopSnoring = () => {
  // Stop custom snoring audio if playing
  if (snoringAudio) {
    try {
      snoringAudio.pause()
      snoringAudio.currentTime = 0
      snoringAudio.loop = false // Ensure it doesn't restart
      // Remove from tracking
      const index = activeVoiceAudios.indexOf(snoringAudio)
      if (index > -1) {
        activeVoiceAudios.splice(index, 1)
      }
    } catch (e) {
      // Already stopped or error
      console.log('Error stopping snoring audio:', e)
    }
    snoringAudio = null
  }

  // Stop synthesized snoring interval
  if (snoringInterval) {
    clearInterval(snoringInterval)
    snoringInterval = null
  }
}

// Gunshot sounds - multiple shots in rapid succession
const fireSingleShot = (ctx, startTime) => {
  const bufferSize = Math.floor(ctx.sampleRate * 0.12)
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let j = 0; j < bufferSize; j++) {
    data[j] = (Math.random() * 2 - 1) * Math.exp(-j / (bufferSize * 0.25))
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1200

  const gainNode = ctx.createGain()
  gainNode.gain.setValueAtTime(28.0, startTime)
  gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.2)

  // Low boom layer
  const boomBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.18), ctx.sampleRate)
  const boomData = boomBuffer.getChannelData(0)
  for (let j = 0; j < boomData.length; j++) {
    boomData[j] = (Math.random() * 2 - 1) * Math.exp(-j / (boomData.length * 0.12))
  }
  const boomSrc = ctx.createBufferSource()
  boomSrc.buffer = boomBuffer
  const boomFilter = ctx.createBiquadFilter()
  boomFilter.type = 'lowpass'
  boomFilter.frequency.value = 180
  const boomGain = ctx.createGain()
  boomGain.gain.setValueAtTime(38.0, startTime)
  boomGain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.18)
  boomSrc.connect(boomFilter)
  boomFilter.connect(boomGain)
  boomGain.connect(ctx.destination)
  boomSrc.start(startTime)
  boomSrc.stop(startTime + 0.18)

  source.connect(filter)
  filter.connect(gainNode)
  gainNode.connect(ctx.destination)

  // Echo/reverb
  const echoGain = ctx.createGain()
  echoGain.gain.value = 0.45
  const echoDelay = ctx.createDelay(0.5)
  echoDelay.delayTime.value = 0.14
  gainNode.connect(echoDelay)
  echoDelay.connect(echoGain)
  echoGain.connect(ctx.destination)

  source.start(startTime)
  source.stop(startTime + 0.12)
}

export const playGunshotSound = () => {
  const ctx = getAudioContext()
  const numberOfShots = 3 + Math.floor(Math.random() * 3)
  for (let i = 0; i < numberOfShots; i++) {
    fireSingleShot(ctx, ctx.currentTime + i * (0.28 + Math.random() * 0.18))
  }
}

export const playMachineGunSound = () => {
  const ctx = getAudioContext()
  // ~12 rapid shots over 1.4s
  const rounds = 12
  for (let i = 0; i < rounds; i++) {
    fireSingleShot(ctx, ctx.currentTime + i * 0.115)
  }
}

// Screaming/panic sound for teacher
export const playScreamSound = () => {
  const ctx = getAudioContext()
  const now = ctx.currentTime

  const osc1 = ctx.createOscillator()
  const osc2 = ctx.createOscillator()
  const gainNode = ctx.createGain()
  const filter = ctx.createBiquadFilter()

  filter.type = 'bandpass'
  filter.frequency.value = 1800
  filter.Q.value = 0.8

  osc1.connect(filter)
  osc2.connect(filter)
  filter.connect(gainNode)
  gainNode.connect(ctx.destination)

  osc1.type = 'sawtooth'
  osc2.type = 'square'

  // Rising scream pitch
  osc1.frequency.setValueAtTime(400, now)
  osc1.frequency.linearRampToValueAtTime(900, now + 0.4)
  osc1.frequency.linearRampToValueAtTime(700, now + 0.9)

  osc2.frequency.setValueAtTime(410, now)
  osc2.frequency.linearRampToValueAtTime(915, now + 0.4)

  gainNode.gain.setValueAtTime(0, now)
  gainNode.gain.linearRampToValueAtTime(0.5, now + 0.05)
  gainNode.gain.linearRampToValueAtTime(0.4, now + 0.7)
  gainNode.gain.exponentialRampToValueAtTime(0.01, now + 1.2)

  osc1.start(now)
  osc2.start(now)
  osc1.stop(now + 1.2)
  osc2.stop(now + 1.2)
}

// Stop all voice recordings (cat meows, voices, etc.) but keep music playing
export const stopVoiceRecordings = () => {
  // Stop all voice recording audio elements
  activeVoiceAudios.forEach(audio => {
    try {
      audio.pause()
      audio.currentTime = 0
    } catch (e) {
      // Already stopped or error
    }
  })
  activeVoiceAudios = []
  cancelSyntheticSpeech()

  // Stop snoring
  stopSnoring()
}

const cancelSyntheticSpeech = () => {
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
}

export const stopAllSounds = () => {
  // Stop all voice recording audio elements
  activeVoiceAudios.forEach(audio => {
    try {
      audio.pause()
      audio.currentTime = 0
    } catch (e) {
      // Already stopped or error
    }
  })
  activeVoiceAudios = []
  cancelSyntheticSpeech()

  // Stop background music
  if (backgroundMusic) {
    backgroundMusic.pause()
    backgroundMusic = null
  }

  // Stop generated music
  stopGeneratedMusic()

  // Stop snoring
  stopSnoring()

  // Close audio context
  if (audioContext) {
    audioContext.close()
    audioContext = null
  }
  musicBus = null
  musicBusCtx = null
  duckCount = 0
  soundGeneration += 1
}

// Footstep for Rasmus. volume 0..1, pan -1 (left) .. 1 (right) relative to the listener.
export const playFootstepSound = (volume = 0.2, pan = 0) => {
  const ctx = getAudioContext()
  const now = ctx.currentTime

  const osc = ctx.createOscillator()
  const gainNode = ctx.createGain()
  const panner = ctx.createStereoPanner()

  osc.connect(gainNode)
  gainNode.connect(panner)
  panner.connect(ctx.destination)

  osc.type = 'triangle'
  osc.frequency.setValueAtTime(110, now)
  osc.frequency.exponentialRampToValueAtTime(45, now + 0.12)
  panner.pan.value = Math.max(-1, Math.min(1, pan))

  gainNode.gain.setValueAtTime(Math.max(0.001, volume), now)
  gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.14)

  osc.start(now)
  osc.stop(now + 0.14)
}
