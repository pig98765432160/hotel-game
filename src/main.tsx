import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { useGame } from './store'
import { playerMotion } from './scene/Player'
import { useElevator } from './scene/Elevator'
import { guestRuntime, useGuests } from './guests'
import { useStaff } from './scene/Staff'

// 開發模式下把狀態掛到 window，方便在主控台除錯
import { startDrunk, useDrunk } from './drunk'
import { wakeCall } from './wakeup'
import { startFlood } from './chain'
import * as tourMod from './tour'
import * as fxMod from './fx'
import * as overbookMod from './overbook'
if (import.meta.env.DEV) Object.assign(window, { __game: useGame, __player: playerMotion, __elevator: useElevator, __guests: useGuests, __staff: useStaff, __guestRuntime: guestRuntime, __drunk: { startDrunk, useDrunk }, __wake: { wakeCall }, __chain: { startFlood }, __tour: tourMod, __fx: fxMod, __overbook: overbookMod })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
