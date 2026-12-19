# Nightsky

Learn the night sky by eye: a live star chart, with the Moon in its current phase, that can follow your phone, a Moon calendar with rise and set times, a tour of what's up where you are, a beginner's guide, and 13 short challenges. It installs as an app and works offline.

<https://nightsky.atrin.dev>

<p>
  <img src="docs/tour.jpg" width="24%" alt="The tour, with a line from Orion's Belt to Sirius">
  <img src="docs/sky.jpg" width="24%" alt="The live star chart facing south, with Orion and Sirius">
  <img src="docs/challenge.jpg" width="24%" alt="The Big Dipper challenge over a mountain lake">
  <img src="docs/guide.jpg" width="24%" alt="The guide's diagram comparing the two Dippers">
</p>

Use it to practice. For real navigation, carry a compass.

## Run it

```sh
go run .                      # http://localhost:8080
go test ./... && node --test test/*.test.mjs
```

The app is the static files in `public/`. After changing the app, its manifest or its icons, raise the cache version in `public/sw.js`, or installed copies keep the old one.

## Deploy it

Merge to `main`, wait for the image workflow, then from an up-to-date `main`:

```sh
ap deploy
```

`ap.yaml` says how it runs.

## Privacy

The public site sends a short list of usage events to PostHog, such as which challenge was finished. It never sends your location, journal or searches, sets no cookies, and respects Do Not Track and Global Privacy Control. You can turn it off under Guide → Privacy.

## Data

Star positions come from David Nash's [HYG database](https://github.com/astronexus/HYG-Database) 4.1, filtered to magnitude 6.2 and rounded, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The Moon's position and phase are worked out on the device from the main terms of the lunar theory in Jean Meeus's *Astronomical Algorithms* (chapter 47), corrected for where you stand. The Moon is drawn in the same J2000 frame as the stars, so it sits among them to about 0.1°; rise and set times use the true sky of the date.
