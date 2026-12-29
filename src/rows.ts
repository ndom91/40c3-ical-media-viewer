/** Rows leaving and returning (transitions.dev: list row enter and exit). */
import { calm, token } from './dom.ts'

const timers = new WeakMap<Element, number>()

/** Lets the check draw, fades the row, folds its slot, then calls done. */
export function leave(row: HTMLElement, ticked: boolean, done: () => void): void {
  if (calm.matches) return done()
  const wait = (ms: number, next: () => void) => timers.set(row, window.setTimeout(next, ms))
  wait(ticked ? token('--check-draw') - 50 : token('--check-uncheck'), () => {
    row.dataset.state = 'closed'
    wait(token('--rows-exit') + token('--rows-collapse') + 40, done)
  })
}

/** Stops a row that is on its way out. */
export function stay(row: HTMLElement): void {
  clearTimeout(timers.get(row))
  row.dataset.state = 'open'
}

/** Unfolds a row that just came back, with a brief highlight. */
export function arrive(row: HTMLElement | null): void {
  if (!row || calm.matches) return
  row.dataset.state = 'closed'
  row.dataset.new = ''
  // Two frames: the closed state has to paint before it can open.
  requestAnimationFrame(() => requestAnimationFrame(() => (row.dataset.state = 'open')))
  setTimeout(() => delete row.dataset.new, token('--rows-flash-dur') + token('--rows-enter'))
}
