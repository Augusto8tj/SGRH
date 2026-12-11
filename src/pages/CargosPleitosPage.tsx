import React, { useEffect, useState } from 'react';
import { Plus, X, Loader2, AlertTriangle, Trash2, FileText } from 'lucide-react';
import type {
  CargoVaga,
  ItemSolicitacao,
  RegimeCargo,
  SolicitacaoPleito,
  StatusSolicitacao,
  TipoProvimento,
  UsuarioPerfil,
} from '../types/database.ts';
import {
  listarCargosVagas,
  listarItensSolicitacao,
  listarSolicitacoes,
  salvarCargoVaga,
  salvarSolicitacaoComItens,
} from '../services/rhRepository.ts';
import { calcularSaldoCargo, formatarDataBR, hojeISO } from '../services/domainRules.ts';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';

interface CargosPleitosPageProps {
  perfil: UsuarioPerfil;
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

const STATUS_SOLICITACAO: Record<StatusSolicitacao, string> = {
  aberta: 'Aberta',
  em_analise: 'Em análise',
  aprovada: 'Aprovada',
  parcialmente_atendida: 'Parcialmente atendida',
  atendida: 'Atendida',
  arquivada: 'Arquivada',
};

export function CargosPleitosPage({
  perfil,
  onAbrirCentralDocumentos,
  onNotify,
  onContextSummary,
}: CargosPleitosPageProps) {
  const [loading, setLoading] = useState(true);
  const [aba, setAba] = useState<'cargos' | 'pleitos'>('cargos');
  const [cargos, setCargos] = useState<CargoVaga[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoPleito[]>([]);
  const [itensPorSolicitacao, setItensPorSolicitacao] = useState<Record<string, ItemSolicitacao[]>>(
    {}
  );

  const podeEditar =
    perfil.perfil === 'admin_rh' || perfil.perfil === 'operador_concursos';

  // Modal Cargo
  const [modalCargo, setModalCargo] = useState(false);
  const [editCargoId, setEditCargoId] = useState<string | undefined>(undefined);
  const [cargoForm, setCargoForm] = useState({
    codigo: '',
    nome: '',
    totalVagas: '10',
    vagasOcupadas: '0',
    nivelEscolaridade: 'Médio',
    regime: 'estatutario' as RegimeCargo,
    cargaHorariaSemanal: '40',
    exigeConselho: false,
    ativo: true,
  });
  const [salvandoCargo, setSalvandoCargo] = useState(false);

  // Modal Pleito
  const [modalPleito, setModalPleito] = useState(false);
  const [pleitoForm, setPleitoForm] = useState({
    protocolo: '',
    seiNup: '',
    secretaria: '',
    solicitante: '',
    justificativa: '',
    dataSolicitacao: hojeISO(),
    status: 'aberta' as StatusSolicitacao,
  });
  const [itensForm, setItensForm] = useState<
    Array<{ cargoId: string; cargoNome: string; quantidadeSolicitada: number; tipoProvimento: TipoProvimento }>
  >([]);
  const [salvandoPleito, setSalvandoPleito] = useState(false);

  async function carregar() {
    setLoading(true);
    try {
      const [crgs, sols] = await Promise.all([
        listarCargosVagas(300),
        listarSolicitacoes(
          perfil.perfil === 'consulta_secretaria' ? perfil.secretaria : undefined,
          150
        ),
      ]);
      setCargos(crgs);
      setSolicitacoes(sols);

      // Carrega itens das solicitações abertas/ativas para o cálculo real de Saldo Futuro
      const pendentes = sols.filter((s) => s.status !== 'atendida' && s.status !== 'arquivada');
      const entries = await Promise.all(
        pendentes.slice(0, 30).map(async (s) => {
          const itens = s.id ? await listarItensSolicitacao(s.id) : [];
          return [s.id || '', itens] as const;
        })
      );
      const map: Record<string, ItemSolicitacao[]> = {};
      for (const [id, itens] of entries) {
        if (id) map[id] = itens;
      }
      setItensPorSolicitacao(map);

      onContextSummary(
        `Tela Cargos e Pleitos com ${crgs.length} cargos no quadro e ${sols.length} solicitações de secretarias.`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar quadro de vagas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, [perfil.uid]);

  const todosItensPendentes = Object.values(itensPorSolicitacao).flat();

  function abrirNovoCargo() {
    setEditCargoId(undefined);
    setCargoForm({
      codigo: '',
      nome: '',
      totalVagas: '10',
      vagasOcupadas: '0',
      nivelEscolaridade: 'Médio',
      regime: 'estatutario',
      cargaHorariaSemanal: '40',
      exigeConselho: false,
      ativo: true,
    });
    setModalCargo(true);
  }

  function abrirEditarCargo(c: CargoVaga) {
    setEditCargoId(c.id);
    setCargoForm({
      codigo: c.codigo,
      nome: c.nome,
      totalVagas: String(c.totalVagas),
      vagasOcupadas: String(c.vagasOcupadas),
      nivelEscolaridade: c.nivelEscolaridade || '',
      regime: c.regime,
      cargaHorariaSemanal: c.cargaHorariaSemanal ? String(c.cargaHorariaSemanal) : '40',
      exigeConselho: Boolean(c.exigeConselho),
      ativo: c.ativo,
    });
    setModalCargo(true);
  }

  async function handleSalvarCargo(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoCargo(true);
    try {
      await salvarCargoVaga(
        {
          codigo: cargoForm.codigo,
          nome: cargoForm.nome,
          totalVagas: Number(cargoForm.totalVagas) || 0,
          vagasOcupadas: Number(cargoForm.vagasOcupadas) || 0,
          nivelEscolaridade: cargoForm.nivelEscolaridade || undefined,
          regime: cargoForm.regime,
          cargaHorariaSemanal: Number(cargoForm.cargaHorariaSemanal) || undefined,
          exigeConselho: cargoForm.exigeConselho,
          ativo: cargoForm.ativo,
        },
        editCargoId
      );
      setModalCargo(false);
      onNotify('sucesso', `Cargo "${cargoForm.nome}" salvo no quadro oficial.`);
      await carregar();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar cargo.');
    } finally {
      setSalvandoCargo(false);
    }
  }

  function abrirNovoPleito() {
    setPleitoForm({
      protocolo: `PL-${new Date().getFullYear()}-${String(solicitacoes.length + 1).padStart(3, '0')}`,
      seiNup: '',
      secretaria: '',
      solicitante: '',
      justificativa: '',
      dataSolicitacao: hojeISO(),
      status: 'aberta',
    });
    const primeiroCargo = cargos[0];
    setItensForm(
      primeiroCargo?.id
        ? [
            {
              cargoId: primeiroCargo.id,
              cargoNome: primeiroCargo.nome,
              quantidadeSolicitada: 1,
              tipoProvimento: 'efetivo',
            },
          ]
        : []
    );
    setModalPleito(true);
  }

  async function handleSalvarPleito(e: React.FormEvent) {
    e.preventDefault();
    if (itensForm.length === 0) {
      onNotify('erro', 'Adicione ao menos um cargo ao pleito da secretaria.');
      return;
    }
    setSalvandoPleito(true);
    try {
      await salvarSolicitacaoComItens({
        cabecalho: {
          protocolo: pleitoForm.protocolo,
          seiNup: pleitoForm.seiNup || undefined,
          secretaria: pleitoForm.secretaria,
          solicitante: pleitoForm.solicitante || undefined,
          justificativa: pleitoForm.justificativa || undefined,
          dataSolicitacao: pleitoForm.dataSolicitacao,
          status: pleitoForm.status,
        },
        itens: itensForm.map((it) => ({
          cargoId: it.cargoId,
          cargoNome: it.cargoNome,
          quantidadeSolicitada: it.quantidadeSolicitada,
          quantidadeAtendida: 0,
          tipoProvimento: it.tipoProvimento,
        })),
      });
      setModalPleito(false);
      onNotify('sucesso', `Pleito ${pleitoForm.protocolo} registrado e saldo futuro recalculado.`);
      await carregar();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar pleito.');
    } finally {
      setSalvandoPleito(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setAba('cargos')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              aba === 'cargos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Quadro de Cargos ({cargos.length})
          </button>
          <button
            type="button"
            onClick={() => setAba('pleitos')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              aba === 'pleitos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Solicitações / Pleitos ({solicitacoes.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onAbrirCentralDocumentos && (
            <button
              type="button"
              onClick={() =>
                onAbrirCentralDocumentos({
                  categoria: aba === 'pleitos' ? 'convocacao_memorandos' : 'cartas_checklists',
                  origemLabel: aba === 'pleitos' ? 'Pleitos de Secretarias' : 'Quadro de Cargos',
                })
              }
              className="min-h-[40px] px-3.5 py-2 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-sm font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              Central de Documentos
            </button>
          )}
          {podeEditar && (
            <>
              {aba === 'cargos' ? (
                <button
                  type="button"
                  onClick={abrirNovoCargo}
                  className="min-h-[40px] px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Novo cargo
                </button>
              ) : (
                <button
                  type="button"
                  onClick={abrirNovoPleito}
                  className="min-h-[40px] px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Nova solicitação
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {aba === 'cargos' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Código / Cargo</th>
                  <th className="py-3 px-4">Regime · Escolaridade</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Ocupadas</th>
                  <th className="py-3 px-4 text-right">Vagas Atuais</th>
                  <th className="py-3 px-4 text-right">Pleitos Pend.</th>
                  <th className="py-3 px-4 text-right">Saldo Futuro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Carregando quadro de cargos...
                    </td>
                  </tr>
                ) : cargos.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Nenhum cargo cadastrado ainda. Clique em "Novo cargo" ou importe a tabela do
                      Access.
                    </td>
                  </tr>
                ) : (
                  cargos.map((c) => {
                    const itensCargo = todosItensPendentes.filter(
                      (i) => i.cargoId === c.id || i.cargoNome === c.nome
                    );
                    const saldo = calcularSaldoCargo(c, itensCargo);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            disabled={!podeEditar}
                            onClick={() => abrirEditarCargo(c)}
                            className="font-medium text-slate-900 hover:text-blue-900 text-left disabled:hover:text-slate-900"
                          >
                            {c.nome}
                          </button>
                          <p className="text-xs font-mono text-slate-500">{c.codigo}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {c.regime} {c.nivelEscolaridade ? `· ${c.nivelEscolaridade}` : ''}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {c.totalVagas}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {c.vagasOcupadas}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-medium text-slate-900 tabular-nums">
                          {saldo.vagosAtuais}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-600 tabular-nums">
                          {saldo.totalSolicitadoPendente}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                            saldo.alertaDeficit ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 justify-end">
                            {saldo.alertaDeficit && <AlertTriangle className="w-3.5 h-3.5" />}
                            {saldo.saldoFuturo}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Protocolo / SEI</th>
                  <th className="py-3 px-4">Secretaria</th>
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4 text-right">Qtd. Solicitada</th>
                  <th className="py-3 px-4">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {solicitacoes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Nenhuma solicitação de secretaria registrada.
                    </td>
                  </tr>
                ) : (
                  solicitacoes.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-mono font-medium text-slate-900">{s.protocolo}</p>
                        {s.seiNup && (
                          <p className="text-xs font-mono text-slate-500">SEI {s.seiNup}</p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-slate-900">{s.secretaria}</p>
                        {s.solicitante && (
                          <p className="text-xs text-slate-500">{s.solicitante}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                        {formatarDataBR(s.dataSolicitacao)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {s.totalSolicitado}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-blue-900">
                        {STATUS_SOLICITACAO[s.status]}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Cargo */}
      {modalCargo && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editCargoId ? 'Editar Cargo' : 'Cadastrar Cargo no Quadro'}
              </h2>
              <button
                type="button"
                onClick={() => setModalCargo(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSalvarCargo} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Código *</label>
                  <input
                    required
                    value={cargoForm.codigo}
                    onChange={(e) => setCargoForm({ ...cargoForm, codigo: e.target.value })}
                    placeholder="Ex: AAE-01"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Regime *</label>
                  <select
                    value={cargoForm.regime}
                    onChange={(e) =>
                      setCargoForm({ ...cargoForm, regime: e.target.value as RegimeCargo })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="estatutario">Estatutário</option>
                    <option value="temporario">Temporário</option>
                    <option value="comissionado">Comissionado</option>
                    <option value="celetista">Celetista</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome oficial do cargo *
                  </label>
                  <input
                    required
                    value={cargoForm.nome}
                    onChange={(e) => setCargoForm({ ...cargoForm, nome: e.target.value })}
                    placeholder="Ex: AGENTE DE APOIO EDUCACIONAL"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Total de vagas (Lei) *
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={cargoForm.totalVagas}
                    onChange={(e) => setCargoForm({ ...cargoForm, totalVagas: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Vagas ocupadas *
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={cargoForm.vagasOcupadas}
                    onChange={(e) => setCargoForm({ ...cargoForm, vagasOcupadas: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Escolaridade
                  </label>
                  <input
                    value={cargoForm.nivelEscolaridade}
                    onChange={(e) =>
                      setCargoForm({ ...cargoForm, nivelEscolaridade: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Carga horária semanal
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={cargoForm.cargaHorariaSemanal}
                    onChange={(e) =>
                      setCargoForm({ ...cargoForm, cargaHorariaSemanal: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalCargo(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoCargo}
                  className="px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2"
                >
                  {salvandoCargo && <Loader2 className="w-4 h-4 animate-spin" />}
                  Salvar cargo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nova Solicitação / Pleito */}
      {modalPleito && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">
                Registrar Pleito de Secretaria
              </h2>
              <button
                type="button"
                onClick={() => setModalPleito(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSalvarPleito} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Protocolo *
                  </label>
                  <input
                    required
                    value={pleitoForm.protocolo}
                    onChange={(e) => setPleitoForm({ ...pleitoForm, protocolo: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Processo SEI (NUP)
                  </label>
                  <input
                    value={pleitoForm.seiNup}
                    onChange={(e) => setPleitoForm({ ...pleitoForm, seiNup: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Secretaria Requisitante *
                  </label>
                  <input
                    required
                    value={pleitoForm.secretaria}
                    onChange={(e) => setPleitoForm({ ...pleitoForm, secretaria: e.target.value })}
                    placeholder="Ex: Secretaria Municipal de Educação"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Data *</label>
                  <input
                    required
                    type="date"
                    value={pleitoForm.dataSolicitacao}
                    onChange={(e) =>
                      setPleitoForm({ ...pleitoForm, dataSolicitacao: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Cargos solicitados neste pleito
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const cg = cargos[0];
                      if (!cg?.id) {
                        onNotify('info', 'Cadastre ao menos um cargo antes de montar o pleito.');
                        return;
                      }
                      setItensForm((prev) => [
                        ...prev,
                        {
                          cargoId: cg.id!,
                          cargoNome: cg.nome,
                          quantidadeSolicitada: 1,
                          tipoProvimento: 'efetivo',
                        },
                      ]);
                    }}
                    className="text-xs font-medium text-blue-900 hover:underline"
                  >
                    + Adicionar cargo
                  </button>
                </div>

                {itensForm.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={item.cargoId}
                      onChange={(e) => {
                        const found = cargos.find((c) => c.id === e.target.value);
                        if (!found?.id) return;
                        setItensForm((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, cargoId: found.id!, cargoNome: found.nome } : it
                          )
                        );
                      }}
                      className="col-span-6 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {cargos.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={item.quantidadeSolicitada}
                      onChange={(e) =>
                        setItensForm((prev) =>
                          prev.map((it, i) =>
                            i === idx
                              ? { ...it, quantidadeSolicitada: Math.max(1, Number(e.target.value)) }
                              : it
                          )
                        )
                      }
                      className="col-span-2 px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                    <select
                      value={item.tipoProvimento}
                      onChange={(e) =>
                        setItensForm((prev) =>
                          prev.map((it, i) =>
                            i === idx
                              ? { ...it, tipoProvimento: e.target.value as TipoProvimento }
                              : it
                          )
                        )
                      }
                      className="col-span-3 px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="efetivo">Efetivo</option>
                      <option value="temporario">Temporário</option>
                      <option value="processo_seletivo">PSS</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setItensForm((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 p-2 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalPleito(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoPleito}
                  className="px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2"
                >
                  {salvandoPleito && <Loader2 className="w-4 h-4 animate-spin" />}
                  Registrar pleito
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
