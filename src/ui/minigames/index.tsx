import { Suspense, lazy, useEffect, type ComponentType, type LazyExoticComponent } from 'react'
import { useGame } from '../../store'
import { FIX_DEFS, type FixTarget } from '../../roomLayout'
import { weekOf } from '../../personality'
import { lockPointer } from '../../scene/Player'
import { playOk } from '../../sound'
import { MG_H, MG_W, type MinigameProps } from './types'

type Game = LazyExoticComponent<ComponentType<MinigameProps>>

/** 每種客房事件對應的小遊戲；沒有對應的就是點一下直接處理 */
const GAMES: Partial<Record<FixTarget, { title: string; hint: string; load: Game }>> = {
  sink: { title: '接水管', hint: '點水管轉方向，把水接到排水口', load: lazy(() => import('./PipeGame')) },
  light: { title: '接電線', hint: '把左邊的電線拖到同顏色的接頭', load: lazy(() => import('./WireGame')) },
  toilet: { title: '通馬桶', hint: '按住往下壓，在綠色區域放開', load: lazy(() => import('./PlungerGame')) },
  tv: { title: '拍電視', hint: '訊號跑到中間時拍下去', load: lazy(() => import('./TvSlapGame')) },
  remote: { title: '找遙控器', hint: '用手電筒照床底，點到遙控器', load: lazy(() => import('./FlashlightGame')) },
  ac: { title: '清冷氣濾網', hint: '按住滑鼠把灰塵擦乾淨', load: lazy(() => import('./FilterScrubGame')) },
  curtain: { title: '掛窗簾', hint: '把掛勾拖到軌道上的位置', load: lazy(() => import('./CurtainHookGame')) },
  grill: { title: '熄滅炭火', hint: '炭一燒紅就點它澆水，別讓火勢滿格', load: lazy(() => import('./CoalGame')) },
}

export const hasMinigame = (target: FixTarget) => !!GAMES[target]

export function MinigamePanel() {
  const mg = useGame((s) => s.minigame)
  const day = useGame((s) => s.day)
  const task = useGame((s) => s.tasks.find((t) => t.id === mg?.taskId))
  const close = (relock: boolean) => {
    useGame.setState({ minigame: null })
    useGame.getState().setPanel(null)
    if (relock) lockPointer()
  }
  // 任務在玩的時候不見了（過期、失火）就關掉
  useEffect(() => {
    if (mg && !task) close(true)
  }, [mg, task])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') close(true)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  if (!mg || !task) return null
  const def = GAMES[mg.target]
  if (!def) return null
  const Game = def.load
  const difficulty = Math.min(3, weekOf(day)) as 1 | 2 | 3
  const onWin = () => {
    playOk()
    useGame.getState().resolveTask(task.id)
    close(true)
  }
  return (
    <div className="overlay">
      <div className="mg-frame">
        <div className="mg-head">
          <div>
            <h2>{task.room}・{def.title}</h2>
            <p className="dim">{FIX_DEFS.find((d) => d.target === mg.target)?.text}｜{def.hint}</p>
          </div>
          <button className="ghost" onClick={() => close(true)}>
            先不修（Esc）
          </button>
        </div>
        <div className="mg-stage" style={{ width: MG_W, height: MG_H }}>
          <Suspense fallback={<p className="dim">載入中…</p>}>
            <Game key={task.id} onWin={onWin} difficulty={difficulty} />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
