export type FirestoreDate =
  | string
  | {
      seconds?: number;
      nanoseconds?: number;
      toDate?: () => Date;
    };

/**
 * Constantes de validação do banco de dados SGRH (Google Sheets + Apps Script)
 */
export const SCHEMA_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  CPF_DIGITS_REGEX: /^\d{11}$/,
  ISO_DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  COMPETENCIA_REGEX: /^\d{4}-\d{2}$/,
  ID_MAX: 128,
  NOME_MAX: 180,
  EMAIL_MAX: 180,
  TELEFONE_MAX: 40,
  ENDERECO_MAX: 300,
  SECRETARIA_MAX: 160,
  SEI_NUP_MAX: 60,
  OBSERVACAO_MAX: 2000,
  TEXTO_HTML_MAX: 40000,
  RESUMO_AUDIT_MAX: 500,
} as const;

export type SiglaSecretariaPMRC =
  | 'SMA'
  | 'SMS'
  | 'SME'
  | 'SMF'
  | 'SMAS'
  | 'SMOSP'
  | 'SMMA'
  | 'SMDEC'
  | 'SMOP'
  | 'IPRC'
  | 'PGM'
  | 'CGM'
  | 'GP';

export const SECRETARIAS_PMRC_PADRAO: Array<{
  sigla: SiglaSecretariaPMRC;
  nome: string;
}> = [
  { sigla: 'SMA', nome: 'Secretaria Municipal de Administração (SMA)' },
  { sigla: 'SMS', nome: 'Secretaria Municipal de Saúde (SMS)' },
  { sigla: 'SME', nome: 'Secretaria Municipal de Educação (SME)' },
  { sigla: 'SMF', nome: 'Secretaria Municipal de Fazenda (SMF)' },
  { sigla: 'SMAS', nome: 'Secretaria Municipal de Assistência Social (SMAS)' },
  { sigla: 'SMOSP', nome: 'Secretaria Municipal de Obras e Serviços Públicos (SMOSP)' },
  { sigla: 'SMMA', nome: 'Secretaria Municipal de Meio Ambiente (SMMA)' },
  { sigla: 'SMDEC', nome: 'Secretaria Municipal de Desenvolvimento Econômico e Cultura (SMDEC)' },
  { sigla: 'SMOP', nome: 'Secretaria Municipal de Ordem Pública (SMOP)' },
  { sigla: 'IPRC', nome: 'Instituto de Previdência de Rio Claro (IPRC)' },
  { sigla: 'PGM', nome: 'Procuradoria Geral do Município (PGM)' },
  { sigla: 'CGM', nome: 'Controladoria Geral do Município (CGM)' },
  { sigla: 'GP', nome: 'Gabinete do Prefeito (GP)' },
];

export type NivelUsuarioGas = 'ADMIN' | 'RH' | 'PADRAO';

export type PerfilUsuario =
  | 'admin_rh'
  | 'operador_concursos'
  | 'operador_estagios'
  | 'operador_comunitario'
  | 'consulta_secretaria';

export interface UsuarioPreferencias {
  perfilSgrh?: PerfilUsuario;
  email?: string;
  tempoBloqueioMin?: 10 | 15 | 20 | 30;
  solicitacaoResetSenha?: boolean;
  solicitacaoEm?: string;
  [chave: string]: unknown;
}

