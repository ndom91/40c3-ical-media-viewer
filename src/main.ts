import { CITIZEN, CUBE } from './art.ts'
import { app, current, isSeen, kind, mine, read, save, talks, write } from './app.ts'
import { $, calm, esc, plural, setNumber, smooth, toast, token } from './dom.ts'
import { openHash, pickFile, renderPreview, setupLists } from './lists.ts'
import { KEY, revive, type Tab } from './store.ts'
import { TABS, color, dayName, row, summary, topic } from './view.ts'
import type { Dataset, Talk } from './types.ts'

const SCROLL_KEY = `${KEY}-scroll`
const list = $('list')
const search = $<HTMLInputElement>('q')
const sort = $<HTMLSelectElement>('sort')
const chips = $('chips')
const chipBox = chips.firstElementChild as HTMLElement
const opened = new Set<number>()
const scrollOf: Partial<Record<Tab, number>> = {}

$('cube').setAttribute('d', CUBE)

const query = () => search.value.trim().toLowerCase()
const matching = (q: string) =>
  talks().filter((t) => (q ? `${t.title} ${t.by} ${t.track} ${t.about}`.toLowerCase().includes(q) : kind(t) === app.state.tab))

// ---- Tabs: built once, so the marker slides and the counts cross-fade ----

$('tabs').insertAdjacentHTML('beforeend', Object.entries(TABS).map(([k, label]) => `<button data-k="${k}"><b class="t-subtle-number"></b>${label}</button>`).join(''))
const pill = $('tabs').querySelector<HTMLElement>('.t-tabs-pill')!
const tabs = [...$('tabs').querySelectorAll('button')]

function mark(animate: boolean) {
  const tab = tabs.find((b) => b.hasAttribute('aria-current'))
  pill.style.opacity = tab ? '1' : '0'
  if (!tab?.offsetWidth) return
  if (!animate) pill.style.transition = 'none'
  pill.style.transform = `translateX(${tab.offsetLeft}px)`
  pill.style.width = `${tab.offsetWidth}px`
  if (!animate) {
    void pill.offsetWidth
    pill.style.transition = ''
  }
}
new ResizeObserver(() => mark(false)).observe($('tabs'))

// ---- Rendering ----

let chipView = ''

/** Everything around the talks: names, progress, tabs, topics, sort. */
function drawFrame() {
  const { state } = app
  const q = query()
  const all = talks()
  const up = all.filter((t) => t.rec)
  const left = up.filter((t) => !isSeen(t)).reduce((sum, t) => sum + (t.rec?.min ?? 0), 0)
  renderPreview()
  $('switch').firstElementChild!.textContent = app.preview ? 'My lists' : (current()?.name ?? '')
  $('switch').hidden = !state.lists.length
  $('share').hidden = !!app.preview
  const [count, hours] = $('sub').children as unknown as [HTMLElement, HTMLElement]
  count.textContent = `${up.length} of ${all.length} are up`
  hours.hidden = !left
  setNumber(hours.querySelector('b')!, Math.max(1, Math.round(left / 60)))
  ;($('prog').firstElementChild as HTMLElement).style.setProperty('--value', String(up.length ? up.filter(isSeen).length / up.length : 0))

  for (const tab of tabs) {
    setNumber(tab.firstElementChild as HTMLElement, all.filter((t) => kind(t) === tab.dataset.k).length)
    if (tab.dataset.k === state.tab && !q) tab.setAttribute('aria-current', 'page')
    else tab.removeAttribute('aria-current')
  }
  mark(true)

  const found = matching(q)
  const counts = new Map<string, number>()
  for (const t of found) counts.set(topic(t), (counts.get(topic(t)) ?? 0) + 1)
  if (!counts.has(state.topic)) state.topic = ''
  chips.hidden = counts.size < 2
  const view = q ? 'search' : state.tab
  const existing = [...chipBox.children] as HTMLElement[]
  const total = (label: string) => String(label ? counts.get(label) : found.length)
  if (chipView === view && existing.length === counts.size + 1 && existing.every((b) => !b.dataset.t || counts.has(b.dataset.t)))
    // Same topics as before: update in place so the selection fades across.
    for (const b of existing) {
      b.setAttribute('aria-pressed', String(b.dataset.t === state.topic))
      b.querySelector('b')!.textContent = total(b.dataset.t!)
    }
  else
    chipBox.innerHTML = ['', ...[...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)]
      .map((label) => `<button data-t="${esc(label)}" style="--c:${label ? color(label) : 'var(--acc)'}" aria-pressed="${label === state.topic}"><span class="t-press">${esc(label || 'All')} <b>${total(label)}</b></span></button>`)
      .join('')
  chipView = view
  sort.value = state.sort
  sort.hidden = !q && (state.tab === 'wait' || state.tab === 'replay')
}

