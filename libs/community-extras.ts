import { CHAT_LIMIT, cleanLinks } from './community-tools';

const labels = {
  en: ['Quote', 'Remove tracking tags on send', 'Games in common', 'One player per line, separate games with commas', 'No games in common', 'Share times', 'Enter one local time per line (YYYY-MM-DD HH:MM)', 'Writing sprint', 'words', 'Stop', 'Done', 'Task list', 'Search saved items', 'Leave after', 'Cancel timer', 'Save template', 'Next week', 'Use template', 'Remove', 'Local templates · no covers or fees', 'Edit'],
  es: ['Citar', 'Quitar rastreadores al enviar', 'Juegos en común', 'Un jugador por línea, separa juegos con comas', 'No hay juegos en común', 'Compartir horarios', 'Una hora local por línea (AAAA-MM-DD HH:MM)', 'Sesión de escritura', 'palabras', 'Detener', 'Listo', 'Lista de tareas', 'Buscar guardados', 'Salir después de', 'Cancelar temporizador', 'Guardar plantilla', 'Semana siguiente', 'Usar plantilla', 'Eliminar', 'Plantillas locales · sin portadas ni tarifas', 'Editar'],
  fr: ['Citer', 'Retirer les traceurs à l’envoi', 'Jeux en commun', 'Un joueur par ligne, séparez les jeux par des virgules', 'Aucun jeu en commun', 'Partager les horaires', 'Une heure locale par ligne (AAAA-MM-JJ HH:MM)', 'Session d’écriture', 'mots', 'Arrêter', 'Terminé', 'Liste des tâches', 'Rechercher dans les favoris', 'Quitter après', 'Annuler le minuteur', 'Enregistrer le modèle', 'Semaine suivante', 'Utiliser le modèle', 'Supprimer', 'Modèles locaux · sans images ni tarifs', 'Modifier'],
  nl: ['Citeren', 'Tracking verwijderen bij verzenden', 'Gedeelde spellen', 'Eén speler per regel, scheid spellen met komma’s', 'Geen gedeelde spellen', 'Tijden delen', 'Eén lokale tijd per regel (JJJJ-MM-DD UU:MM)', 'Schrijfsprint', 'woorden', 'Stoppen', 'Klaar', 'Takenlijst', 'Opgeslagen items zoeken', 'Vertrekken na', 'Timer annuleren', 'Sjabloon opslaan', 'Volgende week', 'Sjabloon gebruiken', 'Verwijderen', 'Lokale sjablonen · zonder omslag en kosten', 'Bewerken'],
  tr: ['Alıntıla', 'Gönderirken izleme etiketlerini kaldır', 'Ortak oyunlar', 'Her satıra bir oyuncu yazın, oyunları virgülle ayırın', 'Ortak oyun yok', 'Saatleri paylaş', 'Her satıra bir yerel saat girin (YYYY-AA-GG SS:DD)', 'Yazma süresi', 'kelime', 'Durdur', 'Bitti', 'Görev listesi', 'Kayıtlarda ara', 'Otomatik ayrıl', 'Zamanlayıcıyı iptal et', 'Şablonu kaydet', 'Gelecek hafta', 'Şablonu kullan', 'Kaldır', 'Yerel şablonlar · kapak ve ücret yok', 'Düzenle'],
  ar: ['اقتباس', 'إزالة علامات التتبع عند الإرسال', 'ألعاب مشتركة', 'لاعب في كل سطر مع فصل الألعاب بفواصل', 'لا توجد ألعاب مشتركة', 'مشاركة الأوقات', 'وقت محلي لكل سطر (YYYY-MM-DD HH:MM)', 'جلسة كتابة', 'كلمة', 'إيقاف', 'تم', 'قائمة المهام', 'البحث في المحفوظات', 'المغادرة بعد', 'إلغاء المؤقت', 'حفظ القالب', 'الأسبوع التالي', 'استخدام القالب', 'إزالة', 'قوالب محلية دون صور أو رسوم', 'تعديل'],
};

export function roomLabels(language = 'en') {
  const code = language.toLowerCase().split(/[-_]/)[0];
  const [quote, privacy, games, gameHint, none, times, timeHint, sprint, words, stop, done, tasks, find, leave, cancel, save, week, use, remove, local, edit] =
    Object.prototype.hasOwnProperty.call(labels, code) ? labels[code as keyof typeof labels] : labels.en;
  return { quote, privacy, games, gameHint, none, times, timeHint, sprint, words, stop, done, tasks, find, leave, cancel, save, week, use, remove, local, edit };
}

export function outgoing(text: string, enabled: boolean) {
  const value = text.trim();
  return enabled && !value.includes('```') ? cleanLinks(value) : value;
}

export function quoteDraft(draft: string, author: string, body: string) {
  // Avoid re-notifying people mentioned in a quote or turning it into a command.
  const plain = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/@/g, '＠');
  const message = plain(body);
  if (!message) return null;
  const excerpt = message.length > 360 ? message.slice(0, 360).replace(/[\uD800-\uDBFF]$/, '') + '…' : message;
  const value = '> ' + (plain(author) ? plain(author) + ' · ' : '') + excerpt + '\n' + draft;
  return value.length <= CHAT_LIMIT ? value : null;
}

export function sharedGames(draft: string) {
  const rows = draft.trim().split(/\r?\n/).filter(s => s.trim());
  if (rows.length < 2 || rows.length > 32) return null;
  const games = rows.map(row => row.split(/[,،]/).map(s => s.trim()).filter(Boolean));
  if (games.some(row => !row.length || row.length > 100)) return null;
  const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  const sets = games.slice(1).map(row => new Set(row.map(key)));
  const matches = new Map<string, string>();
  for (const game of games[0]) {
    const id = key(game);
    if (!matches.has(id) && sets.every(set => set.has(id))) matches.set(id, game);
  }
  return [...matches.values()];
}

export function availableTimes(draft: string) {
  const rows = draft.trim().split(/\r?\n/);
  if (rows.length > 6) return null;
  const times = new Set<string>();
  for (const row of rows) {
    const match = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)$/.exec(row.trim());
    if (!match) return null;
    const [y, month, day, h, m] = match.slice(1).map(Number);
    const date = new Date(y, month - 1, day, h, m);
    if (date.getFullYear() !== y || date.getMonth() !== month - 1 || date.getDate() !== day ||
        date.getHours() !== h || date.getMinutes() !== m) return null;
    times.add(date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC');
  }
  return [...times].sort().map((time, i) => ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'][i] + ' ' + time).join('\n');
}

export function countWords(value: string) {
  return value.match(/\S+/g)?.length ?? 0;
}

export function nextWeek(date: Date) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + 7);
  return next;
}

export function remainingTime(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
