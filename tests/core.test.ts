import { describe, expect, it } from 'vitest'
import { check, merge, plain, talkId, type Media, type Schedule } from '../scripts/update-data.ts'
import { decodeIds, encodeIds, parseHash, shareHash } from '../src/codec.ts'
import { parseIcs } from '../src/ics.ts'
import { addList, find, fresh, removeList, revive, uniqueName } from '../src/store.ts'
import type { Talk } from '../src/types.ts'

const talk = (id: number, guid = `guid-${id}`): Talk => ({
  id,
  guid,
  title: `Talk ${id}`,
  start: 0,
  end: 0,
  day: 1,
  room: 'fork',
  track: '',
  by: '',
  about: '',
  hub: 'https://events.ccc.de/',
  media: 'https://media.ccc.de/',
})

describe('share links', () => {
  it('round-trips ids, sorted and without duplicates', () => {
    expect(decodeIds(encodeIds([3955, 2580, 110821, 2580, 3011]))).toEqual([2580, 3011, 3955, 110821])
  })
  it('round-trips a name with special characters', () => {
    const list = { name: 'Bob & Jörg’s #1 = list', talks: [2580, 2594] }
    expect(parseHash(shareHash(list))).toEqual(list)
  })
  it('never changes the format of links already out there', () => {
    expect(encodeIds([2580, 2594, 2700, 110821])).toBe('lBQOatnMBg')
    expect(parseHash('#list=40c3.1.lBQOatnMBg')).toEqual({ name: '', talks: [2580, 2594, 2700, 110821] })
  })
  it('stays short for a big list', () => {
    expect(encodeIds(Array.from({ length: 80 }, (_, i) => 2580 + i * 17)).length).toBeLessThan(120)
  })
  it('rejects damaged or foreign links', () => {
    expect(parseHash('')).toBeNull()
    expect(parseHash('#something')).toBeNull()
    for (const bad of ['', 'x', '40c3.1.', '40c3.1.!!', '40c3.2.lBQO', '41c3.1.lBQO', '40c3.1.gICAgICA', '40c3.1.AA'])
      expect(parseHash(`#list=${bad}`)).toBe('invalid')
  })
  it('strips control and direction characters from names', () => {
    expect(parseHash(`#list=40c3.1.lBQO&name=${encodeURIComponent('a\u202eb\nc')}`)).toMatchObject({ name: 'a b c' })
  })
})

describe('calendar import', () => {
  const ics = (body: string) => `BEGIN:VCALENDAR\r\nX-WR-CALNAME:ndom91's favorites\r\n${body}\r\nEND:VCALENDAR\r\n`
  it('matches by guid, then by number in the URL, across folded lines', () => {
    const file = ics(
      'BEGIN:VEVENT\r\nSUMMARY:x\r\nUID:GUID-2580\r\nEND:VEVENT\r\n' +
        'BEGIN:VEVENT\r\nUID:other\r\nURL:https://events.ccc.de/congress/2026/hub/en/event/40c3-30\r\n 11-fake-devs/\r\nEND:VEVENT\r\n' +
        'BEGIN:VEVENT\r\nUID:nope\r\nURL:https://events.ccc.de/congress/2026/hub/en/event/some-workshop/\r\nEND:VEVENT',
    )
    expect(parseIcs(file, [talk(2580), talk(3011)])).toEqual({
      name: "ndom91's favorites",
      talks: [2580, 3011],
      unknown: 1,
    })
  })
  it('refuses files that are not calendars', () => {
    expect(parseIcs('<html>', [])).toBeNull()
  })
})

