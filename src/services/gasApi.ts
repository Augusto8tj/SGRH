import type {
  AuditLog,
  NivelUsuarioGas,
  PerfilUsuario,
  UsuarioPerfil,
  UsuarioPreferencias,
} from '../types/database.ts';
import { limparTodoCacheLocal } from './localDbCache.ts';

// =============================================================================
// CLIENTE GOOGLE APPS SCRIPT (GAS) — SGRH-PMRC (BANCO EM GOOGLE SHEETS)
// Compatível com a arquitetura leve Docs PMRC / SGEP (Rio Claro – RJ)
// - GET ?action=GET_ALL&token=... para leituras rápidas (fora do LockService)
// - POST com Content-Type: text/plain;charset=utf-8 (evita preflight CORS)
// - Token de sessão mantido apenas em memória JS (nunca grava senha/hash/token em localStorage)
// - Cache local de leitura offline limpo automaticamente ao sair ou trocar de matrícula
// =============================================================================

export const GAS_URL_STORAGE_KEY = 'sgrh_pmrc_gas_webapp_override_v2';
const LEGACY_GAS_URL_STORAGE_KEY = 'sgrh_pmrc_gas_webapp_url_v1';
const LAST_MATRICULA_STORAGE_KEY = 'sgrh_pmrc_last_matricula_v1';
const OFFLINE_SNAPSHOT_STORAGE_KEY = 'sgrh_pmrc_gas_offline_snapshot_v1';
const LOCK_TIMEOUT_PREF_KEY = 'sgrh_pmrc_inactivity_minutes_v1';
const SHARED_PC_USER_STORAGE_KEYS = [
  OFFLINE_SNAPSHOT_STORAGE_KEY,
  'sgrh_central_docs_produzidos_v1',
  'sgrh_suporte_ia_chat_v1',
  'sgrh_docs_pmrc_envios_v1',
  'sgrh_pmrc_lotes_edital_v1',
  'sgrh_pmrc_lotes_excluidos_v1',
  'sgrh_pmrc_lotes_desistencia_v1',
  'sgrh_pmrc_lotes_desistencia_excluidos_v1',
];

/**
 * URL oficial estável da implantação do Web App (Google Apps Script) embutida no projeto
 * para que todas as cópias do SGRH-PMRC funcionem imediatamente sem necessidade de colar link.
 */
export const DEFAULT_GAS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbyM9rlHTbW30NmbztUAVc7bXidog1JKb08LJsZgRY115cwAso-mNx4FSu9UKqIy2Mmj/exec';

export type ColecaoGas =
  | 'usuarios'
  | 'cargos_vagas'
  | 'solicitacoes'
  | 'solicitacoes_itens'
  | 'candidatos'
  | 'documentos_rh'
  | 'servidores_admissoes'
  | 'tutores'
  | 'estagiarios'
  | 'contratos_estagio'
  | 'oportunidades_estagio'
  | 'folhas_estagio'
  | 'folhas_estagio_lancamentos'
  | 'apenados'
  | 'apenados_frequencias'
  | 'apenados_documentos'
  | 'document_templates'
  | 'feriados'
  | 'configuracoes_rh'
  | 'audit_logs';

export interface GasResponseBase {
  success: boolean;
  error?: string;
  code?: string;
  [key: string]: unknown;
}

export interface GasPingResult {
  success: boolean;
  sistema?: string;
  versao?: string;
  planilha?: string;
  timezone?: string;
  driveDossiesConfigurado?: boolean;
  driveDossiesFolderId?: string;
  driveFotosConfigurado?: boolean;
  driveFotosFolderId?: string;
  error?: string;
}

export interface GasSessionState {
  token: string | null;
  user: UsuarioPerfil | null;
  senhaProvisoria: boolean;
}

export interface GasAllDataSnapshot {
  syncedAt: string;
  collections: Partial<Record<ColecaoGas, Array<Record<string, unknown>>>>;
}

export interface GasBatchOperation {
  colecao: ColecaoGas;
  id: string;
  record: Record<string, unknown>;
  merge?: boolean;
}

export interface GasDriveFileItem {
  id: string;
  name: string;
  url: string;
  updatedAt: string;
  sizeBytes: number;
}

// =============================================================================
// 1. SESSÃO EM MEMÓRIA (NUNCA GRAVA SENHA, HASH OU TOKEN EM LOCALSTORAGE)
// =============================================================================

let currentSession: GasSessionState = {
  token: null,
  user: null,
  senhaProvisoria: false,
};

const sessionListeners = new Set<(state: GasSessionState) => void>();
const beforeLogoutHooks = new Set<() => Promise<void>>();

export function registerBeforeLogoutHook(hook: () => Promise<void>): () => void {
  beforeLogoutHooks.add(hook);
  return () => {
    beforeLogoutHooks.delete(hook);
  };
}

function notifySessionListeners() {
  const snapshot: GasSessionState = {
    token: currentSession.token,
    user: currentSession.user ? { ...currentSession.user } : null,
    senhaProvisoria: currentSession.senhaProvisoria,
  };
  for (const listener of sessionListeners) {
    listener(snapshot);
  }
}

export function getSessionState(): GasSessionState {
  return currentSession;
}

export function getSessionToken(): string | null {
  return currentSession.token;
}

