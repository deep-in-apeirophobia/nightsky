# Nightsky

Learn the night sky by eye: a live star chart that can follow your phone, a beginner's guide, and 13 short challenges. It installs as an app and works offline.

<https://nightsky.atrin.dev>

Use it to practice. For real navigation, carry a compass.

## Run it

```sh
go run .                      # http://localhost:8080
go test ./... && node --test test/*.test.mjs
```

The app is the static files in `public/`. After changing any of them, raise the cache version in `public/sw.js`, or installed copies keep the old one.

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
