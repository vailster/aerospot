# AeroSpot ✈️

AeroSpot shows plane spotters which runways are likely in use at London's airports, what the light is like, and where to stand. It covers:

* **London Heathrow (LHR)**
* **London Gatwick (LGW)**
* **London City (LCY)**
* **London Biggin Hill (BQH)**

Runway predictions are estimates for planning a spotting trip, not for operational use.

---

## ✨ Features

### Runway prediction
* **Per-airport wind** from Open-Meteo, for now or for any simulated date.
* **Head- and tailwind components** are calculated against each runway's real heading. Heathrow keeps its westerly preference up to a 5 kt tailwind; the other airports land into wind.
* **Heathrow:**
  * The westerly alternation swaps runways at 15:00 and the pattern changes each Monday at 06:00.
  * Easterly operations land on 09L and depart from 09R.
  * The 23:30–04:30 quiet period and the 04:30–06:00 early-arrivals window are modelled.
* **Opening hours:**
  * London City: Mon–Fri 06:30–22:30, Saturday until 12:30, Sunday from 12:30.
  * Biggin Hill: published weekday and weekend hours.
  * Gatwick: 24 hours.
* **UK time everywhere.** All rules use Europe/London time, so the results are the same wherever you are browsing from.

### Checking the live picture
* Predictions come from the wind and published schedules. Air traffic control also weighs things the wind can't show, such as a wet runway, gusts and the forecast, so the real runway can differ.
* Each airport page has a **Watch live on Flightradar24** button that opens the live map centred on that airport.
* The site doesn't show live aircraft itself: the free ADS-B feeds and METAR services don't allow requests from a browser, and running a proxy would need a paid Firebase plan.

### Light for photography
* The sidebar shows sunrise, sunset, golden hour and the sun's position for London (they differ by only a couple of minutes between the airports).
* Each airport page has a "Light at the Spots" card: a bar for each spot showing when it is front-lit, side-lit or backlit through the day, the front-lit times, and a marker for now.
* Each spot is also rated for the light right now, based on which way you face to shoot from it.

### Runway diagram
* An at-a-glance picture of each airport, drawn to scale from real coordinates (north up).
* Labelled, arrowed approach and climb-out paths ("LANDING 27L", "DEPARTING 27R"), with a small plane flying along each one.
* The wind's direction and speed are shown across the top, so you can see aircraft landing into it.
* Runway ends in use are highlighted, and a runway used for both landings and departures has its own style.
* **Heathrow:** a switch previews the other half of the day's alternation (before or after 15:00).

### Spotting locations
* Numbered spots, with the same numbers on the diagram, the map and the spot list. On the diagram, a wedge shows which way you face.
* Spots light up when they suit the current runway configuration.
* An OpenStreetMap map shows every spot.
* Each spot has an illustrative photo, access notes, tips and a directions link.
* Each airport page has a "Good to Know" card of tips, such as Heathrow's 15:00 runway swap or London City's weekend closure.

### Customisable airport pages
* **Edit layout** on an airport page lets you rearrange its cards: drag them by the handle (including between the two columns), or use the ↑ ↓ and ⇄ buttons. Cards can be hidden and brought back, and **Reset layout** restores the default.
* The layout is saved in your browser and shared by all four airport pages. Heathrow's Alternation card keeps its place and is skipped on the other airports.

### Simulation & sharing
* Pick any date and time (UK) to see the planned runways and that day's forecast or historical wind. You can also set the wind by hand.
* The current view, including simulated time and wind, is kept in the URL. For example, `#/lcy?t=2026-07-04T15:00&wind=090/12`.

### Installable & accessible
* Installable as an app (PWA) that keeps working on poor signal: the site files and recently viewed map tiles are cached.
* Keyboard accessible:
  * The compass is a slider that responds to the arrow keys.
  * Spot cards, diagram pins and map pins can be reached and opened with the keyboard.
  * The spot details open in a native dialog that closes with Escape.
* Honours reduced-motion settings, including pausing the diagram's moving planes.

---

## 🛠️ Project structure

```
public/                 Everything that is deployed
  index.html, styles.css
  js/data.js            Airports, runways, hours, tips, spotting locations (edit facts here)
  js/ops.js             Pure runway / hours / alternation logic
  js/time.js            Europe/London time helpers
  js/sun.js             Sun position and sun times
  js/weather.js         Open-Meteo fetching
  js/urlstate.js        Shareable URL state
  js/diagram.js         Runway diagram SVG
  js/geo.js             Coordinate helper
  js/layout.js          Airport page card order, columns and hidden cards
  js/icons.js           Renders the Lucide icon subset
  js/main.js            UI
  sw.js, manifest.webmanifest
  vendor/               Self-hosted Leaflet 1.9.4, SortableJS 1.15.7 (minified) and a generated Lucide icon subset
test/                   Unit tests (node:test, no dependencies)
scripts/build-icons.mjs Regenerates vendor/icons.js from the icons the site references
```

No build step and no third-party scripts at runtime. Everything is served from the site itself, under a strict Content Security Policy (`firebase.json`). The browser only contacts Open-Meteo and the OpenStreetMap tile server.

Rules marked `VERIFY` in `public/js/data.js` should be checked against the airports' current publications. This includes the Heathrow alternation reference week, which takes one line to flip.

---

## 🚀 Running locally

```bash
npm run serve        # http://localhost:8080
npm test             # unit tests
npm install && npm run build:icons   # only after adding a new icon
```

Icons are picked up from `data-lucide="..."` in the HTML, `icon('...')` in the scripts, and `icon: '...'` in `public/js/data.js`.

Pushing to `main` runs the tests and then deploys to Firebase Hosting (free Spark plan; no billing account needed). Each pull request gets a preview URL.
