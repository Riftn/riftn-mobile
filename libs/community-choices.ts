import { localSuggestions } from './community-sessions';
import { toolCopy } from './community-tools';
import { formatCount } from './format-count';

const copy = {
  en: ['View choices', 'Local times', 'People', 'Choose any. Reactions are visible to the room.', 'Hide choices'],
  fr: ['Voir les choix', 'Heures locales', 'Participants', 'Plusieurs choix possibles. Les réactions sont visibles dans le salon.', 'Masquer les choix'],
  es: ['Ver opciones', 'Horas locales', 'Participantes', 'Elige varias opciones. La sala puede ver las reacciones.', 'Ocultar opciones'],
  nl: ['Opties bekijken', 'Lokale tijden', 'Deelnemers', 'Meerdere keuzes mogelijk. De kamer kan je reacties zien.', 'Opties verbergen'],
  ar: ['عرض الخيارات', 'الأوقات المحلية', 'المشاركون', 'يمكنك اختيار أكثر من إجابة. ردود الفعل مرئية للغرفة.', 'إخفاء الخيارات'],
  tr: ['Seçenekleri göster', 'Yerel saatler', 'Katılımcılar', 'Birden çok seçim yapabilirsin. Tepkiler odadakilere görünür.', 'Seçenekleri gizle'],
};

const headings = new Set(Object.keys(copy).map(lang => '🗳️ ' + toolCopy(lang).vote));
const voteKeys = ['🔥', '❤️', '😂', '👀', '💯', '🙌'];
export type Choice = { key: string; label: string };
export type Choices = { times: boolean; rows: Choice[] };

export function parseChoices(text: string, language: string): Choices | null {
  if (!text || text.length > 900) return null;
  if (text.startsWith('1️⃣ ')) {
    const local = localSuggestions(text, language);
    if (!local) return null;
    return { times: true, rows: local.split('\n').map(line => {
      const first = line.indexOf(' ');
      return { key: line.slice(0, first), label: line.slice(first + 1) };
    }) };
  }
  if (!text.startsWith('🗳️ ')) return null;
  const [heading, ...lines] = text.split(/\r?\n/);
  if (!headings.has(heading) || lines.length < 2 || lines.length > voteKeys.length) return null;
  const rows: Choice[] = [];
  for (const [i, line] of lines.entries()) {
    const key = voteKeys[i];
    const label = line.slice(key.length + 1).trim();
    if (!line.startsWith(key + ' ') || !label || rows.some(row => row.label === label)) return null;
    rows.push({ key, label });
  }
  return { times: false, rows };
}

// A channel can keep the default member send permission even when only admins post.
export function canRespondToChoices(canSend: boolean, readOnlyChannel: boolean, address?: string | null) {
  return canSend && !readOnlyChannel && !!address?.trim();
}

export interface ChoiceProps {
  options: Choices;
  language: string;
  reactions?: Record<string, string[]> | null;
  address?: string | null;
  respond?: (emoji: string) => void;
}

export function results({ options, language, reactions, address }: ChoiceProps) {
  const code = language.toLowerCase().split(/[-_]/)[0];
  const [view, times, people, hint, hide] = Object.prototype.hasOwnProperty.call(copy, code)
    ? copy[code as keyof typeof copy] : copy.en;
  const everyone = new Set<string>();
  const rows = options.rows.map(row => {
    const values = reactions?.[row.key];
    const voters = new Set<string>();
    if (Array.isArray(values)) {
      for (const member of values) {
        if (typeof member !== 'string' || !member.trim()) continue;
        const id = member.trim().toLowerCase();
        voters.add(id);
        everyone.add(id);
      }
    }
    return { ...row, mine: !!address && voters.has(address.toLowerCase()), votes: voters.size };
  });
  const total = everyone.size;
  return { rows, total, hint, hide, title: options.times ? times : view,
    summary: people + ' · ' + formatCount(total) };
}
