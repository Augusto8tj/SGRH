import { getSessionToken } from './gasApi.ts';
import { listarConfiguracoesRH, salvarConfiguracaoRH } from './rhRepository.ts';

// =============================================================================
// CONFIGURAÇÃO, DESCOBERTA E BENCHMARK DE MODELOS DE IA (SGRH-PMRC)
// Suporta Google Gemini (servidor), NVIDIA NIM (servidor) e Local Ollama / Proxy
// =============================================================================

export type ProvedorIASgrh =
  | 'auto'
  | 'gemini'
  | 'nvidia'
  | 'ollama_local'
  | 'openai_compat_local';

export type OllamaApiTipo = 'ollama' | 'openai';
export type OllamaKeepAlive = '5m' | '30m' | '-1' | '0';

export interface ConfiguracaoIASgrh {
  provedorAtivo: ProvedorIASgrh;
  modeloGemini: string;
  modeloNvidia: string;
  ollamaUrl: string;
  ollamaModelo: string;
  ollamaApiTipo: OllamaApiTipo;
  ollamaKeepAlive: OllamaKeepAlive;
  ollamaNumCtx: number;
  ollamaTemperatura: number;
  fallbackServidorSeOffline: boolean;
  atualizadoEm?: string;
  atualizadoPor?: string;
}

export interface CatalogoModeloServidor {
  id: string;
  nome: string;
  provedor: 'gemini' | 'nvidia';
  descricao: string;
  suportaVisao: boolean;
  recomendado?: boolean;
}

export interface StatusServidorIA {
  geminiDisponivel: boolean;
  nvidiaDisponivel: boolean;
  nvidiaModeloPadrao: string;
  modelosGemini: CatalogoModeloServidor[];
  modelosNvidia: CatalogoModeloServidor[];
}

export interface OllamaModeloInfo {
  id: string;
  nome: string;
  tamanhoBytes?: number;
  tamanhoLabel?: string;
  familia?: string;
  parametros?: string;
  quantizacao?: string;
}

export interface OllamaVramItem {
  nome: string;
  sizeBytes: number;
  sizeVramBytes: number;
  expiresAt?: string;
}

export interface ResultadoConexaoOllama {
  ok: boolean;
  modelos: OllamaModeloInfo[];
  latenciaMs: number;
  erro?: string;
  dicaCors?: boolean;
}

export interface ResultadoChatOllama {
  ok: boolean;
  texto: string;
  modelo: string;
  ttftMs: number;
  totalMs: number;
  tokens: number;
  tokPerSec: number;
  erro?: string;
}

export interface ResultadoTesteModeloIA {
  id: string;
  ok: boolean;
  provedor: Exclude<ProvedorIASgrh, 'auto'>;
  provedorLabel: string;
  modelo: string;
  resposta: string;
  ttftMs?: number;
  totalMs: number;
  tokens?: number;
  tokPerSec?: number;
  erro?: string;
  testadoEm: string;
}

export const MODELOS_GEMINI_CATALOGO: CatalogoModeloServidor[] = [
  {
    id: 'gemini-helium',
    nome: 'Gemini Helium (Flash)',
    provedor: 'gemini',
    descricao: 'Equilíbrio ideal entre velocidade, qualidade textual e leitura de prints.',
    suportaVisao: true,
    recomendado: true,
  },
  {
    id: 'gemini-4-hydrogen',
    nome: 'Gemini 4 Hydrogen',
    provedor: 'gemini',
    descricao: 'Alta precisão para normas administrativas, pareceres de concurso e diagnósticos.',
    suportaVisao: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    nome: 'Gemini 3.5 Flash Lite',
    provedor: 'gemini',
    descricao: 'Resposta ultrarrápida e econômica para dúvidas operacionais diretas.',
    suportaVisao: true,
  },
];

export const MODELOS_NVIDIA_CATALOGO: CatalogoModeloServidor[] = [
  {
    id: 'nvidia/nemotron-3.5-bolt-e4b',
    nome: 'Nemotron 3.5 Bolt (Texto)',
    provedor: 'nvidia',
    descricao: 'Modelo rápido padrão da NVIDIA NIM para orientações de texto do SGRH.',
    suportaVisao: false,
    recomendado: true,
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    nome: 'Nemotron 3.5 Super VL (Visão)',
    provedor: 'nvidia',
    descricao: 'Modelo multimodal NVIDIA NIM para análise de prints de tela e documentos.',
    suportaVisao: true,
  },
  {
    id: 'meta/llama-3.3-70b-instruct',
    nome: 'Llama 3.3 70B Instruct (NIM)',
    provedor: 'nvidia',
    descricao: 'Modelo open-weights de 70B parâmetros para redação técnica em português.',
    suportaVisao: false,
  },
  {
    id: 'qwen/qwen2.5-72b-instruct',
    nome: 'Qwen 2.5 72B Instruct (NIM)',
    provedor: 'nvidia',
    descricao: 'Excelente estruturação de passos, tabelas e respostas JSON administrativas.',
    suportaVisao: false,
  },
];

