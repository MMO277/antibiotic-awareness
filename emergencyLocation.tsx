import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { Lang, registerEmergencyTextTransform } from './types';
import { useLang } from './i18n';

export interface EmergencyCountryInfo {
  code: string;
  number: string;
  flag: string;
  name: {
    ar: string;
    en: string;
    fr: string;
    es: string;
    de?: string;
  };
}

const STORAGE_OVERRIDE_KEY = 'aa_emergency_country_override';

// Egypt is the default emergency country. Nothing here guesses a country from the
// visitor's IP, timezone or browser language: a wrong guess showed a US number
// (911) to Egyptian visitors. Visitors abroad can still pick their country.
export const DEFAULT_COUNTRY_CODE = 'EG';

export const FEATURED_EMERGENCY_COUNTRIES: EmergencyCountryInfo[] = [
  // Arab Countries
  { code: 'EG', number: '123', flag: '🇪🇬', name: { ar: 'مصر', en: 'Egypt', fr: 'Égypte', es: 'Egipto' } },
  { code: 'SA', number: '911', flag: '🇸🇦', name: { ar: 'السعودية', en: 'Saudi Arabia', fr: 'Arabie saoudite', es: 'Arabia Saudita' } },
  { code: 'AE', number: '999', flag: '🇦🇪', name: { ar: 'الإمارات', en: 'UAE', fr: 'Émirats arabes unis', es: 'Emiratos Árabes Unidos' } },
  { code: 'KW', number: '112', flag: '🇰🇼', name: { ar: 'الكويت', en: 'Kuwait', fr: 'Koweït', es: 'Kuwait' } },
  { code: 'QA', number: '999', flag: '🇶🇦', name: { ar: 'قطر', en: 'Qatar', fr: 'Qatar', es: 'Catar' } },
  { code: 'BH', number: '999', flag: '🇧🇭', name: { ar: 'البحرين', en: 'Bahrain', fr: 'Bahreïn', es: 'Baréin' } },
  { code: 'OM', number: '9999', flag: '🇴🇲', name: { ar: 'سلطنة عُمان', en: 'Oman', fr: 'Oman', es: 'Omán' } },
  { code: 'JO', number: '911', flag: '🇯🇴', name: { ar: 'الأردن', en: 'Jordan', fr: 'Jordanie', es: 'Jordania' } },
  { code: 'IQ', number: '911', flag: '🇮🇶', name: { ar: 'العراق', en: 'Iraq', fr: 'Irak', es: 'Irak' } },
  { code: 'LB', number: '112', flag: '🇱🇧', name: { ar: 'لبنان', en: 'Lebanon', fr: 'Liban', es: 'Líbano' } },
  { code: 'PS', number: '101', flag: '🇵🇸', name: { ar: 'فلسطين', en: 'Palestine', fr: 'Palestine', es: 'Palestina' } },
  { code: 'SY', number: '110', flag: '🇸🇾', name: { ar: 'سوريا', en: 'Syria', fr: 'Syrie', es: 'Siria' } },
  { code: 'YE', number: '199', flag: '🇾🇪', name: { ar: 'اليمن', en: 'Yemen', fr: 'Yémen', es: 'Yemen' } },
  { code: 'SD', number: '999', flag: '🇸🇩', name: { ar: 'السودان', en: 'Sudan', fr: 'Soudan', es: 'Sudán' } },
  { code: 'LY', number: '1515', flag: '🇱🇾', name: { ar: 'ليبيا', en: 'Libya', fr: 'Libye', es: 'Libia' } },
  { code: 'TN', number: '190', flag: '🇹🇳', name: { ar: 'تونس', en: 'Tunisia', fr: 'Tunisie', es: 'Túnez' } },
  { code: 'DZ', number: '14', flag: '🇩🇿', name: { ar: 'الجزائر', en: 'Algeria', fr: 'Algérie', es: 'Argelia' } },
  { code: 'MA', number: '15', flag: '🇲🇦', name: { ar: 'المغرب', en: 'Morocco', fr: 'Maroc', es: 'Marruecos' } },
  { code: 'MR', number: '101', flag: '🇲🇷', name: { ar: 'موريتانيا', en: 'Mauritania', fr: 'Mauritanie', es: 'Mauritania' } },
  { code: 'SO', number: '888', flag: '🇸🇴', name: { ar: 'الصومال', en: 'Somalia', fr: 'Somalie', es: 'Somalia' } },
  { code: 'DJ', number: '19', flag: '🇩🇯', name: { ar: 'جيبوتي', en: 'Djibouti', fr: 'Djibouti', es: 'Yibuti' } },
  { code: 'KM', number: '17', flag: '🇰🇲', name: { ar: 'جزر القمر', en: 'Comoros', fr: 'Comores', es: 'Comoras' } },

  // Major Global Countries
  { code: 'US', number: '911', flag: '🇺🇸', name: { ar: 'الولايات المتحدة', en: 'United States', fr: 'États-Unis', es: 'Estados Unidos' } },
  { code: 'CA', number: '911', flag: '🇨🇦', name: { ar: 'كندا', en: 'Canada', fr: 'Canada', es: 'Canadá' } },
  { code: 'GB', number: '999', flag: '🇬🇧', name: { ar: 'المملكة المتحدة', en: 'United Kingdom', fr: 'Royaume-Uni', es: 'Reino Unido' } },
  { code: 'IE', number: '112', flag: '🇮🇪', name: { ar: 'أيرلندا', en: 'Ireland', fr: 'Irlande', es: 'Irlanda' } },
  { code: 'FR', number: '112', flag: '🇫🇷', name: { ar: 'فرنسا', en: 'France', fr: 'France', es: 'Francia' } },
  { code: 'DE', number: '112', flag: '🇩🇪', name: { ar: 'ألمانيا', en: 'Germany', fr: 'Allemagne', es: 'Alemania' } },
  { code: 'ES', number: '112', flag: '🇪🇸', name: { ar: 'إسبانيا', en: 'Spain', fr: 'Espagne', es: 'España' } },
  { code: 'IT', number: '112', flag: '🇮🇹', name: { ar: 'إيطاليا', en: 'Italy', fr: 'Italie', es: 'Italia' } },
  { code: 'NL', number: '112', flag: '🇳🇱', name: { ar: 'هولندا', en: 'Netherlands', fr: 'Pays-Bas', es: 'Países Bajos' } },
  { code: 'BE', number: '112', flag: '🇧🇪', name: { ar: 'بلجيكا', en: 'Belgium', fr: 'Belgique', es: 'Bélgica' } },
  { code: 'CH', number: '112', flag: '🇨🇭', name: { ar: 'سويسرا', en: 'Switzerland', fr: 'Suisse', es: 'Suiza' } },
  { code: 'AT', number: '112', flag: '🇦🇹', name: { ar: 'النمسا', en: 'Austria', fr: 'Autriche', es: 'Austria' } },
  { code: 'SE', number: '112', flag: '🇸🇪', name: { ar: 'السويد', en: 'Sweden', fr: 'Suède', es: 'Suecia' } },
  { code: 'NO', number: '113', flag: '🇳🇴', name: { ar: 'النرويج', en: 'Norway', fr: 'Norvège', es: 'Noruega' } },
  { code: 'DK', number: '112', flag: '🇩🇰', name: { ar: 'الدنمارك', en: 'Denmark', fr: 'Danemark', es: 'Dinamarca' } },
  { code: 'FI', number: '112', flag: '🇫🇮', name: { ar: 'فنلندا', en: 'Finland', fr: 'Finlande', es: 'Finlandia' } },
  { code: 'PL', number: '112', flag: '🇵🇱', name: { ar: 'بولندا', en: 'Poland', fr: 'Pologne', es: 'Polonia' } },
  { code: 'PT', number: '112', flag: '🇵🇹', name: { ar: 'البرتغال', en: 'Portugal', fr: 'Portugal', es: 'Portugal' } },
  { code: 'GR', number: '112', flag: '🇬🇷', name: { ar: 'اليونان', en: 'Greece', fr: 'Grèce', es: 'Grecia' } },
  { code: 'TR', number: '112', flag: '🇹🇷', name: { ar: 'تركيا', en: 'Turkey', fr: 'Turquie', es: 'Turquía' } },
  { code: 'RU', number: '112', flag: '🇷🇺', name: { ar: 'روسيا', en: 'Russia', fr: 'Russie', es: 'Rusia' } },
  { code: 'UA', number: '112', flag: '🇺🇦', name: { ar: 'أوكرانيا', en: 'Ukraine', fr: 'Ukraine', es: 'Ucrania' } },
  { code: 'IN', number: '112', flag: '🇮🇳', name: { ar: 'الهند', en: 'India', fr: 'Inde', es: 'India' } },
  { code: 'PK', number: '1122', flag: '🇵🇰', name: { ar: 'باكستان', en: 'Pakistan', fr: 'Pakistan', es: 'Pakistán' } },
  { code: 'BD', number: '999', flag: '🇧🇩', name: { ar: 'بنغلاديش', en: 'Bangladesh', fr: 'Bangladesh', es: 'Bangladés' } },
  { code: 'ID', number: '112', flag: '🇮🇩', name: { ar: 'إندونيسيا', en: 'Indonesia', fr: 'Indonésie', es: 'Indonesia' } },
  { code: 'MY', number: '999', flag: '🇲🇾', name: { ar: 'ماليزيا', en: 'Malaysia', fr: 'Malaisie', es: 'Malasia' } },
  { code: 'SG', number: '995', flag: '🇸🇬', name: { ar: 'سنغافورة', en: 'Singapore', fr: 'Singapour', es: 'Singapur' } },
  { code: 'TH', number: '1669', flag: '🇹🇭', name: { ar: 'تايلاند', en: 'Thailand', fr: 'Thaïlande', es: 'Tailandia' } },
  { code: 'PH', number: '911', flag: '🇵🇭', name: { ar: 'الفلبين', en: 'Philippines', fr: 'Philippines', es: 'Filipinas' } },
  { code: 'CN', number: '120', flag: '🇨🇳', name: { ar: 'الصين', en: 'China', fr: 'Chine', es: 'China' } },
  { code: 'JP', number: '119', flag: '🇯🇵', name: { ar: 'اليابان', en: 'Japan', fr: 'Japon', es: 'Japón' } },
  { code: 'KR', number: '119', flag: '🇰🇷', name: { ar: 'كوريا الجنوبية', en: 'South Korea', fr: 'Corée du Sud', es: 'Corea del Sur' } },
  { code: 'AU', number: '000', flag: '🇦🇺', name: { ar: 'أستراليا', en: 'Australia', fr: 'Australie', es: 'Australia' } },
  { code: 'NZ', number: '111', flag: '🇳🇿', name: { ar: 'نيوزيلندا', en: 'New Zealand', fr: 'Nouvelle-Zélande', es: 'Nueva Zelanda' } },
  { code: 'ZA', number: '112', flag: '🇿🇦', name: { ar: 'جنوب أفريقيا', en: 'South Africa', fr: 'Afrique du Sud', es: 'Sudáfrica' } },
  { code: 'NG', number: '112', flag: '🇳🇬', name: { ar: 'نيجيريا', en: 'Nigeria', fr: 'Nigéria', es: 'Nigeria' } },
  { code: 'KE', number: '999', flag: '🇰🇪', name: { ar: 'كينيا', en: 'Kenya', fr: 'Kenya', es: 'Kenia' } },
  { code: 'ET', number: '907', flag: '🇪🇹', name: { ar: 'إثيوبيا', en: 'Ethiopia', fr: 'Éthiopie', es: 'Etiopía' } },
  { code: 'GH', number: '112', flag: '🇬🇭', name: { ar: 'غانا', en: 'Ghana', fr: 'Ghana', es: 'Ghana' } },
  { code: 'BR', number: '192', flag: '🇧🇷', name: { ar: 'البرازيل', en: 'Brazil', fr: 'Brésil', es: 'Brasil' } },
  { code: 'MX', number: '911', flag: '🇲🇽', name: { ar: 'المكسيك', en: 'Mexico', fr: 'Mexique', es: 'México' } },
  { code: 'AR', number: '911', flag: '🇦🇷', name: { ar: 'الأرجنتين', en: 'Argentina', fr: 'Argentine', es: 'Argentina' } },
  { code: 'CO', number: '123', flag: '🇨🇴', name: { ar: 'كولومبيا', en: 'Colombia', fr: 'Colombie', es: 'Colombia' } },
  { code: 'CL', number: '131', flag: '🇨🇱', name: { ar: 'تشيلي', en: 'Chile', fr: 'Chili', es: 'Chile' } },
  { code: 'GLOBAL', number: '112', flag: '🌍', name: { ar: 'الطوارئ الدولي الموحد', en: 'International Emergency', fr: 'Urgences Internationales', es: 'Emergencia Internacional' } },
];

