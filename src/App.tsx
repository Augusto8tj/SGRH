import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  auth,
  extrairMensagemErroAmigavel,
  FIRESTORE_PRICING_URL,
  FIRESTORE_UPGRADE_URL,
  isFirestoreQuotaError,
  logoutFirebase,
  testFirestoreConnection,
} from './lib/firebase.ts';
import type { UsuarioPerfil } from './types/database.ts';
import { clearRepoCache, garantirPerfilUsuario } from './services/rhRepository.ts';
import { BRASAO_PMRC_URL } from './services/templatesCatalog.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { NAV_ITEMS, SidebarLayout, type NavSectionId } from './components/SidebarLayout.tsx';
import { HelpGuideProvider } from './components/FloatingTips.tsx';
import { SuporteIAWidget } from './components/SuporteIAWidget.tsx';
import { GuiaAjudaModal } from './components/GuiaAjudaModal.tsx';
import { ToastBanner, type ToastMessage } from './components/ToastBanner.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { DrivePhotosProvider } from './contexts/DrivePhotosContext.tsx';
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
  const [erroPerfilQuota, setErroPerfilQuota] = useState(false);
  const [quotaBannerOpen, setQuotaBannerOpen] = useState(false);

  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [guiaOpen, setGuiaOpen] = useState(false);
  const [screenSummary, setScreenSummary] = useState(
    'Usuário autenticado no SGRH da Prefeitura Municipal de Rio Claro/RJ.'
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [brasaoError, setBrasaoError] = useState(false);

  const handleNotify = useCallback((tipo: 'sucesso' | 'erro' | 'info', texto: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let mensagemFinal = texto;
    if (tipo === 'erro') {
      if (isFirestoreQuotaError(texto)) {
        setQuotaBannerOpen(true);
      }
      mensagemFinal = extrairMensagemErroAmigavel(texto, texto);
    }
    setToast({ id, tipo, texto: mensagemFinal });
  }, []);

  const handleAcionarBuscaGlobal = useCallback(() => {
    const mainEl = document.querySelector('main');
    if (mainEl) {
      const inputs = Array.from(
        mainEl.querySelectorAll<HTMLInputElement>(
          'input[type="search"], input[type="text"], input:not([type])'
        )
      ).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && !el.disabled;
      });
      const alvo =
        inputs.find((el) => /busc|filtr|pesquis|procur/i.test(el.placeholder || '')) || inputs[0];
      if (alvo) {
        alvo.scrollIntoView({ behavior: 'smooth', block: 'center' });
        alvo.focus();
        alvo.select();
        return;
      }
    }
    handleNotify('info', 'Use os filtros desta tela ou navegue pelo menu lateral para buscar registros.');
  }, [handleNotify]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(timer);
  }, [toast]);

  const carregarPerfilAtual = useCallback(async (forceRefresh = false) => {
    setLoadingPerfil(true);
    setErroPerfil(null);
    setErroPerfilQuota(false);
    try {
      const userPerfil = await garantirPerfilUsuario(forceRefresh);
      setPerfil(userPerfil);
    } catch (err) {
      setErroPerfilQuota(isFirestoreQuotaError(err));
      setErroPerfil(
        extrairMensagemErroAmigavel(
          err,
          'Não foi possível carregar o perfil institucional no Firestore.'
        )
      );
    } finally {
      setLoadingPerfil(false);
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setErroPerfil(null);
      setErroPerfilQuota(false);
      if (!user) {
        clearRepoCache();
        setPerfil(null);
        setAuthReady(true);
        return;
      }
      await carregarPerfilAtual(false);
    });
    return () => unsub();
  }, [carregarPerfilAtual]);

  async function handleLogout() {
    try {
      clearRepoCache();
      setQuotaBannerOpen(false);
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
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-slate-900">
                {erroPerfilQuota
                  ? 'Cota diária gratuita do Firestore atingida'
                  : 'Falha ao carregar perfil'}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {erroPerfil || 'Perfil não encontrado.'}
              </p>
            </div>
          </div>

          {erroPerfilQuota && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-xs text-amber-900 space-y-2">
              <p className="font-semibold">Como liberar o acesso imediatamente:</p>
              <p>
                Faça upgrade do banco de dados no Console do Firebase ou aguarde o reinício
                automático da cota gratuita à meia-noite (horário do Pacífico).
              </p>
              <p>
                Consulte os limites na coluna Spark (Enterprise Edition) em{' '}
                <a
                  href={FIRESTORE_PRICING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-medium"
                >
                  firebase.google.com/pricing#cloud-firestore
                </a>
                .
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            {erroPerfilQuota && (
              <a
                href={FIRESTORE_UPGRADE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg"
              >
                <ExternalLink className="w-4 h-4" />
                Fazer upgrade no Firebase
              </a>
            )}
            <button
              type="button"
              onClick={() => void carregarPerfilAtual(true)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
            >
              <RefreshCw className="w-4 h-4" />
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <LogOut className="w-4 h-4" />
              Sair
            </button>
          </div>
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
    <HelpGuideProvider
      userKey={perfil.uid || perfil.email}
      onNavigateSection={setActiveSection}
    >
      <SidebarLayout
        activeSection={safeSection}
        onSelectSection={setActiveSection}
        perfil={perfil}
        onOpenGuide={() => setGuiaOpen(true)}
        onLogout={() => void handleLogout()}
      >
        {quotaBannerOpen && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs sm:text-sm">
                <p className="font-semibold">
                  Cota diária gratuita de leituras do Firestore atingida.
                </p>
                <p className="text-amber-900/90">
                  A cota reinicia à meia-noite (horário do Pacífico) ou pode ser liberada agora via
                  upgrade no Console do Firebase.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={FIRESTORE_UPGRADE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Fazer upgrade
              </a>
              <button
                type="button"
                onClick={() => setQuotaBannerOpen(false)}
                aria-label="Fechar aviso de cota"
                className="p-1.5 rounded-lg text-amber-800 hover:bg-amber-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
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

      <SuporteIAWidget
        activeSection={safeSection}
        screenTitle={currentNavItem?.screenTitle ?? 'Painel Executivo'}
        screenSummary={screenSummary}
        perfil={perfil}
        onAbrirGuiaCompleto={() => setGuiaOpen(true)}
        onAcionarBuscaGlobal={handleAcionarBuscaGlobal}
      />

      <GuiaAjudaModal
        aberto={guiaOpen}
        onClose={() => setGuiaOpen(false)}
        activeSection={safeSection}
        screenTitle={currentNavItem?.screenTitle ?? 'Painel Executivo'}
        screenSummary={screenSummary}
        perfil={perfil}
        onNotify={handleNotify}
      />

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </HelpGuideProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <DrivePhotosProvider>
          <SgrhApplication />
          <OfflineIndicator />
        </DrivePhotosProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
