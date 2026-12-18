import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Briefcase,
  Check,
  CheckSquare,
  Edit3,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Square,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CargoVaga,
  ItemSolicitacao,
  RegimeCargo,
  SolicitacaoPleito,
  UsuarioPerfil,
} from '../types/database.ts';
import {
  excluirCargoVaga,
  excluirCargosVagasEmLote,
  listarCargosVagas,
  listarItensSolicitacao,
  listarSolicitacoes,
  salvarCargoVaga,
} from '../services/rhRepository.ts';
import { formatarMoedaBRL } from '../services/domainRules.ts';
import {
  AutocompleteCombobox,
  type AutocompleteOption,
} from './AutocompleteCombobox.tsx';
import { normalizarTextoEstagio } from '../services/estagiosNormalizer.ts';

interface ConfigCargosVagasTabProps {
  perfil: UsuarioPerfil;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

const REGIME_LABELS: Record<RegimeCargo, string> = {
  estatutario: 'Estatutário',
  temporario: 'Temporário',
  comissionado: 'Comissionado',
  celetista: 'Celetista',
};

function calcularSaldoVagasTabela(totalVagas: number, vagasOcupadas: number, pendentes: number) {
  const saldoAtual = (Number(totalVagas) || 0) - (Number(vagasOcupadas) || 0);
  return {
    saldoAtual,
    saldoFuturo: saldoAtual - (Number(pendentes) || 0),
  };
}

function parseSalarioSimples(raw: string): number {
  const limpo = (raw || '').replace(/[^\d.,]/g, '').trim();
  if (!limpo) return 0;
  let normalizado = limpo;
  if (limpo.includes(',')) {
    normalizado = limpo.replace(/\./g, '').replace(',', '.');
  } else if (limpo.includes('.')) {
    const partes = limpo.split('.');
    const ultima = partes[partes.length - 1];
    if (partes.length === 2 && ultima.length <= 2) {
      normalizado = limpo;
    } else {
      normalizado = limpo.replace(/\./g, '');
    }
  }
  const num = Number(normalizado);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

function formatarSalarioEntrada(valor?: number): string {
  const n = Number(valor) || 0;
  if (n <= 0) return '';
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const EMPTY_FORM_CARGO = {
  codigo: '',
  nome: '',
  totalVagas: 1,
  vagasOcupadas: 0,
  nivelEscolaridade: 'Ensino Médio',
  regime: 'estatutario' as RegimeCargo,
  cargaHorariaSemanal: 40,
  salarioTexto: '',
  exigeConselho: false,
  ativo: true,
};

interface QuickEditRow {
  totalVagas: number;
  vagasOcupadas: number;
  cargaHorariaSemanal: number;
  salarioTexto: string;
  ativo: boolean;
}

export function ConfigCargosVagasTab({ perfil, onNotify }: ConfigCargosVagasTabProps) {
  const podeEditar =
    perfil.perfil === 'admin_rh' ||
    perfil.perfil === 'operador_concursos' ||
    perfil.nivel === 'ADMIN';

  const [loading, setLoading] = useState(true);
  const [cargos, setCargos] = useState<CargoVaga[]>([]);
  const [pleitosPendentesPorCargo, setPleitosPendentesPorCargo] = useState<Record<string, number>>({});

  // Filtros
  const [busca, setBusca] = useState('');
  const [filtroRegime, setFiltroRegime] = useState<'todos' | RegimeCargo>('todos');
  const [filtroAtivo, setFiltroAtivo] = useState<'ativos' | 'inativos' | 'todos'>('ativos');

  // Edição rápida em formato planilha
  const [modoPlanilha, setModoPlanilha] = useState(false);
  const [rascunhoPlanilha, setRascunhoPlanilha] = useState<Record<string, QuickEditRow>>({});
  const [alteradosIds, setAlteradosIds] = useState<Set<string>>(new Set());
  const [salvandoPlanilha, setSalvandoPlanilha] = useState(false);

  // Modal Criar/Editar Cargo
  const [modalAberto, setModalAberto] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [form, setForm] = useState(EMPTY_FORM_CARGO);
  const [salvando, setSalvando] = useState(false);

  // Confirmação inline de exclusão (unitária e em lote)
  const [confirmExcluirId, setConfirmExcluirId] = useState<string | null>(null);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [selecionadosIds, setSelecionadosIds] = useState<Set<string>>(new Set());
  const [confirmExcluirLote, setConfirmExcluirLote] = useState(false);
  const [excluindoLote, setExcluindoLote] = useState(false);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);

  // Edição inline rápida de salário direto na tabela (sem precisar abrir modal ou modo planilha)
  const [editSalarioInlineId, setEditSalarioInlineId] = useState<string | null>(null);
  const [editSalarioInlineValor, setEditSalarioInlineValor] = useState('');
  const [salvandoSalarioInlineId, setSalvandoSalarioInlineId] = useState<string | null>(null);

  const opcoesEscolaridadeCombo = useMemo<AutocompleteOption[]>(() => {
    const padroes = [
      'Alfabetizado',
      'Ensino Fundamental Incompleto',
      'Ensino Fundamental Completo',
      'Ensino Médio Completo',
      'Ensino Médio Técnico',
      'Ensino Superior Completo',
      'Ensino Superior + Pós-Graduação',
    ];
    const mapa = new Map<string, { label: string; qtd: number }>();
    for (const p of padroes) {
      mapa.set(normalizarTextoEstagio(p), { label: p, qtd: 0 });
    }
    for (const cg of cargos) {
      const val = (cg.nivelEscolaridade || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      const atual = mapa.get(k);
      if (atual) atual.qtd++;
      else mapa.set(k, { label: val, qtd: 1 });
    }
    return Array.from(mapa.values())
      .map((item) => ({
        value: item.label,
        sublabel: item.qtd > 0 ? `${item.qtd} cargo(s) cadastrado(s)` : 'Escolaridade padrão',
        prioritario: item.qtd > 0,
      }))
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [cargos]);

  async function carregar(forceRefresh = false) {
    setLoading(true);
    try {
      const [cgs, sols] = await Promise.all([
        listarCargosVagas(500, forceRefresh),
        listarSolicitacoes(undefined, 300, forceRefresh),
      ]);
      setCargos(cgs);

      const abertas: SolicitacaoPleito[] = sols.filter(
        (s) => s.status !== 'atendida' && s.status !== 'arquivada'
      );
      const itensArrays = await Promise.all(
        abertas.map((s) => (s.id ? listarItensSolicitacao(s.id) : Promise.resolve([])))
      );
      const mapaPend: Record<string, number> = {};
      itensArrays.flat().forEach((it: ItemSolicitacao) => {
        const pend = Math.max(0, (it.quantidadeSolicitada || 0) - (it.quantidadeAtendida || 0));
        if (pend > 0 && it.cargoId) {
          mapaPend[it.cargoId] = (mapaPend[it.cargoId] || 0) + pend;
        }
      });
      setPleitosPendentesPorCargo(mapaPend);

      const rasc: Record<string, QuickEditRow> = {};
      for (const c of cgs) {
        if (!c.id) continue;
        rasc[c.id] = {
          totalVagas: Number(c.totalVagas) || 0,
          vagasOcupadas: Number(c.vagasOcupadas) || 0,
          cargaHorariaSemanal: Number(c.cargaHorariaSemanal) || 40,
          salarioTexto: formatarSalarioEntrada(c.salarioBase),
          ativo: c.ativo !== false,
        };
      }
      setRascunhoPlanilha(rasc);
      setAlteradosIds(new Set());
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar quadro de cargos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  const cargosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return cargos.filter((c) => {
      if (filtroAtivo === 'ativos' && c.ativo === false) return false;
      if (filtroAtivo === 'inativos' && c.ativo !== false) return false;
      if (filtroRegime !== 'todos' && c.regime !== filtroRegime) return false;
      if (!q) return true;
      return (
        c.nome.toLowerCase().includes(q) ||
        (c.codigo || '').toLowerCase().includes(q) ||
        (c.nivelEscolaridade || '').toLowerCase().includes(q)
      );
    });
  }, [cargos, busca, filtroRegime, filtroAtivo]);

  const idsVisiveisSelecionaveis = useMemo(
    () => cargosFiltrados.map((c) => c.id).filter((id): id is string => Boolean(id)),
    [cargosFiltrados]
  );

  const qtdVisiveisSelecionados = useMemo(
    () => idsVisiveisSelecionaveis.filter((id) => selecionadosIds.has(id)).length,
    [idsVisiveisSelecionaveis, selecionadosIds]
  );

  const todosVisiveisSelecionados =
    idsVisiveisSelecionaveis.length > 0 &&
    qtdVisiveisSelecionados === idsVisiveisSelecionaveis.length;

  const algunsVisiveisSelecionados =
    qtdVisiveisSelecionados > 0 && !todosVisiveisSelecionados;

  const selecionadosComPleitos = useMemo(() => {
    let qtd = 0;
    selecionadosIds.forEach((id) => {
      if ((pleitosPendentesPorCargo[id] || 0) > 0) qtd++;
    });
    return qtd;
  }, [selecionadosIds, pleitosPendentesPorCargo]);

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = algunsVisiveisSelecionados;
    }
  }, [algunsVisiveisSelecionados]);

  useEffect(() => {
    const idsExistentes = new Set(cargos.map((c) => c.id).filter(Boolean));
    setSelecionadosIds((prev) => {
      let alterou = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (idsExistentes.has(id)) next.add(id);
        else alterou = true;
      });
      return alterou ? next : prev;
    });
  }, [cargos]);

  useEffect(() => {
    if (selecionadosIds.size === 0 && confirmExcluirLote) {
      setConfirmExcluirLote(false);
    }
  }, [selecionadosIds, confirmExcluirLote]);

  const kpis = useMemo(() => {
    const ativos = cargos.filter((c) => c.ativo !== false);
    let totalLei = 0;
    let totalOcup = 0;
    let totalPend = 0;
    for (const c of ativos) {
      totalLei += Number(c.totalVagas) || 0;
      totalOcup += Number(c.vagasOcupadas) || 0;
      if (c.id) totalPend += pleitosPendentesPorCargo[c.id] || 0;
    }
    const saldoAtual = totalLei - totalOcup;
    const saldoFuturo = saldoAtual - totalPend;
    return {
      totalCargos: ativos.length,
      totalLei,
      totalOcup,
      saldoAtual,
      totalPend,
      saldoFuturo,
    };
  }, [cargos, pleitosPendentesPorCargo]);

  function abrirNovo() {
    setEditId(undefined);
    setForm(EMPTY_FORM_CARGO);
    setModalAberto(true);
  }

  function abrirEditar(c: CargoVaga) {
    setEditId(c.id);
    setForm({
      codigo: c.codigo || '',
      nome: c.nome || '',
      totalVagas: Number(c.totalVagas) || 0,
      vagasOcupadas: Number(c.vagasOcupadas) || 0,
      nivelEscolaridade: c.nivelEscolaridade || '',
      regime: c.regime || 'estatutario',
      cargaHorariaSemanal: Number(c.cargaHorariaSemanal) || 40,
      salarioTexto: formatarSalarioEntrada(c.salarioBase),
      exigeConselho: Boolean(c.exigeConselho),
      ativo: c.ativo !== false,
    });
    setModalAberto(true);
  }

  async function handleSalvarSalarioInline(c: CargoVaga) {
    if (!c.id) return;
    const novoSalario = parseSalarioSimples(editSalarioInlineValor);
    const salarioAtual = Number(c.salarioBase) || 0;
    if (novoSalario === salarioAtual) {
      setEditSalarioInlineId(null);
      return;
    }
    setSalvandoSalarioInlineId(c.id);
    try {
      await salvarCargoVaga(
        {
          codigo: c.codigo,
          nome: c.nome,
          totalVagas: Number(c.totalVagas) || 0,
          vagasOcupadas: Number(c.vagasOcupadas) || 0,
          nivelEscolaridade: c.nivelEscolaridade,
          regime: c.regime,
          cargaHorariaSemanal: Number(c.cargaHorariaSemanal) || undefined,
          salarioBase: novoSalario > 0 ? novoSalario : undefined,
          exigeConselho: c.exigeConselho,
          ativo: c.ativo !== false,
        },
        c.id
      );
      setCargos((prev) =>
        prev.map((item) =>
          item.id === c.id
            ? { ...item, salarioBase: novoSalario > 0 ? novoSalario : undefined }
            : item
        )
      );
      setRascunhoPlanilha((prev) =>
        prev[c.id!]
          ? {
              ...prev,
              [c.id!]: {
                ...prev[c.id!],
                salarioTexto: formatarSalarioEntrada(novoSalario),
              },
            }
          : prev
      );
      setEditSalarioInlineId(null);
      onNotify(
        'sucesso',
        novoSalario > 0
          ? `Salário de "${c.nome}" atualizado para ${formatarMoedaBRL(novoSalario)}.`
          : `Salário de "${c.nome}" limpo.`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao atualizar salário.');
    } finally {
      setSalvandoSalarioInlineId(null);
    }
  }

  async function handleSalvarModal(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nome.trim()) {
      onNotify('erro', 'Informe o nome do cargo.');
      return;
    }
    const salarioNum = parseSalarioSimples(form.salarioTexto);
    setSalvando(true);
    try {
      await salvarCargoVaga(
        {
          codigo: form.codigo.trim() || `CRG-${Date.now().toString().slice(-4)}`,
          nome: form.nome.trim(),
          totalVagas: Math.max(0, Number(form.totalVagas) || 0),
          vagasOcupadas: Math.max(0, Number(form.vagasOcupadas) || 0),
          nivelEscolaridade: form.nivelEscolaridade.trim() || undefined,
          regime: form.regime,
          cargaHorariaSemanal: Number(form.cargaHorariaSemanal) || undefined,
          salarioBase: salarioNum > 0 ? salarioNum : undefined,
          exigeConselho: form.exigeConselho,
          ativo: form.ativo,
        },
        editId
      );
      setModalAberto(false);
      onNotify('sucesso', editId ? 'Cargo atualizado na planilha Google.' : 'Novo cargo cadastrado.');
      await carregar(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar cargo.');
    } finally {
      setSalvando(false);
    }
  }

  function atualizarCelulaPlanilha(id: string, patch: Partial<QuickEditRow>) {
    setRascunhoPlanilha((prev) => {
      const atual = prev[id];
      if (!atual) return prev;
      return { ...prev, [id]: { ...atual, ...patch } };
    });
    setAlteradosIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }

  async function handleSalvarEdicaoPlanilha() {
    if (alteradosIds.size === 0) return;
    setSalvandoPlanilha(true);
    try {
      let ok = 0;
      for (const id of Array.from(alteradosIds)) {
        const orig = cargos.find((c) => c.id === id);
        const edit = rascunhoPlanilha[id];
        if (!orig || !edit) continue;
        const salarioNum = parseSalarioSimples(edit.salarioTexto);
        await salvarCargoVaga(
          {
            codigo: orig.codigo,
            nome: orig.nome,
            totalVagas: Math.max(0, Number(edit.totalVagas) || 0),
            vagasOcupadas: Math.max(0, Number(edit.vagasOcupadas) || 0),
            nivelEscolaridade: orig.nivelEscolaridade,
            regime: orig.regime,
            cargaHorariaSemanal: Math.max(0, Number(edit.cargaHorariaSemanal) || 0) || undefined,
            salarioBase: salarioNum > 0 ? salarioNum : undefined,
            exigeConselho: orig.exigeConselho,
            ativo: edit.ativo,
          },
          id
        );
        ok++;
      }
      onNotify('sucesso', `${ok} cargo(s) salvo(s) diretamente na aba "cargos_vagas" da planilha.`);
      setModoPlanilha(false);
      await carregar(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar edição em lote.');
    } finally {
      setSalvandoPlanilha(false);
    }
  }

  async function handleExcluirCargo(c: CargoVaga) {
    if (!c.id) return;
    setExcluindoId(c.id);
    try {
      await excluirCargoVaga(c.id, c.nome);
      setConfirmExcluirId(null);
      setSelecionadosIds((prev) => {
        if (!prev.has(c.id!)) return prev;
        const next = new Set(prev);
        next.delete(c.id!);
        return next;
      });
      onNotify('sucesso', `Cargo "${c.nome}" removido da planilha.`);
      await carregar(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao excluir cargo.');
    } finally {
      setExcluindoId(null);
    }
  }

  function alternarSelecaoCargo(id: string) {
    setConfirmExcluirLote(false);
    setSelecionadosIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function alternarSelecionarTodosVisiveis() {
    setConfirmExcluirLote(false);
    setSelecionadosIds((prev) => {
      const next = new Set(prev);
      if (todosVisiveisSelecionados) {
        for (const id of idsVisiveisSelecionaveis) next.delete(id);
      } else {
        for (const id of idsVisiveisSelecionaveis) next.add(id);
      }
      return next;
    });
  }

  function limparSelecao() {
    setSelecionadosIds(new Set());
    setConfirmExcluirLote(false);
  }

  async function handleExcluirSelecionadosEmLote() {
    const ids = Array.from(selecionadosIds);
    if (ids.length === 0) return;
    const nomes = cargos
      .filter((c) => c.id && selecionadosIds.has(c.id))
      .map((c) => c.nome);

    setExcluindoLote(true);
    try {
      const qtdRemovida = await excluirCargosVagasEmLote(ids, nomes);
      setSelecionadosIds(new Set());
      setConfirmExcluirLote(false);
      setConfirmExcluirId(null);
      onNotify('sucesso', `${qtdRemovida} cargo(s) removido(s) da planilha oficial.`);
      await carregar(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao excluir cargos selecionados.');
    } finally {
      setExcluindoLote(false);
    }
  }

  function exportarExcel() {
    const linhas = cargosFiltrados.map((c) => {
      const pend = c.id ? pleitosPendentesPorCargo[c.id] || 0 : 0;
      const saldo = calcularSaldoVagasTabela(c.totalVagas, c.vagasOcupadas, pend);
      return {
        Codigo: c.codigo,
        Cargo: c.nome,
        Regime: REGIME_LABELS[c.regime] || c.regime,
        Escolaridade: c.nivelEscolaridade || '',
        Carga_Horaria_Semanal: c.cargaHorariaSemanal || '',
        Salario_Base: c.salarioBase || 0,
        Exige_Conselho: c.exigeConselho ? 'SIM' : 'NAO',
        Vagas_Lei: c.totalVagas,
        Vagas_Ocupadas: c.vagasOcupadas,
        Saldo_Atual: saldo.saldoAtual,
        Pleitos_Pendentes: pend,
        Saldo_Futuro: saldo.saldoFuturo,
        Ativo: c.ativo !== false ? 'SIM' : 'NAO',
      };
    });
    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Cargos_Vagas');
    XLSX.writeFile(wb, `PMRC_Quadro_Cargos_Vagas_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify('sucesso', 'Planilha de Cargos & Vagas (.xlsx) exportada.');
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl py-16 flex items-center justify-center gap-2.5 text-slate-500 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
        Carregando tabela de Cargos & Vagas...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho explicativo */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Briefcase className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Tabela Oficial de Cargos & Vagas (Planilha <code className="font-mono text-xs">cargos_vagas</code>)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Cadastro estrutural de cargos, vagas criadas em lei, ocupação, carga horária e vencimento-base
              que abastece automaticamente Convocações, Processos/Pleitos e Central de Documentos.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void carregar(true)}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Atualizar
          </button>
          <button
            type="button"
            onClick={exportarExcel}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel (.xlsx)
          </button>
          {podeEditar && (
            <>
              <button
                type="button"
                onClick={() => {
                  setModoPlanilha((v) => !v);
                  setAlteradosIds(new Set());
                }}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap border ${
                  modoPlanilha
                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                    : 'bg-white text-blue-900 border-blue-200 hover:bg-blue-50'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                {modoPlanilha ? 'Sair da Edição em Planilha' : 'Editar em Planilha'}
              </button>
              <button
                type="button"
                onClick={abrirNovo}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Novo Cargo
              </button>
            </>
          )}
        </div>
      </section>

      {/* KPIs Consolidados */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Cargos Ativos</p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">{kpis.totalCargos}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vagas em Lei</p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">{kpis.totalLei}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ocupadas</p>
          <p className="text-xl font-bold text-blue-900 tabular-nums mt-1">{kpis.totalOcup}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Saldo Atual</p>
          <p
            className={`text-xl font-bold tabular-nums mt-1 ${
              kpis.saldoAtual < 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {kpis.saldoAtual}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pleitos Abertos</p>
          <p className="text-xl font-bold text-amber-700 tabular-nums mt-1">{kpis.totalPend}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Saldo Futuro</p>
          <p
            className={`text-xl font-bold tabular-nums mt-1 ${
              kpis.saldoFuturo < 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {kpis.saldoFuturo}
          </p>
        </div>
      </div>

      {/* Barra de edição rápida em planilha */}
      {modoPlanilha && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-amber-950">
            <strong>Modo Planilha ativo:</strong> edite diretamente Vagas em Lei, Ocupadas, Carga
            Horária, Salário Base ou Status nas linhas abaixo e clique em{' '}
            <strong>Salvar Alterações</strong> ({alteradosIds.size} linha(s) modificada(s)).
          </p>
          <button
            type="button"
            disabled={salvandoPlanilha || alteradosIds.size === 0}
            onClick={() => void handleSalvarEdicaoPlanilha()}
            className="min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {salvandoPlanilha ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Salvar Alterações ({alteradosIds.size})
          </button>
        </div>
      )}

      {/* Filtros + Tabela */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por cargo, código ou escolaridade..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-900"
              />
            </div>
            <select
              value={filtroRegime}
              onChange={(e) => setFiltroRegime(e.target.value as 'todos' | RegimeCargo)}
              aria-label="Filtrar por regime"
              className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="todos">Todos os regimes</option>
              <option value="estatutario">Estatutário</option>
              <option value="temporario">Temporário</option>
              <option value="comissionado">Comissionado</option>
            </select>
            <select
              value={filtroAtivo}
              onChange={(e) => setFiltroAtivo(e.target.value as 'ativos' | 'inativos' | 'todos')}
              aria-label="Filtrar por status"
              className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="ativos">Somente Ativos</option>
              <option value="inativos">Somente Inativos</option>
              <option value="todos">Todos</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {podeEditar && idsVisiveisSelecionaveis.length > 0 && (
              <button
                type="button"
                disabled={excluindoLote}
                onClick={alternarSelecionarTodosVisiveis}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {todosVisiveisSelecionados ? (
                  <>
                    <Square className="w-3.5 h-3.5 text-slate-500" />
                    Desmarcar todos
                  </>
                ) : (
                  <>
                    <CheckSquare className="w-3.5 h-3.5 text-blue-900" />
                    Selecionar tudo ({idsVisiveisSelecionaveis.length})
                  </>
                )}
              </button>
            )}
            <span className="text-xs text-slate-500 tabular-nums">
              {cargosFiltrados.length} cargo(s) exibido(s)
            </span>
          </div>
        </div>

        {podeEditar && selecionadosIds.size > 0 && (
          <div className="px-4 py-2.5 border-b border-rose-200 bg-rose-50/70 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 tabular-nums">
                {selecionadosIds.size} cargo(s) selecionado(s)
              </span>
              {selecionadosComPleitos > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {selecionadosComPleitos} com pleito(s) pendente(s)
                </span>
              )}
            </div>

            {confirmExcluirLote ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-rose-900">
                  Confirmar exclusão definitiva de {selecionadosIds.size} cargo(s)?
                </span>
                <button
                  type="button"
                  disabled={excluindoLote}
                  onClick={() => void handleExcluirSelecionadosEmLote()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-50"
                >
                  {excluindoLote ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  {excluindoLote
                    ? 'Excluindo...'
                    : `Confirmar exclusão (${selecionadosIds.size})`}
                </button>
                <button
                  type="button"
                  disabled={excluindoLote}
                  onClick={() => setConfirmExcluirLote(false)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={excluindoLote}
                  onClick={limparSelecao}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Limpar seleção
                </button>
                <button
                  type="button"
                  disabled={excluindoLote}
                  onClick={() => {
                    setConfirmExcluirId(null);
                    setConfirmExcluirLote(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir selecionados ({selecionadosIds.size})
                </button>
              </div>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                {podeEditar && (
                  <th className="py-2.5 pl-4 pr-2 w-10">
                    <input
                      ref={selectAllCheckboxRef}
                      type="checkbox"
                      checked={todosVisiveisSelecionados}
                      disabled={idsVisiveisSelecionaveis.length === 0 || excluindoLote}
                      onChange={alternarSelecionarTodosVisiveis}
                      aria-label="Selecionar todos os cargos visíveis"
                      title={
                        todosVisiveisSelecionados
                          ? 'Desmarcar todos os cargos visíveis'
                          : 'Selecionar todos os cargos visíveis'
                      }
                      className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 cursor-pointer align-middle"
                    />
                  </th>
                )}
                <th className="py-2.5 px-4 font-semibold">Código / Cargo</th>
                <th className="py-2.5 px-3 font-semibold">Regime</th>
                <th className="py-2.5 px-3 font-semibold text-right">C.H.</th>
                <th className="py-2.5 px-3 font-semibold text-right">Salário Base</th>
                <th className="py-2.5 px-3 font-semibold text-right">Lei</th>
                <th className="py-2.5 px-3 font-semibold text-right">Ocup.</th>
                <th className="py-2.5 px-3 font-semibold text-right">Saldo</th>
                <th className="py-2.5 px-3 font-semibold text-right">Pleitos</th>
                <th className="py-2.5 px-3 font-semibold text-right">Futuro</th>
                {podeEditar && <th className="py-2.5 px-4 font-semibold text-right">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {cargosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={podeEditar ? 11 : 9} className="py-10 text-center text-slate-500">
                    Nenhum cargo encontrado com os filtros aplicados.
                  </td>
                </tr>
              ) : (
                cargosFiltrados.map((c) => {
                  const pend = c.id ? pleitosPendentesPorCargo[c.id] || 0 : 0;
                  const rasc = c.id ? rascunhoPlanilha[c.id] : undefined;
                  const totalVagasEfet = modoPlanilha && rasc ? rasc.totalVagas : c.totalVagas;
                  const ocupadasEfet = modoPlanilha && rasc ? rasc.vagasOcupadas : c.vagasOcupadas;
                  const saldo = calcularSaldoVagasTabela(totalVagasEfet, ocupadasEfet, pend);
                  const modificado = Boolean(c.id && alteradosIds.has(c.id));
                  const selecionado = Boolean(c.id && selecionadosIds.has(c.id));

                  return (
                    <tr
                      key={c.id || c.codigo}
                      className={
                        selecionado
                          ? 'bg-blue-50/60'
                          : modificado
                            ? 'bg-amber-50/60'
                            : 'hover:bg-slate-50/80'
                      }
                    >
                      {podeEditar && (
                        <td className="py-2.5 pl-4 pr-2 w-10">
                          <input
                            type="checkbox"
                            checked={selecionado}
                            disabled={!c.id || excluindoLote}
                            onChange={() => c.id && alternarSelecaoCargo(c.id)}
                            aria-label={`Selecionar cargo ${c.nome}`}
                            className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 cursor-pointer align-middle"
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-900">{c.nome}</p>
                        <p className="text-[11px] text-slate-500">
                          <span className="font-mono">{c.codigo}</span>
                          {c.nivelEscolaridade ? ` · ${c.nivelEscolaridade}` : ''}
                          {c.exigeConselho ? ' · Exige Conselho' : ''}
                          {c.ativo === false ? ' · INATIVO' : ''}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {REGIME_LABELS[c.regime] || c.regime}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {modoPlanilha && c.id && rasc ? (
                          <input
                            type="number"
                            min={0}
                            value={rasc.cargaHorariaSemanal}
                            onChange={(e) =>
                              atualizarCelulaPlanilha(c.id!, {
                                cargaHorariaSemanal: Number(e.target.value) || 0,
                              })
                            }
                            aria-label={`Carga horária de ${c.nome}`}
                            className="w-16 px-2 py-1 text-right text-xs border border-slate-300 rounded bg-white"
                          />
                        ) : c.cargaHorariaSemanal ? (
                          `${c.cargaHorariaSemanal}h`
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                        {modoPlanilha && c.id && rasc ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="Ex: 3500,00"
                            value={rasc.salarioTexto}
                            onChange={(e) =>
                              atualizarCelulaPlanilha(c.id!, {
                                salarioTexto: e.target.value,
                              })
                            }
                            onBlur={(e) => {
                              const num = parseSalarioSimples(e.target.value);
                              atualizarCelulaPlanilha(c.id!, {
                                salarioTexto: formatarSalarioEntrada(num),
                              });
                            }}
                            aria-label={`Salário base de ${c.nome}`}
                            className="w-28 px-2 py-1 text-right text-xs border border-slate-300 rounded bg-white focus:border-blue-900 focus:outline-none"
                          />
                        ) : podeEditar && c.id && editSalarioInlineId === c.id ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              autoFocus
                              placeholder="Ex: 3500,00"
                              value={editSalarioInlineValor}
                              disabled={salvandoSalarioInlineId === c.id}
                              onChange={(e) => setEditSalarioInlineValor(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSalvarSalarioInline(c);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditSalarioInlineId(null);
                                }
                              }}
                              aria-label={`Editar salário de ${c.nome}`}
                              className="w-28 px-2 py-1 text-right text-xs border border-blue-400 rounded bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                            />
                            <button
                              type="button"
                              disabled={salvandoSalarioInlineId === c.id}
                              onClick={() => void handleSalvarSalarioInline(c)}
                              title="Salvar salário (Enter)"
                              aria-label="Salvar salário"
                              className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {salvandoSalarioInlineId === c.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={salvandoSalarioInlineId === c.id}
                              onClick={() => setEditSalarioInlineId(null)}
                              title="Cancelar (Esc)"
                              aria-label="Cancelar edição de salário"
                              className="p-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : podeEditar && c.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditSalarioInlineId(c.id!);
                              setEditSalarioInlineValor(formatarSalarioEntrada(c.salarioBase));
                            }}
                            title="Clique para editar o salário rapidamente"
                            className="group inline-flex items-center justify-end gap-1.5 px-2 py-1 -my-1 rounded border border-transparent hover:border-blue-300 hover:bg-blue-50/70 transition-colors cursor-text"
                          >
                            <span className={c.salarioBase ? 'text-slate-900' : 'text-slate-400 italic text-[11px]'}>
                              {c.salarioBase ? formatarMoedaBRL(c.salarioBase) : 'Informar valor'}
                            </span>
                            <Edit3 className="w-3 h-3 text-slate-400 group-hover:text-blue-900 shrink-0" />
                          </button>
                        ) : c.salarioBase ? (
                          formatarMoedaBRL(c.salarioBase)
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                        {modoPlanilha && c.id && rasc ? (
                          <input
                            type="number"
                            min={0}
                            value={rasc.totalVagas}
                            onChange={(e) =>
                              atualizarCelulaPlanilha(c.id!, {
                                totalVagas: Number(e.target.value) || 0,
                              })
                            }
                            aria-label={`Vagas em lei de ${c.nome}`}
                            className="w-16 px-2 py-1 text-right text-xs border border-slate-300 rounded bg-white"
                          />
                        ) : (
                          c.totalVagas
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {modoPlanilha && c.id && rasc ? (
                          <input
                            type="number"
                            min={0}
                            value={rasc.vagasOcupadas}
                            onChange={(e) =>
                              atualizarCelulaPlanilha(c.id!, {
                                vagasOcupadas: Number(e.target.value) || 0,
                              })
                            }
                            aria-label={`Vagas ocupadas de ${c.nome}`}
                            className="w-16 px-2 py-1 text-right text-xs border border-slate-300 rounded bg-white"
                          />
                        ) : (
                          c.vagasOcupadas
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums font-semibold ${
                          saldo.saldoAtual < 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {saldo.saldoAtual}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-amber-700">
                        {pend > 0 ? pend : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                          saldo.saldoFuturo < 0 ? 'text-rose-700' : 'text-blue-900'
                        }`}
                      >
                        {saldo.saldoFuturo}
                      </td>
                      {podeEditar && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {modoPlanilha && c.id && rasc ? (
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={rasc.ativo}
                                onChange={(e) =>
                                  atualizarCelulaPlanilha(c.id!, { ativo: e.target.checked })
                                }
                              />
                              Ativo
                            </label>
                          ) : confirmExcluirId === c.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={excluindoId === c.id}
                                onClick={() => void handleExcluirCargo(c)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
                              >
                                {excluindoId === c.id ? '...' : 'Confirmar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmExcluirId(null)}
                                className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 rounded"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => abrirEditar(c)}
                                title="Editar cargo"
                                className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {c.id && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmExcluirId(c.id!)}
                                  title="Excluir cargo"
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Criar / Editar Cargo */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {editId ? 'Editar Cargo & Vagas' : 'Novo Cargo na Planilha Oficial'}
              </h4>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarModal} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Código</label>
                  <input
                    type="text"
                    value={form.codigo}
                    onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                    placeholder="Ex.: CRG-001"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Denominação do Cargo *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    placeholder="Ex.: Professor I, Técnico de Enfermagem..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Regime</label>
                  <select
                    value={form.regime}
                    onChange={(e) => setForm({ ...form, regime: e.target.value as RegimeCargo })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="estatutario">Estatutário</option>
                    <option value="temporario">Temporário</option>
                    <option value="comissionado">Comissionado</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="cargo-combo-escolaridade"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Escolaridade Exigida
                  </label>
                  <AutocompleteCombobox
                    id="cargo-combo-escolaridade"
                    ariaLabel="Escolaridade Exigida"
                    value={form.nivelEscolaridade}
                    onChange={(novoValor) =>
                      setForm({ ...form, nivelEscolaridade: novoValor })
                    }
                    options={opcoesEscolaridadeCombo}
                    placeholder="Fundamental / Médio / Superior"
                    emptyMessage="Nenhuma escolaridade correspondente."
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vagas em Lei</label>
                  <input
                    type="number"
                    min={0}
                    value={form.totalVagas}
                    onChange={(e) => setForm({ ...form, totalVagas: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ocupadas</label>
                  <input
                    type="number"
                    min={0}
                    value={form.vagasOcupadas}
                    onChange={(e) => setForm({ ...form, vagasOcupadas: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">C.H. Semanal</label>
                  <input
                    type="number"
                    min={0}
                    value={form.cargaHorariaSemanal}
                    onChange={(e) =>
                      setForm({ ...form, cargaHorariaSemanal: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Salário Base (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex: 3500,00"
                    value={form.salarioTexto}
                    onChange={(e) => setForm({ ...form, salarioTexto: e.target.value })}
                    onBlur={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        salarioTexto: formatarSalarioEntrada(parseSalarioSimples(e.target.value)),
                      }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.exigeConselho}
                    onChange={(e) => setForm({ ...form, exigeConselho: e.target.checked })}
                  />
                  Exige registro em Conselho Profissional
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.ativo}
                    onChange={(e) => setForm({ ...form, ativo: e.target.checked })}
                  />
                  Cargo Ativo no Quadro
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="min-h-[38px] px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5"
                >
                  {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  {editId ? 'Salvar Alterações' : 'Cadastrar Cargo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
