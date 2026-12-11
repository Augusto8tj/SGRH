import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  DEFAULT_DRIVE_PHOTOS_FOLDER_ID,
  extrairIdPastaDrive,
  listarChavesBuscadasCandidato,
  montarUrlPastaDrive,
  type CandidatoFotoRef,
  type DriveFotoEntry,
  type FotosCandidatoDriveResolvidas,
} from '../services/drivePhotosService.ts';

const STORAGE_FOLDER_ID_KEY = 'sgrh_pmrc_drive_photos_folder_id_v1';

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

/**
 * Provedor de fotos do Drive adaptado para a arquitetura sem login Google (Matrícula + Senha via Apps Script).
 * O arquivamento de PDFs/Dossiês no Google Drive é executado diretamente pelo code.gs (SERVER_DOSSIERS_FOLDER_ID).
 */
export function DrivePhotosProvider({ children }: { children: React.ReactNode }) {
  const [pastaId, setPastaId] = useState<string>(() => lerPastaSalvaOuPadrao());
  const [erroConexao, setErroConexao] = useState<string | null>(null);

  const conectarDrive = useCallback(async (): Promise<boolean> => {
    setErroConexao(
      'Na arquitetura Planilha + Apps Script, o acesso ao Google Drive é feito diretamente pelo servidor (code.gs) via SERVER_DOSSIERS_FOLDER_ID em Configurações → Planilha & Apps Script, sem exigir login Google individual.'
    );
    return false;
  }, []);

  const desconectarDrive = useCallback(() => {
    setErroConexao(null);
  }, []);

  const alterarPastaDrive = useCallback(async (urlOuId: string): Promise<boolean> => {
    const novoId = extrairIdPastaDrive(urlOuId);
    if (!novoId) {
      setErroConexao(
        'Link ou ID da pasta do Google Drive inválido. Cole a URL completa da pasta (drive.google.com/drive/folders/...).'
      );
      return false;
    }
    setErroConexao(null);
    salvarPastaIdPreferencia(novoId);
    setPastaId(novoId);
    return true;
  }, []);

  const restaurarPastaPadrao = useCallback(async (): Promise<boolean> => {
    return alterarPastaDrive(DEFAULT_DRIVE_PHOTOS_FOLDER_ID);
  }, [alterarPastaDrive]);

  const obterFotosEmCache = useCallback(
    (_candidato: CandidatoFotoRef): FotosCandidatoDriveResolvidas | null => null,
    []
  );

  const buscarFotosCandidato = useCallback(
    async (
      candidato: CandidatoFotoRef,
      _forceRefresh = false
    ): Promise<FotosCandidatoDriveResolvidas> => ({
      chavesBuscadas: listarChavesBuscadasCandidato(candidato),
      buscadoEm: Date.now(),
    }),
    []
  );

  const solicitarRetratoVisivel = useCallback(
    (_candidato: CandidatoFotoRef): (() => void) => () => {},
    []
  );

  const obterUrlFoto = useCallback(async (_entry: DriveFotoEntry): Promise<string | null> => null, []);
  const obterUrlFotoEmCache = useCallback((_entry?: DriveFotoEntry): string | null => null, []);
  const falhouDownloadFoto = useCallback((_entry?: DriveFotoEntry): boolean => false, []);
  const precarregarVizinhos = useCallback(
    (_candidatos: CandidatoFotoRef[]): (() => void) => () => {},
    []
  );

  return (
    <DrivePhotosContext.Provider
      value={{
        conectado: false,
        conectando: false,
        pastaId,
        pastaNome: 'Pasta de Fotos (Google Drive via Apps Script)',
        pastaUrl: montarUrlPastaDrive(pastaId),
        subpastasCount: 0,
        erroConexao,
        usandoPastaPadrao: pastaId === DEFAULT_DRIVE_PHOTOS_FOLDER_ID,
        cacheVersion: 0,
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
