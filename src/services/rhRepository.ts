import {
  adminListarLogsGas,
  adminListarUsuariosGas,
  adminSalvarUsuarioGas,
  gasBatchDelete,
  gasBatchUpsert,
  gasDeleteRecord,
  gasGetAll,
  gasGetCollection,
  gasIncrementField,
  gasLogEvent,
  gasUpsertRecord,
  getCurrentUser,
  getSessionToken,
  inferirNivelGasDePerfil,
  lerSnapshotOfflineLeitura,
  limparCachesUsuarioLocal,
  type ColecaoGas,
  type GasBatchOperation,
} from './gasApi.ts';
import {
  lerCacheLocal,
  limparTodoCacheLocal,
  removerCacheLocalPorPrefixo,
  salvarCacheLocal,
} from './localDbCache.ts';
import type {
  AcaoAuditLog,
  Apenado,
  AuditLog,
  Candidato,
  CargoVaga,
  ChaveConfiguracaoRH,
  ConfiguracaoRH,
  ContratoEstagio,
  DocumentoApenado,
  DocumentoRH,
  Estagiario,
  FeriadoMunicipal,
  FolhaEstagio,
  FrequenciaApenado,
  ItemSolicitacao,
  LancamentoFolhaEstagio,
  ModeloDocumento,
  OportunidadeEstagio,
  ServidorAdmissao,
  SolicitacaoPleito,
  StatusApenado,
  TutorEstagio,
  UsuarioPerfil,
} from '../types/database.ts';
import {
  arredondar2,
  calcularDataFinalPena,
  calcularFimEstagioProbatorio,
  calcularLancamentoEstagio,
  calcularMesesAcumuladosContratos,
  calcularPrazoEfetivoContrato,
  calcularPrazoMesesContrato,
  calcularTotaisFolhaEstagio,
  ehConvocacaoTemporaria,
  ehTipoDocumentoConvocacao,
  gerarFeriadosDoAno,
  hojeISO,
  limparDocumento,
  mascararCPF,
  PARAMETROS_ESTAGIO_PADRAO,
  validarCPF,
  validarExclusividadePresenca,
} from './domainRules.ts';
import { CATALOGO_MODELOS_PADRAO, DADOS_INSTITUCIONAIS_PADRAO } from './templatesCatalog.ts';
import {
  resolverSecretariaCanonica,
  type ResultadoReconciliacaoEstagios,
} from './estagiosNormalizer.ts';

export function gerarIdSeguro(prefixo = 'doc'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14);
  return `${prefixo}_${Date.now().toString(36)}_${rand}`;
}

function exigirUsuarioAutenticado(): UsuarioPerfil {
  const user = getCurrentUser();
  const token = getSessionToken();
  if (!user || !token) {
    throw new Error('Sessão não autenticada. Entre com sua Matrícula e Senha.');
  }
  return user;
}

function agoraISO(): string {
  return new Date().toISOString();
}

function limparUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== '') {
      out[k] = v;
    }
  }
  return out;
}

// =============================================================================
// 0. CACHE DE SESSÃO, CACHE OFFLINE E SINCRONIZAÇÃO COMPLETA (GOOGLE SHEETS)
// =============================================================================

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  fetchedLimit?: number;
  isComplete?: boolean;
}

const repoCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const TTL_CURTO_MS = 2 * 60_000;
const TTL_PADRAO_MS = 5 * 60_000;
const TTL_MEDIO_MS = 10 * 60_000;
const TTL_LONGO_MS = 15 * 60_000;
const TTL_CONFIG_MS = 30 * 60_000;
const TTL_FERIADOS_MS = 60 * 60_000;
const PERSISTENT_IDB_TTL_MS = 30 * 60_000;

const CANDIDATOS_FULL_IDB_KEY = 'candidatos_full_v1';
const INDICE_CONCURSOS_IDB_KEY = 'indice_concursos_v1';

async function lerColecaoGasComFallbackOffline<T>(colecao: ColecaoGas): Promise<T[]> {
  try {
    return await gasGetCollection<T>(colecao);
  } catch (err) {
    const offline = lerSnapshotOfflineLeitura();
    const fallbackItems = offline?.collections?.[colecao];
    if (Array.isArray(fallbackItems)) {
      return fallbackItems as T[];
    }
    throw err;
  }
}

async function getCachedOrFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  forceRefresh = false,
  meta?: {
    fetchedLimit?: number;
    isComplete?: (data: T) => boolean;
    persistInIdb?: boolean;
    idbTtlMs?: number;
  }
): Promise<T> {
  const now = Date.now();
  const shouldPersist = meta?.persistInIdb !== false;
  const idbTtl = meta?.idbTtlMs ?? Math.max(ttlMs, PERSISTENT_IDB_TTL_MS);

  if (!forceRefresh) {
    const existing = repoCache.get(key) as CacheEntry<T> | undefined;
    if (existing && existing.expiresAt > now) {
      return existing.data;
    }
    const inflight = inFlightRequests.get(key) as Promise<T> | undefined;
    if (inflight) {
      return inflight;
    }
  }

  const promise = (async () => {
    if (!forceRefresh && shouldPersist) {
      const persisted = await lerCacheLocal<T>(key);
      if (persisted && now - persisted.savedAt < idbTtl) {
        repoCache.set(key, {
          data: persisted.data,
          expiresAt: Date.now() + ttlMs,
          fetchedLimit: meta?.fetchedLimit,
          isComplete: meta?.isComplete ? meta.isComplete(persisted.data) : undefined,
        });
        return persisted.data;
      }
    }

    try {
      const data = await fetcher();
      repoCache.set(key, {
        data,
        expiresAt: Date.now() + ttlMs,
        fetchedLimit: meta?.fetchedLimit,
        isComplete: meta?.isComplete ? meta.isComplete(data) : undefined,
      });
      if (shouldPersist) {
        void salvarCacheLocal(key, data, 'v1');
      }
      return data;
    } catch (error) {
      if (shouldPersist) {
        const stale = await lerCacheLocal<T>(key);
        if (stale) {
          repoCache.set(key, {
            data: stale.data,
            expiresAt: Date.now() + TTL_CURTO_MS,
            fetchedLimit: meta?.fetchedLimit,
            isComplete: meta?.isComplete ? meta.isComplete(stale.data) : undefined,
          });
          return stale.data;
        }
      }
      throw error;
    }
  })().finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, promise);
  return promise;
}

function getSupersetCachedArray<T>(prefix: string, requestedMax: number): T[] | null {
  const now = Date.now();
  for (const [key, entry] of repoCache.entries()) {
    if (!key.startsWith(`${prefix}:`) || entry.expiresAt <= now) continue;
    const arr = entry.data as T[];
    if (
      Array.isArray(arr) &&
      (entry.isComplete === true || (entry.fetchedLimit ?? 0) >= requestedMax)
    ) {
      return arr.length > requestedMax ? arr.slice(0, requestedMax) : arr;
    }
  }
  return null;
}

export function invalidateRepoCache(...prefixes: string[]): void {
  for (const key of Array.from(repoCache.keys())) {
    if (prefixes.some((p) => key === p || key.startsWith(`${p}:`))) {
      repoCache.delete(key);
    }
  }
  void removerCacheLocalPorPrefixo(...prefixes);
}

export function clearRepoCache(): void {
  repoCache.clear();
  inFlightRequests.clear();
  void limparTodoCacheLocal();
  limparCachesUsuarioLocal();
}

/**
 * Sincronização manual completa (botão no cabeçalho):
 * Executa uma única chamada GET ?action=GET_ALL&token=... na Planilha Google
 * e reidrata todos os caches locais (memória + IndexedDB + snapshot offline).
 */
export async function sincronizarBaseCompletaGas(): Promise<{
  syncedAt: string;
  totalRegistros: number;
}> {
  exigirUsuarioAutenticado();
  const snapshot = await gasGetAll();
  repoCache.clear();

  let totalRegistros = 0;
  const cols = snapshot.collections || {};
  const now = Date.now();

  const hidratar = <T,>(chave: string, ttl: number, lista: T[], persistir = true) => {
    totalRegistros += lista.length;
    repoCache.set(chave, {
      data: lista,
      expiresAt: now + ttl,
      fetchedLimit: Math.max(lista.length, 10000),
      isComplete: true,
    });
    if (persistir) {
      void salvarCacheLocal(chave, lista, 'v1');
    }
  };

  if (Array.isArray(cols.cargos_vagas)) {
    const sorted = (cols.cargos_vagas as unknown as CargoVaga[]).sort((a, b) =>
      (a.nome || '').localeCompare(b.nome || '')
    );
    hidratar('cargos_vagas:300', TTL_MEDIO_MS, sorted);
  }
  if (Array.isArray(cols.solicitacoes)) {
    const sorted = (cols.solicitacoes as unknown as SolicitacaoPleito[]).sort((a, b) =>
      (b.dataSolicitacao || '').localeCompare(a.dataSolicitacao || '')
    );
    hidratar('solicitacoes:*:150', TTL_PADRAO_MS, sorted);
  }
  if (Array.isArray(cols.candidatos)) {
    const sorted = (cols.candidatos as unknown as Candidato[]).sort(
      (a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999)
    );
    hidratar('candidatos:8000', TTL_LONGO_MS, sorted, false);
    const versao = `v_${Date.now().toString(36)}`;
    void salvarCacheLocal(CANDIDATOS_FULL_IDB_KEY, sorted, versao);
    const indice = gerarIndiceConcursosDeLista(sorted, versao);
    repoCache.set(INDICE_CONCURSOS_IDB_KEY, {
      data: indice,
      expiresAt: now + TTL_LONGO_MS,
    });
    void salvarCacheLocal(INDICE_CONCURSOS_IDB_KEY, indice, versao);
  }
  if (Array.isArray(cols.documentos_rh)) {
    const sorted = (cols.documentos_rh as unknown as DocumentoRH[]).sort((a, b) =>
      (b.dataEmissao || '').localeCompare(a.dataEmissao || '')
    );
    hidratar('documentos_rh:200', TTL_PADRAO_MS, sorted);
  }
  if (Array.isArray(cols.servidores_admissoes)) {
    const sorted = (cols.servidores_admissoes as unknown as ServidorAdmissao[]).sort((a, b) =>
      (b.dataExercicio || '').localeCompare(a.dataExercicio || '')
    );
    hidratar('servidores_admissoes:200', TTL_PADRAO_MS, sorted);
  }
  if (Array.isArray(cols.tutores)) {
    const sorted = (cols.tutores as unknown as TutorEstagio[]).sort((a, b) =>
      (a.nome || '').localeCompare(b.nome || '')
    );
    hidratar('tutores:1000', TTL_MEDIO_MS, sorted);
  }
  if (Array.isArray(cols.estagiarios)) {
    const sorted = (cols.estagiarios as unknown as Estagiario[]).sort((a, b) =>
      (a.nome || '').localeCompare(b.nome || '')
    );
    hidratar('estagiarios:5000', TTL_PADRAO_MS, sorted);
  }
  if (Array.isArray(cols.oportunidades_estagio)) {
    hidratar(
      'oportunidades_estagio:100',
      TTL_MEDIO_MS,
      cols.oportunidades_estagio as unknown as OportunidadeEstagio[]
    );
  }
  if (Array.isArray(cols.folhas_estagio)) {
    const sorted = (cols.folhas_estagio as unknown as FolhaEstagio[]).sort((a, b) =>
      (b.competencia || '').localeCompare(a.competencia || '')
    );
    hidratar('folhas_estagio:48', TTL_PADRAO_MS, sorted);
  }
  if (Array.isArray(cols.apenados)) {
    const sorted = (cols.apenados as unknown as Apenado[]).sort((a, b) =>
      (a.nome || '').localeCompare(b.nome || '')
    );
    hidratar('apenados:250', TTL_PADRAO_MS, sorted);
  }
  if (Array.isArray(cols.document_templates)) {
    const sorted = (cols.document_templates as unknown as ModeloDocumento[]).sort((a, b) =>
      (a.titulo || '').localeCompare(b.titulo || '')
    );
    hidratar('document_templates:all', TTL_CONFIG_MS, sorted);
  }
  if (Array.isArray(cols.configuracoes_rh)) {
    const cfgMap: Record<string, ConfiguracaoRH> = {};
    for (const item of cols.configuracoes_rh as unknown as ConfiguracaoRH[]) {
      const k = item.chave || item.id;
      if (k) cfgMap[k] = { ...item, id: k };
    }
    totalRegistros += Object.keys(cfgMap).length;
    repoCache.set('configuracoes_rh:all', {
      data: cfgMap,
      expiresAt: now + TTL_CONFIG_MS,
    });
    void salvarCacheLocal('configuracoes_rh:all', cfgMap, 'v1');
  }

  return { syncedAt: snapshot.syncedAt, totalRegistros };
}

export function patchCandidatoInCache(
  candidatoId: string,
  patch: Partial<Candidato>,
  novoRegistro?: Candidato
): void {
  let patchedAny = false;
  for (const [key, entry] of repoCache.entries()) {
    if (!key.startsWith('candidatos:') || !Array.isArray(entry.data)) continue;
    const list = entry.data as Candidato[];
    const idx = list.findIndex((c) => c.id === candidatoId);
    if (idx >= 0) {
      const updated = [...list];
      updated[idx] = { ...updated[idx], ...patch, id: candidatoId };
      updated.sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));
      entry.data = updated;
      patchedAny = true;
    } else if (novoRegistro) {
      const updated = [...list, novoRegistro].sort(
        (a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999)
      );
      entry.data = updated;
      patchedAny = true;
    }
  }
  if (!patchedAny && novoRegistro) {
    invalidateRepoCache('candidatos');
  }

  void lerCacheLocal<Candidato[]>(CANDIDATOS_FULL_IDB_KEY).then((snap) => {
    if (!snap || !Array.isArray(snap.data)) return;
    const idx = snap.data.findIndex((c) => c.id === candidatoId);
    let updated: Candidato[] | null = null;
    if (idx >= 0) {
      updated = [...snap.data];
      updated[idx] = { ...updated[idx], ...patch, id: candidatoId };
      updated.sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));
    } else if (novoRegistro) {
      updated = [...snap.data, novoRegistro].sort(
        (a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999)
      );
    }
    if (updated) {
      void salvarCacheLocal(CANDIDATOS_FULL_IDB_KEY, updated, snap.version);
    }
  });
  void removerCacheLocalPorPrefixo('candidatos_cargo', 'candidatos_convocados');
}

