import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_DRIVE_PHOTOS_FOLDER_ID,
  extrairIdPastaDrive,
  extrairNomeArquivoLimpo,
  gerarChaveCacheCandidato,
  listarChavesBuscadasCandidato,
  montarUrlPastaDrive,
  type CandidatoFotoRef,
  type DriveFotoEntry,
  type FotosCandidatoDriveResolvidas,
} from '../services/drivePhotosService.ts';
import {
  baixarFotoDriveDataUrlGas,
  buscarFotosCandidatosDriveGas,
  enviarFotoDriveGas,
  excluirFotoDriveGas,
  extrairMensagemErroAmigavel,
  getCurrentUser,
  getSessionToken,
  isGasConfigured,
  salvarConfigDriveFotosGas,
  subscribeSession,
  verificarPastaFotosDriveGas,
  type GasCandidatePhotoQuery,
  type GasPhotoFolderInfo,
} from '../services/gasApi.ts';

const STORAGE_FOLDER_ID_KEY = 'sgrh_pmrc_drive_photos_folder_id_v1';
const MAX_CANDIDATE_CACHE = 800;
const MAX_IMAGE_CACHE = 250;
const VIEWPORT_DEBOUNCE_MS = 120;
const MAX_CONCURRENT_BATCHES = 2;

function lerPastaSalvaLocal(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_FOLDER_ID_KEY);
    if (saved) {
      const id = extrairIdPastaDrive(saved);
      if (id) return id;
    }
  } catch {
    // ignora bloqueio de storage
  }
  return '';
}

function salvarPastaIdPreferencia(folderId: string): void {
  try {
    if (!folderId || folderId === DEFAULT_DRIVE_PHOTOS_FOLDER_ID) {
      window.localStorage.removeItem(STORAGE_FOLDER_ID_KEY);
    } else {
      window.localStorage.setItem(STORAGE_FOLDER_ID_KEY, folderId);
    }
  } catch {
    // ignora bloqueio de storage
  }
}

function limparDigitos(v?: string): string {
  return (v || '').replace(/\D/g, '');
}

function montarQueryFotoCandidato(
  candidato: CandidatoFotoRef,
  completo: boolean
): GasCandidatePhotoQuery {
  const key = gerarChaveCacheCandidato(candidato);
  const tokensSet = new Set<string>();
  const exactSet = new Set<string>();

  const fotoArquivoName = extrairNomeArquivoLimpo(candidato.fotoArquivo);
  const fotoDocFrenteName = extrairNomeArquivoLimpo(candidato.fotoDocFrente);
  const fotoDocVersoName = extrairNomeArquivoLimpo(candidato.fotoDocVerso);

  for (const exact of [fotoArquivoName, fotoDocFrenteName, fotoDocVersoName]) {
    if (exact) {
      exactSet.add(exact);
      const semExt = exact.replace(/\.[^.]+$/, '');
      if (semExt.length >= 3) tokensSet.add(semExt);
    }
  }

  const insc = (candidato.inscricao || '').trim();
  if (insc.length >= 3) {
    tokensSet.add(insc);
    const inscDigits = limparDigitos(insc);
    if (inscDigits.length >= 3) tokensSet.add(inscDigits);
    const inscNoZero = inscDigits.replace(/^0+/, '');
    if (inscNoZero.length >= 3 && inscNoZero !== inscDigits) tokensSet.add(inscNoZero);
  }

  const cpfDigits = limparDigitos(candidato.cpf);
  if (cpfDigits.length >= 8) {
    tokensSet.add(cpfDigits);
    const cpfNoZero = cpfDigits.replace(/^0+/, '');
    if (cpfNoZero.length >= 8 && cpfNoZero !== cpfDigits) tokensSet.add(cpfNoZero);
  }

  const rgDigits = limparDigitos(candidato.rg);
  if (rgDigits.length >= 6) {
    tokensSet.add(rgDigits);
  }

  const stopWords = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'junior', 'filho', 'neto']);
  const nomeTokens = (candidato.nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w))
    .slice(0, 3);

  return {
    key,
    tokens: Array.from(tokensSet).slice(0, 6),
    exactNames: Array.from(exactSet).slice(0, 4),
    nomeTokens,
    completo,
    fotoArquivoName: fotoArquivoName || undefined,
    fotoDocFrenteName: fotoDocFrenteName || undefined,
    fotoDocVersoName: fotoDocVersoName || undefined,
  };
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
  enviarFotoCandidatoDrive: (params: {
    candidato: CandidatoFotoRef;
    fileName: string;
    mimeType: string;
    imageBase64: string;
    replaceFileId?: string;
    referencia?: string;
    slot?: 'retrato' | 'frente' | 'verso';
  }) => Promise<{ entry: DriveFotoEntry; dataUrl: string; resolvidas: FotosCandidatoDriveResolvidas }>;
  excluirFotoCandidatoDrive: (params: {
    candidato: CandidatoFotoRef;
    fileId: string;
    referencia?: string;
    slot?: 'retrato' | 'frente' | 'verso';
  }) => Promise<FotosCandidatoDriveResolvidas>;
}

