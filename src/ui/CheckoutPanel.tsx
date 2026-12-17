import { useEffect, useState } from 'react'
import { LogOut, Search, Ban, Check, KeyRound, Clock } from 'lucide-react'
import { useGame } from '../store'
import { guestRuntime, pathByStairs, useGuests } from '../guests'
import { HOUSEKEEPING_MS, KEY_FEE, lateFeeOf, folioPending, folioTotal, housekeepingReport, lineCharge, type Folio, type MinibarLine } from '../checkout'
import { lockPointer } from '../scene/Player'
import { playError, playOk } from '../sound'

function close() {
  useGame.setState({ panel: null, checkoutGuest: null })
  lockPointer()
}

/** 退房帳單：minibar、賴帳、房卡弄丟、延後退房，處理完按結帳 */
export function CheckoutPanel() {
  const guestId = useGame((s) => s.checkoutGuest)
  const bookings = useGame((s) => s.bookings)
  const guest = useGuests((s) => s.guests.find((g) => g.id === guestId))
  const booking = bookings.find((b) => b.id === guest?.bookingId)
  const [, setTick] = useState(0)

  // 房務查證中：每 200ms 看一下查好了沒
  useEffect(() => {
    const t = setInterval(() => {
      const f = booking?.folio
      if (!f) return
      const now = performance.now()
      if (f.minibar.some((l) => l.decision === 'check' && !l.report && l.checkAt && now >= l.checkAt)) {
        update((ff) => ({
          ...ff,
          minibar: ff.minibar.map((l) => (l.decision === 'check' && !l.report && l.checkAt && now >= l.checkAt ? { ...l, report: housekeepingReport(l.used) } : l)),
        }))
      }
      setTick((x) => x + 1)
    }, 200)
    return () => clearInterval(t)
  })

  if (!guest || !booking?.folio) return null
  const folio = booking.folio
  const total = folioTotal(folio)
  const pending = folioPending(folio)
  // minibar 還在吵：先處理完才談延後退房（延退時帳要先結）
  const minibarPending = folio.minibar.some((l) => l.denied && (!l.decision || (l.decision === 'check' && !l.report)))
  const say = (line: string) => useGuests.getState().say(guest.id, line, 3)

  function update(fn: (f: Folio) => Folio) {
    const s = useGame.getState()
    useGame.setState({ bookings: s.bookings.map((b) => (b.id === booking!.id && b.folio ? { ...b, folio: fn(b.folio) } : b)) })
  }
  const decide = (i: number, decision: MinibarLine['decision']) => {
    const line = folio.minibar[i]
    update((f) => ({ ...f, minibar: f.minibar.map((l, j) => (j === i ? { ...l, decision, checkAt: decision === 'check' ? performance.now() + HOUSEKEEPING_MS : undefined } : l)) }))
    if (decision === 'charge') {
      // 照收：他真的有吃就摸摸鼻子；被冤枉的會客訴
      if (line.used) say('……好啦，我付')
      else {
        say('我真的沒喝！你們這什麼黑店！')
        useGame.getState().addComplaint(1, `${guest.name} 被硬收沒用過的${line.name}`)
      }
    } else if (decision === 'waive') say(line.used ? '（偷笑）謝謝喔～' : '本來就是嘛！')
    else say('蛤？還要查喔……')
  }
  const late = (choice: 'paid' | 'free' | 'no') => {
    update((f) => ({ ...f, late: choice }))
    if (choice === 'no') {
      say('好吧……那我退房')
      if (Math.random() < 0.3) useGame.getState().addComplaint(1, `${guest.name} 想晚點退房被拒絕`)
      return
    }
    // 要收錢：有些人一聽要錢就算了
    if (choice === 'paid' && Math.random() < 0.3) {
      update((f) => ({ ...f, late: 'no' }))
      say(`要 $${lateFeeOf(folio).toLocaleString()}？那……那我還是現在退房好了`)
      return
    }
    // 答應延後：客人回房間睡，今天不會再下來；隔天下午 3–4 點才退房，房間到那時才空出來
    playOk()
    const bill = folioTotal({ ...folio, late: choice })
    if (bill > 0) useGame.getState().addMoney(bill, `${guest.name} 先結帳${choice === 'paid' ? `（含延後退房 $${lateFeeOf(folio)}）` : ''}`)
    const s = useGame.getState()
    useGame.setState({
      bookings: s.bookings.map((b) => (b.id === booking.id ? { ...b, folio: undefined, checkoutAt: Infinity, lateStay: choice } : b)),
      // 房卡還給他（點帳單時收進手裡了）
      items: s.items.map((i) => (i.kind === 'keycard' && i.room === booking.room && !i.withGuest ? { ...i, held: false, withGuest: true } : i)),
    })
    useGame.getState().showToast(`${booking.room} 延後退房：下午 3–4 點才會空出來，下一班開始時別把這間賣掉`)
    useGuests.getState().say(guest.id, choice === 'free' ? '你人太好了！我回去睡了' : `好，$${lateFeeOf(folio)} 給你，我回去睡了`, 3)
    sendBackToRoom(guest.id)
    close()
  }
  const pay = () => {
    if (pending) {
      playError()
      return
    }
    playOk()
    useGuests.getState().finishCheckout(guest.id)
    close()
  }

  return (
    <div className="overlay">
      <div className="panel checkout">
        <div className="panel-head">
          <h2>
            <LogOut size={20} /> 退房　{guest.name}・{booking.room}
          </h2>
          <button className="ghost" onClick={close}>
            先不辦（Esc）
          </button>
        </div>

        {folio.lateAsk && !folio.late && !minibarPending && (
          <div className="co-ask">
            <div>
              <Clock size={16} /> 客人：「{folio.lateAsk}」
            </div>
            <div className="co-btns">
              <button onClick={() => late('paid')}>延後，收半天房價 ${lateFeeOf(folio).toLocaleString()}（他可能嫌貴）</button>
              <button className="ghost" onClick={() => late('free')}>
                免費送你
              </button>
              <button className="ghost" onClick={() => late('no')}>
                不行喔
              </button>
            </div>
          </div>
        )}

        <table className="folio">
          <tbody>
            <tr>
              <td>房費（入住時已付）</td>
              <td className="amt dim">$0</td>
              <td />
            </tr>
            {folio.minibar.length === 0 && (
              <tr>
                <td className="dim">房務回報：minibar 沒動</td>
                <td />
                <td />
              </tr>
            )}
            {folio.minibar.map((l, i) => {
              const checking = l.decision === 'check' && !l.report
              return (
                <tr key={i} className={l.denied ? 'disputed' : ''}>
                  <td>
                    minibar：{l.name}
                    {l.denied && <div className="co-deny">客人：「{l.denied}」</div>}
                    {checking && (
                      <div className="co-check">
                        房務阿姨上樓查看中…… <progress max={HOUSEKEEPING_MS} value={HOUSEKEEPING_MS - Math.max(0, (l.checkAt ?? 0) - performance.now())} />
                      </div>
                    )}
                    {l.report && <div className="co-report">{l.report}</div>}
                  </td>
                  <td className="amt">{l.denied && !l.decision ? <s>${l.price}</s> : `$${lineCharge(l)}`}</td>
                  <td>
                    {l.denied && !l.decision && (
                      <div className="co-btns">
                        <button onClick={() => decide(i, 'charge')} title="他說沒吃，你照收">
                          <Check size={14} /> 照收
                        </button>
                        <button className="ghost" onClick={() => decide(i, 'waive')}>
                          <Ban size={14} /> 不收
                        </button>
                        <button className="ghost" onClick={() => decide(i, 'check')}>
                          <Search size={14} /> 叫房務查
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
            {folio.lostKey && (
              <tr className="disputed">
                <td>
                  <KeyRound size={14} /> 補房卡
                  <div className="co-deny">客人：「{folio.lostKey}」</div>
                </td>
                <td className="amt">${KEY_FEE}</td>
                <td />
              </tr>
            )}
            {folio.late === 'no' && (
              <tr>
                <td className="dim">延後退房：拒絕</td>
                <td />
                <td />
              </tr>
            )}
          </tbody>
        </table>

        <div className="co-foot">
          <span>
            應收 <b>${total.toLocaleString()}</b>
            <span className="dim">　{booking.payment}{total > 0 && booking.payment === '現金' ? '（客人會把錢放櫃台，拿去收銀機找零）' : ''}</span>
          </span>
          <button onClick={pay} disabled={pending}>
            {pending ? '先處理客人的問題' : total > 0 ? '結帳' : '不用付錢，退房'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** 答應延後退房：客人回房間 */
function sendBackToRoom(id: string) {
  const store = useGuests.getState()
  const g = store.guests.find((x) => x.id === id)
  const rt = guestRuntime.get(id)
  if (!g?.room || !rt) return
  store.setState(id, 'toRoom')
  Object.assign(rt, { path: pathByStairs(g.room), stairs: true, y: 0, cy: 0 })
}
