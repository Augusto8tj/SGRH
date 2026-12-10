import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { Estagiario, FolhaEstagio } from '../types/database.ts';
import {
  calcularLancamentoEstagio,
  formatarMoedaBRL,
  gerarFeriadosDoAno,
  hojeISO,
} from '../services/domainRules.ts';

export type CodigoDiaFrequencia = 'P' | 'F' | 'J' | 'R' | 'H' | 'S' | '-';

export interface DadosFrequenciaDrawer {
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
}

interface EstagioFrequenciaDrawerProps {
  aberto: boolean;
  estagiario: Estagiario | null;
  folha: FolhaEstagio | null;
  dadosIniciais: DadosFrequenciaDrawer | null;
  bloqueado: boolean;
  onClose: () => void;
  onAplicar: (dados: DadosFrequenciaDrawer) => void;
  onBaixarFolhaPonto?: (estagiario: Estagiario) => Promise<void>;
}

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

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const FERRAMENTAS_PINCEL: Array<{
  codigo: CodigoDiaFrequencia;
  label: string;
  sigla: string;
  ativoClass: string;
  celulaClass: string;
  descricao: string;
}> = [
  {
    codigo: 'P',
    label: 'Presença',
    sigla: 'P',
    ativoClass: 'bg-emerald-700 text-white border-emerald-700',
    celulaClass: 'bg-emerald-50 border-emerald-300 text-emerald-900',
    descricao: 'Dia útil frequentado normalmente',
  },
  {
    codigo: 'F',
    label: 'Falta',
    sigla: 'F',
    ativoClass: 'bg-red-600 text-white border-red-600',
    celulaClass: 'bg-red-50 border-red-300 text-red-800',
    descricao: 'Falta injustificada (desconta na bolsa e transporte)',
  },
  {
    codigo: 'J',
    label: 'Justificada',
    sigla: 'J',
    ativoClass: 'bg-sky-700 text-white border-sky-700',
    celulaClass: 'bg-sky-50 border-sky-300 text-sky-900',
    descricao: 'Atestado / prova / dispensa legal (sem desconto)',
  },
  {
    codigo: 'R',
    label: 'Recesso',
    sigla: 'R',
    ativoClass: 'bg-amber-600 text-white border-amber-600',
    celulaClass: 'bg-amber-50 border-amber-300 text-amber-900',
    descricao: 'Recesso remunerado (Lei nº 11.788/2008)',
  },
  {
    codigo: '-',
    label: 'Limpar',
    sigla: '—',
    ativoClass: 'bg-slate-700 text-white border-slate-700',
    celulaClass: 'bg-white border-slate-200 text-slate-600',
    descricao: 'Remove marcação do dia',
  },
];

function montarMapaBase(
  ano: number,
  mes: number,
  feriadosSet: Set<string>,
  mapaSalvo?: string,
  preencherPresencasPadrao?: boolean
): CodigoDiaFrequencia[] {
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const salvoLimpo = (mapaSalvo || '').toUpperCase().replace(/[^PFJRHS-]/g, '');
  const resultado: CodigoDiaFrequencia[] = [];

  for (let dia = 1; dia <= diasNoMes; dia++) {
    const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    const dow = new Date(ano, mes - 1, dia).getDay();
    const isWeekend = dow === 0 || dow === 6;
    const isHoliday = feriadosSet.has(iso);

    if (salvoLimpo.length >= dia) {
      const ch = salvoLimpo[dia - 1] as CodigoDiaFrequencia;
      resultado.push(ch);
    } else if (isWeekend) {
      resultado.push('S');
    } else if (isHoliday) {
      resultado.push('H');
    } else {
      resultado.push(preencherPresencasPadrao ? 'P' : '-');
    }
  }
  return resultado;
}

