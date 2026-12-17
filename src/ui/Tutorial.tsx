import { useEffect, useState } from 'react'
import { GraduationCap, PartyPopper } from 'lucide-react'
import { TUTORIAL_STEPS, currentStep, useTutorial, type TutorialStep } from '../tutorial'
import { K } from './HUD'
import { useGame } from '../store'

/** 畫面上方的教學框：現在該做什麼＋該按哪一鍵 */
export function TutorialCoach() {
  const active = useTutorial((s) => s.active)
  const panel = useGame((s) => s.panel)
  const doneUntil = useTutorial((s) => s.doneUntil)
  const [step, setStep] = useState<TutorialStep | null>(null)

  useEffect(() => {
    if (!active) return
    const t = setInterval(() => {
      const s = currentStep()
      if (s === 'done') useTutorial.getState().finish()
      else setStep(s)
    }, 150)
    return () => clearInterval(t)
  }, [active])

  const [, force] = useState(0)
  useEffect(() => {
    if (!doneUntil) return
    const t = setTimeout(() => force((x) => x + 1), Math.max(0, doneUntil - performance.now()) + 50)
    return () => clearTimeout(t)
  }, [doneUntil])

  if (!active && doneUntil > performance.now())
    return (
      <div className="coach done">
        <PartyPopper size={22} />
        <div>
          <b>第一位客人入住完成！</b>
          <div className="coach-sub">之後客人會一組一組來，左上角的待辦清單會告訴你下一件事。</div>
        </div>
      </div>
    )
  if (!active || !step) return null
  return (
    <div className={`coach ${panel ? 'low' : ''}`}>
      <GraduationCap size={22} />
      <div className="coach-body">
        <div className="coach-head">
          新手教學
          <span className="coach-dots">
            {Array.from({ length: TUTORIAL_STEPS }, (_, i) => (
              <i key={i} className={i + 1 < step.n ? 'past' : i + 1 === step.n ? 'now' : ''} />
            ))}
          </span>
        </div>
        <div className="coach-text">
          {step.key && <K>{step.key}</K>} {step.text}
        </div>
      </div>
      <span className="coach-skip">
        <K>P</K> 暫停可跳過
      </span>
    </div>
  )
}
