import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FAMILY_BEDS, FLOORS, ROOMS, SUPPLY_LABEL, UPGRADE_DEFS, clearSave, floorIndexAt, readSave, formatClock, isOnCounter, stayLabel, NIGHT_FF, ROOM_TYPES, roomTypeOf, isUpgrade, bookedPrice, upsellFee, useGame, type Booking, type ItemKind } from '../store'
import { guestRuntime, useGuests } from '../guests'
import { useStaff, resetStaff } from '../scene/Staff'
import { lockPointer, playerMotion } from '../scene/Player'
import { playError, playOk } from '../sound'
import { useDialogue } from '../dialogue'
import { FIX_DEFS } from '../roomLayout'
import { weekOf } from '../personality'
import { MinigamePanel } from './minigames'
import { ComplaintWall, SplashOverlay } from './Gags'
import { CheckoutPanel } from './CheckoutPanel'
import { MOTEL, WALK_COST, resetOverbook, walkGuest } from '../overbook'
import { resetDrunk, useDrunk } from '../drunk'
import { hkSummary, CLEAN_TIME } from '../housekeeping'
import { wakeRows } from '../wakeup'
import { resetTour, tourRow } from '../tour'
import { COMBO_TIME } from '../combo'
import { TutorialCoach } from './Tutorial'
import { FirstTipCard, FirstTipWatcher, TipSettings } from './FirstTip'
import { maybeStartTutorial, useTutorial } from '../tutorial'
import {
  Angry, ArrowDown, ArrowUp, Banknote, BedDouble, Brush, Building2, ClipboardList, Clock, CreditCard, FileText, FireExtinguisher, Flame,
  Gamepad2, Hand, Hotel, KeyRound, ListTodo, MapPin, MessageCircle, MessageSquareWarning, Monitor, Moon, Phone, PhoneCall, Smartphone,
  Star, Trash2, TriangleAlert, Users, Wallet, type LucideIcon,
  Bath, LogOut, Pause,
  Volume2,
  Beer,
  Sparkles,
  AlarmClock,
  Utensils,
  Bus,
  Zap,
} from 'lucide-react'

const ITEM_ICON: Record<ItemKind, LucideIcon> = {
  keycard: KeyRound,
  form: FileText,
  receiver: Phone,
  cash: Banknote,
  trash: Trash2,
  broom: Brush,
  extinguisher: FireExtinguisher,
  towel: Bath,
  pillow: BedDouble,
  food: Utensils,
}

/** 五顆星評價 */
function Stars({ n, size = 15 }: { n: number; size?: number }) {
  return (
    <span className="stars">
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} size={size} fill={i < n ? 'currentColor' : 'none'} className={i < n ? '' : 'off'} />
      ))}
    </span>
  )
}

export function closePanelAndResume() {
  useGame.getState().setPanel(null)
  lockPointer()
}

/** 按鍵小標籤 */
export function K({ children }: { children: ReactNode }) {
  return <kbd className="k">{children}</kbd>
}

function HeldSlot() {
  const items = useGame((s) => s.items)
  const capacity = useGame((s) => 1 + s.upgrades.capacity)
  const held = useMemo(() => items.filter((i) => i.held).sort((a, b) => (a.heldOrder ?? 0) - (b.heldOrder ?? 0)), [items])
  const top = held.at(-1)
  return (
    <div className="hand-slot">
      <div className="hand-title">
        右手 <span className="dim">{held.length}/{capacity}</span>
      </div>
      <div className="hand-item">
        {(() => {
          const Icon = top ? ITEM_ICON[top.kind] : Hand
          return (
            <span className="item-icon" style={{ background: top ? top.color : 'rgba(255,255,255,0.08)', color: top && ['form', 'trash'].includes(top.kind) ? '#333' : '#fff' }}>
              <Icon size={18} />
            </span>
          )
        })()}
        <span>{top ? top.label : '空手'}</span>
      </div>
      {held.length > 1 && <div className="hand-more">另外拿著：{held.slice(0, -1).map((i) => i.label).join('、')}</div>}
    </div>
  )
}

function BookingFields({ b }: { b: Booking }) {
  return (
    <dl className="fields">
      <dt>英文名</dt>
      <dd>{b.en ?? b.guest}</dd>
      <dt>人數</dt>
      <dd>{b.people} 人</dd>
      <dt>床位</dt>
      <dd>{b.beds}</dd>
      <dt>天數</dt>
      <dd>{stayLabel(b)}</dd>
      <dt>付款</dt>
      <dd>{b.payment}</dd>
      <dt>房號</dt>
      <dd>{b.room ?? <span className="dim">未分配</span>}</dd>
      <dt>備註</dt>
      <dd>{b.note}</dd>
      {b.member && weekOf(useGame.getState().day) >= 2 && (
        <>
          <dt>會員</dt>
          <dd>
            第 {b.member.visits + 1} 次來{b.member.tag ? `・上次紀錄：${b.member.tag}` : ''}
          </dd>
        </>
      )}
    </dl>
  )
}

/** 住客還剩多久退房 */
function stayLeft(b: Booking, now: number) {
  if (b.lateStay && !b.lateDone) return '🛌 延後退房・下午 3–4 點才空'
  if (b.checkoutAt === undefined) return b.restHours ? `休息 ${b.restHours} 小時・拿到房卡才開始算` : `還要住 ${b.nights} 晚`
  const m = Math.max(0, Math.round(b.checkoutAt - now))
  if (b.lateDone && m > 0) return `🛌 延後退房・${formatClock(b.checkoutAt)} 前會下來`
  const hm = m >= 60 ? `${Math.floor(m / 60)} 小時 ${m % 60} 分` : `${m} 分`
  return m <= 0 ? `${formatClock(b.checkoutAt)} 該退房了！` : `${formatClock(b.checkoutAt)} 退房・剩 ${hm}`
}

/** 訂房電腦：選訂房單、點房間 */
/** 床位圖示：單人床、雙人床、上下舖 */
function TypeBadge({ beds, big = false }: { beds: string; big?: boolean }) {
  const t = roomTypeOf(beds)
  return (
    <span className={`type-badge ${big ? 'big' : ''}`} style={{ background: t.color }}>
      {t.name} <b>{t.code}</b>
    </span>
  )
}

/**
 * 訂房電腦（照真的飯店 PMS 的流程簡化）：
 * ① 選等待中的訂房 → ② 在房況表點「同房型」的空房 → （名字拼錯／要開統編才要打字）→ ③ 螢幕顯示大大的房號，去拿房卡
 */
const UPSELL_YES = ['好啊，升級一下人生', '加一點錢就有更大的床？成交', '反正公司出錢']
const UPSELL_NO = ['不用了，我住原本的就好', '你們是在推銷保險嗎？', '我只是要睡覺而已……']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

