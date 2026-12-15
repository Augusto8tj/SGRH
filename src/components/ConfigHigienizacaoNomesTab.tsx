import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  GitMerge,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type {
  Apenado,
  Candidato,
  CargoVaga,
  Estagiario,
  ItemSolicitacao,
  ServidorAdmissao,
  SolicitacaoPleito,
  TutorEstagio,
  UsuarioPerfil,
} from '../types/database.ts';
import type { ColecaoGas } from '../services/gasApi.ts';
import {
  aplicarUnificacaoNomesEmLote,
  listarApenados,
  listarCandidatos,
  listarCargosVagas,
  listarEstagiarios,
  listarServidoresAdmissoes,
  listarSolicitacoes,
  listarTodosItensSolicitacao,
  listarTutores,
  type OperacaoUnificacaoNome,
} from '../services/rhRepository.ts';
import {
  normalizarTextoEstagio,
  resolverSecretariaCanonica,
  SECRETARIAS_CANONICAS_PMRC,
} from '../services/estagiosNormalizer.ts';
import { AutocompleteCombobox, type AutocompleteOption } from './AutocompleteCombobox.tsx';

interface ConfigHigienizacaoNomesTabProps {
  perfil: UsuarioPerfil;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

type CategoriaHigienizacaoId =
  | 'secretarias'
  | 'instituicoes'
  | 'cursos'
  | 'setores'
  | 'periodos'
  | 'turnos'
  | 'cargos'
  | 'editais'
  | 'escolaridades'
  | 'varas'
  | 'responsaveis'
  | 'solicitantes';

interface CategoriaConfig {
  id: CategoriaHigienizacaoId;
  label: string;
  descricao: string;
  modulosLabel: string;
  padroesOficiais?: string[];
}

const CATEGORIAS_HIGIENIZACAO: CategoriaConfig[] = [
  {
    id: 'secretarias',
    label: 'Secretarias',
    descricao: 'Unifica nomes de secretarias em Estágios, Tutores, Apenados, Processos/Pleitos e Posse SGEP.',
    modulosLabel: 'Estágios · Tutores · Apenados · Pleitos · Posse',
    padroesOficiais: SECRETARIAS_CANONICAS_PMRC,
  },
  {
    id: 'instituicoes',
    label: 'Instituições / Polos',
    descricao: 'Corrige nomes de universidades, faculdades, escolas técnicas e polos de ensino.',
    modulosLabel: 'Estágios (Formação Acadêmica)',
  },
  {
    id: 'cursos',
    label: 'Cursos & Formação',
    descricao: 'Padroniza cursos dos estagiários e formação acadêmica dos tutores/supervisores.',
    modulosLabel: 'Estágios · Tutores',
  },
  {
    id: 'setores',
    label: 'Setores / Locais',
    descricao: 'Unifica nomes de departamentos, escolas, UBS, secretarias e unidades de lotação.',
    modulosLabel: 'Estágios · Tutores · Apenados',
  },
  {
    id: 'periodos',
    label: 'Períodos (Estágios)',
    descricao: 'Padroniza períodos/anos/módulos acadêmicos (ex.: "5 periodo" → "5º Período").',
    modulosLabel: 'Estágios',
    padroesOficiais: [
      '1º Período',
      '2º Período',
      '3º Período',
      '4º Período',
      '5º Período',
      '6º Período',
      '7º Período',
      '8º Período',
      '9º Período',
      '10º Período',
      '1º Ano',
      '2º Ano',
      '3º Ano',
      'Módulo I',
      'Módulo II',
      'Módulo III',
      'Módulo IV',
      'Concluído',
    ],
  },
  {
    id: 'turnos',
    label: 'Turnos (Estágios)',
    descricao: 'Padroniza turnos de estudo dos estagiários.',
    modulosLabel: 'Estágios',
    padroesOficiais: ['Manhã', 'Tarde', 'Noite', 'Integral', 'EAD / Flexível', 'Manhã / Tarde'],
  },
  {
    id: 'cargos',
    label: 'Cargos',
    descricao: 'Unifica grafias de cargos em Candidatos, Pleitos/Processos, Quadro de Cargos e Tutores.',
    modulosLabel: 'Concursos · Pleitos · Quadro · Tutores',
  },
  {
    id: 'editais',
    label: 'Editais',
    descricao: 'Padroniza códigos de editais/processos seletivos em Candidatos e Processos/Pleitos.',
    modulosLabel: 'Concursos · Pleitos',
  },
  {
    id: 'escolaridades',
    label: 'Escolaridade (Cargos)',
    descricao: 'Padroniza escolaridades exigidas na tabela oficial de Cargos & Vagas.',
    modulosLabel: 'Cargos & Vagas',
    padroesOficiais: [
      'Alfabetizado',
      'Ensino Fundamental Incompleto',
      'Ensino Fundamental Completo',
      'Ensino Médio Completo',
      'Ensino Médio Técnico',
      'Ensino Superior Completo',
      'Ensino Superior + Pós-Graduação',
    ],
  },
  {
    id: 'varas',
    label: 'Varas / Comarcas',
    descricao: 'Padroniza nomes de varas judiciais e comarcas nos cadastros de Serviços Comunitários.',
    modulosLabel: 'Apenados (TJ-RJ)',
    padroesOficiais: ['Comarca de Rio Claro / TJ-RJ'],
  },
  {
    id: 'responsaveis',
    label: 'Responsáveis Locais',
    descricao: 'Corrige nomes de responsáveis pelo acompanhamento nos locais de serviços comunitários.',
    modulosLabel: 'Apenados (TJ-RJ)',
  },
  {
    id: 'solicitantes',
    label: 'Solicitantes / Chefias',
    descricao: 'Padroniza nomes de secretários e diretores solicitantes nos Processos/Pleitos.',
    modulosLabel: 'Convocações / Pleitos',
  },
];

const LABEL_COLECAO: Record<ColecaoGas, string> = {
  usuarios: 'Usuários',
  cargos_vagas: 'Quadro de Cargos',
  solicitacoes: 'Processos / Pleitos',
  solicitacoes_itens: 'Itens de Pleitos',
  candidatos: 'Candidatos',
  documentos_rh: 'Documentos RH',
  servidores_admissoes: 'Posse / SGEP',
  tutores: 'Tutores',
  estagiarios: 'Estagiários',
  contratos_estagio: 'Contratos',
  oportunidades_estagio: 'Oportunidades',
  folhas_estagio: 'Folhas Estágio',
  folhas_estagio_lancamentos: 'Lançamentos Folha',
  apenados: 'Apenados',
  apenados_frequencias: 'Frequências',
  apenados_documentos: 'Docs Apenados',
  document_templates: 'Modelos',
  feriados: 'Feriados',
  configuracoes_rh: 'Configurações',
  audit_logs: 'Auditoria',
};

interface OcorrenciaRegistro {
  colecao: ColecaoGas;
  id: string;
  campo: string;
  nomeRegistro: string;
}

interface VariacaoItem {
  valor: string;
  total: number;
  porColecao: Array<{ colecao: ColecaoGas; label: string; qtd: number }>;
  exemplos: string[];
  ocorrencias: OcorrenciaRegistro[];
  suspeito: boolean;
  motivoSuspeita?: string;
  sugestao?: string;
  temEspacoExtra: boolean;
}

interface BaseCarregada {
  estagiarios: Estagiario[];
  tutores: TutorEstagio[];
  apenados: Apenado[];
  candidatos: Candidato[];
  cargos: CargoVaga[];
  solicitacoes: SolicitacaoPleito[];
  itensSolicitacao: ItemSolicitacao[];
  admissoes: ServidorAdmissao[];
}

const BASE_VAZIA: BaseCarregada = {
  estagiarios: [],
  tutores: [],
  apenados: [],
  candidatos: [],
  cargos: [],
  solicitacoes: [],
  itensSolicitacao: [],
  admissoes: [],
};

/** Distância de Levenshtein com corte antecipado (máximo 2) para detecção rápida de erros de digitação. */
function distanciaEdicaoLimitada(a: string, b: string, limite = 2): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > limite) return limite + 1;
  if (a === b) return 0;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let minLinha = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const custo = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + custo);
      curr[j] = val;
      if (val < minLinha) minLinha = val;
    }
    if (minLinha > limite) return limite + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function extrairOcorrenciasCategoria(
  cat: CategoriaHigienizacaoId,
  base: BaseCarregada
): Array<{ valor: string; oc: OcorrenciaRegistro }> {
  const lista: Array<{ valor: string; oc: OcorrenciaRegistro }> = [];
  const add = (
    valorRaw: string | undefined | null,
    colecao: ColecaoGas,
    id: string | undefined,
    campo: string,
    nomeRegistro: string
  ) => {
    if (!id || typeof valorRaw !== 'string') return;
    if (!valorRaw.trim()) return;
    lista.push({
      valor: valorRaw,
      oc: { colecao, id, campo, nomeRegistro: nomeRegistro || id },
    });
  };

  switch (cat) {
    case 'secretarias':
      for (const e of base.estagiarios) add(e.secretaria, 'estagiarios', e.id, 'secretaria', e.nome);
      for (const t of base.tutores) add(t.secretaria, 'tutores', t.id, 'secretaria', t.nome);
      for (const a of base.apenados)
        add(a.secretariaLotacao, 'apenados', a.id, 'secretariaLotacao', a.nome);
      for (const s of base.solicitacoes)
        add(s.secretaria, 'solicitacoes', s.id, 'secretaria', `Proc. ${s.protocolo || s.id}`);
      for (const adm of base.admissoes)
        add(adm.secretaria, 'servidores_admissoes', adm.id, 'secretaria', adm.nome);
      break;

    case 'instituicoes':
      for (const e of base.estagiarios)
        add(e.instituicaoEnsino, 'estagiarios', e.id, 'instituicaoEnsino', e.nome);
      break;

    case 'cursos':
      for (const e of base.estagiarios) add(e.curso, 'estagiarios', e.id, 'curso', e.nome);
      for (const t of base.tutores) add(t.formacao, 'tutores', t.id, 'formacao', t.nome);
      break;

    case 'setores':
      for (const e of base.estagiarios) add(e.setor, 'estagiarios', e.id, 'setor', e.nome);
      for (const t of base.tutores) add(t.setor, 'tutores', t.id, 'setor', t.nome);
      for (const a of base.apenados)
        add(a.localLotacao, 'apenados', a.id, 'localLotacao', a.nome);
      break;

    case 'periodos':
      for (const e of base.estagiarios) add(e.periodo, 'estagiarios', e.id, 'periodo', e.nome);
      break;

    case 'turnos':
      for (const e of base.estagiarios) add(e.turno, 'estagiarios', e.id, 'turno', e.nome);
      break;

    case 'cargos':
      for (const c of base.candidatos) add(c.cargoNome, 'candidatos', c.id, 'cargoNome', c.nome);
      for (const it of base.itensSolicitacao)
        add(it.cargoNome, 'solicitacoes_itens', it.id, 'cargoNome', `Item pleito (${it.cargoNome})`);
      for (const cg of base.cargos) add(cg.nome, 'cargos_vagas', cg.id, 'nome', cg.nome);
      for (const t of base.tutores) add(t.cargo, 'tutores', t.id, 'cargo', t.nome);
      break;

    case 'editais':
      for (const c of base.candidatos)
        add(c.editalCodigo, 'candidatos', c.id, 'editalCodigo', c.nome);
      for (const s of base.solicitacoes)
        add(s.editalCodigo, 'solicitacoes', s.id, 'editalCodigo', `Proc. ${s.protocolo || s.id}`);
      break;

    case 'escolaridades':
      for (const cg of base.cargos)
        add(cg.nivelEscolaridade, 'cargos_vagas', cg.id, 'nivelEscolaridade', cg.nome);
      break;

    case 'varas':
      for (const a of base.apenados) add(a.varaComarca, 'apenados', a.id, 'varaComarca', a.nome);
      break;

    case 'responsaveis':
      for (const a of base.apenados)
        add(a.responsavelLocal, 'apenados', a.id, 'responsavelLocal', a.nome);
      break;

    case 'solicitantes':
      for (const s of base.solicitacoes)
        add(s.solicitante, 'solicitacoes', s.id, 'solicitante', `Proc. ${s.protocolo || s.id}`);
      break;
  }

  return lista;
}

