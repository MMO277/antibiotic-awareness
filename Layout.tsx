import AppUpdateManager, { triggerUpdateCheckerManually } from "./AppUpdateManager";
import OnboardingTour, { triggerOnboardingTourManually } from "./OnboardingTour";
import { GlobalPhoneAlarmOverlay } from './SmartDoseAlarmCard';
import { lazy, Suspense, ReactNode, useRef, useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useLang, SUPPORTED_LANGS } from './i18n';
import { Lang, localizeFallbackText, tr } from './types';
import { useAuth } from './authContext';
import Disclaimer from './Disclaimer';
import { useEmergencyLocation } from './emergencyLocation';

const GlobalSpotlightModal = lazy(() =>
  import('./SmartPersonaAndSpotlight').then((m) => ({ default: m.GlobalSpotlightModal }))
);
const ChatWidget = lazy(() => import('./ChatWidget'));
import InstallPrompt from './InstallPrompt';
const LogoutModal = lazy(() => import('./LogoutModal'));

let hasEverUsedSecondaryDomTranslation = false;

// ── Safe, Zero-DOM-Mutation Universal Page TextNode & Attribute Localizer (FR / ES) ──
const textNodeState = new WeakMap<Text, { baseEn: string; lastOut: string }>();
const attrState = new WeakMap<Element, Record<string, { baseEn: string; lastOut: string }>>();
const translationMemoryCache = new Map<string, string>();

function getCachedTranslation(lang: Lang, text: string): string | null {
  const key = `${lang}::${text}`;
  if (translationMemoryCache.has(key)) return translationMemoryCache.get(key)!;
  try {
    const saved = sessionStorage.getItem(`aa_tr_${key}`);
    if (saved) {
      translationMemoryCache.set(key, saved);
      return saved;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function setCachedTranslation(lang: Lang, text: string, translated: string): void {
  const key = `${lang}::${text}`;
  translationMemoryCache.set(key, translated);
  try {
    sessionStorage.setItem(`aa_tr_${key}`, translated);
  } catch {
    /* ignore */
  }
}

async function fetchNeuralTranslation(text: string, targetLang: 'fr' | 'es' | 'de'): Promise<string | null> {
  const cached = getCachedTranslation(targetLang, text);
  if (cached) return cached;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const joined = data[0].map((part: unknown) => (Array.isArray(part) ? String(part[0] || '') : '')).join('');
      if (joined.trim()) {
        setCachedTranslation(targetLang, text, joined);
        return joined;
      }
    }
  } catch {
    /* offline or blocked — fallback stays active */
  }
  return null;
}

function shouldTranslateString(s: string): boolean {
  const trimmed = s.trim();
  if (trimmed.length < 2) return false;
  // Skip if it contains Arabic characters
  if (/[\u0600-\u06FF]/.test(trimmed)) return false;
  // Must contain at least one 2+ letter Latin word
  if (!/[A-Za-z]{2,}/.test(trimmed)) return false;
  // Skip pure URLs or codes
  if (/^(https?:\/\/|www\.|[0-9.\-/:+%]+$)/i.test(trimmed)) return false;
  return true;
}

function useDarkMode() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved) return saved === 'dark';
    } catch {
      /* ignore */
    }
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light');
    } catch {
      /* ignore */
    }
  }, [dark]);

  return { dark, toggle: () => setDark((d) => !d) };
}

interface NavItem {
  to: string;
  key: string;
  icon: string;
  shortLabel: string;
}

interface NavCategory {
  id: string;
  icon: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  items: NavItem[];
}

function isRouteMatchingItem(itemTo: string, currentPath: string): boolean {
  if (itemTo === '/') return currentPath === '/';
  if (itemTo === '/medicines') {
    return currentPath === '/medicines' || currentPath.startsWith('/medicine/');
  }
  if (itemTo === '/articles') {
    return currentPath === '/articles' || currentPath.startsWith('/articles/');
  }
  if (itemTo === '/games') {
    return (
      currentPath === '/games' ||
      [
        '/game',
        '/open-world',
        '/medical-simulator',
        '/nurse-academy',
        '/medical-mystery',
        '/bacteria-lab',
        '/emergency-shift',
        '/escape-the-lab',
      ].includes(currentPath)
    );
  }
  return currentPath === itemTo || currentPath.startsWith(`${itemTo}/`);
}


