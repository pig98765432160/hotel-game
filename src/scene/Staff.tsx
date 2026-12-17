import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import { CapsuleCollider, RigidBody } from '@react-three/rapier'
import { create } from 'zustand'
import { ROOMS, isOnCounter, useGame } from '../store'
import { useGuests } from '../guests'
import { labelTexture } from './labelTexture'
import { useDialogue } from '../dialogue'
import { Swappable } from './Swappable'
import { Character, type Look } from './Character'
import { STAFF_MODELS } from './KenneyCharacter'
import { playOuch, playRegister } from '../sound'

type TaskKind = 'phone' | 'form' | 'cash'
type StaffId = 'ale' | 'mei'

interface StaffConfig {
  id: StaffId
  name: string
  position: [number, number, number]
  body: string
  cap: string
  /** 每種工作要花幾秒；沒有列的就不會做 */
  speed: Partial<Record<TaskKind, number>>
  slacker: boolean
}

export const STAFF: StaffConfig[] = [
  { id: 'ale', name: '阿雷', position: [-2.5, 0, -3.95], body: '#6c8ebf', cap: '#e4572e', speed: { phone: 6, form: 8, cash: 4 }, slacker: true },
  { id: 'mei', name: '小美', position: [2.3, 0, -3.95], body: '#e58fb0', cap: '#ffffff', speed: { phone: 2, cash: 1.5 }, slacker: false },
]

/** 派阿雷去客房：走過去（看樓層）＋處理；有機會半路偷懶 */
export interface Errand {
  taskId: string
  room: string
  text: string
  /** 處理好的時間（simTime） */
  doneAt: number
  /** 出發的時間 */
  startAt: number
  /** 這趟會偷懶（在走廊睡著） */
  slack: boolean
}

interface StaffState {
  state: 'idle' | 'working' | 'slacking' | 'sulking' | 'away'
  errand?: Errand | null
  task: { kind: TaskKind; target: string; left: number; total: number } | null
  until: number
  line: string | null
  lineUntil: number
}

const initial = (): StaffState => ({ state: 'idle', task: null, until: 0, line: null, lineUntil: 0 })

export const useStaff = create<Record<StaffId, StaffState>>(() => ({ ale: initial(), mei: initial() }))
const claimed = new Set<string>()
/** 給 Interaction 播被打的晃動 */
export const staffHitFx: Record<StaffId, number> = { ale: -10, mei: -10 }

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const SLACK_LINES = ['手機遊戲正在打王……', 'Zzz……', '等我一下，我在回訊息', '今天好累喔……', '（偷看漫畫中）']

function patch(id: StaffId, p: Partial<StaffState>) {
  useStaff.setState({ [id]: { ...useStaff.getState()[id], ...p } } as Partial<Record<StaffId, StaffState>>)
}
function say(id: StaffId, line: string, seconds = 3) {
  patch(id, { line, lineUntil: useGame.getState().simTime + seconds })
  useDialogue.getState().speak(STAFF.find((c) => c.id === id)!.name, line, 0, seconds + 0.5)
}

export function hitStaff(id: StaffId, how: 'punch' | 'throw') {
  const s = useStaff.getState()[id]
  const now = useGame.getState().simTime
  if (s.state === 'away') return
  staffHitFx[id] = performance.now() / 1000
  playOuch()
  if (s.task) claimed.delete(s.task.target)
  if (s.state === 'slacking') {
    patch(id, { state: 'idle', task: null })
    say(id, how === 'punch' ? '好啦好啦，在做了……' : '哇！好好好我起來了', 3)
    return
  }
  const lines = id === 'mei' ? ['你幹嘛打我？我很認真欸！'] : ['我又沒偷懶！', '很痛欸！我要跟老闆說', '你再打我我就罷工喔', '我明明在做事……']
  patch(id, { state: 'sulking', task: null, until: now + (id === 'mei' ? 3 : 5) })
  say(id, pick(lines), 3)
}

