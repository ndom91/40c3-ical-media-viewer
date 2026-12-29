import { expect, test, type Page } from '@playwright/test'
import { shareHash } from '../src/codec.ts'
import type { Talk } from '../src/types.ts'

const talk = (id: number, title: string, extra: Partial<Talk> = {}): Talk => ({
  id,
  guid: `guid-${id}`,
  title,
  start: 1798367400,
  end: 1798369800,
  day: 1,
  room: 'fork',
  track: 'Science',
  by: 'Ada',
  about: 'About it',
  hub: 'https://events.ccc.de/x',
  media: 'https://media.ccc.de/v/x',
  ...extra,
})
const rec = { url: 'https://media.ccc.de/v/x', min: 40 }
const many = Array.from({ length: 12 }, (_, i) => talk(3000 + i, `Filler ${i}`, { rec }))
const data = {
  event: { acronym: '40c3', title: '40C3', days: [{ index: 1, date: '2026-12-27' }] },
  updated: '2026-12-29T12:00:00Z',
  talks: [
    talk(2580, 'Lockpicking for cats', { rec }),
    talk(2590, 'Trains', { replay: 'https://streaming.media.ccc.de/x' }),
    talk(2600, 'Later'),
    ...many,
  ],
}
const calendar = (ids: number[], name = 'My stars') => ({
  name: 'favorites.ics',
  mimeType: 'text/calendar',
  buffer: Buffer.from(
    `BEGIN:VCALENDAR\r\nX-WR-CALNAME:${name}\r\n${ids.map((id) => `BEGIN:VEVENT\r\nUID:guid-${id}\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR`,
  ),
})
const all = data.talks.map((t) => t.id)
const rows = (page: Page) => page.locator('#list article')
const message = (page: Page) => page.locator('#toast [role=status]')

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  await page.route('**/data/40c3.json', (route) => route.fulfill({ json: data }))
  await page.goto('/')
})

test('imports a calendar, searches, and ticks off with undo', async ({ page }) => {
  await expect(page.getByText('Watch the talks you starred')).toBeVisible()
  await page.setInputFiles('#file', calendar([...all, 9999]))
  await expect(message(page)).toHaveText('15 talks added, 1 won’t be recorded')
  await expect(rows(page)).toHaveCount(13)

  await page.locator('#q').click()
  await page.keyboard.type('lockp')
  await expect(rows(page)).toHaveCount(1)
  await page.locator('#clr').click()
  await expect(rows(page)).toHaveCount(13)

  await page.getByRole('button', { name: 'Watched: Lockpicking for cats' }).click()
  await expect(rows(page)).toHaveCount(12)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rows(page)).toHaveCount(13)
})

test('offers to share right after importing', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setInputFiles('#file', calendar([2580, 2590]))
  await page.getByRole('button', { name: 'Share list' }).click()
  await expect(message(page)).toHaveText('Link copied')
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(new URL(link).hash).toBe(shareHash({ name: 'My stars', talks: [2580, 2590] }))
})

test('importing the same calendar again updates the list', async ({ page }) => {
  await page.setInputFiles('#file', calendar([2580, 2590]))
  await page.setInputFiles('#file', calendar([2580, 2600, 3000]))
  await expect(message(page)).toHaveText('2 added, 1 removed')
  await page.locator('#switch').click()
  await expect(page.locator('#sheet li')).toHaveCount(1)
})

test('previews a shared list and saves it next to mine', async ({ page }) => {
  await page.setInputFiles('#file', calendar([2580, 2590]))
  await page.getByRole('button', { name: 'Replays: 1 talk' }).click()
  await page.evaluate((hash) => (location.hash = hash), shareHash({ name: 'Bob', talks: [2580, 3001] }))
  await expect(page.locator('#preview')).toContainText('Someone shared 2 talks with you. 1 is on your list too.')
  await expect(page.getByRole('button', { name: 'To watch: 2 talks' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: 'Save list' }).click()
  await expect(page.locator('#switch')).toHaveText('Bob')
  expect(new URL(page.url()).hash).toBe('')
  await page.reload()
  await expect(page.locator('#switch')).toHaveText('Bob')
})

test('the nav stays put while switching tabs', async ({ page }) => {
  await page.setInputFiles('#file', calendar(all))
  await page.locator('#scroll').evaluate((el) => el.scrollTo(0, 900))
  const place = () => page.locator('nav').boundingBox()
  const before = await place()
  expect(before!.y + before!.height).toBe(await page.evaluate(() => innerHeight))
  for (const name of ['Replays: 1 talk', 'Pending: 1 talk', 'Watched: 0 talks', 'To watch: 13 talks']) {
    await page.getByRole('button', { name, exact: true }).click()
    expect(await place()).toEqual(before)
  }
  expect(await page.evaluate(() => scrollY)).toBe(0)
})
