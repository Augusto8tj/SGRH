import {
  gasBatchUpsert,
  gasUpsertRecord,
  getCurrentUser,
  getSessionToken,
  registerBeforeLogoutHook,
  type GasBatchOperation,
} from './gasApi.ts';
import {
  executarChatOllama,
  lerConfigIALocal,
  lerTokenTunelOllamaLocal,
} from './aiModelConfig.ts';
import type {
  Candidato,
  CargoVaga,
  ConfiguracaoRH,
  ItemSolicitacao,
  SolicitacaoPleito,
  StatusCandidato,
  StatusSolicitacao,
  TipoConvocacao,
} from '../types/database.ts';
import {
  formatarDataBR,
  formatarDataExtensoPTBR,
  hojeISO,
  limparDocumento,
  nomeMesPTBR,
  validarExclusividadePresenca,
} from './domainRules.ts';
import {
  gerarIdSeguro,
  invalidateRepoCache,
  listarConfiguracoesRH,
  listarItensSolicitacao,
  listarSolicitacoes,
  patchCandidatoInCache,
  registrarAuditoriaLGPD,
  salvarConfiguracaoRH,
} from './rhRepository.ts';
import { DADOS_INSTITUCIONAIS_PADRAO } from './templatesCatalog.ts';

// =============================================================================
// 1. TIPOS & PARÂMETROS EDITÁVEIS POR EDITAL
// =============================================================================

export type ListaConvocacao = 'ampla' | 'cota_racial' | 'pcd';

export interface RegraAlternanciaEdital {
  /** Posição inicial da Cota Racial (padrão municipal 20%: 3ª vaga) */
  cotaInicio: number;
  /** Intervalo entre vagas de Cota Racial (padrão 20%: a cada 5 vagas -> 3, 8, 13, 18...) */
  cotaPasso: number;
  /** Lista explícita opcional de posições para Cota (sobrescreve início/passo se preenchida) */
  cotaPosicoesCustom?: string;
  /** Primeira vaga PcD (padrão 5%: 5ª vaga) */
  pcdPrimeira: number;
  /** Início das demais vagas PcD (padrão 5%: 21ª vaga) */
  pcdProximasInicio: number;
  /** Intervalo das demais vagas PcD (padrão 5%: a cada 20 vagas -> 21, 41, 61...) */
  pcdPasso: number;
  /** Lista explícita opcional de posições para PcD (sobrescreve regra padrão se preenchida) */
  pcdPosicoesCustom?: string;
}

export interface ParametrosEditalConvocacao {
  tituloPublicacao: string;
  numeroEditalCurto: string;
  decretoHomologacao: string;
  dataHomologacaoIso?: string;
  prazoValidadeAnos?: number;
  prorrogado?: boolean;
  decretoProrrogacao?: string;
  portariaPrazo: string;
  prazoDiasTexto: string;
  prazoComparecimentoDias?: number;
  capituloItemDesclassificacao: string;
  prefeitoNome: string;
  prefeitoCargo: string;
  prefeitoMatricula: string;
  telefoneFixoRh: string;
  telefoneWhatsappRh: string;
  cepPrefeitura: string;
  enderecoPrefeituraCurto: string;
  regraAlternancia: RegraAlternanciaEdital;
  /** Texto oficial de publicidade salvo por edital (personalizável com botão específico) */
  textoPublicidadeOficial?: string;
}

export interface AgendaEventoConvocacao {
  id: string;
  titulo: string;
  dataComparecimentoIso: string;
  horaInicial: string;
  intervaloMinutos: number;
  dataPublicacaoIso: string;
  observacao?: string;
}

export interface HorarioOcupadoSlot {
  horaHHMM: string;
  candidatoNome: string;
  cargoNome: string;
  origem: 'banco' | 'lote';
}

export interface SolicitacaoComItens extends SolicitacaoPleito {
  itens: ItemSolicitacao[];
}

export interface ItemLoteConvocacao {
  candidato: Candidato;
  listaUsada: ListaConvocacao;
  dataComparecimentoIso: string;
  horaComparecimento: string;
  situacaoTexto: string;
  secretariaDestino: string;
  seiNup: string;
  tipoConvocacao: Exclude<TipoConvocacao, 'nao_convocado'>;
  solicitacaoId?: string;
  itemSolicitacaoId?: string;
}

export type OrigemSlotVaga =
  | 'ocupada_banco'
  | 'no_lote'
  | 'proxima_vaga'
  | 'prevista'
  | 'desistente_sem_reposicao'
  | 'vaga_sem_candidato';

export interface ProximoSlotPreview {
  vagaNumero: number;
  /** Lista prevista pela regra de alternância para esta vaga */
  lista: ListaConvocacao;
  /** Lista efetivamente utilizada (pode divergir em caso de reversão ou reposição reservada) */
  listaEfetiva: ListaConvocacao;
  atual: boolean;
  origem: OrigemSlotVaga;
  candidato: Candidato | null;
  posicaoNoConcurso: number | null;
  itemLote?: ItemLoteConvocacao | null;
  /** Candidatos chamados anteriormente para esta vaga/lista que não compareceram ou desistiram */
  tentativasAnteriores: Candidato[];
  houveReversao?: boolean;
  ehReposicao?: boolean;
}

export interface AnaliseDeterministicaCargo {
  proximaVagaNumero: number;
  listaTeorica: ListaConvocacao;
  listaEfetiva: ListaConvocacao;
  houveFallback: boolean;
  ehReposicaoReservada: boolean;
  pendenciaReposicaoCota: boolean;
  pendenciaReposicaoPcd: boolean;
  motivoDeterministico: string;
  regraTexto: string;
  chamadasEfetivasTotal: number;
  noLoteAtualMesmoCargo: number;
  chamadosAmpla: number;
  chamadosCota: number;
  chamadosPcd: number;
  desistentesOuAusentesAmpla: number;
  desistentesOuAusentesCota: number;
  desistentesOuAusentesPcd: number;
  disponiveisAmpla: Candidato[];
  disponiveisCota: Candidato[];
  disponiveisPcd: Candidato[];
  proximoRecomendado: Candidato | null;
  mapaProximasVagas: ProximoSlotPreview[];
}

export interface ParecerIAConvocacao {
  listaRecomendada: ListaConvocacao;
  tituloDecisao: string;
  parecerTecnico: string;
  alertaRisco: string;
}

const STORAGE_KEY_PARAMS = 'sgrh_pmrc_edital_convocacao_params_v1';
const STORAGE_KEY_AGENDAS = 'sgrh_pmrc_agendas_convocacao_v1';

export const REGRA_ALTERNANCIA_PADRAO: RegraAlternanciaEdital = {
  cotaInicio: 3,
  cotaPasso: 5,
  cotaPosicoesCustom: '',
  pcdPrimeira: 5,
  pcdProximasInicio: 21,
  pcdPasso: 20,
  pcdPosicoesCustom: '',
};

export function extrairNumeroEdital(editalCodigo: string): string {
  const m = editalCodigo.match(/(\d{1,3}\s*\/\s*\d{4})/);
  if (!m) return '001/2023';
  const [num, ano] = m[1].replace(/\s+/g, '').split('/');
  return `${num.padStart(3, '0')}/${ano}`;
}

export function criarParametrosPadraoEdital(editalCodigo: string): ParametrosEditalConvocacao {
  const numCurto = extrairNumeroEdital(editalCodigo);
  const ehPss = /pss|seletivo|tempor/i.test(editalCodigo);
  const anoMatch = numCurto.match(/\/(\d{4})$/);
  const anoEdital = anoMatch ? Number(anoMatch[1]) : new Date().getFullYear();
  return {
    tituloPublicacao: ehPss
      ? `Processo Seletivo Simplificado ${numCurto}`
      : `Concurso Público ${numCurto}`,
    numeroEditalCurto: numCurto,
    decretoHomologacao: 'Nº 3968/2023',
    dataHomologacaoIso: ehPss ? `${anoEdital}-03-01` : `${anoEdital}-12-20`,
    prazoValidadeAnos: ehPss ? 1 : 2,
    prorrogado: false,
    decretoProrrogacao: '',
    portariaPrazo: 'Nº 661/2023',
    prazoDiasTexto: '10 (dez)',
    prazoComparecimentoDias: 10,
    capituloItemDesclassificacao: 'Capítulo 14 Item 7.2',
    prefeitoNome: 'Babton da Silva Biondi',
    prefeitoCargo: 'Prefeito',
    prefeitoMatricula: 'Mat. 33/721',
    telefoneFixoRh: '24-33321292',
    telefoneWhatsappRh: '(24) 99983-9988',
    cepPrefeitura: '27460-000',
    enderecoPrefeituraCurto: 'RUA JOÃO BATISTA PORTUGAL, 230',
    regraAlternancia: { ...REGRA_ALTERNANCIA_PADRAO },
  };
}

export function carregarParametrosEdital(editalCodigo: string): ParametrosEditalConvocacao {
  const padrao = criarParametrosPadraoEdital(editalCodigo);
  if (!editalCodigo || typeof window === 'undefined') return padrao;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PARAMS);
    if (!raw) return padrao;
    const all = JSON.parse(raw) as Record<string, Partial<ParametrosEditalConvocacao>>;
    const saved = all[editalCodigo];
    if (!saved) return padrao;
    return {
      ...padrao,
      ...saved,
      regraAlternancia: {
        ...padrao.regraAlternancia,
        ...(saved.regraAlternancia ?? {}),
      },
    };
  } catch {
    return padrao;
  }
}

export function gerarTextoPublicidadePadrao(editalParams: ParametrosEditalConvocacao): string {
  return `O Prefeito Municipal de Rio Claro, RJ, no uso de suas atribuições legais, torna público que, nesta data, estão sendo convocados os candidatos listados a seguir para comparecerem ao Departamento de Recursos Humanos, na sede da Prefeitura Municipal de Rio Claro, conforme dispõe o Edital ${editalParams.numeroEditalCurto}, obedecendo estritamente a ordem de classificação final do Concurso Público homologado através do Decreto ${editalParams.decretoHomologacao}. As convocações estão sendo realizadas através de publicação no Diário Oficial do Município, no site oficial da Prefeitura e também telegramas com aviso de recebimento, onde constam a data e o horário para comparecimento no prazo máximo de ${editalParams.prazoDiasTexto} dias, conforme Portaria ${editalParams.portariaPrazo}. O não comparecimento quando convocado implicará na exclusão e desclassificação do candidato, conforme ${editalParams.capituloItemDesclassificacao} do Edital.`;
}

export function obterTextoPublicidadeEfetivo(editalParams: ParametrosEditalConvocacao): string {
  const custom = (editalParams.textoPublicidadeOficial || '').trim();
  return custom || gerarTextoPublicidadePadrao(editalParams);
}

export function salvarParametrosEdital(
  editalCodigo: string,
  params: ParametrosEditalConvocacao
): void {
  if (!editalCodigo || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PARAMS);
    const all = raw ? (JSON.parse(raw) as Record<string, ParametrosEditalConvocacao>) : {};
    all[editalCodigo] = params;
    window.localStorage.setItem(STORAGE_KEY_PARAMS, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent('sgrh:edital-params-updated', { detail: { editalCodigo } }));
  } catch {
    // falha silenciosa em armazenamento local
  }
}

// =============================================================================
// 1B. AGENDAS / EVENTOS REUTILIZÁVEIS DE CONVOCAÇÃO (DIA E HORA SEM CONFLITO)
// =============================================================================

export function carregarAgendasSalvas(): AgendaEventoConvocacao[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_AGENDAS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as AgendaEventoConvocacao[])
      .filter((a) => a && typeof a.id === 'string' && typeof a.dataComparecimentoIso === 'string')
      .sort((a, b) => b.dataComparecimentoIso.localeCompare(a.dataComparecimentoIso));
  } catch {
    return [];
  }
}

export function salvarAgendaEvento(agenda: AgendaEventoConvocacao): AgendaEventoConvocacao[] {
  const existentes = carregarAgendasSalvas().filter((a) => a.id !== agenda.id);
  const atualizado = [agenda, ...existentes].slice(0, 30);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY_AGENDAS, JSON.stringify(atualizado));
    } catch {
      // ignora erro de quota
    }
  }
  return atualizado.sort((a, b) => b.dataComparecimentoIso.localeCompare(a.dataComparecimentoIso));
}

export function removerAgendaEvento(agendaId: string): AgendaEventoConvocacao[] {
  const atualizado = carregarAgendasSalvas().filter((a) => a.id !== agendaId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY_AGENDAS, JSON.stringify(atualizado));
    } catch {
      // ignora erro
    }
  }
  return atualizado;
}

const MESES_PARA_NUMERO: Record<string, string> = {
  janeiro: '01',
  fevereiro: '02',
  marco: '03',
  março: '03',
  abril: '04',
  maio: '05',
  junho: '06',
  julho: '07',
  agosto: '08',
  setembro: '09',
  outubro: '10',
  novembro: '11',
  dezembro: '12',
};

/**
 * Extrai data ISO e horário HH:MM de textos gravados em `eventoComparecimento`, ex.:
 * "29 de outubro de 2026, às 10h20", "27 de outubro de 2026, às 10h" ou "29/10/2026 às 09:30".
 */
export function extrairDataHoraDeEventoTexto(
  texto?: string
): { dataIso: string; horaHHMM: string } | null {
  if (!texto) return null;
  const limpo = texto.trim().toLowerCase();

  let dataIso = '';
  const mExt = limpo.match(/(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})/);
  if (mExt) {
    const mesNum = MESES_PARA_NUMERO[mExt[2]];
    if (mesNum) {
      dataIso = `${mExt[3]}-${mesNum}-${mExt[1].padStart(2, '0')}`;
    }
  }
  if (!dataIso) {
    const mBr = limpo.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (mBr) {
      dataIso = `${mBr[3]}-${mBr[2].padStart(2, '0')}-${mBr[1].padStart(2, '0')}`;
    }
  }
  if (!dataIso) return null;

  let horaHHMM = '';
  const mHora = limpo.match(/(\d{1,2})\s*[h:]\s*(\d{2})?/);
  if (mHora) {
    const hh = Math.min(23, Number(mHora[1]));
    const mm = mHora[2] ? Math.min(59, Number(mHora[2])) : 0;
    horaHHMM = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  return { dataIso, horaHHMM: horaHHMM || '09:00' };
}

export function mapearHorariosOcupadosPorData(
  candidatos: Candidato[],
  lote: ItemLoteConvocacao[]
): Map<string, HorarioOcupadoSlot[]> {
  const mapa = new Map<string, HorarioOcupadoSlot[]>();
  const addSlot = (dataIso: string, slot: HorarioOcupadoSlot) => {
    const lista = mapa.get(dataIso) ?? [];
    lista.push(slot);
    mapa.set(dataIso, lista);
  };

  const idsNoLote = new Set(lote.map((i) => i.candidato.id).filter(Boolean) as string[]);

  for (const c of candidatos) {
    if (!c.convocado || !c.eventoComparecimento) continue;
    if (c.id && idsNoLote.has(c.id)) continue;
    const parsed = extrairDataHoraDeEventoTexto(c.eventoComparecimento);
    if (!parsed) continue;
    addSlot(parsed.dataIso, {
      horaHHMM: parsed.horaHHMM,
      candidatoNome: c.nome,
      cargoNome: c.cargoNome,
      origem: 'banco',
    });
  }

  for (const item of lote) {
    if (!item.dataComparecimentoIso || !item.horaComparecimento) continue;
    addSlot(item.dataComparecimentoIso, {
      horaHHMM: item.horaComparecimento,
      candidatoNome: item.candidato.nome,
      cargoNome: item.candidato.cargoNome,
      origem: 'lote',
    });
  }

  for (const [k, arr] of mapa.entries()) {
    arr.sort((a, b) => a.horaHHMM.localeCompare(b.horaHHMM));
    mapa.set(k, arr);
  }

  return mapa;
}

