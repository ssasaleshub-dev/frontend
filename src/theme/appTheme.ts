import { saveUserSetting } from '../services/userSettings';

/** Accent colours (like the macOS "Color" row), Liquid Glass style and Light / Dark mode. All saved on this device. */

export interface AppTheme {
  id: string;
  name: string;
  accent: string;
  hover: string;
  soft: string;
  /** Shades 50..900 that replace Tailwind's blue/indigo, so every blue button and link follows the colour */
  scale: string[];
}

export const THEMES: AppTheme[] = [
  { id: 'blue', name: 'Blue', accent: '#007aff', hover: '#0071e3', soft: '#e7f0ff', scale: [] },
  {
    id: 'purple', name: 'Purple', accent: '#7c3aed', hover: '#6d28d9', soft: '#ede9fe',
    scale: ['#f5f3ff', '#ede9fe', '#ddd6fe', '#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#6d28d9', '#5b21b6', '#4c1d95'],
  },
  {
    id: 'pink', name: 'Pink', accent: '#db2777', hover: '#be185d', soft: '#fce7f3',
    scale: ['#fdf2f8', '#fce7f3', '#fbcfe8', '#f9a8d4', '#f472b6', '#ec4899', '#db2777', '#be185d', '#9d174d', '#831843'],
  },
  {
    id: 'red', name: 'Red', accent: '#dc2626', hover: '#b91c1c', soft: '#fee2e2',
    scale: ['#fef2f2', '#fee2e2', '#fecaca', '#fca5a5', '#f87171', '#ef4444', '#dc2626', '#b91c1c', '#991b1b', '#7f1d1d'],
  },
  {
    id: 'orange', name: 'Orange', accent: '#ea580c', hover: '#c2410c', soft: '#ffedd5',
    scale: ['#fff7ed', '#ffedd5', '#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c', '#c2410c', '#9a3412', '#7c2d12'],
  },
  {
    id: 'yellow', name: 'Yellow', accent: '#d97706', hover: '#b45309', soft: '#fef3c7',
    scale: ['#fffbeb', '#fef3c7', '#fde68a', '#fcd34d', '#fbbf24', '#f59e0b', '#d97706', '#b45309', '#92400e', '#78350f'],
  },
  {
    id: 'green', name: 'Green', accent: '#16a34a', hover: '#15803d', soft: '#dcfce7',
    scale: ['#f0fdf4', '#dcfce7', '#bbf7d0', '#86efac', '#4ade80', '#22c55e', '#16a34a', '#15803d', '#166534', '#14532d'],
  },
  {
    id: 'graphite', name: 'Graphite', accent: '#475569', hover: '#334155', soft: '#e2e8f0',
    scale: ['#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1', '#94a3b8', '#64748b', '#475569', '#334155', '#1e293b', '#0f172a'],
  },
];

const KEY = 'ssa_app_theme_v2';
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

export const getSavedThemeId = (): string => {
  try {
    const id = localStorage.getItem(KEY) || 'blue';
    return THEMES.some((t) => t.id === id) ? id : 'blue';
  } catch {
    return 'blue';
  }
};

export function applyTheme(id: string, save = true): void {
  const theme = THEMES.find((t) => t.id === id) || THEMES[0];
  const root = document.documentElement;
  const reset = theme.id === 'blue';
  const vars: Record<string, string> = {
    '--ios-blue': theme.accent,
    '--ios-blue-hover': theme.hover,
    '--primary': theme.accent,
    '--primary-soft': theme.soft,
    '--blue': theme.accent,
    '--blue-soft': theme.soft,
  };
  SHADES.forEach((shade, i) => {
    if (theme.scale[i]) {
      vars[`--color-blue-${shade}`] = theme.scale[i];
      vars[`--color-indigo-${shade}`] = theme.scale[i];
    }
  });
  const all = new Set([...Object.keys(vars), ...SHADES.flatMap((x) => [`--color-blue-${x}`, `--color-indigo-${x}`])]);
  all.forEach((name) => (reset || !vars[name] ? root.style.removeProperty(name) : root.style.setProperty(name, vars[name])));
  if (reset) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme.id);
  if (save) {
    try {
      localStorage.setItem(KEY, theme.id);
    } catch {
      /* not remembered, still applied */
    }
    persistAppearance();
  }
}

