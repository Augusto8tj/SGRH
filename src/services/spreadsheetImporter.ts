import * as XLSX from 'xlsx';
import {
  gasBatchDelete,
  gasBatchUpsert,
  gasGetCollection,
  getCurrentUser,
  type ColecaoGas,
  type GasBatchOperation,
} from './gasApi.ts';
import type {
  Estagiario,
  StatusApenado,
  StatusCandidato,
  StatusSolicitacao,
  TipoDocumentoApenado,
  TutorEstagio,
} from '../types/database.ts';
import {
  arredondar2,
  calcularDataFinalPena,
  calcularPrazoMesesContrato,
  formatarDataBR,
  formatarMoedaBRL,
  hojeISO,
  inferirSituacaoPorObservacoesApenado,
  limparDocumento,
  mascararCPF,
  PARAMETROS_ESTAGIO_PADRAO,
  validarCPF,
} from './domainRules.ts';
import { invalidateRepoCache, registrarAuditoriaLGPD } from './rhRepository.ts';
import { diagnosticarAnoCandidato } from './databaseSanitizer.ts';
import {
  normalizarNivelEstagio,
  normalizarRegimeEstagio,
  normalizarStatusEstagiario,
  resolverSecretariaCanonica,
} from './estagiosNormalizer.ts';

export type DestinoImportacao =
  | 'candidatos'
  | 'solicitacoes'
  | 'cargos_vagas'
  | 'estagiarios'
  | 'contratos_estagio'
  | 'tutores'
  | 'apenados'
  | 'apenados_documentos';

export type ModoSincronizacaoPlanilha =
  | 'completar_e_corrigir'
  | 'sobrescrever_tudo'
  | 'apenas_novos';

export type AcaoLinhaSync = 'novo' | 'atualizar' | 'identico' | 'invalido';

export interface DiffCampoImportacao {
  campo: string;
  antes: string;
  depois: string;
}

export interface ItemProcessoPlanilha {
  id: string;
  cargoId: string;
  cargoNome: string;
  quantidadeSolicitada: number;
  quantidadeAtendida: number;
  tipoProvimento: 'efetivo' | 'temporario' | 'processo_seletivo';
  observacao?: string;
}

export interface LinhaValidadaImportacao {
  linha: number;
  valido: boolean;
  erro?: string;
  chaveNatural: string;
  docIdDestino: string;
  acao: AcaoLinhaSync;
  matchPorChaveFlexivel?: boolean;
  duplicatasParaLimparIds?: string[];
  alteracoes: DiffCampoImportacao[];
  dadosMapeados: Record<string, unknown>;
  patchAtualizacao?: Record<string, unknown>;
  itensProcesso?: ItemProcessoPlanilha[];
}

export interface ResultadoPreviaImportacao {
  destino: DestinoImportacao;
  modo: ModoSincronizacaoPlanilha;
  colunasDetectadas: string[];
  totalLinhas: number;
  validas: number;
  invalidas: number;
  duplicadasNoArquivo: number;
  novos: number;
  atualizar: number;
  identicos: number;
  duplicatasNoBanco: number;
  mudancasStatusConvocacao: number;
  descartadosAnoAnterior?: number;
  linhas: LinhaValidadaImportacao[];
}

export interface ResultadoExecucaoImportacao {
  novos: number;
  atualizados: number;
  identicos: number;
  duplicatasRemovidas: number;
  itensProcessoGravados: number;
}

// =============================================================================
// UTILITÁRIOS DE NORMALIZAÇÃO, CHAVE DETERMINÍSTICA E LEITURA DE PLANILHA
// =============================================================================

function normalizarChave(chave: string): string {
  return (chave || '')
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

function slugSeguro(texto: string, maxLen = 26): string {
  return (
    normalizarChave(texto)
      .replace(/_/g, '-')
      .slice(0, maxLen)
      .replace(/^-|-$/g, '') || 'item'
  );
}

function idDeterministico(prefixo: string, ...partes: string[]): string {
  const base = partes.map((p) => (p || '').trim().toLowerCase()).join('|');
  const slug = slugSeguro(partes[0] || '', 24);
  const hash = hashFnv1a(base);
  return `${prefixo}_${slug}_${hash}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

function pegarCampo(rowNorm: Record<string, unknown>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = rowNorm[alias];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

const FLAGS_NAO_CAMINHO_FOTO = new Set([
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
  'n/a',
  'sem foto',
  'nenhuma',
]);

function limparCaminhoFoto(valor: string): string {
  let s = (valor || '').trim().replace(/^["']|["']$/g, '');
  if (!s) return '';

  // Access Hyperlink format: "Texto#\\10.211.1.11\rh\Fotos\arquivo.png#" ou "#caminho#"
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
  if (!s || FLAGS_NAO_CAMINHO_FOTO.has(s.toLowerCase())) return '';
  return s.slice(0, 260);
}

function pegarCaminhoFoto(rowNorm: Record<string, unknown>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = rowNorm[alias];
    if (val === undefined || val === null) continue;
    const limpo = limparCaminhoFoto(String(val));
    if (limpo) return limpo;
  }
  return '';
}

function pareceCaminhoImagem(valor: unknown): boolean {
  if (typeof valor !== 'string') return false;
  const s = valor.trim();
  return /[\\/]/.test(s) || /\.(png|jpe?g|webp|bmp|gif|jfif)$/i.test(s);
}

function parseValorMonetario(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (val === undefined || val === null) return null;
  const raw = String(val).replace(/\u00A0/g, ' ').trim();
  if (!raw) return null;

  // Se houver prefixo monetário (R$, r$, BRL), prioriza o número imediatamente após ele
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

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function pegarNumero(rowNorm: Record<string, unknown>, aliases: string[], padrao = 0): number {
  for (const alias of aliases) {
    const val = rowNorm[alias];
    const parsed = parseValorMonetario(val);
    if (parsed !== null) return parsed;
  }
  return padrao;
}

const ALIASES_SALARIO_CARGO = [
  'salario_base',
  'salariobase',
  'salario',
  'sal_base',
  'sal_estat',
  'salario_estatutario',
  'salario_efetivo',
  'salario_mensal',
  'salario_inicial',
  'salario_bruto',
  'salario_atual',
  'salario_r',
  'salario_rs',
  'salario_base_r',
  'salario_base_rs',
  'vencimento_base',
  'vencimentobase',
  'vencimento',
  'vencimentos',
  'venc_base',
  'vencimento_inicial',
  'vencimento_r',
  'vencimento_rs',
  'remuneracao_base',
  'remuneracaobase',
  'remuneracao',
  'remuneracao_mensal',
  'remuneracao_inicial',
  'remuneracao_r',
  'remuneracao_rs',
  'valor_salario',
  'valor_do_salario',
  'vl_salario',
  'vlr_salario',
  'piso_salarial',
  'piso',
  'proventos',
  'sal',
  'valor',
];

function pegarSalarioCargo(rowNorm: Record<string, unknown>): number {
  // 1. Tenta aliases exatos em ordem de prioridade
  for (const alias of ALIASES_SALARIO_CARGO) {
    if (!(alias in rowNorm)) continue;
    const parsed = parseValorMonetario(rowNorm[alias]);
    if (parsed !== null && parsed >= 0) return parsed;
  }

  // 2. Fallback inteligente por palavra-chave no cabeçalho (ex.: "Salário 2025 (R$)", "Vencimento Padrão")
  for (const [chave, val] of Object.entries(rowNorm)) {
    const pareceSalario =
      chave.includes('salario') ||
      chave.includes('vencimento') ||
      chave.includes('remunerac') ||
      chave.includes('piso_sal') ||
      chave.includes('provento') ||
      chave.startsWith('sal_');
    if (!pareceSalario) continue;
    if (
      chave.includes('data') ||
      chave.startsWith('dt_') ||
      chave.includes('obs') ||
      chave.includes('tipo') ||
      chave.includes('lei') ||
      chave.includes('ref')
    ) {
      continue;
    }
    const parsed = parseValorMonetario(val);
    if (parsed !== null && parsed >= 0) return parsed;
  }

  return -1;
}

function pegarBool(
  rowNorm: Record<string, unknown>,
  aliases: string[],
  padrao = false
): boolean {
  for (const alias of aliases) {
    const val = rowNorm[alias];
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      const s = String(val).trim().toLowerCase();
      if (['sim', 's', 'true', '1', '-1', 'verdadeiro', 'x', 'ok', 'ativo'].includes(s)) {
        return true;
      }
      if (['nao', 'não', 'n', 'false', '0', 'falso', 'inativo'].includes(s)) {
        return false;
      }
    }
  }
  return padrao;
}

function normalizarDataISO(valor: string, fallback = ''): string {
  if (!valor) return fallback;
  const limpo = valor.trim();
  if (!limpo) return fallback;
  if (/^\d{4}-\d{2}-\d{2}/.test(limpo)) return limpo.slice(0, 10);
  const isoSlash = limpo.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})/);
  if (isoSlash) {
    return `${isoSlash[1]}-${isoSlash[2].padStart(2, '0')}-${isoSlash[3].padStart(2, '0')}`;
  }
  const br = limpo.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (br) {
    const dia = Number(br[1]);
    const mes = Number(br[2]);
    const ano = Number(br[3]);
    if (mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 && ano >= 1900 && ano <= 2150) {
      return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
    }
  }
  const serial = Number(limpo.replace(',', '.'));
  if (Number.isFinite(serial) && serial > 365 && serial < 80000) {
    const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString().slice(0, 10);
    }
  }
  if (/[a-zA-Z]{3}/.test(limpo)) {
    const parsed = new Date(limpo);
    if (!Number.isNaN(parsed.getTime()) && parsed.getUTCFullYear() >= 1900) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return fallback;
}

function normalizarUltimaFolhaPonto(valor: string): string {
  const limpo = (valor || '').trim();
  if (!limpo) return '';
  const iso = normalizarDataISO(limpo);
  if (iso) return iso;
  const mesAnoBr = limpo.match(/^(\d{1,2})[/-](\d{4})$/);
  if (mesAnoBr) {
    return `${mesAnoBr[2]}-${mesAnoBr[1].padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}$/.test(limpo)) return limpo;
  return limpo.slice(0, 40);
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

const PESO_STATUS_CANDIDATO: Record<StatusCandidato, number> = {
  habilitado: 1,
  convocado: 2,
  documentacao_pendente: 3,
  compareceu: 4,
  apto_posse: 5,
  reclassificado: 6,
  nao_compareceu: 6,
  desistente: 6,
  eliminado: 7,
  empossado: 8,
};

const LABELS_CAMPOS: Record<string, string> = {
  status: 'Status',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  naoCompareceu: 'Não compareceu',
  documentacaoOk: 'Doc. OK',
  tipoConvocacao: 'Tipo convocação',
  secretariaDestino: 'Secretaria',
  processoSolicitacao: 'Processo',
  processoAdmissao: 'Proc. Admissão',
  seiNup: 'SEI',
  numeracaoConvocacao: 'Numeração',
  eventoComparecimento: 'Evento/Data',
  editalCodigo: 'Edital',
  inscricao: 'Inscrição',
  rg: 'RG',
  dataNascimento: 'Nascimento',
  sexo: 'Sexo',
  nomeMae: 'Nome da mãe',
  escolaridade: 'Escolaridade',
  contaBanco: 'Conta bancária',
  cid: 'CID',
  email: 'E-mail',
  telefone: 'Telefone',
  endereco: 'Endereço',
  posicaoAmpla: 'Pos. A.C.',
  posicaoCotaRacial: 'Pos. Cota',
  posicaoPcd: 'Pos. PcD',
  notaFinal: 'Nota',
  observacoes: 'Observações',
  fotoArquivo: 'Foto 3x4',
  fotoDocFrente: 'Doc. Frente',
  fotoDocVerso: 'Doc. Verso',
  totalVagas: 'Total vagas',
  vagasOcupadas: 'Ocupadas',
  nivelEscolaridade: 'Escolaridade',
  cargaHorariaSemanal: 'Carga horária',
  salarioBase: 'Salário',
  totalSolicitado: 'Vagas solicitadas',
  secretaria: 'Secretaria',
  setor: 'Setor',
  justificativa: 'Justificativa',
  curso: 'Curso',
  instituicaoEnsino: 'Instituição',
  nivel: 'Nível',
  periodo: 'Período',
  turno: 'Turno',
  pcd: 'PcD',
  tutorNome: 'Tutor / Supervisor',
  tipoRemuneracao: 'Regime',
  ultimaFolhaPonto: 'Última folha de ponto',
  matriculaFolha: 'Matrícula (Folha / DP)',
  inscricaoCiee: 'Inscrição CIEE',
  fotoEstagiario: 'Foto estagiário',
  mesesAcumuladosCnpj: 'Meses acum.',
  horasCumpridasTotal: 'Horas cumpridas',
  localLotacao: 'Local lotação',
  secretariaLotacao: 'Secretaria',
  codigoLegado: 'Cód. Access',
  processoPMRC: 'Proc. PMRC',
  oficioTJ: 'Ofício TJ',
  oficioPMRC: 'Ofício PMRC',
  penaDescricao: 'Pena',
  recebidaFrequencia: 'Receb. Freq.',
  enviadaCarta: 'Env. Carta',
  enviadaApresentacao: 'Env. Apres.',
  apenadoId: 'Vínculo Apenado',
  apenadoNome: 'Apenado',
  processoReferencia: 'Processo ref.',
  destinatario: 'Destinatário',
  assunto: 'Assunto',
  textoHtml: 'Texto',
  dataEmissao: 'Data emissão',
  numero: 'Número',
  tratamento: 'Tratamento',
  comentario: 'Comentário',
  cpf: 'CPF',
  cargo: 'Cargo',
  formacao: 'Formação',
  registroConselho: 'Registro Conselho',
  matricula: 'Matrícula',
  atividades1: 'Atividade 1',
  atividades2: 'Atividade 2',
  atividades3: 'Atividade 3',
};

function formatarValorCurto(v: unknown, campo?: string): string {
  if (v === undefined || v === null || v === '') return 'vazio';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (campo === 'salarioBase') {
    const num = parseValorMonetario(v);
    if (num !== null && num > 0) return formatarMoedaBRL(num);
    if (num === 0) return 'vazio';
  }
  const s = String(v);
  return s.length > 36 ? `${s.slice(0, 33)}...` : s;
}

/**
 * Parser CSV compatível com RFC-4180 e exportações legadas do Microsoft Access / Excel PT-BR:
 * - Remove BOM UTF-8
 * - Detecta delimitador (; vs , vs tab) fora de aspas
 * - Suporta quebras de linha dentro de campos entre aspas (ex.: "Docente I \n(Direção -2026)")
 */
export function parseTextoPlanilhaCsv(textoBruto: string): Record<string, unknown>[] {
  const texto = (textoBruto || '').replace(/^\uFEFF/, '');
  if (!texto.trim()) return [];

  // Detecta o delimitador contando ocorrências fora de aspas na primeira linha lógica
  let emAspasHeader = false;
  let countSemi = 0;
  let countComma = 0;
  let countTab = 0;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (ch === '"') {
      if (emAspasHeader && texto[i + 1] === '"') {
        i++;
      } else {
        emAspasHeader = !emAspasHeader;
      }
      continue;
    }
    if (!emAspasHeader) {
      if (ch === '\n' || ch === '\r') break;
      if (ch === ';') countSemi++;
      else if (ch === ',') countComma++;
      else if (ch === '\t') countTab++;
    }
  }
  const delim =
    countSemi >= countComma && countSemi >= countTab && countSemi > 0
      ? ';'
      : countTab > countComma && countTab > 0
        ? '\t'
        : ',';

  const linhasMatriz: string[][] = [];
  let linhaAtual: string[] = [];
  let celula = '';
  let emAspas = false;

  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (emAspas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          celula += '"';
          i++;
        } else {
          emAspas = false;
        }
      } else {
        celula += ch;
      }
      continue;
    }

    if (ch === '"') {
      emAspas = true;
    } else if (ch === delim) {
      linhaAtual.push(celula);
      celula = '';
    } else if (ch === '\r') {
      if (texto[i + 1] === '\n') i++;
      linhaAtual.push(celula);
      if (linhaAtual.some((c) => c.trim() !== '')) {
        linhasMatriz.push(linhaAtual);
      }
      linhaAtual = [];
      celula = '';
    } else if (ch === '\n') {
      linhaAtual.push(celula);
      if (linhaAtual.some((c) => c.trim() !== '')) {
        linhasMatriz.push(linhaAtual);
      }
      linhaAtual = [];
      celula = '';
    } else {
      celula += ch;
    }
  }

  linhaAtual.push(celula);
  if (linhaAtual.some((c) => c.trim() !== '')) {
    linhasMatriz.push(linhaAtual);
  }

  if (linhasMatriz.length < 2) return [];

  const headers = linhasMatriz[0].map((h, idx) => h.trim() || `Coluna_${idx + 1}`);
  const registros: Record<string, unknown>[] = [];
  for (let r = 1; r < linhasMatriz.length; r++) {
    const cols = linhasMatriz[r];
    if (!cols.some((c) => c.trim() !== '')) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cols[idx] ?? '').trim();
    });
    registros.push(obj);
  }
  return registros;
}

