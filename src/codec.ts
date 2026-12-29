/**
 * Share links: #list=40c3.1.<payload>&name=<name>
 *
 * The payload is the sorted talk numbers, stored as the gaps between them
 * (LEB128 varints, base64url). Talk numbers come from the schedule and never
 * change, so links keep working when the schedule or our data does.
 */
export interface SharedList {
  name: string
  talks: number[]
}

const EVENT = '40c3'
const VERSION = '1'
const MAX_TALKS = 2000
const MAX_NAME = 60

export const normalise = (ids: Iterable<number>): number[] =>
  [...new Set(ids)].filter((n) => Number.isSafeInteger(n) && n > 0).sort((a, b) => a - b)

export const cleanName = (name: string): string =>
  // Drop control and bidi-override characters: names arrive from strangers' links.
  name
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME)

export function encodeIds(ids: Iterable<number>): string {
  let bytes = ''
  let prev = 0
  for (const id of normalise(ids)) {
    let gap = id - prev
    prev = id
    while (gap > 127) {
      bytes += String.fromCharCode((gap % 128) | 128)
      gap = Math.floor(gap / 128)
    }
    bytes += String.fromCharCode(gap)
  }
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function decodeIds(text: string): number[] | null {
  if (!/^[\w-]+$/.test(text) || text.length > MAX_TALKS * 4) return null
  let bytes: string
  try {
    bytes = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  } catch {
    return null
  }
  const ids: number[] = []
  let prev = 0
  let gap = 0
  let scale = 1
  for (const char of bytes) {
    const byte = char.charCodeAt(0)
    gap += (byte & 127) * scale
    if (byte & 128) {
      scale *= 128
      if (scale > 2 ** 28) return null
      continue
    }
    if (gap === 0) return null
    prev += gap
    ids.push(prev)
    gap = 0
    scale = 1
    if (ids.length > MAX_TALKS) return null
  }
  return scale === 1 && ids.length ? ids : null
}

export function shareHash(list: SharedList): string {
  const name = cleanName(list.name)
  return `#list=${EVENT}.${VERSION}.${encodeIds(list.talks)}${name ? `&name=${encodeURIComponent(name)}` : ''}`
}

/** null: no list in this hash. 'invalid': there is one, but it can't be read. */
export function parseHash(hash: string): SharedList | 'invalid' | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const value = params.get('list')
  if (value === null) return null
  const [event, version, payload = ''] = value.split('.')
  if (event !== EVENT || version !== VERSION) return 'invalid'
  const talks = decodeIds(payload)
  return talks ? { talks, name: cleanName(params.get('name') ?? '') } : 'invalid'
}
