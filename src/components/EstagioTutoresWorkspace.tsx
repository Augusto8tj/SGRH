import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Award,
  Building2,
  CheckCircle2,
  ClipboardList,
  Copy,
  Database,
  Edit3,
  FileSpreadsheet,
  FileText,
  IdCard,
  Link2,
  Loader2,
  Mail,
  Phone,
  Plus,
  Search,
  Sparkles,
  Unlink,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { Estagiario, TutorEstagio } from '../types/database.ts';
import {
  baixarBlob,
  gerarPdfTextoOficial,
} from '../services/documentEngine.ts';
import {
  formatarCPF,
  formatarDataExtensoPTBR,
  verificarTeto24Meses,
} from '../services/domainRules.ts';
import {
  analisarImportacaoTutoresLocal,
  CAMINHO_CSV_TUTORES_LEGADO,
  decodificarBufferCsv,
  lerArquivoPlanilha,
  parseTextoPlanilhaCsv,
  type ResultadoPreviaImportacaoTutoresLocal,
} from '../services/spreadsheetImporter.ts';
import { CandidatePhotoAvatar } from './CandidatePhotoComponents.tsx';
import { estagiarioToFotoRef } from './EstagiarioDetailCard.tsx';
import {
  criarIndiceTutores,
  normalizarStatusEstagiario,
  normalizarTextoEstagio,
  resolverSecretariaCanonica,
  resolverVinculoTutor,
  type ResultadoReconciliacaoEstagios,
} from '../services/estagiosNormalizer.ts';

export const LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR = 10;

function normalizarNomeComparacao(texto?: string): string {
  return normalizarTextoEstagio(texto);
}

function extrairListaAtividadesTutor(t: TutorEstagio): string[] {
  return [t.atividades1, t.atividades2, t.atividades3]
    .map((a) => (a || '').trim())
    .filter(Boolean);
}

export interface EstagioTutoresWorkspaceProps {
  tutores: TutorEstagio[];
  estagiarios: Estagiario[];
  reconciliacao?: ResultadoReconciliacaoEstagios;
  tutorSelecionadoId: string | null;
  onSelectTutor: (tutorId: string | null) => void;
  onAbrirNovoTutor: () => void;
  onAbrirEditarTutor: (tutor: TutorEstagio) => void;
  onVincularEstagiario: (estagiarioId: string, tutor: TutorEstagio | null) => Promise<void>;
  onImportarTutoresDosEstagiarios: (
    candidatos: Array<{ nome: string; secretaria: string; setor?: string; estagiarioIds: string[] }>
  ) => Promise<void>;
  onSincronizarTutoresLote: (
    previa: ResultadoPreviaImportacaoTutoresLocal,
    chavesSelecionadas: Set<string>,
    vincularEstagiarios: boolean
  ) => Promise<void>;
  onIrParaEstagiario: (estagiarioId: string) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', msg: string) => void;
}