export function decodificarBufferCsv(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

export async function lerArquivoPlanilha(file: File): Promise<Record<string, unknown>[]> {
  const nome = file.name.toLowerCase();
  if (nome.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error('O arquivo JSON deve conter uma lista (array) de registros.');
    }
    return parsed.filter(
      (item): item is Record<string, unknown> => typeof item === 'object' && item !== null
    );
  }

  const buffer = await file.arrayBuffer();

  if (nome.endsWith('.csv') || nome.endsWith('.txt')) {
    const texto = decodificarBufferCsv(buffer);
    return parseTextoPlanilhaCsv(texto);
  }

  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new Error('A planilha selecionada não possui abas com dados.');
  }
  const sheet = workbook.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}

/**
 * Detecta automaticamente qual tabela do SGRH corresponde à planilha enviada
 * (compatível com os arquivos 01/02/03 gerados pelo extrator VBA do Access 2010).
 */
export function detectarDestinoPlanilhaAutomatico(
  nomeArquivo: string,
  colunas: string[],
  permitidos: DestinoImportacao[]
): DestinoImportacao | null {
  const nArq = normalizarChave(nomeArquivo);
  const cols = new Set(colunas.map(normalizarChave));

  let sugerido: DestinoImportacao | null = null;

  if (
    nArq.includes('tutor') ||
    cols.has('cpf_tutor') ||
    cols.has('cpftutor') ||
    cols.has('atividades1') ||
    cols.has('atividade1') ||
    (cols.has('formacao') && cols.has('registro') && (cols.has('celular') || cols.has('atividades2')))
  ) {
    sugerido = 'tutores';
  } else if (
    (nArq.includes('apenad') && nArq.includes('doc')) ||
    nArq.includes('documentos1') ||
    cols.has('codigodocumento') ||
    cols.has('coddocumento') ||
    (cols.has('tipodocumento') &&
      (cols.has('destinatario') || cols.has('informarpena') || cols.has('numdocumento')))
  ) {
    sugerido = 'apenados_documentos';
  } else if (
    nArq.includes('apenad') ||
    nArq.includes('servico_comunitario') ||
    cols.has('processopj') ||
    cols.has('processopmrc') ||
    cols.has('processo_judicial') ||
    cols.has('tempo_da_pena') ||
    cols.has('tempodapena') ||
    cols.has('tempo_pena_dias')
  ) {
    sugerido = 'apenados';
  } else if (
    nArq.includes('processo') ||
    nArq.includes('solicitac') ||
    cols.has('cargosolicitado') ||
    cols.has('cargo_solicitado') ||
    cols.has('quantidadesolicitada') ||
    cols.has('quantidade_solicitada') ||
    cols.has('protocoloprocesso') ||
    cols.has('protocolo_processo')
  ) {
    sugerido = 'solicitacoes';
  } else if (
    nArq.includes('cargo') ||
    cols.has('totalvagas') ||
    cols.has('total_vagas') ||
    cols.has('vagas_lei') ||
    cols.has('vagasocupadas') ||
    cols.has('vagas_ocupadas') ||
    cols.has('cargos_efetivos') ||
    (!cols.has('cpf') &&
      (cols.has('cargo') || cols.has('denominacao')) &&
      (cols.has('salario') ||
        cols.has('salario_base') ||
        cols.has('salariobase') ||
        cols.has('vencimento') ||
        cols.has('vencimento_base') ||
        cols.has('remuneracao')))
  ) {
    sugerido = 'cargos_vagas';
  } else if (
    (nArq.includes('contrato') && (nArq.includes('estag') || nArq.includes('ciee') || nArq.includes('tce'))) ||
    cols.has('numerocontrato') ||
    cols.has('numero_contrato') ||
    cols.has('ncontrato') ||
    cols.has('numcontrato') ||
    cols.has('num_contrato') ||
    cols.has('termocompromisso') ||
    cols.has('termo_compromisso') ||
    cols.has('numerotce') ||
    cols.has('numero_tce') ||
    ((cols.has('valorbolsa') || cols.has('valor_bolsa') || cols.has('bolsa')) &&
      (cols.has('datainicio') || cols.has('data_inicio') || cols.has('dtinicio') || cols.has('dt_inicio')))
  ) {
    sugerido = 'contratos_estagio';
  } else if (
    nArq.includes('estagiari') ||
    cols.has('inscricao_ciee') ||
    cols.has('inscricaociee') ||
    cols.has('fotoestagiario') ||
    cols.has('meses_acumulados') ||
    cols.has('valorbolsaestagio')
  ) {
    sugerido = 'estagiarios';
  } else if (
    nArq.includes('candidat') ||
    nArq.includes('concurso') ||
    nArq.includes('foto') ||
    cols.has('posicaoampla') ||
    cols.has('posicao_ampla') ||
    cols.has('statusconsolidado') ||
    cols.has('status_consolidado') ||
    cols.has('cli_ima') ||
    cols.has('foto_doc_f') ||
    cols.has('foto_doc_v') ||
    (cols.has('cpf') && cols.has('cargo'))
  ) {
    sugerido = 'candidatos';
  }

  if (sugerido && permitidos.includes(sugerido)) {
    return sugerido;
  }
  return null;
}

// =============================================================================
// MAPEAMENTO COMPLETO POR DESTINO (SUPORTA 100% DAS COLUNAS DO EXTRATOR VBA)
// =============================================================================

function normalizarStatusCandidato(raw: string): StatusCandidato | null {
  const s = normalizarChave(raw);
  if (!s) return null;
  if (s === 'empossado' || s.includes('emposs')) return 'empossado';
  if (s === 'apto_posse' || s === 'apto' || s.includes('apto_posse')) return 'apto_posse';
  if (s === 'desistente' || s.includes('desist')) return 'desistente';
  if (s === 'nao_compareceu' || s === 'naocompareceu' || s.includes('ausent')) {
    return 'nao_compareceu';
  }
  if (s === 'reclassificado' || s.includes('final_de_fila') || s.includes('reclass')) {
    return 'reclassificado';
  }
  if (s === 'eliminado' || s.includes('elimin') || s.includes('desclass')) return 'eliminado';
  if (s === 'documentacao_pendente' || s.includes('doc_pend')) return 'documentacao_pendente';
  if (s === 'compareceu') return 'compareceu';
  if (s === 'convocado' || s.includes('convoc')) return 'convocado';
  if (s === 'habilitado' || s.includes('aguard') || s.includes('aprovad')) return 'habilitado';
  return null;
}

function normalizarStatusApenado(
  raw: string,
  observacoesRaw = '',
  penaDescricaoRaw = ''
): StatusApenado {
  const s = normalizarChave(raw);
  if (s) {
    if (
      s.includes('conclu') ||
      s.includes('encerr') ||
      s.includes('cumprid') ||
      s.includes('cumpriu') ||
      s.includes('extint') ||
      s.includes('arquiv') ||
      s.includes('finaliz')
    ) {
      return 'concluido';
    }
    if (
      s.includes('devolv') ||
      s.includes('descumpr') ||
      s.includes('revog') ||
      s.includes('aband') ||
      s.includes('tj')
    ) {
      return 'devolvido_tj';
    }
    if (s.includes('susp') || s.includes('sobrest') || s.includes('paralis')) {
      return 'suspenso';
    }
  }

  // Quando o Status está vazio ou genérico ("ativo" / "em cumprimento"), analisa Observações
  const inferido = inferirSituacaoPorObservacoesApenado(observacoesRaw, penaDescricaoRaw);
  if (inferido) {
    return inferido.statusSugerido;
  }

  return 'ativo';
}

function normalizarTipoDocumentoApenado(raw: string): TipoDocumentoApenado {
  const s = normalizarChave(raw);
  if (s.includes('frequenc') && s.includes('oficio')) return 'oficio_frequencia';
  if (s.includes('folha') || s.includes('frequenc')) return 'folha_frequencia';
  if (s.includes('oficio') || s.includes('of_')) return 'oficio';
  if (s.includes('memo')) return 'memorando';
  if (s.includes('telegram') || s.includes('carta') || s.includes('notific')) return 'telegrama';
  if (s.includes('termo') || s.includes('compromiss') || s.includes('apresent')) {
    return 'termo_compromisso';
  }
  if (s.includes('capa') || s.includes('envelope') || s.includes('etiquet')) {
    return 'capa_envelope';
  }
  return 'despacho';
}

function montarEnderecoPlanilha(norm: Record<string, unknown>): string {
  const completo = pegarCampo(norm, [
    'enderecocompleto',
    'endereco_completo',
    'residencia',
  ]);
  if (completo) return completo;

  const rua = pegarCampo(norm, ['endereco', 'logradouro', 'rua', 'ruanum', 'rua_num']);
  const num = pegarCampo(norm, ['num', 'numero', 'numero_end']);
  const comp = pegarCampo(norm, ['complemento', 'comp']);
  const bairro = pegarCampo(norm, ['bairro']);
  const mun = pegarCampo(norm, ['municipio', 'cidade', 'cidadeestado', 'cidade_estado']);
  const uf = pegarCampo(norm, ['uf', 'estado']);
  const cep = pegarCampo(norm, ['cep']);

  if (!rua && !bairro && !mun) return '';
  let out = rua;
  if (num) out = out ? `${out}, ${num}` : num;
  if (comp) out = out ? `${out} - ${comp}` : comp;
  if (bairro) out = out ? `${out} - ${bairro}` : bairro;
  if (mun) out = out ? `${out} - ${mun}` : mun;
  if (uf) out = out ? `${out}/${uf}` : uf;
  if (cep) out = out ? `${out} - CEP: ${cep}` : `CEP: ${cep}`;
  return out.trim();
}

function extrairTresFotosDaLinha(norm: Record<string, unknown>): {
  fotoArquivo?: string;
  fotoDocFrente?: string;
  fotoDocVerso?: string;
} {
  const fotoArquivo =
    pegarCaminhoFoto(norm, [
      'cli_ima',
      'cliima',
      'fotoarquivo',
      'foto_arquivo',
      'caminho_foto',
      'caminhofoto',
      'link_foto',
      'linkfoto',
      'foto_3x4',
      'foto3x4',
      'foto_candidato',
      'foto_retrato',
      'imagem',
      'foto',
    ]) || undefined;

  const fotoDocFrente =
    pegarCaminhoFoto(norm, [
      'foto_doc_f',
      'fotodocf',
      'fotodocfrente',
      'foto_doc_frente',
      'doc_frente',
      'docfrente',
      'documento_frente',
      'link_doc_f',
      'caminho_doc_f',
      'rg_frente',
      'doc_f',
    ]) || undefined;

  const fotoDocVerso =
    pegarCaminhoFoto(norm, [
      'foto_doc_v',
      'fotodocv',
      'fotodocverso',
      'foto_doc_verso',
      'doc_verso',
      'docverso',
      'documento_verso',
      'link_doc_v',
      'caminho_doc_v',
      'rg_verso',
      'doc_v',
    ]) || undefined;

  return { fotoArquivo, fotoDocFrente, fotoDocVerso };
}

function montarCandidatoDeLinha(
  norm: Record<string, unknown>,
  editalPadrao: string
):
  | { valido: false; erro: string; resumo: Record<string, unknown> }
  | {
      valido: true;
      apenasFotosPorCpf: true;
      cpf: string;
      inscricao?: string;
      dadosFotos: { fotoArquivo?: string; fotoDocFrente?: string; fotoDocVerso?: string };
    }
  | {
      valido: true;
      apenasFotosPorCpf?: false;
      chaveNatural: string;
      docIdPadrao: string;
      dados: Record<string, unknown>;
    } {
  const nome = pegarCampo(norm, ['nome', 'candidato', 'nome_completo', 'concursado']);
  const cpfRaw = pegarCampo(norm, ['cpf', 'cpf_candidato', 'documento']);
  const cpf = limparDocumento(cpfRaw).padStart(11, '0');
  const cargoNome = pegarCampo(norm, ['cargo', 'cargo_nome', 'funcao', 'vaga']);
  const editalCodigo =
    pegarCampo(norm, ['edital', 'edital_codigo', 'concurso', 'processo_seletivo']) ||
    editalPadrao;
  const fotos = extrairTresFotosDaLinha(norm);
  const temAlgumaFoto = Boolean(fotos.fotoArquivo || fotos.fotoDocFrente || fotos.fotoDocVerso);

  if (!validarCPF(cpf)) {
    return {
      valido: false,
      erro: `CPF inválido (${cpfRaw || 'vazio'})`,
      resumo: { nome },
    };
  }

  // Suporta planilha enxuta de atualização só de fotos (ex.: CPF + cli_ima + Foto Doc F + Foto Doc V)
  if ((!nome || nome.length < 2 || !cargoNome || cargoNome.length < 2) && temAlgumaFoto) {
    return {
      valido: true,
      apenasFotosPorCpf: true,
      cpf,
      inscricao: pegarCampo(norm, ['inscricao', 'num_inscricao', 'insc']) || undefined,
      dadosFotos: fotos,
    };
  }

  if (!nome || nome.length < 2) {
    return { valido: false, erro: 'Nome ausente', resumo: {} };
  }
  if (!cargoNome || cargoNome.length < 2) {
    return { valido: false, erro: 'Cargo ausente', resumo: { nome } };
  }

  const posAmpla = Math.round(
    pegarNumero(norm, ['posicaoampla', 'posicao_ampla', 'posicao', 'classificacao', 'class'], 0)
  );
  const posCota = Math.round(
    pegarNumero(
      norm,
      ['posicaocotaracial', 'posicao_cota_racial', 'class_cota_racial', 'cota_racial', 'cota'],
      0
    )
  );
  const posPcd = Math.round(
    pegarNumero(norm, ['posicaopcd', 'posicao_pcd', 'class_pcd', 'pcd'], 0)
  );
  const nota = pegarNumero(norm, ['notafinal', 'nota_final', 'nota', 'pontuacao', 'total'], -1);

  const secretariaDestino = pegarCampo(norm, [
    'secretariadestino',
    'secretaria_destino',
    'secretaria',
    'lotacao',
  ]);
  const processoSolicitacao = pegarCampo(norm, [
    'processosolicitacao',
    'processo_solicitacao',
    'processo',
    'protocolo',
  ]);
  const processoAdmissao = pegarCampo(norm, ['processoadmissao', 'processo_admissao']);
  const seiNup = pegarCampo(norm, ['sei_nup', 'seinup', 'sei', 'nup']) || processoSolicitacao;
  const numeracaoConvocacao = pegarCampo(norm, [
    'numeracaoconvocacao',
    'numeracao_convocacao',
    'numeracao',
    'num_convocacao',
  ]);
  const dataUltimaConv = normalizarDataISO(
    pegarCampo(norm, [
      'dataultimaconvocacao',
      'data_ultima_convocacao',
      'data_convocacao',
      'dt_convocacao',
    ])
  );
  let eventoComparecimento = pegarCampo(norm, [
    'eventocomparecimento',
    'evento_comparecimento',
    'data_comparecimento',
    'evento',
  ]);
  if (!eventoComparecimento && dataUltimaConv) {
    eventoComparecimento = `Convocado em ${formatarDataBR(dataUltimaConv)}`;
  }

  // Flags e Status consolidado (respeita 100% o extrator VBA e também planilhas simples)
  const statusExplicito = normalizarStatusCandidato(
    pegarCampo(norm, ['statusconsolidado', 'status_consolidado', 'status', 'situacao'])
  );
  const desistenteFlag = pegarBool(norm, ['desistente'], false);
  const reclassStr = pegarCampo(norm, ['reclassificado']);
  const reclassFlag =
    Boolean(reclassStr) && !['nao', 'não', '0', 'false', 'n'].includes(reclassStr.toLowerCase());

  let compareceu = pegarBool(norm, ['compareceu', 'selecao109'], false);
  let documentacaoOk = pegarBool(norm, ['documentacaook', 'documentacao_ok', 'documentacao', 'doc_ok'], false);
  let naoCompareceu = pegarBool(norm, ['naocompareceu', 'nao_compareceu', 'ausente', 'selecao111'], false);

  if (statusExplicito === 'nao_compareceu') naoCompareceu = true;
  if (statusExplicito === 'compareceu') compareceu = true;
  if (statusExplicito === 'apto_posse' || statusExplicito === 'empossado') {
    compareceu = true;
    documentacaoOk = true;
  }

  // Invariante Firestore: !(naoCompareceu && (compareceu || documentacaoOk))
  if (naoCompareceu && (compareceu || documentacaoOk)) {
    naoCompareceu = false;
  }

  const convocadoExplicito = pegarBool(norm, ['convocado', 'foi_convocado'], false);
  const temSinalConvocacao =
    convocadoExplicito ||
    compareceu ||
    documentacaoOk ||
    naoCompareceu ||
    desistenteFlag ||
    Boolean(secretariaDestino) ||
    Boolean(processoSolicitacao) ||
    Boolean(processoAdmissao) ||
    Boolean(dataUltimaConv) ||
    Boolean(numeracaoConvocacao) ||
    Boolean(eventoComparecimento) ||
    (statusExplicito !== null &&
      statusExplicito !== 'habilitado' &&
      statusExplicito !== 'reclassificado');

  let status: StatusCandidato = statusExplicito ?? 'habilitado';
  if (!statusExplicito) {
    if (desistenteFlag) status = 'desistente';
    else if (naoCompareceu) status = 'nao_compareceu';
    else if (reclassFlag) status = 'reclassificado';
    else if (documentacaoOk) status = 'apto_posse';
    else if (compareceu) status = 'compareceu';
    else if (temSinalConvocacao) status = 'convocado';
    else status = 'habilitado';
  }

  // Final de fila (reclassificado) volta a ficar disponível para futura chamada
  const convocado = status === 'reclassificado' || status === 'habilitado' ? false : temSinalConvocacao;

  const tipoRaw = pegarCampo(norm, ['tipo_convocacao', 'tipoconvocacao', 'tipo']).toLowerCase();
  const tipoConvocacao = !convocado
    ? 'nao_convocado'
    : tipoRaw.includes('temp') || editalCodigo.toLowerCase().includes('seletivo')
      ? 'temporaria'
      : 'efetiva';

  const cel = pegarCampo(norm, ['celular', 'whatsapp', 'cel']);
  const tel = pegarCampo(norm, ['telefone', 'fone', 'tel']);
  const telefone =
    cel && tel && cel !== tel ? `${cel} / ${tel}` : cel || tel;

  const obsParts: string[] = [];
  const obsRaw = pegarCampo(norm, ['observacoes', 'observacao', 'obs']);
  if (obsRaw) obsParts.push(obsRaw);
  const corresp = pegarCampo(norm, ['correspondenciaenviada', 'correspondencia_enviada']);
  if (corresp && !obsRaw.includes(corresp)) obsParts.push(`Correspondência: ${corresp}`);
  if (processoAdmissao && !obsRaw.includes(processoAdmissao)) {
    obsParts.push(`Proc. Admissão: ${processoAdmissao}`);
  }
  const observacoes = obsParts.join(' | ').slice(0, 2000);

  const editalLimpo = editalCodigo.slice(0, 160);
  const cargoLimpo = cargoNome.slice(0, 180);
  const chaveNatural = `${cpf}|${normalizarChave(editalLimpo)}|${normalizarChave(cargoLimpo)}`;
  const docIdPadrao = idDeterministico('cand', cpf, editalLimpo, cargoLimpo);

  const dados = limparCamposVazios({
    editalCodigo: editalLimpo,
    inscricao: pegarCampo(norm, ['inscricao', 'num_inscricao', 'insc']).slice(0, 40) || undefined,
    nome: nome.slice(0, 180),
    cpf,
    cpfMascarado: mascararCPF(cpf),
    rg: pegarCampo(norm, ['rg', 'identidade', 'ident']).slice(0, 30) || undefined,
    dataNascimento:
      normalizarDataISO(pegarCampo(norm, ['datanascimento', 'data_nascimento', 'nasc', 'dt_nasc'])) ||
      undefined,
    sexo: pegarCampo(norm, ['sexo', 'genero']).slice(0, 20) || undefined,
    email: pegarCampo(norm, ['email', 'e_mail']).slice(0, 180) || undefined,
    telefone: telefone.slice(0, 40) || undefined,
    endereco: montarEnderecoPlanilha(norm).slice(0, 300) || undefined,
    cargoNome: cargoLimpo,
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
    processoAdmissao: processoAdmissao.slice(0, 80) || undefined,
    seiNup: seiNup.slice(0, 60) || undefined,
    secretariaDestino: secretariaDestino.slice(0, 160) || undefined,
    numeracaoConvocacao: numeracaoConvocacao.slice(0, 60) || undefined,
    eventoComparecimento: eventoComparecimento.slice(0, 120) || undefined,
    nomeMae:
      pegarCampo(norm, ['nomemae', 'nome_mae', 'nome_da_mae', 'mae']).slice(0, 160) || undefined,
    escolaridade:
      pegarCampo(norm, ['escolaridade', 'nivel_escolaridade']).slice(0, 120) || undefined,
    contaBanco:
      pegarCampo(norm, ['contabanco', 'conta_banco', 'conta_bancaria']).slice(0, 80) || undefined,
    cid: pegarCampo(norm, ['cid']).slice(0, 40) || undefined,
    observacoes: observacoes || undefined,
    fotoArquivo: fotos.fotoArquivo,
    fotoDocFrente: fotos.fotoDocFrente,
    fotoDocVerso: fotos.fotoDocVerso,
  });

  return { valido: true, chaveNatural, docIdPadrao, dados };
}

