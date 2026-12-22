/**
 * The evidence for each fact in transmitter-facts.ts, under the same id: its sources, each power
 * value they give and what kind of power it is, and the reasoning that leads from them to the
 * values the model uses (and their uncertainty).
 *
 * Only the tests, scripts and docs import this file, so its text stays out of the app bundle
 * (tests/transmitter-facts.test.ts checks that, and that every fact has its evidence and agrees
 * with it). docs/DATA.md, "Facts about individual transmitters", summarises it, with the facts
 * considered and not used.
 *
 * Only single facts are taken from each source, with a short quotation; no register or database
 * is copied. Finnish licence data is from Traficom's open data, licensed CC BY 4.0
 * (THIRD_PARTY_NOTICES.md).
 */

export type FactSourceKind = 'regulator' | 'operator' | 'third-party' | 'measurement';

export interface FactSource {
  /**
   * regulator: a licensing authority's register or decision; operator: the broadcaster or the
   * station's own staff (also when quoted by others); third-party: listeners, trade press,
   * encyclopaedias; measurement: field strengths measured by monitoring stations.
   */
  kind: FactSourceKind;
  /** Publisher and title. */
  title: string;
  url: string;
  /** When the source was published or dated (ISO date; year-month or year when that is all it gives). */
  date: string;
  /** What the source says that the fact rests on. Text in quotation marks is quoted. */
  says: string;
}

/**
 * operating: the power the transmitter is said to run at; nominal: the rating of the transmitter;
 * authorised-maximum: the most a licence or plan allows (the station may use less).
 */
export type PowerKind = 'operating' | 'nominal' | 'authorised-maximum';

export interface PowerValue {
  kw: number;
  kind: PowerKind;
  /** Index in `sources`. */
  source: number;
  note?: string;
}

export interface FactEvidence {
  /** The id of the fact in transmitter-facts.ts. */
  id: string;
  /**
   * Each power value the sources give, and why the model uses the value and uncertainty it does
   * (or, for a fact that sets only a power class, why the values establish that class and no more).
   */
  power?: { values: readonly PowerValue[]; reasoning: string };
  /** Why the antenna is modelled as it is. */
  antenna?: { reasoning: string };
  sources: readonly FactSource[];
  /** When the sources were read (ISO date). */
  checked: string;
}

const CHECKED = '2026-12-22';

const TRAFICOM: Omit<FactSource, 'says'> = {
  kind: 'regulator',
  title: 'Traficom (Finnish Transport and Communications Agency), open data: radio stations (Radioasematiedot), CC BY 4.0',
  url: 'https://opendata.traficom.fi/api/v13/Radioasematiedot',
  date: '2026-12-22',
};

const RNA_EBC_2024: FactSource = {
  kind: 'operator',
  title:
    'Agência Brasil (EBC) via Jornal do Brasil, "Parque de transmissões criado há 50 anos democratiza a comunicação"',
  url: 'https://www.jb.com.br/ciencia-e-tecnologia/2024/03/1049075-parque-de-transmissoes-criado-ha-50-anos-democratiza-a-comunicacao.html',
  date: '2024-03-11',
  says:
    'Adriano Goetz, technical director of the Rodeador park: "a gente consegue manter hoje os dois transmissores para a ' +
    'Amazônia com 100 kW", of the "seis transmissores de 250 quilowatts (KW) comprados"; the park "opera com dois ' +
    'transmissores e sete antenas inteiras"; shortwave antennas on towers of up to 147 m.',
};

const RNA_EBC_2025: FactSource = {
  kind: 'operator',
  title: 'SWLing Post, "Problems and temporary changes at the shortwave transmitter park near Brasília" (quoting EBC)',
  url: 'https://swling.com/blog/2025/11/problems-and-temporary-changes-at-the-shortwave-transmitter-park-near-brasilia',
  date: '2025-11-09',
  says:
    'Manoel Caetano, radio engineering manager of EBC: "6180 kHz has been switched to the 11780 kHz 312° antenna because ' +
    'of the COP30 event", 6180 normally using its 239° antenna; update of 13 Nov 2025: "11780khz is operating with 50,000 ' +
    'watts transmitter power output instead of it\'s usual 100,000 Watts" (still 50 kW on 11 Dec 2025, after a faulty tube).',
};

