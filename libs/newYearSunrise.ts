/**
 * When the sun comes up on 1 January, to the half hour, guessed from the
 * device's time zone alone: nobody is asked where they are. Worked out from the
 * place each zone is named after. The website keeps the same table (src/lib/new-year-sunrise.ts).
 */
const USUAL: Record<string, string> = { Africa: '6:00', America: '6:30', Antarctica: '5:00', Arctic: '11:30', Asia: '6:30', Atlantic: '8:00', Australia: '6:00', Europe: '8:00', Indian: '5:30', Pacific: '6:00' };
/** Zones that differ from the rest of their part of the world. */
const PLACES: Record<string, string> = {
  '4:00': 'Antarctica/Macquarie,Palmer Atlantic/South_Georgia',
  '4:30': 'Atlantic/Stanley Indian/Kerguelen',
  '5:00': 'Africa/Blantyre,Maputo,Maseru,Mbabane America/Argentina/Ushuaia,Bahia,Campo_Grande,Maceio,Recife,Rio_Branco Australia/Brisbane,Eucla,Perth Pacific/Efate,Noumea',
  '5:30': 'Africa/Gaborone,Harare,Johannesburg,Lusaka,Sao_Tome America/Argentina/Buenos_Aires,Argentina/Rio_Gallegos,Buenos_Aires,Cuiaba,Eirunepe,Fortaleza,Montevideo,Punta_Arenas,Sao_Paulo Asia/Jakarta,Jayapura,Pontianak Australia/Hobart,Lindeman,Lord_Howe Pacific/Fiji,Gambier,Marquesas,Tahiti,Wallis',
  '6:00': 'America/Araguaina,Asuncion,Belem,Boa_Vista,Bogota,Costa_Rica,Coyhaique,Guyana,La_Paz,Lima,Managua,Manaus,Noronha,Porto_Velho,Tegucigalpa Asia/Ho_Chi_Minh,Makassar,Saigon Atlantic/St_Helena Indian/Comoro,Mahe,Maldives',
  '6:30': 'Africa/Abidjan,Addis_Ababa,Djibouti,Douala,Khartoum,Libreville,Malabo,Nairobi,Ndjamena,Ouagadougou Australia/Darwin Pacific/Bougainville,Guam,Kanton,Kiritimati,Kosrae,Pohnpei,Ponape,Saipan,Tarawa',
  '7:00': 'Africa/Asmara,Asmera,Bamako,Cairo,Conakry,Freetown,Kampala,Lagos,Monrovia,Niamey,Porto-Novo America/Aruba,Caracas,Cayman,Ciudad_Juarez,Curacao,Indiana/Knox,Indiana/Tell_City,Kralendijk,Los_Angeles,Mazatlan,Mexico_City,Nassau,Paramaribo,Puerto_Rico,Santo_Domingo,St_Thomas,Tijuana,Tortola Asia/Baghdad,Dubai,Famagusta,Hong_Kong,Kabul,Kathmandu,Katmandu,Macau,Muscat,Nicosia,Shanghai,Singapore,Tehran,Thimphu,Tokyo Atlantic/Cape_Verde Europe/Malta,Podgorica,Skopje,Tirane Indian/Chagos Pacific/Honolulu,Kwajalein,Majuro,Nauru',
  '7:30': 'Africa/Banjul,Bissau,Casablanca,Dakar,El_Aaiun,Nouakchott,Tunis America/Bahia_Banderas,Cancun,Chicago,Denver,Glace_Bay,Hermosillo,Matamoros,Menominee,Monterrey,New_York,Phoenix Asia/Almaty,Amman,Damascus,Dushanbe,Karachi,Kuala_Lumpur,Urumqi Atlantic/Bermuda Europe/Athens,Belgrade,Bratislava,Budapest,Ljubljana,Rome,San_Marino,Sarajevo,Vatican,Zagreb Pacific/Easter,Midway,Wake',
  '8:00': 'Africa/Algiers,Tripoli America/Blanc-Sablon,Chihuahua,Detroit,Halifax,Havana,Indiana/Indianapolis,Indiana/Marengo,Indiana/Petersburg,Indiana/Vevay,Indiana/Vincennes,Indiana/Winamac,Indianapolis,Kentucky/Louisville,Kentucky/Monticello,Louisville,Metlakatla,Moncton,Ojinaga,St_Johns,Toronto Asia/Baku,Pyongyang,Samarkand,Seoul,Tashkent',
  '8:30': 'Africa/Ceuta America/Boise,Creston,Goose_Bay,Miquelon,North_Dakota/Beulah,North_Dakota/Center,North_Dakota/New_Salem,Sitka Asia/Ashgabat,Bishkek,Hovd,Qyzylorda,Tbilisi,Ulaanbaatar,Vladivostok,Yerevan Europe/Andorra,Astrakhan,Berlin,Copenhagen,Dublin,Gibraltar,Isle_of_Man,Istanbul,Kirov,Luxembourg,Madrid,Paris,Simferopol,Stockholm,Vilnius',
  '9:00': 'America/Atikokan,Coral_Harbour,Juneau,Regina,Swift_Current,Vancouver Asia/Aqtobe,Irkutsk,Qostanay,Sakhalin Europe/Amsterdam,Brussels,Kaliningrad,Moscow,Riga,Samara,Saratov,Ulyanovsk',
  '9:30': 'America/Dawson_Creek,Iqaluit,Rankin_Inlet,Winnipeg,Yakutat Asia/Aqtau,Atyrau,Barnaul,Chita,Kamchatka,Khandyga,Krasnoyarsk,Novokuznetsk,Omsk,Oral,Yakutsk,Yekaterinburg Europe/Helsinki,Mariehamn,Minsk,Oslo,Tallinn',
  '10:00': 'America/Adak,Anchorage,Edmonton,Fort_Nelson Asia/Anadyr,Magadan,Novosibirsk,Tomsk Atlantic/Faeroe,Faroe',
  '10:30': 'Asia/Ust-Nera',
  '11:00': 'America/Whitehorse',
  '11:30': 'America/Cambridge_Bay,Danmarkshavn,Dawson,Godthab,Inuvik,Nome,Nuuk,Resolute,Scoresbysund,Thule Asia/Srednekolymsk Atlantic/Reykjavik',
};
const UNKNOWN = '7:00';

/** Minutes after midnight, on that zone's own clock. */
export function newYearSunrise(zone: string): number {
  const cut = zone.indexOf('/');
  const area = zone.slice(0, cut);
  const place = zone.slice(cut + 1);
  let time = USUAL[area] ?? UNKNOWN;
  for (const [at, list] of Object.entries(PLACES)) {
    const names = list.split(' ').find(part => part.startsWith(`${area}/`));
    if (names?.slice(area.length + 1).split(',').includes(place)) time = at;
  }
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

let here: number | undefined;
/** The same, for this device. */
export function sunriseHere(): number {
  if (here === undefined) {
    let zone = '';
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''; } catch { /* no zone: the usual hour */ }
    here = newYearSunrise(zone);
  }
  return here;
}
