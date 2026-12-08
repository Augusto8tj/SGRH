import type { Candidato } from '../types/database.ts';

// Tipos mínimos da File System Access API (Chrome/Edge/PWA)
export interface FsFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}

export interface FsDirectoryHandle {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<FsFileHandle | FsDirectoryHandle>;
  queryPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

export interface FotoFileEntry {
  key: string;
  fileName: string;
  relativePath: string;
  file?: File;
  handle?: FsFileHandle;
}

export const PASTA_PADRAO_FOTOS_REDE = '\\\\10.211.1.11\\rh\\Fotos';

export interface IndiceFotosLocais {
  pastaNome: string;
  origem: 'fs_api' | 'webkitdirectory';
  totalArquivos: number;
  indexadoEm: number;
  byFileName: Map<string, FotoFileEntry>;
  byStemAll: Map<string, FotoFileEntry>;
  byStem: Map<string, FotoFileEntry>;
  byDigits: Map<string, FotoFileEntry>;
  byDocFrenteKey: Map<string, FotoFileEntry>;
  byDocVersoKey: Map<string, FotoFileEntry>;
}

export interface FotosCandidatoResolvidas {
  retrato?: FotoFileEntry;
  docFrente?: FotoFileEntry;
  docVerso?: FotoFileEntry;
  chavesBuscadas: string[];
}

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'jfif']);

const IDB_NAME = 'sgrh_pmrc_fotos_locais_db';
const IDB_STORE = 'handles';
const IDB_KEY = 'pasta_fotos_candidatos';

// =============================================================================
// NORMALIZAÇÃO DE NOMES DE ARQUIVO E CHAVES DE BUSCA
// =============================================================================

