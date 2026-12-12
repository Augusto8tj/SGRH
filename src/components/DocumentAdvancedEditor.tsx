import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckSquare,
  Copy,
  FilePlus2,
  FolderOpen,
  Heading,
  LayoutGrid,
  Palette,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  Scissors,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import type { ModeloDocumento, ModuloRH } from '../types/database.ts';
import {
  PMRC_PALETAS_INSTITUCIONAIS,
  temVisualOverridesAtivos,
  type PmrcFontFamily,
  type PmrcPaletteId,
  type PmrcTargetMode,
  type PmrcTextReplacement,
  type PmrcVisualOverrides,
} from '../services/pmrcPdfPrimitives.ts';
import {
  gerarIdBloco,
  PMRC_STARTERS_LISTA,
  PMRC_VARIAVEIS_DINAMICAS,
  type PmrcCustomBlock,
  type PmrcCustomBlockType,
  type PmrcCustomFormBlueprint,
  type PmrcStarterId,
} from '../services/pmrcCustomFormEngine.ts';

export type AdvancedEditorMode = 'oficial' | 'blocos';

interface DocumentAdvancedEditorProps {
  mode: AdvancedEditorMode;
  onChangeMode: (mode: AdvancedEditorMode) => void;
  onClose: () => void;

  // Modo A: Personalização sem perda no formulário oficial
  tituloFormularioOficial: string;
  textoOriginalOficial: string;
  overrides: PmrcVisualOverrides;
  onChangeOverrides: (next: PmrcVisualOverrides) => void;
  onResetOverrides: () => void;
  onClonarOficialParaBlocos: () => void;
  onSalvarVarianteOficial: (meta: { nome: string; descricao: string; modulo: ModuloRH }) => Promise<void>;

  // Modo B: Construtor avançado de formulários estruturados por blocos
  blueprint: PmrcCustomFormBlueprint;
  onChangeBlueprint: (next: PmrcCustomFormBlueprint) => void;
  onAplicarStarter: (starterId: PmrcStarterId) => void;
  onSalvarFormularioBlocos: (meta: {
    nome: string;
    descricao: string;
    modulo: ModuloRH;
    atualizarId?: string;
  }) => Promise<void>;
  modeloSalvoAtivoId: string | null;
  modelosSalvos: ModeloDocumento[];
  onAbrirModeloSalvo: (modelo: ModeloDocumento) => void;
  onExcluirModeloSalvo?: (modelo: ModeloDocumento) => Promise<void>;
  salvandoModelo: boolean;
}

type OficialSubTab = 'conteudo' | 'cabecalho' | 'estilo' | 'salvar';
type BlocosSubTab = 'blocos' | 'estilo' | 'modelos' | 'salvar';

const MARCAS_DAGUA_RAPIDAS = ['', 'MINUTA', 'CÓPIA CONTROLADA', 'CONFIDENCIAL', 'USO INTERNO'];

const LABELS_BLOCO: Record<PmrcCustomBlockType, string> = {
  secao: 'Faixa de Seção',
  paragrafo: 'Parágrafo / Texto',
  grade_campos: 'Grade de Campos',
  tabela: 'Tabela Institucional',
  checklist: 'Checklist / Conferência',
  quadro_aviso: 'Quadro Legal / Aviso',
  assinaturas: 'Assinaturas & Data',
  quebra_pagina: 'Quebra de Página',
};

