import { jsPDF } from 'jspdf';
import type {
  Apenado,
  Candidato,
  CargoVaga,
  ConfiguracaoRH,
  ContratoEstagio,
  Estagiario,
  FeriadoMunicipal,
  FolhaEstagio,
  FrequenciaApenado,
  LancamentoFolhaEstagio,
  TutorEstagio,
} from '../types/database.ts';
import {
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  hojeISO,
  mascararCPF,
} from './domainRules.ts';
import { BRASAO_PMRC_URL, DADOS_INSTITUCIONAIS_PADRAO } from './templatesCatalog.ts';

// =============================================================================
// TIPOS DO CATÁLOGO DE FORMULÁRIOS E RELATÓRIOS INSTITUCIONAIS PMRC
// =============================================================================

export type PmrcFormCategory =
  | 'cartas_checklists'
  | 'declaracoes_termos'
  | 'convocacao_memorandos'
  | 'estagios_relatorios'
  | 'apenados_expedientes'
  | 'institucional_calendario';

export type PmrcTargetMode =
  | 'candidato_unico'
  | 'candidatos_lote'
  | 'estagiario_unico'
  | 'estagiarios_relatorio'
  | 'apenado_unico'
  | 'calendario_anual';

export type PmrcFormId =
  // A. Cartas & Checklists Admissionais
  | 'solicitacao_abertura_conta'
  | 'solicitacao_abertura_conta_servidor'
  | 'carta_apresentacao_efetivo'
  | 'carta_apresentacao_temporario_sp'
  | 'carta_apresentacao_temporario_15d'
  | 'checklist_processo_admissional'
  | 'checklist_documentos_contratados'
  // B. Declarações, Saúde & Termos do Candidato
  | 'declaracao_nao_acumulacao'
  | 'declaracao_bens'
  | 'declaracao_pad_nao_condenacao'
  | 'declaracao_parentesco'
  | 'declaracao_residencia'
  | 'declaracao_ciencia_enfermidade'
  | 'declaracao_responsabilizacao_exames'
  | 'declaracao_comparecimento'
  | 'questionario_saude_admissional'
  | 'autodeclaracao_cor_raca'
  | 'parecer_comissao_afro'
  | 'termo_ciencia_contratacao_temp'
  | 'termo_desistencia_definitiva'
  // C. Convocação, Lote & Memorandos
  | 'publicidade_convocacao_lote'
  | 'termo_comparecimento_lote'
  | 'memorando_edicao_decreto'
  | 'memorando_contratacao_prazo_det'
  | 'telegrama_correios_ps'
  // D. Estágios (CIEE) & Relatórios
  | 'ciee_abertura_vaga_estagio'
  | 'carta_apresentacao_estagiario'
  | 'solicitacao_abertura_conta_estagiario'
  | 'folha_frequencia_estagiario'
  | 'memorando_fopag_estagiarios'
  | 'relacao_estagiarios_secretaria'
  | 'relacao_estagiarios_fora_fopag'
  | 'relacao_estagiarios_supervisor'
  // E. Serviços Comunitários (Apenados / TJ-RJ)
  | 'apenado_relatorio_frequencia'
  | 'apenado_oficio'
  | 'apenado_oficio_frequencia'
  | 'apenado_memorando'
  | 'apenado_despacho'
  | 'apenado_termo_compromisso'
  | 'apenado_telegrama'
  // F. Institucional & Calendário Anual
  | 'calendario_feriados_anual';

export interface CentralDocumentosIntent {
  formId?: PmrcFormId;
  categoria?: PmrcFormCategory | 'todos';
  aba?: 'estudio' | 'expedientes';
  candidatoId?: string;
  loteCandidatoIds?: string[];
  dataComparecimentoIso?: string;
  editalCodigo?: string;
  estagiarioId?: string;
  apenadoId?: string;
  competencia?: string; // YYYY-MM
  anoCalendario?: number;
  seiNup?: string;
  secretaria?: string;
  numeroDocumento?: string;
  anoDocumento?: number;
  dataEmissaoIso?: string;
  chefeRhNome?: string;
  chefeRhCargo?: string;
  chefeRhMatricula?: string;
  mascararCpfLgpd?: boolean;
  layoutMemoFopag?: 'cartoes_oficiais' | 'tabela_paisagem';
  memoFopagDe?: string;
  memoFopagPara?: string;
  memoFopagAssunto?: string;
  memoFopagIntroducao?: string;
  origemLabel?: string;
  nonce?: number;
}

export interface PmrcFormCustomFields {
  dataEmissaoIso: string;
  numeroDocumento: string;
  anoDocumento: number;
  seiNup: string;
  secretariaDestino: string;
  orgaoExpedidorRg: string;
  nisPisPasep: string;
  bancoNome: string;
  bancoEndereco: string;
  horarioComparecimento: string;
  dataComparecimentoIso: string;
  prazoContratoTexto: string;
  numeroProcessoAdm: string;
  folhaProcessoAdm: string;
  substituidoNome: string;
  substituidoMatricula: string;
  substituidoMotivo: string;
  substituidoInicioIso: string;
  decretoHomologacao: string;
  portariaPrazo: string;
  portariaComparecimento: string;
  portariaExames: string;
  prazoDiasTexto: string;
  prefeitoNome: string;
  prefeitoCargo: string;
  prefeitoMatricula: string;
  chefeRhNome: string;
  chefeRhCargo: string;
  chefeRhMatricula: string;
  secretarioAdmNome: string;
  secretarioAdmCargo: string;
  comissaoPortaria: string;
  comissaoMembro1: string;
  comissaoMembro2: string;
  comissaoMembro3: string;
  // Estágios
  mesCompetencia: number;
  anoCompetencia: number;
  folhaFrequenciaAvulsa: boolean;
  filtroSecretariaEstagio: string;
  filtroSupervisorEstagio: string;
  filtroStatusEstagio: 'ativo' | 'todos' | 'desligado' | 'suspenso';
  valorTaxaCieeUnitario: number;
  mascararCpfLgpd: boolean;
  incluirFotoDrive: boolean;
  // Conta-Salário (Banco do Brasil — Servidor e Estagiário)
  bancoSalarioNome: string;
  bancoSalarioAgencia: string;
  valorSalarioTexto: string;
  assinanteContaNome: string;
  assinanteContaMatricula: string;
  assinanteContaCargo: string;
  // Layout e textos personalizáveis do Memorando FoPag Estagiários
  layoutMemoFopag: 'cartoes_oficiais' | 'tabela_paisagem';
  memoFopagDe: string;
  memoFopagPara: string;
  memoFopagAssunto: string;
  memoFopagIntroducao: string;
  // Carta de Apresentação & Formulário CIEE (Estágios)
  estagioCargaHorariaSemanal: number;
  estagioCargaHorariaDiaria: string;
  estagioDataInicioIso: string;
  estagioDataFimIso: string;
  estagioLocalSetor: string;
  cieeNumeroConvenio: string;
  cieeNumeroVagas: number;
  cieeDuracaoMeses: '6' | '12';
  cieeTipoHorario: 'fixo' | 'flexivel';
  cieeHorarioInicio: string;
  cieeHorarioFim: string;
  cieeDiasUteis: string;
  cieeAtividades: string;
  cieeRequisitos: string;
  cieeValorBolsa: number;
  cieeValorTransporte: number;
  cieeResponsavelVaga: string;
  cieeResponsavelTelefone: string;
  cieeResponsavelEmail: string;
  cieeSupervisorCpf: string;
  cieePrevisaoFormatura: string;
  cieeObservacoes: string;
  // Calendário Anual de Feriados e Pontos Facultativos
  anoCalendario: number;
  calendarioEventosTexto: string;
  calendarioSetorCabecalho: string;
}

