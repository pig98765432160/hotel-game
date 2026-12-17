/**
 * 會員紀錄（企劃書：第 2 週解鎖）。
 * 每位入住過的客人都會記下來：住過幾次、上次看出來的個性。
 * 回頭客來的時候，訂房單上會顯示紀錄，幫你猜他的個性。
 */
import type { Tag } from './personality'

export interface Member {
  visits: number
  tag?: Tag
  lastDay: number
}

const KEY = 'hotel-members-v1'

function load(): Record<string, Member> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Member>
  } catch {
    return {}
  }
}

const members: Record<string, Member> = load()

export function memberOf(name: string): Member | undefined {
  return members[name]
}

/** 今天以前住過、可以當回頭客的名字 */
export function returningNames(day: number): string[] {
  return Object.keys(members).filter((n) => members[n].lastDay < day)
}

/** 客人拿到房卡入住時記一筆 */
export function recordStay(name: string, tag: Tag | undefined, day: number) {
  const m = members[name]
  members[name] = { visits: m && m.lastDay === day ? m.visits : (m?.visits ?? 0) + 1, tag, lastDay: day }
  localStorage.setItem(KEY, JSON.stringify(members))
}

export function clearMembers() {
  for (const k of Object.keys(members)) delete members[k]
  localStorage.removeItem(KEY)
}
