import { app, current, isSeen, mine } from './app.ts'
import { esc, plural } from './dom.ts'
import type { Tab } from './store.ts'
import type { Talk } from './types.ts'

export const TABS: Record<Tab, string> = { ready: 'To watch', replay: 'Replays', wait: 'Pending', seen: 'Watched' }

const TOPICS: Record<string, [label: string, color: string]> = {
  'Ethics, Society and Politics': ['Politics', '#eb5d9d'],
  'Security and Hacking': ['Security', '#75b54b'],
  'Art, Culture and Beauty': ['Art & culture', '#999fcd'],
  'Chaos Community Creations': ['Community', '#fab93e'],
  Hardware: ['Hardware', '#f28931'],
  Science: ['Science', '#13aea3'],
  Entertainment: ['Entertainment', '#b78fbf'],
}
const COLORS = new Map(Object.values(TOPICS))
export const topic = (t: Talk) => TOPICS[t.track]?.[0] ?? (t.track || t.room.replace(' Bühne', ''))
export const color = (label: string) => COLORS.get(label) ?? '#eb6f83'

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
const time = (seconds: number) => clock.format(seconds * 1000)
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' })
export const dayName = (index: number) => {
  const day = app.data.event.days.find((d) => d.index === index)
  return `Day ${index}${day ? `, ${weekday.format(new Date(day.date))}` : ''}`
}

/** Recorded length, or the scheduled one until there is a recording. */
export const length = (t: Talk) => t.rec?.min ?? Math.round((t.end - t.start) / 60)

export function summary(talks: Talk[]): string {
  const min = talks.reduce((sum, t) => sum + (t.rec?.min ?? 0), 0)
  const length = [min >= 60 && `${Math.floor(min / 60)}h`, min % 60 && `${min % 60}m`].filter(Boolean).join(' ')
  return plural(talks.length, 'talk') + (length && `, ${length}`)
}

const PLAY = '<svg viewBox="0 0 13 14" aria-hidden="true"><path d="M0 0l13 7-13 7z"/></svg>'
const out = (url: string, content: string, cls = '') =>
  `<a${cls && ` class="${cls}"`} href="${esc(url)}" target="_blank" rel="noopener">${content}</a>`

function mainAction(t: Talk): string {
  if (t.rec) return out(t.rec.url, `${PLAY}Watch${t.rec.min ? ` <span>${t.rec.min} min</span>` : ''}`, 'btn go t-press')
  if (t.replay) return out(t.replay, `${PLAY}Replay`, 'btn go t-press')
  if (t.norec) return out(t.hub, 'Event page', 'btn t-press')
  const now = Date.now() / 1000
  if (now > t.end) return out(t.media, 'Check for video', 'btn t-press')
  return `<span class="state">${now < t.start ? `Starts ${time(t.start)}` : 'On now'}</span>`
}

/** Moving single talks between lists, so a friend's find can join your own queue. */
function listAction(t: Talk): string {
  const own = mine()
  const viewingOwn = !app.preview && own && current()?.id === own.id
  if (viewingOwn) return `<button class="link" data-act="drop">Remove from this list</button>`
  if (own && !own.talks.includes(t.id)) return `<button class="link" data-act="take">Add to “${esc(own.name)}”</button>`
  return ''
}

export function row(t: Talk, open: boolean): string {
  const url = t.rec?.url ?? t.replay
  const own = mine()
  const shared = own && (app.preview || current()?.id !== own.id) && own.talks.includes(t.id)
  const facts = [`Day ${t.day}, ${time(t.start)}`, t.room, t.rec && !t.rec.min && 'preliminary recording'].filter(
    Boolean,
  )
  const links = [
    t.replay && out(t.media, 'Check for final video'),
    !t.norec && out(t.hub, 'Event page'),
    listAction(t),
  ].filter(Boolean)
  return `<article class="t-row" data-state="open" data-id="${t.id}"><div class="t-row-clip"><div class="t-row-inner">
<h3>${url ? out(url, esc(t.title)) : esc(t.title)}</h3>
<p class="by"><span class="tp" style="--c:${color(topic(t))}">${esc(topic(t))}</span>${t.by ? ` · ${esc(t.by)}` : ''}${shared ? ' · <span class="both">on your list</span>' : ''}</p>
<div class="act">${mainAction(t)}<button class="more t-press" aria-expanded="${open}">About<span class="t-acc-chevron"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5.5L8 10.5L13 5.5"/></svg></span></button><button class="tick t-press t-press--icon" aria-pressed="${isSeen(t)}" aria-label="Watched: ${esc(t.title)}"><i><svg viewBox="0 0 10.17 10.17" aria-hidden="true"><path d="M1 5.52L3.92 9.17L9.17 1"/></svg></i></button></div>
<div class="t-acc-panel" data-open="${open}"${open ? '' : ' inert'}><div class="t-acc-panel-inner"><div class="about">${t.about ? `<p>${esc(t.about)}</p>` : ''}<p class="f">${facts.map(esc).join(' · ')}</p><div class="links">${links.join('')}</div></div></div></div>
</div></div></article>`
}
