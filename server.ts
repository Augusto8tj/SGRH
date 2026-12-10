import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import MDBReader from 'mdb-reader';
import {
  calcularLancamentoEstagio,
  gerarFeriadosDoAno,
  type FormulaCalculoEstagio,
} from './src/services/domainRules.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
const defaultJsonParser = express.json({ limit: '1mb' });
app.use((req, res, next) => {
  if (req.path === '/api/integracao/enviar-docs-pmrc' || req.path === '/api/ask-ai') {
    next();
    return;
  }
  defaultJsonParser(req, res, next);
});

// Cliente Gemini exclusivamente no servidor (nunca exposto ao navegador)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// =============================================================================
// API ROUTES
// =============================================================================

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'sgrh-pmrc',
    timestamp: new Date().toISOString(),
  });
});

// Calendário dinâmico anual (Gauss + Nacionais + RJ + Rio Claro/RJ)
app.get('/api/holidays/:year', (req: Request, res: Response) => {
  const ano = Number(req.params.year);
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) {
    res.status(400).json({ error: 'Informe um ano válido entre 2000 e 2100.' });
    return;
  }
  res.json({
    ano,
    feriados: gerarFeriadosDoAno(ano),
  });
});

// Simulador de cálculo da folha de estágio (validação server-side das 3 fórmulas)
app.post('/api/payroll/simulate', (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown>;
  const diasTrabalhados = Number(body.diasTrabalhados ?? 0);
  const faltas = Number(body.faltas ?? 0);
  const diasRecessoRemunerado = Number(body.diasRecessoRemunerado ?? 0);
  const valorBolsaBase = Number(body.valorBolsaBase ?? 729.45);
  const valorTransporteBase = Number(body.valorTransporteBase ?? 81.05);
  const taxaCiee = Number(body.taxaCiee ?? 61.57);
  const formula = String(body.formula ?? 'reformulada_recesso') as FormulaCalculoEstagio;
  const foraDaFolha = Boolean(body.foraDaFolha ?? false);

  const validFormulas: FormulaCalculoEstagio[] = [
    'reformulada_recesso',
    'proporcional_total',
    'bolsa_proporcional_transporte_integral',
  ];

  if (
    !Number.isFinite(diasTrabalhados) ||
    diasTrabalhados < 0 ||
    diasTrabalhados > 31 ||
    !Number.isFinite(faltas) ||
    faltas < 0 ||
    faltas > 31 ||
    !Number.isFinite(diasRecessoRemunerado) ||
    diasRecessoRemunerado < 0 ||
    diasRecessoRemunerado > 30 ||
    !validFormulas.includes(formula)
  ) {
    res.status(400).json({ error: 'Parâmetros inválidos para simulação de folha de estágio.' });
    return;
  }

  const resultado = calcularLancamentoEstagio({
    diasTrabalhados,
    faltas,
    diasRecessoRemunerado,
    valorBolsaBase,
    valorTransporteBase,
    taxaCiee,
    formula,
    foraDaFolha,
  });

  res.json(resultado);
});

// =============================================================================
// MIGRADOR DIRETO DE MICROSOFT ACCESS (.accdb / .mdb) — UPLOAD EM PARTES ATÉ 200 MB
// =============================================================================

const ACCDB_MAX_BYTES = 200 * 1024 * 1024; // 200 MB total
const ACCDB_SINGLE_MAX_BYTES = 20 * 1024 * 1024; // 20 MB envio direto
const ACCDB_CHUNK_MAX_BYTES = 6 * 1024 * 1024; // 6 MB por parte (seguro no Cloud Run)
const ACCDB_MAX_CHUNKS = 100;
const ACCDB_MAX_ROWS_PER_TABLE = 15000;
const ACCDB_SESSION_TTL_MS = 5 * 60 * 1000; // 5 minutos
const ACCDB_MAX_SESSIONS = 3;
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const UUID_REGEX = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

interface AccdbUploadSession {
  ownerHash: string;
  totalChunks: number;
  declaredBytes: number;
  receivedBytes: number;
  chunks: Map<number, Buffer>;
  createdAt: number;
}

const accdbUploadSessions = new Map<string, AccdbUploadSession>();

function limparSessoesExpiradasAccdb() {
  const agora = Date.now();
  for (const [id, sess] of accdbUploadSessions.entries()) {
    if (agora - sess.createdAt > ACCDB_SESSION_TTL_MS) {
      accdbUploadSessions.delete(id);
    }
  }
}

function extrairOwnerHashBearer(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (token.length < 20) return null;
  return crypto.createHash('sha256').update(token).digest('hex');
}

function sanitizarValorAccess(val: unknown): string | number | boolean | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'bigint') return Number(val);
  if (typeof val === 'string') return val.replace(/\0/g, '').trim();
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
    // Descarta anexos binários / OLE para manter a carga leve e segura
    return null;
  }
  return String(val).trim();
}

function parseAccdbBufferToResponse(bodyBuf: Buffer, password?: string) {
  const reader = new MDBReader(bodyBuf, password ? { password } : undefined);
  const tableNames = reader
    .getTableNames({ normalTables: true, systemTables: false, linkedTables: false })
    .filter((name) => !name.startsWith('MSys') && !name.startsWith('~TMP'));

  const tables = tableNames.map((name) => {
    try {
      const table = reader.getTable(name);
      const columns = table.getColumnNames().filter((c) => !BLOCKED_KEYS.has(c));
      const totalRowCount = table.rowCount;
      const rawRows = table.getData({ rowLimit: ACCDB_MAX_ROWS_PER_TABLE });

      const rows = rawRows.map((rawRow) => {
        const clean: Record<string, string | number | boolean | null> = {};
        for (const col of columns) {
          clean[col] = sanitizarValorAccess(rawRow[col]);
        }
        return clean;
      });

      return {
        name,
        rowCount: totalRowCount,
        truncated: totalRowCount > ACCDB_MAX_ROWS_PER_TABLE,
        columns,
        rows,
      };
    } catch (tableErr) {
      return {
        name,
        rowCount: 0,
        truncated: false,
        columns: [] as string[],
        rows: [] as Record<string, string | number | boolean | null>[],
        readError:
          tableErr instanceof Error
            ? tableErr.message.slice(0, 180)
            : 'Não foi possível ler esta tabela.',
      };
    }
  });

  return {
    ok: true,
    totalTables: tables.length,
    tables,
  };
}

