import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {
  BookmarkCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileJson,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  Printer,
  Send,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { baixarBlob } from '../services/documentEngine.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
}

function PdfPageCanvas({ pdfDoc, pageNumber, scale }: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    async function renderPage() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setRendering(true);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.2);
        const viewport = page.getViewport({ scale });
        const outputViewport = page.getViewport({ scale: scale * dpr });

        canvas.width = Math.floor(outputViewport.width);
        canvas.height = Math.floor(outputViewport.height);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: ctx,
          viewport: outputViewport,
          canvas,
        });
        await renderTask.promise;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (!cancelled && !msg.toLowerCase().includes('cancel')) {
          console.warn('[PdfOnScreenViewer] falha ao renderizar página', pageNumber, err);
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignora cancelamento
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  return (
    <div className="relative bg-white shadow-md ring-1 ring-slate-300/80 rounded-sm overflow-hidden">
      {rendering && (
        <div className="absolute inset-0 bg-white/70 flex items-center justify-center z-10">
          <Loader2 className="w-5 h-5 text-blue-900 animate-spin" />
        </div>
      )}
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}

export interface PdfOnScreenViewerProps {
  blob: Blob | null;
  nomeArquivo: string;
  titulo?: string;
  subtitulo?: string;
  loading?: boolean;
  onCopiarSei?: () => void;
  onSalvarCentral?: () => void;
  salvandoCentral?: boolean;
  onEnviarDocsPmrc?: () => void;
  enviandoDocsPmrc?: boolean;
  onExportarPacoteJson?: () => void;
  exportandoPacoteJson?: boolean;
  protocoloDocsPmrc?: string | null;
  onToggleExpand?: () => void;
  expanded?: boolean;
  heightClassName?: string;
}

export function PdfOnScreenViewer({
  blob,
  nomeArquivo,
  titulo,
  subtitulo,
  loading = false,
  onCopiarSei,
  onSalvarCentral,
  salvandoCentral = false,
  onEnviarDocsPmrc,
  enviandoDocsPmrc = false,
  onExportarPacoteJson,
  exportandoPacoteJson = false,
  protocoloDocsPmrc,
  onToggleExpand,
  expanded = false,
  heightClassName = 'h-[72vh] min-h-[540px]',
}: PdfOnScreenViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [manualScale, setManualScale] = useState(1.05);
  const [fitScale, setFitScale] = useState(1.0);
  const [erroPdf, setErroPdf] = useState<string | null>(null);
  const [carregandoDoc, setCarregandoDoc] = useState(false);

  // Carrega o Blob gerado no PDF.js
  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;

    if (!blob) {
      setPdfDoc(null);
      setNumPages(0);
      setErroPdf(null);
      return;
    }

    setCarregandoDoc(true);
    setErroPdf(null);

    void blob
      .arrayBuffer()
      .then((buffer) => {
        if (cancelled) return;
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        return loadingTask.promise;
      })
      .then(async (doc) => {
        if (!doc || cancelled) return;
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);

        // Calcula zoom automático ideal para a largura do painel
        const firstPage = await doc.getPage(1);
        if (cancelled) return;
        const baseViewport = firstPage.getViewport({ scale: 1 });
        const containerW = (containerRef.current?.clientWidth || 720) - 48;
        const ideal = Math.max(0.55, Math.min(1.55, containerW / baseViewport.width));
        setFitScale(Number(ideal.toFixed(2)));
      })
      .catch((err) => {
        if (!cancelled) {
          setErroPdf(err instanceof Error ? err.message : 'Erro ao pré-visualizar PDF.');
        }
      })
      .finally(() => {
        if (!cancelled) setCarregandoDoc(false);
      });

    return () => {
      cancelled = true;
      try {
        void loadingTask?.destroy();
        void loadedDoc?.cleanup();
      } catch {
        // ignora limpeza
      }
    };
  }, [blob]);

  // Recalcula fit-to-width ao redimensionar container
  useEffect(() => {
    if (!pdfDoc || !containerRef.current) return;
    const el = containerRef.current;
    const observer = new ResizeObserver(() => {
      void pdfDoc.getPage(1).then((p) => {
        const vp = p.getViewport({ scale: 1 });
        const cw = Math.max(320, el.clientWidth - 48);
        const ideal = Math.max(0.55, Math.min(1.55, cw / vp.width));
        setFitScale(Number(ideal.toFixed(2)));
      });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pdfDoc]);

  const activeScale = zoomMode === 'fit' ? fitScale : manualScale;

  function irParaPagina(n: number) {
    const alvo = Math.max(1, Math.min(numPages, n));
    setCurrentPage(alvo);
    pageRefs.current[alvo - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleZoomDelta(delta: number) {
    const base = zoomMode === 'fit' ? fitScale : manualScale;
    const next = Math.max(0.55, Math.min(2.0, Number((base + delta).toFixed(2))));
    setZoomMode('manual');
    setManualScale(next);
  }

  function handleImprimir() {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = url;
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // fallback: baixa o PDF caso o navegador bloqueie impressão direta em iframe
        baixarBlob(blob, nomeArquivo);
      }
      setTimeout(() => {
        if (iframe.parentNode) document.body.removeChild(iframe);
        URL.revokeObjectURL(url);
      }, 60_000);
    };
    document.body.appendChild(iframe);
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Barra superior do Visualizador */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 truncate">
              {titulo || 'Visualizador de Documento PDF'}
            </h3>
            <p className="text-xs text-slate-500 truncate">
              {subtitulo || nomeArquivo}
              {numPages > 0 ? ` • ${numPages} ${numPages === 1 ? 'página' : 'páginas'}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Controles de Zoom */}
          <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => handleZoomDelta(-0.15)}
              title="Diminuir zoom"
              className="p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomMode('fit')}
              title="Ajustar à largura da tela"
              className={`px-2 py-1 text-xs font-mono font-medium border-x border-slate-200 ${
                zoomMode === 'fit' ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {Math.round(activeScale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => handleZoomDelta(0.15)}
              title="Aumentar zoom"
              className="p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Navegação de Páginas */}
          {numPages > 1 && (
            <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => irParaPagina(currentPage - 1)}
                className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-xs font-mono text-slate-700 tabular-nums">
                {currentPage}/{numPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= numPages}
                onClick={() => irParaPagina(currentPage + 1)}
                className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {onCopiarSei && (
            <button
              type="button"
              data-tip="btn-copiar-sei"
              onClick={onCopiarSei}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              HTML SEI
            </button>
          )}

          <button
            type="button"
            disabled={!blob}
            onClick={handleImprimir}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-40 rounded-lg inline-flex items-center gap-1"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>

          <button
            type="button"
            data-tip="btn-baixar-pdf"
            disabled={!blob}
            onClick={() => blob && baixarBlob(blob, nomeArquivo)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-40 rounded-lg inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            Baixar PDF
          </button>

          {onSalvarCentral && (
            <button
              type="button"
              data-tip="btn-registrar-central"
              disabled={!blob || salvandoCentral}
              onClick={onSalvarCentral}
              className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-40 rounded-lg inline-flex items-center gap-1"
            >
              {salvandoCentral ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BookmarkCheck className="w-3.5 h-3.5" />
              )}
              Registrar
            </button>
          )}

          {protocoloDocsPmrc && (
            <span
              title={`Já enviado ao Docs PMRC — Protocolo ${protocoloDocsPmrc}`}
              className="px-2 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              Enviado ao Docs PMRC (Prot. <span className="font-mono">{protocoloDocsPmrc}</span>)
            </span>
          )}

          {onEnviarDocsPmrc && (
            <button
              type="button"
              data-tip="btn-enviar-docs-pmrc"
              disabled={!blob || enviandoDocsPmrc}
              onClick={onEnviarDocsPmrc}
              className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-40 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
            >
              {enviandoDocsPmrc ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Docs PMRC
            </button>
          )}

          {onExportarPacoteJson && (
            <button
              type="button"
              data-tip="btn-exportar-pmrc-json"
              disabled={!blob || exportandoPacoteJson}
              onClick={onExportarPacoteJson}
              title="Exportar pacote portátil PMRC_BRIDGE_V1 (.pmrc.json) para importação offline no Docs PMRC"
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-40 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
            >
              {exportandoPacoteJson ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileJson className="w-3.5 h-3.5" />
              )}
              .pmrc.json
            </button>
          )}

          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              title={expanded ? 'Restaurar tamanho' : 'Expandir tela cheia'}
              className="p-1.5 text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg"
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Área de Visualização das Páginas PDF */}
      <div
        ref={containerRef}
        className={`${heightClassName} overflow-auto bg-slate-200/80 p-5 flex flex-col items-center gap-5`}
      >
        {loading || carregandoDoc ? (
          <div className="my-auto flex flex-col items-center gap-2.5 text-slate-600">
            <Loader2 className="w-7 h-7 text-blue-900 animate-spin" />
            <p className="text-xs font-medium">Renderizando documento oficial PMRC...</p>
          </div>
        ) : erroPdf ? (
          <div className="my-auto max-w-md bg-white border border-rose-200 rounded-xl p-5 text-center space-y-2">
            <p className="text-sm font-semibold text-rose-700">
              Não foi possível exibir a pré-visualização na tela
            </p>
            <p className="text-xs text-slate-600">{erroPdf}</p>
            {blob && (
              <button
                type="button"
                onClick={() => baixarBlob(blob, nomeArquivo)}
                className="mt-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar PDF diretamente
              </button>
            )}
          </div>
        ) : !pdfDoc ? (
          <div className="my-auto text-center text-slate-500 space-y-1.5">
            <FileText className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-medium text-slate-700">
              Selecione um modelo para visualizar o PDF na tela
            </p>
            <p className="text-xs text-slate-500">
              Todas as páginas são geradas instantaneamente com Brasão PMRC e dados do cadastro.
            </p>
          </div>
        ) : (
          Array.from({ length: numPages }, (_, idx) => {
            const pageNum = idx + 1;
            return (
              <div
                key={`${nomeArquivo}_p${pageNum}`}
                ref={(el) => {
                  pageRefs.current[idx] = el;
                }}
                className="flex flex-col items-center gap-1.5"
              >
                <PdfPageCanvas pdfDoc={pdfDoc} pageNumber={pageNum} scale={activeScale} />
                <span className="text-[11px] font-mono text-slate-500">
                  Página {pageNum} de {numPages}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// =============================================================================
// MODAL FULLSCREEN PARA PRÉ-VISUALIZAÇÃO RÁPIDA DE QUALQUER PDF SALVO
// =============================================================================

interface PdfPreviewModalProps {
  aberto: boolean;
  blob: Blob | null;
  nomeArquivo: string;
  titulo: string;
  subtitulo?: string;
  onCopiarSei?: () => void;
  onEnviarDocsPmrc?: () => void;
  onExportarPacoteJson?: () => void;
  protocoloDocsPmrc?: string | null;
  onClose: () => void;
}

export function PdfPreviewModal({
  aberto,
  blob,
  nomeArquivo,
  titulo,
  subtitulo,
  onCopiarSei,
  onEnviarDocsPmrc,
  onExportarPacoteJson,
  protocoloDocsPmrc,
  onClose,
}: PdfPreviewModalProps) {
  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-6xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between">
          <span className="text-xs font-medium tracking-wide uppercase text-slate-200 truncate">
            Visualização Oficial na Tela — {titulo}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar visualizador"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-2 bg-slate-100 flex-1 overflow-hidden">
          <PdfOnScreenViewer
            blob={blob}
            nomeArquivo={nomeArquivo}
            titulo={titulo}
            subtitulo={subtitulo}
            onCopiarSei={onCopiarSei}
            onEnviarDocsPmrc={onEnviarDocsPmrc}
            onExportarPacoteJson={onExportarPacoteJson}
            protocoloDocsPmrc={protocoloDocsPmrc}
            heightClassName="h-[calc(94vh-135px)] min-h-[420px]"
          />
        </div>
      </div>
    </div>
  );
}