function construirVariacoesCategoria(
  catConfig: CategoriaConfig,
  base: BaseCarregada
): VariacaoItem[] {
  const bruto = extrairOcorrenciasCategoria(catConfig.id, base);

  // Agrupa pelo texto EXATO (preserva diferenças de acento, caixa e espaços extras para permitir limpeza)
  const porValorExato = new Map<
    string,
    {
      valor: string;
      ocorrencias: OcorrenciaRegistro[];
      contagemColecao: Map<ColecaoGas, number>;
      exemplos: string[];
    }
  >();

  for (const { valor, oc } of bruto) {
    let grupo = porValorExato.get(valor);
    if (!grupo) {
      grupo = {
        valor,
        ocorrencias: [],
        contagemColecao: new Map(),
        exemplos: [],
      };
      porValorExato.set(valor, grupo);
    }
    grupo.ocorrencias.push(oc);
    grupo.contagemColecao.set(oc.colecao, (grupo.contagemColecao.get(oc.colecao) || 0) + 1);
    if (grupo.exemplos.length < 6 && !grupo.exemplos.includes(oc.nomeRegistro)) {
      grupo.exemplos.push(oc.nomeRegistro);
    }
  }

  // Referências normalizadas (oficiais + mais frequentes na base)
  const oficiaisPorNorm = new Map<string, string>();
  for (const padrao of catConfig.padroesOficiais || []) {
    oficiaisPorNorm.set(normalizarTextoEstagio(padrao), padrao);
  }

  const melhorPorNorm = new Map<string, { valor: string; total: number }>();
  for (const g of porValorExato.values()) {
    const norm = normalizarTextoEstagio(g.valor);
    const limpo = g.valor.replace(/\s+/g, ' ').trim();
    const oficial = oficiaisPorNorm.get(norm);
    const atual = melhorPorNorm.get(norm);
    const total = g.ocorrencias.length;
    if (oficial) {
      melhorPorNorm.set(norm, { valor: oficial, total: (atual?.total || 0) + total });
    } else if (!atual || total > atual.total || (total === atual.total && limpo === g.valor)) {
      melhorPorNorm.set(norm, { valor: limpo, total });
    }
  }

  // Lista ordenada por frequência para detectar erros de digitação (Levenshtein <= 2)
  const referenciasOrdenadas: Array<{ valor: string; norm: string; total: number; oficial: boolean }> =
    [];
  const normasVistas = new Set<string>();
  for (const [norm, val] of oficiaisPorNorm.entries()) {
    referenciasOrdenadas.push({
      valor: val,
      norm,
      total: melhorPorNorm.get(norm)?.total ?? 9999,
      oficial: true,
    });
    normasVistas.add(norm);
  }
  for (const [norm, info] of melhorPorNorm.entries()) {
    if (!normasVistas.has(norm)) {
      referenciasOrdenadas.push({
        valor: info.valor,
        norm,
        total: info.total,
        oficial: false,
      });
    }
  }
  referenciasOrdenadas.sort((a, b) => {
    if (a.oficial !== b.oficial) return a.oficial ? -1 : 1;
    return b.total - a.total;
  });

  const itens: VariacaoItem[] = [];

  for (const g of porValorExato.values()) {
    const valor = g.valor;
    const limpo = valor.replace(/\s+/g, ' ').trim();
    const norm = normalizarTextoEstagio(valor);
    const total = g.ocorrencias.length;
    const temEspacoExtra = valor !== limpo;

    let suspeito = false;
    let motivoSuspeita: string | undefined;
    let sugestao: string | undefined;

    // 1) Para Secretarias, tenta resolução canônica oficial da PMRC
    if (catConfig.id === 'secretarias') {
      const resolvida = resolverSecretariaCanonica({ secretariaRaw: limpo });
      if (
        resolvida.secretariaEfetiva &&
        resolvida.secretariaEfetiva !== valor &&
        resolvida.secretariaEfetiva !== 'Não informada'
      ) {
        suspeito = true;
        motivoSuspeita = 'Fora do padrão oficial PMRC';
        sugestao = resolvida.secretariaEfetiva;
      }
    }

    // 2) Espaço extra no início/fim ou espaço duplicado
    if (!suspeito && temEspacoExtra) {
      suspeito = true;
      motivoSuspeita = 'Espaços extras ou duplicados';
      sugestao = oficiaisPorNorm.get(norm) || melhorPorNorm.get(norm)?.valor || limpo;
    }

    // 3) Diferença apenas de acentuação ou maiúsculas/minúsculas em relação ao padrão/mais usado
    if (!suspeito) {
      const oficial = oficiaisPorNorm.get(norm);
      const maisFrequente = melhorPorNorm.get(norm);
      if (oficial && oficial !== valor) {
        suspeito = true;
        motivoSuspeita = 'Diferença de acento ou maiúsculas';
        sugestao = oficial;
      } else if (maisFrequente && maisFrequente.valor !== valor && maisFrequente.total >= total) {
        suspeito = true;
        motivoSuspeita = 'Variação de acento ou maiúsculas';
        sugestao = maisFrequente.valor;
      }
    }

    // 4) Erro de digitação (distância de edição <= 2) comparado a um termo mais frequente/oficial
    if (!suspeito && norm.length >= 4) {
      const limiteDist = norm.length >= 7 ? 2 : 1;
      for (const ref of referenciasOrdenadas) {
        if (ref.norm === norm) continue;
        if (!ref.oficial && ref.total < total) continue;
        if (!ref.oficial && ref.total === total && ref.valor.localeCompare(valor, 'pt-BR') > 0) {
          continue;
        }
        const dist = distanciaEdicaoLimitada(norm, ref.norm, limiteDist);
        if (dist > 0 && dist <= limiteDist) {
          suspeito = true;
          motivoSuspeita = `Grafia parecida (${dist === 1 ? '1 caractere' : '2 caracteres'} de diferença)`;
          sugestao = ref.valor;
          break;
        }
      }
    }

    const porColecao = Array.from(g.contagemColecao.entries())
      .map(([colecao, qtd]) => ({
        colecao,
        label: LABEL_COLECAO[colecao] || colecao,
        qtd,
      }))
      .sort((a, b) => b.qtd - a.qtd);

    itens.push({
      valor,
      total,
      porColecao,
      exemplos: g.exemplos,
      ocorrencias: g.ocorrencias,
      suspeito,
      motivoSuspeita,
      sugestao,
      temEspacoExtra,
    });
  }

  return itens;
}