function calcularStatusSolicitacaoPorItens(itens: ItemProcessoPlanilha[]): StatusSolicitacao {
  const totalSol = itens.reduce((acc, it) => acc + it.quantidadeSolicitada, 0);
  const totalAt = itens.reduce((acc, it) => acc + it.quantidadeAtendida, 0);
  if (totalSol > 0 && totalAt >= totalSol) return 'atendida';
  if (totalAt > 0) return 'parcialmente_atendida';
  return 'aberta';
}

// =============================================================================
// COMPUTADOR DE DIFF & MERGE INTELIGENTE (COMPLETAR E CORRIGIR SEM PERDER DADOS)
// =============================================================================

function mesclarCandidatoInteligente(
  existente: Record<string, unknown>,
  novo: Record<string, unknown>,
  modo: ModoSincronizacaoPlanilha
): { patch: Record<string, unknown>; alteracoes: DiffCampoImportacao[]; mudouStatusConv: boolean } {
  const patch: Record<string, unknown> = {};
  const alteracoes: DiffCampoImportacao[] = [];

  if (modo === 'apenas_novos') {
    return { patch, alteracoes, mudouStatusConv: false };
  }

  const camposSimples = [
    'inscricao',
    'rg',
    'dataNascimento',
    'sexo',
    'email',
    'telefone',
    'endereco',
    'processoSolicitacao',
    'processoAdmissao',
    'seiNup',
    'secretariaDestino',
    'numeracaoConvocacao',
    'eventoComparecimento',
    'nomeMae',
    'escolaridade',
    'contaBanco',
    'cid',
    'editalCodigo',
    'nome',
    'cargoNome',
    'posicaoAmpla',
    'posicaoCotaRacial',
    'posicaoPcd',
    'notaFinal',
    'observacoes',
    'fotoArquivo',
    'fotoDocFrente',
    'fotoDocVerso',
  ];

  for (const campo of camposSimples) {
    const valNovo = novo[campo];
    if (valNovo === undefined || valNovo === null || valNovo === '') continue;
    const valAtual = existente[campo];
    const atualVazio = valAtual === undefined || valAtual === null || String(valAtual).trim() === '';

    if (modo === 'sobrescrever_tudo') {
      if (String(valAtual ?? '') !== String(valNovo)) {
        patch[campo] = valNovo;
        alteracoes.push({
          campo: LABELS_CAMPOS[campo] || campo,
          antes: formatarValorCurto(valAtual),
          depois: formatarValorCurto(valNovo),
        });
      }
      continue;
    }

    // Modo completar_e_corrigir:
    // 1) Se estava vazio no banco, completa!
    if (atualVazio) {
      patch[campo] = valNovo;
      alteracoes.push({
        campo: LABELS_CAMPOS[campo] || campo,
        antes: 'vazio',
        depois: formatarValorCurto(valNovo),
      });
      continue;
    }

    // 2) Se é endereço/observações mais completo ou edital genérico sendo corrigido pelo real
    if (
      campo === 'editalCodigo' &&
      String(valAtual).toUpperCase().includes('CONCURSO PÚBLICO — PMRC') &&
      String(valNovo) !== String(valAtual)
    ) {
      patch[campo] = valNovo;
      alteracoes.push({
        campo: 'Edital',
        antes: formatarValorCurto(valAtual),
        depois: formatarValorCurto(valNovo),
      });
    } else if (
      (campo === 'endereco' || campo === 'telefone') &&
      String(valNovo).length > String(valAtual).length + 6
    ) {
      patch[campo] = valNovo;
      alteracoes.push({
        campo: LABELS_CAMPOS[campo] || campo,
        antes: formatarValorCurto(valAtual),
        depois: formatarValorCurto(valNovo),
      });
    } else if (
      campo === 'observacoes' &&
      !String(valAtual).includes(String(valNovo).slice(0, 35))
    ) {
      const combinado = `${String(valAtual)} | ${String(valNovo)}`.slice(0, 1980);
      if (combinado !== String(valAtual)) {
        patch[campo] = combinado;
        alteracoes.push({
          campo: 'Observações',
          antes: formatarValorCurto(valAtual),
          depois: 'enriquecido',
        });
      }
    } else if (
      (campo === 'fotoArquivo' || campo === 'fotoDocFrente' || campo === 'fotoDocVerso') &&
      !pareceCaminhoImagem(valAtual) &&
      pareceCaminhoImagem(valNovo)
    ) {
      patch[campo] = valNovo;
      alteracoes.push({
        campo: LABELS_CAMPOS[campo] || campo,
        antes: formatarValorCurto(valAtual),
        depois: formatarValorCurto(valNovo),
      });
    }
  }

  // Regras inteligentes para Status e Flags de Convocação
  const stAtual = (existente.status as StatusCandidato) || 'habilitado';
  const stNovo = (novo.status as StatusCandidato) || 'habilitado';
  const pesoAtual = PESO_STATUS_CANDIDATO[stAtual] ?? 1;
  const pesoNovo = PESO_STATUS_CANDIDATO[stNovo] ?? 1;

  const deveAtualizarStatus =
    modo === 'sobrescrever_tudo'
      ? stNovo !== stAtual ||
        Boolean(novo.convocado) !== Boolean(existente.convocado) ||
        Boolean(novo.compareceu) !== Boolean(existente.compareceu) ||
        Boolean(novo.documentacaoOk) !== Boolean(existente.documentacaoOk) ||
        Boolean(novo.naoCompareceu) !== Boolean(existente.naoCompareceu)
      : pesoNovo > pesoAtual ||
        (Boolean(novo.convocado) && !Boolean(existente.convocado)) ||
        (Boolean(novo.compareceu) && !Boolean(existente.compareceu)) ||
        (Boolean(novo.documentacaoOk) && !Boolean(existente.documentacaoOk)) ||
        (Boolean(novo.naoCompareceu) && !Boolean(existente.naoCompareceu));

  let mudouStatusConv = false;
  if (deveAtualizarStatus) {
    const nextComp =
      modo === 'sobrescrever_tudo'
        ? Boolean(novo.compareceu)
        : Boolean(existente.compareceu) || Boolean(novo.compareceu);
    const nextDocOk =
      modo === 'sobrescrever_tudo'
        ? Boolean(novo.documentacaoOk)
        : Boolean(existente.documentacaoOk) || Boolean(novo.documentacaoOk);
    let nextNaoComp =
      modo === 'sobrescrever_tudo'
        ? Boolean(novo.naoCompareceu)
        : Boolean(existente.naoCompareceu) || Boolean(novo.naoCompareceu);

    // Garante invariante Firestore de exclusividade mútua
    if (nextNaoComp && (nextComp || nextDocOk)) {
      nextNaoComp = false;
    }

    const nextStatus = modo === 'sobrescrever_tudo' ? stNovo : pesoNovo >= pesoAtual ? stNovo : stAtual;
    const nextConv =
      nextStatus === 'habilitado' || nextStatus === 'reclassificado'
        ? false
        : modo === 'sobrescrever_tudo'
          ? Boolean(novo.convocado)
          : Boolean(existente.convocado) || Boolean(novo.convocado);
    const nextTipo = !nextConv
      ? 'nao_convocado'
      : String(novo.tipoConvocacao || existente.tipoConvocacao || 'efetiva') === 'temporaria'
        ? 'temporaria'
        : 'efetiva';

    if (nextStatus !== stAtual) {
      patch.status = nextStatus;
      mudouStatusConv = true;
      alteracoes.push({
        campo: 'Status',
        antes: stAtual,
        depois: nextStatus,
      });
    }
    if (nextConv !== Boolean(existente.convocado)) {
      patch.convocado = nextConv;
      mudouStatusConv = true;
      alteracoes.push({
        campo: 'Convocado',
        antes: existente.convocado ? 'Sim' : 'Não',
        depois: nextConv ? 'Sim' : 'Não',
      });
    }
    if (nextComp !== Boolean(existente.compareceu)) patch.compareceu = nextComp;
    if (nextDocOk !== Boolean(existente.documentacaoOk)) patch.documentacaoOk = nextDocOk;
    if (nextNaoComp !== Boolean(existente.naoCompareceu)) patch.naoCompareceu = nextNaoComp;
    if (nextTipo !== String(existente.tipoConvocacao || '')) patch.tipoConvocacao = nextTipo;
  }

  return { patch, alteracoes, mudouStatusConv };
}

function mesclarRegistroGenerico(
  existente: Record<string, unknown>,
  novo: Record<string, unknown>,
  modo: ModoSincronizacaoPlanilha,
  camposComparaveis: string[]
): { patch: Record<string, unknown>; alteracoes: DiffCampoImportacao[] } {
  const patch: Record<string, unknown> = {};
  const alteracoes: DiffCampoImportacao[] = [];

  if (modo === 'apenas_novos') return { patch, alteracoes };

  for (const campo of camposComparaveis) {
    const valNovo = novo[campo];
    if (valNovo === undefined || valNovo === null || valNovo === '') continue;
    const valAtual = existente[campo];
    const atualVazio = valAtual === undefined || valAtual === null || String(valAtual).trim() === '';

    if (modo === 'sobrescrever_tudo') {
      if (String(valAtual ?? '') !== String(valNovo)) {
        patch[campo] = valNovo;
        alteracoes.push({
          campo: LABELS_CAMPOS[campo] || campo,
          antes: formatarValorCurto(valAtual, campo),
          depois: formatarValorCurto(valNovo, campo),
        });
      }
    } else if (
      atualVazio ||
      (typeof valNovo === 'number' && valNovo > 0 && Number(valAtual ?? 0) !== valNovo) ||
      (typeof valNovo === 'boolean' && valNovo === true && valAtual !== true)
    ) {
      patch[campo] = valNovo;
      alteracoes.push({
        campo: LABELS_CAMPOS[campo] || campo,
        antes: formatarValorCurto(valAtual, campo),
        depois: formatarValorCurto(valNovo, campo),
      });
    }
  }

  return { patch, alteracoes };
}

// =============================================================================
// ANALISADOR INTELIGENTE COM RECONCILIAÇÃO AO VIVO NA PLANILHA GOOGLE (GAS)
// =============================================================================

async function carregarTodosDocumentosColecao(
  colecao: string,
  maxDocs = 25000
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const registros = await gasGetCollection<Record<string, unknown>>(colecao as ColecaoGas);
  const resultados: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const r of registros) {
    if (resultados.length >= maxDocs) break;
    const id = String(r.id || '').trim();
    if (!id) continue;
    resultados.push({ id, data: r });
  }
  return resultados;
}

