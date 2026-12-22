type Subject = {
  community_id: string;
  role: string;
  status: string;
  muted_until?: string | null;
  permissions?: Partial<Record<string, boolean>> | null;
};

// The caller also checks rank and restrict_members in the existing member menu.
export function previewAvailable(canRestrict: boolean, communityId: string, subject: Subject) {
  return canRestrict && subject.community_id === communityId && subject.status === 'active'
    && (subject.role === 'member' || subject.role === 'admin');
}

// Explain only the source of a member flag. The existing resolver supplies its value.
export function rightSource(subject: Subject, right: string, now = Date.now()) {
  if (subject.role === 'admin') {
    return typeof subject.permissions?.[right] === 'boolean' ? 'override' : 'defaults';
  }
  if (subject.role === 'member' && subject.muted_until && Date.parse(subject.muted_until) > now
    && ['send_messages', 'send_media', 'embed_links'].includes(right)) return 'mute';
  return 'defaults';
}

const translations = {
  en: ['View permissions', 'Allowed', 'Denied', 'Community default', 'Admin setting', 'Active mute', 'Member permissions only. Channel rules and other restrictions may still apply.'],
  es: ['Ver permisos', 'Permitido', 'Denegado', 'Predeterminado de la comunidad', 'Ajuste de administrador', 'Silencio activo', 'Solo permisos de miembro. Pueden aplicarse reglas del canal y otras restricciones.'],
  fr: ['Voir les autorisations', 'Autorisé', 'Refusé', 'Réglage de la communauté', 'Réglage admin', 'Mise en sourdine', 'Autorisations du membre uniquement. Les règles du salon et autres restrictions peuvent aussi s’appliquer.'],
  nl: ['Rechten bekijken', 'Toegestaan', 'Geweigerd', 'Groepsstandaard', 'Beheerdersinstelling', 'Gedempt', 'Alleen ledenrechten. Kanaalregels en andere beperkingen kunnen ook gelden.'],
  tr: ['İzinleri göster', 'İzin verildi', 'Reddedildi', 'Topluluk varsayılanı', 'Yönetici ayarı', 'Susturuldu', 'Yalnızca üye izinleri. Kanal kuralları ve diğer kısıtlamalar da geçerli olabilir.'],
  ar: ['عرض الأذونات', 'مسموح', 'مرفوض', 'إعداد المجتمع الافتراضي', 'إعداد المشرف', 'الكتم مفعّل', 'أذونات العضو فقط. قد تنطبق قواعد القناة وقيود أخرى.'],
} as const;

export function rightsCopy(language = 'en') {
  const code = language.toLowerCase().slice(0, 2);
  const [title, yes, no, defaults, override, mute, note] = Object.prototype.hasOwnProperty.call(translations, code)
    ? translations[code as keyof typeof translations] : translations.en;
  return { title, yes, no, defaults, override, mute, note };
}

export const rosterFilters = ['all', 'staff', 'members', 'muted'] as const;
export type RosterFilter = typeof rosterFilters[number];

export function inRoster(subject: Subject, filter: RosterFilter, now: number) {
  if (subject.status !== 'active') return false;
  switch (filter) {
    case 'staff': return subject.role === 'owner' || subject.role === 'admin';
    case 'members': return subject.role === 'member';
    case 'muted': return !!subject.muted_until && Date.parse(subject.muted_until) > now;
    case 'all': return true;
  }
}

const rosterTranslations = {
  en: ['All', 'Staff', 'Members', 'Muted', 'Only owners and admins can post in this channel, even when member permissions allow messages or media.'],
  es: ['Todos', 'Equipo', 'Miembros', 'Silenciados', 'Solo los propietarios y administradores pueden publicar en este canal, aunque los permisos permitan enviar mensajes o archivos.'],
  fr: ['Tous', 'Équipe', 'Membres', 'En sourdine', 'Seuls les propriétaires et les administrateurs peuvent publier dans ce canal, même si les autorisations permettent les messages ou les médias.'],
  nl: ['Iedereen', 'Beheer', 'Leden', 'Gedempt', 'Alleen eigenaren en beheerders kunnen in dit kanaal posten, ook als leden berichten of media mogen versturen.'],
  tr: ['Tümü', 'Yönetim', 'Üyeler', 'Susturulanlar', 'Üye izinleri mesaj veya medya göndermeye izin verse bile bu kanalda yalnızca sahipler ve yöneticiler paylaşım yapabilir.'],
  ar: ['الكل', 'الإدارة', 'الأعضاء', 'المكتومون', 'يمكن للمالكين والمشرفين فقط النشر في هذه القناة حتى لو سمحت أذونات الأعضاء بإرسال الرسائل أو الوسائط.'],
} as const;

export function rosterCopy(language = 'en') {
  const code = language.toLowerCase().slice(0, 2);
  const [all, staff, members, muted, channel] = Object.prototype.hasOwnProperty.call(rosterTranslations, code)
    ? rosterTranslations[code as keyof typeof rosterTranslations] : rosterTranslations.en;
  return { all, staff, members, muted, channel };
}
