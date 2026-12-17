import { giveKeyToGuide, guideStatus } from '../tour'
import { dueWake, wakeCall } from '../wakeup'
import { rushClean } from '../housekeeping'
import { leadDrunk } from '../drunk'
import { dispatchAle } from './Staff'
import { hasMinigame } from '../ui/minigames'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { CRADLE, HUNG, ROOMS, SUPPLY_LABEL, floorIndexAt, useGame, type SupplyKind, type Item } from '../store'
import { useGuests } from '../guests'
import { HALF_THICKNESS } from './Items'
import { handPulse, spray } from './Hands'
import { useElevator } from './Elevator'
import { hitStaff, STAFF } from './Staff'
import { playerMotion } from './Player'
import { isDoorOpen, toggleDoor } from './Doors'
import { FIX_DEFS, type FixTarget } from '../roomLayout'
import { offenseOf } from '../personality'
import { playBell, playPick, playPunch, playRegister, playSpray, playThrow } from '../sound'

const REACH = 2.6
const THROW_SPEED = 13
const FOV_MIN = 30
const FOV_MAX = 80
const SPRAY_RANGE = 5.5

type Target =
  | { type: 'item'; item: Item }
  | { type: 'action'; action: string; hover?: string; floor?: number; taskId?: string; room?: string; obj?: FixTarget }
  | { type: 'surface'; point: THREE.Vector3 }
  | { type: 'guest'; id: string }
  | { type: 'staff'; id: 'ale' | 'mei' }
  | null

function isVisible(o: THREE.Object3D | null) {
  for (let p = o; p; p = p.parent) if (!p.visible) return false
  return true
}

function fireOnMyFloor() {
  const fire = useGame.getState().fire
  return !!fire && fire.floorIndex === floorIndexAt(playerMotion.pos[1])
}

/**
 * 準心提示：只在「現在點下去會發生事」時出現，越短越好。
 * 看得懂的東西（垃圾桶、收銀機、電話……）不特別標字。
 */
/** 這張房卡是不是在櫃台等退房的客人交回來的：是的話回傳那位客人 */
/** 手拿滿了：說手上拿的是什麼、要放哪裡 */
function fullHands() {
  const h = useGame.getState().held()
  if (!h) return '手拿滿了'
  if (h.kind === 'receiver') return '手上拿著電話聽筒！先對著櫃台電話按左鍵掛回去'
  if (h.kind === 'keycard') return `手上拿著 ${h.room} 房卡！先掛回房卡架（或交給客人）`
  if (h.kind === 'cash') return '手上拿著現金！先對著收銀機按左鍵收錢、找錢'
  if (h.kind === 'food') return `手上拿著${h.label}！先送上樓給客人（或放回櫃台）`
  return `手上拿著${h.label}！先放下：對著桌面按左鍵，或右鍵丟掉`
}
/** 這間的開門任務：手上拿的東西對得上的優先，其次是噪音（勸他），再其次第一件 */
function doorTaskFor(room: string | null, held: Item | undefined) {
  const list = useGame.getState().tasks.filter((t) => t.room === room && t.target === 'door')
  return list.find((t) => t.need && held?.kind === t.need) ?? list.find((t) => !t.need) ?? list[0]
}
function checkoutKeyGuest(item: Item) {
  if (item.kind !== 'keycard' || item.held || item.withGuest) return undefined
  const b = useGame.getState().bookings.find((x) => x.room === item.room)
  return b ? useGuests.getState().guests.find((g) => g.bookingId === b.id && g.state === 'checkoutDesk') : undefined
}
/** 客人的房卡還在櫃台上（房卡弄丟的客人沒有，就直接點客人） */
function keyOnCounter(guestId: string) {
  const g = useGuests.getState().guests.find((x) => x.id === guestId)
  const b = g && useGame.getState().bookings.find((x) => x.id === g.bookingId)
  return !!b && useGame.getState().items.some((i) => i.kind === 'keycard' && i.room === b.room && !i.held && !i.withGuest)
}