export function getCurrentUser(): UsuarioPerfil | null {
  return currentSession.user;
}

export function subscribeSession(listener: (state: GasSessionState) => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function setActiveSession(
  token: string,
  user: UsuarioPerfil,
  senhaProvisoria = false
): void {
  // Segurança para computadores compartilhados: ao trocar de matrícula, limpa cache do servidor anterior
  try {
    const ultimaMatricula = window.localStorage.getItem(LAST_MATRICULA_STORAGE_KEY);
    const novaMatricula = normalizarMatricula(user.matricula || user.uid);
    if (ultimaMatricula && ultimaMatricula !== novaMatricula) {
      limparCachesUsuarioLocal();
    }
    if (novaMatricula) {
      window.localStorage.setItem(LAST_MATRICULA_STORAGE_KEY, novaMatricula);
    }
  } catch {
    // ignora storage bloqueado
  }

  currentSession = {
    token,
    user,
    senhaProvisoria,
  };
  notifySessionListeners();
}

export function updateCurrentUserInMemory(patch: Partial<UsuarioPerfil>, senhaProvisoria?: boolean): void {
  if (!currentSession.user) return;
  currentSession = {
    ...currentSession,
    user: { ...currentSession.user, ...patch },
    senhaProvisoria:
      senhaProvisoria !== undefined ? senhaProvisoria : currentSession.senhaProvisoria,
  };
  notifySessionListeners();
}

export function clearActiveSession(): void {
  currentSession = {
    token: null,
    user: null,
    senhaProvisoria: false,
  };
  limparCachesUsuarioLocal();
  notifySessionListeners();
}

export function limparCachesUsuarioLocal(): void {
  void limparTodoCacheLocal();
  try {
    for (const key of SHARED_PC_USER_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.clear();
    }
  } catch {
    // ignora storage bloqueado
  }
}

// =============================================================================
// 2. CONFIGURAÇÃO E VALIDAÇÃO DA URL DO WEB APP (GOOGLE APPS SCRIPT)
// =============================================================================

export function validarUrlGasWebApp(urlRaw: string): { valida: boolean; urlLimpa: string; erro?: string } {
  const limpa = (urlRaw || '').trim();
  if (!limpa) {
    return { valida: false, urlLimpa: '', erro: 'Informe a URL do Web App do Google Apps Script.' };
  }
  try {
    const parsed = new URL(limpa);
    const hostOk =
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com');
    if (!hostOk) {
      return {
        valida: false,
        urlLimpa: limpa,
        erro: 'A URL deve ser um Web App HTTPS oficial do Google Apps Script (https://script.google.com/macros/s/.../exec).',
      };
    }
    return { valida: true, urlLimpa: parsed.toString() };
  } catch {
    return {
      valida: false,
      urlLimpa: limpa,
      erro: 'URL inválida. Copie o link completo gerado na implantação do Apps Script.',
    };
  }
}

export function getGasWebAppUrl(): string {
  try {
    // Limpa eventual URL temporária antiga para garantir uso da implantação estável oficial
    if (window.localStorage.getItem(LEGACY_GAS_URL_STORAGE_KEY)) {
      window.localStorage.removeItem(LEGACY_GAS_URL_STORAGE_KEY);
    }
    const saved = window.localStorage.getItem(GAS_URL_STORAGE_KEY);
    if (saved && validarUrlGasWebApp(saved).valida) {
      return saved.trim();
    }
  } catch {
    // ignora storage bloqueado
  }
  const envUrl = (import.meta.env?.VITE_GAS_WEBAPP_URL as string | undefined)?.trim();
  if (envUrl && validarUrlGasWebApp(envUrl).valida) {
    return envUrl;
  }
  return DEFAULT_GAS_WEBAPP_URL;
}

export function isUsingCustomGasUrl(): boolean {
  try {
    const saved = window.localStorage.getItem(GAS_URL_STORAGE_KEY);
    return Boolean(saved && saved.trim() && saved.trim() !== DEFAULT_GAS_WEBAPP_URL);
  } catch {
    return false;
  }
}

export function setGasWebAppUrl(url: string): string {
  const check = validarUrlGasWebApp(url);
  if (!check.valida) {
    throw new Error(check.erro || 'URL do Google Apps Script inválida.');
  }
  try {
    window.localStorage.removeItem(LEGACY_GAS_URL_STORAGE_KEY);
    if (check.urlLimpa === DEFAULT_GAS_WEBAPP_URL) {
      window.localStorage.removeItem(GAS_URL_STORAGE_KEY);
    } else {
      window.localStorage.setItem(GAS_URL_STORAGE_KEY, check.urlLimpa);
    }
  } catch {
    // ignora storage bloqueado
  }
  return check.urlLimpa;
}

export function resetGasWebAppUrlToDefault(): string {
  try {
    window.localStorage.removeItem(LEGACY_GAS_URL_STORAGE_KEY);
    window.localStorage.removeItem(GAS_URL_STORAGE_KEY);
  } catch {
    // ignora storage bloqueado
  }
  return DEFAULT_GAS_WEBAPP_URL;
}

export function isGasConfigured(): boolean {
  return Boolean(getGasWebAppUrl());
}

export function getTempoBloqueioInatividadeMin(): 10 | 15 | 20 | 30 {
  const fromUser = currentSession.user?.preferencias?.tempoBloqueioMin;
  if (fromUser === 10 || fromUser === 15 || fromUser === 20 || fromUser === 30) {
    return fromUser;
  }
  try {
    const raw = Number(window.localStorage.getItem(LOCK_TIMEOUT_PREF_KEY));
    if (raw === 10 || raw === 15 || raw === 20 || raw === 30) {
      return raw;
    }
  } catch {
    // ignora
  }
  return 15;
}

export function setTempoBloqueioInatividadeLocal(minutos: 10 | 15 | 20 | 30): void {
  try {
    window.localStorage.setItem(LOCK_TIMEOUT_PREF_KEY, String(minutos));
  } catch {
    // ignora
  }
}

export function normalizarMatricula(valor: string): string {
  return (valor || '').trim().toUpperCase().replace(/\s+/g, '');
}

// =============================================================================
// 3. NORMALIZAÇÃO DE PERFIL (DOCS PMRC <-> SGRH)
// =============================================================================

export function inferirPerfilSgrhDeNivel(
  nivel: NivelUsuarioGas,
  perfilExplicito?: string
): PerfilUsuario {
  const validos: PerfilUsuario[] = [
    'admin_rh',
    'operador_concursos',
    'operador_estagios',
    'operador_comunitario',
    'consulta_secretaria',
  ];
  if (perfilExplicito && validos.includes(perfilExplicito as PerfilUsuario)) {
    return perfilExplicito as PerfilUsuario;
  }
  if (nivel === 'ADMIN') return 'admin_rh';
  if (nivel === 'RH') return 'operador_concursos';
  return 'consulta_secretaria';
}

export function inferirNivelGasDePerfil(perfil: PerfilUsuario): NivelUsuarioGas {
  if (perfil === 'admin_rh') return 'ADMIN';
  if (
    perfil === 'operador_concursos' ||
    perfil === 'operador_estagios' ||
    perfil === 'operador_comunitario'
  ) {
    return 'RH';
  }
  return 'PADRAO';
}

export function normalizarUsuarioGas(raw: Record<string, unknown>): UsuarioPerfil {
  let prefs: UsuarioPreferencias = {};
  if (raw.preferencias && typeof raw.preferencias === 'object' && !Array.isArray(raw.preferencias)) {
    prefs = raw.preferencias as UsuarioPreferencias;
  } else if (typeof raw.preferenciasJson === 'string' && raw.preferenciasJson.trim()) {
    try {
      const parsed = JSON.parse(raw.preferenciasJson) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        prefs = parsed as UsuarioPreferencias;
      }
    } catch {
      prefs = {};
    }
  }

  const nivelRaw = String(raw.nivel || 'PADRAO').toUpperCase();
  const nivel: NivelUsuarioGas =
    nivelRaw === 'ADMIN' || nivelRaw === 'RH' || nivelRaw === 'PADRAO'
      ? nivelRaw
      : 'PADRAO';

  const perfil = inferirPerfilSgrhDeNivel(
    nivel,
    typeof raw.perfil === 'string' ? raw.perfil : prefs.perfilSgrh
  );
  const id = String(raw.id || raw.uid || raw.matricula || '');
  const matricula = String(raw.matricula || id || '').trim();
  const email =
    String(raw.email || prefs.email || '').trim() ||
    `${matricula.toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'servidor'}@rioclaro.rj.gov.br`;

  const ativoRaw = raw.ativo;
  const ativo =
    typeof ativoRaw === 'boolean'
      ? ativoRaw
      : ['SIM', 'TRUE', '1', 'ATIVO'].includes(String(ativoRaw || '').trim().toUpperCase());

  return {
    id,
    uid: id,
    matricula,
    nome: String(raw.nome || 'Servidor PMRC').trim(),
    email,
    nivel,
    perfil,
    secretaria: raw.secretaria ? String(raw.secretaria).trim() : '',
    departamento: raw.departamento ? String(raw.departamento).trim() : '',
    cargo: raw.cargo ? String(raw.cargo).trim() : '',
    funcaoGratificada: raw.funcaoGratificada ? String(raw.funcaoGratificada).trim() : '',
    ativo,
    senhaProvisoria: Boolean(raw.senhaProvisoria),
    falhasLogin: Number(raw.falhasLogin || 0),
    bloqueadoAte: raw.bloqueadoAte ? String(raw.bloqueadoAte) : '',
    preferencias: prefs,
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
  };
}

