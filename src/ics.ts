import { cleanName, normalise } from './codec.ts'
import type { Talk } from './types.ts'

export interface ImportedCalendar {
  name: string
  talks: number[]
  /** Entries we have no talk for: mostly workshops and meetups. */
  unknown: number
}

/**
 * Reads only which events are in the calendar. Titles, links and text always
 * come from our own data, so nothing else in the file reaches the page.
 */
export function parseIcs(text: string, talks: Talk[]): ImportedCalendar | null {
  if (!/BEGIN:VCALENDAR/i.test(text)) return null
  const byGuid = new Map(talks.map((t) => [t.guid.toLowerCase(), t.id]))
  const known = new Set(talks.map((t) => t.id))
  const ids: number[] = []
  let name = ''
  let unknown = 0
  let event: { uid: string; url: string } | null = null

  // Long lines are folded: a line break followed by one space or tab.
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const split = line.indexOf(':')
    if (split < 0) continue
    const key = line.slice(0, split).split(';')[0]!.toUpperCase()
    const value = line.slice(split + 1).trim()
    if (key === 'BEGIN' && value === 'VEVENT') event = { uid: '', url: '' }
    else if (key === 'X-WR-CALNAME' && !event) name = cleanName(value.replace(/\\(.)/g, '$1'))
    else if (event && key === 'UID') event.uid = value.toLowerCase()
    else if (event && key === 'URL') event.url = value
    else if (event && key === 'END' && value === 'VEVENT') {
      const number = Number(/\/event\/40c3-(?:[a-z-]+-)?(\d+)-/.exec(event.url)?.[1])
      const id = byGuid.get(event.uid) ?? (known.has(number) ? number : undefined)
      if (id === undefined) unknown++
      else ids.push(id)
      event = null
    }
  }
  return { name, talks: normalise(ids), unknown }
}
