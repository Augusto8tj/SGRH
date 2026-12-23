// =============================================================================
// CLIENTE NVIDIA NIM — EXCLUSIVO DE BACKEND (NUNCA IMPORTAR NO FRONTEND)
// Protocolo OpenAI-compatible: ${NVIDIA_BASE_URL}/chat/completions
// =============================================================================

export type NvidiaContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export type NvidiaMessageContent = string | NvidiaContentPart[];

export interface NvidiaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: NvidiaMessageContent;
}

export interface NvidiaNimCallParams {
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: NvidiaMessageContent }>;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  modelOverride?: string;
}

export interface NvidiaNimCallResult {
  text: string;
  model: string;
  provedor: 'NVIDIA NIM';
}

export class NvidiaNimError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'NvidiaNimError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_NVIDIA_MODEL = 'nvidia/nemotron-3.5-bolt-e4b';

const PLACEHOLDER_KEYS = new Set([
  '',
  'nvapi-xxxxxx',
  'my_nvidia_api_key',
  'your_nvidia_api_key',
  'changeme',
  'placeholder',
  'test',
]);

export function isLikelyApiKey(value: string): boolean {
  const lower = value.trim().toLowerCase();
  if (!lower) return false;
  return (
    lower.startsWith('nvapi-') ||
    lower.startsWith('sk-') ||
    lower.startsWith('aiza') ||
    lower.startsWith('ghp_') ||
    lower.startsWith('bearer ') ||
    lower.includes('nvapi-')
  );
}

export function sanitizeNvidiaModelId(raw?: string | null): string {
  const candidate = (raw || '').trim();
  if (!candidate || isLikelyApiKey(candidate)) {
    return DEFAULT_NVIDIA_MODEL;
  }
  if (!/^[a-zA-Z0-9._:/-]{3,120}$/.test(candidate)) {
    return DEFAULT_NVIDIA_MODEL;
  }
  return candidate;
}

export function getNvidiaConfig(): {
  apiKey: string;
  model: string;
  baseUrl: string;
} {
  const apiKey = (process.env.NVIDIA_API_KEY || '').trim();
  const model = sanitizeNvidiaModelId(process.env.NVIDIA_MODEL);
  const baseUrl = (process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL)
    .trim()
    .replace(/\/+$/, '');

  return { apiKey, model, baseUrl };
}

export function isNvidiaConfigured(): boolean {
  const { apiKey } = getNvidiaConfig();
  if (!apiKey || apiKey.length < 12) return false;
  const lower = apiKey.toLowerCase();
  if (PLACEHOLDER_KEYS.has(lower)) return false;
  if (lower.includes('xxxxxx') || lower.startsWith('my_nvidia')) return false;
  return true;
}

/**
 * Remove blocos de raciocínio interno (<think>...</think>) eventualmente emitidos
 * por modelos reasoning da família Nemotron antes de devolver ao usuário.
 */
export function stripThinkTags(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .replace(/<\/think>/gi, '')
    .trim();
}

export async function callNvidiaNimChat(
  params: NvidiaNimCallParams
): Promise<NvidiaNimCallResult> {
  if (!isNvidiaConfigured()) {
    throw new NvidiaNimError(
      'A variável NVIDIA_API_KEY não está configurada no servidor (Settings → Secrets).',
      503,
      'NVIDIA_NOT_CONFIGURED'
    );
  }

  const { apiKey, model: defaultModel, baseUrl } = getNvidiaConfig();
  const model = params.modelOverride
    ? sanitizeNvidiaModelId(params.modelOverride)
    : defaultModel;
  const endpoint = `${baseUrl}/chat/completions`;
  const timeoutMs = params.timeoutMs ?? 60_000;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const payload = {
    model,
    messages: [
      { role: 'system', content: params.systemPrompt },
      ...params.messages,
    ] satisfies NvidiaChatMessage[],
    temperature: params.temperature ?? 0.25,
    max_tokens: params.maxTokens ?? 1280,
  };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawBody = await response.text();

    if (response.status === 429 || response.status === 503) {
      throw new NvidiaNimError(
        'O gateway NVIDIA NIM atingiu o limite temporário de cota ou está com alta demanda. Aguarde alguns segundos e tente novamente.',
        response.status,
        'NVIDIA_QUOTA_OR_BUSY'
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new NvidiaNimError(
        'A chave NVIDIA_API_KEY configurada no servidor foi recusada pelo gateway NVIDIA NIM (HTTP 401/403). Verifique Settings → Secrets.',
        response.status,
        'NVIDIA_AUTH_ERROR'
      );
    }

    if (response.status === 404) {
      throw new NvidiaNimError(
        `O modelo NVIDIA NIM "${model}" não foi encontrado no endpoint configurado (HTTP 404). Verifique a variável NVIDIA_MODEL.`,
        404,
        'NVIDIA_MODEL_NOT_FOUND'
      );
    }

    if (!response.ok) {
      throw new NvidiaNimError(
        `Falha na comunicação com o gateway NVIDIA NIM (HTTP ${response.status}).`,
        response.status >= 400 && response.status < 600 ? response.status : 502,
        'NVIDIA_UPSTREAM_ERROR'
      );
    }

    let parsed: {
      choices?: Array<{
        message?: {
          content?: unknown;
        };
      }>;
    };
    try {
      parsed = JSON.parse(rawBody) as typeof parsed;
    } catch {
      throw new NvidiaNimError(
        'Resposta inválida recebida do gateway NVIDIA NIM.',
        502,
        'NVIDIA_INVALID_JSON'
      );
    }

    const rawContent = parsed?.choices?.[0]?.message?.content;
    const joined =
      typeof rawContent === 'string'
        ? rawContent
        : Array.isArray(rawContent)
          ? rawContent
              .map((part) =>
                typeof part === 'object' && part !== null && 'text' in part
                  ? String((part as { text?: unknown }).text ?? '')
                  : ''
              )
              .join('\n')
          : '';

    const cleanText = stripThinkTags(joined);
    if (!cleanText) {
      throw new NvidiaNimError(
        'O motor NVIDIA NIM retornou resposta vazia.',
        502,
        'NVIDIA_EMPTY_RESPONSE'
      );
    }

    return {
      text: cleanText,
      model,
      provedor: 'NVIDIA NIM',
    };
  } catch (err) {
    if (err instanceof NvidiaNimError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new NvidiaNimError(
        'Tempo limite de 60s excedido ao consultar o motor NVIDIA NIM.',
        504,
        'NVIDIA_TIMEOUT'
      );
    }
    throw new NvidiaNimError(
      'Erro de rede ao conectar ao gateway NVIDIA NIM.',
      502,
      'NVIDIA_NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }
}