const EMPTY: Record<Tab, [string, string]> = {
  ready: ['All caught up', 'Every released talk on this list is ticked off.'],
  replay: ['No replays', 'Everything here has a final recording or is watched.'],
  wait: ['Nothing pending', 'Every talk on this list is up or watched.'],
  seen: ['Nothing watched yet', 'Tick the box beside a talk and it moves here.'],
}

function drawTalks() {
  const { state } = app
  const q = query()
  const found = matching(q).filter((t) => !state.topic || topic(t) === state.topic)
  const groups: [string, Talk[]][] = []
  if (q) groups.push([plural(found.length, 'result'), found])
  else if (state.sort === 'short' && !sort.hidden) groups.push(['Shortest first', [...found].sort((a, b) => (a.rec?.min ?? 999) - (b.rec?.min ?? 999))])
  else {
    const never = (t: Talk) => state.tab === 'wait' && !!t.norec
    for (const day of new Set(found.map((t) => t.day))) groups.push([dayName(day), found.filter((t) => t.day === day && !never(t))])
    groups.push(['Not being recorded', found.filter(never)])
  }
  const [title, text] = q ? ['No matches', 'Try a speaker, topic or fewer words.'] : EMPTY[state.tab]
  list.innerHTML =
    groups
      .filter(([, items]) => items.length)
      .map(([name, items]) => `<section><h2>${esc(name)}<small>${q ? '' : summary(items)}</small></h2>${items.map((t) => row(t, opened.has(t.id))).join('')}</section>`)
      .join('') || `<div class="empty${q ? '' : ' reveal'}">${CITIZEN}<b>${title}</b><div>${text}</div></div>`
}

function drawWelcome() {
  list.innerHTML = `<div class="empty reveal welcome">${CITIZEN}<b>Bring your favorites</b>
<div>See which of your starred 40C3 talks have a recording, watch them, and tick them off.</div>
<div><button class="btn go t-press" id="import">Choose .ics file</button></div>
<div class="how">Get the file on the <a href="https://events.ccc.de/congress/2026/hub/en/" target="_blank" rel="noopener">40C3 hub</a>: Schedule, My schedule, iCal Export. Or open a list link from a friend.</div></div>`
  $('import').onclick = () => pickFile()
}

function draw() {
  const show = !!current()
  document.body.dataset.view = show ? 'list' : 'welcome'
  renderPreview()
  if (!show) return drawWelcome()
  drawFrame()
  drawTalks()
}

function enter(direction: number) {
  list.classList.remove('enter')
  list.style.setProperty('--dir', String(direction))
  void list.offsetWidth
  list.classList.add('enter')
}
list.onanimationend = (e) => e.target === list && list.classList.remove('enter')

function changeList() {
  search.value = ''
  search.parentElement!.classList.remove('has')
  for (const k in scrollOf) delete scrollOf[k as Tab]
  draw()
  scrollTo(0, 0)
  untuck()
  enter(0)
}

// ---- Topics tuck away while scrolling down ----

let lastY = scrollY
function untuck() {
  document.body.classList.remove('tuck')
  lastY = scrollY
}
addEventListener('scroll', () => {
  const delta = scrollY - lastY
  if (Math.abs(delta) < 8) return
  lastY = scrollY
  const inside = scrollY > list.offsetTop + 40 && scrollY + innerHeight < document.documentElement.scrollHeight - 4
  document.body.classList.toggle('tuck', delta > 0 && inside && !chips.contains(document.activeElement))
}, { passive: true })