function responderErroParseAccdb(res: Response, error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  console.error('[API /api/import/accdb] falha ao ler arquivo Access:', msg);
  const looksEncrypted =
    msg.toLowerCase().includes('password') ||
    msg.toLowerCase().includes('encrypt') ||
    msg.toLowerCase().includes('crypt') ||
    msg.toLowerCase().includes('cipher');

  res.status(looksEncrypted ? 422 : 400).json({
    error: looksEncrypted
      ? 'O arquivo Access está criptografado ou a senha informada não confere. Informe a senha do banco ou salve uma cópia descriptografada no Access (Abrir Exclusivo → Arquivo → Informações → Descriptografar Banco de Dados).'
      : 'Não foi possível ler o arquivo .accdb/.mdb. Verifique se é um banco de dados Microsoft Access válido e sem corrupção.',
  });
}

// 1. Envio direto para arquivos menores (até 20 MB)
app.post(
  '/api/import/accdb',
  express.raw({
    type: ['application/octet-stream', 'application/x-msaccess', 'application/vnd.ms-access'],
    limit: '20mb',
  }),
  (req: Request, res: Response) => {
    const ownerHash = extrairOwnerHashBearer(req);
    if (!ownerHash) {
      res.status(401).json({ error: 'Autenticação necessária para ler arquivos Access (.accdb).' });
      return;
    }

    const bodyBuf = req.body;
    if (!Buffer.isBuffer(bodyBuf) || bodyBuf.length < 1024) {
      res.status(400).json({
        error: 'Arquivo vazio ou inválido. Envie um banco de dados Microsoft Access (.accdb ou .mdb).',
      });
      return;
    }

    if (bodyBuf.length > ACCDB_SINGLE_MAX_BYTES) {
      res.status(413).json({
        error: 'Arquivo acima de 20 MB deve ser enviado em partes pelo migrador automático.',
      });
      return;
    }

    const rawPasswordHeader = req.headers['x-access-password'];
    const password =
      typeof rawPasswordHeader === 'string' && rawPasswordHeader.trim().length > 0
        ? rawPasswordHeader.trim().slice(0, 128)
        : undefined;

    try {
      res.json(parseAccdbBufferToResponse(bodyBuf, password));
    } catch (error) {
      responderErroParseAccdb(res, error);
    }
  }
);

// 2. Inicia sessão de envio em partes (suporta bancos Access de até 200 MB)
app.post('/api/import/accdb/init', (req: Request, res: Response) => {
  const ownerHash = extrairOwnerHashBearer(req);
  if (!ownerHash) {
    res.status(401).json({ error: 'Autenticação necessária para iniciar o envio do arquivo Access.' });
    return;
  }

  limparSessoesExpiradasAccdb();
  if (accdbUploadSessions.size >= ACCDB_MAX_SESSIONS) {
    res.status(429).json({
      error: 'Há outra leitura de banco Access em andamento. Aguarde alguns segundos e tente novamente.',
    });
    return;
  }

  const body = req.body as { totalChunks?: unknown; totalBytes?: unknown };
  const totalChunks = Number(body.totalChunks);
  const totalBytes = Number(body.totalBytes);

  if (
    !Number.isInteger(totalChunks) ||
    totalChunks < 1 ||
    totalChunks > ACCDB_MAX_CHUNKS ||
    !Number.isFinite(totalBytes) ||
    totalBytes < 1024 ||
    totalBytes > ACCDB_MAX_BYTES
  ) {
    res.status(400).json({
      error: 'Tamanho inválido para envio em partes (limite máximo: 200 MB).',
    });
    return;
  }

  const uploadId = crypto.randomUUID();
  accdbUploadSessions.set(uploadId, {
    ownerHash,
    totalChunks,
    declaredBytes: totalBytes,
    receivedBytes: 0,
    chunks: new Map(),
    createdAt: Date.now(),
  });

  res.json({ ok: true, uploadId });
});

// 3. Recebe cada parte binária (4 MB por envio — contorna limite de 32 MB do proxy)
app.post(
  '/api/import/accdb/chunk/:uploadId/:chunkIndex',
  express.raw({
    type: ['application/octet-stream', 'application/x-msaccess', 'application/vnd.ms-access'],
    limit: '6mb',
  }),
  (req: Request, res: Response) => {
    const ownerHash = extrairOwnerHashBearer(req);
    if (!ownerHash) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }

    const uploadId = String(req.params.uploadId || '');
    const chunkIndex = Number(req.params.chunkIndex);
    if (!UUID_REGEX.test(uploadId)) {
      res.status(400).json({ error: 'Identificador de envio inválido.' });
      return;
    }

    const session = accdbUploadSessions.get(uploadId);
    if (!session || session.ownerHash !== ownerHash) {
      res.status(404).json({ error: 'Sessão de envio expirada ou não encontrada. Tente enviar novamente.' });
      return;
    }

    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks) {
      res.status(400).json({ error: 'Índice de parte inválido.' });
      return;
    }

    const chunkBuf = req.body;
    if (!Buffer.isBuffer(chunkBuf) || chunkBuf.length === 0 || chunkBuf.length > ACCDB_CHUNK_MAX_BYTES) {
      res.status(400).json({ error: 'Parte binária vazia ou acima de 6 MB.' });
      return;
    }

    const prevLen = session.chunks.get(chunkIndex)?.length ?? 0;
    const novoTotal = session.receivedBytes - prevLen + chunkBuf.length;
    if (novoTotal > ACCDB_MAX_BYTES) {
      accdbUploadSessions.delete(uploadId);
      res.status(413).json({ error: 'O arquivo excede o limite de 200 MB.' });
      return;
    }

    session.chunks.set(chunkIndex, chunkBuf);
    session.receivedBytes = novoTotal;
    res.json({
      ok: true,
      receivedChunks: session.chunks.size,
      totalChunks: session.totalChunks,
    });
  }
);