export function extrairNomeArquivoLimpo(caminhoOuNome?: string): string {
  if (!caminhoOuNome) return '';
  let limpo = caminhoOuNome.trim().replace(/^["']|["']$/g, '');
  if (!limpo) return '';
  if (limpo.includes('#')) {
    const partes = limpo
      .split('#')
      .map((p) => p.trim())
      .filter(Boolean);
    const comCaminho = partes.find(
      (p) => /[\\/]/.test(p) || /\.(png|jpe?g|webp|bmp|gif|jfif)$/i.test(p)
    );
    limpo = comCaminho || partes[partes.length - 1] || '';
  }
  const partes = limpo.split(/[/\\]+/).filter(Boolean);
  return (partes[partes.length - 1] || '').trim();
}

function obterExtensao(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0) return '';
  return fileName.slice(idx + 1).toLowerCase();
}

function removerExtensao(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

function normalizarToken(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function somenteDigitos(texto: string): string {
  return (texto || '').replace(/\D/g, '');
}

function semZerosEsquerda(digitos: string): string {
  return digitos.replace(/^0+/, '') || digitos;
}

function detectarCategoriaArquivo(relativePath: string, fileName: string): 'retrato' | 'frente' | 'verso' {
  const stemNorm = normalizarToken(removerExtensao(fileName));
  const fullNorm = normalizarToken(`${relativePath}_${removerExtensao(fileName)}`);
  if (
    /(?:^|_)(doc_?v|docv|rg_?v|verso|traseira|back)(?:_|$)/.test(fullNorm) ||
    fullNorm.includes('doc_verso') ||
    fullNorm.includes('foto_doc_v') ||
    /(?:_|[0-9])v$/.test(stemNorm)
  ) {
    return 'verso';
  }
  if (
    /(?:^|_)(doc_?f|docf|rg_?f|frente|front)(?:_|$)/.test(fullNorm) ||
    fullNorm.includes('doc_frente') ||
    fullNorm.includes('foto_doc_f') ||
    /(?:_|[0-9])f$/.test(stemNorm)
  ) {
    return 'frente';
  }
  return 'retrato';
}

function criarIndiceVazio(pastaNome: string, origem: 'fs_api' | 'webkitdirectory'): IndiceFotosLocais {
  return {
    pastaNome,
    origem,
    totalArquivos: 0,
    indexadoEm: Date.now(),
    byFileName: new Map(),
    byStemAll: new Map(),
    byStem: new Map(),
    byDigits: new Map(),
    byDocFrenteKey: new Map(),
    byDocVersoKey: new Map(),
  };
}

function registrarEntradaNoIndice(indice: IndiceFotosLocais, entry: FotoFileEntry) {
  const ext = obterExtensao(entry.fileName);
  if (!IMAGE_EXTENSIONS.has(ext)) return;

  indice.totalArquivos++;

  const lowerName = entry.fileName.toLowerCase();
  const stemRaw = removerExtensao(entry.fileName);
  const stemNorm = normalizarToken(stemRaw);
  const digits = somenteDigitos(stemRaw);
  const digitsNoZero = semZerosEsquerda(digits);
  const categoria = detectarCategoriaArquivo(entry.relativePath, entry.fileName);

  // Sempre indexa pelo nome exato do arquivo e stem completo (permite match direto de cli_ima / Foto Doc F / Foto Doc V)
  if (!indice.byFileName.has(lowerName)) {
    indice.byFileName.set(lowerName, entry);
  }
  if (stemNorm && !indice.byStemAll.has(stemNorm)) {
    indice.byStemAll.set(stemNorm, entry);
  }

  if (categoria === 'frente') {
    if (stemNorm && !indice.byDocFrenteKey.has(stemNorm)) {
      indice.byDocFrenteKey.set(stemNorm, entry);
    }
    if (digits.length >= 4 && !indice.byDocFrenteKey.has(digits)) {
      indice.byDocFrenteKey.set(digits, entry);
    }
    if (digitsNoZero.length >= 4 && !indice.byDocFrenteKey.has(digitsNoZero)) {
      indice.byDocFrenteKey.set(digitsNoZero, entry);
    }
    return;
  }

  if (categoria === 'verso') {
    if (stemNorm && !indice.byDocVersoKey.has(stemNorm)) {
      indice.byDocVersoKey.set(stemNorm, entry);
    }
    if (digits.length >= 4 && !indice.byDocVersoKey.has(digits)) {
      indice.byDocVersoKey.set(digits, entry);
    }
    if (digitsNoZero.length >= 4 && !indice.byDocVersoKey.has(digitsNoZero)) {
      indice.byDocVersoKey.set(digitsNoZero, entry);
    }
    return;
  }

  // Retrato / Foto 3x4
  if (stemNorm && !indice.byStem.has(stemNorm)) {
    indice.byStem.set(stemNorm, entry);
  }
  if (digits.length >= 4 && !indice.byDigits.has(digits)) {
    indice.byDigits.set(digits, entry);
  }
  if (digitsNoZero.length >= 4 && !indice.byDigits.has(digitsNoZero)) {
    indice.byDigits.set(digitsNoZero, entry);
  }
}

// =============================================================================
// INDEXADORES (FILE SYSTEM ACCESS API E FALLBACK WEBKITDIRECTORY)
// =============================================================================

export async function indexarPastaFsApi(
  dirHandle: FsDirectoryHandle,
  onProgress?: (contagem: number) => void,
  maxProfundidade = 4
): Promise<IndiceFotosLocais> {
  const indice = criarIndiceVazio(dirHandle.name || 'Pasta de Fotos', 'fs_api');

  async function percorrer(handle: FsDirectoryHandle, prefixo: string, nivel: number) {
    if (nivel > maxProfundidade) return;
    for await (const item of handle.values()) {
      if (item.kind === 'directory') {
        await percorrer(item, prefixo ? `${prefixo}/${item.name}` : item.name, nivel + 1);
      } else if (item.kind === 'file') {
        const relativePath = prefixo ? `${prefixo}/${item.name}` : item.name;
        registrarEntradaNoIndice(indice, {
          key: `fs:${relativePath}`,
          fileName: item.name,
          relativePath,
          handle: item,
        });
        if (onProgress && indice.totalArquivos % 400 === 0) {
          onProgress(indice.totalArquivos);
        }
      }
    }
  }

  await percorrer(dirHandle, '', 0);
  onProgress?.(indice.totalArquivos);
  return indice;
}

export function indexarArquivosInputPasta(files: FileList | File[]): IndiceFotosLocais {
  const arr = Array.from(files);
  const primeiroRel =
    (arr[0] as File & { webkitRelativePath?: string })?.webkitRelativePath || '';
  const pastaNome = primeiroRel.split('/')[0] || 'Pasta de Fotos Selecionada';
  const indice = criarIndiceVazio(pastaNome, 'webkitdirectory');

  for (const file of arr) {
    const rel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    registrarEntradaNoIndice(indice, {
      key: `file:${rel}:${file.size}:${file.lastModified}`,
      fileName: file.name,
      relativePath: rel,
      file,
    });
  }

  return indice;
}

// =============================================================================
// CORRESPONDÊNCIA INTELIGENTE POR CANDIDATO (O(1))
// =============================================================================

function buscarPorReferenciaExplicita(
  indice: IndiceFotosLocais,
  valor?: string
): FotoFileEntry | undefined {
  const nomeArq = extrairNomeArquivoLimpo(valor);
  if (!nomeArq) return undefined;
  const lower = nomeArq.toLowerCase();
  const exato = indice.byFileName.get(lower);
  if (exato) return exato;

  // Caso o link legado não tenha extensão (ou tenha outra extensão, ex: .jpg vs .png)
  const exatoPng = indice.byFileName.get(`${removerExtensao(lower)}.png`);
  if (exatoPng) return exatoPng;

  const stem = normalizarToken(removerExtensao(nomeArq));
  if (stem) {
    const porStem =
      indice.byStemAll.get(stem) ??
      indice.byStem.get(stem) ??
      indice.byDocFrenteKey.get(stem) ??
      indice.byDocVersoKey.get(stem);
    if (porStem) return porStem;
  }

  const dig = somenteDigitos(removerExtensao(nomeArq));
  if (dig.length >= 4) {
    return indice.byDigits.get(dig) ?? indice.byDigits.get(semZerosEsquerda(dig));
  }
  return undefined;
}

export function resolverFotosCandidato(
  indice: IndiceFotosLocais | null,
  candidato: Pick<
    Candidato,
    'nome' | 'cpf' | 'inscricao' | 'rg' | 'fotoArquivo' | 'fotoDocFrente' | 'fotoDocVerso'
  >
): FotosCandidatoResolvidas {
  const chavesBuscadas: string[] = [];
  const inscRaw = (candidato.inscricao || '').trim();
  const inscNorm = normalizarToken(inscRaw);
  const inscDig = somenteDigitos(inscRaw);
  const inscNoZero = semZerosEsquerda(inscDig);
  const cpfDig = somenteDigitos(candidato.cpf || '');
  const cpfNoZero = semZerosEsquerda(cpfDig);
  const rgDig = somenteDigitos(candidato.rg || '');
  const nomeNorm = normalizarToken(candidato.nome || '');

  if (candidato.fotoArquivo) {
    chavesBuscadas.push(`Foto 3x4 (cli_ima): ${extrairNomeArquivoLimpo(candidato.fotoArquivo)}`);
  }
  if (candidato.fotoDocFrente) {
    chavesBuscadas.push(`Doc. Frente: ${extrairNomeArquivoLimpo(candidato.fotoDocFrente)}`);
  }
  if (candidato.fotoDocVerso) {
    chavesBuscadas.push(`Doc. Verso: ${extrairNomeArquivoLimpo(candidato.fotoDocVerso)}`);
  }
  if (inscRaw) chavesBuscadas.push(`Inscrição: ${inscRaw}`);
  if (cpfDig) chavesBuscadas.push(`CPF: ${cpfDig}`);
  if (nomeNorm) chavesBuscadas.push(`Nome: ${candidato.nome}`);

  if (!indice) {
    return { chavesBuscadas };
  }

  // 1. Retrato 3x4
  let retrato = buscarPorReferenciaExplicita(indice, candidato.fotoArquivo);

  if (!retrato && inscNorm) {
    retrato =
      indice.byStem.get(inscNorm) ??
      (inscDig.length >= 4 ? indice.byDigits.get(inscDig) : undefined) ??
      (inscNoZero.length >= 4 ? indice.byDigits.get(inscNoZero) : undefined);
  }

  if (!retrato && cpfDig.length >= 9) {
    retrato =
      indice.byStem.get(cpfDig) ??
      indice.byDigits.get(cpfDig) ??
      indice.byDigits.get(cpfNoZero);
  }

  if (!retrato && rgDig.length >= 6) {
    retrato = indice.byDigits.get(rgDig);
  }

  if (!retrato && nomeNorm.length >= 5) {
    retrato = indice.byStem.get(nomeNorm);
  }

  // 2. Documento Frente
  let docFrente = buscarPorReferenciaExplicita(indice, candidato.fotoDocFrente);
  if (!docFrente) {
    for (const k of [inscNorm, inscDig, inscNoZero, cpfDig, cpfNoZero]) {
      if (k && k.length >= 4 && indice.byDocFrenteKey.has(k)) {
        docFrente = indice.byDocFrenteKey.get(k);
        break;
      }
    }
  }

  // 3. Documento Verso
  let docVerso = buscarPorReferenciaExplicita(indice, candidato.fotoDocVerso);
  if (!docVerso) {
    for (const k of [inscNorm, inscDig, inscNoZero, cpfDig, cpfNoZero]) {
      if (k && k.length >= 4 && indice.byDocVersoKey.has(k)) {
        docVerso = indice.byDocVersoKey.get(k);
        break;
      }
    }
  }

  return {
    retrato,
    docFrente,
    docVerso,
    chavesBuscadas,
  };
}

// =============================================================================
// CACHE LRU DE OBJECT URLS (BAIXO USO DE MEMÓRIA MESMO COM 28.000+ FOTOS)
// =============================================================================

const MAX_OBJECT_URLS = 240;
const objectUrlCache = new Map<string, string>();
const pendingLoads = new Map<string, Promise<string | null>>();

export function limparCacheUrlsFotos() {
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
  pendingLoads.clear();
}

export async function carregarObjectUrlFoto(entry: FotoFileEntry): Promise<string | null> {
  const cached = objectUrlCache.get(entry.key);
  if (cached) {
    // Atualiza ordem LRU
    objectUrlCache.delete(entry.key);
    objectUrlCache.set(entry.key, cached);
    return cached;
  }

  const emAndamento = pendingLoads.get(entry.key);
  if (emAndamento) return emAndamento;

  const promessa = (async () => {
    try {
      const file = entry.file ?? (entry.handle ? await entry.handle.getFile() : null);
      if (!file) return null;
      const url = URL.createObjectURL(file);

      if (objectUrlCache.size >= MAX_OBJECT_URLS) {
        const oldestKey = objectUrlCache.keys().next().value;
        if (oldestKey) {
          const oldestUrl = objectUrlCache.get(oldestKey);
          if (oldestUrl) URL.revokeObjectURL(oldestUrl);
          objectUrlCache.delete(oldestKey);
        }
      }
      objectUrlCache.set(entry.key, url);
      return url;
    } catch {
      return null;
    } finally {
      pendingLoads.delete(entry.key);
    }
  })();

  pendingLoads.set(entry.key, promessa);
  return promessa;
}

// =============================================================================
// PERSISTÊNCIA DO DIRECTORY HANDLE NO INDEXEDDB (PARA RECONEXÃO EM 1 CLIQUE)
// =============================================================================

function abrirIndexedDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function salvarHandlePastaLocal(handle: FsDirectoryHandle): Promise<void> {
  const db = await abrirIndexedDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

export async function lerHandlePastaLocalSalva(): Promise<FsDirectoryHandle | null> {
  const db = await abrirIndexedDb();
  if (!db) return null;
  const handle = await new Promise<FsDirectoryHandle | null>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as FsDirectoryHandle | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  return handle;
}

export async function removerHandlePastaLocalSalva(): Promise<void> {
  const db = await abrirIndexedDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

export function suportaShowDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as Window & { showDirectoryPicker?: unknown };
  // Em iframe cross-origin o showDirectoryPicker é bloqueado pelo navegador; preferimos fallback direto
  let emIframe = false;
  try {
    emIframe = window.self !== window.top;
  } catch {
    emIframe = true;
  }
  return typeof w.showDirectoryPicker === 'function' && !emIframe;
}
