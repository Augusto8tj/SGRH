import { auth } from '../lib/firebase.ts';
import { baixarBlob } from './documentEngine.ts';
import { hojeISO } from './domainRules.ts';
import { registrarAuditoriaLGPD } from './rhRepository.ts';

// =============================================================================
// PROTOCOLO PMRC-BRIDGE v1 — INTEGRAÇÃO SGRH → DOCS PMRC
// =============================================================================

export type CategoriaOrigemPmrc =
  | 'PORTARIA_PESSOAL'
  | 'CERTIDAO_TEMPO_SERVICO'
  | 'DECLARACAO_FUNCIONAL'
  | 'CONCESSAO_BENEFICIO_RH'
  | 'TERMO_POSSE_EXERCICIO';

export interface CategoriaPmrcMeta {
  valor: CategoriaOrigemPmrc;
  rotulo: string;
  descricao: string;
  tipoDocumentoSugeridoPadrao: string;
  movimentacaoPadrao: string;
  baseLegalPadrao: string;
}

export const CATEGORIAS_PMRC_OPCOES: CategoriaPmrcMeta[] = [
  {
    valor: 'PORTARIA_PESSOAL',
    rotulo: 'Portaria de Pessoal',
    descricao: 'Nomeação, Exoneração, Designação, Férias, Licença ou Convocação',
    tipoDocumentoSugeridoPadrao: 'PORTARIA',
    movimentacaoPadrao: 'Ato Administrativo de Pessoal / Portaria',
    baseLegalPadrao: 'Estatuto dos Servidores Públicos Municipais de Rio Claro/RJ',
  },
  {
    valor: 'CERTIDAO_TEMPO_SERVICO',
    rotulo: 'Certidão de Tempo de Serviço / Contribuição (CTS)',
    descricao: 'Certidões de tempo de serviço, contribuição ou contagem funcional',
    tipoDocumentoSugeridoPadrao: 'CERTIDAO',
    movimentacaoPadrao: 'Emissão de Certidão de Tempo de Serviço / Contribuição',
    baseLegalPadrao: 'Estatuto dos Servidores Públicos Municipais e legislação previdenciária vigente',
  },
  {
    valor: 'DECLARACAO_FUNCIONAL',
    rotulo: 'Declaração Funcional / Vínculo / Remuneração',
    descricao: 'Declarações admissionais, vínculo, estágio, remuneração ou expediente funcional',
    tipoDocumentoSugeridoPadrao: 'DECLARACAO',
    movimentacaoPadrao: 'Declaração Funcional / Expediente DRH',
    baseLegalPadrao: 'Lei Federal nº 7.115/1983 e Estatuto dos Servidores Públicos Municipais',
  },
  {
    valor: 'CONCESSAO_BENEFICIO_RH',
    rotulo: 'Concessão de Benefício RH / Despacho',
    descricao: 'Despacho ou ato de Progressão, Triênio, Adicional, Averbação ou Folha',
    tipoDocumentoSugeridoPadrao: 'DESPACHO',
    movimentacaoPadrao: 'Despacho / Concessão de Benefício ou Ato de RH',
    baseLegalPadrao: 'Estatuto dos Servidores Públicos Municipais de Rio Claro/RJ',
  },
  {
    valor: 'TERMO_POSSE_EXERCICIO',
    rotulo: 'Termo de Posse e Entrada em Exercício',
    descricao: 'Investidura em cargo público efetivo/comissionado e início do estágio probatório',
    tipoDocumentoSugeridoPadrao: 'TERMO',
    movimentacaoPadrao: 'Termo de Posse e Entrada em Exercício',
    baseLegalPadrao: 'Art. 41 da Constituição Federal e Estatuto dos Servidores Públicos Municipais',
  },
];

export interface ServidorAlvoPmrc {
  nome: string;
  matricula: string;
  cargo: string;
}

export interface DadosEstruturadosPmrc {
  tipoMovimentacao: string;
  vigenciaInicio: string;
  vigenciaFim: string;
  lotacao: string;
  vinculo: string;
  baseLegal: string;
  [chaveExtra: string]: string | number | boolean;
}

