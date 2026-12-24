import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Loader2,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { getCurrentUser } from '../services/gasApi.ts';
import { copiarTextoPlano } from '../services/documentEngine.ts';
import {
  buscarDadosPublicosTotem,
  lerConfigTotemLocal,
  obterUrlPublicaTotem,
  publicarTotemConcursosNoServidor,
  salvarConfigTotemLocal,
  type TotemConfigPublica,
  type TotemPublicoSnapshot,
} from '../services/totemPublicoService.ts';

interface TotemPublicacaoModalProps {
  aberto: boolean;
  editaisDisponiveis: Array<{ codigo: string; total: number }>;
  onClose: () => void;
  onAbrirPreviewTotem?: () => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

function formatarDataHora(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TotemPublicacaoModal({
  aberto,
  editaisDisponiveis,
  onClose,
  onAbrirPreviewTotem,
  onNotify,
}: TotemPublicacaoModalProps) {
  const [config, setConfig] = useState<TotemConfigPublica>(() => lerConfigTotemLocal());
  const [snapshotAtual, setSnapshotAtual] = useState<TotemPublicoSnapshot | null>(null);
  const [publicado, setPublicado] = useState(false);
  const [carregandoStatus, setCarregandoStatus] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [mostrarGuiaKiosk, setMostrarGuiaKiosk] = useState(false);
  const [copiadoTipo, setCopiadoTipo] = useState<'url' | 'edge' | 'chrome' | null>(null);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);

  const urlPublica = useMemo(() => obterUrlPublicaTotem(), []);
  const comandoEdgeKiosk = `start msedge --kiosk "${urlPublica}" --edge-kiosk-type=fullscreen --no-first-run`;
  const comandoChromeKiosk = `start chrome --kiosk "${urlPublica}" --incognito --no-first-run`;

  useEffect(() => {
    if (!aberto) return;
    setConfig(lerConfigTotemLocal());
    setCarregandoStatus(true);
    void buscarDadosPublicosTotem()
      .then((res) => {
        setPublicado(res.publicado);
        setSnapshotAtual(res.snapshot);
        if (res.snapshot?.config) {
          setConfig((prev) => ({
            ...prev,
            ...res.snapshot?.config,
          }));
        }
      })
      .finally(() => setCarregandoStatus(false));

    QRCode.toDataURL(urlPublica, {
      width: 140,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then(setQrPreviewUrl)
      .catch(() => setQrPreviewUrl(null));
  }, [aberto, urlPublica]);

  if (!aberto) return null;

  const editaisOcultosSet = new Set(config.editaisOcultos);

  function alternarEditalOculto(editalCodigo: string) {
    setConfig((prev) => {
      const jaOculto = prev.editaisOcultos.includes(editalCodigo);
      const editaisOcultos = jaOculto
        ? prev.editaisOcultos.filter((e) => e !== editalCodigo)
        : [...prev.editaisOcultos, editalCodigo];
      return { ...prev, editaisOcultos };
    });
  }

  async function copiar(tipo: 'url' | 'edge' | 'chrome', texto: string) {
    try {
      await copiarTextoPlano(texto);
      setCopiadoTipo(tipo);
      onNotify(
        'sucesso',
        tipo === 'url'
          ? 'Link público do Totem copiado para a área de transferência.'
          : 'Comando Kiosk copiado para a área de transferência.'
      );
      window.setTimeout(() => setCopiadoTipo(null), 2500);
    } catch {
      onNotify('erro', 'Não foi possível copiar o texto automaticamente.');
    }
  }

  async function handlePublicarAgora() {
    if (publicando) return;
    setPublicando(true);
    try {
      salvarConfigTotemLocal(config);
      const operador = getCurrentUser()?.nome || 'Equipe DRH';
      const res = await publicarTotemConcursosNoServidor({
        config,
        nomeOperador: operador,
      });
      onNotify(
        'sucesso',
        `Totem Público atualizado com sucesso: ${res.totalEditais} editais e ${res.totalCandidatos.toLocaleString('pt-BR')} candidatos publicados (blindagem LGPD ativa).`
      );
      const novoStatus = await buscarDadosPublicosTotem();
      setPublicado(novoStatus.publicado);
      setSnapshotAtual(novoStatus.snapshot);
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao publicar dados no Totem Público.'
      );
    } finally {
      setPublicando(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-totem-publico-titulo"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !publicando) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-950 text-white flex items-center justify-center shrink-0">
              <MonitorSmartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="modal-totem-publico-titulo"
                className="text-base sm:text-lg font-bold text-slate-900 truncate"
              >
                Totem Público 49&quot; — Consulta Externa de Concursos
              </h2>
              <p className="text-xs text-slate-600">
                Página externa sem login para o cidadão consultar editais, vagas preenchidas e
                chamamentos.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={publicando}
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Card de Status & Endereço Público */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                {carregandoStatus ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                ) : publicado ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                ) : (
                  <RefreshCw className="w-4 h-4 text-amber-700" />
                )}
                <span className="text-sm font-bold text-slate-900">
                  {carregandoStatus
                    ? 'Verificando status do painel público...'
                    : publicado
                      ? 'Painel público ativo e disponível'
                      : 'Ainda não publicado no servidor'}
                </span>
              </div>

              {publicado && snapshotAtual ? (
                <p className="text-xs text-slate-600 tabular-nums">
                  Última publicação em <strong>{formatarDataHora(snapshotAtual.atualizadoEm)}</strong>
                  {snapshotAtual.publicadoPor ? ` por ${snapshotAtual.publicadoPor}` : ''} ·{' '}
                  <strong>{snapshotAtual.resumoGeral.totalEditais}</strong> editais ·{' '}
                  <strong>{snapshotAtual.resumoGeral.totalAprovados.toLocaleString('pt-BR')}</strong>{' '}
                  classificados ·{' '}
                  <strong>{snapshotAtual.resumoGeral.totalEmpossados}</strong> empossados.
                </p>
              ) : (
                <p className="text-xs text-slate-600">
                  Clique em <strong>Publicar / Atualizar Totem Agora</strong> abaixo para gerar o
                  espelho público protegido pela LGPD.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <code className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 break-all">
                  {urlPublica}
                </code>
                <button
                  type="button"
                  onClick={() => void copiar('url', urlPublica)}
                  className="min-h-[34px] px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiadoTipo === 'url' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar link
                    </>
                  )}
                </button>
                {onAbrirPreviewTotem && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAbrirPreviewTotem();
                    }}
                    className="min-h-[34px] px-3 py-1.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg text-xs font-semibold text-blue-950 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Abrir prévia do Totem
                  </button>
                )}
              </div>
            </div>

