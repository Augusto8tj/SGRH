import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Mail,
  MessageSquare,
  Phone,
  X,
} from 'lucide-react';
import type { Candidato } from '../types/database.ts';
import { formatarDataBR, hojeISO } from '../services/domainRules.ts';
import { copiarTextoPlano } from '../services/documentEngine.ts';
import {
  carregarParametrosEdital,
  extrairDataHoraDeEventoTexto,
  formatarSituacaoComparecimento,
  gerarEmailConvocacao,
  gerarLinkWhatsapp,
  gerarMensagemWhatsappConvocacao,
  inferirListaOrigemCandidato,
  type ItemLoteConvocacao,
} from '../services/convocacaoEngine.ts';

export interface ComunicacaoCandidatoModalProps {
  candidato: Candidato;
  abaInicial?: 'whatsapp' | 'email';
  dataComparecimentoIso?: string;
  horaComparecimento?: string;
  situacaoTexto?: string;
  secretariaDestino?: string;
  seiNup?: string;
  onClose: () => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  /** Opcional: na aba Histórico e AR, permite registrar a prova de envio em 1 clique */
  onRegistrarProvaCanal?: (canal: 'whatsapp' | 'email') => Promise<void>;
}

export function ComunicacaoCandidatoModal({
  candidato,
  abaInicial = 'whatsapp',
  dataComparecimentoIso,
  horaComparecimento,
  situacaoTexto,
  secretariaDestino,
  seiNup,
  onClose,
  onNotify,
  onRegistrarProvaCanal,
}: ComunicacaoCandidatoModalProps) {
  const [aba, setAba] = useState<'whatsapp' | 'email'>(abaInicial);
  const [registrandoProva, setRegistrandoProva] = useState(false);

  const itemMontado = useMemo<ItemLoteConvocacao>(() => {
    const parsed = extrairDataHoraDeEventoTexto(candidato.eventoComparecimento);
    const dataIso =
      (dataComparecimentoIso && dataComparecimentoIso !== '0000-00-00'
        ? dataComparecimentoIso
        : '') ||
      parsed?.dataIso ||
      hojeISO();
    const hora = horaComparecimento || parsed?.horaHHMM || '09:00';
    const situacao =
      (situacaoTexto || '').trim() ||
      (candidato.eventoComparecimento || '').trim() ||
      formatarSituacaoComparecimento(dataIso, hora);

    return {
      candidato,
      listaUsada: inferirListaOrigemCandidato(candidato),
      dataComparecimentoIso: dataIso,
      horaComparecimento: hora,
      situacaoTexto: situacao,
      secretariaDestino: secretariaDestino || candidato.secretariaDestino || '',
      seiNup: seiNup || candidato.seiNup || candidato.processoSolicitacao || '',
      tipoConvocacao: candidato.tipoConvocacao === 'temporaria' ? 'temporaria' : 'efetiva',
    };
  }, [
    candidato,
    dataComparecimentoIso,
    horaComparecimento,
    situacaoTexto,
    secretariaDestino,
    seiNup,
  ]);

  const editalParams = useMemo(
    () => carregarParametrosEdital(candidato.editalCodigo || ''),
    [candidato.editalCodigo]
  );

  const dataPublicacaoIso = hojeISO();

  const msgWhatsappPadrao = useMemo(
    () => gerarMensagemWhatsappConvocacao(itemMontado, dataPublicacaoIso),
    [itemMontado, dataPublicacaoIso]
  );
  const [msgWhatsappEdit, setMsgWhatsappEdit] = useState<string>(msgWhatsappPadrao);

  const emailPadrao = useMemo(
    () => gerarEmailConvocacao(itemMontado, editalParams, dataPublicacaoIso),
    [itemMontado, editalParams, dataPublicacaoIso]
  );
  const [assuntoEmailEdit, setAssuntoEmailEdit] = useState<string>(emailPadrao.assunto);
  const [corpoEmailEdit, setCorpoEmailEdit] = useState<string>(emailPadrao.corpo);

  const waUrl = useMemo(
    () => gerarLinkWhatsapp(candidato.telefone, msgWhatsappEdit),
    [candidato.telefone, msgWhatsappEdit]
  );

  const mailtoUrl = useMemo(() => {
    const email = (candidato.email || '').trim();
    if (!email || !email.includes('@')) return null;
    return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(assuntoEmailEdit)}&body=${encodeURIComponent(corpoEmailEdit)}`;
  }, [candidato.email, assuntoEmailEdit, corpoEmailEdit]);

  async function handleCopiar(texto: string, rotulo: string) {
    const ok = await copiarTextoPlano(texto);
    if (ok) {
      onNotify('sucesso', `${rotulo} copiado para a área de transferência.`);
    } else {
      onNotify('erro', 'Não foi possível copiar automaticamente. Selecione o texto manualmente.');
    }
  }

  async function handleRegistrarProva(canal: 'whatsapp' | 'email') {
    if (!onRegistrarProvaCanal) return;
    setRegistrandoProva(true);
    try {
      await onRegistrarProvaCanal(canal);
    } finally {
      setRegistrandoProva(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Comunicação com ${candidato.nome}`}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-900">
              Comunicação Oficial de Convocação
            </p>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate mt-0.5">
              {candidato.nome}
            </h3>
            <p className="text-xs text-slate-600 truncate mt-0.5 tabular-nums">
              {candidato.cargoNome}
              {candidato.editalCodigo ? ` · Edital ${candidato.editalCodigo}` : ''}
              {itemMontado.dataComparecimentoIso
                ? ` · Comparec. ${formatarDataBR(itemMontado.dataComparecimentoIso)}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de comunicação"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de contatos + Abas */}
        <div className="px-5 pt-3 pb-2.5 border-b border-slate-100 bg-white space-y-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <strong className="text-slate-800">Telefone/WhatsApp:</strong>{' '}
              {candidato.telefone ? (
                <span className="font-mono text-slate-900">{candidato.telefone}</span>
              ) : (
                <span className="text-amber-700 font-medium">Não cadastrado</span>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-blue-800 shrink-0" />
              <strong className="text-slate-800">E-mail:</strong>{' '}
              {candidato.email ? (
                <span className="font-mono text-slate-900">{candidato.email}</span>
              ) : (
                <span className="text-amber-700 font-medium">Não cadastrado</span>
              )}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setAba('whatsapp')}
              className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${
                aba === 'whatsapp'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/80'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => setAba('email')}
              className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${
                aba === 'email'
                  ? 'bg-blue-900 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/80'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>E-mail</span>
            </button>
          </div>
        </div>

        {/* Conteúdo */}
        <div className="p-5 overflow-y-auto space-y-3 flex-1">
          {aba === 'whatsapp' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Mensagem pronta para WhatsApp (editável antes de enviar)
                </label>
                {msgWhatsappEdit !== msgWhatsappPadrao && (
                  <button
                    type="button"
                    onClick={() => setMsgWhatsappEdit(msgWhatsappPadrao)}
                    className="text-[11px] font-medium text-blue-900 hover:underline"
                  >
                    Restaurar modelo padrão
                  </button>
                )}
              </div>
              <textarea
                rows={12}
                value={msgWhatsappEdit}
                onChange={(e) => setMsgWhatsappEdit(e.target.value)}
                className="w-full px-3 py-2.5 text-xs leading-relaxed font-sans border border-slate-300 rounded-lg bg-slate-50/40 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
              {!waUrl && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  Este candidato não possui telefone válido cadastrado com DDD. Você pode copiar a
                  mensagem abaixo e enviar manualmente ou atualizar o telefone no cadastro do
                  candidato.
                </p>
              )}
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assunto</label>
                <input
                  type="text"
                  value={assuntoEmailEdit}
                  onChange={(e) => setAssuntoEmailEdit(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Corpo do E-mail (editável antes de enviar)
                  </label>
                  {(assuntoEmailEdit !== emailPadrao.assunto ||
                    corpoEmailEdit !== emailPadrao.corpo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setAssuntoEmailEdit(emailPadrao.assunto);
                        setCorpoEmailEdit(emailPadrao.corpo);
                      }}
                      className="text-[11px] font-medium text-blue-900 hover:underline"
                    >
                      Restaurar modelo padrão
                    </button>
                  )}
                </div>
                <textarea
                  rows={11}
                  value={corpoEmailEdit}
                  onChange={(e) => setCorpoEmailEdit(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs leading-relaxed font-sans border border-slate-300 rounded-lg bg-slate-50/40 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                />
              </div>
              {!mailtoUrl && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  Este candidato não possui e-mail cadastrado. Copie o assunto e o texto abaixo ou
                  atualize o e-mail no cadastro do candidato.
                </p>
              )}
            </>
          )}
        </div>

        {/* Rodapé de Ações */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {aba === 'whatsapp' ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopiar(msgWhatsappEdit, 'Mensagem do WhatsApp')}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar mensagem</span>
                </button>
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Abrir no WhatsApp</span>
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </a>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopiar(
                      `Assunto: ${assuntoEmailEdit}\n\n${corpoEmailEdit}`,
                      'Assunto e corpo do E-mail'
                    )
                  }
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar e-mail</span>
                </button>
                {mailtoUrl && (
                  <a
                    href={mailtoUrl}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Abrir no E-mail</span>
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </a>
                )}
              </>
            )}

            {onRegistrarProvaCanal && (
              <button
                type="button"
                disabled={registrandoProva}
                onClick={() => void handleRegistrarProva(aba)}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-900 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50 rounded-lg"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {registrandoProva
                    ? 'Registrando...'
                    : `Registrar prova (${aba === 'whatsapp' ? 'WhatsApp' : 'E-mail'})`}
                </span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
