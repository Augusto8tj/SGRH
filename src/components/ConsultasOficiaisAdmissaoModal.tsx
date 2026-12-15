import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Candidato } from '../types/database.ts';
import { formatarCPF, formatarDataBR } from '../services/domainRules.ts';
import { registrarConferenciaConsultasAdmissao } from '../services/convocacaoEngine.ts';

function somenteDigitos(valor?: string): string {
  return (valor || '').replace(/\D/g, '');
}

export const URL_RECEITA_CPF =
  'https://servicos.receita.fazenda.gov.br/servicos/cpf/consultasituacao/ConsultaPublica.asp';

export const URL_TCERJ_VINCULOS =
  'https://www.tcerj.tc.br/consulta-processo/AtosDePessoal/VinculosServidor';

type PortalConsultaId = 'receita' | 'tcerj';

interface PortalConfig {
  id: PortalConsultaId;
  nomeCurto: string;
  titulo: string;
  url: string;
  camposUsados: string;
  dicaColagem: string;
}

const PORTAIS_CONSULTA: Record<PortalConsultaId, PortalConfig> = {
  receita: {
    id: 'receita',
    nomeCurto: 'Receita Federal (CPF)',
    titulo: 'Receita Federal — Comprovante de Situação Cadastral no CPF',
    url: URL_RECEITA_CPF,
    camposUsados: 'CPF + Data de Nascimento (dd/mm/aaaa)',
    dicaColagem:
      'Copie o CPF e a Data de Nascimento nos botões acima e cole (Ctrl+V) nos campos do portal da Receita Federal.',
  },
  tcerj: {
    id: 'tcerj',
    nomeCurto: 'TCE-RJ (Vínculos)',
    titulo: 'TCE-RJ — Consulta de Atos de Pessoal / Vínculos de Servidor',
    url: URL_TCERJ_VINCULOS,
    camposUsados: 'CPF ou Nome Completo',
    dicaColagem:
      'Copie o CPF ou o Nome Completo nos botões acima e cole (Ctrl+V) para verificar vínculos públicos ativos no TCE-RJ.',
  },
};

function normalizarDataNascimentoBR(valor?: string): string {
  const bruto = (valor || '').trim();
  if (!bruto) return '';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(bruto)) return bruto;
  const formatada = formatarDataBR(bruto);
  return formatada || bruto;
}

