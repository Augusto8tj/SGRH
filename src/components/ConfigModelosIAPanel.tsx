import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  FlaskConical,
  HardDrive,
  Laptop,
  Loader2,
  Play,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import type { UsuarioPerfil } from '../types/database.ts';
import {
  buscarStatusServidoresIA,
  carregarConfigIASincronizada,
  CONFIG_IA_PADRAO,
  descarregarModeloVramOllama,
  descreverMotorAtivo,
  formatarBytesLegivel,
  lerTokenTunelOllamaLocal,
  listarModelosOllama,
  listarVramOllama,
  MODELOS_GEMINI_CATALOGO,
  MODELOS_NVIDIA_CATALOGO,
  salvarConfigIAPersistente,
  testarModeloIA,
  type ConfiguracaoIASgrh,
  type OllamaApiTipo,
  type OllamaKeepAlive,
  type OllamaModeloInfo,
  type OllamaVramItem,
  type ProvedorIASgrh,
  type ResultadoTesteModeloIA,
  type StatusServidorIA,
} from '../services/aiModelConfig.ts';
import { copiarTextoPlano } from '../services/documentEngine.ts';

interface ConfigModelosIAPanelProps {
  perfil: UsuarioPerfil;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

const PROMPTS_EXEMPLO_SGRH = [
  {
    titulo: 'Ping rápido de conexão',
    texto:
      'Responda em até 2 frases confirmando que você está pronto para auxiliar o Departamento de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ.',
  },
  {
    titulo: 'Alternância de cotas (Concursos)',
    texto:
      'Em um concurso público com reserva de 20% para Cota Racial e 5% para PcD, o que ocorre quando um candidato convocado pela Cota Racial desiste da vaga? Responda em 3 linhas.',
  },
  {
    titulo: 'Regra de Estágio (Lei 11.788/2008)',
    texto:
      'Qual é o tempo máximo de estágio no mesmo órgão público segundo a Lei 11.788/2008 e qual a exceção prevista para pessoa com deficiência (PcD)? Responda de forma direta.',
  },
];

const COMANDO_CORS_WIN_PS = `$env:OLLAMA_ORIGINS="*"; ollama serve`;
const COMANDO_CORS_WIN_SETX = `setx OLLAMA_ORIGINS "*"`;
const COMANDO_CORS_LINUX = `OLLAMA_ORIGINS="*" ollama serve`;

export function ConfigModelosIAPanel({ perfil, onNotify }: ConfigModelosIAPanelProps) {
  const isAdmin = perfil.perfil === 'admin_rh';

  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [origemConfig, setOrigemConfig] = useState<'planilha' | 'local' | 'padrao'>('padrao');

  const [config, setConfig] = useState<ConfiguracaoIASgrh>({ ...CONFIG_IA_PADRAO });
  const [ollamaTokenLocal, setOllamaTokenLocal] = useState<string>(() => lerTokenTunelOllamaLocal());

  const [statusServidor, setStatusServidor] = useState<StatusServidorIA>({
    geminiDisponivel: false,
    nvidiaDisponivel: false,
    nvidiaModeloPadrao: CONFIG_IA_PADRAO.modeloNvidia,
    modelosGemini: MODELOS_GEMINI_CATALOGO,
    modelosNvidia: MODELOS_NVIDIA_CATALOGO,
  });

  // Estado de conexão Local Ollama / Proxy
  const [conectandoOllama, setConectandoOllama] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<{
    conectado: boolean;
    latenciaMs?: number;
    erro?: string;
    dicaCors?: boolean;
  }>({ conectado: false });
  const [modelosOllama, setModelosOllama] = useState<OllamaModeloInfo[]>([]);
  const [vramOllama, setVramOllama] = useState<OllamaVramItem[]>([]);
  const [descarregandoModelo, setDescarregandoModelo] = useState<string | null>(null);
  const [mostrarAjudaCors, setMostrarAjudaCors] = useState(false);
  const [copiadoCmd, setCopiadoCmd] = useState<string | null>(null);

  // Laboratório de Teste e Comparação
  const [promptTeste, setPromptTeste] = useState(PROMPTS_EXEMPLO_SGRH[0].texto);
  const [testandoUnico, setTestandoUnico] = useState(false);
  const [comparandoTodos, setComparandoTodos] = useState(false);
  const [resultadosTeste, setResultadosTeste] = useState<ResultadoTesteModeloIA[]>([]);

  const carregarTudo = useCallback(async () => {
    setCarregando(true);
    try {
      const [sinc, srv] = await Promise.all([
        carregarConfigIASincronizada(),
        buscarStatusServidoresIA(),
      ]);
      setConfig(sinc.config);
      setOrigemConfig(sinc.origem);
      setStatusServidor(srv);
      setOllamaTokenLocal(lerTokenTunelOllamaLocal());
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregarTudo();
  }, [carregarTudo]);

  const atualizarVram = useCallback(
    async (urlAlvo?: string, tokenAlvo?: string) => {
      const url = urlAlvo ?? config.ollamaUrl;
      const tok = tokenAlvo ?? ollamaTokenLocal;
      if (config.ollamaApiTipo !== 'ollama') {
        setVramOllama([]);
        return;
      }
      const ps = await listarVramOllama({ url, token: tok });
      if (ps.ok) {
        setVramOllama(ps.itens);
      } else {
        setVramOllama([]);
      }
    },
    [config.ollamaUrl, config.ollamaApiTipo, ollamaTokenLocal]
  );

  async function handleConectarOllama(
    urlOverride?: string,
    apiTipoOverride?: OllamaApiTipo
  ) {
    const urlUsar = urlOverride ?? config.ollamaUrl;
    const apiUsar = apiTipoOverride ?? config.ollamaApiTipo;
    setConectandoOllama(true);
    setOllamaStatus({ conectado: false });

    try {
      const res = await listarModelosOllama({
        url: urlUsar,
        apiTipo: apiUsar,
        token: ollamaTokenLocal,
      });

      if (!res.ok) {
        setOllamaStatus({
          conectado: false,
          latenciaMs: res.latenciaMs,
          erro: res.erro,
          dicaCors: res.dicaCors,
        });
        setModelosOllama([]);
        setVramOllama([]);
        if (res.dicaCors) setMostrarAjudaCors(true);
        onNotify('erro', res.erro || 'Não foi possível conectar ao servidor Ollama local.');
        return;
      }

      setOllamaStatus({ conectado: true, latenciaMs: res.latenciaMs });
      setModelosOllama(res.modelos);

      if (res.modelos.length > 0 && !res.modelos.some((m) => m.id === config.ollamaModelo)) {
        setConfig((prev) => ({
          ...prev,
          ollamaModelo: res.modelos[0].id,
        }));
      }

      if (apiUsar === 'ollama') {
        await atualizarVram(urlUsar, ollamaTokenLocal);
      } else {
        setVramOllama([]);
      }

      onNotify(
        'sucesso',
        `Conectado em ${res.latenciaMs} ms — ${res.modelos.length} modelo(s) disponível(is).`
      );
    } finally {
      setConectandoOllama(false);
    }
  }

  async function handleDescarregarVram(modeloNome: string) {
    setDescarregandoModelo(modeloNome);
    try {
      const ok = await descarregarModeloVramOllama({
        url: config.ollamaUrl,
        modelo: modeloNome,
        token: ollamaTokenLocal,
      });
      if (ok) {
        onNotify('sucesso', `Modelo ${modeloNome} descarregado da memória VRAM.`);
        await atualizarVram();
      } else {
        onNotify('erro', `Não foi possível descarregar ${modeloNome} da VRAM.`);
      }
    } finally {
      setDescarregandoModelo(null);
    }
  }

  async function handleSalvar(salvarNaPlanilha: boolean) {
    if (
      (config.provedorAtivo === 'ollama_local' || config.provedorAtivo === 'openai_compat_local') &&
      !config.ollamaModelo.trim()
    ) {
      onNotify(
        'erro',
        'Informe ou selecione um modelo local antes de ativar o Local Ollama como padrão.'
      );
      return;
    }

    setSalvando(true);
    try {
      const res = await salvarConfigIAPersistente({
        config,
        ollamaTokenLocal,
        salvarNaPlanilha,
        uid: perfil.uid,
        nomeOperador: perfil.nome,
      });
      setConfig(res.config);
      setOrigemConfig(res.salvoNaPlanilha ? 'planilha' : 'local');
      if (res.avisoPlanilha) {
        onNotify('info', res.avisoPlanilha);
      } else if (res.salvoNaPlanilha) {
        onNotify(
          'sucesso',
          'Configuração do motor de IA salva na Planilha (ConfigSistema) e aplicada em todo o SGRH.'
        );
      } else {
        onNotify(
          'sucesso',
          'Configuração do motor de IA salva neste dispositivo e aplicada imediatamente.'
        );
      }
    } finally {
      setSalvando(false);
    }
  }

  async function executarTesteDireto(
    provedor: Exclude<ProvedorIASgrh, 'auto'>,
    modelo: string
  ) {
    const promptLimpo = promptTeste.trim() || PROMPTS_EXEMPLO_SGRH[0].texto;
    setTestandoUnico(true);
    try {
      const res = await testarModeloIA({
        provedor,
        modelo,
        prompt: promptLimpo,
        ollamaUrl: config.ollamaUrl,
        ollamaApiTipo: provedor === 'openai_compat_local' ? 'openai' : config.ollamaApiTipo,
        ollamaToken: ollamaTokenLocal,
        ollamaNumCtx: config.ollamaNumCtx,
        ollamaKeepAlive: config.ollamaKeepAlive,
        ollamaTemperatura: config.ollamaTemperatura,
      });
      setResultadosTeste((prev) => [res, ...prev].slice(0, 12));
      if (res.ok) {
        onNotify(
          'sucesso',
          `Teste concluído (${res.provedorLabel} · ${res.modelo}) em ${res.totalMs} ms.`
        );
        if (provedor === 'ollama_local') {
          void atualizarVram();
        }
      } else {
        onNotify('erro', res.erro || `Falha ao testar ${res.modelo}.`);
      }
    } finally {
      setTestandoUnico(false);
    }
  }

  async function handleTestarAtivo() {
    if (config.provedorAtivo === 'ollama_local' || config.provedorAtivo === 'openai_compat_local') {
      if (!config.ollamaModelo.trim()) {
        onNotify('erro', 'Conecte ao Ollama e selecione um modelo local para testar.');
        return;
      }
      await executarTesteDireto(config.provedorAtivo, config.ollamaModelo.trim());
      return;
    }
    if (config.provedorAtivo === 'nvidia') {
      await executarTesteDireto('nvidia', config.modeloNvidia);
      return;
    }
    if (config.provedorAtivo === 'gemini') {
      await executarTesteDireto('gemini', config.modeloGemini);
      return;
    }
    // Modo 'auto': testa o primário disponível no servidor
    if (statusServidor.nvidiaDisponivel) {
      await executarTesteDireto('nvidia', config.modeloNvidia);
    } else {
      await executarTesteDireto('gemini', config.modeloGemini);
    }
  }

  async function handleCompararModelos() {
    const alvos: Array<{ provedor: Exclude<ProvedorIASgrh, 'auto'>; modelo: string }> = [];

    if (statusServidor.geminiDisponivel) {
      alvos.push({ provedor: 'gemini', modelo: 'gemini-helium' });
      alvos.push({ provedor: 'gemini', modelo: 'gemini-3.5-flash-lite' });
      if (config.modeloGemini === 'gemini-4-hydrogen') {
        alvos.push({ provedor: 'gemini', modelo: 'gemini-4-hydrogen' });
      }
    }
    if (statusServidor.nvidiaDisponivel) {
      alvos.push({ provedor: 'nvidia', modelo: config.modeloNvidia });
    }
    if (config.ollamaModelo.trim()) {
      alvos.push({
        provedor:
          config.provedorAtivo === 'openai_compat_local' || config.ollamaApiTipo === 'openai'
            ? 'openai_compat_local'
            : 'ollama_local',
        modelo: config.ollamaModelo.trim(),
      });
    }

    if (alvos.length === 0) {
      onNotify(
        'info',
        'Nenhum motor disponível para comparação. Conecte o Local Ollama ou verifique os motores do servidor.'
      );
      return;
    }

    setComparandoTodos(true);
    const promptLimpo = promptTeste.trim() || PROMPTS_EXEMPLO_SGRH[0].texto;
    try {
      const resultados = await Promise.all(
        alvos.map((alvo) =>
          testarModeloIA({
            provedor: alvo.provedor,
            modelo: alvo.modelo,
            prompt: promptLimpo,
            ollamaUrl: config.ollamaUrl,
            ollamaApiTipo: alvo.provedor === 'openai_compat_local' ? 'openai' : config.ollamaApiTipo,
            ollamaToken: ollamaTokenLocal,
            ollamaNumCtx: config.ollamaNumCtx,
            ollamaKeepAlive: config.ollamaKeepAlive,
            ollamaTemperatura: config.ollamaTemperatura,
          })
        )
      );
      setResultadosTeste((prev) => [...resultados, ...prev].slice(0, 15));
      const sucessos = resultados.filter((r) => r.ok).length;
      onNotify(
        sucessos > 0 ? 'sucesso' : 'erro',
        `Comparação concluída: ${sucessos} de ${resultados.length} modelo(s) responderam com sucesso.`
      );
    } finally {
      setComparandoTodos(false);
    }
  }

  async function handleAplicarResultadoComoPadrao(res: ResultadoTesteModeloIA) {
    const proximo: ConfiguracaoIASgrh = {
      ...config,
      provedorAtivo: res.provedor,
      ...(res.provedor === 'gemini' ? { modeloGemini: res.modelo } : {}),
      ...(res.provedor === 'nvidia' ? { modeloNvidia: res.modelo } : {}),
      ...(res.provedor === 'ollama_local' || res.provedor === 'openai_compat_local'
        ? { ollamaModelo: res.modelo }
        : {}),
    };
    setConfig(proximo);
    const saved = await salvarConfigIAPersistente({
      config: proximo,
      ollamaTokenLocal,
      salvarNaPlanilha: isAdmin,
      uid: perfil.uid,
      nomeOperador: perfil.nome,
    });
    setConfig(saved.config);
    setOrigemConfig(saved.salvoNaPlanilha ? 'planilha' : 'local');
    onNotify(
      'sucesso',
      `Modelo padrão alterado para ${res.provedorLabel} (${res.modelo}).`
    );
  }

  async function handleCopiarComando(id: string, texto: string) {
    const ok = await copiarTextoPlano(texto);
    if (ok) {
      setCopiadoCmd(id);
      window.setTimeout(() => setCopiadoCmd(null), 1800);
    }
  }

  const resumoAtivo = descreverMotorAtivo(config);

  const PROVEDORES_CARDS: Array<{
    id: ProvedorIASgrh;
    titulo: string;
    subtitulo: string;
    disponivel: boolean;
    badge: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'auto',
      titulo: 'Automático (Servidor)',
      subtitulo: 'Seleciona o motor principal do servidor com contingência automática.',
      disponivel: statusServidor.geminiDisponivel || statusServidor.nvidiaDisponivel,
      badge:
        statusServidor.nvidiaDisponivel || statusServidor.geminiDisponivel ? 'Pronto' : 'Offline',
      icon: Zap,
    },
    {
      id: 'gemini',
      titulo: 'Google Gemini (Servidor)',
      subtitulo: 'Modelos Gemini Helium, Hydrogen e Flash Lite com suporte a prints.',
      disponivel: statusServidor.geminiDisponivel,
      badge: statusServidor.geminiDisponivel ? 'Ativo no servidor' : 'Não habilitado',
      icon: Cloud,
    },
    {
      id: 'nvidia',
      titulo: 'NVIDIA NIM (Servidor)',
      subtitulo: 'Nemotron 3.5, Llama 3.3 70B e Qwen 2.5 via gateway institucional.',
      disponivel: statusServidor.nvidiaDisponivel,
      badge: statusServidor.nvidiaDisponivel ? 'Ativo no servidor' : 'Não habilitado',
      icon: Server,
    },
    {
      id: 'ollama_local',
      titulo: 'Local Ollama / Proxy',
      subtitulo: 'Roda modelos locais (Llama, Qwen, Gemma, DeepSeek) direto da sua máquina.',
      disponivel: true,
      badge: ollamaStatus.conectado
        ? `Conectado (${ollamaStatus.latenciaMs ?? 0} ms)`
        : 'Conexão local',
      icon: Laptop,
    },
  ];

  if (carregando) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-600">
        <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
        Carregando configurações de Inteligência Artificial...
      </div>
    );
  }

  const mostrarPainelLocal =
    config.provedorAtivo === 'ollama_local' || config.provedorAtivo === 'openai_compat_local';

  return (
    <div className="space-y-6">
      {/* Banner Resumo do Motor Ativo */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-blue-900" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Motor de Inteligência Artificial &amp; Local Ollama
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
                Escolha e teste o modelo que dá suporte à <strong>Ajuda IA do SGRH</strong> e aos{' '}
                <strong>Pareceres de Convocação</strong>. O Escudo LGPD Reversível continua ativo
                em todos os provedores.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:items-end gap-1 shrink-0">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">
              Motor ativo no momento
            </span>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-950">
              <CheckCircle2 className="w-4 h-4 text-blue-900 shrink-0" />
              <span>{resumoAtivo.provedorLabel}</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-[11px]">{resumoAtivo.modeloLabel}</span>
            </div>
            <span className="text-[11px] text-slate-500">
              Origem:{' '}
              {origemConfig === 'planilha'
                ? 'Sincronizado com a Planilha (ConfigSistema)'
                : origemConfig === 'local'
                  ? 'Preferência local deste computador'
                  : 'Padrão do sistema'}
            </span>
          </div>
        </div>

        {/* Grade de Seleção do Provedor */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PROVEDORES_CARDS.map((card) => {
            const Icon = card.icon;
            const selecionado =
              card.id === 'ollama_local'
                ? config.provedorAtivo === 'ollama_local' ||
                  config.provedorAtivo === 'openai_compat_local'
                : config.provedorAtivo === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() =>
                  setConfig((prev) => ({
                    ...prev,
                    provedorAtivo:
                      card.id === 'ollama_local'
                        ? prev.ollamaApiTipo === 'openai'
                          ? 'openai_compat_local'
                          : 'ollama_local'
                        : card.id,
                  }))
                }
                aria-pressed={selecionado}
                className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                  selecionado
                    ? 'border-blue-900 bg-blue-50/40 ring-2 ring-blue-900/15'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      selecionado
                        ? 'bg-blue-900 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      card.id === 'ollama_local'
                        ? ollamaStatus.conectado
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                        : card.disponivel
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {card.badge}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">{card.titulo}</p>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{card.subtitulo}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Painel Contextual do Provedor Selecionado */}
        <div className="pt-2">
          {/* 1. GOOGLE GEMINI */}
          {(config.provedorAtivo === 'gemini' || config.provedorAtivo === 'auto') && (
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {config.provedorAtivo === 'auto'
                      ? 'Modelo Gemini preferencial no servidor (Automático / Contingência)'
                      : 'Selecione o modelo Google Gemini'}
                  </h4>
                  <p className="text-xs text-slate-600">
                    Executado no servidor seguro do SGRH com leitura de texto e prints de tela.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Credenciais gerenciadas no servidor
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {statusServidor.modelosGemini.map((m) => {
                  const ativo = config.modeloGemini === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`p-3.5 rounded-lg border bg-white flex flex-col justify-between gap-3 ${
                        ativo ? 'border-blue-900 ring-1 ring-blue-900/20' : 'border-slate-200'
                      }`}
                    >
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="radio"
                          name="modeloGemini"
                          checked={ativo}
                          onChange={() => setConfig((prev) => ({ ...prev, modeloGemini: m.id }))}
                          className="mt-1 accent-blue-900"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-bold text-slate-900">{m.nome}</span>
                            {m.recomendado && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200">
                                Padrão
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 mt-0.5">{m.id}</p>
                          <p className="text-xs text-slate-600 mt-1.5 leading-snug">
                            {m.descricao}
                          </p>
                        </div>
                      </label>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="text-[11px] text-slate-500">Texto + Visão (Prints)</span>
                        <button
                          type="button"
                          disabled={testandoUnico || comparandoTodos}
                          onClick={() => void executarTesteDireto('gemini', m.id)}
                          className="px-2.5 py-1 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Play className="w-3 h-3" />
                          Testar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. NVIDIA NIM */}
          {config.provedorAtivo === 'nvidia' && (
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Selecione o modelo NVIDIA NIM (Servidor)
                  </h4>
                  <p className="text-xs text-slate-600">
                    Gateway OpenAI-compatível executado no servidor SGRH.
                  </p>
                </div>
                {!statusServidor.nvidiaDisponivel && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    NVIDIA NIM não configurado no servidor (usará contingência Gemini)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {statusServidor.modelosNvidia.map((m) => {
                  const ativo = config.modeloNvidia === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`p-3.5 rounded-lg border bg-white flex items-start justify-between gap-3 ${
                        ativo ? 'border-blue-900 ring-1 ring-blue-900/20' : 'border-slate-200'
                      }`}
                    >
                      <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                        <input
                          type="radio"
                          name="modeloNvidia"
                          checked={ativo}
                          onChange={() => setConfig((prev) => ({ ...prev, modeloNvidia: m.id }))}
                          className="mt-1 accent-blue-900"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">{m.nome}</p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">{m.id}</p>
                          <p className="text-xs text-slate-600 mt-1">{m.descricao}</p>
                        </div>
                      </label>
                      <button
                        type="button"
                        disabled={testandoUnico || comparandoTodos}
                        onClick={() => void executarTesteDireto('nvidia', m.id)}
                        className="px-2.5 py-1 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                      >
                        <Play className="w-3 h-3" />
                        Testar
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="pt-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ou informe manualmente um ID de modelo NVIDIA NIM
                </label>
                <input
                  type="text"
                  value={config.modeloNvidia}
                  onChange={(e) => setConfig((prev) => ({ ...prev, modeloNvidia: e.target.value }))}
                  placeholder="Ex.: nvidia/nemotron-3.5-bolt-e4b"
                  className="w-full max-w-lg min-h-[38px] px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {/* 3. LOCAL OLLAMA / PROXY OPENAI-COMPATÍVEL */}
          {mostrarPainelLocal && (
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Conexão com Local Ollama ou Servidor OpenAI-Compatível
                  </h4>
                  <p className="text-xs text-slate-600">
                    Conecta diretamente do seu navegador ao Ollama rodando no seu computador (
                    <span className="font-mono">http://localhost:11434</span>) ou túnel HTTPS
                    (ngrok / Cloudflare Tunnel).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        provedorAtivo: 'ollama_local',
                        ollamaApiTipo: 'ollama',
                        ollamaUrl: 'http://localhost:11434',
                      }))
                    }
                    className="px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-md"
                  >
                    Ollama Local (:11434)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        provedorAtivo: 'openai_compat_local',
                        ollamaApiTipo: 'openai',
                        ollamaUrl: 'http://localhost:8787',
                      }))
                    }
                    className="px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-md"
                  >
                    Proxy Local OpenAI (:8787)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Endereço do servidor (URL)
                  </label>
                  <input
                    type="url"
                    value={config.ollamaUrl}
                    onChange={(e) => setConfig((prev) => ({ ...prev, ollamaUrl: e.target.value }))}
                    placeholder="http://localhost:11434"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Protocolo da API
                  </label>
                  <select
                    value={config.ollamaApiTipo}
                    onChange={(e) => {
                      const novoTipo = e.target.value as OllamaApiTipo;
                      setConfig((prev) => ({
                        ...prev,
                        ollamaApiTipo: novoTipo,
                        provedorAtivo:
                          novoTipo === 'openai' ? 'openai_compat_local' : 'ollama_local',
                      }));
                    }}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="ollama">Ollama Nativo (/api/tags &amp; /api/chat)</option>
                    <option value="openai">OpenAI-Compatível (/v1/models)</option>
                  </select>
                </div>

                <div className="lg:col-span-4 flex items-end">
                  <button
                    type="button"
                    disabled={conectandoOllama}
                    onClick={() => void handleConectarOllama()}
                    className="w-full min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-2"
                  >
                    {conectandoOllama ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    {conectandoOllama ? 'Conectando...' : 'Conectar e Listar Modelos'}
                  </button>
                </div>
              </div>

              {/* Status da Conexão Ollama */}
              {ollamaStatus.erro && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <p className="font-medium">{ollamaStatus.erro}</p>
                  </div>
                </div>
              )}

              {ollamaStatus.conectado && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    Servidor conectado em {ollamaStatus.latenciaMs} ms ({modelosOllama.length}{' '}
                    modelo(s) instalado(s))
                  </span>
                  {config.ollamaApiTipo === 'ollama' && (
                    <button
                      type="button"
                      onClick={() => void atualizarVram()}
                      className="text-xs font-semibold text-emerald-900 hover:underline inline-flex items-center gap-1"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      Atualizar VRAM
                    </button>
                  )}
                </div>
              )}

              {/* Seleção do Modelo Local + Parâmetros */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Modelo Local Selecionado
                  </label>
                  {modelosOllama.length > 0 ? (
                    <select
                      value={config.ollamaModelo}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, ollamaModelo: e.target.value }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                    >
                      {modelosOllama.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nome}
                          {m.parametros ? ` · ${m.parametros}` : ''}
                          {m.tamanhoLabel ? ` (${m.tamanhoLabel})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={config.ollamaModelo}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, ollamaModelo: e.target.value }))
                      }
                      placeholder="Ex.: llama3.2, qwen2.5:7b, gemma3:4b..."
                      className="w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  )}
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Contexto (num_ctx)
                  </label>
                  <select
                    value={config.ollamaNumCtx}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, ollamaNumCtx: Number(e.target.value) }))
                    }
                    className="w-full min-h-[40px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value={4096}>4.096 tokens</option>
                    <option value={8192}>8.192 tokens</option>
                    <option value={16384}>16.384 tokens</option>
                    <option value={32768}>32.768 tokens</option>
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Keep-Alive VRAM
                  </label>
                  <select
                    value={config.ollamaKeepAlive}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        ollamaKeepAlive: e.target.value as OllamaKeepAlive,
                      }))
                    }
                    className="w-full min-h-[40px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="5m">5 min (padrão)</option>
                    <option value="30m">30 min</option>
                    <option value="-1">Manter carregado</option>
                    <option value="0">Descarregar após uso</option>
                  </select>
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Temperatura ({config.ollamaTemperatura.toFixed(2)})
                  </label>
                  <div className="min-h-[40px] px-3 bg-white border border-slate-300 rounded-lg flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.05}
                      value={config.ollamaTemperatura}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          ollamaTemperatura: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-blue-900"
                    />
                  </div>
                </div>
              </div>

              {/* Token Opcional de Túnel + Contingência */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center pt-1">
                <div className="lg:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Token opcional de túnel local / ngrok (guardado apenas neste navegador)
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={ollamaTokenLocal}
                    onChange={(e) => setOllamaTokenLocal(e.target.value)}
                    placeholder="Deixe vazio para Ollama padrão em localhost:11434"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="lg:col-span-6 pt-4 lg:pt-5">
                  <label className="inline-flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={config.fallbackServidorSeOffline}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          fallbackServidorSeOffline: e.target.checked,
                        }))
                      }
                      className="mt-0.5 accent-blue-900"
                    />
                    <span>
                      <strong>Contingência automática:</strong> se o Ollama local estiver desligado
                      ou inacessível, usar o servidor SGRH (Gemini / NIM) automaticamente.
                    </span>
                  </label>
                </div>
              </div>

              {/* Monitor de VRAM (/api/ps) */}
              {vramOllama.length > 0 && (
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-blue-900" />
                      Modelos carregados agora na memória VRAM / RAM ({vramOllama.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => void atualizarVram()}
                      className="text-[11px] font-medium text-blue-900 hover:underline"
                    >
                      Atualizar
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {vramOllama.map((item) => (
                      <div
                        key={item.nome}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                      >
                        <span className="font-mono font-semibold text-slate-900">{item.nome}</span>
                        <span className="text-[11px] text-slate-500">
                          VRAM: {formatarBytesLegivel(item.sizeVramBytes || item.sizeBytes)}
                        </span>
                        <button
                          type="button"
                          disabled={descarregandoModelo === item.nome}
                          onClick={() => void handleDescarregarVram(item.nome)}
                          className="text-[11px] font-semibold text-red-700 hover:text-red-900 inline-flex items-center gap-1 pl-1 border-l border-slate-300"
                        >
                          {descarregandoModelo === item.nome ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Trash2 className="w-3 h-3" />
                          )}
                          Descarregar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Dica de CORS para Local Ollama */}
              <div className="border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setMostrarAjudaCors((v) => !v)}
                  className="text-xs font-semibold text-blue-900 hover:underline inline-flex items-center gap-1.5"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  {mostrarAjudaCors
                    ? 'Ocultar guia de liberação CORS (OLLAMA_ORIGINS)'
                    : 'Como liberar o Local Ollama no Windows / Linux (OLLAMA_ORIGINS=*)'}
                </button>

                {mostrarAjudaCors && (
                  <div className="mt-2.5 p-3.5 rounded-lg bg-white border border-slate-200 space-y-2.5 text-xs text-slate-700">
                    <p>
                      Para que o navegador consiga conversar diretamente com o{' '}
                      <strong>Ollama</strong> rodando em{' '}
                      <span className="font-mono">http://localhost:11434</span>, inicie o Ollama
                      com a variável <span className="font-mono font-semibold">OLLAMA_ORIGINS=*</span>:
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {[
                        { id: 'ps', label: 'Windows PowerShell (sessão)', cmd: COMANDO_CORS_WIN_PS },
                        {
                          id: 'setx',
                          label: 'Windows (permanente + reiniciar Ollama)',
                          cmd: COMANDO_CORS_WIN_SETX,
                        },
                        { id: 'linux', label: 'Linux / macOS', cmd: COMANDO_CORS_LINUX },
                      ].map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-md bg-slate-50 border border-slate-200 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {item.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopiarComando(item.id, item.cmd)}
                              className="text-[11px] text-blue-900 hover:underline inline-flex items-center gap-1"
                            >
                              {copiadoCmd === item.id ? (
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
                          <code className="block font-mono text-[11px] text-slate-900 break-all">
                            {item.cmd}
                          </code>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé de Salvamento */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <p className="text-xs text-slate-500">
            {isAdmin
              ? 'Como Administrador RH, você pode gravar a escolha na Planilha (ConfigSistema) para toda a equipe ou salvar apenas neste computador.'
              : 'Você pode testar e salvar sua preferência de modelo neste computador (inclusive Local Ollama).'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={salvando}
              onClick={() => void handleSalvar(false)}
              className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Laptop className="w-4 h-4 text-slate-600" />
              Salvar só neste computador
            </button>

            {isAdmin && (
              <button
                type="button"
                disabled={salvando}
                onClick={() => void handleSalvar(true)}
                className="min-h-[40px] px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2 disabled:opacity-50"
              >
                {salvando ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Salvar na Planilha e Aplicar
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Laboratório de Teste e Comparação de Modelos */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-start gap-2.5">
            <FlaskConical className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Laboratório de Teste e Comparação de Modelos
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Envie um prompt de teste para verificar latência, velocidade (tok/s) e qualidade da
                resposta em português antes de definir o modelo padrão.
              </p>
            </div>
          </div>

          {resultadosTeste.length > 0 && (
            <button
              type="button"
              onClick={() => setResultadosTeste([])}
              className="text-xs font-medium text-slate-500 hover:text-red-700 inline-flex items-center gap-1 self-start sm:self-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar resultados
            </button>
          )}
        </div>

        {/* Prompts de exemplo rápidos */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Testes prontos:</span>
          {PROMPTS_EXEMPLO_SGRH.map((ex) => (
            <button
              key={ex.titulo}
              type="button"
              onClick={() => setPromptTeste(ex.texto)}
              className="px-2.5 py-1 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
            >
              {ex.titulo}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <textarea
            rows={2}
            value={promptTeste}
            onChange={(e) => setPromptTeste(e.target.value)}
            placeholder="Digite uma pergunta de teste para avaliar os modelos de IA..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testandoUnico || comparandoTodos}
              onClick={() => void handleTestarAtivo()}
              className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-2"
            >
              {testandoUnico ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              {testandoUnico
                ? 'Testando modelo...'
                : `Testar modelo selecionado (${resumoAtivo.provedorLabel})`}
            </button>

            <button
              type="button"
              disabled={testandoUnico || comparandoTodos}
              onClick={() => void handleCompararModelos()}
              className="min-h-[40px] px-4 py-2 text-sm font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-lg inline-flex items-center gap-2"
            >
              {comparandoTodos ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Activity className="w-4 h-4" />
              )}
              {comparandoTodos
                ? 'Comparando modelos...'
                : 'Comparar modelos disponíveis lado a lado'}
            </button>
          </div>
        </div>

        {/* Resultados dos Testes */}
        {resultadosTeste.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold">Provedor / Modelo</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">1º Token</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tempo Total</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Velocidade</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resultadosTeste.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{r.provedorLabel}</div>
                        <div className="font-mono text-[11px] text-slate-500">{r.modelo}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        {r.ok ? (
                          <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                            OK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Erro
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {r.ttftMs ? `${r.ttftMs} ms` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 font-semibold">
                        {r.totalMs} ms
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {r.tokPerSec ? `${r.tokPerSec} tok/s` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {r.ok && (
                          <button
                            type="button"
                            onClick={() => void handleAplicarResultadoComoPadrao(r)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md whitespace-nowrap"
                          >
                            Definir padrão
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Prévia das Respostas */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {resultadosTeste.slice(0, 4).map((r) => (
                <div
                  key={`prev_${r.id}`}
                  className={`p-3.5 rounded-lg border text-xs space-y-2 ${
                    r.ok
                      ? 'bg-slate-50 border-slate-200 text-slate-800'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-black/5 pb-1.5">
                    <span className="font-bold truncate">
                      {r.provedorLabel} · <span className="font-mono font-normal">{r.modelo}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">
                      {r.totalMs} ms{r.tokPerSec ? ` · ${r.tokPerSec} tok/s` : ''}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">
                    {r.ok ? r.resposta : r.erro || 'Sem resposta.'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
