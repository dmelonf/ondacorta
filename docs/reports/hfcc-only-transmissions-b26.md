# HFCC transmissions without an EiBi entry (season B26)

Study of 20 December 2026. Inputs: the HFCC B26 public schedule (file processed by the HFCC on
18 Dec 2026), EiBi's B26 schedule of 20 Dec 2026, and the matcher at commit `4537de8`. All
times are UTC.

## Decision

- **EiBi stays the only source of listings.** HFCC only adds technical parameters (power,
  azimuth, antenna, design frequency) to EiBi entries that describe the same transmission
  ([DATA.md](../DATA.md), "Transmitter parameters (HFCC)").
- **HFCC records without an EiBi counterpart are not imported.** About a quarter of the HFCC
  records have no EiBi counterpart, and the evidence shows they are mostly alternative
  frequencies, reserves, spares and registrations that outlived the service. None of the
  cross-checked cases could be confirmed as a genuine broadcast missing from EiBi. Importing
  them would add hundreds of listings that cannot be heard.
- The two schedules are therefore not merged. Reasons: [Why the schedules are not
  merged](#why-the-schedules-are-not-merged). What a future attempt would need: [If this is
  revisited](#if-this-is-revisited).

## Question

What are the HFCC records that the matcher leaves without an EiBi entry? Specifically:

- how many there are, and from which broadcasters and sites;
- whether they are genuine broadcasts, alternative frequencies, inactive registrations or
  matcher failures;
- whether importing them would improve what Onda Corta lists.

## Data and method

1. **Records.** HFCC records from 1,700 to 30,000 kHz at a site listed in `site.txt`: 3,148.
2. **Matching.** The production rules: site pairs, frequency, at least half the time overlap,
   a common day, overlapping dates.
   - One change: a record counts as matched if it belongs to *any* group of records the
     matcher accepts for some EiBi entry, not only the group whose parameters are copied.
   - On that definition 2,372 records are matched; 2,302 are in a copied group.
3. **Reason for each unmatched record**, taken from the first test it fails:
   - no active EiBi entry on that frequency at an overlapping time. EiBi's own rows, including
     those the build drops, then show whether it codes the channel as inactive (persistence
     code 8), lists only a summer variant (code 5), or has nothing on it;
   - EiBi entries exist, but none at a usable site;
   - no paired site: the nearest EiBi site is in the same country (a rejected pair) or in
     another country (another transmitter on the channel);
   - no common day, no overlapping dates, or overlap below half.
4. **Transmissions.** Unmatched records with the same frequency, site, broadcaster, days and
   dates, and touching or overlapping times, are merged into one transmission. HFCC often
   splits a long transmission into hourly records.
5. **Classes.** Each record gets the first rule that applies, in this order:
   1. a near miss of the matcher (rejected same-country pair, unusable EiBi site, day, date or
      overlap mismatch);
   2. EiBi codes the channel inactive or summer-only;
   3. the same broadcaster registers the same frequency and time at another site;
   4. a *matched* record exists for the same broadcaster, site, time and target zones on another
      frequency;
   5. none of the broadcaster's records matches anything;
   6. otherwise, unexplained.
6. **Cross-checks** against official and independent schedules for eleven hand-picked cases.
7. **Coverage estimate.** Count the unmatched transmissions valid on 20 Dec whose CIRAF target
   zones include the receiver: Heidelberg (zones 27–28) and Mar del Plata (zones 13–16).

The study ran once, offline, on the downloaded HFCC files, and its scripts and outputs were
not kept. The description above is enough to repeat it.

## Counts

Of the 3,148 records, **776 (24.7 %) have no EiBi entry**. They form **659 transmissions**.
Of these, 729 records and 613 transmissions are valid on 20 Dec 2026.

| Why unmatched | Records | Transmissions |
|---|---|---|
| No EiBi entry on that frequency and time | 357 | 311 |
| EiBi lists only another transmitter on the channel, usually far away | 308 | 264 |
| EiBi codes the channel as inactive | 63 | 41 |
| EiBi lists only a summer-season variant | 14 | 12 |
| Same country, but the site pair was rejected | 12 | 12 |
| No common day | 7 | 7 |
| No overlapping dates | 7 | 5 |
| EiBi's site unusable (country unknown or too vague) | 5 | 4 |
| Time overlap below half | 3 | 3 |

Other markers among the 776 records:

- 36 are DRM;
- 41 run round the clock;
- 42 are valid for less than 30 days;
- 22 are holiday specials.

**Broadcasters.** 48 broadcasters are involved:

| Broadcaster (HFCC name) | Unmatched records | Transmissions | Matched records |
|---|---|---|---|
| Media Broadcast GmbH (Nauen, Issoudun, Tashkent, Yerevan) | 147 | 138 | 44 |
| Abu Dhabi Media Company (Dhabayya) | 69 | 60 | 1 |
| Japan International Communications (Shiokaze, Yamata) | 67 | 54 | 9 |
| Korean Broadcasting System (Kimjae, Hwaseong) | 66 | 53 | 40 |
| IRIB (Sirjan) | 57 | 44 | 5 |
| NHK (Yamata) | 52 | 41 | 56 |
| Radio New Zealand (Rangitaiki) | 45 | 29 | 26 |
| "For new organization" (mostly Sofia leases) | 31 | 31 | 11 |
| WNQM, Inc. (WWCR, Nashville) | 29 | 29 | 22 |
| Ministry of Information, Kuwait (Kabd) | 15 | 14 | 1 |
| Radio Republik Indonesia (Palangkaraya) | 14 | 3 | 14 |
| TDF (Issoudun) | 12 | 11 | 2 |
| USAGM | 11 | 9 | 223 |
| Radio Exterior de España (Noblejas) | 11 | 11 | 8 |
| HFCC International Radio for Disaster Relief (reserves) | 10 | 10 | 0 |
| BBC | 10 | 5 | 111 |
| Egypt Radio & TV Union (Radio Cairo, Abis) | 10 | 9 | 0 |

Thirteen broadcasters have no matched record at all. Besides Radio Cairo and the
disaster-relief reserves, they are:

- Dutch and other European hobby and low-power stations;
- The Overcomer Ministry (Sofia);
- Radio For Peace International (Cameroon);
- Mongol Radio & Television;
- EWTN;
- SPW Radio Warsaw;
- ANTI (Milan);
- Koode Radio International (Issoudun).

**Sites.** 55 sites are involved (records / transmissions):

- Yamata 119/95, Dhabayya 85/69 and Nauen 83/78;
- Kimjae 61/48, Sirjan 57/44 and Issoudun 48/47;
- Rangitaiki 45/29, Sofia 42/41, Nashville 29/29 and Kabd 15/14.

**Languages** (HFCC codes): multilingual blocks ("Mul") 206 records, English 148, Japanese 66,
Arabic 33, Korean 33, Hausa 26, Dari 24 and Spanish 15.

## What the unmatched records are

| Class | Records | Transmissions | Transmissions valid 20 Dec |
|---|---|---|---|
| Unexplained | 393 | 341 | 324 |
| Parallel of a matched frequency (same broadcaster, site, time and zones) | 207 | 173 | 158 |
| EiBi codes the channel inactive | 63 | 41 | 39 |
| Broadcaster with no matched record | 48 | 44 | 44 |
| Near miss of the matcher | 34 | 31 | 26 |
| EiBi lists a summer variant only | 14 | 12 | 12 |
| Same slot at several sites, none matched | 10 | 10 | 6 |
| Alternative site of a matched slot | 7 | 7 | 4 |

The unexplained class is mostly:

- Media Broadcast, 104 records: customer bookings, mostly at Nauen, many with customer codes
  such as "X.332" or "B.307" in the notes;
- Abu Dhabi Media 68, KBS 54, NHK 43, IRIB 21;
- Sofia leases 14, Radio Kuwait 14 and WWCR 13.

The classes map onto the four categories of the question as follows. Only (a) is
measured; the others are lower bounds or judgements.

- **(a) Matcher or site failures: about 17 records.** These are the 12 rejected same-country
  pairs and the 5 unusable EiBi sites. All were checked by hand:
  - **PBS Hunan 4990 kHz.** HFCC files it at Wuhan, EiBi at Xiangtan, 388 km apart, with the
    same three time blocks.
  - **Radio Northern Star 5895 kHz.** HFCC gives Sveio, EiBi gives Bergen (91 km). Web sources
    put the transmitter near Bergen, so HFCC's site is wrong.
  - **World Music Radio 5930 kHz.** HFCC gives Ishøj, EiBi gives Bramming. WMR uses Bramming,
    and Ishøj is another station's site, so HFCC is wrong again.
  - SE-TA 2 at 6115 kHz (Hartenstein vs Gera, 49 km).
  - All India Radio at 9870 kHz in Dari (Delhi vs Bengaluru).
  - Radio Europe at 4880, 6130 and 13865 kHz (Alphen vs other Dutch sites).
  - **WMLK at 15150 and 17525 kHz.** EiBi locates it only as "USA", too vague to pair.

  The day, date and overlap mismatches (17 more records in the near-miss class) are genuine
  schedule differences, not failures. Radio Ashna on 5845 and 9910 kHz, for example, starts on
  5–6 Nov in HFCC, while the EiBi entries end on 31 Oct.

  None of (a) would add a listing: EiBi already lists these transmissions.
- **(b) Alternative frequencies: at least 224 records (190 transmissions).** This is the two
  alternative-site classes plus the parallels of matched frequencies. The cross-checks also
  place most of Radio New Zealand, Shiokaze and REE's extra frequency here.

  The HFCC format has columns for alternative and previous frequencies (ALT1–3, OLD), but they
  are empty in every record. An alternative registration looks exactly like an active one.
- **(c) Inactive or reserved: about 140 records.** This counts:
  - the 77 that EiBi itself codes inactive or summer-only;
  - the 48 of broadcasters with no matched record. These are mostly the disaster-relief
    reserves (round the clock, 100 kW, all zones), round-the-clock 1–20 kW blocks, and EWTN,
    which closed;
  - Radio Kuwait's 15;
  - in addition, an unknown number of round-the-clock placeholder blocks inside the
    unexplained class (KBS, 10 kW).
- **(d) Genuine broadcasts that EiBi lacks: none confirmed.** The only candidate, WWCR on
  9980 kHz, is not on WWCR's current schedule (see the cross-checks). Perhaps 20–60
  transmissions are genuine. This is a judgement, not a measurement:
  - NHK's temporary service to the Middle East, whose frequencies change as needed;
  - WTWW on 5085 kHz in daytime;
  - some Nauen bookings;
  - low-power Dutch and Bulgarian hobby transmissions.

## Cross-checks

Eleven cases, chosen among the largest groups and the transmissions aimed at the two test
locations. "Search summary" means the source was seen only through a web-search tool's summary
of the page. "Read" means the page itself was read on 20 Dec 2026.

| Case | HFCC record(s) | EiBi | Independent source | Verdict |
|---|---|---|---|---|
| Radio New Zealand Pacific | 45 records at Rangitaiki, e.g. 6115 kHz 1055–1700, 7420 kHz, and 5950/5975/7330 kHz 1655–1900 | Absent | RNZ "Listen" page, season 25 Oct 2026–28 Mar 2027 (**read**). It lists 15720, 13690, 9700, 7390 and 11725 kHz AM and 9780, 11690 and 13840 kHz DRM, and none of the unmatched frequencies. | (b): registered, not scheduled |
| WWCR | 29 records, e.g. 9980 kHz 1300–2400; 12180, 7390, 7520, 11775, 15825 kHz; 7490 kHz 1000–1200 | Absent; EiBi's 9 WWCR entries are matched | wwcr.com "B26 Schedule (step 1)", 1 Nov 2026–14 Mar 2027 (**read**): transmitters 1 and 2 off air; 4840, 13845, 5935, 7490 (1300–1600 only), 12160 and 9350 kHz. None of the HFCC-only frequencies is listed. EiBi's nine entries agree with this page. | (c) or (b). See the note below on 9980 kHz. |
| EWTN (WEWN), Spanish | 12050 kHz, zones 11 and 15 | Absent | EWTN press release of 30 Oct 2026 (**read**): shortwave operations end "Oct. 31, 2026". Corroborated by several news reports (search summaries). | (c): closed on 31 Oct, still registered for the whole season |
| KBS, English to South Asia | 9785 kHz 1400–1700 | 9630 kHz in winter, 9785 kHz as summer variant only | A KBS notice reposted on a blog, dated 6 Sep 2026 (search summaries; KBS's site was not reachable). The summaries disagreed about the season to which the change applies. | Probably (b); weak |
| Radio Exterior de España, to South America | 11940 kHz, Sat–Sun 1500–2400 and Mon–Fri 2200–0400, zones 12–16 | Absent; REE's 9690, 12030 and 17715 kHz are matched | Two Spanish listener sites relaying REE's winter 2026/27 schedule (planetadelta.com, guiadelaradio.com; search summaries; rtve.es not reachable): no 11940 kHz | Probably (b); secondary sources |
| Shiokaze (Japan International Communications) | 67 multilingual records, 300 kW, Yamata | 9 records matched | The operator's site, chosa-kai.jp (undated; search summary): three frequencies in use. Jiji Press, 27 Jul 2026 (search summary): shortage of transmitters at Yamata. | (b): spare registrations |
| NHK, Japanese to the Middle East | Many frequencies, round the clock, zones 29 and 38–40 | Only 4 slots matched | PHILE WEB, 2 Mar 2026, and a dempa-times press release: temporary 24-hour service, frequencies changed as needed. A news headline (ASCII, via Yahoo! News) says the service continues in B26. All search summaries; NHK's site was not reachable. | Mix of (b) and (d) |
| Radio Kuwait | 15 records, 250 kW, Kabd | Absent (1 record matched) | British DX Club guide "Middle East on Shortwave, Winter 2026/27", a listeners' club publication (search summary): only 7250 kHz mentioned as in use | Probably (c); weak |
| Radio Cairo, Spanish | 9900 kHz 0045–0200, zones 13 and 15 | Coded inactive | Nothing found for 2026 | Probably (c); rests on EiBi |
| Radio Northern Star; World Music Radio | 5895 kHz at Sveio; 5930 kHz at Ishøj | Bergen; Bramming | Hobby web pages (search summaries): transmitters near Bergen and at Bramming | (a): HFCC's site is the wrong one |
| KBS, English to South America | 9580 kHz 0200–0400 | Absent (EiBi has 11810 kHz Korean to South America, 0300–0400) | Nothing found | Unknown |

**WWCR 9980 kHz.** During the investigation, a search summary of the WWCR page listed 9980 kHz,
1300–0000, and the case was first counted as the one confirmed genuine broadcast. Reading the
page itself while writing this report showed the current B26 schedule without 9980 kHz. The
summary had evidently reflected an older version of the page.

## Limitations of the cross-checks

- **Few cases, not a sample.** Eleven hand-picked cases cannot give the shares of
  categories (b)–(d). They show what the classes contain, nothing more. The counts in (a)–(d)
  come from the class rules, which are heuristics applied in a fixed priority order.
- **Mostly search summaries.** The investigation saw most sources only through a web-search
  tool's summaries, not the pages themselves.
  - Three pages were later read directly (RNZ, WWCR, EWTN), and one of them (WWCR) contradicted
    its summary.
  - The other cases were not re-read and carry the same risk.
  - The direct reads also went through an automated fetch tool.
- **Official sites unreachable.** The official sites of KBS, NHK and RTVE (REE) could not be
  reached by the search tool. Those cases rest on reposts, news reports and listener sites.
- **Mixed sources:**
  - official: RNZ, WWCR, EWTN and the Shiokaze operator;
  - news: Jiji Press, PHILE WEB, dempa-times, ASCII;
  - listener clubs and hobby sites: the British DX Club, planetadelta.com, guiadelaradio.com,
    blogs.
- **Dates.** Some pages are undated (chosa-kai.jp), and one summary reflected an outdated page.
  Schedules also change within the season: RNZ warns of changes "from time to time", and
  WWCR's schedule is "step 1" until 14 Mar 2027.
- **Absence is not proof.** A frequency missing from an official schedule is not scheduled on
  the day the page was read. That does not prove it is never used. Shiokaze changes frequency
  against jamming, NHK "as needed", and RNZ news items (search summaries) describe a seasonal
  cyclone-watch service.
- **No reception checks.** None of these transmissions was monitored, from Heidelberg or
  elsewhere. Listening at the right time and frequency would be the most direct test.
- **One snapshot.** One HFCC file (18 Dec 2026), one EiBi file (20 Dec 2026), one date for
  validity (20 Dec 2026).
- **Coverage estimate is geometric.** It counts target zones only. The propagation engine was
  not run on these transmissions.

## Effect on coverage

**Heidelberg (zones 27–28): 108 of the 613 transmissions valid on 20 Dec.**

| Group | Transmissions | Contents |
|---|---|---|
| Parallels of matched frequencies | 30 | Sofia leases, Dutch low-power stations, Nauen bookings |
| Broadcasters with no matched record | 27 | 10 disaster-relief reserves; 1–20 kW round-the-clock blocks; Radio Cairo in German, Italian and French |
| Unexplained | 34 | Nauen bookings; Sofia leases; WWCR 11775, 15825, 7490 and 7520 kHz (not on its schedule); Radio Kuwait; KBS 7275 kHz |
| Near misses | 9 | Already listed by EiBi |
| Other | 8 | Inactive 6, summer-only 1, alternative site 1 |

The realistic gain is a handful of uncertain listings (a judgement); the rest would be
clutter.

**Mar del Plata (zones 13–16): 20 transmissions:**

- 10 are the disaster-relief reserves;
- 2 are EWTN 12050 kHz (closed);
- 2 are REE 11940 kHz (not in REE's schedule as relayed);
- 2 are Radio Cairo, 9900 kHz in Spanish and 9810 kHz in Arabic (EiBi: inactive);
- 2 are World Music Radio at 25.8 MHz, 10 kW (Danish hobby);
- the other 2 are WTWW 5085 kHz at 1400–2400 (EiBi lists only 0200–0430) and KBS 9580 kHz
  (unconfirmed).

**Spanish: no confirmed gain.** All five Spanish HFCC-only transmissions aimed at South America
are closed (EWTN), absent from the broadcaster's schedule as relayed (REE), or coded inactive
by EiBi (Radio Cairo).

## Why the schedules are not merged

1. **The yield is small.** No cross-checked case could be confirmed as a genuine broadcast
   missing from EiBi. The plausible number of genuine ones, 20–60 transmissions, is a
   judgement. For Spanish-speaking listeners in South America, the app's main audience, there
   is no confirmed gain.
2. **The errors would be the worst kind.** Onda Corta ranks transmissions by predicted signal.
   A spare frequency, a reserve or a closed station from a 250 kW curtain would rank high, and
   a listener would tune in and hear nothing, or another station. That costs more trust than a
   missing listing does.
3. **An HFCC record cannot show whether it is used.** HFCC is a co-ordination database of
   requirements, filed before the season. It holds alternatives, reserves and spares, and the
   columns that could mark alternatives are empty. Registrations also outlive closures: EWTN
   is still registered, although it closed on 31 Oct.
4. **EiBi already draws on HFCC.** EiBi's sources include HFCC public data, together with
   station schedules, DX bulletins and its author's own observations. For the transmissions
   both list, EiBi has already weighed the HFCC registrations against other evidence. WWCR
   illustrates this: EiBi's nine entries agree with the official schedule, and HFCC's 29 extra
   records do not.
5. **Reuse is not yet clarified.** Onda Corta copies four technical fields, and only for
   transmissions EiBi also lists (THIRD_PARTY_NOTICES.md, "HFCC"). Importing whole records
   would extend that extraction while the HFCC's reuse terms are still open.

## If this is revisited

- Only after the HFCC's reuse terms are clear.
- **Corroboration for each transmission**: an official schedule read directly, or a reception
  report. A matched parallel is not enough: the parallels proved to be mostly alternatives
  (Radio New Zealand, REE).
- **Mark and hide**: show such listings as unconfirmed, hidden by default, and never above
  confirmed ones.
- **Exclude**:
  - the disaster-relief reserves;
  - multilingual ("Mul") blocks;
  - round-the-clock blocks under 20 kW;
  - channels EiBi codes inactive or summer-only;
  - specials valid for less than 30 days;
  - broadcasters with no matched record.
- **Repeat this study** on the new season's file before deciding; the shares may differ.
- **Locating EiBi entries needs no new listings**: HFCC could supply the site of an EiBi entry
  known only by country (WMLK). That is a separate change.
  - Check each case by hand: HFCC was wrong for both Sveio and Ishøj.

## Data use

- The study read, once and offline, fields the updater does not use:
  - target zones, language, broadcaster code, modulation and notes;
  - the HFCC table of broadcaster names (`broadcas.txt`).
- It did not open the frequency managers' table (`fmorg.txt`), which contains contact
  details.
- This report gives aggregate counts and a few example transmissions needed to support its
  findings. It does not republish the records, and the HFCC files are not committed.