export async function analisarSincronizacaoPlanilha(params: {
  rows: Record<string, unknown>[];
  destino: DestinoImportacao;
  modo: ModoSincronizacaoPlanilha;
  editalPadrao?: string;
  anoMinimoEdital?: number | null;
}): Promise<ResultadoPreviaImportacao> {
  const { rows, destino, modo } = params;
  const editalPadrao = params.editalPadrao || 'MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO - 01/2023';
  const anoMinimoEdital =
    typeof params.anoMinimoEdital === 'number' && params.anoMinimoEdital >= 1990
      ? params.anoMinimoEdital
      : null;
  const colunasDetectadas = rows.length > 0 ? Object.keys(rows[0]) : [];

  // 1. Carrega TODOS os registros da coleção via paginação por documentId() (sem cortar em 5.000)
  const existentesDocs = await carregarTodosDocumentosColecao(destino);

  // 2. Casos especiais com estrutura relacional própria
  if (destino === 'solicitacoes') {
    return analisarSincronizacaoSolicitacoes({
      rows,
      modo,
      colunasDetectadas,
      existentesDocs,
    });
  }
  if (destino === 'apenados_documentos') {
    return analisarSincronizacaoDocumentosApenados({
      rows,
      modo,
      colunasDetectadas,
      existentesDocs,
    });
  }
  if (destino === 'contratos_estagio') {
    return analisarSincronizacaoContratosEstagio({
      rows,
      modo,
      colunasDetectadas,
      existentesDocs,
    });
  }

  // 3. Constrói índices de busca por ID, chave natural exata, flexível e por CPF
  const indexById = new Map<string, { id: string; data: Record<string, unknown> }>();
  const indexExato = new Map<string, Array<{ id: string; data: Record<string, unknown> }>>();
  const indexFlex = new Map<string, Array<{ id: string; data: Record<string, unknown> }>>();
  const indexByCpf = new Map<string, Array<{ id: string; data: Record<string, unknown> }>>();

  const addIndex = (
    map: Map<string, Array<{ id: string; data: Record<string, unknown> }>>,
    key: string,
    item: { id: string; data: Record<string, unknown> }
  ) => {
    if (!key) return;
    const arr = map.get(key) ?? [];
    arr.push(item);
    map.set(key, arr);
  };

  for (const item of existentesDocs) {
    indexById.set(item.id, item);
    const d = item.data;
    if (destino === 'candidatos') {
      const cpf = limparDocumento(String(d.cpf || ''));
      const ed = normalizarChave(String(d.editalCodigo || ''));
      const cg = normalizarChave(String(d.cargoNome || ''));
      if (cpf) addIndex(indexByCpf, cpf, item);
      if (cpf && cg) {
        addIndex(indexExato, `${cpf}|${ed}|${cg}`, item);
        addIndex(indexFlex, `${cpf}|${cg}`, item);
      }
    } else if (destino === 'cargos_vagas') {
      const nome = normalizarChave(String(d.nome || ''));
      const cod = normalizarChave(String(d.codigo || ''));
      if (nome) addIndex(indexExato, nome, item);
      if (cod) addIndex(indexFlex, cod, item);
    } else if (destino === 'estagiarios') {
      const cpf = limparDocumento(String(d.cpf || ''));
      if (cpf) addIndex(indexExato, cpf, item);
    } else if (destino === 'tutores') {
      const cpf = limparDocumento(String(d.cpf || ''));
      const nomeNorm = normalizarChave(String(d.nome || ''));
      const cod = normalizarChave(String(d.codigoLegado || ''));
      if (cpf) addIndex(indexExato, cpf, item);
      if (nomeNorm) addIndex(indexFlex, nomeNorm, item);
      if (cod) addIndex(indexFlex, `cod_${cod}`, item);
    } else if (destino === 'apenados') {
      const cpf = limparDocumento(String(d.cpf || ''));
      const procPj = normalizarChave(String(d.processoJudicial || ''));
      const procPmrc = normalizarChave(String(d.processoPMRC || ''));
      const nomeNorm = normalizarChave(String(d.nome || ''));
      if (cpf && procPj) addIndex(indexExato, `${cpf}|${procPj}`, item);
      if (cpf && procPmrc) addIndex(indexExato, `${cpf}|${procPmrc}`, item);
      if (procPj && nomeNorm) addIndex(indexExato, `proc|${procPj}|${nomeNorm}`, item);
      if (procPmrc && nomeNorm) addIndex(indexExato, `proc|${procPmrc}|${nomeNorm}`, item);
      if (procPj) addIndex(indexFlex, procPj, item);
      if (procPmrc) addIndex(indexFlex, procPmrc, item);
      if (cpf) addIndex(indexFlex, cpf, item);
    }
  }

  // 4. Mapeia e deduplica linhas internas do arquivo
  const linhasInvalidas: LinhaValidadaImportacao[] = [];
  const atualizacoesFotosPorCpf: Array<{
    linha: number;
    cpf: string;
    inscricao?: string;
    dadosFotos: { fotoArquivo?: string; fotoDocFrente?: string; fotoDocVerso?: string };
  }> = [];
  const mapaUnicos = new Map<
    string,
    {
      linha: number;
      chaveNatural: string;
      chaveFlexivel: string;
      docIdPadrao: string;
      dados: Record<string, unknown>;
    }
  >();
  let duplicadasNoArquivo = 0;
  let descartadosAnoAnterior = 0;

  rows.forEach((rawRow, idx) => {
    const linha = idx + 2;
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      norm[normalizarChave(k)] = v;
    }

    if (destino === 'candidatos') {
      const res = montarCandidatoDeLinha(norm, editalPadrao);
      if (!res.valido) {
        linhasInvalidas.push({
          linha,
          valido: false,
          erro: res.erro,
          chaveNatural: '',
          docIdDestino: '',
          acao: 'invalido',
          alteracoes: [],
          dadosMapeados: res.resumo,
        });
        return;
      }
      if (res.apenasFotosPorCpf) {
        atualizacoesFotosPorCpf.push({
          linha,
          cpf: res.cpf,
          inscricao: res.inscricao,
          dadosFotos: res.dadosFotos,
        });
        return;
      }

      // Filtro preventivo de ano mínimo (ex.: bloquear candidatos anteriores a 2019 na importação)
      if (anoMinimoEdital !== null) {
        const diagAno = diagnosticarAnoCandidato(
          {
            editalCodigo: String(res.dados.editalCodigo || ''),
            eventoComparecimento: res.dados.eventoComparecimento
              ? String(res.dados.eventoComparecimento)
              : undefined,
            numeracaoConvocacao: res.dados.numeracaoConvocacao
              ? String(res.dados.numeracaoConvocacao)
              : undefined,
            processoSolicitacao: res.dados.processoSolicitacao
              ? String(res.dados.processoSolicitacao)
              : undefined,
          },
          anoMinimoEdital
        );
        if (diagAno.ehAnteriorAoCorte || diagAno.ehInfiltradoNoEdital) {
          descartadosAnoAnterior++;
          linhasInvalidas.push({
            linha,
            valido: false,
            erro: diagAno.ehAnteriorAoCorte
              ? `Bloqueado pelo filtro de higienização: registro de ${diagAno.anoEfetivo} (anterior a ${anoMinimoEdital})`
              : `Bloqueado pelo filtro de higienização: ${diagAno.motivoInfiltracao || 'data incompatível com o edital'}`,
            chaveNatural: res.chaveNatural,
            docIdDestino: '',
            acao: 'invalido',
            alteracoes: [],
            dadosMapeados: res.dados,
          });
          return;
        }
      }

      const chaveFlexivel = `${String(res.dados.cpf)}|${normalizarChave(String(res.dados.cargoNome))}`;
      if (mapaUnicos.has(res.chaveNatural)) duplicadasNoArquivo++;
      mapaUnicos.set(res.chaveNatural, {
        linha,
        chaveNatural: res.chaveNatural,
        chaveFlexivel,
        docIdPadrao: res.docIdPadrao,
        dados: res.dados,
      });
      return;
    }

    if (destino === 'cargos_vagas') {
      const nome = pegarCampo(norm, ['cargo', 'cargos_efetivos', 'nome', 'cargo_nome', 'denominacao']);
      if (!nome || nome.length < 2) {
        linhasInvalidas.push({
          linha,
          valido: false,
          erro: 'Nome do cargo ausente',
          chaveNatural: '',
          docIdDestino: '',
          acao: 'invalido',
          alteracoes: [],
          dadosMapeados: {},
        });
        return;
      }
      const codigo =
        pegarCampo(norm, ['codigo', 'cod', 'lei', 'identificacao']) ||
        `CG-${slugSeguro(nome, 16).toUpperCase()}`;
      const totalVagas = Math.max(
        0,
        Math.min(
          100000,
          Math.round(
            pegarNumero(
              norm,
              ['totalvagas', 'total_vagas', 'vagas_lei', 'vagaslei', 'vagas_criadas', 'qtd_vagas', 'total', 'vagas'],
              0
            )
          )
        )
      );
      const vagasOcupadas = Math.max(
        0,
        Math.min(
          100000,
          Math.round(pegarNumero(norm, ['vagasocupadas', 'vagas_ocupadas', 'ocupados', 'ocupadas', 'providos'], 0))
        )
      );
      const ch = Math.round(
        pegarNumero(
          norm,
          ['cargahoraria', 'carga_horaria', 'carga_horaria_semanal', 'cargahorariasemanal', 'horas_semanais', 'ch'],
          0
        )
      );
      const salario = pegarSalarioCargo(norm);
      const regimeRaw = normalizarChave(pegarCampo(norm, ['regime', 'regime_juridico', 'vinculo']));
      const regimeMapeado = regimeRaw.includes('celet') || regimeRaw.includes('clt')
        ? 'celetista'
        : regimeRaw.includes('comiss')
          ? 'comissionado'
          : regimeRaw.includes('temp') || regimeRaw.includes('pss') || regimeRaw.includes('contrat')
            ? 'temporario'
            : 'estatutario';

      const chaveNatural = normalizarChave(nome);
      const docIdPadrao = idDeterministico('cargo', nome);
      if (mapaUnicos.has(chaveNatural)) duplicadasNoArquivo++;
      mapaUnicos.set(chaveNatural, {
        linha,
        chaveNatural,
        chaveFlexivel: normalizarChave(codigo),
        docIdPadrao,
        dados: limparCamposVazios({
          codigo: codigo.slice(0, 40),
          nome: nome.slice(0, 180),
          totalVagas,
          vagasOcupadas,
          nivelEscolaridade:
            pegarCampo(norm, ['escolaridade', 'nivel', 'nivel_escolaridade']).slice(0, 80) || undefined,
          regime: regimeMapeado,
          cargaHorariaSemanal: ch >= 1 && ch <= 60 ? ch : undefined,
          salarioBase: salario > 0 && salario <= 1000000 ? arredondar2(salario) : undefined,
          ativo: true,
        }),
      });
      return;
    }

    if (destino === 'estagiarios') {
      const nome = pegarCampo(norm, ['nome', 'estagiario', 'nome_completo']);
      const cpfRaw = pegarCampo(norm, ['cpf', 'cpf_estagiario']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');
      const setorRaw = pegarCampo(norm, ['setor', 'localestagio', 'local_estagio', 'unidade', 'local']);
      const secretariaRaw = pegarCampo(norm, ['secretaria', 'secretaria_lotacao', 'orgao', 'lotacao']);
      const secretaria = resolverSecretariaCanonica({
        secretariaRaw,
        setorRaw,
      }).secretariaEfetiva;

      if (!nome || !validarCPF(cpf)) {
        linhasInvalidas.push({
          linha,
          valido: false,
          erro: !nome ? 'Nome ausente' : `CPF inválido (${cpfRaw || 'vazio'})`,
          chaveNatural: '',
          docIdDestino: '',
          acao: 'invalido',
          alteracoes: [],
          dadosMapeados: { nome },
        });
        return;
      }

      const stRaw = pegarCampo(norm, ['status', 'situacao']);
      const status = normalizarStatusEstagiario(stRaw);
      const cursoRaw = pegarCampo(norm, ['curso', 'formacao']).slice(0, 160);
      const nivelRaw = pegarCampo(norm, ['nivel', 'escolaridade', 'nivel_estagio', 'nivelestagio']);
      const nivel = normalizarNivelEstagio(nivelRaw, cursoRaw);
      const regimeRaw = pegarCampo(norm, [
        'regime',
        'tipo_remuneracao',
        'tiporenumeracao',
        'tiporemuneracao',
        'remuneracao',
        'modalidade',
      ]);
      const tipoRemuneracao = normalizarRegimeEstagio(regimeRaw);

      if (mapaUnicos.has(cpf)) duplicadasNoArquivo++;
      mapaUnicos.set(cpf, {
        linha,
        chaveNatural: cpf,
        chaveFlexivel: cpf,
        docIdPadrao: `est_${cpf}`,
        dados: limparCamposVazios({
          codigoLegado:
            pegarCampo(norm, [
              'codigo',
              'cod',
              'codigolegado',
              'codigo_legado',
              'id_estagiario',
              'idestagiario',
            ]).slice(0, 40) || undefined,
          nome: nome.slice(0, 180),
          cpf,
          cpfMascarado: mascararCPF(cpf),
          rg: pegarCampo(norm, ['rg', 'identidade', 'ident']).slice(0, 30) || undefined,
          dataNascimento:
            normalizarDataISO(
              pegarCampo(norm, [
                'datanascimento',
                'data_nascimento',
                'data_de_nascimento',
                'dtnascimento',
                'dt_nascimento',
                'datanasc',
                'data_nasc',
                'dtnasc',
                'dt_nasc',
                'nascimento',
                'nasc',
              ])
            ) || undefined,
          sexo: pegarCampo(norm, ['sexo', 'genero']).slice(0, 30) || undefined,
          pcd: pegarBool(
            norm,
            ['pcd', 'deficiente', 'deficiencia', 'portador_deficiencia', 'pessoa_com_deficiencia'],
            false
          ),
          email: pegarCampo(norm, ['email', 'e_mail', 'correio']).slice(0, 180) || undefined,
          telefone:
            pegarCampo(norm, ['telefone', 'celular', 'fone', 'whatsapp', 'tel']).slice(0, 40) ||
            undefined,
          endereco: montarEnderecoPlanilha(norm).slice(0, 300) || undefined,
          curso: cursoRaw || undefined,
          instituicaoEnsino:
            pegarCampo(norm, [
              'instituicaoensino',
              'instituicao_ensino',
              'instituicao_de_ensino',
              'instituicao',
              'polo',
              'escola',
              'faculdade',
              'universidade',
              'ies',
            ]).slice(0, 180) || undefined,
          nivel,
          periodo: pegarCampo(norm, ['periodo', 'semestre', 'modulo']).slice(0, 60) || undefined,
          turno: pegarCampo(norm, ['turno', 'horario']).slice(0, 40) || undefined,
          secretaria: secretaria.slice(0, 160),
          setor: setorRaw.slice(0, 160) || undefined,
          tutorNome:
            pegarCampo(norm, [
              'tutornome',
              'tutor_nome',
              'nome_tutor',
              'nometutor',
              'tutor',
              'supervisor',
              'supervisor_nome',
            ]).slice(0, 160) || undefined,
          tipoRemuneracao,
          status,
          seiNup:
            pegarCampo(norm, ['sei', 'sei_nup', 'seinup', 'processo_sei', 'processosei', 'nup']).slice(
              0,
              60
            ) || undefined,
          matriculaFolha:
            pegarCampo(norm, [
              'matriculafolha',
              'matricula_folha',
              'matriculadp',
              'matricula_dp',
              'matricula_pmrc',
              'mat_folha',
              'mat_dp',
              'num_matricula',
              'numero_matricula',
              'matricula',
            ]).slice(0, 40) || undefined,
          inscricaoCiee:
            pegarCampo(norm, [
              'inscricaociee',
              'inscricao_ciee',
              'ciee',
              'num_ciee',
              'numero_ciee',
              'matricula_ciee',
            ]).slice(0, 60) || undefined,
          contaBanco:
            pegarCampo(norm, [
              'contabanco',
              'conta_banco',
              'contabancaria',
              'conta_bancaria',
              'dados_bancarios',
              'banco',
            ]).slice(0, 80) || undefined,
          ultimaFolhaPonto:
            normalizarUltimaFolhaPonto(
              pegarCampo(norm, [
                'ultimafolhaponto',
                'ultima_folha_ponto',
                'ultimafolha',
                'ultima_folha',
                'folha_ponto',
              ])
            ) || undefined,
          fotoEstagiario:
            pegarCaminhoFoto(norm, ['fotoestagiario', 'foto_estagiario', 'foto', 'imagem']) ||
            undefined,
          mesesAcumuladosCnpj: Math.min(
            120,
            Math.max(
              0,
              arredondar2(
                pegarNumero(norm, ['meses', 'meses_acumulados', 'meses_acumulados_cnpj'], 0)
              )
            )
          ),
          observacoes:
            pegarCampo(norm, ['observacoes', 'observacao', 'obs']).slice(0, 2000) || undefined,
        }),
      });
      return;
    }

    if (destino === 'tutores') {
      const tutorRes = montarTutorDeLinha(norm);
      if (!tutorRes.valido) {
        linhasInvalidas.push({
          linha,
          valido: false,
          erro: tutorRes.erro,
          chaveNatural: '',
          docIdDestino: '',
          acao: 'invalido',
          alteracoes: [],
          dadosMapeados: tutorRes.resumo,
        });
        return;
      }

      const existente = mapaUnicos.get(tutorRes.chaveNatural);
      if (existente) {
        duplicadasNoArquivo++;
        existente.dados = mesclarDadosTutor(existente.dados, tutorRes.dados);
      } else {
        mapaUnicos.set(tutorRes.chaveNatural, {
          linha,
          chaveNatural: tutorRes.chaveNatural,
          chaveFlexivel: tutorRes.chaveFlexivel,
          docIdPadrao: tutorRes.docIdPadrao,
          dados: tutorRes.dados,
        });
      }
      return;
    }

    // apenados (Serviço Comunitário — compatível com 04_Apenados_Servico_Comunitario.xlsx)
    const nome = pegarCampo(norm, ['nome', 'apenado', 'prestador']);
    const cpfRaw = pegarCampo(norm, ['cpf']);
    const cpfLimpo = limparDocumento(cpfRaw);
    const cpfValido = cpfLimpo.length > 0 && validarCPF(cpfLimpo.padStart(11, '0'));
    const cpf = cpfValido ? cpfLimpo.padStart(11, '0') : '';
    const processoPMRC = pegarCampo(norm, ['processopmrc', 'processo_pmrc']);
    const processoPJ = pegarCampo(norm, [
      'processopj',
      'processo_judicial',
      'processo',
      'num_processo',
    ]);
    const processoJudicial = processoPJ || processoPMRC;
    const dataInicio = normalizarDataISO(
      pegarCampo(norm, ['dt_inicio', 'dtinicio', 'data_inicio', 'inicio']),
      hojeISO()
    );
    const tempoPenaDias = Math.max(
      0,
      Math.min(
        10000,
        Math.round(pegarNumero(norm, ['tempo_da_pena', 'tempodapena', 'tempo_pena_dias', 'dias_pena'], 180))
      )
    );

    if (!nome || !processoJudicial) {
      linhasInvalidas.push({
        linha,
        valido: false,
        erro: !nome ? 'Nome ausente' : 'Processo judicial / PMRC ausente',
        chaveNatural: '',
        docIdDestino: '',
        acao: 'invalido',
        alteracoes: [],
        dadosMapeados: { nome },
      });
      return;
    }

    const procNorm = normalizarChave(processoJudicial);
    const chaveNatural = cpf
      ? `${cpf}|${procNorm}`
      : `proc|${procNorm}|${normalizarChave(nome)}`;
    const chaveFlexivel = procNorm || normalizarChave(processoPMRC) || cpf;
    const docIdPadrao = cpf
      ? idDeterministico('apen', cpf, processoJudicial)
      : idDeterministico('apen', processoJudicial, nome);

    const observacoesRaw = pegarCampo(norm, ['observacoes', 'observacao', 'obs']).slice(0, 2000);
    const penaDescricao = pegarCampo(norm, ['pena', 'pena_descricao', 'descricao_pena']).slice(0, 2000);
    const statusApenado = normalizarStatusApenado(
      pegarCampo(norm, ['status', 'situacao']),
      observacoesRaw,
      penaDescricao
    );

    if (mapaUnicos.has(chaveNatural)) duplicadasNoArquivo++;
    mapaUnicos.set(chaveNatural, {
      linha,
      chaveNatural,
      chaveFlexivel,
      docIdPadrao,
      dados: limparCamposVazios({
        codigoLegado: pegarCampo(norm, ['codigolegado', 'codigo_legado', 'cod', 'codigo']).slice(0, 40) || undefined,
        nome: nome.slice(0, 180),
        cpf: cpf || '',
        cpfMascarado: cpf ? mascararCPF(cpf) : 'Não informado',
        rg: pegarCampo(norm, ['rg']).slice(0, 30) || undefined,
        dataNascimento:
          normalizarDataISO(
            pegarCampo(norm, [
              'datanascimento',
              'dtnascimento',
              'dt_nascimento',
              'data_nascimento',
              'data_de_nascimento',
              'dtnasc',
              'dt_nasc',
              'nascimento',
            ])
          ) || undefined,
        processoJudicial: processoJudicial.slice(0, 80),
        processoPMRC: processoPMRC.slice(0, 80) || undefined,
        oficioTJ: pegarCampo(norm, ['oficiotj', 'oficio_tj']).slice(0, 80) || undefined,
        oficioPMRC: pegarCampo(norm, ['oficiopmrc', 'oficio_pmrc']).slice(0, 80) || undefined,
        varaComarca:
          pegarCampo(norm, ['vara', 'comarca', 'vara_comarca']).slice(0, 160) ||
          'Comarca de Rio Claro / TJ-RJ',
        secretariaLotacao:
          pegarCampo(norm, ['secretaria', 'secretaria_lotacao']).slice(0, 160) || undefined,
        localLotacao:
          pegarCampo(norm, ['localprestacao', 'local_prestacao', 'local', 'local_lotacao', 'lotacao']).slice(0, 180) ||
          undefined,
        responsavelLocal:
          pegarCampo(norm, ['chefiaimediata', 'chefia_imediata', 'responsavel', 'responsavel_local']).slice(0, 160) ||
          undefined,
        penaDescricao: penaDescricao || undefined,
        dataInicio,
        tempoPenaDias,
        dataFinalPrevista:
          normalizarDataISO(pegarCampo(norm, ['dt_final', 'dtfinal', 'data_final'])) ||
          calcularDataFinalPena(dataInicio, tempoPenaDias),
        cargaHorariaTotalPena: Math.max(
          0,
          Math.min(50000, arredondar2(pegarNumero(norm, ['carga_horaria', 'horas_pena', 'carga_horaria_total_pena'], 120)))
        ),
        horasCumpridasTotal: Math.max(
          0,
          Math.min(50000, arredondar2(pegarNumero(norm, ['horas_cumpridas', 'horas_cumpridas_total'], 0)))
        ),
        recebidaFrequencia: pegarBool(norm, ['recebidafrequencia', 'recebida_frequencia'], false),
        enviadaCarta: pegarBool(norm, ['enviadacarta', 'enviada_carta'], false),
        enviadaApresentacao: pegarBool(norm, ['enviadaapresentacao', 'enviada_apresentacao'], false),
        telefone: pegarCampo(norm, ['telefone', 'celular']).slice(0, 40) || undefined,
        endereco: montarEnderecoPlanilha(norm).slice(0, 300) || undefined,
        observacoes: observacoesRaw || undefined,
        status: statusApenado,
      }),
    });
  });

  // 5. Reconcilia cada registro único da planilha com os existentes no Firestore
  const linhasValidadas: LinhaValidadaImportacao[] = [];
  let novos = 0;
  let atualizar = 0;
  let identicos = 0;
  let duplicatasNoBanco = 0;
  let mudancasStatusConvocacao = 0;

  const claimedExistingIds = new Set<string>();
  const plannedDocIds = new Set<string>();

  for (const item of mapaUnicos.values()) {
    const matchesExatos = (indexExato.get(item.chaveNatural) ?? []).filter(
      (d) => !claimedExistingIds.has(d.id)
    );
    const matchDiretoId =
      matchesExatos.length === 0 && !claimedExistingIds.has(item.docIdPadrao)
        ? indexById.get(item.docIdPadrao)
        : undefined;
    const matchesFlex =
      matchesExatos.length === 0 && !matchDiretoId
        ? (indexFlex.get(item.chaveFlexivel) ?? []).filter((d) => !claimedExistingIds.has(d.id))
        : [];

    const todosMatches =
      matchesExatos.length > 0
        ? matchesExatos
        : matchDiretoId
          ? [matchDiretoId]
          : matchesFlex;
    const matchPorChaveFlexivel =
      matchesExatos.length === 0 && !matchDiretoId && matchesFlex.length > 0;

    if (todosMatches.length === 0) {
      // Garante que nunca geramos docIdDestino repetido nem colidimos com ID já existente no banco
      let docIdSeguro = item.docIdPadrao;
      if (indexById.has(docIdSeguro) || plannedDocIds.has(docIdSeguro)) {
        docIdSeguro = `${item.docIdPadrao.slice(0, 108)}_${hashFnv1a(
          `${item.chaveNatural}|${item.linha}`
        )}`;
      }
      plannedDocIds.add(docIdSeguro);
      novos++;
      linhasValidadas.push({
        linha: item.linha,
        valido: true,
        chaveNatural: item.chaveNatural,
        docIdDestino: docIdSeguro,
        acao: 'novo',
        alteracoes: [],
        dadosMapeados: item.dados,
      });
      continue;
    }

    // Escolhe o melhor registro principal (preferindo o de status mais avançado ou com mais campos preenchidos)
    const ordenados = [...todosMatches].sort((a, b) => {
      const scoreA =
        (PESO_STATUS_CANDIDATO[(a.data.status as StatusCandidato) || 'habilitado'] ?? 0) * 100 +
        Object.keys(a.data).length;
      const scoreB =
        (PESO_STATUS_CANDIDATO[(b.data.status as StatusCandidato) || 'habilitado'] ?? 0) * 100 +
        Object.keys(b.data).length;
      return scoreB - scoreA;
    });
    const principal = ordenados[0];
    claimedExistingIds.add(principal.id);
    plannedDocIds.add(principal.id);
    const duplicatasParaLimparIds = ordenados.slice(1).map((d) => {
      claimedExistingIds.add(d.id);
      return d.id;
    });
    if (duplicatasParaLimparIds.length > 0) {
      duplicatasNoBanco += duplicatasParaLimparIds.length;
    }

    let patch: Record<string, unknown> = {};
    let alteracoes: DiffCampoImportacao[] = [];
    let mudouStatusConv = false;

    if (destino === 'candidatos') {
      const m = mesclarCandidatoInteligente(principal.data, item.dados, modo);
      patch = m.patch;
      alteracoes = m.alteracoes;
      mudouStatusConv = m.mudouStatusConv;
    } else if (destino === 'cargos_vagas') {
      const m = mesclarRegistroGenerico(principal.data, item.dados, modo, [
        'codigo',
        'totalVagas',
        'vagasOcupadas',
        'nivelEscolaridade',
        'cargaHorariaSemanal',
        'salarioBase',
      ]);
      patch = m.patch;
      alteracoes = m.alteracoes;
    } else if (destino === 'estagiarios') {
      const m = mesclarRegistroGenerico(principal.data, item.dados, modo, [
        'codigoLegado',
        'rg',
        'dataNascimento',
        'sexo',
        'pcd',
        'email',
        'telefone',
        'endereco',
        'curso',
        'instituicaoEnsino',
        'nivel',
        'periodo',
        'turno',
        'secretaria',
        'setor',
        'tutorNome',
        'tipoRemuneracao',
        'seiNup',
        'matriculaFolha',
        'inscricaoCiee',
        'contaBanco',
        'ultimaFolhaPonto',
        'fotoEstagiario',
        'status',
        'mesesAcumuladosCnpj',
        'observacoes',
      ]);
      patch = m.patch;
      alteracoes = m.alteracoes;
    } else {
      const m = mesclarRegistroGenerico(principal.data, item.dados, modo, [
        'codigoLegado',
        'cpf',
        'cpfMascarado',
        'rg',
        'dataNascimento',
        'processoJudicial',
        'processoPMRC',
        'oficioTJ',
        'oficioPMRC',
        'varaComarca',
        'secretariaLotacao',
        'localLotacao',
        'responsavelLocal',
        'penaDescricao',
        'tempoPenaDias',
        'dataFinalPrevista',
        'cargaHorariaTotalPena',
        'horasCumpridasTotal',
        'recebidaFrequencia',
        'enviadaCarta',
        'enviadaApresentacao',
        'status',
        'telefone',
        'endereco',
        'observacoes',
      ]);
      patch = m.patch;
      alteracoes = m.alteracoes;
    }

    const temAlteracao = Object.keys(patch).length > 0;
    if (temAlteracao) {
      atualizar++;
      if (mudouStatusConv) mudancasStatusConvocacao++;
      linhasValidadas.push({
        linha: item.linha,
        valido: true,
        chaveNatural: item.chaveNatural,
        docIdDestino: principal.id,
        acao: 'atualizar',
        matchPorChaveFlexivel,
        duplicatasParaLimparIds,
        alteracoes,
        dadosMapeados: item.dados,
        patchAtualizacao: patch,
      });
    } else {
      identicos++;
      linhasValidadas.push({
        linha: item.linha,
        valido: true,
        chaveNatural: item.chaveNatural,
        docIdDestino: principal.id,
        acao: 'identico',
        matchPorChaveFlexivel,
        duplicatasParaLimparIds,
        alteracoes: [],
        dadosMapeados: item.dados,
      });
    }
  }

  // 5b. Planilha enxuta de atualização só de fotos (CPF + cli_ima / Foto Doc F / Foto Doc V)
  if (destino === 'candidatos' && atualizacoesFotosPorCpf.length > 0) {
    for (const itemFoto of atualizacoesFotosPorCpf) {
      const encontrados = (indexByCpf.get(itemFoto.cpf) ?? []).filter(
        (d) => !claimedExistingIds.has(d.id)
      );
      if (encontrados.length === 0) {
        linhasInvalidas.push({
          linha: itemFoto.linha,
          valido: false,
          erro: `CPF ${mascararCPF(itemFoto.cpf)} não encontrado no banco para vincular fotos`,
          chaveNatural: itemFoto.cpf,
          docIdDestino: '',
          acao: 'invalido',
          alteracoes: [],
          dadosMapeados: { cpf: itemFoto.cpf, ...itemFoto.dadosFotos },
        });
        continue;
      }
      for (const alvo of encontrados) {
        claimedExistingIds.add(alvo.id);
        const m = mesclarCandidatoInteligente(
          alvo.data,
          limparCamposVazios({
            ...itemFoto.dadosFotos,
            inscricao: itemFoto.inscricao,
          }),
          modo
        );
        if (Object.keys(m.patch).length > 0) {
          atualizar++;
          linhasValidadas.push({
            linha: itemFoto.linha,
            valido: true,
            chaveNatural: itemFoto.cpf,
            docIdDestino: alvo.id,
            acao: 'atualizar',
            matchPorChaveFlexivel: true,
            alteracoes: m.alteracoes,
            dadosMapeados: {
              nome: alvo.data.nome,
              cargoNome: alvo.data.cargoNome,
              cpf: itemFoto.cpf,
              ...itemFoto.dadosFotos,
            },
            patchAtualizacao: m.patch,
          });
        } else {
          identicos++;
          linhasValidadas.push({
            linha: itemFoto.linha,
            valido: true,
            chaveNatural: itemFoto.cpf,
            docIdDestino: alvo.id,
            acao: 'identico',
            alteracoes: [],
            dadosMapeados: {
              nome: alvo.data.nome,
              cargoNome: alvo.data.cargoNome,
              cpf: itemFoto.cpf,
              ...itemFoto.dadosFotos,
            },
          });
        }
      }
    }
  }

  // Ordena para destacar primeiro o que vai mudar (atualizar -> novo -> invalido -> identico)
  const ordemAcao: Record<AcaoLinhaSync, number> = {
    atualizar: 1,
    novo: 2,
    invalido: 3,
    identico: 4,
  };
  const todasLinhas = [...linhasValidadas, ...linhasInvalidas].sort(
    (a, b) => ordemAcao[a.acao] - ordemAcao[b.acao] || a.linha - b.linha
  );

  return {
    destino,
    modo,
    colunasDetectadas,
    totalLinhas: rows.length,
    validas: linhasValidadas.length,
    invalidas: linhasInvalidas.length,
    duplicadasNoArquivo,
    novos,
    atualizar,
    identicos,
    duplicatasNoBanco,
    mudancasStatusConvocacao,
    descartadosAnoAnterior,
    linhas: todasLinhas,
  };
}

