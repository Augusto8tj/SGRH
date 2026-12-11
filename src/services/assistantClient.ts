import { getCurrentUser, getSessionToken } from './gasApi.ts';

export interface AskAiHistoryEntry {
  role: 'user' | 'assistant';
  content: string;
}

export interface AskAiSuccessResponse {
  success: true;
  text: string;
  modelUsed: string;
  logId: string;
}

export interface AskAiErrorResponse {
  success: false;
  error: string;
}

export type AskAiApiResponse = AskAiSuccessResponse | AskAiErrorResponse;

/**
 * Proteção LGPD obrigatória antes de enviar qualquer texto à IA:
 * Mascara CPFs (formatados ou 11 dígitos contínuos) e endereços de e-mail.
 */
export function maskPII(input: string): string {
  if (!input) return '';
  return input
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF MASCARADO]')
    .replace(/(?<!\d)\d{11}(?!\d)/g, '[CPF MASCARADO]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[EMAIL MASCARADO]');
}

/**
 * Monta o systemPrompt contextual do SGRH-PMRC para o modelo NVIDIA NIM.
 */
export function buildSgrhSystemPrompt(screenName: string, screenSummary?: string): string {
  return [
    'Você é o Assistente Técnico do SGRH — Sistema de Gerenciamento de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ (Divisão de Recursos Humanos / Secretaria Municipal de Administração, CNPJ 29.051.216/0001-68).',
    'Responda em português do Brasil (pt-BR), de forma clara, acolhedora, objetiva e prática, usando **negrito** para destacar botões, regras ou passos importantes.',
    'Base de conhecimento institucional da PMRC:',
    '1. CONCURSOS E VAGAS: Vagos = Total - Ocupados; Saldo Futuro = Vagos - Total Solicitado. 3 listas oficiais (Ampla Concorrência, Cota Racial Lei 12.990/2014 e PcD). Não é permitido marcar "Não compareceu" junto com "Compareceu" ou "Documentação OK". Pacote Admissional gera os 8 PDFs oficiais em .zip para o SEI. Posse estatutária cria vínculo na Ponte SGEP (estágio probatório de 36 meses).',
    '2. ESTÁGIOS (CIEE — Lei 11.788/2008): Teto legal de 24 meses no CNPJ (exceção para PcD). Folha reformulada trata recesso remunerado sem vale-transporte nos dias de recesso. Finalização da folha trava edições e libera os 4 PDFs do Portal da Transparência.',
    '3. SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ): Data final prevista = Data de início + dias corridos da pena. CPF válido obrigatório para frequência e soma de horas. 8 expedientes oficiais prontos para PDF ou cópia HTML para o SEI.',
    '4. IMAGENS E PRINTS: Quando o servidor enviar uma imagem ou print de tela, analise o conteúdo visível com atenção e forneça orientações práticas passo a passo.',
    '5. LGPD: Nunca solicite CPFs ou e-mails reais; dados pessoais são mascarados automaticamente.',
    `[CONTEXTO DA TELA ATUAL] Tela: ${screenName || 'Painel Executivo'}.`,
    screenSummary ? `[RESUMO ATUAL] ${maskPII(screenSummary)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Redimensiona uma imagem (File/Blob) via <canvas> para largura máxima de 1200px
 * em JPEG qualidade 0.8 (data:image/jpeg;base64,...).
 */
export async function compressImageBlobToJpeg(
  file: Blob,
  maxWidth = 1200,
  quality = 0.8
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
      el.src = objectUrl;
    });

    const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
    const targetW = Math.max(1, Math.round(img.width * ratio));
    const targetH = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Navegador não suportou processamento de imagem via canvas.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Captura um print da tela via getDisplayMedia e já redimensiona em <canvas>
 * para largura máxima de 1200px (JPEG 0.8), encerrando a captura imediatamente.
 */
export async function capturarPrintTela(maxWidth = 1200, quality = 0.8): Promise<string> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    throw new Error(
      'A captura de tela direta não está disponível neste dispositivo. Use o botão de anexar imagem ou cole um print com Ctrl+V.'
    );
  }

  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false,
  });

  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => {
        void video.play().then(() => resolve()).catch(reject);
      };
      video.onerror = () => reject(new Error('Não foi possível capturar o quadro da tela.'));
    });

    // Pequeno atraso para garantir que o frame esteja decodificado
    await new Promise((r) => window.setTimeout(r, 140));

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const ratio = width > maxWidth ? maxWidth / width : 1;
    const targetW = Math.max(1, Math.round(width * ratio));
    const targetH = Math.max(1, Math.round(height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Não foi possível preparar a captura de tela.');
    }
    ctx.drawImage(video, 0, 0, targetW, targetH);

    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
}

export async function consultarAssistenteRH(params: {
  prompt: string;
  systemPrompt: string;
  imageBase64?: string | null;
  history?: AskAiHistoryEntry[];
  screen?: string;
}): Promise<AskAiSuccessResponse> {
  const user = getCurrentUser();
  const token = getSessionToken();
  if (!user || !token) {
    throw new Error('Faça login com sua Matrícula e Senha para consultar o Assistente do RH.');
  }

  const sanitizedPrompt = maskPII(params.prompt.trim());
  const sanitizedHistory = (params.history ?? []).slice(-6).map((item) => ({
    role: item.role,
    content: maskPII(item.content),
  }));

  const payload = {
    action: 'ask_ai' as const,
    prompt: sanitizedPrompt,
    systemPrompt: params.systemPrompt,
    imageBase64: params.imageBase64 || null,
    history: sanitizedHistory,
    userMeta: {
      screen: params.screen || 'Painel Executivo',
      uid: user.uid,
    },
  };

  let response: Response;
  try {
    response = await fetch('/api/ask-ai', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      'Não foi possível conectar ao servidor do SGRH. Verifique sua conexão e clique em Tentar novamente.'
    );
  }

  let data: Partial<AskAiApiResponse> = {};
  try {
    data = (await response.json()) as Partial<AskAiApiResponse>;
  } catch {
    throw new Error(
      `Falha temporária na comunicação com a IA (HTTP ${response.status}). Clique em Tentar novamente.`
    );
  }

  if (!response.ok || data.success !== true || !data.text) {
    const errMsg =
      'error' in data && typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : `Falha temporária na comunicação com a IA (HTTP ${response.status}). Clique em Tentar novamente.`;
    throw new Error(errMsg);
  }

  return {
    success: true,
    text: data.text,
    modelUsed: data.modelUsed || 'nvidia/nemotron-3.5-bolt-e4b',
    logId: data.logId || `LOG-${Date.now()}`,
  };
}
