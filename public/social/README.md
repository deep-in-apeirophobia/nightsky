# Social layer

A stargazing log kept on the device, and an optional atproto account that syncs it and can post to Bluesky. The app works the same with none of this loaded. Nothing here shows on first open.

## Layout

| File | What it holds | Loads the OAuth library? |
| --- | --- | --- |
| `index.js` | Entry point. Everything a feature needs is exported from here. | no |
| `store.js` | The event log: schema, cleaning, backends, queries. | no |
| `moon.js` | Moon phase and position, in the sky and from a place. No imports, runs in Node. The chart has its own, finer Moon maths in `index.html`. | no |
| `tid.js` | atproto TIDs, used as event ids and record keys. | no |
| `config.js` | NSIDs, OAuth scopes, client metadata, `prefs`. | no |
| `auth.js` | OAuth login, session restore, `getAgent()`. | only when signing in or signed in |
| `sync.js` | Event ↔ record mapping, push and pull. | no |
| `account.js` | Settings › Account & sharing: the opt-in switch, signing in and out, the sync switches. Fetched when the page opens. | no |
| `erase.js` | "Delete my Nightsky data from Bluesky". Fetched when asked for. | no |
| `moonlog.js` | Feature: the Moon log. Counting, and "I see it" on the chart's Moon. | no |
| `moon-ui.js` | Settings › Moon. Fetched when the page opens. | no |
| `streak.js` | Streak rules and maths. No browser APIs, runs in Node. | no |
| `badges.js` | Badge definitions and what earns them. No browser APIs. | no |
| `achievements.js` | Earned badges, their records and the toast. | no |
| `achievements-ui.js` | Settings › Achievements. Fetched when the page opens. | no |
| `events.js` | Stargazing events: the Settings › Events page and the `#event=` link. Loads the two files below on first use. | no |
| `events-core.js` | Event and RSVP records, links, the `.ics` file, darkness and Moon for an event, public reads. Runs in Node. | no |
| `events-ui.js` | The event screens. | only when writing |
| `share.js` | Sharing: the Settings › Sharing page and `openShare()`. The only part loaded at start-up. | no |
| `share-sheet.js`, `share-card.js`, `share-image.js`, `share-post.js` | The share sheet, the card renderer, the image encoder and the post builder. Fetched when someone shares. | no |
| `../vendor/atproto.js` | `BrowserOAuthClient`, `Agent`, `RichText`, bundled (1 MB). See `../vendor/README.md`. | |
| `../lexicons/` | `dev.atrin.nightsky.observation`, `dev.atrin.nightsky.badge`. | |
| `../client-metadata.json` | The production OAuth client. Must equal `CLIENT_METADATA` in `config.js`. | |

`index.html` has one small synchronous hook, `window.nightsky`, defined just before `usage.track('app opened')`. It queues events and imports `./social/index.js` about a second after the first event, so the modules never delay first paint.

```js
nightsky.log({ type, ...fields })  // record an event; safe to call any time
nightsky.load()                    // Promise of the index.js module
nightsky.account()                 // open Settings › Account & sharing (also the #account address)
nightsky.ui                        // { $, panel, btn, icon, closePanel, esc, paths } and the UI kit
nightsky.settings                  // { add, has, open, on, set }: the settings hub
nightsky.busy()                    // true while a toast would interrupt
nightsky.sky()                     // a snapshot of the chart, for share cards
nightsky.sky.at(site, time)        // also .cities, .saved(), .open(site, time): used by events
```

What loads at start-up is the log (`index.js`, `store.js`, `auth.js`, `sync.js`, `config.js`, `moon.js`, `tid.js`) and the four features' small entry files with the badge rules (`moonlog.js`, `achievements.js`, `badges.js`, `streak.js`, `events.js`, `share.js`). Everything that draws a page is fetched when the page opens. The first badge check waits for an idle moment.

## Adding a feature

