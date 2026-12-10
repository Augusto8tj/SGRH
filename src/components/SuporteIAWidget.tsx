import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, RotateCcw, Sparkles, X } from 'lucide-react';
import type { NavSectionId } from './SidebarLayout.tsx';
import type { UsuarioPerfil } from '../types/database.ts';
import { AjudaAssistenteIA } from './AjudaAssistenteIA.tsx';

// =============================================================================
// BOTÃO FLUTUANTE "AJUDA IA" + JANELA "SUPORTE IA • SGRH" LIVREMENTE ARRASTÁVEIS
// Pointer Events (Mouse + Toque), clamp na viewport e posição salva no localStorage
// =============================================================================

interface SuporteIAWidgetProps {
  activeSection: NavSectionId;
  screenTitle: string;
  screenSummary: string;
  perfil: UsuarioPerfil;
  onAbrirGuiaCompleto: () => void;
  onAcionarBuscaGlobal: () => void;
}

interface PosicaoXY {
  x: number;
  y: number;
}

const STORAGE_FAB_POS = 'sgrh_suporte_ia_fab_pos_v1';
const STORAGE_WIN_POS = 'sgrh_suporte_ia_win_pos_v1';

const FAB_W = 132;
const FAB_H = 48;
const WIN_W = 410;
const WIN_H = 560;
const MARGIN = 14;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getDefaultFabPos(): PosicaoXY {
  if (typeof window === 'undefined') return { x: 20, y: 20 };
  const isMobile = window.innerWidth < 1024;
  return {
    x: Math.max(MARGIN, window.innerWidth - FAB_W - 20),
    y: Math.max(MARGIN, window.innerHeight - FAB_H - (isMobile ? 76 : 22)),
  };
}

function getDefaultWinPos(): PosicaoXY {
  if (typeof window === 'undefined') return { x: 20, y: 20 };
  const w = Math.min(WIN_W, window.innerWidth - MARGIN * 2);
  const h = Math.min(WIN_H, window.innerHeight - MARGIN * 2);
  return {
    x: Math.max(MARGIN, window.innerWidth - w - 20),
    y: Math.max(MARGIN, window.innerHeight - h - 20),
  };
}

function loadSavedPos(key: string, fallback: PosicaoXY, boxW: number, boxH: number): PosicaoXY {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PosicaoXY>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return {
        x: clamp(parsed.x, MARGIN, Math.max(MARGIN, window.innerWidth - boxW - MARGIN)),
        y: clamp(parsed.y, MARGIN, Math.max(MARGIN, window.innerHeight - boxH - MARGIN)),
      };
    }
  } catch {
    // ignora
  }
  return fallback;
}

function savePos(key: string, pos: PosicaoXY): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(pos));
  } catch {
    // ignora
  }
}

