import {
  gasBatchUpsert,
  gasGetCollection,
  getCurrentUser,
  getSessionToken,
  type ColecaoGas,
  type GasBatchOperation,
} from './gasApi.ts';
import type { PerfilUsuario } from '../types/database.ts';
import {
  arredondar2,
  calcularDataFinalPena,
  calcularPrazoMesesContrato,
  hojeISO,
  limparDocumento,
  mascararCPF,
  PARAMETROS_ESTAGIO_PADRAO,
  validarCPF,
} from './domainRules.ts';
import { clearRepoCache, registrarAuditoriaLGPD } from './rhRepository.ts';

// =============================================================================
// TIPOS DO MIGRADOR DIRETO DE ACCESS (.accdb / .mdb)
// =============================================================================

export type DestinoAccdb =
  | 'ignorar'
  | 'cargos_vagas'
  | 'tutores'
  | 'candidatos'
  | 'estagiarios'
  | 'contratos_estagio'
  | 'oportunidades_estagio'
  | 'apenados'
  | 'frequencias_apenados'
  | 'solicitacoes'
  | 'documentos_rh';

export type ModoDuplicados = 'atualizar' | 'pular';

export interface AccdbRawTable {
  name: string;
  rowCount: number;
  truncated: boolean;
  columns: string[];
  rows: Record<string, string | number | boolean | null>[];
  readError?: string;
}

export interface AccdbParseResponse {
  ok: boolean;
  totalTables: number;
  tables: AccdbRawTable[];
}

export interface RegistroMapeadoAccdb {
  id: string;
  parentKey?: string; // CPF, legacyId ou nome para vincular subcoleções
  parentLegacyId?: string;
  parentCpf?: string;
  parentName?: string;
  legacyId?: string;
  payload: Record<string, unknown>;
  itensFilhos?: Array<{ id: string; payload: Record<string, unknown> }>;
}

export interface ErroLinhaAccdb {
  linha: number;
  motivo: string;
}

export interface PreviaTabelaAccdb {
  tableName: string;
  destino: DestinoAccdb;
  totalBruto: number;
  validosUnicos: number;
  duplicadosInternos: number;
  invalidos: number;
  errosAmostra: ErroLinhaAccdb[];
  registros: RegistroMapeadoAccdb[];
}

export interface ResumoMigracaoTabela {
  tableName: string;
  destino: DestinoAccdb;
  novos: number;
  atualizados: number;
  pulados: number;
  orfaosOuErros: number;
}

export interface ResultadoMigracaoAccdb {
  totalNovos: number;
  totalAtualizados: number;
  totalPulados: number;
  totalOrfaosOuErros: number;
  porTabela: ResumoMigracaoTabela[];
}

export const DESTINO_ACCDB_META: Record<
  DestinoAccdb,
  { label: string; roles: PerfilUsuario[]; ordem: number }
> = {
  ignorar: {
    label: 'Ignorar tabela (temporária / auxiliar)',
    roles: ['admin_rh', 'operador_concursos', 'operador_estagios', 'operador_comunitario'],
    ordem: 99,
  },
  cargos_vagas: {
    label: 'Cargos e Vagas',
    roles: ['admin_rh', 'operador_concursos'],
    ordem: 1,
  },
  tutores: {
    label: 'Tutores de Estágio',
    roles: ['admin_rh', 'operador_estagios'],
    ordem: 2,
  },
  candidatos: {
    label: 'Candidatos (Concursos / PSS)',
    roles: ['admin_rh', 'operador_concursos'],
    ordem: 3,
  },
  estagiarios: {
    label: 'Estagiários (CIEE)',
    roles: ['admin_rh', 'operador_estagios'],
    ordem: 4,
  },
  contratos_estagio: {
    label: 'Contratos de Estágio (vinculados ao estagiário)',
    roles: ['admin_rh', 'operador_estagios'],
    ordem: 5,
  },
  oportunidades_estagio: {
    label: 'Oportunidades de Estágio (CIEE)',
    roles: ['admin_rh', 'operador_estagios'],
    ordem: 6,
  },
  apenados: {
    label: 'Serviços Comunitários — Apenados (TJ-RJ)',
    roles: ['admin_rh', 'operador_comunitario'],
    ordem: 7,
  },
  frequencias_apenados: {
    label: 'Frequências de Apenados (vinculadas ao apenado)',
    roles: ['admin_rh', 'operador_comunitario'],
    ordem: 8,
  },
  solicitacoes: {
    label: 'Solicitações / Pleitos de Secretarias',
    roles: ['admin_rh', 'operador_concursos'],
    ordem: 9,
  },
  documentos_rh: {
    label: 'Central de Documentos (Histórico)',
    roles: ['admin_rh', 'operador_concursos', 'operador_estagios', 'operador_comunitario'],
    ordem: 10,
  },
};

// =============================================================================
// 1. UTILITÁRIOS DE NORMALIZAÇÃO & CHAVE DETERMINÍSTICA (100% isValidId)
// =============================================================================

function norm(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function hashFnv1a(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function slugSeguro(texto: string, maxLen = 28): string {
  return norm(texto).replace(/_/g, '-').slice(0, maxLen).replace(/^-|-$/g, '') || 'item';
}

function idDeterministico(prefixo: string, ...partes: string[]): string {
  const base = partes.map((p) => (p || '').trim().toLowerCase()).join('|');
  const slug = slugSeguro(partes[0] || '', 26);
  const hash = hashFnv1a(base);
  return `${prefixo}_${slug}_${hash}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

function normalizarRow(
  row: Record<string, string | number | boolean | null>
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(row)) {
    out[norm(k)] = v;
  }
  return out;
}

function getStr(
  rowNorm: Record<string, string | number | boolean | null>,
  aliases: string[]
): string {
  for (const a of aliases) {
    const val = rowNorm[a];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  // fallback por substring em colunas longas do Access
  const keys = Object.keys(rowNorm);
  for (const a of aliases) {
    if (a.length < 4) continue;
    const matchKey = keys.find((k) => k.includes(a));
    if (matchKey) {
      const val = rowNorm[matchKey];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
  }
  return '';
}

const FLAGS_NAO_FOTO_ACCDB = new Set([
  'sim',
  'nao',
  'não',
  's',
  'n',
  '0',
  '1',
  '-1',
  'true',
  'false',
  'verdadeiro',
  'falso',
  'ok',
  'x',
  '-',
  'sem foto',
]);

function limparCaminhoFotoAccdb(valor: string): string {
  let s = (valor || '').trim().replace(/^["']|["']$/g, '');
  if (!s) return '';
  if (s.includes('#')) {
    const partes = s
      .split('#')
      .map((p) => p.trim())
      .filter(Boolean);
    const comCaminho = partes.find(
      (p) => /[\\/]/.test(p) || /\.(png|jpe?g|webp|bmp|gif|jfif)$/i.test(p)
    );
    s = comCaminho || partes[partes.length - 1] || '';
  }
  s = s.trim().replace(/^["']|["']$/g, '');
  if (!s || FLAGS_NAO_FOTO_ACCDB.has(s.toLowerCase())) return '';
  return s.slice(0, 260);
}

function getFotoPathExato(
  rowNorm: Record<string, string | number | boolean | null>,
  aliases: string[]
): string {
  for (const a of aliases) {
    const val = rowNorm[a];
    if (val === undefined || val === null) continue;
    const limpo = limparCaminhoFotoAccdb(String(val));
    if (limpo) return limpo;
  }
  return '';
}

function parseMoedaAccdb(val: string | number | boolean | null | undefined): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val !== 'string') return null;
  const raw = val.replace(/\u00A0/g, ' ').trim();
  if (!raw) return null;
  const aposMoeda = raw.match(/(?:r\$\.?|brl)\s*(.+)$/i);
  const alvo = aposMoeda ? aposMoeda[1].trim() : raw;
  const match = alvo.match(
    /\d{1,3}(?:\.\d{3})+,\d+|\d+,\d+|\d{1,3}(?:,\d{3})+\.\d+|\d{4,}\.\d+|\d+\.\d{1,2}(?!\d)|\d{1,3}(?:\.\d{3})+(?!\d)|\d+/
  );
  if (!match) return null;
  const token = match[0];
  let normalized: string;
  const hasDot = token.includes('.');
  const hasComma = token.includes(',');
  if (hasDot && hasComma) {
    normalized =
      token.lastIndexOf(',') > token.lastIndexOf('.')
        ? token.replace(/\./g, '').replace(',', '.')
        : token.replace(/,/g, '');
  } else if (hasComma) {
    normalized = /^\d{1,3}(?:,\d{3})+$/.test(token)
      ? token.replace(/,/g, '')
      : token.replace(',', '.');
  } else if (hasDot) {
    normalized = /^\d{1,3}(?:\.\d{3})+$/.test(token) ? token.replace(/\./g, '') : token;
  } else {
    normalized = token;
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function getNum(
  rowNorm: Record<string, string | number | boolean | null>,
  aliases: string[],
  padrao = 0
): number {
  for (const a of aliases) {
    const parsed = parseMoedaAccdb(rowNorm[a]);
    if (parsed !== null) return parsed;
  }
  return padrao;
}

function getBool(
  rowNorm: Record<string, string | number | boolean | null>,
  aliases: string[],
  padrao = false
): boolean {
  for (const a of aliases) {
    const val = rowNorm[a];
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    if (typeof val === 'string' && val.trim() !== '') {
      const s = val.trim().toLowerCase();
      if (['sim', 's', 'true', '1', 'verdadeiro', 'x', 'ok', 'ativo'].includes(s)) return true;
      if (['nao', 'não', 'n', 'false', '0', 'falso', 'inativo'].includes(s)) return false;
    }
  }
  return padrao;
}

function getIsoDate(
  rowNorm: Record<string, string | number | boolean | null>,
  aliases: string[],
  fallback?: string
): string {
  const raw = getStr(rowNorm, aliases);
  if (!raw) return fallback ?? '';
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const br = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 1900 && parsed.getFullYear() <= 2100) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallback ?? '';
}

function limparCamposVazios(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== '') {
      out[k] = v;
    }
  }
  return out;
}

// =============================================================================
// 2. ENVIO DO ARQUIVO .ACCDB AO SERVIDOR (AUTOMÁTICO EM PARTES DE 4 MB ATÉ 200 MB)
// =============================================================================

const ACCDB_CLIENT_MAX_BYTES = 200 * 1024 * 1024; // 200 MB
const ACCDB_SINGLE_SHOT_THRESHOLD = 12 * 1024 * 1024; // 12 MB
const ACCDB_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB por parte (seguro sob proxy 32 MB)

export async function enviarArquivoAccdbParaLeitura(
  file: File,
  password?: string,
  onProgress?: (mensagem: string, percentual?: number) => void
): Promise<AccdbParseResponse> {
  const user = getCurrentUser();
  const token = getSessionToken();
  if (!user || !token) {
    throw new Error('Faça login para utilizar o Migrador Direto de Access (.accdb).');
  }

  if (file.size < 1024) {
    throw new Error('O arquivo selecionado está vazio ou não é um banco Access válido.');
  }
  if (file.size > ACCDB_CLIENT_MAX_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `O arquivo tem ${mb} MB (limite: 200 MB). No Access, use "Ferramentas de Banco de Dados → Compactar e Reparar Banco de Dados" para reduzir o tamanho.`
    );
  }

  const baseHeaders: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (password && password.trim().length > 0) {
    baseHeaders['X-Access-Password'] = password.trim();
  }

  // Envio direto em 1 requisição para bancos menores (<= 12 MB)
  if (file.size <= ACCDB_SINGLE_SHOT_THRESHOLD) {
    onProgress?.('Enviando banco Access e lendo tabelas...', 40);
    const buffer = await file.arrayBuffer();
    const response = await fetch('/api/import/accdb', {
      method: 'POST',
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/octet-stream',
      },
      body: buffer,
    });
    const data = (await response.json()) as AccdbParseResponse & { error?: string };
    if (!response.ok) {
      throw new Error(data.error || 'Erro ao ler o banco de dados Access (.accdb).');
    }
    onProgress?.('Tabelas carregadas!', 100);
    return data;
  }

  // Envio fracionado em partes de 4 MB para bancos grandes (ex.: 78 MB)
  const totalChunks = Math.ceil(file.size / ACCDB_CHUNK_SIZE);
  const tamanhoMb = (file.size / (1024 * 1024)).toFixed(1);
  onProgress?.(`Iniciando envio de ${tamanhoMb} MB em ${totalChunks} partes...`, 2);

  const initRes = await fetch('/api/import/accdb/init', {
    method: 'POST',
    headers: {
      ...baseHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      totalChunks,
      totalBytes: file.size,
    }),
  });
  const initData = (await initRes.json()) as { uploadId?: string; error?: string };
  if (!initRes.ok || !initData.uploadId) {
    throw new Error(initData.error || 'Não foi possível iniciar o envio do arquivo Access.');
  }

  const uploadId = initData.uploadId;
  for (let i = 0; i < totalChunks; i++) {
    const start = i * ACCDB_CHUNK_SIZE;
    const end = Math.min(file.size, start + ACCDB_CHUNK_SIZE);
    const chunkBlob = file.slice(start, end);
    const pct = Math.round(((i + 1) / totalChunks) * 85);
    onProgress?.(`Enviando parte ${i + 1} de ${totalChunks} (${tamanhoMb} MB)...`, pct);

    const chunkRes = await fetch(`/api/import/accdb/chunk/${uploadId}/${i}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/octet-stream',
      },
      body: await chunkBlob.arrayBuffer(),
    });
    const chunkData = (await chunkRes.json()) as { error?: string };
    if (!chunkRes.ok) {
      throw new Error(
        chunkData.error || `Falha ao enviar a parte ${i + 1} de ${totalChunks} do arquivo.`
      );
    }
  }

  onProgress?.('Montando banco em memória e extraindo tabelas do Access 2010...', 92);
  const finRes = await fetch(`/api/import/accdb/finalize/${uploadId}`, {
    method: 'POST',
    headers: baseHeaders,
  });
  const finData = (await finRes.json()) as AccdbParseResponse & { error?: string };
  if (!finRes.ok) {
    throw new Error(finData.error || 'Erro ao extrair as tabelas do banco de dados Access.');
  }

  onProgress?.('Leitura concluída!', 100);
  return finData;
}

