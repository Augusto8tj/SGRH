import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  Loader2,
  MonitorSmartphone,
  Scale,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SECRETARIAS_PMRC_PADRAO } from '../types/database.ts';
import {
  extrairMensagemErroAmigavel,
  loginComMatricula,
  solicitarAcessoOuResetSenha,
} from '../services/gasApi.ts';
import { BRASAO_PMRC_URL } from '../services/templatesCatalog.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export function LoginScreen({ onAbrirTotemPublico }: { onAbrirTotemPublico?: () => void }) {
  const [matricula, setMatricula] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brasaoError, setBrasaoError] = useState(false);

  // Modal "Primeiro acesso / Esqueci minha senha"
  const [modalAjudaAcesso, setModalAjudaAcesso] = useState<'autocadastro' | 'reset' | null>(null);
  const [enviandoPedido, setEnviandoPedido] = useState(false);
  const [feedbackPedido, setFeedbackPedido] = useState<{
    tipo: 'sucesso' | 'erro';
    texto: string;
  } | null>(null);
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

    if (!matricula.trim() || !senha) {
      setError('Informe sua matrícula e sua senha.');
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

  function abrirModalAjuda(modo: 'autocadastro' | 'reset') {
    setFeedbackPedido(null);
    if (matricula.trim() && !formPedido.matricula.trim()) {
      setFormPedido((prev) => ({ ...prev, matricula: matricula.trim() }));
    }
    setModalAjudaAcesso(modo);
  }

  async function handleEnviarSolicitacao(e: React.FormEvent) {
    e.preventDefault();
    if (!modalAjudaAcesso) return;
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
      <aside className="lg:w-[46%] xl:w-1/2 bg-blue-950 text-white px-6 py-7 sm:px-10 sm:py-9 lg:p-14 xl:p-16 flex flex-col justify-between">
        <div className="max-w-xl">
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
                SGRH · Recursos Humanos
              </h1>
            </div>
          </div>

          <p className="hidden lg:block text-base text-blue-100/95 leading-relaxed mb-10">
            Sistema integrado da Secretaria Municipal de Administração (SMA) e do Departamento de
            Recursos Humanos (DRH) para gestão de concursos, estágios, documentos oficiais e
            serviços comunitários.
          </p>

          <div className="hidden lg:block space-y-6 border-t border-blue-800/80 pt-8">
            <div className="flex items-start gap-3.5">
              <Users className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Concursos, Convocações e Admissões
                </h2>
                <p className="text-sm text-blue-200/85 mt-0.5 leading-relaxed">
                  Pleitos por secretaria, classificação de candidatos, controle de posse e emissão
                  de dossiês oficiais em PDF e ZIP.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <FileCheck2 className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Estágios (CIEE) e Folha de Pagamento
                </h2>
                <p className="text-sm text-blue-200/85 mt-0.5 leading-relaxed">
                  Controle de contratos, teto de 24 meses, tutores, frequência mensal, memorandos e
                  transparência.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <Scale className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Serviços Comunitários (TJ-RJ) e LGPD
                </h2>
                <p className="text-sm text-blue-200/85 mt-0.5 leading-relaxed">
                  Acompanhamento de horas cumpridas, ofícios judiciais e acesso seguro por matrícula
                  para estações compartilhadas.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="hidden lg:block text-xs text-blue-300/85 mt-10">
          Secretaria Municipal de Administração · CNPJ 29.051.216/0001-68 · Rio Claro, RJ
        </p>
      </aside>

      {/* Painel de Acesso Direito */}
      <main className="flex-1 flex items-center justify-center p-5 sm:p-10 lg:p-12">
        <div className="w-full max-w-[420px] bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xs">
          <div className="mb-7">
            <p className="text-xs font-medium text-blue-900 mb-1.5">
              Acesso institucional
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Entrar no sistema
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Informe sua matrícula funcional e senha para continuar.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
            <div>
              <label
                htmlFor="login-matricula"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Matrícula
              </label>
              <input
                id="login-matricula"
                type="text"
                autoComplete="username"
                autoCapitalize="characters"
                autoFocus
                required
                value={matricula}
                onChange={(e) => setMatricula(e.target.value)}
                placeholder="Digite sua matrícula"
                className="w-full min-h-[46px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="login-senha"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Senha
              </label>
              <div className="relative">
                <input
                  id="login-senha"
                  type={mostrarSenha ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Digite sua senha"
                  className="w-full min-h-[46px] pl-3.5 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha((prev) => !prev)}
                  aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors"
                >
                  {mostrarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] mt-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Entrando...</span>
                </>
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={() => abrirModalAjuda('autocadastro')}
              className="inline-flex items-center gap-1.5 text-blue-900 hover:underline font-medium whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              Primeiro acesso
            </button>

            <button
              type="button"
              onClick={() => abrirModalAjuda('reset')}
              className="text-slate-600 hover:text-blue-900 hover:underline font-medium whitespace-nowrap shrink-0"
            >
              Esqueci minha senha
            </button>
          </div>

          <div className="mt-4 flex justify-center empty:hidden">
            <PWAInstallButton />
          </div>

          {onAbrirTotemPublico && (
            <div className="mt-5 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={onAbrirTotemPublico}
                className="w-full min-h-[42px] px-4 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
              >
                <MonitorSmartphone className="w-4 h-4 text-blue-900 shrink-0" />
                <span>Consulta Pública de Concursos (Totem 49&quot;)</span>
              </button>
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-slate-200 text-xs text-slate-500 leading-relaxed">
            Sessão protegida com bloqueio automático por inatividade para computadores
            compartilhados · Conformidade LGPD (Lei nº 13.709/2018).
          </div>
        </div>
      </main>

      {/* Modal: Primeiro Acesso / Esqueci Minha Senha */}
      {modalAjudaAcesso && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[90vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-blue-900 shrink-0" />
                <h3 className="text-base font-bold text-slate-900">
                  {modalAjudaAcesso === 'autocadastro'
                    ? 'Solicitar primeiro acesso'
                    : 'Redefinição de senha'}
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
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setModalAjudaAcesso('autocadastro');
                    setFeedbackPedido(null);
                  }}
                  className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    modalAjudaAcesso === 'autocadastro'
                      ? 'bg-white text-blue-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Primeiro acesso
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalAjudaAcesso('reset');
                    setFeedbackPedido(null);
                  }}
                  className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    modalAjudaAcesso === 'reset'
                      ? 'bg-white text-blue-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Esqueci minha senha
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
                        Nome completo *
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
                          E-mail institucional (opcional)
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
                        Crie sua senha (mínimo 6 caracteres) *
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
                    className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                  >
                    Fechar
                  </button>
                  <button
                    type="submit"
                    disabled={enviandoPedido}
                    className="min-h-[40px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
                  >
                    {enviandoPedido && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                    {modalAjudaAcesso === 'autocadastro'
                      ? 'Enviar para aprovação'
                      : 'Solicitar redefinição'}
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