export const CONFIG_IA_PADRAO: ConfiguracaoIASgrh = {
  provedorAtivo: 'auto',
  modeloGemini: 'gemini-helium',
  modeloNvidia: 'nvidia/nemotron-3.5-bolt-e4b',
  ollamaUrl: 'http://localhost:11434',
  ollamaModelo: '',
  ollamaApiTipo: 'ollama',
  ollamaKeepAlive: '5m',
  ollamaNumCtx: 8192,
  ollamaTemperatura: 0.3,
  fallbackServidorSeOffline: true,
};

const STORAGE_CONFIG_IA_KEY = 'sgrh_config_ia_v1';
const STORAGE_OLLAMA_TOKEN_KEY = 'sgrh_ollama_tunnel_token_local_v1';
export const EVENTO_CONFIG_IA_ATUALIZADA = 'sgrh:ai-config-updated';

const GEMINI_IDS_VALIDOS = new Set(MODELOS_GEMINI_CATALOGO.map((m) => m.id));

export function sanitizarConfigIA(raw?: Partial<ConfiguracaoIASgrh> | null): ConfiguracaoIASgrh {
  const provedoresValidos: ProvedorIASgrh[] = [
    'auto',
    'gemini',
    'nvidia',
    'ollama_local',
    'openai_compat_local',
  ];
  const provedorAtivo =
    raw?.provedorAtivo && provedoresValidos.includes(raw.provedorAtivo)
      ? raw.provedorAtivo
      : CONFIG_IA_PADRAO.provedorAtivo;

  const modeloGeminiRaw = typeof raw?.modeloGemini === 'string' ? raw.modeloGemini.trim() : '';
  const modeloGemini = GEMINI_IDS_VALIDOS.has(modeloGeminiRaw)
    ? modeloGeminiRaw
    : CONFIG_IA_PADRAO.modeloGemini;

  const modeloNvidia =
    typeof raw?.modeloNvidia === 'string' && raw.modeloNvidia.trim().length >= 3
      ? raw.modeloNvidia.trim().slice(0, 120)
      : CONFIG_IA_PADRAO.modeloNvidia;

  const ollamaUrl =
    typeof raw?.ollamaUrl === 'string' && raw.ollamaUrl.trim()
      ? normalizarUrlEndpointLocal(raw.ollamaUrl)
      : CONFIG_IA_PADRAO.ollamaUrl;

  const ollamaModelo =
    typeof raw?.ollamaModelo === 'string' ? raw.ollamaModelo.trim().slice(0, 140) : '';

  const ollamaApiTipo: OllamaApiTipo = raw?.ollamaApiTipo === 'openai' ? 'openai' : 'ollama';

  const keepAlivesValidos: OllamaKeepAlive[] = ['5m', '30m', '-1', '0'];
  const ollamaKeepAlive: OllamaKeepAlive =
    raw?.ollamaKeepAlive && keepAlivesValidos.includes(raw.ollamaKeepAlive)
      ? raw.ollamaKeepAlive
      : CONFIG_IA_PADRAO.ollamaKeepAlive;

  const numCtxRaw = Number(raw?.ollamaNumCtx);
  const ollamaNumCtx =
    Number.isFinite(numCtxRaw) && numCtxRaw >= 1024 && numCtxRaw <= 131072
      ? Math.round(numCtxRaw)
      : CONFIG_IA_PADRAO.ollamaNumCtx;

  const tempRaw = Number(raw?.ollamaTemperatura);
  const ollamaTemperatura =
    Number.isFinite(tempRaw) && tempRaw >= 0 && tempRaw <= 1.5
      ? Number(tempRaw.toFixed(2))
      : CONFIG_IA_PADRAO.ollamaTemperatura;

  return {
    provedorAtivo,
    modeloGemini,
    modeloNvidia,
    ollamaUrl,
    ollamaModelo,
    ollamaApiTipo,
    ollamaKeepAlive,
    ollamaNumCtx,
    ollamaTemperatura,
    fallbackServidorSeOffline:
      typeof raw?.fallbackServidorSeOffline === 'boolean'
        ? raw.fallbackServidorSeOffline
        : CONFIG_IA_PADRAO.fallbackServidorSeOffline,
    atualizadoEm: typeof raw?.atualizadoEm === 'string' ? raw.atualizadoEm : undefined,
    atualizadoPor: typeof raw?.atualizadoPor === 'string' ? raw.atualizadoPor : undefined,
  };
}

