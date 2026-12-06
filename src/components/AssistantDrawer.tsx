import React, { useState } from 'react';
import { HelpCircle, Send, X, Loader2 } from 'lucide-react';
import { consultarAssistenteRH, type AssistantChatMessage } from '../services/assistantClient.ts';

interface AssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  screenName: string;
  screenSummary: string;
}

const SUGESTOES_POR_TELA: Record<string, string[]> = {
  'Painel Executivo': [
    'Como inicializar os parâmetros padrão da Prefeitura?',
    'Quais alertas críticos devo acompanhar todo início de mês?',
  ],
  'Concursos e Candidatos': [
    'Como funciona a trava de "Não compareceu" com "Compareceu"?',
    'Como gerar o pacote com os 8 PDFs admissionais para o SEI?',
    'O que acontece ao registrar a posse de um servidor estatutário?',
  ],
  'Cargos, Vagas e Pleitos': [
    'Como o sistema calcula o Saldo Futuro de vagas de um cargo?',
    'Como registrar uma nova solicitação de pessoal de uma Secretaria?',
  ],
  'Central de Documentos': [
    'Como copiar um documento em HTML limpo para colar no SEI?',
    'Quais tipos de convocação atualizam automaticamente o candidato?',
  ],
  'Estágios (CIEE) e Folha': [
    'Como funciona a regra do teto de 24 meses no CNPJ e a exceção PcD?',
    'Qual a diferença entre a folha reformulada com recesso e a fórmula antiga?',
    'Quais são os 4 PDFs gerados para o Portal da Transparência?',
  ],
  'Serviços Comunitários (TJ-RJ)': [
    'Como o sistema calcula a data final prevista da pena?',
    'Por que o sistema exige CPF válido para lançar frequência de apenado?',
  ],
  'Importador de Planilhas': [
    'Quais colunas minha planilha do Access ou da banca precisa ter?',
    'Como o importador trata CPFs inválidos antes de gravar no banco?',
  ],
};

export function AssistantDrawer({
  open,
  onClose,
  screenName,
  screenSummary,
}: AssistantDrawerProps) {
  const [messages, setMessages] = useState<AssistantChatMessage[]>([
    {
      role: 'assistant',
      text: `Olá! Sou o Assistente Técnico do SGRH-PMRC. Você está na tela "${screenName}". Pergunte qualquer dúvida sobre rotinas do RH, regras da Prefeitura, SEI ou como usar os botões desta página.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const sugestoes =
    SUGESTOES_POR_TELA[screenName] ?? SUGESTOES_POR_TELA['Painel Executivo'];

  async function enviarPergunta(textoPergunta: string) {
    const pergunta = textoPergunta.trim();
    if (!pergunta || loading) return;

    const nextHistory: AssistantChatMessage[] = [
      ...messages,
      { role: 'user', text: pergunta },
    ];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const reply = await consultarAssistenteRH({
        message: pergunta,
        screen: screenName,
        screenSummary,
        history: nextHistory,
      });
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar o assistente.';
      setMessages((prev) => [...prev, { role: 'assistant', text: `Aviso: ${msg}` }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30">
      <div
        role="dialog"
        aria-label="Assistente Técnico do RH"
        className="w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <HelpCircle className="w-5 h-5 text-blue-900 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 truncate">
                Assistente do RH
              </h2>
              <p className="text-xs text-slate-500 truncate">Contexto: {screenName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar assistente"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-blue-900 text-white'
                    : 'bg-slate-100 text-slate-800 border border-slate-200'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
              Consultando base técnica do RH...
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <p className="text-xs font-medium text-slate-500">Perguntas rápidas desta tela</p>
            <div className="flex flex-col gap-1.5">
              {sugestoes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => enviarPergunta(s)}
                  disabled={loading}
                  className="text-left text-xs text-blue-900 hover:bg-blue-50 border border-slate-200 rounded-lg px-3 py-2 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void enviarPergunta(input);
          }}
          className="p-4 border-t border-slate-200 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Digite sua dúvida sobre esta rotina..."
            className="flex-1 min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Enviar pergunta"
            className="min-h-[42px] px-4 py-2 bg-blue-900 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            Enviar
          </button>
        </form>
      </div>
    </div>
  );
}