function SmartOfflineStatusBanner({ lang }: { lang: string }) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    const onOffline = () => {
      setIsOnline(false);
      setJustReconnected(false);
    };
    const onOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      window.setTimeout(() => setJustReconnected(false), 3500);
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (isOnline && !justReconnected) return null;
  const isAr = lang === 'ar';

  return (
    <div
      role="status"
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        background: isOnline
          ? 'linear-gradient(90deg, #059669 0%, #0a6b7c 100%)'
          : 'linear-gradient(90deg, #0f172a 0%, #1e293b 100%)',
        color: '#fff',
        borderBottom: isOnline ? '1px solid #34d399' : '1px solid #14b8a6',
        padding: '8px 14px',
        fontSize: '0.84rem',
        fontWeight: 700,
        textAlign: 'center',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '8px',
        zIndex: 90,
      }}
    >
      {isOnline ? (
        <span>
          <Icon from="🌐" size={18} /> {isAr ? 'عاد الاتصال بالإنترنت — تمت المزامنة السحابية تلقائياً ✓' : 'Back online — Cloud sync restored automatically ✓'}
        </span>
      ) : (
        <span>
          <Icon from="⚡" size={18} /> {isAr ? 'وضع الأوفلاين الفوري نشط — جميع الأدوات وقاعدة الأدوية (206) والمنبهات تعمل بكامل سرعتها بدون إنترنت' : 'Instant Offline Mode Active — All 206 medicines, clinical tools & alarms work at full speed offline'}
        </span>
      )}
    </div>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useLang();
  const { emergency, countryName } = useEmergencyLocation();
  const isAr = lang === 'ar';
  const pageDir: 'rtl' | 'ltr' = isAr ? 'rtl' : 'ltr';
  const { pathname } = useLocation();
  const { dark, toggle } = useDarkMode();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [openRibbonCatId, setOpenRibbonCatId] = useState<string | null>(null);
  const [openDrawerGroups, setOpenDrawerGroups] = useState<Record<string, boolean>>({});
  const [acctMenuOpen, setAcctMenuOpen] = useState(false);
  const authCtx = useAuth();
  const user = authCtx.user;
  const openAuthModal = authCtx.openAuthModal;

  const hamburgerBtnRef = useRef<HTMLButtonElement>(null);
  const drawerCloseBtnRef = useRef<HTMLButtonElement>(null);
  const langMenuRef = useRef<HTMLDivElement>(null);
  const ribbonWrapRef = useRef<HTMLDivElement>(null);
  const acctMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!acctMenuOpen) return;
    const onDown = (ev: MouseEvent) => {
      if (acctMenuRef.current && !acctMenuRef.current.contains(ev.target as Node)) {
        setAcctMenuOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setAcctMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [acctMenuOpen]);

  const closeTimerRef = useRef<number | null>(null);

  const currentLangMeta = SUPPORTED_LANGS.find((l) => l.code === lang) || SUPPORTED_LANGS[0];

  const navCategories: NavCategory[] = [
    {
      id: 'drug-directory',
      icon: '💊',
      title: tr(lang, 'الدليل والبحث الدوائي', 'Drug Directory & Scanner', 'Répertoire & Scanner', 'Directorio y Escáner', 'Arzneimittelverzeichnis & Scanner'),
      shortTitle: tr(lang, 'الدليل والأدوية', 'Drug Directory', 'Médicaments', 'Medicamentos', 'Medikamente'),
      subtitle: tr(
        lang,
        'السجل الدوائي (206)، فحص الباركود، ومقارنة الأدوية',
        '206 medicines registry, barcode scanner & comparison',
        'Registre (206), scanner code-barres & comparaison',
        'Registro (206), escáner de código y comparación'
      ),
      items: [
        {
          to: '/medicines',
          key: 'navMedicines',
          icon: '💊',
          shortLabel: tr(lang, 'السجل الدوائي (206)', 'Registry (206)', 'Registre (206)', 'Registro (206)'),
        },
        {
          to: '/scan',
          key: 'navScan',
          icon: '📷',
          shortLabel: tr(lang, 'مسح الباركود و QR', 'Scan Barcode', 'Scanner Code', 'Escanear Código'),
        },
        {
          to: '/cost-saver',
          key: '',
          icon: '💰',
          shortLabel: tr(lang, 'حاسبة البديل الأرخص بنفس الكفاءة', 'Generic Cost Saver', 'Économiseur Générique', 'Ahorro en Genéricos', 'Generika-Kostenrechner'),
        },
        {
          to: '/partners',
          key: '',
          icon: '🏥',
          shortLabel: tr(lang, 'شبكة الصيدليات والشركاء', 'Pharmacies & Partners', 'Pharmacies & Partenaires', 'Farmacias y Socios', 'Apotheken & Partner'),
        },
        {
          to: '/compare',
          key: 'navCompare',
          icon: '⚖️',
          shortLabel: tr(lang, 'مقارنة دواءين', 'Compare Drugs', 'Comparer', 'Comparar'),
        },
      ],
    },
    {
      id: 'clinical-safety',
      icon: '🏥',
      title: tr(lang, 'أدوات الأمان والفحص السريري', 'Clinical Safety & Checkers', 'Sécurité Clinique & Contrôles', 'Seguridad Clínica y Chequeo', 'Klinische Sicherheit & Prüfungen'),
      shortTitle: tr(lang, 'الفحص والأمان السريري', 'Clinical Safety', 'Sécurité Clinique', 'Seguridad Clínica', 'Klinische Sicherheit'),
      subtitle: tr(
        lang,
        'فاحص الحساسية، التداخلات، رادار الروشتة، وحاسبة الأطفال',
        'Allergy check, interactions, Rx radar & pediatric dosing',
        'Allergies, interactions, radar Rx & posologie pédiatrique',
        'Alergias, interacciones, radar Rx y dosis pediátrica'
      ),
      items: [
        {
          to: '/allergy-checker',
          key: 'navAllergyChecker',
          icon: '🛡️',
          shortLabel: tr(lang, 'فاحص الحساسية', 'Allergy Check', 'Allergies', 'Alergias'),
        },
        {
          to: '/interactions',
          key: 'navInteractions',
          icon: '⚡',
          shortLabel: tr(lang, 'فاحص التداخلات', 'Interactions', 'Interactions', 'Interacciones'),
        },
        {
          to: '/complete-checkup',
          key: 'navOneClickCheckup',
          icon: '⚡',
          shortLabel: tr(lang, 'الفحص الشامل 1-Click', '1-Click Checkup', 'Bilan 1-Clic', 'Chequeo 1-Clic'),
        },
        {
          to: '/prescription-radar',
          key: 'navRadar',
          icon: '📡',
          shortLabel: tr(lang, 'رادار الروشتة 24س', 'Rx Radar 24h', 'Radar Rx 24h', 'Radar Rx 24h'),
        },
        {
          to: '/pediatric-helper',
          key: 'navPediatric',
          icon: '👶',
          shortLabel: tr(lang, 'حاسبة الأطفال', 'Pediatrics', 'Pédiatrie', 'Pediatría'),
        },
        {
          to: '/cold-shot-warning',
          key: '',
          icon: '💉',
          shortLabel: tr(lang, 'تحذير «حقنة البرد / الخلطة 3×1»', '3-in-1 Cold Shot Warning', 'Alerte Injection Rhume 3-en-1', 'Alerta Inyección 3 en 1', 'Warnung: 3-in-1-Erkältungsspritze'),
        },
        {
          to: '/side-effects',
          key: 'navSideEffects',
          icon: '🚨',
          shortLabel: tr(lang, 'الأعراض الجانبية والطوارئ', 'Side Effects', 'Effets Secondaires', 'Efectos Secundarios'),
        },
      ],
    },
    {
      id: 'treatment-care',
      icon: '🌿',
      title: tr(lang, 'متابعة العلاج والروشتة الخضراء', 'Treatment & Green Care', 'Suivi & Ordonnance Verte', 'Seguimiento y Receta Verde', 'Therapie & Grünes Rezept'),
      shortTitle: tr(lang, 'متابعة العلاج والبيئة', 'Treatment & Care', 'Suivi & Soins', 'Cuidado y Dosis', 'Therapie & Pflege'),
      subtitle: tr(
        lang,
        'الروشتة الخضراء، منظم الجرعات، ملف صحتي، والتخلص الآمن',
        'Green Rx, dose tracker, health profile & safe disposal',
        'Ordonnance verte, suivi des doses, profil santé & élimination',
        'Receta verde, seguimiento de dosis, perfil y eliminación'
      ),
      items: [
        {
          to: '/green-prescription',
          key: 'navGreenRx',
          icon: '🌿',
          shortLabel: tr(lang, 'الروشتة الخضرا', 'Green Rx', 'Ordonnance Verte', 'Receta Verde'),
        },
        {
          to: '/daily-schedule',
          key: '',
          icon: '📅',
          shortLabel: tr(lang, 'مولّد جدول الجرعات للطباعة وواتساب', 'Printable & WhatsApp Schedule', 'Planning Imprimable & WhatsApp', 'Horario para Imprimir y WhatsApp', 'Dosierungs-Tagesplaner (Druck & WhatsApp)'),
        },
        {
          to: '/tracker',
          key: 'navTracker',
          icon: '⏱️',
          shortLabel: tr(lang, 'متابع الجرعات', 'Dose Tracker', 'Suivi Doses', 'Seguimiento'),
        },
        {
          to: '/health-profile',
          key: 'navHealthProfile',
          icon: '👤',
          shortLabel: tr(lang, 'ملف صحتي وحساسيتي', 'Health Profile', 'Profil Santé', 'Perfil de Salud'),
        },

        {
          to: '/safe-disposal',
          key: 'navSafeDisposal',
          icon: '♻️',
          shortLabel: tr(lang, 'التخلص الآمن', 'Safe Disposal', 'Élimination', 'Eliminación'),
        },
      ],
    },
    {
      id: 'interactive-sim',
      icon: '🎮',
      title: tr(lang, 'الألعاب والمحاكاة والذكاء الاصطناعي', '3D Sim, Games & AI', 'Jeux 3D, Sim & IA', 'Juegos 3D, Sim e IA', '3D-Sim, Spiele & KI'),
      shortTitle: tr(lang, 'الألعاب والتفاعل الذكي', 'Games & AI', 'Jeux & IA', 'Juegos e IA', 'Spiele & KI'),
      subtitle: tr(
        lang,
        'محاكي المستشفى 3D، المساعد الذكي، الاختبارات، والصوتيات',
        '3D hospital simulator, AI assistant, quizzes & audio',
        'Simulateur 3D, assistant IA, quiz & audio',
        'Simulador 3D, asistente IA, cuestionarios y audio'
      ),
      items: [
        {
          to: '/games',
          key: 'navGames',
          icon: '🎮',
          shortLabel: tr(lang, 'الألعاب والمحاكاة 3D', 'Games & 3D Sim', 'Jeux & Sim 3D', 'Juegos y Sim 3D'),
        },
        {
          to: '/assistant',
          key: 'navAssistant',
          icon: '🤖',
          shortLabel: tr(lang, 'المساعد الذكي', 'AI Assistant', 'Assistant IA', 'Asistente IA'),
        },
        {
          to: '/quiz',
          key: 'navQuiz',
          icon: '📝',
          shortLabel: tr(lang, 'اختبر معلوماتك', 'Quizzes', 'Quiz', 'Cuestionarios'),
        },
        {
          to: '/listen',
          key: 'navListen',
          icon: '🎧',
          shortLabel: tr(lang, 'استمع وتعلّم', 'Listen & Learn', 'Écouter', 'Escuchar'),
        },
      ],
    },
    {
      id: 'awareness-research',
      icon: '📚',
      title: tr(lang, 'التوعية والأبحاث والمصادر', 'Awareness & Research', 'Sensibilisation & Recherche', 'Concientización e Investigación', 'Aufklärung & Forschung'),
      shortTitle: tr(lang, 'التوعية والأبحاث', 'Awareness & Research', 'Sensibilisation', 'Concientización', 'Aufklärung'),
      subtitle: tr(
        lang,
        'حملة نوفمبر العالمية، الدليل التوعوي، المقالات، والأبحاث',
        'WAAW campaign, educational guides, articles & research',
        'Campagne WAAW, guides éducatifs, articles & recherche',
        'Campaña WAAW, guías educativas, artículos e investigación'
      ),
      items: [
        {
          to: '/awareness-week',
          key: 'navWAAW',
          icon: '🌍',
          shortLabel: tr(lang, 'حملة نوفمبر العالمية', 'WAAW Campaign', 'Campagne WAAW', 'Campaña WAAW'),
        },
        {
          to: '/learn',
          key: 'navLearn',
          icon: '📚',
          shortLabel: tr(lang, 'تعلّم (الدليل التوعوي)', 'Learn Guide', 'Apprendre', 'Aprender'),
        },
        {
          to: '/myth',
          key: 'navMyth',
          icon: '💡',
          shortLabel: tr(lang, 'خرافة أم حقيقة', 'Myth or Fact', 'Mythe ou Réalité', 'Mito o Realidad'),
        },
        {
          to: '/articles',
          key: 'navArticles',
          icon: '📰',
          shortLabel: tr(lang, 'المقالات العلمية', 'Articles', 'Articles', 'Artículos'),
        },
        {
          to: '/research-study',
          key: '',
          icon: '🎓',
          shortLabel: tr(
            lang,
            'المشاركة في الدراسة البحثية',
            'Participate in the Research Study',
            'Participer à l’étude de recherche',
            'Participar en el estudio de investigación',
            'An der Forschungsstudie teilnehmen'
          ),
        },
        {
          to: '/research',
          key: 'navResearch',
          icon: '📊',
          shortLabel: tr(lang, 'استبيان البحث', 'Research Survey', 'Recherche', 'Investigación'),
        },
        {
          to: '/methodology',
          key: 'navMethod',
          icon: '🔬',
          shortLabel: tr(lang, 'المنهجية والمصادر', 'Methodology', 'Méthodologie', 'Metodología'),
        },
      ],
    },
  ];

  // Keep drawer categories collapsed by default until the user explicitly opens one

  const toggleDrawerGroup = (catId: string) => {
    setOpenDrawerGroups((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const areAllDrawerGroupsOpen = navCategories.every((cat) => Boolean(openDrawerGroups[cat.id]));

  const toggleAllDrawerGroups = () => {
    if (areAllDrawerGroupsOpen) {
      setOpenDrawerGroups({});
    } else {
      const next: Record<string, boolean> = {};
      navCategories.forEach((cat) => {
        next[cat.id] = true;
      });
      setOpenDrawerGroups(next);
    }
  };

  const openDrawer = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpenRibbonCatId(null);
    setOpenDrawerGroups({});
    setDrawerClosing(false);
    setDrawerOpen(true);
  };

  const closeDrawer = (restoreFocus = false) => {
    if (!drawerOpen || drawerClosing) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setDrawerOpen(false);
      setDrawerClosing(false);
      if (restoreFocus) {
        window.setTimeout(() => hamburgerBtnRef.current?.focus({ preventScroll: true }), 0);
      }
      return;
    }

    setDrawerClosing(true);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setDrawerOpen(false);
      setDrawerClosing(false);
      closeTimerRef.current = null;
      if (restoreFocus) {
        hamburgerBtnRef.current?.focus({ preventScroll: true });
      }
    }, 220);
  };

  const handleExitGuestMode = () => {
    try {
      sessionStorage.removeItem('aa_lamp_seen');
      sessionStorage.removeItem('aa_guest_mode');
    } catch {}
    if (typeof authCtx.exitGuestMode === 'function') {
      authCtx.exitGuestMode();
    } else {
      openAuthModal('login');
    }
  };

  const pageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // Dynamically keep browser tab title & apple-mobile-web-app-title synced with t('appName')
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const currentAppName = t('appName');
    if (currentAppName) {
      document.title = currentAppName;
      const appleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if (appleMeta) appleMeta.setAttribute('content', currentAppName);
    }
  }, [lang, t]);

  // ── Automatic Full-Page TextNode & Attribute Localizer for ALL sub-pages when lang is FR, ES, or DE ──
  useEffect(() => {
    if (typeof document === 'undefined') return;
    // Fast-path: completely skip DOM TreeWalker & MutationObserver overhead for AR/EN unless restoring from FR/ES/DE
    if ((lang === 'ar' || lang === 'en') && !hasEverUsedSecondaryDomTranslation) {
      return;
    }
    if (lang !== 'ar' && lang !== 'en') {
      hasEverUsedSecondaryDomTranslation = true;
    }
    let cancelled = false;

    const processSubtree = () => {
      const root = document.body;
      if (!root) return;

      const pendingNodes: { node: Text; baseEn: string; leading: string; trailing: string }[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (parent.closest('script, style, code, pre, svg, header.top, nav.drawer-panel, footer.pro-footer, .lang-switcher-wrap, .drawer-lang-bar')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });

      let current: Node | null = walker.nextNode();
      while (current) {
        const textNode = current as Text;
        const raw = textNode.nodeValue || '';
        const prev = textNodeState.get(textNode);

        if (lang === 'ar' || lang === 'en') {
          if (prev && raw === prev.lastOut && prev.baseEn !== raw) {
            textNode.nodeValue = prev.baseEn;
          }
          current = walker.nextNode();
          continue;
        }

        // lang is 'fr' or 'es'
        let baseEn = raw;
        if (prev) {
          if (raw === prev.lastOut) {
            baseEn = prev.baseEn;
          } else {
            // React updated this text node with new content
            baseEn = raw;
          }
        }

        if (shouldTranslateString(baseEn)) {
          const leadingMatch = baseEn.match(/^\s*/);
          const trailingMatch = baseEn.match(/\s*$/);
          const leading = leadingMatch ? leadingMatch[0] : '';
          const trailing = trailingMatch ? trailingMatch[0] : '';
          const core = baseEn.trim();

          const cached = getCachedTranslation(lang, core);
          if (cached) {
            const finalStr = `${leading}${cached}${trailing}`;
            textNodeState.set(textNode, { baseEn, lastOut: finalStr });
            if (textNode.nodeValue !== finalStr) {
              textNode.nodeValue = finalStr;
            }
          } else {
            // Apply instant offline fallback first
            const offlineOut = localizeFallbackText(baseEn, lang);
            textNodeState.set(textNode, { baseEn, lastOut: offlineOut });
            if (textNode.nodeValue !== offlineOut) {
              textNode.nodeValue = offlineOut;
            }
            pendingNodes.push({ node: textNode, baseEn, leading, trailing });
          }
        }

        current = walker.nextNode();
      }

      // Also localize input placeholders and button titles
      const attrElements = root.querySelectorAll('input[placeholder], textarea[placeholder], [title]');
      attrElements.forEach((el) => {
        if (el.closest('header.top, nav.drawer-panel, footer.pro-footer, .lang-switcher-wrap, .drawer-lang-bar')) return;
        const record = attrState.get(el) || {};
        (['placeholder', 'title'] as const).forEach((attrName) => {
          const val = el.getAttribute(attrName);
          if (!val) return;
          const prevAttr = record[attrName];
          if (lang === 'ar' || lang === 'en') {
            if (prevAttr && val === prevAttr.lastOut && prevAttr.baseEn !== val) {
              el.setAttribute(attrName, prevAttr.baseEn);
            }
            return;
          }
          const baseEn = prevAttr && val === prevAttr.lastOut ? prevAttr.baseEn : val;
          if (!shouldTranslateString(baseEn)) return;
          const cached = getCachedTranslation(lang, baseEn.trim());
          if (cached) {
            record[attrName] = { baseEn, lastOut: cached };
            attrState.set(el, record);
            if (val !== cached) el.setAttribute(attrName, cached);
          } else {
            const offlineOut = localizeFallbackText(baseEn, lang);
            record[attrName] = { baseEn, lastOut: offlineOut };
            attrState.set(el, record);
            if (val !== offlineOut) el.setAttribute(attrName, offlineOut);
            void fetchNeuralTranslation(baseEn.trim(), lang).then((trVal) => {
              if (cancelled || !trVal) return;
              record[attrName] = { baseEn, lastOut: trVal };
              attrState.set(el, record);
              if (el.getAttribute(attrName) === offlineOut) {
                el.setAttribute(attrName, trVal);
              }
            });
          }
        });
      });

      // Batch-translate pending text nodes in chunks so every page translates completely
      if ((lang === 'fr' || lang === 'es' || lang === 'de') && pendingNodes.length > 0) {
        const uniqueCores = Array.from(new Set(pendingNodes.map((p) => p.baseEn.trim())));
        const CHUNK_SIZE = 18;
        for (let i = 0; i < uniqueCores.length; i += CHUNK_SIZE) {
          const slice = uniqueCores.slice(i, i + CHUNK_SIZE);
          const joinedPayload = slice.join('\n ||| \n');
          void fetchNeuralTranslation(joinedPayload, lang).then((resText) => {
            if (cancelled || !resText) return;
            const parts = resText.split(/\s*\|\|\|\s*/);
            if (parts.length === slice.length) {
              slice.forEach((origCore, idx) => {
                const trCore = parts[idx].trim();
                if (trCore) setCachedTranslation(lang, origCore, trCore);
              });
              pendingNodes.forEach(({ node, baseEn, leading, trailing }) => {
                const trCore = getCachedTranslation(lang, baseEn.trim());
                if (trCore && node.isConnected) {
                  const finalStr = `${leading}${trCore}${trailing}`;
                  textNodeState.set(node, { baseEn, lastOut: finalStr });
                  if (node.nodeValue !== finalStr) {
                    node.nodeValue = finalStr;
                  }
                }
              });
            } else {
              // Fallback: translate individual items in this chunk
              slice.forEach((origCore) => {
                void fetchNeuralTranslation(origCore, lang).then((singleTr) => {
                  if (cancelled || !singleTr) return;
                  pendingNodes
                    .filter((p) => p.baseEn.trim() === origCore)
                    .forEach(({ node, baseEn, leading, trailing }) => {
                      if (node.isConnected) {
                        const finalStr = `${leading}${singleTr.trim()}${trailing}`;
                        textNodeState.set(node, { baseEn, lastOut: finalStr });
                        if (node.nodeValue !== finalStr) {
                          node.nodeValue = finalStr;
                        }
                      }
                    });
                });
              });
            }
          });
        }
      }
    };

    processSubtree();

    let debounceTimer: number | null = null;
    const observer = new MutationObserver(() => {
      if (lang !== 'fr' && lang !== 'es' && lang !== 'de') return;
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        if (!cancelled) processSubtree();
      }, 60);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return () => {
      cancelled = true;
      if (debounceTimer) window.clearTimeout(debounceTimer);
      observer.disconnect();
    };
  }, [lang, pathname]);

  useEffect(() => {
    if (drawerOpen) {
      closeDrawer(false);
    }
    setLangMenuOpen(false);
    setOpenRibbonCatId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
      if (ribbonWrapRef.current && !ribbonWrapRef.current.contains(e.target as Node)) {
        setOpenRibbonCatId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenRibbonCatId(null);
        setLangMenuOpen(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSpotlightOpen((prev) => !prev);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen || drawerClosing) return;
    const focusTimer = window.setTimeout(() => {
      drawerCloseBtnRef.current?.focus({ preventScroll: true });
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerOpen, drawerClosing]);

  const activeRibbonCategory = navCategories.find((cat) => cat.id === openRibbonCatId) || null;

  return (
    <div className="app" dir={pageDir}>
      <header className="top">
        <div className="wrap bar">
          <div className="brand-group">
            <Link to="/" className="brand">
              <div className="brand-logo-circle" style={{ overflow: 'hidden', padding: 0 }}>
                <img
                  src={`${import.meta.env.BASE_URL}favicon-192.png`}
                  alt={t('appName')}
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (!img.src.endsWith('favicon.svg')) {
                      img.src = `${import.meta.env.BASE_URL}favicon.svg`;
                    }
                  }}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: 'inherit',
                    display: 'block',
                  }}
                />
              </div>
              <span className="brand-title-wrap">
                <b>{t('appName')}</b>
              </span>
            </Link>
          </div>

          <div className="header-actions">
            {/* Account: one control, one menu */}
            <div className="hdr-acct" ref={acctMenuRef}>
              <button
                type="button"
                className={`hdr-icon-btn hdr-acct-btn${acctMenuOpen ? ' is-open' : ''}`}
                onClick={() => setAcctMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={acctMenuOpen}
                aria-label={tr(lang, 'حسابي والإعدادات', 'Account and settings', 'Compte et réglages', 'Cuenta y ajustes')}
                title={user ? user.email || '' : tr(lang, 'حسابي والإعدادات', 'Account and settings', 'Compte et réglages', 'Cuenta y ajustes')}
              >
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    className="hdr-acct-avatar"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="8.2" r="3.4" />
                    <path d="M4.9 20c.6-3.6 3.6-5.6 7.1-5.6s6.5 2 7.1 5.6" />
                  </svg>
                )}
                <span className="hdr-acct-dot" data-on={user ? '1' : '0'} aria-hidden="true" />
              </button>
              {acctMenuOpen && (
                <div className="hdr-acct-menu" role="menu">
                  <div className="hdr-acct-head">
                    <b>{user ? user.displayName || user.email?.split('@')[0] : tr(lang, 'زائر', 'Guest', 'Invité', 'Invitado')}</b>
                    <span>{user ? user.email : tr(lang, 'مش مسجل دخول', 'Not signed in', 'Non connecté', 'Sin sesión')}</span>
                  </div>
                  {user ? (
                    <>
                      <Link
                        role="menuitem"
                        to="/health-profile"
                        className="hdr-acct-item"
                        onClick={() => setAcctMenuOpen(false)}
                      >
                        {tr(lang, 'ملفي الصحي', 'My health profile', 'Mon profil santé', 'Mi perfil de salud')}
                      </Link>
                      <button
                        type="button"
                        role="menuitem"
                        className="hdr-acct-item"
                        onClick={() => {
                          setAcctMenuOpen(false);
                          openDrawer();
                        }}
                      >
                        {tr(lang, 'الإعدادات', 'Settings', 'Réglages', 'Ajustes')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      className="hdr-acct-item"
                      onClick={() => {
                        setAcctMenuOpen(false);
                        handleExitGuestMode();
                      }}
                    >
                      {tr(lang, 'تسجيل الدخول', 'Sign in', 'Connexion', 'Acceder')}
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="hdr-acct-item"
                    onClick={() => {
                      toggle();
                      setAcctMenuOpen(false);
                    }}
                  >
                    {dark
                      ? tr(lang, 'الوضع الفاتح', 'Light mode', 'Mode clair', 'Modo claro')
                      : tr(lang, 'الوضع الداكن', 'Dark mode', 'Mode sombre', 'Modo oscuro')}
                  </button>
                  {user && (
                    <button
                      type="button"
                      role="menuitem"
                      className="hdr-acct-item hdr-acct-logout"
                      onClick={() => {
                        setAcctMenuOpen(false);
                        setShowLogoutModal(true);
                      }}
                    >
                      {tr(lang, 'تسجيل الخروج', 'Log out', 'Déconnexion', 'Cerrar sesión')}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Assistant entry */}
            <Link
              to="/assistant"
              className="hdr-icon-btn hdr-assist-btn"
              aria-label={tr(lang, 'المساعد الصحي', 'Health assistant', 'Assistant santé', 'Asistente de salud')}
              title={tr(lang, 'المساعد الصحي', 'Health assistant', 'Assistant santé', 'Asistente de salud')}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 12.2c0 3.6-3.6 6.4-8 6.4-.9 0-1.8-.1-2.6-.3L4.6 20l1.1-3.2C4.5 15.6 4 14 4 12.2 4 8.6 7.6 5.8 12 5.8s8 2.8 8 6.4Z" />
                <circle cx="9.2" cy="12.1" r=".95" fill="currentColor" stroke="none" />
                <circle cx="12" cy="12.1" r=".95" fill="currentColor" stroke="none" />
                <circle cx="14.8" cy="12.1" r=".95" fill="currentColor" stroke="none" />
              </svg>
            </Link>

            {/* Settings: opens the same drawer as the menu button */}
            <button
              type="button"
              className="hdr-icon-btn header-settings-btn"
              onClick={openDrawer}
              aria-label={tr(lang, 'الإعدادات', 'Settings', 'Réglages', 'Ajustes')}
              title={tr(lang, 'الإعدادات', 'Settings', 'Réglages', 'Ajustes')}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3.1" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 11.5 4.6a2 2 0 1 1 4 0A1.7 1.7 0 0 0 18.4 5.8l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 22 11.5a2 2 0 1 1 0 4Z" transform="translate(-1 1) scale(.92)" />
              </svg>
            </button>

            {/* 4-Language Switcher Dropdown (keeps .lang class on direct child of .header-actions) */}
            {/* 3-Lines Hamburger Menu Button ("All Sections" Trigger) */}
            <button
              type="button"
              ref={hamburgerBtnRef}
              className="hamburger-btn"
              onClick={openDrawer}
              aria-expanded={drawerOpen && !drawerClosing}
              aria-controls="site-sections-drawer"
              aria-label={tr(lang, 'فتح القائمة', 'Open menu', 'Ouvrir le menu', 'Abrir menú')}
              title={tr(lang, 'أقسام الموقع الكاملة', 'All Site Sections', 'Toutes les rubriques', 'Todas las secciones')}
            >
              <span className="hamburger-icon" aria-hidden="true"><Icon from="☰" size={20} /></span>
              <span className="hamburger-text">{tr(lang, 'كل الأقسام', 'Menu', 'Menu', 'Menú', 'Menü')}</span>
            </button>
          </div>
        </div>

        {/* Grouped Quick-Access Clinical Ribbon with Click-to-Expand Sub-Menus */}
        <div ref={ribbonWrapRef} className="quick-ribbon-wrap">
          <div className="wrap quick-ribbon">
            <NavLink
              to="/"
              end
              onClick={() => setOpenRibbonCatId(null)}
              className={({ isActive }) => `quick-ribbon-link ${isActive ? 'active' : ''}`}
            >
              <span aria-hidden="true"><Icon from="🏠" size={18} /></span>
              <span>{tr(lang, 'الرئيسية', 'Home', 'Accueil', 'Inicio', 'Startseite')}</span>
            </NavLink>

            {navCategories.map((cat) => {
              const isOpen = openRibbonCatId === cat.id;
              const hasActiveChild = cat.items.some((item) => isRouteMatchingItem(item.to, pathname));
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenRibbonCatId((prev) => (prev === cat.id ? null : cat.id))}
                  className={`quick-ribbon-link quick-ribbon-group-btn${hasActiveChild ? ' active' : ''}${isOpen ? ' is-open' : ''}`}
                >
                  <span aria-hidden="true"><Icon from={cat.icon} size={18} /></span>
                  <span>{cat.shortTitle}</span>
                  <span className="ribbon-group-count" aria-hidden="true">{cat.items.length}</span>
                  <span className={`ribbon-group-caret${isOpen ? ' open' : ''}`} aria-hidden="true">▾</span>
                </button>
              );
            })}

            {/* Direct Top-Level Scientific Sources & References Tab */}
            <NavLink
              to="/methodology"
              onClick={() => setOpenRibbonCatId(null)}
              className={({ isActive }) => `quick-ribbon-link ${isActive ? 'active' : ''}`}
              style={{ border: '1px solid rgba(20, 184, 166, 0.45)', fontWeight: 800 }}
            >
              <span aria-hidden="true"><Icon from="📚" size={18} /></span>
              <span>{tr(lang, 'المصادر والمراجع', 'References & Sources', 'Sources & Références', 'Fuentes y Referencias', 'Quellen & Referenzen')}</span>
            </NavLink>
          </div>

          {/* Expandable Sub-Items Panel for Selected Ribbon Category */}
          {activeRibbonCategory && (
            <div className="ribbon-dropdown-panel" role="region" aria-label={activeRibbonCategory.title}>
              <div className="wrap ribbon-dropdown-inner">
                <div className="ribbon-dropdown-header">
                  <div className="ribbon-dropdown-title-group">
                    <span className="ribbon-dropdown-icon" aria-hidden="true"><Icon from={activeRibbonCategory.icon} size={20} /></span>
                    <div>
                      <b className="ribbon-dropdown-title">{activeRibbonCategory.title}</b>
                      <span className="ribbon-dropdown-sub">{activeRibbonCategory.subtitle}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ribbon-dropdown-close"
                    onClick={() => setOpenRibbonCatId(null)}
                    aria-label={tr(lang, 'إغلاق القسم', 'Close category', 'Fermer', 'Cerrar')}
                  >
                    <Icon from="✕" size={18} />
                  </button>
                </div>

                <div className="ribbon-dropdown-grid">
                  {activeRibbonCategory.items.map((subItem) => {
                    const active = isRouteMatchingItem(subItem.to, pathname);
                    return (
                      <NavLink
                        key={subItem.to}
                        to={subItem.to}
                        onClick={() => setOpenRibbonCatId(null)}
                        className={`ribbon-sub-item${active ? ' active' : ''}`}
                      >
                        <span className="ribbon-sub-icon" aria-hidden="true"><Icon from={subItem.icon} size={18} /></span>
                        <span className="ribbon-sub-text">{subItem.key ? t(subItem.key) : subItem.shortLabel}</span>
                        <span className="ribbon-sub-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Edge-Attached Dark Teal Glassmorphism Navigation Sidebar with Collapsible Groups */}
      {drawerOpen && (
        <div
          className={`drawer-backdrop${drawerClosing ? ' is-closing' : ''}`}
          dir={pageDir}
          onClick={() => closeDrawer(true)}
          role="presentation"
        >
          <nav
            id="site-sections-drawer"
            key={pageDir}
            dir={pageDir}
            className={`drawer-panel${drawerClosing ? ' is-closing' : ''}`}
            onClick={(e) => e.stopPropagation()}
            aria-label={tr(lang, 'القائمة الجانبية لجميع الأقسام', 'Side menu', 'Menu latéral', 'Menú lateral')}
          >
            <div className="drawer-header">
              <div className="drawer-brand">
                <img
                  src={`${import.meta.env.BASE_URL}favicon-192.png`}
                  alt=""
                  aria-hidden="true"
                  style={{ width: '34px', height: '34px', borderRadius: '9px', objectFit: 'cover', flexShrink: 0 }}
                />
                <div className="drawer-brand-text">
                  <b>{tr(lang, 'أقسام المنصة السريرية', 'Clinical Portal Menu', 'Menu du Portail Clinique', 'Menú del Portal Clínico')}</b>
                  <small className="drawer-subtitle">
                    {tr(lang, 'مجمعة حسب التخصص لسهولة الوصول', 'Grouped by category for quick access', 'Regroupés par catégorie', 'Agrupados por categoría')}
                  </small>
                </div>
              </div>
              <button
                type="button"
                ref={drawerCloseBtnRef}
                className="drawer-close-btn"
                onClick={() => closeDrawer(true)}
                aria-label={tr(lang, 'إغلاق القائمة', 'Close menu', 'Fermer le menu', 'Cerrar menú')}
                title={tr(lang, 'إغلاق (Esc)', 'Close (Esc)', 'Fermer (Esc)', 'Cerrar (Esc)')}
              >
                <Icon from="✕" size={18} />
              </button>
            </div>

            {/* Quick Language Selector inside Drawer */}
            <div className="drawer-lang-bar" aria-label={tr(lang, 'اختيار اللغة', 'Language selection', 'Choix de la langue', 'Selección de idioma')}>
              {SUPPORTED_LANGS.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  className={`drawer-lang-pill${item.code === lang ? ' active' : ''}`}
                  onClick={() => setLang(item.code)}
                >
                  <Icon from="🌐" size={16} />
                  <span>{item.nativeLabel}</span>
                </button>
              ))}
            </div>

            <div className="drawer-links">
              {/* Direct Home Item */}
              <NavLink
                to="/"
                end
                onClick={() => closeDrawer(false)}
                className={({ isActive }) => `drawer-item ${isActive ? 'active' : ''}`}
              >
                <span className="item-icon" aria-hidden="true"><Icon from="🏠" size={20} /></span>
                <span className="item-title">{t('navHome')}</span>
                <span className="item-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
              </NavLink>

              {/* Direct Top-Level Scientific References & Sources Item in Drawer */}
              <NavLink
                to="/methodology"
                onClick={() => closeDrawer(false)}
                className={({ isActive }) => `drawer-item ${isActive ? 'active' : ''}`}
                style={{ border: '1px solid rgba(20, 184, 166, 0.4)', background: 'rgba(20, 184, 166, 0.12)' }}
              >
                <span className="item-icon" aria-hidden="true"><Icon from="📚" size={20} /></span>
                <span className="item-title">
                  {tr(lang, 'موسوعة المصادر والمراجع العلمية للموقع', 'Complete Website Scientific References', 'Sources & Références Scientifiques', 'Fuentes y Referencias Científicas')}
                </span>
                <span className="item-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
              </NavLink>

              {/* Helper bar to Expand/Collapse all groups */}
              <div className="drawer-groups-toolbar">
                <span className="drawer-groups-hint">
                  {tr(lang, 'اضغط على أي قسم لعرض أدواته:', 'Tap a category to expand tools:', 'Appuyez pour développer :', 'Toca para expandir:')}
                </span>
                <button
                  type="button"
                  className="drawer-expand-all-btn"
                  onClick={toggleAllDrawerGroups}
                >
                  {areAllDrawerGroupsOpen
                    ? tr(lang, 'طي الكل ▴', 'Collapse All ▴', 'Tout réduire ▴', 'Contraer todo ▴')
                    : tr(lang, 'فتح الكل ▾', 'Expand All ▾', 'Tout ouvrir ▾', 'Expandir todo ▾')}
                </button>
              </div>

              {/* 5 Categorized Accordion Groups */}
              {navCategories.map((cat) => {
                const isOpen = Boolean(openDrawerGroups[cat.id]);
                const hasActiveChild = cat.items.some((item) => isRouteMatchingItem(item.to, pathname));
                return (
                  <div
                    key={cat.id}
                    className={`drawer-group${isOpen ? ' is-open' : ''}${hasActiveChild ? ' has-active' : ''}`}
                  >
                    <button
                      type="button"
                      className={`drawer-group-trigger${hasActiveChild ? ' active-parent' : ''}`}
                      onClick={() => toggleDrawerGroup(cat.id)}
                      aria-expanded={isOpen}
                    >
                      <span className="item-icon group-icon" aria-hidden="true"><Icon from={cat.icon} size={20} /></span>
                      <div className="drawer-group-text">
                        <span className="drawer-group-title">{cat.title}</span>
                        <small className="drawer-group-sub">{cat.subtitle}</small>
                      </div>
                      <span className="drawer-group-badge" aria-hidden="true">{cat.items.length}</span>
                      <span className={`drawer-group-chevron${isOpen ? ' open' : ''}`} aria-hidden="true">▾</span>
                    </button>

                    {isOpen && (
                      <div className="drawer-group-items">
                        {cat.items.map((item) => (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            onClick={() => closeDrawer(false)}
                            className={({ isActive }) =>
                              `drawer-item drawer-sub-item ${isActive || isRouteMatchingItem(item.to, pathname) ? 'active' : ''}`
                            }
                          >
                            <span className="item-icon sub-icon" aria-hidden="true"><Icon from={item.icon} size={18} /></span>
                            <span className="item-title">{item.key ? t(item.key) : item.shortLabel}</span>
                            <span className="item-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="drawer-divider"></div>

              <button
                type="button"
                className="drawer-item"
                onClick={() => {
                  closeDrawer(false);
                  triggerOnboardingTourManually();
                }}
              >
                <span className="item-icon" aria-hidden="true"><Icon from="🧭" size={20} /></span>
                <span className="item-title">
                  {tr(lang, 'جولة تعريفية سريعة بالتطبيق', 'Quick App Walkthrough Tour')}
                </span>
                <span className="item-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
              </button>
              <button
                type="button"
                className="drawer-item"
                onClick={() => {
                  closeDrawer(false);
                  triggerUpdateCheckerManually();
                }}
              >
                <span className="item-icon" aria-hidden="true"><Icon from="🔄" size={20} /></span>
                <span className="item-title">
                  {tr(lang, 'فحص وتثبيت تحديثات التطبيق', 'Check for In-App Updates')}
                </span>
                <span className="item-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
              </button>
              <NavLink
                to="/admin"
                onClick={() => closeDrawer(false)}
                className={({ isActive }) => `drawer-item admin ${isActive ? 'active' : ''}`}
              >
                <span className="item-icon" aria-hidden="true"><Icon from="⚙️" size={20} /></span>
                <span className="item-title">{t('navAdmin')}</span>
                <span className="item-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
              </NavLink>

              {!user && (
                <>
                  <div className="drawer-divider"></div>
                  <button
                    type="button"
                    className="drawer-item drawer-auth-btn"
                    onClick={() => {
                      closeDrawer(false);
                      handleExitGuestMode();
                    }}
                  >
                    <span className="item-icon" aria-hidden="true"><Icon from="👤" size={20} /></span>
                    <span className="item-title">
                      {tr(lang, 'تسجيل الدخول (الخروج من وضع الزائر)', 'Sign In (Exit Guest Mode)', 'Connexion (Quitter le mode invité)', 'Iniciar sesión (Salir de invitado)')}
                    </span>
                    <span className="item-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
                  </button>
                </>
              )}

              {user && (
                <>
                  <div className="drawer-divider"></div>
                  <button
                    type="button"
                    className="drawer-item drawer-logout-btn"
                    onClick={() => {
                      closeDrawer(false);
                      setShowLogoutModal(true);
                    }}
                  >
                    <span className="item-icon" aria-hidden="true"><Icon from="🚪" size={20} /></span>
                    <span className="item-title">{tr(lang, 'تسجيل الخروج', 'Logout', 'Déconnexion', 'Cerrar sesión')}</span>
                    <span className="item-arrow" aria-hidden="true">{pageDir === 'rtl' ? '←' : '→'}</span>
                  </button>
                </>
              )}
            </div>
          </nav>
        </div>
      )}

      {/* Page Content */}
      <InstallPrompt />
      <SmartOfflineStatusBanner lang={lang} />
      <div ref={pageRef} className="page-enter">
        {children}
      </div>

      <GlobalPhoneAlarmOverlay />
      <OnboardingTour />
      <AppUpdateManager />

      {spotlightOpen && (
        <Suspense fallback={null}>
          <GlobalSpotlightModal isOpen={spotlightOpen} onClose={() => setSpotlightOpen(false)} />
        </Suspense>
      )}

      {/* Lazy-loaded Floating AI Assistant Bubble */}
      <Suspense fallback={null}>
        <ChatWidget />
      </Suspense>

      {/* Lazy-loaded Logout Modal */}
      {(showLogoutModal || authCtx.logoutModalOpen) && (
        <Suspense fallback={null}>
          <LogoutModal
            isOpen={showLogoutModal || authCtx.logoutModalOpen}
            onClose={() => {
              setShowLogoutModal(false);
              authCtx.closeLogoutModal();
            }}
          />
        </Suspense>
      )}

      {/* Professional Academic & Medical Footer on All Pages */}
      <footer className="pro-footer">
        <div className="wrap pro-footer-grid">
          <div>
            <div className="row" style={{ gap: '10px', marginBottom: '8px' }}>
              <img
                src={`${import.meta.env.BASE_URL}favicon-192.png`}
                alt=""
                aria-hidden="true"
                style={{ width: '36px', height: '36px', borderRadius: '10px', objectFit: 'cover', flexShrink: 0 }}
              />
              <div>
                <b style={{ fontSize: '1.05rem', color: '#fff' }}>{t('appName')}</b>
              </div>
            </div>
            <p className="small" style={{ color: '#cbd5e1', lineHeight: 1.6 }}>
              {tr(
                lang,
                'المنصة الرقمية الوطنية للتوعية بالاستخدام الرشيد للمضادات الحيوية ومكافحة مقاومة الميكروبات (AMR) وفق أحدث دلائل هيئة الدواء المصرية ومنظمة الصحة العالمية.',
                'Digital health portal for rational antibiotic stewardship and antimicrobial resistance (AMR) education aligned with EDA and WHO guidelines.',
                'Portail numérique de santé pour le bon usage des antibiotiques et la lutte contre l’antibiorésistance (AMR), aligné sur les directives de l’OMS et de l’EDA.',
                'Portal digital de salud para el uso racional de antibióticos y la educación sobre resistencia antimicrobiana (RAM), aligné con las guías de la OMS y la EDA.'
              )}
            </p>
          </div>

          <div>
            <h4 style={{ color: '#fff', margin: '0 0 10px' }}>
              {tr(lang, 'الأدوات السريرية السريعة', 'Quick Clinical Tools', 'Outils Cliniques Rapides', 'Herramientas Clínicas Rápidas')}
            </h4>
            <ul className="pro-footer-links">
              <li><Link to="/medicines">{tr(lang, 'السجل الدوائي المصري (206 عبوات)', 'Egyptian Drug Registry (206)', 'Registre des Médicaments (206)', 'Registro de Medicamentos (206)')}</Link></li>
              <li><Link to="/games">{tr(lang, 'مركز الألعاب والمحاكاة الطبية 3D', 'Game Center & 3D Medical Simulator', 'Centre de Jeux & Simulateur 3D', 'Centro de Juegos y Simulador 3D')}</Link></li>
              <li><Link to="/scan">{tr(lang, 'ماسح الباركود الخطي ورموز QR', 'Barcode & QR Scanner', 'Scanner Code-Barres & QR', 'Escáner de Código de Barras y QR')}</Link></li>
              <li><Link to="/allergy-checker">{tr(lang, 'فاحص الحساسية الدوائية المتقاطعة', 'Drug Allergy Safety Checker', 'Vérificateur d’Allergies Croisées', 'Verificador de Alergias Medicamentosas')}</Link></li>
              <li><Link to="/pediatric-helper">{tr(lang, 'حاسبة جرعات شراب الأطفال', 'Pediatric Dosage Calculator', 'Calculateur Posologique Pédiatrique', 'Calculadora de Dosis Pediátrica')}</Link></li>
              <li><Link to="/safe-disposal">{tr(lang, 'دليل التخلص الآمن وحماية البيئة', 'Safe Antibiotic Disposal', 'Guide d’Élimination Sûre', 'Guía de Eliminación Segura')}</Link></li>
            </ul>
          </div>

          <div>
            <h4 style={{ color: '#fff', margin: '0 0 10px' }}>
              {tr(lang, 'المصادر الطبية الرسمية والطوارئ', 'Official Sources & Emergency', 'Sources Officielles & Urgences', 'Fuentes Oficiales y Emergencias')}
            </h4>
            <ul className="pro-footer-links">
              <li>
                <a href="https://edaegypt.gov.eg" target="_blank" rel="noopener noreferrer">
                  {tr(lang, 'هيئة الدواء المصرية (EDA)', 'Egyptian Drug Authority (EDA)', 'Autorité Égyptienne des Médicaments (EDA)', 'Autoridad Egipcia de Medicamentos (EDA)')} ↗
                </a>
              </li>
              <li>
                <a href="https://www.who.int/health-topics/antimicrobial-resistance" target="_blank" rel="noopener noreferrer">
                  {tr(lang, 'منظمة الصحة العالمية (WHO AMR)', 'World Health Organization (WHO)', 'Organisation Mondiale de la Santé (OMS)', 'Organización Mundial de la Salud (OMS)')} ↗
                </a>
              </li>
              <li>
                <a href="https://medlineplus.gov/antibiotics.html" target="_blank" rel="noopener noreferrer">
                  {tr(lang, 'المكتبة الوطنية للطب (MedlinePlus)', 'NIH MedlinePlus Drug Info', 'Bibliothèque Nationale de Médecine (MedlinePlus)', 'Biblioteca Nacional de Medicina (MedlinePlus)')} ↗
                </a>
              </li>
              <li style={{ marginTop: '8px' }}>
                <a
                  href={`tel:${emergency.number}`}
                  style={{ color: '#fca5a5', fontWeight: 700, textDecoration: 'none' }}
                >
                  <Icon from="🚑" size={18} />{' '}
                  {tr(
                    lang,
                    `طوارئ الإسعاف (${emergency.flag} ${countryName}): ${emergency.number}`,
                    `Emergency Services (${emergency.flag} ${countryName}): ${emergency.number}`,
                    `Urgences Médicales (${emergency.flag} ${countryName}) : ${emergency.number}`,
                    `Emergencias Médicas (${emergency.flag} ${countryName}): ${emergency.number}`
                  )}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="wrap" style={{ marginTop: '18px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
          <Disclaimer compact />
          <div className="small" style={{ textAlign: 'center', color: '#94a3b8', marginTop: '8px' }}>
            © {new Date().getFullYear()} {t('appName')}
          </div>
        </div>
      </footer>
      {/* Fixed Mobile Bottom Navigation Bar (Thumb-Friendly App Bar matching UI Design) */}
      <style>{`
        .mobile-bottom-nav {
          display: none;
        }
        @media (max-width: 860px) {
          .guest-indicator {
            display: none !important;
          }
          .app {
            padding-bottom: calc(74px + env(safe-area-inset-bottom, 0px)) !important;
          }
          .floating-fab-stack {
            bottom: calc(82px + env(safe-area-inset-bottom, 0px)) !important;
          }
          .mobile-bottom-nav {
            position: fixed;
            bottom: 0;
            inset-inline: 0;
            height: calc(66px + env(safe-area-inset-bottom, 0px));
            padding-bottom: env(safe-area-inset-bottom, 0px);
            background: rgba(255, 255, 255, 0.96);
            backdrop-filter: blur(14px);
            -webkit-backdrop-filter: blur(14px);
            border-top: 1px solid rgba(148, 163, 184, 0.25);
            box-shadow: 0 -8px 26px rgba(15, 23, 42, 0.08);
            display: grid;
            grid-template-columns: repeat(5, 1fr);
            align-items: center;
            z-index: 9050;
          }
          [data-theme="dark"] .mobile-bottom-nav {
            background: rgba(15, 23, 42, 0.95);
            border-top-color: rgba(51, 65, 85, 0.6);
            box-shadow: 0 -8px 26px rgba(0, 0, 0, 0.45);
          }
          .mb-nav-item {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            text-decoration: none;
            color: #64748b;
            font-size: 0.7rem;
            font-weight: 800;
            padding: 6px 2px;
            position: relative;
            transition: color 0.18s ease;
          }
          [data-theme="dark"] .mb-nav-item {
            color: #94a3b8;
          }
          .mb-nav-item.active {
            color: #0a6b7c;
          }
          [data-theme="dark"] .mb-nav-item.active {
            color: #2dd4bf;
          }
          .mb-nav-item.active::before {
            content: "";
            position: absolute;
            top: 0;
            width: 28px;
            height: 3px;
            border-radius: 99px;
            background: #0a6b7c;
          }
          .mb-nav-icon {
            font-size: 1.22rem;
            line-height: 1;
          }
          .mb-nav-center-wrap {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            text-decoration: none;
            margin-top: -22px;
          }
          .mb-nav-center-circle {
            width: 52px;
            height: 52px;
            border-radius: 50%;
            background: linear-gradient(135deg, #14b8a6 0%, #0b3c5d 100%);
            color: #ffffff;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1.45rem;
            box-shadow: 0 8px 22px rgba(13, 148, 136, 0.45);
            border: 3px solid #ffffff;
            transition: transform 0.2s ease;
          }
          [data-theme="dark"] .mb-nav-center-circle {
            border-color: #0f172a;
          }
          .mb-nav-center-wrap:active .mb-nav-center-circle {
            transform: scale(0.95);
          }
          .mb-nav-center-label {
            font-size: 0.68rem;
            font-weight: 900;
            color: #0a6b7c;
            margin-top: 3px;
            white-space: nowrap;
          }
          [data-theme="dark"] .mb-nav-center-label {
            color: #2dd4bf;
          }
        }
        @media print {
          .mobile-bottom-nav {
            display: none !important;
          }
        }
      `}</style>

      <nav
        className="mobile-bottom-nav"
        aria-label={tr(lang, 'شريط التنقل السفلي', 'Bottom navigation')}
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) => `mb-nav-item mb-nav-home${isActive ? ' active' : ''}`}
        >
          <Icon from="🏠" size={20} />
          <span>{tr(lang, 'الرئيسية', 'Home', 'Accueil', 'Inicio')}</span>
        </NavLink>

        <NavLink
          to="/medicines"
          className={({ isActive }) =>
            `mb-nav-item mb-nav-meds${isActive || pathname.startsWith('/medicine/') ? ' active' : ''}`
          }
        >
          <Icon from="💊" size={20} />
          <span>{tr(lang, 'الأدوية', 'Drugs', 'Médicaments', 'Medicamentos')}</span>
        </NavLink>

        <NavLink to="/complete-checkup" className="mb-nav-center-wrap">
          <div className="mb-nav-center-circle" aria-hidden="true">
            <Icon from="⚡" size={18} />
          </div>
          <span className="mb-nav-center-label">
            {tr(lang, 'افحص روشتتك', 'Check Rx')}
          </span>
        </NavLink>

        <NavLink
          to="/assistant"
          className={({ isActive }) => `mb-nav-item mb-nav-assist${isActive ? ' active' : ''}`}
        >
          <Icon from="🤖" size={20} />
          <span>{tr(lang, 'المساعد', 'Assistant', 'Assistant', 'Asistente')}</span>
        </NavLink>


        <button
          type="button"
          className="mb-nav-item mb-nav-emergency"
          onClick={() => {
            window.dispatchEvent(new CustomEvent('aa:open-sos'));
          }}
          aria-label={tr(
            lang,
            `طوارئ الإسعاف ${emergency.number}`,
            `Emergency services ${emergency.number}`,
            `Urgences ${emergency.number}`,
            `Emergencias ${emergency.number}`
          )}
        >
          <Icon from="🚨" size={20} />
          <span>{tr(lang, 'طوارئ', 'Emergency', 'Urgences', 'Emergencias')}</span>
        </button>
      </nav>
    </div>
  );
}
