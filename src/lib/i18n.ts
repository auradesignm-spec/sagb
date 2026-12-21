import { useEffect, useState } from 'react';

export type LangMode = 'ar' | 'en';

export const LANG_STORAGE_KEY = 'sagb_lang_v1';
export const LANG_SYNC_EVENT = 'sagb-lang-change';

export function readStoredLang(): LangMode {
  if (typeof window === 'undefined') return 'ar';
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

export function nextLangMode(current: LangMode): LangMode {
  return current === 'ar' ? 'en' : 'ar';
}

export function applyLang(mode: LangMode): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.lang = mode;
    root.dir = mode === 'ar' ? 'rtl' : 'ltr';
    root.setAttribute('data-lang', mode);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, mode);
    } catch {
      // Ignore storage restrictions
    }
  }
}

export function useLang(): LangMode {
  const [lang, setLang] = useState<LangMode>(() => {
    if (typeof document !== 'undefined') {
      const attr = document.documentElement.getAttribute('data-lang');
      if (attr === 'en' || attr === 'ar') return attr;
    }
    return readStoredLang();
  });

  useEffect(() => {
    const onSync = (e: Event) => {
      const custom = e as CustomEvent<LangMode>;
      if (custom.detail === 'ar' || custom.detail === 'en') {
        setLang(custom.detail);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LANG_STORAGE_KEY) {
        const next = readStoredLang();
        applyLang(next);
        setLang(next);
      }
    };
    window.addEventListener(LANG_SYNC_EVENT, onSync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LANG_SYNC_EVENT, onSync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return lang;
}

export function pickText(lang: LangMode, ar: string, en: string): string {
  return lang === 'en' ? en : ar;
}