// ---- Watched ticks ----

const leaving = new WeakMap<Element, number>()
const article = (id: number) => list.querySelector<HTMLElement>(`[data-id="${id}"]`)

function setSeen(id: number, value: boolean) {
  if (value) app.state.seen[id] = 1
  else delete app.state.seen[id]
  save()
}

function gone(el: HTMLElement) {
  if (!el.isConnected) return
  const section = el.closest('section')!
  el.remove()
  const ids = [...section.querySelectorAll('article')].map((a) => Number(a.dataset.id))
  if (!ids.length) return drawTalks()
  section.querySelector('small')!.textContent = summary(ids.flatMap((id) => app.byId.get(id) ?? []))
}

/** Lets the check draw, fades the row, then folds its slot. */
function leave(el: HTMLElement, ticked: boolean) {
  if (calm.matches) return gone(el)
  const wait = ticked ? token('--check-draw') - 50 : token('--check-uncheck')
  leaving.set(el, window.setTimeout(() => {
    el.dataset.state = 'closed'
    leaving.set(el, window.setTimeout(() => gone(el), token('--rows-exit') + token('--rows-collapse') + 40))
  }, wait))
}

/** Unfolds a row that just came back. */
function arrive(id: number) {
  const el = article(id)
  if (!el || calm.matches || query()) return
  el.dataset.state = 'closed'
  el.dataset.new = ''
  requestAnimationFrame(() => requestAnimationFrame(() => (el.dataset.state = 'open')))
  setTimeout(() => delete el.dataset.new, token('--rows-flash-dur') + token('--rows-enter'))
}

function tick(id: number) {
  const value = !app.state.seen[id]
  setSeen(id, value)
  if (value) navigator.vibrate?.(10)
  toast(value ? 'Marked as watched' : 'Back on the list', 'Undo', () => {
    setSeen(id, !value)
    draw()
    arrive(id)
  })
  const el = article(id)
  if (!el) return draw()
  clearTimeout(leaving.get(el))
  el.dataset.state = 'open'
  el.querySelector('.tick')!.setAttribute('aria-pressed', String(value))
  drawFrame()
  if (!query() && kind(app.byId.get(id)!) !== app.state.tab) leave(el, value)
}

function moveTalk(id: number, add: boolean) {
  const own = mine()
  if (!own) return
  const before = own.talks
  own.talks = add ? [...before, id].sort((a, b) => a - b) : before.filter((n) => n !== id)
  save()
  draw()
  toast(add ? `Added to “${own.name}”` : `Removed from “${own.name}”`, 'Undo', () => {
    own.talks = before
    save()
    draw()
    if (!add) arrive(id)
  })
}

list.onclick = (e) => {
  const el = e.target as Element
  const row = el.closest('article')
  if (!row) return
  const id = Number(row.dataset.id)
  const link = el.closest<HTMLAnchorElement>('a[target]')
  if (link) {
    const talk = app.byId.get(id)
    if (link.href === talk?.rec?.url || link.href === talk?.replay) {
      app.state.opened = { id, at: Date.now() }
      save()
    }
    return
  }
  const more = el.closest('.more')
  if (more) {
    const open = !opened.has(id)
    if (open) opened.add(id)
    else opened.delete(id)
    more.setAttribute('aria-expanded', String(open))
    const panel = row.querySelector<HTMLElement>('.t-acc-panel')!
    panel.dataset.open = String(open)
    panel.inert = !open
  }
  if (el.closest('.tick')) tick(id)
  const act = el.closest<HTMLElement>('[data-act]')?.dataset.act
  if (act) moveTalk(id, act === 'take')
}

// ---- Tabs, topics, sort, search ----

