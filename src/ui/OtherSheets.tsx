import { useEffect, useState } from 'react';
import { APP } from '../config/app';
import type { DataMeta } from '../data/meta';
import type { ScheduleData } from '../data/types';
import { es } from '../i18n/es';
import { formatDate, formatInt, localDateParts, zonedTimeToUtc } from '../i18n/format';
import type { NoiseEnvironment } from '../propagation/reception';
import type { Settings } from '../state/settings';
import type { SolarIndex } from '../spaceweather';
import { Logo, Sheet } from './primitives';

/* ── Escuchar más tarde ─────────────────────────────────── */
export function LaterSheet({
  open,
  timeZone,
  onClose,
  onPick,
}: {
  open: boolean;
  timeZone: string;
  onClose: () => void;
  onPick: (ms: number) => void;
}) {
  const [day, setDay] = useState<0 | 1>(0);
  const [time, setTime] = useState('21:00');
  useEffect(() => {
    if (!open) return;
    const p = localDateParts(Date.now() + 3600_000, timeZone);
    setTime(`${String(p.hh).padStart(2, '0')}:00`);
    setDay(0);
  }, [open, timeZone]);

  const submit = () => {
    const [hh, mm] = time.split(':').map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return;
    const today = localDateParts(Date.now(), timeZone);
    const base = Date.UTC(today.y, today.m - 1, today.d + day);
    const d = new Date(base);
    let ms = zonedTimeToUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hh, mm, timeZone);
    if (day === 0 && ms < Date.now() - 30 * 60_000) ms += 86400_000; // a past time today means tomorrow
    onPick(ms);
  };

  return (
    <Sheet open={open} title={es.later.title} onClose={onClose} labelledBy="later-title">
      <div className="sheet-section">
        <div className="segmented" role="group" aria-label={es.later.chooseTime}>
          <button type="button" aria-pressed={day === 0} onClick={() => setDay(0)}>{es.later.today}</button>
          <button type="button" aria-pressed={day === 1} onClick={() => setDay(1)}>{es.later.tomorrow}</button>
        </div>
      </div>
      <div className="sheet-section field">
        <label htmlFor="later-time">{es.later.chooseTime}</label>
        <input id="later-time" type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} />
        <span className="hint">Hora local de tu ubicación (formato 24 horas).</span>
      </div>
      <button type="button" className="primary" style={{ width: '100%' }} onClick={submit}>{es.later.show}</button>
    </Sheet>
  );
}