export type PmrcPaletteId = 'navy' | 'grafite' | 'esmeralda' | 'bordo' | 'indigo' | 'ambar' | 'custom';

export interface PmrcPaletteSpec {
  id: PmrcPaletteId;
  nome: string;
  hex: string;
  primary: [number, number, number];
  dark: [number, number, number];
  light: [number, number, number];
  border: [number, number, number];
}

export const PMRC_PALETAS_INSTITUCIONAIS: PmrcPaletteSpec[] = [
  {
    id: 'navy',
    nome: 'Azul PMRC (Oficial)',
    hex: '#1E3A8A',
    primary: [30, 58, 138],
    dark: [23, 37, 84],
    light: [239, 246, 255],
    border: [147, 197, 253],
  },
  {
    id: 'grafite',
    nome: 'Grafite Executivo',
    hex: '#1E293B',
    primary: [30, 41, 59],
    dark: [15, 23, 42],
    light: [241, 245, 249],
    border: [148, 163, 184],
  },
  {
    id: 'esmeralda',
    nome: 'Verde Institucional',
    hex: '#065F46',
    primary: [6, 95, 70],
    dark: [6, 78, 59],
    light: [236, 253, 245],
    border: [110, 231, 183],
  },
  {
    id: 'bordo',
    nome: 'Bordô Solene',
    hex: '#881337',
    primary: [136, 19, 55],
    dark: [76, 5, 25],
    light: [255, 241, 242],
    border: [253, 164, 175],
  },
  {
    id: 'indigo',
    nome: 'Índigo Jurídico',
    hex: '#312E81',
    primary: [49, 46, 129],
    dark: [30, 27, 75],
    light: [238, 242, 255],
    border: [165, 180, 252],
  },
  {
    id: 'ambar',
    nome: 'Ouro / Bronze Oficial',
    hex: '#92400E',
    primary: [146, 64, 14],
    dark: [120, 53, 15],
    light: [255, 251, 235],
    border: [252, 211, 77],
  },
];

export type PmrcFontFamily = 'helvetica' | 'times' | 'courier';
export type PmrcHeaderStyle = 'classico' | 'faixa_colorida' | 'minimalista';
export type PmrcTextColorPreset = 'padrao' | 'preto' | 'azul_noturno';
export type PmrcBorderStyle = 'nenhuma' | 'simples' | 'dupla';

export interface PmrcTextReplacement {
  id: string;
  de: string;
  para: string;
  ativo: boolean;
}

export interface PmrcVisualOverrides {
  // Cabeçalho & Rodapé (sem alterar o layout oficial)
  tituloCustom?: string;
  subtituloCustom?: string;
  etiquetaCodigoCustom?: string;
  departamentoLinhaCustom?: string;
  rodapeNotaCustom?: string;
  // Estilo Visual (preserva tabelas, quadros e estrutura)
  paletaCor?: PmrcPaletteId;
  corPersonalizadaHex?: string;
  corTexto?: PmrcTextColorPreset;
  fonteFamilia?: PmrcFontFamily;
  escalaFonte?: number; // 0.92 | 1 | 1.08
  estiloCabecalho?: PmrcHeaderStyle;
  ocultarBrasao?: boolean;
  ocultarBarraTopo?: boolean;
  foto3x4Modo?: 'auto' | 'forcar' | 'ocultar';
  bordaPagina?: boolean;
  bordaEstilo?: PmrcBorderStyle;
  marcaDagua?: string;
  carimboControle?: string;
  // Correções e reformulações cirúrgicas de trechos no PDF oficial
  substituicoesTexto?: PmrcTextReplacement[];
  // Cláusula / Observação institucional adicional ao final do documento
  notaAdicionalTitulo?: string;
  notaAdicionalCorpo?: string;
}

export function criarVisualOverridesPadrao(): PmrcVisualOverrides {
  return {
    tituloCustom: '',
    subtituloCustom: '',
    etiquetaCodigoCustom: '',
    departamentoLinhaCustom: '',
    rodapeNotaCustom: '',
    paletaCor: 'navy',
    corPersonalizadaHex: '#1E3A8A',
    corTexto: 'padrao',
    fonteFamilia: 'helvetica',
    escalaFonte: 1,
    estiloCabecalho: 'classico',
    ocultarBrasao: false,
    ocultarBarraTopo: false,
    foto3x4Modo: 'auto',
    bordaPagina: false,
    bordaEstilo: 'nenhuma',
    marcaDagua: '',
    carimboControle: '',
    substituicoesTexto: [],
    notaAdicionalTitulo: '',
    notaAdicionalCorpo: '',
  };
}

function parseHexRgb(hex?: string): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function misturarRgb(
  rgb: [number, number, number],
  alvo: [number, number, number],
  pesoAlvo: number
): [number, number, number] {
  const p = Math.max(0, Math.min(1, pesoAlvo));
  return [
    Math.round(rgb[0] * (1 - p) + alvo[0] * p),
    Math.round(rgb[1] * (1 - p) + alvo[1] * p),
    Math.round(rgb[2] * (1 - p) + alvo[2] * p),
  ];
}

export function obterPaletaPmrc(id?: PmrcPaletteId, customHex?: string): PmrcPaletteSpec {
  if (id === 'custom') {
    const rgb = parseHexRgb(customHex) ?? [30, 58, 138];
    return {
      id: 'custom',
      nome: 'Cor Personalizada',
      hex: customHex?.trim() || '#1E3A8A',
      primary: rgb,
      dark: misturarRgb(rgb, [10, 15, 28], 0.35),
      light: misturarRgb(rgb, [255, 255, 255], 0.91),
      border: misturarRgb(rgb, [255, 255, 255], 0.55),
    };
  }
  return (
    PMRC_PALETAS_INSTITUCIONAIS.find((p) => p.id === id) ?? PMRC_PALETAS_INSTITUCIONAIS[0]
  );
}

export function temVisualOverridesAtivos(ov?: PmrcVisualOverrides | null): boolean {
  if (!ov) return false;
  if (ov.tituloCustom?.trim()) return true;
  if (ov.subtituloCustom?.trim()) return true;
  if (ov.etiquetaCodigoCustom?.trim()) return true;
  if (ov.departamentoLinhaCustom?.trim()) return true;
  if (ov.rodapeNotaCustom?.trim()) return true;
  if (ov.paletaCor && ov.paletaCor !== 'navy') return true;
  if (ov.corTexto && ov.corTexto !== 'padrao') return true;
  if (ov.fonteFamilia && ov.fonteFamilia !== 'helvetica') return true;
  if (ov.escalaFonte && Math.abs(ov.escalaFonte - 1) > 0.005) return true;
  if (ov.estiloCabecalho && ov.estiloCabecalho !== 'classico') return true;
  if (ov.ocultarBrasao || ov.ocultarBarraTopo || ov.bordaPagina) return true;
  if (ov.bordaEstilo && ov.bordaEstilo !== 'nenhuma') return true;
  if (ov.foto3x4Modo && ov.foto3x4Modo !== 'auto') return true;
  if (ov.marcaDagua?.trim()) return true;
  if (ov.carimboControle?.trim()) return true;
  if (ov.notaAdicionalCorpo?.trim()) return true;
  if (ov.substituicoesTexto?.some((s) => s.ativo && s.de.trim().length > 0)) return true;
  return false;
}

