# UI audit: getting ready for social features

December 2026. Screenshots are in `before/` and `after/`, named `<scene>-<size>.jpg`. The integration pass that followed, when the social features were merged in, is at the end, with its screenshots in `final/`. Sizes are `phone` (390×844), `small` (360×640), `land` (844×390) and `desk` (1280×800).

The app forces a dark color scheme, so light and dark system themes render the same picture. Both were captured and compared; only the dark set is kept. The second theme that matters is red light, shown in `after/21-red-light-phone.jpg` and `after/22-red-hub-phone.jpg`.

## What a newcomer saw before

**First screen** (`before/01-first-run-*.jpg`). The wordmark, a menu button, one challenge ("Big Dipper"), a progress meter and two buttons. This was already calm, and it is unchanged.

**Menu, in a challenge** (`before/02-menu-play-phone.jpg`). Four destination tiles, the lesson's place and time, then four equal buttons: Offline, Stars 0 / 13, Sound, Full screen. The four utility buttons had the same weight as each other and nearly the same as the destinations. "Stars" opened the journal, which already had a tile.

**Menu, in Sky** (`before/04-menu-sky-phone.jpg`). Nineteen controls in one sheet: four tiles, a location button, Now, Find, Measure, Layers, three zoom buttons, play, a time slider, Reset, and the four utility buttons. On a 360×640 phone the sheet scrolled and the utilities were below the fold.

**Things that were hard to find**

| What | Where it was |
| --- | --- |
| Tonight's tour | A button on the Sky screen and a card in the guide. Not in the menu. |
| Red light | A button in the middle of the guide. |
| Privacy switch | The last heading of the guide, about twelve screens down. |
| Layers | The menu, but only in Sky. |
| Install & offline | A menu button labelled "Offline", and again in the guide. |

**Other findings**

- Checkbox rows in the guide and layers had a 20 px box in a 32 px row. Everything else already met 44 px.
- The brand mark and menu icon had no `aria-hidden`.
- In landscape the menu's four tall tiles filled the whole sheet (`before/02-menu-play-land.jpg`).
- The landscape scenery was painted twice at startup. See Performance.

## What changed

The first screen is the same. The menu now has three parts: where to go, tools for the sky you are looking at, and one Settings row.

| Before | After |
| --- | --- |
| Menu: Play, Sky, Guide, Journal | Menu: Play, Sky, **Tour**, Guide, Journal |
| Menu: "Stars 0 / 13" button | The count sits on the Journal tile |
| Menu (Sky): location button | Menu (Sky): a location row, which opens Settings › Location & time |
| Menu (Sky): Layers | Settings › Display |
| Menu: Sound | Settings › Sound, a switch in the list |
| Menu: Full screen | Settings › Display › Full screen |
| Menu: Offline | Settings › Install & offline. The row shows the offline status. |
| Guide: Privacy heading | Settings › Privacy & analytics |
| Guide: Red light button | Still there, and also Settings › Display › Red light |
| Menu (Sky): Find, Measure, Now, zoom, time, Reset | Unchanged |
| Nothing | Settings › Account & sharing, off by default |

The Sky menu went from nineteen controls to sixteen. On screens under 700 px tall the five tiles share one row, so the whole menu fits a 360×640 phone without scrolling (`after/04-menu-sky-small.jpg`).

**Settings hub** (`after/14-settings-hub-*.jpg`). Three groups: Your sky, App, Account. Each page has a back button to the hub, and the hub has one to the menu. A newcomer sees a single "Account & sharing · Optional · off" row at the bottom. Turning sharing on inside it adds the social pages (`after/15-settings-hub-social-phone.jpg`; see the integration pass below for how this ended up).

Location & time and the chart layers change the Sky chart. Opened during a challenge, Location & time explains that and offers "Switch to Sky" (`after/17-settings-play-mode-phone.jpg`); Display shows the screen settings and says where the chart ones are.

**Also fixed**

- Checkbox rows are 44 px tall.
- The menu's tiles sit in one short row in landscape and on short phones (`after/02-menu-play-land.jpg`).
- Decorative icons are hidden from screen readers. The dock is a labelled `nav`. Switches are real checkboxes with `role="switch"`, so they work from the keyboard and announce their state.
- The press-down scale on buttons is off under reduced motion. The toast and switch animations only run when motion is allowed.
- Focus goes to Back on a settings page and returns to the menu button on close.

An automated pass over every scene at three sizes found no control under 44 px and none without a name, apart from the skip link that is hidden until focused.

## Performance

Measured in headless Chromium with 4× CPU throttling at 390×844. Canvas drawing is software-rendered there, so the frame times are pessimistic and only good for comparing.

