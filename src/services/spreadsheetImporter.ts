import * as XLSX from 'xlsx';
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type { StatusCandidato, StatusSolicitacao } from '../types/database.ts';
import {
  arredondar2,
  calcularDataFinalPena,
  formatarDataBR,
  hojeISO,
  limparDocumento,
  mascararCPF,
  validarCPF,
} from './domainRules.ts';
import { registrarAuditoriaLGPD } from './rhRepository.ts';
import { diagnosticarAnoCandidato } from './databaseSanitizer.ts';

export type DestinoImportacao =
  | 'candidatos'
  | 'solicitacoes'
  | 'cargos_vagas'
  | 'estagiarios'
  | 'apenados';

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

function pegarNumero(rowNorm: Record<string, unknown>, aliases: string[], padrao = 0): number {
  for (const alias of aliases) {
    const val = rowNorm[alias];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      const cleaned = String(val)
        .replace(/[R$\s]/g, '')
        .replace(/\.(?=\d{3}(?:[,.]|$))/g, '')
        .replace(',', '.');
      const num = Number(cleaned);
      if (Number.isFinite(num)) return num;
    }
  }
  return padrao;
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
  if (/^\d{4}-\d{2}-\d{2}/.test(limpo)) return limpo.slice(0, 10);
  const br = limpo.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (br) {
    return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  const serial = Number(limpo);
  if (Number.isFinite(serial) && serial > 20000 && serial < 70000) {
    const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString().slice(0, 10);
    }
  }
  return fallback;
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
  seiNup: 'SEI',
  numeracaoConvocacao: 'Numeração',
  eventoComparecimento: 'Evento/Data',
  editalCodigo: 'Edital',
  inscricao: 'Inscrição',
  rg: 'RG',
  dataNascimento: 'Nascimento',
  sexo: 'Sexo',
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
  justificativa: 'Justificativa',
  curso: 'Curso',
  instituicaoEnsino: 'Instituição',
  mesesAcumuladosCnpj: 'Meses acum.',
  horasCumpridasTotal: 'Horas cumpridas',
  localLotacao: 'Local lotação',
  secretariaLotacao: 'Secretaria',
};

function formatarValorCurto(v: unknown): string {
  if (v === undefined || v === null || v === '') return 'vazio';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  const s = String(v);
  return s.length > 36 ? `${s.slice(0, 33)}...` : s;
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
    cols.has('vagasocupadas') ||
    cols.has('vagas_ocupadas') ||
    cols.has('cargos_efetivos')
  ) {
    sugerido = 'cargos_vagas';
  } else if (
    nArq.includes('apenad') ||
    cols.has('processopj') ||
    cols.has('processo_judicial') ||
    cols.has('tempo_da_pena') ||
    cols.has('tempo_pena_dias')
  ) {
    sugerido = 'apenados';
  } else if (
    nArq.includes('estagiari') ||
    cols.has('inscricao_ciee') ||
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

function montarEnderecoPlanilha(norm: Record<string, unknown>): string {
  const completo = pegarCampo(norm, [
    'enderecocompleto',
    'endereco_completo',
    'residencia',
  ]);
  if (completo) return completo;

  const rua = pegarCampo(norm, ['endereco', 'logradouro', 'rua']);
  const num = pegarCampo(norm, ['num', 'numero', 'numero_end']);
  const comp = pegarCampo(norm, ['complemento', 'comp']);
  const bairro = pegarCampo(norm, ['bairro']);
  const mun = pegarCampo(norm, ['municipio', 'cidade']);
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
    seiNup: seiNup.slice(0, 60) || undefined,
    secretariaDestino: secretariaDestino.slice(0, 160) || undefined,
    numeracaoConvocacao: numeracaoConvocacao.slice(0, 60) || undefined,
    eventoComparecimento: eventoComparecimento.slice(0, 120) || undefined,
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
    'seiNup',
    'secretariaDestino',
    'numeracaoConvocacao',
    'eventoComparecimento',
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
          antes: formatarValorCurto(valAtual),
          depois: formatarValorCurto(valNovo),
        });
      }
    } else if (
      atualVazio ||
      (typeof valNovo === 'number' && valNovo > 0 && Number(valAtual ?? 0) !== valNovo)
    ) {
      patch[campo] = valNovo;
      alteracoes.push({
        campo: LABELS_CAMPOS[campo] || campo,
        antes: formatarValorCurto(valAtual),
        depois: formatarValorCurto(valNovo),
      });
    }
  }

  return { patch, alteracoes };
}

