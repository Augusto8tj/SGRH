import { auth } from '../lib/firebase.ts';
import {
  analyzeAndMaskLGPD,
  maskPIIReversible,
  type AlertaSensivelLgpd,
  type CategoriaPiiLgpd,
} from '../lib/piiMasking.ts';
import type { ContextoTelaAnonimizado, PassoGuiadoIA } from '../lib/sgrhHelpCatalog.ts';

// =============================================================================
// CLIENTE FRONTEND — AJUDA IA & SUPORTE AO SERVIDOR (SGRH-PMRC)
// Aplica Escudo LGPD Reversível no navegador ANTES de enviar qualquer dado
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

export async function buscarModeloAtivoIA(): Promise<ModeloAtivoIA> {
  const user = auth.currentUser;
  if (!user) {
    return { success: false, provedor: 'Sessão expirada', modelo: 'indisponível' };
  }
  try {
    const token = await user.getIdToken();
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
    return (await res.json()) as ModeloAtivoIA;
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
  const user = auth.currentUser;
  if (!user) {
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
        `O **Escudo LGPD** bloqueou o envio desta mensagem ainda no seu computador (nada foi enviado à nuvem) devido a risco **ALTO**:\n\n` +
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

  const token = await user.getIdToken();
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

  // 2. Restaura localmente apenas os tokens seguros mascarados no navegador
  const respostaRestaurada = analise.restore(data.resposta || '');

  return {
    resposta: respostaRestaurada,
    passosGuiados: Array.isArray(data.passosGuiados) ? data.passosGuiados : [],
    fonte: data.fonte || 'NVIDIA NIM',
    modelo: data.modelo,
    fallbackUsado: Boolean(data.fallbackUsado),
    piiProtegido: true,
    totalMascarados: Math.max(analise.count, data.totalMascarados ?? 0),
    categoriasMascaradas: analise.categories,
    bloqueadoLgpd: Boolean(data.bloqueadoLgpd),
    motivosLgpd: data.motivosLgpd,
  };
}