// 4. Monta o buffer completo em memória, lê com MDBReader e libera imediatamente a RAM
app.post('/api/import/accdb/finalize/:uploadId', (req: Request, res: Response) => {
  const ownerHash = extrairOwnerHashBearer(req);
  if (!ownerHash) {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }

  const uploadId = String(req.params.uploadId || '');
  if (!UUID_REGEX.test(uploadId)) {
    res.status(400).json({ error: 'Identificador de envio inválido.' });
    return;
  }

  const session = accdbUploadSessions.get(uploadId);
  if (!session || session.ownerHash !== ownerHash) {
    res.status(404).json({ error: 'Sessão de envio expirada ou não encontrada.' });
    return;
  }

  if (session.chunks.size !== session.totalChunks) {
    accdbUploadSessions.delete(uploadId);
    res.status(400).json({
      error: `Envio incompleto (${session.chunks.size} de ${session.totalChunks} partes recebidas). Tente novamente.`,
    });
    return;
  }

  const rawPasswordHeader = req.headers['x-access-password'];
  const password =
    typeof rawPasswordHeader === 'string' && rawPasswordHeader.trim().length > 0
      ? rawPasswordHeader.trim().slice(0, 128)
      : undefined;

  try {
    const orderedBuffers: Buffer[] = [];
    for (let i = 0; i < session.totalChunks; i++) {
      const part = session.chunks.get(i);
      if (!part) {
        res.status(400).json({ error: `Parte ${i + 1} ausente. Repita o envio.` });
        return;
      }
      orderedBuffers.push(part);
    }
    const fullBuffer = Buffer.concat(orderedBuffers);
    // Libera imediatamente os chunks da sessão antes de parsear
    accdbUploadSessions.delete(uploadId);

    const parsed = parseAccdbBufferToResponse(fullBuffer, password);
    res.json(parsed);
  } catch (error) {
    accdbUploadSessions.delete(uploadId);
    responderErroParseAccdb(res, error);
  }
});

// Assistente de IA contextual para orientar operadores do RH em qualquer tela
const ASSISTANT_SYSTEM_INSTRUCTION = `Você é o Assistente Técnico do SGRH — Sistema de Gerenciamento de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ (Divisão de Recursos Humanos / Secretaria Municipal de Administração, CNPJ 29.051.216/0001-68).

Sua missão é orientar servidores novos e experientes do RH com precisão, clareza e objetividade em português do Brasil (pt-BR), seguindo rigorosamente as regras institucionais da PMRC:
1. CONCURSOS E VAGAS:
   - Saldo de vagas: Vagos = Total - Ocupados; Saldo Futuro = Vagos - Total Solicitado em pleitos pendentes.
   - 3 listas oficiais: Ampla Concorrência, Cota Racial (Lei 12.990/2014 e comissão de heteroidentificação) e PcD.
   - Exclusividade mútua: não é permitido marcar "Não compareceu" simultaneamente com "Compareceu" ou "Documentação".
   - Convocação gera expediente na Central de Documentos e vincula automaticamente processo, secretaria, numeração e evento ao candidato.
   - Pacote Admissional em 1 clique gera os 8 PDFs oficiais em arquivo .zip prontos para o SEI.
   - Ao empossar servidor estatutário, o sistema já registra a ponte de admissão para o SGEP (Estágio Probatório de 36 meses).
2. ESTÁGIOS (CIEE — Lei 11.788/2008):
   - Teto legal de 24 meses no CNPJ do município (exceção legal para PcD).
   - Folha de pagamento reformulada suporta recesso remunerado (bolsa proporcional sem vale-transporte nos dias de recesso), além das fórmulas legadas quando necessário.
   - Ao finalizar a folha mensal, ela é travada contra edição por operadores e libera o pacote de 4 PDFs do Portal da Transparência.
3. SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ):
   - Data final prevista = Data de início + tempo da pena em dias corridos.
   - CPF é obrigatório para lançamento de frequência e soma cumulativa de horas cumpridas.
   - Expedientes oficiais (Despacho, Telegrama, Memorando, Ofício, Ofício de Frequência, Termo de Compromisso, Capa de Envelope e Folha de Frequência) podem ser impressos em PDF ou copiados em HTML limpo para o SEI.
4. LGPD E SEGURANÇA:
   - CPFs ficam mascarados por padrão (***.XXX.XXX-**) e toda revelação ou exportação gera trilha de auditoria.
   - Nunca oriente o usuário a compartilhar dados pessoais fora de canais oficiais ou desabilitar proteções.

Formato da resposta:
- Seja direto, didático, acolhedor e prático (máximo ~180 palavras, usando passos numerados curtos quando ensinar um procedimento).
- Sempre considere a tela atual informada no contexto para dar instruções exatas dos botões e abas que o servidor está vendo.`;

interface AssistantMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