function horaParaMinutos(hhmm: string): number {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 9 * 60;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

function minutosParaHora(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Encontra o próximo horário livre para uma data de convocação respeitando o intervalo
 * configurado e sem sobrepor nenhum candidato já agendado no banco ou no lote atual.
 */
export function calcularProximoHorarioLivre(
  horaInicial: string,
  intervaloMinutos: number,
  ocupadosNoDia: HorarioOcupadoSlot[]
): string {
  const passo = Math.max(1, intervaloMinutos || 10);
  const ocupadosSet = new Set(ocupadosNoDia.map((s) => s.horaHHMM));
  let cursor = horaParaMinutos(horaInicial);

  if (ocupadosNoDia.length > 0) {
    const ultimoOcupadoMin = Math.max(...ocupadosNoDia.map((s) => horaParaMinutos(s.horaHHMM)));
    if (cursor <= ultimoOcupadoMin) {
      // Tenta primeiro um horário livre a partir da horaInicial; se todos ocupados até o fim, segue após o último
      let candidatoMin = cursor;
      let encontrouLacuna = false;
      while (candidatoMin <= ultimoOcupadoMin) {
        const hhmm = minutosParaHora(candidatoMin);
        if (!ocupadosSet.has(hhmm)) {
          cursor = candidatoMin;
          encontrouLacuna = true;
          break;
        }
        candidatoMin += passo;
      }
      if (!encontrouLacuna) {
        cursor = ultimoOcupadoMin + passo;
      }
    }
  }

  let tentativas = 0;
  while (ocupadosSet.has(minutosParaHora(cursor)) && tentativas < 144) {
    cursor += passo;
    tentativas++;
  }
  return minutosParaHora(cursor);
}

// =============================================================================
// 2. MOTOR DETERMINÍSTICO DE ALTERNÂNCIA & REPOSIÇÃO (AMPLA / COTA 20% / PcD 5%)
// =============================================================================

export const LABEL_LISTA_CONVOCACAO: Record<ListaConvocacao, string> = {
  ampla: 'Ampla Concorrência (A.C.)',
  cota_racial: 'Cota Racial (20%)',
  pcd: 'Pessoa com Deficiência (PcD)',
};

export const SIGLA_LISTA_CONVOCACAO: Record<ListaConvocacao, string> = {
  ampla: 'A.C.',
  cota_racial: 'Cota',
  pcd: 'PcD',
};

function parsePosicoesCustom(texto?: string): Set<number> | null {
  if (!texto || !texto.trim()) return null;
  const nums = texto
    .split(/[,\s;]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 5000);
  return nums.length > 0 ? new Set(nums) : null;
}

export function determinarListaParaVaga(
  vagaNumero: number,
  regra: RegraAlternanciaEdital
): ListaConvocacao {
  const n = Math.max(1, Math.floor(vagaNumero));

  const pcdCustom = parsePosicoesCustom(regra.pcdPosicoesCustom);
  const ehPcd = pcdCustom
    ? pcdCustom.has(n)
    : n === Math.max(1, Math.floor(regra.pcdPrimeira)) ||
      (n >= Math.max(2, Math.floor(regra.pcdProximasInicio)) &&
        (n - Math.max(2, Math.floor(regra.pcdProximasInicio))) %
          Math.max(1, Math.floor(regra.pcdPasso)) ===
          0);

  const cotaCustom = parsePosicoesCustom(regra.cotaPosicoesCustom);
  const ehCota = cotaCustom
    ? cotaCustom.has(n)
    : n >= Math.max(1, Math.floor(regra.cotaInicio)) &&
      (n - Math.max(1, Math.floor(regra.cotaInicio))) %
        Math.max(1, Math.floor(regra.cotaPasso)) ===
        0;

  if (ehPcd) return 'pcd';
  if (ehCota) return 'cota_racial';
  return 'ampla';
}

export function descreverRegraAlternancia(regra: RegraAlternanciaEdital): string {
  const cotaDesc = regra.cotaPosicoesCustom?.trim()
    ? `Cota Racial nas posições [${regra.cotaPosicoesCustom.trim()}]`
    : `Cota Racial (20%): ${regra.cotaInicio}ª, ${regra.cotaInicio + regra.cotaPasso}ª, ${regra.cotaInicio + regra.cotaPasso * 2}ª... (a cada ${regra.cotaPasso} vagas)`;
  const pcdDesc = regra.pcdPosicoesCustom?.trim()
    ? `PcD nas posições [${regra.pcdPosicoesCustom.trim()}]`
    : `PcD (5%): ${regra.pcdPrimeira}ª, ${regra.pcdProximasInicio}ª, ${regra.pcdProximasInicio + regra.pcdPasso}ª... (a cada ${regra.pcdPasso} vagas)`;
  return `${cotaDesc} · ${pcdDesc}`;
}

export function candidatoEhElegivelParaConvocacao(c: Candidato, idsNoLote: Set<string>): boolean {
  if (!c.id || idsNoLote.has(c.id)) return false;
  if (c.convocado) return false;
  return c.status === 'habilitado' || c.status === 'reclassificado';
}

function candidatoContaComoChamadaAtiva(c: Candidato): boolean {
  return (
    c.convocado ||
    c.status === 'convocado' ||
    c.status === 'compareceu' ||
    c.status === 'documentacao_pendente' ||
    c.status === 'apto_posse' ||
    c.status === 'empossado'
  );
}

function candidatoDesistiuOuFaltou(c: Candidato): boolean {
  return (
    c.naoCompareceu ||
    c.status === 'nao_compareceu' ||
    c.status === 'desistente' ||
    c.status === 'eliminado'
  );
}

const TAG_LISTA_REGEX = /\[lista:(ampla|cota_racial|pcd)\]/gi;

export function extrairTagListaExplicita(observacoes?: string): ListaConvocacao | null {
  const obs = (observacoes || '').toLowerCase();
  if (obs.includes('[lista:pcd]')) return 'pcd';
  if (obs.includes('[lista:cota_racial]')) return 'cota_racial';
  if (obs.includes('[lista:ampla]')) return 'ampla';
  return null;
}

export function aplicarTagListaObservacoes(
  observacoes: string,
  lista: ListaConvocacao | 'auto'
): string {
  const limpa = (observacoes || '')
    .replace(TAG_LISTA_REGEX, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (lista === 'auto') return limpa;
  const tag = `[lista:${lista}]`;
  return (limpa ? `${limpa}\n${tag}` : tag).slice(0, 1980);
}

export function inferirListaOrigemCandidato(
  c: Candidato,
  candidatosCargo?: Candidato[]
): ListaConvocacao {
  const explicita = extrairTagListaExplicita(c.observacoes);
  if (explicita) return explicita;

  const temPcd = typeof c.posicaoPcd === 'number' && c.posicaoPcd > 0;
  const temCota = typeof c.posicaoCotaRacial === 'number' && c.posicaoCotaRacial > 0;
  const temAmpla = typeof c.posicaoAmpla === 'number' && c.posicaoAmpla > 0;

  if (!temPcd && !temCota) return 'ampla';
  if (temPcd && !temAmpla && !temCota) return 'pcd';
  if (temCota && !temAmpla && !temPcd) return 'cota_racial';

  // Candidato inscrito simultaneamente na Ampla e em Cota/PcD (padrão real do concurso):
  // Quando temos o contexto do cargo, comparamos quantos candidatos AINDA NÃO CONVOCADOS
  // existem à frente dele na Ampla vs na lista reservada. Se há candidatos não convocados
  // na Ampla com classificação melhor que a dele, ele foi chamado pela lista reservada!
  if (candidatosCargo && candidatosCargo.length > 0) {
    const naoConvocados = candidatosCargo.filter(
      (x) =>
        x.id !== c.id &&
        !candidatoContaComoChamadaAtiva(x) &&
        !candidatoDesistiuOuFaltou(x) &&
        (x.status === 'habilitado' || x.status === 'reclassificado')
    );

    const puladosAmpla = temAmpla
      ? naoConvocados.filter(
          (x) =>
            typeof x.posicaoAmpla === 'number' &&
            x.posicaoAmpla > 0 &&
            x.posicaoAmpla < (c.posicaoAmpla ?? 0)
        ).length
      : Number.MAX_SAFE_INTEGER;

    const puladosCota = temCota
      ? naoConvocados.filter(
          (x) =>
            typeof x.posicaoCotaRacial === 'number' &&
            x.posicaoCotaRacial > 0 &&
            x.posicaoCotaRacial < (c.posicaoCotaRacial ?? 0)
        ).length
      : Number.MAX_SAFE_INTEGER;

    const puladosPcd = temPcd
      ? naoConvocados.filter(
          (x) =>
            typeof x.posicaoPcd === 'number' &&
            x.posicaoPcd > 0 &&
            x.posicaoPcd < (c.posicaoPcd ?? 0)
        ).length
      : Number.MAX_SAFE_INTEGER;

    if (temPcd && puladosPcd < puladosAmpla && (!temCota || puladosPcd <= puladosCota)) {
      return 'pcd';
    }
    if (temCota && puladosCota < puladosAmpla) {
      return 'cota_racial';
    }
    if (!temAmpla) {
      return temPcd ? 'pcd' : 'cota_racial';
    }
    return 'ampla';
  }

  // Sem contexto do cargo, prioriza posição reservada se a classificação na Ampla for muito mais alta
  if (temPcd && (!temAmpla || (c.posicaoPcd ?? 0) < (c.posicaoAmpla ?? 0))) return 'pcd';
  if (temCota && (!temAmpla || (c.posicaoCotaRacial ?? 0) < (c.posicaoAmpla ?? 0))) {
    return 'cota_racial';
  }
  return 'ampla';
}

export function analisarProximaConvocacaoCargo(params: {
  candidatosCargo: Candidato[];
  itensLoteMesmoCargo: ItemLoteConvocacao[];
  regra: RegraAlternanciaEdital;
}): AnaliseDeterministicaCargo {
  const { candidatosCargo, itensLoteMesmoCargo, regra } = params;
  const idsNoLote = new Set(
    itensLoteMesmoCargo.map((i) => i.candidato.id).filter(Boolean) as string[]
  );

  const obterPosicaoNaLista = (c: Candidato, lista: ListaConvocacao): number | null => {
    if (lista === 'cota_racial') return c.posicaoCotaRacial ?? c.posicaoAmpla ?? null;
    if (lista === 'pcd') return c.posicaoPcd ?? c.posicaoAmpla ?? null;
    return c.posicaoAmpla ?? c.posicaoCotaRacial ?? c.posicaoPcd ?? null;
  };

  const ordenarPorLista = (arr: Candidato[], lista: ListaConvocacao) =>
    [...arr].sort(
      (a, b) =>
        (obterPosicaoNaLista(a, lista) ?? 999999) - (obterPosicaoNaLista(b, lista) ?? 999999) ||
        a.nome.localeCompare(b.nome, 'pt-BR')
    );

  const disponiveisAmpla = candidatosCargo
    .filter((c) => candidatoEhElegivelParaConvocacao(c, idsNoLote))
    .filter((c) => typeof c.posicaoAmpla === 'number' && c.posicaoAmpla > 0)
    .sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));

  const semPosicao = candidatosCargo
    .filter((c) => candidatoEhElegivelParaConvocacao(c, idsNoLote))
    .filter(
      (c) =>
        !(typeof c.posicaoAmpla === 'number' && c.posicaoAmpla > 0) &&
        !(typeof c.posicaoCotaRacial === 'number' && c.posicaoCotaRacial > 0) &&
        !(typeof c.posicaoPcd === 'number' && c.posicaoPcd > 0)
    )
    .sort((a, b) => a.nome.localeCompare(b.nome));

  const amplaFinal = [...disponiveisAmpla, ...semPosicao];

  const disponiveisCota = candidatosCargo
    .filter((c) => candidatoEhElegivelParaConvocacao(c, idsNoLote))
    .filter((c) => typeof c.posicaoCotaRacial === 'number' && c.posicaoCotaRacial > 0)
    .sort((a, b) => (a.posicaoCotaRacial ?? 999999) - (b.posicaoCotaRacial ?? 999999));

  const disponiveisPcd = candidatosCargo
    .filter((c) => candidatoEhElegivelParaConvocacao(c, idsNoLote))
    .filter((c) => typeof c.posicaoPcd === 'number' && c.posicaoPcd > 0)
    .sort((a, b) => (a.posicaoPcd ?? 999999) - (b.posicaoPcd ?? 999999));

  // ===========================================================================
  // CLASSIFICAÇÃO REAL DO HISTÓRICO DO CARGO (RESPEITANDO DUPLA INSCRIÇÃO)
  // ===========================================================================
  const historicoCandidatos = candidatosCargo.filter(
    (c) => candidatoContaComoChamadaAtiva(c) || candidatoDesistiuOuFaltou(c)
  );

  // Separa primeiro quem tem lista clara (tag explícita, lista única, ou pulou candidatos na Ampla)
  // e resolve empates de dupla inscrição (ex.: 3º A.C. que também é 1º Cota) na ordem das vagas!
  const listaFixaPorId = new Map<string, ListaConvocacao>();
  const naoConvocadosCargo = candidatosCargo.filter(
    (x) =>
      !candidatoContaComoChamadaAtiva(x) &&
      !candidatoDesistiuOuFaltou(x) &&
      (x.status === 'habilitado' || x.status === 'reclassificado')
  );

  const keyCand = (c: Candidato) => c.id || `${c.cpf}:${c.nome}`;

  for (const c of historicoCandidatos) {
    const k = keyCand(c);
    const tag = extrairTagListaExplicita(c.observacoes);
    if (tag) {
      listaFixaPorId.set(k, tag);
      continue;
    }

    const temAmpla = typeof c.posicaoAmpla === 'number' && c.posicaoAmpla > 0;
    const temCota = typeof c.posicaoCotaRacial === 'number' && c.posicaoCotaRacial > 0;
    const temPcd = typeof c.posicaoPcd === 'number' && c.posicaoPcd > 0;

    if (!temCota && !temPcd) {
      listaFixaPorId.set(k, 'ampla');
      continue;
    }
    if (temPcd && !temAmpla && !temCota) {
      listaFixaPorId.set(k, 'pcd');
      continue;
    }
    if (temCota && !temAmpla && !temPcd) {
      listaFixaPorId.set(k, 'cota_racial');
      continue;
    }

    // Dupla lista: verifica se há candidatos ainda não convocados à frente dele na Ampla
    const puladosAmpla = temAmpla
      ? naoConvocadosCargo.filter(
          (x) =>
            typeof x.posicaoAmpla === 'number' &&
            x.posicaoAmpla > 0 &&
            x.posicaoAmpla < (c.posicaoAmpla ?? 0)
        ).length
      : Number.MAX_SAFE_INTEGER;
    const puladosCota = temCota
      ? naoConvocadosCargo.filter(
          (x) =>
            typeof x.posicaoCotaRacial === 'number' &&
            x.posicaoCotaRacial > 0 &&
            x.posicaoCotaRacial < (c.posicaoCotaRacial ?? 0)
        ).length
      : Number.MAX_SAFE_INTEGER;
    const puladosPcd = temPcd
      ? naoConvocadosCargo.filter(
          (x) =>
            typeof x.posicaoPcd === 'number' &&
            x.posicaoPcd > 0 &&
            x.posicaoPcd < (c.posicaoPcd ?? 0)
        ).length
      : Number.MAX_SAFE_INTEGER;

    if (temPcd && puladosPcd < puladosAmpla && (!temCota || puladosPcd <= puladosCota)) {
      listaFixaPorId.set(k, 'pcd');
    } else if (temCota && puladosCota < puladosAmpla) {
      listaFixaPorId.set(k, 'cota_racial');
    }
    // Se puladosAmpla === 0 (ex.: 1º A.C. e 1º Cota, ou todos até ele foram chamados),
    // fica "flexível" para o alocador de vagas encaixar na vaga exata da alternância!
  }

  // Aloca os históricos (banco + lote) vaga por vaga respeitando a ordem legal (1ª, 2ª, 3ª Cota, 4ª, 5ª PcD...)
  const usadosHistorico = new Set<string>();
  const usadosLote = new Set<string>();

  const ehElegivelHistoricoNaLista = (c: Candidato, lista: ListaConvocacao): boolean => {
    if (usadosHistorico.has(keyCand(c))) return false;
    const fixa = listaFixaPorId.get(keyCand(c));
    if (fixa) return fixa === lista;
    if (lista === 'pcd') return typeof c.posicaoPcd === 'number' && c.posicaoPcd > 0;
    if (lista === 'cota_racial') {
      return typeof c.posicaoCotaRacial === 'number' && c.posicaoCotaRacial > 0;
    }
    return true;
  };

  const obterFilaHistorico = (lista: ListaConvocacao): Candidato[] =>
    ordenarPorLista(
      historicoCandidatos.filter((c) => ehElegivelHistoricoNaLista(c, lista)),
      lista
    );

  const obterFilaLote = (lista: ListaConvocacao): ItemLoteConvocacao[] =>
    itensLoteMesmoCargo.filter((i) => !usadosLote.has(keyCand(i.candidato)) && i.listaUsada === lista);

  const consumirHistoricoDaLista = (
    lista: ListaConvocacao
  ): {
    ativo: { candidato: Candidato; origem: 'ocupada_banco' | 'no_lote'; itemLote?: ItemLoteConvocacao } | null;
    ausentes: Candidato[];
  } => {
    const filaBanco = obterFilaHistorico(lista);
    const ausentes: Candidato[] = [];

    for (const c of filaBanco) {
      if (candidatoDesistiuOuFaltou(c)) {
        usadosHistorico.add(keyCand(c));
        ausentes.push(c);
        continue;
      }
      if (candidatoContaComoChamadaAtiva(c)) {
        usadosHistorico.add(keyCand(c));
        return {
          ativo: { candidato: c, origem: 'ocupada_banco' },
          ausentes,
        };
      }
    }

    const filaLote = obterFilaLote(lista);
    if (filaLote.length > 0) {
      const item = filaLote[0];
      usadosLote.add(keyCand(item.candidato));
      return {
        ativo: { candidato: item.candidato, origem: 'no_lote', itemLote: item },
        ausentes,
      };
    }

    return { ativo: null, ausentes };
  };

  // Conta primeiro quantos ativos existem no total (banco + lote) para dimensionar a janela
  const totalAtivosBanco = historicoCandidatos.filter(
    (c) => !candidatoDesistiuOuFaltou(c) && candidatoContaComoChamadaAtiva(c)
  ).length;
  const totalAtivosGeral = totalAtivosBanco + itensLoteMesmoCargo.length;

  const disponiveisSimulados: Record<ListaConvocacao, Candidato[]> = {
    ampla: [...amplaFinal],
    cota_racial: [...disponiveisCota],
    pcd: [...disponiveisPcd],
  };
  const idsUsadosFuturo = new Set<string>();

  const temDisponivelNaLista = (lista: ListaConvocacao): boolean =>
    disponiveisSimulados[lista].some((c) => !idsUsadosFuturo.has(keyCand(c)));

  const consumirProximoDisponivel = (
    listaPreferida: ListaConvocacao
  ): { candidato: Candidato | null; listaUsada: ListaConvocacao } => {
    const ordem: ListaConvocacao[] =
      listaPreferida === 'pcd'
        ? ['pcd', 'ampla', 'cota_racial']
        : listaPreferida === 'cota_racial'
          ? ['cota_racial', 'ampla', 'pcd']
          : ['ampla', 'cota_racial', 'pcd'];

    for (const l of ordem) {
      const fila = disponiveisSimulados[l];
      while (fila.length > 0) {
        const cand = fila.shift()!;
        const chave = keyCand(cand);
        if (idsUsadosFuturo.has(chave)) continue;
        idsUsadosFuturo.add(chave);
        return { candidato: cand, listaUsada: l };
      }
    }
    return { candidato: null, listaUsada: listaPreferida };
  };

  // Passo 1: Percorre as vagas e aloca primeiro os candidatos JÁ CONVOCADOS / NO LOTE nas suas listas certas
  const mapaProximasVagas: ProximoSlotPreview[] = [];
  let chamadosAmpla = 0;
  let chamadosCota = 0;
  let chamadosPcd = 0;
  let desistentesOuAusentesAmpla = 0;
  let desistentesOuAusentesCota = 0;
  let desistentesOuAusentesPcd = 0;

  let slotProximaVaga: ProximoSlotPreview | null = null;
  let vagasOcupadasContadas = 0;
  const maxIteracoes = Math.max(12, totalAtivosGeral + 12);

  for (let v = 1; v <= maxIteracoes; v++) {
    // Interrompe após montar pelo menos 12 slots E ao menos 9 slots após a última vaga ocupada/próxima
    const ancoraFim = Math.max(
      totalAtivosGeral + 1,
      slotProximaVaga ? slotProximaVaga.vagaNumero : totalAtivosGeral + 1
    );
    if (v > Math.max(12, ancoraFim + 9) && vagasOcupadasContadas >= totalAtivosGeral) {
      break;
    }

    const listaRegra = determinarListaParaVaga(v, regra);

    // 1. Tenta preencher com candidato já convocado (ou no lote) da PRÓPRIA lista prevista pela regra
    const tentativaPropria = consumirHistoricoDaLista(listaRegra);
    if (tentativaPropria.ausentes.length > 0) {
      if (listaRegra === 'pcd') desistentesOuAusentesPcd += tentativaPropria.ausentes.length;
      else if (listaRegra === 'cota_racial') {
        desistentesOuAusentesCota += tentativaPropria.ausentes.length;
      } else {
        desistentesOuAusentesAmpla += tentativaPropria.ausentes.length;
      }
    }

    if (tentativaPropria.ativo) {
      const { candidato, origem, itemLote } = tentativaPropria.ativo;
      if (listaRegra === 'pcd') chamadosPcd++;
      else if (listaRegra === 'cota_racial') chamadosCota++;
      else chamadosAmpla++;
      vagasOcupadasContadas++;

      mapaProximasVagas.push({
        vagaNumero: v,
        lista: listaRegra,
        listaEfetiva: listaRegra,
        atual: false,
        origem,
        candidato,
        posicaoNoConcurso: obterPosicaoNaLista(candidato, listaRegra),
        itemLote: itemLote ?? null,
        tentativasAnteriores: tentativaPropria.ausentes,
        houveReversao: false,
      });
      continue;
    }

    // 2. Se NÃO houve convocado ativo da própria lista, verifica se houve REVERSÃO real
    //    (ou seja: lista reservada sem ninguém disponível e já existem convocados ativos restantes em outra lista)
    const aindaHaAtivosRestantes = vagasOcupadasContadas < totalAtivosGeral;
    const deveReverterHistorico =
      aindaHaAtivosRestantes &&
      (listaRegra === 'ampla' || !temDisponivelNaLista(listaRegra));

    if (deveReverterHistorico) {
      const ordemFallback: ListaConvocacao[] =
        listaRegra === 'pcd'
          ? ['ampla', 'cota_racial']
          : listaRegra === 'cota_racial'
            ? ['ampla', 'pcd']
            : ['cota_racial', 'pcd'];

      let achadoFallback: {
        listaUsada: ListaConvocacao;
        candidato: Candidato;
        origem: 'ocupada_banco' | 'no_lote';
        itemLote?: ItemLoteConvocacao;
        ausentes: Candidato[];
      } | null = null;

      for (const alt of ordemFallback) {
        const resAlt = consumirHistoricoDaLista(alt);
        if (resAlt.ausentes.length > 0) {
          if (alt === 'pcd') desistentesOuAusentesPcd += resAlt.ausentes.length;
          else if (alt === 'cota_racial') desistentesOuAusentesCota += resAlt.ausentes.length;
          else desistentesOuAusentesAmpla += resAlt.ausentes.length;
        }
        if (resAlt.ativo) {
          achadoFallback = {
            listaUsada: alt,
            candidato: resAlt.ativo.candidato,
            origem: resAlt.ativo.origem,
            itemLote: resAlt.ativo.itemLote,
            ausentes: [...tentativaPropria.ausentes, ...resAlt.ausentes],
          };
          break;
        }
      }

      if (achadoFallback) {
        if (achadoFallback.listaUsada === 'pcd') chamadosPcd++;
        else if (achadoFallback.listaUsada === 'cota_racial') chamadosCota++;
        else chamadosAmpla++;
        vagasOcupadasContadas++;

        mapaProximasVagas.push({
          vagaNumero: v,
          lista: listaRegra,
          listaEfetiva: achadoFallback.listaUsada,
          atual: false,
          origem: achadoFallback.origem,
          candidato: achadoFallback.candidato,
          posicaoNoConcurso: obterPosicaoNaLista(
            achadoFallback.candidato,
            achadoFallback.listaUsada
          ),
          itemLote: achadoFallback.itemLote ?? null,
          tentativasAnteriores: achadoFallback.ausentes,
          houveReversao: achadoFallback.listaUsada !== listaRegra,
        });
        continue;
      }
    }

    // 3. Esta vaga está ABERTA (ainda não preenchida por ninguém ativo)!
    const ehPrimeiraVagaAberta = slotProximaVaga === null;
    const previsto = consumirProximoDisponivel(listaRegra);
    const ehReposicaoNesteSlot =
      listaRegra !== 'ampla' &&
      (tentativaPropria.ausentes.length > 0 || aindaHaAtivosRestantes);

    const novoSlot: ProximoSlotPreview = {
      vagaNumero: v,
      lista: listaRegra,
      listaEfetiva: previsto.listaUsada,
      atual: ehPrimeiraVagaAberta,
      origem: ehPrimeiraVagaAberta
        ? previsto.candidato
          ? 'proxima_vaga'
          : 'vaga_sem_candidato'
        : previsto.candidato
          ? 'prevista'
          : 'vaga_sem_candidato',
      candidato: previsto.candidato,
      posicaoNoConcurso: previsto.candidato
        ? obterPosicaoNaLista(previsto.candidato, previsto.listaUsada)
        : null,
      tentativasAnteriores: tentativaPropria.ausentes,
      houveReversao: Boolean(previsto.candidato && previsto.listaUsada !== listaRegra),
      ehReposicao: ehReposicaoNesteSlot,
    };

    if (ehPrimeiraVagaAberta) {
      slotProximaVaga = novoSlot;
    }
    mapaProximasVagas.push(novoSlot);
  }

  // Anexa eventuais desistentes/faltosos restantes no banco que ainda não apareceram em nenhum card
  const sobrasAusentes = historicoCandidatos.filter(
    (c) => !usadosHistorico.has(keyCand(c)) && candidatoDesistiuOuFaltou(c)
  );
  for (const s of sobrasAusentes) {
    const l = listaFixaPorId.get(keyCand(s)) ?? inferirListaOrigemCandidato(s, candidatosCargo);
    if (l === 'pcd') desistentesOuAusentesPcd++;
    else if (l === 'cota_racial') desistentesOuAusentesCota++;
    else desistentesOuAusentesAmpla++;

    const alvo =
      mapaProximasVagas.find((sl) => sl.atual && sl.lista === l) ??
      mapaProximasVagas.find((sl) => sl.atual) ??
      mapaProximasVagas[0];
    if (alvo) {
      const jaInclusos = new Set(alvo.tentativasAnteriores.map((c) => keyCand(c)));
      if (!jaInclusos.has(keyCand(s))) {
        alvo.tentativasAnteriores.push(s);
      }
    }
  }

  const chamadasEfetivasTotal = chamadosAmpla + chamadosCota + chamadosPcd;
  const proximaVagaNumero = slotProximaVaga?.vagaNumero ?? chamadasEfetivasTotal + 1;
  const listaTeorica = slotProximaVaga?.lista ?? determinarListaParaVaga(proximaVagaNumero, regra);
  const listaEfetiva = slotProximaVaga?.listaEfetiva ?? listaTeorica;
  const houveFallback = Boolean(slotProximaVaga?.houveReversao);
  const ehReposicaoReservada = Boolean(slotProximaVaga?.ehReposicao && !houveFallback);
  const pendenciaReposicaoPcd = ehReposicaoReservada && listaEfetiva === 'pcd';
  const pendenciaReposicaoCota = ehReposicaoReservada && listaEfetiva === 'cota_racial';
  const proximoRecomendado = slotProximaVaga?.candidato ?? null;

  let motivoDeterministico: string;
  if (ehReposicaoReservada) {
    motivoDeterministico =
      (slotProximaVaga?.tentativasAnteriores.length ?? 0) > 0
        ? `Detectada desistência ou não comparecimento anterior na ${proximaVagaNumero}ª vaga reservada (${LABEL_LISTA_CONVOCACAO[listaEfetiva]}). Pela regra legal, recomenda-se repor pela mesma lista reservada antes de avançar.`
        : `A ${proximaVagaNumero}ª vaga reservada (${LABEL_LISTA_CONVOCACAO[listaEfetiva]}) ainda está pendente de preenchimento na ordem de alternância. Recomenda-se convocar pela lista ${LABEL_LISTA_CONVOCACAO[listaEfetiva]}.`;
  } else if (houveFallback) {
    motivoDeterministico = `Pela regra de alternância, a ${proximaVagaNumero}ª vaga pertence à lista ${LABEL_LISTA_CONVOCACAO[listaTeorica]}, mas não há candidatos disponíveis nessa lista — vaga revertida automaticamente para ${LABEL_LISTA_CONVOCACAO[listaEfetiva]}.`;
  } else {
    motivoDeterministico = `Com ${chamadasEfetivasTotal} convocação(ões) ativa(s) já contabilizada(s) neste cargo, a ${proximaVagaNumero}ª vaga corresponde à lista ${LABEL_LISTA_CONVOCACAO[listaEfetiva]}.`;
  }

  return {
    proximaVagaNumero,
    listaTeorica,
    listaEfetiva,
    houveFallback,
    ehReposicaoReservada,
    pendenciaReposicaoCota,
    pendenciaReposicaoPcd,
    motivoDeterministico,
    regraTexto: descreverRegraAlternancia(regra),
    chamadasEfetivasTotal,
    noLoteAtualMesmoCargo: itensLoteMesmoCargo.length,
    chamadosAmpla,
    chamadosCota,
    chamadosPcd,
    desistentesOuAusentesAmpla,
    desistentesOuAusentesCota,
    desistentesOuAusentesPcd,
    disponiveisAmpla: amplaFinal,
    disponiveisCota,
    disponiveisPcd,
    proximoRecomendado,
    mapaProximasVagas,
  };
}

// =============================================================================
// 3. CONSULTA AO ENDPOINT DE IA (GEMINI) PARA PARECER DA LISTA
// =============================================================================

export async function consultarParecerIAConvocacao(params: {
  editalCodigo: string;
  cargoNome: string;
  cargoMeta?: CargoVaga;
  remanescenteProcessoSecretaria?: number;
  secretariaSolicitante?: string;
  analise: AnaliseDeterministicaCargo;
}): Promise<ParecerIAConvocacao> {
  const cfgIA = lerConfigIALocal();
  const usaOllamaLocal =
    (cfgIA.provedorAtivo === 'ollama_local' || cfgIA.provedorAtivo === 'openai_compat_local') &&
    Boolean(cfgIA.ollamaModelo.trim());

  const token = getSessionToken();
  if (!token && !usaOllamaLocal) {
    throw new Error('Sessão expirada. Faça login novamente para consultar a IA.');
  }
  const {
    editalCodigo,
    cargoNome,
    cargoMeta,
    remanescenteProcessoSecretaria,
    secretariaSolicitante,
    analise,
  } = params;

  const fmtCand = (c?: Candidato) =>
    c
      ? `${c.nome} (AC:${c.posicaoAmpla ?? '-'} / Cota:${c.posicaoCotaRacial ?? '-'} / PcD:${c.posicaoPcd ?? '-'})`
      : 'Nenhum disponível';

  if (usaOllamaLocal) {
    const promptLocal = [
      'Você é especialista jurídico-administrativo em concursos públicos da Prefeitura Municipal de Rio Claro/RJ.',
      `Edital: ${editalCodigo} | Cargo: ${cargoNome}`,
      `Regra de alternância: ${analise.regraTexto} | Próxima vaga: ${analise.proximaVagaNumero}ª`,
      `Lista calculada: ${analise.listaTeorica} | Lista efetiva disponível: ${analise.listaEfetiva}`,
      `Reposição reservada: ${analise.ehReposicaoReservada ? 'Sim' : 'Não'} | Reversão para Ampla: ${analise.houveFallback ? 'Sim' : 'Não'}`,
      `Disponíveis -> Ampla: ${analise.disponiveisAmpla.length} (${fmtCand(analise.disponiveisAmpla[0])}); Cota: ${analise.disponiveisCota.length} (${fmtCand(analise.disponiveisCota[0])}); PcD: ${analise.disponiveisPcd.length} (${fmtCand(analise.disponiveisPcd[0])}).`,
      'Responda ESTRITAMENTE um JSON válido com as chaves: "listaRecomendada" ("ampla"|"cota_racial"|"pcd"), "tituloDecisao" (até 90 chars), "parecerTecnico" (2 a 3 frases objetivas) e "alertaRisco" (string curta ou vazia).',
    ].join('\n');

    const localResp = await executarChatOllama({
      url: cfgIA.ollamaUrl,
      apiTipo: cfgIA.provedorAtivo === 'openai_compat_local' ? 'openai' : cfgIA.ollamaApiTipo,
      modelo: cfgIA.ollamaModelo,
      systemPrompt: 'Responda exclusivamente em JSON válido em português do Brasil.',
      messages: [{ role: 'user', content: promptLocal }],
      temperature: Math.min(0.25, cfgIA.ollamaTemperatura),
      numCtx: cfgIA.ollamaNumCtx,
      keepAlive: cfgIA.ollamaKeepAlive,
      usarStream: cfgIA.ollamaModoStream,
      token: lerTokenTunelOllamaLocal(),
      timeoutMs: 60_000,
    });

    if (localResp.ok && localResp.texto) {
      const limpo = localResp.texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const match = limpo.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          const parsed = JSON.parse(match[0]) as Partial<ParecerIAConvocacao>;
          return {
            listaRecomendada:
              parsed.listaRecomendada === 'cota_racial' || parsed.listaRecomendada === 'pcd'
                ? parsed.listaRecomendada
                : analise.listaEfetiva,
            tituloDecisao:
              parsed.tituloDecisao || `Chamar ${LABEL_LISTA_CONVOCACAO[analise.listaEfetiva]}`,
            parecerTecnico: parsed.parecerTecnico || analise.motivoDeterministico,
            alertaRisco: parsed.alertaRisco || '',
          };
        } catch {
          // cai para resposta textual ou fallback
        }
      }
      return {
        listaRecomendada: analise.listaEfetiva,
        tituloDecisao: `Chamar ${LABEL_LISTA_CONVOCACAO[analise.listaEfetiva]}`,
        parecerTecnico: localResp.texto.slice(0, 900),
        alertaRisco: '',
      };
    }

    if (!cfgIA.fallbackServidorSeOffline || !token) {
      throw new Error(
        localResp.erro || 'Local Ollama indisponível para gerar parecer de convocação.'
      );
    }
  }

  const providerOverride =
    cfgIA.provedorAtivo === 'gemini' || cfgIA.provedorAtivo === 'nvidia'
      ? cfgIA.provedorAtivo
      : 'auto';
  const modelOverride =
    cfgIA.provedorAtivo === 'gemini'
      ? cfgIA.modeloGemini
      : cfgIA.provedorAtivo === 'nvidia'
        ? cfgIA.modeloNvidia
        : cfgIA.modeloGemini;

  const res = await fetch('/api/convocacoes/analisar-lista', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      editalCodigo,
      cargoNome,
      regraTexto: analise.regraTexto,
      proximaVagaNumero: analise.proximaVagaNumero,
      listaCalculada: analise.listaTeorica,
      listaEfetiva: analise.listaEfetiva,
      houveFallback: analise.houveFallback,
      ehReposicaoReservada: analise.ehReposicaoReservada,
      pendenciaReposicaoCota: analise.pendenciaReposicaoCota,
      pendenciaReposicaoPcd: analise.pendenciaReposicaoPcd,
      remanescenteProcessoSecretaria: remanescenteProcessoSecretaria ?? 0,
      secretariaSolicitante: secretariaSolicitante ?? '',
      totalVagasCargo: cargoMeta?.totalVagas ?? 0,
      vagasOcupadasCargo: cargoMeta?.vagasOcupadas ?? 0,
      chamadasEfetivasTotal: analise.chamadasEfetivasTotal,
      noLoteAtualMesmoCargo: analise.noLoteAtualMesmoCargo,
      chamadosAmpla: analise.chamadosAmpla,
      chamadosCota: analise.chamadosCota,
      chamadosPcd: analise.chamadosPcd,
      desistentesOuAusentesAmpla: analise.desistentesOuAusentesAmpla,
      desistentesOuAusentesCota: analise.desistentesOuAusentesCota,
      desistentesOuAusentesPcd: analise.desistentesOuAusentesPcd,
      disponiveisAmpla: analise.disponiveisAmpla.length,
      disponiveisCota: analise.disponiveisCota.length,
      disponiveisPcd: analise.disponiveisPcd.length,
      proximoAmpla: fmtCand(analise.disponiveisAmpla[0]),
      proximoCota: fmtCand(analise.disponiveisCota[0]),
      proximoPcd: fmtCand(analise.disponiveisPcd[0]),
      providerOverride,
      modelOverride,
    }),
  });

  const data = (await res.json()) as Partial<ParecerIAConvocacao> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao consultar análise de convocação pela IA.');
  }

  return {
    listaRecomendada:
      data.listaRecomendada === 'cota_racial' || data.listaRecomendada === 'pcd'
        ? data.listaRecomendada
        : 'ampla',
    tituloDecisao: data.tituloDecisao || `Chamar ${LABEL_LISTA_CONVOCACAO[analise.listaEfetiva]}`,
    parecerTecnico: data.parecerTecnico || analise.motivoDeterministico,
    alertaRisco: data.alertaRisco || '',
  };
}

