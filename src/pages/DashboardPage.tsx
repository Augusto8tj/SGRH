import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileText,
  Save,
  Loader2,
} from 'lucide-react';
import type {
  Apenado,
  CargoVaga,
  ConfiguracaoRH,
  Estagiario,
  ServidorAdmissao,
  SolicitacaoPleito,
  UsuarioPerfil,
} from '../types/database.ts';
import {
  inicializarBaseInstitucional,
  listarApenados,
  listarCargosVagas,
  listarConfiguracoesRH,
  listarEstagiarios,
  listarServidoresAdmissoes,
  listarSolicitacoes,
  obterContagensDashboardConcursos,
  salvarConfiguracaoRH,
} from '../services/rhRepository.ts';
import {
  calcularProgressoPena,
  formatarDataBR,
  verificarTeto24Meses,
} from '../services/domainRules.ts';
import type { NavSectionId } from '../components/SidebarLayout.tsx';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';

interface DashboardPageProps {
  perfil: UsuarioPerfil;
  onNavigate: (section: NavSectionId) => void;
  onAbrirProcessosPleitos?: () => void;
  onAbrirCargosVagas?: () => void;
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

export function DashboardPage({
  perfil,
  onNavigate,
  onAbrirProcessosPleitos,
  onAbrirCargosVagas,
  onAbrirCentralDocumentos,
  onNotify,
  onContextSummary,
}: DashboardPageProps) {
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [savingMural, setSavingMural] = useState(false);

  const [configs, setConfigs] = useState<Record<string, ConfiguracaoRH>>({});
  const [lembretesTexto, setLembretesTexto] = useState('');
  const [resumoConcursos, setResumoConcursos] = useState({
    totalCandidatos: 0,
    totalConvocados: 0,
    totalEmpossados: 0,
  });
  const [cargos, setCargos] = useState<CargoVaga[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoPleito[]>([]);
  const [estagiarios, setEstagiarios] = useState<Estagiario[]>([]);
  const [apenados, setApenados] = useState<Apenado[]>([]);
  const [admissoes, setAdmissoes] = useState<ServidorAdmissao[]>([]);

  const isAdmin = perfil.perfil === 'admin_rh';
  const podeConcursos = isAdmin || perfil.perfil === 'operador_concursos';
  const podeEstagios = isAdmin || perfil.perfil === 'operador_estagios';
  const podeComunitario = isAdmin || perfil.perfil === 'operador_comunitario';
  const podeEditarMural = isAdmin || podeConcursos || podeEstagios || podeComunitario;

  async function carregarDados() {
    setLoading(true);
    try {
      const [cfgs, crgs, sols] = await Promise.all([
        listarConfiguracoesRH(),
        listarCargosVagas(200),
        listarSolicitacoes(
          perfil.perfil === 'consulta_secretaria' ? perfil.secretaria : undefined,
          100
        ),
      ]);
      setConfigs(cfgs);
      setLembretesTexto(cfgs.lembretes_mural?.textoConteudo ?? '');
      setCargos(crgs);
      setSolicitacoes(sols);

      const [contagensCands, ests, apens, adms] = await Promise.all([
        podeConcursos
          ? obterContagensDashboardConcursos()
          : Promise.resolve({
              totalCandidatos: 0,
              totalConvocados: 0,
              totalEmpossados: 0,
              origem: 'cache_local' as const,
            }),
        podeEstagios ? listarEstagiarios(250) : Promise.resolve([]),
        podeComunitario ? listarApenados(250) : Promise.resolve([]),
        podeConcursos ? listarServidoresAdmissoes(100) : Promise.resolve([]),
      ]);
      setResumoConcursos({
        totalCandidatos: contagensCands.totalCandidatos,
        totalConvocados: contagensCands.totalConvocados,
        totalEmpossados: contagensCands.totalEmpossados,
      });
      setEstagiarios(ests);
      setApenados(apens);
      setAdmissoes(adms);

      onContextSummary(
        `Painel com ${contagensCands.totalCandidatos} candidatos (${contagensCands.totalConvocados} convocados), ${crgs.length} cargos, ${sols.length} pleitos, ${ests.length} estagiários, ${apens.length} apenados e ${adms.length} admissões na ponte SGEP.`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar o painel.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void carregarDados();
  }, [perfil.uid]);

  async function handleInicializarBase() {
    setSeeding(true);
    try {
      const res = await inicializarBaseInstitucional();
      if (res.jaInicializado) {
        onNotify('info', 'A base institucional da Prefeitura já estava inicializada.');
      } else {
        onNotify(
          'sucesso',
          `Base institucional da PMRC criada com ${res.itensCriados} itens (parâmetros CIEE, modelos oficiais e calendário do ano).`
        );
      }
      await carregarDados();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao inicializar base.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleSalvarLembretes() {
    setSavingMural(true);
    try {
      await salvarConfiguracaoRH('lembretes_mural', {
        titulo: 'Mural de Lembretes da Equipe de RH',
        textoConteudo: lembretesTexto,
      });
      onNotify('sucesso', 'Mural de lembretes atualizado com sucesso.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar mural.');
    } finally {
      setSavingMural(false);
    }
  }

  const baseNaoInicializada = !loading && isAdmin && !configs.institucional_prefeitura;
  const vagasAbertas = cargos.reduce((acc, c) => acc + Math.max(0, c.totalVagas - c.vagasOcupadas), 0);
  const estagiariosAtivos = estagiarios.filter((e) => e.status === 'ativo');
  const alertasTeto24m = estagiariosAtivos.filter(
    (e) => verificarTeto24Meses(e.mesesAcumuladosCnpj, e.pcd).nivel !== 'ok' && !e.pcd
  );
  const apenadosAtivos = apenados.filter((a) => a.status === 'ativo');
  const apenadosVencidos = apenadosAtivos.filter((a) => calcularProgressoPena(a).vencido);
  const pendentesSgep = admissoes.filter((a) => a.estagioProbatorioStatus === 'pendente_integracao');

  const primeiroNome = (perfil.nome || 'Servidor').trim().split(/\s+/)[0];
  const horaAtual = new Date().getHours();
  const saudacao = horaAtual < 12 ? 'Bom dia' : horaAtual < 18 ? 'Boa tarde' : 'Boa noite';
  const dataHojeFormatada = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(new Date());

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Boas-vindas limpa e amigável */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 capitalize">{dataHojeFormatada}</p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            {saudacao}, {primeiroNome}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Resumo atualizado do Departamento de Recursos Humanos — Rio Claro/RJ
          </p>
        </div>
        {podeConcursos && (
          <button
            type="button"
            onClick={() => onNavigate('concursos')}
            className="min-h-[42px] px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap self-start sm:self-auto transition-colors"
          >
            <span>Abrir Concursos</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Banner explícito de bootstrap na primeira utilização do Admin */}
      {baseNaoInicializada && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-blue-950 font-semibold text-sm">
              <Database className="w-4 h-4 shrink-0" />
              <span>Inicialização da Base Institucional da PMRC</span>
            </div>
            <p className="text-sm text-blue-900/90">
              Carregue com um clique os parâmetros oficiais (CNPJ 29.051.216/0001-68, valores CIEE R$ 729,45 / R$ 81,05 / R$ 61,57), todos os 10 modelos de textos enviados (WhatsApp, SEI e Apenados) e o calendário anual de feriados.
            </p>
          </div>
          <button
            type="button"
            onClick={handleInicializarBase}
            disabled={seeding}
            className="min-h-[44px] px-4 py-2.5 bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            {seeding ? 'Inicializando...' : 'Inicializar Base PMRC'}
          </button>
        </div>
      )}

      {/* Faixa de KPIs — grade 2x2 no celular e 4 colunas no desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 sm:p-5 transition-colors flex flex-col justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              onAbrirProcessosPleitos ? onAbrirProcessosPleitos() : onNavigate('convocacoes')
            }
            className="text-left"
          >
            <p className="text-xs font-medium text-slate-500 truncate">Vagas e Processos / Pleitos</p>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-1">
              {loading ? '—' : vagasAbertas}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums truncate">
              {cargos.length} cargos · {solicitacoes.filter((s) => s.status !== 'arquivada').length} pleitos
            </p>
          </button>
          {onAbrirCargosVagas && (
            <button
              type="button"
              onClick={onAbrirCargosVagas}
              className="text-[11px] font-semibold text-blue-900 hover:underline self-start"
            >
              Editar planilha de Cargos →
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={!podeConcursos}
          onClick={() => podeConcursos && onNavigate('concursos')}
          className="text-left bg-white border border-slate-200 hover:border-blue-300 disabled:hover:border-slate-200 rounded-xl p-4 sm:p-5 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 truncate">Concursos / SGEP</p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-1">
            {loading ? '—' : resumoConcursos.totalCandidatos}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums truncate">
            {resumoConcursos.totalConvocados} convocados · {pendentesSgep.length} SGEP
          </p>
        </button>

        <button
          type="button"
          disabled={!podeEstagios}
          onClick={() => podeEstagios && onNavigate('estagios')}
          className="text-left bg-white border border-slate-200 hover:border-blue-300 disabled:hover:border-slate-200 rounded-xl p-4 sm:p-5 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 truncate">Estágios (CIEE)</p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-1">
            {loading ? '—' : estagiariosAtivos.length}
          </p>
          <p
            className={`text-[11px] sm:text-xs mt-1 tabular-nums truncate ${
              alertasTeto24m.length > 0 ? 'text-amber-700 font-medium' : 'text-slate-500'
            }`}
          >
            {alertasTeto24m.length > 0
              ? `${alertasTeto24m.length} alerta(s) teto 24m`
              : 'Regulares no teto 24m'}
          </p>
        </button>

        <button
          type="button"
          disabled={!podeComunitario}
          onClick={() => podeComunitario && onNavigate('apenados')}
          className="text-left bg-white border border-slate-200 hover:border-blue-300 disabled:hover:border-slate-200 rounded-xl p-4 sm:p-5 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 truncate">Comunitários (TJ)</p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-1">
            {loading ? '—' : apenadosAtivos.length}
          </p>
          <p
            className={`text-[11px] sm:text-xs mt-1 tabular-nums truncate ${
              apenadosVencidos.length > 0 ? 'text-red-700 font-medium' : 'text-slate-500'
            }`}
          >
            {apenadosVencidos.length > 0
              ? `${apenadosVencidos.length} prazo(s) vencido(s)`
              : `${apenados.length} no total`}
          </p>
        </button>
      </div>

      {/* Grid Principal: Alertas & Atalhos + Mural de Lembretes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Alertas Prioritários e Ações Rápidas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Monitoramento contínuo de prazos legais, teto de estágio e integração SGEP
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {alertasTeto24m.map((est) => {
              const check = verificarTeto24Meses(est.mesesAcumuladosCnpj, est.pcd);
              return (
                <div key={est.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 flex items-center gap-2">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 ${
                          check.nivel === 'excedido' ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                      <span className="truncate">{est.nome}</span>
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Estágio · {est.secretaria} · {check.mensagem}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('estagios')}
                    className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
                  >
                    Verificar
                  </button>
                </div>
              );
            })}

            {apenadosVencidos.map((ap) => (
              <div key={ap.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                    <span className="truncate">{ap.nome}</span>
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    TJ-RJ Proc. {ap.processoJudicial} · Previsão {formatarDataBR(ap.dataFinalPrevista)} ·{' '}
                    {ap.horasCumpridasTotal}h/{ap.cargaHorariaTotalPena}h cumpridas
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('apenados')}
                  className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Abrir
                </button>
              </div>
            ))}

            {pendentesSgep.slice(0, 4).map((adm) => (
              <div key={adm.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {adm.nome} — {adm.cargoNome}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    Ponte SGEP · Exercício {formatarDataBR(adm.dataExercicio)} · Término probatório{' '}
                    {formatarDataBR(adm.estagioProbatorioFimPrevisto)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('concursos')}
                  className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Ver Ponte
                </button>
              </div>
            ))}

            {!loading &&
              alertasTeto24m.length === 0 &&
              apenadosVencidos.length === 0 &&
              pendentesSgep.length === 0 && (
                <p className="py-4 text-sm text-slate-500">
                  Nenhum alerta crítico pendente no momento. Utilize os atalhos abaixo ou importe
                  suas planilhas do Access para popular a base.
                </p>
              )}
          </div>

          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {podeConcursos && (
              <button
                type="button"
                onClick={() => onNavigate('concursos')}
                className="flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
              >
                <span>Gerenciar Concursos e Posse</span>
                <ArrowRight className="w-4 h-4 text-slate-500" />
              </button>
            )}
            {podeEstagios && (
              <button
                type="button"
                onClick={() => onNavigate('estagios')}
                className="flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
              >
                <span>Folha de Estágios e Transparência</span>
                <ArrowRight className="w-4 h-4 text-slate-500" />
              </button>
            )}
            {podeComunitario && (
              <button
                type="button"
                onClick={() => onNavigate('apenados')}
                className="flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
              >
                <span>Serviços Comunitários (TJ-RJ)</span>
                <ArrowRight className="w-4 h-4 text-slate-500" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('importador')}
              className="flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
            >
              <span>Importar Planilhas do Access</span>
              <ArrowRight className="w-4 h-4 text-slate-500" />
            </button>
          </div>

          {onAbrirCentralDocumentos && (podeConcursos || podeEstagios || podeComunitario) && (
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Acesso Rápido · Central de Documentos (40 formulários PDF)
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onAbrirCentralDocumentos({
                      categoria: 'todos',
                      origemLabel: 'Painel Executivo',
                    })
                  }
                  className="text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap"
                >
                  Abrir Central →
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {podeEstagios && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirCentralDocumentos({
                          formId: 'ciee_abertura_vaga_estagio',
                          categoria: 'estagios_relatorios',
                          origemLabel: 'Painel Executivo',
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-200 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      Abertura Vaga CIEE
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirCentralDocumentos({
                          formId: 'carta_apresentacao_estagiario',
                          categoria: 'estagios_relatorios',
                          origemLabel: 'Painel Executivo',
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-200 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      Carta Estagiário
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirCentralDocumentos({
                          formId: 'solicitacao_abertura_conta_estagiario',
                          categoria: 'estagios_relatorios',
                          origemLabel: 'Painel Executivo',
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-200 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      Conta BB (Estagiário)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirCentralDocumentos({
                          formId: 'memorando_fopag_estagiarios',
                          categoria: 'estagios_relatorios',
                          origemLabel: 'Painel Executivo',
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-200 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      Memorando FoPag
                    </button>
                  </>
                )}
                {podeConcursos && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirCentralDocumentos({
                          formId: 'solicitacao_abertura_conta_servidor',
                          categoria: 'cartas_checklists',
                          origemLabel: 'Painel Executivo',
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-200 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      Conta BB (Servidor)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirCentralDocumentos({
                          formId: 'checklist_processo_admissional',
                          categoria: 'cartas_checklists',
                          origemLabel: 'Painel Executivo',
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-200 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      Checklist Admissional
                    </button>
                  </>
                )}
                {podeComunitario && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirCentralDocumentos({
                          formId: 'apenado_relatorio_frequencia',
                          categoria: 'apenados_expedientes',
                          origemLabel: 'Painel Executivo',
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-200 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      Frequência Apenado
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirCentralDocumentos({
                          formId: 'apenado_oficio',
                          categoria: 'apenados_expedientes',
                          origemLabel: 'Painel Executivo',
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-900 hover:border-blue-200 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      Ofício TJ-RJ (PSC)
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Mural de Lembretes da Equipe de RH (substitui Lembretes da tela inicial do Access) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Mural de Lembretes do DRH</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Anotações compartilhadas da equipe de Recursos Humanos
              </p>
            </div>
          </div>

          <textarea
            rows={10}
            value={lembretesTexto}
            onChange={(e) => setLembretesTexto(e.target.value)}
            disabled={!podeEditarMural}
            placeholder="Registre avisos, prazos de convocação, datas de fechamento de folha e pendências do setor..."
            className="w-full p-3.5 text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 leading-relaxed"
          />

          {podeEditarMural && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSalvarLembretes}
                disabled={savingMural}
                className="min-h-[40px] px-4 py-2 bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                {savingMural ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Salvar mural
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
