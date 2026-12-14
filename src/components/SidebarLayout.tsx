import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Briefcase,
  FileText,
  GraduationCap,
  Scale,
  Upload,
  Settings,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  Megaphone,
  BookOpen,
  RefreshCw,
  KeyRound,
  Clock,
  Lock,
  ChevronDown,
  PanelLeft,
  PanelTop,
  PanelBottom,
  PanelLeftClose,
  PanelLeftOpen,
  Minimize2,
  Maximize2,
} from 'lucide-react';
import type { PerfilUsuario, UsuarioPerfil } from '../types/database.ts';
import { BRASAO_PMRC_URL } from '../services/templatesCatalog.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export type NavSectionId =
  | 'dashboard'
  | 'convocacoes'
  | 'concursos'
  | 'cargos_pleitos'
  | 'documentos'
  | 'estagios'
  | 'apenados'
  | 'importador'
  | 'configuracoes';

export type DesktopNavPosition = 'left' | 'top' | 'bottom';

const STORAGE_NAV_POS_KEY = 'sgrh_desktop_nav_position_v1';
const STORAGE_NAV_MINIMIZED_KEY = 'sgrh_desktop_nav_minimized_v1';

function lerPosicaoNavInicial(): DesktopNavPosition {
  try {
    const saved = window.localStorage.getItem(STORAGE_NAV_POS_KEY);
    if (saved === 'left' || saved === 'top' || saved === 'bottom') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'left';
}

function lerNavMinimizadoInicial(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_NAV_MINIMIZED_KEY) === 'true';
  } catch {
    return false;
  }
}

