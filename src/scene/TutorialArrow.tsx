import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { currentStep } from '../tutorial'

/** 教學箭頭：上下跳的黃色箭頭，穿牆也看得到 */
export function TutorialArrow() {
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const s = currentStep()
    const at = s && s !== 'done' ? s.at : undefined
    if (!g.current) return
    g.current.visible = !!at
    if (!at) return
    g.current.position.set(at[0], at[1] + 0.04 + Math.abs(Math.sin(clock.elapsedTime * 5)) * 0.06, at[2])
    g.current.rotation.y = clock.elapsedTime * 2
  })
  return (
    <group ref={g} visible={false}>
      <mesh position={[0, 0.06, 0]} rotation={[Math.PI, 0, 0]} renderOrder={999}>
        <coneGeometry args={[0.06, 0.12, 4]} />
        <meshBasicMaterial color="#ffd23f" depthTest={false} transparent />
      </mesh>
      <mesh position={[0, 0.17, 0]} renderOrder={999}>
        <boxGeometry args={[0.035, 0.11, 0.035]} />
        <meshBasicMaterial color="#ffd23f" depthTest={false} transparent />
      </mesh>
    </group>
  )
}
