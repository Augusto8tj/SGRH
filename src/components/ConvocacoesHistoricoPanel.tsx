import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  History,
  Loader2,
  Plus,
  Search,
  UserCheck,
  UserX,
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
import { salvarSolicitacaoComItens } from '../services/rhRepository.ts';
import {
  inferirListaOrigemCandidato,
  registrarRetornoConvocacao,
  SIGLA_LISTA_CONVOCACAO,
  type SolicitacaoComItens,
} from '../services/convocacaoEngine.ts';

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
  const [salvandoId, setSalvandoId] = useState<string | null>(null);
  const [obsNota, setObsNota] = useState<Record<string, string>>({});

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
      if (!termo) return true;
      return (
        c.nome.toLowerCase().includes(termo) ||
        c.cargoNome.toLowerCase().includes(termo) ||
        (c.seiNup || '').toLowerCase().includes(termo) ||
        (c.processoSolicitacao || '').toLowerCase().includes(termo) ||
        (c.eventoComparecimento || '').toLowerCase().includes(termo)
      );
    });
  }, [convocadosHistorico, busca, filtroStatus, filtroSecretaria]);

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
                <th className="py-2.5 px-3">Evento (Dia e Hora)</th>
                <th className="py-2.5 px-3">Secretaria / Processo</th>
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
                  const ultimaLinhaObs = (cand.observacoes || '')
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean)
                    .slice(-1)[0];
                  const precisaReposicao =
                    cand.status === 'nao_compareceu' || cand.status === 'desistente';

                  return (
                    <tr key={cand.id || cand.cpf} className="hover:bg-slate-50/70 align-top">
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
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 tabular-nums">
                        <p className="font-medium text-slate-900">
                          {cand.eventoComparecimento || 'Sem evento registrado'}
                        </p>
                        {cand.numeracaoConvocacao && (
                          <p className="text-slate-500">Publ. {cand.numeracaoConvocacao}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700">
                        <p className="font-medium text-slate-900">
                          {cand.secretariaDestino || 'Não vinculada'}
                        </p>
                        <p className="text-slate-500 font-mono">
                          {cand.seiNup || cand.processoSolicitacao || '-'}
                        </p>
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
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

export function ProcessosSecretariaPanel({
  solicitacoes,
  cargos,
  candidatos,
  editalSelecionado,
  onReload,
  onAbrirProcessoParaConvocacao,
  onNotify,
}: ProcessosSecretariaPanelProps) {
  const [filtroSecretaria, setFiltroSecretaria] = useState('');
  const [somenteRemanescentes, setSomenteRemanescentes] = useState(false);
  const [mostrarFormNovo, setMostrarFormNovo] = useState(false);
  const [salvandoNovo, setSalvandoNovo] = useState(false);

  // Campos de criação rápida de Processo de Secretaria
  const [novoProtocolo, setNovoProtocolo] = useState('');
  const [novoSei, setNovoSei] = useState('');
  const [novaSecretaria, setNovaSecretaria] = useState('');
  const [novoSolicitante, setNovoSolicitante] = useState('');
  const [novoCargoId, setNovoCargoId] = useState('');
  const [novoCargoNomeLivre, setNovoCargoNomeLivre] = useState('');
  const [novaQtd, setNovaQtd] = useState(1);
  const [novoTipoProv, setNovoTipoProv] = useState<TipoProvimento>('efetivo');
  const [novaJustificativa, setNovaJustificativa] = useState('');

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
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [cargos, candidatos]);

  const secretarias = useMemo(() => {
    const set = new Set<string>();
    for (const s of solicitacoes) {
      if (s.secretaria?.trim()) set.add(s.secretaria.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [solicitacoes]);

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

  const processosFiltrados = useMemo(() => {
    return solicitacoes.filter((sol) => {
      if (filtroSecretaria && sol.secretaria.trim() !== filtroSecretaria) return false;
      if (somenteRemanescentes) {
        const temPendencia = sol.itens.some((it) => it.quantidadeSolicitada > it.quantidadeAtendida);
        if (!temPendencia) return false;
      }
      return true;
    });
  }, [solicitacoes, filtroSecretaria, somenteRemanescentes]);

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

  async function handleCriarProcesso(e: React.FormEvent) {
    e.preventDefault();
    const cargoEscolhido = opcoesCargo.find((o) => o.id === novoCargoId);
    const cargoNomeFinal = cargoEscolhido?.nome || novoCargoNomeLivre.trim();
    const cargoIdFinal =
      cargoEscolhido?.id ||
      `cargo_${cargoNomeFinal.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'avulso'}`;

    if (!novoProtocolo.trim() || !novaSecretaria.trim() || !cargoNomeFinal) {
      onNotify('erro', 'Informe protocolo/processo, secretaria solicitante e cargo.');
      return;
    }

    setSalvandoNovo(true);
    try {
      await salvarSolicitacaoComItens({
        cabecalho: {
          protocolo: novoProtocolo.trim(),
          seiNup: novoSei.trim() || novoProtocolo.trim(),
          secretaria: novaSecretaria.trim(),
          solicitante: novoSolicitante.trim() || undefined,
          justificativa: novaJustificativa.trim() || undefined,
          dataSolicitacao: hojeISO(),
          status: 'aprovada',
        },
        itens: [
          {
            cargoId: cargoIdFinal,
            cargoNome: cargoNomeFinal,
            quantidadeSolicitada: Math.max(1, Math.round(novaQtd)),
            quantidadeAtendida: 0,
            tipoProvimento: novoTipoProv,
          },
        ],
      });
      setNovoProtocolo('');
      setNovoSei('');
      setNovaSecretaria('');
      setNovoSolicitante('');
      setNovoCargoId('');
      setNovoCargoNomeLivre('');
      setNovaQtd(1);
      setNovaJustificativa('');
      setMostrarFormNovo(false);
      onNotify('sucesso', 'Processo da secretaria registrado e pronto para vincular convocações.');
      await onReload();
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao registrar processo da secretaria.'
      );
    } finally {
      setSalvandoNovo(false);
    }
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

      {/* Barra de ações + Novo Processo */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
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

          <button
            type="button"
            onClick={() => setMostrarFormNovo((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{mostrarFormNovo ? 'Fechar formulário' : 'Registrar Processo de Secretaria'}</span>
          </button>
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
                Secretaria Solicitante *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Secretaria Municipal de Saúde"
                value={novaSecretaria}
                onChange={(e) => setNovaSecretaria(e.target.value)}
                className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cargo Solicitado *
              </label>
              <select
                value={novoCargoId}
                onChange={(e) => setNovoCargoId(e.target.value)}
                className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Selecionar cargo cadastrado...</option>
                {opcoesCargo.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome}
                  </option>
                ))}
              </select>
              {!novoCargoId && (
                <input
                  type="text"
                  placeholder="Ou digite o nome do cargo"
                  value={novoCargoNomeLivre}
                  onChange={(e) => setNovoCargoNomeLivre(e.target.value)}
                  className="w-full mt-1.5 min-h-[34px] px-3 text-xs border border-slate-300 rounded-lg"
                />
              )}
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
                Solicitante / Justificativa breve
              </label>
              <input
                type="text"
                placeholder="Ex: Reposição de vacância / aposentadoria"
                value={novaJustificativa}
                onChange={(e) => setNovaJustificativa(e.target.value)}
                className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="md:col-span-3 flex justify-end gap-2 pt-2">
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
                Salvar Processo
              </button>
            </div>
          </form>
        )}

        {/* Tabela de Histórico de Processos por Secretaria + Remanescentes */}
        <div className="overflow-x-auto border-t border-slate-200 -mx-5 px-5 pt-4">
          {processosFiltrados.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Nenhum processo de secretaria registrado com esses filtros. Clique em{' '}
              <strong>Registrar Processo de Secretaria</strong> acima para começar o histórico.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-3">Secretaria / Processo</th>
                  <th className="py-2.5 px-3">Cargo Solicitado</th>
                  <th className="py-2.5 px-3 text-right">Solic. / Atend.</th>
                  <th className="py-2.5 px-3 text-right">Reman. Processo</th>
                  <th className="py-2.5 px-3 text-right">Vagas Quadro</th>
                  <th className="py-2.5 px-3 text-right">Cand. Restantes</th>
                  <th className="py-2.5 px-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {processosFiltrados.flatMap((sol) =>
                  sol.itens.map((item) => {
                    const remProc = Math.max(0, item.quantidadeSolicitada - item.quantidadeAtendida);
                    const stats = calcularRemanescentesCargo(item.cargoNome);
                    const faltaCandidato = remProc > 0 && stats.candidatosRestantes < remProc;
                    const faltaVagaQuadro =
                      remProc > 0 &&
                      stats.vagasLivresQuadro !== null &&
                      stats.vagasLivresQuadro < remProc;

                    return (
                      <tr key={`${sol.id}-${item.id}`} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-900 text-xs sm:text-sm inline-flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{sol.secretaria}</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            <span className="font-mono">{sol.seiNup || sol.protocolo}</span> ·{' '}
                            {formatarDataBR(sol.dataSolicitacao)} ·{' '}
                            {STATUS_SOL_LABELS[sol.status] || sol.status}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-medium text-slate-900 text-xs sm:text-sm">
                            {item.cargoNome}
                          </p>
                          {(faltaCandidato || faltaVagaQuadro) && (
                            <p className="text-[11px] text-amber-800 inline-flex items-center gap-1 mt-0.5">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {faltaCandidato
                                ? 'Candidatos insuficientes no edital'
                                : 'Saldo de vagas no quadro inferior ao pedido'}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-700">
                          {item.quantidadeSolicitada} / {item.quantidadeAtendida}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs font-bold">
                          <span className={remProc > 0 ? 'text-blue-900' : 'text-emerald-700'}>
                            {remProc}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-700">
                          {stats.vagasLivresQuadro !== null ? stats.vagasLivresQuadro : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs font-semibold">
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
                            <span className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1">
                              <History className="w-3.5 h-3.5" /> Atendido
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
