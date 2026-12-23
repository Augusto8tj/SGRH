import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Lock,
  ScanSearch,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { NavSectionId } from './SidebarLayout.tsx';
import type { UsuarioPerfil } from '../types/database.ts';
import {
  buscarModeloAtivoIA,
  enviarPerguntaAjudaSistema,
  type HistoricoAjudaItem,
  type ModeloAtivoIA,
} from '../services/ajudaIaClient.ts';
import { EVENTO_CONFIG_IA_ATUALIZADA } from '../services/aiModelConfig.ts';
import {
  capturarPrintTela,
  compressImageBlobToJpeg,
} from '../services/assistantClient.ts';
import {
  coletarContextoTelaAnonimizado,
  type PassoGuiadoIA,
} from '../lib/sgrhHelpCatalog.ts';
import { copiarTextoPlano } from '../services/documentEngine.ts';
import { useHelpGuide } from './FloatingTips.tsx';

// =============================================================================
// CHAT INTELIGENTE "SUPORTE IA • SGRH" (Reutilizado no Widget Flutuante e no Guia)
// =============================================================================

export interface AjudaAssistenteIAProps {
  activeSection: NavSectionId;
  screenTitle: string;
  screenSummary: string;
  perfil: UsuarioPerfil;
  modo?: 'widget' | 'modal';
  onAbrirGuiaCompleto?: () => void;
  onAcionarBuscaGlobal?: () => void;
  onIniciarTourCallback?: () => void;
}

interface MensagemChatAjuda {
  id: string;
  role: 'user' | 'assistant';
  texto: string;
  imageBase64?: string | null;
  passosGuiados?: PassoGuiadoIA[];
  fonte?: string;
  modelo?: string;
  piiProtegido?: boolean;
  totalMascarados?: number;
  bloqueadoLgpd?: boolean;
  erro?: boolean;
  timestamp: number;
}

function isSafeDataImageUrl(url?: string | null): url is string {
  return Boolean(url && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url));
}

const STORAGE_CHAT_KEY = 'sgrh_suporte_ia_chat_v1';

const SUGESTOES_AGRUPADAS: Array<{
  tema: string;
  perguntas: string[];
}> = [
  {
    tema: 'Convocações, Lotes por Edital & Sugestão IA',
    perguntas: [
      'Como escolher um processo, montar o lote com IA e unir lotes do mesmo dia/edital?',
      'Como personalizar o texto de publicidade por edital e abrir a Publicidade na Central de Documentos?',
      'Como funciona a desconvocação e as consultas na Receita Federal e TCE-RJ?',
      'Como funciona a ordem de convocação entre Ampla, Cota Racial e PcD?',
    ],
  },
  {
    tema: 'Estágios (CIEE), Contratos & Frequência',
    perguntas: [
      'Como importar números de contrato legados do Access sem duplicar estagiários?',
      'Como filtrar estagiários sem tutor e acompanhar o limite de 24 meses / PcD?',
      'Como lançar frequência em lote, usar o Calendário Diário (P, F, J, R) e gerar o Memorando?',
    ],
  },
  {
    tema: 'Central de Documentos, Higienização & LGPD',
    perguntas: [
      'Como escolher um lote por dia para publicar na Central de Documentos ou enviar ao Docs PMRC?',
      'Como corrigir erros de digitação e unificar nomes em lote nos combos do sistema?',
      'Como copiar um documento em HTML limpo para colar no SEI ou baixar pacotes ZIP?',
      'Quais dados o Escudo LGPD mascara ou bloqueia na Ajuda IA?',
    ],
  },
];

function criarBoasVindas(screenTitle: string): MensagemChatAjuda {
  return {
    id: `welcome_${Date.now()}`,
    role: 'assistant',
    texto:
      `Olá! Sou a **Ajuda IA do SGRH** (Prefeitura Municipal de Rio Claro – RJ).\n` +
      `Você está em **${screenTitle}**. Pergunte qualquer procedimento, cole um print (**Ctrl+V**) ou clique em **Diagnosticar Tela** para receber o passo a passo com balões piscando.`,
    piiProtegido: true,
    timestamp: Date.now(),
  };
}

