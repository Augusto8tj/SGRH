import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Candidato } from '../types/database.ts';
import {
  carregarObjectUrlFoto,
  indexarArquivosInputPasta,
  indexarPastaFsApi,
  lerHandlePastaLocalSalva,
  limparCacheUrlsFotos,
  removerHandlePastaLocalSalva,
  resolverFotosCandidato,
  salvarHandlePastaLocal,
  suportaShowDirectoryPicker,
  type FotoFileEntry,
  type FotosCandidatoResolvidas,
  type FsDirectoryHandle,
  type IndiceFotosLocais,
} from '../services/localPhotosService.ts';

interface LocalPhotosContextValue {
  conectada: boolean;
  indexando: boolean;
  contagemIndexacao: number;
  pastaNome: string | null;
  totalFotos: number;
  origem: 'fs_api' | 'webkitdirectory' | null;
  pastaSalvaNome: string | null;
  erroConexao: string | null;
  conectarPasta: () => Promise<void>;
  reconectarPastaSalva: () => Promise<void>;
  desconectarPasta: () => Promise<void>;
  resolverCandidato: (
    candidato: Pick<
      Candidato,
      'nome' | 'cpf' | 'inscricao' | 'rg' | 'fotoArquivo' | 'fotoDocFrente' | 'fotoDocVerso'
    >
  ) => FotosCandidatoResolvidas;
  obterUrlFoto: (entry: FotoFileEntry) => Promise<string | null>;
}

const LocalPhotosContext = createContext<LocalPhotosContextValue | null>(null);

