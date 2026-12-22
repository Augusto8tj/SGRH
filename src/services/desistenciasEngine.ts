/**
 * Motor completo de Gestão de Desistentes, Lotes Diários por Edital,
 * Memorando de Abertura de Processo e Tramitação do Decreto do Prefeito (PMRC).
 *
 * Fluxo institucional:
 *   1. Registro estruturado da desistência (na convocação OU após comparecimento/documentação),
 *      preservando compareceu=true quando o candidato já compareceu, gravando motivo nas
 *      observações e devolvendo 1 vaga ao processo/solicitação.
 *   2. Montagem do Lote de Desistentes do Dia vinculado ao Edital (sincronizado na nuvem via
 *      configuracoes_rh['lotes_desistencia'] com tombstones de exclusão e flush no logout).
 *   3. Emissão do Memorando DRH→SMA para iniciar o processo administrativo de desistência.
 *   4. Tramitação do Processo: DRH → Memorando/Processo → SMA → Gabinete do Prefeito → Decreto Publicado.
 *   5. Conclusão com Decreto do Prefeito (nº e data propagados automaticamente para todos os
 *      candidatos do lote e anotados em suas observações) + vínculo Desistente ↔ Substituto.
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  gasBatchUpsert,
  getCurrentUser,
  registerBeforeLogoutHook,
  type GasBatchOperation,
} from './gasApi.ts';
import {
  invalidateRepoCache,
  listarConfiguracoesRH,
  patchCandidatoInCache,
  registrarAuditoriaLGPD,
  salvarConfiguracaoRH,
} from './rhRepository.ts';
import {
  formatarDataBR,
  hojeISO,
  validarExclusividadePresenca,
} from './domainRules.ts';
import {
  carregarParametrosEdital,
  inferirListaOrigemCandidato,
  SIGLA_LISTA_CONVOCACAO,
  type ParametrosEditalConvocacao,
  type SolicitacaoComItens,
} from './convocacaoEngine.ts';
import {
  aplicarRodapeInstitucional,
  desenharCabecalhoInstitucional,
  desenharDataEAssinaturaAutoridade,
  desenharParagrafosJustificados,
  PMRC_COLORS,
  sanitizarNomeArquivo,
} from './pmrcPdfPrimitives.ts';
import type { PmrcBridgeDraftInput } from './docsPmrcBridge.ts';
import type {
  Candidato,
  ConfiguracaoRH,
  EtapaTramitacaoDesistencia,
  FormaDesistencia,
  ItemResumoLoteDesistencia,
  ItemSolicitacao,
  LoteDesistencia,
  MomentoDesistencia,
  StatusSolicitacao,
} from '../types/database.ts';

// =============================================================================
// CONSTANTES, RÓTULOS E SUGESTÕES RÁPIDAS
// =============================================================================

export const MOMENTO_DESISTENCIA_LABELS: Record<MomentoDesistencia, string> = {
  convocacao: 'No momento da convocação',
  apos_comparecimento: 'Após comparecimento no DRH',
  documentacao: 'Durante entrega de documentos / exames',
  prazo_vencido: 'Decurso de prazo editalício',
};

export const FORMA_DESISTENCIA_LABELS: Record<FormaDesistencia, string> = {
  balcao_termo: 'Termo assinado no balcão DRH',
  email_protocolo: 'E-mail / Protocolo oficial',
  apos_retirada_portaria: 'Após retirada de portaria / docs',
  nao_comparecimento: 'Não comparecimento no prazo',
  outro: 'Outro registro formal',
};

export const MOTIVOS_DESISTENCIA_RAPIDOS: string[] = [
  'Desistência voluntária formalizada no balcão DRH (motivos pessoais)',
  'Assumiu outro cargo/emprego público ou privado',
  'Incompatibilidade de horário / carga horária',
  'Mudança de município / residência',
  'Desistiu após comparecimento e ciência das atribuições/remuneração',
  'Não reuniu documentação ou exames admissionais no prazo',
  'Não compareceu no prazo regulamentar de 10 dias',
];

export const ETAPAS_TRAMITACAO_ORDEM: Array<{
  id: EtapaTramitacaoDesistencia;
  label: string;
  curto: string;
  descricao: string;
}> = [
  {
    id: 'montagem_drh',
    label: 'Montagem no DRH',
    curto: '1. DRH',
    descricao: 'Lote do dia reunindo os desistentes do edital.',
  },
  {
    id: 'memorando_emitido',
    label: 'Memorando / Processo aberto',
    curto: '2. Memorando',
    descricao: 'Memorando emitido iniciando o processo administrativo.',
  },
  {
    id: 'tramitando_sma',
    label: 'Secretaria de Administração',
    curto: '3. SMA',
    descricao: 'Processo encaminhado e em análise na SMA.',
  },
  {
    id: 'gabinete_prefeito',
    label: 'Gabinete do Prefeito',
    curto: '4. Gabinete',
    descricao: 'Encaminhado ao Gabinete para edição do Decreto.',
  },
  {
    id: 'decreto_publicado',
    label: 'Concluso · Decreto publicado',
    curto: '5. Decreto',
    descricao: 'Decreto do Prefeito publicado alistando os desistentes.',
  },
];

export const ETAPA_TRAMITACAO_LABELS: Record<EtapaTramitacaoDesistencia, string> = {
  montagem_drh: 'Montagem no DRH',
  memorando_emitido: 'Memorando / Processo aberto',
  tramitando_sma: 'Tramitando na SMA',
  gabinete_prefeito: 'No Gabinete do Prefeito',
  decreto_publicado: 'Concluso · Decreto Publicado',
};

// =============================================================================
// UTILITÁRIOS INTERNOS
// =============================================================================

const STORAGE_KEY_LOTES_DESIST = 'sgrh_pmrc_lotes_desistencia_v1';
const STORAGE_KEY_LOTES_DESIST_EXCLUIDOS = 'sgrh_pmrc_lotes_desistencia_excluidos_v1';

interface LotesDesistenciaCloudEnvelope {
  versao: 1;
  lotes: LoteDesistencia[];
  excluidos: Record<string, string>;
}

function calcularStatusSolicitacaoAposDevolucao(itens: ItemSolicitacao[]): StatusSolicitacao {
  const totalSol = itens.reduce((acc, i) => acc + i.quantidadeSolicitada, 0);
  const totalAtend = itens.reduce((acc, i) => acc + i.quantidadeAtendida, 0);
  if (totalAtend <= 0) return 'aberta';
  if (totalAtend >= totalSol) return 'atendida';
  return 'parcialmente_atendida';
}

export function formatarClassificacaoCandidato(c: Candidato): string {
  const lista = inferirListaOrigemCandidato(c);
  const pos =
    lista === 'cota_racial'
      ? c.posicaoCotaRacial
      : lista === 'pcd'
        ? c.posicaoPcd
        : c.posicaoAmpla;
  return `${pos ?? '-'}º (${SIGLA_LISTA_CONVOCACAO[lista]})`;
}

export function criarResumoItemLoteDesistencia(
  c: Candidato,
  overrides?: {
    dataDesistencia?: string;
    momento?: MomentoDesistencia;
    forma?: FormaDesistencia;
    motivo?: string;
  }
): ItemResumoLoteDesistencia {
  const momento: MomentoDesistencia =
    overrides?.momento ||
    c.desistenciaMomento ||
    (c.compareceu ? 'apos_comparecimento' : c.naoCompareceu ? 'prazo_vencido' : 'convocacao');
  const forma: FormaDesistencia =
    overrides?.forma ||
    c.desistenciaForma ||
    (c.naoCompareceu ? 'nao_comparecimento' : 'balcao_termo');
  const motivo =
    (overrides?.motivo || c.desistenciaMotivo || '').trim() ||
    (c.naoCompareceu
      ? 'Não compareceu no prazo regulamentar'
      : 'Desistência formalizada pelo candidato');

  return {
    candidatoId: c.id || '',
    nome: c.nome,
    cpfMascarado: c.cpfMascarado || '',
    cargoNome: c.cargoNome,
    classificacaoLabel: formatarClassificacaoCandidato(c),
    dataDesistencia: overrides?.dataDesistencia || c.desistenciaData || hojeISO(),
    momento,
    forma,
    motivo,
  };
}

export function localizarVinculoProcessoCandidato(
  cand: Candidato,
  solicitacoes: SolicitacaoComItens[]
): { solicitacao: SolicitacaoComItens; item: ItemSolicitacao } | undefined {
  const proc = (cand.processoSolicitacao || cand.seiNup || '').trim().toLowerCase();
  const cargoNorm = (cand.cargoNome || '').trim().toLowerCase();
  if (!proc) return undefined;

  for (const sol of solicitacoes) {
    const matchSol =
      sol.protocolo.trim().toLowerCase() === proc ||
      (sol.seiNup || '').trim().toLowerCase() === proc;
    if (!matchSol) continue;
    const item = sol.itens.find(
      (it) =>
        (it.cargoNome.trim().toLowerCase() === cargoNorm ||
          (cand.cargoId && it.cargoId === cand.cargoId)) &&
        it.quantidadeAtendida > 0
    );
    if (item) return { solicitacao: sol, item };
  }
  return undefined;
}

function anexarLinhaObservacoes(obsAtual: string | undefined, linha: string): string {
  const base = (obsAtual || '').trim();
  const combinada = base ? `${base}\n${linha}` : linha;
  return combinada.slice(0, 1980);
}

// =============================================================================
// PERSISTÊNCIA LOCAL + SINCRONIZAÇÃO NUVEM (configuracoes_rh['lotes_desistencia'])
// =============================================================================

function lerMapaExcluidosLocal(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_LOTES_DESIST_EXCLUIDOS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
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

function salvarMapaExcluidosLocal(mapa: Record<string, string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY_LOTES_DESIST_EXCLUIDOS,
      JSON.stringify(podarMapaExcluidos(mapa))
    );
  } catch {
    // falha silenciosa
  }
}

export function carregarLotesDesistencia(): LoteDesistencia[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_LOTES_DESIST);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as LoteDesistencia[]).sort((a, b) =>
      (b.atualizadoEm || b.dataLote || '').localeCompare(a.atualizadoEm || a.dataLote || '')
    );
  } catch {
    return [];
  }
}

function salvarLotesDesistenciaLocal(lotes: LoteDesistencia[]) {
  if (typeof window === 'undefined') return;
  try {
    const ordenados = [...lotes]
      .sort((a, b) =>
        (b.atualizadoEm || b.dataLote || '').localeCompare(a.atualizadoEm || a.dataLote || '')
      )
      .slice(0, 120);
    window.localStorage.setItem(STORAGE_KEY_LOTES_DESIST, JSON.stringify(ordenados));
  } catch {
    // falha silenciosa
  }
}

let syncDesistEmAndamento: Promise<void> | null = null;
let syncDesistPendente: {
  lotes: LoteDesistencia[];
  excluidos: Record<string, string>;
} | null = null;

async function gravarLotesDesistenciaNuvem(
  lotes: LoteDesistencia[],
  excluidos: Record<string, string>
): Promise<void> {
  const envelope: LotesDesistenciaCloudEnvelope = {
    versao: 1,
    lotes: lotes.slice(0, 120),
    excluidos: podarMapaExcluidos(excluidos),
  };
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      await salvarConfiguracaoRH('lotes_desistencia', {
        titulo: 'Lotes de Desistência por Edital e Tramitação de Decretos',
        textoConteudo: JSON.stringify(envelope),
      });
      return;
    } catch {
      if (tentativa === 0) {
        await new Promise((r) => window.setTimeout(r, 1200));
      }
    }
  }
}

function persistirLotesDesistenciaNuvemAsync(lotes: LoteDesistencia[]) {
  const excluidos = lerMapaExcluidosLocal();
  syncDesistPendente = { lotes, excluidos };
  if (syncDesistEmAndamento) return;

  const drenar = async () => {
    while (syncDesistPendente) {
      const atual = syncDesistPendente;
      syncDesistPendente = null;
      await gravarLotesDesistenciaNuvem(atual.lotes, atual.excluidos);
    }
  };

  syncDesistEmAndamento = drenar().finally(() => {
    syncDesistEmAndamento = null;
  });
}

export async function aguardarSincronizacaoLotesDesistencia(): Promise<void> {
  if (syncDesistEmAndamento) {
    await syncDesistEmAndamento;
  }
}

if (typeof window !== 'undefined') {
  registerBeforeLogoutHook(aguardarSincronizacaoLotesDesistencia);
}

export async function sincronizarLotesDesistenciaDaNuvem(
  configsPreCarregadas?: Record<string, ConfiguracaoRH>
): Promise<LoteDesistencia[]> {
  const locais = carregarLotesDesistencia();
  try {
    const cfgs = configsPreCarregadas ?? (await listarConfiguracoesRH());
    const rawRemoto = cfgs?.lotes_desistencia?.textoConteudo;
    if (!rawRemoto) {
      if (locais.length > 0) persistirLotesDesistenciaNuvemAsync(locais);
      return locais;
    }
    const parsed = JSON.parse(rawRemoto) as Partial<LotesDesistenciaCloudEnvelope>;
    const lotesRemotos = Array.isArray(parsed?.lotes) ? parsed.lotes : [];
    const excluidosRemotos =
      parsed?.excluidos && typeof parsed.excluidos === 'object' ? parsed.excluidos : {};

    const excluidosUnificados: Record<string, string> = { ...excluidosRemotos };
    const excluidosLocais = lerMapaExcluidosLocal();
    for (const [id, ts] of Object.entries(excluidosLocais)) {
      if (!excluidosUnificados[id] || ts > excluidosUnificados[id]) {
        excluidosUnificados[id] = ts;
      }
    }
    salvarMapaExcluidosLocal(excluidosUnificados);

    const mapa = new Map<string, LoteDesistencia>();
    for (const r of lotesRemotos) {
      if (!r?.id || !r.editalCodigo) continue;
      const exc = excluidosUnificados[r.id];
      if (exc && exc >= (r.atualizadoEm || '')) continue;
      mapa.set(r.id, r);
    }
    for (const l of locais) {
      if (!l?.id || !l.editalCodigo) continue;
      const exc = excluidosUnificados[l.id];
      if (exc && exc >= (l.atualizadoEm || '')) continue;
      const prev = mapa.get(l.id);
      if (!prev || (l.atualizadoEm || '') > (prev.atualizadoEm || '')) {
        mapa.set(l.id, l);
      }
    }

    const unificados = Array.from(mapa.values()).sort((a, b) =>
      (b.atualizadoEm || b.dataLote || '').localeCompare(a.atualizadoEm || a.dataLote || '')
    );
    salvarLotesDesistenciaLocal(unificados);
    return unificados;
  } catch {
    return locais;
  }
}

export function salvarLoteDesistencia(lote: LoteDesistencia): LoteDesistencia[] {
  const todos = carregarLotesDesistencia();
  const idx = todos.findIndex((l) => l.id === lote.id);
  const atualizado: LoteDesistencia = {
    ...lote,
    atualizadoEm: new Date().toISOString(),
  };
  if (idx >= 0) todos[idx] = atualizado;
  else todos.unshift(atualizado);

  // Remove tombstone se existir
  const exc = lerMapaExcluidosLocal();
  if (exc[lote.id]) {
    delete exc[lote.id];
    salvarMapaExcluidosLocal(exc);
  }

  salvarLotesDesistenciaLocal(todos);
  persistirLotesDesistenciaNuvemAsync(todos);
  return carregarLotesDesistencia();
}

// =============================================================================
// 1. REGISTRO ESTRUTURADO DA DESISTÊNCIA (NA CONVOCAÇÃO OU APÓS COMPARECIMENTO)
// =============================================================================

export interface RegistrarDesistenciaParams {
  candidato: Candidato;
  dataDesistencia?: string;
  momento: MomentoDesistencia;
  forma: FormaDesistencia;
  motivo: string;
  termoAssinado?: boolean;
  devolverVagaSolicitacao?: {
    solicitacao: SolicitacaoComItens;
    item: ItemSolicitacao;
  };
  incluirNoLoteDoDia?: boolean;
}

export interface ResultadoRegistroDesistencia {
  loteVinculado?: LoteDesistencia;
  vagaDevolvida: boolean;
}

export async function registrarDesistenciaEstruturada(
  params: RegistrarDesistenciaParams
): Promise<ResultadoRegistroDesistencia> {
  const { candidato, momento, forma } = params;
  if (!candidato.id) {
    throw new Error('Candidato sem identificador válido.');
  }
  const motivoLimpo = params.motivo.trim();
  if (!motivoLimpo) {
    throw new Error('Informe o motivo da desistência para constar nas observações e no memorando.');
  }

  const dataDesist = params.dataDesistencia || hojeISO();
  const dataBR = formatarDataBR(dataDesist);

  // Preserva compareceu=true se o candidato já compareceu ou se desistiu após comparecimento/documentação!
  const compareceuFinal =
    momento === 'apos_comparecimento' ||
    momento === 'documentacao' ||
    forma === 'apos_retirada_portaria' ||
    Boolean(candidato.compareceu);
  const naoCompareceuFinal = false; // status 'desistente' nunca conflita com compareceu
  const documentacaoOkFinal = false;

  const check = validarExclusividadePresenca({
    naoCompareceu: naoCompareceuFinal,
    compareceu: compareceuFinal,
    documentacaoOk: documentacaoOkFinal,
  });
  if (!check.valido) {
    throw new Error(check.erro);
  }

  // Opcionalmente cria ou reutiliza o Lote de Desistentes do Dia (aberto) do mesmo Edital
  let loteVinculado: LoteDesistencia | undefined;
  const user = getCurrentUser();
  const usuarioNome = user?.nome || user?.email || 'DRH';

  if (params.incluirNoLoteDoDia) {
    const lotesAtuais = carregarLotesDesistencia();
    const existente = lotesAtuais.find(
      (l) =>
        l.editalCodigo === candidato.editalCodigo &&
        l.dataLote === dataDesist &&
        l.etapaTramitacao === 'montagem_drh'
    );
    const resumoItem = criarResumoItemLoteDesistencia(
      { ...candidato, compareceu: compareceuFinal },
      {
        dataDesistencia: dataDesist,
        momento,
        forma,
        motivo: motivoLimpo,
      }
    );

    if (existente) {
      const ids = Array.from(new Set([...existente.candidatoIds, candidato.id]));
      const itens = [
        ...existente.itensResumo.filter((i) => i.candidatoId !== candidato.id),
        resumoItem,
      ];
      loteVinculado = {
        ...existente,
        candidatoIds: ids,
        itensResumo: itens,
        atualizadoEm: new Date().toISOString(),
      };
    } else {
      const edParams = carregarParametrosEdital(candidato.editalCodigo);
      const novoId = `ld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      loteVinculado = {
        id: novoId,
        editalCodigo: candidato.editalCodigo,
        dataLote: dataDesist,
        titulo: `Lote Desistentes ${dataBR} · Edital ${edParams.numeroEditalCurto}`,
        candidatoIds: [candidato.id],
        itensResumo: [resumoItem],
        etapaTramitacao: 'montagem_drh',
        historicoTramitacao: [
          {
            etapa: 'montagem_drh',
            dataIso: dataDesist,
            observacao: 'Lote diário criado automaticamente ao registrar desistência.',
            usuario: usuarioNome,
          },
        ],
        criadoEm: new Date().toISOString(),
        atualizadoEm: new Date().toISOString(),
        criadoPor: usuarioNome,
      };
    }
  }

  const sufixoDev = params.devolverVagaSolicitacao
    ? ` · 1 vaga devolvida ao proc. ${params.devolverVagaSolicitacao.solicitacao.protocolo}`
    : '';
  const sufixoLote = loteVinculado ? ` · Incluído no ${loteVinculado.titulo}` : '';
  const linhaObs = `[${dataBR}] Desistência (${MOMENTO_DESISTENCIA_LABELS[momento]} · ${FORMA_DESISTENCIA_LABELS[forma]}) — Motivo: ${motivoLimpo}${sufixoDev}${sufixoLote}`;
  const novaObs = anexarLinhaObservacoes(candidato.observacoes, linhaObs);
  const nowIso = new Date().toISOString();

  const patchCand: Partial<Candidato> = {
    status: 'desistente',
    convocado: true,
    compareceu: compareceuFinal,
    naoCompareceu: naoCompareceuFinal,
    documentacaoOk: documentacaoOkFinal,
    desistenciaData: dataDesist,
    desistenciaMomento: momento,
    desistenciaForma: forma,
    desistenciaMotivo: motivoLimpo,
    desistenciaTermoAssinado: Boolean(params.termoAssinado),
    ...(loteVinculado ? { desistenciaLoteId: loteVinculado.id } : {}),
    observacoes: novaObs,
  };

  const ops: GasBatchOperation[] = [
    {
      colecao: 'candidatos',
      id: candidato.id,
      record: {
        ...patchCand,
        updatedAt: nowIso,
      },
      merge: true,
    },
  ];

  const solDev = params.devolverVagaSolicitacao?.solicitacao;
  const itemDev = params.devolverVagaSolicitacao?.item;
  let vagaDevolvida = false;

  if (solDev?.id && itemDev?.id) {
    const novaQtd = Math.max(0, itemDev.quantidadeAtendida - 1);
    const itensAtualizados = solDev.itens.map((it) =>
      it.id === itemDev.id ? { ...it, quantidadeAtendida: novaQtd } : it
    );
    ops.push(
      {
        colecao: 'solicitacoes_itens',
        id: itemDev.id,
        record: {
          solicitacaoId: solDev.id,
          quantidadeAtendida: novaQtd,
          updatedAt: nowIso,
        },
        merge: true,
      },
      {
        colecao: 'solicitacoes',
        id: solDev.id,
        record: {
          status: calcularStatusSolicitacaoAposDevolucao(itensAtualizados),
          updatedAt: nowIso,
        },
        merge: true,
      }
    );
    vagaDevolvida = true;
  }

  await gasBatchUpsert(ops);
  if (vagaDevolvida) {
    invalidateRepoCache('solicitacoes', 'solicitacoes_itens');
  }
  patchCandidatoInCache(candidato.id, patchCand);

  if (loteVinculado) {
    salvarLoteDesistencia(loteVinculado);
  }

  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: candidato.id,
    resumo: `Desistência registrada (${MOMENTO_DESISTENCIA_LABELS[momento]}): ${candidato.nome} — Motivo: ${motivoLimpo.slice(0, 90)}${sufixoDev}`,
  });

  return { loteVinculado, vagaDevolvida };
}

// =============================================================================
// 2. MONTAGEM DE LOTE DO DIA POR EDITAL & GESTÃO DE MEMBROS
// =============================================================================

export async function criarLoteDesistenciaPorEdital(params: {
  editalCodigo: string;
  dataLote?: string;
  candidatos: Candidato[];
  memorandoNumero?: string;
  processoNumero?: string;
  observacoes?: string;
}): Promise<LoteDesistencia> {
  const validos = params.candidatos.filter(
    (c): c is Candidato & { id: string } =>
      Boolean(c.id) && c.editalCodigo === params.editalCodigo
  );
  if (validos.length === 0) {
    throw new Error('Selecione ao menos um candidato desistente/ausente do mesmo edital.');
  }

  const dataLote = params.dataLote || hojeISO();
  const dataBR = formatarDataBR(dataLote);
  const edParams = carregarParametrosEdital(params.editalCodigo);
  const user = getCurrentUser();
  const usuarioNome = user?.nome || user?.email || 'DRH';
  const nowIso = new Date().toISOString();

  const memoNum = params.memorandoNumero?.trim() || undefined;
  const procNum = params.processoNumero?.trim() || undefined;
  const etapaInicial: EtapaTramitacaoDesistencia =
    memoNum || procNum ? 'memorando_emitido' : 'montagem_drh';

  const lote: LoteDesistencia = {
    id: `ld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    editalCodigo: params.editalCodigo,
    dataLote,
    titulo: `Lote Desistentes ${dataBR} · Edital ${edParams.numeroEditalCurto}`,
    candidatoIds: validos.map((c) => c.id),
    itensResumo: validos.map((c) => criarResumoItemLoteDesistencia(c)),
    memorandoNumero: memoNum,
    memorandoData: memoNum ? dataLote : undefined,
    processoNumero: procNum,
    etapaTramitacao: etapaInicial,
    historicoTramitacao: [
      {
        etapa: etapaInicial,
        dataIso: dataLote,
        observacao: memoNum
          ? `Lote montado com ${validos.length} candidato(s) e Memorando ${memoNum}.`
          : `Lote do dia montado no DRH com ${validos.length} candidato(s).`,
        usuario: usuarioNome,
      },
    ],
    observacoes: params.observacoes?.trim() || undefined,
    criadoEm: nowIso,
    atualizadoEm: nowIso,
    criadoPor: usuarioNome,
  };

  // Vincula todos os candidatos ao lote na planilha em 1 única chamada em lote
  const ops: GasBatchOperation[] = validos.map((c) => {
    const linha = `[${dataBR}] Incluído no ${lote.titulo}${memoNum ? ` (Memo ${memoNum})` : ''}${procNum ? ` · Proc. ${procNum}` : ''}`;
    const novaObs = anexarLinhaObservacoes(c.observacoes, linha);
    return {
      colecao: 'candidatos',
      id: c.id,
      record: {
        desistenciaLoteId: lote.id,
        ...(memoNum ? { desistenciaMemorandoNumero: memoNum } : {}),
        ...(procNum ? { desistenciaProcessoNumero: procNum } : {}),
        observacoes: novaObs,
        updatedAt: nowIso,
      },
      merge: true,
    };
  });

  await gasBatchUpsert(ops);
  for (const c of validos) {
    const linha = `[${dataBR}] Incluído no ${lote.titulo}${memoNum ? ` (Memo ${memoNum})` : ''}${procNum ? ` · Proc. ${procNum}` : ''}`;
    patchCandidatoInCache(c.id, {
      desistenciaLoteId: lote.id,
      ...(memoNum ? { desistenciaMemorandoNumero: memoNum } : {}),
      ...(procNum ? { desistenciaProcessoNumero: procNum } : {}),
      observacoes: anexarLinhaObservacoes(c.observacoes, linha),
    });
  }

  salvarLoteDesistencia(lote);

  await registrarAuditoriaLGPD({
    acao: 'criar',
    entidade: 'lotes_desistencia',
    entidadeId: lote.id,
    resumo: `${lote.titulo} criado com ${validos.length} desistente(s)`,
  });

  return lote;
}

export async function adicionarCandidatoAoLoteDesistencia(
  lote: LoteDesistencia,
  candidato: Candidato
): Promise<LoteDesistencia> {
  if (!candidato.id) throw new Error('Candidato inválido.');
  if (candidato.editalCodigo !== lote.editalCodigo) {
    throw new Error('Só é permitido adicionar candidatos do mesmo edital neste lote.');
  }
  if (lote.etapaTramitacao === 'decreto_publicado') {
    throw new Error('Este lote já foi concluído por Decreto.');
  }

  const nowIso = new Date().toISOString();
  const resumo = criarResumoItemLoteDesistencia(candidato);
  const atualizado: LoteDesistencia = {
    ...lote,
    candidatoIds: Array.from(new Set([...lote.candidatoIds, candidato.id])),
    itensResumo: [
      ...lote.itensResumo.filter((i) => i.candidatoId !== candidato.id),
      resumo,
    ],
    atualizadoEm: nowIso,
  };

  const linha = `[${formatarDataBR(hojeISO())}] Incluído no ${lote.titulo}`;
  const novaObs = anexarLinhaObservacoes(candidato.observacoes, linha);
  await gasBatchUpsert([
    {
      colecao: 'candidatos',
      id: candidato.id,
      record: {
        desistenciaLoteId: lote.id,
        ...(lote.memorandoNumero ? { desistenciaMemorandoNumero: lote.memorandoNumero } : {}),
        ...(lote.processoNumero ? { desistenciaProcessoNumero: lote.processoNumero } : {}),
        observacoes: novaObs,
        updatedAt: nowIso,
      },
      merge: true,
    },
  ]);
  patchCandidatoInCache(candidato.id, {
    desistenciaLoteId: lote.id,
    ...(lote.memorandoNumero ? { desistenciaMemorandoNumero: lote.memorandoNumero } : {}),
    ...(lote.processoNumero ? { desistenciaProcessoNumero: lote.processoNumero } : {}),
    observacoes: novaObs,
  });

  salvarLoteDesistencia(atualizado);
  return atualizado;
}

export async function removerCandidatoDoLoteDesistencia(
  lote: LoteDesistencia,
  candidatoId: string
): Promise<LoteDesistencia> {
  if (lote.etapaTramitacao === 'decreto_publicado') {
    throw new Error('Não é possível remover candidatos de um lote já concluído por Decreto.');
  }
  const nowIso = new Date().toISOString();
  const atualizado: LoteDesistencia = {
    ...lote,
    candidatoIds: lote.candidatoIds.filter((id) => id !== candidatoId),
    itensResumo: lote.itensResumo.filter((i) => i.candidatoId !== candidatoId),
    atualizadoEm: nowIso,
  };

  await gasBatchUpsert([
    {
      colecao: 'candidatos',
      id: candidatoId,
      record: {
        desistenciaLoteId: '',
        updatedAt: nowIso,
      },
      merge: true,
    },
  ]);
  patchCandidatoInCache(candidatoId, { desistenciaLoteId: undefined });
  salvarLoteDesistencia(atualizado);
  return atualizado;
}

export async function excluirLoteDesistencia(
  lote: LoteDesistencia
): Promise<LoteDesistencia[]> {
  const nowIso = new Date().toISOString();
  if (lote.etapaTramitacao !== 'decreto_publicado' && lote.candidatoIds.length > 0) {
    const ops: GasBatchOperation[] = lote.candidatoIds.map((id) => ({
      colecao: 'candidatos',
      id,
      record: {
        desistenciaLoteId: '',
        updatedAt: nowIso,
      },
      merge: true,
    }));
    await gasBatchUpsert(ops);
    for (const id of lote.candidatoIds) {
      patchCandidatoInCache(id, { desistenciaLoteId: undefined });
    }
  }

  const restantes = carregarLotesDesistencia().filter((l) => l.id !== lote.id);
  const exc = lerMapaExcluidosLocal();
  exc[lote.id] = nowIso;
  salvarMapaExcluidosLocal(exc);
  salvarLotesDesistenciaLocal(restantes);
  persistirLotesDesistenciaNuvemAsync(restantes);

  await registrarAuditoriaLGPD({
    acao: 'excluir',
    entidade: 'lotes_desistencia',
    entidadeId: lote.id,
    resumo: `Lote de desistência removido: ${lote.titulo}`,
  });

  return restantes;
}

// =============================================================================
// 3. TRAMITAÇÃO DO PROCESSO (DRH → MEMORANDO → SMA → GABINETE → DECRETO)
// =============================================================================

export interface AtualizarTramitacaoLoteParams {
  lote: LoteDesistencia;
  novaEtapa: EtapaTramitacaoDesistencia;
  memorandoNumero?: string;
  processoNumero?: string;
  decretoNumero?: string;
  decretoData?: string;
  decretoDiarioOficial?: string;
  observacaoEtapa?: string;
  candidatosDoLote: Candidato[];
}

export async function atualizarTramitacaoLoteDesistencia(
  params: AtualizarTramitacaoLoteParams
): Promise<LoteDesistencia> {
  const { lote, novaEtapa, candidatosDoLote } = params;
  const memoNum = (params.memorandoNumero ?? lote.memorandoNumero ?? '').trim() || undefined;
  const procNum = (params.processoNumero ?? lote.processoNumero ?? '').trim() || undefined;
  const decNum = (params.decretoNumero ?? lote.decretoNumero ?? '').trim() || undefined;
  const decData = (params.decretoData ?? lote.decretoData ?? '').trim() || undefined;
  const decDo = (params.decretoDiarioOficial ?? lote.decretoDiarioOficial ?? '').trim() || undefined;

  if (novaEtapa === 'decreto_publicado' && !decNum) {
    throw new Error('Informe o número do Decreto do Prefeito para concluir o lote.');
  }

  const hoje = hojeISO();
  const nowIso = new Date().toISOString();
  const user = getCurrentUser();
  const usuarioNome = user?.nome || user?.email || 'DRH';

  const obsPadraoEtapa =
    params.observacaoEtapa?.trim() ||
    (novaEtapa === 'memorando_emitido'
      ? `Memorando ${memoNum || 'emitido'}${procNum ? ` · Processo ${procNum}` : ''}`
      : novaEtapa === 'tramitando_sma'
        ? `Processo encaminhado à Secretaria Municipal de Administração (SMA)${procNum ? ` — ${procNum}` : ''}`
        : novaEtapa === 'gabinete_prefeito'
          ? 'Processo encaminhado ao Gabinete do Prefeito para edição do Decreto'
          : novaEtapa === 'decreto_publicado'
            ? `Concluso com ${decNum}${decData ? ` em ${formatarDataBR(decData)}` : ''}${decDo ? ` (${decDo})` : ''}`
            : 'Retornado para ajustes no DRH');

  const atualizado: LoteDesistencia = {
    ...lote,
    etapaTramitacao: novaEtapa,
    memorandoNumero: memoNum,
    memorandoData: memoNum ? lote.memorandoData || hoje : lote.memorandoData,
    processoNumero: procNum,
    decretoNumero: decNum,
    decretoData: novaEtapa === 'decreto_publicado' ? decData || hoje : decData,
    decretoDiarioOficial: decDo,
    historicoTramitacao: [
      ...(lote.historicoTramitacao || []),
      {
        etapa: novaEtapa,
        dataIso: hoje,
        observacao: obsPadraoEtapa,
        usuario: usuarioNome,
      },
    ],
    atualizadoEm: nowIso,
  };

  // Propaga memorando, processo e Decreto para TODOS os candidatos do lote na planilha
  const alvos = candidatosDoLote.filter(
    (c): c is Candidato & { id: string } =>
      typeof c.id === 'string' && c.id.length > 0 && lote.candidatoIds.includes(c.id)
  );

  if (alvos.length > 0) {
    const ops: GasBatchOperation[] = [];
    const dataBR = formatarDataBR(atualizado.decretoData || hoje);

    for (const c of alvos) {
      const patch: Partial<Candidato> = {
        desistenciaLoteId: lote.id,
      };
      if (memoNum) patch.desistenciaMemorandoNumero = memoNum;
      if (procNum) patch.desistenciaProcessoNumero = procNum;

      if (novaEtapa === 'decreto_publicado' && decNum) {
        patch.desistenciaDecretoNumero = decNum;
        patch.desistenciaDecretoData = atualizado.decretoData || hoje;
        if (decDo) patch.desistenciaDecretoDiarioOficial = decDo;
        const linhaDecreto = `[${dataBR}] Processo de desistência concluso — ${decNum}${decDo ? ` (${decDo})` : ''}${procNum ? ` · Proc. ${procNum}` : ''}`;
        if (!(c.observacoes || '').includes(decNum)) {
          patch.observacoes = anexarLinhaObservacoes(c.observacoes, linhaDecreto);
        }
      } else if (
        novaEtapa === 'memorando_emitido' ||
        novaEtapa === 'tramitando_sma' ||
        novaEtapa === 'gabinete_prefeito'
      ) {
        const tag = `${ETAPA_TRAMITACAO_LABELS[novaEtapa]}${procNum ? ` (${procNum})` : ''}`;
        if (!(c.observacoes || '').includes(tag)) {
          patch.observacoes = anexarLinhaObservacoes(
            c.observacoes,
            `[${formatarDataBR(hoje)}] Tramitação Desistência: ${tag}`
          );
        }
      }

      ops.push({
        colecao: 'candidatos',
        id: c.id,
        record: { ...patch, updatedAt: nowIso },
        merge: true,
      });
      patchCandidatoInCache(c.id, patch);
    }

    await gasBatchUpsert(ops);
  }

  salvarLoteDesistencia(atualizado);

  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'lotes_desistencia',
    entidadeId: lote.id,
    resumo: `${lote.titulo} → ${ETAPA_TRAMITACAO_LABELS[novaEtapa]}${decNum ? ` (${decNum})` : ''}`,
  });

  return atualizado;
}

// =============================================================================
// 4. VÍNCULO RASTREÁVEL DESISTENTE ↔ SUBSTITUTO
// =============================================================================

export async function vincularSubstitutoAoDesistente(params: {
  desistente: Candidato;
  substituto: Candidato;
}): Promise<void> {
  const { desistente, substituto } = params;
  if (!desistente.id || !substituto.id) {
    throw new Error('Candidatos inválidos para vinculação de substituição.');
  }
  const nowIso = new Date().toISOString();
  const dataBR = formatarDataBR(hojeISO());

  const obsDesist = anexarLinhaObservacoes(
    desistente.observacoes,
    `[${dataBR}] Vaga reposta pelo(a) candidato(a) substituto(a): ${substituto.nome} (${formatarClassificacaoCandidato(substituto)})`
  );
  const obsSubst = anexarLinhaObservacoes(
    substituto.observacoes,
    `[${dataBR}] Convocado(a) em substituição ao(à) desistente: ${desistente.nome} (${formatarClassificacaoCandidato(desistente)})`
  );

  await gasBatchUpsert([
    {
      colecao: 'candidatos',
      id: desistente.id,
      record: {
        substituidoPorCandidatoId: substituto.id,
        substituidoPorCandidatoNome: substituto.nome,
        observacoes: obsDesist,
        updatedAt: nowIso,
      },
      merge: true,
    },
    {
      colecao: 'candidatos',
      id: substituto.id,
      record: {
        substituindoCandidatoId: desistente.id,
        substituindoCandidatoNome: desistente.nome,
        observacoes: obsSubst,
        updatedAt: nowIso,
      },
      merge: true,
    },
  ]);

  patchCandidatoInCache(desistente.id, {
    substituidoPorCandidatoId: substituto.id,
    substituidoPorCandidatoNome: substituto.nome,
    observacoes: obsDesist,
  });
  patchCandidatoInCache(substituto.id, {
    substituindoCandidatoId: desistente.id,
    substituindoCandidatoNome: desistente.nome,
    observacoes: obsSubst,
  });

  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: desistente.id,
    resumo: `Substituição vinculada: ${substituto.nome} entrou na vaga de ${desistente.nome}`,
  });
}

// =============================================================================
// 5. GERADOR DO MEMORANDO OFICIAL DE ABERTURA DO PROCESSO DE DESISTÊNCIA (PDF)
// =============================================================================

export interface MemorandoLoteDesistenciaResultado {
  blob: Blob;
  nomeArquivo: string;
  textoSei: string;
  draftPmrc: PmrcBridgeDraftInput;
}

export async function gerarPdfMemorandoLoteDesistencia(params: {
  lote: LoteDesistencia;
  candidatos: Candidato[];
  editalParams?: ParametrosEditalConvocacao;
  configs?: Record<string, ConfiguracaoRH>;
}): Promise<MemorandoLoteDesistenciaResultado> {
  const { lote, candidatos } = params;
  const edParams = params.editalParams || carregarParametrosEdital(lote.editalCodigo);
  const configs: Record<string, ConfiguracaoRH> =
    params.configs ||
    (await listarConfiguracoesRH().catch(() => ({} as Record<string, ConfiguracaoRH>)));
  const dataIso = lote.memorandoData || lote.dataLote || hojeISO();
  const ano = dataIso.slice(0, 4);
  const numMemo = lote.memorandoNumero?.trim() || `___/${ano}`;
  const procSei = lote.processoNumero?.trim() || 'A autuar / protocolar';

  const mapaCand = new Map<string, Candidato>();
  for (const c of candidatos) {
    if (c.id) mapaCand.set(c.id, c);
  }

  // Monta a lista consolidada (prioriza dados vivos do candidato + fallback do snapshot do lote)
  const itensTabela = lote.candidatoIds.map((id, idx) => {
    const vivo = mapaCand.get(id);
    const snap = lote.itensResumo.find((s) => s.candidatoId === id);
    const nome = vivo?.nome || snap?.nome || 'Candidato';
    const cpf = vivo?.cpfMascarado || snap?.cpfMascarado || '—';
    const cargo = vivo?.cargoNome || snap?.cargoNome || '—';
    const classif = vivo ? formatarClassificacaoCandidato(vivo) : snap?.classificacaoLabel || '—';
    const dataDesist = vivo?.desistenciaData || snap?.dataDesistencia || lote.dataLote;
    const momento = vivo?.desistenciaMomento || snap?.momento || 'convocacao';
    const motivo =
      vivo?.desistenciaMotivo?.trim() ||
      snap?.motivo?.trim() ||
      (vivo?.naoCompareceu ? 'Não compareceu no prazo' : 'Desistência formalizada');
    const momentoCurto =
      momento === 'apos_comparecimento' || momento === 'documentacao'
        ? 'Após comparecimento'
        : momento === 'prazo_vencido'
          ? 'Prazo vencido'
          : 'Na convocação';

    return {
      ordem: idx + 1,
      nome,
      cpf,
      cargo,
      classif,
      dataBR: formatarDataBR(dataDesist),
      momentoCurto,
      motivo,
    };
  });

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = await desenharCabecalhoInstitucional(doc, {
    titulo: `Memorando nº ${numMemo} — DRH/SMA`,
    subtitulo: `Abertura de Processo de Desistência e Edição de Decreto · ${lote.editalCodigo}`,
    etiquetaCodigo: 'MEMO • DESISTENTES',
    configs,
  });

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: PMRC_COLORS.ink,
      lineColor: PMRC_COLORS.border,
    },
    body: [
      [
        { content: 'DA: Divisão de Recursos Humanos (DRH)', styles: { fontStyle: 'bold' } },
        `DATA: ${formatarDataBR(dataIso)}`,
      ],
      [
        {
          content: 'PARA: Secretaria Municipal de Administração (SMA) → Gabinete do Prefeito',
          styles: { fontStyle: 'bold' },
        },
        `PROCESSO / SEI: ${procSei}`,
      ],
      [
        {
          content: `REFERÊNCIA: ${lote.editalCodigo} (Edital ${edParams.numeroEditalCurto}) · Lote do dia ${formatarDataBR(lote.dataLote)}`,
          colSpan: 2,
          styles: { fontStyle: 'bold' },
        },
      ],
      [
        {
          content:
            'ASSUNTO: Instauração de processo administrativo com relação de candidatos desistentes/ausentes para tramitação à SMA e ao Gabinete do Prefeito visando à edição de Decreto Municipal.',
          colSpan: 2,
        },
      ],
    ],
    margin: { left: 15, right: 15 },
  });

  const lastY1 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
  y = (lastY1 || y + 32) + 5;

  const p1 = `Cumprimentando-o(a), encaminhamos a presente relação nominal contendo ${itensTabela.length} candidato(s) convocado(s) no âmbito do ${lote.editalCodigo} (Edital ${edParams.numeroEditalCurto}) que formalizaram desistência da vaga (no ato da convocação ou após comparecimento) ou deixaram transcorrer o prazo regulamentar, acompanhada dos respectivos termos e registros de ocorrência.`;
  const p2 = `Solicitamos a autuação do presente processo administrativo e o seu regular encaminhamento à Secretaria Municipal de Administração (SMA) e, posteriormente, ao Excelentíssimo Senhor Prefeito Municipal, para apreciação e edição do respectivo Decreto Municipal alistando os desistentes/eliminados, retornando concluso a esta Divisão de Recursos Humanos para anotação definitiva no prontuário do certame.`;

  y = desenharParagrafosJustificados(doc, y, [p1, p2], {
    recuo: true,
    fontSize: 9.4,
    lineHeight: 5.0,
  });

  autoTable(doc, {
    startY: y + 1,
    head: [['#', 'Candidato / CPF', 'Cargo / Classif.', 'Data / Momento', 'Motivo da Desistência']],
    body: itensTabela.map((it) => [
      String(it.ordem),
      `${it.nome.toUpperCase()}\nCPF: ${it.cpf}`,
      `${it.cargo.toUpperCase()}\n${it.classif}`,
      `${it.dataBR}\n${it.momentoCurto}`,
      it.motivo,
    ]),
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 2,
      textColor: PMRC_COLORS.ink,
      lineColor: PMRC_COLORS.border,
      valign: 'top',
    },
    headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 8 },
    alternateRowStyles: { fillColor: PMRC_COLORS.surface },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 46 },
      2: { cellWidth: 42 },
      3: { cellWidth: 28 },
      4: { cellWidth: 56 },
    },
    margin: { left: 15, right: 15, bottom: 20 },
  });

  const lastY2 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
  y = (lastY2 || y + 55) + 6;

  if (lote.observacoes?.trim()) {
    y = desenharParagrafosJustificados(doc, y, [`Observações do Lote: ${lote.observacoes.trim()}`], {
      recuo: false,
      fontSize: 8.6,
      lineHeight: 4.5,
    });
    y += 4;
  }

  const chefeNome =
    configs?.assinantes_oficiais?.assinanteDiretorNome || 'Diretor(a) de Recursos Humanos';
  const chefeCargo =
    configs?.assinantes_oficiais?.assinanteDiretorCargo ||
    'Divisão de Recursos Humanos — PMRC';
  const chefeMat = configs?.assinantes_oficiais?.assinanteDiretorMatricula;

  desenharDataEAssinaturaAutoridade(doc, y + 2, chefeNome, chefeCargo, chefeMat, dataIso);
  aplicarRodapeInstitucional(
    doc,
    dataIso,
    `Memorando Desistentes · ${lote.editalCodigo} (${itensTabela.length} cand.)`
  );

  const blob = doc.output('blob');
  const nomeArquivo = `Memorando_Desistentes_${sanitizarNomeArquivo(edParams.numeroEditalCurto)}_${lote.dataLote}.pdf`;

  const textoSei = [
    `MEMORANDO Nº ${numMemo} — DRH/SMA`,
    `DATA: ${formatarDataBR(dataIso)}`,
    `PROCESSO / SEI: ${procSei}`,
    `DA: Divisão de Recursos Humanos (DRH)`,
    `PARA: Secretaria Municipal de Administração (SMA) → Gabinete do Prefeito`,
    `REFERÊNCIA: ${lote.editalCodigo} (Edital ${edParams.numeroEditalCurto}) · Lote de Desistentes de ${formatarDataBR(lote.dataLote)}`,
    `ASSUNTO: Relação de candidatos desistentes para abertura de processo e edição de Decreto Municipal.`,
    '',
    p1,
    '',
    p2,
    '',
    'RELAÇÃO NOMINAL DE DESISTENTES:',
    ...itensTabela.map(
      (it) =>
        `${it.ordem}. ${it.nome.toUpperCase()} (CPF ${it.cpf}) — ${it.cargo} · ${it.classif} · Data: ${it.dataBR} (${it.momentoCurto}) · Motivo: ${it.motivo}`
    ),
    '',
    lote.observacoes?.trim() ? `Observações: ${lote.observacoes.trim()}` : '',
    '',
    'Atenciosamente,',
    chefeNome,
    chefeCargo,
  ]
    .filter((l) => l !== undefined)
    .join('\n');

  const draftPmrc: PmrcBridgeDraftInput = {
    idExterno: `SGRH-MEMO-DESIST-${lote.id}`,
    numeroExterno: lote.memorandoNumero || lote.dataLote,
    titulo: `Memorando ${numMemo} — Processo de Desistentes (${edParams.numeroEditalCurto})`,
    assunto: `Relação de ${itensTabela.length} desistente(s) — ${lote.editalCodigo} — Edição de Decreto`,
    processoSei: lote.processoNumero || '',
    secretaria: 'Secretaria Municipal de Administração',
    categoriaOrigem: 'DECLARACAO_FUNCIONAL',
    tipoDocumentoSugerido: 'MEMORANDO',
    dataDocumento: dataIso,
    conteudoTexto: textoSei,
    dadosEstruturados: {
      tipoMovimentacao: 'Processo de Desistência — Edição de Decreto Municipal',
      editalReferencia: lote.editalCodigo,
      quantidadeDesistentes: String(itensTabela.length),
      lotacao: 'Secretaria Municipal de Administração / Gabinete do Prefeito',
    },
    pdfNomeArquivo: nomeArquivo,
    pdfBlob: blob,
  };

  return { blob, nomeArquivo, textoSei, draftPmrc };
}
