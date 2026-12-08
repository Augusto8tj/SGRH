import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Clock, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { auth, logoutFirebase, testFirestoreConnection } from './lib/firebase.ts';
import type { UsuarioPerfil } from './types/database.ts';
import { garantirPerfilUsuario } from './services/rhRepository.ts';
import { BRASAO_PMRC_URL } from './services/templatesCatalog.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { NAV_ITEMS, SidebarLayout, type NavSectionId } from './components/SidebarLayout.tsx';
import { AssistantDrawer } from './components/AssistantDrawer.tsx';
import { ToastBanner, type ToastMessage } from './components/ToastBanner.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { LocalPhotosProvider } from './contexts/LocalPhotosContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ConvocacoesPage } from './pages/ConvocacoesPage.tsx';
import { ConcursosPage } from './pages/ConcursosPage.tsx';
import { CargosPleitosPage } from './pages/CargosPleitosPage.tsx';
import { CentralDocumentosPage } from './pages/CentralDocumentosPage.tsx';
import { EstagiosPage } from './pages/EstagiosPage.tsx';
import { ApenadosPage } from './pages/ApenadosPage.tsx';
import { ImportadorPage } from './pages/ImportadorPage.tsx';
import { ConfiguracoesPage } from './pages/ConfiguracoesPage.tsx';

function SgrhApplication() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [perfil, setPerfil] = useState<UsuarioPerfil | null>(null);
  const [loadingPerfil, setLoadingPerfil] = useState(false);
  const [erroPerfil, setErroPerfil] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [screenSummary, setScreenSummary] = useState(
    'Usuário autenticado no SGRH da Prefeitura Municipal de Rio Claro/RJ.'
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [brasaoError, setBrasaoError] = useState(false);

  const handleNotify = useCallback((tipo: 'sucesso' | 'erro' | 'info', texto: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToast({ id, tipo, texto });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setErroPerfil(null);
      if (!user) {
        setPerfil(null);
        setAuthReady(true);
        return;
      }
      setLoadingPerfil(true);
      try {
        const userPerfil = await garantirPerfilUsuario();
        setPerfil(userPerfil);
      } catch (err) {
        setErroPerfil(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o perfil institucional no Firestore.'
        );
      } finally {
        setLoadingPerfil(false);
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  async function handleLogout() {
    try {
      await logoutFirebase();
      setActiveSection('dashboard');
    } catch {
      handleNotify('erro', 'Erro ao encerrar a sessão.');
    }
  }

  if (!authReady || loadingPerfil) {
    return (
      <div className="min-h-screen bg-[var(--sgrh-canvas)] flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-blue-900" />
        <p className="text-sm font-medium text-slate-600">
          Conectando ao SGRH — Prefeitura Municipal de Rio Claro/RJ...
        </p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginScreen />;
  }

  if (erroPerfil || !perfil) {
    return (
      <div className="min-h-screen bg-[var(--sgrh-canvas)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900">Falha ao carregar perfil</h1>
          <p className="text-sm text-slate-600">{erroPerfil || 'Perfil não encontrado.'}</p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            Sair e tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (!perfil.ativo) {
    return (
      <div className="min-h-screen bg-[var(--sgrh-canvas)] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3.5">
            {!brasaoError ? (
              <img
                src={BRASAO_PMRC_URL}
                alt="Brasão Prefeitura de Rio Claro/RJ"
                referrerPolicy="no-referrer"
                onError={() => setBrasaoError(true)}
                className="w-12 h-14 object-contain shrink-0"
              />
            ) : (
              <ShieldCheck className="w-10 h-10 text-blue-900 shrink-0" />
            )}
            <div>
              <p className="text-xs font-medium text-slate-500">
                Prefeitura Municipal de Rio Claro / RJ
              </p>
              <h1 className="text-lg font-bold text-slate-900">Acesso pendente de aprovação</h1>
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3 text-sm text-amber-900">
            <Clock className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
            <div className="space-y-1">
              <p className="font-semibold">Seu cadastro foi criado e aguarda liberação do DRH.</p>
              <p>
                Conta autenticada: <span className="font-mono">{perfil.email}</span>
              </p>
              <p className="text-xs text-amber-800">
                Por conformidade com a LGPD, solicite ao Administrador de RH que ative seu usuário e
                atribua seu perfil em Configurações → Usuários RBAC.
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <LogOut className="w-4 h-4" />
              Sair da conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  const allowedSections = NAV_ITEMS.filter((i) => i.allowedRoles.includes(perfil.perfil));
  const safeSection: NavSectionId = allowedSections.some((i) => i.id === activeSection)
    ? activeSection
    : 'dashboard';
  const currentNavItem =
    allowedSections.find((i) => i.id === safeSection) ?? allowedSections[0];

  return (
    <>
      <SidebarLayout
        activeSection={safeSection}
        onSelectSection={setActiveSection}
        perfil={perfil}
        onOpenAssistant={() => setAssistantOpen(true)}
        onLogout={() => void handleLogout()}
      >
        {safeSection === 'dashboard' && (
          <DashboardPage
            perfil={perfil}
            onNavigate={setActiveSection}
            onNotify={handleNotify}
            onContextSummary={setScreenSummary}
          />
        )}
        {safeSection === 'convocacoes' && (
          <ConvocacoesPage onNotify={handleNotify} onContextSummary={setScreenSummary} />
        )}
        {safeSection === 'concursos' && (
          <ConcursosPage onNotify={handleNotify} onContextSummary={setScreenSummary} />
        )}
        {safeSection === 'cargos_pleitos' && (
          <CargosPleitosPage
            perfil={perfil}
            onNotify={handleNotify}
            onContextSummary={setScreenSummary}
          />
        )}
        {safeSection === 'documentos' && (
          <CentralDocumentosPage onNotify={handleNotify} onContextSummary={setScreenSummary} />
        )}
        {safeSection === 'estagios' && (
          <EstagiosPage
            perfil={perfil}
            onNotify={handleNotify}
            onContextSummary={setScreenSummary}
          />
        )}
        {safeSection === 'apenados' && (
          <ApenadosPage onNotify={handleNotify} onContextSummary={setScreenSummary} />
        )}
        {safeSection === 'importador' && (
          <ImportadorPage
            perfil={perfil}
            onNotify={handleNotify}
            onContextSummary={setScreenSummary}
          />
        )}
        {safeSection === 'configuracoes' && (
          <ConfiguracoesPage
            perfil={perfil}
            onNotify={handleNotify}
            onContextSummary={setScreenSummary}
          />
        )}
      </SidebarLayout>

      <AssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        screenName={currentNavItem?.screenTitle ?? 'Painel Executivo'}
        screenSummary={screenSummary}
      />

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LocalPhotosProvider>
          <SgrhApplication />
          <OfflineIndicator />
        </LocalPhotosProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