// =============================================================================
// 1. AUDITORIA LGPD (Aba Logs na Planilha Google)
// =============================================================================

export async function registrarAuditoriaLGPD(params: {
  acao: AcaoAuditLog;
  entidade: string;
  entidadeId?: string;
  resumo: string;
}): Promise<void> {
  await gasLogEvent({
    acao: params.acao,
    referencia: params.entidadeId ? `${params.entidade}/${params.entidadeId}` : params.entidade,
    detalhes: params.resumo.slice(0, 500),
  });
}

export async function listarAuditLogs(max = 100, forceRefresh = false): Promise<AuditLog[]> {
  return getCachedOrFetch(
    `audit_logs:${max}`,
    TTL_CURTO_MS,
    async () => adminListarLogsGas(max),
    forceRefresh
  );
}

// =============================================================================
// 2. USUÁRIOS & RBAC (Aba Usuarios na Planilha Google)
// =============================================================================

export async function garantirPerfilUsuario(): Promise<UsuarioPerfil> {
  return exigirUsuarioAutenticado();
}

export async function listarUsuarios(max = 200, forceRefresh = false): Promise<UsuarioPerfil[]> {
  return getCachedOrFetch(
    `usuarios:${max}`,
    TTL_PADRAO_MS,
    async () => {
      const lista = await adminListarUsuariosGas();
      return lista.slice(0, max);
    },
    forceRefresh
  );
}

export async function atualizarPerfilUsuarioAdmin(
  userId: string,
  dados: Partial<
    Pick<
      UsuarioPerfil,
      | 'nome'
      | 'matricula'
      | 'nivel'
      | 'perfil'
      | 'secretaria'
      | 'departamento'
      | 'cargo'
      | 'funcaoGratificada'
      | 'email'
      | 'ativo'
    >
  >
): Promise<void> {
  const existentes = await listarUsuarios(300, false);
  const atual = existentes.find((u) => u.id === userId);
  if (!atual) {
    throw new Error('Usuário não encontrado na planilha.');
  }
  const perfilFinal = dados.perfil ?? atual.perfil;
  const nivelFinal = dados.nivel ?? (dados.perfil ? inferirNivelGasDePerfil(dados.perfil) : atual.nivel);

  await adminSalvarUsuarioGas({
    id: atual.id,
    nome: dados.nome ?? atual.nome,
    matricula: dados.matricula ?? atual.matricula,
    nivel: nivelFinal,
    perfil: perfilFinal,
    secretaria: dados.secretaria ?? atual.secretaria,
    departamento: dados.departamento ?? atual.departamento,
    cargo: dados.cargo ?? atual.cargo,
    funcaoGratificada: dados.funcaoGratificada ?? atual.funcaoGratificada,
    email: dados.email ?? atual.email,
    ativo: dados.ativo !== undefined ? dados.ativo : atual.ativo,
  });

  invalidateRepoCache('usuarios');
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'usuarios',
    entidadeId: userId,
    resumo: `Atualizado perfil de acesso (${perfilFinal}, ativo=${String(dados.ativo ?? atual.ativo)})`,
  });
}

// =============================================================================
// 3. CARGOS E VAGAS + SOLICITAÇÕES DE SECRETARIAS
// =============================================================================

export async function listarCargosVagas(max = 300, forceRefresh = false): Promise<CargoVaga[]> {
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<CargoVaga>('cargos_vagas', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `cargos_vagas:${max}`,
    TTL_MEDIO_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<CargoVaga>('cargos_vagas');
      return lista
        .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''))
        .slice(0, max);
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max }
  );
}

export async function salvarCargoVaga(
  dados: Omit<CargoVaga, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  cargoId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = cargoId || gerarIdSeguro('cargo');
  const agora = agoraISO();
  const payloadBase = limparUndefined({
    codigo: dados.codigo.trim().slice(0, 40),
    nome: dados.nome.trim().slice(0, 180),
    totalVagas: Math.max(0, Math.round(dados.totalVagas)),
    vagasOcupadas: Math.max(0, Math.round(dados.vagasOcupadas)),
    nivelEscolaridade: dados.nivelEscolaridade?.trim().slice(0, 80),
    regime: dados.regime,
    cargaHorariaSemanal: dados.cargaHorariaSemanal ? Math.round(dados.cargaHorariaSemanal) : undefined,
    salarioBase: dados.salarioBase !== undefined ? arredondar2(dados.salarioBase) : undefined,
    exigeConselho: dados.exigeConselho,
    ativo: dados.ativo,
    updatedAt: agora,
    ...(cargoId ? {} : { createdBy: user.uid, createdAt: agora }),
  });

  await gasUpsertRecord('cargos_vagas', id, payloadBase, Boolean(cargoId));
  invalidateRepoCache('cargos_vagas');
  await registrarAuditoriaLGPD({
    acao: cargoId ? 'atualizar' : 'criar',
    entidade: 'cargos_vagas',
    entidadeId: id,
    resumo: `${cargoId ? 'Atualizado' : 'Cadastrado'} cargo ${dados.nome} (${dados.totalVagas} vagas)`,
  });
  return id;
}

export async function excluirCargoVaga(cargoId: string, cargoNome?: string): Promise<void> {
  exigirUsuarioAutenticado();
  if (!cargoId) throw new Error('Cargo inválido para exclusão.');
  await gasDeleteRecord('cargos_vagas', cargoId);
  invalidateRepoCache('cargos_vagas');
  await registrarAuditoriaLGPD({
    acao: 'excluir',
    entidade: 'cargos_vagas',
    entidadeId: cargoId,
    resumo: `Excluído cargo do quadro oficial: ${cargoNome || cargoId}`,
  });
}

export async function excluirCargosVagasEmLote(
  cargoIds: string[],
  cargoNomes?: string[]
): Promise<number> {
  exigirUsuarioAutenticado();
  const idsUnicos = Array.from(new Set((cargoIds || []).filter(Boolean)));
  if (idsUnicos.length === 0) {
    throw new Error('Nenhum cargo selecionado para exclusão em lote.');
  }
  const removidos = await gasBatchDelete('cargos_vagas', idsUnicos);
  invalidateRepoCache('cargos_vagas');
  const amostra = (cargoNomes || []).filter(Boolean).slice(0, 5);
  const sufixo =
    amostra.length > 0
      ? ` (${amostra.join(', ')}${idsUnicos.length > amostra.length ? ` e +${idsUnicos.length - amostra.length}` : ''})`
      : '';
  await registrarAuditoriaLGPD({
    acao: 'excluir',
    entidade: 'cargos_vagas',
    resumo: `Exclusão em lote de ${idsUnicos.length} cargo(s) do quadro oficial${sufixo}`,
  });
  return removidos > 0 ? removidos : idsUnicos.length;
}

export async function listarSolicitacoes(
  secretariaFiltro?: string,
  max = 150,
  forceRefresh = false
): Promise<SolicitacaoPleito[]> {
  const cacheKey = `solicitacoes:${secretariaFiltro ?? '*'}:${max}`;
  if (!forceRefresh && !secretariaFiltro) {
    const superset = getSupersetCachedArray<SolicitacaoPleito>('solicitacoes:*', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    cacheKey,
    TTL_PADRAO_MS,
    async () => {
      const todas = await lerColecaoGasComFallbackOffline<SolicitacaoPleito>('solicitacoes');
      const filtradas = secretariaFiltro
        ? todas.filter((s) => s.secretaria === secretariaFiltro)
        : todas;
      return filtradas
        .sort((a, b) => (b.dataSolicitacao || '').localeCompare(a.dataSolicitacao || ''))
        .slice(0, max);
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max }
  );
}

export async function listarItensSolicitacao(
  solicitacaoId: string,
  forceRefresh = false
): Promise<ItemSolicitacao[]> {
  const todosItens = await getCachedOrFetch<ItemSolicitacao[]>(
    'solicitacoes_itens:all',
    TTL_PADRAO_MS,
    async () => lerColecaoGasComFallbackOffline<ItemSolicitacao>('solicitacoes_itens'),
    forceRefresh
  );
  return todosItens.filter((item) => item.solicitacaoId === solicitacaoId);
}

export async function salvarSolicitacaoComItens(params: {
  solicitacaoId?: string;
  cabecalho: Omit<SolicitacaoPleito, 'id' | 'totalSolicitado' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  itens: Array<Omit<ItemSolicitacao, 'id' | 'solicitacaoId' | 'createdBy' | 'createdAt' | 'updatedAt'>>;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = params.solicitacaoId || gerarIdSeguro('sol');
  const agora = agoraISO();
  const totalSolicitado = params.itens.reduce(
    (acc, item) => acc + Math.max(0, item.quantidadeSolicitada),
    0
  );

  const ops: GasBatchOperation[] = [
    {
      colecao: 'solicitacoes',
      id,
      merge: Boolean(params.solicitacaoId),
      record: limparUndefined({
        protocolo: params.cabecalho.protocolo.trim().slice(0, 60),
        seiNup: params.cabecalho.seiNup?.trim().slice(0, 60),
        memorando: params.cabecalho.memorando?.trim().slice(0, 80),
        editalCodigo: params.cabecalho.editalCodigo?.trim().slice(0, 120),
        secretaria: params.cabecalho.secretaria.trim().slice(0, 160),
        solicitante: params.cabecalho.solicitante?.trim().slice(0, 160),
        justificativa: params.cabecalho.justificativa?.trim().slice(0, 2000),
        dataSolicitacao: params.cabecalho.dataSolicitacao,
        status: params.cabecalho.status,
        totalSolicitado,
        updatedAt: agora,
        ...(params.solicitacaoId ? {} : { createdBy: user.uid, createdAt: agora }),
      }),
    },
  ];

  for (const item of params.itens) {
    const itemId = gerarIdSeguro('item');
    ops.push({
      colecao: 'solicitacoes_itens',
      id: itemId,
      merge: false,
      record: limparUndefined({
        solicitacaoId: id,
        cargoId: item.cargoId,
        cargoNome: item.cargoNome.trim().slice(0, 180),
        quantidadeSolicitada: Math.max(1, Math.round(item.quantidadeSolicitada)),
        quantidadeAtendida: Math.max(0, Math.round(item.quantidadeAtendida)),
        tipoProvimento: item.tipoProvimento,
        observacao: item.observacao?.trim().slice(0, 500),
        createdBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      }),
    });
  }

  await gasBatchUpsert(ops);
  invalidateRepoCache('solicitacoes', 'solicitacoes_itens');
  await registrarAuditoriaLGPD({
    acao: params.solicitacaoId ? 'atualizar' : 'criar',
    entidade: 'solicitacoes',
    entidadeId: id,
    resumo: `Pleito ${params.cabecalho.protocolo} (${params.cabecalho.secretaria}) — ${totalSolicitado} vaga(s)`,
  });
  return id;
}

export async function atualizarSolicitacaoCabecalho(
  solicitacaoId: string,
  dados: Partial<
    Pick<
      SolicitacaoPleito,
      'protocolo' | 'seiNup' | 'memorando' | 'editalCodigo' | 'secretaria' | 'solicitante' | 'justificativa' | 'dataSolicitacao' | 'status'
    >
  >
): Promise<void> {
  exigirUsuarioAutenticado();
  if (!solicitacaoId) throw new Error('Solicitação inválida.');
  const payload = limparUndefined({
    protocolo: dados.protocolo !== undefined ? dados.protocolo.trim().slice(0, 60) : undefined,
    seiNup: dados.seiNup !== undefined ? dados.seiNup.trim().slice(0, 60) : undefined,
    memorando: dados.memorando !== undefined ? dados.memorando.trim().slice(0, 80) : undefined,
    editalCodigo: dados.editalCodigo !== undefined ? dados.editalCodigo.trim().slice(0, 120) : undefined,
    secretaria: dados.secretaria !== undefined ? dados.secretaria.trim().slice(0, 160) : undefined,
    solicitante: dados.solicitante !== undefined ? dados.solicitante.trim().slice(0, 160) : undefined,
    justificativa: dados.justificativa !== undefined ? dados.justificativa.trim().slice(0, 2000) : undefined,
    dataSolicitacao: dados.dataSolicitacao,
    status: dados.status,
    updatedAt: agoraISO(),
  });
  await gasUpsertRecord('solicitacoes', solicitacaoId, payload, true);
  invalidateRepoCache('solicitacoes');
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'solicitacoes',
    entidadeId: solicitacaoId,
    resumo: `Atualizado processo/pleito ${dados.protocolo || solicitacaoId}${dados.status ? ` (status: ${dados.status})` : ''}`,
  });
}

export async function excluirSolicitacaoComItens(
  solicitacaoId: string,
  protocolo?: string
): Promise<void> {
  exigirUsuarioAutenticado();
  if (!solicitacaoId) throw new Error('Solicitação inválida para exclusão.');
  const itens = await listarItensSolicitacao(solicitacaoId, false);
  const itemIds = itens.map((it) => it.id).filter((id): id is string => Boolean(id));
  if (itemIds.length > 0) {
    await gasBatchDelete('solicitacoes_itens', itemIds);
  }
  await gasDeleteRecord('solicitacoes', solicitacaoId);
  invalidateRepoCache('solicitacoes', 'solicitacoes_itens');
  await registrarAuditoriaLGPD({
    acao: 'excluir',
    entidade: 'solicitacoes',
    entidadeId: solicitacaoId,
    resumo: `Excluído processo/pleito ${protocolo || solicitacaoId} e ${itemIds.length} item(ns).`,
  });
}

// =============================================================================
// 4. CANDIDATOS, ÍNDICE DE METADADOS, PAGINAÇÃO & PONTE SGEP
// =============================================================================

export interface IndiceCargoResumo {
  nome: string;
  total: number;
  aguardando: number;
  convocados: number;
  empossados: number;
}

export interface IndiceEditalResumo {
  codigo: string;
  total: number;
  cargos: IndiceCargoResumo[];
}

export interface IndiceConcursosResumo {
  syncVersion: string;
  atualizadoEm: string;
  totalCandidatos: number;
  totalConvocados: number;
  totalEmpossados: number;
  totalAguardando: number;
  editais: IndiceEditalResumo[];
}