// =============================================================================
// 3. AUTO-DETECÇÃO INTELIGENTE DAS TABELAS DO SISTEMA DO RH_BE.ACCDB
// =============================================================================

export function detectarDestinoTabelaAccess(
  table: AccdbRawTable,
  perfil: PerfilUsuario
): DestinoAccdb {
  if (table.rowCount === 0 || table.readError) return 'ignorar';
  const n = norm(table.name);
  const cols = table.columns.map(norm);

  // Ignora tabelas legadas de sistema, cópias de backup (*2, *3), tabelas de fotos e base total de 35k inscritos
  if (
    n.includes('senha') ||
    n.includes('backup') ||
    n.includes('temp') ||
    n.includes('caminhofoto') ||
    n.includes('switchboard') ||
    n.includes('baseconcursototal') ||
    n.includes('detalhessolicitac') ||
    n.includes('tipodoc') ||
    n.includes('tipo_doc') ||
    n.includes('fopag') ||
    n.includes('folhapag') ||
    n.includes('folha_pag') ||
    n === 'banco' ||
    n === 'banco1' ||
    n === 'banco2' ||
    n === 'status' ||
    n === 'status2' ||
    n === 'edital' ||
    n === 'edital2' ||
    n.includes('feriado') ||
    n.includes('lembrete') ||
    n.includes('textodoc') ||
    /[23]$/.test(n)
  ) {
    return 'ignorar';
  }

  let candidatoDestino: DestinoAccdb = 'ignorar';

  if (n.includes('exp_sgrh_candidat')) {
    candidatoDestino = 'candidatos';
  } else if (n.includes('exp_sgrh_processo')) {
    candidatoDestino = 'solicitacoes';
  } else if (n.includes('exp_sgrh_cargo')) {
    candidatoDestino = 'cargos_vagas';
  } else if (n.includes('cargo') && (n.includes('vaga') || cols.some((c) => c.includes('vaga') || c.includes('ocupad')))) {
    candidatoDestino = 'cargos_vagas';
  } else if (n.includes('tutor')) {
    candidatoDestino = 'tutores';
  } else if (n.includes('oportunidade')) {
    candidatoDestino = 'oportunidades_estagio';
  } else if (n.includes('contrato') && (n.includes('estag') || cols.some((c) => c.includes('bolsa') || c.includes('dtfinal') || c.includes('data_final')))) {
    candidatoDestino = 'contratos_estagio';
  } else if (n.includes('estagiari')) {
    candidatoDestino = 'estagiarios';
  } else if (n.includes('frequenc') && (n.includes('apenad') || cols.some((c) => c.includes('hora')))) {
    candidatoDestino = 'frequencias_apenados';
  } else if (n.includes('apenad') || n.includes('comunitari')) {
    candidatoDestino = 'apenados';
  } else if (n.includes('solicitac') || n.includes('pleito')) {
    candidatoDestino = 'solicitacoes';
  } else if (
    (n.includes('baseconcurso') || n.includes('concursad') || n.includes('candidat')) &&
    !n.includes('doc')
  ) {
    candidatoDestino = 'candidatos';
  } else if (n.includes('document') || n.includes('subdoc') || n.includes('tabela_doc')) {
    candidatoDestino = 'documentos_rh';
  } else if (n.includes('cargo')) {
    candidatoDestino = 'cargos_vagas';
  } else if (n.includes('frequenc')) {
    candidatoDestino = 'frequencias_apenados';
  }

  // Garante respeito ao RBAC do usuário logado
  if (!DESTINO_ACCDB_META[candidatoDestino].roles.includes(perfil)) {
    return 'ignorar';
  }
  return candidatoDestino;
}

/**
 * Faz o cruzamento relacional automático em memória quando o usuário sobe o .accdb completo:
 * - Enriquece BaseConcurso com Documentos (por Inscrição) e TextoDocAdmissao (por Identificação)
 * - Enriquece Solicitacoes com DetalhesSolicitacao (por CodigoSolicitacao)
 */