function ComputerPanel() {
  const bookings = useGame((s) => s.bookings)
  const assignRoom = useGame((s) => s.assignRoom)
  const day = useGame((s) => s.day)
  // 現場的客人先，遊覽車團名單排後面
  const waiting = bookings.filter((b) => !b.room).sort((a, b) => Number(!!a.tour) - Number(!!b.tour))
  const [selected, setSelected] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  /** 剛登記好的：大大顯示房號，按掉之前不會跳到下一位，免得以為還要再輸入一次 */
  const [done, setDone] = useState<{ room: string; guest: string; beds: string; upgraded?: 'free' | 'paid'; tour?: boolean } | null>(null)
  /** 選好房間但還要核對（打名字或統編） */
  const [typing, setTyping] = useState<{ bookingId: string; room: string; mode?: 'free' | 'paid' } | null>(null)
  /** 點了比較好的房型：問要免費升等還是推銷加價 */
  const [offer, setOffer] = useState<{ bookingId: string; room: string } | null>(null)
  /** 點了還沒打掃好的房間：問要不要硬給 */
  const [dirtyAsk, setDirtyAsk] = useState<string | null>(null)
  const hk = useGame((s) => s.housekeeping)
  /** 點了已入住的房間：看住客資料和剩餘時間 */
  const [view, setView] = useState<string | null>(null)
  const clock = useGame((s) => Math.floor(s.clockMin))
  const viewB = bookings.find((b) => b.id === view && b.room)
  const input = useRef<HTMLInputElement>(null)
  const current = done ? undefined : waiting.find((b) => b.id === selected) ?? waiting[0]
  const offerRoom = offer && offer.bookingId === current?.id ? ROOMS.find((r) => r.id === offer.room) : undefined
  // 同房型都滿了：提示可以升等
  const canUpgradeAny = !!current && ROOMS.some((r) => !bookings.some((b) => b.room === r.id) && !(r.week && weekOf(day) < r.week) && isUpgrade(current, r))
  const sameTypeFree = !!current && ROOMS.some((r) => r.beds === current.beds && !bookings.some((b) => b.room === r.id) && !(r.week && weekOf(day) < r.week))
  const typingFor = typing && typing.bookingId === current?.id ? typing : null
  const check = current?.check
  const target = !current || !check ? '' : check.kind === 'name' ? current.en : check.taxId

  useEffect(() => input.current?.focus(), [current?.id, typingFor?.room, done])

  const fail = (t: string) => {
    playError()
    setMsg({ ok: false, text: t })
  }
  const finish = (bookingId: string, room: string, mode?: 'free' | 'paid') => {
    const b = bookings.find((x) => x.id === bookingId)
    const err = assignRoom(bookingId, room, mode)
    setTyping(null)
    setOffer(null)
    setText('')
    if (err) return fail(`${room}：${err}`)
    playOk()
    setMsg(null)
    setSelected(null)
    if (b) setDone({ room, guest: b.guest, beds: b.beds, upgraded: mode, tour: b.tour })
  }
  /** 房間選好（含升等方式）：要核對資料就先打字，不然直接完成 */
  const choose = (roomId: string, mode?: 'free' | 'paid') => {
    if (!current) return
    setOffer(null)
    if (!current.check) return finish(current.id, roomId, mode)
    playOk()
    setText('')
    setMsg(null)
    setTyping({ bookingId: current.id, room: roomId, mode })
  }
  const pickRoom = (roomId: string, force = false) => {
    const who = bookings.find((b) => b.room === roomId)
    if (who) return setView(view === who.id ? null : who.id)
    if (done) return
    if (!current) return fail('目前沒有等待分房的客人，先到櫃台收訂房單')
    setDirtyAsk(null)
    if (hk[roomId] && !force && !useGame.getState().roomProblem(current.id, roomId, true)) {
      setOffer(null)
      setTyping(null)
      setMsg(null)
      return setDirtyAsk(roomId)
    }
    const err = useGame.getState().roomProblem(current.id, roomId)
    const room = ROOMS.find((r) => r.id === roomId)!
    if (err && !useGame.getState().roomProblem(current.id, roomId, true) && isUpgrade(current, room)) {
      setMsg(null)
      setTyping(null)
      return setOffer({ bookingId: current.id, room: roomId })
    }
    if (err) return fail(`${roomId}：${err}`)
    choose(roomId)
  }
  /** 推銷加價升等：一半多一點的客人會答應；被拒絕的有點不爽 */
  const upsell = () => {
    if (!current || !offer || current.tour) return
    const guest = useGuests.getState().guests.find((g) => g.bookingId === current.id)
    if (Math.random() < 0.55) {
      if (guest) useGuests.getState().say(guest.id, pick(UPSELL_YES), 3)
      return choose(offer.room, 'paid')
    }
    if (guest) {
      useGuests.getState().say(guest.id, pick(UPSELL_NO), 3)
      useGuests.getState().setState(guest.id, guest.state, { patience: guest.patience - 15 })
    }
    setOffer(null)
    fail(`${current.guest} 不要加價升等，換一間吧（或免費升等）`)
  }
  const norm = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase()
  const onChange = (v: string) => {
    setText(v)
    if (typingFor && current && norm(v) === norm(target)) finish(current.id, typingFor.room, typingFor.mode)
  }
  const submit = () => {
    if (!text.trim()) return
    fail(check?.kind === 'invoice' ? '統一編號打錯了，再對一次' : '名字跟證件不一樣，再對一次')
  }
  /** 房號卡：Enter 關電腦去拿房卡；N 繼續分下一位 */
  useEffect(() => {
    if (!done) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        closePanelAndResume()
      } else if (e.key.toLowerCase() === 'n' && waiting.length) setDone(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [done, waiting.length])

  const floors = [...new Set(ROOMS.map((r) => r.floorIndex))].sort((x, y) => y - x)
  const step = done ? 3 : typingFor ? 2.5 : current ? 2 : 1

  return (
    <div className="overlay">
      <div className="panel terminal">
        <div className="panel-head">
          <h2>訂房系統</h2>
          <div className="steps">
            <span className={step === 1 ? 'on' : ''}>① 選訂房</span>
            <span className={step === 2 ? 'on' : ''}>② 點同房型的空房</span>
            {typingFor && <span className="on">核對資料</span>}
            <span className={step === 3 ? 'on' : ''}>③ 拿房卡</span>
          </div>
          <button className="ghost" onClick={closePanelAndResume}>
            離開電腦（Tab）
          </button>
        </div>
        <div className="terminal-grid">
          <div>
            <h3>等待分房（{waiting.length}）</h3>
            {waiting.length === 0 && <p className="dim">沒有等待中的客人。先到櫃台收下訂房單。</p>}
            {waiting.map((b) => (
              <button
                key={b.id}
                className={`wait-row ${current?.id === b.id ? 'active' : ''}`}
                onClick={() => {
                  setSelected(b.id)
                  setTyping(null)
                  setOffer(null)
                  setDone(null)
                }}
              >
                <div className="wait-top">
                  <b className="wait-name">{b.guest}</b>
                  <TypeBadge beds={b.beds} />
                  <span className="wait-people">{b.people} 人</span>
                </div>
                <span className="dim">
                  {stayLabel(b)}・{b.tour ? '團費月結' : b.payment}
                  {b.check?.kind === 'name' && <span className="flag">　⚠ 名字要對證件</span>}
                  {b.check?.kind === 'invoice' && <span className="flag">　🧾 要開統編</span>}
                  {b.overbook && <span className="flag ob">　⚠ 超賣 {b.orderNo ?? b.overbook}</span>}
                  {b.tour && <span className="flag">　🚌 團體名單・房卡交給導遊</span>}
                </span>
                {current?.id === b.id && (
                  <span className="wait-note">
                    備註：{b.note}
                    {b.member && weekOf(day) >= 2 && `（會員・第 ${b.member.visits + 1} 次來${b.member.tag ? `・上次：${b.member.tag}` : ''}）`}
                  </span>
                )}
              </button>
            ))}
            {current && dirtyAsk && hk[dirtyAsk] && (
              <div className="up-offer dirty-ask">
                <div>
                  ⚠ <b>{dirtyAsk}</b> 還沒打掃好！{hk[dirtyAsk].doneAt !== undefined ? `房務阿珠正在掃，再 ${Math.max(0, Math.ceil(hk[dirtyAsk].doneAt! - useGame.getState().simTime))} 秒` : '阿珠還沒掃到這間'}
                </div>
                <div className="up-btns">
                  <button className="ghost" onClick={() => setDirtyAsk(null)}>
                    換一間／等一下<small>讓客人多等一下</small>
                  </button>
                  <button className="ghost" onClick={() => pickRoom(dirtyAsk, true)}>
                    硬給他<small>客人進門會發現前一位的東西（客訴）</small>
                  </button>
                </div>
                <p className="dim small">急的話：自己上樓按門口的「🧹 待打掃」牌子快速打掃（掃一間阿珠要 {CLEAN_TIME} 秒）</p>
              </div>
            )}
            {viewB && (
              <div className="stay-detail">
                <div className="sd-head">
                  <b>{viewB.room}・{viewB.guest}</b>
                  <button className="ghost" onClick={() => setView(null)}>✕</button>
                </div>
                <div className="sd-left">{stayLeft(viewB, clock)}</div>
                <BookingFields b={viewB} />
              </div>
            )}
            <div className="legend">
              {Object.keys(ROOM_TYPES).map((beds) => (
                <span key={beds}>
                  <TypeBadge beds={beds} /> {beds}
                </span>
              ))}
            </div>
          </div>
          <div>
            <h3>房況表{current ? `：幫 ${current.guest} 找「${roomTypeOf(current.beds).name}」` : ''}</h3>
            {current && !sameTypeFree && !offerRoom && (
              <div className="up-hint">
                「{roomTypeOf(current.beds).name}」都住滿了！{canUpgradeAny ? <>點有 <b>⬆ 可升等</b> 的房間，幫客人升等到更好的房型；</> : '也沒有更好的房間可以升等，'}
                或是送客人去{MOTEL}。
              </div>
            )}
            {current && (current.overbook || !sameTypeFree) && !offerRoom && !typingFor && (
              <button
                className="ghost walk-btn"
                onClick={() => {
                  walkGuest(current.id)
                  setSelected(null)
                  setMsg({ ok: true, text: `${current.guest} 坐計程車去汽車旅館了` })
                }}
              >
                🚕 送 {current.guest} 去{MOTEL}（飯店出 ${WALK_COST}）
              </button>
            )}
            {current && offerRoom && (
              <div className="up-offer">
                <div>
                  幫 <b>{current.guest}</b> 從 <TypeBadge beds={current.beds} /> 升等到 <b>{offerRoom.id}</b> <TypeBadge beds={offerRoom.beds} />？
                </div>
                <div className="up-btns">
                  <button onClick={() => choose(offerRoom.id, 'free')}>
                    免費升等<small>{current.tour ? '團費照合約價月結' : `收原價 $${bookedPrice(current).toLocaleString()}／晚・客人開心（客訴 -1 或小費）`}</small>
                  </button>
                  {!current.tour && (
                    <button className="ghost" onClick={upsell}>
                      推銷加價 +${upsellFee(current, offerRoom).toLocaleString()}<small>／晚・客人不一定要</small>
                    </button>
                  )}
                  <button className="ghost" onClick={() => setOffer(null)}>
                    算了
                  </button>
                </div>
              </div>
            )}
            <div className="room-grid">
              <span />
              <span className="col-head">01（左）</span>
              <span className="col-head">02（右）</span>
              {floors.map((f) => (
                <Fragment key={f}>
                  <span className="floor-label">{ROOMS.find((r) => r.floorIndex === f)!.id[0]}F</span>
                  {ROOMS.filter((r) => r.floorIndex === f)
                    .sort((x, y) => x.id.localeCompare(y.id))
                    .map((r) => {
                      const who = bookings.find((b) => b.room === r.id)
                      const locked = !!r.week && weekOf(day) < r.week
                      const sameType = !!current && current.beds === r.beds
                      const fits = sameType && !who && !locked && current!.people <= r.max
                      const up = !!current && !who && !locked && isUpgrade(current, r)
                      const t = roomTypeOf(r.beds)
                      return (
                        <button
                          key={r.id}
                          className={`room-card ${who ? 'taken' : ''} ${locked ? 'locked' : ''} ${fits ? 'fits' : up ? 'upgrade' : current && !fits ? 'nofit' : ''} ${typingFor?.room === r.id || offer?.room === r.id ? 'chosen' : ''}`}
                          style={{ borderLeftColor: t.color }}
                          onClick={() => pickRoom(r.id)}
                          disabled={locked}
                        >
                          <div className="rc-top">
                            <b className="rc-num">{r.id}</b>
                            <TypeBadge beds={r.beds} />
                          </div>
                          {who && <small className="rc-left">{stayLeft(who, clock)}{who.wake && !who.wake.done ? `・⏰ ${formatClock(who.wake.at)} 叫醒` : ''}</small>}
                          {!who && hk[r.id] && <small className="rc-dirty">{hk[r.id].doneAt !== undefined ? `🧹 打掃中・剩 ${Math.max(0, Math.ceil(hk[r.id].doneAt! - useGame.getState().simTime))} 秒` : '🧹 待打掃'}</small>}
                          <small>{who ? `${who.guest}・點我看資料` : locked ? `裝修中・第 ${r.week} 週開放` : `空房・最多 ${r.max} 人・$${r.price.toLocaleString()}`}</small>
                          {up && <span className="up-tag">⬆ 可升等</span>}
                        </button>
                      )
                    })}
                </Fragment>
              ))}
            </div>
          </div>
        </div>
        {msg && <div className={`term-msg ${msg.ok ? '' : 'err'}`}>{msg.text}</div>}
        {typingFor && current && check && (
          <div className="type-test">
            {check.kind === 'name' ? (
              <div className="doc-compare">
                <div>
                  <span className="dim">訂房網站的名字</span>
                  <span className="mono wrong">{check.wrong}</span>
                </div>
                <div>
                  <span className="dim">護照／證件上的名字</span>
                  <span className="mono">{current.en}</span>
                </div>
                <p className="dim">名字拼錯了！照證件重打一次才能登記 {typingFor.room}：</p>
              </div>
            ) : (
              <div className="doc-compare">
                <div>
                  <span className="dim">客人的名片</span>
                  <span>{check.company}</span>
                  <span className="mono">統一編號 {check.taxId}</span>
                </div>
                <p className="dim">要開公司發票，打出 8 碼統一編號才能登記 {typingFor.room}：</p>
              </div>
            )}
            <span className="type-target">
              {[...target].map((ch, i) => {
                const t = text[i]
                const cls = t === undefined ? (i === text.length ? 'cur' : '') : t.toLowerCase() === ch.toLowerCase() ? 'ok' : 'bad'
                return (
                  <span key={i} className={cls}>
                    {ch === ' ' ? ' ' : ch}
                  </span>
                )
              })}
            </span>
          </div>
        )}
        {done && (
          <div className="assigned">
            <span className="dim">{done.guest} 登記完成</span>
            <span className="assigned-num">{done.room}</span>
            {done.upgraded && <span className="up-tag big">{done.upgraded === 'free' ? '⬆ 免費升等' : '⬆ 加價升等'}</span>}
            <TypeBadge beds={ROOMS.find((r) => r.id === done.room)?.beds ?? done.beds} big />
            <span>去房卡架拿 <b>{done.room}</b> 的房卡交給{done.tour ? '導遊' : '客人'}</span>
            <div className="assigned-btns">
              <button onClick={closePanelAndResume}>去拿房卡（Enter）</button>
              {waiting.length > 0 && (
                <button className="ghost" onClick={() => setDone(null)}>
                  繼續分下一位（N）・還有 {waiting.length} 位
                </button>
              )}
            </div>
          </div>
        )}
        {typingFor && (
        <div className="term-input">
          <span>{check?.kind === 'invoice' ? '統一編號 >' : '證件英文名 >'}</span>
          <input
            ref={input}
            value={text}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') submit()
              if (e.key === 'Tab') {
                e.preventDefault()
                closePanelAndResume()
              }
              if (e.key === 'Escape') {
                if (typingFor) {
                  setTyping(null)
                  setText('')
                } else useGame.getState().setPanel(null)
              }
            }}
            placeholder={target}
            maxLength={24}
          />
        </div>
        )}
      </div>
    </div>
  )
}

