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

The app is the static files in `public/`. The stargazing log, the optional Bluesky sign-in and how to build on them are described in [`public/social/README.md`](public/social/README.md). The server sends text files gzipped; they are compressed once when it starts. After changing the app, its manifest or its icons, raise the cache version in `public/sw.js`, or installed copies keep the old one.

## Deploy it

Merge to `main`, wait for the image workflow, then from an up-to-date `main`:

```sh
ap deploy
```

`ap.yaml` says how it runs.

## Privacy

The public site sends a short list of usage events to PostHog, such as which challenge was finished. It never sends your location, journal or searches, sets no cookies, and respects Do Not Track and Global Privacy Control. You can turn it off under Menu → Settings → Privacy & analytics.

The app keeps a log of what you found and when on your device. Streaks, badges and the Moon log are worked out from it there, with no account.

Signing in is optional, under Menu → Settings → Account & sharing. If you sign in and leave sync on, the log is copied to your own AT Protocol repository: what you found and when, the challenges and tours you finished, the Moon phases you noted, the badges you earned, cloudy-night check-ins, and that you shared a picture. Everything in an AT Protocol repository is public. "Delete my Nightsky data from Bluesky" on the same page removes those records again.

Your location is off by default. It is left out of what syncs unless you switch on "Share approximate location", and is then rounded to 0.1°, about 11 km. A stargazing event you host and a reply to one are public calendar records; an event's sky location is optional, chosen by the host, and rounded the same way.

Two other services are involved once you use these features. Signing in looks up your handle through bsky.social, which sees the handle. An event shows how many people replied using the public Constellation index at constellation.microcosm.blue, which sees the event's address.

You can save or share a picture of your tour or of the chart, or one of your own photos. Pictures made here never show coordinates, and a photo you attach is re-encoded on your device, which removes its location and other embedded data. Posting to Bluesky happens only when you are signed in and press Post.

## Data

Star positions come from David Nash's [HYG database](https://github.com/astronexus/HYG-Database) 4.1, filtered to magnitude 6.2 and rounded, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The Moon's position and phase are worked out on the device from the main terms of the lunar theory in Jean Meeus's *Astronomical Algorithms* (chapter 47), corrected for where you stand. The Moon is drawn in the same J2000 frame as the stars, so it sits among them to about 0.1°; rise and set times use the true sky of the date.
