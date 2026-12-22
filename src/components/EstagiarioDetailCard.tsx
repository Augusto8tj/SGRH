import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  CreditCard,
  Crop,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Landmark,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import type { ContratoEstagio, Estagiario, TutorEstagio } from '../types/database.ts';
import {
  calcularMesesAcumuladosContratos,
  calcularPrazoEfetivoContrato,
  formatarCPF,
  formatarDataBR,
  formatarMoedaBRL,
  verificarTeto24Meses,
} from '../services/domainRules.ts';
import { useDrivePhotos } from '../contexts/DrivePhotosContext.tsx';
import {
  extrairNomeArquivoLimpo,
  type CandidatoFotoRef,
  type DriveFotoEntry,
  type FotosCandidatoDriveResolvidas,
} from '../services/drivePhotosService.ts';
import { CandidatePhotoAvatar, GoogleMarkIcon } from './CandidatePhotoComponents.tsx';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';

export const NIVEL_ESTAGIO_LABELS: Record<Estagiario['nivel'], string> = {
  medio: 'Ensino Médio',
  tecnico: 'Ensino Técnico',
  superior: 'Ensino Superior',
  pos_graduacao: 'Pós-Graduação',
};

export const STATUS_ESTAGIARIO_LABELS: Record<Estagiario['status'], string> = {
  ativo: 'Ativo',
  suspenso: 'Suspenso',
  desligado: 'Desligado',
};

export function estagiarioToFotoRef(e: Estagiario): CandidatoFotoRef {
  return {
    nome: e.nome,
    cpf: e.cpf,
    inscricao: e.inscricaoCiee || '',
    rg: e.rg,
    fotoArquivo: e.fotoEstagiario,
  };
}

function calcularIdade(dataIso?: string): number | null {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return null;
  const [y, m, d] = dataIso.split('-').map(Number);
  const hoje = new Date();
  let idade = hoje.getFullYear() - y;
  const mesAtual = hoje.getMonth() + 1;
  if (mesAtual < m || (mesAtual === m && hoje.getDate() < d)) idade--;
  return idade >= 0 && idade <= 120 ? idade : null;
}

function diasAteData(dataIso?: string): number | null {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return null;
  const alvo = new Date(`${dataIso}T12:00:00`);
  if (Number.isNaN(alvo.getTime())) return null;
  const hoje = new Date();
  hoje.setHours(12, 0, 0, 0);
  return Math.round((alvo.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
}

function useDriveFotoUrl(entry?: DriveFotoEntry): { url: string | null; carregando: boolean } {
  const { obterUrlFoto, obterUrlFotoEmCache } = useDrivePhotos();
  const [url, setUrl] = useState<string | null>(() => obterUrlFotoEmCache(entry));
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    let ativo = true;
    if (!entry) {
      setUrl(null);
      setCarregando(false);
      return;
    }
    const cached = obterUrlFotoEmCache(entry);
    if (cached) {
      setUrl(cached);
      setCarregando(false);
      return;
    }
    setCarregando(true);
    void obterUrlFoto(entry).then((resolved) => {
      if (ativo) {
        setUrl(resolved);
        setCarregando(false);
      }
    });
    return () => {
      ativo = false;
    };
  }, [entry, obterUrlFoto, obterUrlFotoEmCache]);

  return { url, carregando };
}

// =============================================================================
// LIGHTBOX DE FOTO DO ESTAGIÁRIO (GOOGLE DRIVE SOB DEMANDA + ENVIAR/EDITAR/APAGAR)
// =============================================================================

function sugerirNomeArquivoFotoEstagiario(
  estagiario: Pick<Estagiario, 'nome' | 'cpf' | 'inscricaoCiee' | 'fotoEstagiario'>,
  atualFileName?: string
): string {
  const atualLimpo = extrairNomeArquivoLimpo(atualFileName);
  if (atualLimpo) {
    return /\.(jpe?g|png|webp|gif)$/i.test(atualLimpo) ? atualLimpo : `${atualLimpo}.jpg`;
  }
  const cadastroLimpo = extrairNomeArquivoLimpo(estagiario.fotoEstagiario);
  if (cadastroLimpo) {
    return /\.(jpe?g|png|webp|gif)$/i.test(cadastroLimpo) ? cadastroLimpo : `${cadastroLimpo}.jpg`;
  }
  const nomeSlug = (estagiario.nome || 'Estagiario')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join('_');
  const chave =
    (estagiario.inscricaoCiee || '').replace(/[^a-zA-Z0-9]/g, '') ||
    (estagiario.cpf || '').replace(/\D/g, '').slice(0, 11);
  return `${chave ? `${chave}_` : ''}${nomeSlug || 'Foto'}.jpg`;
}

function renderizarFotoEditadaEmCanvas(params: {
  img: HTMLImageElement;
  rotacao: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  brilho: number;
  contraste: number;
  recorte3x4: boolean;
  maxDimensao: number;
}): HTMLCanvasElement {
  const { img, rotacao, zoom, offsetX, offsetY, brilho, contraste, recorte3x4, maxDimensao } =
    params;
  const rad = (rotacao * Math.PI) / 180;
  const swap = Math.abs(rotacao % 180) === 90;
  const srcW = swap ? img.naturalHeight : img.naturalWidth;
  const srcH = swap ? img.naturalWidth : img.naturalHeight;

  let outW: number;
  let outH: number;
  if (recorte3x4) {
    outH = Math.min(maxDimensao, 1200);
    outW = Math.round((outH * 3) / 4);
  } else {
    const scaleDown = Math.min(1, maxDimensao / Math.max(srcW, srcH, 1));
    outW = Math.max(1, Math.round(srcW * scaleDown));
    outH = Math.max(1, Math.round(srcH * scaleDown));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);

  // Escala base: cover para 3x4, contain para formato original
  const baseScale = recorte3x4
    ? Math.max(outW / Math.max(srcW, 1), outH / Math.max(srcH, 1))
    : Math.min(outW / Math.max(srcW, 1), outH / Math.max(srcH, 1));
  const finalScale = baseScale * zoom;

  ctx.save();
  ctx.filter = `brightness(${brilho}%) contrast(${contraste}%)`;
  ctx.translate(outW / 2 + (offsetX / 100) * outW * 0.5, outH / 2 + (offsetY / 100) * outH * 0.5);
  ctx.rotate(rad);
  ctx.scale(finalScale, finalScale);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();

  return canvas;
}

