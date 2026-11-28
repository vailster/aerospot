// Static reference data: airports, runways, operating hours and spotting locations.
//
// Everything the operations engine needs is declared here so the logic in ops.js
// stays generic. Where a rule comes from a published policy, the comment says so;
// rules marked VERIFY should be checked against the airport's current publication
// before being relied on.

// Runway ends. `heading` is the TRUE heading an aircraft flies when using that end
// (used for wind components and live-traffic matching). `threshold` is the landing
// threshold position [lat, lon].
export const AIRPORTS = {
  LHR: {
    code: 'LHR',
    icao: 'EGLL',
    name: 'Heathrow',
    fullName: 'Heathrow Airport',
    position: [51.4700, -0.4543],
    // Westerly preference: Heathrow keeps landing westerly with up to 5 kt of tailwind.
    preferredDirection: 'westerly',
    tailwindLimitKt: 5,
    runways: [
      {
        id: 'north', name: '09L/27R',
        ends: {
          '09L': { heading: 89.7, threshold: [51.4775, -0.4850], direction: 'easterly' },
          '27R': { heading: 269.7, threshold: [51.4777, -0.4332], direction: 'westerly' },
        },
      },
      {
        id: 'south', name: '09R/27L',
        ends: {
          '09R': { heading: 89.7, threshold: [51.4647, -0.4823], direction: 'easterly' },
          '27L': { heading: 269.7, threshold: [51.4648, -0.4340], direction: 'westerly' },
        },
      },
    ],
    tips: [
      { icon: 'repeat', title: '15:00 runway swap', text: 'In westerly operations, landings move to the other runway at 15:00. Plan which side of the airport to be on.' },
      { icon: 'arrow-right-left', title: 'Easterly days', text: 'Arrivals normally use 09L and departures 09R, so the western (T5) end is the place to be.' },
    ],
  },
  LGW: {
    code: 'LGW',
    icao: 'EGKK',
    name: 'Gatwick',
    fullName: 'Gatwick Airport',
    position: [51.1481, -0.1903],
    preferredDirection: 'westerly',
    tailwindLimitKt: 0, // No published tailwind preference: land into wind, westerly when calm.
    runways: [
      {
        id: 'main', name: '08R/26L',
        ends: {
          '08R': { heading: 77.6, threshold: [51.1447, -0.2138], direction: 'easterly' },
          '26L': { heading: 257.6, threshold: [51.1510, -0.1681], direction: 'westerly' },
        },
      },
      {
        id: 'standby', name: '08L/26R', standby: true,
        ends: {
          '08L': { heading: 77.6, threshold: [51.1468, -0.2085], direction: 'easterly' },
          '26R': { heading: 257.6, threshold: [51.1525, -0.1712], direction: 'westerly' },
        },
      },
    ],
    tips: [
      { icon: 'wind', title: 'Mostly westerly', text: 'Runway 26L is in use roughly 70% of the year.' },
      { icon: 'circle-pause', title: 'Standby runway', text: 'The northern runway (08L/26R) is only used when the main runway is closed.' },
    ],
  },
  LCY: {
    code: 'LCY',
    icao: 'EGLC',
    name: 'London City',
    fullName: 'London City Airport',
    position: [51.5053, 0.0553],
    preferredDirection: 'westerly',
    tailwindLimitKt: 0,
    runways: [
      {
        id: 'main', name: '09/27',
        ends: {
          '09': { heading: 92.5, threshold: [51.5054, 0.0447], direction: 'easterly' },
          '27': { heading: 272.5, threshold: [51.5047, 0.0662], direction: 'westerly' },
        },
      },
    ],
    tips: [
      { icon: 'trending-down', title: 'Steep 5.5° approach', text: 'Aircraft descend sharply over the Royal Docks, which makes for dramatic angles.' },
      { icon: 'calendar-x', title: 'Weekend closure', text: 'No flights from Saturday 12:30 until Sunday 12:30.' },
    ],
  },
  BQH: {
    code: 'BQH',
    icao: 'EGKB',
    name: 'Biggin Hill',
    fullName: 'London Biggin Hill Airport',
    position: [51.3308, 0.0325],
    preferredDirection: 'westerly',
    tailwindLimitKt: 0,
    runways: [
      {
        id: 'main', name: '03/21',
        ends: {
          '03': { heading: 29, threshold: [51.3238, 0.0270], direction: 'easterly' },
          '21': { heading: 209, threshold: [51.3380, 0.0388], direction: 'westerly' },
        },
      },
    ],
    tips: [
      { icon: 'briefcase', title: 'Business jets', text: 'Mostly business aviation, plus historic aircraft from the Heritage Hangar.' },
      { icon: 'coffee', title: 'The Lookout café', text: 'On Maitland View, overlooking the runway and aprons.' },
    ],
  },
};