// =============================================================================
// 4. TRANSPORTE HTTP (GET + POST text/plain SEM CORS PREFLIGHT + RETRY 15s)
// =============================================================================

export class GasSessionExpiredError extends Error {
  constructor(message = 'Sua sessão expirou. Faça login novamente.') {
    super(message);
    this.name = 'GasSessionExpiredError';
  }
}

export function extrairMensagemErroAmigavel(
  error: unknown,
  fallback = 'Ocorreu um erro ao comunicar com a planilha do SGRH.'
): string {
  if (!error) return fallback;
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error);
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (lower.includes('aborted') || lower.includes('timeout')) {
    return 'A planilha do Google demorou para responder (cold start). Tente novamente em alguns segundos.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Não foi possível conectar ao Web App do Google Apps Script. Verifique a internet e se a implantação está publicada com acesso "Qualquer pessoa".';
  }
  return raw;
}

async function fetchComTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

function exigirUrlConfigurada(urlOverride?: string): string {
  const url = (urlOverride || getGasWebAppUrl()).trim();
  const check = validarUrlGasWebApp(url);
  if (!check.valida) {
    throw new Error(
      'Planilha do SGRH ainda não conectada. Clique em "Configurar Planilha / code.gs" para informar a URL do Web App.'
    );
  }
  return check.urlLimpa;
}