export function LocalPhotosProvider({ children }: { children: React.ReactNode }) {
  const [indice, setIndice] = useState<IndiceFotosLocais | null>(null);
  const [indexando, setIndexando] = useState(false);
  const [contagemIndexacao, setContagemIndexacao] = useState(0);
  const [handleSalvo, setHandleSalvo] = useState<FsDirectoryHandle | null>(null);
  const [erroConexao, setErroConexao] = useState<string | null>(null);

  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  // Ao iniciar, verifica se já existe uma pasta autorizada no IndexedDB (Chrome/Edge/PWA)
  useEffect(() => {
    let ativo = true;
    (async () => {
      if (!suportaShowDirectoryPicker()) return;
      const saved = await lerHandlePastaLocalSalva();
      if (!ativo || !saved) return;
      setHandleSalvo(saved);

      try {
        const perm = await saved.queryPermission?.({ mode: 'read' });
        if (perm === 'granted' && ativo) {
          setIndexando(true);
          const idx = await indexarPastaFsApi(saved, (n) => {
            if (ativo) setContagemIndexacao(n);
          });
          if (ativo) {
            setIndice(idx);
            setIndexando(false);
          }
        }
      } catch {
        if (ativo) setIndexando(false);
      }
    })();

    return () => {
      ativo = false;
    };
  }, []);

  const abrirSeletorFallback = useCallback(() => {
    if (fallbackInputRef.current) {
      fallbackInputRef.current.value = '';
      fallbackInputRef.current.click();
    }
  }, []);

  const handleFallbackFilesChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErroConexao(null);
    setIndexando(true);
    try {
      limparCacheUrlsFotos();
      const idx = indexarArquivosInputPasta(files);
      if (idx.totalArquivos === 0) {
        setErroConexao(
          'Nenhuma imagem (.jpg, .png, .webp) foi encontrada na pasta selecionada.'
        );
        setIndice(null);
      } else {
        setIndice(idx);
      }
    } catch (err) {
      setErroConexao(
        err instanceof Error ? err.message : 'Não foi possível ler os arquivos da pasta.'
      );
    } finally {
      setIndexando(false);
    }
  }, []);

  const conectarPasta = useCallback(async () => {
    setErroConexao(null);

    if (suportaShowDirectoryPicker()) {
      try {
        const w = window as Window & {
          showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FsDirectoryHandle>;
        };
        const dirHandle = await w.showDirectoryPicker!({ mode: 'read' });
        setIndexando(true);
        setContagemIndexacao(0);
        limparCacheUrlsFotos();

        const idx = await indexarPastaFsApi(dirHandle, (n) => setContagemIndexacao(n));
        if (idx.totalArquivos === 0) {
          setErroConexao(
            `A pasta "${dirHandle.name}" foi aberta, mas nenhuma imagem (.jpg, .png, .webp) foi encontrada nela.`
          );
          setIndice(null);
        } else {
          setIndice(idx);
          setHandleSalvo(dirHandle);
          await salvarHandlePastaLocal(dirHandle);
        }
        setIndexando(false);
        return;
      } catch (err) {
        setIndexando(false);
        const domErr = err as { name?: string };
        if (domErr?.name === 'AbortError') {
          return;
        }
        // Se bloqueado por política de iframe/navegador, abre o seletor universal de pasta
        abrirSeletorFallback();
        return;
      }
    }

    abrirSeletorFallback();
  }, [abrirSeletorFallback]);

  const reconectarPastaSalva = useCallback(async () => {
    if (!handleSalvo) {
      await conectarPasta();
      return;
    }
    setErroConexao(null);
    try {
      const perm =
        (await handleSalvo.requestPermission?.({ mode: 'read' })) ??
        (await handleSalvo.queryPermission?.({ mode: 'read' }));
      if (perm !== 'granted') {
        setErroConexao('Permissão de leitura na pasta local não foi autorizada.');
        return;
      }
      setIndexando(true);
      setContagemIndexacao(0);
      limparCacheUrlsFotos();
      const idx = await indexarPastaFsApi(handleSalvo, (n) => setContagemIndexacao(n));
      setIndice(idx);
    } catch {
      // Se a pasta foi movida ou renomeada, abre o seletor novamente
      await conectarPasta();
    } finally {
      setIndexando(false);
    }
  }, [handleSalvo, conectarPasta]);

  const desconectarPasta = useCallback(async () => {
    limparCacheUrlsFotos();
    setIndice(null);
    setHandleSalvo(null);
    setErroConexao(null);
    setContagemIndexacao(0);
    await removerHandlePastaLocalSalva();
  }, []);

  const resolverCandidato = useCallback(
    (
      candidato: Pick<
        Candidato,
        'nome' | 'cpf' | 'inscricao' | 'rg' | 'fotoArquivo' | 'fotoDocFrente' | 'fotoDocVerso'
      >
    ) => resolverFotosCandidato(indice, candidato),
    [indice]
  );

  const obterUrlFoto = useCallback(
    (entry: FotoFileEntry) => carregarObjectUrlFoto(entry),
    []
  );

  return (
    <LocalPhotosContext.Provider
      value={{
        conectada: Boolean(indice && indice.totalArquivos > 0),
        indexando,
        contagemIndexacao,
        pastaNome: indice?.pastaNome ?? null,
        totalFotos: indice?.totalArquivos ?? 0,
        origem: indice?.origem ?? null,
        pastaSalvaNome: !indice && handleSalvo ? handleSalvo.name : null,
        erroConexao,
        conectarPasta,
        reconectarPastaSalva,
        desconectarPasta,
        resolverCandidato,
        obterUrlFoto,
      }}
    >
      {children}
      {/* Input oculto universal para seleção de pasta local (funciona em todos os navegadores e iframes) */}
      <input
        ref={fallbackInputRef}
        type="file"
        multiple
        webkitdirectory=""
        accept="image/*"
        onChange={handleFallbackFilesChange}
        className="hidden"
        aria-hidden="true"
      />
    </LocalPhotosContext.Provider>
  );
}

export function useLocalPhotos(): LocalPhotosContextValue {
  const ctx = useContext(LocalPhotosContext);
  if (!ctx) {
    throw new Error('useLocalPhotos deve ser utilizado dentro de LocalPhotosProvider.');
  }
  return ctx;
}
