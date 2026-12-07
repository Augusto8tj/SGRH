import { doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  Candidato,
  CargoVaga,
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
  listarItensSolicitacao,
  listarSolicitacoes,
  registrarAuditoriaLGPD,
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
  portariaPrazo: string;
  prazoDiasTexto: string;
  capituloItemDesclassificacao: string;
  prefeitoNome: string;
  prefeitoCargo: string;
  prefeitoMatricula: string;
  telefoneFixoRh: string;
  telefoneWhatsappRh: string;
  cepPrefeitura: string;
  enderecoPrefeituraCurto: string;
  regraAlternancia: RegraAlternanciaEdital;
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

export interface ProximoSlotPreview {
  vagaNumero: number;
  lista: ListaConvocacao;
  atual: boolean;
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
  return {
    tituloPublicacao: ehPss
      ? `Processo Seletivo Simplificado ${numCurto}`
      : `Concurso Público ${numCurto}`,
    numeroEditalCurto: numCurto,
    decretoHomologacao: 'Nº 3968/2023',
    portariaPrazo: 'Nº 661/2023',
    prazoDiasTexto: '10 (dez)',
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

export function inferirListaOrigemCandidato(c: Candidato): ListaConvocacao {
  const obs = (c.observacoes || '').toLowerCase();
  if (obs.includes('[lista:pcd]')) return 'pcd';
  if (obs.includes('[lista:cota_racial]')) return 'cota_racial';
  if (obs.includes('[lista:ampla]')) return 'ampla';

  const temPcd = typeof c.posicaoPcd === 'number' && c.posicaoPcd > 0;
  const temCota = typeof c.posicaoCotaRacial === 'number' && c.posicaoCotaRacial > 0;
  const temAmpla = typeof c.posicaoAmpla === 'number' && c.posicaoAmpla > 0;
  if (temPcd && !temAmpla) return 'pcd';
  if (temCota && !temAmpla) return 'cota_racial';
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

  let chamadosAmpla = 0;
  let chamadosCota = 0;
  let chamadosPcd = 0;
  let desistentesOuAusentesAmpla = 0;
  let desistentesOuAusentesCota = 0;
  let desistentesOuAusentesPcd = 0;

  for (const c of candidatosCargo) {
    const listaOrigem = inferirListaOrigemCandidato(c);
    if (candidatoDesistiuOuFaltou(c)) {
      if (listaOrigem === 'pcd') desistentesOuAusentesPcd++;
      else if (listaOrigem === 'cota_racial') desistentesOuAusentesCota++;
      else desistentesOuAusentesAmpla++;
      continue;
    }
    if (candidatoContaComoChamadaAtiva(c)) {
      if (listaOrigem === 'pcd') chamadosPcd++;
      else if (listaOrigem === 'cota_racial') chamadosCota++;
      else chamadosAmpla++;
    }
  }

  for (const item of itensLoteMesmoCargo) {
    if (item.listaUsada === 'pcd') chamadosPcd++;
    else if (item.listaUsada === 'cota_racial') chamadosCota++;
    else chamadosAmpla++;
  }

  const chamadasEfetivasTotal = chamadosAmpla + chamadosCota + chamadosPcd;
  const proximaVagaNumero = chamadasEfetivasTotal + 1;

  // Verifica se há déficit de reposição em vaga reservada (por desistência ou não comparecimento anterior)
  let vagasCotaPrevistasAteAgora = 0;
  let vagasPcdPrevistasAteAgora = 0;
  for (let v = 1; v <= chamadasEfetivasTotal; v++) {
    const l = determinarListaParaVaga(v, regra);
    if (l === 'cota_racial') vagasCotaPrevistasAteAgora++;
    if (l === 'pcd') vagasPcdPrevistasAteAgora++;
  }

  const pendenciaReposicaoPcd =
    desistentesOuAusentesPcd > 0 &&
    chamadosPcd < vagasPcdPrevistasAteAgora &&
    disponiveisPcd.length > 0;
  const pendenciaReposicaoCota =
    desistentesOuAusentesCota > 0 &&
    chamadosCota < vagasCotaPrevistasAteAgora &&
    disponiveisCota.length > 0;

  let listaTeorica = determinarListaParaVaga(proximaVagaNumero, regra);
  let ehReposicaoReservada = false;

  if (pendenciaReposicaoPcd) {
    listaTeorica = 'pcd';
    ehReposicaoReservada = true;
  } else if (pendenciaReposicaoCota) {
    listaTeorica = 'cota_racial';
    ehReposicaoReservada = true;
  }

  let listaEfetiva: ListaConvocacao = listaTeorica;
  let houveFallback = false;

  if (listaTeorica === 'cota_racial' && disponiveisCota.length === 0) {
    listaEfetiva = amplaFinal.length > 0 ? 'ampla' : disponiveisPcd.length > 0 ? 'pcd' : 'ampla';
    houveFallback = true;
  } else if (listaTeorica === 'pcd' && disponiveisPcd.length === 0) {
    listaEfetiva =
      amplaFinal.length > 0 ? 'ampla' : disponiveisCota.length > 0 ? 'cota_racial' : 'ampla';
    houveFallback = true;
  } else if (listaTeorica === 'ampla' && amplaFinal.length === 0) {
    if (disponiveisCota.length > 0) {
      listaEfetiva = 'cota_racial';
      houveFallback = true;
    } else if (disponiveisPcd.length > 0) {
      listaEfetiva = 'pcd';
      houveFallback = true;
    }
  }

  const proximoRecomendado =
    listaEfetiva === 'cota_racial'
      ? disponiveisCota[0] ?? null
      : listaEfetiva === 'pcd'
        ? disponiveisPcd[0] ?? null
        : amplaFinal[0] ?? null;

  let motivoDeterministico: string;
  if (ehReposicaoReservada) {
    motivoDeterministico = `Detectada desistência ou não comparecimento anterior em vaga reservada (${LABEL_LISTA_CONVOCACAO[listaEfetiva]}). Pela jurisprudência aplicável, recomenda-se repor primeiro pela mesma lista reservada antes de avançar a ordem sequencial.`;
  } else if (houveFallback) {
    motivoDeterministico = `Pela regra de alternância, a ${proximaVagaNumero}ª vaga pertence à lista ${LABEL_LISTA_CONVOCACAO[listaTeorica]}, mas não há candidatos disponíveis nessa lista — vaga revertida automaticamente para ${LABEL_LISTA_CONVOCACAO[listaEfetiva]}.`;
  } else {
    motivoDeterministico = `Com ${chamadasEfetivasTotal} convocação(ões) ativa(s) já contabilizada(s) neste cargo, a ${proximaVagaNumero}ª vaga corresponde à lista ${LABEL_LISTA_CONVOCACAO[listaEfetiva]}.`;
  }

  const inicioJanela = Math.max(1, proximaVagaNumero - 2);
  const mapaProximasVagas: ProximoSlotPreview[] = [];
  for (let v = inicioJanela; v < inicioJanela + 10; v++) {
    mapaProximasVagas.push({
      vagaNumero: v,
      lista: determinarListaParaVaga(v, regra),
      atual: v === proximaVagaNumero,
    });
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
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessão expirada. Faça login novamente para consultar a IA.');
  }
  const token = await user.getIdToken();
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
      if (!sol.id) return { ...sol, itens: [] as ItemSolicitacao[] };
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
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Usuário não autenticado. Faça login para registrar a convocação.');
  }
  if (params.itens.length === 0) {
    throw new Error('Adicione ao menos um candidato ao lote antes de efetivar.');
  }

  const ano = Number(params.dataPublicacaoIso.slice(0, 4)) || new Date().getFullYear();
  const docId = gerarIdSeguro('docrh');
  const path = `documentos_rh/${docId}`;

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

  try {
    const batch = writeBatch(db);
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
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

    batch.set(doc(db, 'documentos_rh', docId), docPayload);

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
        updatedAt: serverTimestamp(),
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
      batch.update(doc(db, 'candidatos', item.candidato.id), updatePayload);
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

      batch.update(doc(db, 'solicitacoes', solId, 'itens', itemId), {
        quantidadeAtendida: novaQtd,
        updatedAt: serverTimestamp(),
      });
    }

    for (const solId of solicitacoesTocadas) {
      const itensAtualizados = itensSimuladosPorSol.get(solId);
      if (!itensAtualizados) continue;
      const novoStatus = calcularStatusSolicitacaoAposAtendimento(itensAtualizados);
      batch.update(doc(db, 'solicitacoes', solId), {
        status: novoStatus,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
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
    params.novoStatus === 'apto_posse';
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

  const path = `candidatos/${params.candidato.id}`;
  try {
    await updateDoc(doc(db, 'candidatos', params.candidato.id), {
      status: params.novoStatus,
      compareceu,
      naoCompareceu,
      documentacaoOk,
      observacoes: novaObs,
      updatedAt: serverTimestamp(),
    });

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

      const batch = writeBatch(db);
      batch.update(doc(db, 'solicitacoes', solId, 'itens', itemId), {
        quantidadeAtendida: novaQtd,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'solicitacoes', solId), {
        status: novoStatusSol,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }

    await registrarAuditoriaLGPD({
      acao: 'atualizar',
      entidade: 'candidatos',
      entidadeId: params.candidato.id,
      resumo: `Retorno de convocação: ${params.candidato.nome} -> ${rotuloMap[params.novoStatus]}${sufixoDev}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
