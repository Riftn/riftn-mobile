const en = {
  manager: 'Make your ad', max: 'Up to', activity: 'Members include legacy accounts. Active user counts include estimates.', people: 'Who’s on Riftn?',
  creative: 'Your ad in the feed', image: 'Image', text: 'Text', sample: 'Example sponsored post',
  info: 'How it works', count: 'When does a view count?', cost: 'What does it cost?',
  launch: 'How do I start?', steps: 'Add a picture or pick one of your posts, add a link, choose a daily budget and pay. We check every ad before it starts, and your days only count from then.',
  pay: 'How can I pay?', payHow: 'With Tokens you already have, or by getting more on the way.',
  show: 'Live sets and the stories behind the tracks. Every Friday.', ready: 'Ready to run your ad?', carry: 'Your budget comes with you. All you need is a picture.',
};
const languages: Record<string, typeof en> = {
  en,
  es: {
    manager: 'Crea tu anuncio', max: 'Hasta', activity: 'Los miembros incluyen cuentas antiguas. Los usuarios activos incluyen estimaciones.', people: '¿Quién usa Riftn?',
    creative: 'Tu anuncio en el feed', image: 'Imagen', text: 'Texto', sample: 'Ejemplo de anuncio',
    info: 'Cómo funciona', count: '¿Cuándo cuenta una impresión?', cost: '¿Cuánto cuesta?',
    launch: '¿Cómo empiezo?', steps: 'Añade una imagen o elige una publicación tuya, añade un enlace, elige un presupuesto diario y paga. Revisamos cada anuncio antes de que empiece, y tus días cuentan desde entonces.',
    pay: '¿Cómo puedo pagar?', payHow: 'Con los Tokens que ya tienes, o consiguiendo más al pagar.',
    show: 'Sesiones en vivo y las historias tras las canciones. Cada viernes.', ready: '¿Todo listo para anunciarte?', carry: 'Tu presupuesto va contigo. Solo necesitas una imagen.',
  },
  fr: {
    manager: 'Créer votre annonce', max: 'Jusqu’à', activity: 'Les membres incluent les anciens comptes. Le nombre d’utilisateurs actifs est en partie estimé.', people: 'Qui utilise Riftn ?',
    creative: 'Votre annonce dans le fil', image: 'Image', text: 'Texte', sample: 'Exemple de publication sponsorisée',
    info: 'Fonctionnement', count: 'Quand une vue compte-t-elle ?', cost: 'Combien ça coûte ?',
    launch: 'Comment démarrer ?', steps: 'Ajoutez une image ou choisissez un de vos posts, ajoutez un lien, choisissez un budget quotidien et payez. Nous vérifions chaque annonce avant son départ, et vos jours ne comptent qu’à partir de là.',
    pay: 'Comment payer ?', payHow: 'Avec les Tokens que vous avez déjà, ou en en prenant d’autres au passage.',
    show: 'Concerts et récits autour des morceaux. Chaque vendredi.', ready: 'Prêt à lancer votre annonce ?', carry: 'Votre budget vous suit. Il ne vous faut qu’une image.',
  },
  tr: {
    manager: 'Reklamını oluştur', max: 'En fazla', activity: 'Eski hesaplar üye sayısına dahildir. Aktif kullanıcı sayıları tahmin içerir.', people: 'Riftn’da kimler var?',
    creative: 'Akışta reklamın', image: 'Görsel', text: 'Metin', sample: 'Örnek sponsorlu gönderi',
    info: 'Nasıl çalışır?', count: 'Gösterim ne zaman sayılır?', cost: 'Ne kadar tutar?',
    launch: 'Nasıl başlarım?', steps: 'Bir resim ekle ya da gönderilerinden birini seç, bağlantı ekle, günlük bütçe seç ve öde. Her reklamı başlamadan önce kontrol ederiz, günlerin de ancak o zaman saymaya başlar.',
    pay: 'Nasıl ödeyebilirim?', payHow: 'Elindeki Token’larla ya da o sırada daha fazlasını alarak.',
    show: 'Canlı performanslar ve parçaların hikâyeleri. Her cuma.', ready: 'Reklamın hazır mı?', carry: 'Bütçen seninle gelir. Tek ihtiyacın bir resim.',
  },
  nl: {
    manager: 'Maak je advertentie', max: 'Tot', activity: 'Leden zijn inclusief oude accounts. Actieve gebruikers zijn deels geschat.', people: 'Wie gebruikt Riftn?',
    creative: 'Je advertentie in de feed', image: 'Afbeelding', text: 'Tekst', sample: 'Voorbeeld van een gesponsord bericht',
    info: 'Zo werkt het', count: 'Wanneer telt een vertoning?', cost: 'Wat kost het?',
    launch: 'Hoe begin ik?', steps: 'Voeg een foto toe of kies een van je posts, voeg een link toe, kies een dagbudget en betaal. We bekijken elke advertentie voordat die start, en je dagen tellen pas vanaf dat moment.',
    pay: 'Hoe kan ik betalen?', payHow: 'Met Tokens die je al hebt, of door er onderweg meer te halen.',
    show: 'Livesets en de verhalen achter de muziek. Elke vrijdag.', ready: 'Klaar om te adverteren?', carry: 'Je budget gaat met je mee. Je hebt alleen een foto nodig.',
  },
  ar: {
    manager: 'أنشئ إعلانك', max: 'حتى', activity: 'يشمل الأعضاء الحسابات القديمة. تشمل أعداد المستخدمين النشطين تقديرات.', people: 'من يستخدم Riftn؟',
    creative: 'إعلانك في الخلاصة', image: 'صورة', text: 'نص', sample: 'مثال على منشور ممول',
    info: 'آلية العمل', count: 'متى يُحتسب الظهور؟', cost: 'كم التكلفة؟',
    launch: 'كيف أبدأ؟', steps: 'أضف صورة أو اختر أحد منشوراتك، وأضف رابطًا، واختر ميزانية يومية ثم ادفع. نراجع كل إعلان قبل أن يبدأ، ولا تُحتسب أيامك إلا من تلك اللحظة.',
    pay: 'كيف يمكنني الدفع؟', payHow: 'بالتوكنات التي لديك، أو بالحصول على المزيد أثناء الدفع.',
    show: 'عروض مباشرة وقصص وراء الموسيقى كل جمعة.', ready: 'هل أنت مستعد لإطلاق إعلانك؟', carry: 'ميزانيتك تنتقل معك. كل ما تحتاجه صورة.',
  },
};
export const plannerCopy = (language: string) => languages[language.split('-')[0]] ?? en;
