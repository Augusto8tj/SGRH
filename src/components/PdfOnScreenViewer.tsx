import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Printer,
  RefreshCw,
  Send,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { baixarBlob } from '../services/documentEngine.ts';

type PdfJsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
type PdfDocumentProxy = import('pdfjs-dist/types/src/display/api').PDFDocumentProxy;
type PdfLoadingTask = import('pdfjs-dist/types/src/display/api').PDFDocumentLoadingTask;
type PdfRenderTask = import('pdfjs-dist/types/src/display/api').RenderTask;

type ViewerEnginePreference = 'auto' | 'canvas' | 'native';
type ActiveViewerEngine = 'canvas' | 'native';

const STORAGE_KEY_PDF_MODE = 'sgrh_pdf_viewer_mode_v1';

interface LegacyEnvInfo {
  isLegacy: boolean;
  motivo: string | null;
}

/**
 * Detecta computadores com Windows 7/8 ou navegadores antigos (Chrome/Edge < 115,
 * Firefox < 120, Safari < 16.4 ou sem APIs modernas de Web Worker / AbortSignal.any).
 * Nesses ambientes, o PDF.js v6 com Module Worker (.mjs) costuma falhar ou travar;
 * usamos então o worker transpilado em linha (compatível com Chrome 90+) com fallback
 * automático para o leitor nativo de PDF do navegador.
 */
function detectarAmbienteLegado(): LegacyEnvInfo {
  if (typeof navigator === 'undefined') {
    return { isLegacy: false, motivo: null };
  }
  const ua = navigator.userAgent || '';
  const isWin7Or8 = /Windows NT 6\.[123]/i.test(ua);
  const chromeMatch = ua.match(/(?:Chrome|Edg|CriOS)\/(\d+)/i);
  const ffMatch = ua.match(/Firefox\/(\d+)/i);
  const chromeVer = chromeMatch ? Number(chromeMatch[1]) : null;
  const ffVer = ffMatch ? Number(ffMatch[1]) : null;

  if (isWin7Or8) {
    return { isLegacy: true, motivo: 'Windows 7/8 detectado (modo compatibilidade ativo)' };
  }
  if (chromeVer !== null && chromeVer < 115) {
    return { isLegacy: true, motivo: `Navegador Chromium v${chromeVer} (modo compatibilidade ativo)` };
  }
  if (ffVer !== null && ffVer < 120) {
    return { isLegacy: true, motivo: `Firefox v${ffVer} (modo compatibilidade ativo)` };
  }
  if (typeof Worker === 'undefined') {
    return { isLegacy: true, motivo: 'Web Worker indisponível (modo compatibilidade ativo)' };
  }
  return { isLegacy: false, motivo: null };
}

function lerPreferenciaModo(): ViewerEnginePreference {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PDF_MODE);
    if (raw === 'canvas' || raw === 'native' || raw === 'auto') return raw;
  } catch {
    // storage indisponível
  }
  return 'auto';
}

function salvarPreferenciaModo(pref: ViewerEnginePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY_PDF_MODE, pref);
  } catch {
    // storage indisponível
  }
}

async function blobParaUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    const buf = await blob.arrayBuffer();
    return new Uint8Array(buf);
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Não foi possível ler os bytes do PDF.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Erro ao ler arquivo PDF.'));
    reader.readAsArrayBuffer(blob);
  });
}

function comTimeout<T>(promise: Promise<T>, ms: number, mensagem: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = window.setTimeout(() => reject(new Error(mensagem)), ms);
    promise.then(
      (val) => {
        window.clearTimeout(id);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(id);
        reject(err);
      }
    );
  });
}

let pdfjsLibPromise: Promise<PdfJsModule> | null = null;
let compatWorkerLoaded = false;