async function analisarSincronizacaoSolicitacoes(params: {
  rows: Record<string, unknown>[];
  modo: ModoSincronizacaoPlanilha;
  colunasDetectadas: string[];
  existentesDocs: Array<{ id: string; data: Record<string, unknown> }>;
}): Promise<ResultadoPreviaImportacao> {
  const { rows, modo, colunasDetectadas, existentesDocs } = params;

  const indexById = new Map<string, { id: string; data: Record<string, unknown> }>();
  const indexExato = new Map<string, { id: string; data: Record<string, unknown> }>();
  const indexProto = new Map<string, { id: string; data: Record<string, unknown> }>();
  for (const d of existentesDocs) {
    indexById.set(d.id, d);
    const p = normalizarChave(String(d.data.protocolo || ''));
    const sei = normalizarChave(String(d.data.seiNup || ''));
    const sec = normalizarChave(String(d.data.secretaria || ''));
    if (p && sec) indexExato.set(`${p}|${sec}`, d);
    if (p) indexProto.set(p, d);
    if (sei) indexProto.set(sei, d);
  }

  const agrupados = new Map<
    string,
    {
      linha: number;
      protocolo: string;
      seiNup?: string;
      memorando?: string;
      editalCodigo?: string;
      secretaria: string;
      dataSolicitacao: string;
      justificativa?: string;
      itensMap: Map<string, ItemProcessoPlanilha>;
    }
  >();
  const linhasInvalidas: LinhaValidadaImportacao[] = [];

  rows.forEach((rawRow, idx) => {
    const linha = idx + 2;
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      norm[normalizarChave(k)] = v;
    }

    const protocolo =
      pegarCampo(norm, [
        'protocoloprocesso',
        'protocolo_processo',
        'protocolo',
        'processo',
        'memo',
        'codigosolicitacao',
      ]) || '';
    const secretaria =
      pegarCampo(norm, ['secretaria', 'orgao', 'solicitante_secretaria']) ||
      'Secretaria Municipal';

    if (!protocolo || protocolo.length < 1) {
      linhasInvalidas.push({
        linha,
        valido: false,
        erro: 'Protocolo / Processo ausente',
        chaveNatural: '',
        docIdDestino: '',
        acao: 'invalido',
        alteracoes: [],
        dadosMapeados: { secretaria },
      });
      return;
    }

    const dataSolicitacao = normalizarDataISO(
      pegarCampo(norm, ['datasolicitacao', 'data_solicitacao', 'datamemo', 'data_memo', 'data']),
      hojeISO()
    );
    const memo = pegarCampo(norm, ['memo']);
    const edital = pegarCampo(norm, ['edital']);
    const outras = pegarCampo(norm, ['outrasinformacoes', 'outras_informacoes', 'justificativa', 'obs']);
    const justificativaParts = [
      memo ? `Memo: ${memo}` : '',
      edital ? `Edital: ${edital}` : '',
      outras,
    ].filter(Boolean);

    const chaveGrupo = `${normalizarChave(protocolo)}|${normalizarChave(secretaria)}`;
    const grupo = agrupados.get(chaveGrupo) ?? {
      linha,
      protocolo: protocolo.slice(0, 60),
      seiNup: protocolo.slice(0, 60),
      memorando: memo ? memo.slice(0, 80) : undefined,
      editalCodigo: edital ? edital.slice(0, 120) : undefined,
      secretaria: secretaria.slice(0, 160),
      dataSolicitacao,
      justificativa: justificativaParts.join(' · ').slice(0, 2000) || undefined,
      itensMap: new Map<string, ItemProcessoPlanilha>(),
    };
    if (!grupo.memorando && memo) grupo.memorando = memo.slice(0, 80);
    if (!grupo.editalCodigo && edital) grupo.editalCodigo = edital.slice(0, 120);

    const cargoNome = pegarCampo(norm, [
      'cargosolicitado',
      'cargo_solicitado',
      'cargo',
      'cargo_nome',
      'funcao',
    ]);
    if (cargoNome && cargoNome.length >= 2) {
      const qtdSol = Math.max(
        1,
        Math.min(
          5000,
          Math.round(
            pegarNumero(norm, ['quantidadesolicitada', 'quantidade_solicitada', 'quantidade', 'qtd', 'vagas'], 1)
          )
        )
      );
      const qtdAt = Math.max(
        0,
        Math.min(
          5000,
          Math.round(
            pegarNumero(
              norm,
              ['quantidadeatendidaestimada', 'quantidade_atendida_estimada', 'quantidadeatendida', 'quantidade_atendida', 'atendidas'],
              0
            )
          )
        )
      );
      const cargoKey = normalizarChave(cargoNome);
      const itemId = idDeterministico('item', cargoNome);
      const prevItem = grupo.itensMap.get(cargoKey);
      if (prevItem) {
        prevItem.quantidadeSolicitada = Math.min(5000, prevItem.quantidadeSolicitada + qtdSol);
        prevItem.quantidadeAtendida = Math.max(prevItem.quantidadeAtendida, qtdAt);
      } else {
        grupo.itensMap.set(cargoKey, {
          id: itemId,
          cargoId: idDeterministico('cargo', cargoNome),
          cargoNome: cargoNome.slice(0, 180),
          quantidadeSolicitada: qtdSol,
          quantidadeAtendida: qtdAt,
          tipoProvimento: edital.toLowerCase().includes('seletivo')
            ? 'processo_seletivo'
            : 'efetivo',
        });
      }
    }

    agrupados.set(chaveGrupo, grupo);
  });

  const linhas: LinhaValidadaImportacao[] = [];
  let novos = 0;
  let atualizar = 0;
  let identicos = 0;

  for (const [chaveGrupo, g] of agrupados.entries()) {
    const itens = Array.from(g.itensMap.values());
    const totalSolicitado = Math.min(
      10000,
      itens.reduce((acc, it) => acc + it.quantidadeSolicitada, 0)
    );
    const status = calcularStatusSolicitacaoPorItens(itens);
    const payload = limparCamposVazios({
      protocolo: g.protocolo,
      seiNup: g.seiNup,
      memorando: g.memorando,
      editalCodigo: g.editalCodigo,
      secretaria: g.secretaria,
      justificativa: g.justificativa,
      dataSolicitacao: g.dataSolicitacao,
      status,
      totalSolicitado,
    });

    const docIdSugerido = idDeterministico('sol', g.protocolo, g.secretaria, g.dataSolicitacao);
    const match =
      indexExato.get(chaveGrupo) ??
      indexById.get(docIdSugerido) ??
      indexProto.get(normalizarChave(g.protocolo));

    if (!match) {
      novos++;
      linhas.push({
        linha: g.linha,
        valido: true,
        chaveNatural: chaveGrupo,
        docIdDestino: docIdSugerido,
        acao: 'novo',
        alteracoes: [],
        dadosMapeados: {
          ...payload,
          nome: `${g.protocolo} (${itens.length} cargo(s))`,
        },
        itensProcesso: itens,
      });
    } else if (modo === 'apenas_novos') {
      identicos++;
      linhas.push({
        linha: g.linha,
        valido: true,
        chaveNatural: chaveGrupo,
        docIdDestino: match.id,
        acao: 'identico',
        alteracoes: [],
        dadosMapeados: {
          ...payload,
          nome: `${g.protocolo} (${itens.length} cargo(s))`,
        },
        itensProcesso: itens,
      });
    } else {
      const m = mesclarRegistroGenerico(match.data, payload, modo, [
        'seiNup',
        'justificativa',
        'totalSolicitado',
        'status',
      ]);
      const temItens = itens.length > 0;
      if (Object.keys(m.patch).length > 0 || temItens) {
        atualizar++;
        const alts = [...m.alteracoes];
        if (temItens) {
          alts.push({
            campo: 'Cargos/Itens',
            antes: 'mesclar',
            depois: `${itens.length} cargo(s)`,
          });
        }
        linhas.push({
          linha: g.linha,
          valido: true,
          chaveNatural: chaveGrupo,
          docIdDestino: match.id,
          acao: 'atualizar',
          alteracoes: alts,
          dadosMapeados: {
            ...payload,
            nome: `${g.protocolo} (${itens.length} cargo(s))`,
          },
          patchAtualizacao: m.patch,
          itensProcesso: itens,
        });
      } else {
        identicos++;
        linhas.push({
          linha: g.linha,
          valido: true,
          chaveNatural: chaveGrupo,
          docIdDestino: match.id,
          acao: 'identico',
          alteracoes: [],
          dadosMapeados: {
            ...payload,
            nome: `${g.protocolo} (${itens.length} cargo(s))`,
          },
          itensProcesso: itens,
        });
      }
    }
  }

  return {
    destino: 'solicitacoes',
    modo,
    colunasDetectadas,
    totalLinhas: rows.length,
    validas: linhas.length,
    invalidas: linhasInvalidas.length,
    duplicadasNoArquivo: Math.max(0, rows.length - linhasInvalidas.length - linhas.length),
    novos,
    atualizar,
    identicos,
    duplicatasNoBanco: 0,
    mudancasStatusConvocacao: 0,
    linhas: [...linhas, ...linhasInvalidas],
  };
}