export function gerarIndiceConcursosDeLista(
  candidatos: Candidato[],
  syncVersion = `v_${Date.now().toString(36)}`
): IndiceConcursosResumo {
  const editalMap = new Map<
    string,
    { total: number; cargos: Map<string, IndiceCargoResumo> }
  >();
  let totalConvocados = 0;
  let totalEmpossados = 0;
  let totalAguardando = 0;

  for (const c of candidatos) {
    const ed = (c.editalCodigo || 'Sem edital informado').trim();
    const cg = (c.cargoNome || 'Cargo não informado').trim();

    let edEntry = editalMap.get(ed);
    if (!edEntry) {
      edEntry = { total: 0, cargos: new Map() };
      editalMap.set(ed, edEntry);
    }
    edEntry.total += 1;

    let cgEntry = edEntry.cargos.get(cg);
    if (!cgEntry) {
      cgEntry = { nome: cg, total: 0, aguardando: 0, convocados: 0, empossados: 0 };
      edEntry.cargos.set(cg, cgEntry);
    }
    cgEntry.total += 1;

    const ehEmpossado = c.status === 'empossado';
    const ehDesistente =
      c.status === 'desistente' ||
      c.status === 'nao_compareceu' ||
      c.status === 'eliminado' ||
      Boolean(c.naoCompareceu);
    const ehConvocado =
      !ehEmpossado &&
      !ehDesistente &&
      (Boolean(c.convocado) ||
        c.status === 'convocado' ||
        c.status === 'compareceu' ||
        c.status === 'documentacao_pendente' ||
        c.status === 'apto_posse');

    if (ehEmpossado) {
      totalEmpossados += 1;
      cgEntry.empossados += 1;
    } else if (ehConvocado) {
      totalConvocados += 1;
      cgEntry.convocados += 1;
    } else if (!ehDesistente) {
      totalAguardando += 1;
      cgEntry.aguardando += 1;
    }
  }

  const editais: IndiceEditalResumo[] = Array.from(editalMap.entries())
    .map(([codigo, entry]) => ({
      codigo,
      total: entry.total,
      cargos: Array.from(entry.cargos.values()).sort((a, b) =>
        a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true })
      ),
    }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));

  return {
    syncVersion,
    atualizadoEm: new Date().toISOString(),
    totalCandidatos: candidatos.length,
    totalConvocados,
    totalEmpossados,
    totalAguardando,
    editais,
  };
}

function serializarIndiceCompacto(indice: IndiceConcursosResumo): string {
  const compacto = {
    v: indice.syncVersion,
    u: indice.atualizadoEm,
    t: indice.totalCandidatos,
    c: indice.totalConvocados,
    e: indice.totalEmpossados,
    a: indice.totalAguardando,
    ed: indice.editais.map((ed) => ({
      k: ed.codigo,
      t: ed.total,
      cg: ed.cargos.map((cg) => [cg.nome, cg.total, cg.aguardando, cg.convocados, cg.empossados]),
    })),
  };
  return JSON.stringify(compacto);
}

function deserializarIndiceCompacto(texto?: string): IndiceConcursosResumo | null {
  if (!texto) return null;
  try {
    const raw = JSON.parse(texto) as {
      v?: string;
      u?: string;
      t?: number;
      c?: number;
      e?: number;
      a?: number;
      ed?: Array<{
        k: string;
        t: number;
        cg: Array<[string, number, number?, number?, number?]>;
      }>;
    };
    if (!raw || typeof raw.v !== 'string' || !Array.isArray(raw.ed)) return null;
    return {
      syncVersion: raw.v,
      atualizadoEm: raw.u || new Date().toISOString(),
      totalCandidatos: Number(raw.t || 0),
      totalConvocados: Number(raw.c || 0),
      totalEmpossados: Number(raw.e || 0),
      totalAguardando: Number(raw.a || 0),
      editais: raw.ed.map((ed) => ({
        codigo: ed.k,
        total: Number(ed.t || 0),
        cargos: (ed.cg || []).map((row) => ({
          nome: row[0],
          total: Number(row[1] || 0),
          aguardando: Number(row[2] || 0),
          convocados: Number(row[3] || 0),
          empossados: Number(row[4] || 0),
        })),
      })),
    };
  } catch {
    return null;
  }
}

export async function obterIndiceConcursos(
  forceRefresh = false
): Promise<IndiceConcursosResumo | null> {
  return getCachedOrFetch<IndiceConcursosResumo | null>(
    INDICE_CONCURSOS_IDB_KEY,
    TTL_LONGO_MS,
    async () => {
      try {
        const cfgs = await listarConfiguracoesRH(forceRefresh);
        const item = cfgs.indice_concursos;
        if (!item?.textoConteudo) return null;
        return deserializarIndiceCompacto(item.textoConteudo);
      } catch {
        return null;
      }
    },
    forceRefresh,
    { idbTtlMs: TTL_LONGO_MS }
  );
}

export async function salvarIndiceConcursos(indice: IndiceConcursosResumo): Promise<void> {
  const user = getCurrentUser();
  if (!user) return;
  try {
    await gasUpsertRecord(
      'configuracoes_rh',
      'indice_concursos',
      {
        chave: 'indice_concursos',
        titulo: 'Índice de Metadados de Concursos (Cache Rápido)',
        textoConteudo: serializarIndiceCompacto(indice),
        updatedBy: user.uid,
        updatedAt: agoraISO(),
      },
      true
    );
    repoCache.set(INDICE_CONCURSOS_IDB_KEY, {
      data: indice,
      expiresAt: Date.now() + TTL_LONGO_MS,
    });
    void salvarCacheLocal(INDICE_CONCURSOS_IDB_KEY, indice, indice.syncVersion);
  } catch (err) {
    console.warn('[IndiceConcursos] falha não-bloqueante ao gravar índice:', err);
  }
}

export async function obterContagensDashboardConcursos(forceRefresh = false): Promise<{
  totalCandidatos: number;
  totalConvocados: number;
  totalEmpossados: number;
  origem: 'indice' | 'count_server' | 'cache_local';
}> {
  return getCachedOrFetch(
    'dashboard_counts:concursos',
    TTL_MEDIO_MS,
    async () => {
      const indice = await obterIndiceConcursos(forceRefresh);
      if (indice && indice.totalCandidatos > 0) {
        return {
          totalCandidatos: indice.totalCandidatos,
          totalConvocados: indice.totalConvocados,
          totalEmpossados: indice.totalEmpossados,
          origem: 'indice' as const,
        };
      }

      const localFull = await lerCacheLocal<Candidato[]>(CANDIDATOS_FULL_IDB_KEY);
      if (localFull && Array.isArray(localFull.data) && localFull.data.length > 0) {
        const resumo = gerarIndiceConcursosDeLista(localFull.data, localFull.version);
        return {
          totalCandidatos: resumo.totalCandidatos,
          totalConvocados: resumo.totalConvocados,
          totalEmpossados: resumo.totalEmpossados,
          origem: 'cache_local' as const,
        };
      }

      const todos = await listarCandidatos(15000, forceRefresh);
      const resumo = gerarIndiceConcursosDeLista(todos);
      return {
        totalCandidatos: resumo.totalCandidatos,
        totalConvocados: resumo.totalConvocados,
        totalEmpossados: resumo.totalEmpossados,
        origem: 'count_server' as const,
      };
    },
    forceRefresh
  );
}

export async function obterCandidatosCacheCompletoLocal(
  syncVersionEsperada?: string
): Promise<Candidato[] | null> {
  const mem = getSupersetCachedArray<Candidato>('candidatos', 8000);
  if (mem && mem.length > 0) return mem;

  const snap = await lerCacheLocal<Candidato[]>(CANDIDATOS_FULL_IDB_KEY);
  if (!snap || !Array.isArray(snap.data) || snap.data.length === 0) return null;

  if (syncVersionEsperada && snap.version && snap.version !== syncVersionEsperada) {
    return null;
  }

  repoCache.set('candidatos:8000', {
    data: snap.data,
    expiresAt: Date.now() + TTL_LONGO_MS,
    fetchedLimit: 8000,
    isComplete: true,
  });
  return snap.data;
}

export interface ResultadoCandidatosPaginado {
  itens: Candidato[];
  cursor: number | null;
  temMais: boolean;
  origem: 'cache_local' | 'sheets';
}

export async function listarCandidatosPorFiltro(params: {
  editalCodigo?: string;
  cargoNome?: string;
  apenasConvocados?: boolean;
  pageSize?: number;
  cursorDoc?: number | null;
  forceRefresh?: boolean;
}): Promise<ResultadoCandidatosPaginado> {
  const pageSize = params.pageSize ?? 50;
  const offset = typeof params.cursorDoc === 'number' && params.cursorDoc > 0 ? params.cursorDoc : 0;

  const indice = !params.forceRefresh ? await obterIndiceConcursos(false) : null;
  let base = !params.forceRefresh
    ? await obterCandidatosCacheCompletoLocal(indice?.syncVersion)
    : null;
  let origem: 'cache_local' | 'sheets' = 'cache_local';

  if (!base) {
    base = await listarCandidatos(15000, Boolean(params.forceRefresh));
    origem = 'sheets';
  }

  let filtrados = base;
  if (params.apenasConvocados) {
    filtrados = filtrados.filter(
      (c) =>
        Boolean(c.convocado) ||
        c.status === 'convocado' ||
        c.status === 'compareceu' ||
        c.status === 'nao_compareceu' ||
        c.status === 'desistente' ||
        c.status === 'documentacao_pendente' ||
        c.status === 'apto_posse' ||
        c.status === 'empossado' ||
        c.status === 'eliminado'
    );
  }
  if (params.editalCodigo) {
    filtrados = filtrados.filter(
      (c) => (c.editalCodigo || 'Sem edital informado').trim() === params.editalCodigo?.trim()
    );
  }
  if (params.cargoNome) {
    filtrados = filtrados.filter(
      (c) => (c.cargoNome || 'Cargo não informado').trim() === params.cargoNome?.trim()
    );
  }

  if (params.apenasConvocados || params.cargoNome || origem === 'cache_local') {
    return {
      itens: filtrados,
      cursor: null,
      temMais: false,
      origem,
    };
  }

  const slice = filtrados.slice(offset, offset + pageSize);
  const nextOffset = offset + slice.length;
  const temMais = nextOffset < filtrados.length;
  return {
    itens: slice,
    cursor: temMais ? nextOffset : null,
    temMais,
    origem,
  };
}

export async function listarCandidatos(max = 8000, forceRefresh = false): Promise<Candidato[]> {
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<Candidato>('candidatos', max);
    if (superset) return superset;

    const indiceRemoto = await obterIndiceConcursos(false);
    const localFull = await obterCandidatosCacheCompletoLocal(indiceRemoto?.syncVersion);
    if (localFull) {
      return localFull.length > max ? localFull.slice(0, max) : localFull;
    }
  }

  return getCachedOrFetch(
    `candidatos:${max}`,
    TTL_LONGO_MS,
    async () => {
      const todos = await lerColecaoGasComFallbackOffline<Candidato>('candidatos');
      const ordenados = todos
        .sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999))
        .slice(0, max);

      if (max >= 2000 && ordenados.length > 0) {
        const indiceAtual = await obterIndiceConcursos(false);
        const versao =
          indiceAtual && indiceAtual.totalCandidatos === ordenados.length
            ? indiceAtual.syncVersion
            : `v_${Date.now().toString(36)}`;
        void salvarCacheLocal(CANDIDATOS_FULL_IDB_KEY, ordenados, versao);
        if (!indiceAtual || indiceAtual.totalCandidatos !== ordenados.length) {
          const novoIndice = gerarIndiceConcursosDeLista(ordenados, versao);
          void salvarIndiceConcursos(novoIndice);
        }
      }

      return ordenados;
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max, persistInIdb: false }
  );
}

