import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Award,
  Building2,
  CheckCircle2,
  Copy,
  Edit3,
  FileSpreadsheet,
  FileText,
  Link2,
  Loader2,
  Mail,
  Phone,
  Plus,
  Search,
  Sparkles,
  Unlink,
  UserCheck,
  Users,
} from 'lucide-react';
import type { Estagiario, TutorEstagio } from '../types/database.ts';
import {
  baixarBlob,
  gerarPdfTextoOficial,
} from '../services/documentEngine.ts';
import {
  formatarDataExtensoPTBR,
  verificarTeto24Meses,
} from '../services/domainRules.ts';
import { CandidatePhotoAvatar } from './CandidatePhotoComponents.tsx';
import { estagiarioToFotoRef } from './EstagiarioDetailCard.tsx';

export const LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR = 10;

function normalizarNomeComparacao(texto?: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface EstagioTutoresWorkspaceProps {
  tutores: TutorEstagio[];
  estagiarios: Estagiario[];
  tutorSelecionadoId: string | null;
  onSelectTutor: (tutorId: string | null) => void;
  onAbrirNovoTutor: () => void;
  onAbrirEditarTutor: (tutor: TutorEstagio) => void;
  onVincularEstagiario: (estagiarioId: string, tutor: TutorEstagio | null) => Promise<void>;
  onImportarTutoresDosEstagiarios: (
    candidatos: Array<{ nome: string; secretaria: string; setor?: string; estagiarioIds: string[] }>
  ) => Promise<void>;
  onIrParaEstagiario: (estagiarioId: string) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', msg: string) => void;
}

export function EstagioTutoresWorkspace({
  tutores,
  estagiarios,
  tutorSelecionadoId,
  onSelectTutor,
  onAbrirNovoTutor,
  onAbrirEditarTutor,
  onVincularEstagiario,
  onImportarTutoresDosEstagiarios,
  onIrParaEstagiario,
  onNotify,
}: EstagioTutoresWorkspaceProps) {
  const [busca, setBusca] = useState('');
  const [filtroSecretaria, setFiltroSecretaria] = useState('TODAS');
  const [filtroStatus, setFiltroStatus] = useState<'ativos' | 'inativos' | 'todos'>('ativos');
  const [estagiarioParaVincularId, setEstagiarioParaVincularId] = useState('');
  const [processandoVinculoId, setProcessandoVinculoId] = useState<string | null>(null);
  const [importandoTutores, setImportandoTutores] = useState(false);

  // Mapeia estagiários supervisionados por cada tutor (por tutorId ou correspondência exata de nome normalizado)
  const estagiariosPorTutorId = useMemo(() => {
    const mapa = new Map<string, Estagiario[]>();
    const nomeParaTutorId = new Map<string, string>();
    for (const t of tutores) {
      if (!t.id) continue;
      mapa.set(t.id, []);
      const chaveNome = normalizarNomeComparacao(t.nome);
      if (chaveNome && !nomeParaTutorId.has(chaveNome)) {
        nomeParaTutorId.set(chaveNome, t.id);
      }
    }

    for (const e of estagiarios) {
      let tid = e.tutorId && mapa.has(e.tutorId) ? e.tutorId : undefined;
      if (!tid && e.tutorNome) {
        tid = nomeParaTutorId.get(normalizarNomeComparacao(e.tutorNome));
      }
      if (tid) {
        mapa.get(tid)!.push(e);
      }
    }

    for (const [, lista] of mapa) {
      lista.sort((a, b) => {
        if (a.status === 'ativo' && b.status !== 'ativo') return -1;
        if (a.status !== 'ativo' && b.status === 'ativo') return 1;
        return a.nome.localeCompare(b.nome);
      });
    }
    return mapa;
  }, [tutores, estagiarios]);

  // Detecta tutores informados em texto no cadastro de estagiários (ex.: importados do Access) que ainda não existem em Tutores
  const tutoresPendentesImportacao = useMemo(() => {
    const nomesExistentes = new Set(tutores.map((t) => normalizarNomeComparacao(t.nome)).filter(Boolean));
    const agrupado = new Map<
      string,
      { nome: string; secretaria: string; setor?: string; estagiarioIds: string[] }
    >();

    for (const e of estagiarios) {
      const nomeLimpo = (e.tutorNome || '').trim();
      if (!nomeLimpo) continue;
      const chave = normalizarNomeComparacao(nomeLimpo);
      if (!chave || nomesExistentes.has(chave)) continue;
      const atual = agrupado.get(chave);
      if (atual) {
        if (e.id) atual.estagiarioIds.push(e.id);
      } else {
        agrupado.set(chave, {
          nome: nomeLimpo,
          secretaria: e.secretaria || 'Administração',
          setor: e.setor,
          estagiarioIds: e.id ? [e.id] : [],
        });
      }
    }

    return Array.from(agrupado.values()).sort((a, b) => b.estagiarioIds.length - a.estagiarioIds.length);
  }, [tutores, estagiarios]);

  // Estagiários ativos sem nenhum tutor vinculado
  const estagiariosAtivosSemTutor = useMemo(() => {
    const nomesExistentes = new Set(tutores.map((t) => normalizarNomeComparacao(t.nome)).filter(Boolean));
    return estagiarios
      .filter((e) => {
        if (e.status !== 'ativo') return false;
        const temIdValido = Boolean(e.tutorId && tutores.some((t) => t.id === e.tutorId));
        const temNomeValido = Boolean(
          e.tutorNome && nomesExistentes.has(normalizarNomeComparacao(e.tutorNome))
        );
        return !temIdValido && !temNomeValido;
      })
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [estagiarios, tutores]);

  const secretariasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    tutores.forEach((t) => {
      if (t.secretaria?.trim()) set.add(t.secretaria.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tutores]);

  const tutoresFiltrados = useMemo(() => {
    const q = normalizarNomeComparacao(busca);
    return tutores.filter((t) => {
      if (filtroStatus === 'ativos' && !t.ativo) return false;
      if (filtroStatus === 'inativos' && t.ativo) return false;
      if (filtroSecretaria !== 'TODAS' && t.secretaria !== filtroSecretaria) return false;
      if (!q) return true;
      const texto = normalizarNomeComparacao(
        [t.nome, t.matricula, t.cargo, t.formacao, t.registroConselho, t.secretaria, t.setor, t.email]
          .filter(Boolean)
          .join(' ')
      );
      return texto.includes(q);
    });
  }, [tutores, busca, filtroSecretaria, filtroStatus]);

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

  const kpis = useMemo(() => {
    const ativos = tutores.filter((t) => t.ativo);
    let totalSupervisionadosAtivos = 0;
    let tutoresAlertaLimite = 0;
    for (const t of ativos) {
      const qtd = (t.id ? estagiariosPorTutorId.get(t.id) || [] : []).filter(
        (e) => e.status === 'ativo'
      ).length;
      totalSupervisionadosAtivos += qtd;
      if (qtd >= 8) tutoresAlertaLimite++;
    }
    return {
      tutoresAtivos: ativos.length,
      tutoresTotal: tutores.length,
      totalSupervisionadosAtivos,
      tutoresAlertaLimite,
      semTutorAtivos: estagiariosAtivosSemTutor.length,
    };
  }, [tutores, estagiariosPorTutorId, estagiariosAtivosSemTutor]);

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
            ? ativos.map((e) => `   - ${e.nome} (${e.curso || 'Curso N/I'} · ${e.mesesAcumuladosCnpj.toFixed(1)}m)`).join('\n')
            : '   - Nenhum estagiário ativo vinculado';

        return [
          `${idx + 1}. ${t.nome}${t.matricula ? ` (Mat. ${t.matricula})` : ''} — ${t.ativo ? 'Ativo' : 'Inativo'}`,
          `   Lotação: ${t.secretaria}${t.setor ? ` · ${t.setor}` : ''} | Cargo: ${t.cargo || 'N/I'}`,
          `   Formação: ${t.formacao || 'N/I'}${t.registroConselho ? ` | Conselho: ${t.registroConselho}` : ''}`,
          `   Contato: ${[t.email, t.telefone].filter(Boolean).join(' · ') || 'N/I'}`,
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
          Nome: t.nome,
          Matricula: t.matricula || '',
          Status: t.ativo ? 'Ativo' : 'Inativo',
          Secretaria: t.secretaria,
          Setor: t.setor || '',
          Cargo: t.cargo || '',
          Formacao: t.formacao || '',
          RegistroConselho: t.registroConselho || '',
          Email: t.email || '',
          Telefone: t.telefone || '',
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

  return (
    <div className="space-y-4">
      {/* KPIs de Supervisão */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Tutores Ativos
          </p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {kpis.tutoresAtivos}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {kpis.tutoresTotal} cadastrados no total
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Estagiários Supervisionados
          </p>
          <p className="text-2xl font-bold text-blue-900 tabular-nums mt-1">
            {kpis.totalSupervisionadosAtivos}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Ativos com tutor vinculado</p>
        </div>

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

      {/* Assistente de Importação Automática a partir do campo TUTOR NOME dos Estagiários */}
      {tutoresPendentesImportacao.length > 0 && (
        <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Sparkles className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-blue-950">
                Detectamos {tutoresPendentesImportacao.length} tutor(es) no cadastro de estagiários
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
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar tutor, matrícula, formação ou conselho..."
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            />
          </div>

          <select
            value={filtroSecretaria}
            onChange={(e) => setFiltroSecretaria(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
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
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportarPdfTutores()}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            Relatório PDF
          </button>
          <button
            type="button"
            onClick={handleExportarExcelTutores}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel (.xlsx)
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
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="py-3 px-4 font-semibold">Tutor / Cargo</th>
                  <th className="py-3 px-4 font-semibold">Lotação</th>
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

                    return (
                      <tr
                        key={t.id}
                        onClick={() => t.id && onSelectTutor(t.id)}
                        className={`cursor-pointer transition-colors ${
                          selecionado ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-slate-900">{t.nome}</p>
                            {!t.ativo && (
                              <span className="text-[11px] font-medium text-slate-500">
                                · Inativo
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {[
                              t.cargo,
                              t.matricula ? `Mat. ${t.matricula}` : null,
                              t.registroConselho,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Cargo não informado'}
                          </p>
                        </td>

                        <td className="py-3 px-4">
                          <p className="text-xs font-medium text-slate-800">{t.secretaria}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {t.setor || t.formacao || '—'}
                          </p>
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
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Ficha do Tutor / Supervisor
                </span>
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

                {/* Formação, Conselho & Contato */}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 pb-3 border-b border-slate-100">
                  <div>
                    <dt className="text-[11px] text-slate-500">Formação Acadêmica</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">
                      {tutorSelecionado.formacao || 'Não informada'}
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
                Clique em qualquer linha da lista ou cadastre um novo supervisor de estágio.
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
    </div>
  );
}
