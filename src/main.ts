import { CITIZEN, CUBE } from './art.ts'
import { app, current, isSeen, kind, mine, save, talks } from './app.ts'
import { $, esc, plural, setNumber, smooth, toast } from './dom.ts'
import { openHash, pickFile, renderPreview, setupLists } from './lists.ts'
import { arrive, leave, stay } from './rows.ts'
import {
  fillRulers,
  forgetScroll,
  rememberTab,
  restoreTab,
  restoreVisit,
  saveScroll,
  scroller,
  toFirstTalk,
} from './scroll.ts'
import { KEY, revive, type Tab } from './store.ts'
import { TABS, color, dayName, length, row, summary, topic } from './view.ts'
import type { Dataset, Talk } from './types.ts'

const list = $('list')
const search = $<HTMLInputElement>('q')
const sort = $<HTMLSelectElement>('sort')
const chips = $('chips')
const chipBox = chips.firstElementChild as HTMLElement
const opened = new Set<number>()

$('cube').setAttribute('d', CUBE)

const query = () => search.value.trim().toLowerCase()
const matching = (q: string) =>
  talks().filter((t) =>
    q ? `${t.title} ${t.by} ${t.track} ${t.about}`.toLowerCase().includes(q) : kind(t) === app.state.tab,
  )

// ---- Tabs: built once, so the marker slides and the counts cross-fade ----

$('tabs').insertAdjacentHTML(
  'beforeend',
  Object.entries(TABS)
    .map(([k, label]) => `<button data-k="${k}"><b class="t-subtle-number"></b> ${label}</button>`)
    .join(''),
)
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
  $('share').hidden = !!app.preview || !all.length
  const [count, hours] = $('sub').children as unknown as [HTMLElement, HTMLElement]
  count.textContent = `${up.length} of ${all.length} videos out`
  hours.hidden = !left
  setNumber(hours.querySelector('b')!, Math.max(1, Math.round(left / 60)))

  for (const tab of tabs) {
    const n = all.filter((t) => kind(t) === tab.dataset.k).length
    setNumber(tab.firstElementChild as HTMLElement, n)
    tab.setAttribute('aria-label', `${n} ${TABS[tab.dataset.k as Tab]}`)
    if (tab.dataset.k === state.tab && !q) tab.setAttribute('aria-current', 'page')
    else tab.removeAttribute('aria-current')
  }
  mark(true)

  const found = matching(q)
  const counts = new Map<string, number>()
  for (const t of found) counts.set(topic(t), (counts.get(topic(t)) ?? 0) + 1)
  if (!counts.has(state.topic)) state.topic = ''
  const view = q ? 'search' : state.tab
  const existing = [...chipBox.children] as HTMLElement[]
  const total = (label: string) => String(label ? counts.get(label) : found.length)
  if (
    chipView === view &&
    existing.length === counts.size + 1 &&
    existing.every((b) => !b.dataset.t || counts.has(b.dataset.t))
  )
    // Same topics as before: update in place so the selection fades across.
    for (const b of existing) {
      b.setAttribute('aria-pressed', String(b.dataset.t === state.topic))
      b.querySelector('b')!.textContent = total(b.dataset.t!)
    }
  else
    chipBox.innerHTML = ['', ...[...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)]
      .map(
        (label) =>
          `<button data-t="${esc(label)}" style="--c:${label ? color(label) : 'var(--acc)'}" aria-pressed="${label === state.topic}"><span class="t-press">${esc(label || 'All')} <b>${total(label)}</b></span></button>`,
      )
      .join('')
  chipView = view
  sort.value = state.sort
}

const EMPTY: Record<Tab, [string, string]> = {
  ready: ['All caught up', 'You’ve watched every video that’s out so far.'],
  replay: ['No replays', 'Raw stream recordings show up here until the edited video is out.'],
  wait: ['Nothing pending', 'You’re not waiting for any more videos on this list.'],
  seen: ['Nothing watched yet', 'Tick “Watched” on a talk and it moves here.'],
}

