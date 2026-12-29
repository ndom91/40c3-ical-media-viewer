import { KEY, find, revive, type State } from './store.ts'
import type { SharedList } from './codec.ts'
import type { Dataset, Talk } from './types.ts'

/** Everything the modules share. */
export const app: { state: State; data: Dataset; byId: Map<number, Talk>; preview: SharedList | null } = {
  state: revive(read(KEY)),
  data: { event: { acronym: '40c3', title: '40C3', days: [] }, updated: '', talks: [] },
  byId: new Map(),
  preview: null,
}

export function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode or full storage: the page still works, it just won't remember.
  }
}

export const save = () => write(KEY, JSON.stringify(app.state))

export const known = (ids: number[]): Talk[] =>
  ids.flatMap((id) => app.byId.get(id) ?? []).sort((a, b) => a.day - b.day || a.end - b.end)

export const mine = () => find(app.state, app.state.mine)
/** The list on screen: a shared one being previewed wins over saved ones. */
export const current = (): { name: string; talks: number[]; id?: string } | undefined =>
  app.preview ?? find(app.state, app.state.active)
export const talks = (): Talk[] => known(current()?.talks ?? [])

export const isSeen = (t: Talk) => !!app.state.seen[t.id]
export const kind = (t: Talk) => (isSeen(t) ? 'seen' : t.rec ? 'ready' : t.replay ? 'replay' : 'wait')
