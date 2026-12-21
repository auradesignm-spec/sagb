import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { applyTheme, nextThemeMode, readStoredTheme, type ThemeMode } from '../lib/theme';
import { pickText, useLang } from '../lib/i18n';

interface ThemeToggleProps {
  variant?: 'sidebar' | 'compact';
  className?: string;
}

const THEME_SYNC_EVENT = 'sagb-theme-change';

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  variant = 'sidebar',
  className = '',
}) => {
  const lang = useLang();
  const [mode, setMode] = useState<ThemeMode>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('light')) {
      return 'light';
    }
    return readStoredTheme();
  });

  useEffect(() => {
    const syncFromEvent = (e: Event) => {
      const custom = e as CustomEvent<ThemeMode>;
      if (custom.detail === 'light' || custom.detail === 'dark') {
        setMode(custom.detail);
      }
    };
    const syncFromStorage = (e: StorageEvent) => {
      if (e.key === 'sagb_theme_v1') {
        const next = readStoredTheme();
        applyTheme(next);
        setMode(next);
      }
    };
    window.addEventListener(THEME_SYNC_EVENT, syncFromEvent);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener(THEME_SYNC_EVENT, syncFromEvent);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  const isLight = mode === 'light';

  const handleToggle = () => {
    const next = nextThemeMode(mode);
    applyTheme(next);
    setMode(next);
    window.dispatchEvent(new CustomEvent<ThemeMode>(THEME_SYNC_EVENT, { detail: next }));
  };

  if (variant === 'compact') {
    return (
      <button
        type="button"
        dir="ltr"
        role="switch"
        aria-checked={isLight}
        aria-label={
          isLight
            ? pickText(lang, 'التبديل إلى الوضع الليلي', 'Switch to Dark Mode')
            : pickText(lang, 'التبديل إلى الوضع النهاري', 'Switch to Light Mode')
        }
        title={
          isLight
            ? pickText(lang, 'الوضع النهاري — اضغط لليلي', 'Light Mode — Click for Dark')
            : pickText(lang, 'الوضع الليلي — اضغط للنهاري', 'Dark Mode — Click for Light')
        }
        onClick={handleToggle}
        className={`relative inline-flex items-center w-[60px] h-9 p-[3px] rounded-full transition-colors duration-200 cursor-pointer shrink-0 select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#6E0C12] ${
          isLight ? 'sagb-ios-track-light' : 'sagb-ios-track-dark'
        } ${className}`}
      >
        <motion.span
          initial={false}
          animate={{ x: isLight ? 24 : 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 34 }}
          className="sagb-ios-thumb relative z-10 w-7 h-7 rounded-full flex items-center justify-center"
        >
          <AnimatePresence mode="wait" initial={false}>
            {isLight ? (
              <motion.span
                key="sun"
                initial={{ opacity: 0, rotate: -45, scale: 0.7 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 45, scale: 0.7 }}
                transition={{ duration: 0.16 }}
                className="flex items-center justify-center"
              >
                <Sun className="w-3.5 h-3.5 text-[#5A0A0E]" style={{ color: '#5a0a0e' }} />
              </motion.span>
            ) : (
              <motion.span
                key="moon"
                initial={{ opacity: 0, rotate: 45, scale: 0.7 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: -45, scale: 0.7 }}
                transition={{ duration: 0.16 }}
                className="flex items-center justify-center"
              >
                <Moon className="w-3.5 h-3.5 text-[#0A0A0D]" style={{ color: '#0a0a0d' }} />
              </motion.span>
            )}
          </AnimatePresence>
        </motion.span>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isLight}
      aria-label={
        isLight
          ? pickText(lang, 'التبديل إلى الوضع الليلي', 'Switch to Dark Mode')
          : pickText(lang, 'التبديل إلى الوضع النهاري', 'Switch to Light Mode')
      }
      onClick={handleToggle}
      className={`sagb-ctrl-row w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl cursor-pointer select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#6E0C12] ${className}`}
    >
      <span className="flex items-center gap-2 text-[13px] font-bold whitespace-nowrap">
        {isLight ? (
          <Sun className="w-4 h-4 text-[#6E0C12] shrink-0" />
        ) : (
          <Moon className="w-4 h-4 text-[#A1A1AA] shrink-0" />
        )}
        <span>
          {isLight
            ? pickText(lang, 'الوضع النهاري', 'Light Mode')
            : pickText(lang, 'الوضع الليلي', 'Dark Mode')}
        </span>
      </span>

      <span
        dir="ltr"
        aria-hidden="true"
        className={`relative inline-flex items-center w-[48px] h-[28px] p-[3px] rounded-full transition-colors duration-200 shrink-0 ${
          isLight ? 'sagb-ios-track-light' : 'sagb-ios-track-dark'
        }`}
      >
        <motion.span
          initial={false}
          animate={{ x: isLight ? 20 : 0 }}
          transition={{ type: 'spring', stiffness: 540, damping: 34 }}
          className="sagb-ios-thumb w-5 h-5 rounded-full flex items-center justify-center"
        >
          {isLight ? (
            <Sun className="w-3 h-3" style={{ color: '#5a0a0e' }} />
          ) : (
            <Moon className="w-3 h-3" style={{ color: '#0a0a0d' }} />
          )}
        </motion.span>
      </span>
    </button>
  );
};