/** 派阿雷去處理客房任務；回傳要給玩家看的話 */
export function dispatchAle(taskId?: string): string {
  const game = useGame.getState()
  const s = useStaff.getState().ale
  if (s.state === 'away') return `阿雷已經去 ${s.errand?.room ?? '樓上'} 了`
  if (s.state === 'slacking') return '阿雷在偷懶，沒聽到（先巴他一下）'
  if (s.state === 'sulking') return '阿雷在鬧脾氣，等一下再叫他'
  // 烤肉要沒收爐子，阿雷不敢去
  const pool = game.tasks.filter((t) => t.target !== 'grill')
  const task = taskId ? pool.find((t) => t.id === taskId) : [...pool].sort((a, b) => a.deadline - b.deadline)[0]
  if (!task) return taskId ? '這件阿雷沒辦法處理' : '現在沒有客房的事可以派'
  if (s.task) claimed.delete(s.task.target)
  const floor = ROOMS.find((r) => r.id === task.room)?.floorIndex ?? 1
  // 走過去：每層 6 秒；處理 8 秒。訓練過的阿雷比較不會偷懶
  const travel = 10 + floor * 6 + 8
  const slack = Math.random() < (game.upgrades.training ? 0.1 : 0.25)
  patch('ale', { state: 'away', task: null, errand: { taskId: task.id, room: task.room, text: task.text, startAt: game.simTime, doneAt: game.simTime + travel, slack } })
  say('ale', pick(['好啦我去～', `${task.room} 是吧，交給我`, '又是我喔……好啦']), 2.5)
  return `派阿雷去 ${task.room}（約 ${Math.round(travel)} 秒）`
}

function findTask(cfg: StaffConfig): { kind: TaskKind; target: string } | null {
  const game = useGame.getState()
  if (cfg.speed.phone && game.phone.ringing && !claimed.has('phone')) return { kind: 'phone', target: 'phone' }
  if (cfg.speed.form) {
    const desk = useGuests.getState().guests.find((g) => g.state === 'desk' && g.formId && !claimed.has(g.formId))
    if (desk?.formId) return { kind: 'form', target: desk.formId }
  }
  if (cfg.speed.cash) {
    const cash = game.items.find((i) => i.kind === 'cash' && isOnCounter(i) && !claimed.has(i.id))
    if (cash) return { kind: 'cash', target: cash.id }
  }
  return null
}

function stillValid(kind: TaskKind, target: string) {
  const game = useGame.getState()
  if (kind === 'phone') return game.phone.ringing
  const item = game.items.find((i) => i.id === target)
  return !!item && isOnCounter(item)
}

function perform(cfg: StaffConfig, kind: TaskKind, target: string) {
  const game = useGame.getState()
  if (kind === 'phone') game.answerCall(cfg.name)
  else if (kind === 'form') {
    const b = game.collectForm(target)
    if (b) game.showToast(`${cfg.name}收下了${b.guest}的訂房單`)
  } else {
    const v = game.deposit(target)
    if (v) playRegister()
  }
}