| | Before | After |
| --- | --- | --- |
| Long tasks at startup | about 2.5 s and 2.3 s | one, about 2.0 to 2.4 s |
| DOMContentLoaded | about 5.0 s | about 2.1 to 2.6 s |
| Frame time, challenge idle | 16.7 ms | 16.7 ms |
| Frame time, dragging the Sky | about 150 ms | about 135 to 150 ms |
| Menu open to next frame | about 30 ms | about 25 to 35 ms |

**Fixed.** `resize()` cleared the scenery cache every time it ran. It runs once directly and once from the `ResizeObserver`'s first callback, so `alpine()` painted the mountain scene twice. It now clears the cache only when the canvas size changes.

**Found and left alone**

- `alpine()` still blocks for about 2 s under throttling before the first challenge can be touched. It could be painted in slices, or cached as an image between visits.
- A challenge redraws every frame even when nothing moves (`idle` is 0 when `mode` is set). The Sky drops to a slow redraw when idle. Doing the same in challenges would save battery, but the twinkle and hint animations depend on it.
- Dragging the Sky spends most of its time filling the land outline (`paintEarth`, `landOutline`). It needs a look on a real phone before changing.
- `backdrop-filter: blur` on the menu button sits over a canvas that animates. It is cheap on recent phones and can drop frames on older ones.
- `index.html` grew from 411 KB to 434 KB. About 300 KB of it is the star catalog.

## For the product owner to decide

1. **The first button a newcomer sees.** "Point at sky" is the gold button on the first challenge, while the instruction says to trace the stars with a finger. The gold button asks for motion permission. Should the first challenge lead with it?
2. **Tour in the menu.** It is now a fifth tile. Should it also replace "Play" as the first thing a newcomer is offered?
3. **Layers are two taps further away.** Menu › Settings › Display. If people toggle the grid or names often, a Layers button can go back next to Find and Measure.
4. ~~Sound is not remembered between visits.~~ Decided and done: it is remembered.
5. ~~Wording of the opt-in.~~ Replaced in the integration pass; the switch is still called "Sharing features".
6. **Where the toast goes.** It covers the wordmark at the top left for six seconds and leaves the menu button free. Over an open panel it moves to the gap above the sheet, which is tight on a 640 px tall phone.
7. ~~Achievements before opting in.~~ Kept: it appears once one badge exists, and Moon follows the same rule.
8. **Zoom buttons in the menu.** Pinch and the keyboard already zoom. They could go, and the menu would be one row shorter.

## Integration pass: one app again

The social features were built on separate branches: the log and account, achievements, the Moon log, events and sharing. Merged, each had its own section on an old Account panel, its own stylesheet and, for badges, its own toast, while the settings hub held placeholders. This pass made them one thing. Screenshots are in `final/`, at the same four sizes, logged out and with a fake signed-in account.

### What changed

| Before | After |
| --- | --- |
| A separate Account panel with five stacked sections | Five pages in the hub under Account: Account & sharing, Achievements, Moon, Events, Sharing |
| Hub placeholders that led nowhere | The same entries, filled by the modules |
| Sections appeared only after the modules loaded, about 1.2 s in | The hub lists them itself; a page opened early says "Loading…" and is drawn in place |
| `.nb-*`, `.nm-*`, `.ne-*`, `.ns-*` stylesheets | The UI kit, plus a few lines for the Moon wheel, the sky disc and the share preview |
| A badge toast of its own, placed over the readout | `ui.toast`, the only one. Two short lines, never stacked, never over the readout |
| "Noted · … seen on N nights" | The same, with a "Moon log" link to the Moon page |
| Sound forgotten on reload | Remembered |
| No way to take synced data back | "Delete my Nightsky data from Bluesky", after a confirmation |
| Privacy page: one sentence | Says what syncs, that it is public, how location is treated, and which other services are involved |
| Text files sent as they are | Sent gzipped |

**Who sees what.** A newcomer sees one row, "Account & sharing · Optional · off" (`final/03-settings-newcomer-*.jpg`). The switch inside lists all five (`final/06-settings-opted-in-phone.jpg`), and so does being signed in. Achievements is listed without the switch once a badge is earned, and Moon once the Moon has been noted, because both work with no account. Events and Sharing wait for the switch. A link such as `#settings/events` or a shared `#event=` opens its page either way.

**The kit grew** by what three features needed more than once: `ui.item` (a row that is not a control), `ui.note`, `ui.link`, `ui.tabs`, `ui.actions`, and tiers, progress bars and a "new" dot on `ui.badges`. They are in the `#ui-kit` panel.

