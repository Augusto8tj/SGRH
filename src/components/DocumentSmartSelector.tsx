import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Filter,
  Mail,
  MessageSquare,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  Apenado,
  Candidato,
  Estagiario,
  FeriadoMunicipal,
  FolhaEstagio,
  SolicitacaoPleito,
  TutorEstagio,
} from '../types/database.ts';
import type { PmrcFormSpec } from '../services/pmrcFormsCatalog.ts';
import type { PmrcFormCustomFields } from '../services/pmrcPdfPrimitives.ts';
import { formatarDataBR, gerarFeriadosDoAno, nomeMesPTBR } from '../services/domainRules.ts';
import { HelpTooltip } from './HelpTooltip.tsx';
import {
  canonicalizarNomeSecretaria,
  criarIndiceTutores,
  normalizarRegimeEstagio,
  normalizarStatusEstagiario,
  resolverVinculoTutor,
} from '../services/estagiosNormalizer.ts';
import {
  carregarParametrosEdital,
  excluirLoteSalvo,
  listarLotesPublicacaoPorDia,
  type LotePublicacaoUnificado,
} from '../services/convocacaoEngine.ts';
import { ComunicacaoCandidatoModal } from './ComunicacaoCandidatoModal.tsx';

type EscopoCandidato =
  | 'todos'
  | 'nome_cpf'
  | 'convocacao'
  | 'memorando'
  | 'processo_sei'
  | 'edital'
  | 'cargo'
  | 'secretaria';

type EscopoEstagio =
  | 'todos'
  | 'nome_cpf'
  | 'processo_sei'
  | 'memorando'
  | 'curso'
  | 'secretaria'
  | 'supervisor';

type EscopoApenado =
  | 'todos'
  | 'nome_cpf'
  | 'processo_sei'
  | 'oficio'
  | 'secretaria'
  | 'vara';

type QuickTagCandidato =
  | 'convocados'
  | 'compareceram'
  | 'aptos_posse'
  | 'doc_pendente'
  | 'ausentes_desist'
  | 'efetivos'
  | 'temporarios'
  | 'com_processo'
  | 'com_foto';

type QuickTagEstagio =
  | 'ativos'
  | 'remunerados'
  | 'superior'
  | 'medio_tecnico'
  | 'teto_proximo'
  | 'com_sei';

type QuickTagApenado = 'ativos' | 'concluidos' | 'devolvidos_tj' | 'com_oficio_sei';

interface DocumentSmartSelectorProps {
  specAtual: PmrcFormSpec;
  candidatos: Candidato[];
  solicitacoes: SolicitacaoPleito[];
  candidatoId: string;
  onSelectCandidato: (id: string) => void;
  loteCandidatoIds: string[];
  onChangeLoteCandidatoIds: (ids: string[]) => void;
  estagiarios: Estagiario[];
  tutores: TutorEstagio[];
  folhas: FolhaEstagio[];
  estagiarioId: string;
  onSelectEstagiario: (id: string) => void;
  apenados: Apenado[];
  apenadoId: string;
  onSelectApenado: (id: string) => void;
  feriadosCalendario?: FeriadoMunicipal[];
  custom: PmrcFormCustomFields;
  onUpdateCustom: (patch: Partial<PmrcFormCustomFields>) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onCarregarBaseCompletaCandidatos?: () => void;
  carregandoTodosCandidatos?: boolean;
  baseCompletaCarregada?: boolean;
  stepNumber?: number;
  collapsible?: boolean;
}

function norm(texto?: string | null): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function onlyDigits(texto?: string | null): string {
  return (texto || '').replace(/\D/g, '');
}

/**
 * Gera chave de ordenação cronológica/numérica para classificar convocações e eventos
 * do mais recente para o mais antigo (decrescente).
 */
function chaveOrdenacaoRecente(texto: string): string {
  const s = (texto || '').trim();
  const mHora = s.match(/\b(\d{1,2})\s*[:hH]\s*(\d{2})\b/);
  const hh = mHora ? mHora[1].padStart(2, '0') : '00';
  const mm = mHora ? mHora[2].padStart(2, '0') : '00';

  const mBr = s.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2}|19\d{2})\b/);
  if (mBr) {
    const d = mBr[1].padStart(2, '0');
    const m = mBr[2].padStart(2, '0');
    const y = mBr[3];
    return `3:${y}-${m}-${d}T${hh}:${mm}`;
  }

  const mIso = s.match(/\b(20\d{2}|19\d{2})-(\d{2})-(\d{2})\b/);
  if (mIso) {
    return `3:${mIso[1]}-${mIso[2]}-${mIso[3]}T${hh}:${mm}`;
  }

  const mNumAno = s.match(/\b(\d{1,5})\s*\/\s*(20\d{2}|19\d{2})\b/);
  if (mNumAno) {
    return `2:${mNumAno[2]}-${mNumAno[1].padStart(6, '0')}`;
  }

  const mAno = s.match(/\b(20\d{2}|19\d{2})\b/);
  if (mAno) {
    return `1:${mAno[1]}`;
  }

  return '0:';
}

function compararConvocacoesDecrescente(a: string, b: string): number {
  const ka = chaveOrdenacaoRecente(a);
  const kb = chaveOrdenacaoRecente(b);
  if (kb !== ka) return kb.localeCompare(ka);
  return b.localeCompare(a, 'pt-BR', { numeric: true });
}

const STATUS_CANDIDATO_LABEL: Record<string, string> = {
  habilitado: 'Habilitado',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Doc. pendente',
  apto_posse: 'Apto p/ posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassificado',
  eliminado: 'Eliminado',
};

const QUICK_TAGS_CANDIDATO: Array<{ id: QuickTagCandidato; label: string }> = [
  { id: 'convocados', label: 'Convocados' },
  { id: 'compareceram', label: 'Compareceram' },
  { id: 'aptos_posse', label: 'Aptos p/ posse' },
  { id: 'doc_pendente', label: 'Doc. pendente' },
  { id: 'ausentes_desist', label: 'Desist./Ausentes' },
  { id: 'efetivos', label: 'Efetivos' },
  { id: 'temporarios', label: 'Temporários' },
  { id: 'com_processo', label: 'Com Processo/SEI' },
  { id: 'com_foto', label: 'Com Foto' },
];

const QUICK_TAGS_ESTAGIO: Array<{ id: QuickTagEstagio; label: string }> = [
  { id: 'ativos', label: 'Ativos' },
  { id: 'remunerados', label: 'Remunerados' },
  { id: 'superior', label: 'Superior' },
  { id: 'medio_tecnico', label: 'Médio / Téc.' },
  { id: 'teto_proximo', label: 'Teto ≥ 20m' },
  { id: 'com_sei', label: 'Com SEI' },
];

const QUICK_TAGS_APENADO: Array<{ id: QuickTagApenado; label: string }> = [
  { id: 'ativos', label: 'Em cumprimento' },
  { id: 'concluidos', label: 'Horas concluídas' },
  { id: 'devolvidos_tj', label: 'Devolvidos TJ' },
  { id: 'com_oficio_sei', label: 'Com Ofício/SEI' },
];

