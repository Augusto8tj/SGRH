import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type SgrhThemeId = 'azul' | 'esmeralda' | 'vinho' | 'grafite';

export interface SgrhThemeMeta {
  id: SgrhThemeId;
  nome: string;
  descricao: string;
  primaryHex: string;
  accentHex: string;
  tintHex: string;
  canvasHex: string;
  fontLabel: string;
  fontDisplayCss: string;
}

export const SGRH_THEMES: SgrhThemeMeta[] = [
  {
    id: 'azul',
    nome: 'Azul Rio Claro',
    descricao: 'Fundo azulado suave com tipografia institucional moderna',
    primaryHex: '#1e3a8a',
    accentHex: '#2563eb',
    tintHex: '#eff6ff',
    canvasHex: '#eef4fc',
    fontLabel: 'Plus Jakarta + Public Sans',
    fontDisplayCss: '"Plus Jakarta Sans", system-ui, sans-serif',
  },
  {
    id: 'esmeralda',
    nome: 'Verde Esmeralda',
    descricao: 'Fundo menta sereno com letras arredondadas e acolhedoras',
    primaryHex: '#065f46',
    accentHex: '#059669',
    tintHex: '#ecfdf5',
    canvasHex: '#edf7f2',
    fontLabel: 'Outfit + Nunito Sans',
    fontDisplayCss: '"Outfit", system-ui, sans-serif',
  },
  {
    id: 'vinho',
    nome: 'Vinho Institucional',
    descricao: 'Fundo rosado claro com títulos serifados editoriais',
    primaryHex: '#881337',
    accentHex: '#be123c',
    tintHex: '#fff1f2',
    canvasHex: '#fbf1f3',
    fontLabel: 'Source Serif 4 + Source Sans 3',
    fontDisplayCss: '"Source Serif 4", Georgia, serif',
  },
  {
    id: 'grafite',
    nome: 'Grafite Executivo',
    descricao: 'Fundo pedra neutra com tipografia técnica de alta precisão',
    primaryHex: '#1e293b',
    accentHex: '#475569',
    tintHex: '#f1f5f9',
    canvasHex: '#eceef2',
    fontLabel: 'IBM Plex Sans',
    fontDisplayCss: '"IBM Plex Sans", system-ui, sans-serif',
  },
];

const STORAGE_KEY = 'sgrh_pmrc_theme_v1';

function lerTemaSalvo(): SgrhThemeId {
  if (typeof window === 'undefined') return 'azul';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) as SgrhThemeId | null;
    if (raw && SGRH_THEMES.some((t) => t.id === raw)) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'azul';
}

interface ThemeContextValue {
  theme: SgrhThemeId;
  themeMeta: SgrhThemeMeta;
  setTheme: (next: SgrhThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'azul',
  themeMeta: SGRH_THEMES[0],
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<SgrhThemeId>(lerTemaSalvo);

  const aplicarNoDocumento = useCallback((id: SgrhThemeId) => {
    const meta = SGRH_THEMES.find((t) => t.id === id) ?? SGRH_THEMES[0];
    document.documentElement.setAttribute('data-theme', meta.id);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', meta.primaryHex);
    }
  }, []);

  useEffect(() => {
    aplicarNoDocumento(theme);
  }, [theme, aplicarNoDocumento]);

  const setTheme = useCallback(
    (next: SgrhThemeId) => {
      setThemeState(next);
      aplicarNoDocumento(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore
      }
    },
    [aplicarNoDocumento]
  );

  const themeMeta = SGRH_THEMES.find((t) => t.id === theme) ?? SGRH_THEMES[0];

  return (
    <ThemeContext.Provider value={{ theme, themeMeta, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useSgrhTheme() {
  return useContext(ThemeContext);
}
