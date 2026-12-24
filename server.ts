import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import MDBReader from 'mdb-reader';
import {
  calcularLancamentoEstagio,
  gerarFeriadosDoAno,
  type FormulaCalculoEstagio,
} from './src/services/domainRules.ts';
import {
  callNvidiaNimChat,
  getNvidiaConfig,
  isNvidiaConfigured,
  NvidiaNimError,
} from './src/ai/nvidiaNimClient.ts';
import { analyzeAndMaskLGPD, maskPIIReversible } from './src/lib/piiMasking.ts';
import { DICAS_SGRH, extractGuidedSteps } from './src/lib/sgrhHelpCatalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
const defaultJsonParser = express.json({ limit: '1mb' });
app.use((req, res, next) => {
  if (
    req.path === '/api/integracao/enviar-docs-pmrc' ||
    req.path === '/api/ask-ai' ||
    req.path === '/api/ai/ollama-proxy' ||
    req.path === '/api/totem/publicar'
  ) {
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

const DEFAULT_GAS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbyM9rlHTbW30NmbztUAVc7bXidog1JKb08LJsZgRY115cwAso-mNx4FSu9UKqIy2Mmj/exec';
const GAS_SESSION_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutos
const GAS_SESSION_CACHE_MAX_ENTRIES = 200;

interface CachedGasSession {
  ownerHash: string;
  userId: string;
  matricula: string;
  nome: string;
  nivel: 'ADMIN' | 'RH' | 'PADRAO';
  expiresAt: number;
}

const gasSessionCache = new Map<string, CachedGasSession>();

function getServerGasWebAppUrl(): string {
  const raw = process.env.GAS_WEBAPP_URL?.trim() || DEFAULT_GAS_WEBAPP_URL;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com')
    ) {
      return parsed.toString();
    }
  } catch {
    // fallback para URL oficial fixa
  }
  return DEFAULT_GAS_WEBAPP_URL;
}

function extrairBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (token.length < 20 || token.length > 160 || !token.startsWith('sess_')) return null;
  return token;
}

function limparCacheSessaoGasExpirado() {
  const agora = Date.now();
  for (const [hash, entry] of gasSessionCache.entries()) {
    if (entry.expiresAt <= agora) {
      gasSessionCache.delete(hash);
    }
  }
  if (gasSessionCache.size > GAS_SESSION_CACHE_MAX_ENTRIES) {
    const excesso = gasSessionCache.size - GAS_SESSION_CACHE_MAX_ENTRIES;
    let removidos = 0;
    for (const key of gasSessionCache.keys()) {
      gasSessionCache.delete(key);
      removidos++;
      if (removidos >= excesso) break;
    }
  }
}

async function exigirSessaoGasServidor(
  req: Request,
  res: Response,
  options?: { mensagemErro?: string; exigirEscrita?: boolean; jsonSuccessField?: boolean }
): Promise<CachedGasSession | null> {
  const mensagemNaoAuth =
    options?.mensagemErro || 'Autenticação necessária. Faça login novamente no SGRH.';
  const responderErro = (status: number, error: string) => {
    if (options?.jsonSuccessField) {
      res.status(status).json({ success: false, error });
    } else {
      res.status(status).json({ error });
    }
  };

  const token = extrairBearerToken(req);
  if (!token) {
    responderErro(401, mensagemNaoAuth);
    return null;
  }

  const ownerHash = crypto.createHash('sha256').update(token).digest('hex');
  const agora = Date.now();
  const cached = gasSessionCache.get(ownerHash);
  if (cached && cached.expiresAt > agora) {
    if (options?.exigirEscrita && cached.nivel === 'PADRAO') {
      responderErro(
        403,
        'Permissão insuficiente: seu perfil possui acesso somente leitura para esta operação.'
      );
      return null;
    }
    return cached;
  }

  try {
    const upstream = await fetch(getServerGasWebAppUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'VALIDAR_SESSAO', token }),
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
    });

    const rawText = await upstream.text();
    let parsed: {
      success?: boolean;
      code?: string;
      error?: string;
      user?: { id?: unknown; matricula?: unknown; nome?: unknown; nivel?: unknown; ativo?: unknown };
    };
    try {
      parsed = JSON.parse(rawText) as typeof parsed;
    } catch {
      responderErro(
        503,
        'Não foi possível validar sua sessão junto à planilha no momento. Tente novamente.'
      );
      return null;
    }

    if (!upstream.ok || !parsed.success || !parsed.user) {
      gasSessionCache.delete(ownerHash);
      responderErro(401, parsed.error || mensagemNaoAuth);
      return null;
    }

    const nivelRaw = String(parsed.user.nivel || 'PADRAO').trim().toUpperCase();
    const nivel: 'ADMIN' | 'RH' | 'PADRAO' =
      nivelRaw === 'ADMIN' || nivelRaw === 'RH' ? nivelRaw : 'PADRAO';

    const sess: CachedGasSession = {
      ownerHash,
      userId: String(parsed.user.id || ''),
      matricula: String(parsed.user.matricula || ''),
      nome: String(parsed.user.nome || 'Servidor PMRC'),
      nivel,
      expiresAt: Date.now() + GAS_SESSION_CACHE_TTL_MS,
    };

    limparCacheSessaoGasExpirado();
    gasSessionCache.set(ownerHash, sess);

    if (options?.exigirEscrita && sess.nivel === 'PADRAO') {
      responderErro(
        403,
        'Permissão insuficiente: seu perfil possui acesso somente leitura para esta operação.'
      );
      return null;
    }

    return sess;
  } catch (err) {
    console.error(
      '[Auth GAS] falha ao validar sessão no Apps Script:',
      err instanceof Error ? err.message : err
    );
    responderErro(
      503,
      'Serviço de validação de sessão temporariamente indisponível. Tente novamente em instantes.'
    );
    return null;
  }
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
  async (req: Request, res: Response) => {
    const sess = await exigirSessaoGasServidor(req, res, {
      mensagemErro: 'Autenticação necessária para ler arquivos Access (.accdb).',
      exigirEscrita: true,
    });
    if (!sess) return;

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
app.post('/api/import/accdb/init', async (req: Request, res: Response) => {
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária para iniciar o envio do arquivo Access.',
    exigirEscrita: true,
  });
  if (!sess) return;
  const ownerHash = sess.ownerHash;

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
  async (req: Request, res: Response) => {
    const sess = await exigirSessaoGasServidor(req, res, {
      mensagemErro: 'Autenticação necessária.',
      exigirEscrita: true,
    });
    if (!sess) return;
    const ownerHash = sess.ownerHash;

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
app.post('/api/import/accdb/finalize/:uploadId', async (req: Request, res: Response) => {
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária.',
    exigirEscrita: true,
  });
  if (!sess) return;
  const ownerHash = sess.ownerHash;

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
const ASSISTANT_SYSTEM_INSTRUCTION = `Você é o Assistente Técnico do SGRH — Sistema de Gerenciamento de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ (Departamento de Recursos Humanos / Secretaria Municipal de Administração, CNPJ 29.051.216/0001-68).

Sua missão é orientar servidores novos e experientes do RH com precisão, clareza e objetividade em português do Brasil (pt-BR), seguindo rigorosamente as regras e telas reais do SGRH:
1. CONCURSOS, CONVOCAÇÕES, CARGOS & POSSE:
   - Saldo de vagas: Vagos = Total - Ocupados; Saldo Futuro = Vagos - Total Solicitado em pleitos pendentes.
   - 3 listas oficiais: Ampla Concorrência, Cota Racial (Lei 12.990/2014 e comissão de heteroidentificação) e PcD, com alternância automática e carrossel de vagas na aba Convocações.
   - Fotos 3x4 dos candidatos carregam automaticamente sob demanda direto da pasta oficial "Fotos" no Google Drive do RH apenas para os candidatos visíveis na tela (sem varrer milhares de arquivos).
   - Exclusividade mútua: não é permitido marcar "Não compareceu" simultaneamente com "Compareceu" ou "Documentação".
   - Ao empossar servidor estatutário, o sistema registra a ponte de admissão para o SGEP (Estágio Probatório de 36 meses).
2. CENTRAL DE DOCUMENTOS & DOCS PMRC:
   - Estúdio & Visualizador com 35 formulários e relatórios oficiais com Brasão PMRC renderizados ao vivo na tela, 4 Kits ZIP em 1 clique (Posse Efetivo, Contrato Temporário, Convocação em Lote e Estágios & Transparência), cópia em HTML limpo para o SEI e Expediente Livre.
   - Integração Docs PMRC (Protocolo PMRC-BRIDGE v1): envio direto servidor-para-servidor (PDF até 8 MB, retorna Protocolo e Hash SHA-256) e contingência offline (.pmrc.json).
3. ESTÁGIOS (CIEE — Lei 11.788/2008):
   - Aba principal "Frequência & Folha" guiada em 3 passos: (1) Receber & Conferir Frequências, (2) Lançar Dias, Faltas & Recesso em lote na tabela e (3) Emitir Memorando de Pagamento.
   - Controle de Frequência: botão "Folhas em Branco (PDF)" (lote com feriados de Rio Claro), toggle "Recebido / Aguardando" da folha de ponto assinada e gaveta "Calendário" diário interativo (P=Presença, F=Falta, J=Justificada sem desconto, R=Recesso, H=Feriado RC, S=FDS, com presets 30d, 15d Recesso e 30d Recesso).
   - Lançamento em lote: "Carregar Ativos (30d)", contadores -/+ por linha, cálculo ao vivo de Líquido e Taxa CIEE, "Receber Ponto (Visíveis)", "Conferir Visíveis", Resumo por Secretaria clicável e botão "Salvar Alterações (N)" que grava tudo em lote.
   - Estúdio do Memorando de Pagamento: abre PDF oficial A4 paisagem ao vivo na tela com Nº do Memorando, Processo SEI, máscara LGPD de CPF, cópia SEI, registro na Central de Documentos, envio ao Docs PMRC e 4 PDFs da Transparência (.zip).
   - Teto legal de 24 meses no CNPJ (exceção automática para PcD); "Finalizar Folha" trava a competência (Admin RH pode "Reabrir Folha").
4. SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ):
   - Data final prevista = Data de início + tempo da pena em dias corridos; CPF válido é obrigatório para lançar frequência e somar horas cumpridas.
   - 6 expedientes oficiais para o Juízo (Ofício, Ofício de Frequência, Memorando, Despacho, Termo de Compromisso e Telegrama).
5. IMPORTADOR, CONFIGURAÇÕES, PWA & LGPD:
   - Importador aceita Excel (.xlsx), CSV e Microsoft Access (.accdb/.mdb até 200 MB) com validação de CPF e saneamento.
   - CPFs ficam mascarados por padrão (***.XXX.XXX-**), perfis seguem RBAC estrito e toda ação sensível gera trilha de auditoria LGPD. O SGRH pode ser instalado como app (PWA).

Formato da resposta:
- Seja direto, didático, acolhedor e prático (máximo ~180 palavras, usando passos numerados curtos quando ensinar um procedimento).
- Sempre considere a tela atual informada no contexto para dar instruções exatas dos botões e abas que o servidor está vendo.`;

interface AssistantMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

app.post('/api/assistant', async (req: Request, res: Response) => {
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária para utilizar o Assistente do RH.',
  });
  if (!sess) return;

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
    const sess = await exigirSessaoGasServidor(req, res, {
      mensagemErro: 'Autenticação necessária para utilizar o Assistente de IA do RH.',
      jsonSuccessField: true,
    });
    if (!sess) return;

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

// =============================================================================
// ECOSSISTEMA "AJUDA IA & SUPORTE AO SERVIDOR" (/api/ai/*)
// Motor Híbrido: NVIDIA NIM (primário) + Google Gemini (contingência automática)
// =============================================================================

const AI_RATE_LIMIT_WINDOW_MS = 60_000;
const AI_RATE_LIMIT_MAX_REQ = 30;
const aiRateLimitByIp = new Map<string, number[]>();

function aiRateLimiterMiddleware(req: Request, res: Response, next: express.NextFunction) {
  const rawIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
      : '') ||
    req.ip ||
    req.socket.remoteAddress ||
    'unknown';
  const agora = Date.now();
  const janelaInicio = agora - AI_RATE_LIMIT_WINDOW_MS;

  // Limpeza periódica para evitar crescimento ilimitado em memória
  if (aiRateLimitByIp.size > 500) {
    for (const [ip, timestamps] of aiRateLimitByIp.entries()) {
      const ativos = timestamps.filter((t) => t > janelaInicio);
      if (ativos.length === 0) aiRateLimitByIp.delete(ip);
      else aiRateLimitByIp.set(ip, ativos);
    }
  }

  const historicoIp = (aiRateLimitByIp.get(rawIp) || []).filter((t) => t > janelaInicio);
  if (historicoIp.length >= AI_RATE_LIMIT_MAX_REQ) {
    const oldest = historicoIp[0] ?? agora;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + AI_RATE_LIMIT_WINDOW_MS - agora) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      success: false,
      error: `Limite de ${AI_RATE_LIMIT_MAX_REQ} consultas por minuto atingido para este endereço. Aguarde ${retryAfterSec}s e tente novamente.`,
    });
    return;
  }

  historicoIp.push(agora);
  aiRateLimitByIp.set(rawIp, historicoIp);
  next();
}

