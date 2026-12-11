import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Cloud,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Unlink,
  User,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Candidato } from '../types/database.ts';
import { useDrivePhotos } from '../contexts/DrivePhotosContext.tsx';
import {
  DEFAULT_DRIVE_PHOTOS_FOLDER_ID,
  type CandidatoFotoRef,
  type DriveFotoEntry,
  type FotosCandidatoDriveResolvidas,
} from '../services/drivePhotosService.ts';

function iniciaisNome(nome: string): string {
  const partes = (nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export function GoogleMarkIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={`${className} shrink-0`}
      viewBox="0 0 48 48"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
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
// BARRA DE CONEXÃO COM A PASTA DO GOOGLE DRIVE (NORMAL OU COMPACTA)
// =============================================================================

export function PastaFotosBar({ compact = false }: { compact?: boolean }) {
  const {
    conectado,
    conectando,
    pastaId,
    pastaNome,
    pastaUrl,
    subpastasCount,
    erroConexao,
    usandoPastaPadrao,
    conectarDrive,
    desconectarDrive,
    alterarPastaDrive,
    restaurarPastaPadrao,
  } = useDrivePhotos();

  const [editandoPasta, setEditandoPasta] = useState(false);
  const [inputPasta, setInputPasta] = useState(pastaUrl);

  useEffect(() => {
    setInputPasta(pastaUrl);
  }, [pastaUrl]);

  async function handleSalvarPasta(e: React.FormEvent) {
    e.preventDefault();
    const ok = await alterarPastaDrive(inputPasta);
    if (ok) {
      setEditandoPasta(false);
    }
  }

  if (compact) {
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Cloud
              className={`w-4 h-4 shrink-0 ${conectado ? 'text-emerald-700' : 'text-blue-900'}`}
            />
            {conectando ? (
              <span className="text-slate-700 font-medium inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
                Validando acesso à pasta no Google Drive...
              </span>
            ) : conectado ? (
              <span className="text-slate-800 truncate">
                <strong className="text-emerald-800">Google Drive conectado:</strong>{' '}
                <span className="font-medium">{pastaNome}</span>{' '}
                <span className="text-slate-500">· carrega apenas fotos visíveis na tela</span>
              </span>
            ) : (
              <span className="text-slate-600">
                Fotos no Google Drive — clique em conectar para carregar as imagens via Apps Script
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={pastaUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir pasta no Google Drive"
              className="px-2 py-1.5 font-medium text-slate-600 hover:text-blue-900 hover:bg-slate-200/60 rounded-md inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Abrir pasta</span>
            </a>
            {!conectado ? (
              <button
                type="button"
                disabled={conectando}
                onClick={() => void conectarDrive()}
                className="px-2.5 py-1.5 font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 shadow-2xs rounded-md inline-flex items-center gap-1.5"
              >
                <GoogleMarkIcon className="w-3.5 h-3.5" />
                Conectar Google Drive
              </button>
            ) : (
              <button
                type="button"
                onClick={desconectarDrive}
                title="Desconectar sessão do Google Drive"
                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
              >
                <Unlink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        {erroConexao && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
            {erroConexao}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
              conectado ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-900'
            }`}
          >
            {conectando ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Cloud className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">
              Banco de Fotos dos Candidatos — Google Drive
            </h3>
            {conectando ? (
              <p className="text-xs text-slate-600 mt-0.5">
                Validando permissão de leitura na pasta do Google Drive...
              </p>
            ) : conectado ? (
              <p className="text-xs text-slate-600 mt-0.5">
                Pasta ativa:{' '}
                <span className="font-semibold text-slate-900">{pastaNome}</span>
                {subpastasCount > 0 && (
                  <span className="text-slate-500">
                    {' '}
                    (+{subpastasCount} subpasta{subpastasCount > 1 ? 's' : ''})
                  </span>
                )}{' '}
                ·{' '}
                <span className="font-semibold text-emerald-800">
                  Conectado via Apps Script (sem login Google individual)
                </span>{' '}
                — carrega automaticamente em micro-lotes apenas as fotos visíveis na tela.
              </p>
            ) : (
              <p className="text-xs text-slate-600 mt-0.5">
                Leitura direta na pasta do Google Drive (
                <span className="font-mono text-slate-700">{pastaId}</span>) através do{' '}
                <span className="font-mono">code.gs</span> da planilha. Clique em{' '}
                <strong>Pasta</strong> para informar o link/ID ou reconecte abaixo.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={pastaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Abrir no Drive
          </a>

          <button
            type="button"
            onClick={() => setEditandoPasta((prev) => !prev)}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Pasta
          </button>

          {!conectado ? (
            <button
              type="button"
              disabled={conectando}
              onClick={() => void conectarDrive()}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 shadow-xs rounded-lg inline-flex items-center gap-2"
            >
              <GoogleMarkIcon className="w-4 h-4" />
              Conectar Pasta de Fotos
            </button>
          ) : (
            <button
              type="button"
              onClick={desconectarDrive}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg inline-flex items-center gap-1.5"
            >
              <Unlink className="w-3.5 h-3.5" />
              Pausar Fotos
            </button>
          )}
        </div>
      </div>

      {editandoPasta && (
        <form
          onSubmit={(e) => void handleSalvarPasta(e)}
          className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <input
            type="text"
            value={inputPasta}
            onChange={(e) => setInputPasta(e.target.value)}
            placeholder={`Cole o link ou ID da pasta do Google Drive (padrão: ${DEFAULT_DRIVE_PHOTOS_FOLDER_ID})`}
            className="flex-1 min-h-[38px] px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={conectando}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              Salvar pasta
            </button>
            {!usandoPastaPadrao && (
              <button
                type="button"
                disabled={conectando}
                onClick={() => {
                  void restaurarPastaPadrao().then(() => setEditandoPasta(false));
                }}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Padrão
              </button>
            )}
          </div>
        </form>
      )}

      {erroConexao && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {erroConexao}
        </p>
      )}
    </div>
  );
}

// =============================================================================
// AVATAR / MINIATURA DA FOTO DO CANDIDATO (CARREGA AUTOMATICAMENTE SE VISÍVEL)
// =============================================================================

export function CandidatePhotoAvatar({
  candidato,
  size = 'md',
  autoLoad = true,
  onOpenViewer,
}: {
  candidato: CandidatoFotoRef;
  size?: 'sm' | 'md' | 'lg';
  autoLoad?: boolean;
  onOpenViewer?: () => void;
}) {
  const {
    conectado,
    cacheVersion,
    obterFotosEmCache,
    solicitarRetratoVisivel,
    obterUrlFotoEmCache,
    falhouDownloadFoto,
  } = useDrivePhotos();

  const containerRef = useRef<HTMLDivElement | HTMLButtonElement | null>(null);
  const [emTela, setEmTela] = useState(false);

  // Detecta se o card/linha do servidor está realmente visível na tela antes de consultar o Drive
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setEmTela(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visivel = entries.some((e) => e.isIntersecting);
        setEmTela(visivel);
      },
      { rootMargin: '120px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [candidato.cpf, candidato.inscricao, candidato.nome, candidato.fotoArquivo]);

  // Solicita busca em micro-lote no Google Drive apenas quando o servidor entra na tela
  useEffect(() => {
    if (!conectado || !autoLoad || !emTela) return;
    return solicitarRetratoVisivel(candidato);
  }, [
    conectado,
    autoLoad,
    emTela,
    candidato.nome,
    candidato.cpf,
    candidato.inscricao,
    candidato.rg,
    candidato.fotoArquivo,
    solicitarRetratoVisivel,
  ]);

  // Lê do cache em memória atualizado automaticamente quando o micro-lote / download conclui
  void cacheVersion;
  const emCache = obterFotosEmCache(candidato);
  const urlFinal = emCache?.retrato ? obterUrlFotoEmCache(emCache.retrato) : null;
  const falhou = emCache?.retrato ? falhouDownloadFoto(emCache.retrato) : false;
  const carregando =
    conectado &&
    autoLoad &&
    emTela &&
    !urlFinal &&
    !falhou &&
    (!emCache || Boolean(emCache.retrato));

  const dims =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
        ? 'w-16 h-20 text-base'
        : 'w-11 h-12 text-xs';

  const content = urlFinal ? (
    <img
      src={urlFinal}
      alt={`Foto de ${candidato.nome}`}
      loading="lazy"
      decoding="async"
      className="w-full h-full object-cover"
    />
  ) : carregando ? (
    <Loader2 className="w-4 h-4 animate-spin text-blue-900/70" />
  ) : (
    <span className="font-semibold text-slate-600 select-none">
      {iniciaisNome(candidato.nome)}
    </span>
  );

  if (!onOpenViewer) {
    return (
      <div
        ref={(node) => {
          containerRef.current = node;
        }}
        className={`${dims} rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0`}
      >
        {content}
      </div>
    );
  }

  return (
    <button
      ref={(node) => {
        containerRef.current = node;
      }}
      type="button"
      onClick={onOpenViewer}
      title={
        urlFinal
          ? 'Clique para ampliar a foto e documentos do candidato'
          : conectado
            ? emCache
              ? 'Foto não localizada — clique para detalhes ou atualizar busca'
              : 'Carregando foto do Google Drive...'
            : 'Clique para conectar o Google Drive e ver a foto do candidato'
      }
      className={`group relative ${dims} rounded-lg bg-slate-100 border ${
        urlFinal ? 'border-blue-300' : 'border-slate-200'
      } overflow-hidden flex items-center justify-center shrink-0 hover:border-blue-600 transition-colors`}
    >
      {content}
      <span className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
        {urlFinal ? (
          <ZoomIn className="w-4 h-4 text-white" />
        ) : (
          <Camera className="w-4 h-4 text-white" />
        )}
      </span>
    </button>
  );
}

// =============================================================================
// LIGHTBOX / VISUALIZADOR COMPLETO SOB DEMANDA NO GOOGLE DRIVE
// =============================================================================

export function CandidatePhotoLightbox({
  candidato,
  onClose,
}: {
  candidato: Candidato | null;
  onClose: () => void;
}) {
  const {
    conectado,
    conectando,
    pastaNome,
    pastaUrl,
    conectarDrive,
    buscarFotosCandidato,
    obterFotosEmCache,
  } = useDrivePhotos();

  const [aba, setAba] = useState<'retrato' | 'frente' | 'verso'>('retrato');
  const [resolvidas, setResolvidas] = useState<FotosCandidatoDriveResolvidas | null>(null);
  const [buscando, setBuscando] = useState(false);

  useEffect(() => {
    setAba('retrato');
  }, [candidato?.id]);

  // Busca direta sob demanda no Google Drive assim que o modal abre (ou quando o usuário conecta o Drive)
  useEffect(() => {
    let ativo = true;
    if (!candidato) {
      setResolvidas(null);
      setBuscando(false);
      return;
    }

    if (!conectado) {
      setResolvidas(null);
      setBuscando(false);
      return;
    }

    const cached = obterFotosEmCache(candidato);
    if (cached?.completo) {
      setResolvidas(cached);
      setBuscando(false);
      return;
    }

    if (cached) {
      setResolvidas(cached);
    }

    setBuscando(true);
    void buscarFotosCandidato(candidato).then((res) => {
      if (!ativo) return;
      setResolvidas(res);
      setBuscando(false);
    });

    return () => {
      ativo = false;
    };
  }, [candidato, conectado, obterFotosEmCache, buscarFotosCandidato]);

  async function handleRebuscar() {
    if (!candidato || !conectado) return;
    setBuscando(true);
    const res = await buscarFotosCandidato(candidato, true);
    setResolvidas(res);
    setBuscando(false);
  }

  const retratoState = useDriveFotoUrl(resolvidas?.retrato);
  const frenteState = useDriveFotoUrl(resolvidas?.docFrente);
  const versoState = useDriveFotoUrl(resolvidas?.docVerso);

  if (!candidato) return null;

  const ativaState = aba === 'retrato' ? retratoState : aba === 'frente' ? frenteState : versoState;
  const ativaEntry =
    aba === 'retrato'
      ? resolvidas?.retrato
      : aba === 'frente'
        ? resolvidas?.docFrente
        : resolvidas?.docVerso;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 truncate">{candidato.nome}</h3>
            <p className="text-xs text-slate-500 truncate">
              {candidato.cargoNome}
              {candidato.inscricao ? ` · Inscrição ${candidato.inscricao}` : ''} ·{' '}
              {candidato.cpfMascarado}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {conectado && (
              <button
                type="button"
                disabled={buscando}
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
              aria-label="Fechar visualizador de foto"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-2 bg-slate-50">
          <button
            type="button"
            onClick={() => setAba('retrato')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              aba === 'retrato'
                ? 'border-blue-900 text-blue-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            Foto do Candidato {resolvidas?.retrato ? '•' : ''}
          </button>
          <button
            type="button"
            onClick={() => setAba('frente')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              aba === 'frente'
                ? 'border-blue-900 text-blue-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Doc. Frente {resolvidas?.docFrente ? '•' : ''}
          </button>
          <button
            type="button"
            onClick={() => setAba('verso')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              aba === 'verso'
                ? 'border-blue-900 text-blue-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Doc. Verso {resolvidas?.docVerso ? '•' : ''}
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-slate-100 min-h-[320px]">
          {!conectado ? (
            <div className="max-w-md text-center space-y-3 bg-white border border-slate-200 rounded-xl p-6">
              <Cloud className="w-8 h-8 text-blue-900 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Conecte sua conta ao Google Drive
              </p>
              <p className="text-xs text-slate-600">
                As fotos são consultadas sob demanda diretamente na pasta restrita do RH no Google
                Drive, sem listar todos os arquivos nem depender de pasta local.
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
          ) : buscando || ativaState.carregando ? (
            <div className="text-center space-y-2.5 bg-white border border-slate-200 rounded-xl px-8 py-7">
              <Loader2 className="w-7 h-7 animate-spin text-blue-900 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Buscando imagem no Google Drive...
              </p>
              <p className="text-xs text-slate-500">
                Consulta direta sob demanda na pasta "{pastaNome}".
              </p>
            </div>
          ) : ativaState.url ? (
            <div className="w-full flex flex-col items-center gap-3">
              <img
                src={ativaState.url}
                alt={`${candidato.nome} — ${aba}`}
                className="max-h-[420px] max-w-full rounded-lg border border-slate-300 shadow-sm bg-white object-contain"
              />
              {ativaEntry && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-600">
                  <span className="font-mono bg-white border border-slate-200 rounded-md px-2.5 py-1">
                    {pastaNome} / {ativaEntry.fileName}
                  </span>
                  {ativaEntry.webViewLink && (
                    <a
                      href={ativaEntry.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline bg-white border border-slate-200 rounded-md px-2.5 py-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Abrir no Drive
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-md text-center space-y-2.5 bg-white border border-slate-200 rounded-xl p-6">
              <Camera className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Imagem não localizada na pasta "{pastaNome}"
              </p>
              {resolvidas?.erro ? (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {resolvidas.erro}
                </p>
              ) : (
                <>
                  <p className="text-xs text-slate-600">
                    O sistema consultou diretamente no Google Drive pelas seguintes chaves deste
                    candidato:
                  </p>
                  <div className="text-left bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] font-mono text-slate-700 space-y-1">
                    {(resolvidas?.chavesBuscadas ?? []).map((c) => (
                      <div key={c}>• {c}</div>
                    ))}
                  </div>
                </>
              )}
              <div className="pt-1 flex items-center justify-center gap-2">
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
            Google Drive restrito (somente leitura · sob demanda)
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