export function DocumentSmartSelector({
  specAtual,
  candidatos,
  solicitacoes,
  candidatoId,
  onSelectCandidato,
  loteCandidatoIds,
  onChangeLoteCandidatoIds,
  estagiarios,
  tutores,
  folhas,
  estagiarioId,
  onSelectEstagiario,
  apenados,
  apenadoId,
  onSelectApenado,
  feriadosCalendario = [],
  custom,
  onUpdateCustom,
  onNotify,
  onCarregarBaseCompletaCandidatos,
  carregandoTodosCandidatos = false,
  baseCompletaCarregada = false,
  stepNumber = 1,
  collapsible = true,
}: DocumentSmartSelectorProps) {
  const inputBuscaRef = useRef<HTMLInputElement | null>(null);
  const [expandido, setExpandido] = useState(true);
  const [mostrarFiltrosCombinaveis, setMostrarFiltrosCombinaveis] = useState(true);

  // Busca unificada (adaptada ao tipo de documento)
  const [termoBusca, setTermoBusca] = useState('');

  // Escopos por domínio
  const [escopoCand, setEscopoCand] = useState<EscopoCandidato>('todos');
  const [escopoEst, setEscopoEst] = useState<EscopoEstagio>('todos');
  const [escopoAp, setEscopoAp] = useState<EscopoApenado>('todos');

  // Facetas combináveis — Candidatos / Convocações
  const [filtroPleitoId, setFiltroPleitoId] = useState('');
  const [filtroProcessoSei, setFiltroProcessoSei] = useState('');
  const [filtroEdital, setFiltroEdital] = useState('');
  const [filtroCargo, setFiltroCargo] = useState('');
  const [filtroSecretariaCand, setFiltroSecretariaCand] = useState('');
  const [filtroConvocacao, setFiltroConvocacao] = useState('');
  const [tagsCand, setTagsCand] = useState<QuickTagCandidato[]>([]);

  // Facetas combináveis — Estágios
  const [filtroCursoEst, setFiltroCursoEst] = useState('');
  const [filtroSeiEst, setFiltroSeiEst] = useState('');
  const [filtroStatusEst, setFiltroStatusEst] = useState('');
  const [tagsEst, setTagsEst] = useState<QuickTagEstagio[]>([]);

  // Facetas combináveis — Apenados / Serviços Comunitários
  const [filtroSecretariaAp, setFiltroSecretariaAp] = useState('');
  const [filtroVaraAp, setFiltroVaraAp] = useState('');
  const [tagsAp, setTagsAp] = useState<QuickTagApenado[]>([]);

  const isModoCandidato =
    specAtual.targetMode === 'candidato_unico' || specAtual.targetMode === 'candidatos_lote';
  const isModoEstagio =
    specAtual.targetMode === 'estagiario_unico' || specAtual.targetMode === 'estagiarios_relatorio';
  const isModoApenado = specAtual.targetMode === 'apenado_unico';

  // Lotes de Convocação para Publicação (agrupados por Dia e Edital)
  const [lotesRefreshTick, setLotesRefreshTick] = useState(0);
  const [filtroDiaLotePub, setFiltroDiaLotePub] = useState('');
  const [lotePublicacaoSelecionadoId, setLotePublicacaoSelecionadoId] = useState('');
  const [confirmandoExclusaoLoteId, setConfirmandoExclusaoLoteId] = useState<string | null>(null);
  const [comunicacaoAlvo, setComunicacaoAlvo] = useState<{
    candidato: Candidato;
    abaInicial: 'whatsapp' | 'email';
    dataComparecimentoIso?: string;
    horaComparecimento?: string;
    situacaoTexto?: string;
    secretariaDestino?: string;
    seiNup?: string;
  } | null>(null);

  useEffect(() => {
    function onLotesUpdated() {
      setLotesRefreshTick((t) => t + 1);
    }
    window.addEventListener('sgrh:lotes-updated', onLotesUpdated);
    return () => window.removeEventListener('sgrh:lotes-updated', onLotesUpdated);
  }, []);

  const lotesPublicacaoTodos = useMemo(() => {
    if (!isModoCandidato) return [];
    return listarLotesPublicacaoPorDia(candidatos).sort(
      (a, b) =>
        (b.dataIso || '').localeCompare(a.dataIso || '') ||
        b.titulo.localeCompare(a.titulo, 'pt-BR', { numeric: true })
    );
  }, [candidatos, isModoCandidato, lotesRefreshTick]);

  const diasDisponiveisLotes = useMemo(() => {
    const mapa = new Map<string, { dataIso: string; dataLabel: string; qtdLotes: number }>();
    for (const l of lotesPublicacaoTodos) {
      const atual = mapa.get(l.dataIso) ?? {
        dataIso: l.dataIso,
        dataLabel: l.dataLabel,
        qtdLotes: 0,
      };
      atual.qtdLotes += 1;
      mapa.set(l.dataIso, atual);
    }
    return Array.from(mapa.values()).sort((a, b) => b.dataIso.localeCompare(a.dataIso));
  }, [lotesPublicacaoTodos]);

  const lotesPublicacaoFiltrados = useMemo(
    () =>
      filtroDiaLotePub
        ? lotesPublicacaoTodos.filter((l) => l.dataIso === filtroDiaLotePub)
        : lotesPublicacaoTodos,
    [lotesPublicacaoTodos, filtroDiaLotePub]
  );

  const lotePublicacaoAtivo = useMemo(
    () => lotesPublicacaoTodos.find((l) => l.id === lotePublicacaoSelecionadoId) || null,
    [lotesPublicacaoTodos, lotePublicacaoSelecionadoId]
  );

  const outrosLotesMesmoDiaEdital = useMemo(() => {
    if (!lotePublicacaoAtivo) return [];
    const edAlvo = lotePublicacaoAtivo.editalCodigo.trim().toLowerCase();
    return lotesPublicacaoTodos.filter(
      (l) =>
        l.id !== lotePublicacaoAtivo.id &&
        l.dataIso === lotePublicacaoAtivo.dataIso &&
        l.editalCodigo.trim().toLowerCase() === edAlvo
    );
  }, [lotesPublicacaoTodos, lotePublicacaoAtivo]);

  function aplicarLotePublicacao(loteSel: LotePublicacaoUnificado, somarAoAtual = false) {
    setLotePublicacaoSelecionadoId(loteSel.id);
    const novosIds = somarAoAtual
      ? Array.from(new Set([...loteCandidatoIds, ...loteSel.candidatoIds]))
      : loteSel.candidatoIds;
    onChangeLoteCandidatoIds(novosIds);

    const paramsEd = carregarParametrosEdital(loteSel.editalCodigo);
    onUpdateCustom({
      dataComparecimentoIso: loteSel.dataIso || custom.dataComparecimentoIso,
      seiNup: loteSel.seiNup || custom.seiNup,
      secretariaDestino: loteSel.secretaria || custom.secretariaDestino,
      numeroDocumento: loteSel.numeroPublicacao || custom.numeroDocumento,
      decretoHomologacao: paramsEd.decretoHomologacao,
      portariaPrazo: paramsEd.portariaPrazo,
      prazoDiasTexto: paramsEd.prazoDiasTexto,
      prefeitoNome: paramsEd.prefeitoNome,
      prefeitoCargo: paramsEd.prefeitoCargo,
      prefeitoMatricula: paramsEd.prefeitoMatricula,
    });
    onNotify(
      'sucesso',
      somarAoAtual
        ? `Lote "${loteSel.titulo}" somado à publicação de ${loteSel.dataLabel} (${novosIds.length} convocado(s) no total).`
        : `Lote "${loteSel.titulo}" (${loteSel.dataLabel}) carregado com ${loteSel.candidatoIds.length} convocado(s) e texto/regras do edital ${loteSel.editalCodigo}.`
    );
  }

  function handleAbrirComunicacaoResumo(
    item: LotePublicacaoUnificado['candidatosResumo'][number],
    loteRef: LotePublicacaoUnificado,
    abaInicial: 'whatsapp' | 'email'
  ) {
    const encontrado = candidatos.find((c) => c.id === item.id);
    if (!encontrado && !baseCompletaCarregada) {
      onCarregarBaseCompletaCandidatos?.();
    }
    const cand: Candidato = encontrado ?? {
      id: item.id,
      editalCodigo: item.editalCodigo || loteRef.editalCodigo,
      cargoNome: item.cargoNome,
      nome: item.nome,
      cpf: '',
      cpfMascarado: '***.***.***-**',
      telefone: item.telefone,
      email: item.email,
      status: 'convocado',
      convocado: true,
      compareceu: false,
      naoCompareceu: false,
      documentacaoOk: false,
      tipoConvocacao: 'efetiva',
      secretariaDestino: item.secretaria || loteRef.secretaria,
      seiNup: item.seiNup || loteRef.seiNup,
      eventoComparecimento: item.situacaoTexto,
      createdBy: '',
      createdAt: '',
      updatedAt: '',
    };
    setComunicacaoAlvo({
      candidato: cand,
      abaInicial,
      dataComparecimentoIso: item.dataComparecimentoIso || loteRef.dataIso,
      horaComparecimento: item.horarioTexto,
      situacaoTexto: item.situacaoTexto,
      secretariaDestino: item.secretaria || loteRef.secretaria,
      seiNup: item.seiNup || loteRef.seiNup,
    });
  }

  function handleConfirmarExcluirLoteSalvo(loteAlvo: LotePublicacaoUnificado) {
    if (loteAlvo.origem !== 'lote_salvo' || !loteAlvo.rawLoteId) return;
    excluirLoteSalvo(loteAlvo.rawLoteId);
    setConfirmandoExclusaoLoteId(null);
    if (lotePublicacaoSelecionadoId === loteAlvo.id) {
      setLotePublicacaoSelecionadoId('');
      if (specAtual.targetMode === 'candidatos_lote') {
        onChangeLoteCandidatoIds([]);
      }
    }
    setLotesRefreshTick((t) => t + 1);
    onNotify(
      'info',
      `${loteAlvo.status === 'rascunho' ? 'Rascunho' : 'Lote salvo'} "${loteAlvo.titulo}" excluído.`
    );
  }

  // Atalho de teclado Alt+F para expandir e focar rapidamente o localizador do compositor
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.altKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        setExpandido(true);
        window.setTimeout(() => {
          inputBuscaRef.current?.focus();
          inputBuscaRef.current?.select();
        }, 20);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Indexação de Pleitos/Memorandos por processo/SEI/edital+secretaria para enriquecer candidatos
  const pleitoById = useMemo(() => {
    const map = new Map<string, SolicitacaoPleito>();
    for (const s of solicitacoes) {
      if (s.id) map.set(s.id, s);
    }
    return map;
  }, [solicitacoes]);

  const pleitoPorCandidato = useMemo(() => {
    const map = new Map<string, SolicitacaoPleito>();
    if (solicitacoes.length === 0) return map;

    const porProc = new Map<string, SolicitacaoPleito>();
    const porSei = new Map<string, SolicitacaoPleito>();
    for (const s of solicitacoes) {
      if (s.protocolo) porProc.set(norm(s.protocolo), s);
      if (s.seiNup) porSei.set(norm(s.seiNup), s);
    }

    for (const c of candidatos) {
      if (!c.id) continue;
      const byProc = c.processoSolicitacao ? porProc.get(norm(c.processoSolicitacao)) : undefined;
      if (byProc) {
        map.set(c.id, byProc);
        continue;
      }
      const bySei = c.seiNup ? porSei.get(norm(c.seiNup)) : undefined;
      if (bySei) {
        map.set(c.id, bySei);
        continue;
      }
      if (c.editalCodigo && c.secretariaDestino) {
        const matchEdSec = solicitacoes.find(
          (s) =>
            s.editalCodigo &&
            norm(s.editalCodigo) === norm(c.editalCodigo) &&
            norm(s.secretaria) === norm(c.secretariaDestino)
        );
        if (matchEdSec) map.set(c.id, matchEdSec);
      }
    }
    return map;
  }, [candidatos, solicitacoes]);

  // Opções únicas para filtros combináveis — Candidatos
  const opcoesCandidatos = useMemo(() => {
    const editais = new Set<string>();
    const cargos = new Set<string>();
    const secretarias = new Set<string>();
    const processos = new Set<string>();
    const convocacoes = new Set<string>();

    for (const s of solicitacoes) {
      if (s.editalCodigo) editais.add(s.editalCodigo.trim());
      if (s.secretaria) secretarias.add(s.secretaria.trim());
      if (s.seiNup) processos.add(s.seiNup.trim());
      if (s.protocolo) processos.add(s.protocolo.trim());
    }
    for (const c of candidatos) {
      if (c.editalCodigo) editais.add(c.editalCodigo.trim());
      if (c.cargoNome) cargos.add(c.cargoNome.trim());
      if (c.secretariaDestino) secretarias.add(c.secretariaDestino.trim());
      if (c.seiNup) processos.add(c.seiNup.trim());
      if (c.processoSolicitacao) processos.add(c.processoSolicitacao.trim());
      if (c.processoAdmissao) processos.add(c.processoAdmissao.trim());
      if (c.numeracaoConvocacao) convocacoes.add(c.numeracaoConvocacao.trim());
      if (c.eventoComparecimento) convocacoes.add(c.eventoComparecimento.trim());
    }

    return {
      editais: Array.from(editais).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      cargos: Array.from(cargos).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      secretarias: Array.from(secretarias).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      processos: Array.from(processos).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      convocacoes: Array.from(convocacoes).sort(compararConvocacoesDecrescente),
    };
  }, [candidatos, solicitacoes]);

  const indiceTutores = useMemo(() => criarIndiceTutores(tutores), [tutores]);

  // Opções únicas para filtros combináveis — Estágios (deduplicadas com grafia canônica)
  const opcoesEstagio = useMemo(() => {
    const secretariasMap = new Map<string, string>();
    const supervisoresMap = new Map<string, string>();
    const cursos = new Set<string>();
    const processosSei = new Set<string>();

    // Primeiro registra tutores consolidados para prevalecer a grafia canônica
    for (const t of indiceTutores.tutoresNormalizados) {
      const nomeLimpo = (t.nome || '').replace(/\s+/g, ' ').trim();
      const kNome = norm(nomeLimpo);
      if (kNome && !supervisoresMap.has(kNome)) supervisoresMap.set(kNome, nomeLimpo);
      const secLimpa = canonicalizarNomeSecretaria(t.secretaria) || (t.secretaria || '').replace(/\s+/g, ' ').trim();
      const kSec = norm(secLimpa);
      if (kSec && !secretariasMap.has(kSec)) secretariasMap.set(kSec, secLimpa);
    }
    for (const e of estagiarios) {
      const secLimpa = canonicalizarNomeSecretaria(e.secretaria) || (e.secretaria || '').replace(/\s+/g, ' ').trim();
      const kSec = norm(secLimpa);
      if (kSec && !secretariasMap.has(kSec)) secretariasMap.set(kSec, secLimpa);
      const vinculo = resolverVinculoTutor(e, indiceTutores);
      if (vinculo.chaveGrupo !== '__sem_supervisor__') {
        const supLimpo = vinculo.nomeExibicao.replace(/\s+/g, ' ').trim();
        const kSup = norm(supLimpo);
        if (kSup && !supervisoresMap.has(kSup)) supervisoresMap.set(kSup, supLimpo);
      }
      if (e.curso) cursos.add(e.curso.trim());
      if (e.seiNup) processosSei.add(e.seiNup.trim());
    }
    for (const f of folhas) {
      if (f.seiNup) processosSei.add(f.seiNup.trim());
      if (f.numeroMemorando) processosSei.add(`Memo ${f.numeroMemorando} (${f.competencia})`);
    }

    return {
      secretarias: Array.from(secretariasMap.values()).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      supervisores: Array.from(supervisoresMap.values()).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      cursos: Array.from(cursos).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      processosSei: Array.from(processosSei).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    };
  }, [estagiarios, indiceTutores, folhas]);

  // Opções únicas para filtros combináveis — Apenados
  const opcoesApenado = useMemo(() => {
    const secretarias = new Set<string>();
    const varas = new Set<string>();
    for (const a of apenados) {
      if (a.secretariaLotacao) secretarias.add(a.secretariaLotacao.trim());
      else if (a.localLotacao) secretarias.add(a.localLotacao.trim());
      if (a.varaComarca) varas.add(a.varaComarca.trim());
    }
    return {
      secretarias: Array.from(secretarias).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      varas: Array.from(varas).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    };
  }, [apenados]);

  // Lista filtrada de Candidatos (combinando omnibox + escopo + facetas + atalhos)
  const candidatosFiltrados = useMemo(() => {
    const termo = norm(termoBusca);
    const digits = onlyDigits(termoBusca);
    const pleitoSel = filtroPleitoId ? pleitoById.get(filtroPleitoId) : undefined;

    return candidatos.filter((c) => {
      const pleito = c.id ? pleitoPorCandidato.get(c.id) : undefined;
      const memoText = pleito?.memorando || '';
      const procText = [
        c.seiNup,
        c.processoSolicitacao,
        c.processoAdmissao,
        pleito?.seiNup,
        pleito?.protocolo,
      ]
        .filter(Boolean)
        .join(' ');
      const convText = [c.numeracaoConvocacao, c.eventoComparecimento, STATUS_CANDIDATO_LABEL[c.status]]
        .filter(Boolean)
        .join(' ');
      const secText = c.secretariaDestino || pleito?.secretaria || '';

      // Faceta Pleito / Memorando
      if (pleitoSel) {
        const bateProc =
          (pleitoSel.protocolo && norm(c.processoSolicitacao) === norm(pleitoSel.protocolo)) ||
          (pleitoSel.seiNup && norm(c.seiNup) === norm(pleitoSel.seiNup));
        const bateSecEdital =
          (!pleitoSel.editalCodigo || norm(c.editalCodigo) === norm(pleitoSel.editalCodigo)) &&
          norm(secText) === norm(pleitoSel.secretaria);
        if (!bateProc && !bateSecEdital && pleito?.id !== pleitoSel.id) return false;
      }

      // Facetas individuais combináveis
      if (lotePublicacaoAtivo && (!c.id || !lotePublicacaoAtivo.candidatoIds.includes(c.id))) {
        return false;
      }
      if (filtroProcessoSei && !norm(procText).includes(norm(filtroProcessoSei))) return false;
      if (filtroEdital && norm(c.editalCodigo) !== norm(filtroEdital)) return false;
      if (filtroCargo && norm(c.cargoNome) !== norm(filtroCargo)) return false;
      if (filtroSecretariaCand && norm(secText) !== norm(filtroSecretariaCand)) return false;
      if (filtroConvocacao && !norm(convText).includes(norm(filtroConvocacao))) return false;

      // Atalhos rápidos combináveis (AND)
      for (const tag of tagsCand) {
        if (tag === 'convocados' && !(c.convocado || c.status === 'convocado')) return false;
        if (tag === 'compareceram' && !(c.compareceu || c.status === 'compareceu')) return false;
        if (tag === 'aptos_posse' && c.status !== 'apto_posse' && c.status !== 'empossado') return false;
        if (tag === 'doc_pendente' && c.status !== 'documentacao_pendente') return false;
        if (
          tag === 'ausentes_desist' &&
          !(c.status === 'desistente' || c.status === 'nao_compareceu' || c.naoCompareceu)
        ) {
          return false;
        }
        if (tag === 'efetivos' && c.tipoConvocacao !== 'efetiva') return false;
        if (tag === 'temporarios' && c.tipoConvocacao !== 'temporaria') return false;
        if (tag === 'com_processo' && !procText.trim() && !memoText.trim()) return false;
        if (tag === 'com_foto' && !c.fotoArquivo) return false;
      }

      // Busca textual por escopo
      if (termo) {
        if (escopoCand === 'nome_cpf') {
          const hitNome = norm(c.nome).includes(termo);
          const hitInsc = norm(c.inscricao).includes(termo);
          const hitCpf = digits.length >= 2 && onlyDigits(c.cpf).includes(digits);
          if (!hitNome && !hitInsc && !hitCpf) return false;
        } else if (escopoCand === 'convocacao') {
          if (!norm(convText).includes(termo)) return false;
        } else if (escopoCand === 'memorando') {
          if (!norm(memoText).includes(termo)) return false;
        } else if (escopoCand === 'processo_sei') {
          if (!norm(procText).includes(termo)) return false;
        } else if (escopoCand === 'edital') {
          if (!norm(c.editalCodigo).includes(termo)) return false;
        } else if (escopoCand === 'cargo') {
          if (!norm(c.cargoNome).includes(termo)) return false;
        } else if (escopoCand === 'secretaria') {
          if (!norm(secText).includes(termo)) return false;
        } else {
          const haystack = norm(
            [c.nome, c.inscricao, c.cargoNome, c.editalCodigo, secText, procText, memoText, convText].join(
              ' '
            )
          );
          const hitCpf = digits.length >= 2 && onlyDigits(c.cpf).includes(digits);
          if (!haystack.includes(termo) && !hitCpf) return false;
        }
      }

      return true;
    });
  }, [
    candidatos,
    termoBusca,
    escopoCand,
    filtroPleitoId,
    filtroProcessoSei,
    filtroEdital,
    filtroCargo,
    filtroSecretariaCand,
    filtroConvocacao,
    lotePublicacaoAtivo,
    tagsCand,
    pleitoById,
    pleitoPorCandidato,
  ]);

  // Anos disponíveis para o seletor de competência (folhas existentes + janela recente)
  const anosCompetenciaDisponiveis = useMemo(() => {
    const anoAtual = new Date().getFullYear();
    const set = new Set<number>();
    for (let a = anoAtual + 1; a >= anoAtual - 5; a--) set.add(a);
    folhas.forEach((f) => {
      if (f.ano && f.ano > 1990) set.add(f.ano);
    });
    if (custom.anoCompetencia > 0) set.add(custom.anoCompetencia);
    return Array.from(set).sort((a, b) => b - a);
  }, [folhas, custom.anoCompetencia]);

  // Folhas compatíveis com a competência ativa (suporta Todos os meses = 0 e Todos os anos = 0)
  const folhasDaCompetencia = useMemo(() => {
    return folhas.filter((f) => {
      if (custom.anoCompetencia > 0 && f.ano !== custom.anoCompetencia) return false;
      if (custom.mesCompetencia > 0 && f.mes !== custom.mesCompetencia) return false;
      return true;
    });
  }, [folhas, custom.anoCompetencia, custom.mesCompetencia]);

  const folhaAtual = useMemo(
    () => folhasDaCompetencia[0] ?? null,
    [folhasDaCompetencia]
  );

  // Lista filtrada de Estagiários
  const estagiariosFiltrados = useMemo(() => {
    const termo = norm(termoBusca);
    const digits = onlyDigits(termoBusca);
    const memoFolha = folhasDaCompetencia
      .map((f) => f.numeroMemorando || '')
      .filter(Boolean)
      .join(' ');
    const seiFolha = folhasDaCompetencia
      .map((f) => f.seiNup || '')
      .filter(Boolean)
      .join(' ');
    const textoFolhas = folhasDaCompetencia
      .map((f) => `${f.seiNup || ''} Memo ${f.numeroMemorando || ''}`)
      .join(' ');

    const filtroSupNorm = norm(custom.filtroSupervisorEstagio);
    const tutorAlvoFiltro = filtroSupNorm
      ? indiceTutores.porId.get(custom.filtroSupervisorEstagio) ??
        indiceTutores.porNomeExato.get(filtroSupNorm) ??
        indiceTutores.tutoresNormalizados.find((t) => norm(t.nome) === filtroSupNorm) ??
        null
      : null;
    const statusRelatorio = custom.filtroStatusEstagio || 'ativo';
    const filtroSecCanon = custom.filtroSecretariaEstagio
      ? norm(canonicalizarNomeSecretaria(custom.filtroSecretariaEstagio) || custom.filtroSecretariaEstagio)
      : '';

    return estagiarios.filter((e) => {
      const vinculo = resolverVinculoTutor(e, indiceTutores);
      const tutorResolvido = vinculo.tutor;
      const nomeTutorEfetivo =
        vinculo.chaveGrupo === '__sem_supervisor__' ? '' : vinculo.nomeExibicao;
      const stNorm = normalizarStatusEstagiario(e.status);
      const regNorm = normalizarRegimeEstagio(e.tipoRemuneracao);
      const secEstCanon = norm(canonicalizarNomeSecretaria(e.secretaria) || e.secretaria || '');
      const secTutCanon = tutorResolvido?.secretaria
        ? norm(canonicalizarNomeSecretaria(tutorResolvido.secretaria) || tutorResolvido.secretaria)
        : '';

      if (filtroSecCanon) {
        const bateSec = secEstCanon === filtroSecCanon || secTutCanon === filtroSecCanon;
        if (!bateSec) return false;
      }
      if (filtroSupNorm) {
        const bateId = Boolean(
          tutorAlvoFiltro?.id &&
            (vinculo.tutorIdCanonico === tutorAlvoFiltro.id ||
              tutorResolvido?.id === tutorAlvoFiltro.id ||
              e.tutorId === tutorAlvoFiltro.id)
        );
        const bateNome =
          norm(nomeTutorEfetivo) === filtroSupNorm || norm(e.tutorNome) === filtroSupNorm;
        if (!bateId && !bateNome) return false;
      }
      if (filtroCursoEst && norm(e.curso) !== norm(filtroCursoEst)) return false;
      const statusEfetivo = filtroStatusEst || (statusRelatorio === 'todos' ? '' : statusRelatorio);
      if (statusEfetivo && stNorm !== statusEfetivo) return false;
      if (filtroSeiEst) {
        const alvo = norm(filtroSeiEst);
        const bateEst = norm(e.seiNup).includes(alvo);
        const bateFolha = norm(textoFolhas).includes(alvo);
        if (!bateEst && !bateFolha) return false;
      }

      for (const tag of tagsEst) {
        if (tag === 'ativos' && stNorm !== 'ativo') return false;
        if (tag === 'remunerados' && regNorm !== 'remunerado') return false;
        if (tag === 'superior' && e.nivel !== 'superior' && e.nivel !== 'pos_graduacao') return false;
        if (tag === 'medio_tecnico' && e.nivel !== 'medio' && e.nivel !== 'tecnico') return false;
        if (tag === 'teto_proximo' && (e.mesesAcumuladosCnpj || 0) < 20) return false;
        if (tag === 'com_sei' && !e.seiNup) return false;
      }

      if (termo) {
        if (escopoEst === 'nome_cpf') {
          const hit =
            norm(e.nome).includes(termo) ||
            norm(e.matriculaFolha).includes(termo) ||
            norm(e.inscricaoCiee).includes(termo) ||
            (digits.length >= 2 && onlyDigits(e.cpf).includes(digits));
          if (!hit) return false;
        } else if (escopoEst === 'processo_sei') {
          if (!norm(`${e.seiNup || ''} ${seiFolha}`).includes(termo)) return false;
        } else if (escopoEst === 'memorando') {
          if (!norm(memoFolha).includes(termo)) return false;
        } else if (escopoEst === 'curso') {
          if (!norm(`${e.curso || ''} ${e.instituicaoEnsino || ''} ${e.nivel}`).includes(termo)) {
            return false;
          }
        } else if (escopoEst === 'secretaria') {
          if (!norm(`${e.secretaria || ''} ${e.setor || ''}`).includes(termo)) return false;
        } else if (escopoEst === 'supervisor') {
          if (!norm(e.tutorNome).includes(termo)) return false;
        } else {
          const haystack = norm(
            [
              e.nome,
              e.curso,
              e.instituicaoEnsino,
              e.secretaria,
              e.setor,
              e.tutorNome,
              e.matriculaFolha,
              e.inscricaoCiee,
              e.seiNup,
              memoFolha,
              seiFolha,
            ].join(' ')
          );
          const hitCpf = digits.length >= 2 && onlyDigits(e.cpf).includes(digits);
          if (!haystack.includes(termo) && !hitCpf) return false;
        }
      }

      return true;
    });
  }, [
    estagiarios,
    indiceTutores,
    termoBusca,
    escopoEst,
    custom.filtroSecretariaEstagio,
    custom.filtroSupervisorEstagio,
    custom.filtroStatusEstagio,
    filtroCursoEst,
    filtroStatusEst,
    filtroSeiEst,
    tagsEst,
    folhasDaCompetencia,
  ]);

  // Lista filtrada de Apenados
  const apenadosFiltrados = useMemo(() => {
    const termo = norm(termoBusca);
    const digits = onlyDigits(termoBusca);

    return apenados.filter((a) => {
      const loc = a.secretariaLotacao || a.localLotacao || '';
      if (filtroSecretariaAp && norm(loc) !== norm(filtroSecretariaAp)) return false;
      if (filtroVaraAp && norm(a.varaComarca) !== norm(filtroVaraAp)) return false;

      for (const tag of tagsAp) {
        if (tag === 'ativos' && a.status !== 'ativo') return false;
        if (
          tag === 'concluidos' &&
          !(
            a.status === 'concluido' ||
            (a.cargaHorariaTotalPena > 0 && a.horasCumpridasTotal >= a.cargaHorariaTotalPena)
          )
        ) {
          return false;
        }
        if (tag === 'devolvidos_tj' && a.status !== 'devolvido_tj') return false;
        if (tag === 'com_oficio_sei' && !a.seiNup && !a.oficioTJ && !a.oficioPMRC) return false;
      }

      if (termo) {
        if (escopoAp === 'nome_cpf') {
          const hit =
            norm(a.nome).includes(termo) ||
            (digits.length >= 2 && onlyDigits(a.cpf).includes(digits));
          if (!hit) return false;
        } else if (escopoAp === 'processo_sei') {
          if (!norm(`${a.processoJudicial} ${a.processoPMRC || ''} ${a.seiNup || ''}`).includes(termo)) {
            return false;
          }
        } else if (escopoAp === 'oficio') {
          if (!norm(`${a.oficioTJ || ''} ${a.oficioPMRC || ''}`).includes(termo)) return false;
        } else if (escopoAp === 'secretaria') {
          if (!norm(`${a.secretariaLotacao || ''} ${a.localLotacao || ''}`).includes(termo)) return false;
        } else if (escopoAp === 'vara') {
          if (!norm(a.varaComarca).includes(termo)) return false;
        } else {
          const haystack = norm(
            [
              a.nome,
              a.processoJudicial,
              a.processoPMRC,
              a.seiNup,
              a.oficioTJ,
              a.oficioPMRC,
              a.secretariaLotacao,
              a.localLotacao,
              a.varaComarca,
            ].join(' ')
          );
          const hitCpf = digits.length >= 2 && onlyDigits(a.cpf).includes(digits);
          if (!haystack.includes(termo) && !hitCpf) return false;
        }
      }

      return true;
    });
  }, [apenados, termoBusca, escopoAp, filtroSecretariaAp, filtroVaraAp, tagsAp]);

  // Contagem de filtros ativos para badge do botão e botão "Limpar"
  const filtrosAtivosCount = useMemo(() => {
    let n = termoBusca.trim() ? 1 : 0;
    if (isModoCandidato) {
      if (filtroPleitoId) n++;
      if (filtroProcessoSei) n++;
      if (filtroEdital) n++;
      if (filtroCargo) n++;
      if (filtroSecretariaCand) n++;
      if (filtroConvocacao) n++;
      if (lotePublicacaoSelecionadoId) n++;
      n += tagsCand.length;
    } else if (isModoEstagio) {
      if (custom.filtroSecretariaEstagio) n++;
      if (custom.filtroSupervisorEstagio) n++;
      if (filtroCursoEst) n++;
      if (filtroStatusEst) n++;
      if (filtroSeiEst) n++;
      n += tagsEst.length;
    } else if (isModoApenado) {
      if (filtroSecretariaAp) n++;
      if (filtroVaraAp) n++;
      n += tagsAp.length;
    }
    return n;
  }, [
    termoBusca,
    isModoCandidato,
    isModoEstagio,
    isModoApenado,
    filtroPleitoId,
    filtroProcessoSei,
    filtroEdital,
    filtroCargo,
    filtroSecretariaCand,
    filtroConvocacao,
    lotePublicacaoSelecionadoId,
    tagsCand.length,
    custom.filtroSecretariaEstagio,
    custom.filtroSupervisorEstagio,
    filtroCursoEst,
    filtroStatusEst,
    filtroSeiEst,
    tagsEst.length,
    filtroSecretariaAp,
    filtroVaraAp,
    tagsAp.length,
  ]);

  function limparTodosFiltros() {
    setTermoBusca('');
    if (isModoCandidato) {
      setEscopoCand('todos');
      setFiltroPleitoId('');
      setFiltroProcessoSei('');
      setFiltroEdital('');
      setFiltroCargo('');
      setFiltroSecretariaCand('');
      setFiltroConvocacao('');
      setLotePublicacaoSelecionadoId('');
      setFiltroDiaLotePub('');
      setTagsCand([]);
    } else if (isModoEstagio) {
      setEscopoEst('todos');
      setFiltroCursoEst('');
      setFiltroStatusEst('');
      setFiltroSeiEst('');
      setTagsEst([]);
      onUpdateCustom({ filtroSecretariaEstagio: '', filtroSupervisorEstagio: '' });
    } else if (isModoApenado) {
      setEscopoAp('todos');
      setFiltroSecretariaAp('');
      setFiltroVaraAp('');
      setTagsAp([]);
    }
  }

  function toggleTagCand(tag: QuickTagCandidato) {
    setTagsCand((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }
  function toggleTagEst(tag: QuickTagEstagio) {
    setTagsEst((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }
  function toggleTagAp(tag: QuickTagApenado) {
    setTagsAp((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }

  function toggleCandidatoNoLote(id: string) {
    if (loteCandidatoIds.includes(id)) {
      onChangeLoteCandidatoIds(loteCandidatoIds.filter((item) => item !== id));
    } else {
      onChangeLoteCandidatoIds([...loteCandidatoIds, id]);
    }
  }

  function aplicarMetadadosPleito(pleito: SolicitacaoPleito) {
    const patch: Partial<PmrcFormCustomFields> = {};
    if (pleito.seiNup) patch.seiNup = pleito.seiNup;
    if (pleito.memorando) patch.numeroDocumento = pleito.memorando;
    if (pleito.secretaria) patch.secretariaDestino = pleito.secretaria;
    if (pleito.protocolo) patch.numeroProcessoAdm = pleito.protocolo;
    onUpdateCustom(patch);
    onNotify(
      'sucesso',
      `Metadados sincronizados do pleito ${pleito.memorando ? `Memo ${pleito.memorando}` : pleito.protocolo} (${pleito.secretaria}).`
    );
  }

  function aplicarMetadadosCandidato(c: Candidato) {
    const pleito = c.id ? pleitoPorCandidato.get(c.id) : undefined;
    const patch: Partial<PmrcFormCustomFields> = {};
    if (c.seiNup || pleito?.seiNup) patch.seiNup = c.seiNup || pleito?.seiNup || '';
    if (c.secretariaDestino || pleito?.secretaria) {
      patch.secretariaDestino = c.secretariaDestino || pleito?.secretaria || '';
    }
    if (pleito?.memorando) patch.numeroDocumento = pleito.memorando;
    if (c.processoSolicitacao || c.processoAdmissao || pleito?.protocolo) {
      patch.numeroProcessoAdm = c.processoAdmissao || c.processoSolicitacao || pleito?.protocolo || '';
    }
    onUpdateCustom(patch);
    onNotify('sucesso', `Processo, Secretaria e Memorando de ${c.nome} aplicados ao documento.`);
  }

  function aplicarMetadadosEstagiario(e: Estagiario) {
    const patch: Partial<PmrcFormCustomFields> = {};
    if (e.seiNup || folhaAtual?.seiNup) patch.seiNup = e.seiNup || folhaAtual?.seiNup || '';
    if (e.secretaria) {
      patch.secretariaDestino = e.secretaria;
      patch.filtroSecretariaEstagio = e.secretaria;
    }
    if (e.setor) patch.estagioLocalSetor = e.setor;
    if (e.tutorNome) patch.filtroSupervisorEstagio = e.tutorNome;
    if (folhaAtual?.numeroMemorando) patch.numeroDocumento = folhaAtual.numeroMemorando;
    onUpdateCustom(patch);
    onNotify('sucesso', `SEI, Secretaria e lotação de ${e.nome} aplicados ao documento.`);
  }

  function aplicarMetadadosApenado(a: Apenado) {
    const patch: Partial<PmrcFormCustomFields> = {};
    if (a.seiNup) patch.seiNup = a.seiNup;
    if (a.secretariaLotacao || a.localLotacao) {
      patch.secretariaDestino = a.secretariaLotacao || a.localLotacao || '';
    }
    if (a.oficioPMRC) patch.numeroDocumento = a.oficioPMRC;
    if (a.processoPMRC || a.processoJudicial) {
      patch.numeroProcessoAdm = a.processoPMRC || a.processoJudicial;
    }
    onUpdateCustom(patch);
    onNotify('sucesso', `Processo, Ofício e lotação de ${a.nome} aplicados ao documento.`);
  }

  // Registros selecionados atuais
  const candidatoSelecionado = useMemo(
    () => candidatos.find((c) => c.id === candidatoId) ?? candidatos[0] ?? null,
    [candidatos, candidatoId]
  );
  const estagiarioSelecionado = useMemo(
    () => (estagiarioId ? estagiarios.find((e) => e.id === estagiarioId) ?? null : null),
    [estagiarios, estagiarioId]
  );
  const apenadoSelecionado = useMemo(
    () => (apenadoId ? apenados.find((a) => a.id === apenadoId) ?? null : apenados[0] ?? null),
    [apenados, apenadoId]
  );
  const pleitoSelecionado = filtroPleitoId ? pleitoById.get(filtroPleitoId) ?? null : null;

  // Placeholder dinâmico do omnibox conforme modo e escopo
  const placeholderOmnibox = useMemo(() => {
    if (isModoCandidato) {
      const map: Record<EscopoCandidato, string> = {
        todos: 'Buscar candidato, convocação, memorando, SEI, edital, cargo ou secretaria...',
        nome_cpf: 'Nome completo, CPF ou nº de inscrição...',
        convocacao: 'Nº da convocação, evento de comparecimento ou status...',
        memorando: 'Número do memorando vinculado ao pleito...',
        processo_sei: 'Número do processo SEI (NUP) ou protocolo...',
        edital: 'Código ou ano do edital (ex.: 01/2023)...',
        cargo: 'Nome do cargo (ex.: Professor, Enfermeiro)...',
        secretaria: 'Sigla ou nome da secretaria de destino...',
      };
      return map[escopoCand];
    }
    if (isModoEstagio) {
      const map: Record<EscopoEstagio, string> = {
        todos: 'Buscar estagiário, curso, CIEE, SEI, memorando folha, secretaria ou tutor...',
        nome_cpf: 'Nome do estagiário, CPF ou inscrição CIEE...',
        processo_sei: 'Processo SEI do estagiário ou da folha...',
        memorando: 'Número do memorando da folha de estágios...',
        curso: 'Curso acadêmico, instituição ou nível...',
        secretaria: 'Secretaria ou setor de lotação...',
        supervisor: 'Nome do supervisor / tutor de estágio...',
      };
      return map[escopoEst];
    }
    const mapAp: Record<EscopoApenado, string> = {
      todos: 'Buscar prestador, CPF, processo TJ/PMRC, ofício, SEI, vara ou local...',
      nome_cpf: 'Nome do prestador ou CPF...',
      processo_sei: 'Processo judicial TJ-RJ, processo PMRC ou SEI...',
      oficio: 'Número do ofício TJ ou ofício PMRC...',
      secretaria: 'Secretaria ou local de prestação de serviço...',
      vara: 'Vara criminal ou comarca de origem...',
    };
    return mapAp[escopoAp];
  }, [isModoCandidato, isModoEstagio, escopoCand, escopoEst, escopoAp]);

  const tituloModo = useMemo(() => {
    const prefixo = `${stepNumber}. Compositor`;
    if (specAtual.targetMode === 'candidato_unico') return `${prefixo} · Candidato / Servidor`;
    if (specAtual.targetMode === 'candidatos_lote') return `${prefixo} · Lote de Convocação`;
    if (specAtual.targetMode === 'estagiario_unico') return `${prefixo} · Estagiário (CIEE)`;
    if (specAtual.targetMode === 'estagiarios_relatorio') {
      return `${prefixo} · Escopo do Relatório de Estágios`;
    }
    if (specAtual.targetMode === 'calendario_anual') {
      return `${prefixo} · Calendário Oficial Anual`;
    }
    return `${prefixo} · Serviços Comunitários (TJ-RJ)`;
  }, [specAtual.targetMode, stepNumber]);

  const resumoNomeRecolhido = useMemo(() => {
    if (specAtual.targetMode === 'candidato_unico') {
      return candidatoSelecionado?.nome || 'Nenhum candidato selecionado';
    }
    if (specAtual.targetMode === 'candidatos_lote') {
      if (lotePublicacaoAtivo) {
        return `${lotePublicacaoAtivo.titulo} (${loteCandidatoIds.length} conv.)`;
      }
      if (loteCandidatoIds.length > 0) {
        return `${loteCandidatoIds.length} convocado(s) no lote`;
      }
      return candidatoSelecionado?.nome || 'Nenhum lote selecionado';
    }
    if (specAtual.targetMode === 'estagiario_unico') {
      return estagiarioSelecionado?.nome || 'Nenhum estagiário selecionado';
    }
    if (specAtual.targetMode === 'estagiarios_relatorio') {
      return `${custom.filtroSecretariaEstagio || 'Todas as secretarias'} · ${estagiariosFiltrados.length} estagiário(s)`;
    }
    if (specAtual.targetMode === 'apenado_unico') {
      return apenadoSelecionado?.nome || 'Nenhum prestador selecionado';
    }
    return '';
  }, [
    specAtual.targetMode,
    candidatoSelecionado?.nome,
    lotePublicacaoAtivo,
    loteCandidatoIds.length,
    estagiarioSelecionado?.nome,
    custom.filtroSecretariaEstagio,
    estagiariosFiltrados.length,
    apenadoSelecionado?.nome,
  ]);

  if (specAtual.targetMode === 'calendario_anual') {
    const anoSel =
      custom.anoCalendario >= 2020 && custom.anoCalendario <= 2050
        ? custom.anoCalendario
        : new Date().getFullYear();
    const anoBase = new Date().getFullYear();
    const anosAtalho = Array.from(new Set([anoBase - 1, anoBase, anoBase + 1, anoBase + 2])).sort(
      (a, b) => a - b
    );
    const ativosSistema = feriadosCalendario.filter(
      (f) => f.ativo !== false && Number(f.ano) === anoSel
    );
    const fonteCalendario = ativosSistema.length > 0 ? ativosSistema : gerarFeriadosDoAno(anoSel);
    const qtdFeriados = fonteCalendario.filter(
      (f) =>
        f.tipo !== 'ponto_facultativo' &&
        !(f.nome || '').toLowerCase().includes('páscoa') &&
        !(f.nome || '').toLowerCase().includes('pascoa')
    ).length;
    const qtdFacultativos = fonteCalendario.filter((f) => f.tipo === 'ponto_facultativo').length;

    return (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => collapsible && setExpandido((v) => !v)}
          aria-expanded={expandido}
          className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 transition-colors flex items-center justify-between gap-2 text-left"
        >
          <div className="min-w-0">
            <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-blue-900 shrink-0" />
              {tituloModo}
            </span>
            {!expandido && (
              <p className="text-sm font-semibold text-slate-900 truncate mt-0.5 tabular-nums">
                Calendário Oficial {anoSel}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500">
            <span className="font-mono">A4 Paisagem</span>
            {collapsible &&
              (expandido ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ))}
          </div>
        </button>

        {expandido && (
          <div className="p-4 space-y-3 border-t border-slate-200">

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Ano do Calendário
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateCustom({ anoCalendario: Math.max(2020, anoSel - 1) })}
                className="px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                title="Ano anterior"
              >
                −1
              </button>
              <input
                type="number"
                min={2020}
                max={2050}
                value={anoSel}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v >= 2020 && v <= 2050) onUpdateCustom({ anoCalendario: v });
                }}
                className="w-full min-h-[34px] px-2.5 py-1.5 text-sm font-mono font-semibold text-center border border-slate-300 rounded-lg tabular-nums"
              />
              <button
                type="button"
                onClick={() => onUpdateCustom({ anoCalendario: Math.min(2050, anoSel + 1) })}
                className="px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                title="Próximo ano"
              >
                +1
              </button>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-medium text-slate-600 mb-1">Atalhos rápidos</p>
            <div className="flex flex-wrap gap-1">
              {anosAtalho.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => onUpdateCustom({ anoCalendario: a })}
                  className={`px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg border transition-colors ${
                    anoSel === a
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">
              {ativosSistema.length > 0
                ? `Sincronizado com Configurações → Calendário (${anoSel})`
                : `Cálculo dinâmico automático para ${anoSel} (Gauss + Rio Claro)`}
            </span>
            <span className="text-[11px] text-slate-600 tabular-nums">
              <strong className="text-blue-900">{qtdFeriados}</strong> feriados ·{' '}
              <strong className="text-amber-700">{qtdFacultativos}</strong> facultativos
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Datas móveis (Carnaval, Quarta de Cinzas, Sexta-feira Santa e Corpus Christi) são
            recalculadas automaticamente a cada ano. Qualquer feriado ou ponto facultativo
            adicionado em <strong>Configurações → Calendário</strong> aparece aqui automaticamente.
          </p>
          {fonteCalendario.length > 0 && (
            <div className="pt-1 flex flex-wrap gap-1 max-h-24 overflow-y-auto">
              {fonteCalendario
                .filter((f) => !(f.nome || '').toLowerCase().includes('páscoa') && !(f.nome || '').toLowerCase().includes('pascoa'))
                .map((f) => (
                  <span
                    key={f.data}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                      f.tipo === 'ponto_facultativo'
                        ? 'bg-orange-50 text-orange-900 border-orange-200'
                        : 'bg-blue-50 text-blue-950 border-blue-200'
                    }`}
                  >
                    {formatarDataBR(f.data).slice(0, 5)} · {f.nome}
                  </span>
                ))}
            </div>
          )}
        </div>
          </div>
        )}
      </div>
    );
  }

  const totalBase = isModoCandidato
    ? candidatos.length
    : isModoEstagio
      ? estagiarios.length
      : apenados.length;
  const totalFiltrado = isModoCandidato
    ? candidatosFiltrados.length
    : isModoEstagio
      ? estagiariosFiltrados.length
      : apenadosFiltrados.length;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Cabeçalho Accordion do Compositor Adaptativo */}
      <button
        type="button"
        onClick={() => collapsible && setExpandido((v) => !v)}
        aria-expanded={expandido}
        className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 transition-colors flex items-center justify-between gap-3 text-left"
      >
        <div className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-blue-900 shrink-0" />
            <span className="truncate">{tituloModo}</span>
          </span>
          {!expandido && (
            <p
              className="text-sm font-semibold text-slate-900 truncate mt-0.5"
              title={resumoNomeRecolhido}
            >
              {resumoNomeRecolhido}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500 tabular-nums">
          {expandido ? (
            <>
              <span>
                <strong className="text-slate-800">{totalFiltrado}</strong> de {totalBase}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono hidden sm:inline">
                {specAtual.orientacao === 'paisagem' ? 'A4 Paisagem' : 'A4 Retrato'}
              </span>
            </>
          ) : (
            <span className="text-xs font-medium text-blue-900">Trocar</span>
          )}
          {collapsible &&
            (expandido ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            ))}
        </div>
      </button>

      {expandido && (
        <div className="p-4 space-y-3 border-t border-slate-200">

      {/* Omnibox Unificado + Seletor de Escopo + Toggle de Filtros Combináveis */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputBuscaRef}
              value={termoBusca}
              onChange={(e) => setTermoBusca(e.target.value)}
              placeholder={placeholderOmnibox}
              aria-label="Localizador inteligente para composição do documento"
              className="w-full min-h-[38px] pl-8 pr-16 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {termoBusca ? (
                <button
                  type="button"
                  onClick={() => setTermoBusca('')}
                  aria-label="Limpar busca"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-slate-100 border border-slate-200 rounded">
                  Alt+F
                </kbd>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isModoCandidato && (
              <select
                value={escopoCand}
                onChange={(e) => setEscopoCand(e.target.value as EscopoCandidato)}
                aria-label="Campo do localizador de candidato"
                className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 text-slate-800 font-medium focus:outline-none focus:border-blue-900"
              >
                <option value="todos">Todos os campos</option>
                <option value="nome_cpf">Nome / CPF</option>
                <option value="convocacao">Convocação</option>
                <option value="memorando">Memorando</option>
                <option value="processo_sei">Processo / SEI</option>
                <option value="edital">Edital</option>
                <option value="cargo">Cargo</option>
                <option value="secretaria">Secretaria</option>
              </select>
            )}

            {isModoEstagio && (
              <select
                value={escopoEst}
                onChange={(e) => setEscopoEst(e.target.value as EscopoEstagio)}
                aria-label="Campo do localizador de estagiário"
                className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 text-slate-800 font-medium focus:outline-none focus:border-blue-900"
              >
                <option value="todos">Todos os campos</option>
                <option value="nome_cpf">Estagiário / CIEE</option>
                <option value="processo_sei">Processo / SEI</option>
                <option value="memorando">Memorando Folha</option>
                <option value="curso">Curso / Nível</option>
                <option value="secretaria">Secretaria</option>
                <option value="supervisor">Tutor / Supervisor</option>
              </select>
            )}

            {isModoApenado && (
              <select
                value={escopoAp}
                onChange={(e) => setEscopoAp(e.target.value as EscopoApenado)}
                aria-label="Campo do localizador de prestador"
                className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 text-slate-800 font-medium focus:outline-none focus:border-blue-900"
              >
                <option value="todos">Todos os campos</option>
                <option value="nome_cpf">Prestador / CPF</option>
                <option value="processo_sei">Processo TJ / SEI</option>
                <option value="oficio">Ofício TJ / PMRC</option>
                <option value="secretaria">Secretaria / Local</option>
                <option value="vara">Vara / Comarca</option>
              </select>
            )}

            <button
              type="button"
              onClick={() => setMostrarFiltrosCombinaveis((v) => !v)}
              aria-expanded={mostrarFiltrosCombinaveis}
              className={`min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                mostrarFiltrosCombinaveis || filtrosAtivosCount > 0
                  ? 'bg-blue-50 text-blue-950 border-blue-200'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              <span>Filtros{filtrosAtivosCount > 0 ? ` (${filtrosAtivosCount})` : ''}</span>
              {mostrarFiltrosCombinaveis ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          </div>
        </div>

        {/* Atalhos Rápidos Combináveis (1-clique) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {isModoCandidato &&
            QUICK_TAGS_CANDIDATO.map((item) => {
              const active = tagsCand.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleTagCand(item.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

          {isModoEstagio &&
            QUICK_TAGS_ESTAGIO.map((item) => {
              const active = tagsEst.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleTagEst(item.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

          {isModoApenado &&
            QUICK_TAGS_APENADO.map((item) => {
              const active = tagsAp.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleTagAp(item.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

          {filtrosAtivosCount > 0 && (
            <button
              type="button"
              onClick={limparTodosFiltros}
              className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Limpar filtros
            </button>
          )}
        </div>

        {/* Painel de Filtros Combináveis em Cascata (Memorando, Processo/SEI, Edital, Cargo, Secretaria...) */}
        {mostrarFiltrosCombinaveis && (
          <div className="bg-slate-50/80 border border-slate-200 rounded-lg p-3 space-y-2.5">
            {isModoCandidato && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Memorando / Pleito ({solicitacoes.length})
                    </label>
                    <select
                      value={filtroPleitoId}
                      onChange={(e) => setFiltroPleitoId(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todos os memorandos / pleitos</option>
                      {solicitacoes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.memorando ? `Memo ${s.memorando}` : s.protocolo} · {s.secretaria}
                          {s.seiNup ? ` · ${s.seiNup}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Processo / SEI ({opcoesCandidatos.processos.length})
                    </label>
                    <select
                      value={filtroProcessoSei}
                      onChange={(e) => setFiltroProcessoSei(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todos os processos / SEI</option>
                      {opcoesCandidatos.processos.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Edital ({opcoesCandidatos.editais.length})
                    </label>
                    <select
                      value={filtroEdital}
                      onChange={(e) => setFiltroEdital(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todos os editais</option>
                      {opcoesCandidatos.editais.map((ed) => (
                        <option key={ed} value={ed}>
                          {ed}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Cargo ({opcoesCandidatos.cargos.length})
                    </label>
                    <select
                      value={filtroCargo}
                      onChange={(e) => setFiltroCargo(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todos os cargos</option>
                      {opcoesCandidatos.cargos.map((cg) => (
                        <option key={cg} value={cg}>
                          {cg}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Secretaria ({opcoesCandidatos.secretarias.length})
                    </label>
                    <select
                      value={filtroSecretariaCand}
                      onChange={(e) => setFiltroSecretariaCand(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todas as secretarias</option>
                      {opcoesCandidatos.secretarias.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Convocação / Evento ({opcoesCandidatos.convocacoes.length})
                    </label>
                    <select
                      value={filtroConvocacao}
                      onChange={(e) => setFiltroConvocacao(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todas as convocações (mais recentes primeiro)</option>
                      {opcoesCandidatos.convocacoes.map((conv) => (
                        <option key={conv} value={conv}>
                          {conv}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-0.5">
                      <label className="block text-[10px] font-semibold text-blue-900">
                        Lotes ({lotesPublicacaoTodos.length})
                      </label>
                      {lotePublicacaoAtivo?.origem === 'lote_salvo' && (
                        confirmandoExclusaoLoteId === lotePublicacaoAtivo.id ? (
                          <div className="inline-flex items-center gap-1.5 text-[10px]">
                            <span className="text-red-700 font-semibold">Excluir este lote?</span>
                            <button
                              type="button"
                              onClick={() => handleConfirmarExcluirLoteSalvo(lotePublicacaoAtivo)}
                              className="px-1.5 py-0.5 rounded bg-red-600 text-white font-semibold hover:bg-red-700"
                            >
                              Sim, excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmandoExclusaoLoteId(null)}
                              className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-medium hover:bg-slate-300"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmandoExclusaoLoteId(lotePublicacaoAtivo.id)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-700 hover:underline"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>
                              {lotePublicacaoAtivo.status === 'rascunho'
                                ? 'Excluir rascunho'
                                : 'Excluir lote salvo'}
                            </span>
                          </button>
                        )
                      )}
                    </div>
                    <select
                      aria-label="Selecionar Lote (mais recentes primeiro)"
                      value={lotePublicacaoSelecionadoId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setConfirmandoExclusaoLoteId(null);
                        if (!id) {
                          setLotePublicacaoSelecionadoId('');
                          return;
                        }
                        const escolhido = lotesPublicacaoTodos.find((l) => l.id === id);
                        if (!escolhido) return;
                        if (specAtual.targetMode === 'candidatos_lote') {
                          aplicarLotePublicacao(escolhido, false);
                        } else {
                          setLotePublicacaoSelecionadoId(escolhido.id);
                          if (escolhido.candidatoIds[0]) {
                            onSelectCandidato(escolhido.candidatoIds[0]);
                          }
                          onNotify(
                            'info',
                            `Filtro aplicado para o lote "${escolhido.titulo}" (${escolhido.dataLabel} · ${escolhido.candidatoIds.length} convocado(s)).`
                          );
                        }
                      }}
                      className={`w-full px-2 py-1.5 text-xs border rounded-md transition-colors ${
                        lotePublicacaoSelecionadoId
                          ? 'border-blue-300 bg-blue-50/50 text-blue-950 font-medium'
                          : 'border-slate-300 bg-white text-slate-800'
                      }`}
                    >
                      <option value="">Todos os lotes (mais recentes primeiro)</option>
                      {lotesPublicacaoTodos.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.dataLabel} · {l.titulo} · {l.editalCodigo} ({l.candidatoIds.length}{' '}
                          {l.candidatoIds.length === 1 ? 'convocado' : 'convocados'} ·{' '}
                          {l.status === 'efetivado' ? 'Efetivado' : 'Rascunho'})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                  {pleitoSelecionado ? (
                    <button
                      type="button"
                      onClick={() => aplicarMetadadosPleito(pleitoSelecionado)}
                      className="text-[11px] font-semibold text-blue-900 hover:underline inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      Aplicar Memo/SEI/Secretaria deste pleito no documento
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Combine os filtros acima para localizar o candidato ou montar o lote.
                    </span>
                  )}

                  {onCarregarBaseCompletaCandidatos && !baseCompletaCarregada && (
                    <button
                      type="button"
                      disabled={carregandoTodosCandidatos}
                      onClick={onCarregarBaseCompletaCandidatos}
                      className="text-[11px] font-semibold text-blue-900 hover:underline disabled:opacity-50 whitespace-nowrap"
                    >
                      {carregandoTodosCandidatos
                        ? 'Carregando base completa...'
                        : 'Carregar todos os candidatos'}
                    </button>
                  )}
                </div>
              </>
            )}

            {isModoEstagio && (
              <div className="space-y-2">
                {specAtual.camposRelevantes.includes('competencia_estagio') && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Mês competência
                      </label>
                      <select
                        value={custom.mesCompetencia}
                        onChange={(e) => onUpdateCustom({ mesCompetencia: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option value={0}>Todos os meses</option>
                        {Array.from({ length: 12 }, (_, idx) => (
                          <option key={idx + 1} value={idx + 1}>
                            {String(idx + 1).padStart(2, '0')} — {nomeMesPTBR(idx + 1)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Ano
                      </label>
                      <select
                        value={custom.anoCompetencia}
                        onChange={(e) => onUpdateCustom({ anoCompetencia: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white tabular-nums"
                      >
                        <option value={0}>Todos os anos</option>
                        {anosCompetenciaDisponiveis.map((anoOpt) => (
                          <option key={anoOpt} value={anoOpt}>
                            {anoOpt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Secretaria ({opcoesEstagio.secretarias.length})
                    </label>
                    <select
                      value={custom.filtroSecretariaEstagio}
                      onChange={(e) => onUpdateCustom({ filtroSecretariaEstagio: e.target.value })}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todas as secretarias</option>
                      {opcoesEstagio.secretarias.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Tutor / Supervisor ({opcoesEstagio.supervisores.length})
                    </label>
                    <select
                      value={custom.filtroSupervisorEstagio}
                      onChange={(e) => onUpdateCustom({ filtroSupervisorEstagio: e.target.value })}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todos os supervisores</option>
                      {opcoesEstagio.supervisores.map((sup) => (
                        <option key={sup} value={sup}>
                          {sup}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Curso ({opcoesEstagio.cursos.length})
                    </label>
                    <select
                      value={filtroCursoEst}
                      onChange={(e) => setFiltroCursoEst(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todos os cursos</option>
                      {opcoesEstagio.cursos.map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Processo SEI / Memo Folha
                    </label>
                    <select
                      value={filtroSeiEst}
                      onChange={(e) => setFiltroSeiEst(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todos os processos / memos</option>
                      {opcoesEstagio.processosSei.map((sei) => (
                        <option key={sei} value={sei}>
                          {sei}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Status dos Estagiários no Relatório
                    </label>
                    <select
                      value={custom.filtroStatusEstagio || 'ativo'}
                      onChange={(e) => {
                        const val = e.target.value as 'ativo' | 'todos' | 'desligado' | 'suspenso';
                        onUpdateCustom({ filtroStatusEstagio: val });
                        setFiltroStatusEst(val === 'todos' ? '' : val);
                      }}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    >
                      <option value="ativo">Somente Ativos</option>
                      <option value="todos">Todos os Status (Ativos + Desligados + Suspensos)</option>
                      <option value="desligado">Somente Desligados</option>
                      <option value="suspenso">Somente Suspensos</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {isModoApenado && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                    Secretaria / Local ({opcoesApenado.secretarias.length})
                  </label>
                  <select
                    value={filtroSecretariaAp}
                    onChange={(e) => setFiltroSecretariaAp(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                  >
                    <option value="">Todos os locais</option>
                    {opcoesApenado.secretarias.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                    Vara / Comarca ({opcoesApenado.varas.length})
                  </label>
                  <select
                    value={filtroVaraAp}
                    onChange={(e) => setFiltroVaraAp(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                  >
                    <option value="">Todas as varas</option>
                    {opcoesApenado.varas.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {/* LISTA DE SELEÇÃO ADAPTATIVA POR TIPO DE DOCUMENTO */}

        {/* A. CANDIDATO ÚNICO */}
        {specAtual.targetMode === 'candidato_unico' && (
          <div className="space-y-2">
            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {candidatosFiltrados.length === 0 ? (
                <p className="p-4 text-xs text-center text-slate-500">
                  Nenhum candidato encontrado para os filtros combinados.
                </p>
              ) : (
                candidatosFiltrados.slice(0, 60).map((c) => {
                  const selected = c.id === candidatoSelecionado?.id;
                  const pleito = c.id ? pleitoPorCandidato.get(c.id) : undefined;
                  const sec = c.secretariaDestino || pleito?.secretaria;
                  const proc = c.seiNup || c.processoSolicitacao || pleito?.seiNup;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => c.id && onSelectCandidato(c.id)}
                      className={`w-full text-left px-3 py-2 transition-colors flex items-start justify-between gap-2 ${
                        selected ? 'bg-blue-50/90 text-blue-950' : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold truncate">{c.nome}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-blue-900 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5 tabular-nums">
                          {c.cargoNome}
                          {c.editalCodigo ? ` · Edital ${c.editalCodigo}` : ''}
                          {sec ? ` · ${sec}` : ''}
                        </p>
                        {(proc || pleito?.memorando || c.numeracaoConvocacao) && (
                          <p className="text-[10px] font-mono text-slate-500 truncate mt-0.5 tabular-nums">
                            {[
                              pleito?.memorando ? `Memo ${pleito.memorando}` : '',
                              proc ? `Proc. ${proc}` : '',
                              c.numeracaoConvocacao ? `Conv. ${c.numeracaoConvocacao}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      <span className="text-[10px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                        {STATUS_CANDIDATO_LABEL[c.status] || c.status}
                      </span>
                    </button>
                  );
                })
              )}
              {candidatosFiltrados.length > 60 && (
                <p className="px-3 py-1.5 text-[11px] text-slate-500 bg-slate-50 text-center">
                  Exibindo 60 de {candidatosFiltrados.length}. Refine os filtros acima para restringir.
                </p>
              )}
            </div>

            {candidatoSelecionado && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 tabular-nums">
                  <span className="truncate">
                    <strong className="text-slate-900">{candidatoSelecionado.nome}</strong>
                    {candidatoSelecionado.editalCodigo
                      ? ` · Edital ${candidatoSelecionado.editalCodigo}`
                      : ''}
                    {candidatoSelecionado.posicaoAmpla
                      ? ` · ${candidatoSelecionado.posicaoAmpla}º Geral`
                      : ''}
                    {candidatoSelecionado.posicaoCotaRacial
                      ? ` · ${candidatoSelecionado.posicaoCotaRacial}º Cota`
                      : ''}
                  </span>
                  {specAtual.camposRelevantes.includes('foto_3x4') && (
                    <label className="inline-flex items-center gap-1.5 text-blue-900 font-medium cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={custom.incluirFotoDrive}
                        onChange={(e) => onUpdateCustom({ incluirFotoDrive: e.target.checked })}
                        className="rounded border-slate-300"
                      />
                      Foto 3x4 do Drive
                    </label>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 font-mono truncate">
                    CPF {candidatoSelecionado.cpfMascarado}
                    {candidatoSelecionado.seiNup ? ` · ${candidatoSelecionado.seiNup}` : ''}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setComunicacaoAlvo({
                          candidato: candidatoSelecionado,
                          abaInicial: 'whatsapp',
                        })
                      }
                      title={
                        candidatoSelecionado.telefone
                          ? `WhatsApp (${candidatoSelecionado.telefone})`
                          : 'Abrir mensagem de WhatsApp (telefone não cadastrado)'
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 font-semibold whitespace-nowrap"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setComunicacaoAlvo({
                          candidato: candidatoSelecionado,
                          abaInicial: 'email',
                        })
                      }
                      title={
                        candidatoSelecionado.email
                          ? `E-mail (${candidatoSelecionado.email})`
                          : 'Abrir modelo de E-mail (e-mail não cadastrado)'
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200 hover:bg-blue-100 font-semibold whitespace-nowrap"
                    >
                      <Mail className="w-3 h-3" />
                      <span>E-mail</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => aplicarMetadadosCandidato(candidatoSelecionado)}
                      className="font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      Sincronizar SEI/Secretaria
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* B. LOTE DE CANDIDATOS */}
        {specAtual.targetMode === 'candidatos_lote' && (
          <div className="space-y-3">
            {/* Seletor de Lote para Publicação organizado por Dia e Edital */}
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                  <Calendar className="w-3.5 h-3.5 text-blue-800 shrink-0" />
                  <span>Escolher Lote para Publicação (por Dia)</span>
                </div>
                <span className="text-[11px] font-medium text-blue-900 tabular-nums">
                  {lotesPublicacaoTodos.length} lote(s)
                </span>
              </div>

              {lotesPublicacaoTodos.length === 0 ? (
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Nenhum lote salvo ou convocação agendada por data encontrada nos candidatos carregados.
                  {!baseCompletaCarregada && onCarregarBaseCompletaCandidatos && (
                    <>
                      {' '}
                      <button
                        type="button"
                        onClick={onCarregarBaseCompletaCandidatos}
                        className="font-semibold text-blue-900 underline"
                      >
                        Carregar base completa
                      </button>
                    </>
                  )}
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      aria-label="Filtrar lotes por dia"
                      value={filtroDiaLotePub}
                      onChange={(e) => setFiltroDiaLotePub(e.target.value)}
                      className="min-h-[34px] px-2 text-xs border border-blue-200 rounded-md bg-white text-slate-800"
                    >
                      <option value="">Todos os dias ({diasDisponiveisLotes.length})</option>
                      {diasDisponiveisLotes.map((d) => (
                        <option key={d.dataIso} value={d.dataIso}>
                          {d.dataLabel} ({d.qtdLotes} {d.qtdLotes === 1 ? 'lote' : 'lotes'})
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Selecionar lote para publicação"
                      value={lotePublicacaoSelecionadoId}
                      onChange={(e) => {
                        const id = e.target.value;
                        if (!id) {
                          setLotePublicacaoSelecionadoId('');
                          return;
                        }
                        const escolhido = lotesPublicacaoTodos.find((l) => l.id === id);
                        if (escolhido) aplicarLotePublicacao(escolhido, false);
                      }}
                      className="sm:col-span-2 min-h-[34px] px-2 text-xs border border-blue-200 rounded-md bg-white text-slate-800 font-medium"
                    >
                      <option value="">Selecione um lote pelo dia...</option>
                      {lotesPublicacaoFiltrados.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.dataLabel} · {l.titulo} · {l.editalCodigo} ({l.candidatoIds.length}{' '}
                          {l.candidatoIds.length === 1 ? 'convocado' : 'convocados'} ·{' '}
                          {l.status === 'efetivado' ? 'Efetivado' : 'Rascunho'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Exibição dos convocados do lote escolhido + WhatsApp/E-mail + excluir lote/rascunho */}
                  {lotePublicacaoAtivo && (
                    <div className="bg-white rounded-md border border-blue-200/90 p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900">
                            {lotePublicacaoAtivo.titulo}
                          </span>{' '}
                          <span className="text-slate-500">
                            ({lotePublicacaoAtivo.dataLabel} · {lotePublicacaoAtivo.editalCodigo})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-900 font-semibold tabular-nums">
                            {lotePublicacaoAtivo.candidatosResumo.length} convocado(s)
                          </span>
                          {lotePublicacaoAtivo.origem === 'lote_salvo' && (
                            confirmandoExclusaoLoteId === lotePublicacaoAtivo.id ? (
                              <div className="inline-flex items-center gap-1 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleConfirmarExcluirLoteSalvo(lotePublicacaoAtivo)
                                  }
                                  className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold hover:bg-red-700"
                                >
                                  Confirmar exclusão
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmandoExclusaoLoteId(null)}
                                  className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-medium hover:bg-slate-300"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmandoExclusaoLoteId(lotePublicacaoAtivo.id)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 text-[10px] font-semibold"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>
                                  {lotePublicacaoAtivo.status === 'rascunho'
                                    ? 'Excluir rascunho'
                                    : 'Excluir lote'}
                                </span>
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {outrosLotesMesmoDiaEdital.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                          <span className="text-[10px] font-semibold text-amber-900">
                            Outro(s) lote(s) no mesmo dia/edital:
                          </span>
                          {outrosLotesMesmoDiaEdital.map((outro) => (
                            <button
                              key={outro.id}
                              type="button"
                              onClick={() => aplicarLotePublicacao(outro, true)}
                              className="px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100"
                            >
                              + Somar &ldquo;{outro.titulo}&rdquo; ({outro.candidatoIds.length})
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded">
                        {lotePublicacaoAtivo.candidatosResumo.map((item, idx) => (
                          <div
                            key={`${item.id}-${idx}`}
                            className="px-2 py-1.5 text-[11px] flex items-center justify-between gap-2 hover:bg-slate-50/70"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-slate-800 truncate">
                                {idx + 1}. {item.nome}
                              </p>
                              <p className="text-[10px] text-slate-500 truncate">
                                {item.cargoNome} · {item.posicaoTexto}
                                {item.secretaria ? ` · ${item.secretaria}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {item.horarioTexto && (
                                <span className="font-mono text-[10px] font-semibold text-blue-900 tabular-nums mr-1">
                                  {item.horarioTexto}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  handleAbrirComunicacaoResumo(
                                    item,
                                    lotePublicacaoAtivo,
                                    'whatsapp'
                                  )
                                }
                                title={
                                  item.telefone
                                    ? `Enviar WhatsApp (${item.telefone})`
                                    : 'Visualizar mensagem de WhatsApp'
                                }
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-[10px] font-semibold"
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span className="hidden sm:inline">WhatsApp</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAbrirComunicacaoResumo(item, lotePublicacaoAtivo, 'email')
                                }
                                title={
                                  item.email
                                    ? `Enviar E-mail (${item.email})`
                                    : 'Visualizar texto de E-mail'
                                }
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200 hover:bg-blue-100 text-[10px] font-semibold"
                              >
                                <Mail className="w-3 h-3" />
                                <span className="hidden sm:inline">E-mail</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
              <span className="text-slate-600 tabular-nums">
                <strong className="text-slate-900">{loteCandidatoIds.length}</strong> no lote ·{' '}
                <span>{candidatosFiltrados.length} filtrados</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={candidatosFiltrados.length === 0}
                  onClick={() => {
                    const ids = candidatosFiltrados
                      .slice(0, 50)
                      .map((c) => c.id || '')
                      .filter(Boolean);
                    onChangeLoteCandidatoIds(ids);
                  }}
                  className="px-2 py-1 text-[11px] font-medium bg-blue-50 text-blue-900 hover:bg-blue-100 disabled:opacity-50 rounded whitespace-nowrap"
                >
                  Usar filtrados ({Math.min(50, candidatosFiltrados.length)})
                </button>
                <button
                  type="button"
                  disabled={candidatosFiltrados.length === 0}
                  onClick={() => {
                    const novos = candidatosFiltrados
                      .slice(0, 50)
                      .map((c) => c.id || '')
                      .filter(Boolean);
                    onChangeLoteCandidatoIds(Array.from(new Set([...loteCandidatoIds, ...novos])));
                  }}
                  className="px-2 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50 rounded whitespace-nowrap"
                >
                  + Somar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLotePublicacaoSelecionadoId('');
                    onChangeLoteCandidatoIds([]);
                  }}
                  className="px-2 py-1 text-[11px] font-medium bg-slate-100 text-slate-600 hover:bg-slate-200 rounded whitespace-nowrap"
                >
                  Limpar lote
                </button>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {candidatosFiltrados.length === 0 ? (
                <p className="p-4 text-xs text-center text-slate-500">
                  Nenhum candidato corresponde aos filtros ativos.
                </p>
              ) : (
                candidatosFiltrados.slice(0, 60).map((c) => {
                  const checked = Boolean(c.id && loteCandidatoIds.includes(c.id));
                  const pleito = c.id ? pleitoPorCandidato.get(c.id) : undefined;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => c.id && toggleCandidatoNoLote(c.id)}
                      className={`w-full px-2.5 py-2 text-left text-xs flex items-start gap-2 transition-colors ${
                        checked ? 'bg-blue-50/80 text-blue-950' : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="w-3.5 h-3.5 text-blue-900 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium truncate">{c.nome}</p>
                        <p className="text-[10px] text-slate-500 truncate tabular-nums">
                          {c.cargoNome}
                          {c.editalCodigo ? ` · ${c.editalCodigo}` : ''}
                          {c.secretariaDestino || pleito?.secretaria
                            ? ` · ${c.secretariaDestino || pleito?.secretaria}`
                            : ''}
                        </p>
                      </div>
                      <span className="text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                        {STATUS_CANDIDATO_LABEL[c.status] || c.status}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* C. ESTAGIÁRIO ÚNICO */}
        {specAtual.targetMode === 'estagiario_unico' && (
          <div className="space-y-2">
            {specAtual.id === 'folha_frequencia_estagiario' && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectEstagiario('');
                    onUpdateCustom({
                      folhaFrequenciaAvulsa: true,
                      mesCompetencia:
                        custom.mesCompetencia > 0
                          ? custom.mesCompetencia
                          : new Date().getMonth() + 1,
                      anoCompetencia:
                        custom.anoCompetencia > 0
                          ? custom.anoCompetencia
                          : new Date().getFullYear(),
                    });
                  }}
                  className={`w-full px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors flex items-center justify-between gap-2 ${
                    custom.folhaFrequenciaAvulsa
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-emerald-50/80 text-emerald-950 border-emerald-200 hover:bg-emerald-100/80'
                  }`}
                >
                  <span className="truncate">
                    Folha Avulsa em Branco (1 pág. · ideal para WhatsApp — sem dados pessoais)
                  </span>
                  {custom.folhaFrequenciaAvulsa && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSelectEstagiario('');
                    onUpdateCustom({ folhaFrequenciaAvulsa: false });
                  }}
                  className={`w-full px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors flex items-center justify-between gap-2 ${
                    !estagiarioId && !custom.folhaFrequenciaAvulsa
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-blue-50/70 text-blue-950 border-blue-200 hover:bg-blue-100/70'
                  }`}
                >
                  <span className="truncate">
                    Todos os estagiários ativos em lote (1 página por estagiário)
                  </span>
                  {!estagiarioId && !custom.folhaFrequenciaAvulsa && (
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  )}
                </button>
              </div>
            )}

            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {estagiariosFiltrados.length === 0 ? (
                <p className="p-4 text-xs text-center text-slate-500">
                  Nenhum estagiário encontrado para os filtros aplicados.
                </p>
              ) : (
                estagiariosFiltrados.slice(0, 60).map((est) => {
                  const selected = est.id === estagiarioId && !custom.folhaFrequenciaAvulsa;
                  return (
                    <button
                      key={est.id}
                      type="button"
                      onClick={() => {
                        if (custom.folhaFrequenciaAvulsa) {
                          onUpdateCustom({ folhaFrequenciaAvulsa: false });
                        }
                        if (est.id) onSelectEstagiario(est.id);
                      }}
                      className={`w-full text-left px-3 py-2 transition-colors flex items-start justify-between gap-2 ${
                        selected ? 'bg-blue-50/90 text-blue-950' : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold truncate">{est.nome}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-blue-900 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {est.curso || 'Curso não informado'}
                          {est.secretaria ? ` · ${est.secretaria}` : ''}
                          {est.tutorNome ? ` · Tutor: ${est.tutorNome}` : ''}
                        </p>
                        {(est.matriculaFolha || est.inscricaoCiee || est.seiNup) && (
                          <p className="text-[10px] font-mono text-slate-500 truncate mt-0.5 tabular-nums">
                            {[
                              est.matriculaFolha ? `Mat. ${est.matriculaFolha}` : '',
                              est.inscricaoCiee ? `CIEE ${est.inscricaoCiee}` : '',
                              est.seiNup ? `SEI ${est.seiNup}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                        {est.mesesAcumuladosCnpj || 0}/24m · {est.status}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {estagiarioSelecionado && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-700 truncate">
                  <strong className="text-slate-900">{estagiarioSelecionado.nome}</strong> ·{' '}
                  {estagiarioSelecionado.secretaria || 'Sem secretaria'}
                </span>
                <button
                  type="button"
                  onClick={() => aplicarMetadadosEstagiario(estagiarioSelecionado)}
                  className="font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Sincronizar SEI/Secretaria
                </button>
              </div>
            )}
          </div>
        )}

        {/* D. RELATÓRIOS & FOLHA DE ESTÁGIOS */}
        {specAtual.targetMode === 'estagiarios_relatorio' && (
          <div className="space-y-2">
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs text-slate-700 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span>
                  <strong className="text-slate-900">{estagiariosFiltrados.length}</strong> estagiário(s)
                  no escopo filtrado
                </span>
                {folhaAtual && (
                  <span className="text-[11px] font-mono text-slate-600">
                    Folha {folhaAtual.competencia}
                    {folhaAtual.numeroMemorando ? ` · Memo ${folhaAtual.numeroMemorando}` : ''}
                  </span>
                )}
              </div>
              {(folhaAtual?.seiNup || folhaAtual?.numeroMemorando) && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateCustom({
                      seiNup: folhaAtual.seiNup || custom.seiNup,
                      numeroDocumento: folhaAtual.numeroMemorando || custom.numeroDocumento,
                    });
                    onNotify('sucesso', `Memorando e SEI da folha ${folhaAtual.competencia} sincronizados.`);
                  }}
                  className="text-[11px] font-semibold text-blue-900 hover:underline inline-flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" />
                  Usar Memorando / SEI da folha {folhaAtual.competencia} no cabeçalho
                </button>
              )}
            </div>

            {estagiariosFiltrados.length > 0 && (
              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {estagiariosFiltrados.slice(0, 30).map((est) => (
                  <div
                    key={est.id}
                    className="px-3 py-1.5 text-[11px] flex items-center justify-between gap-2 text-slate-700"
                  >
                    <span className="font-medium text-slate-900 truncate">{est.nome}</span>
                    <span className="text-slate-500 truncate max-w-[160px]">
                      {est.secretaria}
                      {est.tutorNome ? ` · ${est.tutorNome}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* E. APENADO / SERVIÇOS COMUNITÁRIOS */}
        {specAtual.targetMode === 'apenado_unico' && (
          <div className="space-y-2">
            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {apenadosFiltrados.length === 0 ? (
                <p className="p-4 text-xs text-center text-slate-500">
                  Nenhum prestador de serviço comunitário encontrado.
                </p>
              ) : (
                apenadosFiltrados.slice(0, 60).map((ap) => {
                  const selected = ap.id === apenadoSelecionado?.id;
                  return (
                    <button
                      key={ap.id}
                      type="button"
                      onClick={() => ap.id && onSelectApenado(ap.id)}
                      className={`w-full text-left px-3 py-2 transition-colors flex items-start justify-between gap-2 ${
                        selected ? 'bg-blue-50/90 text-blue-950' : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold truncate">{ap.nome}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-blue-900 shrink-0" />}
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5 tabular-nums">
                          Proc. {ap.processoJudicial}
                          {ap.oficioPMRC ? ` · Of. ${ap.oficioPMRC}` : ''}
                          {ap.seiNup ? ` · ${ap.seiNup}` : ''}
                        </p>
                        {(ap.secretariaLotacao || ap.localLotacao || ap.varaComarca) && (
                          <p className="text-[10px] text-slate-500 truncate mt-0.5">
                            {[ap.secretariaLotacao || ap.localLotacao, ap.varaComarca]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-600 whitespace-nowrap shrink-0 tabular-nums">
                        {ap.horasCumpridasTotal}/{ap.cargaHorariaTotalPena}h
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {apenadoSelecionado && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-700 truncate tabular-nums">
                  <strong className="text-slate-900">{apenadoSelecionado.nome}</strong> ·{' '}
                  {apenadoSelecionado.horasCumpridasTotal}h de{' '}
                  {apenadoSelecionado.cargaHorariaTotalPena}h
                </span>
                <button
                  type="button"
                  onClick={() => aplicarMetadadosApenado(apenadoSelecionado)}
                  className="font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Sincronizar SEI/Ofício
                </button>
              </div>
            )}
          </div>
        )}

        {/* Controle LGPD quando relevante no formulário ativo */}
        {specAtual.camposRelevantes.includes('lgpd_mascara') && (
          <div className="inline-flex items-center gap-1.5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={custom.mascararCpfLgpd}
                onChange={(e) => onUpdateCustom({ mascararCpfLgpd: e.target.checked })}
                className="rounded border-slate-300"
              />
              Mascarar CPF no relatório (LGPD — Portal da Transparência)
            </label>
            <HelpTooltip
              title="Mascaramento LGPD"
              text="Oculta dígitos do CPF (***.XXX.XXX-**) para relatórios destinados a publicação externa ou Portal da Transparência, conforme Lei nº 13.709/2018."
            />
          </div>
        )}
      </div>
        </div>
      )}

      {comunicacaoAlvo && (
        <ComunicacaoCandidatoModal
          candidato={comunicacaoAlvo.candidato}
          abaInicial={comunicacaoAlvo.abaInicial}
          dataComparecimentoIso={comunicacaoAlvo.dataComparecimentoIso}
          horaComparecimento={comunicacaoAlvo.horaComparecimento}
          situacaoTexto={comunicacaoAlvo.situacaoTexto}
          secretariaDestino={comunicacaoAlvo.secretariaDestino}
          seiNup={comunicacaoAlvo.seiNup}
          onClose={() => setComunicacaoAlvo(null)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
