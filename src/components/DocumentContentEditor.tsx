import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  FilePlus2,
  FolderOpen,
  Loader2,
  PenLine,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  Apenado,
  Candidato,
  Estagiario,
  ModeloDocumento,
  ModuloRH,
} from '../types/database.ts';
import type { PmrcFormCustomFields } from '../services/pmrcPdfPrimitives.ts';
import { formatarCPF, formatarDataExtensoPTBR } from '../services/domainRules.ts';

export interface CustomDocumentDraft {
  ativo: boolean;
  origem: 'edicao' | 'novo';
  tipoDocumento: string;
  titulo: string;
  subtitulo: string;
  corpo: string;
  orientacao: 'portrait' | 'landscape';
  incluirAssinatura: boolean;
  assinanteNome: string;
  assinanteCargo: string;
  assinanteMatricula: string;
}

type StarterDocKind = 'memorando' | 'oficio' | 'despacho' | 'declaracao' | 'portaria' | 'em_branco';

interface DocumentContentEditorProps {
  draft: CustomDocumentDraft;
  onChange: (next: CustomDocumentDraft) => void;
  onRestaurarOriginal: () => void;
  onRecarregarDoModeloAtual: () => void;
  modelosSalvos: ModeloDocumento[];
  onSalvarComoModelo: (tituloModelo: string, modulo: ModuloRH) => Promise<void>;
  moduloAtual: ModuloRH;
  custom: PmrcFormCustomFields;
  candidato?: Candidato | null;
  estagiario?: Estagiario | null;
  apenado?: Apenado | null;
}

const STARTERS: Array<{ id: StarterDocKind; label: string }> = [
  { id: 'memorando', label: 'Memorando' },
  { id: 'oficio', label: 'Ofício' },
  { id: 'despacho', label: 'Despacho' },
  { id: 'declaracao', label: 'Declaração' },
  { id: 'portaria', label: 'Portaria / Ato' },
  { id: 'em_branco', label: 'Em branco' },
];