const DENOMS = [
  { v: 1000, key: '1', color: '#7fb3d5', coin: false },
  { v: 500, key: '2', color: '#c8b06e', coin: false },
  { v: 100, key: '3', color: '#e09a9a', coin: false },
  { v: 50, key: '4', color: '#e0c04a', coin: true },
  { v: 10, key: '5', color: '#d9a066', coin: true },
]

/** 收銀機：看應收、客人給多少，自己算要找多少，點鈔票湊出來再按「找錢」 */
function RegisterPanel() {
  const items = useGame((s) => s.items)
  const cash = items.find((i) => i.held && i.kind === 'cash')
  const [tray, setTray] = useState<number[]>([])
  const given = tray.reduce((a, b) => a + b, 0)

  const submit = () => {
    if (!cash) return
    const game = useGame.getState()
    const change = (cash.value ?? 0) - (cash.due ?? cash.value ?? 0)
    const r = game.settleCash(cash.id, given)
    if (r.ok) {
      playOk()
      game.showToast(change ? `找零 $${change.toLocaleString()}，正確！收入 $${(cash.due ?? 0).toLocaleString()}` : `剛好不用找，收入 $${(cash.due ?? 0).toLocaleString()}`)
    } else {
      playError()
      if (r.diff > 0) game.showToast(`多找了 $${r.diff.toLocaleString()}……虧錢了（應找 $${change.toLocaleString()}）`)
    }
    setTray([])
    closePanelAndResume()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = DENOMS.find((x) => x.key === e.key)
      if (d) setTray((t) => [...t, d.v])
      else if (e.key === 'Backspace') setTray((t) => t.slice(0, -1))
      else if (e.key === 'Enter') submit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!cash) return null
  const paid = cash.value ?? 0
  const due = cash.due ?? paid
  return (
    <div className="overlay">
      <div className="panel register">
        <div className="panel-head">
          <h2><Banknote size={24} /> 收銀機</h2>
          <button className="ghost" onClick={closePanelAndResume}>先不收（Tab）</button>
        </div>
        <div className="register-grid">
          <div className="receipt">
            <div className="receipt-title">{cash.payer ?? '客人'}</div>
            <div className="receipt-row"><span>應收</span><b>${due.toLocaleString()}</b></div>
            <div className="receipt-row"><span>客人給</span><b>${paid.toLocaleString()}</b></div>
            <div className="receipt-row total"><span>要找</span><b>$ ？</b></div>
            <p className="dim">自己算要找多少，從右邊抽屜拿錢。找太少會被客訴，找太多就虧錢。</p>
          </div>
          <div>
            <div className="drawer">
              {DENOMS.map((d) => (
                <button key={d.v} className={`denom ${d.coin ? 'coin' : 'bill'}`} style={{ background: d.color }} onClick={() => setTray((t) => [...t, d.v])}>
                  <b>{d.v}</b>
                  <small>按 {d.key}</small>
                </button>
              ))}
            </div>
            <div className="tray">
              <span className="dim">找給客人：</span>
              {tray.length === 0 && <span className="dim">（還沒拿錢）</span>}
              {tray.map((v, i) => (
                <button key={i} className="tray-chip" onClick={() => setTray((t) => t.filter((_, j) => j !== i))} title="點一下拿回來">
                  {v}
                </button>
              ))}
            </div>
            <div className="register-actions">
              <span className="given">
                共 <b>${given.toLocaleString()}</b>
              </span>
              <button className="ghost" onClick={() => setTray([])}>清除</button>
              <button className="pay" onClick={submit}>找錢（Enter）</button>
            </div>
          </div>
        </div>
        <p className="dim small">快捷鍵：1–5 拿錢、Backspace 退一張、Enter 找錢。打開收銀機時時間會停，慢慢算沒關係。</p>
      </div>
    </div>
  )
}