export interface UsuarioPerfil {
  id?: string;
  uid: string;
  matricula: string;
  nome: string;
  email: string;
  nivel: NivelUsuarioGas;
  perfil: PerfilUsuario;
  secretaria?: string;
  departamento?: string;
  cargo?: string;
  funcaoGratificada?: string;
  ativo: boolean;
  senhaProvisoria?: boolean;
  falhasLogin?: number;
  bloqueadoAte?: string;
  preferencias?: UsuarioPreferencias;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type RegimeCargo = 'estatutario' | 'temporario' | 'comissionado' | 'celetista';

export interface CargoVaga {
  id?: string;
  codigo: string;
  nome: string;
  totalVagas: number;
  vagasOcupadas: number;
  nivelEscolaridade?: string;
  regime: RegimeCargo;
  cargaHorariaSemanal?: number;
  salarioBase?: number;
  exigeConselho?: boolean;
  ativo: boolean;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type StatusSolicitacao =
  | 'aberta'
  | 'em_analise'
  | 'aprovada'
  | 'parcialmente_atendida'
  | 'atendida'
  | 'arquivada';

export interface SolicitacaoPleito {
  id?: string;
  protocolo: string;
  seiNup?: string;
  memorando?: string;
  editalCodigo?: string;
  secretaria: string;
  solicitante?: string;
  justificativa?: string;
  dataSolicitacao: string;
  status: StatusSolicitacao;
  totalSolicitado: number;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type TipoProvimento = 'efetivo' | 'temporario' | 'processo_seletivo';

export interface ItemSolicitacao {
  id?: string;
  solicitacaoId: string;
  cargoId: string;
  cargoNome: string;
  quantidadeSolicitada: number;
  quantidadeAtendida: number;
  tipoProvimento: TipoProvimento;
  observacao?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type StatusCandidato =
  | 'habilitado'
  | 'convocado'
  | 'compareceu'
  | 'nao_compareceu'
  | 'desistente'
  | 'documentacao_pendente'
  | 'apto_posse'
  | 'empossado'
  | 'reclassificado'
  | 'eliminado';

export type TipoConvocacao = 'efetiva' | 'temporaria' | 'nao_convocado';

export type MomentoDesistencia =
  | 'convocacao'
  | 'apos_comparecimento'
  | 'documentacao'
  | 'prazo_vencido';

export type FormaDesistencia =
  | 'balcao_termo'
  | 'email_protocolo'
  | 'apos_retirada_portaria'
  | 'nao_comparecimento'
  | 'outro';

export type EtapaTramitacaoDesistencia =
  | 'montagem_drh'
  | 'memorando_emitido'
  | 'tramitando_sma'
  | 'gabinete_prefeito'
  | 'decreto_publicado';

export interface EventoTramitacaoDesistencia {
  etapa: EtapaTramitacaoDesistencia;
  dataIso: string;
  observacao?: string;
  usuario?: string;
}

export interface ItemResumoLoteDesistencia {
  candidatoId: string;
  nome: string;
  cpfMascarado: string;
  cargoNome: string;
  classificacaoLabel: string;
  dataDesistencia: string;
  momento: MomentoDesistencia;
  forma: FormaDesistencia;
  motivo: string;
}

export interface LoteDesistencia {
  id: string;
  editalCodigo: string;
  dataLote: string;
  titulo: string;
  candidatoIds: string[];
  itensResumo: ItemResumoLoteDesistencia[];
  memorandoNumero?: string;
  memorandoData?: string;
  processoNumero?: string;
  etapaTramitacao: EtapaTramitacaoDesistencia;
  historicoTramitacao: EventoTramitacaoDesistencia[];
  decretoNumero?: string;
  decretoData?: string;
  decretoDiarioOficial?: string;
  observacoes?: string;
  criadoEm: string;
  atualizadoEm: string;
  criadoPor?: string;
}

export interface Candidato {
  id?: string;
  editalCodigo: string;
  inscricao?: string;
  nome: string;
  cpf: string;
  cpfMascarado: string;
  rg?: string;
  dataNascimento?: string;
  sexo?: string;
  email?: string;
  telefone?: string;
  endereco?: string;
  cargoId?: string;
  cargoNome: string;
  posicaoAmpla?: number;
  posicaoCotaRacial?: number;
  posicaoPcd?: number;
  notaFinal?: number;
  status: StatusCandidato;
  convocado: boolean;
  compareceu: boolean;
  naoCompareceu: boolean;
  documentacaoOk: boolean;
  exameMedicoOk?: boolean;
  documentosProduzidos?: string[];
  documentosProduzidosEm?: string;
  tipoConvocacao: TipoConvocacao;
  processoSolicitacao?: string;
  processoAdmissao?: string;
  seiNup?: string;
  secretariaDestino?: string;
  numeracaoConvocacao?: string;
  eventoComparecimento?: string;
  nomeMae?: string;
  escolaridade?: string;
  contaBanco?: string;
  cid?: string;
  observacoes?: string;
  fotoArquivo?: string;
  fotoDocFrente?: string;
  fotoDocVerso?: string;
  // Dados estruturados de desistência, lote de decreto e substituição
  desistenciaData?: string;
  desistenciaMomento?: MomentoDesistencia;
  desistenciaForma?: FormaDesistencia;
  desistenciaMotivo?: string;
  desistenciaTermoAssinado?: boolean;
  desistenciaLoteId?: string;
  desistenciaMemorandoNumero?: string;
  desistenciaProcessoNumero?: string;
  desistenciaDecretoNumero?: string;
  desistenciaDecretoData?: string;
  desistenciaDecretoDiarioOficial?: string;
  portariaNomeacaoNumero?: string;
  portariaNomeacaoData?: string;
  outrosDocumentosRef?: string;
  substituidoPorCandidatoId?: string;
  substituidoPorCandidatoNome?: string;
  substituindoCandidatoId?: string;
  substituindoCandidatoNome?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type ModuloRH = 'concursos' | 'estagios' | 'apenados' | 'geral';
export type StatusDocumentoRH = 'rascunho' | 'emitido' | 'enviado_sei' | 'arquivado';

export interface DocumentoRH {
  id?: string;
  modulo: ModuloRH;
  tipoDocumento: string;
  numero?: string;
  ano: number;
  seiNup?: string;
  secretaria?: string;
  assunto: string;
  textoHtml?: string;
  candidatoId?: string;
  candidatoNome?: string;
  solicitacaoId?: string;
  processoSolicitacao?: string;
  editalCodigo?: string;
  eventoComparecimento?: string;
  dataEmissao: string;
  status: StatusDocumentoRH;
  externalDocId?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export interface TutorEstagio {
  id?: string;
  codigoLegado?: string;
  nome: string;
  cpf?: string;
  cpfMascarado?: string;
  matricula?: string;
  cargo?: string;
  formacao?: string;
  registroConselho?: string;
  secretaria: string;
  setor?: string;
  email?: string;
  telefone?: string;
  atividades1?: string;
  atividades2?: string;
  atividades3?: string;
  observacoes?: string;
  ativo: boolean;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type NivelEstagio = 'medio' | 'tecnico' | 'superior' | 'pos_graduacao';
export type RegimeRemuneracaoEstagio = 'remunerado' | 'nao_remunerado';
export type StatusEstagiario = 'ativo' | 'desligado' | 'suspenso';

export interface Estagiario {
  id?: string;
  codigoLegado?: string;
  nome: string;
  cpf: string;
  cpfMascarado: string;
  rg?: string;
  dataNascimento?: string;
  sexo?: string;
  pcd: boolean;
  email?: string;
  telefone?: string;
  endereco?: string;
  curso?: string;
  instituicaoEnsino?: string;
  nivel: NivelEstagio;
  secretaria: string;
  setor?: string;
  tutorId?: string;
  tutorNome?: string;
  tipoRemuneracao: RegimeRemuneracaoEstagio;
  status: StatusEstagiario;
  mesesAcumuladosCnpj: number;
  ultimaFolhaPonto?: string;
  seiNup?: string;
  matriculaFolha?: string;
  inscricaoCiee?: string;
  contaBanco?: string;
  periodo?: string;
  turno?: string;
  fotoEstagiario?: string;
  observacoes?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type TipoContratoEstagio = 'inicial' | 'aditivo' | 'renovacao';

export interface ContratoEstagio {
  id?: string;
  estagiarioId: string;
  numeroContrato: string;
  tipoContrato: TipoContratoEstagio;
  dataInicio: string;
  dataFinal: string;
  prazoMeses: number;
  cargaHorariaDiaria?: number;
  valorBolsa: number;
  valorTransporte: number;
  valorTaxaCiee: number;
  regime: RegimeRemuneracaoEstagio;
  ativo: boolean;
  seiNup?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type StatusOportunidade = 'aberta' | 'preenchida' | 'cancelada';

export interface OportunidadeEstagio {
  id?: string;
  codigoCiee?: string;
  titulo: string;
  secretaria: string;
  cursoRequerido?: string;
  vagas: number;
  cargaHorariaDiaria?: number;
  valorBolsa?: number;
  valorTransporte?: number;
  status: StatusOportunidade;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type StatusFolhaEstagio = 'aberta' | 'em_conferencia' | 'finalizada';
export type FormulaFolhaEstagio =
  | 'reformulada_recesso'
  | 'proporcional_total'
  | 'bolsa_proporcional_transporte_integral';

export interface FolhaEstagio {
  id?: string;
  competencia: string;
  ano: number;
  mes: number;
  status: StatusFolhaEstagio;
  formulaRegra: FormulaFolhaEstagio;
  valorBolsaPadrao: number;
  valorTransportePadrao: number;
  valorTaxaCieePadrao: number;
  totalEstagiarios: number;
  totalLiquido: number;
  totalTaxaCiee: number;
  seiNup?: string;
  numeroMemorando?: string;
  observacoes?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export interface LancamentoFolhaEstagio {
  id?: string;
  folhaId: string;
  estagiarioId: string;
  estagiarioNome: string;
  estagiarioCpfMascarado: string;
  contratoId?: string;
  numeroContrato?: string;
  secretaria: string;
  diasTrabalhados: number;
  faltas: number;
  diasRecessoRemunerado: number;
  valorBolsaBase: number;
  valorTransporteBase: number;
  valorBolsaCalculado?: number;
  valorTransporteCalculado?: number;
  valorRecessoCalculado?: number;
  valorLiquido: number;
  taxaCiee: number;
  foraDaFolha: boolean;
  conferido: boolean;
  pontoRecebido?: boolean;
  dataRecebimentoPonto?: string;
  mapaFrequencia?: string;
  justificativa?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type StatusApenado = 'ativo' | 'concluido' | 'devolvido_tj' | 'suspenso';

export interface Apenado {
  id?: string;
  codigoLegado?: string;
  nome: string;
  cpf: string;
  cpfMascarado: string;
  rg?: string;
  dataNascimento?: string;
  processoJudicial: string;
  processoPMRC?: string;
  varaComarca?: string;
  seiNup?: string;
  oficioTJ?: string;
  oficioPMRC?: string;
  penaDescricao?: string;
  secretariaLotacao?: string;
  localLotacao?: string;
  responsavelLocal?: string;
  dataInicio: string;
  tempoPenaDias: number;
  dataFinalPrevista: string;
  cargaHorariaTotalPena: number;
  horasCumpridasTotal: number;
  recebidaFrequencia?: boolean;
  enviadaCarta?: boolean;
  enviadaApresentacao?: boolean;
  status: StatusApenado;
  telefone?: string;
  endereco?: string;
  observacoes?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export interface FrequenciaApenado {
  id?: string;
  apenadoId: string;
  competencia: string;
  ano: number;
  mes: number;
  horasTrabalhadas: number;
  diasTrabalhados?: number;
  faltas: number;
  conferido: boolean;
  observacoes?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type TipoDocumentoApenado =
  | 'despacho'
  | 'telegrama'
  | 'memorando'
  | 'oficio'
  | 'oficio_frequencia'
  | 'termo_compromisso'
  | 'capa_envelope'
  | 'folha_frequencia';

export interface DocumentoApenado {
  id?: string;
  apenadoId: string;
  apenadoNome?: string;
  processoReferencia?: string;
  tipoDocumento: TipoDocumentoApenado;
  tipoDocumentoOriginal?: string;
  numero?: string;
  ano: number;
  seiNup?: string;
  destinatario?: string;
  tratamento?: string;
  informarPena?: boolean;
  assunto: string;
  textoHtml?: string;
  comentario?: string;
  dataEmissao: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type StatusEstagioProbatorio =
  | 'pendente_integracao'
  | 'em_andamento'
  | 'homologado'
  | 'nao_aplicavel';

export interface ServidorAdmissao {
  id?: string;
  candidatoId?: string;
  nome: string;
  cpf: string;
  cpfMascarado: string;
  matricula?: string;
  cargoId?: string;
  cargoNome: string;
  secretaria: string;
  editalCodigo?: string;
  regimeJuridico: 'estatutario' | 'temporario' | 'comissionado';
  dataNomeacao?: string;
  dataPosse: string;
  dataExercicio: string;
  estagioProbatorioFimPrevisto?: string;
  estagioProbatorioStatus: StatusEstagioProbatorio;
  sgepExternalId?: string;
  seiNup?: string;
  createdBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type FormatoModeloDocumento = 'pdf_oficial' | 'html_sei' | 'whatsapp';

export interface ModeloDocumento {
  id?: string;
  codigo: string;
  titulo: string;
  modulo: ModuloRH;
  formato: FormatoModeloDocumento;
  versao: number;
  corpoTemplate: string;
  cabecalhoBrasao: boolean;
  ativo: boolean;
  externalGeneratorSlug?: string;
  updatedBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type TipoFeriado =
  | 'nacional'
  | 'estadual_rj'
  | 'municipal_rc'
  | 'ponto_facultativo'
  | 'movel';

export interface FeriadoMunicipal {
  id?: string;
  data: string;
  ano: number;
  nome: string;
  tipo: TipoFeriado;
  ativo: boolean;
  observacao?: string;
  updatedBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type ChaveConfiguracaoRH =
  | 'parametros_estagio'
  | 'institucional_prefeitura'
  | 'comissao_heteroidentificacao'
  | 'assinantes_oficiais'
  | 'lembretes_mural'
  | 'indice_concursos'
  | 'lotes_convocacao'
  | 'lotes_desistencia'
  | 'config_ia';

export interface ConfiguracaoRH {
  id?: string;
  chave: ChaveConfiguracaoRH;
  titulo: string;
  valorBolsa?: number;
  valorTransporte?: number;
  valorTaxaCiee?: number;
  prazoPadraoMeses?: number;
  tetoMesesCnpj?: number;
  orgaoNome?: string;
  cnpj?: string;
  enderecoInstitucional?: string;
  textoConteudo?: string;
  assinanteDiretorNome?: string;
  assinanteDiretorCargo?: string;
  assinanteDiretorMatricula?: string;
  assinanteSecretarioNome?: string;
  assinanteSecretarioCargo?: string;
  updatedBy: string;
  createdAt: FirestoreDate;
  updatedAt: FirestoreDate;
}

export type AcaoAuditLog =
  | 'criar'
  | 'atualizar'
  | 'excluir'
  | 'exportar_pdf'
  | 'exportar_zip'
  | 'revelar_cpf'
  | 'importar_planilha'
  | 'finalizar_folha'
  | 'integrar_sgep';

export interface AuditLog {
  id?: string;
  usuarioUid: string;
  usuarioEmail: string;
  acao: AcaoAuditLog;
  entidade: string;
  entidadeId?: string;
  resumo: string;
  createdAt: FirestoreDate;
}
