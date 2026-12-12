import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Sky } from '@react-three/drei'
import { Suspense, useState, useEffect, useCallback, useRef } from 'react'
import Player from './Player'
import House from './House'
import Ground from './Ground'
import Key from './Key'
import Character from './Character'
import Furniture from './Furniture'
import HouseInterior from './HouseInterior'
import Classroom from './Classroom'
import ClassroomNPCs from './ClassroomNPCs'
import ClassroomExit from './ClassroomExit'
import ColliderDebug from './ColliderDebug'
import Lighting, { CLASSROOM_LIGHTING } from './Lighting'
import Dust from './particles/Dust'
import Ash from './particles/Ash'
import Bursts from './particles/Bursts'
import { PARTICLES_ENABLED } from './particles/common'
import HorrorEffects from './HorrorEffects'
import IkeaStore from './IkeaStore'
import Rasmus from './Rasmus'
import OrderKiosk from './OrderKiosk'
import DrinkStation from './DrinkStation'
import DrinkMenu from './DrinkMenu'
import CarriedItem from './CarriedItem'
import IkeaServing from './IkeaServing'
import IkeaInteraction from './IkeaInteraction'
import BedInteraction from './BedInteraction'
import { UNDER_BED_POSE } from '../levels/astridLayout'
import { PLAYER_START, PLAYER_START_YAW, INTRO_CAMERA, IKEA_ORDER_SECONDS, IKEA_BOUNDS } from '../levels/ikeaLayout'
import Candy, { CANDY_POSITIONS } from './Candy'
import { HOUSE_FURNITURE, HOUSE_ENTRY_POSE } from '../levels/houseLayout'
import { OUTDOOR_COLLIDERS } from '../levels/colliders/outdoor'
import { HOUSE_INTERIOR_COLLIDERS } from '../levels/colliders/houseInterior'
import { CLASSROOM_COLLIDERS } from '../levels/colliders/classroom'
import { IKEA_COLLIDERS } from '../levels/colliders/ikea'
import { SELMA_COLLIDERS } from '../levels/colliders/selma'
import { SONIA_COLLIDERS } from '../levels/colliders/sonia'
import SoniaHall from './SoniaHall'
import SoniaChaser from './SoniaChaser'
import SoniaInteraction from './SoniaInteraction'
import { soniaClueProps } from './SoniaClues'
import SoniaSound from './SoniaSound'
import { PLAYER_START as SONIA_PLAYER_START, PLAYER_START_YAW as SONIA_PLAYER_START_YAW, SONIA_BOUNDS } from '../levels/soniaLayout'
import SelmaRoom from './SelmaRoom'
import SelmaTiming from './SelmaTiming'
import Selma from './Selma'
import { PLAYER_START as SELMA_PLAYER_START, PLAYER_START_YAW as SELMA_PLAYER_START_YAW, SELMA_BOUNDS, SELMA_STEPS } from '../levels/selmaLayout'
import { CANVAS_DPR, CANVAS_GL, CANVAS_FRAMELOOP, TestModeProbe, onCanvasCreated, setTimer, clearTimer } from '../testMode'

const CLASSROOM_START = [0, 1.6, 2]
const CLASSROOM_START_YAW = 0

// Intro shot of the kitchen department (IKEA level). Stage 2 replaces the content, not the contract.
function IkeaIntroCamera() {
  const camera = useThree((s) => s.camera)
  useFrame(() => {
    camera.position.set(...INTRO_CAMERA.position)
    camera.lookAt(...INTRO_CAMERA.target)
  })
  return null
}

