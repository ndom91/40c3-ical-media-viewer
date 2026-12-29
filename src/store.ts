import { cleanName, normalise } from './codec.ts'
import type { SavedList } from './types.ts'

export type Tab = 'ready' | 'replay' | 'wait' | 'seen'

export interface State {
  lists: SavedList[]
  /** The list on screen. */
  active: string | null
  /** The user's own list, as opposed to ones saved from friends. */
  mine: string | null
  /** Watched talks, shared by every list. */
  seen: Record<number, 1>
  tab: Tab
  sort: 'day' | 'short'
  topic: string
  /** Last video opened, to offer ticking it off on return. */
  opened: { id: number; at: number } | null
}

export const KEY = '40c3-watchlist'
export const DEFAULT_NAME = 'My favorites'

export const fresh = (): State => ({
  lists: [],
  active: null,
  mine: null,
  seen: {},
  tab: 'ready',
  sort: 'day',
  topic: '',
  opened: null,
})

/** Rebuilds state from storage, dropping anything malformed. */
export function revive(json: string | null): State {
  const state = fresh()
  let raw: Partial<State> | null
  try {
    raw = JSON.parse(json ?? 'null')
  } catch {
    return state
  }
  if (!raw || typeof raw !== 'object') return state
  if (Array.isArray(raw.lists))
    state.lists = raw.lists
      .filter((l) => l && typeof l.id === 'string' && Array.isArray(l.talks))
      .map((l) => ({ id: l.id, name: cleanName(String(l.name ?? '')) || DEFAULT_NAME, talks: normalise(l.talks) }))
  const has = (id: unknown): id is string => state.lists.some((l) => l.id === id)
  state.mine = has(raw.mine) ? raw.mine : null
  state.active = has(raw.active) ? raw.active : (state.mine ?? state.lists[0]?.id ?? null)
  for (const id of Object.keys(raw.seen ?? {})) if (/^\d+$/.test(id)) state.seen[Number(id)] = 1
  if (['ready', 'replay', 'wait', 'seen'].includes(raw.tab ?? '')) state.tab = raw.tab!
  if (raw.sort === 'short') state.sort = 'short'
  if (typeof raw.topic === 'string') state.topic = raw.topic
  if (raw.opened && Number.isFinite(raw.opened.id) && Number.isFinite(raw.opened.at)) state.opened = raw.opened
  return state
}

export const find = (s: State, id: string | null) => s.lists.find((l) => l.id === id)

export function uniqueName(s: State, name: string, except?: string): string {
  const base = cleanName(name) || DEFAULT_NAME
  const taken = new Set(s.lists.filter((l) => l.id !== except).map((l) => l.name))
  let result = base
  for (let n = 2; taken.has(result); n++) result = `${base} ${n}`
  return result
}

export function addList(s: State, name: string, talks: number[], own: boolean): SavedList {
  const list = { id: crypto.randomUUID(), name: uniqueName(s, name), talks: normalise(talks) }
  s.lists.push(list)
  s.active = list.id
  if (own && !s.mine) s.mine = list.id
  return list
}

/** Returns a function that puts everything back. */
export function removeList(s: State, id: string): () => void {
  const before = { lists: [...s.lists], active: s.active, mine: s.mine }
  s.lists = s.lists.filter((l) => l.id !== id)
  if (s.mine === id) s.mine = null
  if (s.active === id) s.active = s.mine ?? s.lists[0]?.id ?? null
  return () => void Object.assign(s, before)
}

export const sameTalks = (a: number[], b: number[]) => a.length === b.length && a.every((id, i) => id === b[i])