export function aplicarSubstituicoesEmTexto(
  texto: string,
  substituicoes?: PmrcTextReplacement[]
): string {
  if (!texto || !substituicoes || substituicoes.length === 0) return texto;
  let resultado = texto;
  for (const regra of substituicoes) {
    if (!regra.ativo || !regra.de) continue;
    if (resultado.includes(regra.de)) {
      resultado = resultado.split(regra.de).join(regra.para);
    }
  }
  return resultado;
}

// =============================================================================
// INTERCEPTOR NATIVO DE INSTÂNCIA jsPDF (via jsPDF.API.events 'initialized')
// Corrige o fato de jsPDF criar setFillColor/setFont/text como own properties!
// =============================================================================

let activeOverrides: PmrcVisualOverrides | null = null;
let activePhotoFallbackDataUrl: string | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();
let hookInstalado = false;
const docsAcabados = new WeakSet<jsPDF>();
const docsInterceptados = new WeakSet<jsPDF>();

function corProxima(
  r: number,
  g: number,
  b: number,
  ref: readonly [number, number, number],
  tolerancia = 4
): boolean {
  return (
    Math.abs(r - ref[0]) <= tolerancia &&
    Math.abs(g - ref[1]) <= tolerancia &&
    Math.abs(b - ref[2]) <= tolerancia
  );
}

function extrairRgbDosArgs(args: unknown[]): {
  rgb: [number, number, number];
  formato: 'tuple' | 'array' | 'hex';
  extra: unknown[];
} | null {
  if (args.length === 0) return null;
  if (typeof args[0] === 'string' && args[0].startsWith('#')) {
    const parsed = parseHexRgb(args[0]);
    if (parsed) return { rgb: parsed, formato: 'hex', extra: args.slice(1) };
  }
  if (Array.isArray(args[0]) && args[0].length >= 3) {
    const a = args[0] as unknown[];
    if (typeof a[0] === 'number' && typeof a[1] === 'number' && typeof a[2] === 'number') {
      return { rgb: [a[0], a[1], a[2]], formato: 'array', extra: args.slice(1) };
    }
  }
  if (
    args.length >= 3 &&
    typeof args[0] === 'number' &&
    typeof args[1] === 'number' &&
    typeof args[2] === 'number'
  ) {
    return { rgb: [args[0], args[1], args[2]], formato: 'tuple', extra: args.slice(3) };
  }
  return null;
}

function mapearCorInstitucional(
  args: unknown[],
  paleta: PmrcPaletteSpec,
  trocarPaleta: boolean,
  corTexto?: PmrcTextColorPreset,
  ehTexto = false
): unknown[] {
  const info = extrairRgbDosArgs(args);
  if (!info) return args;
  const [r, g, b] = info.rgb;

  let novoRgb: [number, number, number] | null = null;

  if (trocarPaleta) {
    if (
      corProxima(r, g, b, PMRC_COLORS.navy) ||
      corProxima(r, g, b, [25, 39, 114]) ||
      corProxima(r, g, b, [0, 32, 96]) ||
      corProxima(r, g, b, [30, 64, 175])
    ) {
      novoRgb = paleta.primary;
    } else if (corProxima(r, g, b, PMRC_COLORS.navyDark)) {
      novoRgb = paleta.dark;
    } else if (corProxima(r, g, b, PMRC_COLORS.navyLight)) {
      novoRgb = paleta.light;
    } else if (corProxima(r, g, b, PMRC_COLORS.navyBorder)) {
      novoRgb = paleta.border;
    }
  }

  if (!novoRgb && ehTexto && corTexto && corTexto !== 'padrao') {
    if (corProxima(r, g, b, PMRC_COLORS.ink) || corProxima(r, g, b, [0, 0, 0])) {
      novoRgb = corTexto === 'preto' ? [0, 0, 0] : [23, 37, 84];
    }
  }

  if (!novoRgb) return args;

  if (info.formato === 'array') {
    return [[novoRgb[0], novoRgb[1], novoRgb[2]], ...info.extra];
  }
  return [novoRgb[0], novoRgb[1], novoRgb[2], ...info.extra];
}

function instalarInterceptorNaInstancia(doc: jsPDF, overrides: PmrcVisualOverrides): void {
  if (docsInterceptados.has(doc)) return;
  docsInterceptados.add(doc);

  const paleta = obterPaletaPmrc(overrides.paletaCor, overrides.corPersonalizadaHex);
  const trocarPaleta = Boolean(overrides.paletaCor && overrides.paletaCor !== 'navy');
  const corTexto = overrides.corTexto;
  const trocarCorTexto = Boolean(corTexto && corTexto !== 'padrao');
  const trocarFonte = Boolean(overrides.fonteFamilia && overrides.fonteFamilia !== 'helvetica');
  const escalaFonte =
    overrides.escalaFonte && Math.abs(overrides.escalaFonte - 1) > 0.005
      ? Math.max(0.85, Math.min(1.15, overrides.escalaFonte))
      : 1;
  const subs = (overrides.substituicoesTexto || []).filter(
    (s) => s.ativo && s.de.trim().length > 0
  );

  const inst = doc as unknown as Record<string, (...args: unknown[]) => unknown>;

  if (subs.length > 0) {
    const origSplit = inst.splitTextToSize.bind(doc);
    inst.splitTextToSize = (text: unknown, maxLen: unknown, options?: unknown) => {
      const mapped =
        typeof text === 'string'
          ? aplicarSubstituicoesEmTexto(text, subs)
          : Array.isArray(text)
            ? text.map((t) => (typeof t === 'string' ? aplicarSubstituicoesEmTexto(t, subs) : t))
            : text;
      return origSplit(mapped, maxLen, options);
    };

    const origText = inst.text.bind(doc);
    inst.text = (text: unknown, ...rest: unknown[]) => {
      const mapped =
        typeof text === 'string'
          ? aplicarSubstituicoesEmTexto(text, subs)
          : Array.isArray(text)
            ? text.map((t) => (typeof t === 'string' ? aplicarSubstituicoesEmTexto(t, subs) : t))
            : text;
      return origText(mapped, ...rest);
    };
  }

  if (trocarFonte && overrides.fonteFamilia) {
    const fonteAlvo = overrides.fonteFamilia;
    const origSetFont = inst.setFont.bind(doc);
    inst.setFont = (fontName: unknown, fontStyle?: unknown, fontWeight?: unknown) => {
      const nomeAtual = typeof fontName === 'string' ? fontName.toLowerCase() : '';
      const finalName =
        !nomeAtual || nomeAtual === 'helvetica' || nomeAtual === 'sans-serif'
          ? fonteAlvo
          : fontName;
      return origSetFont(finalName, fontStyle, fontWeight);
    };
    // Aplica imediatamente como fonte ativa inicial do documento
    origSetFont(fonteAlvo, 'normal');
  }

  if (escalaFonte !== 1) {
    const origSetFontSize = inst.setFontSize.bind(doc);
    inst.setFontSize = (size: unknown) => {
      if (typeof size === 'number' && Number.isFinite(size)) {
        return origSetFontSize(Number((size * escalaFonte).toFixed(2)));
      }
      return origSetFontSize(size);
    };
  }

  if (trocarPaleta || trocarCorTexto) {
    const origSetFill = inst.setFillColor.bind(doc);
    inst.setFillColor = (...args: unknown[]) =>
      origSetFill(...mapearCorInstitucional(args, paleta, trocarPaleta, corTexto, false));

    const origSetDraw = inst.setDrawColor.bind(doc);
    inst.setDrawColor = (...args: unknown[]) =>
      origSetDraw(...mapearCorInstitucional(args, paleta, trocarPaleta, corTexto, false));

    const origSetText = inst.setTextColor.bind(doc);
    inst.setTextColor = (...args: unknown[]) =>
      origSetText(...mapearCorInstitucional(args, paleta, trocarPaleta, corTexto, true));
  }

  const origOutput = inst.output.bind(doc);
  inst.output = (...args: unknown[]) => {
    if (!docsAcabados.has(doc)) {
      aplicarAcabamentoPaginaVisual(doc, overrides);
    }
    return origOutput(...args);
  };
}