1. Write `public/social/<feature>.js` and import what you need from `./index.js`.
2. Add its path to `FEATURES` in `index.js`. It is imported once after start-up, and its `init(api)` export, if any, is called. `api` is `{ log, getStore, getAgent, getAccount, registerSection, openAccount, openSettings, socialOn, syncNow, ui, busy }`.
3. Add the file to `assets` in `public/sw.js` and raise the cache version there, or it will not work offline.
4. Keep it out of the inline script. If the app must tell you something, add a `nightsky.log()` call there and listen for it.

5. Keep `init()` small: register the page and the listeners, and `import()` the code that draws when it is needed.

Features must work logged out. Show nothing until the person opens something of yours.

## Events

The app calls `nightsky.log()`; modules call `log()` from `index.js`, which resolves to the stored event. Every stored event has:

| Field | Meaning |
| --- | --- |
| `id` | TID. Unique, sortable by time, and the record key on the PDS. |
| `v` | Schema version, `1`. |
| `type` | See below. |
| `at` | Epoch milliseconds. |
| `tz` | Minutes east of UTC on the device at that moment. |
| `night` | `'YYYY-MM-DD'`: the local date the evening began. A night runs noon to noon, so 1 am belongs to the day before. |
| `synced` | `0`, or `1` once on the PDS. |

Built-in types, with where the app logs them. Other fields passed for these types are dropped.

| `type` | Fields | Logged when |
| --- | --- | --- |
| `session` | `place?: { lat, lon }`, `moon` | The app opens, and again when it comes back to the front after 30 minutes. |
| `star` | `star?: integer`, `target?: string`, `name`, `context: 'challenge' \| 'tour' \| 'sky'`, `level?`, `hint: boolean`, `pointer: boolean`, `unaided: boolean` | A challenge target is found (`star` is the HIP number, negative for a point that is not a star, `hint` says a hint was showing), or "I see it" is pressed on a tour stop (`target` is the stop key such as `belt`, `pointer` says the phone was pointing the way). |
| `challenge` | `level` (from 1), `name`, `hints: integer`, `unaided: boolean` | A challenge is completed (`win()`). |
| `tourStart` | `stops` (planned), `pointer` | A tour begins. |
| `tourEnd` | `stops` (seen), `total`, `completed: boolean`, `pointer` | The last stop is passed (`completed: true`) or the tour is closed early. Once per tour. |
| `moon` | `moon`, `note?: string` | "I see it" is pressed on the Moon's readout in Sky, which is offered when the Moon is up and the chart shows the present. At most one a night (`moonlog.js`). |

| `share` | `kind: 'tour' \| 'view' \| 'photo'`, `via: 'save' \| 'system' \| 'bluesky'`, `uri?` (the post) | An image is saved, handed to the system share sheet, or posted. A custom type, logged by `share-sheet.js`. |

- `unaided` is `!hint && !pointer` for a star and `hints === 0` for a challenge. Tour finds are also marked by `context: 'tour'`, since the tour says where to look.
- `moon` is `{ phase, lit, name }`, filled in by the store: degrees the Moon leads the Sun (0 new, 90 first quarter, 180 full, 270 last quarter), percent lit, and the phase in words.
- `place` is filled only from a location the person already saved in the app, rounded to 0.1° (about 11 km) and stored as strings. It stays on the device unless "Share approximate location" is on.
- Tapping a star on the live chart is not logged. The chart labels it, so it is a lookup, not a find.

You can log your own type (`/^[a-z][A-Za-z0-9]*$/`). Its fields are kept as given and synced like the rest, so use strings, booleans and whole numbers only: atproto records cannot hold floats, and `log()` rejects them. Never put coordinates in your own fields.

Each new event is also sent as a DOM event:

```js
window.addEventListener('nightsky:activity', (e) => {
  const event = e.detail;          // the stored event
  if (event.pulled) return;        // arrived from another device by sync; don't celebrate it
});
```

Other DOM events on `window`: `nightsky:auth` (detail: the account or `null`), `nightsky:sync` (detail: `{ at, pushed, pulled, error }`) and `nightsky:erased` (detail: `{ deleted, local }`).

## Store

