import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirestoreQuotaError,
  OperationType,
} from '../lib/firebase.ts';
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
  PerfilUsuario,
  ServidorAdmissao,
  SolicitacaoPleito,
  TutorEstagio,
  UsuarioPerfil,
} from '../types/database.ts';
import {
  arredondar2,
  calcularDataFinalPena,
  calcularFimEstagioProbatorio,
  calcularLancamentoEstagio,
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

const BOOTSTRAP_ADMIN_EMAIL = 'augustojunior8@gmail.com';

export function gerarIdSeguro(prefixo = 'doc'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14);
  return `${prefixo}_${Date.now().toString(36)}_${rand}`;
}

function exigirUsuarioAutenticado() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Usuário não autenticado. Faça login com sua conta Google institucional.');
  }
  return user;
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
// 0. CACHE DE SESSÃO & DEDUPLICAÇÃO DE LEITURAS (EFICIÊNCIA DE COTA FIRESTORE)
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

const SESSION_PERFIL_PREFIX = 'sgrh_perfil_cache_v1_';

async function getDocsComFallbackCache(
  q: Query<DocumentData>
): Promise<QuerySnapshot<DocumentData>> {
  try {
    return await getDocs(q);
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      try {
        const cachedSnap = await getDocsFromCache(q);
        if (!cachedSnap.empty) {
          return cachedSnap;
        }
      } catch {
        // segue com o erro original de cota
      }
    }
    throw error;
  }
}

const PERSISTENT_IDB_TTL_MS = 30 * 60_000;
const CANDIDATOS_FULL_IDB_KEY = 'candidatos_full_v1';
const INDICE_CONCURSOS_IDB_KEY = 'indice_concursos_v1';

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
      // Se o servidor estiver sem cota ou offline, tenta reaproveitar snapshot local antigo do IndexedDB
      if (shouldPersist && isFirestoreQuotaError(error)) {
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
  try {
    if (typeof sessionStorage !== 'undefined') {
      for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith(SESSION_PERFIL_PREFIX)) {
          sessionStorage.removeItem(k);
        }
      }
    }
  } catch {
    // ignora storage bloqueado
  }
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

  // Atualiza também o snapshot completo no IndexedDB em segundo plano (sem novas leituras no Firestore)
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
// 1. AUDITORIA LGPD (Append-only)
// =============================================================================