export const AIRPORT_ORDER = ['LHR', 'LGW', 'LCY', 'BQH'];

// Opening hours in Europe/London local time. Each rule lists the days (0 = Sunday)
// it applies to and the open window as "HH:MM" strings.
export const OPERATING_HOURS = {
  // Heathrow: scheduled movements 06:00–23:30, with a small number of early
  // arrivals permitted from 04:30 under the night quota.
  LHR: { type: 'heathrow' },
  // Gatwick operates 24 hours.
  LGW: { type: 'always' },
  // London City: Mon–Fri 06:30–22:30, Sat 06:30–12:30, Sun 12:30–22:30.
  // VERIFY against the current LCY planning conditions.
  LCY: {
    type: 'windows',
    windows: [
      { days: [1, 2, 3, 4, 5], open: '06:30', close: '22:30' },
      { days: [6], open: '06:30', close: '12:30' },
      { days: [0], open: '12:30', close: '22:30' },
    ],
  },
  // Biggin Hill: Mon–Fri 06:30–23:00, weekends 08:00–22:00 (bank holidays follow
  // weekend hours; not modelled). VERIFY against current published hours.
  BQH: {
    type: 'windows',
    windows: [
      { days: [1, 2, 3, 4, 5], open: '06:30', close: '23:00' },
      { days: [0, 6], open: '08:00', close: '22:00' },
    ],
  },
};

// Heathrow westerly alternation.
// Pattern changes every week at 06:00 on Monday and swaps daily at 15:00.
// HEATHROW_ALT_REFERENCE_WEEK is a Monday on which the 06:00–15:00 period lands on
// 27L ("week A"). VERIFY this against Heathrow's published runway alternation
// programme; flipping it is a one-line change.
export const HEATHROW_ALTERNATION = {
  referenceMonday: '2026-01-05',
  referenceAmLanding: '27L',
  dailySwitch: '15:00',
  weekStart: '06:00',
};