export async function getGasWithRetry<T extends GasResponseBase>(
  params: Record<string, string>,
  options?: { timeoutMs?: number; retries?: number; urlOverride?: string }
): Promise<T> {
  const baseUrl = exigirUrlConfigurada(options?.urlOverride);
  const timeoutMs = options?.timeoutMs ?? 20000;
  const retries = options?.retries ?? 1;

  const urlObj = new URL(baseUrl);
  for (const [k, v] of Object.entries(params)) {
    urlObj.searchParams.set(k, v);
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchComTimeout(
        urlObj.toString(),
        { method: 'GET' },
        timeoutMs
      );
      const text = await res.text();
      let json: T;
      try {
        json = JSON.parse(text) as T;
      } catch {
        throw new Error(
          'Resposta inválida do Apps Script. Confirme se a implantação Web App está publicada como "Executar como: Eu" e "Quem pode acessar: Qualquer pessoa".'
        );
      }
      if (json.code === 'SESSION_EXPIRED') {
        clearActiveSession();
        throw new GasSessionExpiredError(json.error || 'Sessão expirada.');
      }
      if (!res.ok || json.success === false) {
        throw new Error(json.error || `Erro na comunicação com a planilha (HTTP ${res.status}).`);
      }
      return json;
    } catch (err) {
      lastError = err;
      if (err instanceof GasSessionExpiredError) throw err;
      const msg = err instanceof Error ? err.message : '';
      const ehErroRegra =
        msg.includes('Permissão') ||
        msg.includes('inválida') ||
        msg.includes('bloqueada') ||
        msg.includes('incorreta');
      if (ehErroRegra || attempt >= retries) {
        throw err;
      }
      await new Promise((r) => window.setTimeout(r, 700));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Falha ao consultar o Google Apps Script.');
}

/**
 * POST obrigatório com `Content-Type: text/plain;charset=utf-8` para evitar preflight CORS no GAS.
 * Inclui timeout (15s padrão) e 1 retry automático em falhas de rede/cold-start.
 */
export async function postGasWithRetry<T extends GasResponseBase>(
  payload: Record<string, unknown>,
  options?: { timeoutMs?: number; retries?: number; urlOverride?: string; attachToken?: boolean }
): Promise<T> {
  const baseUrl = exigirUrlConfigurada(options?.urlOverride);
  const timeoutMs = options?.timeoutMs ?? 15000;
  const retries = options?.retries ?? 1;
  const attachToken = options?.attachToken !== false;

  const bodyObj: Record<string, unknown> = { ...payload };
  if (attachToken && !bodyObj.token && currentSession.token) {
    bodyObj.token = currentSession.token;
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchComTimeout(
        baseUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(bodyObj),
        },
        timeoutMs
      );

      const text = await res.text();
      let json: T;
      try {
        json = JSON.parse(text) as T;
      } catch {
        throw new Error(
          'O Web App retornou HTML em vez de JSON. Verifique se a URL termina em /exec e se o acesso está como "Qualquer pessoa".'
        );
      }

      if (json.code === 'SESSION_EXPIRED') {
        clearActiveSession();
        throw new GasSessionExpiredError(json.error || 'Sessão expirada. Entre novamente.');
      }

      if (!res.ok || json.success === false) {
        throw new Error(json.error || `Erro ao gravar na planilha (HTTP ${res.status}).`);
      }

      return json;
    } catch (err) {
      lastError = err;
      if (err instanceof GasSessionExpiredError) throw err;
      const msg = err instanceof Error ? err.message : '';
      const ehErroRegra =
        msg.includes('incorret') ||
        msg.includes('bloquead') ||
        msg.includes('inativ') ||
        msg.includes('Permissão') ||
        msg.includes('obrigat') ||
        msg.includes('já cadastrad') ||
        msg.includes('Senha') ||
        msg.includes('URL') ||
        msg.includes('HTML em vez de JSON');
      if (ehErroRegra || attempt >= retries) {
        throw err;
      }
      await new Promise((r) => window.setTimeout(r, 800));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Falha de comunicação com o Apps Script.');
}

// =============================================================================
// 5. CACHE LOCAL OFFLINE DE LEITURA (LOCALSTORAGE — SEM DADOS DE SENHA/TOKEN)
// =============================================================================

export function salvarSnapshotOfflineLeitura(snapshot: GasAllDataSnapshot): void {
  try {
    // Salva resumo leve (exclui candidatos se gigantes para não estourar cota de 5MB do localStorage;
    // candidatos completos já ficam no IndexedDB via localDbCache.ts)
    const leve: GasAllDataSnapshot = {
      syncedAt: snapshot.syncedAt,
      collections: { ...snapshot.collections },
    };
    if (Array.isArray(leve.collections.candidatos) && leve.collections.candidatos.length > 600) {
      delete leve.collections.candidatos;
    }
    delete leve.collections.usuarios;
    window.localStorage.setItem(OFFLINE_SNAPSHOT_STORAGE_KEY, JSON.stringify(leve));
  } catch {
    // ignora quota excedida no localStorage
  }
}

export function lerSnapshotOfflineLeitura(): GasAllDataSnapshot | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GasAllDataSnapshot;
    if (!parsed || typeof parsed !== 'object' || !parsed.collections) return null;
    return parsed;
  } catch {
    return null;
  }
}