function garantirHookGlobalJsPdf(): void {
  if (hookInstalado) return;
  hookInstalado = true;
  const api = (jsPDF as unknown as { API?: { events?: unknown[] } }).API;
  if (api && Array.isArray(api.events)) {
    api.events.push([
      'initialized',
      function (this: jsPDF) {
        if (activeOverrides && temVisualOverridesAtivos(activeOverrides)) {
          instalarInterceptorNaInstancia(this, activeOverrides);
        }
      },
    ]);
  }
}

export async function executarComOverridesVisuais<T>(
  overrides: PmrcVisualOverrides | undefined,
  fotoFallbackDataUrl: string | null | undefined,
  fn: () => Promise<T>
): Promise<T> {
  garantirHookGlobalJsPdf();
  const tarefa = renderQueue.then(async () => {
    const ativo = temVisualOverridesAtivos(overrides);
    if (!ativo || !overrides) {
      return fn();
    }

    activeOverrides = overrides;
    activePhotoFallbackDataUrl = fotoFallbackDataUrl ?? null;

    try {
      return await fn();
    } finally {
      activeOverrides = null;
      activePhotoFallbackDataUrl = null;
    }
  });

  renderQueue = tarefa.catch(() => undefined);
  return tarefa;
}

export function desenharBlocoNotaAdicional(
  doc: jsPDF,
  titulo: string,
  corpo: string,
  paletaId?: PmrcPaletteId,
  customHex?: string
): void {
  const textoLimpo = corpo.trim();
  if (!textoLimpo) return;

  const paleta = obterPaletaPmrc(paletaId, customHex);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const boxW = pageWidth - 30;
  const cabecalho = (titulo.trim() || 'OBSERVAÇÕES E CLÁUSULAS COMPLEMENTARES').toUpperCase();

  doc.setPage(doc.getNumberOfPages());
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const paragrafos = textoLimpo.split('\n');
  const linhas: string[] = [];
  for (const p of paragrafos) {
    if (!p.trim()) {
      linhas.push('');
    } else {
      linhas.push(...(doc.splitTextToSize(p.trim(), boxW - 10) as string[]));
    }
  }
  const boxH = 12 + linhas.length * 4.2 + 4;

  doc.addPage();
  const y = 22;

  doc.setFillColor(...paleta.light);
  doc.setDrawColor(...paleta.border);
  doc.setLineWidth(0.35);
  doc.roundedRect(15, y, boxW, Math.min(boxH, pageHeight - 44), 1.8, 1.8, 'FD');

  doc.setFillColor(...paleta.primary);
  doc.rect(15, y, boxW, 7.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...PMRC_COLORS.white);
  doc.text(cabecalho, 19, y + 4.9);

  let curY = y + 12.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...PMRC_COLORS.ink);

  for (const linha of linhas) {
    if (curY > pageHeight - 22) {
      doc.addPage();
      curY = 22;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...PMRC_COLORS.ink);
    }
    if (linha) {
      doc.text(linha, 20, curY);
    }
    curY += 4.3;
  }
}