```js
import { getStore, nightOf } from './index.js';
const store = await getStore();

await store.query({ type, night, since, until, synced, where })  // all optional; oldest first
await store.all()
await store.byType('star')                 // or an array of types; takes a filter as 2nd argument
await store.byNight('2026-12-19')
await store.tonight()
await store.nights({ type: 'session' })    // ['2026-12-18', '2026-12-19'], for streaks
await store.count({ type: 'star', where: (e) => e.unaided })
await store.latest({ type: 'moon' })       // newest match or null
await store.get(id)
await store.add({ type, ... })             // prefer log(), which also announces and syncs
await store.put(events)                    // raw upsert, no cleaning
await store.remove(ids); await store.clear()
nightOf(Date.now())                        // tonight's key
```

`type` is a string or array, `since` is inclusive and `until` exclusive (epoch ms), `synced` is a boolean. Storage is IndexedDB (`nightsky-social`, version 1, store `events` keyed by `id`), falling back to localStorage (`nightsky.social.events`), then memory. `store.backend` says which. For tests, `createStore(memoryBackend())` from `store.js` runs in Node.

Moon helpers are exported from `index.js` too: `moonAt(time)` gives `{ angle, illumination (0–1), index, name, waxing, age }`, `moonStamp(time)` the stored integer form, `nextPhase(time, angle)` the next Date the Moon reaches that angle. `moonView(time, lat, lon)` adds where it is from a place: `{ alt, az, sun: { alt, az }, …moonAt }`, good to about 0.2°. `moon.js` also has `moonEquatorial(time)` for `{ ra (hours), dec (degrees) }`, `sunEquatorial(time)`, `moonParallax(time)` and `phaseIndex(angle)`.

## The Moon

The chart draws the Moon in Sky and has a Moon calendar, both with their own maths in `index.html` (`moonAt`, `moonPhases`, `moonRiseSet`), which place it among the stars to about 0.1°. The modules here use `moon.js`, which runs in Node. The two name phases differently: the chart calls it a quarter only when the disc is close to half lit, while the log gives each of the eight phases an equal 45°. When the Moon is picked (by a tap, from Find or from the calendar), or held in the pointing circle for a moment, the chart sends a DOM event:

```js
window.addEventListener('nightsky:moon', (e) => {
  e.detail.source   // 'tap' or 'aim'
  e.detail.live     // the chart is within 20 minutes of now and the Moon is above its hills, so it is the real one
  e.detail.card()   // shows the Moon's readout and returns its <span id="moonSeen">
});
```

On a tap the readout is already showing. If the chart's clock moves away from now while it shows, or back, the span is replaced and a new `tap` event sent. `moonlog.js` puts "I see it" in that span when `live` and nothing is logged tonight, and afterwards a line such as "Noted · Full Moon seen on 3 nights" with a "Moon log" link to Settings › Moon. Aiming offers once a night at most (`prefs` key `moon.offered`). `moon.seen` is set once there is a sighting, which is what lists the Moon page in Settings before the social features are turned on.

```js
import { sightings, tally, seenTonight, logSighting, phaseIcon } from './moonlog.js';

sightings(events)                 // moon events, one per night (the earliest), oldest first: { night, at, index, name }
tally(events)                     // { counts[8], last[8], nights, top }; top is -1 with nothing seen, ties go to the phase seen last
await seenTonight(store)          // tonight's sighting or null
await logSighting(store, log)     // { event, fresh }; logs only if tonight has none
phaseIcon(angle, size, south)     // SVG string; south mirrors it
```

Phase indexes follow `PHASE_NAMES` in `moon.js` (0 New Moon … 4 Full Moon … 7 Waning Crescent), taken from `event.moon.phase`. Badges should count `sightings()`, not raw `moon` events, so a night logged on two devices counts once.

## Account and records

