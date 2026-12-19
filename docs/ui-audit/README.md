# UI audit: getting ready for social features

December 2026. Screenshots are in `before/` and `after/`, named `<scene>-<size>.jpg`. Sizes are `phone` (390×844), `small` (360×640), `land` (844×390) and `desk` (1280×800).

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

**Settings hub** (`after/14-settings-hub-*.jpg`). Three groups: Your sky, App, Account. Each page has a back button to the hub, and the hub has one to the menu. A newcomer sees a single "Account & sharing · Optional · off" row at the bottom. Turning sharing on inside it adds Achievements and Events (`after/15-settings-hub-social-phone.jpg`). Achievements also appears on its own once `nightsky.achievements` in local storage holds at least one entry.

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
4. **Sound is not remembered** between visits. That is how it was. Now that it is a setting, people may expect it to stick.
5. **Wording of the opt-in.** The placeholder says "Sharing features" and "Signing in comes later". The account work should replace that copy.
6. **Where the toast goes.** It covers the wordmark at the top left for six seconds and leaves the menu button free. Over an open panel it moves to the gap above the sheet, which is tight on a 640 px tall phone.
7. **Achievements before opting in.** It appears in Settings as soon as one badge exists. That assumes badges are earned locally without an account.
8. **Zoom buttons in the menu.** Pinch and the keyboard already zoom. They could go, and the menu would be one row shorter.
