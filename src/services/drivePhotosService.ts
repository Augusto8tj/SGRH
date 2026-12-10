import type { Candidato } from '../types/database.ts';

export const DEFAULT_DRIVE_PHOTOS_FOLDER_ID = '1EDL0aU0WbRnc5J1XQ655Tw3UMVOoYVnA';
export const DEFAULT_DRIVE_PHOTOS_FOLDER_URL = `https://drive.google.com/drive/folders/${DEFAULT_DRIVE_PHOTOS_FOLDER_ID}`;

export interface DriveFotoEntry {
  id: string;
  key: string;
  fileName: string;
  mimeType: string;
  parentId?: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface FotosCandidatoDriveResolvidas {
  retrato?: DriveFotoEntry;
  docFrente?: DriveFotoEntry;
  docVerso?: DriveFotoEntry;
  chavesBuscadas: string[];
  buscadoEm: number;
  completo?: boolean;
  erro?: string;
}

export interface DriveFolderVerification {
  folderId: string;
  folderName: string;
  searchFolderIds: string[];
  subpastasEncontradas: number;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Sessão de leitura do Google Drive expirada. Reconecte sua conta Google.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export class DriveAccessDeniedError extends Error {
  constructor(
    message = 'Sua conta Google não possui permissão para acessar esta pasta do Google Drive.'
  ) {
    super(message);
    this.name = 'DriveAccessDeniedError';
  }
}

export type CandidatoFotoRef = Pick<
  Candidato,
  'nome' | 'cpf' | 'inscricao' | 'rg' | 'fotoArquivo' | 'fotoDocFrente' | 'fotoDocVerso'
>;

interface DriveFileApiItem {
  id: string;
  name: string;
  mimeType?: string;
  parents?: string[];
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'jfif']);

// =============================================================================
// UTILITÁRIOS DE URL, NOME DE ARQUIVO E CHAVES DE BUSCA
// =============================================================================

export function extrairIdPastaDrive(urlOuId: string): string | null {
  const raw = (urlOuId || '').trim();
  if (!raw) return null;

  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch?.[1]) return folderMatch[1];

  const idParamMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParamMatch?.[1]) return idParamMatch[1];

  if (/^[a-zA-Z0-9_-]{10,}$/.test(raw)) return raw;

  return null;
}

