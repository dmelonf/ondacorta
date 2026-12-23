/**
 * The data sources and credits of the information sheet, one version per language: each is
 * written as a whole (links inside sentences), and wording that a source agreed to, such as the
 * permissions of HFCC and WRMI, is kept as approved.
 */
import { lang } from '../i18n';

function CreditsEs() {
  return (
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
  );
}

/**
 * The English credits translate the Spanish ones; the permissions of HFCC and WRMI are stated as
 * in Spanish ("used with the express permission of …").
 */
function CreditsEn() {
  return (
    <ul className="credits">
      <li>
        <strong>Station schedules: EiBi</strong> (Eike Bierwirth), <a href="http://www.eibispace.de/" rel="noopener noreferrer">eibispace.de</a>.
        Lists free to use, copy and distribute, also within other programs.
      </li>
      <li>
        <strong>Transmitter power, bearing and antenna: HFCC</strong> (High Frequency Coordination Conference),{' '}
        <a href="http://www.hfcc.org/data/" rel="noopener noreferrer">hfcc.org</a>. Data used with the express permission of the HFCC.
      </li>
      <li>
        <strong>WRMI schedule and transmitters: WRMI</strong> (Radio Miami International),{' '}
        <a href="https://wrmi.net/schedule/" rel="noopener noreferrer">wrmi.net</a>. Frequencies, times, broadcast days, languages,
        power and bearing of the transmissions from Okeechobee (Florida). Data used with the express permission of WRMI.
      </li>
      <li>
        <strong>Additional technical data on transmitters:</strong> licences and records of <a href="https://opendata.traficom.fi/" rel="noopener noreferrer">Traficom</a> (Finland, licence{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>), the <a href="https://www.gov.br/mcom/pt-br/acesso-a-informacao/dados-abertos" rel="noopener noreferrer">Ministério das Comunicações</a> (Brazil), <a href="https://mintic.gov.co/portal/715/articles-77536_plan_am.pdf" rel="noopener noreferrer">MinTIC</a> (Colombia) and the <a href="https://www.ift.org.mx/sites/default/files/conocenos/pleno/sesiones/acuerdoliga/pift140716398completo.pdf" rel="noopener noreferrer">IFT</a> (Mexico); information published by{' '}
        <a href="https://www.jb.com.br/ciencia-e-tecnologia/2024/03/1049075-parque-de-transmissoes-criado-ha-50-anos-democratiza-a-comunicacao.html" rel="noopener noreferrer">EBC</a>, <a href="https://hcjb.org/wp-content/uploads/2025/07/Rendicion-de-cuentas-2024-Version-Narrativa.pdf" rel="noopener noreferrer">HCJB</a>, <a href="https://www.dxing.info/profiles/Voz_Missionaria.pdf" rel="noopener noreferrer">Rádio Voz Missionária</a>, <a href="https://www.hagcm.org/_files/ugd/22d1db_7c995d70d0a744c4816791791016444a.pdf" rel="noopener noreferrer">Bible Voice Broadcasting</a>, <a href="https://realmix.fi/" rel="noopener noreferrer">RealMix</a> and{' '}
        <a href="https://rbsk6120.radio.am/" rel="noopener noreferrer">Radio Blacksmith Knoll</a>. Also consulted as complementary sources: <a href="https://en.wikipedia.org/" rel="noopener noreferrer">Wikipedia</a>, <a href="https://www.radioworld.com/?p=44820" rel="noopener noreferrer">Radio World</a>, <a href="https://swling.com/blog/" rel="noopener noreferrer">SWLing Post</a>,{' '}
        <a href="https://mail.bdxc.org.uk/europeSW.pdf" rel="noopener noreferrer">British DX Club</a>, <a href="https://www.engineeringradio.us/blog/?p=2137" rel="noopener noreferrer">Engineering Radio</a>, <a href="https://htforum.net/goto/post?id=241951" rel="noopener noreferrer">HTForum</a> and <a href="https://medxr.blogspot.com/2026/01/the-changing-korean-broadcasting.html" rel="noopener noreferrer">Mount Evelyn DX Report</a>.
      </li>
      <li>
        <strong>Stations out of service:</strong> status of LRA36 Radio Nacional Arcángel San Gabriel according to Radio Nacional (published in{' '}
        <a href="https://www.mail-archive.com/hard-core-dx@hard-core-dx.com/msg65771.html" rel="noopener noreferrer">Hard-Core-DX</a> and{' '}
        <a href="https://elradioescucha.net/2024/07/18/lra-36-radio-nacional-arcangel-san-gabriel-se-encuentra-fuera-de-servicio/" rel="noopener noreferrer">El Radioescucha</a>) and the{' '}
        <a href="https://bdxc.org.uk/americaS.pdf" rel="noopener noreferrer">British DX Club</a>; its 2024 schedule according to EiBi and Radio Nacional (
        <a href="http://mt-shortwave.blogspot.com/2024/05/lra-36-radio-nacional-arcangel-san.html" rel="noopener noreferrer">Shortwave Central</a>). Status of Radio Northern Star according to the station, quoted by the{' '}
        <a href="https://mail.bdxc.org.uk/europeSW.pdf" rel="noopener noreferrer">British DX Club</a>.
      </li>
      <li>
        <strong>Solar and geomagnetic activity: NOAA Space Weather Prediction Center</strong> (public domain, US Government),{' '}
        <a href="https://www.swpc.noaa.gov/" rel="noopener noreferrer">swpc.noaa.gov</a>.
      </li>
      <li>
        <strong>Propagation model: VOACAP</strong> (
        <a href="https://its.ntia.gov/software/high-frequency/voacap-propagation-model/" rel="noopener noreferrer">NTIA/ITS</a>, USA),
        based on the{' '}
        <a href="https://github.com/VE3NEA/DVOACAP" rel="noopener noreferrer">DVOACAP</a> version by Alex Shovkoplyas (VE3NEA), ported to
        TypeScript. DVOACAP code under the MIT licence.
      </li>
      <li>
        <strong>Ionospheric and radio noise maps:</strong> CCIR and NTIA/ITS coefficients included in the VOACAP
        distribution.
      </li>
      <li>
        <strong>Radiation patterns of transmitting antennas: ITU</strong> (International Telecommunication Union),
        Recommendation ITU-R BS.705-2, <a href="https://www.itu.int/rec/R-REC-BS.705/en" rel="noopener noreferrer">itu.int</a>.
      </li>
      <li>
        <strong>Places in the search: GeoNames</strong>, <a href="https://www.geonames.org/" rel="noopener noreferrer">geonames.org</a>, licence{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>.
      </li>
      <li>
        <strong>Map: Natural Earth</strong> (public domain), <a href="https://www.naturalearthdata.com/" rel="noopener noreferrer">naturalearthdata.com</a>, through the{' '}
        <a href="https://github.com/topojson/world-atlas" rel="noopener noreferrer">world-atlas</a> package.
      </li>
      <li>
        <strong>Time zones:</strong> <a href="https://github.com/photostructure/tz-lookup" rel="noopener noreferrer">tz-lookup</a> (CC0), with boundaries from{' '}
        <a href="https://github.com/evansiroky/timezone-boundary-builder" rel="noopener noreferrer">timezone-boundary-builder</a> (data ©{' '}
        <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer">OpenStreetMap</a> contributors, <a href="https://opendatacommons.org/licenses/odbl/" rel="noopener noreferrer">ODbL</a>), and the{' '}
        <a href="https://www.iana.org/time-zones" rel="noopener noreferrer">IANA time zone database</a> (public domain).
      </li>
      <li>
        <strong>Flags:</strong> <a href="https://github.com/talkjs/country-flag-emoji-polyfill" rel="noopener noreferrer">Twemoji Country Flags</a> font (
        <a href="https://github.com/twitter/twemoji" rel="noopener noreferrer">Twemoji</a> graphics © Twitter, <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>).
      </li>
    </ul>
  );
}

export function Credits() {
  switch (lang) {
    case 'es':
      return <CreditsEs />;
    case 'en':
      return <CreditsEn />;
  }
}
