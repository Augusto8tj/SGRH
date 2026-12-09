import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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
  FileDown,
  FileJson,
  FileText,
  History,
  Hourglass,
  ListPlus,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { Candidato, CargoVaga } from '../types/database.ts';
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
  consultarParecerIAConvocacao,
  efetivarLoteConvocacaoNoSgrh,
  extrairDataHoraDeEventoTexto,
  formatarSituacaoComparecimento,
  gerarEmailConvocacao,
  gerarLinkWhatsapp,
  gerarMensagemWhatsappConvocacao,
  gerarTextoTelegramaConvocacao,
  LABEL_LISTA_CONVOCACAO,
  listarSolicitacoesComItens,
  mapearHorariosOcupadosPorData,
  montarLoteAutomaticoCargo,
  REGRA_ALTERNANCIA_PADRAO,
  removerAgendaEvento,
  salvarAgendaEvento,
  salvarParametrosEdital,
  SIGLA_LISTA_CONVOCACAO,
  somarDiasISO,
  type AgendaEventoConvocacao,
  type ItemLoteConvocacao,
  type ListaConvocacao,
  type ParametrosEditalConvocacao,
  type ParecerIAConvocacao,
  type SolicitacaoComItens,
} from '../services/convocacaoEngine.ts';
import {
  gerarPdfPublicidadeConvocacao,
  gerarPdfTelegramaCorreios,
} from '../services/convocacaoPdfEngine.ts';
import {
  HistoricoRetornoPanel,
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

interface ConvocacoesPageProps {
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

type AbaPrincipalConvocacoes = 'nova' | 'pauta' | 'radar' | 'historico' | 'processos';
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

export function ConvocacoesPage({ onNotify, onContextSummary }: ConvocacoesPageProps) {
  const [abaAtiva, setAbaAtiva] = useState<AbaPrincipalConvocacoes>('nova');
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [indiceConcursos, setIndiceConcursos] = useState<IndiceConcursosResumo | null>(null);
  const [baseCompletaEmCache, setBaseCompletaEmCache] = useState(false);
  const [carregandoCargo, setCarregandoCargo] = useState(false);
  const cargosCarregadosRef = useRef<Set<string>>(new Set());
  const [cargos, setCargos] = useState<CargoVaga[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoComItens[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [candFotoViewer, setCandFotoViewer] = useState<Candidato | null>(null);

  // Vínculo opcional com Processo / Pleito da Secretaria
  const [processoSelecionadoKey, setProcessoSelecionadoKey] = useState(''); // `${solId}::${itemId}`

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

  // Parecer da IA (Gemini) sobre a lista da vez
  const [consultandoIa, setConsultandoIa] = useState(false);
  const [parecerIa, setParecerIa] = useState<ParecerIAConvocacao | null>(null);
  const [erroIa, setErroIa] = useState<string | null>(null);

  // Fila do Lote de Convocação + Agendamento Escalonado + Montagem Automática (1 clique)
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

  // Mapa vivo de todos os horários já ocupados por data (banco + lote atual)
  const ocupacaoPorData = useMemo(
    () => mapearHorariosOcupadosPorData(candidatos, lote),
    [candidatos, lote]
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
    }> = [];
    for (const sol of solicitacoes) {
      if (!sol.id || sol.status === 'arquivada') continue;
      for (const item of sol.itens) {
        if (!item.id) continue;
        const remanescente = Math.max(0, item.quantidadeSolicitada - item.quantidadeAtendida);
        if (remanescente > 0) {
          lista.push({
            key: `${sol.id}::${item.id}`,
            solicitacao: sol,
            item,
            remanescente,
          });
        }
      }
    }
    return lista;
  }, [solicitacoes]);

  const processoVinculadoAtual = useMemo(
    () => opcoesProcessosPendentes.find((p) => p.key === processoSelecionadoKey) ?? null,
    [opcoesProcessosPendentes, processoSelecionadoKey]
  );

  // 1. Lista escalável de Editais (usa índice de 1 documento quando disponível)
  const editaisDisponiveis = useMemo(() => {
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
    return Array.from(mapa.values()).sort((a, b) => a.codigo.localeCompare(b.codigo));
  }, [indiceConcursos, candidatos]);

  useEffect(() => {
    if (!editalSelecionado && editaisDisponiveis.length > 0) {
      setEditalSelecionado(editaisDisponiveis[0].codigo);
    }
  }, [editalSelecionado, editaisDisponiveis]);

  useEffect(() => {
    if (editalSelecionado) {
      setParamsEdital(carregarParametrosEdital(editalSelecionado));
    }
  }, [editalSelecionado]);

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

  const candidatosDoCargo = useMemo(() => {
    if (!editalSelecionado || !cargoSelecionado) return [];
    return candidatos.filter(
      (c) => c.editalCodigo === editalSelecionado && c.cargoNome === cargoSelecionado
    );
  }, [candidatos, editalSelecionado, cargoSelecionado]);

  const itensLoteMesmoCargo = useMemo(
    () =>
      lote.filter(
        (i) =>
          i.candidato.editalCodigo === editalSelecionado &&
          i.candidato.cargoNome === cargoSelecionado
      ),
    [lote, editalSelecionado, cargoSelecionado]
  );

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
      candidatos.filter((c) => c.status === 'convocado' || c.status === 'documentacao_pendente')
        .length,
    [candidatos]
  );

  const qtdAgendadosHoje = useMemo(() => {
    const hoje = hojeISO();
    let count = 0;
    for (const c of candidatos) {
      if (!c.eventoComparecimento) continue;
      const parsed = extrairDataHoraDeEventoTexto(c.eventoComparecimento);
      if (parsed && parsed.dataIso === hoje) count++;
    }
    return count;
  }, [candidatos]);

  const qtdPrazosVencidos = useMemo(() => {
    let vencidos = 0;
    for (const c of candidatos) {
      if (c.status !== 'convocado' && c.status !== 'documentacao_pendente') continue;
      const info = calcularPrazo10DiasCandidato(c, paramsEdital.prazoComparecimentoDias || 10);
      if (info && info.situacao === 'vencido') vencidos++;
    }
    return vencidos;
  }, [candidatos, paramsEdital.prazoComparecimentoDias]);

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

    // Tenta selecionar o cargo correspondente no edital atual (ou procura em qual edital existe)
    const alvoLower = encontrado.item.cargoNome.trim().toLowerCase();
    const matchNoEdital = cargosDoEdital.find((c) => c.nome.trim().toLowerCase() === alvoLower);
    if (matchNoEdital) {
      setCargoSelecionado(matchNoEdital.nome);
    } else {
      const edIndiceMatch = indiceConcursos?.editais.find((ed) =>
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
        const candOutroEdital = candidatos.find(
          (c) => c.cargoNome.trim().toLowerCase() === alvoLower
        );
        if (candOutroEdital) {
          setEditalSelecionado(candOutroEdital.editalCodigo);
          setCargoSelecionado(candOutroEdital.cargoNome);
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
  }

  function handleRecalcularHorariosLote() {
    if (lote.length === 0) return;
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
        }.`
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
    <div className="space-y-6">
      {/* Cabeçalho + Abas Operacionais Integradas */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Rotina Prática de Convocações</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Agendas reutilizáveis sem conflito de horário, controle de já convocados com reposição
            inteligente e vínculo direto com processos e remanescentes das secretarias.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 gap-0.5">
            {(
              [
                {
                  id: 'nova',
                  label: `Nova Convocação${lote.length > 0 ? ` (${lote.length})` : ''}`,
                  icon: UserPlus,
                  alerta: false,
                },
                {
                  id: 'pauta',
                  label: `Pauta do Dia${qtdAgendadosHoje > 0 ? ` (${qtdAgendadosHoje})` : ''}`,
                  icon: CalendarCheck2,
                  alerta: false,
                },
                {
                  id: 'radar',
                  label: `Radar 10d & Validade${qtdPrazosVencidos > 0 ? ` (${qtdPrazosVencidos})` : ''}`,
                  icon: Hourglass,
                  alerta: qtdPrazosVencidos > 0,
                },
                {
                  id: 'historico',
                  label: `Histórico e AR (${qtdConvocadosAguardandoRetorno})`,
                  icon: History,
                  alerta: false,
                },
                {
                  id: 'processos',
                  label: `Processos (${opcoesProcessosPendentes.length})`,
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
                  className={`px-2.5 py-1.5 text-xs sm:text-sm font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-900 text-white'
                      : tab.alerta
                        ? 'text-red-700 hover:bg-red-50'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {abaAtiva === 'nova' && (
            <button
              type="button"
              onClick={() => setConfigAberto((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Regras</span>
              {configAberto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            disabled={carregandoCargo}
            onClick={() => void carregarDados(true)}
            aria-label="Atualizar dados"
            title="Atualizar dados do servidor"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${carregandoCargo ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* ABA 2: PAUTA DO DIA (BALCÃO DE ATENDIMENTO + ADMISSÃO / POSSE)      */}
      {/* =================================================================== */}
      {abaAtiva === 'pauta' && (
        <PautaDoDiaPanel
          candidatos={candidatos}
          solicitacoes={solicitacoes}
          onReload={carregarDados}
          onOpenDocsPmrc={setPmrcDraft}
          onConvocarSubstituto={({ editalCodigo, cargoNome, solicitacaoId, itemSolicitacaoId }) => {
            setEditalSelecionado(editalCodigo);
            setCargoSelecionado(cargoNome);
            if (solicitacaoId && itemSolicitacaoId) {
              setProcessoSelecionadoKey(`${solicitacaoId}::${itemSolicitacaoId}`);
            }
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
          candidatos={candidatos}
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
          candidatos={candidatos}
          solicitacoes={solicitacoes}
          onReload={carregarDados}
          onConvocarSubstituto={({ editalCodigo, cargoNome, solicitacaoId, itemSolicitacaoId }) => {
            setEditalSelecionado(editalCodigo);
            setCargoSelecionado(cargoNome);
            if (solicitacaoId && itemSolicitacaoId) {
              setProcessoSelecionadoKey(`${solicitacaoId}::${itemSolicitacaoId}`);
            }
            setAbaAtiva('nova');
          }}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* ABA 5: PROCESSOS POR SECRETARIA & REMANESCENTES                     */}
      {/* =================================================================== */}
      {abaAtiva === 'processos' && (
        <ProcessosSecretariaPanel
          solicitacoes={solicitacoes}
          cargos={cargos}
          candidatos={candidatos}
          editalSelecionado={editalSelecionado}
          onReload={carregarDados}
          onAbrirProcessoParaConvocacao={({ solicitacaoId, itemSolicitacaoId }) => {
            handleVincularProcesso(`${solicitacaoId}::${itemSolicitacaoId}`);
            setAbaAtiva('nova');
          }}
          onNotify={onNotify}
        />
      )}

      {/* =================================================================== */}
      {/* ABA 1: NOVA CONVOCAÇÃO (ROTINA PRÁTICA INTEGRADA)                   */}
      {/* =================================================================== */}
      {abaAtiva === 'nova' && (
        <>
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

              {/* BLOCO A: VÍNCULO COM PROCESSO DA SECRETARIA + AGENDA REUTILIZÁVEL (DIA E HORA) */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Esquerda: Processo / Pleito da Secretaria */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="conv-processo-sec"
                        className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
                      >
                        <Building2 className="w-4 h-4 text-blue-900" />
                        Processo / Pleito da Secretaria (baixa automática)
                      </label>
                      <button
                        type="button"
                        onClick={() => setAbaAtiva('processos')}
                        className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap"
                      >
                        + Gerenciar processos
                      </button>
                    </div>

                    <select
                      id="conv-processo-sec"
                      value={processoSelecionadoKey}
                      onChange={(e) => handleVincularProcesso(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                    >
                      <option value="">
                        Convocação avulsa (sem vínculo a processo de secretaria)
                      </option>
                      {opcoesProcessosPendentes.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.solicitacao.secretaria} · {p.solicitacao.seiNup || p.solicitacao.protocolo}{' '}
                          — {p.item.cargoNome} (faltam {p.remanescente} de {p.item.quantidadeSolicitada})
                        </option>
                      ))}
                    </select>

                    {/* 3 Remanescentes em linha limpa (sem card aninhado, sem pills) */}
                    <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-200 tabular-nums">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">
                          Reman. do Processo
                        </p>
                        <p className="text-base font-bold text-blue-900 mt-0.5">
                          {painelRemanescentes.remProcesso !== null
                            ? `${painelRemanescentes.remProcesso} vaga(s)`
                            : 'Avulso'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">
                          Vagas Livres (Quadro)
                        </p>
                        <p
                          className={`text-base font-bold mt-0.5 ${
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
                        <p className="text-[11px] font-medium text-slate-500">
                          Cand. Remanescentes
                        </p>
                        <p
                          className={`text-base font-bold mt-0.5 ${
                            painelRemanescentes.candidatosRestantesTotal === 0
                              ? 'text-red-700'
                              : painelRemanescentes.remProcesso !== null &&
                                  painelRemanescentes.candidatosRestantesTotal <
                                    painelRemanescentes.remProcesso
                                ? 'text-amber-700'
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
                        <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-600">
                            Preenchimento automático (Ampla/Cota/PcD + horários):
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleMontarLoteAutomatico(painelRemanescentes.remProcesso!)
                            }
                            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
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

                  {/* Direita: Agenda / Evento Reutilizável (Dia e Hora) */}
                  <div className="space-y-3 lg:border-l lg:border-slate-200 lg:pl-6">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="conv-agenda-select"
                        className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
                      >
                        <CalendarClock className="w-4 h-4 text-blue-900" />
                        Agenda / Evento Reutilizável (Dia e Hora)
                      </label>
                      <span className="text-xs text-slate-500 tabular-nums">
                        Próximo livre:{' '}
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
                        className="flex-1 min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                      >
                        <option value="">Definir nova data ou escolher evento salvo...</option>
                        {agendasSalvas.length > 0 && (
                          <optgroup label="Eventos salvos para reaproveitamento">
                            {agendasSalvas.map((ag) => {
                              const qtdOc = (ocupacaoPorData.get(ag.dataComparecimentoIso) ?? [])
                                .length;
                              return (
                                <option key={ag.id} value={ag.id}>
                                  {ag.titulo} · {formatarDataBR(ag.dataComparecimentoIso)} ({qtdOc}{' '}
                                  agendado(s))
                                </option>
                              );
                            })}
                          </optgroup>
                        )}
                        {datasExistentesNoBanco.length > 0 && (
                          <optgroup label="Datas já utilizadas em convocações anteriores">
                            {datasExistentesNoBanco.map(([dataIso, slots]) => (
                              <option key={dataIso} value={`banco::${dataIso}`}>
                                {formatarDataBR(dataIso)} — {slots.length} já agendado(s) (último{' '}
                                {slots[slots.length - 1]?.horaHHMM})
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
                          className="min-h-[40px] px-2.5 text-slate-400 hover:text-red-700 border border-slate-300 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                      <input
                        type="text"
                        value={tituloNovaAgenda}
                        onChange={(e) => setTituloNovaAgenda(e.target.value)}
                        placeholder={`Salvar ${formatarDataBR(dataComparecimentoIso)} como evento reutilizável...`}
                        className="flex-1 min-w-[180px] min-h-[34px] px-2.5 text-xs border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={handleSalvarAgendaAtual}
                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>Salvar evento</span>
                      </button>
                    </div>

                    {ocupadosNaDataAtual.length > 0 && (
                      <p className="text-xs text-slate-600 tabular-nums flex items-start gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>
                          Já ocupados em <strong>{formatarDataBR(dataComparecimentoIso)}</strong>:{' '}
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
                </div>
              </div>

              {/* BLOCO B: FILTROS ESCALÁVEIS EM CASCATA (EDITAL -> CARGO -> CANDIDATO) */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="conv-edital"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      1. Edital / Concurso
                    </label>
                    <select
                      id="conv-edital"
                      value={editalSelecionado}
                      onChange={(e) => setEditalSelecionado(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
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
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      2. Cargo do Edital
                    </label>
                    <select
                      id="conv-cargo"
                      value={cargoSelecionado}
                      onChange={(e) => setCargoSelecionado(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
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

                  <div>
                    <label
                      htmlFor="conv-busca"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      3. Filtrar Candidato (nome, CPF, inscrição ou posição)
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="conv-busca"
                        type="text"
                        value={buscaCandidato}
                        onChange={(e) => setBuscaCandidato(e.target.value)}
                        placeholder="Buscar candidato no cargo..."
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-200">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums">
                    {cargoAtualInfo?.cargoMeta ? (
                      <>
                        <span>
                          Quadro:{' '}
                          <strong className="text-slate-900">
                            {cargoAtualInfo.cargoMeta.totalVagas}
                          </strong>{' '}
                          vagas
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Ocupadas:{' '}
                          <strong className="text-slate-900">
                            {cargoAtualInfo.cargoMeta.vagasOcupadas}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    ) : null}
                    <span>
                      Já convocados:{' '}
                      <strong className="text-slate-900">{cargoAtualInfo?.convocados ?? 0}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Disponíveis:{' '}
                      <strong className="text-blue-900">{cargoAtualInfo?.aguardando ?? 0}</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                      {(
                        [
                          { id: 'aguardando', label: 'Aguardando' },
                          { id: 'todos', label: 'Todos (incl. convocados)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFiltroSituacao(opt.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            filtroSituacao === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                      {(
                        [
                          { id: 'todas', label: 'Todas listas' },
                          { id: 'ampla', label: 'Ampla (A.C.)' },
                          { id: 'cota_racial', label: 'Cota' },
                          { id: 'pcd', label: 'PcD' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFiltroLista(opt.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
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
              </div>

              {/* BLOCO C: DECISÃO DE LISTA (REGRA LEGAL + REPOSIÇÃO + IA) */}
              {analiseCargo && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 max-w-3xl">
                      <p className="text-xs font-medium text-slate-500 tabular-nums">
                        Ordem legal do cargo · Próxima vaga:{' '}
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
                      <h3 className="text-lg font-bold text-slate-900">
                        Lista da vez:{' '}
                        <span className="text-blue-900">
                          {LABEL_LISTA_CONVOCACAO[analiseCargo.listaEfetiva]}
                        </span>
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {analiseCargo.motivoDeterministico}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={consultandoIa}
                        onClick={() => void handleConsultarIA()}
                        className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                      >
                        {consultandoIa ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Bot className="w-4 h-4" />
                        )}
                        <span>{consultandoIa ? 'Analisando com IA...' : 'Validar ordem com IA'}</span>
                      </button>

                      {analiseCargo.proximoRecomendado && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleAdicionarAoLote(
                                analiseCargo.proximoRecomendado!,
                                analiseCargo.listaEfetiva
                              )
                            }
                            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <UserPlus className="w-4 h-4" />
                            <span>
                              Adicionar próximo ({proximoHorarioLivreAtual})
                            </span>
                          </button>

                          <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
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
                              className="w-14 min-h-[40px] px-2 text-sm text-center font-semibold text-slate-900 border-r border-slate-200 tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleMontarLoteAutomatico(qtdLoteAuto)}
                              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-blue-900 hover:bg-blue-50 transition-colors whitespace-nowrap"
                            >
                              <ListPlus className="w-4 h-4" />
                              <span>Montar lote (1 clique)</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-slate-200">
                    <div className="lg:col-span-5 space-y-1">
                      <p className="text-xs font-medium text-slate-500">
                        Próximo candidato disponível (já exclui convocados anteriores)
                      </p>
                      {analiseCargo.proximoRecomendado ? (
                        <>
                          <p className="text-sm font-bold text-slate-900">
                            {analiseCargo.proximoRecomendado.nome}
                          </p>
                          <p className="text-xs text-slate-600 tabular-nums">
                            CPF {analiseCargo.proximoRecomendado.cpfMascarado} ·{' '}
                            {analiseCargo.listaEfetiva === 'cota_racial'
                              ? `${analiseCargo.proximoRecomendado.posicaoCotaRacial}º Cota Racial`
                              : analiseCargo.listaEfetiva === 'pcd'
                                ? `${analiseCargo.proximoRecomendado.posicaoPcd}º PcD`
                                : `${analiseCargo.proximoRecomendado.posicaoAmpla ?? '-'}º Ampla Concorrência`}
                            {analiseCargo.proximoRecomendado.telefone
                              ? ` · Tel: ${analiseCargo.proximoRecomendado.telefone}`
                              : ''}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-amber-800">
                          Não há candidatos remanescentes aguardando convocação neste cargo.
                        </p>
                      )}
                    </div>

                    <div className="lg:col-span-7 grid grid-cols-3 gap-4 tabular-nums">
                      <div>
                        <p className="text-xs text-slate-500">Ampla (A.C.)</p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">
                          {analiseCargo.disponiveisAmpla.length} remanescentes
                        </p>
                        <p className="text-xs text-slate-500">
                          {analiseCargo.chamadosAmpla} ativos ·{' '}
                          {analiseCargo.desistentesOuAusentesAmpla} aus./des.
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Cota Racial (20%)</p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">
                          {analiseCargo.disponiveisCota.length} remanescentes
                        </p>
                        <p className="text-xs text-slate-500">
                          {analiseCargo.chamadosCota} ativos ·{' '}
                          {analiseCargo.desistentesOuAusentesCota} aus./des.
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">PcD (5%)</p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">
                          {analiseCargo.disponiveisPcd.length} remanescentes
                        </p>
                        <p className="text-xs text-slate-500">
                          {analiseCargo.chamadosPcd} ativos ·{' '}
                          {analiseCargo.desistentesOuAusentesPcd} aus./des.
                        </p>
                      </div>
                    </div>
                  </div>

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
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-blue-900 inline-flex items-center gap-1.5">
                          <Bot className="w-4 h-4" />
                          Parecer da IA: {parecerIa.tituloDecisao}
                        </p>
                        <span className="text-xs font-semibold text-slate-700">
                          Lista sugerida: {LABEL_LISTA_CONVOCACAO[parecerIa.listaRecomendada]}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">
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
                </div>
              )}

              {/* BLOCO D: TABELA ESCALÁVEL DE CANDIDATOS DO CARGO */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Candidatos — {cargoSelecionado || 'Selecione um cargo'}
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
                        className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 tabular-nums"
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
                  <PastaFotosBar compact />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                        <th className="py-2.5 px-4 text-right">A.C.</th>
                        <th className="py-2.5 px-3 text-right">Cota</th>
                        <th className="py-2.5 px-3 text-right">PcD</th>
                        <th className="py-2.5 px-4">Candidato</th>
                        <th className="py-2.5 px-4">Contato</th>
                        <th className="py-2.5 px-4">Situação / Último Evento</th>
                        <th className="py-2.5 px-4 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {candidatosFiltrados.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 px-4 text-center text-sm text-slate-500">
                            Nenhum candidato encontrado com os filtros aplicados.
                          </td>
                        </tr>
                      ) : (
                        (limiteExibicaoLista === 0
                          ? candidatosFiltrados
                          : candidatosFiltrados.slice(0, limiteExibicaoLista)
                        ).map((cand) => {
                          const jaNoLote = Boolean(cand.id && idsNoLote.has(cand.id));
                          const ehRecomendado = analiseCargo?.proximoRecomendado?.id === cand.id;
                          return (
                            <tr
                              key={cand.id || cand.cpf}
                              className={`hover:bg-slate-50/80 ${
                                ehRecomendado ? 'bg-blue-50/40' : ''
                              }`}
                            >
                              <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-800">
                                {cand.posicaoAmpla ?? '-'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-800">
                                {cand.posicaoCotaRacial ?? '-'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-800">
                                {cand.posicaoPcd ?? '-'}
                              </td>
                              <td className="py-2.5 px-4">
                                <div className="flex items-center gap-2.5">
                                  <CandidatePhotoAvatar
                                    candidato={cand}
                                    size="sm"
                                    onOpenViewer={() => setCandFotoViewer(cand)}
                                  />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-900 text-xs sm:text-sm">
                                      {cand.nome}
                                    </p>
                                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                                      {cand.cpfMascarado}
                                      {ehRecomendado ? ' · Próximo recomendado' : ''}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-4 text-xs text-slate-600">
                                <p className="tabular-nums">{cand.telefone || 'Sem telefone'}</p>
                                <p className="text-slate-400 truncate max-w-[180px]">
                                  {cand.email || 'Sem e-mail'}
                                </p>
                              </td>
                              <td className="py-2.5 px-4 text-xs">
                                <p
                                  className={`font-medium ${
                                    cand.status === 'nao_compareceu' || cand.status === 'desistente'
                                      ? 'text-red-700'
                                      : cand.convocado
                                        ? 'text-blue-900'
                                        : 'text-slate-700'
                                  }`}
                                >
                                  {STATUS_LABELS[cand.status] || cand.status}
                                </p>
                                {cand.eventoComparecimento && (
                                  <p className="text-[11px] text-slate-500">
                                    {cand.eventoComparecimento}
                                  </p>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right">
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
              </div>

              {/* BLOCO E: LOTE DE CONVOCAÇÃO & EMISSÃO COMPLETA */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Lote de Convocação &amp; Emissão Completa ({lote.length} selecionado
                      {lote.length === 1 ? '' : 's'})
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Horários calculados automaticamente sem sobrepor candidatos já agendados no
                      mesmo dia. Ao efetivar, o processo da secretaria vinculado recebe baixa
                      automática.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={lote.length === 0 || gerandoPdfPublicidade}
                      onClick={() => void handleBaixarPdfPublicidade()}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {gerandoPdfPublicidade ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileText className="w-4 h-4 text-blue-900" />
                      )}
                      <span>PDF Publicidade</span>
                    </button>

                    <button
                      type="button"
                      disabled={lote.length === 0 || gerandoPdfTelegrama}
                      onClick={() => void handleBaixarTelegramas(lote)}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {gerandoPdfTelegrama ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileDown className="w-4 h-4 text-amber-800" />
                      )}
                      <span>Telegramas Correios (PDF)</span>
                    </button>

                    <button
                      type="button"
                      disabled={lote.length === 0 || preparandoPmrc}
                      onClick={() => void handleIntegrarPublicidadeDocsPmrc(false)}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {preparandoPmrc ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>Enviar ao Docs PMRC</span>
                    </button>

                    <button
                      type="button"
                      disabled={lote.length === 0 || preparandoPmrc}
                      onClick={() => void handleIntegrarPublicidadeDocsPmrc(true)}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                    >
                      <FileJson className="w-4 h-4 text-slate-600" />
                      <span>Exportar (.pmrc.json)</span>
                    </button>

                    <button
                      type="button"
                      disabled={lote.length === 0 || efetivandoLote}
                      onClick={() => void handleEfetivarLote()}
                      className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {efetivandoLote ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>{efetivandoLote ? 'Efetivando...' : 'Efetivar Lote no SGRH'}</span>
                    </button>
                  </div>
                </div>

                {/* Barra de Dia e Hora do Lote */}
                <div className="px-5 py-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Data Publicação
                    </label>
                    <input
                      type="date"
                      value={dataPublicacaoIso}
                      onChange={(e) => setDataPublicacaoIso(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Dia Comparecimento
                    </label>
                    <input
                      type="date"
                      value={dataComparecimentoIso}
                      onChange={(e) => setDataComparecimentoIso(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Hora Base
                    </label>
                    <input
                      type="time"
                      value={horaInicial}
                      onChange={(e) => setHoraInicial(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Intervalo (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={intervaloMinutos}
                      onChange={(e) => setIntervaloMinutos(Math.max(1, Number(e.target.value) || 10))}
                      className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Nº Publicação
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: 014"
                      value={numeroPublicacao}
                      onChange={(e) => setNumeroPublicacao(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Secretaria Padrão
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Saúde"
                      value={secretariaPadrao}
                      onChange={(e) => setSecretariaPadrao(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Processo SEI
                    </label>
                    <input
                      type="text"
                      placeholder="NUP / SEI"
                      value={seiPadrao}
                      onChange={(e) => setSeiPadrao(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={lote.length === 0}
                      onClick={handleRecalcularHorariosLote}
                      className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-blue-900 bg-white border border-blue-300 hover:bg-blue-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                      <span>Aplicar grade</span>
                    </button>
                  </div>
                </div>

                {loteEfetivadoInfo && (
                  <div className="px-5 py-3 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      Lote salvo no SGRH ({loteEfetivadoInfo.total} candidato(s) convocados
                      {loteEfetivadoInfo.processos > 0
                        ? ` · ${loteEfetivadoInfo.processos} processo(s) de secretaria atualizado(s)`
                        : ''}
                      {' '}· Publicidade arquivada na Central de Documentos). Baixe os PDFs e envie
                      WhatsApp/E-mail abaixo.
                    </span>
                  </div>
                )}

                {lote.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Clique em <strong>Adicionar próximo</strong> no card da ordem legal ou selecione
                    candidatos na tabela acima para montar a convocação do dia.
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/40 text-xs font-semibold text-slate-500">
                            <th className="py-2.5 px-4">Candidato / Cargo</th>
                            <th className="py-2.5 px-3">Lista &amp; Pos.</th>
                            <th className="py-2.5 px-3">Data</th>
                            <th className="py-2.5 px-3">Hora</th>
                            <th className="py-2.5 px-3">Texto Situação (no PDF)</th>
                            <th className="py-2.5 px-3">Secretaria / SEI</th>
                            <th className="py-2.5 px-3">Envios</th>
                            <th className="py-2.5 px-3 text-right">Remover</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {lote.map((item) => {
                            const cid = item.candidato.id || item.candidato.cpf;
                            const selecionado = itemFocado?.candidato.id === item.candidato.id;
                            const env = controleEnvios[cid] ?? {
                              whatsapp: false,
                              email: false,
                              telegrama: false,
                            };
                            return (
                              <tr
                                key={cid}
                                onClick={() =>
                                  item.candidato.id && setItemFocadoId(item.candidato.id)
                                }
                                className={`cursor-pointer ${
                                  selecionado ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                                }`}
                              >
                                <td className="py-2.5 px-4">
                                  <p className="font-semibold text-slate-900 text-xs">
                                    {item.candidato.nome}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {item.candidato.cargoNome}
                                  </p>
                                </td>
                                <td
                                  className="py-2.5 px-3"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <select
                                    aria-label={`Lista de convocação de ${item.candidato.nome}`}
                                    value={item.listaUsada}
                                    onChange={(e) =>
                                      item.candidato.id &&
                                      handleAtualizarItemLote(item.candidato.id, {
                                        listaUsada: e.target.value as ListaConvocacao,
                                      })
                                    }
                                    className="min-h-[34px] px-2 text-xs border border-slate-300 rounded-md bg-white tabular-nums"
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
                                </td>
                                <td
                                  className="py-2.5 px-3"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="date"
                                    value={item.dataComparecimentoIso}
                                    onChange={(e) =>
                                      item.candidato.id &&
                                      handleAtualizarItemLote(item.candidato.id, {
                                        dataComparecimentoIso: e.target.value,
                                      })
                                    }
                                    className="min-h-[34px] px-2 text-xs border border-slate-300 rounded-md bg-white tabular-nums"
                                  />
                                </td>
                                <td
                                  className="py-2.5 px-3"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="time"
                                    value={item.horaComparecimento}
                                    onChange={(e) =>
                                      item.candidato.id &&
                                      handleAtualizarItemLote(item.candidato.id, {
                                        horaComparecimento: e.target.value,
                                      })
                                    }
                                    className="min-h-[34px] px-2 text-xs border border-slate-300 rounded-md bg-white tabular-nums"
                                  />
                                </td>
                                <td
                                  className="py-2.5 px-3"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="text"
                                    value={item.situacaoTexto}
                                    onChange={(e) =>
                                      item.candidato.id &&
                                      handleAtualizarItemLote(item.candidato.id, {
                                        situacaoTexto: e.target.value,
                                      })
                                    }
                                    className="w-52 min-h-[34px] px-2.5 text-xs border border-slate-300 rounded-md bg-white"
                                  />
                                </td>
                                <td
                                  className="py-2.5 px-3 space-y-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="text"
                                    placeholder="Secretaria"
                                    value={item.secretariaDestino}
                                    onChange={(e) =>
                                      item.candidato.id &&
                                      handleAtualizarItemLote(item.candidato.id, {
                                        secretariaDestino: e.target.value,
                                      })
                                    }
                                    className="w-36 min-h-[30px] px-2 text-xs border border-slate-300 rounded bg-white block"
                                  />
                                  <input
                                    type="text"
                                    placeholder="SEI"
                                    value={item.seiNup}
                                    onChange={(e) =>
                                      item.candidato.id &&
                                      handleAtualizarItemLote(item.candidato.id, {
                                        seiNup: e.target.value,
                                      })
                                    }
                                    className="w-36 min-h-[30px] px-2 text-xs border border-slate-300 rounded bg-white block"
                                  />
                                </td>
                                <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                                  <span
                                    className={
                                      env.whatsapp ? 'text-emerald-700 font-semibold' : ''
                                    }
                                  >
                                    WA {env.whatsapp ? '✓' : '·'}
                                  </span>{' '}
                                  <span
                                    className={env.email ? 'text-emerald-700 font-semibold' : ''}
                                  >
                                    E-mail {env.email ? '✓' : '·'}
                                  </span>{' '}
                                  <span
                                    className={
                                      env.telegrama ? 'text-emerald-700 font-semibold' : ''
                                    }
                                  >
                                    Tel {env.telegrama ? '✓' : '·'}
                                  </span>
                                </td>
                                <td
                                  className="py-2.5 px-3 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    aria-label={`Remover ${item.candidato.nome} do lote`}
                                    onClick={() =>
                                      item.candidato.id && handleRemoverDoLote(item.candidato.id)
                                    }
                                    className="p-2 text-slate-400 hover:text-red-700 rounded-md"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="px-5 py-3 bg-slate-50/50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                      <div className="flex items-center gap-3">
                        <span className="font-medium text-slate-700">
                          Tipo de provimento do lote:
                        </span>
                        <div className="inline-flex rounded-md bg-slate-200/70 p-0.5">
                          {(
                            [
                              { id: 'efetiva', label: 'Efetiva (Concurso)' },
                              { id: 'temporaria', label: 'Temporária (PSS)' },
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
                      </div>
                      <span className="tabular-nums">
                        Publicação datada de <strong>{formatarDataBR(dataPublicacaoIso)}</strong>
                      </span>
                    </div>

                    {itemFocado && (
                      <PainelComunicacaoCandidato
                        item={itemFocado}
                        editalParams={paramsEdital}
                        dataPublicacaoIso={dataPublicacaoIso}
                        aba={abaComunicacao}
                        onChangeAba={setAbaComunicacao}
                        controle={
                          controleEnvios[itemFocado.candidato.id || itemFocado.candidato.cpf] ?? {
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
    <div className="border-t border-slate-200 p-5 space-y-4 bg-slate-50/40">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Envio individual do candidato selecionado na fila
          </p>
          <h4 className="text-sm font-bold text-slate-900">
            {item.candidato.nome} ·{' '}
            <span className="font-normal text-slate-600">{item.candidato.cargoNome}</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Tel: {item.candidato.telefone || 'não informado'} · E-mail:{' '}
            {item.candidato.email || 'não informado'} · Endereço:{' '}
            {item.candidato.endereco || 'não informado'}
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 self-start">
          {(
            [
              { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare, ok: controle.whatsapp },
              { id: 'email', label: 'E-mail', icon: Mail, ok: controle.email },
              { id: 'telegrama', label: 'Telegrama ECT', icon: Send, ok: controle.telegrama },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeAba(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  aba === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.ok && <Check className="w-3 h-3 text-emerald-700" />}
              </button>
            );
          })}
        </div>
      </div>

      {aba === 'whatsapp' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onMarcarCanal('whatsapp', true)}
                className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Abrir no WhatsApp</span>
              </a>
            ) : (
              <span className="text-xs text-amber-800">
                Telefone ausente no cadastro — copie a mensagem abaixo para enviar manualmente.
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleCopiar(msgWhatsapp, 'Texto do WhatsApp', 'whatsapp')}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar mensagem</span>
            </button>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 ml-auto cursor-pointer select-none">
              <input
                type="checkbox"
                checked={controle.whatsapp}
                onChange={(e) => onMarcarCanal('whatsapp', e.target.checked)}
                className="rounded border-slate-300"
              />
              Marcar WhatsApp como enviado
            </label>
          </div>
          <pre className="bg-white border border-slate-200 rounded-lg p-4 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto">
            {msgWhatsapp}
          </pre>
        </div>
      )}

      {aba === 'email' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {emailDados.mailtoUrl ? (
              <a
                href={emailDados.mailtoUrl}
                onClick={() => onMarcarCanal('email', true)}
                className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Abrir no cliente de E-mail</span>
              </a>
            ) : (
              <span className="text-xs text-amber-800">
                E-mail ausente no cadastro — copie o assunto e corpo abaixo.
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
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar assunto e corpo</span>
            </button>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 ml-auto cursor-pointer select-none">
              <input
                type="checkbox"
                checked={controle.email}
                onChange={(e) => onMarcarCanal('email', e.target.checked)}
                className="rounded border-slate-300"
              />
              Marcar E-mail como enviado
            </label>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 max-h-64 overflow-y-auto">
            <p className="text-xs font-semibold text-slate-900 pb-2 border-b border-slate-200">
              Assunto: {emailDados.assunto}
            </p>
            <pre className="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
              {emailDados.corpo}
            </pre>
          </div>
        </div>
      )}

      {aba === 'telegrama' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBaixarTelegramaIndividual}
              className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Baixar Telegrama Pré-Pago (PDF)</span>
            </button>
            <button
              type="button"
              onClick={onEnviarTelegramaDocsPmrc}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enviar ao Docs PMRC</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopiar(textoTelegrama, 'Texto do Telegrama', 'telegrama')}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar texto do Telegrama</span>
            </button>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 ml-auto cursor-pointer select-none">
              <input
                type="checkbox"
                checked={controle.telegrama}
                onChange={(e) => onMarcarCanal('telegrama', e.target.checked)}
                className="rounded border-slate-300"
              />
              Marcar Telegrama como emitido
            </label>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <p className="text-xs text-slate-500">
              Destinatário:{' '}
              <strong className="text-slate-800">{item.candidato.nome.toUpperCase()}</strong> ·
              Serviço especial marcado:{' '}
              <strong className="text-slate-800">Pedido de Confirmação (AR)</strong>
            </p>
            <p className="text-xs font-mono text-slate-900 leading-relaxed">{textoTelegrama}</p>
          </div>
        </div>
      )}
    </div>
  );
}