async function analisarSincronizacaoDocumentosApenados(params: {
  rows: Record<string, unknown>[];
  modo: ModoSincronizacaoPlanilha;
  colunasDetectadas: string[];
  existentesDocs: Array<{ id: string; data: Record<string, unknown> }>;
}): Promise<ResultadoPreviaImportacao> {
  const { rows, modo, colunasDetectadas, existentesDocs } = params;

  // Carrega apenados existentes para vincular cada expediente ao registro real do prestador
  const apenadosDocs = await carregarTodosDocumentosColecao('apenados');
  const apenadoPorProc = new Map<string, { id: string; nome: string }>();
  const apenadoPorCpf = new Map<string, { id: string; nome: string }>();
  const apenadoPorNome = new Map<string, { id: string; nome: string }>();

  for (const ap of apenadosDocs) {
    const info = { id: ap.id, nome: String(ap.data.nome || '') };
    const pPmrc = normalizarChave(String(ap.data.processoPMRC || ''));
    const pPj = normalizarChave(String(ap.data.processoJudicial || ''));
    const cpf = limparDocumento(String(ap.data.cpf || ''));
    const nome = normalizarChave(info.nome);
    if (pPmrc) apenadoPorProc.set(pPmrc, info);
    if (pPj) apenadoPorProc.set(pPj, info);
    if (cpf) apenadoPorCpf.set(cpf, info);
    if (nome) apenadoPorNome.set(nome, info);
  }

  const indexById = new Map<string, { id: string; data: Record<string, unknown> }>();
  for (const d of existentesDocs) {
    indexById.set(d.id, d);
  }

  const linhasValidadas: LinhaValidadaImportacao[] = [];
  const linhasInvalidas: LinhaValidadaImportacao[] = [];
  const vistos = new Set<string>();
  let duplicadasNoArquivo = 0;
  let novos = 0;
  let atualizar = 0;
  let identicos = 0;

  rows.forEach((rawRow, idx) => {
    const linha = idx + 2;
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      norm[normalizarChave(k)] = v;
    }

    const codDoc = pegarCampo(norm, ['codigodocumento', 'coddocumento', 'codigo', 'id']);
    const tipoOrig = pegarCampo(norm, ['tipodocumento', 'tipo_documento', 'tipo']);
    const numDoc = pegarCampo(norm, ['numdocumento', 'num_documento', 'numero', 'numeracao']);
    const dataEmissao = normalizarDataISO(
      pegarCampo(norm, ['datadocumento', 'data_documento', 'dataemissao', 'data_emissao', 'data']),
      hojeISO()
    );
    const procRef = pegarCampo(norm, ['processo', 'processoreferencia', 'processo_referencia']);
    const procPj = pegarCampo(norm, ['processopj', 'processo_pj', 'processo_judicial']);
    const apenadoNomePlanilha = pegarCampo(norm, ['apenadonome', 'apenado_nome', 'nome']);
    const apenadoCpf = limparDocumento(pegarCampo(norm, ['apenadocpf', 'apenado_cpf', 'cpf']));
    const destinatario = pegarCampo(norm, ['destinatario']);
    const tratamento = pegarCampo(norm, ['tratamento']);
    const texto = pegarCampo(norm, ['texto', 'textohtml', 'texto_html', 'conteudo']);
    const comentario = pegarCampo(norm, ['comentario', 'observacoes', 'obs']);

    if (!tipoOrig && !texto && !procRef && !destinatario) {
      linhasInvalidas.push({
        linha,
        valido: false,
        erro: 'Linha vazia sem tipo de documento, texto ou processo',
        chaveNatural: '',
        docIdDestino: '',
        acao: 'invalido',
        alteracoes: [],
        dadosMapeados: {},
      });
      return;
    }

    const matchApenado =
      (procRef ? apenadoPorProc.get(normalizarChave(procRef)) : undefined) ??
      (procPj ? apenadoPorProc.get(normalizarChave(procPj)) : undefined) ??
      (apenadoCpf ? apenadoPorCpf.get(apenadoCpf) : undefined) ??
      (apenadoNomePlanilha ? apenadoPorNome.get(normalizarChave(apenadoNomePlanilha)) : undefined);

    const apenadoId =
      matchApenado?.id ||
      idDeterministico('apen_ref', procRef || procPj || apenadoNomePlanilha || codDoc || String(linha));
    const apenadoNomeFinal = matchApenado?.nome || apenadoNomePlanilha || undefined;
    const processoFinal = procRef || procPj || undefined;
    const tipoDocumento = normalizarTipoDocumentoApenado(tipoOrig);
    const anoExtraido = Number(dataEmissao.slice(0, 4)) || new Date().getFullYear();
    const assunto = [
      tipoOrig || tipoDocumento,
      numDoc ? `nº ${numDoc}` : '',
      processoFinal ? `Proc. ${processoFinal}` : '',
      apenadoNomeFinal ? `— ${apenadoNomeFinal}` : '',
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 240);

    const chaveNatural = codDoc
      ? `doc_${normalizarChave(codDoc)}`
      : `${normalizarChave(processoFinal || '')}|${normalizarChave(tipoOrig)}|${normalizarChave(numDoc)}|${dataEmissao}|${normalizarChave(destinatario).slice(0, 20)}`;

    if (vistos.has(chaveNatural)) {
      duplicadasNoArquivo++;
      return;
    }
    vistos.add(chaveNatural);

    const docIdDestino = idDeterministico('docap', chaveNatural);
    const payload = limparCamposVazios({
      apenadoId,
      apenadoNome: apenadoNomeFinal?.slice(0, 180),
      processoReferencia: processoFinal?.slice(0, 80),
      tipoDocumento,
      tipoDocumentoOriginal: tipoOrig.slice(0, 120) || undefined,
      numero: numDoc.slice(0, 60) || undefined,
      ano: anoExtraido,
      destinatario: destinatario.slice(0, 220) || undefined,
      tratamento: tratamento.slice(0, 120) || undefined,
      informarPena: pegarBool(norm, ['informarpena', 'informar_pena'], false),
      assunto,
      textoHtml: texto.slice(0, 30000) || assunto,
      comentario: comentario.slice(0, 1500) || undefined,
      dataEmissao,
    });

    const resumoDisplay = {
      ...payload,
      nome: `${tipoOrig || tipoDocumento}${numDoc ? ` nº ${numDoc}` : ''}${
        apenadoNomeFinal ? ` — ${apenadoNomeFinal}` : ''
      }`,
      processoJudicial: processoFinal,
    };

    const existing = indexById.get(docIdDestino);
    if (!existing) {
      novos++;
      linhasValidadas.push({
        linha,
        valido: true,
        chaveNatural,
        docIdDestino,
        acao: 'novo',
        alteracoes: [],
        dadosMapeados: resumoDisplay,
      });
    } else if (modo === 'apenas_novos') {
      identicos++;
      linhasValidadas.push({
        linha,
        valido: true,
        chaveNatural,
        docIdDestino: existing.id,
        acao: 'identico',
        alteracoes: [],
        dadosMapeados: resumoDisplay,
      });
    } else {
      const m = mesclarRegistroGenerico(existing.data, payload, modo, [
        'apenadoNome',
        'processoReferencia',
        'destinatario',
        'tratamento',
        'assunto',
        'textoHtml',
        'comentario',
        'dataEmissao',
        'numero',
      ]);
      // Se antes estava com vínculo provisório apen_ref_ e agora achou o apenado real, atualiza apenadoId
      if (
        matchApenado?.id &&
        String(existing.data.apenadoId || '').startsWith('apen_ref_') &&
        existing.data.apenadoId !== matchApenado.id
      ) {
        m.patch.apenadoId = matchApenado.id;
        m.alteracoes.push({
          campo: 'Vínculo Apenado',
          antes: 'pendente',
          depois: matchApenado.nome || matchApenado.id,
        });
      }
      if (Object.keys(m.patch).length > 0) {
        atualizar++;
        linhasValidadas.push({
          linha,
          valido: true,
          chaveNatural,
          docIdDestino: existing.id,
          acao: 'atualizar',
          alteracoes: m.alteracoes,
          dadosMapeados: resumoDisplay,
          patchAtualizacao: m.patch,
        });
      } else {
        identicos++;
        linhasValidadas.push({
          linha,
          valido: true,
          chaveNatural,
          docIdDestino: existing.id,
          acao: 'identico',
          alteracoes: [],
          dadosMapeados: resumoDisplay,
        });
      }
    }
  });

  const ordemAcao: Record<AcaoLinhaSync, number> = {
    atualizar: 1,
    novo: 2,
    invalido: 3,
    identico: 4,
  };
  const todasLinhas = [...linhasValidadas, ...linhasInvalidas].sort(
    (a, b) => ordemAcao[a.acao] - ordemAcao[b.acao] || a.linha - b.linha
  );

  return {
    destino: 'apenados_documentos',
    modo,
    colunasDetectadas,
    totalLinhas: rows.length,
    validas: linhasValidadas.length,
    invalidas: linhasInvalidas.length,
    duplicadasNoArquivo,
    novos,
    atualizar,
    identicos,
    duplicatasNoBanco: 0,
    mudancasStatusConvocacao: 0,
    linhas: todasLinhas,
  };
}