function drawTalks() {
  const { state } = app
  const q = query()
  const found = matching(q).filter((t) => !state.topic || topic(t) === state.topic)
  const groups: [string, Talk[]][] = []
  if (q) groups.push([plural(found.length, 'result'), found])
  else if (state.sort === 'short') groups.push(['Shortest first', [...found].sort((a, b) => length(a) - length(b))])
  else {
    const never = (t: Talk) => state.tab === 'wait' && !!t.norec
    for (const day of new Set(found.map((t) => t.day)))
      groups.push([dayName(day), found.filter((t) => t.day === day && !never(t))])
    groups.push(['Not being recorded', found.filter(never)])
  }
  const [title, text] = q
    ? ['No matches', 'Try fewer words, or the name of a speaker.']
    : talks().length
      ? EMPTY[state.tab]
      : ['This list is empty', 'Tap its name above to update it from an .ics file.']
  const hint = !q && state.tab === 'replay' && found.length
  list.innerHTML =
    (hint ? '<p class="hint">Raw stream recordings to tide you over until the edited videos are out.</p>' : '') +
    (groups
      .filter(([, items]) => items.length)
      .map(
        ([name, items]) =>
          `<section><h2>${esc(name)}<small>${q ? '' : summary(items)}</small><i class="ruler" aria-hidden="true"></i></h2>${items.map((t) => row(t, opened.has(t.id))).join('')}</section>`,
      )
      .join('') || `<div class="empty${q ? '' : ' reveal'}">${CITIZEN}<b>${title}</b><div>${text}</div></div>`)
  fillRulers()
}

function drawWelcome() {
  const source = (url: string, name: string, path: string) =>
    `<li><a href="${url}" target="_blank" rel="noopener">${name}</a><span>${path}</span></li>`
  list.innerHTML = `<div class="empty reveal welcome">${CITIZEN}<b>Watch the talks you starred</b>
<div>See which videos are out, tick them off, and share your list.</div>
<div><button class="btn go t-press" id="import">Choose your .ics file</button></div>
<div class="how"><p>Where to get the file</p><ul>
${source('https://fahrplan.events.ccc.de/congress/2026/fahrplan/', 'Fahrplan', 'My Schedule → Download iCal')}
${source('https://events.ccc.de/congress/2026/hub/en/schedule/?favorited=1', '40C3 hub', 'My schedule → iCal Export')}
</ul></div></div>`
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
list.addEventListener('animationend', (e) => e.target === list && list.classList.remove('enter'))

function changeList() {
  search.value = ''
  search.parentElement!.classList.remove('has')
  forgetScroll()
  draw()
  scroller().scrollTo(0, 0)
  enter(0)
}

// ---- Watched ticks ----

const article = (id: number) => list.querySelector<HTMLElement>(`[data-id="${id}"]`)

function setSeen(id: number, value: boolean) {
  if (value) app.state.seen[id] = 1
  else delete app.state.seen[id]
  save()
}

/** Takes a row off the page without redrawing the rest. */
function removeRow(el: HTMLElement) {
  if (!el.isConnected) return
  const section = el.closest('section')!
  // Keyboard users continue at the next talk instead of the top of the page.
  const next = el.contains(document.activeElement) && (el.nextElementSibling ?? el.previousElementSibling)
  el.remove()
  if (next) next.querySelector<HTMLElement>('.tick')?.focus({ preventScroll: true })
  const ids = [...section.querySelectorAll('article')].map((a) => Number(a.dataset.id))
  if (!ids.length) return drawTalks()
  section.querySelector('small')!.textContent = summary(ids.flatMap((id) => app.byId.get(id) ?? []))
  fillRulers()
}

function tick(id: number) {
  const value = !app.state.seen[id]
  setSeen(id, value)
  if (value) navigator.vibrate?.(10)
  toast(value ? 'Marked as watched' : 'Back on the list', 'Undo', () => {
    setSeen(id, !value)
    draw()
    if (!query()) arrive(article(id))
  })
  const el = article(id)
  if (!el) return draw()
  stay(el)
  el.querySelector('.tick')!.setAttribute('aria-pressed', String(value))
  drawFrame()
  if (!query() && kind(app.byId.get(id)!) !== app.state.tab) leave(el, value, () => removeRow(el))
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
    if (!add) arrive(article(id))
  })
}

