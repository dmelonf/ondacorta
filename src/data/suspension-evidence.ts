/**
 * The evidence for each documented suspension in suspensions.ts, under the same id: the sources,
 * with their dates and the words the suspension rests on, the reasoning, and where to look again.
 *
 * Only the update check (suspension-check.ts), the tests and the docs read this file, so its
 * text stays out of the app bundle. Quotations are short and only facts are taken; no source's
 * text or database is redistributed.
 */

export interface SuspensionSource {
  /** operator: the station or its operator, directly or quoted; listing: a schedule or a listeners' guide; data: a data file. */
  kind: 'operator' | 'listing' | 'data';
  title: string;
  url: string;
  /** Publication date (ISO), or the date the file was read. */
  date: string;
  says: string;
}

export interface SuspensionEvidence {
  id: string;
  sources: readonly SuspensionSource[];
  /** Why the sources amount to a documented suspension, and what is not used. */
  reasoning: string;
  /** Where to look for a return, in order. */
  recheck: readonly string[];
}

export const SUSPENSION_EVIDENCE: readonly SuspensionEvidence[] = [
  {
    id: 'northern-star-5895',
    sources: [
      {
        kind: 'operator',
        title: 'British DX Club, DX Guides "Europe on Shortwave", Winter 2026/27 (quoting the operator, 29 Oct 2026)',
        url: 'https://mail.bdxc.org.uk/europeSW.pdf',
        date: '2026-12-21',
        says:
          'A listener noticed the station "missing from its SW 5895 frequency for several months". The operator: ' +
          '"following damage to the transmitter in January, we have now acquired a replacement"; 5895 kHz "is expected to ' +
          'return to the air soon".',
      },
      {
        kind: 'data',
        title: 'EiBi, season B26 (file of 18 Dec 2026)',
        url: 'http://www.eibispace.de/dx/sked-b26.csv',
        date: '2026-12-18',
        says: '5895 kHz daily from Bergen ("be"), last logged in December 2025.',
      },
      {
        kind: 'data',
        title: 'HFCC public schedule B26 (processed 22 Dec 2026)',
        url: 'http://www.hfcc.org/data/',
        date: '2026-12-22',
        says: '5895 kHz registered for Norway, 0000-2400 daily, for the whole season.',
      },
    ],
    reasoning:
      'The operator itself reports the transmitter damaged in January 2026 and, on 29 Oct 2026, a replacement acquired ' +
      'but not yet on the air. EiBi\'s last log is from December 2025, and the guide updated on 21 Dec 2026 reports no ' +
      'return; searches found none. The HFCC registration covers the outage too, so it is no sign of a return ' +
      '(watchHfcc: false). The return was announced as near: the suspension ends on its own with the first EiBi log ' +
      'after December 2025.',
    recheck: [
      'EiBi (the daily update warns when it logs 5895 kHz again)',
      'British DX Club DX Guides, "Europe on Shortwave" (updated each season)',
      'Radio Northern Star\'s own announcements',
    ],
  },
  {
    id: 'lra36-15476',
    sources: [
      {
        kind: 'operator',
        title: 'Hard-Core-DX, "Glenn Hauser logs May 26-27, 2025" (reply from A. Korol, Radio Nacional/RAE)',
        url: 'https://www.mail-archive.com/hard-core-dx@hard-core-dx.com/msg65771.html',
        date: '2025-05-27',
        says:
          'The 15476 USB (Collins HF80) transmitter "suffered an unrepairable fault in Antarctica" and was taken to the ' +
          'Radio Nacional plant in Pacheco for repair; "transport from Pacheco to LRA36 is no longer possible until next ' +
          'October".',
      },
      {
        kind: 'operator',
        title: 'El Radioescucha, "LRA 36 Radio Nacional Arcangel San Gabriel se encuentra fuera de servicio" (A. Korol on Facebook)',
        url: 'https://elradioescucha.net/2024/07/18/lra-36-radio-nacional-arcangel-san-gabriel-se-encuentra-fuera-de-servicio/',
        date: '2024-07-18',
        says:
          'The shortwave transmitter "se encuentra fuera de servicio"; the Collins HF 80 is to be repaired on the mainland; ' +
          'return to 15476 kHz hoped for "dentro de los próximos 60 días".',
      },
      {
        kind: 'listing',
        title: 'British DX Club, DX Guides "Latin America and the Caribbean on Shortwave (and Antarctica)", Winter 2026/27',
        url: 'https://bdxc.org.uk/americaS.pdf',
        date: '2026-12-21',
        says: '"LRA36 has not been reported since June 2024." Lists 15476 kHz, USB/AM (H3E), Spanish.',
      },
      {
        kind: 'operator',
        title: 'Shortwave Central, "LRA 36 Radio Nacional Arcangel San Gabriel weekly broadcast schedule" (A. Korol)',
        url: 'http://mt-shortwave.blogspot.com/2024/05/lra-36-radio-nacional-arcangel-san.html',
        date: '2024-05-28',
        says:
          '"4 weekly emissions on 15476 kHz USB": Tuesday 1300-1500, Thursday 1800-2000, Friday 1200-1500, Saturday ' +
          '1800-2100 UTC.',
      },
      {
        kind: 'data',
        title: 'EiBi, season A24 (archive)',
        url: 'http://www.eibispace.de/archive/sked-a24.csv',
        date: '2026-12-22',
        says:
          'The same four slots, "LRA36 RN Arcangel", Spanish, site "e", valid 1 May to 17 Jul 2024; Saturday last logged ' +
          'in May 2024. Seasons B24 to B26 have no LRA36 entry. The README keeps the site: "ATA: e-Base Esperanza ' +
          '63S24-57W00".',
      },
      {
        kind: 'data',
        title: 'HFCC public schedule B26 (processed 22 Dec 2026)',
        url: 'http://www.hfcc.org/data/',
        date: '2026-12-22',
        says: 'No registration on 15476 kHz and no Antarctic site; RAE is a frequency manager without records.',
      },
    ],
    reasoning:
      'The operator reported the transmitter out of service in July 2024 and, in May 2025, under repair in Pacheco after ' +
      'a fault it could not repair at the base. No reception has been reported since June 2024 (BDXC, 21 Dec 2026), and ' +
      'no current schedule lists the station. The last schedule is the one the operator announced in May 2024, which ' +
      'EiBi A24 also lists with its dates. Not used: the transmitter power (no source gives the Collins HF-80\'s; 10 kW ' +
      'belongs to the transmitter dismantled in 2022/23 or to a donated one never confirmed in service) and the antenna ' +
      '(a north-facing rhombic without dimensions, which was being replaced in 2024). See docs/reports/lra36-b26.md.',
    recheck: [
      'EiBi (the daily update warns when it lists LRA36 or 15476 kHz again)',
      'HFCC (the daily update warns when 15476 kHz is registered)',
      'British DX Club DX Guides, "Latin America and the Caribbean on Shortwave (and Antarctica)" (updated each season)',
      'Glenn Hauser\'s DX Listening Digest and World of Radio, and the Hard-Core-DX list',
      'Radio Nacional and RAE announcements (Adrián Korol), and LRA36\'s own social media',
    ],
  },
];
