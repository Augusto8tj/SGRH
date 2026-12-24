import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Copy,
  UserCheck,
  Eye,
  EyeOff,
  X,
  Loader2,
  CheckCircle2,
  Send,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileText,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  MonitorSmartphone,
} from 'lucide-react';
import type {
  Candidato,
  CargoVaga,
  ConfiguracaoRH,
  FormaDesistencia,
  MomentoDesistencia,
  ServidorAdmissao,
  StatusCandidato,
} from '../types/database.ts';
import {
  empossarCandidatoComPonteSGEP,
  listarCandidatos,
  listarCandidatosPorFiltro,
  listarCargosVagas,
  listarConfiguracoesRH,
  listarServidoresAdmissoes,
  obterIndiceConcursos,
  registrarAuditoriaLGPD,
  salvarCandidato,
  type IndiceConcursosResumo,
} from '../services/rhRepository.ts';
import {
  classificarCandidatosPorLista,
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  hojeISO,
  validarCPF,
  validarExclusividadePresenca,
} from '../services/domainRules.ts';
import {
  baixarBlob,
  copiarTextoPlano,
  gerarPdfAdmissional,
  gerarPdfTextoOficial,
  gerarZipPacoteAdmissional,
  interpolarTemplate,
} from '../services/documentEngine.ts';
import {
  CATALOGO_MODELOS_PADRAO,
  OITO_DOCUMENTOS_ADMISSIONAIS,
  type DocumentoAdmissionalSpec,
} from '../services/templatesCatalog.ts';
import { DocsPmrcBridgeModal } from '../components/DocsPmrcBridgeModal.tsx';
import { ConsultasOficiaisAdmissaoModal } from '../components/ConsultasOficiaisAdmissaoModal.tsx';
import {
  CandidatePhotoAvatar,
  CandidatePhotoLightbox,
  PastaFotosBar,
} from '../components/CandidatePhotoComponents.tsx';
import { CandidateDossierNavigatorModal } from '../components/CandidateDossierNavigatorModal.tsx';
import { TotemPublicacaoModal } from '../components/TotemPublicacaoModal.tsx';
import {
  inferirCategoriaPmrcPorTipo,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';
import {
  AutocompleteCombobox,
  type AutocompleteOption,
} from '../components/AutocompleteCombobox.tsx';
import {
  normalizarTextoEstagio,
  SECRETARIAS_CANONICAS_PMRC,
} from '../services/estagiosNormalizer.ts';

type FiltroSituacao = 'todos' | 'aguardando' | 'convocados' | 'empossados' | 'desistentes';

const ITENS_POR_PAGINA = 50;

function classificarSituacaoGrupo(c: Candidato): Exclude<FiltroSituacao, 'todos'> {
  if (c.status === 'empossado') return 'empossados';
  if (
    c.status === 'desistente' ||
    c.status === 'nao_compareceu' ||
    c.status === 'eliminado' ||
    c.naoCompareceu
  ) {
    return 'desistentes';
  }
  if (
    c.convocado ||
    c.status === 'convocado' ||
    c.status === 'compareceu' ||
    c.status === 'documentacao_pendente' ||
    c.status === 'apto_posse'
  ) {
    return 'convocados';
  }
  return 'aguardando';
}

interface ConcursosPageProps {
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
  onAbrirTotemPreview?: () => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

const STATUS_LABELS: Record<StatusCandidato, string> = {
  habilitado: 'Habilitado',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Doc. pendente',
  apto_posse: 'Apto p/ posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassificado',
  eliminado: 'Eliminado',
};

const EMPTY_FORM = {
  editalCodigo: 'MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO - 01/2023',
  inscricao: '',
  nome: '',
  cpf: '',
  rg: '',
  dataNascimento: '',
  sexo: '',
  email: '',
  telefone: '',
  endereco: '',
  cargoId: '',
  cargoNome: '',
  posicaoAmpla: '',
  posicaoCotaRacial: '',
  posicaoPcd: '',
  notaFinal: '',
  status: 'habilitado' as StatusCandidato,
  convocado: false,
  compareceu: false,
  naoCompareceu: false,
  documentacaoOk: false,
  exameMedicoOk: false,
  tipoConvocacao: 'nao_convocado' as Candidato['tipoConvocacao'],
  processoSolicitacao: '',
  processoAdmissao: '',
  seiNup: '',
  secretariaDestino: '',
  numeracaoConvocacao: '',
  eventoComparecimento: '',
  observacoes: '',
  fotoArquivo: '',
  fotoDocFrente: '',
  fotoDocVerso: '',
  desistenciaData: '',
  desistenciaMomento: '' as '' | MomentoDesistencia,
  desistenciaForma: '' as '' | FormaDesistencia,
  desistenciaMotivo: '',
  desistenciaTermoAssinado: false,
  desistenciaMemorandoNumero: '',
  desistenciaProcessoNumero: '',
  desistenciaDecretoNumero: '',
  desistenciaDecretoData: '',
  desistenciaDecretoDiarioOficial: '',
  portariaNomeacaoNumero: '',
  portariaNomeacaoData: '',
  outrosDocumentosRef: '',
};

export function ConcursosPage({
  onAbrirCentralDocumentos,
  onAbrirTotemPreview,
  onNotify,
  onContextSummary,
}: ConcursosPageProps) {
  const [loading, setLoading] = useState(true);
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [cargos, setCargos] = useState<CargoVaga[]>([]);
  const [admissoes, setAdmissoes] = useState<ServidorAdmissao[]>([]);
  const [configs, setConfigs] = useState<Record<string, ConfiguracaoRH>>({});
  const [indiceConcursos, setIndiceConcursos] = useState<IndiceConcursosResumo | null>(null);
  const [cursorServidor, setCursorServidor] = useState<number | null>(null);
  const [temMaisServidor, setTemMaisServidor] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [carregandoEscopo, setCarregandoEscopo] = useState(false);
  const [baseCompletaEmCache, setBaseCompletaEmCache] = useState(false);
  const [sincronizandoBase, setSincronizandoBase] = useState(false);

  const [aba, setAba] = useState<'ampla' | 'cota_racial' | 'pcd' | 'sgep'>('ampla');
  const [editalFiltro, setEditalFiltro] = useState('');
  const [cargoFiltro, setCargoFiltro] = useState('');
  const [situacaoFiltro, setSituacaoFiltro] = useState<FiltroSituacao>('todos');
  const [busca, setBusca] = useState('');
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [navegadorAberto, setNavegadorAberto] = useState(false);
  const [fichaIndiceAtual, setFichaIndiceAtual] = useState<number>(0);
  const [revelarCpfIds, setRevelarCpfIds] = useState<Record<string, boolean>>({});
  const [exportandoZipId, setExportandoZipId] = useState<string | null>(null);
  const [candPickerPmrc, setCandPickerPmrc] = useState<Candidato | null>(null);
  const [candFotoViewer, setCandFotoViewer] = useState<Candidato | null>(null);
  const [candConsultasModal, setCandConsultasModal] = useState<Candidato | null>(null);
  const [preparandoPmrcKey, setPreparandoPmrcKey] = useState<string | null>(null);
  const [totemModalAberto, setTotemModalAberto] = useState(false);
  const [pmrcDraft, setPmrcDraft] = useState<PmrcBridgeDraftInput | null>(null);

  // Drawer de Cadastro/Edição
  const [modalAberto, setModalAberto] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [form, setForm] = useState(EMPTY_FORM);
  const [mostrarBlocoDesistencia, setMostrarBlocoDesistencia] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Modal de Posse + Ponte SGEP
  const [candidatoPosse, setCandidatoPosse] = useState<Candidato | null>(null);
  const [posseForm, setPosseForm] = useState({
    matricula: '',
    regimeJuridico: 'estatutario' as 'estatutario' | 'temporario' | 'comissionado',
    dataNomeacao: hojeISO(),
    dataPosse: hojeISO(),
    dataExercicio: hojeISO(),
    secretaria: '',
    seiNup: '',
  });
  const [salvandoPosse, setSalvandoPosse] = useState(false);

  async function carregarEscopoServidor(edital: string, cargo: string, forceRefresh = false) {
    setCarregandoEscopo(true);
    try {
      const res = await listarCandidatosPorFiltro({
        editalCodigo: edital || undefined,
        cargoNome: cargo || undefined,
        pageSize: ITENS_POR_PAGINA,
        forceRefresh,
      });
      setCandidatos(res.itens);
      setCursorServidor(res.cursor);
      setTemMaisServidor(res.temMais);
      if (res.origem === 'cache_local') {
        setBaseCompletaEmCache(true);
      }
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao filtrar candidatos.');
    } finally {
      setCarregandoEscopo(false);
    }
  }

  async function carregar(forceRefresh = false) {
    setLoading(true);
    try {
      const [indice, resCands, crgs, adms, cfgs] = await Promise.all([
        obterIndiceConcursos(forceRefresh),
        listarCandidatosPorFiltro({
          editalCodigo: editalFiltro || undefined,
          cargoNome: cargoFiltro || undefined,
          pageSize: ITENS_POR_PAGINA,
          forceRefresh,
        }),
        listarCargosVagas(400),
        listarServidoresAdmissoes(250),
        listarConfiguracoesRH(),
      ]);
      setIndiceConcursos(indice);
      setCandidatos(resCands.itens);
      setCursorServidor(resCands.cursor);
      setTemMaisServidor(resCands.temMais);
      setBaseCompletaEmCache(resCands.origem === 'cache_local');
      setCargos(crgs);
      setAdmissoes(adms);
      setConfigs(cfgs);
      const totalConhecido = indice?.totalCandidatos ?? resCands.itens.length;
      const convocadosConhecidos =
        indice?.totalConvocados ?? resCands.itens.filter((c) => c.convocado).length;
      onContextSummary(
        `Tela Concursos e Candidatos com ${totalConhecido} candidatos (${convocadosConhecidos} convocados) e ${adms.length} servidores na ponte SGEP.`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar candidatos.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCarregarMaisServidor() {
    if (!temMaisServidor || !cursorServidor || carregandoMais) return;
    setCarregandoMais(true);
    try {
      const res = await listarCandidatosPorFiltro({
        editalCodigo: editalFiltro || undefined,
        cargoNome: cargoFiltro || undefined,
        pageSize: ITENS_POR_PAGINA,
        cursorDoc: cursorServidor,
      });
      setCandidatos((prev) => {
        const vistos = new Set(prev.map((c) => c.id));
        const novos = res.itens.filter((c) => !c.id || !vistos.has(c.id));
        return [...prev, ...novos];
      });
      setCursorServidor(res.cursor);
      setTemMaisServidor(res.temMais);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar mais candidatos.');
    } finally {
      setCarregandoMais(false);
    }
  }

  async function handleSincronizarBaseCompleta() {
    if (sincronizandoBase) return;
    setSincronizandoBase(true);
    try {
      const todos = await listarCandidatos(8000, true);
      const indiceAtualizado = await obterIndiceConcursos(false);
      setIndiceConcursos(indiceAtualizado);
      setCandidatos(todos);
      setCursorServidor(null);
      setTemMaisServidor(false);
      setBaseCompletaEmCache(true);
      onNotify(
        'sucesso',
        `Base completa sincronizada e salva em cache local (${todos.length} candidatos). As próximas aberturas e filtros funcionarão instantaneamente sem consumir cota.`
      );
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Não foi possível sincronizar a base completa.'
      );
    } finally {
      setSincronizandoBase(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  // Filtros em cascata: Edital -> Cargo -> Lista / Situação / Busca
  const editaisDisponiveis = useMemo(() => {
    if (indiceConcursos && indiceConcursos.editais.length > 0) {
      return indiceConcursos.editais.map((ed) => ({ codigo: ed.codigo, total: ed.total }));
    }
    const mapa = new Map<string, number>();
    for (const c of candidatos) {
      const ed = (c.editalCodigo || 'Sem edital informado').trim();
      mapa.set(ed, (mapa.get(ed) ?? 0) + 1);
    }
    return Array.from(mapa.entries())
      .map(([codigo, total]) => ({ codigo, total }))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
  }, [indiceConcursos, candidatos]);

  const candidatosNoEdital = useMemo(() => {
    if (!editalFiltro) return candidatos;
    return candidatos.filter(
      (c) => (c.editalCodigo || 'Sem edital informado').trim() === editalFiltro
    );
  }, [candidatos, editalFiltro]);

  const cargosDisponiveis = useMemo(() => {
    if (indiceConcursos && indiceConcursos.editais.length > 0) {
      const mapa = new Map<string, number>();
      const editaisAlvo = editalFiltro
        ? indiceConcursos.editais.filter((e) => e.codigo === editalFiltro)
        : indiceConcursos.editais;
      for (const ed of editaisAlvo) {
        for (const cg of ed.cargos) {
          mapa.set(cg.nome, (mapa.get(cg.nome) ?? 0) + cg.total);
        }
      }
      if (mapa.size > 0) {
        return Array.from(mapa.entries())
          .map(([nome, total]) => ({ nome, total }))
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
      }
    }
    const mapa = new Map<string, number>();
    for (const c of candidatosNoEdital) {
      const cg = (c.cargoNome || 'Cargo não informado').trim();
      mapa.set(cg, (mapa.get(cg) ?? 0) + 1);
    }
    return Array.from(mapa.entries())
      .map(([nome, total]) => ({ nome, total }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  }, [indiceConcursos, editalFiltro, candidatosNoEdital]);

  const opcoesEditalCombo = useMemo<AutocompleteOption[]>(() => {
    return editaisDisponiveis
      .filter((ed) => ed.codigo && ed.codigo !== 'Sem edital informado')
      .map((ed) => ({
        value: ed.codigo,
        sublabel: `${ed.total} candidato(s) cadastrado(s)`,
      }));
  }, [editaisDisponiveis]);

  const opcoesCargoCombo = useMemo<AutocompleteOption[]>(() => {
    const mapa = new Map<string, AutocompleteOption>();
    for (const cg of cargos) {
      const nome = (cg.nome || '').trim();
      if (!nome) continue;
      const k = normalizarTextoEstagio(nome);
      mapa.set(k, {
        value: nome,
        sublabel: `${cg.regime} · ${cg.totalVagas} vaga(s) em lei`,
        badge: 'quadro oficial',
        prioritario: true,
        meta: cg.id || '',
      });
    }
    for (const cd of cargosDisponiveis) {
      const nome = (cd.nome || '').trim();
      if (!nome || nome === 'Cargo não informado') continue;
      const k = normalizarTextoEstagio(nome);
      if (!mapa.has(k)) {
        mapa.set(k, {
          value: nome,
          sublabel: `${cd.total} candidato(s) no edital`,
        });
      }
    }
    return Array.from(mapa.values());
  }, [cargos, cargosDisponiveis]);

  const opcoesSecretariaPosseCombo = useMemo<AutocompleteOption[]>(() => {
    const nomes = new Map<string, string>();
    const contagem = new Map<string, number>();
    for (const sec of SECRETARIAS_CANONICAS_PMRC) {
      nomes.set(normalizarTextoEstagio(sec), sec);
    }
    for (const adm of admissoes) {
      const s = (adm.secretaria || '').replace(/\s+/g, ' ').trim();
      if (!s) continue;
      const k = normalizarTextoEstagio(s);
      if (!nomes.has(k)) nomes.set(k, s);
      contagem.set(k, (contagem.get(k) || 0) + 1);
    }
    return Array.from(nomes.entries())
      .map(([k, label]) => {
        const qtd = contagem.get(k) || 0;
        return {
          value: label,
          sublabel: qtd > 0 ? `${qtd} admissão(ões) na ponte SGEP` : 'Secretaria oficial PMRC',
        };
      })
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [admissoes]);

  const totalCandidatosGeral = indiceConcursos?.totalCandidatos ?? candidatos.length;
  const totalCandidatosNoEdital = useMemo(() => {
    if (indiceConcursos && indiceConcursos.editais.length > 0) {
      if (!editalFiltro) return indiceConcursos.totalCandidatos;
      const found = indiceConcursos.editais.find((e) => e.codigo === editalFiltro);
      if (found) return found.total;
    }
    return candidatosNoEdital.length;
  }, [indiceConcursos, editalFiltro, candidatosNoEdital.length]);

  const candidatosNoEscopo = useMemo(() => {
    if (!cargoFiltro) return candidatosNoEdital;
    return candidatosNoEdital.filter(
      (c) => (c.cargoNome || 'Cargo não informado').trim() === cargoFiltro
    );
  }, [candidatosNoEdital, cargoFiltro]);

  const resumoListas = useMemo(() => {
    const calcular = (itens: Candidato[]) => {
      let aguardando = 0;
      let convocados = 0;
      for (const item of itens) {
        const g = classificarSituacaoGrupo(item);
        if (g === 'aguardando') aguardando += 1;
        else if (g === 'convocados') convocados += 1;
      }
      return { total: itens.length, aguardando, convocados };
    };

    const amplaItens = candidatosNoEscopo;
    const cotaItens = candidatosNoEscopo.filter((c) => (c.posicaoCotaRacial ?? 0) > 0);
    const pcdItens = candidatosNoEscopo.filter((c) => (c.posicaoPcd ?? 0) > 0);

    let empossados = 0;
    let desistentes = 0;
    let convocadosEmAndamento = 0;
    for (const c of candidatosNoEscopo) {
      const g = classificarSituacaoGrupo(c);
      if (g === 'empossados') empossados += 1;
      else if (g === 'desistentes') desistentes += 1;
      else if (g === 'convocados') convocadosEmAndamento += 1;
    }

    return {
      ampla: calcular(amplaItens),
      cota: calcular(cotaItens),
      pcd: calcular(pcdItens),
      empossados,
      desistentes,
      convocadosEmAndamento,
    };
  }, [candidatosNoEscopo]);

  const listaFiltrada = useMemo(() => {
    if (aba === 'sgep') return [];
    let ordenada = classificarCandidatosPorLista(candidatosNoEscopo, aba);
    if (situacaoFiltro !== 'todos') {
      ordenada = ordenada.filter((c) => classificarSituacaoGrupo(c) === situacaoFiltro);
    }
    const q = busca.trim().toLowerCase();
    if (!q) return ordenada;
    const qDigits = q.replace(/\D/g, '');
    return ordenada.filter(
      (c) =>
        c.nome.toLowerCase().includes(q) ||
        c.cargoNome.toLowerCase().includes(q) ||
        c.editalCodigo.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && c.cpf.includes(qDigits)) ||
        (c.inscricao?.toLowerCase().includes(q) ?? false) ||
        (c.processoSolicitacao?.toLowerCase().includes(q) ?? false) ||
        (c.seiNup?.toLowerCase().includes(q) ?? false) ||
        (c.secretariaDestino?.toLowerCase().includes(q) ?? false)
    );
  }, [candidatosNoEscopo, aba, situacaoFiltro, busca]);

  useEffect(() => {
    setPaginaAtual(1);
    setFichaIndiceAtual(0);
  }, [aba, editalFiltro, cargoFiltro, situacaoFiltro, busca]);

  function abrirNavegadorNoIndice(indice: number) {
    setFichaIndiceAtual(indice);
    setNavegadorAberto(true);
  }

  const totalPaginas = Math.max(1, Math.ceil(listaFiltrada.length / ITENS_POR_PAGINA));
  const paginaSegura = Math.min(paginaAtual, totalPaginas);
  const inicioPagina = (paginaSegura - 1) * ITENS_POR_PAGINA;
  const listaPaginada = useMemo(
    () => listaFiltrada.slice(inicioPagina, inicioPagina + ITENS_POR_PAGINA),
    [listaFiltrada, inicioPagina]
  );

  const temFiltrosAtivos = Boolean(
    editalFiltro || cargoFiltro || situacaoFiltro !== 'todos' || busca.trim()
  );

  const tituloListaNavegador = useMemo(() => {
    const listaNome =
      aba === 'cota_racial' ? 'Cota Racial' : aba === 'pcd' ? 'PcD' : 'Ampla Concorrência';
    const sitNome =
      situacaoFiltro === 'aguardando'
        ? 'Aguardando convocação'
        : situacaoFiltro === 'convocados'
          ? 'Convocados'
          : situacaoFiltro === 'empossados'
            ? 'Empossados'
            : situacaoFiltro === 'desistentes'
              ? 'Desistentes / Faltosos'
              : null;
    return [listaNome, cargoFiltro || null, sitNome].filter(Boolean).join(' · ');
  }, [aba, cargoFiltro, situacaoFiltro]);

  function handleTrocarEdital(novoEdital: string) {
    setEditalFiltro(novoEdital);
    let proximoCargo = cargoFiltro;
    if (novoEdital && cargoFiltro) {
      const existeNoIndice = indiceConcursos?.editais
        .find((e) => e.codigo === novoEdital)
        ?.cargos.some((cg) => cg.nome === cargoFiltro);
      const existeNaMemoria = candidatos.some(
        (c) =>
          (c.editalCodigo || 'Sem edital informado').trim() === novoEdital &&
          (c.cargoNome || 'Cargo não informado').trim() === cargoFiltro
      );
      if (!existeNoIndice && !existeNaMemoria) {
        proximoCargo = '';
        setCargoFiltro('');
      }
    }
    if (!baseCompletaEmCache) {
      void carregarEscopoServidor(novoEdital, proximoCargo);
    }
  }

  function handleTrocarCargo(novoCargo: string) {
    setCargoFiltro(novoCargo);
    if (!baseCompletaEmCache) {
      void carregarEscopoServidor(editalFiltro, novoCargo);
    }
  }

  function limparFiltros() {
    const tinhaEscopo = Boolean(editalFiltro || cargoFiltro);
    setEditalFiltro('');
    setCargoFiltro('');
    setSituacaoFiltro('todos');
    setBusca('');
    if (tinhaEscopo && !baseCompletaEmCache) {
      void carregarEscopoServidor('', '');
    }
  }

  function abrirNovo() {
    setEditId(undefined);
    setForm(EMPTY_FORM);
    setMostrarBlocoDesistencia(false);
    setModalAberto(true);
  }

  function abrirEdicao(c: Candidato) {
    setEditId(c.id);
    const temDadosDesistencia = Boolean(
      c.status === 'desistente' ||
        c.status === 'nao_compareceu' ||
        c.status === 'eliminado' ||
        c.desistenciaDecretoNumero ||
        c.desistenciaDecretoData ||
        c.desistenciaMemorandoNumero ||
        c.desistenciaProcessoNumero ||
        c.desistenciaData ||
        c.desistenciaMotivo
    );
    setMostrarBlocoDesistencia(temDadosDesistencia);
    setForm({
      editalCodigo: c.editalCodigo,
      inscricao: c.inscricao ?? '',
      nome: c.nome,
      cpf: formatarCPF(c.cpf),
      rg: c.rg ?? '',
      dataNascimento: (() => {
        const raw = (c.dataNascimento ?? '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
        const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        return br ? `${br[3]}-${br[2]}-${br[1]}` : raw;
      })(),
      sexo: c.sexo ?? '',
      email: c.email ?? '',
      telefone: c.telefone ?? '',
      endereco: c.endereco ?? '',
      cargoId: c.cargoId ?? '',
      cargoNome: c.cargoNome,
      posicaoAmpla: c.posicaoAmpla ? String(c.posicaoAmpla) : '',
      posicaoCotaRacial: c.posicaoCotaRacial ? String(c.posicaoCotaRacial) : '',
      posicaoPcd: c.posicaoPcd ? String(c.posicaoPcd) : '',
      notaFinal: c.notaFinal ? String(c.notaFinal) : '',
      status: c.status,
      convocado: c.convocado,
      compareceu: c.compareceu,
      naoCompareceu: c.naoCompareceu,
      documentacaoOk: c.documentacaoOk,
      exameMedicoOk: Boolean(c.exameMedicoOk),
      tipoConvocacao: c.tipoConvocacao,
      processoSolicitacao: c.processoSolicitacao ?? '',
      processoAdmissao: c.processoAdmissao ?? '',
      seiNup: c.seiNup ?? '',
      secretariaDestino: c.secretariaDestino ?? '',
      numeracaoConvocacao: c.numeracaoConvocacao ?? '',
      eventoComparecimento: c.eventoComparecimento ?? '',
      observacoes: c.observacoes ?? '',
      fotoArquivo: c.fotoArquivo ?? '',
      fotoDocFrente: c.fotoDocFrente ?? '',
      fotoDocVerso: c.fotoDocVerso ?? '',
      desistenciaData: c.desistenciaData ?? '',
      desistenciaMomento: c.desistenciaMomento ?? '',
      desistenciaForma: c.desistenciaForma ?? '',
      desistenciaMotivo: c.desistenciaMotivo ?? '',
      desistenciaTermoAssinado: Boolean(c.desistenciaTermoAssinado),
      desistenciaMemorandoNumero: c.desistenciaMemorandoNumero ?? '',
      desistenciaProcessoNumero: c.desistenciaProcessoNumero ?? '',
      desistenciaDecretoNumero: c.desistenciaDecretoNumero ?? '',
      desistenciaDecretoData: c.desistenciaDecretoData ?? '',
      desistenciaDecretoDiarioOficial: c.desistenciaDecretoDiarioOficial ?? '',
      portariaNomeacaoNumero: c.portariaNomeacaoNumero ?? '',
      portariaNomeacaoData: c.portariaNomeacaoData ?? '',
      outrosDocumentosRef: c.outrosDocumentosRef ?? '',
    });
    setModalAberto(true);
  }

  // Regra legada Seleção111_AfterUpdate: exclusividade mútua com resolução imediata
  function handleTogglePresenca(campo: 'naoCompareceu' | 'compareceu' | 'documentacaoOk', valor: boolean) {
    setForm((prev) => {
      const next = { ...prev, [campo]: valor };
      if (campo === 'naoCompareceu' && valor) {
        next.compareceu = false;
        next.documentacaoOk = false;
        next.status = 'nao_compareceu';
      } else if ((campo === 'compareceu' || campo === 'documentacaoOk') && valor) {
        next.naoCompareceu = false;
        if (next.status === 'nao_compareceu') next.status = 'compareceu';
      }
      return next;
    });
  }

  async function handleSalvar(e: React.FormEvent) {
    e.preventDefault();
    if (!validarCPF(form.cpf)) {
      onNotify('erro', 'CPF inválido. Informe um CPF válido de 11 dígitos.');
      return;
    }
    const check = validarExclusividadePresenca({
      naoCompareceu: form.naoCompareceu,
      compareceu: form.compareceu,
      documentacaoOk: form.documentacaoOk,
    });
    if (!check.valido) {
      onNotify('erro', check.erro || 'Conflito nas marcações de presença.');
      return;
    }

    setSalvando(true);
    try {
      await salvarCandidato(
        {
          editalCodigo: form.editalCodigo,
          inscricao: form.inscricao || undefined,
          nome: form.nome,
          cpf: form.cpf,
          rg: form.rg || undefined,
          dataNascimento: form.dataNascimento || undefined,
          sexo: form.sexo || undefined,
          email: form.email || undefined,
          telefone: form.telefone || undefined,
          endereco: form.endereco || undefined,
          cargoId: form.cargoId || undefined,
          cargoNome: form.cargoNome,
          posicaoAmpla: form.posicaoAmpla ? Number(form.posicaoAmpla) : undefined,
          posicaoCotaRacial: form.posicaoCotaRacial ? Number(form.posicaoCotaRacial) : undefined,
          posicaoPcd: form.posicaoPcd ? Number(form.posicaoPcd) : undefined,
          notaFinal: form.notaFinal ? Number(form.notaFinal.replace(',', '.')) : undefined,
          status: form.status,
          convocado: form.convocado,
          compareceu: form.compareceu,
          naoCompareceu: form.naoCompareceu,
          documentacaoOk: form.documentacaoOk,
          exameMedicoOk: form.exameMedicoOk,
          tipoConvocacao: form.tipoConvocacao,
          processoSolicitacao: form.processoSolicitacao || undefined,
          processoAdmissao: form.processoAdmissao || undefined,
          seiNup: form.seiNup || undefined,
          secretariaDestino: form.secretariaDestino || undefined,
          numeracaoConvocacao: form.numeracaoConvocacao || undefined,
          eventoComparecimento: form.eventoComparecimento || undefined,
          observacoes: form.observacoes || undefined,
          fotoArquivo: form.fotoArquivo.trim(),
          fotoDocFrente: form.fotoDocFrente.trim(),
          fotoDocVerso: form.fotoDocVerso.trim(),
          desistenciaData: form.desistenciaData.trim(),
          desistenciaMomento: form.desistenciaMomento || undefined,
          desistenciaForma: form.desistenciaForma || undefined,
          desistenciaMotivo: form.desistenciaMotivo.trim(),
          desistenciaTermoAssinado: form.desistenciaTermoAssinado,
          desistenciaMemorandoNumero: form.desistenciaMemorandoNumero.trim(),
          desistenciaProcessoNumero: form.desistenciaProcessoNumero.trim(),
          desistenciaDecretoNumero: form.desistenciaDecretoNumero.trim(),
          desistenciaDecretoData: form.desistenciaDecretoData.trim(),
          desistenciaDecretoDiarioOficial: form.desistenciaDecretoDiarioOficial.trim(),
          portariaNomeacaoNumero: form.portariaNomeacaoNumero.trim(),
          portariaNomeacaoData: form.portariaNomeacaoData.trim(),
          outrosDocumentosRef: form.outrosDocumentosRef.trim(),
        },
        editId
      );
      setModalAberto(false);
      onNotify('sucesso', `Candidato ${form.nome} salvo com sucesso.`);
      await carregar();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar candidato.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleAlternarCpf(c: Candidato) {
    if (!c.id) return;
    const novoEstado = !revelarCpfIds[c.id];
    setRevelarCpfIds((prev) => ({ ...prev, [c.id!]: novoEstado }));
    if (novoEstado) {
      await registrarAuditoriaLGPD({
        acao: 'revelar_cpf',
        entidade: 'candidatos',
        entidadeId: c.id,
        resumo: `CPF revelado temporariamente na tela para o candidato ${c.nome}`,
      });
    }
  }

  async function handleCopiarWhatsApp(c: Candidato) {
    const templatePadrao =
      CATALOGO_MODELOS_PADRAO.find((t) => t.codigo === 'whatsapp_convocacao')?.corpoTemplate ?? '';
    const msg = interpolarTemplate(templatePadrao, {
      CANDIDATO_NOME: c.nome,
      CARGO_NOME: c.cargoNome,
      EDITAL_CODIGO: c.editalCodigo,
      EVENTO_COMPARECIMENTO: c.eventoComparecimento || 'Conforme convocação oficial',
      DATA_EXTENSO: formatarDataExtensoPTBR(),
    });
    const ok = await copiarTextoPlano(msg);
    onNotify(
      ok ? 'sucesso' : 'erro',
      ok
        ? `Mensagem de WhatsApp de ${c.nome} copiada! Cole diretamente no WhatsApp.`
        : 'Não foi possível copiar para a área de transferência.'
    );
  }

  async function handleBaixarPacote8Pdfs(c: Candidato) {
    if (!c.id) return;
    setExportandoZipId(c.id);
    try {
      const { blob, nomeArquivo, quantidade } = await gerarZipPacoteAdmissional(c, {
        orgaoNome: configs.institucional_prefeitura?.orgaoNome,
        cnpj: configs.institucional_prefeitura?.cnpj,
        enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        comissaoHeteroidentificacao: configs.comissao_heteroidentificacao?.textoConteudo,
        assinanteDiretorNome: configs.assinantes_oficiais?.assinanteDiretorNome,
        assinanteDiretorCargo: configs.assinantes_oficiais?.assinanteDiretorCargo,
      });
      baixarBlob(blob, nomeArquivo);
      await registrarAuditoriaLGPD({
        acao: 'exportar_zip',
        entidade: 'candidatos',
        entidadeId: c.id,
        resumo: `Exportado pacote admissional com ${quantidade} PDFs para ${c.nome}`,
      });
      onNotify('sucesso', `Pacote admissional (${quantidade} PDFs em .zip) gerado para ${c.nome}.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar pacote de PDFs.');
    } finally {
      setExportandoZipId(null);
    }
  }

  async function handleEnviarDocAdmissionalDocsPmrc(
    c: Candidato,
    spec: DocumentoAdmissionalSpec
  ) {
    const key = `${c.id}-${spec.codigoArquivo}`;
    setPreparandoPmrcKey(key);
    try {
      const pdfBlob = await gerarPdfAdmissional(spec, c, {
        orgaoNome: configs.institucional_prefeitura?.orgaoNome,
        cnpj: configs.institucional_prefeitura?.cnpj,
        enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        comissaoHeteroidentificacao: configs.comissao_heteroidentificacao?.textoConteudo,
        assinanteDiretorNome: configs.assinantes_oficiais?.assinanteDiretorNome,
        assinanteDiretorCargo: configs.assinantes_oficiais?.assinanteDiretorCargo,
      });
      const inferido = inferirCategoriaPmrcPorTipo(spec.titulo);
      const nomeLimpo = c.nome.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
      setCandPickerPmrc(null);
      setPmrcDraft({
        idExterno: `SGRH-ADM-${c.id || Date.now()}-${spec.codigoArquivo}`,
        numeroExterno: c.numeracaoConvocacao || '',
        titulo: `${spec.titulo} — ${c.nome}`,
        assunto: `${spec.titulo} (${c.cargoNome} — ${c.editalCodigo})`,
        processoSei: c.seiNup || c.processoSolicitacao || '',
        secretaria: c.secretariaDestino || 'Secretaria Municipal de Administração',
        categoriaOrigem: inferido.categoriaOrigem,
        tipoDocumentoSugerido: inferido.tipoDocumentoSugerido,
        servidorAlvo: {
          nome: c.nome,
          matricula: '',
          cargo: c.cargoNome,
        },
        dataDocumento: hojeISO(),
        conteudoTexto: [
          spec.titulo,
          spec.subtitulo,
          `Candidato(a): ${c.nome} | Cargo: ${c.cargoNome} | Edital: ${c.editalCodigo}`,
          ...spec.paragrafos,
        ].join('\n\n'),
        dadosEstruturados: {
          tipoMovimentacao: spec.titulo,
          lotacao: c.secretariaDestino || 'Secretaria Municipal de Administração',
          vinculo: 'Candidato em Processo Admissional',
          baseLegal: spec.subtitulo,
        },
        pdfNomeArquivo: `${nomeLimpo}_${spec.codigoArquivo}.pdf`,
        pdfBlob,
      });
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao preparar documento admissional para o Docs PMRC.'
      );
    } finally {
      setPreparandoPmrcKey(null);
    }
  }

  async function handleEnviarTermoPosseDocsPmrc(adm: ServidorAdmissao) {
    const key = `posse-${adm.id || adm.nome}`;
    setPreparandoPmrcKey(key);
    try {
      const corpo = [
        `TERMO DE POSSE E ENTRADA EM EXERCÍCIO`,
        '',
        `Aos ${formatarDataExtensoPTBR(adm.dataPosse)}, na Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ, compareceu ${adm.nome.toUpperCase()} (CPF ${adm.cpfMascarado}), aprovado(a) no ${adm.editalCodigo || 'Concurso Público vigente'}, para tomar posse no cargo público de ${adm.cargoNome}, sob o regime jurídico ${adm.regimeJuridico}, matrícula nº ${adm.matricula || 'a atribuir'}, com lotação na ${adm.secretaria}.`,
        '',
        `Data de Posse: ${formatarDataBR(adm.dataPosse)}`,
        `Data de Entrada em Exercício: ${formatarDataBR(adm.dataExercicio)}`,
        adm.estagioProbatorioFimPrevisto
          ? `Término previsto do Estágio Probatório (+36 meses, Art. 41 CF/88): ${formatarDataBR(adm.estagioProbatorioFimPrevisto)}`
          : '',
        adm.seiNup ? `Processo SEI: ${adm.seiNup}` : '',
        '',
        `O(A) empossado(a) prestou o compromisso legal de bem e fielmente desempenhar as atribuições do cargo, nos termos do Estatuto dos Servidores Públicos Municipais de Rio Claro/RJ.`,
      ]
        .filter(Boolean)
        .join('\n');

      const pdfBlob = await gerarPdfTextoOficial({
        titulo: 'TERMO DE POSSE E ENTRADA EM EXERCÍCIO',
        subtitulo: `${adm.cargoNome} • ${adm.secretaria}`,
        corpo,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });
      const nomeLimpo = adm.nome.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
      setPmrcDraft({
        idExterno: `SGRH-POSSE-${adm.id || Date.now()}`,
        numeroExterno: adm.matricula || '',
        titulo: `Termo de Posse e Entrada em Exercício — ${adm.nome}`,
        assunto: `Posse e Exercício no cargo de ${adm.cargoNome} (${adm.secretaria})`,
        processoSei: adm.seiNup || '',
        secretaria: adm.secretaria,
        categoriaOrigem: 'TERMO_POSSE_EXERCICIO',
        tipoDocumentoSugerido: 'TERMO',
        servidorAlvo: {
          nome: adm.nome,
          matricula: adm.matricula || '',
          cargo: adm.cargoNome,
        },
        dataDocumento: adm.dataPosse || hojeISO(),
        conteudoTexto: corpo,
        dadosEstruturados: {
          tipoMovimentacao: 'Termo de Posse e Entrada em Exercício',
          vigenciaInicio: formatarDataBR(adm.dataExercicio),
          vigenciaFim: adm.estagioProbatorioFimPrevisto
            ? formatarDataBR(adm.estagioProbatorioFimPrevisto)
            : '',
          lotacao: adm.secretaria,
          vinculo:
            adm.regimeJuridico === 'estatutario'
              ? 'Estatutário Efetivo'
              : adm.regimeJuridico === 'comissionado'
                ? 'Cargo em Comissão'
                : 'Contrato Temporário',
          baseLegal: 'Art. 41 da CF/88 e Estatuto dos Servidores Públicos Municipais',
        },
        pdfNomeArquivo: `Termo_Posse_Exercicio_${nomeLimpo}.pdf`,
        pdfBlob,
      });
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao gerar Termo de Posse para o Docs PMRC.'
      );
    } finally {
      setPreparandoPmrcKey(null);
    }
  }

  function abrirModalPosse(c: Candidato) {
    setCandidatoPosse(c);
    setPosseForm({
      matricula: '',
      regimeJuridico: 'estatutario',
      dataNomeacao: hojeISO(),
      dataPosse: hojeISO(),
      dataExercicio: hojeISO(),
      secretaria: c.secretariaDestino || 'Secretaria Municipal de Educação',
      seiNup: c.seiNup || c.processoSolicitacao || '',
    });
  }

  async function handleConfirmarPosse(e: React.FormEvent) {
    e.preventDefault();
    if (!candidatoPosse) return;
    setSalvandoPosse(true);
    try {
      await empossarCandidatoComPonteSGEP({
        candidato: candidatoPosse,
        matricula: posseForm.matricula || undefined,
        regimeJuridico: posseForm.regimeJuridico,
        dataNomeacao: posseForm.dataNomeacao || undefined,
        dataPosse: posseForm.dataPosse,
        dataExercicio: posseForm.dataExercicio,
        secretaria: posseForm.secretaria,
        seiNup: posseForm.seiNup || undefined,
      });
      setCandidatoPosse(null);
      onNotify(
        'sucesso',
        `Posse de ${candidatoPosse.nome} registrada e enviada à Ponte do Estágio Probatório (SGEP).`
      );
      await carregar();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar posse.');
    } finally {
      setSalvandoPosse(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Barra de Controles e Abas */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              ['ampla', `Ampla (${resumoListas.ampla.total})`],
              ['cota_racial', `Cota Racial (${resumoListas.cota.total})`],
              ['pcd', `PcD (${resumoListas.pcd.total})`],
              ['sgep', `Ponte SGEP (${admissoes.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAba(id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                aba === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {aba !== 'sgep' && (
            <>
              <button
                type="button"
                disabled={sincronizandoBase}
                onClick={() => void handleSincronizarBaseCompleta()}
                title="Baixa e atualiza a base completa no cache local do navegador para filtros instantâneos"
                className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 text-slate-700 text-sm font-medium rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <RefreshCw
                  className={`w-4 h-4 text-blue-900 ${sincronizandoBase ? 'animate-spin' : ''}`}
                />
                {sincronizandoBase
                  ? 'Sincronizando...'
                  : baseCompletaEmCache
                    ? 'Atualizar cache'
                    : 'Sincronizar base'}
              </button>
              <button
                type="button"
                disabled={candidatos.length === 0}
                onClick={() => abrirNavegadorNoIndice(0)}
                className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 text-slate-800 text-sm font-medium rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <BookOpen className="w-4 h-4 text-blue-900" />
                Navegar fichas
              </button>
            </>
          )}
          {onAbrirCentralDocumentos && (
            <button
              type="button"
              onClick={() =>
                onAbrirCentralDocumentos({
                  categoria: 'cartas_checklists',
                  origemLabel: 'Concursos & Admissões',
                })
              }
              className="min-h-[40px] px-3.5 py-2 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <FileText className="w-4 h-4" />
              Central de Documentos
            </button>
          )}
          <button
            type="button"
            onClick={() => setTotemModalAberto(true)}
            title="Publicar e configurar a tela pública externa de consulta no Totem 49 polegadas"
            className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <MonitorSmartphone className="w-4 h-4 text-blue-900" />
            Totem Público
          </button>
          <button
            type="button"
            onClick={abrirNovo}
            className="min-h-[40px] px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Novo candidato
          </button>
        </div>
      </div>

      {/* Filtros Rápidos em Cascata + Resumo de Remanescentes por Lista */}
      {aba !== 'sgep' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Edital / Concurso
                </label>
                <select
                  value={editalFiltro}
                  onChange={(e) => handleTrocarEdital(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                >
                  <option value="">Todos os editais ({totalCandidatosGeral})</option>
                  {editaisDisponiveis.map((ed) => (
                    <option key={ed.codigo} value={ed.codigo}>
                      {ed.codigo} ({ed.total})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Cargo ({cargosDisponiveis.length})
                </label>
                <select
                  value={cargoFiltro}
                  onChange={(e) => handleTrocarCargo(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                >
                  <option value="">Todos os cargos ({totalCandidatosNoEdital})</option>
                  {cargosDisponiveis.map((cg) => (
                    <option key={cg.nome} value={cg.nome}>
                      {cg.nome} ({cg.total})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Situação na fila
                </label>
                <select
                  value={situacaoFiltro}
                  onChange={(e) => setSituacaoFiltro(e.target.value as FiltroSituacao)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                >
                  <option value="todos">Todas as situações</option>
                  <option value="aguardando">Aguardando convocação</option>
                  <option value="convocados">Convocados (em andamento)</option>
                  <option value="empossados">Empossados</option>
                  <option value="desistentes">Desistentes / Faltosos / Eliminados</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Busca rápida
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Nome, CPF, processo, secretaria..."
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <p className="tabular-nums flex flex-wrap items-center gap-1.5">
                {carregandoEscopo && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />}
                <span>
                  <strong className="font-semibold text-slate-900">{listaFiltrada.length}</strong>{' '}
                  {listaFiltrada.length === 1 ? 'candidato carregado' : 'candidatos carregados'}
                  {!baseCompletaEmCache && temMaisServidor && !cargoFiltro
                    ? ' (selecione um cargo ou clique em "Carregar mais 50" para economizar cota)'
                    : ' · Clique no nome ou em Ficha para folhear com as setas do teclado'}
                </span>
              </p>
              {temFiltrosAtivos && (
                <button
                  type="button"
                  onClick={limparFiltros}
                  className="inline-flex items-center gap-1.5 font-medium text-blue-900 hover:underline"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpar filtros
                </button>
              )}
            </div>
          </div>

          {/* Resumo de Remanescentes por Lista */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <button
                type="button"
                onClick={() => setAba('ampla')}
                className={`p-4 text-left transition-colors ${
                  aba === 'ampla' ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                }`}
              >
                <p className="text-xs font-medium text-slate-500">Ampla Concorrência</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {resumoListas.ampla.aguardando}{' '}
                  <span className="text-xs font-medium text-slate-500">aguardando</span>
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {resumoListas.ampla.convocados} convocados · {resumoListas.ampla.total} na lista
                </p>
              </button>

              <button
                type="button"
                onClick={() => setAba('cota_racial')}
                className={`p-4 text-left transition-colors ${
                  aba === 'cota_racial' ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                }`}
              >
                <p className="text-xs font-medium text-slate-500">Cota Racial (20%)</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {resumoListas.cota.aguardando}{' '}
                  <span className="text-xs font-medium text-slate-500">aguardando</span>
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {resumoListas.cota.convocados} convocados · {resumoListas.cota.total} na lista
                </p>
              </button>

              <button
                type="button"
                onClick={() => setAba('pcd')}
                className={`p-4 text-left transition-colors ${
                  aba === 'pcd' ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                }`}
              >
                <p className="text-xs font-medium text-slate-500">Pessoa com Deficiência (PcD)</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {resumoListas.pcd.aguardando}{' '}
                  <span className="text-xs font-medium text-slate-500">aguardando</span>
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {resumoListas.pcd.convocados} convocados · {resumoListas.pcd.total} na lista
                </p>
              </button>

              <div className="p-4 text-left">
                <p className="text-xs font-medium text-slate-500">Desfechos no Escopo</p>
                <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                  {resumoListas.empossados}{' '}
                  <span className="text-xs font-medium text-slate-500">empossados</span>
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {resumoListas.convocadosEmAndamento} em trâmite · {resumoListas.desistentes}{' '}
                  desist./aus.
                </p>
              </div>
            </div>
          </div>

          {/* Banco Local de Fotos dos Candidatos */}
          <PastaFotosBar />
        </div>
      )}

      {/* Conteúdo Principal */}
      {aba === 'sgep' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Servidores Empossados — Ponte de Estágio Probatório (SGEP)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Registros gerados na posse já com o marco legal de +36 meses (Art. 41 CF/88) prontos
              para sincronização com o sistema SGEP.
            </p>
          </div>
          {/* Lista Mobile Ponte SGEP (< md) */}
          <div className="md:hidden divide-y divide-slate-200">
            {admissoes.length === 0 ? (
              <p className="py-10 px-4 text-center text-sm text-slate-500">
                Nenhuma posse registrada ainda. Use o botão "Posse / SGEP" em um candidato aprovado.
              </p>
            ) : (
              admissoes.map((adm) => {
                const keyPosse = `posse-${adm.id || adm.nome}`;
                return (
                  <div key={adm.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 text-sm">{adm.nome}</p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {adm.cargoNome} · {adm.secretaria}
                        </p>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                        {adm.estagioProbatorioStatus === 'pendente_integracao'
                          ? 'Pronto SGEP'
                          : adm.estagioProbatorioStatus}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 font-mono tabular-nums">
                      <div>
                        <span className="text-slate-400 font-sans block text-[11px]">Exercício</span>
                        {formatarDataBR(adm.dataExercicio)}
                      </div>
                      <div>
                        <span className="text-slate-400 font-sans block text-[11px]">Probatório (+36m)</span>
                        <span className="text-blue-900 font-medium">
                          {adm.estagioProbatorioFimPrevisto
                            ? formatarDataBR(adm.estagioProbatorioFimPrevisto)
                            : 'N/A'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={preparandoPmrcKey === keyPosse}
                      onClick={() => void handleEnviarTermoPosseDocsPmrc(adm)}
                      className="w-full min-h-[42px] px-3 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      {preparandoPmrcKey === keyPosse ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Enviar Termo de Posse ao Docs PMRC
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Servidor</th>
                  <th className="py-3 px-4">Cargo / Secretaria</th>
                  <th className="py-3 px-4">Matrícula · Regime</th>
                  <th className="py-3 px-4">Exercício</th>
                  <th className="py-3 px-4">Término Probatório (+36m)</th>
                  <th className="py-3 px-4">Situação SGEP</th>
                  <th className="py-3 px-4 text-right">Docs PMRC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {admissoes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Nenhuma posse registrada ainda. Use o botão "Posse / SGEP" em um candidato
                      aprovado para criar o vínculo automaticamente.
                    </td>
                  </tr>
                ) : (
                  admissoes.map((adm) => {
                    const keyPosse = `posse-${adm.id || adm.nome}`;
                    return (
                      <tr key={adm.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{adm.nome}</p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums">
                            {adm.cpfMascarado} {adm.seiNup ? `· SEI ${adm.seiNup}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-slate-900">{adm.cargoNome}</p>
                          <p className="text-xs text-slate-500">{adm.secretaria}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 font-mono tabular-nums">
                          {adm.matricula || 'A gerar'} · {adm.regimeJuridico}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums">
                          {formatarDataBR(adm.dataExercicio)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-medium text-blue-900 tabular-nums">
                          {adm.estagioProbatorioFimPrevisto
                            ? formatarDataBR(adm.estagioProbatorioFimPrevisto)
                            : 'Não aplicável'}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-emerald-700">
                          {adm.estagioProbatorioStatus === 'pendente_integracao'
                            ? 'Pronto para SGEP'
                            : adm.estagioProbatorioStatus}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={preparandoPmrcKey === keyPosse}
                            onClick={() => void handleEnviarTermoPosseDocsPmrc(adm)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {preparandoPmrcKey === keyPosse ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            Termo Posse
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Visão em Cartões Otimizada para Celular (< md) */}
          <div className="md:hidden divide-y divide-slate-200">
            {loading ? (
              <p className="py-10 px-4 text-center text-sm text-slate-500">
                Carregando candidatos...
              </p>
            ) : listaFiltrada.length === 0 ? (
              <p className="py-10 px-4 text-center text-sm text-slate-500">
                Nenhum candidato encontrado nesta lista. Ajuste os filtros ou importe planilhas.
              </p>
            ) : (
              listaPaginada.map((c, idxPagina) => {
                const indiceGlobal = inicioPagina + idxPagina;
                const pos =
                  aba === 'cota_racial'
                    ? c.posicaoCotaRacial
                    : aba === 'pcd'
                      ? c.posicaoPcd
                      : c.posicaoAmpla;
                const cpfVisivel = Boolean(c.id && revelarCpfIds[c.id]);
                const statusColor =
                  c.status === 'empossado'
                    ? 'text-emerald-700'
                    : c.naoCompareceu || c.status === 'eliminado' || c.status === 'desistente'
                      ? 'text-red-700'
                      : c.convocado
                        ? 'text-blue-900'
                        : 'text-slate-700';

                return (
                  <article key={c.id} className="p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <CandidatePhotoAvatar
                        candidato={c}
                        size="md"
                        onOpenViewer={() => setCandFotoViewer(c)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => abrirNavegadorNoIndice(indiceGlobal)}
                            className="font-semibold text-sm text-slate-900 hover:text-blue-900 text-left leading-snug"
                          >
                            {c.nome}
                          </button>
                          <span className="font-mono text-xs font-bold text-blue-900 tabular-nums shrink-0">
                            {pos ? `${pos}º` : '—'}
                          </span>
                        </div>

                        <p className="text-xs font-medium text-slate-700 mt-0.5 truncate">
                          {c.cargoNome}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{c.editalCodigo}</p>

                        <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums mt-1 flex-wrap">
                          <span>{cpfVisivel ? formatarCPF(c.cpf) : c.cpfMascarado}</span>
                          <button
                            type="button"
                            onClick={() => handleAlternarCpf(c)}
                            aria-label={cpfVisivel ? 'Ocultar CPF' : 'Revelar CPF'}
                            className="p-1 text-slate-400 hover:text-slate-700"
                          >
                            {cpfVisivel ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span className={`font-sans font-semibold ${statusColor}`}>
                            · {STATUS_LABELS[c.status]}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => abrirNavegadorNoIndice(indiceGlobal)}
                        className="min-h-[42px] px-3 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        Abrir ficha
                      </button>
                      <button
                        type="button"
                        onClick={() => abrirEdicao(c)}
                        className="min-h-[42px] px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Editar
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleCopiarWhatsApp(c)}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => setCandPickerPmrc(c)}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 rounded-md inline-flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Docs PMRC
                      </button>
                      {c.status !== 'empossado' && (
                        <button
                          type="button"
                          onClick={() => abrirModalPosse(c)}
                          className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 rounded-md inline-flex items-center gap-1"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Posse
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Tabela Desktop (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 w-16">Pos.</th>
                  <th className="py-3 px-4">Candidato / CPF (LGPD)</th>
                  <th className="py-3 px-4">Cargo / Edital</th>
                  <th className="py-3 px-4">Situação / Presença</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Carregando candidatos...
                    </td>
                  </tr>
                ) : listaFiltrada.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Nenhum candidato encontrado nesta lista. Cadastre manualmente ou utilize o
                      Importador de Planilhas.
                    </td>
                  </tr>
                ) : (
                  listaPaginada.map((c, idxPagina) => {
                    const indiceGlobal = inicioPagina + idxPagina;
                    const pos =
                      aba === 'cota_racial'
                        ? c.posicaoCotaRacial
                        : aba === 'pcd'
                          ? c.posicaoPcd
                          : c.posicaoAmpla;
                    const cpfVisivel = Boolean(c.id && revelarCpfIds[c.id]);

                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-700 tabular-nums">
                          {pos ? `${pos}º` : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <CandidatePhotoAvatar
                              candidato={c}
                              size="md"
                              onOpenViewer={() => setCandFotoViewer(c)}
                            />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => abrirNavegadorNoIndice(indiceGlobal)}
                                className="font-medium text-slate-900 hover:text-blue-900 text-left"
                              >
                                {c.nome}
                              </button>
                              <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums mt-0.5 flex-wrap">
                                <span>{cpfVisivel ? formatarCPF(c.cpf) : c.cpfMascarado}</span>
                                <button
                                  type="button"
                                  onClick={() => handleAlternarCpf(c)}
                                  title={cpfVisivel ? 'Ocultar CPF' : 'Revelar CPF (auditoria LGPD)'}
                                  className="text-slate-400 hover:text-slate-700"
                                >
                                  {cpfVisivel ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                {c.seiNup && <span>· SEI {c.seiNup}</span>}
                                {!c.seiNup && c.processoSolicitacao && (
                                  <span>· Proc. {c.processoSolicitacao}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-slate-900">{c.cargoNome}</p>
                          <p className="text-xs text-slate-500 truncate max-w-xs">
                            {c.editalCodigo}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p
                            className={`text-xs font-semibold ${
                              c.status === 'empossado'
                                ? 'text-emerald-700'
                                : c.naoCompareceu ||
                                    c.status === 'eliminado' ||
                                    c.status === 'desistente'
                                  ? 'text-red-700'
                                  : c.convocado
                                    ? 'text-blue-900'
                                    : 'text-slate-700'
                            }`}
                          >
                            {STATUS_LABELS[c.status]}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {[
                              c.convocado ? 'Convocado' : null,
                              c.compareceu ? 'Compareceu' : null,
                              c.naoCompareceu ? 'Faltoso' : null,
                              c.documentacaoOk ? 'Doc. OK' : null,
                              c.secretariaDestino || null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Aguardando convocação'}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => abrirNavegadorNoIndice(indiceGlobal)}
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100 bg-blue-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              Ficha
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirEdicao(c)}
                              title="Editar cadastro"
                              className="px-2 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopiarWhatsApp(c)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              WhatsApp
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBaixarPacote8Pdfs(c)}
                              disabled={exportandoZipId === c.id}
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100 bg-blue-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              {exportandoZipId === c.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              8 PDFs (.zip)
                            </button>
                            <button
                              type="button"
                              onClick={() => setCandPickerPmrc(c)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Docs PMRC
                            </button>
                            {onAbrirCentralDocumentos && c.id && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAbrirCentralDocumentos({
                                    formId: 'solicitacao_abertura_conta_servidor',
                                    categoria: 'cartas_checklists',
                                    candidatoId: c.id,
                                    secretaria: c.secretariaDestino,
                                    seiNup: c.seiNup,
                                    origemLabel: `Candidato: ${c.nome}`,
                                  })
                                }
                                title="Abrir formulários oficiais (Conta-Salário, Cartas, Checklists e Declarações) na Central de Documentos com este candidato selecionado"
                                className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                Central Docs
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setCandConsultasModal(c)}
                              title="Consultar CPF na Receita Federal e Vínculos no TCE-RJ com cópia rápida"
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Receita / TCE
                            </button>
                            {c.status !== 'empossado' && (
                              <button
                                type="button"
                                onClick={() => abrirModalPosse(c)}
                                className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 bg-emerald-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                Posse / SGEP
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {(listaFiltrada.length > 0 || temMaisServidor) && (
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
              <span className="tabular-nums">
                {listaFiltrada.length > 0 ? (
                  <>
                    Exibindo <strong className="text-slate-900">{inicioPagina + 1}</strong>–
                    <strong className="text-slate-900">
                      {Math.min(inicioPagina + ITENS_POR_PAGINA, listaFiltrada.length)}
                    </strong>{' '}
                    de <strong className="text-slate-900">{listaFiltrada.length}</strong>{' '}
                    candidatos carregados
                  </>
                ) : (
                  'Nenhum candidato neste lote'
                )}
              </span>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {temMaisServidor && !baseCompletaEmCache && (
                  <button
                    type="button"
                    disabled={carregandoMais}
                    onClick={() => void handleCarregarMaisServidor()}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-md border border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100 disabled:opacity-50 inline-flex items-center gap-1.5 font-semibold"
                  >
                    {carregandoMais ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    {carregandoMais ? 'Carregando...' : `Carregar mais ${ITENS_POR_PAGINA}`}
                  </button>
                )}
                {listaFiltrada.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={paginaSegura <= 1}
                      onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
                      className="min-h-[40px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 font-medium"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Anterior
                    </button>
                    <span className="px-2 font-mono tabular-nums text-slate-700">
                      {paginaSegura} / {totalPaginas}
                    </span>
                    <button
                      type="button"
                      disabled={paginaSegura >= totalPaginas}
                      onClick={() => setPaginaAtual((p) => Math.min(totalPaginas, p + 1))}
                      className="min-h-[40px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 font-medium"
                    >
                      Próxima
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal de Cadastro / Edição de Candidato */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">
                {editId ? 'Editar Candidato' : 'Cadastrar Candidato'}
              </h2>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSalvar} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome completo *
                  </label>
                  <input
                    required
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">CPF *</label>
                    <input
                      required
                      value={form.cpf}
                      onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                      placeholder="000.000.000-00"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Data de Nascimento
                    </label>
                    <input
                      type="date"
                      value={form.dataNascimento}
                      onChange={(e) => setForm({ ...form, dataNascimento: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">RG</label>
                    <input
                      value={form.rg}
                      onChange={(e) => setForm({ ...form, rg: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nº Inscrição
                    </label>
                    <input
                      value={form.inscricao}
                      onChange={(e) => setForm({ ...form, inscricao: e.target.value })}
                      placeholder="Ex: 001234"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="cand-combo-edital"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Edital / Processo Seletivo *
                  </label>
                  <AutocompleteCombobox
                    id="cand-combo-edital"
                    required
                    ariaLabel="Edital ou Processo Seletivo"
                    value={form.editalCodigo}
                    onChange={(novoValor) => setForm({ ...form, editalCodigo: novoValor })}
                    options={opcoesEditalCombo}
                    placeholder="Digite ou selecione o edital..."
                    emptyMessage="Nenhum edital cadastrado com esse termo."
                  />
                </div>
                <div>
                  <label
                    htmlFor="cand-combo-cargo"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Cargo *
                  </label>
                  <AutocompleteCombobox
                    id="cand-combo-cargo"
                    required
                    ariaLabel="Cargo do candidato"
                    value={form.cargoNome}
                    onChange={(novoValor, opt) => {
                      const match = opt?.meta
                        ? cargos.find((cg) => cg.id === opt.meta)
                        : cargos.find(
                            (cg) =>
                              normalizarTextoEstagio(cg.nome) ===
                              normalizarTextoEstagio(novoValor)
                          );
                      setForm({ ...form, cargoNome: novoValor, cargoId: match?.id || '' });
                    }}
                    options={opcoesCargoCombo}
                    placeholder="Digite ou selecione o cargo..."
                    emptyMessage="Nenhum cargo correspondente."
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pos. Ampla
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.posicaoAmpla}
                      onChange={(e) => setForm({ ...form, posicaoAmpla: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pos. Cota Racial
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.posicaoCotaRacial}
                      onChange={(e) => setForm({ ...form, posicaoCotaRacial: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pos. PcD
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.posicaoPcd}
                      onChange={(e) => setForm({ ...form, posicaoPcd: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Telefone</label>
                  <input
                    value={form.telefone}
                    onChange={(e) => setForm({ ...form, telefone: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Processo SEI (NUP)
                  </label>
                  <input
                    value={form.seiNup}
                    onChange={(e) => setForm({ ...form, seiNup: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Endereço</label>
                  <input
                    value={form.endereco}
                    onChange={(e) => setForm({ ...form, endereco: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Situação</label>
                  <select
                    value={form.status}
                    onChange={(e) => {
                      const novoStatus = e.target.value as StatusCandidato;
                      setForm({ ...form, status: novoStatus });
                      if (
                        novoStatus === 'desistente' ||
                        novoStatus === 'nao_compareceu' ||
                        novoStatus === 'eliminado'
                      ) {
                        setMostrarBlocoDesistencia(true);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Evento de comparecimento
                  </label>
                  <input
                    value={form.eventoComparecimento}
                    onChange={(e) => setForm({ ...form, eventoComparecimento: e.target.value })}
                    placeholder="Ex: Evento 07/02 às 09h"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Decreto de Desistência / Eliminação */}
              <div
                className={`border rounded-xl p-4 space-y-3 transition-colors ${
                  form.status === 'desistente' ||
                  form.status === 'nao_compareceu' ||
                  form.status === 'eliminado' ||
                  form.desistenciaDecretoNumero
                    ? 'border-amber-300 bg-amber-50/40'
                    : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Decreto de Desistência / Eliminação e Tramitação
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Lance o número do Decreto do Prefeito, Diário Oficial, Memorando, Processo e motivo da desistência.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMostrarBlocoDesistencia((v) => !v)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 shrink-0"
                  >
                    {mostrarBlocoDesistencia ? (
                      <>
                        Recolher <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        Lançar Decreto <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>

                {mostrarBlocoDesistencia && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nº do Decreto de Desistência
                      </label>
                      <input
                        value={form.desistenciaDecretoNumero}
                        onChange={(e) =>
                          setForm({ ...form, desistenciaDecretoNumero: e.target.value })
                        }
                        placeholder="Ex: Decreto nº 4.120/2026"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Data do Decreto
                      </label>
                      <input
                        type="date"
                        value={form.desistenciaDecretoData}
                        onChange={(e) =>
                          setForm({ ...form, desistenciaDecretoData: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Diário Oficial / Publicação
                      </label>
                      <input
                        value={form.desistenciaDecretoDiarioOficial}
                        onChange={(e) =>
                          setForm({ ...form, desistenciaDecretoDiarioOficial: e.target.value })
                        }
                        placeholder="Ex: D.O. Ed. 845 · pág. 3"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nº do Memorando (Abertura)
                      </label>
                      <input
                        value={form.desistenciaMemorandoNumero}
                        onChange={(e) =>
                          setForm({ ...form, desistenciaMemorandoNumero: e.target.value })
                        }
                        placeholder="Ex: Memo nº 045/2026-DRH"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Processo da Desistência / SEI
                      </label>
                      <input
                        value={form.desistenciaProcessoNumero}
                        onChange={(e) =>
                          setForm({ ...form, desistenciaProcessoNumero: e.target.value })
                        }
                        placeholder="Ex: Proc. 1234/2026"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Data da Desistência
                      </label>
                      <input
                        type="date"
                        value={form.desistenciaData}
                        onChange={(e) => setForm({ ...form, desistenciaData: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Momento da Desistência
                      </label>
                      <select
                        value={form.desistenciaMomento}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            desistenciaMomento: e.target.value as '' | MomentoDesistencia,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Não especificado</option>
                        <option value="convocacao">Na convocação</option>
                        <option value="apos_comparecimento">Após comparecimento</option>
                        <option value="documentacao">Na entrega de documentos</option>
                        <option value="prazo_vencido">Prazo vencido / ausência</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Forma / Canal
                      </label>
                      <select
                        value={form.desistenciaForma}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            desistenciaForma: e.target.value as '' | FormaDesistencia,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Não especificado</option>
                        <option value="balcao_termo">Presencial / Balcão (Termo)</option>
                        <option value="email_protocolo">E-mail / Protocolo</option>
                        <option value="apos_retirada_portaria">Após retirada de portaria</option>
                        <option value="nao_comparecimento">Não comparecimento no prazo</option>
                        <option value="outro">Outro</option>
                      </select>
                    </div>
                    <div className="flex items-end pb-1.5">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.desistenciaTermoAssinado}
                          onChange={(e) =>
                            setForm({ ...form, desistenciaTermoAssinado: e.target.checked })
                          }
                        />
                        Termo de desistência assinado
                      </label>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Motivo da Desistência
                      </label>
                      <input
                        value={form.desistenciaMotivo}
                        onChange={(e) => setForm({ ...form, desistenciaMotivo: e.target.value })}
                        placeholder="Ex: Optou por outro vínculo / incompatibilidade de horário / não compareceu no prazo"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Outros Documentos Relacionados, Nomeação e Processos */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-slate-700">
                    Atos Oficiais e Outros Documentos Relacionados
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Registre convocação, processos, portaria/decreto de nomeação e demais expedientes vinculados ao candidato.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nº Convocação / Chamamento
                    </label>
                    <input
                      value={form.numeracaoConvocacao}
                      onChange={(e) => setForm({ ...form, numeracaoConvocacao: e.target.value })}
                      placeholder="Ex: 12ª Convocação / 2026"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Processo de Solicitação
                    </label>
                    <input
                      value={form.processoSolicitacao}
                      onChange={(e) => setForm({ ...form, processoSolicitacao: e.target.value })}
                      placeholder="Ex: 0154/2026"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Processo de Admissão
                    </label>
                    <input
                      value={form.processoAdmissao}
                      onChange={(e) => setForm({ ...form, processoAdmissao: e.target.value })}
                      placeholder="Ex: 0389/2026"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Portaria / Decreto de Nomeação
                    </label>
                    <input
                      value={form.portariaNomeacaoNumero}
                      onChange={(e) => setForm({ ...form, portariaNomeacaoNumero: e.target.value })}
                      placeholder="Ex: Portaria nº 312/2026"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Data da Nomeação / Portaria
                    </label>
                    <input
                      type="date"
                      value={form.portariaNomeacaoData}
                      onChange={(e) => setForm({ ...form, portariaNomeacaoData: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Secretaria de Destino / Lotação
                    </label>
                    <input
                      value={form.secretariaDestino}
                      onChange={(e) => setForm({ ...form, secretariaDestino: e.target.value })}
                      placeholder="Ex: Secretaria de Educação"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Outros Documentos Relacionados
                    </label>
                    <input
                      value={form.outrosDocumentosRef}
                      onChange={(e) => setForm({ ...form, outrosDocumentosRef: e.target.value })}
                      placeholder="Ex: Termo de Prorrogação de Posse, Ofício nº 18/2026-PGM, Recurso Administrativo, Certidão..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Observações e Histórico
                    </label>
                    <textarea
                      rows={3}
                      value={form.observacoes}
                      onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                      placeholder="Anotações gerais, histórico de ocorrências, prazos ou despachos..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-y"
                    />
                  </div>
                </div>
              </div>

              {/* Referências de Fotos e Documentos no Google Drive */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-slate-700">
                    Fotos e Documentos (Google Drive)
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Informe o número ou nome do arquivo da foto na pasta do Google Drive (ex.:{' '}
                    <span className="font-mono">12345.jpg</span> ou apenas{' '}
                    <span className="font-mono">12345</span>).
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Foto 3x4 (cli_ima)
                    </label>
                    <input
                      value={form.fotoArquivo}
                      onChange={(e) => setForm({ ...form, fotoArquivo: e.target.value })}
                      placeholder="Ex: 12345.jpg"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Doc. Frente (Foto Doc F)
                    </label>
                    <input
                      value={form.fotoDocFrente}
                      onChange={(e) => setForm({ ...form, fotoDocFrente: e.target.value })}
                      placeholder="Ex: 12345_f.jpg"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Doc. Verso (Foto Doc V)
                    </label>
                    <input
                      value={form.fotoDocVerso}
                      onChange={(e) => setForm({ ...form, fotoDocVerso: e.target.value })}
                      placeholder="Ex: 12345_v.jpg"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Trava de Exclusividade Mútua (Regra Seleção111_AfterUpdate) */}
              <div className="border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold text-slate-700 mb-3">
                  Controle de Presença e Documentação (Exclusividade mútua automática)
                </p>
                <div className="flex flex-wrap gap-5 text-sm">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.convocado}
                      onChange={(e) => setForm({ ...form, convocado: e.target.checked })}
                    />
                    Convocado
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.compareceu}
                      onChange={(e) => handleTogglePresenca('compareceu', e.target.checked)}
                    />
                    Compareceu
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.documentacaoOk}
                      onChange={(e) => handleTogglePresenca('documentacaoOk', e.target.checked)}
                    />
                    Documentação OK
                  </label>
                  <label className="inline-flex items-center gap-2 text-red-700 font-medium">
                    <input
                      type="checkbox"
                      checked={form.naoCompareceu}
                      onChange={(e) => handleTogglePresenca('naoCompareceu', e.target.checked)}
                    />
                    Não compareceu
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2 bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2"
                >
                  {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
                  Salvar candidato
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Registro de Posse & Ponte SGEP */}
      {candidatoPosse && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Registrar Posse e Ponte SGEP
                </h2>
                <p className="text-xs text-slate-500">
                  {candidatoPosse.nome} · {candidatoPosse.cargoNome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCandidatoPosse(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmarPosse} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Matrícula</label>
                  <input
                    value={posseForm.matricula}
                    onChange={(e) => setPosseForm({ ...posseForm, matricula: e.target.value })}
                    placeholder="Ex: 10452"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Regime Jurídico *
                  </label>
                  <select
                    value={posseForm.regimeJuridico}
                    onChange={(e) =>
                      setPosseForm({
                        ...posseForm,
                        regimeJuridico: e.target.value as 'estatutario' | 'temporario' | 'comissionado',
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="estatutario">Estatutário (Estágio Probatório 36m)</option>
                    <option value="temporario">Temporário</option>
                    <option value="comissionado">Comissionado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data de Posse *
                  </label>
                  <input
                    required
                    type="date"
                    value={posseForm.dataPosse}
                    onChange={(e) => setPosseForm({ ...posseForm, dataPosse: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Efetivo Exercício *
                  </label>
                  <input
                    required
                    type="date"
                    value={posseForm.dataExercicio}
                    onChange={(e) => setPosseForm({ ...posseForm, dataExercicio: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="posse-combo-secretaria"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Secretaria de Lotação *
                  </label>
                  <AutocompleteCombobox
                    id="posse-combo-secretaria"
                    required
                    ariaLabel="Secretaria de Lotação na Posse"
                    value={posseForm.secretaria}
                    onChange={(novoValor) =>
                      setPosseForm({ ...posseForm, secretaria: novoValor })
                    }
                    options={opcoesSecretariaPosseCombo}
                    placeholder="Digite ou selecione a secretaria de lotação..."
                    emptyMessage="Nenhuma secretaria correspondente."
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Processo SEI (NUP)
                  </label>
                  <input
                    value={posseForm.seiNup}
                    onChange={(e) => setPosseForm({ ...posseForm, seiNup: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCandConsultasModal(candidatoPosse)}
                  className="px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Consultar Receita / TCE-RJ
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCandidatoPosse(null)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={salvandoPosse}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2"
                  >
                    {salvandoPosse ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    Confirmar posse e enviar ao SGEP
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Seletor de Documento Admissional para Docs PMRC */}
      {candPickerPmrc && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Enviar Documento Admissional ao Docs PMRC
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Candidato: <strong className="text-slate-700">{candPickerPmrc.nome}</strong> ·{' '}
                  {candPickerPmrc.cargoNome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCandPickerPmrc(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto divide-y divide-slate-100">
              {OITO_DOCUMENTOS_ADMISSIONAIS.map((spec) => {
                const key = `${candPickerPmrc.id}-${spec.codigoArquivo}`;
                return (
                  <div
                    key={spec.codigoArquivo}
                    className="py-3 px-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{spec.titulo}</p>
                      <p className="text-xs text-slate-500 truncate">{spec.subtitulo}</p>
                    </div>
                    <button
                      type="button"
                      disabled={preparandoPmrcKey === key}
                      onClick={() => void handleEnviarDocAdmissionalDocsPmrc(candPickerPmrc, spec)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {preparandoPmrcKey === key ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Preparar PDF
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <DocsPmrcBridgeModal
        aberto={Boolean(pmrcDraft)}
        draft={pmrcDraft}
        onClose={() => setPmrcDraft(null)}
        onNotify={onNotify}
      />

      <CandidatePhotoLightbox
        candidato={candFotoViewer}
        onClose={() => setCandFotoViewer(null)}
      />

      <ConsultasOficiaisAdmissaoModal
        candidato={candConsultasModal}
        onClose={() => setCandConsultasModal(null)}
        onNotify={onNotify}
        onSaved={() => void carregarEscopoServidor(editalFiltro, cargoFiltro, false)}
      />

      <CandidateDossierNavigatorModal
        aberto={navegadorAberto}
        lista={listaFiltrada}
        indiceAtual={fichaIndiceAtual}
        tituloLista={tituloListaNavegador}
        revelarCpfIds={revelarCpfIds}
        exportandoZipId={exportandoZipId}
        editalFiltro={editalFiltro}
        editaisDisponiveis={editaisDisponiveis.map((ed) => ({
          valor: ed.codigo,
          total: ed.total,
        }))}
        totalCandidatosGeral={totalCandidatosGeral}
        cargoFiltro={cargoFiltro}
        cargosDisponiveis={cargosDisponiveis.map((cg) => ({
          valor: cg.nome,
          total: cg.total,
        }))}
        totalCandidatosNoEdital={totalCandidatosNoEdital}
        busca={busca}
        temFiltrosAtivos={temFiltrosAtivos}
        onChangeEdital={handleTrocarEdital}
        onChangeCargo={handleTrocarCargo}
        onChangeBusca={(q) => setBusca(q)}
        onLimparFiltros={limparFiltros}
        onChangeIndice={(novoIndice) => setFichaIndiceAtual(novoIndice)}
        onClose={() => setNavegadorAberto(false)}
        onAlternarCpf={(c) => void handleAlternarCpf(c)}
        onEditar={(c) => {
          setNavegadorAberto(false);
          abrirEdicao(c);
        }}
        onCopiarWhatsApp={(c) => void handleCopiarWhatsApp(c)}
        onBaixarPacote8Pdfs={(c) => void handleBaixarPacote8Pdfs(c)}
        onAbrirDocsPmrc={(c) => setCandPickerPmrc(c)}
        onAbrirPosse={(c) => abrirModalPosse(c)}
      />

      <TotemPublicacaoModal
        aberto={totemModalAberto}
        editaisDisponiveis={editaisDisponiveis}
        onClose={() => setTotemModalAberto(false)}
        onAbrirPreviewTotem={onAbrirTotemPreview}
        onNotify={onNotify}
      />
    </div>
  );
}
