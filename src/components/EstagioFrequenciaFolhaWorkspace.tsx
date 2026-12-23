import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Building2,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import type {
  ConfiguracaoRH,
  ContratoEstagio,
  Estagiario,
  FolhaEstagio,
  LancamentoFolhaEstagio,
  TutorEstagio,
} from '../types/database.ts';
import {
  canonicalizarNomeSecretaria,
  normalizarRegimeEstagio,
  normalizarStatusEstagiario,
} from '../services/estagiosNormalizer.ts';
import {
  atualizarMetadadosFolhaEstagio,
  excluirLancamentoFolhaEstagio,
  reabrirFolhaEstagio,
  salvarLancamentosEmLote,
  type InputLancamentoFolhaEstagio,
} from '../services/rhRepository.ts';
import {
  calcularLancamentoEstagio,
  formatarMoedaBRL,
  hojeISO,
  nomeMesPTBR,
  verificarTeto24Meses,
} from '../services/domainRules.ts';
import { gerarDocumentoPmrc } from '../services/pmrcFormsCatalog.ts';
import { criarCamposPadraoPmrc } from '../services/pmrcPdfPrimitives.ts';
import { baixarBlob } from '../services/documentEngine.ts';
import {
  EstagioFrequenciaDrawer,
  type DadosFrequenciaDrawer,
} from './EstagioFrequenciaDrawer.tsx';
import { HelpTooltip } from './HelpTooltip.tsx';

interface EstagioFrequenciaFolhaWorkspaceProps {
  folhas: FolhaEstagio[];
  folhaAtual: FolhaEstagio | null;
  folhaSelecionadaId: string;
  onSelectFolhaId: (id: string) => void;
  lancamentos: LancamentoFolhaEstagio[];
  estagiarios: Estagiario[];
  tutores: TutorEstagio[];
  contratoAtivoPorEstagiario?: Map<string, ContratoEstagio>;
  configs: Record<string, ConfiguracaoRH>;
  isAdmin: boolean;
  onAbrirNovaFolha: () => void;
  onAbrirModalDetalhes: (lancamento?: LancamentoFolhaEstagio, estagiario?: Estagiario) => void;
  onAbrirMemorando: () => void;
  onFinalizarFolha: (seiNup: string) => Promise<void>;
  onExportarZipTransparencia: () => Promise<void>;
  exportandoZip: boolean;
  onRecarregarFolha: () => Promise<void>;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

interface LinhaFrequenciaEditavel {
  estagiarioId: string;
  lancamentoId?: string;
  estagiario: Estagiario | null;
  estagiarioNome: string;
  estagiarioCpfMascarado: string;
  matriculaFolha: string;
  curso: string;
  secretaria: string;
  numeroContrato: string;
  contratoId?: string;
  diasTrabalhados: number;
  faltas: number;
  diasRecessoRemunerado: number;
  valorBolsaBase: number;
  valorTransporteBase: number;
  foraDaFolha: boolean;
  conferido: boolean;
  pontoRecebido: boolean;
  dataRecebimentoPonto: string;
  mapaFrequencia: string;
  justificativa: string;
  salvoNoBanco: boolean;
  alertaTeto24m: 'normal' | 'atencao' | 'excedido';
}

type FiltroRapido = 'todos' | 'pendentes' | 'ocorrencias' | 'conferidos' | 'fora_folha';

const NOMES_MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const FORMULAS_LABEL: Record<FolhaEstagio['formulaRegra'], string> = {
  reformulada_recesso: 'Reformulada com Recesso (Bolsa + VT + Recesso)',
  proporcional_total: 'Proporcional Total (Bolsa + VT)',
  bolsa_proporcional_transporte_integral: 'Bolsa Proporcional + Transporte Integral',
};

function formatarCompetenciaBonita(ano: number, mes: number): string {
  const nome = NOMES_MESES[mes - 1] || String(mes).padStart(2, '0');
  return `${nome}/${ano}`;
}

export function EstagioFrequenciaFolhaWorkspace({
  folhas,
  folhaAtual,
  folhaSelecionadaId,
  onSelectFolhaId,
  lancamentos,
  estagiarios,
  tutores,
  contratoAtivoPorEstagiario,
  configs,
  isAdmin,
  onAbrirNovaFolha,
  onAbrirModalDetalhes,
  onAbrirMemorando,
  onFinalizarFolha,
  onExportarZipTransparencia,
  exportandoZip,
  onRecarregarFolha,
  onNotify,
}: EstagioFrequenciaFolhaWorkspaceProps) {
  const [busca, setBusca] = useState('');
  const [filtroSecretaria, setFiltroSecretaria] = useState('');
  const [filtroRapido, setFiltroRapido] = useState<FiltroRapido>('todos');
  const [rascunhos, setRascunhos] = useState<Record<string, LinhaFrequenciaEditavel>>({});
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [salvandoLote, setSalvandoLote] = useState(false);

  // Metadados inline (SEI NUP)
  const [seiNupEdit, setSeiNupEdit] = useState('');
  const [salvandoSei, setSalvandoSei] = useState(false);

  // Drawer de calendário diário
  const [drawerEstagiarioId, setDrawerEstagiarioId] = useState<string | null>(null);

  // Confirmações inline (sem window.confirm)
  const [confirmandoFinalizar, setConfirmandoFinalizar] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  const [reabrindo, setReabrindo] = useState(false);
  const [confirmandoExcluirId, setConfirmandoExcluirId] = useState<string | null>(null);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);

  // Impressão em lote de folhas de ponto em branco
  const [gerandoFolhasPonto, setGerandoFolhasPonto] = useState(false);

  // Folha avulsa em branco (1 página sem dados pessoais — ideal para WhatsApp)
  const [modalAvulsaAberto, setModalAvulsaAberto] = useState(false);
  const [mesAvulsa, setMesAvulsa] = useState<number>(() => new Date().getMonth() + 1);
  const [anoAvulsa, setAnoAvulsa] = useState<number>(() => new Date().getFullYear());
  const [gerandoAvulsa, setGerandoAvulsa] = useState(false);

  // Resumo por Secretaria colapsável
  const [resumoSecAberto, setResumoSecAberto] = useState(true);

  const folhaTravada = Boolean(folhaAtual?.status === 'finalizada');
  const bloqueado = folhaTravada && !isAdmin;