export async function salvarCandidato(
  dados: Omit<Candidato, 'id' | 'cpfMascarado' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  candidatoId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const cpfLimpo = limparDocumento(dados.cpf);
  if (!validarCPF(cpfLimpo)) {
    throw new Error('CPF inválido. Verifique os 11 dígitos informados.');
  }

  const checkPresenca = validarExclusividadePresenca({
    naoCompareceu: dados.naoCompareceu,
    compareceu: dados.compareceu,
    documentacaoOk: dados.documentacaoOk,
  });
  if (!checkPresenca.valido) {
    throw new Error(checkPresenca.erro);
  }

  const id = candidatoId || gerarIdSeguro('cand');
  const agora = agoraISO();

  const payload = limparUndefined({
    editalCodigo: dados.editalCodigo.trim().slice(0, 160),
    inscricao: dados.inscricao?.trim().slice(0, 40),
    nome: dados.nome.trim().slice(0, 180),
    cpf: cpfLimpo,
    cpfMascarado: mascararCPF(cpfLimpo),
    rg: dados.rg?.trim().slice(0, 30),
    dataNascimento: dados.dataNascimento?.trim().slice(0, 10),
    sexo: dados.sexo?.trim().slice(0, 20),
    email: dados.email?.trim().slice(0, 180),
    telefone: dados.telefone?.trim().slice(0, 40),
    endereco: dados.endereco?.trim().slice(0, 300),
    cargoId: dados.cargoId?.trim().slice(0, 128),
    cargoNome: dados.cargoNome.trim().slice(0, 180),
    posicaoAmpla: dados.posicaoAmpla,
    posicaoCotaRacial: dados.posicaoCotaRacial,
    posicaoPcd: dados.posicaoPcd,
    notaFinal: dados.notaFinal,
    status: dados.status,
    convocado: dados.convocado,
    compareceu: dados.compareceu,
    naoCompareceu: dados.naoCompareceu,
    documentacaoOk: dados.documentacaoOk,
    exameMedicoOk: dados.exameMedicoOk,
    tipoConvocacao: dados.tipoConvocacao,
    processoSolicitacao: dados.processoSolicitacao?.trim().slice(0, 80),
    processoAdmissao: dados.processoAdmissao?.trim().slice(0, 80),
    seiNup: dados.seiNup?.trim().slice(0, 60),
    secretariaDestino: dados.secretariaDestino?.trim().slice(0, 160),
    numeracaoConvocacao: dados.numeracaoConvocacao?.trim().slice(0, 60),
    eventoComparecimento: dados.eventoComparecimento?.trim().slice(0, 120),
    nomeMae: dados.nomeMae?.trim().slice(0, 180),
    escolaridade: dados.escolaridade?.trim().slice(0, 120),
    contaBanco: dados.contaBanco?.trim().slice(0, 80),
    cid: dados.cid?.trim().slice(0, 60),
    observacoes: dados.observacoes?.trim().slice(0, 2000),
    fotoArquivo: dados.fotoArquivo !== undefined ? dados.fotoArquivo.trim().slice(0, 260) : undefined,
    fotoDocFrente: dados.fotoDocFrente !== undefined ? dados.fotoDocFrente.trim().slice(0, 260) : undefined,
    fotoDocVerso: dados.fotoDocVerso !== undefined ? dados.fotoDocVerso.trim().slice(0, 260) : undefined,
    desistenciaData: dados.desistenciaData !== undefined ? dados.desistenciaData.trim().slice(0, 10) : undefined,
    desistenciaMomento: dados.desistenciaMomento,
    desistenciaForma: dados.desistenciaForma,
    desistenciaMotivo: dados.desistenciaMotivo !== undefined ? dados.desistenciaMotivo.trim().slice(0, 500) : undefined,
    desistenciaTermoAssinado: dados.desistenciaTermoAssinado,
    desistenciaMemorandoNumero:
      dados.desistenciaMemorandoNumero !== undefined
        ? dados.desistenciaMemorandoNumero.trim().slice(0, 80)
        : undefined,
    desistenciaProcessoNumero:
      dados.desistenciaProcessoNumero !== undefined
        ? dados.desistenciaProcessoNumero.trim().slice(0, 80)
        : undefined,
    desistenciaDecretoNumero:
      dados.desistenciaDecretoNumero !== undefined
        ? dados.desistenciaDecretoNumero.trim().slice(0, 80)
        : undefined,
    desistenciaDecretoData:
      dados.desistenciaDecretoData !== undefined
        ? dados.desistenciaDecretoData.trim().slice(0, 10)
        : undefined,
    desistenciaDecretoDiarioOficial:
      dados.desistenciaDecretoDiarioOficial !== undefined
        ? dados.desistenciaDecretoDiarioOficial.trim().slice(0, 120)
        : undefined,
    portariaNomeacaoNumero:
      dados.portariaNomeacaoNumero !== undefined
        ? dados.portariaNomeacaoNumero.trim().slice(0, 80)
        : undefined,
    portariaNomeacaoData:
      dados.portariaNomeacaoData !== undefined
        ? dados.portariaNomeacaoData.trim().slice(0, 10)
        : undefined,
    outrosDocumentosRef:
      dados.outrosDocumentosRef !== undefined
        ? dados.outrosDocumentosRef.trim().slice(0, 600)
        : undefined,
    updatedAt: agora,
    ...(candidatoId ? {} : { createdBy: user.uid, createdAt: agora }),
  });

  await gasUpsertRecord('candidatos', id, payload, Boolean(candidatoId));

  patchCandidatoInCache(
    id,
    payload as Partial<Candidato>,
    candidatoId
      ? undefined
      : ({ id, ...(payload as Omit<Candidato, 'id'>), createdBy: user.uid } as Candidato)
  );
  await registrarAuditoriaLGPD({
    acao: candidatoId ? 'atualizar' : 'criar',
    entidade: 'candidatos',
    entidadeId: id,
    resumo: `${candidatoId ? 'Atualizado' : 'Cadastrado'} candidato ${dados.nome} (${dados.cargoNome})`,
  });
  return id;
}

export interface AtualizacaoConvocacaoInput {
  nome?: string;
  dataNascimento?: string;
  editalCodigo?: string;
  cargoNome?: string;
  inscricao?: string;
  posicaoAmpla?: number | null;
  posicaoCotaRacial?: number | null;
  posicaoPcd?: number | null;
  notaFinal?: number | null;
  status: Candidato['status'];
  convocado: boolean;
  compareceu: boolean;
  naoCompareceu: boolean;
  documentacaoOk: boolean;
  exameMedicoOk: boolean;
  tipoConvocacao: Candidato['tipoConvocacao'];
  eventoComparecimento: string;
  secretariaDestino: string;
  seiNup: string;
  processoSolicitacao: string;
  numeracaoConvocacao: string;
  telefone: string;
  email: string;
  observacoes: string;
  fotoArquivo?: string;
  fotoDocFrente?: string;
  fotoDocVerso?: string;
}

export async function atualizarDadosConvocacaoCandidato(params: {
  candidatoId: string;
  candidatoNome: string;
  dados: AtualizacaoConvocacaoInput;
}): Promise<Partial<Candidato>> {
  exigirUsuarioAutenticado();
  const checkPresenca = validarExclusividadePresenca({
    naoCompareceu: params.dados.naoCompareceu,
    compareceu: params.dados.compareceu,
    documentacaoOk: params.dados.documentacaoOk,
  });
  if (!checkPresenca.valido) {
    throw new Error(checkPresenca.erro);
  }

  const nomeEditado = params.dados.nome?.trim();
  if (params.dados.nome !== undefined && (!nomeEditado || nomeEditado.length < 2)) {
    throw new Error('O nome do candidato deve conter ao menos 2 caracteres.');
  }

  const editalEditado = params.dados.editalCodigo?.trim();
  if (params.dados.editalCodigo !== undefined && !editalEditado) {
    throw new Error('Informe o código do Edital / Concurso.');
  }

  const cargoEditado = params.dados.cargoNome?.trim();
  if (params.dados.cargoNome !== undefined && (!cargoEditado || cargoEditado.length < 2)) {
    throw new Error('O nome do cargo deve conter ao menos 2 caracteres.');
  }

  const patch: Partial<Candidato> = {
    status: params.dados.status,
    convocado: params.dados.convocado,
    compareceu: params.dados.compareceu,
    naoCompareceu: params.dados.naoCompareceu,
    documentacaoOk: params.dados.documentacaoOk,
    exameMedicoOk: params.dados.exameMedicoOk,
    tipoConvocacao: params.dados.tipoConvocacao,
    eventoComparecimento: params.dados.eventoComparecimento.trim().slice(0, 120),
    secretariaDestino: params.dados.secretariaDestino.trim().slice(0, 160),
    seiNup: params.dados.seiNup.trim().slice(0, 60),
    processoSolicitacao: params.dados.processoSolicitacao.trim().slice(0, 80),
    numeracaoConvocacao: params.dados.numeracaoConvocacao.trim().slice(0, 60),
    telefone: params.dados.telefone.trim().slice(0, 40),
    email: params.dados.email.trim().slice(0, 180),
    observacoes: params.dados.observacoes.trim().slice(0, 2000),
  };

  const payloadGas: Record<string, unknown> = {
    ...patch,
    updatedAt: agoraISO(),
  };

  if (nomeEditado) {
    patch.nome = nomeEditado.slice(0, 180);
    payloadGas.nome = patch.nome;
  }
  if (editalEditado) {
    patch.editalCodigo = editalEditado.slice(0, 160);
    payloadGas.editalCodigo = patch.editalCodigo;
  }
  if (cargoEditado) {
    patch.cargoNome = cargoEditado.slice(0, 180);
    payloadGas.cargoNome = patch.cargoNome;
  }
  if (params.dados.inscricao !== undefined) {
    patch.inscricao = params.dados.inscricao.trim().slice(0, 40);
    payloadGas.inscricao = patch.inscricao;
  }
  if (params.dados.dataNascimento !== undefined) {
    patch.dataNascimento = params.dados.dataNascimento.trim().slice(0, 20);
    payloadGas.dataNascimento = patch.dataNascimento;
  }
  if (params.dados.fotoArquivo !== undefined) {
    patch.fotoArquivo = params.dados.fotoArquivo.trim().slice(0, 260);
    payloadGas.fotoArquivo = patch.fotoArquivo;
  }
  if (params.dados.fotoDocFrente !== undefined) {
    patch.fotoDocFrente = params.dados.fotoDocFrente.trim().slice(0, 260);
    payloadGas.fotoDocFrente = patch.fotoDocFrente;
  }
  if (params.dados.fotoDocVerso !== undefined) {
    patch.fotoDocVerso = params.dados.fotoDocVerso.trim().slice(0, 260);
    payloadGas.fotoDocVerso = patch.fotoDocVerso;
  }

  const aplicarIntOpcional = (
    campo: 'posicaoAmpla' | 'posicaoCotaRacial' | 'posicaoPcd',
    valor: number | null | undefined
  ) => {
    if (valor === undefined) return;
    if (valor === null || !Number.isFinite(valor) || valor <= 0) {
      patch[campo] = undefined;
      payloadGas[campo] = null;
    } else {
      const limpo = Math.max(0, Math.min(1000000, Math.round(valor)));
      patch[campo] = limpo;
      payloadGas[campo] = limpo;
    }
  };

  aplicarIntOpcional('posicaoAmpla', params.dados.posicaoAmpla);
  aplicarIntOpcional('posicaoCotaRacial', params.dados.posicaoCotaRacial);
  aplicarIntOpcional('posicaoPcd', params.dados.posicaoPcd);

  if (params.dados.notaFinal !== undefined) {
    if (
      params.dados.notaFinal === null ||
      !Number.isFinite(params.dados.notaFinal) ||
      params.dados.notaFinal < 0
    ) {
      patch.notaFinal = undefined;
      payloadGas.notaFinal = null;
    } else {
      const limpo = Math.max(0, Math.min(10000, arredondar2(params.dados.notaFinal)));
      patch.notaFinal = limpo;
      payloadGas.notaFinal = limpo;
    }
  }

  await gasUpsertRecord('candidatos', params.candidatoId, payloadGas, true);
  patchCandidatoInCache(params.candidatoId, patch);
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: params.candidatoId,
    resumo: `Editado cadastro/convocação no mapa de vagas para ${patch.nome || params.candidatoNome} (${patch.status})`,
  });
  return patch;
}

export async function registrarDocumentacaoCentralCandidato(params: {
  candidato: Candidato;
  documentosIds: string[];
  documentosTitulos: string[];
  marcarAptoPosse: boolean;
}): Promise<Partial<Candidato>> {
  exigirUsuarioAutenticado();
  const { candidato, documentosIds, documentosTitulos, marcarAptoPosse } = params;
  if (!candidato.id) {
    throw new Error('Candidato sem identificador válido.');
  }

  const idsUnicos = Array.from(new Set(documentosIds.filter(Boolean)));
  const titulosUnicos = Array.from(new Set(documentosTitulos.filter(Boolean)));
  const nowIso = agoraISO();
  const dataHojeBr = new Date().toLocaleDateString('pt-BR');

  const jaEmpossado = candidato.status === 'empossado';
  const novoStatus: Candidato['status'] = marcarAptoPosse
    ? jaEmpossado
      ? 'empossado'
      : 'apto_posse'
    : candidato.status;
  const novoCompareceu = marcarAptoPosse ? true : candidato.compareceu;
  const novoNaoCompareceu = marcarAptoPosse ? false : candidato.naoCompareceu;
  const novoDocOk = marcarAptoPosse ? true : candidato.documentacaoOk;

  const checkPresenca = validarExclusividadePresenca({
    naoCompareceu: novoNaoCompareceu,
    compareceu: novoCompareceu,
    documentacaoOk: novoDocOk,
  });
  if (!checkPresenca.valido) {
    throw new Error(checkPresenca.erro);
  }

  const resumoDocs =
    titulosUnicos.length > 0 ? titulosUnicos.join(', ') : 'Documentação conferida';
  const linhaObs = marcarAptoPosse
    ? `[${dataHojeBr}] Doc OK (Central de Documentos — Apto para posse): ${resumoDocs}.`
    : `[${dataHojeBr}] Documentos produzidos (Central de Documentos): ${resumoDocs}.`;

  const obsAtual = (candidato.observacoes || '').trim();
  const novaObs = (obsAtual ? `${obsAtual}\n${linhaObs}` : linhaObs).slice(0, 1980);

  const patch: Partial<Candidato> = {
    status: novoStatus,
    compareceu: novoCompareceu,
    naoCompareceu: novoNaoCompareceu,
    documentacaoOk: novoDocOk,
    documentosProduzidos: idsUnicos,
    documentosProduzidosEm: nowIso,
    observacoes: novaObs,
    updatedAt: nowIso,
  };

  await gasUpsertRecord(
    'candidatos',
    candidato.id,
    patch as unknown as Record<string, unknown>,
    true
  );
  patchCandidatoInCache(candidato.id, patch);

  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'candidatos',
    entidadeId: candidato.id,
    resumo: marcarAptoPosse
      ? `Doc OK confirmado via Central de Documentos para ${candidato.nome} (${idsUnicos.length} doc(s)) — status: ${novoStatus}.`
      : `Lista de documentos produzidos salva para ${candidato.nome} (${idsUnicos.length} doc(s)).`,
  });

  return patch;
}

export async function emitirDocumentoComVinculoCandidato(params: {
  documento: Omit<DocumentoRH, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  candidato?: Candidato;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const docId = gerarIdSeguro('docrh');
  const agora = agoraISO();

  const ops: GasBatchOperation[] = [
    {
      colecao: 'documentos_rh',
      id: docId,
      merge: false,
      record: limparUndefined({
        ...params.documento,
        createdBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      }),
    },
  ];

  const ehConv = Boolean(
    params.candidato?.id && ehTipoDocumentoConvocacao(params.documento.tipoDocumento)
  );
  if (ehConv && params.candidato?.id) {
    const temporaria = ehConvocacaoTemporaria(params.documento.tipoDocumento);
    ops.push({
      colecao: 'candidatos',
      id: params.candidato.id,
      merge: true,
      record: limparUndefined({
        convocado: true,
        status: 'convocado',
        tipoConvocacao: temporaria ? 'temporaria' : 'efetiva',
        processoSolicitacao: params.documento.processoSolicitacao || params.documento.seiNup,
        seiNup: params.documento.seiNup,
        secretariaDestino: params.documento.secretaria,
        numeracaoConvocacao: params.documento.numero
          ? `${params.documento.numero}/${params.documento.ano}`
          : undefined,
        eventoComparecimento: params.documento.eventoComparecimento,
        updatedAt: agora,
      }),
    });
  }

  await gasBatchUpsert(ops);
  invalidateRepoCache('documentos_rh');

  if (ehConv && params.candidato?.id) {
    const temporaria = ehConvocacaoTemporaria(params.documento.tipoDocumento);
    patchCandidatoInCache(params.candidato.id, {
      convocado: true,
      status: 'convocado',
      tipoConvocacao: temporaria ? 'temporaria' : 'efetiva',
      processoSolicitacao: params.documento.processoSolicitacao || params.documento.seiNup,
      seiNup: params.documento.seiNup,
      secretariaDestino: params.documento.secretaria,
      numeracaoConvocacao: params.documento.numero
        ? `${params.documento.numero}/${params.documento.ano}`
        : undefined,
      eventoComparecimento: params.documento.eventoComparecimento,
    });
  }

  await registrarAuditoriaLGPD({
    acao: 'criar',
    entidade: 'documentos_rh',
    entidadeId: docId,
    resumo: `Emitido ${params.documento.tipoDocumento} (${params.documento.assunto})`,
  });
  return docId;
}

export async function listarDocumentosRH(max = 200, forceRefresh = false): Promise<DocumentoRH[]> {
  return getCachedOrFetch(
    `documentos_rh:${max}`,
    TTL_PADRAO_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<DocumentoRH>('documentos_rh');
      return lista
        .sort((a, b) => (b.dataEmissao || '').localeCompare(a.dataEmissao || ''))
        .slice(0, max);
    },
    forceRefresh
  );
}

