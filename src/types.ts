export interface Recording {
  url: string
  /** Length in minutes, missing while only a preliminary cut is up. */
  min?: number
}

export interface Talk {
  id: number
  guid: string
  title: string
  /** Epoch seconds. */
  start: number
  end: number
  /** Congress day, starting at 1. */
  day: number
  room: string
  track: string
  by: string
  about: string
  /** Event page on the hub. */
  hub: string
  /** Where the recording is, or will be, on media.ccc.de. */
  media: string
  rec?: Recording
  /** Raw stream replay, only kept while there is no recording. */
  replay?: string
  /** Never going to be recorded. */
  norec?: true
}

export interface Dataset {
  event: { acronym: string; title: string; days: { index: number; date: string }[] }
  /** Last time anything below changed, ISO 8601. */
  updated: string
  talks: Talk[]
}

export interface SavedList {
  id: string
  name: string
  talks: number[]
}