const FEATURED_BY_CODE = new Map<string, EmergencyCountryInfo>(
  FEATURED_EMERGENCY_COUNTRIES.map((c) => [c.code.toUpperCase(), c])
);

// Comprehensive fallback lookup of general emergency numbers for remaining ISO 3166-1 alpha-2 codes
const ISO_EMERGENCY_NUMBERS: Record<string, string> = {
  AF: '112', AL: '112', AD: '112', AO: '112', AG: '911', AM: '911', AZ: '112',
  BS: '911', BB: '911', BY: '112', BZ: '911', BJ: '112', BT: '112', BO: '911',
  BA: '112', BW: '997', BN: '991', BG: '112', BF: '112', BI: '112', CV: '112',
  KH: '119', CM: '112', CF: '117', TD: '2251', KM: '17', CG: '112', CD: '112',
  CR: '911', CI: '185', HR: '112', CU: '104', CY: '112', CZ: '112', DO: '911',
  EC: '911', SV: '911', GQ: '112', ER: '112', EE: '112', SZ: '977', FJ: '911',
  GA: '1300', GM: '116', GE: '112', GT: '128', GN: '112', GW: '112', GY: '913',
  HT: '116', HN: '911', HK: '999', HU: '112', IS: '112', IR: '115', IL: '101',
  JM: '110', KZ: '112', KI: '994', XK: '112', KG: '112', LA: '1195', LV: '112',
  LS: '121', LR: '911', LI: '112', LT: '112', LU: '112', MO: '999', MG: '117',
  MW: '998', MV: '102', ML: '15', MT: '112', MH: '911', MU: '114', FM: '911',
  MD: '112', MC: '112', MN: '103', ME: '112', MZ: '119', MM: '192', NA: '112',
  NR: '111', NP: '102', NI: '128', NE: '15', KP: '119', MK: '112', PW: '911',
  PA: '911', PG: '111', PY: '911', PE: '106', RO: '112', RW: '912', KN: '911',
  LC: '911', VC: '911', WS: '911', SM: '118', ST: '112', SN: '1515', RS: '112',
  SC: '151', SL: '999', SK: '112', SI: '112', SB: '911', LK: '1990', SR: '115',
  TW: '119', TJ: '112', TZ: '112', TL: '112', TG: '118', TO: '911', TT: '811',
  TM: '03', TV: '911', UG: '999', UY: '911', UZ: '103', VU: '112', VA: '112',
  VE: '911', VN: '115', ZM: '999', ZW: '999',
};