**A bug from the merge.** Sharing and events had each added `nightsky.sky` to the hook, one as a function and one as an object, so the second replaced the first and the share sheet failed with "sky is not a function". It is now one function that carries the events helpers.

### Checked in a headless browser

Chromium 157, at 390×844, 360×640, 844×390 and 1280×800.

- First open: no toast, no social wording on the screen or in the menu, no page code loaded, no request off the site, no console errors.
- The hub for a newcomer, after opting in, and signed in. Every page of it at every size, and the toast, Achievements, Moon and Account in red light.
- Cold loads of `#settings/events`, `#settings/achievements`, `#settings/moon`, `#settings/sharing`, `#settings/account` and `#account` with the modules slowed down, and a page opened from the hub before its module arrived. A module that fails to load leaves a plain message.
- `#event=` on a cold load, logged out, at four sizes.
- A challenge win gives one toast; none lands if the next challenge has started, and it waits for the next win. A log that already earns badges says nothing on open.
- Tour end, Share, the sheet with a card; "Post to Bluesky…" leads to Account & sharing.
- Moon tap, "I see it", "Noted … Moon log", the Moon page.
- Signed in: sync to a fake repository, the delete dialog, Cancel, Delete (our two collections emptied, an event left alone, sync off, nothing sent back), "Also clear on this device", sign out, and the notice to sign in again when scopes have grown.
- With the service worker: reload offline, every hub page, a challenge and the share sheet from the cache.
- Every scene was checked by script for controls under 44 px, controls with no name and sideways scrolling. None found.
- `test/browser/share.mjs`: 18 checks pass.

Not checked: a real sign-in against a PDS (the account is a stand-in for `auth.js`), a real phone, Safari and Firefox, and a screen reader.

### Performance

Headless Chromium, 4× CPU throttling, 390×844.

| | Before this pass | After |
| --- | --- | --- |
| Transferred on first load | 536 KB | 208 KB |
| `index.html` on the wire | 445 KB | 160 KB |
| `vendor/atproto.js` on the wire (only when signing in) | 1,060 KB | 203 KB |
| Requests at start-up | 15 | 15 |
| First paint, quiet machine | about 110 ms | not measured on a quiet machine |
| First paint, same busy machine, runs interleaved | 370 to 510 ms | 310 to 450 ms |
| Script time in the social modules at start-up, busy machine | 92 to 99 ms | 91 to 96 ms |
| Script time in the app itself at start-up, busy machine | 5.3 to 6.7 s | 5.7 to 7.4 s |
| Frame time, challenge idle, quiet machine | 16.7 ms | not measured on a quiet machine |

The quiet-machine baseline was taken first. By the time the work was done the machine was running many other jobs (load average 55 to 90 on 16 cores), and the old build measured there was as slow as the new one, so the "after" column compares the two builds run in turn under that load, with the profiler splitting script time by file. The numbers overlap: nothing here moved start-up either way except the bytes. They should be taken again on a quiet machine.

What loads at start-up is unchanged in count, and does less: the code that draws the Achievements and Moon pages moved into files fetched when those pages open, and the first badge check now waits for an idle moment. The social modules are about 1.5% of start-up script time. The rest is the scenery painting described above, which this pass did not touch, and nothing was added to the canvas loop.

### Still for the product owner

Left as they were, and no harder to change:

1. Whether sync is on by default at sign-in. It is, shown as a switch before signing in.
2. Whether a tour find counts as unaided.
3. The streak's forgiveness numbers (`REST` in `streak.js`).
4. Using the Constellation index for reply counts.
5. How precise an event's coordinates are (0.1° now).
6. Whether Tour replaces Play as the first menu tile.
7. Whether Layers gets a shortcut back in the menu.

New from this pass:

8. **Events and Sharing wait for the switch.** Someone who shares from the menu without turning it on has no Sharing page for the defaults, though the sheet lets them choose each time. Should Sharing follow the Achievements rule and appear after a first share?
9. **"Post to Bluesky…" for someone who has not opted in** opens Account & sharing with the switch still off, so signing in takes one more tap. It could turn the switch on, since the tap already says what they want.
10. **The Share row in the Sky menu** is visible to everyone. It was there before this pass and was left.
11. **Turning the switch off while signed in** is not offered; the switch is hidden until sign-out. Is that the right way round?
12. **After deleting from Bluesky** sync is off and the local log is marked unsynced, so turning sync on again uploads it all once more. Other devices keep their copies. Is that what "delete" should mean?
13. **Locked badges show their own icon, dimmed**, not a padlock, so the grid says what each is for. Secret ones stay hidden.
14. **Old screenshots.** `after/` shows the hub before this pass. Keep it as history or replace it with `final/`?
