import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Clock, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import {
  extrairMensagemErroAmigavel,
  getSessionState,
  getTempoBloqueioInatividadeMin,
  logoutSessaoGas,
  salvarPreferenciasUsuarioGas,
  setTempoBloqueioInatividadeLocal,
  subscribeSession,
  type GasSessionState,
} from './services/gasApi.ts';
import { clearRepoCache, sincronizarBaseCompletaGas } from './services/rhRepository.ts';
import { BRASAO_PMRC_URL } from './services/templatesCatalog.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { AlterarSenhaModal } from './components/AlterarSenhaModal.tsx';
import { InactivityLockOverlay } from './components/InactivityLockOverlay.tsx';
import { NAV_ITEMS, SidebarLayout, type NavSectionId } from './components/SidebarLayout.tsx';
import { HelpGuideProvider } from './components/FloatingTips.tsx';
import { SuporteIAWidget } from './components/SuporteIAWidget.tsx';
import { GuiaAjudaModal } from './components/GuiaAjudaModal.tsx';
import { ToastBanner, type ToastMessage } from './components/ToastBanner.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { DrivePhotosProvider } from './contexts/DrivePhotosContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ConvocacoesPage, type AbaPrincipalConvocacoes } from './pages/ConvocacoesPage.tsx';
import { ConcursosPage } from './pages/ConcursosPage.tsx';
import { CentralDocumentosPage } from './pages/CentralDocumentosPage.tsx';
import { EstagiosPage } from './pages/EstagiosPage.tsx';
import { ApenadosPage } from './pages/ApenadosPage.tsx';
import { ImportadorPage } from './pages/ImportadorPage.tsx';
import { ConfiguracoesPage, type ConfiguracoesSubtab } from './pages/ConfiguracoesPage.tsx';
import { TotemPublicoPage } from './pages/TotemPublicoPage.tsx';
import type { CentralDocumentosIntent } from './services/pmrcPdfPrimitives.ts';

function detectarRotaTotem(): { ativo: boolean; preview: boolean } {
  if (typeof window === 'undefined') return { ativo: false, preview: false };
  const pathname = window.location.pathname || '';
  const search = new URLSearchParams(window.location.search || '');
  const hash = (window.location.hash || '').toLowerCase();
  const ativo =
    /^\/totem(\/|$)/i.test(pathname) ||
    search.get('modo')?.toLowerCase() === 'totem' ||
    hash.startsWith('#/totem');
  const preview = search.get('preview') === '1';
  return { ativo, preview };
}