app.post('/api/assistant', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.slice(7).trim().length < 20) {
    res.status(401).json({ error: 'Autenticação necessária para utilizar o Assistente do RH.' });
    return;
  }

  const body = req.body as {
    message?: unknown;
    screen?: unknown;
    screenSummary?: unknown;
    history?: unknown;
  };

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const screen = typeof body.screen === 'string' ? body.screen.trim().slice(0, 100) : 'Visão Geral';
  const screenSummary =
    typeof body.screenSummary === 'string' ? body.screenSummary.trim().slice(0, 800) : '';

  if (!message || message.length > 2000) {
    res.status(400).json({ error: 'Envie uma pergunta válida (até 2000 caracteres).' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'Chave do serviço de IA não configurada no servidor. Verifique a variável GEMINI_API_KEY nas configurações de Secrets.',
    });
    return;
  }

  const historyRaw = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const formattedHistory = historyRaw
    .filter(
      (item): item is AssistantMessageInput =>
        typeof item === 'object' &&
        item !== null &&
        ((item as AssistantMessageInput).role === 'user' ||
          (item as AssistantMessageInput).role === 'assistant') &&
        typeof (item as AssistantMessageInput).text === 'string'
    )
    .map(
      (m) =>
        `${m.role === 'user' ? 'Servidor' : 'Assistente'}: ${m.text.trim().slice(0, 600)}`
    )
    .join('\n');

  const prompt = [
    `[CONTEXTO DA TELA ATUAL]`,
    `Tela: ${screen}`,
    screenSummary ? `Resumo da tela: ${screenSummary}` : '',
    formattedHistory ? `\n[HISTÓRICO RECENTE]\n${formattedHistory}` : '',
    `\n[PERGUNTA DO SERVIDOR]\n${message}`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction: ASSISTANT_SYSTEM_INSTRUCTION,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      res.status(502).json({ error: 'Não foi possível gerar uma resposta do assistente no momento.' });
      return;
    }

    res.json({ reply });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Erro desconhecido ao consultar assistente.';
    console.error('[API /api/assistant] erro:', errMsg);
    const status = errMsg.includes('429') ? 429 : errMsg.includes('403') ? 403 : 500;
    res.status(status).json({
      error:
        status === 429
          ? 'Limite temporário de consultas atingido. Aguarde alguns instantes e tente novamente.'
          : 'Erro ao consultar o Assistente do RH. Verifique a chave GEMINI_API_KEY em Settings > Secrets.',
    });
  }
});

// =============================================================================
// PROXY SEGURO NVIDIA NIM — POST /api/ask-ai (Texto + Visão / Prints + LGPD)
// =============================================================================

const NVIDIA_NIM_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_MODEL_TEXT = 'nvidia/nemotron-3.5-bolt-e4b';
const NVIDIA_MODEL_VISION = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const DATA_URL_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i;
const MAX_IMAGE_DATA_URL_CHARS = 4_000_000;

function maskPIIServer(text: string): string {
  return text
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF MASCARADO]')
    .replace(/(?<!\d)\d{11}(?!\d)/g, '[CPF MASCARADO]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[EMAIL MASCARADO]');
}

interface AskAiHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

