import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileDown,
  FileText,
  FolderPlus,
  Landmark,
  Link2,
  Loader2,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserMinus,
  X,
} from 'lucide-react';
import type {
  Candidato,
  EtapaTramitacaoDesistencia,
  FormaDesistencia,
  LoteDesistencia,
  MomentoDesistencia,
} from '../types/database.ts';
import {
  carregarParametrosEdital,
  type SolicitacaoComItens,
} from '../services/convocacaoEngine.ts';
import { gerarPdfTermoDesistencia } from '../services/convocacaoPdfEngine.ts';
import {
  adicionarCandidatoAoLoteDesistencia,
  atualizarTramitacaoLoteDesistencia,
  criarLoteDesistenciaPorEdital,
  ETAPA_TRAMITACAO_LABELS,
  ETAPAS_TRAMITACAO_ORDEM,
  excluirLoteDesistencia,
  FORMA_DESISTENCIA_LABELS,
  formatarClassificacaoCandidato,
  gerarPdfMemorandoLoteDesistencia,
  localizarVinculoProcessoCandidato,
  MOMENTO_DESISTENCIA_LABELS,
  MOTIVOS_DESISTENCIA_RAPIDOS,
  registrarDesistenciaEstruturada,
  removerCandidatoDoLoteDesistencia,
  vincularSubstitutoAoDesistente,
} from '../services/desistenciasEngine.ts';
import { formatarDataBR, hojeISO } from '../services/domainRules.ts';
import type { PmrcBridgeDraftInput } from '../services/docsPmrcBridge.ts';