```js
import { getAccount, getAgent, NSID } from './index.js';

getAccount()             // sync: { did, handle, scope } or null. Loads nothing. Use this to decide what to show.
const agent = await getAgent();   // @atproto/api Agent, or null when logged out, offline or the session is gone
if (!agent) return;

await agent.com.atproto.repo.putRecord({
  repo: agent.assertDid,
  collection: NSID.badge,
  rkey: 'first-light',                       // deterministic, so writing twice is harmless
  record: { $type: NSID.badge, badge: 'first-light', name: 'First light', createdAt: new Date().toISOString() },
});

// A Bluesky post with a photo.
const { data } = await agent.uploadBlob(file, { encoding: file.type });   // image/* only
await agent.post({
  text: 'Orion over the lake',
  embed: { $type: 'app.bsky.embed.images', images: [{ image: data.blob, alt: 'Orion above a lake' }] },
});
```

`getAgent()` fetches the 1 MB library the first time, so call it when you are about to write, not to check whether someone is signed in. `RichText` comes from `../vendor/atproto.js`; import it lazily.

The session is granted exactly this (`SCOPE` in `config.js`):

```
atproto
repo:dev.atrin.nightsky.observation      create, update, delete
repo:dev.atrin.nightsky.badge            create, update, delete
repo:community.lexicon.calendar.event    host a stargazing event
repo:community.lexicon.calendar.rsvp     reply to one
repo:app.bsky.feed.post?action=create    post, but not edit or delete posts
blob:image/*                             upload images
```

There is no `rpc:` scope, so authenticated calls to the Bluesky app view (`getProfile`, `getTimeline`, `RichText.detectFacets` with an agent) will be refused. Read public data from `https://public.api.bsky.app` without auth. A new collection needs a `repo:` scope in `config.js` and in `client-metadata.json` (a test compares them), and people already signed in must sign in again to get it; `missingScopes(account.scope)` notices, and Account & sharing then asks them to. If a PDS rejects these scopes as `invalid_scope`, login retries with `atproto transition:generic`; `getAccount().scope` shows what was granted.

Sync turns each event into a `dev.atrin.nightsky.observation` record with `rkey` = `id`, `kind` = `type` and `createdAt` = `at`; the other fields are copied, except `place` unless location sharing is on. `syncNow()` pushes, then pulls records this device lacks. It runs after sign-in, on start-up, when the network returns, and five seconds after a new event. It resolves to `null` when logged out or when sync is off. Everything in an atproto repository is public: say so wherever you ask someone to sync or post.

Preferences live in `prefs` (`nightsky.social.*` in localStorage): `account`, `sync`, `shareLocation`, `lastSync`. The opt-in switch is the app's own `nightsky.social`. Use your own keys for your feature: `prefs.get('streak.shown', false)`, `prefs.set(...)`.

## Stargazing events

