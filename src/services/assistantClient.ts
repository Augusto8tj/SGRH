import { auth } from '../lib/firebase.ts';

export interface AssistantChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export async function consultarAssistenteRH(params: {
  message: string;
  screen: string;
  screenSummary?: string;
  history?: AssistantChatMessage[];
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Faça login com sua conta Google para consultar o Assistente do RH.');
  }

  const token = await user.getIdToken();
  const response = await fetch('/api/assistant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      message: params.message,
      screen: params.screen,
      screenSummary: params.screenSummary,
      history: params.history?.slice(-6) ?? [],
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as { reply?: string; error?: string };
  if (!response.ok || !payload.reply) {
    throw new Error(payload.error || 'Não foi possível obter resposta do Assistente do RH.');
  }
  return payload.reply;
}
