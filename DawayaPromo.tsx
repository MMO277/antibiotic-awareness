import { useLang } from './i18n';

/**
 * Cross-promotion for DAWAYA.
 *
 * Rendered on the home page only, after the tools row. It must never appear
 * anywhere in the research study flow: a commercial card inside a research
 * instrument would undermine the study. Keeping it in Home means the study
 * pages cannot reach it.
 *
 * Claims stay inside what this site can stand behind: this site explains the
 * medicine, DAWAYA tracks doses and sends a reminder at each dose.
 */
export default function DawayaPromo() {
  const { lang } = useLang();
  const ar = lang === 'ar';

  return (
    <section
      className="dawaya-promo"
      aria-label={ar ? 'تتبّع الأدوية والتذكيرات' : 'Medication tracking and reminders'}
    >
      <h3>
        {ar
          ? 'محتاج تتابع جرعاتك وتوصلك تذكيرات؟'
          : 'Need to track your doses and get reminders?'}
      </h3>
      <p>
        {ar
          ? 'الموقع ده للتوعية بالمضادات الحيوية: بيشرح الدواء واستخدامه الصح. اللي بيّتبع الجرعات ويبعت تذكير وقت كل جرعة هو تطبيق DAWAYA.'
          : 'This site is about antibiotic awareness: what a medicine is and how to take it correctly. Tracking doses and sending a reminder at each dose is what the DAWAYA app does.'}
      </p>
      <a
        className="dawaya-promo-link"
        href="https://dawaya.online"
        target="_blank"
        rel="noopener noreferrer"
      >
        {ar ? 'افتح DAWAYA' : 'Open DAWAYA'}
        <span aria-hidden="true">↗</span>
      </a>
    </section>
  );
}