type AlertLevel = 'red' | 'amber' | 'info'
interface AlertRow {
  key: string
  floor: number
  icon: LucideIcon
  tag: string
  text: string
  level: AlertLevel
  /** 剩幾秒（有時限的事件才有） */
  secs?: number
}

/** 畫面左上：狀態列＋待辦清單（哪一層發生什麼事） */
function StatusAndTasks() {
  useGame((s) => Math.floor(s.simTime * 2))
  const game = useGame.getState()
  const guests = useGuests((s) => s.guests)
  const ale = useStaff((s) => s.ale)
  const drunks = useDrunk((s) => s.list)
  const myFloor = floorIndexAt(playerMotion.pos[1])
  const now = game.simTime
  const stars = Math.max(1, 5 - Math.floor(game.stats.complaints / 2))

  const rows: AlertRow[] = []
  if (game.fire) rows.push({ key: 'fire', floor: game.fire.floorIndex, icon: Flame, tag: '火災', text: `${game.fire.room} 失火！拿滅火器`, level: 'red', secs: Math.ceil(game.fire.deadline - now) })
  // 每層都有館內電話：在哪層都算「這層」
  if (game.phone.ringing) rows.push({ key: 'phone', floor: myFloor, icon: PhoneCall, tag: '電話響了', text: `${game.phone.caller} 打來，去櫃台或各樓電梯旁的館內電話接`, level: 'amber', secs: Math.ceil(game.phone.until - now) })
  game.tasks.forEach((t) => {
    const room = ROOMS.find((r) => r.id === t.room)!
    const howTo = t.need === 'food' ? '拿櫃台上的外送袋，送上樓開門交給客人' : t.need ? `去 1F 備品櫃拿${SUPPLY_LABEL[t.need]}，開門交給客人` : t.target === 'door' ? '去開門，點客人勸他' : `去房間找${FIX_DEFS.find((d) => d.target === t.target)?.where ?? ''}`
    const aleOn = ale.state === 'away' && ale.errand?.taskId === t.id
    const text = aleOn ? `阿雷處理中……（${Math.max(0, Math.ceil((ale.errand!.doneAt - now)))} 秒）` : `${t.promised ? '說了馬上到！' : ''}${howTo}${t.target !== 'grill' && ale.state !== 'away' ? '　〔G〕派阿雷' : ''}`
    rows.push({ key: t.id, floor: room.floorIndex, icon: t.target === 'grill' ? Flame : t.need ? ITEM_ICON[t.need] : t.target === 'door' ? Volume2 : TriangleAlert, tag: `${t.chain ? '🔗連環 ' : ''}${t.room} ${t.text}`, text, level: aleOn ? 'info' : t.deadline - now < 30 ? 'red' : 'amber', secs: Math.ceil(t.deadline - now) })
  })
  const count = (st: string) => guests.filter((g) => g.state === st).length
  if (count('waitRoom')) rows.push({ key: 'room', floor: 0, icon: Monitor, tag: '要分房', text: `${count('waitRoom')} 組客人等分房`, level: 'amber' })
  if (count('waitKey')) rows.push({ key: 'key', floor: 0, icon: KeyRound, tag: '要房卡', text: `${count('waitKey')} 組客人等房卡`, level: 'amber' })
  if (count('waitChange')) rows.push({ key: 'change', floor: 0, icon: Banknote, tag: '等找錢', text: `${count('waitChange')} 組客人等找錢`, level: 'amber' })
  if (count('checkoutDesk')) rows.push({ key: 'checkout', floor: 0, icon: LogOut, tag: '退房', text: `${count('checkoutDesk')} 位客人在櫃台等退房，點他交回的房卡開帳單`, level: 'amber' })
  const tour = tourRow(now)
  if (tour && !tour.here) rows.push({ key: 'tour', floor: 0, icon: Bus, tag: `遊覽車團 ${tour.n} 組要來了`, text: `${tour.agency}：名單已進電腦，先排房（${tour.ready}/${tour.n}）`, level: (tour.secs ?? 99) < 15 ? 'red' : 'amber', secs: tour.secs })
  if (tour && tour.here) rows.push({ key: 'tour', floor: 0, icon: Bus, tag: `導遊在櫃台等房卡 ${tour.sent}/${tour.n}`, text: `排好房（${tour.ready}/${tour.n}）→ 房卡一張一張交給導遊`, level: tour.secs !== undefined && tour.secs < 15 ? 'red' : 'amber', secs: tour.secs })
  for (const w of wakeRows())
    rows.push({ key: 'wake' + w.id, floor: myFloor, icon: AlarmClock, tag: w.tag, text: w.text, level: w.due ? (w.secs !== undefined && w.secs < 10 ? 'red' : 'amber') : 'info', secs: w.secs })
  const hks = hkSummary()
  if (hks)
    rows.push({
      key: 'hk',
      floor: hks.floor,
      icon: Sparkles,
      tag: `房務：${hks.rooms.length} 間待打掃`,
      text: `${hks.cleaning ? `阿珠在掃 ${hks.cleaning}（剩 ${hks.left} 秒）` : ''}${hks.waiting.length ? `　排隊中：${hks.waiting.join('、')}` : ''}`,
      level: 'info',
    })
  for (const d of drunks) {
    const rt = guestRuntime.get(d.guestId)
    const floor = rt?.floor ?? 0
    rows.push(
      d.following
        ? { key: 'drunk' + d.guestId, floor, icon: Beer, tag: `醉客 ${d.name}`, text: '他跟著你走。他記不得房號，去電腦查他住哪間，帶到房門口', level: 'info' }
        : { key: 'drunk' + d.guestId, floor, icon: Beer, tag: `醉客在敲 ${d.wrongRoom} 的門`, text: '去扶他（點他），帶他回自己的房間', level: d.until - now < 30 ? 'red' : 'amber', secs: Math.ceil(d.until - now) },
    )
  }
  if (count('checkoutPay')) rows.push({ key: 'copay', floor: 0, icon: Banknote, tag: '退房找錢', text: `${count('checkoutPay')} 位退房客人等找錢`, level: 'amber' })
  const desk = count('desk') + count('queue') + count('checkoutQueue')
  if (desk) rows.push({ key: 'desk', floor: 0, icon: Users, tag: '櫃台', text: `${desk} 組客人在排隊`, level: 'info' })
  const cash = game.items.filter((i) => i.kind === 'cash' && isOnCounter(i)).reduce((s, i) => s + (i.value ?? 0), 0)
  if (cash) rows.push({ key: 'cash', floor: 0, icon: Banknote, tag: '收銀', text: `櫃台上有 $${cash} 沒收`, level: 'info' })
  if (ale.state === 'slacking') rows.push({ key: 'ale', floor: 0, icon: Smartphone, tag: '阿雷', text: '在偷懶，丟他或巴他', level: 'info' })

  // 紅色（火災、快超時）排最前面
  const order = { red: 0, amber: 1, info: 2 }
  rows.sort((a, b) => order[a.level] - order[b.level])
  const urgent = rows.filter((r) => r.level !== 'info').length

  return (
    <div className="left-col">
      <div className="status">
        <div className="status-time">
          <span className="dim day"><Hotel size={14} /> 第 {game.day} 天</span>
          <b><Clock size={20} />{formatClock(game.clockMin)}</b>
        </div>
        <div className="status-row">
          <span className="money"><Wallet size={16} />${game.money.toLocaleString()}</span>
          <Stars n={stars} />
          <span className="floor-badge"><Building2 size={13} />{FLOORS[myFloor].label}F</span>
        </div>
        {game.fastForward && <div className="ff-badge">🌙 夜深了，大廳沒事 → 快轉 ×{NIGHT_FF}</div>}
        {game.stats.complaints > 0 && (
          <div className="complaint-count">
            <MessageSquareWarning size={15} /> 今天客訴 <b>{game.stats.complaints}</b> 件
            <span className="dim">（每 2 件少 1 顆星）</span>
          </div>
        )}
      </div>
      {rows.length > 0 && (
        <div className={`tasks ${urgent ? 'has-urgent' : ''}`}>
          <div className="tasks-title">
            <ListTodo size={15} /> 待辦事項 <span className="count">{rows.length}</span>
          </div>
          {rows.map((r) => {
            const diff = r.floor - myFloor
            const Icon = r.icon
            return (
              <div key={r.key} className={`task ${r.level}`}>
                <span className="task-icon"><Icon size={18} /></span>
                <span className="task-body">
                  <b>{r.tag}</b>
                  <span className="task-text">{r.text}</span>
                </span>
                {r.secs !== undefined && <span className="secs">{r.secs}<small>秒</small></span>}
                <span className={`where ${diff === 0 ? 'here' : ''}`}>
                  {diff === 0 ? <><MapPin size={12} />這層</> : <>{diff > 0 ? <ArrowUp size={13} /> : <ArrowDown size={13} />}{FLOORS[r.floor].label}F</>}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** 客訴：畫面上方中間跳出來，紅色、會抖，看了就知道出事了 */
/** 連環出包：畫面中間大字 */
function ChainFlash() {
  const f = useGame((s) => s.chainFlash)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!f) return
    const id = setTimeout(() => tick((x) => x + 1), 4200)
    return () => clearTimeout(id)
  }, [f])
  if (!f || performance.now() - f.at > 4000) return null
  return (
    <div className="chain-flash" key={f.at}>
      <div className="chain-n">🔗 連環出包 ×{f.n}</div>
      <div className="chain-head">{f.headline}</div>
      <div className="chain-text">{f.text}</div>
    </div>
  )
}

function ComplaintFlash() {
  const flash = useGame((s) => s.complaintFlash)
  const complaints = useGame((s) => s.stats.complaints)
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!flash) return
    playError()
    const t = setTimeout(() => setTick((x) => x + 1), 4200)
    return () => clearTimeout(t)
  }, [flash])
  if (!flash || performance.now() - flash.at > 4000) return null
  const stars = Math.max(1, 5 - Math.floor(complaints / 2))
  return (
    <div className="complaint-flash" key={flash.at}>
      <span className="cf-icon"><Angry size={34} /></span>
      <div>
        <div className="cf-title">客訴 +{flash.n}</div>
        <div className="cf-reason">{flash.reason}</div>
      </div>
      <Stars n={stars} size={16} />
    </div>
  )
}

/** 畫面下方的對話框：誰講的寫在左上角 */
function DialogueBox() {
  const lines = useDialogue((s) => s.lines)
  const prune = useDialogue((s) => s.prune)
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => {
      prune()
      setTick((x) => x + 1)
    }, 250)
    return () => clearInterval(t)
  }, [prune])
  const myFloor = floorIndexAt(playerMotion.pos[1])
  const alive = lines.filter((l) => l.until > performance.now() / 1000).slice(-2)
  if (!alive.length) return null
  return (
    <div className="dialogue">
      {alive.map((l, i) => (
        <div key={l.id} className={`dialogue-box ${i < alive.length - 1 ? 'older' : ''}`}>
          <div className="speaker">
            <MessageCircle size={12} />
            {l.speaker}
            {l.floor !== myFloor && <span className="speaker-floor">（{FLOORS[l.floor].label}F）</span>}
          </div>
          <div className="line">{l.text}</div>
        </div>
      ))}
    </div>
  )
}