export function EstagioFrequenciaDrawer({
  aberto,
  estagiario,
  folha,
  dadosIniciais,
  bloqueado,
  onClose,
  onAplicar,
  onBaixarFolhaPonto,
}: EstagioFrequenciaDrawerProps) {
  const ano = folha?.ano ?? new Date().getFullYear();
  const mes = folha?.mes ?? new Date().getMonth() + 1;

  const feriadosMap = useMemo(() => {
    const lista = gerarFeriadosDoAno(ano);
    const mapa = new Map<string, string>();
    for (const f of lista) {
      mapa.set(f.data, f.nome);
    }
    return mapa;
  }, [ano]);

  const feriadosSet = useMemo(() => new Set(feriadosMap.keys()), [feriadosMap]);

  const [pincel, setPincel] = useState<CodigoDiaFrequencia>('F');
  const [diasMapa, setDiasMapa] = useState<CodigoDiaFrequencia[]>([]);
  const [diasTrabalhados, setDiasTrabalhados] = useState(30);
  const [faltas, setFaltas] = useState(0);
  const [diasRecesso, setDiasRecesso] = useState(0);
  const [pontoRecebido, setPontoRecebido] = useState(false);
  const [dataRecebimentoPonto, setDataRecebimentoPonto] = useState('');
  const [conferido, setConferido] = useState(false);
  const [foraDaFolha, setForaDaFolha] = useState(false);
  const [justificativa, setJustificativa] = useState('');
  const [baixandoPdf, setBaixandoPdf] = useState(false);

  useEffect(() => {
    if (!aberto || !dadosIniciais || !folha) return;
    const preencherPadrao =
      !dadosIniciais.mapaFrequencia &&
      dadosIniciais.diasTrabalhados >= 30 &&
      dadosIniciais.faltas === 0 &&
      dadosIniciais.diasRecessoRemunerado === 0;
    setDiasMapa(
      montarMapaBase(
        folha.ano,
        folha.mes,
        feriadosSet,
        dadosIniciais.mapaFrequencia,
        preencherPadrao
      )
    );
    setDiasTrabalhados(dadosIniciais.diasTrabalhados);
    setFaltas(dadosIniciais.faltas);
    setDiasRecesso(dadosIniciais.diasRecessoRemunerado);
    setPontoRecebido(dadosIniciais.pontoRecebido);
    setDataRecebimentoPonto(dadosIniciais.dataRecebimentoPonto || '');
    setConferido(dadosIniciais.conferido);
    setForaDaFolha(dadosIniciais.foraDaFolha);
    setJustificativa(dadosIniciais.justificativa || '');
    setPincel('F');
  }, [aberto, dadosIniciais, folha, feriadosSet]);

  const contagem = useMemo(() => {
    let p = 0;
    let f = 0;
    let j = 0;
    let r = 0;
    let h = 0;
    let s = 0;
    let vazio = 0;
    for (const c of diasMapa) {
      if (c === 'P') p++;
      else if (c === 'F') f++;
      else if (c === 'J') j++;
      else if (c === 'R') r++;
      else if (c === 'H') h++;
      else if (c === 'S') s++;
      else vazio++;
    }
    return { p, f, j, r, h, s, vazio };
  }, [diasMapa]);

  const previewCalculo = useMemo(() => {
    if (!folha || !dadosIniciais) return null;
    return calcularLancamentoEstagio({
      diasTrabalhados,
      faltas,
      diasRecessoRemunerado: diasRecesso,
      valorBolsaBase: dadosIniciais.valorBolsaBase,
      valorTransporteBase: dadosIniciais.valorTransporteBase,
      taxaCiee: folha.valorTaxaCieePadrao,
      formula: folha.formulaRegra,
      foraDaFolha,
    });
  }, [folha, dadosIniciais, diasTrabalhados, faltas, diasRecesso, foraDaFolha]);

  if (!aberto || !estagiario || !folha || !dadosIniciais) return null;

  const diasNoMes = new Date(ano, mes, 0).getDate();
  const primeiroDiaSemana = new Date(ano, mes - 1, 1).getDay();

  function sincronizarTotaisComMapa(novoMapa: CodigoDiaFrequencia[]) {
    let fCount = 0;
    let rCount = 0;
    let ativosMarcados = 0;
    let diasUteisTotais = 0;

    for (let i = 0; i < novoMapa.length; i++) {
      const ch = novoMapa[i];
      const dia = i + 1;
      const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
      const dow = new Date(ano, mes - 1, dia).getDay();
      const isWeekendOrHoliday = dow === 0 || dow === 6 || feriadosSet.has(iso);
      if (!isWeekendOrHoliday) diasUteisTotais++;

      if (ch === 'F') fCount++;
      if (ch === 'R') rCount++;
      if (ch === 'P' || ch === 'J' || ch === 'F') ativosMarcados++;
    }

    setFaltas(Math.min(31, fCount));
    const recessoCalc = Math.min(30, rCount);
    setDiasRecesso(recessoCalc);

    if (recessoCalc > 0) {
      setDiasTrabalhados(Math.max(0, 30 - recessoCalc));
    } else if (ativosMarcados > 0 && diasUteisTotais > 0) {
      if (ativosMarcados >= diasUteisTotais) {
        setDiasTrabalhados(30);
      } else {
        setDiasTrabalhados(Math.min(30, Math.round((ativosMarcados / diasUteisTotais) * 30)));
      }
    }
  }

  function handleClickDia(index: number) {
    if (bloqueado) return;
    const dia = index + 1;
    const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    const dow = new Date(ano, mes - 1, dia).getDay();
    const isWeekend = dow === 0 || dow === 6;
    const isHoliday = feriadosSet.has(iso);

    setDiasMapa((prev) => {
      const next = [...prev];
      if (pincel === '-') {
        next[index] = isWeekend ? 'S' : isHoliday ? 'H' : '-';
      } else if (next[index] === pincel) {
        // Clicar novamente no mesmo status alterna de volta para Presença (dia útil) ou padrão
        next[index] = isWeekend ? 'S' : isHoliday ? 'H' : 'P';
      } else {
        next[index] = pincel;
      }
      sincronizarTotaisComMapa(next);
      return next;
    });
  }

  function aplicarPresetMesIntegral() {
    if (bloqueado) return;
    const novo = montarMapaBase(ano, mes, feriadosSet, '', true);
    setDiasMapa(novo);
    setDiasTrabalhados(30);
    setFaltas(0);
    setDiasRecesso(0);
  }

  function aplicarPresetRecesso(qtdDias: 15 | 30) {
    if (bloqueado) return;
    const novo = montarMapaBase(ano, mes, feriadosSet, '', true);
    const limite = Math.min(qtdDias, novo.length);
    for (let i = 0; i < limite; i++) {
      novo[i] = 'R';
    }
    setDiasMapa(novo);
    setDiasRecesso(qtdDias);
    setDiasTrabalhados(Math.max(0, 30 - qtdDias));
    setFaltas(0);
  }

  function limparMapa() {
    if (bloqueado) return;
    const novo = montarMapaBase(ano, mes, feriadosSet, '', false);
    setDiasMapa(novo);
  }

  function handleTogglePontoRecebido(marcado: boolean) {
    setPontoRecebido(marcado);
    if (marcado && !dataRecebimentoPonto) {
      setDataRecebimentoPonto(hojeISO());
    }
  }

  async function handleImprimirFolhaPonto() {
    if (!onBaixarFolhaPonto || !estagiario) return;
    setBaixandoPdf(true);
    try {
      await onBaixarFolhaPonto(estagiario);
    } finally {
      setBaixandoPdf(false);
    }
  }

  function handleSalvar() {
    if (!dadosIniciais) return;
    onAplicar({
      diasTrabalhados: Math.max(0, Math.min(31, Math.round(diasTrabalhados))),
      faltas: Math.max(0, Math.min(31, Math.round(faltas))),
      diasRecessoRemunerado: Math.max(0, Math.min(30, Math.round(diasRecesso))),
      valorBolsaBase: dadosIniciais.valorBolsaBase,
      valorTransporteBase: dadosIniciais.valorTransporteBase,
      foraDaFolha,
      conferido,
      pontoRecebido,
      dataRecebimentoPonto: pontoRecebido ? dataRecebimentoPonto || hojeISO() : '',
      mapaFrequencia: diasMapa.join(''),
      justificativa,
    });
    onClose();
  }

  const feriadosDoMes = Array.from(feriadosMap.entries()).filter(([iso]) =>
    iso.startsWith(`${ano}-${String(mes).padStart(2, '0')}-`)
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex justify-end">
      <div className="bg-white w-full max-w-2xl h-full shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Cabeçalho */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50/70">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-900 uppercase tracking-wide">
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span>
                Controle de Frequência · {NOMES_MESES[mes - 1]} / {ano}
              </span>
            </div>
            <h3 className="text-lg font-semibold text-slate-900 mt-0.5 truncate">
              {estagiario.nome}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 truncate">
              {estagiario.secretaria || 'Sem secretaria'} · {estagiario.curso} · CPF{' '}
              <span className="tabular-nums">{estagiario.cpfMascarado}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors"
            aria-label="Fechar painel de frequência"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Recebimento do ponto físico */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={pontoRecebido}
                  disabled={bloqueado}
                  onChange={(e) => handleTogglePontoRecebido(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                />
                <div>
                  <span className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-emerald-700" />
                    Folha de ponto assinada recebida da Secretaria
                  </span>
                  <span className="text-xs text-slate-500 block">
                    Marque quando a folha mensal com assinatura do estagiário e supervisor chegar ao DRH.
                  </span>
                </div>
              </label>

              {pontoRecebido && (
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-600">Recebida em:</label>
                  <input
                    type="date"
                    value={dataRecebimentoPonto}
                    disabled={bloqueado}
                    onChange={(e) => setDataRecebimentoPonto(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Barra de pincel + atalhos */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Calendário Diário de Frequência
                </h4>
                <p className="text-xs text-slate-500">
                  Escolha um marcador abaixo e clique nos dias do mês para apontar faltas ou recesso.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={bloqueado}
                  onClick={aplicarPresetMesIntegral}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Mês Integral (30d)
                </button>
                <button
                  type="button"
                  disabled={bloqueado}
                  onClick={() => aplicarPresetRecesso(15)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  15d Recesso
                </button>
                <button
                  type="button"
                  disabled={bloqueado}
                  onClick={() => aplicarPresetRecesso(30)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  30d Recesso
                </button>
                <button
                  type="button"
                  disabled={bloqueado}
                  onClick={limparMapa}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                  title="Limpar marcações"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Seletor de pincel */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {FERRAMENTAS_PINCEL.map((tool) => {
                const ativo = pincel === tool.codigo;
                return (
                  <button
                    key={tool.codigo}
                    type="button"
                    disabled={bloqueado}
                    onClick={() => setPincel(tool.codigo)}
                    title={tool.descricao}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      ativo
                        ? tool.ativoClass
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    } disabled:opacity-50`}
                  >
                    <span className="font-mono">{tool.sigla}</span>
                    <span>{tool.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Grade do calendário */}
            <div className="pt-1">
              <div className="grid grid-cols-7 gap-1.5 mb-1.5">
                {DIAS_SEMANA.map((d, idx) => (
                  <div
                    key={d}
                    className={`text-center text-[11px] font-semibold uppercase py-1 ${
                      idx === 0 || idx === 6 ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: primeiroDiaSemana }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="h-12 rounded-lg bg-slate-50/50" />
                ))}

                {Array.from({ length: diasNoMes }).map((_, idx) => {
                  const dia = idx + 1;
                  const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
                  const codigo = diasMapa[idx] || '-';
                  const nomeFeriado = feriadosMap.get(iso);

                  let cellStyle = 'bg-white border-slate-200 text-slate-700 hover:border-blue-400';
                  let tagText = '—';
                  if (codigo === 'P') {
                    cellStyle = 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100';
                    tagText = 'P';
                  } else if (codigo === 'F') {
                    cellStyle = 'bg-red-50 border-red-300 text-red-800 hover:bg-red-100';
                    tagText = 'F';
                  } else if (codigo === 'J') {
                    cellStyle = 'bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100';
                    tagText = 'J';
                  } else if (codigo === 'R') {
                    cellStyle = 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100';
                    tagText = 'R';
                  } else if (codigo === 'H') {
                    cellStyle = 'bg-indigo-50/70 border-indigo-200 text-indigo-800 hover:bg-indigo-100';
                    tagText = 'FER';
                  } else if (codigo === 'S') {
                    cellStyle = 'bg-slate-100 border-slate-200 text-slate-400 hover:bg-slate-200/70';
                    tagText = 'FDS';
                  }

                  return (
                    <button
                      key={iso}
                      type="button"
                      disabled={bloqueado}
                      onClick={() => handleClickDia(idx)}
                      title={
                        nomeFeriado
                          ? `Dia ${dia} — Feriado: ${nomeFeriado}`
                          : `Dia ${dia}/${String(mes).padStart(2, '0')} (${codigo})`
                      }
                      className={`h-12 rounded-lg border flex flex-col items-center justify-center transition-colors select-none disabled:cursor-not-allowed ${cellStyle}`}
                    >
                      <span className="text-xs font-semibold tabular-nums leading-none">{dia}</span>
                      <span className="text-[10px] font-bold tracking-tight mt-1 leading-none">
                        {tagText}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Resumo discreto do calendário + feriados */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-2.5 border-t border-slate-100">
                <span className="tabular-nums">
                  <strong className="text-emerald-800">{contagem.p}</strong> presenças ·{' '}
                  <strong className="text-red-700">{contagem.f}</strong> faltas ·{' '}
                  <strong className="text-sky-800">{contagem.j}</strong> justificadas ·{' '}
                  <strong className="text-amber-800">{contagem.r}</strong> recesso
                </span>
                {feriadosDoMes.length > 0 && (
                  <span className="text-[11px] text-indigo-800">
                    Feriados RC:{' '}
                    {feriadosDoMes
                      .map(([iso, nome]) => `${iso.slice(8, 10)}/${iso.slice(5, 7)} (${nome})`)
                      .join(' · ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Ajuste fino dos contadores da Folha (base 30 dias) */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Totais para Cálculo da Folha (Base 30 dias)
                </h4>
                <p className="text-xs text-slate-500">
                  Preenchidos automaticamente pelo calendário, com ajuste livre para contratos parciais.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {/* Dias trabalhados */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                <label className="text-[11px] font-semibold text-slate-600 uppercase block mb-2">
                  Dias Base
                </label>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    disabled={bloqueado || diasTrabalhados <= 0}
                    onClick={() => setDiasTrabalhados((v) => Math.max(0, v - 1))}
                    className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={31}
                    disabled={bloqueado}
                    value={diasTrabalhados}
                    onChange={(e) =>
                      setDiasTrabalhados(Math.max(0, Math.min(31, Number(e.target.value) || 0)))
                    }
                    className="w-12 text-center text-base font-bold text-slate-900 bg-transparent tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={bloqueado || diasTrabalhados >= 31}
                    onClick={() => setDiasTrabalhados((v) => Math.min(31, v + 1))}
                    className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Faltas */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                <label className="text-[11px] font-semibold text-red-700 uppercase block mb-2">
                  Faltas (Desconto)
                </label>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    disabled={bloqueado || faltas <= 0}
                    onClick={() => setFaltas((v) => Math.max(0, v - 1))}
                    className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={31}
                    disabled={bloqueado}
                    value={faltas}
                    onChange={(e) =>
                      setFaltas(Math.max(0, Math.min(31, Number(e.target.value) || 0)))
                    }
                    className="w-12 text-center text-base font-bold text-red-700 bg-transparent tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={bloqueado || faltas >= 31}
                    onClick={() => setFaltas((v) => Math.min(31, v + 1))}
                    className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Recesso */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                <label className="text-[11px] font-semibold text-amber-800 uppercase block mb-2">
                  Dias Recesso
                </label>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    disabled={bloqueado || diasRecesso <= 0}
                    onClick={() => setDiasRecesso((v) => Math.max(0, v - 1))}
                    className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    disabled={bloqueado}
                    value={diasRecesso}
                    onChange={(e) =>
                      setDiasRecesso(Math.max(0, Math.min(30, Number(e.target.value) || 0)))
                    }
                    className="w-12 text-center text-base font-bold text-amber-800 bg-transparent tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={bloqueado || diasRecesso >= 30}
                    onClick={() => setDiasRecesso((v) => Math.min(30, v + 1))}
                    className="w-7 h-7 rounded-md border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Prévia do cálculo financeiro */}
            {previewCalculo && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <span className="text-[11px] text-slate-500 block">Bolsa-Auxílio</span>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums">
                    {formatarMoedaBRL(previewCalculo.valorBolsaCalculado)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Aux. Transporte</span>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums">
                    {formatarMoedaBRL(previewCalculo.valorTransporteCalculado)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Recesso Remun.</span>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums">
                    {formatarMoedaBRL(previewCalculo.valorRecessoCalculado)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-blue-900 font-medium block">
                    Total Líquido
                  </span>
                  <span className="text-base font-bold text-blue-900 tabular-nums">
                    {formatarMoedaBRL(previewCalculo.valorLiquido)}
                  </span>
                </div>
              </div>
            )}

            {/* Status e Justificativa */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={conferido}
                  disabled={bloqueado}
                  onChange={(e) => setConferido(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                />
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Frequência conferida para pagamento</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={foraDaFolha}
                  disabled={bloqueado}
                  onChange={(e) => setForaDaFolha(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                />
                <span>Fora da folha nesta competência (R$ 0,00)</span>
              </label>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Observação / Justificativa (atestado, início parcial, desligamento, recesso)
              </label>
              <textarea
                rows={2}
                disabled={bloqueado}
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                maxLength={600}
                placeholder="Ex.: Atestado médico nos dias 12 e 13/05 (justificado); recesso proporcional de 15 dias..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 disabled:bg-slate-50"
              />
            </div>
          </div>
        </div>

        {/* Rodapé de ações */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
          {onBaixarFolhaPonto ? (
            <button
              type="button"
              onClick={handleImprimirFolhaPonto}
              disabled={baixandoPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              {baixandoPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4 text-blue-900" />
              )}
              Imprimir Folha de Ponto (PDF)
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-200/70 transition-colors"
            >
              Fechar
            </button>
            {!bloqueado && (
              <button
                type="button"
                onClick={handleSalvar}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-900 text-white hover:bg-blue-800 transition-colors"
              >
                <CalendarCheck2 className="w-4 h-4" />
                Aplicar na Folha
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
