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

test('offers to share right after importing', async ({ page }) => {
  // Browsers guard the real clipboard and share sheet differently, so stand in for both.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => void (document.body.dataset.copied = text) },
    })
  })
  await page.setInputFiles('#file', calendar([2580, 2590]))
  await page.getByRole('button', { name: 'Share list' }).click()
  await expect(message(page)).toHaveText('Link copied')
  const link = (await page.locator('body').getAttribute('data-copied'))!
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
  await page.getByRole('button', { name: '1 Replays' }).click()
  await page.evaluate((hash) => (location.hash = hash), shareHash({ name: 'Bob', talks: [2580, 3001] }))
  await expect(page.locator('#preview')).toContainText('Someone shared 2 talks with you. 1 is on your list too.')
  await expect(page.getByRole('button', { name: '2 To watch' })).toHaveAttribute('aria-current', 'page')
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
  for (const name of ['1 Replays', '1 Pending', '0 Watched', '13 To watch']) {
    await page.getByRole('button', { name, exact: true }).click()
    expect(await place()).toEqual(before)
  }
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('picks up new videos when the app is reopened later', async ({ page }) => {
  await page.setInputFiles('#file', calendar([2580, 2600]))
  await expect(rows(page)).toHaveCount(1)
  const later = { ...data, updated: '2026-12-29T18:00:00Z', talks: data.talks.map((t) => ({ ...t, rec })) }
  await page.route('**/data/40c3.json', (route) => route.fulfill({ json: later }))
  await page.evaluate(() => {
    const now = Date.now
    Date.now = () => now() + 3_600_000
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(message(page)).toHaveText('1 new video on this list')
  await expect(rows(page)).toHaveCount(2)
})

test('an empty list says so and has nothing to share', async ({ page }) => {
  await page.setInputFiles('#file', calendar([2580]))
  await page.locator('#list .more').click()
  await page.getByRole('button', { name: 'Remove from this list' }).click()
  await expect(page.getByText('This list is empty')).toBeVisible()
  await expect(page.locator('#share')).toBeHidden()
})

test('ticking by keyboard moves on to the next talk', async ({ page }) => {
  await page.setInputFiles('#file', calendar(all))
  await page.getByRole('button', { name: 'Watched: Lockpicking for cats' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Watched: Filler 0' })).toBeFocused()
})

test('Share and Sort line up as one column', async ({ page }) => {
  await page.setInputFiles('#file', calendar(all))
  for (const width of [360, 412, 800, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const [share, sort] = await Promise.all(['#share', '#sort'].map((id) => page.locator(id).boundingBox()))
    // Firefox reports fractions of a pixel.
    for (const side of ['x', 'width', 'height'] as const) expect(sort![side]).toBeCloseTo(share![side], 1)
  }
})

test('empty tabs fit the screen and the way back keeps your place', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 785 })
  await page.setInputFiles('#file', calendar(all))
  const scroll = page.locator('#scroll')
  await scroll.evaluate((el) => (el.scrollTop = 600))
  await page.getByRole('button', { name: '0 Watched' }).click()
  await expect(page.getByText('Nothing watched yet')).toBeVisible()
  expect(await scroll.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: '13 To watch' }).click()
  await expect.poll(() => scroll.evaluate((el) => Math.round(el.scrollTop))).toBe(600)
})

test('the buttons fill the row on phones', async ({ page }) => {
  await page.setInputFiles('#file', calendar(all))
  for (const width of [320, 360, 412]) {
    await page.setViewportSize({ width, height: 800 })
    const [bar, first, last] = await page
      .locator('#list .act')
      .first()
      .evaluate((el) =>
        [el, el.querySelector('.tick')!, el.lastElementChild!].map((e) => e.getBoundingClientRect().toJSON()),
      )
    expect(first.left).toBeCloseTo(bar.left, 0)
    expect(last.right).toBeCloseTo(bar.right, 0)
    expect(Math.abs(first.width - last.width)).toBeLessThanOrEqual(3)
    for (const tab of ['ready', 'replay', 'wait']) {
      await page.locator(`[data-k=${tab}]`).click()
      const cramped = await page
        .locator('#list .act > *')
        .evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent))
      expect(cramped).toEqual([])
    }
    await page.locator('[data-k=ready]').click()
  }
})

test('the arrow beside the title opens the details on phones', async ({ page }) => {
  await page.setInputFiles('#file', calendar([2580]))
  const arrow = page.getByRole('button', { name: 'About: ' })
  const box = (await arrow.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  await arrow.click()
  await expect(arrow).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText('About it')).toBeVisible()
})

test('the title toggles the details and only Watch leaves the page', async ({ page }) => {
  await page.setInputFiles('#file', calendar([2580]))
  const arrow = page.getByRole('button', { name: 'About: ' })
  const title = page.locator('#list h3')
  await title.click()
  await expect(arrow).toHaveAttribute('aria-expanded', 'true')
  await title.click()
  await expect(arrow).toHaveAttribute('aria-expanded', 'false')
  await page.locator('#list .by').click()
  await expect(arrow).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator(`#list a[href="${rec.url}"]`)).toHaveCount(1)
})
