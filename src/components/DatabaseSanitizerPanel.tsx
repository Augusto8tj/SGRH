import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { UsuarioPerfil } from '../types/database.ts';
import {
  baixarBackupCandidatosXlsx,
  diagnosticarHigienizacaoCandidatos,
  excluirCandidatosHigienizacao,
  type DiagnosticoHigienizacaoBanco,
  type ResultadoExclusaoHigienizacao,
} from '../services/databaseSanitizer.ts';

interface DatabaseSanitizerPanelProps {
  perfil: UsuarioPerfil;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

export function DatabaseSanitizerPanel({ perfil, onNotify }: DatabaseSanitizerPanelProps) {
  const ehAdmin = perfil.perfil === 'admin_rh';
  const [anoCorte, setAnoCorte] = useState<number>(2019);
  const [analisando, setAnalisando] = useState(false);
  const [diagnostico, setDiagnostico] = useState<DiagnosticoHigienizacaoBanco | null>(null);

  // Seleção granular de editais inteiros e/ou candidatos infiltrados individuais
  const [editaisSelecionados, setEditaisSelecionados] = useState<Set<string>>(new Set());
  const [infiltradosSelecionados, setInfiltradosSelecionados] = useState<Set<string>>(new Set());
  const [preservarEmpossados, setPreservarEmpossados] = useState(false);
  const [buscaEdital, setBuscaEdital] = useState('');
  const [infiltradosAberto, setInfiltradosAberto] = useState(false);

  // Confirmação e progresso de exclusão
  const [confirmouRevisao, setConfirmouRevisao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [progressoTexto, setProgressoTexto] = useState('');
  const [progressoPct, setProgressoPct] = useState(0);
  const [resultadoLimpeza, setResultadoLimpeza] = useState<ResultadoExclusaoHigienizacao | null>(
    null
  );

  async function executarDiagnostico(novoAnoCorte = anoCorte, forceRefresh = false) {
    setAnalisando(true);
    setResultadoLimpeza(null);
    setConfirmouRevisao(false);
    try {
      const diag = await diagnosticarHigienizacaoCandidatos(novoAnoCorte, forceRefresh);
      setDiagnostico(diag);

      // Pré-seleciona automaticamente apenas os editais claramente anteriores ao ano de corte
      const preEditais = new Set(
        diag.gruposPorEdital.filter((g) => g.ehAnteriorAoCorte).map((g) => g.editalCodigo)
      );
      const preInfiltrados = new Set(
        diag.infiltradosEmEditaisRecentes
          .map((item) => item.candidato.id)
          .filter((id): id is string => Boolean(id))
      );
      setEditaisSelecionados(preEditais);
      setInfiltradosSelecionados(preInfiltrados);

      if (diag.registrosAnterioresCount === 0 && diag.infiltradosEmEditaisRecentes.length === 0) {
        onNotify(
          'sucesso',
          `Banco limpo! Nenhum registro anterior a ${novoAnoCorte} foi encontrado entre os ${diag.totalCandidatos} candidatos.`
        );
      } else {
        onNotify(
          'info',
          `Diagnóstico concluído: ${diag.editaisAnterioresCount} edital(is) anterior(es) a ${novoAnoCorte} (${diag.registrosAnterioresCount} registro(s)) e ${diag.infiltradosEmEditaisRecentes.length} possível(is) infiltrado(s).`
        );
      }
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao analisar o banco de candidatos.'
      );
    } finally {
      setAnalisando(false);
    }
  }

  // Calcula lista consolidada de IDs e objetos Candidato que serão excluídos
  const selecaoConsolidada = useMemo(() => {
    if (!diagnostico) {
      return { ids: [] as string[], candidatos: [], empossadosNoAlvo: 0, editaisNomes: [] as string[] };
    }
    const idSet = new Set<string>();
    const editaisNomes: string[] = [];

    for (const grupo of diagnostico.gruposPorEdital) {
      if (editaisSelecionados.has(grupo.editalCodigo)) {
        editaisNomes.push(grupo.editalCodigo);
        const listaIds = preservarEmpossados ? grupo.idsSemEmpossados : grupo.ids;
        for (const id of listaIds) idSet.add(id);
      }
    }

    for (const item of diagnostico.infiltradosEmEditaisRecentes) {
      const id = item.candidato.id;
      if (!id || !infiltradosSelecionados.has(id)) continue;
      if (preservarEmpossados && item.candidato.status === 'empossado') continue;
      idSet.add(id);
    }

    const candidatosAlvo = diagnostico.candidatos.filter((c) => c.id && idSet.has(c.id));
    const empossadosNoAlvo = candidatosAlvo.filter((c) => c.status === 'empossado').length;

    return {
      ids: Array.from(idSet),
      candidatos: candidatosAlvo,
      empossadosNoAlvo,
      editaisNomes,
    };
  }, [diagnostico, editaisSelecionados, infiltradosSelecionados, preservarEmpossados]);

  const gruposFiltrados = useMemo(() => {
    if (!diagnostico) return [];
    const termo = buscaEdital.trim().toLowerCase();
    if (!termo) return diagnostico.gruposPorEdital;
    return diagnostico.gruposPorEdital.filter(
      (g) =>
        g.editalCodigo.toLowerCase().includes(termo) ||
        String(g.anoEdital ?? '').includes(termo)
    );
  }, [diagnostico, buscaEdital]);

  function toggleEdital(editalCodigo: string) {
    setConfirmouRevisao(false);
    setEditaisSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(editalCodigo)) next.delete(editalCodigo);
      else next.add(editalCodigo);
      return next;
    });
  }

  function toggleInfiltrado(id: string) {
    setConfirmouRevisao(false);
    setInfiltradosSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selecionarTodosAnteriores() {
    if (!diagnostico) return;
    setConfirmouRevisao(false);
    setEditaisSelecionados(
      new Set(
        diagnostico.gruposPorEdital
          .filter((g) => g.ehAnteriorAoCorte)
          .map((g) => g.editalCodigo)
      )
    );
    setInfiltradosSelecionados(
      new Set(
        diagnostico.infiltradosEmEditaisRecentes
          .map((i) => i.candidato.id)
          .filter((id): id is string => Boolean(id))
      )
    );
  }

  function limparSelecao() {
    setConfirmouRevisao(false);
    setEditaisSelecionados(new Set());
    setInfiltradosSelecionados(new Set());
  }

  function handleBaixarBackup() {
    if (selecaoConsolidada.candidatos.length === 0) return;
    baixarBackupCandidatosXlsx(selecaoConsolidada.candidatos, anoCorte);
    onNotify(
      'sucesso',
      `Backup baixado em Excel com ${selecaoConsolidada.candidatos.length} registro(s) selecionado(s).`
    );
  }

  async function handleExecutarLimpeza() {
    if (!diagnostico || !ehAdmin || !confirmouRevisao || selecaoConsolidada.ids.length === 0) return;
    setExcluindo(true);
    setProgressoPct(5);
    setProgressoTexto('Iniciando exclusão em lotes atômicos...');
    try {
      const resumoEditais =
        selecaoConsolidada.editaisNomes.length > 0
          ? selecaoConsolidada.editaisNomes.slice(0, 4).join(', ') +
            (selecaoConsolidada.editaisNomes.length > 4
              ? ` +${selecaoConsolidada.editaisNomes.length - 4}`
              : '')
          : `infiltrados anteriores a ${anoCorte}`;

      const res = await excluirCandidatosHigienizacao({
        idsParaExcluir: selecaoConsolidada.ids,
        candidatosBaseAtual: diagnostico.candidatos,
        resumoEditais: `corte < ${anoCorte}: ${resumoEditais}`,
        onProgress: (msg, feito, total) => {
          setProgressoTexto(msg);
          setProgressoPct(total > 0 ? Math.min(98, Math.round((feito / total) * 100)) : 50);
        },
      });

      setResultadoLimpeza(res);
      setConfirmouRevisao(false);
      onNotify(
        'sucesso',
        `Higienização concluída: ${res.excluidos} registro(s) removido(s) com segurança. Restam ${res.restantes} candidatos válidos no banco.`
      );

      // Reexecuta o diagnóstico usando o snapshot local já atualizado (0 leituras extras!)
      const diagAtualizado = await diagnosticarHigienizacaoCandidatos(anoCorte, false);
      setDiagnostico(diagAtualizado);
      setEditaisSelecionados(new Set());
      setInfiltradosSelecionados(new Set());
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error
          ? err.message
          : 'Erro ao excluir os registros selecionados. Verifique suas permissões de Administrador.'
      );
    } finally {
      setExcluindo(false);
      setProgressoTexto('');
      setProgressoPct(0);
    }
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho e controle do ano de corte */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0" />
              Higienização do Banco de Candidatos (Remoção de Concursos Antigos)
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-3xl">
              Audita todos os editais importados no SGRH, identifica registros anteriores ao ano de
              corte (ex.: <strong>antes de 2019</strong>) e também detecta candidatos antigos que
              tenham sido importados por engano dentro de um edital mais recente.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2.5 shrink-0">
            <div>
              <label
                htmlFor="higienizacao-ano-corte"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Ano mínimo válido
              </label>
              <input
                id="higienizacao-ano-corte"
                type="number"
                min={2000}
                max={2035}
                value={anoCorte}
                onChange={(e) => {
                  const val = Math.max(2000, Math.min(2035, Number(e.target.value) || 2019));
                  setAnoCorte(val);
                }}
                className="w-24 min-h-[42px] px-3 text-sm font-bold text-slate-900 border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </div>

            <button
              type="button"
              disabled={analisando || excluindo}
              onClick={() => void executarDiagnostico(anoCorte, false)}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
            >
              {analisando ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Filter className="w-4 h-4" />
              )}
              <span>{analisando ? 'Analisando...' : 'Analisar Banco'}</span>
            </button>

            {diagnostico && (
              <button
                type="button"
                disabled={analisando || excluindo}
                onClick={() => void executarDiagnostico(anoCorte, true)}
                title="Recarregar diretamente do Firestore"
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${analisando ? 'animate-spin' : ''}`} />
                <span>Recarregar servidor</span>
              </button>
            )}
          </div>
        </div>

        {!ehAdmin && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Seu perfil atual permite <strong>diagnosticar e baixar backup</strong>, mas a exclusão
              definitiva em massa no Firestore exige perfil <strong>Administrador do RH</strong>.
            </span>
          </div>
        )}
      </div>

      {/* Resultado pós-limpeza */}
      {resultadoLimpeza && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-emerald-950 space-y-0.5 tabular-nums">
            <p className="font-bold">
              Higienização concluída e registrada na Auditoria LGPD!
            </p>
            <p>
              <strong>{resultadoLimpeza.excluidos}</strong> registro(s) excluído(s) de{' '}
              <strong>{resultadoLimpeza.editaisAfetados}</strong> edital(is). O banco agora mantém{' '}
              <strong>{resultadoLimpeza.restantes}</strong> candidato(s) e o índice de convocações
              foi reconstruído automaticamente.
            </p>
          </div>
        </div>
      )}

      {/* Diagnóstico Detalhado */}
      {diagnostico && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 tabular-nums">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Total no banco</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">
                {diagnostico.totalCandidatos}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                em {diagnostico.gruposPorEdital.length} edital(is)
              </p>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-4">
              <p className="text-xs font-medium text-amber-800">Anteriores a {diagnostico.anoCorte}</p>
              <p className="text-2xl font-bold text-amber-700 mt-1">
                {diagnostico.registrosAnterioresCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {diagnostico.editaisAnterioresCount} edital(is) antigo(s)
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Infiltrados em editais ≥ {diagnostico.anoCorte}</p>
              <p className="text-2xl font-bold text-red-700 mt-1">
                {diagnostico.infiltradosEmEditaisRecentes.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                datas de convocação/processo antigas
              </p>
            </div>
            <div className="bg-white border border-blue-200 rounded-xl p-4">
              <p className="text-xs font-medium text-blue-900">Selecionados p/ remoção</p>
              <p className="text-2xl font-bold text-blue-900 mt-1">
                {selecaoConsolidada.ids.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                restarão {Math.max(0, diagnostico.totalCandidatos - selecaoConsolidada.ids.length)} válidos
              </p>
            </div>
          </div>

          {/* Barra de ações rápidas de seleção */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Editais encontrados no banco ({diagnostico.gruposPorEdital.length})
                  </h4>
                  <p className="text-xs text-slate-500">
                    Marque os editais antigos que deseja expurgar. Editais vigentes (≥{' '}
                    {diagnostico.anoCorte}) ficam desmarcados por segurança.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={selecionarTodosAnteriores}
                    className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg whitespace-nowrap"
                  >
                    Marcar todos &lt; {diagnostico.anoCorte}
                  </button>
                  <button
                    type="button"
                    onClick={limparSelecao}
                    className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap"
                  >
                    Limpar seleção
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={buscaEdital}
                    onChange={(e) => setBuscaEdital(e.target.value)}
                    placeholder="Filtrar edital por nome ou ano..."
                    className="w-full min-h-[38px] pl-9 pr-3 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={preservarEmpossados}
                    onChange={(e) => {
                      setPreservarEmpossados(e.target.checked);
                      setConfirmouRevisao(false);
                    }}
                    className="rounded border-slate-300"
                  />
                  Preservar candidatos com status &ldquo;Empossado&rdquo; (não excluir)
                </label>
              </div>
            </div>

            {/* Tabela de Editais */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="py-2.5 px-4 w-10">Sel.</th>
                    <th className="py-2.5 px-4">Edital / Concurso</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Ano</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Classificação</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Total</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap hidden sm:table-cell">
                      Convocados / Empossados
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {gruposFiltrados.map((grupo) => {
                    const marcado = editaisSelecionados.has(grupo.editalCodigo);
                    return (
                      <tr
                        key={grupo.editalCodigo}
                        onClick={() => toggleEdital(grupo.editalCodigo)}
                        className={`cursor-pointer transition-colors ${
                          marcado
                            ? 'bg-red-50/55 hover:bg-red-50/80'
                            : grupo.ehAnteriorAoCorte
                              ? 'bg-amber-50/35 hover:bg-amber-50/60'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        <td
                          className="py-3 px-4"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() => toggleEdital(grupo.editalCodigo)}
                            aria-label={`Selecionar edital ${grupo.editalCodigo}`}
                            className="w-4 h-4 rounded border-slate-300"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 break-words">
                            {grupo.editalCodigo}
                          </p>
                          {grupo.infiltradosCount > 0 && !grupo.ehAnteriorAoCorte && (
                            <p className="text-[11px] text-amber-800 mt-0.5">
                              Contém {grupo.infiltradosCount} registro(s) com datas anteriores a{' '}
                              {diagnostico.anoCorte}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                          {grupo.anoEdital ?? '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {grupo.ehAnteriorAoCorte ? (
                            <span className="text-xs font-semibold text-red-700">
                              Anterior a {diagnostico.anoCorte}
                            </span>
                          ) : grupo.semAnoIdentificado ? (
                            <span className="text-xs font-semibold text-amber-700">
                              Ano não identificado
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Vigente (≥ {diagnostico.anoCorte})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {grupo.total}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-600 tabular-nums whitespace-nowrap hidden sm:table-cell">
                          {grupo.convocados} conv. · {grupo.empossados} emp.
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Gaveta opcional de registros infiltrados dentro de editais >= 2019 */}
          {diagnostico.infiltradosEmEditaisRecentes.length > 0 && (
            <div className="bg-white border border-amber-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setInfiltradosAberto((v) => !v)}
                className="w-full p-4 flex items-center justify-between gap-3 text-left bg-amber-50/50 hover:bg-amber-50 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-amber-950">
                      Possíveis registros antigos infiltrados em editais ≥ {diagnostico.anoCorte} (
                      {diagnostico.infiltradosEmEditaisRecentes.length})
                    </p>
                    <p className="text-xs text-amber-900/80">
                      Candidatos cadastrados em edital recente, mas cuja data de comparecimento ou
                      convocação é anterior ao ano do edital. ({infiltradosSelecionados.size}{' '}
                      selecionado(s))
                    </p>
                  </div>
                </div>
                {infiltradosAberto ? (
                  <ChevronUp className="w-4 h-4 text-amber-800 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-amber-800 shrink-0" />
                )}
              </button>

              {infiltradosAberto && (
                <div className="overflow-x-auto border-t border-amber-200">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-4 w-10">Sel.</th>
                        <th className="py-2 px-4">Candidato / Cargo</th>
                        <th className="py-2 px-4">Edital Atual</th>
                        <th className="py-2 px-4">Inconsistência Detectada</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {diagnostico.infiltradosEmEditaisRecentes.slice(0, 120).map((item) => {
                        const cid = item.candidato.id || '';
                        const marcado = cid ? infiltradosSelecionados.has(cid) : false;
                        return (
                          <tr
                            key={cid || item.candidato.cpf}
                            onClick={() => cid && toggleInfiltrado(cid)}
                            className={`cursor-pointer ${marcado ? 'bg-red-50/45' : 'hover:bg-slate-50'}`}
                          >
                            <td className="py-2.5 px-4" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={marcado}
                                disabled={!cid}
                                onChange={() => cid && toggleInfiltrado(cid)}
                                className="rounded border-slate-300"
                              />
                            </td>
                            <td className="py-2.5 px-4">
                              <p className="font-semibold text-slate-900">{item.candidato.nome}</p>
                              <p className="text-slate-500">
                                {item.candidato.cargoNome} · CPF {item.candidato.cpfMascarado}
                              </p>
                            </td>
                            <td className="py-2.5 px-4 text-slate-700">
                              {item.candidato.editalCodigo}
                            </td>
                            <td className="py-2.5 px-4 text-amber-900 font-medium">
                              {item.diagnostico.motivoInfiltracao}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Barra de Segurança: Backup + Confirmação + Exclusão */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 tabular-nums">
                  {selecaoConsolidada.ids.length === 0
                    ? 'Nenhum registro selecionado para exclusão'
                    : `${selecaoConsolidada.ids.length} candidato(s) selecionado(s) para exclusão permanente`}
                </p>
                {selecaoConsolidada.empossadosNoAlvo > 0 && (
                  <p className="text-xs text-amber-800 font-medium">
                    Atenção: {selecaoConsolidada.empossadosNoAlvo} registro(s) selecionado(s)
                    possuem status &ldquo;Empossado&rdquo;. Marque &ldquo;Preservar Empossados&rdquo;
                    acima caso deseje mantê-los no histórico.
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={selecaoConsolidada.candidatos.length === 0 || excluindo}
                onClick={handleBaixarBackup}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Baixar Backup em Excel (.xlsx) antes de apagar</span>
              </button>
            </div>

            {excluindo && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-blue-950 font-medium">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
                    {progressoTexto}
                  </span>
                  <span className="font-mono tabular-nums">{progressoPct}%</span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-900 transition-all duration-300"
                    style={{ width: `${progressoPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <label className="inline-flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={!ehAdmin || selecaoConsolidada.ids.length === 0 || excluindo}
                  checked={confirmouRevisao}
                  onChange={(e) => setConfirmouRevisao(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  Confirmo que revisei os editais selecionados e desejo{' '}
                  <strong className="text-red-700">
                    excluir permanentemente {selecaoConsolidada.ids.length} registro(s)
                  </strong>{' '}
                  do Firestore (ação auditada na LGPD).
                </span>
              </label>

              <button
                type="button"
                disabled={
                  !ehAdmin ||
                  !confirmouRevisao ||
                  selecaoConsolidada.ids.length === 0 ||
                  excluindo
                }
                onClick={() => void handleExecutarLimpeza()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-45 rounded-lg whitespace-nowrap shrink-0"
              >
                {excluindo ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>
                  {excluindo
                    ? 'Higienizando banco...'
                    : `Excluir ${selecaoConsolidada.ids.length} registro(s)`}
                </span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