// =============================================================================
// ANALISADOR INTELIGENTE COM RECONCILIAÇÃO AO VIVO NO FIRESTORE
// =============================================================================

async function carregarTodosDocumentosColecao(
  colecao: string,
  maxDocs = 25000
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const PAGE_SIZE = 2500;
  const resultados: Array<{ id: string; data: Record<string, unknown> }> = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

  while (resultados.length < maxDocs) {
    const colRef = collection(db, colecao);
    const snap: QuerySnapshot<DocumentData> = cursor
      ? await getDocs(query(colRef, orderBy(documentId()), startAfter(cursor), limit(PAGE_SIZE)))
      : await getDocs(query(colRef, orderBy(documentId()), limit(PAGE_SIZE)));
    if (snap.empty) break;

    for (const d of snap.docs) {
      resultados.push({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      });
    }

    if (snap.docs.length < PAGE_SIZE) break;
    cursor = snap.docs[snap.docs.length - 1];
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

  // 2. Caso especial: PROCESSOS DE SECRETARIAS (agrupa várias linhas de cargos no mesmo processo)
  if (destino === 'solicitacoes') {
    return analisarSincronizacaoSolicitacoes({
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
    } else if (destino === 'apenados') {
      const cpf = limparDocumento(String(d.cpf || ''));
      const proc = normalizarChave(String(d.processoJudicial || ''));
      if (cpf && proc) addIndex(indexExato, `${cpf}|${proc}`, item);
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
        Math.min(100000, Math.round(pegarNumero(norm, ['totalvagas', 'total_vagas', 'total', 'vagas'], 0)))
      );
      const vagasOcupadas = Math.max(
        0,
        Math.min(
          100000,
          Math.round(pegarNumero(norm, ['vagasocupadas', 'vagas_ocupadas', 'ocupados', 'ocupadas'], 0))
        )
      );
      const ch = Math.round(pegarNumero(norm, ['cargahoraria', 'carga_horaria', 'carga_horaria_semanal', 'ch'], 0));
      const salario = pegarNumero(norm, ['salario', 'salario_base', 'sal_estat'], -1);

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
          regime: 'estatutario',
          cargaHorariaSemanal: ch >= 1 && ch <= 60 ? ch : undefined,
          salarioBase: salario >= 0 && salario <= 1000000 ? arredondar2(salario) : undefined,
          ativo: true,
        }),
      });
      return;
    }

    if (destino === 'estagiarios') {
      const nome = pegarCampo(norm, ['nome', 'estagiario', 'nome_completo']);
      const cpfRaw = pegarCampo(norm, ['cpf', 'cpf_estagiario']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');
      const secretaria = pegarCampo(norm, ['secretaria', 'lotacao', 'orgao']) || 'Administração';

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

      const stRaw = pegarCampo(norm, ['status', 'situacao']).toLowerCase();
      const status =
        stRaw.includes('deslig') || stRaw.includes('encerr') || stRaw.includes('inativ')
          ? 'desligado'
          : stRaw.includes('susp')
            ? 'suspenso'
            : 'ativo';

      if (mapaUnicos.has(cpf)) duplicadasNoArquivo++;
      mapaUnicos.set(cpf, {
        linha,
        chaveNatural: cpf,
        chaveFlexivel: cpf,
        docIdPadrao: `est_${cpf}`,
        dados: limparCamposVazios({
          nome: nome.slice(0, 180),
          cpf,
          cpfMascarado: mascararCPF(cpf),
          rg: pegarCampo(norm, ['rg', 'identidade']).slice(0, 30) || undefined,
          dataNascimento:
            normalizarDataISO(pegarCampo(norm, ['data_de_nascimento', 'data_nascimento', 'nascimento'])) ||
            undefined,
          pcd: pegarBool(norm, ['pcd', 'deficiente', 'deficiencia'], false),
          email: pegarCampo(norm, ['email', 'e_mail']).slice(0, 180) || undefined,
          telefone: pegarCampo(norm, ['telefone', 'celular', 'fone']).slice(0, 40) || undefined,
          endereco: montarEnderecoPlanilha(norm).slice(0, 300) || undefined,
          curso: pegarCampo(norm, ['curso', 'formacao']).slice(0, 160) || undefined,
          instituicaoEnsino:
            pegarCampo(norm, ['instituicao', 'instituicao_ensino', 'escola', 'faculdade']).slice(0, 180) ||
            undefined,
          nivel: 'superior',
          secretaria: secretaria.slice(0, 160),
          tutorNome: pegarCampo(norm, ['tutor_nome', 'tutor', 'supervisor']).slice(0, 160) || undefined,
          tipoRemuneracao: pegarCampo(norm, ['tipo_remuneracao', 'tiporenumeracao', 'regime'])
            .toLowerCase()
            .includes('nao')
            ? 'nao_remunerado'
            : 'remunerado',
          status,
          mesesAcumuladosCnpj: Math.min(
            120,
            Math.max(0, arredondar2(pegarNumero(norm, ['meses', 'meses_acumulados', 'meses_acumulados_cnpj'], 0)))
          ),
          observacoes: pegarCampo(norm, ['observacao', 'observacoes', 'obs']).slice(0, 2000) || undefined,
        }),
      });
      return;
    }

    // apenados
    const nome = pegarCampo(norm, ['nome', 'apenado', 'prestador']);
    const cpfRaw = pegarCampo(norm, ['cpf']);
    const cpf = limparDocumento(cpfRaw).padStart(11, '0');
    const processoJudicial = pegarCampo(norm, [
      'processo',
      'processo_judicial',
      'processopj',
      'num_processo',
    ]);
    const dataInicio = normalizarDataISO(
      pegarCampo(norm, ['dt_inicio', 'dtinicio', 'data_inicio', 'inicio']),
      hojeISO()
    );
    const tempoPenaDias = Math.max(
      0,
      Math.min(10000, Math.round(pegarNumero(norm, ['tempo_da_pena', 'tempodapena', 'tempo_pena_dias', 'dias_pena'], 180)))
    );

    if (!nome || !validarCPF(cpf) || !processoJudicial) {
      linhasInvalidas.push({
        linha,
        valido: false,
        erro: !nome
          ? 'Nome ausente'
          : !processoJudicial
            ? 'Processo judicial ausente'
            : `CPF inválido (${cpfRaw || 'vazio'})`,
        chaveNatural: '',
        docIdDestino: '',
        acao: 'invalido',
        alteracoes: [],
        dadosMapeados: { nome },
      });
      return;
    }

    const chaveNatural = `${cpf}|${normalizarChave(processoJudicial)}`;
    const docIdPadrao = idDeterministico('apen', cpf, processoJudicial);
    if (mapaUnicos.has(chaveNatural)) duplicadasNoArquivo++;
    mapaUnicos.set(chaveNatural, {
      linha,
      chaveNatural,
      chaveFlexivel: cpf,
      docIdPadrao,
      dados: limparCamposVazios({
        nome: nome.slice(0, 180),
        cpf,
        cpfMascarado: mascararCPF(cpf),
        rg: pegarCampo(norm, ['rg']).slice(0, 30) || undefined,
        processoJudicial: processoJudicial.slice(0, 80),
        varaComarca:
          pegarCampo(norm, ['vara', 'comarca', 'vara_comarca']).slice(0, 160) ||
          'Comarca de Rio Claro / TJ-RJ',
        secretariaLotacao:
          pegarCampo(norm, ['secretaria', 'secretaria_lotacao']).slice(0, 160) || undefined,
        localLotacao:
          pegarCampo(norm, ['local', 'local_lotacao', 'localprestacao', 'lotacao']).slice(0, 180) ||
          undefined,
        responsavelLocal:
          pegarCampo(norm, ['chefiaimediata', 'responsavel', 'responsavel_local']).slice(0, 160) ||
          undefined,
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
        telefone: pegarCampo(norm, ['telefone', 'celular']).slice(0, 40) || undefined,
        endereco: montarEnderecoPlanilha(norm).slice(0, 300) || undefined,
        observacoes: pegarCampo(norm, ['observacoes', 'obs']).slice(0, 2000) || undefined,
        status: 'ativo',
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
        'rg',
        'dataNascimento',
        'email',
        'telefone',
        'endereco',
        'curso',
        'instituicaoEnsino',
        'secretaria',
        'tutorNome',
        'status',
        'mesesAcumuladosCnpj',
        'observacoes',
      ]);
      patch = m.patch;
      alteracoes = m.alteracoes;
    } else {
      const m = mesclarRegistroGenerico(principal.data, item.dados, modo, [
        'rg',
        'varaComarca',
        'secretariaLotacao',
        'localLotacao',
        'responsavelLocal',
        'tempoPenaDias',
        'dataFinalPrevista',
        'cargaHorariaTotalPena',
        'horasCumpridasTotal',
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
      secretaria: secretaria.slice(0, 160),
      dataSolicitacao,
      justificativa: justificativaParts.join(' · ').slice(0, 2000) || undefined,
      itensMap: new Map<string, ItemProcessoPlanilha>(),
    };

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

// =============================================================================
// EXECUTOR EM LOTE COM UPSERT INTELIGENTE E LIMPEZA OPCIONAL DE DUPLICATAS
// =============================================================================

export async function executarSincronizacaoPlanilha(params: {
  previa: ResultadoPreviaImportacao;
  removerDuplicatasAntigas?: boolean;
  podeRemoverDuplicatas?: boolean;
  onProgress?: (mensagem: string) => void;
}): Promise<ResultadoExecucaoImportacao> {
  const user = auth.currentUser;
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

  const montarPayloadLimpo = (dadosMapeados: Record<string, unknown>) => {
    const limpo: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dadosMapeados)) {
      if (previa.destino === 'solicitacoes' && k === 'nome') continue;
      if (v !== undefined && v !== null && v !== '') limpo[k] = v;
    }
    return limpo;
  };

  try {
    const CHUNK_SIZE = 200;
    for (let i = 0; i < alvos.length; i += CHUNK_SIZE) {
      const slice = alvos.slice(i, i + CHUNK_SIZE);
      params.onProgress?.(
        `Sincronizando registros ${i + 1} a ${Math.min(i + slice.length, alvos.length)} de ${alvos.length}...`
      );
      const batch = writeBatch(db);
      let ops = 0;
      let novosChunk = 0;
      let atualizadosChunk = 0;

      for (const item of slice) {
        const ref = doc(db, previa.destino, item.docIdDestino);
        if (item.acao === 'novo') {
          const limpo = montarPayloadLimpo(item.dadosMapeados);
          batch.set(ref, {
            ...limpo,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          novosChunk++;
          ops++;
        } else if (
          item.acao === 'atualizar' &&
          item.patchAtualizacao &&
          Object.keys(item.patchAtualizacao).length > 0
        ) {
          batch.update(ref, {
            ...item.patchAtualizacao,
            updatedAt: serverTimestamp(),
          });
          atualizadosChunk++;
          ops++;
        } else if (item.acao === 'atualizar' && previa.destino === 'solicitacoes') {
          atualizadosChunk++;
        }
      }

      if (ops > 0) {
        try {
          await batch.commit();
          novos += novosChunk;
          atualizados += atualizadosChunk;
        } catch (batchErr) {
          // Fallback resiliente por registro: se algum documento já existia (ex.: corrida entre prévia e gravação)
          // converte set -> update sem sobrescrever createdAt/createdBy, evitando PERMISSION_DENIED no lote inteiro.
          console.warn(
            `[Importador] Lote ${i + 1}-${i + slice.length} rejeitado em bloco; executando reconciliação individual...`,
            batchErr
          );
          for (const item of slice) {
            const ref = doc(db, previa.destino, item.docIdDestino);
            if (item.acao === 'novo') {
              const limpo = montarPayloadLimpo(item.dadosMapeados);
              const snap = await getDoc(ref);
              if (snap.exists()) {
                await updateDoc(ref, {
                  ...limpo,
                  updatedAt: serverTimestamp(),
                });
                atualizados++;
              } else {
                await setDoc(ref, {
                  ...limpo,
                  createdBy: user.uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                novos++;
              }
            } else if (
              item.acao === 'atualizar' &&
              item.patchAtualizacao &&
              Object.keys(item.patchAtualizacao).length > 0
            ) {
              const snap = await getDoc(ref);
              if (snap.exists()) {
                const atual = snap.data() as Record<string, unknown>;
                const patchFinal: Record<string, unknown> = { ...item.patchAtualizacao };
                // Garante invariante Firestore de exclusividade mútua em candidatos ao mesclar com doc real
                if (previa.destino === 'candidatos') {
                  const compFinal = Boolean(
                    'compareceu' in patchFinal ? patchFinal.compareceu : atual.compareceu
                  );
                  const docFinal = Boolean(
                    'documentacaoOk' in patchFinal ? patchFinal.documentacaoOk : atual.documentacaoOk
                  );
                  const naoCompFinal = Boolean(
                    'naoCompareceu' in patchFinal ? patchFinal.naoCompareceu : atual.naoCompareceu
                  );
                  if (naoCompFinal && (compFinal || docFinal)) {
                    patchFinal.naoCompareceu = false;
                  }
                }
                await updateDoc(ref, {
                  ...patchFinal,
                  updatedAt: serverTimestamp(),
                });
                atualizados++;
              } else {
                const limpo = montarPayloadLimpo(item.dadosMapeados);
                await setDoc(ref, {
                  ...limpo,
                  createdBy: user.uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                novos++;
              }
            } else if (item.acao === 'atualizar' && previa.destino === 'solicitacoes') {
              atualizados++;
            }
          }
        }
      } else {
        atualizados += atualizadosChunk;
      }
    }

    // Grava / mescla itens filhos das Solicitações de Secretarias
    if (previa.destino === 'solicitacoes') {
      for (const sol of alvos) {
        if (!sol.itensProcesso || sol.itensProcesso.length === 0) continue;
        const existSnap = await getDocs(
          query(collection(db, 'solicitacoes', sol.docIdDestino, 'itens'), limit(200))
        );
        const existByCargo = new Map<string, { id: string; data: Record<string, unknown> }>();
        existSnap.docs.forEach((d) => {
          const data = d.data() as Record<string, unknown>;
          existByCargo.set(normalizarChave(String(data.cargoNome || '')), { id: d.id, data });
        });

        const batch = writeBatch(db);
        let ops = 0;
        for (const it of sol.itensProcesso) {
          const exist = existByCargo.get(normalizarChave(it.cargoNome));
          if (exist) {
            const qtdAtFinal =
              previa.modo === 'sobrescrever_tudo'
                ? it.quantidadeAtendida
                : Math.max(Number(exist.data.quantidadeAtendida || 0), it.quantidadeAtendida);
            batch.update(doc(db, 'solicitacoes', sol.docIdDestino, 'itens', exist.id), {
              quantidadeSolicitada: it.quantidadeSolicitada,
              quantidadeAtendida: qtdAtFinal,
              updatedAt: serverTimestamp(),
            });
            ops++;
            itensProcessoGravados++;
          } else {
            batch.set(doc(db, 'solicitacoes', sol.docIdDestino, 'itens', it.id), {
              solicitacaoId: sol.docIdDestino,
              cargoId: it.cargoId,
              cargoNome: it.cargoNome,
              quantidadeSolicitada: it.quantidadeSolicitada,
              quantidadeAtendida: it.quantidadeAtendida,
              tipoProvimento: it.tipoProvimento,
              createdBy: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            ops++;
            itensProcessoGravados++;
          }
        }
        if (ops > 0) await batch.commit();
      }
    }

    // Remoção opcional de duplicatas antigas detectadas no Firestore (admin_rh)
    if (limparIds.length > 0) {
      params.onProgress?.(`Removendo ${limparIds.length} registro(s) duplicado(s) antigo(s)...`);
      for (let i = 0; i < limparIds.length; i += CHUNK_SIZE) {
        const slice = limparIds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const dupId of slice) {
          batch.delete(doc(db, previa.destino, dupId));
          duplicatasRemovidas++;
        }
        await batch.commit();
      }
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, previa.destino);
  }
}
