/**
 * Spanish (Argentina) interface strings. All user-facing text lives here so the interface can be
 * localized by adding a sibling file with the same keys (src/i18n/index.ts chooses one).
 */
/**
 * A probability in whole percent, never 0 or 100: the model cannot rule reception in or out.
 * "> 99" and "< 1" stand for the rounded extremes.
 */
export const boundedPercent = (percent: number): string => (percent >= 100 ? '> 99' : percent <= 0 ? '< 1' : String(percent));

export const es = {
  locale: 'es-AR',
  /** The page's lang attribute. */
  htmlLang: 'es-AR',
  /** Locale of the browser's country and language names (Intl.DisplayNames). */
  namesLocale: 'es-419',
  /** Frequencies with a thousands separator: "9.650", "13.760". */
  khzGrouping: true,
  /**
   * Language and weekday names are common nouns, written in lower case after the first one:
   * "Inglés y francés", "Lunes, miércoles y viernes".
   */
  lowerCaseNames: true,
  /** EiBi code of the broadcasts in the interface language: the filter `inOwnLanguage` lists them. */
  ownLanguage: 'S',
  /** Compass letters of coordinates: "45,00° S · 30,00° O". */
  compass: { N: 'N', S: 'S', E: 'E', W: 'O' },
  /**
   * "a, b y c". "y" becomes "e" before an /i/ sound: "francés e inglés", "árabe e hindi" (but
   * "y hielo").
   */
  list: (items: readonly string[]) => {
    if (items.length <= 1) return items[0] ?? '';
    const last = items[items.length - 1];
    return `${items.slice(0, -1).join(', ')} ${/^(i|hi(?!e))/i.test(last) ? 'e' : 'y'} ${last}`;
  },
  /** A date in a list of dates: "el 2 de enero". */
  onDate: (date: string) => `el ${date}`,
  /** A period of dates: "del 1 de mayo al 17 de julio de 2024". */
  period: (from: string, to: string) => `del ${from} al ${to}`,
  /** Shown under the logo in the information sheet. */
  tagline: 'Radios del mundo en onda corta',
  pageTitle: 'Emisoras disponibles ahora',
  myLocation: 'Mi ubicación',
  change: 'Cambiar',
  changeLocation: 'Cambiar ubicación',
  listenNow: 'Escuchar ahora',
  listenLater: 'Escuchar más tarde',
  listenLaterShort: 'Más tarde',
  backToNow: 'Volver al horario actual',
  at: 'a las',
  estimatedReception: 'Recepción estimada',
  /** Under the quality on a card: VOACAP's reliability (details.reliabilityValue says what it is). */
  probability: (percent: number) => `Probabilidad ${boundedPercent(percent)} %`,
  /** On a card: the probability as a number, followed by its caption ("99 % probabilidad"). */
  probabilityPercent: (percent: number) => `${boundedPercent(percent)} %`,
  probabilityCaption: 'probabilidad',
  /** Over a broadcast whose probability changes with the hour (ends kept within 1–99). */
  probabilityRange: (low: number, high: number) => `${Math.max(1, low)}–${Math.min(99, high)} %`,
  /** Under the quality of a broadcast in the search: "Probabilidad 30–62 %". */
  probabilityOf: (value: string) => `Probabilidad ${value}`,
  until: 'Hasta las',
  untilTomorrow: 'Hasta mañana a las',
  untilMidnight: 'Hasta la medianoche',
  allDay: 'Las 24 horas',
  untilWeekday: (weekday: string, time: string) => `Hasta el ${weekday} a las ${time}`,
  /** The station continues on the same frequency in another language: "Cambia a castellano a las 22:30". */
  switchesTo: (language: string, when: string) => `Cambia a ${language} ${when}`,
  atTime: (time: string) => `a las ${time}`,
  atMidnight: 'a la medianoche',
  atToday: (time: string) => `hoy a las ${time}`,
  atTomorrow: (time: string) => `mañana a las ${time}`,
  atWeekday: (weekday: string, time: string) => `el ${weekday} a las ${time}`,
  moreStations: 'Ver más emisoras',
  moreInfo: 'Más información',
  lessInfo: 'Menos información',
  allLanguages: 'Todos los idiomas',
  inOwnLanguage: 'En castellano',
  searchPlaceholder: 'País o emisora',
  searchLabel: 'Buscar por país, emisora o idioma',
  languageGroup: 'Idioma',
  localTime: 'Hora local',
  pageTitleAt: (when: string) => `Emisoras disponibles ${when}`,
  countLikely: (n: number) =>
    n === 1
      ? '1 emisora de onda corta que probablemente puedas escuchar'
      : `${n} emisoras de onda corta que probablemente puedas escuchar`,
  countAll: (n: number) => (n === 1 ? '1 emisora de onda corta en el aire' : `${n} emisoras de onda corta en el aire`),
  /** Appended to the count when uncertain listings are shown (Opciones avanzadas). */
  countUncertain: (n: number) => (n === 1 ? ' y 1 incierta' : ` y ${n} inciertas`),
  sortedHint: 'ordenadas de mejor a peor recepción estimada',
  updating: 'actualizando…',
  showUnlikely: (n: number) =>
    n === 1 ? 'Mostrar también 1 emisora con recepción improbable' : `Mostrar también ${n} emisoras con recepción improbable`,
  hideUnlikely: 'Ocultar las de recepción improbable',
  // Geomagnetic storms: measured or estimated now, forecast now, forecast within 24 hours.
  // `storm` is "tormenta geomagnética leve", "… moderada", etc. (see stormKind).
  stormNotice: (storm: string, kp: string, to: string | null) =>
    `Hay una ${storm} en curso (índice Kp ${kp})${to ? `; se pronostica que siga hasta ${to}` : ''}. La recepción puede ser peor que lo estimado, sobre todo en trayectos que pasan cerca de los polos.`,
  stormForecast: (storm: string, kp: string, to: string | null) =>
    `Se pronostica una ${storm} ${to ? `hasta ${to}` : 'para esta hora'} (índice Kp previsto: hasta ${kp}). La recepción puede ser peor que lo estimado, sobre todo en trayectos que pasan cerca de los polos.`,
  stormAhead: (storm: string, from: string, to: string | null, kp: string) =>
    `Se pronostica una ${storm} desde ${from}${to ? ` hasta ${to}` : ''} (índice Kp previsto: hasta ${kp}). En esas horas la recepción puede ser peor que lo estimado, sobre todo en trayectos que pasan cerca de los polos.`,
  /** By NOAA scale level G1…G5 (index 1…5); index 0 (below a storm) has no qualifier. */
  stormKind: [
    'tormenta geomagnética',
    'tormenta geomagnética leve',
    'tormenta geomagnética moderada',
    'tormenta geomagnética fuerte',
    'tormenta geomagnética severa',
    'tormenta geomagnética extrema',
  ],
  // A point in time after "desde"/"hasta": "las 19:00", "la medianoche", "mañana a las 07:00".
  pointToday: (time: string) => `las ${time}`,
  pointMidnight: 'la medianoche',
  pointTomorrow: (time: string) => `mañana a las ${time}`,
  pointWeekday: (weekday: string, time: string) => `el ${weekday} a las ${time}`,
  clearSearch: 'Borrar búsqueda',
  copied: 'Frecuencia copiada',
  /** A frequency read aloud by a screen reader. */
  khzSpoken: (khz: string) => `${khz} kilohercios`,
  copyHint: 'Tocá la frecuencia para copiarla',
  disclaimer:
    'La recepción es estimada y puede variar según la antena, el entorno y las condiciones de propagación.',
  loading: 'Calculando la propagación…',
  loadingData: 'Cargando emisoras…',
  noResults: 'No encontramos emisoras con esos filtros en este momento.',
  noResultsLater: 'No encontramos emisoras con esos filtros para esa hora.',
  tryAllLanguages: 'Probá con todos los idiomas.',
  dataError: 'No pudimos cargar la lista de emisoras. Revisá tu conexión y volvé a intentar.',
  retry: 'Reintentar',
  /** Compact hint on a card: how many other frequencies carry the same programme. */
  alsoOn: (n: number) => (n === 1 ? '+1 frecuencia' : `+${n} frecuencias`),
  irregular: 'Horario irregular',
  unconfirmed: 'Sin confirmar',
  unconfirmedHelp: '¿Qué significa «Sin confirmar»?',
  locationUnknown: 'Transmisor sin ubicar',
  approximate: 'aprox.',
  /** Reception mode of data transmissions (other modes are shown as they are: AM, USB, DRM…). */
  modeData: 'Datos',

  // Search of all stations ("Todas las emisoras"), whatever the time and the predicted reception.
  search: {
    scopeLabel: 'Mostrar',
    scopeNow: 'Disponibles ahora',
    scopeAt: (when: string) => `Disponibles ${when}`,
    scopeAll: 'Todas las emisoras',
    title: 'Todas las emisoras',
    count: (n: number) => (n === 1 ? '1 emisora encontrada' : `${n} emisoras encontradas`),
    /** With nothing searched: every station, A to Z. */
    countAll: (n: number) => (n === 1 ? '1 emisora' : `${n} emisoras en orden alfabético`),
    localTimes: 'horarios en tu hora local',
    searchAll: 'Buscar en todas las emisoras',
    noResults: 'No encontramos emisoras con ese nombre, país o idioma.',
    upcoming: 'Próximas emisiones',
    noUpcoming: 'No tiene emisiones previstas.',
    fullSchedule: 'Programación completa',
    broadcastDetails: 'Detalles de esta emisión',
    noDetails: 'No hay detalles para esta emisión.',
    /** What a broadcast's probability is: "62 %", or "30–62 %" when it changes with the hour. */
    probabilityTitle: (value: string, fair: string, varies: boolean) =>
      `Probabilidad de recepción ${fair.toLowerCase()} o mejor durante esta emisión: ${value} de los días del mes${varies ? ', según la hora' : ''}, si la emisora está al aire.`,
    nowUntil: (until: string) => `Ahora, ${until}`,
    nowAllDay: 'Ahora, las 24\u00a0horas',
    today: 'Hoy',
    tomorrow: 'Mañana',
    allDays: 'Todos los días',
    /** Weekdays as a row's days ("Lunes a viernes", "Sábados y domingos"); index 1 = Monday … 7 = Sunday. */
    dayNames: ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábados', 'Domingos'],
    dayRange: (from: string, to: string) => `${from} a ${to.toLocaleLowerCase('es')}`,
    onlyDates: (dates: string) => `Solo ${dates}`,
    validFrom: (date: string) => `desde el ${date}`,
    validTo: (date: string) => `hasta el ${date}`,
    /** A range of estimates over one broadcast: "Débil a buena". */
    qualityRange: (worst: string, best: string) => `${worst} a ${best.toLocaleLowerCase('es')}`,
    suspended: 'Fuera de servicio',
    suspendedHelp: '¿Qué significa «Fuera de servicio»?',
    inactive: 'Inactiva según EiBi',
    inactiveHelp: '¿Qué significa «Inactiva según EiBi»?',
    inactiveReason: (lastHeard: string | null) =>
      'EiBi, la base de datos de horarios que usamos, marca esta emisión como inactiva: considera que no está al aire por ahora.' +
      (lastHeard ? ` Última escucha confirmada: ${lastHeard}.` : ''),
    irregularHelp: '¿Qué significa «Horario irregular»?',
    noLocationHelp: '¿Qué significa «Transmisor sin ubicar»?',
    lastReported: 'Última escucha informada',
    lastFrequency: 'Última frecuencia conocida',
    transmitter: 'Transmisor',
    lastSchedule: (period: string) => `Último horario conocido (${period})`,
    lastScheduleSource: (source: string) => `Fuente: ${source}.`,
    scheduleNote: (place: string) =>
      `En hora local de ${place}. La recepción estimada es la de la próxima emisión de cada horario; si cambia durante la emisión, se indica el rango.`,
    lastScheduleNote: (place: string) => `En hora local de ${place} en esas fechas.`,
  },

  quality: {
    excellent: 'Excelente',
    veryGood: 'Muy buena',
    good: 'Buena',
    fair: 'Regular',
    weak: 'Débil',
    unlikely: 'Improbable',
    unknown: 'Sin estimar',
  },

  // Location dialog
  location: {
    title: 'Cambiar ubicación',
    searchLabel: 'Buscar una ciudad o pueblo',
    searchPlaceholder: 'Ej.: Bariloche, Ushuaia, Madrid…',
    searching: 'Buscando…',
    noMatches: 'No encontramos ese lugar. Probá con otro nombre o elegí un punto en el mapa.',
    mapLabel: 'O tocá un punto en el mapa',
    mapHint: 'Tocá el mapa para elegir un lugar. Podés acercar con los botones + y −.',
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    backToMyLocation: 'Volver a mi ubicación',
    /** The same button while the location is still the fallback or the time zone's place. */
    useMyLocation: 'Usar mi ubicación',
    locating: 'Buscando tu ubicación…',
    /** A place guessed from the device's time zone (the header shows it this way). */
    approximate: (place: string) => `${place} (aprox.)`,
    approximateNote:
      'Por ahora es una ubicación aproximada, según la zona horaria de tu dispositivo. Para usar la exacta, tocá el botón: el navegador te va a pedir permiso.',
    /** The device's position when the nearest place is more than 15 km away. */
    near: (place: string) => `Cerca de ${place}`,
    geoDenied: 'No tenemos permiso para usar tu ubicación. Podés buscarla o elegirla en el mapa.',
    geoUnavailable: 'Tu navegador no pudo darnos la ubicación.',
    geoPrivacy: 'Tu ubicación se usa solo en este dispositivo y no se envía a ningún servidor.',
    enterCoordinates: 'Introducir coordenadas',
    latitude: 'Latitud',
    longitude: 'Longitud',
    latHint: 'Entre −90 y 90 (sur negativo)',
    lonHint: 'Entre −180 y 180 (oeste negativo)',
    invalidLat: 'La latitud debe estar entre −90 y 90.',
    invalidLon: 'La longitud debe estar entre −180 y 180.',
    timeZone: 'Zona horaria',
    timeZoneNone:
      'Este punto no tiene una zona horaria civil (por ejemplo, en alta mar). Elegí una o usá UTC.',
    useThisPlace: 'Usar este lugar',
    selectedPoint: 'Punto elegido',
    cancel: 'Cancelar',
    close: 'Cerrar',
    custom: 'Ubicación personalizada',
    atSea: 'En el mar',
  },

  // "Escuchar más tarde"
  later: {
    title: 'Escuchar más tarde',
    chooseTime: 'Elegí una hora',
    today: 'Hoy',
    tomorrow: 'Mañana',
    show: 'Ver emisoras',
    showingFor: 'Mostrando emisoras para',
    timeHint: 'Hora local de tu ubicación (formato 24 horas).',
    hour: 'Hora',
    pickTime: 'Elegir la hora con botones',
    minutes: 'Minutos',
  },

  // Station details
  details: {
    schedule: 'Horario de hoy',
    scheduleAll: 'Horarios de esta emisora',
    nightNote: 'La zona sombreada es de noche.',
    hops: (n: number) => (n === 1 ? '1 salto' : `${n} saltos`),
    scheduleNote: (place: string) => `Próximas 24 horas, en hora local de ${place}.`,
    scheduleTomorrow: 'mañana',
    scheduleNone: 'No hay más emisiones de este programa en las próximas 24 horas.',
    languagesOn: (khz: string) => `Idiomas en ${khz} kHz`,
    languagesNote: (place: string) =>
      `Qué idioma transmite la emisora en esta frecuencia en las próximas 24 horas, en hora local de ${place}.`,
    fromSite: (site: string) => `desde ${site}`,
    alternatives: 'Frecuencias de este programa',
    best: 'mejor recepción',
    standby: 'Frecuencias alternativas',
    standbyNote:
      'Si no escuchás el programa en las frecuencias habituales, probá estas alternativas. La recepción estimada supone que están al aire.',
    transmitter: 'Transmisor',
    transmitterIn: 'Transmite desde',
    differentCountry: (station: string, country: string) =>
      `La bandera corresponde al país de ${station}; la señal sale de un transmisor ubicado en ${country}.`,
    distance: 'Distancia',
    power: 'Potencia',
    powerUnknown: 'Sin datos',
    powerAssumed: (kw: string) => `no informada (el cálculo supone ${kw} kW)`,
    powerRange: (lo: string, hi: string, kw: string) => `entre ${lo} y ${hi} kW (el cálculo supone ${kw} kW)`,
    language: 'Idioma',
    target: 'Dirigida a',
    mode: 'Modo de recepción',
    forecast: 'Pronóstico para las próximas 24 horas',
    forecastHint: 'Cuanto más alta la barra, mejor se escucharía en esa hora. En las horas en gris oscuro, la altura indica cómo se escucharía si transmitiera.',
    forecastOn: 'Al aire',
    forecastWeak: 'Al aire, señal débil o improbable',
    forecastOff: 'Fuera del aire',
    forecastOffTitle: 'fuera del aire',
    howEstimated: '¿Cómo se estima la recepción?',
    howEstimatedText: [
      'Calculamos cómo viaja la señal desde el transmisor hasta tu ubicación rebotando en la ionosfera, la capa de la atmósfera que refleja la onda corta. El cálculo usa el modelo VOACAP, que tiene en cuenta la distancia, la frecuencia, la hora del día en todo el trayecto, la actividad del Sol, la absorción durante el día y el ruido radioeléctrico natural y de las ciudades.',
      'Es un pronóstico estadístico (lo que pasa en un día típico del mes), no una medición. Una antena externa, un lugar sin ruido eléctrico o una tormenta solar pueden cambiar mucho el resultado.',
    ],
    technical: 'Datos técnicos',
    snr: 'Relación señal/ruido estimada (mediana)',
    snrBelow: (floor: string) => `menos de ${floor} dB en 5 kHz (la señal queda muy por debajo del ruido)`,
    snrValue: (snr: string, snrHz: string, lower: string, upper: string) =>
      `${snr} dB en 5 kHz (${snrHz} dB-Hz); deciles −${lower} / +${upper} dB`,
    reliability: 'Probabilidad de recepción',
    /** VOACAP's reliability: the share of days of the month (percent, rounded) on which the SNR reaches "fair". */
    reliabilityValue: (percent: number, fair: string, threshold: string) =>
      `Según el modelo, a esta hora la recepción sería ${fair.toLowerCase()} o mejor ${
        percent >= 95
          ? 'casi todos los días del mes'
          : percent < 5
            ? 'menos de 1 de cada 20 días del mes'
            : `aproximadamente ${Math.round(percent / 10)} de cada 10 días del mes`
      }, suponiendo que la emisora esté transmitiendo (${boundedPercent(percent)} %; umbral “${fair}”: ${threshold} dB en 5 kHz).`,
    signal: 'Potencia recibida estimada',
    noise: (dbwHz: string) => `ruido ${dbwHz} dBW/Hz`,
    field: 'Intensidad de campo estimada',
    muf: 'Frecuencia máxima utilizable (MUF)',
    mufValue: (mhz: string, percent: string) => `${mhz} MHz · frecuencia por debajo de la MUF el ${percent} % de los días`,
    mode2: 'Modo de propagación',
    takeoff: (deg: string) => `ángulo de salida ${deg}°`,
    path: 'Trayecto',
    shortPath: 'camino corto',
    longPath: 'camino largo',
    azimuth: 'Rumbo desde el transmisor',
    antenna: 'Antena del transmisor (supuesta)',
    antennaDirectional: (gain: string, azimuths: readonly string[], basis: string, towardYou: string) =>
      `Direccional, ${gain} dBi, rumbo ${azimuths.join('° o ')}° (${basis}); ganancia hacia vos ${towardYou} dBi`,
    azimuthDisputed: 'las fuentes no coinciden',
    azimuthFromSource: 'dato de la fuente',
    azimuthFromTarget: 'deducido de la zona de destino',
    antennaOmni: (gain: string) => `No direccional, ${gain} dBi`,
    solarFlux: (sfu: string) => ` (flujo solar 10,7 cm: ${sfu})`,
    sources: 'Fuente de los datos',
    lastHeard: 'Última escucha confirmada',
    approxSite: 'Ubicación aproximada (solo se conoce el país)',
    approxRadius: (km: string) => `Ubicación aproximada, hasta ${km} de error`,
    noSite: 'Ubicación desconocida',
    statusIrregular: 'Horario irregular: transmite solo algunos días u horas, así que puede no estar al aire ahora.',
    statusUnconfirmed: (month: string) =>
      `No hay escuchas confirmadas desde ${month}: puede haber dejado de transmitir.`,
    statusRegistration: 'La emisora figura en muchas frecuencias. No está confirmado que use esta frecuencia en el horario indicado.',
    statusReported: (why: string) => `${why} Puede no estar al aire.`,
    statusConflict: (others: string) =>
      `En el mismo transmisor, frecuencia y horario figura también ${others}. Un transmisor emite un solo programa a la vez, así que solo uno de los dos puede estar al aire.`,
    statusNoLocation: 'No se conoce la ubicación del transmisor, así que no podemos estimar la recepción.',
    statusStandby:
      'Frecuencia alternativa: figura para este programa, pero normalmente no se usa. La recepción estimada es la que tendría si estuviera al aire.',
    sideband: (mode: 'USB' | 'LSB') =>
      `Transmite en banda lateral ${mode === 'USB' ? 'superior' : 'inferior'} (${mode}): poné la radio en modo SSB y elegí ${mode}; en AM se escucha distorsionada.`,
    noEstimateLocation: 'Sin la ubicación del transmisor no se puede calcular el trayecto de la señal.',
    noEstimateMode: 'No se pudo estimar la propagación para esta transmisión.',
    mapCaption: 'Trayecto aproximado de la señal (círculo máximo)',
    receiver: 'Vos',
  },

  coverage: {
    button: 'Mapa de cobertura',
  },

  info: {
    button: 'Fuentes de datos y créditos',
    title: 'Fuentes de datos y créditos',
    about: 'Acerca de',
    season: 'Temporada de emisiones',
    updated: 'Última actualización',
    outdated: 'Los datos podrían estar desactualizados.',
    sources: 'Fuentes',
    solar: 'Actividad solar usada en el cálculo',
    solarAssumed: 'Valor supuesto (sin datos recientes)',
    kpPredicted: 'previsto',
    seasonLine: (code: string, from: string, to: string) => `Temporada ${code}: del ${from} al ${to}.`,
    solarFlux: (sfu: string) => ` (flujo solar de 10,7 cm ≈ ${sfu})`,
    scheduleWarning:
      'Los horarios pueden cambiar sin aviso. Si escuchás algo distinto de lo que figura acá, confiá en lo que escuchás.',
    privacy:
      'Privacidad: no usamos cuentas, cookies de seguimiento ni analíticas. Tus preferencias se guardan solo en este dispositivo.',
    notices: 'Licencias y avisos completos (en inglés)',
    codeLicense: 'Licencia del código (MIT)',
  },

  advanced: {
    title: 'Opciones avanzadas',
    includeOther: 'Mostrar también señales poco habituales',
    includeOtherHint:
      'Radios digitales (DRM), señales horarias, estaciones de servicio, piratas y otras rarezas. La mayoría no se escucha bien en una radio portátil común.',
    noiseLabel: 'Ruido eléctrico en tu zona',
    noise: { quiet: 'Campo, muy tranquilo', rural: 'Rural', residential: 'Barrio residencial', city: 'Ciudad' },
    noiseHint:
      'El ruido eléctrico (cargadores, LED, motores) tapa las señales débiles. En un barrio típico se usa “Barrio residencial”.',
    includeUnlikely: 'Incluir emisoras con recepción improbable',
    includeUncertain: 'Mostrar también emisoras inciertas',
    includeUncertainHint:
      'Emisoras de horario irregular, sin escuchas confirmadas en los últimos dos años o con transmisor de ubicación desconocida. Pueden no estar al aire y, si no se sabe dónde está el transmisor, no se puede estimar la recepción.',
  },

  categoryLabel: {
    broadcast: 'Radio',
    digital: 'Digital (DRM)',
    utility: 'Servicio',
    time: 'Señal horaria',
    numbers: 'Estación de números',
    jammer: 'Interferencia',
    pirate: 'Pirata',
  },

  /** Band label as printed on most portable receivers. */
  band: 'SW',
  bandLong: 'Onda corta (SW)',
  meterBand: (m: number) => `banda de ${m} metros`,
} as const;

/** The same shape with any text: the type every language's strings must have. */
export type Widen<T> = T extends string
  ? string
  : T extends boolean
    ? boolean
    : T extends (...args: infer A) => infer R
      ? (...args: A) => Widen<R>
      : T extends readonly (infer U)[]
        ? readonly Widen<U>[]
        : { readonly [K in keyof T]: Widen<T[K]> };

export type Strings = Widen<typeof es>;