// =============================================================================
// 6. ENDPOINTS DE AUTENTICAÇÃO, USUÁRIOS, DADOS E DRIVE DOSSIÊS
// =============================================================================

export async function testarConexaoGas(urlOverride?: string): Promise<GasPingResult> {
  return getGasWithRetry<GasPingResult & GasResponseBase>(
    { action: 'PING' },
    { timeoutMs: 15000, retries: 1, urlOverride }
  );
}

export async function loginComMatricula(params: {
  matricula: string;
  senha: string;
}): Promise<{ token: string; user: UsuarioPerfil; senhaProvisoria: boolean }> {
  const res = await postGasWithRetry<
    GasResponseBase & {
      token?: string;
      user?: Record<string, unknown>;
      senhaProvisoria?: boolean;
    }
  >(
    {
      action: 'LOGIN',
      matricula: normalizarMatricula(params.matricula),
      senha: params.senha,
    },
    { attachToken: false, timeoutMs: 15000, retries: 1 }
  );

  if (!res.token || !res.user) {
    throw new Error('Resposta de autenticação incompleta do servidor da planilha.');
  }
  const user = normalizarUsuarioGas(res.user);
  const senhaProvisoria = Boolean(res.senhaProvisoria || user.senhaProvisoria);
  user.senhaProvisoria = senhaProvisoria;
  setActiveSession(res.token, user, senhaProvisoria);
  return { token: res.token, user, senhaProvisoria };
}

export async function verificarSenhaDesbloqueio(senha: string): Promise<boolean> {
  const user = currentSession.user;
  if (!user) return false;
  const res = await postGasWithRetry<GasResponseBase & { token?: string; user?: Record<string, unknown> }>(
    {
      action: 'LOGIN',
      matricula: normalizarMatricula(user.matricula),
      senha,
    },
    { attachToken: false, timeoutMs: 15000, retries: 0 }
  );
  if (res.success && res.token && res.user) {
    const normalized = normalizarUsuarioGas(res.user);
    setActiveSession(res.token, normalized, Boolean(res.senhaProvisoria || normalized.senhaProvisoria));
    return true;
  }
  return false;
}

export async function logoutSessaoGas(): Promise<void> {
  // Garante que rascunhos/alterações em andamento (ex.: lotes de convocação) terminem de gravar na nuvem
  // antes de limpar os caches locais do computador compartilhado.
  if (beforeLogoutHooks.size > 0 && currentSession.token) {
    try {
      await Promise.race([
        Promise.allSettled(Array.from(beforeLogoutHooks).map((fn) => fn())),
        new Promise<void>((resolve) => window.setTimeout(resolve, 4000)),
      ]);
    } catch {
      // prossegue com logout com segurança
    }
  }
  const token = currentSession.token;
  clearActiveSession();
  if (token && isGasConfigured()) {
    try {
      await postGasWithRetry(
        { action: 'LOGOUT', token },
        { attachToken: false, timeoutMs: 6000, retries: 0 }
      );
    } catch {
      // logout local já foi concluído com segurança
    }
  }
}

export async function solicitarAcessoOuResetSenha(params: {
  tipo: 'AUTOCADASTRO' | 'RESET_SENHA';
  matricula: string;
  nome?: string;
  secretaria?: string;
  departamento?: string;
  cargo?: string;
  email?: string;
  senhaDesejada?: string;
  motivo?: string;
}): Promise<{ message: string }> {
  const res = await postGasWithRetry<GasResponseBase & { message?: string }>(
    {
      action: 'SOLICITAR_ACESSO',
      tipo: params.tipo,
      matricula: normalizarMatricula(params.matricula),
      nome: params.nome?.trim() || '',
      secretaria: params.secretaria?.trim() || '',
      departamento: params.departamento?.trim() || '',
      cargo: params.cargo?.trim() || '',
      email: params.email?.trim() || '',
      senhaDesejada: params.senhaDesejada || '',
      motivo: params.motivo?.trim() || '',
    },
    { attachToken: false, timeoutMs: 15000, retries: 1 }
  );
  return {
    message:
      res.message ||
      'Solicitação registrada na planilha! Aguarde a aprovação do Administrador do RH.',
  };
}

export async function alterarMinhaSenhaGas(params: {
  senhaAtual: string;
  novaSenha: string;
}): Promise<void> {
  await postGasWithRetry(
    {
      action: 'ALTERAR_SENHA',
      senhaAtual: params.senhaAtual,
      novaSenha: params.novaSenha,
    },
    { timeoutMs: 15000, retries: 0 }
  );
  updateCurrentUserInMemory({ senhaProvisoria: false }, false);
}

