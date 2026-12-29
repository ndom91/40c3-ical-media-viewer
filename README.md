<p align="center">
  <a href="https://40c3-ical-media-viewer.vercel.app/"><img src="public/og.png" alt="40C3 Watch_list" width="640"></a>
</p>

You starred 80 talks at 40C3 and made it to six. This turns the rest into a watchlist.

**[Open the app →](https://40c3-ical-media-viewer.vercel.app/)**

## How it works

1. **Get your favorites** as an `.ics` file, from wherever you starred them:
   - [Fahrplan](https://fahrplan.events.ccc.de/congress/2026/fahrplan/): My Schedule → Download iCal
   - [40C3 hub](https://events.ccc.de/congress/2026/hub/en/schedule/?favorited=1): My schedule → iCal Export
2. **Drop it in.** You'll see which talks are already on [media.ccc.de](https://media.ccc.de/c/40c3), and which only have a raw stream replay so far. Starred more talks since? Drop in a new export and your list updates.
3. **Watch and tick off.** Filter by topic, or sort by shortest when you only have half an hour.
4. **Share it.** Tap Share, and your whole list fits in a link. Friends can save it next to their own and see which talks you both picked.

New recordings show up by themselves, checked every two hours. On your phone, choose "Add to Home screen" and it opens like an app.

## Your data stays with you

There are no accounts, no tracking and no server. Your calendar is read in your browser and never uploaded, and your lists and ticks are stored there too. That also means they don't sync between devices, but a share link gets a list from one to the other.

One caution: the hub's iCal *link* contains your login. Use the downloaded file here, and don't post the link anywhere.

<p align="center"><img src="docs/screenshot.png" alt="The watchlist on a phone" width="280"></p>

## Run it yourself

It's plain TypeScript with no runtime dependencies, and it builds to static files. You need Node 22.18 or newer.

```sh
npm install
npm run dev        # start it locally
npm test           # unit tests
npm run test:e2e   # click through it in a browser (npx playwright install first)
npm run build      # build to dist/
npm run data       # fetch the latest recordings
```

<details>
<summary>How the pieces fit</summary>

- [`scripts/update-data.ts`](scripts/update-data.ts) merges the schedule, the recordings and the stream replays into `public/data/40c3.json`. A [GitHub Action](.github/workflows/update-data.yml) runs it and commits only when something changed.
- [`src/ics.ts`](src/ics.ts) reads which talks are in a calendar, and nothing else.
- [`src/codec.ts`](src/codec.ts) defines the share link: `#list=40c3.1.<payload>&name=<name>`. The payload holds the gaps between sorted talk numbers. It sits after the `#`, so it never reaches the server. Links already out there must keep working, so a new format needs a new version number.
- [`src/store.ts`](src/store.ts) holds the saved lists and ticks. [`src/lists.ts`](src/lists.ts), [`src/view.ts`](src/view.ts) and [`src/main.ts`](src/main.ts) put it all on screen.

After the congress, once a day is enough for the Action. GitHub pauses it after 60 days without a commit.

</details>

## Thanks

To everyone behind [c3voc](https://c3voc.de/) and [media.ccc.de](https://media.ccc.de/), who record and publish all of this. The look, cube and citizen come from the [40C3 style guide](https://events.ccc.de/congress/2026/infos/styleguide/) (CC0), the motion from [transitions.dev](https://transitions.dev), and the fonts are [Jersey 10](public/fonts/LICENSE-Jersey10.txt) and [Hack](public/fonts/LICENSE-Hack.txt).

This is an unofficial fan project. The code is [MIT licensed](LICENSE).