const RNA_WALKER_2026: FactSource = {
  kind: 'third-party',
  title: 'SWLing Post, "Update: Rádio Nacional da Amazônia\'s shortwave service" (Paul Walker)',
  url: 'https://swling.com/blog/2026/09/update-radio-nacional-da-amzonias-shortwave-service/',
  date: '2026-09-26',
  says:
    'Lists 6180 kHz at 100 kW, azimuth 344°, and 11780 kHz at 100 kW, 312°, without naming a source; says 6180 has "a ' +
    'much more northerly beam".',
};

const VOZ_MISSIONARIA_2020: FactSource = {
  kind: 'operator',
  title: 'dxing.info, "Radio Voz Missionária" (interview with Luiz Carlos Machado, station coordinator)',
  url: 'https://www.dxing.info/profiles/Voz_Missionaria.pdf',
  date: '2020-02-24',
  says:
    '"The radio station transmits 24 Hs with 10 Kilos and at night the power is reduced to 5 kilos"; three transmitters ' +
    'for 25, 31 and 49 m; half-wave dipoles, one for each band.',
};

const RTI_2013: FactSource = {
  kind: 'third-party',
  title: 'Radio World, "Taiwan Modernizes SW Broadcasts With Ampegon" (the supplier and RTI\'s engineering director)',
  url: 'https://www.radioworld.com/?p=44820',
  date: '2013-08-07',
  says:
    'Ampegon supplies RTI with "10 300 kW DRM shortwave transmitters and 12 rigid dipole broadcast antennas": "At the ' +
    'site near Taipei, four transmitters and two antennas will be installed", "the second will require six transmitters ' +
    'and 10 antennas".',
};

const BIBLE_VOICE_2026: Omit<FactSource, 'says'> = {
  kind: 'operator',
  title: 'Bible Voice Broadcasting, "Program Schedule Winter 2026-2027" (revised)',
  url: 'https://www.hagcm.org/_files/ugd/22d1db_7c995d70d0a744c4816791791016444a.pdf',
  date: '2026-12-03',
};

const TRAFICOM_POWER = 'licensed power (Traficom: "maximum radiated power (ERP) (antenna power, not transmitter power)")';