interface DesistentesLotesPanelProps {
  candidatos: Candidato[];
  solicitacoes: SolicitacaoComItens[];
  lotesDesistencia: LoteDesistencia[];
  editalSelecionado: string;
  onLotesChange: (novos: LoteDesistencia[]) => void;
  onReload: () => Promise<void>;
  onOpenDocsPmrc: (draft: PmrcBridgeDraftInput) => void;
  onConvocarSubstituto: (target: {
    editalCodigo: string;
    cargoNome: string;
    solicitacaoId?: string;
    itemSolicitacaoId?: string;
    desistenteOrigem?: Candidato;
  }) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

function baixarBlobLocal(blob: Blob, nomeArquivo: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const PROXIMA_ETAPA_MAP: Partial<
  Record<
    EtapaTramitacaoDesistencia,
    { etapa: EtapaTramitacaoDesistencia; botao: string }
  >
> = {
  montagem_drh: {
    etapa: 'memorando_emitido',
    botao: 'Marcar Memorando / Processo aberto',
  },
  memorando_emitido: {
    etapa: 'tramitando_sma',
    botao: 'Encaminhar para SMA',
  },
  tramitando_sma: {
    etapa: 'gabinete_prefeito',
    botao: 'Encaminhar ao Gabinete do Prefeito',
  },
};

export function DesistentesLotesPanel({
  candidatos,
  solicitacoes,
  lotesDesistencia,
  editalSelecionado,
  onLotesChange,
  onReload,
  onOpenDocsPmrc,
  onConvocarSubstituto,
  onNotify,
}: DesistentesLotesPanelProps) {
  const [subAba, setSubAba] = useState<'fila' | 'lotes'>('fila');

  // Filtros da Fila de Desistentes
  const [buscaFila, setBuscaFila] = useState('');
  const [filtroEdital, setFiltroEdital] = useState<string>(editalSelecionado || 'todos');
  const [filtroSituacaoDecreto, setFiltroSituacaoDecreto] = useState<
    'sem_lote' | 'em_tramitacao' | 'com_decreto' | 'todos'
  >('sem_lote');
  const [selecionadosIds, setSelecionadosIds] = useState<Set<string>>(new Set());

  // Criação rápida de lote a partir da seleção
  const [criandoLote, setCriandoLote] = useState(false);
  const [loteDataInput, setLoteDataInput] = useState(hojeISO());
  const [loteMemoInput, setLoteMemoInput] = useState('');
  const [loteProcInput, setLoteProcInput] = useState('');
  const [loteObsInput, setLoteObsInput] = useState('');

  // Filtros e estado da aba de Lotes & Tramitação
  const [filtroEtapaLote, setFiltroEtapaLote] = useState<'todas' | EtapaTramitacaoDesistencia>(
    'todas'
  );
  const [loteExpandidoId, setLoteExpandidoId] = useState<string | null>(null);
  const [loteBusyId, setLoteBusyId] = useState<string | null>(null);
  const [confirmExcluirLoteId, setConfirmExcluirLoteId] = useState<string | null>(null);

  // Edição inline de Memorando / Processo SEI no lote
  const [editMetaLoteId, setEditMetaLoteId] = useState<string | null>(null);
  const [editMemoVal, setEditMemoVal] = useState('');
  const [editProcVal, setEditProcVal] = useState('');

  // Formulário inline de Conclusão com Decreto do Prefeito
  const [decretoLoteId, setDecretoLoteId] = useState<string | null>(null);
  const [decretoNumInput, setDecretoNumInput] = useState('');
  const [decretoDataInput, setDecretoDataInput] = useState(hojeISO());
  const [decretoDoInput, setDecretoDoInput] = useState('');
  const [decretoObsInput, setDecretoObsInput] = useState('');

  // Modal de Registro Rápido de Desistência (na convocação ou após comparecimento)
  const [modalRegAberto, setModalRegAberto] = useState(false);
  const [buscaCandReg, setBuscaCandReg] = useState('');
  const [candRegSelecionado, setCandRegSelecionado] = useState<Candidato | null>(null);
  const [regData, setRegData] = useState(hojeISO());
  const [regMomento, setRegMomento] = useState<MomentoDesistencia>('convocacao');
  const [regForma, setRegForma] = useState<FormaDesistencia>('balcao_termo');
  const [regMotivo, setRegMotivo] = useState('');
  const [regTermoAssinado, setRegTermoAssinado] = useState(true);
  const [regDevolverVaga, setRegDevolverVaga] = useState(true);
  const [regIncluirLoteDia, setRegIncluirLoteDia] = useState(true);
  const [regBaixarTermoPdf, setRegBaixarTermoPdf] = useState(true);
  const [salvandoReg, setSalvandoReg] = useState(false);

  // Modal rápido de vincular substituto já convocado
  const [candVincularSubst, setCandVincularSubst] = useState<Candidato | null>(null);
  const [substSelecionadoId, setSubstSelecionadoId] = useState('');
  const [salvandoSubst, setSalvandoSubst] = useState(false);

  // Adicionar desistente pendente em um lote aberto
  const [addCandLoteId, setAddCandLoteId] = useState<string | null>(null);
  const [addCandSelecionadoId, setAddCandSelecionadoId] = useState('');

  // Mapa rápido de lotes por ID
  const mapaLotes = useMemo(() => {
    const m = new Map<string, LoteDesistencia>();
    for (const l of lotesDesistencia) m.set(l.id, l);
    return m;
  }, [lotesDesistencia]);

  // Mapa rápido candidatoId -> lote mais recente que o contém
  const mapaCandParaLote = useMemo(() => {
    const m = new Map<string, LoteDesistencia>();
    for (const l of lotesDesistencia) {
      for (const cid of l.candidatoIds) {
        if (!m.has(cid)) m.set(cid, l);
      }
    }
    return m;
  }, [lotesDesistencia]);

  // Lista de editais presentes entre desistentes/lotes/convocados
  const editaisUnicos = useMemo(() => {
    const s = new Set<string>();
    if (editalSelecionado) s.add(editalSelecionado);
    for (const c of candidatos) {
      if (c.editalCodigo) s.add(c.editalCodigo);
    }
    for (const l of lotesDesistencia) {
      if (l.editalCodigo) s.add(l.editalCodigo);
    }
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [candidatos, lotesDesistencia, editalSelecionado]);

  // Todos os candidatos elegíveis à rotina de desistência/decreto
  const todosDesistentesEAusentes = useMemo(() => {
    return candidatos
      .filter(
        (c) =>
          c.status === 'desistente' ||
          c.status === 'nao_compareceu' ||
          c.naoCompareceu === true
      )
      .sort((a, b) => {
        const da = a.desistenciaData || '';
        const db = b.desistenciaData || '';
        if (da !== db) return db.localeCompare(da);
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [candidatos]);

  function obterSituacaoDecretoCandidato(
    c: Candidato
  ): 'com_decreto' | 'em_tramitacao' | 'sem_lote' {
    const lote = (c.desistenciaLoteId ? mapaLotes.get(c.desistenciaLoteId) : undefined) ||
      (c.id ? mapaCandParaLote.get(c.id) : undefined);
    if (c.desistenciaDecretoNumero || lote?.etapaTramitacao === 'decreto_publicado') {
      return 'com_decreto';
    }
    if (lote) return 'em_tramitacao';
    return 'sem_lote';
  }

  // Métricas de topo (respeitam filtro de edital quando selecionado)
  const metricas = useMemo(() => {
    const baseCand =
      filtroEdital === 'todos'
        ? todosDesistentesEAusentes
        : todosDesistentesEAusentes.filter((c) => c.editalCodigo === filtroEdital);
    const baseLotes =
      filtroEdital === 'todos'
        ? lotesDesistencia
        : lotesDesistencia.filter((l) => l.editalCodigo === filtroEdital);

    let semLote = 0;
    let comDecreto = 0;
    let semSubstituto = 0;

    for (const c of baseCand) {
      const sit = obterSituacaoDecretoCandidato(c);
      if (sit === 'sem_lote') semLote++;
      if (sit === 'com_decreto') comDecreto++;
      if (!c.substituidoPorCandidatoId) semSubstituto++;
    }

    const lotesEmTramitacao = baseLotes.filter(
      (l) => l.etapaTramitacao !== 'decreto_publicado'
    ).length;

    return {
      totalDesistentes: baseCand.length,
      semLote,
      lotesEmTramitacao,
      comDecreto,
      semSubstituto,
    };
  }, [todosDesistentesEAusentes, lotesDesistencia, filtroEdital, mapaLotes, mapaCandParaLote]);

  // Lista filtrada da Fila
  const desistentesFiltrados = useMemo(() => {
    const q = buscaFila.trim().toLowerCase();
    return todosDesistentesEAusentes.filter((c) => {
      if (filtroEdital !== 'todos' && c.editalCodigo !== filtroEdital) return false;
      const sit = obterSituacaoDecretoCandidato(c);
      if (filtroSituacaoDecreto !== 'todos' && sit !== filtroSituacaoDecreto) return false;
      if (!q) return true;
      return (
        c.nome.toLowerCase().includes(q) ||
        c.cargoNome.toLowerCase().includes(q) ||
        (c.cpfMascarado || '').toLowerCase().includes(q) ||
        (c.desistenciaMotivo || '').toLowerCase().includes(q) ||
        (c.desistenciaDecretoNumero || '').toLowerCase().includes(q) ||
        (c.desistenciaProcessoNumero || '').toLowerCase().includes(q)
      );
    });
  }, [
    todosDesistentesEAusentes,
    filtroEdital,
    filtroSituacaoDecreto,
    buscaFila,
    mapaLotes,
    mapaCandParaLote,
  ]);

  // Candidatos selecionados para montar lote
  const selecionadosObjetos = useMemo(() => {
    return todosDesistentesEAusentes.filter((c) => c.id && selecionadosIds.has(c.id));
  }, [todosDesistentesEAusentes, selecionadosIds]);

  const editaisNaSelecao = useMemo(() => {
    return Array.from(new Set(selecionadosObjetos.map((c) => c.editalCodigo)));
  }, [selecionadosObjetos]);

  // Lotes filtrados
  const lotesFiltrados = useMemo(() => {
    return lotesDesistencia.filter((l) => {
      if (filtroEdital !== 'todos' && l.editalCodigo !== filtroEdital) return false;
      if (filtroEtapaLote !== 'todas' && l.etapaTramitacao !== filtroEtapaLote) return false;
      return true;
    });
  }, [lotesDesistencia, filtroEdital, filtroEtapaLote]);

  // Candidatos convocados disponíveis para registrar desistência (na convocação OU após comparecimento)
  const candidatosElegiveisRegistro = useMemo(() => {
    const q = buscaCandReg.trim().toLowerCase();
    return candidatos
      .filter((c) => {
        if (!c.id) return false;
        const ativoConv =
          c.status === 'convocado' ||
          c.status === 'compareceu' ||
          c.status === 'documentacao_pendente' ||
          c.status === 'apto_posse' ||
          (c.status === 'desistente' && !c.desistenciaMotivo);
        if (!ativoConv) return false;
        if (filtroEdital !== 'todos' && c.editalCodigo !== filtroEdital) return false;
        if (!q) return true;
        return (
          c.nome.toLowerCase().includes(q) ||
          c.cargoNome.toLowerCase().includes(q) ||
          (c.cpfMascarado || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }, [candidatos, buscaCandReg, filtroEdital]);

  // Candidatos do mesmo cargo/edital elegíveis como substitutos para vinculação manual
  const opcoesSubstitutoParaModal = useMemo(() => {
    if (!candVincularSubst) return [];
    return candidatos
      .filter(
        (c) =>
          c.id &&
          c.id !== candVincularSubst.id &&
          c.editalCodigo === candVincularSubst.editalCodigo &&
          c.cargoNome === candVincularSubst.cargoNome &&
          c.status !== 'desistente' &&
          c.status !== 'nao_compareceu' &&
          c.status !== 'eliminado'
      )
      .sort((a, b) => (a.posicaoAmpla ?? 9999) - (b.posicaoAmpla ?? 9999));
  }, [candVincularSubst, candidatos]);

  function abrirModalRegistro(candPre?: Candidato) {
    setModalRegAberto(true);
    setRegData(hojeISO());
    setRegIncluirLoteDia(true);
    setRegDevolverVaga(true);
    if (candPre) {
      selecionarCandNoModal(candPre);
    } else {
      setCandRegSelecionado(null);
      setBuscaCandReg('');
      setRegMomento('convocacao');
      setRegForma('balcao_termo');
      setRegMotivo('');
      setRegTermoAssinado(true);
      setRegBaixarTermoPdf(true);
    }
  }

  function selecionarCandNoModal(c: Candidato) {
    setCandRegSelecionado(c);
    const jaCompareceu =
      c.compareceu ||
      c.status === 'compareceu' ||
      c.status === 'documentacao_pendente' ||
      c.status === 'apto_posse';
    setRegMomento(jaCompareceu ? 'apos_comparecimento' : 'convocacao');
    setRegForma(jaCompareceu ? 'apos_retirada_portaria' : 'balcao_termo');
    setRegMotivo(c.desistenciaMotivo || '');
    setRegTermoAssinado(c.desistenciaTermoAssinado ?? true);
    setRegBaixarTermoPdf(true);
  }

  async function handleConfirmarRegistroDesistencia(e: React.FormEvent) {
    e.preventDefault();
    if (!candRegSelecionado) {
      onNotify('erro', 'Selecione o candidato para registrar a desistência.');
      return;
    }
    if (!regMotivo.trim()) {
      onNotify('erro', 'Informe o motivo da desistência (será gravado nas observações e no memorando).');
      return;
    }

    setSalvandoReg(true);
    try {
      const vinculo = regDevolverVaga
        ? localizarVinculoProcessoCandidato(candRegSelecionado, solicitacoes)
        : undefined;

      const { loteVinculado, vagaDevolvida } = await registrarDesistenciaEstruturada({
        candidato: candRegSelecionado,
        dataDesistencia: regData,
        momento: regMomento,
        forma: regForma,
        motivo: regMotivo.trim(),
        termoAssinado: regTermoAssinado,
        devolverVagaSolicitacao: vinculo,
        incluirNoLoteDoDia: regIncluirLoteDia,
      });

      if (loteVinculado) {
        const atualizados = [
          loteVinculado,
          ...lotesDesistencia.filter((l) => l.id !== loteVinculado.id),
        ];
        onLotesChange(atualizados);
      }

      if (regBaixarTermoPdf) {
        const edParams = carregarParametrosEdital(candRegSelecionado.editalCodigo);
        const { blob, nomeArquivo } = await gerarPdfTermoDesistencia({
          candidato: candRegSelecionado,
          editalParams: edParams,
          motivo: regMotivo.trim(),
          dataIso: regData,
        });
        baixarBlobLocal(blob, nomeArquivo);
      }

      onNotify(
        'sucesso',
        `Desistência de ${candRegSelecionado.nome} registrada${
          vagaDevolvida && vinculo ? ` (1 vaga devolvida ao proc. ${vinculo.solicitacao.protocolo})` : ''
        }${loteVinculado ? ` e incluída no ${loteVinculado.titulo}` : ''}.`
      );
      setModalRegAberto(false);
      setCandRegSelecionado(null);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar desistência.');
    } finally {
      setSalvandoReg(false);
    }
  }

  function alternarSelecao(id: string) {
    setSelecionadosIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selecionarTodosSemLoteVisiveis() {
    const elegiveis = desistentesFiltrados.filter(
      (c) => c.id && obterSituacaoDecretoCandidato(c) === 'sem_lote'
    );
    if (elegiveis.length === 0) return;
    const todosMarcados = elegiveis.every((c) => selecionadosIds.has(c.id!));
    setSelecionadosIds((prev) => {
      const next = new Set(prev);
      if (todosMarcados) {
        for (const c of elegiveis) next.delete(c.id!);
      } else {
        for (const c of elegiveis) next.add(c.id!);
      }
      return next;
    });
  }

  async function handleMontarLoteSelecionados() {
    if (selecionadosObjetos.length === 0) return;
    setCriandoLote(true);
    try {
      // Agrupa automaticamente por Edital para garantir a regra: 1 lote por edital!
      const porEdital = new Map<string, Candidato[]>();
      for (const c of selecionadosObjetos) {
        const arr = porEdital.get(c.editalCodigo) ?? [];
        arr.push(c);
        porEdital.set(c.editalCodigo, arr);
      }

      const criados: LoteDesistencia[] = [];
      for (const [edCod, grupo] of porEdital.entries()) {
        const novo = await criarLoteDesistenciaPorEdital({
          editalCodigo: edCod,
          dataLote: loteDataInput || hojeISO(),
          candidatos: grupo,
          memorandoNumero: porEdital.size === 1 ? loteMemoInput : undefined,
          processoNumero: porEdital.size === 1 ? loteProcInput : undefined,
          observacoes: loteObsInput,
        });
        criados.push(novo);
      }

      onLotesChange([...criados, ...lotesDesistencia]);
      setSelecionadosIds(new Set());
      setLoteMemoInput('');
      setLoteProcInput('');
      setLoteObsInput('');
      setSubAba('lotes');
      if (criados[0]) setLoteExpandidoId(criados[0].id);

      onNotify(
        'sucesso',
        criados.length === 1
          ? `${criados[0].titulo} criado com ${criados[0].candidatoIds.length} desistente(s). Agora emita o Memorando para abrir o processo.`
          : `${criados.length} lotes criados (separados por edital) com ${selecionadosObjetos.length} desistente(s) no total.`
      );
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao montar lote de desistentes.');
    } finally {
      setCriandoLote(false);
    }
  }

  async function handleEmitirMemorandoLote(
    lote: LoteDesistencia,
    acao: 'pdf' | 'sei' | 'pmrc'
  ) {
    setLoteBusyId(lote.id);
    try {
      const res = await gerarPdfMemorandoLoteDesistencia({
        lote,
        candidatos,
      });

      if (acao === 'pdf') {
        baixarBlobLocal(res.blob, res.nomeArquivo);
        onNotify('sucesso', `Memorando baixado (${res.nomeArquivo}).`);
      } else if (acao === 'sei') {
        await navigator.clipboard.writeText(res.textoSei);
        onNotify('sucesso', 'Texto oficial do Memorando copiado para colar no SEI/processo.');
      } else {
        onOpenDocsPmrc(res.draftPmrc);
      }

      // Se ainda estava em 'montagem_drh', avança automaticamente para 'memorando_emitido'
      if (lote.etapaTramitacao === 'montagem_drh') {
        const atualizado = await atualizarTramitacaoLoteDesistencia({
          lote,
          novaEtapa: 'memorando_emitido',
          candidatosDoLote: candidatos,
        });
        onLotesChange(lotesDesistencia.map((l) => (l.id === atualizado.id ? atualizado : l)));
      }
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar memorando do lote.');
    } finally {
      setLoteBusyId(null);
    }
  }

  async function handleSalvarMetadadosLote(lote: LoteDesistencia) {
    setLoteBusyId(lote.id);
    try {
      const proximaEtapa: EtapaTramitacaoDesistencia =
        lote.etapaTramitacao === 'montagem_drh' && (editMemoVal.trim() || editProcVal.trim())
          ? 'memorando_emitido'
          : lote.etapaTramitacao;

      const atualizado = await atualizarTramitacaoLoteDesistencia({
        lote,
        novaEtapa: proximaEtapa,
        memorandoNumero: editMemoVal.trim(),
        processoNumero: editProcVal.trim(),
        candidatosDoLote: candidatos,
      });
      onLotesChange(lotesDesistencia.map((l) => (l.id === atualizado.id ? atualizado : l)));
      setEditMetaLoteId(null);
      onNotify('sucesso', 'Número do Memorando e Processo atualizados no lote e nos candidatos.');
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao atualizar dados do lote.');
    } finally {
      setLoteBusyId(null);
    }
  }

  async function handleAvancarEtapaLote(
    lote: LoteDesistencia,
    novaEtapa: EtapaTramitacaoDesistencia
  ) {
    setLoteBusyId(lote.id);
    try {
      const atualizado = await atualizarTramitacaoLoteDesistencia({
        lote,
        novaEtapa,
        candidatosDoLote: candidatos,
      });
      onLotesChange(lotesDesistencia.map((l) => (l.id === atualizado.id ? atualizado : l)));
      onNotify('sucesso', `${lote.titulo} atualizado para "${ETAPA_TRAMITACAO_LABELS[novaEtapa]}".`);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao avançar tramitação do lote.');
    } finally {
      setLoteBusyId(null);
    }
  }

  async function handleConcluirLoteComDecreto(lote: LoteDesistencia) {
    if (!decretoNumInput.trim()) {
      onNotify('erro', 'Informe o número do Decreto do Prefeito (ex.: Decreto nº 2.150/2026).');
      return;
    }
    setLoteBusyId(lote.id);
    try {
      const atualizado = await atualizarTramitacaoLoteDesistencia({
        lote,
        novaEtapa: 'decreto_publicado',
        decretoNumero: decretoNumInput.trim(),
        decretoData: decretoDataInput || hojeISO(),
        decretoDiarioOficial: decretoDoInput.trim() || undefined,
        observacaoEtapa: decretoObsInput.trim() || undefined,
        candidatosDoLote: candidatos,
      });
      onLotesChange(lotesDesistencia.map((l) => (l.id === atualizado.id ? atualizado : l)));
      setDecretoLoteId(null);
      setDecretoNumInput('');
      setDecretoDoInput('');
      setDecretoObsInput('');
      onNotify(
        'sucesso',
        `Lote concluído com ${atualizado.decretoNumero}! Decreto anotado automaticamente em ${atualizado.candidatoIds.length} candidato(s).`
      );
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar Decreto no lote.');
    } finally {
      setLoteBusyId(null);
    }
  }

  async function handleAdicionarCandidatoNoLote(lote: LoteDesistencia) {
    const cand = candidatos.find((c) => c.id === addCandSelecionadoId);
    if (!cand) return;
    setLoteBusyId(lote.id);
    try {
      const atualizado = await adicionarCandidatoAoLoteDesistencia(lote, cand);
      onLotesChange(lotesDesistencia.map((l) => (l.id === atualizado.id ? atualizado : l)));
      setAddCandLoteId(null);
      setAddCandSelecionadoId('');
      onNotify('sucesso', `${cand.nome} adicionado(a) ao ${lote.titulo}.`);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao adicionar candidato ao lote.');
    } finally {
      setLoteBusyId(null);
    }
  }

  async function handleRemoverCandidatoDoLote(lote: LoteDesistencia, candidatoId: string) {
    setLoteBusyId(lote.id);
    try {
      const atualizado = await removerCandidatoDoLoteDesistencia(lote, candidatoId);
      onLotesChange(lotesDesistencia.map((l) => (l.id === atualizado.id ? atualizado : l)));
      onNotify('info', 'Candidato removido deste lote e retornado para a fila "Sem lote".');
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao remover candidato do lote.');
    } finally {
      setLoteBusyId(null);
    }
  }

  async function handleExcluirLote(lote: LoteDesistencia) {
    setLoteBusyId(lote.id);
    try {
      const restantes = await excluirLoteDesistencia(lote);
      onLotesChange(restantes);
      setConfirmExcluirLoteId(null);
      onNotify('sucesso', `${lote.titulo} excluído.`);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao excluir lote.');
    } finally {
      setLoteBusyId(null);
    }
  }

  async function handleConfirmarVinculoSubstituto() {
    if (!candVincularSubst || !substSelecionadoId) return;
    const subst = candidatos.find((c) => c.id === substSelecionadoId);
    if (!subst) return;
    setSalvandoSubst(true);
    try {
      await vincularSubstitutoAoDesistente({
        desistente: candVincularSubst,
        substituto: subst,
      });
      onNotify(
        'sucesso',
        `Substituição registrada: ${subst.nome} vinculado(a) à vaga de ${candVincularSubst.nome}.`
      );
      setCandVincularSubst(null);
      setSubstSelecionadoId('');
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao vincular substituto.');
    } finally {
      setSalvandoSubst(false);
    }
  }

  async function handleBaixarTermoIndividual(c: Candidato) {
    try {
      const edParams = carregarParametrosEdital(c.editalCodigo);
      const { blob, nomeArquivo } = await gerarPdfTermoDesistencia({
        candidato: c,
        editalParams: edParams,
        motivo: c.desistenciaMotivo,
        dataIso: c.desistenciaData || hojeISO(),
      });
      baixarBlobLocal(blob, nomeArquivo);
      onNotify('sucesso', `Termo de Desistência baixado (${nomeArquivo}).`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar Termo de Desistência.');
    }
  }

  const semLoteVisiveisCount = useMemo(
    () =>
      desistentesFiltrados.filter(
        (c) => c.id && obterSituacaoDecretoCandidato(c) === 'sem_lote'
      ).length,
    [desistentesFiltrados, mapaLotes, mapaCandParaLote]
  );

  return (
    <div className="space-y-5">
      {/* Cabeçalho Operacional + Ação Principal */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              Desistentes, Lotes por Edital &amp; Tramitação de Decreto
            </h2>
            <p className="text-xs text-slate-600 max-w-3xl">
              Registre desistências na convocação ou após comparecimento preservando o histórico,
              monte lotes diários por edital, emita o memorando de abertura de processo e acompanhe
              a tramitação DRH → SMA → Gabinete do Prefeito até o Decreto publicado.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => abrirModalRegistro()}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Registrar Desistência
            </button>
          </div>
        </div>

        {/* Faixa de Métricas — Tabular Numerals, Hairline Dividers */}
        <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Aguardando Lote</p>
            <p className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
              {metricas.semLote}
            </p>
            <p className="text-[11px] text-slate-500">Sem memorando/processo ainda</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Lotes em Tramitação</p>
            <p className="text-xl font-bold text-blue-900 tabular-nums mt-0.5">
              {metricas.lotesEmTramitacao}
            </p>
            <p className="text-[11px] text-slate-500">DRH, SMA ou Gabinete do Prefeito</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Conclusos c/ Decreto</p>
            <p className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
              {metricas.comDecreto}
            </p>
            <p className="text-[11px] text-slate-500">Decreto do Prefeito anotado</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Sem Substituto Vinculado</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {metricas.semSubstituto}
            </p>
            <p className="text-[11px] text-slate-500">
              De {metricas.totalDesistentes} desistente(s)/ausente(s)
            </p>
          </div>
        </div>
      </div>

      {/* Barra de Navegação Interna + Filtro de Edital */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubAba('fila')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              subAba === 'fila'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserMinus className="w-3.5 h-3.5" />
            Fila de Desistentes ({metricas.totalDesistentes})
          </button>
          <button
            type="button"
            onClick={() => setSubAba('lotes')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              subAba === 'lotes'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            Lotes &amp; Tramitação de Decreto ({lotesFiltrados.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filtroEdital}
            onChange={(e) => {
              setFiltroEdital(e.target.value);
              setSelecionadosIds(new Set());
            }}
            aria-label="Filtrar por edital"
            className="min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 max-w-[280px]"
          >
            <option value="todos">Todos os editais</option>
            {editaisUnicos.map((ed) => (
              <option key={ed} value={ed}>
                {ed}
              </option>
            ))}
          </select>

          {subAba === 'fila' ? (
            <select
              value={filtroSituacaoDecreto}
              onChange={(e) =>
                setFiltroSituacaoDecreto(
                  e.target.value as 'sem_lote' | 'em_tramitacao' | 'com_decreto' | 'todos'
                )
              }
              aria-label="Filtrar por situação do decreto"
              className="min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="sem_lote">Aguardando Lote</option>
              <option value="em_tramitacao">Em Tramitação</option>
              <option value="com_decreto">Conclusos (Com Decreto)</option>
              <option value="todos">Todas as situações</option>
            </select>
          ) : (
            <select
              value={filtroEtapaLote}
              onChange={(e) =>
                setFiltroEtapaLote(e.target.value as 'todas' | EtapaTramitacaoDesistencia)
              }
              aria-label="Filtrar lotes por etapa"
              className="min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="todas">Todas as etapas</option>
              {ETAPAS_TRAMITACAO_ORDEM.map((et) => (
                <option key={et.id} value={et.id}>
                  {et.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* SUB-ABA 1: FILA DE DESISTENTES & MONTAGEM DO LOTE DO DIA            */}
      {/* =================================================================== */}
      {subAba === 'fila' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={buscaFila}
                onChange={(e) => setBuscaFila(e.target.value)}
                placeholder="Buscar por nome, cargo, motivo, processo ou decreto..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {semLoteVisiveisCount > 0 && (
                <button
                  type="button"
                  onClick={selecionarTodosSemLoteVisiveis}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  Selecionar sem lote ({semLoteVisiveisCount})
                </button>
              )}
              <span className="text-xs text-slate-500 tabular-nums">
                {desistentesFiltrados.length} registro(s)
              </span>
            </div>
          </div>

          {/* Barra contextual: Montar Lote de Desistentes do Dia */}
          {selecionadosObjetos.length > 0 && (
            <div className="p-4 border-b border-blue-200 bg-blue-50/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-900">
                  <strong className="tabular-nums">
                    {selecionadosObjetos.length} desistente(s) selecionado(s)
                  </strong>
                  <span className="text-slate-500"> · </span>
                  <span className="text-slate-700">
                    {editaisNaSelecao.length === 1
                      ? `Edital: ${editaisNaSelecao[0]}`
                      : `${editaisNaSelecao.length} editais diferentes (será criado 1 lote separado para cada edital)`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelecionadosIds(new Set())}
                  className="text-xs text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  Limpar seleção
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Data do Lote
                  </label>
                  <input
                    type="date"
                    value={loteDataInput}
                    onChange={(e) => setLoteDataInput(e.target.value)}
                    className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                {editaisNaSelecao.length === 1 && (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Nº do Memorando (opcional)
                      </label>
                      <input
                        type="text"
                        value={loteMemoInput}
                        onChange={(e) => setLoteMemoInput(e.target.value)}
                        placeholder="Ex.: 048/2026"
                        className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Processo / SEI (opcional)
                      </label>
                      <input
                        type="text"
                        value={loteProcInput}
                        onChange={(e) => setLoteProcInput(e.target.value)}
                        placeholder="Ex.: 2026/001420"
                        className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </>
                )}
                <div className={editaisNaSelecao.length > 1 ? 'md:col-span-3 flex justify-end' : ''}>
                  <button
                    type="button"
                    disabled={criandoLote}
                    onClick={() => void handleMontarLoteSelecionados()}
                    className="w-full md:w-auto min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap"
                  >
                    {criandoLote ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FolderPlus className="w-4 h-4" />
                    )}
                    {editaisNaSelecao.length === 1
                      ? `Montar Lote do Dia (${selecionadosObjetos.length})`
                      : `Montar ${editaisNaSelecao.length} Lotes por Edital`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Tabela da Fila */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 pl-4 pr-2 w-10">
                    <span className="sr-only">Selecionar</span>
                  </th>
                  <th className="py-2.5 px-3">Candidato / Cargo / Edital</th>
                  <th className="py-2.5 px-3">Momento &amp; Motivo</th>
                  <th className="py-2.5 px-3">Lote / Decreto</th>
                  <th className="py-2.5 px-3">Substituto</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {desistentesFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                      <p className="font-medium text-slate-700">
                        Nenhum desistente ou ausente encontrado neste filtro.
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Use &ldquo;Registrar Desistência&rdquo; acima para lançar uma nova desistência
                        (no momento da convocação ou após comparecimento) ou altere o filtro de situação.
                      </p>
                    </td>
                  </tr>
                ) : (
                  desistentesFiltrados.map((c) => {
                    const sit = obterSituacaoDecretoCandidato(c);
                    const lote =
                      (c.desistenciaLoteId ? mapaLotes.get(c.desistenciaLoteId) : undefined) ||
                      (c.id ? mapaCandParaLote.get(c.id) : undefined);
                    const marcado = Boolean(c.id && selecionadosIds.has(c.id));
                    const podeSelecionar = Boolean(c.id) && sit === 'sem_lote';
                    const momentoLabel = c.desistenciaMomento
                      ? MOMENTO_DESISTENCIA_LABELS[c.desistenciaMomento]
                      : c.compareceu
                        ? 'Após comparecimento no DRH'
                        : c.naoCompareceu || c.status === 'nao_compareceu'
                          ? 'Não compareceu no prazo'
                          : 'No momento da convocação';

                    return (
                      <tr
                        key={c.id || `${c.cpf}-${c.cargoNome}`}
                        className={marcado ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'}
                      >
                        <td className="py-3 pl-4 pr-2 align-top">
                          <input
                            type="checkbox"
                            checked={marcado}
                            disabled={!podeSelecionar}
                            onChange={() => c.id && alternarSelecao(c.id)}
                            aria-label={`Selecionar ${c.nome} para lote de desistência`}
                            title={
                              podeSelecionar
                                ? 'Incluir no lote do dia'
                                : 'Já vinculado a lote ou decreto'
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 cursor-pointer disabled:opacity-35"
                          />
                        </td>
                        <td className="py-3 px-3 align-top">
                          <p className="font-semibold text-slate-900">{c.nome}</p>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {c.cargoNome} · {formatarClassificacaoCandidato(c)}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            {c.editalCodigo} · CPF {c.cpfMascarado}
                          </p>
                        </td>
                        <td className="py-3 px-3 align-top max-w-xs">
                          <p className="font-medium text-slate-800">
                            {momentoLabel}
                            {c.desistenciaData ? (
                              <span className="text-slate-500 font-normal tabular-nums">
                                {' '}
                                · {formatarDataBR(c.desistenciaData)}
                              </span>
                            ) : null}
                          </p>
                          {c.compareceu && (
                            <p className="text-[11px] text-blue-900 font-medium mt-0.5">
                              Comparecimento prévio preservado
                            </p>
                          )}
                          <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                            {c.desistenciaMotivo?.trim() || (
                              <span className="italic text-slate-400">
                                Motivo não informado — clique em &ldquo;Editar motivo&rdquo;
                              </span>
                            )}
                          </p>
                        </td>
                        <td className="py-3 px-3 align-top">
                          {sit === 'com_decreto' ? (
                            <div className="space-y-0.5">
                              <p className="font-semibold text-emerald-700">
                                {c.desistenciaDecretoNumero || lote?.decretoNumero || 'Decreto publicado'}
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {(c.desistenciaDecretoData || lote?.decretoData) &&
                                  `Publicado em ${formatarDataBR(
                                    c.desistenciaDecretoData || lote?.decretoData || ''
                                  )}`}
                                {lote?.processoNumero ? ` · Proc. ${lote.processoNumero}` : ''}
                              </p>
                            </div>
                          ) : lote ? (
                            <div className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSubAba('lotes');
                                  setLoteExpandidoId(lote.id);
                                }}
                                className="font-semibold text-blue-900 hover:underline text-left"
                              >
                                {ETAPA_TRAMITACAO_LABELS[lote.etapaTramitacao]}
                              </button>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                Lote {formatarDataBR(lote.dataLote)}
                                {lote.memorandoNumero ? ` · Memo ${lote.memorandoNumero}` : ''}
                                {lote.processoNumero ? ` · Proc. ${lote.processoNumero}` : ''}
                              </p>
                            </div>
                          ) : (
                            <p className="font-medium text-amber-700">Aguardando lote</p>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top">
                          {c.substituidoPorCandidatoNome ? (
                            <div className="space-y-0.5">
                              <p className="font-medium text-slate-900 inline-flex items-center gap-1">
                                <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                {c.substituidoPorCandidatoNome}
                              </p>
                              <p className="text-[11px] text-slate-500">Substituto vinculado</p>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const vinc = localizarVinculoProcessoCandidato(c, solicitacoes);
                                  onConvocarSubstituto({
                                    editalCodigo: c.editalCodigo,
                                    cargoNome: c.cargoNome,
                                    solicitacaoId: vinc?.solicitacao.id,
                                    itemSolicitacaoId: vinc?.item.id,
                                    desistenteOrigem: c,
                                  });
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-50 rounded whitespace-nowrap inline-flex items-center gap-1"
                              >
                                Chamar próximo
                                <ArrowRight className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCandVincularSubst(c);
                                  setSubstSelecionadoId('');
                                }}
                                title="Vincular um substituto que já foi convocado"
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded whitespace-nowrap inline-flex items-center gap-1"
                              >
                                <Link2 className="w-3 h-3" />
                                Vincular
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => abrirModalRegistro(c)}
                              title="Atualizar motivo, data ou momento da desistência"
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded whitespace-nowrap"
                            >
                              {c.desistenciaMotivo ? 'Editar dados' : 'Informar motivo'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleBaixarTermoIndividual(c)}
                              title="Baixar Termo de Desistência Definitiva (PDF)"
                              className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded"
                            >
                              <FileDown className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* SUB-ABA 2: LOTES POR EDITAL & TRAMITAÇÃO DRH → SMA → GABINETE → DEC */}
      {/* =================================================================== */}
      {subAba === 'lotes' && (
        <div className="space-y-4">
          {lotesFiltrados.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                Nenhum lote de desistência encontrado para os filtros selecionados.
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-lg mx-auto">
                Volte à aba &ldquo;Fila de Desistentes&rdquo;, marque os candidatos do mesmo edital
                e clique em &ldquo;Montar Lote do Dia&rdquo;, ou registre uma nova desistência com a
                opção de inclusão automática no lote de hoje.
              </p>
              <button
                type="button"
                onClick={() => setSubAba('fila')}
                className="mt-4 min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2"
              >
                <FolderPlus className="w-4 h-4" />
                Ir para Fila de Desistentes
              </button>
            </div>
          ) : (
            lotesFiltrados.map((lote) => {
              const expandido = loteExpandidoId === lote.id;
              const busy = loteBusyId === lote.id;
              const etapaIdx = ETAPAS_TRAMITACAO_ORDEM.findIndex(
                (e) => e.id === lote.etapaTramitacao
              );
              const proxEtapa = PROXIMA_ETAPA_MAP[lote.etapaTramitacao];
              const concluso = lote.etapaTramitacao === 'decreto_publicado';

              // Candidatos sem lote do mesmo edital (para adição rápida neste lote)
              const disponiveisMesmoEdital = !concluso
                ? todosDesistentesEAusentes.filter(
                    (c) =>
                      c.id &&
                      c.editalCodigo === lote.editalCodigo &&
                      !lote.candidatoIds.includes(c.id) &&
                      obterSituacaoDecretoCandidato(c) === 'sem_lote'
                  )
                : [];

              return (
                <article
                  key={lote.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  {/* Cabeçalho do Lote */}
                  <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{lote.titulo}</h3>
                        <span
                          className={`text-xs font-semibold ${
                            concluso
                              ? 'text-emerald-700'
                              : lote.etapaTramitacao === 'gabinete_prefeito'
                                ? 'text-blue-900'
                                : 'text-amber-700'
                          }`}
                        >
                          · {ETAPA_TRAMITACAO_LABELS[lote.etapaTramitacao]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
                        <span>{lote.editalCodigo}</span>
                        <span aria-hidden="true">·</span>
                        <span>{lote.candidatoIds.length} candidato(s)</span>
                        <span aria-hidden="true">·</span>
                        <span>Data: {formatarDataBR(lote.dataLote)}</span>
                        {lote.memorandoNumero && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-slate-800">
                              Memo {lote.memorandoNumero}
                            </span>
                          </>
                        )}
                        {lote.processoNumero && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-slate-800">
                              Proc. {lote.processoNumero}
                            </span>
                          </>
                        )}
                      </div>

                      {concluso && lote.decretoNumero && (
                        <p className="text-xs font-semibold text-emerald-800 pt-1">
                          Concluso pelo Prefeito: {lote.decretoNumero}
                          {lote.decretoData ? ` · Publicado em ${formatarDataBR(lote.decretoData)}` : ''}
                          {lote.decretoDiarioOficial ? ` · ${lote.decretoDiarioOficial}` : ''}
                        </p>
                      )}
                    </div>

                    {/* Ações rápidas do Lote */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleEmitirMemorandoLote(lote, 'pdf')}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileText className="w-3.5 h-3.5" />
                        )}
                        Memorando (PDF)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleEmitirMemorandoLote(lote, 'sei')}
                        title="Copiar texto do memorando para colar no processo"
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar SEI
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleEmitirMemorandoLote(lote, 'pmrc')}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Docs PMRC
                      </button>
                      <button
                        type="button"
                        onClick={() => setLoteExpandidoId(expandido ? null : lote.id)}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        {expandido ? 'Ocultar lista' : 'Ver desistentes'}
                        {expandido ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Stepper de Tramitação (5 Etapas Institucionais) */}
                  <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50/70">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {ETAPAS_TRAMITACAO_ORDEM.map((et, idx) => {
                        const concluida = idx < etapaIdx || (concluso && idx === etapaIdx);
                        const atual = idx === etapaIdx && !concluso;
                        return (
                          <div
                            key={et.id}
                            className={`px-2.5 py-2 rounded-lg border text-xs ${
                              concluida
                                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                : atual
                                  ? 'bg-white border-blue-900 text-blue-950 font-semibold'
                                  : 'bg-white/60 border-slate-200 text-slate-500'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {concluida ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              ) : (
                                <span className="text-[11px] font-mono tabular-nums">
                                  {idx + 1}.
                                </span>
                              )}
                              <span className="truncate font-medium">{et.curto.replace(/^\d+\.\s*/, '')}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Controles de Tramitação & Decreto em poucos cliques */}
                    {!concluso && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditMetaLoteId(editMetaLoteId === lote.id ? null : lote.id);
                              setEditMemoVal(lote.memorandoNumero || '');
                              setEditProcVal(lote.processoNumero || '');
                            }}
                            className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                          >
                            {lote.memorandoNumero || lote.processoNumero
                              ? 'Editar Memo / Processo'
                              : 'Informar Memo / Processo'}
                          </button>

                          {proxEtapa && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAvancarEtapaLote(lote, proxEtapa.etapa)}
                              className="min-h-[34px] px-3 py-1 text-xs font-semibold text-blue-900 bg-white border border-blue-300 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                            >
                              <Building2 className="w-3.5 h-3.5" />
                              {proxEtapa.botao}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setDecretoLoteId(decretoLoteId === lote.id ? null : lote.id);
                              setDecretoNumInput(lote.decretoNumero || '');
                              setDecretoDataInput(lote.decretoData || hojeISO());
                              setDecretoDoInput(lote.decretoDiarioOficial || '');
                              setDecretoObsInput('');
                            }}
                            className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Registrar Decreto do Prefeito
                          </button>
                        </div>

                        {confirmExcluirLoteId === lote.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[11px] font-medium text-rose-800">
                              Excluir lote?
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleExcluirLote(lote)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmExcluirLoteId(null)}
                              className="px-2 py-1 text-[11px] text-slate-600 bg-white border border-slate-300 rounded"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmExcluirLoteId(lote.id)}
                            title="Excluir lote em aberto (candidatos voltam para a fila)"
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Form inline: Editar Nº do Memorando / Processo SEI */}
                    {editMetaLoteId === lote.id && (
                      <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Nº do Memorando (DRH)
                          </label>
                          <input
                            type="text"
                            value={editMemoVal}
                            onChange={(e) => setEditMemoVal(e.target.value)}
                            placeholder="Ex.: 048/2026"
                            className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Nº do Processo / SEI
                          </label>
                          <input
                            type="text"
                            value={editProcVal}
                            onChange={(e) => setEditProcVal(e.target.value)}
                            placeholder="Ex.: 2026/001420"
                            className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSalvarMetadadosLote(lote)}
                            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                          >
                            Salvar no lote
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditMetaLoteId(null)}
                            className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Form inline: Concluir Lote com Decreto do Prefeito */}
                    {decretoLoteId === lote.id && (
                      <div className="mt-3 pt-3 border-t border-emerald-200 bg-emerald-50/50 -mx-4 sm:-mx-5 px-4 sm:px-5 py-3 space-y-2.5">
                        <p className="text-xs font-semibold text-emerald-950">
                          Retorno do Gabinete do Prefeito — Concluir Lote com Decreto Publicado
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Nº do Decreto *
                            </label>
                            <input
                              type="text"
                              value={decretoNumInput}
                              onChange={(e) => setDecretoNumInput(e.target.value)}
                              placeholder="Ex.: Decreto nº 2.150/2026"
                              className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Data do Decreto *
                            </label>
                            <input
                              type="date"
                              value={decretoDataInput}
                              onChange={(e) => setDecretoDataInput(e.target.value)}
                              className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Diário Oficial (opcional)
                            </label>
                            <input
                              type="text"
                              value={decretoDoInput}
                              onChange={(e) => setDecretoDoInput(e.target.value)}
                              placeholder="Ex.: Edição 812 · pág. 4"
                              className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleConcluirLoteComDecreto(lote)}
                              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                            >
                              {busy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Concluir Lote
                            </button>
                            <button
                              type="button"
                              onClick={() => setDecretoLoteId(null)}
                              className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Lista expandida de desistentes do lote + Histórico de Tramitação */}
                  {expandido && (
                    <div className="border-t border-slate-200 divide-y divide-slate-200">
                      <div className="p-4 overflow-x-auto">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <h4 className="text-xs font-semibold text-slate-800">
                            Candidatos alistados neste lote ({lote.candidatoIds.length})
                          </h4>
                          {!concluso && disponiveisMesmoEdital.length > 0 && (
                            <div className="flex items-center gap-2">
                              {addCandLoteId === lote.id ? (
                                <>
                                  <select
                                    value={addCandSelecionadoId}
                                    onChange={(e) => setAddCandSelecionadoId(e.target.value)}
                                    className="min-h-[32px] px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white max-w-[260px]"
                                  >
                                    <option value="">Escolha um desistente deste edital...</option>
                                    {disponiveisMesmoEdital.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.nome} — {c.cargoNome}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={!addCandSelecionadoId || busy}
                                    onClick={() => void handleAdicionarCandidatoNoLote(lote)}
                                    className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-900 rounded-lg disabled:opacity-50"
                                  >
                                    Adicionar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAddCandLoteId(null)}
                                    className="px-2 py-1 text-xs text-slate-600"
                                  >
                                    Cancelar
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAddCandLoteId(lote.id);
                                    setAddCandSelecionadoId('');
                                  }}
                                  className="px-2.5 py-1 text-xs font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Adicionar desistente do edital ({disponiveisMesmoEdital.length})
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <table className="w-full text-xs text-left">
                          <thead>
                            <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                              <th className="py-2 pr-3">Candidato</th>
                              <th className="py-2 px-3">Cargo / Classif.</th>
                              <th className="py-2 px-3">Data / Momento</th>
                              <th className="py-2 px-3">Motivo da Desistência</th>
                              {!concluso && <th className="py-2 pl-3 text-right">Remover</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {lote.candidatoIds.map((cid) => {
                              const vivo = candidatos.find((c) => c.id === cid);
                              const snap = lote.itensResumo.find((i) => i.candidatoId === cid);
                              const nome = vivo?.nome || snap?.nome || cid;
                              const cargo = vivo?.cargoNome || snap?.cargoNome || '—';
                              const classif = vivo
                                ? formatarClassificacaoCandidato(vivo)
                                : snap?.classificacaoLabel || '—';
                              const dt = vivo?.desistenciaData || snap?.dataDesistencia || lote.dataLote;
                              const mom = vivo?.desistenciaMomento || snap?.momento || 'convocacao';
                              const motivo = vivo?.desistenciaMotivo || snap?.motivo || '—';

                              return (
                                <tr key={cid}>
                                  <td className="py-2 pr-3 font-medium text-slate-900">
                                    {nome}
                                    <span className="block text-[11px] font-normal text-slate-500 tabular-nums">
                                      CPF {vivo?.cpfMascarado || snap?.cpfMascarado || '—'}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-slate-700">
                                    {cargo} · {classif}
                                  </td>
                                  <td className="py-2 px-3 text-slate-600 tabular-nums">
                                    {formatarDataBR(dt)} · {MOMENTO_DESISTENCIA_LABELS[mom]}
                                  </td>
                                  <td className="py-2 px-3 text-slate-700 max-w-xs">{motivo}</td>
                                  {!concluso && (
                                    <td className="py-2 pl-3 text-right">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleRemoverCandidatoDoLote(lote, cid)}
                                        className="text-slate-500 hover:text-rose-700 p-1 rounded"
                                        title="Remover deste lote"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Histórico de Tramitação do Lote */}
                      {lote.historicoTramitacao && lote.historicoTramitacao.length > 0 && (
                        <div className="p-4 bg-slate-50/50">
                          <h4 className="text-[11px] font-semibold text-slate-600 mb-2">
                            Histórico de tramitação do processo
                          </h4>
                          <ul className="space-y-1.5 text-xs text-slate-700">
                            {lote.historicoTramitacao.map((ev, i) => (
                              <li key={`${ev.etapa}-${ev.dataIso}-${i}`} className="flex flex-wrap gap-1.5">
                                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                  {formatarDataBR(ev.dataIso)}
                                </span>
                                <span className="font-semibold text-slate-900">
                                  {ETAPA_TRAMITACAO_LABELS[ev.etapa]}
                                </span>
                                {ev.observacao && (
                                  <span className="text-slate-600">— {ev.observacao}</span>
                                )}
                                {ev.usuario && (
                                  <span className="text-slate-400">({ev.usuario})</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: REGISTRAR DESISTÊNCIA (NA CONVOCAÇÃO OU APÓS COMPARECIMENTO) */}
      {/* =================================================================== */}
      {modalRegAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Registrar Desistência de Candidato
                </h3>
                <p className="text-xs text-slate-500">
                  Funciona tanto no momento da convocação quanto após comparecimento ou entrega de documentos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalRegAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Fechar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleConfirmarRegistroDesistencia(e)}
              className="p-5 overflow-y-auto space-y-4 text-xs"
            >
              {/* Seleção do Candidato */}
              {!candRegSelecionado ? (
                <div className="space-y-2.5">
                  <label className="block font-semibold text-slate-800">
                    1. Localizar candidato convocado ou que já compareceu
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoFocus
                      value={buscaCandReg}
                      onChange={(e) => setBuscaCandReg(e.target.value)}
                      placeholder="Digite nome, cargo ou CPF do candidato..."
                      className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                  </div>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 max-h-60 overflow-y-auto">
                    {candidatosElegiveisRegistro.length === 0 ? (
                      <p className="p-4 text-center text-slate-500">
                        Nenhum candidato convocado encontrado com esse termo.
                      </p>
                    ) : (
                      candidatosElegiveisRegistro.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => selecionarCandNoModal(c)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-blue-50/60 flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{c.nome}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {c.cargoNome} · {c.editalCodigo} · {formatarClassificacaoCandidato(c)}
                            </p>
                          </div>
                          <span className="text-[11px] font-medium text-blue-900 whitespace-nowrap shrink-0">
                            {c.compareceu ? 'Já compareceu' : 'Convocado'}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Resumo do candidato selecionado */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-bold text-slate-900 text-sm">{candRegSelecionado.nome}</p>
                      <p className="text-slate-600">
                        {candRegSelecionado.cargoNome} ·{' '}
                        {formatarClassificacaoCandidato(candRegSelecionado)} ·{' '}
                        {candRegSelecionado.editalCodigo}
                      </p>
                      {candRegSelecionado.compareceu && (
                        <p className="text-[11px] font-medium text-blue-900 pt-0.5">
                          Este candidato já compareceu ao DRH — o registro de comparecimento será mantido.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setCandRegSelecionado(null)}
                      className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap"
                    >
                      Trocar
                    </button>
                  </div>

                  {/* Momento, Forma e Data */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Momento da desistência
                      </label>
                      <select
                        value={regMomento}
                        onChange={(e) => setRegMomento(e.target.value as MomentoDesistencia)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        {(Object.keys(MOMENTO_DESISTENCIA_LABELS) as MomentoDesistencia[]).map(
                          (k) => (
                            <option key={k} value={k}>
                              {MOMENTO_DESISTENCIA_LABELS[k]}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Forma de registro
                      </label>
                      <select
                        value={regForma}
                        onChange={(e) => setRegForma(e.target.value as FormaDesistencia)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        {(Object.keys(FORMA_DESISTENCIA_LABELS) as FormaDesistencia[]).map((k) => (
                          <option key={k} value={k}>
                            {FORMA_DESISTENCIA_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Data da desistência
                      </label>
                      <input
                        type="date"
                        value={regData}
                        onChange={(e) => setRegData(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  {/* Motivo (com sugestões em 1 clique — vai direto para Observações + Memorando) */}
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-slate-700">
                      Motivo da desistência * (será atrelado às Observações e ao Memorando do Decreto)
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={regMotivo}
                      onChange={(e) => setRegMotivo(e.target.value)}
                      placeholder="Descreva o motivo informado pelo candidato ou clique em um dos modelos rápidos abaixo..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                    />
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {MOTIVOS_DESISTENCIA_RAPIDOS.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setRegMotivo(sug)}
                          className="px-2 py-1 text-[11px] text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-blue-900 rounded border border-slate-200 transition-colors text-left"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Opções automáticas */}
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regIncluirLoteDia}
                        onChange={(e) => setRegIncluirLoteDia(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-900"
                      />
                      <span className="text-slate-800">
                        <strong>Incluir automaticamente no Lote de Desistentes do dia</strong>{' '}
                        vinculado ao edital <em>{candRegSelecionado.editalCodigo}</em>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regDevolverVaga}
                        onChange={(e) => setRegDevolverVaga(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-900"
                      />
                      <span className="text-slate-800">
                        Devolver 1 vaga ao processo/solicitação vinculado
                        {(() => {
                          const v = localizarVinculoProcessoCandidato(
                            candRegSelecionado,
                            solicitacoes
                          );
                          return v ? (
                            <span className="text-emerald-700 font-medium">
                              {' '}
                              (Proc. {v.solicitacao.protocolo} localizado)
                            </span>
                          ) : (
                            <span className="text-slate-500"> (nenhum processo vinculado encontrado)</span>
                          );
                        })()}
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regTermoAssinado}
                        onChange={(e) => setRegTermoAssinado(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-900"
                      />
                      <span className="text-slate-800">
                        Termo de Desistência assinado / formalizado pelo candidato
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regBaixarTermoPdf}
                        onChange={(e) => setRegBaixarTermoPdf(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-900"
                      />
                      <span className="text-slate-800">
                        Baixar automaticamente o PDF do Termo de Desistência ao salvar
                      </span>
                    </label>
                  </div>
                </>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalRegAberto(false)}
                  className="min-h-[38px] px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!candRegSelecionado || salvandoReg}
                  className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {salvandoReg ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  {salvandoReg ? 'Registrando...' : 'Confirmar Desistência'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: VINCULAR SUBSTITUTO JÁ CONVOCADO AO DESISTENTE               */}
      {/* =================================================================== */}
      {candVincularSubst && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-5 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Vincular Substituto à Vaga do Desistente
                </h3>
                <p className="text-slate-600 mt-0.5">
                  Desistente: <strong>{candVincularSubst.nome}</strong> · {candVincularSubst.cargoNome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCandVincularSubst(null)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {opcoesSubstitutoParaModal.length === 0 ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Não há outros candidatos listados neste cargo/edital para vincular agora.
                </span>
              </div>
            ) : (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Escolha o candidato substituto (mesmo cargo e edital)
                </label>
                <select
                  value={substSelecionadoId}
                  onChange={(e) => setSubstSelecionadoId(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Selecione o substituto...</option>
                  {opcoesSubstitutoParaModal.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatarClassificacaoCandidato(c)} · {c.nome} ({c.status})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setCandVincularSubst(null)}
                className="min-h-[36px] px-3 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!substSelecionadoId || salvandoSubst}
                onClick={() => void handleConfirmarVinculoSubstituto()}
                className="min-h-[36px] px-4 py-1.5 font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {salvandoSubst ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                Salvar Vínculo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