  // Sincroniza rascunhos locais quando muda a folha ou os lançamentos recarregam do Firestore
  useEffect(() => {
    if (!folhaAtual) {
      setRascunhos({});
      setDirtyIds(new Set());
      setSeiNupEdit('');
      return;
    }

    setSeiNupEdit(folhaAtual.seiNup || '');
    const estById = new Map<string, Estagiario>();
    for (const e of estagiarios) {
      if (e.id) estById.set(e.id, e);
    }

    const mapaInicial: Record<string, LinhaFrequenciaEditavel> = {};

    // 1) Todos os lançamentos já salvos nesta competência
    for (const l of lancamentos) {
      const est = estById.get(l.estagiarioId) || null;
      const ctrAtivo = contratoAtivoPorEstagiario?.get(l.estagiarioId);
      const teto = est ? verificarTeto24Meses(est.mesesAcumuladosCnpj || 0, est.pcd) : null;
      const alertaTeto: 'normal' | 'atencao' | 'excedido' =
        teto?.nivel === 'excedido'
          ? 'excedido'
          : teto?.nivel === 'atencao'
          ? 'atencao'
          : 'normal';
      const secResolvida =
        est?.secretaria ||
        canonicalizarNomeSecretaria(l.secretaria) ||
        l.secretaria ||
        'Não Informada';
      mapaInicial[l.estagiarioId] = {
        estagiarioId: l.estagiarioId,
        lancamentoId: l.id,
        estagiario: est,
        estagiarioNome: l.estagiarioNome,
        estagiarioCpfMascarado: l.estagiarioCpfMascarado,
        matriculaFolha: est?.matriculaFolha || '',
        curso: est?.curso || '',
        secretaria: secResolvida,
        numeroContrato: l.numeroContrato || ctrAtivo?.numeroContrato || '',
        contratoId: l.contratoId || ctrAtivo?.id,
        diasTrabalhados: l.diasTrabalhados,
        faltas: l.faltas,
        diasRecessoRemunerado: l.diasRecessoRemunerado,
        valorBolsaBase: l.valorBolsaBase,
        valorTransporteBase: l.valorTransporteBase,
        foraDaFolha: l.foraDaFolha,
        conferido: l.conferido,
        pontoRecebido: Boolean(l.pontoRecebido),
        dataRecebimentoPonto: l.dataRecebimentoPonto || '',
        mapaFrequencia: l.mapaFrequencia || '',
        justificativa: l.justificativa || '',
        salvoNoBanco: true,
        alertaTeto24m: alertaTeto,
      };
    }

    // 2) Estagiários ativos remunerados ainda sem lançamento nesta competência
    for (const est of estagiarios) {
      if (!est.id) continue;
      if (
        normalizarStatusEstagiario(est.status) !== 'ativo' ||
        normalizarRegimeEstagio(est.tipoRemuneracao) !== 'remunerado'
      ) {
        continue;
      }
      if (mapaInicial[est.id]) continue;
      const ctrAtivo = contratoAtivoPorEstagiario?.get(est.id);
      const teto = verificarTeto24Meses(est.mesesAcumuladosCnpj || 0, est.pcd);
      const alertaTeto: 'normal' | 'atencao' | 'excedido' =
        teto.nivel === 'excedido'
          ? 'excedido'
          : teto.nivel === 'atencao'
          ? 'atencao'
          : 'normal';
      mapaInicial[est.id] = {
        estagiarioId: est.id,
        estagiario: est,
        estagiarioNome: est.nome,
        estagiarioCpfMascarado: est.cpfMascarado,
        matriculaFolha: est.matriculaFolha || '',
        curso: est.curso || '',
        secretaria: est.secretaria || 'Não Informada',
        numeroContrato: ctrAtivo?.numeroContrato || '',
        contratoId: ctrAtivo?.id,
        diasTrabalhados: 30,
        faltas: 0,
        diasRecessoRemunerado: 0,
        valorBolsaBase:
          ctrAtivo && ctrAtivo.valorBolsa > 0 ? ctrAtivo.valorBolsa : folhaAtual.valorBolsaPadrao,
        valorTransporteBase:
          ctrAtivo && ctrAtivo.valorTransporte > 0
            ? ctrAtivo.valorTransporte
            : folhaAtual.valorTransportePadrao,
        foraDaFolha: false,
        conferido: false,
        pontoRecebido: false,
        dataRecebimentoPonto: '',
        mapaFrequencia: '',
        justificativa: '',
        salvoNoBanco: false,
        alertaTeto24m: alertaTeto,
      };
    }

    setRascunhos(mapaInicial);
    setDirtyIds(new Set());
    setConfirmandoFinalizar(false);
    setConfirmandoExcluirId(null);
  }, [folhaAtual, lancamentos, estagiarios, contratoAtivoPorEstagiario]);

  const todasLinhas = useMemo(() => {
    return Object.values(rascunhos).sort((a, b) => {
      // Coloca pendentes e ativos primeiro ou ordena alfabeticamente por nome
      return a.estagiarioNome.localeCompare(b.estagiarioNome, 'pt-BR');
    });
  }, [rascunhos]);

