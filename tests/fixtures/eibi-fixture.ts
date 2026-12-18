/** Small synthetic fixture in EiBi format (not real schedule data), shared by several tests. */
export const CSV = [
  'kHz:75;Time(UTC):93;Days:59;ITU:49;Station:201;Lng:49;Target:62;Remarks:135;P:35;Start:60;Stop:60;',
  '9650;2200-2300;;ROU;Radio Romania Int.;S;SAm;/D-n;1;;',
  '9650;2200-2300;;ROU;Radio Romania Int.;S;SAm;/D-n;1;;', // exact duplicate
  '11735;0000-2400;;KRE;Voice of Korea;S;LAm;k;1;;[1126]',
  '6000;2300-0100;Mo-Fr;CUB;Radio Habana Cuba;S;CAm;;1;0111;2802',
  '4775;0900-1100;;PRU;Radio Tarma;S;PRU;;1;;',
  '5000;0000-2400;;ARG;LOL Buenos Aires;-TS;SAm;;1;;',
  '5835;0000-2400;;ARG;Radio Fantasma;S;SAm;xx;1;;', // site explicitly unknown
  '3955;2100-0459;;D;Channel 292;D,E;Eu;n;5;;', // summer-only variant: skipped in a B season
  '3955;2200-0459;;D;Channel 292;D,E;Eu;n;4;;', // winter-only variant: kept in a B season
  '7000;0000-2400;;XUU;Mystery;E;Eu;;8;;', // inactive
  '153;0000-2400;;D;Longwave;D;Eu;;1;;', // below range
].join('\r\n');

export const README = `How to use EiBi frequency lists.
D) Codes used.
   I)   Language codes.
   II)  Country codes.
   III) Target-area codes.
   IV)  Transmitter-site codes.

   I) Language codes.

   E     English: UK (60m), USA (225m), India (200m), others            [eng]
   S     Spanish/Castellano: Spain (30m), Latin America (336m)         [spa]
   -TS   Time Signal Station

   II) Country codes.
   ARG  Argentina
   CUB  Cuba
   D    Germany
   KRE  Korea, North (Democratic People's Republic)
   PRU  Peru
   ROU  Romania
   CLA  Clandestine stations *

   III) Target-area codes.
   SAm - South America
   Eu  - Europe (often including North Africa/Middle East)

   IV) Transmitter site codes.
   ARG: b-Buenos Aires 34S37'19"-58W21'18"
        mp-Mar del Plata, Prov. Buenos Aires 38S03-57W32
   CUB: Bauta 22N57-82W33
   D:   n-Nauen 52N38'55"-12E54'33"
        w-Wertachtal 48N05'13"-10E41'42"
   KRE: c-Chongjin 41N47-129E43
        k-Kujang 40N05-126E05
   PRU: Tarma 11S25-75W41
   ROU: Tiganesti 44N45-26E05 except:
        s-Saftica 44N38-27E05
`;

