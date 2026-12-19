# Nightsky

Learn the night sky by eye: a live star chart that can follow your phone, a tour of what's up where you are, a beginner's guide, and 13 short challenges. It installs as an app and works offline.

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

The app is the static files in `public/`. The stargazing log, the optional Bluesky sign-in and how to build on them are described in [`public/social/README.md`](public/social/README.md). After changing the app, its manifest or its icons, raise the cache version in `public/sw.js`, or installed copies keep the old one.

## Deploy it

Merge to `main`, wait for the image workflow, then from an up-to-date `main`:

```sh
ap deploy
```

`ap.yaml` says how it runs.

## Privacy

The public site sends a short list of usage events to PostHog, such as which challenge was finished. It never sends your location, journal or searches, sets no cookies, and respects Do Not Track and Global Privacy Control. You can turn it off under Menu → Settings → Privacy & analytics.

The app keeps a log of what you found and when on your device. It goes nowhere unless you sign in under Menu → Account and leave sync on, which copies it to your own AT Protocol repository, where it is public. Your location is left out of that copy unless you switch it on, and is then rounded to about 11 km.

You can save or share a picture of your tour or of the chart, or one of your own photos. Pictures made here never show coordinates, and a photo you attach is re-encoded on your device, which removes its location and other embedded data. Posting to Bluesky happens only when you are signed in and press Post.

## Data

Star positions come from David Nash's [HYG database](https://github.com/astronexus/HYG-Database) 4.1, filtered to magnitude 6.2 and rounded, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
