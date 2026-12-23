import { getSessionToken } from './gasApi.ts';
import {
  analyzeAndMaskLGPD,
  maskPIIReversible,
  type AlertaSensivelLgpd,
  type CategoriaPiiLgpd,
} from '../lib/piiMasking.ts';
import {
  DICAS_SGRH,
  extractGuidedSteps,
  type ContextoTelaAnonimizado,
  type PassoGuiadoIA,
} from '../lib/sgrhHelpCatalog.ts';
import {
  carregarConfigIASincronizada,
  descreverMotorAtivo,
  executarChatOllama,
  lerConfigIALocal,
  lerTokenTunelOllamaLocal,
} from './aiModelConfig.ts';

let configIaSincronizadaNaSessao = false;

// =============================================================================
// CLIENTE FRONTEND — AJUDA IA & SUPORTE AO SERVIDOR (SGRH-PMRC)
// Aplica Escudo LGPD Reversível no navegador ANTES de enviar qualquer dado
// Suporta roteamento dinâmico: Google Gemini, NVIDIA NIM e Local Ollama / Proxy
// =============================================================================

export interface ModeloAtivoIA {
  success: boolean;
  provedor: string;
  modelo: string;
  fallbackDisponivel?: boolean;
}

export interface HistoricoAjudaItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface RespostaAjudaSistema {
  resposta: string;
  passosGuiados: PassoGuiadoIA[];
  fonte: string;
  modelo?: string;
  fallbackUsado?: boolean;
  piiProtegido: boolean;
  totalMascarados: number;
  categoriasMascaradas: CategoriaPiiLgpd[];
  bloqueadoLgpd?: boolean;
  motivosLgpd?: AlertaSensivelLgpd[];
}

function montarSystemPromptLocalOllama(): string {
  const alvosResumo = DICAS_SGRH.slice(0, 35)
    .map((d) => `- "${d.id}": ${d.titulo}`)
    .join('\n');

  return [
    'Você é o Especialista de Suporte Oficial do SGRH — Sistema de Gestão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ.',
    'Responda em português do Brasil de forma clara, objetiva e prática (4 a 10 linhas ou passos numerados curtos, usando **negrito** nos botões e abas reais).',
    'Módulos do SGRH: Painel Executivo, Convocações e Pleitos (Nova Convocação, Pauta do Dia, Radar 10d, Histórico/AR, Desistentes/Decretos, Processos/Pleitos), Concursos e Posse, Estágios CIEE (Frequência & Folha, Estagiários com Matrícula Folha/DP e teto 24m/PcD, Tutores), Serviços Comunitários TJ-RJ, Central de Documentos (35 formulários PDF/HTML SEI/Docs PMRC), Importador Planilhas/Access e Configurações (Parâmetros, IA & Ollama, Cargos & Vagas, Higienização, Planilha & code.gs, Calendário, Usuários RBAC, Logs LGPD).',
    'Respeite a LGPD: nunca solicite CPFs completos, laudos médicos ou dados sigilosos.',
    'Quando a resposta exigir cliques na interface, você pode opcionalmente anexar ao final o bloco [[GUIA_BALOES]][{"alvo":"ID","titulo":"Título","texto":"Instrução"}][[/GUIA_BALOES]] usando somente IDs válidos abaixo:',
    alvosResumo,
  ].join('\n');
}