export async function vincularProtocoloDocsPmrcDocumento(
  documentoId: string,
  protocolo: string
): Promise<void> {
  exigirUsuarioAutenticado();
  await gasUpsertRecord(
    'documentos_rh',
    documentoId,
    {
      externalDocId: protocolo.trim().slice(0, 128),
      updatedAt: agoraISO(),
    },
    true
  );
  invalidateRepoCache('documentos_rh');
}

export async function empossarCandidatoComPonteSGEP(params: {
  candidato: Candidato;
  matricula?: string;
  regimeJuridico: 'estatutario' | 'temporario' | 'comissionado';
  dataNomeacao?: string;
  dataPosse: string;
  dataExercicio: string;
  secretaria: string;
  seiNup?: string;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  if (!params.candidato.id) {
    throw new Error('Candidato inválido para posse.');
  }

  const admissaoId = gerarIdSeguro('adm');
  const agora = agoraISO();
  const fimProbatorio =
    params.regimeJuridico === 'estatutario'
      ? calcularFimEstagioProbatorio(params.dataExercicio)
      : undefined;

  const ops: GasBatchOperation[] = [
    {
      colecao: 'candidatos',
      id: params.candidato.id,
      merge: true,
      record: {
        status: 'empossado',
        compareceu: true,
        naoCompareceu: false,
        documentacaoOk: true,
        updatedAt: agora,
      },
    },
    {
      colecao: 'servidores_admissoes',
      id: admissaoId,
      merge: false,
      record: limparUndefined({
        candidatoId: params.candidato.id,
        nome: params.candidato.nome,
        cpf: params.candidato.cpf,
        cpfMascarado: params.candidato.cpfMascarado,
        matricula: params.matricula?.trim().slice(0, 40),
        cargoId: params.candidato.cargoId,
        cargoNome: params.candidato.cargoNome,
        secretaria: params.secretaria.trim().slice(0, 160),
        editalCodigo: params.candidato.editalCodigo,
        regimeJuridico: params.regimeJuridico,
        dataNomeacao: params.dataNomeacao,
        dataPosse: params.dataPosse,
        dataExercicio: params.dataExercicio,
        estagioProbatorioFimPrevisto: fimProbatorio,
        estagioProbatorioStatus:
          params.regimeJuridico === 'estatutario' ? 'pendente_integracao' : 'nao_aplicavel',
        seiNup: params.seiNup?.trim().slice(0, 60) || params.candidato.seiNup,
        createdBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      }),
    },
  ];

  await gasBatchUpsert(ops);

  if (params.candidato.cargoId) {
    await gasIncrementField('cargos_vagas', params.candidato.cargoId, 'vagasOcupadas', 1);
  }

  patchCandidatoInCache(params.candidato.id, {
    status: 'empossado',
    compareceu: true,
    naoCompareceu: false,
    documentacaoOk: true,
  });
  invalidateRepoCache('cargos_vagas', 'servidores_admissoes');
  await registrarAuditoriaLGPD({
    acao: 'integrar_sgep',
    entidade: 'servidores_admissoes',
    entidadeId: admissaoId,
    resumo: `Posse registrada para ${params.candidato.nome} (${params.candidato.cargoNome}) — ponte SGEP criada`,
  });
  return admissaoId;
}

export async function listarServidoresAdmissoes(
  max = 200,
  forceRefresh = false
): Promise<ServidorAdmissao[]> {
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<ServidorAdmissao>('servidores_admissoes', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `servidores_admissoes:${max}`,
    TTL_PADRAO_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<ServidorAdmissao>('servidores_admissoes');
      return lista
        .sort((a, b) => (b.dataExercicio || '').localeCompare(a.dataExercicio || ''))
        .slice(0, max);
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max }
  );
}

// =============================================================================
// 5. ESTÁGIOS (CIEE): ESTAGIÁRIOS, CONTRATOS, TUTORES, OPORTUNIDADES E FOLHA
// =============================================================================

export async function listarEstagiarios(max = 5000, forceRefresh = false): Promise<Estagiario[]> {
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<Estagiario>('estagiarios', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `estagiarios:${max}`,
    TTL_PADRAO_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<Estagiario>('estagiarios');
      return lista.sort((a, b) => (a.nome || '').localeCompare(b.nome || '')).slice(0, max);
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max }
  );
}

export async function salvarEstagiario(
  dados: Omit<Estagiario, 'id' | 'cpfMascarado' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  estagiarioId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const cpfLimpo = limparDocumento(dados.cpf);
  if (!validarCPF(cpfLimpo)) {
    throw new Error('CPF do estagiário inválido.');
  }
  const id = estagiarioId || gerarIdSeguro('est');
  const agora = agoraISO();

  const payload = limparUndefined({
    nome: dados.nome.trim().slice(0, 180),
    cpf: cpfLimpo,
    cpfMascarado: mascararCPF(cpfLimpo),
    rg: dados.rg?.trim().slice(0, 30),
    dataNascimento: dados.dataNascimento?.trim().slice(0, 10),
    sexo: dados.sexo?.trim().slice(0, 30),
    pcd: Boolean(dados.pcd),
    email: dados.email?.trim().slice(0, 180),
    telefone: dados.telefone?.trim().slice(0, 40),
    endereco: dados.endereco?.trim().slice(0, 300),
    curso: dados.curso?.trim().slice(0, 160),
    instituicaoEnsino: dados.instituicaoEnsino?.trim().slice(0, 180),
    nivel: dados.nivel,
    secretaria: dados.secretaria.trim().slice(0, 160),
    setor: dados.setor?.trim().slice(0, 160),
    tutorId: dados.tutorId?.trim().slice(0, 128),
    tutorNome: dados.tutorNome?.trim().slice(0, 160),
    tipoRemuneracao: dados.tipoRemuneracao,
    status: dados.status,
    mesesAcumuladosCnpj: arredondar2(Math.max(0, dados.mesesAcumuladosCnpj)),
    ultimaFolhaPonto: dados.ultimaFolhaPonto?.trim().slice(0, 10),
    seiNup: dados.seiNup?.trim().slice(0, 60),
    matriculaFolha: dados.matriculaFolha?.trim().slice(0, 40),
    inscricaoCiee: dados.inscricaoCiee?.trim().slice(0, 60),
    contaBanco: dados.contaBanco?.trim().slice(0, 80),
    periodo: dados.periodo?.trim().slice(0, 60),
    turno: dados.turno?.trim().slice(0, 40),
    fotoEstagiario: dados.fotoEstagiario?.trim().slice(0, 260),
    observacoes: dados.observacoes?.trim().slice(0, 2000),
    updatedAt: agora,
    ...(estagiarioId ? {} : { createdBy: user.uid, createdAt: agora }),
  });

  await gasUpsertRecord('estagiarios', id, payload, Boolean(estagiarioId));
  invalidateRepoCache('estagiarios');
  await registrarAuditoriaLGPD({
    acao: estagiarioId ? 'atualizar' : 'criar',
    entidade: 'estagiarios',
    entidadeId: id,
    resumo: `${estagiarioId ? 'Atualizado' : 'Cadastrado'} estagiário ${dados.nome} (${dados.secretaria})`,
  });
  return id;
}

export async function atualizarFotoEstagiario(
  estagiarioId: string,
  fotoEstagiario: string,
  nomeEstagiario?: string
): Promise<void> {
  exigirUsuarioAutenticado();
  if (!estagiarioId) throw new Error('Estagiário inválido para atualizar referência de foto.');
  const nomeLimpo = fotoEstagiario.trim().slice(0, 260);
  await gasUpsertRecord(
    'estagiarios',
    estagiarioId,
    {
      fotoEstagiario: nomeLimpo,
      updatedAt: agoraISO(),
    },
    true
  );
  invalidateRepoCache('estagiarios');
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'estagiarios',
    entidadeId: estagiarioId,
    resumo: nomeLimpo
      ? `Foto vinculada no Drive (${nomeLimpo}) para estagiário ${nomeEstagiario || estagiarioId}`
      : `Referência de foto removida do cadastro do estagiário ${nomeEstagiario || estagiarioId}`,
  });
}

export async function listarTodosContratosEstagio(
  forceRefresh = false
): Promise<ContratoEstagio[]> {
  const todos = await getCachedOrFetch<ContratoEstagio[]>(
    'estagiarios_contratos:all',
    TTL_PADRAO_MS,
    async () => lerColecaoGasComFallbackOffline<ContratoEstagio>('contratos_estagio'),
    forceRefresh
  );
  return [...todos].sort((a, b) => (b.dataFinal || '').localeCompare(a.dataFinal || ''));
}

export async function listarContratosEstagiario(
  estagiarioId: string,
  forceRefresh = false
): Promise<ContratoEstagio[]> {
  const todos = await listarTodosContratosEstagio(forceRefresh);
  return todos
    .filter((c) => c.estagiarioId === estagiarioId)
    .sort((a, b) => (b.dataFinal || '').localeCompare(a.dataFinal || ''));
}

export async function salvarContratoEstagioERecalcular(
  estagiarioId: string,
  dados: Omit<ContratoEstagio, 'id' | 'estagiarioId' | 'prazoMeses' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  contratoId?: string
): Promise<{ contratoId: string; mesesAcumulados: number }> {
  const user = exigirUsuarioAutenticado();
  const id = contratoId || gerarIdSeguro('ctr');
  const agora = agoraISO();
  const prazoMeses = calcularPrazoMesesContrato(dados.dataInicio, dados.dataFinal);

  const payload = limparUndefined({
    estagiarioId,
    numeroContrato: dados.numeroContrato.trim().slice(0, 60),
    tipoContrato: dados.tipoContrato,
    dataInicio: dados.dataInicio,
    dataFinal: dados.dataFinal,
    prazoMeses,
    cargaHorariaDiaria: dados.cargaHorariaDiaria,
    valorBolsa: arredondar2(dados.valorBolsa),
    valorTransporte: arredondar2(dados.valorTransporte),
    valorTaxaCiee: arredondar2(dados.valorTaxaCiee),
    regime: dados.regime,
    ativo: dados.ativo,
    seiNup: dados.seiNup?.trim().slice(0, 60),
    updatedAt: agora,
    ...(contratoId ? {} : { createdBy: user.uid, createdAt: agora }),
  });

  await gasUpsertRecord('contratos_estagio', id, payload, Boolean(contratoId));

  const todosContratos = await listarContratosEstagiario(estagiarioId, true);
  const mesesAcumulados = calcularMesesAcumuladosContratos(todosContratos, 0);
  await gasUpsertRecord(
    'estagiarios',
    estagiarioId,
    { mesesAcumuladosCnpj: mesesAcumulados, updatedAt: agoraISO() },
    true
  );
  invalidateRepoCache('estagiarios', 'estagiarios_contratos');

  await registrarAuditoriaLGPD({
    acao: contratoId ? 'atualizar' : 'criar',
    entidade: 'contratos_estagio',
    entidadeId: id,
    resumo: `Contrato ${dados.numeroContrato} (${prazoMeses}m) — acumulado CNPJ: ${mesesAcumulados}m`,
  });
  return { contratoId: id, mesesAcumulados };
}

export async function excluirContratoEstagioERecalcular(
  estagiarioId: string,
  contratoId: string
): Promise<{ mesesAcumulados: number }> {
  exigirUsuarioAutenticado();
  await gasDeleteRecord('contratos_estagio', contratoId);

  const restantes = (await listarContratosEstagiario(estagiarioId, true)).filter(
    (c) => c.id !== contratoId
  );
  const mesesAcumulados = calcularMesesAcumuladosContratos(restantes, 0);
  await gasUpsertRecord(
    'estagiarios',
    estagiarioId,
    { mesesAcumuladosCnpj: mesesAcumulados, updatedAt: agoraISO() },
    true
  );
  invalidateRepoCache('estagiarios', 'estagiarios_contratos');

  await registrarAuditoriaLGPD({
    acao: 'excluir',
    entidade: 'contratos_estagio',
    entidadeId: contratoId,
    resumo: `Removido contrato de estágio — acumulado CNPJ recalculado para ${mesesAcumulados}m`,
  });
  return { mesesAcumulados };
}

/**
 * Recalcula e persiste na planilha o prazo efetivo de cada contrato (a partir de dataInicio/dataFinal)
 * e a soma total `mesesAcumuladosCnpj` de todos os estagiários com contratos anotados.
 */
export async function sincronizarTetoEstagiariosComContratos(
  estagiarios: Estagiario[],
  contratos: ContratoEstagio[]
): Promise<{ estagiariosAtualizados: number; contratosAtualizados: number }> {
  exigirUsuarioAutenticado();
  const agora = agoraISO();
  const ops: GasBatchOperation[] = [];
  let contratosAtualizados = 0;
  let estagiariosAtualizados = 0;

  const porEstagiario = new Map<string, ContratoEstagio[]>();
  for (const c of contratos) {
    if (!c.estagiarioId) continue;
    const arr = porEstagiario.get(c.estagiarioId) ?? [];
    arr.push(c);
    porEstagiario.set(c.estagiarioId, arr);

    if (c.id && c.dataInicio && c.dataFinal) {
      const prazoEfetivo = calcularPrazoEfetivoContrato(c);
      if (Math.abs(prazoEfetivo - Number(c.prazoMeses || 0)) >= 0.01) {
        ops.push({
          colecao: 'contratos_estagio',
          id: c.id,
          merge: true,
          record: { prazoMeses: prazoEfetivo, updatedAt: agora },
        });
        contratosAtualizados++;
      }
    }
  }

  for (const est of estagiarios) {
    if (!est.id) continue;
    const lista = porEstagiario.get(est.id);
    if (!lista || lista.length === 0) continue;
    const totalReal = calcularMesesAcumuladosContratos(lista, est.mesesAcumuladosCnpj);
    if (Math.abs(totalReal - Number(est.mesesAcumuladosCnpj || 0)) >= 0.01) {
      ops.push({
        colecao: 'estagiarios',
        id: est.id,
        merge: true,
        record: { mesesAcumuladosCnpj: totalReal, updatedAt: agora },
      });
      estagiariosAtualizados++;
    }
  }

  if (ops.length > 0) {
    const CHUNK = 80;
    for (let i = 0; i < ops.length; i += CHUNK) {
      await gasBatchUpsert(ops.slice(i, i + CHUNK));
    }
    invalidateRepoCache('estagiarios', 'estagiarios_contratos');
    await registrarAuditoriaLGPD({
      acao: 'atualizar',
      entidade: 'estagiarios',
      entidadeId: 'recalculo_teto_24m',
      resumo: `Sincronizado Teto 24M por contrato: ${estagiariosAtualizados} estagiário(s) e ${contratosAtualizados} contrato(s) atualizados`,
    });
  }

  return { estagiariosAtualizados, contratosAtualizados };
}

