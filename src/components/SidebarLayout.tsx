import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Briefcase,
  FileText,
  GraduationCap,
  Scale,
  Upload,
  Settings,
  HelpCircle,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  Megaphone,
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

export interface NavItemDef {
  id: NavSectionId;
  label: string;
  screenTitle: string;
  grupo: 'Principal' | 'Módulos Operacionais' | 'Governança';
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles: PerfilUsuario[];
}

export const NAV_ITEMS: NavItemDef[] = [
  {
    id: 'dashboard',
    label: 'Painel Executivo',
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
    screenTitle: 'Rotina de Convocações',
    grupo: 'Módulos Operacionais',
    icon: Megaphone,
    allowedRoles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'concursos',
    label: 'Concursos e Posse',
    screenTitle: 'Concursos e Candidatos',
    grupo: 'Módulos Operacionais',
    icon: Users,
    allowedRoles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'cargos_pleitos',
    label: 'Cargos e Pleitos',
    screenTitle: 'Cargos, Vagas e Pleitos',
    grupo: 'Módulos Operacionais',
    icon: Briefcase,
    allowedRoles: ['admin_rh', 'operador_concursos', 'consulta_secretaria'],
  },
  {
    id: 'documentos',
    label: 'Central de Documentos',
    screenTitle: 'Central de Documentos',
    grupo: 'Módulos Operacionais',
    icon: FileText,
    allowedRoles: ['admin_rh', 'operador_concursos', 'operador_estagios', 'operador_comunitario'],
  },
  {
    id: 'estagios',
    label: 'Estágios (CIEE)',
    screenTitle: 'Estágios (CIEE) e Folha',
    grupo: 'Módulos Operacionais',
    icon: GraduationCap,
    allowedRoles: ['admin_rh', 'operador_estagios'],
  },
  {
    id: 'apenados',
    label: 'Serviços Comunitários',
    screenTitle: 'Serviços Comunitários (TJ-RJ)',
    grupo: 'Módulos Operacionais',
    icon: Scale,
    allowedRoles: ['admin_rh', 'operador_comunitario'],
  },
  {
    id: 'importador',
    label: 'Importar Planilhas',
    screenTitle: 'Importador de Planilhas',
    grupo: 'Governança',
    icon: Upload,
    allowedRoles: ['admin_rh', 'operador_concursos', 'operador_estagios', 'operador_comunitario'],
  },
  {
    id: 'configuracoes',
    label: 'Configurações e LGPD',
    screenTitle: 'Configurações, Calendário e LGPD',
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

interface SidebarLayoutProps {
  activeSection: NavSectionId;
  onSelectSection: (id: NavSectionId) => void;
  perfil: UsuarioPerfil;
  onOpenAssistant: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function SidebarLayout({
  activeSection,
  onSelectSection,
  perfil,
  onOpenAssistant,
  onLogout,
  children,
}: SidebarLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [brasaoError, setBrasaoError] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => item.allowedRoles.includes(perfil.perfil));
  const currentItem = visibleItems.find((i) => i.id === activeSection) ?? visibleItems[0];
  const grupos: Array<NavItemDef['grupo']> = ['Principal', 'Módulos Operacionais', 'Governança'];

  function renderNavContent() {
    return (
      <div className="flex flex-col h-full bg-white border-r border-slate-200">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
          {!brasaoError ? (
            <img
              src={BRASAO_PMRC_URL}
              alt="Brasão Prefeitura de Rio Claro/RJ"
              referrerPolicy="no-referrer"
              onError={() => setBrasaoError(true)}
              className="w-9 h-11 object-contain shrink-0"
            />
          ) : (
            <ShieldCheck className="w-8 h-8 text-blue-900 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">SGRH · Rio Claro</p>
            <p className="text-xs text-slate-500 truncate">Recursos Humanos PMRC</p>
          </div>
        </div>

        <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {grupos.map((grupo) => {
            const itemsDoGrupo = visibleItems.filter((i) => i.grupo === grupo);
            if (itemsDoGrupo.length === 0) return null;
            return (
              <div key={grupo}>
                <p className="px-3 mb-1.5 text-xs font-medium text-slate-400">{grupo}</p>
                <div className="space-y-0.5">
                  {itemsDoGrupo.map((item) => {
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
                        className={`w-full min-h-[40px] flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-blue-900 text-white'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">{perfil.nome}</p>
            <p className="text-xs text-slate-500 truncate">
              {ROLE_LABELS[perfil.perfil]}
              {perfil.secretaria ? ` · ${perfil.secretaria}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:text-red-700 bg-slate-100 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair do sistema
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full relative z-10">{renderNavContent()}</div>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/40"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menu de navegação"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">SGRH</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {currentItem?.screenTitle ?? 'Painel Executivo'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenAssistant}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span>Assistente RH</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