function Game({
  gameState,
  level,
  language,
  onCollectKey,
  onNextLevel,
  onTakeDamage,
  onEnterHouse,
  onSetBedNear,
  onToggleHide,
  onIkeaOrderComplete,
  onIkeaLookBack,
  onIkeaRasmusSeated,
  onIkeaNear,
  onIkeaInteract,
  onIkeaChooseDrink,
  onSelmaStepResult,
  onSoniaNear,
  onSoniaOpen,
  soniaMotion,
  onWakeAstrid,
  onUpdateHideTimer,
  mobileMovement,
  mobileRotation
}) {
  const [candyPieces, setCandyPieces] = useState([])
  const candyTimerRef = useRef(null)

  const isAstridLevel = level.name === 'Astrid'
  const isKerstinLevel = level.name === 'Kerstin'
  const isIkeaLevel = level.name === 'Rasmus'
  const isSelmaLevel = level.name === 'Selma'
  const isSoniaLevel = level.name === 'Sonia'
  const classroomIntroPhase = gameState.classroomIntroPhase
  const isIntroActive = false

  // IKEA state that the scene reads every frame (Rasmus' phase, progress, lose reason, drinkAsked; the player's
  // movement lock after the wrong drink). It goes through this ref, not through props: props reach the Canvas'
  // children only with the Canvas' own React root's commit, which R3F schedules asynchronously and which can land a
  // frame or more after this render (on the frozen test clock a whole advance() later, so Rasmus' attack started late
  // in CI). The mirror is written during this render, before any child mounts or any later frame, and holds plain
  // values only; the object identity never changes.
  const ikeaLive = useRef({ ikeaPhase: null, progress: 0, loseReason: null, drinkAsked: false, frozen: false })
  if (isIkeaLevel) {
    Object.assign(ikeaLive.current, {
      ikeaPhase: gameState.ikeaPhase,
      progress: 1 - gameState.ikeaTimeLeft / IKEA_ORDER_SECONDS,
      loseReason: gameState.ikeaLoseReason,
      drinkAsked: gameState.ikeaDrinkAsked,
      // After the wrong drink Rasmus runs at the player and the player cannot walk away (the view still turns;
      // isLocked would reset the position).
      frozen: gameState.ikeaPhase === 'lost' && gameState.ikeaLoseReason === 'wrongDrink',
    })
  }

  // Selma's state for the scene (Selma.jsx reads it every frame), mirrored during this render for the same reason as ikeaLive.
  const selmaLive = useRef({ selmaPhase: null, selmaNail: 0, selmaStep: SELMA_STEPS[0], selmaMistakes: 0 })
  if (isSelmaLevel) {
    Object.assign(selmaLive.current, {
      selmaPhase: gameState.selmaPhase,
      selmaNail: gameState.selmaNail,
      selmaStep: gameState.selmaStep,
      selmaMistakes: gameState.selmaMistakes,
    })
  }

  // Sonia's state for the chase (SoniaChaser.jsx reads it every frame), mirrored during this render for the same reason as ikeaLive.
  const soniaLive = useRef({ soniaPhase: null, wrongDoors: 0 })
  if (isSoniaLevel) {
    Object.assign(soniaLive.current, { soniaPhase: gameState.soniaPhase, wrongDoors: gameState.soniaTriedDoors.length })
  }

  // Spawn candy 10s after level start (3s after shots fire at 7s)
  // Timer stored in ref so phase changes don't cancel it
  useEffect(() => {
    if (isKerstinLevel && classroomIntroPhase === 'shots' && candyPieces.length === 0 && !candyTimerRef.current) {
      candyTimerRef.current = setTimer(() => {
        candyTimerRef.current = null
        setCandyPieces(CANDY_POSITIONS.map(p => ({ ...p, eaten: false, collectedByPlayer: false })))
      }, 3000)
    }
    if (!isKerstinLevel || classroomIntroPhase === null || classroomIntroPhase === 'seated') {
      clearTimer(candyTimerRef.current)
      candyTimerRef.current = null
      setCandyPieces([])
    }
  }, [isKerstinLevel, classroomIntroPhase])

  // Fail if all candy eaten before player gets any — only after Kerstin has entered
  useEffect(() => {
    if (candyPieces.length === 0) return
    if (classroomIntroPhase !== 'active') return
    const playerHas = candyPieces.some(p => p.collectedByPlayer)
    const anyLeft = candyPieces.some(p => !p.eaten && !p.collectedByPlayer)
    if (!anyLeft && !playerHas) {
      onTakeDamage(100)
    }
  }, [candyPieces, classroomIntroPhase, onTakeDamage])

  const handleCandyEaten = useCallback((id) => {
    setCandyPieces(prev => prev.map(p => p.id === id ? { ...p, eaten: true } : p))
  }, [])

  const handleCandyCollected = useCallback((id) => {
    setCandyPieces(prev => prev.map(p => p.id === id ? { ...p, collectedByPlayer: true } : p))
    onCollectKey()
  }, [onCollectKey])

  // IKEA level (the serve / drink props are placeholders, see DrinkStation, DrinkMenu, CarriedItem, IkeaServing)
  if (isIkeaLevel) {
    const ikeaPhase = gameState.ikeaPhase
    // The player is locked at the kiosk until the order is done, free to walk around afterwards.
    const ikeaLocked = ikeaPhase === 'intro' || ikeaPhase === 'ordering'
    const ikeaServing = ikeaPhase === 'serve' || ikeaPhase === 'drink' || ikeaPhase === 'deliverDrink'
    return (
      <>
        <Canvas
          shadows
          dpr={CANVAS_DPR}
          frameloop={CANVAS_FRAMELOOP}
          gl={CANVAS_GL}
          onCreated={onCanvasCreated}
          camera={{ fov: 75, position: PLAYER_START }}
        >
          <Lighting variant="ikea" />
          <Suspense fallback={null}>
            <IkeaStore />
            <Rasmus live={ikeaLive} onSeated={onIkeaRasmusSeated} />
            <DrinkStation active={ikeaPhase === 'drink'} drinkAsked={gameState.ikeaDrinkAsked} />
            <IkeaServing ikeaPhase={ikeaPhase} carrying={gameState.ikeaCarrying} />
            <CarriedItem carrying={gameState.ikeaCarrying} />
            {ikeaServing && <IkeaInteraction onNear={onIkeaNear} onInteract={onIkeaInteract} />}
            <OrderKiosk
              ikeaPhase={ikeaPhase}
              ikeaTimeLeft={gameState.ikeaTimeLeft}
              language={language}
              lookingBack={gameState.ikeaLookingBack}
              onOrderComplete={onIkeaOrderComplete}
              onLookBack={onIkeaLookBack}
            />
            {ikeaPhase === 'intro' ? (
              <IkeaIntroCamera />
            ) : (
              <Player
                mobileMovement={mobileMovement}
                mobileRotation={mobileRotation}
                isLocked={ikeaLocked}
                startPosition={PLAYER_START}
                startYaw={PLAYER_START_YAW}
                lookBack={gameState.ikeaLookingBack}
                bounds={IKEA_BOUNDS}
                colliders={IKEA_COLLIDERS}
                lock={ikeaLive}
              />
            )}
            <ColliderDebug colliders={IKEA_COLLIDERS} />
            <TestModeProbe />
          </Suspense>
          <HorrorEffects />
        </Canvas>
        <DrinkMenu open={ikeaPhase === 'drink' && gameState.ikeaMenuOpen} language={language} onChoose={onIkeaChooseDrink} />
      </>
    )
  }

  // Selma level: starts in her room, no key, no door, no chase. SelmaRoom and Selma are the 3D (BENG-175, Selma reads the
  // state through selmaLive); the timing UI (SelmaTiming, BENG-176) reports through onSelmaStepResult(hit), the HUD
  // (SelmaStatus) is in UI.jsx.
  if (isSelmaLevel) {
    return (
      <>
        <Canvas
          shadows
          dpr={CANVAS_DPR}
          frameloop={CANVAS_FRAMELOOP}
          gl={CANVAS_GL}
          onCreated={onCanvasCreated}
          camera={{ fov: 75, position: SELMA_PLAYER_START }}
        >
          <Lighting variant="selma" />
          <Suspense fallback={null}>
            <SelmaRoom />
            <Selma live={selmaLive} />
            <Player
              mobileMovement={mobileMovement}
              mobileRotation={mobileRotation}
              startPosition={SELMA_PLAYER_START}
              startYaw={SELMA_PLAYER_START_YAW}
              bounds={SELMA_BOUNDS}
              keyYaw={false}
              colliders={SELMA_COLLIDERS}
            />
            <ColliderDebug colliders={SELMA_COLLIDERS} />
            <TestModeProbe />
          </Suspense>
          <HorrorEffects />
        </Canvas>
        <SelmaTiming gameState={gameState} language={language} onStepResult={onSelmaStepResult} />
      </>
    )
  }

  // Sonia level: the gymnastics hall with four doors (SoniaHall draws the clues of the correct door; which door and how strongly
  // is decided by soniaClueProps in SoniaClues.jsx), Sonia's chase (SoniaChaser runs the cycle and carries the figure, Sonia.jsx),
  // her voice (SoniaSound) and the door interaction.
  if (isSoniaLevel) {
    return (
      <Canvas
        shadows
        dpr={CANVAS_DPR}
        frameloop={CANVAS_FRAMELOOP}
        gl={CANVAS_GL}
        onCreated={onCanvasCreated}
        camera={{ fov: 75, position: SONIA_PLAYER_START }}
      >
        <Lighting variant="sonia" />
        <Suspense fallback={null}>
          <SoniaHall
            triedDoors={gameState.soniaTriedDoors}
            openDoor={gameState.soniaPhase === 'won' ? gameState.soniaCorrectDoor : null}
            {...soniaClueProps({ correctDoor: gameState.soniaCorrectDoor, phase: gameState.soniaPhase })}
          />
          <SoniaSound motion={soniaMotion} phase={gameState.soniaPhase} language={language} />
          <SoniaChaser live={soniaLive} motion={soniaMotion} speed={level.speed} onCatchPlayer={onTakeDamage} />
          <SoniaInteraction onNear={onSoniaNear} onOpen={onSoniaOpen} />
          <Player
            mobileMovement={mobileMovement}
            mobileRotation={mobileRotation}
            startPosition={SONIA_PLAYER_START}
            startYaw={SONIA_PLAYER_START_YAW}
            bounds={SONIA_BOUNDS}
            keyYaw={false}
            colliders={SONIA_COLLIDERS}
          />
          <ColliderDebug colliders={SONIA_COLLIDERS} />
          <TestModeProbe />
        </Suspense>
        <HorrorEffects />
      </Canvas>
    )
  }

  // Classroom level
  if (isKerstinLevel) {
    return (
      <Canvas
        shadows
        dpr={CANVAS_DPR}
        frameloop={CANVAS_FRAMELOOP}
        gl={CANVAS_GL}
        onCreated={onCanvasCreated}
        camera={{ fov: 75, position: CLASSROOM_START }}
      >
        <Lighting variant="classroom" />
        {PARTICLES_ENABLED && <Dust flashlight={CLASSROOM_LIGHTING.flashlight} base={0.1} />}
        {PARTICLES_ENABLED && <Bursts />}

        <Suspense fallback={null}>
          <Classroom />

          <ClassroomNPCs
            panicPhase={classroomIntroPhase}
            candyPieces={candyPieces}
            onCandyEaten={handleCandyEaten}
          />

          {candyPieces.length > 0 && !gameState.hasKey && (
            <Candy pieces={candyPieces} onCollectedByPlayer={handleCandyCollected} />
          )}

          {classroomIntroPhase === 'active' && (
            <Character
              level={level}
              onCatchPlayer={onTakeDamage}
              language={language}
              startPosition={[6, 1, 3]}
            />
          )}

          {classroomIntroPhase === 'active' && (
            <ClassroomExit hasKey={gameState.hasKey} onExit={onNextLevel} />
          )}

          <Player
            mobileMovement={mobileMovement}
            mobileRotation={mobileRotation}
            isLocked={isIntroActive}
            startPosition={CLASSROOM_START}
            startYaw={CLASSROOM_START_YAW}
            inClassroom={true}
            colliders={CLASSROOM_COLLIDERS}
          />
          <ColliderDebug colliders={CLASSROOM_COLLIDERS} />
          <TestModeProbe />
        </Suspense>
        <HorrorEffects />
      </Canvas>
    )
  }

  // Outdoor levels. Inside Astrid's house the interior walls and furniture are solid, outside the house itself is.
  const insideAstridHouse = isAstridLevel && gameState.isInsideHouse
  const outdoorColliders = insideAstridHouse ? HOUSE_INTERIOR_COLLIDERS : OUTDOOR_COLLIDERS
  return (
    <Canvas
      shadows
      dpr={CANVAS_DPR}
      frameloop={CANVAS_FRAMELOOP}
      gl={CANVAS_GL}
      onCreated={onCanvasCreated}
      camera={{ fov: 75, position: [0, 1.6, 15] }}
    >
      <Sky sunPosition={[100, -10, 100]} turbidity={10} rayleigh={0.5} />
      <Lighting variant={gameState.isInsideHouse && isAstridLevel ? 'houseInterior' : 'outdoor'} />
      {PARTICLES_ENABLED && gameState.isInsideHouse && isAstridLevel && <Dust />}
      {PARTICLES_ENABLED && <Bursts />}

      <Suspense fallback={null}>
        <Ground />

        {isAstridLevel && gameState.isInsideHouse ? (
          <>
            <HouseInterior />
            <Furniture position={HOUSE_FURNITURE.sofa} type="sofa" />
            <Furniture position={HOUSE_FURNITURE.bookshelf} type="bookshelf" />
            <Furniture position={HOUSE_FURNITURE.table} type="table" />
            <Furniture position={HOUSE_FURNITURE.bed} type="bed" />
            <BedInteraction hiding={gameState.isHiding} onNear={onSetBedNear} onToggle={onToggleHide} />
            <Character
              level={level}
              onCatchPlayer={onTakeDamage}
              isAstridLevel={true}
              astridAwake={gameState.astridAwake}
              onWakeAstrid={onWakeAstrid}
              isPlayerHiding={gameState.isHiding}
              hideTimer={gameState.hideTimer}
              onUpdateHideTimer={onUpdateHideTimer}
              language={language}
            />
          </>
        ) : (
          <>
            <House
              onEnter={isAstridLevel ? onEnterHouse : onNextLevel}
              hasKey={gameState.hasKey}
              isAstridLevel={isAstridLevel}
            />
            {PARTICLES_ENABLED && <Ash />}
            {!gameState.hasKey && !isAstridLevel && <Key onCollect={onCollectKey} />}
            {!isAstridLevel && <Character level={level} onCatchPlayer={onTakeDamage} language={language} />}
            {isAstridLevel && (
              <Character
                level={level}
                onCatchPlayer={onTakeDamage}
                isAstridLevel={true}
                astridAwake={false}
                isSleeping={!gameState.isInsideHouse}
                language={language}
              />
            )}
          </>
        )}

        <Player
          key={insideAstridHouse ? 'house' : 'outdoors'} // remount on entering: Player sets its start pose once per mount
          mobileMovement={mobileMovement}
          mobileRotation={mobileRotation}
          startPosition={insideAstridHouse ? HOUSE_ENTRY_POSE.position : null}
          startYaw={insideAstridHouse ? HOUSE_ENTRY_POSE.yaw : 0}
          pose={isAstridLevel && gameState.isInsideHouse && gameState.isHiding ? { ...UNDER_BED_POSE, locked: true } : null}
          colliders={outdoorColliders}
        />
        <ColliderDebug colliders={outdoorColliders} />
        <TestModeProbe />
      </Suspense>
      <HorrorEffects />
    </Canvas>
  )
}

export default Game