/** 準心下方的操作提示：「左鍵：拿起 X」→ [左鍵] 拿起 X */
/** 準心提示：前面一律標要按哪一鍵（「E 開門」「按住左鍵噴」，其他都是左鍵） */
function Prompt({ text }: { text: string }) {
  const m = text.match(/^(按住左鍵|E) ?(.*)$/)
  const [key, rest] = m ? [m[1], m[2]] : ['左鍵', text]
  return (
    <div className="prompt">
      <K>{key}</K>
      {rest}
    </div>
  )
}

/** 每天結束：結算＋升級商店 */
function DayEndPanel() {
  const day = useGame((s) => s.day)
  const stats = useGame((s) => s.stats)
  const money = useGame((s) => s.money)
  const upgrades = useGame((s) => s.upgrades)
  const buy = useGame((s) => s.buy)
  const stars = Math.max(1, 5 - Math.floor(stats.complaints / 2))
  const next = () => {
    // 先退房，再決定哪些客人還留在房間裡
    useGame.getState().startNextDay()
    resetDrunk()
    useGuests.getState().resetForNewDay()
    resetOverbook()
    resetTour()
    resetStaff()
    lockPointer()
  }
  return (
    <div className="overlay">
      <div className="panel">
        <div className="panel-head">
          <h2>第 {day} 天結束</h2>
          <Stars n={stars} size={26} />
        </div>
        <div className="day-stats">
          <div>
            <b>${stats.income.toLocaleString()}</b>今日收入
          </div>
          <div>
            <b>{stats.served}</b>位客人入住
          </div>
          <div>
            <b>{stats.angry}</b>位氣到走人
          </div>
          <div>
            <b>{stats.complaints}</b>件客訴
          </div>
          <div>
            <b>{stats.conflicts}</b>次個性衝突
          </div>
          {(stats.maxCombo ?? 0) >= 2 && (
            <div>
              <b>{stats.maxCombo} 連</b>最長入住連擊
            </div>
          )}
          {(stats.maxChain ?? 0) >= 2 && (
            <div className="bad">
              <b>{stats.maxChain} 連</b>最長連環出包
            </div>
          )}
          {stats.fake > 0 && (
            <div className="bad">
              <b>-${stats.fake.toLocaleString()}</b>假鈔作廢
            </div>
          )}
          <div>
            <b>
              {stats.firesOut}/{stats.firesOut + stats.firesFailed}
            </b>
            場火自己滅掉
          </div>
        </div>
        {stats.log.length > 0 && (
          <details className="complaints">
            <summary>客訴與事件紀錄（{stats.log.length}）</summary>
            <ul>
              {stats.log.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </details>
        )}
        <h3>
          升級與採購　<span className="dim">手上現金 ${money.toLocaleString()}</span>
        </h3>
        <div className="shop">
          {UPGRADE_DEFS.map((d) => {
            const level = upgrades[d.key]
            const cost = d.costs[level]
            const maxed = cost === undefined
            return (
              <div key={d.key} className="shop-item">
                <span className="tag">{d.group}</span>
                <b>{d.name}</b>
                {d.costs.length > 1 && (
                  <span className="dim">
                    {' '}
                    Lv {level}/{d.costs.length}
                  </span>
                )}
                <p>{d.desc}</p>
                <button disabled={maxed || money < cost} onClick={() => buy(d.key)}>
                  {maxed ? '已擁有' : `$${cost.toLocaleString()}`}
                </button>
              </div>
            )
          })}
        </div>
        <button className="next-day" onClick={next}>
          開始第 {day + 1} 天
        </button>
      </div>
    </div>
  )
}

function Sensitivity() {
  const value = useGame((s) => s.sensitivity)
  const set = useGame((s) => s.setSensitivity)
  return (
    <label className="sens">
      滑鼠靈敏度 <b>{value.toFixed(1)}</b>
      <input type="range" min={0.2} max={2} step={0.1} value={value} onChange={(e) => set(Number(e.target.value))} />
      <span className="dim">覺得暈就調低</span>
    </label>
  )
}

/** 剛接起來的電話：要求是什麼＋兩個按鍵選項 */
function CallCard() {
  const card = useGame((s) => s.callCard)
  const task = useGame((s) => s.tasks.find((t) => t.id === s.callCard?.taskId))
  const ale = useStaff((s) => s.ale)
  const drunks = useDrunk((s) => s.list)
  useGame((s) => Math.floor(s.simTime * 2))
  if (!card || !task || card.until < useGame.getState().simTime) return null
  const aleFree = ale.state !== 'away'
  return (
    <div className="call-card">
      <div className="call-head">
        <PhoneCall size={18} /> {card.by === '你' ? '' : `${card.by}接的：`}
        {task.room}「{task.text}」
      </div>
      <div className="call-opts">
        <span className={task.promised ? 'dim' : ''}>
          <K>1</K> 說「馬上到！」<small>多 45 秒，遲到客訴 ×2</small>
        </span>
        <span className={aleFree ? '' : 'dim'}>
          <K>2</K> 派阿雷去<small>{ale.state === 'slacking' ? '他在偷懶……' : ale.state === 'away' ? '他出去了' : '他會上樓處理，偶爾半路睡著'}</small>
        </span>
      </div>
    </div>
  )
}

/** 開始畫面：只列今天會遇到的狀況，之後的天數才會出現的先不講 */
const NIGHT_DAY = 9
const TIPS: { from: number; icon: typeof Clock; text: string }[] = [
  { from: 1, icon: Clock, text: '第 1 天：跟著畫面上方的教學辦一次入住就會了。傍晚會有休息的客人下樓退房，把房卡放櫃台——點房卡就能結帳' },
  { from: 1, icon: Smartphone, text: '阿雷偷懶：丟他或巴他的頭' },
  { from: 1, icon: MessageSquareWarning, text: '客訴每 2 件少 1 顆星' },
  { from: 2, icon: ClipboardList, text: '名字拼錯、要開統編的客人，分房後要打字核對' },
  { from: 1, icon: Banknote, text: '早上 7–11 點是退房潮：客人下樓排隊、把房卡放櫃台，點房卡開帳單，處理 minibar 賴帳、房卡弄丟。答應延後退房的話，那間房要到下一班的下午 3–4 點才空出來' },
  { from: 3, icon: PhoneCall, text: '客房電話：櫃台和各樓電梯旁的館內電話都能接。接起來按 1 說「馬上到」、按 2 派阿雷去；自己處理：修東西進房點壞掉的東西、送備品去備品櫃拿、被投訴吵就去開門勸他' },
  { from: 3, icon: Volume2, text: '個性衝突：派對咖（晚上 8 點後吵）、晨跑狂（清晨 5 點吵）別排在淺眠、商務客隔壁或正上下方' },
  { from: 4, icon: Flame, text: '房卡架紅燈閃＝那間在烤肉（90 秒內去沒收，不然會失火）；黃燈＝有待處理的事' },
  { from: 1, icon: Sparkles, text: '房間退房後要打掃：電腦上「🧹 待打掃」的房間硬給客人會被客訴。急的話自己上樓按門口的牌子快速打掃（但可能漏東西）' },
  { from: 3, icon: Beer, text: '晚上 9 點後：喝醉的客人會跑錯樓層狂敲別人的門。點他，他會跟著你走；他記不得房號，去電腦查，帶到他房門口就好' },
  { from: 5, icon: TriangleAlert, text: '連環出包：小問題拖著不處理會變大——馬桶、浴缸的水會淹到樓下（短路 → 走火），噪音會讓隔壁房半夜退房' },
  { from: 4, icon: AlarmClock, text: 'Morning Call：備註寫「明早幾點要叫醒」的客人，時間到拿起櫃台電話（或各樓館內電話）打過去；又睡著要再打，沒叫到會錯過高鐵客訴' },
  { from: 4, icon: Users, text: '超賣：訂房網站把最後一間賣給兩組人，兩個人都拿著確認信來搶。給一組房間、幫另一組升等，或在電腦上送他去隔壁汽車旅館（飯店出 $800）' },
  { from: 5, icon: Flame, text: '失火：電梯旁拿滅火器，按住左鍵對準火' },
  { from: 2, icon: Zap, text: '連擊：收下訂房單後 40 秒內辦完入住（找零、房卡都沒出錯）算一連，連越多小費越多；畫面上方有倒數。辦太慢、找錯錢、給錯房卡就中斷' },
  { from: 8, icon: Banknote, text: '第 2 週起：802 四人房、回頭客會員、假鈔（偏黃、沒有金色防偽條，拿著現金點客人說是假鈔）；老菸槍別靠近潔癖、帶嬰兒' },
  { from: NIGHT_DAY, icon: Moon, text: '夜班：凌晨也會有事——客房電話、宵夜烤肉、失火，還有外送員把宵夜丟在櫃台就走（拿上樓交給客人）' },
  { from: 11, icon: Bus, text: '遊覽車團：旅行社先傳真團員名單（直接進電腦，可以先排房），一次 3–4 組（第 14 天起最多 5 組）、都要雙人房，團費月結不用收錢。遊覽車到了，把房卡交給舉小旗子的導遊；拖太久導遊會拿大聲公催，動作快有獎金' },
]
function TodayTips() {
  const day = useGame((s) => s.day)
  // 「第 1 天只有入住」只在第 1 天講
  const now = TIPS.filter((t, i) => t.from <= day && !(i === 0 && day > 1))
  const next = TIPS.find((t) => t.from > day)
  return (
    <>
      <h3><TriangleAlert size={16} /> 今天要注意</h3>
      <ul className="plain">
        {now.map((t, i) => (
          <li key={i} className={t.from === day && day > 1 ? 'new-tip' : ''}>
            <t.icon size={14} /> {t.from === day && day > 1 && <b>新！</b>}{t.text}
          </li>
        ))}
        {next && <li className="dim">第 {next.from} 天會有新狀況……</li>}
      </ul>
    </>
  )
}

function SkipTutorial() {
  const active = useTutorial((s) => s.active)
  if (!active) return null
  return (
    <button className="ghost skip-tutorial" onClick={() => useTutorial.getState().finish(true)}>
      我會玩了，跳過新手教學
    </button>
  )
}

/** 開始畫面的按鈕：第一次開始時，有存檔就可以選繼續；之後就是「繼續上班」 */
let everStarted = false
function StartButtons() {
  const [save, setSave] = useState(() => readSave())
  const day = useGame((s) => s.day)
  const start = () => {
    if (!everStarted) maybeStartTutorial()
    everStarted = true
    lockPointer()
  }
  if (everStarted || !save || save.day <= 1)
    return (
      <button id="start-btn" onClick={start}>
        {everStarted ? '繼續上班' : '開始上班'}
      </button>
    )
  return (
    <div className="start-buttons">
      <button
        id="start-btn"
        onClick={() => {
          useGame.getState().loadSave()
          start()
        }}
      >
        繼續第 {save.day} 天
      </button>
      <button
        className="ghost"
        onClick={() => {
          clearSave()
          setSave(null)
        }}
      >
        從第 {day} 天重新開始
      </button>
      <span className="dim small">存檔：${save.money.toLocaleString()}・{new Date(save.savedAt).toLocaleString('zh-TW', { hour12: false })}</span>
    </div>
  )
}

/** 連擊數：2 連以上才顯示 */
function ComboBadge() {
  const combo = useGame((s) => s.combo)
  const day = useGame((s) => s.day)
  // 正在辦的那組還剩幾秒（收下訂房單起算 COMBO_TIME 秒）
  const left = useGame((s) => {
    const open = s.bookings.filter((b) => b.formAt !== undefined && !b.checkoutAt && useGuests.getState().guests.some((g) => g.bookingId === b.id && ['desk', 'waitRoom', 'waitKey', 'waitChange'].includes(g.state)))
    if (!open.length) return null
    return Math.ceil(Math.min(...open.map((b) => b.formAt! + COMBO_TIME - s.simTime)))
  })
  if (day < 2 || (combo < 1 && left === null)) return null
  return (
    <div className={`combo-badge ${combo < 2 ? 'small' : ''}`} key={combo}>
      <Zap size={16} /> {combo >= 2 ? `連擊 ×${combo}` : '連擊'}
      {left !== null && <span className={`combo-time ${left <= 10 ? 'hurry' : ''}`}>{left > 0 ? `${left} 秒` : '超時'}</span>}
    </div>
  )
}

export function HUD() {
  const locked = useGame((s) => s.locked)
  const panel = useGame((s) => s.panel)
  const hoverText = useGame((s) => s.hoverText)
  const toast = useGame((s) => s.toast)
  const fire = useGame((s) => !!s.fire)
  useGame((s) => Math.floor(s.clockMin))
  const playing = locked || panel === 'bookings' || panel === 'computer' || panel === 'register' || panel === 'minigame' || panel === 'checkout' || panel === 'tip'

  return (
    <>
      <FirstTipWatcher />
      {fire && <div className="fire-edge" />}
      {playing && (
        <button
          className="pause-btn"
          title="暫停（P / Esc）"
          onClick={() => {
            useGame.getState().setPanel(null)
            document.exitPointerLock()
          }}
        >
          <Pause size={18} /> 暫停 <K>P</K>
        </button>
      )}
      {playing && <StatusAndTasks />}
      {playing && <TutorialCoach />}
      {locked && <CallCard />}
      {locked && <div className={`crosshair ${hoverText ? 'active' : ''}`} />}
      {locked && hoverText && <Prompt text={hoverText} />}
      {toast && (
        <div className="toast">
          <TriangleAlert size={18} />
          {toast}
        </div>
      )}
      {playing && <ComplaintFlash />}
      {playing && <ChainFlash />}
      {playing && <ComboBadge />}
      {playing && <ComplaintWall />}
      <SplashOverlay />
      {locked && <HeldSlot />}
      {playing && <DialogueBox />}
      {panel === 'computer' && <ComputerPanel />}
      {panel === 'minigame' && <MinigamePanel />}
      {panel === 'checkout' && <CheckoutPanel />}
      {panel === 'register' && <RegisterPanel />}
      {panel === 'dayEnd' && <DayEndPanel />}
      {panel === 'tip' && <FirstTipCard />}

      <div className="overlay" style={{ display: locked || panel ? 'none' : undefined }}>
        <div className="title-card">
          <div className="title-head">
            <div>
              <h1><Hotel size={34} /> 手忙腳亂大飯店</h1>
              <p className="sub">櫃台只有你一個人（和一個常偷懶的阿雷）</p>
            </div>
            <StartButtons />
          </div>
          <SkipTutorial />
          <TipSettings />
          <div className="title-grid">
            <section>
              <h3><ClipboardList size={16} /> 入住四步驟</h3>
              <ol className="steps">
                <li><b>收訂房單</b>：客人把單子放在櫃台上，左鍵收下</li>
                <li><b>分房</b>：到訂房電腦選訂房，點同房型（顏色和代碼一樣）的空房；名字拼錯或要開統編時才要打字</li>
                <li><b>收錢找零</b>：拿起整疊現金點收銀機，自己算要找多少（刷卡自動入帳）</li>
                <li><b>給房卡</b>：從櫃台後面的房卡架拿對的房卡，左鍵交給客人；付現金的要找完錢才會走</li>
              </ol>
              <TodayTips />
            </section>
            <section>
              <h3><Gamepad2 size={16} /> 操作</h3>
              <div className="keys-table">
                <K>WASD</K><span>移動（<K>Shift</K> 跑）</span>
                <K>Space</K><span>跳</span>
                <K>滑鼠</K><span>轉視角，<K>滾輪</K> 拉近拉遠</span>
                <K>左鍵</K><span>拿起、放下、按按鈕、交東西、跟客人聊天、巴同事的頭</span>
                <K>右鍵</K><span>丟出手上的東西（砸到客人會扣他的耐心）</span>
                <K>E</K><span>開關房門</span>
                <K>1</K><span>接電話後：跟客人說「馬上到」（多 45 秒，遲到客訴 ×2）</span>
                <K>2</K><span>接電話後：派阿雷去處理（之後也可以按 <K>G</K> 派他去最急的那件）</span>
                <K>Tab</K><span>關掉電腦或面板（訂房、住客、剩幾小時都在櫃台電腦上看）</span>
                <K>P</K><span>暫停（Esc 也可以）</span>
              </div>
              <Sensitivity />
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