function SgrhApplication({ onAbrirTotemPreview }: { onAbrirTotemPreview: () => void }) {
  const [session, setSession] = useState<GasSessionState>(() => getSessionState());
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [guiaOpen, setGuiaOpen] = useState(false);
  const [alterarSenhaOpen, setAlterarSenhaOpen] = useState(false);
  const [sincronizandoManual, setSincronizandoManual] = useState(false);
  const [syncRevision, setSyncRevision] = useState(0);

  // Bloqueio automático por inatividade (computadores compartilhados)
  const [tempoBloqueioMin, setTempoBloqueioMin] = useState<10 | 15 | 20 | 30>(() =>
    getTempoBloqueioInatividadeMin()
  );
  const [segundosRestantes, setSegundosRestantes] = useState<number>(
    () => getTempoBloqueioInatividadeMin() * 60
  );
  const [telaBloqueada, setTelaBloqueada] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());

  const [screenSummary, setScreenSummary] = useState(
    'Usuário autenticado no SGRH da Prefeitura Municipal de Rio Claro/RJ.'
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [brasaoError, setBrasaoError] = useState(false);
  const [docIntent, setDocIntent] = useState<CentralDocumentosIntent | null>(null);
  const [configSubtab, setConfigSubtab] = useState<ConfiguracoesSubtab | null>(null);
  const [convocacoesTab, setConvocacoesTab] = useState<AbaPrincipalConvocacoes | null>(null);

  const handleNotify = useCallback((tipo: 'sucesso' | 'erro' | 'info', texto: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const mensagemFinal = tipo === 'erro' ? extrairMensagemErroAmigavel(texto, texto) : texto;
    setToast({ id, tipo, texto: mensagemFinal });
  }, []);

  const handleAbrirCentralDocumentos = useCallback((intent: CentralDocumentosIntent) => {
    setDocIntent({ ...intent, nonce: Date.now() });
    setActiveSection('documentos');
  }, []);

  const handleAbrirCargosVagas = useCallback(() => {
    setConfigSubtab('cargos');
    setActiveSection('configuracoes');
  }, []);

  const handleAbrirProcessosPleitos = useCallback(() => {
    setConvocacoesTab('processos');
    setActiveSection('convocacoes');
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
    const timer = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Avisa o operador se a gravação de lotes de convocação na nuvem falhar após retry
  useEffect(() => {
    const onLoteSyncError = (ev: Event) => {
      const detail = (ev as CustomEvent<{ message?: string }>).detail;
      handleNotify(
        'erro',
        detail?.message
          ? `Lote salvo apenas neste navegador (falha ao gravar na nuvem: ${detail.message}). Clique em Sincronizar ou salve novamente.`
          : 'Lote salvo apenas neste navegador. Verifique a conexão e salve novamente para sincronizar com outros computadores.'
      );
    };
    window.addEventListener('sgrh:lotes-sync-error', onLoteSyncError);
    return () => window.removeEventListener('sgrh:lotes-sync-error', onLoteSyncError);
  }, [handleNotify]);

  // Assina mudanças da sessão em memória (GAS)
  useEffect(() => {
    return subscribeSession((novoEstado) => {
      setSession(novoEstado);
      if (!novoEstado.token || !novoEstado.user) {
        setTelaBloqueada(false);
        setAlterarSenhaOpen(false);
        setActiveSection('dashboard');
      } else {
        const prefMin = getTempoBloqueioInatividadeMin();
        setTempoBloqueioMin(prefMin);
        lastActivityRef.current = Date.now();
        setSegundosRestantes(prefMin * 60);
        if (novoEstado.senhaProvisoria) {
          setAlterarSenhaOpen(true);
        }
      }
    });
  }, []);

  const perfil = session.user;
  const autenticado = Boolean(session.token && perfil);

  // Monitoramento de atividade do mouse/teclado/toque/rolagem para bloqueio automático
  useEffect(() => {
    if (!autenticado || !perfil?.ativo || telaBloqueada) return;

    const resetActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const eventos: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const ev of eventos) {
      window.addEventListener(ev, resetActivity, { passive: true });
    }

    lastActivityRef.current = Date.now();
    setSegundosRestantes(tempoBloqueioMin * 60);

    const interval = window.setInterval(() => {
      const decorridos = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      const restante = Math.max(0, tempoBloqueioMin * 60 - decorridos);
      setSegundosRestantes(restante);
      if (restante <= 0) {
        setTelaBloqueada(true);
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      for (const ev of eventos) {
        window.removeEventListener(ev, resetActivity);
      }
    };
  }, [autenticado, perfil?.ativo, telaBloqueada, tempoBloqueioMin]);

  async function handleAlterarTempoBloqueio(minutos: 10 | 15 | 20 | 30) {
    setTempoBloqueioMin(minutos);
    setTempoBloqueioInatividadeLocal(minutos);
    lastActivityRef.current = Date.now();
    setSegundosRestantes(minutos * 60);
    try {
      await salvarPreferenciasUsuarioGas({ tempoBloqueioMin: minutos });
      handleNotify('sucesso', `Bloqueio automático ajustado para ${minutos} minutos.`);
    } catch {
      handleNotify('info', `Bloqueio ajustado para ${minutos} minutos neste computador.`);
    }
  }

  async function handleSyncManual() {
    if (sincronizandoManual) return;
    setSincronizandoManual(true);
    try {
      const res = await sincronizarBaseCompletaGas();
      setSyncRevision((r) => r + 1);
      handleNotify(
        'sucesso',
        `Planilha sincronizada com sucesso (${res.totalRegistros} registros atualizados).`
      );
    } catch (err) {
      handleNotify(
        'erro',
        extrairMensagemErroAmigavel(err, 'Falha ao sincronizar com a Planilha Google.')
      );
    } finally {
      setSincronizandoManual(false);
    }
  }

  async function handleLogout() {
    try {
      clearRepoCache();
      setTelaBloqueada(false);
      setAlterarSenhaOpen(false);
      await logoutSessaoGas();
      setActiveSection('dashboard');
    } catch {
      handleNotify('erro', 'Erro ao encerrar a sessão.');
    }
  }

  if (!autenticado || !perfil) {
    return <LoginScreen onAbrirTotemPublico={onAbrirTotemPreview} />;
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
              <p className="font-semibold">Seu cadastro aguarda liberação do Administrador do RH.</p>
              <p>
                Matrícula: <span className="font-mono font-semibold">{perfil.matricula}</span>
              </p>
              <p className="text-xs text-amber-800">
                Solicite ao Administrador do RH que ative seu usuário em Configurações → Usuários.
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

  const emAvisoInatividade = !telaBloqueada && segundosRestantes > 0 && segundosRestantes <= 60;

  return (
    <HelpGuideProvider
      userKey={perfil.matricula || perfil.uid}
      onNavigateSection={setActiveSection}
    >
      <SidebarLayout
        activeSection={safeSection}
        onSelectSection={setActiveSection}
        perfil={perfil}
        onOpenGuide={() => setGuiaOpen(true)}
        onSyncManual={() => void handleSyncManual()}
        sincronizandoManual={sincronizandoManual}
        onOpenChangePassword={() => setAlterarSenhaOpen(true)}
        senhaProvisoria={session.senhaProvisoria}
        segundosRestantesInatividade={segundosRestantes}
        tempoBloqueioMin={tempoBloqueioMin}
        onAlterarTempoBloqueioMin={(m) => void handleAlterarTempoBloqueio(m)}
        onBloquearManual={() => setTelaBloqueada(true)}
        onLogout={() => void handleLogout()}
      >
        {/* Banner de aviso nos últimos 60 segundos antes do bloqueio automático */}
        {emAvisoInatividade && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
              <p className="text-xs sm:text-sm font-medium">
                A tela será bloqueada por inatividade em{' '}
                <strong className="font-mono">{segundosRestantes}s</strong> (seus formulários
                abertos serão preservados).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                lastActivityRef.current = Date.now();
                setSegundosRestantes(tempoBloqueioMin * 60);
              }}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg"
            >
              Continuar trabalhando
            </button>
          </div>
        )}

        {/* Banner persistente se senha ainda for provisória */}
        {session.senhaProvisoria && !alterarSenhaOpen && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-amber-700 shrink-0" />
              <p className="text-xs sm:text-sm">
                <strong>Senha provisória detectada:</strong> por segurança, defina uma nova senha
                pessoal para sua matrícula <span className="font-mono">{perfil.matricula}</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAlterarSenhaOpen(true)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
            >
              Alterar Senha Agora
            </button>
          </div>
        )}

        <div key={syncRevision}>
          {safeSection === 'dashboard' && (
            <DashboardPage
              perfil={perfil}
              onNavigate={setActiveSection}
              onAbrirProcessosPleitos={handleAbrirProcessosPleitos}
              onAbrirCargosVagas={handleAbrirCargosVagas}
              onAbrirCentralDocumentos={handleAbrirCentralDocumentos}
              onNotify={handleNotify}
              onContextSummary={setScreenSummary}
            />
          )}
          {safeSection === 'convocacoes' && (
            <ConvocacoesPage
              initialTab={convocacoesTab}
              onTabConsumed={() => setConvocacoesTab(null)}
              onAbrirCargosVagas={handleAbrirCargosVagas}
              onAbrirCentralDocumentos={handleAbrirCentralDocumentos}
              onNotify={handleNotify}
              onContextSummary={setScreenSummary}
            />
          )}
          {safeSection === 'concursos' && (
            <ConcursosPage
              onAbrirCentralDocumentos={handleAbrirCentralDocumentos}
              onAbrirTotemPreview={onAbrirTotemPreview}
              onNotify={handleNotify}
              onContextSummary={setScreenSummary}
            />
          )}
          {safeSection === 'documentos' && (
            <CentralDocumentosPage
              initialIntent={docIntent}
              onIntentConsumed={() => setDocIntent(null)}
              onNotify={handleNotify}
              onContextSummary={setScreenSummary}
            />
          )}
          {safeSection === 'estagios' && (
            <EstagiosPage
              perfil={perfil}
              onAbrirCentralDocumentos={handleAbrirCentralDocumentos}
              onNotify={handleNotify}
              onContextSummary={setScreenSummary}
            />
          )}
          {safeSection === 'apenados' && (
            <ApenadosPage
              onAbrirCentralDocumentos={handleAbrirCentralDocumentos}
              onNotify={handleNotify}
              onContextSummary={setScreenSummary}
            />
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
              initialSubtab={configSubtab}
              onSubtabConsumed={() => setConfigSubtab(null)}
              onAbrirCentralDocumentos={handleAbrirCentralDocumentos}
              onNotify={handleNotify}
              onContextSummary={setScreenSummary}
            />
          )}
        </div>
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

      <AlterarSenhaModal
        aberto={alterarSenhaOpen}
        obrigatorio={session.senhaProvisoria}
        matricula={perfil.matricula || perfil.uid}
        onClose={() => setAlterarSenhaOpen(false)}
        onSuccess={() => {
          setAlterarSenhaOpen(false);
          handleNotify('sucesso', 'Senha atualizada com segurança (hash SHA-256 com salt).');
        }}
      />

      {telaBloqueada && (
        <InactivityLockOverlay
          perfil={perfil}
          onUnlock={() => {
            lastActivityRef.current = Date.now();
            setSegundosRestantes(tempoBloqueioMin * 60);
            setTelaBloqueada(false);
          }}
          onTrocarServidor={() => void handleLogout()}
        />
      )}

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </HelpGuideProvider>
  );
}

