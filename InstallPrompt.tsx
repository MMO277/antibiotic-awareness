import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useLang } from './i18n';
import { isNativePlatform } from './nativeAlarmService';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'pwa-install-dismissed';
export const APK_DIRECT_DOWNLOAD_URL =
  'https://github.com/MMO277/antibiotic-awareness/releases/latest/download/Antibiotic-Awareness.apk';

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
}

export default function InstallPrompt() {
  const { lang } = useLang();
  // The assistant is a conversation surface; an install banner above it is noise.
  const { pathname } = useLocation();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [hidden, setHidden] = useState<boolean>(() => {
    try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  });
  const [installed, setInstalled] = useState<boolean>(() => isStandalone());

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setDeferred(e as BeforeInstallPromptEvent); };
    const onInstalled = () => { setInstalled(true); setDeferred(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Hide inside the native Android APK or when already dismissed/installed
  if (pathname === '/assistant') return null;
  if (isNativePlatform() || installed || hidden) return null;

  const ios = isIos();
  const ar = lang === 'ar';
  const dismiss = () => {
    setHidden(true);
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
  };
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
  };

  return (
    <div className="install-strip" role="region" aria-label={ar ? 'تحميل التطبيق' : 'Download the app'}>
      <p className="install-strip-text">
        {ios
          ? (ar ? 'على iPhone/iPad: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».' : 'On iPhone/iPad: tap Share, then Add to Home Screen.')
          : (ar ? 'حمّل تطبيق الأندرويد (APK) لتنبيهات الجرعات والوصول السريع.' : 'Get the Android app (APK) for dose reminders and quick access.')}
      </p>
      <div className="install-strip-actions">
        {!ios && (
          <a
            className="install-strip-primary"
            href={APK_DIRECT_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {ar ? 'تحميل APK' : 'Download APK'}
          </a>
        )}
        {deferred && (
          <button type="button" className="install-strip-ghost" onClick={install}>
            {ar ? 'تثبيت ويب' : 'Install web'}
          </button>
        )}
        <button
          type="button"
          className="install-strip-close"
          onClick={dismiss}
          aria-label={ar ? 'إغلاق' : 'Close'}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