export async function registrarAuditoriaLGPD(params: {
  acao: AcaoAuditLog;
  entidade: string;
  entidadeId?: string;
  resumo: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = gerarIdSeguro('aud');
  const path = `audit_logs/${logId}`;
  try {
    await setDoc(
      doc(db, 'audit_logs', logId),
      limparUndefined({
        usuarioUid: user.uid,
        usuarioEmail: (user.email || 'sem-email').slice(0, 180),
        acao: params.acao,
        entidade: params.entidade.slice(0, 80),
        entidadeId: params.entidadeId?.slice(0, 128),
        resumo: params.resumo.slice(0, 500),
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    // Auditoria não deve silenciar problemas graves de permissão, mas loga estruturado
    console.warn('[Auditoria LGPD] falha ao gravar log:', path, error);
  }
}

export async function listarAuditLogs(max = 100, forceRefresh = false): Promise<AuditLog[]> {
  const path = 'audit_logs';
  return getCachedOrFetch(
    `audit_logs:${max}`,
    TTL_CURTO_MS,
    async () => {
      try {
        const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(max));
        const snap = await getDocsComFallbackCache(q);
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as AuditLog) }));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

// =============================================================================
// 2. USUÁRIOS & RBAC
// =============================================================================

export async function garantirPerfilUsuario(forceRefresh = false): Promise<UsuarioPerfil> {
  const user = exigirUsuarioAutenticado();
  const path = `usuarios/${user.uid}`;
  const cacheKey = `usuario_perfil:${user.uid}`;
  const sessionKey = `${SESSION_PERFIL_PREFIX}${user.uid}`;

  if (!forceRefresh) {
    const cached = repoCache.get(cacheKey) as CacheEntry<UsuarioPerfil> | undefined;
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(sessionKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { perfil: UsuarioPerfil; expiresAt: number };
          if (parsed?.perfil && parsed.expiresAt > Date.now()) {
            repoCache.set(cacheKey, { data: parsed.perfil, expiresAt: parsed.expiresAt });
            return parsed.perfil;
          }
        }
      }
    } catch {
      // ignora erro de parse
    }
  }

  return getCachedOrFetch(
    cacheKey,
    TTL_LONGO_MS,
    async () => {
      try {
        const ref = doc(db, 'usuarios', user.uid);
        let snap;
        try {
          snap = await getDoc(ref);
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            try {
              snap = await getDocFromCache(ref);
            } catch {
              throw err;
            }
          } else {
            throw err;
          }
        }
        let perfilResolvido: UsuarioPerfil;
        if (snap.exists()) {
          perfilResolvido = { id: snap.id, ...(snap.data() as UsuarioPerfil) };
        } else {
          const isBootstrap = (user.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
          const agora = Timestamp.now();
          const novoPerfilBase: UsuarioPerfil = {
            id: user.uid,
            uid: user.uid,
            nome: (user.displayName || user.email?.split('@')[0] || 'Servidor PMRC').slice(0, 160),
            email: (user.email || '').slice(0, 180),
            perfil: (isBootstrap ? 'admin_rh' : 'consulta_secretaria') as PerfilUsuario,
            secretaria: isBootstrap
              ? 'Secretaria Municipal de Administração — DRH'
              : 'Aguardando vinculação',
            ativo: isBootstrap,
            createdAt: agora,
            updatedAt: agora,
          };
          await setDoc(ref, {
            uid: novoPerfilBase.uid,
            nome: novoPerfilBase.nome,
            email: novoPerfilBase.email,
            perfil: novoPerfilBase.perfil,
            secretaria: novoPerfilBase.secretaria,
            ativo: novoPerfilBase.ativo,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          perfilResolvido = novoPerfilBase;
        }

        try {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(
              sessionKey,
              JSON.stringify({ perfil: perfilResolvido, expiresAt: Date.now() + TTL_LONGO_MS })
            );
          }
        } catch {
          // ignora erro de storage
        }

        return perfilResolvido;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    forceRefresh
  );
}

export async function listarUsuarios(max = 100, forceRefresh = false): Promise<UsuarioPerfil[]> {
  const path = 'usuarios';
  return getCachedOrFetch(
    `usuarios:${max}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const q = query(collection(db, path), limit(max));
        const snap = await getDocsComFallbackCache(q);
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as UsuarioPerfil) }))
          .sort((a, b) => a.nome.localeCompare(b.nome));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function atualizarPerfilUsuarioAdmin(
  userId: string,
  dados: Partial<Pick<UsuarioPerfil, 'nome' | 'perfil' | 'secretaria' | 'ativo'>>
): Promise<void> {
  const path = `usuarios/${userId}`;
  try {
    await updateDoc(
      doc(db, 'usuarios', userId),
      limparUndefined({
        ...dados,
        updatedAt: serverTimestamp(),
      })
    );
    invalidateRepoCache('usuarios', `usuario_perfil:${userId}`);
    await registrarAuditoriaLGPD({
      acao: 'atualizar',
      entidade: 'usuarios',
      entidadeId: userId,
      resumo: `Atualizado perfil RBAC (${dados.perfil ?? 'mantido'}, ativo=${String(dados.ativo ?? 'mantido')})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =============================================================================
// 3. CARGOS E VAGAS + SOLICITAÇÕES DE SECRETARIAS
// =============================================================================

export async function listarCargosVagas(max = 300, forceRefresh = false): Promise<CargoVaga[]> {
  const path = 'cargos_vagas';
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<CargoVaga>('cargos_vagas', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `cargos_vagas:${max}`,
    TTL_MEDIO_MS,
    async () => {
      try {
        const q = query(collection(db, path), limit(max));
        const snap = await getDocsComFallbackCache(q);
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as CargoVaga) }))
          .sort((a, b) => a.nome.localeCompare(b.nome));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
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
  const path = `cargos_vagas/${id}`;
  try {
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
    });

    if (cargoId) {
      await updateDoc(doc(db, 'cargos_vagas', id), {
        ...payloadBase,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'cargos_vagas', id), {
        ...payloadBase,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    invalidateRepoCache('cargos_vagas');
    await registrarAuditoriaLGPD({
      acao: cargoId ? 'atualizar' : 'criar',
      entidade: 'cargos_vagas',
      entidadeId: id,
      resumo: `${cargoId ? 'Atualizado' : 'Cadastrado'} cargo ${dados.nome} (${dados.totalVagas} vagas)`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, cargoId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function listarSolicitacoes(
  secretariaFiltro?: string,
  max = 150,
  forceRefresh = false
): Promise<SolicitacaoPleito[]> {
  const path = 'solicitacoes';
  const cacheKey = `solicitacoes:${secretariaFiltro ?? '*'}:${max}`;
  if (!forceRefresh && !secretariaFiltro) {
    const superset = getSupersetCachedArray<SolicitacaoPleito>('solicitacoes:*', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    cacheKey,
    TTL_PADRAO_MS,
    async () => {
      try {
        const constraints: QueryConstraint[] = [];
        if (secretariaFiltro) {
          constraints.push(where('secretaria', '==', secretariaFiltro));
        }
        constraints.push(limit(max));
        const snap = await getDocsComFallbackCache(query(collection(db, path), ...constraints));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as SolicitacaoPleito) }))
          .sort((a, b) => b.dataSolicitacao.localeCompare(a.dataSolicitacao));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max }
  );
}

export async function listarItensSolicitacao(
  solicitacaoId: string,
  forceRefresh = false
): Promise<ItemSolicitacao[]> {
  const path = `solicitacoes/${solicitacaoId}/itens`;
  return getCachedOrFetch(
    `solicitacoes_itens:${solicitacaoId}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(100)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as ItemSolicitacao) }));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function salvarSolicitacaoComItens(params: {
  solicitacaoId?: string;
  cabecalho: Omit<SolicitacaoPleito, 'id' | 'totalSolicitado' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  itens: Array<Omit<ItemSolicitacao, 'id' | 'solicitacaoId' | 'createdBy' | 'createdAt' | 'updatedAt'>>;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = params.solicitacaoId || gerarIdSeguro('sol');
  const path = `solicitacoes/${id}`;
  const totalSolicitado = params.itens.reduce((acc, item) => acc + Math.max(0, item.quantidadeSolicitada), 0);

  try {
    const payloadCabecalho = limparUndefined({
      protocolo: params.cabecalho.protocolo.trim().slice(0, 60),
      seiNup: params.cabecalho.seiNup?.trim().slice(0, 60),
      secretaria: params.cabecalho.secretaria.trim().slice(0, 160),
      solicitante: params.cabecalho.solicitante?.trim().slice(0, 160),
      justificativa: params.cabecalho.justificativa?.trim().slice(0, 2000),
      dataSolicitacao: params.cabecalho.dataSolicitacao,
      status: params.cabecalho.status,
      totalSolicitado,
    });

    if (params.solicitacaoId) {
      await updateDoc(doc(db, 'solicitacoes', id), {
        ...payloadCabecalho,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'solicitacoes', id), {
        ...payloadCabecalho,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of params.itens) {
      const itemId = gerarIdSeguro('item');
      await setDoc(
        doc(db, 'solicitacoes', id, 'itens', itemId),
        limparUndefined({
          solicitacaoId: id,
          cargoId: item.cargoId,
          cargoNome: item.cargoNome.trim().slice(0, 180),
          quantidadeSolicitada: Math.max(1, Math.round(item.quantidadeSolicitada)),
          quantidadeAtendida: Math.max(0, Math.round(item.quantidadeAtendida)),
          tipoProvimento: item.tipoProvimento,
          observacao: item.observacao?.trim().slice(0, 500),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    invalidateRepoCache('solicitacoes', 'solicitacoes_itens');
    await registrarAuditoriaLGPD({
      acao: params.solicitacaoId ? 'atualizar' : 'criar',
      entidade: 'solicitacoes',
      entidadeId: id,
      resumo: `Pleito ${params.cabecalho.protocolo} (${params.cabecalho.secretaria}) — ${totalSolicitado} vaga(s)`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =============================================================================
// 4. CANDIDATOS, ÍNDICE DE METADADOS (1 LEITURA), PAGINAÇÃO & PONTE SGEP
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
  let json = JSON.stringify(compacto);
  if (json.length > 38500) {
    // Trunca cargos excedentes apenas em cenários extremos para respeitar maxLength 40000
    const reduzido = {
      ...compacto,
      ed: compacto.ed.map((e) => ({ ...e, cg: e.cg.slice(0, 60) })),
    };
    json = JSON.stringify(reduzido).slice(0, 38500);
  }
  return json;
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
        const ref = doc(db, 'configuracoes_rh', 'indice_concursos');
        let snap;
        try {
          snap = await getDoc(ref);
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            try {
              snap = await getDocFromCache(ref);
            } catch {
              return null;
            }
          } else {
            return null;
          }
        }
        if (!snap.exists()) return null;
        const data = snap.data() as ConfiguracaoRH;
        return deserializarIndiceCompacto(data.textoConteudo);
      } catch {
        return null;
      }
    },
    forceRefresh,
    { idbTtlMs: TTL_LONGO_MS }
  );
}

export async function salvarIndiceConcursos(indice: IndiceConcursosResumo): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const ref = doc(db, 'configuracoes_rh', 'indice_concursos');
    const snap = await getDoc(ref);
    const payload = {
      chave: 'indice_concursos' as const,
      titulo: 'Índice de Metadados de Concursos (Cache Rápido)',
      textoConteudo: serializarIndiceCompacto(indice),
      updatedBy: user.uid,
    };
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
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
      // 1. Tenta ler 1 único documento de índice (custo: 1 leitura)
      const indice = await obterIndiceConcursos(forceRefresh);
      if (indice && indice.totalCandidatos > 0) {
        return {
          totalCandidatos: indice.totalCandidatos,
          totalConvocados: indice.totalConvocados,
          totalEmpossados: indice.totalEmpossados,
          origem: 'indice' as const,
        };
      }

      // 2. Se já existe cache local completo no navegador (custo: 0 leituras)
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

      // 3. Usa agregação getCountFromServer do Firestore (1 leitura por 1.000 docs em vez de ler todos os docs!)
      try {
        const colRef = collection(db, 'candidatos');
        const [totSnap, convSnap] = await Promise.all([
          getCountFromServer(colRef),
          getCountFromServer(query(colRef, where('convocado', '==', true))),
        ]);
        return {
          totalCandidatos: totSnap.data().count,
          totalConvocados: convSnap.data().count,
          totalEmpossados: 0,
          origem: 'count_server' as const,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'candidatos');
      }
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
  cursor: QueryDocumentSnapshot<DocumentData> | null;
  temMais: boolean;
  origem: 'cache_local' | 'firestore';
}

/**
 * Consulta sob demanda altamente econômica em cota:
 * - Reaproveita cache completo versionado do IndexedDB (0 leituras) quando já sincronizado.
 * - Sem cache completo, busca APENAS o Cargo, Edital, Convocados ou página de 50 registros no Firestore
 *   (usando filtros de campo único que NÃO exigem índice composto).
 */
export async function listarCandidatosPorFiltro(params: {
  editalCodigo?: string;
  cargoNome?: string;
  apenasConvocados?: boolean;
  pageSize?: number;
  cursorDoc?: QueryDocumentSnapshot<DocumentData> | null;
  forceRefresh?: boolean;
}): Promise<ResultadoCandidatosPaginado> {
  const path = 'candidatos';
  const pageSize = params.pageSize ?? 50;

  if (!params.forceRefresh && !params.cursorDoc) {
    const indice = await obterIndiceConcursos(false);
    const fullLocal = await obterCandidatosCacheCompletoLocal(indice?.syncVersion);
    if (fullLocal) {
      let filtrados = fullLocal;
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
      return {
        itens: filtrados,
        cursor: null,
        temMais: false,
        origem: 'cache_local',
      };
    }
  }

  try {
    const colRef = collection(db, path);

    // Caso 1: Convocados ativos (para Pauta do Dia, Radar 10d e Histórico na tela Convocações)
    if (params.apenasConvocados) {
      const cacheKey = 'candidatos_convocados:all';
      const itens = await getCachedOrFetch<Candidato[]>(
        cacheKey,
        TTL_PADRAO_MS,
        async () => {
          const snap = await getDocsComFallbackCache(
            query(colRef, where('convocado', '==', true), limit(1000))
          );
          return snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Candidato) }))
            .sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));
        },
        Boolean(params.forceRefresh)
      );
      return { itens, cursor: null, temMais: false, origem: 'firestore' };
    }

    // Caso 2: Filtro por Cargo (mais seletivo — normalmente 20 a 300 candidatos, sem índice composto!)
    if (params.cargoNome) {
      const cargoKey = `candidatos_cargo:${params.cargoNome.toLowerCase()}`;
      const doCargo = await getCachedOrFetch<Candidato[]>(
        cargoKey,
        TTL_LONGO_MS,
        async () => {
          const snap = await getDocsComFallbackCache(
            query(colRef, where('cargoNome', '==', params.cargoNome), limit(1500))
          );
          return snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Candidato) }))
            .sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));
        },
        Boolean(params.forceRefresh)
      );
      const filtrados = params.editalCodigo
        ? doCargo.filter(
            (c) => (c.editalCodigo || 'Sem edital informado').trim() === params.editalCodigo?.trim()
          )
        : doCargo;
      return { itens: filtrados, cursor: null, temMais: false, origem: 'firestore' };
    }

    // Caso 3: Filtro apenas por Edital (paginado com startAfter — sem índice composto!)
    if (params.editalCodigo) {
      const constraints: QueryConstraint[] = [where('editalCodigo', '==', params.editalCodigo)];
      if (params.cursorDoc) {
        constraints.push(startAfter(params.cursorDoc));
      }
      constraints.push(limit(pageSize));
      const snap = await getDocsComFallbackCache(query(colRef, ...constraints));
      const itens = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Candidato) }))
        .sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));
      return {
        itens,
        cursor: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
        temMais: snap.docs.length === pageSize,
        origem: 'firestore',
      };
    }

    // Caso 4: Sem filtro — paginação real de 50 em 50 por documentId()
    const constraints: QueryConstraint[] = [orderBy(documentId())];
    if (params.cursorDoc) {
      constraints.push(startAfter(params.cursorDoc));
    }
    constraints.push(limit(pageSize));
    const snap = await getDocsComFallbackCache(query(colRef, ...constraints));
    const itens = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Candidato) }))
      .sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));
    return {
      itens,
      cursor: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      temMais: snap.docs.length === pageSize,
      origem: 'firestore',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listarCandidatos(max = 8000, forceRefresh = false): Promise<Candidato[]> {
  const path = 'candidatos';
  const PAGE_SIZE = 2000;

  if (!forceRefresh) {
    const superset = getSupersetCachedArray<Candidato>('candidatos', max);
    if (superset) return superset;

    // Verifica versão remota em 1 leitura e reaproveita o snapshot completo do IndexedDB (0 leituras em candidatos!)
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
      try {
        const colRef = collection(db, path);
        const todos: Candidato[] = [];
        let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

        while (todos.length < max) {
          const restante = Math.min(PAGE_SIZE, max - todos.length);
          const snap: QuerySnapshot<DocumentData> = cursor
            ? await getDocsComFallbackCache(
                query(colRef, orderBy(documentId()), startAfter(cursor), limit(restante))
              )
            : await getDocsComFallbackCache(query(colRef, orderBy(documentId()), limit(restante)));

          if (snap.empty) break;
          for (const d of snap.docs) {
            todos.push({ id: d.id, ...(d.data() as Candidato) });
          }
          if (snap.docs.length < restante) break;
          cursor = snap.docs[snap.docs.length - 1];
        }

        const ordenados = todos.sort(
          (a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999)
        );

        // Salva snapshot completo versionado no IndexedDB e atualiza índice de 1 documento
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
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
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
  const path = `candidatos/${id}`;

  try {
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
      seiNup: dados.seiNup?.trim().slice(0, 60),
      secretariaDestino: dados.secretariaDestino?.trim().slice(0, 160),
      numeracaoConvocacao: dados.numeracaoConvocacao?.trim().slice(0, 60),
      eventoComparecimento: dados.eventoComparecimento?.trim().slice(0, 120),
      observacoes: dados.observacoes?.trim().slice(0, 2000),
    });

    if (candidatoId) {
      await updateDoc(doc(db, 'candidatos', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'candidatos', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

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
  } catch (error) {
    handleFirestoreError(error, candidatoId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export interface AtualizacaoConvocacaoInput {
  nome?: string;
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

  const path = `candidatos/${params.candidatoId}`;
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

  const firestorePayload: Record<string, unknown> = {
    ...patch,
    updatedAt: serverTimestamp(),
  };

  if (nomeEditado) {
    patch.nome = nomeEditado.slice(0, 180);
    firestorePayload.nome = patch.nome;
  }
  if (editalEditado) {
    patch.editalCodigo = editalEditado.slice(0, 160);
    firestorePayload.editalCodigo = patch.editalCodigo;
  }
  if (cargoEditado) {
    patch.cargoNome = cargoEditado.slice(0, 180);
    firestorePayload.cargoNome = patch.cargoNome;
  }
  if (params.dados.inscricao !== undefined) {
    patch.inscricao = params.dados.inscricao.trim().slice(0, 40);
    firestorePayload.inscricao = patch.inscricao;
  }

  const aplicarIntOpcional = (
    campo: 'posicaoAmpla' | 'posicaoCotaRacial' | 'posicaoPcd',
    valor: number | null | undefined
  ) => {
    if (valor === undefined) return;
    if (valor === null || !Number.isFinite(valor) || valor <= 0) {
      patch[campo] = undefined;
      firestorePayload[campo] = deleteField();
    } else {
      const limpo = Math.max(0, Math.min(1000000, Math.round(valor)));
      patch[campo] = limpo;
      firestorePayload[campo] = limpo;
    }
  };

  aplicarIntOpcional('posicaoAmpla', params.dados.posicaoAmpla);
  aplicarIntOpcional('posicaoCotaRacial', params.dados.posicaoCotaRacial);
  aplicarIntOpcional('posicaoPcd', params.dados.posicaoPcd);

  if (params.dados.notaFinal !== undefined) {
    if (params.dados.notaFinal === null || !Number.isFinite(params.dados.notaFinal) || params.dados.notaFinal < 0) {
      patch.notaFinal = undefined;
      firestorePayload.notaFinal = deleteField();
    } else {
      const limpo = Math.max(0, Math.min(10000, arredondar2(params.dados.notaFinal)));
      patch.notaFinal = limpo;
      firestorePayload.notaFinal = limpo;
    }
  }

  try {
    await updateDoc(doc(db, 'candidatos', params.candidatoId), firestorePayload);

    patchCandidatoInCache(params.candidatoId, patch);
    await registrarAuditoriaLGPD({
      acao: 'atualizar',
      entidade: 'candidatos',
      entidadeId: params.candidatoId,
      resumo: `Editado cadastro/convocação no mapa de vagas para ${patch.nome || params.candidatoNome} (${patch.status})`,
    });
    return patch;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Fluxo corrigido da macro legada de Convocação:
 * Cria o expediente em `documentos_rh` e, se o tipo for Convocação, vincula automaticamente
 * processo, secretaria, numeração e evento no candidato.
 */
export async function emitirDocumentoComVinculoCandidato(params: {
  documento: Omit<DocumentoRH, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  candidato?: Candidato;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const docId = gerarIdSeguro('docrh');
  const path = `documentos_rh/${docId}`;

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'documentos_rh', docId),
      limparUndefined({
        ...params.documento,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (params.candidato?.id && ehTipoDocumentoConvocacao(params.documento.tipoDocumento)) {
      const temporaria = ehConvocacaoTemporaria(params.documento.tipoDocumento);
      batch.update(
        doc(db, 'candidatos', params.candidato.id),
        limparUndefined({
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
          updatedAt: serverTimestamp(),
        })
      );
    }

    await batch.commit();
    invalidateRepoCache('documentos_rh');
    if (params.candidato?.id && ehTipoDocumentoConvocacao(params.documento.tipoDocumento)) {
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarDocumentosRH(max = 200, forceRefresh = false): Promise<DocumentoRH[]> {
  const path = 'documentos_rh';
  return getCachedOrFetch(
    `documentos_rh:${max}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(max)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as DocumentoRH) }))
          .sort((a, b) => b.dataEmissao.localeCompare(a.dataEmissao));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function vincularProtocoloDocsPmrcDocumento(
  documentoId: string,
  protocolo: string
): Promise<void> {
  const path = `documentos_rh/${documentoId}`;
  try {
    await updateDoc(doc(db, 'documentos_rh', documentoId), {
      externalDocId: protocolo.trim().slice(0, 128),
      updatedAt: serverTimestamp(),
    });
    invalidateRepoCache('documentos_rh');
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Ponte nativa para o futuro Sistema de Estágio Probatório (SGEP):
 * Empossa o candidato, incrementa vaga ocupada no cargo e gera registro em `servidores_admissoes`
 * já com o marco legal de +36 meses.
 */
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
  const path = `servidores_admissoes/${admissaoId}`;
  const fimProbatorio =
    params.regimeJuridico === 'estatutario'
      ? calcularFimEstagioProbatorio(params.dataExercicio)
      : undefined;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'candidatos', params.candidato.id), {
      status: 'empossado',
      compareceu: true,
      naoCompareceu: false,
      documentacaoOk: true,
      updatedAt: serverTimestamp(),
    });

    if (params.candidato.cargoId) {
      batch.update(doc(db, 'cargos_vagas', params.candidato.cargoId), {
        vagasOcupadas: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(
      doc(db, 'servidores_admissoes', admissaoId),
      limparUndefined({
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarServidoresAdmissoes(
  max = 200,
  forceRefresh = false
): Promise<ServidorAdmissao[]> {
  const path = 'servidores_admissoes';
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<ServidorAdmissao>('servidores_admissoes', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `servidores_admissoes:${max}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(max)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as ServidorAdmissao) }))
          .sort((a, b) => b.dataExercicio.localeCompare(a.dataExercicio));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh,
    { fetchedLimit: max, isComplete: (data) => data.length < max }
  );
}

// =============================================================================
// 5. ESTÁGIOS (CIEE): ESTAGIÁRIOS, CONTRATOS, TUTORES, OPORTUNIDADES E FOLHA
// =============================================================================

export async function listarEstagiarios(max = 300, forceRefresh = false): Promise<Estagiario[]> {
  const path = 'estagiarios';
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<Estagiario>('estagiarios', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `estagiarios:${max}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(max)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Estagiario) }))
          .sort((a, b) => a.nome.localeCompare(b.nome));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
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
  const path = `estagiarios/${id}`;

  try {
    const payload = limparUndefined({
      nome: dados.nome.trim().slice(0, 180),
      cpf: cpfLimpo,
      cpfMascarado: mascararCPF(cpfLimpo),
      rg: dados.rg?.trim().slice(0, 30),
      dataNascimento: dados.dataNascimento?.trim().slice(0, 10),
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
      observacoes: dados.observacoes?.trim().slice(0, 2000),
    });

    if (estagiarioId) {
      await updateDoc(doc(db, 'estagiarios', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'estagiarios', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    invalidateRepoCache('estagiarios');
    await registrarAuditoriaLGPD({
      acao: estagiarioId ? 'atualizar' : 'criar',
      entidade: 'estagiarios',
      entidadeId: id,
      resumo: `${estagiarioId ? 'Atualizado' : 'Cadastrado'} estagiário ${dados.nome} (${dados.secretaria})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, estagiarioId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function listarContratosEstagiario(
  estagiarioId: string,
  forceRefresh = false
): Promise<ContratoEstagio[]> {
  const path = `estagiarios/${estagiarioId}/contratos`;
  return getCachedOrFetch(
    `estagiarios_contratos:${estagiarioId}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(50)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as ContratoEstagio) }))
          .sort((a, b) => b.dataFinal.localeCompare(a.dataFinal));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function salvarContratoEstagioERecalcular(
  estagiarioId: string,
  dados: Omit<ContratoEstagio, 'id' | 'estagiarioId' | 'prazoMeses' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  contratoId?: string
): Promise<{ contratoId: string; mesesAcumulados: number }> {
  const user = exigirUsuarioAutenticado();
  const id = contratoId || gerarIdSeguro('ctr');
  const path = `estagiarios/${estagiarioId}/contratos/${id}`;
  const prazoMeses = calcularPrazoMesesContrato(dados.dataInicio, dados.dataFinal);

  try {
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
    });

    if (contratoId) {
      await updateDoc(doc(db, 'estagiarios', estagiarioId, 'contratos', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'estagiarios', estagiarioId, 'contratos', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Recalcula soma de meses no CNPJ (regra legada Texto49 = Sum(PrazoAutomatico))
    const todosContratos = await listarContratosEstagiario(estagiarioId, true);
    const mesesAcumulados = arredondar2(
      todosContratos.reduce((acc, c) => acc + (c.prazoMeses || 0), 0)
    );
    await updateDoc(doc(db, 'estagiarios', estagiarioId), {
      mesesAcumuladosCnpj: mesesAcumulados,
      updatedAt: serverTimestamp(),
    });
    invalidateRepoCache('estagiarios');

    await registrarAuditoriaLGPD({
      acao: contratoId ? 'atualizar' : 'criar',
      entidade: 'contratos_estagio',
      entidadeId: id,
      resumo: `Contrato ${dados.numeroContrato} (${prazoMeses}m) — acumulado CNPJ: ${mesesAcumulados}m`,
    });
    return { contratoId: id, mesesAcumulados };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarTutores(max = 150, forceRefresh = false): Promise<TutorEstagio[]> {
  const path = 'tutores';
  return getCachedOrFetch(
    `tutores:${max}`,
    TTL_MEDIO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(max)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as TutorEstagio) }))
          .sort((a, b) => a.nome.localeCompare(b.nome));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function salvarTutor(
  dados: Omit<TutorEstagio, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  tutorId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = tutorId || gerarIdSeguro('tut');
  const path = `tutores/${id}`;
  try {
    const payload = limparUndefined({
      nome: dados.nome.trim().slice(0, 160),
      matricula: dados.matricula?.trim().slice(0, 40),
      cargo: dados.cargo?.trim().slice(0, 140),
      formacao: dados.formacao?.trim().slice(0, 140),
      registroConselho: dados.registroConselho?.trim().slice(0, 60),
      secretaria: dados.secretaria.trim().slice(0, 160),
      email: dados.email?.trim().slice(0, 180),
      telefone: dados.telefone?.trim().slice(0, 40),
      ativo: dados.ativo,
    });
    if (tutorId) {
      await updateDoc(doc(db, 'tutores', id), { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(db, 'tutores', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    invalidateRepoCache('tutores');
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarOportunidadesEstagio(
  max = 100,
  forceRefresh = false
): Promise<OportunidadeEstagio[]> {
  const path = 'oportunidades_estagio';
  return getCachedOrFetch(
    `oportunidades_estagio:${max}`,
    TTL_MEDIO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(max)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as OportunidadeEstagio) }));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function listarFolhasEstagio(max = 48, forceRefresh = false): Promise<FolhaEstagio[]> {
  const path = 'folhas_estagio';
  return getCachedOrFetch(
    `folhas_estagio:${max}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(max)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as FolhaEstagio) }))
          .sort((a, b) => b.competencia.localeCompare(a.competencia));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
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
  const path = `folhas_estagio/${folhaId}`;

  try {
    const existingSnap = await getDoc(doc(db, 'folhas_estagio', folhaId));
    if (existingSnap.exists()) return folhaId;

    await setDoc(
      doc(db, 'folhas_estagio', folhaId),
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    invalidateRepoCache('folhas_estagio');
    await registrarAuditoriaLGPD({
      acao: 'criar',
      entidade: 'folhas_estagio',
      entidadeId: folhaId,
      resumo: `Aberta folha de estágio competência ${competencia}`,
    });
    return folhaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listarLancamentosFolha(
  folhaId: string,
  forceRefresh = false
): Promise<LancamentoFolhaEstagio[]> {
  const path = `folhas_estagio/${folhaId}/lancamentos`;
  return getCachedOrFetch(
    `folhas_lancamentos:${folhaId}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(400)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as LancamentoFolhaEstagio) }))
          .sort((a, b) => a.estagiarioNome.localeCompare(b.estagiarioNome));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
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
  await updateDoc(doc(db, 'folhas_estagio', folhaId), {
    totalEstagiarios: totais.totalEstagiarios,
    totalLiquido: totais.totalLiquido,
    totalTaxaCiee: totais.totalTaxaCiee,
    updatedAt: serverTimestamp(),
  });
  invalidateRepoCache('folhas_estagio');
  invalidateRepoCache(`folhas_lancamentos:${folhaId}`);
}

export async function salvarLancamentoFolhaEstagio(
  params: { folha: FolhaEstagio } & InputLancamentoFolhaEstagio
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  if (!params.folha.id) throw new Error('Folha inválida.');
  const lancId = params.lancamentoId || `lanc_${params.estagiarioId}`;
  const path = `folhas_estagio/${params.folha.id}/lancamentos/${lancId}`;

  const { payloadMutavel } = montarPayloadBaseLancamento(params.folha, params);

  try {
    const ref = doc(db, 'folhas_estagio', params.folha.id, 'lancamentos', lancId);
    const snap = await getDoc(ref);

    if (snap.exists()) {
      await updateDoc(ref, { ...payloadMutavel, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        folhaId: params.folha.id,
        estagiarioId: params.estagiarioId,
        ...payloadMutavel,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recalcularTotaisFolhaEstagio(params.folha.id);
    return lancId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function salvarLancamentosEmLote(
  folha: FolhaEstagio,
  itens: InputLancamentoFolhaEstagio[],
  idsExistentes?: Set<string>
): Promise<number> {
  const user = exigirUsuarioAutenticado();
  if (!folha.id) throw new Error('Folha inválida.');
  if (itens.length === 0) return 0;

  const folhaId = folha.id;
  const path = `folhas_estagio/${folhaId}/lancamentos`;

  try {
    let existentes = idsExistentes;
    if (!existentes) {
      const atuais = await listarLancamentosFolha(folhaId, true);
      existentes = new Set(atuais.map((l) => l.id || `lanc_${l.estagiarioId}`));
    }

    const CHUNK = 350;
    for (let i = 0; i < itens.length; i += CHUNK) {
      const slice = itens.slice(i, i + CHUNK);
      const batch = writeBatch(db);

      for (const item of slice) {
        const lancId = item.lancamentoId || `lanc_${item.estagiarioId}`;
        const ref = doc(db, 'folhas_estagio', folhaId, 'lancamentos', lancId);
        const { payloadMutavel } = montarPayloadBaseLancamento(folha, item);

        if (existentes.has(lancId)) {
          batch.update(ref, {
            ...payloadMutavel,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            folhaId,
            estagiarioId: item.estagiarioId,
            ...payloadMutavel,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    }

    await recalcularTotaisFolhaEstagio(folhaId);
    await registrarAuditoriaLGPD({
      acao: 'atualizar',
      entidade: 'folhas_estagio',
      entidadeId: folhaId,
      resumo: `Lançamento em lote salvo na folha ${folha.competencia}: ${itens.length} estagiário(s) atualizados.`,
    });
    return itens.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function excluirLancamentoFolhaEstagio(
  folhaId: string,
  lancamentoId: string
): Promise<void> {
  const path = `folhas_estagio/${folhaId}/lancamentos/${lancamentoId}`;
  try {
    await deleteDoc(doc(db, 'folhas_estagio', folhaId, 'lancamentos', lancamentoId));
    await recalcularTotaisFolhaEstagio(folhaId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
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
  const path = `folhas_estagio/${folhaId}`;
  try {
    const payload = limparUndefined({
      status: dados.status,
      seiNup: dados.seiNup !== undefined ? dados.seiNup.trim().slice(0, 60) : undefined,
      numeroMemorando:
        dados.numeroMemorando !== undefined
          ? dados.numeroMemorando.trim().slice(0, 40)
          : undefined,
      observacoes:
        dados.observacoes !== undefined ? dados.observacoes.trim().slice(0, 1000) : undefined,
      formulaRegra: dados.formulaRegra,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'folhas_estagio', folhaId), payload);
    invalidateRepoCache('folhas_estagio');
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function finalizarFolhaEstagio(
  folhaId: string,
  seiNup?: string,
  numeroMemorando?: string
): Promise<void> {
  const path = `folhas_estagio/${folhaId}`;
  try {
    await updateDoc(
      doc(db, 'folhas_estagio', folhaId),
      limparUndefined({
        status: 'finalizada',
        seiNup: seiNup !== undefined ? seiNup.trim().slice(0, 60) : undefined,
        numeroMemorando:
          numeroMemorando !== undefined ? numeroMemorando.trim().slice(0, 40) : undefined,
        updatedAt: serverTimestamp(),
      })
    );
    invalidateRepoCache('folhas_estagio');
    await registrarAuditoriaLGPD({
      acao: 'finalizar_folha',
      entidade: 'folhas_estagio',
      entidadeId: folhaId,
      resumo: `Folha de estágio ${folhaId} finalizada e travada para transparência.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reabrirFolhaEstagio(folhaId: string): Promise<void> {
  const path = `folhas_estagio/${folhaId}`;
  try {
    await updateDoc(doc(db, 'folhas_estagio', folhaId), {
      status: 'aberta',
      updatedAt: serverTimestamp(),
    });
    invalidateRepoCache('folhas_estagio');
    await registrarAuditoriaLGPD({
      acao: 'atualizar',
      entidade: 'folhas_estagio',
      entidadeId: folhaId,
      resumo: `Folha de estágio ${folhaId} reaberta pela administração do RH.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =============================================================================
// 6. SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ)
// =============================================================================

export async function listarApenados(max = 250, forceRefresh = false): Promise<Apenado[]> {
  const path = 'apenados';
  if (!forceRefresh) {
    const superset = getSupersetCachedArray<Apenado>('apenados', max);
    if (superset) return superset;
  }
  return getCachedOrFetch(
    `apenados:${max}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(max)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Apenado) }))
          .sort((a, b) => a.nome.localeCompare(b.nome));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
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
  const cpfLimpo = limparDocumento(dados.cpf);
  if (!validarCPF(cpfLimpo)) {
    throw new Error('CPF do apenado inválido.');
  }

  const id = apenadoId || gerarIdSeguro('apen');
  const path = `apenados/${id}`;
  const dataFinalPrevista = calcularDataFinalPena(dados.dataInicio, dados.tempoPenaDias);

  try {
    const payload = limparUndefined({
      nome: dados.nome.trim().slice(0, 180),
      cpf: cpfLimpo,
      cpfMascarado: mascararCPF(cpfLimpo),
      rg: dados.rg?.trim().slice(0, 30),
      processoJudicial: dados.processoJudicial.trim().slice(0, 80),
      varaComarca: dados.varaComarca?.trim().slice(0, 160),
      seiNup: dados.seiNup?.trim().slice(0, 60),
      secretariaLotacao: dados.secretariaLotacao?.trim().slice(0, 160),
      localLotacao: dados.localLotacao?.trim().slice(0, 180),
      responsavelLocal: dados.responsavelLocal?.trim().slice(0, 160),
      dataInicio: dados.dataInicio,
      tempoPenaDias: Math.max(0, Math.round(dados.tempoPenaDias)),
      dataFinalPrevista,
      cargaHorariaTotalPena: arredondar2(Math.max(0, dados.cargaHorariaTotalPena)),
      horasCumpridasTotal: arredondar2(Math.max(0, dados.horasCumpridasTotal)),
      status: dados.status,
      telefone: dados.telefone?.trim().slice(0, 40),
      endereco: dados.endereco?.trim().slice(0, 300),
      observacoes: dados.observacoes?.trim().slice(0, 2000),
    });

    if (apenadoId) {
      await updateDoc(doc(db, 'apenados', id), { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(db, 'apenados', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    invalidateRepoCache('apenados');
    await registrarAuditoriaLGPD({
      acao: apenadoId ? 'atualizar' : 'criar',
      entidade: 'apenados',
      entidadeId: id,
      resumo: `${apenadoId ? 'Atualizado' : 'Cadastrado'} apenado ${dados.nome} (Proc. ${dados.processoJudicial})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarFrequenciasApenado(
  apenadoId: string,
  forceRefresh = false
): Promise<FrequenciaApenado[]> {
  const path = `apenados/${apenadoId}/frequencias`;
  return getCachedOrFetch(
    `apenados_freq:${apenadoId}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(120)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as FrequenciaApenado) }))
          .sort((a, b) => b.competencia.localeCompare(a.competencia));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function registrarFrequenciaApenadoERecalcular(
  apenado: Apenado,
  dados: Omit<FrequenciaApenado, 'id' | 'apenadoId' | 'createdBy' | 'createdAt' | 'updatedAt'>
): Promise<number> {
  const user = exigirUsuarioAutenticado();
  if (!apenado.id) throw new Error('Apenado inválido.');
  // Regra legada FrequenciaEntrada_Apenados: bloqueia frequência sem CPF válido
  if (!validarCPF(apenado.cpf)) {
    throw new Error('O campo CPF do apenado é obrigatório e deve ser válido antes de lançar frequência.');
  }

  const freqId = `freq_${dados.ano}_${String(dados.mes).padStart(2, '0')}`;
  const path = `apenados/${apenado.id}/frequencias/${freqId}`;

  try {
    const ref = doc(db, 'apenados', apenado.id, 'frequencias', freqId);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      apenadoId: apenado.id,
      competencia: dados.competencia,
      ano: dados.ano,
      mes: dados.mes,
      horasTrabalhadas: arredondar2(Math.max(0, dados.horasTrabalhadas)),
      faltas: Math.max(0, Math.round(dados.faltas)),
      conferido: dados.conferido,
      observacoes: dados.observacoes?.trim().slice(0, 600),
    });

    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const todas = await listarFrequenciasApenado(apenado.id, true);
    const totalHoras = arredondar2(todas.reduce((acc, f) => acc + (f.horasTrabalhadas || 0), 0));
    await updateDoc(doc(db, 'apenados', apenado.id), {
      horasCumpridasTotal: totalHoras,
      updatedAt: serverTimestamp(),
    });
    invalidateRepoCache('apenados');
    return totalHoras;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarDocumentosApenado(
  apenadoId: string,
  forceRefresh = false
): Promise<DocumentoApenado[]> {
  const path = `apenados/${apenadoId}/documentos`;
  return getCachedOrFetch(
    `apenados_docs:${apenadoId}`,
    TTL_PADRAO_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(100)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as DocumentoApenado) }))
          .sort((a, b) => b.dataEmissao.localeCompare(a.dataEmissao));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function salvarDocumentoApenado(
  apenadoId: string,
  dados: Omit<DocumentoApenado, 'id' | 'apenadoId' | 'createdBy' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const docId = gerarIdSeguro('docap');
  const path = `apenados/${apenadoId}/documentos/${docId}`;
  try {
    await setDoc(
      doc(db, 'apenados', apenadoId, 'documentos', docId),
      limparUndefined({
        ...dados,
        apenadoId,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    invalidateRepoCache(`apenados_docs:${apenadoId}`);
    await registrarAuditoriaLGPD({
      acao: 'criar',
      entidade: 'documentos_apenados',
      entidadeId: docId,
      resumo: `Gerado expediente ${dados.tipoDocumento} para apenado ${apenadoId}`,
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// =============================================================================
// 7. CONFIGURAÇÕES, MODELOS, FERIADOS & SEED SEGURO SOB DEMANDA
// =============================================================================

export async function listarConfiguracoesRH(
  forceRefresh = false
): Promise<Record<string, ConfiguracaoRH>> {
  const path = 'configuracoes_rh';
  return getCachedOrFetch(
    'configuracoes_rh:all',
    TTL_CONFIG_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(20)));
        const map: Record<string, ConfiguracaoRH> = {};
        for (const d of snap.docs) {
          map[d.id] = { id: d.id, ...(d.data() as ConfiguracaoRH) };
        }
        return map;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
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
  const path = `configuracoes_rh/${chave}`;
  try {
    const ref = doc(db, 'configuracoes_rh', chave);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      chave,
      ...dados,
      updatedBy: user.uid,
    });
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    invalidateRepoCache('configuracoes_rh');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarFeriadosAno(
  ano: number,
  forceRefresh = false
): Promise<FeriadoMunicipal[]> {
  const path = 'feriados';
  return getCachedOrFetch(
    `feriados:${ano}`,
    TTL_FERIADOS_MS,
    async () => {
      try {
        const q = query(collection(db, path), where('ano', '==', ano), limit(100));
        const snap = await getDocsComFallbackCache(q);
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as FeriadoMunicipal) }))
          .sort((a, b) => a.data.localeCompare(b.data));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    forceRefresh
  );
}

export async function sincronizarFeriadosAno(ano: number): Promise<number> {
  const user = exigirUsuarioAutenticado();
  const feriados = gerarFeriadosDoAno(ano);
  const path = 'feriados';
  try {
    const batch = writeBatch(db);
    for (const f of feriados) {
      batch.set(
        doc(db, 'feriados', f.id),
        limparUndefined({
          data: f.data,
          ano: f.ano,
          nome: f.nome,
          tipo: f.tipo,
          ativo: f.ativo,
          observacao: f.observacao,
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    await batch.commit();
    invalidateRepoCache(`feriados:${ano}`);
    return feriados.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function salvarFeriadoCustomizado(
  dados: Omit<FeriadoMunicipal, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const user = exigirUsuarioAutenticado();
  const id = dados.data;
  const path = `feriados/${id}`;
  try {
    const ref = doc(db, 'feriados', id);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      ...dados,
      updatedBy: user.uid,
    });
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    invalidateRepoCache('feriados');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function excluirFeriado(feriadoId: string): Promise<void> {
  const path = `feriados/${feriadoId}`;
  try {
    await deleteDoc(doc(db, 'feriados', feriadoId));
    invalidateRepoCache('feriados');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listarModelosDocumentos(forceRefresh = false): Promise<ModeloDocumento[]> {
  const path = 'document_templates';
  return getCachedOrFetch(
    'document_templates:all',
    TTL_CONFIG_MS,
    async () => {
      try {
        const snap = await getDocsComFallbackCache(query(collection(db, path), limit(100)));
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as ModeloDocumento) }))
          .sort((a, b) => a.titulo.localeCompare(b.titulo));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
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
  const path = `document_templates/${id}`;
  try {
    const ref = doc(db, 'document_templates', id);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      ...dados,
      updatedBy: user.uid,
    });
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    invalidateRepoCache('document_templates');
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Bootstrap explícito e idempotente acionado pelo Administrador de RH:
 * Carrega os parâmetros institucionais da PMRC (CNPJ, taxas CIEE, assinantes, lembretes),
 * o calendário do ano corrente e os 10 modelos oficiais de documentos.
 */
export async function inicializarBaseInstitucional(anoAtual = new Date().getFullYear()): Promise<{
  jaInicializado: boolean;
  itensCriados: number;
}> {
  const user = exigirUsuarioAutenticado();
  const sentinelRef = doc(db, 'configuracoes_rh', 'institucional_prefeitura');
  const sentinelSnap = await getDoc(sentinelRef);
  if (sentinelSnap.exists()) {
    return { jaInicializado: true, itensCriados: 0 };
  }

  let itensCriados = 0;
  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'configuracoes_rh', 'institucional_prefeitura'), {
      chave: 'institucional_prefeitura',
      titulo: 'Dados Institucionais — Prefeitura de Rio Claro/RJ',
      orgaoNome: DADOS_INSTITUCIONAIS_PADRAO.orgaoNome,
      cnpj: DADOS_INSTITUCIONAIS_PADRAO.cnpj,
      enderecoInstitucional: DADOS_INSTITUCIONAIS_PADRAO.enderecoInstitucional,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    batch.set(doc(db, 'configuracoes_rh', 'parametros_estagio'), {
      chave: 'parametros_estagio',
      titulo: 'Parâmetros Financeiros de Estágios (CIEE)',
      valorBolsa: PARAMETROS_ESTAGIO_PADRAO.valorBolsa,
      valorTransporte: PARAMETROS_ESTAGIO_PADRAO.valorTransporte,
      valorTaxaCiee: PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee,
      prazoPadraoMeses: PARAMETROS_ESTAGIO_PADRAO.prazoPadraoMeses,
      tetoMesesCnpj: PARAMETROS_ESTAGIO_PADRAO.tetoMesesCnpj,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    batch.set(doc(db, 'configuracoes_rh', 'assinantes_oficiais'), {
      chave: 'assinantes_oficiais',
      titulo: 'Assinantes Oficiais do DRH / Administração',
      assinanteDiretorNome: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
      assinanteDiretorCargo: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
      assinanteDiretorMatricula: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorMatricula,
      assinanteSecretarioNome: DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioNome,
      assinanteSecretarioCargo: DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioCargo,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    batch.set(doc(db, 'configuracoes_rh', 'comissao_heteroidentificacao'), {
      chave: 'comissao_heteroidentificacao',
      titulo: 'Comissão de Heteroidentificação (Cota Racial)',
      textoConteudo: DADOS_INSTITUCIONAIS_PADRAO.comissaoHeteroidentificacao,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    batch.set(doc(db, 'configuracoes_rh', 'lembretes_mural'), {
      chave: 'lembretes_mural',
      titulo: 'Mural de Lembretes da Equipe de RH',
      textoConteudo: `• Conferir contratos de estágio próximos do vencimento e teto legal de 24 meses.\n• Fechar a Folha de Estágios e exportar o pacote de 4 PDFs para o Portal da Transparência.\n• Remeter frequências mensais dos prestadores de serviços comunitários ao TJ-RJ via SEI.\n• Atualizado em ${hojeISO()}.`,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    for (const tpl of CATALOGO_MODELOS_PADRAO) {
      batch.set(doc(db, 'document_templates', tpl.id), {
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      itensCriados++;
    }

    await batch.commit();
    invalidateRepoCache('configuracoes_rh', 'document_templates');
    const feriadosCriados = await sincronizarFeriadosAno(anoAtual);
    itensCriados += feriadosCriados;

    await registrarAuditoriaLGPD({
      acao: 'criar',
      entidade: 'configuracoes_rh',
      resumo: `Base institucional PMRC inicializada (${itensCriados} itens: parâmetros, modelos e calendário ${anoAtual}).`,
    });

    return { jaInicializado: false, itensCriados };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'configuracoes_rh');
  }
}