function obterIniciais(nome: string): string {
  const partes = (nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'RH';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export interface NavItemDef {
  id: NavSectionId;
  label: string;
  mobileLabel: string;
  screenTitle: string;
  grupo: 'Principal' | 'Módulos Operacionais' | 'Governança';
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles: PerfilUsuario[];
}

export const NAV_ITEMS: NavItemDef[] = [
  {
    id: 'dashboard',
    label: 'Painel Executivo',
    mobileLabel: 'Painel',
    screenTitle: 'Painel Executivo',
    grupo: 'Principal',
    icon: LayoutDashboard,
    allowedRoles: [
      'admin_rh',
      'operador_concursos',
      'operador_estagios',
      'operador_comunitario',
      'consulta_secretaria',
    ],
  },
  {
    id: 'convocacoes',
    label: 'Convocações',
    mobileLabel: 'Convocar',
    screenTitle: 'Rotina de Convocações',
    grupo: 'Módulos Operacionais',
    icon: Megaphone,
    allowedRoles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'concursos',
    label: 'Concursos e Posse',
    mobileLabel: 'Concursos',
    screenTitle: 'Concursos e Candidatos',
    grupo: 'Módulos Operacionais',
    icon: Users,
    allowedRoles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'cargos_pleitos',
    label: 'Cargos e Pleitos',
    mobileLabel: 'Pleitos',
    screenTitle: 'Cargos, Vagas e Pleitos',
    grupo: 'Módulos Operacionais',
    icon: Briefcase,
    allowedRoles: ['admin_rh', 'operador_concursos', 'consulta_secretaria'],
  },
  {
    id: 'documentos',
    label: 'Central de Documentos',
    mobileLabel: 'Docs',
    screenTitle: 'Central de Documentos',
    grupo: 'Módulos Operacionais',
    icon: FileText,
    allowedRoles: ['admin_rh', 'operador_concursos', 'operador_estagios', 'operador_comunitario'],
  },
  {
    id: 'estagios',
    label: 'Estágios (CIEE)',
    mobileLabel: 'Estágios',
    screenTitle: 'Estágios (CIEE) e Folha',
    grupo: 'Módulos Operacionais',
    icon: GraduationCap,
    allowedRoles: ['admin_rh', 'operador_estagios'],
  },
  {
    id: 'apenados',
    label: 'Serviços Comunitários',
    mobileLabel: 'Apenados',
    screenTitle: 'Serviços Comunitários (TJ-RJ)',
    grupo: 'Módulos Operacionais',
    icon: Scale,
    allowedRoles: ['admin_rh', 'operador_comunitario'],
  },
  {
    id: 'importador',
    label: 'Importar Planilhas',
    mobileLabel: 'Importar',
    screenTitle: 'Importador de Planilhas',
    grupo: 'Governança',
    icon: Upload,
    allowedRoles: ['admin_rh', 'operador_concursos', 'operador_estagios', 'operador_comunitario'],
  },
  {
    id: 'configuracoes',
    label: 'Configurações e Planilha',
    mobileLabel: 'Ajustes',
    screenTitle: 'Configurações, Planilha e LGPD',
    grupo: 'Governança',
    icon: Settings,
    allowedRoles: ['admin_rh', 'operador_concursos', 'operador_estagios', 'operador_comunitario'],
  },
];

const ROLE_LABELS: Record<PerfilUsuario, string> = {
  admin_rh: 'Administrador RH',
  operador_concursos: 'Operador Concursos',
  operador_estagios: 'Operador Estágios',
  operador_comunitario: 'Operador Comunitário',
  consulta_secretaria: 'Consulta Secretaria',
};

const MOBILE_PRIORITY_BY_ROLE: Record<PerfilUsuario, NavSectionId[]> = {
  admin_rh: ['dashboard', 'concursos', 'convocacoes', 'documentos'],
  operador_concursos: ['dashboard', 'concursos', 'convocacoes', 'cargos_pleitos'],
  operador_estagios: ['dashboard', 'estagios', 'documentos', 'configuracoes'],
  operador_comunitario: ['dashboard', 'apenados', 'documentos', 'configuracoes'],
  consulta_secretaria: ['dashboard', 'cargos_pleitos'],
};

const OPCOES_BLOQUEIO_MIN: Array<10 | 15 | 20 | 30> = [10, 15, 20, 30];

function formatarCronometro(segundos: number): string {
  const safe = Math.max(0, Math.floor(segundos));
  const min = Math.floor(safe / 60);
  const seg = safe % 60;
  return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
}

interface SidebarLayoutProps {
  activeSection: NavSectionId;
  onSelectSection: (id: NavSectionId) => void;
  perfil: UsuarioPerfil;
  onOpenGuide?: () => void;
  onSyncManual?: () => void;
  sincronizandoManual?: boolean;
  onOpenChangePassword?: () => void;
  senhaProvisoria?: boolean;
  segundosRestantesInatividade?: number;
  tempoBloqueioMin?: 10 | 15 | 20 | 30;
  onAlterarTempoBloqueioMin?: (minutos: 10 | 15 | 20 | 30) => void;
  onBloquearManual?: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function SidebarLayout({
  activeSection,
  onSelectSection,
  perfil,
  onOpenGuide,
  onSyncManual,
  sincronizandoManual = false,
  onOpenChangePassword,
  senhaProvisoria = false,
  segundosRestantesInatividade = 900,
  tempoBloqueioMin = 15,
  onAlterarTempoBloqueioMin,
  onBloquearManual,
  onLogout,
  children,
}: SidebarLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [brasaoError, setBrasaoError] = useState(false);
  const [lockMenuOpen, setLockMenuOpen] = useState(false);
  const [navPosition, setNavPosition] = useState<DesktopNavPosition>(() => lerPosicaoNavInicial());
  const [navMinimized, setNavMinimized] = useState<boolean>(() => lerNavMinimizadoInicial());
  const lockMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_NAV_POS_KEY, navPosition);
    } catch {
      // ignore storage errors
    }
  }, [navPosition]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_NAV_MINIMIZED_KEY, String(navMinimized));
    } catch {
      // ignore storage errors
    }
  }, [navMinimized]);

  // Atalho de teclado Ctrl+B / Cmd+B para minimizar/expandir o menu desktop
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        e.preventDefault();
        setNavMinimized((v) => !v);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!lockMenuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (lockMenuRef.current && !lockMenuRef.current.contains(e.target as Node)) {
        setLockMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [lockMenuOpen]);

  const visibleItems = NAV_ITEMS.filter((item) => item.allowedRoles.includes(perfil.perfil));
  const currentItem = visibleItems.find((i) => i.id === activeSection) ?? visibleItems[0];
  const grupos: Array<NavItemDef['grupo']> = ['Principal', 'Módulos Operacionais', 'Governança'];

  const mobilePriorityIds = MOBILE_PRIORITY_BY_ROLE[perfil.perfil] ?? ['dashboard'];
  const mobileBottomItems = mobilePriorityIds
    .map((id) => visibleItems.find((i) => i.id === id))
    .filter((i): i is NavItemDef => Boolean(i))
    .slice(0, 4);

  const emAvisoBloqueio = segundosRestantesInatividade <= 60;
  const iniciaisUsuario = obterIniciais(perfil.nome);

  function renderBrasao(sizeClass = 'w-9 h-11') {
    if (!brasaoError) {
      return (
        <img
          src={BRASAO_PMRC_URL}
          alt="Brasão Prefeitura de Rio Claro/RJ"
          referrerPolicy="no-referrer"
          onError={() => setBrasaoError(true)}
          className={`${sizeClass} object-contain shrink-0`}
        />
      );
    }
    return <ShieldCheck className="w-7 h-7 text-blue-900 shrink-0" />;
  }

  // Controles de posicionamento (Esquerda / Topo / Inferior) + Minimizar/Expandir (Desktop)
  function renderDesktopLayoutControls() {
    return (
      <div className="hidden lg:inline-flex items-center gap-1 shrink-0">
        {/* Botão Minimizar / Expandir Menu */}
        <button
          type="button"
          onClick={() => setNavMinimized((v) => !v)}
          title={
            navPosition === 'left'
              ? navMinimized
                ? 'Expandir menu lateral (Ctrl+B)'
                : 'Minimizar menu lateral (Ctrl+B)'
              : navMinimized
                ? 'Expandir rótulos da barra de menu (Ctrl+B)'
                : 'Compactar barra de menu para somente ícones (Ctrl+B)'
          }
          aria-label={navMinimized ? 'Expandir menu de navegação' : 'Minimizar menu de navegação'}
          aria-pressed={navMinimized}
          className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border transition-colors ${
            navMinimized
              ? 'bg-blue-50 text-blue-900 border-blue-200 hover:bg-blue-100'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          {navPosition === 'left' ? (
            navMinimized ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )
          ) : navMinimized ? (
            <Maximize2 className="w-3.5 h-3.5" />
          ) : (
            <Minimize2 className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Seletor de Posição do Menu (Lateral / Superior / Inferior) */}
        <div
          role="group"
          aria-label="Posição do menu no monitor"
          className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200/90 rounded-lg"
        >
          {(
            [
              { id: 'left', icon: PanelLeft, title: 'Menu na lateral esquerda' },
              { id: 'top', icon: PanelTop, title: 'Menu na parte superior da tela' },
              { id: 'bottom', icon: PanelBottom, title: 'Menu na parte inferior da tela' },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const ativo = navPosition === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setNavPosition(opt.id)}
                title={opt.title}
                aria-label={opt.title}
                aria-pressed={ativo}
                className={`w-8 h-8 inline-flex items-center justify-center rounded-md transition-colors ${
                  ativo
                    ? 'bg-white text-blue-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Barra Horizontal Desktop (quando posicionado no Topo ou na Parte Inferior do monitor)
  function renderHorizontalDock(posicao: 'top' | 'bottom') {
    const compacto = navMinimized;
    return (
      <nav
        aria-label={
          posicao === 'top'
            ? 'Menu principal superior'
            : 'Menu principal inferior'
        }
        className={`hidden lg:block transition-colors ${
          posicao === 'top'
            ? 'sticky top-16 z-10 bg-[var(--sgrh-sidebar-bg)] border-b border-slate-200/90'
            : 'fixed bottom-0 left-0 right-0 z-30 bg-[var(--sgrh-sidebar-bg)]/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.07)]'
        }`}
      >
        <div className="max-w-[1600px] mx-auto px-4 lg:px-6 flex items-center justify-between gap-3 py-1.5">
          {/* Identidade institucional compacta */}
          <div className="flex items-center gap-2 shrink-0">
            {renderBrasao('w-6 h-7')}
            {!compacto && (
              <span className="text-xs font-bold text-slate-900 hidden 2xl:inline whitespace-nowrap">
                SGRH · PMRC
              </span>
            )}
          </div>

          {/* Itens de navegação horizontais */}
          <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar py-0.5">
            <div className="flex items-center gap-1 w-max mx-auto">
              {visibleItems.map((item, idx) => {
                const Icon = item.icon;
                const active = item.id === activeSection;
                const prevGroup = idx > 0 ? visibleItems[idx - 1].grupo : item.grupo;
                const mudouGrupo = idx > 0 && prevGroup !== item.grupo;

                return (
                  <React.Fragment key={item.id}>
                    {mudouGrupo && (
                      <span
                        aria-hidden="true"
                        className="h-5 w-px bg-slate-200 mx-1 shrink-0"
                      />
                    )}
                    <button
                      type="button"
                      data-tip={`nav-${item.id}`}
                      title={item.label}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => onSelectSection(item.id)}
                      className={`relative inline-flex items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        compacto ? 'w-10 h-9 px-0' : 'px-3 py-2'
                      } ${
                        active
                          ? 'bg-blue-900 text-white shadow-xs'
                          : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-950'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!compacto && (
                        <span>{item.mobileLabel === 'Docs' ? 'Documentos' : item.label}</span>
                      )}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Perfil compacto + Sair (para manter acesso rápido mesmo sem o rodapé lateral) */}
          <div className="flex items-center gap-2 shrink-0 pl-2 border-l border-slate-200">
            <div
              title={`${perfil.nome} · ${ROLE_LABELS[perfil.perfil]} · Mat. ${perfil.matricula || perfil.uid}`}
              className="hidden xl:flex items-center gap-2 min-w-0"
            >
              <span className="w-7 h-7 rounded-full bg-blue-900/10 text-blue-950 text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                {iniciaisUsuario}
              </span>
              {!compacto && (
                <div className="max-w-[140px] min-w-0 leading-tight">
                  <p className="text-xs font-semibold text-slate-900 truncate">{perfil.nome}</p>
                  <p className="text-[10px] text-slate-500 truncate">{ROLE_LABELS[perfil.perfil]}</p>
                </div>
              )}
            </div>
            <button
              type="button"
              data-tip="btn-sair-sistema"
              onClick={onLogout}
              title="Sair do sistema"
              aria-label="Sair do sistema"
              className="h-8 px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 hover:text-red-700 bg-white border border-slate-200 hover:bg-red-50 hover:border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              {!compacto && <span className="hidden 2xl:inline">Sair</span>}
            </button>
          </div>
        </div>
      </nav>
    );
  }

  function renderNavContent(isDrawer = false) {
    const collapsed = !isDrawer && navMinimized;

    return (
      <div className="flex flex-col h-full bg-[var(--sgrh-sidebar-bg)] border-r border-slate-200/90 transition-colors">
        <div
          className={`border-b border-slate-200 flex items-center transition-all ${
            collapsed ? 'px-2 py-3.5 flex-col gap-2.5 justify-center' : 'px-4 py-4 justify-between gap-2'
          }`}
        >
          <div className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'gap-3'}`}>
            {renderBrasao(collapsed ? 'w-8 h-9' : 'w-9 h-11')}
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">SGRH · Rio Claro</p>
                <p className="text-xs text-slate-500 truncate">Recursos Humanos PMRC</p>
              </div>
            )}
          </div>

          {isDrawer ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setNavMinimized((v) => !v)}
              title={collapsed ? 'Expandir menu lateral (Ctrl+B)' : 'Minimizar menu lateral (Ctrl+B)'}
              aria-label={collapsed ? 'Expandir menu lateral' : 'Minimizar menu lateral'}
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-900 hover:bg-slate-200/70 transition-colors shrink-0"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <nav
          aria-label="Menu principal"
          className={`flex-1 overflow-y-auto py-4 ${collapsed ? 'px-2 space-y-3' : 'px-3 space-y-5'}`}
        >
          {grupos.map((grupo, groupIdx) => {
            const itemsDoGrupo = visibleItems.filter((i) => i.grupo === grupo);
            if (itemsDoGrupo.length === 0) return null;
            return (
              <div key={grupo}>
                {collapsed ? (
                  groupIdx > 0 && <div className="border-t border-slate-200/90 mx-2 mb-2.5" />
                ) : (
                  <p className="px-3 mb-1.5 text-xs font-medium text-slate-400">{grupo}</p>
                )}
                <div className="space-y-1">
                  {itemsDoGrupo.map((item) => {
                    const Icon = item.icon;
                    const active = item.id === activeSection;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-tip={`nav-${item.id}`}
                        title={collapsed ? item.label : undefined}
                        aria-label={item.label}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => {
                          onSelectSection(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full min-h-[44px] lg:min-h-[40px] flex items-center rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                          collapsed ? 'justify-center px-0' : 'gap-3 px-3 py-2'
                        } ${
                          active
                            ? 'bg-blue-900 text-white'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className={`border-t border-slate-200/90 ${collapsed ? 'p-2.5 space-y-2' : 'p-4 space-y-3'}`}>
          {isDrawer && <PWAInstallButton fullWidth />}

          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <div
                title={`${perfil.nome} · ${ROLE_LABELS[perfil.perfil]} · Mat. ${perfil.matricula || perfil.uid}`}
                className="w-9 h-9 rounded-full bg-blue-900/10 text-blue-950 text-xs font-bold flex items-center justify-center select-none"
              >
                {iniciaisUsuario}
              </div>
              {onOpenChangePassword && (
                <button
                  type="button"
                  onClick={onOpenChangePassword}
                  title="Alterar Minha Senha"
                  aria-label="Alterar Minha Senha"
                  className="w-9 h-9 inline-flex items-center justify-center text-slate-700 hover:text-blue-900 bg-white border border-slate-200 hover:bg-blue-50 hover:border-blue-200 rounded-lg transition-colors"
                >
                  <KeyRound className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                data-tip="btn-sair-sistema"
                onClick={onLogout}
                title="Sair do sistema"
                aria-label="Sair do sistema"
                className="w-9 h-9 inline-flex items-center justify-center text-slate-700 hover:text-red-700 bg-white border border-slate-200 hover:bg-red-50 hover:border-red-200 rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{perfil.nome}</p>
                <p className="text-[11px] font-mono text-slate-500 truncate">
                  Mat. {perfil.matricula || perfil.uid}
                  {perfil.secretaria ? ` · ${perfil.secretaria}` : ''}
                </p>
                <p className="text-xs text-slate-500 truncate">{ROLE_LABELS[perfil.perfil]}</p>
              </div>
              <div className="flex flex-col gap-1.5">
                {onOpenChangePassword && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChangePassword();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-blue-900 bg-white border border-slate-200 hover:bg-blue-50 hover:border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Alterar Minha Senha
                  </button>
                )}
                <button
                  type="button"
                  data-tip="btn-sair-sistema"
                  onClick={onLogout}
                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-red-700 bg-white border border-slate-200 hover:bg-red-50 hover:border-red-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sair do sistema
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const areaAmpliada = navPosition !== 'left' || navMinimized;

  return (
    <div className="min-h-screen flex bg-[var(--sgrh-canvas)] transition-colors">
      {/* Desktop Sidebar (quando posicionado na lateral esquerda) */}
      {navPosition === 'left' && (
        <aside
          className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ease-out ${
            navMinimized ? 'w-[72px]' : 'w-64'
          }`}
        >
          {renderNavContent(false)}
        </aside>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-80 max-w-[86vw] h-full relative z-10 shadow-xl">
            {renderNavContent(true)}
          </div>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/45 backdrop-blur-[1px]"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-[var(--sgrh-header-bg)] backdrop-blur-md border-b border-slate-200/90 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 transition-colors">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menu de navegação"
              className="lg:hidden min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="lg:hidden inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-blue-900 text-white text-[10px] font-bold tracking-wide shrink-0">
                SGRH
              </span>
              <span className="text-slate-400 hidden xl:inline whitespace-nowrap">SGRH</span>
              <span className="text-slate-300 hidden xl:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate text-sm sm:text-base">
                {currentItem?.screenTitle ?? 'Painel Executivo'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Controles Desktop: Minimizar Menu + Posição (Lateral / Superior / Inferior) */}
            {renderDesktopLayoutControls()}

            {/* Botão de Sincronização Manual com a Planilha Google */}
            {onSyncManual && (
              <button
                type="button"
                disabled={sincronizandoManual}
                onClick={onSyncManual}
                title="Sincronizar agora com a Planilha Google"
                aria-label="Sincronizar dados com a Planilha Google"
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 text-blue-900 ${
                    sincronizandoManual ? 'animate-spin' : ''
                  }`}
                />
                <span className="hidden md:inline">
                  {sincronizandoManual ? 'Sincronizando...' : 'Sincronizar'}
                </span>
              </button>
            )}

            {/* Botão Alterar Minha Senha */}
            {onOpenChangePassword && (
              <button
                type="button"
                onClick={onOpenChangePassword}
                title="Alterar minha senha de acesso"
                aria-label="Alterar minha senha"
                className={`relative min-h-[38px] min-w-[38px] hidden sm:inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  senhaProvisoria
                    ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline">Alterar Senha</span>
              </button>
            )}

            {/* Relógio Regressivo Discreto de Inatividade (Computadores Compartilhados) */}
            <div className="relative" ref={lockMenuRef}>
              <button
                type="button"
                onClick={() => setLockMenuOpen((v) => !v)}
                title="Tempo restante para bloqueio automático por inatividade"
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  emAvisoBloqueio
                    ? 'bg-amber-100 text-amber-900 border-amber-300 animate-pulse'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{formatarCronometro(segundosRestantesInatividade)}</span>
                <ChevronDown className="w-3 h-3 opacity-60 hidden sm:inline" />
              </button>

              {lockMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-40 space-y-2.5">
                  <div className="border-b border-slate-100 pb-2">
                    <p className="text-xs font-bold text-slate-900">Bloqueio por Inatividade</p>
                    <p className="text-[11px] text-slate-500">
                      Proteção para computadores compartilhados sem perder formulários abertos.
                    </p>
                  </div>

                  {onAlterarTempoBloqueioMin && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-slate-600">
                        Tempo limite de bloqueio:
                      </p>
                      <div className="grid grid-cols-4 gap-1">
                        {OPCOES_BLOQUEIO_MIN.map((min) => (
                          <button
                            key={min}
                            type="button"
                            onClick={() => {
                              onAlterarTempoBloqueioMin(min);
                              setLockMenuOpen(false);
                            }}
                            className={`py-1.5 text-xs font-semibold rounded-md border transition-colors ${
                              tempoBloqueioMin === min
                                ? 'bg-blue-900 text-white border-blue-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {min}m
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {onBloquearManual && (
                    <button
                      type="button"
                      onClick={() => {
                        setLockMenuOpen(false);
                        onBloquearManual();
                      }}
                      className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Bloquear tela agora
                    </button>
                  )}
                </div>
              )}
            </div>

            <PWAInstallButton compact />

            {onOpenGuide && (
              <button
                type="button"
                data-tip="btn-guia-ajuda"
                onClick={onOpenGuide}
                aria-label="Abrir Guia de Orientações e Manual A4"
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-4 h-4 shrink-0 text-blue-900" />
                <span className="hidden lg:inline">Guia e Ajuda</span>
              </button>
            )}
          </div>
        </header>

        {/* Barra de Navegação Superior Desktop (quando selecionada) */}
        {navPosition === 'top' && renderHorizontalDock('top')}

        <main
          className={`flex-1 p-3.5 sm:p-6 lg:p-8 pb-24 w-full mx-auto transition-[max-width] duration-200 ${
            areaAmpliada ? 'max-w-[1600px]' : 'max-w-[1440px]'
          } ${navPosition === 'bottom' ? 'lg:pb-24' : 'lg:pb-8'}`}
        >
          {children}
        </main>
      </div>

      {/* Barra de Navegação Inferior Desktop (quando selecionada) */}
      {navPosition === 'bottom' && renderHorizontalDock('bottom')}

      {/* Barra de Navegação Inferior Fixa para Telas Pequenas (Smartphones e Tablets) */}
      <nav
        aria-label="Navegação rápida mobile"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="flex items-stretch justify-around max-w-xl mx-auto px-1">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  setMobileMenuOpen(false);
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative flex-1 min-w-0 min-h-[56px] py-1.5 px-1 flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-blue-900 font-semibold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-blue-900"
                  />
                )}
                <Icon className="w-5 h-5 shrink-0" />
                <span className="text-[11px] leading-none truncate max-w-full">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menu completo"
            className={`relative flex-1 min-w-0 min-h-[56px] py-1.5 px-1 flex flex-col items-center justify-center gap-1 transition-colors ${
              mobileMenuOpen || !mobileBottomItems.some((i) => i.id === activeSection)
                ? 'text-blue-900 font-semibold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {!mobileBottomItems.some((i) => i.id === activeSection) && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-blue-900"
              />
            )}
            <Menu className="w-5 h-5 shrink-0" />
            <span className="text-[11px] leading-none truncate max-w-full">Mais</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