export interface PmrcBridgePayloadV1 {
  sistemaOrigem: 'SGRH';
  categoriaOrigem: CategoriaOrigemPmrc;
  tipoDocumentoSugerido: string;
  idExterno: string;
  numeroExterno: string;
  titulo: string;
  assunto: string;
  processoSei: string;
  secretaria: string;
  departamento: string;
  servidorAlvo: ServidorAlvoPmrc;
  emissorOrigem: string;
  dataDocumento: string;
  conteudoTexto: string;
  dadosEstruturados: DadosEstruturadosPmrc;
  pdfNomeArquivo: string;
  pdfBase64?: string;
}

export interface PmrcBridgeDraftInput {
  idExterno: string;
  numeroExterno?: string;
  titulo: string;
  assunto: string;
  processoSei?: string;
  secretaria?: string;
  departamento?: string;
  categoriaOrigem?: CategoriaOrigemPmrc;
  tipoDocumentoSugerido?: string;
  servidorAlvo?: Partial<ServidorAlvoPmrc>;
  dataDocumento?: string;
  conteudoTexto: string;
  dadosEstruturados?: Partial<DadosEstruturadosPmrc>;
  pdfNomeArquivo: string;
  pdfBlob?: Blob | null;
}

export interface RespostaEnvioDocsPmrc {
  ok: boolean;
  protocolo: string;
  hashSha256: string;
  hashSha256Local?: string;
  pdfAnexado: boolean;
  enviadoEm: string;
  data?: {
    protocolo?: string;
    hashSha256?: string;
    [key: string]: unknown;
  };
}

export interface ResultadoExportacaoOfflinePmrc {
  nomeArquivo: string;
  incluiuPdfBase64: boolean;
  tamanhoPdfBytes: number;
  hashSha256: string;
}

export const LIMITE_PDF_ONLINE_BYTES = 8 * 1024 * 1024; // 8 MB (PMRC-BRIDGE v1)
export const LIMITE_PDF_OFFLINE_JSON_BYTES = 4 * 1024 * 1024; // 4 MB para .pmrc.json

export function obterEmissorAtualSgrh(): string {
  const user = auth.currentUser;
  if (!user) return 'Operador SGRH';
  if (user.displayName && user.email) {
    return `${user.displayName} (${user.email})`;
  }
  return user.displayName || user.email || 'Operador SGRH';
}

export function inferirCategoriaPmrcPorTipo(tipoDocumento: string): {
  categoriaOrigem: CategoriaOrigemPmrc;
  tipoDocumentoSugerido: string;
} {
  const norm = tipoDocumento
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (norm.includes('posse') || norm.includes('exercicio')) {
    return { categoriaOrigem: 'TERMO_POSSE_EXERCICIO', tipoDocumentoSugerido: 'TERMO' };
  }
  if (norm.includes('certidao') || norm.includes('cts') || norm.includes('tempo de servico')) {
    return { categoriaOrigem: 'CERTIDAO_TEMPO_SERVICO', tipoDocumentoSugerido: 'CERTIDAO' };
  }
  if (
    norm.includes('declaracao') ||
    norm.includes('carta') ||
    norm.includes('vinculo') ||
    norm.includes('checklist') ||
    norm.includes('estagio')
  ) {
    return { categoriaOrigem: 'DECLARACAO_FUNCIONAL', tipoDocumentoSugerido: 'DECLARACAO' };
  }
  if (
    norm.includes('despacho') ||
    norm.includes('progressao') ||
    norm.includes('trienio') ||
    norm.includes('adicional') ||
    norm.includes('averbacao') ||
    norm.includes('beneficio') ||
    norm.includes('folha') ||
    norm.includes('memorando')
  ) {
    return {
      categoriaOrigem: 'CONCESSAO_BENEFICIO_RH',
      tipoDocumentoSugerido: norm.includes('memorando') ? 'MEMORANDO' : 'DESPACHO',
    };
  }
  if (norm.includes('oficio')) {
    return { categoriaOrigem: 'DECLARACAO_FUNCIONAL', tipoDocumentoSugerido: 'OFICIO' };
  }
  if (norm.includes('telegrama')) {
    return { categoriaOrigem: 'PORTARIA_PESSOAL', tipoDocumentoSugerido: 'TELEGRAMA' };
  }
  if (norm.includes('convocacao')) {
    return { categoriaOrigem: 'PORTARIA_PESSOAL', tipoDocumentoSugerido: 'EDITAL_CONVOCACAO' };
  }
  return { categoriaOrigem: 'PORTARIA_PESSOAL', tipoDocumentoSugerido: 'PORTARIA' };
}