export function aplicarAcabamentoPaginaVisual(
  doc: jsPDF,
  overrides?: PmrcVisualOverrides | null
): void {
  if (docsAcabados.has(doc)) return;
  docsAcabados.add(doc);
  if (!overrides) return;

  const paleta = obterPaletaPmrc(overrides.paletaCor, overrides.corPersonalizadaHex);
  const total = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marca = overrides.marcaDagua?.trim();
  const carimbo = overrides.carimboControle?.trim();
  const bordaEstilo: PmrcBorderStyle =
    overrides.bordaEstilo && overrides.bordaEstilo !== 'nenhuma'
      ? overrides.bordaEstilo
      : overrides.bordaPagina
        ? 'simples'
        : 'nenhuma';

  for (let i = 1; i <= total; i++) {
    doc.setPage(i);

    // Moldura institucional simples ou dupla solene
    if (bordaEstilo === 'simples') {
      doc.setDrawColor(...paleta.border);
      doc.setLineWidth(0.35);
      doc.rect(8, 8, pageWidth - 16, pageHeight - 16, 'S');
    } else if (bordaEstilo === 'dupla') {
      doc.setDrawColor(...paleta.primary);
      doc.setLineWidth(0.55);
      doc.rect(7.2, 7.2, pageWidth - 14.4, pageHeight - 14.4, 'S');
      doc.setDrawColor(...paleta.border);
      doc.setLineWidth(0.25);
      doc.rect(9.0, 9.0, pageWidth - 18.0, pageHeight - 18.0, 'S');
    }

    // Marca d'água diagonal com transparência real via GState (nunca tampa o texto!)
    if (marca) {
      const hasGState =
        typeof (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState ===
          'function' && typeof doc.saveGraphicsState === 'function';
      if (hasGState) {
        doc.saveGraphicsState();
        const GStateCtor = (doc as unknown as { GState: new (opts: { opacity: number }) => unknown })
          .GState;
        doc.setGState(new GStateCtor({ opacity: 0.13 }));
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(44);
      doc.setTextColor(...paleta.primary);
      doc.text(marca.toUpperCase(), pageWidth / 2, pageHeight / 2 + 12, {
        align: 'center',
        angle: 35,
      });
      if (hasGState) {
        doc.restoreGraphicsState();
      }
    }

    // Carimbo / selo institucional de controle no canto inferior direito (acima do rodapé)
    if (carimbo) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      const label = carimbo.toUpperCase();
      const stampW = Math.min(72, doc.getTextWidth(label) + 7);
      const sx = pageWidth - 15 - stampW;
      const sy = pageHeight - 21.5;
      doc.setFillColor(...paleta.light);
      doc.setDrawColor(...paleta.primary);
      doc.setLineWidth(0.35);
      doc.roundedRect(sx, sy, stampW, 5.8, 1, 1, 'FD');
      doc.setTextColor(...paleta.dark);
      doc.text(label, sx + stampW / 2, sy + 4, { align: 'center' });
    }
  }
}

export interface PmrcFormContext {
  candidato?: Candidato | null;
  candidatosLote?: Candidato[];
  cargos?: CargoVaga[];
  fotoCandidatoDataUrl?: string | null;
  estagiario?: Estagiario | null;
  contratosEstagiario?: ContratoEstagio[];
  estagiarios?: Estagiario[];
  tutores?: TutorEstagio[];
  folhaEstagio?: FolhaEstagio | null;
  lancamentosFolha?: LancamentoFolhaEstagio[];
  apenado?: Apenado | null;
  frequenciasApenado?: FrequenciaApenado[];
  feriadosCalendario?: FeriadoMunicipal[];
  configs?: Record<string, ConfiguracaoRH>;
  custom: PmrcFormCustomFields;
  visualOverrides?: PmrcVisualOverrides;
}

export interface PmrcGeneratedDoc {
  blob: Blob;
  nomeArquivo: string;
  titulo: string;
  subtitulo: string;
  textoSei: string;
  paginas: number;
}

export function criarCamposPadraoPmrc(
  configs?: Record<string, ConfiguracaoRH>
): PmrcFormCustomFields {
  const agora = new Date();
  const assinantes = configs?.assinantes_oficiais;
  const estParam = configs?.parametros_estagio;

  return {
    dataEmissaoIso: hojeISO(),
    numeroDocumento: '',
    anoDocumento: agora.getFullYear(),
    seiNup: '',
    secretariaDestino: '',
    orgaoExpedidorRg: 'DETRAN-RJ',
    nisPisPasep: '',
    bancoNome: 'Banco do Brasil S/A',
    bancoEndereco: 'R. Pref. Mozart C. Vale, 182 — Centro — Rio Claro - RJ — CEP 27460-000',
    horarioComparecimento: '09:00',
    dataComparecimentoIso: hojeISO(),
    prazoContratoTexto: '06 (seis) meses',
    numeroProcessoAdm: '',
    folhaProcessoAdm: '',
    substituidoNome: '',
    substituidoMatricula: '',
    substituidoMotivo: 'Licença Médica / Afastamento Temporário',
    substituidoInicioIso: '',
    decretoHomologacao: 'nº 3.968/2023',
    portariaPrazo: 'nº 661/2023',
    portariaComparecimento: 'nº 802/2024',
    portariaExames: 'nº 041/2024',
    prazoDiasTexto: '10 (dez)',
    prefeitoNome: 'Babton da Silva Biondi',
    prefeitoCargo: 'Prefeito Municipal',
    prefeitoMatricula: 'Mat. 33/721',
    chefeRhNome: assinantes?.assinanteDiretorNome || 'Augusto Lourenço da Silva Junior',
    chefeRhCargo: assinantes?.assinanteDiretorCargo || 'Chefe da Divisão de Recursos Humanos',
    chefeRhMatricula: assinantes?.assinanteDiretorMatricula || '',
    secretarioAdmNome:
      assinantes?.assinanteSecretarioNome || DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioNome,
    secretarioAdmCargo:
      assinantes?.assinanteSecretarioCargo || DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioCargo,
    comissaoPortaria: 'Portaria nº 452/2019',
    comissaoMembro1: 'Mauro Costa — Mat. 21/156',
    comissaoMembro2: 'Sonia do Nascimento Ferreira — Mat. 21/100',
    comissaoMembro3: 'Claudinéia dos Santos Bueno — Mat. 21/865',
    mesCompetencia: agora.getMonth() + 1,
    anoCompetencia: agora.getFullYear(),
    folhaFrequenciaAvulsa: false,
    filtroSecretariaEstagio: '',
    filtroSupervisorEstagio: '',
    filtroStatusEstagio: 'ativo',
    valorTaxaCieeUnitario: estParam?.valorTaxaCiee ?? 61.57,
    mascararCpfLgpd: true,
    incluirFotoDrive: true,
    bancoSalarioNome: 'Banco do Brasil',
    bancoSalarioAgencia: '2539-9',
    valorSalarioTexto: '',
    assinanteContaNome: assinantes?.assinanteDiretorNome || 'Letícia Germano Santos',
    assinanteContaMatricula: assinantes?.assinanteDiretorMatricula || 'Mat. 21/791',
    assinanteContaCargo:
      assinantes?.assinanteDiretorCargo ||
      'Diretora de Treinamento e Desenvolvimento de Recursos Humanos',
    layoutMemoFopag: 'cartoes_oficiais',
    memoFopagDe: 'Departamento de Recursos Humanos',
    memoFopagPara: 'Departamento Pessoal',
    memoFopagAssunto: '',
    memoFopagIntroducao: '',
    estagioCargaHorariaSemanal: 20,
    estagioCargaHorariaDiaria: '4 Horas',
    estagioDataInicioIso: '',
    estagioDataFimIso: '',
    estagioLocalSetor: '',
    cieeNumeroConvenio: '',
    cieeNumeroVagas: 1,
    cieeDuracaoMeses: '12',
    cieeTipoHorario: 'flexivel',
    cieeHorarioInicio: '08',
    cieeHorarioFim: '17',
    cieeDiasUteis: '5 Dias',
    cieeAtividades:
      'Expedir documentos administrativos.\nArquivamento de documentos, processos administrativos e processos do TCE-RJ.\nProtocolação, numeração e atuação em processos.',
    cieeRequisitos: '',
    cieeValorBolsa: estParam?.valorBolsa ?? 729.45,
    cieeValorTransporte: estParam?.valorTransporte ?? 81.05,
    cieeResponsavelVaga: 'Augusto Lourenço Silva Junior',
    cieeResponsavelTelefone: '(24) 99983-9988',
    cieeResponsavelEmail: 'rh.pmrc@rioclaro.rj.gov.br',
    cieeSupervisorCpf: '',
    cieePrevisaoFormatura: '',
    cieeObservacoes: '',
    anoCalendario: agora.getFullYear(),
    calendarioEventosTexto: '',
    calendarioSetorCabecalho: 'Divisão de Treinamento e Desenvolvimento de Recursos Humanos',
  };
}

// =============================================================================
// PALETA & SISTEMA VISUAL INSTITUCIONAL PMRC (VETORIAL)
// =============================================================================

export const PMRC_COLORS = {
  navy: [30, 58, 138] as [number, number, number], // #1E3A8A
  navyDark: [23, 37, 84] as [number, number, number], // #172554
  navyLight: [239, 246, 255] as [number, number, number], // #EFF6FF
  navyBorder: [147, 197, 253] as [number, number, number], // #93C5FD
  ink: [15, 23, 42] as [number, number, number], // #0F172A
  slate: [51, 65, 85] as [number, number, number], // #334155
  muted: [100, 116, 139] as [number, number, number], // #64748B
  border: [203, 213, 225] as [number, number, number], // #CBD5E1
  surface: [248, 250, 252] as [number, number, number], // #F8FAFC
  amberBg: [255, 251, 235] as [number, number, number], // #FFFBEB
  amberBorder: [252, 211, 77] as [number, number, number], // #FCD34D
  amberInk: [120, 53, 15] as [number, number, number], // #78350F
  emerald: [4, 120, 87] as [number, number, number], // #047857
  rose: [190, 18, 60] as [number, number, number], // #BE123C
  white: [255, 255, 255] as [number, number, number],
} as const;

let cachedBrasao: string | null = null;

export async function carregarBrasaoPmrc(): Promise<string | null> {
  if (cachedBrasao) return cachedBrasao;
  try {
    const res = await fetch(BRASAO_PMRC_URL);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        cachedBrasao = typeof reader.result === 'string' ? reader.result : null;
        resolve(cachedBrasao ?? '');
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function converterObjectUrlParaDataUrl(objectUrl?: string | null): Promise<string | null> {
  if (!objectUrl) return null;
  if (objectUrl.startsWith('data:')) return objectUrl;
  try {
    const res = await fetch(objectUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function sanitizarNomeArquivo(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 110);
}

export function montarQualificacaoCandidato(
  cand: Candidato,
  orgaoRg = 'DETRAN-RJ',
  mascararCpf = false
): string {
  const cpfTexto = mascararCpf
    ? cand.cpfMascarado || mascararCPF(cand.cpf)
    : formatarCPF(cand.cpf);
  const rgTexto = cand.rg?.trim() ? cand.rg.trim() : '________________';
  const partesClass: string[] = [];
  if (cand.posicaoAmpla) partesClass.push(`${cand.posicaoAmpla}º da Classificação Geral`);
  if (cand.posicaoCotaRacial) partesClass.push(`${cand.posicaoCotaRacial}º da Class. Cota Racial`);
  if (cand.posicaoPcd) partesClass.push(`${cand.posicaoPcd}º da Class. PcD`);
  const classTexto =
    partesClass.length > 0 ? `classificado(a) na posição ${partesClass.join(', ')}` : 'aprovado(a)';
  const edital = cand.editalCodigo || 'EDITAL VIGENTE';
  return `${cand.nome.toUpperCase()}, portador(a) do RG nº ${rgTexto} (${orgaoRg || 'Órgão Exp.'}), inscrito(a) no CPF sob o nº ${cpfTexto}, candidato(a) ao cargo de ${cand.cargoNome.toUpperCase()}, ${classTexto}, Edital: ${edital}`;
}

export function garantirEspacoPagina(
  doc: jsPDF,
  yAtual: number,
  alturaNecessaria: number,
  margemSuperior = 22
): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (yAtual + alturaNecessaria > pageHeight - 19) {
    doc.addPage();
    return margemSuperior;
  }
  return yAtual;
}

export interface CabecalhoOptions {
  titulo: string;
  subtitulo?: string;
  etiquetaCodigo?: string;
  compacto?: boolean;
  configs?: Record<string, ConfiguracaoRH>;
  departamentoLinha?: string;
  foto3x4DataUrl?: string | null;
  exibirMolduraFoto?: boolean;
}

export async function desenharCabecalhoInstitucional(
  doc: jsPDF,
  opts: CabecalhoOptions
): Promise<number> {
  const ov = activeOverrides;
  const tituloEfetivo = ov?.tituloCustom?.trim() || opts.titulo;
  const subtituloEfetivo =
    ov?.subtituloCustom !== undefined && ov.subtituloCustom.trim().length > 0
      ? ov.subtituloCustom.trim()
      : opts.subtitulo;
  const etiquetaEfetiva = ov?.etiquetaCodigoCustom?.trim() || opts.etiquetaCodigo;
  const exibirFotoEfetivo =
    ov?.foto3x4Modo === 'forcar'
      ? true
      : ov?.foto3x4Modo === 'ocultar'
        ? false
        : Boolean(opts.exibirMolduraFoto);
  const fotoEfetiva = opts.foto3x4DataUrl || (exibirFotoEfetivo ? activePhotoFallbackDataUrl : null);

  const brasao = ov?.ocultarBrasao ? null : await carregarBrasaoPmrc();
  const pageWidth = doc.internal.pageSize.getWidth();
  const compact = Boolean(opts.compacto);
  const inst = opts.configs?.institucional_prefeitura;
  const orgaoNome = (inst?.orgaoNome || 'PREFEITURA MUNICIPAL DE RIO CLARO').toUpperCase();
  const cnpj = inst?.cnpj || DADOS_INSTITUCIONAIS_PADRAO.cnpj;
  const endereco = inst?.enderecoInstitucional || 'Av. João Batista Portugal, nº 230 — Centro — Rio Claro/RJ';
  const depto =
    ov?.departamentoLinhaCustom?.trim() ||
    opts.departamentoLinha ||
    'Secretaria Municipal de Administração • Divisão de Recursos Humanos';

  const estiloCab: PmrcHeaderStyle = ov?.estiloCabecalho || 'classico';

  // Barra superior institucional ou fundo de faixa colorida
  if (estiloCab === 'faixa_colorida') {
    doc.setFillColor(...PMRC_COLORS.navy);
    doc.rect(0, 0, pageWidth, compact ? 31 : 36, 'F');
  } else if (estiloCab === 'classico' && !ov?.ocultarBarraTopo) {
    doc.setFillColor(...PMRC_COLORS.navy);
    doc.rect(0, 0, pageWidth, 3.2, 'F');
  }

  const topY = compact ? 8 : 10;
  const brasaoW = ov?.ocultarBrasao ? 0 : compact ? 15 : 18;
  const brasaoH = compact ? 18.5 : 22;

  if (brasao) {
    try {
      doc.addImage(brasao, 'PNG', 15, topY, brasaoW, brasaoH);
    } catch {
      // ignora se imagem indisponível
    }
  }

  const textStartX = ov?.ocultarBrasao ? 15 : 15 + brasaoW + 4.5;
  const rightLimitX = exibirFotoEfetivo ? pageWidth - 44 : pageWidth - 15;
  const maxHeaderW = rightLimitX - textStartX;
  const naFaixaEscura = estiloCab === 'faixa_colorida';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 7.5 : 8);
  doc.setTextColor(...(naFaixaEscura ? PMRC_COLORS.navyBorder : PMRC_COLORS.navy));
  doc.text('ESTADO DO RIO DE JANEIRO', textStartX, topY + 3.5);

  doc.setFontSize(compact ? 10.5 : 11.5);
  doc.setTextColor(...(naFaixaEscura ? PMRC_COLORS.white : PMRC_COLORS.ink));
  doc.text(orgaoNome, textStartX, topY + (compact ? 8 : 9));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 8 : 8.5);
  doc.setTextColor(...(naFaixaEscura ? PMRC_COLORS.navyLight : PMRC_COLORS.slate));
  const deptoLines = doc.splitTextToSize(depto, maxHeaderW);
  doc.text(deptoLines[0] || depto, textStartX, topY + (compact ? 12.2 : 14));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...(naFaixaEscura ? PMRC_COLORS.border : PMRC_COLORS.muted));
  const endLines = doc.splitTextToSize(`CNPJ: ${cnpj}  |  ${endereco}`, maxHeaderW);
  doc.text(endLines[0] || '', textStartX, topY + (compact ? 16.2 : 18.5));

  // Etiqueta de código no canto superior direito (se não houver foto 3x4)
  if (etiquetaEfetiva && !exibirFotoEfetivo) {
    doc.setFillColor(...(naFaixaEscura ? PMRC_COLORS.navyDark : PMRC_COLORS.navyLight));
    doc.setDrawColor(...PMRC_COLORS.navyBorder);
    doc.setLineWidth(0.25);
    const badgeW = Math.min(54, doc.getTextWidth(etiquetaEfetiva) + 8);
    doc.roundedRect(pageWidth - 15 - badgeW, topY + 1, badgeW, 6.2, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...(naFaixaEscura ? PMRC_COLORS.white : PMRC_COLORS.navy));
    doc.text(etiquetaEfetiva, pageWidth - 15 - badgeW / 2, topY + 5.1, { align: 'center' });
  }

  // Quadro opcional Foto 3x4 no canto direito (Checklists e formulários personalizados)
  if (exibirFotoEfetivo) {
    const fx = pageWidth - 15 - 24;
    const fy = topY - 1;
    const fw = 24;
    const fh = 30;
    doc.setFillColor(...PMRC_COLORS.surface);
    doc.setDrawColor(...PMRC_COLORS.navy);
    doc.setLineWidth(0.35);
    doc.roundedRect(fx, fy, fw, fh, 1.2, 1.2, 'FD');

    if (fotoEfetiva) {
      try {
        const format = fotoEfetiva.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(fotoEfetiva, format, fx + 0.8, fy + 0.8, fw - 1.6, fh - 1.6);
      } catch {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...PMRC_COLORS.muted);
        doc.text('FOTO', fx + fw / 2, fy + 13.5, { align: 'center' });
        doc.text('3 x 4', fx + fw / 2, fy + 17.5, { align: 'center' });
      }
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...PMRC_COLORS.muted);
      doc.text('FOTO', fx + fw / 2, fy + 13.5, { align: 'center' });
      doc.text('3 x 4', fx + fw / 2, fy + 17.5, { align: 'center' });
    }
  }

  // Linha divisória institucional (suprimida na faixa colorida, fina no minimalista)
  const lineY = topY + (compact ? 20.5 : 24.5);
  const lineEndX = exibirFotoEfetivo ? pageWidth - 43 : pageWidth - 15;
  if (estiloCab === 'classico') {
    doc.setDrawColor(...PMRC_COLORS.navy);
    doc.setLineWidth(0.65);
    doc.line(15, lineY, lineEndX, lineY);
    doc.setDrawColor(...PMRC_COLORS.border);
    doc.setLineWidth(0.2);
    doc.line(15, lineY + 1.1, lineEndX, lineY + 1.1);
  } else if (estiloCab === 'minimalista') {
    doc.setDrawColor(...PMRC_COLORS.border);
    doc.setLineWidth(0.35);
    doc.line(15, lineY, lineEndX, lineY);
  }

  // Faixa de Título do Documento
  let curY = lineY + (estiloCab === 'faixa_colorida' ? (compact ? 9 : 11) : compact ? 6.5 : 8.5);
  const titleMaxW = exibirFotoEfetivo ? pageWidth - 62 : pageWidth - 32;
  const titleCenterX = exibirFotoEfetivo ? 15 + titleMaxW / 2 : pageWidth / 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 11 : 12.5);
  doc.setTextColor(...PMRC_COLORS.navyDark);
  const titleLines = doc.splitTextToSize(tituloEfetivo.toUpperCase(), titleMaxW);
  doc.text(titleLines, titleCenterX, curY, { align: 'center' });
  curY += titleLines.length * (compact ? 4.8 : 5.6);

  if (subtituloEfetivo) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 8.2 : 9);
    doc.setTextColor(...PMRC_COLORS.muted);
    const subLines = doc.splitTextToSize(subtituloEfetivo, titleMaxW);
    doc.text(subLines, titleCenterX, curY + 0.5, { align: 'center' });
    curY += subLines.length * 4.2 + 2;
  } else {
    curY += 2.5;
  }

  if (exibirFotoEfetivo) {
    curY = Math.max(curY, topY + 32);
  }

  return curY;
}