export function EstagiarioPhotoLightbox({
  estagiario,
  onClose,
  onFotoAtualizada,
  onNotify,
}: {
  estagiario: Estagiario | null;
  onClose: () => void;
  onFotoAtualizada?: (estagiario: Estagiario, novoNomeArquivo: string) => Promise<void> | void;
  onNotify?: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}) {
  const {
    conectado,
    conectando,
    pastaNome,
    pastaUrl,
    conectarDrive,
    buscarFotosCandidato,
    obterFotosEmCache,
    enviarFotoCandidatoDrive,
    excluirFotoCandidatoDrive,
  } = useDrivePhotos();

  const [resolvidas, setResolvidas] = useState<FotosCandidatoDriveResolvidas | null>(null);
  const [buscando, setBuscando] = useState(false);

  // Estados de envio, edição e exclusão no Google Drive
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editorImgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const [modoEditor, setModoEditor] = useState(false);
  const [editorSrc, setEditorSrc] = useState<string | null>(null);
  const [editorCarregandoImg, setEditorCarregandoImg] = useState(false);
  const [editorImgVersion, setEditorImgVersion] = useState(0);
  const [rotacao, setRotacao] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [brilho, setBrilho] = useState(100);
  const [contraste, setContraste] = useState(100);
  const [recorte3x4, setRecorte3x4] = useState(true);
  const [nomeArquivoEnvio, setNomeArquivoEnvio] = useState('');
  const [substituirAtual, setSubstituirAtual] = useState(true);

  const [enviandoDrive, setEnviandoDrive] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [excluindoDrive, setExcluindoDrive] = useState(false);
  const [erroAcaoDrive, setErroAcaoDrive] = useState<string | null>(null);

  const fotoRef = useMemo(
    () => (estagiario ? estagiarioToFotoRef(estagiario) : null),
    [estagiario]
  );

  // Reseta estado de edição/exclusão ao trocar de estagiário ou fechar
  useEffect(() => {
    setModoEditor(false);
    setEditorSrc(null);
    editorImgRef.current = null;
    setConfirmarExclusao(false);
    setErroAcaoDrive(null);
  }, [estagiario?.id]);

  useEffect(() => {
    let ativo = true;
    if (!fotoRef || !conectado) {
      setResolvidas(null);
      setBuscando(false);
      return;
    }
    const cached = obterFotosEmCache(fotoRef);
    if (cached?.completo) {
      setResolvidas(cached);
      setBuscando(false);
      return;
    }
    if (cached) setResolvidas(cached);
    setBuscando(true);
    void buscarFotosCandidato(fotoRef).then((res) => {
      if (!ativo) return;
      setResolvidas(res);
      setBuscando(false);
    });
    return () => {
      ativo = false;
    };
  }, [fotoRef, conectado, obterFotosEmCache, buscarFotosCandidato]);

  // Carrega imagem no objeto Image para preview no canvas do editor
  useEffect(() => {
    if (!modoEditor || !editorSrc) {
      editorImgRef.current = null;
      return;
    }
    let ativo = true;
    setEditorCarregandoImg(true);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!ativo) return;
      editorImgRef.current = img;
      setEditorCarregandoImg(false);
      setEditorImgVersion((v) => v + 1);
    };
    img.onerror = () => {
      if (!ativo) return;
      editorImgRef.current = null;
      setEditorCarregandoImg(false);
      setErroAcaoDrive('Não foi possível abrir a imagem selecionada no editor.');
    };
    img.src = editorSrc;
    return () => {
      ativo = false;
    };
  }, [modoEditor, editorSrc]);

  // Redesenha preview do canvas sempre que algum ajuste mudar
  useEffect(() => {
    const img = editorImgRef.current;
    const canvasEl = previewCanvasRef.current;
    if (!modoEditor || !img || !canvasEl) return;

    const rendered = renderizarFotoEditadaEmCanvas({
      img,
      rotacao,
      zoom,
      offsetX,
      offsetY,
      brilho,
      contraste,
      recorte3x4,
      maxDimensao: 420,
    });
    canvasEl.width = rendered.width;
    canvasEl.height = rendered.height;
    const ctx = canvasEl.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
      ctx.drawImage(rendered, 0, 0);
    }
  }, [
    modoEditor,
    editorImgVersion,
    rotacao,
    zoom,
    offsetX,
    offsetY,
    brilho,
    contraste,
    recorte3x4,
  ]);

  async function handleRebuscar() {
    if (!fotoRef || !conectado) return;
    setErroAcaoDrive(null);
    setConfirmarExclusao(false);
    setBuscando(true);
    const res = await buscarFotosCandidato(fotoRef, true);
    setResolvidas(res);
    setBuscando(false);
  }

  const retratoState = useDriveFotoUrl(resolvidas?.retrato);

  if (!estagiario) return null;

  const arquivoLimpo = extrairNomeArquivoLimpo(estagiario.fotoEstagiario);

  function resetarAjustesEditor() {
    setRotacao(0);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setBrilho(100);
    setContraste(100);
  }

  function abrirEditorComFonte(src: string, nomeSugerido: string) {
    setErroAcaoDrive(null);
    setConfirmarExclusao(false);
    resetarAjustesEditor();
    setRecorte3x4(true);
    setNomeArquivoEnvio(nomeSugerido);
    setSubstituirAtual(Boolean(resolvidas?.retrato?.id));
    setEditorSrc(src);
    setModoEditor(true);
  }

  function handleEditarFotoAtual() {
    if (!retratoState.url) return;
    const nomeSugerido = sugerirNomeArquivoFotoEstagiario(estagiario!, resolvidas?.retrato?.fileName);
    abrirEditorComFonte(retratoState.url, nomeSugerido);
  }

  function handleAbrirSeletorArquivo() {
    setErroAcaoDrive(null);
    setConfirmarExclusao(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }

  function handleArquivoSelecionado(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErroAcaoDrive('Selecione um arquivo de imagem válido (JPG, PNG ou WEBP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErroAcaoDrive('Arquivo muito grande (acima de 15 MB). Escolha uma imagem menor.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const nomeSugerido = sugerirNomeArquivoFotoEstagiario(
        estagiario!,
        resolvidas?.retrato?.fileName || file.name
      );
      abrirEditorComFonte(reader.result, nomeSugerido);
    };
    reader.onerror = () => {
      setErroAcaoDrive('Falha ao ler a imagem selecionada do dispositivo.');
    };
    reader.readAsDataURL(file);
  }

  async function handleConfirmarEnvioDrive() {
    if (!fotoRef || !editorImgRef.current || !estagiario) return;
    setEnviandoDrive(true);
    setErroAcaoDrive(null);
    try {
      const finalCanvas = renderizarFotoEditadaEmCanvas({
        img: editorImgRef.current,
        rotacao,
        zoom,
        offsetX,
        offsetY,
        brilho,
        contraste,
        recorte3x4,
        maxDimensao: 1200,
      });

      const dataUrl = finalCanvas.toDataURL('image/jpeg', 0.9);
      const base64 = dataUrl.split(',')[1] || '';
      if (!base64) {
        throw new Error('Falha ao processar a imagem para envio.');
      }

      const nomeFinalBruto =
        nomeArquivoEnvio.trim() ||
        sugerirNomeArquivoFotoEstagiario(estagiario, resolvidas?.retrato?.fileName);
      const nomeFinal = nomeFinalBruto.replace(/\.[^.]+$/, '') + '.jpg';

      const { entry, resolvidas: novasResolvidas } = await enviarFotoCandidatoDrive({
        candidato: fotoRef,
        fileName: nomeFinal,
        mimeType: 'image/jpeg',
        imageBase64: base64,
        replaceFileId: substituirAtual ? resolvidas?.retrato?.id : undefined,
        referencia: `${estagiario.nome} (${estagiario.inscricaoCiee || estagiario.cpfMascarado})`,
        slot: 'retrato',
      });

      setResolvidas(novasResolvidas);
      setModoEditor(false);
      setEditorSrc(null);
      editorImgRef.current = null;

      if (onFotoAtualizada) {
        await onFotoAtualizada(estagiario, entry.fileName);
      }

      onNotify?.(
        'sucesso',
        substituirAtual && resolvidas?.retrato?.id
          ? `Foto "${entry.fileName}" atualizada no Google Drive (anterior movida para a Lixeira).`
          : `Foto "${entry.fileName}" enviada para o Google Drive com sucesso.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar foto para o Google Drive.';
      const msgAmigavel = msg.includes('ENVIAR_FOTO_DRIVE')
        ? 'O seu Apps Script (code.gs) ainda não possui a ação de envio de fotos. Atualize o código em Configurações → Planilha Google e publique uma Nova versão.'
        : msg;
      setErroAcaoDrive(msgAmigavel);
      onNotify?.('erro', msgAmigavel);
    } finally {
      setEnviandoDrive(false);
    }
  }

  async function handleConfirmarExclusaoDrive() {
    if (!fotoRef || !resolvidas?.retrato?.id || !estagiario) return;
    setExcluindoDrive(true);
    setErroAcaoDrive(null);
    const nomeRemovido = resolvidas.retrato.fileName;
    try {
      const atualizadas = await excluirFotoCandidatoDrive({
        candidato: fotoRef,
        fileId: resolvidas.retrato.id,
        referencia: `${estagiario.nome} (${estagiario.inscricaoCiee || estagiario.cpfMascarado})`,
        slot: 'retrato',
      });
      setResolvidas(atualizadas);
      setConfirmarExclusao(false);

      if (onFotoAtualizada) {
        await onFotoAtualizada(estagiario, '');
      }

      onNotify?.('sucesso', `Foto "${nomeRemovido}" movida para a Lixeira do Google Drive.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao apagar foto no Google Drive.';
      const msgAmigavel = msg.includes('EXCLUIR_FOTO_DRIVE')
        ? 'O seu Apps Script (code.gs) ainda não possui a ação de exclusão de fotos. Atualize o código em Configurações → Planilha Google e publique uma Nova versão.'
        : msg;
      setErroAcaoDrive(msgAmigavel);
      onNotify?.('erro', msgAmigavel);
    } finally {
      setExcluindoDrive(false);
    }
  }

  function handleCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const novoX = Math.max(-100, Math.min(100, Math.round(dragStartRef.current.ox + dx * 0.6)));
    const novoY = Math.max(-100, Math.min(100, Math.round(dragStartRef.current.oy + dy * 0.6)));
    setOffsetX(novoX);
    setOffsetY(novoY);
  }

  function handleCanvasPointerUp() {
    dragStartRef.current = null;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleArquivoSelecionado}
          className="hidden"
        />

        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 truncate">{estagiario.nome}</h3>
            <p className="text-xs text-slate-500 truncate">
              {estagiario.secretaria}
              {estagiario.inscricaoCiee ? ` · CIEE ${estagiario.inscricaoCiee}` : ''} ·{' '}
              {estagiario.cpfMascarado}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {conectado && !modoEditor && (
              <button
                type="button"
                disabled={buscando || enviandoDrive || excluindoDrive}
                onClick={() => void handleRebuscar()}
                title="Atualizar busca no Google Drive"
                className="p-2 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${buscando ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar foto do estagiário"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-slate-100 min-h-[340px]">
          {erroAcaoDrive && (
            <div className="w-full mb-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-3.5 py-2.5 text-xs flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{erroAcaoDrive}</span>
              </div>
              <button
                type="button"
                onClick={() => setErroAcaoDrive(null)}
                aria-label="Fechar aviso de erro"
                className="text-rose-500 hover:text-rose-800 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!conectado ? (
            <div className="max-w-md text-center space-y-3 bg-white border border-slate-200 rounded-xl p-6">
              <Cloud className="w-8 h-8 text-blue-900 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Conectar pasta de fotos no Google Drive
              </p>
              <p className="text-xs text-slate-600">
                As fotos dos estagiários são consultadas e gerenciadas sob demanda na pasta do RH no
                Google Drive utilizando o campo <span className="font-mono">fotoEstagiario</span>,
                CIEE, CPF ou Nome.
              </p>
              <button
                type="button"
                disabled={conectando}
                onClick={() => void conectarDrive()}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 shadow-xs rounded-lg inline-flex items-center gap-2"
              >
                {conectando ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                ) : (
                  <GoogleMarkIcon className="w-4 h-4" />
                )}
                Conectar Google Drive
              </button>
            </div>
          ) : modoEditor ? (
            <div className="w-full bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-blue-900" />
                  <h4 className="text-sm font-bold text-slate-900">
                    Editor &amp; Envio de Foto para o Google Drive
                  </h4>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAbrirSeletorArquivo}
                    disabled={enviandoDrive}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Escolher outro arquivo
                  </button>
                  <button
                    type="button"
                    onClick={resetarAjustesEditor}
                    disabled={enviandoDrive}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                  >
                    Resetar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                {/* Preview interativo do Canvas */}
                <div className="md:col-span-6 flex flex-col items-center gap-2">
                  <div className="w-full bg-slate-100 border border-slate-200 rounded-lg p-3 flex items-center justify-center min-h-[260px]">
                    {editorCarregandoImg ? (
                      <div className="flex flex-col items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
                        <span>Carregando imagem no editor...</span>
                      </div>
                    ) : (
                      <canvas
                        ref={previewCanvasRef}
                        onPointerDown={handleCanvasPointerDown}
                        onPointerMove={handleCanvasPointerMove}
                        onPointerUp={handleCanvasPointerUp}
                        onPointerCancel={handleCanvasPointerUp}
                        title="Arraste sobre a foto para ajustar o enquadramento"
                        className="max-h-[280px] max-w-full rounded-md border border-slate-300 shadow-sm bg-white cursor-grab active:cursor-grabbing touch-none"
                      />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 text-center">
                    Arraste a imagem para enquadrar · saída otimizada em JPEG
                  </p>
                </div>

                {/* Controles do Editor */}
                <div className="md:col-span-6 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRotacao((r) => (r - 90 + 360) % 360)}
                      className="px-2.5 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      -90°
                    </button>
                    <button
                      type="button"
                      onClick={() => setRotacao((r) => (r + 90) % 360)}
                      className="px-2.5 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      +90°
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecorte3x4((v) => !v)}
                      className={`px-2.5 py-1.5 font-medium rounded-md inline-flex items-center gap-1 border ${
                        recorte3x4
                          ? 'bg-blue-50 text-blue-900 border-blue-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Crop className="w-3.5 h-3.5" />
                      {recorte3x4 ? 'Recorte 3×4 (RH)' : 'Formato Original'}
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>Zoom</span>
                      <span className="font-mono font-semibold">{zoom.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={2.5}
                      step={0.05}
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                      className="w-full accent-blue-900"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-600">
                        <span>Brilho</span>
                        <span className="font-mono">{brilho}%</span>
                      </div>
                      <input
                        type="range"
                        min={70}
                        max={135}
                        step={1}
                        value={brilho}
                        onChange={(e) => setBrilho(Number(e.target.value))}
                        className="w-full accent-blue-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-600">
                        <span>Contraste</span>
                        <span className="font-mono">{contraste}%</span>
                      </div>
                      <input
                        type="range"
                        min={70}
                        max={140}
                        step={1}
                        value={contraste}
                        onChange={(e) => setContraste(Number(e.target.value))}
                        className="w-full accent-blue-900"
                      />
                    </div>
                  </div>

                  <div className="space-y-1 pt-1">
                    <label
                      htmlFor="est-foto-nome-drive"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      Nome do arquivo no Google Drive
                    </label>
                    <input
                      id="est-foto-nome-drive"
                      type="text"
                      value={nomeArquivoEnvio}
                      onChange={(e) => setNomeArquivoEnvio(e.target.value)}
                      placeholder="Ex: 123456_Maria_Silva.jpg"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                    />
                  </div>

                  {resolvidas?.retrato?.id && (
                    <label className="flex items-start gap-2 pt-1 text-[11px] text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={substituirAtual}
                        onChange={(e) => setSubstituirAtual(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-900"
                      />
                      <span>
                        Substituir a foto atual no Drive (envia{' '}
                        <span className="font-mono font-semibold">
                          {resolvidas.retrato.fileName}
                        </span>{' '}
                        para a Lixeira)
                      </span>
                    </label>
                  )}

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={enviandoDrive}
                      onClick={() => {
                        setModoEditor(false);
                        setEditorSrc(null);
                        setErroAcaoDrive(null);
                      }}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={enviandoDrive || editorCarregandoImg || !editorImgRef.current}
                      onClick={() => void handleConfirmarEnvioDrive()}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {enviandoDrive ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Enviando ao Drive...
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Salvar no Google Drive
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : buscando || retratoState.carregando ? (
            <div className="text-center space-y-2.5 bg-white border border-slate-200 rounded-xl px-8 py-7">
              <Loader2 className="w-7 h-7 animate-spin text-blue-900 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Buscando foto do estagiário no Google Drive...
              </p>
              <p className="text-xs text-slate-500">Pasta "{pastaNome}"</p>
            </div>
          ) : retratoState.url ? (
            <div className="w-full flex flex-col items-center gap-3">
              <img
                src={retratoState.url}
                alt={`Foto de ${estagiario.nome}`}
                referrerPolicy="no-referrer"
                className="max-h-[400px] max-w-full rounded-lg border border-slate-300 shadow-sm bg-white object-contain"
              />
              {resolvidas?.retrato && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-600">
                  <span className="font-mono bg-white border border-slate-200 rounded-md px-2.5 py-1">
                    {pastaNome} / {resolvidas.retrato.fileName}
                  </span>
                  {resolvidas.retrato.webViewLink && (
                    <a
                      href={resolvidas.retrato.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline bg-white border border-slate-200 rounded-md px-2.5 py-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Abrir no Drive
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleAbrirSeletorArquivo}
                    disabled={excluindoDrive}
                    title="Enviar nova foto do dispositivo para o Google Drive"
                    className="inline-flex items-center gap-1 font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md px-2.5 py-1 transition-colors disabled:opacity-50"
                  >
                    <Upload className="w-3 h-3" />
                    Enviar foto
                  </button>
                  <button
                    type="button"
                    onClick={handleEditarFotoAtual}
                    disabled={excluindoDrive}
                    title="Girar, recortar 3×4, ajustar brilho/contraste ou renomear a foto atual"
                    className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-blue-900 bg-white hover:bg-blue-50 border border-slate-200 rounded-md px-2.5 py-1 transition-colors disabled:opacity-50"
                  >
                    <Edit3 className="w-3 h-3" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmarExclusao((v) => !v)}
                    disabled={excluindoDrive}
                    title="Mover a foto atual para a Lixeira do Google Drive"
                    className="inline-flex items-center gap-1 font-medium text-rose-700 hover:text-rose-800 bg-white hover:bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    Apagar
                  </button>
                </div>
              )}

              {confirmarExclusao && resolvidas?.retrato && (
                <div className="w-full max-w-lg bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-900 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Mover a foto atual para a Lixeira do Google Drive?
                      </p>
                      <p className="text-rose-800 mt-0.5">
                        O arquivo{' '}
                        <span className="font-mono font-semibold">
                          {resolvidas.retrato.fileName}
                        </span>{' '}
                        será enviado para a Lixeira do Drive e o vínculo{' '}
                        <span className="font-mono">fotoEstagiario</span> será limpo do cadastro.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={excluindoDrive}
                      onClick={() => setConfirmarExclusao(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={excluindoDrive}
                      onClick={() => void handleConfirmarExclusaoDrive()}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {excluindoDrive ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Apagando...
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-3.5 h-3.5" />
                          Confirmar exclusão
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-md text-center space-y-2.5 bg-white border border-slate-200 rounded-xl p-6">
              <Camera className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Foto não localizada na pasta "{pastaNome}"
              </p>
              {arquivoLimpo ? (
                <p className="text-xs text-slate-600">
                  Arquivo vinculado no cadastro:{' '}
                  <span className="font-mono font-semibold text-slate-900">{arquivoLimpo}</span>
                </p>
              ) : (
                <p className="text-xs text-slate-600">
                  Nenhum nome de arquivo informado em{' '}
                  <span className="font-mono">fotoEstagiario</span>. Você pode enviar a foto direto
                  por aqui ou preencher o campo em <strong>Editar Cadastro</strong>.
                </p>
              )}
              {resolvidas?.erro ? (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {resolvidas.erro}
                </p>
              ) : (
                <div className="text-left bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] font-mono text-slate-700 space-y-1">
                  {(resolvidas?.chavesBuscadas ?? []).map((c) => (
                    <div key={c}>• {c}</div>
                  ))}
                </div>
              )}
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleAbrirSeletorArquivo}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Enviar foto para o Drive
                </button>
                <a
                  href={pastaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Conferir pasta no Drive
                </a>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            Google Drive (pasta autorizada do RH · ações auditadas)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// CAMPO DE FOTO NO GOOGLE DRIVE PARA O EDITOR / CADASTRO DO ESTAGIÁRIO
// =============================================================================

export interface EstagiarioFotoFormFieldProps {
  estagiarioId?: string;
  nome: string;
  cpf: string;
  rg?: string;
  inscricaoCiee?: string;
  value: string;
  onChange: (novoValor: string) => void;
  onDriveSync?: (novoNomeArquivo: string) => Promise<void> | void;
  onNotify?: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

export function EstagiarioFotoFormField({
  estagiarioId,
  nome,
  cpf,
  rg,
  inscricaoCiee,
  value,
  onChange,
  onDriveSync,
  onNotify,
}: EstagiarioFotoFormFieldProps) {
  const {
    conectado,
    conectando,
    pastaNome,
    pastaUrl,
    conectarDrive,
    buscarFotosCandidato,
    obterFotosEmCache,
    enviarFotoCandidatoDrive,
    excluirFotoCandidatoDrive,
  } = useDrivePhotos();

  const [resolvidas, setResolvidas] = useState<FotosCandidatoDriveResolvidas | null>(null);
  const [buscando, setBuscando] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editorImgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const [modoEditor, setModoEditor] = useState(false);
  const [editorSrc, setEditorSrc] = useState<string | null>(null);
  const [editorCarregandoImg, setEditorCarregandoImg] = useState(false);
  const [editorImgVersion, setEditorImgVersion] = useState(0);
  const [rotacao, setRotacao] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [brilho, setBrilho] = useState(100);
  const [contraste, setContraste] = useState(100);
  const [recorte3x4, setRecorte3x4] = useState(true);
  const [nomeArquivoEnvio, setNomeArquivoEnvio] = useState('');
  const [substituirAtual, setSubstituirAtual] = useState(true);

  const [enviandoDrive, setEnviandoDrive] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [excluindoDrive, setExcluindoDrive] = useState(false);
  const [erroAcaoDrive, setErroAcaoDrive] = useState<string | null>(null);

  const temChaveBusca = Boolean(
    value.trim() ||
      (inscricaoCiee || '').trim() ||
      (cpf || '').replace(/\D/g, '').length >= 8 ||
      nome.trim().length >= 3
  );

  const fotoRef = useMemo<CandidatoFotoRef>(
    () => ({
      nome: nome.trim() || 'Estagiario',
      cpf: cpf.trim(),
      inscricao: (inscricaoCiee || '').trim(),
      rg: (rg || '').trim() || undefined,
      fotoArquivo: value.trim() || undefined,
    }),
    [nome, cpf, inscricaoCiee, rg, value]
  );

  // Reseta editor/confirmação ao trocar de estagiário no modal
  useEffect(() => {
    setModoEditor(false);
    setEditorSrc(null);
    editorImgRef.current = null;
    setConfirmarExclusao(false);
    setErroAcaoDrive(null);
  }, [estagiarioId]);

  useEffect(() => {
    let ativo = true;
    if (!conectado || !temChaveBusca) {
      setResolvidas(null);
      setBuscando(false);
      return;
    }
    const cached = obterFotosEmCache(fotoRef);
    if (cached?.completo) {
      setResolvidas(cached);
      setBuscando(false);
      return;
    }
    if (cached) setResolvidas(cached);
    setBuscando(true);
    const timer = window.setTimeout(() => {
      void buscarFotosCandidato(fotoRef).then((res) => {
        if (!ativo) return;
        setResolvidas(res);
        setBuscando(false);
      });
    }, 180);
    return () => {
      ativo = false;
      window.clearTimeout(timer);
    };
  }, [conectado, temChaveBusca, fotoRef, obterFotosEmCache, buscarFotosCandidato]);

  // Carrega imagem no objeto Image para o canvas do editor
  useEffect(() => {
    if (!modoEditor || !editorSrc) {
      editorImgRef.current = null;
      return;
    }
    let ativo = true;
    setEditorCarregandoImg(true);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!ativo) return;
      editorImgRef.current = img;
      setEditorCarregandoImg(false);
      setEditorImgVersion((v) => v + 1);
    };
    img.onerror = () => {
      if (!ativo) return;
      editorImgRef.current = null;
      setEditorCarregandoImg(false);
      setErroAcaoDrive('Não foi possível abrir a imagem selecionada no editor.');
    };
    img.src = editorSrc;
    return () => {
      ativo = false;
    };
  }, [modoEditor, editorSrc]);

  // Redesenha preview do canvas sempre que algum ajuste mudar
  useEffect(() => {
    const img = editorImgRef.current;
    const canvasEl = previewCanvasRef.current;
    if (!modoEditor || !img || !canvasEl) return;

    const rendered = renderizarFotoEditadaEmCanvas({
      img,
      rotacao,
      zoom,
      offsetX,
      offsetY,
      brilho,
      contraste,
      recorte3x4,
      maxDimensao: 360,
    });
    canvasEl.width = rendered.width;
    canvasEl.height = rendered.height;
    const ctx = canvasEl.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
      ctx.drawImage(rendered, 0, 0);
    }
  }, [
    modoEditor,
    editorImgVersion,
    rotacao,
    zoom,
    offsetX,
    offsetY,
    brilho,
    contraste,
    recorte3x4,
  ]);

  const retratoState = useDriveFotoUrl(resolvidas?.retrato);

  function resetarAjustesEditor() {
    setRotacao(0);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setBrilho(100);
    setContraste(100);
  }

  function abrirEditorComFonte(src: string, nomeSugerido: string) {
    setErroAcaoDrive(null);
    setConfirmarExclusao(false);
    resetarAjustesEditor();
    setRecorte3x4(true);
    setNomeArquivoEnvio(nomeSugerido);
    setSubstituirAtual(Boolean(resolvidas?.retrato?.id));
    setEditorSrc(src);
    setModoEditor(true);
  }

  function handleAbrirSeletorArquivo() {
    setErroAcaoDrive(null);
    setConfirmarExclusao(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }

  function handleArquivoSelecionado(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErroAcaoDrive('Selecione um arquivo de imagem válido (JPG, PNG ou WEBP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErroAcaoDrive('Arquivo muito grande (acima de 15 MB). Escolha uma imagem menor.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const nomeSugerido = sugerirNomeArquivoFotoEstagiario(
        { nome, cpf, inscricaoCiee, fotoEstagiario: value },
        resolvidas?.retrato?.fileName || file.name
      );
      abrirEditorComFonte(reader.result, nomeSugerido);
    };
    reader.onerror = () => {
      setErroAcaoDrive('Falha ao ler a imagem selecionada do dispositivo.');
    };
    reader.readAsDataURL(file);
  }

  function handleEditarFotoAtual() {
    if (!retratoState.url) return;
    const nomeSugerido = sugerirNomeArquivoFotoEstagiario(
      { nome, cpf, inscricaoCiee, fotoEstagiario: value },
      resolvidas?.retrato?.fileName
    );
    abrirEditorComFonte(retratoState.url, nomeSugerido);
  }

  async function handleRebuscar() {
    if (!conectado || !temChaveBusca) return;
    setErroAcaoDrive(null);
    setConfirmarExclusao(false);
    setBuscando(true);
    const res = await buscarFotosCandidato(fotoRef, true);
    setResolvidas(res);
    setBuscando(false);
  }

  async function handleConfirmarEnvioDrive() {
    if (!editorImgRef.current) return;
    setEnviandoDrive(true);
    setErroAcaoDrive(null);
    try {
      const finalCanvas = renderizarFotoEditadaEmCanvas({
        img: editorImgRef.current,
        rotacao,
        zoom,
        offsetX,
        offsetY,
        brilho,
        contraste,
        recorte3x4,
        maxDimensao: 1200,
      });

      const dataUrl = finalCanvas.toDataURL('image/jpeg', 0.9);
      const base64 = dataUrl.split(',')[1] || '';
      if (!base64) {
        throw new Error('Falha ao processar a imagem para envio.');
      }

      const nomeFinalBruto =
        nomeArquivoEnvio.trim() ||
        sugerirNomeArquivoFotoEstagiario(
          { nome, cpf, inscricaoCiee, fotoEstagiario: value },
          resolvidas?.retrato?.fileName
        );
      const nomeFinal = nomeFinalBruto.replace(/\.[^.]+$/, '') + '.jpg';

      const { entry, resolvidas: novasResolvidas } = await enviarFotoCandidatoDrive({
        candidato: fotoRef,
        fileName: nomeFinal,
        mimeType: 'image/jpeg',
        imageBase64: base64,
        replaceFileId: substituirAtual ? resolvidas?.retrato?.id : undefined,
        referencia: `${nome.trim() || 'Estagiário'} (${inscricaoCiee || cpf || 'cadastro'})`,
        slot: 'retrato',
      });

      setResolvidas(novasResolvidas);
      setModoEditor(false);
      setEditorSrc(null);
      editorImgRef.current = null;
      onChange(entry.fileName);

      if (onDriveSync) {
        await onDriveSync(entry.fileName);
      }

      onNotify?.(
        'sucesso',
        substituirAtual && resolvidas?.retrato?.id
          ? `Foto "${entry.fileName}" atualizada no Google Drive (anterior movida para a Lixeira).`
          : `Foto "${entry.fileName}" enviada para o Google Drive e vinculada ao cadastro.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar foto para o Google Drive.';
      const msgAmigavel = msg.includes('ENVIAR_FOTO_DRIVE')
        ? 'O seu Apps Script (code.gs) ainda não possui a ação de envio de fotos. Atualize o código em Configurações → Planilha Google e publique uma Nova versão.'
        : msg;
      setErroAcaoDrive(msgAmigavel);
      onNotify?.('erro', msgAmigavel);
    } finally {
      setEnviandoDrive(false);
    }
  }

  async function handleConfirmarExclusaoDrive() {
    if (!resolvidas?.retrato?.id) return;
    setExcluindoDrive(true);
    setErroAcaoDrive(null);
    const nomeRemovido = resolvidas.retrato.fileName;
    try {
      const atualizadas = await excluirFotoCandidatoDrive({
        candidato: fotoRef,
        fileId: resolvidas.retrato.id,
        referencia: `${nome.trim() || 'Estagiário'} (${inscricaoCiee || cpf || 'cadastro'})`,
        slot: 'retrato',
      });
      setResolvidas(atualizadas);
      setConfirmarExclusao(false);
      onChange('');

      if (onDriveSync) {
        await onDriveSync('');
      }

      onNotify?.('sucesso', `Foto "${nomeRemovido}" movida para a Lixeira do Google Drive.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao apagar foto no Google Drive.';
      const msgAmigavel = msg.includes('EXCLUIR_FOTO_DRIVE')
        ? 'O seu Apps Script (code.gs) ainda não possui a ação de exclusão de fotos. Atualize o código em Configurações → Planilha Google e publique uma Nova versão.'
        : msg;
      setErroAcaoDrive(msgAmigavel);
      onNotify?.('erro', msgAmigavel);
    } finally {
      setExcluindoDrive(false);
    }
  }

  function handleCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const novoX = Math.max(-100, Math.min(100, Math.round(dragStartRef.current.ox + dx * 0.6)));
    const novoY = Math.max(-100, Math.min(100, Math.round(dragStartRef.current.oy + dy * 0.6)));
    setOffsetX(novoX);
    setOffsetY(novoY);
  }

  function handleCanvasPointerUp() {
    dragStartRef.current = null;
  }

  const temFotoDrive = Boolean(resolvidas?.retrato && retratoState.url);

  return (
    <div className="sm:col-span-3 space-y-2.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleArquivoSelecionado}
        className="hidden"
      />

      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">
          Foto no Google Drive (variável <span className="font-mono">fotoEstagiario</span>)
        </label>
        {conectado && temChaveBusca && !modoEditor && (
          <button
            type="button"
            disabled={buscando || enviandoDrive || excluindoDrive}
            onClick={() => void handleRebuscar()}
            title="Atualizar verificação da foto no Google Drive"
            className="text-[11px] font-medium text-slate-500 hover:text-blue-900 inline-flex items-center gap-1 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${buscando ? 'animate-spin' : ''}`} />
            Reverificar Drive
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-start gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
        {/* Miniatura 3x4 da foto atual */}
        <div className="w-[68px] h-[90px] rounded-lg border border-slate-300 bg-white overflow-hidden flex items-center justify-center shrink-0">
          {buscando || retratoState.carregando ? (
            <Loader2 className="w-5 h-5 animate-spin text-blue-900" />
          ) : retratoState.url ? (
            <img
              src={retratoState.url}
              alt={`Foto de ${nome || 'estagiário'}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-slate-400 px-1 text-center">
              <Camera className="w-5 h-5" />
              <span className="text-[9px] mt-1 leading-tight">Sem foto</span>
            </div>
          )}
        </div>

        {/* Campo de texto + Barra de ações do Google Drive */}
        <div className="flex-1 min-w-0 w-full space-y-2">
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Ex.: 12345.jpg ou caminho/nome do arquivo na pasta de fotos do Drive"
            className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono bg-white text-slate-900"
          />

          {!conectado ? (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                disabled={conectando}
                onClick={() => void conectarDrive()}
                className="px-2.5 py-1.5 font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {conectando ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
                ) : (
                  <GoogleMarkIcon className="w-3.5 h-3.5" />
                )}
                Conectar Google Drive para enviar/editar foto
              </button>
              <a
                href={pastaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
              >
                <FolderOpen className="w-3 h-3" />
                Abrir pasta
              </a>
            </div>
          ) : temFotoDrive && resolvidas?.retrato ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-mono text-slate-600 bg-white border border-slate-200 rounded-md px-2 py-1 max-w-[220px] truncate">
                {resolvidas.retrato.fileName}
              </span>
              {resolvidas.retrato.webViewLink && (
                <a
                  href={resolvidas.retrato.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline bg-white border border-slate-200 rounded-md px-2.5 py-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  Abrir no Drive
                </a>
              )}
              <button
                type="button"
                onClick={handleAbrirSeletorArquivo}
                disabled={excluindoDrive || enviandoDrive}
                title="Enviar nova foto do dispositivo para o Google Drive"
                className="inline-flex items-center gap-1 font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md px-2.5 py-1 transition-colors disabled:opacity-50"
              >
                <Upload className="w-3 h-3" />
                Enviar foto
              </button>
              <button
                type="button"
                onClick={handleEditarFotoAtual}
                disabled={excluindoDrive || enviandoDrive}
                title="Girar, recortar 3×4, ajustar brilho/contraste ou renomear a foto atual"
                className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-blue-900 bg-white hover:bg-blue-50 border border-slate-200 rounded-md px-2.5 py-1 transition-colors disabled:opacity-50"
              >
                <Edit3 className="w-3 h-3" />
                Editar
              </button>
              <button
                type="button"
                onClick={() => setConfirmarExclusao((v) => !v)}
                disabled={excluindoDrive || enviandoDrive}
                title="Mover a foto atual para a Lixeira do Google Drive"
                className="inline-flex items-center gap-1 font-medium text-rose-700 hover:text-rose-800 bg-white hover:bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" />
                Apagar
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={handleAbrirSeletorArquivo}
                disabled={enviandoDrive}
                className="inline-flex items-center gap-1.5 font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md px-3 py-1.5 transition-colors disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Enviar foto para o Drive
              </button>
              <a
                href={pastaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-blue-900 bg-white hover:bg-blue-50 border border-slate-200 rounded-md px-2.5 py-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Pasta "{pastaNome}"
              </a>
            </div>
          )}
        </div>
      </div>

      {erroAcaoDrive && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-3 py-2 text-xs flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{erroAcaoDrive}</span>
          </div>
          <button
            type="button"
            onClick={() => setErroAcaoDrive(null)}
            aria-label="Fechar aviso de erro"
            className="text-rose-500 hover:text-rose-800 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {confirmarExclusao && resolvidas?.retrato && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Mover a foto atual para a Lixeira do Google Drive?</p>
              <p className="text-rose-800 mt-0.5">
                O arquivo{' '}
                <span className="font-mono font-semibold">{resolvidas.retrato.fileName}</span> será
                enviado para a Lixeira do Drive e o campo{' '}
                <span className="font-mono">fotoEstagiario</span> será limpo.
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={excluindoDrive}
              onClick={() => setConfirmarExclusao(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={excluindoDrive}
              onClick={() => void handleConfirmarExclusaoDrive()}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {excluindoDrive ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Apagando...
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  Confirmar exclusão
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {modoEditor && (
        <div className="bg-white border border-blue-200 rounded-xl p-3.5 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-900" />
              <h5 className="text-xs font-bold text-slate-900">
                Editor &amp; Envio de Foto para o Google Drive
              </h5>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleAbrirSeletorArquivo}
                disabled={enviandoDrive}
                className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Upload className="w-3 h-3" />
                Outro arquivo
              </button>
              <button
                type="button"
                onClick={resetarAjustesEditor}
                disabled={enviandoDrive}
                className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
              >
                Resetar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
            <div className="md:col-span-5 flex flex-col items-center gap-1.5">
              <div className="w-full bg-slate-100 border border-slate-200 rounded-lg p-2.5 flex items-center justify-center min-h-[210px]">
                {editorCarregandoImg ? (
                  <div className="flex flex-col items-center gap-1.5 text-[11px] text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-900" />
                    <span>Carregando...</span>
                  </div>
                ) : (
                  <canvas
                    ref={previewCanvasRef}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerUp={handleCanvasPointerUp}
                    onPointerCancel={handleCanvasPointerUp}
                    title="Arraste sobre a foto para ajustar o enquadramento"
                    className="max-h-[230px] max-w-full rounded-md border border-slate-300 shadow-xs bg-white cursor-grab active:cursor-grabbing touch-none"
                  />
                )}
              </div>
              <p className="text-[10px] text-slate-500 text-center">
                Arraste a imagem para enquadrar
              </p>
            </div>

            <div className="md:col-span-7 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotacao((r) => (r - 90 + 360) % 360)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  -90°
                </button>
                <button
                  type="button"
                  onClick={() => setRotacao((r) => (r + 90) % 360)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                >
                  <RotateCw className="w-3 h-3" />
                  +90°
                </button>
                <button
                  type="button"
                  onClick={() => setRecorte3x4((v) => !v)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md inline-flex items-center gap-1 border ${
                    recorte3x4
                      ? 'bg-blue-50 text-blue-900 border-blue-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Crop className="w-3 h-3" />
                  {recorte3x4 ? 'Recorte 3×4 (RH)' : 'Formato Original'}
                </button>
              </div>

              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Zoom</span>
                  <span className="font-mono font-semibold">{zoom.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-blue-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Brilho</span>
                    <span className="font-mono">{brilho}%</span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={135}
                    step={1}
                    value={brilho}
                    onChange={(e) => setBrilho(Number(e.target.value))}
                    className="w-full accent-blue-900"
                  />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Contraste</span>
                    <span className="font-mono">{contraste}%</span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={140}
                    step={1}
                    value={contraste}
                    onChange={(e) => setContraste(Number(e.target.value))}
                    className="w-full accent-blue-900"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="est-form-foto-nome-drive"
                  className="block text-[11px] font-semibold text-slate-700"
                >
                  Nome do arquivo no Google Drive
                </label>
                <input
                  id="est-form-foto-nome-drive"
                  type="text"
                  value={nomeArquivoEnvio}
                  onChange={(e) => setNomeArquivoEnvio(e.target.value)}
                  placeholder="Ex: 123456_Maria_Silva.jpg"
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900"
                />
              </div>

              {resolvidas?.retrato?.id && (
                <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={substituirAtual}
                    onChange={(e) => setSubstituirAtual(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-900"
                  />
                  <span>
                    Substituir a foto atual no Drive (move{' '}
                    <span className="font-mono font-semibold">{resolvidas.retrato.fileName}</span>{' '}
                    para a Lixeira)
                  </span>
                </label>
              )}

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={enviandoDrive}
                  onClick={() => {
                    setModoEditor(false);
                    setEditorSrc(null);
                    setErroAcaoDrive(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={enviandoDrive || editorCarregandoImg || !editorImgRef.current}
                  onClick={() => void handleConfirmarEnvioDrive()}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {enviandoDrive ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Enviando...
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Salvar no Google Drive
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// CARD / DOSSIÊ COMPLETO DO ESTAGIÁRIO
// =============================================================================

export interface EstagiarioDetailCardProps {
  estagiario: Estagiario;
  contratos: ContratoEstagio[];
  tutorVinculado?: TutorEstagio | null;
  cpfVisivel: boolean;
  indiceAtual?: number;
  totalLista?: number;
  onAnterior?: () => void;
  onProximo?: () => void;
  onAlternarCpf: (estagiario: Estagiario) => void;
  onAbrirFotoLightbox: (estagiario: Estagiario) => void;
  onEditar: (estagiario: Estagiario) => void;
  onGerenciarContratos: (estagiario: Estagiario) => void;
  onGerarFichaPdf: (estagiario: Estagiario) => void;
  onGerarCartaPdf: (estagiario: Estagiario) => void;
  onGerarDeclaracaoPdf: (estagiario: Estagiario) => void;
  onEnviarDocsPmrc: (estagiario: Estagiario) => void;
  onAbrirFolhaPontoPdf: (estagiario: Estagiario) => void;
  onCopiarTexto: (valor: string, rotulo: string) => void;
  onAbrirTutor?: (tutorId: string) => void;
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
}

export function EstagiarioDetailCard({
  estagiario,
  contratos,
  tutorVinculado,
  cpfVisivel,
  indiceAtual,
  totalLista,
  onAnterior,
  onProximo,
  onAlternarCpf,
  onAbrirFotoLightbox,
  onEditar,
  onGerenciarContratos,
  onGerarFichaPdf,
  onGerarCartaPdf,
  onGerarDeclaracaoPdf,
  onEnviarDocsPmrc,
  onAbrirFolhaPontoPdf,
  onCopiarTexto,
  onAbrirTutor,
  onAbrirCentralDocumentos,
}: EstagiarioDetailCardProps) {
  const mesesEfetivos = useMemo(
    () => calcularMesesAcumuladosContratos(contratos, estagiario.mesesAcumuladosCnpj),
    [contratos, estagiario.mesesAcumuladosCnpj]
  );
  const teto = verificarTeto24Meses(mesesEfetivos, estagiario.pcd);
  const idade = calcularIdade(estagiario.dataNascimento);
  const fotoRef = useMemo(() => estagiarioToFotoRef(estagiario), [estagiario]);
  const fotoArquivoLimpo = extrairNomeArquivoLimpo(estagiario.fotoEstagiario);

  const percentualTeto = Math.min(100, (mesesEfetivos / 24) * 100);

  const contratoAtivo = useMemo(
    () => contratos.find((c) => c.ativo) || contratos[0] || null,
    [contratos]
  );
  const diasParaVencer = contratoAtivo ? diasAteData(contratoAtivo.dataFinal) : null;

  const statusTextClass =
    estagiario.status === 'ativo'
      ? 'text-emerald-700'
      : estagiario.status === 'suspenso'
        ? 'text-amber-700'
        : 'text-slate-500';

  const barraTetoClass = estagiario.pcd
    ? 'bg-blue-700'
    : teto.nivel === 'excedido'
      ? 'bg-rose-600'
      : teto.nivel === 'atencao'
        ? 'bg-amber-500'
        : 'bg-emerald-600';

  return (
    <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Barra superior com navegação entre fichas */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
          Ficha do Estagiário
          {typeof indiceAtual === 'number' && typeof totalLista === 'number' && totalLista > 0 && (
            <span className="font-mono font-normal text-slate-500 ml-1.5 tabular-nums">
              {indiceAtual + 1} / {totalLista}
            </span>
          )}
        </span>
        {onAnterior && onProximo && typeof totalLista === 'number' && totalLista > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onAnterior}
              disabled={indiceAtual === 0}
              title="Estagiário anterior"
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded disabled:opacity-30"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onProximo}
              disabled={indiceAtual === totalLista - 1}
              title="Próximo estagiário"
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded disabled:opacity-30"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Cabeçalho com Foto 3x4 + Nome + Metadados limpos */}
      <div className="p-4 border-b border-slate-200 flex items-start gap-3.5">
        <div className="flex flex-col items-center gap-1 shrink-0">
          <CandidatePhotoAvatar
            candidato={fotoRef}
            size="lg"
            onOpenViewer={() => onAbrirFotoLightbox(estagiario)}
          />
          <button
            type="button"
            onClick={() => onAbrirFotoLightbox(estagiario)}
            className="text-[11px] font-medium text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            <ZoomIn className="w-3 h-3" />
            Foto
          </button>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-base font-bold text-slate-900 leading-snug break-words">
            {estagiario.nome}
          </h3>
          <p className="text-xs text-slate-600">
            <span className={`font-semibold ${statusTextClass}`}>
              {STATUS_ESTAGIARIO_LABELS[estagiario.status]}
            </span>
            {' · '}
            <span>
              {estagiario.tipoRemuneracao === 'remunerado'
                ? 'Remunerado (CIEE)'
                : 'Obrigatório / Não Remunerado'}
            </span>
            {estagiario.pcd && (
              <>
                {' · '}
                <span className="font-semibold text-blue-900">PcD (Art. 11)</span>
              </>
            )}
          </p>
          <p className="text-xs text-slate-500">
            {estagiario.secretaria}
            {estagiario.setor ? ` · ${estagiario.setor}` : ''}
          </p>
          {fotoArquivoLimpo && (
            <p className="text-[11px] font-mono text-slate-400 truncate" title={estagiario.fotoEstagiario}>
              Foto Drive: {fotoArquivoLimpo}
            </p>
          )}
        </div>
      </div>

      {/* Ações rápidas principais */}
      <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => onEditar(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Edit3 className="w-3.5 h-3.5" />
          Editar
        </button>
        <button
          type="button"
          onClick={() => onGerenciarContratos(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Calendar className="w-3.5 h-3.5" />
          Contratos ({contratos.length})
        </button>
        <button
          type="button"
          onClick={() => onGerarFichaPdf(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileText className="w-3.5 h-3.5" />
          Ficha PDF
        </button>
        <button
          type="button"
          onClick={() => onGerarCartaPdf(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileText className="w-3.5 h-3.5" />
          Carta PDF
        </button>
        <button
          type="button"
          onClick={() => onGerarDeclaracaoPdf(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Award className="w-3.5 h-3.5" />
          Declaração PDF
        </button>
        <button
          type="button"
          onClick={() => onAbrirFolhaPontoPdf(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Ponto PDF
        </button>
        <button
          type="button"
          onClick={() => onEnviarDocsPmrc(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          Docs PMRC
        </button>
      </div>

      {/* Atalhos diretos para a Central de Documentos com este estagiário pré-selecionado */}
      {onAbrirCentralDocumentos && estagiario.id && (
        <div className="px-4 py-2.5 bg-blue-50/50 border-b border-slate-200 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-blue-950 uppercase tracking-wide">
              Emitir na Central de Documentos
            </span>
            <button
              type="button"
              onClick={() =>
                onAbrirCentralDocumentos({
                  categoria: 'estagios_relatorios',
                  estagiarioId: estagiario.id,
                  secretaria: estagiario.secretaria,
                  seiNup: estagiario.seiNup,
                  origemLabel: `Estagiário: ${estagiario.nome}`,
                })
              }
              className="text-[11px] font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Ver todos
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ciee_abertura_vaga_estagio', label: 'Abertura Vaga CIEE' },
                { id: 'carta_apresentacao_estagiario', label: 'Carta Apresentação' },
                { id: 'solicitacao_abertura_conta_estagiario', label: 'Conta-Salário BB' },
                { id: 'folha_frequencia_estagiario', label: 'Folha Frequência' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  onAbrirCentralDocumentos({
                    formId: item.id,
                    categoria: 'estagios_relatorios',
                    estagiarioId: estagiario.id,
                    secretaria: estagiario.secretaria,
                    seiNup: estagiario.seiNup,
                    origemLabel: `Estagiário: ${estagiario.nome}`,
                  })
                }
                className="px-2 py-1 text-[11px] font-medium text-blue-950 bg-white hover:bg-blue-100/70 border border-blue-200 rounded-md whitespace-nowrap shrink-0 transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Corpo rolável com todas as informações estruturadas */}
      <div className="p-4 space-y-4 text-xs">
        {/* Teto Legal 24 Meses */}
        <section className="space-y-1.5 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">
              Teto Legal no CNPJ (Lei 11.788/2008)
            </span>
            <span
              className={`font-mono font-bold tabular-nums ${
                estagiario.pcd
                  ? 'text-blue-900'
                  : teto.nivel === 'excedido'
                    ? 'text-rose-700'
                    : teto.nivel === 'atencao'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
              }`}
            >
              {mesesEfetivos.toFixed(1)} / 24,0 m
            </span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${barraTetoClass}`}
              style={{ width: `${Math.max(mesesEfetivos > 0 ? 4 : 0, percentualTeto)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-600">
            {teto.mensagem}
            {contratos.length > 0 && (
              <span className="text-slate-500">
                {' '}
                (soma exata de {contratos.length} contrato{contratos.length > 1 ? 's' : ''})
              </span>
            )}
          </p>
        </section>

        {/* Identificação & Contato */}
        <section className="space-y-2 pb-3 border-b border-slate-100">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Identificação & Contato
          </h4>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <div>
              <dt className="text-[11px] text-slate-500">CPF</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums flex items-center gap-1.5 mt-0.5">
                <span>{cpfVisivel ? formatarCPF(estagiario.cpf) : estagiario.cpfMascarado}</span>
                <button
                  type="button"
                  onClick={() => onAlternarCpf(estagiario)}
                  title={cpfVisivel ? 'Ocultar CPF' : 'Revelar CPF (auditoria LGPD)'}
                  className="text-slate-400 hover:text-slate-700"
                >
                  {cpfVisivel ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">RG</dt>
              <dd className="font-mono text-slate-800 mt-0.5">{estagiario.rg || '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Nascimento</dt>
              <dd className="text-slate-800 tabular-nums mt-0.5">
                {estagiario.dataNascimento ? formatarDataBR(estagiario.dataNascimento) : '—'}
                {idade !== null && <span className="text-slate-500"> ({idade} anos)</span>}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Sexo</dt>
              <dd className="text-slate-800 mt-0.5">{estagiario.sexo || '—'}</dd>
            </div>
          </dl>

          <div className="space-y-1.5 pt-1">
            {estagiario.telefone && (
              <div className="flex items-center justify-between gap-2 text-slate-700">
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono tabular-nums truncate">{estagiario.telefone}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onCopiarTexto(estagiario.telefone || '', 'Telefone')}
                  className="text-slate-400 hover:text-blue-900 shrink-0"
                  title="Copiar telefone"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {estagiario.email && (
              <div className="flex items-center justify-between gap-2 text-slate-700">
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{estagiario.email}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onCopiarTexto(estagiario.email || '', 'E-mail')}
                  className="text-slate-400 hover:text-blue-900 shrink-0"
                  title="Copiar e-mail"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {estagiario.endereco && (
              <div className="flex items-start gap-1.5 text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{estagiario.endereco}</span>
              </div>
            )}
            {!estagiario.telefone && !estagiario.email && !estagiario.endereco && (
              <p className="text-[11px] text-slate-400 italic">
                Sem telefone, e-mail ou endereço cadastrado.
              </p>
            )}
          </div>
        </section>

        {/* Formação Acadêmica */}
        <section className="space-y-2 pb-3 border-b border-slate-100">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5" />
            Formação Acadêmica
          </h4>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <div className="col-span-2">
              <dt className="text-[11px] text-slate-500">Instituição de Ensino / Polo</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {estagiario.instituicaoEnsino || 'Não informada'}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[11px] text-slate-500">Curso</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {estagiario.curso || 'Não informado'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Nível</dt>
              <dd className="text-slate-800 mt-0.5">{NIVEL_ESTAGIO_LABELS[estagiario.nivel]}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Período / Turno</dt>
              <dd className="text-slate-800 mt-0.5">
                {[estagiario.periodo, estagiario.turno].filter(Boolean).join(' · ') || '—'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Lotação, Supervisão & Dados CIEE / Bancários */}
        <section className="space-y-2 pb-3 border-b border-slate-100">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" />
            Lotação, Tutoria & Dados CIEE
          </h4>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <div className="col-span-2">
              <dt className="text-[11px] text-slate-500">Secretaria / Setor</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {estagiario.secretaria}
                {estagiario.setor ? ` · ${estagiario.setor}` : ''}
              </dd>
            </div>

            <div className="col-span-2">
              <dt className="text-[11px] text-slate-500">Tutor / Supervisor</dt>
              <dd className="mt-0.5">
                {estagiario.tutorNome || tutorVinculado ? (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 inline-flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        {tutorVinculado?.nome || estagiario.tutorNome}
                      </span>
                      {tutorVinculado?.id && onAbrirTutor && (
                        <button
                          type="button"
                          onClick={() => onAbrirTutor(tutorVinculado.id!)}
                          className="text-[11px] font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
                        >
                          Ver tutor →
                        </button>
                      )}
                    </div>
                    {tutorVinculado && (
                      <p className="text-[11px] text-slate-500">
                        {[
                          tutorVinculado.cargo,
                          tutorVinculado.matricula ? `Mat. ${tutorVinculado.matricula}` : null,
                          tutorVinculado.registroConselho,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                ) : (
                  <span className="text-amber-700 font-medium inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Sem tutor vinculado (Lei 11.788/2008, Art. 9º, III)
                  </span>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500">Matrícula (Folha / DP)</dt>
              <dd className="font-mono text-slate-900 tabular-nums mt-0.5 flex items-center gap-1">
                <span className="truncate font-semibold">
                  {estagiario.matriculaFolha || '—'}
                </span>
                {estagiario.matriculaFolha && (
                  <button
                    type="button"
                    onClick={() =>
                      onCopiarTexto(estagiario.matriculaFolha || '', 'Matrícula (Folha / DP)')
                    }
                    className="text-slate-400 hover:text-blue-900 shrink-0"
                    title="Copiar matrícula da folha de pagamento"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500">Inscrição CIEE</dt>
              <dd className="font-mono text-slate-900 tabular-nums mt-0.5 flex items-center gap-1">
                <span className="truncate">{estagiario.inscricaoCiee || '—'}</span>
                {estagiario.inscricaoCiee && (
                  <button
                    type="button"
                    onClick={() => onCopiarTexto(estagiario.inscricaoCiee || '', 'Inscrição CIEE')}
                    className="text-slate-400 hover:text-blue-900 shrink-0"
                    title="Copiar inscrição CIEE"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500">Processo SEI / NUP</dt>
              <dd className="font-mono text-slate-800 mt-0.5 truncate">
                {estagiario.seiNup || '—'}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                <CreditCard className="w-3 h-3" />
                Conta Bancária
              </dt>
              <dd className="font-mono text-slate-900 mt-0.5 flex items-center gap-1">
                <span className="truncate">{estagiario.contaBanco || '—'}</span>
                {estagiario.contaBanco && (
                  <button
                    type="button"
                    onClick={() => onCopiarTexto(estagiario.contaBanco || '', 'Conta Bancária')}
                    className="text-slate-400 hover:text-blue-900 shrink-0"
                    title="Copiar conta bancária"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500">Última Folha de Ponto</dt>
              <dd className="text-slate-800 tabular-nums mt-0.5">
                {estagiario.ultimaFolhaPonto ? formatarDataBR(estagiario.ultimaFolhaPonto) : '—'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Contratos Vinculados */}
        <section className="space-y-2 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5" />
              Contratos / TCEs ({contratos.length})
            </h4>
            <button
              type="button"
              onClick={() => onGerenciarContratos(estagiario)}
              className="text-[11px] font-semibold text-blue-900 hover:underline whitespace-nowrap"
            >
              + Novo / Gerenciar
            </button>
          </div>

          {contratos.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              Nenhum contrato (TCE/Aditivo) lançado para este estagiário.
            </p>
          ) : (
            <div className="space-y-2">
              {diasParaVencer !== null && contratoAtivo?.ativo && diasParaVencer <= 60 && (
                <div
                  className={`p-2 rounded-lg border text-[11px] flex items-start gap-1.5 ${
                    diasParaVencer < 0
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {diasParaVencer < 0
                      ? `Contrato ${contratoAtivo.numeroContrato} vencido há ${Math.abs(diasParaVencer)} dia(s).`
                      : `Contrato ${contratoAtivo.numeroContrato} vence em ${diasParaVencer} dia(s) (${formatarDataBR(contratoAtivo.dataFinal)}).`}
                  </span>
                </div>
              )}

              {contratos.slice(0, 3).map((ctr) => (
                <div
                  key={ctr.id}
                  className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">
                      {ctr.numeroContrato}{' '}
                      <span className="font-normal text-slate-500 capitalize">
                        ({ctr.tipoContrato})
                      </span>
                    </span>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        ctr.ativo ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {ctr.ativo ? 'Ativo' : 'Encerrado'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    {formatarDataBR(ctr.dataInicio)} → {formatarDataBR(ctr.dataFinal)} ·{' '}
                    <strong>{calcularPrazoEfetivoContrato(ctr).toFixed(1)}m</strong>
                    {ctr.cargaHorariaDiaria ? ` · ${ctr.cargaHorariaDiaria}h/dia` : ''}
                  </p>
                  {ctr.regime === 'remunerado' && (
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Bolsa {formatarMoedaBRL(ctr.valorBolsa)} · VT{' '}
                      {formatarMoedaBRL(ctr.valorTransporte)} · CIEE{' '}
                      {formatarMoedaBRL(ctr.valorTaxaCiee)}
                    </p>
                  )}
                </div>
              ))}

              {contratos.length > 3 && (
                <button
                  type="button"
                  onClick={() => onGerenciarContratos(estagiario)}
                  className="text-[11px] font-medium text-blue-900 hover:underline"
                >
                  Ver todos os {contratos.length} contratos →
                </button>
              )}
            </div>
          )}
        </section>

        {/* Observações */}
        {estagiario.observacoes && (
          <section className="space-y-1">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Observações
            </h4>
            <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              {estagiario.observacoes}
            </p>
          </section>
        )}
      </div>
    </aside>
  );
}
