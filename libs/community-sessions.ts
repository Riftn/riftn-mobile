import { CHAT_LIMIT } from './community-tools';
import { quoteDraft, roomLabels } from './community-extras';

const translations = {
  en: ['Quote with link', 'Invite to a writing sprint', 'Reply to join', 'Join sprint', 'Sprint ended', 'Your local time', 'Export upcoming free events', 'Calendar saved', 'Could not save calendar'],
  es: ['Citar con enlace', 'Invitar a escribir', 'Responde para unirte', 'Unirme a la sesión', 'Sesión terminada', 'Tu hora local', 'Exportar próximos eventos gratuitos', 'Calendario guardado', 'No se pudo guardar el calendario'],
  fr: ['Citer avec un lien', 'Inviter à une session d’écriture', 'Répondez pour participer', 'Rejoindre la session', 'Session terminée', 'Heure locale', 'Exporter les événements gratuits à venir', 'Calendrier enregistré', 'Impossible d’enregistrer le calendrier'],
  nl: ['Citeren met link', 'Uitnodigen voor een schrijfsprint', 'Antwoord om mee te doen', 'Meedoen aan sprint', 'Sprint afgelopen', 'Je lokale tijd', 'Komende gratis evenementen exporteren', 'Agenda opgeslagen', 'Agenda opslaan mislukt'],
  tr: ['Bağlantıyla alıntıla', 'Yazma oturumuna davet et', 'Katılmak için yanıtla', 'Oturuma katıl', 'Oturum bitti', 'Yerel saatin', 'Yaklaşan ücretsiz etkinlikleri dışa aktar', 'Takvim kaydedildi', 'Takvim kaydedilemedi'],
  ar: ['اقتباس مع رابط', 'دعوة لجلسة كتابة', 'رد للانضمام', 'انضم للجلسة', 'انتهت الجلسة', 'توقيتك المحلي', 'تصدير الفعاليات المجانية القادمة', 'تم حفظ التقويم', 'تعذر حفظ التقويم'],
};

export function sessionLabels(language = 'en') {
  const code = language.toLowerCase().split(/[-_]/)[0];
  const [linked, invite, reply, join, ended, local, download, saved, failed] =
    Object.prototype.hasOwnProperty.call(translations, code) ? translations[code as keyof typeof translations] : translations.en;
  return { linked, invite, reply, join, ended, local, download, saved, failed };
}

export function publicRoom(room: { is_private: boolean; entry_price?: string | number | null;
  holder_gate_token?: string | null; subscriber_plan_id?: string | null }) {
  return room.is_private === false && Number(room.entry_price ?? 0) === 0 &&
    !room.holder_gate_token && !room.subscriber_plan_id;
}

export type ReplySource = { text: string; author: string; link: string };

export function linkedDraft(draft: string, reply: ReplySource) {
  if (!reply.link) return null;
  const quote = quoteDraft('', reply.author, reply.text);
  if (!quote) return null;
  const value = quote + reply.link + '\n' + draft;
  return value.length <= CHAT_LIMIT ? value : null;
}

// A plain-text invitation works on older clients. Everyone uses the same UTC finish.
export function sprintInvite(minutes: number, language: string, now: number) {
  const until = new Date(now + minutes * 60000).toISOString().slice(0, 19).replace('T', ' ');
  return '✍️ Riftn · ' + until + ' UTC\n' + roomLabels(language).sprint + ' · ' + sessionLabels(language).reply;
}

function readUTC(value: string) {
  const iso = value.replace(' ', 'T') + 'Z';
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso.slice(0, -1)) ? date : null;
}

export function sprintEnd(text: string, now: number) {
  const match = /^✍️ Riftn · (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) UTC\r?\n([^\r\n]+)$/.exec(text);
  if (!match || !Object.keys(translations).some(lang => roomLabels(lang).sprint + ' · ' + sessionLabels(lang).reply === match[2])) return null;
  const end = readUTC(match[1])?.getTime();
  return end && end > now && end - now <= 25 * 60000 ? end : null;
}

export function localSuggestions(text: string, language: string) {
  const rows = text.split(/\r?\n/);
  if (rows.length > 6) return null;
  const result: string[] = [];
  for (const [i, row] of rows.entries()) {
    const match = /^([1-6]️⃣) (\d{4}-\d\d-\d\d \d\d:\d\d) UTC$/.exec(row);
    if (!match || Number(match[1][0]) !== i + 1) return null;
    const time = readUTC(match[2] + ':00');
    if (!time) return null;
    const format = { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' } as const;
    const locale = /^[a-z]{2,3}(-[a-z]{2})?$/i.test(language) ? language : 'en';
    result.push(match[1] + ' ' + time.toLocaleString(locale, format));
  }
  return result.join('\n');
}
