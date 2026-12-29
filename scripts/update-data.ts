/**
 * Merges the 40C3 schedule, the media.ccc.de recordings and the stream replays
 * into public/data/40c3.json. Writes only when something changed.
 *
 *   npm run data
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Dataset, Talk } from '../src/types.ts'

const SCHEDULE = 'https://api.events.ccc.de/congress/2026/schedule.json'
const MEDIA = 'https://api.media.ccc.de/public/conferences/40c3'
const REPLAY = 'https://streaming.media.ccc.de/40c3/relive'
const OUT = fileURLToPath(new URL('../public/data/40c3.json', import.meta.url))

interface ScheduleEvent {
  id: number
  guid: string
  slug: string
  url?: string
  title: string
  date: string
  end?: string
  duration?: string
  track?: string | null
  abstract?: string | null
  description?: string | null
  persons?: { public_name?: string; name?: string }[]
  do_not_record?: boolean | null
}
export interface Schedule {
  schedule: {
    conference: {
      acronym: string
      title: string
      rooms: { name: string; stream_id?: string | null }[]
      days: { index: number; date: string; rooms: Record<string, ScheduleEvent[]> }[]
    }
  }
}
export interface Media {
  events: { guid: string; frontend_link: string; length?: number | null }[]
}

const ABOUT = 420

export function plain(text: string): string {
  const flat = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*#`~>]+|-{3,}|(?<!\w)_+|_+(?!\w)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (flat.length <= ABOUT) return flat
  return `${flat
    .slice(0, ABOUT)
    .replace(/\s\S*$/, '')
    .replace(/[,.;:]+$/, '')} …`
}

/**
 * Share links store these ids, so they must never change. Official talks have a
 * number that is also in their slug. Everything else (workshops, meetups) can
 * reuse numbers, so those get one derived from their permanent guid instead.
 */
export function talkId(e: { id: number; guid: string; slug: string }): number {
  const number = Number(/^40c3-(?:[a-z-]+-)?(\d+)-/.exec(e.slug)?.[1])
  return number === e.id ? number : 2 ** 31 + (parseInt(e.guid.slice(0, 8), 16) % 2 ** 31)
}

const minutes = (hhmm = '0:0') => hhmm.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
const https = (url: string | undefined, fallback: string) => (url?.startsWith('https://') ? url : fallback)

export function merge(schedule: Schedule, media: Media, replays: Set<string>): Omit<Dataset, 'updated'> {
  const { conference } = schedule.schedule
  const recordings = new Map(media.events.map((e) => [e.guid, e]))
  // Rooms with a stream get recorded. Some stages record without saying so, which
  // shows as soon as one of their talks is up.
  const recorded = new Set(conference.rooms.filter((r) => r.stream_id).map((r) => r.name))
  for (const day of conference.days)
    for (const [room, events] of Object.entries(day.rooms))
      if (events.some((e) => recordings.has(e.guid))) recorded.add(room)
  const talks: Talk[] = []
  const done = new Set<string>()

  for (const day of conference.days)
    for (const [room, events] of Object.entries(day.rooms))
      for (const e of events) {
        const start = Date.parse(e.date) / 1000
        const end = e.end ? Date.parse(e.end) / 1000 : start + minutes(e.duration) * 60
        if (!e.guid || !Number.isFinite(start) || !Number.isFinite(end)) continue
        // Workshops, meetups and parties never get a video, so they stay out.
        if (!recorded.has(room) && !recordings.has(e.guid)) continue
        // An event booked in two rooms is listed twice.
        if (done.has(e.guid)) continue
        done.add(e.guid)
        const talk: Talk = {
          id: talkId(e),
          guid: e.guid,
          title: e.title.replace(/\s+/g, ' ').trim(),
          start,
          end,
          day: day.index,
          room,
          track: e.track ?? '',
          by: (e.persons ?? [])
            .map((p) => p.public_name || p.name)
            .filter(Boolean)
            .join(', '),
          about: plain(e.abstract || e.description || ''),
          hub: https(e.url, `https://events.ccc.de/congress/2026/hub/en/event/${e.slug}/`),
          media: `https://media.ccc.de/v/${e.slug}`,
        }
        const rec = recordings.get(e.guid)
        if (rec) {
          talk.media = https(rec.frontend_link, talk.media)
          talk.rec = { url: talk.media }
          if (rec.length) talk.rec.min = Math.max(1, Math.floor(rec.length / 60))
        } else if (replays.has(e.guid)) talk.replay = `${REPLAY}/${e.guid}`
        else if (e.do_not_record) talk.norec = true
        talks.push(talk)
      }

  talks.sort((a, b) => a.start - b.start || a.id - b.id)
  return {
    event: {
      acronym: conference.acronym,
      title: conference.title,
      days: conference.days.map(({ index, date }) => ({ index, date })),
    },
    talks,
  }
}

/** Upstream hiccups must never wipe good data. */
export function check(next: Omit<Dataset, 'updated'>, prev: Dataset | null): void {
  const count = (d: { talks: Talk[] }) => ({ talks: d.talks.length, recs: d.talks.filter((t) => t.rec).length })
  const now = count(next)
  if (now.talks < 50) throw new Error(`Only ${now.talks} talks in the schedule`)
  const ids = new Set<number>()
  for (const t of next.talks) {
    if (ids.has(t.id)) throw new Error(`Duplicate id ${t.id}: ${t.guid} ${t.hub}`)
    ids.add(t.id)
  }
  if (!prev) return
  const old = count(prev)
  if (now.talks < old.talks * 0.8) throw new Error(`Talks dropped from ${old.talks} to ${now.talks}`)
  if (now.recs < old.recs * 0.8) throw new Error(`Recordings dropped from ${old.recs} to ${now.recs}`)
}

async function get(url: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': '40c3-ical-media-viewer (+https://github.com/ndom91/40c3-ical-media-viewer)' },
        signal: AbortSignal.timeout(60_000),
      })
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
      return res
    } catch (error) {
      if (attempt === 3) throw error
      await new Promise((done) => setTimeout(done, attempt * 5000))
    }
  }
}

async function main() {
  const prev: Dataset | null = await readFile(OUT, 'utf8').then(JSON.parse, () => null)
  const [schedule, media] = await Promise.all([
    get(SCHEDULE).then((r) => r.json() as Promise<Schedule>),
    get(MEDIA).then((r) => r.json() as Promise<Media>),
  ])
  // Replays are a bonus and disappear after the event, so a failure here is fine.
  const page = await get(REPLAY).then(
    (r) => r.text(),
    (error) => (console.warn(`No replays: ${error}`), ''),
  )
  const replays = new Set([...page.matchAll(/relive\/([0-9a-f]{8}-[0-9a-f-]{27})/g)].map((m) => m[1]!))

  const next = merge(schedule, media, replays)
  check(next, prev)
  const recs = next.talks.filter((t) => t.rec).length
  console.log(`${next.talks.length} talks, ${recs} recordings, ${next.talks.filter((t) => t.replay).length} replays`)
  if (prev && JSON.stringify({ event: prev.event, talks: prev.talks }) === JSON.stringify(next))
    return console.log('Nothing changed')
  await mkdir(dirname(OUT), { recursive: true })
  // One talk per line keeps the diffs readable.
  const lines = next.talks.map((t) => JSON.stringify(t)).join(',\n')
  await writeFile(
    OUT,
    `{"event":${JSON.stringify(next.event)},\n"updated":"${new Date().toISOString()}",\n"talks":[\n${lines}\n]}\n`,
  )
  console.log(`Wrote ${OUT}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
