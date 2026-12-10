import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  FileJson,
  FileText,
  Loader2,
  Send,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CATEGORIAS_PMRC_OPCOES,
  LIMITE_PDF_OFFLINE_JSON_BYTES,
  LIMITE_PDF_ONLINE_BYTES,
  TIPOS_DOCUMENTO_SUGERIDOS_PMRC,
  consultarStatusDocsPmrc,
  enviarDocumentoAoDocsPmrc,
  exportarPacoteOfflinePmrcJson,
  formatarTamanhoBytes,
  montarPayloadInicialPmrc,
  obterRegistroEnvioDocsPmrc,
  type CategoriaOrigemPmrc,
  type PmrcBridgeDraftInput,
  type PmrcBridgePayloadV1,
  type RegistroEnvioDocsPmrc,
  type RespostaEnvioDocsPmrc,
  type ResultadoExportacaoOfflinePmrc,
  type StatusIntegracaoDocsPmrc,
  type TipoDocumentoSugeridoPmrc,
} from '../services/docsPmrcBridge.ts';
import { copiarTextoPlano } from '../services/documentEngine.ts';
import { HelpTooltip } from './HelpTooltip.tsx';

interface DocsPmrcBridgeModalProps {
  aberto: boolean;
  draft: PmrcBridgeDraftInput | null;
  onClose: () => void;
  onNotify?: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onEnviadoSucesso?: (resp: RespostaEnvioDocsPmrc, draft: PmrcBridgeDraftInput) => void;
}