export async function salvarPreferenciasUsuarioGas(
  preferencias: UsuarioPreferencias
): Promise<void> {
  if (preferencias.tempoBloqueioMin) {
    setTempoBloqueioInatividadeLocal(preferencias.tempoBloqueioMin);
  }
  await postGasWithRetry(
    {
      action: 'SALVAR_PREFERENCIAS',
      preferencias,
    },
    { timeoutMs: 15000, retries: 1 }
  );
  updateCurrentUserInMemory({
    preferencias: { ...(currentSession.user?.preferencias || {}), ...preferencias },
  });
}

export async function gasGetAll(): Promise<GasAllDataSnapshot> {
  const token = getSessionToken();
  if (!token) throw new GasSessionExpiredError();

  const res = await getGasWithRetry<
    GasResponseBase & {
      syncedAt?: string;
      collections?: Partial<Record<ColecaoGas, Array<Record<string, unknown>>>>;
    }
  >({ action: 'GET_ALL', token }, { timeoutMs: 28000, retries: 1 });

  const snapshot: GasAllDataSnapshot = {
    syncedAt: res.syncedAt || new Date().toISOString(),
    collections: res.collections || {},
  };
  salvarSnapshotOfflineLeitura(snapshot);
  return snapshot;
}

export async function gasGetCollection<T = Record<string, unknown>>(
  colecao: ColecaoGas
): Promise<T[]> {
  const token = getSessionToken();
  if (!token) throw new GasSessionExpiredError();

  const res = await getGasWithRetry<GasResponseBase & { items?: T[] }>(
    { action: 'GET_COLLECTION', colecao, token },
    { timeoutMs: 25000, retries: 1 }
  );
  return Array.isArray(res.items) ? res.items : [];
}

export async function gasUpsertRecord(
  colecao: ColecaoGas,
  id: string,
  record: Record<string, unknown>,
  merge = true
): Promise<void> {
  await postGasWithRetry(
    {
      action: 'UPSERT_RECORD',
      colecao,
      id,
      record,
      merge,
    },
    { timeoutMs: 20000, retries: 1 }
  );
}

export async function gasBatchUpsert(operations: GasBatchOperation[]): Promise<number> {
  if (operations.length === 0) return 0;
  // Quebra em pacotes de 250 registros para manter cada requisição rápida (< 15s) no Apps Script
  const CHUNK_SIZE = 250;
  let total = 0;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const slice = operations.slice(i, i + CHUNK_SIZE);
    await postGasWithRetry(
      {
        action: 'BATCH_UPSERT',
        operations: slice,
      },
      { timeoutMs: 28000, retries: 1 }
    );
    total += slice.length;
  }
  return total;
}

export async function gasDeleteRecord(colecao: ColecaoGas, id: string): Promise<void> {
  await postGasWithRetry(
    {
      action: 'DELETE_RECORD',
      colecao,
      id,
    },
    { timeoutMs: 15000, retries: 1 }
  );
}

export async function gasBatchDelete(colecao: ColecaoGas, ids: string[]): Promise<number> {
  const unicos = Array.from(new Set(ids.filter(Boolean)));
  if (unicos.length === 0) return 0;
  const CHUNK_SIZE = 250;
  let total = 0;
  for (let i = 0; i < unicos.length; i += CHUNK_SIZE) {
    const slice = unicos.slice(i, i + CHUNK_SIZE);
    await postGasWithRetry(
      {
        action: 'BATCH_DELETE',
        colecao,
        ids: slice,
      },
      { timeoutMs: 25000, retries: 1 }
    );
    total += slice.length;
  }
  return total;
}

export async function gasIncrementField(
  colecao: ColecaoGas,
  id: string,
  field: string,
  delta: number
): Promise<void> {
  await postGasWithRetry(
    {
      action: 'INCREMENT_FIELD',
      colecao,
      id,
      field,
      delta,
    },
    { timeoutMs: 15000, retries: 1 }
  );
}

export async function gasLogEvent(params: {
  acao: string;
  referencia?: string;
  detalhes: string;
}): Promise<void> {
  if (!getSessionToken() || !isGasConfigured()) return;
  try {
    await postGasWithRetry(
      {
        action: 'LOG_EVENT',
        acao: params.acao,
        referencia: params.referencia || '',
        detalhes: params.detalhes,
      },
      { timeoutMs: 10000, retries: 0 }
    );
  } catch (err) {
    console.warn('[GAS AuditLog] falha não-bloqueante:', err);
  }
}

// =============================================================================
// 7. GESTÃO ADMINISTRATIVA DE USUÁRIOS & AUDITORIA (EXCLUSIVO ADMIN)
// =============================================================================

