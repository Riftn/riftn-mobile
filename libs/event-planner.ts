import { canPlan, type EventTime } from './community-calendar';

const strings = {
  en: ['Plan my calendar', 'Select free public events. This won’t change your RSVP.', 'Include event titles', 'Export calendar', 'Overlaps another selection', 'Clear', 'Show more', 'Close', 'One hour if no end time is listed.'],
  es: ['Planificar mi calendario', 'Elige eventos públicos gratuitos. Tu asistencia no cambiará.', 'Incluir títulos', 'Exportar calendario', 'Coincide con otra selección', 'Borrar', 'Ver más', 'Cerrar', 'Una hora si no se indica la hora final.'],
  fr: ['Planifier mon agenda', 'Choisissez des événements publics gratuits. Vos réponses restent inchangées.', 'Inclure les titres', 'Exporter le calendrier', 'Chevauche un autre événement choisi', 'Effacer', 'Voir plus', 'Fermer', 'Une heure si la fin est inconnue.'],
  nl: ['Mijn agenda plannen', 'Kies gratis openbare evenementen. Je aanmelding blijft ongewijzigd.', 'Titels opnemen', 'Agenda exporteren', 'Overlapt een andere keuze', 'Wissen', 'Meer tonen', 'Sluiten', 'Eén uur als de eindtijd ontbreekt.'],
  tr: ['Takvimimi planla', 'Ücretsiz herkese açık etkinlikleri seç. Katılım yanıtın değişmez.', 'Başlıkları ekle', 'Takvimi dışa aktar', 'Başka bir seçimle çakışıyor', 'Temizle', 'Daha fazla göster', 'Kapat', 'Bitiş saati yoksa bir saat ayrılır.'],
  ar: ['تخطيط تقويمي', 'اختر فعاليات عامة مجانية. لن تتغير حالة حضورك.', 'تضمين العناوين', 'تصدير التقويم', 'يتداخل مع اختيار آخر', 'مسح', 'عرض المزيد', 'إغلاق', 'المدة ساعة إذا لم يُحدد وقت النهاية.'],
  ku: ['Salnameya min plan bike', 'Çalakiyên giştî yên belaş hilbijêre. Ev bersiva te ya beşdarbûnê naguherîne.', 'Sernavên çalakiyan jî têxe', 'Salnameyê derxîne', 'Bi hilbijartineke din re li hev tê', 'Paqij bike', 'Zêdetir nîşan bide', 'Bigire', 'Heke dema dawiyê nehatibe nivîsandin, demjimêrek e.'],
};

export function plannerLabels(language: string) {
  const code = language.toLowerCase().split(/[-_]/)[0];
  const [title, hint, titles, save, overlap, clear, more, close, duration] =
    Object.prototype.hasOwnProperty.call(strings, code) ? strings[code as keyof typeof strings] : strings.en;
  return { title, hint, titles, save, overlap, clear, more, close, duration };
}

export function planEvents(events: readonly EventTime[], selected: ReadonlySet<number>, now = new Date()) {
  const seen = new Set<number>();
  const eligible = events.filter(event => {
    if (!canPlan(event, now) || seen.has(event.event_number)) return false;
    seen.add(event.event_number);
    return true;
  }).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const conflicts = new Set<number>();
  let furthest = -Infinity;
  let previous = 0;
  let count = 0;
  for (const event of eligible) {
    if (!selected.has(event.event_number)) continue;
    count++;
    const start = Date.parse(event.starts_at);
    const end = event.ends_at ? Date.parse(event.ends_at) : start + 3600000;
    if (start < furthest) {
      conflicts.add(previous);
      conflicts.add(event.event_number);
    }
    if (end > furthest) {
      previous = event.event_number;
      furthest = end;
    }
  }
  return { eligible, count, conflicts };
}

export function togglePlan(selection: ReadonlySet<number>, id: number) {
  const next = new Set(selection);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function localRange(event: EventTime, language: string) {
  const locale = /^[a-z]{2,3}(-[a-z]{2})?$/i.test(language) ? language : 'en';
  const start = new Date(event.starts_at);
  const end = new Date(event.ends_at ?? start.getTime() + 3600000);
  const fmt = { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } as const;
  const full = { ...fmt, month: 'short', day: 'numeric', year: 'numeric' } as const;
  return start.toLocaleString(locale, full) + ' – ' +
    end.toLocaleString(locale, start.toDateString() === end.toDateString() ? fmt : full);
}