// Spotting locations.
// `activeWhen` lists the runway-end/usage combinations that make the spot good.
// `viewBearing` is the approximate compass direction you face when photographing
// aircraft from this spot; it is used to tell whether the subject is front-lit.
export const SPOTS = [
  {
    id: 'myrtle_ave',
    name: 'Myrtle Avenue',
    airport: 'LHR',
    position: [51.4682, -0.4285],
    activeWhen: [{ runway: '27L', use: 'arrivals' }],
    viewBearing: 90,
    access: 'Under a 10-minute walk from Hatton Cross Underground Station (Piccadilly Line).',
    tips: 'Extremely close-up low-angle shots. A wide-angle lens (24-70mm) is a must. This is a residential street; please respect residents.',
    description: 'Arguably the most famous plane spotting location in the world. Aircraft on short final to runway 27L pass very low overhead.',
    image: 'img/myrtle_avenue.webp',
    imageNote: 'Illustrative image',
  },
  {
    id: 't5_mound',
    name: 'The Terminal 5 Mound',
    airport: 'LHR',
    position: [51.4705, -0.4901],
    activeWhen: [{ runway: '09L', use: 'arrivals' }],
    viewBearing: 270,
    access: 'Walk west from the Heathrow Terminal 5 bus station, near the perimeter fence.',
    tips: 'A telephoto lens (100-400mm) helps isolate aircraft touching down.',
    description: 'A raised grassy vantage point with clean sightlines of aircraft approaching from the west during easterly operations.',
    image: 'img/myrtle_avenue.webp',
    imageNote: 'Illustrative image (shared)',
  },
  {
    id: 'lowfield_heath',
    name: 'Lowfield Heath Rec Ground',
    airport: 'LGW',
    position: [51.1444, -0.1788],
    activeWhen: [{ runway: '26L', use: 'arrivals' }],
    viewBearing: 75,
    access: 'South of Gatwick Airport. Take the Metrobus 100 to Lowfield Heath and walk 10 minutes.',
    tips: 'Great for touchdowns and side-on taxiway shots. A small step ladder helps with the inner fence.',
    description: 'A grassy recreation ground close to the touchdown zone of runway 26L. Excellent panning angle for landing jets.',
    image: 'img/gatwick_field.webp',
    imageNote: 'Illustrative image',
  },
  {
    id: 'lowfield_road',
    name: 'Lowfield Heath Road',
    airport: 'LGW',
    position: [51.1468, -0.1905],
    activeWhen: [{ runway: '26L', use: 'any' }],
    viewBearing: 350,
    access: 'Directly south of the airport. Take the Metrobus 100 to Lowfield Heath Road and walk along the perimeter fence.',
    tips: 'Side-on views of taxiing aircraft, take-offs and landings. A 70-300mm lens is recommended.',
    description: 'A roadside vantage point along the southern perimeter fence. Good for taxiing aircraft, take-offs and landing rolls.',
    image: 'img/gatwick_field.webp',
    imageNote: 'Illustrative image (shared)',
  },
  {
    id: 'lgw_crash_gate',
    name: '08R Crash Gate / Charlwood',
    airport: 'LGW',
    position: [51.1578, -0.2155],
    activeWhen: [{ runway: '08R', use: 'arrivals' }],
    viewBearing: 255,
    access: 'Park in the layby on Charlwood Road and walk along the public footpath.',
    tips: 'Designated footpaths run along the approach lighting.',
    description: 'At the western end of runway 08R. During easterly operations you see arrivals over the fields and aircraft at the holding point.',
    image: 'img/gatwick_field.webp',
    imageNote: 'Illustrative image (shared)',
  },
  {
    id: 'royal_albert_dock',
    name: 'Royal Albert Dock (South Side)',
    airport: 'LCY',
    position: [51.5036, 0.0545],
    activeWhen: [{ runway: '27', use: 'arrivals' }],
    viewBearing: 0,
    access: 'Next to Gallions Reach DLR Station. Use the dockside pedestrian path.',
    tips: 'No perimeter fence: a completely unobstructed view across the water to the runway.',
    description: 'Directly across the water from the runway. Aircraft touch down right in front of you, with water reflections.',
    image: 'img/royal_docks.webp',
    imageNote: 'Illustrative image',
  },
  {
    id: 'connaught_bridge',
    name: 'Steve Redgrave / Connaught Bridge',
    airport: 'LCY',
    position: [51.5052, 0.0261],
    activeWhen: [{ runway: '09', use: 'arrivals' }],
    viewBearing: 270,
    access: 'Short walk from Pontoon Dock DLR Station. Walkways on both sides of the bridge.',
    tips: 'Great for the steep 5.5° descent past the Canary Wharf skyline.',
    description: 'Crosses the docks just west of the runway, with a head-on view of aircraft descending steeply toward runway 09.',
    image: 'img/royal_docks.webp',
    imageNote: 'Illustrative image (shared)',
  },
  {
    id: 'bqh_lookout',
    name: 'The Lookout Coffee Shop',
    airport: 'BQH',
    position: [51.3245, 0.0262],
    // Good in both configurations: arrivals overhead on 03, taxiing traffic on 21.
    activeWhen: [{ runway: '03', use: 'arrivals' }, { runway: '21', use: 'any' }],
    viewBearing: 29,
    access: 'On Maitland View (TN16 3BN) at the south-west end of the runway. Free parking.',
    tips: 'Runway 03 arrivals pass overhead; runway 21 arrivals taxi back past the patio.',
    description: 'A coffee shop overlooking the runway and aprons. Business jets and vintage aircraft such as Spitfires.',
    image: 'img/biggin_hill.webp',
    imageNote: 'Illustrative image',
  },
  {
    id: 'bqh_leaves_green',
    name: 'Leaves Green Common',
    airport: 'BQH',
    position: [51.3395, 0.0381],
    activeWhen: [{ runway: '21', use: 'arrivals' }],
    viewBearing: 29,
    access: 'At the north-east approach end of the runway. Bus to Leaves Green / King\'s Arms.',
    tips: 'Aircraft pass low over the trees just before touchdown on 21.',
    description: 'An open common on the approach to runway 21, with clean views of arriving aircraft.',
    image: 'img/biggin_hill.webp',
    imageNote: 'Illustrative image (shared)',
  },
];