function getFlagEmoji(countryCode: string): string {
  const clean = countryCode.trim().toUpperCase();
  if (clean.length !== 2 || !/^[A-Z]{2}$/.test(clean)) return '🌍';
  return String.fromCodePoint(
    127397 + clean.charCodeAt(0),
    127397 + clean.charCodeAt(1)
  );
}

function getDynamicCountryName(code: string, lang: Lang): string {
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const dn = new Intl.DisplayNames([lang], { type: 'region' });
      const resolved = dn.of(code.toUpperCase());
      if (resolved) return resolved;
    }
  } catch {
    /* ignore */
  }
  return code.toUpperCase();
}

export function resolveEmergencyCountryInfo(codeRaw: string | null | undefined): EmergencyCountryInfo {
  const code = (codeRaw || '').trim().toUpperCase();
  if (!code) return FEATURED_BY_CODE.get('EG')!;

  const featured = FEATURED_BY_CODE.get(code);
  if (featured) return featured;

  if (/^[A-Z]{2}$/.test(code)) {
    const number = ISO_EMERGENCY_NUMBERS[code] || '112';
    return {
      code,
      number,
      flag: getFlagEmoji(code),
      name: {
        ar: getDynamicCountryName(code, 'ar'),
        en: getDynamicCountryName(code, 'en'),
        fr: getDynamicCountryName(code, 'fr'),
        es: getDynamicCountryName(code, 'es'),
        de: getDynamicCountryName(code, 'de'),
      },
    };
  }

  return FEATURED_BY_CODE.get('EG')!;
}

