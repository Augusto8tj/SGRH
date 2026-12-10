import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  authorizeGoogleDrive,
  clearDriveAccessToken,
  getDriveAccessToken,
  subscribeDriveAccessToken,
} from '../lib/firebase.ts';
import {
  buscarFotosCandidatoNoDrive,
  buscarRetratosEmLoteNoDrive,
  carregarObjectUrlDriveFile,
  DEFAULT_DRIVE_PHOTOS_FOLDER_ID,
  DriveAccessDeniedError,
  DriveAuthExpiredError,
  extrairIdPastaDrive,
  gerarChaveCacheCandidato,
  limparCacheUrlsDrive,
  listarChavesBuscadasCandidato,
  montarUrlPastaDrive,
  obterObjectUrlDriveEmCache,
  verificarPastaDrive,
  type CandidatoFotoRef,
  type DriveFolderVerification,
  type DriveFotoEntry,
  type FotosCandidatoDriveResolvidas,
} from '../services/drivePhotosService.ts';

const STORAGE_FOLDER_ID_KEY = 'sgrh_pmrc_drive_photos_folder_id_v1';
const MAX_CANDIDATE_CACHE = 800;
const VIEWPORT_DEBOUNCE_MS = 90;
const MAX_CONCURRENT_BATCHES = 2;

function lerPastaSalvaOuPadrao(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_FOLDER_ID_KEY);
    if (saved) {
      const id = extrairIdPastaDrive(saved);
      if (id) return id;
    }
  } catch {
    // ignora bloqueio de storage
  }
  return DEFAULT_DRIVE_PHOTOS_FOLDER_ID;
}

function salvarPastaIdPreferencia(folderId: string): void {
  try {
    if (folderId === DEFAULT_DRIVE_PHOTOS_FOLDER_ID) {
      window.localStorage.removeItem(STORAGE_FOLDER_ID_KEY);
    } else {
      window.localStorage.setItem(STORAGE_FOLDER_ID_KEY, folderId);
    }
  } catch {
    // ignora bloqueio de storage
  }
}

interface DrivePhotosContextValue {
  conectado: boolean;
  conectando: boolean;
  pastaId: string;
  pastaNome: string;
  pastaUrl: string;
  subpastasCount: number;
  erroConexao: string | null;
  usandoPastaPadrao: boolean;
  cacheVersion: number;
  conectarDrive: () => Promise<boolean>;
  desconectarDrive: () => void;
  alterarPastaDrive: (urlOuId: string) => Promise<boolean>;
  restaurarPastaPadrao: () => Promise<boolean>;
  obterFotosEmCache: (candidato: CandidatoFotoRef) => FotosCandidatoDriveResolvidas | null;
  buscarFotosCandidato: (
    candidato: CandidatoFotoRef,
    forceRefresh?: boolean
  ) => Promise<FotosCandidatoDriveResolvidas>;
  solicitarRetratoVisivel: (candidato: CandidatoFotoRef) => () => void;
  obterUrlFoto: (entry: DriveFotoEntry) => Promise<string | null>;
  obterUrlFotoEmCache: (entry?: DriveFotoEntry) => string | null;
  falhouDownloadFoto: (entry?: DriveFotoEntry) => boolean;
  precarregarVizinhos: (candidatos: CandidatoFotoRef[]) => () => void;
}

const DrivePhotosContext = createContext<DrivePhotosContextValue | null>(null);

