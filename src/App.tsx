import { TutorialArrow } from './scene/TutorialArrow'
import { Canvas } from '@react-three/fiber'
import { KeyboardControls } from '@react-three/drei'
import { Physics } from '@react-three/rapier'
import { Suspense, useEffect } from 'react'
import { Hotel } from './scene/Hotel'
import { Player } from './scene/Player'
import { Items } from './scene/Items'
import { CameraRig } from './scene/Hands'
import { Interaction } from './scene/Interaction'
import { Elevator } from './scene/Elevator'
import { Guests } from './scene/Guests'
import { Staff } from './scene/Staff'
import { FireCrew } from './scene/FireCrew'
import { Events } from './scene/Events'
import { Doors } from './scene/Doors'
import { HUD, closePanelAndResume } from './ui/HUD'
import { closeTip } from './ui/FirstTip'
import { useGame } from './store'

const keyMap = [
  { name: 'forward', keys: ['KeyW', 'ArrowUp'] },
  { name: 'backward', keys: ['KeyS', 'ArrowDown'] },
  { name: 'left', keys: ['KeyA', 'ArrowLeft'] },
  { name: 'right', keys: ['KeyD', 'ArrowRight'] },
  { name: 'run', keys: ['ShiftLeft', 'ShiftRight'] },
  { name: 'inspect', keys: ['KeyE'] },
  { name: 'jump', keys: ['Space'] },
]

/** Tab 關掉面板（訂房資料都在櫃台電腦上看） */
function usePanelKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useGame.getState()
      if (s.panel === 'dayEnd') return
      if (e.code === 'Tab') {
        e.preventDefault()
        if (s.panel) closePanelAndResume()
      } else if (e.code === 'KeyP' && s.locked && !s.panel) {
        document.exitPointerLock()
      } else if (e.code === 'Escape' && s.panel) {
        closePanelAndResume()
      } else if (e.code === 'Enter' && s.panel === 'tip') {
        e.preventDefault()
        closeTip()
      } else if (e.code === 'Enter' && s.panel === 'bookings') {
        closePanelAndResume()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

export default function App() {
  usePanelKeys()
  return (
    <KeyboardControls map={keyMap}>
      <Canvas shadows camera={{ fov: 75, near: 0.05, far: 200 }}>
        <color attach="background" args={['#cfe3f0']} />
        <hemisphereLight args={['#fff4e0', '#8a7560', 0.9]} />
        <ambientLight intensity={0.3} />
        <directionalLight
          position={[6, 26, 12]}
          intensity={1.2}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-18}
          shadow-camera-right={18}
          shadow-camera-top={18}
          shadow-camera-bottom={-18}
          shadow-bias={-0.0005}
          shadow-normalBias={0.04}
          shadow-camera-far={60}
        />
        <pointLight position={[0, 3.2, -4.2]} intensity={6} distance={9} color="#ffd9a0" />
        <pointLight position={[0, 6, 3]} intensity={10} distance={14} color="#fff1d6" />
        <Suspense fallback={null}>
          <Physics gravity={[0, -20, 0]} timeStep="vary">
            <Hotel />
            <Elevator />
            <Items />
            <Guests />
            <Staff />
            <FireCrew />
            <TutorialArrow />
            <Events />
            <Doors />
            <Player />
          </Physics>
        </Suspense>
        <CameraRig />
        <Interaction />
      </Canvas>
      <HUD />
    </KeyboardControls>
  )
}