if (typeof document !== 'undefined') applyTheme(getSavedThemeId(), false);

/* ---- Liquid Glass side panel: Clear or Tinted -------------------------------- */

export type GlassStyle = 'clear' | 'tinted';
const GLASS_KEY = 'ssa_glass_style_v1';

export const getSavedGlass = (): GlassStyle => {
  try {
    return localStorage.getItem(GLASS_KEY) === 'tinted' ? 'tinted' : 'clear';
  } catch {
    return 'clear';
  }
};

export function applyGlass(style: GlassStyle, save = true): void {
  document.documentElement.setAttribute('data-sidebar', style);
  if (save) {
    try {
      localStorage.setItem(GLASS_KEY, style);
    } catch {
      /* not remembered, still applied */
    }
    persistAppearance();
  }
}

if (typeof document !== 'undefined') applyGlass(getSavedGlass(), false);

/* ---- Light / Dark mode ------------------------------------------------------ */

export type ColorMode = 'light' | 'dark' | 'auto';
const MODE_KEY = 'ssa_color_mode_v1';

export const getSavedMode = (): ColorMode => {
  try {
    const m = localStorage.getItem(MODE_KEY);
    return m === 'dark' || m === 'auto' ? m : 'light';
  } catch {
    return 'light';
  }
};

const systemDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;

export function applyMode(mode: ColorMode, save = true): void {
  const dark = mode === 'dark' || (mode === 'auto' && systemDark());
  const root = document.documentElement;
  if (dark) root.setAttribute('data-mode', 'dark');
  else root.removeAttribute('data-mode');
  if (save) {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* not remembered, still applied */
    }
    persistAppearance();
  }
}

if (typeof document !== 'undefined') {
  applyMode(getSavedMode(), false);
  // Automatic mode follows the phone / computer setting while the app is open
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (getSavedMode() === 'auto') applyMode('auto', false);
  });
}

/* ---- Saved on the user's account -------------------------------------------- */

/** Sends the current look to the account, so it follows the user to other devices. */
export function persistAppearance(): void {
  saveUserSetting('appearance', { theme: getSavedThemeId(), mode: getSavedMode(), glass: getSavedGlass() });
}

/** Applies the look stored on the account. */
export function applyServerAppearance(value: any): void {
  if (!value || typeof value !== 'object') return;
  const theme = THEMES.some((t) => t.id === value.theme) ? value.theme : 'blue';
  const mode: ColorMode = value.mode === 'dark' || value.mode === 'auto' ? value.mode : 'light';
  const glass: GlassStyle = value.glass === 'tinted' ? 'tinted' : 'clear';
  try {
    localStorage.setItem(KEY, theme);
    localStorage.setItem(MODE_KEY, mode);
    localStorage.setItem(GLASS_KEY, glass);
  } catch {
    /* applied anyway */
  }
  applyTheme(theme, false);
  applyMode(mode, false);
  applyGlass(glass, false);
}

/** A different person signed in on this device: go back to the plain look before loading theirs. */
export function resetAppearanceLocal(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(MODE_KEY);
    localStorage.removeItem(GLASS_KEY);
  } catch {
    /* ignore */
  }
  applyTheme('blue', false);
  applyMode('light', false);
  applyGlass('clear', false);
}

/** True when this device already has a look the user picked (to carry it over to a new account once). */
export function hasLocalAppearance(): boolean {
  try {
    return !!(localStorage.getItem(KEY) || localStorage.getItem(MODE_KEY) || localStorage.getItem(GLASS_KEY));
  } catch {
    return false;
  }
}