// =============================================================================
// 4. AGENDAMENTO ESCALONADO & TEXTOS OFICIAIS (WHATSAPP, E-MAIL, TELEGRAMA)
// =============================================================================

export function somarDiasISO(dataIso: string, dias: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(dataIso)
    ? new Date(`${dataIso}T12:00:00`)
    : new Date();
  base.setDate(base.getDate() + dias);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calcularHorarioEscalonado(
  horaInicial: string,
  indice: number,
  intervaloMinutos: number
): string {
  const match = horaInicial.match(/^(\d{1,2}):(\d{2})$/);
  const h0 = match ? Math.min(23, Number(match[1])) : 9;
  const m0 = match ? Math.min(59, Number(match[2])) : 0;
  const totalMin = h0 * 60 + m0 + Math.max(0, indice) * Math.max(0, intervaloMinutos);
  const h = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formata exatamente como nos documentos oficiais da PMRC:
 * "29 de outubro de 2026, às 10h20" ou "27 de outubro de 2026, às 10h"
 */
export function formatarSituacaoComparecimento(dataIso: string, horaHHMM: string): string {
  const matchData = dataIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!matchData) return `${dataIso}, às ${horaHHMM}`;
  const ano = Number(matchData[1]);
  const mes = Number(matchData[2]);
  const dia = Number(matchData[3]);

  const matchHora = horaHHMM.match(/^(\d{1,2}):(\d{2})$/);
  let horaFormatada = horaHHMM;
  if (matchHora) {
    const hh = Number(matchHora[1]);
    const mm = Number(matchHora[2]);
    horaFormatada = mm === 0 ? `${hh}h` : `${hh}h${String(mm).padStart(2, '0')}`;
  }

  return `${dia} de ${nomeMesPTBR(mes)} de ${ano}, às ${horaFormatada}`;
}

export function gerarTextoTelegramaConvocacao(
  item: ItemLoteConvocacao,
  editalParams: ParametrosEditalConvocacao
): string {
  const editalMaiusculo = item.candidato.editalCodigo.trim().toUpperCase();
  const dataHora = item.situacaoTexto.trim();
  const whats = editalParams.telefoneWhatsappRh.trim() || '(24) 99983-9988';
  return `A PREFEITURA MUNICIPAL DE RIO CLARO CONVOCA V.Sª. PARA COMPARECER JUNTO AO DEPARTAMENTO DE RECURSOS HUMANOS NO DIA ${dataHora} , EM ATENDIMENTO AO EDITAL DO ${editalMaiusculo}, ESTANDO EM CONFORMIDADE COM A DOCUMENTAÇÃO, APÓS EXAMES MÉDICOS ADMISSIONAIS, INICIO IMEDIATO DAS ATIVIDADES. O NÃO COMPARECIMENTO NO PRAZO MÁXIMO DE 10 DIAS A CONTAR DA DATA ACIMA PODERÁ IMPLICAR NA EXCLUSÃO E DESCLASSIFICAÇÃO DO CANDIDATO. TELEFONE PARA CONTATO ${whats} (WHATSAPP).`;
}

export function gerarMensagemWhatsappConvocacao(
  item: ItemLoteConvocacao,
  dataPublicacaoIso: string
): string {
  const dataExtenso = formatarDataExtensoPTBR(dataPublicacaoIso || hojeISO(), 'Rio Claro, RJ');
  return [
    'Olá!',
    '',
    'Somos a equipe do Departamento de Recursos Humanos da Prefeitura de Rio Claro-RJ, tudo bem?',
    '',
    `Estamos entrando em contato para informar que você, *${item.candidato.nome.toUpperCase()}*, foi convocado(a) para o cargo de *${item.candidato.cargoNome.toUpperCase()}*, referente ao Edital *${item.candidato.editalCodigo}*, e aguardamos seu comparecimento dia : *${item.situacaoTexto}* .`,
    '',
    'A seguir relaciono os documentos necessários, *após exames médicos:*',
    '',
    '- Cópia da Certidão de Nascimento ou Casamento;',
    '- Cópia do Título de Eleitor;',
    '- Cópia dos Comprovantes de votação nas 2 (duas) últimas eleições ou Certidão de Quitação expedida pelo TSE https://www.tse.jus.br/servicos-eleitorais/autoatendimento-eleitoral#/certidoes-eleitor;',
    '- Cópia do Certificado de Reservista ou Dispensa da Incorporação (quando do sexo masculino);',
    '- Cópia da Cédula de Identidade – RG ou RNE; 2 (duas) fotos 3x4 recente;',
    '- Cópia da Inscrição no PIS/PASEP;',
    '- Cópia do Cadastro de Pessoa Física – CPF;',
    '- Cópia do Comp. de Residência;',
    '- Cópia do Comp. de Escolaridade Requerida pelo Cargo ou diploma ou Certificado de Conclusão junto *Histórico escolar* exigido pelo cargo;',
    '- Cópia do Comp. Reg. Conselho Categoria e Cert. negativa de débitos;',
    '- Cópia do Cartão de Vacina;',
    '- Cópia da Certidão de Nascimento dos Filhos (se houver), CPF e RG dos filhos;',
    '- Caderneta de Vacina dos Filhos menores de 14 anos (se houver);',
    '- Cert. Negativa (Civil e Criminal), emitida na jurisdição do Estado em questão, da sua comarca de residência http://www4.tjrj.jus.br/Portal-Extrajudicial/certidao/judicial/',
    '- Cert. Negativa de Antecedentes. https://www.gov.br/pt-br/servicos/emitir-certidao-de-antecedentes-criminais',
    '- Declaração de Imposto de Renda (caso tenha feito);',
    '',
    '*Por gentileza, nos informe se há interesse na vaga ou não!*',
    '',
    dataExtenso,
  ].join('\n');
}

export function gerarLinkWhatsapp(telefone: string | undefined, mensagem: string): string | null {
  const digits = limparDocumento(telefone || '');
  if (digits.length < 10) return null;
  const fone = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  return `https://wa.me/${fone}?text=${encodeURIComponent(mensagem)}`;
}

export function gerarEmailConvocacao(
  item: ItemLoteConvocacao,
  editalParams: ParametrosEditalConvocacao,
  dataPublicacaoIso: string
): { assunto: string; corpo: string; mailtoUrl: string | null } {
  const assunto = `Convocação Oficial — ${item.candidato.cargoNome} — ${editalParams.tituloPublicacao} (Prefeitura de Rio Claro/RJ)`;
  const corpoLimpo = gerarMensagemWhatsappConvocacao(item, dataPublicacaoIso).replace(/\*/g, '');
  const assinatura = `\n\nAtenciosamente,\n${DADOS_INSTITUCIONAIS_PADRAO.secretariaAdministracao}\n${DADOS_INSTITUCIONAIS_PADRAO.orgaoNome}\nTelefone: ${editalParams.telefoneFixoRh} | WhatsApp: ${editalParams.telefoneWhatsappRh}`;
  const corpo = `${corpoLimpo}${assinatura}`;

  const email = (item.candidato.email || '').trim();
  const mailtoUrl =
    email && email.includes('@')
      ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`
      : null;

  return { assunto, corpo, mailtoUrl };
}

// =============================================================================
// 5. PROCESSOS DAS SECRETARIAS, EFETIVAÇÃO DO LOTE & RETORNO/REPOSIÇÃO
// =============================================================================

export async function listarSolicitacoesComItens(): Promise<SolicitacaoComItens[]> {
  const solicitacoes = await listarSolicitacoes(undefined, 150);
  const comItens = await Promise.all(
    solicitacoes.map(async (sol) => {
      if (!sol.id || sol.status === 'arquivada') {
        return { ...sol, itens: [] as ItemSolicitacao[] };
      }
      const itens = await listarItensSolicitacao(sol.id);
      return { ...sol, itens };
    })
  );
  return comItens;
}

function calcularStatusSolicitacaoAposAtendimento(itens: ItemSolicitacao[]): StatusSolicitacao {
  const totalSol = itens.reduce((acc, i) => acc + Math.max(0, i.quantidadeSolicitada), 0);
  const totalAtend = itens.reduce((acc, i) => acc + Math.max(0, i.quantidadeAtendida), 0);
  if (totalSol > 0 && totalAtend >= totalSol) return 'atendida';
  if (totalAtend > 0) return 'parcialmente_atendida';
  return 'aprovada';
}

export async function efetivarLoteConvocacaoNoSgrh(params: {
  itens: ItemLoteConvocacao[];
  editalCodigo: string;
  editalParams: ParametrosEditalConvocacao;
  dataPublicacaoIso: string;
  numeroPublicacao?: string;
  solicitacoesAtuais?: SolicitacaoComItens[];
}): Promise<{ documentoId: string; totalEfetivados: number; processosAtualizados: number }> {
  const user = getCurrentUser();
  if (!user) {
    throw new Error('Usuário não autenticado. Faça login para registrar a convocação.');
  }
  if (params.itens.length === 0) {
    throw new Error('Adicione ao menos um candidato ao lote antes de efetivar.');
  }

  const ano = Number(params.dataPublicacaoIso.slice(0, 4)) || new Date().getFullYear();
  const docId = gerarIdSeguro('docrh');
  const nowIso = new Date().toISOString();

  const linhasResumo = params.itens
    .map((it) => {
      const sigla = SIGLA_LISTA_CONVOCACAO[it.listaUsada];
      const pos =
        it.listaUsada === 'cota_racial'
          ? it.candidato.posicaoCotaRacial
          : it.listaUsada === 'pcd'
            ? it.candidato.posicaoPcd
            : it.candidato.posicaoAmpla;
      return `<li><strong>${it.candidato.nome}</strong> — ${it.candidato.cargoNome} (${sigla} ${pos ?? '-'}º) — ${it.situacaoTexto}</li>`;
    })
    .join('');

  const textoHtml = [
    `<h3>${params.editalParams.tituloPublicacao} — Publicidade de Convocação</h3>`,
    `<p>Publicação de convocação com ${params.itens.length} candidato(s), homologada pelo Decreto ${params.editalParams.decretoHomologacao}, com prazo de ${params.editalParams.prazoDiasTexto} dias (Portaria ${params.editalParams.portariaPrazo}).</p>`,
    `<ul>${linhasResumo}</ul>`,
  ].join('\n');

  const ops: GasBatchOperation[] = [];
  const primeiroSei = params.itens.find((i) => i.seiNup.trim())?.seiNup.trim();
  const primeiraSecretaria = params.itens
    .find((i) => i.secretariaDestino.trim())
    ?.secretariaDestino.trim();
  const primeiraSolicitacaoId = params.itens.find((i) => i.solicitacaoId)?.solicitacaoId;

  const docPayload: Record<string, unknown> = {
    modulo: 'concursos',
    tipoDocumento: 'Publicidade de Convocação',
    ano,
    assunto: `Publicidade de Convocação — ${params.editalParams.tituloPublicacao} (${params.itens.length} candidato${params.itens.length > 1 ? 's' : ''})`.slice(
      0,
      180
    ),
    textoHtml: textoHtml.slice(0, 39000),
    editalCodigo: params.editalCodigo.slice(0, 160),
    eventoComparecimento: params.itens[0]?.situacaoTexto.slice(0, 120),
    dataEmissao: params.dataPublicacaoIso || hojeISO(),
    status: 'emitido',
    createdBy: user.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (params.numeroPublicacao?.trim()) {
    docPayload.numero = params.numeroPublicacao.trim().slice(0, 40);
  }
  if (primeiroSei) {
    docPayload.seiNup = primeiroSei.slice(0, 60);
    docPayload.processoSolicitacao = primeiroSei.slice(0, 80);
  }
  if (primeiraSecretaria) {
    docPayload.secretaria = primeiraSecretaria.slice(0, 160);
  }
  if (primeiraSolicitacaoId) {
    docPayload.solicitacaoId = primeiraSolicitacaoId.slice(0, 128);
  }
  if (params.itens.length === 1 && params.itens[0].candidato.id) {
    docPayload.candidatoId = params.itens[0].candidato.id;
    docPayload.candidatoNome = params.itens[0].candidato.nome.slice(0, 180);
  }

  ops.push({ colecao: 'documentos_rh', id: docId, record: docPayload, merge: false });

  // Contabiliza baixas por item de processo de secretaria
  const baixasPorItem = new Map<string, { solId: string; itemId: string; qtd: number }>();

  let totalEfetivados = 0;
  const dataLog = formatarDataBR(params.dataPublicacaoIso || hojeISO());
  for (const item of params.itens) {
    if (!item.candidato.id) continue;
    const linhaHist = `[${dataLog}] Convocado [lista:${item.listaUsada}] para ${item.situacaoTexto}${
      item.secretariaDestino ? ` (${item.secretariaDestino})` : ''
    }${item.seiNup ? ` · Proc. ${item.seiNup}` : ''}`;
    const obsAtual = (item.candidato.observacoes || '').trim();
    const novaObs = (obsAtual ? `${obsAtual}\n${linhaHist}` : linhaHist).slice(0, 1980);

    const updatePayload: Record<string, unknown> = {
      convocado: true,
      status: 'convocado',
      compareceu: false,
      naoCompareceu: false,
      tipoConvocacao: item.tipoConvocacao,
      eventoComparecimento: item.situacaoTexto.slice(0, 120),
      observacoes: novaObs,
      updatedAt: nowIso,
    };
    if (item.secretariaDestino.trim()) {
      updatePayload.secretariaDestino = item.secretariaDestino.trim().slice(0, 160);
    }
    if (item.seiNup.trim()) {
      updatePayload.seiNup = item.seiNup.trim().slice(0, 60);
      updatePayload.processoSolicitacao = item.seiNup.trim().slice(0, 80);
    }
    if (params.numeroPublicacao?.trim()) {
      updatePayload.numeracaoConvocacao = `${params.numeroPublicacao.trim()}/${ano}`.slice(0, 60);
    }
    ops.push({ colecao: 'candidatos', id: item.candidato.id, record: updatePayload, merge: true });
    totalEfetivados++;

    if (item.solicitacaoId && item.itemSolicitacaoId) {
      const key = `${item.solicitacaoId}::${item.itemSolicitacaoId}`;
      const cur = baixasPorItem.get(key) ?? {
        solId: item.solicitacaoId,
        itemId: item.itemSolicitacaoId,
        qtd: 0,
      };
      cur.qtd++;
      baixasPorItem.set(key, cur);
    }
  }

  // Dá baixa automática nas vagas dos Processos de Secretarias vinculados
  const solicitacoesTocadas = new Set<string>();
  const mapaSols = new Map<string, SolicitacaoComItens>();
  for (const s of params.solicitacoesAtuais ?? []) {
    if (s.id) mapaSols.set(s.id, s);
  }

  const itensSimuladosPorSol = new Map<string, ItemSolicitacao[]>();
  for (const { solId, itemId, qtd } of baixasPorItem.values()) {
    const sol = mapaSols.get(solId);
    if (!sol) continue;
    const itensClone =
      itensSimuladosPorSol.get(solId) ?? sol.itens.map((it) => ({ ...it }));
    const alvo = itensClone.find((it) => it.id === itemId);
    if (!alvo) continue;
    const novaQtd = Math.min(5000, Math.max(0, alvo.quantidadeAtendida + qtd));
    alvo.quantidadeAtendida = novaQtd;
    itensSimuladosPorSol.set(solId, itensClone);
    solicitacoesTocadas.add(solId);

    ops.push({
      colecao: 'solicitacoes_itens',
      id: itemId,
      record: {
        solicitacaoId: solId,
        quantidadeAtendida: novaQtd,
        updatedAt: nowIso,
      },
      merge: true,
    });
  }

  for (const solId of solicitacoesTocadas) {
    const itensAtualizados = itensSimuladosPorSol.get(solId);
    if (!itensAtualizados) continue;
    const novoStatus = calcularStatusSolicitacaoAposAtendimento(itensAtualizados);
    ops.push({
      colecao: 'solicitacoes',
      id: solId,
      record: {
        status: novoStatus,
        updatedAt: nowIso,
      },
      merge: true,
    });
  }

  await gasBatchUpsert(ops);
  invalidateRepoCache('documentos_rh', 'solicitacoes', 'solicitacoes_itens');
  for (const item of params.itens) {
    if (!item.candidato.id) continue;
    const linhaHist = `[${dataLog}] Convocado [lista:${item.listaUsada}] para ${item.situacaoTexto}${
      item.secretariaDestino ? ` (${item.secretariaDestino})` : ''
    }${item.seiNup ? ` · Proc. ${item.seiNup}` : ''}`;
    const obsAtual = (item.candidato.observacoes || '').trim();
    const novaObs = (obsAtual ? `${obsAtual}\n${linhaHist}` : linhaHist).slice(0, 1980);
    patchCandidatoInCache(item.candidato.id, {
      convocado: true,
      status: 'convocado',
      compareceu: false,
      naoCompareceu: false,
      tipoConvocacao: item.tipoConvocacao,
      eventoComparecimento: item.situacaoTexto.slice(0, 120),
      observacoes: novaObs,
      ...(item.secretariaDestino.trim()
        ? { secretariaDestino: item.secretariaDestino.trim().slice(0, 160) }
        : {}),
      ...(item.seiNup.trim()
        ? {
            seiNup: item.seiNup.trim().slice(0, 60),
            processoSolicitacao: item.seiNup.trim().slice(0, 80),
          }
        : {}),
      ...(params.numeroPublicacao?.trim()
        ? { numeracaoConvocacao: `${params.numeroPublicacao.trim()}/${ano}`.slice(0, 60) }
        : {}),
    });
  }
  await registrarAuditoriaLGPD({
    acao: 'criar',
    entidade: 'documentos_rh',
    entidadeId: docId,
    resumo: `Lote de convocação efetivado (${totalEfetivados} candidato(s), ${solicitacoesTocadas.size} processo(s) atualizado(s) — ${params.editalParams.tituloPublicacao})`,
  });

  return {
    documentoId: docId,
    totalEfetivados,
    processosAtualizados: solicitacoesTocadas.size,
  };
}

export async function registrarRetornoConvocacao(params: {
  candidato: Candidato;
  novoStatus: Extract<
    StatusCandidato,
    'compareceu' | 'nao_compareceu' | 'desistente' | 'documentacao_pendente' | 'apto_posse'
  >;
  observacaoAdicional?: string;
  devolverVagaSolicitacao?: {
    solicitacao: SolicitacaoComItens;
    item: ItemSolicitacao;
  };
}): Promise<void> {
  if (!params.candidato.id) {
    throw new Error('Candidato sem identificador válido.');
  }

  const compareceu =
    params.novoStatus === 'compareceu' ||
    params.novoStatus === 'documentacao_pendente' ||
    params.novoStatus === 'apto_posse' ||
    (params.novoStatus === 'desistente' && Boolean(params.candidato.compareceu));
  const naoCompareceu = params.novoStatus === 'nao_compareceu';
  const documentacaoOk = params.novoStatus === 'apto_posse';

  const check = validarExclusividadePresenca({
    naoCompareceu,
    compareceu,
    documentacaoOk,
  });
  if (!check.valido) {
    throw new Error(check.erro);
  }

  const rotuloMap: Record<typeof params.novoStatus, string> = {
    compareceu: 'Compareceu',
    nao_compareceu: 'Não compareceu',
    desistente: 'Desistente',
    documentacao_pendente: 'Documentação pendente',
    apto_posse: 'Apto para posse (Documentação OK)',
  };

  const dataHoje = formatarDataBR(hojeISO());
  const sufixoDev = params.devolverVagaSolicitacao
    ? ` · 1 vaga devolvida ao proc. ${params.devolverVagaSolicitacao.solicitacao.protocolo}`
    : '';
  const extra = params.observacaoAdicional?.trim() ? ` — ${params.observacaoAdicional.trim()}` : '';
  const linha = `[${dataHoje}] Retorno: ${rotuloMap[params.novoStatus]}${sufixoDev}${extra}`;
  const obsAtual = (params.candidato.observacoes || '').trim();
  const novaObs = (obsAtual ? `${obsAtual}\n${linha}` : linha).slice(0, 1980);

  const nowIso = new Date().toISOString();
  const ops: GasBatchOperation[] = [
    {
      colecao: 'candidatos',
      id: params.candidato.id,
      record: {
        status: params.novoStatus,
        compareceu,
        naoCompareceu,
        documentacaoOk,
        observacoes: novaObs,
        updatedAt: nowIso,
      },
      merge: true,
    },
  ];

  const solDev = params.devolverVagaSolicitacao?.solicitacao;
  const itemDev = params.devolverVagaSolicitacao?.item;
  if (solDev?.id && itemDev?.id) {
    const solId = solDev.id;
    const itemId = itemDev.id;
    const novaQtd = Math.max(0, itemDev.quantidadeAtendida - 1);
    const itensAtualizados = solDev.itens.map((it) =>
      it.id === itemId ? { ...it, quantidadeAtendida: novaQtd } : it
    );
    const novoStatusSol = calcularStatusSolicitacaoAposAtendimento(itensAtualizados);

    ops.push(
      {
        colecao: 'solicitacoes_itens',
        id: itemId,
        record: {
          solicitacaoId: solId,
          quantidadeAtendida: novaQtd,
          updatedAt: nowIso,
        },
        merge: true,
      },
      {
        colecao: 'solicitacoes',
        id: solId,
        record: {
          status: novoStatusSol,
          updatedAt: nowIso,
        },
        merge: true,
      }
    );
  }

  await gasBatchUpsert(ops);
  if (solDev?.id && itemDev?.id) {
    invalidateRepoCache('solicitacoes', 'solicitacoes_itens');
  }

  patchCandidatoInCache(params.candidato.id, {
    status: params.novoStatus,
    compareceu,
    naoCompareceu,
    documentacaoOk,
    observacoes: novaObs,
  });

  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: params.candidato.id,
    resumo: `Retorno de convocação: ${params.candidato.nome} -> ${rotuloMap[params.novoStatus]}${sufixoDev}`,
  });
}

// =============================================================================
// 6. INCREMENTO 1: RADAR DO PRAZO DE 10 DIAS & DESCLASSIFICAÇÃO EM LOTE
// =============================================================================

export type SituacaoPrazo10Dias = 'no_prazo' | 'atencao_3d' | 'vencido' | 'sem_data';

export interface RadarPrazoCandidato {
  candidato: Candidato;
  dataEventoIso: string | null;
  horaEvento: string | null;
  dataLimiteIso: string | null;
  diasDecorridos: number | null;
  diasRestantes: number | null;
  diasVencidos: number;
  situacao: SituacaoPrazo10Dias;
}

function diferencaDiasISO(dataA: string, dataB: string): number {
  const a = new Date(`${dataA}T12:00:00`);
  const b = new Date(`${dataB}T12:00:00`);
  return Math.round((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));
}

export function calcularPrazo10DiasCandidato(
  candidato: Candidato,
  prazoDias = 10,
  referenciaIso = hojeISO()
): RadarPrazoCandidato {
  const parsed = extrairDataHoraDeEventoTexto(candidato.eventoComparecimento);
  if (!parsed) {
    return {
      candidato,
      dataEventoIso: null,
      horaEvento: null,
      dataLimiteIso: null,
      diasDecorridos: null,
      diasRestantes: null,
      diasVencidos: 0,
      situacao: 'sem_data',
    };
  }
  const prazo = Math.max(1, prazoDias || 10);
  const dataLimiteIso = somarDiasISO(parsed.dataIso, prazo);
  const diasDecorridos = diferencaDiasISO(referenciaIso, parsed.dataIso);
  const diasRestantes = diferencaDiasISO(dataLimiteIso, referenciaIso);
  const diasVencidos = diasRestantes < 0 ? Math.abs(diasRestantes) : 0;

  let situacao: SituacaoPrazo10Dias = 'no_prazo';
  if (diasRestantes < 0) situacao = 'vencido';
  else if (diasRestantes <= 3) situacao = 'atencao_3d';

  return {
    candidato,
    dataEventoIso: parsed.dataIso,
    horaEvento: parsed.horaHHMM,
    dataLimiteIso,
    diasDecorridos,
    diasRestantes,
    diasVencidos,
    situacao,
  };
}

export async function efetivarDesclassificacaoEmLote(params: {
  itens: Array<{
    candidato: Candidato;
    radar: RadarPrazoCandidato;
    vinculoProcesso?: { solicitacao: SolicitacaoComItens; item: ItemSolicitacao };
  }>;
  editalParams: ParametrosEditalConvocacao;
  dataAtoIso?: string;
  observacao?: string;
}): Promise<{ documentoId: string; totalDesclassificados: number; vagasDevolvidas: number }> {
  const user = getCurrentUser();
  if (!user) {
    throw new Error('Usuário não autenticado. Faça login para efetivar a desclassificação.');
  }
  if (params.itens.length === 0) {
    throw new Error('Selecione ao menos um candidato com prazo vencido.');
  }

  const dataIso = params.dataAtoIso || hojeISO();
  const dataLog = formatarDataBR(dataIso);
  const ano = Number(dataIso.slice(0, 4)) || new Date().getFullYear();
  const docId = gerarIdSeguro('docrh');
  const nowIso = new Date().toISOString();

  const linhasHtml = params.itens
    .map(({ candidato, radar }) => {
      const lista = SIGLA_LISTA_CONVOCACAO[inferirListaOrigemCandidato(candidato)];
      return `<li><strong>${candidato.nome.toUpperCase()}</strong> — ${candidato.cargoNome} (${lista}) — Convocado para ${candidato.eventoComparecimento || 'data não informada'} (prazo encerrado em ${radar.dataLimiteIso ? formatarDataBR(radar.dataLimiteIso) : '-'}).</li>`;
    })
    .join('');

  const textoHtml = [
    `<h3>Relatório / Edital de Desclassificação por Não Comparecimento</h3>`,
    `<p>${params.editalParams.tituloPublicacao} · Edital ${params.editalParams.numeroEditalCurto} · Base legal: Portaria ${params.editalParams.portariaPrazo} e ${params.editalParams.capituloItemDesclassificacao}.</p>`,
    `<ul>${linhasHtml}</ul>`,
  ].join('\n');

  const ops: GasBatchOperation[] = [];
  const primeiro = params.itens[0].candidato;

  const docPayload: Record<string, unknown> = {
    modulo: 'concursos',
    tipoDocumento: 'Relatório de Desclassificação por Não Comparecimento',
    ano,
    assunto: `Desclassificação por Não Comparecimento (${params.itens.length} candidato(s)) — ${params.editalParams.numeroEditalCurto}`.slice(
      0,
      240
    ),
    textoHtml: textoHtml.slice(0, 39000),
    editalCodigo: primeiro.editalCodigo.slice(0, 160),
    dataEmissao: dataIso,
    status: 'emitido',
    createdBy: user.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (primeiro.seiNup) docPayload.seiNup = primeiro.seiNup.slice(0, 60);
  if (primeiro.secretariaDestino) docPayload.secretaria = primeiro.secretariaDestino.slice(0, 160);

  ops.push({ colecao: 'documentos_rh', id: docId, record: docPayload, merge: false });

  const devolucoesPorItem = new Map<
    string,
    { solicitacao: SolicitacaoComItens; item: ItemSolicitacao; qtd: number }
  >();

  let totalDesclassificados = 0;
  for (const { candidato, radar, vinculoProcesso } of params.itens) {
    if (!candidato.id) continue;
    const obsExtra = params.observacao?.trim() ? ` — ${params.observacao.trim()}` : '';
    const linha = `[${dataLog}] Desclassificado (Não Compareceu — prazo de ${params.editalParams.prazoComparecimentoDias ?? 10} dias vencido em ${
      radar.dataLimiteIso ? formatarDataBR(radar.dataLimiteIso) : dataLog
    })${vinculoProcesso ? ` · 1 vaga devolvida ao proc. ${vinculoProcesso.solicitacao.protocolo}` : ''}${obsExtra}`;
    const obsAtual = (candidato.observacoes || '').trim();
    const novaObs = (obsAtual ? `${obsAtual}\n${linha}` : linha).slice(0, 1980);

    ops.push({
      colecao: 'candidatos',
      id: candidato.id,
      record: {
        status: 'nao_compareceu',
        compareceu: false,
        naoCompareceu: true,
        documentacaoOk: false,
        observacoes: novaObs,
        updatedAt: nowIso,
      },
      merge: true,
    });
    totalDesclassificados++;

    if (vinculoProcesso?.solicitacao.id && vinculoProcesso.item.id) {
      const key = `${vinculoProcesso.solicitacao.id}::${vinculoProcesso.item.id}`;
      const cur = devolucoesPorItem.get(key) ?? {
        solicitacao: vinculoProcesso.solicitacao,
        item: vinculoProcesso.item,
        qtd: 0,
      };
      cur.qtd++;
      devolucoesPorItem.set(key, cur);
    }
  }

  const itensPorSol = new Map<string, ItemSolicitacao[]>();
  let vagasDevolvidas = 0;
  for (const { solicitacao, item, qtd } of devolucoesPorItem.values()) {
    if (!solicitacao.id || !item.id) continue;
    const solId = solicitacao.id;
    const itemId = item.id;
    const itensClone = itensPorSol.get(solId) ?? solicitacao.itens.map((it) => ({ ...it }));
    const alvo = itensClone.find((it) => it.id === itemId);
    if (!alvo) continue;
    const novaQtd = Math.max(0, alvo.quantidadeAtendida - qtd);
    vagasDevolvidas += alvo.quantidadeAtendida - novaQtd;
    alvo.quantidadeAtendida = novaQtd;
    itensPorSol.set(solId, itensClone);

    ops.push({
      colecao: 'solicitacoes_itens',
      id: itemId,
      record: {
        solicitacaoId: solId,
        quantidadeAtendida: novaQtd,
        updatedAt: nowIso,
      },
      merge: true,
    });
  }

  for (const [solId, itensAtualizados] of itensPorSol.entries()) {
    ops.push({
      colecao: 'solicitacoes',
      id: solId,
      record: {
        status: calcularStatusSolicitacaoAposAtendimento(itensAtualizados),
        updatedAt: nowIso,
      },
      merge: true,
    });
  }

  await gasBatchUpsert(ops);
  invalidateRepoCache('documentos_rh', 'solicitacoes', 'solicitacoes_itens');
  for (const { candidato, radar, vinculoProcesso } of params.itens) {
    if (!candidato.id) continue;
    const obsExtra = params.observacao?.trim() ? ` — ${params.observacao.trim()}` : '';
    const linha = `[${dataLog}] Desclassificado (Não Compareceu — prazo de ${params.editalParams.prazoComparecimentoDias ?? 10} dias vencido em ${
      radar.dataLimiteIso ? formatarDataBR(radar.dataLimiteIso) : dataLog
    })${vinculoProcesso ? ` · 1 vaga devolvida ao proc. ${vinculoProcesso.solicitacao.protocolo}` : ''}${obsExtra}`;
    const obsAtual = (candidato.observacoes || '').trim();
    const novaObs = (obsAtual ? `${obsAtual}\n${linha}` : linha).slice(0, 1980);
    patchCandidatoInCache(candidato.id, {
      status: 'nao_compareceu',
      compareceu: false,
      naoCompareceu: true,
      documentacaoOk: false,
      observacoes: novaObs,
    });
  }
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: docId,
    resumo: `Desclassificação por decurso de prazo: ${totalDesclassificados} candidato(s), ${vagasDevolvidas} vaga(s) devolvida(s) aos processos`,
  });

  return { documentoId: docId, totalDesclassificados, vagasDevolvidas };
}

// =============================================================================
// 7. INCREMENTO 2: MONTAR LOTE AUTOMÁTICO EM 1 CLIQUE (POR PROCESSO / QTD)
// =============================================================================

export interface ResultadoMontagemLoteAuto {
  itensGerados: ItemLoteConvocacao[];
  resumoPorLista: { ampla: number; cota_racial: number; pcd: number };
  solicitados: number;
  faltaramCandidatos: boolean;
}

export function montarLoteAutomaticoCargo(params: {
  candidatosCargo: Candidato[];
  loteAtual: ItemLoteConvocacao[];
  quantidade: number;
  regra: RegraAlternanciaEdital;
  dataComparecimentoIso: string;
  horaInicial: string;
  intervaloMinutos: number;
  ocupadosNoDia: HorarioOcupadoSlot[];
  secretariaDestino: string;
  seiNup: string;
  tipoConvocacao: Exclude<TipoConvocacao, 'nao_convocado'>;
  solicitacaoId?: string;
  itemSolicitacaoId?: string;
}): ResultadoMontagemLoteAuto {
  const alvoQtd = Math.max(1, Math.min(100, Math.floor(params.quantidade)));
  const loteSimuladoMesmoCargo: ItemLoteConvocacao[] = [...params.loteAtual];
  const slotsOcupadosSimulados: HorarioOcupadoSlot[] = [...params.ocupadosNoDia];
  const itensGerados: ItemLoteConvocacao[] = [];
  const resumoPorLista = { ampla: 0, cota_racial: 0, pcd: 0 };

  for (let passo = 0; passo < alvoQtd; passo++) {
    const analise = analisarProximaConvocacaoCargo({
      candidatosCargo: params.candidatosCargo,
      itensLoteMesmoCargo: loteSimuladoMesmoCargo,
      regra: params.regra,
    });
    const cand = analise.proximoRecomendado;
    if (!cand || !cand.id) break;

    const horaSlot = calcularProximoHorarioLivre(
      params.horaInicial,
      params.intervaloMinutos,
      slotsOcupadosSimulados
    );
    const situacaoTexto = formatarSituacaoComparecimento(params.dataComparecimentoIso, horaSlot);

    const novoItem: ItemLoteConvocacao = {
      candidato: cand,
      listaUsada: analise.listaEfetiva,
      dataComparecimentoIso: params.dataComparecimentoIso,
      horaComparecimento: horaSlot,
      situacaoTexto,
      secretariaDestino: params.secretariaDestino || cand.secretariaDestino || '',
      seiNup: params.seiNup || cand.seiNup || '',
      tipoConvocacao: params.tipoConvocacao,
      solicitacaoId: params.solicitacaoId,
      itemSolicitacaoId: params.itemSolicitacaoId,
    };

    itensGerados.push(novoItem);
    loteSimuladoMesmoCargo.push(novoItem);
    resumoPorLista[analise.listaEfetiva]++;
    slotsOcupadosSimulados.push({
      horaHHMM: horaSlot,
      candidatoNome: cand.nome,
      cargoNome: cand.cargoNome,
      origem: 'lote',
    });
  }

  return {
    itensGerados,
    resumoPorLista,
    solicitados: alvoQtd,
    faltaramCandidatos: itensGerados.length < alvoQtd,
  };
}

// =============================================================================
// 8. INCREMENTO 3: PEDIDO DE FINAL DE FILA (RECLASSIFICAÇÃO PARA O FIM DA LISTA)
// =============================================================================

export async function registrarFinalDeFilaCandidato(params: {
  candidato: Candidato;
  todosCandidatosCargo: Candidato[];
  observacaoAdicional?: string;
  devolverVagaSolicitacao?: {
    solicitacao: SolicitacaoComItens;
    item: ItemSolicitacao;
  };
}): Promise<{ novaPosicao: number; lista: ListaConvocacao }> {
  const { candidato, todosCandidatosCargo } = params;
  if (!candidato.id) {
    throw new Error('Candidato sem identificador válido.');
  }

  const lista = inferirListaOrigemCandidato(candidato);
  let maxPos = 0;
  for (const c of todosCandidatosCargo) {
    const p =
      lista === 'cota_racial'
        ? c.posicaoCotaRacial ?? 0
        : lista === 'pcd'
          ? c.posicaoPcd ?? 0
          : c.posicaoAmpla ?? 0;
    if (p > maxPos) maxPos = p;
  }
  const novaPosicao = maxPos + 1;

  const dataHoje = formatarDataBR(hojeISO());
  const sufixoDev = params.devolverVagaSolicitacao
    ? ` · 1 vaga devolvida ao proc. ${params.devolverVagaSolicitacao.solicitacao.protocolo}`
    : '';
  const extra = params.observacaoAdicional?.trim() ? ` — ${params.observacaoAdicional.trim()}` : '';
  const linha = `[${dataHoje}] Pedido de Final de Fila (Reclassificado para ${novaPosicao}º na lista ${SIGLA_LISTA_CONVOCACAO[lista]})${sufixoDev}${extra}`;
  const obsAtual = (candidato.observacoes || '').trim();
  const novaObs = (obsAtual ? `${obsAtual}\n${linha}` : linha).slice(0, 1980);

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: 'reclassificado',
    convocado: false,
    compareceu: true,
    naoCompareceu: false,
    documentacaoOk: false,
    observacoes: novaObs,
    updatedAt: nowIso,
  };
  if (lista === 'cota_racial') patch.posicaoCotaRacial = novaPosicao;
  else if (lista === 'pcd') patch.posicaoPcd = novaPosicao;
  else patch.posicaoAmpla = novaPosicao;

  const ops: GasBatchOperation[] = [
    { colecao: 'candidatos', id: candidato.id, record: patch, merge: true },
  ];

  const solDev = params.devolverVagaSolicitacao?.solicitacao;
  const itemDev = params.devolverVagaSolicitacao?.item;
  if (solDev?.id && itemDev?.id) {
    const solId = solDev.id;
    const itemId = itemDev.id;
    const novaQtd = Math.max(0, itemDev.quantidadeAtendida - 1);
    const itensAtualizados = solDev.itens.map((it) =>
      it.id === itemId ? { ...it, quantidadeAtendida: novaQtd } : it
    );
    ops.push(
      {
        colecao: 'solicitacoes_itens',
        id: itemId,
        record: {
          solicitacaoId: solId,
          quantidadeAtendida: novaQtd,
          updatedAt: nowIso,
        },
        merge: true,
      },
      {
        colecao: 'solicitacoes',
        id: solId,
        record: {
          status: calcularStatusSolicitacaoAposAtendimento(itensAtualizados),
          updatedAt: nowIso,
        },
        merge: true,
      }
    );
  }

  await gasBatchUpsert(ops);
  patchCandidatoInCache(candidato.id, {
    status: 'reclassificado',
    convocado: false,
    compareceu: true,
    naoCompareceu: false,
    documentacaoOk: false,
    observacoes: novaObs,
    ...(lista === 'cota_racial'
      ? { posicaoCotaRacial: novaPosicao }
      : lista === 'pcd'
        ? { posicaoPcd: novaPosicao }
        : { posicaoAmpla: novaPosicao }),
  });
  if (solDev?.id && itemDev?.id) {
    invalidateRepoCache('solicitacoes', 'solicitacoes_itens');
  }
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: candidato.id,
    resumo: `Pedido de Final de Fila: ${candidato.nome} reclassificado para ${novaPosicao}º (${SIGLA_LISTA_CONVOCACAO[lista]})${sufixoDev}`,
  });
  return { novaPosicao, lista };
}

// =============================================================================
// 9. INCREMENTO 4: CONTROLE DE AR DOS CORREIOS & TRILHA PROBATÓRIA DE NOTIFICAÇÃO
// =============================================================================

export type StatusARCorreios = 'pendente' | 'postado' | 'entregue' | 'devolvido';

export interface RegistroARCorreios {
  codigoObjeto: string;
  status: StatusARCorreios;
  dataPostagemIso?: string;
  dataEventoIso?: string;
  observacao?: string;
}

export type CanalNotificacaoProva = 'whatsapp' | 'email' | 'telegrama' | 'diario_oficial';

export interface ProvaNotificacaoItem {
  canal: CanalNotificacaoProva;
  dataIso: string;
  detalhe?: string;
}

export const LABEL_STATUS_AR: Record<StatusARCorreios, string> = {
  pendente: 'AR Pendente',
  postado: 'AR Postado (em trânsito)',
  entregue: 'AR Entregue / Recebido',
  devolvido: 'AR Devolvido / Não localizado',
};

export const LABEL_CANAL_PROVA: Record<CanalNotificacaoProva, string> = {
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  telegrama: 'Telegrama ECT',
  diario_oficial: 'Diário Oficial',
};

const AR_TAG_REGEX = /\[AR:([^\]|]*)\|([^\]|]*)\|([^\]|]*)\|([^\]|]*)\|([^\]]*)\]/;
const PROVA_TAG_REGEX = /\[PROVA:(whatsapp|email|telegrama|diario_oficial)\|([^\]|]+)(?:\|([^\]]*))?\]/g;

function sanitizarCampoTag(val?: string, max = 60): string {
  return (val || '').replace(/[\[\]|\n\r]/g, ' ').trim().slice(0, max);
}

export function extrairDadosAR(observacoes?: string): RegistroARCorreios | null {
  if (!observacoes) return null;
  const m = observacoes.match(AR_TAG_REGEX);
  if (!m) return null;
  const stRaw = m[2] as StatusARCorreios;
  const status: StatusARCorreios =
    stRaw === 'postado' || stRaw === 'entregue' || stRaw === 'devolvido' ? stRaw : 'pendente';
  return {
    codigoObjeto: m[1].trim(),
    status,
    dataPostagemIso: m[3].trim() || undefined,
    dataEventoIso: m[4].trim() || undefined,
    observacao: m[5].trim() || undefined,
  };
}

export function extrairProvasNotificacao(observacoes?: string): ProvaNotificacaoItem[] {
  if (!observacoes) return [];
  const lista: ProvaNotificacaoItem[] = [];
  let match: RegExpExecArray | null;
  const rx = new RegExp(PROVA_TAG_REGEX.source, 'g');
  while ((match = rx.exec(observacoes)) !== null) {
    lista.push({
      canal: match[1] as CanalNotificacaoProva,
      dataIso: match[2].trim(),
      detalhe: match[3]?.trim() || undefined,
    });
  }
  return lista;
}

export async function salvarControleARCandidato(
  candidato: Candidato,
  dadosAR: RegistroARCorreios
): Promise<void> {
  if (!candidato.id) {
    throw new Error('Candidato sem identificador válido.');
  }
  const tag = `[AR:${sanitizarCampoTag(dadosAR.codigoObjeto, 28)}|${dadosAR.status}|${sanitizarCampoTag(
    dadosAR.dataPostagemIso,
    10
  )}|${sanitizarCampoTag(dadosAR.dataEventoIso, 10)}|${sanitizarCampoTag(dadosAR.observacao, 100)}]`;

  const obsAtual = (candidato.observacoes || '').trim();
  const semTagAntiga = obsAtual
    .split('\n')
    .filter((linha) => !AR_TAG_REGEX.test(linha))
    .join('\n')
    .trim();

  const novaObs = (semTagAntiga ? `${semTagAntiga}\n${tag}` : tag).slice(0, 1980);
  await gasUpsertRecord(
    'candidatos',
    candidato.id,
    {
      observacoes: novaObs,
      updatedAt: new Date().toISOString(),
    },
    true
  );
  patchCandidatoInCache(candidato.id, { observacoes: novaObs });
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: candidato.id,
    resumo: `Controle de AR Correios (${candidato.nome}): ${LABEL_STATUS_AR[dadosAR.status]}${
      dadosAR.codigoObjeto ? ` · Cód. ${dadosAR.codigoObjeto}` : ''
    }`,
  });
}

export async function registrarProvaNotificacaoCandidato(
  candidato: Candidato,
  canal: CanalNotificacaoProva,
  detalhe?: string
): Promise<void> {
  if (!candidato.id) {
    throw new Error('Candidato sem identificador válido.');
  }
  const agora = new Date();
  const dataHora = `${hojeISO()} ${String(agora.getHours()).padStart(2, '0')}:${String(
    agora.getMinutes()
  ).padStart(2, '0')}`;
  const detLimpo = sanitizarCampoTag(detalhe, 80);
  const tag = detLimpo
    ? `[PROVA:${canal}|${dataHora}|${detLimpo}]`
    : `[PROVA:${canal}|${dataHora}]`;
  const obsAtual = (candidato.observacoes || '').trim();
  const novaObs = (obsAtual ? `${obsAtual}\n${tag}` : tag).slice(0, 1980);

  await gasUpsertRecord(
    'candidatos',
    candidato.id,
    {
      observacoes: novaObs,
      updatedAt: new Date().toISOString(),
    },
    true
  );
  patchCandidatoInCache(candidato.id, { observacoes: novaObs });
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: candidato.id,
    resumo: `Trilha probatória (${candidato.nome}): notificação via ${LABEL_CANAL_PROVA[canal]}${
      detLimpo ? ` (${detLimpo})` : ''
    }`,
  });
}

// =============================================================================
// 10. INCREMENTO 5: VALIDADE DO EDITAL & ALERTA DE ESGOTAMENTO DE LISTA
// =============================================================================

export type SituacaoValidadeEdital =
  | 'vigente'
  | 'atencao_90d'
  | 'critico_30d'
  | 'vencido'
  | 'nao_configurado';

export interface DiagnosticoValidadeEdital {
  dataHomologacaoIso: string | null;
  prazoAnos: number;
  prorrogado: boolean;
  dataVencimentoInicialIso: string | null;
  dataVencimentoFinalIso: string | null;
  diasRestantes: number | null;
  situacao: SituacaoValidadeEdital;
  resumoTexto: string;
}

function somarAnosISO(dataIso: string, anos: number): string {
  const m = dataIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dataIso;
  const d = new Date(Number(m[1]) + anos, Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

export function calcularValidadeEdital(
  params: ParametrosEditalConvocacao,
  referenciaIso = hojeISO()
): DiagnosticoValidadeEdital {
  const hom = (params.dataHomologacaoIso || '').trim();
  const prazoAnos = Math.max(1, Math.min(4, Number(params.prazoValidadeAnos) || 2));
  const prorrogado = Boolean(params.prorrogado);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(hom)) {
    return {
      dataHomologacaoIso: null,
      prazoAnos,
      prorrogado,
      dataVencimentoInicialIso: null,
      dataVencimentoFinalIso: null,
      diasRestantes: null,
      situacao: 'nao_configurado',
      resumoTexto: 'Informe a data de homologação para acompanhar a validade do edital.',
    };
  }

  const dataVencimentoInicialIso = somarAnosISO(hom, prazoAnos);
  const dataVencimentoFinalIso = prorrogado
    ? somarAnosISO(hom, prazoAnos * 2)
    : dataVencimentoInicialIso;
  const diasRestantes = diferencaDiasISO(dataVencimentoFinalIso, referenciaIso);

  let situacao: SituacaoValidadeEdital = 'vigente';
  if (diasRestantes < 0) situacao = 'vencido';
  else if (diasRestantes <= 30) situacao = 'critico_30d';
  else if (diasRestantes <= 90) situacao = 'atencao_90d';

  const resumoTexto =
    situacao === 'vencido'
      ? `Edital vencido há ${Math.abs(diasRestantes)} dia(s) (expirou em ${formatarDataBR(dataVencimentoFinalIso)}).`
      : `Vigente até ${formatarDataBR(dataVencimentoFinalIso)} (${diasRestantes} dia(s) restantes${
          prorrogado ? ', já prorrogado' : ', prorrogável uma única vez'
        }).`;

  return {
    dataHomologacaoIso: hom,
    prazoAnos,
    prorrogado,
    dataVencimentoInicialIso,
    dataVencimentoFinalIso,
    diasRestantes,
    situacao,
    resumoTexto,
  };
}

export interface EstoqueCargoEdital {
  cargoNome: string;
  totalInscritos: number;
  convocadosOuAtivos: number;
  disponiveisTotal: number;
  disponiveisAmpla: number;
  disponiveisCota: number;
  disponiveisPcd: number;
  vagasPendentesProcessos: number;
  vagasLivresQuadro: number | null;
  nivelAlerta: 'esgotado' | 'critico_baixo' | 'saudavel';
}

export function analisarEstoqueCargosEdital(params: {
  editalCodigo: string;
  candidatos: Candidato[];
  solicitacoes: SolicitacaoComItens[];
  cargos: CargoVaga[];
}): EstoqueCargoEdital[] {
  const { editalCodigo, candidatos, solicitacoes, cargos } = params;
  const cargoMetaMap = new Map<string, CargoVaga>();
  for (const cg of cargos) {
    cargoMetaMap.set(cg.nome.trim().toLowerCase(), cg);
  }

  const pendentesPorCargo = new Map<string, number>();
  for (const sol of solicitacoes) {
    if (sol.status === 'arquivada') continue;
    for (const it of sol.itens) {
      const rem = Math.max(0, it.quantidadeSolicitada - it.quantidadeAtendida);
      if (rem > 0) {
        const k = it.cargoNome.trim().toLowerCase();
        pendentesPorCargo.set(k, (pendentesPorCargo.get(k) ?? 0) + rem);
      }
    }
  }

  const porCargo = new Map<string, Candidato[]>();
  for (const c of candidatos) {
    if (editalCodigo && c.editalCodigo !== editalCodigo) continue;
    const arr = porCargo.get(c.cargoNome) ?? [];
    arr.push(c);
    porCargo.set(c.cargoNome, arr);
  }

  const resultado: EstoqueCargoEdital[] = [];
  for (const [cargoNome, lista] of porCargo.entries()) {
    const key = cargoNome.trim().toLowerCase();
    const disponiveis = lista.filter(
      (c) => !c.convocado && (c.status === 'habilitado' || c.status === 'reclassificado')
    );
    const convocadosOuAtivos = lista.filter((c) => c.convocado || c.status !== 'habilitado').length;
    const disponiveisAmpla = disponiveis.filter((c) => (c.posicaoAmpla ?? 0) > 0).length;
    const disponiveisCota = disponiveis.filter((c) => (c.posicaoCotaRacial ?? 0) > 0).length;
    const disponiveisPcd = disponiveis.filter((c) => (c.posicaoPcd ?? 0) > 0).length;
    const vagasPendentesProcessos = pendentesPorCargo.get(key) ?? 0;

    const meta = cargoMetaMap.get(key);
    const emAndamento = lista.filter(
      (c) =>
        c.status === 'convocado' ||
        c.status === 'compareceu' ||
        c.status === 'documentacao_pendente' ||
        c.status === 'apto_posse'
    ).length;
    const vagasLivresQuadro = meta
      ? Math.max(0, meta.totalVagas - meta.vagasOcupadas - emAndamento)
      : null;

    let nivelAlerta: EstoqueCargoEdital['nivelAlerta'] = 'saudavel';
    if (disponiveis.length === 0) {
      nivelAlerta = 'esgotado';
    } else if (
      disponiveis.length <= 2 ||
      (vagasPendentesProcessos > 0 && disponiveis.length <= vagasPendentesProcessos)
    ) {
      nivelAlerta = 'critico_baixo';
    }

    resultado.push({
      cargoNome,
      totalInscritos: lista.length,
      convocadosOuAtivos,
      disponiveisTotal: disponiveis.length,
      disponiveisAmpla,
      disponiveisCota,
      disponiveisPcd,
      vagasPendentesProcessos,
      vagasLivresQuadro,
      nivelAlerta,
    });
  }

  const ordemAlerta = { esgotado: 0, critico_baixo: 1, saudavel: 2 };
  return resultado.sort(
    (a, b) =>
      ordemAlerta[a.nivelAlerta] - ordemAlerta[b.nivelAlerta] ||
      b.vagasPendentesProcessos - a.vagasPendentesProcessos ||
      a.cargoNome.localeCompare(b.cargoNome)
  );
}

// =============================================================================
// 11. DESCONVOCAÇÃO: ARQUIVA CONVOCAÇÃO NO HISTÓRICO E RETORNA A "APTO"
// =============================================================================

export interface RegistroHistoricoDesconvocacao {
  dataDesconvocacaoIso: string;
  statusAnterior: StatusCandidato;
  numeracaoConvocacao?: string;
  eventoComparecimento?: string;
  secretariaDestino?: string;
  processoSolicitacao?: string;
  vagaDevolvidaProcesso?: string;
  motivo: string;
}

const DESCONV_TAG_REGEX =
  /\[DESCONV:([^\]|]*)\|([^\]|]*)\|([^\]|]*)\|([^\]|]*)\|([^\]|]*)\|([^\]|]*)\|([^\]|]*)\|([^\]]*)\]/g;

export function extrairHistoricoDesconvocacoes(
  observacoes?: string
): RegistroHistoricoDesconvocacao[] {
  if (!observacoes) return [];
  const lista: RegistroHistoricoDesconvocacao[] = [];
  const rx = new RegExp(DESCONV_TAG_REGEX.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = rx.exec(observacoes)) !== null) {
    lista.push({
      dataDesconvocacaoIso: match[1].trim(),
      statusAnterior: (match[2].trim() || 'convocado') as StatusCandidato,
      numeracaoConvocacao: match[3].trim() || undefined,
      eventoComparecimento: match[4].trim() || undefined,
      secretariaDestino: match[5].trim() || undefined,
      processoSolicitacao: match[6].trim() || undefined,
      vagaDevolvidaProcesso: match[7].trim() || undefined,
      motivo: match[8].trim(),
    });
  }
  return lista;
}

export async function registrarDesconvocacaoCandidato(params: {
  candidato: Candidato;
  motivoObservacao: string;
  devolverVagaSolicitacao?: {
    solicitacao: SolicitacaoComItens;
    item: ItemSolicitacao;
  };
}): Promise<{
  registroArquivado: RegistroHistoricoDesconvocacao;
  vagaDevolvida: boolean;
}> {
  const { candidato } = params;
  if (!candidato.id) {
    throw new Error('Candidato sem identificador válido.');
  }
  const motivoLimpo = (params.motivoObservacao || '').trim();
  if (!motivoLimpo) {
    throw new Error('Informe as observações / motivo da desconvocação antes de confirmar.');
  }

  const dataIso = hojeISO();
  const dataBR = formatarDataBR(dataIso);
  const nowIso = new Date().toISOString();

  const solDev = params.devolverVagaSolicitacao?.solicitacao;
  const itemDev = params.devolverVagaSolicitacao?.item;
  const devolverVaga = Boolean(solDev?.id && itemDev?.id);

  const registroArquivado: RegistroHistoricoDesconvocacao = {
    dataDesconvocacaoIso: dataIso,
    statusAnterior: candidato.status,
    numeracaoConvocacao: (candidato.numeracaoConvocacao || '').trim() || undefined,
    eventoComparecimento: (candidato.eventoComparecimento || '').trim() || undefined,
    secretariaDestino: (candidato.secretariaDestino || '').trim() || undefined,
    processoSolicitacao:
      (candidato.seiNup || candidato.processoSolicitacao || '').trim() || undefined,
    vagaDevolvidaProcesso: devolverVaga ? solDev!.protocolo : undefined,
    motivo: motivoLimpo,
  };

  const tag = `[DESCONV:${sanitizarCampoTag(registroArquivado.dataDesconvocacaoIso, 10)}|${sanitizarCampoTag(
    registroArquivado.statusAnterior,
    24
  )}|${sanitizarCampoTag(registroArquivado.numeracaoConvocacao, 32)}|${sanitizarCampoTag(
    registroArquivado.eventoComparecimento,
    64
  )}|${sanitizarCampoTag(registroArquivado.secretariaDestino, 64)}|${sanitizarCampoTag(
    registroArquivado.processoSolicitacao,
    40
  )}|${sanitizarCampoTag(registroArquivado.vagaDevolvidaProcesso, 32)}|${sanitizarCampoTag(
    registroArquivado.motivo,
    220
  )}]`;

  const resumoPartes = [
    registroArquivado.numeracaoConvocacao ? `Publ. ${registroArquivado.numeracaoConvocacao}` : '',
    registroArquivado.eventoComparecimento || '',
    registroArquivado.secretariaDestino || '',
    registroArquivado.processoSolicitacao ? `Proc. ${registroArquivado.processoSolicitacao}` : '',
  ].filter(Boolean);

  const linhaLegivel = `[${dataBR}] Desconvocado (retornou a Apto p/ Convocação): ${motivoLimpo}${
    resumoPartes.length > 0 ? ` · Convocação arquivada: ${resumoPartes.join(' / ')}` : ''
  }${devolverVaga ? ` · 1 vaga devolvida ao proc. ${solDev!.protocolo}` : ''}`;

  const obsAtual = (candidato.observacoes || '').trim();
  const combinado = [obsAtual, linhaLegivel, tag].filter(Boolean).join('\n');
  const novaObs = combinado.length > 3800 ? combinado.slice(combinado.length - 3800) : combinado;

  const ops: GasBatchOperation[] = [
    {
      colecao: 'candidatos',
      id: candidato.id,
      record: {
        status: 'habilitado',
        convocado: false,
        compareceu: false,
        naoCompareceu: false,
        documentacaoOk: false,
        tipoConvocacao: 'nao_convocado',
        eventoComparecimento: '',
        numeracaoConvocacao: '',
        processoSolicitacao: '',
        secretariaDestino: '',
        seiNup: '',
        observacoes: novaObs,
        updatedAt: nowIso,
      },
      merge: true,
    },
  ];

  if (devolverVaga && solDev?.id && itemDev?.id) {
    const solId = solDev.id;
    const itemId = itemDev.id;
    const novaQtd = Math.max(0, itemDev.quantidadeAtendida - 1);
    const itensAtualizados = solDev.itens.map((it) =>
      it.id === itemId ? { ...it, quantidadeAtendida: novaQtd } : it
    );
    ops.push(
      {
        colecao: 'solicitacoes_itens',
        id: itemId,
        record: {
          solicitacaoId: solId,
          quantidadeAtendida: novaQtd,
          updatedAt: nowIso,
        },
        merge: true,
      },
      {
        colecao: 'solicitacoes',
        id: solId,
        record: {
          status: calcularStatusSolicitacaoAposAtendimento(itensAtualizados),
          updatedAt: nowIso,
        },
        merge: true,
      }
    );
  }

  await gasBatchUpsert(ops);

  patchCandidatoInCache(candidato.id, {
    status: 'habilitado',
    convocado: false,
    compareceu: false,
    naoCompareceu: false,
    documentacaoOk: false,
    tipoConvocacao: 'nao_convocado',
    eventoComparecimento: '',
    numeracaoConvocacao: '',
    processoSolicitacao: '',
    secretariaDestino: '',
    seiNup: '',
    observacoes: novaObs,
  });

  if (devolverVaga) {
    invalidateRepoCache('solicitacoes', 'solicitacoes_itens');
  }

  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: candidato.id,
    resumo: `Desconvocação registrada para ${candidato.nome} (${candidato.cargoNome}) — convocação arquivada no histórico e candidato retornado a Apto para Convocação. Motivo: ${motivoLimpo.slice(
      0,
      140
    )}${devolverVaga ? ` · 1 vaga devolvida ao proc. ${solDev!.protocolo}` : ''}`,
  });

  return { registroArquivado, vagaDevolvida: devolverVaga };
}

export async function registrarConferenciaConsultasAdmissao(params: {
  candidato: Candidato;
  receitaRegular: boolean;
  tceSemVinculoIrregular: boolean;
  observacao?: string;
}): Promise<void> {
  const { candidato, receitaRegular, tceSemVinculoIrregular, observacao } = params;
  if (!candidato.id) {
    throw new Error('Candidato sem identificador válido.');
  }
  const itens: string[] = [];
  if (receitaRegular) itens.push('Receita Federal (CPF Regular)');
  if (tceSemVinculoIrregular) itens.push('TCE-RJ (Vínculos conferidos)');
  const obsExtra = (observacao || '').trim();
  if (itens.length === 0 && !obsExtra) {
    throw new Error('Marque ao menos uma consulta conferida ou informe uma observação.');
  }

  const dataBR = formatarDataBR(hojeISO());
  const linha = `[${dataBR}] Consultas Admissionais: ${
    itens.length > 0 ? itens.join(' · ') : 'Registro manual'
  }${obsExtra ? ` — ${obsExtra}` : ''}`;

  const obsAtual = (candidato.observacoes || '').trim();
  const combinado = obsAtual ? `${obsAtual}\n${linha}` : linha;
  const novaObs = combinado.length > 3800 ? combinado.slice(combinado.length - 3800) : combinado;

  await gasUpsertRecord(
    'candidatos',
    candidato.id,
    {
      observacoes: novaObs,
      updatedAt: new Date().toISOString(),
    },
    true
  );
  patchCandidatoInCache(candidato.id, { observacoes: novaObs });
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: candidato.id,
    resumo: `Conferência de consultas admissionais (${candidato.nome}): ${itens.join(', ') || obsExtra}`,
  });
}

// =============================================================================
// 11. GESTÃO DE LOTES POR EDITAL, MESCLAGEM DO MESMO DIA & SUGESTÃO IA POR PROCESSO
// =============================================================================

const STORAGE_KEY_LOTES_EDITAL = 'sgrh_pmrc_lotes_convocacao_edital_v1';

export interface ItemLoteSalvo {
  candidatoId: string;
  candidatoNome: string;
  cargoNome: string;
  editalCodigo: string;
  listaUsada: ListaConvocacao;
  posicaoAmpla?: number;
  posicaoCotaRacial?: number;
  posicaoPcd?: number;
  dataComparecimentoIso: string;
  horaComparecimento: string;
  situacaoTexto: string;
  secretariaDestino: string;
  seiNup: string;
  tipoConvocacao: Exclude<TipoConvocacao, 'nao_convocado'>;
  solicitacaoId?: string;
  itemSolicitacaoId?: string;
}

export interface LoteConvocacaoSalvo {
  id: string;
  editalCodigo: string;
  titulo: string;
  dataComparecimentoIso: string;
  dataPublicacaoIso: string;
  horaInicial: string;
  intervaloMinutos: number;
  numeroPublicacao: string;
  secretariaPadrao: string;
  seiPadrao: string;
  tipoConvocacaoPadrao: Exclude<TipoConvocacao, 'nao_convocado'>;
  status: 'rascunho' | 'efetivado';
  origemSugestaoIa?: boolean;
  resumoIa?: string;
  mescladoDeIds?: string[];
  itens: ItemLoteSalvo[];
  criadoEm: string;
  atualizadoEm: string;
}

export function serializarItemLote(item: ItemLoteConvocacao): ItemLoteSalvo {
  return {
    candidatoId: item.candidato.id || '',
    candidatoNome: item.candidato.nome,
    cargoNome: item.candidato.cargoNome,
    editalCodigo: item.candidato.editalCodigo,
    listaUsada: item.listaUsada,
    posicaoAmpla: item.candidato.posicaoAmpla,
    posicaoCotaRacial: item.candidato.posicaoCotaRacial,
    posicaoPcd: item.candidato.posicaoPcd,
    dataComparecimentoIso: item.dataComparecimentoIso,
    horaComparecimento: item.horaComparecimento,
    situacaoTexto: item.situacaoTexto,
    secretariaDestino: item.secretariaDestino,
    seiNup: item.seiNup,
    tipoConvocacao: item.tipoConvocacao,
    solicitacaoId: item.solicitacaoId,
    itemSolicitacaoId: item.itemSolicitacaoId,
  };
}

export function reconstruirItensLote(
  loteSalvo: LoteConvocacaoSalvo,
  candidatos: Candidato[]
): ItemLoteConvocacao[] {
  const byId = new Map<string, Candidato>();
  for (const c of candidatos) {
    if (c.id) byId.set(c.id, c);
  }
  const result: ItemLoteConvocacao[] = [];
  for (const raw of loteSalvo.itens) {
    const cand = byId.get(raw.candidatoId);
    if (!cand) continue;
    result.push({
      candidato: cand,
      listaUsada: raw.listaUsada,
      dataComparecimentoIso: raw.dataComparecimentoIso || loteSalvo.dataComparecimentoIso,
      horaComparecimento: raw.horaComparecimento || loteSalvo.horaInicial,
      situacaoTexto:
        raw.situacaoTexto ||
        formatarSituacaoComparecimento(
          raw.dataComparecimentoIso || loteSalvo.dataComparecimentoIso,
          raw.horaComparecimento || loteSalvo.horaInicial
        ),
      secretariaDestino: raw.secretariaDestino || loteSalvo.secretariaPadrao,
      seiNup: raw.seiNup || loteSalvo.seiPadrao,
      tipoConvocacao: raw.tipoConvocacao || loteSalvo.tipoConvocacaoPadrao,
      solicitacaoId: raw.solicitacaoId,
      itemSolicitacaoId: raw.itemSolicitacaoId,
    });
  }
  return result;
}

export function carregarTodosLotesSalvos(): LoteConvocacaoSalvo[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_LOTES_EDITAL);
    if (!raw) return [];
    const arr = JSON.parse(raw) as LoteConvocacaoSalvo[];
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((l) => l && typeof l.id === 'string' && typeof l.editalCodigo === 'string')
      .sort((a, b) => (b.atualizadoEm || '').localeCompare(a.atualizadoEm || ''));
  } catch {
    return [];
  }
}

export function carregarLotesSalvosPorEdital(editalCodigo: string): LoteConvocacaoSalvo[] {
  if (!editalCodigo) return [];
  const alvo = editalCodigo.trim().toLowerCase();
  return carregarTodosLotesSalvos().filter((l) => l.editalCodigo.trim().toLowerCase() === alvo);
}

const STORAGE_KEY_LOTES_EXCLUIDOS = 'sgrh_pmrc_lotes_excluidos_v1';

interface LotesCloudEnvelopeV2 {
  versao: 2;
  lotes: LoteConvocacaoSalvo[];
  excluidos: Record<string, string>;
}

function lerMapaLotesExcluidos(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_LOTES_EXCLUIDOS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    // Retrocompatibilidade com formato antigo (string[])
    if (Array.isArray(parsed)) {
      const fallbackTs = new Date().toISOString();
      const map: Record<string, string> = {};
      for (const item of parsed) {
        if (typeof item === 'string' && item) map[item] = fallbackTs;
      }
      return map;
    }
    if (parsed && typeof parsed === 'object') {
      const map: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (k && typeof v === 'string') map[k] = v;
      }
      return map;
    }
    return {};
  } catch {
    return {};
  }
}

function podarMapaExcluidos(mapa: Record<string, string>): Record<string, string> {
  const entries = Object.entries(mapa)
    .filter(([k, v]) => Boolean(k) && typeof v === 'string')
    .sort((a, b) => b[1].localeCompare(a[1]))
    .slice(0, 200);
  return Object.fromEntries(entries);
}

function salvarMapaLotesExcluidos(mapa: Record<string, string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY_LOTES_EXCLUIDOS,
      JSON.stringify(podarMapaExcluidos(mapa))
    );
  } catch {
    // falha silenciosa
  }
}

function registrarIdLoteExcluido(loteId: string, remover = false) {
  if (typeof window === 'undefined' || !loteId) return;
  const mapa = lerMapaLotesExcluidos();
  if (remover) delete mapa[loteId];
  else mapa[loteId] = new Date().toISOString();
  salvarMapaLotesExcluidos(mapa);
}

let loteSyncEmAndamento: Promise<void> | null = null;
let loteSyncPendentePayload: { lotes: LoteConvocacaoSalvo[]; excluidos: Record<string, string> } | null = null;

async function executarGravacaoLotesNuvem(
  lotes: LoteConvocacaoSalvo[],
  excluidos: Record<string, string>
): Promise<void> {
  const envelope: LotesCloudEnvelopeV2 = {
    versao: 2,
    lotes: lotes.slice(0, 80),
    excluidos: podarMapaExcluidos(excluidos),
  };
  let ultimoErro: unknown = null;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      await salvarConfiguracaoRH('lotes_convocacao', {
        titulo: 'Lotes de Convocação Salvos (Editais e Rascunhos)',
        textoConteudo: JSON.stringify(envelope),
      });
      return;
    } catch (err) {
      ultimoErro = err;
      if (tentativa === 0) {
        await new Promise((r) => window.setTimeout(r, 1400));
      }
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('sgrh:lotes-sync-error', {
        detail: {
          message:
            ultimoErro instanceof Error
              ? ultimoErro.message
              : 'Não foi possível salvar os lotes na planilha agora.',
        },
      })
    );
  }
}

function persistirLotesSalvosNaNuvemAsync(lotes: LoteConvocacaoSalvo[]) {
  const excluidos = lerMapaLotesExcluidos();
  loteSyncPendentePayload = { lotes, excluidos };
  if (loteSyncEmAndamento) return;

  const drenarFila = async () => {
    while (loteSyncPendentePayload) {
      const atual = loteSyncPendentePayload;
      loteSyncPendentePayload = null;
      await executarGravacaoLotesNuvem(atual.lotes, atual.excluidos);
    }
  };

  loteSyncEmAndamento = drenarFila().finally(() => {
    loteSyncEmAndamento = null;
  });
}

export async function aguardarSincronizacaoLotesNuvem(): Promise<void> {
  if (loteSyncEmAndamento) {
    await loteSyncEmAndamento;
  }
}

if (typeof window !== 'undefined') {
  registerBeforeLogoutHook(aguardarSincronizacaoLotesNuvem);
}

function extrairLotesEExcluidosRemotos(rawRemoto: string): {
  lotes: LoteConvocacaoSalvo[];
  excluidos: Record<string, string>;
} | null {
  try {
    const parsed = JSON.parse(rawRemoto) as unknown;
    // Formato legado: array direto de lotes
    if (Array.isArray(parsed)) {
      return { lotes: parsed as LoteConvocacaoSalvo[], excluidos: {} };
    }
    // Formato v2: envelope com lotes + tombstones de exclusão sincronizados
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as LotesCloudEnvelopeV2).lotes)
    ) {
      const env = parsed as LotesCloudEnvelopeV2;
      const excluidos: Record<string, string> = {};
      if (env.excluidos && typeof env.excluidos === 'object') {
        for (const [k, v] of Object.entries(env.excluidos)) {
          if (k && typeof v === 'string') excluidos[k] = v;
        }
      }
      return { lotes: env.lotes, excluidos };
    }
    return null;
  } catch {
    return null;
  }
}

export async function sincronizarLotesSalvosDaNuvem(
  configsPreCarregadas?: Record<string, ConfiguracaoRH>
): Promise<LoteConvocacaoSalvo[]> {
  const locais = carregarTodosLotesSalvos();
  try {
    const cfgs = configsPreCarregadas ?? (await listarConfiguracoesRH());
    const rawRemoto = cfgs?.lotes_convocacao?.textoConteudo;
    if (!rawRemoto) {
      if (locais.length > 0) persistirLotesSalvosNaNuvemAsync(locais);
      return locais;
    }
    const extraido = extrairLotesEExcluidosRemotos(rawRemoto);
    if (!extraido) return locais;

    // Mescla tombstones locais e remotos preservando a exclusão mais recente
    const excluidosLocais = lerMapaLotesExcluidos();
    const excluidosUnificados: Record<string, string> = { ...extraido.excluidos };
    for (const [id, ts] of Object.entries(excluidosLocais)) {
      if (!excluidosUnificados[id] || ts > excluidosUnificados[id]) {
        excluidosUnificados[id] = ts;
      }
    }
    salvarMapaLotesExcluidos(excluidosUnificados);

    const mapa = new Map<string, LoteConvocacaoSalvo>();
    for (const r of extraido.lotes) {
      if (!r || typeof r.id !== 'string' || typeof r.editalCodigo !== 'string') continue;
      const excluidoEm = excluidosUnificados[r.id];
      if (excluidoEm && excluidoEm >= (r.atualizadoEm || '')) continue;
      mapa.set(r.id, r);
    }
    for (const l of locais) {
      const excluidoEm = excluidosUnificados[l.id];
      if (excluidoEm && excluidoEm >= (l.atualizadoEm || '')) continue;
      const prev = mapa.get(l.id);
      if (!prev || (l.atualizadoEm || '') >= (prev.atualizadoEm || '')) {
        mapa.set(l.id, l);
      }
    }

    const mesclados = Array.from(mapa.values())
      .sort((a, b) => (b.atualizadoEm || '').localeCompare(a.atualizadoEm || ''))
      .slice(0, 120);

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY_LOTES_EDITAL, JSON.stringify(mesclados));
        window.dispatchEvent(new CustomEvent('sgrh:lotes-updated'));
      } catch {
        // ignora
      }
    }
    return mesclados;
  } catch {
    return locais;
  }
}

export function salvarLoteConvocacao(lote: LoteConvocacaoSalvo): LoteConvocacaoSalvo[] {
  if (typeof window === 'undefined') return [];
  registrarIdLoteExcluido(lote.id, true);
  const todos = carregarTodosLotesSalvos();
  const atualizado: LoteConvocacaoSalvo = {
    ...lote,
    atualizadoEm: new Date().toISOString(),
    criadoEm: lote.criadoEm || new Date().toISOString(),
  };
  const next = [atualizado, ...todos.filter((t) => t.id !== atualizado.id)].slice(0, 120);
  try {
    window.localStorage.setItem(STORAGE_KEY_LOTES_EDITAL, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('sgrh:lotes-updated'));
  } catch {
    // falha silenciosa
  }
  persistirLotesSalvosNaNuvemAsync(next);
  return next;
}

export function excluirLoteSalvo(loteId: string): LoteConvocacaoSalvo[] {
  if (typeof window === 'undefined') return [];
  registrarIdLoteExcluido(loteId, false);
  const next = carregarTodosLotesSalvos().filter((t) => t.id !== loteId);
  try {
    window.localStorage.setItem(STORAGE_KEY_LOTES_EDITAL, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('sgrh:lotes-updated'));
  } catch {
    // falha silenciosa
  }
  persistirLotesSalvosNaNuvemAsync(next);
  return next;
}

export function mesclarLotesMesmoEdital(params: {
  loteAtualItens: ItemLoteConvocacao[];
  lotesAdicionar: LoteConvocacaoSalvo[];
  candidatos: Candidato[];
  dataComparecimentoIso: string;
  horaInicial: string;
  intervaloMinutos: number;
  ocupadosBancoNaData: HorarioOcupadoSlot[];
}): { itensUnificados: ItemLoteConvocacao[]; adicionados: number; idsMesclados: string[] } {
  const {
    loteAtualItens,
    lotesAdicionar,
    candidatos,
    dataComparecimentoIso,
    horaInicial,
    intervaloMinutos,
    ocupadosBancoNaData,
  } = params;

  const idsExistentes = new Set(loteAtualItens.map((i) => i.candidato.id).filter(Boolean));
  const simulados: HorarioOcupadoSlot[] = [
    ...ocupadosBancoNaData,
    ...loteAtualItens.map((i) => ({
      horaHHMM: i.horaComparecimento,
      candidatoNome: i.candidato.nome,
      cargoNome: i.candidato.cargoNome,
      origem: 'lote' as const,
    })),
  ];

  const extras: ItemLoteConvocacao[] = [];
  const idsMesclados: string[] = [];

  for (const loteOrigem of lotesAdicionar) {
    idsMesclados.push(loteOrigem.id);
    const itensReconst = reconstruirItensLote(loteOrigem, candidatos);
    for (const item of itensReconst) {
      if (!item.candidato.id || idsExistentes.has(item.candidato.id)) continue;
      idsExistentes.add(item.candidato.id);
      const horaLivre = calcularProximoHorarioLivre(horaInicial, intervaloMinutos, simulados);
      simulados.push({
        horaHHMM: horaLivre,
        candidatoNome: item.candidato.nome,
        cargoNome: item.candidato.cargoNome,
        origem: 'lote',
      });
      extras.push({
        ...item,
        dataComparecimentoIso,
        horaComparecimento: horaLivre,
        situacaoTexto: formatarSituacaoComparecimento(dataComparecimentoIso, horaLivre),
      });
    }
  }

  return {
    itensUnificados: [...loteAtualItens, ...extras],
    adicionados: extras.length,
    idsMesclados,
  };
}

export interface SugestaoLoteProcessoCargoResumo {
  cargoNome: string;
  solicitadas: number;
  sugeridos: number;
  faltantes: number;
  listasResumo: string;
}

export interface SugestaoLoteProcessoResultado {
  solicitacao: SolicitacaoComItens;
  editalCodigo: string;
  itens: ItemLoteConvocacao[];
  resumoCargos: SugestaoLoteProcessoCargoResumo[];
  parecerIa: string;
  alertaIa: string;
  usouIa: boolean;
}

export function gerarSugestaoLoteParaProcesso(params: {
  solicitacao: SolicitacaoComItens;
  candidatos: Candidato[];
  editalFallback: string;
  dataComparecimentoIso: string;
  horaInicial: string;
  intervaloMinutos: number;
  ocupadosBancoNaData: HorarioOcupadoSlot[];
}): Omit<SugestaoLoteProcessoResultado, 'parecerIa' | 'alertaIa' | 'usouIa'> {
  const {
    solicitacao,
    candidatos,
    editalFallback,
    dataComparecimentoIso,
    horaInicial,
    intervaloMinutos,
    ocupadosBancoNaData,
  } = params;

  const editalBruto = (solicitacao.editalCodigo || '').trim();
  const editaisDisponiveis = Array.from(
    new Set(candidatos.map((c) => c.editalCodigo).filter(Boolean))
  );
  let editalCodigo = editalFallback || editaisDisponiveis[0] || '';
  if (editalBruto) {
    const matchExato = editaisDisponiveis.find(
      (e) => e.trim().toLowerCase() === editalBruto.toLowerCase()
    );
    const matchParcial =
      matchExato ||
      editaisDisponiveis.find(
        (e) =>
          e.toLowerCase().includes(editalBruto.toLowerCase()) ||
          editalBruto.toLowerCase().includes(extrairNumeroEdital(e).toLowerCase())
      );
    editalCodigo = matchParcial || editalBruto;
  } else if (solicitacao.itens.length > 0) {
    // Tenta inferir o edital com mais candidatos habilitados para os cargos do processo
    const nomesCargosProc = new Set(
      solicitacao.itens.map((it) => it.cargoNome.trim().toLowerCase())
    );
    const contagemPorEdital = new Map<string, number>();
    for (const c of candidatos) {
      if (
        !c.convocado &&
        (c.status === 'habilitado' || c.status === 'reclassificado') &&
        nomesCargosProc.has(c.cargoNome.trim().toLowerCase())
      ) {
        contagemPorEdital.set(c.editalCodigo, (contagemPorEdital.get(c.editalCodigo) || 0) + 1);
      }
    }
    const melhor = Array.from(contagemPorEdital.entries()).sort((a, b) => b[1] - a[1])[0];
    if (melhor?.[0]) editalCodigo = melhor[0];
  }

  const editalParams = carregarParametrosEdital(editalCodigo);
  const ocupadosSimulados: HorarioOcupadoSlot[] = [...ocupadosBancoNaData];
  const itensGerados: ItemLoteConvocacao[] = [];
  const resumoCargos: SugestaoLoteProcessoCargoResumo[] = [];

  for (const itemSol of solicitacao.itens) {
    const remanescente = Math.max(0, itemSol.quantidadeSolicitada - itemSol.quantidadeAtendida);
    if (remanescente <= 0) continue;

    const cargoNorm = itemSol.cargoNome.trim().toLowerCase();
    const candidatosCargo = candidatos.filter(
      (c) =>
        c.editalCodigo.trim().toLowerCase() === editalCodigo.trim().toLowerCase() &&
        c.cargoNome.trim().toLowerCase() === cargoNorm
    );

    const loteAtualCargo = itensGerados.filter(
      (it) => it.candidato.cargoNome.trim().toLowerCase() === cargoNorm
    );

    const tipoConv: Exclude<TipoConvocacao, 'nao_convocado'> =
      itemSol.tipoProvimento === 'temporario' || itemSol.tipoProvimento === 'processo_seletivo'
        ? 'temporaria'
        : 'efetiva';

    const resCargo = montarLoteAutomaticoCargo({
      candidatosCargo,
      loteAtual: loteAtualCargo,
      quantidade: remanescente,
      regra: editalParams.regraAlternancia,
      dataComparecimentoIso,
      horaInicial,
      intervaloMinutos,
      ocupadosNoDia: ocupadosSimulados,
      secretariaDestino: solicitacao.secretaria || '',
      seiNup: solicitacao.seiNup || solicitacao.protocolo || '',
      tipoConvocacao: tipoConv,
      solicitacaoId: solicitacao.id,
      itemSolicitacaoId: itemSol.id,
    });

    for (const novo of resCargo.itensGerados) {
      itensGerados.push(novo);
      ocupadosSimulados.push({
        horaHHMM: novo.horaComparecimento,
        candidatoNome: novo.candidato.nome,
        cargoNome: novo.candidato.cargoNome,
        origem: 'lote',
      });
    }

    const partesLista = [
      resCargo.resumoPorLista.ampla > 0 ? `${resCargo.resumoPorLista.ampla} A.C.` : '',
      resCargo.resumoPorLista.cota_racial > 0 ? `${resCargo.resumoPorLista.cota_racial} Cota` : '',
      resCargo.resumoPorLista.pcd > 0 ? `${resCargo.resumoPorLista.pcd} PcD` : '',
    ].filter(Boolean);

    resumoCargos.push({
      cargoNome: itemSol.cargoNome,
      solicitadas: remanescente,
      sugeridos: resCargo.itensGerados.length,
      faltantes: Math.max(0, remanescente - resCargo.itensGerados.length),
      listasResumo: partesLista.join(' + ') || 'Sem candidatos disponíveis',
    });
  }

  return {
    solicitacao,
    editalCodigo,
    itens: itensGerados,
    resumoCargos,
  };
}

export async function consultarParecerIaLoteProcesso(params: {
  solicitacao: SolicitacaoComItens;
  editalCodigo: string;
  resumoCargos: SugestaoLoteProcessoCargoResumo[];
  totalSugeridos: number;
  dataComparecimentoIso: string;
}): Promise<{ parecerIa: string; alertaIa: string; usouIa: boolean }> {
  const totalSolicitado = params.resumoCargos.reduce((acc, r) => acc + r.solicitadas, 0);
  const totalFaltantes = params.resumoCargos.reduce((acc, r) => acc + r.faltantes, 0);
  const fallbackParecer =
    params.totalSugeridos > 0
      ? `Lote montado automaticamente para o processo ${params.solicitacao.protocolo} (${params.solicitacao.secretaria}) no edital ${params.editalCodigo}: ${params.totalSugeridos} candidato(s) selecionado(s) respeitando estritamente a ordem de classificação e alternância de cotas (A.C., Cota Racial e PcD), com comparecimento sugerido para ${formatarDataBR(params.dataComparecimentoIso)}.`
      : `Nenhum candidato habilitado disponível foi encontrado no edital ${params.editalCodigo} para os cargos solicitados neste processo.`;
  const fallbackAlerta =
    totalFaltantes > 0
      ? `Atenção: faltaram ${totalFaltantes} candidato(s) em relação às ${totalSolicitado} vaga(s) solicitada(s) — verifique se há cadastro reserva em outro edital ou necessidade de novo PSS.`
      : '';

  const cfgIA = lerConfigIALocal();
  const usaOllamaLocal =
    (cfgIA.provedorAtivo === 'ollama_local' || cfgIA.provedorAtivo === 'openai_compat_local') &&
    Boolean(cfgIA.ollamaModelo.trim());

  if (usaOllamaLocal) {
    try {
      const localResp = await executarChatOllama({
        url: cfgIA.ollamaUrl,
        apiTipo: cfgIA.provedorAtivo === 'openai_compat_local' ? 'openai' : cfgIA.ollamaApiTipo,
        modelo: cfgIA.ollamaModelo,
        systemPrompt:
          'Responda ESTRITAMENTE um JSON válido com as chaves "parecerIa" (2 a 3 frases) e "alertaIa" (string curta ou vazia) em português do Brasil.',
        messages: [
          {
            role: 'user',
            content: `Processo ${params.solicitacao.protocolo} (${params.solicitacao.secretaria}), Edital ${params.editalCodigo}, Data ${params.dataComparecimentoIso}, Total sugeridos: ${params.totalSugeridos}. Cargos: ${JSON.stringify(params.resumoCargos)}`,
          },
        ],
        temperature: Math.min(0.25, cfgIA.ollamaTemperatura),
        numCtx: cfgIA.ollamaNumCtx,
        keepAlive: cfgIA.ollamaKeepAlive,
        usarStream: cfgIA.ollamaModoStream,
        token: lerTokenTunelOllamaLocal(),
        timeoutMs: 45_000,
      });
      if (localResp.ok && localResp.texto) {
        const limpo = localResp.texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const match = limpo.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]) as { parecerIa?: string; alertaIa?: string };
          if (parsed.parecerIa) {
            return {
              parecerIa: parsed.parecerIa.trim(),
              alertaIa: (parsed.alertaIa || '').trim() || fallbackAlerta,
              usouIa: true,
            };
          }
        }
      }
      if (!cfgIA.fallbackServidorSeOffline) {
        return { parecerIa: fallbackParecer, alertaIa: fallbackAlerta, usouIa: false };
      }
    } catch {
      if (!cfgIA.fallbackServidorSeOffline) {
        return { parecerIa: fallbackParecer, alertaIa: fallbackAlerta, usouIa: false };
      }
    }
  }

  const token = getSessionToken();
  if (!token) {
    return { parecerIa: fallbackParecer, alertaIa: fallbackAlerta, usouIa: false };
  }

  const providerOverride =
    cfgIA.provedorAtivo === 'gemini' || cfgIA.provedorAtivo === 'nvidia'
      ? cfgIA.provedorAtivo
      : 'auto';
  const modelOverride =
    cfgIA.provedorAtivo === 'gemini'
      ? cfgIA.modeloGemini
      : cfgIA.provedorAtivo === 'nvidia'
        ? cfgIA.modeloNvidia
        : cfgIA.modeloGemini;

  try {
    const res = await fetch('/api/convocacoes/sugerir-lote', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        protocolo: params.solicitacao.protocolo,
        secretaria: params.solicitacao.secretaria,
        editalCodigo: params.editalCodigo,
        dataComparecimentoIso: params.dataComparecimentoIso,
        totalSugeridos: params.totalSugeridos,
        resumoCargos: params.resumoCargos,
        providerOverride,
        modelOverride,
      }),
    });
    if (!res.ok) {
      return { parecerIa: fallbackParecer, alertaIa: fallbackAlerta, usouIa: false };
    }
    const data = (await res.json()) as { parecerIa?: string; alertaIa?: string; usouIa?: boolean };
    return {
      parecerIa: (data.parecerIa || '').trim() || fallbackParecer,
      alertaIa: (data.alertaIa || '').trim() || fallbackAlerta,
      usouIa: Boolean(data.usouIa),
    };
  } catch {
    return { parecerIa: fallbackParecer, alertaIa: fallbackAlerta, usouIa: false };
  }
}

export interface LotePublicacaoUnificado {
  id: string;
  rawLoteId?: string;
  origem: 'lote_salvo' | 'banco_convocacoes';
  editalCodigo: string;
  dataIso: string;
  dataLabel: string;
  titulo: string;
  status: 'rascunho' | 'efetivado';
  numeroPublicacao?: string;
  secretaria?: string;
  seiNup?: string;
  candidatoIds: string[];
  candidatosResumo: Array<{
    id: string;
    nome: string;
    cargoNome: string;
    editalCodigo?: string;
    lista?: ListaConvocacao;
    posicaoTexto: string;
    horarioTexto: string;
    dataComparecimentoIso?: string;
    situacaoTexto?: string;
    secretaria?: string;
    seiNup?: string;
    telefone?: string;
    email?: string;
  }>;
}

const STATUS_CONVOCADOS_LOTE_BANCO = new Set<StatusCandidato>([
  'convocado',
  'compareceu',
  'nao_compareceu',
  'desistente',
  'documentacao_pendente',
  'apto_posse',
  'empossado',
  'eliminado',
]);

function extrairDataIsoFlexivel(valor?: unknown): string {
  if (!valor) return '';
  const txt = String(valor).trim();
  if (!txt) return '';
  const mIso = txt.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (mIso) return `${mIso[1]}-${mIso[2]}-${mIso[3]}`;
  const mBr = txt.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mBr) return `${mBr[3]}-${mBr[2].padStart(2, '0')}-${mBr[1].padStart(2, '0')}`;
  const parsed = extrairDataHoraDeEventoTexto(txt);
  return parsed?.dataIso || '';
}

export function listarLotesPublicacaoPorDia(candidatos: Candidato[]): LotePublicacaoUnificado[] {
  const resultado: LotePublicacaoUnificado[] = [];
  const candById = new Map<string, Candidato>();
  for (const c of candidatos) {
    if (c.id) candById.set(c.id, c);
  }

  // 1. Lotes salvos explícitos (por edital e dia) — preserva rascunhos mesmo antes de carregar base completa
  const salvos = carregarTodosLotesSalvos();
  for (const l of salvos) {
    const idsValidos: string[] = [];
    const resumos: LotePublicacaoUnificado['candidatosResumo'] = [];
    for (const it of l.itens) {
      const cid = it.candidatoId;
      if (!cid) continue;
      const c = candById.get(cid);
      idsValidos.push(cid);
      const pos =
        it.listaUsada === 'cota_racial'
          ? `Cota ${c?.posicaoCotaRacial ?? it.posicaoCotaRacial ?? '-'}º`
          : it.listaUsada === 'pcd'
            ? `PcD ${c?.posicaoPcd ?? it.posicaoPcd ?? '-'}º`
            : `A.C. ${c?.posicaoAmpla ?? it.posicaoAmpla ?? '-'}º`;
      resumos.push({
        id: cid,
        nome: c?.nome || it.candidatoNome || 'Candidato',
        cargoNome: c?.cargoNome || it.cargoNome || 'Cargo não informado',
        editalCodigo: c?.editalCodigo || it.editalCodigo || l.editalCodigo,
        lista: it.listaUsada,
        posicaoTexto: pos,
        horarioTexto: it.horaComparecimento || l.horaInicial || '',
        dataComparecimentoIso: it.dataComparecimentoIso || l.dataComparecimentoIso,
        situacaoTexto: it.situacaoTexto || c?.eventoComparecimento || '',
        secretaria: it.secretariaDestino || c?.secretariaDestino || l.secretariaPadrao,
        seiNup: it.seiNup || c?.seiNup || c?.processoSolicitacao || l.seiPadrao,
        telefone: c?.telefone,
        email: c?.email,
      });
    }
    if (idsValidos.length === 0) continue;
    const dataIso = extrairDataIsoFlexivel(l.dataComparecimentoIso) || l.dataComparecimentoIso || '0000-00-00';
    resultado.push({
      id: `salvo::${l.id}`,
      rawLoteId: l.id,
      origem: 'lote_salvo',
      editalCodigo: l.editalCodigo,
      dataIso,
      dataLabel: dataIso === '0000-00-00' ? 'Sem data' : formatarDataBR(dataIso),
      titulo: l.titulo || `Lote ${dataIso === '0000-00-00' ? 'Salvo' : formatarDataBR(dataIso)}`,
      status: l.status,
      numeroPublicacao: l.numeroPublicacao || undefined,
      secretaria: l.secretariaPadrao || undefined,
      seiNup: l.seiPadrao || undefined,
      candidatoIds: idsValidos,
      candidatosResumo: resumos,
    });
  }

  // 2. Agrupamento automático dos convocados já efetivados no banco por Dia + Edital
  const gruposBanco = new Map<
    string,
    {
      dataIso: string;
      editalCodigo: string;
      numeracao?: string;
      secretaria?: string;
      seiNup?: string;
      cands: Array<{ cand: Candidato; hora: string; dataIsoItem: string }>;
    }
  >();

  for (const c of candidatos) {
    if (!c.id) continue;
    const foiConvocado = Boolean(c.convocado) || STATUS_CONVOCADOS_LOTE_BANCO.has(c.status);
    if (!foiConvocado) continue;
    const parsed = extrairDataHoraDeEventoTexto(c.eventoComparecimento);
    const dataIso =
      parsed?.dataIso ||
      extrairDataIsoFlexivel(typeof c.updatedAt === 'string' ? c.updatedAt : '') ||
      extrairDataIsoFlexivel(typeof c.createdAt === 'string' ? c.createdAt : '') ||
      '0000-00-00';
    const edital = (c.editalCodigo || 'Sem edital').trim();
    const chave = `${dataIso}||${edital.toLowerCase()}`;
    const g = gruposBanco.get(chave) ?? {
      dataIso,
      editalCodigo: edital,
      numeracao: c.numeracaoConvocacao || undefined,
      secretaria: c.secretariaDestino || undefined,
      seiNup: c.seiNup || c.processoSolicitacao || undefined,
      cands: [],
    };
    if (!g.numeracao && c.numeracaoConvocacao) g.numeracao = c.numeracaoConvocacao;
    if (!g.secretaria && c.secretariaDestino) g.secretaria = c.secretariaDestino;
    if (!g.seiNup && (c.seiNup || c.processoSolicitacao)) {
      g.seiNup = c.seiNup || c.processoSolicitacao;
    }
    g.cands.push({ cand: c, hora: parsed?.horaHHMM || '', dataIsoItem: dataIso });
    gruposBanco.set(chave, g);
  }

  for (const [chave, g] of gruposBanco.entries()) {
    g.cands.sort((a, b) => a.hora.localeCompare(b.hora) || a.cand.nome.localeCompare(b.cand.nome, 'pt-BR'));
    const ids = g.cands.map((x) => x.cand.id!).filter(Boolean);
    // Evita duplicar exatamente um lote salvo que já tenha os mesmos candidatos no mesmo dia/edital
    const assinatura = ids.slice().sort().join(',');
    const jaExisteIgual = resultado.some(
      (r) =>
        r.dataIso === g.dataIso &&
        r.editalCodigo.toLowerCase() === g.editalCodigo.toLowerCase() &&
        r.candidatoIds.slice().sort().join(',') === assinatura
    );
    if (jaExisteIgual) continue;

    const dataLabel = g.dataIso === '0000-00-00' ? 'Sem data' : formatarDataBR(g.dataIso);
    resultado.push({
      id: `banco::${chave}`,
      origem: 'banco_convocacoes',
      editalCodigo: g.editalCodigo,
      dataIso: g.dataIso,
      dataLabel,
      titulo: g.numeracao
        ? `Convocação ${g.numeracao} (${dataLabel})`
        : g.dataIso === '0000-00-00'
          ? `Convocados sem data definida (${g.editalCodigo})`
          : `Convocados do dia ${dataLabel}`,
      status: 'efetivado',
      numeroPublicacao: g.numeracao,
      secretaria: g.secretaria,
      seiNup: g.seiNup,
      candidatoIds: ids,
      candidatosResumo: g.cands.map(({ cand, hora, dataIsoItem }) => {
        const lista = inferirListaOrigemCandidato(cand);
        const pos =
          lista === 'cota_racial'
            ? `Cota ${cand.posicaoCotaRacial ?? '-'}º`
            : lista === 'pcd'
              ? `PcD ${cand.posicaoPcd ?? '-'}º`
              : `A.C. ${cand.posicaoAmpla ?? '-'}º`;
        return {
          id: cand.id!,
          nome: cand.nome,
          cargoNome: cand.cargoNome,
          editalCodigo: cand.editalCodigo,
          lista,
          posicaoTexto: pos,
          horarioTexto: hora,
          dataComparecimentoIso: dataIsoItem !== '0000-00-00' ? dataIsoItem : undefined,
          situacaoTexto: cand.eventoComparecimento || '',
          secretaria: cand.secretariaDestino,
          seiNup: cand.seiNup || cand.processoSolicitacao,
          telefone: cand.telefone,
          email: cand.email,
        };
      }),
    });
  }

  return resultado.sort(
    (a, b) =>
      (b.dataIso || '').localeCompare(a.dataIso || '') ||
      b.titulo.localeCompare(a.titulo, 'pt-BR', { numeric: true })
  );
}



