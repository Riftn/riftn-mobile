export const CHAT_LIMIT = 20_000;
export const PREVIEW_LIMIT = 900;

export function messagePreview(text: string) {
  const part = text.slice(0, PREVIEW_LIMIT).replace(/[\uD800-\uDBFF]$/, '');
  return text.length > PREVIEW_LIMIT ? part + '…' : text;
}

const labels = {
  en: ['Chat tools', 'Clean links', 'Vote', 'Pick one', 'Teams', 'Roll', 'World clock', 'Task', 'Note', 'Quick reply', 'Insert', 'Remove', 'Type options on separate lines or use |. Roll accepts 2d6 or an empty draft.', 'Local drafts · up to 30 days', 'Show more', 'Show less', 'Undo', 'One line per choice, 2–6 choices', 'Use 1–100 dice with 2–1000 sides', 'Message too long'],
  es: ['Herramientas', 'Limpiar enlaces', 'Votar', 'Elegir', 'Equipos', 'Dados', 'Reloj mundial', 'Tarea', 'Nota', 'Respuesta rápida', 'Insertar', 'Eliminar', 'Separa opciones con saltos de línea o |. Para los dados usa 2d6 o deja el campo vacío.', 'Borradores locales · hasta 30 días', 'Ver más', 'Ver menos', 'Deshacer', 'Una opción por línea, entre 2 y 6', 'Usa de 1 a 100 dados de 2 a 1000 caras', 'Mensaje demasiado largo'],
  fr: ['Outils', 'Nettoyer les liens', 'Vote', 'Tirage', 'Équipes', 'Dés', 'Heure mondiale', 'Tâche', 'Note', 'Réponse rapide', 'Insérer', 'Supprimer', 'Séparez les choix par un saut de ligne ou |. Pour les dés, tapez 2d6 ou laissez le champ vide.', 'Brouillons locaux · 30 jours maximum', 'Voir plus', 'Voir moins', 'Annuler', 'Un choix par ligne, de 2 à 6 choix', 'Utilisez 1 à 100 dés de 2 à 1000 faces', 'Message trop long'],
  nl: ['Chathulpmiddelen', 'Links opschonen', 'Stemmen', 'Kies er één', 'Teams', 'Gooien', 'Wereldklok', 'Taak', 'Notitie', 'Snel antwoord', 'Invoegen', 'Verwijderen', 'Zet opties op aparte regels of gebruik |. Typ 2d6 of laat het veld leeg om te gooien.', 'Lokale concepten · tot 30 dagen', 'Meer tonen', 'Minder tonen', 'Ongedaan maken', 'Eén keuze per regel, 2 tot 6 keuzes', 'Gebruik 1 tot 100 dobbelstenen met 2 tot 1000 zijden', 'Bericht te lang'],
  tr: ['Sohbet araçları', 'Bağlantıları temizle', 'Oylama', 'Birini seç', 'Takımlar', 'Zar at', 'Dünya saati', 'Görev', 'Not', 'Hızlı yanıt', 'Ekle', 'Sil', 'Seçenekleri ayrı satırlara yazın veya | kullanın. Zar için 2d6 yazın ya da boş bırakın.', 'Yerel taslaklar · en fazla 30 gün', 'Daha fazla', 'Daha az', 'Geri al', 'Her satıra bir seçenek, 2–6 seçenek', '2–1000 yüzlü 1–100 zar kullanın', 'Mesaj çok uzun'],
  ar: ['أدوات الدردشة', 'تنظيف الروابط', 'تصويت', 'اختر واحدًا', 'الفرق', 'رمية نرد', 'الساعة العالمية', 'مهمة', 'ملاحظة', 'رد سريع', 'إدراج', 'حذف', 'ضع كل خيار في سطر أو افصل الخيارات بعلامة |. للنرد اكتب 2d6 أو اترك الحقل فارغًا.', 'مسودات محلية · حتى 30 يومًا', 'عرض المزيد', 'عرض أقل', 'تراجع', 'خيار في كل سطر، من خيارين إلى ستة', 'استخدم من 1 إلى 100 نرد لكل منها من 2 إلى 1000 وجه', 'الرسالة طويلة جدًا'],
};

