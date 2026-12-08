import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unlink,
  User,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Candidato } from '../types/database.ts';
import { useLocalPhotos } from '../contexts/LocalPhotosContext.tsx';
import {
  PASTA_PADRAO_FOTOS_REDE,
  type FotoFileEntry,
} from '../services/localPhotosService.ts';
import { copiarTextoPlano } from '../services/documentEngine.ts';

function iniciaisNome(nome: string): string {
  const partes = (nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function useFotoUrl(entry?: FotoFileEntry): string | null {
  const { obterUrlFoto } = useLocalPhotos();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    if (!entry) {
      setUrl(null);
      return;
    }
    void obterUrlFoto(entry).then((resolved) => {
      if (ativo) setUrl(resolved);
    });
    return () => {
      ativo = false;
    };
  }, [entry, obterUrlFoto]);

  return url;
}

// =============================================================================
// BARRA DE CONEXÃO DA PASTA LOCAL DE FOTOS (NORMAL OU COMPACTA)
// =============================================================================

export function PastaFotosBar({ compact = false }: { compact?: boolean }) {
  const {
    conectada,
    indexando,
    contagemIndexacao,
    pastaNome,
    totalFotos,
    pastaSalvaNome,
    erroConexao,
    conectarPasta,
    reconectarPastaSalva,
    desconectarPasta,
  } = useLocalPhotos();
  const [caminhoCopiado, setCaminhoCopiado] = useState(false);

  async function handleCopiarCaminhoPadrao() {
    const ok = await copiarTextoPlano(PASTA_PADRAO_FOTOS_REDE);
    if (ok) {
      setCaminhoCopiado(true);
      window.setTimeout(() => setCaminhoCopiado(false), 2000);
    }
  }

  if (compact) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Camera className="w-4 h-4 text-blue-900 shrink-0" />
          {indexando ? (
            <span className="text-slate-700 font-medium inline-flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
              Indexando pasta local ({contagemIndexacao.toLocaleString('pt-BR')} imagens)...
            </span>
          ) : conectada ? (
            <span className="text-slate-800 truncate">
              <strong className="text-emerald-800">Fotos conectadas:</strong>{' '}
              <span className="font-mono">{pastaNome}</span>{' '}
              <span className="text-slate-500 tabular-nums">
                ({totalFotos.toLocaleString('pt-BR')} imagens locais)
              </span>
            </span>
          ) : pastaSalvaNome ? (
            <span className="text-slate-700 truncate">
              Pasta local salva: <strong className="font-mono">{pastaSalvaNome}</strong>
            </span>
          ) : (
            <span className="text-slate-600">
              Banco de fotos local desconectado — vincule sua pasta para exibir foto 3x4 e RG
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {pastaSalvaNome && !conectada && !indexando && (
            <button
              type="button"
              onClick={() => void reconectarPastaSalva()}
              className="px-2.5 py-1.5 font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-md inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Reconectar
            </button>
          )}
          <button
            type="button"
            disabled={indexando}
            onClick={() => void conectarPasta()}
            className={`px-2.5 py-1.5 font-medium rounded-md inline-flex items-center gap-1 ${
              conectada
                ? 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-100'
                : 'text-white bg-blue-900 hover:bg-blue-800'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {conectada ? 'Trocar pasta' : 'Conectar pasta de fotos'}
          </button>
          {conectada && (
            <button
              type="button"
              onClick={() => void desconectarPasta()}
              title="Desconectar pasta local de fotos"
              className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
            >
              <Unlink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
              conectada ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-900'
            }`}
          >
            {indexando ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Camera className="w-5 h-5" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Banco de Fotos Local dos Candidatos
            </h3>
            {indexando ? (
              <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                Lendo nomes de arquivos da pasta selecionada ({contagemIndexacao.toLocaleString('pt-BR')} imagens encontradas)...
              </p>
            ) : conectada ? (
              <p className="text-xs text-slate-600 mt-0.5">
                Pasta conectada: <span className="font-mono font-semibold text-slate-900">{pastaNome}</span> ·{' '}
                <span className="font-semibold text-emerald-800 tabular-nums">
                  {totalFotos.toLocaleString('pt-BR')} imagem(ns)
                </span>{' '}
                prontas para exibição por Inscrição, CPF, Nome ou arquivo legado do Access.
              </p>
            ) : (
              <div className="text-xs text-slate-600 mt-0.5 space-y-1">
                <p>
                  Vincule a pasta de rede ou local com as fotos 3x4 e documentos frente/verso
                  (leitura direta no computador — LGPD).
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-500">Pasta padrão da rede:</span>
                  <code className="font-mono text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                    {PASTA_PADRAO_FOTOS_REDE}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopiarCaminhoPadrao()}
                    className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline"
                  >
                    {caminhoCopiado ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-700" />
                        Copiado! Cole na barra do Windows ao conectar
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copiar caminho
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pastaSalvaNome && !conectada && !indexando && (
            <button
              type="button"
              onClick={() => void reconectarPastaSalva()}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reconectar "{pastaSalvaNome}"
            </button>
          )}
          <button
            type="button"
            disabled={indexando}
            onClick={() => void conectarPasta()}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 ${
              conectada
                ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                : 'text-white bg-blue-900 hover:bg-blue-800'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            {conectada ? 'Trocar pasta local' : 'Conectar pasta de fotos'}
          </button>
          {conectada && (
            <button
              type="button"
              onClick={() => void desconectarPasta()}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg inline-flex items-center gap-1.5"
            >
              <Unlink className="w-3.5 h-3.5" />
              Desconectar
            </button>
          )}
        </div>
      </div>

      {erroConexao && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {erroConexao}
        </p>
      )}
    </div>
  );
}

// =============================================================================
// AVATAR / MINIATURA DA FOTO DO CANDIDATO (CLICÁVEL PARA AMPLIAR)
// =============================================================================

export function CandidatePhotoAvatar({
  candidato,
  size = 'md',
  onOpenViewer,
}: {
  candidato: Pick<
    Candidato,
    'nome' | 'cpf' | 'inscricao' | 'rg' | 'fotoArquivo' | 'fotoDocFrente' | 'fotoDocVerso'
  >;
  size?: 'sm' | 'md' | 'lg';
  onOpenViewer?: () => void;
}) {
  const { conectada, resolverCandidato } = useLocalPhotos();
  const containerRef = useRef<HTMLDivElement | HTMLButtonElement | null>(null);
  const [emTela, setEmTela] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setEmTela(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setEmTela(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [candidato.cpf, candidato.inscricao, candidato.nome]);

  const resolvidas = useMemo(
    () => resolverCandidato(candidato),
    [resolverCandidato, candidato]
  );
  // Só lê o arquivo da pasta local quando o servidor entra na área visível da tela
  const url = useFotoUrl(emTela ? resolvidas.retrato : undefined);

  const dims =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
        ? 'w-16 h-20 text-base'
        : 'w-11 h-12 text-xs';

  const temAlgumaFoto = Boolean(resolvidas.retrato || resolvidas.docFrente || resolvidas.docVerso);

  const content = url ? (
    <img
      src={url}
      alt={`Foto de ${candidato.nome}`}
      loading="lazy"
      decoding="async"
      className="w-full h-full object-cover"
    />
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
        temAlgumaFoto
          ? 'Clique para ampliar a foto e documentos do candidato'
          : conectada
            ? 'Foto não encontrada na pasta local — clique para detalhes'
            : 'Clique para conectar a pasta local de fotos'
      }
      className={`group relative ${dims} rounded-lg bg-slate-100 border ${
        url ? 'border-blue-300' : 'border-slate-200'
      } overflow-hidden flex items-center justify-center shrink-0 hover:border-blue-600 transition-colors`}
    >
      {content}
      {url && (
        <span className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <ZoomIn className="w-4 h-4 text-white" />
        </span>
      )}
    </button>
  );
}

// =============================================================================
// LIGHTBOX / VISUALIZADOR COMPLETO DE FOTO 3X4 + DOCUMENTO FRENTE/VERSO
// =============================================================================

export function CandidatePhotoLightbox({
  candidato,
  onClose,
}: {
  candidato: Candidato | null;
  onClose: () => void;
}) {
  const { conectada, pastaNome, conectarPasta, resolverCandidato } = useLocalPhotos();
  const [aba, setAba] = useState<'retrato' | 'frente' | 'verso'>('retrato');

  const resolvidas = useMemo(() => {
    if (!candidato) return null;
    return resolverCandidato(candidato);
  }, [candidato, resolverCandidato]);

  const urlRetrato = useFotoUrl(resolvidas?.retrato);
  const urlFrente = useFotoUrl(resolvidas?.docFrente);
  const urlVerso = useFotoUrl(resolvidas?.docVerso);

  useEffect(() => {
    setAba('retrato');
  }, [candidato?.id]);

  if (!candidato || !resolvidas) return null;

  const ativaUrl = aba === 'retrato' ? urlRetrato : aba === 'frente' ? urlFrente : urlVerso;
  const ativaEntry =
    aba === 'retrato'
      ? resolvidas.retrato
      : aba === 'frente'
        ? resolvidas.docFrente
        : resolvidas.docVerso;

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
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualizador de foto"
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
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
            Foto do Candidato {resolvidas.retrato ? '•' : ''}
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
            Doc. Frente {resolvidas.docFrente ? '•' : ''}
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
            Doc. Verso {resolvidas.docVerso ? '•' : ''}
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-slate-100 min-h-[320px]">
          {!conectada ? (
            <div className="max-w-md text-center space-y-3 bg-white border border-slate-200 rounded-xl p-6">
              <FolderOpen className="w-8 h-8 text-blue-900 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Nenhuma pasta local de fotos conectada
              </p>
              <p className="text-xs text-slate-600">
                Selecione a pasta do computador ou rede onde estão armazenadas as fotos dos
                candidatos. O SGRH fará a leitura diretamente do seu PC sem enviar imagens para a
                nuvem.
              </p>
              <button
                type="button"
                onClick={() => void conectarPasta()}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2"
              >
                <FolderOpen className="w-4 h-4" />
                Conectar pasta local de fotos
              </button>
            </div>
          ) : ativaUrl ? (
            <div className="w-full flex flex-col items-center gap-3">
              <img
                src={ativaUrl}
                alt={`${candidato.nome} — ${aba}`}
                className="max-h-[420px] max-w-full rounded-lg border border-slate-300 shadow-sm bg-white object-contain"
              />
              {ativaEntry && (
                <p className="text-[11px] text-slate-600 font-mono bg-white border border-slate-200 rounded-md px-2.5 py-1">
                  {pastaNome}/{ativaEntry.relativePath}
                </p>
              )}
            </div>
          ) : (
            <div className="max-w-md text-center space-y-2.5 bg-white border border-slate-200 rounded-xl p-6">
              <Camera className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Imagem não encontrada na pasta "{pastaNome}"
              </p>
              <p className="text-xs text-slate-600">
                O sistema buscou automaticamente pelas seguintes chaves deste candidato:
              </p>
              <div className="text-left bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] font-mono text-slate-700 space-y-1">
                {resolvidas.chavesBuscadas.map((c) => (
                  <div key={c}>• {c}</div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                Dica: se os arquivos usam nomes personalizados do Access (campos FOTO / cli_ima /
                Foto Doc F / Foto Doc V), reimporte a planilha incluindo essas colunas no
                Importador Inteligente.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            Leitura estritamente local (LGPD)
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