async function analisarSincronizacaoContratosEstagio(params: {
  rows: Record<string, unknown>[];
  modo: ModoSincronizacaoPlanilha;
  colunasDetectadas: string[];
  existentesDocs: Array<{ id: string; data: Record<string, unknown> }>;
}): Promise<ResultadoPreviaImportacao> {
  const { rows, modo, colunasDetectadas, existentesDocs } = params;

  const estagiariosDocs = await carregarTodosDocumentosColecao('estagiarios');
  const estByCpf = new Map<string, { id: string; nome: string }>();
  const estByCodigo = new Map<string, { id: string; nome: string }>();
  const estByCiee = new Map<string, { id: string; nome: string }>();
  const estByNome = new Map<string, { id: string; nome: string }>();

  for (const e of estagiariosDocs) {
    const nome = String(e.data.nome || '').trim();
    const cpf = limparDocumento(String(e.data.cpf || ''));
    const cod = normalizarChave(String(e.data.codigoLegado || ''));
    const ciee = normalizarChave(String(e.data.inscricaoCiee || ''));
    const nomeKey = normalizarChave(nome);
    if (cpf) estByCpf.set(cpf, { id: e.id, nome });
    if (cod) estByCodigo.set(cod, { id: e.id, nome });
    if (ciee) estByCiee.set(ciee, { id: e.id, nome });
    if (nomeKey && !estByNome.has(nomeKey)) estByNome.set(nomeKey, { id: e.id, nome });
  }

  const existByNumero = new Map<string, { id: string; data: Record<string, unknown> }>();
  const existByEstPeriodo = new Map<string, { id: string; data: Record<string, unknown> }>();
  const existByEstInicio = new Map<string, Array<{ id: string; data: Record<string, unknown> }>>();
  const existByEstunico = new Map<string, Array<{ id: string; data: Record<string, unknown> }>>();

  for (const d of existentesDocs) {
    const eid = String(d.data.estagiarioId || '').trim();
    const num = normalizarChave(String(d.data.numeroContrato || ''));
    const di = String(d.data.dataInicio || '').trim();
    const df = String(d.data.dataFinal || '').trim();
    if (eid && num) existByNumero.set(`${eid}|${num}`, d);
    if (eid && di && df) existByEstPeriodo.set(`${eid}|${di}|${df}`, d);
    if (eid && di) {
      const arr = existByEstInicio.get(`${eid}|${di}`) ?? [];
      arr.push(d);
      existByEstInicio.set(`${eid}|${di}`, arr);
    }
    if (eid) {
      const arr = existByEstunico.get(eid) ?? [];
      arr.push(d);
      existByEstunico.set(eid, arr);
    }
  }

  const linhasValidadas: LinhaValidadaImportacao[] = [];
  const linhasInvalidas: LinhaValidadaImportacao[] = [];
  const vistosNoArquivo = new Set<string>();
  let duplicadasNoArquivo = 0;
  let novos = 0;
  let atualizar = 0;
  let identicos = 0;

  rows.forEach((rawRow, idx) => {
    const linha = idx + 2;
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      norm[normalizarChave(k)] = v;
    }

    const cpfLimpo = limparDocumento(pegarCampo(norm, ['cpf', 'cpf_estagiario', 'cpfestagiario']));
    const cpfPad = cpfLimpo.length >= 9 ? cpfLimpo.padStart(11, '0') : '';
    const codEst = normalizarChave(
      pegarCampo(norm, [
        'codigo_estagiario',
        'codigoestagiario',
        'cod_estagiario',
        'codestagiario',
        'id_estagiario',
        'idestagiario',
        'estagiario_id',
        'codigo',
      ])
    );
    const cieeEst = normalizarChave(
      pegarCampo(norm, ['inscricaociee', 'inscricao_ciee', 'ciee', 'num_ciee'])
    );
    const nomeEst = pegarCampo(norm, ['nome', 'estagiario', 'nome_estagiario', 'nomeestagiario']);

    const estMatch =
      (cpfPad && estByCpf.get(cpfPad)) ||
      (codEst && estByCodigo.get(codEst)) ||
      (cieeEst && estByCiee.get(cieeEst)) ||
      (nomeEst && estByNome.get(normalizarChave(nomeEst))) ||
      undefined;

    if (!estMatch) {
      linhasInvalidas.push({
        linha,
        valido: false,
        erro: 'Estagiário não localizado (verifique CPF, Código legado, CIEE ou Nome). Importe os Estagiários antes.',
        chaveNatural: '',
        docIdDestino: '',
        acao: 'invalido',
        alteracoes: [],
        dadosMapeados: { nome: nomeEst || cpfLimpo || codEst },
      });
      return;
    }

    const numeroContratoRaw = pegarCampo(norm, [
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
    ]);
    const dataInicio = normalizarDataISO(
      pegarCampo(norm, ['data_inicio', 'datainicio', 'dt_inicio', 'dtinicio', 'inicio', 'vigencia_inicio'])
    );
    const dataFinal = normalizarDataISO(
      pegarCampo(norm, ['data_final', 'datafinal', 'dt_final', 'dtfinal', 'termino', 'fim', 'vigencia_fim'])
    );

    if (!numeroContratoRaw && !dataInicio) {
      linhasInvalidas.push({
        linha,
        valido: false,
        erro: 'Informe ao menos o Número do Contrato ou a Data de Início.',
        chaveNatural: '',
        docIdDestino: '',
        acao: 'invalido',
        alteracoes: [],
        dadosMapeados: { nome: estMatch.nome },
      });
      return;
    }

    const numeroContrato = (
      numeroContratoRaw || `TCE-${(dataInicio || hojeISO()).slice(0, 7)}-${linha}`
    ).slice(0, 60);

    const inicioEfetivo = dataInicio || hojeISO();
    const finalEfetivo = dataFinal || inicioEfetivo;
    const prazoMeses = Math.min(60, Math.max(0, calcularPrazoMesesContrato(inicioEfetivo, finalEfetivo)));
    const tipoRaw = pegarCampo(norm, ['tipo', 'tipo_contrato', 'tipocontrato']).toLowerCase();
    const tipoContrato = tipoRaw.includes('adit')
      ? 'aditivo'
      : tipoRaw.includes('renov')
        ? 'renovacao'
        : 'inicial';
    const regimeRaw = pegarCampo(norm, ['regime', 'tipo_remuneracao', 'remuneracao']);
    const regime = regimeRaw ? normalizarRegimeEstagio(regimeRaw) : 'remunerado';
    const valorBolsa = arredondar2(
      Math.max(0, pegarNumero(norm, ['valor_bolsa', 'valorbolsa', 'bolsa'], PARAMETROS_ESTAGIO_PADRAO.valorBolsa))
    );
    const valorTransporte = arredondar2(
      Math.max(
        0,
        pegarNumero(
          norm,
          ['valor_transporte', 'valortransporte', 'transporte', 'vale_transporte'],
          PARAMETROS_ESTAGIO_PADRAO.valorTransporte
        )
      )
    );
    const valorTaxaCiee = arredondar2(
      Math.max(
        0,
        pegarNumero(norm, ['taxa_ciee', 'taxaciee', 'valor_taxa_ciee', 'taxa'], PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee)
      )
    );
    const seiNup =
      pegarCampo(norm, ['sei', 'sei_nup', 'seinup', 'processo_sei', 'processo']).slice(0, 60) || undefined;

    const chaveNatural = `${estMatch.id}|${normalizarChave(numeroContrato)}|${dataInicio || ''}`;
    if (vistosNoArquivo.has(chaveNatural)) {
      duplicadasNoArquivo++;
      return;
    }
    vistosNoArquivo.add(chaveNatural);

    // Tenta localizar contrato já existente no banco (evita duplicação e corrige números sintéticos TCE-...)
    let existente =
      existByNumero.get(`${estMatch.id}|${normalizarChave(numeroContrato)}`) ||
      (dataInicio && dataFinal ? existByEstPeriodo.get(`${estMatch.id}|${dataInicio}|${dataFinal}`) : undefined);
    let matchPorChaveFlexivel = false;
    if (!existente && dataInicio) {
      const porInicio = existByEstInicio.get(`${estMatch.id}|${dataInicio}`) ?? [];
      if (porInicio.length === 1) {
        existente = porInicio[0];
        matchPorChaveFlexivel = true;
      }
    }
    if (!existente && !dataInicio && numeroContratoRaw) {
      // Planilha simplificada contendo apenas CPF/Nome + NumeroContrato para preencher contrato único do estagiário
      const contratosDoEst = existByEstunico.get(estMatch.id) ?? [];
      if (contratosDoEst.length === 1) {
        existente = contratosDoEst[0];
        matchPorChaveFlexivel = true;
      }
    }

    const dadosMapeados = limparCamposVazios({
      estagiarioId: estMatch.id,
      nome: `${estMatch.nome} — Contrato ${numeroContrato}`,
      numeroContrato,
      tipoContrato,
      dataInicio: dataInicio || (existente ? String(existente.data.dataInicio || hojeISO()) : inicioEfetivo),
      dataFinal: dataFinal || (existente ? String(existente.data.dataFinal || finalEfetivo) : finalEfetivo),
      prazoMeses: dataInicio && dataFinal ? prazoMeses : Number(existente?.data.prazoMeses || prazoMeses),
      valorBolsa,
      valorTransporte,
      valorTaxaCiee,
      regime,
      ativo: (dataFinal || String(existente?.data.dataFinal || finalEfetivo)) >= hojeISO(),
      seiNup,
    });

    const docIdPadrao = idDeterministico('ctr', estMatch.id, numeroContrato, inicioEfetivo);

    if (!existente) {
      novos++;
      linhasValidadas.push({
        linha,
        valido: true,
        chaveNatural,
        docIdDestino: docIdPadrao,
        acao: 'novo',
        alteracoes: [],
        dadosMapeados,
      });
      return;
    }

    if (modo === 'apenas_novos') {
      identicos++;
      linhasValidadas.push({
        linha,
        valido: true,
        chaveNatural,
        docIdDestino: existente.id,
        acao: 'identico',
        matchPorChaveFlexivel,
        alteracoes: [],
        dadosMapeados,
      });
      return;
    }

    const patch: Record<string, unknown> = {};
    const alteracoes: DiffCampoImportacao[] = [];
    const numAtual = String(existente.data.numeroContrato || '').trim();
    const numAtualEhSintetico = !numAtual || /^TCE-\d{4}-\d{2}-\d+$/i.test(numAtual);

    if (
      numeroContratoRaw &&
      numeroContrato !== numAtual &&
      (modo === 'sobrescrever_tudo' || numAtualEhSintetico)
    ) {
      patch.numeroContrato = numeroContrato;
      alteracoes.push({ campo: 'numeroContrato', antes: numAtual || '—', depois: numeroContrato });
    }
    if (dataInicio && dataInicio !== String(existente.data.dataInicio || '') && (modo === 'sobrescrever_tudo' || !existente.data.dataInicio)) {
      patch.dataInicio = dataInicio;
      alteracoes.push({ campo: 'dataInicio', antes: String(existente.data.dataInicio || '—'), depois: dataInicio });
    }
    if (dataFinal && dataFinal !== String(existente.data.dataFinal || '') && (modo === 'sobrescrever_tudo' || !existente.data.dataFinal)) {
      patch.dataFinal = dataFinal;
      patch.prazoMeses = prazoMeses;
      patch.ativo = dataFinal >= hojeISO();
      alteracoes.push({ campo: 'dataFinal', antes: String(existente.data.dataFinal || '—'), depois: dataFinal });
    }
    if (seiNup && seiNup !== String(existente.data.seiNup || '') && (modo === 'sobrescrever_tudo' || !existente.data.seiNup)) {
      patch.seiNup = seiNup;
      alteracoes.push({ campo: 'seiNup', antes: String(existente.data.seiNup || '—'), depois: seiNup });
    }

    if (Object.keys(patch).length > 0) {
      atualizar++;
      linhasValidadas.push({
        linha,
        valido: true,
        chaveNatural,
        docIdDestino: existente.id,
        acao: 'atualizar',
        matchPorChaveFlexivel,
        alteracoes,
        dadosMapeados,
        patchAtualizacao: patch,
      });
    } else {
      identicos++;
      linhasValidadas.push({
        linha,
        valido: true,
        chaveNatural,
        docIdDestino: existente.id,
        acao: 'identico',
        matchPorChaveFlexivel,
        alteracoes: [],
        dadosMapeados,
      });
    }
  });

  const ordemAcao: Record<AcaoLinhaSync, number> = {
    atualizar: 1,
    novo: 2,
    invalido: 3,
    identico: 4,
  };
  const todasLinhas = [...linhasValidadas, ...linhasInvalidas].sort(
    (a, b) => ordemAcao[a.acao] - ordemAcao[b.acao] || a.linha - b.linha
  );

  return {
    destino: 'contratos_estagio',
    modo,
    colunasDetectadas,
    totalLinhas: rows.length,
    validas: linhasValidadas.length,
    invalidas: linhasInvalidas.length,
    duplicadasNoArquivo,
    novos,
    atualizar,
    identicos,
    duplicatasNoBanco: 0,
    mudancasStatusConvocacao: 0,
    linhas: todasLinhas,
  };
}

// =============================================================================
// EXECUTOR EM LOTE COM UPSERT INTELIGENTE E LIMPEZA OPCIONAL DE DUPLICATAS
// =============================================================================

