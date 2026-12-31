/** Where the page is scrolled to: per tab, across visits, and through each day. */
import { app, read, write } from './app.ts'
import { $ } from './dom.ts'
import { KEY, type Tab } from './store.ts'

const SCROLL_KEY = `${KEY}-scroll`
const list = $('list')
const wide = matchMedia('(min-width: 760px)')
/** Phones scroll the area above the nav, wider screens the page (see style.css). */
export const scroller = () => (wide.matches ? document.documentElement : $('scroll'))
let perTab: Partial<Record<Tab, number>> = {}
/** Whether the tab we left was too short to scroll its header away. */
let short = false

/** The point where the header has just left the screen. */
const listTop = () => Math.round(list.getBoundingClientRect().top + scroller().scrollTop)

export const forgetScroll = () => void (perTab = {})
export function rememberTab(): void {
  const { scrollTop, scrollHeight, clientHeight } = scroller()
  perTab[app.state.tab] = scrollTop
  short = scrollHeight - clientHeight < listTop()
}

/**
 * Call after drawing another tab. With the header on screen nothing moves. With
 * it scrolled away it stays away, and the tab opens where it was left. Coming
 * from a short tab, where the header always shows, also opens where it was left.
 */
export function restoreTab(before: number): void {
  const top = listTop()
  const left = perTab[app.state.tab]
  if (short && left !== undefined) return scroller().scrollTo(0, left)
  scroller().scrollTo(0, before < top ? before : Math.max(left ?? 0, top))
}

/** Scrolls back to the first talk after filtering, but never down to it. */
export function toFirstTalk(): void {
  scroller().scrollTo(0, Math.min(scroller().scrollTop, listTop()))
}

export function saveScroll(): void {
  const { tab, active } = app.state
  write(SCROLL_KEY, JSON.stringify({ tab, list: active, y: scroller().scrollTop, at: Date.now() }))
}

/** Picks up where the last visit ended, if that was today. */
export function restoreVisit(): void {
  try {
    const last = JSON.parse(read(SCROLL_KEY) ?? 'null')
    if (last?.tab === app.state.tab && last.list === app.state.active && Date.now() - last.at < 6 * 3_600_000)
      requestAnimationFrame(() => scroller().scrollTo(0, last.y))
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
// Capturing catches both the page and #scroll.
addEventListener('scroll', fillRulers, { capture: true, passive: true })
addEventListener('resize', fillRulers)
