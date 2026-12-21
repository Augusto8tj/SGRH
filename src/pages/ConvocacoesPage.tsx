import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Bot,
  Building2,
  CalendarCheck2,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  FileDown,
  FileEdit,
  FileJson,
  FileText,
  FolderPlus,
  GitMerge,
  History,
  Hourglass,
  ListPlus,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type { Candidato, CargoVaga, LoteDesistencia } from '../types/database.ts';
import {
  atualizarDadosConvocacaoCandidato,
  listarCandidatosPorFiltro,
  listarCargosVagas,
  obterCandidatosCacheCompletoLocal,
  obterIndiceConcursos,
  registrarAuditoriaLGPD,
  type AtualizacaoConvocacaoInput,
  type IndiceConcursosResumo,
} from '../services/rhRepository.ts';
import { formatarDataBR, hojeISO, limparDocumento } from '../services/domainRules.ts';
import { baixarBlob, copiarTextoPlano } from '../services/documentEngine.ts';
import {
  analisarProximaConvocacaoCargo,
  calcularPrazo10DiasCandidato,
  calcularProximoHorarioLivre,
  calcularValidadeEdital,
  carregarAgendasSalvas,
  carregarParametrosEdital,
  carregarTodosLotesSalvos,
  consultarParecerIAConvocacao,
  consultarParecerIaLoteProcesso,
  efetivarLoteConvocacaoNoSgrh,
  excluirLoteSalvo,
  extrairDataHoraDeEventoTexto,
  formatarSituacaoComparecimento,
  gerarEmailConvocacao,
  gerarLinkWhatsapp,
  gerarMensagemWhatsappConvocacao,
  gerarSugestaoLoteParaProcesso,
  gerarTextoPublicidadePadrao,
  gerarTextoTelegramaConvocacao,
  inferirListaOrigemCandidato,
  LABEL_LISTA_CONVOCACAO,
  listarLotesPublicacaoPorDia,
  listarSolicitacoesComItens,
  mapearHorariosOcupadosPorData,
  mesclarLotesMesmoEdital,
  montarLoteAutomaticoCargo,
  obterTextoPublicidadeEfetivo,
  reconstruirItensLote,
  REGRA_ALTERNANCIA_PADRAO,
  removerAgendaEvento,
  salvarAgendaEvento,
  salvarLoteConvocacao,
  salvarParametrosEdital,
  serializarItemLote,
  SIGLA_LISTA_CONVOCACAO,
  sincronizarLotesSalvosDaNuvem,
  somarDiasISO,
  type AgendaEventoConvocacao,
  type ItemLoteConvocacao,
  type ListaConvocacao,
  type LoteConvocacaoSalvo,
  type LotePublicacaoUnificado,
  type ParametrosEditalConvocacao,
  type ParecerIAConvocacao,
  type SolicitacaoComItens,
  type SugestaoLoteProcessoResultado,
} from '../services/convocacaoEngine.ts';
import {
  gerarPdfPublicidadeConvocacao,
  gerarPdfTelegramaCorreios,
} from '../services/convocacaoPdfEngine.ts';
import {
  extrairMetadadosSolicitacao,
  HistoricoRetornoPanel,
  normalizarTextoFiltro,
  ProcessosSecretariaPanel,
} from '../components/ConvocacoesHistoricoPanel.tsx';
import {
  PautaDoDiaPanel,
  RadarPrazosValidadePanel,
} from '../components/ConvocacoesOperacionalPanels.tsx';
import { DocsPmrcBridgeModal } from '../components/DocsPmrcBridgeModal.tsx';
import {
  CandidatePhotoAvatar,
  CandidatePhotoLightbox,
  PastaFotosBar,
} from '../components/CandidatePhotoComponents.tsx';
import { VacancySequenceCarousel } from '../components/VacancySequenceCarousel.tsx';
import {
  exportarPacoteOfflinePmrcJson,
  montarPayloadInicialPmrc,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';
import {
  diagnosticarAnoCandidato,
  extrairAnoDeTexto,
  validarCandidatoNoPleitoEstrito,
} from '../services/databaseSanitizer.ts';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';
import { DesistentesLotesPanel } from '../components/DesistentesLotesPanel.tsx';
import {
  carregarLotesDesistencia,
  sincronizarLotesDesistenciaDaNuvem,
  vincularSubstitutoAoDesistente,
} from '../services/desistenciasEngine.ts';

export type AbaPrincipalConvocacoes =
  | 'nova'
  | 'pauta'
  | 'radar'
  | 'historico'
  | 'desistentes'
  | 'processos';

interface ConvocacoesPageProps {
  initialTab?: AbaPrincipalConvocacoes | null;
  onTabConsumed?: () => void;
  onAbrirCargosVagas?: () => void;
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

type FiltroSituacaoLista = 'aguardando' | 'todos';
type FiltroTipoLista = 'todas' | ListaConvocacao;
type AbaComunicacao = 'whatsapp' | 'email' | 'telegrama';

interface ControleEnvioItem {
  whatsapp: boolean;
  email: boolean;
  telegrama: boolean;
}

const STATUS_LABELS: Record<Candidato['status'], string> = {
  habilitado: 'Aguardando',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Doc. pendente',
  apto_posse: 'Apto posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassificado',
  eliminado: 'Eliminado',
};

export function ConvocacoesPage({
  initialTab = null,
  onTabConsumed,
  onAbrirCargosVagas,
  onAbrirCentralDocumentos,
  onNotify,
  onContextSummary,
}: ConvocacoesPageProps) {
  const [abaAtiva, setAbaAtiva] = useState<AbaPrincipalConvocacoes>(initialTab || 'nova');

  useEffect(() => {
    if (initialTab) {
      setAbaAtiva(initialTab);
      onTabConsumed?.();
    }
  }, [initialTab, onTabConsumed]);
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [indiceConcursos, setIndiceConcursos] = useState<IndiceConcursosResumo | null>(null);
  const [baseCompletaEmCache, setBaseCompletaEmCache] = useState(false);
  const [carregandoCargo, setCarregandoCargo] = useState(false);
  const cargosCarregadosRef = useRef<Set<string>>(new Set());
  const [cargos, setCargos] = useState<CargoVaga[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoComItens[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [candFotoViewer, setCandFotoViewer] = useState<Candidato | null>(null);
  const [lotesDesistencia, setLotesDesistencia] = useState<LoteDesistencia[]>(() =>
    carregarLotesDesistencia()
  );
  const [desistenteOrigemSubstituicao, setDesistenteOrigemSubstituicao] =
    useState<Candidato | null>(null);

  // Vínculo opcional com Processo / Pleito da Secretaria
  const [processoSelecionadoKey, setProcessoSelecionadoKey] = useState(''); // `${solId}::${itemId}`
  const [buscaProcessoGeral, setBuscaProcessoGeral] = useState('');
  const [escopoBuscaProcesso, setEscopoBuscaProcesso] = useState<
    'todos' | 'memorando' | 'processo' | 'edital' | 'cargo' | 'secretaria'
  >('todos');
  const [filtroProcSecretaria, setFiltroProcSecretaria] = useState('');
  const [filtroProcEdital, setFiltroProcEdital] = useState('');
  const [filtroProcCargo, setFiltroProcCargo] = useState('');

  // Agendas / Eventos de Convocação reutilizáveis (Dia e Hora sem conflito)
  const [agendasSalvas, setAgendasSalvas] = useState<AgendaEventoConvocacao[]>(() =>
    carregarAgendasSalvas()
  );
  const [agendaSelecionadaId, setAgendaSelecionadaId] = useState('');
  const [tituloNovaAgenda, setTituloNovaAgenda] = useState('');

  // Filtros escaláveis em cascata: Edital -> Cargo -> Candidato
  const [editalSelecionado, setEditalSelecionado] = useState('');
  const [cargoSelecionado, setCargoSelecionado] = useState('');
  const [buscaCandidato, setBuscaCandidato] = useState('');
  const [filtroSituacao, setFiltroSituacao] = useState<FiltroSituacaoLista>('aguardando');
  const [filtroLista, setFiltroLista] = useState<FiltroTipoLista>('todas');
  const [limiteExibicaoLista, setLimiteExibicaoLista] = useState<number>(() => {
    try {
      const salvo = window.localStorage.getItem('sgrh_convocacoes_limite_lista_v1');
      if (salvo !== null) {
        const parsed = Number(salvo);
        if (Number.isFinite(parsed) && parsed >= 0) return parsed;
      }
    } catch {
      // ignora storage indisponível
    }
    return 80;
  });

  function handleAlterarLimiteExibicao(novoLimite: number) {
    setLimiteExibicaoLista(novoLimite);
    try {
      window.localStorage.setItem('sgrh_convocacoes_limite_lista_v1', String(novoLimite));
    } catch {
      // ignora storage indisponível
    }
  }

  // Parâmetros editáveis do Edital (Alternância + Publicidade + Telegrama)
  const [paramsEdital, setParamsEdital] = useState<ParametrosEditalConvocacao>(() =>
    carregarParametrosEdital('MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO - 01/2023')
  );
  const [configAberto, setConfigAberto] = useState(false);

  // Painéis recolhíveis para reduzir carga cognitiva e melhorar uso no celular
  const [painelContextoAberto, setPainelContextoAberto] = useState<
    'nenhum' | 'processo' | 'agenda'
  >('nenhum');
  const [gradeLoteAberta, setGradeLoteAberta] = useState(false);
  const [itemLoteEditandoId, setItemLoteEditandoId] = useState<string | null>(null);
  const loteSectionRef = useRef<HTMLDivElement | null>(null);

  // Filtro Rigoroso de Pleito & Proteção contra registros anteriores a 2019
  const [bloquearPre2019, setBloquearPre2019] = useState<boolean>(() => {
    try {
      const salvo = window.localStorage.getItem('sgrh_convocacoes_bloquear_pre2019_v1');
      if (salvo !== null) return salvo === 'true';
    } catch {
      // ignora
    }
    return true;
  });
  const [anoCortePleito, setAnoCortePleito] = useState<number>(() => {
    try {
      const salvo = window.localStorage.getItem('sgrh_convocacoes_ano_corte_v1');
      if (salvo !== null) {
        const n = Number(salvo);
        if (Number.isFinite(n) && n >= 2000 && n <= 2035) return n;
      }
    } catch {
      // ignora
    }
    return 2019;
  });
  const [modoRigorPleito, setModoRigorPleito] = useState<boolean>(() => {
    try {
      const salvo = window.localStorage.getItem('sgrh_convocacoes_rigor_pleito_v1');
      if (salvo !== null) return salvo === 'true';
    } catch {
      // ignora
    }
    return true;
  });
  const [escopoAbasApenasEdital, setEscopoAbasApenasEdital] = useState<boolean>(true);
  const [mostrarIsoladosCargo, setMostrarIsoladosCargo] = useState<boolean>(false);

  function handleAlterarBloquearPre2019(ativo: boolean) {
    setBloquearPre2019(ativo);
    try {
      window.localStorage.setItem('sgrh_convocacoes_bloquear_pre2019_v1', String(ativo));
    } catch {
      // ignora
    }
  }

  function handleAlterarAnoCortePleito(ano: number) {
    const limpo = Math.max(2000, Math.min(2035, ano || 2019));
    setAnoCortePleito(limpo);
    try {
      window.localStorage.setItem('sgrh_convocacoes_ano_corte_v1', String(limpo));
    } catch {
      // ignora
    }
  }

  function handleAlterarModoRigorPleito(ativo: boolean) {
    setModoRigorPleito(ativo);
    try {
      window.localStorage.setItem('sgrh_convocacoes_rigor_pleito_v1', String(ativo));
    } catch {
      // ignora
    }
  }

  // Parecer da IA (Gemini) sobre a lista da vez
  const [consultandoIa, setConsultandoIa] = useState(false);
  const [parecerIa, setParecerIa] = useState<ParecerIAConvocacao | null>(null);
  const [erroIa, setErroIa] = useState<string | null>(null);

  // Fila do Lote de Convocação + Lotes Salvos por Edital + Agendamento Escalonado
  const [lotesSalvosTodos, setLotesSalvosTodos] = useState<LoteConvocacaoSalvo[]>(() =>
    carregarTodosLotesSalvos()
  );
  const [loteAtivoId, setLoteAtivoId] = useState<string>(
    () => `lote_${Date.now().toString(36)}`
  );
  const [tituloLoteAtivo, setTituloLoteAtivo] = useState<string>('');
  const [loteAlteracoesPendentes, setLoteAlteracoesPendentes] = useState<boolean>(false);
  const [confirmandoExclusaoLote, setConfirmandoExclusaoLote] = useState<boolean>(false);
  const [loteBancoAtivoId, setLoteBancoAtivoId] = useState<string>('');
  const editalLoteAnteriorRef = useRef<string>('');
  const pularResetEditalRef = useRef<boolean>(false);

  // Editor dedicado do Texto de Publicidade por Edital
  const [modalTextoPubAberto, setModalTextoPubAberto] = useState(false);
  const [rascunhoTextoPub, setRascunhoTextoPub] = useState('');

  // Modal de Mesclagem de Lotes do mesmo Edital / Dia
  const [modalMesclarAberto, setModalMesclarAberto] = useState(false);
  const [idsLotesMesclar, setIdsLotesMesclar] = useState<string[]>([]);

  // Sugestão Automática / IA de Lote ao cadastrar novo Processo
  const [sugestaoIaProcesso, setSugestaoIaProcesso] =
    useState<SugestaoLoteProcessoResultado | null>(null);
  const [carregandoSugestaoIa, setCarregandoSugestaoIa] = useState(false);
  const [idsSugestaoMarcados, setIdsSugestaoMarcados] = useState<string[]>([]);
  const [mesclarComLoteAtualAoAprovar, setMesclarComLoteAtualAoAprovar] = useState(false);

  const [lote, setLote] = useState<ItemLoteConvocacao[]>([]);
  const [qtdLoteAuto, setQtdLoteAuto] = useState(3);
  const [dataPublicacaoIso, setDataPublicacaoIso] = useState(() => hojeISO());
  const [dataComparecimentoIso, setDataComparecimentoIso] = useState(() =>
    somarDiasISO(hojeISO(), 6)
  );
  const [horaInicial, setHoraInicial] = useState('09:20');
  const [intervaloMinutos, setIntervaloMinutos] = useState(10);
  const [numeroPublicacao, setNumeroPublicacao] = useState('');
  const [secretariaPadrao, setSecretariaPadrao] = useState('');
  const [seiPadrao, setSeiPadrao] = useState('');
  const [tipoConvocacaoPadrao, setTipoConvocacaoPadrao] = useState<'efetiva' | 'temporaria'>(
    'efetiva'
  );
  const [horaBaseManual, setHoraBaseManual] = useState(false);
  const [pubNumeroManual, setPubNumeroManual] = useState(false);
  const [secretariaPadraoManual, setSecretariaPadraoManual] = useState(false);
  const [seiPadraoManual, setSeiPadraoManual] = useState(false);

  // Painel de emissão (WhatsApp / E-mail / Telegrama)
  const [itemFocadoId, setItemFocadoId] = useState<string | null>(null);
  const [abaComunicacao, setAbaComunicacao] = useState<AbaComunicacao>('whatsapp');
  const [controleEnvios, setControleEnvios] = useState<Record<string, ControleEnvioItem>>({});
  const [efetivandoLote, setEfetivandoLote] = useState(false);
  const [gerandoPdfPublicidade, setGerandoPdfPublicidade] = useState(false);
  const [gerandoPdfTelegrama, setGerandoPdfTelegrama] = useState(false);
  const [preparandoPmrc, setPreparandoPmrc] = useState(false);
  const [pmrcDraft, setPmrcDraft] = useState<PmrcBridgeDraftInput | null>(null);
  const [loteEfetivadoInfo, setLoteEfetivadoInfo] = useState<{
    documentoId: string;
    total: number;
    processos: number;
  } | null>(null);

  function rolarParaLote() {
    loteSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const carregarDados = useCallback(
    async (forcarAtualizacao = false) => {
      setCarregando(true);
      try {
        const [indice, crgs, sols] = await Promise.all([
          obterIndiceConcursos(forcarAtualizacao),
          listarCargosVagas(400),
          listarSolicitacoesComItens(),
        ]);
        setIndiceConcursos(indice);
        setCargos(crgs);
        setSolicitacoes(sols);

        // 1. Se existir snapshot completo atualizado no IndexedDB, reaproveita com 0 leituras
        if (!forcarAtualizacao) {
          const fullLocal = await obterCandidatosCacheCompletoLocal(indice?.syncVersion);
          if (fullLocal && fullLocal.length > 0) {
            setCandidatos(fullLocal);
            setBaseCompletaEmCache(true);
            return;
          }
        }

        // 2. Caso contrário, busca APENAS os candidatos convocados (para Pauta/Radar/Histórico)
        //    Os habilitados de cada cargo são carregados sob demanda ao selecionar o Cargo!
        cargosCarregadosRef.current.clear();
        const resConv = await listarCandidatosPorFiltro({
          apenasConvocados: true,
          forceRefresh: forcarAtualizacao,
        });
        setCandidatos(resConv.itens);
        setBaseCompletaEmCache(resConv.origem === 'cache_local');
      } catch (err) {
        onNotify(
          'erro',
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar os dados de convocações.'
        );
      } finally {
        setCarregando(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    void carregarDados(false);
  }, [carregarDados]);

  // Hidrata lotes salvos da nuvem (configuracoes_rh) e mantém sincronizado com alterações na Central de Documentos
  useEffect(() => {
    let ativo = true;
    void sincronizarLotesSalvosDaNuvem().then((sincronizados) => {
      if (ativo) setLotesSalvosTodos(sincronizados);
    });
    void sincronizarLotesDesistenciaDaNuvem().then((lotesDesistSync) => {
      if (ativo) setLotesDesistencia(lotesDesistSync);
    });
    function onLotesUpdated() {
      setLotesSalvosTodos(carregarTodosLotesSalvos());
    }
    window.addEventListener('sgrh:lotes-updated', onLotesUpdated);
    return () => {
      ativo = false;
      window.removeEventListener('sgrh:lotes-updated', onLotesUpdated);
    };
  }, []);

  // Candidatos válidos segundo o corte de ano (impede contaminação por concursos antigos)
  const candidatosNoEscopoAno = useMemo(() => {
    if (!bloquearPre2019) return candidatos;
    return candidatos.filter((c) => {
      const diag = diagnosticarAnoCandidato(c, anoCortePleito);
      if (diag.ehAnteriorAoCorte) return false;
      if (modoRigorPleito && diag.ehInfiltradoNoEdital) return false;
      return true;
    });
  }, [candidatos, bloquearPre2019, anoCortePleito, modoRigorPleito]);

  // Candidatos exibidos nas abas Pauta / Radar / Histórico (respeitando escopo estrito do edital se ativado)
  const candidatosParaAbasOperacionais = useMemo(() => {
    if (!escopoAbasApenasEdital || !editalSelecionado) return candidatosNoEscopoAno;
    const edAlvo = editalSelecionado.trim();
    return candidatosNoEscopoAno.filter((c) => (c.editalCodigo || 'Sem Edital').trim() === edAlvo);
  }, [candidatosNoEscopoAno, escopoAbasApenasEdital, editalSelecionado]);

  // Mapa vivo de todos os horários já ocupados por data (banco + lote atual)
  const ocupacaoPorData = useMemo(
    () => mapearHorariosOcupadosPorData(candidatosNoEscopoAno, lote),
    [candidatosNoEscopoAno, lote]
  );

  const ocupadosNaDataAtual = useMemo(
    () => ocupacaoPorData.get(dataComparecimentoIso) ?? [],
    [ocupacaoPorData, dataComparecimentoIso]
  );

  const proximoHorarioLivreAtual = useMemo(
    () => calcularProximoHorarioLivre(horaInicial, intervaloMinutos, ocupadosNaDataAtual),
    [horaInicial, intervaloMinutos, ocupadosNaDataAtual]
  );

  // Datas detectadas automaticamente a partir de convocações já existentes no banco
  const datasExistentesNoBanco = useMemo(() => {
    const salvasDatas = new Set(agendasSalvas.map((a) => a.dataComparecimentoIso));
    return Array.from(ocupacaoPorData.entries())
      .filter(([dataIso, slots]) => slots.some((s) => s.origem === 'banco') && !salvasDatas.has(dataIso))
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 12);
  }, [ocupacaoPorData, agendasSalvas]);

  // Itens de processos de secretarias com vagas remanescentes (ou todos ativos)
  const opcoesProcessosPendentes = useMemo(() => {
    const lista: Array<{
      key: string;
      solicitacao: SolicitacaoComItens;
      item: SolicitacaoComItens['itens'][number];
      remanescente: number;
      memorando: string;
      edital: string;
      processo: string;
      outrasObs: string;
    }> = [];
    for (const sol of solicitacoes) {
      if (!sol.id || sol.status === 'arquivada') continue;
      const meta = extrairMetadadosSolicitacao(sol);
      for (const item of sol.itens) {
        if (!item.id) continue;
        const remanescente = Math.max(0, item.quantidadeSolicitada - item.quantidadeAtendida);
        if (remanescente > 0) {
          lista.push({
            key: `${sol.id}::${item.id}`,
            solicitacao: sol,
            item,
            remanescente,
            memorando: meta.memorando,
            edital: meta.edital,
            processo: meta.processo,
            outrasObs: meta.outrasObs,
          });
        }
      }
    }
    return lista;
  }, [solicitacoes]);

  const secretariasProcessosPendentes = useMemo(() => {
    const set = new Set<string>();
    for (const p of opcoesProcessosPendentes) {
      if (p.solicitacao.secretaria?.trim()) set.add(p.solicitacao.secretaria.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [opcoesProcessosPendentes]);

  const editaisProcessosPendentes = useMemo(() => {
    const set = new Set<string>();
    for (const p of opcoesProcessosPendentes) {
      if (p.edital) set.add(p.edital);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }, [opcoesProcessosPendentes]);

  const cargosProcessosPendentes = useMemo(() => {
    const set = new Set<string>();
    for (const p of opcoesProcessosPendentes) {
      if (p.item.cargoNome?.trim()) set.add(p.item.cargoNome.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [opcoesProcessosPendentes]);

  const temFiltroProcessoSelector = Boolean(
    buscaProcessoGeral.trim() || filtroProcSecretaria || filtroProcEdital || filtroProcCargo
  );

  const opcoesProcessosFiltradas = useMemo(() => {
    const termo = normalizarTextoFiltro(buscaProcessoGeral);
    return opcoesProcessosPendentes.filter((p) => {
      if (filtroProcSecretaria && p.solicitacao.secretaria.trim() !== filtroProcSecretaria) {
        return false;
      }
      if (filtroProcEdital === '__SEM_EDITAL__') {
        if (p.edital) return false;
      } else if (filtroProcEdital && p.edital !== filtroProcEdital) {
        return false;
      }
      if (filtroProcCargo && p.item.cargoNome.trim() !== filtroProcCargo) {
        return false;
      }
      if (!termo) return true;

      const memoStr = normalizarTextoFiltro(p.memorando);
      const procStr = normalizarTextoFiltro(
        `${p.solicitacao.seiNup || ''} ${p.solicitacao.protocolo || ''}`
      );
      const editalStr = normalizarTextoFiltro(p.edital);
      const cargoStr = normalizarTextoFiltro(p.item.cargoNome);
      const secStr = normalizarTextoFiltro(p.solicitacao.secretaria);

      if (escopoBuscaProcesso === 'memorando') return memoStr.includes(termo);
      if (escopoBuscaProcesso === 'processo') return procStr.includes(termo);
      if (escopoBuscaProcesso === 'edital') return editalStr.includes(termo);
      if (escopoBuscaProcesso === 'cargo') return cargoStr.includes(termo);
      if (escopoBuscaProcesso === 'secretaria') return secStr.includes(termo);

      const tudo = normalizarTextoFiltro(
        [
          p.memorando,
          p.solicitacao.seiNup || '',
          p.solicitacao.protocolo || '',
          p.edital,
          p.item.cargoNome,
          p.solicitacao.secretaria,
          p.solicitacao.justificativa || '',
        ].join(' ')
      );
      return tudo.includes(termo);
    });
  }, [
    opcoesProcessosPendentes,
    buscaProcessoGeral,
    escopoBuscaProcesso,
    filtroProcSecretaria,
    filtroProcEdital,
    filtroProcCargo,
  ]);

  const processoVinculadoAtual = useMemo(
    () => opcoesProcessosPendentes.find((p) => p.key === processoSelecionadoKey) ?? null,
    [opcoesProcessosPendentes, processoSelecionadoKey]
  );

  const cargoAtualTemProcessoPendente = useMemo(() => {
    if (!cargoSelecionado) return false;
    const alvo = cargoSelecionado.trim().toLowerCase();
    return opcoesProcessosPendentes.some((p) => p.item.cargoNome.trim().toLowerCase() === alvo);
  }, [cargoSelecionado, opcoesProcessosPendentes]);

  // Opções de preenchimento em 1 clique para os combo boxes do card "4. Lote & Emissão"
  const opcoesHorariosPadrao = useMemo(() => {
    const base = [
      '08:00',
      '08:30',
      '09:00',
      '09:20',
      '09:30',
      '10:00',
      '10:30',
      '11:00',
      '13:00',
      '13:30',
      '14:00',
      '14:30',
      '15:00',
      '15:30',
      '16:00',
    ];
    if (horaInicial && !base.includes(horaInicial)) {
      return [...base, horaInicial].sort();
    }
    return base;
  }, [horaInicial]);

  const opcoesSecretariasLote = useMemo(() => {
    const set = new Set<string>([
      'Secretaria Municipal de Administração',
      'Secretaria Municipal de Educação',
      'Secretaria Municipal de Saúde',
      'Secretaria Municipal de Assistência Social',
      'Secretaria Municipal de Fazenda',
      'Secretaria Municipal de Obras e Serviços Públicos',
      'Secretaria Municipal de Meio Ambiente',
      'Secretaria Municipal de Agricultura',
      'Secretaria Municipal de Esporte e Lazer',
      'Secretaria Municipal de Cultura e Turismo',
      'Secretaria Municipal de Governo',
      'Procuradoria Geral do Município',
      'Controladoria Geral do Município',
    ]);
    for (const sol of solicitacoes) {
      if (sol.secretaria?.trim()) set.add(sol.secretaria.trim());
    }
    for (const c of candidatos) {
      if (c.secretariaDestino?.trim()) set.add(c.secretariaDestino.trim());
    }
    if (secretariaPadrao.trim()) set.add(secretariaPadrao.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [solicitacoes, candidatos, secretariaPadrao]);

  const opcoesSeiLote = useMemo(() => {
    const mapa = new Map<string, { sei: string; secretaria: string; label: string }>();
    for (const sol of solicitacoes) {
      if (sol.status === 'arquivada') continue;
      const sei = (sol.seiNup || sol.protocolo || '').trim();
      if (!sei || mapa.has(sei)) continue;
      const sec = (sol.secretaria || '').trim();
      mapa.set(sei, {
        sei,
        secretaria: sec,
        label: sec ? `${sei} — ${sec}` : sei,
      });
    }
    for (const c of candidatos) {
      const sei = (c.seiNup || '').trim();
      if (!sei || mapa.has(sei)) continue;
      const sec = (c.secretariaDestino || '').trim();
      mapa.set(sei, {
        sei,
        secretaria: sec,
        label: sec ? `${sei} — ${sec}` : sei,
      });
    }
    if (seiPadrao.trim() && !mapa.has(seiPadrao.trim())) {
      mapa.set(seiPadrao.trim(), {
        sei: seiPadrao.trim(),
        secretaria: secretariaPadrao.trim(),
        label: seiPadrao.trim(),
      });
    }
    return Array.from(mapa.values()).slice(0, 60);
  }, [solicitacoes, candidatos, seiPadrao, secretariaPadrao]);

  const opcoesNumeroPublicacaoLote = useMemo(() => {
    const numeros = new Set<string>();
    for (let i = 1; i <= 30; i += 1) {
      numeros.add(String(i).padStart(3, '0'));
    }
    if (numeroPublicacao.trim()) {
      numeros.add(numeroPublicacao.trim());
    }
    return Array.from(numeros).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }, [numeroPublicacao]);

  // 1. Lista escalável de Editais (usa índice de 1 documento + filtro rigoroso de ano)
  const { editaisDisponiveis, qtdEditaisOcultosAntigos } = useMemo(() => {
    const mapa = new Map<string, { codigo: string; total: number; aguardando: number }>();
    if (indiceConcursos && indiceConcursos.editais.length > 0) {
      for (const ed of indiceConcursos.editais) {
        const aguardando = ed.cargos.reduce((acc, cg) => acc + cg.aguardando, 0);
        mapa.set(ed.codigo, { codigo: ed.codigo, total: ed.total, aguardando });
      }
    }
    for (const c of candidatos) {
      const cod = c.editalCodigo || 'Sem Edital';
      if (indiceConcursos && mapa.has(cod)) continue;
      const atual = mapa.get(cod) ?? { codigo: cod, total: 0, aguardando: 0 };
      atual.total++;
      if (!c.convocado && (c.status === 'habilitado' || c.status === 'reclassificado')) {
        atual.aguardando++;
      }
      mapa.set(cod, atual);
    }

    const todosOrdenados = Array.from(mapa.values()).sort((a, b) =>
      a.codigo.localeCompare(b.codigo)
    );
    if (!bloquearPre2019) {
      return { editaisDisponiveis: todosOrdenados, qtdEditaisOcultosAntigos: 0 };
    }

    let ocultos = 0;
    const filtrados = todosOrdenados.filter((ed) => {
      const ano = extrairAnoDeTexto(ed.codigo);
      if (ano !== null && ano < anoCortePleito) {
        ocultos++;
        return false;
      }
      return true;
    });

    return {
      editaisDisponiveis: filtrados.length > 0 ? filtrados : todosOrdenados,
      qtdEditaisOcultosAntigos: filtrados.length > 0 ? ocultos : 0,
    };
  }, [indiceConcursos, candidatos, bloquearPre2019, anoCortePleito]);

  useEffect(() => {
    if (editaisDisponiveis.length === 0) return;
    if (!editalSelecionado || !editaisDisponiveis.some((e) => e.codigo === editalSelecionado)) {
      setEditalSelecionado(editaisDisponiveis[0].codigo);
    }
  }, [editalSelecionado, editaisDisponiveis]);

  useEffect(() => {
    if (!editalSelecionado) return;
    setParamsEdital(carregarParametrosEdital(editalSelecionado));
    const anterior = editalLoteAnteriorRef.current;
    editalLoteAnteriorRef.current = editalSelecionado;
    if (pularResetEditalRef.current) {
      pularResetEditalRef.current = false;
      return;
    }
    if (anterior && anterior !== editalSelecionado) {
      // Isola lotes estritamente por edital: ao trocar o edital, abre um novo lote limpo para o edital escolhido
      setLote((prev) => {
        if (prev.length === 0) return prev;
        const pertenceAoNovo = prev.every(
          (i) => i.candidato.editalCodigo.trim().toLowerCase() === editalSelecionado.trim().toLowerCase()
        );
        return pertenceAoNovo ? prev : [];
      });
      setLoteAtivoId(`lote_${Date.now().toString(36)}`);
      setTituloLoteAtivo('');
      setItemFocadoId(null);
      setLoteEfetivadoInfo(null);
      setLoteAlteracoesPendentes(false);
    }
  }, [editalSelecionado]);

  // Lotes salvos estritamente do Edital selecionado + lotes efetivados no banco + opções de mesclagem
  const lotesSalvosDoEdital = useMemo(() => {
    if (!editalSelecionado) return [];
    const alvo = editalSelecionado.trim().toLowerCase();
    return lotesSalvosTodos
      .filter((l) => l.editalCodigo.trim().toLowerCase() === alvo)
      .sort(
        (a, b) =>
          (b.dataComparecimentoIso || '').localeCompare(a.dataComparecimentoIso || '') ||
          (b.atualizadoEm || '').localeCompare(a.atualizadoEm || '')
      );
  }, [lotesSalvosTodos, editalSelecionado]);

  const lotesBancoDoEdital = useMemo<LotePublicacaoUnificado[]>(() => {
    if (!editalSelecionado) return [];
    const alvo = editalSelecionado.trim().toLowerCase();
    return listarLotesPublicacaoPorDia(candidatosNoEscopoAno).filter(
      (l) =>
        l.origem === 'banco_convocacoes' && l.editalCodigo.trim().toLowerCase() === alvo
    );
  }, [candidatosNoEscopoAno, editalSelecionado]);

  const outrosLotesDoMesmoEdital = useMemo(() => {
    return lotesSalvosDoEdital
      .filter((l) => l.id !== loteAtivoId && l.itens.length > 0)
      .sort((a, b) => {
        const aMesmoDia = a.dataComparecimentoIso === dataComparecimentoIso ? 0 : 1;
        const bMesmoDia = b.dataComparecimentoIso === dataComparecimentoIso ? 0 : 1;
        if (aMesmoDia !== bMesmoDia) return aMesmoDia - bMesmoDia;
        return (b.dataComparecimentoIso || '').localeCompare(a.dataComparecimentoIso || '');
      });
  }, [lotesSalvosDoEdital, loteAtivoId, dataComparecimentoIso]);

  const qtdLotesMesmoDiaEdital = useMemo(
    () => outrosLotesDoMesmoEdital.filter((l) => l.dataComparecimentoIso === dataComparecimentoIso).length,
    [outrosLotesDoMesmoEdital, dataComparecimentoIso]
  );

  // Opções de Processos / Pleitos disponíveis para seleção individual por candidato no lote
  const todosProcessosSelecionaveis = useMemo(() => {
    const lista: Array<{
      key: string;
      solicitacaoId: string;
      itemSolicitacaoId: string;
      protocolo: string;
      seiNup: string;
      secretaria: string;
      cargoNome: string;
      remanescente: number;
      tipoProvimento?: string;
      label: string;
    }> = [];
    for (const sol of solicitacoes) {
      if (sol.status === 'arquivada' || !sol.id) continue;
      for (const it of sol.itens) {
        if (!it.id) continue;
        const rem = Math.max(0, it.quantidadeSolicitada - it.quantidadeAtendida);
        const procNum = sol.seiNup || sol.protocolo;
        lista.push({
          key: `${sol.id}::${it.id}`,
          solicitacaoId: sol.id,
          itemSolicitacaoId: it.id,
          protocolo: sol.protocolo,
          seiNup: procNum,
          secretaria: sol.secretaria || '',
          cargoNome: it.cargoNome,
          remanescente: rem,
          tipoProvimento: it.tipoProvimento,
          label: `${procNum} · ${sol.secretaria || 'Secretaria'} · ${it.cargoNome}${rem > 0 ? ` (${rem} rem.)` : ''}`,
        });
      }
    }
    return lista;
  }, [solicitacoes]);

  // 2. Lista escalável de Cargos do Edital selecionado
  const cargosDoEdital = useMemo(() => {
    if (!editalSelecionado) return [];
    const mapa = new Map<
      string,
      { nome: string; total: number; aguardando: number; convocados: number; cargoMeta?: CargoVaga }
    >();
    const cargoPorNome = new Map<string, CargoVaga>();
    for (const cg of cargos) {
      cargoPorNome.set(cg.nome.trim().toLowerCase(), cg);
    }
    const editalIndice = indiceConcursos?.editais.find((e) => e.codigo === editalSelecionado);
    if (editalIndice) {
      for (const cg of editalIndice.cargos) {
        mapa.set(cg.nome, {
          nome: cg.nome,
          total: cg.total,
          aguardando: cg.aguardando,
          convocados: cg.convocados,
          cargoMeta: cargoPorNome.get(cg.nome.trim().toLowerCase()),
        });
      }
    }
    for (const c of candidatos) {
      if (c.editalCodigo !== editalSelecionado) continue;
      const nome = c.cargoNome || 'Cargo não informado';
      if (editalIndice && mapa.has(nome)) continue;
      const atual = mapa.get(nome) ?? {
        nome,
        total: 0,
        aguardando: 0,
        convocados: 0,
        cargoMeta: cargoPorNome.get(nome.trim().toLowerCase()),
      };
      atual.total++;
      if (!c.convocado && (c.status === 'habilitado' || c.status === 'reclassificado')) {
        atual.aguardando++;
      } else if (c.convocado) {
        atual.convocados++;
      }
      mapa.set(nome, atual);
    }
    return Array.from(mapa.values()).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [indiceConcursos, candidatos, cargos, editalSelecionado]);

  useEffect(() => {
    if (cargosDoEdital.length === 0) {
      setCargoSelecionado('');
      return;
    }
    if (!cargosDoEdital.some((cg) => cg.nome === cargoSelecionado)) {
      setCargoSelecionado(cargosDoEdital[0].nome);
    }
  }, [cargosDoEdital, cargoSelecionado]);

  // Carrega sob demanda APENAS os candidatos do cargo selecionado (evita baixar 8.000 registros!)
  useEffect(() => {
    if (carregando || baseCompletaEmCache || !cargoSelecionado) return;
    const chave = `${editalSelecionado}::${cargoSelecionado}`;
    if (cargosCarregadosRef.current.has(chave)) return;

    let cancelado = false;
    setCarregandoCargo(true);
    void listarCandidatosPorFiltro({
      editalCodigo: editalSelecionado || undefined,
      cargoNome: cargoSelecionado,
    })
      .then((res) => {
        if (cancelado) return;
        cargosCarregadosRef.current.add(chave);
        setCandidatos((prev) => {
          const mapa = new Map<string, Candidato>();
          for (const item of prev) {
            if (item.id) mapa.set(item.id, item);
          }
          for (const item of res.itens) {
            if (item.id) mapa.set(item.id, item);
          }
          return Array.from(mapa.values());
        });
      })
      .catch((err) => {
        if (!cancelado) {
          onNotify(
            'erro',
            err instanceof Error ? err.message : 'Erro ao carregar os candidatos do cargo.'
          );
        }
      })
      .finally(() => {
        if (!cancelado) setCarregandoCargo(false);
      });

    return () => {
      cancelado = true;
    };
  }, [carregando, baseCompletaEmCache, editalSelecionado, cargoSelecionado, onNotify]);

  useEffect(() => {
    setParecerIa(null);
    setErroIa(null);
  }, [editalSelecionado, cargoSelecionado]);

  const cargoAtualInfo = useMemo(
    () => cargosDoEdital.find((cg) => cg.nome === cargoSelecionado),
    [cargosDoEdital, cargoSelecionado]
  );

  const { candidatosDoCargo, candidatosIsoladosNoCargo } = useMemo(() => {
    if (!editalSelecionado || !cargoSelecionado) {
      return {
        candidatosDoCargo: [] as Candidato[],
        candidatosIsoladosNoCargo: [] as Array<{ candidato: Candidato; motivo: string }>,
      };
    }
    const edAlvo = editalSelecionado.trim();
    const cgAlvo = cargoSelecionado.trim();
    const aceitos: Candidato[] = [];
    const isolados: Array<{ candidato: Candidato; motivo: string }> = [];

    for (const c of candidatos) {
      if ((c.cargoNome || 'Cargo não informado').trim() !== cgAlvo) continue;
      if ((c.editalCodigo || 'Sem Edital').trim() !== edAlvo) continue;

      const check = validarCandidatoNoPleitoEstrito({
        candidato: c,
        editalSelecionado: edAlvo,
        anoCorte: anoCortePleito,
        exigirAnoCorte: bloquearPre2019,
        modoEstrito: modoRigorPleito,
      });

      if (check.aceito) {
        aceitos.push(c);
      } else {
        isolados.push({
          candidato: c,
          motivo: check.motivo || 'Fora do pleito selecionado',
        });
      }
    }

    return { candidatosDoCargo: aceitos, candidatosIsoladosNoCargo: isolados };
  }, [
    candidatos,
    editalSelecionado,
    cargoSelecionado,
    anoCortePleito,
    bloquearPre2019,
    modoRigorPleito,
  ]);

  const itensLoteMesmoCargo = useMemo(() => {
    const edAlvo = editalSelecionado.trim();
    const cgAlvo = cargoSelecionado.trim();
    return lote.filter(
      (i) =>
        (i.candidato.editalCodigo || '').trim() === edAlvo &&
        (i.candidato.cargoNome || '').trim() === cgAlvo
    );
  }, [lote, editalSelecionado, cargoSelecionado]);

  // Motor determinístico (Alternância + Reposição de vaga reservada)
  const analiseCargo = useMemo(() => {
    if (!editalSelecionado || !cargoSelecionado) return null;
    return analisarProximaConvocacaoCargo({
      candidatosCargo: candidatosDoCargo,
      itensLoteMesmoCargo,
      regra: paramsEdital.regraAlternancia,
    });
  }, [
    candidatosDoCargo,
    itensLoteMesmoCargo,
    paramsEdital.regraAlternancia,
    editalSelecionado,
    cargoSelecionado,
  ]);

  // Painel de 3 Remanescentes (Processo | Vagas no Quadro | Candidatos no Edital)
  const painelRemanescentes = useMemo(() => {
    const noLoteParaProcesso = processoVinculadoAtual
      ? lote.filter(
          (i) =>
            i.solicitacaoId === processoVinculadoAtual.solicitacao.id &&
            i.itemSolicitacaoId === processoVinculadoAtual.item.id
        ).length
      : 0;

    const remProcesso = processoVinculadoAtual
      ? Math.max(0, processoVinculadoAtual.remanescente - noLoteParaProcesso)
      : null;

    const emConvocacaoAtiva = candidatosDoCargo.filter(
      (c) =>
        c.status === 'convocado' ||
        c.status === 'compareceu' ||
        c.status === 'documentacao_pendente' ||
        c.status === 'apto_posse'
    ).length;

    const vagasLivresQuadro = cargoAtualInfo?.cargoMeta
      ? Math.max(
          0,
          cargoAtualInfo.cargoMeta.totalVagas -
            cargoAtualInfo.cargoMeta.vagasOcupadas -
            emConvocacaoAtiva -
            itensLoteMesmoCargo.length
        )
      : null;

    const candidatosRestantesTotal = analiseCargo
      ? new Set([
          ...analiseCargo.disponiveisAmpla.map((c) => c.id || c.cpf),
          ...analiseCargo.disponiveisCota.map((c) => c.id || c.cpf),
          ...analiseCargo.disponiveisPcd.map((c) => c.id || c.cpf),
        ]).size
      : 0;

    return {
      remProcesso,
      vagasLivresQuadro,
      candidatosRestantesTotal,
      noLoteParaProcesso,
    };
  }, [processoVinculadoAtual, lote, candidatosDoCargo, cargoAtualInfo, itensLoteMesmoCargo, analiseCargo]);

  // 3. Candidatos filtrados
  const candidatosFiltrados = useMemo(() => {
    const termo = buscaCandidato.trim().toLowerCase();
    const termoDigitos = limparDocumento(termo);
    return candidatosDoCargo
      .filter((c) => {
        if (filtroSituacao === 'aguardando') {
          if (c.convocado || (c.status !== 'habilitado' && c.status !== 'reclassificado')) {
            return false;
          }
        }
        if (filtroLista === 'ampla' && !(c.posicaoAmpla && c.posicaoAmpla > 0)) return false;
        if (filtroLista === 'cota_racial' && !(c.posicaoCotaRacial && c.posicaoCotaRacial > 0)) {
          return false;
        }
        if (filtroLista === 'pcd' && !(c.posicaoPcd && c.posicaoPcd > 0)) return false;

        if (!termo) return true;
        const matchNome = c.nome.toLowerCase().includes(termo);
        const matchInsc = (c.inscricao || '').toLowerCase().includes(termo);
        const matchCpf =
          (termoDigitos.length >= 3 && limparDocumento(c.cpf).includes(termoDigitos)) ||
          (c.cpfMascarado || '').toLowerCase().includes(termo);
        const matchPos =
          String(c.posicaoAmpla ?? '') === termo ||
          String(c.posicaoCotaRacial ?? '') === termo ||
          String(c.posicaoPcd ?? '') === termo;
        return matchNome || matchInsc || matchCpf || matchPos;
      })
      .sort((a, b) => {
        if (filtroLista === 'cota_racial') {
          return (a.posicaoCotaRacial ?? 999999) - (b.posicaoCotaRacial ?? 999999);
        }
        if (filtroLista === 'pcd') {
          return (a.posicaoPcd ?? 999999) - (b.posicaoPcd ?? 999999);
        }
        return (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999);
      });
  }, [candidatosDoCargo, buscaCandidato, filtroSituacao, filtroLista]);

  const idsNoLote = useMemo(
    () => new Set(lote.map((i) => i.candidato.id).filter(Boolean) as string[]),
    [lote]
  );

  const qtdConvocadosAguardandoRetorno = useMemo(
    () =>
      candidatosParaAbasOperacionais.filter(
        (c) => c.status === 'convocado' || c.status === 'documentacao_pendente'
      ).length,
    [candidatosParaAbasOperacionais]
  );

  const qtdAgendadosHoje = useMemo(() => {
    const hoje = hojeISO();
    let count = 0;
    for (const c of candidatosParaAbasOperacionais) {
      if (!c.eventoComparecimento) continue;
      const parsed = extrairDataHoraDeEventoTexto(c.eventoComparecimento);
      if (parsed && parsed.dataIso === hoje) count++;
    }
    return count;
  }, [candidatosParaAbasOperacionais]);

  const qtdPrazosVencidos = useMemo(() => {
    let vencidos = 0;
    for (const c of candidatosParaAbasOperacionais) {
      if (c.status !== 'convocado' && c.status !== 'documentacao_pendente') continue;
      const info = calcularPrazo10DiasCandidato(c, paramsEdital.prazoComparecimentoDias || 10);
      if (info && info.situacao === 'vencido') vencidos++;
    }
    return vencidos;
  }, [candidatosParaAbasOperacionais, paramsEdital.prazoComparecimentoDias]);

  const qtdDesistentesSemLote = useMemo(() => {
    const idsEmLote = new Set<string>();
    for (const l of lotesDesistencia) {
      for (const cid of l.candidatoIds) idsEmLote.add(cid);
    }
    return candidatosParaAbasOperacionais.filter(
      (c) =>
        (c.status === 'desistente' || c.status === 'nao_compareceu' || c.naoCompareceu) &&
        !c.desistenciaDecretoNumero &&
        !(c.id && idsEmLote.has(c.id))
    ).length;
  }, [candidatosParaAbasOperacionais, lotesDesistencia]);

  const validadeEditalAtual = useMemo(() => calcularValidadeEdital(paramsEdital), [paramsEdital]);

  useEffect(() => {
    if (painelRemanescentes.remProcesso && painelRemanescentes.remProcesso > 0) {
      setQtdLoteAuto(Math.min(50, painelRemanescentes.remProcesso));
    }
  }, [painelRemanescentes.remProcesso]);

  useEffect(() => {
    const resumoCargo =
      analiseCargo && cargoSelecionado
        ? `Rotina de Convocações (${abaAtiva}): ${cargoSelecionado} (${editalSelecionado}) · próxima ${analiseCargo.proximaVagaNumero}ª vaga (${LABEL_LISTA_CONVOCACAO[analiseCargo.listaEfetiva]}) · ${lote.length} no lote · ${opcoesProcessosPendentes.length} itens de processos pendentes.`
        : `Rotina de Convocações: ${candidatos.length} candidato(s) e ${solicitacoes.length} processo(s) de secretarias.`;
    onContextSummary(resumoCargo);
  }, [
    analiseCargo,
    cargoSelecionado,
    editalSelecionado,
    lote.length,
    candidatos.length,
    solicitacoes.length,
    opcoesProcessosPendentes.length,
    abaAtiva,
    onContextSummary,
  ]);

  // ===========================================================================
  // HANDLERS: PROCESSO DE SECRETARIA & AGENDA REUTILIZÁVEL
  // ===========================================================================

  function handleVincularProcesso(key: string) {
    setProcessoSelecionadoKey(key);
    const encontrado = opcoesProcessosPendentes.find((p) => p.key === key);
    if (!encontrado) return;

    setSecretariaPadrao(encontrado.solicitacao.secretaria);
    setSeiPadrao(encontrado.solicitacao.seiNup || encontrado.solicitacao.protocolo);
    setTipoConvocacaoPadrao(
      encontrado.item.tipoProvimento === 'efetivo' ? 'efetiva' : 'temporaria'
    );
    if (encontrado.remanescente > 0) {
      setQtdLoteAuto(Math.max(1, Math.min(50, encontrado.remanescente)));
    }

    // Prioriza o edital explicitamente vinculado ao processo (se válido) e seleciona o cargo correspondente
    const alvoLower = encontrado.item.cargoNome.trim().toLowerCase();
    const editaisValidosSet = new Set(editaisDisponiveis.map((e) => e.codigo));
    const editalDoProcesso = (encontrado.solicitacao.editalCodigo || '').trim();
    const matchEditalExplicito = editalDoProcesso
      ? editaisDisponiveis.find(
          (e) =>
            e.codigo.trim().toLowerCase() === editalDoProcesso.toLowerCase() ||
            e.codigo.toLowerCase().includes(editalDoProcesso.toLowerCase())
        )
      : undefined;

    if (matchEditalExplicito) {
      setEditalSelecionado(matchEditalExplicito.codigo);
      const edIdx = indiceConcursos?.editais.find((e) => e.codigo === matchEditalExplicito.codigo);
      const cgIdx = edIdx?.cargos.find((cg) => cg.nome.trim().toLowerCase() === alvoLower);
      setCargoSelecionado(cgIdx?.nome || encontrado.item.cargoNome);
    } else {
      const matchNoEdital = cargosDoEdital.find((c) => c.nome.trim().toLowerCase() === alvoLower);
      if (matchNoEdital) {
        setCargoSelecionado(matchNoEdital.nome);
      } else {
        const edIndiceMatch = indiceConcursos?.editais.find(
          (ed) =>
            editaisValidosSet.has(ed.codigo) &&
            ed.cargos.some((cg) => cg.nome.trim().toLowerCase() === alvoLower)
        );
        if (edIndiceMatch) {
          const cgMatch = edIndiceMatch.cargos.find(
            (cg) => cg.nome.trim().toLowerCase() === alvoLower
          );
          if (cgMatch) {
            setEditalSelecionado(edIndiceMatch.codigo);
            setCargoSelecionado(cgMatch.nome);
          }
        } else {
          const candOutroEdital = candidatosNoEscopoAno.find(
            (c) =>
              editaisValidosSet.has(c.editalCodigo) &&
              c.cargoNome.trim().toLowerCase() === alvoLower
          );
          if (candOutroEdital) {
            setEditalSelecionado(candOutroEdital.editalCodigo);
            setCargoSelecionado(candOutroEdital.cargoNome);
          }
        }
      }
    }
    onNotify(
      'info',
      `Processo ${encontrado.solicitacao.seiNup || encontrado.solicitacao.protocolo} (${encontrado.solicitacao.secretaria}) vinculado — ${encontrado.remanescente} vaga(s) remanescente(s) para ${encontrado.item.cargoNome}.`
    );
  }

  function handleSelecionarAgendaSalva(id: string) {
    setAgendaSelecionadaId(id);
    if (!id) return;
    if (id.startsWith('banco::')) {
      const dataIso = id.slice('banco::'.length);
      setDataComparecimentoIso(dataIso);
      const ocupados = ocupacaoPorData.get(dataIso) ?? [];
      const prox = calcularProximoHorarioLivre(horaInicial, intervaloMinutos, ocupados);
      setHoraInicial(prox);
      onNotify(
        'info',
        `Agenda de ${formatarDataBR(dataIso)} reaproveitada (${ocupados.length} já agendado(s)). Próximo horário livre: ${prox}.`
      );
      return;
    }

    const agenda = agendasSalvas.find((a) => a.id === id);
    if (!agenda) return;
    setDataComparecimentoIso(agenda.dataComparecimentoIso);
    setDataPublicacaoIso(agenda.dataPublicacaoIso || hojeISO());
    setIntervaloMinutos(agenda.intervaloMinutos);
    const ocupados = ocupacaoPorData.get(agenda.dataComparecimentoIso) ?? [];
    const prox = calcularProximoHorarioLivre(agenda.horaInicial, agenda.intervaloMinutos, ocupados);
    setHoraInicial(prox);
    onNotify(
      'info',
      `Evento "${agenda.titulo}" carregado. Próximo horário livre: ${prox} (${ocupados.length} já ocupado(s) neste dia).`
    );
  }

  function handleSalvarAgendaAtual() {
    const titulo =
      tituloNovaAgenda.trim() ||
      `Evento ${formatarDataBR(dataComparecimentoIso)} (${horaInicial})`;
    const nova: AgendaEventoConvocacao = {
      id: `ag_${Date.now().toString(36)}`,
      titulo,
      dataComparecimentoIso,
      horaInicial,
      intervaloMinutos,
      dataPublicacaoIso,
    };
    const lista = salvarAgendaEvento(nova);
    setAgendasSalvas(lista);
    setAgendaSelecionadaId(nova.id);
    setTituloNovaAgenda('');
    onNotify(
      'sucesso',
      `Evento "${titulo}" salvo para reaproveitar em novas convocações sem conflito de horário.`
    );
  }

  function handleRemoverAgendaAtual() {
    if (!agendaSelecionadaId || agendaSelecionadaId.startsWith('banco::')) return;
    const lista = removerAgendaEvento(agendaSelecionadaId);
    setAgendasSalvas(lista);
    setAgendaSelecionadaId('');
    onNotify('info', 'Evento salvo removido da lista de agendas.');
  }

  // ===========================================================================
  // HANDLERS: PARÂMETROS, IA, LOTE & EMISSÃO
  // ===========================================================================

  function handleSalvarParamsEdital(novos: ParametrosEditalConvocacao) {
    setParamsEdital(novos);
    if (editalSelecionado) {
      salvarParametrosEdital(editalSelecionado, novos);
    }
  }

  function handleRestaurarRegraPadrao() {
    handleSalvarParamsEdital({
      ...paramsEdital,
      regraAlternancia: { ...REGRA_ALTERNANCIA_PADRAO },
    });
    onNotify('info', 'Regra padrão restaurada: Cota Racial 20% (3ª, 8ª, 13ª...) e PcD 5% (5ª, 21ª...).');
  }

  async function handleConsultarIA() {
    if (!analiseCargo || !editalSelecionado || !cargoSelecionado) return;
    setConsultandoIa(true);
    setErroIa(null);
    try {
      const resp = await consultarParecerIAConvocacao({
        editalCodigo: editalSelecionado,
        cargoNome: cargoSelecionado,
        cargoMeta: cargoAtualInfo?.cargoMeta,
        remanescenteProcessoSecretaria: painelRemanescentes.remProcesso ?? undefined,
        secretariaSolicitante: processoVinculadoAtual?.solicitacao.secretaria,
        analise: analiseCargo,
      });
      setParecerIa(resp);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar a IA.';
      setErroIa(msg);
      onNotify('erro', msg);
    } finally {
      setConsultandoIa(false);
    }
  }

  function detectarListaParaCandidato(cand: Candidato, listaPreferida?: ListaConvocacao): ListaConvocacao {
    if (listaPreferida) {
      if (listaPreferida === 'cota_racial' && cand.posicaoCotaRacial) return 'cota_racial';
      if (listaPreferida === 'pcd' && cand.posicaoPcd) return 'pcd';
      if (listaPreferida === 'ampla' && cand.posicaoAmpla) return 'ampla';
    }
    if (cand.posicaoAmpla && cand.posicaoAmpla > 0) return 'ampla';
    if (cand.posicaoCotaRacial && cand.posicaoCotaRacial > 0) return 'cota_racial';
    if (cand.posicaoPcd && cand.posicaoPcd > 0) return 'pcd';
    return 'ampla';
  }

  function handleAdicionarAoLote(cand: Candidato, listaPreferida?: ListaConvocacao) {
    if (!cand.id) return;
    if (idsNoLote.has(cand.id)) {
      onNotify('info', `${cand.nome} já está na fila do lote atual.`);
      return;
    }

    if (modoRigorPleito && editalSelecionado) {
      const check = validarCandidatoNoPleitoEstrito({
        candidato: cand,
        editalSelecionado,
        anoCorte: anoCortePleito,
        exigirAnoCorte: bloquearPre2019,
        modoEstrito: true,
      });
      if (!check.aceito) {
        onNotify(
          'erro',
          `Bloqueado pelo modo rigoroso de pleito: ${cand.nome} — ${check.motivo || 'candidato fora do edital selecionado'}.`
        );
        return;
      }
      if (
        lote.length > 0 &&
        (lote[0].candidato.editalCodigo || '').trim() !== (cand.editalCodigo || '').trim()
      ) {
        onNotify(
          'erro',
          `Modo rigoroso ativo: o lote já contém candidatos do edital "${lote[0].candidato.editalCodigo}". Finalize ou limpe o lote antes de misturar editais diferentes.`
        );
        return;
      }
    }

    // Usa sempre o próximo horário livre na data selecionada (respeitando banco + lote atual!)
    const horaSlot = calcularProximoHorarioLivre(
      horaInicial,
      intervaloMinutos,
      ocupadosNaDataAtual
    );
    const situacaoTexto = formatarSituacaoComparecimento(dataComparecimentoIso, horaSlot);
    const listaUsada = detectarListaParaCandidato(cand, listaPreferida);

    const processoCompatível =
      processoVinculadoAtual &&
      processoVinculadoAtual.item.cargoNome.trim().toLowerCase() ===
        cand.cargoNome.trim().toLowerCase()
        ? processoVinculadoAtual
        : null;

    const novoItem: ItemLoteConvocacao = {
      candidato: cand,
      listaUsada,
      dataComparecimentoIso,
      horaComparecimento: horaSlot,
      situacaoTexto,
      secretariaDestino:
        processoCompatível?.solicitacao.secretaria ||
        secretariaPadrao ||
        cand.secretariaDestino ||
        '',
      seiNup:
        processoCompatível?.solicitacao.seiNup ||
        processoCompatível?.solicitacao.protocolo ||
        seiPadrao ||
        cand.seiNup ||
        '',
      tipoConvocacao: tipoConvocacaoPadrao,
      solicitacaoId: processoCompatível?.solicitacao.id,
      itemSolicitacaoId: processoCompatível?.item.id,
    };

    setLote((prev) => [...prev, novoItem]);
    setItemFocadoId(cand.id);
    setLoteEfetivadoInfo(null);
    setLoteAlteracoesPendentes(true);
    onNotify(
      'sucesso',
      `${cand.nome} agendado para ${situacaoTexto} (${SIGLA_LISTA_CONVOCACAO[listaUsada]}).`
    );
  }

  function handleMontarLoteAutomatico(quantidadeDesejada?: number) {
    if (!editalSelecionado || !cargoSelecionado || !analiseCargo) return;
    const qtd = Math.max(1, Math.min(50, Math.floor(quantidadeDesejada ?? qtdLoteAuto)));

    const processoCompativel =
      processoVinculadoAtual &&
      processoVinculadoAtual.item.cargoNome.trim().toLowerCase() ===
        cargoSelecionado.trim().toLowerCase()
        ? processoVinculadoAtual
        : null;

    const resultado = montarLoteAutomaticoCargo({
      candidatosCargo: candidatosDoCargo,
      loteAtual: itensLoteMesmoCargo,
      quantidade: qtd,
      regra: paramsEdital.regraAlternancia,
      dataComparecimentoIso,
      horaInicial,
      intervaloMinutos,
      ocupadosNoDia: ocupadosNaDataAtual,
      secretariaDestino: processoCompativel?.solicitacao.secretaria || secretariaPadrao || '',
      seiNup:
        processoCompativel?.solicitacao.seiNup ||
        processoCompativel?.solicitacao.protocolo ||
        seiPadrao ||
        '',
      tipoConvocacao: tipoConvocacaoPadrao,
      solicitacaoId: processoCompativel?.solicitacao.id,
      itemSolicitacaoId: processoCompativel?.item.id,
    });

    if (resultado.itensGerados.length === 0) {
      onNotify(
        'info',
        `Não há candidatos remanescentes disponíveis para ${cargoSelecionado} neste edital.`
      );
      return;
    }

    setLote((prev) => [...prev, ...resultado.itensGerados]);
    setItemFocadoId(resultado.itensGerados[0]?.candidato.id ?? null);
    setLoteEfetivadoInfo(null);
    setLoteAlteracoesPendentes(true);

    const partesResumo = [
      resultado.resumoPorLista.ampla > 0 ? `${resultado.resumoPorLista.ampla} A.C.` : null,
      resultado.resumoPorLista.cota_racial > 0
        ? `${resultado.resumoPorLista.cota_racial} Cota`
        : null,
      resultado.resumoPorLista.pcd > 0 ? `${resultado.resumoPorLista.pcd} PcD` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    if (resultado.faltaramCandidatos) {
      onNotify(
        'info',
        `Lote parcial montado: ${resultado.itensGerados.length} de ${resultado.solicitados} vaga(s) preenchidas (${partesResumo}). A lista de ${cargoSelecionado} se esgotou.`
      );
    } else {
      onNotify(
        'sucesso',
        `Lote automático montado: ${resultado.itensGerados.length} candidato(s) (${partesResumo}) agendados sem conflito em ${formatarDataBR(dataComparecimentoIso)}.`
      );
    }
  }

  function handleRemoverDoLote(candidatoId: string) {
    setLote((prev) => {
      const next = prev.filter((i) => i.candidato.id !== candidatoId);
      if (itemFocadoId === candidatoId) {
        setItemFocadoId(next[0]?.candidato.id ?? null);
      }
      return next;
    });
    setLoteAlteracoesPendentes(true);
  }

  function handleAtualizarItemLote(
    candidatoId: string,
    patch: Partial<Omit<ItemLoteConvocacao, 'candidato'>>
  ) {
    setLote((prev) =>
      prev.map((item) => {
        if (item.candidato.id !== candidatoId) return item;
        const atualizado = { ...item, ...patch };
        if (
          patch.dataComparecimentoIso !== undefined ||
          patch.horaComparecimento !== undefined
        ) {
          atualizado.situacaoTexto = formatarSituacaoComparecimento(
            atualizado.dataComparecimentoIso,
            atualizado.horaComparecimento
          );
        }
        return atualizado;
      })
    );
    setLoteAlteracoesPendentes(true);
  }

  function handleRecalcularHorariosLote() {
    if (lote.length === 0) return;
    setLoteAlteracoesPendentes(true);
    // Considera somente ocupados já gravados no banco para essa data, e distribui o lote sem sobreposição
    const ocupadosBanco = (ocupacaoPorData.get(dataComparecimentoIso) ?? []).filter(
      (s) => s.origem === 'banco'
    );
    const simulados = [...ocupadosBanco];
    setLote((prev) =>
      prev.map((item) => {
        const hora = calcularProximoHorarioLivre(horaInicial, intervaloMinutos, simulados);
        simulados.push({
          horaHHMM: hora,
          candidatoNome: item.candidato.nome,
          cargoNome: item.candidato.cargoNome,
          origem: 'lote',
        });
        return {
          ...item,
          dataComparecimentoIso,
          horaComparecimento: hora,
          situacaoTexto: formatarSituacaoComparecimento(dataComparecimentoIso, hora),
          secretariaDestino: item.secretariaDestino || secretariaPadrao,
          seiNup: item.seiNup || seiPadrao,
          tipoConvocacao: tipoConvocacaoPadrao,
        };
      })
    );
    onNotify(
      'info',
      `Horários sem conflito recalculados para ${formatarDataBR(dataComparecimentoIso)} (respeitando ${ocupadosBanco.length} agendamento(s) já existente(s)).`
    );
  }

  async function handleBaixarPdfPublicidade() {
    if (lote.length === 0) return;
    setGerandoPdfPublicidade(true);
    try {
      const { blob, nomeArquivo } = await gerarPdfPublicidadeConvocacao({
        itens: lote,
        editalParams: paramsEdital,
        dataPublicacaoIso,
      });
      baixarBlob(blob, nomeArquivo);
      await registrarAuditoriaLGPD({
        acao: 'exportar_pdf',
        entidade: 'convocacoes',
        resumo: `PDF Publicidade de Convocação gerado (${lote.length} candidato(s) — ${paramsEdital.tituloPublicacao})`,
      });
      onNotify('sucesso', `PDF de Publicidade baixado: ${nomeArquivo}`);
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao gerar o PDF de Publicidade de Convocação.'
      );
    } finally {
      setGerandoPdfPublicidade(false);
    }
  }

  async function handleBaixarTelegramas(itensAlvo: ItemLoteConvocacao[]) {
    if (itensAlvo.length === 0) return;
    setGerandoPdfTelegrama(true);
    try {
      const { blob, nomeArquivo } = gerarPdfTelegramaCorreios({
        itens: itensAlvo,
        editalParams: paramsEdital,
        dataPublicacaoIso,
      });
      baixarBlob(blob, nomeArquivo);
      await registrarAuditoriaLGPD({
        acao: 'exportar_pdf',
        entidade: 'convocacoes',
        resumo: `PDF Telegrama Pré-Pago Correios gerado (${itensAlvo.length} candidato(s))`,
      });
      setControleEnvios((prev) => {
        const next = { ...prev };
        for (const it of itensAlvo) {
          if (!it.candidato.id) continue;
          next[it.candidato.id] = {
            whatsapp: prev[it.candidato.id]?.whatsapp ?? false,
            email: prev[it.candidato.id]?.email ?? false,
            telegrama: true,
          };
        }
        return next;
      });
      onNotify('sucesso', `Telegrama(s) em PDF baixado(s): ${nomeArquivo}`);
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao gerar o PDF de Telegrama dos Correios.'
      );
    } finally {
      setGerandoPdfTelegrama(false);
    }
  }

  async function handleIntegrarPublicidadeDocsPmrc(somenteExportarJson = false) {
    if (lote.length === 0) return;
    setPreparandoPmrc(true);
    try {
      const { blob, nomeArquivo } = await gerarPdfPublicidadeConvocacao({
        itens: lote,
        editalParams: paramsEdital,
        dataPublicacaoIso,
      });
      const primeiro = lote[0];
      const listaLinhas = lote
        .map(
          (it, idx) =>
            `${idx + 1}. ${it.candidato.nome.toUpperCase()} — ${it.candidato.cargoNome} (${LABEL_LISTA_CONVOCACAO[it.listaUsada]}) — ${it.situacaoTexto}`
        )
        .join('\n');
      const conteudoTexto = [
        `${paramsEdital.tituloPublicacao}`,
        `Publicidade de Convocação do Concurso Público — Data: ${formatarDataBR(dataPublicacaoIso)}`,
        `Edital ${paramsEdital.numeroEditalCurto} • Homologado pelo Decreto ${paramsEdital.decretoHomologacao}`,
        '',
        'CANDIDATOS CONVOCADOS:',
        listaLinhas,
      ].join('\n');

      const draft: PmrcBridgeDraftInput = {
        idExterno: `SGRH-CONV-${loteEfetivadoInfo?.documentoId || Date.now()}`,
        numeroExterno: numeroPublicacao
          ? `${numeroPublicacao}/${dataPublicacaoIso.slice(0, 4)}`
          : dataPublicacaoIso,
        titulo: `Publicidade de Convocação — ${paramsEdital.tituloPublicacao}`,
        assunto: `Convocação de ${lote.length} candidato(s) — ${paramsEdital.numeroEditalCurto}`,
        processoSei: seiPadrao || primeiro?.seiNup || '',
        secretaria:
          secretariaPadrao || primeiro?.secretariaDestino || 'Secretaria Municipal de Administração',
        categoriaOrigem: 'PORTARIA_PESSOAL',
        tipoDocumentoSugerido: 'EDITAL_CONVOCACAO',
        servidorAlvo: {
          nome:
            lote.length === 1
              ? primeiro.candidato.nome
              : `${primeiro.candidato.nome} (+${lote.length - 1} candidato(s))`,
          matricula: '',
          cargo: primeiro?.candidato.cargoNome || '',
        },
        dataDocumento: dataPublicacaoIso,
        conteudoTexto,
        dadosEstruturados: {
          tipoMovimentacao:
            tipoConvocacaoPadrao === 'temporaria'
              ? 'Convocação de Processo Seletivo / Temporária'
              : 'Convocação de Concurso Público Efetivo',
          vigenciaInicio: formatarDataBR(dataComparecimentoIso),
          vigenciaFim: '',
          lotacao:
            secretariaPadrao || primeiro?.secretariaDestino || 'Secretaria Municipal de Administração',
          vinculo:
            tipoConvocacaoPadrao === 'temporaria'
              ? 'Contrato Temporário (PSS)'
              : 'Estatutário Efetivo',
          baseLegal: `Edital ${paramsEdital.numeroEditalCurto} / Decreto ${paramsEdital.decretoHomologacao}`,
          quantidadeConvocados: lote.length,
        },
        pdfNomeArquivo: nomeArquivo,
        pdfBlob: blob,
      };

      if (somenteExportarJson) {
        const res = await exportarPacoteOfflinePmrcJson(
          montarPayloadInicialPmrc(draft),
          draft.pdfBlob
        );
        onNotify('sucesso', `Pacote offline ${res.nomeArquivo} baixado (PMRC_BRIDGE_V1).`);
      } else {
        setPmrcDraft(draft);
      }
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao preparar Publicidade para o Docs PMRC.'
      );
    } finally {
      setPreparandoPmrc(false);
    }
  }

  async function handleIntegrarTelegramaDocsPmrc(itemAlvo: ItemLoteConvocacao) {
    setPreparandoPmrc(true);
    try {
      const { blob, nomeArquivo } = gerarPdfTelegramaCorreios({
        itens: [itemAlvo],
        editalParams: paramsEdital,
        dataPublicacaoIso,
      });
      const textoTel = gerarTextoTelegramaConvocacao(itemAlvo, paramsEdital);
      setPmrcDraft({
        idExterno: `SGRH-TEL-${itemAlvo.candidato.id || Date.now()}-${dataPublicacaoIso}`,
        numeroExterno: numeroPublicacao
          ? `${numeroPublicacao}/${dataPublicacaoIso.slice(0, 4)}`
          : '',
        titulo: `Telegrama Pré-Pago de Convocação — ${itemAlvo.candidato.nome}`,
        assunto: `Telegrama de Convocação (${itemAlvo.candidato.cargoNome}) — ${paramsEdital.numeroEditalCurto}`,
        processoSei: itemAlvo.seiNup || seiPadrao || '',
        secretaria:
          itemAlvo.secretariaDestino || secretariaPadrao || 'Secretaria Municipal de Administração',
        categoriaOrigem: 'PORTARIA_PESSOAL',
        tipoDocumentoSugerido: 'TELEGRAMA',
        servidorAlvo: {
          nome: itemAlvo.candidato.nome,
          matricula: '',
          cargo: itemAlvo.candidato.cargoNome,
        },
        dataDocumento: dataPublicacaoIso,
        conteudoTexto: textoTel,
        dadosEstruturados: {
          tipoMovimentacao: 'Telegrama de Convocação (Correios AR)',
          vigenciaInicio: formatarDataBR(itemAlvo.dataComparecimentoIso),
          vigenciaFim: '',
          lotacao:
            itemAlvo.secretariaDestino ||
            secretariaPadrao ||
            'Secretaria Municipal de Administração',
          vinculo:
            itemAlvo.tipoConvocacao === 'temporaria'
              ? 'Contrato Temporário (PSS)'
              : 'Estatutário Efetivo',
          baseLegal: `Edital ${paramsEdital.numeroEditalCurto} / Portaria ${paramsEdital.portariaPrazo}`,
        },
        pdfNomeArquivo: nomeArquivo,
        pdfBlob: blob,
      });
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao preparar Telegrama para o Docs PMRC.'
      );
    } finally {
      setPreparandoPmrc(false);
    }
  }

  function handleSalvarAlteracoesLote(
    statusOverride?: 'rascunho' | 'efetivado',
    silencioso = false,
    itensOverride?: ItemLoteConvocacao[],
    metaOverride?: Partial<LoteConvocacaoSalvo>
  ) {
    const itensSalvar = itensOverride ?? lote;
    const editalAlvo = metaOverride?.editalCodigo || editalSelecionado;
    if (!editalAlvo) {
      if (!silencioso) onNotify('info', 'Selecione um edital antes de salvar o lote.');
      return;
    }
    if (itensSalvar.length === 0) {
      if (!silencioso) onNotify('info', 'Adicione ao menos um candidato ao lote antes de salvar.');
      return;
    }
    const existente = lotesSalvosTodos.find((l) => l.id === (metaOverride?.id || loteAtivoId));
    const dataAlvo = metaOverride?.dataComparecimentoIso || dataComparecimentoIso;
    const tituloFinal =
      (metaOverride?.titulo ?? tituloLoteAtivo).trim() ||
      `Lote ${formatarDataBR(dataAlvo)}${numeroPublicacao ? ` · ${numeroPublicacao}` : ''}`;

    const lotePayload: LoteConvocacaoSalvo = {
      id: metaOverride?.id || loteAtivoId,
      editalCodigo: editalAlvo,
      titulo: tituloFinal,
      dataComparecimentoIso: dataAlvo,
      dataPublicacaoIso: metaOverride?.dataPublicacaoIso || dataPublicacaoIso,
      horaInicial: metaOverride?.horaInicial || horaInicial,
      intervaloMinutos: metaOverride?.intervaloMinutos ?? intervaloMinutos,
      numeroPublicacao: metaOverride?.numeroPublicacao ?? numeroPublicacao,
      secretariaPadrao: metaOverride?.secretariaPadrao ?? secretariaPadrao,
      seiPadrao: metaOverride?.seiPadrao ?? seiPadrao,
      tipoConvocacaoPadrao: metaOverride?.tipoConvocacaoPadrao ?? tipoConvocacaoPadrao,
      status: statusOverride ?? existente?.status ?? 'rascunho',
      origemSugestaoIa: metaOverride?.origemSugestaoIa ?? existente?.origemSugestaoIa,
      resumoIa: metaOverride?.resumoIa ?? existente?.resumoIa,
      mescladoDeIds: metaOverride?.mescladoDeIds ?? existente?.mescladoDeIds,
      itens: itensSalvar.map(serializarItemLote),
      criadoEm: existente?.criadoEm || new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
    };

    const listaAtualizada = salvarLoteConvocacao(lotePayload);
    setLotesSalvosTodos(listaAtualizada);
    setTituloLoteAtivo(tituloFinal);
    setLoteAlteracoesPendentes(false);
    if (!silencioso) {
      onNotify(
        'sucesso',
        `Alterações salvas no lote "${tituloFinal}" (${itensSalvar.length} candidato(s) — ${editalAlvo}).`
      );
    }
  }

  function handleNovoLote(silencioso = false) {
    setLoteAtivoId(`lote_${Date.now().toString(36)}`);
    setLoteBancoAtivoId('');
    setConfirmandoExclusaoLote(false);
    setTituloLoteAtivo('');
    setLote([]);
    setItemFocadoId(null);
    setItemLoteEditandoId(null);
    setLoteEfetivadoInfo(null);
    setLoteAlteracoesPendentes(false);
    if (!silencioso) {
      onNotify('info', `Novo lote em branco iniciado para o edital ${editalSelecionado || 'atual'}.`);
    }
  }

  async function garantirCandidatosEditalCarregados(editalCod: string): Promise<Candidato[]> {
    if (!editalCod) return candidatos;
    if (baseCompletaEmCache) return candidatos;
    try {
      const resp = await listarCandidatosPorFiltro({ editalCodigo: editalCod, pageSize: 4000 });
      const buscados = resp.itens;
      if (buscados.length === 0) return candidatos;
      const mapa = new Map<string, Candidato>();
      for (const c of candidatos) {
        if (c.id) mapa.set(c.id, c);
      }
      for (const c of buscados) {
        if (c.id) mapa.set(c.id, c);
      }
      const combinados = Array.from(mapa.values());
      setCandidatos(combinados);
      return combinados;
    } catch {
      return candidatos;
    }
  }

  async function handleSelecionarLoteSalvo(id: string) {
    if (!id) return;
    setConfirmandoExclusaoLote(false);
    setLoteBancoAtivoId('');
    const alvo = lotesSalvosTodos.find((l) => l.id === id);
    if (!alvo) return;
    const idsNecessarios = alvo.itens.map((i) => i.candidatoId);
    const idsJaEmMemoria = new Set(candidatos.map((c) => c.id).filter(Boolean));
    const faltaAlgum = idsNecessarios.some((cid) => !idsJaEmMemoria.has(cid));
    const baseCands = faltaAlgum
      ? await garantirCandidatosEditalCarregados(alvo.editalCodigo)
      : candidatos;

    const itensReconst = reconstruirItensLote(alvo, baseCands);
    setLoteAtivoId(alvo.id);
    setTituloLoteAtivo(alvo.titulo);
    setDataComparecimentoIso(alvo.dataComparecimentoIso || dataComparecimentoIso);
    setDataPublicacaoIso(alvo.dataPublicacaoIso || dataPublicacaoIso);
    setHoraInicial(alvo.horaInicial || '09:20');
    setIntervaloMinutos(alvo.intervaloMinutos || 10);
    setNumeroPublicacao(alvo.numeroPublicacao || '');
    setSecretariaPadrao(alvo.secretariaPadrao || '');
    setSeiPadrao(alvo.seiPadrao || '');
    setTipoConvocacaoPadrao(alvo.tipoConvocacaoPadrao || 'efetiva');
    setLote(itensReconst);
    setItemFocadoId(itensReconst[0]?.candidato.id ?? null);
    setLoteEfetivadoInfo(null);
    setLoteAlteracoesPendentes(false);
    onNotify(
      'info',
      `Lote "${alvo.titulo}" carregado (${itensReconst.length} candidato(s) · ${formatarDataBR(alvo.dataComparecimentoIso)}).`
    );
  }

  function handleSelecionarLoteBanco(bancoId: string) {
    const alvo = lotesBancoDoEdital.find((l) => l.id === bancoId);
    if (!alvo) return;
    setConfirmandoExclusaoLote(false);
    const candMap = new Map<string, Candidato>();
    for (const c of candidatos) {
      if (c.id) candMap.set(c.id, c);
    }
    const itensMontados: ItemLoteConvocacao[] = [];
    for (const r of alvo.candidatosResumo) {
      const c = candMap.get(r.id);
      if (!c) continue;
      const dataIso =
        r.dataComparecimentoIso ||
        (alvo.dataIso && alvo.dataIso !== '0000-00-00' ? alvo.dataIso : dataComparecimentoIso);
      const hora = r.horarioTexto || horaInicial;
      itensMontados.push({
        candidato: c,
        listaUsada: r.lista || inferirListaOrigemCandidato(c),
        dataComparecimentoIso: dataIso,
        horaComparecimento: hora,
        situacaoTexto:
          r.situacaoTexto ||
          c.eventoComparecimento ||
          formatarSituacaoComparecimento(dataIso, hora),
        secretariaDestino: r.secretaria || c.secretariaDestino || secretariaPadrao,
        seiNup: r.seiNup || c.seiNup || c.processoSolicitacao || seiPadrao,
        tipoConvocacao: c.tipoConvocacao === 'temporaria' ? 'temporaria' : 'efetiva',
      });
    }
    setLoteAtivoId(`lote_${Date.now().toString(36)}`);
    setLoteBancoAtivoId(alvo.id);
    setTituloLoteAtivo(alvo.titulo);
    if (alvo.dataIso && alvo.dataIso !== '0000-00-00') {
      setDataComparecimentoIso(alvo.dataIso);
    }
    if (alvo.numeroPublicacao) setNumeroPublicacao(alvo.numeroPublicacao);
    if (alvo.secretaria) setSecretariaPadrao(alvo.secretaria);
    if (alvo.seiNup) setSeiPadrao(alvo.seiNup);
    setLote(itensMontados);
    setItemFocadoId(itensMontados[0]?.candidato.id ?? null);
    setLoteEfetivadoInfo(null);
    setLoteAlteracoesPendentes(false);
    onNotify(
      'info',
      `Convocação efetivada "${alvo.titulo}" aberta no painel (${itensMontados.length} convocado(s)). Você pode visualizar WhatsApp, E-mail, Telegrama e Publicidade.`
    );
  }

  function handleExcluirLoteOuRascunho() {
    const existeSalvo = lotesSalvosTodos.some((l) => l.id === loteAtivoId);
    if (existeSalvo) {
      const next = excluirLoteSalvo(loteAtivoId);
      setLotesSalvosTodos(next);
      handleNovoLote(true);
      onNotify('info', 'Lote salvo excluído com sucesso.');
      return;
    }
    if (lote.length > 0 || tituloLoteAtivo.trim()) {
      handleNovoLote(true);
      onNotify('info', 'Rascunho atual excluído.');
    }
  }

  function handleAbrirModalMesclarLotes() {
    const mesmoDiaIds = outrosLotesDoMesmoEdital
      .filter((l) => l.dataComparecimentoIso === dataComparecimentoIso)
      .map((l) => l.id);
    setIdsLotesMesclar(mesmoDiaIds.length > 0 ? mesmoDiaIds : outrosLotesDoMesmoEdital.slice(0, 1).map((l) => l.id));
    setModalMesclarAberto(true);
  }

  async function handleConfirmarMesclagemLotes() {
    if (idsLotesMesclar.length === 0) return;
    const lotesEscolhidos = outrosLotesDoMesmoEdital.filter((l) => idsLotesMesclar.includes(l.id));
    if (lotesEscolhidos.length === 0) return;

    const baseCands = await garantirCandidatosEditalCarregados(editalSelecionado);
    const ocupadosBanco = (ocupacaoPorData.get(dataComparecimentoIso) ?? []).filter(
      (s) => s.origem === 'banco'
    );
    const { itensUnificados, adicionados, idsMesclados } = mesclarLotesMesmoEdital({
      loteAtualItens: lote,
      lotesAdicionar: lotesEscolhidos,
      candidatos: baseCands,
      dataComparecimentoIso,
      horaInicial,
      intervaloMinutos,
      ocupadosBancoNaData: ocupadosBanco,
    });

    setLote(itensUnificados);
    setItemFocadoId(itensUnificados[0]?.candidato.id ?? null);
    setModalMesclarAberto(false);
    handleSalvarAlteracoesLote(undefined, true, itensUnificados, {
      mescladoDeIds: idsMesclados,
    });
    onNotify(
      'sucesso',
      adicionados > 0
        ? `Lotes unificados na convocação de ${formatarDataBR(dataComparecimentoIso)}: +${adicionados} candidato(s) adicionados sem conflito de horário (total: ${itensUnificados.length}).`
        : 'Todos os candidatos dos lotes escolhidos já estavam presentes no lote atual.'
    );
  }

  function handleAbrirEditorTextoPublicidade() {
    setRascunhoTextoPub(obterTextoPublicidadeEfetivo(paramsEdital));
    setModalTextoPubAberto(true);
  }

  function handleSalvarTextoPublicidadeEdital() {
    const limpo = rascunhoTextoPub.trim();
    handleSalvarParamsEdital({
      ...paramsEdital,
      textoPublicidadeOficial: limpo,
    });
    setModalTextoPubAberto(false);
    onNotify(
      'sucesso',
      `Texto de publicidade salvo para o edital ${editalSelecionado}. Ele será usado automaticamente no PDF de Publicidade e no Editor de Documentos.`
    );
  }

  async function handleProcessoCriadoSugerirLote(solCriada: SolicitacaoComItens) {
    setCarregandoSugestaoIa(true);
    try {
      // Busca as solicitações recém-salvas para garantir IDs definitivos de cada item
      const solsAtualizadas = await listarSolicitacoesComItens().catch(() => solicitacoes);
      const solReal =
        solsAtualizadas.find((s) => s.id === solCriada.id) ||
        solsAtualizadas.find(
          (s) => s.protocolo === solCriada.protocolo && s.secretaria === solCriada.secretaria
        ) ||
        solCriada;
      setSolicitacoes(solsAtualizadas);

      const editalAlvo = (solReal.editalCodigo || editalSelecionado || editaisDisponiveis[0]?.codigo || '').trim();
      const baseCands = await garantirCandidatosEditalCarregados(editalAlvo);
      const ocupadosBanco = (ocupacaoPorData.get(dataComparecimentoIso) ?? []).filter(
        (s) => s.origem === 'banco'
      );

      const baseSugestao = gerarSugestaoLoteParaProcesso({
        solicitacao: solReal,
        candidatos: baseCands,
        editalFallback: editalAlvo,
        dataComparecimentoIso,
        horaInicial,
        intervaloMinutos,
        ocupadosBancoNaData: ocupadosBanco,
      });

      const mesmaDataEdital =
        lote.length > 0 &&
        editalSelecionado.trim().toLowerCase() === baseSugestao.editalCodigo.trim().toLowerCase();
      setMesclarComLoteAtualAoAprovar(mesmaDataEdital);
      setIdsSugestaoMarcados(
        baseSugestao.itens.map((it) => it.candidato.id || '').filter(Boolean)
      );
      setSugestaoIaProcesso({
        ...baseSugestao,
        parecerIa: 'Analisando o processo e validando a ordem legal de cotas com a IA...',
        alertaIa: '',
        usouIa: false,
      });

      const parecer = await consultarParecerIaLoteProcesso({
        solicitacao: solReal,
        editalCodigo: baseSugestao.editalCodigo,
        resumoCargos: baseSugestao.resumoCargos,
        totalSugeridos: baseSugestao.itens.length,
        dataComparecimentoIso,
      });

      setSugestaoIaProcesso((prev) =>
        prev
          ? {
              ...prev,
              parecerIa: parecer.parecerIa,
              alertaIa: parecer.alertaIa,
              usouIa: parecer.usouIa,
            }
          : null
      );
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Não foi possível gerar a sugestão automática do lote.'
      );
    } finally {
      setCarregandoSugestaoIa(false);
    }
  }

  function handleAprovarSugestaoIaLote() {
    if (!sugestaoIaProcesso) return;
    const selecionados = sugestaoIaProcesso.itens.filter(
      (it) => it.candidato.id && idsSugestaoMarcados.includes(it.candidato.id)
    );
    if (selecionados.length === 0) {
      onNotify('info', 'Marque ao menos um candidato sugerido para aprovar o lote.');
      return;
    }

    const editalAlvo = sugestaoIaProcesso.editalCodigo || editalSelecionado;
    const deveMesclar =
      mesclarComLoteAtualAoAprovar &&
      lote.length > 0 &&
      editalSelecionado.trim().toLowerCase() === editalAlvo.trim().toLowerCase();

    let itensFinais: ItemLoteConvocacao[] = selecionados;
    let idLoteAlvo = loteAtivoId;
    let tituloFinal = tituloLoteAtivo;

    if (deveMesclar) {
      const existentes = new Set(lote.map((i) => i.candidato.id).filter(Boolean));
      const ocupadosBanco = (ocupacaoPorData.get(dataComparecimentoIso) ?? []).filter(
        (s) => s.origem === 'banco'
      );
      const simulados = [
        ...ocupadosBanco,
        ...lote.map((i) => ({
          horaHHMM: i.horaComparecimento,
          candidatoNome: i.candidato.nome,
          cargoNome: i.candidato.cargoNome,
          origem: 'lote' as const,
        })),
      ];
      const novos = selecionados
        .filter((it) => it.candidato.id && !existentes.has(it.candidato.id))
        .map((it) => {
          const horaLivre = calcularProximoHorarioLivre(horaInicial, intervaloMinutos, simulados);
          simulados.push({
            horaHHMM: horaLivre,
            candidatoNome: it.candidato.nome,
            cargoNome: it.candidato.cargoNome,
            origem: 'lote',
          });
          return {
            ...it,
            dataComparecimentoIso,
            horaComparecimento: horaLivre,
            situacaoTexto: formatarSituacaoComparecimento(dataComparecimentoIso, horaLivre),
          };
        });
      itensFinais = [...lote, ...novos];
      tituloFinal =
        tituloLoteAtivo ||
        `Convocação ${formatarDataBR(dataComparecimentoIso)} (+ ${sugestaoIaProcesso.solicitacao.protocolo})`;
    } else {
      idLoteAlvo = `lote_ia_${Date.now().toString(36)}`;
      tituloFinal = `Lote ${sugestaoIaProcesso.solicitacao.protocolo} · ${formatarDataBR(dataComparecimentoIso)}`;
      if (editalAlvo && editalAlvo !== editalSelecionado) {
        pularResetEditalRef.current = true;
        setEditalSelecionado(editalAlvo);
      }
      setLoteAtivoId(idLoteAlvo);
    }

    setTituloLoteAtivo(tituloFinal);
    setSecretariaPadrao(sugestaoIaProcesso.solicitacao.secretaria || secretariaPadrao);
    setSeiPadrao(
      sugestaoIaProcesso.solicitacao.seiNup ||
        sugestaoIaProcesso.solicitacao.protocolo ||
        seiPadrao
    );
    setLote(itensFinais);
    setItemFocadoId(itensFinais[0]?.candidato.id ?? null);
    setLoteEfetivadoInfo(null);

    handleSalvarAlteracoesLote('rascunho', true, itensFinais, {
      id: idLoteAlvo,
      editalCodigo: editalAlvo,
      titulo: tituloFinal,
      secretariaPadrao: sugestaoIaProcesso.solicitacao.secretaria || secretariaPadrao,
      seiPadrao:
        sugestaoIaProcesso.solicitacao.seiNup ||
        sugestaoIaProcesso.solicitacao.protocolo ||
        seiPadrao,
      origemSugestaoIa: true,
      resumoIa: sugestaoIaProcesso.parecerIa,
    });

    setSugestaoIaProcesso(null);
    setAbaAtiva('nova');
    onNotify(
      'sucesso',
      deveMesclar
        ? `Sugestão aprovada e somada ao lote do dia ${formatarDataBR(dataComparecimentoIso)} (${itensFinais.length} candidato(s) no total).`
        : `Lote sugerido aprovado e salvo como rascunho (${itensFinais.length} candidato(s) para o edital ${editalAlvo}).`
    );
  }

  async function handleEfetivarLote() {
    if (lote.length === 0 || !editalSelecionado) return;
    setEfetivandoLote(true);
    try {
      const res = await efetivarLoteConvocacaoNoSgrh({
        itens: lote,
        editalCodigo: editalSelecionado,
        editalParams: paramsEdital,
        dataPublicacaoIso,
        numeroPublicacao,
        solicitacoesAtuais: solicitacoes,
      });
      handleSalvarAlteracoesLote('efetivado', true);

      // Se a convocação foi iniciada como reposição de um desistente, grava o vínculo automaticamente
      let vinculoSubstNota = '';
      if (desistenteOrigemSubstituicao) {
        const substItem = lote.find(
          (i) =>
            i.candidato.id &&
            i.candidato.cargoNome === desistenteOrigemSubstituicao.cargoNome &&
            i.candidato.editalCodigo === desistenteOrigemSubstituicao.editalCodigo
        );
        if (substItem) {
          try {
            await vincularSubstitutoAoDesistente({
              desistente: desistenteOrigemSubstituicao,
              substituto: substItem.candidato,
            });
            vinculoSubstNota = ` · ${substItem.candidato.nome} vinculado(a) em substituição a ${desistenteOrigemSubstituicao.nome}`;
            setDesistenteOrigemSubstituicao(null);
          } catch {
            // Não impede a efetivação já concluída
          }
        }
      }

      setLoteEfetivadoInfo({
        documentoId: res.documentoId,
        total: res.totalEfetivados,
        processos: res.processosAtualizados,
      });
      onNotify(
        'sucesso',
        `Lote efetivado: ${res.totalEfetivados} candidato(s) convocados${
          res.processosAtualizados > 0
            ? ` e baixa automática em ${res.processosAtualizados} processo(s) de secretaria`
            : ''
        }${vinculoSubstNota}.`
      );
      await carregarDados();
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao efetivar o lote de convocação.'
      );
    } finally {
      setEfetivandoLote(false);
    }
  }

  async function handleSalvarEdicaoCardVaga(
    candidato: Candidato,
    dados: AtualizacaoConvocacaoInput
  ) {
    if (!candidato.id) {
      onNotify('erro', 'Candidato sem identificador válido para edição.');
      throw new Error('Candidato sem ID');
    }
    try {
      const patch = await atualizarDadosConvocacaoCandidato({
        candidatoId: candidato.id,
        candidatoNome: candidato.nome,
        dados,
      });
      setCandidatos((prev) =>
        prev.map((c) => (c.id === candidato.id ? { ...c, ...patch } : c))
      );
      setLote((prev) =>
        prev.map((item) => {
          if (item.candidato.id !== candidato.id) return item;
          return {
            ...item,
            candidato: { ...item.candidato, ...patch },
            secretariaDestino: patch.secretariaDestino ?? item.secretariaDestino,
            seiNup: patch.seiNup ?? item.seiNup,
            situacaoTexto: patch.eventoComparecimento || item.situacaoTexto,
            tipoConvocacao:
              patch.tipoConvocacao && patch.tipoConvocacao !== 'nao_convocado'
                ? patch.tipoConvocacao
                : item.tipoConvocacao,
          };
        })
      );
      onNotify(
        'sucesso',
        `Informações e status da convocação de ${candidato.nome} atualizados com sucesso.`
      );
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Não foi possível salvar as alterações da convocação.'
      );
      throw err;
    }
  }

  function marcarCanalEnviado(candidatoId: string, canal: keyof ControleEnvioItem, valor?: boolean) {
    setControleEnvios((prev) => {
      const atual = prev[candidatoId] ?? { whatsapp: false, email: false, telegrama: false };
      return {
        ...prev,
        [candidatoId]: {
          ...atual,
          [canal]: valor !== undefined ? valor : !atual[canal],
        },
      };
    });
  }

  const itemFocado = useMemo(
    () => lote.find((i) => i.candidato.id === itemFocadoId) ?? lote[0] ?? null,
    [lote, itemFocadoId]
  );

  // ===========================================================================
  // RENDERIZAÇÃO
  // ===========================================================================

  if (carregando) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-72 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className={`space-y-5 ${abaAtiva === 'nova' && lote.length > 0 ? 'pb-20 xl:pb-0' : ''}`}>
      {/* Cabeçalho Compacto + Abas em Linha Única Deslizável no Celular */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-tight">
              Rotina Prática de Convocações
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Ordem legal de alternância, mapa interativo das vagas, agendamento sem conflito e emissão oficial.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
            {abaAtiva === 'nova' && (
              <button
                type="button"
                onClick={() => setConfigAberto((v) => !v)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  configAberto
                    ? 'text-blue-900 bg-blue-50 border-blue-200'
                    : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Regras do Edital</span>
                {configAberto ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            )}

            {onAbrirCentralDocumentos && (
              <button
                type="button"
                onClick={() =>
                  onAbrirCentralDocumentos({
                    categoria: 'convocacao_memorandos',
                    origemLabel: 'Rotina Prática de Convocações',
                  })
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-4 h-4" />
                <span>Central de Documentos</span>
              </button>
            )}

            <button
              type="button"
              disabled={carregandoCargo}
              onClick={() => void carregarDados(true)}
              aria-label="Atualizar dados"
              title="Atualizar dados do servidor"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${carregandoCargo ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Barra de Abas Operacionais: rolagem horizontal suave no celular, linha limpa no desktop */}
        <div className="overflow-x-auto -mx-1 px-1 pb-0.5">
          <div className="inline-flex min-w-full sm:min-w-0 rounded-xl border border-slate-200 bg-white p-1 gap-1">
            {(
              [
                {
                  id: 'nova',
                  label: `Nova Convocação${lote.length > 0 ? ` (${lote.length})` : ''}`,
                  shortLabel: `Convocar${lote.length > 0 ? ` (${lote.length})` : ''}`,
                  icon: UserPlus,
                  alerta: false,
                },
                {
                  id: 'pauta',
                  label: `Pauta do Dia${qtdAgendadosHoje > 0 ? ` (${qtdAgendadosHoje})` : ''}`,
                  shortLabel: `Pauta${qtdAgendadosHoje > 0 ? ` (${qtdAgendadosHoje})` : ''}`,
                  icon: CalendarCheck2,
                  alerta: false,
                },
                {
                  id: 'radar',
                  label: `Radar 10d & Validade${qtdPrazosVencidos > 0 ? ` (${qtdPrazosVencidos})` : ''}`,
                  shortLabel: `Radar${qtdPrazosVencidos > 0 ? ` (${qtdPrazosVencidos})` : ''}`,
                  icon: Hourglass,
                  alerta: qtdPrazosVencidos > 0,
                },
                {
                  id: 'historico',
                  label: `Histórico e AR (${qtdConvocadosAguardandoRetorno})`,
                  shortLabel: `Histórico (${qtdConvocadosAguardandoRetorno})`,
                  icon: History,
                  alerta: false,
                },
                {
                  id: 'desistentes',
                  label: `Desistentes & Decretos${qtdDesistentesSemLote > 0 ? ` (${qtdDesistentesSemLote})` : ''}`,
                  shortLabel: `Desistentes${qtdDesistentesSemLote > 0 ? ` (${qtdDesistentesSemLote})` : ''}`,
                  icon: UserMinus,
                  alerta: qtdDesistentesSemLote > 0,
                },
                {
                  id: 'processos',
                  label: `Processos / Pleitos (${opcoesProcessosPendentes.length})`,
                  shortLabel: `Pleitos (${opcoesProcessosPendentes.length})`,
                  icon: Building2,
                  alerta: false,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = abaAtiva === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAbaAtiva(tab.id)}
                  className={`min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-900 text-white shadow-xs'
                      : tab.alerta
                        ? 'text-red-700 hover:bg-red-50'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Faixa compacta de escopo estrito nas abas operacionais (Pauta / Radar / Histórico / Processos) */}
      {abaAtiva !== 'nova' && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="truncate">
              Escopo ativo:{' '}
              <strong className="text-slate-900">
                {escopoAbasApenasEdital && editalSelecionado
                  ? `Somente ${editalSelecionado}`
                  : bloquearPre2019
                    ? `Todos os editais ≥ ${anoCortePleito}`
                    : 'Todos os editais do banco'}
              </strong>
              {bloquearPre2019 ? ` · pré-${anoCortePleito} bloqueados` : ''}
            </span>
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 self-start sm:self-center shrink-0">
            <button
              type="button"
              onClick={() => setEscopoAbasApenasEdital(true)}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                escopoAbasApenasEdital
                  ? 'bg-white text-blue-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Só edital selecionado
            </button>
            <button
              type="button"
              onClick={() => setEscopoAbasApenasEdital(false)}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                !escopoAbasApenasEdital
                  ? 'bg-white text-blue-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos válidos (≥ {anoCortePleito})
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ABA 2: PAUTA DO DIA (BALCÃO DE ATENDIMENTO + ADMISSÃO / POSSE)      */}
      {/* =================================================================== */}
      {abaAtiva === 'pauta' && (
        <PautaDoDiaPanel
          candidatos={candidatosParaAbasOperacionais}
          solicitacoes={solicitacoes}
          onReload={carregarDados}
          onOpenDocsPmrc={setPmrcDraft}
          onLoteDesistenciaAtualizado={(lote) =>
            setLotesDesistencia((prev) => [lote, ...prev.filter((l) => l.id !== lote.id)])
          }
          onConvocarSubstituto={({
            editalCodigo,
            cargoNome,
            solicitacaoId,
            itemSolicitacaoId,
            desistenteOrigem,
          }) => {
            setEditalSelecionado(editalCodigo);
            setCargoSelecionado(cargoNome);
            if (solicitacaoId && itemSolicitacaoId) {
              setProcessoSelecionadoKey(`${solicitacaoId}::${itemSolicitacaoId}`);
            }
            if (desistenteOrigem) setDesistenteOrigemSubstituicao(desistenteOrigem);
            setAbaAtiva('nova');
          }}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* ABA 3: RADAR DO PRAZO DE 10 DIAS + VALIDADE DO EDITAL & ESTOQUE     */}
      {/* =================================================================== */}
      {abaAtiva === 'radar' && (
        <RadarPrazosValidadePanel
          candidatos={candidatosParaAbasOperacionais}
          cargos={cargos}
          solicitacoes={solicitacoes}
          editalSelecionado={editalSelecionado}
          editaisDisponiveis={editaisDisponiveis}
          onSelectEdital={(codigo) => setEditalSelecionado(codigo)}
          onParamsEditalAlterados={(codigo, novos) => {
            if (codigo === editalSelecionado) {
              setParamsEdital(novos);
            }
          }}
          onReload={carregarDados}
          onOpenDocsPmrc={setPmrcDraft}
          onIrParaCargo={(editalCodigo, cargoNome) => {
            setEditalSelecionado(editalCodigo);
            setCargoSelecionado(cargoNome);
            setAbaAtiva('nova');
          }}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* ABA 4: HISTÓRICO DE CONVOCADOS, RETORNO & CONTROLE DE AR            */}
      {/* =================================================================== */}
      {abaAtiva === 'historico' && (
        <HistoricoRetornoPanel
          candidatos={candidatosParaAbasOperacionais}
          solicitacoes={solicitacoes}
          onReload={carregarDados}
          onLoteDesistenciaAtualizado={(lote) =>
            setLotesDesistencia((prev) => [lote, ...prev.filter((l) => l.id !== lote.id)])
          }
          onConvocarSubstituto={({
            editalCodigo,
            cargoNome,
            solicitacaoId,
            itemSolicitacaoId,
            desistenteOrigem,
          }) => {
            setEditalSelecionado(editalCodigo);
            setCargoSelecionado(cargoNome);
            if (solicitacaoId && itemSolicitacaoId) {
              setProcessoSelecionadoKey(`${solicitacaoId}::${itemSolicitacaoId}`);
            }
            if (desistenteOrigem) setDesistenteOrigemSubstituicao(desistenteOrigem);
            setAbaAtiva('nova');
          }}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* ABA 5: DESISTENTES, LOTES DIÁRIOS POR EDITAL & TRAMITAÇÃO DECRETO   */}
      {/* =================================================================== */}
      {abaAtiva === 'desistentes' && (
        <DesistentesLotesPanel
          candidatos={candidatosParaAbasOperacionais}
          solicitacoes={solicitacoes}
          lotesDesistencia={lotesDesistencia}
          editalSelecionado={editalSelecionado}
          onLotesChange={setLotesDesistencia}
          onReload={carregarDados}
          onOpenDocsPmrc={setPmrcDraft}
          onConvocarSubstituto={({
            editalCodigo,
            cargoNome,
            solicitacaoId,
            itemSolicitacaoId,
            desistenteOrigem,
          }) => {
            setEditalSelecionado(editalCodigo);
            setCargoSelecionado(cargoNome);
            if (solicitacaoId && itemSolicitacaoId) {
              setProcessoSelecionadoKey(`${solicitacaoId}::${itemSolicitacaoId}`);
            }
            if (desistenteOrigem) setDesistenteOrigemSubstituicao(desistenteOrigem);
            setAbaAtiva('nova');
          }}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* ABA 6: PROCESSOS POR SECRETARIA & REMANESCENTES                     */}
      {/* =================================================================== */}
      {abaAtiva === 'processos' && (
        <ProcessosSecretariaPanel
          solicitacoes={solicitacoes}
          cargos={cargos}
          candidatos={candidatosParaAbasOperacionais}
          editalSelecionado={editalSelecionado}
          onReload={carregarDados}
          onAbrirProcessoParaConvocacao={({ solicitacaoId, itemSolicitacaoId }) => {
            handleVincularProcesso(`${solicitacaoId}::${itemSolicitacaoId}`);
            setAbaAtiva('nova');
          }}
          onProcessoCriado={(solCriada) => {
            void handleProcessoCriadoSugerirLote(solCriada);
          }}
          onAbrirCargosVagas={onAbrirCargosVagas}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* ABA 1: NOVA CONVOCAÇÃO (ROTINA PRÁTICA INTEGRADA)                   */}
      {/* =================================================================== */}
      {abaAtiva === 'nova' && (
        <>
          {desistenteOrigemSubstituicao && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-amber-950">
                <strong>Reposição de desistente ativa:</strong> ao efetivar o próximo convocado de{' '}
                <strong>{desistenteOrigemSubstituicao.cargoNome}</strong>, o sistema vinculará
                automaticamente o substituto à vaga de{' '}
                <strong>{desistenteOrigemSubstituicao.nome}</strong>.
              </div>
              <button
                type="button"
                onClick={() => setDesistenteOrigemSubstituicao(null)}
                className="text-xs font-medium text-amber-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                Desvincular
              </button>
            </div>
          )}
          {/* Painel Colapsável: Parâmetros Editáveis do Edital */}
          {configAberto && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Parâmetros Editáveis do Edital Selecionado
                  </h3>
                  <p className="text-xs text-slate-500">
                    Salvos automaticamente para{' '}
                    <span className="font-mono text-slate-700">
                      {editalSelecionado || 'este edital'}
                    </span>
                    . Alimentam o PDF de Publicidade, os Telegramas e o motor de alternância.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRestaurarRegraPadrao}
                  className="text-xs font-medium text-blue-900 hover:underline self-start sm:self-center whitespace-nowrap"
                >
                  Restaurar regra padrão (Cota 20% / PcD 5%)
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Título na Publicidade
                  </label>
                  <input
                    type="text"
                    value={paramsEdital.tituloPublicacao}
                    onChange={(e) =>
                      handleSalvarParamsEdital({ ...paramsEdital, tituloPublicacao: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nº do Edital no Texto
                  </label>
                  <input
                    type="text"
                    value={paramsEdital.numeroEditalCurto}
                    onChange={(e) =>
                      handleSalvarParamsEdital({ ...paramsEdital, numeroEditalCurto: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Decreto de Homologação
                  </label>
                  <input
                    type="text"
                    value={paramsEdital.decretoHomologacao}
                    onChange={(e) =>
                      handleSalvarParamsEdital({
                        ...paramsEdital,
                        decretoHomologacao: e.target.value,
                      })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Portaria (Prazo)
                  </label>
                  <input
                    type="text"
                    value={paramsEdital.portariaPrazo}
                    onChange={(e) =>
                      handleSalvarParamsEdital({ ...paramsEdital, portariaPrazo: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome do Prefeito (Assinatura)
                  </label>
                  <input
                    type="text"
                    value={paramsEdital.prefeitoNome}
                    onChange={(e) =>
                      handleSalvarParamsEdital({ ...paramsEdital, prefeitoNome: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Matrícula do Prefeito
                  </label>
                  <input
                    type="text"
                    value={paramsEdital.prefeitoMatricula}
                    onChange={(e) =>
                      handleSalvarParamsEdital({ ...paramsEdital, prefeitoMatricula: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Capítulo / Item Desclassificação
                  </label>
                  <input
                    type="text"
                    value={paramsEdital.capituloItemDesclassificacao}
                    onChange={(e) =>
                      handleSalvarParamsEdital({
                        ...paramsEdital,
                        capituloItemDesclassificacao: e.target.value,
                      })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp do RH (no Telegrama)
                  </label>
                  <input
                    type="text"
                    value={paramsEdital.telefoneWhatsappRh}
                    onChange={(e) =>
                      handleSalvarParamsEdital({
                        ...paramsEdital,
                        telefoneWhatsappRh: e.target.value,
                      })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Data de Homologação (Validade)
                  </label>
                  <input
                    type="date"
                    value={paramsEdital.dataHomologacaoIso || ''}
                    onChange={(e) =>
                      handleSalvarParamsEdital({
                        ...paramsEdital,
                        dataHomologacaoIso: e.target.value,
                      })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Validade Inicial (anos)
                  </label>
                  <select
                    value={paramsEdital.prazoValidadeAnos ?? 2}
                    onChange={(e) =>
                      handleSalvarParamsEdital({
                        ...paramsEdital,
                        prazoValidadeAnos: Number(e.target.value) === 1 ? 1 : 2,
                      })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={2}>2 anos (Concurso Público)</option>
                    <option value={1}>1 ano (Processo Seletivo)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Prazo Comparecimento (dias)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={paramsEdital.prazoComparecimentoDias ?? 10}
                    onChange={(e) =>
                      handleSalvarParamsEdital({
                        ...paramsEdital,
                        prazoComparecimentoDias: Math.max(1, Number(e.target.value) || 10),
                      })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(paramsEdital.prorrogado)}
                      onChange={(e) =>
                        handleSalvarParamsEdital({
                          ...paramsEdital,
                          prorrogado: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300"
                    />
                    Edital prorrogado (dobra prazo)
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-800">
                    Alternância Cota Racial (Padrão 20%: 3ª, 8ª, 13ª, 18ª...)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">1ª vaga Cota</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={paramsEdital.regraAlternancia.cotaInicio}
                        onChange={(e) =>
                          handleSalvarParamsEdital({
                            ...paramsEdital,
                            regraAlternancia: {
                              ...paramsEdital.regraAlternancia,
                              cotaInicio: Math.max(1, Number(e.target.value) || 3),
                            },
                          })
                        }
                        className="w-full min-h-[36px] px-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">A cada N vagas</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={paramsEdital.regraAlternancia.cotaPasso}
                        onChange={(e) =>
                          handleSalvarParamsEdital({
                            ...paramsEdital,
                            regraAlternancia: {
                              ...paramsEdital.regraAlternancia,
                              cotaPasso: Math.max(1, Number(e.target.value) || 5),
                            },
                          })
                        }
                        className="w-full min-h-[36px] px-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Lista fixa</label>
                      <input
                        type="text"
                        placeholder="Ex: 3, 8, 13"
                        value={paramsEdital.regraAlternancia.cotaPosicoesCustom || ''}
                        onChange={(e) =>
                          handleSalvarParamsEdital({
                            ...paramsEdital,
                            regraAlternancia: {
                              ...paramsEdital.regraAlternancia,
                              cotaPosicoesCustom: e.target.value,
                            },
                          })
                        }
                        className="w-full min-h-[36px] px-2.5 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-800">
                    Alternância PcD (Padrão 5%: 5ª, 21ª, 41ª, 61ª...)
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">1ª vaga PcD</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={paramsEdital.regraAlternancia.pcdPrimeira}
                        onChange={(e) =>
                          handleSalvarParamsEdital({
                            ...paramsEdital,
                            regraAlternancia: {
                              ...paramsEdital.regraAlternancia,
                              pcdPrimeira: Math.max(1, Number(e.target.value) || 5),
                            },
                          })
                        }
                        className="w-full min-h-[36px] px-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">2ª vaga PcD</label>
                      <input
                        type="number"
                        min={2}
                        max={200}
                        value={paramsEdital.regraAlternancia.pcdProximasInicio}
                        onChange={(e) =>
                          handleSalvarParamsEdital({
                            ...paramsEdital,
                            regraAlternancia: {
                              ...paramsEdital.regraAlternancia,
                              pcdProximasInicio: Math.max(2, Number(e.target.value) || 21),
                            },
                          })
                        }
                        className="w-full min-h-[36px] px-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Passo</label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={paramsEdital.regraAlternancia.pcdPasso}
                        onChange={(e) =>
                          handleSalvarParamsEdital({
                            ...paramsEdital,
                            regraAlternancia: {
                              ...paramsEdital.regraAlternancia,
                              pcdPasso: Math.max(1, Number(e.target.value) || 20),
                            },
                          })
                        }
                        className="w-full min-h-[36px] px-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Lista fixa</label>
                      <input
                        type="text"
                        placeholder="Ex: 5, 21"
                        value={paramsEdital.regraAlternancia.pcdPosicoesCustom || ''}
                        onChange={(e) =>
                          handleSalvarParamsEdital({
                            ...paramsEdital,
                            regraAlternancia: {
                              ...paramsEdital.regraAlternancia,
                              pcdPosicoesCustom: e.target.value,
                            },
                          })
                        }
                        className="w-full min-h-[36px] px-2.5 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {candidatos.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <p className="text-base font-bold text-slate-900">Nenhum candidato cadastrado ainda</p>
              <p className="text-sm text-slate-500 max-w-lg mx-auto">
                Importe o banco Access em <strong>Importar Planilhas</strong> ou cadastre candidatos
                em <strong>Concursos e Posse</strong> para iniciar a rotina de convocações.
              </p>
            </div>
          ) : (
            <>
              {(validadeEditalAtual.situacao === 'vencido' ||
                validadeEditalAtual.situacao === 'critico_30d') && (
                <div
                  className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                    validadeEditalAtual.situacao === 'vencido'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>{editalSelecionado}:</strong> {validadeEditalAtual.resumoTexto}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAbaAtiva('radar')}
                    className="font-semibold underline whitespace-nowrap self-start sm:self-center"
                  >
                    Abrir painel de validade
                  </button>
                </div>
              )}

              {/* WORKSPACE RESPONSIVO EM 2 COLUNAS NO DESKTOP (8 cols fluxo + 4 cols lote fixo) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* ========================================================= */}
                {/* COLUNA PRINCIPAL (ETAPAS 1, 2 E 3)                        */}
                {/* ========================================================= */}
                <div className="xl:col-span-8 min-w-0 space-y-5">
                  {/* ETAPA 1: EDITAL, CARGO E CONTEXTO OPCIONAL (PROCESSO + AGENDA) */}
                  <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        1. Escolha o Edital, o Cargo e o Processo
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums">
                        {cargoAtualInfo?.cargoMeta ? (
                          <>
                            <span>
                              Quadro:{' '}
                              <strong className="text-slate-900">
                                {cargoAtualInfo.cargoMeta.totalVagas}
                              </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Livres:{' '}
                              <strong
                                className={
                                  painelRemanescentes.vagasLivresQuadro === 0
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                                }
                              >
                                {painelRemanescentes.vagasLivresQuadro ?? '—'}
                              </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        ) : null}
                        <span>
                          Convocados:{' '}
                          <strong className="text-slate-900">
                            {cargoAtualInfo?.convocados ?? 0}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Disponíveis:{' '}
                          <strong className="text-blue-900">
                            {painelRemanescentes.candidatosRestantesTotal}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="conv-edital"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Edital / Concurso
                        </label>
                        <select
                          id="conv-edital"
                          value={editalSelecionado}
                          onChange={(e) => setEditalSelecionado(e.target.value)}
                          className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                        >
                          {editaisDisponiveis.map((ed) => (
                            <option key={ed.codigo} value={ed.codigo}>
                              {ed.codigo} ({ed.aguardando} aguardando / {ed.total} total)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="conv-cargo"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Cargo do Edital
                        </label>
                        <select
                          id="conv-cargo"
                          value={cargoSelecionado}
                          onChange={(e) => setCargoSelecionado(e.target.value)}
                          className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                        >
                          {cargosDoEdital.map((cg) => {
                            const saldo = cg.cargoMeta
                              ? Math.max(0, cg.cargoMeta.totalVagas - cg.cargoMeta.vagasOcupadas)
                              : null;
                            return (
                              <option key={cg.nome} value={cg.nome}>
                                {cg.nome} — {cg.aguardando} aguardando
                                {saldo !== null ? ` · Quadro ${saldo} livre(s)` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {/* Escolha direta do Processo / Pleito para montar o lote de convocados */}
                      <div className="md:col-span-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <label
                            htmlFor="conv-processo-principal"
                            className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                          >
                            <Building2 className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                            <span>Processo / Pleito para montar o lote</span>
                            <span className="font-normal text-slate-500">
                              ({opcoesProcessosPendentes.length} pendente
                              {opcoesProcessosPendentes.length === 1 ? '' : 's'})
                            </span>
                          </label>
                          {processoVinculadoAtual && (
                            <button
                              type="button"
                              onClick={() => setProcessoSelecionadoKey('')}
                              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:underline"
                            >
                              Desvincular processo
                            </button>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <select
                            id="conv-processo-principal"
                            value={processoSelecionadoKey}
                            onChange={(e) => handleVincularProcesso(e.target.value)}
                            className={`flex-1 min-w-0 min-h-[44px] sm:min-h-[40px] px-3 py-2 text-sm border rounded-lg transition-colors ${
                              processoVinculadoAtual
                                ? 'border-blue-300 bg-blue-50/40 text-blue-950 font-medium'
                                : 'border-slate-300 bg-white text-slate-900'
                            }`}
                          >
                            <option value="">
                              Sem processo vinculado (convocação avulsa pelo edital/cargo)
                            </option>
                            {(() => {
                              const edNorm = editalSelecionado.trim().toLowerCase();
                              const cgNorm = cargoSelecionado.trim().toLowerCase();
                              const doContexto = opcoesProcessosPendentes.filter(
                                (p) =>
                                  p.item.cargoNome.trim().toLowerCase() === cgNorm ||
                                  (p.edital && p.edital.trim().toLowerCase() === edNorm)
                              );
                              const outros = opcoesProcessosPendentes.filter(
                                (p) => !doContexto.includes(p)
                              );
                              const renderOption = (p: (typeof opcoesProcessosPendentes)[number]) => (
                                <option key={p.key} value={p.key}>
                                  {p.processo}
                                  {p.memorando ? ` (Memo ${p.memorando})` : ''} ·{' '}
                                  {p.solicitacao.secretaria} — {p.item.cargoNome} (faltam{' '}
                                  {p.remanescente} de {p.item.quantidadeSolicitada})
                                  {p.edital ? ` · ${p.edital}` : ''}
                                </option>
                              );
                              return (
                                <>
                                  {doContexto.length > 0 && (
                                    <optgroup label="Processos compatíveis com o edital / cargo atual">
                                      {doContexto.map(renderOption)}
                                    </optgroup>
                                  )}
                                  {outros.length > 0 && (
                                    <optgroup label="Outros processos pendentes">
                                      {outros.map(renderOption)}
                                    </optgroup>
                                  )}
                                </>
                              );
                            })()}
                          </select>

                          {processoVinculadoAtual && (
                            <button
                              type="button"
                              disabled={carregandoSugestaoIa}
                              onClick={() =>
                                void handleProcessoCriadoSugerirLote(
                                  processoVinculadoAtual.solicitacao
                                )
                              }
                              className="min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                              title="Montar sugestão automática de lote com todos os cargos e vagas remanescentes deste processo"
                            >
                              {carregandoSugestaoIa ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                              )}
                              <span>Montar lote do processo</span>
                            </button>
                          )}
                        </div>

                        {processoVinculadoAtual && (
                          <p className="text-[11px] text-blue-900 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                            <span>
                              <strong>{processoVinculadoAtual.solicitacao.secretaria}</strong> ·{' '}
                              {processoVinculadoAtual.processo}
                            </span>
                            {processoVinculadoAtual.memorando && (
                              <span>· Memo {processoVinculadoAtual.memorando}</span>
                            )}
                            <span>
                              · Restam{' '}
                              <strong>{painelRemanescentes.remProcesso ?? processoVinculadoAtual.remanescente}</strong>{' '}
                              vaga(s) neste item (
                              {processoVinculadoAtual.solicitacao.itens.length} cargo
                              {processoVinculadoAtual.solicitacao.itens.length === 1 ? '' : 's'} no
                              processo)
                            </span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Barra de Rigor do Pleito & Blindagem contra Concursos Antigos */}
                    <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={modoRigorPleito}
                              onChange={(e) => handleAlterarModoRigorPleito(e.target.checked)}
                              className="rounded border-slate-300"
                            />
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>Filtro rigoroso do pleito (só edital escolhido)</span>
                          </label>

                          <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={bloquearPre2019}
                              onChange={(e) => handleAlterarBloquearPre2019(e.target.checked)}
                              className="rounded border-slate-300"
                            />
                            <span>Bloquear anteriores a</span>
                            <input
                              type="number"
                              min={2000}
                              max={2035}
                              disabled={!bloquearPre2019}
                              value={anoCortePleito}
                              onChange={(e) => handleAlterarAnoCortePleito(Number(e.target.value))}
                              onClick={(e) => e.stopPropagation()}
                              className="w-16 px-1.5 py-0.5 text-xs font-bold text-slate-900 border border-slate-300 rounded bg-white disabled:opacity-50 tabular-nums"
                            />
                          </label>
                        </div>

                        {qtdEditaisOcultosAntigos > 0 && (
                          <span className="text-[11px] font-medium text-amber-800 tabular-nums">
                            {qtdEditaisOcultosAntigos} edital(is) &lt; {anoCortePleito} oculto(s)
                          </span>
                        )}
                      </div>

                      {candidatosIsoladosNoCargo.length > 0 && (
                        <div className="pt-2 border-t border-slate-200/80 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-amber-900">
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              {candidatosIsoladosNoCargo.length} registro(s) fora do pleito /
                              anteriores a {anoCortePleito} bloqueado(s) dos cálculos deste cargo.
                            </span>
                            <button
                              type="button"
                              onClick={() => setMostrarIsoladosCargo((v) => !v)}
                              className="text-[11px] font-semibold text-blue-900 hover:underline whitespace-nowrap"
                            >
                              {mostrarIsoladosCargo ? 'Ocultar detalhes' : 'Ver bloqueados'}
                            </button>
                          </div>

                          {mostrarIsoladosCargo && (
                            <div className="bg-white border border-amber-200 rounded-md divide-y divide-slate-100 max-h-40 overflow-y-auto">
                              {candidatosIsoladosNoCargo.map(({ candidato, motivo }) => (
                                <div
                                  key={candidato.id || candidato.cpf}
                                  className="px-3 py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]"
                                >
                                  <span className="font-semibold text-slate-900 truncate">
                                    {candidato.nome} ({candidato.cpfMascarado})
                                  </span>
                                  <span className="text-amber-800">{motivo}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Atalhos recolhíveis para Processo de Secretaria e Agenda Reutilizável */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() =>
                          setPainelContextoAberto((prev) =>
                            prev === 'processo' ? 'nenhum' : 'processo'
                          )
                        }
                        className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                          painelContextoAberto === 'processo' || processoVinculadoAtual
                            ? 'bg-blue-50/60 border-blue-200 text-blue-950'
                            : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <Building2 className="w-4 h-4 text-blue-900 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-slate-500">
                              Processo da Secretaria
                            </p>
                            <p className="text-xs font-semibold truncate tabular-nums">
                              {processoVinculadoAtual
                                ? `${processoVinculadoAtual.solicitacao.secretaria} · faltam ${painelRemanescentes.remProcesso ?? 0}`
                                : opcoesProcessosPendentes.length > 0
                                  ? `Avulso · ${opcoesProcessosPendentes.length} pendente(s)`
                                  : 'Convocação avulsa'}
                            </p>
                          </div>
                        </div>
                        {painelContextoAberto === 'processo' ? (
                          <ChevronUp className="w-4 h-4 shrink-0 text-slate-500" />
                        ) : (
                          <ChevronDown className="w-4 h-4 shrink-0 text-slate-500" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPainelContextoAberto((prev) =>
                            prev === 'agenda' ? 'nenhum' : 'agenda'
                          )
                        }
                        className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                          painelContextoAberto === 'agenda'
                            ? 'bg-blue-50/60 border-blue-200 text-blue-950'
                            : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100/70'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <CalendarClock className="w-4 h-4 text-blue-900 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-slate-500">
                              Agenda / Comparecimento
                            </p>
                            <p className="text-xs font-semibold truncate tabular-nums">
                              {formatarDataBR(dataComparecimentoIso)} · Próx.{' '}
                              <span className="font-mono text-blue-900">
                                {proximoHorarioLivreAtual}
                              </span>
                              {ocupadosNaDataAtual.length > 0
                                ? ` (${ocupadosNaDataAtual.length} ocupado(s))`
                                : ''}
                            </p>
                          </div>
                        </div>
                        {painelContextoAberto === 'agenda' ? (
                          <ChevronUp className="w-4 h-4 shrink-0 text-slate-500" />
                        ) : (
                          <ChevronDown className="w-4 h-4 shrink-0 text-slate-500" />
                        )}
                      </button>
                    </div>

                    {/* Gaveta expandida: Processo / Pleito da Secretaria */}
                    {painelContextoAberto === 'processo' && (
                      <div className="pt-3 border-t border-slate-200 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="conv-processo-sec"
                            className="text-xs font-bold text-slate-800"
                          >
                            Vincular processo para baixa automática de vagas
                          </label>
                          <button
                            type="button"
                            onClick={() => setAbaAtiva('processos')}
                            className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap"
                          >
                            + Gerenciar processos
                          </button>
                        </div>

                        {/* Localizador / Filtro Geral embutido para encontrar o processo rapidamente */}
                        <div className="rounded-lg border border-slate-200 bg-slate-50/75 p-2.5 space-y-2">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <div className="relative flex-1 min-w-0">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={buscaProcessoGeral}
                                onChange={(e) => setBuscaProcessoGeral(e.target.value)}
                                aria-label="Localizar processo por memorando, processo, edital, cargo ou secretaria"
                                placeholder={
                                  escopoBuscaProcesso === 'memorando'
                                    ? 'Filtrar por nº do memorando...'
                                    : escopoBuscaProcesso === 'processo'
                                      ? 'Filtrar por nº do processo / SEI...'
                                      : escopoBuscaProcesso === 'edital'
                                        ? 'Filtrar por edital...'
                                        : escopoBuscaProcesso === 'cargo'
                                          ? 'Filtrar por cargo...'
                                          : escopoBuscaProcesso === 'secretaria'
                                            ? 'Filtrar por secretaria...'
                                            : 'Localizar: Memorando, Processo / SEI, Edital, Cargo ou Secretaria...'
                                }
                                className="w-full min-h-[36px] pl-8 pr-7 py-1.5 text-xs sm:text-sm border border-slate-300 rounded-md bg-white text-slate-900"
                              />
                              {buscaProcessoGeral && (
                                <button
                                  type="button"
                                  onClick={() => setBuscaProcessoGeral('')}
                                  aria-label="Limpar busca de processo"
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <select
                              aria-label="Campo do localizador de processo"
                              value={escopoBuscaProcesso}
                              onChange={(e) =>
                                setEscopoBuscaProcesso(
                                  e.target.value as
                                    | 'todos'
                                    | 'memorando'
                                    | 'processo'
                                    | 'edital'
                                    | 'cargo'
                                    | 'secretaria'
                                )
                              }
                              className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800 shrink-0"
                            >
                              <option value="todos">Campo: Todos</option>
                              <option value="memorando">Memorando</option>
                              <option value="processo">Processo / SEI</option>
                              <option value="edital">Edital</option>
                              <option value="cargo">Cargo</option>
                              <option value="secretaria">Secretaria</option>
                            </select>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              aria-label="Filtrar seletor por secretaria"
                              value={filtroProcSecretaria}
                              onChange={(e) => setFiltroProcSecretaria(e.target.value)}
                              className="w-full min-h-[34px] px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                            >
                              <option value="">
                                Todas secretarias ({secretariasProcessosPendentes.length})
                              </option>
                              {secretariasProcessosPendentes.map((sec) => (
                                <option key={sec} value={sec}>
                                  {sec}
                                </option>
                              ))}
                            </select>

                            <select
                              aria-label="Filtrar seletor por edital"
                              value={filtroProcEdital}
                              onChange={(e) => setFiltroProcEdital(e.target.value)}
                              className="w-full min-h-[34px] px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                            >
                              <option value="">
                                Todos editais ({editaisProcessosPendentes.length})
                              </option>
                              {editaisProcessosPendentes.map((ed) => (
                                <option key={ed} value={ed}>
                                  {ed}
                                </option>
                              ))}
                              <option value="__SEM_EDITAL__">Sem edital informado</option>
                            </select>

                            <select
                              aria-label="Filtrar seletor por cargo"
                              value={filtroProcCargo}
                              onChange={(e) => setFiltroProcCargo(e.target.value)}
                              className="w-full min-h-[34px] px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                            >
                              <option value="">
                                Todos cargos ({cargosProcessosPendentes.length})
                              </option>
                              {cargosProcessosPendentes.map((cg) => (
                                <option key={cg} value={cg}>
                                  {cg}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
                            <span>
                              Mostrando{' '}
                              <strong className="text-slate-900">
                                {opcoesProcessosFiltradas.length}
                              </strong>{' '}
                              de{' '}
                              <strong className="text-slate-900">
                                {opcoesProcessosPendentes.length}
                              </strong>{' '}
                              item(ns) pendente(s)
                            </span>

                            <div className="flex flex-wrap items-center gap-2">
                              {cargoAtualTemProcessoPendente &&
                                filtroProcCargo.trim().toLowerCase() !==
                                  cargoSelecionado.trim().toLowerCase() && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const exato = cargosProcessosPendentes.find(
                                        (cg) =>
                                          cg.trim().toLowerCase() ===
                                          cargoSelecionado.trim().toLowerCase()
                                      );
                                      if (exato) setFiltroProcCargo(exato);
                                    }}
                                    className="font-semibold text-blue-900 hover:underline whitespace-nowrap"
                                  >
                                    Filtrar cargo atual
                                  </button>
                                )}

                              {temFiltroProcessoSelector &&
                                opcoesProcessosFiltradas.length === 1 &&
                                processoSelecionadoKey !== opcoesProcessosFiltradas[0].key && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleVincularProcesso(opcoesProcessosFiltradas[0].key)
                                    }
                                    className="px-2 py-0.5 text-[11px] font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded whitespace-nowrap"
                                  >
                                    Vincular resultado
                                  </button>
                                )}

                              {temFiltroProcessoSelector && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBuscaProcessoGeral('');
                                    setEscopoBuscaProcesso('todos');
                                    setFiltroProcSecretaria('');
                                    setFiltroProcEdital('');
                                    setFiltroProcCargo('');
                                  }}
                                  className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Limpar
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        <select
                          id="conv-processo-sec"
                          value={processoSelecionadoKey}
                          onChange={(e) => handleVincularProcesso(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                        >
                          <option value="">
                            {temFiltroProcessoSelector
                              ? `Convocação avulsa (${opcoesProcessosFiltradas.length} processo(s) no filtro)`
                              : 'Convocação avulsa (sem vínculo a processo de secretaria)'}
                          </option>
                          {processoVinculadoAtual &&
                            !opcoesProcessosFiltradas.some(
                              (p) => p.key === processoVinculadoAtual.key
                            ) && (
                              <option value={processoVinculadoAtual.key}>
                                [Vinculado] {processoVinculadoAtual.solicitacao.secretaria} ·{' '}
                                {processoVinculadoAtual.processo}
                                {processoVinculadoAtual.memorando
                                  ? ` · Memo ${processoVinculadoAtual.memorando}`
                                  : ''}
                                {processoVinculadoAtual.edital
                                  ? ` · ${processoVinculadoAtual.edital}`
                                  : ''}{' '}
                                — {processoVinculadoAtual.item.cargoNome} (faltam{' '}
                                {processoVinculadoAtual.remanescente} de{' '}
                                {processoVinculadoAtual.item.quantidadeSolicitada})
                              </option>
                            )}
                          {opcoesProcessosFiltradas.map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.solicitacao.secretaria} · {p.processo}
                              {p.memorando ? ` · Memo ${p.memorando}` : ''}
                              {p.edital ? ` · ${p.edital}` : ''} — {p.item.cargoNome} (faltam{' '}
                              {p.remanescente} de {p.item.quantidadeSolicitada})
                            </option>
                          ))}
                        </select>

                        {processoVinculadoAtual &&
                          (processoVinculadoAtual.memorando || processoVinculadoAtual.edital) && (
                            <p className="text-[11px] text-slate-600 tabular-nums">
                              {processoVinculadoAtual.memorando && (
                                <>
                                  Memorando:{' '}
                                  <strong className="font-mono text-slate-900">
                                    {processoVinculadoAtual.memorando}
                                  </strong>
                                </>
                              )}
                              {processoVinculadoAtual.memorando && processoVinculadoAtual.edital
                                ? ' · '
                                : ''}
                              {processoVinculadoAtual.edital && (
                                <>
                                  Edital:{' '}
                                  <strong className="text-slate-900">
                                    {processoVinculadoAtual.edital}
                                  </strong>
                                </>
                              )}
                            </p>
                          )}

                        <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 tabular-nums">
                          <div>
                            <p className="text-[11px] text-slate-500">Reman. Processo</p>
                            <p className="text-sm font-bold text-blue-900 mt-0.5">
                              {painelRemanescentes.remProcesso !== null
                                ? `${painelRemanescentes.remProcesso} vaga(s)`
                                : 'Avulso'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Vagas Livres (Quadro)</p>
                            <p
                              className={`text-sm font-bold mt-0.5 ${
                                painelRemanescentes.vagasLivresQuadro === 0
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {painelRemanescentes.vagasLivresQuadro !== null
                                ? `${painelRemanescentes.vagasLivresQuadro} livre(s)`
                                : 'Não cadastr.'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Cand. Disponíveis</p>
                            <p
                              className={`text-sm font-bold mt-0.5 ${
                                painelRemanescentes.candidatosRestantesTotal === 0
                                  ? 'text-red-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {painelRemanescentes.candidatosRestantesTotal} dispon.
                            </p>
                          </div>
                        </div>

                        {processoVinculadoAtual &&
                          painelRemanescentes.remProcesso !== null &&
                          painelRemanescentes.remProcesso > 0 &&
                          painelRemanescentes.candidatosRestantesTotal > 0 && (
                            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <span className="text-xs text-slate-600">
                                Preenchimento automático (Ampla/Cota/PcD + horários livres):
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleMontarLoteAutomatico(painelRemanescentes.remProcesso!)
                                }
                                className="min-h-[40px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
                              >
                                <ListPlus className="w-3.5 h-3.5" />
                                <span>
                                  Montar lote do processo ({painelRemanescentes.remProcesso} vaga
                                  {painelRemanescentes.remProcesso > 1 ? 's' : ''})
                                </span>
                              </button>
                            </div>
                          )}
                      </div>
                    )}

                    {/* Gaveta expandida: Agenda / Evento Reutilizável */}
                    {painelContextoAberto === 'agenda' && (
                      <div className="pt-3 border-t border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor="conv-agenda-select"
                            className="text-xs font-bold text-slate-800"
                          >
                            Reaproveitar evento salvo ou escolher data já utilizada
                          </label>
                          <span className="text-xs text-slate-500 tabular-nums">
                            Próximo horário livre:{' '}
                            <strong className="text-blue-900 font-mono">
                              {proximoHorarioLivreAtual}
                            </strong>
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            id="conv-agenda-select"
                            value={agendaSelecionadaId}
                            onChange={(e) => handleSelecionarAgendaSalva(e.target.value)}
                            className="flex-1 min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                          >
                            <option value="">Definir nova data ou escolher evento salvo...</option>
                            {agendasSalvas.length > 0 && (
                              <optgroup label="Eventos salvos para reaproveitamento">
                                {agendasSalvas.map((ag) => {
                                  const qtdOc = (
                                    ocupacaoPorData.get(ag.dataComparecimentoIso) ?? []
                                  ).length;
                                  return (
                                    <option key={ag.id} value={ag.id}>
                                      {ag.titulo} · {formatarDataBR(ag.dataComparecimentoIso)} (
                                      {qtdOc} agendado(s))
                                    </option>
                                  );
                                })}
                              </optgroup>
                            )}
                            {datasExistentesNoBanco.length > 0 && (
                              <optgroup label="Datas já utilizadas em convocações anteriores">
                                {datasExistentesNoBanco.map(([dataIso, slots]) => (
                                  <option key={dataIso} value={`banco::${dataIso}`}>
                                    {formatarDataBR(dataIso)} — {slots.length} já agendado(s)
                                    (último {slots[slots.length - 1]?.horaHHMM})
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>

                          {agendaSelecionadaId && !agendaSelecionadaId.startsWith('banco::') && (
                            <button
                              type="button"
                              onClick={handleRemoverAgendaAtual}
                              aria-label="Remover evento salvo"
                              className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center text-slate-400 hover:text-red-700 border border-slate-300 rounded-lg"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Dia de Comparecimento
                            </label>
                            <input
                              type="date"
                              value={dataComparecimentoIso}
                              onChange={(e) => setDataComparecimentoIso(e.target.value)}
                              className="w-full min-h-[40px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Hora Base
                            </label>
                            <input
                              type="time"
                              value={horaInicial}
                              onChange={(e) => setHoraInicial(e.target.value)}
                              className="w-full min-h-[40px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Intervalo (min)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={120}
                              value={intervaloMinutos}
                              onChange={(e) =>
                                setIntervaloMinutos(Math.max(1, Number(e.target.value) || 10))
                              }
                              className="w-full min-h-[40px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <input
                            type="text"
                            value={tituloNovaAgenda}
                            onChange={(e) => setTituloNovaAgenda(e.target.value)}
                            placeholder={`Salvar ${formatarDataBR(dataComparecimentoIso)} como evento reutilizável...`}
                            className="flex-1 min-h-[40px] px-3 text-xs border border-slate-300 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={handleSalvarAgendaAtual}
                            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            <span>Salvar evento</span>
                          </button>
                        </div>

                        {ocupadosNaDataAtual.length > 0 && (
                          <p className="text-xs text-slate-600 tabular-nums flex items-start gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span>
                              Já ocupados em{' '}
                              <strong>{formatarDataBR(dataComparecimentoIso)}</strong>:{' '}
                              <span className="font-mono text-slate-800">
                                {ocupadosNaDataAtual
                                  .slice(0, 8)
                                  .map((s) => `${s.horaHHMM} (${s.candidatoNome.split(' ')[0]})`)
                                  .join(', ')}
                                {ocupadosNaDataAtual.length > 8
                                  ? ` +${ocupadosNaDataAtual.length - 8}`
                                  : ''}
                              </span>
                            </span>
                          </p>
                        )}
                      </div>
                    )}
                  </section>

                  {/* ETAPA 2: ORDEM LEGAL & MAPA DE OCUPAÇÃO DAS VAGAS */}
                  {analiseCargo && (
                    <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
                      {/* Cabeçalho da decisão legal + Ação principal única destacada */}
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs font-medium text-slate-500 tabular-nums">
                            2. Ordem legal do cargo · Próxima vaga:{' '}
                            <strong className="text-slate-900">
                              {analiseCargo.proximaVagaNumero}ª vaga
                            </strong>
                            {analiseCargo.ehReposicaoReservada
                              ? ' · Reposição de vaga reservada'
                              : ''}
                            {analiseCargo.noLoteAtualMesmoCargo > 0
                              ? ` · ${analiseCargo.noLoteAtualMesmoCargo} na fila deste lote`
                              : ''}
                          </p>
                          <h3 className="text-base sm:text-lg font-bold text-slate-900">
                            Lista da vez:{' '}
                            <span className="text-blue-900">
                              {LABEL_LISTA_CONVOCACAO[analiseCargo.listaEfetiva]}
                            </span>
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                            {analiseCargo.motivoDeterministico}
                          </p>
                        </div>

                        {/* Hierarquia clara: 1 ação primária forte + ações secundárias compactas */}
                        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2 shrink-0">
                          {analiseCargo.proximoRecomendado && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAdicionarAoLote(
                                  analiseCargo.proximoRecomendado!,
                                  analiseCargo.listaEfetiva
                                )
                              }
                              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <UserPlus className="w-4 h-4" />
                              <span>Adicionar próximo ({proximoHorarioLivreAtual})</span>
                            </button>
                          )}

                          <div className="flex items-center gap-2">
                            {analiseCargo.proximoRecomendado && (
                              <div className="flex-1 sm:flex-none inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                                <input
                                  type="number"
                                  min={1}
                                  max={50}
                                  aria-label="Quantidade para lote automático"
                                  value={qtdLoteAuto}
                                  onChange={(e) =>
                                    setQtdLoteAuto(
                                      Math.max(1, Math.min(50, Number(e.target.value) || 1))
                                    )
                                  }
                                  className="w-12 min-h-[40px] sm:min-h-[36px] px-1.5 text-xs sm:text-sm text-center font-semibold text-slate-900 border-r border-slate-200 tabular-nums focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleMontarLoteAutomatico(qtdLoteAuto)}
                                  className="flex-1 sm:flex-none min-h-[40px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
                                >
                                  <ListPlus className="w-3.5 h-3.5 text-blue-900" />
                                  <span>Montar lote</span>
                                </button>
                              </div>
                            )}

                            <button
                              type="button"
                              disabled={consultandoIa}
                              onClick={() => void handleConsultarIA()}
                              className="min-h-[40px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                            >
                              {consultandoIa ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Bot className="w-3.5 h-3.5 text-blue-900" />
                              )}
                              <span>{consultandoIa ? 'Analisando...' : 'Validar IA'}</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Próximo recomendado + Saldo das 3 listas */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3.5 border-t border-slate-200">
                        <div className="md:col-span-5 flex items-center gap-3 min-w-0">
                          {analiseCargo.proximoRecomendado ? (
                            <>
                              <CandidatePhotoAvatar
                                candidato={analiseCargo.proximoRecomendado}
                                size="md"
                                onOpenViewer={() =>
                                  setCandFotoViewer(analiseCargo.proximoRecomendado)
                                }
                              />
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-[11px] font-medium text-slate-500">
                                  Próximo da fila ({analiseCargo.proximaVagaNumero}ª vaga)
                                </p>
                                <p className="text-sm font-bold text-slate-900 truncate">
                                  {analiseCargo.proximoRecomendado.nome}
                                </p>
                                <p className="text-xs text-slate-600 tabular-nums truncate">
                                  {analiseCargo.listaEfetiva === 'cota_racial'
                                    ? `${analiseCargo.proximoRecomendado.posicaoCotaRacial}º Cota`
                                    : analiseCargo.listaEfetiva === 'pcd'
                                      ? `${analiseCargo.proximoRecomendado.posicaoPcd}º PcD`
                                      : `${analiseCargo.proximoRecomendado.posicaoAmpla ?? '-'}º A.C.`}
                                  {' · '}CPF {analiseCargo.proximoRecomendado.cpfMascarado}
                                </p>
                              </div>
                            </>
                          ) : (
                            <p className="text-xs sm:text-sm text-amber-800">
                              Não há candidatos remanescentes aguardando convocação neste cargo.
                            </p>
                          )}
                        </div>

                        <div className="md:col-span-7 grid grid-cols-3 gap-3 tabular-nums pt-2 md:pt-0 border-t md:border-t-0 md:border-l border-slate-200 md:pl-4">
                          <div>
                            <p className="text-[11px] text-slate-500">Ampla (A.C.)</p>
                            <p className="text-sm font-bold text-slate-900 mt-0.5">
                              {analiseCargo.disponiveisAmpla.length} disp.
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {analiseCargo.chamadosAmpla} ocup. ·{' '}
                              {analiseCargo.desistentesOuAusentesAmpla} aus.
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Cota (20%)</p>
                            <p className="text-sm font-bold text-slate-900 mt-0.5">
                              {analiseCargo.disponiveisCota.length} disp.
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {analiseCargo.chamadosCota} ocup. ·{' '}
                              {analiseCargo.desistentesOuAusentesCota} aus.
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">PcD (5%)</p>
                            <p className="text-sm font-bold text-slate-900 mt-0.5">
                              {analiseCargo.disponiveisPcd.length} disp.
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {analiseCargo.chamadosPcd} ocup. ·{' '}
                              {analiseCargo.desistentesOuAusentesPcd} aus.
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Carrossel interativo do Mapa de Ocupação das Vagas */}
                      <VacancySequenceCarousel
                        slots={analiseCargo.mapaProximasVagas}
                        regraTexto={analiseCargo.regraTexto}
                        proximaVagaNumero={analiseCargo.proximaVagaNumero}
                        idsNoLote={idsNoLote}
                        onAdicionarAoLote={handleAdicionarAoLote}
                        onAbrirFoto={setCandFotoViewer}
                        onSalvarEdicaoCandidato={handleSalvarEdicaoCardVaga}
                      />

                      {erroIa && (
                        <div className="bg-red-50 border border-red-200 rounded-lg p-3.5 text-xs text-red-900 flex items-start gap-2.5">
                          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                          <span>{erroIa}</span>
                        </div>
                      )}

                      {parecerIa && (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold text-blue-900 inline-flex items-center gap-1.5">
                              <Bot className="w-4 h-4" />
                              Parecer da IA: {parecerIa.tituloDecisao}
                            </p>
                            <span className="text-xs font-semibold text-slate-700">
                              Lista sugerida: {LABEL_LISTA_CONVOCACAO[parecerIa.listaRecomendada]}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                            {parecerIa.parecerTecnico}
                          </p>
                          {parecerIa.alertaRisco && (
                            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 flex items-start gap-2">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                              <span>{parecerIa.alertaRisco}</span>
                            </p>
                          )}
                        </div>
                      )}
                    </section>
                  )}

                  {/* ETAPA 3: FILA DE CANDIDATOS DO CARGO (CARDS NO CELULAR / TABELA NO DESKTOP) */}
                  <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            3. Candidatos — {cargoSelecionado || 'Selecione um cargo'}
                          </h3>
                          <p className="text-xs text-slate-500 tabular-nums">
                            Exibindo{' '}
                            {limiteExibicaoLista === 0
                              ? candidatosFiltrados.length
                              : Math.min(candidatosFiltrados.length, limiteExibicaoLista)}{' '}
                            de {candidatosFiltrados.length} candidato(s) filtrado(s)
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <label
                            htmlFor="convocacoes-limite-exibicao"
                            className="text-xs font-medium text-slate-600 whitespace-nowrap"
                          >
                            Exibir na lista:
                          </label>
                          <select
                            id="convocacoes-limite-exibicao"
                            value={limiteExibicaoLista}
                            onChange={(e) => handleAlterarLimiteExibicao(Number(e.target.value))}
                            className="min-h-[38px] sm:min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg sm:rounded-md focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 tabular-nums"
                          >
                            <option value={10}>10</option>
                            <option value={25}>25</option>
                            <option value={50}>50</option>
                            <option value={80}>80</option>
                            <option value={100}>100</option>
                            <option value={200}>200</option>
                            <option value={0}>Todos ({candidatosFiltrados.length})</option>
                          </select>
                        </div>
                      </div>

                      {/* Busca + Filtros segmentados responsivos */}
                      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="conv-busca"
                            type="text"
                            value={buscaCandidato}
                            onChange={(e) => setBuscaCandidato(e.target.value)}
                            placeholder="Buscar por nome, CPF, inscrição ou posição..."
                            className="w-full min-h-[42px] sm:min-h-[38px] pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                            {(
                              [
                                { id: 'aguardando', label: 'Aguardando' },
                                { id: 'todos', label: 'Todos' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setFiltroSituacao(opt.id)}
                                className={`min-h-[36px] sm:min-h-[32px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                                  filtroSituacao === opt.id
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 overflow-x-auto max-w-full">
                            {(
                              [
                                { id: 'todas', label: 'Todas' },
                                { id: 'ampla', label: 'A.C.' },
                                { id: 'cota_racial', label: 'Cota' },
                                { id: 'pcd', label: 'PcD' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setFiltroLista(opt.id)}
                                className={`min-h-[36px] sm:min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                                  filtroLista === opt.id
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <PastaFotosBar compact />
                    </div>

                    {/* Visualização em CARDS no celular (< md) — zero rolagem lateral */}
                    <div className="md:hidden divide-y divide-slate-200">
                      {candidatosFiltrados.length === 0 ? (
                        <div className="py-8 px-4 text-center text-sm text-slate-500">
                          Nenhum candidato encontrado com os filtros aplicados.
                        </div>
                      ) : (
                        (limiteExibicaoLista === 0
                          ? candidatosFiltrados
                          : candidatosFiltrados.slice(0, limiteExibicaoLista)
                        ).map((cand) => {
                          const jaNoLote = Boolean(cand.id && idsNoLote.has(cand.id));
                          const ehRecomendado = analiseCargo?.proximoRecomendado?.id === cand.id;
                          return (
                            <div
                              key={cand.id || cand.cpf}
                              className={`p-4 space-y-3 ${ehRecomendado ? 'bg-blue-50/40' : ''}`}
                            >
                              <div className="flex items-start gap-3">
                                <CandidatePhotoAvatar
                                  candidato={cand}
                                  size="md"
                                  onOpenViewer={() => setCandFotoViewer(cand)}
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                                    {cand.nome}
                                  </p>
                                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                                    {cand.posicaoAmpla ? `A.C. ${cand.posicaoAmpla}º` : 'A.C. —'}
                                    {cand.posicaoCotaRacial
                                      ? ` · Cota ${cand.posicaoCotaRacial}º`
                                      : ''}
                                    {cand.posicaoPcd ? ` · PcD ${cand.posicaoPcd}º` : ''}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                    <span
                                      className={`font-semibold ${
                                        cand.status === 'nao_compareceu' ||
                                        cand.status === 'desistente'
                                          ? 'text-red-700'
                                          : cand.convocado
                                            ? 'text-blue-900'
                                            : 'text-slate-700'
                                      }`}
                                    >
                                      {STATUS_LABELS[cand.status] || cand.status}
                                    </span>
                                    {ehRecomendado && (
                                      <span className="text-blue-900 font-semibold">
                                        · Próximo da vez
                                      </span>
                                    )}
                                    {cand.telefone && (
                                      <span className="text-slate-500 tabular-nums">
                                        · {cand.telefone}
                                      </span>
                                    )}
                                  </div>
                                  {cand.eventoComparecimento && (
                                    <p className="text-[11px] text-slate-500">
                                      {cand.eventoComparecimento}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center justify-end">
                                {jaNoLote ? (
                                  <button
                                    type="button"
                                    onClick={() => cand.id && handleRemoverDoLote(cand.id)}
                                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                                  >
                                    <Check className="w-4 h-4" />
                                    No lote (toque para remover)
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAdicionarAoLote(
                                        cand,
                                        filtroLista !== 'todas'
                                          ? filtroLista
                                          : ehRecomendado
                                            ? analiseCargo?.listaEfetiva
                                            : undefined
                                      )
                                    }
                                    className={`w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
                                      ehRecomendado
                                        ? 'text-white bg-blue-900 hover:bg-blue-800'
                                        : 'text-blue-900 bg-white border border-slate-300 hover:bg-blue-50'
                                    }`}
                                  >
                                    <Plus className="w-4 h-4" />
                                    {cand.convocado ? 'Reconvocar candidato' : 'Adicionar ao lote'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Visualização em TABELA no desktop (md+) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                            <th className="py-2.5 px-3 text-right">A.C.</th>
                            <th className="py-2.5 px-2.5 text-right">Cota</th>
                            <th className="py-2.5 px-2.5 text-right">PcD</th>
                            <th className="py-2.5 px-3">Candidato</th>
                            <th className="py-2.5 px-3">Contato</th>
                            <th className="py-2.5 px-3">Situação / Evento</th>
                            <th className="py-2.5 px-3 text-right">Ação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {candidatosFiltrados.length === 0 ? (
                            <tr>
                              <td
                                colSpan={7}
                                className="py-8 px-4 text-center text-sm text-slate-500"
                              >
                                Nenhum candidato encontrado com os filtros aplicados.
                              </td>
                            </tr>
                          ) : (
                            (limiteExibicaoLista === 0
                              ? candidatosFiltrados
                              : candidatosFiltrados.slice(0, limiteExibicaoLista)
                            ).map((cand) => {
                              const jaNoLote = Boolean(cand.id && idsNoLote.has(cand.id));
                              const ehRecomendado =
                                analiseCargo?.proximoRecomendado?.id === cand.id;
                              return (
                                <tr
                                  key={cand.id || cand.cpf}
                                  className={`hover:bg-slate-50/80 ${
                                    ehRecomendado ? 'bg-blue-50/40' : ''
                                  }`}
                                >
                                  <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-800">
                                    {cand.posicaoAmpla ?? '-'}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right font-mono text-xs tabular-nums text-slate-800">
                                    {cand.posicaoCotaRacial ?? '-'}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right font-mono text-xs tabular-nums text-slate-800">
                                    {cand.posicaoPcd ?? '-'}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex items-center gap-2.5">
                                      <CandidatePhotoAvatar
                                        candidato={cand}
                                        size="sm"
                                        onOpenViewer={() => setCandFotoViewer(cand)}
                                      />
                                      <div className="min-w-0">
                                        <p className="font-semibold text-slate-900 text-xs sm:text-sm leading-snug">
                                          {cand.nome}
                                        </p>
                                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                                          {cand.cpfMascarado}
                                          {ehRecomendado ? ' · Próximo recomendado' : ''}
                                        </p>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-xs text-slate-600">
                                    <p className="tabular-nums">
                                      {cand.telefone || 'Sem telefone'}
                                    </p>
                                    <p className="text-slate-400 truncate max-w-[160px]">
                                      {cand.email || 'Sem e-mail'}
                                    </p>
                                  </td>
                                  <td className="py-2.5 px-3 text-xs">
                                    <p
                                      className={`font-medium ${
                                        cand.status === 'nao_compareceu' ||
                                        cand.status === 'desistente'
                                          ? 'text-red-700'
                                          : cand.convocado
                                            ? 'text-blue-900'
                                            : 'text-slate-700'
                                      }`}
                                    >
                                      {STATUS_LABELS[cand.status] || cand.status}
                                    </p>
                                    {cand.eventoComparecimento && (
                                      <p className="text-[11px] text-slate-500 truncate max-w-[160px]">
                                        {cand.eventoComparecimento}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    {jaNoLote ? (
                                      <button
                                        type="button"
                                        onClick={() => cand.id && handleRemoverDoLote(cand.id)}
                                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md whitespace-nowrap"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        No lote
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdicionarAoLote(
                                            cand,
                                            filtroLista !== 'todas'
                                              ? filtroLista
                                              : ehRecomendado
                                                ? analiseCargo?.listaEfetiva
                                                : undefined
                                          )
                                        }
                                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-blue-900 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded-md whitespace-nowrap"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                        {cand.convocado ? 'Reconvocar' : 'Adicionar'}
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                {/* ========================================================= */}
                {/* COLUNA LATERAL FIXA NO DESKTOP: LOTE & EMISSÃO COMPLETA   */}
                {/* ========================================================= */}
                <aside
                  ref={loteSectionRef}
                  className="xl:col-span-4 xl:sticky xl:top-20 xl:self-start space-y-4 min-w-0 scroll-mt-24"
                >
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col xl:max-h-[calc(100vh-6rem)]">
                    {/* Cabeçalho do Lote (sempre visível abaixo da barra superior) */}
                    <div className="p-4 border-b border-slate-200 bg-white space-y-2.5 shrink-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900">
                            4. Lote &amp; Emissão ({lote.length})
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                            Edital: <strong className="text-slate-800">{editalSelecionado || '—'}</strong>
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            Comparec. {formatarDataBR(dataComparecimentoIso)} · Próx.{' '}
                            <strong className="font-mono text-slate-800">
                              {proximoHorarioLivreAtual}
                            </strong>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setGradeLoteAberta((v) => !v)}
                          className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-blue-900" />
                          <span>Datas / Padrões</span>
                          {gradeLoteAberta ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* Gestão de Lotes por Edital: Seleção (Salvos + Efetivados no Banco), Salvar, Novo, Excluir e Publicidade */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="Lotes deste edital (salvos e efetivados)"
                            value={
                              lotesSalvosDoEdital.some((l) => l.id === loteAtivoId)
                                ? `salvo::${loteAtivoId}`
                                : loteBancoAtivoId || ''
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) {
                                handleNovoLote(true);
                                return;
                              }
                              if (val.startsWith('salvo::')) {
                                void handleSelecionarLoteSalvo(val.slice('salvo::'.length));
                              } else {
                                handleSelecionarLoteBanco(val);
                              }
                            }}
                            className="flex-1 min-w-0 min-h-[34px] px-2 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                          >
                            <option value="">
                              {lotesSalvosDoEdital.length + lotesBancoDoEdital.length > 0
                                ? `Lote atual (novo rascunho) — ${lotesSalvosDoEdital.length} salvo(s) · ${lotesBancoDoEdital.length} efetivado(s)`
                                : 'Lote atual (novo rascunho neste edital)'}
                            </option>
                            {lotesSalvosDoEdital.length > 0 && (
                              <optgroup label="Lotes salvos / rascunhos deste edital">
                                {lotesSalvosDoEdital.map((ls) => (
                                  <option key={ls.id} value={`salvo::${ls.id}`}>
                                    [{ls.status === 'efetivado' ? 'Efetivado' : 'Rascunho'}]{' '}
                                    {formatarDataBR(ls.dataComparecimentoIso)} — {ls.titulo} (
                                    {ls.itens.length})
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {lotesBancoDoEdital.length > 0 && (
                              <optgroup label="Convocações efetivadas no banco (histórico)">
                                {lotesBancoDoEdital.map((lb) => (
                                  <option key={lb.id} value={lb.id}>
                                    [Banco] {lb.dataLabel} — {lb.titulo} ({lb.candidatoIds.length})
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </div>

                        <input
                          type="text"
                          value={tituloLoteAtivo}
                          onChange={(e) => {
                            setTituloLoteAtivo(e.target.value);
                            setLoteAlteracoesPendentes(true);
                          }}
                          placeholder={`Nome do lote (ex: Convocação ${formatarDataBR(dataComparecimentoIso)})`}
                          className="w-full min-h-[32px] px-2.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                        />

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={lote.length === 0}
                            onClick={() => handleSalvarAlteracoesLote()}
                            className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap disabled:opacity-45 ${
                              loteAlteracoesPendentes && lote.length > 0
                                ? 'bg-blue-900 text-white border-blue-900 hover:bg-blue-800'
                                : 'bg-white text-blue-900 border-blue-200 hover:bg-blue-50'
                            }`}
                          >
                            <Save className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {loteAlteracoesPendentes ? 'Salvar alterações*' : 'Salvar alterações'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleNovoLote()}
                            className="min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                          >
                            <FolderPlus className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                            <span className="truncate">Novo lote</span>
                          </button>

                          {(lotesSalvosDoEdital.some((l) => l.id === loteAtivoId) ||
                            lote.length > 0) &&
                            (confirmandoExclusaoLote ? (
                              <div className="col-span-2 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-red-200 bg-red-50 text-[11px]">
                                <span className="font-semibold text-red-800 truncate">
                                  {lotesSalvosDoEdital.some((l) => l.id === loteAtivoId)
                                    ? 'Excluir este lote salvo?'
                                    : 'Descartar este rascunho?'}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={handleExcluirLoteOuRascunho}
                                    className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold hover:bg-red-700"
                                  >
                                    Sim, excluir
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmandoExclusaoLote(false)}
                                    className="px-2 py-0.5 rounded bg-white text-slate-700 border border-slate-300 hover:bg-slate-100"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmandoExclusaoLote(true)}
                                className="col-span-2 min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50/70 border border-red-200 hover:bg-red-100 rounded-md transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {lotesSalvosDoEdital.some((l) => l.id === loteAtivoId)
                                    ? 'Excluir lote salvo'
                                    : 'Excluir rascunho atual'}
                                </span>
                              </button>
                            ))}

                          <button
                            type="button"
                            onClick={handleAbrirEditorTextoPublicidade}
                            className="col-span-2 min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium text-indigo-950 bg-indigo-50/80 border border-indigo-200 hover:bg-indigo-100 rounded-md transition-colors"
                          >
                            <FileEdit className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                            <span className="truncate">
                              Alterar texto de publicidade deste edital
                              {paramsEdital.textoPublicidadeOficial?.trim() ? ' (Personalizado)' : ''}
                            </span>
                          </button>

                          {outrosLotesDoMesmoEdital.length > 0 && (
                            <button
                              type="button"
                              onClick={handleAbrirModalMesclarLotes}
                              className="col-span-2 min-h-[34px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-amber-950 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-md transition-colors"
                            >
                              <GitMerge className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              <span className="truncate">
                                Unir com outro lote do mesmo edital
                                {qtdLotesMesmoDiaEdital > 0
                                  ? ` (${qtdLotesMesmoDiaEdital} no mesmo dia!)`
                                  : ` (${outrosLotesDoMesmoEdital.length})`}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Ação principal única + ações secundárias organizadas */}
                      {lote.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <button
                            type="button"
                            disabled={efetivandoLote}
                            onClick={() => void handleEfetivarLote()}
                            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                          >
                            {efetivandoLote ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4" />
                            )}
                            <span>
                              {efetivandoLote ? 'Efetivando...' : 'Efetivar Lote no SGRH'}
                            </span>
                          </button>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={gerandoPdfPublicidade}
                              onClick={() => {
                                if (onAbrirCentralDocumentos) {
                                  handleSalvarAlteracoesLote(undefined, true);
                                  onAbrirCentralDocumentos({
                                    aba: 'estudio',
                                    categoria: 'convocacao_memorandos',
                                    formId: 'publicidade_convocacao_lote',
                                    loteCandidatoIds: lote
                                      .map((i) => i.candidato.id || '')
                                      .filter(Boolean),
                                    dataComparecimentoIso,
                                    editalCodigo: editalSelecionado || undefined,
                                    seiNup: seiPadrao || lote[0]?.seiNup || undefined,
                                    secretaria:
                                      secretariaPadrao || lote[0]?.secretariaDestino || undefined,
                                    numeroDocumento: numeroPublicacao || undefined,
                                    origemLabel: `Publicidade de Convocação — ${
                                      tituloLoteAtivo.trim() ||
                                      `Lote ${formatarDataBR(dataComparecimentoIso)}`
                                    }`,
                                    nonce: Date.now(),
                                  });
                                } else {
                                  void handleBaixarPdfPublicidade();
                                }
                              }}
                              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
                            >
                              {gerandoPdfPublicidade ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                              )}
                              <span className="truncate">PDF Publicidade</span>
                            </button>

                            <button
                              type="button"
                              disabled={gerandoPdfTelegrama}
                              onClick={() => void handleBaixarTelegramas(lote)}
                              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
                            >
                              {gerandoPdfTelegrama ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <FileDown className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                              )}
                              <span className="truncate">Telegramas PDF</span>
                            </button>

                            <button
                              type="button"
                              disabled={preparandoPmrc}
                              onClick={() => void handleIntegrarPublicidadeDocsPmrc(false)}
                              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 rounded-lg whitespace-nowrap"
                            >
                              {preparandoPmrc ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="truncate">Docs PMRC</span>
                            </button>

                            <button
                              type="button"
                              disabled={preparandoPmrc}
                              onClick={() => void handleIntegrarPublicidadeDocsPmrc(true)}
                              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
                            >
                              <FileJson className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                              <span className="truncate">.pmrc.json</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Corpo rolável interno no centro vertical (nunca esconde o cabeçalho do card) */}
                    <div className="flex-1 min-h-0 overflow-y-auto">
                    {/* Barra recolhível de Datas, Horários e Padrões do Lote com Combo Boxes */}
                    {(gradeLoteAberta || lote.length === 0) && (
                      <div className="p-4 bg-slate-50/70 border-b border-slate-200 space-y-3">
                        <div className="grid grid-cols-2 gap-2.5">
                          {/* Atalho rápido em 1 clique para Prazo ou Agenda Salva */}
                          <div className="col-span-2">
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Atalho de Prazo / Agenda (1 clique)
                            </label>
                            <select
                              value=""
                              onChange={(e) => {
                                const val = e.target.value;
                                if (!val) return;
                                if (val.startsWith('dias:')) {
                                  const dias = Number(val.slice(5)) || 6;
                                  setDataComparecimentoIso(somarDiasISO(dataPublicacaoIso, dias));
                                  return;
                                }
                                if (val.startsWith('agenda:')) {
                                  handleSelecionarAgendaSalva(val.slice(7));
                                  return;
                                }
                                if (val.startsWith('banco:')) {
                                  handleSelecionarAgendaSalva(`banco::${val.slice(6)}`);
                                }
                              }}
                              className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
                            >
                              <option value="">Selecionar prazo ou agenda pronta...</option>
                              <optgroup label="Prazos a partir da Data de Publicação">
                                <option value="dias:3">+3 dias ({formatarDataBR(somarDiasISO(dataPublicacaoIso, 3))})</option>
                                <option value="dias:5">+5 dias ({formatarDataBR(somarDiasISO(dataPublicacaoIso, 5))})</option>
                                <option value="dias:6">+6 dias — Padrão ({formatarDataBR(somarDiasISO(dataPublicacaoIso, 6))})</option>
                                <option value="dias:7">+7 dias ({formatarDataBR(somarDiasISO(dataPublicacaoIso, 7))})</option>
                                <option value="dias:10">+10 dias ({formatarDataBR(somarDiasISO(dataPublicacaoIso, 10))})</option>
                                <option value="dias:15">+15 dias ({formatarDataBR(somarDiasISO(dataPublicacaoIso, 15))})</option>
                              </optgroup>
                              {agendasSalvas.length > 0 && (
                                <optgroup label="Agendas Salvas">
                                  {agendasSalvas.map((ag) => (
                                    <option key={ag.id} value={`agenda:${ag.id}`}>
                                      {ag.titulo} — {formatarDataBR(ag.dataComparecimentoIso)} ({ag.horaInicial})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {datasExistentesNoBanco.length > 0 && (
                                <optgroup label="Datas já agendadas no SGRH">
                                  {datasExistentesNoBanco.map(([dataIso, slots]) => (
                                    <option key={dataIso} value={`banco:${dataIso}`}>
                                      {formatarDataBR(dataIso)} ({slots.length} agendado(s))
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Data Publicação
                            </label>
                            <input
                              type="date"
                              value={dataPublicacaoIso}
                              onChange={(e) => setDataPublicacaoIso(e.target.value)}
                              className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Dia Comparecimento
                            </label>
                            <input
                              type="date"
                              value={dataComparecimentoIso}
                              onChange={(e) => setDataComparecimentoIso(e.target.value)}
                              className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Hora Base
                            </label>
                            {!horaBaseManual ? (
                              <select
                                value={horaInicial}
                                onChange={(e) => {
                                  if (e.target.value === '__manual__') {
                                    setHoraBaseManual(true);
                                  } else {
                                    setHoraInicial(e.target.value);
                                  }
                                }}
                                className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                              >
                                {opcoesHorariosPadrao.map((h) => (
                                  <option key={h} value={h}>
                                    {h}
                                  </option>
                                ))}
                                <option value="__manual__">Outro horário...</option>
                              </select>
                            ) : (
                              <div className="flex items-center gap-1">
                                <input
                                  type="time"
                                  value={horaInicial}
                                  onChange={(e) => setHoraInicial(e.target.value)}
                                  className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => setHoraBaseManual(false)}
                                  title="Voltar para lista de horários"
                                  className="min-h-[38px] px-2 text-[11px] text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 shrink-0"
                                >
                                  Lista
                                </button>
                              </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Intervalo
                            </label>
                            <select
                              value={
                                [5, 10, 15, 20, 30, 45, 60].includes(intervaloMinutos)
                                  ? String(intervaloMinutos)
                                  : '10'
                              }
                              onChange={(e) =>
                                setIntervaloMinutos(Math.max(1, Number(e.target.value) || 10))
                              }
                              className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                            >
                              <option value="5">5 min</option>
                              <option value="10">10 min (Padrão)</option>
                              <option value="15">15 min</option>
                              <option value="20">20 min</option>
                              <option value="30">30 min</option>
                              <option value="45">45 min</option>
                              <option value="60">60 min</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Nº Publicação
                            </label>
                            {!pubNumeroManual ? (
                              <select
                                value={numeroPublicacao}
                                onChange={(e) => {
                                  if (e.target.value === '__manual__') {
                                    setPubNumeroManual(true);
                                  } else {
                                    setNumeroPublicacao(e.target.value);
                                  }
                                }}
                                className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                              >
                                <option value="">Sem número</option>
                                {opcoesNumeroPublicacaoLote.map((num) => (
                                  <option key={num} value={num}>
                                    Nº {num}/{dataPublicacaoIso.slice(0, 4)}
                                  </option>
                                ))}
                                <option value="__manual__">Digitar outro...</option>
                              </select>
                            ) : (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  placeholder="Ex: 014"
                                  value={numeroPublicacao}
                                  onChange={(e) => setNumeroPublicacao(e.target.value)}
                                  className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => setPubNumeroManual(false)}
                                  title="Voltar para lista"
                                  className="min-h-[38px] px-2 text-[11px] text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 shrink-0"
                                >
                                  Lista
                                </button>
                              </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Secretaria Padrão
                            </label>
                            {!secretariaPadraoManual ? (
                              <select
                                value={secretariaPadrao}
                                onChange={(e) => {
                                  if (e.target.value === '__manual__') {
                                    setSecretariaPadraoManual(true);
                                  } else {
                                    setSecretariaPadrao(e.target.value);
                                  }
                                }}
                                className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="">Selecionar Secretaria...</option>
                                {opcoesSecretariasLote.map((sec) => (
                                  <option key={sec} value={sec}>
                                    {sec}
                                  </option>
                                ))}
                                <option value="__manual__">Outra (digitar)...</option>
                              </select>
                            ) : (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  placeholder="Ex: Saúde"
                                  value={secretariaPadrao}
                                  onChange={(e) => setSecretariaPadrao(e.target.value)}
                                  className="w-full min-h-[38px] px-2 text-xs border border-slate-300 rounded-lg bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => setSecretariaPadraoManual(false)}
                                  title="Voltar para lista"
                                  className="min-h-[38px] px-2 text-[11px] text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 shrink-0"
                                >
                                  Lista
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="col-span-2">
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Processo SEI padrão
                            </label>
                            {!seiPadraoManual && opcoesSeiLote.length > 0 ? (
                              <select
                                value={seiPadrao}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v === '__manual__') {
                                    setSeiPadraoManual(true);
                                    return;
                                  }
                                  setSeiPadrao(v);
                                  const match = opcoesSeiLote.find((o) => o.sei === v);
                                  if (match?.secretaria) {
                                    setSecretariaPadrao(match.secretaria);
                                  }
                                }}
                                className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="">Selecionar Processo SEI cadastrado...</option>
                                {opcoesSeiLote.map((opt) => (
                                  <option key={opt.sei} value={opt.sei}>
                                    {opt.label}
                                  </option>
                                ))}
                                <option value="__manual__">Digitar outro SEI / NUP...</option>
                              </select>
                            ) : (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  placeholder="NUP / SEI"
                                  value={seiPadrao}
                                  onChange={(e) => setSeiPadrao(e.target.value)}
                                  className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                                />
                                {opcoesSeiLote.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setSeiPadraoManual(false)}
                                    title="Voltar para lista de processos SEI"
                                    className="min-h-[38px] px-2.5 text-[11px] text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 shrink-0"
                                  >
                                    Lista
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="inline-flex rounded-md bg-slate-200/70 p-0.5">
                            {(
                              [
                                { id: 'efetiva', label: 'Efetiva' },
                                { id: 'temporaria', label: 'Temporária' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  setTipoConvocacaoPadrao(opt.id);
                                  setLote((prev) =>
                                    prev.map((it) => ({ ...it, tipoConvocacao: opt.id }))
                                  );
                                }}
                                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                                  tipoConvocacaoPadrao === opt.id
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          {lote.length > 0 && (
                            <button
                              type="button"
                              onClick={handleRecalcularHorariosLote}
                              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-blue-900 bg-white border border-blue-300 hover:bg-blue-50 rounded-lg whitespace-nowrap"
                            >
                              <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                              <span>Aplicar grade</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {loteEfetivadoInfo && (
                      <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>
                          Lote salvo no SGRH ({loteEfetivadoInfo.total} convocado(s)
                          {loteEfetivadoInfo.processos > 0
                            ? ` · ${loteEfetivadoInfo.processos} processo(s) atualizado(s)`
                            : ''}
                          ). Baixe os PDFs e envie as mensagens abaixo.
                        </span>
                      </div>
                    )}

                    {/* Fila de itens do lote em CARDS editáveis (funciona no rail desktop e no celular!) */}
                    {lote.length === 0 ? (
                      <div className="p-6 text-center space-y-1.5">
                        <p className="text-sm font-semibold text-slate-800">
                          Nenhum candidato no lote ainda
                        </p>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          Clique em <strong>Adicionar próximo</strong>, em qualquer card do carrossel
                          ou na lista de candidatos ao lado para montar a convocação.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
                          {lote.map((item) => {
                            const cid = item.candidato.id || item.candidato.cpf;
                            const selecionado = itemFocado?.candidato.id === item.candidato.id;
                            const editando = itemLoteEditandoId === cid;
                            const env = controleEnvios[cid] ?? {
                              whatsapp: false,
                              email: false,
                              telegrama: false,
                            };
                            const posLista =
                              item.listaUsada === 'cota_racial'
                                ? item.candidato.posicaoCotaRacial
                                : item.listaUsada === 'pcd'
                                  ? item.candidato.posicaoPcd
                                  : item.candidato.posicaoAmpla;

                            return (
                              <div
                                key={cid}
                                onClick={() =>
                                  item.candidato.id && setItemFocadoId(item.candidato.id)
                                }
                                className={`p-3.5 space-y-2.5 cursor-pointer transition-colors ${
                                  selecionado ? 'bg-blue-50/55' : 'hover:bg-slate-50/80'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 leading-snug truncate">
                                      {item.candidato.nome}
                                    </p>
                                    <p className="text-[11px] text-slate-500 truncate">
                                      {item.candidato.cargoNome} ·{' '}
                                      <span className="font-mono text-slate-700 tabular-nums">
                                        {SIGLA_LISTA_CONVOCACAO[item.listaUsada]} {posLista ?? '-'}º
                                      </span>
                                    </p>
                                    <p className="text-[11px] font-mono text-blue-900 font-semibold mt-0.5 tabular-nums">
                                      {formatarDataBR(item.dataComparecimentoIso)} às{' '}
                                      {item.horaComparecimento}
                                    </p>
                                  </div>

                                  <div
                                    className="flex items-center gap-1 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setItemLoteEditandoId((prev) =>
                                          prev === cid ? null : cid
                                        )
                                      }
                                      aria-label={`Ajustar dados de ${item.candidato.nome}`}
                                      className={`min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md border text-xs transition-colors ${
                                        editando
                                          ? 'text-blue-900 bg-blue-50 border-blue-300'
                                          : 'text-slate-500 bg-white border-slate-200 hover:text-slate-900'
                                      }`}
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Remover ${item.candidato.nome} do lote`}
                                      onClick={() =>
                                        item.candidato.id && handleRemoverDoLote(item.candidato.id)
                                      }
                                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-slate-400 hover:text-red-700 rounded-md"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                  <span className="truncate">
                                    {item.secretariaDestino || 'Sem secretaria'}
                                    {item.seiNup ? ` · ${item.seiNup}` : ''}
                                  </span>
                                  <span className="whitespace-nowrap shrink-0 tabular-nums">
                                    <span
                                      className={
                                        env.whatsapp ? 'text-emerald-700 font-semibold' : ''
                                      }
                                    >
                                      WA{env.whatsapp ? '✓' : ''}
                                    </span>{' '}
                                    ·{' '}
                                    <span
                                      className={env.email ? 'text-emerald-700 font-semibold' : ''}
                                    >
                                      Mail{env.email ? '✓' : ''}
                                    </span>{' '}
                                    ·{' '}
                                    <span
                                      className={
                                        env.telegrama ? 'text-emerald-700 font-semibold' : ''
                                      }
                                    >
                                      Tel{env.telegrama ? '✓' : ''}
                                    </span>
                                  </span>
                                </div>

                                {/* Seletor direto de Processo / Pleito individual para este candidato */}
                                {todosProcessosSelecionaveis.length > 0 && (
                                  <div
                                    className="pt-0.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <select
                                      aria-label={`Processo para ${item.candidato.nome}`}
                                      value={
                                        item.solicitacaoId && item.itemSolicitacaoId
                                          ? `${item.solicitacaoId}::${item.itemSolicitacaoId}`
                                          : ''
                                      }
                                      onChange={(e) => {
                                        if (!item.candidato.id) return;
                                        const val = e.target.value;
                                        if (!val) {
                                          handleAtualizarItemLote(item.candidato.id, {
                                            solicitacaoId: undefined,
                                            itemSolicitacaoId: undefined,
                                          });
                                          return;
                                        }
                                        const escolhido = todosProcessosSelecionaveis.find(
                                          (p) => p.key === val
                                        );
                                        if (!escolhido) return;
                                        handleAtualizarItemLote(item.candidato.id, {
                                          solicitacaoId: escolhido.solicitacaoId,
                                          itemSolicitacaoId: escolhido.itemSolicitacaoId,
                                          seiNup: escolhido.seiNup,
                                          secretariaDestino:
                                            escolhido.secretaria || item.secretariaDestino,
                                          tipoConvocacao:
                                            escolhido.tipoProvimento === 'temporario' ||
                                            escolhido.tipoProvimento === 'processo_seletivo'
                                              ? 'temporaria'
                                              : 'efetiva',
                                        });
                                      }}
                                      className="w-full min-h-[30px] px-2 text-[11px] border border-slate-200 rounded-md bg-slate-50/90 text-slate-700 hover:border-blue-300 focus:bg-white focus:border-blue-500 outline-none"
                                    >
                                      <option value="">Processo: Sem vínculo direto</option>
                                      {(() => {
                                        const cargoNorm = item.candidato.cargoNome
                                          .trim()
                                          .toLowerCase();
                                        const doCargo = todosProcessosSelecionaveis.filter(
                                          (p) => p.cargoNome.trim().toLowerCase() === cargoNorm
                                        );
                                        const outros = todosProcessosSelecionaveis.filter(
                                          (p) => p.cargoNome.trim().toLowerCase() !== cargoNorm
                                        );
                                        return (
                                          <>
                                            {doCargo.length > 0 && (
                                              <optgroup label="Processos deste cargo">
                                                {doCargo.map((p) => (
                                                  <option key={p.key} value={p.key}>
                                                    {p.label}
                                                  </option>
                                                ))}
                                              </optgroup>
                                            )}
                                            {outros.length > 0 && (
                                              <optgroup label="Outros processos abertos">
                                                {outros.map((p) => (
                                                  <option key={p.key} value={p.key}>
                                                    {p.label}
                                                  </option>
                                                ))}
                                              </optgroup>
                                            )}
                                          </>
                                        );
                                      })()}
                                    </select>
                                  </div>
                                )}

                                {/* Edição rápida inline do item do lote */}
                                {editando && (
                                  <div
                                    className="pt-2.5 border-t border-slate-200 grid grid-cols-2 gap-2 text-xs"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="col-span-2">
                                      <label className="block text-[11px] text-slate-500 mb-0.5">
                                        Lista &amp; Posição
                                      </label>
                                      <select
                                        value={item.listaUsada}
                                        onChange={(e) =>
                                          item.candidato.id &&
                                          handleAtualizarItemLote(item.candidato.id, {
                                            listaUsada: e.target.value as ListaConvocacao,
                                          })
                                        }
                                        className="w-full min-h-[36px] px-2 text-xs border border-slate-300 rounded-md bg-white tabular-nums"
                                      >
                                        <option value="ampla">
                                          A.C. ({item.candidato.posicaoAmpla ?? '-'}º)
                                        </option>
                                        <option value="cota_racial">
                                          Cota ({item.candidato.posicaoCotaRacial ?? '-'}º)
                                        </option>
                                        <option value="pcd">
                                          PcD ({item.candidato.posicaoPcd ?? '-'}º)
                                        </option>
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-slate-500 mb-0.5">
                                        Data
                                      </label>
                                      <input
                                        type="date"
                                        value={item.dataComparecimentoIso}
                                        onChange={(e) =>
                                          item.candidato.id &&
                                          handleAtualizarItemLote(item.candidato.id, {
                                            dataComparecimentoIso: e.target.value,
                                          })
                                        }
                                        className="w-full min-h-[36px] px-2 text-xs border border-slate-300 rounded-md bg-white tabular-nums"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-slate-500 mb-0.5">
                                        Hora
                                      </label>
                                      <input
                                        type="time"
                                        value={item.horaComparecimento}
                                        onChange={(e) =>
                                          item.candidato.id &&
                                          handleAtualizarItemLote(item.candidato.id, {
                                            horaComparecimento: e.target.value,
                                          })
                                        }
                                        className="w-full min-h-[36px] px-2 text-xs border border-slate-300 rounded-md bg-white tabular-nums"
                                      />
                                    </div>
                                    <div className="col-span-2">
                                      <label className="block text-[11px] text-slate-500 mb-0.5">
                                        Texto Situação (PDF)
                                      </label>
                                      <input
                                        type="text"
                                        value={item.situacaoTexto}
                                        onChange={(e) =>
                                          item.candidato.id &&
                                          handleAtualizarItemLote(item.candidato.id, {
                                            situacaoTexto: e.target.value,
                                          })
                                        }
                                        className="w-full min-h-[36px] px-2.5 text-xs border border-slate-300 rounded-md bg-white"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-slate-500 mb-0.5">
                                        Secretaria
                                      </label>
                                      <select
                                        value={item.secretariaDestino}
                                        onChange={(e) =>
                                          item.candidato.id &&
                                          handleAtualizarItemLote(item.candidato.id, {
                                            secretariaDestino: e.target.value,
                                          })
                                        }
                                        className="w-full min-h-[36px] px-2 text-xs border border-slate-300 rounded-md bg-white"
                                      >
                                        <option value="">Sem secretaria</option>
                                        {Array.from(
                                          new Set(
                                            [...opcoesSecretariasLote, item.secretariaDestino].filter(
                                              Boolean
                                            )
                                          )
                                        ).map((sec) => (
                                          <option key={sec} value={sec}>
                                            {sec}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-slate-500 mb-0.5">
                                        SEI / NUP
                                      </label>
                                      <select
                                        value={item.seiNup}
                                        onChange={(e) => {
                                          if (!item.candidato.id) return;
                                          const sei = e.target.value;
                                          const match = opcoesSeiLote.find((o) => o.sei === sei);
                                          handleAtualizarItemLote(item.candidato.id, {
                                            seiNup: sei,
                                            ...(match?.secretaria && !item.secretariaDestino
                                              ? { secretariaDestino: match.secretaria }
                                              : {}),
                                          });
                                        }}
                                        className="w-full min-h-[36px] px-2 text-xs border border-slate-300 rounded-md bg-white"
                                      >
                                        <option value="">Sem SEI</option>
                                        {opcoesSeiLote.map((opt) => (
                                          <option key={opt.sei} value={opt.sei}>
                                            {opt.label}
                                          </option>
                                        ))}
                                        {item.seiNup &&
                                          !opcoesSeiLote.some((o) => o.sei === item.seiNup) && (
                                            <option value={item.seiNup}>{item.seiNup}</option>
                                          )}
                                      </select>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {itemFocado && (
                          <PainelComunicacaoCandidato
                            item={itemFocado}
                            editalParams={paramsEdital}
                            dataPublicacaoIso={dataPublicacaoIso}
                            aba={abaComunicacao}
                            onChangeAba={setAbaComunicacao}
                            controle={
                              controleEnvios[
                                itemFocado.candidato.id || itemFocado.candidato.cpf
                              ] ?? {
                                whatsapp: false,
                                email: false,
                                telegrama: false,
                              }
                            }
                            onMarcarCanal={(canal, val) =>
                              marcarCanalEnviado(
                                itemFocado.candidato.id || itemFocado.candidato.cpf,
                                canal,
                                val
                              )
                            }
                            onBaixarTelegramaIndividual={() =>
                              void handleBaixarTelegramas([itemFocado])
                            }
                            onEnviarTelegramaDocsPmrc={() =>
                              void handleIntegrarTelegramaDocsPmrc(itemFocado)
                            }
                            onNotify={onNotify}
                          />
                        )}
                      </>
                    )}
                    </div>
                  </div>
                </aside>
              </div>

              {/* Barra fixa compacta no rodapé do CELULAR/TABLET quando houver itens no lote */}
              {lote.length > 0 && (
                <div className="xl:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-2.5 shadow-lg">
                  <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
                    <div className="min-w-0 tabular-nums">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {lote.length} candidato{lote.length === 1 ? '' : 's'} no lote
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Próx. livre: {proximoHorarioLivreAtual} ·{' '}
                        {formatarDataBR(dataComparecimentoIso)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={rolarParaLote}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
                    >
                      <span>Ver Lote e Emitir</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      <DocsPmrcBridgeModal
        aberto={Boolean(pmrcDraft)}
        draft={pmrcDraft}
        onClose={() => setPmrcDraft(null)}
        onNotify={onNotify}
      />

      <CandidatePhotoLightbox
        candidato={candFotoViewer}
        onClose={() => setCandFotoViewer(null)}
      />

      {/* MODAL: ALTERAR TEXTO DE PUBLICIDADE DE CONVOCAÇÃO POR EDITAL */}
      {modalTextoPubAberto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setModalTextoPubAberto(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <FileEdit className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span>Texto de Publicidade de Convocação do Edital</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  Salvo exclusivamente para: <strong className="text-slate-800">{editalSelecionado}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalTextoPubAberto(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Este texto é inserido na abertura do documento oficial de <strong>Publicidade de Convocação</strong> (tanto no PDF gerado aqui quanto no Editor de Documentos) sempre que este edital for utilizado.
              </p>
              <textarea
                rows={7}
                value={rascunhoTextoPub}
                onChange={(e) => setRascunhoTextoPub(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRascunhoTextoPub(gerarTextoPublicidadePadrao(paramsEdital))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar texto padrão do edital</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalTextoPubAberto(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSalvarTextoPublicidadeEdital}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Salvar texto para este edital</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: UNIR / MESCLAR LOTES DO MESMO EDITAL NA MESMA CONVOCAÇÃO DO DIA */}
      {modalMesclarAberto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setModalMesclarAberto(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <GitMerge className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Unir Lotes na Convocação de {formatarDataBR(dataComparecimentoIso)}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Somente lotes do mesmo edital ({editalSelecionado}) podem compor a mesma convocação.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMesclarAberto(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[60vh] overflow-y-auto">
              {outrosLotesDoMesmoEdital.map((ls) => {
                const marcado = idsLotesMesclar.includes(ls.id);
                const mesmoDia = ls.dataComparecimentoIso === dataComparecimentoIso;
                return (
                  <label
                    key={ls.id}
                    className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      marcado
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() =>
                        setIdsLotesMesclar((prev) =>
                          prev.includes(ls.id) ? prev.filter((x) => x !== ls.id) : [...prev, ls.id]
                        )
                      }
                      className="mt-0.5 rounded border-slate-300 text-amber-700 focus:ring-amber-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 truncate">{ls.titulo}</p>
                        {mesmoDia && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 whitespace-nowrap">
                            Mesmo dia
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                        Data: {formatarDataBR(ls.dataComparecimentoIso)} · {ls.itens.length} candidato(s) ·{' '}
                        {ls.status === 'efetivado' ? 'Efetivado' : 'Rascunho'}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalMesclarAberto(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={idsLotesMesclar.length === 0}
                onClick={() => void handleConfirmarMesclagemLotes()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-45 rounded-lg"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>Unificar {idsLotesMesclar.length} lote(s) sem conflito</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SUGESTÃO AUTOMÁTICA / IA DE LOTE AO CADASTRAR PROCESSO */}
      {sugestaoIaProcesso && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setSugestaoIaProcesso(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-blue-950 to-indigo-900 text-white flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>Sugestão Inteligente de Lote — Processo {sugestaoIaProcesso.solicitacao.protocolo}</span>
                </h3>
                <p className="text-xs text-blue-100 mt-0.5">
                  Edital: <strong>{sugestaoIaProcesso.editalCodigo || 'Não definido'}</strong> · Secretaria:{' '}
                  <strong>{sugestaoIaProcesso.solicitacao.secretaria || '—'}</strong> · Comparecimento:{' '}
                  <strong>{formatarDataBR(dataComparecimentoIso)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSugestaoIaProcesso(null)}
                className="p-1.5 text-blue-200 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Parecer da IA */}
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                  {carregandoSugestaoIa ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-700" />
                  ) : (
                    <Bot className="w-3.5 h-3.5 text-indigo-700" />
                  )}
                  <span>
                    {sugestaoIaProcesso.usouIa
                      ? 'Parecer da IA sobre o Lote Sugerido'
                      : 'Análise Automática de Alternância & Cotas'}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {sugestaoIaProcesso.parecerIa}
                </p>
                {sugestaoIaProcesso.alertaIa && (
                  <p className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                    <span>{sugestaoIaProcesso.alertaIa}</span>
                  </p>
                )}
              </div>

              {/* Resumo por Cargo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {sugestaoIaProcesso.resumoCargos.map((rc) => (
                  <div
                    key={rc.cargoNome}
                    className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{rc.cargoNome}</p>
                      <p className="text-[11px] text-slate-600">{rc.listasResumo}</p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span className="font-bold text-blue-900">
                        {rc.sugeridos}/{rc.solicitadas}
                      </span>
                      <p className="text-[10px] text-slate-500">vagas</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Lista de Candidatos Sugeridos para Aprovação */}
              {sugestaoIaProcesso.itens.length === 0 ? (
                <div className="p-5 rounded-lg border border-amber-200 bg-amber-50 text-center space-y-1">
                  <p className="text-sm font-semibold text-amber-950">
                    Nenhum candidato disponível foi encontrado automaticamente neste edital.
                  </p>
                  <p className="text-xs text-amber-800">
                    Verifique se o edital informado no processo possui candidatos habilitados para os cargos cadastrados.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      Candidatos sugeridos ({idsSugestaoMarcados.length} de {sugestaoIaProcesso.itens.length} selecionados)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setIdsSugestaoMarcados(
                            sugestaoIaProcesso.itens.map((i) => i.candidato.id || '').filter(Boolean)
                          )
                        }
                        className="text-[11px] font-semibold text-blue-900 hover:underline"
                      >
                        Marcar todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setIdsSugestaoMarcados([])}
                        className="text-[11px] font-medium text-slate-500 hover:underline"
                      >
                        Desmarcar
                      </button>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-60 overflow-y-auto">
                    {sugestaoIaProcesso.itens.map((it) => {
                      const cid = it.candidato.id || '';
                      const checked = idsSugestaoMarcados.includes(cid);
                      const pos =
                        it.listaUsada === 'cota_racial'
                          ? it.candidato.posicaoCotaRacial
                          : it.listaUsada === 'pcd'
                            ? it.candidato.posicaoPcd
                            : it.candidato.posicaoAmpla;
                      return (
                        <label
                          key={cid}
                          className={`flex items-center gap-3 px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setIdsSugestaoMarcados((prev) =>
                                prev.includes(cid)
                                  ? prev.filter((x) => x !== cid)
                                  : [...prev, cid]
                              )
                            }
                            className="rounded border-slate-300 text-blue-900 focus:ring-blue-500"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-900 truncate">{it.candidato.nome}</p>
                            <p className="text-[11px] text-slate-600 truncate">
                              {it.candidato.cargoNome} · {SIGLA_LISTA_CONVOCACAO[it.listaUsada]}{' '}
                              {pos ?? '-'}º
                            </p>
                          </div>
                          <span className="font-mono text-[11px] font-semibold text-blue-900 tabular-nums shrink-0">
                            {it.horaComparecimento}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {lote.length > 0 &&
                editalSelecionado.trim().toLowerCase() ===
                  sugestaoIaProcesso.editalCodigo.trim().toLowerCase() && (
                  <label className="flex items-center gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mesclarComLoteAtualAoAprovar}
                      onChange={(e) => setMesclarComLoteAtualAoAprovar(e.target.checked)}
                      className="rounded border-amber-400 text-amber-700 focus:ring-amber-500"
                    />
                    <span>
                      <strong>Somar ao lote atual do dia {formatarDataBR(dataComparecimentoIso)}</strong>{' '}
                      (mesmo edital, mantendo os {lote.length} candidato(s) já no lote e evitando conflito de horário).
                    </span>
                  </label>
                )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSugestaoIaProcesso(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg"
              >
                Decidir depois
              </button>
              {sugestaoIaProcesso.itens.length > 0 && (
                <button
                  type="button"
                  disabled={idsSugestaoMarcados.length === 0}
                  onClick={handleAprovarSugestaoIaLote}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 rounded-lg"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Aprovar e Carregar {idsSugestaoMarcados.length} Candidato(s) no Lote
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// SUBCOMPONENTE: PAINEL DE WHATSAPP, E-MAIL E TELEGRAMA DO CANDIDATO FOCADO
// =============================================================================

interface PainelComunicacaoProps {
  item: ItemLoteConvocacao;
  editalParams: ParametrosEditalConvocacao;
  dataPublicacaoIso: string;
  aba: AbaComunicacao;
  onChangeAba: (aba: AbaComunicacao) => void;
  controle: ControleEnvioItem;
  onMarcarCanal: (canal: keyof ControleEnvioItem, valor?: boolean) => void;
  onBaixarTelegramaIndividual: () => void;
  onEnviarTelegramaDocsPmrc: () => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

function PainelComunicacaoCandidato({
  item,
  editalParams,
  dataPublicacaoIso,
  aba,
  onChangeAba,
  controle,
  onMarcarCanal,
  onBaixarTelegramaIndividual,
  onEnviarTelegramaDocsPmrc,
  onNotify,
}: PainelComunicacaoProps) {
  const msgWhatsapp = useMemo(
    () => gerarMensagemWhatsappConvocacao(item, dataPublicacaoIso),
    [item, dataPublicacaoIso]
  );
  const waUrl = useMemo(
    () => gerarLinkWhatsapp(item.candidato.telefone, msgWhatsapp),
    [item.candidato.telefone, msgWhatsapp]
  );
  const emailDados = useMemo(
    () => gerarEmailConvocacao(item, editalParams, dataPublicacaoIso),
    [item, editalParams, dataPublicacaoIso]
  );
  const textoTelegrama = useMemo(
    () => gerarTextoTelegramaConvocacao(item, editalParams),
    [item, editalParams]
  );

  async function handleCopiar(texto: string, rotulo: string, canal: keyof ControleEnvioItem) {
    const ok = await copiarTextoPlano(texto);
    if (ok) {
      onMarcarCanal(canal, true);
      onNotify('sucesso', `${rotulo} copiado para a área de transferência.`);
    } else {
      onNotify('erro', 'Não foi possível copiar automaticamente. Selecione o texto manualmente.');
    }
  }

  return (
    <div className="border-t border-slate-200 p-4 space-y-3 bg-slate-50/50">
      <div className="space-y-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Envio individual
          </p>
          <h4 className="text-xs font-bold text-slate-900 truncate mt-0.5">
            {item.candidato.nome}
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed tabular-nums break-words">
            Tel: {item.candidato.telefone || 'não informado'} · E-mail:{' '}
            {item.candidato.email || 'não informado'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-slate-200/75 p-0.5">
          {(
            [
              { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare, ok: controle.whatsapp },
              { id: 'email', label: 'E-mail', icon: Mail, ok: controle.email },
              { id: 'telegrama', label: 'Telegrama', icon: Send, ok: controle.telegrama },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeAba(tab.id)}
                className={`min-h-[34px] px-2 py-1 text-[11px] font-medium rounded-md inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  aba === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tab.ok && <Check className="w-3 h-3 text-emerald-700 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {aba === 'whatsapp' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onMarcarCanal('whatsapp', true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Abrir WhatsApp</span>
              </a>
            ) : (
              <span className="text-[11px] text-amber-800">
                Telefone ausente — copie o texto abaixo.
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleCopiar(msgWhatsapp, 'Texto do WhatsApp', 'whatsapp')}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar</span>
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={controle.whatsapp}
              onChange={(e) => onMarcarCanal('whatsapp', e.target.checked)}
              className="rounded border-slate-300"
            />
            Marcar WhatsApp como enviado
          </label>
          <pre className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed max-h-52 overflow-y-auto">
            {msgWhatsapp}
          </pre>
        </div>
      )}

      {aba === 'email' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {emailDados.mailtoUrl ? (
              <a
                href={emailDados.mailtoUrl}
                onClick={() => onMarcarCanal('email', true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Abrir E-mail</span>
              </a>
            ) : (
              <span className="text-[11px] text-amber-800">
                E-mail ausente — copie o conteúdo abaixo.
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                void handleCopiar(
                  `Assunto: ${emailDados.assunto}\n\n${emailDados.corpo}`,
                  'Conteúdo do E-mail',
                  'email'
                )
              }
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar texto</span>
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={controle.email}
              onChange={(e) => onMarcarCanal('email', e.target.checked)}
              className="rounded border-slate-300"
            />
            Marcar E-mail como enviado
          </label>
          <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2 max-h-52 overflow-y-auto">
            <p className="text-xs font-semibold text-slate-900 pb-1.5 border-b border-slate-200">
              Assunto: {emailDados.assunto}
            </p>
            <pre className="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
              {emailDados.corpo}
            </pre>
          </div>
        </div>
      )}

      {aba === 'telegrama' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBaixarTelegramaIndividual}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>PDF Telegrama</span>
            </button>
            <button
              type="button"
              onClick={onEnviarTelegramaDocsPmrc}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Docs PMRC</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopiar(textoTelegrama, 'Texto do Telegrama', 'telegrama')}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar</span>
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={controle.telegrama}
              onChange={(e) => onMarcarCanal('telegrama', e.target.checked)}
              className="rounded border-slate-300"
            />
            Marcar Telegrama como emitido
          </label>
          <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5 max-h-52 overflow-y-auto">
            <p className="text-[11px] text-slate-500">
              Destinatário:{' '}
              <strong className="text-slate-800">{item.candidato.nome.toUpperCase()}</strong> · AR
            </p>
            <p className="text-xs font-mono text-slate-900 leading-relaxed">{textoTelegrama}</p>
          </div>
        </div>
      )}
    </div>
  );
}