export async function executarSincronizacaoPlanilha(params: {
  previa: ResultadoPreviaImportacao;
  removerDuplicatasAntigas?: boolean;
  podeRemoverDuplicatas?: boolean;
  onProgress?: (mensagem: string) => void;
}): Promise<ResultadoExecucaoImportacao> {
  const user = getCurrentUser();
  if (!user) throw new Error('Faça login para importar registros.');

  const { previa, removerDuplicatasAntigas = false, podeRemoverDuplicatas = false } = params;
  const alvos = previa.linhas.filter((l) => l.valido && (l.acao === 'novo' || l.acao === 'atualizar'));
  const limparIdsSet = new Set<string>();

  if (removerDuplicatasAntigas && podeRemoverDuplicatas) {
    for (const l of previa.linhas) {
      if (l.duplicatasParaLimparIds && l.duplicatasParaLimparIds.length > 0) {
        for (const dupId of l.duplicatasParaLimparIds) {
          limparIdsSet.add(dupId);
        }
      }
    }
  }
  const limparIds = Array.from(limparIdsSet);

  let novos = 0;
  let atualizados = 0;
  let itensProcessoGravados = 0;
  let duplicatasRemovidas = 0;
  const nowIso = new Date().toISOString();

  const montarPayloadLimpo = (dadosMapeados: Record<string, unknown>) => {
    const limpo: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dadosMapeados)) {
      if (
        (previa.destino === 'solicitacoes' ||
          previa.destino === 'apenados_documentos' ||
          previa.destino === 'contratos_estagio') &&
        k === 'nome'
      ) {
        continue;
      }
      if (previa.destino === 'apenados_documentos' && k === 'processoJudicial') {
        continue;
      }
      if (v !== undefined && v !== null && v !== '') limpo[k] = v;
    }
    return limpo;
  };

  const CHUNK_SIZE = 200;
  for (let i = 0; i < alvos.length; i += CHUNK_SIZE) {
    const slice = alvos.slice(i, i + CHUNK_SIZE);
    params.onProgress?.(
      `Sincronizando registros ${i + 1} a ${Math.min(i + slice.length, alvos.length)} de ${alvos.length}...`
    );
    const ops: GasBatchOperation[] = [];
    let novosChunk = 0;
    let atualizadosChunk = 0;

    for (const item of slice) {
      if (item.acao === 'novo') {
        const limpo = montarPayloadLimpo(item.dadosMapeados);
        ops.push({
          colecao: previa.destino as ColecaoGas,
          id: item.docIdDestino,
          record: {
            ...limpo,
            createdBy: user.uid,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          merge: true,
        });
        novosChunk++;
      } else if (
        item.acao === 'atualizar' &&
        item.patchAtualizacao &&
        Object.keys(item.patchAtualizacao).length > 0
      ) {
        ops.push({
          colecao: previa.destino as ColecaoGas,
          id: item.docIdDestino,
          record: {
            ...item.patchAtualizacao,
            updatedAt: nowIso,
          },
          merge: true,
        });
        atualizadosChunk++;
      } else if (item.acao === 'atualizar' && previa.destino === 'solicitacoes') {
        atualizadosChunk++;
      }
    }

    if (ops.length > 0) {
      await gasBatchUpsert(ops);
    }
    novos += novosChunk;
    atualizados += atualizadosChunk;
  }

  // Grava / mescla itens filhos das Solicitações de Secretarias na aba solicitacoes_itens
  if (previa.destino === 'solicitacoes') {
    const todosItensExistentes = await gasGetCollection<Record<string, unknown>>('solicitacoes_itens');
    const existPorSol = new Map<string, Map<string, { id: string; data: Record<string, unknown> }>>();
    for (const it of todosItensExistentes) {
      const solId = String(it.solicitacaoId || '');
      const id = String(it.id || '');
      if (!solId || !id) continue;
      const mapa = existPorSol.get(solId) ?? new Map();
      mapa.set(normalizarChave(String(it.cargoNome || '')), { id, data: it });
      existPorSol.set(solId, mapa);
    }

    const itensOps: GasBatchOperation[] = [];
    for (const sol of alvos) {
      if (!sol.itensProcesso || sol.itensProcesso.length === 0) continue;
      const existByCargo = existPorSol.get(sol.docIdDestino) ?? new Map();
      for (const it of sol.itensProcesso) {
        const exist = existByCargo.get(normalizarChave(it.cargoNome));
        if (exist) {
          const qtdAtFinal =
            previa.modo === 'sobrescrever_tudo'
              ? it.quantidadeAtendida
              : Math.max(Number(exist.data.quantidadeAtendida || 0), it.quantidadeAtendida);
          itensOps.push({
            colecao: 'solicitacoes_itens',
            id: exist.id,
            record: {
              solicitacaoId: sol.docIdDestino,
              quantidadeSolicitada: it.quantidadeSolicitada,
              quantidadeAtendida: qtdAtFinal,
              updatedAt: nowIso,
            },
            merge: true,
          });
          itensProcessoGravados++;
        } else {
          itensOps.push({
            colecao: 'solicitacoes_itens',
            id: it.id,
            record: {
              solicitacaoId: sol.docIdDestino,
              cargoId: it.cargoId,
              cargoNome: it.cargoNome,
              quantidadeSolicitada: it.quantidadeSolicitada,
              quantidadeAtendida: it.quantidadeAtendida,
              tipoProvimento: it.tipoProvimento,
              createdBy: user.uid,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
            merge: false,
          });
          itensProcessoGravados++;
        }
      }
    }
    if (itensOps.length > 0) {
      await gasBatchUpsert(itensOps);
    }
  }

  // Recalcula mesesAcumuladosCnpj dos estagiários afetados após sincronizar contratos_estagio
  if (previa.destino === 'contratos_estagio' && alvos.length > 0) {
    const estAfetados = new Set<string>();
    for (const item of alvos) {
      const eid = String(item.dadosMapeados.estagiarioId || '').trim();
      if (eid) estAfetados.add(eid);
    }
    if (estAfetados.size > 0) {
      params.onProgress?.('Recalculando teto acumulado de 24 meses dos estagiários afetados...');
      const todosContratos = await gasGetCollection<Record<string, unknown>>('contratos_estagio');
      const somaPorEst = new Map<string, number>();
      for (const c of todosContratos) {
        const eid = String(c.estagiarioId || '').trim();
        if (!eid || !estAfetados.has(eid)) continue;
        somaPorEst.set(eid, (somaPorEst.get(eid) || 0) + Number(c.prazoMeses || 0));
      }
      const estOps: GasBatchOperation[] = Array.from(estAfetados).map((estId) => ({
        colecao: 'estagiarios',
        id: estId,
        record: {
          mesesAcumuladosCnpj: Math.min(120, arredondar2(somaPorEst.get(estId) || 0)),
          updatedAt: nowIso,
        },
        merge: true,
      }));
      if (estOps.length > 0) {
        await gasBatchUpsert(estOps);
      }
    }
  }

  // Remoção opcional de duplicatas antigas detectadas na planilha (admin_rh)
  if (limparIds.length > 0) {
    params.onProgress?.(`Removendo ${limparIds.length} registro(s) duplicado(s) antigo(s)...`);
    duplicatasRemovidas = await gasBatchDelete(previa.destino as ColecaoGas, limparIds);
  }

  // Invalida o cache local da coleção sincronizada para refletir imediatamente nas telas
  if (previa.destino === 'solicitacoes') {
    invalidateRepoCache('solicitacoes', 'solicitacoes_itens');
  } else if (previa.destino === 'contratos_estagio') {
    invalidateRepoCache('contratos_estagio', 'estagiarios');
  } else {
    invalidateRepoCache(previa.destino);
  }

  await registrarAuditoriaLGPD({
    acao: 'importar_planilha',
    entidade: previa.destino,
    resumo: `Sincronização inteligente (${previa.modo}): ${novos} novo(s), ${atualizados} completado(s)/corrigido(s), ${previa.identicos} idêntico(s)${
      duplicatasRemovidas > 0 ? `, ${duplicatasRemovidas} duplicata(s) antiga(s) removida(s)` : ''
    }.`,
  });

  return {
    novos,
    atualizados,
    identicos: previa.identicos,
    duplicatasRemovidas,
    itensProcessoGravados,
  };
}

// =============================================================================
// IMPORTAÇÃO ESPECIALIZADA DE TUTORES (CSV LEGADO ACCESS / EXCEL)
// =============================================================================

export const CAMINHO_CSV_TUTORES_LEGADO = '/assets/aistudio/Tutor_6535694d.csv';

function limparTextoSimples(valor: string): string {
  return (valor || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function limparEmailTutor(valor: string): string {
  return (valor || '')
    .replace(/^mailto:/i, '')
    .replace(/\s+/g, '')
    .trim();
}

function normalizarNomeTutor(valor?: string): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function montarTutorDeLinha(norm: Record<string, unknown>):
  | {
      valido: true;
      chaveNatural: string;
      chaveFlexivel: string;
      docIdPadrao: string;
      dados: Record<string, unknown>;
    }
  | {
      valido: false;
      erro: string;
      resumo: Record<string, unknown>;
    } {
  const nome = limparTextoSimples(
    pegarCampo(norm, ['nome', 'tutor', 'nome_tutor', 'supervisor', 'nome_completo'])
  );
  if (!nome || nome.length < 2 || /^[.\-_/\\,;]+$/.test(nome)) {
    return {
      valido: false,
      erro: 'Linha sem nome válido de tutor (registro vazio ou descartável no Access)',
      resumo: { nome },
    };
  }

  const codigoLegado = limparTextoSimples(
    pegarCampo(norm, ['codigo', 'cod', 'codigo_legado', 'codigolegado', 'cod_tutor', 'id_tutor'])
  );
  const cpfRaw = pegarCampo(norm, ['cpf_tutor', 'cpftutor', 'cpf', 'documento']);
  const cpfDigits = limparDocumento(cpfRaw);
  const cpf = cpfDigits.length >= 10 ? cpfDigits.padStart(11, '0').slice(0, 11) : '';
  const matricula = limparTextoSimples(pegarCampo(norm, ['matricula', 'mat']));
  const cargo = limparTextoSimples(pegarCampo(norm, ['cargo', 'funcao']));
  const formacao = limparTextoSimples(
    pegarCampo(norm, ['formacao', 'formacao_academica', 'curso', 'graduacao'])
  );
  const registroConselho = limparTextoSimples(
    pegarCampo(norm, ['registro', 'registro_conselho', 'registroconselho', 'conselho', 'cr'])
  );
  const setor = limparTextoSimples(pegarCampo(norm, ['local', 'setor', 'unidade', 'lotacao']));
  const secretariaRaw = limparTextoSimples(pegarCampo(norm, ['secretaria', 'orgao']));
  const secretaria = resolverSecretariaCanonica({
    secretariaRaw,
    setorRaw: setor,
  }).secretariaEfetiva;
  const email = limparEmailTutor(pegarCampo(norm, ['email', 'e_mail']));
  const telefone = limparTextoSimples(pegarCampo(norm, ['celular', 'telefone', 'fone', 'contato']));
  const atividades1 = limparTextoSimples(pegarCampo(norm, ['atividades1', 'atividade1', 'atividade_1']));
  const atividades2 = limparTextoSimples(pegarCampo(norm, ['atividades2', 'atividade2', 'atividade_2']));
  const atividades3 = limparTextoSimples(pegarCampo(norm, ['atividades3', 'atividade3', 'atividade_3']));
  const observacoes = limparTextoSimples(pegarCampo(norm, ['observacoes', 'observacao', 'obs']));
  const statusRaw = pegarCampo(norm, ['status', 'situacao', 'ativo']).toLowerCase();
  const ativo = statusRaw
    ? !statusRaw.includes('inativ') && statusRaw !== 'nao' && statusRaw !== 'não' && statusRaw !== '0'
    : true;

  const nomeChave = normalizarChave(nome);
  const chaveNatural = cpf || `nome_${nomeChave}`;
  const chaveFlexivel = nomeChave;
  const docIdPadrao = cpf ? `tut_${cpf}` : idDeterministico('tut', nome, secretaria);

  return {
    valido: true,
    chaveNatural,
    chaveFlexivel,
    docIdPadrao,
    dados: limparCamposVazios({
      codigoLegado: codigoLegado.slice(0, 40) || undefined,
      nome: nome.slice(0, 160),
      cpf: cpf || undefined,
      cpfMascarado: cpf ? mascararCPF(cpf) : undefined,
      matricula: matricula.slice(0, 40) || undefined,
      cargo: cargo.slice(0, 140) || undefined,
      formacao: formacao.slice(0, 160) || undefined,
      registroConselho: registroConselho.slice(0, 60) || undefined,
      secretaria: secretaria.slice(0, 160),
      setor: setor.slice(0, 180) || undefined,
      email: email.slice(0, 180) || undefined,
      telefone: telefone.slice(0, 40) || undefined,
      atividades1: atividades1.slice(0, 500) || undefined,
      atividades2: atividades2.slice(0, 500) || undefined,
      atividades3: atividades3.slice(0, 500) || undefined,
      observacoes: observacoes.slice(0, 1000) || undefined,
      ativo,
    }),
  };
}

function mesclarDadosTutor(
  base: Record<string, unknown>,
  novo: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(novo)) {
    if (v === undefined || v === null || v === '') continue;
    const atual = out[k];
    if (atual === undefined || atual === null || atual === '') {
      out[k] = v;
      continue;
    }
    if (k === 'codigoLegado') {
      const partes = new Set(
        `${String(atual)}, ${String(v)}`
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
      out[k] = Array.from(partes).join(', ').slice(0, 40);
      continue;
    }
    // Prefere a versão mais informativa quando a nova tem mais conteúdo (ex.: e-mail corporativo mais recente ou formação detalhada)
    if (typeof v === 'string' && typeof atual === 'string' && v.length > atual.length) {
      out[k] = v;
    }
  }
  return out;
}

export interface ItemPreviaImportacaoTutor {
  chave: string;
  docIdDestino: string;
  acao: 'novo' | 'enriquecer' | 'identico';
  tutorExistenteId?: string;
  camposEnriquecidos: string[];
  codigosLegados: string[];
  dados: Omit<TutorEstagio, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  estagiariosParaVincular: Array<{ id: string; nome: string }>;
}

export interface ResultadoPreviaImportacaoTutoresLocal {
  totalLinhasArquivo: number;
  ignoradas: Array<{ linha: number; motivo: string }>;
  duplicatasConsolidadas: number;
  novos: number;
  enriquecer: number;
  identicos: number;
  totalEstagiariosParaVincular: number;
  itens: ItemPreviaImportacaoTutor[];
}

export function analisarImportacaoTutoresLocal(
  rows: Record<string, unknown>[],
  tutoresExistentes: TutorEstagio[],
  estagiarios: Estagiario[]
): ResultadoPreviaImportacaoTutoresLocal {
  const ignoradas: Array<{ linha: number; motivo: string }> = [];
  const consolidados = new Map<
    string,
    {
      chaveNatural: string;
      docIdPadrao: string;
      codigos: Set<string>;
      dados: Record<string, unknown>;
    }
  >();
  let duplicatasConsolidadas = 0;

  rows.forEach((rawRow, idx) => {
    const linha = idx + 2;
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      norm[normalizarChave(k)] = v;
    }

    const res = montarTutorDeLinha(norm);
    if (!res.valido) {
      ignoradas.push({ linha, motivo: res.erro });
      return;
    }

    const cod = String(res.dados.codigoLegado || '').trim();
    const existente = consolidados.get(res.chaveNatural);
    if (existente) {
      duplicatasConsolidadas++;
      if (cod) existente.codigos.add(cod);
      existente.dados = mesclarDadosTutor(existente.dados, res.dados);
    } else {
      const codigos = new Set<string>();
      if (cod) codigos.add(cod);
      consolidados.set(res.chaveNatural, {
        chaveNatural: res.chaveNatural,
        docIdPadrao: res.docIdPadrao,
        codigos,
        dados: res.dados,
      });
    }
  });

  // Índices de tutores já gravados no Google Sheets
  const existPorCpf = new Map<string, TutorEstagio>();
  const existPorNome = new Map<string, TutorEstagio>();
  const existPorCodigo = new Map<string, TutorEstagio>();
  for (const t of tutoresExistentes) {
    const cpf = limparDocumento(t.cpf || '');
    if (cpf) existPorCpf.set(cpf, t);
    const nn = normalizarNomeTutor(t.nome);
    if (nn && !existPorNome.has(nn)) existPorNome.set(nn, t);
    if (t.codigoLegado) {
      t.codigoLegado
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((c) => existPorCodigo.set(c, t));
    }
  }

  const CAMPOS_ENRIQUECIVEIS: Array<{
    key: keyof Omit<TutorEstagio, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
    label: string;
  }> = [
    { key: 'codigoLegado', label: 'Cód. Access' },
    { key: 'cpf', label: 'CPF' },
    { key: 'matricula', label: 'Matrícula' },
    { key: 'cargo', label: 'Cargo' },
    { key: 'formacao', label: 'Formação' },
    { key: 'registroConselho', label: 'Registro Conselho' },
    { key: 'setor', label: 'Local/Setor' },
    { key: 'email', label: 'E-mail' },
    { key: 'telefone', label: 'Celular/Telefone' },
    { key: 'atividades1', label: 'Atividade 1' },
    { key: 'atividades2', label: 'Atividade 2' },
    { key: 'atividades3', label: 'Atividade 3' },
  ];

  const itens: ItemPreviaImportacaoTutor[] = [];
  let novos = 0;
  let enriquecer = 0;
  let identicos = 0;
  let totalEstagiariosParaVincular = 0;

  for (const reg of consolidados.values()) {
    const d = reg.dados;
    const cpf = String(d.cpf || '');
    const nome = String(d.nome || '');
    const nomeNorm = normalizarNomeTutor(nome);

    let match: TutorEstagio | undefined =
      (cpf ? existPorCpf.get(cpf) : undefined) || existPorNome.get(nomeNorm);
    if (!match) {
      for (const cod of reg.codigos) {
        const byCod = existPorCodigo.get(cod);
        if (byCod) {
          match = byCod;
          break;
        }
      }
    }

    const docIdDestino = match?.id || reg.docIdPadrao;

    // Identifica estagiários que possuem o nome deste tutor em texto mas ainda sem tutorId apontando para docIdDestino
    const estagiariosParaVincular: Array<{ id: string; nome: string }> = [];
    for (const est of estagiarios) {
      if (!est.id) continue;
      if (est.tutorId === docIdDestino) continue;
      const nomeTutorEst = normalizarNomeTutor(est.tutorNome);
      if (nomeTutorEst && nomeTutorEst === nomeNorm) {
        estagiariosParaVincular.push({ id: est.id, nome: est.nome });
      }
    }
    totalEstagiariosParaVincular += estagiariosParaVincular.length;

    const dadosFinal: Omit<TutorEstagio, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
      codigoLegado: (String(d.codigoLegado || '') || match?.codigoLegado || undefined) as string | undefined,
      nome: match?.nome || nome,
      cpf: (cpf || match?.cpf || undefined) as string | undefined,
      cpfMascarado: ((cpf ? mascararCPF(cpf) : '') || match?.cpfMascarado || undefined) as string | undefined,
      matricula: (String(d.matricula || '') || match?.matricula || undefined) as string | undefined,
      cargo: (String(d.cargo || '') || match?.cargo || undefined) as string | undefined,
      formacao: (String(d.formacao || '') || match?.formacao || undefined) as string | undefined,
      registroConselho: (String(d.registroConselho || '') || match?.registroConselho || undefined) as string | undefined,
      secretaria: match?.secretaria && match.secretaria !== 'Administração'
        ? match.secretaria
        : String(d.secretaria || match?.secretaria || 'Administração'),
      setor: (match?.setor || String(d.setor || '') || undefined) as string | undefined,
      email: (match?.email || String(d.email || '') || undefined) as string | undefined,
      telefone: (match?.telefone || String(d.telefone || '') || undefined) as string | undefined,
      atividades1: (match?.atividades1 || String(d.atividades1 || '') || undefined) as string | undefined,
      atividades2: (match?.atividades2 || String(d.atividades2 || '') || undefined) as string | undefined,
      atividades3: (match?.atividades3 || String(d.atividades3 || '') || undefined) as string | undefined,
      observacoes: (match?.observacoes || String(d.observacoes || '') || undefined) as string | undefined,
      ativo: match ? match.ativo : d.ativo !== false,
    };

    if (!match) {
      novos++;
      itens.push({
        chave: reg.chaveNatural,
        docIdDestino,
        acao: 'novo',
        camposEnriquecidos: [],
        codigosLegados: Array.from(reg.codigos),
        dados: dadosFinal,
        estagiariosParaVincular,
      });
      continue;
    }

    const camposEnriquecidos: string[] = [];
    for (const c of CAMPOS_ENRIQUECIVEIS) {
      const atualVal = String(match[c.key] ?? '').trim();
      const novoVal = String(dadosFinal[c.key] ?? '').trim();
      if (!atualVal && novoVal) {
        camposEnriquecidos.push(c.label);
      }
    }
    if (
      (!match.secretaria || match.secretaria === 'Administração') &&
      String(d.secretaria || '').trim() &&
      String(d.secretaria || '').trim() !== 'Administração'
    ) {
      camposEnriquecidos.push('Secretaria');
    }

    if (camposEnriquecidos.length > 0) {
      enriquecer++;
      itens.push({
        chave: reg.chaveNatural,
        docIdDestino,
        acao: 'enriquecer',
        tutorExistenteId: match.id,
        camposEnriquecidos,
        codigosLegados: Array.from(reg.codigos),
        dados: dadosFinal,
        estagiariosParaVincular,
      });
    } else {
      identicos++;
      itens.push({
        chave: reg.chaveNatural,
        docIdDestino,
        acao: 'identico',
        tutorExistenteId: match.id,
        camposEnriquecidos: [],
        codigosLegados: Array.from(reg.codigos),
        dados: dadosFinal,
        estagiariosParaVincular,
      });
    }
  }

  // Ordena: novos primeiro, depois enriquecer, depois idênticos, alfabeticamente
  const pesoAcao = { novo: 0, enriquecer: 1, identico: 2 };
  itens.sort((a, b) => {
    const diff = pesoAcao[a.acao] - pesoAcao[b.acao];
    if (diff !== 0) return diff;
    return a.dados.nome.localeCompare(b.dados.nome);
  });

  return {
    totalLinhasArquivo: rows.length,
    ignoradas,
    duplicatasConsolidadas,
    novos,
    enriquecer,
    identicos,
    totalEstagiariosParaVincular,
    itens,
  };
}