/* ── Fuentes de datos y créditos ────────────────────────── */
export function InfoSheet({
  open,
  onClose,
  data,
  meta,
  solar,
  outdated,
}: {
  open: boolean;
  onClose: () => void;
  data: ScheduleData | null;
  meta: DataMeta | null;
  solar: SolarIndex | null;
  outdated: boolean;
}) {
  const s = meta?.schedule;
  return (
    <Sheet open={open} title={es.info.title} onClose={onClose} labelledBy="info-title">
      <div className="sheet-section" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Logo size={40} />
        <div>
          <div className="brand-name">{APP.name}</div>
          <div style={{ color: 'var(--md-on-surface-variant)', fontSize: 14 }}>{APP.tagline}</div>
        </div>
      </div>

      <div className="sheet-section">
        <h3>{es.info.season}</h3>
        {data ? (
          <p>
            Temporada {data.season.code}: del {formatDate(Date.parse(data.season.start))} al {formatDate(Date.parse(data.season.end))}.
            <br />
            {es.info.updated}: {s?.updatedAt ? formatDate(Date.parse(s.updatedAt)) : formatDate(Date.parse(data.generatedAt))}.
            {outdated && <><br /><span className="notice">{es.info.outdated}</span></>}
          </p>
        ) : (
          <p>—</p>
        )}
        {solar && (
          <p>
            {es.info.solar}: R12 ≈ {formatInt(solar.r12)}
            {solar.f107 ? ` (flujo solar de 10,7 cm ≈ ${formatInt(solar.f107)})` : ''}.
            {solar.basis === 'assumed' && ` ${es.info.solarAssumed}.`}
          </p>
        )}
      </div>

      <div className="sheet-section">
        <h3>{es.info.sources}</h3>
        <ul className="credits">
          <li>
            <strong>Horarios de emisoras: EiBi</strong> (Eike Bierwirth), <a href="http://www.eibispace.de/" rel="noopener noreferrer">eibispace.de</a>.
            Listas libres para usar, copiar y distribuir, también dentro de otros programas.
          </li>
          <li>
            <strong>Potencia, rumbo y antena de los transmisores: HFCC</strong> (High Frequency Coordination Conference),{' '}
            <a href="http://www.hfcc.org/data/" rel="noopener noreferrer">hfcc.org</a>. Datos utilizados con autorización expresa de la HFCC.
          </li>
          <li>
            <strong>Programación y transmisores de WRMI: WRMI</strong> (Radio Miami International),{' '}
            <a href="https://wrmi.net/schedule/" rel="noopener noreferrer">wrmi.net</a>. Frecuencias, horarios, días de emisión, idiomas,
            potencia y rumbo de las transmisiones desde Okeechobee (Florida). Datos utilizados con autorización expresa de WRMI.
          </li>
          <li>
            <strong>Datos técnicos adicionales de los transmisores:</strong> licencias y registros de <a href="https://opendata.traficom.fi/" rel="noopener noreferrer">Traficom</a> (Finlandia, licencia{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>), del <a href="https://www.gov.br/mcom/pt-br/acesso-a-informacao/dados-abertos" rel="noopener noreferrer">Ministério das Comunicações</a> (Brasil), del <a href="https://mintic.gov.co/portal/715/articles-77536_plan_am.pdf" rel="noopener noreferrer">MinTIC</a> (Colombia) y del <a href="https://www.ift.org.mx/sites/default/files/conocenos/pleno/sesiones/acuerdoliga/pift140716398completo.pdf" rel="noopener noreferrer">IFT</a> (México); información publicada por{' '}
            <a href="https://www.jb.com.br/ciencia-e-tecnologia/2024/03/1049075-parque-de-transmissoes-criado-ha-50-anos-democratiza-a-comunicacao.html" rel="noopener noreferrer">EBC</a>, <a href="https://hcjb.org/wp-content/uploads/2025/07/Rendicion-de-cuentas-2024-Version-Narrativa.pdf" rel="noopener noreferrer">HCJB</a>, <a href="https://www.dxing.info/profiles/Voz_Missionaria.pdf" rel="noopener noreferrer">Rádio Voz Missionária</a>, <a href="https://www.hagcm.org/_files/ugd/22d1db_7c995d70d0a744c4816791791016444a.pdf" rel="noopener noreferrer">Bible Voice Broadcasting</a>, <a href="https://realmix.fi/" rel="noopener noreferrer">RealMix</a> y{' '}
            <a href="https://rbsk6120.radio.am/" rel="noopener noreferrer">Radio Blacksmith Knoll</a>. Como fuentes complementarias se consultan <a href="https://en.wikipedia.org/" rel="noopener noreferrer">Wikipedia</a>, <a href="https://www.radioworld.com/?p=44820" rel="noopener noreferrer">Radio World</a>, <a href="https://swling.com/blog/" rel="noopener noreferrer">SWLing Post</a>,{' '}
            <a href="https://mail.bdxc.org.uk/europeSW.pdf" rel="noopener noreferrer">British DX Club</a>, <a href="https://www.engineeringradio.us/blog/?p=2137" rel="noopener noreferrer">Engineering Radio</a>, <a href="https://htforum.net/goto/post?id=241951" rel="noopener noreferrer">HTForum</a> y <a href="https://medxr.blogspot.com/2026/01/the-changing-korean-broadcasting.html" rel="noopener noreferrer">Mount Evelyn DX Report</a>.
          </li>
          <li>
            <strong>Emisoras fuera de servicio:</strong> estado de LRA36 Radio Nacional Arcángel San Gabriel según Radio Nacional (publicado en{' '}
            <a href="https://www.mail-archive.com/hard-core-dx@hard-core-dx.com/msg65771.html" rel="noopener noreferrer">Hard-Core-DX</a> y{' '}
            <a href="https://elradioescucha.net/2024/07/18/lra-36-radio-nacional-arcangel-san-gabriel-se-encuentra-fuera-de-servicio/" rel="noopener noreferrer">El Radioescucha</a>) y el{' '}
            <a href="https://bdxc.org.uk/americaS.pdf" rel="noopener noreferrer">British DX Club</a>; su horario de 2024 según EiBi y Radio Nacional (
            <a href="http://mt-shortwave.blogspot.com/2024/05/lra-36-radio-nacional-arcangel-san.html" rel="noopener noreferrer">Shortwave Central</a>). Estado de Radio Northern Star según la emisora, citada por el{' '}
            <a href="https://mail.bdxc.org.uk/europeSW.pdf" rel="noopener noreferrer">British DX Club</a>.
          </li>
          <li>
            <strong>Actividad solar y geomagnética: NOAA Space Weather Prediction Center</strong> (dominio público, Gobierno de EE. UU.),{' '}
            <a href="https://www.swpc.noaa.gov/" rel="noopener noreferrer">swpc.noaa.gov</a>.
          </li>
          <li>
            <strong>Modelo de propagación: VOACAP</strong> (
            <a href="https://its.ntia.gov/software/high-frequency/voacap-propagation-model/" rel="noopener noreferrer">NTIA/ITS</a>, EE. UU.),
            basado en la versión{' '}
            <a href="https://github.com/VE3NEA/DVOACAP" rel="noopener noreferrer">DVOACAP</a> de Alex Shovkoplyas (VE3NEA), adaptada a
            TypeScript. Código de DVOACAP bajo licencia MIT.
          </li>
          <li>
            <strong>Mapas ionosféricos y de ruido radioeléctrico:</strong> coeficientes del CCIR y del NTIA/ITS incluidos en la
            distribución de VOACAP.
          </li>
          <li>
            <strong>Diagramas de radiación de las antenas transmisoras: UIT</strong> (Unión Internacional de Telecomunicaciones),
            Recomendación UIT-R BS.705-2, <a href="https://www.itu.int/rec/R-REC-BS.705/es" rel="noopener noreferrer">itu.int</a>.
          </li>
          <li>
            <strong>Lugares del buscador: GeoNames</strong>, <a href="https://www.geonames.org/" rel="noopener noreferrer">geonames.org</a>, licencia{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>.
          </li>
          <li>
            <strong>Mapa: Natural Earth</strong> (dominio público), <a href="https://www.naturalearthdata.com/" rel="noopener noreferrer">naturalearthdata.com</a>, a través del paquete{' '}
            <a href="https://github.com/topojson/world-atlas" rel="noopener noreferrer">world-atlas</a>.
          </li>
          <li>
            <strong>Zonas horarias:</strong> <a href="https://github.com/photostructure/tz-lookup" rel="noopener noreferrer">tz-lookup</a> (CC0), con límites de{' '}
            <a href="https://github.com/evansiroky/timezone-boundary-builder" rel="noopener noreferrer">timezone-boundary-builder</a> (datos de © colaboradores de{' '}
            <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer">OpenStreetMap</a>, <a href="https://opendatacommons.org/licenses/odbl/" rel="noopener noreferrer">ODbL</a>), y la{' '}
            <a href="https://www.iana.org/time-zones" rel="noopener noreferrer">base de datos de zonas horarias de la IANA</a> (dominio público).
          </li>
          <li>
            <strong>Banderas:</strong> fuente <a href="https://github.com/talkjs/country-flag-emoji-polyfill" rel="noopener noreferrer">Twemoji Country Flags</a> (gráficos{' '}
            <a href="https://github.com/twitter/twemoji" rel="noopener noreferrer">Twemoji</a> © Twitter, <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>).
          </li>
        </ul>
        <p>
          <a href={`${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.txt`}>{es.info.notices}</a>
          {' · '}
          <a href={`${import.meta.env.BASE_URL}LICENSE.txt`}>{es.info.codeLicense}</a>
        </p>
      </div>

      <div className="sheet-section">
        <h3>{es.info.about}</h3>
        <p>{es.disclaimer}</p>
        <p>{es.info.privacy}</p>
        <p>Los horarios pueden cambiar sin aviso. Si escuchás algo distinto de lo que figura acá, confiá en lo que escuchás.</p>
      </div>
    </Sheet>
  );
}

/* ── Opciones avanzadas ─────────────────────────────────── */
export function AdvancedSheet({
  open,
  onClose,
  settings,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (s: Partial<Settings>) => void;
}) {
  const A = es.advanced;
  return (
    <Sheet open={open} title={A.title} onClose={onClose} labelledBy="adv-title">
      <div className="sheet-section">
        <label className="switch-row">
          <span>
            {A.includeOther}
            <p>{A.includeOtherHint}</p>
          </span>
          <input type="checkbox" className="switch" checked={settings.includeOther} onChange={(e) => onChange({ includeOther: e.target.checked })} />
        </label>
        <label className="switch-row">
          <span>
            {A.includeUncertain}
            <p>{A.includeUncertainHint}</p>
          </span>
          <input type="checkbox" className="switch" checked={settings.includeUncertain} onChange={(e) => onChange({ includeUncertain: e.target.checked })} />
        </label>
        <label className="switch-row">
          <span>{A.includeUnlikely}</span>
          <input type="checkbox" className="switch" checked={settings.includeUnlikely} onChange={(e) => onChange({ includeUnlikely: e.target.checked })} />
        </label>
      </div>
      <div className="sheet-section field">
        <label htmlFor="noise">{A.noiseLabel}</label>
        <select id="noise" value={settings.noise} onChange={(e) => onChange({ noise: e.target.value as NoiseEnvironment })}>
          {(Object.keys(A.noise) as NoiseEnvironment[]).map((k) => (
            <option key={k} value={k}>{A.noise[k]}</option>
          ))}
        </select>
        <span className="hint">
          El ruido eléctrico (cargadores, LED, motores) tapa las señales débiles. En un barrio típico se usa “Barrio residencial”.
        </span>
      </div>
    </Sheet>
  );
}