export function enriquecerTabelasAccessRelacional(tables: AccdbRawTable[]): AccdbRawTable[] {
  const byNorm = new Map<string, AccdbRawTable>();
  for (const t of tables) byNorm.set(norm(t.name), t);

  const docsTable = byNorm.get('documentos');
  const textoAdmTable = byNorm.get('textodocadmissao');
  const detalhesSolTable = byNorm.get('detalhessolicitacao');

  // Indexa Documentos por Inscrição normalizada
  const docsPorInsc = new Map<
    string,
    { data: string; numeracao: string; secretaria: string; processo: string; tipoDoc: string }
  >();
  if (docsTable) {
    for (const row of docsTable.rows) {
      const r = normalizarRow(row);
      const insc = norm(getStr(r, ['inscricao'])).replace(/_/g, '');
      if (!insc) continue;
      const prev = docsPorInsc.get(insc) ?? {
        data: '',
        numeracao: '',
        secretaria: '',
        processo: '',
        tipoDoc: '',
      };
      const dt = getIsoDate(r, ['data']);
      const num = getStr(r, ['numeracao', 'numero']);
      const sec = getStr(r, ['secretaria']);
      const proc = getStr(r, ['processosolicitacao', 'processo_solicitacao']);
      const tipo = getStr(r, ['documento']);
      docsPorInsc.set(insc, {
        data: dt || prev.data,
        numeracao: num || prev.numeracao,
        secretaria: sec || prev.secretaria,
        processo: proc || prev.processo,
        tipoDoc: tipo || prev.tipoDoc,
      });
    }
  }

  // Indexa TextoDocAdmissao por CodIdentificacao
  const admPorCod = new Map<string, { data: string; textoWhatsapp: string }>();
  if (textoAdmTable) {
    for (const row of textoAdmTable.rows) {
      const r = normalizarRow(row);
      const cod = getStr(r, ['codidentificacao', 'cod_identificacao']);
      if (!cod) continue;
      admPorCod.set(cod, {
        data: getIsoDate(r, ['data']),
        textoWhatsapp: getStr(r, ['textowhatsapp', 'texto_whatsapp']).slice(0, 220),
      });
    }
  }

  // Indexa DetalhesSolicitacao por CodigoSolicitacao
  const detalhesPorCod = new Map<
    string,
    Array<{ cargo: string; qtd: number; processo: string }>
  >();
  if (detalhesSolTable) {
    for (const row of detalhesSolTable.rows) {
      const r = normalizarRow(row);
      const cod = getStr(r, ['codigosolicitacao', 'codigo_solicitacao']);
      const cargo = getStr(r, ['cargosolicitado', 'cargo_solicitado']);
      if (!cod || !cargo) continue;
      const arr = detalhesPorCod.get(cod) ?? [];
      arr.push({
        cargo,
        qtd: Math.max(1, Math.round(getNum(r, ['quantidadesolicitada', 'quantidade_solicitada'], 1))),
        processo: getStr(r, ['processo']),
      });
      detalhesPorCod.set(cod, arr);
    }
  }

  // Indexa CaminhoFotos por Código (quando disponível no .accdb)
  const caminhoFotosTable = tables.find((t) => norm(t.name) === 'caminhofotos');
  const fotosPorCodigo = new Map<string, { cli_ima: string; docF: string; docV: string }>();
  if (caminhoFotosTable) {
    for (const row of caminhoFotosTable.rows) {
      const r = normalizarRow(row);
      const cod = getStr(r, ['codigo', 'cod', 'id']);
      if (!cod) continue;
      const cliIma = getFotoPathExato(r, ['cli_ima', 'cliima', 'foto']);
      const docF = getFotoPathExato(r, ['foto_doc_f', 'fotodocf', 'foto_doc_frente']);
      const docV = getFotoPathExato(r, ['foto_doc_v', 'fotodocv', 'foto_doc_verso']);
      if (cliIma || docF || docV) {
        fotosPorCodigo.set(cod, { cli_ima: cliIma, docF, docV });
      }
    }
  }

  return tables.map((tbl) => {
    const n = norm(tbl.name);

    // 1. Enriquece BaseConcurso com Documentos + TextoDocAdmissao + CaminhoFotos
    if (
      n === 'baseconcurso' &&
      (docsPorInsc.size > 0 || admPorCod.size > 0 || fotosPorCodigo.size > 0)
    ) {
      const rows = tbl.rows.map((raw) => {
        const r = normalizarRow(raw);
        const idCod = getStr(r, ['identificacao']);
        const legacyCod = getStr(r, ['codigo', 'cod', 'id']);
        const chaves = [
          getStr(r, ['inscricao']),
          getStr(r, ['inscricao_completa']),
          getStr(r, ['id_inscricao']),
          getStr(r, ['insc']),
          idCod,
        ]
          .map((c) => norm(c).replace(/_/g, ''))
          .filter(Boolean);

        let docMatch:
          | { data: string; numeracao: string; secretaria: string; processo: string; tipoDoc: string }
          | undefined;
        for (const k of chaves) {
          if (docsPorInsc.has(k)) {
            docMatch = docsPorInsc.get(k);
            break;
          }
        }
        const admMatch = idCod ? admPorCod.get(idCod) : undefined;
        const fotoMatch = legacyCod ? fotosPorCodigo.get(legacyCod) : undefined;
        if (!docMatch && !admMatch && !fotoMatch) return raw;

        const baseAtualizado: Record<string, string | number | boolean | null> = { ...raw };
        if (fotoMatch) {
          if (!getFotoPathExato(r, ['cli_ima', 'cliima']) && fotoMatch.cli_ima) {
            baseAtualizado.cli_ima = fotoMatch.cli_ima;
          }
          if (!getFotoPathExato(r, ['foto_doc_f', 'fotodocf']) && fotoMatch.docF) {
            baseAtualizado['Foto Doc F'] = fotoMatch.docF;
          }
          if (!getFotoPathExato(r, ['foto_doc_v', 'fotodocv']) && fotoMatch.docV) {
            baseAtualizado['Foto Doc V'] = fotoMatch.docV;
          }
        }
        if (docMatch || admMatch) {
          baseAtualizado.Convocado = true;
          baseAtualizado.Secretaria = getStr(r, ['secretaria']) || docMatch?.secretaria || '';
          baseAtualizado['ProcessoSolicitação'] =
            getStr(r, ['processosolicitacao', 'processo_solicitacao']) || docMatch?.processo || '';
          baseAtualizado.NumeracaoConvocacao = docMatch?.numeracao || '';
          baseAtualizado.DataUltimaConvocacao = docMatch?.data || admMatch?.data || '';
          baseAtualizado.EventoComparecimento = admMatch?.data
            ? `Comparecimento em ${admMatch.data.split('-').reverse().join('/')}`
            : docMatch?.data
              ? `Convocado em ${docMatch.data.split('-').reverse().join('/')}`
              : '';
        }
        return baseAtualizado;
      });
      return {
        ...tbl,
        columns: Array.from(
          new Set([
            ...tbl.columns,
            'Convocado',
            'NumeracaoConvocacao',
            'DataUltimaConvocacao',
            'EventoComparecimento',
            'cli_ima',
            'Foto Doc F',
            'Foto Doc V',
          ])
        ),
        rows,
      };
    }

    // 2. Expande Solicitacoes com seus itens de DetalhesSolicitacao
    if (n === 'solicitacoes' && detalhesPorCod.size > 0) {
      const expanded: Record<string, string | number | boolean | null>[] = [];
      for (const raw of tbl.rows) {
        const r = normalizarRow(raw);
        const cod = getStr(r, ['codigo']);
        const itens = cod ? detalhesPorCod.get(cod) : undefined;
        if (!itens || itens.length === 0) {
          expanded.push(raw);
        } else {
          for (const it of itens) {
            expanded.push({
              ...raw,
              Cargo: it.cargo,
              Quantidade: it.qtd,
              Processo: getStr(r, ['processo']) || it.processo || '',
            });
          }
        }
      }
      return {
        ...tbl,
        rowCount: expanded.length,
        columns: Array.from(new Set([...tbl.columns, 'Cargo', 'Quantidade'])),
        rows: expanded,
      };
    }

    return tbl;
  });
}

// =============================================================================
// 4. MAPEAMENTO + DEDUPLICAÇÃO INTERNA POR DESTINO (100% FIRESTORE RULES)
// =============================================================================

