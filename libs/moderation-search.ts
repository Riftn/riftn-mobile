type Action = {
  action: string;
  actor_wallet_address: string | null;
  target_wallet_address: string | null;
  created_at: string;
};

export type LogPeriod = 'all' | 'today' | 'week';
export const periods: LogPeriod[] = ['all', 'today', 'week'];

export function logDate(date: Date): string {
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function shortWallet(address: string): string {
  return address.length > 14 ? address.slice(0, 6) + '…' + address.slice(-5) : address;
}

// Build once per filter change. Compare local calendar days, including across clock changes.
export function actionMatcher(query: string, person: string, period: LogPeriod, now = new Date()) {
  const first = new Date(now);
  if (period === 'week') first.setDate(first.getDate() - 6);
  const from = logDate(first);
  const through = logDate(now);
  const wallet = person.toLowerCase();
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return (entry: Action, verb: string) => {
    const actor = entry.actor_wallet_address?.toLowerCase() ?? '';
    const target = entry.target_wallet_address?.toLowerCase() ?? '';
    if (wallet && actor !== wallet && target !== wallet) return false;
    const day = logDate(new Date(entry.created_at));
    if (period !== 'all' && (!day || day < from || day > through)) return false;
    // Keep message bodies, restriction reasons and private settings out of search.
    const action = entry.action.toLowerCase();
    const text = [actor, target, action, action.replace(/_/g, ' '), verb.toLowerCase(), day].join(' ');
    return terms.every(term => term.includes('_') ? action === term : text.includes(term));
  };
}

const labels = {
  en: ['Action, wallet or YYYY-MM-DD', 'Any date', 'Today', 'Last 7 days', 'Clear filters', 'Filter by this person', 'Matching recent actions', 'Load older actions'],
  es: ['Acción, cartera o AAAA-MM-DD', 'Cualquier fecha', 'Hoy', 'Últimos 7 días', 'Borrar filtros', 'Filtrar por esta persona', 'Acciones recientes coincidentes', 'Cargar acciones anteriores'],
  fr: ['Action, portefeuille ou AAAA-MM-JJ', 'Toutes dates', 'Aujourd’hui', '7 derniers jours', 'Effacer les filtres', 'Filtrer par cette personne', 'Résultats parmi les actions récentes', 'Charger les actions plus anciennes'],
  nl: ['Actie, wallet of JJJJ-MM-DD', 'Alle datums', 'Vandaag', 'Afgelopen 7 dagen', 'Filters wissen', 'Filter op deze persoon', 'Gevonden recente acties', 'Oudere acties laden'],
  tr: ['İşlem, cüzdan veya YYYY-AA-GG', 'Tüm tarihler', 'Bugün', 'Son 7 gün', 'Filtreleri temizle', 'Bu kişiye göre filtrele', 'Eşleşen son işlemler', 'Daha eski işlemleri yükle'],
  ar: ['إجراء أو محفظة أو YYYY-MM-DD', 'كل التواريخ', 'اليوم', 'آخر 7 أيام', 'مسح الفلاتر', 'تصفية حسب هذا الشخص', 'الإجراءات الأخيرة المطابقة', 'تحميل الإجراءات الأقدم'],
} as const;

export function logLabels(language = 'en') {
  const code = language.toLowerCase().slice(0, 2);
  const [search, all, today, week, clear, byPerson, matches, older] =
    Object.prototype.hasOwnProperty.call(labels, code) ? labels[code as keyof typeof labels] : labels.en;
  return { search, all, today, week, clear, byPerson, matches, older };
}