export function DocsPmrcBridgeModal({
  aberto,
  draft,
  onClose,
  onNotify,
  onEnviadoSucesso,
}: DocsPmrcBridgeModalProps) {
  const [payload, setPayload] = useState<PmrcBridgePayloadV1 | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [chaveNaoConfigurada, setChaveNaoConfigurada] = useState(false);
  const [resultadoEnvio, setResultadoEnvio] = useState<RespostaEnvioDocsPmrc | null>(null);
  const [envioAnterior, setEnvioAnterior] = useState<RegistroEnvioDocsPmrc | null>(null);
  const [resultadoOffline, setResultadoOffline] = useState<ResultadoExportacaoOfflinePmrc | null>(
    null
  );
  const [statusConexao, setStatusConexao] = useState<StatusIntegracaoDocsPmrc | null>(null);
  const [verificandoStatus, setVerificandoStatus] = useState(false);
  const [copiadoCampo, setCopiadoCampo] = useState<'protocolo' | 'hash' | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (aberto && draft) {
      const inicial = montarPayloadInicialPmrc(draft);
      setPayload(inicial);
      setErroEnvio(null);
      setChaveNaoConfigurada(false);
      setResultadoEnvio(null);
      setResultadoOffline(null);
      setCopiadoCampo(null);
      setEnvioAnterior(obterRegistroEnvioDocsPmrc(inicial.idExterno));

      setVerificandoStatus(true);
      void consultarStatusDocsPmrc()
        .then((st) => {
          if (!cancelled) {
            setStatusConexao(st);
            if (!st.configurado) {
              setChaveNaoConfigurada(true);
            }
          }
        })
        .finally(() => {
          if (!cancelled) setVerificandoStatus(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [aberto, draft]);

  if (!aberto || !draft || !payload) return null;

  const pdfBlob = draft.pdfBlob ?? null;
  const tamanhoPdf = pdfBlob?.size ?? 0;
  const pdfAcimaLimiteOnline = tamanhoPdf > LIMITE_PDF_ONLINE_BYTES;
  const pdfAcimaLimiteOffline = tamanhoPdf > LIMITE_PDF_OFFLINE_JSON_BYTES;

  function atualizarCategoria(novaCat: CategoriaOrigemPmrc) {
    const meta = CATEGORIAS_PMRC_OPCOES.find((c) => c.valor === novaCat);
    setPayload((prev) =>
      prev
        ? {
            ...prev,
            categoriaOrigem: novaCat,
            tipoDocumentoSugerido: meta?.tipoDocumentoSugeridoPadrao || prev.tipoDocumentoSugerido,
            dadosEstruturados: {
              ...prev.dadosEstruturados,
              tipoMovimentacao:
                prev.dadosEstruturados.tipoMovimentacao || meta?.movimentacaoPadrao || '',
              baseLegal: prev.dadosEstruturados.baseLegal || meta?.baseLegalPadrao || '',
            },
          }
        : prev
    );
  }

  async function handleEnviarOnline() {
    if (!payload || !draft) return;
    setEnviando(true);
    setErroEnvio(null);
    setChaveNaoConfigurada(false);
    try {
      const resp = await enviarDocumentoAoDocsPmrc(payload, pdfBlob);
      setResultadoEnvio(resp);
      setEnvioAnterior({
        idExterno: payload.idExterno,
        protocolo: resp.protocolo,
        hashSha256: resp.hashSha256,
        recebidoEm: resp.recebidoEm || resp.enviadoEm,
        status: resp.status || 'RECEBIDO',
        titulo: payload.titulo,
        temPdfOriginal: Boolean(resp.temPdfOriginal ?? resp.pdfAnexado),
      });
      onEnviadoSucesso?.(resp, draft);
      onNotify?.(
        'sucesso',
        `Documento enviado ao Docs PMRC! Protocolo: ${resp.protocolo || 'confirmado'}.`
      );
    } catch (err) {
      const e = err as Error & { code?: string };
      const msg = e instanceof Error ? e.message : 'Erro ao enviar ao Docs PMRC.';
      setErroEnvio(msg);
      if (
        e.code === 'INTEGRACAO_API_KEY_NAO_CONFIGURADA' ||
        e.code === 'INTEGRACAO_API_KEY_DIVERGENTE'
      ) {
        setChaveNaoConfigurada(true);
      }
      onNotify?.('erro', msg);
    } finally {
      setEnviando(false);
    }
  }

  async function handleExportarOffline() {
    if (!payload) return;
    setExportando(true);
    setErroEnvio(null);
    try {
      const res = await exportarPacoteOfflinePmrcJson(payload, pdfBlob);
      setResultadoOffline(res);
      onNotify?.(
        'sucesso',
        `Pacote offline ${res.nomeArquivo} baixado (${
          res.incluiuPdfBase64 ? 'com PDF embutido' : 'somente metadados + texto'
        }).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar pacote .pmrc.json.';
      setErroEnvio(msg);
      onNotify?.('erro', msg);
    } finally {
      setExportando(false);
    }
  }

  async function handleCopiar(valor: string, campo: 'protocolo' | 'hash') {
    const ok = await copiarTextoPlano(valor);
    if (ok) {
      setCopiadoCampo(campo);
      setTimeout(() => setCopiadoCampo(null), 1800);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[92vh] flex flex-col">
        {/* Cabeçalho */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 truncate">
              Integração Docs PMRC — Protocolo PMRC-BRIDGE v1
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Envio autenticado servidor-para-servidor (com PDF anexado) ou exportação offline{' '}
              <span className="font-mono">.pmrc.json</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela Docs PMRC"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo */}
        <div className="overflow-y-auto p-6 space-y-5">
          {/* Status Handshake ao Vivo com Docs PMRC */}
          <div className="border border-slate-200 rounded-lg px-3.5 py-2.5 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {verificandoStatus ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 text-blue-900 animate-spin shrink-0" />
                  <span className="text-slate-600">Verificando conexão com Docs PMRC...</span>
                </>
              ) : statusConexao?.online && statusConexao?.configurado ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="font-medium text-emerald-900">
                    Docs PMRC online ({statusConexao.protocolo || 'PMRC-BRIDGE v1'}) · Chave
                    configurada no servidor
                  </span>
                </>
              ) : statusConexao && !statusConexao.configurado ? (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span className="text-amber-900">
                    <strong>INTEGRACAO_API_KEY</strong> pendente em <em>Settings → Secrets</em>.
                    Você pode usar <strong>Exportar Pacote (.pmrc.json)</strong> agora.
                  </span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="text-slate-700">
                    Docs PMRC indisponível no handshake atual — exportação offline{' '}
                    <span className="font-mono">.pmrc.json</span> pronta para contingência.
                  </span>
                </>
              )}
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              ID: {payload.idExterno.slice(0, 36)}
            </span>
          </div>

          {/* Aviso de Documento Já Enviado (evita duplicidade acidental) */}
          {envioAnterior && !resultadoEnvio && (
            <div className="border border-emerald-200 bg-emerald-50/60 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-emerald-950">
                    Enviado ao Docs PMRC (Prot. {envioAnterior.protocolo})
                  </p>
                  <p className="text-emerald-800 mt-0.5">
                    Recebido em {new Date(envioAnterior.recebidoEm).toLocaleString('pt-BR')} ·
                    SHA-256: <span className="font-mono">{envioAnterior.hashSha256.slice(0, 16)}…</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopiar(envioAnterior.protocolo, 'protocolo')}
                className="px-2.5 py-1 text-xs font-medium text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-100 rounded-md inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                {copiadoCampo === 'protocolo' ? 'Copiado' : 'Copiar protocolo'}
              </button>
            </div>
          )}

          {/* Comprovante de Envio Online (Protocolo + SHA-256) */}
          {resultadoEnvio && (
            <div className="border border-emerald-200 bg-emerald-50/70 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-emerald-950">
                    Documento recebido com sucesso pelo Docs PMRC
                  </p>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Registrado em {new Date(resultadoEnvio.enviadoEm).toLocaleString('pt-BR')} ·{' '}
                    Status: <span className="font-mono font-semibold">{resultadoEnvio.status || 'RECEBIDO'}</span> ·{' '}
                    {resultadoEnvio.pdfAnexado ? 'PDF anexado em base64' : 'Somente texto/metadados'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="bg-white border border-emerald-200 rounded-lg p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">
                      Protocolo Docs PMRC
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopiar(resultadoEnvio.protocolo, 'protocolo')}
                      className="text-xs font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {copiadoCampo === 'protocolo' ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <p className="text-sm font-mono font-bold text-slate-900 mt-1 break-all tabular-nums">
                    {resultadoEnvio.protocolo}
                  </p>
                </div>

                <div className="bg-white border border-emerald-200 rounded-lg p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">Hash SHA-256</span>
                    <button
                      type="button"
                      onClick={() => void handleCopiar(resultadoEnvio.hashSha256, 'hash')}
                      className="text-xs font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {copiadoCampo === 'hash' ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <p className="text-xs font-mono text-slate-800 mt-1 break-all tabular-nums">
                    {resultadoEnvio.hashSha256}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Comprovante de Exportação Offline (.pmrc.json) */}
          {resultadoOffline && (
            <div className="border border-blue-200 bg-blue-50/70 rounded-xl p-4 space-y-2">
              <div className="flex items-start gap-2.5">
                <FileJson className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Pacote offline exportado:{' '}
                    <span className="font-mono">{resultadoOffline.nomeArquivo}</span>
                  </p>
                  <p className="text-xs text-slate-700 mt-0.5">
                    Schema <span className="font-mono font-semibold">PMRC_BRIDGE_V1</span> ·{' '}
                    {resultadoOffline.incluiuPdfBase64
                      ? `PDF embutido (${formatarTamanhoBytes(resultadoOffline.tamanhoPdfBytes)})`
                      : 'PDF omitido (acima de 4 MB ou indisponível) — metadados e texto completo preservados'}
                  </p>
                  <p className="text-xs font-mono text-slate-600 mt-1 break-all">
                    SHA-256: {resultadoOffline.hashSha256}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Erro de Envio */}
          {erroEnvio && (
            <div className="border border-red-200 bg-red-50 rounded-xl p-4 flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div className="text-xs text-red-900 space-y-1">
                <p className="font-semibold">{erroEnvio}</p>
                {chaveNaoConfigurada && (
                  <p className="text-red-800">
                    Você pode importar este documento imediatamente no Docs PMRC usando o botão{' '}
                    <strong>Exportar Pacote (.pmrc.json)</strong> abaixo.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Resumo do PDF Anexado */}
          <div className="border border-slate-200 bg-slate-50/80 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 text-blue-900 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate font-mono">
                  {payload.pdfNomeArquivo}
                </p>
                <p className="text-xs text-slate-600 tabular-nums">
                  {pdfBlob
                    ? `PDF gerado pronto para envio (${formatarTamanhoBytes(tamanhoPdf)} · limite online 8 MB)`
                    : 'Envio estruturado com texto integral (sem PDF binário anexado)'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Origem: SGRH</span>
            </div>
          </div>

          {pdfAcimaLimiteOnline && (
            <p className="text-xs text-red-700 font-medium">
              Atenção: o PDF excede 8 MB e não poderá ser enviado online com anexo binário.
            </p>
          )}
          {!pdfAcimaLimiteOnline && pdfAcimaLimiteOffline && (
            <p className="text-xs text-amber-800">
              Nota: o PDF tem entre 4 MB e 8 MB — será incluído no envio online, mas omitido no
              pacote offline <span className="font-mono">.pmrc.json</span> para manter o arquivo
              leve.
            </p>
          )}

          {/* Metadados PMRC-BRIDGE v1 (revisáveis antes do envio) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                <span>Categoria de Origem (PMRC-BRIDGE v1) *</span>
                <HelpTooltip
                  align="left"
                  title="Categoria PMRC-BRIDGE v1"
                  text="Classifica o ato no Docs PMRC entre as 5 categorias oficiais de RH (Portaria de Pessoal, Certidão de Tempo de Serviço, Declaração Funcional, Concessão de Benefício ou Termo de Posse/Exercício)."
                />
              </label>
              <select
                data-tip="modal-pmrc-categoria"
                value={payload.categoriaOrigem}
                onChange={(e) => atualizarCategoria(e.target.value as CategoriaOrigemPmrc)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CATEGORIAS_PMRC_OPCOES.map((opt) => (
                  <option key={opt.valor} value={opt.valor}>
                    {opt.rotulo} ({opt.valor}) — {opt.descricao}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                <span>Tipo de Documento Sugerido *</span>
                <HelpTooltip
                  align="left"
                  title="Tipo Documental no Docs PMRC"
                  text="Define o modelo de papel timbrado e a fila de classificação adotada pelo sistema central Docs PMRC ao receber o protocolo."
                />
              </label>
              <select
                value={payload.tipoDocumentoSugerido}
                onChange={(e) =>
                  setPayload({
                    ...payload,
                    tipoDocumentoSugerido: e.target.value as TipoDocumentoSugeridoPmrc,
                  })
                }
                className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              >
                {TIPOS_DOCUMENTO_SUGERIDOS_PMRC.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.rotulo}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Número Externo / Data do Documento
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={payload.numeroExterno}
                  onChange={(e) => setPayload({ ...payload, numeroExterno: e.target.value })}
                  placeholder="Ex.: 042/2026"
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="date"
                  value={payload.dataDocumento}
                  onChange={(e) => setPayload({ ...payload, dataDocumento: e.target.value })}
                  className="w-full min-h-[38px] px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Título *</label>
              <input
                type="text"
                value={payload.titulo}
                onChange={(e) => setPayload({ ...payload, titulo: e.target.value })}
                className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assunto Resumido *
              </label>
              <input
                type="text"
                value={payload.assunto}
                onChange={(e) => setPayload({ ...payload, assunto: e.target.value })}
                className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                <span>Processo SEI (NUP)</span>
                <HelpTooltip
                  align="left"
                  title="Processo SEI (NUP)"
                  text="Número Único de Protocolo do processo administrativo no SEI. Permite vincular o documento no Docs PMRC ao mesmo dossiê eletrônico."
                />
              </label>
              <input
                type="text"
                value={payload.processoSei}
                onChange={(e) => setPayload({ ...payload, processoSei: e.target.value })}
                placeholder="Ex.: 000123/2026"
                className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Secretaria</label>
              <input
                type="text"
                value={payload.secretaria}
                onChange={(e) =>
                  setPayload({
                    ...payload,
                    secretaria: e.target.value,
                    dadosEstruturados: {
                      ...payload.dadosEstruturados,
                      lotacao: e.target.value,
                    },
                  })
                }
                className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {/* Servidor Alvo */}
            <div className="sm:col-span-2 border-t border-slate-200 pt-3">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Servidor / Interessado Alvo
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={payload.servidorAlvo.nome}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      servidorAlvo: { ...payload.servidorAlvo, nome: e.target.value },
                    })
                  }
                  placeholder="Nome completo"
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payload.servidorAlvo.matricula}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      servidorAlvo: { ...payload.servidorAlvo, matricula: e.target.value },
                    })
                  }
                  placeholder="Matrícula (se houver)"
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payload.servidorAlvo.cargo}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      servidorAlvo: { ...payload.servidorAlvo, cargo: e.target.value },
                    })
                  }
                  placeholder="Cargo / Função"
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Dados Estruturados */}
            <div className="sm:col-span-2 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-1.5 mb-2">
                <p className="text-xs font-semibold text-slate-700">
                  Dados Estruturados (PMRC-BRIDGE v1)
                </p>
                <HelpTooltip
                  align="left"
                  title="Vínculo, Vigência e Base Legal"
                  text="Informe o vínculo funcional (ex.: Estatutário Efetivo, Comissionado, Estagiário), a vigência (data de início e término dos efeitos do ato) e a base legal (ex.: Estatuto dos Servidores Municipais, Lei 11.788/2008) para indexação oficial no Docs PMRC."
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={payload.dadosEstruturados.tipoMovimentacao}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      dadosEstruturados: {
                        ...payload.dadosEstruturados,
                        tipoMovimentacao: e.target.value,
                      },
                    })
                  }
                  placeholder="Tipo de movimentação"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payload.dadosEstruturados.vigenciaInicio}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      dadosEstruturados: {
                        ...payload.dadosEstruturados,
                        vigenciaInicio: e.target.value,
                      },
                    })
                  }
                  placeholder="Vigência início (DD/MM/AAAA)"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payload.dadosEstruturados.vigenciaFim}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      dadosEstruturados: {
                        ...payload.dadosEstruturados,
                        vigenciaFim: e.target.value,
                      },
                    })
                  }
                  placeholder="Vigência fim (DD/MM/AAAA)"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payload.dadosEstruturados.vinculo}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      dadosEstruturados: {
                        ...payload.dadosEstruturados,
                        vinculo: e.target.value,
                      },
                    })
                  }
                  placeholder="Vínculo (ex.: Estatutário Efetivo)"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payload.dadosEstruturados.simboloCargo || ''}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      dadosEstruturados: {
                        ...payload.dadosEstruturados,
                        simboloCargo: e.target.value,
                      },
                    })
                  }
                  placeholder="Símbolo / Nível (ex.: CC-2)"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payload.dadosEstruturados.beneficio || ''}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      dadosEstruturados: {
                        ...payload.dadosEstruturados,
                        beneficio: e.target.value,
                      },
                    })
                  }
                  placeholder="Benefício (se aplicável)"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={payload.dadosEstruturados.baseLegal}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      dadosEstruturados: {
                        ...payload.dadosEstruturados,
                        baseLegal: e.target.value,
                      },
                    })
                  }
                  placeholder="Base legal"
                  className="sm:col-span-3 w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Rodapé de Ações */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 rounded-b-xl">
          <button
            type="button"
            disabled={exportando}
            onClick={() => void handleExportarOffline()}
            className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
          >
            {exportando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileJson className="w-4 h-4 text-slate-700" />
            )}
            Exportar Pacote (.pmrc.json)
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg"
            >
              Fechar
            </button>
            <button
              type="button"
              data-tip="modal-pmrc-enviar"
              disabled={
                enviando ||
                pdfAcimaLimiteOnline ||
                !payload.titulo.trim() ||
                !payload.assunto.trim()
              }
              onClick={() => void handleEnviarOnline()}
              className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
            >
              {enviando ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {enviando
                ? 'Enviando ao Docs PMRC...'
                : envioAnterior
                  ? 'Reenviar ao Docs PMRC'
                  : 'Enviar ao Docs PMRC'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