export function EstagioTutoresWorkspace({
  tutores,
  estagiarios,
  reconciliacao,
  tutorSelecionadoId,
  onSelectTutor,
  onAbrirNovoTutor,
  onAbrirEditarTutor,
  onVincularEstagiario,
  onImportarTutoresDosEstagiarios,
  onSincronizarTutoresLote,
  onIrParaEstagiario,
  onNotify,
}: EstagioTutoresWorkspaceProps) {
  const [busca, setBusca] = useState('');
  const [filtroSecretaria, setFiltroSecretaria] = useState('TODAS');
  const [filtroStatus, setFiltroStatus] = useState<'ativos' | 'inativos' | 'todos'>('ativos');
  const [filtroCompletude, setFiltroCompletude] = useState<
    'todos' | 'com_estagiarios' | 'sem_cpf' | 'sem_atividades'
  >('todos');
  const [estagiarioParaVincularId, setEstagiarioParaVincularId] = useState('');
  const [processandoVinculoId, setProcessandoVinculoId] = useState<string | null>(null);
  const [importandoTutores, setImportandoTutores] = useState(false);

  // Importação / Sincronização da Base Legada (Access CSV) ou Planilha CSV/XLSX
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [linhasLegadoCache, setLinhasLegadoCache] = useState<Record<string, unknown>[] | null>(null);
  const [carregandoLegado, setCarregandoLegado] = useState(false);
  const [modalSyncAberto, setModalSyncAberto] = useState(false);
  const [origemSyncLabel, setOrigemSyncLabel] = useState('Base Legada Access (Tutor.csv)');
  const [previaSync, setPreviaSync] = useState<ResultadoPreviaImportacaoTutoresLocal | null>(null);
  const [chavesSyncSelecionadas, setChavesSyncSelecionadas] = useState<Set<string>>(new Set());
  const [filtroModalSync, setFiltroModalSync] = useState<'pendentes' | 'novo' | 'enriquecer' | 'todos'>('pendentes');
  const [buscaModalSync, setBuscaModalSync] = useState('');
  const [vincularEstagiariosAuto, setVincularEstagiariosAuto] = useState(true);
  const [sincronizandoLote, setSincronizandoLote] = useState(false);

  // Carrega silenciosamente a tabela legada anexada (Access) para detectar tutores faltantes/incompletos
  useEffect(() => {
    let cancelado = false;
    fetch(CAMINHO_CSV_TUTORES_LEGADO)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf || cancelado) return;
        const texto = decodificarBufferCsv(buf);
        const rows = parseTextoPlanilhaCsv(texto);
        if (!cancelado && rows.length > 0) {
          setLinhasLegadoCache(rows);
        }
      })
      .catch(() => {
        // Silencioso se o asset não estiver disponível
      });
    return () => {
      cancelado = true;
    };
  }, []);

  const diagnosticoLegado = useMemo(() => {
    if (!linhasLegadoCache || linhasLegadoCache.length === 0) return null;
    return analisarImportacaoTutoresLocal(linhasLegadoCache, tutores, estagiarios);
  }, [linhasLegadoCache, tutores, estagiarios]);

  const indiceTutores = useMemo(
    () => reconciliacao?.indiceTutores ?? criarIndiceTutores(tutores),
    [reconciliacao, tutores]
  );

  // Mapeia estagiários supervisionados por cada tutor via motor canônico (ID, código legado, duplicados consolidados e nome sem títulos)
  const estagiariosPorTutorId = useMemo(() => {
    const mapa = new Map<string, Estagiario[]>();
    for (const t of tutores) {
      if (t.id) mapa.set(t.id, []);
    }

    for (const e of estagiarios) {
      const vinculo =
        (e.id ? reconciliacao?.vinculoPorEstagiarioId.get(e.id) : undefined) ??
        resolverVinculoTutor(e, indiceTutores);
      const tid = vinculo.tutorIdCanonico || vinculo.tutor?.id;
      if (tid) {
        const atual = mapa.get(tid) ?? [];
        atual.push(e);
        mapa.set(tid, atual);
      }
    }

    for (const [, lista] of mapa) {
      lista.sort((a, b) => {
        const sa = normalizarStatusEstagiario(a.status);
        const sb = normalizarStatusEstagiario(b.status);
        if (sa === 'ativo' && sb !== 'ativo') return -1;
        if (sa !== 'ativo' && sb === 'ativo') return 1;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
    }
    return mapa;
  }, [tutores, estagiarios, reconciliacao, indiceTutores]);

  // Detecta tutores informados apenas em texto avulso nos estagiários que ainda não correspondem a nenhum tutor cadastrado
  const tutoresPendentesImportacao = useMemo(() => {
    const agrupado = new Map<
      string,
      { nome: string; secretaria: string; setor?: string; estagiarioIds: string[] }
    >();

    for (const e of estagiarios) {
      const vinculo =
        (e.id ? reconciliacao?.vinculoPorEstagiarioId.get(e.id) : undefined) ??
        resolverVinculoTutor(e, indiceTutores);
      if (vinculo.metodo !== 'texto_avulso') continue;
      const nomeLimpo = vinculo.nomeExibicao.trim();
      if (!nomeLimpo) continue;
      const chave = normalizarNomeComparacao(nomeLimpo);
      if (!chave) continue;
      const atual = agrupado.get(chave);
      if (atual) {
        if (e.id) atual.estagiarioIds.push(e.id);
      } else {
        const secRes = resolverSecretariaCanonica({
          secretariaRaw: e.secretaria,
          setorRaw: e.setor,
        });
        agrupado.set(chave, {
          nome: nomeLimpo,
          secretaria: secRes.secretariaEfetiva || e.secretaria || 'Não Informada',
          setor: e.setor,
          estagiarioIds: e.id ? [e.id] : [],
        });
      }
    }

    return Array.from(agrupado.values()).sort((a, b) => b.estagiarioIds.length - a.estagiarioIds.length);
  }, [estagiarios, reconciliacao, indiceTutores]);

  // Estagiários ativos sem nenhum tutor vinculado (usando resolução canônica)
  const estagiariosAtivosSemTutor = useMemo(() => {
    return estagiarios
      .filter((e) => {
        if (normalizarStatusEstagiario(e.status) !== 'ativo') return false;
        const vinculo =
          (e.id ? reconciliacao?.vinculoPorEstagiarioId.get(e.id) : undefined) ??
          resolverVinculoTutor(e, indiceTutores);
        return !vinculo.tutor;
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [estagiarios, reconciliacao, indiceTutores]);

  const secretariasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    tutores.forEach((t) => {
      if (t.secretaria?.trim()) set.add(t.secretaria.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tutores]);

  const tutoresFiltrados = useMemo(() => {
    const q = normalizarNomeComparacao(busca);
    const qDigits = busca.replace(/\D/g, '');
    return tutores.filter((t) => {
      if (filtroStatus === 'ativos' && !t.ativo) return false;
      if (filtroStatus === 'inativos' && t.ativo) return false;
      if (filtroSecretaria !== 'TODAS' && t.secretaria !== filtroSecretaria) return false;

      if (filtroCompletude === 'com_estagiarios') {
        const qtdAtivos = (t.id ? estagiariosPorTutorId.get(t.id) || [] : []).filter(
          (e) => e.status === 'ativo'
        ).length;
        if (qtdAtivos === 0) return false;
      } else if (filtroCompletude === 'sem_cpf') {
        if (t.cpf && t.cpf.replace(/\D/g, '').length >= 10) return false;
      } else if (filtroCompletude === 'sem_atividades') {
        if (extrairListaAtividadesTutor(t).length >= 3) return false;
      }

      if (!q) return true;
      if (qDigits.length >= 3 && (t.cpf || '').includes(qDigits)) return true;
      const texto = normalizarNomeComparacao(
        [
          t.nome,
          t.codigoLegado,
          t.matricula,
          t.cargo,
          t.formacao,
          t.registroConselho,
          t.secretaria,
          t.setor,
          t.email,
          t.telefone,
          t.atividades1,
          t.atividades2,
          t.atividades3,
        ]
          .filter(Boolean)
          .join(' ')
      );
      return texto.includes(q);
    });
  }, [tutores, busca, filtroSecretaria, filtroStatus, filtroCompletude, estagiariosPorTutorId]);

  // Mantém um tutor selecionado quando a lista muda
  useEffect(() => {
    if (tutoresFiltrados.length === 0) {
      if (tutorSelecionadoId !== null) onSelectTutor(null);
      return;
    }
    const existe = tutoresFiltrados.some((t) => t.id === tutorSelecionadoId);
    if (!existe && tutoresFiltrados[0]?.id) {
      onSelectTutor(tutoresFiltrados[0].id);
    }
  }, [tutoresFiltrados, tutorSelecionadoId, onSelectTutor]);

  const tutorSelecionado = useMemo(
    () => tutoresFiltrados.find((t) => t.id === tutorSelecionadoId) || tutoresFiltrados[0] || null,
    [tutoresFiltrados, tutorSelecionadoId]
  );

  const supervisionadosDoSelecionado = useMemo(
    () => (tutorSelecionado?.id ? estagiariosPorTutorId.get(tutorSelecionado.id) || [] : []),
    [tutorSelecionado, estagiariosPorTutorId]
  );

  const ativosDoSelecionado = useMemo(
    () => supervisionadosDoSelecionado.filter((e) => e.status === 'ativo'),
    [supervisionadosDoSelecionado]
  );

  const atividadesDoSelecionado = useMemo(
    () => (tutorSelecionado ? extrairListaAtividadesTutor(tutorSelecionado) : []),
    [tutorSelecionado]
  );

  const kpis = useMemo(() => {
    const ativos = tutores.filter((t) => t.ativo);
    let totalSupervisionadosAtivos = 0;
    let tutoresAlertaLimite = 0;
    let comCpf = 0;
    let comAtividades = 0;
    for (const t of ativos) {
      const qtd = (t.id ? estagiariosPorTutorId.get(t.id) || [] : []).filter(
        (e) => e.status === 'ativo'
      ).length;
      totalSupervisionadosAtivos += qtd;
      if (qtd >= 8) tutoresAlertaLimite++;
      if (t.cpf && t.cpf.replace(/\D/g, '').length >= 10) comCpf++;
      if (extrairListaAtividadesTutor(t).length >= 3) comAtividades++;
    }
    return {
      tutoresAtivos: ativos.length,
      tutoresTotal: tutores.length,
      totalSupervisionadosAtivos,
      tutoresAlertaLimite,
      semTutorAtivos: estagiariosAtivosSemTutor.length,
      comCpf,
      comAtividades,
    };
  }, [tutores, estagiariosPorTutorId, estagiariosAtivosSemTutor]);

  const itensModalSyncFiltrados = useMemo(() => {
    if (!previaSync) return [];
    const q = normalizarNomeComparacao(buscaModalSync);
    return previaSync.itens.filter((item) => {
      if (filtroModalSync === 'pendentes' && item.acao === 'identico') return false;
      if (filtroModalSync === 'novo' && item.acao !== 'novo') return false;
      if (filtroModalSync === 'enriquecer' && item.acao !== 'enriquecer') return false;
      if (!q) return true;
      const texto = normalizarNomeComparacao(
        [
          item.dados.nome,
          item.dados.cpf,
          item.dados.secretaria,
          item.dados.setor,
          item.dados.formacao,
          item.dados.cargo,
          item.codigosLegados.join(' '),
        ]
          .filter(Boolean)
          .join(' ')
      );
      return texto.includes(q);
    });
  }, [previaSync, filtroModalSync, buscaModalSync]);

  function abrirModalComPrevia(
    resultado: ResultadoPreviaImportacaoTutoresLocal,
    origemLabel: string
  ) {
    setOrigemSyncLabel(origemLabel);
    setPreviaSync(resultado);
    const selecionados = new Set<string>();
    for (const item of resultado.itens) {
      if (item.acao === 'novo' || item.acao === 'enriquecer') {
        selecionados.add(item.chave);
      }
    }
    setChavesSyncSelecionadas(selecionados);
    setFiltroModalSync(selecionados.size > 0 ? 'pendentes' : 'todos');
    setBuscaModalSync('');
    setVincularEstagiariosAuto(true);
    setModalSyncAberto(true);
  }

  async function handleAbrirBaseLegada() {
    if (diagnosticoLegado) {
      abrirModalComPrevia(diagnosticoLegado, 'Base Legada Access (Tutor.csv)');
      return;
    }
    setCarregandoLegado(true);
    try {
      const res = await fetch(CAMINHO_CSV_TUTORES_LEGADO);
      if (!res.ok) {
        throw new Error('Não foi possível localizar o arquivo Tutor.csv da base legada.');
      }
      const buf = await res.arrayBuffer();
      const rows = parseTextoPlanilhaCsv(decodificarBufferCsv(buf));
      if (rows.length === 0) {
        throw new Error('A planilha legada de tutores está vazia.');
      }
      setLinhasLegadoCache(rows);
      const analise = analisarImportacaoTutoresLocal(rows, tutores, estagiarios);
      abrirModalComPrevia(analise, 'Base Legada Access (Tutor.csv)');
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao ler a base legada de tutores.'
      );
    } finally {
      setCarregandoLegado(false);
    }
  }

  async function handleUploadPlanilhaTutores(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCarregandoLegado(true);
    try {
      const rows = await lerArquivoPlanilha(file);
      if (rows.length === 0) {
        throw new Error('Nenhum registro encontrado no arquivo enviado.');
      }
      const analise = analisarImportacaoTutoresLocal(rows, tutores, estagiarios);
      abrirModalComPrevia(analise, file.name);
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao ler a planilha de tutores.'
      );
    } finally {
      setCarregandoLegado(false);
    }
  }

  async function handleConfirmarSincronizacaoLote() {
    if (!previaSync || chavesSyncSelecionadas.size === 0) return;
    setSincronizandoLote(true);
    try {
      await onSincronizarTutoresLote(
        previaSync,
        chavesSyncSelecionadas,
        vincularEstagiariosAuto
      );
      setModalSyncAberto(false);
    } finally {
      setSincronizandoLote(false);
    }
  }

  function toggleSelecionarItemSync(chave: string) {
    setChavesSyncSelecionadas((prev) => {
      const next = new Set(prev);
      if (next.has(chave)) next.delete(chave);
      else next.add(chave);
      return next;
    });
  }

  function toggleSelecionarTodosVisiveisSync() {
    const elegiveis = itensModalSyncFiltrados.filter((i) => i.acao !== 'identico');
    const todosMarcados =
      elegiveis.length > 0 && elegiveis.every((i) => chavesSyncSelecionadas.has(i.chave));
    setChavesSyncSelecionadas((prev) => {
      const next = new Set(prev);
      if (todosMarcados) {
        elegiveis.forEach((i) => next.delete(i.chave));
      } else {
        elegiveis.forEach((i) => next.add(i.chave));
      }
      return next;
    });
  }

  async function handleCopiar(valor: string, rotulo: string) {
    try {
      await navigator.clipboard.writeText(valor);
      onNotify('sucesso', `${rotulo} copiado.`);
    } catch {
      onNotify('erro', `Não foi possível copiar ${rotulo.toLowerCase()}.`);
    }
  }

  async function handleVincularSelecionado() {
    if (!tutorSelecionado || !estagiarioParaVincularId) return;
    setProcessandoVinculoId(estagiarioParaVincularId);
    try {
      await onVincularEstagiario(estagiarioParaVincularId, tutorSelecionado);
      setEstagiarioParaVincularId('');
    } finally {
      setProcessandoVinculoId(null);
    }
  }

  async function handleDesvincular(estagiarioId: string) {
    setProcessandoVinculoId(estagiarioId);
    try {
      await onVincularEstagiario(estagiarioId, null);
    } finally {
      setProcessandoVinculoId(null);
    }
  }

  async function handleImportarTutores() {
    if (tutoresPendentesImportacao.length === 0) return;
    setImportandoTutores(true);
    try {
      await onImportarTutoresDosEstagiarios(tutoresPendentesImportacao);
    } finally {
      setImportandoTutores(false);
    }
  }

  async function handleExportarPdfTutores() {
    try {
      const linhas = tutoresFiltrados.map((t, idx) => {
        const lista = t.id ? estagiariosPorTutorId.get(t.id) || [] : [];
        const ativos = lista.filter((e) => e.status === 'ativo');
        const situacaoLimite =
          ativos.length > LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR
            ? 'EXCEDE LIMITE LEGAL (Art. 9º, III)'
            : ativos.length >= 8
              ? 'ATENÇÃO (PRÓXIMO AO LIMITE DE 10)'
              : 'REGULAR';
        const nomesEstagiarios =
          ativos.length > 0
            ? ativos
                .map(
                  (e) =>
                    `   - ${e.nome} (${e.curso || 'Curso N/I'} · ${e.mesesAcumuladosCnpj.toFixed(1)}m)`
                )
                .join('\n')
            : '   - Nenhum estagiário ativo vinculado';
        const atividades = extrairListaAtividadesTutor(t);

        return [
          `${idx + 1}. ${t.nome}${t.cpf ? ` · CPF ${formatarCPF(t.cpf)}` : ''}${t.matricula ? ` (Mat. ${t.matricula})` : ''} — ${t.ativo ? 'Ativo' : 'Inativo'}`,
          `   Lotação: ${t.secretaria}${t.setor ? ` · ${t.setor}` : ''} | Cargo: ${t.cargo || 'N/I'}`,
          `   Formação: ${t.formacao || 'N/I'}${t.registroConselho ? ` | Conselho: ${t.registroConselho}` : ''}`,
          `   Contato: ${[t.email, t.telefone].filter(Boolean).join(' · ') || 'N/I'}`,
          ...(atividades.length > 0
            ? [`   Atividades CIEE: ${atividades.map((a, i) => `(${i + 1}) ${a}`).join(' ')}`]
            : []),
          `   Capacidade Legal: ${ativos.length}/${LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR} estagiários ativos (${situacaoLimite})`,
          nomesEstagiarios,
        ].join('\n');
      });

      const corpo = [
        `RELATÓRIO DE TUTORES E SUPERVISORES DE ESTÁGIO (LEI FEDERAL Nº 11.788/2008, ART. 9º, III)`,
        `Emitido em ${formatarDataExtensoPTBR()} · Total listado: ${tutoresFiltrados.length} tutor(es)`,
        `Regra legal: cada servidor supervisor pode orientar e supervisionar até 10 (dez) estagiários simultaneamente.`,
        ``,
        ...linhas,
      ].join('\n\n');

      const blob = await gerarPdfTextoOficial({
        titulo: 'RELATÓRIO DE TUTORES E SUPERVISÃO DE ESTÁGIO',
        subtitulo: `Lei Federal nº 11.788/2008 · Art. 9º, inciso III · ${tutoresFiltrados.length} supervisor(es)`,
        corpo,
      });
      baixarBlob(blob, `PMRC_Relatorio_Tutores_Estagio_${new Date().toISOString().slice(0, 10)}.pdf`);
      onNotify('sucesso', 'Relatório de Tutores em PDF gerado com sucesso.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar PDF de tutores.');
    }
  }

  function handleExportarExcelTutores() {
    try {
      const linhas = tutoresFiltrados.map((t) => {
        const lista = t.id ? estagiariosPorTutorId.get(t.id) || [] : [];
        const ativos = lista.filter((e) => e.status === 'ativo');
        return {
          CodigoLegado: t.codigoLegado || '',
          Nome: t.nome,
          CPF: t.cpf ? formatarCPF(t.cpf) : '',
          Matricula: t.matricula || '',
          Status: t.ativo ? 'Ativo' : 'Inativo',
          Secretaria: t.secretaria,
          LocalSetor: t.setor || '',
          Cargo: t.cargo || '',
          Formacao: t.formacao || '',
          RegistroConselho: t.registroConselho || '',
          Email: t.email || '',
          CelularTelefone: t.telefone || '',
          Atividades1: t.atividades1 || '',
          Atividades2: t.atividades2 || '',
          Atividades3: t.atividades3 || '',
          EstagiariosAtivos: ativos.length,
          LimiteLegal: LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR,
          SituacaoArt9:
            ativos.length > LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR
              ? 'EXCEDIDO'
              : ativos.length >= 8
                ? 'ATENCAO'
                : 'REGULAR',
          EstagiariosSupervisionados: ativos.map((e) => e.nome).join('; '),
          Observacoes: t.observacoes || '',
        };
      });
      const ws = XLSX.utils.json_to_sheet(linhas);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Tutores_Estagio');
      XLSX.writeFile(wb, `PMRC_Tutores_Estagio_${new Date().toISOString().slice(0, 10)}.xlsx`);
      onNotify('sucesso', 'Planilha de Tutores (.xlsx) exportada.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao exportar Excel de tutores.');
    }
  }

  const pendentesLegadoCount = (diagnosticoLegado?.novos || 0) + (diagnosticoLegado?.enriquecer || 0);

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls,.json"
        className="hidden"
        onChange={(e) => void handleUploadPlanilhaTutores(e)}
      />

      {/* KPIs de Supervisão */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setFiltroStatus('ativos');
            setFiltroCompletude('todos');
          }}
          className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 transition-colors"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Tutores Ativos
          </p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {kpis.tutoresAtivos}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {kpis.comCpf} com CPF · {kpis.comAtividades} com 3 atividades
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFiltroCompletude('com_estagiarios')}
          className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 transition-colors"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Estagiários Supervisionados
          </p>
          <p className="text-2xl font-bold text-blue-900 tabular-nums mt-1">
            {kpis.totalSupervisionadosAtivos}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Ativos com tutor vinculado</p>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Alerta Limite (≥ 8 / 10)
          </p>
          <p
            className={`text-2xl font-bold tabular-nums mt-1 ${
              kpis.tutoresAlertaLimite > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {kpis.tutoresAlertaLimite}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Art. 9º, III · Lei 11.788/08</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Ativos Sem Tutor
          </p>
          <p
            className={`text-2xl font-bold tabular-nums mt-1 ${
              kpis.semTutorAtivos > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {kpis.semTutorAtivos}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Pendentes de vinculação</p>
        </div>
      </div>

      {/* Alerta inteligente da Base Legada Access (Tutor.csv) */}
      {diagnosticoLegado && pendentesLegadoCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Database className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-950">
                Base Legada do Access pronta para sincronização:{' '}
                {diagnosticoLegado.novos > 0 && (
                  <span>{diagnosticoLegado.novos} tutor(es) não carregado(s)</span>
                )}
                {diagnosticoLegado.novos > 0 && diagnosticoLegado.enriquecer > 0 && ' e '}
                {diagnosticoLegado.enriquecer > 0 && (
                  <span>
                    {diagnosticoLegado.enriquecer} já cadastrado(s) com dados a completar
                  </span>
                )}
              </p>
              <p className="text-xs text-amber-900/80 mt-0.5">
                Importa em lote CPF, Formação, Registro no Conselho, E-mail, Celular, Local/Setor e
                as 3 Atividades CIEE — consolidando automaticamente{' '}
                {diagnosticoLegado.duplicatasConsolidadas} duplicata(s) do Access e descartando{' '}
                {diagnosticoLegado.ignoradas.length} linha(s) inválida(s).
                {diagnosticoLegado.totalEstagiariosParaVincular > 0 &&
                  ` Também vincula automaticamente ${diagnosticoLegado.totalEstagiariosParaVincular} estagiário(s).`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={carregandoLegado}
            onClick={() => void handleAbrirBaseLegada()}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {carregandoLegado ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Revisar e Sincronizar ({pendentesLegadoCount})
          </button>
        </div>
      )}

      {/* Assistente de Importação Automática a partir do campo TUTOR NOME dos Estagiários */}
      {tutoresPendentesImportacao.length > 0 && (
        <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Sparkles className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-blue-950">
                Detectamos {tutoresPendentesImportacao.length} tutor(es) citados nos estagiários
                ainda não registrados aqui
              </p>
              <p className="text-xs text-blue-900/80 mt-0.5">
                Exemplos:{' '}
                {tutoresPendentesImportacao
                  .slice(0, 4)
                  .map((t) => `${t.nome} (${t.estagiarioIds.length})`)
                  .join(' · ')}
                {tutoresPendentesImportacao.length > 4
                  ? ` e mais ${tutoresPendentesImportacao.length - 4}`
                  : ''}
                . Cadastre todos automaticamente e vincule os estagiários em 1 clique.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={importandoTutores}
            onClick={() => void handleImportarTutores()}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {importandoTutores ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserCheck className="w-4 h-4" />
            )}
            Importar {tutoresPendentesImportacao.length} Tutor(es)
          </button>
        </div>
      )}

      {/* Barra de filtros e ações */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar nome, CPF, formação, conselho, local ou atividades..."
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            />
          </div>

          <select
            value={filtroSecretaria}
            onChange={(e) => setFiltroSecretaria(e.target.value)}
            className="min-h-[38px] max-w-[220px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="TODAS">Todas as Secretarias</option>
            {secretariasDisponiveis.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value as 'ativos' | 'inativos' | 'todos')}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="ativos">Somente Ativos</option>
            <option value="inativos">Somente Inativos</option>
            <option value="todos">Todos os Status</option>
          </select>

          <select
            value={filtroCompletude}
            onChange={(e) =>
              setFiltroCompletude(
                e.target.value as 'todos' | 'com_estagiarios' | 'sem_cpf' | 'sem_atividades'
              )
            }
            className="min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="todos">Cadastro: Todos</option>
            <option value="com_estagiarios">Com estagiários ativos</option>
            <option value="sem_cpf">Sem CPF informado</option>
            <option value="sem_atividades">Sem 3 atividades CIEE</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={carregandoLegado}
            onClick={() => void handleAbrirBaseLegada()}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            title="Carregar e reconciliar os tutores da tabela legada do Access (Tutor.csv)"
          >
            {carregandoLegado ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Database className="w-3.5 h-3.5" />
            )}
            Base Legada Access
          </button>
          <button
            type="button"
            disabled={carregandoLegado}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            title="Importar outra planilha CSV ou Excel de Tutores"
          >
            <Upload className="w-3.5 h-3.5" />
            Importar CSV/Excel
          </button>
          <button
            type="button"
            onClick={() => void handleExportarPdfTutores()}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={handleExportarExcelTutores}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={onAbrirNovoTutor}
            className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo Tutor
          </button>
        </div>
      </div>

      {/* Layout Mestre-Detalhe: Tabela de Tutores + Card Completo do Tutor */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between text-xs text-slate-600">
            <span>
              Exibindo <strong className="text-slate-900">{tutoresFiltrados.length}</strong> de{' '}
              <strong className="text-slate-900">{tutores.length}</strong> tutor(es)
            </span>
            {(busca || filtroSecretaria !== 'TODAS' || filtroCompletude !== 'todos' || filtroStatus !== 'ativos') && (
              <button
                type="button"
                onClick={() => {
                  setBusca('');
                  setFiltroSecretaria('TODAS');
                  setFiltroStatus('ativos');
                  setFiltroCompletude('todos');
                }}
                className="text-blue-900 hover:underline font-medium"
              >
                Limpar filtros
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="py-3 px-4 font-semibold">Tutor / Cargo / CPF</th>
                  <th className="py-3 px-4 font-semibold">Lotação / Formação</th>
                  <th className="py-3 px-4 font-semibold">Capacidade (Art. 9º)</th>
                  <th className="py-3 px-4 font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tutoresFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500 text-xs">
                      Nenhum tutor encontrado com os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  tutoresFiltrados.map((t) => {
                    const lista = t.id ? estagiariosPorTutorId.get(t.id) || [] : [];
                    const qtdAtivos = lista.filter((e) => e.status === 'ativo').length;
                    const pct = Math.min(100, (qtdAtivos / LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR) * 100);
                    const excedido = qtdAtivos > LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR;
                    const atencao = qtdAtivos >= 8 && !excedido;
                    const selecionado = tutorSelecionado?.id === t.id;
                    const qtdAtividades = extrairListaAtividadesTutor(t).length;

                    return (
                      <tr
                        key={t.id}
                        onClick={() => t.id && onSelectTutor(t.id)}
                        className={`cursor-pointer transition-colors ${
                          selecionado ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-slate-900">{t.nome}</p>
                            {t.codigoLegado && (
                              <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                #{t.codigoLegado}
                              </span>
                            )}
                            {!t.ativo && (
                              <span className="text-[11px] font-medium text-slate-500">
                                · Inativo
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {[
                              t.cargo,
                              t.cpf ? `CPF ${formatarCPF(t.cpf)}` : null,
                              t.registroConselho,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Cargo não informado'}
                          </p>
                        </td>

                        <td className="py-3 px-4">
                          <p className="text-xs font-medium text-slate-800 line-clamp-1">
                            {t.secretaria}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                            {[t.setor, t.formacao].filter(Boolean).join(' · ') || '—'}
                          </p>
                          {qtdAtividades > 0 && (
                            <p className="text-[11px] text-emerald-700 mt-0.5 inline-flex items-center gap-1">
                              <ClipboardList className="w-3 h-3" />
                              {qtdAtividades} atividade(s) CIEE
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-4 min-w-[140px]">
                          <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                            <span
                              className={`font-semibold ${
                                excedido
                                  ? 'text-rose-700'
                                  : atencao
                                    ? 'text-amber-700'
                                    : 'text-slate-800'
                              }`}
                            >
                              {qtdAtivos} / {LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {excedido ? 'Excedido' : atencao ? 'Atenção' : 'Regular'}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1.5">
                            <div
                              className={`h-full rounded-full ${
                                excedido
                                  ? 'bg-rose-600'
                                  : atencao
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-600'
                              }`}
                              style={{ width: `${Math.max(qtdAtivos > 0 ? 8 : 0, pct)}%` }}
                            />
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right" onClick={(ev) => ev.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => onAbrirEditarTutor(t)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Card de Detalhes do Tutor Selecionado */}
        <div className="xl:col-span-5 xl:sticky xl:top-4">
          {tutorSelecionado ? (
            <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Ficha do Tutor / Supervisor
                  </span>
                  {tutorSelecionado.codigoLegado && (
                    <span className="text-[10px] font-mono text-slate-600 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                      Cód. {tutorSelecionado.codigoLegado}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onAbrirEditarTutor(tutorSelecionado)}
                  className="px-2.5 py-1 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Editar
                </button>
              </div>

              <div className="p-4 space-y-4 text-xs">
                {/* Identificação do Tutor */}
                <div className="pb-3 border-b border-slate-100 space-y-1">
                  <h3 className="text-base font-bold text-slate-900">{tutorSelecionado.nome}</h3>
                  <p className="text-xs text-slate-600">
                    <span
                      className={`font-semibold ${
                        tutorSelecionado.ativo ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {tutorSelecionado.ativo ? 'Tutor Ativo' : 'Tutor Inativo'}
                    </span>
                    {tutorSelecionado.matricula ? ` · Matrícula ${tutorSelecionado.matricula}` : ''}
                    {tutorSelecionado.cargo ? ` · ${tutorSelecionado.cargo}` : ''}
                  </p>
                  <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    {tutorSelecionado.secretaria}
                    {tutorSelecionado.setor ? ` · ${tutorSelecionado.setor}` : ''}
                  </p>
                </div>

                {/* CPF, Formação, Conselho & Contato */}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 pb-3 border-b border-slate-100">
                  <div>
                    <dt className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                      <IdCard className="w-3 h-3" />
                      CPF (CIEE)
                    </dt>
                    <dd className="font-mono font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                      {tutorSelecionado.cpf ? (
                        <>
                          <span>{formatarCPF(tutorSelecionado.cpf)}</span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopiar(formatarCPF(tutorSelecionado.cpf!), 'CPF do tutor')
                            }
                            className="text-slate-400 hover:text-blue-900"
                            title="Copiar CPF"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </>
                      ) : (
                        <span className="text-slate-400 font-sans">Não informado</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                      <Award className="w-3 h-3" />
                      Registro Conselho
                    </dt>
                    <dd className="font-mono text-slate-800 mt-0.5">
                      {tutorSelecionado.registroConselho || '—'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[11px] text-slate-500">Formação Acadêmica</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">
                      {tutorSelecionado.formacao || 'Não informada'}
                    </dd>
                  </div>
                  <div className="col-span-2 space-y-1 pt-1">
                    {tutorSelecionado.email && (
                      <div className="flex items-center justify-between gap-2 text-slate-700">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{tutorSelecionado.email}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopiar(tutorSelecionado.email!, 'E-mail')}
                          className="text-slate-400 hover:text-blue-900 shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {tutorSelecionado.telefone && (
                      <div className="flex items-center justify-between gap-2 text-slate-700">
                        <span className="inline-flex items-center gap-1.5 truncate font-mono tabular-nums">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          {tutorSelecionado.telefone}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopiar(tutorSelecionado.telefone!, 'Telefone')}
                          className="text-slate-400 hover:text-blue-900 shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {!tutorSelecionado.email && !tutorSelecionado.telefone && (
                      <p className="text-[11px] text-slate-400 italic">
                        Sem e-mail ou telefone cadastrado para este tutor.
                      </p>
                    )}
                  </div>
                </dl>

                {/* Atividades Padrão CIEE (1, 2 e 3) */}
                <div className="pb-3 border-b border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1.5">
                      <ClipboardList className="w-3.5 h-3.5" />
                      Atividades Padrão CIEE ({atividadesDoSelecionado.length}/3)
                    </h4>
                    {atividadesDoSelecionado.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopiar(
                            atividadesDoSelecionado.map((a, i) => `${i + 1}. ${a}`).join('\n'),
                            'Atividades do estágio'
                          )
                        }
                        className="text-[11px] text-blue-900 hover:underline inline-flex items-center gap-1 font-medium"
                      >
                        <Copy className="w-3 h-3" />
                        Copiar
                      </button>
                    )}
                  </div>
                  {atividadesDoSelecionado.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic">
                      Nenhuma atividade padrão cadastrada. Clique em Editar para informar as 3
                      atividades usadas na Abertura de Vaga CIEE.
                    </p>
                  ) : (
                    <ol className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 list-decimal list-inside">
                      {atividadesDoSelecionado.map((ativ, idx) => (
                        <li key={idx} className="leading-snug">
                          {ativ}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                {/* Capacidade Legal Art. 9º, III */}
                <div className="pb-3 border-b border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      Capacidade Legal (Lei 11.788/2008)
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        ativosDoSelecionado.length > LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR
                          ? 'text-rose-700'
                          : ativosDoSelecionado.length >= 8
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {ativosDoSelecionado.length} / {LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR} ativos
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        ativosDoSelecionado.length > LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR
                          ? 'bg-rose-600'
                          : ativosDoSelecionado.length >= 8
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            ativosDoSelecionado.length > 0 ? 8 : 0,
                            (ativosDoSelecionado.length / LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {ativosDoSelecionado.length > LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR
                      ? 'Acima do teto legal de 10 estagiários simultâneos (Art. 9º, III). Redistribua estagiários.'
                      : `Saldo disponível: ${Math.max(
                          0,
                          LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR - ativosDoSelecionado.length
                        )} vaga(s) de supervisão.`}
                  </p>
                </div>

                {/* Vincular rapidamente estagiário sem tutor */}
                {tutorSelecionado.ativo && estagiariosAtivosSemTutor.length > 0 && (
                  <div className="pb-3 border-b border-slate-100 space-y-2">
                    <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500 block">
                      Vincular estagiário sem tutor ({estagiariosAtivosSemTutor.length})
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={estagiarioParaVincularId}
                        onChange={(e) => setEstagiarioParaVincularId(e.target.value)}
                        className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                      >
                        <option value="">Selecionar estagiário ativo...</option>
                        {estagiariosAtivosSemTutor.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.nome} — {e.secretaria}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!estagiarioParaVincularId || Boolean(processandoVinculoId)}
                        onClick={() => void handleVincularSelecionado()}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        Vincular
                      </button>
                    </div>
                  </div>
                )}

                {/* Lista de estagiários supervisionados */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Estagiários Vinculados ({supervisionadosDoSelecionado.length})
                  </h4>

                  {supervisionadosDoSelecionado.length === 0 ? (
                    <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      Nenhum estagiário vinculado a este supervisor.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                      {supervisionadosDoSelecionado.map((est) => {
                        const teto = verificarTeto24Meses(est.mesesAcumuladosCnpj, est.pcd);
                        return (
                          <div
                            key={est.id}
                            className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CandidatePhotoAvatar candidato={estagiarioToFotoRef(est)} size="sm" />
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => est.id && onIrParaEstagiario(est.id)}
                                  className="font-semibold text-slate-900 hover:text-blue-900 text-left truncate block max-w-full"
                                >
                                  {est.nome}
                                </button>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {est.curso || 'Curso N/I'} ·{' '}
                                  <span
                                    className={`font-mono tabular-nums ${
                                      teto.nivel === 'excedido'
                                        ? 'text-rose-700 font-semibold'
                                        : teto.nivel === 'atencao'
                                          ? 'text-amber-700 font-semibold'
                                          : ''
                                    }`}
                                  >
                                    {est.mesesAcumuladosCnpj.toFixed(1)}m
                                  </span>
                                  {est.status !== 'ativo' ? ` · ${est.status}` : ''}
                                </p>
                              </div>
                            </div>

                            {est.id && (
                              <button
                                type="button"
                                disabled={processandoVinculoId === est.id}
                                onClick={() => void handleDesvincular(est.id!)}
                                title="Desvincular deste tutor"
                                className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-md shrink-0"
                              >
                                {processandoVinculoId === est.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Unlink className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {tutorSelecionado.observacoes && (
                  <div className="pt-2 border-t border-slate-100 space-y-1">
                    <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Observações
                    </h4>
                    <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5 whitespace-pre-wrap">
                      {tutorSelecionado.observacoes}
                    </p>
                  </div>
                )}
              </div>
            </aside>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500 space-y-2">
              <CheckCircle2 className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="font-semibold text-slate-700">Selecione um tutor para ver detalhes</p>
              <p>
                Clique em qualquer linha da lista ou importe a tabela legada do Access para carregar
                todos os supervisores.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Aviso de conformidade legal */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p>
          <strong>Conformidade Lei Federal nº 11.788/2008 (Art. 9º, III):</strong> a unidade
          concedente deve indicar funcionário de seu quadro de pessoal, com formação ou experiência
          profissional na área de conhecimento desenvolvida no curso do estagiário, para orientar e
          supervisionar até <strong>10 (dez) estagiários simultaneamente</strong>.
        </p>
      </div>

      {/* MODAL: PRÉVIA & SINCRONIZAÇÃO EM LOTE DE TUTORES (BASE LEGADA / CSV / EXCEL) */}
      {modalSyncAberto && previaSync && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Sincronização em Lote de Tutores — {origemSyncLabel}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {previaSync.totalLinhasArquivo} linha(s) lida(s) ·{' '}
                  {previaSync.duplicatasConsolidadas} duplicata(s) mesclada(s) ·{' '}
                  {previaSync.ignoradas.length} linha(s) descartável(is) ignorada(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => !sincronizandoLote && setModalSyncAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Resumo da prévia */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="bg-white border border-emerald-200 rounded-lg p-2.5">
                <p className="text-[11px] text-emerald-700 font-semibold">Novos Tutores</p>
                <p className="text-lg font-bold text-emerald-900 tabular-nums">{previaSync.novos}</p>
              </div>
              <div className="bg-white border border-amber-200 rounded-lg p-2.5">
                <p className="text-[11px] text-amber-700 font-semibold">Dados a Completar</p>
                <p className="text-lg font-bold text-amber-900 tabular-nums">
                  {previaSync.enriquecer}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                <p className="text-[11px] text-slate-500 font-semibold">Já Completos</p>
                <p className="text-lg font-bold text-slate-800 tabular-nums">
                  {previaSync.identicos}
                </p>
              </div>
              <div className="bg-white border border-blue-200 rounded-lg p-2.5">
                <p className="text-[11px] text-blue-700 font-semibold">Vínculos Estagiários</p>
                <p className="text-lg font-bold text-blue-900 tabular-nums">
                  {previaSync.totalEstagiariosParaVincular}
                </p>
              </div>
            </div>

            {/* Filtros do modal */}
            <div className="px-6 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'pendentes',
                      label: `Pendentes (${previaSync.novos + previaSync.enriquecer})`,
                    },
                    { id: 'novo', label: `Novos (${previaSync.novos})` },
                    { id: 'enriquecer', label: `Completar (${previaSync.enriquecer})` },
                    { id: 'todos', label: `Todos (${previaSync.itens.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroModalSync(f.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      filtroModalSync === f.id
                        ? 'bg-blue-900 text-white border-blue-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[210px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={buscaModalSync}
                  onChange={(e) => setBuscaModalSync(e.target.value)}
                  placeholder="Filtrar tutor, CPF ou secretaria..."
                  className="w-full min-h-[34px] pl-8 pr-3 py-1 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-900"
                />
              </div>
            </div>

            {/* Tabela de prévia */}
            <div className="overflow-y-auto flex-1">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-2.5 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={
                          itensModalSyncFiltrados.filter((i) => i.acao !== 'identico').length > 0 &&
                          itensModalSyncFiltrados
                            .filter((i) => i.acao !== 'identico')
                            .every((i) => chavesSyncSelecionadas.has(i.chave))
                        }
                        onChange={toggleSelecionarTodosVisiveisSync}
                        className="w-4 h-4 rounded border-slate-300 text-blue-900"
                      />
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Tutor / CPF / Cód.</th>
                    <th className="py-2.5 px-3 font-semibold">Formação / Conselho</th>
                    <th className="py-2.5 px-3 font-semibold">Secretaria / Local</th>
                    <th className="py-2.5 px-3 font-semibold">Ação na Planilha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {itensModalSyncFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Nenhum tutor neste filtro.
                      </td>
                    </tr>
                  ) : (
                    itensModalSyncFiltrados.map((item) => {
                      const marcado = chavesSyncSelecionadas.has(item.chave);
                      const desabilitado = item.acao === 'identico';
                      const qtdAtiv = [
                        item.dados.atividades1,
                        item.dados.atividades2,
                        item.dados.atividades3,
                      ].filter(Boolean).length;

                      return (
                        <tr
                          key={item.chave}
                          className={
                            desabilitado
                              ? 'bg-slate-50/60 text-slate-400'
                              : marcado
                                ? 'bg-blue-50/40'
                                : 'hover:bg-slate-50'
                          }
                        >
                          <td className="py-2.5 px-4">
                            <input
                              type="checkbox"
                              disabled={desabilitado}
                              checked={marcado}
                              onChange={() => toggleSelecionarItemSync(item.chave)}
                              className="w-4 h-4 rounded border-slate-300 text-blue-900 disabled:opacity-40"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-slate-900">
                              {item.dados.nome}
                              {item.codigosLegados.length > 0 && (
                                <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">
                                  (Cód. {item.codigosLegados.join(', ')})
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono">
                              {item.dados.cpf ? formatarCPF(item.dados.cpf) : 'Sem CPF no legado'}
                              {item.dados.telefone ? ` · ${item.dados.telefone}` : ''}
                            </p>
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="text-slate-800">{item.dados.formacao || '—'}</p>
                            <p className="text-[11px] text-slate-500">
                              {[
                                item.dados.registroConselho,
                                qtdAtiv > 0 ? `${qtdAtiv} ativ. CIEE` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </p>
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="text-slate-800 line-clamp-1">{item.dados.secretaria}</p>
                            <p className="text-[11px] text-slate-500 line-clamp-1">
                              {item.dados.setor || item.dados.cargo || '—'}
                            </p>
                          </td>
                          <td className="py-2.5 px-3">
                            {item.acao === 'novo' && (
                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                                Cadastrar novo
                              </span>
                            )}
                            {item.acao === 'enriquecer' && (
                              <div>
                                <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                                  Completar ({item.camposEnriquecidos.length})
                                </span>
                                <p className="text-[10px] text-slate-500 mt-0.5">
                                  {item.camposEnriquecidos.slice(0, 4).join(', ')}
                                  {item.camposEnriquecidos.length > 4
                                    ? ` +${item.camposEnriquecidos.length - 4}`
                                    : ''}
                                </p>
                              </div>
                            )}
                            {item.acao === 'identico' && (
                              <span className="text-slate-500">Já completo</span>
                            )}
                            {item.estagiariosParaVincular.length > 0 && (
                              <p className="text-[10px] text-blue-800 font-medium mt-0.5">
                                + Vincular {item.estagiariosParaVincular.length} estagiário(s)
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Rodapé do modal */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vincularEstagiariosAuto}
                  onChange={(e) => setVincularEstagiariosAuto(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-900"
                />
                Vincular automaticamente estagiários cujo nome do tutor coincide (
                {previaSync.totalEstagiariosParaVincular})
              </label>

              <div className="flex items-center gap-2.5 justify-end">
                <button
                  type="button"
                  disabled={sincronizandoLote}
                  onClick={() => setModalSyncAberto(false)}
                  className="min-h-[38px] px-4 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={sincronizandoLote || chavesSyncSelecionadas.size === 0}
                  onClick={() => void handleConfirmarSincronizacaoLote()}
                  className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {sincronizandoLote ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Database className="w-4 h-4" />
                  )}
                  {sincronizandoLote
                    ? 'Gravando na Planilha...'
                    : `Gravar ${chavesSyncSelecionadas.size} Tutor(es) na Planilha`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
