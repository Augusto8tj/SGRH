import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileJson,
  FilePlus2,
  FolderArchive,
  Layers,
  Loader2,
  Search,
  Send,
  X,
} from 'lucide-react';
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
  vincularProtocoloDocsPmrcDocumento,
} from '../services/rhRepository.ts';
import { sincronizarLotesSalvosDaNuvem } from '../services/convocacaoEngine.ts';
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
import { DocumentStudioPanel } from '../components/DocumentStudioPanel.tsx';
import { PdfPreviewModal } from '../components/PdfOnScreenViewer.tsx';
import {
  exportarPacoteOfflinePmrcJson,
  inferirCategoriaPmrcPorTipo,
  montarPayloadInicialPmrc,
  obterRegistroEnvioDocsPmrc,
  type PmrcBridgeDraftInput,
  type RespostaEnvioDocsPmrc,
} from '../services/docsPmrcBridge.ts';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';

interface CentralDocumentosPageProps {
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
  initialIntent?: CentralDocumentosIntent | null;
  onIntentConsumed?: () => void;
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
  initialIntent = null,
  onIntentConsumed,
}: CentralDocumentosPageProps) {
  const [abaAtiva, setAbaAtiva] = useState<'estudio' | 'expedientes'>('estudio');
  const [loading, setLoading] = useState(true);
  const [documentos, setDocumentos] = useState<DocumentoRH[]>([]);
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [configs, setConfigs] = useState<Record<string, ConfiguracaoRH>>({});
  const [buscaHistorico, setBuscaHistorico] = useState('');

  const [modalNovo, setModalNovo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [preparandoPmrcId, setPreparandoPmrcId] = useState<string | null>(null);
  const [pmrcDraft, setPmrcDraft] = useState<PmrcBridgeDraftInput | null>(null);
  const [envioVersao, setEnvioVersao] = useState(0);

  // Estado do visualizador na tela para Expedientes Salvos / Rascunho
  const [previewDoc, setPreviewDoc] = useState<{
    blob: Blob;
    nomeArquivo: string;
    titulo: string;
    subtitulo?: string;
    docItem?: DocumentoRH;
  } | null>(null);
  const [carregandoPreviewId, setCarregandoPreviewId] = useState<string | null>(null);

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
        listarCandidatosPorFiltro({ apenasConvocados: true }).catch(() => ({
          itens: [] as Candidato[],
        })),
        listarConfiguracoesRH(),
      ]);
      setDocumentos(docs);
      setCandidatos(resCands.itens);
      setConfigs(cfgs);
      void sincronizarLotesSalvosDaNuvem(cfgs);
      onContextSummary(
        `Central de Documentos PMRC com 39 formulários e relatórios oficiais, visualizador de PDF na tela, 5 pacotes ZIP e ${docs.length} expedientes registrados.`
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

  useEffect(() => {
    if (!initialIntent) return;
    if (initialIntent.aba) {
      setAbaAtiva(initialIntent.aba);
    } else if (initialIntent.formId || initialIntent.categoria) {
      setAbaAtiva('estudio');
    }
  }, [initialIntent]);

  const documentosFiltrados = useMemo(() => {
    const termo = buscaHistorico.trim().toLowerCase();
    if (!termo) return documentos;
    return documentos.filter(
      (d) =>
        d.tipoDocumento.toLowerCase().includes(termo) ||
        d.assunto.toLowerCase().includes(termo) ||
        (d.candidatoNome || '').toLowerCase().includes(termo) ||
        (d.seiNup || '').toLowerCase().includes(termo) ||
        (d.numero || '').toLowerCase().includes(termo)
    );
  }, [documentos, buscaHistorico]);

  function preencherModeloConvocacao(
    candId: string,
    numero: string,
    seiNup: string,
    evento: string,
    secretaria: string
  ) {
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
      setAbaAtiva('expedientes');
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

  async function handleVisualizarPdfItem(docItem: DocumentoRH) {
    setCarregandoPreviewId(docItem.id || 'item');
    try {
      const { blob, nomeArquivo, titulo } = await gerarPdfDocumentoItem(docItem);
      setPreviewDoc({
        blob,
        nomeArquivo,
        titulo,
        subtitulo: docItem.assunto,
        docItem,
      });
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao visualizar PDF.');
    } finally {
      setCarregandoPreviewId(null);
    }
  }

  async function handleVisualizarRascunhoModal() {
    if (!form.assunto.trim() && !form.textoHtml.trim()) {
      onNotify('erro', 'Preencha ao menos o Assunto ou Corpo do documento para pré-visualizar.');
      return;
    }
    setCarregandoPreviewId('rascunho_modal');
    try {
      const cand = candidatos.find((c) => c.id === form.candidatoId);
      const { blob, nomeArquivo, titulo } = await gerarPdfDocumentoItem({
        id: 'rascunho',
        modulo: form.modulo,
        tipoDocumento: form.tipoDocumento,
        numero: form.numero || undefined,
        ano: form.ano,
        seiNup: form.seiNup || undefined,
        secretaria: form.secretaria || cand?.secretariaDestino || undefined,
        assunto: form.assunto || form.tipoDocumento,
        textoHtml: form.textoHtml || form.assunto,
        dataEmissao: form.dataEmissao || hojeISO(),
        status: 'rascunho',
      });
      setPreviewDoc({
        blob,
        nomeArquivo,
        titulo,
        subtitulo: form.assunto || 'Pré-visualização do rascunho',
      });
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar pré-visualização.');
    } finally {
      setCarregandoPreviewId(null);
    }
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
      documentoRhId:
        docItem.id && !docItem.id.startsWith('SGRH-NEW-') && docItem.id !== 'rascunho'
          ? docItem.id
          : undefined,
      numeroExterno: docItem.numero ? `${docItem.numero}/${docItem.ano}` : String(docItem.ano),
      titulo,
      assunto: docItem.assunto,
      processoSei: docItem.seiNup || '',
      secretaria:
        docItem.secretaria || cand?.secretariaDestino || 'Secretaria Municipal de Administração',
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
        lotacao:
          docItem.secretaria || cand?.secretariaDestino || 'Secretaria Municipal de Administração',
        vinculo:
          docItem.modulo === 'estagios' ? 'Estagiário (Lei 11.788/2008)' : 'Estatutário Efetivo',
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

  async function handleExportarJsonDocumento(docItem: DocumentoRH) {
    setPreparandoPmrcId(`json_${docItem.id || 'item'}`);
    try {
      const draft = await montarDraftPmrcDeDocumento(docItem);
      const res = await exportarPacoteOfflinePmrcJson(montarPayloadInicialPmrc(draft), draft.pdfBlob);
      onNotify(
        'sucesso',
        `Pacote offline ${res.nomeArquivo} baixado (${
          res.incluiuPdfBase64 ? 'com PDF embutido' : 'metadados + texto'
        }).`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao exportar pacote .pmrc.json.');
    } finally {
      setPreparandoPmrcId(null);
    }
  }

  function handleEnviadoSucessoDocsPmrc(resp: RespostaEnvioDocsPmrc, draft: PmrcBridgeDraftInput) {
    setEnvioVersao((v) => v + 1);
    if (draft.documentoRhId && resp.protocolo) {
      const docId = draft.documentoRhId;
      setDocumentos((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, externalDocId: resp.protocolo } : d))
      );
      void vincularProtocoloDocsPmrcDocumento(docId, resp.protocolo).catch(() => {
        // protocolo já preservado localmente
      });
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
    <div className="space-y-5">
      {/* Cabeçalho da Central + Navegação entre Estúdio e Histórico */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Central de Documentos, Formulários &amp; Relatórios PMRC
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            40 formulários e relatórios institucionais com visualizador de PDF na tela, 6 kits ZIP em
            1 clique, preenchimento automático e cópia limpa para o SEI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              data-tip="tab-docs-estudio"
              onClick={() => setAbaAtiva('estudio')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                abaAtiva === 'estudio'
                  ? 'bg-white text-blue-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Estúdio &amp; Visualizador (40)
            </button>
            <button
              type="button"
              data-tip="tab-docs-expedientes"
              onClick={() => setAbaAtiva('expedientes')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors ${
                abaAtiva === 'expedientes'
                  ? 'bg-white text-blue-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderArchive className="w-3.5 h-3.5" />
              Expedientes Salvos ({documentos.length})
            </button>
          </div>

          <button
            type="button"
            data-tip="btn-expediente-livre"
            onClick={() => setModalNovo(true)}
            className="min-h-[38px] px-3.5 py-2 bg-blue-900 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            Expediente livre
          </button>
        </div>
      </div>

      {/* ABA 1: ESTÚDIO COMPLETO DE FORMULÁRIOS E VISUALIZADOR DE PDF NA TELA */}
      {abaAtiva === 'estudio' && (
        <DocumentStudioPanel
          candidatosIniciais={candidatos}
          configs={configs}
          onNotify={onNotify}
          onDocumentoRegistrado={carregar}
          onAbrirDocsPmrc={(draft) => setPmrcDraft(draft)}
          envioVersao={envioVersao}
          initialIntent={initialIntent}
          onIntentConsumed={onIntentConsumed}
        />
      )}

      {/* ABA 2: HISTÓRICO DE EXPEDIENTES SALVOS NO FIRESTORE */}
      {abaAtiva === 'expedientes' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs font-semibold text-slate-700">
              Expedientes emitidos e registrados ({documentosFiltrados.length})
            </p>
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                data-tip="filtro-docs-busca"
                value={buscaHistorico}
                onChange={(e) => setBuscaHistorico(e.target.value)}
                placeholder="Buscar por tipo, assunto, candidato ou SEI..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Tipo / Número</th>
                  <th className="py-3 px-4">Assunto / Vinculação</th>
                  <th className="py-3 px-4">SEI (NUP)</th>
                  <th className="py-3 px-4">Emissão</th>
                  <th className="py-3 px-4 text-right">Visualizar &amp; Exportar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Carregando expedientes...
                    </td>
                  </tr>
                ) : documentosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Nenhum expediente encontrado. Use o Estúdio para gerar e registrar documentos
                      ou clique em "Expediente livre".
                    </td>
                  </tr>
                ) : (
                  documentosFiltrados.map((d) => {
                    void envioVersao;
                    const protocoloEnviado =
                      d.externalDocId || (d.id ? obterRegistroEnvioDocsPmrc(d.id)?.protocolo : null);
                    return (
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
                        {protocoloEnviado && (
                          <p className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded">
                            <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                            Enviado ao Docs PMRC (Prot.{' '}
                            <span className="font-mono">{protocoloEnviado}</span>)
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
                            disabled={carregandoPreviewId === d.id}
                            onClick={() => void handleVisualizarPdfItem(d)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {carregandoPreviewId === d.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                            Visualizar
                          </button>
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
                            onClick={() => void handleBaixarPdf(d)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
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
                          <button
                            type="button"
                            disabled={preparandoPmrcId === `json_${d.id}`}
                            onClick={() => void handleExportarJsonDocumento(d)}
                            title="Exportar pacote offline .pmrc.json"
                            className="px-2 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {preparandoPmrcId === `json_${d.id}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <FileJson className="w-3.5 h-3.5" />
                            )}
                            .pmrc.json
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Emitir Expediente Livre */}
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
                    disabled={carregandoPreviewId === 'rascunho_modal'}
                    onClick={() => void handleVisualizarRascunhoModal()}
                    className="px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {carregandoPreviewId === 'rascunho_modal' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    Visualizar PDF
                  </button>
                  <button
                    type="button"
                    disabled={preparandoPmrcId === 'novo_modal'}
                    onClick={() => void handleAbrirDocsPmrcNovoRascunho(false)}
                    className="px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {preparandoPmrcId === 'novo_modal' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Docs PMRC
                  </button>
                  <button
                    type="button"
                    disabled={preparandoPmrcId === 'novo_modal'}
                    onClick={() => void handleAbrirDocsPmrcNovoRascunho(true)}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileJson className="w-3.5 h-3.5" />
                    .pmrc.json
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

      {/* Modal de Pré-visualização de PDF na Tela (Histórico / Rascunho) */}
      <PdfPreviewModal
        aberto={Boolean(previewDoc)}
        blob={previewDoc?.blob ?? null}
        nomeArquivo={previewDoc?.nomeArquivo ?? 'documento_pmrc.pdf'}
        titulo={previewDoc?.titulo ?? 'Documento Oficial PMRC'}
        subtitulo={previewDoc?.subtitulo}
        onCopiarSei={
          previewDoc?.docItem ? () => void handleCopiarSEI(previewDoc.docItem!) : undefined
        }
        onEnviarDocsPmrc={
          previewDoc?.docItem
            ? () => {
                const alvo = previewDoc.docItem!;
                setPreviewDoc(null);
                void handleAbrirDocsPmrc(alvo);
              }
            : undefined
        }
        onExportarPacoteJson={
          previewDoc?.docItem
            ? () => void handleExportarJsonDocumento(previewDoc.docItem!)
            : undefined
        }
        protocoloDocsPmrc={
          previewDoc?.docItem
            ? previewDoc.docItem.externalDocId ||
              (previewDoc.docItem.id
                ? obterRegistroEnvioDocsPmrc(previewDoc.docItem.id)?.protocolo
                : null)
            : null
        }
        onClose={() => setPreviewDoc(null)}
      />

      <DocsPmrcBridgeModal
        aberto={Boolean(pmrcDraft)}
        draft={pmrcDraft}
        onClose={() => setPmrcDraft(null)}
        onNotify={onNotify}
        onEnviadoSucesso={handleEnviadoSucessoDocsPmrc}
      />
    </div>
  );
}