            {qrPreviewUrl && (
              <div className="bg-white border border-slate-200 rounded-xl p-2 text-center shrink-0">
                <img
                  src={qrPreviewUrl}
                  alt="QR Code do Totem Público"
                  className="w-24 h-24 object-contain"
                />
                <p className="text-[10px] font-medium text-slate-500 mt-1">QR Code /totem</p>
              </div>
            )}
          </div>

          {/* Blindagem LGPD */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-800 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950 space-y-1 leading-relaxed">
              <p className="font-bold">Blindagem LGPD ativa no servidor</p>
              <p>
                <strong>Exibido no Totem:</strong> Nome completo, Inscrição, Edital, Cargo,
                Classificação (Ampla/Cota/PcD), Nota, Situação atual, Posição na fila, Lote de
                chamamento, Portaria de Nomeação e Decreto de Desistência.
              </p>
              <p>
                <strong>Nunca trafega para o Totem:</strong> CPF completo, RG, telefone, e-mail,
                endereço, nome da mãe, conta bancária, CID, fotos ou observações internas.
              </p>
            </div>
          </div>

          {/* Configurações de Exibição */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Configurações do Painel Público</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Título do Órgão
                </label>
                <input
                  type="text"
                  value={config.tituloOrgao}
                  onChange={(e) => setConfig({ ...config, tituloOrgao: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subtítulo do Painel
                </label>
                <input
                  type="text"
                  value={config.subtituloPainel}
                  onChange={(e) => setConfig({ ...config, subtituloPainel: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mensagem de orientação ao cidadão (rodapé do totem)
              </label>
              <textarea
                rows={2}
                value={config.orientacaoAtendimento}
                onChange={(e) => setConfig({ ...config, orientacaoAtendimento: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.exibirCpfParcial}
                  onChange={(e) => setConfig({ ...config, exibirCpfParcial: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-blue-900"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  <strong>Exibir CPF parcialmente mascarado</strong> (
                  <span className="font-mono">***.123.***-**</span>) para ajudar cidadãos com nomes
                  parecidos (homônimos).
                </span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Limpeza automática por inatividade
                </label>
                <select
                  value={config.tempoInatividadeSeg}
                  onChange={(e) =>
                    setConfig({ ...config, tempoInatividadeSeg: Number(e.target.value) || 90 })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value={45}>45 segundos (alta rotatividade)</option>
                  <option value={60}>60 segundos</option>
                  <option value={90}>90 segundos (recomendado)</option>
                  <option value={120}>2 minutos</option>
                  <option value={180}>3 minutos</option>
                </select>
              </div>
            </div>

            {/* Seleção de editais visíveis */}
            {editaisDisponiveis.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700">
                    Editais visíveis no Totem ({editaisDisponiveis.length - config.editaisOcultos.length}{' '}
                    de {editaisDisponiveis.length})
                  </p>
                  {config.editaisOcultos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfig({ ...config, editaisOcultos: [] })}
                      className="text-xs font-medium text-blue-900 hover:underline"
                    >
                      Exibir todos
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                  {editaisDisponiveis.map((ed) => {
                    const visivel = !editaisOcultosSet.has(ed.codigo);
                    return (
                      <label
                        key={ed.codigo}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          visivel
                            ? 'bg-white border-slate-200 text-slate-800'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={visivel}
                            onChange={() => alternarEditalOculto(ed.codigo)}
                            className="w-4 h-4 accent-blue-900 shrink-0"
                          />
                          <span className="font-medium truncate">{ed.codigo}</span>
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                          {ed.total}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Guia Recolhível de Instalação no Totem 49" (Kiosk) */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setMostrarGuiaKiosk((v) => !v)}
              className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs sm:text-sm font-bold text-slate-800"
            >
              <span className="inline-flex items-center gap-2">
                <Terminal className="w-4 h-4 text-blue-900" />
                Guia de instalação no Totem 49&quot; (Modo Tela Cheia / Kiosk)
              </span>
              {mostrarGuiaKiosk ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {mostrarGuiaKiosk && (
              <div className="p-4 space-y-3 bg-white text-xs text-slate-700 leading-relaxed border-t border-slate-200">
                <ol className="list-decimal list-inside space-y-1.5">
                  <li>
                    No computador do totem, ajuste a tela do Windows para orientação{' '}
                    <strong>Retrato (9:16 — 1080×1920)</strong> e desative o descanso de tela /
                    suspensão de energia.
                  </li>
                  <li>
                    Crie um atalho na pasta de inicialização do Windows (
                    <code className="px-1 py-0.5 bg-slate-100 rounded">Win + R → shell:startup</code>
                    ) com um dos comandos abaixo para abrir em tela cheia sem barra de endereços:
                  </li>
                </ol>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 bg-slate-900 text-slate-100 rounded-lg px-3 py-2 font-mono text-[11px]">
                    <span className="truncate">{comandoEdgeKiosk}</span>
                    <button
                      type="button"
                      onClick={() => void copiar('edge', comandoEdgeKiosk)}
                      className="px-2 py-1 bg-slate-700 hover:bg-slate-600 rounded text-white shrink-0 font-sans font-semibold"
                    >
                      {copiadoTipo === 'edge' ? 'Copiado' : 'Copiar Edge'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-slate-900 text-slate-100 rounded-lg px-3 py-2 font-mono text-[11px]">
                    <span className="truncate">{comandoChromeKiosk}</span>
                    <button
                      type="button"
                      onClick={() => void copiar('chrome', comandoChromeKiosk)}
                      className="px-2 py-1 bg-slate-700 hover:bg-slate-600 rounded text-white shrink-0 font-sans font-semibold"
                    >
                      {copiadoTipo === 'chrome' ? 'Copiado' : 'Copiar Chrome'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Rodapé com Ação Principal */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={publicando}
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
          >
            Fechar
          </button>

          <button
            type="button"
            disabled={publicando}
            onClick={() => void handlePublicarAgora()}
            className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-2 transition-colors"
          >
            {publicando ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Publicando base LGPD...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Publicar / Atualizar Totem Agora</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