describe('saved lists', () => {
  it('marks only the first own list as mine and keeps names unique', () => {
    const s = fresh()
    addList(s, 'Bob', [1], false)
    expect(s.mine).toBeNull()
    const own = addList(s, 'Me', [2], true)
    addList(s, 'Bob', [3], true)
    expect(s.mine).toBe(own.id)
    expect(s.lists.map((l) => l.name)).toEqual(['Bob', 'Me', 'Bob 2'])
    expect(uniqueName(s, 'Me', own.id)).toBe('Me')
  })
  it('falls back to my list on delete, and can undo', () => {
    const s = fresh()
    const own = addList(s, 'Me', [2], true)
    const bob = addList(s, 'Bob', [1], false)
    const undo = removeList(s, bob.id)
    expect(s.active).toBe(own.id)
    undo()
    expect(find(s, bob.id)?.name).toBe('Bob')
    expect(s.active).toBe(bob.id)
  })
  it('survives broken storage', () => {
    expect(revive('{oops')).toEqual(fresh())
    expect(
      revive('{"lists":[{"id":"a","talks":[3,"x",3]},null],"active":"zz","seen":{"5":1,"__proto__x":1}}'),
    ).toMatchObject({
      lists: [{ id: 'a', name: 'My favorites', talks: [3] }],
      active: 'a',
      mine: null,
      seen: { 5: 1 },
    })
  })
})

describe('data merge', () => {
  const event = (id: number, extra = {}) => ({
    id,
    guid: `g${id}`,
    slug: `40c3-${id}-x`,
    title: ` T  ${id}`,
    date: '2026-12-27T11:00:00+01:00',
    duration: '00:40',
    ...extra,
  })
  const schedule = (rooms: object): Schedule =>
    ({
      schedule: {
        conference: {
          acronym: '40c3',
          title: '40C3',
          rooms: [{ name: 'fork', stream_id: 's3' }, { name: 'lab' }],
          days: [{ index: 1, date: '2026-12-27', rooms }],
        },
      },
    }) as Schedule
  const media: Media = {
    events: [
      { guid: 'g1', frontend_link: 'https://media.ccc.de/v/one', length: 2383 },
      { guid: 'g2', frontend_link: 'javascript:x' },
      { guid: 'g7', frontend_link: 'https://media.ccc.de/v/seven', length: 60 },
    ],
  }

  it('works out recording, replay and no-recording states', () => {
    const { talks } = merge(
      schedule({
        fork: [event(1), event(2), event(3), event(4), event(5, { do_not_record: true })],
        lab: [event(6)],
        stage: [event(7), event(8)],
      }),
      media,
      new Set(['g1', 'g3']),
    )
    expect(talks[0]).toMatchObject({
      title: 'T 1',
      rec: { url: 'https://media.ccc.de/v/one', min: 39 },
      end: Date.parse('2026-12-27T11:40:00+01:00') / 1000,
    })
    expect(talks[0]!.replay).toBeUndefined()
    expect(talks[1]!.rec).toEqual({ url: 'https://media.ccc.de/v/40c3-2-x' })
    expect(talks[2]!.replay).toBe('https://streaming.media.ccc.de/40c3/relive/g3')
    expect(talks.map((t) => t.id)).toEqual([1, 2, 3, 4, 5, 7, 8]) // 6 is a workshop
    expect(talks.filter((t) => t.norec).map((t) => t.id)).toEqual([5])
  })
  it('gives unnumbered events a stable id that survives a share link', () => {
    const id = talkId({ id: 2576, guid: 'ba9d6f28-6027-42df-80a8-875a2267750d', slug: 'emf-explorer-badge' })
    expect(id).toBe(2 ** 31 + 0x3a9d6f28)
    expect(decodeIds(encodeIds([2576, id]))).toEqual([2576, id])
    expect(talkId({ id: 110821, guid: 'x', slug: '40c3-sendezentrum-110821-krasse-links' })).toBe(110821)
    expect(talkId({ id: 7, guid: 'ffffffff-', slug: '40c3-party-2026-x' })).toBeGreaterThan(2 ** 31)
  })
  it('refuses data that shrank suspiciously', () => {
    const make = (n: number) => ({
      event: { acronym: '', title: '', days: [] },
      updated: '',
      talks: Array.from({ length: n }, (_, i) => talk(i + 1)),
    })
    expect(() => check(make(10), null)).toThrow()
    expect(() => check(make(60), make(100))).toThrow()
    expect(() => check(make(99), make(100))).not.toThrow()
  })
  it('flattens markdown', () => {
    expect(plain('**Hi** [there](https://x.y) <b>you</b>\n\n---\nsnake_case')).toBe('Hi there you snake_case')
  })
})