/**
 * Aplica em lote o saneamento canônico de Estagiários, Tutores e Contratos na Planilha Google:
 * corrige Secretarias falsamente marcadas como "Administração", padroniza nomes de Secretarias,
 * vincula `tutorId` + `tutorNome` oficiais, normaliza `status`/`tipoRemuneracao` e sincroniza Teto 24M.
 */
export async function aplicarSaneamentoEstagiosEmLote(
  reconciliacao: ResultadoReconciliacaoEstagios
): Promise<{
  estagiariosAtualizados: number;
  tutoresAtualizados: number;
  contratosAtualizados: number;
}> {
  exigirUsuarioAutenticado();
  const agora = agoraISO();
  const ops: GasBatchOperation[] = [];

  for (const p of reconciliacao.patchesTutores) {
    ops.push({
      colecao: 'tutores',
      id: p.id,
      merge: true,
      record: limparUndefined({ ...p.campos, updatedAt: agora }),
    });
  }

  for (const p of reconciliacao.patchesContratos) {
    ops.push({
      colecao: 'contratos_estagio',
      id: p.id,
      merge: true,
      record: limparUndefined({ ...p.campos, updatedAt: agora }),
    });
  }

  for (const p of reconciliacao.patchesEstagiarios) {
    ops.push({
      colecao: 'estagiarios',
      id: p.id,
      merge: true,
      record: limparUndefined({ ...p.campos, updatedAt: agora }),
    });
  }

  if (ops.length > 0) {
    const CHUNK = 80;
    for (let i = 0; i < ops.length; i += CHUNK) {
      await gasBatchUpsert(ops.slice(i, i + CHUNK));
    }
    invalidateRepoCache('estagiarios', 'tutores', 'estagiarios_contratos');
    await registrarAuditoriaLGPD({
      acao: 'atualizar',
      entidade: 'estagiarios',
      entidadeId: 'saneamento_estagios',
      resumo: `Saneamento canônico Estágios: ${reconciliacao.patchesEstagiarios.length} estagiário(s), ${reconciliacao.patchesTutores.length} tutor(es) e ${reconciliacao.patchesContratos.length} contrato(s) corrigidos.`,
    });
  }

  return {
    estagiariosAtualizados: reconciliacao.patchesEstagiarios.length,
    tutoresAtualizados: reconciliacao.patchesTutores.length,
    contratosAtualizados: reconciliacao.patchesContratos.length,
  };
}

export async function listarTutores(max = 1000, forceRefresh = false): Promise<TutorEstagio[]> {
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<TutorEstagio>('tutores', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `tutores:${max}`,
    TTL_MEDIO_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<TutorEstagio>('tutores');
      return lista.sort((a, b) => (a.nome || '').localeCompare(b.nome || '')).slice(0, max);
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max }
  );
}

export async function salvarTutor(
  dados: Omit<TutorEstagio, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  tutorId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = tutorId || gerarIdSeguro('tut');
  const agora = agoraISO();
  const cpfDigits = limparDocumento(dados.cpf || '');
  const cpfNormalizado = cpfDigits.length >= 10 ? cpfDigits.padStart(11, '0').slice(0, 11) : '';
  const payload = limparUndefined({
    codigoLegado: dados.codigoLegado?.trim().slice(0, 40),
    nome: dados.nome.trim().slice(0, 160),
    cpf: cpfNormalizado || undefined,
    cpfMascarado: cpfNormalizado ? mascararCPF(cpfNormalizado) : undefined,
    matricula: dados.matricula?.trim().slice(0, 40),
    cargo: dados.cargo?.trim().slice(0, 140),
    formacao: dados.formacao?.trim().slice(0, 160),
    registroConselho: dados.registroConselho?.trim().slice(0, 60),
    secretaria: resolverSecretariaCanonica({
      secretariaRaw: dados.secretaria,
      setorRaw: dados.setor,
    }).secretariaEfetiva.slice(0, 160),
    setor: dados.setor?.trim().slice(0, 180),
    email: dados.email?.trim().slice(0, 180),
    telefone: dados.telefone?.trim().slice(0, 40),
    atividades1: dados.atividades1?.trim().slice(0, 500),
    atividades2: dados.atividades2?.trim().slice(0, 500),
    atividades3: dados.atividades3?.trim().slice(0, 500),
    observacoes: dados.observacoes?.trim().slice(0, 1000),
    ativo: dados.ativo,
    updatedAt: agora,
    ...(tutorId ? {} : { createdBy: user.uid, createdAt: agora }),
  });
  await gasUpsertRecord('tutores', id, payload, Boolean(tutorId));
  invalidateRepoCache('tutores');
  await registrarAuditoriaLGPD({
    acao: tutorId ? 'atualizar' : 'criar',
    entidade: 'tutores',
    entidadeId: id,
    resumo: `${tutorId ? 'Atualizado' : 'Cadastrado'} tutor ${dados.nome} (${dados.secretaria})`,
  });
  return id;
}

export async function salvarTutoresEmLote(
  itens: Array<{
    id?: string;
    merge?: boolean;
    dados: Omit<TutorEstagio, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  }>
): Promise<Array<{ id: string; nome: string; cpf?: string }>> {
  const user = exigirUsuarioAutenticado();
  if (itens.length === 0) return [];
  const agora = agoraISO();
  const resultados: Array<{ id: string; nome: string; cpf?: string }> = [];
  const ops: GasBatchOperation[] = [];

  for (const item of itens) {
    const id = item.id?.trim() || gerarIdSeguro('tut');
    const cpfDigits = limparDocumento(item.dados.cpf || '');
    const cpfNormalizado = cpfDigits.length >= 10 ? cpfDigits.padStart(11, '0').slice(0, 11) : '';
    const record = limparUndefined({
      codigoLegado: item.dados.codigoLegado?.trim().slice(0, 40),
      nome: item.dados.nome.trim().slice(0, 160),
      cpf: cpfNormalizado || undefined,
      cpfMascarado: cpfNormalizado ? mascararCPF(cpfNormalizado) : undefined,
      matricula: item.dados.matricula?.trim().slice(0, 40),
      cargo: item.dados.cargo?.trim().slice(0, 140),
      formacao: item.dados.formacao?.trim().slice(0, 160),
      registroConselho: item.dados.registroConselho?.trim().slice(0, 60),
      secretaria: resolverSecretariaCanonica({
        secretariaRaw: item.dados.secretaria,
        setorRaw: item.dados.setor,
      }).secretariaEfetiva.slice(0, 160),
      setor: item.dados.setor?.trim().slice(0, 180),
      email: item.dados.email?.trim().slice(0, 180),
      telefone: item.dados.telefone?.trim().slice(0, 40),
      atividades1: item.dados.atividades1?.trim().slice(0, 500),
      atividades2: item.dados.atividades2?.trim().slice(0, 500),
      atividades3: item.dados.atividades3?.trim().slice(0, 500),
      observacoes: item.dados.observacoes?.trim().slice(0, 1000),
      ativo: item.dados.ativo,
      updatedAt: agora,
      ...(item.merge ? {} : { createdBy: user.uid, createdAt: agora }),
    });
    ops.push({
      colecao: 'tutores',
      id,
      record,
      merge: Boolean(item.merge),
    });
    resultados.push({ id, nome: item.dados.nome.trim(), cpf: cpfNormalizado || undefined });
  }

  const CHUNK_SIZE = 120;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    await gasBatchUpsert(ops.slice(i, i + CHUNK_SIZE));
  }

  invalidateRepoCache('tutores');
  await registrarAuditoriaLGPD({
    acao: 'importar_planilha',
    entidade: 'tutores',
    resumo: `Sincronização em lote de ${resultados.length} tutor(es) de estágio`,
  });
  return resultados;
}

export async function vincularTutorAEstagiario(
  estagiarioId: string,
  tutor: { id?: string; nome?: string } | null
): Promise<void> {
  exigirUsuarioAutenticado();
  await gasUpsertRecord(
    'estagiarios',
    estagiarioId,
    {
      tutorId: tutor?.id?.trim() || '',
      tutorNome: tutor?.nome?.trim() || '',
      updatedAt: agoraISO(),
    },
    true
  );
  invalidateRepoCache('estagiarios');
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'estagiarios',
    entidadeId: estagiarioId,
    resumo: tutor?.nome
      ? `Tutor vinculado: ${tutor.nome}`
      : 'Vínculo de tutor removido do estagiário',
  });
}

export async function vincularEstagiariosEmLote(
  vinculos: Array<{ estagiarioId: string; tutorId: string; tutorNome: string }>
): Promise<number> {
  exigirUsuarioAutenticado();
  const validos = vinculos.filter((v) => v.estagiarioId && v.tutorId && v.tutorNome);
  if (validos.length === 0) return 0;

  const agora = agoraISO();
  const ops: GasBatchOperation[] = validos.map((v) => ({
    colecao: 'estagiarios',
    id: v.estagiarioId,
    record: {
      tutorId: v.tutorId.trim(),
      tutorNome: v.tutorNome.trim(),
      updatedAt: agora,
    },
    merge: true,
  }));

  const CHUNK_SIZE = 120;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    await gasBatchUpsert(ops.slice(i, i + CHUNK_SIZE));
  }

  invalidateRepoCache('estagiarios');
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'estagiarios',
    resumo: `Vinculação automática em lote de ${validos.length} estagiário(s) aos respectivos tutores`,
  });
  return validos.length;
}

export async function listarOportunidadesEstagio(
  max = 100,
  forceRefresh = false
): Promise<OportunidadeEstagio[]> {
  return getCachedOrFetch(
    `oportunidades_estagio:${max}`,
    TTL_MEDIO_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<OportunidadeEstagio>(
        'oportunidades_estagio'
      );
      return lista.slice(0, max);
    },
    forceRefresh
  );
}

export async function listarFolhasEstagio(max = 48, forceRefresh = false): Promise<FolhaEstagio[]> {
  return getCachedOrFetch(
    `folhas_estagio:${max}`,
    TTL_PADRAO_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<FolhaEstagio>('folhas_estagio');
      return lista
        .sort((a, b) => (b.competencia || '').localeCompare(a.competencia || ''))
        .slice(0, max);
    },
    forceRefresh
  );
}

