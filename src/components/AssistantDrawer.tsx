import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  HelpCircle,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildSgrhSystemPrompt,
  capturarPrintTela,
  compressImageBlobToJpeg,
  consultarAssistenteRH,
  maskPII,
  type AskAiHistoryEntry,
} from '../services/assistantClient.ts';

interface AssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  screenName: string;
  screenSummary: string;
}

type UiChatEntry =
  | {
      id: string;
      kind: 'user';
      text: string;
      imageBase64?: string | null;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'assistant';
      text: string;
      modelUsed?: string;
      logId?: string;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'error';
      errorText: string;
      retryPrompt: string;
      retryImageBase64?: string | null;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'divider';
      label: string;
      timestamp: number;
    };

interface PersistedChatState {
  messages: UiChatEntry[];
  chatHistory: AskAiHistoryEntry[];
}

const STORAGE_KEY = 'sgrh_pmrc_assistant_nvidia_v1';
const MAX_HISTORY_ITEMS = 6;
const MAX_ASSISTANT_HISTORY_CHARS = 750;

const SUGESTOES_POR_TELA: Record<string, string[]> = {
  'Painel Executivo': [
    'Como inicializar os parâmetros padrão da Prefeitura?',
    'Quais alertas críticos devo acompanhar todo início de mês?',
  ],
  'Rotina de Convocações': [
    'Como funciona a alternância entre Ampla, Cota Racial e PcD?',
    'O que fazer quando um candidato da Cota Racial desiste da vaga?',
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
  'Configurações, Calendário e LGPD': [
    'Como sincronizar os feriados municipais e móveis do ano?',
    'Como funciona a aprovação de novos usuários no controle RBAC?',
  ],
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function criarMensagemBoasVindas(screenName: string): UiChatEntry {
  return {
    id: makeId('welcome'),
    kind: 'assistant',
    text: `Olá! Sou o **Assistente Técnico do SGRH-PMRC**.\nVocê está na tela **${screenName}**. Envie sua dúvida em texto ou anexe/cole (**Ctrl+V**) um print da tela que eu analiso e te oriento passo a passo.`,
    timestamp: Date.now(),
  };
}

function lerEstadoSalvo(screenName: string): PersistedChatState {
  if (typeof window === 'undefined') {
    return { messages: [criarMensagemBoasVindas(screenName)], chatHistory: [] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { messages: [criarMensagemBoasVindas(screenName)], chatHistory: [] };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedChatState>;
    const messages = Array.isArray(parsed.messages) && parsed.messages.length > 0
      ? parsed.messages
      : [criarMensagemBoasVindas(screenName)];
    const chatHistory = Array.isArray(parsed.chatHistory)
      ? parsed.chatHistory.slice(-MAX_HISTORY_ITEMS)
      : [];
    return { messages, chatHistory };
  } catch {
    return { messages: [criarMensagemBoasVindas(screenName)], chatHistory: [] };
  }
}

function salvarEstadoLocal(state: PersistedChatState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Fallback caso estoure a cota de 5MB do localStorage: remove base64 das imagens
    try {
      const lightweightMessages: UiChatEntry[] = state.messages.map((entry) => {
        if (entry.kind === 'user' && entry.imageBase64) {
          return { ...entry, imageBase64: null };
        }
        if (entry.kind === 'error' && entry.retryImageBase64) {
          return { ...entry, retryImageBase64: null };
        }
        return entry;
      });
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          messages: lightweightMessages,
          chatHistory: state.chatHistory.slice(-MAX_HISTORY_ITEMS),
        })
      );
    } catch {
      // Silencia se o navegador estiver em modo privado sem storage disponível
    }
  }
}

function isSafeDataImageUrl(url?: string | null): url is string {
  return Boolean(url && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url));
}

/**
 * Renderiza quebras de linha e **negrito** usando apenas componentes React puros
 * (sem dangerouslySetInnerHTML).
 */