let latestActiveEmergencyInfo: EmergencyCountryInfo = resolveEmergencyCountryInfo(DEFAULT_COUNTRY_CODE);

export function getCurrentEmergencyInfo(): EmergencyCountryInfo {
  return latestActiveEmergencyInfo;
}

export function pickCountryName(info: EmergencyCountryInfo, lang: Lang): string {
  return info.name[lang] || info.name.en || info.name.ar;
}

/**
 * Replaces hardcoded Egyptian emergency references (123 / في مصر / in Egypt)
 * inside static clinical data strings with the visitor's detected country & emergency number.
 */
export function formatEmergencyText(text: string, info: EmergencyCountryInfo, lang: Lang): string {
  if (!text) return text;
  if (info.code === 'EG') return text;

  const cName = pickCountryName(info, lang);
  const num = info.number;

  return text
    .replace(/\(123\s*في\s*مصر\)/g, `(${num} في ${cName})`)
    .replace(/بالإسعاف\s*المصري\s*\(123\)/g, `بالطوارئ في ${cName} (${num})`)
    .replace(/الإسعاف\s*المصري\s*\(123\)/g, `طوارئ ${cName} (${num})`)
    .replace(/رقم\s*123/g, `رقم ${num}`)
    .replace(/طوارئ\s*123/g, `طوارئ ${num}`)
    .replace(/\(123\s*in\s*Egypt\)/gi, `(${num} in ${cName})`)
    .replace(/\(123\s*en\s*Égypte\s*\/\s*112\)/gi, `(${num} — ${cName})`)
    .replace(/\(123\s*en\s*Egipto\s*\/\s*112\)/gi, `(${num} — ${cName})`)
    .replace(/\(123\)/g, `(${num})`);
}

