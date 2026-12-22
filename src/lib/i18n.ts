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

export function roleLabel(
  role: 'executive' | 'admin' | 'head' | 'department_head' | 'deputy_head' | 'member',
  lang: LangMode
): string {
  if (lang === 'en') {
    if (role === 'executive') return 'Executive';
    if (role === 'admin') return 'Admin';
    if (role === 'head' || role === 'department_head') return 'Dept Head';
    if (role === 'deputy_head') return 'Deputy Head';
    return 'Member';
  }
  if (role === 'executive') return 'الإدارة العليا';
  if (role === 'admin') return 'أدمن';
  if (role === 'head' || role === 'department_head') return 'مدير قسم';
  if (role === 'deputy_head') return 'نائب مدير القسم';
  return 'عضو';
}

export function tierLabel(tierId: string, lang: LangMode, fallback?: string): string {
  const enMap: Record<string, string> = {
    rookie: 'Rising Member',
    strategist: 'Strategist',
    vanguard: 'Creative Vanguard',
    elite: 'SAGB Elite',
    legend: 'Leadership Legend',
  };
  const arMap: Record<string, string> = {
    rookie: 'عضو صاعد',
    strategist: 'استراتيجي',
    vanguard: 'طليعة الإبداع',
    elite: 'نخبة ساجب',
    legend: 'أسطورة القيادة',
  };
  return lang === 'en'
    ? enMap[tierId] || fallback || tierId
    : arMap[tierId] || fallback || tierId;
}

export function departmentCopy(
  slug: string,
  lang: LangMode,
  fallbackName: string,
  fallbackDescription: string
): { name: string; description: string } {
  if (lang !== 'en') {
    return { name: fallbackName, description: fallbackDescription };
  }
  const enDepts: Record<string, { name: string; description: string }> = {
    management: {
      name: 'Management Department',
      description:
        'Executive operations, official announcements, audit logs, and team performance tracking.',
    },
    planning: {
      name: 'Planning Department',
      description:
        'Timelines, task distribution, and milestone tracking for creative campaigns.',
    },
    ideas: {
      name: 'Ideas Department',
      description:
        'Collect, review, rate, approve creative ideas, and export executive PDF reports.',
    },
  };
  return enDepts[slug] || { name: fallbackName, description: fallbackDescription };
}

export function ideaCategoryLabel(
  category: string,
  lang: LangMode,
  fallback?: string
): string {
  const id = category.toLowerCase();
  const enMap: Record<string, string> = {
    marketing: 'Marketing Ideas',
    entertainment: 'Entertainment Ideas',
    advertising: 'Advertising Ideas',
    educational: 'Educational Ideas',
    'الأفكار التسويقية': 'Marketing Ideas',
    'الأفكار الترفيهية': 'Entertainment Ideas',
    'الأفكار الإعلانية': 'Advertising Ideas',
    'الأفكار التعليمية': 'Educational Ideas',
  };
  const arMap: Record<string, string> = {
    marketing: 'الأفكار التسويقية',
    entertainment: 'الأفكار الترفيهية',
    advertising: 'الأفكار الإعلانية',
    educational: 'الأفكار التعليمية',
  };
  if (lang === 'en') {
    return enMap[category] || enMap[id] || fallback || category;
  }
  return arMap[id] || fallback || category;
}

export function ideaStatusLabel(status: string, lang: LangMode): string {
  if (lang === 'en') {
    const map: Record<string, string> = {
      new: 'New',
      reviewing: 'Reviewing',
      approved: 'Approved',
      rejected: 'Rejected',
    };
    return map[status] || status;
  }
  const map: Record<string, string> = {
    new: 'جديدة',
    reviewing: 'قيد المراجعة',
    approved: 'معتمدة',
    rejected: 'مرفوضة',
  };
  return map[status] || status;
}

export function taskStatusLabel(status: string, lang: LangMode): string {
  if (lang === 'en') {
    const map: Record<string, string> = {
      todo: 'To Do',
      in_progress: 'In Progress',
      done: 'Done',
    };
    return map[status] || status;
  }
  const map: Record<string, string> = {
    todo: 'بانتظار البدء',
    in_progress: 'قيد التنفيذ',
    done: 'مكتملة',
  };
  return map[status] || status;
}

export function priorityLabel(priority: string, lang: LangMode): string {
  if (lang === 'en') {
    const map: Record<string, string> = {
      high: 'High',
      medium: 'Medium',
      low: 'Low',
    };
    return map[priority] || priority;
  }
  const map: Record<string, string> = {
    high: 'عالية',
    medium: 'متوسطة',
    low: 'عادية',
  };
  return map[priority] || priority;
}

export function pointsCategoryLabel(cat: string, lang: LangMode): string {
  if (lang !== 'en') return cat;
  const map: Record<string, string> = {
    'إنجاز حملة': 'Campaign Delivery',
    'فكرة معتمدة': 'Approved Idea',
    'التزام بالمواعيد': 'On-Time Delivery',
    'تعاون استثنائي': 'Outstanding Teamwork',
    'مبادرة قيادية': 'Leadership Initiative',
    'ملاحظة إدارية': 'Admin Note',
  };
  return map[cat] || cat;
}

export function formatEnglishNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', { numberingSystem: 'latn' }).format(safe);
}

export function formatPortalDate(isoString: string, lang: LangMode): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-SA-u-nu-latn', {
    numberingSystem: 'latn',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatPortalDateTime(isoString: string, lang: LangMode): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-SA-u-nu-latn', {
    numberingSystem: 'latn',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

