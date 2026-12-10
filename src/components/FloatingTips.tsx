import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  EyeOff,
  Lightbulb,
  Sparkles,
  X,
} from 'lucide-react';
import { DICAS_SGRH_MAP, type PassoGuiadoIA } from '../lib/sgrhHelpCatalog.ts';
import type { NavSectionId } from './SidebarLayout.tsx';

// =============================================================================
// GUIA VISUAL INTERATIVO ("BALÕES PISCANDO") + DICAS FLUTUANTES PARA NOVATOS
// =============================================================================

interface TipsUserPrefs {
  disabled: boolean;
  seenCounts: Record<string, number>;
}

interface HelpGuideContextValue {
  tourPassos: PassoGuiadoIA[];
  tourAtivo: boolean;
  iniciarTourGuiado: (passos: PassoGuiadoIA[]) => void;
  encerrarTourGuiado: () => void;
  dicasAtivas: boolean;
  pararDicas: () => void;
  reativarDicas: () => void;
}

const HelpGuideContext = createContext<HelpGuideContextValue | null>(null);

export function useHelpGuide(): HelpGuideContextValue {
  const ctx = useContext(HelpGuideContext);
  if (!ctx) {
    throw new Error('useHelpGuide deve ser usado dentro de HelpGuideProvider.');
  }
  return ctx;
}

interface HelpGuideProviderProps {
  userKey: string;
  onNavigateSection?: (section: NavSectionId) => void;
  children: React.ReactNode;
}

const MAX_IMPRESSIONS_PER_TIP = 2;

function getStorageKey(userKey: string): string {
  const safe = userKey.replace(/[^a-zA-Z0-9_@.-]/g, '_').slice(0, 60) || 'anon';
  return `sgrh_floating_tips_prefs_v1_${safe}`;
}

function readPrefs(userKey: string): TipsUserPrefs {
  if (typeof window === 'undefined') return { disabled: false, seenCounts: {} };
  try {
    const raw = window.localStorage.getItem(getStorageKey(userKey));
    if (!raw) return { disabled: false, seenCounts: {} };
    const parsed = JSON.parse(raw) as Partial<TipsUserPrefs>;
    return {
      disabled: Boolean(parsed.disabled),
      seenCounts:
        parsed.seenCounts && typeof parsed.seenCounts === 'object' ? parsed.seenCounts : {},
    };
  } catch {
    return { disabled: false, seenCounts: {} };
  }
}

function savePrefs(userKey: string, prefs: TipsUserPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(userKey), JSON.stringify(prefs));
  } catch {
    // ignora quota
  }
}