interface EmergencyContextValue {
  emergency: EmergencyCountryInfo;
  countryName: string;
  selectedOverride: string;
  setCountryOverride: (code: string) => void;
  countriesList: EmergencyCountryInfo[];
}

const EmergencyLocationContext = createContext<EmergencyContextValue>({
  emergency: FEATURED_BY_CODE.get('EG')!,
  countryName: 'مصر',
  selectedOverride: DEFAULT_COUNTRY_CODE,
  setCountryOverride: () => {},
  countriesList: FEATURED_EMERGENCY_COUNTRIES,
});

export function useEmergencyLocation(): EmergencyContextValue {
  return useContext(EmergencyLocationContext);
}

export function EmergencyLocationProvider({ children }: { children: ReactNode }) {
  const { lang } = useLang();

  const [selectedOverride, setSelectedOverrideState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_OVERRIDE_KEY);
      if (saved && /^[A-Z]{2}$/.test(saved.trim().toUpperCase())) {
        return saved.trim().toUpperCase();
      }
    } catch {
      /* ignore */
    }
    return DEFAULT_COUNTRY_CODE;
  });

  const setCountryOverride = (code: string) => {
    const normalized = (code || DEFAULT_COUNTRY_CODE).trim().toUpperCase();
    setSelectedOverrideState(normalized);
    try {
      if (normalized === DEFAULT_COUNTRY_CODE) {
        localStorage.removeItem(STORAGE_OVERRIDE_KEY);
      } else {
        localStorage.setItem(STORAGE_OVERRIDE_KEY, normalized);
      }
    } catch {
      /* ignore */
    }
  };

  const emergency = useMemo(() => resolveEmergencyCountryInfo(selectedOverride), [selectedOverride]);
  const countryName = useMemo(() => pickCountryName(emergency, lang), [emergency, lang]);

  // Keep module-level reference in sync synchronously during render & register with pick()
  latestActiveEmergencyInfo = emergency;
  registerEmergencyTextTransform((txt, l) => formatEmergencyText(txt, latestActiveEmergencyInfo, l));

  useEffect(() => {
    latestActiveEmergencyInfo = emergency;
  }, [emergency]);

  const countriesList = FEATURED_EMERGENCY_COUNTRIES;

  const value = useMemo<EmergencyContextValue>(
    () => ({
      emergency,
      countryName,
      selectedOverride,
      setCountryOverride,
      countriesList,
    }),
    [emergency, countryName, selectedOverride, countriesList]
  );

  return (
    <EmergencyLocationContext.Provider value={value}>
      {children}
    </EmergencyLocationContext.Provider>
  );
}

registerEmergencyTextTransform((txt, l) => formatEmergencyText(txt, latestActiveEmergencyInfo, l));