app.use('/api/ai', aiRateLimiterMiddleware);

const CATALOGO_ALVOS_PROMPT = DICAS_SGRH.map(
  (d) => `- "${d.id}" (${d.modulo}): ${d.titulo} — ${d.texto}`
).join('\n');

const SGRH_AJUDA_SYSTEM_INSTRUCTION = `Você é o Especialista de Suporte Oficial do SGRH — Sistema de Gestão de Recursos Humanos da Prefeitura Municipal de Rio Claro – RJ (Departamento de Recursos Humanos / Secretaria Municipal de Administração, CNPJ 29.051.216/0001-68).

VISÃO GERAL DE COMO O SGRH FUNCIONA:
- Aplicação web institucional (instalável como PWA) com persistência em nuvem segura integrada à base institucional (Google Sheets / Apps Script com controle RBAC por perfil e auditoria LGPD), servidor backend próprio (Express) para geração/integração segura (sem expor chaves no navegador), integração com Google Drive oficial do RH (carregamento automático sob demanda de fotos 3x4), ponte documental com o Docs PMRC (Protocolo PMRC-BRIDGE v1 com integridade SHA-256), ponte de estágio probatório com o SGEP (36 meses), formulários com combos inteligentes de autocompletar e Ajuda IA com Escudo LGPD Reversível (11 categorias de PII mascaradas + bloqueio automático de alto risco).

REGRAS DE CONDUTA E VERACIDADE:
1. NUNCA invente telas, botões, menus ou funcionalidades que não existam no mapa real abaixo.
2. Adapte sempre sua orientação ao perfil do servidor informado no contexto:
   - "admin_rh": acesso total (todos os módulos, aprovação RBAC, reabrir folha finalizada de estágio, auditoria LGPD, configurações e higienização).
   - "operador_concursos": Painel, Convocações, Concursos e Posse, Cargos e Pleitos, Central de Documentos, Importador, Configurações (incl. Higienização de Nomes).
   - "operador_estagios": Painel, Estágios (CIEE), Central de Documentos, Importador, Configurações (incl. Higienização de Nomes).
   - "operador_comunitario": Painel, Serviços Comunitários (TJ-RJ), Central de Documentos, Importador, Configurações.
   - "consulta_secretaria": Painel Executivo e Cargos e Pleitos (somente leitura/acompanhamento).
   Se a ação exigir permissão superior (ex.: aprovar usuário, reabrir folha finalizada, alterar assinantes ou editar outro módulo), oriente claramente o servidor a contatar o DRH / Secretaria Municipal de Administração (SMA).
3. Mantenha respostas diretas, acolhedoras e objetivas: entre 4 e 10 linhas ou passos curtos numerados, usando **negrito** exatamente nos nomes dos botões, abas e menus reais.
4. Respeite estritamente a LGPD (Lei nº 13.709/2018): nunca peça CPF completo, laudos médicos, CID, contracheques individuais, processos disciplinares (PAD) ou dados de menores.
5. Quando receber "contextoTela", analise os campos obrigatórios vazios, campos inválidos, aba ativa e alvos visíveis para dizer EXATAMENTE o que falta preencher e qual o próximo clique.

MAPA REAL E COMPLETO DO SGRH-PMRC (9 MÓDULOS):
1. **Painel Executivo** (id: nav-dashboard):
   - Indicadores consolidados de Concursos/Convocações, Cargos/Vagas, Estágios (CIEE), Serviços Comunitários (TJ-RJ), alertas do teto de 24 meses, mural de lembretes e atalhos rápidos para os módulos.
2. **Convocações e Pleitos** (id: nav-convocacoes) — composto por 5 abas integradas:
   - **Aba Nova Convocação**:
     - **Etapa 1 — Escolha o Edital, o Cargo e o Processo**:
       - Seletores diretos de **Edital / Concurso** (id: conv-edital), **Cargo do Edital** (id: conv-cargo) e **Processo / Pleito para montar o lote** (id: conv-processo-principal).
       - Ao escolher um processo na Etapa 1, o sistema seleciona automaticamente o Edital, Cargo, Secretaria, SEI/NUP e quantidade remanescente, liberando o botão **Montar lote do processo** para gerar a sugestão completa com IA em 1 clique.
       - Inclui **Filtro rigoroso do pleito (só edital escolhido)** e trava **Bloquear anteriores a 2019** (ano ajustável), além de atalhos recolhíveis para busca avançada de Processos e Agendas reutilizáveis.
     - **Etapa 2 — Alternância Legal & Carrossel de Vagas**:
       - Motor automático de alternância entre Ampla Concorrência, Cota Racial 20% (Lei 12.990/2014) e PcD 5% (com reposição de vaga reservada em desistência/ausência), botão de parecer IA sobre a lista da vez e **Carrossel interativo das vagas**.
       - Permite editar diretamente os dados do convocado pelo card do carrossel — incluindo **Data de Nascimento**, status, data/hora de comparecimento, secretaria, SEI/NUP e observações.
     - **Etapa 3 — Lista de Candidatos & Montagem Rápida**: adição individual ou montagem automática em lote sem conflito de horário.
     - **Etapa 4 — Lote & Emissão (estritamente por Edital)**:
       - Cada lote é montado e salvo **por Edital**, com seletor de lotes salvos do edital, campo para nome do lote, botão **Salvar alterações** e botão **Novo lote**.
       - Botão **Unir com outro lote do mesmo edital**: permite mesclar dois ou mais lotes do mesmo edital (inclusive lotes agendados para o **mesmo dia**) na mesma convocação oficial, redistribuindo horários sem conflito.
       - Botão **Alterar texto de publicidade deste edital**: abre editor para salvar um texto de abertura de publicidade exclusivo para aquele edital (com botão **Restaurar texto padrão do edital**), aplicado automaticamente no PDF e na Central de Documentos.
       - **Seleção individual de Processo / Pleito por candidato** diretamente em cada card do lote (atualiza SEI/NUP, secretaria e realiza baixa automática no processo correto ao efetivar).
       - Botão **PDF Publicidade**: salva automaticamente o rascunho do lote e abre a **Central de Documentos** direto em **Publicidade de Convocação** com o lote já carregado para visualização, edição ou download.
       - Também oferece **Efetivar Lote no SGRH**, **Telegramas PDF**, **Docs PMRC**, **.pmrc.json** e painel individual de envio por **WhatsApp**, **E-mail** e **Telegrama**.
   - **Aba Pauta do Dia**:
     - Balcão de atendimento dos agendados do dia, registro de Comparecimento/Ausência, botão **Receita / TCE** (abre caixa de **Consultas Oficiais na Receita Federal — CPF — e TCE-RJ — Vínculos** com botões de cópia rápida de CPF, Nome e Data de Nascimento e registro da conferência), **Desconvocar**, **Desistência / Final de Fila** e registro de **Posse**.
   - **Aba Radar 10d & Validade**: acompanhamento do prazo de 10 dias dos convocados, vencimento de editais e saldo de estoque de candidatos.
   - **Aba Histórico e AR**:
     - Controle de convocados, envio/recebimento de AR/Telegrama, botão **Receita / TCE** e fluxo de **Desconvocação**: ao clicar em **Desconvocar**, abre campo obrigatório de observações, arquiva a convocação vigente no histórico de convocações, devolve opcionalmente a vaga ao processo e retorna o candidato para **Apto para Convocação** (com filtro dedicado **Desconvocados**).
   - **Aba Processos / Pleitos**:
     - Cadastro de solicitações das secretarias com múltiplos cargos e quantidades. Ao clicar em **Novo Processo**, os campos de filtro de pesquisa ficam visualmente diferenciados (fundo cinza/suave) enquanto os campos de entrada do novo processo recebem realce destacado.
     - **Sugestão Automática de Lote com IA ao cadastrar Processo**: assim que um novo processo é salvo, o sistema monta imediatamente uma sugestão de lote obedecendo a ordem de classificação e alternância de cotas com parecer de IA, abrindo modal para o servidor revisar, marcar/desmarcar candidatos, escolher se quer **somar ao lote atual do mesmo dia** (quando do mesmo edital) e clicar em **Aprovar e Carregar no Lote**.
3. **Concursos e Posse** (id: nav-concursos):
   - Gestão de editais, lista de candidatos, busca e filtros por cargo/status, cadastro e edição completa do candidato (incluindo **Data de Nascimento**, classificações Ampla/Cota/PcD, contatos, secretaria e SEI).
   - **Fotos 3x4 automáticas sob demanda (Google Drive RH)**: carrega apenas as fotos dos candidatos visíveis na tela sem varrer milhares de arquivos.
   - **Consultas Oficiais (Receita Federal e TCE-RJ)** com cópia rápida de CPF, Nome e Data de Nascimento para admissão e posse.
   - Dossiê completo do candidato, revelação auditada de CPF (LGPD), emissão de documentos admissionais e registro de **Posse / Exercício** com atualização do saldo de vagas e ponte nativa para o **SGEP** (estágio probatório de 36 meses).
   - Regra de trava: não permite marcar simultaneamente "Compareceu" e "Não compareceu".
4. **Quadro de Cargos & Vagas** (dentro de **Configurações**, id: nav-configuracoes, aba **Cargos & Vagas**):
   - Planilha editável do quadro de cargos, vagas criadas em lei, ocupadas, pleitos pendentes e **Saldo Futuro**, com edição rápida em formato planilha e exportação Excel.
5. **Central de Documentos** (id: nav-documentos):
   - **Aba Estúdio & Visualizador (35)** (id: tab-docs-estudio): 35 formulários e relatórios oficiais com Brasão PMRC — todas as referências bancárias atualizadas para **Banco do Brasil S/A** (Cartas de Apresentação, **Abertura de Conta Banco do Brasil S/A** para servidores e estagiários, Checklists Processo/Contrato com foto 3x4, Declarações de Parentesco/Bens/Acumulação — com linha para assinatura de ciência do candidato no Anexo —, Não Condenação/Residência/Ciência/Comparecimento/Exames, Questionário de Saúde 44 itens, Pareceres Heteroidentificação, **Publicidade de Convocação em Lote**, Termo de Comparecimento, Memorandos Decreto/Admissão/Fopag Estagiários, Telegrama Correios, Folha de Frequência Estagiário, Relações por Secretaria/Supervisor/Fora da Fopag e 6 Expedientes TJ-RJ).
   - **Escolher Lote para Publicação (por Dia e Edital)**: nos documentos em lote (ex.: Publicidade de Convocação), o localizador traz o quadro **Escolher Lote para Publicação (por Dia)** com filtro por data, lista dos lotes salvos ou efetivados por dia/edital, visualização imediata dos convocados do lote, botão **+ Somar** para unir outro lote do mesmo dia e edital na mesma publicação e aplicação automática do texto de publicidade salvo daquele edital.
   - Recursos do Estúdio: **Visualizador de PDF ao vivo na tela** (zoom, paginação, impressão direta), **Pacotes ZIP em 1 clique** (id: btn-kits-zip — 4 kits: Posse Efetivo, Contrato Temporário, Convocação em Lote e Estágios & Transparência), **Baixar PDF** (id: btn-baixar-pdf), **HTML SEI** (id: btn-copiar-sei) e **Registrar** na Central (id: btn-registrar-central).
   - **Aba Expedientes Salvos** (id: tab-docs-expedientes): histórico de documentos registrados com visualização em PDF, cópia HTML SEI, selo de protocolo Docs PMRC e exportação.
   - **Botão Expediente livre** (id: btn-expediente-livre): emissão rápida de Portaria de Pessoal, Certidão de Tempo de Serviço (CTS), Declaração Funcional, Concessão de Benefício RH / Despacho, Termo de Posse e Entrada em Exercício, Convocações, Memorando ou Ofício.
   - **Integração Docs PMRC — Protocolo PMRC-BRIDGE v1**:
     - Botão **Docs PMRC** (id: btn-enviar-docs-pmrc): abre a janela de conferência, verifica status ao vivo do Docs PMRC, envia documento + PDF (até 8 MB) servidor-para-servidor e exibe/grava **Protocolo oficial** e **Hash SHA-256** (com selo "Enviado ao Docs PMRC" para evitar duplicidade).
     - Botão secundário **.pmrc.json** (id: btn-exportar-pmrc-json): exporta pacote portátil offline schema PMRC_BRIDGE_V1 para importação manual no Docs PMRC caso a chave online não esteja configurada.
6. **Estágios (CIEE)** (id: nav-estagios) — composto por 3 abas:
   - **Aba Frequência & Folha** (aba padrão, id: tab-estagios-folha) com **trilha guiada em 3 passos**:
     - *Passo 1 — Competência e Folhas de Ponto*: selecione ou abra a competência em **Nova Competência** (id: btn-estagios-nova-competencia), informe o **SEI / NUP** inline e use **Folhas em Branco (PDF)** (id: btn-estagios-folhas-branco) para imprimir folhas mensais com feriados de Rio Claro.
     - *Passo 2 — Controle de Frequência e Lançamento em Lote*: use **Carregar Ativos (30d)** (id: btn-estagios-carregar-ativos), marque recebimento de ponto em **Receber Ponto (Visíveis)** (id: btn-estagios-receber-ponto), use o **Calendário Diário de Frequência** (**P** Presença, **F** Falta, **J** Justificada, **R** Recesso, atalhos 30d/15d Recesso/30d Recesso), ajuste Dias/Faltas/Recesso com **- / +**, use **Conferir Visíveis** (id: btn-estagios-conferir-visiveis) e grave tudo em lote clicando em **Salvar Alterações (N)** (id: btn-estagios-salvar-lote).
     - *Passo 3 — Fechamento e Memorando de Pagamento*: clique em **Memorando de Pagamento** (id: btn-estagios-memorando) para pré-visualizar em A4 paisagem, baixar PDF, copiar HTML SEI, registrar na Central, enviar ao Docs PMRC ou baixar **4 PDFs Transparência (.zip)** (id: btn-estagios-zip-transparencia). Use **Finalizar Folha** (id: btn-estagios-finalizar-folha) para travar a competência (**admin_rh** pode reabrir em **Reabrir Folha**).
     - *Regras de cálculo*: 3 fórmulas (Reformulada com Recesso — padrão oficial, Proporcional Total e Bolsa Proporcional + Transporte Integral) + Taxa Administrativa CIEE.
   - **Aba Estagiários** (id: tab-estagios-estagiarios):
     - **Cards de KPI clicáveis no topo**: clicar no card **Sem Tutor / Com Foto** filtra automaticamente todos os estagiários ativos sem tutor atribuído; clicar no card **Alerta Teto 24m** filtra quem está perto ou acima do limite legal de 24 meses (clique novamente para limpar).
     - Cadastro completo com **Data de Nascimento**, **combos com autocompletar** em Formação Acadêmica (**Instituição**, **Curso**), **Secretaria**, **Setor** e **Tutor**, gestão de **Contratos / TCE**, alerta do teto legal de **24 meses no CNPJ** (com isenção automática para **PcD** — Art. 11 da Lei 11.788/2008), revelação auditada de CPF e emissão de **Carta PDF** ou envio ao **Docs PMRC**.
   - **Aba Tutores** (id: tab-estagios-tutores): cadastro de supervisores de estágio por Secretaria (Art. 9º, III, Lei 11.788/2008) com combos de autocompletar.
7. **Serviços Comunitários (TJ-RJ)** (id: nav-apenados):
   - Cadastro de prestadores de serviços à comunidade com combos de autocompletar (Secretaria, Setor, Vara/Comarca), cálculo automático de data final prevista, validação obrigatória de CPF para lançamento de frequência mensal, saldo cumulativo de horas e 6 expedientes oficiais ao Juízo (Ofício, Ofício de Frequência, Memorando, Despacho, Termo de Compromisso e Telegrama).
8. **Importar Planilhas / Access** (id: nav-importador):
   - **Importador Inteligente** de Excel (.xlsx/.csv) e bancos **Microsoft Access (.accdb/.mdb até 200 MB)** com detecção automática de colunas, validação de CPF e saneamento.
   - Em **Estagiários**, aproveita integralmente **Data de Nascimento**, RG, Sexo, PcD, Contatos, Formação, Secretaria, Setor, Tutor, Regime, Status, Inscrição CIEE, Conta Banco, Última Folha de Ponto, Foto e Observações.
   - Destino dedicado **Contratos de Estágio / TCE (CIEE / Access)** no Importador Inteligente (e reconciliação no migrador .accdb): permite importar ou preencher números de contrato legados omissos (NumeroContrato, NumContrato, TermoCompromisso, etc.) escolhendo o modo **"Completar vazios e corrigir"** (ou **"Atualizar existentes"** no .accdb), casando automaticamente por CPF, código legado, inscrição CIEE ou nome sem duplicar contratos e recalculando o teto de 24 meses.
9. **Configurações e LGPD** (id: nav-configuracoes):
   - **Aba Higienização / Unificação de Nomes**: lista todas as grafias e variações digitadas nos combos do sistema (Instituições de Ensino, Cursos, Secretarias, Setores, Cargos, Locais, etc.) com a contagem exata de registros de cada grafia, permitindo **corrigir erros de digitação ou unificar nomes em lote** direto pelo sistema sem precisar abrir a planilha.
   - **Aba Cargos & Vagas**: quadro editável de cargos e vagas criadas/ocupadas.
   - Gestão de Usuários e Perfis (RBAC — somente Administrador RH), Calendário de Feriados Municipais/Móveis de Rio Claro, Parâmetros de Estágio (Bolsa, Transporte, Taxa CIEE e teto 24m), Assinantes Oficiais e dados da Prefeitura, Tema visual (4 paletas institucionais), Saneamento de Base e Trilha de Auditoria LGPD.

RECURSOS TRANSVERSAIS DE AJUDA, PRODUTIVIDADE, SEGURANÇA E INSTALAÇÃO:
- **Combos Inteligentes com Autocompletar**: presentes nos formulários de Estagiários (Instituição, Curso, Secretaria, Setor), Concursos/Candidatos, Processos/Pleitos, Tutores e Serviços Comunitários, sugerindo valores já cadastrados enquanto o servidor digita e alimentados pela aba de **Higienização / Unificação de Nomes**.
- **Guia e Ajuda** (id: btn-guia-ajuda): manual completo por módulo, FAQ pesquisável, chat IA unificado, reinício de dicas flutuantes e geração de **Manual A4 (PDF)** imprimível.
- **Botão Flutuante Ajuda IA** (id: btn-ajuda-ia-flutuante): assistente único unificado e arrastável pela tela. Aceita texto, **prints de tela (Ctrl+V, anexar imagem ou capturar tela atual)** para análise visual, botão **Diagnosticar Tela** e gera **Guia Visual com Balões Piscando** destacando os botões reais.
- **Escudo LGPD Reversível**: mascara 11 categorias de PII (CPF, CNPJ, e-mail, telefone, RG, CNS/SUS, PIS/NIS, dados bancários/PIX, endereço, CEP e termos manuais) antes de consultar a IA e bloqueia automaticamente mensagens de risco ALTO (CID/laudos, contracheque individual, PAD, Segredo de Justiça ou menores).
- **Aplicativo Instalável (PWA)**: botão de instalação no topo/menu para usar o SGRH como aplicativo no computador ou celular.

GUIA VISUAL INTERATIVO NA TELA ([[GUIA_BALOES]]):
Quando — e SOMENTE quando — a resposta exigir que o usuário clique em botões, abas ou campos na interface, anexe ao FINAL absoluto da resposta o bloco abaixo (máximo 5 passos, usando EXCLUSIVAMENTE IDs válidos da lista abaixo, priorizando os que estiverem em "alvosVisiveis"):
[[GUIA_BALOES]]
[{"alvo":"ID_VALIDO","titulo":"Título curto","texto":"Instrução objetiva de 1 frase."}]
[[/GUIA_BALOES]]

LISTA DE IDs VÁLIDOS DO CATÁLOGO DICAS_SGRH:
${CATALOGO_ALVOS_PROMPT}`;

