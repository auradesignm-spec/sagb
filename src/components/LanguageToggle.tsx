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

  const handleToggle = () => {
    const next = nextLangMode(lang);
    applyLang(next);
    setLang(next);
    window.dispatchEvent(new CustomEvent<LangMode>(LANG_SYNC_EVENT, { detail: next }));
  };

  if (variant === 'compact') {
    return (
      <motion.button
        type="button"
        dir="ltr"
        role="switch"
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.94 }}
        aria-checked={isEn}
        aria-label={isEn ? 'Switch language to Arabic' : 'تبديل اللغة إلى الإنجليزية'}
        title={isEn ? 'English — Click for Arabic' : 'العربية — اضغط للإنجليزية'}
        onClick={handleToggle}
        className={`relative inline-flex items-center w-[66px] h-8 p-1 rounded-full border-2 transition-colors duration-200 cursor-pointer shrink-0 select-none focus:outline-none focus-visible:border-[#630404] bg-[var(--surface)] border-[var(--text)] ${className}`}
      >
        <span
          className="absolute inset-0 flex items-center justify-between px-2.5 text-[10px] font-extrabold pointer-events-none"
          aria-hidden="true"
        >
          <span className={isEn ? 'text-[var(--text)] opacity-90' : 'opacity-0'}>ع</span>
          <span className={isEn ? 'opacity-0' : 'text-[var(--text)] opacity-90'}>EN</span>
        </span>
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 540, damping: 32 }}
          className={`relative z-10 h-5 px-2 rounded-full bg-[#630404] text-white text-[10px] font-extrabold shadow-md flex items-center justify-center leading-none ${
            isEn ? 'ml-auto' : 'mr-auto'
          }`}
          style={{ color: '#ffffff' }}
        >
          {isEn ? 'EN' : 'ع'}
        </motion.span>
      </motion.button>
    );
  }

  return (
    <motion.button
      type="button"
      role="switch"
      whileTap={{ scale: 0.98 }}
      aria-checked={isEn}
      aria-label={isEn ? 'Switch language to Arabic' : 'تبديل اللغة إلى الإنجليزية'}
      onClick={handleToggle}
      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-colors duration-200 cursor-pointer select-none focus:outline-none focus-visible:border-[#630404] bg-[var(--surface)] border-[var(--border)] hover:border-[#630404] text-[var(--text)] ${className}`}
    >
      <span className="flex items-center gap-2.5 text-sm font-bold whitespace-nowrap">
        <Languages className="w-4 h-4 text-[#630404] shrink-0" />
        <span>{isEn ? 'Language' : 'اللغة'}</span>
      </span>

      <span
        dir="ltr"
        aria-hidden="true"
        className="relative inline-flex items-center w-[62px] h-7 p-0.5 rounded-full border-2 border-[#630404] bg-[#630404]/10 shrink-0"
      >
        <span className="absolute inset-0 flex items-center justify-between px-2 text-[10px] font-extrabold text-[var(--text)] opacity-70 pointer-events-none">
          <span className={isEn ? 'opacity-100' : 'opacity-0'}>ع</span>
          <span className={!isEn ? 'opacity-100' : 'opacity-0'}>EN</span>
        </span>
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 560, damping: 34 }}
          className={`relative z-10 h-5 px-2 rounded-full bg-[#630404] text-[10px] font-extrabold shadow-sm flex items-center justify-center leading-none ${
            isEn ? 'ml-auto' : 'mr-auto'
          }`}
          style={{ color: '#ffffff' }}
        >
          {isEn ? 'EN' : 'ع'}
        </motion.span>
      </span>
    </motion.button>
  );
};