function formatarContextoTelaTexto(ctx?: ContextoTelaAnonimizado | null): string {
  if (!ctx) return '';
  return [
    '[CONTEXTO ANONIMIZADO DA TELA ATUAL]',
    `Módulo/Tela: ${ctx.telaTitulo || ctx.modulo} (${ctx.modulo})`,
    ctx.abaAtiva ? `Aba ativa: ${ctx.abaAtiva}` : '',
    ctx.perfilUsuario ? `Perfil RBAC: ${ctx.perfilUsuario}` : '',
    ctx.secretariaUsuario ? `Secretaria: ${ctx.secretariaUsuario}` : '',
    ctx.resumoTela ? `Resumo da tela: ${ctx.resumoTela}` : '',
    ctx.camposVaziosObrigatorios?.length
      ? `Campos obrigatórios vazios: ${ctx.camposVaziosObrigatorios.join(', ')}`
      : '',
    ctx.camposInvalidos?.length ? `Campos inválidos: ${ctx.camposInvalidos.join(', ')}` : '',
    ctx.filtrosAtivos?.length ? `Filtros ativos: ${ctx.filtrosAtivos.join(', ')}` : '',
    ctx.alvosVisiveis?.length ? `Elementos visíveis: ${ctx.alvosVisiveis.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function buscarModeloAtivoIA(): Promise<ModeloAtivoIA> {
  if (!configIaSincronizadaNaSessao && getSessionToken()) {
    configIaSincronizadaNaSessao = true;
    await carregarConfigIASincronizada().catch(() => undefined);
  }

  const cfg = lerConfigIALocal();
  const desc = descreverMotorAtivo(cfg);

  if (cfg.provedorAtivo === 'ollama_local' || cfg.provedorAtivo === 'openai_compat_local') {
    return {
      success: Boolean(cfg.ollamaModelo),
      provedor: `${desc.provedorLabel}${cfg.ollamaModelo ? ` · ${cfg.ollamaModelo}` : ''}`,
      modelo: cfg.ollamaModelo || 'não selecionado',
      fallbackDisponivel: cfg.fallbackServidorSeOffline,
    };
  }

  if (cfg.provedorAtivo === 'gemini' || cfg.provedorAtivo === 'nvidia') {
    return {
      success: true,
      provedor: `${desc.provedorLabel} · ${cfg.provedorAtivo === 'gemini' ? cfg.modeloGemini : cfg.modeloNvidia}`,
      modelo: cfg.provedorAtivo === 'gemini' ? cfg.modeloGemini : cfg.modeloNvidia,
      fallbackDisponivel: true,
    };
  }

  const token = getSessionToken();
  if (!token) {
    return { success: false, provedor: 'Sessão expirada', modelo: 'indisponível' };
  }
  try {
    const res = await fetch('/api/ai/modelo-ativo', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      return { success: false, provedor: 'Indisponível', modelo: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as ModeloAtivoIA;
    return {
      ...data,
      provedor:
        data.modelo && data.modelo !== 'indisponível'
          ? `${data.provedor} · ${data.modelo}`
          : data.provedor,
    };
  } catch {
    return { success: false, provedor: 'Offline', modelo: 'indisponível' };
  }
}

export async function enviarPerguntaAjudaSistema(params: {
  pergunta: string;
  historico: HistoricoAjudaItem[];
  contextoTela?: ContextoTelaAnonimizado | null;
  termosSigilosos?: string[];
  imageBase64?: string | null;
}): Promise<RespostaAjudaSistema> {
  const cfg = lerConfigIALocal();
  const usaMotorLocal =
    (cfg.provedorAtivo === 'ollama_local' || cfg.provedorAtivo === 'openai_compat_local') &&
    Boolean(cfg.ollamaModelo.trim());

  const token = getSessionToken();
  if (!token && !usaMotorLocal) {
    throw new Error('Sessão expirada. Faça login novamente para usar a Ajuda IA.');
  }

  const termos = (params.termosSigilosos || []).map((t) => t.trim()).filter((t) => t.length >= 2);
  const imagemValida =
    typeof params.imageBase64 === 'string' &&
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(params.imageBase64)
      ? params.imageBase64
      : null;

  const perguntaBase =
    params.pergunta.trim() ||
    (imagemValida
      ? 'Analise este print da tela atual do SGRH-PMRC e me oriente passo a passo sobre o que devo fazer.'
      : '');

  // 1. Escudo LGPD Reversível no FRONTEND (bloqueia risco ALTO antes de sair do navegador!)
  const analise = analyzeAndMaskLGPD(perguntaBase, termos);
  if (analise.bloqueado) {
    const motivosTxt = analise.sensibilidade.alertas
      .map((a) => `• **${a.titulo}** (${a.fundamentacao}): ${a.descricao}`)
      .join('\n');

    return {
      resposta:
        `O **Escudo LGPD** bloqueou o envio desta mensagem ainda no seu computador devido a risco **ALTO**:\n\n` +
        `${motivosTxt}\n\n` +
        `Reescreva sua dúvida sem colar laudos/CID, contracheques individuais, processos disciplinares (PAD), segredo de justiça ou dados de menores.`,
      passosGuiados: [],
      fonte: 'Escudo LGPD Local (Bloqueio Preventivo)',
      modelo: 'lgpd-shield-local',
      piiProtegido: true,
      totalMascarados: analise.count,
      categoriasMascaradas: analise.categories,
      bloqueadoLgpd: true,
      motivosLgpd: analise.sensibilidade.alertas,
    };
  }

  // Mascara também as últimas 4 trocas (8 mensagens) do histórico antes de enviar
  const historicoMascarado = params.historico.slice(-8).map((item) => ({
    role: item.role,
    content: maskPIIReversible(item.content, termos).masked,
  }));

  // 2. Roteamento para Local Ollama / Proxy Local (quando selecionado em Configurações)
  let erroLocalFallback: string | null = null;
  if (usaMotorLocal) {
    const contextoTexto = formatarContextoTelaTexto(params.contextoTela);
    const perguntaComContexto = contextoTexto
      ? `${contextoTexto}\n\n[PERGUNTA DO SERVIDOR]\n${analise.masked}`
      : analise.masked;

    const localRes = await executarChatOllama({
      url: cfg.ollamaUrl,
      apiTipo: cfg.provedorAtivo === 'openai_compat_local' ? 'openai' : cfg.ollamaApiTipo,
      modelo: cfg.ollamaModelo,
      systemPrompt: montarSystemPromptLocalOllama(),
      messages: [...historicoMascarado, { role: 'user', content: perguntaComContexto }],
      imageBase64: imagemValida,
      temperature: cfg.ollamaTemperatura,
      numCtx: cfg.ollamaNumCtx,
      keepAlive: cfg.ollamaKeepAlive,
      usarStream: cfg.ollamaModoStream,
      token: lerTokenTunelOllamaLocal(),
      timeoutMs: 90_000,
    });

    if (localRes.ok && localRes.texto) {
      const { textoLimpo, passosGuiados } = extractGuidedSteps(localRes.texto);
      return {
        resposta: analise.restore(textoLimpo),
        passosGuiados,
        fonte:
          cfg.provedorAtivo === 'openai_compat_local'
            ? `Servidor Local (${cfg.ollamaModelo} · ${localRes.totalMs} ms)`
            : `Local Ollama (${cfg.ollamaModelo} · ${localRes.tokPerSec} tok/s)`,
        modelo: cfg.ollamaModelo,
        fallbackUsado: false,
        piiProtegido: true,
        totalMascarados: analise.count,
        categoriasMascaradas: analise.categories,
      };
    }

    erroLocalFallback = localRes.erro || 'Local Ollama indisponível no momento.';
    if (!cfg.fallbackServidorSeOffline || !token) {
      throw new Error(
        `Local Ollama (${cfg.ollamaModelo}): ${erroLocalFallback} Verifique o servidor local em Configurações → IA & Ollama.`
      );
    }
  }

  // 3. Roteamento para o servidor SGRH (Google Gemini / NVIDIA NIM / Auto)
  const providerOverride =
    cfg.provedorAtivo === 'gemini' || cfg.provedorAtivo === 'nvidia' ? cfg.provedorAtivo : 'auto';
  const modelOverride =
    cfg.provedorAtivo === 'gemini'
      ? cfg.modeloGemini
      : cfg.provedorAtivo === 'nvidia'
        ? cfg.modeloNvidia
        : cfg.modeloGemini;

  const response = await fetch('/api/ai/ajuda-sistema', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      pergunta: analise.masked,
      historico: historicoMascarado,
      contextoTela: params.contextoTela ?? null,
      termosSigilosos: termos,
      imageBase64: imagemValida,
      providerOverride,
      modelOverride,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    error?: string;
    resposta?: string;
    passosGuiados?: PassoGuiadoIA[];
    fonte?: string;
    modelo?: string;
    fallbackUsado?: boolean;
    piiProtegido?: boolean;
    totalMascarados?: number;
    bloqueadoLgpd?: boolean;
    motivosLgpd?: AlertaSensivelLgpd[];
  };

  if (!response.ok || data.success === false) {
    throw new Error(
      data.error || `Falha temporária ao consultar a Ajuda IA (HTTP ${response.status}).`
    );
  }

  // Restaura localmente apenas os tokens seguros mascarados no navegador
  const respostaRestaurada = analise.restore(data.resposta || '');

  const fonteFinal = erroLocalFallback
    ? `${data.fonte || 'Servidor SGRH'} (Contingência — Ollama offline)`
    : data.modelo
      ? `${data.fonte || 'Servidor SGRH'} · ${data.modelo}`
      : data.fonte || 'Servidor SGRH';

  return {
    resposta: respostaRestaurada,
    passosGuiados: Array.isArray(data.passosGuiados) ? data.passosGuiados : [],
    fonte: fonteFinal,
    modelo: data.modelo,
    fallbackUsado: Boolean(data.fallbackUsado || erroLocalFallback),
    piiProtegido: true,
    totalMascarados: Math.max(analise.count, data.totalMascarados ?? 0),
    categoriasMascaradas: analise.categories,
    bloqueadoLgpd: Boolean(data.bloqueadoLgpd),
    motivosLgpd: data.motivosLgpd,
  };
}