list.onclick = (e) => {
  const el = e.target as Element
  const item = el.closest('article')
  if (!item) return
  const id = Number(item.dataset.id)
  const link = el.closest<HTMLAnchorElement>('a[target]')
  if (link) {
    const talk = app.byId.get(id)
    if (link.href === talk?.rec?.url || link.href === talk?.replay) {
      app.state.opened = { id, at: Date.now() }
      save()
    }
    return
  }
  // The title and speakers open the details too, unless you were selecting their text.
  if (el.closest('.more') || (el.closest('h3, .by') && getSelection()?.type !== 'Range')) {
    const open = !opened.has(id)
    if (open) opened.add(id)
    else opened.delete(id)
    item.querySelector('.more')!.setAttribute('aria-expanded', String(open))
    const panel = item.querySelector<HTMLElement>('.t-acc-panel')!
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
  const before = scroller().scrollTop
  if (!searching) rememberTab()
  state.tab = button.dataset.k as Tab
  state.topic = ''
  search.value = ''
  search.parentElement!.classList.remove('has')
  save()
  draw()
  if (same) return scroller().scrollTo({ top: 0, behavior: smooth() })
  restoreTab(before)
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
  toFirstTalk()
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
// addEventListener, not onkeydown: there, returning false would swallow the key.
search.addEventListener('keydown', (e) => e.key === 'Enter' && search.blur())
search.onfocus = () => {
  // Phones: bring the box to the top so results show above the keyboard.
  if (innerWidth < 760)
    setTimeout(() => scroller().scrollBy({ top: search.getBoundingClientRect().top - 8, behavior: smooth() }), 60)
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
  if (talk && !isSeen(talk) && minutes < 720)
    toast(`Finished “${talk.title}”?`, 'Tick it off', () => tick(talk.id), 10_000)
}

let drawn = Date.now()
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return saveScroll()
  if (Date.now() - drawn > 60_000) {
    // "Starts" and "On now" labels go stale.
    drawn = Date.now()
    draw()
  }
  askFinished()
  void refresh()
})

// ---- Start ----

function drawError() {
  document.body.dataset.view = 'error'
  list.innerHTML = `<div class="empty reveal">${CITIZEN}<b>Couldn’t load the talks</b><div>Are you offline? Your lists are safe either way.</div><div><button class="btn go t-press" id="retry">Try again</button></div></div>`
  $('retry').onclick = () => void start()
}

let loaded = 0

async function load() {
  const res = await fetch('/data/40c3.json')
  if (!res.ok) throw new Error(String(res.status))
  app.data = (await res.json()) as Dataset
  app.byId = new Map(app.data.talks.map((t) => [t.id, t]))
  loaded = Date.now()
  const when = new Date(app.data.updated).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  })
  $('updated').textContent = `Videos updated ${when}.`
}

async function start() {
  try {
    await load()
  } catch {
    return drawError()
  }
  const shared = openHash()
  draw()
  if (!shared) restoreVisit()
  askFinished()
}

/** An installed app can stay open for days, so look for new videos now and then. */
async function refresh() {
  if (!loaded || document.hidden || Date.now() - loaded < 15 * 60_000) return
  const { updated } = app.data
  const before = new Set(talks().flatMap((t) => (t.rec ? t.id : [])))
  try {
    await load()
  } catch {
    return // Offline: keep what we have and try again next time.
  }
  if (app.data.updated === updated) return
  draw()
  const fresh = talks().filter((t) => t.rec && !before.has(t.id)).length
  if (fresh) toast(`${plural(fresh, 'new video')} on this list`)
}
setInterval(refresh, 15 * 60_000)

setupLists(changeList)
// Returning visitors get their layout at once, so nothing jumps when the talks arrive.
const saved = current()
if (saved) {
  document.body.dataset.view = 'list'
  $('switch').firstElementChild!.textContent = saved.name
  $('sub').firstElementChild!.textContent = plural(saved.talks.length, 'talk')
}
addEventListener('hashchange', () => openHash() && changeList())
// Another tab changed something: pick it up.
addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  // Take its lists and ticks, but keep showing what this tab was showing.
  const { tab, sort, topic, active } = app.state
  app.state = { ...revive(e.newValue), tab, sort, topic }
  if (app.state.lists.some((l) => l.id === active)) app.state.active = active
  draw()
})
// iOS only applies :active styles while a touch listener exists.
document.addEventListener('touchstart', () => {}, { passive: true })
void start()