async function carregarPdfJs(usarWorkerCompatibilidade: boolean): Promise<PdfJsModule> {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  const pdfjsLib = await pdfjsLibPromise;

  if (usarWorkerCompatibilidade) {
    if (!compatWorkerLoaded) {
      // Importação dinâmica transpilada pelo Vite (alvo Chrome 90+, bundle .js comum).
      // O módulo registra automaticamente globalThis.pdfjsWorker = { WorkerMessageHandler },
      // dispensando new Worker(..., { type: 'module' }) e arquivos .mjs externos.
      const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
      const g = globalThis as unknown as { pdfjsWorker?: { WorkerMessageHandler?: unknown } };
      if (!g.pdfjsWorker?.WorkerMessageHandler && workerMod?.WorkerMessageHandler) {
        g.pdfjsWorker = { WorkerMessageHandler: workerMod.WorkerMessageHandler };
      }
      compatWorkerLoaded = true;
    }
  } else if (!compatWorkerLoaded && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    const workerAsset = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerAsset.default;
  }

  return pdfjsLib;
}

interface PdfPageCanvasProps {
  pdfDoc: PdfDocumentProxy;
  pageNumber: number;
  scale: number;
  maxDpr: number;
  onRenderError?: (errMsg: string) => void;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  maxDpr,
  onRenderError,
}: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let renderTask: PdfRenderTask | null = null;

    async function renderPage() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setRendering(true);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        const viewport = page.getViewport({ scale });
        const outputViewport = page.getViewport({ scale: scale * dpr });

        canvas.width = Math.max(1, Math.floor(outputViewport.width));
        canvas.height = Math.max(1, Math.floor(outputViewport.height));
        canvas.style.width = `${Math.max(1, Math.floor(viewport.width))}px`;
        canvas.style.height = `${Math.max(1, Math.floor(viewport.height))}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Contexto gráfico 2D indisponível neste navegador.');
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: ctx,
          viewport: outputViewport,
          canvas,
        });
        await renderTask.promise;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err || '');
        if (!cancelled && !msg.toLowerCase().includes('cancel')) {
          console.warn('[PdfOnScreenViewer] falha ao renderizar página', pageNumber, err);
          onRenderError?.(msg || 'Falha ao desenhar página PDF.');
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
  }, [pdfDoc, pageNumber, scale, maxDpr, onRenderError]);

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
  onImprimir?: () => void;
  onBaixarPdf?: () => void;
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
  onImprimir,
  onBaixarPdf,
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
  const legacyEnv = useMemo(() => detectarAmbienteLegado(), []);

  const [enginePref, setEnginePref] = useState<ViewerEnginePreference>(() => lerPreferenciaModo());
  const [fallbackNatTrigger, setFallbackNatTrigger] = useState<string | null>(null);
  const [usouCompatWorker, setUsouCompatWorker] = useState<boolean>(legacyEnv.isLegacy);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [manualScale, setManualScale] = useState(1.05);
  const [fitScale, setFitScale] = useState(1.0);
  const [erroPdf, setErroPdf] = useState<string | null>(null);
  const [carregandoDoc, setCarregandoDoc] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  // Motor efetivo em uso: respeita escolha manual ou cai para 'native' se Canvas falhar
  const activeEngine: ActiveViewerEngine =
    enginePref === 'native'
      ? 'native'
      : enginePref === 'canvas'
        ? 'canvas'
        : fallbackNatTrigger
          ? 'native'
          : 'canvas';

  // Cria e libera ObjectURL do PDF atual (usado no Leitor Nativo, Impressão e Abrir em Nova Aba)
  useEffect(() => {
    if (!blob) {
      setBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);
    return () => {
      // Pequeno atraso evita revogar URL durante impressão/abertura em andamento
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignora
        }
      }, 15_000);
    };
  }, [blob]);

  // Carrega o Blob gerado no PDF.js (quando no modo Canvas) com failover automático em 3 níveis
  useEffect(() => {
    let cancelled = false;
    let loadingTask: PdfLoadingTask | null = null;
    let loadedDoc: PdfDocumentProxy | null = null;

    if (!blob) {
      setPdfDoc(null);
      setNumPages(0);
      setErroPdf(null);
      setCarregandoDoc(false);
      return;
    }

    if (activeEngine === 'native') {
      setPdfDoc(null);
      setCarregandoDoc(false);
      setErroPdf(null);
      return;
    }

    setCarregandoDoc(true);
    setErroPdf(null);

    async function abrirComPdfJs() {
      const bytes = await blobParaUint8Array(blob!);
      if (cancelled) return;

      const tentarAbrir = async (modoCompat: boolean, timeoutMs: number): Promise<PdfDocumentProxy> => {
        const pdfjsLib = await carregarPdfJs(modoCompat);
        if (cancelled) {
          throw new Error('cancelado');
        }
        // Usa cópia do buffer porque o PDF.js pode transferir o Uint8Array ao Worker
        const copia = new Uint8Array(bytes);
        loadingTask = pdfjsLib.getDocument({
          data: copia,
          useSystemFonts: true,
          disableFontFace: modoCompat || legacyEnv.isLegacy,
        });
        return comTimeout(
          loadingTask.promise,
          timeoutMs,
          'Tempo excedido ao inicializar motor de pré-visualização PDF.'
        );
      };

      let doc: PdfDocumentProxy | null = null;
      let iniciouEmCompat = legacyEnv.isLegacy || compatWorkerLoaded;

      if (iniciouEmCompat) {
        setUsouCompatWorker(true);
        doc = await tentarAbrir(true, 9000);
      } else {
        try {
          doc = await tentarAbrir(false, 6000);
        } catch (errWorker) {
          if (cancelled) return;
          console.warn(
            '[PdfOnScreenViewer] Worker padrão falhou/excedeu tempo; ativando modo compatibilidade:',
            errWorker
          );
          try {
            void loadingTask?.destroy();
          } catch {
            // ignora
          }
          setUsouCompatWorker(true);
          doc = await tentarAbrir(true, 9000);
        }
      }

      if (!doc || cancelled) return;
      loadedDoc = doc;
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setCurrentPage(1);

      const firstPage = await doc.getPage(1);
      if (cancelled) return;
      const baseViewport = firstPage.getViewport({ scale: 1 });
      const rawWidth = containerRef.current?.clientWidth || 720;
      const containerW = Math.max(300, rawWidth - 48);
      const ideal = Math.max(0.55, Math.min(1.55, containerW / baseViewport.width));
      setFitScale(Number(ideal.toFixed(2)));
    }

    void abrirComPdfJs()
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Erro ao pré-visualizar PDF.';
        if (msg === 'cancelado') return;
        console.warn('[PdfOnScreenViewer] PDF.js falhou; alternando para leitor nativo:', err);
        if (enginePref === 'auto') {
          setFallbackNatTrigger(msg);
          setErroPdf(null);
        } else {
          setErroPdf(msg);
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
  }, [blob, activeEngine, enginePref, legacyEnv.isLegacy, reloadNonce]);

  // Recalcula fit-to-width ao redimensionar container (com fallback seguro sem ResizeObserver)
  useEffect(() => {
    if (!pdfDoc || !containerRef.current || activeEngine !== 'canvas') return;
    const el = containerRef.current;

    const recalcular = () => {
      void pdfDoc
        .getPage(1)
        .then((p) => {
          const vp = p.getViewport({ scale: 1 });
          const cw = Math.max(300, el.clientWidth - 48);
          const ideal = Math.max(0.55, Math.min(1.55, cw / vp.width));
          setFitScale(Number(ideal.toFixed(2)));
        })
        .catch(() => {
          // ignora se documento foi trocado
        });
    };

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(recalcular);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', recalcular);
    return () => window.removeEventListener('resize', recalcular);
  }, [pdfDoc, activeEngine]);

  const activeScale = zoomMode === 'fit' ? fitScale : manualScale;
  const maxDprCanvas = legacyEnv.isLegacy || usouCompatWorker ? 1.5 : 2.1;

  function handleTrocarEngine(novoModo: ActiveViewerEngine) {
    setFallbackNatTrigger(null);
    setErroPdf(null);
    setEnginePref(novoModo);
    salvarPreferenciaModo(novoModo);
    if (novoModo === 'canvas') {
      setReloadNonce((n) => n + 1);
    }
  }

  function handleCanvasRenderError(msg: string) {
    if (enginePref === 'auto') {
      setFallbackNatTrigger(`Renderização gráfica indisponível (${msg})`);
    }
  }

  function irParaPagina(n: number) {
    const alvo = Math.max(1, Math.min(numPages, n));
    setCurrentPage(alvo);
    try {
      pageRefs.current[alvo - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      pageRefs.current[alvo - 1]?.scrollIntoView();
    }
  }

  function handleZoomDelta(delta: number) {
    const base = zoomMode === 'fit' ? fitScale : manualScale;
    const next = Math.max(0.55, Math.min(2.0, Number((base + delta).toFixed(2))));
    setZoomMode('manual');
    setManualScale(next);
  }

  function handleImprimir() {
    if (!blob) return;
    onImprimir?.();
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.border = '0';
    iframe.src = url;

    let imprimiu = false;
    const dispararImpressao = () => {
      if (imprimiu) return;
      imprimiu = true;
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        baixarBlob(blob, nomeArquivo);
      }
      window.setTimeout(() => {
        if (iframe.parentNode) document.body.removeChild(iframe);
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignora
        }
      }, 60_000);
    };

    iframe.onload = dispararImpressao;
    document.body.appendChild(iframe);
    // Fallback para navegadores antigos onde onload do PDF no iframe demora ou não dispara
    window.setTimeout(() => {
      if (!imprimiu) dispararImpressao();
    }, 1800);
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
              {activeEngine === 'canvas' && numPages > 0
                ? ` • ${numPages} ${numPages === 1 ? 'página' : 'páginas'}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Seletor de Modo de Visualização (Canvas x Leitor Nativo para PCs antigos Win7/Win10) */}
          <div
            className="inline-flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden"
            title="Alternar modo de exibição do PDF (use Nativo em computadores antigos com Windows 7/10)"
          >
            <button
              type="button"
              onClick={() => handleTrocarEngine('canvas')}
              className={`px-2 py-1 text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                activeEngine === 'canvas'
                  ? 'bg-blue-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Layers className="w-3 h-3" />
              Páginas
            </button>
            <button
              type="button"
              onClick={() => handleTrocarEngine('native')}
              className={`px-2 py-1 text-[11px] font-medium inline-flex items-center gap-1 border-l border-slate-200 transition-colors ${
                activeEngine === 'native'
                  ? 'bg-blue-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Monitor className="w-3 h-3" />
              Nativo
            </button>
          </div>

          {/* Controles de Zoom (somente no modo Páginas / Canvas) */}
          {activeEngine === 'canvas' && (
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
          )}

          {/* Navegação de Páginas */}
          {activeEngine === 'canvas' && numPages > 1 && (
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
            onClick={() => {
              if (!blob) return;
              baixarBlob(blob, nomeArquivo);
              onBaixarPdf?.();
            }}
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
        className={`${heightClassName} overflow-auto bg-slate-200/80 ${
          activeEngine === 'native' && blobUrl && !loading ? 'p-2.5 flex flex-col gap-2' : 'p-5 flex flex-col items-center gap-5'
        }`}
      >
        {loading || (activeEngine === 'canvas' && carregandoDoc) ? (
          <div className="my-auto flex flex-col items-center gap-2.5 text-slate-600">
            <Loader2 className="w-7 h-7 text-blue-900 animate-spin" />
            <p className="text-xs font-medium">Renderizando documento oficial PMRC...</p>
            {usouCompatWorker && (
              <p className="text-[11px] text-slate-500">
                Modo compatibilidade ativado para este navegador
              </p>
            )}
          </div>
        ) : !blob ? (
          <div className="my-auto text-center text-slate-500 space-y-1.5">
            <FileText className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-medium text-slate-700">
              Selecione um modelo para visualizar o PDF na tela
            </p>
            <p className="text-xs text-slate-500">
              Todas as páginas são geradas instantaneamente com Brasão PMRC e dados do cadastro.
            </p>
          </div>
        ) : activeEngine === 'native' && blobUrl ? (
          <>
            <div className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 shrink-0">
              <span className="truncate">
                {fallbackNatTrigger
                  ? 'Leitor nativo ativado automaticamente para compatibilidade com este computador.'
                  : 'Exibindo pelo leitor de PDF nativo do navegador (recomendado para Windows 7/10 antigos).'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleTrocarEngine('canvas')}
                  className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Usar Páginas
                </button>
                <a
                  href={blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  Abrir em Nova Aba
                </a>
              </div>
            </div>
            <div className="w-full flex-1 min-h-[460px] bg-white border border-slate-300 rounded-lg overflow-hidden shadow-sm">
              <object
                key={blobUrl}
                data={`${blobUrl}#view=FitH`}
                type="application/pdf"
                className="w-full h-full min-h-[460px] block"
                aria-label={titulo || nomeArquivo}
              >
                <iframe
                  src={blobUrl}
                  title={titulo || nomeArquivo}
                  className="w-full h-full min-h-[460px] border-0 block"
                />
                <div className="p-6 text-center space-y-3 bg-white">
                  <p className="text-sm font-semibold text-slate-800">
                    O navegador está configurado para baixar PDFs em vez de exibi-los na página.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <a
                      href={blobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Abrir PDF em Nova Aba
                    </a>
                    <button
                      type="button"
                      onClick={() => baixarBlob(blob, nomeArquivo)}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Baixar PDF
                    </button>
                  </div>
                </div>
              </object>
            </div>
          </>
        ) : erroPdf ? (
          <div className="my-auto max-w-md bg-white border border-rose-200 rounded-xl p-5 text-center space-y-2.5">
            <p className="text-sm font-semibold text-rose-700">
              Não foi possível renderizar no modo Páginas neste navegador
            </p>
            <p className="text-xs text-slate-600">{erroPdf}</p>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => handleTrocarEngine('native')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5"
              >
                <Monitor className="w-3.5 h-3.5" />
                Abrir no Leitor Nativo
              </button>
              {blobUrl && (
                <a
                  href={blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Nova Aba
                </a>
              )}
              <button
                type="button"
                onClick={() => baixarBlob(blob, nomeArquivo)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar PDF
              </button>
            </div>
          </div>
        ) : !pdfDoc ? (
          <div className="my-auto text-center text-slate-500 space-y-2">
            <FileText className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-medium text-slate-700">
              Preparando visualização do documento...
            </p>
            <button
              type="button"
              onClick={() => handleTrocarEngine('native')}
              className="px-3 py-1.5 text-xs font-medium text-blue-900 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg inline-flex items-center gap-1.5"
            >
              <Monitor className="w-3.5 h-3.5" />
              Alternar para Leitor Nativo
            </button>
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
                <PdfPageCanvas
                  pdfDoc={pdfDoc}
                  pageNumber={pageNum}
                  scale={activeScale}
                  maxDpr={maxDprCanvas}
                  onRenderError={handleCanvasRenderError}
                />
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
  onImprimir?: () => void;
  onBaixarPdf?: () => void;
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
  onImprimir,
  onBaixarPdf,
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
            onImprimir={onImprimir}
            onBaixarPdf={onBaixarPdf}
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