function localizarElementoAlvo(alvoId: string): HTMLElement | null {
  if (typeof document === 'undefined' || !alvoId) return null;
  const byDataTip = document.querySelector<HTMLElement>(`[data-tip="${CSS.escape(alvoId)}"]`);
  if (byDataTip) {
    const r = byDataTip.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return byDataTip;
  }
  const byId = document.getElementById(alvoId);
  if (byId) {
    const r = byId.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return byId;
  }
  return null;
}

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function HelpGuideProvider({
  userKey,
  onNavigateSection,
  children,
}: HelpGuideProviderProps) {
  const [prefs, setPrefs] = useState<TipsUserPrefs>(() => readPrefs(userKey));
  const [tourPassos, setTourPassos] = useState<PassoGuiadoIA[]>([]);
  const [tourIndice, setTourIndice] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [hoverTip, setHoverTip] = useState<{
    id: string;
    titulo: string;
    texto: string;
    rect: RectBox;
  } | null>(null);

  const hoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPrefs(readPrefs(userKey));
  }, [userKey]);

  const pararDicas = useCallback(() => {
    setHoverTip(null);
    setPrefs((prev) => {
      const next = { ...prev, disabled: true };
      savePrefs(userKey, next);
      return next;
    });
  }, [userKey]);

  const reativarDicas = useCallback(() => {
    const next: TipsUserPrefs = { disabled: false, seenCounts: {} };
    setPrefs(next);
    savePrefs(userKey, next);
  }, [userKey]);

  const iniciarTourGuiado = useCallback((passos: PassoGuiadoIA[]) => {
    if (!passos || passos.length === 0) return;
    setHoverTip(null);
    setTourPassos(passos.slice(0, 5));
    setTourIndice(0);
  }, []);

  const encerrarTourGuiado = useCallback(() => {
    setTourPassos([]);
    setTourIndice(0);
    setTargetRect(null);
  }, []);

  const passoAtual = tourPassos.length > 0 ? tourPassos[tourIndice] ?? null : null;

  // Rastreia posição do elemento do passo atual + scroll suave + auto-avanço ao clicar no alvo
  useEffect(() => {
    if (!passoAtual) {
      setTargetRect(null);
      return;
    }

    let rafId = 0;
    let boundElement: HTMLElement | null = null;

    const handleTargetClick = () => {
      window.setTimeout(() => {
        setTourIndice((prevIdx) => {
          if (prevIdx + 1 >= tourPassos.length) {
            setTourPassos([]);
            setTargetRect(null);
            return 0;
          }
          return prevIdx + 1;
        });
      }, 180);
    };

    function syncPosition(scrollIntoView: boolean) {
      if (!passoAtual) return;
      const el = localizarElementoAlvo(passoAtual.alvo);

      if (boundElement && boundElement !== el) {
        boundElement.removeEventListener('click', handleTargetClick);
        boundElement = null;
      }

      if (!el) {
        setTargetRect(null);
        return;
      }

      if (boundElement !== el) {
        el.addEventListener('click', handleTargetClick);
        boundElement = el;
      }

      if (scrollIntoView) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }

      const r = el.getBoundingClientRect();
      setTargetRect({
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
      });
    }

    syncPosition(true);
    const settleTimer = window.setTimeout(() => syncPosition(false), 360);

    const onViewportChange = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => syncPosition(false));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        encerrarTourGuiado();
      }
    };

    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(settleTimer);
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('keydown', onKeyDown);
      if (boundElement) {
        boundElement.removeEventListener('click', handleTargetClick);
      }
    };
  }, [passoAtual, tourPassos.length, encerrarTourGuiado]);

  // Dicas flutuantes discretas para novatos ao passar mouse/focar em [data-tip]
  useEffect(() => {
    if (prefs.disabled || tourPassos.length > 0) {
      setHoverTip(null);
      return;
    }

    function showTipForElement(target: HTMLElement | null) {
      const tipEl = target?.closest<HTMLElement>('[data-tip]');
      if (!tipEl) return;
      const tipId = tipEl.getAttribute('data-tip');
      if (!tipId) return;
      const meta = DICAS_SGRH_MAP[tipId];
      if (!meta) return;

      const currentCount = prefs.seenCounts[tipId] || 0;
      if (currentCount >= MAX_IMPRESSIONS_PER_TIP) return;

      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = window.setTimeout(() => {
        const rect = tipEl.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        setHoverTip({
          id: tipId,
          titulo: meta.titulo,
          texto: meta.texto,
          rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
        });

        setPrefs((prev) => {
          const nextCount = (prev.seenCounts[tipId] || 0) + 1;
          const next: TipsUserPrefs = {
            ...prev,
            seenCounts: { ...prev.seenCounts, [tipId]: nextCount },
          };
          savePrefs(userKey, next);
          return next;
        });
      }, 520);
    }

    function onMouseOver(e: MouseEvent) {
      showTipForElement(e.target as HTMLElement | null);
    }

    function onMouseOut(e: MouseEvent) {
      const related = e.relatedTarget as HTMLElement | null;
      if (related?.closest('[data-sgrh-floating-tip="true"]')) return;
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
      setHoverTip((curr) => {
        if (!curr) return null;
        if (related?.closest(`[data-tip="${CSS.escape(curr.id)}"]`)) return curr;
        return null;
      });
    }

    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('mouseout', onMouseOut, true);

    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
      document.removeEventListener('mouseover', onMouseOver, true);
      document.removeEventListener('mouseout', onMouseOut, true);
    };
  }, [prefs.disabled, prefs.seenCounts, tourPassos.length, userKey]);

  const contextValue = useMemo<HelpGuideContextValue>(
    () => ({
      tourPassos,
      tourAtivo: tourPassos.length > 0,
      iniciarTourGuiado,
      encerrarTourGuiado,
      dicasAtivas: !prefs.disabled,
      pararDicas,
      reativarDicas,
    }),
    [tourPassos, iniciarTourGuiado, encerrarTourGuiado, prefs.disabled, pararDicas, reativarDicas]
  );

  // Calcula posição inteligente do balão do tour (abaixo ou acima do alvo, sempre dentro da viewport)
  const tourBalloonStyle = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(340, vw - 24);
    const cardH = 175;

    if (!targetRect) {
      return {
        top: Math.max(72, Math.round(vh * 0.14)),
        left: Math.max(12, Math.round((vw - cardW) / 2)),
        width: cardW,
        arrowSide: 'none' as const,
      };
    }

    const spaceBelow = vh - (targetRect.top + targetRect.height);
    const placeBelow = spaceBelow >= cardH + 20 || targetRect.top < cardH + 20;
    const rawTop = placeBelow
      ? targetRect.top + targetRect.height + 14
      : Math.max(12, targetRect.top - cardH - 14);
    const clampedTop = Math.max(12, Math.min(vh - cardH - 12, rawTop));
    const centerLeft = targetRect.left + targetRect.width / 2 - cardW / 2;
    const clampedLeft = Math.max(12, Math.min(vw - cardW - 12, centerLeft));

    return {
      top: Math.round(clampedTop),
      left: Math.round(clampedLeft),
      width: cardW,
      arrowSide: placeBelow ? ('top' as const) : ('bottom' as const),
    };
  }, [targetRect]);

  const moduloAlvo = passoAtual ? DICAS_SGRH_MAP[passoAtual.alvo]?.modulo : undefined;

  return (
    <HelpGuideContext.Provider value={contextValue}>
      {children}

      {/* Dica flutuante discreta para novatos */}
      {hoverTip && !passoAtual && (
        <div
          data-sgrh-floating-tip="true"
          onMouseLeave={() => setHoverTip(null)}
          style={{
            top: Math.max(
              12,
              Math.min(
                typeof window !== 'undefined' ? window.innerHeight - 132 : 400,
                hoverTip.rect.top + hoverTip.rect.height + 10
              )
            ),
            left: Math.max(
              12,
              Math.min(
                typeof window !== 'undefined' ? window.innerWidth - 300 : 400,
                hoverTip.rect.left
              )
            ),
          }}
          className="fixed z-[65] w-72 bg-slate-900 text-white rounded-xl shadow-2xl border border-slate-700 p-3 text-xs space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
              <Lightbulb className="w-3.5 h-3.5 shrink-0" />
              {hoverTip.titulo}
            </span>
            <button
              type="button"
              onClick={() => setHoverTip(null)}
              aria-label="Fechar dica"
              className="text-slate-400 hover:text-white p-0.5 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-slate-200 leading-relaxed">{hoverTip.texto}</p>
          <div className="pt-1 border-t border-slate-800 flex items-center justify-between">
            <span className="text-[10px] text-slate-400">Dica rápida do SGRH</span>
            <button
              type="button"
              onClick={pararDicas}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200"
            >
              <EyeOff className="w-3 h-3" />
              Parar dicas
            </button>
          </div>
        </div>
      )}

      {/* Overlay do Guia Visual Interativo ("Balões Piscando" comandados pela IA) */}
      {passoAtual && tourBalloonStyle && (
        <div className="fixed inset-0 z-[75] pointer-events-none">
          {/* Anel piscante ao redor do elemento real no DOM */}
          {targetRect && (
            <div
              aria-hidden="true"
              style={{
                top: Math.max(2, targetRect.top - 4),
                left: Math.max(2, targetRect.left - 4),
                width: targetRect.width + 8,
                height: targetRect.height + 8,
              }}
              className="fixed rounded-xl border-2 border-amber-400 sgrh-tour-highlight pointer-events-none transition-all duration-200"
            />
          )}

          {/* Balão com seta e controles de navegação */}
          <div
            role="dialog"
            aria-label={`Guia visual passo ${tourIndice + 1} de ${tourPassos.length}`}
            style={{
              top: tourBalloonStyle.top,
              left: tourBalloonStyle.left,
              width: tourBalloonStyle.width,
            }}
            className="fixed pointer-events-auto bg-slate-950 text-white rounded-2xl shadow-2xl border-2 border-amber-400 p-4 space-y-3"
          >
            {tourBalloonStyle.arrowSide === 'top' && (
              <div
                aria-hidden="true"
                className="w-3 h-3 bg-slate-950 border-l-2 border-t-2 border-amber-400 rotate-45 absolute -top-2 left-8"
              />
            )}
            {tourBalloonStyle.arrowSide === 'bottom' && (
              <div
                aria-hidden="true"
                className="w-3 h-3 bg-slate-950 border-r-2 border-b-2 border-amber-400 rotate-45 absolute -bottom-2 left-8"
              />
            )}

            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[11px] font-bold shrink-0">
                  <Sparkles className="w-3 h-3" />
                  Passo {tourIndice + 1}/{tourPassos.length}
                </span>
                <h4 className="text-sm font-bold text-white truncate">{passoAtual.titulo}</h4>
              </div>
              <button
                type="button"
                onClick={encerrarTourGuiado}
                aria-label="Fechar guia visual"
                className="p-1 text-slate-400 hover:text-white rounded-md shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-100 leading-relaxed">{passoAtual.texto}</p>

            {!targetRect && moduloAlvo && moduloAlvo !== 'global' && onNavigateSection && (
              <button
                type="button"
                onClick={() => onNavigateSection(moduloAlvo)}
                className="w-full px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-300 hover:bg-amber-200 rounded-lg inline-flex items-center justify-center gap-1.5"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                Abrir tela deste passo agora
              </button>
            )}

            <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={tourIndice === 0}
                onClick={() => setTourIndice((i) => Math.max(0, i - 1))}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-lg inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>

              {tourIndice + 1 < tourPassos.length ? (
                <button
                  type="button"
                  onClick={() => setTourIndice((i) => Math.min(tourPassos.length - 1, i + 1))}
                  className="px-3 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg inline-flex items-center gap-1"
                >
                  Próximo
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={encerrarTourGuiado}
                  className="px-3 py-1.5 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Concluir
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </HelpGuideContext.Provider>
  );
}