export function desenharCartaoDadosCandidato(
  doc: jsPDF,
  y: number,
  cand: Candidato,
  custom: PmrcFormCustomFields
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = pageWidth - 30;
  const cpfTexto = formatarCPF(cand.cpf);
  const rgTexto = cand.rg ? `${cand.rg} (${custom.orgaoExpedidorRg || 'Órgão Exp.'})` : 'Não informado';
  const partesClass: string[] = [];
  if (cand.posicaoAmpla) partesClass.push(`${cand.posicaoAmpla}º Geral`);
  if (cand.posicaoCotaRacial) partesClass.push(`${cand.posicaoCotaRacial}º Cota`);
  if (cand.posicaoPcd) partesClass.push(`${cand.posicaoPcd}º PcD`);

  const boxH = 22;
  doc.setFillColor(...PMRC_COLORS.surface);
  doc.setDrawColor(...PMRC_COLORS.border);
  doc.setLineWidth(0.3);
  doc.roundedRect(15, y, boxW, boxH, 1.8, 1.8, 'FD');

  // Filete lateral azul
  doc.setFillColor(...PMRC_COLORS.navy);
  doc.rect(15, y, 2, boxH, 'F');

  const col1 = 20;
  const col2 = 112;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...PMRC_COLORS.muted);
  doc.text('CANDIDATO(A)', col1, y + 4.5);
  doc.text('CPF / RG', col2, y + 4.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...PMRC_COLORS.ink);
  doc.text(doc.splitTextToSize(cand.nome.toUpperCase(), 88)[0] || '', col1, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${cpfTexto}  •  RG: ${rgTexto}`, col2, y + 9);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...PMRC_COLORS.muted);
  doc.text('CARGO / FUNÇÃO', col1, y + 14.5);
  doc.text('CLASSIFICAÇÃO / EDITAL', col2, y + 14.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...PMRC_COLORS.navyDark);
  doc.text(doc.splitTextToSize(cand.cargoNome.toUpperCase(), 88)[0] || '', col1, y + 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...PMRC_COLORS.slate);
  const metaTxt = `${partesClass.join(' | ') || 'Aprovado(a)'} — ${cand.editalCodigo || 'Edital Vigente'}`;
  doc.text(doc.splitTextToSize(metaTxt, 78)[0] || '', col2, y + 19);

  return y + boxH + 5;
}

export function desenharParagrafosJustificados(
  doc: jsPDF,
  yInicial: number,
  paragrafos: string[],
  opts?: { fontSize?: number; lineHeight?: number; gap?: number; recuo?: boolean }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const fontSize = opts?.fontSize ?? 10;
  const lineHeight = opts?.lineHeight ?? 5.1;
  const gap = opts?.gap ?? 3.5;
  const maxW = pageWidth - 30;
  let y = yInicial;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);
  doc.setTextColor(...PMRC_COLORS.ink);

  for (const raw of paragrafos) {
    const txt = opts?.recuo ? `        ${raw}` : raw;
    const lines = doc.splitTextToSize(txt, maxW);
    const needed = lines.length * lineHeight + gap;
    y = garantirEspacoPagina(doc, y, needed);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(...PMRC_COLORS.ink);
    doc.text(lines, 15, y, { maxWidth: maxW, align: 'justify' });
    y += needed;
  }

  return y;
}

export function desenharBlocoArt299(doc: jsPDF, yInicial: number, incluirObsEc41 = false): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = pageWidth - 30;
  const textoArt =
    'CÓDIGO PENAL BRASILEIRO — Art. 299 (Falsidade Ideológica): Omitir, em documento público ou particular, declaração que dele devia constar, ou nele inserir ou fazer inserir declaração falsa ou diversa da que devia ser escrita, com o fim de prejudicar direito, criar obrigação ou alterar a verdade sobre fato juridicamente relevante. Pena — reclusão, de 1 (um) a 5 (cinco) anos, e multa, se o documento é público.';
  const textoEc41 = incluirObsEc41
    ? 'OBS.: A veracidade das informações prestadas sujeita-se à verificação posterior pelos órgãos de controle interno e externo (TCE/RJ), observando-se ainda o teto constitucional estabelecido pela Emenda Constitucional nº 41/2003.'
    : '';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const lines1 = doc.splitTextToSize(textoArt, boxW - 8);
  const lines2 = textoEc41 ? doc.splitTextToSize(textoEc41, boxW - 8) : [];
  const boxH = 5.5 + lines1.length * 3.4 + (lines2.length > 0 ? lines2.length * 3.4 + 2 : 0);

  const y = garantirEspacoPagina(doc, yInicial, boxH + 4);

  doc.setFillColor(...PMRC_COLORS.amberBg);
  doc.setDrawColor(...PMRC_COLORS.amberBorder);
  doc.setLineWidth(0.3);
  doc.roundedRect(15, y, boxW, boxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...PMRC_COLORS.amberInk);
  doc.text(lines1, 19, y + 4.8);

  if (lines2.length > 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.4);
    doc.text(lines2, 19, y + 4.8 + lines1.length * 3.4 + 1.5);
  }

  return y + boxH + 4;
}

export function desenharBlocoLGPD(doc: jsPDF, yInicial: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = pageWidth - 30;
  const textoLgpd =
    '(   )  _______________  AUTORIZO o tratamento dos meus dados pessoais informados neste formulário, conforme a Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018), exclusivamente para fins de Abertura de Processo Administrativo Admissional, registro funcional e obrigações legais da Prefeitura Municipal de Rio Claro/RJ.';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  const lines = doc.splitTextToSize(textoLgpd, boxW - 8);
  const boxH = 5.5 + lines.length * 3.7;
  const y = garantirEspacoPagina(doc, yInicial, boxH + 4);

  doc.setFillColor(...PMRC_COLORS.navyLight);
  doc.setDrawColor(...PMRC_COLORS.navyBorder);
  doc.setLineWidth(0.3);
  doc.roundedRect(15, y, boxW, boxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...PMRC_COLORS.navyDark);
  doc.text(lines, 19, y + 4.8);

  return y + boxH + 4.5;
}

export function desenharDataEAssinaturaCandidato(
  doc: jsPDF,
  yInicial: number,
  cand: Candidato,
  dataIso: string,
  opts?: { incluirTestemunhas?: boolean }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const altura = opts?.incluirTestemunhas ? 54 : 30;
  let y = garantirEspacoPagina(doc, yInicial, altura);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...PMRC_COLORS.ink);
  doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'), pageWidth / 2, y + 4, {
    align: 'center',
  });

  const sigY = y + 18;
  doc.setDrawColor(...PMRC_COLORS.ink);
  doc.setLineWidth(0.35);
  doc.line(52, sigY, pageWidth - 52, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...PMRC_COLORS.ink);
  doc.text(cand.nome.toUpperCase(), pageWidth / 2, sigY + 4.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...PMRC_COLORS.slate);
  doc.text(
    `CPF: ${formatarCPF(cand.cpf)}   •   RG: ${cand.rg || '___________________'}`,
    pageWidth / 2,
    sigY + 9.2,
    { align: 'center' }
  );

  y = sigY + 14;

  if (opts?.incluirTestemunhas) {
    y += 10;
    doc.setDrawColor(...PMRC_COLORS.slate);
    doc.setLineWidth(0.3);
    doc.line(20, y, 96, y);
    doc.line(pageWidth - 96, y, pageWidth - 20, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...PMRC_COLORS.ink);
    doc.text('1ª Testemunha', 58, y + 4.2, { align: 'center' });
    doc.text('2ª Testemunha', pageWidth - 58, y + 4.2, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PMRC_COLORS.muted);
    doc.text('Nome: _______________________________', 20, y + 9);
    doc.text('RG / Matrícula: ______________________', 20, y + 13.5);
    doc.text('Nome: _______________________________', pageWidth - 96, y + 9);
    doc.text('RG / Matrícula: ______________________', pageWidth - 96, y + 13.5);
    y += 18;
  }

  return y;
}

export function desenharDataEAssinaturaAutoridade(
  doc: jsPDF,
  yInicial: number,
  nome: string,
  cargo: string,
  matricula: string | undefined,
  dataIso: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const y = garantirEspacoPagina(doc, yInicial, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...PMRC_COLORS.ink);
  doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'), pageWidth / 2, y + 4, {
    align: 'center',
  });

  const sigY = y + 20;
  doc.setDrawColor(...PMRC_COLORS.ink);
  doc.setLineWidth(0.35);
  doc.line(54, sigY, pageWidth - 54, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...PMRC_COLORS.ink);
  doc.text(nome, pageWidth / 2, sigY + 4.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...PMRC_COLORS.slate);
  doc.text(cargo, pageWidth / 2, sigY + 9.2, { align: 'center' });
  if (matricula) {
    doc.setFontSize(8);
    doc.text(matricula, pageWidth / 2, sigY + 13.2, { align: 'center' });
  }

  return sigY + 16;
}

export function aplicarRodapeInstitucional(doc: jsPDF, dataIso: string, notaExtra?: string) {
  const ov = activeOverrides;
  if (ov?.notaAdicionalCorpo?.trim()) {
    desenharBlocoNotaAdicional(
      doc,
      ov.notaAdicionalTitulo || 'OBSERVAÇÕES E CLÁUSULAS COMPLEMENTARES',
      ov.notaAdicionalCorpo,
      ov.paletaCor,
      ov.corPersonalizadaHex
    );
  }

  if (ov) {
    aplicarAcabamentoPaginaVisual(doc, ov);
  }

  const total = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const notaEfetiva = ov?.rodapeNotaCustom?.trim() || notaExtra;

  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...PMRC_COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(15, pageHeight - 13, pageWidth - 15, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...PMRC_COLORS.muted);
    const leftText = notaEfetiva
      ? `SGRH-PMRC • ${notaEfetiva} • Emitido em ${formatarDataBR(dataIso)}`
      : `SGRH — Prefeitura Municipal de Rio Claro/RJ • Documento oficial gerado em ${formatarDataBR(dataIso)}`;
    doc.text(leftText, 15, pageHeight - 8.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`Página ${i} de ${total}`, pageWidth - 15, pageHeight - 8.5, { align: 'right' });
  }
}

export function criarCandidatoExemplo(): Candidato {
  return {
    id: 'modelo_exemplo',
    editalCodigo: 'MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO - 01/2023',
    nome: 'CANDIDATO(A) MODELO — SELECIONE UM REGISTRO',
    cpf: '00000000000',
    cpfMascarado: '***.000.000-**',
    rg: '00.000.000-0',
    dataNascimento: '1990-01-15',
    email: 'candidato@exemplo.rj.gov.br',
    telefone: '(24) 99999-0000',
    endereco: 'Av. João Batista Portugal, nº 230 — Centro — Rio Claro/RJ',
    cargoNome: 'DOCENTE I',
    posicaoAmpla: 1,
    status: 'convocado',
    convocado: true,
    compareceu: false,
    naoCompareceu: false,
    documentacaoOk: false,
    tipoConvocacao: 'efetiva',
    secretariaDestino: 'Secretaria Municipal de Educação',
    eventoComparecimento: `${formatarDataBR(hojeISO())} às 09:00`,
    createdBy: 'sistema',
    createdAt: null as unknown as Candidato['createdAt'],
    updatedAt: null as unknown as Candidato['updatedAt'],
  };
}