function aplicarMascaraDataBR(valor: string): string {
  const d = somenteDigitos(valor).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export interface ConsultasOficiaisAdmissaoModalProps {
  candidato: Candidato | null;
  onClose: () => void;
  onNotify?: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onSaved?: () => Promise<void> | void;
}

export function ConsultasOficiaisAdmissaoModal({
  candidato,
  onClose,
  onNotify,
  onSaved,
}: ConsultasOficiaisAdmissaoModalProps) {
  const [portalAtivo, setPortalAtivo] = useState<PortalConsultaId>('receita');
  const [mostrarCaixaEmbutida, setMostrarCaixaEmbutida] = useState(true);
  const [iframeKey, setIframeKey] = useState(0);
  const [dataNascManual, setDataNascManual] = useState('');
  const [copiadoCampo, setCopiadoCampo] = useState<string | null>(null);

  // Registro rápido da conferência no histórico do candidato
  const [receitaRegular, setReceitaRegular] = useState(false);
  const [tceConferido, setTceConferido] = useState(false);
  const [obsConferencia, setObsConferencia] = useState('');
  const [salvandoConferencia, setSalvandoConferencia] = useState(false);

  useEffect(() => {
    if (!candidato) return;
    setDataNascManual(normalizarDataNascimentoBR(candidato.dataNascimento));
    setCopiadoCampo(null);
    setReceitaRegular(false);
    setTceConferido(false);
    setObsConferencia('');
    setPortalAtivo('receita');
    setMostrarCaixaEmbutida(true);
    setIframeKey((k) => k + 1);
  }, [candidato]);

  if (!candidato) return null;

  const cpfDigitos = somenteDigitos(candidato.cpf);
  const cpfFormatado = cpfDigitos.length === 11 ? formatarCPF(cpfDigitos) : candidato.cpf || '';
  const dataNascPronta = dataNascManual.trim();
  const portal = PORTAIS_CONSULTA[portalAtivo];

  async function copiarValor(chave: string, texto: string, rotulo: string) {
    const limpo = texto.trim();
    if (!limpo) {
      onNotify?.('info', `${rotulo} não informado para este candidato.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(limpo);
      setCopiadoCampo(chave);
      onNotify?.('sucesso', `${rotulo} copiado — pressione Ctrl+V no campo do portal.`);
      window.setTimeout(() => {
        setCopiadoCampo((atual) => (atual === chave ? null : atual));
      }, 2200);
    } catch {
      onNotify?.('erro', `Não foi possível copiar ${rotulo}. Selecione e copie manualmente.`);
    }
  }

  async function handleSalvarConferencia(e: React.FormEvent) {
    e.preventDefault();
    if (!candidato?.id) return;
    setSalvandoConferencia(true);
    try {
      await registrarConferenciaConsultasAdmissao({
        candidato,
        receitaRegular,
        tceSemVinculoIrregular: tceConferido,
        observacao: obsConferencia,
      });
      onNotify?.(
        'sucesso',
        `Conferência das consultas admissionais registrada no histórico de ${candidato.nome}.`
      );
      setReceitaRegular(false);
      setTceConferido(false);
      setObsConferencia('');
      if (onSaved) await onSaved();
    } catch (err) {
      onNotify?.(
        'erro',
        err instanceof Error ? err.message : 'Erro ao registrar conferência das consultas.'
      );
    } finally {
      setSalvandoConferencia(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Cabeçalho */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-900 shrink-0" />
              <span className="truncate">Consultas Oficiais de Admissão &amp; Posse</span>
            </h3>
            <p className="text-xs text-slate-600 truncate mt-0.5">
              <strong className="text-slate-900">{candidato.nome}</strong> · {candidato.cargoNome}
              {candidato.editalCodigo ? ` · ${candidato.editalCodigo}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar consultas oficiais"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Cópia Rápida (CPF, Nome e Data de Nascimento) */}
        <div className="px-5 py-3.5 bg-blue-50/75 border-b border-blue-200/80 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-blue-950">
              Dados prontos para colar (1 clique + Ctrl+V nos campos do site):
            </p>
            <span className="text-[11px] text-blue-900/80">
              Recomendado para {portal.nomeCurto}: <strong>{portal.camposUsados}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {/* CPF */}
            <div className="bg-white border border-blue-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  CPF do Candidato
                </span>
                <span className="block text-sm font-mono font-bold text-slate-900 truncate tabular-nums">
                  {cpfFormatado || 'Não informado'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={!cpfDigitos}
                  onClick={() => void copiarValor('cpf_dig', cpfDigitos, 'CPF (apenas dígitos)')}
                  title="Copiar somente os 11 dígitos do CPF"
                  className={`min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors disabled:opacity-40 ${
                    copiadoCampo === 'cpf_dig'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-blue-900 hover:bg-blue-800 text-white'
                  }`}
                >
                  {copiadoCampo === 'cpf_dig' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      CPF
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!cpfFormatado}
                  onClick={() => void copiarValor('cpf_fmt', cpfFormatado, 'CPF formatado')}
                  title="Copiar CPF com pontos e traço (000.000.000-00)"
                  className={`min-h-[32px] px-2 py-1 text-[11px] font-medium border rounded-md transition-colors disabled:opacity-40 ${
                    copiadoCampo === 'cpf_fmt'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  {copiadoCampo === 'cpf_fmt' ? 'OK' : '000.000'}
                </button>
              </div>
            </div>

            {/* Nome Completo */}
            <div className="bg-white border border-blue-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Nome Completo
                </span>
                <span
                  className="block text-sm font-semibold text-slate-900 truncate"
                  title={candidato.nome}
                >
                  {candidato.nome}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void copiarValor('nome', candidato.nome, 'Nome completo')}
                className={`min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md shrink-0 transition-colors ${
                  copiadoCampo === 'nome'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-blue-900 hover:bg-blue-800 text-white'
                }`}
              >
                {copiadoCampo === 'nome' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Nome
                  </>
                )}
              </button>
            </div>

            {/* Data de Nascimento */}
            <div className="bg-white border border-blue-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="consulta-data-nasc"
                  className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  Data de Nascimento
                </label>
                <input
                  id="consulta-data-nasc"
                  type="text"
                  value={dataNascManual}
                  onChange={(e) => setDataNascManual(aplicarMascaraDataBR(e.target.value))}
                  placeholder="dd/mm/aaaa"
                  className="w-full text-sm font-mono font-bold text-slate-900 bg-transparent focus:outline-none focus:bg-blue-50/50 rounded px-1 -ml-1 tabular-nums"
                />
              </div>
              <button
                type="button"
                disabled={!dataNascPronta}
                onClick={() =>
                  void copiarValor('nasc', dataNascPronta, 'Data de nascimento')
                }
                className={`min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md shrink-0 transition-colors disabled:opacity-40 ${
                  copiadoCampo === 'nasc'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-blue-900 hover:bg-blue-800 text-white'
                }`}
              >
                {copiadoCampo === 'nasc' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Data
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Corpo rolável: Seleção de Portal + Caixa Embutida + Registro de Conferência */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Abas dos Portais + Abertura em Nova Aba */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 self-start">
              {(['receita', 'tcerj'] as const).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    setPortalAtivo(pid);
                    setIframeKey((k) => k + 1);
                  }}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    portalAtivo === pid
                      ? 'bg-white text-blue-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  {PORTAIS_CONSULTA[pid].nomeCurto}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={URL_RECEITA_CPF}
                target="_blank"
                rel="noopener noreferrer"
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                  portalAtivo === 'receita'
                    ? 'bg-blue-900 hover:bg-blue-800 text-white'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-300'
                }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir Receita Federal (nova aba)
              </a>
              <a
                href={URL_TCERJ_VINCULOS}
                target="_blank"
                rel="noopener noreferrer"
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                  portalAtivo === 'tcerj'
                    ? 'bg-blue-900 hover:bg-blue-800 text-white'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-300'
                }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir TCE-RJ (nova aba)
              </a>
              <button
                type="button"
                onClick={() => setMostrarCaixaEmbutida((v) => !v)}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap"
              >
                {mostrarCaixaEmbutida ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Ocultar caixa
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Mostrar caixa embutida
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Aviso transparente sobre política X-Frame-Options / Captcha de portais governamentais */}
          <div className="rounded-lg bg-amber-50/90 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {portal.titulo} — {portal.dicaColagem}
              </p>
              <p className="text-amber-900/90">
                Por segurança dos portais do governo (cabeçalho <em>X-Frame-Options</em> /
                Captcha), o navegador pode impedir o carregamento dentro da caixa abaixo. Se a
                caixa ficar em branco ou exibir recusa de conexão, clique em{' '}
                <strong>“Abrir em nova aba”</strong> acima e use os botões de cópia rápida para
                colar com <strong>Ctrl+V</strong>.
              </p>
            </div>
          </div>

          {/* Caixa embutida (iframe) */}
          {mostrarCaixaEmbutida && (
            <div className="border border-slate-300 rounded-xl overflow-hidden bg-slate-100">
              <div className="px-3 py-2 bg-slate-200/80 border-b border-slate-300 flex items-center justify-between gap-2 text-[11px] text-slate-700">
                <span className="font-mono truncate">{portal.url}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIframeKey((k) => k + 1)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-white hover:bg-slate-50 border border-slate-300 rounded text-slate-700 font-medium"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Recarregar
                  </button>
                  <a
                    href={portal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-900 hover:bg-blue-800 text-white rounded font-semibold"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Nova aba
                  </a>
                </div>
              </div>
              <iframe
                key={`${portal.id}-${iframeKey}`}
                src={portal.url}
                title={portal.titulo}
                referrerPolicy="no-referrer"
                className="w-full h-[380px] sm:h-[430px] bg-white"
              />
            </div>
          )}

          {/* Registro Rápido da Conferência no Histórico do Candidato */}
          <form
            onSubmit={(e) => void handleSalvarConferencia(e)}
            className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                Registrar resultado da conferência no histórico do candidato (opcional)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-800">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
                <input
                  type="checkbox"
                  checked={receitaRegular}
                  onChange={(e) => setReceitaRegular(e.target.checked)}
                  className="rounded border-slate-300"
                />
                CPF Regular na Receita Federal
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium">
                <input
                  type="checkbox"
                  checked={tceConferido}
                  onChange={(e) => setTceConferido(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Vínculos conferidos no TCE-RJ (sem acúmulo irregular)
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={obsConferencia}
                onChange={(e) => setObsConferencia(e.target.value)}
                placeholder="Observação opcional (ex: CPF Regular em 15/12; TCE-RJ sem vínculo ativo)..."
                className="flex-1 min-h-[36px] px-3 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
              />
              <button
                type="submit"
                disabled={
                  salvandoConferencia ||
                  (!receitaRegular && !tceConferido && !obsConferencia.trim())
                }
                className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                {salvandoConferencia && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Salvar Conferência no Histórico
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