export function mapearTabelaAccdb(
  table: AccdbRawTable,
  destino: DestinoAccdb,
  editalPadrao = 'MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO'
): PreviaTabelaAccdb {
  if (destino === 'ignorar') {
    return {
      tableName: table.name,
      destino,
      totalBruto: table.rows.length,
      validosUnicos: 0,
      duplicadosInternos: 0,
      invalidos: 0,
      errosAmostra: [],
      registros: [],
    };
  }

  const dedupMap = new Map<string, RegistroMapeadoAccdb>();
  let duplicadosInternos = 0;
  let invalidos = 0;
  const errosAmostra: ErroLinhaAccdb[] = [];

  const registrarErro = (linha: number, motivo: string) => {
    invalidos++;
    if (errosAmostra.length < 25) {
      errosAmostra.push({ linha, motivo });
    }
  };

  const adicionarUnico = (reg: RegistroMapeadoAccdb) => {
    if (dedupMap.has(reg.id)) {
      duplicadosInternos++;
    }
    dedupMap.set(reg.id, reg);
  };

  table.rows.forEach((rawRow, idx) => {
    const linha = idx + 1;
    const r = normalizarRow(rawRow);
    const legacyId = getStr(r, ['id', 'codigo', 'cod', 'id_estagiario', 'id_apenado', 'id_candidato', 'id_cargo']);

    if (destino === 'cargos_vagas') {
      const nome = getStr(r, ['cargo', 'nome', 'denominacao', 'cargo_nome', 'descricao']);
      if (nome.length < 2) {
        registrarErro(linha, 'Nome do cargo ausente');
        return;
      }
      const codigo = getStr(r, ['codigo', 'cod', 'lei', 'sigla']) || `CG-${slugSeguro(nome, 16).toUpperCase()}`;
      const totalVagas = Math.max(0, Math.min(100000, Math.round(getNum(r, ['total', 'total_vagas', 'vagas', 'qtd_vagas', 'vagas_criadas'], 0))));
      const vagasOcupadas = Math.max(0, Math.min(100000, Math.round(getNum(r, ['ocupados', 'vagas_ocupadas', 'ocupadas', 'providos'], 0))));
      let salario = getNum(
        r,
        [
          'salario_base',
          'salariobase',
          'salario',
          'sal_base',
          'sal_estat',
          'vencimento_base',
          'vencimentobase',
          'vencimento',
          'vencimentos',
          'remuneracao',
          'remuneracao_base',
          'valor_salario',
          'piso_salarial',
          'sal',
        ],
        -1
      );
      if (salario < 0) {
        for (const [k, v] of Object.entries(r)) {
          if (
            (k.includes('salario') || k.includes('vencimento') || k.includes('remunerac') || k.startsWith('sal_')) &&
            !k.includes('data') &&
            !k.startsWith('dt_') &&
            !k.includes('obs')
          ) {
            const parsed = parseMoedaAccdb(v);
            if (parsed !== null && parsed > 0) {
              salario = parsed;
              break;
            }
          }
        }
      }
      const ch = Math.round(getNum(r, ['carga_horaria', 'cargahoraria', 'carga_horaria_semanal', 'ch', 'horas_semanais'], 0));

      const id = idDeterministico('cargo', nome);
      adicionarUnico({
        id,
        legacyId,
        payload: limparCamposVazios({
          codigo: codigo.slice(0, 40),
          nome: nome.slice(0, 180),
          totalVagas,
          vagasOcupadas,
          nivelEscolaridade: getStr(r, ['escolaridade', 'nivel', 'formacao']).slice(0, 80) || undefined,
          regime: 'estatutario',
          cargaHorariaSemanal: ch >= 1 && ch <= 60 ? ch : undefined,
          salarioBase: salario > 0 && salario <= 1000000 ? arredondar2(salario) : undefined,
          ativo: true,
        }),
      });
      return;
    }

    if (destino === 'tutores') {
      const nome = getStr(r, ['nome', 'tutor', 'nome_tutor', 'supervisor']).replace(/\s+/g, ' ').trim();
      if (nome.length < 2 || /^[.\-_/]+$/.test(nome)) {
        registrarErro(linha, 'Nome do tutor ausente ou inválido');
        return;
      }
      const setor = getStr(r, ['local', 'setor', 'unidade', 'lotacao']).replace(/\s+/g, ' ').trim();
      const secretaria =
        getStr(r, ['secretaria', 'orgao']).replace(/\s+/g, ' ').trim() || setor || 'Administração';
      const matricula = getStr(r, ['matricula', 'mat']);
      const codigoLegado = getStr(r, ['codigo', 'cod', 'cod_tutor', 'id_tutor']) || legacyId || '';
      const cpfRaw = getStr(r, ['cpf_tutor', 'cpftutor', 'cpf']);
      const cpfDigits = limparDocumento(cpfRaw);
      const cpf = cpfDigits.length >= 10 ? cpfDigits.padStart(11, '0').slice(0, 11) : '';
      const emailLimpo = getStr(r, ['email', 'e_mail'])
        .replace(/^mailto:/i, '')
        .replace(/\s+/g, '')
        .trim();
      const id = cpf
        ? `tut_${cpf}`
        : idDeterministico('tut', matricula || nome, secretaria);
      adicionarUnico({
        id,
        legacyId: codigoLegado || legacyId,
        payload: limparCamposVazios({
          codigoLegado: codigoLegado.slice(0, 40) || undefined,
          nome: nome.slice(0, 160),
          cpf: cpf || undefined,
          cpfMascarado: cpf ? mascararCPF(cpf) : undefined,
          matricula: matricula.slice(0, 40) || undefined,
          cargo: getStr(r, ['cargo', 'funcao']).replace(/\s+/g, ' ').trim().slice(0, 140) || undefined,
          formacao: getStr(r, ['formacao', 'curso', 'graduacao']).replace(/\s+/g, ' ').trim().slice(0, 160) || undefined,
          registroConselho: getStr(r, ['conselho', 'registro', 'registro_conselho']).replace(/\s+/g, ' ').trim().slice(0, 60) || undefined,
          secretaria: secretaria.slice(0, 160),
          setor: setor.slice(0, 180) || undefined,
          email: emailLimpo.slice(0, 180) || undefined,
          telefone: getStr(r, ['telefone', 'celular', 'fone']).replace(/\s+/g, ' ').trim().slice(0, 40) || undefined,
          atividades1: getStr(r, ['atividades1', 'atividade1', 'atividade_1']).replace(/\s+/g, ' ').trim().slice(0, 500) || undefined,
          atividades2: getStr(r, ['atividades2', 'atividade2', 'atividade_2']).replace(/\s+/g, ' ').trim().slice(0, 500) || undefined,
          atividades3: getStr(r, ['atividades3', 'atividade3', 'atividade_3']).replace(/\s+/g, ' ').trim().slice(0, 500) || undefined,
          ativo: true,
        }),
      });
      return;
    }

    if (destino === 'candidatos') {
      const nome = getStr(r, ['nome', 'candidato', 'nome_completo', 'concursado']);
      const cpfRaw = getStr(r, ['cpf', 'cpf_candidato', 'documento']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');
      const cargoNome = getStr(r, ['cargo', 'cargo_nome', 'funcao', 'vaga']);
      const editalCodigo = getStr(r, ['edital', 'concurso', 'edital_codigo', 'processo_seletivo']) || editalPadrao;

      if (nome.length < 2) {
        registrarErro(linha, 'Nome ausente');
        return;
      }
      if (!validarCPF(cpf)) {
        registrarErro(linha, `CPF inválido (${cpfRaw || 'vazio'}) — ${nome}`);
        return;
      }
      if (cargoNome.length < 2) {
        registrarErro(linha, `Cargo ausente — ${nome}`);
        return;
      }

      const secretariaDestino = getStr(r, ['secretariadestino', 'secretaria_destino', 'secretaria', 'lotacao']);
      const processoSolicitacao = getStr(r, ['processosolicitacao', 'processo_solicitacao', 'processo', 'protocolo']);
      const processoAdmissao = getStr(r, ['processoadmissao', 'processo_admissao']);
      const corresp = getStr(r, ['correspondenciaenviada', 'correspondencia_enviada']);
      const numConv = getStr(r, ['numeracaoconvocacao', 'numeracao_convocacao', 'numeracao', 'num_convocacao']);
      const eventoComp = getStr(r, ['eventocomparecimento', 'evento_comparecimento', 'evento', 'data_comparecimento']);
      const statusLeg = getStr(r, ['statusconsolidado', 'status_consolidado', 'status']).toLowerCase();
      const desistente = getBool(r, ['desistente'], false) || statusLeg.includes('desist');
      const reclassStr = getStr(r, ['reclassificado']);
      const reclassificado =
        Boolean(reclassStr) && !['nao', 'não', '0', 'false', 'n'].includes(reclassStr.toLowerCase());

      let compareceu = getBool(r, ['compareceu', 'selecao109'], false);
      let naoCompareceu = getBool(r, ['nao_compareceu', 'naocompareceu', 'ausente', 'selecao111'], false);
      let documentacaoOk = getBool(r, ['documentacaook', 'documentacao_ok', 'documentacao', 'doc_ok'], false);

      // Aplica invariante de exclusividade mútua (Seleção111_AfterUpdate)
      if (naoCompareceu && (compareceu || documentacaoOk)) {
        naoCompareceu = false;
      }

      const convocadoExplicito = getBool(r, ['convocado', 'foi_convocado'], false);
      const temSinalConv =
        convocadoExplicito ||
        compareceu ||
        documentacaoOk ||
        naoCompareceu ||
        desistente ||
        Boolean(secretariaDestino) ||
        Boolean(processoSolicitacao) ||
        Boolean(processoAdmissao) ||
        Boolean(corresp) ||
        Boolean(numConv) ||
        Boolean(eventoComp) ||
        statusLeg.includes('convoc') ||
        statusLeg.includes('emposs');

      const posAmpla = Math.round(getNum(r, ['posicaoampla', 'posicao_ampla', 'posicao', 'classificacao', 'class', 'ordem'], 0));
      const posCota = Math.round(getNum(r, ['posicaocotaracial', 'posicao_cota_racial', 'class_cota_racial', 'cota_racial', 'cota'], 0));
      const posPcd = Math.round(getNum(r, ['posicaopcd', 'posicao_pcd', 'class_pcd', 'pcd'], 0));
      const nota = getNum(r, ['notafinal', 'nota_final', 'nota', 'pontuacao', 'pontos'], -1);

      const status = desistente
        ? 'desistente'
        : naoCompareceu
          ? 'nao_compareceu'
          : reclassificado
            ? 'reclassificado'
            : statusLeg.includes('emposs') || (Boolean(processoAdmissao) && documentacaoOk)
              ? 'empossado'
              : documentacaoOk
                ? 'apto_posse'
                : compareceu
                  ? 'compareceu'
                  : temSinalConv
                    ? 'convocado'
                    : 'habilitado';

      const convocado = status === 'habilitado' || status === 'reclassificado' ? false : temSinalConv;

      const tipoRaw = getStr(r, ['tipo_convocacao', 'tipo']).toLowerCase();
      const tipoConvocacao = !convocado
        ? 'nao_convocado'
        : tipoRaw.includes('temp')
          ? 'temporaria'
          : 'efetiva';

      // Monta endereço completo combinando rua, número, bairro, município, UF e CEP
      const endFull =
        getStr(r, ['enderecocompleto', 'endereco_completo']) ||
        [
          getStr(r, ['endereco', 'logradouro', 'residencia']),
          getStr(r, ['num']),
          getStr(r, ['complemento']),
          getStr(r, ['bairro']),
          getStr(r, ['municipio', 'cidade']),
          getStr(r, ['uf']),
          getStr(r, ['cep']) ? `CEP: ${getStr(r, ['cep'])}` : '',
        ]
          .filter(Boolean)
          .join(', ');

      const cel = getStr(r, ['cel', 'celular', 'whatsapp']);
      const tel = getStr(r, ['tel', 'telefone', 'fone']);
      const telefoneFinal = cel && tel && cel !== tel ? `${cel} / ${tel}` : cel || tel;

      const obsParts = [
        getStr(r, ['obs', 'observacao', 'observacoes']),
        processoAdmissao ? `Proc. Admissão: ${processoAdmissao}` : '',
        corresp ? `Correspondência: ${corresp}` : '',
      ].filter(Boolean);

      const id = idDeterministico('cand', cpf, editalCodigo, cargoNome);
      adicionarUnico({
        id,
        legacyId,
        payload: limparCamposVazios({
          editalCodigo: editalCodigo.slice(0, 160),
          inscricao: getStr(r, ['inscricao', 'inscricao_completa', 'num_inscricao', 'insc']).slice(0, 40) || undefined,
          nome: nome.slice(0, 180),
          cpf,
          cpfMascarado: mascararCPF(cpf),
          rg: getStr(r, ['rg', 'identidade', 'ident']).slice(0, 30) || undefined,
          dataNascimento: getIsoDate(r, ['datanascimento', 'data_nascimento', 'nascimento', 'nasc', 'dt_nasc']).slice(0, 10) || undefined,
          sexo: getStr(r, ['sexo', 'genero']).slice(0, 20) || undefined,
          email: getStr(r, ['email', 'e_mail']).slice(0, 180) || undefined,
          telefone: telefoneFinal.slice(0, 40) || undefined,
          endereco: endFull.slice(0, 300) || undefined,
          cargoNome: cargoNome.slice(0, 180),
          posicaoAmpla: posAmpla > 0 && posAmpla <= 1000000 ? posAmpla : undefined,
          posicaoCotaRacial: posCota > 0 && posCota <= 1000000 ? posCota : undefined,
          posicaoPcd: posPcd > 0 && posPcd <= 1000000 ? posPcd : undefined,
          notaFinal: nota >= 0 && nota <= 10000 ? arredondar2(nota) : undefined,
          status,
          convocado,
          compareceu,
          naoCompareceu,
          documentacaoOk,
          tipoConvocacao,
          processoSolicitacao: processoSolicitacao.slice(0, 80) || undefined,
          seiNup: (getStr(r, ['sei', 'sei_nup', 'nup']) || processoSolicitacao).slice(0, 60) || undefined,
          secretariaDestino: secretariaDestino.slice(0, 160) || undefined,
          numeracaoConvocacao: numConv.slice(0, 60) || undefined,
          eventoComparecimento: eventoComp.slice(0, 120) || undefined,
          observacoes: obsParts.join(' | ').slice(0, 2000) || undefined,
          fotoArquivo:
            getFotoPathExato(r, [
              'cli_ima',
              'cliima',
              'fotoarquivo',
              'foto_arquivo',
              'caminho_foto',
              'link_foto',
              'foto_3x4',
              'imagem',
              'foto',
            ]) || undefined,
          fotoDocFrente:
            getFotoPathExato(r, [
              'foto_doc_f',
              'fotodocf',
              'fotodocfrente',
              'foto_doc_frente',
              'doc_frente',
              'docfrente',
              'rg_frente',
            ]) || undefined,
          fotoDocVerso:
            getFotoPathExato(r, [
              'foto_doc_v',
              'fotodocv',
              'fotodocverso',
              'foto_doc_verso',
              'doc_verso',
              'docverso',
              'rg_verso',
            ]) || undefined,
        }),
      });
      return;
    }

    if (destino === 'estagiarios') {
      const nome = getStr(r, ['nome', 'estagiario', 'nome_completo']);
      const cpfRaw = getStr(r, ['cpf', 'cpf_estagiario']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');

      if (nome.length < 2) {
        registrarErro(linha, 'Nome do estagiário ausente');
        return;
      }
      if (!validarCPF(cpf)) {
        registrarErro(linha, `CPF inválido (${cpfRaw || 'vazio'}) — ${nome}`);
        return;
      }

      const secretaria = getStr(r, ['secretaria', 'lotacao', 'orgao']) || 'Administração';
      const nivelRaw = getStr(r, ['nivel', 'escolaridade']).toLowerCase();
      const nivel = nivelRaw.includes('pos')
        ? 'pos_graduacao'
        : nivelRaw.includes('tec')
          ? 'tecnico'
          : nivelRaw.includes('med')
            ? 'medio'
            : 'superior';

      const statusRaw = getStr(r, ['status', 'situacao']).toLowerCase();
      const desligadoBool = getBool(r, ['desligado', 'inativo'], false);
      const status =
        desligadoBool || statusRaw.includes('deslig') || statusRaw.includes('encerr') || statusRaw.includes('inativ')
          ? 'desligado'
          : statusRaw.includes('susp')
            ? 'suspenso'
            : 'ativo';

      const remRaw = getStr(r, [
        'regime',
        'remuneracao',
        'tipo_remuneracao',
        'tiporenumeracao',
        'tiporemuneracao',
        'modalidade',
      ]).toLowerCase();
      const tipoRemuneracao =
        remRaw.includes('nao') || remRaw.includes('não') || remRaw.includes('obrig')
          ? 'nao_remunerado'
          : 'remunerado';

      const id = `est_${cpf}`;
      adicionarUnico({
        id,
        legacyId,
        parentCpf: cpf,
        parentName: nome,
        payload: limparCamposVazios({
          codigoLegado: legacyId || undefined,
          nome: nome.slice(0, 180),
          cpf,
          cpfMascarado: mascararCPF(cpf),
          rg: getStr(r, ['rg', 'identidade']).slice(0, 30) || undefined,
          dataNascimento:
            getIsoDate(r, [
              'datanascimento',
              'data_nascimento',
              'data_de_nascimento',
              'dtnascimento',
              'dt_nascimento',
              'dtnasc',
              'dt_nasc',
              'nascimento',
              'nasc',
            ]).slice(0, 10) || undefined,
          sexo: getStr(r, ['sexo', 'genero']).slice(0, 30) || undefined,
          pcd: getBool(r, ['pcd', 'deficiente', 'deficiencia', 'portador'], false),
          email: getStr(r, ['email', 'e_mail']).slice(0, 180) || undefined,
          telefone: getStr(r, ['telefone', 'celular', 'fone']).slice(0, 40) || undefined,
          endereco: getStr(r, ['endereco', 'logradouro']).slice(0, 300) || undefined,
          curso: getStr(r, ['curso', 'formacao']).slice(0, 160) || undefined,
          instituicaoEnsino:
            getStr(r, [
              'instituicaoensino',
              'instituicao_ensino',
              'instituicao',
              'polo',
              'faculdade',
              'escola',
              'universidade',
            ]).slice(0, 180) || undefined,
          nivel,
          periodo: getStr(r, ['periodo', 'semestre', 'modulo']).slice(0, 60) || undefined,
          turno: getStr(r, ['turno', 'horario']).slice(0, 40) || undefined,
          secretaria: secretaria.slice(0, 160),
          setor:
            getStr(r, ['setor', 'localestagio', 'local_estagio', 'unidade', 'departamento']).slice(
              0,
              160
            ) || undefined,
          tutorNome:
            getStr(r, ['tutornome', 'tutor_nome', 'tutor', 'supervisor', 'nome_tutor']).slice(
              0,
              160
            ) || undefined,
          tipoRemuneracao,
          status,
          matriculaFolha:
            getStr(r, ['matriculafolha', 'matricula_folha', 'matriculadp', 'matricula_dp', 'matricula']).slice(
              0,
              40
            ) || undefined,
          inscricaoCiee:
            getStr(r, ['inscricaociee', 'inscricao_ciee', 'ciee']).slice(0, 60) || undefined,
          contaBanco:
            getStr(r, ['contabanco', 'conta_banco', 'contabancaria', 'conta_bancaria']).slice(
              0,
              80
            ) || undefined,
          ultimaFolhaPonto:
            getIsoDate(r, ['ultimafolhaponto', 'ultima_folha_ponto', 'ultimafolha']).slice(0, 10) ||
            getStr(r, ['ultimafolhaponto', 'ultima_folha_ponto']).slice(0, 40) ||
            undefined,
          fotoEstagiario:
            getStr(r, ['fotoestagiario', 'foto_estagiario', 'foto']).slice(0, 260) || undefined,
          mesesAcumuladosCnpj: Math.min(
            120,
            Math.max(0, arredondar2(getNum(r, ['meses', 'meses_acumulados', 'prazo_total'], 0)))
          ),
          seiNup: getStr(r, ['sei', 'sei_nup', 'seinup', 'processo']).slice(0, 60) || undefined,
          observacoes: getStr(r, ['observacoes', 'observacao', 'obs']).slice(0, 2000) || undefined,
        }),
      });
      return;
    }

    if (destino === 'contratos_estagio') {
      const cpfRaw = getStr(r, ['cpf', 'cpf_estagiario']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');
      const parentLegacyId = getStr(r, ['id_estagiario', 'idestagiario', 'cod_estagiario', 'estagiario_id', 'codigo_estagiario']);
      const parentName = getStr(r, ['nome', 'estagiario', 'nome_estagiario']);

      if (!validarCPF(cpf) && !parentLegacyId && !parentName) {
        registrarErro(linha, 'Contrato sem vínculo de estagiário (CPF, ID ou Nome)');
        return;
      }

      const dataInicio = getIsoDate(r, ['data_inicio', 'dt_inicio', 'dtinicio', 'inicio'], hojeISO());
      const dataFinal = getIsoDate(r, ['data_final', 'dt_final', 'dtfinal', 'termino', 'fim'], dataInicio);
      const numeroContrato =
        getStr(r, [
          'numero_contrato',
          'numerocontrato',
          'contrato',
          'num_contrato',
          'numcontrato',
          'n_contrato',
          'ncontrato',
          'nr_contrato',
          'nrcontrato',
          'numero_termo',
          'numerotermo',
          'termo',
          'termo_compromisso',
          'termocompromisso',
          'tce',
          'numero_tce',
          'numerotce',
          'num_tce',
          'numtce',
          'contrato_ciee',
          'contratociee',
          'cod_contrato',
          'codcontrato',
          'id_contrato',
          'idcontrato',
          'numero',
          'num',
          'nro',
        ]) || `TCE-${dataInicio.slice(0, 7)}-${linha}`;

      const prazo = Math.min(60, Math.max(0, calcularPrazoMesesContrato(dataInicio, dataFinal)));
      const tipoRaw = getStr(r, ['tipo', 'tipo_contrato']).toLowerCase();
      const tipoContrato = tipoRaw.includes('adit')
        ? 'aditivo'
        : tipoRaw.includes('renov')
          ? 'renovacao'
          : 'inicial';

      const id = idDeterministico('ctr', numeroContrato, dataInicio, dataFinal);
      adicionarUnico({
        id,
        parentCpf: validarCPF(cpf) ? cpf : undefined,
        parentLegacyId: parentLegacyId || undefined,
        parentName: parentName || undefined,
        payload: limparCamposVazios({
          numeroContrato: numeroContrato.slice(0, 60),
          tipoContrato,
          dataInicio,
          dataFinal,
          prazoMeses: prazo,
          valorBolsa: arredondar2(
            Math.max(0, getNum(r, ['valor_bolsa', 'bolsa'], PARAMETROS_ESTAGIO_PADRAO.valorBolsa))
          ),
          valorTransporte: arredondar2(
            Math.max(0, getNum(r, ['valor_transporte', 'transporte', 'vale_transporte'], PARAMETROS_ESTAGIO_PADRAO.valorTransporte))
          ),
          valorTaxaCiee: arredondar2(
            Math.max(0, getNum(r, ['taxa_ciee', 'valor_taxa_ciee', 'taxa'], PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee))
          ),
          regime: 'remunerado',
          ativo: dataFinal >= hojeISO(),
          seiNup: getStr(r, ['sei', 'sei_nup', 'processo']).slice(0, 60) || undefined,
        }),
      });
      return;
    }

    if (destino === 'oportunidades_estagio') {
      const titulo = getStr(r, ['titulo', 'oportunidade', 'vaga', 'curso', 'descricao']);
      if (titulo.length < 2) {
        registrarErro(linha, 'Título da oportunidade ausente');
        return;
      }
      const secretaria = getStr(r, ['secretaria', 'lotacao', 'setor']) || 'Administração';
      const codigoCiee = getStr(r, ['codigo', 'codigo_ciee', 'cod_ciee']);
      const id = idDeterministico('opo', codigoCiee || titulo, secretaria);
      adicionarUnico({
        id,
        payload: limparCamposVazios({
          codigoCiee: codigoCiee.slice(0, 60) || undefined,
          titulo: titulo.slice(0, 160),
          secretaria: secretaria.slice(0, 160),
          cursoRequerido: getStr(r, ['curso', 'curso_requerido', 'area']).slice(0, 160) || undefined,
          vagas: Math.max(0, Math.min(500, Math.round(getNum(r, ['vagas', 'quantidade', 'qtd'], 1)))),
          status: 'aberta',
        }),
      });
      return;
    }

    if (destino === 'apenados') {
      const nome = getStr(r, ['nome', 'apenado', 'prestador', 'nome_completo']);
      const cpfRaw = getStr(r, ['cpf']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');
      const processoJudicial = getStr(r, ['processo', 'processo_judicial', 'num_processo', 'autos']);

      if (nome.length < 2) {
        registrarErro(linha, 'Nome do apenado ausente');
        return;
      }
      if (!validarCPF(cpf)) {
        registrarErro(linha, `CPF inválido (${cpfRaw || 'vazio'}) — ${nome}`);
        return;
      }
      if (!processoJudicial) {
        registrarErro(linha, `Processo judicial ausente — ${nome}`);
        return;
      }

      const dataInicio = getIsoDate(r, ['dt_inicio', 'dtinicio', 'data_inicio', 'inicio'], hojeISO());
      const tempoPenaDias = Math.max(0, Math.min(10000, Math.round(getNum(r, ['tempo_da_pena', 'tempodapena', 'tempo_pena_dias', 'dias_pena', 'prazo_dias'], 180))));
      const dataFinalPrevista =
        getIsoDate(r, ['dt_final', 'dtfinal', 'data_final', 'data_final_prevista']) ||
        calcularDataFinalPena(dataInicio, tempoPenaDias);
      const cargaTotal = Math.max(0, Math.min(50000, arredondar2(getNum(r, ['carga_horaria', 'horas_pena', 'total_horas', 'carga_horaria_total_pena'], 120))));
      const horasCumpridas = Math.max(0, Math.min(50000, arredondar2(getNum(r, ['horas_cumpridas', 'horas_trabalhadas', 'horas_cumpridas_total'], 0))));

      const stRaw = getStr(r, ['status', 'situacao']).toLowerCase();
      const status = stRaw.includes('conclu') || stRaw.includes('cumpri')
        ? 'concluido'
        : stRaw.includes('devolv')
          ? 'devolvido_tj'
          : stRaw.includes('susp')
            ? 'suspenso'
            : 'ativo';

      const id = idDeterministico('apen', cpf, processoJudicial);
      adicionarUnico({
        id,
        legacyId,
        parentCpf: cpf,
        parentName: nome,
        payload: limparCamposVazios({
          nome: nome.slice(0, 180),
          cpf,
          cpfMascarado: mascararCPF(cpf),
          rg: getStr(r, ['rg', 'identidade']).slice(0, 30) || undefined,
          processoJudicial: processoJudicial.slice(0, 80),
          varaComarca: getStr(r, ['vara', 'comarca', 'vara_comarca']).slice(0, 160) || 'Comarca de Rio Claro / TJ-RJ',
          seiNup: getStr(r, ['sei', 'sei_nup']).slice(0, 60) || undefined,
          secretariaLotacao: getStr(r, ['secretaria', 'secretaria_lotacao']).slice(0, 160) || undefined,
          localLotacao: getStr(r, ['local', 'local_lotacao', 'lotacao', 'unidade']).slice(0, 180) || undefined,
          responsavelLocal: getStr(r, ['responsavel', 'chefia', 'responsavel_local']).slice(0, 160) || undefined,
          dataInicio,
          tempoPenaDias,
          dataFinalPrevista,
          cargaHorariaTotalPena: cargaTotal,
          horasCumpridasTotal: horasCumpridas,
          status,
          telefone: getStr(r, ['telefone', 'celular', 'fone']).slice(0, 40) || undefined,
          endereco: getStr(r, ['endereco', 'logradouro']).slice(0, 300) || undefined,
          observacoes: getStr(r, ['obs', 'observacoes']).slice(0, 2000) || undefined,
        }),
      });
      return;
    }

    if (destino === 'frequencias_apenados') {
      const cpfRaw = getStr(r, ['cpf']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');
      const parentLegacyId = getStr(r, ['id_apenado', 'idapenado', 'cod_apenado', 'apenado_id']);
      const parentName = getStr(r, ['nome', 'apenado', 'prestador']);

      if (!validarCPF(cpf) && !parentLegacyId && !parentName) {
        registrarErro(linha, 'Frequência sem vínculo de apenado (CPF, ID ou Nome)');
        return;
      }

      const ano = Math.round(getNum(r, ['ano'], new Date().getFullYear()));
      const mes = Math.round(getNum(r, ['mes'], 1));
      if (ano < 2010 || ano > 2100 || mes < 1 || mes > 12) {
        registrarErro(linha, `Competência inválida (${mes}/${ano})`);
        return;
      }
      const competencia = `${ano}-${String(mes).padStart(2, '0')}`;
      const horas = Math.min(300, Math.max(0, arredondar2(getNum(r, ['horas', 'horas_trabalhadas', 'horas_cumpridas', 'qtd_horas'], 0))));
      const dias = Math.min(31, Math.max(0, Math.round(getNum(r, ['dias', 'dias_trabalhados', 'qt_dias', 'qtd_dias', 'qt_dias_trabalhados'], 0))));
      const faltas = Math.min(31, Math.max(0, Math.round(getNum(r, ['faltas', 'ausencias'], 0))));

      const id = `freq_${ano}_${String(mes).padStart(2, '0')}`;
      adicionarUnico({
        id: `${id}__${validarCPF(cpf) ? cpf : parentLegacyId || slugSeguro(parentName)}`,
        parentCpf: validarCPF(cpf) ? cpf : undefined,
        parentLegacyId: parentLegacyId || undefined,
        parentName: parentName || undefined,
        payload: limparCamposVazios({
          competencia,
          ano,
          mes,
          horasTrabalhadas: horas,
          diasTrabalhados: dias > 0 ? dias : undefined,
          faltas,
          conferido: true,
          observacoes: getStr(r, ['obs', 'observacoes']).slice(0, 600) || undefined,
        }),
      });
      return;
    }

    if (destino === 'solicitacoes') {
      const secretaria = getStr(r, ['secretaria', 'orgao', 'solicitante_secretaria']) || 'Secretaria Municipal';
      const protocolo =
        getStr(r, ['protocolo', 'processo', 'numero', 'num_processo', 'sei']) || `SOL-ACC-${linha}`;
      const dataSolicitacao = getIsoDate(r, ['data', 'data_solicitacao', 'dt_solicitacao'], hojeISO());
      const cargoNome = getStr(r, ['cargo', 'cargo_nome', 'funcao']);
      const qtd = Math.max(1, Math.min(5000, Math.round(getNum(r, ['quantidade', 'qtd', 'vagas', 'total'], 1))));

      const id = idDeterministico('sol', protocolo, secretaria, dataSolicitacao);
      const itemId = cargoNome ? idDeterministico('item', cargoNome) : undefined;
      const itensFilhos =
        cargoNome.length >= 2 && itemId
          ? [
              {
                id: itemId,
                payload: {
                  solicitacaoId: id,
                  cargoId: idDeterministico('cargo', cargoNome),
                  cargoNome: cargoNome.slice(0, 180),
                  quantidadeSolicitada: qtd,
                  quantidadeAtendida: 0,
                  tipoProvimento: 'efetivo',
                },
              },
            ]
          : [];

      const existingSol = dedupMap.get(id);
      if (existingSol) {
        duplicadosInternos++;
        if (itensFilhos.length > 0) {
          const prevItens = existingSol.itensFilhos ?? [];
          if (!prevItens.some((it) => it.id === itensFilhos[0].id)) {
            prevItens.push(itensFilhos[0]);
            existingSol.itensFilhos = prevItens;
            existingSol.payload.totalSolicitado = prevItens.reduce(
              (acc, it) => acc + Number(it.payload.quantidadeSolicitada || 0),
              0
            );
          }
        }
        return;
      }

      adicionarUnico({
        id,
        itensFilhos,
        payload: limparCamposVazios({
          protocolo: protocolo.slice(0, 60),
          seiNup: getStr(r, ['sei', 'sei_nup', 'nup']).slice(0, 60) || undefined,
          secretaria: secretaria.slice(0, 160),
          solicitante: getStr(r, ['solicitante', 'responsavel', 'secretario']).slice(0, 160) || undefined,
          justificativa: getStr(r, ['justificativa', 'motivo', 'obs', 'assunto']).slice(0, 2000) || undefined,
          dataSolicitacao,
          status: 'aberta',
          totalSolicitado: qtd,
        }),
      });
      return;
    }

    if (destino === 'documentos_rh') {
      const tipoDocumento = getStr(r, ['tipo', 'tipo_documento', 'especie', 'documento']) || 'Expediente';
      const assunto = getStr(r, ['assunto', 'objeto', 'descricao', 'titulo', 'candidato']) || `${tipoDocumento} (Migrado Access)`;
      const numero = getStr(r, ['numero', 'num', 'numeracao']);
      const dataEmissao = getIsoDate(r, ['data', 'data_emissao', 'dt_emissao'], hojeISO());
      const ano = Math.min(2100, Math.max(2000, Math.round(getNum(r, ['ano'], Number(dataEmissao.slice(0, 4)) || new Date().getFullYear()))));

      if (tipoDocumento.length < 2 || assunto.length < 2) {
        registrarErro(linha, 'Tipo ou assunto do documento ausente');
        return;
      }

      const id = idDeterministico('docrh', tipoDocumento, numero, String(ano), assunto, dataEmissao);
      adicionarUnico({
        id,
        payload: limparCamposVazios({
          modulo: 'concursos',
          tipoDocumento: tipoDocumento.slice(0, 100),
          numero: numero.slice(0, 40) || undefined,
          ano,
          seiNup: getStr(r, ['sei', 'sei_nup', 'processo']).slice(0, 60) || undefined,
          secretaria: getStr(r, ['secretaria', 'destino']).slice(0, 160) || undefined,
          assunto: assunto.slice(0, 240),
          textoHtml: getStr(r, ['texto', 'corpo', 'conteudo']).slice(0, 40000) || undefined,
          candidatoNome: getStr(r, ['candidato', 'nome']).slice(0, 180) || undefined,
          processoSolicitacao: getStr(r, ['processo', 'protocolo']).slice(0, 80) || undefined,
          editalCodigo: getStr(r, ['edital', 'concurso']).slice(0, 160) || undefined,
          dataEmissao,
          status: 'emitido',
        }),
      });
    }
  });

  return {
    tableName: table.name,
    destino,
    totalBruto: table.rows.length,
    validosUnicos: dedupMap.size,
    duplicadosInternos,
    invalidos,
    errosAmostra,
    registros: Array.from(dedupMap.values()),
  };
}

// =============================================================================
// 5. MOTOR DE MIGRAÇÃO EM LOTE COM DEDUPLICAÇÃO REAL (UPSERT SEM DUPLICAR)
// =============================================================================

async function carregarTodosDocsAccdb(
  colecao: ColecaoGas,
  maxDocs = 25000
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const registros = await gasGetCollection<Record<string, unknown>>(colecao);
  const out: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const r of registros) {
    if (out.length >= maxDocs) break;
    const id = String(r.id || '').trim();
    if (!id) continue;
    out.push({ id, data: r });
  }
  return out;
}

async function gravarColecaoComUpsert(params: {
  colecao: ColecaoGas;
  registros: RegistroMapeadoAccdb[];
  modo: ModoDuplicados;
  uid: string;
}): Promise<{ novos: number; atualizados: number; pulados: number }> {
  const docsExistentes = await carregarTodosDocsAccdb(params.colecao);
  const existentes = new Set<string>();
  const candByNatural = new Map<string, string>();
  const candByFlex = new Map<string, string>();

  docsExistentes.forEach((d) => {
    existentes.add(d.id);
    if (params.colecao === 'candidatos') {
      const data = d.data;
      const cpf = limparDocumento(String(data.cpf || ''));
      const ed = norm(String(data.editalCodigo || ''));
      const cg = norm(String(data.cargoNome || ''));
      if (cpf && cg) {
        if (!candByNatural.has(`${cpf}|${ed}|${cg}`)) candByNatural.set(`${cpf}|${ed}|${cg}`, d.id);
        if (!candByFlex.has(`${cpf}|${cg}`)) candByFlex.set(`${cpf}|${cg}`, d.id);
      }
    }
  });

  let novos = 0;
  let atualizados = 0;
  let pulados = 0;
  const nowIso = new Date().toISOString();
  const ops: GasBatchOperation[] = [];

  for (const reg of params.registros) {
    let targetId = reg.id;
    let jaExiste = existentes.has(reg.id);

    // Reconcilia candidatos importados anteriormente com IDs aleatórios pela chave natural CPF+Edital+Cargo (ou CPF+Cargo)
    if (!jaExiste && params.colecao === 'candidatos') {
      const cpf = limparDocumento(String(reg.payload.cpf || ''));
      const ed = norm(String(reg.payload.editalCodigo || ''));
      const cg = norm(String(reg.payload.cargoNome || ''));
      const matchId = candByNatural.get(`${cpf}|${ed}|${cg}`) ?? candByFlex.get(`${cpf}|${cg}`);
      if (matchId) {
        targetId = matchId;
        jaExiste = true;
      }
    }

    if (jaExiste) {
      if (params.modo === 'atualizar') {
        ops.push({
          colecao: params.colecao,
          id: targetId,
          record: {
            ...reg.payload,
            updatedAt: nowIso,
          },
          merge: true,
        });
        atualizados++;
      } else {
        pulados++;
      }
    } else {
      ops.push({
        colecao: params.colecao,
        id: targetId,
        record: {
          ...reg.payload,
          createdBy: params.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        merge: false,
      });
      existentes.add(targetId);
      novos++;
    }
  }

  if (ops.length > 0) {
    await gasBatchUpsert(ops);
  }

  return { novos, atualizados, pulados };
}

export async function executarMigracaoCompletaAccdb(params: {
  previas: PreviaTabelaAccdb[];
  modoDuplicados: ModoDuplicados;
  onProgress?: (etapa: string) => void;
}): Promise<ResultadoMigracaoAccdb> {
  const user = getCurrentUser();
  if (!user) throw new Error('Faça login para executar a migração.');

  const ativas = params.previas
    .filter((p) => p.destino !== 'ignorar' && p.registros.length > 0)
    .sort((a, b) => DESTINO_ACCDB_META[a.destino].ordem - DESTINO_ACCDB_META[b.destino].ordem);

  const porTabela: ResumoMigracaoTabela[] = [];
  const nowIso = new Date().toISOString();

  // Índices relacionais para vincular tabelas filhas (Contratos -> Estagiários, Frequências -> Apenados)
  const estByLegacyId = new Map<string, string>();
  const estByCpf = new Map<string, string>();
  const estByName = new Map<string, string>();

  const apenByLegacyId = new Map<string, string>();
  const apenByCpf = new Map<string, string>();
  const apenByName = new Map<string, string>();

  // Pré-indexa pais já existentes na planilha
  const precisaIndiceEst = ativas.some((p) => p.destino === 'contratos_estagio');
  if (precisaIndiceEst) {
    const ests = await carregarTodosDocsAccdb('estagiarios');
    ests.forEach((d) => {
      const cpf = String(d.data.cpf || '');
      const nome = String(d.data.nome || '');
      if (cpf) estByCpf.set(limparDocumento(cpf), d.id);
      if (nome) estByName.set(norm(nome), d.id);
    });
  }

  const precisaIndiceApen = ativas.some((p) => p.destino === 'frequencias_apenados');
  if (precisaIndiceApen) {
    const apens = await carregarTodosDocsAccdb('apenados');
    apens.forEach((d) => {
      const cpf = String(d.data.cpf || '');
      const nome = String(d.data.nome || '');
      if (cpf) apenByCpf.set(limparDocumento(cpf), d.id);
      if (nome) apenByName.set(norm(nome), d.id);
    });
  }

  for (const previa of ativas) {
    params.onProgress?.(
      `Migrando "${previa.tableName}" → ${DESTINO_ACCDB_META[previa.destino].label} (${previa.registros.length} registros)...`
    );

    // 1. Coleções de topo padrão
    if (
      previa.destino === 'cargos_vagas' ||
      previa.destino === 'tutores' ||
      previa.destino === 'candidatos' ||
      previa.destino === 'estagiarios' ||
      previa.destino === 'oportunidades_estagio' ||
      previa.destino === 'apenados' ||
      previa.destino === 'documentos_rh'
    ) {
      const res = await gravarColecaoComUpsert({
        colecao: previa.destino as ColecaoGas,
        registros: previa.registros,
        modo: params.modoDuplicados,
        uid: user.uid,
      });

      if (previa.destino === 'estagiarios') {
        for (const r of previa.registros) {
          if (r.legacyId) estByLegacyId.set(r.legacyId, r.id);
          if (r.parentCpf) estByCpf.set(r.parentCpf, r.id);
          if (r.parentName) estByName.set(norm(r.parentName), r.id);
        }
      }
      if (previa.destino === 'apenados') {
        for (const r of previa.registros) {
          if (r.legacyId) apenByLegacyId.set(r.legacyId, r.id);
          if (r.parentCpf) apenByCpf.set(r.parentCpf, r.id);
          if (r.parentName) apenByName.set(norm(r.parentName), r.id);
        }
      }

      porTabela.push({
        tableName: previa.tableName,
        destino: previa.destino,
        novos: res.novos,
        atualizados: res.atualizados,
        pulados: res.pulados,
        orfaosOuErros: previa.invalidos,
      });
      continue;
    }

    // 2. Solicitações + itens (aba solicitacoes_itens)
    if (previa.destino === 'solicitacoes') {
      const res = await gravarColecaoComUpsert({
        colecao: 'solicitacoes',
        registros: previa.registros,
        modo: params.modoDuplicados,
        uid: user.uid,
      });

      const existItensDocs = await carregarTodosDocsAccdb('solicitacoes_itens');
      const existItens = new Set(existItensDocs.map((d) => d.id));
      const itensOps: GasBatchOperation[] = [];

      for (const sol of previa.registros) {
        if (!sol.itensFilhos || sol.itensFilhos.length === 0) continue;
        for (const it of sol.itensFilhos) {
          if (existItens.has(it.id)) {
            if (params.modoDuplicados === 'atualizar') {
              itensOps.push({
                colecao: 'solicitacoes_itens',
                id: it.id,
                record: { ...it.payload, solicitacaoId: sol.id, updatedAt: nowIso },
                merge: true,
              });
            }
          } else {
            itensOps.push({
              colecao: 'solicitacoes_itens',
              id: it.id,
              record: {
                ...it.payload,
                solicitacaoId: sol.id,
                createdBy: user.uid,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
              merge: false,
            });
            existItens.add(it.id);
          }
        }
      }
      if (itensOps.length > 0) await gasBatchUpsert(itensOps);

      porTabela.push({
        tableName: previa.tableName,
        destino: previa.destino,
        novos: res.novos,
        atualizados: res.atualizados,
        pulados: res.pulados,
        orfaosOuErros: previa.invalidos,
      });
      continue;
    }

    // 3. Contratos de Estágio (aba contratos_estagio + recálculo teto 24m)
    if (previa.destino === 'contratos_estagio') {
      let novos = 0;
      let atualizados = 0;
      let pulados = 0;
      let orfaos = previa.invalidos;
      const estAfetados = new Set<string>();

      const existCtrDocs = await carregarTodosDocsAccdb('contratos_estagio');
      const existIds = new Set(existCtrDocs.map((d) => d.id));
      const existByEstPeriodo = new Map<string, string>();
      for (const d of existCtrDocs) {
        const eid = String(d.data.estagiarioId || '');
        const di = String(d.data.dataInicio || '');
        const df = String(d.data.dataFinal || '');
        if (eid && di && df) existByEstPeriodo.set(`${eid}|${di}|${df}`, d.id);
      }
      const ctrOps: GasBatchOperation[] = [];

      for (const r of previa.registros) {
        const parentId =
          (r.parentCpf && estByCpf.get(r.parentCpf)) ||
          (r.parentLegacyId && estByLegacyId.get(r.parentLegacyId)) ||
          (r.parentName && estByName.get(norm(r.parentName))) ||
          undefined;
        if (!parentId) {
          orfaos++;
          continue;
        }
        const payload: Record<string, unknown> = { ...r.payload, estagiarioId: parentId };
        const periodoKey = `${parentId}|${String(payload.dataInicio || '')}|${String(payload.dataFinal || '')}`;
        const existingMatchedId = existIds.has(r.id)
          ? r.id
          : existByEstPeriodo.get(periodoKey);

        if (existingMatchedId) {
          if (params.modoDuplicados === 'atualizar') {
            ctrOps.push({
              colecao: 'contratos_estagio',
              id: existingMatchedId,
              record: { ...payload, updatedAt: nowIso },
              merge: true,
            });
            atualizados++;
            estAfetados.add(parentId);
          } else {
            pulados++;
          }
        } else {
          ctrOps.push({
            colecao: 'contratos_estagio',
            id: r.id,
            record: {
              ...payload,
              createdBy: user.uid,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
            merge: false,
          });
          existIds.add(r.id);
          existByEstPeriodo.set(periodoKey, r.id);
          novos++;
          estAfetados.add(parentId);
        }
      }

      if (ctrOps.length > 0) {
        await gasBatchUpsert(ctrOps);
      }

      // Recalcula mesesAcumuladosCnpj nos estagiários afetados
      if (estAfetados.size > 0) {
        const todosContratos = await carregarTodosDocsAccdb('contratos_estagio');
        const somaPorEst = new Map<string, number>();
        for (const c of todosContratos) {
          const estId = String(c.data.estagiarioId || '');
          if (!estId || !estAfetados.has(estId)) continue;
          somaPorEst.set(estId, (somaPorEst.get(estId) || 0) + Number(c.data.prazoMeses || 0));
        }
        const estUpdates: GasBatchOperation[] = Array.from(estAfetados).map((estId) => ({
          colecao: 'estagiarios',
          id: estId,
          record: {
            mesesAcumuladosCnpj: Math.min(120, arredondar2(somaPorEst.get(estId) || 0)),
            updatedAt: nowIso,
          },
          merge: true,
        }));
        await gasBatchUpsert(estUpdates);
      }

      porTabela.push({
        tableName: previa.tableName,
        destino: previa.destino,
        novos,
        atualizados,
        pulados,
        orfaosOuErros: orfaos,
      });
      continue;
    }

    // 4. Frequências de Apenados (aba apenados_frequencias + recálculo horas)
    if (previa.destino === 'frequencias_apenados') {
      let novos = 0;
      let atualizados = 0;
      let pulados = 0;
      let orfaos = previa.invalidos;
      const apenAfetados = new Set<string>();

      const existFreqDocs = await carregarTodosDocsAccdb('apenados_frequencias');
      const existIds = new Set(existFreqDocs.map((d) => d.id));
      const freqOps: GasBatchOperation[] = [];

      for (const r of previa.registros) {
        const parentId =
          (r.parentCpf && apenByCpf.get(r.parentCpf)) ||
          (r.parentLegacyId && apenByLegacyId.get(r.parentLegacyId)) ||
          (r.parentName && apenByName.get(norm(r.parentName))) ||
          undefined;
        if (!parentId) {
          orfaos++;
          continue;
        }
        const freqDocId = `${parentId}__${r.id.split('__')[0]}`;
        const payload = { ...r.payload, apenadoId: parentId };
        if (existIds.has(freqDocId)) {
          if (params.modoDuplicados === 'atualizar') {
            freqOps.push({
              colecao: 'apenados_frequencias',
              id: freqDocId,
              record: { ...payload, updatedAt: nowIso },
              merge: true,
            });
            atualizados++;
            apenAfetados.add(parentId);
          } else {
            pulados++;
          }
        } else {
          freqOps.push({
            colecao: 'apenados_frequencias',
            id: freqDocId,
            record: {
              ...payload,
              createdBy: user.uid,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
            merge: false,
          });
          existIds.add(freqDocId);
          novos++;
          apenAfetados.add(parentId);
        }
      }

      if (freqOps.length > 0) {
        await gasBatchUpsert(freqOps);
      }

      // Recalcula horasCumpridasTotal nos apenados afetados
      if (apenAfetados.size > 0) {
        const todasFreqs = await carregarTodosDocsAccdb('apenados_frequencias');
        const somaPorApen = new Map<string, number>();
        for (const f of todasFreqs) {
          const apenId = String(f.data.apenadoId || '');
          if (!apenId || !apenAfetados.has(apenId)) continue;
          somaPorApen.set(
            apenId,
            (somaPorApen.get(apenId) || 0) + Number(f.data.horasTrabalhadas || 0)
          );
        }
        const apenUpdates: GasBatchOperation[] = Array.from(apenAfetados).map((apenId) => ({
          colecao: 'apenados',
          id: apenId,
          record: {
            horasCumpridasTotal: Math.min(50000, arredondar2(somaPorApen.get(apenId) || 0)),
            updatedAt: nowIso,
          },
          merge: true,
        }));
        await gasBatchUpsert(apenUpdates);
      }

      porTabela.push({
        tableName: previa.tableName,
        destino: previa.destino,
        novos,
        atualizados,
        pulados,
        orfaosOuErros: orfaos,
      });
    }
  }

  const totalNovos = porTabela.reduce((a, b) => a + b.novos, 0);
  const totalAtualizados = porTabela.reduce((a, b) => a + b.atualizados, 0);
  const totalPulados = porTabela.reduce((a, b) => a + b.pulados, 0);
  const totalOrfaosOuErros = porTabela.reduce((a, b) => a + b.orfaosOuErros, 0);

  clearRepoCache();
  await registrarAuditoriaLGPD({
    acao: 'importar_planilha',
    entidade: 'accdb_migration',
    resumo: `Migração Access (.accdb): ${porTabela.length} tabela(s) · ${totalNovos} novos, ${totalAtualizados} atualizados, ${totalPulados} pulados.`,
  });

  return {
    totalNovos,
    totalAtualizados,
    totalPulados,
    totalOrfaosOuErros,
    porTabela,
  };
}