export function montarUrlPastaDrive(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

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

function escaparQueryDrive(valor: string): string {
  return valor.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function detectarCategoriaArquivo(fileName: string): 'retrato' | 'frente' | 'verso' {
  const stemNorm = normalizarToken(removerExtensao(fileName));
  if (
    /(?:^|_)(doc_?v|docv|rg_?v|verso|traseira|back)(?:_|$)/.test(stemNorm) ||
    stemNorm.includes('doc_verso') ||
    stemNorm.includes('foto_doc_v') ||
    /(?:_|[0-9])v$/.test(stemNorm)
  ) {
    return 'verso';
  }
  if (
    /(?:^|_)(doc_?f|docf|rg_?f|frente|front)(?:_|$)/.test(stemNorm) ||
    stemNorm.includes('doc_frente') ||
    stemNorm.includes('foto_doc_f') ||
    /(?:_|[0-9])f$/.test(stemNorm)
  ) {
    return 'frente';
  }
  return 'retrato';
}

export function gerarChaveCacheCandidato(candidato: CandidatoFotoRef): string {
  return [
    extrairNomeArquivoLimpo(candidato.fotoArquivo).toLowerCase(),
    extrairNomeArquivoLimpo(candidato.fotoDocFrente).toLowerCase(),
    extrairNomeArquivoLimpo(candidato.fotoDocVerso).toLowerCase(),
    (candidato.inscricao || '').trim().toLowerCase(),
    somenteDigitos(candidato.cpf || ''),
    somenteDigitos(candidato.rg || ''),
    normalizarToken(candidato.nome || ''),
  ].join('|');
}

export function listarChavesBuscadasCandidato(candidato: CandidatoFotoRef): string[] {
  const chaves: string[] = [];
  const arqRetrato = extrairNomeArquivoLimpo(candidato.fotoArquivo);
  const arqFrente = extrairNomeArquivoLimpo(candidato.fotoDocFrente);
  const arqVerso = extrairNomeArquivoLimpo(candidato.fotoDocVerso);
  const inscRaw = (candidato.inscricao || '').trim();
  const cpfDig = somenteDigitos(candidato.cpf || '');
  const rgDig = somenteDigitos(candidato.rg || '');

  if (arqRetrato) chaves.push(`Foto 3x4 (cli_ima): ${arqRetrato}`);
  if (arqFrente) chaves.push(`Doc. Frente: ${arqFrente}`);
  if (arqVerso) chaves.push(`Doc. Verso: ${arqVerso}`);
  if (inscRaw) chaves.push(`Inscrição: ${inscRaw}`);
  if (cpfDig) chaves.push(`CPF: ${cpfDig}`);
  if (rgDig.length >= 6) chaves.push(`RG: ${rgDig}`);
  if (candidato.nome?.trim()) chaves.push(`Nome: ${candidato.nome.trim()}`);

  return chaves;
}

// =============================================================================
// REQUISIÇÕES À API DO GOOGLE DRIVE V3 (LEITURA SOMENTE SOB DEMANDA)
// =============================================================================

async function driveApiJson<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }

  if (res.status === 403 || res.status === 404) {
    let detalhe = '';
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      detalhe = body.error?.message || '';
    } catch {
      // ignora erro de parse
    }
    if (res.status === 403 && detalhe.toLowerCase().includes('insufficient')) {
      throw new DriveAuthExpiredError(
        'Permissão de leitura no Google Drive ainda não foi autorizada nesta sessão.'
      );
    }
    throw new DriveAccessDeniedError(
      detalhe
        ? `Não foi possível acessar a pasta no Google Drive (${detalhe}). Verifique se sua conta Google tem acesso à pasta.`
        : 'Pasta não encontrada ou sem permissão de leitura na conta Google conectada.'
    );
  }

  if (!res.ok) {
    throw new Error(`Falha na consulta ao Google Drive (HTTP ${res.status}).`);
  }

  return (await res.json()) as T;
}

/**
 * Valida acesso à pasta principal do Google Drive e descobre apenas subpastas (sem listar fotos!).
 * Isso permite busca direta sob demanda em milissegundos mesmo se houver milhares de fotos.
 */
