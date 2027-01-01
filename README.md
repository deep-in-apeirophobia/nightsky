# Nightsky

Learn the night sky by eye: a live star chart, with the Moon in its current phase, that can follow your phone, a Moon calendar with rise and set times, a tour of what's up where you are, and a journal with a beginner's guide, your notes and 13 short challenges. It installs as an app and works offline.

<https://nightsky.atrin.dev>

<p>
  <img src="docs/tour.jpg" width="24%" alt="The tour, with a line from Orion's Belt to Sirius">
  <img src="docs/sky.jpg" width="24%" alt="The live star chart facing south, with Orion and Sirius">
  <img src="docs/challenge.jpg" width="24%" alt="The Big Dipper challenge over a mountain lake">
  <img src="docs/guide.jpg" width="24%" alt="The guide's diagram comparing the two Dippers">
</p>

Use it to practice. For real navigation, carry a compass.

## Run it

You need Go and, for the tests, Node. Go fetches the one package the build uses, esbuild.

```sh
go generate && go run .       # http://localhost:8080
go test ./... && node --test test/*.test.mjs
```

`go generate` builds the app from `web/` into `dist/`, which the server embeds. While you work on the app you can skip the build, as browsers run the source as it is:

```sh
python3 -m http.server -d web
```

## Find your way around

| Where | What |
| --- | --- |
| `web/index.html` | The page: every control that is always there |
| `web/js/main.js` | Starts the app. Read this first, then `state.js` |
| `web/js/state.js` | Everything that changes while the app runs, explained |
| `web/js/data/` | Stars, patterns, challenges, lessons and tour stops. To change what the app says, start here |
| `web/js/astronomy/` | Where the stars, Moon and Sun are. Pure calculation |
| `web/js/sky/` | The chart's place, clock and camera, and the phone's sensors |
| `web/js/draw/` | Everything on the canvas. `render.js` draws a frame |
| `web/js/ui/` | The menu, panels, timeline and gestures |
| `web/js/features/` | Challenges, tour, journal, Moon panel and following a phone |
| `web/js/lib/` | Small helpers for angles, vectors, storage and the page |
| `web/css/` | One file for each part of the screen, in the order `main.css` lists |
| `web/sw.js` | Keeps the app working offline |
| `web/guide/` | The star-finding guide, a page that needs no scripts |
| `cmd/build/` | The build. `main.go` is the server |

## Deploy it

Merge to `main`, wait for the image workflow, then from an up-to-date `main`:

```sh
ap deploy
```

`ap.yaml` says how it runs. Two things about the platform shape the build:

- Each visitor gets 30 requests a second with a burst of 60, and a first visit fetches everything twice, once for the page and once for offline use. So the build puts all scripts and styles into the page, and a first visit takes about 10 requests.
- During a deploy the old and new versions both answer for a moment. The build stamps a version into the page and the service worker, and the worker keeps only a page of its own version. Installed copies update by themselves, so there is no version number to raise.

## Privacy

The public site sends a short list of usage events to PostHog, such as which challenge was finished. It never sends your location, journal or searches, sets no cookies, and respects Do Not Track and Global Privacy Control. You can turn it off under Journal → More → Privacy.

## Data

Star positions come from David Nash's [HYG database](https://github.com/astronexus/HYG-Database) 4.1, filtered to magnitude 6.2 and rounded, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The journal is set in [Kalam](https://fonts.google.com/specimen/Kalam) and [Caveat](https://fonts.google.com/specimen/Caveat), both under the [SIL Open Font License](public/fonts/OFL.txt).

The Moon's position and phase are worked out on the device from the main terms of the lunar theory in Jean Meeus's *Astronomical Algorithms* (chapter 47), corrected for where you stand. The Moon is drawn in the same J2000 frame as the stars, so it sits among them to about 0.1°; rise and set times use the true sky of the date.
