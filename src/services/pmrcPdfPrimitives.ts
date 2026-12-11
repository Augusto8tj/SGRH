import { jsPDF } from 'jspdf';
import type {
  Apenado,
  Candidato,
  CargoVaga,
  ConfiguracaoRH,
  ContratoEstagio,
  Estagiario,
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
  | 'apenados_expedientes';

export type PmrcTargetMode =
  | 'candidato_unico'
  | 'candidatos_lote'
  | 'estagiario_unico'
  | 'estagiarios_relatorio'
  | 'apenado_unico';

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
  | 'apenado_telegrama';

export interface CentralDocumentosIntent {
  formId?: PmrcFormId;
  categoria?: PmrcFormCategory | 'todos';
  aba?: 'estudio' | 'expedientes';
  candidatoId?: string;
  estagiarioId?: string;
  apenadoId?: string;
  competencia?: string; // YYYY-MM
  seiNup?: string;
  secretaria?: string;
  numeroDocumento?: string;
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
  secretarioAdmNome: string;
  secretarioAdmCargo: string;
  comissaoPortaria: string;
  comissaoMembro1: string;
  comissaoMembro2: string;
  comissaoMembro3: string;
  // Estágios
  mesCompetencia: number;
  anoCompetencia: number;
  filtroSecretariaEstagio: string;
  filtroSupervisorEstagio: string;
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
  // Layout do Memorando FoPag Estagiários
  layoutMemoFopag: 'cartoes_oficiais' | 'tabela_paisagem';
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
  configs?: Record<string, ConfiguracaoRH>;
  custom: PmrcFormCustomFields;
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
    bancoNome: 'Banco Itaú S/A',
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
    filtroSecretariaEstagio: '',
    filtroSupervisorEstagio: '',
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
  const brasao = await carregarBrasaoPmrc();
  const pageWidth = doc.internal.pageSize.getWidth();
  const compact = Boolean(opts.compacto);
  const inst = opts.configs?.institucional_prefeitura;
  const orgaoNome = (inst?.orgaoNome || 'PREFEITURA MUNICIPAL DE RIO CLARO').toUpperCase();
  const cnpj = inst?.cnpj || DADOS_INSTITUCIONAIS_PADRAO.cnpj;
  const endereco = inst?.enderecoInstitucional || 'Av. João Batista Portugal, nº 230 — Centro — Rio Claro/RJ';
  const depto =
    opts.departamentoLinha || 'Secretaria Municipal de Administração • Divisão de Recursos Humanos';

  // Barra superior institucional sutil
  doc.setFillColor(...PMRC_COLORS.navy);
  doc.rect(0, 0, pageWidth, 3.2, 'F');

  const topY = compact ? 8 : 10;
  const brasaoW = compact ? 15 : 18;
  const brasaoH = compact ? 18.5 : 22;

  if (brasao) {
    try {
      doc.addImage(brasao, 'PNG', 15, topY, brasaoW, brasaoH);
    } catch {
      // ignora se imagem indisponível
    }
  }

  const textStartX = 15 + brasaoW + 4.5;
  const rightLimitX = opts.exibirMolduraFoto ? pageWidth - 44 : pageWidth - 15;
  const maxHeaderW = rightLimitX - textStartX;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 7.5 : 8);
  doc.setTextColor(...PMRC_COLORS.navy);
  doc.text('ESTADO DO RIO DE JANEIRO', textStartX, topY + 3.5);

  doc.setFontSize(compact ? 10.5 : 11.5);
  doc.setTextColor(...PMRC_COLORS.ink);
  doc.text(orgaoNome, textStartX, topY + (compact ? 8 : 9));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 8 : 8.5);
  doc.setTextColor(...PMRC_COLORS.slate);
  const deptoLines = doc.splitTextToSize(depto, maxHeaderW);
  doc.text(deptoLines[0] || depto, textStartX, topY + (compact ? 12.2 : 14));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...PMRC_COLORS.muted);
  const endLines = doc.splitTextToSize(`CNPJ: ${cnpj}  |  ${endereco}`, maxHeaderW);
  doc.text(endLines[0] || '', textStartX, topY + (compact ? 16.2 : 18.5));

  // Etiqueta de código no canto superior direito (se não houver foto 3x4)
  if (opts.etiquetaCodigo && !opts.exibirMolduraFoto) {
    doc.setFillColor(...PMRC_COLORS.navyLight);
    doc.setDrawColor(...PMRC_COLORS.navyBorder);
    doc.setLineWidth(0.25);
    const badgeW = Math.min(46, doc.getTextWidth(opts.etiquetaCodigo) + 8);
    doc.roundedRect(pageWidth - 15 - badgeW, topY + 1, badgeW, 6.2, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...PMRC_COLORS.navy);
    doc.text(opts.etiquetaCodigo, pageWidth - 15 - badgeW / 2, topY + 5.1, { align: 'center' });
  }

  // Quadro opcional Foto 3x4 no canto direito (Checklists)
  if (opts.exibirMolduraFoto) {
    const fx = pageWidth - 15 - 24;
    const fy = topY - 1;
    const fw = 24;
    const fh = 30;
    doc.setFillColor(...PMRC_COLORS.surface);
    doc.setDrawColor(...PMRC_COLORS.navy);
    doc.setLineWidth(0.35);
    doc.roundedRect(fx, fy, fw, fh, 1.2, 1.2, 'FD');

    if (opts.foto3x4DataUrl) {
      try {
        const format = opts.foto3x4DataUrl.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(opts.foto3x4DataUrl, format, fx + 0.8, fy + 0.8, fw - 1.6, fh - 1.6);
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

  // Linha divisória dupla institucional
  const lineY = topY + (compact ? 20.5 : 24.5);
  const lineEndX = opts.exibirMolduraFoto ? pageWidth - 43 : pageWidth - 15;
  doc.setDrawColor(...PMRC_COLORS.navy);
  doc.setLineWidth(0.65);
  doc.line(15, lineY, lineEndX, lineY);
  doc.setDrawColor(...PMRC_COLORS.border);
  doc.setLineWidth(0.2);
  doc.line(15, lineY + 1.1, lineEndX, lineY + 1.1);

  // Faixa de Título do Documento
  let curY = lineY + (compact ? 6.5 : 8.5);
  const titleMaxW = opts.exibirMolduraFoto ? pageWidth - 62 : pageWidth - 32;
  const titleCenterX = opts.exibirMolduraFoto ? 15 + titleMaxW / 2 : pageWidth / 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 11 : 12.5);
  doc.setTextColor(...PMRC_COLORS.navyDark);
  const titleLines = doc.splitTextToSize(opts.titulo.toUpperCase(), titleMaxW);
  doc.text(titleLines, titleCenterX, curY, { align: 'center' });
  curY += titleLines.length * (compact ? 4.8 : 5.6);

  if (opts.subtitulo) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 8.2 : 9);
    doc.setTextColor(...PMRC_COLORS.muted);
    const subLines = doc.splitTextToSize(opts.subtitulo, titleMaxW);
    doc.text(subLines, titleCenterX, curY + 0.5, { align: 'center' });
    curY += subLines.length * 4.2 + 2;
  } else {
    curY += 2.5;
  }

  if (opts.exibirMolduraFoto) {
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
  const total = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...PMRC_COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(15, pageHeight - 13, pageWidth - 15, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...PMRC_COLORS.muted);
    const leftText = notaExtra
      ? `SGRH-PMRC • ${notaExtra} • Emitido em ${formatarDataBR(dataIso)}`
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
