export type ThemeMode = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'sagb_theme_v1';

export function normalizeTheme(value: unknown): ThemeMode {
  return value === 'light' ? 'light' : 'dark';
}

export function readStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'dark';
  }
}

export function applyTheme(mode: ThemeMode): ThemeMode {
  const normalized = normalizeTheme(mode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(normalized);
    root.setAttribute('data-theme', normalized);
    root.style.colorScheme = normalized;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage quota / privacy errors
    }
  }
  return normalized;
}

export function nextThemeMode(current: ThemeMode): ThemeMode {
  return current === 'dark' ? 'light' : 'dark';
}