export function DocumentContentEditor({
  draft,
  onChange,
  onRestaurarOriginal,
  onRecarregarDoModeloAtual,
  modelosSalvos,
  onSalvarComoModelo,
  moduloAtual,
  custom,
  candidato,
  estagiario,
  apenado,
}: DocumentContentEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mostrarSalvarModelo, setMostrarSalvarModelo] = useState(false);
  const [nomeNovoModelo, setNomeNovoModelo] = useState('');
  const [salvandoModelo, setSalvandoModelo] = useState(false);

  const registroResumo = (() => {
    if (estagiario) {
      return `${estagiario.nome}, CPF ${formatarCPF(estagiario.cpf)}, estagiário(a) do curso de ${
        estagiario.curso || 'Nível Superior/Médio'
      }, lotado(a) na ${estagiario.secretaria || 'Secretaria Municipal'}`;
    }
    if (apenado) {
      return `${apenado.nome}, CPF ${formatarCPF(apenado.cpf)}, prestador(a) de serviços à comunidade vinculado(a) ao Processo TJ-RJ nº ${
        apenado.processoJudicial
      }`;
    }
    if (candidato) {
      return `${candidato.nome}, CPF ${formatarCPF(candidato.cpf)}, candidato(a) ao cargo de ${
        candidato.cargoNome
      }${candidato.editalCodigo ? ` (Edital ${candidato.editalCodigo})` : ''}`;
    }
    return '[Nome do Servidor / Interessado], CPF [000.000.000-00]';
  })();

  const secretariaPadrao =
    custom.secretariaDestino ||
    estagiario?.secretaria ||
    apenado?.secretariaLotacao ||
    candidato?.secretariaDestino ||
    custom.filtroSecretariaEstagio ||
    'Secretaria Municipal de Administração';

  const seiPadrao = custom.seiNup || candidato?.seiNup || estagiario?.seiNup || apenado?.seiNup || '';
  const numeroAno = custom.numeroDocumento
    ? `${custom.numeroDocumento}/${custom.anoDocumento}`
    : `___/${custom.anoDocumento}`;

  function inserirNoCursor(trecho: string) {
    const el = textareaRef.current;
    if (!el) {
      onChange({
        ...draft,
        ativo: true,
        corpo: draft.corpo ? `${draft.corpo}\n${trecho}` : trecho,
      });
      return;
    }
    const start = el.selectionStart ?? draft.corpo.length;
    const end = el.selectionEnd ?? draft.corpo.length;
    const atualizado = `${draft.corpo.slice(0, start)}${trecho}${draft.corpo.slice(end)}`;
    onChange({ ...draft, ativo: true, corpo: atualizado });
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + trecho.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function aplicarStarter(kind: StarterDocKind) {
    const dataExt = formatarDataExtensoPTBR();
    const refSei = seiPadrao ? `Processo SEI: ${seiPadrao}` : `Ref.: ${secretariaPadrao}`;

    const map: Record<
      StarterDocKind,
      { tipoDocumento: string; titulo: string; subtitulo: string; corpo: string }
    > = {
      memorando: {
        tipoDocumento: 'Memorando',
        titulo: `MEMORANDO Nº ${numeroAno} — DRH/SMA`,
        subtitulo: `${refSei} · Para: ${secretariaPadrao}`,
        corpo: [
          `À ${secretariaPadrao}`,
          `Assunto: Encaminhamento de expediente funcional`,
          '',
          'Prezado(a) Secretário(a),',
          '',
          `Encaminhamos para ciência e providências cabíveis as informações referentes a ${registroResumo}.`,
          '',
          '## Providências solicitadas',
          'Solicitamos manifestação formal no processo administrativo para prosseguimento dos trâmites junto ao Departamento de Recursos Humanos.',
          '',
          'Atenciosamente,',
        ].join('\n'),
      },
      oficio: {
        tipoDocumento: 'Ofício',
        titulo: `OFÍCIO Nº ${numeroAno} — SMA/DRH`,
        subtitulo: refSei,
        corpo: [
          `Rio Claro/RJ, ${dataExt}.`,
          '',
          'Ao(À) Ilmo(a). Sr(a). Destinatário(a),',
          '',
          `Cumprimentando-o(a), vimos pelo presente informar e encaminhar documentação referente a ${registroResumo}.`,
          '',
          'Colocamo-nos à disposição para quaisquer esclarecimentos adicionais que se fizerem necessários.',
          '',
          'Respeitosamente,',
        ].join('\n'),
      },
      despacho: {
        tipoDocumento: 'Despacho',
        titulo: `DESPACHO ADMINISTRATIVO — DRH/SMA`,
        subtitulo: refSei,
        corpo: [
          `## Análise Técnica`,
          `Trata-se de expediente administrativo relativo a ${registroResumo}, oriundo da ${secretariaPadrao}.`,
          '',
          `## Encaminhamento`,
          `Diante da conferência documental realizada pelo Departamento de Recursos Humanos, encaminhe-se o feito à autoridade competente para deliberação e prosseguimento.`,
        ].join('\n'),
      },
      declaracao: {
        tipoDocumento: 'Declaração Funcional',
        titulo: 'DECLARAÇÃO',
        subtitulo: `Departamento de Recursos Humanos · ${refSei}`,
        corpo: [
          `Declaramos, para os devidos fins e a quem interessar possa, que constam nos assentamentos funcionais da Prefeitura Municipal de Rio Claro/RJ os registros referentes a ${registroResumo}.`,
          '',
          'A presente declaração é emitida a pedido da parte interessada para fins administrativos e legais, sendo válida em todo o território nacional.',
        ].join('\n'),
      },
      portaria: {
        tipoDocumento: 'Portaria de Pessoal',
        titulo: `PORTARIA Nº ${numeroAno}`,
        subtitulo: `Dispõe sobre movimentação / ato de pessoal · ${refSei}`,
        corpo: [
          'O PREFEITO MUNICIPAL DE RIO CLARO, Estado do Rio de Janeiro, no uso de suas atribuições legais e constitucionais,',
          '',
          '## RESOLVE:',
          `Art. 1º Formalizar o ato administrativo referente a ${registroResumo}, com lotação na ${secretariaPadrao}.`,
          '',
          'Art. 2º Esta Portaria entra em vigor na data de sua publicação, revogadas as disposições em contrário.',
          '',
          'Registre-se, publique-se e cumpra-se.',
        ].join('\n'),
      },
      em_branco: {
        tipoDocumento: 'Documento Oficial',
        titulo: `DOCUMENTO OFICIAL — ${custom.anoDocumento}`,
        subtitulo: refSei,
        corpo: '',
      },
    };

    const spec = map[kind];
    onChange({
      ...draft,
      ativo: true,
      origem: 'novo',
      tipoDocumento: spec.tipoDocumento,
      titulo: spec.titulo,
      subtitulo: spec.subtitulo,
      corpo: spec.corpo,
      incluirAssinatura: true,
    });
  }

  function carregarModeloSalvo(modeloId: string) {
    if (!modeloId) return;
    const mod = modelosSalvos.find((m) => (m.id || m.codigo) === modeloId);
    if (!mod) return;
    onChange({
      ...draft,
      ativo: true,
      origem: 'novo',
      tipoDocumento: mod.titulo,
      titulo: mod.titulo.toUpperCase(),
      subtitulo: seiPadrao ? `Processo SEI: ${seiPadrao}` : secretariaPadrao,
      corpo: mod.corpoTemplate,
      incluirAssinatura: true,
    });
  }

  async function handleConfirmarSalvarModelo(e: React.FormEvent) {
    e.preventDefault();
    const tituloLimpo = (nomeNovoModelo || draft.titulo).trim();
    if (!tituloLimpo || !draft.corpo.trim()) return;
    setSalvandoModelo(true);
    try {
      await onSalvarComoModelo(tituloLimpo, moduloAtual);
      setNomeNovoModelo('');
      setMostrarSalvarModelo(false);
    } finally {
      setSalvandoModelo(false);
    }
  }

  const contagemPalavras = draft.corpo.trim() ? draft.corpo.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-3">
      {/* Faixa contextual conforme modo (Editar existente vs Novo documento) */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-950">
        <span className="inline-flex items-center gap-1.5 font-medium">
          {draft.origem === 'novo' ? (
            <FilePlus2 className="w-3.5 h-3.5 text-blue-900 shrink-0" />
          ) : (
            <PenLine className="w-3.5 h-3.5 text-blue-900 shrink-0" />
          )}
          {draft.origem === 'novo'
            ? 'Novo documento livre — atualiza o PDF ao vivo e integra com SEI e Docs PMRC.'
            : 'Edição livre ativa — alterações refletem no PDF, HTML SEI, Central e Docs PMRC.'}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          {draft.origem === 'edicao' && (
            <button
              type="button"
              onClick={onRecarregarDoModeloAtual}
              className="font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RefreshCw className="w-3 h-3" />
              Recarregar texto
            </button>
          )}
          <button
            type="button"
            onClick={onRestaurarOriginal}
            className="font-semibold text-slate-700 hover:text-slate-950 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            Voltar ao oficial
          </button>
        </div>
      </div>

      {/* Modelos rápidos & Modelos salvos na planilha (no modo Novo Documento) */}
      {draft.origem === 'novo' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-600 mr-1">Começar de:</span>
            {STARTERS.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => aplicarStarter(st.id)}
                className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-950 text-slate-700 transition-colors whitespace-nowrap"
              >
                {st.label}
              </button>
            ))}
          </div>

          {modelosSalvos.length > 0 && (
            <div className="flex items-center gap-2">
              <FolderOpen className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <select
                defaultValue=""
                onChange={(e) => {
                  carregarModeloSalvo(e.target.value);
                  e.target.value = '';
                }}
                aria-label="Carregar modelo salvo da equipe"
                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="">
                  Carregar modelo salvo pela equipe ({modelosSalvos.length})...
                </option>
                {modelosSalvos.map((m) => (
                  <option key={m.id || m.codigo} value={m.id || m.codigo}>
                    {m.titulo} ({m.modulo})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Cabeçalho editável: Título, Subtítulo e Orientação */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Título do documento
          </label>
          <input
            value={draft.titulo}
            onChange={(e) => onChange({ ...draft, ativo: true, titulo: e.target.value })}
            placeholder="Ex: MEMORANDO Nº 042/2026 — DRH/SMA"
            className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Orientação</label>
          <select
            value={draft.orientacao}
            onChange={(e) =>
              onChange({
                ...draft,
                ativo: true,
                orientacao: e.target.value as 'portrait' | 'landscape',
              })
            }
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
          >
            <option value="portrait">A4 Retrato</option>
            <option value="landscape">A4 Paisagem</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-medium text-slate-600 mb-1">
          Subtítulo / Referência / Assunto
        </label>
        <input
          value={draft.subtitulo}
          onChange={(e) => onChange({ ...draft, ativo: true, subtitulo: e.target.value })}
          placeholder="Ex: Processo SEI-010001/... · Secretaria Municipal de Educação"
          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
        />
      </div>

      {/* Barra de inserção rápida de variáveis/blocos no cursor */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label className="text-[11px] font-medium text-slate-700">
            Conteúdo do documento{' '}
            <span className="text-[10px] font-normal text-slate-500">
              (use <span className="font-mono">## Título</span> para subtítulos em negrito)
            </span>
          </label>
          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
            {contagemPalavras} palavras · {draft.corpo.length} caracteres
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => inserirNoCursor(registroResumo)}
            className="px-2 py-1 text-[10px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-950 text-slate-700 rounded border border-slate-200 whitespace-nowrap"
          >
            + Registro ativo
          </button>
          <button
            type="button"
            onClick={() =>
              inserirNoCursor(seiPadrao ? `Processo SEI nº ${seiPadrao}` : 'Processo SEI nº ________')
            }
            className="px-2 py-1 text-[10px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-950 text-slate-700 rounded border border-slate-200 whitespace-nowrap"
          >
            + Processo SEI
          </button>
          <button
            type="button"
            onClick={() => inserirNoCursor(secretariaPadrao)}
            className="px-2 py-1 text-[10px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-950 text-slate-700 rounded border border-slate-200 whitespace-nowrap"
          >
            + Secretaria
          </button>
          <button
            type="button"
            onClick={() => inserirNoCursor(`Rio Claro/RJ, ${formatarDataExtensoPTBR()}.`)}
            className="px-2 py-1 text-[10px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-950 text-slate-700 rounded border border-slate-200 whitespace-nowrap"
          >
            + Data extenso
          </button>
          <button
            type="button"
            onClick={() => inserirNoCursor('\n## Seção\n')}
            className="px-2 py-1 text-[10px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-950 text-slate-700 rounded border border-slate-200 whitespace-nowrap"
          >
            + Subtítulo
          </button>
          <button
            type="button"
            onClick={() =>
              inserirNoCursor(
                '\nDados tratados nos termos da Lei nº 13.709/2018 (LGPD), exclusivamente para fins de gestão pública municipal.'
              )
            }
            className="px-2 py-1 text-[10px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-950 text-slate-700 rounded border border-slate-200 whitespace-nowrap"
          >
            + Cláusula LGPD
          </button>
        </div>

        <textarea
          ref={textareaRef}
          rows={11}
          value={draft.corpo}
          onChange={(e) => onChange({ ...draft, ativo: true, corpo: e.target.value })}
          placeholder="Edite o texto livremente para corrigir informações, reformular cláusulas ou redigir um novo documento oficial..."
          className="w-full p-3 text-xs leading-relaxed border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 font-sans"
        />
      </div>

      {/* Opções de Assinatura + Salvar como Modelo Reutilizável */}
      <div className="pt-2 border-t border-slate-100 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.incluirAssinatura}
              onChange={(e) =>
                onChange({ ...draft, ativo: true, incluirAssinatura: e.target.checked })
              }
              className="rounded border-slate-300"
            />
            Incluir data por extenso e bloco de assinatura no PDF
          </label>

          <button
            type="button"
            onClick={() => {
              setNomeNovoModelo(draft.titulo);
              setMostrarSalvarModelo((v) => !v);
            }}
            className="text-xs font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            Salvar como modelo
          </button>
        </div>

        {draft.incluirAssinatura && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={draft.assinanteNome}
              onChange={(e) => onChange({ ...draft, ativo: true, assinanteNome: e.target.value })}
              placeholder="Nome do assinante"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <input
              value={draft.assinanteCargo}
              onChange={(e) => onChange({ ...draft, ativo: true, assinanteCargo: e.target.value })}
              placeholder="Cargo / Função"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <input
              value={draft.assinanteMatricula}
              onChange={(e) =>
                onChange({ ...draft, ativo: true, assinanteMatricula: e.target.value })
              }
              placeholder="Matrícula (opcional)"
              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
            />
          </div>
        )}

        {mostrarSalvarModelo && (
          <form
            onSubmit={(e) => void handleConfirmarSalvarModelo(e)}
            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row gap-2"
          >
            <input
              required
              value={nomeNovoModelo}
              onChange={(e) => setNomeNovoModelo(e.target.value)}
              placeholder="Nome do modelo reutilizável (ex.: Memorando Padrão Posse)"
              className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="submit"
                disabled={salvandoModelo || !draft.corpo.trim()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {salvandoModelo && <Loader2 className="w-3 h-3 animate-spin" />}
                Gravar modelo
              </button>
              <button
                type="button"
                onClick={() => setMostrarSalvarModelo(false)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200 rounded-md"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
