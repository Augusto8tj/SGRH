import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileText,
  GripHorizontal,
  Info,
  Loader2,
  Mail,
  Phone,
  Save,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import type { Candidato, StatusCandidato, TipoConvocacao } from '../types/database.ts';
import type { AtualizacaoConvocacaoInput } from '../services/rhRepository.ts';
import {
  aplicarTagListaObservacoes,
  extrairTagListaExplicita,
  LABEL_LISTA_CONVOCACAO,
  SIGLA_LISTA_CONVOCACAO,
  type ListaConvocacao,
  type ProximoSlotPreview,
} from '../services/convocacaoEngine.ts';
import { CandidatePhotoAvatar } from './CandidatePhotoComponents.tsx';

interface VacancySequenceCarouselProps {
  slots: ProximoSlotPreview[];
  regraTexto: string;
  proximaVagaNumero: number;
  idsNoLote: Set<string>;
  onAdicionarAoLote?: (candidato: Candidato, listaPreferida: ListaConvocacao) => void;
  onAbrirFoto?: (candidato: Candidato) => void;
  onSalvarEdicaoCandidato?: (
    candidato: Candidato,
    dados: AtualizacaoConvocacaoInput
  ) => Promise<void>;
}

const STATUS_DETALHE_LABEL: Record<StatusCandidato, string> = {
  habilitado: 'Aguardando convocação',
  convocado: 'Convocado (aguardando retorno)',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Documentação pendente',
  apto_posse: 'Apto para posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassificado',
  eliminado: 'Eliminado',
};

const STATUS_CURTO_CARD: Record<StatusCandidato, string> = {
  habilitado: 'Aguardando',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não comp.',
  desistente: 'Desistente',
  documentacao_pendente: 'Doc. pend.',
  apto_posse: 'Apto posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassif.',
  eliminado: 'Eliminado',
};

function primeiroNome(nome: string): string {
  return (nome || '').trim().split(/\s+/)[0] || nome;
}

function formatarPosicaoLista(slot: ProximoSlotPreview): string {
  if (!slot.candidato) return 'Sem candidato na lista';
  const pos = slot.posicaoNoConcurso;
  const sigla = SIGLA_LISTA_CONVOCACAO[slot.listaEfetiva];
  if (pos && pos > 0) {
    return `${pos}º lugar · ${sigla}`;
  }
  return `Lista ${sigla}`;
}

function obterStatusCard(slot: ProximoSlotPreview): {
  label: string;
  tom: 'atual' | 'empossado' | 'convocado' | 'lote' | 'ausente' | 'previsto' | 'vazio';
} {
  if (slot.atual) {
    return {
      label: slot.ehReposicao ? 'Reposição' : 'Próxima',
      tom: 'atual',
    };
  }
  if (slot.origem === 'no_lote') {
    return { label: 'No lote', tom: 'lote' };
  }
  if (slot.origem === 'desistente_sem_reposicao') {
    const label =
      slot.candidato?.status === 'desistente'
        ? 'Desistente'
        : slot.candidato?.status === 'eliminado'
          ? 'Eliminado'
          : 'Não comp.';
    return { label, tom: 'ausente' };
  }
  if (slot.origem === 'ocupada_banco' && slot.candidato) {
    if (slot.candidato.status === 'empossado') {
      return { label: 'Empossado', tom: 'empossado' };
    }
    return {
      label: STATUS_CURTO_CARD[slot.candidato.status] || 'Convocado',
      tom: 'convocado',
    };
  }
  if (slot.origem === 'prevista') {
    return { label: 'Previsto', tom: 'previsto' };
  }
  return { label: 'Sem fila', tom: 'vazio' };
}

function formatarTipoConvocacao(tipo?: TipoConvocacao): string {
  if (tipo === 'efetiva') return 'Efetiva (Concurso Público)';
  if (tipo === 'temporaria') return 'Temporária (PSS / Contrato)';
  return 'Não convocado';
}

