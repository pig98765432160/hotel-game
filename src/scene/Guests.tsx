import { wakeSoon } from '../wakeup'
import { dirtyFind } from '../housekeeping'
import { drunkHome, drunkStep, hasDrunk } from '../drunk'
import { tickOverbook } from '../overbook'
import { tickTour, useTour } from '../tour'
import { isTutorialGuest, onGuestSpawned, tutorialHoldsSpawns } from '../tutorial'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import { CapsuleCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { FLOORS, GAME_MIN_PER_SECOND, NIGHT_FROM, NIGHT_TO, ROOMS, clockAt, floorIndexAt, useGame, newId, type Item } from '../store'
import { playerMotion } from './Player'
import { SPEED, companionY, groundY, pathLeaving, surfaceY, type GuestRuntime, guestRuntime, guestsPerDay, isActive, leaveHotel, greetFor, unpaid, pathIntoCar, pathToRoom, pendingBookings, roomSpots, hallPoint, slotPosition, useGuests, type Guest, GENDER } from '../guests'
import { holdDoors, insideCarXZ, useElevator } from './Elevator'
import { labelTexture } from './labelTexture'
import { TAG_DEFS, offenseOf } from '../personality'
import { isDoorOpen } from './Doors'
import { Swappable } from './Swappable'
import { Character, lookFor, type Look } from './Character'
import { playOuch } from '../sound'
import { HALL_END } from '../roomLayout'

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

/** 最後一組客人 01:00 前到；之後只剩半夜事件和早上退房潮 */
const LAST_ARRIVAL = clockAt(1)

/**
 * 下一組客人幾秒後到：把今天剩下的客人平均攤到 01:00 前，
 * 再依時段加權（下午入住尖峰比較密、深夜比較稀），讓前段不會一口氣爆完。
 */
function arrivalGap(clockMin: number, remaining: number) {
  const secsLeft = Math.max(0, (LAST_ARRIVAL - clockMin) / GAME_MIN_PER_SECOND)
  const even = secsLeft / Math.max(1, remaining + 0.5)
  const hour = Math.floor(clockMin / 60) % 24
  const weight = hour >= 14 && hour < 18 ? 0.65 : hour >= 18 && hour < 22 ? 1.1 : 1.6
  // 不能超過「剩下的人平均分」：不然深夜拉長間隔，最後一組會被排到 01:00 之後
  const cap = secsLeft / (remaining + 1)
  return Math.max(8, Math.min(cap, even * weight * (0.75 + Math.random() * 0.5)))
}

const SLIP_TIME = 1.8
const SLIP_LINES = ['哇啊啊啊——！', '誰丟的香蕉皮啦！', '我的腰……', '這間飯店有陷阱！']

/** 客人踩到香蕉皮：往後摔一跤、香蕉皮被踢飛、客訴一件 */
function slip(g: Guest, rt: GuestRuntime, peel: Item, now: number) {
  rt.slipAt = now
  playOuch()
  useGuests.getState().say(g.id, SLIP_LINES[Math.floor(Math.random() * SLIP_LINES.length)], 2.5)
  const game = useGame.getState()
  const a = rt.rot + (Math.random() - 0.5)
  const kicked: [number, number, number] = [peel.position[0] + Math.sin(a) * 1.4, peel.position[1], peel.position[2] + Math.cos(a) * 1.4]
  useGame.setState({ items: game.items.map((i) => (i.id === peel.id ? { ...i, position: kicked } : i)) })
  game.addComplaint(1, `${g.name} 在大廳踩到香蕉皮，摔了個四腳朝天`)
}

const FORM_SPOT: [number, number, number] = [0.45, 1.102, -3.05]

/** 每幀推進所有客人：生成、排隊、放訂房單、等房、拿房卡、生氣離開。 */
export function GuestDirector() {
  useFrame((_, rawDt) => {
    const game = useGame.getState()
    if (!game.simRunning() || game.panel === 'dayEnd') return
    const dt = Math.min(rawDt, 0.1)
    const store = useGuests.getState()

    // 生成新客人
    const active = store.guests.filter(isActive)
    const left = guestsPerDay(game.day) - store.spawnedToday
    if (game.simTime >= store.nextSpawn && active.length < 4 && left > 0 && game.clockMin < LAST_ARRIVAL && !tutorialHoldsSpawns()) {
      store.spawn()
      onGuestSpawned(useGuests.getState().guests.at(-1)!.id)
      useGuests.setState({ nextSpawn: game.simTime + arrivalGap(game.clockMin, left - 1) })
    }

    // 超賣的兩組人吵架、旁邊的人下注
    tickOverbook(game.simTime)
    // 遊覽車團：時間到一組一組下車
    tickTour(game.simTime)

    // 半夜大廳沒事：時鐘快轉，不用乾等到天亮
    const idle =
      game.clockMin >= NIGHT_FROM &&
      game.clockMin < NIGHT_TO &&
      active.length === 0 &&
      game.tasks.length === 0 &&
      !game.phone.ringing &&
      !game.fire &&
      !hasDrunk() &&
      !wakeSoon() &&
      !useTour.getState().tour &&
      !game.bookings.some((b) => !b.room)
    if (idle !== game.fastForward) useGame.setState({ fastForward: idle })

    // 依排隊先後：下樓退房的人排在後面，不會插隊
    const queue = useGuests.getState().guests.filter(isActive).sort((a, b) => a.queuedAt - b.queuedAt)
    const elevator = useElevator.getState()
    const elevatorOpen = elevator.phase === 'open' || elevator.phase === 'opening'
    // 大廳地上的香蕉皮（沒被拿著、沒在飛）
    const bananas = game.items.filter((i) => i.kind === 'trash' && i.variant === 'banana' && !i.held && !i.physics && i.position[1] < 0.3)
    for (const g of useGuests.getState().guests) {
      const rt = guestRuntime.get(g.id)
      if (!rt) continue
      // 滑倒中：躺在地上 1.8 秒，什麼都不做
      if (rt.slipAt !== undefined && game.simTime - rt.slipAt < SLIP_TIME) continue
      if (rt.floor === 0 && !rt.stairs && g.state !== 'inRoom' && bananas.length && (rt.slipAt === undefined || game.simTime - rt.slipAt > 8)) {
        const peel = bananas.find((b) => Math.hypot(b.position[0] - rt.x, b.position[2] - rt.z) < 0.35)
        if (peel && (rt.path.length || isActive(g))) {
          slip(g, rt, peel, game.simTime)
          continue
        }
      }

      // 移動：排隊的人走到隊伍位置，其他人照路徑走
      const target: [number, number] | undefined = isActive(g) ? slotPosition(queue.indexOf(g)) : rt.path[0]
      const px = rt.x
      const pz = rt.z
      if (target) {
        const dx = target[0] - rt.x
        const dz = target[1] - rt.z
        const dist = Math.hypot(dx, dz)
        if (dist > 0.02) {
          const k = Math.min(1, (SPEED * dt) / dist)
          rt.x += dx * k
          rt.z += dz * k
          rt.rot = Math.atan2(dx, dz)
        } else if (!isActive(g)) rt.path.shift()
        else rt.rot = Math.PI // 面向櫃台
      }
      const moved = Math.hypot(rt.x - px, rt.z - pz) > 1e-4
      if (g.companion) followLeader(rt, moved, dt)
      // 走過大廳時偶爾亂丟垃圾（平均走 30 秒丟一個）
      if (moved && !rt.stairs && rt.floor === 0 && rt.z > -2.5 && Math.random() < dt / 30) game.litter(rt.x - Math.sin(rt.rot) * 0.4, rt.z - Math.cos(rt.rot) * 0.4)
      if (rt.stairs) {
        rt.y = surfaceY(rt.x, rt.z, rt.y ?? 0)
        rt.cy = surfaceY(rt.cx, rt.cz, rt.cy ?? rt.y)
        rt.floor = floorIndexAt(rt.y)
      }
      const arrived = isActive(g) ? !!target && Math.hypot(target[0] - rt.x, target[1] - rt.z) < 0.05 : rt.path.length === 0
      const room = g.room ? ROOMS.find((r) => r.id === g.room) : undefined

      switch (g.state) {
        case 'enter':
          if (arrived) store.setState(g.id, 'queue')
          break
        case 'queue':
          if (arrived && queue.indexOf(g) === 0) {
            const booking = pendingBookings.get(g.bookingId)
            if (booking) {
              const form: Item = {
                id: newId('form'),
                kind: 'form',
                label: `${booking.guest}的訂房單`,
                color: '#fbf8ef',
                position: FORM_SPOT,
                rotation: [0, Math.PI + (Math.random() - 0.5) * 0.3, 0],
                held: false,
                physics: false,
                booking,
              }
              game.addItems([form])
              store.setState(g.id, 'desk', { formId: form.id })
              // 第一句話透露個性；不主動講，玩家點他才會說
              store.remark(g.id, greetFor(booking))
            }
          }
          break
        case 'desk':
          if (g.formId && !useGame.getState().items.some((i) => i.id === g.formId)) {
            store.setState(g.id, 'waitRoom', { formId: null })
          }
          break
        case 'waitRoom': {
          const b = useGame.getState().bookings.find((x) => x.id === g.bookingId)
          if (b?.room) {
            store.setState(g.id, 'waitKey')
            store.remark(g.id, `${b.room}！那房卡呢？`)
          }
          break
        }
        case 'waitChange': {
          const b = useGame.getState().bookings.find((x) => x.id === g.bookingId)
          if (!b || !unpaid(b.guest)) store.depart(g.id)
          break
        }
        case 'tourWait':
        case 'guide':
          if (arrived) rt.rot = g.state === 'guide' ? Math.PI : Math.PI * 0.9
          break
        case 'toElevator':
          if (arrived) {
            store.setState(g.id, 'waitElevator')
            elevator.call(rt.floor)
          }
          break
        case 'waitElevator':
          rt.rot = -Math.PI / 2
          if (elevator.floor === rt.floor && elevatorOpen) {
            const riders = useGuests
              .getState()
              .guests.filter((x) => x.state === 'boarding' || x.state === 'riding')
              .reduce((n, x) => n + (x.companion ? 2 : 1) + x.kids, 0)
            rt.path = pathIntoCar(riders)
            holdDoors(1)
            store.setState(g.id, 'boarding')
          } else if (elevator.phase !== 'moving' && !elevator.stops.includes(rt.floor) && elevator.floor !== rt.floor) elevator.call(rt.floor)
          break
        case 'boarding':
          holdDoors(0.6)
          if (arrived && room) {
            rt.rot = Math.PI / 2 // 面向門
            store.setState(g.id, 'riding')
            elevator.call(room.floorIndex)
          }
          break
        case 'riding': {
          if (!room) break
          // 電梯到了別層：人跟著車廂過去
          if (elevator.phase !== 'moving' && elevator.floor !== rt.floor) rt.floor = elevator.floor
          if (rt.floor === room.floorIndex && elevator.floor === rt.floor) {
            if (elevatorOpen) {
              rt.path = pathToRoom(room.id)
              holdDoors(1.5)
              store.setState(g.id, 'toRoom')
            } else if (elevator.phase === 'closed') elevator.call(rt.floor)
          } else if (elevator.phase !== 'moving' && !elevator.stops.includes(room.floorIndex)) elevator.call(room.floorIndex)
          break
        }
        case 'toRoom':
          if (insideCarXZ(rt.x, rt.z) || rt.x < -7.6) holdDoors(0.5)
          if (arrived) {
            if (rt.stairs && room) Object.assign(rt, { stairs: false, floor: room.floorIndex })
            store.setState(g.id, 'inRoom')
            const up = game.bookings.find((b) => b.id === g.bookingId)
            rt.nextIdle = game.simTime + 8 + Math.random() * 10
            const found = up && dirtyFind(up)
            if (up && found) {
              useGame.setState({ bookings: useGame.getState().bookings.map((b) => (b.id === up.id ? { ...b, dirty: undefined } : b)) })
              store.say(g.id, found.line, 4)
              if (found.complaint) game.addComplaint(found.complaint, `${g.name}：${g.room} 沒打掃好，${found.line}`)
              else game.showToast(`${g.name} 在 ${g.room} 發現：${found.line}（還好他不在意）`)
              break
            }
            if (drunkHome.delete(g.id)) {
              store.say(g.id, '（倒在床上就打呼了）', 3)
              break
            }
            const big = room && up?.upgraded && room.max >= 4 && up.people <= 2
            store.remark(
              g.id,
              pick(
                big
                  ? ['一個人住四張床，我每張都要睡睡看', '這間大到可以在裡面跑步耶', '我要開房間派對了（開玩笑的）']
                  : up?.upgraded
                    ? ['哇！這間比我訂的還大！', '升等耶，我要拍照打卡', '你們人也太好了吧', '我要給五顆星！']
                    : ['房間不錯耶！', '終於可以躺了', '先來拍個照', '這床好軟'],
              ),
            )
            rt.nextIdle = game.simTime + 8 + Math.random() * 10
          }
          break
        case 'inRoom': {
          if (!g.room) break
          const fire = game.fire?.room === g.room
          const task = game.tasks.find((t) => t.room === g.room)
          const sameFloor = floorIndexAt(playerMotion.pos[1]) === rt.floor
          void sameFloor
          // 休息時間到：退房，走樓梯下樓離開（房卡會放回櫃台）
          const stay = game.bookings.find((b) => b.id === g.bookingId)
          // 退房時間到：下樓辦退房（休息的客人一半直接丟房卡走人）
          if (stay?.checkoutAt !== undefined && game.clockMin >= stay.checkoutAt && !fire && !task) {
            store.startCheckout(g.id)
            break
          }
          // 送物、噪音：玩家開門後，客人走到門口
          const doorTask = game.tasks.find((t) => t.room === g.room && t.target === 'door')
          if (doorTask && room && (isDoorOpen(g.room) || rt.atDoor)) {
            const spot: [number, number] = [room.door[0] + 0.32, -5.0]
            if (!rt.atDoor) {
              rt.atDoor = true
              rt.path = rt.z < HALL_END ? [hallPoint(g.room), spot] : [spot]
              const tag = useGame.getState().bookings.find((b) => b.room === g.room)?.tag
              store.say(g.id, doorTask.need ? '來了來了！' : offenseOf(tag).open, 2.5)
            }
            break
          }
          if (rt.atDoor) {
            rt.atDoor = false
            rt.nextIdle = 0
          }
          if (arrived && game.simTime > rt.nextIdle) {
            // 在玄關走道的話先走進臥室，不要穿牆
            rt.path = rt.z > HALL_END ? [hallPoint(g.room), pick(roomSpots(g.room))] : [pick(roomSpots(g.room))]
            rt.nextIdle = game.simTime + 10 + Math.random() * 15
          }
          break
        }
        case 'drunk':
        case 'drunkFollow':
          drunkStep(g, rt, game.simTime)
          break
        case 'toCheckout':
          if (arrived) {
            if (rt.stairs) Object.assign(rt, { stairs: false, floor: 0, y: 0, cy: 0 })
            store.setState(g.id, 'checkoutQueue', { queuedAt: game.simTime })
          }
          break
        case 'checkoutQueue':
          if (arrived && queue.indexOf(g) === 0) {
            const b = game.bookings.find((x) => x.id === g.bookingId)
            // 房卡放到櫃台上（弄丟的人沒得放）
            if (b && !b.folio?.lostKey) {
              useGame.setState({
                items: useGame.getState().items.map((i) =>
                  i.kind === 'keycard' && i.room === b.room && i.withGuest
                    ? { ...i, withGuest: false, held: false, physics: false, position: [0.18 + Math.random() * 0.17, 1.104, -3.1] as [number, number, number], rotation: [0, Math.random(), 0] as [number, number, number] }
                    : i,
                ),
              })
            }
            store.setState(g.id, 'checkoutDesk')
            store.say(g.id, b?.folio?.lostKey ? '我要退房……可是房卡不見了' : '我要退房，房卡放這裡喔', 2.5)
          }
          break
        case 'checkoutPay': {
          const b = game.bookings.find((x) => x.id === g.bookingId)
          if (!b || !unpaid(b.guest)) leaveHotel(g.id)
          break
        }
        case 'leaving':
        case 'angry':
          if (arrived) {
            guestRuntime.delete(g.id)
            useGuests.setState({ guests: useGuests.getState().guests.filter((x) => x.id !== g.id) })
          }
          break
      }

      // 耐心
      if (isActive(g) && g.state !== 'enter' && !isTutorialGuest(g.id)) {
        g.patience -= dt
        if (g.patience <= 0) store.leaveAngry(g.id)
      }
    }
  })
  return null
}

/** 同伴：走路時跟在後面，停下來就站到旁邊 */
function followLeader(rt: GuestRuntime, moving: boolean, dt: number) {
  const fx = Math.sin(rt.rot)
  const fz = Math.cos(rt.rot)
  const tx = moving ? rt.x - fx * 0.8 : rt.x + fz * 0.65
  const tz = moving ? rt.z - fz * 0.8 : rt.z - fx * 0.65
  const dx = tx - rt.cx
  const dz = tz - rt.cz
  const dist = Math.hypot(dx, dz)
  if (dist > 3) {
    // 落後太多（例如換樓層）直接跟上
    rt.cx = tx
    rt.cz = tz
  } else if (dist > 0.03) {
    const k = Math.min(1, (SPEED * 1.3 * dt) / dist)
    rt.cx += dx * k
    rt.cz += dz * k
    rt.crot = Math.atan2(dx, dz)
  } else rt.crot = rt.rot
}

function Bubble({ guest }: { guest: Guest }) {
  const simTime = useGame((s) => Math.floor(s.simTime * 2))
  void simTime
  const ratio = Math.max(0, guest.patience / guest.maxPatience)
  const waiting = isActive(guest) && guest.state !== 'enter'
  const color = ratio > 0.5 ? '#4caf50' : ratio > 0.25 ? '#ffb300' : '#e53935'
  return (
    <Billboard position={[0, 2.05, 0]}>
      {waiting && (
        <>
          <mesh>
            <planeGeometry args={[0.62, 0.09]} />
            <meshBasicMaterial color="#222" />
          </mesh>
          <mesh position={[(-0.6 * (1 - ratio)) / 2, 0, 0.001]} scale={[Math.max(0.001, ratio), 1, 1]}>
            <planeGeometry args={[0.6, 0.07]} />
            <meshBasicMaterial color={color} />
          </mesh>
        </>
      )}
    </Billboard>
  )
}

function GuestBody({ guest }: { guest: Guest }) {
  const body = useRef<RapierRigidBody>(null)
  const look = useRef<THREE.Group>(null)
  const hitAt = useRef(-10)
  useFrame(({ clock }) => {
    const rt = guestRuntime.get(guest.id)
    if (!rt) return
    const fx = guestHitFx.get(guest.id)
    if (fx && fx > hitAt.current) hitAt.current = fx
    body.current?.setNextKinematicTranslation({ x: rt.x, y: groundY(rt), z: rt.z })
    const g = look.current
    if (!g) return
    g.rotation.y += (rt.rot - g.rotation.y) * 0.2
    const since = performance.now() / 1000 - hitAt.current
    g.rotation.z = since < 0.6 ? Math.sin(since * 30) * (0.6 - since) * 0.5 : 0
    // 喝醉：左右搖晃
    if (guest.state === 'drunk' || guest.state === 'drunkFollow') g.rotation.z += Math.sin(clock.elapsedTime * 2.2) * 0.12
    // 滑倒：往後倒、躺一下、再爬起來
    const s = rt.slipAt === undefined ? 99 : useGame.getState().simTime - rt.slipAt
    g.rotation.x = s < 0.25 ? -(s / 0.25) * 1.45 : s < 1.3 ? -1.45 : s < SLIP_TIME ? -1.45 * (1 - (s - 1.3) / (SLIP_TIME - 1.3)) : 0
  })
  const rt = guestRuntime.get(guest.id)
  const userData = { guestId: guest.id }
  const appearance = useMemo(() => lookFor(guest.name + guest.id, guest.color, guest.hat, GENDER[guest.name]), [guest.name, guest.id, guest.color, guest.hat])
  return (
    <RigidBody
      ref={body}
      type="kinematicPosition"
      colliders={false}
      position={[rt?.x ?? 0, FLOORS[rt?.floor ?? 0].y, rt?.z ?? 0]}
      userData={userData}
      onCollisionEnter={({ other }) => {
        if (!other.rigidBodyObject?.userData?.itemId) return
        useGame.getState().itemHitPerson(other.rigidBodyObject.userData.itemId as string)
        const now = performance.now() / 1000
        if (now - hitAt.current < 0.5) return
        hitAt.current = now
        playOuch()
        useGuests.getState().hit(guest.id, 'throw')
      }}
    >
      <CapsuleCollider args={[0.5, 0.35]} position={[0, 0.85, 0]} />
      <group ref={look} userData={userData}>
        <PersonMesh look={appearance} userData={userData} />
        {guest.tour === 'guide' && <GuideFlag />}
      </group>
      <Bubble guest={guest} />
    </RigidBody>
  )
}

/** 導遊的小旗子：舉在右手上 */
function GuideFlag() {
  const flag = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (flag.current) flag.current.rotation.y = Math.sin(clock.elapsedTime * 3) * 0.35
  })
  return (
    <group position={[-0.32, 0, 0.1]}>
      <mesh position={[0, 1.55, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 1.3, 6]} />
        <meshStandardMaterial color="#8a8a8a" />
      </mesh>
      <mesh ref={flag} position={[0, 2.05, 0]}>
        <planeGeometry args={[0.45, 0.3]} />
        <meshStandardMaterial color="#f2c230" side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

function PersonMesh({ look, userData }: { look: Look; userData: Record<string, unknown> }) {
  return (
    <Swappable id="guest" userData={userData}>
      <Character look={look} />
    </Swappable>
  )
}

function CompanionBody({ guest }: { guest: Guest }) {
  const body = useRef<RapierRigidBody>(null)
  const look = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const rt = guestRuntime.get(guest.id)
    if (!rt) return
    body.current?.setNextKinematicTranslation({ x: rt.cx, y: companionY(rt), z: rt.cz })
    const g = look.current
    if (!g) return
    g.rotation.y += (rt.crot - g.rotation.y) * 0.2
    const since = performance.now() / 1000 - (guestHitFx.get(guest.id) ?? -10)
    g.rotation.z = since < 0.6 ? Math.sin(since * 30) * (0.6 - since) * 0.5 : 0
  })
  const rt = guestRuntime.get(guest.id)
  const userData = { guestId: guest.id }
  const c = guest.companion!
  const appearance = useMemo(() => lookFor(c.name + guest.id + 'c', c.color, c.hat), [c.name, guest.id, c.color, c.hat])
  const kidLooks = useMemo(
    () => Array.from({ length: guest.kids }, (_, i) => ({ ...lookFor(guest.id + 'kid' + i, i ? '#f2b134' : '#6cc3d5', c.hat), hat: null })),
    [guest.id, guest.kids, c.hat],
  )
  return (
    <RigidBody
      ref={body}
      type="kinematicPosition"
      colliders={false}
      position={[rt?.cx ?? 0, FLOORS[rt?.floor ?? 0].y, rt?.cz ?? 0]}
      userData={userData}
      onCollisionEnter={({ other }) => {
        if (!other.rigidBodyObject?.userData?.itemId) return
        useGame.getState().itemHitPerson(other.rigidBodyObject.userData.itemId as string)
        const t = performance.now() / 1000
        if (t - (guestHitFx.get(guest.id) ?? -10) < 0.5) return
        guestHitFx.set(guest.id, t)
        playOuch()
        useGuests.getState().hit(guest.id, 'throw')
      }}
    >
      <CapsuleCollider args={[0.5, 0.35]} position={[0, 0.85, 0]} />
      <group ref={look} userData={userData}>
        <PersonMesh look={appearance} userData={userData} />
        {/* 家庭客的小孩：縮小的人，跟在同伴兩側 */}
        {kidLooks.map((k, i) => (
          <group key={i} position={[i ? -0.5 : 0.5, 0, -0.25]} scale={0.58}>
            <PersonMesh look={k} userData={userData} />
          </group>
        ))}
      </group>
    </RigidBody>
  )
}

/** 被玩家揍到時播晃動：給 Interaction 呼叫 */
export const guestHitFx = new Map<string, number>()

export function Guests() {
  const guests = useGuests((s) => s.guests)
  return (
    <>
      <GuestDirector />
      {guests.map((g) => (
        <group key={g.id}>
          <GuestBody guest={g} />
          {g.companion && <CompanionBody guest={g} />}
        </group>
      ))}
    </>
  )
}
