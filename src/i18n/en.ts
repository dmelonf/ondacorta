/**
 * English interface strings, with the same keys as es.ts (the type checks it). British spelling,
 * day-month dates and 24-hour times, as in most of the shortwave world.
 */
import { boundedPercent, type Strings } from './es';

/** "a geomagnetic storm" -> "A geomagnetic storm". */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A time tomorrow after "from" or "until": "tomorrow at 07:00". */
const pointTomorrow = (time: string) => `tomorrow at ${time}`;
const TOMORROW_AT = /^tomorrow at (\S+)$/;

/**
 * When a forecast storm happens: "from 19:00 until tomorrow at 07:00", but "between 04:00 and
 * 07:00 tomorrow" rather than repeating "tomorrow" when both times fall on that day.
 */
function stormWindow(from: string, to: string | null): string {
  const a = TOMORROW_AT.exec(from);
  const b = to === null ? null : TOMORROW_AT.exec(to);
  if (a && b) return `between ${a[1]} and ${b[1]} tomorrow`;
  return `from ${from}${to ? ` until ${to}` : ''}`;
}

export const en: Strings = {
  locale: 'en-GB',
  htmlLang: 'en',
  namesLocale: 'en',
  /** Frequencies without a thousands separator: "9650", "13760", as in shortwave schedules. */
  khzGrouping: false,
  /** Language and weekday names are proper nouns: "English and French", "Monday and Wednesday". */
  lowerCaseNames: false,
  ownLanguage: 'E',
  compass: { N: 'N', S: 'S', E: 'E', W: 'W' },
  list: (items: readonly string[]) =>
    items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`,
  onDate: (date: string) => date,
  period: (from: string, to: string) => `${from} to ${to}`,
  tagline: 'Shortwave radio from around the world',
  pageTitle: 'Stations on air now',
  myLocation: 'My location',
  change: 'Change',
  changeLocation: 'Change location',
  listenNow: 'Listen now',
  listenLater: 'Listen later',
  listenLaterShort: 'Later',
  backToNow: 'Back to the current time',
  at: 'at',
  estimatedReception: 'Estimated reception',
  probability: (percent: number) => `Probability ${boundedPercent(percent)}%`,
  probabilityPercent: (percent: number) => `${boundedPercent(percent)}%`,
  probabilityCaption: 'probability',
  probabilityRange: (low: number, high: number) => `${Math.max(1, low)}–${Math.min(99, high)}%`,
  probabilityOf: (value: string) => `Probability ${value}`,
  until: 'Until',
  untilTomorrow: 'Until tomorrow at',
  untilMidnight: 'Until midnight',
  allDay: 'Around the clock',
  untilWeekday: (weekday: string, time: string) => `Until ${weekday} at ${time}`,
  switchesTo: (language: string, when: string) => `Switches to ${language} ${when}`,
  atTime: (time: string) => `at ${time}`,
  atMidnight: 'at midnight',
  atToday: (time: string) => `today at ${time}`,
  atTomorrow: (time: string) => `tomorrow at ${time}`,
  atWeekday: (weekday: string, time: string) => `on ${weekday} at ${time}`,
  moreStations: 'Show more stations',
  moreInfo: 'More information',
  lessInfo: 'Less information',
  allLanguages: 'All languages',
  inOwnLanguage: 'In English',
  searchPlaceholder: 'Country or station',
  searchLabel: 'Search by country, station or language',
  languageGroup: 'Language',
  localTime: 'Local time',
  pageTitleAt: (when: string) => `Stations on air ${when}`,
  countLikely: (n: number) =>
    n === 1 ? '1 shortwave station you can probably hear' : `${n} shortwave stations you can probably hear`,
  countAll: (n: number) => (n === 1 ? '1 shortwave station on air' : `${n} shortwave stations on air`),
  /**
   * The listings counted apart (certainty.ts): irregular, long unconfirmed or contradicted ones, which may
   * not be on air, and those whose transmitter location is unknown, which have no estimate. The
   * wording is the same for one and for several.
   */
  countUncertain: (n: number) => ` and ${n} that may not be on air or whose reception can’t be estimated`,
  sortedHint: 'ranked by estimated reception, best first',
  updating: 'updating…',
  showUnlikely: (n: number) =>
    n === 1 ? 'Also show 1 station unlikely to be heard' : `Also show ${n} stations unlikely to be heard`,
  hideUnlikely: 'Hide the stations unlikely to be heard',
  stormNotice: (storm: string, kp: string, to: string | null) =>
    `There is ${storm} under way (Kp index ${kp})${to ? `; it is forecast to last until ${to}` : ''}. Reception may be worse than estimated, especially on paths that pass near the poles.`,
  stormForecast: (storm: string, kp: string, to: string | null) =>
    `${cap(storm)} is forecast ${to ? `until ${to}` : 'for this time'} (predicted Kp index: up to ${kp}). Reception may be worse than estimated, especially on paths that pass near the poles.`,
  stormAhead: (storm: string, from: string, to: string | null, kp: string) =>
    `${cap(storm)} is forecast ${stormWindow(from, to)} (predicted Kp index: up to ${kp}). During those hours reception may be worse than estimated, especially on paths that pass near the poles.`,
  stormKind: [
    'a geomagnetic storm',
    'a minor geomagnetic storm',
    'a moderate geomagnetic storm',
    'a strong geomagnetic storm',
    'a severe geomagnetic storm',
    'an extreme geomagnetic storm',
  ],
  pointToday: (time: string) => time,
  pointMidnight: 'midnight',
  pointTomorrow,
  pointWeekday: (weekday: string, time: string) => `${weekday} at ${time}`,
  clearSearch: 'Clear search',
  copied: 'Frequency copied',
  khzSpoken: (khz: string) => `${khz} kilohertz`,
  copyHint: 'Tap the frequency to copy it',
  disclaimer: 'Reception is estimated and may vary with your antenna, your surroundings and propagation conditions.',
  loading: 'Calculating propagation…',
  loadingData: 'Loading stations…',
  noResults: 'No stations match these filters right now.',
  noResultsLater: 'No stations match these filters at that time.',
  tryAllLanguages: 'Try all languages.',
  dataError: 'We couldn’t load the list of stations. Check your connection and try again.',
  retry: 'Try again',
  alsoOn: (n: number) => (n === 1 ? '+1 frequency' : `+${n} frequencies`),
  irregular: 'Irregular schedule',
  unconfirmed: 'Unconfirmed',
  unconfirmedHelp: 'What does “Unconfirmed” mean?',
  locationUnknown: 'Transmitter location unknown',
  approximate: 'approx.',
  modeData: 'Data',

  search: {
    scopeLabel: 'Show',
    scopeNow: 'On air now',
    scopeAt: (when: string) => `On air ${when}`,
    scopeAll: 'All stations',
    title: 'All stations',
    count: (n: number) => (n === 1 ? '1 station found' : `${n} stations found`),
    countAll: (n: number) => (n === 1 ? '1 station' : `${n} stations in alphabetical order`),
    localTimes: 'all times local',
    searchAll: 'Search all stations',
    noResults: 'No stations found with that name, country or language.',
    upcoming: 'Upcoming broadcasts',
    noUpcoming: 'No broadcasts scheduled.',
    fullSchedule: 'Full schedule',
    broadcastDetails: 'Details of this broadcast',
    noDetails: 'No details for this broadcast.',
    probabilityTitle: (value: string, fair: string, varies: boolean) =>
      `Probability of ${fair.toLowerCase()} or better reception during this broadcast: ${value} of the days in the month${varies ? ', depending on the hour' : ''}, assuming the station is on air.`,
    nowUntil: (until: string) => `Now, ${until}`,
    nowAllDay: 'Now, around the clock',
    today: 'Today',
    tomorrow: 'Tomorrow',
    allDays: 'Every day',
    dayNames: ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    dayRange: (from: string, to: string) => `${from} to ${to}`,
    onlyDates: (dates: string) => `Only on ${dates}`,
    validFrom: (date: string) => `from ${date}`,
    validTo: (date: string) => `until ${date}`,
    qualityRange: (worst: string, best: string) => `${worst} to ${best.toLowerCase()}`,
    suspended: 'Out of service',
    suspendedHelp: 'What does “Out of service” mean?',
    inactive: 'Inactive according to EiBi',
    inactiveHelp: 'What does “Inactive according to EiBi” mean?',
    inactiveReason: (lastHeard: string | null) =>
      'EiBi, the schedule database we use, marks this broadcast as inactive: it considers it off air for now.' +
      (lastHeard ? ` Last confirmed reception: ${lastHeard}.` : ''),
    irregularHelp: 'What does “Irregular schedule” mean?',
    noLocationHelp: 'What does “Transmitter location unknown” mean?',
    lastReported: 'Last reported reception',
    lastFrequency: 'Last known frequency',
    transmitter: 'Transmitter',
    lastSchedule: (period: string) => `Last known schedule (${period})`,
    lastScheduleSource: (source: string) => `Source: ${source}.`,
    scheduleNote: (place: string) =>
      `All times are local to ${place}. For each row, the reception estimate is for the next scheduled broadcast. If reception varies during the broadcast, a range is shown.`,
    lastScheduleNote: (place: string) => `All times are local to ${place} on those dates.`,
  },

  quality: {
    excellent: 'Excellent',
    veryGood: 'Very good',
    good: 'Good',
    fair: 'Fair',
    weak: 'Weak',
    unlikely: 'Unlikely',
    unknown: 'Not estimated',
  },

  location: {
    title: 'Change location',
    searchLabel: 'Search for a city or town',
    searchPlaceholder: 'E.g. Bariloche, London, Tokyo…',
    searching: 'Searching…',
    noMatches: 'We couldn’t find that place. Try another name or pick a point on the map.',
    mapLabel: 'Or tap a point on the map',
    mapHint: 'Tap the map to pick a place. You can zoom with the + and − buttons.',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    backToMyLocation: 'Back to my location',
    useMyLocation: 'Use my location',
    locating: 'Finding your location…',
    approximate: (place: string) => `${place} (approx.)`,
    approximateNote:
      'For now this is an approximate location, based on your device’s time zone. To use your exact location, tap the button; your browser will ask for permission.',
    near: (place: string) => `Near ${place}`,
    geoDenied: 'We don’t have permission to use your location. You can search for it or pick it on the map.',
    geoUnavailable: 'Your browser couldn’t give us your location.',
    geoPrivacy: 'Your location is used only on this device and is never sent to any server.',
    enterCoordinates: 'Enter coordinates',
    latitude: 'Latitude',
    longitude: 'Longitude',
    latHint: 'Between −90 and 90 (south negative)',
    lonHint: 'Between −180 and 180 (west negative)',
    invalidLat: 'Latitude must be between −90 and 90.',
    invalidLon: 'Longitude must be between −180 and 180.',
    timeZone: 'Time zone',
    timeZoneNone: 'This point has no civil time zone (out at sea, for example). Choose one or use UTC.',
    useThisPlace: 'Use this place',
    selectedPoint: 'Selected point',
    cancel: 'Cancel',
    close: 'Close',
    custom: 'Custom location',
    atSea: 'At sea',
  },

  later: {
    title: 'Listen later',
    chooseTime: 'Choose a time',
    today: 'Today',
    tomorrow: 'Tomorrow',
    show: 'Show stations',
    showingFor: 'Showing stations for',
    timeHint: 'Local time at your location (24-hour clock).',
    hour: 'Hour',
    pickTime: 'Pick the time with buttons',
    minutes: 'Minutes',
  },

  details: {
    schedule: 'Today’s schedule',
    scheduleAll: 'This station’s schedule',
    nightNote: 'The shaded area is night.',
    hops: (n: number) => (n === 1 ? '1 hop' : `${n} hops`),
    scheduleNote: (place: string) => `Next 24 hours, local time in ${place}.`,
    scheduleTomorrow: 'tomorrow',
    scheduleNone: 'No more broadcasts of this programme in the next 24 hours.',
    languagesOn: (khz: string) => `Languages on ${khz} kHz`,
    languagesNote: (place: string) =>
      `Broadcast languages on this frequency over the next 24 hours. All times are local to ${place}.`,
    fromSite: (site: string) => `from ${site}`,
    alternatives: 'Frequencies of this programme',
    best: 'best reception',
    standby: 'Alternative frequencies',
    standbyNote:
      'If you can’t hear the programme on its usual frequencies, try these alternatives. The estimated reception assumes they are on air.',
    transmitter: 'Transmitter',
    transmitterIn: 'Transmits from',
    differentCountry: (station: string, country: string) =>
      `The flag shows the country of ${station}; the transmitter is in ${country}.`,
    distance: 'Distance',
    power: 'Power',
    powerUnknown: 'No data',
    powerAssumed: (kw: string) => `not stated (the calculation assumes ${kw} kW)`,
    powerRange: (lo: string, hi: string, kw: string) => `between ${lo} and ${hi} kW (the calculation assumes ${kw} kW)`,
    language: 'Language',
    target: 'Target area',
    mode: 'Reception mode',
    forecast: 'Forecast for the next 24 hours',
    forecastHint:
      'Taller bars indicate better predicted reception. Dark grey bars show the predicted reception if the station were broadcasting at that time.',
    forecastOn: 'On air',
    forecastWeak: 'On air, weak or unlikely signal',
    forecastOff: 'Off air',
    forecastOffTitle: 'off air',
    howEstimated: 'How is reception estimated?',
    howEstimatedText: [
      'We calculate how the signal travels from the transmitter to your location, bouncing off the ionosphere, the layer of the atmosphere that reflects shortwave. The calculation uses the VOACAP model, which takes into account the distance, the frequency, the time of day along the whole path, the Sun’s activity, absorption during the day, and natural and man-made radio noise.',
      'It is a statistical forecast (what happens on a typical day of the month), not a measurement. An outdoor antenna, a place free of electrical noise or a solar storm can change the result a lot.',
    ],
    technical: 'Technical data',
    snr: 'Estimated signal-to-noise ratio (median)',
    snrBelow: (floor: string) => `less than ${floor} dB in 5 kHz (the signal is far below the noise)`,
    snrValue: (snr: string, snrHz: string, lower: string, upper: string) =>
      `${snr} dB in 5 kHz (${snrHz} dB-Hz); deciles −${lower} / +${upper} dB`,
    reliability: 'Probability of reception',
    reliabilityValue: (percent: number, fair: string, threshold: string) => {
      const tenths = Math.round(percent / 10);
      const days =
        percent >= 95
          ? 'on almost every day of the month'
          : percent < 5
            ? 'on fewer than 1 day in 20'
            : `on about ${tenths} ${tenths === 1 ? 'day' : 'days'} out of 10 in the month`;
      return `According to the model, reception at this hour would be ${fair.toLowerCase()} or better ${days}, assuming the station is on air (${boundedPercent(percent)}%; “${fair}” threshold: ${threshold} dB in 5 kHz).`;
    },
    signal: 'Estimated received power',
    noise: (dbwHz: string) => `noise ${dbwHz} dBW/Hz`,
    field: 'Estimated field strength',
    muf: 'Maximum usable frequency (MUF)',
    mufValue: (mhz: string, percent: string) => `${mhz} MHz · frequency below the MUF on ${percent}% of days`,
    mode2: 'Propagation mode',
    takeoff: (deg: string) => `take-off angle ${deg}°`,
    path: 'Path',
    shortPath: 'short path',
    longPath: 'long path',
    azimuth: 'Bearing from the transmitter',
    antenna: 'Transmitter antenna (assumed)',
    antennaDirectional: (gain: string, azimuths: readonly string[], basis: string, towardYou: string) =>
      `Directional, ${gain} dBi, bearing ${azimuths.join('° or ')}° (${basis}); gain towards you ${towardYou} dBi`,
    azimuthDisputed: 'the sources disagree',
    azimuthFromSource: 'from the source',
    azimuthFromTarget: 'inferred from the target area',
    antennaOmni: (gain: string) => `Non-directional, ${gain} dBi`,
    solarFlux: (sfu: string) => ` (10.7 cm solar flux: ${sfu})`,
    sources: 'Data sources',
    lastHeard: 'Last confirmed reception',
    approxSite: 'Approximate location (only the country is known)',
    approxRadius: (km: string) => `Approximate location, up to ${km} off`,
    noSite: 'Unknown location',
    statusIrregular: 'Irregular schedule: it broadcasts only on some days or at some hours, so it may not be on air now.',
    statusUnconfirmed: (month: string) => `No confirmed reception since ${month}: it may have stopped broadcasting.`,
    statusRegistration:
      'The station is listed on many frequencies. It is not confirmed that it uses this frequency at the time shown.',
    statusReported: (why: string) => `${why} It may not be on air.`,
    statusConflict: (others: string) =>
      `The same transmitter, frequency and time are also listed for ${others}. A transmitter carries only one programme at a time, so only one of them can be on air.`,
    statusNoLocation: 'The transmitter’s location is unknown, so we can’t estimate reception.',
    statusStandby:
      'Alternative frequency: listed for this programme, but normally not used. The estimated reception is what it would be if it were on air.',
    sideband: (mode: 'USB' | 'LSB') =>
      `Transmits in ${mode === 'USB' ? 'upper' : 'lower'} sideband (${mode}): set your radio to SSB and choose ${mode}; in AM it sounds distorted.`,
    noEstimateLocation: 'Without the transmitter’s location, the signal’s path can’t be calculated.',
    noEstimateMode: 'Propagation could not be estimated for this transmission.',
    mapCaption: 'Approximate signal path (great circle)',
    receiver: 'You',
  },

  coverage: {
    button: 'Coverage map',
  },

  info: {
    button: 'Data sources and credits',
    title: 'Data sources and credits',
    about: 'About',
    season: 'Broadcast season',
    updated: 'Last updated',
    outdated: 'The data may be out of date.',
    sources: 'Sources',
    solar: 'Solar activity used in the calculation',
    solarAssumed: 'Assumed value (no recent data)',
    kpPredicted: 'forecast',
    seasonLine: (code: string, from: string, to: string) => `Season ${code}: ${from} to ${to}.`,
    solarFlux: (sfu: string) => ` (10.7 cm solar flux ≈ ${sfu})`,
    scheduleWarning:
      'Schedules may change without notice. If you hear something different from what is listed here, trust what you hear.',
    privacy:
      'Privacy: no accounts, tracking cookies or analytics. Your preferences are stored only on this device.',
    notices: 'Full licences and notices',
    codeLicense: 'Code licence (MIT)',
  },

  advanced: {
    title: 'Advanced options',
    includeOther: 'Also show unusual signals',
    includeOtherHint:
      'Digital radio (DRM), time signals, utility stations, pirates and other oddities. Most cannot be heard well on an ordinary portable radio.',
    noiseLabel: 'Electrical noise where you are',
    noise: { quiet: 'Countryside, very quiet', rural: 'Rural', residential: 'Residential area', city: 'City' },
    noiseHint:
      'Electrical noise (chargers, LED lights, motors) drowns out weak signals. In a typical neighbourhood, choose “Residential area”.',
    includeUnlikely: 'Include stations unlikely to be heard',
    includeUncertain: 'Also show uncertain stations',
    includeUncertainHint:
      'Stations with an irregular schedule, with no confirmed reception in the last two years, or whose transmitter location is unknown. They may not be on air, and if the transmitter’s location is unknown, reception cannot be estimated.',
  },

  categoryLabel: {
    broadcast: 'Radio',
    digital: 'Digital (DRM)',
    utility: 'Utility',
    time: 'Time signal',
    numbers: 'Numbers station',
    jammer: 'Jammer',
    pirate: 'Pirate',
  },

  band: 'SW',
  bandLong: 'Shortwave (SW)',
  meterBand: (m: number) => `${m} m band`,
};
