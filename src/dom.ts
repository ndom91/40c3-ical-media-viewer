export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
export const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** A motion token from the stylesheet, in ms. */
export const token = (name: string) =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0
export const smooth = (): ScrollBehavior => (calm.matches ? 'auto' : 'smooth')
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Cross-fades only the digits that changed (transitions.dev: number subtle change). */
export function setNumber(el: HTMLElement, next: number): void {
  const prev = el.dataset.n
  const text = String(next)
  if (prev === text) return
  el.dataset.n = text
  el.classList.remove('is-animating')
  if (prev === undefined) {
    el.textContent = text
    return
  }
  el.style.setProperty('--subtle-dir', next > Number(prev) ? '1' : '-1')
  el.replaceChildren()
  const same = prev.length === text.length
  const span = (cls: string, content = '') =>
    Object.assign(document.createElement('span'), { className: cls, textContent: content })
  for (const [i, digit] of [...text].entries()) {
    if (same && prev[i] === digit) {
      el.append(digit)
      continue
    }
    const slot = span('t-subtle-slot')
    if (same) {
      const old = span('t-subtle-old', prev[i])
      old.ariaHidden = 'true'
      slot.append(old)
    }
    slot.append(span('t-subtle-new', digit))
    el.append(slot)
  }
  void el.offsetHeight
  el.classList.add('is-animating')
}

let timer = 0
let action: (() => void) | undefined
export function toast(message = '', label = '', run?: () => void, ms = 5000): void {
  clearTimeout(timer)
  const box = $('toast')
  const button = $('undo')
  if (message) {
    box.firstElementChild!.textContent = message
    button.textContent = label
    button.hidden = !run
    action = run
    timer = window.setTimeout(() => toast(), ms)
  }
  box.classList.toggle('is-open', !!message)
  button.tabIndex = message ? 0 : -1
}
$('undo').onclick = () => {
  const run = action
  toast()
  run?.()
}