export async function criarOuAbrirFolhaEstagio(params: {
  ano: number;
  mes: number;
  formulaRegra?: FolhaEstagio['formulaRegra'];
  valorBolsaPadrao?: number;
  valorTransportePadrao?: number;
  valorTaxaCieePadrao?: number;
  seiNup?: string;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const competencia = `${params.ano}-${String(params.mes).padStart(2, '0')}`;
  const folhaId = `folha_${params.ano}_${String(params.mes).padStart(2, '0')}`;
  const existentes = await listarFolhasEstagio(120, false);
  if (existentes.some((f) => f.id === folhaId)) return folhaId;

  const agora = agoraISO();
  await gasUpsertRecord(
    'folhas_estagio',
    folhaId,
    limparUndefined({
      competencia,
      ano: params.ano,
      mes: params.mes,
      status: 'aberta',
      formulaRegra: params.formulaRegra || 'reformulada_recesso',
      valorBolsaPadrao: params.valorBolsaPadrao ?? PARAMETROS_ESTAGIO_PADRAO.valorBolsa,
      valorTransportePadrao:
        params.valorTransportePadrao ?? PARAMETROS_ESTAGIO_PADRAO.valorTransporte,
      valorTaxaCieePadrao: params.valorTaxaCieePadrao ?? PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee,
      totalEstagiarios: 0,
      totalLiquido: 0,
      totalTaxaCiee: 0,
      seiNup: params.seiNup?.trim().slice(0, 60),
      createdBy: user.uid,
      createdAt: agora,
      updatedAt: agora,
    }),
    false
  );

  invalidateRepoCache('folhas_estagio');
  await registrarAuditoriaLGPD({
    acao: 'criar',
    entidade: 'folhas_estagio',
    entidadeId: folhaId,
    resumo: `Aberta folha de estágio competência ${competencia}`,
  });
  return folhaId;
}

export async function listarLancamentosFolha(
  folhaId: string,
  forceRefresh = false
): Promise<LancamentoFolhaEstagio[]> {
  const todos = await getCachedOrFetch<LancamentoFolhaEstagio[]>(
    'folhas_lancamentos:all',
    TTL_PADRAO_MS,
    async () =>
      lerColecaoGasComFallbackOffline<LancamentoFolhaEstagio>('folhas_estagio_lancamentos'),
    forceRefresh
  );
  return todos
    .filter((l) => l.folhaId === folhaId)
    .sort((a, b) => (a.estagiarioNome || '').localeCompare(b.estagiarioNome || ''));
}

export interface InputLancamentoFolhaEstagio {
  lancamentoId?: string;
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
  foraDaFolha: boolean;
  conferido: boolean;
  pontoRecebido?: boolean;
  dataRecebimentoPonto?: string;
  mapaFrequencia?: string;
  justificativa?: string;
}

function sanitizarMapaFrequencia(mapa?: string): string | undefined {
  if (mapa === undefined) return undefined;
  return mapa
    .toUpperCase()
    .replace(/[^PFJRHS-]/g, '')
    .slice(0, 31);
}

function sanitizarDataRecebimento(data?: string): string | undefined {
  if (data === undefined) return undefined;
  const trimmed = data.trim();
  if (!trimmed) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function montarPayloadBaseLancamento(folha: FolhaEstagio, item: InputLancamentoFolhaEstagio) {
  const diasTrabalhados = Math.max(0, Math.min(31, Math.round(item.diasTrabalhados)));
  const faltas = Math.max(0, Math.min(31, Math.round(item.faltas)));
  const diasRecessoRemunerado = Math.max(0, Math.min(30, Math.round(item.diasRecessoRemunerado)));

  const calc = calcularLancamentoEstagio({
    diasTrabalhados,
    faltas,
    diasRecessoRemunerado,
    valorBolsaBase: item.valorBolsaBase,
    valorTransporteBase: item.valorTransporteBase,
    taxaCiee: folha.valorTaxaCieePadrao,
    formula: folha.formulaRegra,
    foraDaFolha: item.foraDaFolha,
  });

  const payloadMutavel = limparUndefined({
    estagiarioNome: item.estagiarioNome.trim().slice(0, 180),
    estagiarioCpfMascarado: item.estagiarioCpfMascarado.trim().slice(0, 18),
    contratoId: item.contratoId?.trim().slice(0, 128),
    numeroContrato: item.numeroContrato?.trim().slice(0, 60),
    secretaria: (item.secretaria || 'Não Informada').trim().slice(0, 160),
    diasTrabalhados,
    faltas,
    diasRecessoRemunerado,
    valorBolsaBase: arredondar2(Math.max(0, item.valorBolsaBase)),
    valorTransporteBase: arredondar2(Math.max(0, item.valorTransporteBase)),
    valorBolsaCalculado: calc.valorBolsaCalculado,
    valorTransporteCalculado: calc.valorTransporteCalculado,
    valorRecessoCalculado: calc.valorRecessoCalculado,
    valorLiquido: calc.valorLiquido,
    taxaCiee: calc.taxaCieeAplicada,
    foraDaFolha: Boolean(item.foraDaFolha),
    conferido: Boolean(item.conferido),
    pontoRecebido: item.pontoRecebido !== undefined ? Boolean(item.pontoRecebido) : undefined,
    dataRecebimentoPonto: sanitizarDataRecebimento(item.dataRecebimentoPonto),
    mapaFrequencia: sanitizarMapaFrequencia(item.mapaFrequencia),
    justificativa:
      item.justificativa !== undefined ? item.justificativa.trim().slice(0, 600) : undefined,
  });

  return { calc, payloadMutavel };
}

async function recalcularTotaisFolhaEstagio(folhaId: string): Promise<void> {
  const todos = await listarLancamentosFolha(folhaId, true);
  const totais = calcularTotaisFolhaEstagio(todos);
  await gasUpsertRecord(
    'folhas_estagio',
    folhaId,
    {
      totalEstagiarios: totais.totalEstagiarios,
      totalLiquido: totais.totalLiquido,
      totalTaxaCiee: totais.totalTaxaCiee,
      updatedAt: agoraISO(),
    },
    true
  );
  invalidateRepoCache('folhas_estagio', 'folhas_lancamentos');
}

export async function salvarLancamentoFolhaEstagio(
  params: { folha: FolhaEstagio } & InputLancamentoFolhaEstagio
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  if (!params.folha.id) throw new Error('Folha inválida.');
  const lancId = params.lancamentoId || `${params.folha.id}__lanc_${params.estagiarioId}`;
  const agora = agoraISO();
  const { payloadMutavel } = montarPayloadBaseLancamento(params.folha, params);

  await gasUpsertRecord(
    'folhas_estagio_lancamentos',
    lancId,
    {
      folhaId: params.folha.id,
      estagiarioId: params.estagiarioId,
      ...payloadMutavel,
      createdBy: user.uid,
      updatedAt: agora,
    },
    true
  );

  await recalcularTotaisFolhaEstagio(params.folha.id);
  return lancId;
}

export async function salvarLancamentosEmLote(
  folha: FolhaEstagio,
  itens: InputLancamentoFolhaEstagio[],
  _idsExistentes?: Set<string>
): Promise<number> {
  const user = exigirUsuarioAutenticado();
  if (!folha.id) throw new Error('Folha inválida.');
  if (itens.length === 0) return 0;

  const folhaId = folha.id;
  const agora = agoraISO();
  const ops: GasBatchOperation[] = itens.map((item) => {
    const lancId = item.lancamentoId || `${folhaId}__lanc_${item.estagiarioId}`;
    const { payloadMutavel } = montarPayloadBaseLancamento(folha, item);
    return {
      colecao: 'folhas_estagio_lancamentos',
      id: lancId,
      merge: true,
      record: {
        folhaId,
        estagiarioId: item.estagiarioId,
        ...payloadMutavel,
        createdBy: user.uid,
        updatedAt: agora,
      },
    };
  });

  await gasBatchUpsert(ops);
  await recalcularTotaisFolhaEstagio(folhaId);
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'folhas_estagio',
    entidadeId: folhaId,
    resumo: `Lançamento em lote salvo na folha ${folha.competencia}: ${itens.length} estagiário(s) atualizados.`,
  });
  return itens.length;
}

export async function excluirLancamentoFolhaEstagio(
  folhaId: string,
  lancamentoId: string
): Promise<void> {
  exigirUsuarioAutenticado();
  await gasDeleteRecord('folhas_estagio_lancamentos', lancamentoId);
  await recalcularTotaisFolhaEstagio(folhaId);
}

export async function atualizarMetadadosFolhaEstagio(
  folhaId: string,
  dados: {
    status?: FolhaEstagio['status'];
    seiNup?: string;
    numeroMemorando?: string;
    observacoes?: string;
    formulaRegra?: FolhaEstagio['formulaRegra'];
  }
): Promise<void> {
  exigirUsuarioAutenticado();
  const payload = limparUndefined({
    status: dados.status,
    seiNup: dados.seiNup !== undefined ? dados.seiNup.trim().slice(0, 60) : undefined,
    numeroMemorando:
      dados.numeroMemorando !== undefined ? dados.numeroMemorando.trim().slice(0, 40) : undefined,
    observacoes:
      dados.observacoes !== undefined ? dados.observacoes.trim().slice(0, 1000) : undefined,
    formulaRegra: dados.formulaRegra,
    updatedAt: agoraISO(),
  });
  await gasUpsertRecord('folhas_estagio', folhaId, payload, true);
  invalidateRepoCache('folhas_estagio');
}

export async function finalizarFolhaEstagio(
  folhaId: string,
  seiNup?: string,
  numeroMemorando?: string
): Promise<void> {
  exigirUsuarioAutenticado();
  await gasUpsertRecord(
    'folhas_estagio',
    folhaId,
    limparUndefined({
      status: 'finalizada',
      seiNup: seiNup !== undefined ? seiNup.trim().slice(0, 60) : undefined,
      numeroMemorando:
        numeroMemorando !== undefined ? numeroMemorando.trim().slice(0, 40) : undefined,
      updatedAt: agoraISO(),
    }),
    true
  );
  invalidateRepoCache('folhas_estagio');
  await registrarAuditoriaLGPD({
    acao: 'finalizar_folha',
    entidade: 'folhas_estagio',
    entidadeId: folhaId,
    resumo: `Folha de estágio ${folhaId} finalizada e travada para transparência.`,
  });
}

export async function reabrirFolhaEstagio(folhaId: string): Promise<void> {
  exigirUsuarioAutenticado();
  await gasUpsertRecord(
    'folhas_estagio',
    folhaId,
    { status: 'aberta', updatedAt: agoraISO() },
    true
  );
  invalidateRepoCache('folhas_estagio');
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'folhas_estagio',
    entidadeId: folhaId,
    resumo: `Folha de estágio ${folhaId} reaberta pela administração do RH.`,
  });
}

// =============================================================================
// 6. SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ)
// =============================================================================

export async function listarApenados(max = 250, forceRefresh = false): Promise<Apenado[]> {
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<Apenado>('apenados', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `apenados:${max}`,
    TTL_PADRAO_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<Apenado>('apenados');
      return lista.sort((a, b) => (a.nome || '').localeCompare(b.nome || '')).slice(0, max);
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max }
  );
}

export async function salvarApenado(
  dados: Omit<Apenado, 'id' | 'cpfMascarado' | 'dataFinalPrevista' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  apenadoId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const cpfLimpo = limparDocumento(dados.cpf || '');
  if (cpfLimpo && !validarCPF(cpfLimpo)) {
    throw new Error('CPF do apenado inválido.');
  }
  if (!cpfLimpo && !dados.processoJudicial?.trim() && !dados.processoPMRC?.trim()) {
    throw new Error('Informe o CPF ou o número do Processo Judicial / PMRC do apenado.');
  }

  const id = apenadoId || gerarIdSeguro('apen');
  const agora = agoraISO();
  const dataFinalPrevista = calcularDataFinalPena(dados.dataInicio, dados.tempoPenaDias);

  const payload = limparUndefined({
    codigoLegado: dados.codigoLegado?.trim().slice(0, 40),
    nome: dados.nome.trim().slice(0, 180),
    cpf: cpfLimpo,
    cpfMascarado: cpfLimpo ? mascararCPF(cpfLimpo) : 'Não informado',
    rg: dados.rg?.trim().slice(0, 30),
    dataNascimento: dados.dataNascimento?.trim().slice(0, 10),
    processoJudicial: dados.processoJudicial.trim().slice(0, 80),
    processoPMRC: dados.processoPMRC?.trim().slice(0, 80),
    varaComarca: dados.varaComarca?.trim().slice(0, 160),
    seiNup: dados.seiNup?.trim().slice(0, 60),
    oficioTJ: dados.oficioTJ?.trim().slice(0, 60),
    oficioPMRC: dados.oficioPMRC?.trim().slice(0, 60),
    penaDescricao: dados.penaDescricao?.trim().slice(0, 2000),
    secretariaLotacao: dados.secretariaLotacao?.trim().slice(0, 160),
    localLotacao: dados.localLotacao?.trim().slice(0, 180),
    responsavelLocal: dados.responsavelLocal?.trim().slice(0, 160),
    dataInicio: dados.dataInicio,
    tempoPenaDias: Math.max(0, Math.round(dados.tempoPenaDias)),
    dataFinalPrevista,
    cargaHorariaTotalPena: arredondar2(Math.max(0, dados.cargaHorariaTotalPena)),
    horasCumpridasTotal: arredondar2(Math.max(0, dados.horasCumpridasTotal)),
    recebidaFrequencia: dados.recebidaFrequencia,
    enviadaCarta: dados.enviadaCarta,
    enviadaApresentacao: dados.enviadaApresentacao,
    status: dados.status,
    telefone: dados.telefone?.trim().slice(0, 40),
    endereco: dados.endereco?.trim().slice(0, 300),
    observacoes: dados.observacoes?.trim().slice(0, 2000),
    updatedAt: agora,
    ...(apenadoId ? {} : { createdBy: user.uid, createdAt: agora }),
  });

  await gasUpsertRecord('apenados', id, payload, Boolean(apenadoId));
  invalidateRepoCache('apenados');
  await registrarAuditoriaLGPD({
    acao: apenadoId ? 'atualizar' : 'criar',
    entidade: 'apenados',
    entidadeId: id,
    resumo: `${apenadoId ? 'Atualizado' : 'Cadastrado'} apenado ${dados.nome} (Proc. ${dados.processoJudicial})`,
  });
  return id;
}

export async function atualizarStatusApenadosEmLote(
  itens: Array<{
    id: string;
    nome: string;
    status: StatusApenado;
    horasCumpridasTotal?: number;
  }>
): Promise<number> {
  exigirUsuarioAutenticado();
  const validos = itens.filter((item) => Boolean(item.id));
  if (validos.length === 0) return 0;

  const agora = agoraISO();
  const ops: GasBatchOperation[] = validos.map((item) => ({
    colecao: 'apenados',
    id: item.id,
    merge: true,
    record: limparUndefined({
      status: item.status,
      horasCumpridasTotal:
        typeof item.horasCumpridasTotal === 'number'
          ? arredondar2(Math.max(0, item.horasCumpridasTotal))
          : undefined,
      updatedAt: agora,
    }),
  }));

  await gasBatchUpsert(ops);
  invalidateRepoCache('apenados');
  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'apenados',
    resumo: `Reconciliação em lote de situação pelas Observações: ${validos.length} prestador(es) atualizado(s).`,
  });
  return validos.length;
}

export async function listarFrequenciasApenado(
  apenadoId: string,
  forceRefresh = false
): Promise<FrequenciaApenado[]> {
  const todas = await getCachedOrFetch<FrequenciaApenado[]>(
    'apenados_freq:all',
    TTL_PADRAO_MS,
    async () => lerColecaoGasComFallbackOffline<FrequenciaApenado>('apenados_frequencias'),
    forceRefresh
  );
  return todas
    .filter((f) => f.apenadoId === apenadoId)
    .sort((a, b) => (b.competencia || '').localeCompare(a.competencia || ''));
}

export async function registrarFrequenciaApenadoERecalcular(
  apenado: Apenado,
  dados: Omit<FrequenciaApenado, 'id' | 'apenadoId' | 'createdBy' | 'createdAt' | 'updatedAt'>
): Promise<number> {
  const user = exigirUsuarioAutenticado();
  if (!apenado.id) throw new Error('Apenado inválido.');
  if (!validarCPF(apenado.cpf)) {
    throw new Error(
      'O campo CPF do apenado é obrigatório e deve ser válido antes de lançar frequência.'
    );
  }

  const freqId = `${apenado.id}__freq_${dados.ano}_${String(dados.mes).padStart(2, '0')}`;
  const agora = agoraISO();

  await gasUpsertRecord(
    'apenados_frequencias',
    freqId,
    limparUndefined({
      apenadoId: apenado.id,
      competencia: dados.competencia,
      ano: dados.ano,
      mes: dados.mes,
      horasTrabalhadas: arredondar2(Math.max(0, dados.horasTrabalhadas)),
      diasTrabalhados:
        typeof dados.diasTrabalhados === 'number' && dados.diasTrabalhados > 0
          ? Math.round(dados.diasTrabalhados)
          : undefined,
      faltas: Math.max(0, Math.round(dados.faltas)),
      conferido: dados.conferido,
      observacoes: dados.observacoes?.trim().slice(0, 600),
      createdBy: user.uid,
      updatedAt: agora,
    }),
    true
  );

  const todas = await listarFrequenciasApenado(apenado.id, true);
  const totalHoras = arredondar2(todas.reduce((acc, f) => acc + (f.horasTrabalhadas || 0), 0));
  await gasUpsertRecord(
    'apenados',
    apenado.id,
    { horasCumpridasTotal: totalHoras, updatedAt: agoraISO() },
    true
  );
  invalidateRepoCache('apenados', 'apenados_freq');
  return totalHoras;
}

