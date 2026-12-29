/** Where the page is scrolled to: per tab, across visits, and through each day. */
import { app, read, write } from './app.ts'
import { $ } from './dom.ts'
import { KEY, type Tab } from './store.ts'

const SCROLL_KEY = `${KEY}-scroll`
const list = $('list')
let perTab: Partial<Record<Tab, number>> = {}

/** The point where the header has just left the screen. */
const listTop = () => Math.round(list.getBoundingClientRect().top + scrollY)

export const forgetScroll = () => void (perTab = {})
export const rememberTab = () => void (perTab[app.state.tab] = scrollY)

/**
 * Call after drawing another tab. With the header on screen nothing moves. With
 * it scrolled away it stays away, and the tab opens where it was left.
 */
export function restoreTab(before: number): void {
  const top = listTop()
  scrollTo(0, before < top ? before : Math.max(perTab[app.state.tab] ?? 0, top))
}

/** Scrolls back to the first talk after filtering, but never down to it. */
export function toFirstTalk(): void {
  scrollTo(0, Math.min(scrollY, listTop()))
}

export function saveScroll(): void {
  write(SCROLL_KEY, JSON.stringify({ tab: app.state.tab, list: app.state.active, y: scrollY, at: Date.now() }))
}

/** Picks up where the last visit ended, if that was today. */
export function restoreVisit(): void {
  try {
    const last = JSON.parse(read(SCROLL_KEY) ?? 'null')
    if (last?.tab === app.state.tab && last.list === app.state.active && Date.now() - last.at < 6 * 3_600_000)
      requestAnimationFrame(() => scrollTo(0, last.y))
  } catch {
    // Not worth more than starting at the top.
  }
}

// ---- Day rulers fill as you scroll through a day ----

let queued = false
export function fillRulers(): void {
  if (queued) return
  queued = true
  requestAnimationFrame(() => {
    queued = false
    // Read everything first, then write, so the browser lays out only once.
    const days = [...list.querySelectorAll<HTMLElement>('section')].map((day) => {
      const heading = day.firstElementChild as HTMLElement
      const { top, height } = day.getBoundingClientRect()
      return { heading, read: -top / Math.max(1, height - heading.offsetHeight) }
    })
    for (const { heading, read } of days) heading.style.setProperty('--read', Math.min(1, Math.max(0, read)).toFixed(4))
  })
}
addEventListener('scroll', fillRulers, { passive: true })
addEventListener('resize', fillRulers)