function hoverText(target: Target, held: Item | undefined, full: boolean): string | null {
  if (held?.kind === 'extinguisher' && fireOnMyFloor()) return '按住左鍵噴'
  if (!target) return null
  if (target.type === 'guest') {
    const g = useGuests.getState().guests.find((x) => x.id === target.id)
    if (!g) return null
    const roomTask = g.state === 'inRoom' ? doorTaskFor(g.room, held) : undefined
    if (roomTask?.need) return held?.kind === roomTask.need ? `給${roomTask.need === 'food' ? held.label : SUPPLY_LABEL[roomTask.need]}` : null
    if (roomTask) return '勸他一下'
    if (g.state === 'guide') return held?.kind === 'keycard' ? `把 ${held.room} 房卡交給導遊` : held ? null : '問導遊還差誰'
    if (g.state === 'tourWait') return held?.kind === 'keycard' ? '團員的房卡要交給導遊' : '聊聊'
    if (g.state === 'drunk') return '扶他回房'
    if (g.state === 'drunkFollow') return '問他住幾號'
    if (g.state === 'checkoutDesk' && !held) return keyOnCounter(g.id) ? '聊聊' : '辦退房'
    if (g.state === 'checkoutDesk' && held?.kind === 'keycard' && held.room === g.room) return '辦退房'
    if (held?.kind === 'keycard') return '給房卡'
    if (held?.kind === 'cash' && held.payer === g.name) return '說是假鈔'
    return '聊聊'
  }
  if (target.type === 'staff') return held ? null : '巴頭'
  if (target.type === 'item') {
    if (target.item.kind === 'form') return '收下訂房單'
    if (target.item.kind === 'receiver' && !useGame.getState().phone.ringing && !held) {
      const w = dueWake()
      if (w) return `打 Morning Call 給 ${w.room}`
    }
    if (!held && checkoutKeyGuest(target.item)) return '辦退房'
    if (target.item.kind === 'receiver' && useGame.getState().phone.ringing && !held) return '接電話'
    if (full) return null
    return target.item.label
  }
  if (target.type === 'surface') return held && held.kind !== 'receiver' ? '放下' : null
  switch (target.action) {
    case 'register':
      return held?.kind === 'cash' ? (held.due === undefined || held.due === held.value ? '收錢' : '找錢') : null
    case 'keyboard':
      return held?.kind === 'keycard' ? '掛回去' : null
    case 'cradle':
      return held?.kind === 'receiver' ? '掛上電話' : null
    case 'computer':
      return '訂房電腦'
    case 'housePhone':
      if (useGame.getState().phone.ringing) return '接電話'
      return dueWake() ? `打 Morning Call 給 ${dueWake()!.room}` : null
    case 'rushClean':
      return held ? null : useGame.getState().housekeeping[target.room ?? '']?.doneAt !== undefined ? `幫阿珠一起掃 ${target.room}` : `自己快速打掃 ${target.room}`
    case 'door':
      return isDoorOpen(target.room ?? '') ? 'E 關門' : 'E 開門'
    case 'supply':
      return SUPPLY_LABEL[target.obj as unknown as SupplyKind]
    case 'fix': {
      const task = useGame.getState().tasks.find((t) => t.room === target.room && t.target === target.obj)
      return task ? (FIX_DEFS.find((d) => d.target === target.obj)?.hover ?? null) : null
    }
    case 'bin':
      return held?.kind === 'trash' ? '丟垃圾' : null
    default:
      return target.hover ?? null
  }
}

/** 玩家 2 公尺內、同一層最近的房門 */
function nearestDoor(): string | null {
  const [px, py, pz] = playerMotion.pos
  const floor = floorIndexAt(py - 0.87)
  let best: string | null = null
  let bestD = 2
  for (const r of ROOMS) {
    if (r.floorIndex !== floor) continue
    const d = Math.hypot(px - r.door[0], pz - r.door[2])
    if (d < bestD) {
      bestD = d
      best = r.id
    }
  }
  return best
}