export async function verificarPastaDrive(
  accessToken: string,
  folderId: string
): Promise<DriveFolderVerification> {
  const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType&supportsAllDrives=true`;
  const folderMeta = await driveApiJson<{ id: string; name: string; mimeType?: string }>(
    metaUrl,
    accessToken
  );

  const searchFolderIds: string[] = [folderMeta.id];
  const visitadas = new Set<string>([folderMeta.id]);

  // Descobre apenas subpastas diretas (até 25, nível 1 e 2) — nunca lista arquivos de imagem
  async function descobrirSubpastas(parentIds: string[], nivel: number) {
    if (nivel > 2 || parentIds.length === 0 || searchFolderIds.length >= 25) return;
    const parentClause = parentIds
      .map((id) => `'${escaparQueryDrive(id)}' in parents`)
      .join(' or ');
    const q = `(${parentClause}) and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const params = new URLSearchParams({
      q,
      pageSize: '25',
      fields: 'files(id,name)',
      corpora: 'allDrives',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });

    try {
      const data = await driveApiJson<{ files?: Array<{ id: string; name: string }> }>(
        `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
        accessToken
      );
      const novas: string[] = [];
      for (const sub of data.files ?? []) {
        if (!visitadas.has(sub.id) && searchFolderIds.length < 25) {
          visitadas.add(sub.id);
          searchFolderIds.push(sub.id);
          novas.push(sub.id);
        }
      }
      if (novas.length > 0 && nivel < 2) {
        await descobrirSubpastas(novas, nivel + 1);
      }
    } catch {
      // Se não houver subpastas ou falhar a listagem de subpastas, segue apenas com a pasta raiz
    }
  }

  await descobrirSubpastas([folderMeta.id], 1);

  return {
    folderId: folderMeta.id,
    folderName: folderMeta.name || 'Fotos dos Candidatos (Google Drive)',
    searchFolderIds,
    subpastasEncontradas: Math.max(0, searchFolderIds.length - 1),
  };
}

function mapearDriveFile(item: DriveFileApiItem): DriveFotoEntry {
  return {
    id: item.id,
    key: `gdrive:${item.id}:${item.modifiedTime || ''}`,
    fileName: item.name,
    mimeType: item.mimeType || 'image/jpeg',
    parentId: item.parents?.[0],
    size: item.size,
    modifiedTime: item.modifiedTime,
    webViewLink: item.webViewLink,
  };
}

function ehArquivoImagem(item: DriveFileApiItem): boolean {
  if (item.mimeType?.startsWith('image/')) return true;
  return IMAGE_EXTENSIONS.has(obterExtensao(item.name));
}

function montarClausulaParents(folderIds: string[]): string {
  if (folderIds.length === 1) {
    return `'${escaparQueryDrive(folderIds[0])}' in parents`;
  }
  return `(${folderIds.map((id) => `'${escaparQueryDrive(id)}' in parents`).join(' or ')})`;
}

async function executarQueryDrive(
  accessToken: string,
  folderIds: string[],
  nameClauses: string[],
  pageSize = 30
): Promise<DriveFotoEntry[]> {
  if (nameClauses.length === 0) return [];
  const parentClause = montarClausulaParents(folderIds);
  const uniqueClauses = Array.from(new Set(nameClauses));
  const q = `${parentClause} and trashed = false and mimeType != 'application/vnd.google-apps.folder' and (${uniqueClauses.join(' or ')})`;

  const params = new URLSearchParams({
    q,
    pageSize: String(pageSize),
    fields: 'files(id,name,mimeType,parents,size,modifiedTime,webViewLink)',
    corpora: 'allDrives',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveApiJson<{ files?: DriveFileApiItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  return (data.files ?? []).filter(ehArquivoImagem).map(mapearDriveFile);
}

function correspondeReferenciaExplicita(entry: DriveFotoEntry, referencia?: string): boolean {
  const nomeArq = extrairNomeArquivoLimpo(referencia);
  if (!nomeArq) return false;
  const lowerRef = nomeArq.toLowerCase();
  const lowerFile = entry.fileName.toLowerCase();
  if (lowerFile === lowerRef) return true;
  const stemRef = normalizarToken(removerExtensao(nomeArq));
  const stemFile = normalizarToken(removerExtensao(entry.fileName));
  return Boolean(stemRef && stemFile && stemRef === stemFile);
}

function correspondePorChave(
  entry: DriveFotoEntry,
  chavesExatas: string[],
  chavesDigitos: string[]
): boolean {
  const stemRaw = removerExtensao(entry.fileName);
  const stemNorm = normalizarToken(stemRaw);
  const digits = somenteDigitos(stemRaw);
  const digitsNoZero = semZerosEsquerda(digits);

  for (const chave of chavesExatas) {
    if (chave && stemNorm === chave) return true;
  }
  for (const dig of chavesDigitos) {
    if (dig.length >= 4 && (digits === dig || digitsNoZero === dig)) return true;
  }
  return false;
}

function classificarArquivosParaCandidato(
  arquivos: DriveFotoEntry[],
  candidato: CandidatoFotoRef
): { retrato?: DriveFotoEntry; docFrente?: DriveFotoEntry; docVerso?: DriveFotoEntry } {
  if (arquivos.length === 0) return {};

  const inscRaw = (candidato.inscricao || '').trim();
  const inscNorm = normalizarToken(inscRaw);
  const inscDig = somenteDigitos(inscRaw);
  const inscNoZero = semZerosEsquerda(inscDig);
  const cpfDig = somenteDigitos(candidato.cpf || '');
  const cpfNoZero = semZerosEsquerda(cpfDig);
  const rgDig = somenteDigitos(candidato.rg || '');
  const nomeNorm = normalizarToken(candidato.nome || '');

  const chavesExatas = [inscNorm, cpfDig, nomeNorm].filter((v) => v.length >= 3);
  const chavesDigitos = Array.from(
    new Set(
      [inscDig, inscNoZero, cpfDig, cpfNoZero, rgDig.length >= 6 ? rgDig : ''].filter(
        (v) => v.length >= 4
      )
    )
  );

  // 1. Correspondência direta pelas referências explícitas do Access (cli_ima / Foto Doc F / Foto Doc V)
  let retrato = arquivos.find((a) => correspondeReferenciaExplicita(a, candidato.fotoArquivo));
  let docFrente = arquivos.find((a) => correspondeReferenciaExplicita(a, candidato.fotoDocFrente));
  let docVerso = arquivos.find((a) => correspondeReferenciaExplicita(a, candidato.fotoDocVerso));

  // 2. Separa os demais arquivos por categoria (retrato / frente / verso)
  const restantes = arquivos.filter(
    (a) => a.id !== retrato?.id && a.id !== docFrente?.id && a.id !== docVerso?.id
  );

  const candidatosRetrato: DriveFotoEntry[] = [];
  const candidatosFrente: DriveFotoEntry[] = [];
  const candidatosVerso: DriveFotoEntry[] = [];

  for (const arq of restantes) {
    const cat = detectarCategoriaArquivo(arq.fileName);
    if (cat === 'frente') candidatosFrente.push(arq);
    else if (cat === 'verso') candidatosVerso.push(arq);
    else candidatosRetrato.push(arq);
  }

  const escolherMelhor = (lista: DriveFotoEntry[]): DriveFotoEntry | undefined => {
    if (lista.length === 0) return undefined;
    // Prioriza match exato de inscrição / CPF / RG / nome completo
    const matchForte = lista.find((a) => correspondePorChave(a, chavesExatas, chavesDigitos));
    if (matchForte) return matchForte;

    // Se veio pela busca por nome, verifica se contém primeiro e último nome do candidato
    const partesNome = nomeNorm.split('_').filter((p) => p.length >= 2);
    if (partesNome.length >= 2) {
      const primeiro = partesNome[0];
      const ultimo = partesNome[partesNome.length - 1];
      const matchNome = lista.find((a) => {
        const st = normalizarToken(removerExtensao(a.fileName));
        return st.includes(primeiro) && st.includes(ultimo);
      });
      if (matchNome) return matchNome;
    }

    return undefined;
  };

  if (!retrato) retrato = escolherMelhor(candidatosRetrato);
  if (!docFrente) docFrente = escolherMelhor(candidatosFrente);
  if (!docVerso) docVerso = escolherMelhor(candidatosVerso);

  return { retrato, docFrente, docVerso };
}

/**
 * Busca direta sob demanda no Google Drive para UM candidato específico (em milissegundos,
 * sem listar a pasta inteira).
 */
export async function buscarFotosCandidatoNoDrive(
  accessToken: string,
  folderIds: string[],
  candidato: CandidatoFotoRef
): Promise<FotosCandidatoDriveResolvidas> {
  const chavesBuscadas = listarChavesBuscadasCandidato(candidato);
  const nameClauses: string[] = [];

  const adicionarRefExplicita = (valor?: string) => {
    const nomeArq = extrairNomeArquivoLimpo(valor);
    if (!nomeArq) return;
    nameClauses.push(`name = '${escaparQueryDrive(nomeArq)}'`);
    const stem = removerExtensao(nomeArq).trim();
    if (stem.length >= 3) {
      nameClauses.push(`name contains '${escaparQueryDrive(stem)}'`);
    }
  };

  adicionarRefExplicita(candidato.fotoArquivo);
  adicionarRefExplicita(candidato.fotoDocFrente);
  adicionarRefExplicita(candidato.fotoDocVerso);

  const inscRaw = (candidato.inscricao || '').trim();
  const inscDig = somenteDigitos(inscRaw);
  const inscNoZero = semZerosEsquerda(inscDig);
  const cpfDig = somenteDigitos(candidato.cpf || '');
  const rgDig = somenteDigitos(candidato.rg || '');

  if (inscRaw.length >= 3) {
    nameClauses.push(`name contains '${escaparQueryDrive(inscRaw)}'`);
  }
  if (inscDig.length >= 4 && inscDig !== inscRaw) {
    nameClauses.push(`name contains '${escaparQueryDrive(inscDig)}'`);
  }
  if (inscNoZero.length >= 4 && inscNoZero !== inscDig && inscNoZero !== inscRaw) {
    nameClauses.push(`name contains '${escaparQueryDrive(inscNoZero)}'`);
  }
  if (cpfDig.length >= 9) {
    nameClauses.push(`name contains '${escaparQueryDrive(cpfDig)}'`);
  }
  if (rgDig.length >= 6 && rgDig !== cpfDig && rgDig !== inscDig) {
    nameClauses.push(`name contains '${escaparQueryDrive(rgDig)}'`);
  }

  let encontrados: DriveFotoEntry[] = [];
  if (nameClauses.length > 0) {
    encontrados = await executarQueryDrive(accessToken, folderIds, nameClauses);
  }

  let resultado = classificarArquivosParaCandidato(encontrados, candidato);

  // Fallback sob demanda por nome completo caso não tenha achado retrato por arquivo/inscrição/CPF/RG
  if (!resultado.retrato && !resultado.docFrente && !resultado.docVerso) {
    const partesNome = (candidato.nome || '')
      .trim()
      .split(/\s+/)
      .map((p) => p.replace(/[^a-zA-ZÀ-ÿ0-9]/g, ''))
      .filter((p) => p.length >= 3);

    if (partesNome.length >= 2) {
      const primeiro = partesNome[0];
      const ultimo = partesNome[partesNome.length - 1];
      const porNome = await executarQueryDrive(accessToken, folderIds, [
        `(name contains '${escaparQueryDrive(primeiro)}' and name contains '${escaparQueryDrive(ultimo)}')`,
      ]);
      if (porNome.length > 0) {
        resultado = classificarArquivosParaCandidato(porNome, candidato);
      }
    }
  }

  return {
    retrato: resultado.retrato,
    docFrente: resultado.docFrente,
    docVerso: resultado.docVerso,
    chavesBuscadas,
    buscadoEm: Date.now(),
    completo: true,
  };
}

/**
 * Busca direta em micro-lote (até ~8 candidatos visíveis na tela por requisição) no Google Drive.
 * Localiza apenas as fotos dos servidores visíveis na viewport em uma única chamada leve de metadados,
 * sem jamais varrer a pasta inteira.
 */
export async function buscarRetratosEmLoteNoDrive(
  accessToken: string,
  folderIds: string[],
  candidatos: CandidatoFotoRef[]
): Promise<Map<string, FotosCandidatoDriveResolvidas>> {
  const mapaResultados = new Map<string, FotosCandidatoDriveResolvidas>();
  if (candidatos.length === 0) return mapaResultados;

  const nameClauses: string[] = [];

  for (const candidato of candidatos) {
    let adicionouChaveForte = false;

    const arqRetrato = extrairNomeArquivoLimpo(candidato.fotoArquivo);
    if (arqRetrato) {
      nameClauses.push(`name = '${escaparQueryDrive(arqRetrato)}'`);
      const stem = removerExtensao(arqRetrato).trim();
      if (stem.length >= 3) {
        nameClauses.push(`name contains '${escaparQueryDrive(stem)}'`);
      }
      adicionouChaveForte = true;
    }

    const inscRaw = (candidato.inscricao || '').trim();
    const inscDig = somenteDigitos(inscRaw);
    const inscNoZero = semZerosEsquerda(inscDig);
    const cpfDig = somenteDigitos(candidato.cpf || '');
    const rgDig = somenteDigitos(candidato.rg || '');

    if (inscRaw.length >= 3) {
      nameClauses.push(`name contains '${escaparQueryDrive(inscRaw)}'`);
      adicionouChaveForte = true;
    }
    if (inscNoZero.length >= 4 && inscNoZero !== inscRaw) {
      nameClauses.push(`name contains '${escaparQueryDrive(inscNoZero)}'`);
      adicionouChaveForte = true;
    }
    if (cpfDig.length >= 9) {
      nameClauses.push(`name contains '${escaparQueryDrive(cpfDig)}'`);
      adicionouChaveForte = true;
    }
    if (!adicionouChaveForte && rgDig.length >= 6) {
      nameClauses.push(`name contains '${escaparQueryDrive(rgDig)}'`);
      adicionouChaveForte = true;
    }

    // Só inclui cláusula por nome no micro-lote quando o candidato não tem arquivo/inscrição/CPF/RG
    if (!adicionouChaveForte) {
      const partesNome = (candidato.nome || '')
        .trim()
        .split(/\s+/)
        .map((p) => p.replace(/[^a-zA-ZÀ-ÿ0-9]/g, ''))
        .filter((p) => p.length >= 3);
      if (partesNome.length >= 2) {
        const primeiro = partesNome[0];
        const ultimo = partesNome[partesNome.length - 1];
        nameClauses.push(
          `(name contains '${escaparQueryDrive(primeiro)}' and name contains '${escaparQueryDrive(ultimo)}')`
        );
      }
    }
  }

  const encontrados =
    nameClauses.length > 0 ? await executarQueryDrive(accessToken, folderIds, nameClauses, 100) : [];

  const agora = Date.now();
  for (const candidato of candidatos) {
    const chave = gerarChaveCacheCandidato(candidato);
    const classificado = classificarArquivosParaCandidato(encontrados, candidato);
    mapaResultados.set(chave, {
      retrato: classificado.retrato,
      docFrente: classificado.docFrente,
      docVerso: classificado.docVerso,
      chavesBuscadas: listarChavesBuscadasCandidato(candidato),
      buscadoEm: agora,
      completo: false,
    });
  }

  return mapaResultados;
}

// =============================================================================
// DOWNLOAD AUTENTICADO + FILA DE CONCORRÊNCIA + CACHE LRU EM MEMÓRIA
// =============================================================================

const MAX_OBJECT_URLS = 250;
const MAX_IMAGE_DOWNLOAD_CONCURRENCY = 5;

const objectUrlCache = new Map<string, string>();
const pendingImageLoads = new Map<string, Promise<string | null>>();

let activeDownloads = 0;
const downloadWaiters: Array<() => void> = [];

function adquirirSlotDownload(): Promise<void> {
  if (activeDownloads < MAX_IMAGE_DOWNLOAD_CONCURRENCY) {
    activeDownloads++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    downloadWaiters.push(() => {
      activeDownloads++;
      resolve();
    });
  });
}

function liberarSlotDownload(): void {
  activeDownloads = Math.max(0, activeDownloads - 1);
  const proximo = downloadWaiters.shift();
  if (proximo) proximo();
}

export function obterObjectUrlDriveEmCache(key?: string): string | null {
  if (!key) return null;
  const cached = objectUrlCache.get(key);
  if (!cached) return null;
  // Atualiza ordem LRU
  objectUrlCache.delete(key);
  objectUrlCache.set(key, cached);
  return cached;
}

export function limparCacheUrlsDrive(): void {
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
  pendingImageLoads.clear();
}

export async function carregarObjectUrlDriveFile(
  accessToken: string,
  entry: DriveFotoEntry
): Promise<string | null> {
  const cached = obterObjectUrlDriveEmCache(entry.key);
  if (cached) return cached;

  const emAndamento = pendingImageLoads.get(entry.key);
  if (emAndamento) return emAndamento;

  const promessa = (async () => {
    await adquirirSlotDownload();
    try {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(entry.id)}?alt=media&supportsAllDrives=true`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      if (res.status === 401) {
        throw new DriveAuthExpiredError();
      }
      if (!res.ok) {
        return null;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      while (objectUrlCache.size >= MAX_OBJECT_URLS) {
        const oldestKey = objectUrlCache.keys().next().value;
        if (!oldestKey) break;
        const oldestUrl = objectUrlCache.get(oldestKey);
        if (oldestUrl) URL.revokeObjectURL(oldestUrl);
        objectUrlCache.delete(oldestKey);
      }
      objectUrlCache.set(entry.key, url);
      return url;
    } finally {
      liberarSlotDownload();
      pendingImageLoads.delete(entry.key);
    }
  })();

  pendingImageLoads.set(entry.key, promessa);
  return promessa;
}