  const secretariasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const l of todasLinhas) {
      if (l.secretaria) set.add(l.secretaria);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [todasLinhas]);

  const linhasCalculadas = useMemo(() => {
    if (!folhaAtual) return [];
    return todasLinhas.map((linha) => {
      const incluido = linha.salvoNoBanco || dirtyIds.has(linha.estagiarioId);
      const calc = calcularLancamentoEstagio({
        diasTrabalhados: linha.diasTrabalhados,
        faltas: linha.faltas,
        diasRecessoRemunerado: linha.diasRecessoRemunerado,
        valorBolsaBase: linha.valorBolsaBase,
        valorTransporteBase: linha.valorTransporteBase,
        taxaCiee: folhaAtual.valorTaxaCieePadrao,
        formula: folhaAtual.formulaRegra,
        foraDaFolha: linha.foraDaFolha || !incluido,
      });
      return { linha, incluido, calc };
    });
  }, [todasLinhas, folhaAtual, dirtyIds]);

  const linhasFiltradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return linhasCalculadas.filter(({ linha, incluido }) => {
      if (filtroSecretaria && linha.secretaria !== filtroSecretaria) return false;

      if (filtroRapido === 'pendentes') {
        if (incluido && linha.conferido) return false;
      } else if (filtroRapido === 'ocorrencias') {
        if (linha.faltas === 0 && linha.diasRecessoRemunerado === 0 && linha.diasTrabalhados === 30)
          return false;
      } else if (filtroRapido === 'conferidos') {
        if (!incluido || !linha.conferido) return false;
      } else if (filtroRapido === 'fora_folha') {
        if (!linha.foraDaFolha) return false;
      }

      if (!q) return true;
      return (
        linha.estagiarioNome.toLowerCase().includes(q) ||
        linha.secretaria.toLowerCase().includes(q) ||
        linha.curso.toLowerCase().includes(q) ||
        linha.numeroContrato.toLowerCase().includes(q) ||
        linha.matriculaFolha.toLowerCase().includes(q) ||
        linha.estagiarioCpfMascarado.toLowerCase().includes(q)
      );
    });
  }, [linhasCalculadas, busca, filtroSecretaria, filtroRapido]);

  const kpis = useMemo(() => {
    let totalAtivos = linhasCalculadas.length;
    let totalIncluidos = 0;
    let totalAtivosNaFolha = 0;
    let totalConferidos = 0;
    let totalPontosRecebidos = 0;
    let totalNaoLancados = 0;
    let totalLiquido = 0;
    let totalTaxaCiee = 0;

    for (const { linha, incluido, calc } of linhasCalculadas) {
      if (!incluido) {
        totalNaoLancados++;
        continue;
      }
      totalIncluidos++;
      if (linha.pontoRecebido) totalPontosRecebidos++;
      if (linha.conferido) totalConferidos++;
      if (!linha.foraDaFolha) {
        totalAtivosNaFolha++;
        totalLiquido += calc.valorLiquido;
        totalTaxaCiee += calc.taxaCieeAplicada;
      }
    }

    const totalEmpenho = Math.round((totalLiquido + totalTaxaCiee) * 100) / 100;
    const pctConferidos =
      totalAtivos > 0 ? Math.round((totalConferidos / totalAtivos) * 100) : 0;

    return {
      totalAtivos,
      totalIncluidos,
      totalAtivosNaFolha,
      totalConferidos,
      totalPontosRecebidos,
      totalNaoLancados,
      totalLiquido: Math.round(totalLiquido * 100) / 100,
      totalTaxaCiee: Math.round(totalTaxaCiee * 100) / 100,
      totalEmpenho,
      pctConferidos,
    };
  }, [linhasCalculadas]);

  const resumoPorSecretaria = useMemo(() => {
    const mapa = new Map<
      string,
      {
        secretaria: string;
        total: number;
        ativosFolha: number;
        pontosRecebidos: number;
        conferidos: number;
        liquido: number;
        taxaCiee: number;
      }
    >();

    for (const { linha, incluido, calc } of linhasCalculadas) {
      const sec = linha.secretaria || 'Não Informada';
      const cur = mapa.get(sec) || {
        secretaria: sec,
        total: 0,
        ativosFolha: 0,
        pontosRecebidos: 0,
        conferidos: 0,
        liquido: 0,
        taxaCiee: 0,
      };
      cur.total++;
      if (incluido) {
        if (linha.pontoRecebido) cur.pontosRecebidos++;
        if (linha.conferido) cur.conferidos++;
        if (!linha.foraDaFolha) {
          cur.ativosFolha++;
          cur.liquido += calc.valorLiquido;
          cur.taxaCiee += calc.taxaCieeAplicada;
        }
      }
      mapa.set(sec, cur);
    }

    return Array.from(mapa.values()).sort((a, b) =>
      a.secretaria.localeCompare(b.secretaria, 'pt-BR')
    );
  }, [linhasCalculadas]);

  function atualizarLinha(estagiarioId: string, patch: Partial<LinhaFrequenciaEditavel>) {
    if (bloqueado) return;
    setRascunhos((prev) => {
      const atual = prev[estagiarioId];
      if (!atual) return prev;
      return {
        ...prev,
        [estagiarioId]: { ...atual, ...patch },
      };
    });
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(estagiarioId);
      return next;
    });
  }

  function handleCarregarTodosAtivos30d() {
    if (bloqueado) return;
    const novosIds: string[] = [];
    setRascunhos((prev) => {
      const next = { ...prev };
      for (const [estId, linha] of Object.entries(next)) {
        if (!linha.salvoNoBanco && !dirtyIds.has(estId)) {
          next[estId] = {
            ...linha,
            diasTrabalhados: 30,
            faltas: 0,
            diasRecessoRemunerado: 0,
            foraDaFolha: false,
          };
          novosIds.push(estId);
        }
      }
      return next;
    });

    if (novosIds.length === 0) {
      onNotify('info', 'Todos os estagiários ativos já estão lançados nesta competência.');
      return;
    }

    setDirtyIds((prev) => {
      const next = new Set(prev);
      for (const id of novosIds) next.add(id);
      return next;
    });
    onNotify(
      'info',
      `${novosIds.length} estagiário(s) carregado(s) com 30 dias integrais. Revise faltas/recesso e clique em "Salvar Alterações".`
    );
  }

  function handleReceberPontoVisiveis() {
    if (bloqueado) return;
    const hoje = hojeISO();
    const alterados: string[] = [];
    setRascunhos((prev) => {
      const next = { ...prev };
      for (const { linha } of linhasFiltradas) {
        const cur = next[linha.estagiarioId];
        if (!cur || cur.pontoRecebido) continue;
        next[linha.estagiarioId] = {
          ...cur,
          pontoRecebido: true,
          dataRecebimentoPonto: cur.dataRecebimentoPonto || hoje,
        };
        alterados.push(linha.estagiarioId);
      }
      return next;
    });
    if (alterados.length === 0) {
      onNotify('info', 'Todas as folhas de ponto visíveis já estão marcadas como recebidas.');
      return;
    }
    setDirtyIds((prev) => {
      const next = new Set(prev);
      for (const id of alterados) next.add(id);
      return next;
    });
  }

  function handleConferirVisiveis() {
    if (bloqueado) return;
    const hoje = hojeISO();
    const alterados: string[] = [];
    setRascunhos((prev) => {
      const next = { ...prev };
      for (const { linha } of linhasFiltradas) {
        const cur = next[linha.estagiarioId];
        if (!cur || cur.foraDaFolha || cur.conferido) continue;
        next[linha.estagiarioId] = {
          ...cur,
          conferido: true,
          pontoRecebido: true,
          dataRecebimentoPonto: cur.dataRecebimentoPonto || hoje,
        };
        alterados.push(linha.estagiarioId);
      }
      return next;
    });
    if (alterados.length === 0) {
      onNotify('info', 'Todos os lançamentos visíveis já estão conferidos.');
      return;
    }
    setDirtyIds((prev) => {
      const next = new Set(prev);
      for (const id of alterados) next.add(id);
      return next;
    });
  }

  function handleDescartarAlteracoes() {
    void onRecarregarFolha();
  }

  async function handleSalvarLote() {
    if (!folhaAtual || dirtyIds.size === 0) return;
    setSalvandoLote(true);
    try {
      const itens: InputLancamentoFolhaEstagio[] = [];
      for (const estId of dirtyIds) {
        const linha = rascunhos[estId];
        if (!linha) continue;
        itens.push({
          lancamentoId: linha.lancamentoId || `lanc_${linha.estagiarioId}`,
          estagiarioId: linha.estagiarioId,
          estagiarioNome: linha.estagiarioNome,
          estagiarioCpfMascarado: linha.estagiarioCpfMascarado,
          contratoId: linha.contratoId,
          numeroContrato: linha.numeroContrato,
          secretaria: linha.secretaria,
          diasTrabalhados: linha.diasTrabalhados,
          faltas: linha.faltas,
          diasRecessoRemunerado: linha.diasRecessoRemunerado,
          valorBolsaBase: linha.valorBolsaBase,
          valorTransporteBase: linha.valorTransporteBase,
          foraDaFolha: linha.foraDaFolha,
          conferido: linha.conferido,
          pontoRecebido: linha.pontoRecebido,
          dataRecebimentoPonto: linha.dataRecebimentoPonto,
          mapaFrequencia: linha.mapaFrequencia,
          justificativa: linha.justificativa,
        });
      }

      const idsExistentes = new Set(
        lancamentos.map((l) => l.id || `lanc_${l.estagiarioId}`)
      );

      const qtd = await salvarLancamentosEmLote(folhaAtual, itens, idsExistentes);

      // Atualiza status da folha para em_conferencia se estava aberta e já existem conferidos
      if (folhaAtual.id && folhaAtual.status === 'aberta' && kpis.totalConferidos > 0) {
        await atualizarMetadadosFolhaEstagio(folhaAtual.id, { status: 'em_conferencia' });
      }

      await onRecarregarFolha();
      onNotify(
        'sucesso',
        `${qtd} lançamento(s) de frequência salvo(s) na folha ${formatarCompetenciaBonita(
          folhaAtual.ano,
          folhaAtual.mes
        )}.`
      );
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao salvar alterações em lote.'
      );
    } finally {
      setSalvandoLote(false);
    }
  }

  async function handleSalvarSeiNup() {
    if (!folhaAtual?.id) return;
    setSalvandoSei(true);
    try {
      await atualizarMetadadosFolhaEstagio(folhaAtual.id, { seiNup: seiNupEdit });
      await onRecarregarFolha();
      onNotify('sucesso', 'Processo SEI (NUP) salvo nesta competência.');
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao salvar Processo SEI.'
      );
    } finally {
      setSalvandoSei(false);
    }
  }

  async function handleExcluirLancamento(linha: LinhaFrequenciaEditavel) {
    if (!folhaAtual?.id || !linha.lancamentoId) return;
    setExcluindoId(linha.estagiarioId);
    try {
      await excluirLancamentoFolhaEstagio(folhaAtual.id, linha.lancamentoId);
      setConfirmandoExcluirId(null);
      await onRecarregarFolha();
      onNotify('sucesso', `Lançamento de ${linha.estagiarioNome} removido da folha.`);
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao remover lançamento.'
      );
    } finally {
      setExcluindoId(null);
    }
  }

  async function handleBaixarFolhaPontoIndividual(est: Estagiario) {
    if (!folhaAtual) return;
    try {
      const custom = criarCamposPadraoPmrc(configs);
      custom.mesCompetencia = folhaAtual.mes;
      custom.anoCompetencia = folhaAtual.ano;
      const gerado = await gerarDocumentoPmrc('folha_frequencia_estagiario', {
        estagiario: est,
        estagiarios: [est],
        tutores,
        configs,
        custom,
      });
      baixarBlob(gerado.blob, gerado.nomeArquivo);
      onNotify('sucesso', `Folha de frequência de ${est.nome} gerada em PDF.`);
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao gerar folha de frequência.'
      );
    }
  }

  async function handleBaixarFolhasEmBrancoLote() {
    if (!folhaAtual) return;
    setGerandoFolhasPonto(true);
    try {
      const alvo = estagiarios.filter((e) => {
        if (e.status !== 'ativo') return false;
        if (filtroSecretaria && e.secretaria !== filtroSecretaria) return false;
        return true;
      });
      if (alvo.length === 0) {
        onNotify('info', 'Nenhum estagiário ativo encontrado para o filtro atual.');
        return;
      }
      const custom = criarCamposPadraoPmrc(configs);
      custom.mesCompetencia = folhaAtual.mes;
      custom.anoCompetencia = folhaAtual.ano;
      custom.filtroSecretariaEstagio = filtroSecretaria;
      const gerado = await gerarDocumentoPmrc('folha_frequencia_estagiario', {
        estagiario: alvo.length === 1 ? alvo[0] : null,
        estagiarios: alvo,
        tutores,
        configs,
        custom,
      });
      baixarBlob(gerado.blob, gerado.nomeArquivo);
      onNotify(
        'sucesso',
        `Folhas de frequência em branco geradas para ${alvo.length} estagiário(s) (${formatarCompetenciaBonita(
          folhaAtual.ano,
          folhaAtual.mes
        )}).`
      );
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao gerar folhas de frequência em lote.'
      );
    } finally {
      setGerandoFolhasPonto(false);
    }
  }

  async function handleBaixarFolhaAvulsaEmBranco(mesAlvo = mesAvulsa, anoAlvo = anoAvulsa) {
    setGerandoAvulsa(true);
    try {
      const custom = criarCamposPadraoPmrc(configs);
      custom.mesCompetencia = mesAlvo;
      custom.anoCompetencia = anoAlvo;
      custom.folhaFrequenciaAvulsa = true;
      const gerado = await gerarDocumentoPmrc('folha_frequencia_estagiario', {
        estagiario: null,
        estagiarios: [],
        tutores: [],
        configs,
        custom,
      });
      baixarBlob(gerado.blob, gerado.nomeArquivo);
      onNotify(
        'sucesso',
        `Folha avulsa em branco (1 página) de ${nomeMesPTBR(mesAlvo)}/${anoAlvo} baixada — pronta para enviar no WhatsApp.`
      );
      setModalAvulsaAberto(false);
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao gerar folha de frequência avulsa.'
      );
    } finally {
      setGerandoAvulsa(false);
    }
  }

  function abrirModalFolhaAvulsa() {
    if (folhaAtual) {
      setMesAvulsa(folhaAtual.mes);
      setAnoAvulsa(folhaAtual.ano);
    } else {
      const agora = new Date();
      setMesAvulsa(agora.getMonth() + 1);
      setAnoAvulsa(agora.getFullYear());
    }
    setModalAvulsaAberto(true);
  }

  async function handleConfirmarFinalizar() {
    if (!folhaAtual) return;
    if (dirtyIds.size > 0) {
      onNotify('info', 'Salve primeiro as alterações pendentes antes de finalizar a folha.');
      return;
    }
    setFinalizando(true);
    try {
      await onFinalizarFolha(seiNupEdit);
      setConfirmandoFinalizar(false);
    } finally {
      setFinalizando(false);
    }
  }

  async function handleReabrirFolha() {
    if (!folhaAtual?.id || !isAdmin) return;
    setReabrindo(true);
    try {
      await reabrirFolhaEstagio(folhaAtual.id);
      await onRecarregarFolha();
      onNotify('sucesso', 'Folha reaberta para novos ajustes pela administração do RH.');
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao reabrir folha.'
      );
    } finally {
      setReabrindo(false);
    }
  }

  const linhaDrawer = drawerEstagiarioId ? rascunhos[drawerEstagiarioId] || null : null;
  const estagiarioDrawer: Estagiario | null = useMemo(() => {
    if (!linhaDrawer) return null;
    if (linhaDrawer.estagiario) return linhaDrawer.estagiario;
    return {
      id: linhaDrawer.estagiarioId,
      nome: linhaDrawer.estagiarioNome,
      cpf: '',
      cpfMascarado: linhaDrawer.estagiarioCpfMascarado,
      pcd: false,
      curso: linhaDrawer.curso,
      nivel: 'superior',
      secretaria: linhaDrawer.secretaria,
      tipoRemuneracao: 'remunerado',
      status: 'ativo',
      mesesAcumuladosCnpj: 0,
      createdBy: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [linhaDrawer]);

  const dadosDrawerIniciais: DadosFrequenciaDrawer | null = linhaDrawer
    ? {
        diasTrabalhados: linhaDrawer.diasTrabalhados,
        faltas: linhaDrawer.faltas,
        diasRecessoRemunerado: linhaDrawer.diasRecessoRemunerado,
        valorBolsaBase: linhaDrawer.valorBolsaBase,
        valorTransporteBase: linhaDrawer.valorTransporteBase,
        foraDaFolha: linhaDrawer.foraDaFolha,
        conferido: linhaDrawer.conferido,
        pontoRecebido: linhaDrawer.pontoRecebido,
        dataRecebimentoPonto: linhaDrawer.dataRecebimentoPonto,
        mapaFrequencia: linhaDrawer.mapaFrequencia,
        justificativa: linhaDrawer.justificativa,
      }
    : null;

  const seiAlterado = Boolean(folhaAtual && seiNupEdit.trim() !== (folhaAtual.seiNup || '').trim());

  const modalFolhaAvulsaNode = modalAvulsaAberto ? (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={() => !gerandoAvulsa && setModalAvulsaAberto(false)}
    >
      <div
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Folha de Frequência Avulsa (1 página · WhatsApp)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Gera 1 página A4 sem nome nem CPF preenchido — apenas com o mês/ano e os sábados,
              domingos e feriados de Rio Claro marcados (seguro para LGPD em grupos).
            </p>
          </div>
          <button
            type="button"
            disabled={gerandoAvulsa}
            onClick={() => setModalAvulsaAberto(false)}
            className="text-slate-400 hover:text-slate-700 text-xs font-semibold px-1.5 py-0.5 rounded"
          >
            Fechar
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500">Atalhos:</span>
          {[
            {
              label: `Dezembro/${new Date().getFullYear()}`,
              m: 12,
              a: new Date().getFullYear(),
            },
            {
              label: `Janeiro/${new Date().getFullYear() + 1}`,
              m: 1,
              a: new Date().getFullYear() + 1,
            },
            {
              label: `${nomeMesPTBR(new Date().getMonth() + 1)}/${new Date().getFullYear()}`,
              m: new Date().getMonth() + 1,
              a: new Date().getFullYear(),
            },
          ]
            .filter(
              (item, idx, arr) =>
                arr.findIndex((x) => x.m === item.m && x.a === item.a) === idx
            )
            .map((at) => (
              <button
                key={`${at.m}-${at.a}`}
                type="button"
                onClick={() => {
                  setMesAvulsa(at.m);
                  setAnoAvulsa(at.a);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                  mesAvulsa === at.m && anoAvulsa === at.a
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {at.label}
              </button>
            ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mês</label>
            <select
              value={mesAvulsa}
              onChange={(e) => setMesAvulsa(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {Array.from({ length: 12 }, (_, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  {String(idx + 1).padStart(2, '0')} — {nomeMesPTBR(idx + 1)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ano</label>
            <select
              value={anoAvulsa}
              onChange={(e) => setAnoAvulsa(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white tabular-nums"
            >
              {Array.from({ length: 6 }, (_, idx) => new Date().getFullYear() + 2 - idx).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={gerandoAvulsa}
            onClick={() => setModalAvulsaAberto(false)}
            className="min-h-[38px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={gerandoAvulsa}
            onClick={() => void handleBaixarFolhaAvulsaEmBranco()}
            className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5"
          >
            {gerandoAvulsa ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {gerandoAvulsa
              ? 'Gerando PDF...'
              : `Baixar PDF (${String(mesAvulsa).padStart(2, '0')}/${anoAvulsa})`}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Estado vazio: nenhuma folha criada ainda
  if (!folhaAtual) {
    return (
      <>
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-900 flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto">
            <h3 className="text-base font-semibold text-slate-900">
              Nenhuma competência de frequência aberta
            </h3>
            <p className="text-sm text-slate-600 mt-1">
              Abra a competência do mês para controlar o recebimento das folhas de ponto, lançar
              faltas ou recesso e emitir o Memorando de Pagamento oficial.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onAbrirNovaFolha}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Abrir Nova Competência
            </button>
            <button
              type="button"
              onClick={abrirModalFolhaAvulsa}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-sm font-semibold hover:bg-emerald-100 transition-colors"
            >
              <Download className="w-4 h-4 text-emerald-700" />
              Folha Avulsa (1 pág. WhatsApp)
            </button>
          </div>
        </div>
        {modalFolhaAvulsaNode}
      </>
    );
  }

  return (
    <div className="space-y-4">
      {/* Trilha guiada de 3 passos */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="flex items-start gap-3 p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/70">
            <div className="w-7 h-7 rounded-lg bg-blue-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
              1
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                Receber & Conferir Frequências
              </div>
              <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                {kpis.totalPontosRecebidos} de {kpis.totalAtivos} folhas de ponto recebidas
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/70">
            <div className="w-7 h-7 rounded-lg bg-blue-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
              2
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                Lançar Dias, Faltas & Recesso
              </div>
              <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                {kpis.totalConferidos} de {kpis.totalAtivos} conferidos ·{' '}
                {formatarMoedaBRL(kpis.totalEmpenho)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onAbrirMemorando}
            className="flex items-start gap-3 p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 hover:bg-blue-50 transition-colors text-left"
          >
            <div className="w-7 h-7 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
              3
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-blue-950 flex items-center gap-1.5">
                Emitir Memorando de Pagamento
                <FileText className="w-3.5 h-3.5 text-blue-900" />
              </div>
              <div className="text-xs text-blue-900/80 mt-0.5">
                {folhaAtual.numeroMemorando
                  ? `Memo nº ${folhaAtual.numeroMemorando}/${folhaAtual.ano} · Visualizar PDF e SEI`
                  : 'Gerar PDF oficial, copiar SEI e enviar ao Docs PMRC'}
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Barra de competência, SEI e folhas em branco */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label
              htmlFor="seletor-competencia-estagio"
              className="text-xs font-semibold text-slate-600 uppercase"
            >
              Competência:
            </label>
            <select
              id="seletor-competencia-estagio"
              value={folhaSelecionadaId}
              onChange={(e) => onSelectFolhaId(e.target.value)}
              className="px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            >
              {folhas.map((f) => (
                <option key={f.id} value={f.id}>
                  {formatarCompetenciaBonita(f.ano, f.mes)} —{' '}
                  {f.status === 'finalizada'
                    ? 'Finalizada'
                    : f.status === 'em_conferencia'
                    ? 'Em conferência'
                    : 'Aberta'}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            data-tip="btn-estagios-nova-competencia"
            onClick={onAbrirNovaFolha}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Competência
          </button>

          <div className="flex items-center gap-1.5 pl-1 border-l border-slate-200">
            <span className="text-xs font-medium text-slate-600">SEI / NUP:</span>
            <input
              type="text"
              value={seiNupEdit}
              onChange={(e) => setSeiNupEdit(e.target.value)}
              placeholder="00000.000000/2026-00"
              maxLength={60}
              className="w-44 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            />
            {seiAlterado && (
              <button
                type="button"
                onClick={handleSalvarSeiNup}
                disabled={salvandoSei}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-900 text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {salvandoSei ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                Salvar
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={abrirModalFolhaAvulsa}
            disabled={gerandoAvulsa}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
            title="Baixa 1 página avulsa em branco (sem nome/CPF) para qualquer mês/ano — ideal para enviar no grupo do WhatsApp"
          >
            {gerandoAvulsa ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 text-emerald-700" />
            )}
            Folha Avulsa (WhatsApp)
          </button>

          <button
            type="button"
            data-tip="btn-estagios-folhas-branco"
            onClick={handleBaixarFolhasEmBrancoLote}
            disabled={gerandoFolhasPonto}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            title="Imprime folhas de ponto em branco com feriados de Rio Claro para assinatura nas Secretarias"
          >
            {gerandoFolhasPonto ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Printer className="w-3.5 h-3.5 text-blue-900" />
            )}
            Folhas em Branco (PDF)
          </button>

          <button
            type="button"
            data-tip="btn-estagios-memorando"
            onClick={onAbrirMemorando}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-blue-900 text-white hover:bg-blue-800 transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            Memorando de Pagamento
          </button>
        </div>
      </div>
      {modalFolhaAvulsaNode}

      {/* 4 KPIs de elevação única */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span>Frequências Conferidas</span>
            <span className="font-semibold text-emerald-700 tabular-nums">
              {kpis.pctConferidos}%
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {kpis.totalConferidos}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              de {kpis.totalAtivos} estagiários
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${kpis.pctConferidos}%` }}
            />
          </div>
          <div className="mt-2 text-[11px] text-slate-500 tabular-nums">
            {kpis.totalPontosRecebidos} ponto(s) recebido(s) · {kpis.totalNaoLancados} sem lançamento
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-600">
            Total Líquido (Bolsa + VT + Recesso)
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatarMoedaBRL(kpis.totalLiquido)}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 tabular-nums">
            {kpis.totalAtivosNaFolha} estagiário(s) com pagamento ativo
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-600">Taxa Administrativa CIEE</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatarMoedaBRL(kpis.totalTaxaCiee)}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 tabular-nums">
            {formatarMoedaBRL(folhaAtual.valorTaxaCieePadrao)} × {kpis.totalAtivosNaFolha} ativo(s)
          </div>
        </div>

        <div className="bg-white border border-blue-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-1 text-xs font-semibold text-blue-900">
            <span>Custo Total do Empenho</span>
            <HelpTooltip
              title="Cálculo do Empenho Mensal"
              text={`Regra ativa: ${FORMULAS_LABEL[folhaAtual.formulaRegra]}. Soma do total líquido dos estagiários mais a taxa administrativa CIEE por vínculo ativo na folha.`}
            />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-blue-950 tabular-nums">
            {formatarMoedaBRL(kpis.totalEmpenho)}
          </div>
          <div className="mt-2 text-[11px] text-slate-600 truncate">
            {FORMULAS_LABEL[folhaAtual.formulaRegra]}
          </div>
        </div>
      </div>

      {/* Aviso de folha travada */}
      {folhaTravada && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>Competência finalizada e travada para transparência.</strong>{' '}
              {isAdmin
                ? 'Como administrador do RH, você ainda pode reabrir esta folha caso precise ajustar alguma frequência.'
                : 'Apenas administradores do RH podem reabrir uma folha finalizada.'}
            </span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={handleReabrirFolha}
              disabled={reabrindo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 disabled:opacity-50"
            >
              {reabrindo ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Unlock className="w-3.5 h-3.5" />
              )}
              Reabrir Folha
            </button>
          )}
        </div>
      )}

      {/* Barra de alterações não salvas (salvamento em lote atômico) */}
      {dirtyIds.size > 0 && (
        <div className="sticky top-2 z-20 bg-blue-950 text-white rounded-xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <Save className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>
              <strong className="tabular-nums">{dirtyIds.size}</strong> lançamento(s) alterado(s)
              localmente. Salve em lote para gravar na folha e atualizar o memorando.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDescartarAlteracoes}
              disabled={salvandoLote}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 text-white hover:bg-white/20 disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Descartar
            </button>
            <button
              type="button"
              data-tip="btn-estagios-salvar-lote"
              onClick={handleSalvarLote}
              disabled={salvandoLote}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {salvandoLote ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Salvar Alterações ({dirtyIds.size})
            </button>
          </div>
        </div>
      )}

      {/* Filtros + Ações rápidas de produtividade */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, secretaria, curso ou contrato..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              />
            </div>

            <select
              value={filtroSecretaria}
              onChange={(e) => setFiltroSecretaria(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 max-w-[240px]"
            >
              <option value="">Todas as Secretarias ({secretariasDisponiveis.length})</option>
              {secretariasDisponiveis.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          {!bloqueado && (
            <div className="flex flex-wrap items-center gap-2">
              {kpis.totalNaoLancados > 0 && (
                <button
                  type="button"
                  data-tip="btn-estagios-carregar-ativos"
                  onClick={handleCarregarTodosAtivos30d}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-800 transition-colors"
                >
                  <Users className="w-3.5 h-3.5" />
                  Carregar Ativos (30d) · {kpis.totalNaoLancados}
                </button>
              )}

              <button
                type="button"
                data-tip="btn-estagios-receber-ponto"
                onClick={handleReceberPontoVisiveis}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                title="Marca todas as linhas visíveis na tabela como ponto recebido hoje"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-blue-900" />
                Receber Ponto (Visíveis)
              </button>

              <button
                type="button"
                data-tip="btn-estagios-conferir-visiveis"
                onClick={handleConferirVisiveis}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 transition-colors"
                title="Marca todas as linhas visíveis ativas como conferidas para pagamento"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Conferir Visíveis
              </button>
            </div>
          )}
        </div>

        {/* Abas de filtro rápido */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'pendentes', label: 'Pendentes' },
                { id: 'ocorrencias', label: 'Com Faltas / Recesso' },
                { id: 'conferidos', label: 'Conferidos' },
                { id: 'fora_folha', label: 'Fora da Folha' },
              ] as Array<{ id: FiltroRapido; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFiltroRapido(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  filtroRapido === opt.id
                    ? 'bg-blue-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 tabular-nums">
            Exibindo <strong>{linhasFiltradas.length}</strong> de {linhasCalculadas.length}{' '}
            estagiário(s)
          </span>
        </div>
      </div>

      {/* Tabela inline intuitiva de Frequência & Lançamento */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <th className="py-3 px-4">Estagiário & Secretaria</th>
                <th className="py-3 px-3">Folha de Ponto</th>
                <th className="py-3 px-2 text-center">Dias Base</th>
                <th className="py-3 px-2 text-center">Faltas</th>
                <th className="py-3 px-2 text-center">Recesso</th>
                <th className="py-3 px-3 text-right">Líquido / CIEE</th>
                <th className="py-3 px-4 text-right">Conferência & Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 text-sm">
              {linhasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                    Nenhum estagiário encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                linhasFiltradas.map(({ linha, incluido, calc }) => {
                  const alterada = dirtyIds.has(linha.estagiarioId);
                  const desabilitadoCampo = bloqueado || linha.foraDaFolha;

                  return (
                    <tr
                      key={linha.estagiarioId}
                      className={`transition-colors ${
                        linha.foraDaFolha
                          ? 'bg-slate-50/90 text-slate-500'
                          : alterada
                          ? 'bg-blue-50/40'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {/* Nome & Lotação */}
                      <td className="py-3 px-4 max-w-[270px]">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                              <span className="truncate">{linha.estagiarioNome}</span>
                              {alterada && (
                                <span
                                  className="text-[10px] font-bold text-blue-900 uppercase shrink-0"
                                  title="Alteração pendente de salvamento"
                                >
                                  · editado
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-600 truncate mt-0.5">
                              {linha.secretaria}
                              {linha.curso ? ` · ${linha.curso}` : ''}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                              {linha.matriculaFolha && (
                                <span
                                  className="font-mono font-semibold text-blue-900"
                                  title="Matrícula da Folha de Pagamento (DP)"
                                >
                                  Mat. {linha.matriculaFolha}
                                </span>
                              )}
                              <span>CPF {linha.estagiarioCpfMascarado}</span>
                              {linha.numeroContrato && <span>· Ctr. {linha.numeroContrato}</span>}
                              {!incluido && (
                                <span className="text-amber-700 font-medium">
                                  · Ainda não lançado
                                </span>
                              )}
                              {linha.foraDaFolha && (
                                <span className="text-slate-600 font-semibold">
                                  · Fora da folha
                                </span>
                              )}
                              {linha.alertaTeto24m !== 'normal' && (
                                <span
                                  className={`inline-flex items-center gap-0.5 font-semibold ${
                                    linha.alertaTeto24m === 'excedido'
                                      ? 'text-red-700'
                                      : 'text-amber-700'
                                  }`}
                                  title="Limite legal de 24 meses no mesmo CNPJ (Lei nº 11.788/2008)"
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  {linha.alertaTeto24m === 'excedido'
                                    ? 'Teto 24m excedido'
                                    : 'Próx. teto 24m'}
                                </span>
                              )}
                            </div>
                            {linha.justificativa && (
                              <div
                                className="text-[11px] text-slate-600 italic truncate mt-0.5"
                                title={linha.justificativa}
                              >
                                Obs.: {linha.justificativa}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Ponto & Calendário */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={bloqueado}
                            onClick={() =>
                              atualizarLinha(linha.estagiarioId, {
                                pontoRecebido: !linha.pontoRecebido,
                                dataRecebimentoPonto: !linha.pontoRecebido
                                  ? linha.dataRecebimentoPonto || hojeISO()
                                  : '',
                              })
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                              linha.pontoRecebido
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                                : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                            }`}
                            title={
                              linha.pontoRecebido && linha.dataRecebimentoPonto
                                ? `Folha de ponto recebida em ${linha.dataRecebimentoPonto}`
                                : 'Clique para confirmar recebimento da folha de ponto assinada'
                            }
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            {linha.pontoRecebido ? 'Recebido' : 'Aguardando'}
                          </button>

                          <button
                            type="button"
                            onClick={() => setDrawerEstagiarioId(linha.estagiarioId)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-900 transition-colors"
                            title="Abrir calendário diário de frequência e imprimir folha de ponto"
                          >
                            <CalendarDays className="w-3.5 h-3.5" />
                            <span className="hidden xl:inline">Calendário</span>
                          </button>
                        </div>
                      </td>

                      {/* Dias Trabalhados */}
                      <td className="py-3 px-2 text-center whitespace-nowrap">
                        {!incluido && !bloqueado ? (
                          <button
                            type="button"
                            onClick={() =>
                              atualizarLinha(linha.estagiarioId, {
                                diasTrabalhados: 30,
                                faltas: 0,
                                diasRecessoRemunerado: 0,
                                foraDaFolha: false,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100"
                          >
                            <Plus className="w-3 h-3" />
                            Lançar 30d
                          </button>
                        ) : (
                          <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                            <button
                              type="button"
                              disabled={desabilitadoCampo || linha.diasTrabalhados <= 0}
                              onClick={() =>
                                atualizarLinha(linha.estagiarioId, {
                                  diasTrabalhados: Math.max(0, linha.diasTrabalhados - 1),
                                })
                              }
                              className="px-1.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                              aria-label="Diminuir dias trabalhados"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={31}
                              disabled={desabilitadoCampo}
                              value={linha.diasTrabalhados}
                              onChange={(e) =>
                                atualizarLinha(linha.estagiarioId, {
                                  diasTrabalhados: Math.max(
                                    0,
                                    Math.min(31, Number(e.target.value) || 0)
                                  ),
                                })
                              }
                              className="w-10 text-center text-xs font-bold text-slate-900 py-1 tabular-nums focus:outline-none disabled:bg-slate-50"
                            />
                            <button
                              type="button"
                              disabled={desabilitadoCampo || linha.diasTrabalhados >= 31}
                              onClick={() =>
                                atualizarLinha(linha.estagiarioId, {
                                  diasTrabalhados: Math.min(31, linha.diasTrabalhados + 1),
                                })
                              }
                              className="px-1.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                              aria-label="Aumentar dias trabalhados"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </td>

                      {/* Faltas */}
                      <td className="py-3 px-2 text-center whitespace-nowrap">
                        <div
                          className={`inline-flex items-center border rounded-lg bg-white overflow-hidden ${
                            linha.faltas > 0 ? 'border-red-300 bg-red-50/40' : 'border-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={desabilitadoCampo || linha.faltas <= 0}
                            onClick={() =>
                              atualizarLinha(linha.estagiarioId, {
                                faltas: Math.max(0, linha.faltas - 1),
                              })
                            }
                            className="px-1.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            aria-label="Diminuir faltas"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={31}
                            disabled={desabilitadoCampo}
                            value={linha.faltas}
                            onChange={(e) =>
                              atualizarLinha(linha.estagiarioId, {
                                faltas: Math.max(0, Math.min(31, Number(e.target.value) || 0)),
                              })
                            }
                            className={`w-9 text-center text-xs font-bold py-1 tabular-nums focus:outline-none bg-transparent ${
                              linha.faltas > 0 ? 'text-red-700' : 'text-slate-800'
                            }`}
                          />
                          <button
                            type="button"
                            disabled={desabilitadoCampo || linha.faltas >= 31}
                            onClick={() =>
                              atualizarLinha(linha.estagiarioId, {
                                faltas: Math.min(31, linha.faltas + 1),
                              })
                            }
                            className="px-1.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            aria-label="Aumentar faltas"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      {/* Recesso */}
                      <td className="py-3 px-2 text-center whitespace-nowrap">
                        <div
                          className={`inline-flex items-center border rounded-lg bg-white overflow-hidden ${
                            linha.diasRecessoRemunerado > 0
                              ? 'border-amber-300 bg-amber-50/40'
                              : 'border-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={desabilitadoCampo || linha.diasRecessoRemunerado <= 0}
                            onClick={() =>
                              atualizarLinha(linha.estagiarioId, {
                                diasRecessoRemunerado: Math.max(0, linha.diasRecessoRemunerado - 1),
                              })
                            }
                            className="px-1.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            aria-label="Diminuir recesso"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            disabled={desabilitadoCampo}
                            value={linha.diasRecessoRemunerado}
                            onChange={(e) =>
                              atualizarLinha(linha.estagiarioId, {
                                diasRecessoRemunerado: Math.max(
                                  0,
                                  Math.min(30, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className={`w-9 text-center text-xs font-bold py-1 tabular-nums focus:outline-none bg-transparent ${
                              linha.diasRecessoRemunerado > 0 ? 'text-amber-800' : 'text-slate-800'
                            }`}
                          />
                          <button
                            type="button"
                            disabled={desabilitadoCampo || linha.diasRecessoRemunerado >= 30}
                            onClick={() =>
                              atualizarLinha(linha.estagiarioId, {
                                diasRecessoRemunerado: Math.min(
                                  30,
                                  linha.diasRecessoRemunerado + 1
                                ),
                              })
                            }
                            className="px-1.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            aria-label="Aumentar recesso"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      {/* Líquido & Taxa CIEE */}
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div
                          className={`font-bold tabular-nums ${
                            !incluido || linha.foraDaFolha ? 'text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {formatarMoedaBRL(calc.valorLiquido)}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          {!incluido
                            ? 'Aguardando lançamento'
                            : linha.foraDaFolha
                            ? 'Sem pagamento no mês'
                            : `CIEE ${formatarMoedaBRL(calc.taxaCieeAplicada)}`}
                        </div>
                      </td>

                      {/* Conferência & Ações */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={bloqueado || linha.foraDaFolha}
                            onClick={() =>
                              atualizarLinha(linha.estagiarioId, {
                                conferido: !linha.conferido,
                                pontoRecebido: !linha.conferido ? true : linha.pontoRecebido,
                                dataRecebimentoPonto:
                                  !linha.conferido && !linha.dataRecebimentoPonto
                                    ? hojeISO()
                                    : linha.dataRecebimentoPonto,
                              })
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-40 ${
                              linha.conferido && incluido
                                ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                            title="Confirmar conferência desta frequência para o memorando"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {linha.conferido && incluido ? 'Conferido' : 'Conferir'}
                          </button>

                          <button
                            type="button"
                            disabled={bloqueado}
                            onClick={() =>
                              atualizarLinha(linha.estagiarioId, {
                                foraDaFolha: !linha.foraDaFolha,
                                conferido: !linha.foraDaFolha ? false : linha.conferido,
                              })
                            }
                            className={`p-1.5 rounded-lg border transition-colors disabled:opacity-40 ${
                              linha.foraDaFolha
                                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                                : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                            }`}
                            title={
                              linha.foraDaFolha
                                ? 'Recolocar estagiário na folha de pagamento'
                                : 'Marcar como Fora da Folha nesta competência'
                            }
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const lancExistente = lancamentos.find(
                                (l) => l.estagiarioId === linha.estagiarioId
                              );
                              onAbrirModalDetalhes(
                                lancExistente,
                                linha.estagiario || undefined
                              );
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-900 hover:bg-blue-50 hover:border-blue-300 transition-colors"
                            title="Ajustar valores base (Bolsa/Transporte) ou nº do contrato"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>

                          {linha.salvoNoBanco && !bloqueado && (
                            confirmandoExcluirId === linha.estagiarioId ? (
                              <div className="inline-flex items-center gap-1 ml-1">
                                <button
                                  type="button"
                                  disabled={excluindoId === linha.estagiarioId}
                                  onClick={() => handleExcluirLancamento(linha)}
                                  className="px-2 py-1 rounded-md text-[11px] font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                                >
                                  {excluindoId === linha.estagiarioId ? '...' : 'Remover'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmandoExcluirId(null)}
                                  className="px-1.5 py-1 rounded-md text-[11px] text-slate-600 hover:bg-slate-200"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmandoExcluirId(linha.estagiarioId)}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors"
                                title="Remover lançamento desta competência"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Resumo consolidado por Secretaria (colapsável) */}
      {resumoPorSecretaria.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setResumoSecAberto((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-900" />
              <span className="text-sm font-semibold text-slate-900">
                Resumo Consolidado por Secretaria ({resumoPorSecretaria.length})
              </span>
            </div>
            {resumoSecAberto ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {resumoSecAberto && (
            <div className="overflow-x-auto border-t border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-4">Secretaria</th>
                    <th className="py-2.5 px-3 text-center">Pontos</th>
                    <th className="py-2.5 px-3 text-center">Conferidos</th>
                    <th className="py-2.5 px-3 text-center">Na Folha</th>
                    <th className="py-2.5 px-3 text-right">Líquido</th>
                    <th className="py-2.5 px-3 text-right">Taxa CIEE</th>
                    <th className="py-2.5 px-4 text-right">Total Empenho</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {resumoPorSecretaria.map((sec) => (
                    <tr
                      key={sec.secretaria}
                      onClick={() =>
                        setFiltroSecretaria((prev) =>
                          prev === sec.secretaria ? '' : sec.secretaria
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        filtroSecretaria === sec.secretaria
                          ? 'bg-blue-50/70 font-medium'
                          : 'hover:bg-slate-50'
                      }`}
                      title="Clique para filtrar a tabela acima por esta Secretaria"
                    >
                      <td className="py-2.5 px-4 font-medium text-slate-900">{sec.secretaria}</td>
                      <td className="py-2.5 px-3 text-center text-slate-600">
                        {sec.pontosRecebidos}/{sec.total}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={
                            sec.conferidos === sec.total && sec.total > 0
                              ? 'text-emerald-700 font-semibold'
                              : 'text-slate-700'
                          }
                        >
                          {sec.conferidos}/{sec.total}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-700">
                        {sec.ativosFolha}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-800">
                        {formatarMoedaBRL(sec.liquido)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700">
                        {formatarMoedaBRL(sec.taxaCiee)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-blue-950">
                        {formatarMoedaBRL(sec.liquido + sec.taxaCiee)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Rodapé de fechamento e emissão do Memorando de Pagamento */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-slate-900">
            Fechamento da Competência · {formatarCompetenciaBonita(folhaAtual.ano, folhaAtual.mes)}
          </div>
          <div className="text-xs text-slate-600">
            {dirtyIds.size > 0
              ? `Você tem ${dirtyIds.size} alteração(ões) pendente(s) — salve antes de gerar o memorando definitivo.`
              : kpis.totalConferidos < kpis.totalAtivos
              ? `${kpis.totalAtivos - kpis.totalConferidos} estagiário(s) ainda sem conferência marcada. Você já pode pré-visualizar o Memorando.`
              : 'Todas as frequências estão conferidas e prontas para emissão do Memorando de Pagamento.'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!folhaTravada && (
            confirmandoFinalizar ? (
              <div className="inline-flex items-center gap-2 bg-amber-50 border border-amber-300 rounded-lg px-3 py-1.5">
                <span className="text-xs font-medium text-amber-950">
                  Travar folha para transparência?
                </span>
                <button
                  type="button"
                  disabled={finalizando || dirtyIds.size > 0}
                  onClick={handleConfirmarFinalizar}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-700 text-white hover:bg-amber-800 disabled:opacity-50"
                >
                  {finalizando ? 'Travando...' : 'Confirmar'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmandoFinalizar(false)}
                  className="px-2 py-1 rounded-md text-xs text-slate-700 hover:bg-amber-100"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-tip="btn-estagios-finalizar-folha"
                disabled={dirtyIds.size > 0}
                onClick={() => setConfirmandoFinalizar(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                title={
                  dirtyIds.size > 0
                    ? 'Salve as alterações pendentes antes de finalizar'
                    : 'Finalizar e travar competência'
                }
              >
                <Lock className="w-3.5 h-3.5" />
                Finalizar Folha
              </button>
            )
          )}

          <button
            type="button"
            data-tip="btn-estagios-zip-transparencia"
            onClick={onExportarZipTransparencia}
            disabled={exportandoZip || lancamentos.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-45"
          >
            {exportandoZip ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Archive className="w-3.5 h-3.5 text-blue-900" />
            )}
            4 PDFs Transparência (.zip)
          </button>

          <button
            type="button"
            onClick={onAbrirMemorando}
            disabled={lancamentos.length === 0 && dirtyIds.size === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-900 text-white hover:bg-blue-800 transition-colors disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" />
            Gerar Memorando de Pagamento
          </button>
        </div>
      </div>

      {/* Drawer interativo de calendário diário */}
      <EstagioFrequenciaDrawer
        aberto={Boolean(drawerEstagiarioId && linhaDrawer)}
        estagiario={estagiarioDrawer}
        folha={folhaAtual}
        dadosIniciais={dadosDrawerIniciais}
        bloqueado={bloqueado}
        onClose={() => setDrawerEstagiarioId(null)}
        onAplicar={(dados) => {
          if (!drawerEstagiarioId) return;
          atualizarLinha(drawerEstagiarioId, {
            diasTrabalhados: dados.diasTrabalhados,
            faltas: dados.faltas,
            diasRecessoRemunerado: dados.diasRecessoRemunerado,
            foraDaFolha: dados.foraDaFolha,
            conferido: dados.conferido,
            pontoRecebido: dados.pontoRecebido,
            dataRecebimentoPonto: dados.dataRecebimentoPonto,
            mapaFrequencia: dados.mapaFrequencia,
            justificativa: dados.justificativa,
          });
        }}
        onBaixarFolhaPonto={handleBaixarFolhaPontoIndividual}
      />
    </div>
  );
}
