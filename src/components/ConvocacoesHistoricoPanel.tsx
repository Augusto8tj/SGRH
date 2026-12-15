import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  History,
  Loader2,
  MailCheck,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type {
  Candidato,
  CargoVaga,
  ItemSolicitacao,
  StatusCandidato,
  StatusSolicitacao,
  TipoProvimento,
} from '../types/database.ts';
import { formatarDataBR, hojeISO } from '../services/domainRules.ts';
import {
  atualizarSolicitacaoCabecalho,
  excluirSolicitacaoComItens,
  salvarSolicitacaoComItens,
} from '../services/rhRepository.ts';
import {
  calcularPrazo10DiasCandidato,
  extrairDadosAR,
  extrairProvasNotificacao,
  inferirListaOrigemCandidato,
  LABEL_CANAL_PROVA,
  LABEL_STATUS_AR,
  registrarProvaNotificacaoCandidato,
  registrarRetornoConvocacao,
  salvarControleARCandidato,
  SIGLA_LISTA_CONVOCACAO,
  type CanalNotificacaoProva,
  type RegistroARCorreios,
  type SolicitacaoComItens,
  type StatusARCorreios,
} from '../services/convocacaoEngine.ts';
import {
  AutocompleteCombobox,
  type AutocompleteOption,
} from './AutocompleteCombobox.tsx';
import {
  normalizarTextoEstagio,
  SECRETARIAS_CANONICAS_PMRC,
} from '../services/estagiosNormalizer.ts';

const STATUS_CAND_LABELS: Record<StatusCandidato, string> = {
  habilitado: 'Aguardando',
  convocado: 'Convocado (aguardando retorno)',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Doc. pendente',
  apto_posse: 'Apto posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassificado',
  eliminado: 'Eliminado',
};

const STATUS_SOL_LABELS: Record<StatusSolicitacao, string> = {
  aberta: 'Aberta',
  em_analise: 'Em análise',
  aprovada: 'Aprovada',
  parcialmente_atendida: 'Parcialmente atendida',
  atendida: 'Atendida',
  arquivada: 'Arquivada',
};

// =============================================================================
// ABA 2: HISTÓRICO DE CONVOCADOS & REGISTRO DE RETORNO / REPOSIÇÃO
// =============================================================================