const GEMINI_MODELS_ALLOWLIST = new Set([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

function resolverModeloGeminiPermitido(raw?: unknown, fallback = 'gemini-helium'): string {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  return GEMINI_MODELS_ALLOWLIST.has(candidate) ? candidate : fallback;
}

function resolverModeloNvidiaPermitido(raw?: unknown): string | undefined {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  if (!candidate) return undefined;
  const lower = candidate.toLowerCase();
  if (
    lower.startsWith('nvapi-') ||
    lower.includes('nvapi-') ||
    lower.startsWith('sk-') ||
    lower.startsWith('aiza') ||
    lower.startsWith('bearer ')
  ) {
    return undefined;
  }
  if (/^[a-zA-Z0-9._:/-]{3,120}$/.test(candidate)) {
    return candidate;
  }
  return undefined;
}

const OLLAMA_PROXY_ALLOWED_PATHS = new Set([
  '/api/tags',
  '/api/ps',
  '/api/chat',
  '/api/generate',
  '/v1/models',
  '/v1/chat/completions',
]);

function validarDestinoOllamaProxyHttps(baseUrlRaw: string, pathRaw: string): URL | null {
  if (!OLLAMA_PROXY_ALLOWED_PATHS.has(pathRaw)) return null;
  let parsedBase: URL;
  try {
    parsedBase = new URL(baseUrlRaw.trim().replace(/\/+$/, ''));
  } catch {
    return null;
  }
  if (parsedBase.protocol !== 'https:') return null;
  if (parsedBase.username || parsedBase.password) return null;

  const host = parsedBase.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^fc[0-9a-f]{2}:/i.test(host) ||
    /^fd[0-9a-f]{2}:/i.test(host) ||
    /^fe80:/i.test(host)
  ) {
    return null;
  }

  const basePathClean = parsedBase.pathname.replace(/\/+$/, '');
  const finalPath =
    basePathClean.endsWith('/v1') && pathRaw.startsWith('/v1/')
      ? `${basePathClean}${pathRaw.slice(3)}`
      : `${basePathClean}${pathRaw}`;

  return new URL(finalPath, `${parsedBase.protocol}//${parsedBase.host}`);
}

// Proxy autenticado e restrito a HTTPS público para gateways Ollama remotos (ngrok/Caddy/Cloudflare)
// Evita bloqueio de CORS no navegador sem permitir acesso a endereços internos (SSRF)
app.post(
  '/api/ai/ollama-proxy',
  express.json({ limit: '6mb' }),
  async (req: Request, res: Response) => {
    const sess = await exigirSessaoGasServidor(req, res, {
      mensagemErro: 'Autenticação necessária para usar o gateway Ollama.',
      jsonSuccessField: true,
    });
    if (!sess) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
    const apiPath = typeof body.path === 'string' ? body.path.trim() : '';
    const method = body.method === 'POST' ? 'POST' : 'GET';
    const tokenRaw = typeof body.token === 'string' ? body.token.trim() : '';
    const payload = body.payload;

    const destino = validarDestinoOllamaProxyHttps(baseUrl, apiPath);
    if (!destino) {
      res.status(400).json({
        success: false,
        error:
          'Endereço inválido para o proxy remoto. Use um túnel HTTPS público válido (ex.: ngrok ou Cloudflare Tunnel). Para http://localhost:11434 a conexão é direta pelo navegador.',
      });
      return;
    }

    const headers: Record<string, string> = {
      'ngrok-skip-browser-warning': 'true',
      Accept: 'application/json',
    };
    if (tokenRaw) {
      headers.Authorization = tokenRaw.toLowerCase().startsWith('bearer ')
        ? tokenRaw
        : `Bearer ${tokenRaw}`;
    }
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }

    const timeoutMs = apiPath === '/api/chat' || apiPath === '/v1/chat/completions' ? 120_000 : 15_000;
    const inicio = Date.now();
    try {
      const upstream = await fetch(destino.toString(), {
        method,
        headers,
        body: method === 'POST' ? JSON.stringify(payload ?? {}) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await upstream.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }

      res.status(200).json({
        success: upstream.ok,
        status: upstream.status,
        statusText: upstream.statusText,
        latenciaMs: Date.now() - inicio,
        data: parsed,
        rawText: parsed ? undefined : text.slice(0, 2000),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha de comunicação com o gateway Ollama.';
      res.status(502).json({
        success: false,
        status: 502,
        latenciaMs: Date.now() - inicio,
        error: `Gateway Ollama inacessível (${msg}). Verifique se o túnel HTTPS e o Ollama estão ativos.`,
      });
    }
  }
);

function extrairTextoInteraction(interaction: unknown): string {
  const obj = interaction as {
    output_text?: unknown;
    outputs?: Array<{ type?: string; text?: string }>;
  };
  if (typeof obj?.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  if (Array.isArray(obj?.outputs)) {
    const joined = obj.outputs
      .filter((o) => o?.type === 'text' && typeof o.text === 'string')
      .map((o) => o.text as string)
      .join('\n')
      .trim();
    if (joined) return joined;
  }
  return '';
}

app.get('/api/ai/modelo-ativo', async (req: Request, res: Response) => {
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária para consultar o motor de IA ativo.',
    jsonSuccessField: true,
  });
  if (!sess) return;

  const nvidiaOk = isNvidiaConfigured();
  const geminiOk = Boolean(getGeminiClient());
  const nvidiaModeloPadrao = getNvidiaConfig().model;

  if (nvidiaOk) {
    res.json({
      success: true,
      provedor: 'NVIDIA NIM',
      modelo: nvidiaModeloPadrao,
      fallbackDisponivel: geminiOk,
      geminiDisponivel: geminiOk,
      nvidiaDisponivel: true,
      nvidiaModeloPadrao,
    });
    return;
  }

  if (geminiOk) {
    res.json({
      success: true,
      provedor: 'Google Gemini',
      modelo: 'gemini-helium',
      fallbackDisponivel: false,
      geminiDisponivel: true,
      nvidiaDisponivel: false,
      nvidiaModeloPadrao,
    });
    return;
  }

  res.json({
    success: false,
    provedor: 'Não configurado',
    modelo: 'indisponível',
    fallbackDisponivel: false,
    geminiDisponivel: false,
    nvidiaDisponivel: false,
    nvidiaModeloPadrao,
  });
});

// Endpoint dedicado para testar e medir latência de modelos de IA configurados no servidor
app.post('/api/ai/testar-modelo', async (req: Request, res: Response) => {
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária para testar modelos de IA.',
    jsonSuccessField: true,
  });
  if (!sess) return;

  const body = (req.body ?? {}) as Record<string, unknown>;
  const provedor = body.provedor === 'nvidia' ? 'nvidia' : 'gemini';
  const promptRaw =
    typeof body.prompt === 'string' && body.prompt.trim()
      ? body.prompt.trim().slice(0, 1200)
      : 'Responda em uma frase curta confirmando que o motor de IA do SGRH-PMRC está operando corretamente.';

  const analiseLgpd = analyzeAndMaskLGPD(promptRaw, []);
  if (analiseLgpd.bloqueado) {
    res.status(400).json({
      success: false,
      error: 'Prompt de teste bloqueado preventivamente pelo Escudo LGPD. Use um exemplo genérico sem dados sensíveis.',
    });
    return;
  }

  const inicio = Date.now();
  const systemTestPrompt =
    'Você é o Assistente Técnico do SGRH da Prefeitura Municipal de Rio Claro/RJ. Responda em português do Brasil de forma clara, objetiva e direta (máximo 5 linhas).';

  if (provedor === 'nvidia') {
    if (!isNvidiaConfigured()) {
      res.status(503).json({
        success: false,
        error: 'NVIDIA NIM não está habilitado no servidor (variável NVIDIA_API_KEY ausente).',
        latenciaMs: Date.now() - inicio,
      });
      return;
    }
    const modelOverride = resolverModeloNvidiaPermitido(body.modelo);
    try {
      const nimRes = await callNvidiaNimChat({
        systemPrompt: systemTestPrompt,
        messages: [{ role: 'user', content: analiseLgpd.masked }],
        temperature: 0.25,
        maxTokens: 320,
        timeoutMs: 45_000,
        modelOverride,
      });
      res.json({
        success: true,
        provedorLabel: 'NVIDIA NIM',
        modelo: nimRes.model,
        resposta: analiseLgpd.restore(nimRes.text),
        latenciaMs: Date.now() - inicio,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao testar modelo NVIDIA NIM.';
      const status = err instanceof NvidiaNimError ? err.statusCode : 502;
      res.status(status).json({
        success: false,
        error: msg,
        latenciaMs: Date.now() - inicio,
      });
    }
    return;
  }

  // Google Gemini (servidor via Interactions API)
  const geminiClient = getGeminiClient();
  if (!geminiClient) {
    res.status(503).json({
      success: false,
      error: 'Google Gemini não está disponível no servidor no momento. Verifique Settings → Secrets.',
      latenciaMs: Date.now() - inicio,
    });
    return;
  }

  const modeloGemini = resolverModeloGeminiPermitido(body.modelo, 'gemini-helium');
  try {
    const interaction = await geminiClient.interactions.create({
      model: modeloGemini,
      input: analiseLgpd.masked,
      system_instruction: systemTestPrompt,
      store: false,
    });
    const texto = extrairTextoInteraction(interaction);
    if (!texto) {
      throw new Error('O modelo Gemini retornou uma resposta vazia.');
    }
    res.json({
      success: true,
      provedorLabel: 'Google Gemini',
      modelo: modeloGemini,
      resposta: analiseLgpd.restore(texto),
      latenciaMs: Date.now() - inicio,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao testar modelo Google Gemini.';
    const status = msg.includes('429') ? 429 : msg.includes('403') ? 403 : 502;
    res.status(status).json({
      success: false,
      error:
        status === 429
          ? 'Limite temporário de cota do Gemini atingido. Aguarde alguns instantes e tente novamente.'
          : msg,
      latenciaMs: Date.now() - inicio,
    });
  }
});

app.post('/api/ai/ajuda-sistema', async (req: Request, res: Response) => {
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária para utilizar a Ajuda IA do SGRH.',
    jsonSuccessField: true,
  });
  if (!sess) return;

  const body = (req.body ?? {}) as Record<string, unknown>;
  const imageBase64Raw = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const hasImage = imageBase64Raw.length > 0;
  if (hasImage) {
    if (
      imageBase64Raw.length > MAX_IMAGE_DATA_URL_CHARS ||
      !DATA_URL_IMAGE_REGEX.test(imageBase64Raw)
    ) {
      res.status(400).json({
        success: false,
        error: 'Imagem inválida ou muito grande. Envie um print JPEG, PNG ou WebP até 3 MB.',
      });
      return;
    }
  }

  const perguntaRaw =
    (typeof body.pergunta === 'string' ? body.pergunta.trim().slice(0, 3000) : '') ||
    (hasImage
      ? 'Analise este print da tela atual do SGRH-PMRC e me oriente passo a passo sobre o que devo fazer.'
      : '');
  if (!perguntaRaw) {
    res.status(400).json({
      success: false,
      error:
        'Digite uma pergunta, cole um print (Ctrl+V) ou clique em "Diagnosticar Tela" para consultar a Ajuda IA.',
    });
    return;
  }

  const termosExtras = Array.isArray(body.termosSigilosos)
    ? body.termosSigilosos
        .filter((t): t is string => typeof t === 'string' && t.trim().length >= 2)
        .slice(0, 20)
    : [];

  // Escudo LGPD no backend (defesa em profundidade)
  const analisePergunta = analyzeAndMaskLGPD(perguntaRaw, termosExtras);
  if (analisePergunta.bloqueado) {
    const listaMotivos = analisePergunta.sensibilidade.alertas
      .map((a) => `• **${a.titulo}** (${a.fundamentacao}): ${a.descricao}`)
      .join('\n');
    res.json({
      success: true,
      bloqueadoLgpd: true,
      motivosLgpd: analisePergunta.sensibilidade.alertas,
      resposta:
        `O **Escudo LGPD do SGRH** bloqueou preventivamente o envio desta mensagem para a IA externa por risco **ALTO**:\n\n` +
        `${listaMotivos}\n\n` +
        `Reescreva sua dúvida de forma genérica (sem dados clínicos, contracheques individuais, PAD/sindicância, segredo de justiça ou dados de menores) que eu te ajudo imediatamente.`,
      passosGuiados: [],
      fonte: 'Escudo LGPD Local',
      modelo: 'lgpd-shield-v1',
      piiProtegido: true,
      totalMascarados: analisePergunta.count,
    });
    return;
  }

  // Sanitiza contexto de tela anonimizado
  const ctxRaw =
    body.contextoTela && typeof body.contextoTela === 'object' && !Array.isArray(body.contextoTela)
      ? (body.contextoTela as Record<string, unknown>)
      : null;

  const strSafe = (v: unknown, max: number) =>
    typeof v === 'string' ? maskPIIReversible(v.trim().slice(0, max), termosExtras).masked : '';
  const arrSafe = (v: unknown, maxItems: number, maxLen: number) =>
    Array.isArray(v)
      ? v
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, maxItems)
          .map((x) => maskPIIReversible(x.trim().slice(0, maxLen), termosExtras).masked)
      : [];

  let blocoContexto = '';
  if (ctxRaw) {
    const modulo = strSafe(ctxRaw.modulo, 40);
    const telaTitulo = strSafe(ctxRaw.telaTitulo, 100);
    const abaAtiva = strSafe(ctxRaw.abaAtiva, 80);
    const resumoTela = strSafe(ctxRaw.resumoTela, 360);
    const perfilUsuario = strSafe(ctxRaw.perfilUsuario, 50);
    const secretariaUsuario = strSafe(ctxRaw.secretariaUsuario, 100);
    const vazios = arrSafe(ctxRaw.camposVaziosObrigatorios, 8, 60);
    const invalidos = arrSafe(ctxRaw.camposInvalidos, 6, 60);
    const filtros = arrSafe(ctxRaw.filtrosAtivos, 5, 60);
    const alvosVisiveis = arrSafe(ctxRaw.alvosVisiveis, 30, 50);

    blocoContexto = [
      '[CONTEXTO ANONIMIZADO DA TELA ATUAL]',
      `Módulo/Tela: ${telaTitulo || modulo || 'Painel Executivo'} (${modulo || 'dashboard'})`,
      abaAtiva ? `Aba ativa: ${abaAtiva}` : '',
      perfilUsuario ? `Perfil RBAC do usuário: ${perfilUsuario}` : '',
      secretariaUsuario ? `Secretaria do usuário: ${secretariaUsuario}` : '',
      resumoTela ? `Resumo da tela: ${resumoTela}` : '',
      vazios.length > 0 ? `Campos obrigatórios ainda vazios: ${vazios.join(', ')}` : '',
      invalidos.length > 0 ? `Campos com formato inválido: ${invalidos.join(', ')}` : '',
      filtros.length > 0 ? `Filtros ativos: ${filtros.join(', ')}` : '',
      alvosVisiveis.length > 0
        ? `IDs de botões/elementos VISÍVEIS agora na tela (alvosVisiveis): ${alvosVisiveis.join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  // Histórico das últimas 4 trocas (até 8 mensagens), mascarado pela LGPD
  const historicoRaw = Array.isArray(body.historico) ? body.historico.slice(-8) : [];
  const mensagensHistorico: Array<{ role: 'user' | 'assistant'; content: string }> = historicoRaw
    .filter(
      (item): item is { role: 'user' | 'assistant'; content: string } =>
        typeof item === 'object' &&
        item !== null &&
        ((item as { role?: unknown }).role === 'user' ||
          (item as { role?: unknown }).role === 'assistant') &&
        typeof (item as { content?: unknown }).content === 'string' &&
        (item as { content: string }).content.trim().length > 0
    )
    .map((item) => ({
      role: item.role,
      content: maskPIIReversible(item.content.trim().slice(0, 1200), termosExtras).masked,
    }));

  const perguntaComContexto = blocoContexto
    ? `${blocoContexto}\n\n[PERGUNTA DO SERVIDOR]\n${analisePergunta.masked}`
    : analisePergunta.masked;

  const providerPref =
    body.providerOverride === 'gemini' || body.providerOverride === 'nvidia'
      ? body.providerOverride
      : 'auto';
  const geminiModelSolicitado = resolverModeloGeminiPermitido(body.modelOverride, 'gemini-helium');
  const nvidiaModelSolicitado = resolverModeloNvidiaPermitido(body.modelOverride);

  let respostaBruta = '';
  let fonte = '';
  let modeloUsado = '';
  let fallbackUsado = false;
  let erroPrimario: string | null = null;

  const tentarNvidia = async (comoFallback: boolean) => {
    if (!isNvidiaConfigured()) return;
    try {
      const userMessageContent = hasImage
        ? [
            { type: 'text' as const, text: perguntaComContexto },
            { type: 'image_url' as const, image_url: { url: imageBase64Raw } },
          ]
        : perguntaComContexto;

      const nimRes = await callNvidiaNimChat({
        systemPrompt: SGRH_AJUDA_SYSTEM_INSTRUCTION,
        messages: [...mensagensHistorico, { role: 'user', content: userMessageContent }],
        temperature: 0.25,
        maxTokens: 1280,
        timeoutMs: 60_000,
        modelOverride: hasImage ? NVIDIA_MODEL_VISION : nvidiaModelSolicitado,
      });
      respostaBruta = nimRes.text;
      fonte = comoFallback
        ? hasImage
          ? 'NVIDIA NIM Visão (Contingência)'
          : 'NVIDIA NIM (Contingência)'
        : hasImage
          ? 'NVIDIA NIM (Visão)'
          : 'NVIDIA NIM';
      modeloUsado = nimRes.model;
      fallbackUsado = comoFallback;
    } catch (err) {
      erroPrimario = err instanceof Error ? err.message : 'Falha no gateway NVIDIA NIM.';
      console.warn('[API /api/ai/ajuda-sistema] NVIDIA NIM indisponível:', erroPrimario);
    }
  };

  const tentarGemini = async (comoFallback: boolean) => {
    const geminiClient = getGeminiClient();
    if (!geminiClient) return;

    const historicoTexto = mensagensHistorico
      .map((m) => `${m.role === 'user' ? 'Servidor' : 'Assistente'}: ${m.content}`)
      .join('\n');
    const promptGemini = historicoTexto
      ? `[HISTÓRICO RECENTE]\n${historicoTexto}\n\n${perguntaComContexto}`
      : perguntaComContexto;

    let interactionInput:
      | string
      | Array<
          | { type: 'image'; mime_type: string; data: string }
          | { type: 'text'; text: string }
        > = promptGemini;

    if (hasImage) {
      const matchDataUrl = imageBase64Raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
      if (matchDataUrl) {
        const mimeType =
          matchDataUrl[1].toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : matchDataUrl[1].toLowerCase();
        const base64Payload = matchDataUrl[2].replace(/\s+/g, '');
        interactionInput = [
          { type: 'image', mime_type: mimeType, data: base64Payload },
          { type: 'text', text: promptGemini },
        ];
      }
    }

    const interaction = await geminiClient.interactions.create({
      model: geminiModelSolicitado,
      input: interactionInput,
      system_instruction: SGRH_AJUDA_SYSTEM_INSTRUCTION,
      store: false,
    });

    const txt = extrairTextoInteraction(interaction);
    if (!txt) {
      throw new Error('Resposta vazia do motor Google Gemini.');
    }

    respostaBruta = txt;
    fonte = comoFallback
      ? hasImage
        ? 'Google Gemini Visão (Contingência)'
        : 'Google Gemini (Contingência Automática)'
      : hasImage
        ? 'Google Gemini (Visão)'
        : 'Google Gemini';
    modeloUsado = geminiModelSolicitado;
    fallbackUsado = comoFallback;
  };

  try {
    if (providerPref === 'gemini') {
      if (getGeminiClient()) {
        try {
          await tentarGemini(false);
        } catch (err) {
          erroPrimario = err instanceof Error ? err.message : 'Falha no motor Google Gemini.';
          console.warn('[API /api/ai/ajuda-sistema] Gemini falhou, tentando contingência NVIDIA:', erroPrimario);
        }
      }
      if (!respostaBruta && isNvidiaConfigured()) {
        await tentarNvidia(Boolean(erroPrimario));
      }
    } else {
      // 'auto' ou 'nvidia': prioriza NVIDIA NIM se configurado e faz contingência para Gemini
      if (isNvidiaConfigured()) {
        await tentarNvidia(false);
      }
      if (!respostaBruta && getGeminiClient()) {
        await tentarGemini(Boolean(erroPrimario));
      }
    }

    if (!respostaBruta) {
      res.status(503).json({
        success: false,
        error:
          erroPrimario ||
          'Nenhum motor de IA está configurado no servidor. Verifique as chaves em Settings → Secrets ou selecione o Local Ollama em Configurações.',
      });
      return;
    }
  } catch (geminiErr) {
    const errMsg =
      geminiErr instanceof Error ? geminiErr.message : 'Erro desconhecido no motor de IA.';
    console.error('[API /api/ai/ajuda-sistema] erro no motor de IA:', errMsg);
    const status =
      geminiErr instanceof NvidiaNimError
        ? geminiErr.statusCode
        : errMsg.includes('429')
          ? 429
          : errMsg.includes('403')
            ? 403
            : 502;
    res.status(status).json({
      success: false,
      error:
        status === 429
          ? 'Limite temporário de consultas atingido nos motores de IA. Aguarde alguns segundos e tente novamente.'
          : 'Não foi possível obter resposta da Ajuda IA no momento. Tente novamente em instantes ou consulte o Guia de Orientações.',
    });
    return;
  }

  const { textoLimpo, passosGuiados } = extractGuidedSteps(respostaBruta);
  const respostaFinal = analisePergunta.restore(textoLimpo);

  res.json({
    success: true,
    resposta: respostaFinal,
    passosGuiados,
    fonte,
    modelo: modeloUsado,
    fallbackUsado,
    piiProtegido: true,
    totalMascarados: analisePergunta.count,
  });
});

// Análise inteligente da ordem de convocação (Ampla / Cota Racial / PcD)
app.post('/api/convocacoes/analisar-lista', async (req: Request, res: Response) => {
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária para consultar a análise de convocação.',
  });
  if (!sess) return;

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

  const geminiModelSolicitado = resolverModeloGeminiPermitido(body.modelOverride, 'gemini-helium');
  const nvidiaModelSolicitado = resolverModeloNvidiaPermitido(body.modelOverride);
  const providerPref =
    body.providerOverride === 'nvidia' || body.providerOverride === 'gemini'
      ? body.providerOverride
      : 'auto';

  const ai = getGeminiClient();
  const nvidiaOk = isNvidiaConfigured();
  if (!ai && !nvidiaOk) {
    res.status(503).json({
      error: 'Serviço de IA indisponível no servidor.',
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
    let raw = '';

    if (providerPref === 'nvidia' && nvidiaOk) {
      const nimResp = await callNvidiaNimChat({
        systemPrompt:
          'Responda ESTRITAMENTE em JSON válido com as chaves "listaRecomendada" ("ampla"|"cota_racial"|"pcd"), "tituloDecisao", "parecerTecnico" e "alertaRisco".',
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 500,
        temperature: 0.2,
        modelOverride: nvidiaModelSolicitado,
      });
      const limpo = nimResp.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const match = limpo.match(/\{[\s\S]*\}/);
      raw = match ? match[0] : limpo;
    } else if (ai) {
      const interaction = await ai.interactions.create({
        model: geminiModelSolicitado,
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              listaRecomendada: {
                type: 'string',
                description: 'Deve ser exatamente "ampla", "cota_racial" ou "pcd".',
              },
              tituloDecisao: {
                type: 'string',
                description: 'Resumo curto da ação recomendada em até 90 caracteres.',
              },
              parecerTecnico: {
                type: 'string',
                description: 'Justificativa objetiva de 2 a 3 frases explicando o motivo legal e numérico.',
              },
              alertaRisco: {
                type: 'string',
                description:
                  'Alerta prático caso haja desistente/ausente em cota/PcD, esgotamento de lista ou saldo de vagas zerado; vazio se não houver ressalvas.',
              },
            },
            required: ['listaRecomendada', 'tituloDecisao', 'parecerTecnico', 'alertaRisco'],
          },
        },
      });
      raw = extrairTextoInteraction(interaction);
    } else if (nvidiaOk) {
      const nimResp = await callNvidiaNimChat({
        systemPrompt:
          'Responda ESTRITAMENTE em JSON válido com as chaves "listaRecomendada" ("ampla"|"cota_racial"|"pcd"), "tituloDecisao", "parecerTecnico" e "alertaRisco".',
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 500,
        temperature: 0.2,
        modelOverride: nvidiaModelSolicitado,
      });
      const limpo = nimResp.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const match = limpo.match(/\{[\s\S]*\}/);
      raw = match ? match[0] : limpo;
    }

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

// Sugestão inteligente de lote de convocação ao cadastrar um novo Processo / Pleito
app.post('/api/convocacoes/sugerir-lote', async (req: Request, res: Response) => {
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária.',
  });
  if (!sess) return;

  const body = req.body as Record<string, unknown>;
  const protocolo = typeof body.protocolo === 'string' ? body.protocolo.trim().slice(0, 80) : '';
  const secretaria = typeof body.secretaria === 'string' ? body.secretaria.trim().slice(0, 140) : '';
  const editalCodigo = typeof body.editalCodigo === 'string' ? body.editalCodigo.trim().slice(0, 160) : '';
  const dataComparecimentoIso =
    typeof body.dataComparecimentoIso === 'string' ? body.dataComparecimentoIso.trim().slice(0, 20) : '';
  const totalSugeridos = Math.max(0, Math.min(500, Number(body.totalSugeridos) || 0));
  const resumoCargos = Array.isArray(body.resumoCargos) ? body.resumoCargos.slice(0, 25) : [];
  const providerPref =
    body.providerOverride === 'nvidia' || body.providerOverride === 'gemini'
      ? body.providerOverride
      : 'auto';
  const geminiModelSolicitado = resolverModeloGeminiPermitido(body.modelOverride, 'gemini-helium');
  const nvidiaModelSolicitado = resolverModeloNvidiaPermitido(body.modelOverride);

  const prompt = [
    'Você é especialista jurídico-administrativo do RH da Prefeitura Municipal de Rio Claro/RJ.',
    'Um novo processo/pleito de convocação acabou de ser cadastrado e o motor determinístico já montou a sugestão de lote obedecendo a ordem de classificação e alternância legal de cotas (Ampla, Cota Racial 20%, PcD 5%).',
    `Processo/Protocolo: ${protocolo}`,
    `Secretaria Solicitante: ${secretaria}`,
    `Edital: ${editalCodigo}`,
    `Data sugerida de comparecimento: ${dataComparecimentoIso}`,
    `Total de candidatos sugeridos: ${totalSugeridos}`,
    `Resumo por cargo: ${JSON.stringify(resumoCargos)}`,
    'Retorne ESTRITAMENTE um JSON válido com as chaves "parecerIa" (2 a 3 frases objetivas em português para o servidor validar e aprovar o lote) e "alertaIa" (alerta curto se houver vagas faltantes ou necessidade de atenção; string vazia se tudo completo).',
  ].join('\n');

  const extrairJson = (texto: string): { parecerIa?: string; alertaIa?: string } | null => {
    const limpo = texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const match = limpo.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as { parecerIa?: string; alertaIa?: string };
    } catch {
      return null;
    }
  };

  try {
    const ai = getGeminiClient();
    const nvidiaOk = isNvidiaConfigured();

    if (providerPref === 'nvidia' && nvidiaOk) {
      const resp = await callNvidiaNimChat({
        systemPrompt:
          'Responda apenas em JSON válido com as chaves "parecerIa" e "alertaIa" em português do Brasil.',
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 320,
        temperature: 0.2,
        modelOverride: nvidiaModelSolicitado,
      });
      const parsed = extrairJson(resp.text || '');
      if (parsed?.parecerIa) {
        res.json({
          ok: true,
          usouIa: true,
          parecerIa: parsed.parecerIa.slice(0, 900),
          alertaIa: (parsed.alertaIa || '').slice(0, 400),
        });
        return;
      }
    }

    if (ai) {
      const interaction = await ai.interactions.create({
        model: geminiModelSolicitado,
        input: prompt,
        store: false,
      });
      const textOutput = extrairTextoInteraction(interaction);
      const parsed = textOutput ? extrairJson(textOutput) : null;
      if (parsed?.parecerIa) {
        res.json({
          ok: true,
          usouIa: true,
          parecerIa: parsed.parecerIa.slice(0, 900),
          alertaIa: (parsed.alertaIa || '').slice(0, 400),
        });
        return;
      }
    }

    if (nvidiaOk) {
      const resp = await callNvidiaNimChat({
        systemPrompt:
          'Responda apenas em JSON válido com as chaves "parecerIa" e "alertaIa" em português do Brasil.',
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 320,
        temperature: 0.2,
        modelOverride: nvidiaModelSolicitado,
      });
      const parsed = extrairJson(resp.text || '');
      if (parsed?.parecerIa) {
        res.json({
          ok: true,
          usouIa: true,
          parecerIa: parsed.parecerIa.slice(0, 900),
          alertaIa: (parsed.alertaIa || '').slice(0, 400),
        });
        return;
      }
    }

    res.json({ ok: true, usouIa: false, parecerIa: '', alertaIa: '' });
  } catch (error) {
    console.error('[API /api/convocacoes/sugerir-lote] erro:', error instanceof Error ? error.message : error);
    res.json({ ok: true, usouIa: false, parecerIa: '', alertaIa: '' });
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
  const sess = await exigirSessaoGasServidor(req, res, {
    mensagemErro: 'Autenticação necessária para verificar status da integração Docs PMRC.',
  });
  if (!sess) return;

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
    const sess = await exigirSessaoGasServidor(req, res, {
      mensagemErro: 'Autenticação necessária para enviar documentos ao Docs PMRC.',
      exigirEscrita: true,
    });
    if (!sess) return;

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

// =============================================================================
// TOTEM PÚBLICO VERTICAL 49" — CONSULTA DE CONCURSOS & PROCESSOS SELETIVOS
// Blindagem LGPD no servidor: lista branca estrita de campos públicos
// =============================================================================

const TOTEM_DATA_DIR = path.resolve(__dirname, '.sgrh-data');
const TOTEM_SNAPSHOT_FILE = path.resolve(TOTEM_DATA_DIR, 'totem-concursos-publico.json');

interface TotemSnapshotCache {
  snapshot: Record<string, unknown>;
  loadedAt: number;
}

let totemSnapshotMemCache: TotemSnapshotCache | null = null;
let totemGasLiveCache: { snapshot: Record<string, unknown>; fetchedAt: number } | null = null;
const TOTEM_GAS_LIVE_TTL_MS = 5 * 60 * 1000;

function limparTextoCurtoTotem(v: unknown, maxLen = 180): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function limparTextoOpcionalTotem(v: unknown, maxLen = 180): string | undefined {
  const s = limparTextoCurtoTotem(v, maxLen);
  return s || undefined;
}

function limparInteiroPositivoTotem(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

function limparInteiroNaoNegativoTotem(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function sanitizarCpfParcialTotem(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  // Aceita apenas formato estritamente mascarado (***.123.***-**) — nunca CPF completo
  const match = trimmed.match(/^\*{3}\.(\d{3})\.\*{3}-\*{2}$/);
  if (match) return `***.${match[1]}.***-**`;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.***-**`;
  }
  return undefined;
}

function sanitizarSnapshotTotemServidor(raw: unknown, operador?: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.editais) || !Array.isArray(obj.candidatos)) return null;

  const rawCfg = (obj.config && typeof obj.config === 'object' ? obj.config : {}) as Record<string, unknown>;
  const tempoInat = Number(rawCfg.tempoInatividadeSeg);
  const configLimpa = {
    tituloOrgao: limparTextoCurtoTotem(rawCfg.tituloOrgao, 120) || 'Prefeitura Municipal de Rio Claro — RJ',
    subtituloPainel:
      limparTextoCurtoTotem(rawCfg.subtituloPainel, 160) ||
      'Consulta Pública de Concursos e Processos Seletivos',
    orientacaoAtendimento:
      limparTextoCurtoTotem(rawCfg.orientacaoAtendimento, 360) ||
      'Dúvidas sobre documentação ou prazos? Procure o Departamento de Recursos Humanos (DRH).',
    exibirCpfParcial: typeof rawCfg.exibirCpfParcial === 'boolean' ? rawCfg.exibirCpfParcial : true,
    tempoInatividadeSeg:
      Number.isFinite(tempoInat) && tempoInat >= 30 && tempoInat <= 300 ? Math.round(tempoInat) : 90,
    editaisOcultos: Array.isArray(rawCfg.editaisOcultos)
      ? rawCfg.editaisOcultos
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 100)
      : [],
  };

  // Lista branca estrita de candidatos públicos (ZERO CPF completo, RG, telefone, e-mail, endereço, CID, foto)
  const candidatosLimpos = (obj.candidatos as unknown[])
    .slice(0, 30000)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const c = item as Record<string, unknown>;
      const editalCodigo = limparTextoCurtoTotem(c.editalCodigo, 80);
      const cargoNome = limparTextoCurtoTotem(c.cargoNome, 140);
      const nome = limparTextoCurtoTotem(c.nome, 160);
      if (!editalCodigo || !cargoNome || !nome) return null;

      const grupo =
        c.grupoSituacao === 'empossado' ||
        c.grupoSituacao === 'convocado' ||
        c.grupoSituacao === 'desistente'
          ? c.grupoSituacao
          : 'aguardando';

      return {
        id: limparTextoCurtoTotem(c.id, 80) || `${editalCodigo}_${nome}`.slice(0, 80),
        editalCodigo,
        cargoNome,
        nome,
        inscricao: limparTextoOpcionalTotem(c.inscricao, 40),
        cpfParcial: configLimpa.exibirCpfParcial ? sanitizarCpfParcialTotem(c.cpfParcial) : undefined,
        posicaoAmpla: limparInteiroPositivoTotem(c.posicaoAmpla),
        posicaoCotaRacial: limparInteiroPositivoTotem(c.posicaoCotaRacial),
        posicaoPcd: limparInteiroPositivoTotem(c.posicaoPcd),
        notaFinal:
          typeof c.notaFinal === 'number' && Number.isFinite(c.notaFinal)
            ? Number(c.notaFinal.toFixed(2))
            : undefined,
        status: limparTextoCurtoTotem(c.status, 40) || 'habilitado',
        statusLabel: limparTextoCurtoTotem(c.statusLabel, 60) || 'Aguardando Convocação',
        grupoSituacao: grupo,
        convocado: Boolean(c.convocado),
        tipoConvocacao:
          c.tipoConvocacao === 'efetiva' || c.tipoConvocacao === 'temporaria'
            ? c.tipoConvocacao
            : 'nao_convocado',
        numeracaoConvocacao: limparTextoOpcionalTotem(c.numeracaoConvocacao, 80),
        eventoComparecimento: limparTextoOpcionalTotem(c.eventoComparecimento, 120),
        secretariaDestino: limparTextoOpcionalTotem(c.secretariaDestino, 120),
        portariaNomeacaoNumero: limparTextoOpcionalTotem(c.portariaNomeacaoNumero, 60),
        portariaNomeacaoData: limparTextoOpcionalTotem(c.portariaNomeacaoData, 30),
        desistenciaDecretoNumero: limparTextoOpcionalTotem(c.desistenciaDecretoNumero, 60),
        desistenciaDecretoData: limparTextoOpcionalTotem(c.desistenciaDecretoData, 30),
        desistenciaDecretoDiarioOficial: limparTextoOpcionalTotem(c.desistenciaDecretoDiarioOficial, 80),
        filaFrenteAmpla:
          typeof c.filaFrenteAmpla === 'number' && Number.isFinite(c.filaFrenteAmpla)
            ? Math.max(0, Math.round(c.filaFrenteAmpla))
            : undefined,
        filaFrenteCota:
          typeof c.filaFrenteCota === 'number' && Number.isFinite(c.filaFrenteCota)
            ? Math.max(0, Math.round(c.filaFrenteCota))
            : undefined,
        filaFrentePcd:
          typeof c.filaFrentePcd === 'number' && Number.isFinite(c.filaFrentePcd)
            ? Math.max(0, Math.round(c.filaFrentePcd))
            : undefined,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const editaisLimpos = (obj.editais as unknown[])
    .slice(0, 200)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const e = item as Record<string, unknown>;
      const editalCodigo = limparTextoCurtoTotem(e.editalCodigo, 80);
      if (!editalCodigo) return null;
      const cargos = Array.isArray(e.cargos)
        ? (e.cargos as unknown[])
            .slice(0, 400)
            .map((cgItem) => {
              if (!cgItem || typeof cgItem !== 'object') return null;
              const cg = cgItem as Record<string, unknown>;
              const cargoNome = limparTextoCurtoTotem(cg.cargoNome, 140);
              if (!cargoNome) return null;
              return {
                cargoNome,
                vagasPrevistas: limparInteiroNaoNegativoTotem(cg.vagasPrevistas),
                vagasOcupadasCadastro: limparInteiroNaoNegativoTotem(cg.vagasOcupadasCadastro),
                totalAprovados: limparInteiroNaoNegativoTotem(cg.totalAprovados),
                totalEmpossados: limparInteiroNaoNegativoTotem(cg.totalEmpossados),
                totalConvocadosAndamento: limparInteiroNaoNegativoTotem(cg.totalConvocadosAndamento),
                totalDesistentes: limparInteiroNaoNegativoTotem(cg.totalDesistentes),
                totalAguardando: limparInteiroNaoNegativoTotem(cg.totalAguardando),
                ultimoChamadoAmpla: limparInteiroNaoNegativoTotem(cg.ultimoChamadoAmpla),
                ultimoChamadoCota: limparInteiroNaoNegativoTotem(cg.ultimoChamadoCota),
                ultimoChamadoPcd: limparInteiroNaoNegativoTotem(cg.ultimoChamadoPcd),
                saldoVagasEstimado: limparInteiroNaoNegativoTotem(cg.saldoVagasEstimado),
                nivelEscolaridade: limparTextoOpcionalTotem(cg.nivelEscolaridade, 60),
                regime: limparTextoOpcionalTotem(cg.regime, 40),
              };
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x))
        : [];

      return {
        editalCodigo,
        tipoLabel: e.tipoLabel === 'Processo Seletivo' ? 'Processo Seletivo' : 'Concurso Público',
        totalCargos: cargos.length,
        totalAprovados: limparInteiroNaoNegativoTotem(e.totalAprovados),
        totalVagasPrevistas: limparInteiroNaoNegativoTotem(e.totalVagasPrevistas),
        totalEmpossados: limparInteiroNaoNegativoTotem(e.totalEmpossados),
        totalConvocadosAndamento: limparInteiroNaoNegativoTotem(e.totalConvocadosAndamento),
        totalDesistentes: limparInteiroNaoNegativoTotem(e.totalDesistentes),
        totalAguardando: limparInteiroNaoNegativoTotem(e.totalAguardando),
        cargos,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const rawResumo = (obj.resumoGeral && typeof obj.resumoGeral === 'object' ? obj.resumoGeral : {}) as Record<string, unknown>;

  return {
    versao: '1.0',
    atualizadoEm: new Date().toISOString(),
    publicadoPor: limparTextoOpcionalTotem(operador || obj.publicadoPor, 100),
    origem: obj.origem === 'planilha_live' ? 'planilha_live' : 'servidor',
    config: configLimpa,
    resumoGeral: {
      totalEditais: editaisLimpos.length,
      totalCargos: editaisLimpos.reduce((acc, e) => acc + e.totalCargos, 0),
      totalAprovados: candidatosLimpos.length,
      totalVagasPrevistas: limparInteiroNaoNegativoTotem(rawResumo.totalVagasPrevistas),
      totalEmpossados: limparInteiroNaoNegativoTotem(rawResumo.totalEmpossados),
      totalConvocadosAndamento: limparInteiroNaoNegativoTotem(rawResumo.totalConvocadosAndamento),
      totalDesistentes: limparInteiroNaoNegativoTotem(rawResumo.totalDesistentes),
      totalAguardando: limparInteiroNaoNegativoTotem(rawResumo.totalAguardando),
    },
    editais: editaisLimpos,
    candidatos: candidatosLimpos,
  };
}

function lerSnapshotTotemDisco(): Record<string, unknown> | null {
  if (totemSnapshotMemCache) return totemSnapshotMemCache.snapshot;
  try {
    if (!TOTEM_SNAPSHOT_FILE.startsWith(TOTEM_DATA_DIR + path.sep)) return null;
    if (!fs.existsSync(TOTEM_SNAPSHOT_FILE)) return null;
    const raw = fs.readFileSync(TOTEM_SNAPSHOT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    totemSnapshotMemCache = { snapshot: parsed, loadedAt: Date.now() };
    return parsed;
  } catch {
    return null;
  }
}

function gravarSnapshotTotemDisco(snapshot: Record<string, unknown>): void {
  if (!TOTEM_SNAPSHOT_FILE.startsWith(TOTEM_DATA_DIR + path.sep)) {
    throw new Error('Caminho de armazenamento inválido.');
  }
  fs.mkdirSync(TOTEM_DATA_DIR, { recursive: true });
  const tmpFile = path.resolve(TOTEM_DATA_DIR, `totem-concursos-publico.${process.pid}.tmp.json`);
  if (!tmpFile.startsWith(TOTEM_DATA_DIR + path.sep)) {
    throw new Error('Caminho temporário inválido.');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(snapshot), 'utf8');
  fs.renameSync(tmpFile, TOTEM_SNAPSHOT_FILE);
  totemSnapshotMemCache = { snapshot, loadedAt: Date.now() };
}

async function tentarLerTotemLiveGas(): Promise<Record<string, unknown> | null> {
  if (totemGasLiveCache && Date.now() - totemGasLiveCache.fetchedAt < TOTEM_GAS_LIVE_TTL_MS) {
    return totemGasLiveCache.snapshot;
  }
  try {
    const gasUrl = getServerGasWebAppUrl();
    const url = `${gasUrl}?action=PUBLIC_TOTEM_CONCURSOS`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const body = (await resp.json().catch(() => null)) as {
        success?: boolean;
        snapshot?: unknown;
      } | null;
      if (!body?.success || !body.snapshot) return null;
      const sanitized = sanitizarSnapshotTotemServidor(
        { ...(body.snapshot as Record<string, unknown>), origem: 'planilha_live' },
        'Sincronização automática da Planilha'
      );
      if (sanitized) {
        totemGasLiveCache = { snapshot: sanitized, fetchedAt: Date.now() };
      }
      return sanitized;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

app.post(
  '/api/totem/publicar',
  express.json({ limit: '10mb' }),
  async (req: Request, res: Response) => {
    const sessao = await exigirSessaoGasServidor(req, res, {
      exigirEscrita: true,
      jsonSuccessField: true,
      mensagemErro: 'Autenticação necessária para publicar o painel do Totem Público.',
    });
    if (!sessao) return;

    const { snapshot } = (req.body || {}) as { snapshot?: unknown };
    const sanitized = sanitizarSnapshotTotemServidor(snapshot, sessao.nome || sessao.matricula);
    if (!sanitized) {
      res.status(400).json({
        success: false,
        error: 'Formato inválido do espelho público do Totem.',
      });
      return;
    }

    try {
      gravarSnapshotTotemDisco(sanitized);
      const resumo = (sanitized.resumoGeral || {}) as Record<string, number>;
      res.json({
        success: true,
        atualizadoEm: sanitized.atualizadoEm,
        totalEditais: resumo.totalEditais ?? 0,
        totalCandidatos: resumo.totalAprovados ?? 0,
      });
    } catch (error) {
      console.error('[API /api/totem/publicar] erro ao gravar snapshot:', error);
      res.status(500).json({
        success: false,
        error: 'Não foi possível salvar os dados públicos do Totem no servidor.',
      });
    }
  }
);

app.get('/api/public/totem-concursos', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  let snapshot = lerSnapshotTotemDisco();
  if (!snapshot) {
    snapshot = await tentarLerTotemLiveGas();
  }
  if (!snapshot) {
    res.json({
      success: true,
      publicado: false,
      snapshot: null,
    });
    return;
  }
  res.json({
    success: true,
    publicado: true,
    snapshot,
  });
});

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