export async function adminListarUsuariosGas(): Promise<UsuarioPerfil[]> {
  const res = await postGasWithRetry<GasResponseBase & { usuarios?: Array<Record<string, unknown>> }>(
    { action: 'ADMIN_LISTAR_USUARIOS' },
    { timeoutMs: 15000, retries: 1 }
  );
  return (res.usuarios || [])
    .map(normalizarUsuarioGas)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function adminSalvarUsuarioGas(dados: {
  id?: string;
  nome: string;
  matricula: string;
  nivel: NivelUsuarioGas;
  perfil?: PerfilUsuario;
  secretaria?: string;
  departamento?: string;
  cargo?: string;
  funcaoGratificada?: string;
  email?: string;
  ativo: boolean;
  senhaProvisoria?: string;
}): Promise<UsuarioPerfil> {
  const perfilFinal = dados.perfil || inferirPerfilSgrhDeNivel(dados.nivel);
  const res = await postGasWithRetry<GasResponseBase & { user?: Record<string, unknown> }>(
    {
      action: 'ADMIN_SALVAR_USUARIO',
      usuario: {
        id: dados.id || '',
        nome: dados.nome.trim(),
        matricula: normalizarMatricula(dados.matricula),
        nivel: dados.nivel,
        secretaria: dados.secretaria?.trim() || '',
        departamento: dados.departamento?.trim() || '',
        cargo: dados.cargo?.trim() || '',
        funcaoGratificada: dados.funcaoGratificada?.trim() || '',
        ativo: dados.ativo,
        senhaProvisoria: dados.senhaProvisoria?.trim() || '',
        preferencias: {
          perfilSgrh: perfilFinal,
          email: dados.email?.trim() || '',
        },
      },
    },
    { timeoutMs: 15000, retries: 0 }
  );
  return normalizarUsuarioGas(res.user || {});
}

export async function adminRedefinirSenhaGas(
  userId: string,
  novaSenhaProvisoria: string
): Promise<void> {
  await postGasWithRetry(
    {
      action: 'ADMIN_REDEFINIR_SENHA',
      userId,
      novaSenhaProvisoria,
    },
    { timeoutMs: 15000, retries: 0 }
  );
}

export async function adminExcluirUsuarioGas(userId: string): Promise<void> {
  await postGasWithRetry(
    {
      action: 'ADMIN_EXCLUIR_USUARIO',
      userId,
    },
    { timeoutMs: 15000, retries: 0 }
  );
}

export async function adminListarLogsGas(max = 120): Promise<AuditLog[]> {
  const res = await postGasWithRetry<
    GasResponseBase & {
      logs?: Array<{
        id?: string;
        dataHora?: string;
        usuario?: string;
        acao?: string;
        referencia?: string;
        detalhes?: string;
      }>;
    }
  >({ action: 'ADMIN_LISTAR_LOGS', max }, { timeoutMs: 15000, retries: 1 });

  return (res.logs || []).map((l, idx) => ({
    id: l.id || `log_${idx}`,
    usuarioUid: l.usuario || '',
    usuarioEmail: l.usuario || 'sistema',
    acao: (l.acao as AuditLog['acao']) || 'atualizar',
    entidade: l.referencia || 'sistema',
    entidadeId: l.referencia || undefined,
    resumo: `${l.dataHora ? `[${l.dataHora}] ` : ''}${l.detalhes || ''}`.trim(),
    createdAt: l.dataHora || new Date().toISOString(),
  }));
}

// =============================================================================
// 8. INTEGRAÇÃO GOOGLE DRIVE DOSSIÊS (COMPATÍVEL COM SGEP E DOCS PMRC)
// =============================================================================

export async function salvarConfigDriveDossiesGas(
  folderIdOuUrl: string
): Promise<{ folderId: string; folderName: string }> {
  const res = await postGasWithRetry<
    GasResponseBase & { folderId?: string; folderName?: string }
  >(
    {
      action: 'SALVAR_CONFIG_DRIVE_DOSSIES',
      folderId: folderIdOuUrl.trim(),
    },
    { timeoutMs: 15000, retries: 0 }
  );
  return {
    folderId: res.folderId || folderIdOuUrl.trim(),
    folderName: res.folderName || 'Pasta de Dossiês',
  };
}

export async function arquivarPdfDossieDriveGas(params: {
  serverName: string;
  serverMatricula: string;
  fileName: string;
  pdfBase64: string;
}): Promise<{ fileUrl: string; folderUrl: string; zipName: string }> {
  const res = await postGasWithRetry<
    GasResponseBase & { fileUrl?: string; folderUrl?: string; zipName?: string }
  >(
    {
      action: 'ARQUIVAR_PDF_DOSSIE_DRIVE',
      ...params,
    },
    { timeoutMs: 28000, retries: 0 }
  );
  return {
    fileUrl: res.fileUrl || '',
    folderUrl: res.folderUrl || '',
    zipName: res.zipName || `${params.fileName}.zip`,
  };
}

export async function listarPdfsDossieDriveGas(params: {
  serverName: string;
  serverMatricula: string;
}): Promise<{ folderUrl: string; files: GasDriveFileItem[] }> {
  const res = await postGasWithRetry<
    GasResponseBase & { folderUrl?: string; files?: GasDriveFileItem[] }
  >(
    {
      action: 'LISTAR_PDFS_DOSSIE_DRIVE',
      ...params,
    },
    { timeoutMs: 20000, retries: 1 }
  );
  return {
    folderUrl: res.folderUrl || '',
    files: Array.isArray(res.files) ? res.files : [],
  };
}

// =============================================================================
// 9. PASTA DE FOTOS DE CANDIDATOS/SERVIDORES NO GOOGLE DRIVE (VIA APPS SCRIPT)
// =============================================================================

export interface GasPhotoFolderInfo {
  folderId: string;
  folderName: string;
  folderUrl: string;
  subpastasEncontradas: number;
  amostraArquivos?: string[];
}

export interface GasDriveFotoEntry {
  id: string;
  key: string;
  fileName: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
}

export interface GasCandidatePhotoQuery {
  key: string;
  tokens: string[];
  exactNames: string[];
  nomeTokens: string[];
  completo?: boolean;
  fotoArquivoName?: string;
  fotoDocFrenteName?: string;
  fotoDocVersoName?: string;
}

export interface GasCandidatePhotoResult {
  retrato?: GasDriveFotoEntry;
  retratoDataUrl?: string;
  docFrente?: GasDriveFotoEntry;
  docVerso?: GasDriveFotoEntry;
  completo?: boolean;
}

export async function salvarConfigDriveFotosGas(
  folderIdOuUrl: string
): Promise<GasPhotoFolderInfo> {
  const res = await postGasWithRetry<GasResponseBase & Partial<GasPhotoFolderInfo>>(
    {
      action: 'SALVAR_CONFIG_DRIVE_FOTOS',
      folderId: folderIdOuUrl.trim(),
    },
    { timeoutMs: 20000, retries: 0 }
  );
  return {
    folderId: res.folderId || folderIdOuUrl.trim(),
    folderName: res.folderName || 'Pasta de Fotos (Google Drive)',
    folderUrl: res.folderUrl || '',
    subpastasEncontradas: Number(res.subpastasEncontradas || 0),
    amostraArquivos: Array.isArray(res.amostraArquivos) ? res.amostraArquivos : [],
  };
}

export async function verificarPastaFotosDriveGas(
  folderId?: string,
  forceRefresh = false
): Promise<GasPhotoFolderInfo> {
  const res = await postGasWithRetry<GasResponseBase & Partial<GasPhotoFolderInfo>>(
    {
      action: 'VERIFICAR_PASTA_FOTOS_DRIVE',
      folderId: folderId || '',
      forceRefresh,
    },
    { timeoutMs: 20000, retries: 1 }
  );
  return {
    folderId: res.folderId || folderId || '',
    folderName: res.folderName || 'Pasta de Fotos (Google Drive)',
    folderUrl: res.folderUrl || '',
    subpastasEncontradas: Number(res.subpastasEncontradas || 0),
    amostraArquivos: Array.isArray(res.amostraArquivos) ? res.amostraArquivos : [],
  };
}

export async function buscarFotosCandidatosDriveGas(params: {
  folderId?: string;
  queries: GasCandidatePhotoQuery[];
  incluirRetratoBase64?: boolean;
}): Promise<Record<string, GasCandidatePhotoResult>> {
  if (params.queries.length === 0) return {};
  const res = await postGasWithRetry<
    GasResponseBase & { results?: Record<string, GasCandidatePhotoResult> }
  >(
    {
      action: 'BUSCAR_FOTOS_CANDIDATOS_DRIVE',
      folderId: params.folderId || '',
      queries: params.queries,
      incluirRetratoBase64: params.incluirRetratoBase64 !== false,
    },
    { timeoutMs: 25000, retries: 1 }
  );
  return res.results || {};
}

export async function baixarFotoDriveDataUrlGas(
  fileId: string,
  folderId?: string
): Promise<string | null> {
  const res = await postGasWithRetry<GasResponseBase & { dataUrl?: string }>(
    {
      action: 'BAIXAR_FOTO_DRIVE_BASE64',
      fileId,
      folderId: folderId || '',
    },
    { timeoutMs: 25000, retries: 1 }
  );
  return res.dataUrl || null;
}

export async function enviarFotoDriveGas(params: {
  folderId?: string;
  fileName: string;
  mimeType: string;
  imageBase64: string;
  replaceFileId?: string;
  referencia?: string;
}): Promise<{
  file: GasDriveFotoEntry;
  dataUrl: string;
  folderName?: string;
  replacedFileId?: string;
}> {
  const res = await postGasWithRetry<
    GasResponseBase & {
      file?: GasDriveFotoEntry;
      dataUrl?: string;
      folderName?: string;
      replacedFileId?: string;
    }
  >(
    {
      action: 'ENVIAR_FOTO_DRIVE',
      folderId: params.folderId || '',
      fileName: params.fileName,
      mimeType: params.mimeType,
      imageBase64: params.imageBase64,
      replaceFileId: params.replaceFileId || '',
      referencia: params.referencia || '',
    },
    { timeoutMs: 32000, retries: 0 }
  );
  if (!res.file) {
    throw new Error('O Apps Script não retornou os dados da foto enviada.');
  }
  return {
    file: res.file,
    dataUrl: res.dataUrl || `data:${params.mimeType};base64,${params.imageBase64}`,
    folderName: res.folderName,
    replacedFileId: res.replacedFileId || undefined,
  };
}

export async function excluirFotoDriveGas(params: {
  fileId: string;
  folderId?: string;
  referencia?: string;
}): Promise<{ deletedFileId: string; fileName: string }> {
  const res = await postGasWithRetry<
    GasResponseBase & { deletedFileId?: string; fileName?: string }
  >(
    {
      action: 'EXCLUIR_FOTO_DRIVE',
      fileId: params.fileId,
      folderId: params.folderId || '',
      referencia: params.referencia || '',
    },
    { timeoutMs: 25000, retries: 0 }
  );
  return {
    deletedFileId: res.deletedFileId || params.fileId,
    fileName: res.fileName || '',
  };
}


