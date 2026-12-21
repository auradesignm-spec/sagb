import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { applyTheme, nextThemeMode, readStoredTheme, type ThemeMode } from '../lib/theme';

interface ThemeToggleProps {
  variant?: 'sidebar' | 'compact';
  className?: string;
}

const THEME_SYNC_EVENT = 'sagb-theme-change';

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  variant = 'sidebar',
  className = '',
}) => {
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
        aria-label={isLight ? 'التبديل إلى الوضع الليلي' : 'التبديل إلى الوضع النهاري'}
        title={isLight ? 'الوضع النهاري — اضغط لليلي' : 'الوضع الليلي — اضغط للنهاري'}
        onClick={handleToggle}
        className={`relative inline-flex items-center w-14 h-8 p-1 rounded-full border-2 transition-colors duration-200 cursor-pointer shrink-0 select-none focus:outline-none focus-visible:outline-none focus-visible:border-[#E50914] ${
          isLight
            ? 'justify-end bg-[#FFFFFF] border-[#0A0A0A]'
            : 'justify-start bg-[#000000] border-white'
        } ${className}`}
      >
        <span
          className="absolute inset-0 flex items-center justify-between px-2 pointer-events-none"
          aria-hidden="true"
        >
          <Moon
            className={`w-3.5 h-3.5 transition-opacity duration-150 ${
              isLight ? 'opacity-100 text-[#0A0A0A]' : 'opacity-0'
            }`}
          />
          <Sun
            className={`w-3.5 h-3.5 transition-opacity duration-150 ${
              isLight ? 'opacity-0' : 'opacity-100 text-white'
            }`}
          />
        </span>
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 520, damping: 32 }}
          className="relative z-10 w-5 h-5 rounded-full bg-[#E50914] text-white shadow-md flex items-center justify-center"
        >
          {isLight ? (
            <Sun className="w-3 h-3 text-white" />
          ) : (
            <Moon className="w-3 h-3 text-white" />
          )}
        </motion.span>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isLight}
      aria-label={isLight ? 'التبديل إلى الوضع الليلي' : 'التبديل إلى الوضع النهاري'}
      onClick={handleToggle}
      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-colors duration-200 cursor-pointer select-none focus:outline-none focus-visible:outline-none focus-visible:border-[#E50914] ${
        isLight
          ? 'bg-[#FFFFFF] border-[#0A0A0A]/20 hover:border-[#E50914] text-[#0A0A0A]'
          : 'bg-[#000000] border-white/20 hover:border-[#E50914] text-white'
      } ${className}`}
    >
      <span className="flex items-center gap-2.5 text-sm font-bold whitespace-nowrap">
        {isLight ? (
          <Sun className="w-4 h-4 text-[#E50914] shrink-0" />
        ) : (
          <Moon className="w-4 h-4 text-[#FF1E2D] shrink-0" />
        )}
        <span>{isLight ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
      </span>

      <span
        dir="ltr"
        aria-hidden="true"
        className={`relative inline-flex items-center w-12 h-7 p-0.5 rounded-full border-2 transition-colors duration-200 shrink-0 ${
          isLight
            ? 'justify-end bg-[#E50914] border-[#E50914]'
            : 'justify-start bg-[#000000] border-white/80'
        }`}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 560, damping: 34 }}
          className="w-5 h-5 rounded-full shadow-sm theme-keep-white bg-[#FFFFFF]"
        />
      </span>
    </button>
  );
};