export function normalizarUrlEndpointLocal(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return CONFIG_IA_PADRAO.ollamaUrl;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function validarUrlEndpointLocal(url: string): { valida: boolean; motivo?: string } {
  const norm = normalizarUrlEndpointLocal(url);
  try {
    const parsed = new URL(norm);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valida: false, motivo: 'Use endereço http:// ou https://.' };
    }
    return { valida: true };
  } catch {
    return { valida: false, motivo: 'Endereço de servidor inválido.' };
  }
}

export function lerConfigIALocal(): ConfiguracaoIASgrh {
  if (typeof window === 'undefined') return { ...CONFIG_IA_PADRAO };
  try {
    const raw = window.localStorage.getItem(STORAGE_CONFIG_IA_KEY);
    if (!raw) return { ...CONFIG_IA_PADRAO };
    return sanitizarConfigIA(JSON.parse(raw) as Partial<ConfiguracaoIASgrh>);
  } catch {
    return { ...CONFIG_IA_PADRAO };
  }
}

export function salvarConfigIALocal(cfg: ConfiguracaoIASgrh): ConfiguracaoIASgrh {
  const clean = sanitizarConfigIA(cfg);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_CONFIG_IA_KEY, JSON.stringify(clean));
      window.dispatchEvent(new CustomEvent(EVENTO_CONFIG_IA_ATUALIZADA, { detail: clean }));
    } catch {
      // ignora quota de localStorage
    }
  }
  return clean;
}

/**
 * Token opcional para túneis protegidos (ex.: ngrok / reverse proxy com Bearer).
 * Fica armazenado APENAS localmente neste navegador — nunca é gravado na planilha compartilhada.
 */