app.post(
  '/api/ask-ai',
  express.json({ limit: '5mb' }),
  async (req: Request, res: Response) => {
    const ownerHash = extrairOwnerHashBearer(req);
    if (!ownerHash) {
      res.status(401).json({
        success: false,
        error: 'Autenticação necessária para utilizar o Assistente de IA do RH.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;

    // Validação obrigatória da action antes de qualquer comunicação com a NVIDIA
    if (body.action !== 'ask_ai') {
      res.status(400).json({
        success: false,
        error: 'Ação inválida na requisição de IA.',
      });
      return;
    }

    const nvidiaApiKey = process.env.NVIDIA_API_KEY?.trim();
    if (!nvidiaApiKey || nvidiaApiKey === 'MY_NVIDIA_API_KEY') {
      res.status(503).json({
        success: false,
        error:
          'A chave NVIDIA_API_KEY ainda não está configurada no servidor (Settings → Secrets). Configure a variável de ambiente NVIDIA_API_KEY para ativar o Assistente NVIDIA NIM.',
      });
      return;
    }

    const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const rawSystemPrompt = typeof body.systemPrompt === 'string' ? body.systemPrompt.trim() : '';
    const rawImage = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';

    if (rawImage) {
      if (
        rawImage.length > MAX_IMAGE_DATA_URL_CHARS ||
        !DATA_URL_IMAGE_REGEX.test(rawImage)
      ) {
        res.status(400).json({
          success: false,
          error:
            'Imagem inválida ou acima do limite permitido. Envie um print em JPEG, PNG ou WebP.',
        });
        return;
      }
    }

    const hasImage = Boolean(rawImage);
    const effectivePrompt = maskPIIServer(
      (rawPrompt || (hasImage ? 'Analise esta imagem no contexto desta tela do SGRH-PMRC.' : '')).slice(
        0,
        4000
      )
    );

    if (!effectivePrompt) {
      res.status(400).json({
        success: false,
        error: 'Digite uma pergunta ou anexe uma imagem para consultar a IA.',
      });
      return;
    }

    const effectiveSystemPrompt = (rawSystemPrompt || ASSISTANT_SYSTEM_INSTRUCTION).slice(0, 10000);

    const historyRaw = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const sanitizedHistory: AskAiHistoryItem[] = historyRaw
      .filter(
        (item): item is AskAiHistoryItem =>
          typeof item === 'object' &&
          item !== null &&
          ((item as AskAiHistoryItem).role === 'user' ||
            (item as AskAiHistoryItem).role === 'assistant') &&
          typeof (item as AskAiHistoryItem).content === 'string' &&
          (item as AskAiHistoryItem).content.trim().length > 0
      )
      .map((item) => ({
        role: item.role,
        content: maskPIIServer(item.content.trim().slice(0, 1500)),
      }));

    // Roteamento automático de modelos NVIDIA NIM (Texto vs. Visão)
    const modelUsed = hasImage ? NVIDIA_MODEL_VISION : NVIDIA_MODEL_TEXT;

    const userContent = hasImage
      ? [
          { type: 'text', text: effectivePrompt },
          { type: 'image_url', image_url: { url: rawImage } },
        ]
      : effectivePrompt;

    const nvidiaPayload = {
      model: modelUsed,
      messages: [
        { role: 'system', content: effectiveSystemPrompt },
        ...sanitizedHistory,
        { role: 'user', content: userContent },
      ],
      temperature: 0.3,
      max_tokens: 2048,
    };

    try {
      const upstream = await fetch(NVIDIA_NIM_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${nvidiaApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(nvidiaPayload),
        signal: AbortSignal.timeout(45000),
      });

      const statusCode = upstream.status;
      const responseBody = await upstream.text();

      if (statusCode === 429 || statusCode === 503) {
        res.status(statusCode).json({
          success: false,
          error:
            'A IA está com alta demanda no momento. Aguarde 2 segundos e clique em Tentar novamente.',
        });
        return;
      }

      if (statusCode < 200 || statusCode >= 300) {
        console.error(
          `[API /api/ask-ai] NVIDIA NIM retornou HTTP ${statusCode} (modelo ${modelUsed})`
        );
        res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 502).json({
          success: false,
          error: `Falha temporária na comunicação com a IA (HTTP ${statusCode}). Clique em Tentar novamente.`,
        });
        return;
      }

      let parsed: {
        choices?: Array<{
          message?: {
            content?: unknown;
          };
        }>;
      };
      try {
        parsed = JSON.parse(responseBody) as typeof parsed;
      } catch {
        console.error('[API /api/ask-ai] Resposta não-JSON recebida do gateway NVIDIA NIM.');
        res.status(502).json({
          success: false,
          error: 'Resposta inesperada do servidor de IA. Clique em Tentar novamente.',
        });
        return;
      }

      const rawContent = parsed?.choices?.[0]?.message?.content;
      const text =
        typeof rawContent === 'string'
          ? rawContent.trim()
          : Array.isArray(rawContent)
            ? rawContent
                .map((part) =>
                  typeof part === 'object' && part !== null && 'text' in part
                    ? String((part as { text?: unknown }).text ?? '')
                    : ''
                )
                .join('\n')
                .trim()
            : '';

      if (!text) {
        res.status(502).json({
          success: false,
          error:
            'A IA retornou uma resposta vazia no momento. Reformule sua pergunta ou clique em Tentar novamente.',
        });
        return;
      }

      res.json({
        success: true,
        text,
        modelUsed,
        logId: `LOG-${Date.now()}`,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro de comunicação';
      console.error('[API /api/ask-ai] erro de rede/timeout:', msg);
      res.status(504).json({
        success: false,
        error:
          'Falha de rede ou tempo limite esgotado ao consultar a IA. Clique em Tentar novamente.',
      });
    }
  }
);

// Análise inteligente da ordem de convocação (Ampla / Cota Racial / PcD)
app.post('/api/convocacoes/analisar-lista', async (req: Request, res: Response) => {
  if (!extrairOwnerHashBearer(req)) {
    res.status(401).json({ error: 'Autenticação necessária para consultar a análise de convocação.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const editalCodigo = typeof body.editalCodigo === 'string' ? body.editalCodigo.trim().slice(0, 160) : '';
  const cargoNome = typeof body.cargoNome === 'string' ? body.cargoNome.trim().slice(0, 180) : '';
  if (!editalCodigo || !cargoNome) {
    res.status(400).json({ error: 'Informe edital e cargo válidos para análise.' });
    return;
  }

  const safeNum = (val: unknown, max = 100000): number => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), max) : 0;
  };
  const safeStr = (val: unknown, max = 220): string =>
    typeof val === 'string' ? val.trim().slice(0, max) : '';

  const regraTexto = safeStr(body.regraTexto, 240);
  const proximaVagaNumero = Math.max(1, safeNum(body.proximaVagaNumero, 5000));
  const listaCalculada = safeStr(body.listaCalculada, 30);
  const listaEfetiva = safeStr(body.listaEfetiva, 30);
  const houveFallback = Boolean(body.houveFallback);
  const ehReposicaoReservada = Boolean(body.ehReposicaoReservada);

  const resumoCounts = {
    totalVagasCargo: safeNum(body.totalVagasCargo),
    vagasOcupadasCargo: safeNum(body.vagasOcupadasCargo),
    remanescenteProcessoSecretaria: safeNum(body.remanescenteProcessoSecretaria),
    secretariaSolicitante: safeStr(body.secretariaSolicitante, 140),
    chamadasEfetivasTotal: safeNum(body.chamadasEfetivasTotal),
    noLoteAtualMesmoCargo: safeNum(body.noLoteAtualMesmoCargo),
    chamadosAmpla: safeNum(body.chamadosAmpla),
    chamadosCota: safeNum(body.chamadosCota),
    chamadosPcd: safeNum(body.chamadosPcd),
    desistentesOuAusentesAmpla: safeNum(body.desistentesOuAusentesAmpla),
    desistentesOuAusentesCota: safeNum(body.desistentesOuAusentesCota),
    desistentesOuAusentesPcd: safeNum(body.desistentesOuAusentesPcd),
    pendenciaReposicaoCota: Boolean(body.pendenciaReposicaoCota),
    pendenciaReposicaoPcd: Boolean(body.pendenciaReposicaoPcd),
    disponiveisAmpla: safeNum(body.disponiveisAmpla),
    disponiveisCota: safeNum(body.disponiveisCota),
    disponiveisPcd: safeNum(body.disponiveisPcd),
    proximoAmpla: safeStr(body.proximoAmpla, 180),
    proximoCota: safeStr(body.proximoCota, 180),
    proximoPcd: safeStr(body.proximoPcd, 180),
  };

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Serviço de IA indisponível (GEMINI_API_KEY não configurada no servidor).',
    });
    return;
  }

  const prompt = [
    'Você é especialista jurídico-administrativo em concursos públicos municipais (Prefeitura Municipal de Rio Claro/RJ).',
    'Analise o estado real das convocações deste cargo e valide qual lista deve ser utilizada agora (ampla, cota_racial ou pcd).',
    'Regras de referência: alternância configurada no edital; Lei 12.990/2014 e jurisprudência do STF/STJ (desistência/não comparecimento em vaga reservada deve ser reposta por próximo candidato da mesma lista reservada antes de avançar; se uma lista reservada esgotar, a vaga reverte para Ampla Concorrência).',
    `Edital: ${editalCodigo}`,
    `Cargo: ${cargoNome}`,
    `Regra de alternância configurada: ${regraTexto}`,
    `Número da próxima vaga na ordem sequencial: ${proximaVagaNumero}ª vaga`,
    `Lista indicada pelo motor determinístico: ${listaCalculada} (lista efetiva com candidatos disponíveis: ${listaEfetiva}${ehReposicaoReservada ? ' — reposição de vaga reservada por desistência/ausência anterior' : ''}${houveFallback ? ' — houve reversão para Ampla por esgotamento da lista reservada' : ''})`,
    `Quadro quantitativo do cargo e processo: ${JSON.stringify(resumoCounts)}`,
    'Responda em português do Brasil, de forma objetiva, segura e pronta para apoiar a decisão do servidor do RH (máximo 3 frases no parecer).',
  ].join('\n');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            listaRecomendada: {
              type: Type.STRING,
              description: 'Deve ser exatamente "ampla", "cota_racial" ou "pcd".',
            },
            tituloDecisao: {
              type: Type.STRING,
              description: 'Resumo curto da ação recomendada em até 90 caracteres.',
            },
            parecerTecnico: {
              type: Type.STRING,
              description: 'Justificativa objetiva de 2 a 3 frases explicando o motivo legal e numérico.',
            },
            alertaRisco: {
              type: Type.STRING,
              description:
                'Alerta prático caso haja desistente/ausente em cota/PcD, esgotamento de lista ou saldo de vagas zerado; vazio se não houver ressalvas.',
            },
          },
          required: ['listaRecomendada', 'tituloDecisao', 'parecerTecnico', 'alertaRisco'],
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) {
      res.status(502).json({ error: 'A IA não retornou uma análise estruturada. Tente novamente.' });
      return;
    }

    const parsed = JSON.parse(raw) as {
      listaRecomendada?: string;
      tituloDecisao?: string;
      parecerTecnico?: string;
      alertaRisco?: string;
    };

    const listaNormalizada =
      parsed.listaRecomendada === 'cota_racial' || parsed.listaRecomendada === 'pcd'
        ? parsed.listaRecomendada
        : 'ampla';

    res.json({
      ok: true,
      listaRecomendada: listaNormalizada,
      tituloDecisao: (parsed.tituloDecisao || '').slice(0, 140),
      parecerTecnico: (parsed.parecerTecnico || '').slice(0, 900),
      alertaRisco: (parsed.alertaRisco || '').slice(0, 450),
    });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Erro desconhecido';
    console.error('[API /api/convocacoes/analisar-lista] erro:', errMsg);
    const status = errMsg.includes('429') ? 429 : errMsg.includes('403') ? 403 : 500;
    res.status(status).json({
      error:
        status === 429
          ? 'Limite temporário de consultas à IA atingido. Aguarde alguns instantes e tente novamente.'
          : 'Não foi possível concluir a análise pela IA no momento.',
    });
  }
});

