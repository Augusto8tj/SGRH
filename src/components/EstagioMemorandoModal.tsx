import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BookmarkCheck,
  CheckCircle2,
  Copy,
  FileJson,
  FileText,
  Loader2,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ConfiguracaoRH,
  Estagiario,
  FolhaEstagio,
  LancamentoFolhaEstagio,
  TutorEstagio,
} from '../types/database.ts';
import {
  atualizarMetadadosFolhaEstagio,
  emitirDocumentoComVinculoCandidato,
} from '../services/rhRepository.ts';
import {
  calcularTotaisFolhaEstagio,
  formatarMoedaBRL,
  hojeISO,
} from '../services/domainRules.ts';
import { gerarDocumentoPmrc } from '../services/pmrcFormsCatalog.ts';
import {
  criarCamposPadraoPmrc,
  type PmrcGeneratedDoc,
} from '../services/pmrcPdfPrimitives.ts';
import { copiarHtmlParaSEI } from '../services/documentEngine.ts';
import {
  exportarPacoteOfflinePmrcJson,
  montarPayloadInicialPmrc,
  obterRegistroEnvioDocsPmrc,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';
import { PdfOnScreenViewer } from './PdfOnScreenViewer.tsx';

interface EstagioMemorandoModalProps {
  aberto: boolean;
  folha: FolhaEstagio | null;
  lancamentos: LancamentoFolhaEstagio[];
  estagiarios: Estagiario[];
  tutores: TutorEstagio[];
  configs: Record<string, ConfiguracaoRH>;
  onClose: () => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onFolhaAtualizada: () => Promise<void>;
  onEnviarDocsPmrc: (draft: PmrcBridgeDraftInput) => void;
  onExportarZipTransparencia: () => Promise<void>;
  exportandoZip: boolean;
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

export function EstagioMemorandoModal({
  aberto,
  folha,
  lancamentos,
  estagiarios,
  tutores,
  configs,
  onClose,
  onNotify,
  onFolhaAtualizada,
  onEnviarDocsPmrc,
  onExportarZipTransparencia,
  exportandoZip,
}: EstagioMemorandoModalProps) {
  const [numeroMemorando, setNumeroMemorando] = useState('');
  const [anoDocumento, setAnoDocumento] = useState(new Date().getFullYear());
  const [seiNup, setSeiNup] = useState('');
  const [dataEmissaoIso, setDataEmissaoIso] = useState(hojeISO());
  const [chefeRhNome, setChefeRhNome] = useState('');
  const [chefeRhCargo, setChefeRhCargo] = useState('');
  const [mascararCpfLgpd, setMascararCpfLgpd] = useState(true);

  const [docGerado, setDocGerado] = useState<PmrcGeneratedDoc | null>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [erroPdf, setErroPdf] = useState<string | null>(null);
  const [salvandoCentral, setSalvandoCentral] = useState(false);
  const [registradoCentral, setRegistradoCentral] = useState(false);
  const [exportandoJson, setExportandoJson] = useState(false);
  const [expandido, setExpandido] = useState(false);

  // Inicializa campos ao abrir o modal
  useEffect(() => {
    if (!aberto || !folha) return;
    const padrao = criarCamposPadraoPmrc(configs);
    setNumeroMemorando(folha.numeroMemorando || '');
    setAnoDocumento(folha.ano || padrao.anoDocumento);
    setSeiNup(folha.seiNup || '');
    setDataEmissaoIso(hojeISO());
    setChefeRhNome(padrao.chefeRhNome);
    setChefeRhCargo(padrao.chefeRhCargo);
    setMascararCpfLgpd(true);
    setRegistradoCentral(false);
    setExpandido(false);
  }, [aberto, folha, configs]);

  const totais = useMemo(() => calcularTotaisFolhaEstagio(lancamentos), [lancamentos]);
  const qtdNaoConferidos = useMemo(
    () => lancamentos.filter((l) => !l.foraDaFolha && !l.conferido).length,
    [lancamentos]
  );

  // Gera preview em PDF ao vivo (debounced 220ms)
  useEffect(() => {
    if (!aberto || !folha) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setGerandoPdf(true);
      setErroPdf(null);
      try {
        const custom = criarCamposPadraoPmrc(configs);
        custom.numeroDocumento = numeroMemorando.trim();
        custom.anoDocumento = anoDocumento;
        custom.seiNup = seiNup.trim();
        custom.dataEmissaoIso = dataEmissaoIso;
        custom.chefeRhNome = chefeRhNome.trim() || custom.chefeRhNome;
        custom.chefeRhCargo = chefeRhCargo.trim() || custom.chefeRhCargo;
        custom.mesCompetencia = folha.mes;
        custom.anoCompetencia = folha.ano;
        custom.valorTaxaCieeUnitario = folha.valorTaxaCieePadrao;
        custom.mascararCpfLgpd = mascararCpfLgpd;

        const resultado = await gerarDocumentoPmrc('memorando_fopag_estagiarios', {
          folhaEstagio: folha,
          lancamentosFolha: lancamentos,
          estagiarios,
          tutores,
          configs,
          custom,
        });
        if (!cancelled) {
          setDocGerado(resultado);
        }
      } catch (err) {
        if (!cancelled) {
          setErroPdf(
            err instanceof Error ? err.message : 'Falha ao gerar PDF do memorando.'
          );
          setDocGerado(null);
        }
      } finally {
        if (!cancelled) setGerandoPdf(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    aberto,
    folha,
    lancamentos,
    estagiarios,
    tutores,
    configs,
    numeroMemorando,
    anoDocumento,
    seiNup,
    dataEmissaoIso,
    chefeRhNome,
    chefeRhCargo,
    mascararCpfLgpd,
  ]);

  if (!aberto || !folha) return null;
  const folhaSegura = folha;

  const mesNome = NOMES_MESES[folhaSegura.mes - 1] || String(folhaSegura.mes).padStart(2, '0');
  const competenciaLabel = `${mesNome}/${folhaSegura.ano}`;
  const idExterno = `sgrh_memo_fopag_${folhaSegura.id || folhaSegura.competencia}`;
  const envioAnterior = obterRegistroEnvioDocsPmrc(idExterno);

  function montarDraftBridge(): PmrcBridgeDraftInput {
    return {
      idExterno,
      categoriaOrigem: 'CONCESSAO_BENEFICIO_RH',
      tipoDocumentoSugerido: 'OFICIO',
      numeroExterno: numeroMemorando.trim()
        ? `${numeroMemorando.trim()}/${anoDocumento}`
        : `FOPAG-${folhaSegura.competencia}`,
      titulo: `Memorando de Folha de Pagamento de Estagiários — ${competenciaLabel}`,
      assunto: `Encaminhamento da Folha de Pagamento de Estagiários (CIEE) — Competência ${competenciaLabel} (${totais.totalEstagiarios} estagiários · Empenho ${formatarMoedaBRL(
        totais.custoTotalMunicipio
      )})`,
      processoSei: seiNup.trim(),
      secretaria: 'Secretaria Municipal de Administração',
      departamento: 'Departamento de Recursos Humanos (DRH)',
      servidorAlvo: {
        nome: `Estagiários PMRC — ${competenciaLabel} (${totais.totalEstagiarios} ativos)`,
        matricula: '',
        cargo: 'Estagiário CIEE — Lei nº 11.788/2008',
      },
      dataDocumento: dataEmissaoIso,
      conteudoTexto: docGerado?.textoSei || '',
      pdfBlob: docGerado?.blob ?? null,
      pdfNomeArquivo:
        docGerado?.nomeArquivo || `Memorando_FoPag_Estagiarios_${folhaSegura.competencia}.pdf`,
      dadosEstruturados: {
        tipoMovimentacao: 'Fechamento de Folha de Pagamento de Estagiários',
        vigenciaInicio: `01/${String(folhaSegura.mes).padStart(2, '0')}/${folhaSegura.ano}`,
        vigenciaFim: '',
        lotacao: 'Prefeitura Municipal de Rio Claro (Multissecretarias)',
        vinculo: 'Estagiário CIEE (Lei nº 11.788/2008)',
        baseLegal: 'Lei Federal nº 11.788/2008 e Contrato Administrativo CIEE',
        competencia: folhaSegura.competencia,
        totalEstagiarios: totais.totalEstagiarios,
        totalLiquido: totais.totalLiquido,
        totalTaxaCiee: totais.totalTaxaCiee,
        totalEmpenho: totais.custoTotalMunicipio,
      },
    };
  }

  async function handleCopiarSei() {
    if (!docGerado?.textoSei) return;
    const htmlSei = `<div style="font-family: Arial, sans-serif; font-size: 11pt; line-height: 1.5;">${docGerado.textoSei
      .split('\n')
      .map((linha) => `<p style="margin: 0 0 6px 0;">${linha.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
      .join('')}</div>`;
    const ok = await copiarHtmlParaSEI(htmlSei, docGerado.textoSei);
    if (ok) {
      onNotify('sucesso', 'Texto oficial do Memorando copiado para colar direto no SEI!');
    } else {
      onNotify('erro', 'Não foi possível acessar a área de transferência.');
    }
  }

  async function handleRegistrarCentral() {
    if (!folha?.id || !docGerado) return;
    setSalvandoCentral(true);
    try {
      // 1) Salva nº do memorando e SEI NUP na folha
      await atualizarMetadadosFolhaEstagio(folha.id, {
        numeroMemorando: numeroMemorando.trim(),
        seiNup: seiNup.trim(),
      });

      // 2) Registra na Central de Documentos (documentos_rh)
      await emitirDocumentoComVinculoCandidato({
        documento: {
          modulo: 'estagios',
          tipoDocumento: 'memorando_fopag_estagiarios',
          numero: numeroMemorando.trim() || undefined,
          ano: anoDocumento,
          seiNup: seiNup.trim() || undefined,
          secretaria: 'Secretaria Municipal de Administração',
          assunto: `Memorando de Pagamento de Estagiários (CIEE) — ${competenciaLabel} — ${totais.totalEstagiarios} estagiário(s) — Empenho ${formatarMoedaBRL(
            totais.custoTotalMunicipio
          )}`,
          textoHtml: docGerado.textoSei,
          dataEmissao: dataEmissaoIso,
          status: seiNup.trim() ? 'enviado_sei' : 'emitido',
        },
      });

      setRegistradoCentral(true);
      await onFolhaAtualizada();
      onNotify(
        'sucesso',
        'Memorando registrado na Central de Documentos e vinculado a esta competência.'
      );
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao registrar memorando na Central.'
      );
    } finally {
      setSalvandoCentral(false);
    }
  }

  async function handleExportarPacoteJson() {
    if (!docGerado) return;
    setExportandoJson(true);
    try {
      const payload = montarPayloadInicialPmrc(montarDraftBridge());
      const res = await exportarPacoteOfflinePmrcJson(payload, docGerado.blob);
      onNotify('sucesso', `Pacote portátil ${res.nomeArquivo} exportado para contingência.`);
    } catch (error) {
      onNotify(
        'erro',
        error instanceof Error ? error.message : 'Erro ao exportar pacote .pmrc.json.'
      );
    } finally {
      setExportandoJson(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4">
      <div
        className={`bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden transition-all ${
          expandido ? 'w-full h-full max-w-none' : 'w-full max-w-7xl h-[92vh]'
        }`}
      >
        {/* Cabeçalho */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-900 uppercase tracking-wide">
              <FileText className="w-4 h-4 shrink-0" />
              <span>Estúdio Oficial · Memorando de Pagamento de Estagiários</span>
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-0.5 truncate">
              Competência {competenciaLabel} · {totais.totalEstagiarios} estagiário(s) · Empenho{' '}
              <span className="tabular-nums">{formatarMoedaBRL(totais.custoTotalMunicipio)}</span>
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
            aria-label="Fechar estúdio de memorando"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo dividido: parâmetros à esquerda + visualizador PDF à direita */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {!expandido && (
            <div className="w-full lg:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white overflow-y-auto p-4 space-y-4">
              {/* Alertas de conferência */}
              {lancamentos.length === 0 ? (
                <div className="border border-amber-200 bg-amber-50 rounded-xl p-3 text-xs text-amber-950 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Ainda não há lançamentos salvos nesta competência. Salve os lançamentos de
                    frequência para preencher a tabela analítica do memorando.
                  </span>
                </div>
              ) : qtdNaoConferidos > 0 ? (
                <div className="border border-amber-200 bg-amber-50/70 rounded-xl p-3 text-xs text-amber-950 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Existem <strong className="tabular-nums">{qtdNaoConferidos}</strong>{' '}
                    estagiário(s) na folha ainda sem marcação de conferência. Revise antes do envio
                    definitivo.
                  </span>
                </div>
              ) : (
                <div className="border border-emerald-200 bg-emerald-50/70 rounded-xl p-3 text-xs text-emerald-950 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    Todas as frequências ativas estão conferidas. Memorando pronto para assinatura e
                    encaminhamento à Contabilidade/Tesouraria.
                  </span>
                </div>
              )}

              {/* Resumo financeiro */}
              <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/60 space-y-2 text-xs">
                <div className="font-semibold text-slate-900">Totais do Empenho CIEE</div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Estagiários ativos na folha</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {totais.totalEstagiarios}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Total Líquido (Bolsa + VT + Recesso)</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatarMoedaBRL(totais.totalLiquido)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Taxa Adm. CIEE</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatarMoedaBRL(totais.totalTaxaCiee)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-blue-950 font-bold text-sm">
                  <span>Total Geral</span>
                  <span className="tabular-nums">
                    {formatarMoedaBRL(totais.custoTotalMunicipio)}
                  </span>
                </div>
              </div>

              {/* Campos editáveis do Memorando */}
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Nº do Memorando
                    </label>
                    <input
                      type="text"
                      value={numeroMemorando}
                      onChange={(e) => setNumeroMemorando(e.target.value)}
                      placeholder="Ex.: 048"
                      maxLength={40}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Ano</label>
                    <input
                      type="number"
                      value={anoDocumento}
                      onChange={(e) =>
                        setAnoDocumento(Number(e.target.value) || new Date().getFullYear())
                      }
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Processo SEI (NUP)
                  </label>
                  <input
                    type="text"
                    value={seiNup}
                    onChange={(e) => setSeiNup(e.target.value)}
                    placeholder="00000.000000/2026-00"
                    maxLength={60}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Data de Emissão
                  </label>
                  <input
                    type="date"
                    value={dataEmissaoIso}
                    onChange={(e) => setDataEmissaoIso(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Assinante (Chefe DRH / Responsável)
                  </label>
                  <input
                    type="text"
                    value={chefeRhNome}
                    onChange={(e) => setChefeRhNome(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  />
                  <input
                    type="text"
                    value={chefeRhCargo}
                    onChange={(e) => setChefeRhCargo(e.target.value)}
                    className="w-full mt-1.5 px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  />
                </div>

                <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={mascararCpfLgpd}
                    onChange={(e) => setMascararCpfLgpd(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                  />
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="text-xs font-medium text-slate-700">
                    Mascarar CPF no PDF (LGPD · Portal Transparência)
                  </span>
                </label>
              </div>

              {/* Ações oficiais de entrega */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <button
                  type="button"
                  onClick={handleRegistrarCentral}
                  disabled={salvandoCentral || !docGerado}
                  className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold bg-blue-900 text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
                >
                  {salvandoCentral ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <BookmarkCheck className="w-4 h-4" />
                  )}
                  {registradoCentral
                    ? 'Registrado na Central de Documentos'
                    : 'Registrar na Central de Documentos'}
                </button>

                <button
                  type="button"
                  onClick={() => onEnviarDocsPmrc(montarDraftBridge())}
                  disabled={!docGerado}
                  className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  {envioAnterior
                    ? `Reenviar ao Docs PMRC (${envioAnterior.protocolo})`
                    : 'Enviar ao Docs PMRC'}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopiarSei}
                    disabled={!docGerado}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar SEI
                  </button>

                  <button
                    type="button"
                    onClick={handleExportarPacoteJson}
                    disabled={exportandoJson || !docGerado}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {exportandoJson ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileJson className="w-3.5 h-3.5" />
                    )}
                    .pmrc.json
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onExportarZipTransparencia}
                  disabled={exportandoZip || lancamentos.length === 0}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {exportandoZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5 text-blue-900" />
                  )}
                  Baixar 4 PDFs Transparência (.zip)
                </button>
              </div>
            </div>
          )}

          {/* Visualizador PDF oficial em tela */}
          <div className="flex-1 min-w-0 min-h-0 bg-slate-100 flex flex-col">
            {erroPdf ? (
              <div className="flex-1 flex items-center justify-center p-8 text-center">
                <div className="max-w-md space-y-2">
                  <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900">
                    Não foi possível gerar a prévia do Memorando
                  </p>
                  <p className="text-xs text-slate-600">{erroPdf}</p>
                </div>
              </div>
            ) : (
              <PdfOnScreenViewer
                blob={docGerado?.blob ?? null}
                nomeArquivo={
                  docGerado?.nomeArquivo ||
                  `Memorando_FoPag_Estagiarios_${folha.competencia}.pdf`
                }
                titulo={`Memorando de Folha de Pagamento — ${competenciaLabel}`}
                subtitulo={
                  numeroMemorando.trim()
                    ? `Memorando nº ${numeroMemorando.trim()}/${anoDocumento} · A4 Paisagem`
                    : 'Documento Oficial PMRC · A4 Paisagem'
                }
                loading={gerandoPdf}
                onCopiarSei={handleCopiarSei}
                onSalvarCentral={handleRegistrarCentral}
                salvandoCentral={salvandoCentral}
                onEnviarDocsPmrc={() => onEnviarDocsPmrc(montarDraftBridge())}
                onExportarPacoteJson={handleExportarPacoteJson}
                exportandoPacoteJson={exportandoJson}
                protocoloDocsPmrc={envioAnterior?.protocolo ?? null}
                expanded={expandido}
                onToggleExpand={() => setExpandido((v) => !v)}
                heightClassName="h-full"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