$('tabs').onclick = (e) => {
  const button = (e.target as Element).closest('button')
  if (!button) return
  const { state } = app
  const searching = !!search.value
  const from = tabs.findIndex((b) => b.dataset.k === state.tab)
  const same = button.dataset.k === state.tab && !searching
  toast()
  if (!searching) scrollOf[state.tab] = scrollY
  state.tab = button.dataset.k as Tab
  state.topic = ''
  search.value = ''
  search.parentElement!.classList.remove('has')
  save()
  draw()
  if (same) return scrollTo({ top: 0, behavior: smooth() })
  scrollTo(0, scrollOf[state.tab] ?? 0)
  untuck()
  enter(Math.sign(tabs.indexOf(button) - from))
}

chips.onclick = (e) => {
  const button = (e.target as Element).closest('button')
  if (!button) return
  app.state.topic = button.dataset.t!
  save()
  draw()
  enter(0)
  button.scrollIntoView({ inline: 'center', block: 'nearest', behavior: smooth() })
  const top = list.getBoundingClientRect().top + scrollY - chips.offsetHeight
  if (scrollY > top) scrollTo(0, top)
  button.blur()
  untuck()
}

sort.onchange = () => {
  app.state.sort = sort.value === 'short' ? 'short' : 'day'
  save()
  draw()
  enter(0)
}

function searched() {
  app.state.topic = ''
  search.parentElement!.classList.toggle('has', !!search.value)
  $('clr').tabIndex = search.value ? 0 : -1
  draw()
}
search.oninput = searched
search.onkeydown = (e) => e.key === 'Enter' && search.blur()
search.onfocus = () => {
  // Phones: bring the box to the top so results show above the keyboard.
  if (innerWidth < 760) setTimeout(() => scrollTo({ top: search.getBoundingClientRect().top + scrollY - 8, behavior: smooth() }), 60)
}
$('clr').onclick = () => {
  search.value = ''
  searched()
  search.focus()
}

// ---- Coming back ----

/** After a while away on a video, offer to tick it off. */
function askFinished() {
  const last = app.state.opened
  if (!last) return
  const minutes = (Date.now() - last.at) / 60_000
  const talk = app.byId.get(last.id)
  if (talk && minutes < 5) return
  app.state.opened = null
  save()
  if (talk && !isSeen(talk) && minutes < 720) toast(`Finished “${talk.title}”?`, 'Tick it off', () => tick(talk.id), 10_000)
}

let drawn = Date.now()
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return write(SCROLL_KEY, JSON.stringify({ tab: app.state.tab, list: app.state.active, y: scrollY, at: Date.now() }))
  if (Date.now() - drawn > 60_000) {
    // "Starts" and "On now" labels go stale.
    drawn = Date.now()
    draw()
  }
  askFinished()
})

function restoreScroll() {
  try {
    const last = JSON.parse(read(SCROLL_KEY) ?? 'null')
    if (last?.tab !== app.state.tab || last.list !== app.state.active || Date.now() - last.at > 6 * 3_600_000) return
    requestAnimationFrame(() => {
      scrollTo(0, last.y)
      untuck()
    })
  } catch {
    // Not worth more than starting at the top.
  }
}

// ---- Start ----

function drawError() {
  document.body.dataset.view = 'error'
  list.innerHTML = `<div class="empty reveal">${CITIZEN}<b>Couldn’t load the talks</b><div>Check your connection. Your lists are safe.</div><div><button class="btn go t-press" id="retry">Try again</button></div></div>`
  $('retry').onclick = () => void start()
}

async function start() {
  try {
    const res = await fetch('/data/40c3.json')
    if (!res.ok) throw new Error(String(res.status))
    app.data = (await res.json()) as Dataset
  } catch {
    return drawError()
  }
  app.byId = new Map(app.data.talks.map((t) => [t.id, t]))
  const updated = new Date(app.data.updated)
  $('updated').textContent = `Recordings last changed ${updated.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })} (Hamburg time). Checked every few hours.`
  const shared = openHash()
  draw()
  if (!shared) restoreScroll()
  askFinished()
}

setupLists(changeList)
addEventListener('hashchange', () => openHash() && changeList())
// Another tab changed something: pick it up.
addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  app.state = revive(e.newValue)
  draw()
})
// iOS only applies :active styles while a touch listener exists.
document.addEventListener('touchstart', () => {}, { passive: true })
void start()
