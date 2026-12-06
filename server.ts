import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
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
app.use(express.json({ limit: '1mb' }));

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
// MIGRADOR DIRETO DE MICROSOFT ACCESS (.accdb / .mdb) — PROCESSAMENTO EM MEMÓRIA
// =============================================================================

const ACCDB_MAX_BYTES = 50 * 1024 * 1024; // 50 MB
const ACCDB_MAX_ROWS_PER_TABLE = 15000;
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

app.post(
  '/api/import/accdb',
  express.raw({
    type: ['application/octet-stream', 'application/x-msaccess', 'application/vnd.ms-access'],
    limit: '50mb',
  }),
  (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.slice(7).trim().length < 20) {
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

    if (bodyBuf.length > ACCDB_MAX_BYTES) {
      res.status(413).json({
        error: 'O arquivo excede o limite de 50 MB suportado para leitura em memória.',
      });
      return;
    }

    const rawPasswordHeader = req.headers['x-access-password'];
    const password =
      typeof rawPasswordHeader === 'string' && rawPasswordHeader.trim().length > 0
        ? rawPasswordHeader.trim().slice(0, 128)
        : undefined;

    try {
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

      res.json({
        ok: true,
        totalTables: tables.length,
        tables,
      });
    } catch (error) {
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
  }
);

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

// Tratamento JSON para uploads acima do limite ou corpo malformado em /api/*
app.use('/api', (err: { status?: number; type?: string; message?: string }, _req: Request, res: Response, next: express.NextFunction) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    res.status(413).json({
      error: 'O arquivo enviado excede o limite de 50 MB permitido para leitura em memória.',
    });
    return;
  }
  if (err) {
    res.status(err.status || 400).json({
      error: 'Requisição inválida ao servidor de importação.',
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
      server: { middlewareMode: true },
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