interface HistoricoRetornoPanelProps {
  candidatos: Candidato[];
  solicitacoes: SolicitacaoComItens[];
  onReload: () => Promise<void>;
  onConvocarSubstituto: (params: {
    editalCodigo: string;
    cargoNome: string;
    solicitacaoId?: string;
    itemSolicitacaoId?: string;
  }) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

export function HistoricoRetornoPanel({
  candidatos,
  solicitacoes,
  onReload,
  onConvocarSubstituto,
  onNotify,
}: HistoricoRetornoPanelProps) {
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'pendentes' | 'ausentes_desistentes' | 'em_posse'>('todos');
  const [filtroSecretaria, setFiltroSecretaria] = useState('');
  const [filtroAR, setFiltroAR] = useState<'todos' | StatusARCorreios>('todos');
  const [salvandoId, setSalvandoId] = useState<string | null>(null);
  const [obsNota, setObsNota] = useState<Record<string, string>>({});

  // Controle inline de AR dos Correios & Trilha Probatória de Notificação
  const [arAbertoId, setArAbertoId] = useState<string | null>(null);
  const [arForm, setArForm] = useState<RegistroARCorreios>({
    codigoObjeto: '',
    status: 'postado',
    dataPostagemIso: hojeISO(),
    dataEventoIso: '',
    observacao: '',
  });
  const [salvandoAR, setSalvandoAR] = useState(false);
  const [provaDetalhe, setProvaDetalhe] = useState('');

  const convocadosHistorico = useMemo(() => {
    return candidatos
      .filter((c) => c.convocado || c.status !== 'habilitado')
      .sort((a, b) => {
        const score = (s: StatusCandidato) =>
          s === 'convocado' ? 0 : s === 'compareceu' || s === 'documentacao_pendente' ? 1 : 2;
        return score(a.status) - score(b.status) || a.nome.localeCompare(b.nome);
      });
  }, [candidatos]);

  const secretariasUnicas = useMemo(() => {
    const set = new Set<string>();
    for (const c of convocadosHistorico) {
      if (c.secretariaDestino?.trim()) set.add(c.secretariaDestino.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [convocadosHistorico]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return convocadosHistorico.filter((c) => {
      if (filtroSecretaria && (c.secretariaDestino || '').trim() !== filtroSecretaria) {
        return false;
      }
      if (filtroStatus === 'pendentes' && c.status !== 'convocado' && c.status !== 'documentacao_pendente') {
        return false;
      }
      if (
        filtroStatus === 'ausentes_desistentes' &&
        c.status !== 'nao_compareceu' &&
        c.status !== 'desistente' &&
        c.status !== 'eliminado'
      ) {
        return false;
      }
      if (
        filtroStatus === 'em_posse' &&
        c.status !== 'compareceu' &&
        c.status !== 'apto_posse' &&
        c.status !== 'empossado'
      ) {
        return false;
      }
      if (filtroAR !== 'todos') {
        const ar = extrairDadosAR(c.observacoes);
        const stAr: StatusARCorreios = ar?.status ?? 'pendente';
        if (stAr !== filtroAR) return false;
      }
      if (!termo) return true;
      return (
        c.nome.toLowerCase().includes(termo) ||
        c.cargoNome.toLowerCase().includes(termo) ||
        (c.seiNup || '').toLowerCase().includes(termo) ||
        (c.processoSolicitacao || '').toLowerCase().includes(termo) ||
        (c.eventoComparecimento || '').toLowerCase().includes(termo) ||
        (c.observacoes || '').toLowerCase().includes(termo)
      );
    });
  }, [convocadosHistorico, busca, filtroStatus, filtroSecretaria, filtroAR]);

  const contadores = useMemo(() => {
    let aguardandoRetorno = 0;
    let compareceram = 0;
    let ausentesDesistentes = 0;
    let empossados = 0;
    for (const c of convocadosHistorico) {
      if (c.status === 'convocado' || c.status === 'documentacao_pendente') aguardandoRetorno++;
      else if (c.status === 'compareceu' || c.status === 'apto_posse') compareceram++;
      else if (c.status === 'nao_compareceu' || c.status === 'desistente' || c.status === 'eliminado') {
        ausentesDesistentes++;
      } else if (c.status === 'empossado') empossados++;
    }
    return { aguardandoRetorno, compareceram, ausentesDesistentes, empossados };
  }, [convocadosHistorico]);

  function localizarProcessoVinculado(
    cand: Candidato
  ): { solicitacao: SolicitacaoComItens; item: ItemSolicitacao } | undefined {
    const procRef = (cand.seiNup || cand.processoSolicitacao || '').trim().toLowerCase();
    const secRef = (cand.secretariaDestino || '').trim().toLowerCase();
    const cargoRef = cand.cargoNome.trim().toLowerCase();

    for (const sol of solicitacoes) {
      const matchProc =
        procRef &&
        ((sol.seiNup || '').trim().toLowerCase() === procRef ||
          sol.protocolo.trim().toLowerCase() === procRef);
      const matchSec = secRef && sol.secretaria.trim().toLowerCase() === secRef;
      if (!matchProc && !matchSec) continue;

      const item = sol.itens.find(
        (it) =>
          it.cargoNome.trim().toLowerCase() === cargoRef &&
          it.quantidadeAtendida > 0
      );
      if (item) {
        return { solicitacao: sol, item };
      }
    }
    return undefined;
  }

  async function handleRegistrarDesfecho(
    cand: Candidato,
    novoStatus: 'compareceu' | 'nao_compareceu' | 'desistente' | 'documentacao_pendente' | 'apto_posse',
    devolverERepor = false
  ) {
    if (!cand.id) return;
    setSalvandoId(cand.id);
    try {
      const vinculo = devolverERepor ? localizarProcessoVinculado(cand) : undefined;
      await registrarRetornoConvocacao({
        candidato: cand,
        novoStatus,
        observacaoAdicional: obsNota[cand.id],
        devolverVagaSolicitacao: vinculo,
      });
      setObsNota((prev) => ({ ...prev, [cand.id!]: '' }));
      onNotify(
        'sucesso',
        devolverERepor
          ? `Retorno registrado para ${cand.nome}.${
              vinculo
                ? ` 1 vaga devolvida ao processo ${vinculo.solicitacao.protocolo} — selecione o substituto na aba Nova Convocação.`
                : ' Vaga liberada para convocação de substituto.'
            }`
          : `Status de ${cand.nome} atualizado para "${STATUS_CAND_LABELS[novoStatus]}".`
      );
      await onReload();
      if (devolverERepor) {
        onConvocarSubstituto({
          editalCodigo: cand.editalCodigo,
          cargoNome: cand.cargoNome,
          solicitacaoId: vinculo?.solicitacao.id,
          itemSolicitacaoId: vinculo?.item.id,
        });
      }
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao atualizar retorno da convocação.'
      );
    } finally {
      setSalvandoId(null);
    }
  }

  function handleAbrirEditorAR(cand: Candidato) {
    if (!cand.id) return;
    if (arAbertoId === cand.id) {
      setArAbertoId(null);
      return;
    }
    const existente = extrairDadosAR(cand.observacoes);
    setArForm(
      existente ?? {
        codigoObjeto: '',
        status: 'postado',
        dataPostagemIso: hojeISO(),
        dataEventoIso: '',
        observacao: '',
      }
    );
    setProvaDetalhe('');
    setArAbertoId(cand.id);
  }

  async function handleSalvarAR(cand: Candidato) {
    if (!cand.id) return;
    setSalvandoAR(true);
    try {
      await salvarControleARCandidato(cand, arForm);
      onNotify(
        'sucesso',
        `Controle de AR salvo para ${cand.nome}: ${LABEL_STATUS_AR[arForm.status]}${
          arForm.codigoObjeto ? ` (${arForm.codigoObjeto})` : ''
        }.`
      );
      setArAbertoId(null);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar controle de AR.');
    } finally {
      setSalvandoAR(false);
    }
  }

  async function handleRegistrarProva(cand: Candidato, canal: CanalNotificacaoProva) {
    if (!cand.id) return;
    setSalvandoAR(true);
    try {
      await registrarProvaNotificacaoCandidato(cand, canal, provaDetalhe);
      setProvaDetalhe('');
      onNotify('sucesso', `Prova de notificação via ${LABEL_CANAL_PROVA[canal]} registrada para ${cand.nome}.`);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar trilha de notificação.');
    } finally {
      setSalvandoAR(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Resumo limpo sem pills */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Aguardando retorno / doc.</p>
          <p className="text-2xl font-bold text-blue-900 mt-1">{contadores.aguardandoRetorno}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Compareceram / Aptos</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{contadores.compareceram}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Não compareceu / Desistente</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">{contadores.ausentesDesistentes}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Empossados</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{contadores.empossados}</p>
        </div>
      </div>

      {/* Filtros do Histórico */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por candidato, cargo, processo SEI ou data do evento..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <select
              aria-label="Filtrar por secretaria"
              value={filtroSecretaria}
              onChange={(e) => setFiltroSecretaria(e.target.value)}
              className="min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="">Todas as secretarias</option>
              {secretariasUnicas.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por situação do AR Correios"
              value={filtroAR}
              onChange={(e) => setFiltroAR(e.target.value as 'todos' | StatusARCorreios)}
              className="min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="todos">Todos os ARs</option>
              <option value="pendente">AR Pendente</option>
              <option value="postado">AR Postado</option>
              <option value="entregue">AR Entregue</option>
              <option value="devolvido">AR Devolvido</option>
            </select>
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 self-start lg:self-center">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'pendentes', label: 'Aguardando' },
                { id: 'ausentes_desistentes', label: 'Ausentes / Desist.' },
                { id: 'em_posse', label: 'Compareceu / Posse' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFiltroStatus(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filtroStatus === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border-t border-slate-200 -mx-5 px-5 pt-4">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                <th className="py-2.5 px-3">Candidato / Cargo</th>
                <th className="py-2.5 px-3">Evento &amp; Prazo 10d</th>
                <th className="py-2.5 px-3">AR Correios &amp; Provas</th>
                <th className="py-2.5 px-3">Status &amp; Histórico</th>
                <th className="py-2.5 px-3 text-right">Registrar Retorno / Reposição</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtrados.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                    Nenhum candidato convocado encontrado com os filtros atuais.
                  </td>
                </tr>
              ) : (
                filtrados.slice(0, 100).map((cand) => {
                  const busy = salvandoId === cand.id;
                  const lista = inferirListaOrigemCandidato(cand);
                  const dadosAR = extrairDadosAR(cand.observacoes);
                  const provas = extrairProvasNotificacao(cand.observacoes);
                  const radar =
                    cand.status === 'convocado' || cand.status === 'documentacao_pendente'
                      ? calcularPrazo10DiasCandidato(cand, 10)
                      : null;
                  const ultimaLinhaObs = (cand.observacoes || '')
                    .split('\n')
                    .map((l) => l.trim())
                    .filter((l) => Boolean(l) && !l.startsWith('[AR:') && !l.startsWith('[PROVA:'))
                    .slice(-1)[0];
                  const precisaReposicao =
                    cand.status === 'nao_compareceu' || cand.status === 'desistente';
                  const editorArAberto = Boolean(cand.id && arAbertoId === cand.id);

                  return (
                    <React.Fragment key={cand.id || cand.cpf}>
                      <tr className="hover:bg-slate-50/70 align-top">
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-900 text-xs sm:text-sm">
                            {cand.nome}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {cand.cargoNome} · {SIGLA_LISTA_CONVOCACAO[lista]} (
                            {lista === 'cota_racial'
                              ? `${cand.posicaoCotaRacial ?? '-'}º`
                              : lista === 'pcd'
                                ? `${cand.posicaoPcd ?? '-'}º`
                                : `${cand.posicaoAmpla ?? '-'}º`}
                            )
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {cand.secretariaDestino || 'Sem secretaria'}
                            {cand.seiNup ? ` · ${cand.seiNup}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 tabular-nums space-y-0.5">
                          <p className="font-medium text-slate-900">
                            {cand.eventoComparecimento || 'Sem evento registrado'}
                          </p>
                          {cand.numeracaoConvocacao && (
                            <p className="text-slate-500">Publ. {cand.numeracaoConvocacao}</p>
                          )}
                          {radar && radar.situacao !== 'sem_data' && (
                            <p
                              className={`text-[11px] font-semibold ${
                                radar.situacao === 'vencido'
                                  ? 'text-red-700'
                                  : radar.situacao === 'atencao_3d'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {radar.situacao === 'vencido'
                                ? `Prazo 10d vencido há ${radar.diasVencidos}d`
                                : radar.diasRestantes === 0
                                  ? 'Prazo 10d vence hoje'
                                  : `Prazo 10d: restam ${radar.diasRestantes}d`}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs space-y-1">
                          <p
                            className={`font-semibold ${
                              dadosAR?.status === 'entregue'
                                ? 'text-emerald-700'
                                : dadosAR?.status === 'devolvido'
                                  ? 'text-red-700'
                                  : dadosAR?.status === 'postado'
                                    ? 'text-blue-900'
                                    : 'text-slate-500'
                            }`}
                          >
                            {LABEL_STATUS_AR[dadosAR?.status ?? 'pendente']}
                          </p>
                          {dadosAR?.codigoObjeto && (
                            <p className="font-mono text-[11px] text-slate-700">
                              {dadosAR.codigoObjeto}
                              {dadosAR.dataEventoIso ? ` · ${formatarDataBR(dadosAR.dataEventoIso)}` : ''}
                            </p>
                          )}
                          {provas.length > 0 && (
                            <p className="text-[11px] text-slate-500">
                              Provas:{' '}
                              {provas
                                .slice(-3)
                                .map((p) => LABEL_CANAL_PROVA[p.canal])
                                .join(' · ')}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAbrirEditorAR(cand)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-900 hover:underline mt-0.5"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>{editorArAberto ? 'Fechar AR / Provas' : 'Registrar AR / Provas'}</span>
                          </button>
                        </td>
                        <td className="py-3 px-3 text-xs space-y-1 max-w-xs">
                          <p
                            className={`font-semibold ${
                              cand.status === 'nao_compareceu' || cand.status === 'desistente'
                                ? 'text-red-700'
                                : cand.status === 'compareceu' ||
                                    cand.status === 'apto_posse' ||
                                    cand.status === 'empossado'
                                  ? 'text-emerald-700'
                                  : 'text-blue-900'
                            }`}
                          >
                            {STATUS_CAND_LABELS[cand.status] || cand.status}
                          </p>
                          {ultimaLinhaObs && (
                            <p className="text-slate-500 text-[11px] leading-snug">
                              {ultimaLinhaObs}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right space-y-2">
                          {cand.status === 'empossado' ? (
                            <span className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Posse concluída
                            </span>
                          ) : (
                            <div className="space-y-1.5">
                              <input
                                type="text"
                                placeholder="Anotação opcional do retorno..."
                                value={cand.id ? obsNota[cand.id] || '' : ''}
                                onChange={(e) =>
                                  cand.id &&
                                  setObsNota((prev) => ({ ...prev, [cand.id!]: e.target.value }))
                                }
                                className="w-56 min-h-[30px] px-2 text-xs border border-slate-300 rounded bg-white"
                              />
                              <div className="flex flex-wrap justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRegistrarDesfecho(cand, 'compareceu')}
                                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded whitespace-nowrap disabled:opacity-50"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Compareceu
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRegistrarDesfecho(cand, 'apto_posse')}
                                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded whitespace-nowrap disabled:opacity-50"
                                >
                                  <ClipboardCheck className="w-3.5 h-3.5" />
                                  Doc. OK
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleRegistrarDesfecho(cand, 'nao_compareceu', true)
                                  }
                                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-800 bg-red-50 border border-red-200 hover:bg-red-100 rounded whitespace-nowrap disabled:opacity-50"
                                >
                                  {busy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <UserX className="w-3.5 h-3.5" />
                                  )}
                                  Ausente + Repor
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleRegistrarDesfecho(cand, 'desistente', true)
                                  }
                                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded whitespace-nowrap disabled:opacity-50"
                                >
                                  Desistiu + Repor
                                </button>
                                {precisaReposicao && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const vinc = localizarProcessoVinculado(cand);
                                      onConvocarSubstituto({
                                        editalCodigo: cand.editalCodigo,
                                        cargoNome: cand.cargoNome,
                                        solicitacaoId: vinc?.solicitacao.id,
                                        itemSolicitacaoId: vinc?.item.id,
                                      });
                                    }}
                                    className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded whitespace-nowrap"
                                  >
                                    <span>Chamar substituto</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>

                      {/* Linha Expansível: Controle de AR dos Correios & Trilha Probatória */}
                      {editorArAberto && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={5} className="p-4 border-t border-slate-200">
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                              {/* Esquerda: Rastreio AR Correios */}
                              <div className="lg:col-span-7 space-y-3">
                                <p className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                                  <PackageCheck className="w-4 h-4 text-blue-900" />
                                  Controle de AR dos Correios — {cand.nome}
                                </p>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Código AR / Objeto
                                    </label>
                                    <input
                                      type="text"
                                      placeholder="Ex: BR123456789BR"
                                      value={arForm.codigoObjeto}
                                      onChange={(e) =>
                                        setArForm((prev) => ({
                                          ...prev,
                                          codigoObjeto: e.target.value.toUpperCase(),
                                        }))
                                      }
                                      className="w-full min-h-[34px] px-2.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Situação do AR
                                    </label>
                                    <select
                                      value={arForm.status}
                                      onChange={(e) =>
                                        setArForm((prev) => ({
                                          ...prev,
                                          status: e.target.value as StatusARCorreios,
                                        }))
                                      }
                                      className="w-full min-h-[34px] px-2 text-xs border border-slate-300 rounded-md bg-white"
                                    >
                                      <option value="pendente">Pendente</option>
                                      <option value="postado">Postado</option>
                                      <option value="entregue">Entregue / Recebido</option>
                                      <option value="devolvido">Devolvido / Mudou-se</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Data Postagem
                                    </label>
                                    <input
                                      type="date"
                                      value={arForm.dataPostagemIso || ''}
                                      onChange={(e) =>
                                        setArForm((prev) => ({
                                          ...prev,
                                          dataPostagemIso: e.target.value,
                                        }))
                                      }
                                      className="w-full min-h-[34px] px-2 text-xs border border-slate-300 rounded-md bg-white tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Entrega / Devolução
                                    </label>
                                    <input
                                      type="date"
                                      value={arForm.dataEventoIso || ''}
                                      onChange={(e) =>
                                        setArForm((prev) => ({
                                          ...prev,
                                          dataEventoIso: e.target.value,
                                        }))
                                      }
                                      className="w-full min-h-[34px] px-2 text-xs border border-slate-300 rounded-md bg-white tabular-nums"
                                    />
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder="Observação do AR (ex: Recebido por familiar, endereço insuficiente...)"
                                    value={arForm.observacao || ''}
                                    onChange={(e) =>
                                      setArForm((prev) => ({ ...prev, observacao: e.target.value }))
                                    }
                                    className="flex-1 min-w-[200px] min-h-[34px] px-2.5 text-xs border border-slate-300 rounded-md bg-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={salvandoAR}
                                    onClick={() => void handleSalvarAR(cand)}
                                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
                                  >
                                    {salvandoAR && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    Salvar AR
                                  </button>
                                </div>
                              </div>

                              {/* Direita: Trilha Probatória de Notificação */}
                              <div className="lg:col-span-5 lg:border-l lg:border-slate-200 lg:pl-5 space-y-2.5">
                                <p className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                                  <MailCheck className="w-4 h-4 text-emerald-700" />
                                  Trilha Probatória de Notificações
                                </p>
                                <input
                                  type="text"
                                  placeholder="Detalhe opcional (ex: Edição DOM nº 412, lido no WhatsApp...)"
                                  value={provaDetalhe}
                                  onChange={(e) => setProvaDetalhe(e.target.value)}
                                  className="w-full min-h-[34px] px-2.5 text-xs border border-slate-300 rounded-md bg-white"
                                />
                                <div className="flex flex-wrap gap-1.5">
                                  {(
                                    [
                                      { id: 'whatsapp', label: '+ WhatsApp' },
                                      { id: 'email', label: '+ E-mail' },
                                      { id: 'telegrama', label: '+ Telegrama' },
                                      { id: 'diario_oficial', label: '+ Diário Oficial' },
                                    ] as const
                                  ).map((btn) => (
                                    <button
                                      key={btn.id}
                                      type="button"
                                      disabled={salvandoAR}
                                      onClick={() => void handleRegistrarProva(cand, btn.id)}
                                      className="min-h-[30px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap disabled:opacity-50"
                                    >
                                      {btn.label}
                                    </button>
                                  ))}
                                </div>
                                {provas.length > 0 && (
                                  <ul className="space-y-1 text-[11px] text-slate-600 pt-1 tabular-nums">
                                    {provas.map((p, idx) => (
                                      <li key={`${p.canal}-${p.dataIso}-${idx}`}>
                                        <strong>{LABEL_CANAL_PROVA[p.canal]}</strong> · {p.dataIso}
                                        {p.detalhe ? ` — ${p.detalhe}` : ''}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// ABA 3: HISTÓRICO DE PROCESSOS POR SECRETARIA & PAINEL DE REMANESCENTES
// =============================================================================

interface ProcessosSecretariaPanelProps {
  solicitacoes: SolicitacaoComItens[];
  cargos: CargoVaga[];
  candidatos: Candidato[];
  editalSelecionado: string;
  onReload: () => Promise<void>;
  onAbrirProcessoParaConvocacao: (params: {
    solicitacaoId: string;
    itemSolicitacaoId: string;
    cargoNome: string;
  }) => void;
  onAbrirCargosVagas?: () => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

type CampoOrdenacaoProcesso =
  | 'data'
  | 'processo'
  | 'memorando'
  | 'edital'
  | 'secretaria'
  | 'cargo'
  | 'solicitadas'
  | 'remanescentes'
  | 'vagas_quadro'
  | 'candidatos_restantes'
  | 'status';

type DirecaoOrdenacao = 'asc' | 'desc';

type EscopoBuscaProcesso = 'todos' | 'memorando' | 'processo' | 'edital' | 'cargo';

export function normalizarTextoFiltro(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function extrairMetadadosSolicitacao(sol: SolicitacaoComItens): {
  memorando: string;
  edital: string;
  processo: string;
  outrasObs: string;
} {
  const just = (sol.justificativa || '').trim();
  const partes = just
    ? just
        .split(/\s*·\s*/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  let memorando = (sol.memorando || '').trim();
  let edital = (sol.editalCodigo || '').trim();
  const restantes: string[] = [];

  for (const parte of partes) {
    const mMemo = parte.match(/^memo(?:rando)?\s*(?:n[º°.]*)?\s*[:\-]\s*(.+)$/i);
    if (mMemo && !memorando) {
      memorando = mMemo[1].trim();
      continue;
    }
    const mEdital = parte.match(/^edital\s*(?:n[º°.]*)?\s*[:\-]\s*(.+)$/i);
    if (mEdital && !edital) {
      edital = mEdital[1].trim();
      continue;
    }
    restantes.push(parte);
  }

  if (!memorando && just) {
    const m = just.match(/memo(?:rando)?\s*(?:n[º°.]*)?\s*[:\-]?\s*([A-Za-z0-9./_-]+)/i);
    if (m) memorando = m[1].trim();
  }
  if (!edital && just) {
    const e = just.match(/edital\s*(?:n[º°.]*)?\s*[:\-]?\s*([^·;\n]+)/i);
    if (e) edital = e[1].trim();
  }

  const processo = (sol.seiNup || sol.protocolo || '').trim();
  return {
    memorando,
    edital,
    processo,
    outrasObs: restantes.join(' · '),
  };
}

function compararTextoNaturalComVazioNoFim(
  a: string,
  b: string,
  dir: DirecaoOrdenacao
): number {
  const va = a.trim();
  const vb = b.trim();
  if (!va && !vb) return 0;
  if (!va) return 1;
  if (!vb) return -1;
  const cmp = va.localeCompare(vb, 'pt-BR', { numeric: true, sensitivity: 'base' });
  return dir === 'asc' ? cmp : -cmp;
}

interface LinhaProcessoEnriquecida {
  sol: SolicitacaoComItens;
  item: ItemSolicitacao;
  memorando: string;
  edital: string;
  processo: string;
  outrasObs: string;
  remProc: number;
  stats: {
    candidatosRestantes: number;
    emConvocacaoAtiva: number;
    vagasLivresQuadro: number | null;
    totalVagasQuadro: number | null;
    vagasOcupadasQuadro: number | null;
  };
}

export function ProcessosSecretariaPanel({
  solicitacoes,
  cargos,
  candidatos,
  editalSelecionado,
  onReload,
  onAbrirProcessoParaConvocacao,
  onAbrirCargosVagas,
  onNotify,
}: ProcessosSecretariaPanelProps) {
  // Localizador e filtros combináveis
  const [buscaLivre, setBuscaLivre] = useState('');
  const [escopoBusca, setEscopoBusca] = useState<EscopoBuscaProcesso>('todos');
  const [filtroSecretaria, setFiltroSecretaria] = useState('');
  const [filtroMemorando, setFiltroMemorando] = useState('');
  const [filtroProcesso, setFiltroProcesso] = useState('');
  const [filtroEdital, setFiltroEdital] = useState('');
  const [filtroCargo, setFiltroCargo] = useState('');
  const [somenteRemanescentes, setSomenteRemanescentes] = useState(false);

  // Classificadores (ordenação)
  const [ordenarPor, setOrdenarPor] = useState<CampoOrdenacaoProcesso>('data');
  const [direcaoOrdenacao, setDirecaoOrdenacao] = useState<DirecaoOrdenacao>('desc');

  const [mostrarFormNovo, setMostrarFormNovo] = useState(false);
  const [salvandoNovo, setSalvandoNovo] = useState(false);

  // Campos de criação de Processo / Pleito (suporta múltiplos cargos)
  const [novoProtocolo, setNovoProtocolo] = useState('');
  const [novoSei, setNovoSei] = useState('');
  const [novoMemorando, setNovoMemorando] = useState('');
  const [novoEdital, setNovoEdital] = useState('');
  const [novaSecretaria, setNovaSecretaria] = useState('');
  const [novoSolicitante, setNovoSolicitante] = useState('');
  const [novoStatusInicial, setNovoStatusInicial] = useState<StatusSolicitacao>('aprovada');
  const [novoCargoId, setNovoCargoId] = useState('');
  const [novoCargoNomeLivre, setNovoCargoNomeLivre] = useState('');
  const [novaQtd, setNovaQtd] = useState(1);
  const [novoTipoProv, setNovoTipoProv] = useState<TipoProvimento>('efetivo');
  const [itensExtrasNovo, setItensExtrasNovo] = useState<
    Array<{
      cargoId: string;
      cargoNome: string;
      quantidadeSolicitada: number;
      tipoProvimento: TipoProvimento;
    }>
  >([]);
  const [novaJustificativa, setNovaJustificativa] = useState('');

  // Edição e exclusão de Processo / Pleito
  const [editSolAlvo, setEditSolAlvo] = useState<SolicitacaoComItens | null>(null);
  const [formEditSol, setFormEditSol] = useState({
    protocolo: '',
    seiNup: '',
    memorando: '',
    editalCodigo: '',
    secretaria: '',
    solicitante: '',
    status: 'aprovada' as StatusSolicitacao,
    justificativa: '',
  });
  const [salvandoEditSol, setSalvandoEditSol] = useState(false);
  const [confirmExcluirSolId, setConfirmExcluirSolId] = useState<string | null>(null);
  const [excluindoSolId, setExcluindoSolId] = useState<string | null>(null);
  const [atualizandoStatusSolId, setAtualizandoStatusSolId] = useState<string | null>(null);

  const cargoPorNome = useMemo(() => {
    const m = new Map<string, CargoVaga>();
    for (const cg of cargos) {
      m.set(cg.nome.trim().toLowerCase(), cg);
    }
    return m;
  }, [cargos]);

  // Nomes de cargos presentes no edital selecionado ou na tabela de cargos
  const opcoesCargo = useMemo(() => {
    const map = new Map<string, { id: string; nome: string }>();
    for (const cg of cargos) {
      if (cg.id) map.set(cg.nome.trim().toLowerCase(), { id: cg.id, nome: cg.nome });
    }
    for (const c of candidatos) {
      const k = c.cargoNome.trim().toLowerCase();
      if (!map.has(k)) {
        map.set(k, {
          id: c.cargoId || `cargo_${k.replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`,
          nome: c.cargoNome,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [cargos, candidatos]);

  const metadadosPorSolId = useMemo(() => {
    const map = new Map<
      SolicitacaoComItens,
      { memorando: string; edital: string; processo: string; outrasObs: string }
    >();
    for (const sol of solicitacoes) {
      map.set(sol, extrairMetadadosSolicitacao(sol));
    }
    return map;
  }, [solicitacoes]);

  const secretarias = useMemo(() => {
    const set = new Set<string>();
    for (const s of solicitacoes) {
      if (s.secretaria?.trim()) set.add(s.secretaria.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [solicitacoes]);

  const editaisUnicos = useMemo(() => {
    const set = new Set<string>();
    for (const sol of solicitacoes) {
      const meta = metadadosPorSolId.get(sol);
      if (meta?.edital) set.add(meta.edital);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }, [solicitacoes, metadadosPorSolId]);

  const editaisSugestoesForm = useMemo(() => {
    const set = new Set<string>(editaisUnicos);
    for (const c of candidatos) {
      if (c.editalCodigo?.trim()) set.add(c.editalCodigo.trim());
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }, [editaisUnicos, candidatos]);

  const opcoesEditalCombo = useMemo<AutocompleteOption[]>(() => {
    return editaisSugestoesForm.map((ed) => ({ value: ed }));
  }, [editaisSugestoesForm]);

  const opcoesSecretariaSolCombo = useMemo<AutocompleteOption[]>(() => {
    const nomes = new Map<string, string>();
    const contagem = new Map<string, number>();
    for (const sec of SECRETARIAS_CANONICAS_PMRC) {
      nomes.set(normalizarTextoEstagio(sec), sec);
    }
    for (const s of solicitacoes) {
      const val = (s.secretaria || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      if (!nomes.has(k)) nomes.set(k, val);
      contagem.set(k, (contagem.get(k) || 0) + 1);
    }
    return Array.from(nomes.entries())
      .map(([k, label]) => {
        const qtd = contagem.get(k) || 0;
        return {
          value: label,
          sublabel: qtd > 0 ? `${qtd} processo(s) registrado(s)` : 'Secretaria oficial PMRC',
        };
      })
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [solicitacoes]);

  const opcoesCargoSolCombo = useMemo<AutocompleteOption[]>(() => {
    return opcoesCargo.map((o) => {
      const meta = cargoPorNome.get(o.nome.trim().toLowerCase());
      return {
        value: o.nome,
        sublabel: meta
          ? `${meta.regime} · ${meta.totalVagas} vaga(s) em lei`
          : 'Cargo presente nos editais',
        badge: meta ? 'quadro oficial' : undefined,
        prioritario: Boolean(meta),
        meta: o.id,
      };
    });
  }, [opcoesCargo, cargoPorNome]);

  const opcoesSolicitanteCombo = useMemo<AutocompleteOption[]>(() => {
    const mapa = new Map<string, { label: string; secs: Set<string>; qtd: number }>();
    for (const s of solicitacoes) {
      const val = (s.solicitante || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      const sec = (s.secretaria || '').replace(/\s+/g, ' ').trim();
      const atual = mapa.get(k);
      if (atual) {
        if (sec) atual.secs.add(sec);
        atual.qtd++;
      } else {
        const secs = new Set<string>();
        if (sec) secs.add(sec);
        mapa.set(k, { label: val, secs, qtd: 1 });
      }
    }
    return Array.from(mapa.values())
      .map((item) => {
        const sec = Array.from(item.secs)[0] || '';
        return {
          value: item.label,
          sublabel: sec ? `${sec} · ${item.qtd} processo(s)` : `${item.qtd} processo(s)`,
        };
      })
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [solicitacoes]);

  const cargosNosProcessos = useMemo(() => {
    const set = new Set<string>();
    for (const sol of solicitacoes) {
      for (const it of sol.itens) {
        if (it.cargoNome?.trim()) set.add(it.cargoNome.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [solicitacoes]);

  const memorandosUnicos = useMemo(() => {
    const set = new Set<string>();
    for (const sol of solicitacoes) {
      const meta = metadadosPorSolId.get(sol);
      if (meta?.memorando) set.add(meta.memorando);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }, [solicitacoes, metadadosPorSolId]);

  const processosUnicos = useMemo(() => {
    const set = new Set<string>();
    for (const sol of solicitacoes) {
      const meta = metadadosPorSolId.get(sol);
      if (meta?.processo) set.add(meta.processo);
      if (sol.protocolo?.trim()) set.add(sol.protocolo.trim());
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }, [solicitacoes, metadadosPorSolId]);

  function calcularRemanescentesCargo(cargoNome: string) {
    const key = cargoNome.trim().toLowerCase();
    const cargoMeta = cargoPorNome.get(key);

    const doCargo = candidatos.filter(
      (c) =>
        c.cargoNome.trim().toLowerCase() === key &&
        (!editalSelecionado || c.editalCodigo === editalSelecionado)
    );

    const candidatosRestantes = doCargo.filter(
      (c) => !c.convocado && (c.status === 'habilitado' || c.status === 'reclassificado')
    ).length;

    const emConvocacaoAtiva = doCargo.filter(
      (c) =>
        c.status === 'convocado' ||
        c.status === 'compareceu' ||
        c.status === 'documentacao_pendente' ||
        c.status === 'apto_posse'
    ).length;

    const vagasLivresQuadro = cargoMeta
      ? Math.max(0, cargoMeta.totalVagas - cargoMeta.vagasOcupadas - emConvocacaoAtiva)
      : null;

    return {
      candidatosRestantes,
      emConvocacaoAtiva,
      vagasLivresQuadro,
      totalVagasQuadro: cargoMeta?.totalVagas ?? null,
      vagasOcupadasQuadro: cargoMeta?.vagasOcupadas ?? null,
    };
  }

  const totalLinhasGeral = useMemo(
    () => solicitacoes.reduce((acc, s) => acc + s.itens.length, 0),
    [solicitacoes]
  );

  const temFiltroAtivo = Boolean(
    buscaLivre.trim() ||
      filtroSecretaria ||
      filtroMemorando.trim() ||
      filtroProcesso.trim() ||
      filtroEdital ||
      filtroCargo ||
      somenteRemanescentes
  );

  function handleLimparFiltros() {
    setBuscaLivre('');
    setEscopoBusca('todos');
    setFiltroSecretaria('');
    setFiltroMemorando('');
    setFiltroProcesso('');
    setFiltroEdital('');
    setFiltroCargo('');
    setSomenteRemanescentes(false);
  }

  function handleAlternarOrdenacaoColuna(campo: CampoOrdenacaoProcesso) {
    if (ordenarPor === campo) {
      setDirecaoOrdenacao((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setOrdenarPor(campo);
      setDirecaoOrdenacao(
        campo === 'data' ||
          campo === 'remanescentes' ||
          campo === 'solicitadas' ||
          campo === 'vagas_quadro' ||
          campo === 'candidatos_restantes'
          ? 'desc'
          : 'asc'
      );
    }
  }

  const linhasFiltradasOrdenadas = useMemo(() => {
    const termoGeral = normalizarTextoFiltro(buscaLivre);
    const termoMemo = normalizarTextoFiltro(filtroMemorando);
    const termoProc = normalizarTextoFiltro(filtroProcesso);

    const linhas: LinhaProcessoEnriquecida[] = [];

    for (const sol of solicitacoes) {
      if (filtroSecretaria && sol.secretaria.trim() !== filtroSecretaria) continue;

      const meta = metadadosPorSolId.get(sol) ?? extrairMetadadosSolicitacao(sol);

      if (filtroEdital === '__SEM_EDITAL__') {
        if (meta.edital) continue;
      } else if (filtroEdital && meta.edital !== filtroEdital) {
        continue;
      }

      if (termoMemo) {
        const memoNorm = normalizarTextoFiltro(meta.memorando);
        const justNorm = normalizarTextoFiltro(sol.justificativa || '');
        if (!memoNorm.includes(termoMemo) && !justNorm.includes(termoMemo)) continue;
      }

      if (termoProc) {
        const procNorm = normalizarTextoFiltro(`${sol.seiNup || ''} ${sol.protocolo || ''}`);
        if (!procNorm.includes(termoProc)) continue;
      }

      for (const item of sol.itens) {
        if (filtroCargo && item.cargoNome.trim() !== filtroCargo) continue;

        const remProc = Math.max(0, item.quantidadeSolicitada - item.quantidadeAtendida);
        if (somenteRemanescentes && remProc <= 0) continue;

        if (termoGeral) {
          const memoStr = normalizarTextoFiltro(meta.memorando);
          const procStr = normalizarTextoFiltro(`${sol.seiNup || ''} ${sol.protocolo || ''}`);
          const editalStr = normalizarTextoFiltro(meta.edital);
          const cargoStr = normalizarTextoFiltro(item.cargoNome);
          const tudoStr = normalizarTextoFiltro(
            [
              meta.memorando,
              sol.seiNup || '',
              sol.protocolo || '',
              meta.edital,
              item.cargoNome,
              sol.secretaria,
              sol.solicitante || '',
              sol.justificativa || '',
              item.observacao || '',
            ].join(' ')
          );

          const bateu =
            escopoBusca === 'memorando'
              ? memoStr.includes(termoGeral)
              : escopoBusca === 'processo'
                ? procStr.includes(termoGeral)
                : escopoBusca === 'edital'
                  ? editalStr.includes(termoGeral)
                  : escopoBusca === 'cargo'
                    ? cargoStr.includes(termoGeral)
                    : tudoStr.includes(termoGeral);

          if (!bateu) continue;
        }

        const stats = calcularRemanescentesCargo(item.cargoNome);
        linhas.push({
          sol,
          item,
          memorando: meta.memorando,
          edital: meta.edital,
          processo: meta.processo,
          outrasObs: meta.outrasObs,
          remProc,
          stats,
        });
      }
    }

    const mult = direcaoOrdenacao === 'asc' ? 1 : -1;
    linhas.sort((a, b) => {
      let cmp = 0;
      switch (ordenarPor) {
        case 'data':
          cmp = (a.sol.dataSolicitacao || '').localeCompare(b.sol.dataSolicitacao || '') * mult;
          break;
        case 'processo':
          cmp = compararTextoNaturalComVazioNoFim(a.processo, b.processo, direcaoOrdenacao);
          break;
        case 'memorando':
          cmp = compararTextoNaturalComVazioNoFim(a.memorando, b.memorando, direcaoOrdenacao);
          break;
        case 'edital':
          cmp = compararTextoNaturalComVazioNoFim(a.edital, b.edital, direcaoOrdenacao);
          break;
        case 'secretaria':
          cmp =
            a.sol.secretaria.localeCompare(b.sol.secretaria, 'pt-BR', { sensitivity: 'base' }) *
            mult;
          break;
        case 'cargo':
          cmp =
            a.item.cargoNome.localeCompare(b.item.cargoNome, 'pt-BR', { sensitivity: 'base' }) *
            mult;
          break;
        case 'solicitadas':
          cmp = (a.item.quantidadeSolicitada - b.item.quantidadeSolicitada) * mult;
          break;
        case 'remanescentes':
          cmp = (a.remProc - b.remProc) * mult;
          break;
        case 'vagas_quadro': {
          const va = a.stats.vagasLivresQuadro ?? -1;
          const vb = b.stats.vagasLivresQuadro ?? -1;
          cmp = (va - vb) * mult;
          break;
        }
        case 'candidatos_restantes':
          cmp = (a.stats.candidatosRestantes - b.stats.candidatosRestantes) * mult;
          break;
        case 'status':
          cmp =
            (STATUS_SOL_LABELS[a.sol.status] || a.sol.status).localeCompare(
              STATUS_SOL_LABELS[b.sol.status] || b.sol.status,
              'pt-BR'
            ) * mult;
          break;
      }
      if (cmp !== 0) return cmp;
      return (
        (b.sol.dataSolicitacao || '').localeCompare(a.sol.dataSolicitacao || '') ||
        a.item.cargoNome.localeCompare(b.item.cargoNome, 'pt-BR')
      );
    });

    return linhas;
  }, [
    solicitacoes,
    metadadosPorSolId,
    buscaLivre,
    escopoBusca,
    filtroSecretaria,
    filtroMemorando,
    filtroProcesso,
    filtroEdital,
    filtroCargo,
    somenteRemanescentes,
    ordenarPor,
    direcaoOrdenacao,
    candidatos,
    cargos,
    editalSelecionado,
  ]);

  const processosDistintosFiltrados = useMemo(() => {
    const ids = new Set<string>();
    for (const l of linhasFiltradasOrdenadas) {
      ids.add(l.sol.id || `${l.sol.protocolo}_${l.sol.secretaria}`);
    }
    return ids.size;
  }, [linhasFiltradasOrdenadas]);

  const totaisGerais = useMemo(() => {
    let processosAbertos = 0;
    let vagasPendentesProcessos = 0;
    let cargosSemCandidatos = 0;

    for (const sol of solicitacoes) {
      if (sol.status !== 'atendida' && sol.status !== 'arquivada') processosAbertos++;
      for (const it of sol.itens) {
        const rem = Math.max(0, it.quantidadeSolicitada - it.quantidadeAtendida);
        vagasPendentesProcessos += rem;
        if (rem > 0) {
          const stats = calcularRemanescentesCargo(it.cargoNome);
          if (stats.candidatosRestantes === 0) cargosSemCandidatos++;
        }
      }
    }
    return { processosAbertos, vagasPendentesProcessos, cargosSemCandidatos };
  }, [solicitacoes, candidatos, cargos, editalSelecionado]);

  function handleAdicionarItemExtraNovo() {
    const cargoEscolhido = opcoesCargo.find((o) => o.id === novoCargoId);
    const cargoNomeFinal = cargoEscolhido?.nome || novoCargoNomeLivre.trim();
    if (!cargoNomeFinal) {
      onNotify('erro', 'Selecione ou digite o cargo antes de adicionar outro item ao pleito.');
      return;
    }
    const cargoIdFinal =
      cargoEscolhido?.id ||
      `cargo_${cargoNomeFinal.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'avulso'}`;
    setItensExtrasNovo((prev) => [
      ...prev,
      {
        cargoId: cargoIdFinal,
        cargoNome: cargoNomeFinal,
        quantidadeSolicitada: Math.max(1, Math.round(novaQtd)),
        tipoProvimento: novoTipoProv,
      },
    ]);
    setNovoCargoId('');
    setNovoCargoNomeLivre('');
    setNovaQtd(1);
  }

  async function handleCriarProcesso(e: React.FormEvent) {
    e.preventDefault();
    const cargoEscolhido = opcoesCargo.find((o) => o.id === novoCargoId);
    const cargoNomeAtual = cargoEscolhido?.nome || novoCargoNomeLivre.trim();
    const itensFinais = [...itensExtrasNovo];
    if (cargoNomeAtual) {
      const cargoIdAtual =
        cargoEscolhido?.id ||
        `cargo_${cargoNomeAtual.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'avulso'}`;
      itensFinais.push({
        cargoId: cargoIdAtual,
        cargoNome: cargoNomeAtual,
        quantidadeSolicitada: Math.max(1, Math.round(novaQtd)),
        tipoProvimento: novoTipoProv,
      });
    }

    if (!novoProtocolo.trim() || !novaSecretaria.trim() || itensFinais.length === 0) {
      onNotify('erro', 'Informe protocolo/processo, secretaria solicitante e ao menos um cargo.');
      return;
    }

    const memoTrim = novoMemorando.trim();
    const editalTrim = novoEdital.trim();
    const justTrim = novaJustificativa.trim();
    const justificativaComposta = [
      memoTrim ? `Memo: ${memoTrim}` : '',
      editalTrim ? `Edital: ${editalTrim}` : '',
      justTrim,
    ]
      .filter(Boolean)
      .join(' · ');

    setSalvandoNovo(true);
    try {
      await salvarSolicitacaoComItens({
        cabecalho: {
          protocolo: novoProtocolo.trim(),
          seiNup: novoSei.trim() || novoProtocolo.trim(),
          memorando: memoTrim || undefined,
          editalCodigo: editalTrim || undefined,
          secretaria: novaSecretaria.trim(),
          solicitante: novoSolicitante.trim() || undefined,
          justificativa: justificativaComposta || undefined,
          dataSolicitacao: hojeISO(),
          status: novoStatusInicial,
        },
        itens: itensFinais.map((it) => ({
          cargoId: it.cargoId,
          cargoNome: it.cargoNome,
          quantidadeSolicitada: it.quantidadeSolicitada,
          quantidadeAtendida: 0,
          tipoProvimento: it.tipoProvimento,
        })),
      });
      setNovoProtocolo('');
      setNovoSei('');
      setNovoMemorando('');
      setNovoEdital('');
      setNovaSecretaria('');
      setNovoSolicitante('');
      setNovoStatusInicial('aprovada');
      setNovoCargoId('');
      setNovoCargoNomeLivre('');
      setNovaQtd(1);
      setItensExtrasNovo([]);
      setNovaJustificativa('');
      setMostrarFormNovo(false);
      onNotify(
        'sucesso',
        `Processo/Pleito registrado com ${itensFinais.length} cargo(s) e pronto para convocações.`
      );
      await onReload();
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao registrar processo/pleito.'
      );
    } finally {
      setSalvandoNovo(false);
    }
  }

  function abrirModalEditarProcesso(sol: SolicitacaoComItens) {
    const meta = metadadosPorSolId.get(sol) ?? extrairMetadadosSolicitacao(sol);
    setEditSolAlvo(sol);
    setFormEditSol({
      protocolo: sol.protocolo || '',
      seiNup: sol.seiNup || '',
      memorando: sol.memorando || meta.memorando || '',
      editalCodigo: sol.editalCodigo || meta.edital || '',
      secretaria: sol.secretaria || '',
      solicitante: sol.solicitante || '',
      status: sol.status || 'aprovada',
      justificativa: sol.justificativa || '',
    });
  }

  async function handleSalvarEdicaoProcesso(e: React.FormEvent) {
    e.preventDefault();
    if (!editSolAlvo?.id) return;
    setSalvandoEditSol(true);
    try {
      await atualizarSolicitacaoCabecalho(editSolAlvo.id, {
        protocolo: formEditSol.protocolo.trim(),
        seiNup: formEditSol.seiNup.trim() || undefined,
        memorando: formEditSol.memorando.trim() || undefined,
        editalCodigo: formEditSol.editalCodigo.trim() || undefined,
        secretaria: formEditSol.secretaria.trim(),
        solicitante: formEditSol.solicitante.trim() || undefined,
        status: formEditSol.status,
        justificativa: formEditSol.justificativa.trim() || undefined,
      });
      setEditSolAlvo(null);
      onNotify('sucesso', 'Processo/Pleito atualizado na planilha.');
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao atualizar processo/pleito.');
    } finally {
      setSalvandoEditSol(false);
    }
  }

  async function handleAlterarStatusRapido(sol: SolicitacaoComItens, novoStatus: StatusSolicitacao) {
    if (!sol.id || sol.status === novoStatus) return;
    setAtualizandoStatusSolId(sol.id);
    try {
      await atualizarSolicitacaoCabecalho(sol.id, { status: novoStatus });
      onNotify('sucesso', `Situação do processo ${sol.protocolo} alterada para "${STATUS_SOL_LABELS[novoStatus]}".`);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao alterar situação do processo.');
    } finally {
      setAtualizandoStatusSolId(null);
    }
  }

  async function handleExcluirProcesso(sol: SolicitacaoComItens) {
    if (!sol.id) return;
    setExcluindoSolId(sol.id);
    try {
      await excluirSolicitacaoComItens(sol.id, sol.protocolo);
      setConfirmExcluirSolId(null);
      onNotify('sucesso', `Processo/Pleito ${sol.protocolo} removido da planilha.`);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao excluir processo/pleito.');
    } finally {
      setExcluindoSolId(null);
    }
  }

  function renderIconeOrdenacao(campo: CampoOrdenacaoProcesso) {
    if (ordenarPor !== campo) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
    return direcaoOrdenacao === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-blue-900 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-blue-900 shrink-0" />
    );
  }

  return (
    <div className="space-y-6">
      {/* Indicadores Consolidados */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Processos em andamento</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{totaisGerais.processosAbertos}</p>
          <p className="text-xs text-slate-500 mt-0.5">
            de {solicitacoes.length} processo(s) no histórico
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Vagas remanescentes em processos</p>
          <p className="text-2xl font-bold text-blue-900 mt-1">
            {totaisGerais.vagasPendentesProcessos}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">solicitadas ainda não atendidas</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Pedidos sem candidatos restantes</p>
          <p
            className={`text-2xl font-bold mt-1 ${
              totaisGerais.cargosSemCandidatos > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {totaisGerais.cargosSemCandidatos}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {editalSelecionado ? `no edital ${editalSelecionado.slice(0, 32)}...` : 'em todos os editais'}
          </p>
        </div>
      </div>

      {/* Barra de Localizador, Filtros Combináveis, Classificadores + Novo Processo */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {/* Linha 1: Localizador rápido + Botão Novo Processo */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <select
              aria-label="Filtrar processos por secretaria"
              value={filtroSecretaria}
              onChange={(e) => setFiltroSecretaria(e.target.value)}
              className="min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="">Todas as secretarias ({secretarias.length})</option>
              {secretarias.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={buscaLivre}
                onChange={(e) => setBuscaLivre(e.target.value)}
                aria-label="Localizador de processos"
                placeholder={
                  escopoBusca === 'memorando'
                    ? 'Localizar por nº do memorando...'
                    : escopoBusca === 'processo'
                      ? 'Localizar por nº do processo / SEI...'
                      : escopoBusca === 'edital'
                        ? 'Localizar por edital / concurso...'
                        : escopoBusca === 'cargo'
                          ? 'Localizar por cargo solicitado...'
                          : 'Localizador: memorando, processo, edital, cargo ou secretaria...'
                }
                className="w-full min-h-[40px] pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              />
              {buscaLivre && (
                <button
                  type="button"
                  onClick={() => setBuscaLivre('')}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <select
              aria-label="Escopo do localizador"
              value={escopoBusca}
              onChange={(e) => setEscopoBusca(e.target.value as EscopoBuscaProcesso)}
              className="min-h-[40px] px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-slate-50 text-slate-800 font-medium"
            >
              <option value="todos">Buscar em: Todos</option>
              <option value="memorando">Só Memorando</option>
              <option value="processo">Só Processo / SEI</option>
              <option value="edital">Só Edital</option>
              <option value="cargo">Só Cargo</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onAbrirCargosVagas && (
              <button
                type="button"
                onClick={onAbrirCargosVagas}
                title="Abrir tabela de Cargos & Vagas em Configurações para editar quadro e saldo"
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap"
              >
                <Briefcase className="w-4 h-4 text-blue-900" />
                <span>Tabela Cargos &amp; Vagas</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMostrarFormNovo((v) => !v)}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{mostrarFormNovo ? 'Fechar formulário' : 'Novo Processo / Pleito'}</span>
            </button>
          </div>
        </div>

        {/* Linha 2: Filtros Específicos (Memorando, Processo, Edital, Cargo) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 pt-3 border-t border-slate-100">
          <div>
            <label
              htmlFor="proc-filtro-memo"
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Memorando
            </label>
            <input
              id="proc-filtro-memo"
              type="text"
              list="lista-memorandos-processos"
              value={filtroMemorando}
              onChange={(e) => setFiltroMemorando(e.target.value)}
              placeholder="Ex: 045/2025..."
              className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
            />
            <datalist id="lista-memorandos-processos">
              {memorandosUnicos.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div>
            <label
              htmlFor="proc-filtro-processo"
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Processo / SEI
            </label>
            <input
              id="proc-filtro-processo"
              type="text"
              list="lista-numeros-processos"
              value={filtroProcesso}
              onChange={(e) => setFiltroProcesso(e.target.value)}
              placeholder="Ex: PROC-2026 ou SEI-..."
              className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
            />
            <datalist id="lista-numeros-processos">
              {processosUnicos.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>

          <div>
            <label
              htmlFor="proc-filtro-edital"
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Edital ({editaisUnicos.length})
            </label>
            <select
              id="proc-filtro-edital"
              aria-label="Filtrar processos por edital"
              value={filtroEdital}
              onChange={(e) => setFiltroEdital(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="">Todos os editais</option>
              {editaisUnicos.map((ed) => (
                <option key={ed} value={ed}>
                  {ed}
                </option>
              ))}
              <option value="__SEM_EDITAL__">Sem edital informado</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="proc-filtro-cargo"
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Cargo ({cargosNosProcessos.length})
            </label>
            <select
              id="proc-filtro-cargo"
              aria-label="Filtrar processos por cargo"
              value={filtroCargo}
              onChange={(e) => setFiltroCargo(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              <option value="">Todos os cargos</option>
              {cargosNosProcessos.map((cg) => (
                <option key={cg} value={cg}>
                  {cg}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Linha 3: Classificadores (Ordenação) + Somente Remanescentes + Contagem */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-2">
              <label
                htmlFor="proc-classificar-por"
                className="font-semibold text-slate-600 whitespace-nowrap"
              >
                Classificar por:
              </label>
              <select
                id="proc-classificar-por"
                aria-label="Classificar processos por"
                value={ordenarPor}
                onChange={(e) => setOrdenarPor(e.target.value as CampoOrdenacaoProcesso)}
                className="min-h-[34px] px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="data">Data da solicitação</option>
                <option value="memorando">Memorando</option>
                <option value="processo">Processo / SEI</option>
                <option value="edital">Edital</option>
                <option value="cargo">Cargo solicitado</option>
                <option value="secretaria">Secretaria</option>
                <option value="remanescentes">Vagas remanescentes</option>
                <option value="solicitadas">Vagas solicitadas</option>
                <option value="vagas_quadro">Vagas livres no quadro</option>
                <option value="candidatos_restantes">Candidatos restantes</option>
                <option value="status">Situação</option>
              </select>

              <button
                type="button"
                onClick={() => setDirecaoOrdenacao((d) => (d === 'asc' ? 'desc' : 'asc'))}
                title={
                  direcaoOrdenacao === 'asc'
                    ? 'Ordem crescente (clique para inverter)'
                    : 'Ordem decrescente (clique para inverter)'
                }
                className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg whitespace-nowrap shrink-0"
              >
                {direcaoOrdenacao === 'asc' ? (
                  <>
                    <ArrowUp className="w-3.5 h-3.5 text-blue-900" />
                    <span>Crescente</span>
                  </>
                ) : (
                  <>
                    <ArrowDown className="w-3.5 h-3.5 text-blue-900" />
                    <span>Decrescente</span>
                  </>
                )}
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={somenteRemanescentes}
                onChange={(e) => setSomenteRemanescentes(e.target.checked)}
                className="rounded border-slate-300"
              />
              Somente com vagas remanescentes
            </label>
          </div>

          <div className="flex items-center gap-3 tabular-nums text-slate-600">
            <span>
              Exibindo{' '}
              <strong className="text-slate-900">{linhasFiltradasOrdenadas.length}</strong> de{' '}
              <strong className="text-slate-900">{totalLinhasGeral}</strong> item(ns) ·{' '}
              <strong className="text-slate-900">{processosDistintosFiltrados}</strong> processo(s)
            </span>
            {temFiltroAtivo && (
              <button
                type="button"
                onClick={handleLimparFiltros}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        {mostrarFormNovo && (
          <form
            onSubmit={(e) => void handleCriarProcesso(e)}
            className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Protocolo / Nº Processo *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: PROC-2026/0142"
                value={novoProtocolo}
                onChange={(e) => setNovoProtocolo(e.target.value)}
                className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Processo SEI / NUP
              </label>
              <input
                type="text"
                placeholder="Ex: SEI-010023/2026"
                value={novoSei}
                onChange={(e) => setNovoSei(e.target.value)}
                className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nº do Memorando
              </label>
              <input
                type="text"
                placeholder="Ex: 045/2026"
                value={novoMemorando}
                onChange={(e) => setNovoMemorando(e.target.value)}
                className="w-full min-h-[38px] px-3 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="novo-proc-combo-edital"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Edital de Referência
              </label>
              <AutocompleteCombobox
                id="novo-proc-combo-edital"
                ariaLabel="Edital de Referência"
                value={novoEdital}
                onChange={(novoValor) => setNovoEdital(novoValor)}
                options={opcoesEditalCombo}
                placeholder="Ex: Concurso 001/2023"
                emptyMessage="Nenhum edital cadastrado com esse termo."
              />
            </div>
            <div>
              <label
                htmlFor="novo-proc-combo-secretaria"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Secretaria Solicitante *
              </label>
              <AutocompleteCombobox
                id="novo-proc-combo-secretaria"
                required
                ariaLabel="Secretaria Solicitante"
                value={novaSecretaria}
                onChange={(novoValor) => setNovaSecretaria(novoValor)}
                options={opcoesSecretariaSolCombo}
                placeholder="Ex: Secretaria Municipal de Saúde"
                emptyMessage="Nenhuma secretaria correspondente."
              />
            </div>
            <div>
              <label
                htmlFor="novo-proc-combo-cargo"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Cargo Solicitado *
              </label>
              <AutocompleteCombobox
                id="novo-proc-combo-cargo"
                ariaLabel="Cargo Solicitado"
                value={
                  opcoesCargo.find((o) => o.id === novoCargoId)?.nome || novoCargoNomeLivre
                }
                onChange={(novoValor, opt) => {
                  const match = opt?.meta
                    ? opcoesCargo.find((o) => o.id === opt.meta)
                    : opcoesCargo.find(
                        (o) =>
                          normalizarTextoEstagio(o.nome) === normalizarTextoEstagio(novoValor)
                      );
                  if (match) {
                    setNovoCargoId(match.id);
                    setNovoCargoNomeLivre('');
                  } else {
                    setNovoCargoId('');
                    setNovoCargoNomeLivre(novoValor);
                  }
                }}
                options={opcoesCargoSolCombo}
                placeholder="Digite ou selecione o cargo..."
                emptyMessage="Nenhum cargo cadastrado com esse nome."
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Qtd. Vagas *
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={novaQtd}
                  onChange={(e) => setNovaQtd(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Provimento
                </label>
                <select
                  value={novoTipoProv}
                  onChange={(e) => setNovoTipoProv(e.target.value as TipoProvimento)}
                  className="w-full min-h-[38px] px-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="efetivo">Efetivo</option>
                  <option value="temporario">Temporário</option>
                  <option value="processo_seletivo">PSS</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Situação Inicial
              </label>
              <select
                value={novoStatusInicial}
                onChange={(e) => setNovoStatusInicial(e.target.value as StatusSolicitacao)}
                className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="aprovada">Aprovada (pronta p/ convocar)</option>
                <option value="aberta">Aberta</option>
                <option value="em_analise">Em análise</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="novo-proc-combo-solicitante"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Solicitante / Chefia
              </label>
              <AutocompleteCombobox
                id="novo-proc-combo-solicitante"
                ariaLabel="Solicitante ou Chefia"
                value={novoSolicitante}
                onChange={(novoValor) => setNovoSolicitante(novoValor)}
                options={opcoesSolicitanteCombo}
                placeholder="Ex: Secretário(a) / Diretor(a)"
                emptyMessage="Nenhum solicitante anterior com esse nome."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Justificativa breve
              </label>
              <input
                type="text"
                placeholder="Ex: Reposição de vacância / aposentadoria"
                value={novaJustificativa}
                onChange={(e) => setNovaJustificativa(e.target.value)}
                className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {itensExtrasNovo.length > 0 && (
              <div className="md:col-span-3 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                <p className="text-xs font-semibold text-slate-700">
                  Cargos adicionados a este Processo/Pleito ({itensExtrasNovo.length}):
                </p>
                <div className="flex flex-wrap gap-2">
                  {itensExtrasNovo.map((it, idx) => (
                    <span
                      key={`${it.cargoId}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
                    >
                      <span className="font-medium">{it.cargoNome}</span>
                      <span className="font-mono text-blue-900">×{it.quantidadeSolicitada}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setItensExtrasNovo((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-rose-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleAdicionarItemExtraNovo}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Incluir mais um cargo neste processo
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMostrarFormNovo(false)}
                  className="min-h-[38px] px-4 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoNovo}
                  className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                >
                  {salvandoNovo && <Loader2 className="w-4 h-4 animate-spin" />}
                  Salvar Processo / Pleito
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Tabela de Histórico de Processos por Secretaria + Remanescentes */}
        <div className="overflow-x-auto border-t border-slate-200 -mx-5 px-5 pt-4">
          {linhasFiltradasOrdenadas.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 space-y-2">
              <p>
                Nenhum processo de secretaria encontrado com os filtros informados.
              </p>
              {temFiltroAtivo && (
                <button
                  type="button"
                  onClick={handleLimparFiltros}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpar todos os filtros
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-3">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAlternarOrdenacaoColuna('secretaria')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors"
                      >
                        <span>Secretaria</span>
                        {renderIconeOrdenacao('secretaria')}
                      </button>
                      <span className="text-slate-300">/</span>
                      <button
                        type="button"
                        onClick={() => handleAlternarOrdenacaoColuna('processo')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors"
                      >
                        <span>Processo</span>
                        {renderIconeOrdenacao('processo')}
                      </button>
                    </div>
                  </th>
                  <th className="py-2.5 px-3">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAlternarOrdenacaoColuna('memorando')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors"
                      >
                        <span>Memorando</span>
                        {renderIconeOrdenacao('memorando')}
                      </button>
                      <span className="text-slate-300">/</span>
                      <button
                        type="button"
                        onClick={() => handleAlternarOrdenacaoColuna('edital')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors"
                      >
                        <span>Edital</span>
                        {renderIconeOrdenacao('edital')}
                      </button>
                    </div>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleAlternarOrdenacaoColuna('cargo')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors"
                    >
                      <span>Cargo Solicitado</span>
                      {renderIconeOrdenacao('cargo')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleAlternarOrdenacaoColuna('solicitadas')}
                      className="inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ml-auto whitespace-nowrap"
                    >
                      <span>Solic. / Atend.</span>
                      {renderIconeOrdenacao('solicitadas')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleAlternarOrdenacaoColuna('remanescentes')}
                      className="inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ml-auto whitespace-nowrap"
                    >
                      <span>Reman. Processo</span>
                      {renderIconeOrdenacao('remanescentes')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleAlternarOrdenacaoColuna('vagas_quadro')}
                      className="inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ml-auto whitespace-nowrap"
                    >
                      <span>Vagas Quadro</span>
                      {renderIconeOrdenacao('vagas_quadro')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleAlternarOrdenacaoColuna('candidatos_restantes')}
                      className="inline-flex items-center justify-end gap-1 hover:text-slate-900 transition-colors ml-auto whitespace-nowrap"
                    >
                      <span>Cand. Restantes</span>
                      {renderIconeOrdenacao('candidatos_restantes')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {linhasFiltradasOrdenadas.map(
                  ({ sol, item, memorando, edital, processo, outrasObs, remProc, stats }) => {
                    const faltaCandidato = remProc > 0 && stats.candidatosRestantes < remProc;
                    const faltaVagaQuadro =
                      remProc > 0 &&
                      stats.vagasLivresQuadro !== null &&
                      stats.vagasLivresQuadro < remProc;

                    return (
                      <tr key={`${sol.id}-${item.id}`} className="hover:bg-slate-50/70 align-top">
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-900 text-xs sm:text-sm inline-flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{sol.secretaria}</span>
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-slate-700">{processo || '—'}</span> ·{' '}
                            <span>{formatarDataBR(sol.dataSolicitacao)}</span> ·
                            <select
                              value={sol.status}
                              disabled={atualizandoStatusSolId === sol.id}
                              onChange={(e) =>
                                void handleAlterarStatusRapido(sol, e.target.value as StatusSolicitacao)
                              }
                              aria-label={`Situação do processo ${sol.protocolo}`}
                              className="text-[11px] font-medium border border-slate-200 rounded px-1.5 py-0.5 bg-white text-slate-700"
                            >
                              {(Object.keys(STATUS_SOL_LABELS) as StatusSolicitacao[]).map((st) => (
                                <option key={st} value={st}>
                                  {STATUS_SOL_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs">
                          <p className="font-mono font-medium text-slate-900">
                            {memorando ? `Memo ${memorando}` : '—'}
                          </p>
                          <p className="text-slate-600 mt-0.5 truncate max-w-[220px]" title={edital || undefined}>
                            {edital || 'Edital não informado'}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-medium text-slate-900 text-xs sm:text-sm">
                            {item.cargoNome}
                          </p>
                          {outrasObs && (
                            <p
                              className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[260px]"
                              title={outrasObs}
                            >
                              {outrasObs}
                            </p>
                          )}
                          {(faltaCandidato || faltaVagaQuadro) && (
                            <p className="text-[11px] text-amber-800 inline-flex items-center gap-1 mt-0.5">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {faltaCandidato
                                ? 'Candidatos insuficientes no edital'
                                : 'Saldo de vagas no quadro inferior ao pedido'}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap">
                          {item.quantidadeSolicitada} / {item.quantidadeAtendida}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs font-bold whitespace-nowrap">
                          <span className={remProc > 0 ? 'text-blue-900' : 'text-emerald-700'}>
                            {remProc}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap">
                          {stats.vagasLivresQuadro !== null ? stats.vagasLivresQuadro : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              stats.candidatosRestantes === 0
                                ? 'text-red-700'
                                : stats.candidatosRestantes < remProc
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }
                          >
                            {stats.candidatosRestantes}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {remProc > 0 && sol.id && item.id ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onAbrirProcessoParaConvocacao({
                                    solicitacaoId: sol.id!,
                                    itemSolicitacaoId: item.id!,
                                    cargoNome: item.cargoNome,
                                  })
                                }
                                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md whitespace-nowrap"
                              >
                                <span>Convocar ({remProc})</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1 whitespace-nowrap">
                                <History className="w-3.5 h-3.5" /> Atendido
                              </span>
                            )}
                            {sol.id && (
                              <>
                                <button
                                  type="button"
                                  title="Editar processo / pleito"
                                  onClick={() => abrirModalEditarProcesso(sol)}
                                  className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-blue-50 rounded"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {confirmExcluirSolId === sol.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={excluindoSolId === sol.id}
                                      onClick={() => void handleExcluirProcesso(sol)}
                                      className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
                                    >
                                      {excluindoSolId === sol.id ? '...' : 'Excluir'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmExcluirSolId(null)}
                                      className="px-1.5 py-1 text-[11px] text-slate-600 bg-slate-100 rounded"
                                    >
                                      Não
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    title="Excluir processo / pleito"
                                    onClick={() => setConfirmExcluirSolId(sol.id!)}
                                    className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  }
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Editar Processo / Pleito */}
      {editSolAlvo && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Editar Processo / Pleito ({editSolAlvo.protocolo})
              </h4>
              <button
                type="button"
                onClick={() => setEditSolAlvo(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSalvarEdicaoProcesso(e)} className="p-5 overflow-y-auto space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Protocolo *</label>
                  <input
                    type="text"
                    required
                    value={formEditSol.protocolo}
                    onChange={(e) => setFormEditSol({ ...formEditSol, protocolo: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Processo SEI / NUP</label>
                  <input
                    type="text"
                    value={formEditSol.seiNup}
                    onChange={(e) => setFormEditSol({ ...formEditSol, seiNup: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Memorando</label>
                  <input
                    type="text"
                    value={formEditSol.memorando}
                    onChange={(e) => setFormEditSol({ ...formEditSol, memorando: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-proc-combo-edital"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Edital de Referência
                  </label>
                  <AutocompleteCombobox
                    id="edit-proc-combo-edital"
                    ariaLabel="Edital de Referência"
                    value={formEditSol.editalCodigo}
                    onChange={(novoValor) =>
                      setFormEditSol({ ...formEditSol, editalCodigo: novoValor })
                    }
                    options={opcoesEditalCombo}
                    placeholder="Digite ou selecione o edital..."
                    emptyMessage="Nenhum edital correspondente."
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-proc-combo-secretaria"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Secretaria *
                  </label>
                  <AutocompleteCombobox
                    id="edit-proc-combo-secretaria"
                    required
                    ariaLabel="Secretaria"
                    value={formEditSol.secretaria}
                    onChange={(novoValor) =>
                      setFormEditSol({ ...formEditSol, secretaria: novoValor })
                    }
                    options={opcoesSecretariaSolCombo}
                    placeholder="Digite ou selecione a secretaria..."
                    emptyMessage="Nenhuma secretaria correspondente."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Situação</label>
                  <select
                    value={formEditSol.status}
                    onChange={(e) =>
                      setFormEditSol({ ...formEditSol, status: e.target.value as StatusSolicitacao })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(STATUS_SOL_LABELS) as StatusSolicitacao[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_SOL_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label
                  htmlFor="edit-proc-combo-solicitante"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Solicitante
                </label>
                <AutocompleteCombobox
                  id="edit-proc-combo-solicitante"
                  ariaLabel="Solicitante"
                  value={formEditSol.solicitante}
                  onChange={(novoValor) =>
                    setFormEditSol({ ...formEditSol, solicitante: novoValor })
                  }
                  options={opcoesSolicitanteCombo}
                  placeholder="Digite ou selecione o solicitante..."
                  emptyMessage="Nenhum solicitante anterior com esse nome."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Justificativa / Observações</label>
                <textarea
                  rows={3}
                  value={formEditSol.justificativa}
                  onChange={(e) => setFormEditSol({ ...formEditSol, justificativa: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditSolAlvo(null)}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoEditSol}
                  className="min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5"
                >
                  {salvandoEditSol ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