export async function blobParaBase64Puro(blob: Blob): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao converter o PDF para base64.'));
    reader.readAsDataURL(blob);
  });
}

export async function calcularSha256Hex(input: Blob | string): Promise<string> {
  const data =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : new Uint8Array(await input.arrayBuffer());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function formatarTamanhoBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function montarPayloadInicialPmrc(draft: PmrcBridgeDraftInput): PmrcBridgePayloadV1 {
  const inferido = inferirCategoriaPmrcPorTipo(draft.titulo || draft.assunto);
  const categoriaOrigem = draft.categoriaOrigem || inferido.categoriaOrigem;
  const metaCat =
    CATEGORIAS_PMRC_OPCOES.find((c) => c.valor === categoriaOrigem) || CATEGORIAS_PMRC_OPCOES[0];

  const secretaria = draft.secretaria?.trim() || 'Secretaria Municipal de Administração';
  const dadosEstruturados: DadosEstruturadosPmrc = {
    tipoMovimentacao: draft.dadosEstruturados?.tipoMovimentacao || metaCat.movimentacaoPadrao,
    vigenciaInicio: draft.dadosEstruturados?.vigenciaInicio || '',
    vigenciaFim: draft.dadosEstruturados?.vigenciaFim || '',
    lotacao: draft.dadosEstruturados?.lotacao || secretaria,
    vinculo: draft.dadosEstruturados?.vinculo || 'Estatutário Efetivo',
    baseLegal: draft.dadosEstruturados?.baseLegal || metaCat.baseLegalPadrao,
    ...draft.dadosEstruturados,
  };

  return {
    sistemaOrigem: 'SGRH',
    categoriaOrigem,
    tipoDocumentoSugerido:
      draft.tipoDocumentoSugerido?.trim() ||
      inferido.tipoDocumentoSugerido ||
      metaCat.tipoDocumentoSugeridoPadrao,
    idExterno: draft.idExterno,
    numeroExterno: draft.numeroExterno?.trim() || '',
    titulo: draft.titulo.trim(),
    assunto: draft.assunto.trim(),
    processoSei: draft.processoSei?.trim() || '',
    secretaria,
    departamento: draft.departamento?.trim() || 'Departamento de Recursos Humanos (DRH)',
    servidorAlvo: {
      nome: draft.servidorAlvo?.nome?.trim() || '',
      matricula: draft.servidorAlvo?.matricula?.trim() || '',
      cargo: draft.servidorAlvo?.cargo?.trim() || '',
    },
    emissorOrigem: obterEmissorAtualSgrh(),
    dataDocumento: draft.dataDocumento || hojeISO(),
    conteudoTexto: draft.conteudoTexto.trim() || draft.assunto.trim(),
    dadosEstruturados,
    pdfNomeArquivo: draft.pdfNomeArquivo.endsWith('.pdf')
      ? draft.pdfNomeArquivo
      : `${draft.pdfNomeArquivo}.pdf`,
  };
}

export async function enviarDocumentoAoDocsPmrc(
  payload: PmrcBridgePayloadV1,
  pdfBlob?: Blob | null
): Promise<RespostaEnvioDocsPmrc> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessão expirada. Faça login novamente para enviar ao Docs PMRC.');
  }

  let pdfBase64 = payload.pdfBase64;
  if (pdfBlob) {
    if (pdfBlob.size > LIMITE_PDF_ONLINE_BYTES) {
      throw new Error(
        `O PDF gerado possui ${formatarTamanhoBytes(pdfBlob.size)}, acima do limite de 8 MB aceito pelo Docs PMRC.`
      );
    }
    pdfBase64 = await blobParaBase64Puro(pdfBlob);
  }

  const body: PmrcBridgePayloadV1 = {
    ...payload,
    sistemaOrigem: 'SGRH',
    ...(pdfBase64 ? { pdfBase64 } : {}),
  };

  const token = await user.getIdToken();
  const res = await fetch('/api/integracao/enviar-docs-pmrc', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    code?: string;
    protocolo?: string;
    hashSha256?: string;
    hashSha256Local?: string;
    pdfAnexado?: boolean;
    enviadoEm?: string;
    data?: {
      protocolo?: string;
      hashSha256?: string;
      [key: string]: unknown;
    };
  };

  if (!res.ok) {
    const err = new Error(
      data.error || `Erro HTTP ${res.status} ao enviar documento para o Docs PMRC.`
    ) as Error & { code?: string };
    if (data.code) err.code = data.code;
    throw err;
  }

  const protocolo = data.data?.protocolo || data.protocolo || '';
  const hashSha256 = data.data?.hashSha256 || data.hashSha256 || data.hashSha256Local || '';

  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'integracao_docs_pmrc',
    entidadeId: payload.idExterno,
    resumo: `Documento enviado ao Docs PMRC (PMRC-BRIDGE v1): "${payload.titulo}" · Protocolo ${protocolo || 'recebido'}`,
  });

  return {
    ok: true,
    protocolo,
    hashSha256,
    hashSha256Local: data.hashSha256Local,
    pdfAnexado: Boolean(data.pdfAnexado ?? pdfBase64),
    enviadoEm: data.enviadoEm || new Date().toISOString(),
    data: data.data,
  };
}