function StaffLogic({ cfg }: { cfg: StaffConfig }) {
  useFrame((_, rawDt) => {
    const game = useGame.getState()
    if (!game.simRunning() || game.panel === 'dayEnd') return
    const dt = Math.min(rawDt, 0.1)
    const s = useStaff.getState()[cfg.id]
    const now = game.simTime
    const slackChance = game.upgrades.training ? 0.12 : 0.25

    switch (s.state) {
      case 'away': {
        const e = s.errand
        if (!e) {
          patch(cfg.id, { state: 'idle' })
          break
        }
        const task = game.tasks.find((t) => t.id === e.taskId)
        // 你自己先處理好了：阿雷白跑一趟
        if (!task) {
          patch(cfg.id, { state: 'idle', errand: null })
          say(cfg.id, pick(['我到了才發現你已經弄好了……', '白跑一趟，我的腿……']), 3)
          break
        }
        if (now < e.doneAt) break
        if (e.slack) {
          // 偷懶：在走廊睡著，任務沒做，過一陣子才回來
          patch(cfg.id, { state: 'sulking', errand: null, until: now + 8 })
          game.showToast(`阿雷在 ${e.room[0]}F 走廊睡著了！${e.room}「${e.text}」還沒處理，快去！`)
          useGame.setState({ tasks: game.tasks.map((t) => (t.id === e.taskId ? { ...t, deadline: Math.max(t.deadline, now + 25) } : t)) })
          break
        }
        useGame.setState({ tasks: game.tasks.filter((t) => t.id !== e.taskId) })
        patch(cfg.id, { state: 'idle', errand: null })
        game.showToast(pick([`阿雷處理好 ${e.room}「${e.text}」了（小費被他收走了）`, `阿雷搞定 ${e.room}！他說客人給了小費，但沒有要分你`]))
        say(cfg.id, pick(['搞定～我回來了', '樓梯好多喔……', '客人說我比你帥']), 3)
        break
      }
      case 'slacking':
      case 'sulking':
        if (now > s.until) {
          patch(cfg.id, { state: 'idle' })
          if (s.state === 'slacking') say(cfg.id, '嗯？有事喔？', 2)
        }
        break
      case 'working': {
        const t = s.task
        if (!t || !stillValid(t.kind, t.target)) {
          if (t) claimed.delete(t.target)
          patch(cfg.id, { state: 'idle', task: null })
          break
        }
        const left = t.left - dt
        if (left <= 0) {
          claimed.delete(t.target)
          perform(cfg, t.kind, t.target)
          patch(cfg.id, { state: 'idle', task: null })
        } else patch(cfg.id, { task: { ...t, left } })
        break
      }
      case 'idle': {
        const found = findTask(cfg)
        const slack = cfg.slacker && (found ? Math.random() < slackChance * dt * 2 : Math.random() < 0.01 * dt)
        if (slack) {
          // 偷懶不出聲（頭上有 Zzz）；點他／巴他才會講話
          patch(cfg.id, { state: 'slacking', until: now + 15 + Math.random() * 10, line: pick(SLACK_LINES), lineUntil: now + 4 })
        } else if (found && Math.random() < dt * 2) {
          const total = cfg.speed[found.kind]!
          claimed.add(found.target)
          patch(cfg.id, { state: 'working', task: { ...found, left: total, total } })
        }
        break
      }
    }
  })
  return null
}

function StaffBubble({ id }: { id: StaffId }) {
  const s = useStaff((x) => x[id])
  const tick = useGame((g) => Math.floor(g.simTime * 2) / 2)
  // 台詞顯示在畫面下方的對話框；頭上只留小圖示
  // 頭上只在偷懶時顯示 Zzz；講話內容在畫面下方對話框
  const line = s.state === 'slacking' ? 'Zzz' : null
  void tick
  const progress = s.state === 'working' && s.task ? 1 - s.task.left / s.task.total : null
  return (
    <Billboard position={[0, 2.05, 0]}>
      {line && (
        <mesh position={[0, 0.3, 0]}>
          <planeGeometry args={[0.42, 0.26]} />
          <meshBasicMaterial map={labelTexture(line, { bg: s.state === 'slacking' ? '#ffe08a' : '#ffffff', fg: '#222', width: 168, height: 104, font: 64 })} toneMapped={false} />
        </mesh>
      )}
      {progress !== null && (
        <>
          <mesh>
            <planeGeometry args={[0.62, 0.09]} />
            <meshBasicMaterial color="#222" />
          </mesh>
          <mesh position={[(-0.6 * (1 - progress)) / 2, 0, 0.001]} scale={[Math.max(0.001, progress), 1, 1]}>
            <planeGeometry args={[0.6, 0.07]} />
            <meshBasicMaterial color="#42a5f5" />
          </mesh>
        </>
      )}
    </Billboard>
  )
}