function carregarHistoricoLocal(screenTitle: string): MensagemChatAjuda[] {
  if (typeof window === 'undefined') return [criarBoasVindas(screenTitle)];
  try {
    const raw = window.localStorage.getItem(STORAGE_CHAT_KEY);
    if (!raw) return [criarBoasVindas(screenTitle)];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return (parsed as MensagemChatAjuda[]).slice(-30);
    }
  } catch {
    // ignora erro de storage
  }
  return [criarBoasVindas(screenTitle)];
}

/**
 * Renderiza texto formatado com **negrito**, `código inline`, listas numeradas e marcadores
 * usando exclusivamente elementos React seguros (sem dangerouslySetInnerHTML).
 */
function RenderInlineSegments({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={idx} className="font-semibold">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return (
            <code
              key={idx}
              className="px-1 py-0.5 rounded bg-slate-200/80 text-slate-900 font-mono text-[11px]"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
}

function FormattedHelpMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5 break-words text-xs sm:text-[13px] leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={i} className="h-1" aria-hidden="true" />;
        }

        const numMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
        if (numMatch) {
          return (
            <div key={i} className="flex items-start gap-2">
              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-900 text-white text-[10px] font-bold shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <p className="flex-1 min-w-0">
                <RenderInlineSegments text={numMatch[2]} />
              </p>
            </div>
          );
        }

        const bulletMatch = trimmed.match(/^(?:[-•*])\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="text-blue-900 font-bold shrink-0">•</span>
              <p className="flex-1 min-w-0">
                <RenderInlineSegments text={bulletMatch[1]} />
              </p>
            </div>
          );
        }

        return (
          <p key={i}>
            <RenderInlineSegments text={trimmed} />
          </p>
        );
      })}
    </div>
  );
}

