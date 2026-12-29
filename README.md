# 40C3 Watchlist

Turns your 40C3 favorites into a video queue: see which talks have a recording on
[media.ccc.de](https://media.ccc.de/c/40c3), watch them, tick them off, and share the list.

**[40c3-ical-media-viewer.vercel.app](https://40c3-ical-media-viewer.vercel.app/)**

1. On the [40C3 hub](https://events.ccc.de/congress/2026/hub/en/), open Schedule → My schedule → iCal Export and save the file.
2. Open the app and choose the `.ics` file.
3. Use **Share** to send your list to a friend. They can save it next to their own.

The calendar file is read in the browser and never uploaded. Lists and ticks live in `localStorage`.
There is no backend and no tracking.

> The hub's iCal *feed URL* contains your login. Import the file, and don't post the URL anywhere.

## Development

Needs Node 22.18 or newer.

```sh
npm install
npm run dev      # local server
npm test         # unit tests
npm run build    # type check and build to dist/
npm run data     # refresh public/data/40c3.json
```

It's a static site in plain TypeScript with no runtime dependencies, so any static host works.

| File | What it does |
| --- | --- |
| `scripts/update-data.ts` | Merges the schedule, recordings and stream replays into one JSON file |
| `src/ics.ts` | Reads which talks are in a calendar |
| `src/codec.ts` | Share link format |
| `src/store.ts` | Saved lists and ticks |
| `src/lists.ts` | Import, share, preview and switch lists |
| `src/view.ts`, `src/main.ts` | Talk rows and page behavior |

## Data

[`update-data.yml`](.github/workflows/update-data.yml) runs every two hours and commits only when something
changed. It refuses to save if talks or recordings suddenly drop by more than 20%. Events that will never
have a recording, such as workshops, are left out.

Once the recordings are complete, change its schedule to once a day or remove it. GitHub also pauses
scheduled workflows after 60 days without repository activity.

Sources: [schedule](https://api.events.ccc.de/congress/2026/schedule.json),
[media.ccc.de API](https://api.media.ccc.de/public/conferences/40c3),
[stream replays](https://streaming.media.ccc.de/40c3/relive).

## Share links

```
/#list=40c3.1.<payload>&name=<name>
```

The payload is the sorted talk numbers, stored as the gaps between them (LEB128 varints, base64url). 80 talks
take about 110 characters. Everything sits after the `#`, so it never reaches the server. If the format ever
changes, raise the version and keep reading the old one.

## Credits

Unofficial fan project, not affiliated with the CCC.

- Look, cube and citizen: [40C3 style guide](https://events.ccc.de/congress/2026/infos/styleguide/), CC0
- Transitions: [transitions.dev](https://transitions.dev)
- Fonts: [Jersey 10](public/fonts/LICENSE-Jersey10.txt) (OFL), [Hack](public/fonts/LICENSE-Hack.txt) (MIT and Bitstream Vera)

Code: [MIT](LICENSE)