function StaffBody({ cfg }: { cfg: StaffConfig }) {
  const look = useRef<THREE.Group>(null)
  const phone = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const g = look.current
    if (!g) return
    const s = useStaff.getState()[cfg.id]
    const since = performance.now() / 1000 - staffHitFx[cfg.id]
    g.rotation.z = since < 0.6 ? Math.sin(since * 30) * (0.6 - since) * 0.5 : 0
    // 偷懶時低頭滑手機、慢慢晃
    g.rotation.x = s.state === 'slacking' ? 0.25 + Math.sin(clock.elapsedTime * 1.5) * 0.05 : 0
    if (phone.current) phone.current.visible = s.state === 'slacking'
  })
  const userData = { staffId: cfg.id }
  const slacking = useStaff((s) => s[cfg.id].state === 'slacking')
  const away = useStaff((s) => s[cfg.id].state === 'away')
  const appearance = useMemo<Look>(
    () => ({
      outfit: cfg.body,
      pants: '#2b2b33',
      skin: cfg.id === 'ale' ? '#e8b98f' : '#f6d2b5',
      hair: cfg.id === 'ale' ? '#2b1d16' : '#4a3020',
      hairStyle: cfg.id === 'ale' ? 4 : 2,
      hat: null,
      glasses: false,
      sleepy: cfg.slacker,
      uniform: { vest: cfg.body, tie: '#b22222', cap: cfg.cap, name: cfg.name },
      // 阿雷是男生、小美是女生
      model: STAFF_MODELS[cfg.id],
      pose: slacking ? 'holding-right' : undefined,
    }),
    [cfg, slacking],
  )
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={cfg.position}
      userData={userData}
      onCollisionEnter={({ other }) => {
        if (!other.rigidBodyObject?.userData?.itemId) return
        useGame.getState().itemHitPerson(other.rigidBodyObject.userData.itemId as string)
        if (performance.now() / 1000 - staffHitFx[cfg.id] < 0.5) return
        hitStaff(cfg.id, 'throw')
      }}
    >
      {/* 碰撞箱比身體窄一點，站在櫃台正後方，後面留走道 */}
      <CapsuleCollider args={[0.6, 0.24]} position={[0, 0.85, 0]} />
      <group ref={look} userData={userData} visible={!away}>
        <Swappable id={cfg.id === 'ale' ? 'staff-ale' : 'staff-mei'} userData={userData}>
          <Character look={appearance} phone={slacking} />
          <mesh position={[-0.1, 1.12, 0.196]} userData={userData}>
            <planeGeometry args={[0.15, 0.055]} />
            <meshBasicMaterial map={labelTexture(cfg.name, { bg: '#f4e2a8', fg: '#222', width: 200, height: 80, font: 56 })} />
          </mesh>
        </Swappable>
        <mesh ref={phone} position={[0.2, 1.12, 0.42]} rotation={[-0.9, 0, 0]} visible={false}>
          <boxGeometry args={[0.08, 0.15, 0.015]} />
          <meshStandardMaterial color="#111" emissive="#3a6cff" emissiveIntensity={0.6} />
        </mesh>
      </group>
      <StaffBubble id={cfg.id} />
    </RigidBody>
  )
}

export function Staff() {
  const hasMei = useGame((s) => s.upgrades.mei > 0)
  return (
    <>
      {STAFF.filter((c) => c.id === 'ale' || hasMei).map((cfg) => (
        <group key={cfg.id}>
          <StaffLogic cfg={cfg} />
          <StaffBody cfg={cfg} />
        </group>
      ))}
    </>
  )
}

/** 新的一天：同事回到待命狀態 */
export function resetStaff() {
  claimed.clear()
  useStaff.setState({ ale: initial(), mei: initial() })
}
