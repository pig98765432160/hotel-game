import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

/** Kenney Mini Characters（CC0） */
const MC = (n: string) => `/models/mini-characters/character-${n}.glb`
/** 員工專用，不給客人用（免得撞臉） */
export const STAFF_MODELS = { ale: MC('male-e'), mei: MC('female-c') }
export const MALE_MODELS = 'abcdfg'.split('').map((c) => MC(`male-${c}`))
export const FEMALE_MODELS = 'abdef'.split('').map((c) => MC(`female-${c}`))
export const GUEST_MODELS = [...MALE_MODELS, ...FEMALE_MODELS]

const HEIGHT = 1.7
/** Kenney Mini 是大頭比例（頭佔 57%），飯店裡看起來太擠：拉長腿和身體、縮小頭 */
const TWEAK = { legs: 1.9, torso: 1.4, head: 0.66 }
const v = new THREE.Vector3()

/**
 * 有骨架動畫的角色模型：依移動速度在 idle／walk 之間淡入淡出；
 * pose 可以指定特別動作（例如偷懶時 'sit'）。原點在腳底、面向 +z。
 */
export function KenneyCharacter({ url, pose, userData }: { url: string; pose?: string; userData?: Record<string, unknown> }) {
  const { scene, animations } = useGLTF(url)
  const root = useRef<THREE.Group>(null)
  const { object, mixer, actions, scale, tweak, rig, rootY } = useMemo(() => {
    const object = clone(scene)
    object.traverse((o) => {
      Object.assign(o.userData, userData)
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
        // 蒙皮網格的包圍盒會隨動畫跑掉，關掉裁切免得角色突然不見
        o.frustumCulled = false
      }
    })
    const bone = (n: string) => object.getObjectByName(n) as THREE.Bone | undefined
    const rig = { root: bone('root'), legs: [bone('leg-left'), bone('leg-right')], torso: bone('torso'), head: bone('head') }
    const rootY = rig.root?.position.y ?? 0
    const lift = (rig.legs[0]?.position.y ?? 0) * (TWEAK.legs - 1)
    const tweak = () => {
      if (rig.root) rig.root.position.y = rootY + lift
      for (const l of rig.legs) l?.scale.set(1, TWEAK.legs, 1)
      rig.torso?.scale.set(1, TWEAK.torso, 1)
      rig.head?.scale.set(TWEAK.head, TWEAK.head / TWEAK.torso, TWEAK.head)
    }
    tweak()
    object.updateMatrixWorld(true)
    // 用蒙皮後的實際形狀量高度
    const box = new THREE.Box3()
    const inv = object.matrixWorld.clone().invert()
    object.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh) return
      m.computeBoundingBox()
      box.union(m.boundingBox!.clone().applyMatrix4(m.matrixWorld).applyMatrix4(inv))
    })
    if (box.isEmpty()) box.setFromObject(object)
    const scale = HEIGHT / Math.max(box.max.y - box.min.y, 1e-3)
    const mixer = new THREE.AnimationMixer(object)
    const actions = new Map<string, THREE.AnimationAction>()
    for (const clip of animations) actions.set(clip.name, mixer.clipAction(clip))
    return { object, mixer, actions, scale, tweak, rig, rootY }
  }, [scene, animations, userData])
  const st = useMemo(() => ({ last: new THREE.Vector3(NaN, 0, 0), current: '' as string, speed: 0 }), [])

  const play = (name: string) => {
    if (st.current === name) return
    const next = actions.get(name) ?? actions.get('idle')
    if (!next) return
    const prev = actions.get(st.current)
    next.reset().setEffectiveWeight(1).fadeIn(0.2).play()
    prev?.fadeOut(0.2)
    st.current = name
  }

  useEffect(() => {
    play(pose ?? 'idle')
    return () => {
      mixer.stopAllAction()
      // StrictMode 會先卸載再掛一次：清掉記錄，下次才會真的重新播放
      st.current = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mixer])

  useFrame((_, dt) => {
    const g = root.current
    if (!g || dt <= 0) return
    g.getWorldPosition(v)
    const raw = Number.isNaN(st.last.x) ? 0 : Math.hypot(v.x - st.last.x, v.z - st.last.z) / Math.min(dt, 0.1)
    st.last.copy(v)
    st.speed += (raw - st.speed) * Math.min(1, dt * 10)
    const want = pose ?? (st.speed > 2.6 ? 'sprint' : st.speed > 0.25 ? 'walk' : 'idle')
    play(want)
    const walk = actions.get('walk')
    if (walk) walk.timeScale = Math.max(0.6, Math.min(1.6, st.speed / 1.4))
    // 動畫若沒有 root 位移軌道，先還原再加，避免每格累加
    if (rig.root) rig.root.position.y = rootY
    mixer.update(Math.min(dt, 0.1))
    tweak()
  })

  return (
    <group ref={root}>
      <primitive object={object} scale={scale} />
    </group>
  )
}

GUEST_MODELS.forEach((u) => useGLTF.preload(u))
Object.values(STAFF_MODELS).forEach((u) => useGLTF.preload(u))
