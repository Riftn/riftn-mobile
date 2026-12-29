/**
 * "1 followers" reads "1 follower".
 *
 * Most lines with a number are written once, for many ("{{views}} views").
 * When the number that lands in one is exactly 1, the words after it lose
 * their plural here, so no screen has to carry a second text for it. Texts
 * with their own `_one` form are already right and pass through unchanged.
 */

/** Words that only drop their last letter. */
const SHORTER: Record<string, string> = {
  fr: 'jours vues publications heures personnes vidéos pages minutes points secondes abonnés messages crédits comptes réponses votes paiements spectateurs images membres couches calques discussions commentaires résultats fractions mots abonnements épisodes moments photos copies likes fichiers offres enchères achats votants reposts codes articles notifications propositions propriétaires détenteurs semaines lectures chapitres invitations participants clips envois éléments parties badges filtres boosts tokens nouveaux niveaux jeux nouvelles totales autres sélectionnés sélectionnées vendus vendues enregistrées planifiées migrées suivis supprimés supprimées restants restantes ajoutés ajoutées vérifiées copiés transférés trouvés trouvées',
  es: 'días vistas horas páginas personas minutos mensajes vídeos videos puntos segundos cuentas créditos votos respuestas chats pujas miembros copias comentarios resultados monedas palabras episodios momentos fotos archivos clips elementos compras votantes carpetas propuestas propietarios semanas capítulos envíos filtros insignias tokens nuevos nuevas seleccionados seleccionadas seguidos seguidas vendidos añadidos guardados guardadas eliminados migrados encontrados encontradas',
  nl: 'likes volgers posts accounts ondertitels platforms boosts houders clips kijkers items reposts tokens chats tips stemmers luisteraars',
  de: 'Likes Videos Fotos Chats Clips Tokens Reposts Personen Stimmen Stunden Minuten Sekunden Nachrichten Antworten Seiten Wochen Dateien',
  it: 'tokens',
  pt: 'dias minutos horas segundos vídeos créditos contas posts comentários resultados membros curtidas pessoas episódios momentos votos respostas pontos propostas pedidos semanas fotos palavras páginas arquivos clipes tokens novos novas selecionados selecionadas salvos migrados',
};

/** Words whose one form is a different word. */
const OTHER: Record<string, string> = {
  fr: 'sont=est ont=a',
  es: 'publicaciones=publicación veces=vez seguidores=seguidor imágenes=imagen fracciones=fracción reproducciones=reproducción republicaciones=republicación visualizaciones=visualización invitaciones=invitación espectadores=espectador meses=mes niveles=nivel totales=total están=está',
  nl: 'dagen=dag mensen=persoon berichten=bericht minuten=minuut weergaven=weergave punten=punt seconden=seconde reacties=reactie betalingen=betaling leden=lid resultaten=resultaat afbeeldingen=afbeelding fracties=fractie munten=munt woorden=woord eigenaren=eigenaar afleveringen=aflevering momenten=moment bestanden=bestand aankopen=aankoop mappen=map meldingen=melding antwoorden=antwoord voorstellen=voorstel maanden=maand weken=week stemmen=stem biedingen=bod zijn=is',
  de: 'Tage=Tag Tagen=Tag Beiträge=Beitrag Beiträgen=Beitrag Aufrufe=Aufruf Punkte=Punkt Konten=Konto Kommentare=Kommentar Ergebnisse=Ergebnis Bilder=Bild Mitglieder=Mitglied Anteile=Anteil Gebote=Gebot Wörter=Wort Monate=Monat Momente=Moment sind=ist',
  it: 'giorni=giorno pagine=pagina minuti=minuto visualizzazioni=visualizzazione messaggi=messaggio ore=ora secondi=secondo crediti=credito punti=punto commenti=commento risultati=risultato membri=membro persone=persona voti=voto risposte=risposta richieste=richiesta immagini=immagine cartelle=cartella settimane=settimana mesi=mese parole=parola frazioni=frazione episodi=episodio momenti=momento spettatori=spettatore elementi=elemento offerte=offerta selezionati=selezionato nuovi=nuovo nuove=nuova totali=totale sono=è',
  pt: 'seguidores=seguidor mensagens=mensagem visualizações=visualização publicações=publicação imagens=imagem frações=fração espectadores=espectador meses=mês reproduções=reprodução republicações=republicação totais=total estão=está',
};

/** English: every plural by its ending, these by name. */
const NAMED: Record<string, string> = { people: 'person', movies: 'movie', cookies: 'cookie' };
const AFTER_ONE: Record<string, string> = { are: 'is', were: 'was', have: 'has', earn: 'earns' };
const NOT_PLURAL = /(?:ss|us|is)$|^(?:accepts|always|as|becomes|belongs|does|exceeds|fps|gas|goes|has|its|keeps|leaves|needs|news|requires|sees|series|stays|takes|thinks|uses|wants|was|yes)$/i;
/** "1 new messages": here the word after it is the one that changes. */
const DESCRIBES = /^(?:active|additional|anonymous|big|blocked|bookmark|follow|full|hidden|locked|more|mutual|new|numeric|open|other|pending|qualifying|saved|scheduled|section|selected|shared|source|text|total|tracked|unread|upcoming|verified|weighted)$/i;

const tables = new Map<string, Map<string, string>>();
function table(language: string): Map<string, string> {
  let words = tables.get(language);
  if (!words) {
    words = new Map();
    for (const word of (SHORTER[language] ?? '').split(' ')) if (word) words.set(word, word.slice(0, -1));
    for (const pair of (OTHER[language] ?? '').split(' ')) if (pair) words.set(pair.split('=')[0], pair.split('=')[1]);
    tables.set(language, words);
  }
  return words;
}

/** Looks a word up as written, then in small letters: a label can start with a capital. */
function find(words: { get(word: string): string | undefined }, word: string): string {
  const hit = words.get(word);
  if (hit) return hit;
  const small = words.get(word.toLowerCase());
  return small ? small[0].toUpperCase() + small.slice(1) : word;
}

const named = new Map(Object.entries(NAMED));
function english(word: string): string {
  const own = find(named, word);
  if (own !== word) return own;
  if (!/^[a-z]{2,}s$/i.test(word) || NOT_PLURAL.test(word)) return word;
  if (/[a-z]{2}ies$/.test(word)) return `${word.slice(0, -3)}y`;
  return word.slice(0, /(?:ch|sh|ss|x)es$/.test(word) ? -2 : -1);
}

export function sayOne(text: string, language: string, values: object | undefined): string {
  if (typeof text !== 'string' || !values || !text.includes('1 ')) return text;
  const base = language.split(/[-_]/)[0];
  if (base !== 'en' && !OTHER[base]) return text;
  if (!Object.values(values).some((value) => value === 1 || value === '1')) return text;
  return text.replace(/(^|[^\d.,:/$€£×])1 ([^\s\d.,;:!?()·]+)(?: ([^\s\d.,;:!?()·]+))?/g, (_all, before: string, first: string, second = '') => {
    let one: string;
    let next: string = second;
    if (base === 'en') {
      one = english(first);
      if (one !== first) next = AFTER_ONE[second] ?? second;
      else if (DESCRIBES.test(first)) next = english(second);
    } else {
      const words = table(base);
      one = find(words, first);
      if (one !== first || first.length > 3) next = second && find(words, second);
    }
    return `${before}1 ${one}${next && ` ${next}`}`;
  });
}