export function Interaction() {
  const { camera, scene, clock } = useThree()
  const raycaster = useMemo(() => {
    const r = new THREE.Raycaster()
    r.far = REACH
    return r
  }, [])
  const current = useRef<Target>(null)
  const leftDown = useRef(false)
  const lastSpraySound = useRef(0)
  const center = useMemo(() => new THREE.Vector2(0, 0), [])
  const normal = useMemo(() => new THREE.Vector3(), [])
  const toFire = useMemo(() => new THREE.Vector3(), [])
  const look = useMemo(() => new THREE.Vector3(), [])

  useFrame((_, rawDt) => {
    const game = useGame.getState()
    raycaster.setFromCamera(center, camera)
    const hit = raycaster.intersectObjects(scene.children, true).find((h) => isVisible(h.object))
    let target: Target = null
    if (hit) {
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
        const u = o.userData
        if (u.itemId) {
          const item = game.items.find((i) => i.id === u.itemId)
          if (item) target = { type: 'item', item }
          break
        }
        if (u.guestId) {
          target = { type: 'guest', id: u.guestId }
          break
        }
        if (u.staffId) {
          target = { type: 'staff', id: u.staffId }
          break
        }
        if (u.action) {
          target = { type: 'action', action: u.action, hover: u.hover, floor: u.floor, taskId: u.taskId, room: u.room, obj: u.obj }
          break
        }
      }
      if (!target && hit.object.userData.surface && hit.face) {
        normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld)
        if (normal.y > 0.7) target = { type: 'surface', point: hit.point.clone() }
      }
    }
    current.current = target
    const held = game.held()
    const text = game.locked ? hoverText(target, held, game.heldItems().length >= game.capacity()) : null
    game.setHover(target?.type === 'item' ? target.item.id : null, text)

    // 按住左鍵噴滅火器
    const spraying = game.locked && leftDown.current && held?.kind === 'extinguisher'
    spray.active = spraying
    if (spraying) {
      const dt = Math.min(rawDt, 0.1)
      const big = game.upgrades.extinguisher > 0
      if (clock.elapsedTime - lastSpraySound.current > 0.1) {
        playSpray()
        lastSpraySound.current = clock.elapsedTime
      }
      const fire = game.fire
      if (fire) {
        toFire.set(fire.pos[0], fire.pos[1] + 0.5, fire.pos[2]).sub(camera.position)
        camera.getWorldDirection(look)
        const dist = toFire.length()
        if (dist < SPRAY_RANGE && toFire.normalize().dot(look) > 0.9) game.damageFire(dt * (big ? 40 : 25))
      }
    }
  })

  useEffect(() => {
    const leftClick = () => {
      const game = useGame.getState()
      const target = current.current
      const held = game.held()
      handPulse.right = clock.elapsedTime

      // 拿著滅火器、這層有火：左鍵就是噴
      if (held?.kind === 'extinguisher' && (fireOnMyFloor() || !target)) return

      // 送物、噪音：開門後客人會走到門口，點客人處理
      if (target?.type === 'guest') {
        const g = useGuests.getState().guests.find((x) => x.id === target.id)
        const roomTask = g?.state === 'inRoom' ? doorTaskFor(g.room, held) : undefined
        if (g && roomTask) {
          if (roomTask.need) {
            const item = game.heldItems().find((i) => i.kind === roomTask.need && (i.kind !== 'food' || i.room === g.room)) ?? game.heldItems().find((i) => i.kind === roomTask.need)
            if (!item) {
              useGuests.getState().say(g.id, `我要的是${SUPPLY_LABEL[roomTask.need]}啦`, 2.5)
              return
            }
            useGame.setState({ items: useGame.getState().items.filter((i) => i.id !== item.id) })
            // 外送送錯房：他照收照吃，真正點的那間還在等
            if (item.kind === 'food' && item.room !== g.room) {
              useGuests.getState().say(g.id, `這不是我點的……（聞）好香喔，我收下了，謝啦`, 3)
              game.showToast(`你把 ${item.room} 的宵夜送給 ${g.room} 吃掉了！${item.room} 還在等……`)
              playPick()
              return
            }
            useGuests.getState().say(g.id, item.kind === 'food' ? '終於來了！我餓到在啃枕頭了' : '謝謝你！', 2)
          } else useGuests.getState().say(g.id, offenseOf(game.bookings.find((b) => b.room === g.room)?.tag).reply, 3)
          playPick()
          game.resolveTask(roomTask.id)
          return
        }
      }

      if (target?.type === 'guest') {
        const guests = useGuests.getState()
        // 帳單關掉時房卡已經在手上：點客人重新打開帳單
        const leaver = guests.guests.find((x) => x.id === target.id)
        if (held?.kind === 'keycard' && leaver?.state === 'checkoutDesk' && held.room === leaver.room) {
          useGame.setState({ checkoutGuest: leaver.id, panel: 'checkout' })
          document.exitPointerLock()
          return
        }
        // 遊覽車團：房卡交給導遊，團員不直接拿
        if (leaver?.state === 'guide') {
          if (held?.kind === 'keycard') {
            if (giveKeyToGuide(held)) playPick()
          } else if (!held) guests.say(leaver.id, guideStatus(), 3.5)
          return
        }
        if (leaver?.state === 'tourWait' && held?.kind === 'keycard') {
          guests.say(leaver.id, '房卡要給導遊啦，他會叫我們', 2.5)
          return
        }
        if (held?.kind === 'keycard') {
          if (guests.giveKey(target.id, held)) playPick()
          return
        }
        // 拿著客人給的現金點他：說這是假鈔。真的是假鈔就換刷卡；冤枉人的話他會不爽
        const g = guests.guests.find((x) => x.id === target.id)
        if (held?.kind === 'cash' && g && held.payer === g.name) {
          if (held.fake) {
            useGame.setState({ items: useGame.getState().items.filter((i) => i.id !== held.id) })
            game.addMoney(held.due ?? 0)
            guests.say(g.id, '呃……被你發現了，那我刷卡好了', 3)
            playRegister()
          } else {
            guests.say(g.id, '這是真的錢啦！你什麼意思？', 3)
            guests.setState(g.id, g.state, { patience: g.patience - 20 })
          }
          return
        }
        // 喝醉的客人：扶他（他會跟著你走）、或再問一次房號
        if (g && (g.state === 'drunk' || g.state === 'drunkFollow')) {
          leadDrunk(g.id)
          return
        }
        // 在櫃台等退房的客人：打開退房帳單
        if (g && g.state === 'checkoutDesk' && !held && keyOnCounter(g.id)) {
          guests.say(g.id, '房卡放在櫃台上了，點房卡幫我退房吧', 2.5)
          return
        }
        if (g && g.state === 'checkoutDesk' && !held) {
          useGame.setState({ checkoutGuest: g.id, panel: 'checkout' })
          document.exitPointerLock()
          return
        }
        // 左鍵不打客人（太容易按錯）；空手點客人就是跟他聊一句
        if (g) guests.talk(g.id)
        return
      }
      if (target?.type === 'staff') {
        if (held) return
        playPunch()
        hitStaff(target.id, 'punch')
        return
      }

      if (target?.type === 'action') {
        const elevator = useElevator.getState()
        switch (target.action) {
          case 'bell':
            playBell()
            game.showToast('叮～')
            return
          case 'register': {
            const pile = game.heldItems().find((i) => i.kind === 'cash')
            if (pile && (pile.due === undefined || pile.due === pile.value)) {
              // 剛好付清，不用找錢：直接收
              const v = game.deposit(pile.id)
              playRegister()
              game.showToast(`剛好不用找，收入 $${v.toLocaleString()}`)
            } else if (pile) {
              // 打開收銀機畫面找零
              game.setPanel('register')
              document.exitPointerLock()
            }
            return
          }
          case 'keyboard': {
            const keys = game.heldItems().filter((i) => i.kind === 'keycard' && i.hook)
            if (keys.length) {
              keys.forEach((k) => game.updateItem(k.id, { held: false, physics: false, position: k.hook!, rotation: HUNG }))
              playPick()
            }
            return
          }
          case 'cradle':
            if (game.heldItems().some((i) => i.kind === 'receiver')) {
              game.updateItem('receiver', { held: false, physics: false, position: CRADLE.position, rotation: CRADLE.rotation })
              playPick()
            }
            return
          case 'computer':
            game.setPanel('computer')
            document.exitPointerLock()
            return
          case 'rushClean':
            if (!held && target.room) {
              rushClean(target.room)
              playPick()
            }
            return
          case 'housePhone':
            if (game.phone.ringing) {
              game.answerCall('你')
              playPick()
            } else wakeCall()
            return
          case 'bin': {
            const trash = game.heldItems().filter((i) => i.kind === 'trash')
            if (trash.length) {
              trash.forEach((t) => game.removeItem(t.id))
              game.addMoney(20 * trash.length)
              playPick()
              game.showToast(`大廳變乾淨了 +$${20 * trash.length}`)
            }
            return
          }
          case 'door':
            return
          case 'supply': {
            const kind = target.obj as unknown as SupplyKind
            if (game.takeSupply(kind)) playPick()
            else game.showToast(fullHands())
            return
          }
          case 'fix': {
            const task = game.tasks.find((t) => t.room === target.room && t.target === target.obj)
            if (task) {
              playPick()
              // 有小遊戲的就打開小遊戲（放開滑鼠），沒有的點一下就好
              if (hasMinigame(task.target as FixTarget)) {
                useGame.setState({ minigame: { taskId: task.id, target: task.target as FixTarget } })
                game.setPanel('minigame')
                document.exitPointerLock()
              } else game.resolveTask(task.id)
            }
            return
          }
          case 'elev-call':
          case 'elev-go':
            if (target.floor !== undefined) elevator.call(target.floor)
            return
          case 'elev-open':
            elevator.open()
            return
        }
        return
      }
      if (target?.type === 'item') {
        if (target.item.kind === 'form') {
          game.collectForm(target.item.id)
          playPick()
          return
        }
        // 櫃台電話沒響、有 Morning Call 要打：拿起聽筒就是打過去（聽筒留在座上）
        if (target.item.kind === 'receiver' && !game.phone.ringing && !held && wakeCall()) return
        // 等退房的客人交回來的房卡：收進手裡（等等直接掛回牆上），同時打開退房帳單
        const leaving = !held && checkoutKeyGuest(target.item)
        if (leaving) {
          if (game.pickUp(target.item.id)) playPick()
          useGame.setState({ checkoutGuest: leaving.id, panel: 'checkout' })
          document.exitPointerLock()
          return
        }
        if (!game.pickUp(target.item.id)) {
          game.showToast(fullHands())
          return
        }
        playPick()
        return
      }
      if (target?.type === 'surface' && held) {
        if (held.kind === 'receiver') {
          game.showToast('聽筒只能放回電話上')
          return
        }
        const p = target.point
        const yaw = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y
        game.place([p.x, p.y + HALF_THICKNESS[held.kind] + 0.001, p.z], [0, yaw, 0])
        playPick()
        return
      }
    }

    const rightClick = () => {
      const game = useGame.getState()
      const held = game.held()
      if (!held || held.kind === 'receiver') return
      const dir = new THREE.Vector3()
      camera.getWorldDirection(dir)
      const start = camera.position.clone().addScaledVector(dir, 0.45).add(new THREE.Vector3(0, -0.1, 0))
      const v = dir.multiplyScalar(THROW_SPEED).add(new THREE.Vector3(0, 2.4, 0))
      game.throwHeld([start.x, start.y, start.z], [v.x, v.y, v.z])
      handPulse.right = clock.elapsedTime
      playThrow()
    }

    const onKey = (e: KeyboardEvent) => {
      const t = current.current
      const g = useGame.getState()
      if (g.locked && !e.repeat && g.callCard && g.callCard.until > g.simTime) {
        if (e.code === 'Digit1') g.promiseTask(g.callCard.taskId)
        if (e.code === 'Digit2') {
          g.showToast(dispatchAle(g.callCard.taskId))
          useGame.setState({ callCard: null })
        }
      }
      if (e.code === 'KeyG' && !e.repeat && g.locked) g.showToast(dispatchAle())
      if (e.code === 'KeyE' && !e.repeat && useGame.getState().locked) {
        // 對著門按 E；沒對準也沒關係，開關最近的那扇門
        const room = t?.type === 'action' && t.action === 'door' && t.room ? t.room : nearestDoor()
        if (room) toggleDoor(room)
      }
    }

    const onDown = (e: MouseEvent) => {
      if (!useGame.getState().locked) return
      if (e.button === 0) {
        leftDown.current = true
        leftClick()
      } else if (e.button === 2) rightClick()
    }
    const onUp = (e: MouseEvent) => {
      if (e.button === 0) leftDown.current = false
    }
    const onWheel = (e: WheelEvent) => {
      if (!useGame.getState().locked) return
      const cam = camera as THREE.PerspectiveCamera
      cam.fov = THREE.MathUtils.clamp(cam.fov + Math.sign(e.deltaY) * 5, FOV_MIN, FOV_MAX)
      cam.updateProjectionMatrix()
    }
    const noMenu = (e: MouseEvent) => e.preventDefault()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    document.addEventListener('mouseup', onUp)
    document.addEventListener('wheel', onWheel, { passive: true })
    document.addEventListener('contextmenu', noMenu)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mouseup', onUp)
      document.removeEventListener('wheel', onWheel)
      document.removeEventListener('contextmenu', noMenu)
    }
  }, [camera, clock])

  return null
}