export async function listarDocumentosApenado(
  apenadoId: string,
  forceRefresh = false
): Promise<DocumentoApenado[]> {
  const todos = await getCachedOrFetch<DocumentoApenado[]>(
    'apenados_docs:all',
    TTL_PADRAO_MS,
    async () => lerColecaoGasComFallbackOffline<DocumentoApenado>('apenados_documentos'),
    forceRefresh
  );
  return todos
    .filter((d) => d.apenadoId === apenadoId)
    .sort((a, b) => (b.dataEmissao || '').localeCompare(a.dataEmissao || ''));
}

export async function salvarDocumentoApenado(
  apenadoId: string,
  dados: Omit<DocumentoApenado, 'id' | 'apenadoId' | 'createdBy' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const docId = gerarIdSeguro('docap');
  const agora = agoraISO();

  await gasUpsertRecord(
    'apenados_documentos',
    docId,
    limparUndefined({
      ...dados,
      apenadoId,
      createdBy: user.uid,
      createdAt: agora,
      updatedAt: agora,
    }),
    false
  );
  invalidateRepoCache('apenados_docs');
  await registrarAuditoriaLGPD({
    acao: 'criar',
    entidade: 'documentos_apenados',
    entidadeId: docId,
    resumo: `Gerado expediente ${dados.tipoDocumento} para apenado ${apenadoId}`,
  });
  return docId;
}

// =============================================================================
// 7. CONFIGURAÇÕES, MODELOS, FERIADOS & BOOTSTRAP INSTITUCIONAL
// =============================================================================

export async function listarConfiguracoesRH(
  forceRefresh = false
): Promise<Record<string, ConfiguracaoRH>> {
  return getCachedOrFetch(
    'configuracoes_rh:all',
    TTL_CONFIG_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<ConfiguracaoRH>('configuracoes_rh');
      const map: Record<string, ConfiguracaoRH> = {};
      for (const item of lista) {
        const key = item.chave || item.id;
        if (key) map[key] = { ...item, id: key };
      }
      return map;
    },
    forceRefresh
  );
}

export async function salvarConfiguracaoRH(
  chave: ChaveConfiguracaoRH,
  dados: Partial<Omit<ConfiguracaoRH, 'id' | 'chave' | 'updatedBy' | 'createdAt' | 'updatedAt'>> & {
    titulo: string;
  }
): Promise<void> {
  const user = exigirUsuarioAutenticado();
  await gasUpsertRecord(
    'configuracoes_rh',
    chave,
    limparUndefined({
      chave,
      ...dados,
      updatedBy: user.uid,
      updatedAt: agoraISO(),
    }),
    true
  );
  invalidateRepoCache('configuracoes_rh');
}

export async function listarFeriadosAno(
  ano: number,
  forceRefresh = false
): Promise<FeriadoMunicipal[]> {
  const todos = await getCachedOrFetch<FeriadoMunicipal[]>(
    'feriados:all',
    TTL_FERIADOS_MS,
    async () => lerColecaoGasComFallbackOffline<FeriadoMunicipal>('feriados'),
    forceRefresh
  );
  return todos
    .filter((f) => Number(f.ano) === Number(ano))
    .sort((a, b) => (a.data || '').localeCompare(b.data || ''));
}

export async function sincronizarFeriadosAno(ano: number): Promise<number> {
  const user = exigirUsuarioAutenticado();
  const feriados = gerarFeriadosDoAno(ano);
  const agora = agoraISO();
  const ops: GasBatchOperation[] = feriados.map((f) => ({
    colecao: 'feriados',
    id: f.id,
    merge: true,
    record: limparUndefined({
      data: f.data,
      ano: f.ano,
      nome: f.nome,
      tipo: f.tipo,
      ativo: f.ativo,
      observacao: f.observacao,
      updatedBy: user.uid,
      createdAt: agora,
      updatedAt: agora,
    }),
  }));
  await gasBatchUpsert(ops);
  invalidateRepoCache('feriados');
  return feriados.length;
}

export async function salvarFeriadoCustomizado(
  dados: Omit<FeriadoMunicipal, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const user = exigirUsuarioAutenticado();
  const id = dados.data;
  await gasUpsertRecord(
    'feriados',
    id,
    limparUndefined({
      ...dados,
      updatedBy: user.uid,
      updatedAt: agoraISO(),
    }),
    true
  );
  invalidateRepoCache('feriados');
}

export async function excluirFeriado(feriadoId: string): Promise<void> {
  exigirUsuarioAutenticado();
  await gasDeleteRecord('feriados', feriadoId);
  invalidateRepoCache('feriados');
}

export async function listarModelosDocumentos(forceRefresh = false): Promise<ModeloDocumento[]> {
  return getCachedOrFetch(
    'document_templates:all',
    TTL_CONFIG_MS,
    async () => {
      const lista = await lerColecaoGasComFallbackOffline<ModeloDocumento>('document_templates');
      return lista.sort((a, b) => (a.titulo || '').localeCompare(b.titulo || ''));
    },
    forceRefresh
  );
}

export async function salvarModeloDocumento(
  dados: Omit<ModeloDocumento, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  templateId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = templateId || dados.codigo;
  await gasUpsertRecord(
    'document_templates',
    id,
    limparUndefined({
      ...dados,
      updatedBy: user.uid,
      updatedAt: agoraISO(),
    }),
    true
  );
  invalidateRepoCache('document_templates');
  return id;
}

export async function excluirModeloDocumento(templateId: string): Promise<void> {
  exigirUsuarioAutenticado();
  await gasDeleteRecord('document_templates', templateId);
  invalidateRepoCache('document_templates');
}

export async function inicializarBaseInstitucional(anoAtual = new Date().getFullYear()): Promise<{
  jaInicializado: boolean;
  itensCriados: number;
}> {
  const user = exigirUsuarioAutenticado();
  const existentes = await listarConfiguracoesRH(true);
  if (existentes.institucional_prefeitura) {
    return { jaInicializado: true, itensCriados: 0 };
  }

  const agora = agoraISO();
  const ops: GasBatchOperation[] = [
    {
      colecao: 'configuracoes_rh',
      id: 'institucional_prefeitura',
      merge: false,
      record: {
        chave: 'institucional_prefeitura',
        titulo: 'Dados Institucionais — Prefeitura de Rio Claro/RJ',
        orgaoNome: DADOS_INSTITUCIONAIS_PADRAO.orgaoNome,
        cnpj: DADOS_INSTITUCIONAIS_PADRAO.cnpj,
        enderecoInstitucional: DADOS_INSTITUCIONAIS_PADRAO.enderecoInstitucional,
        updatedBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      },
    },
    {
      colecao: 'configuracoes_rh',
      id: 'parametros_estagio',
      merge: false,
      record: {
        chave: 'parametros_estagio',
        titulo: 'Parâmetros Financeiros de Estágios (CIEE)',
        valorBolsa: PARAMETROS_ESTAGIO_PADRAO.valorBolsa,
        valorTransporte: PARAMETROS_ESTAGIO_PADRAO.valorTransporte,
        valorTaxaCiee: PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee,
        prazoPadraoMeses: PARAMETROS_ESTAGIO_PADRAO.prazoPadraoMeses,
        tetoMesesCnpj: PARAMETROS_ESTAGIO_PADRAO.tetoMesesCnpj,
        updatedBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      },
    },
    {
      colecao: 'configuracoes_rh',
      id: 'assinantes_oficiais',
      merge: false,
      record: {
        chave: 'assinantes_oficiais',
        titulo: 'Assinantes Oficiais do DRH / Administração',
        assinanteDiretorNome: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
        assinanteDiretorCargo: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
        assinanteDiretorMatricula: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorMatricula,
        assinanteSecretarioNome: DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioNome,
        assinanteSecretarioCargo: DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioCargo,
        updatedBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      },
    },
    {
      colecao: 'configuracoes_rh',
      id: 'comissao_heteroidentificacao',
      merge: false,
      record: {
        chave: 'comissao_heteroidentificacao',
        titulo: 'Comissão de Heteroidentificação (Cota Racial)',
        textoConteudo: DADOS_INSTITUCIONAIS_PADRAO.comissaoHeteroidentificacao,
        updatedBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      },
    },
    {
      colecao: 'configuracoes_rh',
      id: 'lembretes_mural',
      merge: false,
      record: {
        chave: 'lembretes_mural',
        titulo: 'Mural de Lembretes da Equipe de RH',
        textoConteudo: `• Conferir contratos de estágio próximos do vencimento e teto legal de 24 meses.\n• Fechar a Folha de Estágios e exportar o pacote de 4 PDFs para o Portal da Transparência.\n• Remeter frequências mensais dos prestadores de serviços comunitários ao TJ-RJ via SEI.\n• Atualizado em ${hojeISO()}.`,
        updatedBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      },
    },
    ...CATALOGO_MODELOS_PADRAO.map((tpl) => ({
      colecao: 'document_templates' as const,
      id: tpl.id,
      merge: false,
      record: {
        codigo: tpl.codigo,
        titulo: tpl.titulo,
        modulo: tpl.modulo,
        formato: tpl.formato,
        versao: tpl.versao,
        corpoTemplate: tpl.corpoTemplate,
        cabecalhoBrasao: tpl.cabecalhoBrasao,
        ativo: true,
        externalGeneratorSlug: tpl.externalGeneratorSlug,
        updatedBy: user.uid,
        createdAt: agora,
        updatedAt: agora,
      },
    })),
  ];

  await gasBatchUpsert(ops);
  invalidateRepoCache('configuracoes_rh', 'document_templates');
  const feriadosCriados = await sincronizarFeriadosAno(anoAtual);
  const itensCriados = ops.length + feriadosCriados;

  await registrarAuditoriaLGPD({
    acao: 'criar',
    entidade: 'configuracoes_rh',
    resumo: `Base institucional PMRC inicializada (${itensCriados} itens: parâmetros, modelos e calendário ${anoAtual}).`,
  });

  return { jaInicializado: false, itensCriados };
}

export async function listarTodosItensSolicitacao(
  forceRefresh = false
): Promise<ItemSolicitacao[]> {
  return getCachedOrFetch<ItemSolicitacao[]>(
    'solicitacoes_itens:all',
    TTL_PADRAO_MS,
    async () => lerColecaoGasComFallbackOffline<ItemSolicitacao>('solicitacoes_itens'),
    forceRefresh
  );
}

export interface OperacaoUnificacaoNome {
  colecao: ColecaoGas;
  id: string;
  campo: string;
  valorNovo: string;
  camposExtras?: Record<string, unknown>;
}

/**
 * Aplica em lote a correção ou unificação de grafias (Instituições, Cursos, Secretarias,
 * Setores, Cargos, Editais, Locais, etc.) diretamente na Planilha Google em blocos de 80 registros,
 * limpa caches afetados (inclusive o índice de Concursos quando necessário) e registra auditoria LGPD.
 */
export async function aplicarUnificacaoNomesEmLote(params: {
  categoriaLabel: string;
  valoresOrigem: string[];
  novoValor: string;
  operacoes: OperacaoUnificacaoNome[];
  onProgress?: (concluidos: number, total: number) => void;
}): Promise<{
  totalRegistrosAtualizados: number;
  colecoesAfetadas: ColecaoGas[];
}> {
  exigirUsuarioAutenticado();
  const agora = agoraISO();

  // Agrupa múltiplas alterações no mesmo registro (colecao + id) em uma única operação merge
  const porRegistro = new Map<string, GasBatchOperation>();
  const colecoesSet = new Set<ColecaoGas>();

  for (const op of params.operacoes) {
    if (!op.id) continue;
    const chave = `${op.colecao}::${op.id}`;
    colecoesSet.add(op.colecao);
    const existente = porRegistro.get(chave);
    const patch: Record<string, unknown> = limparUndefined({
      [op.campo]: op.valorNovo,
      ...(op.camposExtras || {}),
      updatedAt: agora,
    });
    if (existente) {
      existente.record = { ...existente.record, ...patch };
    } else {
      porRegistro.set(chave, {
        colecao: op.colecao,
        id: op.id,
        merge: true,
        record: patch,
      });
    }
  }

  const ops = Array.from(porRegistro.values());
  if (ops.length === 0) {
    return { totalRegistrosAtualizados: 0, colecoesAfetadas: [] };
  }

  const CHUNK = 80;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const lote = ops.slice(i, i + CHUNK);
    await gasBatchUpsert(lote);
    params.onProgress?.(Math.min(i + lote.length, ops.length), ops.length);
  }

  const colecoesAfetadas = Array.from(colecoesSet);
  const prefixosInvalidar = new Set<string>();
  for (const col of colecoesAfetadas) {
    prefixosInvalidar.add(col);
    if (col === 'solicitacoes_itens') prefixosInvalidar.add('solicitacoes');
    if (col === 'candidatos') {
      prefixosInvalidar.add('candidatos');
      prefixosInvalidar.add(INDICE_CONCURSOS_IDB_KEY);
    }
  }
  invalidateRepoCache(...Array.from(prefixosInvalidar));

  // Se candidatos foram alterados (ex.: cargo ou edital), atualiza o índice rápido de concursos
  if (colecoesSet.has('candidatos')) {
    try {
      const todosCands = await listarCandidatos(8000, true);
      const novoIndice = gerarIndiceConcursosDeLista(todosCands);
      await salvarIndiceConcursos(novoIndice);
    } catch (err) {
      console.warn('[Higienizacao] falha não-bloqueante ao reconstruir índice de concursos:', err);
    }
  }

  const resumoOrigens =
    params.valoresOrigem.length <= 3
      ? params.valoresOrigem.map((v) => `"${v}"`).join(', ')
      : `${params.valoresOrigem.length} grafias`;

  await registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: colecoesAfetadas[0] || 'configuracoes_rh',
    entidadeId: 'higienizacao_nomes',
    resumo: `Higienização/Unificação [${params.categoriaLabel}]: ${resumoOrigens} → "${params.novoValor}" em ${ops.length} registro(s) (${colecoesAfetadas.join(', ')}).`,
  });

  return {
    totalRegistrosAtualizados: ops.length,
    colecoesAfetadas,
  };
}