export function DocumentAdvancedEditor({
  mode,
  onChangeMode,
  onClose,
  tituloFormularioOficial,
  textoOriginalOficial,
  overrides,
  onChangeOverrides,
  onResetOverrides,
  onClonarOficialParaBlocos,
  onSalvarVarianteOficial,
  blueprint,
  onChangeBlueprint,
  onAplicarStarter,
  onSalvarFormularioBlocos,
  modeloSalvoAtivoId,
  modelosSalvos,
  onAbrirModeloSalvo,
  onExcluirModeloSalvo,
  salvandoModelo,
}: DocumentAdvancedEditorProps) {
  const [abaOficial, setAbaOficial] = useState<OficialSubTab>('conteudo');
  const [abaBlocos, setAbaBlocos] = useState<BlocosSubTab>('blocos');

  // Filtro do extrator de trechos no Modo Oficial
  const [buscaTrecho, setBuscaTrecho] = useState('');

  // Formulário de salvamento (Modo Oficial)
  const [varNome, setVarNome] = useState('');
  const [varDesc, setVarDesc] = useState('');
  const [varModulo, setVarModulo] = useState<ModuloRH>('concursos');

  // Variáveis dinâmicas no Modo Blocos
  const [grupoVar, setGrupoVar] = useState<'candidato' | 'estagio' | 'apenado' | 'expediente'>('candidato');
  const [blocoAtivoId, setBlocoAtivoId] = useState<string | null>(blueprint.blocos[0]?.id ?? null);
  const [confirmExcluirId, setConfirmExcluirId] = useState<string | null>(null);

  const temOverrides = temVisualOverridesAtivos(overrides);
  const substituicoes = overrides.substituicoesTexto || [];

  // Extrai trechos legíveis do documento oficial original para correção em 1 clique
  const trechosExtraidos = useMemo(() => {
    const linhas = (textoOriginalOficial || '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length >= 6);
    const unicos: string[] = [];
    const vistos = new Set<string>();
    for (const l of linhas) {
      if (!vistos.has(l)) {
        vistos.add(l);
        unicos.push(l);
      }
    }
    const q = buscaTrecho.trim().toLowerCase();
    return q ? unicos.filter((u) => u.toLowerCase().includes(q)) : unicos.slice(0, 35);
  }, [textoOriginalOficial, buscaTrecho]);

  function atualizarOverride<K extends keyof PmrcVisualOverrides>(
    campo: K,
    valor: PmrcVisualOverrides[K]
  ) {
    onChangeOverrides({ ...overrides, [campo]: valor });
  }

  function adicionarSubstituicao(deInicial = '', paraInicial = '') {
    const nova: PmrcTextReplacement = {
      id: gerarIdBloco('sub'),
      de: deInicial,
      para: paraInicial || deInicial,
      ativo: true,
    };
    atualizarOverride('substituicoesTexto', [nova, ...substituicoes]);
  }

  function atualizarSubstituicao(id: string, patch: Partial<PmrcTextReplacement>) {
    atualizarOverride(
      'substituicoesTexto',
      substituicoes.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  }

  function removerSubstituicao(id: string) {
    atualizarOverride(
      'substituicoesTexto',
      substituicoes.filter((s) => s.id !== id)
    );
  }

  // Manipulação de blocos no Modo Construtor
  function atualizarBloco(id: string, nextBloco: PmrcCustomBlock) {
    onChangeBlueprint({
      ...blueprint,
      blocos: blueprint.blocos.map((b) => (b.id === id ? nextBloco : b)),
    });
  }

  function moverBloco(index: number, delta: -1 | 1) {
    const destino = index + delta;
    if (destino < 0 || destino >= blueprint.blocos.length) return;
    const copia = [...blueprint.blocos];
    const [item] = copia.splice(index, 1);
    copia.splice(destino, 0, item);
    onChangeBlueprint({ ...blueprint, blocos: copia });
  }

  function duplicarBloco(index: number) {
    const original = blueprint.blocos[index];
    const clone = JSON.parse(JSON.stringify(original)) as PmrcCustomBlock;
    clone.id = gerarIdBloco('blk');
    const copia = [...blueprint.blocos];
    copia.splice(index + 1, 0, clone);
    onChangeBlueprint({ ...blueprint, blocos: copia });
    setBlocoAtivoId(clone.id);
  }

  function removerBloco(id: string) {
    const restantes = blueprint.blocos.filter((b) => b.id !== id);
    onChangeBlueprint({ ...blueprint, blocos: restantes });
    if (blocoAtivoId === id) {
      setBlocoAtivoId(restantes[0]?.id ?? null);
    }
  }

  function adicionarNovoBloco(tipo: PmrcCustomBlockType) {
    let novo: PmrcCustomBlock;
    switch (tipo) {
      case 'secao':
        novo = {
          id: gerarIdBloco('sec'),
          tipo: 'secao',
          titulo: 'NOVA SEÇÃO DO DOCUMENTO',
          estilo: 'faixa',
        };
        break;
      case 'paragrafo':
        novo = {
          id: gerarIdBloco('par'),
          tipo: 'paragrafo',
          texto: 'Digite aqui o texto oficial. Utilize as variáveis dinâmicas acima para preenchimento automático.',
          alinhamento: 'justify',
          recuo: true,
        };
        break;
      case 'grade_campos':
        novo = {
          id: gerarIdBloco('grd'),
          tipo: 'grade_campos',
          titulo: 'DADOS DE IDENTIFICAÇÃO',
          colunas: 2,
          campos: [
            { rotulo: 'Nome Completo', valor: '{{candidato.nome}}' },
            { rotulo: 'CPF', valor: '{{candidato.cpf}}' },
            { rotulo: 'Cargo / Função', valor: '{{candidato.cargo}}' },
            { rotulo: 'Secretaria', valor: '{{secretaria}}' },
          ],
        };
        break;
      case 'tabela':
        novo = {
          id: gerarIdBloco('tbl'),
          tipo: 'tabela',
          titulo: 'QUADRO DEMONSTRATIVO',
          tema: 'striped',
          cabecalhos: ['Item', 'Descrição', 'Referência', 'Situação'],
          linhas: [
            ['01', '{{candidato.nome}}', '{{candidato.cpf_lgpd}}', 'Regular'],
            ['02', 'Item complementar', '—', 'Pendente'],
          ],
        };
        break;
      case 'checklist':
        novo = {
          id: gerarIdBloco('chk'),
          tipo: 'checklist',
          titulo: 'LISTA DE CONFERÊNCIA',
          numeracao: 'alfabetica',
          itens: [
            { texto: 'Documento de identidade (RG) e CPF', marcado: false },
            { texto: 'Comprovante de residência atualizado', marcado: false },
            { texto: 'Declarações oficiais assinadas', marcado: false },
          ],
        };
        break;
      case 'quadro_aviso':
        novo = {
          id: gerarIdBloco('av'),
          tipo: 'quadro_aviso',
          variante: 'informativo',
          titulo: 'OBSERVAÇÃO INSTITUCIONAL',
          texto: 'Insira aqui observações legais, prazos ou instruções de tramitação.',
        };
        break;
      case 'assinaturas':
        novo = {
          id: gerarIdBloco('ass'),
          tipo: 'assinaturas',
          mostrarData: true,
          assinantes: [
            { nome: '{{chefe_rh.nome}}', cargo: '{{chefe_rh.cargo}}' },
          ],
        };
        break;
      case 'quebra_pagina':
      default:
        novo = { id: gerarIdBloco('brk'), tipo: 'quebra_pagina' };
        break;
    }

    onChangeBlueprint({ ...blueprint, blocos: [...blueprint.blocos, novo] });
    setBlocoAtivoId(novo.id);
  }

  function inserirVariavelNoBlocoAtivo(token: string) {
    const alvo =
      blueprint.blocos.find((b) => b.id === blocoAtivoId) ??
      blueprint.blocos.find((b) => b.tipo === 'paragrafo' || b.tipo === 'quadro_aviso');
    if (!alvo) {
      // Se não houver bloco textual, anexa ao subtítulo
      onChangeBlueprint({
        ...blueprint,
        cabecalho: {
          ...blueprint.cabecalho,
          subtitulo: `${blueprint.cabecalho.subtitulo} ${token}`.trim(),
        },
      });
      return;
    }

    if (alvo.tipo === 'paragrafo') {
      atualizarBloco(alvo.id, {
        ...alvo,
        texto: alvo.texto ? `${alvo.texto} ${token}` : token,
      });
    } else if (alvo.tipo === 'quadro_aviso') {
      atualizarBloco(alvo.id, {
        ...alvo,
        texto: alvo.texto ? `${alvo.texto} ${token}` : token,
      });
    } else if (alvo.tipo === 'secao') {
      atualizarBloco(alvo.id, {
        ...alvo,
        titulo: alvo.titulo ? `${alvo.titulo} ${token}` : token,
      });
    } else if (alvo.tipo === 'grade_campos' && alvo.campos.length > 0) {
      const campos = [...alvo.campos];
      const lastIdx = campos.length - 1;
      campos[lastIdx] = {
        ...campos[lastIdx],
        valor: campos[lastIdx].valor ? `${campos[lastIdx].valor} ${token}` : token,
      };
      atualizarBloco(alvo.id, { ...alvo, campos });
    } else if (alvo.tipo === 'checklist' && alvo.itens.length > 0) {
      const itens = [...alvo.itens];
      const lastIdx = itens.length - 1;
      itens[lastIdx] = {
        ...itens[lastIdx],
        texto: `${itens[lastIdx].texto} ${token}`.trim(),
      };
      atualizarBloco(alvo.id, { ...alvo, itens });
    } else if (alvo.tipo === 'assinaturas' && alvo.assinantes.length > 0) {
      const assinantes = [...alvo.assinantes];
      assinantes[0] = {
        ...assinantes[0],
        nome: `${assinantes[0].nome} ${token}`.trim(),
      };
      atualizarBloco(alvo.id, { ...alvo, assinantes });
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Cabeçalho do Editor Avançado */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-blue-900 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao Catálogo e Seletor
          </button>

          <span className="text-[11px] font-medium text-slate-500 truncate">
            Pré-visualização em tempo real à direita
          </span>
        </div>

        {/* Seletor Principal de Modo (Preservar Oficial vs. Novo Formulário por Blocos) */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeMode('oficial')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              mode === 'oficial'
                ? 'bg-white text-blue-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            Personalizar Oficial
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('blocos')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              mode === 'blocos'
                ? 'bg-white text-blue-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
            Construtor / Novo Formulário
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* MODO A: PERSONALIZAÇÃO CIRÚRGICA DO FORMULÁRIO OFICIAL (ZERO PERDA) */}
      {/* =================================================================== */}
      {mode === 'oficial' && (
        <div className="flex flex-col">
          {/* Contexto do formulário preservado */}
          <div className="px-4 py-2.5 bg-blue-50/70 border-b border-blue-100 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-blue-950 truncate">
                {tituloFormularioOficial}
              </p>
              <p className="text-[11px] text-blue-900/80">
                Design, tabelas, quadros e diagramação oficiais preservados integralmente.
              </p>
            </div>
            {temOverrides && (
              <button
                type="button"
                onClick={onResetOverrides}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Restaurar
              </button>
            )}
          </div>

          {/* Sub-abas do Modo Oficial */}
          <div className="px-4 pt-3 pb-2 border-b border-slate-100 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'conteudo', label: 'Correções & Conteúdo', icon: PenLine },
                { id: 'cabecalho', label: 'Cabeçalho & Rodapé', icon: Heading },
                { id: 'estilo', label: 'Estilo & Cores', icon: Palette },
                { id: 'salvar', label: 'Salvar / Clonar', icon: Save },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const ativo = abaOficial === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAbaOficial(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    ativo
                      ? 'bg-blue-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="p-4 space-y-4 max-h-[68vh] overflow-y-auto">
            {/* SUB-ABA 1: CORREÇÕES CIRÚRGICAS & ADITIVO */}
            {abaOficial === 'conteudo' && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">
                        Corrigir ou reformular trechos no PDF oficial
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Clique em um trecho extraído abaixo ou crie uma regra manual. A alteração reflete no PDF, SEI e Docs PMRC sem perder a formatação.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => adicionarSubstituicao('', '')}
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Nova regra
                    </button>
                  </div>

                  {/* Lista de regras ativas */}
                  {substituicoes.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      {substituicoes.map((regra, idx) => (
                        <div
                          key={regra.id}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={regra.ativo}
                                onChange={(e) =>
                                  atualizarSubstituicao(regra.id, { ativo: e.target.checked })
                                }
                                className="rounded border-slate-300 text-blue-900"
                              />
                              Ajuste #{idx + 1}
                            </label>
                            <button
                              type="button"
                              onClick={() => removerSubstituicao(regra.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded"
                              title="Remover ajuste"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Trecho original no formulário
                            </label>
                            <textarea
                              rows={2}
                              value={regra.de}
                              onChange={(e) =>
                                atualizarSubstituicao(regra.id, { de: e.target.value })
                              }
                              placeholder="Cole ou clique num trecho abaixo..."
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-blue-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Substituir por (texto corrigido / reformulado)
                            </label>
                            <textarea
                              rows={2}
                              value={regra.para}
                              onChange={(e) =>
                                atualizarSubstituicao(regra.id, { para: e.target.value })
                              }
                              placeholder="Digite o novo texto..."
                              className="w-full px-2.5 py-1.5 text-xs border border-blue-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-blue-900"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Extrator clicável de trechos reais do documento atual */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Trechos detectados neste documento ({trechosExtraidos.length})
                    </span>
                    <div className="relative w-44">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                      <input
                        value={buscaTrecho}
                        onChange={(e) => setBuscaTrecho(e.target.value)}
                        placeholder="Localizar frase..."
                        className="w-full pl-7 pr-2 py-1 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
                    {trechosExtraidos.map((trecho, i) => (
                      <button
                        key={`${i}-${trecho.slice(0, 20)}`}
                        type="button"
                        onClick={() => adicionarSubstituicao(trecho, trecho)}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50/70 transition-colors flex items-start justify-between gap-2 group"
                      >
                        <span className="text-[11px] text-slate-700 line-clamp-2">{trecho}</span>
                        <span className="text-[10px] font-medium text-blue-900 opacity-70 group-hover:opacity-100 whitespace-nowrap shrink-0">
                          Editar
                        </span>
                      </button>
                    ))}
                    {trechosExtraidos.length === 0 && (
                      <p className="p-3 text-xs text-slate-500 text-center">
                        Nenhum trecho encontrado com esse filtro.
                      </p>
                    )}
                  </div>
                </div>

                {/* Cláusula / Observação institucional complementar */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Cláusula / Observação Complementar (anexo formatado)
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        atualizarOverride(
                          'notaAdicionalCorpo',
                          `${overrides.notaAdicionalCorpo ? `${overrides.notaAdicionalCorpo}\n\n` : ''}Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), os dados constantes neste expediente destinam-se exclusivamente ao registro funcional na Prefeitura Municipal de Rio Claro/RJ.`
                        )
                      }
                      className="text-[11px] font-medium text-blue-900 hover:underline whitespace-nowrap"
                    >
                      + Cláusula LGPD
                    </button>
                  </div>
                  <input
                    value={overrides.notaAdicionalTitulo || ''}
                    onChange={(e) => atualizarOverride('notaAdicionalTitulo', e.target.value)}
                    placeholder="Título do quadro complementar (ex: OBSERVAÇÕES E DESPACHO DRH)"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <textarea
                    rows={3}
                    value={overrides.notaAdicionalCorpo || ''}
                    onChange={(e) => atualizarOverride('notaAdicionalCorpo', e.target.value)}
                    placeholder="Opcional: adicione uma cláusula, ressalva ou despacho formatado em quadro oficial ao final do documento..."
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}

            {/* SUB-ABA 2: CABEÇALHO & RODAPÉ */}
            {abaOficial === 'cabecalho' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Deixe em branco para manter o texto padrão de cada campo do formulário oficial.
                </p>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Título Principal do Documento
                  </label>
                  <input
                    value={overrides.tituloCustom || ''}
                    onChange={(e) => atualizarOverride('tituloCustom', e.target.value)}
                    placeholder={tituloFormularioOficial}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Subtítulo / Referência
                  </label>
                  <input
                    value={overrides.subtituloCustom || ''}
                    onChange={(e) => atualizarOverride('subtituloCustom', e.target.value)}
                    placeholder="Mantém subtítulo automático do formulário"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Etiqueta / Selo Superior Direito
                    </label>
                    <input
                      value={overrides.etiquetaCodigoCustom || ''}
                      onChange={(e) => atualizarOverride('etiquetaCodigoCustom', e.target.value)}
                      placeholder="Ex: DRH • OFÍCIO"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Quadro Foto 3x4 (Drive)
                    </label>
                    <select
                      value={overrides.foto3x4Modo || 'auto'}
                      onChange={(e) =>
                        atualizarOverride(
                          'foto3x4Modo',
                          e.target.value as 'auto' | 'forcar' | 'ocultar'
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="auto">Automático (padrão do modelo)</option>
                      <option value="forcar">Sempre exibir Foto 3x4</option>
                      <option value="ocultar">Ocultar Foto 3x4</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Secretaria / Departamento (linha do cabeçalho)
                  </label>
                  <input
                    value={overrides.departamentoLinhaCustom || ''}
                    onChange={(e) => atualizarOverride('departamentoLinhaCustom', e.target.value)}
                    placeholder="Secretaria Municipal de Administração • Divisão de Recursos Humanos"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Nota Personalizada no Rodapé
                  </label>
                  <input
                    value={overrides.rodapeNotaCustom || ''}
                    onChange={(e) => atualizarOverride('rodapeNotaCustom', e.target.value)}
                    placeholder="Ex: Processo Admissional 2026 — Uso Oficial DRH"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="pt-2 flex flex-wrap gap-4 border-t border-slate-100">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(overrides.ocultarBrasao)}
                      onChange={(e) => atualizarOverride('ocultarBrasao', e.target.checked)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Ocultar Brasão PMRC
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(overrides.ocultarBarraTopo)}
                      onChange={(e) => atualizarOverride('ocultarBarraTopo', e.target.checked)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Ocultar barra colorida no topo
                  </label>
                </div>
              </div>
            )}

            {/* SUB-ABA 3: ESTILO VISUAL */}
            {abaOficial === 'estilo' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-2">
                    Paleta Institucional do PDF
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PMRC_PALETAS_INSTITUCIONAIS.map((pal) => {
                      const selecionada = (overrides.paletaCor || 'navy') === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => atualizarOverride('paletaCor', pal.id)}
                          className={`px-3 py-2 rounded-lg border text-left flex items-center gap-2.5 transition-colors ${
                            selecionada
                              ? 'border-blue-900 bg-blue-50/60 text-slate-950'
                              : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-sm shrink-0 border border-black/10"
                            style={{ backgroundColor: pal.hex }}
                          />
                          <span className="text-xs font-medium truncate">{pal.nome}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-2">
                    Família Tipográfica Oficial
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'helvetica', label: 'Helvetica (Padrão)' },
                        { id: 'times', label: 'Times (Clássica)' },
                        { id: 'courier', label: 'Courier (Técnica)' },
                      ] as Array<{ id: PmrcFontFamily; label: string }>
                    ).map((f) => {
                      const ativa = (overrides.fonteFamilia || 'helvetica') === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => atualizarOverride('fonteFamilia', f.id)}
                          className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                            ativa
                              ? 'bg-blue-900 text-white border-blue-900'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <label className="block text-xs font-semibold text-slate-800">
                    Marca d&apos;água Diagonal (opcional)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {MARCAS_DAGUA_RAPIDAS.map((m) => {
                      const ativa = (overrides.marcaDagua || '') === m;
                      return (
                        <button
                          key={m || 'nenhuma'}
                          type="button"
                          onClick={() => atualizarOverride('marcaDagua', m)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border ${
                            ativa
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {m || 'Sem marca'}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    value={overrides.marcaDagua || ''}
                    onChange={(e) => atualizarOverride('marcaDagua', e.target.value)}
                    placeholder="Ou digite um texto personalizado..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(overrides.bordaPagina)}
                      onChange={(e) => atualizarOverride('bordaPagina', e.target.checked)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Aplicar moldura institucional fina ao redor de todas as páginas
                  </label>
                </div>
              </div>
            )}

            {/* SUB-ABA 4: SALVAR VARIANTE OU CLONAR PARA BLOCOS */}
            {abaOficial === 'salvar' && (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Salvar como Variante Reutilizável (preserva o layout oficial)
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    Salva todas as suas correções de texto, cores, cabeçalho e aditivos na aba{' '}
                    <strong>Meus Formulários</strong> para reutilizar com qualquer candidato, estagiário ou apenado.
                  </p>
                  <input
                    value={varNome}
                    onChange={(e) => setVarNome(e.target.value)}
                    placeholder={`Ex: ${tituloFormularioOficial} — Versão 2026`}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={varDesc}
                      onChange={(e) => setVarDesc(e.target.value)}
                      placeholder="Descrição curta (opcional)"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <select
                      value={varModulo}
                      onChange={(e) => setVarModulo(e.target.value as ModuloRH)}
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="concursos">Módulo: Concursos / Pessoal</option>
                      <option value="estagios">Módulo: Estágios (CIEE)</option>
                      <option value="apenados">Módulo: Serviços Comunitários</option>
                      <option value="geral">Módulo: Geral / Expedientes</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={salvandoModelo}
                    onClick={() =>
                      void onSalvarVarianteOficial({
                        nome: varNome.trim() || `${tituloFormularioOficial} (Personalizado)`,
                        descricao: varDesc.trim() || `Variante personalizada de ${tituloFormularioOficial}`,
                        modulo: varModulo,
                      })
                    }
                    className="w-full px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {salvandoModelo ? 'Salvando na planilha...' : 'Salvar em Meus Formulários'}
                  </button>
                </div>

                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Precisa reorganizar seções, adicionar tabelas ou alterar a estrutura inteira?
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    Converta este documento em um <strong>Formulário Editável por Blocos</strong> mantendo o padrão visual da PMRC (cabeçalho, Brasão, tabelas, checklists e assinaturas).
                  </p>
                  <button
                    type="button"
                    onClick={onClonarOficialParaBlocos}
                    className="w-full px-4 py-2 text-xs font-semibold text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center justify-center gap-1.5"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Clonar como Formulário Editável por Blocos
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODO B: CONSTRUTOR AVANÇADO DE FORMULÁRIOS ESTRUTURADOS (PMRC)      */}
      {/* =================================================================== */}
      {mode === 'blocos' && (
        <div className="flex flex-col">
          {/* Sub-abas do Construtor */}
          <div className="px-4 pt-3 pb-2 border-b border-slate-100 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'blocos', label: `Blocos (${blueprint.blocos.length})`, icon: LayoutGrid },
                { id: 'estilo', label: 'Cabeçalho & Estilo', icon: Palette },
                { id: 'modelos', label: 'Modelos Prontos', icon: FolderOpen },
                { id: 'salvar', label: 'Salvar Formulário', icon: Save },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const ativo = abaBlocos === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAbaBlocos(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    ativo
                      ? 'bg-blue-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="p-4 space-y-4 max-h-[68vh] overflow-y-auto">
            {/* SUB-ABA 1: EDITOR DE BLOCOS VISUAIS */}
            {abaBlocos === 'blocos' && (
              <>
                {/* Barra de Variáveis Dinâmicas Vivas */}
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-800">
                      Inserir variável dinâmica no bloco selecionado
                    </span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'candidato', label: 'Candidato' },
                          { id: 'estagio', label: 'Estágio' },
                          { id: 'apenado', label: 'PSC' },
                          { id: 'expediente', label: 'SEI / RH' },
                        ] as const
                      ).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setGrupoVar(g.id)}
                          className={`px-2 py-0.5 text-[10px] font-medium rounded ${
                            grupoVar === g.id
                              ? 'bg-blue-900 text-white'
                              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {PMRC_VARIAVEIS_DINAMICAS.filter((v) => v.grupo === grupoVar).map((v) => (
                      <button
                        key={v.token}
                        type="button"
                        onClick={() => inserirVariavelNoBlocoAtivo(v.token)}
                        title={`Inserir ${v.token}`}
                        className="px-2 py-1 text-[11px] text-blue-950 bg-white hover:bg-blue-50 border border-slate-200 rounded-md transition-colors"
                      >
                        + {v.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lista de Blocos Editáveis */}
                <div className="space-y-2.5">
                  {blueprint.blocos.map((bloco, index) => {
                    const selecionado = blocoAtivoId === bloco.id;
                    return (
                      <div
                        key={bloco.id}
                        onClick={() => setBlocoAtivoId(bloco.id)}
                        className={`rounded-lg border transition-colors ${
                          selecionado
                            ? 'border-blue-400 bg-white ring-1 ring-blue-100'
                            : 'border-slate-200 bg-slate-50/60 hover:bg-white'
                        }`}
                      >
                        {/* Cabeçalho do Bloco */}
                        <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-800 tabular-nums">
                            {index + 1}. {LABELS_BLOCO[bloco.tipo]}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                moverBloco(index, -1);
                              }}
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded"
                              title="Mover para cima"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={index === blueprint.blocos.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                moverBloco(index, 1);
                              }}
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded"
                              title="Mover para baixo"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                duplicarBloco(index);
                              }}
                              className="p-1 text-slate-500 hover:text-blue-900 rounded"
                              title="Duplicar bloco"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removerBloco(bloco.id);
                              }}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded"
                              title="Remover bloco"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Conteúdo específico de cada tipo de bloco */}
                        <div className="p-3 space-y-2">
                          {bloco.tipo === 'secao' && (
                            <div className="grid grid-cols-3 gap-2">
                              <input
                                value={bloco.titulo}
                                onChange={(e) =>
                                  atualizarBloco(bloco.id, { ...bloco, titulo: e.target.value })
                                }
                                placeholder="Título da seção"
                                className="col-span-2 px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md"
                              />
                              <select
                                value={bloco.estilo}
                                onChange={(e) =>
                                  atualizarBloco(bloco.id, {
                                    ...bloco,
                                    estilo: e.target.value as 'faixa' | 'linha',
                                  })
                                }
                                className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                              >
                                <option value="faixa">Faixa colorida</option>
                                <option value="linha">Linha divisória</option>
                              </select>
                            </div>
                          )}

                          {bloco.tipo === 'paragrafo' && (
                            <>
                              <textarea
                                rows={3}
                                value={bloco.texto}
                                onChange={(e) =>
                                  atualizarBloco(bloco.id, { ...bloco, texto: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                              />
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <select
                                  value={bloco.alinhamento}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      alinhamento: e.target.value as
                                        | 'justify'
                                        | 'left'
                                        | 'center'
                                        | 'right',
                                    })
                                  }
                                  className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                                >
                                  <option value="justify">Justificado</option>
                                  <option value="left">Esquerda</option>
                                  <option value="center">Centralizado</option>
                                  <option value="right">Direita</option>
                                </select>
                                <select
                                  value={bloco.tamanhoFonte ?? 10}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      tamanhoFonte: Number(e.target.value),
                                    })
                                  }
                                  className="px-2 py-1 border border-slate-300 rounded bg-white text-xs font-mono"
                                >
                                  <option value={8.5}>8.5 pt</option>
                                  <option value={9.5}>9.5 pt</option>
                                  <option value={10}>10 pt</option>
                                  <option value={11}>11 pt</option>
                                  <option value={12}>12 pt</option>
                                </select>
                                <label className="inline-flex items-center gap-1 cursor-pointer text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(bloco.negrito)}
                                    onChange={(e) =>
                                      atualizarBloco(bloco.id, { ...bloco, negrito: e.target.checked })
                                    }
                                  />
                                  Negrito
                                </label>
                                <label className="inline-flex items-center gap-1 cursor-pointer text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(bloco.italico)}
                                    onChange={(e) =>
                                      atualizarBloco(bloco.id, { ...bloco, italico: e.target.checked })
                                    }
                                  />
                                  Itálico
                                </label>
                                <label className="inline-flex items-center gap-1 cursor-pointer text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(bloco.recuo)}
                                    onChange={(e) =>
                                      atualizarBloco(bloco.id, { ...bloco, recuo: e.target.checked })
                                    }
                                  />
                                  Recuo
                                </label>
                              </div>
                            </>
                          )}

                          {bloco.tipo === 'grade_campos' && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-3 gap-2">
                                <input
                                  value={bloco.titulo || ''}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, { ...bloco, titulo: e.target.value })
                                  }
                                  placeholder="Título da ficha (opcional)"
                                  className="col-span-2 px-2 py-1 text-xs border border-slate-300 rounded"
                                />
                                <select
                                  value={bloco.colunas}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      colunas: Number(e.target.value) as 1 | 2 | 3,
                                    })
                                  }
                                  className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                >
                                  <option value={1}>1 coluna</option>
                                  <option value={2}>2 colunas</option>
                                  <option value={3}>3 colunas</option>
                                </select>
                              </div>
                              <div className="space-y-1.5">
                                {bloco.campos.map((campo, cIdx) => (
                                  <div key={cIdx} className="grid grid-cols-12 gap-1.5 items-center">
                                    <input
                                      value={campo.rotulo}
                                      onChange={(e) => {
                                        const campos = [...bloco.campos];
                                        campos[cIdx] = { ...campos[cIdx], rotulo: e.target.value };
                                        atualizarBloco(bloco.id, { ...bloco, campos });
                                      }}
                                      placeholder="Rótulo"
                                      className="col-span-4 px-2 py-1 text-xs border border-slate-300 rounded"
                                    />
                                    <input
                                      value={campo.valor}
                                      onChange={(e) => {
                                        const campos = [...bloco.campos];
                                        campos[cIdx] = { ...campos[cIdx], valor: e.target.value };
                                        atualizarBloco(bloco.id, { ...bloco, campos });
                                      }}
                                      placeholder="Valor ou {{variavel}}"
                                      className="col-span-7 px-2 py-1 text-xs border border-slate-300 rounded"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        atualizarBloco(bloco.id, {
                                          ...bloco,
                                          campos: bloco.campos.filter((_, i) => i !== cIdx),
                                        })
                                      }
                                      className="col-span-1 p-1 text-slate-400 hover:text-rose-600"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  atualizarBloco(bloco.id, {
                                    ...bloco,
                                    campos: [...bloco.campos, { rotulo: 'Novo Campo', valor: '' }],
                                  })
                                }
                                className="text-[11px] font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
                              >
                                <Plus className="w-3 h-3" /> Adicionar campo
                              </button>
                            </div>
                          )}

                          {bloco.tipo === 'tabela' && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-3 gap-2">
                                <input
                                  value={bloco.titulo || ''}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, { ...bloco, titulo: e.target.value })
                                  }
                                  placeholder="Título da tabela (opcional)"
                                  className="col-span-2 px-2 py-1 text-xs border border-slate-300 rounded"
                                />
                                <select
                                  value={bloco.tema}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      tema: e.target.value as 'striped' | 'grid' | 'plain',
                                    })
                                  }
                                  className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                >
                                  <option value="striped">Listrada</option>
                                  <option value="grid">Grade completa</option>
                                  <option value="plain">Limpa</option>
                                </select>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-xs border-collapse">
                                  <thead>
                                    <tr>
                                      {bloco.cabecalhos.map((h, colIdx) => (
                                        <th key={colIdx} className="p-1">
                                          <input
                                            value={h}
                                            onChange={(e) => {
                                              const cabecalhos = [...bloco.cabecalhos];
                                              cabecalhos[colIdx] = e.target.value;
                                              atualizarBloco(bloco.id, { ...bloco, cabecalhos });
                                            }}
                                            className="w-full px-1.5 py-1 text-[11px] font-semibold bg-blue-50 border border-blue-200 rounded"
                                          />
                                        </th>
                                      ))}
                                      <th className="w-6" />
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {bloco.linhas.map((linha, rIdx) => (
                                      <tr key={rIdx}>
                                        {bloco.cabecalhos.map((_, colIdx) => (
                                          <td key={colIdx} className="p-1">
                                            <input
                                              value={linha[colIdx] || ''}
                                              onChange={(e) => {
                                                const linhas = bloco.linhas.map((r) => [...r]);
                                                linhas[rIdx][colIdx] = e.target.value;
                                                atualizarBloco(bloco.id, { ...bloco, linhas });
                                              }}
                                              className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded"
                                            />
                                          </td>
                                        ))}
                                        <td className="p-1">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              atualizarBloco(bloco.id, {
                                                ...bloco,
                                                linhas: bloco.linhas.filter((_, i) => i !== rIdx),
                                              })
                                            }
                                            className="text-slate-400 hover:text-rose-600"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      linhas: [...bloco.linhas, bloco.cabecalhos.map(() => '')],
                                    })
                                  }
                                  className="font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" /> Linha
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      cabecalhos: [
                                        ...bloco.cabecalhos,
                                        `Col ${bloco.cabecalhos.length + 1}`,
                                      ],
                                      linhas: bloco.linhas.map((r) => [...r, '']),
                                    })
                                  }
                                  className="font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" /> Coluna
                                </button>
                                {bloco.cabecalhos.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      atualizarBloco(bloco.id, {
                                        ...bloco,
                                        cabecalhos: bloco.cabecalhos.slice(0, -1),
                                        linhas: bloco.linhas.map((r) => r.slice(0, -1)),
                                      })
                                    }
                                    className="font-medium text-rose-700 hover:underline"
                                  >
                                    Remover última coluna
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {bloco.tipo === 'checklist' && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-3 gap-2">
                                <input
                                  value={bloco.titulo || ''}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, { ...bloco, titulo: e.target.value })
                                  }
                                  placeholder="Título da lista"
                                  className="col-span-2 px-2 py-1 text-xs border border-slate-300 rounded"
                                />
                                <select
                                  value={bloco.numeracao}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      numeracao: e.target.value as
                                        | 'alfabetica'
                                        | 'numerica'
                                        | 'caixa',
                                    })
                                  }
                                  className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                >
                                  <option value="alfabetica">a) b) c)</option>
                                  <option value="numerica">01. 02.</option>
                                  <option value="caixa">Somente caixa</option>
                                </select>
                              </div>
                              <div className="space-y-1.5">
                                {bloco.itens.map((item, iIdx) => (
                                  <div key={iIdx} className="flex items-center gap-1.5">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(item.marcado)}
                                      onChange={(e) => {
                                        const itens = [...bloco.itens];
                                        itens[iIdx] = { ...itens[iIdx], marcado: e.target.checked };
                                        atualizarBloco(bloco.id, { ...bloco, itens });
                                      }}
                                      title="Pré-marcar com X"
                                    />
                                    <input
                                      value={item.texto}
                                      onChange={(e) => {
                                        const itens = [...bloco.itens];
                                        itens[iIdx] = { ...itens[iIdx], texto: e.target.value };
                                        atualizarBloco(bloco.id, { ...bloco, itens });
                                      }}
                                      className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        atualizarBloco(bloco.id, {
                                          ...bloco,
                                          itens: bloco.itens.filter((_, i) => i !== iIdx),
                                        })
                                      }
                                      className="p-1 text-slate-400 hover:text-rose-600"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  atualizarBloco(bloco.id, {
                                    ...bloco,
                                    itens: [...bloco.itens, { texto: 'Novo item de conferência', marcado: false }],
                                  })
                                }
                                className="text-[11px] font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
                              >
                                <Plus className="w-3 h-3" /> Adicionar item
                              </button>
                            </div>
                          )}

                          {bloco.tipo === 'quadro_aviso' && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-2 gap-2">
                                <select
                                  value={bloco.variante}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      variante: e.target.value as
                                        | 'informativo'
                                        | 'art299'
                                        | 'lgpd'
                                        | 'neutro',
                                    })
                                  }
                                  className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                >
                                  <option value="informativo">Informativo (Azul PMRC)</option>
                                  <option value="art299">Alerta Penal / Art. 299 CP</option>
                                  <option value="lgpd">Autorização LGPD Oficial</option>
                                  <option value="neutro">Destaque Neutro</option>
                                </select>
                                <input
                                  value={bloco.titulo || ''}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, { ...bloco, titulo: e.target.value })
                                  }
                                  placeholder="Título do quadro (opcional)"
                                  className="px-2 py-1 text-xs border border-slate-300 rounded"
                                />
                              </div>
                              <textarea
                                rows={2}
                                value={bloco.texto}
                                onChange={(e) =>
                                  atualizarBloco(bloco.id, { ...bloco, texto: e.target.value })
                                }
                                placeholder={
                                  bloco.variante === 'art299' || bloco.variante === 'lgpd'
                                    ? 'Deixe em branco para usar o texto legal oficial padrão da PMRC, ou digite um texto personalizado...'
                                    : 'Texto do quadro institucional...'
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                              />
                            </div>
                          )}

                          {bloco.tipo === 'assinaturas' && (
                            <div className="space-y-2">
                              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={bloco.mostrarData}
                                  onChange={(e) =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      mostrarData: e.target.checked,
                                    })
                                  }
                                />
                                Exibir data por extenso (Rio Claro, RJ) acima das assinaturas
                              </label>
                              {bloco.assinantes.map((ass, aIdx) => (
                                <div key={aIdx} className="grid grid-cols-12 gap-1.5 items-center">
                                  <input
                                    value={ass.nome}
                                    onChange={(e) => {
                                      const assinantes = [...bloco.assinantes];
                                      assinantes[aIdx] = { ...assinantes[aIdx], nome: e.target.value };
                                      atualizarBloco(bloco.id, { ...bloco, assinantes });
                                    }}
                                    placeholder="Nome / {{variavel}}"
                                    className="col-span-4 px-2 py-1 text-xs border border-slate-300 rounded"
                                  />
                                  <input
                                    value={ass.cargo}
                                    onChange={(e) => {
                                      const assinantes = [...bloco.assinantes];
                                      assinantes[aIdx] = { ...assinantes[aIdx], cargo: e.target.value };
                                      atualizarBloco(bloco.id, { ...bloco, assinantes });
                                    }}
                                    placeholder="Cargo / Papel"
                                    className="col-span-4 px-2 py-1 text-xs border border-slate-300 rounded"
                                  />
                                  <input
                                    value={ass.detalhe || ''}
                                    onChange={(e) => {
                                      const assinantes = [...bloco.assinantes];
                                      assinantes[aIdx] = {
                                        ...assinantes[aIdx],
                                        detalhe: e.target.value,
                                      };
                                      atualizarBloco(bloco.id, { ...bloco, assinantes });
                                    }}
                                    placeholder="CPF / Matrícula"
                                    className="col-span-3 px-2 py-1 text-xs border border-slate-300 rounded"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      atualizarBloco(bloco.id, {
                                        ...bloco,
                                        assinantes: bloco.assinantes.filter((_, i) => i !== aIdx),
                                      })
                                    }
                                    className="col-span-1 p-1 text-slate-400 hover:text-rose-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                              {bloco.assinantes.length < 3 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    atualizarBloco(bloco.id, {
                                      ...bloco,
                                      assinantes: [
                                        ...bloco.assinantes,
                                        { nome: '', cargo: 'Assinante', detalhe: '' },
                                      ],
                                    })
                                  }
                                  className="text-[11px] font-medium text-blue-900 hover:underline inline-flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" /> Adicionar assinante (até 3 lado a lado)
                                </button>
                              )}
                            </div>
                          )}

                          {bloco.tipo === 'quebra_pagina' && (
                            <p className="text-[11px] text-slate-500 italic">
                              Inicia uma nova página A4 a partir deste ponto.
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Barra de Adição de Novos Blocos */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Adicionar novo bloco estruturado:
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        { tipo: 'secao', label: 'Seção', icon: Heading },
                        { tipo: 'paragrafo', label: 'Parágrafo', icon: Type },
                        { tipo: 'grade_campos', label: 'Ficha / Grade', icon: LayoutGrid },
                        { tipo: 'tabela', label: 'Tabela', icon: Table2 },
                        { tipo: 'checklist', label: 'Checklist', icon: CheckSquare },
                        { tipo: 'quadro_aviso', label: 'Quadro Legal', icon: ShieldCheck },
                        { tipo: 'assinaturas', label: 'Assinaturas', icon: PenLine },
                        { tipo: 'quebra_pagina', label: 'Nova Página', icon: Scissors },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.tipo}
                          type="button"
                          onClick={() => adicionarNovoBloco(item.tipo)}
                          className="px-2 py-1.5 text-[11px] font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-950 border border-slate-200 hover:border-blue-300 rounded-lg inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* SUB-ABA 2: CABEÇALHO & ESTILO DO NOVO FORMULÁRIO */}
            {abaBlocos === 'estilo' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Orientação A4
                    </label>
                    <select
                      value={blueprint.orientacao}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          orientacao: e.target.value as 'portrait' | 'landscape',
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="portrait">Retrato (Vertical)</option>
                      <option value="landscape">Paisagem (Horizontal)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Registro Vinculado (Seletor)
                    </label>
                    <select
                      value={blueprint.targetMode}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          targetMode: e.target.value as PmrcTargetMode,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="candidato_unico">Candidato / Servidor</option>
                      <option value="estagiario_unico">Estagiário (CIEE)</option>
                      <option value="apenado_unico">Prestador (Serv. Comunitários)</option>
                      <option value="candidatos_lote">Convocação em Lote</option>
                      <option value="estagiarios_relatorio">Relatório Geral Estágios</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Título no Cabeçalho (aceita variáveis)
                  </label>
                  <input
                    value={blueprint.cabecalho.titulo}
                    onChange={(e) =>
                      onChangeBlueprint({
                        ...blueprint,
                        cabecalho: { ...blueprint.cabecalho, titulo: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Subtítulo / Referência
                  </label>
                  <input
                    value={blueprint.cabecalho.subtitulo}
                    onChange={(e) =>
                      onChangeBlueprint({
                        ...blueprint,
                        cabecalho: { ...blueprint.cabecalho, subtitulo: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Etiqueta / Selo Topo
                    </label>
                    <input
                      value={blueprint.cabecalho.etiquetaCodigo}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          cabecalho: { ...blueprint.cabecalho, etiquetaCodigo: e.target.value },
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Nota do Rodapé
                    </label>
                    <input
                      value={blueprint.estilo.rodapeNota}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          estilo: { ...blueprint.estilo, rodapeNota: e.target.value },
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Secretaria / Divisão (Cabeçalho)
                  </label>
                  <input
                    value={blueprint.cabecalho.departamentoLinha}
                    onChange={(e) =>
                      onChangeBlueprint({
                        ...blueprint,
                        cabecalho: { ...blueprint.cabecalho, departamentoLinha: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="flex flex-wrap gap-3.5 pt-1">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={blueprint.cabecalho.exibirBrasao}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          cabecalho: { ...blueprint.cabecalho, exibirBrasao: e.target.checked },
                        })
                      }
                    />
                    Brasão PMRC
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={blueprint.cabecalho.exibirBarraTopo}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          cabecalho: { ...blueprint.cabecalho, exibirBarraTopo: e.target.checked },
                        })
                      }
                    />
                    Barra no topo
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={blueprint.cabecalho.exibirFoto3x4}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          cabecalho: { ...blueprint.cabecalho, exibirFoto3x4: e.target.checked },
                        })
                      }
                    />
                    Quadro Foto 3x4
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={blueprint.cabecalho.compacto}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          cabecalho: { ...blueprint.cabecalho, compacto: e.target.checked },
                        })
                      }
                    />
                    Cabeçalho compacto
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={blueprint.estilo.bordaPagina}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          estilo: { ...blueprint.estilo, bordaPagina: e.target.checked },
                        })
                      }
                    />
                    Moldura na página
                  </label>
                </div>

                {/* Paleta + Fonte */}
                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Paleta Institucional
                      </label>
                      <select
                        value={blueprint.estilo.paletaCor}
                        onChange={(e) =>
                          onChangeBlueprint({
                            ...blueprint,
                            estilo: {
                              ...blueprint.estilo,
                              paletaCor: e.target.value as PmrcPaletteId,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {PMRC_PALETAS_INSTITUCIONAIS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Tipografia
                      </label>
                      <select
                        value={blueprint.estilo.fonteFamilia}
                        onChange={(e) =>
                          onChangeBlueprint({
                            ...blueprint,
                            estilo: {
                              ...blueprint.estilo,
                              fonteFamilia: e.target.value as PmrcFontFamily,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="helvetica">Helvetica (Padrão PMRC)</option>
                        <option value="times">Times (Clássica)</option>
                        <option value="courier">Courier (Técnica)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Marca d&apos;água (opcional)
                    </label>
                    <input
                      value={blueprint.estilo.marcaDagua}
                      onChange={(e) =>
                        onChangeBlueprint({
                          ...blueprint,
                          estilo: { ...blueprint.estilo, marcaDagua: e.target.value },
                        })
                      }
                      placeholder="Ex: MINUTA, CONFIDENCIAL (vazio = nenhuma)"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* SUB-ABA 3: MODELOS PRONTOS (STARTERS) + SALVOS PELA EQUIPE */}
            {abaBlocos === 'modelos' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Criar a partir de estrutura institucional pronta
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PMRC_STARTERS_LISTA.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          onAplicarStarter(st.id);
                          setAbaBlocos('blocos');
                        }}
                        className="p-3 text-left bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors"
                      >
                        <p className="text-xs font-semibold text-slate-900">{st.titulo}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{st.descricao}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {modelosSalvos.length > 0 && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Formulários salvos pela equipe ({modelosSalvos.length})
                    </h4>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {modelosSalvos.map((m) => (
                        <div
                          key={m.id || m.codigo}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                        >
                          <button
                            type="button"
                            onClick={() => onAbrirModeloSalvo(m)}
                            className="text-left min-w-0 flex-1"
                          >
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {m.titulo}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {m.modulo} · v{m.versao || 1}
                            </p>
                          </button>
                          {onExcluirModeloSalvo && m.id && (
                            confirmExcluirId === m.id ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onExcluirModeloSalvo(m);
                                    setConfirmExcluirId(null);
                                  }}
                                  className="px-2 py-0.5 text-[10px] font-semibold bg-rose-600 text-white rounded"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmExcluirId(null)}
                                  className="px-2 py-0.5 text-[10px] text-slate-600 bg-slate-100 rounded"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmExcluirId(m.id!)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded shrink-0"
                                title="Excluir formulário salvo"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SUB-ABA 4: SALVAR FORMULÁRIO REUTILIZÁVEL */}
            {abaBlocos === 'salvar' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Salve este formulário estruturado na base do SGRH para usá-lo novamente na aba{' '}
                  <strong>Meus Formulários</strong>, já preenchido automaticamente com qualquer registro e pronto para exportar ao <strong>Docs PMRC</strong>.
                </p>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Nome do Formulário / Modelo
                  </label>
                  <input
                    value={blueprint.nomeModelo}
                    onChange={(e) =>
                      onChangeBlueprint({ ...blueprint, nomeModelo: e.target.value })
                    }
                    placeholder="Ex: Termo de Posse Especial — Secretaria de Saúde"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Descrição curta
                  </label>
                  <input
                    value={blueprint.descricao}
                    onChange={(e) =>
                      onChangeBlueprint({ ...blueprint, descricao: e.target.value })
                    }
                    placeholder="Finalidade do documento para facilitar a busca no catálogo"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Módulo de Vínculo
                  </label>
                  <select
                    value={blueprint.modulo}
                    onChange={(e) =>
                      onChangeBlueprint({ ...blueprint, modulo: e.target.value as ModuloRH })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="concursos">Concursos &amp; Admissão</option>
                    <option value="estagios">Estágios (CIEE)</option>
                    <option value="apenados">Serviços Comunitários (TJ-RJ)</option>
                    <option value="geral">Geral / Expedientes</option>
                  </select>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  {modeloSalvoAtivoId && (
                    <button
                      type="button"
                      disabled={salvandoModelo}
                      onClick={() =>
                        void onSalvarFormularioBlocos({
                          nome: blueprint.nomeModelo.trim() || 'Formulário Personalizado PMRC',
                          descricao: blueprint.descricao.trim(),
                          modulo: blueprint.modulo,
                          atualizarId: modeloSalvoAtivoId,
                        })
                      }
                      className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {salvandoModelo ? 'Salvando...' : 'Atualizar Formulário'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={salvandoModelo}
                    onClick={() =>
                      void onSalvarFormularioBlocos({
                        nome: blueprint.nomeModelo.trim() || 'Formulário Personalizado PMRC',
                        descricao: blueprint.descricao.trim(),
                        modulo: blueprint.modulo,
                      })
                    }
                    className={`flex-1 px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                      modeloSalvoAtivoId
                        ? 'text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200'
                        : 'text-white bg-blue-900 hover:bg-blue-950'
                    }`}
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    {salvandoModelo ? 'Salvando...' : 'Salvar como Novo Formulário'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