function criarFormDeCandidato(
  cand: Candidato,
  itemLote?: ProximoSlotPreview['itemLote']
): AtualizacaoConvocacaoInput {
  return {
    nome: cand.nome || '',
    dataNascimento: (() => {
      const raw = (cand.dataNascimento || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
      const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      return br ? `${br[3]}-${br[2]}-${br[1]}` : raw;
    })(),
    editalCodigo: cand.editalCodigo || '',
    cargoNome: cand.cargoNome || '',
    inscricao: cand.inscricao || '',
    posicaoAmpla: cand.posicaoAmpla ?? null,
    posicaoCotaRacial: cand.posicaoCotaRacial ?? null,
    posicaoPcd: cand.posicaoPcd ?? null,
    notaFinal: cand.notaFinal ?? null,
    status: cand.status,
    convocado: Boolean(cand.convocado),
    compareceu: Boolean(cand.compareceu),
    naoCompareceu: Boolean(cand.naoCompareceu),
    documentacaoOk: Boolean(cand.documentacaoOk),
    exameMedicoOk: Boolean(cand.exameMedicoOk),
    tipoConvocacao: itemLote?.tipoConvocacao ?? cand.tipoConvocacao ?? 'nao_convocado',
    eventoComparecimento: itemLote?.situacaoTexto || cand.eventoComparecimento || '',
    secretariaDestino: itemLote?.secretariaDestino || cand.secretariaDestino || '',
    seiNup: itemLote?.seiNup || cand.seiNup || '',
    processoSolicitacao: cand.processoSolicitacao || '',
    numeracaoConvocacao: cand.numeracaoConvocacao || '',
    telefone: cand.telefone || '',
    email: cand.email || '',
    observacoes: cand.observacoes || '',
  };
}

export function VacancySequenceCarousel({
  slots,
  regraTexto,
  proximaVagaNumero,
  idsNoLote,
  onAdicionarAoLote,
  onAbrirFoto,
  onSalvarEdicaoCandidato,
}: VacancySequenceCarouselProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeCardRef = useRef<HTMLButtonElement | null>(null);

  // Estado de arraste com o mouse sem causar re-render a cada pixel
  const isPointerDownRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartScrollLeftRef = useRef(0);
  const didDragRef = useRef(false);
  const [arrastando, setArrastando] = useState(false);

  const [slotSelecionado, setSlotSelecionado] = useState<ProximoSlotPreview | null>(null);
  const [candidatoEditando, setCandidatoEditando] = useState<Candidato | null>(null);
  const [formEdicao, setFormEdicao] = useState<AtualizacaoConvocacaoInput | null>(null);
  const [listaEdicao, setListaEdicao] = useState<ListaConvocacao | 'auto'>('auto');
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);

  // Mantém o modal sincronizado quando os slots são recalculados após salvar ou adicionar ao lote
  useEffect(() => {
    if (!slotSelecionado || candidatoEditando) return;
    const atualizado = slots.find((s) => s.vagaNumero === slotSelecionado.vagaNumero);
    if (atualizado && atualizado !== slotSelecionado) {
      setSlotSelecionado(atualizado);
    }
  }, [slots, slotSelecionado, candidatoEditando]);

  const centralizarVagaAtual = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = scrollRef.current;
    const activeEl = activeCardRef.current;
    if (!container || !activeEl) return;
    const targetLeft = Math.max(
      0,
      activeEl.offsetLeft - Math.max(16, (container.clientWidth - activeEl.offsetWidth) / 3)
    );
    container.scrollTo({ left: targetLeft, behavior });
  }, []);

  // Centraliza suavemente na próxima vaga sempre que mudar o cargo ou a posição atual
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      centralizarVagaAtual('auto');
    });
    return () => window.cancelAnimationFrame(frame);
  }, [proximaVagaNumero, slots.length, centralizarVagaAtual]);

  function fecharModal() {
    if (salvandoEdicao) return;
    setSlotSelecionado(null);
    setCandidatoEditando(null);
    setFormEdicao(null);
  }

  // Fecha o modal de detalhes com a tecla Esc
  useEffect(() => {
    if (!slotSelecionado) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !salvandoEdicao) {
        if (candidatoEditando) {
          setCandidatoEditando(null);
          setFormEdicao(null);
        } else {
          setSlotSelecionado(null);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [slotSelecionado, candidatoEditando, salvandoEdicao]);

  function handleMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const container = scrollRef.current;
    if (!container) return;
    isPointerDownRef.current = true;
    didDragRef.current = false;
    dragStartXRef.current = e.pageX;
    dragStartScrollLeftRef.current = container.scrollLeft;
  }

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!isPointerDownRef.current) return;
    const container = scrollRef.current;
    if (!container) return;
    const dx = e.pageX - dragStartXRef.current;
    if (Math.abs(dx) > 6) {
      if (!didDragRef.current) {
        didDragRef.current = true;
        setArrastando(true);
      }
      e.preventDefault();
      container.scrollLeft = dragStartScrollLeftRef.current - dx;
    }
  }

  function encerrarArraste() {
    isPointerDownRef.current = false;
    setArrastando(false);
    if (didDragRef.current) {
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 40);
    }
  }

  function rolarCarrossel(direcao: -1 | 1) {
    const container = scrollRef.current;
    if (!container) return;
    const passo = Math.max(240, Math.round(container.clientWidth * 0.65));
    container.scrollBy({ left: direcao * passo, behavior: 'smooth' });
  }

  function handleClickCard(slot: ProximoSlotPreview) {
    if (didDragRef.current) return;
    setCandidatoEditando(null);
    setFormEdicao(null);
    setSlotSelecionado(slot);
  }

  function iniciarEdicao(cand: Candidato, itemLote?: ProximoSlotPreview['itemLote']) {
    setCandidatoEditando(cand);
    setFormEdicao(criarFormDeCandidato(cand, itemLote));
    setListaEdicao(extrairTagListaExplicita(cand.observacoes) ?? 'auto');
  }

  function cancelarEdicao() {
    if (salvandoEdicao) return;
    setCandidatoEditando(null);
    setFormEdicao(null);
    setListaEdicao('auto');
  }

  function handleAlterarStatusEdicao(novoStatus: StatusCandidato) {
    setFormEdicao((prev) => {
      if (!prev) return prev;
      const next: AtualizacaoConvocacaoInput = { ...prev, status: novoStatus };
      if (novoStatus === 'habilitado' || novoStatus === 'reclassificado') {
        next.convocado = false;
        next.compareceu = false;
        next.naoCompareceu = false;
        next.documentacaoOk = false;
        next.tipoConvocacao = 'nao_convocado';
      } else if (novoStatus === 'convocado') {
        next.convocado = true;
        next.naoCompareceu = false;
        if (next.tipoConvocacao === 'nao_convocado') next.tipoConvocacao = 'efetiva';
      } else if (novoStatus === 'compareceu' || novoStatus === 'documentacao_pendente') {
        next.convocado = true;
        next.compareceu = true;
        next.naoCompareceu = false;
        if (next.tipoConvocacao === 'nao_convocado') next.tipoConvocacao = 'efetiva';
      } else if (novoStatus === 'apto_posse' || novoStatus === 'empossado') {
        next.convocado = true;
        next.compareceu = true;
        next.naoCompareceu = false;
        next.documentacaoOk = true;
        if (next.tipoConvocacao === 'nao_convocado') next.tipoConvocacao = 'efetiva';
      } else if (
        novoStatus === 'nao_compareceu' ||
        novoStatus === 'desistente' ||
        novoStatus === 'eliminado'
      ) {
        next.convocado = true;
        next.compareceu = novoStatus === 'desistente' ? Boolean(prev.compareceu) : false;
        next.documentacaoOk = false;
        next.naoCompareceu = novoStatus === 'nao_compareceu';
        if (next.tipoConvocacao === 'nao_convocado') next.tipoConvocacao = 'efetiva';
      }
      return next;
    });
  }

  function handleTogglePresencaEdicao(
    campo: 'naoCompareceu' | 'compareceu' | 'documentacaoOk',
    valor: boolean
  ) {
    setFormEdicao((prev) => {
      if (!prev) return prev;
      const next = { ...prev, [campo]: valor };
      if (campo === 'naoCompareceu' && valor) {
        next.compareceu = false;
        next.documentacaoOk = false;
        next.convocado = true;
        if (next.status !== 'desistente' && next.status !== 'eliminado') {
          next.status = 'nao_compareceu';
        }
      } else if ((campo === 'compareceu' || campo === 'documentacaoOk') && valor) {
        next.naoCompareceu = false;
        next.convocado = true;
        if (next.status === 'nao_compareceu' || next.status === 'habilitado') {
          next.status = 'compareceu';
        }
      }
      return next;
    });
  }

  async function handleSubmitEdicao(e: React.FormEvent) {
    e.preventDefault();
    if (!candidatoEditando || !formEdicao || !onSalvarEdicaoCandidato) return;
    setSalvandoEdicao(true);
    try {
      const dadosComLista: AtualizacaoConvocacaoInput = {
        ...formEdicao,
        observacoes: aplicarTagListaObservacoes(formEdicao.observacoes, listaEdicao),
      };
      await onSalvarEdicaoCandidato(candidatoEditando, dadosComLista);
      const atualizado: Candidato = {
        ...candidatoEditando,
        ...dadosComLista,
        nome: dadosComLista.nome?.trim() || candidatoEditando.nome,
        editalCodigo: dadosComLista.editalCodigo?.trim() || candidatoEditando.editalCodigo,
        cargoNome: dadosComLista.cargoNome?.trim() || candidatoEditando.cargoNome,
        inscricao: dadosComLista.inscricao?.trim() ?? candidatoEditando.inscricao,
        posicaoAmpla:
          dadosComLista.posicaoAmpla && dadosComLista.posicaoAmpla > 0
            ? dadosComLista.posicaoAmpla
            : undefined,
        posicaoCotaRacial:
          dadosComLista.posicaoCotaRacial && dadosComLista.posicaoCotaRacial > 0
            ? dadosComLista.posicaoCotaRacial
            : undefined,
        posicaoPcd:
          dadosComLista.posicaoPcd && dadosComLista.posicaoPcd > 0
            ? dadosComLista.posicaoPcd
            : undefined,
        notaFinal:
          typeof dadosComLista.notaFinal === 'number' && dadosComLista.notaFinal >= 0
            ? dadosComLista.notaFinal
            : undefined,
      };
      setSlotSelecionado((prev) => {
        if (!prev) return prev;
        const atualizouPrincipal =
          prev.candidato &&
          (prev.candidato.id === atualizado.id || prev.candidato.cpf === atualizado.cpf);
        return {
          ...prev,
          candidato: atualizouPrincipal ? atualizado : prev.candidato,
          tentativasAnteriores: prev.tentativasAnteriores.map((ant) =>
            ant.id === atualizado.id || ant.cpf === atualizado.cpf ? atualizado : ant
          ),
        };
      });
      setCandidatoEditando(null);
      setFormEdicao(null);
      setListaEdicao('auto');
    } catch {
      // erro já notificado pelo handler pai; mantém o formulário aberto para correção
    } finally {
      setSalvandoEdicao(false);
    }
  }

  const slotModal = slotSelecionado;
  const candModal = slotModal?.candidato ?? null;
  const emModoEdicao = Boolean(candidatoEditando && formEdicao);
  const podeEditar = Boolean(onSalvarEdicaoCandidato && candModal?.id);

  const jaConvocadoOuHistorico = Boolean(
    slotModal &&
      candModal &&
      (slotModal.origem === 'ocupada_banco' ||
        slotModal.origem === 'no_lote' ||
        slotModal.origem === 'desistente_sem_reposicao' ||
        candModal.convocado ||
        candModal.naoCompareceu ||
        candModal.status !== 'habilitado')
  );

  const podeAdicionarDoModal = Boolean(
    !emModoEdicao &&
      slotModal &&
      candModal &&
      candModal.id &&
      !idsNoLote.has(candModal.id) &&
      onAdicionarAoLote &&
      (slotModal.origem === 'proxima_vaga' || slotModal.origem === 'prevista') &&
      !candModal.convocado &&
      (candModal.status === 'habilitado' || candModal.status === 'reclassificado')
  );

  return (
    <div className="pt-4 border-t border-slate-200 space-y-2.5">
      {/* Cabeçalho do Carrossel de Vagas Abertas */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-700">
            Mapa de ocupação das vagas abertas ({regraTexto})
          </p>
          <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
            <GripHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Arraste com o mouse para navegar da 1ª à {slots[slots.length - 1]?.vagaNumero ?? 12}ª
              vaga · Clique em qualquer caixa para ver ou editar a convocação
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => centralizarVagaAtual('smooth')}
            className="min-h-[38px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs sm:text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg sm:rounded-md transition-colors whitespace-nowrap tabular-nums"
          >
            Ir para {proximaVagaNumero}ª vaga
          </button>
          <button
            type="button"
            onClick={() => rolarCarrossel(-1)}
            aria-label="Rolar vagas para a esquerda"
            className="min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg sm:rounded-md transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => rolarCarrossel(1)}
            aria-label="Rolar vagas para a direita"
            className="min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg sm:rounded-md transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Trilha arrastável do carrossel (suporte nativo a toque no celular e arraste no mouse) */}
      <div
        ref={scrollRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={encerrarArraste}
        onMouseLeave={encerrarArraste}
        className={`flex gap-2.5 overflow-x-auto pb-2 pt-0.5 select-none tabular-nums snap-x snap-proximity sm:snap-none touch-pan-x ${
          arrastando ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {slots.map((slot) => {
          const statusInfo = obterStatusCard(slot);
          const temAusentes = slot.tentativasAnteriores.length > 0;
          const primeiroAusente = slot.tentativasAnteriores[0];

          let cardClass = 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300';
          if (statusInfo.tom === 'atual') {
            cardClass = 'bg-blue-900 border-blue-900 text-white hover:bg-blue-800 shadow-sm';
          } else if (statusInfo.tom === 'empossado') {
            cardClass =
              'bg-emerald-50/70 border-emerald-200 text-slate-900 hover:border-emerald-400';
          } else if (statusInfo.tom === 'convocado') {
            cardClass = 'bg-blue-50/50 border-blue-200 text-slate-900 hover:border-blue-400';
          } else if (statusInfo.tom === 'lote') {
            cardClass =
              'bg-indigo-50/60 border-indigo-300 border-dashed text-slate-900 hover:border-indigo-500';
          } else if (statusInfo.tom === 'ausente') {
            cardClass = 'bg-rose-50/80 border-rose-300 text-rose-950 hover:border-rose-400';
          } else if (slot.listaEfetiva === 'cota_racial') {
            cardClass = 'bg-amber-50/50 border-amber-200 text-amber-950 hover:border-amber-300';
          } else if (slot.listaEfetiva === 'pcd') {
            cardClass =
              'bg-emerald-50/40 border-emerald-200/80 text-emerald-950 hover:border-emerald-300';
          }

          const statusTextColor =
            statusInfo.tom === 'atual'
              ? 'text-blue-100'
              : statusInfo.tom === 'empossado'
                ? 'text-emerald-700'
                : statusInfo.tom === 'convocado'
                  ? 'text-blue-800'
                  : statusInfo.tom === 'lote'
                    ? 'text-indigo-700'
                    : statusInfo.tom === 'ausente'
                      ? 'text-rose-700'
                      : 'text-slate-500';

          return (
            <button
              key={slot.vagaNumero}
              ref={slot.atual ? activeCardRef : undefined}
              type="button"
              onClick={() => handleClickCard(slot)}
              className={`w-[208px] sm:w-[212px] shrink-0 snap-start rounded-xl sm:rounded-lg border p-3 text-left flex flex-col justify-between gap-2 transition-colors ${cardClass}`}
            >
              {/* Cabeçalho do card: número da vaga + lista + status */}
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-mono font-bold">
                  {slot.vagaNumero}ª · {SIGLA_LISTA_CONVOCACAO[slot.listaEfetiva]}
                </span>
                <span className={`text-[11px] font-semibold truncate ${statusTextColor}`}>
                  {statusInfo.label}
                </span>
              </div>

              {/* Nome e posição no concurso */}
              <div className="min-h-[46px] space-y-0.5">
                {slot.candidato ? (
                  <>
                    <p
                      className={`text-xs font-semibold leading-snug line-clamp-2 ${
                        statusInfo.tom === 'atual' ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {slot.candidato.nome}
                    </p>
                    <p
                      className={`text-[11px] font-mono ${
                        statusInfo.tom === 'atual' ? 'text-blue-100' : 'text-slate-600'
                      }`}
                    >
                      {formatarPosicaoLista(slot)}
                    </p>
                  </>
                ) : (
                  <p
                    className={`text-xs italic ${
                      statusInfo.tom === 'atual' ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    Sem candidato disponível na lista
                  </p>
                )}
              </div>

              {/* Rodapé: alerta de desistência/ausência anterior OU resumo do evento */}
              <div
                className={`pt-1.5 border-t text-[11px] leading-tight space-y-1 ${
                  statusInfo.tom === 'atual' ? 'border-blue-800/80' : 'border-slate-200/80'
                }`}
              >
                {temAusentes && (
                  <p
                    className={`font-medium flex items-center gap-1 truncate ${
                      statusInfo.tom === 'atual' ? 'text-amber-200' : 'text-rose-700'
                    }`}
                  >
                    <UserX className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {slot.tentativasAnteriores.length === 1
                        ? `Aus./des.: ${primeiroNome(primeiroAusente.nome)}`
                        : `${slot.tentativasAnteriores.length} aus./des. anteriores`}
                    </span>
                  </p>
                )}

                {statusInfo.tom === 'ausente' ? (
                  <p className="text-rose-700 font-medium truncate">
                    Não ocupada · Clique p/ editar
                  </p>
                ) : slot.origem === 'no_lote' && slot.itemLote ? (
                  <p className="text-indigo-800 truncate">{slot.itemLote.situacaoTexto}</p>
                ) : slot.candidato?.eventoComparecimento ? (
                  <p
                    className={`truncate ${
                      statusInfo.tom === 'atual' ? 'text-blue-100' : 'text-slate-600'
                    }`}
                  >
                    {slot.candidato.eventoComparecimento}
                  </p>
                ) : slot.candidato?.secretariaDestino ? (
                  <p className="text-emerald-800 truncate">{slot.candidato.secretariaDestino}</p>
                ) : (
                  <p
                    className={`truncate ${
                      statusInfo.tom === 'atual' ? 'text-blue-200' : 'text-slate-500'
                    }`}
                  >
                    {slot.houveReversao
                      ? `Revertida de ${SIGLA_LISTA_CONVOCACAO[slot.lista]}`
                      : slot.atual
                        ? 'Clique p/ ver ou convocar'
                        : 'Clique p/ detalhes ou editar'}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Modal de Detalhes & Edição Rápida da Vaga / Convocação (Bottom Sheet no celular) */}
      {slotModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={fecharModal}
        >
          <div
            className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl shadow-2xl max-w-2xl w-full max-h-[92vh] sm:max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Alça visual no celular */}
            <div className="sm:hidden pt-2.5 pb-1 bg-slate-50 flex justify-center">
              <span className="w-10 h-1 bg-slate-300 rounded-full" aria-hidden="true" />
            </div>

            {/* Cabeçalho do Modal */}
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-mono font-semibold text-blue-900">
                  {slotModal.vagaNumero}ª Vaga · {LABEL_LISTA_CONVOCACAO[slotModal.listaEfetiva]}
                  {slotModal.ehReposicao ? ' (Reposição de vaga reservada)' : ''}
                  {slotModal.houveReversao
                    ? ` (Revertida da lista ${LABEL_LISTA_CONVOCACAO[slotModal.lista]})`
                    : ''}
                </p>
                <h3 className="text-base font-bold text-slate-900 mt-0.5 truncate">
                  {emModoEdicao && candidatoEditando
                    ? `Editando: ${candidatoEditando.nome}`
                    : candModal
                      ? candModal.nome
                      : 'Vaga sem candidato disponível'}
                </h3>
              </div>
              <button
                type="button"
                disabled={salvandoEdicao}
                onClick={fecharModal}
                aria-label="Fechar detalhes da vaga"
                className="min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 rounded-lg shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Corpo Rolável */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-5 text-sm">
              {emModoEdicao && candidatoEditando && formEdicao ? (
                <form
                  id="form-edicao-vaga-card"
                  onSubmit={(e) => void handleSubmitEdicao(e)}
                  className="space-y-4"
                >
                  {/* Bloco 1: Dados cadastrais e classificação (acerto de erros de importação) */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                        <Edit3 className="w-4 h-4 text-blue-900" />
                        Dados cadastrais e classificação no concurso
                      </p>
                      <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                        CPF {candidatoEditando.cpfMascarado}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="sm:col-span-2">
                        <label className="block font-medium text-slate-700 mb-1">
                          Nome completo *
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={180}
                          value={formEdicao.nome ?? ''}
                          onChange={(e) => setFormEdicao({ ...formEdicao, nome: e.target.value })}
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Edital / Concurso *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={160}
                          value={formEdicao.editalCodigo ?? ''}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, editalCodigo: e.target.value })
                          }
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Cargo *</label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={180}
                          value={formEdicao.cargoNome ?? ''}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, cargoNome: e.target.value })
                          }
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Data de Nascimento
                        </label>
                        <input
                          type="date"
                          value={formEdicao.dataNascimento ?? ''}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, dataNascimento: e.target.value })
                          }
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Inscrição</label>
                        <input
                          type="text"
                          maxLength={40}
                          value={formEdicao.inscricao ?? ''}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, inscricao: e.target.value })
                          }
                          placeholder="Número de inscrição"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium text-slate-700 mb-1">Nota final</label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          max={10000}
                          value={formEdicao.notaFinal ?? ''}
                          onChange={(e) =>
                            setFormEdicao({
                              ...formEdicao,
                              notaFinal: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          placeholder="Ex: 78.50"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 text-xs pt-1">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Pos. Ampla (A.C.)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={1000000}
                          value={formEdicao.posicaoAmpla ?? ''}
                          onChange={(e) =>
                            setFormEdicao({
                              ...formEdicao,
                              posicaoAmpla: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          placeholder="—"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Pos. Cota Racial
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={1000000}
                          value={formEdicao.posicaoCotaRacial ?? ''}
                          onChange={(e) =>
                            setFormEdicao({
                              ...formEdicao,
                              posicaoCotaRacial:
                                e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          placeholder="—"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Pos. PcD</label>
                        <input
                          type="number"
                          min={0}
                          max={1000000}
                          value={formEdicao.posicaoPcd ?? ''}
                          onChange={(e) =>
                            setFormEdicao({
                              ...formEdicao,
                              posicaoPcd: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          placeholder="—"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bloco 2: Informações e status da convocação */}
                  <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-blue-950 inline-flex items-center gap-1.5">
                        <CalendarClock className="w-4 h-4 text-blue-900" />
                        Informações e status da convocação
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Status da convocação *
                        </label>
                        <select
                          value={formEdicao.status}
                          onChange={(e) =>
                            handleAlterarStatusEdicao(e.target.value as StatusCandidato)
                          }
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        >
                          {(Object.keys(STATUS_DETALHE_LABEL) as StatusCandidato[]).map((st) => (
                            <option key={st} value={st}>
                              {STATUS_DETALHE_LABEL[st]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Tipo de convocação
                        </label>
                        <select
                          value={formEdicao.tipoConvocacao}
                          onChange={(e) =>
                            setFormEdicao({
                              ...formEdicao,
                              tipoConvocacao: e.target.value as TipoConvocacao,
                            })
                          }
                          className="w-full min-h-[42px] sm:min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        >
                          <option value="efetiva">Efetiva (Concurso Público)</option>
                          <option value="temporaria">Temporária (PSS / Contrato)</option>
                          <option value="nao_convocado">Não convocado</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium text-slate-700 mb-1">
                          Lista da vaga ocupada (Ampla / Cota / PcD)
                        </label>
                        <select
                          value={listaEdicao}
                          onChange={(e) =>
                            setListaEdicao(e.target.value as ListaConvocacao | 'auto')
                          }
                          className="w-full min-h-[42px] sm:min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        >
                          <option value="auto">
                            Automática (definir pela classificação e regra de alternância)
                          </option>
                          <option value="ampla">
                            Ampla Concorrência (A.C.)
                            {candidatoEditando.posicaoAmpla
                              ? ` — ${candidatoEditando.posicaoAmpla}º`
                              : ''}
                          </option>
                          <option value="cota_racial">
                            Cota Racial (20%)
                            {candidatoEditando.posicaoCotaRacial
                              ? ` — ${candidatoEditando.posicaoCotaRacial}º`
                              : ''}
                          </option>
                          <option value="pcd">
                            Pessoa com Deficiência (PcD)
                            {candidatoEditando.posicaoPcd
                              ? ` — ${candidatoEditando.posicaoPcd}º`
                              : ''}
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Evento / Data e hora de comparecimento
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={formEdicao.eventoComparecimento}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, eventoComparecimento: e.target.value })
                          }
                          placeholder="Ex: 18/03/2026 às 09:20"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Numeração da convocação
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={formEdicao.numeracaoConvocacao}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, numeracaoConvocacao: e.target.value })
                          }
                          placeholder="Ex: 12/2026"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Secretaria de destino
                        </label>
                        <input
                          type="text"
                          maxLength={160}
                          value={formEdicao.secretariaDestino}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, secretariaDestino: e.target.value })
                          }
                          placeholder="Ex: Secretaria Municipal de Educação"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Processo SEI (NUP)
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={formEdicao.seiNup}
                          onChange={(e) => setFormEdicao({ ...formEdicao, seiNup: e.target.value })}
                          placeholder="Ex: SEI-010001/000123/2026"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Processo de solicitação
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={formEdicao.processoSolicitacao}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, processoSolicitacao: e.target.value })
                          }
                          placeholder="Protocolo / processo da secretaria"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Telefone</label>
                        <input
                          type="text"
                          maxLength={40}
                          value={formEdicao.telefone}
                          onChange={(e) =>
                            setFormEdicao({ ...formEdicao, telefone: e.target.value })
                          }
                          placeholder="(24) 99999-0000"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium text-slate-700 mb-1">E-mail</label>
                        <input
                          type="email"
                          maxLength={180}
                          value={formEdicao.email}
                          onChange={(e) => setFormEdicao({ ...formEdicao, email: e.target.value })}
                          placeholder="email@exemplo.com"
                          className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                        />
                      </div>
                    </div>

                    {/* Checkboxes de Presença / Etapas */}
                    <div className="pt-2 border-t border-blue-200/70">
                      <p className="text-[11px] font-semibold text-slate-600 mb-2">
                        Etapas de comparecimento e admissão
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-800">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formEdicao.convocado}
                            onChange={(e) =>
                              setFormEdicao({ ...formEdicao, convocado: e.target.checked })
                            }
                            className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                          />
                          <span>Convocado</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formEdicao.compareceu}
                            onChange={(e) =>
                              handleTogglePresencaEdicao('compareceu', e.target.checked)
                            }
                            className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                          />
                          <span>Compareceu</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formEdicao.naoCompareceu}
                            onChange={(e) =>
                              handleTogglePresencaEdicao('naoCompareceu', e.target.checked)
                            }
                            className="rounded border-slate-300 text-rose-700 focus:ring-rose-700"
                          />
                          <span className="text-rose-800 font-medium">Não compareceu</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formEdicao.documentacaoOk}
                            onChange={(e) =>
                              handleTogglePresencaEdicao('documentacaoOk', e.target.checked)
                            }
                            className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                          />
                          <span>Documentação OK</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formEdicao.exameMedicoOk}
                            onChange={(e) =>
                              setFormEdicao({ ...formEdicao, exameMedicoOk: e.target.checked })
                            }
                            className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                          />
                          <span>Exame médico OK</span>
                        </label>
                      </div>
                    </div>

                    {/* Observações */}
                    <div className="text-xs">
                      <label className="block font-medium text-slate-700 mb-1">
                        Observações / Histórico da convocação
                      </label>
                      <textarea
                        rows={3}
                        maxLength={2000}
                        value={formEdicao.observacoes}
                        onChange={(e) =>
                          setFormEdicao({ ...formEdicao, observacoes: e.target.value })
                        }
                        placeholder="Anotações de AR dos Correios, contato telefônico, justificativa de desistência, prazo..."
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 leading-relaxed"
                      />
                    </div>
                  </div>
                </form>
              ) : candModal ? (
                <>
                  {/* Identificação e Classificação nas 3 Listas */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                    <CandidatePhotoAvatar
                      candidato={candModal}
                      size="lg"
                      autoLoad
                      onOpenViewer={onAbrirFoto ? () => onAbrirFoto(candModal) : undefined}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-semibold text-slate-500 break-words">
                            {candModal.cargoNome} · {candModal.editalCodigo}
                          </p>
                          <p className="text-xs font-mono text-slate-600 tabular-nums">
                            CPF {candModal.cpfMascarado}
                            {candModal.inscricao ? ` · Inscrição ${candModal.inscricao}` : ''}
                            {candModal.notaFinal ? ` · Nota ${candModal.notaFinal}` : ''}
                          </p>
                        </div>
                        {podeEditar && (
                          <button
                            type="button"
                            onClick={() => iniciarEdicao(candModal, slotModal.itemLote)}
                            className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Editar cadastro</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 tabular-nums">
                        <div className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                          <p className="text-[11px] text-slate-500">Ampla (A.C.)</p>
                          <p className="text-xs font-bold font-mono text-slate-900">
                            {candModal.posicaoAmpla ? `${candModal.posicaoAmpla}º` : '—'}
                          </p>
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                          <p className="text-[11px] text-slate-500">Cota Racial</p>
                          <p className="text-xs font-bold font-mono text-slate-900">
                            {candModal.posicaoCotaRacial ? `${candModal.posicaoCotaRacial}º` : '—'}
                          </p>
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                          <p className="text-[11px] text-slate-500">PcD</p>
                          <p className="text-xs font-bold font-mono text-slate-900">
                            {candModal.posicaoPcd ? `${candModal.posicaoPcd}º` : '—'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dados da Convocação (quando já convocado, no lote ou ausente/desistente) */}
                  {jaConvocadoOuHistorico ? (
                    <div
                      className={`rounded-xl border p-4 space-y-3 ${
                        slotModal.origem === 'desistente_sem_reposicao' ||
                        candModal.naoCompareceu ||
                        candModal.status === 'nao_compareceu' ||
                        candModal.status === 'desistente' ||
                        candModal.status === 'eliminado'
                          ? 'bg-rose-50/60 border-rose-200'
                          : candModal.status === 'empossado'
                            ? 'bg-emerald-50/60 border-emerald-200'
                            : 'bg-blue-50/40 border-blue-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                          {candModal.status === 'empossado' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          ) : slotModal.origem === 'desistente_sem_reposicao' ||
                            candModal.naoCompareceu ||
                            candModal.status === 'desistente' ||
                            candModal.status === 'nao_compareceu' ? (
                            <UserX className="w-4 h-4 text-rose-700" />
                          ) : (
                            <CalendarClock className="w-4 h-4 text-blue-900" />
                          )}
                          <span>
                            {slotModal.origem === 'no_lote'
                              ? 'Convocação preparada no lote atual (aguardando efetivação)'
                              : 'Informações da Convocação'}
                          </span>
                        </p>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-800">
                            {slotModal.origem === 'no_lote'
                              ? 'No lote atual'
                              : STATUS_DETALHE_LABEL[candModal.status] || candModal.status}
                          </span>
                          {podeEditar && (
                            <button
                              type="button"
                              onClick={() => iniciarEdicao(candModal, slotModal.itemLote)}
                              className="px-2.5 py-1 text-xs font-semibold text-blue-900 bg-white hover:bg-blue-50 border border-blue-200 rounded-md inline-flex items-center gap-1 transition-colors"
                            >
                              <Edit3 className="w-3 h-3" />
                              Editar
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="text-slate-500">Evento / Comparecimento</p>
                          <p className="font-semibold text-slate-900 mt-0.5">
                            {slotModal.itemLote?.situacaoTexto ||
                              candModal.eventoComparecimento ||
                              'Não registrado'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Tipo / Numeração</p>
                          <p className="font-semibold text-slate-900 mt-0.5">
                            {formatarTipoConvocacao(
                              slotModal.itemLote?.tipoConvocacao ?? candModal.tipoConvocacao
                            )}
                            {candModal.numeracaoConvocacao
                              ? ` · Nº ${candModal.numeracaoConvocacao}`
                              : ''}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 inline-flex items-center gap-1">
                            <Building2 className="w-3.5 h-3.5" />
                            Secretaria de destino
                          </p>
                          <p className="font-semibold text-slate-900 mt-0.5">
                            {slotModal.itemLote?.secretariaDestino ||
                              candModal.secretariaDestino ||
                              'Não informada'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 inline-flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5" />
                            Processo / SEI
                          </p>
                          <p className="font-semibold font-mono text-slate-900 mt-0.5 tabular-nums">
                            {slotModal.itemLote?.seiNup ||
                              candModal.seiNup ||
                              candModal.processoSolicitacao ||
                              'Não informado'}
                          </p>
                        </div>
                        {candModal.processoSolicitacao &&
                          candModal.processoSolicitacao !== candModal.seiNup && (
                            <div>
                              <p className="text-slate-500">Processo de solicitação</p>
                              <p className="font-semibold font-mono text-slate-900 mt-0.5 tabular-nums">
                                {candModal.processoSolicitacao}
                              </p>
                            </div>
                          )}
                      </div>

                      {/* Etapas cumpridas */}
                      <div className="pt-2 border-t border-slate-200/70 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
                        <span>
                          Compareceu: <strong>{candModal.compareceu ? 'Sim' : 'Não'}</strong>
                        </span>
                        <span>
                          Não compareceu:{' '}
                          <strong className={candModal.naoCompareceu ? 'text-rose-700' : ''}>
                            {candModal.naoCompareceu ? 'Sim' : 'Não'}
                          </strong>
                        </span>
                        <span>
                          Documentação:{' '}
                          <strong>{candModal.documentacaoOk ? 'OK' : 'Pendente'}</strong>
                        </span>
                        <span>
                          Exame médico:{' '}
                          <strong>{candModal.exameMedicoOk ? 'OK' : 'Pendente'}</strong>
                        </span>
                      </div>

                      {candModal.observacoes && (
                        <div className="pt-2 border-t border-slate-200/70 text-xs text-slate-700">
                          <p className="text-slate-500 mb-0.5">Observações / Histórico</p>
                          <p className="whitespace-pre-line leading-relaxed">
                            {candModal.observacoes}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-700">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          <Info className="w-4 h-4 text-blue-900" />
                          {slotModal.atual
                            ? `Próximo candidato recomendado para a ${slotModal.vagaNumero}ª vaga`
                            : `Candidato previsto na fila para a ${slotModal.vagaNumero}ª vaga`}
                        </p>
                        {podeEditar && (
                          <button
                            type="button"
                            onClick={() => iniciarEdicao(candModal, slotModal.itemLote)}
                            className="px-2.5 py-1 text-xs font-semibold text-blue-900 bg-white hover:bg-blue-50 border border-slate-300 rounded-md inline-flex items-center gap-1 transition-colors"
                          >
                            <Edit3 className="w-3 h-3" />
                            Editar dados / status
                          </button>
                        )}
                      </div>
                      <p className="leading-relaxed">
                        Este candidato ainda não foi convocado. Ele ocupa o{' '}
                        <strong>{formatarPosicaoLista(slotModal)}</strong> e será chamado conforme a
                        ordem legal de alternância configurada para este edital.
                      </p>
                    </div>
                  )}

                  {/* Contato do Candidato */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-white border border-slate-200 rounded-lg p-3">
                    <div className="flex items-center gap-2 text-slate-700">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="tabular-nums">
                        {candModal.telefone || 'Telefone não informado'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-700 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{candModal.email || 'E-mail não informado'}</span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <p>
                    Não há candidato disponível ou já convocado para preencher a{' '}
                    <strong>{slotModal.vagaNumero}ª vaga</strong> na lista{' '}
                    <strong>{LABEL_LISTA_CONVOCACAO[slotModal.lista]}</strong>.
                  </p>
                </div>
              )}

              {/* Histórico de Não Comparecimento / Desistência nesta Vaga */}
              {!emModoEdicao && slotModal.tentativasAnteriores.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 space-y-2.5">
                  <p className="text-xs font-bold text-rose-900 inline-flex items-center gap-1.5">
                    <UserX className="w-4 h-4 text-rose-700" />
                    Histórico de não comparecimento / desistência nesta vaga (
                    {slotModal.tentativasAnteriores.length})
                  </p>
                  <div className="divide-y divide-rose-200/70">
                    {slotModal.tentativasAnteriores.map((ant) => {
                      const posAnt =
                        slotModal.listaEfetiva === 'cota_racial'
                          ? ant.posicaoCotaRacial ?? ant.posicaoAmpla
                          : slotModal.listaEfetiva === 'pcd'
                            ? ant.posicaoPcd ?? ant.posicaoAmpla
                            : ant.posicaoAmpla;
                      return (
                        <div
                          key={ant.id || ant.cpf}
                          className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">
                              {ant.nome}{' '}
                              {posAnt ? (
                                <span className="font-mono text-slate-600 font-normal">
                                  ({posAnt}º {SIGLA_LISTA_CONVOCACAO[slotModal.listaEfetiva]})
                                </span>
                              ) : null}
                            </p>
                            <p className="text-slate-600">
                              {ant.eventoComparecimento || 'Evento não registrado'}
                              {ant.seiNup ? ` · SEI ${ant.seiNup}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-semibold text-rose-700">
                              {STATUS_DETALHE_LABEL[ant.status] || 'Não compareceu / Desistente'}
                            </span>
                            {onSalvarEdicaoCandidato && ant.id && (
                              <button
                                type="button"
                                onClick={() => iniciarEdicao(ant)}
                                className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" />
                                Editar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé do Modal */}
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              {emModoEdicao ? (
                <>
                  <button
                    type="button"
                    disabled={salvandoEdicao}
                    onClick={cancelarEdicao}
                    className="min-h-[38px] px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    form="form-edicao-vaga-card"
                    disabled={salvandoEdicao}
                    className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                  >
                    {salvandoEdicao ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    {salvandoEdicao ? 'Salvando...' : 'Salvar alterações'}
                  </button>
                </>
              ) : (
                <>
                  {podeEditar && candModal && (
                    <button
                      type="button"
                      onClick={() => iniciarEdicao(candModal, slotModal.itemLote)}
                      className="min-h-[38px] px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar convocação
                    </button>
                  )}
                  {podeAdicionarDoModal && candModal && onAdicionarAoLote && (
                    <button
                      type="button"
                      onClick={() => {
                        onAdicionarAoLote(candModal, slotModal.listaEfetiva);
                        fecharModal();
                      }}
                      className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Adicionar ao lote atual
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={fecharModal}
                    className="min-h-[38px] px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    Fechar
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