export function toolCopy(language = 'en') {
  const code = language.toLowerCase().split(/[-_]/)[0];
  const [tools, clean, vote, pick, teams, roll, clock, task, note, reply, insert, remove, hint, local, more, less, undo, options, dice, long] =
    Object.prototype.hasOwnProperty.call(labels, code) ? labels[code as keyof typeof labels] : labels.en;
  return { tools, clean, vote, pick, teams, roll, clock, task, note, reply, insert, remove, hint, local, more, less, undo, options, dice, long };
}

// Preserve the original encoding, order, fragments and repeated functional keys.
export function cleanLinks(text: string) {
  return text.replace(/https?:\/\/[^\s<>"']+/gi, raw => {
    const url = raw.replace(/[.,!?;:)\]}]+$/, '');
    const [path, ...parts] = url.split('#');
    const start = path.indexOf('?');
    if (start < 0) return raw;
    const entries = path.slice(start + 1).split('&');
    if (entries.some(key => /^(?:signature|sig|token|policy|x-amz-.+|x-goog-.+)=/i.test(key))) return raw;
    const kept = entries.filter(key => !/^(?:utm_[a-z0-9_]+|gclid|dclid|fbclid|msclkid|mc_cid|mc_eid|igshid|twclid|gbraid|wbraid)=/i.test(key));
    if (kept.length === entries.length) return raw;
    return path.slice(0, start) + (kept.length ? '?' + kept.join('&') : '') +
      (parts.length ? '#' + parts.join('#') : '') + raw.slice(url.length);
  });
}

export type Tool = 'clean' | 'vote' | 'pick' | 'teams' | 'roll' | 'clock';
export type SavedLine = { kind: 'note' | 'task' | 'reply'; value: string; done?: boolean };
export const tools: Tool[] = ['clean', 'vote', 'pick', 'teams', 'roll', 'clock'];
export const saveKinds: SavedLine['kind'][] = ['task', 'note', 'reply'];

export function insertLine(draft: string, value: string) {
  return draft ? draft + '\n' + value : value;
}

export function prepareDraft(tool: Tool, draft: string, language: string, random = Math.random, now = new Date()):
  { text: string } | { error: string } {
  const copy = toolCopy(language);
  const generate = (): string | null => {
    if (tool === 'clean') return cleanLinks(draft);
    if (tool === 'clock') {
      const zones = ['America/Los_Angeles', 'America/New_York', 'Europe/London', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney'];
      const times = zones.map(zone => {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
        }).formatToParts(now);
        const part = (key: string) => parts.find(item => item.type === key)?.value;
        const time = part('weekday') + ', ' + part('hour') + ':' + part('minute');
        return zone.split('/')[1].replace(/_/g, ' ') + ' · ' + time;
      });
      return insertLine(draft, times.join('\n'));
    }
    if (tool === 'roll') {
      const spec = /^(\d{0,3})d(\d{1,4})([+-]\d{1,4})?$/i.exec(draft.trim() || '1d6');
      if (!spec) return null;
      const count = Number(spec[1] || 1);
      const sides = Number(spec[2]);
      if (count < 1 || count > 100 || sides < 2 || sides > 1000) return null;
      const rolls = Array.from({ length: count }, () => Math.floor(random() * sides) + 1);
      const sum = rolls.reduce((n, value) => n + value, Number(spec[3] || 0));
      return '🎲 ' + spec[0] + ' → [' + rolls.join(', ') + '] = ' + sum;
    }
    const items = [...new Set(draft.split(/[|\n]/).map(s => s.trim()).filter(Boolean))];
    if (items.length < 2 || items.length > 6) return null;
    if (tool === 'vote') {
      const reactions = ['🔥', '❤️', '😂', '👀', '💯', '🙌'];
      return '🗳️ ' + copy.vote + '\n' + items.map((item, i) => reactions[i] + ' ' + item).join('\n');
    }
    if (tool === 'pick') return '🎯 ' + items[Math.floor(random() * items.length)];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    const half = Math.ceil(items.length / 2);
    return 'A · ' + items.slice(0, half).join(', ') + '\nB · ' + items.slice(half).join(', ');
  };
  const text = generate();
  if (text === null) return { error: tool === 'roll' ? copy.dice : copy.options };
  return text.length > CHAT_LIMIT ? { error: copy.long } : { text };
}