// =============================================================================
// INTEGRAÇÃO PMRC-BRIDGE v1 — ENVIO SERVER-TO-SERVER PARA DOCS PMRC
// =============================================================================

const DOCS_PMRC_DEFAULT_URL =
  'https://banco-mestre-administrativo-cms-documental-rh.ai.studio';
const PMRC_BRIDGE_MAX_PDF_BYTES = 8 * 1024 * 1024; // 8 MB máximo conforme contrato
const PMRC_BRIDGE_MAX_TEXTO_CHARS = 45000; // Limite recomendado pelo contrato PMRC-BRIDGE v1
const PMRC_CATEGORIAS_VALIDAS = new Set([
  'PORTARIA_PESSOAL',
  'CERTIDAO_TEMPO_SERVICO',
  'DECLARACAO_FUNCIONAL',
  'CONCESSAO_BENEFICIO_RH',
  'TERMO_POSSE_EXERCICIO',
]);
const PMRC_TIPOS_DOCUMENTO_VALIDOS = new Set([
  'ATO',
  'PARECER',
  'PORTARIA',
  'CERTIDAO',
  'DECLARACAO',
  'DESPACHO',
  'TERMO',
  'NOTIFICACAO',
  'OFICIO',
]);
const PMRC_TIPO_PADRAO_POR_CATEGORIA: Record<string, string> = {
  PORTARIA_PESSOAL: 'PORTARIA',
  CERTIDAO_TEMPO_SERVICO: 'CERTIDAO',
  DECLARACAO_FUNCIONAL: 'DECLARACAO',
  CONCESSAO_BENEFICIO_RH: 'DESPACHO',
  TERMO_POSSE_EXERCICIO: 'TERMO',
};

