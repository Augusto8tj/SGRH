import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileCheck2,
  KeyRound,
  Loader2,
  Lock,
  Scale,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SECRETARIAS_PMRC_PADRAO } from '../types/database.ts';
import {
  extrairMensagemErroAmigavel,
  getGasWebAppUrl,
  isGasConfigured,
  loginComMatricula,
  solicitarAcessoOuResetSenha,
} from '../services/gasApi.ts';
import { BRASAO_PMRC_URL } from '../services/templatesCatalog.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { AppsScriptConfigPanel } from './AppsScriptConfigPanel.tsx';

export function LoginScreen() {
  const [matricula, setMatricula] = useState('');
  const [senha, setSenha] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brasaoError, setBrasaoError] = useState(false);

  const [gasConectado, setGasConectado] = useState<boolean>(() => isGasConfigured());
  const [modalConfigAberto, setModalConfigAberto] = useState(false);

  // Modal "Primeiro acesso / Esqueci minha senha"
  const [modalAjudaAcesso, setModalAjudaAcesso] = useState<'autocadastro' | 'reset' | null>(null);
  const [enviandoPedido, setEnviandoPedido] = useState(false);
  const [feedbackPedido, setFeedbackPedido] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(
    null
  );
  const [formPedido, setFormPedido] = useState({
    matricula: '',
    nome: '',
    secretaria: 'SMA',
    departamento: 'Departamento de Recursos Humanos (DRH)',
    cargo: '',
    email: '',
    senhaDesejada: '',
    motivo: '',
  });

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isGasConfigured()) {
      setError(
        'A planilha SGRH-Banco_de_dados ainda não foi conectada neste navegador. Clique em "Configurar Planilha / Copiar code.gs" abaixo.'
      );
      setModalConfigAberto(true);
      return;
    }

    if (!matricula.trim() || !senha) {
      setError('Informe sua Matrícula e sua Senha.');
      return;
    }

    setLoading(true);
    try {
      await loginComMatricula({ matricula, senha });
      setSenha('');
    } catch (err) {
      setError(extrairMensagemErroAmigavel(err, 'Matrícula ou senha incorreta.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleEnviarSolicitacao(e: React.FormEvent) {
    e.preventDefault();
    if (!modalAjudaAcesso) return;
    if (!isGasConfigured()) {
      setFeedbackPedido({
        tipo: 'erro',
        texto: 'Configure primeiro a URL do Web App da planilha antes de enviar solicitações.',
      });
      return;
    }
    setEnviandoPedido(true);
    setFeedbackPedido(null);
    try {
      const res = await solicitarAcessoOuResetSenha({
        tipo: modalAjudaAcesso === 'autocadastro' ? 'AUTOCADASTRO' : 'RESET_SENHA',
        matricula: formPedido.matricula,
        nome: formPedido.nome,
        secretaria: formPedido.secretaria,
        departamento: formPedido.departamento,
        cargo: formPedido.cargo,
        email: formPedido.email,
        senhaDesejada: formPedido.senhaDesejada,
        motivo: formPedido.motivo,
      });
      setFeedbackPedido({ tipo: 'sucesso', texto: res.message });
      setFormPedido((prev) => ({ ...prev, senhaDesejada: '', motivo: '' }));
    } catch (err) {
      setFeedbackPedido({
        tipo: 'erro',
        texto: extrairMensagemErroAmigavel(err, 'Não foi possível enviar a solicitação.'),
      });
    } finally {
      setEnviandoPedido(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--sgrh-canvas)] flex flex-col lg:flex-row">
      {/* Painel Institucional Esquerdo */}
      <div className="lg:w-1/2 bg-blue-950 text-white px-6 py-7 sm:p-10 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5 lg:gap-4 lg:mb-10">
            {!brasaoError ? (
              <img
                src={BRASAO_PMRC_URL}
                alt="Brasão oficial da Prefeitura Municipal de Rio Claro/RJ"
                referrerPolicy="no-referrer"
                onError={() => setBrasaoError(true)}
                className="w-12 h-14 lg:w-16 lg:h-20 object-contain bg-white/95 rounded-lg p-1.5 shrink-0"
              />
            ) : (
              <div className="w-12 h-14 lg:w-16 lg:h-20 rounded-lg bg-blue-900 border border-blue-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-7 h-7 lg:w-8 lg:h-8 text-blue-200" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-medium text-blue-200 truncate">
                Prefeitura Municipal de Rio Claro – RJ
              </p>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white">
                SGRH · Gestão de Recursos Humanos
              </h1>
            </div>
          </div>

          <p className="hidden lg:block text-base text-blue-100 leading-relaxed max-w-xl mb-10">
            Plataforma integrada da Secretaria Municipal de Administração (SMA) e Departamento de
            Recursos Humanos (DRH) operando em arquitetura econômica sobre Planilha Google + Apps
            Script, pronta para o Docs PMRC e o SGEP.
          </p>

          <div className="hidden lg:block space-y-5 max-w-xl border-t border-blue-800/80 pt-8">
            <div className="flex items-start gap-3.5">
              <Users className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Concursos, Convocações e Ponte SGEP
                </h2>
                <p className="text-sm text-blue-200/90 mt-0.5">
                  Controle de pleitos por secretaria, 3 listas classificatórias, pacote admissional
                  em PDF/ZIP e integração nativa com o Docs PMRC (PMRC-BRIDGE v1).
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <FileCheck2 className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Estágios (CIEE), Frequência e Transparência
                </h2>
                <p className="text-sm text-blue-200/90 mt-0.5">
                  Teto legal de 24 meses por CNPJ, folha reformulada, lançamento de ponto, memorando
                  de pagamento e relatórios oficiais.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <Scale className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Serviços Comunitários (TJ-RJ) e Conformidade LGPD
                </h2>
                <p className="text-sm text-blue-200/90 mt-0.5">
                  Login próprio por Matrícula e Senha (sem exigir conta Google do servidor), hash
                  SHA-256 com salt e proteção para computadores compartilhados.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="hidden lg:block text-xs text-blue-300/90 mt-10">
          Secretaria Municipal de Administração · CNPJ 29.051.216/0001-68 · Rio Claro, RJ
        </p>
      </div>

      {/* Painel de Acesso Direito */}
      <div className="flex-1 lg:w-1/2 flex items-center justify-center p-5 sm:p-10 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-blue-900">
              <Lock className="w-5 h-5" />
              <span className="text-sm font-semibold">Acesso por Matrícula e Senha</span>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                gasConectado
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <Database className="w-3 h-3" />
              {gasConectado ? 'Planilha pronta' : 'Configurar planilha'}
            </span>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mb-1.5">Entrar no SGRH-PMRC</h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Informe sua matrícula funcional e senha cadastrada na planilha{' '}
            <strong className="text-slate-800">SGRH-Banco_de_dados</strong>.
          </p>

          {!gasConectado && (
            <div className="mb-5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p>
                  <strong>Implantação pendente:</strong> clique abaixo para copiar o{' '}
                  <span className="font-mono font-semibold">code.gs</span>, colar na sua planilha{' '}
                  <span className="font-mono">SGRH-Banco_de_dados</span> e informar a URL do Web App.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalConfigAberto(true)}
                className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg"
              >
                <Database className="w-3.5 h-3.5" />
                Configurar Planilha / Copiar code.gs
              </button>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
            <div>
              <label
                htmlFor="login-matricula"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Matrícula do Servidor
              </label>
              <input
                id="login-matricula"
                type="text"
                autoComplete="username"
                required
                value={matricula}
                onChange={(e) => setMatricula(e.target.value)}
                placeholder="Ex.: ADMIN ou 12345"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              />
            </div>

            <div>
              <label
                htmlFor="login-senha"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Senha
              </label>
              <input
                id="login-senha"
                type="password"
                autoComplete="current-password"
                required
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                placeholder="Digite sua senha"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              {loading ? 'Validando na planilha...' : 'Entrar no Sistema'}
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setFeedbackPedido(null);
                setModalAjudaAcesso('autocadastro');
              }}
              className="inline-flex items-center gap-1.5 text-blue-900 hover:underline font-medium"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Primeiro acesso / Esqueci minha senha
            </button>

            <button
              type="button"
              onClick={() => setModalConfigAberto(true)}
              className="inline-flex items-center gap-1.5 text-slate-600 hover:text-blue-900 font-medium"
            >
              <Database className="w-3.5 h-3.5" />
              Planilha &amp; code.gs
            </button>
          </div>

          <div className="mt-4 flex justify-center">
            <PWAInstallButton />
          </div>

          <div className="mt-6 pt-5 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
            <p>
              Segurança em computadores compartilhados: nenhuma senha ou hash é salvo no navegador e
              a sessão bloqueia automaticamente por inatividade.
            </p>
            <p>
              Conformidade com a Lei nº 13.709/2018 (LGPD) · Proteção anti-força bruta (5 erros =
              15 min).
            </p>
          </div>
        </div>
      </div>

      {/* Modal: Configurar Planilha & Copiar code.gs */}
      {modalConfigAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Database className="w-5 h-5 text-blue-900" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Configuração &amp; Apps Script (code.gs)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Conecte o SGRH à planilha &ldquo;SGRH-Banco_de_dados&rdquo; no Google Drive
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConfigAberto(false)}
                aria-label="Fechar"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">
              <AppsScriptConfigPanel
                onUrlSaved={() => setGasConectado(Boolean(getGasWebAppUrl()))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Primeiro Acesso / Esqueci Minha Senha */}
      {modalAjudaAcesso && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[90vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-blue-900" />
                <h3 className="text-base font-bold text-slate-900">
                  Primeiro Acesso ou Redefinição de Senha
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalAjudaAcesso(null)}
                aria-label="Fechar"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setModalAjudaAcesso('autocadastro');
                    setFeedbackPedido(null);
                  }}
                  className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                    modalAjudaAcesso === 'autocadastro'
                      ? 'bg-white text-blue-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Primeiro Acesso (Autocadastro)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalAjudaAcesso('reset');
                    setFeedbackPedido(null);
                  }}
                  className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                    modalAjudaAcesso === 'reset'
                      ? 'bg-white text-blue-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Esqueci Minha Senha
                </button>
              </div>

              {feedbackPedido && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                    feedbackPedido.tipo === 'sucesso'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {feedbackPedido.tipo === 'sucesso' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                  )}
                  <span>{feedbackPedido.texto}</span>
                </div>
              )}

              <form onSubmit={(e) => void handleEnviarSolicitacao(e)} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Matrícula *
                  </label>
                  <input
                    type="text"
                    required
                    value={formPedido.matricula}
                    onChange={(e) => setFormPedido({ ...formPedido, matricula: e.target.value })}
                    placeholder="Informe sua matrícula funcional"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                {modalAjudaAcesso === 'autocadastro' ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={formPedido.nome}
                        onChange={(e) => setFormPedido({ ...formPedido, nome: e.target.value })}
                        className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Secretaria *
                        </label>
                        <select
                          value={formPedido.secretaria}
                          onChange={(e) =>
                            setFormPedido({ ...formPedido, secretaria: e.target.value })
                          }
                          className="w-full min-h-[40px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          {SECRETARIAS_PMRC_PADRAO.map((sec) => (
                            <option key={sec.sigla} value={sec.sigla}>
                              {sec.sigla} — {sec.nome.replace(` (${sec.sigla})`, '')}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Cargo
                        </label>
                        <input
                          type="text"
                          value={formPedido.cargo}
                          onChange={(e) => setFormPedido({ ...formPedido, cargo: e.target.value })}
                          placeholder="Ex.: Assistente Administrativo"
                          className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Departamento / Setor
                        </label>
                        <input
                          type="text"
                          value={formPedido.departamento}
                          onChange={(e) =>
                            setFormPedido({ ...formPedido, departamento: e.target.value })
                          }
                          className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          E-mail Institucional (opcional)
                        </label>
                        <input
                          type="email"
                          value={formPedido.email}
                          onChange={(e) => setFormPedido({ ...formPedido, email: e.target.value })}
                          placeholder="nome@rioclaro.rj.gov.br"
                          className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Crie sua Senha (mínimo 6 caracteres) *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={formPedido.senhaDesejada}
                        onChange={(e) =>
                          setFormPedido({ ...formPedido, senhaDesejada: e.target.value })
                        }
                        className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Observação para o Administrador (opcional)
                    </label>
                    <input
                      type="text"
                      value={formPedido.motivo}
                      onChange={(e) => setFormPedido({ ...formPedido, motivo: e.target.value })}
                      placeholder="Ex.: Solicito senha provisória para acesso no setor DRH"
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalAjudaAcesso(null)}
                    className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    Fechar
                  </button>
                  <button
                    type="submit"
                    disabled={enviandoPedido}
                    className="min-h-[40px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
                  >
                    {enviandoPedido && <Loader2 className="w-4 h-4 animate-spin" />}
                    {modalAjudaAcesso === 'autocadastro'
                      ? 'Enviar Cadastro para Aprovação'
                      : 'Solicitar Redefinição de Senha'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