export const TRANSMITTER_EVIDENCE: readonly FactEvidence[] = [
  // --- Regulators and operators --------------------------------------------------------------
  {
    id: 'hcjb-pichincha-6050',
    power: {
      values: [{ kw: 1, kind: 'operating', source: 2 }],
      reasoning:
        'HCJB itself calls 6050 kHz its regional frequency, a daily service in Kichwa for Ecuador (sources 0 and 1), so ' +
        'the 100 kW international assumption does not apply. The 1 kW figure is secondary (source 2), hence estimated: ' +
        '±5 dB covers 0.3–3 kW, and the 5 kW transmitter it is said to have replaced lies within 1.4σ.',
    },
    antenna: {
      reasoning:
        'A regional service radiates upwards over the country rather than in a beam. The "double dipole" aimed at Ecuador ' +
        'that secondary sources mention is not documented (no dimensions, height or orientation), so no pattern is assumed: ' +
        'the generic non-directional antenna.',
    },
    sources: [
      {
        kind: 'operator',
        title: 'HCJB, "Rendición de cuentas 2024" (narrative version)',
        url: 'https://hcjb.org/wp-content/uploads/2025/07/Rendicion-de-cuentas-2024-Version-Narrativa.pdf',
        date: '2025-07',
        says: 'Lists "Onda Corta: 6050 KHz" and Kichwa programmes broadcast "diariamente en Onda Corta 6050 KHz".',
      },
      {
        kind: 'operator',
        title: 'Reach Beyond, "Legendary broadcaster in Ecuador now quiet on AM dial"',
        url: 'https://reachbeyond.org/content/news/read/legendary-broadcaster-in-ecuador-now-quiet-on-am-dial',
        date: '2017-01-16',
        says: 'HCJB "continues transmitting in association with Vozandes Media via the regional shortwave frequency, 6050 kHz".',
      },
      {
        kind: 'third-party',
        title: 'Wikipedia, "HCJB"',
        url: 'https://en.wikipedia.org/wiki/HCJB',
        date: '2026-12-22',
        says: 'A 1 kW solid-state transmitter on 6050 kHz since 2017, replacing a 5 kW one, feeding a dipole antenna aimed at Ecuador.',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'rna-brasilia-11780',
    power: {
      values: [
        { kw: 100, kind: 'operating', source: 0 },
        { kw: 50, kind: 'operating', source: 1, note: 'Nov–Dec 2025, while a tube was replaced' },
        { kw: 250, kind: 'nominal', source: 0 },
      ],
      reasoning:
        'EBC\'s technical director gives 100 kW for both Amazon transmitters; 250 kW is only their rating as bought. ' +
        '±2 dB allows for episodes such as the reduction to 50 kW in late 2025 (−3 dB).',
    },
    antenna: {
      reasoning:
        'Curtain arrays (source 0); 312° from EBC\'s radio engineering manager (source 1), repeated in 2026 (source 2). ' +
        'No dimensions are published, so the generic curtain model is used.',
    },
    sources: [RNA_EBC_2024, RNA_EBC_2025, RNA_WALKER_2026],
    checked: CHECKED,
  },
  {
    id: 'rna-brasilia-6180',
    power: {
      values: [
        { kw: 100, kind: 'operating', source: 0 },
        { kw: 250, kind: 'nominal', source: 0 },
      ],
      reasoning: 'As for 11780 kHz: 100 kW in use, 250 kW rating; ±2 dB for reduced-power episodes.',
    },
    antenna: {
      reasoning:
        'Curtain arrays (source 0). The azimuth is disputed: EBC\'s engineer said in November 2025 that 6180 normally ' +
        'uses its 239° antenna (and was moved to the 312° one for COP30 that month); a listener\'s list of September 2026 ' +
        'gives 344°. Nothing more recent from EBC settles it, so both are kept as equally likely: the gain towards a ' +
        'listener is their average (in power) and the difference between them its uncertainty. 312° is left out, as EBC ' +
        'described it as temporary.',
    },
    sources: [RNA_EBC_2024, RNA_EBC_2025, RNA_WALKER_2026],
    checked: CHECKED,
  },
  {
    id: 'voz-missionaria-11750',
    power: {
      values: [
        { kw: 10, kind: 'operating', source: 0, note: 'by day' },
        { kw: 5, kind: 'operating', source: 0, note: 'at night' },
      ],
      reasoning:
        'The coordinator gives 10 kW by day and 5 kW at night. The model does not follow the time of day, so it uses the ' +
        'middle of the two in dB (7 kW); ±2 dB covers both and the age of the statement (2020).',
    },
    antenna: {
      reasoning:
        'The register gives a half-wave dipole 12.76 m long with its line 10.21 m above ground, azimuth of maximum ' +
        'radiation 20°, 7.2 dBi. At 11.75 MHz (wavelength 25.5 m) that is a dipole 0.40 wavelength high, BS.705 ' +
        'CH1/1/0.4, whose pattern is calculated; a dipole radiates equally towards 20° and 200°.',
    },
    sources: [
      VOZ_MISSIONARIA_2020,
      {
        kind: 'regulator',
        title: 'Ministério das Comunicações (Brazil), open data: broadcasting stations (rep_srd_estacao), extract of 2026-08-28',
        url: 'https://www.gov.br/mcom/pt-br/acesso-a-informacao/dados-abertos',
        date: '2026-08-28',
        says:
          'Station 323740189, 11750 kHz: dipole length 12.76 m, height of the lower line 10.21 m, azimuth of maximum ' +
          'radiation 20°, gain 7.20 dBi (the same antenna in the licensed record and in the record for the Camboriú site).',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'voz-missionaria-5940',
    power: {
      values: [
        { kw: 10, kind: 'operating', source: 0, note: 'by day' },
        { kw: 5, kind: 'operating', source: 0, note: 'at night' },
      ],
      reasoning: 'As for 11750 kHz: 10 kW by day, 5 kW at night; the middle in dB, ±2 dB.',
    },
    antenna: {
      reasoning:
        'A half-wave dipole (source 0), but the register has no record of it, so its height and orientation are unknown: ' +
        'the generic non-directional antenna. (EiBi\'s target, Brazil, gives the same.)',
    },
    sources: [VOZ_MISSIONARIA_2020],
    checked: CHECKED,
  },
  {
    id: 'hjdh-puerto-lleras',
    power: {
      values: [{ kw: 5, kind: 'authorised-maximum', source: 0 }],
      reasoning:
        'The plan authorises 5 kW on both frequencies (call sign HJDH); it says the power shown "corresponde al nivel ' +
        'autorizado". Whether the station uses all of it is not documented: ±4 dB reaches about 2 kW at one σ. The plan ' +
        'requires directional antennas for this class but publishes no azimuth, so the beam is still inferred from the ' +
        'target area.',
    },
    sources: [
      {
        kind: 'regulator',
        title: 'MinTIC (Colombia), Plan Técnico Nacional de Radiodifusión Sonora en AM (as amended by Res. 1977 of 2018)',
        url: 'https://mintic.gov.co/portal/715/articles-77536_plan_am.pdf',
        date: '2018-07-23',
        says: 'Shortwave table: "INTERNACIONAL PUERTO LLERAS 6010 5 ASIGNADO 310,5 HJDH", and the same row for 5910 kHz (power in kW).',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'xeppm-6185',
    power: {
      values: [{ kw: 1, kind: 'authorised-maximum', source: 0 }],
      reasoning: 'The concession gives 1 kW. Whether the station runs at that level is not documented, so ±3 dB.',
    },
    sources: [
      {
        kind: 'regulator',
        title: 'IFT (Mexico), resolution P/IFT/140716/398, Annex 1',
        url: 'https://www.ift.org.mx/sites/default/files/conocenos/pleno/sesiones/acuerdoliga/pift140716398completo.pdf',
        date: '2016-07-14',
        says: 'Public-use concession of Radio Educación: "OC XEPPM 6185 kHz 1 kW".',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'realmix-6005',
    power: {
      values: [
        { kw: 0.5, kind: 'authorised-maximum', source: 0 },
        { kw: 0.5, kind: 'operating', source: 1 },
      ],
      reasoning:
        'The licence allows 500 W and the operator says its transmitter gives 500 W. The licence counts radiated power ' +
        'and the operator transmitter power, so ±2 dB.',
    },
    antenna: { reasoning: 'The licence gives a non-directional (ND) antenna, horizontally polarised, 15 m above ground.' },
    sources: [
      { ...TRAFICOM, says: `Licence BC2019584, Raasepori, 6005 kHz: 500 W ${TRAFICOM_POWER}; antenna ND, horizontal, 15 m; weekends to 2027-01-31.` },
      {
        kind: 'operator',
        title: 'RealMix Radio, realmix.fi',
        url: 'https://realmix.fi/',
        date: '2026-03-23',
        says: '"The current transmitter of RealMix Radio, 500W"; the home page gives "500 W" as the transmission power (carrier).',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'radio-ambience-6095',
    power: {
      values: [{ kw: 0.03, kind: 'authorised-maximum', source: 0 }],
      reasoning:
        'The licence allows 30 W. Both Finnish operators that state their power run at their licence\'s value (RealMix, ' +
        'Blacksmith Knoll), so the licence value is used, ±3 dB as nothing confirms it for this station.',
    },
    antenna: { reasoning: 'The licence gives a non-directional (ND) antenna, vertically polarised, 8 m above ground.' },
    sources: [{ ...TRAFICOM, says: `Licence BC2019529, Lappeenranta, 6095 kHz: 30 W ${TRAFICOM_POWER}; antenna ND, vertical, 8 m; weekends only.` }],
    checked: CHECKED,
  },
  {
    id: 'blacksmith-knoll-6120',
    power: {
      values: [
        { kw: 0.1, kind: 'authorised-maximum', source: 0 },
        { kw: 0.1, kind: 'operating', source: 1 },
      ],
      reasoning: 'The operator runs at the licence\'s 100 W. Radiated and transmitter power differ by the antenna\'s losses: ±2 dB.',
    },
    antenna: { reasoning: 'The licence gives a non-directional (ND) antenna, 8 m above ground.' },
    sources: [
      { ...TRAFICOM, says: `Licence BC2019649, Pori, 6120 kHz: 100 W ${TRAFICOM_POWER}; antenna ND, mixed polarisation, 8 m; weekends.` },
      {
        kind: 'operator',
        title: 'Radio Blacksmith Knoll, rbsk6120.radio.am',
        url: 'https://rbsk6120.radio.am/',
        date: '2026-12-03',
        says:
          '7 Nov 2025: "our transmitter can now operate at its full authorized output of 100 watts"; 2 Feb 2026: "The ' +
          'frequency and power remain the same"; 3 Dec 2026: on the air every weekend in December and over Christmas.',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'bible-voice-tashkent-7590',
    power: {
      values: [{ kw: 100, kind: 'operating', source: 0 }],
      reasoning: 'The broadcaster\'s schedule gives the power of this transmission, as a schedule source would.',
    },
    sources: [
      {
        ...BIBLE_VOICE_2026,
        says: '"East Europe 2 7.590 KHZ 41 METER BAND 100 KW; TASHKENT", Sunday 1800–1830 Russian, 1830–1900 Udmurt.',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'bible-voice-tashkent-9340',
    power: {
      values: [{ kw: 200, kind: 'operating', source: 0 }],
      reasoning: 'The broadcaster\'s schedule gives the power of this transmission, as a schedule source would.',
    },
    sources: [
      {
        ...BIBLE_VOICE_2026,
        says: '"CHINA 2 9.340 KHZ 31 METER BAND 200 KW; TASHKENT", 1300–1330 (Wednesday to Saturday on 9.335 kHz).',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'roll-fm-7400',
    power: {
      values: [{ kw: 0.015, kind: 'operating', source: 1 }],
      reasoning: 'Only a listeners\' guide gives a power (15 W, without source): ±6 dB.',
    },
    sources: [
      { ...TRAFICOM, says: 'No shortwave licence for Roll FM; its only record is an FM licence in Helsinki.' },
      {
        kind: 'third-party',
        title: 'British DX Club, "Europe on Shortwave"',
        url: 'https://mail.bdxc.org.uk/europeSW.pdf',
        date: '2026-12-21',
        says: 'Roll FM, Haapavesi, 7400 kHz, 0.015 kW (no source given); quotes a Roll FM post of 11 Sep 2026 announcing 7400 kHz.',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'northern-star-5895',
    power: {
      values: [{ kw: 0.05, kind: 'nominal', source: 1 }],
      reasoning:
        'The transmitter used until January 2026 gave 50 W (operator, 2017); the replacement\'s power is not known: ±6 dB.',
    },
    sources: [
      {
        kind: 'operator',
        title: 'British DX Club, "Europe on Shortwave" (quoting the operator, 29 Oct 2026)',
        url: 'https://mail.bdxc.org.uk/europeSW.pdf',
        date: '2026-12-21',
        says:
          '"following damage to the transmitter in January, we have now acquired a replacement"; 5895 kHz is "expected to ' +
          'return to the air soon".',
      },
      {
        kind: 'operator',
        title: 'BCL News, "Radio Northern Star SW from Norway" (quoting the operator)',
        url: 'https://bclnews.blogspot.com/2017/10/radio-northern-star-sw-from-norway.html',
        date: '2017-10-24',
        says: '"converted Yaesu FT-950 50 Watts USB remotely controlled transmitter capable of 100 watts".',
      },
    ],
    checked: CHECKED,
  },

  // --- Third parties and secondary sources only (estimated) ----------------------------------
  {
    id: 'cfrx-toronto-6070',
    power: {
      values: [{ kw: 1, kind: 'operating', source: 0 }],
      reasoning:
        'A broadcast engineer\'s account citing the Ontario DX Association gives 1 kW transmitter output into a single ' +
        'vertical tower. The CRTC confirms the licence but gives no power. Third party and from 2011: estimated, ±3 dB.',
    },
    sources: [
      {
        kind: 'third-party',
        title: 'Engineering Radio, CFRX (citing the Ontario DX Association)',
        url: 'https://www.engineeringradio.us/blog/?p=2137',
        date: '2011-01-08',
        says: '"1 KW TPO into a single 50-foot (117-degree) vertical tower".',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'radio-tarma-4775',
    power: {
      values: [
        { kw: 1, kind: 'nominal', source: 0, note: 'new solid-state transmitter being tested' },
        { kw: 0.5, kind: 'nominal', source: 0, note: 'original transmitter' },
      ],
      reasoning: 'A listener\'s visit (April 2018) saw a new 1 kW transmitter replacing a 500 W one: estimated 1 kW, ±3 dB.',
    },
    sources: [
      {
        kind: 'third-party',
        title: 'SWLing Post, "Guest Post: A visit to Radio Tarma" (Don Moore)',
        url: 'https://swling.com/blog/2019/02/guest-post-a-visit-to-radio-tarma/',
        date: '2019-02',
        says: '"original 500 watt transmitter", "a new one-thousand watt solid state transmitter", "dipole antenna strung between two masts".',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'inconfidencia-belo-horizonte',
    power: {
      values: [{ kw: 5, kind: 'operating', source: 0 }],
      reasoning:
        'A Brazilian radio forum gives 5 kW for both frequencies, without source; no register gives a power. Estimated, ±4 dB.',
    },
    sources: [
      {
        kind: 'third-party',
        title: 'HTForum, post on Rádio Inconfidência',
        url: 'https://htforum.net/goto/post?id=241951',
        date: '2025-10-11',
        says: '"Ambas transmitindo com 5kw de potência" (6010 and 15190 kHz).',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'voice-of-korea-kujang',
    power: {
      values: [
        { kw: 200, kind: 'nominal', source: 0 },
        { kw: 200, kind: 'nominal', source: 1 },
        {
          kw: 190,
          kind: 'operating',
          source: 3,
          note: 'inferred, not used: 37, 138 and 1293 kW from three measurements; 95 % range of their mean 2 kW to 16 MW',
        },
      ],
      reasoning:
        'North Korea publishes no transmitter data. Secondary sources give transmitters of 200 kW at Kujang, without ' +
        'source (sources 0 and 1): a rating, what the transmitters can deliver, not what they run at. Satellite images ' +
        'show a large site of 23 towers up to 100 m carrying directional arrays (source 2). Field strengths measured by ' +
        'the ITU monitoring station at Ócsa (Hungary) on three broadcasts beamed to Europe (source 3), set against the ' +
        'model\'s prediction at 1 kW into its generic curtain, imply 37, 138 and 1293 kW. That rests on VOACAP\'s monthly ' +
        'median standing for a single day and on the generic antenna, and three values spread over 15 dB cannot tell ' +
        '100 kW from 200 kW. Together the sources establish a high-power international site, not a power: the class ' +
        'assumption for international broadcasters (100 kW ±5 dB, which puts 200 kW at +0.6σ) is used for all its ' +
        'transmissions, also those to nearby targets, which the regional assumption (10 kW ±10 dB) would otherwise cover.',
    },
    sources: [
      {
        kind: 'third-party',
        title: 'Wikipedia, "Voice of Korea"',
        url: 'https://en.wikipedia.org/wiki/Voice_of_Korea',
        date: '2026-12-22',
        says: 'Transmitters of 200 kW at Kujang (no source given).',
      },
      {
        kind: 'third-party',
        title: 'R. Wagner, "The changing Korean broadcasting" (Mount Evelyn DX Report, blog)',
        url: 'https://medxr.blogspot.com/2026/01/the-changing-korean-broadcasting.html',
        date: '2026-01-03',
        says: '"200 kW transmitters near Kujang" (no source given).',
      },
      {
        kind: 'third-party',
        title: 'withnews, satellite-image analysis of the Kujang transmitting site',
        url: 'https://car.withnews.kr/military/voice-of-korea-23-towers-satellite',
        date: '2026',
        says: '23 towers in four zones on a site about 1.2 km × 745 m, towers of 60–100 m, "antenna arrays" for specific frequencies and directions.',
      },
      {
        kind: 'measurement',
        title: 'ITU-R International Monitoring System, summaries of monitoring information 391 and 392',
        url: 'https://www.itu.int/en/ITU-R/terrestrial/monitoring/RegMon/PDFfiles/392.pdf',
        date: '2026-12-11',
        says:
          'Ócsa, Voice of Korea: 11635 kHz, 6 Jul 2026, 1800–2050 UTC, 43.6 dB(µV/m); 12015 kHz, 7 Jul, 1500–2100, 52.6; ' +
          '9425 kHz, 4 Nov, 1348–2058, 31.6.',
      },
    ],
    checked: CHECKED,
  },
  {
    id: 'rti-tamsui',
    power: {
      values: [{ kw: 300, kind: 'nominal', source: 0, note: 'four transmitters for the site near Taipei' }],
      reasoning:
        'The source documents the installed capacity in 2013–14: transmitters rated 300 kW and two curtain antennas at ' +
        'the site near Taipei. A rating is a ceiling on the power in use, not the power of a transmission; the source ' +
        'does not say which transmissions use these transmitters, or where the antennas point (two cannot be aimed at ' +
        'every target). It establishes a high-power international site: the class assumption for international ' +
        'broadcasters (100 kW ±5 dB, with 300 kW at about +1σ) replaces the regional one for its transmissions to nearby ' +
        'targets. The antenna is left to the generic rule: without an elevation pattern, a curtain\'s main-lobe gain ' +
        'cannot be applied to paths under 1,500 km. The second site is not named (Paochung or Kouhu), so neither gets a fact.',
    },
    sources: [RTI_2013],
    checked: CHECKED,
  },
];