export default function App() {
  const [rotaTotem, setRotaTotem] = useState<{ ativo: boolean; preview: boolean }>(() =>
    detectarRotaTotem()
  );

  useEffect(() => {
    const atualizarRota = () => setRotaTotem(detectarRotaTotem());
    window.addEventListener('popstate', atualizarRota);
    window.addEventListener('hashchange', atualizarRota);
    return () => {
      window.removeEventListener('popstate', atualizarRota);
      window.removeEventListener('hashchange', atualizarRota);
    };
  }, []);

  const abrirTotemPreview = useCallback(() => {
    window.history.pushState({}, '', '/totem?preview=1');
    setRotaTotem({ ativo: true, preview: true });
    window.scrollTo({ top: 0 });
  }, []);

  const sairTotemPreview = useCallback(() => {
    window.history.pushState({}, '', '/');
    setRotaTotem({ ativo: false, preview: false });
    window.scrollTo({ top: 0 });
  }, []);

  if (rotaTotem.ativo) {
    return (
      <ErrorBoundary>
        <TotemPublicoPage
          isPreview={rotaTotem.preview}
          onSairPreview={rotaTotem.preview ? sairTotemPreview : undefined}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <DrivePhotosProvider>
          <SgrhApplication onAbrirTotemPreview={abrirTotemPreview} />
          <OfflineIndicator />
        </DrivePhotosProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