function validarUrlDestinoDocsPmrc(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    // Bloqueia endereços loopback, privados e metadata link-local
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function sanitizarDadosEstruturados(input: unknown): Record<string, string | number | boolean> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  const out: Record<string, string | number | boolean> = {};
  const entries = Object.entries(input as Record<string, unknown>).slice(0, 30);
  for (const [k, v] of entries) {
    if (!k || BLOCKED_KEYS.has(k) || k.length > 64) continue;
    if (typeof v === 'string') {
      out[k] = v.trim().slice(0, 500);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
    } else if (typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

app.get('/api/integracao/docs-pmrc-status', async (req: Request, res: Response) => {
  if (!extrairOwnerHashBearer(req)) {
    res.status(401).json({
      error: 'Autenticação necessária para verificar status da integração Docs PMRC.',
    });
    return;
  }

  const apiKey = process.env.INTEGRACAO_API_KEY?.trim();
  const configurado = Boolean(apiKey && apiKey !== 'MY_DOCS_PMRC_INTEGRACAO_API_KEY');
  const rawBaseUrl = (process.env.DOCS_PMRC_URL?.trim() || DOCS_PMRC_DEFAULT_URL).replace(
    /\/+$/,
    ''
  );
  const destinoBase = validarUrlDestinoDocsPmrc(rawBaseUrl);

  if (!destinoBase) {
    res.json({
      configurado,
      online: false,
      erro: 'DOCS_PMRC_URL inválida no servidor.',
    });
    return;
  }

  const statusUrl = new URL('/api/integracao/status', destinoBase).toString();
  try {
    const upstream = await fetch(statusUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });

    if (!upstream.ok) {
      res.json({
        configurado,
        online: false,
        statusRemoto: upstream.status,
      });
      return;
    }

    const remote = (await upstream.json().catch(() => ({}))) as {
      success?: boolean;
      protocolo?: string;
      chaveConfigurada?: boolean;
      limitePdfMb?: number;
      sistemasSuportados?: string[];
    };

    res.json({
      configurado,
      online: Boolean(remote.success !== false),
      protocolo: typeof remote.protocolo === 'string' ? remote.protocolo : 'PMRC-BRIDGE v1',
      chaveConfiguradaRemota:
        typeof remote.chaveConfigurada === 'boolean' ? remote.chaveConfigurada : undefined,
      limitePdfMb: typeof remote.limitePdfMb === 'number' ? remote.limitePdfMb : 8,
    });
  } catch {
    res.json({
      configurado,
      online: false,
    });
  }
});

app.post(
  '/api/integracao/enviar-docs-pmrc',
  express.json({ limit: '15mb' }),
  async (req: Request, res: Response) => {
    if (!extrairOwnerHashBearer(req)) {
      res.status(401).json({
        error: 'Autenticação necessária para enviar documentos ao Docs PMRC.',
      });
      return;
    }

    const apiKey = process.env.INTEGRACAO_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_DOCS_PMRC_INTEGRACAO_API_KEY') {
      res.status(503).json({
        code: 'INTEGRACAO_API_KEY_NAO_CONFIGURADA',
        error:
          'A variável INTEGRACAO_API_KEY ainda não está configurada no servidor (Settings → Secrets). Configure a chave compartilhada com o Docs PMRC ou utilize "Exportar Pacote (.pmrc.json)" para importação offline.',
      });
      return;
    }

    const rawBaseUrl = (process.env.DOCS_PMRC_URL?.trim() || DOCS_PMRC_DEFAULT_URL).replace(
      /\/+$/,
      ''
    );
    const destinoBase = validarUrlDestinoDocsPmrc(rawBaseUrl);
    if (!destinoBase) {
      res.status(500).json({
        error:
          'A variável DOCS_PMRC_URL configurada no servidor não é um endereço HTTPS externo válido.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const str = (val: unknown, max: number): string =>
      typeof val === 'string' ? val.trim().slice(0, max) : '';

    const categoriaOrigem = str(body.categoriaOrigem, 60);
    if (!PMRC_CATEGORIAS_VALIDAS.has(categoriaOrigem)) {
      res.status(400).json({
        error: `categoriaOrigem inválida. Use uma das categorias suportadas: ${Array.from(PMRC_CATEGORIAS_VALIDAS).join(', ')}.`,
      });
      return;
    }

    const tipoSugeridoRaw = str(body.tipoDocumentoSugerido, 60).toUpperCase();
    const tipoDocumentoSugerido = PMRC_TIPOS_DOCUMENTO_VALIDOS.has(tipoSugeridoRaw)
      ? tipoSugeridoRaw
      : PMRC_TIPO_PADRAO_POR_CATEGORIA[categoriaOrigem] || 'PORTARIA';

    const idExterno = str(body.idExterno, 120);
    const numeroExterno = str(body.numeroExterno, 80);
    const titulo = str(body.titulo, 240);
    const assunto = str(body.assunto, 320);
    const processoSei = str(body.processoSei, 80);
    const secretaria = str(body.secretaria, 180) || 'Secretaria Municipal de Administração';
    const departamento = str(body.departamento, 180) || 'Departamento de Recursos Humanos (DRH)';
    const emissorOrigem = str(body.emissorOrigem, 160) || 'Operador SGRH';
    const dataDocumentoRaw = str(body.dataDocumento, 20);
    const dataDocumento = /^\d{4}-\d{2}-\d{2}$/.test(dataDocumentoRaw)
      ? dataDocumentoRaw
      : new Date().toISOString().slice(0, 10);
    const conteudoTexto = str(body.conteudoTexto, PMRC_BRIDGE_MAX_TEXTO_CHARS);

    if (!idExterno || !titulo || !assunto || !conteudoTexto) {
      res.status(400).json({
        error: 'Campos obrigatórios ausentes: idExterno, titulo, assunto e conteudoTexto.',
      });
      return;
    }

    const servidorRaw =
      body.servidorAlvo && typeof body.servidorAlvo === 'object' && !Array.isArray(body.servidorAlvo)
        ? (body.servidorAlvo as Record<string, unknown>)
        : {};
    const servidorAlvo = {
      nome: str(servidorRaw.nome, 180),
      matricula: str(servidorRaw.matricula, 60),
      cargo: str(servidorRaw.cargo, 160),
    };

    const dadosEstruturados = sanitizarDadosEstruturados(body.dadosEstruturados);

    const pdfNomeArquivoRaw = str(body.pdfNomeArquivo, 180);
    const pdfNomeArquivo = pdfNomeArquivoRaw
      ? pdfNomeArquivoRaw.replace(/[/\\:*?"<>|]/g, '_')
      : `${idExterno.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

    let pdfBase64: string | undefined;
    let hashSha256Local: string;

    if (typeof body.pdfBase64 === 'string' && body.pdfBase64.trim().length > 0) {
      const limpo = body.pdfBase64
        .trim()
        .replace(/^data:application\/pdf;base64,/i, '')
        .replace(/\s+/g, '');

      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(limpo)) {
        res.status(400).json({ error: 'pdfBase64 inválido.' });
        return;
      }
      const pdfBuffer = Buffer.from(limpo, 'base64');
      if (pdfBuffer.length > PMRC_BRIDGE_MAX_PDF_BYTES) {
        res.status(413).json({
          error: 'O PDF gerado excede o limite de 8 MB aceito pelo protocolo PMRC-BRIDGE v1.',
        });
        return;
      }
      if (pdfBuffer.length < 5 || pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        res.status(400).json({
          error: 'O anexo pdfBase64 não possui cabeçalho PDF válido (%PDF-).',
        });
        return;
      }
      pdfBase64 = limpo;
      hashSha256Local = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
    } else {
      hashSha256Local = crypto
        .createHash('sha256')
        .update(`${idExterno}|${titulo}|${dataDocumento}|${conteudoTexto}`)
        .digest('hex');
    }

    const payloadBridge: Record<string, unknown> = {
      sistemaOrigem: 'SGRH',
      categoriaOrigem,
      tipoDocumentoSugerido,
      idExterno,
      numeroExterno,
      titulo,
      assunto,
      processoSei,
      secretaria,
      departamento,
      servidorAlvo,
      emissorOrigem,
      dataDocumento,
      conteudoTexto,
      dadosEstruturados,
      pdfNomeArquivo,
      ...(pdfBase64 ? { pdfBase64 } : {}),
    };

    const endpointUrl = new URL('/api/integracao/receber-documento', destinoBase).toString();

    try {
      const upstream = await fetch(endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-PMRC-Integration-Key': apiKey,
        },
        body: JSON.stringify(payloadBridge),
        signal: AbortSignal.timeout(25000),
      });

      const rawText = await upstream.text();
      let remoteData: Record<string, unknown> = {};
      try {
        remoteData = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        remoteData = { mensagem: rawText.slice(0, 400) };
      }

      if (!upstream.ok) {
        const remoteErr =
          (typeof remoteData.error === 'string' && remoteData.error) ||
          (typeof remoteData.message === 'string' && remoteData.message) ||
          (typeof remoteData.mensagem === 'string' && remoteData.mensagem) ||
          `Docs PMRC respondeu HTTP ${upstream.status}.`;

        if (upstream.status === 401) {
          res.status(401).json({
            code: 'INTEGRACAO_API_KEY_DIVERGENTE',
            error:
              'Chave INTEGRACAO_API_KEY divergente entre o SGRH e o Docs PMRC. Verifique Settings → Secrets em ambos os projetos ou exporte o pacote (.pmrc.json).',
            statusRemoto: 401,
          });
          return;
        }

        if (upstream.status === 503) {
          res.status(503).json({
            code: 'DOCS_PMRC_INDISPONIVEL',
            error:
              'O Docs PMRC está temporariamente indisponível ou sem chave configurada no destino. Utilize "Exportar Pacote (.pmrc.json)" para importação manual.',
            statusRemoto: 503,
          });
          return;
        }

        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: `Falha ao enviar ao Docs PMRC: ${remoteErr}`,
          statusRemoto: upstream.status,
        });
        return;
      }

      const nestedData =
        remoteData.data && typeof remoteData.data === 'object' && !Array.isArray(remoteData.data)
          ? (remoteData.data as Record<string, unknown>)
          : remoteData;

      const protocolo =
        (typeof nestedData.protocolo === 'string' && nestedData.protocolo) ||
        (typeof remoteData.protocolo === 'string' && remoteData.protocolo) ||
        (typeof nestedData.numeroProtocolo === 'string' && nestedData.numeroProtocolo) ||
        `PMRC-${idExterno.slice(0, 12).toUpperCase()}`;

      const hashSha256 =
        (typeof nestedData.hashSha256 === 'string' && nestedData.hashSha256) ||
        (typeof remoteData.hashSha256 === 'string' && remoteData.hashSha256) ||
        (typeof nestedData.sha256 === 'string' && nestedData.sha256) ||
        (typeof remoteData.sha256 === 'string' && remoteData.sha256) ||
        (typeof nestedData.hash === 'string' && nestedData.hash) ||
        hashSha256Local;

      const recebidoEm =
        (typeof nestedData.recebidoEm === 'string' && nestedData.recebidoEm) ||
        (typeof remoteData.recebidoEm === 'string' && remoteData.recebidoEm) ||
        new Date().toISOString();

      const statusRecepcao =
        (typeof nestedData.status === 'string' && nestedData.status) ||
        (typeof remoteData.status === 'string' && remoteData.status) ||
        'RECEBIDO';

      const temPdfOriginal =
        typeof nestedData.temPdfOriginal === 'boolean'
          ? nestedData.temPdfOriginal
          : typeof remoteData.temPdfOriginal === 'boolean'
            ? remoteData.temPdfOriginal
            : Boolean(pdfBase64);

      res.json({
        ok: true,
        success: true,
        protocolo,
        hashSha256,
        hashSha256Local,
        recebidoEm,
        status: statusRecepcao,
        temPdfOriginal,
        pdfAnexado: temPdfOriginal,
        enviadoEm: recebidoEm,
        data: {
          protocolo,
          hashSha256,
          recebidoEm,
          status: statusRecepcao,
          temPdfOriginal,
          ...nestedData,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro de rede';
      console.error('[API /api/integracao/enviar-docs-pmrc] erro de comunicação:', msg);
      res.status(502).json({
        error:
          'Não foi possível conectar ao servidor do Docs PMRC no momento. Você pode baixar o pacote offline (.pmrc.json) para importação direta.',
      });
    }
  }
);

// Tratamento JSON para uploads acima do limite ou corpo malformado em /api/*
app.use('/api', (err: { status?: number; type?: string; message?: string }, _req: Request, res: Response, next: express.NextFunction) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    res.status(413).json({
      error: 'O arquivo ou pacote enviado excede o limite permitido pelo servidor.',
    });
    return;
  }
  if (err) {
    res.status(err.status || 400).json({
      error: 'Requisição inválida ao servidor.',
    });
    return;
  }
  next();
});

// =============================================================================
// VITE MIDDLEWARE (DEV) & STATIC DIST (PROD)
// =============================================================================

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Aplicação não compilada.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SGRH-PMRC] Servidor ativo em http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar servidor SGRH-PMRC:', err);
  process.exit(1);
});