const DrivePhotosContext = createContext<DrivePhotosContextValue | null>(null);

/**
 * Provedor de Fotos do Google Drive integrado ao Google Apps Script (code.gs).
 * Usa a conta proprietária do Apps Script ("Executar como: Eu") sem exigir login Google
 * dos servidores do RH — basta configurar a pasta uma vez (SERVER_PHOTOS_FOLDER_ID).
 */
export function DrivePhotosProvider({ children }: { children: React.ReactNode }) {
  const [pastaId, setPastaId] = useState<string>(
    () => lerPastaSalvaLocal() || DEFAULT_DRIVE_PHOTOS_FOLDER_ID
  );
  const [folderInfo, setFolderInfo] = useState<GasPhotoFolderInfo | null>(null);
  const [conectando, setConectando] = useState(false);
  const [erroConexao, setErroConexao] = useState<string | null>(null);
  const [cacheVersion, setCacheVersion] = useState(0);
  const [sessaoAtiva, setSessaoAtiva] = useState<boolean>(() => Boolean(getSessionToken()));
  const [pausadoManual, setPausadoManual] = useState(false);

  const candidateCacheRef = useRef<Map<string, FotosCandidatoDriveResolvidas>>(new Map());
  const pendingSearchRef = useRef<Map<string, Promise<FotosCandidatoDriveResolvidas>>>(new Map());
  const imageDataUrlCacheRef = useRef<Map<string, string>>(new Map());
  const pendingImageRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const failedImageKeysRef = useRef<Set<string>>(new Set());

  const viewportQueueRef = useRef<Map<string, CandidatoFotoRef>>(new Map());
  const viewportVisibleCountRef = useRef<Map<string, number>>(new Map());
  const viewportInFlightKeysRef = useRef<Set<string>>(new Set());
  const activeBatchesRef = useRef(0);
  const flushTimerRef = useRef<number | null>(null);
  const folderInfoRef = useRef<GasPhotoFolderInfo | null>(null);
  const pastaIdRef = useRef<string>(pastaId);

  folderInfoRef.current = folderInfo;
  pastaIdRef.current = pastaId;

  const limparCachesFotos = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    viewportQueueRef.current.clear();
    viewportVisibleCountRef.current.clear();
    viewportInFlightKeysRef.current.clear();
    candidateCacheRef.current.clear();
    pendingSearchRef.current.clear();
    imageDataUrlCacheRef.current.clear();
    pendingImageRef.current.clear();
    failedImageKeysRef.current.clear();
    setCacheVersion((v) => v + 1);
  }, []);

  const salvarNoCacheCandidato = useCallback(
    (chave: string, resultado: FotosCandidatoDriveResolvidas) => {
      const existente = candidateCacheRef.current.get(chave);
      if (existente?.completo && !resultado.completo) return;
      if (candidateCacheRef.current.size >= MAX_CANDIDATE_CACHE) {
        const oldestKey = candidateCacheRef.current.keys().next().value;
        if (oldestKey) candidateCacheRef.current.delete(oldestKey);
      }
      candidateCacheRef.current.set(chave, resultado);
    },
    []
  );

  // Reage a login/logout da sessão GAS
  useEffect(() => {
    return subscribeSession((state) => {
      const logado = Boolean(state.token && state.user);
      setSessaoAtiva(logado);
      if (!logado) {
        setFolderInfo(null);
        setErroConexao(null);
        setPausadoManual(false);
        limparCachesFotos();
      }
    });
  }, [limparCachesFotos]);

  const verificarEConectar = useCallback(
    async (overrideFolderId?: string, forceRefresh = false): Promise<boolean> => {
      if (!getSessionToken() || !isGasConfigured()) {
        setFolderInfo(null);
        return false;
      }
      setConectando(true);
      setErroConexao(null);
      try {
        const localOverride = overrideFolderId !== undefined ? overrideFolderId : lerPastaSalvaLocal();
        const info = await verificarPastaFotosDriveGas(localOverride || undefined, forceRefresh);
        setFolderInfo(info);
        if (info.folderId) {
          setPastaId(info.folderId);
        }
        setPausadoManual(false);
        return true;
      } catch (err) {
        setFolderInfo(null);
        setErroConexao(
          extrairMensagemErroAmigavel(
            err,
            'Não foi possível acessar a pasta de fotos pelo Apps Script. Atualize o code.gs e verifique se a pasta existe no Drive da conta proprietária.'
          )
        );
        return false;
      } finally {
        setConectando(false);
      }
    },
    []
  );

  // Conecta automaticamente assim que o servidor faz login com Matrícula + Senha
  useEffect(() => {
    if (!sessaoAtiva || pausadoManual) return;
    void verificarEConectar(undefined, false);
  }, [sessaoAtiva, pausadoManual, verificarEConectar]);

  const conectarDrive = useCallback(async (): Promise<boolean> => {
    limparCachesFotos();
    return verificarEConectar(undefined, true);
  }, [limparCachesFotos, verificarEConectar]);

  const desconectarDrive = useCallback(() => {
    setPausadoManual(true);
    setFolderInfo(null);
    setErroConexao(null);
    limparCachesFotos();
  }, [limparCachesFotos]);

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
      setConectando(true);
      limparCachesFotos();

      try {
        const user = getCurrentUser();
        const isAdmin = user?.nivel === 'ADMIN' || user?.perfil === 'admin_rh';
        const info = isAdmin
          ? await salvarConfigDriveFotosGas(novoId)
          : await verificarPastaFotosDriveGas(novoId, true);

        salvarPastaIdPreferencia(isAdmin ? '' : info.folderId);
        setPastaId(info.folderId);
        setFolderInfo(info);
        setPausadoManual(false);
        return true;
      } catch (err) {
        setFolderInfo(null);
        setErroConexao(
          extrairMensagemErroAmigavel(
            err,
            'Não foi possível acessar a pasta informada. Confirme se ela pertence ou está compartilhada com a conta Google proprietária da planilha.'
          )
        );
        return false;
      } finally {
        setConectando(false);
      }
    },
    [limparCachesFotos]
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

  const obterUrlFotoEmCache = useCallback((entry?: DriveFotoEntry): string | null => {
    if (!entry) return null;
    return imageDataUrlCacheRef.current.get(entry.key) ?? null;
  }, []);

  const falhouDownloadFoto = useCallback((entry?: DriveFotoEntry): boolean => {
    if (!entry) return false;
    return failedImageKeysRef.current.has(entry.key);
  }, []);

  const obterUrlFoto = useCallback(async (entry: DriveFotoEntry): Promise<string | null> => {
    const cached = imageDataUrlCacheRef.current.get(entry.key);
    if (cached) return cached;
    if (!getSessionToken() || !folderInfoRef.current) return null;

    const inflight = pendingImageRef.current.get(entry.key);
    if (inflight) return inflight;

    const promessa = (async (): Promise<string | null> => {
      try {
        const dataUrl = await baixarFotoDriveDataUrlGas(entry.id, folderInfoRef.current?.folderId);
        if (dataUrl) {
          if (imageDataUrlCacheRef.current.size >= MAX_IMAGE_CACHE) {
            const oldest = imageDataUrlCacheRef.current.keys().next().value;
            if (oldest) imageDataUrlCacheRef.current.delete(oldest);
          }
          imageDataUrlCacheRef.current.set(entry.key, dataUrl);
          failedImageKeysRef.current.delete(entry.key);
        } else {
          failedImageKeysRef.current.add(entry.key);
        }
        setCacheVersion((v) => v + 1);
        return dataUrl;
      } catch {
        failedImageKeysRef.current.add(entry.key);
        setCacheVersion((v) => v + 1);
        return null;
      } finally {
        pendingImageRef.current.delete(entry.key);
      }
    })();

    pendingImageRef.current.set(entry.key, promessa);
    return promessa;
  }, []);

  const dispararFlushViewport = useCallback(() => {
    const infoAtual = folderInfoRef.current;
    if (!getSessionToken() || !infoAtual) return;

    while (
      activeBatchesRef.current < MAX_CONCURRENT_BATCHES &&
      viewportQueueRef.current.size > 0
    ) {
      const lote: Array<{ chave: string; candidato: CandidatoFotoRef }> = [];
      for (const [chave, cand] of Array.from(viewportQueueRef.current.entries())) {
        viewportQueueRef.current.delete(chave);
        if (candidateCacheRef.current.has(chave) || viewportInFlightKeysRef.current.has(chave)) {
          continue;
        }
        if ((viewportVisibleCountRef.current.get(chave) ?? 0) <= 0) {
          continue;
        }
        viewportInFlightKeysRef.current.add(chave);
        lote.push({ chave, candidato: cand });
        if (lote.length >= 6) break;
      }

      if (lote.length === 0) continue;

      activeBatchesRef.current++;
      void (async () => {
        try {
          const queries = lote.map((item) => montarQueryFotoCandidato(item.candidato, false));
          const resMap = await buscarFotosCandidatosDriveGas({
            folderId: infoAtual.folderId,
            queries,
            incluirRetratoBase64: true,
          });

          const retratosParaBaixar: DriveFotoEntry[] = [];
          for (const item of lote) {
            const found = resMap[item.chave];
            const resolvido: FotosCandidatoDriveResolvidas = {
              retrato: found?.retrato,
              docFrente: found?.docFrente,
              docVerso: found?.docVerso,
              chavesBuscadas: listarChavesBuscadasCandidato(item.candidato),
              buscadoEm: Date.now(),
              completo: false,
            };
            salvarNoCacheCandidato(item.chave, resolvido);

            if (resolvido.retrato && found?.retratoDataUrl) {
              if (imageDataUrlCacheRef.current.size >= MAX_IMAGE_CACHE) {
                const oldest = imageDataUrlCacheRef.current.keys().next().value;
                if (oldest) imageDataUrlCacheRef.current.delete(oldest);
              }
              imageDataUrlCacheRef.current.set(resolvido.retrato.key, found.retratoDataUrl);
              failedImageKeysRef.current.delete(resolvido.retrato.key);
            } else if (
              resolvido.retrato &&
              !imageDataUrlCacheRef.current.has(resolvido.retrato.key) &&
              (viewportVisibleCountRef.current.get(item.chave) ?? 0) > 0
            ) {
              retratosParaBaixar.push(resolvido.retrato);
            }
          }

          setCacheVersion((v) => v + 1);
          for (const entry of retratosParaBaixar) {
            void obterUrlFoto(entry);
          }
        } catch (err) {
          // Expõe erro real do Apps Script (ex.: code.gs desatualizado ou permissão DriveApp pendente)
          setErroConexao(
            extrairMensagemErroAmigavel(
              err,
              'Falha ao consultar fotos no Google Drive via Apps Script. Confirme se o code.gs v2.2 está publicado como Nova versão.'
            )
          );
          for (const item of lote) {
            salvarNoCacheCandidato(item.chave, {
              chavesBuscadas: listarChavesBuscadasCandidato(item.candidato),
              buscadoEm: Date.now(),
              completo: false,
            });
          }
          setCacheVersion((v) => v + 1);
        } finally {
          for (const item of lote) {
            viewportInFlightKeysRef.current.delete(item.chave);
          }
          activeBatchesRef.current = Math.max(0, activeBatchesRef.current - 1);
          if (viewportQueueRef.current.size > 0 && getSessionToken()) {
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
      if (!getSessionToken() || !folderInfoRef.current) {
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
          !imageDataUrlCacheRef.current.has(cached.retrato.key) &&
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
      const infoAtual = folderInfoRef.current;

      if (!getSessionToken() || !infoAtual) {
        return {
          chavesBuscadas,
          buscadoEm: Date.now(),
        };
      }

      const chaveCache = gerarChaveCacheCandidato(candidato);
      if (!forceRefresh) {
        const cached = candidateCacheRef.current.get(chaveCache);
        if (cached?.completo) return cached;
      }

      const emAndamento = pendingSearchRef.current.get(chaveCache);
      if (emAndamento && !forceRefresh) return emAndamento;

      const promessa = (async (): Promise<FotosCandidatoDriveResolvidas> => {
        try {
          const queryObj = montarQueryFotoCandidato(candidato, true);
          const resMap = await buscarFotosCandidatosDriveGas({
            folderId: infoAtual.folderId,
            queries: [queryObj],
            incluirRetratoBase64: true,
          });
          const found = resMap[chaveCache];
          if (found?.retrato && found?.retratoDataUrl) {
            if (imageDataUrlCacheRef.current.size >= MAX_IMAGE_CACHE) {
              const oldest = imageDataUrlCacheRef.current.keys().next().value;
              if (oldest) imageDataUrlCacheRef.current.delete(oldest);
            }
            imageDataUrlCacheRef.current.set(found.retrato.key, found.retratoDataUrl);
            failedImageKeysRef.current.delete(found.retrato.key);
          }
          const resultado: FotosCandidatoDriveResolvidas = {
            retrato: found?.retrato,
            docFrente: found?.docFrente,
            docVerso: found?.docVerso,
            chavesBuscadas,
            buscadoEm: Date.now(),
            completo: true,
          };
          salvarNoCacheCandidato(chaveCache, resultado);
          setCacheVersion((v) => v + 1);
          return resultado;
        } catch (err) {
          return {
            chavesBuscadas,
            buscadoEm: Date.now(),
            erro: extrairMensagemErroAmigavel(err, 'Erro ao consultar foto no Google Drive.'),
          };
        } finally {
          pendingSearchRef.current.delete(chaveCache);
        }
      })();

      pendingSearchRef.current.set(chaveCache, promessa);
      return promessa;
    },
    [salvarNoCacheCandidato]
  );

  const precarregarVizinhos = useCallback(
    (candidatos: CandidatoFotoRef[]): (() => void) => {
      if (!getSessionToken() || !folderInfoRef.current || candidatos.length === 0) {
        return () => {};
      }
      let cancelado = false;
      const timer = window.setTimeout(() => {
        void (async () => {
          for (const cand of candidatos.slice(0, 2)) {
            if (cancelado || !getSessionToken()) break;
            const res = await buscarFotosCandidato(cand);
            if (cancelado) break;
            if (res.retrato) {
              await obterUrlFoto(res.retrato);
            }
          }
        })();
      }, 150);

      return () => {
        cancelado = true;
        window.clearTimeout(timer);
      };
    },
    [buscarFotosCandidato, obterUrlFoto]
  );

  const enviarFotoCandidatoDrive = useCallback(
    async (params: {
      candidato: CandidatoFotoRef;
      fileName: string;
      mimeType: string;
      imageBase64: string;
      replaceFileId?: string;
      referencia?: string;
      slot?: 'retrato' | 'frente' | 'verso';
    }): Promise<{
      entry: DriveFotoEntry;
      dataUrl: string;
      resolvidas: FotosCandidatoDriveResolvidas;
    }> => {
      const infoAtual = folderInfoRef.current;
      if (!getSessionToken() || !infoAtual) {
        throw new Error('Conecte a pasta de fotos do Google Drive antes de enviar a imagem.');
      }

      const res = await enviarFotoDriveGas({
        folderId: infoAtual.folderId,
        fileName: params.fileName,
        mimeType: params.mimeType,
        imageBase64: params.imageBase64,
        replaceFileId: params.replaceFileId,
        referencia: params.referencia || params.candidato.nome,
      });

      const entry: DriveFotoEntry = {
        id: res.file.id,
        key: res.file.key || res.file.id,
        fileName: res.file.fileName,
        mimeType: res.file.mimeType || params.mimeType,
        size: res.file.size,
        webViewLink: res.file.webViewLink,
      };

      if (params.replaceFileId) {
        imageDataUrlCacheRef.current.delete(params.replaceFileId);
        failedImageKeysRef.current.delete(params.replaceFileId);
      }

      if (imageDataUrlCacheRef.current.size >= MAX_IMAGE_CACHE) {
        const oldest = imageDataUrlCacheRef.current.keys().next().value;
        if (oldest) imageDataUrlCacheRef.current.delete(oldest);
      }
      imageDataUrlCacheRef.current.set(entry.key, res.dataUrl);
      failedImageKeysRef.current.delete(entry.key);

      const slot = params.slot || 'retrato';
      const chaveAntiga = gerarChaveCacheCandidato(params.candidato);
      const candidatoComNovoArquivo: CandidatoFotoRef =
        slot === 'retrato'
          ? { ...params.candidato, fotoArquivo: entry.fileName }
          : slot === 'frente'
            ? { ...params.candidato, fotoDocFrente: entry.fileName }
            : { ...params.candidato, fotoDocVerso: entry.fileName };
      const chaveNova = gerarChaveCacheCandidato(candidatoComNovoArquivo);

      const existente = candidateCacheRef.current.get(chaveAntiga);
      const atualizado: FotosCandidatoDriveResolvidas = {
        retrato: slot === 'retrato' ? entry : existente?.retrato,
        docFrente: slot === 'frente' ? entry : existente?.docFrente,
        docVerso: slot === 'verso' ? entry : existente?.docVerso,
        chavesBuscadas: listarChavesBuscadasCandidato(candidatoComNovoArquivo),
        buscadoEm: Date.now(),
        completo: true,
      };

      candidateCacheRef.current.set(chaveAntiga, atualizado);
      if (chaveNova !== chaveAntiga) {
        candidateCacheRef.current.set(chaveNova, atualizado);
      }
      setCacheVersion((v) => v + 1);

      return { entry, dataUrl: res.dataUrl, resolvidas: atualizado };
    },
    []
  );

  const excluirFotoCandidatoDrive = useCallback(
    async (params: {
      candidato: CandidatoFotoRef;
      fileId: string;
      referencia?: string;
      slot?: 'retrato' | 'frente' | 'verso';
    }): Promise<FotosCandidatoDriveResolvidas> => {
      const infoAtual = folderInfoRef.current;
      if (!getSessionToken() || !infoAtual) {
        throw new Error('Conecte a pasta de fotos do Google Drive antes de apagar a imagem.');
      }

      await excluirFotoDriveGas({
        fileId: params.fileId,
        folderId: infoAtual.folderId,
        referencia: params.referencia || params.candidato.nome,
      });

      imageDataUrlCacheRef.current.delete(params.fileId);
      failedImageKeysRef.current.delete(params.fileId);

      const slot = params.slot || 'retrato';
      const chaveAntiga = gerarChaveCacheCandidato(params.candidato);
      const candidatoLimpo: CandidatoFotoRef =
        slot === 'retrato'
          ? { ...params.candidato, fotoArquivo: undefined }
          : slot === 'frente'
            ? { ...params.candidato, fotoDocFrente: undefined }
            : { ...params.candidato, fotoDocVerso: undefined };
      const chaveNova = gerarChaveCacheCandidato(candidatoLimpo);

      const existente = candidateCacheRef.current.get(chaveAntiga);
      const atualizado: FotosCandidatoDriveResolvidas = {
        retrato: slot === 'retrato' ? undefined : existente?.retrato,
        docFrente: slot === 'frente' ? undefined : existente?.docFrente,
        docVerso: slot === 'verso' ? undefined : existente?.docVerso,
        chavesBuscadas: listarChavesBuscadasCandidato(candidatoLimpo),
        buscadoEm: Date.now(),
        completo: true,
      };

      candidateCacheRef.current.set(chaveAntiga, atualizado);
      if (chaveNova !== chaveAntiga) {
        candidateCacheRef.current.set(chaveNova, atualizado);
      }
      setCacheVersion((v) => v + 1);
      return atualizado;
    },
    []
  );

  const conectado = Boolean(sessaoAtiva && folderInfo && !pausadoManual);

  return (
    <DrivePhotosContext.Provider
      value={{
        conectado,
        conectando,
        pastaId,
        pastaNome: folderInfo?.folderName || 'Pasta de Fotos (Google Drive via Apps Script)',
        pastaUrl: folderInfo?.folderUrl || montarUrlPastaDrive(pastaId),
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
        enviarFotoCandidatoDrive,
        excluirFotoCandidatoDrive,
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
