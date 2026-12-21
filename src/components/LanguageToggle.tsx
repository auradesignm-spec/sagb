import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Languages } from 'lucide-react';
import {
  applyLang,
  LANG_STORAGE_KEY,
  LANG_SYNC_EVENT,
  nextLangMode,
  readStoredLang,
  type LangMode,
} from '../lib/i18n';

interface LanguageToggleProps {
  variant?: 'sidebar' | 'compact';
  className?: string;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({
  variant = 'sidebar',
  className = '',
}) => {
  const [lang, setLang] = useState<LangMode>(() => {
    if (typeof document !== 'undefined') {
      const attr = document.documentElement.getAttribute('data-lang');
      if (attr === 'en' || attr === 'ar') return attr;
    }
    return readStoredLang();
  });

  useEffect(() => {
    const syncFromEvent = (e: Event) => {
      const custom = e as CustomEvent<LangMode>;
      if (custom.detail === 'ar' || custom.detail === 'en') {
        setLang(custom.detail);
      }
    };
    const syncFromStorage = (e: StorageEvent) => {
      if (e.key === LANG_STORAGE_KEY) {
        const next = readStoredLang();
        applyLang(next);
        setLang(next);
      }
    };
    window.addEventListener(LANG_SYNC_EVENT, syncFromEvent);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener(LANG_SYNC_EVENT, syncFromEvent);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  const isEn = lang === 'en';

  const selectLang = (next: LangMode) => {
    if (next === lang) return;
    applyLang(next);
    setLang(next);
    window.dispatchEvent(new CustomEvent<LangMode>(LANG_SYNC_EVENT, { detail: next }));
  };

  const handleToggle = () => {
    selectLang(nextLangMode(lang));
  };

  if (variant === 'compact') {
    return (
      <div
        dir="ltr"
        role="radiogroup"
        aria-label={isEn ? 'Interface language' : 'لغة الواجهة'}
        className={`sagb-seg-track relative inline-grid grid-cols-2 items-center h-9 min-w-[114px] p-[3px] rounded-full shrink-0 select-none ${className}`}
      >
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{ x: isEn ? '0%' : '100%' }}
          transition={{ type: 'spring', stiffness: 520, damping: 36 }}
          className="sagb-seg-thumb pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc(50%-3px)] rounded-full"
        />
        <button
          type="button"
          role="radio"
          aria-checked={isEn}
          onClick={() => selectLang('en')}
          className={`relative z-10 h-full px-3 rounded-full text-[11px] font-extrabold tracking-wide leading-none flex items-center justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#6E0C12] ${
            isEn ? 'sagb-seg-btn-active' : 'sagb-seg-btn-inactive'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={!isEn}
          onClick={() => selectLang('ar')}
          className={`relative z-10 h-full px-3 rounded-full text-[12px] font-bold leading-none flex items-center justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#6E0C12] ${
            !isEn ? 'sagb-seg-btn-active' : 'sagb-seg-btn-inactive'
          }`}
        >
          عربي
        </button>
      </div>
    );
  }

  return (
    <div
      onClick={handleToggle}
      role="group"
      aria-label={isEn ? 'Interface language' : 'لغة الواجهة'}
      className={`sagb-ctrl-row w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl cursor-pointer select-none ${className}`}
    >
      <span className="flex items-center gap-2 text-[13px] font-bold whitespace-nowrap">
        <Languages className="w-4 h-4 text-[#6E0C12] shrink-0" />
        <span>{isEn ? 'Language' : 'اللغة'}</span>
      </span>

      <div
        dir="ltr"
        role="radiogroup"
        aria-label={isEn ? 'Select language' : 'اختر اللغة'}
        onClick={(e) => e.stopPropagation()}
        className="sagb-seg-track-sidebar relative inline-grid grid-cols-2 items-center h-8 min-w-[100px] p-[3px] rounded-full shrink-0"
      >
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{ x: isEn ? '0%' : '100%' }}
          transition={{ type: 'spring', stiffness: 520, damping: 36 }}
          className="sagb-seg-thumb pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc(50%-3px)] rounded-full"
        />
        <button
          type="button"
          role="radio"
          aria-checked={isEn}
          onClick={() => selectLang('en')}
          className={`relative z-10 h-full px-2.5 rounded-full text-[11px] font-extrabold tracking-wide leading-none flex items-center justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#6E0C12] ${
            isEn ? 'sagb-seg-btn-active' : 'sagb-seg-btn-inactive'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={!isEn}
          onClick={() => selectLang('ar')}
          className={`relative z-10 h-full px-2.5 rounded-full text-[11.5px] font-bold leading-none flex items-center justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#6E0C12] ${
            !isEn ? 'sagb-seg-btn-active' : 'sagb-seg-btn-inactive'
          }`}
        >
          عربي
        </button>
      </div>
    </div>
  );
};