export function AjudaAssistenteIA({
  activeSection,
  screenTitle,
  screenSummary,
  perfil,
  modo = 'widget',
  onAbrirGuiaCompleto,
  onAcionarBuscaGlobal,
  onIniciarTourCallback,
}: AjudaAssistenteIAProps) {
  const { iniciarTourGuiado } = useHelpGuide();

  const [mensagens, setMensagens] = useState<MensagemChatAjuda[]>(() =>
    carregarHistoricoLocal(screenTitle)
  );
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [processandoImagem, setProcessandoImagem] = useState(false);
  const [avisoImagem, setAvisoImagem] = useState<string | null>(null);
  const [lendoTela, setLendoTela] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [confirmLimpar, setConfirmLimpar] = useState(false);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [modeloAtivo, setModeloAtivo] = useState<ModeloAtivoIA | null>(null);
  const [mostrarTermosExtras, setMostrarTermosExtras] = useState(false);
  const [termosExtrasTexto, setTermosExtrasTexto] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fimScrollRef = useRef<HTMLDivElement | null>(null);

  const canCaptureScreen =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  useEffect(() => {
    let cancelled = false;
    const atualizarModelo = () => {
      void buscarModeloAtivoIA().then((res) => {
        if (!cancelled) setModeloAtivo(res);
      });
    };
    atualizarModelo();
    window.addEventListener(EVENTO_CONFIG_IA_ATUALIZADA, atualizarModelo);
    return () => {
      cancelled = true;
      window.removeEventListener(EVENTO_CONFIG_IA_ATUALIZADA, atualizarModelo);
    };
  }, []);

  useEffect(() => {
    const recent = mensagens.slice(-30);
    try {
      window.localStorage.setItem(STORAGE_CHAT_KEY, JSON.stringify(recent));
    } catch {
      // Fallback caso estoure cota de 5MB com prints: persiste texto sem base64
      try {
        const lightweight = recent.map((m) => (m.imageBase64 ? { ...m, imageBase64: null } : m));
        window.localStorage.setItem(STORAGE_CHAT_KEY, JSON.stringify(lightweight));
      } catch {
        // ignora quota
      }
    }
  }, [mensagens]);

  useEffect(() => {
    fimScrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [mensagens, enviando]);

  useEffect(() => {
    if (!confirmLimpar) return;
    const t = window.setTimeout(() => setConfirmLimpar(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmLimpar]);

  // Suporte a colar prints diretamente com Ctrl+V enquanto a Ajuda IA está aberta
  useEffect(() => {
    async function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          setAvisoImagem(null);
          setProcessandoImagem(true);
          try {
            const compressed = await compressImageBlobToJpeg(blob, 1200, 0.8);
            setPendingImage(compressed);
          } catch (err) {
            setAvisoImagem(
              err instanceof Error ? err.message : 'Não foi possível colar a imagem.'
            );
          } finally {
            setProcessandoImagem(false);
          }
          break;
        }
      }
    }

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  async function handleAnexarImagem(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvisoImagem(null);
    setProcessandoImagem(true);
    try {
      const compressed = await compressImageBlobToJpeg(file, 1200, 0.8);
      setPendingImage(compressed);
    } catch (err) {
      setAvisoImagem(
        err instanceof Error ? err.message : 'Não foi possível processar a imagem anexada.'
      );
    } finally {
      setProcessandoImagem(false);
    }
  }

  async function handleCapturarTela() {
    setAvisoImagem(null);
    setProcessandoImagem(true);
    try {
      const compressed = await capturarPrintTela(1200, 0.8);
      setPendingImage(compressed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Captura de tela cancelada.';
      if (!msg.toLowerCase().includes('abort') && !msg.toLowerCase().includes('denied')) {
        setAvisoImagem(msg);
      }
    } finally {
      setProcessandoImagem(false);
    }
  }

  async function enviarPergunta(textoRaw: string, imagemAnexa?: string | null) {
    const perguntaDigitada = textoRaw.trim();
    const img = imagemAnexa !== undefined ? imagemAnexa : pendingImage;
    if ((!perguntaDigitada && !img) || enviando || processandoImagem) return;

    const pergunta =
      perguntaDigitada ||
      'Analise este print da tela atual do SGRH-PMRC e me oriente passo a passo sobre o que devo fazer.';

    setConfirmLimpar(false);
    setAvisoImagem(null);
    setInput('');
    setPendingImage(null);

    const msgUser: MensagemChatAjuda = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      texto: pergunta,
      imageBase64: img || null,
      timestamp: Date.now(),
    };
    setMensagens((prev) => [...prev, msgUser]);
    setEnviando(true);

    try {
      const historico: HistoricoAjudaItem[] = mensagens
        .filter((m) => !m.erro && !m.bloqueadoLgpd && !m.id.startsWith('welcome_'))
        .slice(-8)
        .map((m) => ({
          role: m.role,
          content: m.texto.slice(0, 900),
        }));

      const contextoTela = lendoTela
        ? coletarContextoTelaAnonimizado({
            activeSection,
            screenTitle,
            screenSummary,
            perfil,
          })
        : null;

      const termosSigilosos = termosExtrasTexto
        .split(/[,;\n]/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2);

      const resp = await enviarPerguntaAjudaSistema({
        pergunta,
        historico,
        contextoTela,
        termosSigilosos,
        imageBase64: img || null,
      });

      setMensagens((prev) => [
        ...prev,
        {
          id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          texto: resp.resposta,
          passosGuiados: resp.passosGuiados,
          fonte: resp.fonte,
          modelo: resp.modelo,
          piiProtegido: resp.piiProtegido,
          totalMascarados: resp.totalMascarados,
          bloqueadoLgpd: resp.bloqueadoLgpd,
          timestamp: Date.now(),
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível consultar a Ajuda IA no momento.';
      setMensagens((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          texto: msg,
          erro: true,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setEnviando(false);
    }
  }

  function handleDiagnosticarTela() {
    setLendoTela(true);
    void enviarPergunta(
      `Faça um diagnóstico rápido da tela atual (${screenTitle}): diga o que falta preencher ou conferir nos campos visíveis e qual o próximo clique recomendado.`,
      null
    );
  }

  function handleLimparConversa() {
    if (!confirmLimpar) {
      setConfirmLimpar(true);
      return;
    }
    setConfirmLimpar(false);
    setPendingImage(null);
    setAvisoImagem(null);
    setMensagens([criarBoasVindas(screenTitle)]);
    try {
      window.localStorage.removeItem(STORAGE_CHAT_KEY);
    } catch {
      // ignora
    }
  }

  async function handleCopiarResposta(id: string, texto: string) {
    const ok = await copiarTextoPlano(texto);
    if (ok) {
      setCopiadoId(id);
      window.setTimeout(() => setCopiadoId(null), 1800);
    }
  }

  function handleAcionarTour(passos: PassoGuiadoIA[]) {
    onIniciarTourCallback?.();
    window.setTimeout(() => {
      iniciarTourGuiado(passos);
    }, 120);
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Barra Superior de Contexto, Escudo LGPD e Motor Ativo */}
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 space-y-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setLendoTela((v) => !v)}
              title="Alternar leitura anonimizada dos elementos visíveis na tela"
              className={`px-2 py-1 text-[11px] font-semibold rounded-md border inline-flex items-center gap-1 transition-colors ${
                lendoTela
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
              }`}
            >
              {lendoTela ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              {lendoTela ? 'Lendo tela' : 'Pausado'}
            </button>

            <button
              type="button"
              disabled={enviando}
              onClick={handleDiagnosticarTela}
              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
            >
              <ScanSearch className="w-3 h-3" />
              Diagnosticar Tela
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMostrarTermosExtras((v) => !v)}
              title="Definir termos sigilosos extras para mascarar antes de enviar à IA"
              className={`p-1.5 rounded-md border text-[11px] ${
                mostrarTermosExtras || termosExtrasTexto.trim()
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
            {onAcionarBuscaGlobal && (
              <button
                type="button"
                onClick={onAcionarBuscaGlobal}
                title="Focar campo de busca da tela"
                className="p-1.5 rounded-md bg-white text-slate-600 hover:text-blue-900 hover:bg-blue-50 border border-slate-200"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            )}
            {onAbrirGuiaCompleto && (
              <button
                type="button"
                onClick={onAbrirGuiaCompleto}
                title="Abrir Guia Completo & Manual A4"
                className="px-2 py-1 rounded-md bg-white text-blue-900 hover:bg-blue-50 border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <BookOpen className="w-3 h-3" />
                Guia
              </button>
            )}
            <button
              type="button"
              disabled={enviando}
              onClick={handleLimparConversa}
              title="Limpar conversa"
              className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 border ${
                confirmLimpar
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:text-red-700 hover:bg-red-50'
              }`}
            >
              <Trash2 className="w-3 h-3" />
              {confirmLimpar ? 'Confirmar?' : ''}
            </button>
          </div>
        </div>

        {/* Selo LGPD + Motor Ativo */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            Escudo LGPD ativo (11 categorias + bloqueio sensível)
          </span>
          {modeloAtivo && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 font-mono">
              <Cpu className="w-3 h-3 text-blue-900 shrink-0" />
              {modeloAtivo.provedor}
            </span>
          )}
        </div>

        {mostrarTermosExtras && (
          <div className="pt-1">
            <input
              type="text"
              value={termosExtrasTexto}
              onChange={(e) => setTermosExtrasTexto(e.target.value)}
              placeholder="Termos sigilosos extras separados por vírgula (ex.: nome, processo)..."
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-md focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>
        )}
      </div>

      {/* Área de Mensagens */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {mensagens.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'} gap-1`}
          >
            <div
              className={`max-w-[92%] rounded-xl px-3.5 py-2.5 ${
                m.role === 'user'
                  ? 'bg-blue-900 text-white'
                  : m.bloqueadoLgpd
                    ? 'bg-amber-50 text-amber-950 border border-amber-300'
                    : m.erro
                      ? 'bg-red-50 text-red-900 border border-red-200'
                      : 'bg-slate-100 text-slate-900 border border-slate-200'
              }`}
            >
              {m.bloqueadoLgpd && (
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 mb-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  Envio bloqueado preventivamente pelo Escudo LGPD
                </div>
              )}

              {m.role === 'user' && isSafeDataImageUrl(m.imageBase64) && (
                <img
                  src={m.imageBase64}
                  alt="Print anexado pelo servidor"
                  className="max-h-44 w-full object-contain rounded-lg bg-black/20 mb-2"
                />
              )}

              <FormattedHelpMarkdown text={m.texto} />

              {/* Botão de Tour Guiado na Tela ("Mostrar na tela (Guia visual)") */}
              {m.role === 'assistant' && m.passosGuiados && m.passosGuiados.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/90 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAcionarTour(m.passosGuiados!)}
                    className="px-3 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg inline-flex items-center gap-1.5 shadow-xs transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Mostrar na tela (Guia visual · {m.passosGuiados.length}{' '}
                    {m.passosGuiados.length === 1 ? 'passo' : 'passos'})
                  </button>
                </div>
              )}
            </div>

            {m.role === 'assistant' && !m.erro && (
              <div className="flex items-center gap-2 px-1 text-[10px] text-slate-500">
                {m.fonte && <span className="font-mono">{m.fonte}</span>}
                {typeof m.totalMascarados === 'number' && m.totalMascarados > 0 && (
                  <span className="text-emerald-700 font-medium">
                    · {m.totalMascarados} dado(s) mascarado(s) pela LGPD
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopiarResposta(m.id, m.texto)}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-900 font-medium"
                >
                  {copiadoId === m.id ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-700" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copiar
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        ))}

        {enviando && (
          <div className="flex items-center gap-2 text-xs text-slate-600 px-1 py-1">
            <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
            <span>Consultando Ajuda IA com Escudo LGPD...</span>
          </div>
        )}

        {/* Sugestões Clicáveis */}
        {modo === 'modal' ? (
          <div className="pt-2 border-t border-slate-100 space-y-3">
            <p className="text-xs font-semibold text-slate-600">
              Sugestões rápidas por tema do SGRH:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {SUGESTOES_AGRUPADAS.map((grupo) => (
                <div
                  key={grupo.tema}
                  className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/70 space-y-1.5"
                >
                  <p className="text-[11px] font-bold text-blue-950">{grupo.tema}</p>
                  {grupo.perguntas.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={enviando}
                      onClick={() => void enviarPergunta(q)}
                      className="w-full text-left text-[11px] text-slate-700 hover:text-blue-900 hover:bg-white px-2 py-1.5 rounded border border-transparent hover:border-blue-200 transition-colors disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : (
          mensagens.length <= 2 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500">Perguntas frequentes:</p>
              <div className="flex flex-col gap-1">
                {SUGESTOES_AGRUPADAS[0].perguntas.slice(0, 2).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={enviando}
                    onClick={() => void enviarPergunta(q)}
                    className="text-left text-xs text-blue-900 bg-blue-50/60 hover:bg-blue-50 border border-blue-100 rounded-lg px-2.5 py-1.5 transition-colors disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )
        )}

        <div ref={fimScrollRef} />
      </div>

      {/* Campo de Pergunta + Print de Tela (Anexar / Capturar / Ctrl+V) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void enviarPergunta(input, pendingImage);
        }}
        className="p-2.5 border-t border-slate-200 bg-white space-y-2 shrink-0"
      >
        {avisoImagem && (
          <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
            {avisoImagem}
          </p>
        )}

        {isSafeDataImageUrl(pendingImage) && (
          <div className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-50 border border-slate-200">
            <img
              src={pendingImage}
              alt="Prévia do print para análise"
              className="w-14 h-10 object-cover rounded border border-slate-200 bg-white shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-800 truncate">
                Print pronto para análise visual
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                Evite exibir CPFs ou dados sensíveis no print (LGPD)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPendingImage(null)}
              aria-label="Remover print anexado"
              className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleAnexarImagem(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={enviando || processandoImagem}
            onClick={() => fileInputRef.current?.click()}
            title="Anexar imagem ou print de tela"
            aria-label="Anexar imagem"
            className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50 shrink-0 transition-colors"
          >
            {processandoImagem ? (
              <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
            ) : (
              <ImagePlus className="w-4 h-4" />
            )}
          </button>

          {canCaptureScreen && (
            <button
              type="button"
              disabled={enviando || processandoImagem}
              onClick={() => void handleCapturarTela()}
              title="Capturar print da tela atual"
              aria-label="Capturar print da tela"
              className="hidden sm:inline-flex min-w-[38px] min-h-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50 shrink-0 transition-colors"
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
                void enviarPergunta(input, pendingImage);
              }
            }}
            placeholder="Pergunte ou cole um print (Ctrl+V)..."
            className="flex-1 min-h-[38px] max-h-24 px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 resize-none"
          />
          <button
            type="submit"
            disabled={enviando || processandoImagem || (!input.trim() && !pendingImage)}
            aria-label="Enviar pergunta à Ajuda IA"
            className="min-h-[38px] px-3 py-2 bg-blue-900 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </div>
      </form>
    </div>
  );
}
