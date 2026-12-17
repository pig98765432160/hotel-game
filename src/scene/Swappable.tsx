import { Component, Suspense, useMemo, type ReactNode } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { MODELS, type ModelEntry, type ModelId } from '../assets/manifest'

/** 模型載入失敗時退回灰盒，不讓整個遊戲壞掉 */
class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.warn('模型載入失敗，改用灰盒：', error)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** [寬, 深, 高?]：把模型縮放到跟灰盒一樣大（原點在地面中心）；沒給高度就照寬深的平均比例 */
export type Fit = [number, number] | [number, number, number]

function GltfModel({ entry, userData, fit }: { entry: ModelEntry & { url: string }; userData?: Record<string, unknown>; fit?: Fit }) {
  const { scene } = useGLTF(entry.url)
  const object = useMemo(() => {
    const c = clone(scene)
    c.traverse((o) => {
      Object.assign(o.userData, userData)
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    if (!fit) return c
    const [fw, fd, fh] = fit
    // 先轉到灰盒的方向，再量大小、縮放、把底部中心對到原點
    const wrap = new THREE.Group()
    c.rotation.y = entry.rotationY ?? 0
    wrap.add(c)
    wrap.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(wrap)
    const size = box.getSize(new THREE.Vector3())
    const sx = fw / Math.max(size.x, 1e-3)
    const sz = fd / Math.max(size.z, 1e-3)
    const sy = fh ? fh / Math.max(size.y, 1e-3) : (sx + sz) / 2
    const center = box.getCenter(new THREE.Vector3())
    c.position.set(-center.x, -box.min.y, -center.z)
    wrap.scale.set(sx, sy, sz)
    const outer = new THREE.Group()
    outer.add(wrap)
    return outer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, userData, fit?.[0], fit?.[1], fit?.[2], entry.rotationY])
  if (fit) return <primitive object={object} />
  return <primitive object={object} scale={entry.scale ?? 1} position={entry.position ?? [0, 0, 0]} rotation-y={entry.rotationY ?? 0} />
}

/**
 * 可以替換的外觀：manifest 裡有填模型網址就用模型，否則用 children（灰盒造型）。
 * userData 會複製到模型的每個節點上，點擊、拿取等互動才會照常運作。
 */
export function Swappable({ id, children, userData, fit }: { id: ModelId; children: ReactNode; userData?: Record<string, unknown>; fit?: Fit }) {
  const entry: ModelEntry | undefined = MODELS[id]
  // manifest 沒登記的（新物品）就用灰盒造型，不要整個畫面當掉
  if (!entry?.url) return <>{children}</>
  return (
    <Fallback fallback={children}>
      <Suspense fallback={children}>
        <GltfModel entry={entry as ModelEntry & { url: string }} userData={userData} fit={fit} />
      </Suspense>
    </Fallback>
  )
}