export async function exportarPacoteOfflinePmrcJson(
  payload: PmrcBridgePayloadV1,
  pdfBlob?: Blob | null
): Promise<ResultadoExportacaoOfflinePmrc> {
  const tamanhoPdfBytes = pdfBlob?.size ?? 0;
  let incluiuPdfBase64 = false;
  let pdfBase64: string | undefined;

  if (pdfBlob && pdfBlob.size > 0 && pdfBlob.size < LIMITE_PDF_OFFLINE_JSON_BYTES) {
    pdfBase64 = await blobParaBase64Puro(pdfBlob);
    incluiuPdfBase64 = true;
  } else if (!pdfBlob && payload.pdfBase64) {
    const estimado = Math.floor((payload.pdfBase64.length * 3) / 4);
    if (estimado < LIMITE_PDF_OFFLINE_JSON_BYTES) {
      pdfBase64 = payload.pdfBase64;
      incluiuPdfBase64 = true;
    }
  }

  const hashSha256 = pdfBlob
    ? await calcularSha256Hex(pdfBlob)
    : await calcularSha256Hex(
        `${payload.idExterno}|${payload.titulo}|${payload.dataDocumento}|${payload.conteudoTexto}`
      );

  const pacoteOffline = {
    schema: 'PMRC_BRIDGE_V1' as const,
    exportadoEm: new Date().toISOString(),
    hashSha256,
    pdfOmitidoPorTamanho: Boolean(pdfBlob && !incluiuPdfBase64),
    sistemaOrigem: 'SGRH' as const,
    categoriaOrigem: payload.categoriaOrigem,
    tipoDocumentoSugerido: payload.tipoDocumentoSugerido,
    idExterno: payload.idExterno,
    numeroExterno: payload.numeroExterno,
    titulo: payload.titulo,
    assunto: payload.assunto,
    processoSei: payload.processoSei,
    secretaria: payload.secretaria,
    departamento: payload.departamento,
    servidorAlvo: payload.servidorAlvo,
    emissorOrigem: payload.emissorOrigem,
    dataDocumento: payload.dataDocumento,
    conteudoTexto: payload.conteudoTexto,
    dadosEstruturados: payload.dadosEstruturados,
    pdfNomeArquivo: payload.pdfNomeArquivo,
    ...(pdfBase64 ? { pdfBase64 } : {}),
  };

  const slug = (payload.pdfNomeArquivo || payload.idExterno || 'documento_sgrh')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 70);
  const nomeArquivo = `${slug}.pmrc.json`;

  const jsonBlob = new Blob([JSON.stringify(pacoteOffline, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  baixarBlob(jsonBlob, nomeArquivo);

  await registrarAuditoriaLGPD({
    acao: 'exportar_pdf',
    entidade: 'integracao_docs_pmrc',
    entidadeId: payload.idExterno,
    resumo: `Exportado pacote offline PMRC_BRIDGE_V1 (${nomeArquivo})${incluiuPdfBase64 ? ' com PDF embutido' : ' sem PDF (>4MB)'}`,
  });

  return {
    nomeArquivo,
    incluiuPdfBase64,
    tamanhoPdfBytes,
    hashSha256,
  };
}
