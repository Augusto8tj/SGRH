import React, { useEffect, useState } from 'react';
import { Copy, Download, FileJson, FilePlus2, Loader2, Send, X } from 'lucide-react';
import type {
  Candidato,
  ConfiguracaoRH,
  DocumentoRH,
  ModuloRH,
} from '../types/database.ts';
import {
  emitirDocumentoComVinculoCandidato,
  listarCandidatosPorFiltro,
  listarConfiguracoesRH,
  listarDocumentosRH,
  registrarAuditoriaLGPD,
} from '../services/rhRepository.ts';
import {
  ehTipoDocumentoConvocacao,
  formatarDataBR,
  formatarDataExtensoPTBR,
  hojeISO,
} from '../services/domainRules.ts';
import {
  baixarBlob,
  copiarHtmlParaSEI,
  gerarPdfTextoOficial,
  interpolarTemplate,
} from '../services/documentEngine.ts';
import { CATALOGO_MODELOS_PADRAO } from '../services/templatesCatalog.ts';
import { DocsPmrcBridgeModal } from '../components/DocsPmrcBridgeModal.tsx';
import {
  exportarPacoteOfflinePmrcJson,
  inferirCategoriaPmrcPorTipo,
  montarPayloadInicialPmrc,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';

interface CentralDocumentosPageProps {
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

const TIPOS_DOCUMENTO = [
  'Portaria de Pessoal',
  'Certidão de Tempo de Serviço (CTS)',
  'Declaração Funcional',
  'Concessão de Benefício RH / Despacho',
  'Termo de Posse e Entrada em Exercício',
  'Convocação',
  'Convocação CP',
  'Convocação CP - Temporária',
  'Convocação PS',
  'Convocação PSS',
  'Memorando',
  'Ofício',
  'Despacho',
  'Relatório de Não Comparecimento',
];

export function CentralDocumentosPage({
  onNotify,
  onContextSummary,
}: CentralDocumentosPageProps) {
  const [loading, setLoading] = useState(true);
  const [documentos, setDocumentos] = useState<DocumentoRH[]>([]);
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [configs, setConfigs] = useState<Record<string, ConfiguracaoRH>>({});
  const [modalNovo, setModalNovo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [preparandoPmrcId, setPreparandoPmrcId] = useState<string | null>(null);
  const [pmrcDraft, setPmrcDraft] = useState<PmrcBridgeDraftInput | null>(null);

  const [form, setForm] = useState({
    modulo: 'concursos' as ModuloRH,
    tipoDocumento: 'Convocação CP',
    numero: '',
    ano: new Date().getFullYear(),
    seiNup: '',
    secretaria: '',
    assunto: '',
    candidatoId: '',
    eventoComparecimento: '',
    dataEmissao: hojeISO(),
    textoHtml: '',
  });

  async function carregar() {
    setLoading(true);
    try {
      const [docs, resCands, cfgs] = await Promise.all([
        listarDocumentosRH(200),
        listarCandidatosPorFiltro({ apenasConvocados: true }).catch(() => ({ itens: [] as Candidato[] })),
        listarConfiguracoesRH(),
      ]);
      setDocumentos(docs);
      setCandidatos(resCands.itens);
      setConfigs(cfgs);
      onContextSummary(
        `Central de Documentos com ${docs.length} expedientes oficiais prontos para PDF com Brasão e cópia em HTML limpo para o SEI.`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar documentos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  function preencherModeloConvocacao(candId: string, numero: string, seiNup: string, evento: string, secretaria: string) {
    const cand = candidatos.find((c) => c.id === candId);
    const base =
      CATALOGO_MODELOS_PADRAO.find((t) => t.codigo === 'convocacao_oficial_sei')?.corpoTemplate ??
      '';
    const texto = interpolarTemplate(base, {
      NUMERO_DOCUMENTO: numero || '___',
      ANO: String(form.ano),
      EDITAL_CODIGO: cand?.editalCodigo || 'EDITAL VIGENTE',
      SEI_NUP: seiNup || 'A protocolar',
      CANDIDATO_NOME: cand?.nome || 'Nome do Candidato',
      CANDIDATO_CPF_MASCARADO: cand?.cpfMascarado || '***.***.***-**',
      CARGO_NOME: cand?.cargoNome || 'Cargo',
      SECRETARIA: secretaria || cand?.secretariaDestino || 'Secretaria de destino',
      EVENTO_COMPARECIMENTO: evento || 'Conforme publicação oficial',
      DATA_EXTENSO: formatarDataExtensoPTBR(),
      ASSINANTE_DIRETOR_NOME:
        configs.assinantes_oficiais?.assinanteDiretorNome || 'Diretor(a) de Recursos Humanos',
      ASSINANTE_DIRETOR_CARGO:
        configs.assinantes_oficiais?.assinanteDiretorCargo ||
        'Diretor da Divisão de Recursos Humanos',
    });
    setForm((prev) => ({
      ...prev,
      candidatoId: candId,
      assunto: cand ? `${prev.tipoDocumento} — ${cand.nome} (${cand.cargoNome})` : prev.assunto,
      textoHtml: texto,
    }));
  }

  async function handleEmitir(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      const cand = candidatos.find((c) => c.id === form.candidatoId);
      await emitirDocumentoComVinculoCandidato({
        documento: {
          modulo: form.modulo,
          tipoDocumento: form.tipoDocumento,
          numero: form.numero || undefined,
          ano: form.ano,
          seiNup: form.seiNup || undefined,
          secretaria: form.secretaria || undefined,
          assunto: form.assunto,
          textoHtml: form.textoHtml || undefined,
          candidatoId: cand?.id,
          candidatoNome: cand?.nome,
          editalCodigo: cand?.editalCodigo,
          eventoComparecimento: form.eventoComparecimento || undefined,
          dataEmissao: form.dataEmissao,
          status: 'emitido',
        },
        candidato: cand,
      });

      setModalNovo(false);
      onNotify(
        'sucesso',
        cand && ehTipoDocumentoConvocacao(form.tipoDocumento)
          ? `Expediente emitido e vinculado automaticamente ao candidato ${cand.nome}!`
          : 'Documento oficial salvo na Central de Documentos.'
      );
      await carregar();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao emitir documento.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleCopiarSEI(docItem: DocumentoRH) {
    const ok = await copiarHtmlParaSEI(
      `${docItem.tipoDocumento}${docItem.numero ? ` nº ${docItem.numero}/${docItem.ano}` : ''}`,
      docItem.textoHtml || docItem.assunto,
      docItem.seiNup
    );
    onNotify(
      ok ? 'sucesso' : 'erro',
      ok
        ? 'HTML limpo copiado! Cole diretamente no editor de documentos do SEI.'
        : 'Não foi possível copiar para a área de transferência.'
    );
  }

  async function gerarPdfDocumentoItem(
    docItem: Omit<DocumentoRH, 'createdBy' | 'createdAt' | 'updatedAt'>
  ): Promise<{
    blob: Blob;
    nomeArquivo: string;
    titulo: string;
  }> {
    const titulo = `${docItem.tipoDocumento.toUpperCase()}${docItem.numero ? ` Nº ${docItem.numero}/${docItem.ano}` : ''}`;
    const blob = await gerarPdfTextoOficial({
      titulo,
      subtitulo: docItem.seiNup ? `Processo SEI: ${docItem.seiNup}` : docItem.assunto,
      corpo: docItem.textoHtml || docItem.assunto,
      config: {
        orgaoNome: configs.institucional_prefeitura?.orgaoNome,
        cnpj: configs.institucional_prefeitura?.cnpj,
        enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
      },
    });
    const nomeArquivo = `${docItem.tipoDocumento}_${docItem.numero || docItem.id || docItem.ano}`
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .concat('.pdf');
    return { blob, nomeArquivo, titulo };
  }

  async function handleBaixarPdf(docItem: DocumentoRH) {
    const { blob, nomeArquivo } = await gerarPdfDocumentoItem(docItem);
    baixarBlob(blob, nomeArquivo);
    await registrarAuditoriaLGPD({
      acao: 'exportar_pdf',
      entidade: 'documentos_rh',
      entidadeId: docItem.id,
      resumo: `Exportado PDF oficial: ${docItem.tipoDocumento} — ${docItem.assunto}`,
    });
  }

  async function montarDraftPmrcDeDocumento(
    docItem: Omit<DocumentoRH, 'createdBy' | 'createdAt' | 'updatedAt'>
  ): Promise<PmrcBridgeDraftInput> {
    const { blob, nomeArquivo, titulo } = await gerarPdfDocumentoItem(docItem);
    const inferido = inferirCategoriaPmrcPorTipo(docItem.tipoDocumento);
    const cand = docItem.candidatoId
      ? candidatos.find((c) => c.id === docItem.candidatoId)
      : undefined;
    return {
      idExterno: docItem.id || `SGRH-DOC-${Date.now()}`,
      numeroExterno: docItem.numero ? `${docItem.numero}/${docItem.ano}` : String(docItem.ano),
      titulo,
      assunto: docItem.assunto,
      processoSei: docItem.seiNup || '',
      secretaria: docItem.secretaria || cand?.secretariaDestino || 'Secretaria Municipal de Administração',
      categoriaOrigem: inferido.categoriaOrigem,
      tipoDocumentoSugerido: inferido.tipoDocumentoSugerido,
      servidorAlvo: {
        nome: docItem.candidatoNome || cand?.nome || '',
        matricula: '',
        cargo: cand?.cargoNome || '',
      },
      dataDocumento: docItem.dataEmissao || hojeISO(),
      conteudoTexto: docItem.textoHtml || docItem.assunto,
      dadosEstruturados: {
        tipoMovimentacao: docItem.tipoDocumento,
        lotacao: docItem.secretaria || cand?.secretariaDestino || 'Secretaria Municipal de Administração',
        vinculo: docItem.modulo === 'estagios' ? 'Estagiário (Lei 11.788/2008)' : 'Estatutário Efetivo',
      },
      pdfNomeArquivo: nomeArquivo,
      pdfBlob: blob,
    };
  }

  async function handleAbrirDocsPmrc(docItem: DocumentoRH) {
    setPreparandoPmrcId(docItem.id || 'novo');
    try {
      const draft = await montarDraftPmrcDeDocumento(docItem);
      setPmrcDraft(draft);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao preparar envio ao Docs PMRC.');
    } finally {
      setPreparandoPmrcId(null);
    }
  }

  async function handleAbrirDocsPmrcNovoRascunho(somenteExportarJson = false) {
    if (!form.assunto.trim()) {
      onNotify('erro', 'Preencha o Assunto do documento antes de integrar com o Docs PMRC.');
      return;
    }
    setPreparandoPmrcId('novo_modal');
    try {
      const cand = candidatos.find((c) => c.id === form.candidatoId);
      const docSimulado: Omit<DocumentoRH, 'createdBy' | 'createdAt' | 'updatedAt'> = {
        id: `SGRH-NEW-${Date.now()}`,
        modulo: form.modulo,
        tipoDocumento: form.tipoDocumento,
        numero: form.numero || undefined,
        ano: form.ano,
        seiNup: form.seiNup || undefined,
        secretaria: form.secretaria || cand?.secretariaDestino || undefined,
        assunto: form.assunto,
        textoHtml: form.textoHtml || form.assunto,
        candidatoId: cand?.id,
        candidatoNome: cand?.nome,
        editalCodigo: cand?.editalCodigo,
        eventoComparecimento: form.eventoComparecimento || undefined,
        dataEmissao: form.dataEmissao || hojeISO(),
        status: 'emitido',
      };
      const draft = await montarDraftPmrcDeDocumento(docSimulado);
      if (somenteExportarJson) {
        const res = await exportarPacoteOfflinePmrcJson(
          montarPayloadInicialPmrc(draft),
          draft.pdfBlob
        );
        onNotify('sucesso', `Pacote offline ${res.nomeArquivo} baixado (PMRC_BRIDGE_V1).`);
      } else {
        setPmrcDraft(draft);
      }
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao preparar pacote Docs PMRC.');
    } finally {
      setPreparandoPmrcId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Central de Expedientes Oficiais &amp; Integração SEI
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Convocações atualizam o cadastro do candidato automaticamente (regra corrigida do
            Access). Exporte em PDF com Brasão ou copie em HTML limpo para o SEI.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalNovo(true)}
          className="min-h-[40px] px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-4 h-4" />
          Emitir expediente
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Tipo / Número</th>
                <th className="py-3 px-4">Assunto / Vinculação</th>
                <th className="py-3 px-4">SEI (NUP)</th>
                <th className="py-3 px-4">Emissão</th>
                <th className="py-3 px-4 text-right">Exportar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Carregando expedientes...
                  </td>
                </tr>
              ) : documentos.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Nenhum expediente emitido ainda. Clique em "Emitir expediente" para gerar sua
                    primeira convocação, ofício ou memorando.
                  </td>
                </tr>
              ) : (
                documentos.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{d.tipoDocumento}</p>
                      <p className="text-xs font-mono text-slate-500">
                        {d.numero ? `Nº ${d.numero}/${d.ano}` : d.ano} · {d.modulo}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-900">{d.assunto}</p>
                      {d.candidatoNome && (
                        <p className="text-xs text-slate-500">
                          Candidato: {d.candidatoNome}
                          {d.secretaria ? ` · ${d.secretaria}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {d.seiNup || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {formatarDataBR(d.dataEmissao)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleCopiarSEI(d)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          HTML SEI
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBaixarPdf(d)}
                          className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF Brasão
                        </button>
                        <button
                          type="button"
                          disabled={preparandoPmrcId === d.id}
                          onClick={() => void handleAbrirDocsPmrc(d)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          {preparandoPmrcId === d.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          Docs PMRC
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Emitir Expediente */}
      {modalNovo && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">Emitir Expediente Oficial</h2>
              <button
                type="button"
                onClick={() => setModalNovo(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEmitir} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo de documento *
                  </label>
                  <select
                    value={form.tipoDocumento}
                    onChange={(e) => setForm({ ...form, tipoDocumento: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {TIPOS_DOCUMENTO.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Número / Ano
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={form.numero}
                      onChange={(e) => setForm({ ...form, numero: e.target.value })}
                      placeholder="Ex: 042"
                      className="w-1/2 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                    <input
                      type="number"
                      value={form.ano}
                      onChange={(e) => setForm({ ...form, ano: Number(e.target.value) })}
                      className="w-1/2 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Processo SEI (NUP)
                  </label>
                  <input
                    value={form.seiNup}
                    onChange={(e) => setForm({ ...form, seiNup: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Secretaria de destino
                  </label>
                  <input
                    value={form.secretaria}
                    onChange={(e) => setForm({ ...form, secretaria: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Vincular candidato (preenche modelo e atualiza convocação automaticamente)
                  </label>
                  <select
                    value={form.candidatoId}
                    onChange={(e) =>
                      preencherModeloConvocacao(
                        e.target.value,
                        form.numero,
                        form.seiNup,
                        form.eventoComparecimento,
                        form.secretaria
                      )
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Nenhum candidato vinculado</option>
                    {candidatos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} — {c.cargoNome} ({c.cpfMascarado})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Evento de comparecimento
                  </label>
                  <input
                    value={form.eventoComparecimento}
                    onChange={(e) => setForm({ ...form, eventoComparecimento: e.target.value })}
                    placeholder="Ex: Evento 15/03 às 09h"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data de emissão *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.dataEmissao}
                    onChange={(e) => setForm({ ...form, dataEmissao: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assunto *
                  </label>
                  <input
                    required
                    value={form.assunto}
                    onChange={(e) => setForm({ ...form, assunto: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Corpo do documento (pronto para PDF e SEI)
                  </label>
                  <textarea
                    rows={8}
                    value={form.textoHtml}
                    onChange={(e) => setForm({ ...form, textoHtml: e.target.value })}
                    className="w-full p-3 text-sm border border-slate-300 rounded-lg font-sans leading-relaxed"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={preparandoPmrcId === 'novo_modal'}
                    onClick={() => void handleAbrirDocsPmrcNovoRascunho(false)}
                    className="px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {preparandoPmrcId === 'novo_modal' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Enviar ao Docs PMRC
                  </button>
                  <button
                    type="button"
                    disabled={preparandoPmrcId === 'novo_modal'}
                    onClick={() => void handleAbrirDocsPmrcNovoRascunho(true)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileJson className="w-3.5 h-3.5" />
                    Exportar (.pmrc.json)
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalNovo(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={salvando}
                    className="px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2"
                  >
                    {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
                    Emitir e salvar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <DocsPmrcBridgeModal
        aberto={Boolean(pmrcDraft)}
        draft={pmrcDraft}
        onClose={() => setPmrcDraft(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
