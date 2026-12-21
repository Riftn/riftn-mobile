import { localSuggestions } from './community-sessions';
import { toolCopy } from './community-tools';
import { formatCount } from './format-count';
import { sharedGames } from './community-extras';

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
export type Choices = { times: boolean; rows: Choice[]; single?: boolean };

const ballotCopy = {
  en: ['Single choice', 'Game night vote', 'Choose one. Changing your vote replaces it. Reactions are visible. Multiple marks do not count.', 'Enter 2–6 choices under 900 characters in total.'],
  es: ['Voto único', 'Votar por un juego', 'Elige una opción. Puedes cambiarla. Las reacciones son visibles. Los votos múltiples no cuentan.', 'Escribe de 2 a 6 opciones con menos de 900 caracteres en total.'],
  fr: ['Choix unique', 'Vote pour un jeu', 'Un seul choix, modifiable. Les réactions sont visibles. Les votes multiples ne comptent pas.', 'Saisissez 2 à 6 choix en moins de 900 caractères au total.'],
  nl: ['Eén keuze', 'Stem op een spel', 'Kies één optie. Je kunt je stem wijzigen. Reacties zijn zichtbaar. Meerdere stemmen tellen niet mee.', 'Voer 2 tot 6 keuzes in met samen minder dan 900 tekens.'],
  tr: ['Tek seçim', 'Oyun oylaması', 'Bir seçenek seç. Oyunu değiştirebilirsin. Tepkiler görünür. Birden fazla seçim sayılmaz.', 'Toplamda 900 karakterden kısa 2–6 seçenek gir.'],
  ar: ['اختيار واحد', 'تصويت للألعاب', 'اختر خيارًا واحدًا. يمكنك تغيير صوتك. التفاعلات مرئية ولا تُحتسب الاختيارات المتعددة.', 'أدخل من خيارين إلى ستة خيارات بأقل من ٩٠٠ حرف إجمالًا.'],
};

export function ballotLabels(language: string) {
  const code = language.toLowerCase().split(/[-_]/)[0];
  const [single, games, hint, invalid] = Object.prototype.hasOwnProperty.call(ballotCopy, code)
    ? ballotCopy[code as keyof typeof ballotCopy] : ballotCopy.en;
  return { single, games, hint, invalid };
}

const singleHeadings = new Set(Object.values(ballotCopy).flatMap(([single, games]) =>
  ['🗳️ ' + single, '🗳️ 🎮 ' + games]));

export function singleBallot(draft: string, language: string, games = false) {
  const labels = ballotLabels(language);
  const items = games ? sharedGames(draft) :
    [...new Set(draft.split(/[|\n]/).map(s => s.trim()).filter(Boolean))];
  if (!items || items.length < 2 || items.length > voteKeys.length) return null;
  const heading = games ? '🎮 ' + labels.games : labels.single;
  const text = ['🗳️ ' + heading, ...items.map((item, i) => voteKeys[i] + ' ' + item)].join('\n');
  return text.length <= 900 ? text : null;
}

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
  const single = singleHeadings.has(heading);
  if ((!single && !headings.has(heading)) || lines.length < 2 || lines.length > voteKeys.length) return null;
  const rows: Choice[] = [];
  for (const [i, line] of lines.entries()) {
    const key = voteKeys[i];
    const label = line.slice(key.length + 1).trim();
    if (!line.startsWith(key + ' ') || !label || rows.some(row => row.label === label)) return null;
    rows.push({ key, label });
  }
  return { times: false, rows, ...(single ? { single } : {}) };
}

// Keep a change of choice in one reaction write. Do not touch unrelated emoji or other voters.
export function moveChoice(reactions: Record<string, string[]>, text: string, emoji: string, address: string) {
  if (!text?.startsWith('🗳️ ') || !voteKeys.includes(emoji)) return reactions;
  const ballot = parseChoices(text, 'en');
  if (!ballot?.single || !ballot.rows.some(row => row.key === emoji)) return reactions;
  const next = { ...reactions };
  for (const { key } of ballot.rows) {
    if (key === emoji || !Array.isArray(next[key])) continue;
    next[key] = next[key].filter(id => typeof id !== 'string' || id.trim().toLowerCase() !== address.toLowerCase());
    if (!next[key].length) delete next[key];
  }
  return next;
}

// The other options of a single-choice ballot, so the server can move a vote in one atomic write.
export function choiceClears(text: string, emoji: string): string[] {
  if (!text?.startsWith('🗳️ ') || !voteKeys.includes(emoji)) return [];
  const ballot = parseChoices(text, 'en');
  if (!ballot?.single || !ballot.rows.some(row => row.key === emoji)) return [];
  return ballot.rows.map(row => row.key).filter(key => key !== emoji);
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
  const multiples = new Set<string>();
  const votesByRow = options.rows.map(row => {
    const values = reactions?.[row.key];
    const voters = new Set<string>();
    if (Array.isArray(values)) {
      for (const member of values) {
        if (typeof member !== 'string' || !member.trim()) continue;
        const id = member.trim().toLowerCase();
        if (voters.has(id)) continue;
        if (options.single && everyone.has(id)) multiples.add(id);
        voters.add(id);
        everyone.add(id);
      }
    }
    return voters;
  });
  const rows = options.rows.map((row, i) => {
    const voters = votesByRow[i];
    let votes = voters.size;
    if (multiples.size) for (const id of voters) if (multiples.has(id)) votes--;
    return { ...row, mine: !!address && voters.has(address.toLowerCase()), votes };
  });
  const total = everyone.size - multiples.size;
  const single = options.single ? ballotLabels(language) : null;
  return { rows, total, hint: single?.hint ?? hint, hide, title: options.times ? times : single?.single ?? view,
    summary: people + ' · ' + formatCount(total) };
}