export function ConfigHigienizacaoNomesTab({
  perfil,
  onNotify,
}: ConfigHigienizacaoNomesTabProps) {
  const podeEditar =
    perfil.perfil === 'admin_rh' ||
    perfil.perfil === 'operador_concursos' ||
    perfil.perfil === 'operador_estagios' ||
    perfil.perfil === 'operador_comunitario' ||
    perfil.nivel === 'ADMIN' ||
    perfil.nivel === 'RH';

  const [loading, setLoading] = useState(true);
  const [base, setBase] = useState<BaseCarregada>(BASE_VAZIA);
  const [categoriaAtiva, setCategoriaAtiva] = useState<CategoriaHigienizacaoId>('instituicoes');
  const [busca, setBusca] = useState('');
  const [somenteSuspeitos, setSomenteSuspeitos] = useState(false);
  const [ordenacao, setOrdenacao] = useState<'suspeitos' | 'raros' | 'frequentes' | 'alfabetica'>(
    'suspeitos'
  );

  // Seleção para unificação em lote
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [valorDestino, setValorDestino] = useState('');
  const [confirmandoAplicar, setConfirmandoAplicar] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [progressoLote, setProgressoLote] = useState<{ concluidos: number; total: number } | null>(
    null
  );
  const [expandidoValor, setExpandidoValor] = useState<string | null>(null);

  async function carregarBaseCompleta(forceRefresh = false) {
    setLoading(true);
    try {
      const [
        estagiarios,
        tutores,
        apenados,
        candidatos,
        cargos,
        solicitacoes,
        itensSolicitacao,
        admissoes,
      ] = await Promise.all([
        listarEstagiarios(5000, forceRefresh),
        listarTutores(1000, forceRefresh),
        listarApenados(1000, forceRefresh),
        listarCandidatos(8000, forceRefresh),
        listarCargosVagas(500, forceRefresh),
        listarSolicitacoes(undefined, 500, forceRefresh),
        listarTodosItensSolicitacao(forceRefresh),
        listarServidoresAdmissoes(500, forceRefresh),
      ]);
      setBase({
        estagiarios,
        tutores,
        apenados,
        candidatos,
        cargos,
        solicitacoes,
        itensSolicitacao,
        admissoes,
      });
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao carregar registros para higienização.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void carregarBaseCompleta(false);
  }, []);

  // Contagem rápida de suspeitos por categoria (para destacar nos botões de categoria)
  const resumoPorCategoria = useMemo(() => {
    const mapa = new Map<
      CategoriaHigienizacaoId,
      { variacoes: VariacaoItem[]; totalSuspeitos: number; totalRegistros: number }
    >();
    for (const cat of CATEGORIAS_HIGIENIZACAO) {
      const vars = construirVariacoesCategoria(cat, base);
      mapa.set(cat.id, {
        variacoes: vars,
        totalSuspeitos: vars.filter((v) => v.suspeito).length,
        totalRegistros: vars.reduce((acc, v) => acc + v.total, 0),
      });
    }
    return mapa;
  }, [base]);

  const catConfig = useMemo(
    () =>
      CATEGORIAS_HIGIENIZACAO.find((c) => c.id === categoriaAtiva) || CATEGORIAS_HIGIENIZACAO[0],
    [categoriaAtiva]
  );

  const dadosCategoriaAtual = resumoPorCategoria.get(categoriaAtiva) || {
    variacoes: [],
    totalSuspeitos: 0,
    totalRegistros: 0,
  };

  const variacoesFiltradas = useMemo(() => {
    const q = normalizarTextoEstagio(busca);
    const list = dadosCategoriaAtual.variacoes.filter((item) => {
      if (somenteSuspeitos && !item.suspeito) return false;
      if (!q) return true;
      const valNorm = normalizarTextoEstagio(item.valor);
      const sugNorm = item.sugestao ? normalizarTextoEstagio(item.sugestao) : '';
      return valNorm.includes(q) || sugNorm.includes(q);
    });

    return [...list].sort((a, b) => {
      if (ordenacao === 'suspeitos') {
        if (a.suspeito !== b.suspeito) return a.suspeito ? -1 : 1;
        if (a.total !== b.total) return a.total - b.total;
        return a.valor.localeCompare(b.valor, 'pt-BR');
      }
      if (ordenacao === 'raros') {
        if (a.total !== b.total) return a.total - b.total;
        return a.valor.localeCompare(b.valor, 'pt-BR');
      }
      if (ordenacao === 'frequentes') {
        if (a.total !== b.total) return b.total - a.total;
        return a.valor.localeCompare(b.valor, 'pt-BR');
      }
      return a.valor.localeCompare(b.valor, 'pt-BR');
    });
  }, [dadosCategoriaAtual.variacoes, busca, somenteSuspeitos, ordenacao]);

  // Opções para o AutocompleteCombobox do "Novo nome padronizado (Destino)"
  const opcoesDestinoCombo = useMemo<AutocompleteOption[]>(() => {
    const mapa = new Map<string, AutocompleteOption>();
    for (const padrao of catConfig.padroesOficiais || []) {
      const k = normalizarTextoEstagio(padrao);
      mapa.set(k, {
        value: padrao,
        sublabel: 'Padrão oficial do sistema',
        badge: 'oficial',
        prioritario: true,
      });
    }
    const ordenadosPorUso = [...dadosCategoriaAtual.variacoes].sort((a, b) => b.total - a.total);
    for (const v of ordenadosPorUso) {
      const limpo = v.valor.replace(/\s+/g, ' ').trim();
      const k = normalizarTextoEstagio(limpo);
      if (!mapa.has(k)) {
        mapa.set(k, {
          value: limpo,
          sublabel: `${v.total} registro(s) usando esta grafia`,
          prioritario: !v.suspeito && v.total >= 2,
        });
      }
    }
    return Array.from(mapa.values());
  }, [catConfig.padroesOficiais, dadosCategoriaAtual.variacoes]);

  // Prévia das alterações baseadas na seleção atual + destino escolhido
  const itensSelecionadosObj = useMemo(() => {
    const setSel = new Set(selecionados);
    return dadosCategoriaAtual.variacoes.filter((v) => setSel.has(v.valor));
  }, [dadosCategoriaAtual.variacoes, selecionados]);

  const previaAlteracoes = useMemo(() => {
    const destinoLimpo = valorDestino.replace(/\s+/g, ' ').trim();
    if (!destinoLimpo || itensSelecionadosObj.length === 0) {
      return {
        operacoes: [] as OperacaoUnificacaoNome[],
        porColecao: [] as Array<{ label: string; qtd: number }>,
        exemplos: [] as string[],
        origensEfetivas: [] as string[],
      };
    }

    const operacoes: OperacaoUnificacaoNome[] = [];
    const contagemCol = new Map<ColecaoGas, number>();
    const exemplos: string[] = [];
    const origensEfetivas: string[] = [];

    for (const item of itensSelecionadosObj) {
      // Pula se a grafia selecionada já for idêntica ao destino final
      if (item.valor === destinoLimpo) continue;
      origensEfetivas.push(item.valor);
      for (const oc of item.ocorrencias) {
        operacoes.push({
          colecao: oc.colecao,
          id: oc.id,
          campo: oc.campo,
          valorNovo: destinoLimpo,
        });
        contagemCol.set(oc.colecao, (contagemCol.get(oc.colecao) || 0) + 1);
        if (exemplos.length < 8 && !exemplos.includes(oc.nomeRegistro)) {
          exemplos.push(oc.nomeRegistro);
        }
      }
    }

    const porColecao = Array.from(contagemCol.entries())
      .map(([col, qtd]) => ({ label: LABEL_COLECAO[col] || col, qtd }))
      .sort((a, b) => b.qtd - a.qtd);

    return { operacoes, porColecao, exemplos, origensEfetivas };
  }, [itensSelecionadosObj, valorDestino]);

  function trocarCategoria(novaCat: CategoriaHigienizacaoId) {
    setCategoriaAtiva(novaCat);
    setSelecionados([]);
    setValorDestino('');
    setConfirmandoAplicar(false);
    setExpandidoValor(null);
    setBusca('');
  }

  function alternarSelecao(valor: string, sugestao?: string) {
    setConfirmandoAplicar(false);
    setSelecionados((prev) => {
      const existe = prev.includes(valor);
      const prox = existe ? prev.filter((v) => v !== valor) : [...prev, valor];
      if (!existe && !valorDestino.trim() && sugestao) {
        setValorDestino(sugestao);
      }
      return prox;
    });
  }

  function selecionarRapidoComSugestao(item: VariacaoItem, destinoSugerido?: string) {
    setConfirmandoAplicar(false);
    setSelecionados([item.valor]);
    setValorDestino(destinoSugerido || item.sugestao || item.valor.replace(/\s+/g, ' ').trim());
  }

  async function handleConfirmarUnificacao() {
    const destinoLimpo = valorDestino.replace(/\s+/g, ' ').trim();
    if (!podeEditar || !destinoLimpo || previaAlteracoes.operacoes.length === 0) return;

    setAplicando(true);
    setProgressoLote({ concluidos: 0, total: previaAlteracoes.operacoes.length });
    try {
      const res = await aplicarUnificacaoNomesEmLote({
        categoriaLabel: catConfig.label,
        valoresOrigem: previaAlteracoes.origensEfetivas,
        novoValor: destinoLimpo,
        operacoes: previaAlteracoes.operacoes,
        onProgress: (concluidos, total) => setProgressoLote({ concluidos, total }),
      });

      onNotify(
        'sucesso',
        `Unificação gravada na Planilha Google: ${res.totalRegistrosAtualizados} registro(s) padronizado(s) para "${destinoLimpo}".`
      );
      setSelecionados([]);
      setValorDestino('');
      setConfirmandoAplicar(false);
      await carregarBaseCompleta(true);
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao aplicar unificação em lote na planilha.'
      );
    } finally {
      setAplicando(false);
      setProgressoLote(null);
    }
  }

  const totalSuspeitosGeral = useMemo(() => {
    let soma = 0;
    for (const v of resumoPorCategoria.values()) soma += v.totalSuspeitos;
    return soma;
  }, [resumoPorCategoria]);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-blue-900" />
        <p className="text-sm font-medium text-slate-700">
          Auditando grafias e nomes em todas as abas da Planilha Google...
        </p>
        <p className="text-xs text-slate-500">
          Estágios, Tutores, Apenados, Concursos, Pleitos e Quadro de Cargos.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho e ação de recarga */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-blue-900 shrink-0" />
            <h3 className="text-base font-bold text-slate-900">
              Higienização e Unificação de Nomes em Lote
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 max-w-3xl">
            Veja todas as grafias gravadas nos cadastros, identifique erros de digitação ou variações
            de acentuação e unifique vários registros de uma só vez diretamente na Planilha Google —
            limpando automaticamente as sugestões dos combos em todo o sistema.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {totalSuspeitosGeral > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              {totalSuspeitosGeral} grafia(s) suspeita(s) no sistema
            </span>
          )}
          <button
            type="button"
            onClick={() => void carregarBaseCompleta(true)}
            className="min-h-[38px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Recarregar da Planilha
          </button>
        </div>
      </div>

      {!podeEditar && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Seu perfil está em modo consulta. Apenas Administradores ou Operadores de RH podem
            gravar unificações em lote na planilha.
          </span>
        </div>
      )}

      {/* Seletor de Categorias */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
          1. Escolha o campo / categoria que deseja higienizar
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2">
          {CATEGORIAS_HIGIENIZACAO.map((cat) => {
            const info = resumoPorCategoria.get(cat.id);
            const ativo = categoriaAtiva === cat.id;
            const susp = info?.totalSuspeitos || 0;
            const vars = info?.variacoes.length || 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => trocarCategoria(cat.id)}
                className={`text-left px-3 py-2.5 rounded-lg border transition-all flex flex-col justify-between gap-1 ${
                  ativo
                    ? 'bg-blue-900 text-white border-blue-900 shadow-sm'
                    : 'bg-slate-50/70 hover:bg-slate-100 text-slate-800 border-slate-200'
                }`}
              >
                <span className="text-xs font-bold leading-tight truncate">{cat.label}</span>
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className={ativo ? 'text-blue-100' : 'text-slate-500'}>
                    {vars} nome(s)
                  </span>
                  {susp > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded font-bold text-[10px] tabular-nums ${
                        ativo
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-amber-100 text-amber-900 border border-amber-200'
                      }`}
                    >
                      {susp} alerta(s)
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPIs da categoria selecionada */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Grafias distintas
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {dadosCategoriaAtual.variacoes.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 truncate">{catConfig.modulosLabel}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Suspeitas de erro / duplicidade
          </p>
          <p
            className={`text-2xl font-bold mt-1 tabular-nums ${
              dadosCategoriaAtual.totalSuspeitos > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {dadosCategoriaAtual.totalSuspeitos}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {dadosCategoriaAtual.totalSuspeitos > 0
              ? 'Acentos, espaços ou digitação parecida'
              : 'Nenhuma duplicidade detectada'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Registros preenchidos
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {dadosCategoriaAtual.totalRegistros}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Total analisado nesta categoria</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Selecionadas p/ unificar
          </p>
          <p className="text-2xl font-bold text-blue-900 mt-1 tabular-nums">
            {selecionados.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {itensSelecionadosObj.reduce((acc, i) => acc + i.total, 0)} registro(s) marcado(s)
          </p>
        </div>
      </div>

      {/* Área Principal: Tabela de variações (esquerda) + Painel de Unificação (direita) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Coluna Esquerda: Lista de Variações */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  2. Variações encontradas em “{catConfig.label}”
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">{catConfig.descricao}</p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Filtrar nomes ou grafias digitadas..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <select
                value={ordenacao}
                onChange={(e) =>
                  setOrdenacao(
                    e.target.value as 'suspeitos' | 'raros' | 'frequentes' | 'alfabetica'
                  )
                }
                aria-label="Ordenar lista de variações"
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="suspeitos">Suspeitas primeiro</option>
                <option value="raros">Menos frequentes (erros isolados)</option>
                <option value="frequentes">Mais frequentes</option>
                <option value="alfabetica">Ordem alfabética (A–Z)</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setSomenteSuspeitos(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    !somenteSuspeitos
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todos ({dadosCategoriaAtual.variacoes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSomenteSuspeitos(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    somenteSuspeitos
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Apenas suspeitos ({dadosCategoriaAtual.totalSuspeitos})
                </button>
              </div>

              {selecionados.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelecionados([]);
                    setConfirmandoAplicar(false);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  Desmarcar todos ({selecionados.length})
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
            {variacoesFiltradas.length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  {somenteSuspeitos
                    ? 'Nenhuma grafia suspeita encontrada nesta categoria.'
                    : 'Nenhum valor encontrado para esse filtro.'}
                </p>
                {somenteSuspeitos && (
                  <button
                    type="button"
                    onClick={() => setSomenteSuspeitos(false)}
                    className="text-xs font-semibold text-blue-900 hover:underline"
                  >
                    Ver todas as grafias ({dadosCategoriaAtual.variacoes.length})
                  </button>
                )}
              </div>
            ) : (
              variacoesFiltradas.map((item) => {
                const marcado = selecionados.includes(item.valor);
                const expandido = expandidoValor === item.valor;
                return (
                  <div
                    key={item.valor}
                    className={`px-4 py-3 transition-colors ${
                      marcado ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={marcado}
                        disabled={!podeEditar}
                        onChange={() => alternarSelecao(item.valor, item.sugestao)}
                        aria-label={`Selecionar ${item.valor}`}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900/30 shrink-0"
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="text-sm font-semibold text-slate-900 break-words"
                            title={item.valor}
                          >
                            {item.valor}
                          </span>
                          {item.temEspacoExtra && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded">
                              espaço extra
                            </span>
                          )}
                          {item.suspeito && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              <AlertTriangle className="w-3 h-3" />
                              {item.motivoSuspeita}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          {item.porColecao.map((c) => (
                            <span
                              key={c.colecao}
                              className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium tabular-nums"
                            >
                              {c.label}: {c.qtd}
                            </span>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandidoValor(expandido ? null : item.valor)
                            }
                            className="inline-flex items-center gap-1 text-blue-800 hover:underline ml-1"
                          >
                            <Eye className="w-3 h-3" />
                            {expandido ? 'Ocultar registros' : 'Ver exemplos'}
                          </button>
                        </div>

                        {item.sugestao && podeEditar && (
                          <div className="pt-1 flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => selecionarRapidoComSugestao(item, item.sugestao)}
                              className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors"
                            >
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span>
                                Padronizar para: <strong>“{item.sugestao}”</strong>
                              </span>
                            </button>
                          </div>
                        )}

                        {expandido && (
                          <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                            <p className="text-[11px] font-semibold text-slate-500">
                              Registros encontrados com esta grafia ({item.total}):
                            </p>
                            <p className="text-xs leading-relaxed">
                              {item.exemplos.join(' · ')}
                              {item.total > item.exemplos.length
                                ? ` · e mais ${item.total - item.exemplos.length} registro(s).`
                                : ''}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-900 text-xs font-bold tabular-nums">
                          {item.total}
                        </span>
                        {podeEditar && (
                          <button
                            type="button"
                            onClick={() => selecionarRapidoComSugestao(item)}
                            className="text-[11px] font-semibold text-blue-900 hover:text-blue-700 hover:underline"
                          >
                            Corrigir
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Coluna Direita: Painel de Correção / Unificação em Lote */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 xl:sticky xl:top-6">
          <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100">
            <GitMerge className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                3. Corrigir ou Unificar Selecionados
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Marque uma ou mais variações à esquerda e informe abaixo a grafia correta definitiva.
              </p>
            </div>
          </div>

          {/* Origens selecionadas */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Grafia(s) de origem a substituir ({selecionados.length})
            </label>
            {itensSelecionadosObj.length === 0 ? (
              <div className="p-3.5 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 text-xs text-slate-500 text-center">
                Marque na lista ao lado os nomes com erro de digitação (ou clique em{' '}
                <strong>Corrigir</strong> / <strong>Padronizar</strong>).
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg bg-slate-50 border border-slate-200">
                {itensSelecionadosObj.map((it) => (
                  <span
                    key={it.valor}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-slate-300 text-xs text-slate-800 shadow-2xs"
                  >
                    <span className="font-medium max-w-[200px] truncate" title={it.valor}>
                      {it.valor}
                    </span>
                    <span className="text-[10px] font-bold text-blue-900 bg-blue-50 px-1 rounded tabular-nums">
                      {it.total}
                    </span>
                    <button
                      type="button"
                      onClick={() => alternarSelecao(it.valor)}
                      aria-label={`Remover ${it.valor}`}
                      className="text-slate-400 hover:text-rose-700"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Destino */}
          <div className="space-y-1.5">
            <label
              htmlFor="higienizacao-combo-destino"
              className="block text-xs font-semibold text-slate-700"
            >
              Novo nome correto / padronizado (Destino) *
            </label>
            <AutocompleteCombobox
              id="higienizacao-combo-destino"
              ariaLabel="Novo nome correto padronizado"
              value={valorDestino}
              onChange={(novoVal) => {
                setValorDestino(novoVal);
                setConfirmandoAplicar(false);
              }}
              options={opcoesDestinoCombo}
              placeholder="Selecione uma grafia já correta ou digite o nome certo..."
              emptyMessage="Digite o nome correto desejado."
            />
            <p className="text-[11px] text-slate-500">
              Você pode escolher um nome oficial/já existente na lista ou digitar a grafia exata
              que deseja gravar.
            </p>
          </div>

          {/* Prévia transparente de impacto */}
          {previaAlteracoes.operacoes.length > 0 && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                  <ArrowRight className="w-3.5 h-3.5" />
                  Impacto previsto na Planilha Google
                </span>
                <span className="text-xs font-bold text-blue-900 tabular-nums">
                  {previaAlteracoes.operacoes.length} registro(s)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {previaAlteracoes.porColecao.map((c) => (
                  <span
                    key={c.label}
                    className="px-2 py-0.5 rounded bg-white border border-blue-200 text-[11px] font-semibold text-blue-900 tabular-nums"
                  >
                    {c.label}: {c.qtd}
                  </span>
                ))}
              </div>
              {previaAlteracoes.exemplos.length > 0 && (
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  <strong>Exemplos afetados:</strong> {previaAlteracoes.exemplos.join(', ')}
                  {previaAlteracoes.operacoes.length > previaAlteracoes.exemplos.length
                    ? ` e mais ${previaAlteracoes.operacoes.length - previaAlteracoes.exemplos.length}...`
                    : '.'}
                </p>
              )}
            </div>
          )}

          {selecionados.length > 0 &&
            valorDestino.trim() &&
            previaAlteracoes.operacoes.length === 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                A grafia selecionada já está idêntica ao nome de destino informado.
              </div>
            )}

          {/* Barra de progresso durante gravação */}
          {aplicando && progressoLote && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-blue-900">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Gravando na Planilha Google...
                </span>
                <span className="tabular-nums">
                  {progressoLote.concluidos} / {progressoLote.total}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-900 transition-all duration-200"
                  style={{
                    width: `${Math.max(
                      8,
                      Math.round((progressoLote.concluidos / Math.max(1, progressoLote.total)) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Ação com confirmação inline (sem window.confirm) */}
          {!confirmandoAplicar ? (
            <button
              type="button"
              disabled={!podeEditar || aplicando || previaAlteracoes.operacoes.length === 0}
              onClick={() => setConfirmandoAplicar(true)}
              className="w-full min-h-[42px] px-4 py-2.5 bg-blue-900 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
            >
              <GitMerge className="w-4 h-4" />
              {previaAlteracoes.operacoes.length > 0
                ? `Unificar ${previaAlteracoes.operacoes.length} registro(s) na Planilha`
                : 'Selecione as grafias e informe o destino'}
            </button>
          ) : (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950 space-y-1">
                  <p className="font-bold">Confirmar gravação em lote na Planilha Google?</p>
                  <p>
                    Serão atualizados{' '}
                    <strong>{previaAlteracoes.operacoes.length} registro(s)</strong> de{' '}
                    <strong>{catConfig.label}</strong> para{' '}
                    <strong>“{valorDestino.replace(/\s+/g, ' ').trim()}”</strong>. A operação será
                    registrada no log de auditoria LGPD.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={aplicando}
                  onClick={() => setConfirmandoAplicar(false)}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={aplicando}
                  onClick={() => void handleConfirmarUnificacao()}
                  className="min-h-[36px] px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5"
                >
                  {aplicando ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Confirmar e Gravar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