function FormattedAssistantText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="space-y-1.5 break-words">
      {lines.map((line, lineIndex) => {
        if (line.trim() === '') {
          return <div key={lineIndex} className="h-1.5" aria-hidden="true" />;
        }

        const segments = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <p key={lineIndex} className="leading-relaxed">
            {segments.map((part, segIndex) => {
              if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                return (
                  <strong key={segIndex} className="font-semibold">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              return <React.Fragment key={segIndex}>{part}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export function AssistantDrawer({
  open,
  onClose,
  screenName,
  screenSummary,
}: AssistantDrawerProps) {
  const initialStateRef = useRef<PersistedChatState | null>(null);
  if (!initialStateRef.current) {
    initialStateRef.current = lerEstadoSalvo(screenName);
  }

  const [messages, setMessages] = useState<UiChatEntry[]>(initialStateRef.current.messages);
  const [chatHistory, setChatHistory] = useState<AskAiHistoryEntry[]>(
    initialStateRef.current.chatHistory
  );
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [processingImage, setProcessingImage] = useState(false);
  const [imageAviso, setImageAviso] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const canCaptureScreen =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  // Persiste mensagens e memória deslizante no localStorage com fallback automático de cota
  useEffect(() => {
    salvarEstadoLocal({ messages, chatHistory });
  }, [messages, chatHistory]);

  // Rola suavemente para o fim quando chegam novas mensagens
  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, open]);

  // Cancela confirmação em 2 cliques do botão "Apagar Conversa" após 4 segundos
  useEffect(() => {
    if (!confirmClear) return;
    const timer = window.setTimeout(() => setConfirmClear(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmClear]);

  // Suporte a colar prints diretamente com Ctrl+V quando o chat está aberto
  useEffect(() => {
    if (!open) return;

    async function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          setImageAviso(null);
          setProcessingImage(true);
          try {
            const compressed = await compressImageBlobToJpeg(blob, 1200, 0.8);
            setPendingImage(compressed);
          } catch (err) {
            setImageAviso(
              err instanceof Error ? err.message : 'Não foi possível colar a imagem.'
            );
          } finally {
            setProcessingImage(false);
          }
          break;
        }
      }
    }

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open]);

  if (!open) return null;

  const sugestoes =
    SUGESTOES_POR_TELA[screenName] ?? SUGESTOES_POR_TELA['Painel Executivo'];

  async function handleAnexarArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageAviso(null);
    setProcessingImage(true);
    try {
      const compressed = await compressImageBlobToJpeg(file, 1200, 0.8);
      setPendingImage(compressed);
    } catch (err) {
      setImageAviso(
        err instanceof Error ? err.message : 'Não foi possível processar a imagem anexada.'
      );
    } finally {
      setProcessingImage(false);
    }
  }

  async function handleCapturarTela() {
    setImageAviso(null);
    setProcessingImage(true);
    try {
      const compressed = await capturarPrintTela(1200, 0.8);
      setPendingImage(compressed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Captura de tela cancelada.';
      if (!msg.toLowerCase().includes('abort') && !msg.toLowerCase().includes('denied')) {
        setImageAviso(msg);
      }
    } finally {
      setProcessingImage(false);
    }
  }

  function handleNovoAssunto() {
    if (loading) return;
    setChatHistory([]);
    setConfirmClear(false);
    setMessages((prev) => [
      ...prev,
      {
        id: makeId('div'),
        kind: 'divider',
        label: 'Novo assunto iniciado (memória anterior limpa)',
        timestamp: Date.now(),
      },
    ]);
  }

  function handleApagarConversa() {
    if (loading) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    const inicial = [criarMensagemBoasVindas(screenName)];
    setMessages(inicial);
    setChatHistory([]);
    setPendingImage(null);
    setImageAviso(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  async function executarEnvio(params: {
    rawPrompt: string;
    imageBase64?: string | null;
    retryErrorCardId?: string;
  }) {
    if (loading) return;
    const rawTrimmed = params.rawPrompt.trim();
    const img = params.imageBase64 || null;
    if (!rawTrimmed && !img) return;

    const textoExibicao = maskPII(
      rawTrimmed || 'Analise esta imagem no contexto da tela atual do SGRH-PMRC.'
    );
    const isRetryAfterError = Boolean(params.retryErrorCardId);

    setImageAviso(null);
    setConfirmClear(false);

    if (isRetryAfterError) {
      // Retentativa após erro: remove o card de erro sem duplicar a mensagem do usuário
      setMessages((prev) => prev.filter((item) => item.id !== params.retryErrorCardId));
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('usr'),
          kind: 'user',
          text: textoExibicao,
          imageBase64: img,
          timestamp: Date.now(),
        },
      ]);
      setInput('');
      setPendingImage(null);
    }

    setLoading(true);
    const historySnapshot = chatHistory.slice(-MAX_HISTORY_ITEMS);
    const systemPrompt = buildSgrhSystemPrompt(screenName, screenSummary);

    try {
      const result = await consultarAssistenteRH({
        prompt: textoExibicao,
        systemPrompt,
        imageBase64: img,
        history: historySnapshot,
        screen: screenName,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: makeId('ai'),
          kind: 'assistant',
          text: result.text,
          modelUsed: result.modelUsed,
          logId: result.logId,
          timestamp: Date.now(),
        },
      ]);

      // Memória contextual deslizante (últimas 6 entradas; resposta truncada em ~750 chars)
      const assistantResumo =
        result.text.length > MAX_ASSISTANT_HISTORY_CHARS
          ? `${result.text.slice(0, MAX_ASSISTANT_HISTORY_CHARS).trim()}...`
          : result.text;

      setChatHistory((prev) =>
        [
          ...prev,
          { role: 'user' as const, content: textoExibicao },
          { role: 'assistant' as const, content: assistantResumo },
        ].slice(-MAX_HISTORY_ITEMS)
      );
    } catch (err) {
      const errorText =
        err instanceof Error
          ? err.message
          : 'Falha temporária na comunicação com a IA. Clique em Tentar novamente.';
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('err'),
          kind: 'error',
          errorText,
          retryPrompt: textoExibicao,
          retryImageBase64: img,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Assistente Técnico do RH"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white h-[100dvh] border-l border-slate-200 flex flex-col shadow-2xl"
      >
        {/* Cabeçalho */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <HelpCircle className="w-5 h-5 text-blue-900 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Assistente do RH · NVIDIA NIM
                </h2>
                <p className="text-xs text-slate-500 truncate">Contexto: {screenName}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar assistente"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Ações de Controle de Memória (Novo Assunto vs. Apagar Conversa em 2 cliques) */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              LGPD ativa · Memória ({chatHistory.length}/{MAX_HISTORY_ITEMS})
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={loading}
                onClick={handleNovoAssunto}
                className="min-h-[32px] px-2.5 py-1 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                Novo Assunto
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleApagarConversa}
                className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-50 ${
                  confirmClear
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'text-slate-700 bg-white border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {confirmClear ? 'Confirmar exclusão?' : 'Apagar Conversa'}
              </button>
            </div>
          </div>
        </div>

        {/* Lista de Mensagens */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.map((entry) => {
            if (entry.kind === 'divider') {
              return (
                <div key={entry.id} className="flex items-center gap-3 py-1">
                  <div className="flex-1 h-px bg-slate-200" />
                  <span className="text-[11px] font-medium text-slate-500 text-center">
                    {entry.label}
                  </span>
                  <div className="flex-1 h-px bg-slate-200" />
                </div>
              );
            }

            if (entry.kind === 'user') {
              return (
                <div key={entry.id} className="flex flex-col items-end gap-1">
                  <div className="max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm bg-blue-900 text-white space-y-2">
                    {isSafeDataImageUrl(entry.imageBase64) && (
                      <img
                        src={entry.imageBase64}
                        alt="Print anexado pelo usuário"
                        className="max-h-48 w-full object-contain rounded-lg bg-black/20"
                      />
                    )}
                    <FormattedAssistantText text={entry.text} />
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      void executarEnvio({
                        rawPrompt: entry.text,
                        imageBase64: entry.imageBase64 ?? null,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:text-blue-900 disabled:opacity-40 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Repetir
                  </button>
                </div>
              );
            }

            if (entry.kind === 'error') {
              return (
                <div
                  key={entry.id}
                  className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-sm text-red-900 space-y-2.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <p className="text-xs sm:text-sm leading-relaxed">{entry.errorText}</p>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        void executarEnvio({
                          rawPrompt: entry.retryPrompt,
                          imageBase64: entry.retryImageBase64 ?? null,
                          retryErrorCardId: entry.id,
                        })
                      }
                      className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Tentar novamente
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div key={entry.id} className="flex flex-col items-start gap-1">
                <div className="max-w-[92%] rounded-xl px-3.5 py-2.5 text-sm bg-slate-100 text-slate-800 border border-slate-200">
                  <FormattedAssistantText text={entry.text} />
                </div>
                {entry.modelUsed && (
                  <span className="text-[10px] font-mono text-slate-400 px-1">
                    {entry.modelUsed.includes('-vl-') ? 'Visão · ' : 'Texto · '}
                    {entry.modelUsed}
                  </span>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-600 py-1">
              <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
              <span>Consultando IA da NVIDIA NIM com proteção LGPD...</span>
            </div>
          )}

          {/* Sugestões contextuais da tela */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-xs font-medium text-slate-500">Perguntas rápidas desta tela</p>
            <div className="flex flex-col gap-1.5">
              {sugestoes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void executarEnvio({ rawPrompt: s })}
                  disabled={loading}
                  className="text-left text-xs text-blue-900 hover:bg-blue-50 border border-slate-200 rounded-lg px-3 py-2 transition-colors disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div ref={scrollEndRef} />
        </div>

        {/* Área de Composição + Anexo/Print/Ctrl+V */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executarEnvio({ rawPrompt: input, imageBase64: pendingImage });
          }}
          className="p-3.5 sm:p-4 border-t border-slate-200 bg-white space-y-2.5 pb-safe"
        >
          {imageAviso && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
              {imageAviso}
            </p>
          )}

          {isSafeDataImageUrl(pendingImage) && (
            <div className="flex items-center gap-3 p-2 rounded-lg bg-slate-50 border border-slate-200">
              <img
                src={pendingImage}
                alt="Prévia do print otimizado"
                className="w-16 h-12 object-cover rounded border border-slate-200 bg-white shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-800 truncate">
                  Imagem pronta para análise (Visão NIM)
                </p>
                <p className="text-[11px] text-slate-500">
                  Otimizada em JPEG (máx. 1200px)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingImage(null)}
                aria-label="Remover imagem anexada"
                className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleAnexarArquivo(e)}
              className="hidden"
            />

            <button
              type="button"
              disabled={loading || processingImage}
              onClick={() => fileInputRef.current?.click()}
              title="Anexar imagem ou print"
              aria-label="Anexar imagem"
              className="min-w-[42px] min-h-[42px] inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50 shrink-0 transition-colors"
            >
              {processingImage ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
            </button>

            {canCaptureScreen && (
              <button
                type="button"
                disabled={loading || processingImage}
                onClick={() => void handleCapturarTela()}
                title="Capturar print da tela atual"
                aria-label="Capturar print da tela"
                className="hidden sm:inline-flex min-w-[42px] min-h-[42px] items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50 shrink-0 transition-colors"
              >
                <Camera className="w-4 h-4" />
              </button>
            )}

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void executarEnvio({ rawPrompt: input, imageBase64: pendingImage });
                }
              }}
              placeholder="Pergunte ou cole um print (Ctrl+V)..."
              className="flex-1 min-h-[42px] max-h-28 px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 resize-none"
            />

            <button
              type="submit"
              disabled={loading || processingImage || (!input.trim() && !pendingImage)}
              aria-label="Enviar pergunta"
              className="min-h-[42px] px-3.5 sm:px-4 py-2 bg-blue-900 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg inline-flex items-center justify-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