Events are `community.lexicon.calendar.event` records and replies are `community.lexicon.calendar.rsvp` records, the shared calendar lexicons from [lexicon-community](https://github.com/lexicon-community/lexicon) that Smoke Signal and other apps use. Nightsky adds no fields and no record of its own, so an event made here is an ordinary event to them, and theirs open here. The schemas are copied into `test/fixtures/lexicons/` and the tests check every record built here against them.

- A shared link is `https://nightsky.atrin.dev/#event=<at:// address, URL-encoded>`. It opens logged out: the DID's document (plc.directory, or `/.well-known/did.json` for did:web) names the PDS, and `com.atproto.repo.getRecord` there returns the record.
- The lexicon has no field for "what to look for", and a place that is only a name fits neither location type (an address needs a country, a geo needs coordinates). Both are written into `description` as `Look for: …` and `Where: …` lines and split out again on reading.
- Coordinates are optional, chosen by the host in the form, never read from the device, and rounded to 0.1° before publishing.
- Darkness, the Moon and the tour for an event are not stored. They are worked out from its time and place wherever it is shown: `darkness()` and `moonFor()` in `events-core.js`, and `nightsky.sky.at()` in `index.html` for the tour stops and the preview disc.
- The reply count comes from the public backlink index at constellation.microcosm.blue. If it does not answer, the line is left out.
- The last eight events opened are kept whole in `prefs` (`events.recent`), so an invited guest can find theirs again and it opens offline.
- Hosting logs `{ type: 'eventHost', event }` and replying logs `{ type: 'eventRsvp', event, status }`, where `event` is the at:// address.

## Sharing

`nightsky.share(kind)` in the app, or `openShare(kind)` from `index.js`, opens the share sheet. `kind` is `'tour'`, `'view'` or `'photo'`; the sheet falls back to what there is. It is reached from three places: a Share button on the "Tour complete" card (only if something was found), a Share row in the menu while the chart is showing, and Settings › Sharing.

- **Cards** are drawn by `share-card.js` on a canvas of their own, 1200×1500 or 1600×900, from `nightsky.sky()`: a snapshot of the stars, the camera and the tour that the app builds when asked and never per frame. The snapshot has no coordinates in it, so a card cannot show any. A place appears only when it has a name (a chosen city) and "Show the place name on cards" is on.
- **Photos** are redrawn on a canvas and encoded afresh, so nothing stored in the file (EXIF, GPS, thumbnail, maker notes, a motion photo's video) comes along. `encodeClean()` then filters the JPEG segment by segment and refuses to return one in which metadata is found. Everything saved, shared or posted has been through it.
- **Size**: `app.bsky.embed.images` allows 2,000,000 bytes (1,000,000 before 2025). `TARGET_BYTES` is 950,000, reached by lowering quality, then dimensions.
- **Posting** needs the scopes already granted: `blob:image/*` for `com.atproto.repo.uploadBlob` and `repo:app.bsky.feed.post?action=create` for `com.atproto.repo.createRecord`. `share-post.js` builds the record: text of at most 300 graphemes, link facets with UTF-8 byte offsets, `langs`, and one image with `alt` and a whole-number `aspectRatio`. Mentions and hashtags are not turned into facets.
- **Logged out**, the sheet offers Save image and the system share sheet (Web Share with files, where the browser has it). "Post to Bluesky…" is a text link to Settings › Account & sharing.
- **Preferences**: `share.link` (on), `share.place` (off), `share.shape`, `share.language`.

`node --test test/share.test.mjs` covers the text, the record (against Bluesky's lexicons in `test/fixtures/lexicons/`), compression and metadata removal. `test/browser/share.mjs` drives the whole feature in a headless browser against a fake agent and writes the samples in `docs/share-cards/`; its header says how to run it.

## A page in Settings

The settings hub in `index.html` lists five entries under Account: Account & sharing, Achievements, Moon, Events and Sharing. They are declared there, so they show at once; the modules here supply what is inside.

```js
import { registerSection } from './index.js';

registerSection({
  id: 'achievements',              // an entry the hub lists, or a new id
  async render(page, hub) {        // called every time the page opens
    page.innerHTML = ui().stats([{ icon: 'flame', label: 'Streak', value: 3, note: 'nights' }]);
  },
});
```

`hub` is `{ back, refresh, open, close, arg, account }`: `account` is null when logged out, and `arg` is what `openSettings(id, arg)` was given. A new id also takes `title`, `icon`, `subtitle` and `visible`; it goes under Account and stays hidden until the social features are on. Register from your module's `init()`. A page opened before your module has loaded shows "Loading…" and is drawn again when you register. `#settings/<id>` opens a page from a link, listed or not.

- **Who sees what.** A newcomer sees one row, "Account & sharing · Optional · off". The switch inside it (`socialOn()`, also true for anyone signed in) lists all five. Achievements and Moon are listed without it once a badge is earned or the Moon has been noted, since both work with no account.
- **Use the UI kit.** `ui()` has `heading`, `list`, `row`, `item`, `toggle`, `badges`, `stats`, `empty`, `note`, `link`, `tabs`, `actions` and `toast`, each returning HTML and escaping the text it is given. Open the app at `#ui-kit` to see them. A feature's own stylesheet is for what is only its own: the Moon wheel, the sky disc, the share preview. Colours come from the app's variables, so red light works without more code.
- **Keep the logic testable.** Turn facts into what the kit draws in plain functions (`statTiles`, `badgeTile` in `achievements-ui.js`) and test those in Node.

## Deleting what was synced

Account & sharing has "Delete my Nightsky data from Bluesky". After a confirmation, `erase.js` turns sync off, then lists and deletes every record in `dev.atrin.nightsky.observation` and `dev.atrin.nightsky.badge` with `com.atproto.repo.applyWrites`, a hundred at a time, falling back to `deleteRecord` if the server refuses a batch. The scopes already granted allow it: a `repo:` scope with no `action` covers create, update and delete. Events, replies and Bluesky posts are in shared collections and are left alone, and the dialog says so. The log on the device stays, marked unsynced, unless "Also clear on this device" is on. `nightsky:erased` is sent on `window` when it is done.

## Achievements

Badges and streaks work logged out. They are worked out from the log on the device, so nothing in the app has to report to them.

```js
import { streak, streakOf, activeNights, isActive } from './streak.js';

streak(['2026-12-17', '2026-12-18'], nightOf(Date.now()), { cloudy: ['2026-12-19'] })
// { current, best, activeTonight, cloudyTonight, start, last, bestStart, bestEnd, rested, freeLeft, cloudyLeft }
streakOf(await store.all(), nightOf(Date.now()))   // the same, from stored events
```

- **A night counts** when it has a `star`, `challenge` or `moon` event, or a `tourEnd` with at least one stop seen. A `session` or `tourStart` alone does not. A feature whose own event type should count needs adding to `ACTIVE_TYPES` in `streak.js`.
- **A missed night is forgiven** once in any seven for free, and up to twice in any seven when it was checked in as cloudy (a `cloudy` event, logged by the "Cloudy tonight" button, shown only while a streak is at stake). Forgiven nights keep the streak but do not lengthen it. Tonight never breaks a streak until it is over. The numbers are `REST` in `streak.js`.
- **Unaided finds** (`findsIn` in `badges.js`): in a challenge, every star of the target tapped with no hint showing and the challenge then finished with `hints: 0`; on a tour, "I see it" with `pointer: false`, between 4 pm and 8 am by the device's clock, at least 15 seconds after the previous stop. A finished tour counts for tour badges at the same pace. Chart taps are not logged and so never count.
- **A badge** is an entry in `BADGES`: `{ id, title, description, icon, group, tier?, secret?, earned(facts) }`, where `facts` is `summarise(events, tonight)` and `earned` returns a boolean or `{ progress, goal, evidence? }`. To add one, append to `BADGES`; the id is also its record key, so never rename one.
- **Earned badges** are kept in `prefs` under `badges` as `{ [id]: { at, night, synced, seen, evidence? } }` and stay earned even if the log is cleared. They are also what lists the Achievements page in Settings before the social features are turned on. Signed in with sync on, each is written once as a `dev.atrin.nightsky.badge` record (`rkey` = badge id, `level` = tier, `evidence` = at-uris of the observations already on the PDS). Badge records are pulled before they are pushed and the earlier date wins, so a reinstall gets badges back with their first dates.
- **The toast** is the app's `ui.toast`, the only kind there is, so two never stack. It shows only after a `challenge`, `tourEnd` or `moon` event, never on start-up, and never while `busy()` says a panel is open or a challenge or tour stop is under way; badges that could not be announced wait for the next such moment, and several share one toast. Badges found by the start-up check or arriving by sync are recorded silently.

## Login, for whoever touches it

- Production uses `https://nightsky.atrin.dev/client-metadata.json`. On localhost it uses atproto's loopback client and must run on `http://127.0.0.1:8080` (pressing Sign in on `localhost` moves you there). Any other host has login switched off.
- The authorization server answers in the query string (`?code=…&state=…&iss=…`), so `#guide`, `#tour` and `#sky` are untouched. `auth.js` removes the parameters once it has read them.
- Handles are resolved through `https://bsky.social`, which therefore sees the handle being signed in. The privacy page in Settings says so.
- Signing out revokes the session and forgets the account. The log on the device stays.

## Tests

`node --test test/*.test.mjs` covers deleting synced records against a fake PDS, the scope checks, streaks across time zones and clock changes, every badge rule, badge records against a fake PDS, the moon maths (phases against the almanac, positions against JPL Horizons), the Moon log's counting, TIDs, the store on the memory and localStorage backends, the record mapping, push and pull against a fake PDS, and that `client-metadata.json` matches `config.js`.