export function DrivePhotosProvider({ children }: { children: React.ReactNode }) {
  const [pastaId, setPastaId] = useState<string>(() => lerPastaSalvaOuPadrao());
  const [folderInfo, setFolderInfo] = useState<DriveFolderVerification | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getDriveAccessToken());
  const [conectando, setConectando] = useState(false);
  const [erroConexao, setErroConexao] = useState<string | null>(null);
  const [cacheVersion, setCacheVersion] = useState(0);

  // Cache em memória dos metadados de fotos por candidato
  const candidateCacheRef = useRef<Map<string, FotosCandidatoDriveResolvidas>>(new Map());
  const pendingSearchRef = useRef<Map<string, Promise<FotosCandidatoDriveResolvidas>>>(new Map());
  const failedImageKeysRef = useRef<Set<string>>(new Set());

  // Fila de micro-lotes para carregar automaticamente apenas os avatares visíveis na tela
  const viewportQueueRef = useRef<Map<string, CandidatoFotoRef>>(new Map());
  const viewportVisibleCountRef = useRef<Map<string, number>>(new Map());
  const viewportInFlightKeysRef = useRef<Set<string>>(new Set());
  const activeBatchesRef = useRef(0);
  const flushTimerRef = useRef<number | null>(null);
  const folderInfoRef = useRef<DriveFolderVerification | null>(null);
  const pastaIdRef = useRef<string>(pastaId);

  folderInfoRef.current = folderInfo;
  pastaIdRef.current = pastaId;

  const salvarNoCacheCandidato = useCallback(
    (chave: string, resultado: FotosCandidatoDriveResolvidas) => {
      const existente = candidateCacheRef.current.get(chave);
      // Nunca rebaixa um resultado completo (com docs e fallback por nome) para um resultado de lote parcial
      if (existente?.completo && !resultado.completo) {
        return;
      }
      if (candidateCacheRef.current.size >= MAX_CANDIDATE_CACHE) {
        const oldestKey = candidateCacheRef.current.keys().next().value;
        if (oldestKey) candidateCacheRef.current.delete(oldestKey);
      }
      candidateCacheRef.current.set(chave, resultado);
    },
    []
  );

  const limparCacheCandidatos = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    viewportQueueRef.current.clear();
    viewportVisibleCountRef.current.clear();
    viewportInFlightKeysRef.current.clear();
    candidateCacheRef.current.clear();
    pendingSearchRef.current.clear();
    failedImageKeysRef.current.clear();
    limparCacheUrlsDrive();
    setCacheVersion((v) => v + 1);
  }, []);

  // Sincroniza token OAuth em memória com o Firebase Auth (limpo automaticamente ao sair)
  useEffect(() => {
    return subscribeDriveAccessToken((novoToken) => {
      setAccessToken(novoToken);
      if (!novoToken) {
        setFolderInfo(null);
        limparCacheCandidatos();
      }
    });
  }, [limparCacheCandidatos]);

  // Quando o token OAuth já está em memória (ex: logo após login Google), valida a pasta automaticamente
  useEffect(() => {
    let ativo = true;
    if (!accessToken) {
      setFolderInfo(null);
      return;
    }

    (async () => {
      setConectando(true);
      setErroConexao(null);
      try {
        const info = await verificarPastaDrive(accessToken, pastaId);
        if (!ativo) return;
        setFolderInfo(info);
      } catch (err) {
        if (!ativo) return;
        if (err instanceof DriveAuthExpiredError) {
          clearDriveAccessToken();
          setFolderInfo(null);
          setErroConexao(null);
        } else if (err instanceof DriveAccessDeniedError) {
          setFolderInfo(null);
          setErroConexao(err.message);
        } else {
          setFolderInfo(null);
          setErroConexao(
            err instanceof Error ? err.message : 'Não foi possível validar a pasta no Google Drive.'
          );
        }
      } finally {
        if (ativo) setConectando(false);
      }
    })();

    return () => {
      ativo = false;
    };
  }, [accessToken, pastaId]);

  const conectarDrive = useCallback(async (): Promise<boolean> => {
    setErroConexao(null);
    setConectando(true);
    try {
      const token = await authorizeGoogleDrive();
      const info = await verificarPastaDrive(token, pastaId);
      setFolderInfo(info);
      limparCacheCandidatos();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setErroConexao(null);
      } else if (err instanceof DriveAccessDeniedError) {
        setFolderInfo(null);
        setErroConexao(err.message);
      } else {
        setErroConexao(
          err instanceof Error
            ? err.message
            : 'Não foi possível conectar ao Google Drive. Tente novamente.'
        );
      }
      return false;
    } finally {
      setConectando(false);
    }
  }, [pastaId, limparCacheCandidatos]);

  const desconectarDrive = useCallback(() => {
    clearDriveAccessToken();
    setFolderInfo(null);
    setErroConexao(null);
    limparCacheCandidatos();
  }, [limparCacheCandidatos]);

  const alterarPastaDrive = useCallback(
    async (urlOuId: string): Promise<boolean> => {
      const novoId = extrairIdPastaDrive(urlOuId);
      if (!novoId) {
        setErroConexao(
          'Link ou ID da pasta do Google Drive inválido. Cole a URL completa da pasta (drive.google.com/drive/folders/...).'
        );
        return false;
      }

      setErroConexao(null);
      salvarPastaIdPreferencia(novoId);
      limparCacheCandidatos();
      setPastaId(novoId);

      const tokenAtual = getDriveAccessToken();
      if (!tokenAtual) {
        return true;
      }

      setConectando(true);
      try {
        const info = await verificarPastaDrive(tokenAtual, novoId);
        setFolderInfo(info);
        return true;
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          clearDriveAccessToken();
          setFolderInfo(null);
        } else {
          setFolderInfo(null);
          setErroConexao(
            err instanceof Error ? err.message : 'Não foi possível acessar a pasta informada.'
          );
        }
        return false;
      } finally {
        setConectando(false);
      }
    },
    [limparCacheCandidatos]
  );

  const restaurarPastaPadrao = useCallback(async (): Promise<boolean> => {
    return alterarPastaDrive(DEFAULT_DRIVE_PHOTOS_FOLDER_ID);
  }, [alterarPastaDrive]);

  const obterFotosEmCache = useCallback(
    (candidato: CandidatoFotoRef): FotosCandidatoDriveResolvidas | null => {
      const chave = gerarChaveCacheCandidato(candidato);
      return candidateCacheRef.current.get(chave) ?? null;
    },
    []
  );

  const obterUrlFoto = useCallback(async (entry: DriveFotoEntry): Promise<string | null> => {
    const cached = obterObjectUrlDriveEmCache(entry.key);
    if (cached) return cached;

    const tokenAtual = getDriveAccessToken();
    if (!tokenAtual) return null;

    try {
      const url = await carregarObjectUrlDriveFile(tokenAtual, entry);
      if (url) {
        failedImageKeysRef.current.delete(entry.key);
        setCacheVersion((v) => v + 1);
      } else {
        failedImageKeysRef.current.add(entry.key);
        setCacheVersion((v) => v + 1);
      }
      return url;
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
        setFolderInfo(null);
        setErroConexao(err.message);
      } else {
        failedImageKeysRef.current.add(entry.key);
        setCacheVersion((v) => v + 1);
      }
      return null;
    }
  }, []);

  const obterUrlFotoEmCache = useCallback((entry?: DriveFotoEntry): string | null => {
    return obterObjectUrlDriveEmCache(entry?.key);
  }, []);

  const falhouDownloadFoto = useCallback((entry?: DriveFotoEntry): boolean => {
    if (!entry) return false;
    return failedImageKeysRef.current.has(entry.key);
  }, []);

  // Processador de micro-lotes para carregar fotos apenas dos servidores visíveis na tela
  const dispararFlushViewport = useCallback(() => {
    const tokenAtual = getDriveAccessToken();
    const infoAtual = folderInfoRef.current;
    if (!tokenAtual || !infoAtual) return;

    while (
      activeBatchesRef.current < MAX_CONCURRENT_BATCHES &&
      viewportQueueRef.current.size > 0
    ) {
      const folderIds =
        infoAtual.folderId === pastaIdRef.current ? infoAtual.searchFolderIds : [pastaIdRef.current];
      const tamanhoLote = folderIds.length > 10 ? 5 : 8;

      const lote: Array<{ chave: string; candidato: CandidatoFotoRef }> = [];
      for (const [chave, cand] of Array.from(viewportQueueRef.current.entries())) {
        viewportQueueRef.current.delete(chave);
        if (candidateCacheRef.current.has(chave) || viewportInFlightKeysRef.current.has(chave)) {
          continue;
        }
        // Ignora candidatos que saíram da tela antes do envio do micro-lote
        if ((viewportVisibleCountRef.current.get(chave) ?? 0) <= 0) {
          continue;
        }
        viewportInFlightKeysRef.current.add(chave);
        lote.push({ chave, candidato: cand });
        if (lote.length >= tamanhoLote) break;
      }

      if (lote.length === 0) continue;

      activeBatchesRef.current++;
      void (async () => {
        try {
          const resultados = await buscarRetratosEmLoteNoDrive(
            tokenAtual,
            folderIds,
            lote.map((item) => item.candidato)
          );

          const retratosParaBaixar: DriveFotoEntry[] = [];
          for (const item of lote) {
            const res = resultados.get(item.chave);
            if (res) {
              salvarNoCacheCandidato(item.chave, res);
              if (
                res.retrato &&
                !obterObjectUrlDriveEmCache(res.retrato.key) &&
                (viewportVisibleCountRef.current.get(item.chave) ?? 0) > 0
              ) {
                retratosParaBaixar.push(res.retrato);
              }
            }
          }

          setCacheVersion((v) => v + 1);

          // Baixa em paralelo controlado (fila de até 5 downloads simultâneos) apenas retratos visíveis
          for (const entry of retratosParaBaixar) {
            void obterUrlFoto(entry);
          }
        } catch (err) {
          if (err instanceof DriveAuthExpiredError) {
            clearDriveAccessToken();
            setFolderInfo(null);
            setErroConexao(err.message);
          }
        } finally {
          for (const item of lote) {
            viewportInFlightKeysRef.current.delete(item.chave);
          }
          activeBatchesRef.current = Math.max(0, activeBatchesRef.current - 1);
          if (viewportQueueRef.current.size > 0 && getDriveAccessToken()) {
            dispararFlushViewport();
          }
        }
      })();
    }
  }, [obterUrlFoto, salvarNoCacheCandidato]);

  const agendarFlushViewport = useCallback(() => {
    if (flushTimerRef.current !== null) return;
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      dispararFlushViewport();
    }, VIEWPORT_DEBOUNCE_MS);
  }, [dispararFlushViewport]);

  const solicitarRetratoVisivel = useCallback(
    (candidato: CandidatoFotoRef): (() => void) => {
      if (!getDriveAccessToken() || !folderInfoRef.current) {
        return () => {};
      }

      const chave = gerarChaveCacheCandidato(candidato);
      viewportVisibleCountRef.current.set(
        chave,
        (viewportVisibleCountRef.current.get(chave) ?? 0) + 1
      );

      const cached = candidateCacheRef.current.get(chave);
      if (cached) {
        if (
          cached.retrato &&
          !obterObjectUrlDriveEmCache(cached.retrato.key) &&
          !failedImageKeysRef.current.has(cached.retrato.key)
        ) {
          void obterUrlFoto(cached.retrato);
        }
      } else if (!viewportInFlightKeysRef.current.has(chave)) {
        viewportQueueRef.current.set(chave, candidato);
        agendarFlushViewport();
      }

      return () => {
        const atual = (viewportVisibleCountRef.current.get(chave) ?? 1) - 1;
        if (atual <= 0) {
          viewportVisibleCountRef.current.delete(chave);
          viewportQueueRef.current.delete(chave);
        } else {
          viewportVisibleCountRef.current.set(chave, atual);
        }
      };
    },
    [agendarFlushViewport, obterUrlFoto]
  );

  const buscarFotosCandidato = useCallback(
    async (
      candidato: CandidatoFotoRef,
      forceRefresh = false
    ): Promise<FotosCandidatoDriveResolvidas> => {
      const chavesBuscadas = listarChavesBuscadasCandidato(candidato);
      const tokenAtual = getDriveAccessToken();

      if (!tokenAtual) {
        return {
          chavesBuscadas,
          buscadoEm: Date.now(),
        };
      }

      const chaveCache = gerarChaveCacheCandidato(candidato);
      if (!forceRefresh) {
        const cached = candidateCacheRef.current.get(chaveCache);
        if (cached) {
          if (cached.completo) return cached;

          // Se o micro-lote da tela já trouxe o retrato e não há links explícitos pendentes de RG frente/verso,
          // reaproveita direto sem gastar nova requisição no Drive
          const precisaDocFrenteExplicito =
            Boolean(candidato.fotoDocFrente?.trim()) && !cached.docFrente;
          const precisaDocVersoExplicito =
            Boolean(candidato.fotoDocVerso?.trim()) && !cached.docVerso;
          if (cached.retrato && !precisaDocFrenteExplicito && !precisaDocVersoExplicito) {
            const promovido: FotosCandidatoDriveResolvidas = { ...cached, completo: true };
            candidateCacheRef.current.set(chaveCache, promovido);
            return promovido;
          }
        }
      }

      const emAndamento = pendingSearchRef.current.get(chaveCache);
      if (emAndamento && !forceRefresh) return emAndamento;

      const promessa = (async (): Promise<FotosCandidatoDriveResolvidas> => {
        try {
          const folderIds =
            folderInfo && folderInfo.folderId === pastaId
              ? folderInfo.searchFolderIds
              : [pastaId];

          const resultado = await buscarFotosCandidatoNoDrive(tokenAtual, folderIds, candidato);
          salvarNoCacheCandidato(chaveCache, resultado);
          setCacheVersion((v) => v + 1);
          return resultado;
        } catch (err) {
          if (err instanceof DriveAuthExpiredError) {
            clearDriveAccessToken();
            setFolderInfo(null);
            setErroConexao(err.message);
            return {
              chavesBuscadas,
              buscadoEm: Date.now(),
              erro: err.message,
            };
          }
          const mensagem =
            err instanceof Error ? err.message : 'Erro ao consultar foto no Google Drive.';
          return {
            chavesBuscadas,
            buscadoEm: Date.now(),
            erro: mensagem,
          };
        } finally {
          pendingSearchRef.current.delete(chaveCache);
        }
      })();

      pendingSearchRef.current.set(chaveCache, promessa);
      return promessa;
    },
    [folderInfo, pastaId, salvarNoCacheCandidato]
  );

  const precarregarVizinhos = useCallback(
    (candidatos: CandidatoFotoRef[]): (() => void) => {
      if (!getDriveAccessToken() || candidatos.length === 0) return () => {};
      let cancelado = false;

      // Pré-carrega de forma leve apenas os vizinhos imediatos (anterior e próximo na ficha)
      const timer = window.setTimeout(() => {
        void (async () => {
          for (const cand of candidatos.slice(0, 2)) {
            if (cancelado || !getDriveAccessToken()) break;
            const res = await buscarFotosCandidato(cand);
            if (cancelado) break;
            if (res.retrato) {
              await obterUrlFoto(res.retrato);
            }
          }
        })();
      }, 120);

      return () => {
        cancelado = true;
        window.clearTimeout(timer);
      };
    },
    [buscarFotosCandidato, obterUrlFoto]
  );

  const conectado = Boolean(accessToken && folderInfo);

  return (
    <DrivePhotosContext.Provider
      value={{
        conectado,
        conectando,
        pastaId,
        pastaNome: folderInfo?.folderName || 'Pasta de Fotos (Google Drive)',
        pastaUrl: montarUrlPastaDrive(pastaId),
        subpastasCount: folderInfo?.subpastasEncontradas ?? 0,
        erroConexao,
        usandoPastaPadrao: pastaId === DEFAULT_DRIVE_PHOTOS_FOLDER_ID,
        cacheVersion,
        conectarDrive,
        desconectarDrive,
        alterarPastaDrive,
        restaurarPastaPadrao,
        obterFotosEmCache,
        buscarFotosCandidato,
        solicitarRetratoVisivel,
        obterUrlFoto,
        obterUrlFotoEmCache,
        falhouDownloadFoto,
        precarregarVizinhos,
      }}
    >
      {children}
    </DrivePhotosContext.Provider>
  );
}

export function useDrivePhotos(): DrivePhotosContextValue {
  const ctx = useContext(DrivePhotosContext);
  if (!ctx) {
    throw new Error('useDrivePhotos deve ser utilizado dentro de DrivePhotosProvider.');
  }
  return ctx;
}