export function lerTokenTunelOllamaLocal(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(STORAGE_OLLAMA_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function salvarTokenTunelOllamaLocal(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = token.trim();
    if (clean) {
      window.localStorage.setItem(STORAGE_OLLAMA_TOKEN_KEY, clean);
    } else {
      window.localStorage.removeItem(STORAGE_OLLAMA_TOKEN_KEY);
    }
  } catch {
    // ignora erro de storage
  }
}

export async function carregarConfigIASincronizada(): Promise<{
  config: ConfiguracaoIASgrh;
  origem: 'planilha' | 'local' | 'padrao';
}> {
  const local = lerConfigIALocal();
  const hasLocal =
    typeof window !== 'undefined' && Boolean(window.localStorage.getItem(STORAGE_CONFIG_IA_KEY));

  try {
    const mapa = await listarConfiguracoesRH();
    const registro = mapa['config_ia'];
    if (registro?.textoConteudo) {
      const parsed = JSON.parse(registro.textoConteudo) as Partial<ConfiguracaoIASgrh>;
      const fromSheet = sanitizarConfigIA(parsed);
      // Se já existe configuração local mais recente, mantém a mais recente; caso contrário adota a da planilha
      const localTs = local.atualizadoEm ? Date.parse(local.atualizadoEm) : 0;
      const sheetTs = fromSheet.atualizadoEm ? Date.parse(fromSheet.atualizadoEm) : 0;
      if (!hasLocal || sheetTs >= localTs) {
        salvarConfigIALocal(fromSheet);
        return { config: fromSheet, origem: 'planilha' };
      }
      return { config: local, origem: 'local' };
    }
  } catch {
    // Fallback silencioso para cache local
  }

  return { config: local, origem: hasLocal ? 'local' : 'padrao' };
}

export async function salvarConfigIAPersistente(params: {
  config: ConfiguracaoIASgrh;
  ollamaTokenLocal?: string;
  salvarNaPlanilha: boolean;
  uid: string;
  nomeOperador: string;
}): Promise<{ config: ConfiguracaoIASgrh; salvoNaPlanilha: boolean; avisoPlanilha?: string }> {
  const agora = new Date().toISOString();
  const clean = sanitizarConfigIA({
    ...params.config,
    atualizadoEm: agora,
    atualizadoPor: params.nomeOperador,
  });

  salvarConfigIALocal(clean);
  if (typeof params.ollamaTokenLocal === 'string') {
    salvarTokenTunelOllamaLocal(params.ollamaTokenLocal);
  }

  if (!params.salvarNaPlanilha) {
    return { config: clean, salvoNaPlanilha: false };
  }

  try {
    await salvarConfiguracaoRH('config_ia', {
      titulo: 'Motor de Inteligência Artificial & Local Ollama (SGRH)',
      textoConteudo: JSON.stringify(clean),
    });
    return { config: clean, salvoNaPlanilha: true };
  } catch (err) {
    return {
      config: clean,
      salvoNaPlanilha: false,
      avisoPlanilha:
        err instanceof Error
          ? err.message
          : 'Configuração salva neste navegador, mas não foi possível sincronizar com a planilha agora.',
    };
  }
}

export function descreverMotorAtivo(cfg: ConfiguracaoIASgrh): {
  provedorLabel: string;
  modeloLabel: string;
  ehLocal: boolean;
} {
  if (cfg.provedorAtivo === 'ollama_local') {
    return {
      provedorLabel: 'Local Ollama',
      modeloLabel: cfg.ollamaModelo || 'Modelo não selecionado',
      ehLocal: true,
    };
  }
  if (cfg.provedorAtivo === 'openai_compat_local') {
    return {
      provedorLabel: 'Servidor Local OpenAI',
      modeloLabel: cfg.ollamaModelo || 'Modelo não selecionado',
      ehLocal: true,
    };
  }
  if (cfg.provedorAtivo === 'gemini') {
    const found = MODELOS_GEMINI_CATALOGO.find((m) => m.id === cfg.modeloGemini);
    return {
      provedorLabel: 'Google Gemini',
      modeloLabel: found?.nome || cfg.modeloGemini,
      ehLocal: false,
    };
  }
  if (cfg.provedorAtivo === 'nvidia') {
    const found = MODELOS_NVIDIA_CATALOGO.find((m) => m.id === cfg.modeloNvidia);
    return {
      provedorLabel: 'NVIDIA NIM',
      modeloLabel: found?.nome || cfg.modeloNvidia,
      ehLocal: false,
    };
  }
  return {
    provedorLabel: 'Automático (Servidor)',
    modeloLabel: cfg.modeloGemini,
    ehLocal: false,
  };
}

// =============================================================================
// CLIENTE DIRETO DO NAVEGADOR PARA LOCAL OLLAMA / PROXY OPENAI-COMPATIBLE
// =============================================================================

export function formatarBytesLegivel(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function removerTagsThink(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .replace(/<\/think>/gi, '')
    .trim();
}

function montarHeadersLocal(token?: string, jsonBody = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': 'true',
  };
  if (jsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  const cleanToken = (token ?? lerTokenTunelOllamaLocal()).trim();
  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
  }
  return headers;
}

export async function listarModelosOllama(params: {
  url: string;
  apiTipo: OllamaApiTipo;
  token?: string;
  timeoutMs?: number;
}): Promise<ResultadoConexaoOllama> {
  const validacao = validarUrlEndpointLocal(params.url);
  if (!validacao.valida) {
    return {
      ok: false,
      modelos: [],
      latenciaMs: 0,
      erro: validacao.motivo || 'Endereço inválido.',
    };
  }

  const baseUrl = normalizarUrlEndpointLocal(params.url);
  const endpoint =
    params.apiTipo === 'openai'
      ? baseUrl.endsWith('/v1')
        ? `${baseUrl}/models`
        : `${baseUrl}/v1/models`
      : `${baseUrl}/api/tags`;

  const inicio = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), params.timeoutMs ?? 9000);

  try {
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: montarHeadersLocal(params.token, false),
      signal: controller.signal,
    });
    const latenciaMs = Math.round(performance.now() - inicio);

    if (!resp.ok) {
      return {
        ok: false,
        modelos: [],
        latenciaMs,
        erro:
          resp.status === 401 || resp.status === 403
            ? `Acesso recusado pelo endpoint (HTTP ${resp.status}). Confira o token do túnel local, se houver.`
            : `O servidor respondeu HTTP ${resp.status} em ${endpoint}.`,
      };
    }

    const data = (await resp.json()) as {
      models?: Array<{
        name?: string;
        model?: string;
        size?: number;
        details?: {
          family?: string;
          parameter_size?: string;
          quantization_level?: string;
        };
      }>;
      data?: Array<{ id?: string; owned_by?: string }>;
    };

    const modelos: OllamaModeloInfo[] = [];

    if (params.apiTipo === 'ollama' && Array.isArray(data.models)) {
      for (const m of data.models) {
        const id = (m.name || m.model || '').trim();
        if (!id) continue;
        modelos.push({
          id,
          nome: id,
          tamanhoBytes: typeof m.size === 'number' ? m.size : undefined,
          tamanhoLabel: formatarBytesLegivel(m.size),
          familia: m.details?.family,
          parametros: m.details?.parameter_size,
          quantizacao: m.details?.quantization_level,
        });
      }
    } else if (Array.isArray(data.data)) {
      for (const m of data.data) {
        const id = (m.id || '').trim();
        if (!id) continue;
        modelos.push({
          id,
          nome: id,
          familia: m.owned_by,
        });
      }
    }

    modelos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

    return {
      ok: true,
      modelos,
      latenciaMs,
    };
  } catch (err) {
    const latenciaMs = Math.round(performance.now() - inicio);
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        modelos: [],
        latenciaMs,
        erro: `Tempo limite esgotado ao conectar em ${baseUrl}. Verifique se o Ollama está em execução.`,
      };
    }
    const isHttpsPageToHttpRemote =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      baseUrl.startsWith('http://') &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(baseUrl);

    return {
      ok: false,
      modelos: [],
      latenciaMs,
      dicaCors: true,
      erro: isHttpsPageToHttpRemote
        ? 'O navegador bloqueou conexão HTTP para um IP remoto a partir desta página HTTPS. Use http://localhost:11434 na própria máquina ou um túnel HTTPS (ex.: ngrok / Cloudflare Tunnel).'
        : `Não foi possível conectar em ${baseUrl}. Confirme se o Ollama está rodando e com OLLAMA_ORIGINS=* liberado para acesso pelo navegador.`,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function listarVramOllama(params: {
  url: string;
  token?: string;
}): Promise<{ ok: boolean; itens: OllamaVramItem[] }> {
  const baseUrl = normalizarUrlEndpointLocal(params.url);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(`${baseUrl}/api/ps`, {
      method: 'GET',
      headers: montarHeadersLocal(params.token, false),
      signal: controller.signal,
    });
    if (!resp.ok) return { ok: false, itens: [] };
    const data = (await resp.json()) as {
      models?: Array<{
        name?: string;
        size?: number;
        size_vram?: number;
        expires_at?: string;
      }>;
    };
    const itens: OllamaVramItem[] = (data.models || [])
      .filter((m) => Boolean(m.name))
      .map((m) => ({
        nome: m.name || '',
        sizeBytes: Number(m.size || 0),
        sizeVramBytes: Number(m.size_vram || 0),
        expiresAt: m.expires_at,
      }));
    return { ok: true, itens };
  } catch {
    return { ok: false, itens: [] };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function descarregarModeloVramOllama(params: {
  url: string;
  modelo: string;
  token?: string;
}): Promise<boolean> {
  const baseUrl = normalizarUrlEndpointLocal(params.url);
  try {
    const resp = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: montarHeadersLocal(params.token, true),
      body: JSON.stringify({ model: params.modelo, keep_alive: 0 }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function executarChatOllama(params: {
  url: string;
  apiTipo: OllamaApiTipo;
  modelo: string;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  imageBase64?: string | null;
  temperature?: number;
  numCtx?: number;
  keepAlive?: OllamaKeepAlive;
  token?: string;
  timeoutMs?: number;
  onDelta?: (partialText: string) => void;
}): Promise<ResultadoChatOllama> {
  const baseUrl = normalizarUrlEndpointLocal(params.url);
  const modelo = params.modelo.trim();
  if (!modelo) {
    return {
      ok: false,
      texto: '',
      modelo: '',
      ttftMs: 0,
      totalMs: 0,
      tokens: 0,
      tokPerSec: 0,
      erro: 'Selecione ou informe o nome de um modelo Ollama antes de testar ou usar.',
    };
  }

  const inicio = performance.now();
  let primeiroTokenMs = 0;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), params.timeoutMs ?? 90_000);

  // Extrai base64 puro para Ollama /api/chat quando houver imagem
  const cleanImageBase64 =
    typeof params.imageBase64 === 'string' && params.imageBase64.includes('base64,')
      ? params.imageBase64.split('base64,')[1] || ''
      : '';

  try {
    if (params.apiTipo === 'openai') {
      const endpoint = baseUrl.endsWith('/v1')
        ? `${baseUrl}/chat/completions`
        : `${baseUrl}/v1/chat/completions`;

      const apiMessages: Array<{
        role: 'system' | 'user' | 'assistant';
        content:
          | string
          | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
      }> = [];

      if (params.systemPrompt.trim()) {
        apiMessages.push({ role: 'system', content: params.systemPrompt.trim() });
      }
      params.messages.forEach((m, idx) => {
        const isLastUser = idx === params.messages.length - 1 && m.role === 'user';
        if (isLastUser && params.imageBase64) {
          apiMessages.push({
            role: 'user',
            content: [
              { type: 'text', text: m.content },
              { type: 'image_url', image_url: { url: params.imageBase64 } },
            ],
          });
        } else {
          apiMessages.push({ role: m.role, content: m.content });
        }
      });

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: montarHeadersLocal(params.token, true),
        body: JSON.stringify({
          model: modelo,
          messages: apiMessages,
          temperature: params.temperature ?? 0.3,
          stream: false,
        }),
        signal: controller.signal,
      });

      const totalMs = Math.round(performance.now() - inicio);
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        return {
          ok: false,
          texto: '',
          modelo,
          ttftMs: totalMs,
          totalMs,
          tokens: 0,
          tokPerSec: 0,
          erro: `Endpoint local retornou HTTP ${resp.status}${errTxt ? `: ${errTxt.slice(0, 180)}` : ''}`,
        };
      }

      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { completion_tokens?: number };
      };
      const rawText = data.choices?.[0]?.message?.content || '';
      const texto = removerTagsThink(rawText);
      const tokens =
        Number(data.usage?.completion_tokens) ||
        Math.max(1, Math.round(texto.split(/\s+/).filter(Boolean).length * 1.3));
      const tokPerSec = totalMs > 0 ? Number(((tokens / totalMs) * 1000).toFixed(1)) : 0;

      if (params.onDelta && texto) params.onDelta(texto);

      return {
        ok: Boolean(texto),
        texto,
        modelo,
        ttftMs: totalMs,
        totalMs,
        tokens,
        tokPerSec,
        erro: texto ? undefined : 'O servidor local retornou uma resposta vazia.',
      };
    }

    // Protocolo nativo Ollama (/api/chat com streaming NDJSON para medir TTFT real)
    const ollamaMessages: Array<{
      role: 'system' | 'user' | 'assistant';
      content: string;
      images?: string[];
    }> = [];

    if (params.systemPrompt.trim()) {
      ollamaMessages.push({ role: 'system', content: params.systemPrompt.trim() });
    }
    params.messages.forEach((m, idx) => {
      const isLastUser = idx === params.messages.length - 1 && m.role === 'user';
      ollamaMessages.push({
        role: m.role,
        content: m.content,
        ...(isLastUser && cleanImageBase64 ? { images: [cleanImageBase64] } : {}),
      });
    });

    const resp = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: montarHeadersLocal(params.token, true),
      body: JSON.stringify({
        model: modelo,
        messages: ollamaMessages,
        stream: true,
        keep_alive: params.keepAlive ?? '5m',
        options: {
          temperature: params.temperature ?? 0.3,
          num_ctx: params.numCtx ?? 8192,
        },
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const errTxt = await resp.text().catch(() => '');
      const totalMs = Math.round(performance.now() - inicio);
      return {
        ok: false,
        texto: '',
        modelo,
        ttftMs: totalMs,
        totalMs,
        tokens: 0,
        tokPerSec: 0,
        erro: `Ollama retornou HTTP ${resp.status}${errTxt ? `: ${errTxt.slice(0, 180)}` : ''}`,
      };
    }

    let acumulado = '';
    let evalCount = 0;
    let evalDurationNs = 0;

    if (resp.body) {
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const linhas = buffer.split('\n');
        buffer = linhas.pop() || '';

        for (const linha of linhas) {
          const t = linha.trim();
          if (!t) continue;
          try {
            const obj = JSON.parse(t) as {
              message?: { content?: string };
              done?: boolean;
              eval_count?: number;
              eval_duration?: number;
              error?: string;
            };
            if (obj.error) {
              throw new Error(obj.error);
            }
            const chunk = obj.message?.content || '';
            if (chunk) {
              if (!primeiroTokenMs) {
                primeiroTokenMs = Math.round(performance.now() - inicio);
              }
              acumulado += chunk;
              if (params.onDelta) {
                params.onDelta(removerTagsThink(acumulado));
              }
            }
            if (obj.done) {
              evalCount = Number(obj.eval_count || 0);
              evalDurationNs = Number(obj.eval_duration || 0);
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && !parseErr.message.includes('JSON')) {
              throw parseErr;
            }
          }
        }
      }
    } else {
      const raw = (await resp.json()) as {
        message?: { content?: string };
        eval_count?: number;
        eval_duration?: number;
      };
      acumulado = raw.message?.content || '';
      evalCount = Number(raw.eval_count || 0);
      evalDurationNs = Number(raw.eval_duration || 0);
    }

    const totalMs = Math.round(performance.now() - inicio);
    const texto = removerTagsThink(acumulado);
    const tokens =
      evalCount > 0
        ? evalCount
        : Math.max(1, Math.round(texto.split(/\s+/).filter(Boolean).length * 1.3));
    const tokPerSec =
      evalDurationNs > 0
        ? Number((tokens / (evalDurationNs / 1e9)).toFixed(1))
        : totalMs > 0
          ? Number(((tokens / totalMs) * 1000).toFixed(1))
          : 0;

    return {
      ok: Boolean(texto),
      texto,
      modelo,
      ttftMs: primeiroTokenMs || totalMs,
      totalMs,
      tokens,
      tokPerSec,
      erro: texto ? undefined : 'O modelo Ollama retornou uma resposta vazia.',
    };
  } catch (err) {
    const totalMs = Math.round(performance.now() - inicio);
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Tempo limite esgotado aguardando resposta do Ollama Local.'
        : err instanceof Error
          ? err.message
          : 'Erro de comunicação com o Ollama Local.';
    return {
      ok: false,
      texto: '',
      modelo,
      ttftMs: totalMs,
      totalMs,
      tokens: 0,
      tokPerSec: 0,
      erro: msg,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

// =============================================================================
// STATUS E TESTE DE MODELOS DO SERVIDOR (GEMINI / NVIDIA NIM)
// =============================================================================

export async function buscarStatusServidoresIA(): Promise<StatusServidorIA> {
  const token = getSessionToken();
  const fallback: StatusServidorIA = {
    geminiDisponivel: false,
    nvidiaDisponivel: false,
    nvidiaModeloPadrao: CONFIG_IA_PADRAO.modeloNvidia,
    modelosGemini: MODELOS_GEMINI_CATALOGO,
    modelosNvidia: MODELOS_NVIDIA_CATALOGO,
  };
  if (!token) return fallback;

  try {
    const resp = await fetch('/api/ai/modelo-ativo', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) return fallback;
    const data = (await resp.json()) as {
      geminiDisponivel?: boolean;
      nvidiaDisponivel?: boolean;
      nvidiaModeloPadrao?: string;
      provedor?: string;
      modelo?: string;
      fallbackDisponivel?: boolean;
    };

    const nvidiaDisponivel =
      typeof data.nvidiaDisponivel === 'boolean'
        ? data.nvidiaDisponivel
        : data.provedor === 'NVIDIA NIM';
    const geminiDisponivel =
      typeof data.geminiDisponivel === 'boolean'
        ? data.geminiDisponivel
        : Boolean(data.fallbackDisponivel) || (data.provedor || '').includes('Gemini');

    const nvidiaModeloPadrao = data.nvidiaModeloPadrao || CONFIG_IA_PADRAO.modeloNvidia;
    const modelosNvidia = MODELOS_NVIDIA_CATALOGO.some((m) => m.id === nvidiaModeloPadrao)
      ? MODELOS_NVIDIA_CATALOGO
      : [
          {
            id: nvidiaModeloPadrao,
            nome: `${nvidiaModeloPadrao} (Padrão Servidor)`,
            provedor: 'nvidia' as const,
            descricao: 'Modelo configurado no servidor SGRH.',
            suportaVisao: false,
            recomendado: true,
          },
          ...MODELOS_NVIDIA_CATALOGO,
        ];

    return {
      geminiDisponivel,
      nvidiaDisponivel,
      nvidiaModeloPadrao,
      modelosGemini: MODELOS_GEMINI_CATALOGO,
      modelosNvidia,
    };
  } catch {
    return fallback;
  }
}

export async function testarModeloIA(params: {
  provedor: Exclude<ProvedorIASgrh, 'auto'>;
  modelo: string;
  prompt: string;
  ollamaUrl?: string;
  ollamaApiTipo?: OllamaApiTipo;
  ollamaToken?: string;
  ollamaNumCtx?: number;
  ollamaKeepAlive?: OllamaKeepAlive;
  ollamaTemperatura?: number;
}): Promise<ResultadoTesteModeloIA> {
  const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const testadoEm = new Date().toISOString();

  if (params.provedor === 'ollama_local' || params.provedor === 'openai_compat_local') {
    const apiTipo: OllamaApiTipo =
      params.provedor === 'openai_compat_local' ? 'openai' : params.ollamaApiTipo || 'ollama';
    const res = await executarChatOllama({
      url: params.ollamaUrl || CONFIG_IA_PADRAO.ollamaUrl,
      apiTipo,
      modelo: params.modelo,
      systemPrompt:
        'Você é o Assistente Técnico do SGRH da Prefeitura Municipal de Rio Claro/RJ. Responda em português do Brasil de forma clara, objetiva e direta (máximo 5 linhas).',
      messages: [{ role: 'user', content: params.prompt }],
      temperature: params.ollamaTemperatura ?? 0.3,
      numCtx: params.ollamaNumCtx ?? 8192,
      keepAlive: params.ollamaKeepAlive ?? '5m',
      token: params.ollamaToken,
      timeoutMs: 60_000,
    });
    return {
      id,
      ok: res.ok,
      provedor: params.provedor,
      provedorLabel:
        params.provedor === 'openai_compat_local' ? 'Servidor Local OpenAI' : 'Local Ollama',
      modelo: params.modelo,
      resposta: res.texto,
      ttftMs: res.ttftMs,
      totalMs: res.totalMs,
      tokens: res.tokens,
      tokPerSec: res.tokPerSec,
      erro: res.erro,
      testadoEm,
    };
  }

  // Modelos no servidor (Google Gemini ou NVIDIA NIM)
  const token = getSessionToken();
  if (!token) {
    return {
      id,
      ok: false,
      provedor: params.provedor,
      provedorLabel: params.provedor === 'gemini' ? 'Google Gemini' : 'NVIDIA NIM',
      modelo: params.modelo,
      resposta: '',
      totalMs: 0,
      erro: 'Sessão expirada. Faça login novamente para testar modelos do servidor.',
      testadoEm,
    };
  }

  const inicio = performance.now();
  try {
    const resp = await fetch('/api/ai/testar-modelo', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        provedor: params.provedor,
        modelo: params.modelo,
        prompt: params.prompt,
      }),
    });
    const totalMs = Math.round(performance.now() - inicio);
    const data = (await resp.json().catch(() => ({}))) as {
      success?: boolean;
      resposta?: string;
      modelo?: string;
      provedorLabel?: string;
      latenciaMs?: number;
      error?: string;
    };

    if (!resp.ok || data.success === false) {
      return {
        id,
        ok: false,
        provedor: params.provedor,
        provedorLabel: params.provedor === 'gemini' ? 'Google Gemini' : 'NVIDIA NIM',
        modelo: params.modelo,
        resposta: '',
        totalMs: data.latenciaMs ?? totalMs,
        erro: data.error || `Erro HTTP ${resp.status} ao testar modelo no servidor.`,
        testadoEm,
      };
    }

    const resposta = (data.resposta || '').trim();
    const tokensEst = Math.max(1, Math.round(resposta.split(/\s+/).filter(Boolean).length * 1.3));
    const lat = data.latenciaMs ?? totalMs;

    return {
      id,
      ok: Boolean(resposta),
      provedor: params.provedor,
      provedorLabel:
        data.provedorLabel || (params.provedor === 'gemini' ? 'Google Gemini' : 'NVIDIA NIM'),
      modelo: data.modelo || params.modelo,
      resposta,
      totalMs: lat,
      tokens: tokensEst,
      tokPerSec: lat > 0 ? Number(((tokensEst / lat) * 1000).toFixed(1)) : 0,
      testadoEm,
    };
  } catch (err) {
    return {
      id,
      ok: false,
      provedor: params.provedor,
      provedorLabel: params.provedor === 'gemini' ? 'Google Gemini' : 'NVIDIA NIM',
      modelo: params.modelo,
      resposta: '',
      totalMs: Math.round(performance.now() - inicio),
      erro: err instanceof Error ? err.message : 'Falha de rede ao testar modelo no servidor.',
      testadoEm,
    };
  }
}