export function SuporteIAWidget({
  activeSection,
  screenTitle,
  screenSummary,
  perfil,
  onAbrirGuiaCompleto,
  onAcionarBuscaGlobal,
}: SuporteIAWidgetProps) {
  const [aberto, setAberto] = useState(false);
  const [fabPos, setFabPos] = useState<PosicaoXY>(() =>
    loadSavedPos(STORAGE_FAB_POS, getDefaultFabPos(), FAB_W, FAB_H)
  );
  const [winPos, setWinPos] = useState<PosicaoXY>(() =>
    loadSavedPos(STORAGE_WIN_POS, getDefaultWinPos(), WIN_W, WIN_H)
  );

  // Estado de arraste do FAB (distingue clique de drag > 5px)
  const fabDragRef = useRef<{
    active: boolean;
    moved: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    moved: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    origX: 0,
    origY: 0,
  });

  // Estado de arraste da janela de chat
  const winDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    origX: 0,
    origY: 0,
  });

  // Mantém ambos dentro dos limites ao redimensionar a tela
  useEffect(() => {
    function handleResize() {
      const effW = Math.min(WIN_W, window.innerWidth - MARGIN * 2);
      const effH = Math.min(WIN_H, window.innerHeight - MARGIN * 2);
      setFabPos((p) => ({
        x: clamp(p.x, MARGIN, Math.max(MARGIN, window.innerWidth - FAB_W - MARGIN)),
        y: clamp(p.y, MARGIN, Math.max(MARGIN, window.innerHeight - FAB_H - MARGIN)),
      }));
      setWinPos((p) => ({
        x: clamp(p.x, MARGIN, Math.max(MARGIN, window.innerWidth - effW - MARGIN)),
        y: clamp(p.y, MARGIN, Math.max(MARGIN, window.innerHeight - effH - MARGIN)),
      }));
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  function restaurarPosicaoPadrao() {
    const defFab = getDefaultFabPos();
    const defWin = getDefaultWinPos();
    setFabPos(defFab);
    setWinPos(defWin);
    savePos(STORAGE_FAB_POS, defFab);
    savePos(STORAGE_WIN_POS, defWin);
  }

  // Pointer handlers do FAB
  function onFabPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    fabDragRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: fabPos.x,
      origY: fabPos.y,
    };
  }

  function onFabPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const st = fabDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    if (Math.hypot(dx, dy) > 5) {
      st.moved = true;
    }
    if (!st.moved) return;

    const next = {
      x: clamp(st.origX + dx, MARGIN, Math.max(MARGIN, window.innerWidth - FAB_W - MARGIN)),
      y: clamp(st.origY + dy, MARGIN, Math.max(MARGIN, window.innerHeight - FAB_H - MARGIN)),
    };
    setFabPos(next);
  }

  function onFabPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    const st = fabDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignora
    }
    if (st.moved) {
      savePos(STORAGE_FAB_POS, fabPos);
    } else {
      setAberto(true);
    }
  }

  // Pointer handlers do cabeçalho da janela de chat
  function onWinHeaderPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    winDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: winPos.x,
      origY: winPos.y,
    };
  }

  function onWinHeaderPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const st = winDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const effW = Math.min(WIN_W, window.innerWidth - MARGIN * 2);
    const effH = Math.min(WIN_H, window.innerHeight - MARGIN * 2);
    const next = {
      x: clamp(
        st.origX + (e.clientX - st.startClientX),
        MARGIN,
        Math.max(MARGIN, window.innerWidth - effW - MARGIN)
      ),
      y: clamp(
        st.origY + (e.clientY - st.startClientY),
        MARGIN,
        Math.max(MARGIN, window.innerHeight - effH - MARGIN)
      ),
    };
    setWinPos(next);
  }

  function onWinHeaderPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const st = winDragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignora
    }
    savePos(STORAGE_WIN_POS, winPos);
  }

  const winWidth =
    typeof window !== 'undefined' ? Math.min(WIN_W, window.innerWidth - MARGIN * 2) : WIN_W;
  const winHeight =
    typeof window !== 'undefined' ? Math.min(WIN_H, window.innerHeight - MARGIN * 2) : WIN_H;

  return (
    <>
      {/* Botão Flutuante "Ajuda IA" de Alto Contraste e Arrastável */}
      {!aberto && (
        <button
          type="button"
          data-tip="btn-ajuda-ia-flutuante"
          onPointerDown={onFabPointerDown}
          onPointerMove={onFabPointerMove}
          onPointerUp={onFabPointerUp}
          onPointerCancel={onFabPointerUp}
          style={{ left: fabPos.x, top: fabPos.y, width: FAB_W, height: FAB_H }}
          title="Abrir Ajuda IA (texto, prints Ctrl+V e guia visual) • Arraste para reposicionar"
          aria-label="Abrir Ajuda IA do SGRH"
          className="fixed z-40 touch-none select-none rounded-full bg-blue-950 hover:bg-blue-900 text-white border-2 border-amber-400 shadow-2xl flex items-center justify-center gap-2 px-4 font-bold text-sm cursor-grab active:cursor-grabbing transition-colors"
        >
          <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="whitespace-nowrap">Ajuda IA</span>
        </button>
      )}

      {/* Janela Flutuante Arrastável "Suporte IA • SGRH" */}
      {aberto && (
        <div
          role="dialog"
          aria-label="Suporte IA SGRH"
          style={{
            left: winPos.x,
            top: winPos.y,
            width: winWidth,
            height: winHeight,
          }}
          className="fixed z-50 bg-white rounded-2xl shadow-2xl border-2 border-blue-950/80 flex flex-col overflow-hidden"
        >
          {/* Cabeçalho Arrastável (duplo clique restaura posição) */}
          <div
            onPointerDown={onWinHeaderPointerDown}
            onPointerMove={onWinHeaderPointerMove}
            onPointerUp={onWinHeaderPointerUp}
            onPointerCancel={onWinHeaderPointerUp}
            onDoubleClick={restaurarPosicaoPadrao}
            title="Arraste para mover • Duplo clique para voltar ao canto padrão"
            className="px-3.5 py-2.5 bg-blue-950 text-white flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripHorizontal className="w-4 h-4 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight truncate flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  Suporte IA • SGRH
                </p>
                <p className="text-[11px] text-blue-200 truncate">{screenTitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={restaurarPosicaoPadrao}
                title="Restaurar ao canto padrão"
                aria-label="Restaurar posição padrão"
                className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-blue-900"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAberto(false)}
                title="Minimizar janela"
                aria-label="Fechar Suporte IA"
                className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-blue-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0">
            <AjudaAssistenteIA
              activeSection={activeSection}
              screenTitle={screenTitle}
              screenSummary={screenSummary}
              perfil={perfil}
              modo="widget"
              onAbrirGuiaCompleto={() => {
                setAberto(false);
                onAbrirGuiaCompleto();
              }}
              onAcionarBuscaGlobal={onAcionarBuscaGlobal}
            />
          </div>
        </div>
      )}
    </>
  );
}
